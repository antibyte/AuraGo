package agent

import (
	"context"
	"encoding/json"
	"fmt"
	"html"
	"log/slog"
	"path/filepath"
	"regexp"
	"slices"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"

	"aurago/internal/config"
	"aurago/internal/memory"
	"aurago/internal/memory/kgquery"
	"aurago/internal/prompts"
	"aurago/internal/security"
	"aurago/internal/tools"

	"github.com/sashabaranov/go-openai"
)

var nowFunc = time.Now

const memoryDedupeSessionMaxIDs = 500

var memoryDedupeSessions = struct {
	sync.Mutex
	bySession map[string]map[string]int
}{
	bySession: make(map[string]map[string]int),
}

func ShouldReloadCoreMemory(dirty bool, loadedAt time.Time, dbUpdatedAt, cachedUpdatedAt time.Time) bool {
	if dirty {
		return true
	}
	if loadedAt.IsZero() {
		return false
	}
	if dbUpdatedAt.IsZero() && !cachedUpdatedAt.IsZero() {
		return true
	}
	if !dbUpdatedAt.IsZero() && !cachedUpdatedAt.IsZero() && !dbUpdatedAt.Equal(cachedUpdatedAt) {
		return true
	}
	if nowFunc().Sub(loadedAt) > coreMemCacheTTL {
		return true
	}
	return false
}

func countMemoryPromptTelemetryTokens(flags prompts.ContextFlags, model string, cache *tokenCountCache) int {
	sections := []string{
		flags.RetrievedMemories,
		flags.AvailableMemoryContextIndex,
		flags.AvailableKnowledgeContextIndex,
		flags.PredictedMemories,
		flags.KnowledgeContext,
		flags.ErrorPatternContext,
		flags.LearnedRulesContext,
	}
	total := 0
	for _, section := range sections {
		if strings.TrimSpace(section) == "" {
			continue
		}
		total += cache.Count(section, model)
	}
	return total
}

func mergeStreamToolCallChunk(streamToolCalls map[int]*openai.ToolCall, tc openai.ToolCall) {
	idx := 0
	if tc.Index != nil {
		idx = *tc.Index
	}
	existing, ok := streamToolCalls[idx]
	if !ok {
		clone := openai.ToolCall{
			Index: tc.Index,
			ID:    tc.ID,
			Type:  tc.Type,
			Function: openai.FunctionCall{
				Name:      tc.Function.Name,
				Arguments: tc.Function.Arguments,
			},
		}
		streamToolCalls[idx] = &clone
		return
	}
	if tc.ID != "" {
		existing.ID = tc.ID
	}
	if tc.Function.Name != "" {
		existing.Function.Name += tc.Function.Name
	}
	existing.Function.Arguments += tc.Function.Arguments
}

func assembleSortedStreamToolCalls(streamToolCalls map[int]*openai.ToolCall) []openai.ToolCall {
	if len(streamToolCalls) == 0 {
		return nil
	}
	keys := make([]int, 0, len(streamToolCalls))
	for idx := range streamToolCalls {
		keys = append(keys, idx)
	}
	sort.Ints(keys)
	assembledToolCalls := make([]openai.ToolCall, 0, len(keys))
	for _, idx := range keys {
		if tc := streamToolCalls[idx]; tc != nil {
			assembledToolCalls = append(assembledToolCalls, *tc)
		}
	}
	return assembledToolCalls
}

type StreamToolCallAssembler struct {
	calls map[int]*openai.ToolCall
}

func NewStreamToolCallAssembler() *StreamToolCallAssembler {
	return &StreamToolCallAssembler{calls: make(map[int]*openai.ToolCall)}
}

func (a *StreamToolCallAssembler) Merge(tc openai.ToolCall) {
	idx := 0
	if tc.Index != nil {
		idx = *tc.Index
	}
	existing, ok := a.calls[idx]
	if !ok {
		clone := openai.ToolCall{
			Index: tc.Index,
			ID:    tc.ID,
			Type:  tc.Type,
			Function: openai.FunctionCall{
				Name:      tc.Function.Name,
				Arguments: tc.Function.Arguments,
			},
		}
		a.calls[idx] = &clone
		return
	}
	if tc.ID != "" {
		existing.ID = tc.ID
	}
	if tc.Function.Name != "" {
		existing.Function.Name += tc.Function.Name
	}
	existing.Function.Arguments += tc.Function.Arguments
}

func (a *StreamToolCallAssembler) Assemble() []openai.ToolCall {
	if len(a.calls) == 0 {
		return nil
	}
	keys := make([]int, 0, len(a.calls))
	for idx := range a.calls {
		keys = append(keys, idx)
	}
	sort.Ints(keys)
	result := make([]openai.ToolCall, 0, len(keys))
	for _, idx := range keys {
		if tc := a.calls[idx]; tc != nil {
			result = append(result, *tc)
		}
	}
	return result
}

type streamingAccountingState struct {
	hasProviderUsage      bool
	providerPrompt        int
	providerCompletion    int
	providerTotal         int
	providerCached        int
	providerCacheReported bool
	finalized             bool
}

func (s *streamingAccountingState) recordProviderUsage(prompt, completion, total, cached int) {
	// Providers may send usage across multiple chunks (e.g. prompt in one chunk,
	// completion in another). Only overwrite non-zero values so earlier
	// measurements are preserved.
	if prompt > 0 {
		s.providerPrompt = prompt
	}
	if completion > 0 {
		s.providerCompletion = completion
	}
	if total > 0 {
		s.providerTotal = total
	}
	if cached > 0 {
		s.providerCached = cached
	}
	if prompt > 0 || completion > 0 || total > 0 || cached > 0 {
		s.hasProviderUsage = true
	}
}

type toolGuideSearcher interface {
	SearchToolGuides(query string, topK int) ([]string, error)
}

type contextToolGuideSearcher interface {
	SearchToolGuidesContext(ctx context.Context, query string, topK int) ([]string, error)
}

var nonAlphaNumPattern = regexp.MustCompile(`[^a-z0-9]+`)

// adaptiveFamilySeedTools lists, per tool family, the tools a request of that
// family is likely to need, by importance: only the first
// adaptiveFamilySeedLimit that the selection offers are used
// (adaptiveSeedsForQuery), and they compete in the fused ranking instead of
// being kept outright.
var adaptiveFamilySeedTools = map[string][]string{
	"files": {
		"filesystem", "file_editor", "smart_file_read", "workspace_search", "pdf_operations", "file_search",
		"file_reader_advanced", "detect_file_type", "document_creator", "media_conversion", "send_document",
	},
	"shell": {
		"execute_shell", "execute_python", "filesystem", "system_metrics", "process_analyzer", "process_management",
		"execute_sandbox",
	},
	"coding": {
		"execute_python", "execute_sandbox", "execute_shell", "document_creator",
	},
	"web": {
		"ddg_search", "web_scraper", "api_request", "web_capture", "site_crawler", "document_creator",
	},
	"deployment": {
		"homepage_deploy", "homepage_project", "netlify", "homepage_file", "homepage_quality", "homepage_registry", "homepage_git",
	},
	"network": {
		"network_ping", "port_scanner", "dns_lookup", "mdns_scan", "upnp_scan",
	},
	"infra": {
		"docker", "proxmox", "remote_execution", "ansible", "tailscale", "github", "execute_shell", "system_metrics",
		"process_analyzer", "invasion_nests", "invasion_tasks", "invasion_artifacts",
	},
	"communication": {
		"send_email", "fetch_email", "send_document", "send_audio", "send_video", "send_youtube_video",
	},
	"automation": {
		"cron_scheduler", "manage_missions", "follow_up", "co_agent",
	},
	"media": {
		"media_registry", "send_image", "tts", "send_audio", "media_conversion", "send_document", "transcribe_audio",
		"send_video", "send_youtube_video", "generate_image", "generate_music", "generate_video", "chromecast", "bluetooth",
	},
}

var adaptiveToolNeighbors = map[string][]string{
	// Web & Hosting
	"homepage_project":  {"homepage_file", "homepage_quality", "homepage_registry"},
	"homepage_file":     {"homepage_project", "homepage_quality", "homepage_git"},
	"homepage_quality":  {"homepage_file", "homepage_deploy"},
	"homepage_deploy":   {"homepage_quality", "netlify", "homepage_registry"},
	"homepage_git":      {"homepage_file", "homepage_registry"},
	"netlify":           {"homepage_deploy", "homepage_registry"},
	"homepage_registry": {"homepage_project", "homepage_deploy", "homepage_git"},

	// File System & Editing
	"filesystem":           {"workspace_search", "file_search", "file_reader_advanced", "file_editor", "manage_memory"},
	"workspace_search":     {"filesystem", "file_search", "file_reader_advanced", "smart_file_read"},
	"smart_file_read":      {"filesystem", "workspace_search", "file_reader_advanced", "file_search"},
	"file_search":          {"filesystem", "workspace_search", "file_reader_advanced"},
	"file_reader_advanced": {"filesystem", "workspace_search", "file_search", "smart_file_read"},
	"file_editor":          {"filesystem", "json_editor", "yaml_editor", "toml_editor", "xml_editor"},
	"json_editor":          {"filesystem", "file_editor"},
	"yaml_editor":          {"filesystem", "file_editor"},
	"toml_editor":          {"filesystem", "file_editor"},
	"xml_editor":           {"filesystem", "file_editor"},

	// Code & Execution
	"certificate_manager":  {"filesystem", "api_request"},
	"execute_shell":        {"filesystem", "file_editor", "workspace_search", "file_search", "media_registry", "send_document", "document_creator"},
	"execute_python":       {"filesystem", "execute_sandbox", "media_registry", "send_document", "document_creator"},
	"execute_sandbox":      {"filesystem", "execute_python"},
	"ansible":              {"ssh_exec", "query_inventory", "execute_shell", "filesystem"},
	"remote_execution":     {"transfer_remote_file", "ssh_exec", "execute_shell"},
	"transfer_remote_file": {"remote_execution", "filesystem", "ssh_exec"},

	// Media & Documents
	"document_creator":   {"media_registry", "media_conversion", "send_document", "filesystem"},
	"media_registry":     {"document_creator", "media_conversion", "send_document", "filesystem", "generate_image", "generate_video", "send_image", "send_video", "tts", "send_audio", "generate_music", "bluetooth"},
	"media_conversion":   {"media_registry", "document_creator", "image_processing", "transcribe_audio", "send_audio", "send_video", "send_image", "filesystem"},
	"send_document":      {"media_registry", "document_creator"},
	"send_image":         {"media_registry", "generate_image"},
	"send_audio":         {"media_registry", "tts", "generate_music"},
	"send_video":         {"media_registry", "generate_video", "media_conversion"},
	"send_youtube_video": {"send_video"},
	"generate_image":     {"media_registry", "send_image", "analyze_image"},
	"generate_music":     {"media_registry", "send_audio", "tts", "bluetooth"},
	"generate_video":     {"media_registry", "media_conversion", "send_video"},
	"analyze_image":      {"generate_image", "media_registry"},
	"tts":                {"media_registry", "send_audio", "bluetooth"},
	"bluetooth":          {"generate_music", "tts", "media_registry", "send_audio"},
	"transcribe_audio":   {"filesystem", "media_registry"},
	"pdf_operations":     {"detect_file_type", "filesystem", "document_creator"},
	"image_processing":   {"detect_file_type", "filesystem", "media_registry"},

	// Docker & Infrastructure
	"docker":          {"docker_compose", "execute_shell", "filesystem"},
	"docker_compose":  {"docker", "execute_shell", "filesystem"},
	"query_inventory": {"ssh_exec", "register_device", "network_ping"},
	"register_device": {"query_inventory", "network_ping", "ssh_exec"},
	"ssh_exec":        {"query_inventory", "execute_shell", "filesystem", "ansible"},
	"proxmox":         {"ssh_exec", "query_inventory", "network_ping"},
	"truenas":         {"ssh_exec", "query_inventory", "network_ping"},

	// Memory & Knowledge
	"manage_memory":   {"query_memory", "remember", "knowledge_graph", "cheatsheet"},
	"query_memory":    {"manage_memory", "remember", "knowledge_graph"},
	"remember":        {"manage_memory", "query_memory", "knowledge_graph"},
	"knowledge_graph": {"manage_memory", "query_memory", "remember"},
	"cheatsheet":      {"manage_memory", "query_memory", "remember"},

	// Network & Scanning
	"network_ping":      {"dns_lookup", "port_scanner", "mdns_scan", "query_inventory", "mac_lookup"},
	"dns_lookup":        {"network_ping", "whois_lookup"},
	"port_scanner":      {"network_ping", "query_inventory"},
	"mdns_scan":         {"network_ping", "upnp_scan"},
	"mac_lookup":        {"network_ping", "mdns_scan"},
	"whois_lookup":      {"dns_lookup", "network_ping"},
	"upnp_scan":         {"mdns_scan", "network_ping"},
	"tailscale":         {"network_ping", "query_inventory"},
	"cloudflare_tunnel": {"network_ping", "dns_lookup"},

	// Web Scraping & QA
	"web_scraper":        {"site_crawler", "web_capture", "web_performance_audit", "document_creator"},
	"site_crawler":       {"web_scraper", "web_capture"},
	"web_capture":        {"web_scraper", "site_crawler", "web_performance_audit"},
	"browser_automation": {"web_capture", "form_automation", "analyze_image", "filesystem"},
	"site_monitor":       {"web_scraper", "network_ping"},

	// SQL & Databases
	"sql_query":              {"manage_sql_connections", "filesystem"},
	"manage_sql_connections": {"sql_query"},

	// Communication & Messaging
	"fetch_email":           {"send_email", "list_email_accounts"},
	"send_email":            {"fetch_email", "list_email_accounts"},
	"list_email_accounts":   {"fetch_email", "send_email"},
	"fetch_discord":         {"send_discord", "list_discord_channels"},
	"send_discord":          {"fetch_discord", "list_discord_channels"},
	"list_discord_channels": {"fetch_discord", "send_discord"},

	// Telephony & SMS
	"telnyx_sms":    {"telnyx_call", "telnyx_manage"},
	"telnyx_call":   {"telnyx_sms", "telnyx_manage"},
	"telnyx_manage": {"telnyx_sms", "telnyx_call"},

	// MQTT & Smart Home
	"mqtt_publish":       {"mqtt_subscribe", "mqtt_get_messages"},
	"mqtt_subscribe":     {"mqtt_publish", "mqtt_unsubscribe", "mqtt_get_messages"},
	"mqtt_unsubscribe":   {"mqtt_subscribe", "mqtt_get_messages"},
	"mqtt_get_messages":  {"mqtt_publish", "mqtt_subscribe"},
	"home_assistant":     {"fritzbox_smarthome", "chromecast"},
	"fritzbox_smarthome": {"home_assistant"},

	// Fritzbox Suite
	"fritzbox_system":  {"fritzbox_network", "fritzbox_storage", "fritzbox_telephony"},
	"fritzbox_network": {"fritzbox_system", "network_ping"},
	"fritzbox_storage": {"fritzbox_system", "filesystem"},

	// Webhooks
	"call_webhook":             {"manage_outgoing_webhooks", "manage_webhooks"},
	"manage_outgoing_webhooks": {"call_webhook"},
	"manage_webhooks":          {"call_webhook"},

	// Cloud Storage
	"google_workspace": {"filesystem", "document_creator"},
	"onedrive":         {"filesystem", "document_creator"},
	"koofr":            {"filesystem"},

	// System & OS
	"process_analyzer":   {"process_management", "system_metrics"},
	"process_management": {"process_analyzer", "system_metrics"},
	"system_metrics":     {"process_analyzer"},

	// Skills Management
	"list_skills":                {"execute_skill", "list_skill_templates", "get_skill_documentation"},
	"execute_skill":              {"list_skills", "get_skill_documentation"},
	"list_skill_templates":       {"create_skill_from_template", "list_skills"},
	"create_skill_from_template": {"list_skill_templates", "save_tool", "execute_skill", "set_skill_documentation"},
	"get_skill_documentation":    {"execute_skill", "list_skills"},
	"set_skill_documentation":    {"get_skill_documentation", "execute_skill"},
	"save_tool":                  {"execute_skill", "filesystem"},

	// Agents & Teams
	"co_agent":           {"invasion_tasks", "follow_up"},
	"invasion_nests":     {"invasion_tasks", "register_device"},
	"invasion_tasks":     {"invasion_nests", "invasion_artifacts", "co_agent"},
	"invasion_artifacts": {"invasion_tasks"},
}

// splitCSV splits a comma-separated value string into a trimmed, non-empty slice.
func splitCSV(s string) []string {
	if s == "" {
		return nil
	}
	parts := strings.Split(s, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		p = strings.TrimSpace(p)
		if p != "" {
			out = append(out, p)
		}
	}
	return out
}

// isSystemSecret returns true if the given vault key belongs to a system/tool handler
// and therefore must not be readable by the agent via the secrets_vault tool.
// Single source of truth: delegates to tools.IsPythonAccessibleSecret so that the
// agent-read block list and the Python-injection block list are always identical.
func isSystemSecret(key string) bool {
	return !tools.IsPythonAccessibleSecret(key)
}

// isProtectedSystemPath returns true when the given path refers to a system-sensitive
// file that the agent must never read or write via the filesystem tool:
//   - The active config.yaml (case-insensitive)
//   - The vault file (vault.bin) and its lock
//   - Everything under directories.data_dir
//   - All configured SQLite database files + WAL/SHM journals
//   - aurago_master.key and any file named .env or ending in .env
//
// rawPath may be absolute or relative; relative paths are resolved against workspaceDir.
// User paths are symlink-resolved so a workdir link into vault.bin cannot bypass the list.
func isProtectedSystemPath(rawPath, workspaceDir string, cfg *config.Config) bool {
	return tools.IsProtectedSystemPath(rawPath, workspaceDir, cfg)
}

func normalizeAdaptiveIntentText(s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	s = nonAlphaNumPattern.ReplaceAllString(s, " ")
	return strings.Join(strings.Fields(s), " ")
}

func collectRecentUserIntentText(messages []openai.ChatCompletionMessage, maxMessages, maxChars int) string {
	if maxMessages <= 0 {
		maxMessages = 4
	}
	if maxChars <= 0 {
		maxChars = 800
	}

	parts := make([]string, 0, maxMessages)
	for i := len(messages) - 1; i >= 0 && len(parts) < maxMessages; i-- {
		if messages[i].Role != openai.ChatMessageRoleUser {
			continue
		}
		text := strings.TrimSpace(messageText(messages[i]))
		if text == "" {
			continue
		}
		parts = append(parts, text)
	}
	for i, j := 0, len(parts)-1; i < j; i, j = i+1, j-1 {
		parts[i], parts[j] = parts[j], parts[i]
	}

	joined := strings.TrimSpace(strings.Join(parts, "\n"))
	if len(joined) <= maxChars {
		return joined
	}
	return joined[len(joined)-maxChars:]
}

// extractIntentMatchedTools lists the offered tools whose name the request
// spells out, best first: the whole name as consecutive words (priority 0), all
// words of a multi-word name somewhere in the message (1), at least two of
// them (2). Words are compared as whole words after the search folding and
// stemming (toolIntentText), so "manuscript" does not name manus and "profile"
// does not name a file tool; a name word of fewer than three runes never counts
// on its own.
func extractIntentMatchedTools(userQuery string, availableTools []string) []string {
	text := newToolIntentText(userQuery)
	if len(text.words) == 0 || len(availableTools) == 0 {
		return nil
	}

	type candidate struct {
		name     string
		priority int
	}

	matches := make([]candidate, 0)
	seen := make(map[string]bool, len(availableTools))

	for _, tool := range availableTools {
		if tool == "" || seen[tool] {
			continue
		}
		name, ok := compileToolIntentTerm(tool)
		if !ok {
			continue
		}

		priority := -1
		if name.occursIn(text) {
			priority = 0
		} else if len(name.words) > 1 {
			matched := 0
			for i, word := range name.words {
				if utf8.RuneCountInString(word) >= 3 && text.hasWord(word, name.stems[i]) {
					matched++
				}
			}
			if matched == len(name.words) {
				priority = 1
			} else if matched >= 2 {
				priority = 2
			}
		}

		if priority >= 0 {
			seen[tool] = true
			matches = append(matches, candidate{name: tool, priority: priority})
		}
	}

	sort.SliceStable(matches, func(i, j int) bool {
		if matches[i].priority != matches[j].priority {
			return matches[i].priority < matches[j].priority
		}
		return matches[i].name < matches[j].name
	})

	result := make([]string, 0, len(matches))
	for _, match := range matches {
		result = append(result, match.name)
	}
	return result
}

// adaptiveIntentOnlyTools take no capped slot in the adaptive selection on
// their own: the ranking does not pick them (catalog matches such as "die" in
// "Enzyklopädie" would otherwise let them push out other tools), and they are
// offered on top of the selection, room permitting, when the query matches
// their intent (adaptiveAdditiveToolsForQuery). Only the generic rules of
// configured, kept and requested tools give them a slot: always_include and
// session use make them soft in the first selection, and the refresh ranks a
// kept or requested one like any other kept or requested tool. Enabling one
// of these optional tools therefore changes which other tools a query gets
// only through those generic rules.
var adaptiveIntentOnlyTools = prompts.NonDisplacingTools

// adaptiveAdditiveSwaps name the one tool an intent-matched additive tool may
// replace when a cap leaves no room (toolSchemaFilterOptions.AdditiveSwaps):
// a Wikipedia question then gets the offline edition in place of the online
// search, which stays reachable through discover_tools.
var adaptiveAdditiveSwaps = map[string]string{"local_wikipedia": "wikipedia_search"}

// recordAdaptiveSwaps remembers, for the rest of the run, which tool each
// additive tool replaced ("replaced->additive" in the filter report).
func recordAdaptiveSwaps(swapped map[string]string, report toolSchemaFilterReport) map[string]string {
	for _, swap := range report.SwappedTools {
		replaced, additive, ok := strings.Cut(swap, "->")
		if !ok {
			continue
		}
		if swapped == nil {
			swapped = make(map[string]string, len(report.SwappedTools))
		}
		swapped[additive] = replaced
	}
	return swapped
}

// restoreAdaptiveSwapPartners puts a replaced tool back right before the
// additive tool that replaced it, so the per-iteration refresh ranks exactly
// the candidates it would rank without the additive tool and decides the swap
// again. all is the current schema set; a replaced tool that is no longer in
// it stays out.
func restoreAdaptiveSwapPartners(tools, all []openai.Tool, swapped map[string]string) []openai.Tool {
	if len(swapped) == 0 {
		return tools
	}
	present := stringSet(toolSchemaNames(tools))
	byName := make(map[string]openai.Tool, len(all))
	for _, schema := range all {
		if schema.Function != nil {
			byName[schema.Function.Name] = schema
		}
	}
	out := make([]openai.Tool, 0, len(tools)+len(swapped))
	for _, schema := range tools {
		if schema.Function != nil {
			if replaced, ok := swapped[schema.Function.Name]; ok && !present[replaced] {
				if partner, ok := byName[replaced]; ok {
					out = append(out, partner)
					present[replaced] = true
				}
			}
		}
		out = append(out, schema)
	}
	return out
}

// adaptiveSwapNames are the words with which a user message names the tool a
// swap would replace; such a message keeps that tool (adaptiveSwapsForQuery).
var adaptiveSwapNames = map[string][]string{
	"wikipedia_search": {"wikipedia_search", "online-wikipedia", "online wikipedia", "wikipedia.org"},
}

// adaptiveSwapsForQuery returns the adaptiveAdditiveSwaps a user message
// allows: a swap whose replaced tool the message names is left out, so an
// explicitly requested online Wikipedia search is never replaced.
func adaptiveSwapsForQuery(userQuery string) map[string]string {
	q := strings.ToLower(userQuery)
	var out map[string]string
	for additive, replaced := range adaptiveAdditiveSwaps {
		if slices.ContainsFunc(adaptiveSwapNames[replaced], func(name string) bool { return strings.Contains(q, name) }) {
			continue
		}
		if out == nil {
			out = make(map[string]string, len(adaptiveAdditiveSwaps))
		}
		out[additive] = replaced
	}
	return out
}

// recordRequestedTools adds the tools discover_tools requested to the set the
// refresh pins for the rest of the run (toolSchemaFilterOptions.PinnedTools).
func recordRequestedTools(requested map[string]bool, names []string) map[string]bool {
	for _, name := range names {
		if requested == nil {
			requested = make(map[string]bool, len(names))
		}
		requested[name] = true
	}
	return requested
}

// pinnedToolNames lists the requested tools in a stable order.
func pinnedToolNames(requested map[string]bool) []string {
	if len(requested) == 0 {
		return nil
	}
	names := make([]string, 0, len(requested))
	for name := range requested {
		names = append(names, name)
	}
	sort.Strings(names)
	return names
}

// refreshSwapProtectedTools lists the tools the per-iteration refresh must
// not swap out besides the pinned ones: after an adaptive first selection,
// the tools kept from the session, which that selection protected as
// always-included tools. Without a first selection nothing protected them.
// A non-displacing tool among them is ranked like the other kept tools
// (toolSchemaFilterOptions.SwapProtectedTools).
func refreshSwapProtectedTools(initFiltered bool, sessionUsed map[string]bool, recent []string) []string {
	if !initFiltered {
		return nil
	}
	set := make(map[string]bool, len(sessionUsed)+len(recent))
	for name := range sessionUsed {
		set[name] = true
	}
	for _, name := range recent {
		set[name] = true
	}
	return pinnedToolNames(set)
}

// adaptiveRefreshExcludedTools returns the tools the per-iteration refresh
// keeps out of its ranking. After an adaptive first selection the refresh only
// re-ranks what that selection offered, so nothing is excluded. Without one
// (adaptive tools disabled, no short-term memory) the refresh gets the whole
// catalog and is the first capped ranking, so the adaptiveIntentOnlyTools stay
// out of it unless discover_tools requested them during this run.
func adaptiveRefreshExcludedTools(initFiltered bool, requested map[string]bool) []string {
	if initFiltered {
		return nil
	}
	var out []string
	for _, name := range adaptiveIntentOnlyTools {
		if !requested[name] {
			out = append(out, name)
		}
	}
	return out
}

// adaptiveAdditiveToolsForQuery names the intent-matched tools that the
// adaptive filter offers on top of its selection (toolSchemaFilterOptions.
// AdditiveTools). They are not family seeds: a seed takes a slot under the
// tool and token caps and can push out a tool the query offered before the
// optional tool existed, while an additive tool never does.
func adaptiveAdditiveToolsForQuery(userQuery string) []string {
	normalized := normalizeAdaptiveIntentText(userQuery)
	var out []string
	if isEncyclopediaIntent(normalized) {
		out = append(out, "local_wikipedia")
	}
	if isRetroGamesIntent(normalized) {
		out = append(out, "retro_games")
	}
	if isStorymakerIntent(normalized) {
		out = append(out, "storymaker")
	}
	if isFormaIntent(normalized) {
		out = append(out, "forma_model")
	}
	if isTubeWatchIntent(normalized) {
		out = append(out, "tubewatch")
	}
	return out
}

// isRetroGamesIntent offers the retro_games tool when the user talks about
// retro or arcade games, old or classic games, or classic home computers and
// consoles. A term matches only at the start of a word, so hex digests
// ("3fc64a9d"), architectures ("ppc64le") and words such as "omega drive" or
// "ddos game" stay out. A bare "retro" is not a term: AuraGo has an unrelated
// Retro-Net app.
func isRetroGamesIntent(normalizedQuery string) bool {
	padded := " " + normalizedQuery
	for _, term := range []string{
		"retro spiel", "retrospiel", "retro game", "retrogame", "arcade", "spielhalle",
		"old game", "classic game", "alte spiele", "altes spiel", "spieleklassiker", "klassiker spiel",
		"dos game", "dos spiel", "c64", "commodore", "amiga", "atari", "zx spectrum", "mega drive", "megadrive",
	} {
		if strings.Contains(padded, " "+term) {
			return true
		}
	}
	return false
}

// isStorymakerIntent offers the storymaker tool when the user asks for an
// explainer video. normalizeAdaptiveIntentText turns an umlaut into a space, so
// "Erklärvideo" arrives as "erkl rvideo" and the ASCII "Erklarvideo" as "erklarvideo". A term matches only at the start of a
// word. A bare "video" is not a term: other tools generate and download videos.
func isStorymakerIntent(normalizedQuery string) bool {
	padded := " " + normalizedQuery
	for _, term := range []string{
		"erkl rvideo", "erklaervideo", "erklarvideo", "erkl rfilm", "erklaerfilm", "erklarfilm",
		"explainer video", "explainer film", "explainer clip", "explainer movie",
		"storymaker", "story maker",
	} {
		if strings.Contains(padded, " "+term) {
			return true
		}
	}
	return false
}

// isTubeWatchIntent offers the tubewatch tool when the user names TubeWatch or
// asks to follow, watch or summarize a YouTube channel. normalizeAdaptiveIntentText
// turns an umlaut into a space, so "Kanäle" arrives as "kan le". A term matches
// only at the start of a word. A bare "youtube channel", "youtube abo" or
// "youtube kanal" is not enough (growing a channel, cancelling Premium, creating
// a channel); it needs a follow or watch word next to a channel word and YouTube
// or video, and "watch this youtube video" has no channel word.
func isTubeWatchIntent(normalizedQuery string) bool {
	padded := " " + normalizedQuery
	hasTerm := func(terms ...string) bool {
		for _, term := range terms {
			if strings.Contains(padded, " "+term) {
				return true
			}
		}
		return false
	}
	if hasTerm("tubewatch", "tube watch") {
		return true
	}
	if !hasTerm("kanal", "kan le", "kanaele", "channel") || !hasTerm("youtube", "video") {
		return false
	}
	return hasTerm("follow", "folge", "folgen", "abonnier", "beobacht", "berwach", "ueberwach", "watch", "monitor",
		"neue video", "neuen video", "neueste", "new video", "latest video", "zusammenfass", "summar")
}

// isEncyclopediaIntent offers the offline Wikipedia tool when the user asks
// for Wikipedia or encyclopedic lookups.
func isEncyclopediaIntent(normalizedQuery string) bool {
	for _, term := range []string{"wikipedia", "lexikon", "enzyklop", "encyclop", "kiwix"} {
		if strings.Contains(normalizedQuery, term) {
			return true
		}
	}
	return false
}

func outputRefAdaptiveAlwaysInclude(messages []openai.ChatCompletionMessage, alwaysInclude []string) []string {
	for _, name := range alwaysInclude {
		if name == "read_tool_output" {
			return alwaysInclude
		}
	}
	for _, msg := range messages {
		text := messageText(msg)
		if strings.Contains(text, "output_ref") || strings.Contains(text, "toolout_") {
			out := make([]string, 0, len(alwaysInclude)+1)
			out = append(out, alwaysInclude...)
			out = append(out, "read_tool_output")
			return out
		}
	}
	return alwaysInclude
}

// toolOutputRefPattern is a real tool output reference, as
// memory.StableToolOutputRef writes it: "toolout_" and 16 lowercase hex digits.
var toolOutputRefPattern = regexp.MustCompile(`\btoolout_[0-9a-f]{16}\b`)

// messagesCarryOutputRef reports whether a tool result of the run holds a real
// output reference. Only tool messages count: text of a mail or chat message
// that merely mentions "toolout_" must not make read_tool_output soft.
func messagesCarryOutputRef(messages []openai.ChatCompletionMessage) bool {
	for _, msg := range messages {
		if msg.Role == openai.ChatMessageRoleTool && toolOutputRefPattern.MatchString(messageText(msg)) {
			return true
		}
	}
	return false
}

// outputRefCandidateSchemas re-adds read_tool_output from the run's full set
// when a result carries an output reference, so the refresh can offer it even
// if the first selection left it out.
func outputRefCandidateSchemas(tools, all []openai.Tool, carries bool) []openai.Tool {
	if !carries || toolSchemaExists("read_tool_output", tools) {
		return tools
	}
	for _, s := range all {
		if s.Function != nil && s.Function.Name == "read_tool_output" {
			return append(slices.Clip(tools), s)
		}
	}
	return tools
}

func expandAdaptiveAlwaysInclude(cfg *config.Config, alwaysInclude []string) []string {
	if cfg == nil {
		return alwaysInclude
	}

	seen := make(map[string]bool, len(alwaysInclude)+2)
	out := make([]string, 0, len(alwaysInclude)+2)
	add := func(name string) {
		name = strings.TrimSpace(name)
		if name == "" || seen[name] {
			return
		}
		seen[name] = true
		out = append(out, name)
	}

	for _, name := range alwaysInclude {
		for _, expanded := range expandAdaptiveAlwaysIncludeAlias(name) {
			add(expanded)
		}
	}
	for _, name := range adaptiveHardAlwaysInclude(cfg) {
		add(name)
	}

	return out
}

func channelAdaptiveAlwaysInclude(runCfg RunConfig, alwaysInclude []string, ff ToolFeatureFlags) []string {
	out := make([]string, 0, len(alwaysInclude)+4)
	out = append(out, alwaysInclude...)
	messageSource := strings.ToLower(strings.TrimSpace(runCfg.MessageSource))
	if messageSource == "homepage_studio" {
		out = append(out, "homepage_project", "homepage_file", "homepage_quality", "homepage_deploy", "homepage_git", "homepage_registry")
		return out
	}
	if messageSource == "agodesk_chat" {
		out = append(out, "send_audio", "send_image", "send_video", "send_document")
		return out
	}
	if messageSource != "virtual_desktop_chat" {
		return out
	}
	out = append(out, "question_user")
	if ff.VirtualDesktopEnabled {
		out = append(out, "desktop_notes", "virtual_desktop_files", "virtual_desktop_app_install", "virtual_desktop_apps", "virtual_desktop_widgets")
		// The remote workspace tool is only for a Code Studio chat that names an SSH workspace.
		if runCfg.CodeStudioWorkspaceID != "" {
			out = append(out, "code_studio_workspace")
		}
	}
	if ff.OfficeDocumentEnabled {
		out = append(out, "office_document")
	}
	if ff.QRCodeEnabled {
		out = append(out, "qr_code")
	}
	if ff.OfficeWorkbookEnabled {
		out = append(out, "office_workbook")
	}
	return out
}

func adaptiveHardAlwaysInclude(cfg *config.Config) []string {
	return hardAlwaysToolNames(cfg)
}

func expandAdaptiveAlwaysIncludeAlias(name string) []string {
	normalized := strings.ToLower(strings.TrimSpace(name))
	switch normalized {
	case "":
		return nil
	case "shell":
		return []string{"execute_shell"}
	case "python":
		return []string{"execute_python"}
	default:
		return []string{strings.TrimSpace(name)}
	}
}

// searchToolGuidesWithTimeout calls SearchToolGuides with a hard outer timeout.
// SearchToolGuides has a 30-second internal timeout, which can block the first
// agent turn during cold-start embedding computation. This wrapper limits the
// wait and falls back to intent/usage-based ordering on timeout.
func searchToolGuidesWithTimeout(gs toolGuideSearcher, query string, limit int, timeout time.Duration, logger *slog.Logger) []string {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	if contextSearcher, ok := gs.(contextToolGuideSearcher); ok {
		paths, err := contextSearcher.SearchToolGuidesContext(ctx, query, limit)
		if err != nil {
			if logger != nil {
				logger.Debug("[AdaptiveTools] Semantic tool search unavailable", "error", err)
			}
			return nil
		}
		return paths
	}

	type result struct {
		paths []string
		err   error
	}
	ch := make(chan result, 1)
	go func() {
		paths, err := gs.SearchToolGuides(query, limit)
		ch <- result{paths, err}
	}()
	select {
	case r := <-ch:
		if r.err != nil {
			if logger != nil {
				logger.Debug("[AdaptiveTools] Semantic tool search unavailable", "error", r.err)
			}
			return nil
		}
		return r.paths
	case <-time.After(timeout):
		if logger != nil {
			logger.Debug("[AdaptiveTools] Semantic tool search timed out, falling back to intent/usage ordering")
		}
		return nil
	}
}

// isToolError returns true if the tool result content indicates an error.
// Used for tool usage tracking to distinguish successes from failures.
func isToolError(resultContent string) bool {
	return classifyLegacyToolResult(resultContent).IsError()
}

// toolResultFollowUpContent returns the message that should be fed back into the
// LLM after a non-native tool call. Most tools can reuse the raw output, but TTS
// in voice mode is special: feeding the raw success payload back as a user turn
// makes the model think a new user event happened, which can trigger another TTS
// call and create a self-sustaining voice loop.
func toolResultFollowUpContent(tc ToolCall, resultContent string, voiceModeActive bool) string {
	if tc.Action != "tts" || !voiceModeActive || isToolError(resultContent) {
		return resultContent
	}

	return "Internal note: the previous `tts` call succeeded and the audio has already been played to the user. This is not a new user message. Do not call `tts` again for the same reply. If your spoken reply is complete, finish with `<done/>`. If you still need on-screen text, provide it once and end with `<done/>`."
}

// extractErrorMessage pulls the error message from a tool output for error learning.
// Isolated output is read from its decoded payload, so error patterns, journal
// entries and learned rules never start with the boundary tag.
func extractErrorMessage(resultContent string) string {
	if payload, isolated := toolResultPayload(resultContent); isolated {
		resultContent = payload
	}
	// Try to extract from JSON "message" field
	prefix := strings.TrimPrefix(resultContent, "Tool Output: ")
	prefix = strings.TrimPrefix(prefix, "[Tool Output]\n")
	var parsed struct {
		Message string `json:"message"`
	}
	if json.Unmarshal([]byte(prefix), &parsed) == nil && parsed.Message != "" {
		return parsed.Message
	}
	if idx := strings.Index(prefix, `"message":"`); idx >= 0 {
		start := idx + len(`"message":"`)
		end := start
		escaped := false
		for end < len(prefix) {
			ch := prefix[end]
			if ch == '\\' && !escaped {
				escaped = true
				end++
				continue
			}
			if ch == '"' && !escaped {
				break
			}
			escaped = false
			end++
		}
		if end > start {
			raw := prefix[start:end]
			raw = strings.ReplaceAll(raw, `\"`, `"`)
			raw = strings.ReplaceAll(raw, `\\`, `\`)
			return raw
		}
	}
	// Fall back to the first 200 chars of the raw output
	if len(resultContent) > 200 {
		return truncateUTF8Prefix(resultContent, 200)
	}
	return resultContent
}

type toolSchemaFilterOptions struct {
	// PreferredTools are the tools a ranking picked, best first. Only these
	// take an adaptive slot: a schema nobody ranked stays out even when slots
	// are free (buildAdaptiveKnapsackOrder).
	PreferredTools   []string
	HardAlwaysTools  []string
	SoftAlwaysTools  []string
	MaxAdaptiveTools int
	MaxTotalTools    int
	MaxSchemaTokens  int
	DisableAdaptive  bool
	// AdditiveTools are offered on top of every other class: they are added
	// last, only while MaxTotalTools and MaxSchemaTokens leave room (a full
	// selection skips them; discover_tools still finds them), and never count
	// against MaxAdaptiveTools. An intent-matched optional tool can therefore
	// neither displace what a query offered before nor exceed a cap such as a
	// model's stability limit. Being last, they are also the first schemas the
	// request budget sheds. A hard tool listed here stays hard.
	AdditiveTools []string
	// AdaptiveExcludedTools are never picked by the adaptive ranking; they are
	// kept only as hard, soft or additive tools.
	AdaptiveExcludedTools []string
	// AdditiveSwaps maps an additive tool to the one tool it may replace
	// when a cap leaves it no room: the replaced tool must have been picked
	// by the adaptive ranking (not hard, soft, pinned or in
	// SwapProtectedTools), the additive tool takes its position (net count
	// 0), and the swap is skipped when the additive schema would then exceed
	// MaxSchemaTokens. The agent loop passes adaptiveSwapsForQuery, which
	// drops a swap whose replaced tool the user message names; a negated
	// mention ("not the online Wikipedia") blocks it too, which is the
	// conservative choice.
	AdditiveSwaps map[string]string
	// PinnedTools are the tools discover_tools requested during the run; they
	// are never swapped out. SwapProtectedTools (in the refresh, the tools
	// kept from the session) are never swapped out either. An additive tool
	// in one of the two lists is not kept out of the ranking: it is ranked
	// like any other requested or kept tool, and only when the ranking
	// leaves it out does the additive rule still offer it (leftover room or
	// its swap).
	PinnedTools        []string
	SwapProtectedTools []string
}

type toolSchemaFilterReport struct {
	OriginalToolCount          int                   `json:"original_tool_count"`
	FinalToolCount             int                   `json:"final_tool_count"`
	OriginalSchemaBytes        int                   `json:"original_schema_bytes"`
	FinalSchemaBytes           int                   `json:"final_schema_bytes"`
	OriginalSchemaTokens       int                   `json:"original_schema_tokens"`
	FinalSchemaTokens          int                   `json:"final_schema_tokens"`
	LargestSchemas             []toolSchemaSizeEntry `json:"largest_schemas,omitempty"`
	KeptHardAlways             int                   `json:"kept_hard_always"`
	KeptSoftAlways             int                   `json:"kept_soft_always"`
	KeptAdaptive               int                   `json:"kept_adaptive"`
	KeptAdditive               int                   `json:"kept_additive,omitempty"`
	SwappedTools               []string              `json:"swapped_tools,omitempty"` // "replaced->additive"
	KeptChannelRequired        int                   `json:"kept_channel_required,omitempty"`
	KeptConfigured             int                   `json:"kept_configured,omitempty"`
	Dropped                    int                   `json:"dropped"`
	MaxAdaptive                int                   `json:"max_adaptive"`
	MaxTotal                   int                   `json:"max_total"`
	MaxSchemaTokens            int                   `json:"max_schema_tokens,omitempty"`
	DroppedTools               []string              `json:"dropped_tools,omitempty"`
	DroppedChannelTools        []string              `json:"dropped_channel_tools,omitempty"`
	DroppedConfiguredTools     []string              `json:"dropped_configured_tools,omitempty"`
	HardAlwaysExceededTotalCap bool                  `json:"hard_always_exceeded_total_cap,omitempty"`
	HardAlwaysExceededTokenCap bool                  `json:"hard_always_exceeded_token_cap,omitempty"`
}

type toolSchemaSizeEntry struct {
	Name        string `json:"name"`
	Bytes       int    `json:"bytes"`
	RoughTokens int    `json:"rough_tokens"`
}

type toolSchemaFilterResult struct {
	Tools  []openai.Tool
	Report toolSchemaFilterReport
}

// filterToolSchemas removes tools that are neither in the preferred-tools list
// nor in the always-include list, keeping at most maxTools schemas.
// alwaysInclude tools are never dropped. maxTools is a hard cap applied to
// preferred tools; alwaysInclude tools do not count against the cap.
// maxTools=0 disables the cap entirely.
// This reduces token overhead for rarely-used tools without breaking any dispatch.
func filterToolSchemas(schemas []openai.Tool, frequentTools, alwaysInclude []string, maxTools int, logger *slog.Logger) []openai.Tool {
	result := filterToolSchemasWithReport(schemas, toolSchemaFilterOptions{
		PreferredTools:   frequentTools,
		SoftAlwaysTools:  alwaysInclude,
		MaxAdaptiveTools: maxTools,
		MaxTotalTools:    0,
	}, logger)
	return result.Tools
}

func filterToolSchemasWithReport(schemas []openai.Tool, opts toolSchemaFilterOptions, logger *slog.Logger) toolSchemaFilterResult {
	sizes := make(toolSchemaSizes, len(schemas))
	originalBytes, originalLargest := sizes.measure(schemas, 5, true)
	report := toolSchemaFilterReport{
		OriginalToolCount:    len(schemas),
		OriginalSchemaBytes:  originalBytes,
		OriginalSchemaTokens: roughTokenEstimate(originalBytes),
		LargestSchemas:       originalLargest,
		MaxAdaptive:          opts.MaxAdaptiveTools,
		MaxTotal:             opts.MaxTotalTools,
		MaxSchemaTokens:      opts.MaxSchemaTokens,
	}
	hardSet := stringSet(opts.HardAlwaysTools)
	softSet := stringSet(opts.SoftAlwaysTools)
	pinnedSet := stringSet(opts.PinnedTools)
	protectedSet := stringSet(opts.SwapProtectedTools)
	// A kept or named tool follows the generic rules first: a hard or soft
	// tool keeps its class, and a pinned (requested) or swap-protected (kept)
	// one takes part in the ranking like any other requested or kept tool;
	// the additive rule only offers it afterwards when the ranking left it out.
	additiveSet := make(map[string]bool, len(opts.AdditiveTools))
	rankedAdditive := make(map[string]bool)
	for _, t := range opts.AdditiveTools {
		if t = strings.TrimSpace(t); t != "" && !hardSet[t] && !softSet[t] {
			additiveSet[t] = true
			rankedAdditive[t] = pinnedSet[t] || protectedSet[t]
		}
	}
	// reservedSet keeps soft, additive (unless ranked) and excluded tools out
	// of the adaptive ranking, so such a tool leaves the ranks and slots of
	// the others untouched.
	reservedSet := softSet
	if len(additiveSet) > 0 || len(opts.AdaptiveExcludedTools) > 0 {
		reservedSet = make(map[string]bool, len(softSet)+len(additiveSet)+len(opts.AdaptiveExcludedTools))
		for name := range softSet {
			reservedSet[name] = true
		}
		for name := range additiveSet {
			if !rankedAdditive[name] {
				reservedSet[name] = true
			}
		}
		for _, name := range opts.AdaptiveExcludedTools {
			reservedSet[strings.TrimSpace(name)] = true
		}
	}

	preferredOrder := make([]string, 0, len(opts.PreferredTools))
	preferredSet := make(map[string]bool, len(opts.PreferredTools))
	for _, t := range opts.PreferredTools {
		t = strings.TrimSpace(t)
		if t == "" || hardSet[t] || reservedSet[t] || preferredSet[t] {
			continue
		}
		preferredSet[t] = true
		preferredOrder = append(preferredOrder, t)
	}

	schemaByName := make(map[string]openai.Tool, len(schemas))
	schemaOrder := make([]string, 0, len(schemas))
	var kept []openai.Tool
	consumed := make(map[string]bool, len(schemas))
	schemaTokens := make(map[string]int, len(schemas))
	keptSchemaTokens := 0
	keptClass := make(map[string]string, len(schemas))
	add := func(schema openai.Tool, class string) bool {
		tokens := roughTokenEstimate(sizes.bytes(schema, false))
		if schema.Function == nil {
			kept = append(kept, schema)
			report.KeptHardAlways++
			keptSchemaTokens += tokens
			return true
		}
		name := schema.Function.Name
		if consumed[name] {
			return false
		}
		if class != "hard" && opts.MaxTotalTools > 0 && len(kept) >= opts.MaxTotalTools {
			return false
		}
		if class != "hard" && opts.MaxSchemaTokens > 0 && keptSchemaTokens+tokens > opts.MaxSchemaTokens {
			return false
		}
		consumed[name] = true
		kept = append(kept, schema)
		keptSchemaTokens += tokens
		keptClass[name] = class
		switch class {
		case "hard":
			report.KeptHardAlways++
		case "soft":
			report.KeptSoftAlways++
		case "additive":
			report.KeptAdditive++
		default:
			report.KeptAdaptive++
		}
		return true
	}

	for _, s := range schemas {
		if s.Function == nil {
			add(s, "hard")
			continue
		}
		name := s.Function.Name
		schemaByName[name] = s
		schemaOrder = append(schemaOrder, name)
		schemaTokens[name] = roughTokenEstimate(sizes[name])
	}

	for _, name := range schemaOrder {
		if hardSet[name] {
			add(schemaByName[name], "hard")
		}
	}
	if opts.MaxTotalTools > 0 && report.KeptHardAlways > opts.MaxTotalTools {
		report.HardAlwaysExceededTotalCap = true
		if logger != nil {
			logger.Warn("[AdaptiveTools] Hard-required tools exceed total cap",
				"kept_hard_always", report.KeptHardAlways,
				"max_total", opts.MaxTotalTools)
		}
	}
	if opts.MaxSchemaTokens > 0 && keptSchemaTokens > opts.MaxSchemaTokens {
		report.HardAlwaysExceededTokenCap = true
		if logger != nil {
			logger.Warn("[AdaptiveTools] Hard-required tools exceed schema token budget",
				"kept_hard_always", report.KeptHardAlways,
				"schema_tokens", keptSchemaTokens,
				"max_schema_tokens", opts.MaxSchemaTokens)
		}
	}
	for _, name := range schemaOrder {
		if softSet[name] && !hardSet[name] {
			add(schemaByName[name], "soft")
		}
	}

	canAddAdaptive := func() bool {
		return !opts.DisableAdaptive && (opts.MaxAdaptiveTools <= 0 || report.KeptAdaptive < opts.MaxAdaptiveTools)
	}
	adaptiveOrder := buildAdaptiveKnapsackOrder(preferredOrder, consumed, hardSet, reservedSet)
	for _, name := range adaptiveOrder {
		schema, ok := schemaByName[name]
		if !ok || consumed[name] || !canAddAdaptive() {
			continue
		}
		add(schema, "adaptive")
	}
	for _, name := range schemaOrder {
		if !additiveSet[name] || consumed[name] || add(schemaByName[name], "additive") {
			continue
		}
		// A cap left no room: the additive tool may only take the place of
		// its ranked swap partner, never of any other tool.
		partner := opts.AdditiveSwaps[name]
		if partner == "" || keptClass[partner] != "adaptive" || pinnedSet[partner] || protectedSet[partner] {
			continue
		}
		tokens := keptSchemaTokens - schemaTokens[partner] + schemaTokens[name]
		if opts.MaxSchemaTokens > 0 && tokens > opts.MaxSchemaTokens {
			continue
		}
		for i := range kept {
			if kept[i].Function != nil && kept[i].Function.Name == partner {
				kept[i] = schemaByName[name]
				break
			}
		}
		keptSchemaTokens = tokens
		consumed[name], consumed[partner] = true, false
		keptClass[name] = "additive"
		delete(keptClass, partner)
		report.KeptAdaptive--
		report.KeptAdditive++
		report.SwappedTools = append(report.SwappedTools, partner+"->"+name)
	}

	finalDropped := len(schemas) - len(kept)
	report.FinalToolCount = len(kept)
	report.FinalSchemaBytes, report.LargestSchemas = sizes.measure(kept, 5, false)
	report.FinalSchemaTokens = roughTokenEstimate(report.FinalSchemaBytes)
	report.Dropped = finalDropped
	keptSet := make(map[string]bool, len(kept))
	for _, k := range kept {
		if k.Function != nil {
			keptSet[k.Function.Name] = true
		}
	}
	for _, s := range schemas {
		if s.Function != nil && !keptSet[s.Function.Name] {
			report.DroppedTools = append(report.DroppedTools, s.Function.Name)
		}
	}
	if logger != nil && finalDropped > 0 {
		args := []any{
			"kept_hard_always", report.KeptHardAlways,
			"kept_soft_always", report.KeptSoftAlways,
			"kept_adaptive", report.KeptAdaptive,
		}
		if report.KeptAdditive > 0 {
			args = append(args, "kept_additive", report.KeptAdditive)
		}
		if len(report.SwappedTools) > 0 {
			args = append(args, "swapped_tools", strings.Join(report.SwappedTools, ", "))
		}
		args = append(args,
			"dropped", finalDropped,
			"max_adaptive", opts.MaxAdaptiveTools,
			"max_total", opts.MaxTotalTools,
			"dropped_tools", strings.Join(report.DroppedTools, ", "))
		logger.Info("[AdaptiveTools] Filtered tool schemas", args...)
	}
	return toolSchemaFilterResult{Tools: kept, Report: report}
}

func estimateSingleToolSchemaTokens(schema openai.Tool) int {
	b, err := json.Marshal(schema)
	if err != nil {
		return 0
	}
	return roughTokenEstimate(len(b))
}

// buildAdaptiveKnapsackOrder lists the tools that may take an adaptive slot,
// best first: the preferred ones, in rank order. A schema that no signal
// ranked never takes a slot, however small it is; a slot nothing ranked stays
// empty. A preferred tool that does not fit a cap is skipped by the caller and
// the next one is tried.
func buildAdaptiveKnapsackOrder(preferredOrder []string, consumed, hardSet, reservedSet map[string]bool) []string {
	out := make([]string, 0, len(preferredOrder))
	for _, name := range preferredOrder {
		if consumed[name] || hardSet[name] || reservedSet[name] {
			continue
		}
		out = append(out, name)
	}
	return out
}

func measureToolSchemaSizes(schemas []openai.Tool, limit int) (int, []toolSchemaSizeEntry) {
	return toolSchemaSizes(nil).measure(schemas, limit, true)
}

func (sizes toolSchemaSizes) measure(schemas []openai.Tool, limit int, initial bool) (int, []toolSchemaSizeEntry) {
	if limit <= 0 {
		limit = 5
	}
	total := 0
	entries := make([]toolSchemaSizeEntry, 0, len(schemas))
	for _, schema := range schemas {
		if schema.Function == nil {
			continue
		}
		size := sizes.bytes(schema, initial)
		if size < 0 {
			continue
		}
		total += size
		entries = append(entries, toolSchemaSizeEntry{
			Name:        schema.Function.Name,
			Bytes:       size,
			RoughTokens: roughTokenEstimate(size),
		})
	}
	sort.SliceStable(entries, func(i, j int) bool {
		if entries[i].Bytes != entries[j].Bytes {
			return entries[i].Bytes > entries[j].Bytes
		}
		return entries[i].Name < entries[j].Name
	})
	if len(entries) > limit {
		entries = entries[:limit]
	}
	return total, entries
}

func roughTokenEstimate(bytes int) int {
	if bytes <= 0 {
		return 0
	}
	return (bytes + 3) / 4
}

func stringSet(values []string) map[string]bool {
	set := make(map[string]bool, len(values))
	for _, value := range values {
		value = strings.TrimSpace(value)
		if value != "" {
			set[value] = true
		}
	}
	return set
}

func toolSchemaNames(schemas []openai.Tool) []string {
	names := make([]string, 0, len(schemas))
	seen := make(map[string]bool, len(schemas))
	for _, schema := range schemas {
		if schema.Function == nil {
			continue
		}
		name := strings.TrimSpace(schema.Function.Name)
		if name == "" || seen[name] {
			continue
		}
		seen[name] = true
		names = append(names, name)
	}
	return names
}

func recentNativeToolNamesFromMessages(messages []openai.ChatCompletionMessage, turns int) []string {
	if turns <= 0 {
		turns = len(messages)
	}
	seenTurns := 0
	seen := map[string]bool{}
	outReversed := make([]string, 0)
	record := func(name string) {
		if name == "" || seen[name] {
			return
		}
		seen[name] = true
		outReversed = append(outReversed, name)
	}
	for i := len(messages) - 1; i >= 0 && seenTurns < turns; i-- {
		msg := messages[i]
		if msg.Role == openai.ChatMessageRoleUser {
			seenTurns++
			continue
		}
		if msg.Role != openai.ChatMessageRoleAssistant {
			continue
		}
		for _, tc := range msg.ToolCalls {
			name := strings.TrimSpace(tc.Function.Name)
			record(name)
			if name != "invoke_tool" {
				continue
			}
			// The tool run through invoke_tool is the one the model relied on;
			// keeping only invoke_tool would let the target drop out of the
			// next selection. Malformed arguments leave just invoke_tool.
			var args map[string]interface{}
			if json.Unmarshal([]byte(tc.Function.Arguments), &args) != nil {
				continue
			}
			// Both spellings are kept when they differ: remote_execution is the
			// published schema name while its dispatch alias is not a schema
			// name at all.
			target := strings.TrimSpace(stringValueFromMap(args, "tool_name", "name", "tool"))
			if target == "invoke_tool" {
				continue
			}
			record(target)
			record(canonicalNativeAlias(target))
		}
	}
	names := make([]string, 0, len(outReversed))
	for i := len(outReversed) - 1; i >= 0; i-- {
		names = append(names, outReversed[i])
	}
	return names
}

func emitMediaSSEEvents(broker FeedbackBroker, action, resultContent string, dataDir string) {
	raw := extractToolOutputJSONRaw(resultContent)
	if flat := flattenToolMediaJSON(raw); flat != "" {
		raw = flat
	}
	if !isKnownMediaEmitAction(action) {
		if inferred := inferMediaActionFromJSONRaw(raw); inferred != "" {
			action = inferred
		}
	}

	switch action {
	case "send_image":
		var imgRes struct {
			Status  string `json:"status"`
			WebPath string `json:"web_path"`
			Caption string `json:"caption"`
		}
		if json.Unmarshal([]byte(raw), &imgRes) == nil && imgRes.Status == "success" {
			evtPayload, _ := json.Marshal(map[string]string{"path": imgRes.WebPath, "caption": imgRes.Caption})
			broker.Send("image", string(evtPayload))
		}
	case "send_audio":
		var audioRes struct {
			Status   string `json:"status"`
			WebPath  string `json:"web_path"`
			Title    string `json:"title"`
			MimeType string `json:"mime_type"`
			Filename string `json:"filename"`
		}
		if json.Unmarshal([]byte(raw), &audioRes) == nil && audioRes.Status == "success" {
			evtPayload, _ := json.Marshal(map[string]string{
				"path":      audioRes.WebPath,
				"title":     audioRes.Title,
				"mime_type": audioRes.MimeType,
				"filename":  audioRes.Filename,
			})
			broker.Send("audio", string(evtPayload))
		}
	case "send_video":
		var videoRes struct {
			Status   string `json:"status"`
			WebPath  string `json:"web_path"`
			Title    string `json:"title"`
			MimeType string `json:"mime_type"`
			Filename string `json:"filename"`
			Format   string `json:"format"`
		}
		if json.Unmarshal([]byte(raw), &videoRes) == nil && videoRes.Status == "success" {
			evtPayload, _ := json.Marshal(map[string]string{
				"path":      videoRes.WebPath,
				"title":     videoRes.Title,
				"mime_type": videoRes.MimeType,
				"filename":  videoRes.Filename,
				"format":    videoRes.Format,
			})
			broker.Send("video", string(evtPayload))
		}
	case "send_stl":
		var stlRes struct {
			Status   string `json:"status"`
			WebPath  string `json:"web_path"`
			Title    string `json:"title"`
			MimeType string `json:"mime_type"`
			Filename string `json:"filename"`
			Format   string `json:"format"`
		}
		if json.Unmarshal([]byte(raw), &stlRes) == nil && stlRes.Status == "success" {
			evtPayload, _ := json.Marshal(map[string]string{
				"path":      stlRes.WebPath,
				"title":     stlRes.Title,
				"mime_type": stlRes.MimeType,
				"filename":  stlRes.Filename,
				"format":    stlRes.Format,
			})
			broker.Send("stl", string(evtPayload))
		}
	case "send_youtube_video":
		var videoRes struct {
			Status       string `json:"status"`
			URL          string `json:"url"`
			EmbedURL     string `json:"embed_url"`
			VideoID      string `json:"video_id"`
			Title        string `json:"title"`
			StartSeconds int    `json:"start_seconds"`
		}
		if json.Unmarshal([]byte(raw), &videoRes) == nil && videoRes.Status == "success" {
			evtPayload, _ := json.Marshal(map[string]interface{}{
				"url":           videoRes.URL,
				"embed_url":     videoRes.EmbedURL,
				"video_id":      videoRes.VideoID,
				"title":         videoRes.Title,
				"start_seconds": videoRes.StartSeconds,
				"provider":      "youtube",
			})
			broker.Send("youtube_video", string(evtPayload))
		}
	case "generate_video":
		var videoRes struct {
			Status     string `json:"status"`
			WebPath    string `json:"web_path"`
			Filename   string `json:"filename"`
			Format     string `json:"format"`
			Provider   string `json:"provider"`
			Model      string `json:"model"`
			DurationMs int64  `json:"duration_ms"`
		}
		if json.Unmarshal([]byte(raw), &videoRes) == nil && videoRes.Status == "ok" {
			mimeType := videoMIMEType(videoRes.Filename)
			evtPayload, _ := json.Marshal(map[string]string{
				"path":      videoRes.WebPath,
				"title":     strings.TrimSuffix(videoRes.Filename, filepath.Ext(videoRes.Filename)),
				"mime_type": mimeType,
				"filename":  videoRes.Filename,
				"format":    videoRes.Format,
				"provider":  videoRes.Provider,
				"model":     videoRes.Model,
			})
			broker.Send("video", string(evtPayload))
		}
	case "generate_music":
		var musicRes struct {
			Status     string `json:"status"`
			WebPath    string `json:"web_path"`
			Filename   string `json:"filename"`
			Title      string `json:"title"`
			Format     string `json:"format"`
			Provider   string `json:"provider"`
			Model      string `json:"model"`
			DurationMs int64  `json:"duration_ms"`
		}
		if json.Unmarshal([]byte(raw), &musicRes) == nil && musicRes.Status == "ok" {
			title := strings.TrimSpace(musicRes.Title)
			if title == "" {
				title = strings.TrimSuffix(musicRes.Filename, filepath.Ext(musicRes.Filename))
			}
			evtPayload, _ := json.Marshal(map[string]interface{}{
				"path":        musicRes.WebPath,
				"title":       title,
				"mime_type":   audioMIMEType(musicRes.Filename),
				"filename":    musicRes.Filename,
				"format":      musicRes.Format,
				"provider":    musicRes.Provider,
				"model":       musicRes.Model,
				"duration_ms": musicRes.DurationMs,
				"media_type":  "music",
			})
			broker.Send("audio", string(evtPayload))
		}
	case "tts":
		var ttsRes struct {
			Status  string `json:"status"`
			File    string `json:"file"`
			WebPath string `json:"web_path"`
		}
		if json.Unmarshal([]byte(raw), &ttsRes) == nil && ttsRes.Status == "success" && strings.TrimSpace(ttsRes.File) != "" {
			webPath := strings.TrimSpace(ttsRes.WebPath)
			if webPath == "" {
				webPath = "/tts/" + ttsRes.File
			}
			evtPayload, _ := json.Marshal(map[string]interface{}{
				"path":        webPath,
				"title":       "TTS Audio",
				"mime_type":   audioMIMEType(ttsRes.File),
				"filename":    ttsRes.File,
				"file_path":   filepath.Join(dataDir, "tts", ttsRes.File),
				"autoplay":    true,
				"show_player": true,
			})
			broker.Send("audio", string(evtPayload))
		}
	case "send_document":
		var docRes struct {
			Status     string `json:"status"`
			WebPath    string `json:"web_path"`
			PreviewURL string `json:"preview_url"`
			Title      string `json:"title"`
			MimeType   string `json:"mime_type"`
			Filename   string `json:"filename"`
			Format     string `json:"format"`
		}
		if json.Unmarshal([]byte(raw), &docRes) == nil && docRes.Status == "success" {
			evtPayload, _ := json.Marshal(map[string]string{
				"path":        docRes.WebPath,
				"preview_url": docRes.PreviewURL,
				"title":       docRes.Title,
				"mime_type":   docRes.MimeType,
				"filename":    docRes.Filename,
				"format":      docRes.Format,
			})
			if strings.EqualFold(docRes.Format, "stl") || strings.HasSuffix(strings.ToLower(docRes.Filename), ".stl") {
				broker.Send("stl", string(evtPayload))
				break
			}
			broker.Send("document", string(evtPayload))
		}
	}
}

func isKnownMediaEmitAction(action string) bool {
	switch strings.TrimSpace(action) {
	case "send_image", "send_audio", "send_video", "send_stl", "send_youtube_video",
		"generate_video", "generate_music", "tts", "send_document":
		return true
	default:
		return false
	}
}

func flattenToolMediaJSON(raw string) string {
	var obj map[string]interface{}
	if json.Unmarshal([]byte(raw), &obj) != nil {
		return ""
	}
	item, ok := obj["item"].(map[string]interface{})
	if !ok {
		return ""
	}
	flat := make(map[string]interface{}, len(item)+2)
	for key, value := range item {
		flat[key] = value
	}
	if _, exists := flat["status"]; !exists {
		if status, ok := obj["status"]; ok {
			flat["status"] = status
		}
	}
	if toolJSONString(flat, "title") == "" {
		if title := toolJSONString(item, "description"); title != "" {
			flat["title"] = title
		}
	}
	encoded, err := json.Marshal(flat)
	if err != nil {
		return ""
	}
	return string(encoded)
}

func extractToolOutputJSONRaw(resultContent string) string {
	raw := strings.TrimSpace(resultContent)
	raw = strings.TrimPrefix(raw, "[Tool Output]\n")
	raw = strings.TrimPrefix(raw, "Tool Output: ")
	raw = strings.TrimSpace(raw)
	start := strings.Index(raw, "{")
	end := strings.LastIndex(raw, "}")
	if start >= 0 && end > start {
		return raw[start : end+1]
	}
	return raw
}

func inferMediaActionFromJSONRaw(raw string) string {
	var obj map[string]interface{}
	if json.Unmarshal([]byte(raw), &obj) != nil {
		return ""
	}
	status := strings.ToLower(strings.TrimSpace(fmt.Sprint(obj["status"])))
	if status != "success" && status != "ok" {
		return ""
	}
	fields := obj
	if item, ok := obj["item"].(map[string]interface{}); ok {
		fields = item
	}
	webPath := toolJSONString(fields, "web_path", "path")
	mime := strings.ToLower(toolJSONString(fields, "mime_type", "content_type"))
	mediaType := strings.ToLower(toolJSONString(fields, "media_type"))
	filename := strings.ToLower(toolJSONString(fields, "filename", "file", "file_name"))
	if toolJSONString(fields, "video_id") != "" || strings.Contains(strings.ToLower(toolJSONString(fields, "provider")), "youtube") {
		return "send_youtube_video"
	}
	if strings.HasPrefix(webPath, "/tts/") || strings.HasPrefix(webPath, "/api/agodesk/tts/") {
		return "tts"
	}
	if looksLikeAudioMedia(webPath, mime, mediaType, filename) {
		if status == "ok" {
			return "generate_music"
		}
		return "send_audio"
	}
	if looksLikeVideoMedia(webPath, mime, filename) {
		if status == "ok" {
			return "generate_video"
		}
		return "send_video"
	}
	if strings.Contains(webPath, "/files/generated_images/") || strings.Contains(webPath, "/files/images/") || strings.HasPrefix(mime, "image/") {
		return "send_image"
	}
	if strings.HasSuffix(filename, ".stl") || strings.EqualFold(toolJSONString(fields, "format"), "stl") {
		return "send_stl"
	}
	if strings.Contains(webPath, "/files/documents/") {
		return "send_document"
	}
	return ""
}

func toolJSONString(obj map[string]interface{}, keys ...string) string {
	for _, key := range keys {
		value, ok := obj[key]
		if !ok {
			continue
		}
		text := strings.TrimSpace(fmt.Sprint(value))
		if text != "" && text != "<nil>" {
			return text
		}
	}
	return ""
}

func looksLikeAudioMedia(webPath, mime, mediaType, filename string) bool {
	if strings.Contains(webPath, "/files/audio/") || strings.Contains(webPath, "/api/agodesk/media/audio/") {
		return true
	}
	if strings.HasPrefix(mime, "audio/") || mediaType == "music" || mediaType == "audio" {
		return true
	}
	for _, ext := range []string{".mp3", ".m4a", ".wav", ".ogg", ".flac", ".aac", ".opus"} {
		if strings.HasSuffix(filename, ext) || strings.Contains(strings.ToLower(webPath), ext) {
			return true
		}
	}
	return false
}

func looksLikeVideoMedia(webPath, mime, filename string) bool {
	if strings.Contains(webPath, "/files/generated_videos/") || strings.Contains(webPath, "/api/agodesk/media/generated_videos/") {
		return true
	}
	if strings.HasPrefix(mime, "video/") {
		return true
	}
	for _, ext := range []string{".mp4", ".webm", ".mov", ".ogv"} {
		if strings.HasSuffix(filename, ext) || strings.Contains(strings.ToLower(webPath), ext) {
			return true
		}
	}
	return false
}

func compactMemoryForPrompt(text string, maxLen int) string {
	text = sanitizeMemoryForPrompt(text)
	if maxLen <= 0 || len(text) <= maxLen {
		return text
	}
	const marker = "…"
	if maxLen < len(marker) {
		return ""
	}
	end := maxLen - len(marker)
	for end > 0 && !utf8.RuneStart(text[end]) {
		end--
	}
	return strings.TrimSpace(text[:end]) + marker
}

func compactKnowledgeContextForPrompt(text string, maxBytes int) string {
	entries := strings.Split(sanitizeMemoryForPrompt(text), "\n- [")
	for i := 1; i < len(entries); i++ {
		entries[i] = "- [" + entries[i]
	}
	return kgquery.FitEntries(entries, "\n", maxBytes)
}

const (
	// shortQueryRAGMaxBytes is the length (in bytes) below which a user message
	// counts as a short query for the RAG relevance filter.
	shortQueryRAGMaxBytes = 40
	// shortQueryRAGMinScore is the minimum blended score a memory needs to be
	// served for a short query.
	shortQueryRAGMinScore = 0.50
)

// filterShortQueryRAGMemories drops weakly ranked memories for short messages
// (<40 bytes). Very short messages such as "versuche es erneut" are
// semantically close to old error messages and would otherwise pull in
// contextually irrelevant memories. The threshold is deliberately soft (0.50)
// so that highly relevant old memories survive. There is no top-1 fallback:
// when nothing reaches the threshold the turn gets no retrieved memory at all
// instead of the least-bad match. Longer messages are returned unchanged.
func filterShortQueryRAGMemories(lastUserMsg string, ranked []rankedMemory) []rankedMemory {
	if len(lastUserMsg) >= shortQueryRAGMaxBytes || len(ranked) == 0 {
		return ranked
	}
	var filtered []rankedMemory
	for _, r := range ranked {
		if r.score >= shortQueryRAGMinScore {
			filtered = append(filtered, r)
		}
	}
	return filtered
}

// memoryExcerptMinBytes is the least amount of memory text worth keeping as an
// excerpt. With less room completeMemoryForPrompt falls back to a bare pointer.
const memoryExcerptMinBytes = 60

// completeMemoryForPrompt returns the sanitized memory when it fits into
// maxBytes. An over-long memory with a docID becomes an excerpt of its
// beginning followed by a recall_memory pointer (the whole entry stays within
// maxBytes); when maxBytes leaves less than memoryExcerptMinBytes for the
// excerpt it degrades to the bare pointer. Without a docID there is nothing to
// point at and the entry is dropped via FitEntries.
func completeMemoryForPrompt(text, docID string, maxBytes int) string {
	text = sanitizeMemoryForPrompt(text)
	if len(text) <= maxBytes {
		return text
	}
	if docID != "" {
		suffix := " … [memory:" + docID + "] (truncated; use recall_memory for the full text)"
		if excerpt := memoryExcerptForPrompt(text, maxBytes-len(suffix)); excerpt != "" {
			return excerpt + suffix
		}
		return kgquery.FitEntries([]string{"[memory:" + docID + "] (content omitted; use recall_memory)"}, "", maxBytes)
	}
	return kgquery.FitEntries([]string{text}, "", maxBytes)
}

// memoryExcerptForPrompt returns the longest beginning of text (which must be
// longer than maxBytes) that fits into maxBytes. The cut falls on a rune
// boundary and, when that keeps at least half of the available bytes, on the
// last whitespace so words are not split. It returns "" if maxBytes is below
// memoryExcerptMinBytes.
func memoryExcerptForPrompt(text string, maxBytes int) string {
	if maxBytes < memoryExcerptMinBytes || maxBytes >= len(text) {
		return ""
	}
	end := maxBytes
	for end > 0 && !utf8.RuneStart(text[end]) {
		end--
	}
	// A cut that already sits in front of whitespace ends on a word boundary.
	if next, _ := utf8.DecodeRuneInString(text[end:]); !unicode.IsSpace(next) {
		if idx := strings.LastIndexFunc(text[:end], unicode.IsSpace); idx >= end/2 {
			end = idx
		}
	}
	return strings.TrimRightFunc(text[:end], unicode.IsSpace)
}

const (
	aggressiveRetrievedMemoriesChars = 1500
	aggressiveAutoRAGMemoryChars     = 320
	aggressiveDetailedRAGMemoryChars = 700
	aggressivePredictedMemoriesChars = 260
	aggressiveRecentOverviewChars    = 700
	aggressiveKnowledgeContextChars  = 800
	aggressiveErrorPatternChars      = 700
	aggressiveLearnedRulesChars      = 480
	aggressiveReuseContextChars      = 700
	aggressiveAvailableContextChars  = 1600
	runtimeOperationalIssueChars     = 600
	runtimeCurrentToolRouteChars     = 500
)

type promptMemoryEntry struct {
	docID string
	text  string
}

const (
	// ragPromptEntrySeparator joins the retrieved-memory entries in
	// flags.RetrievedMemories; applyAggressivePromptContextBudgets splits and
	// re-fits the section on the same separator.
	ragPromptEntrySeparator = "\n---\n"
	// minRAGPromptEntryBytes is the smallest remaining budget in which a further
	// memory is still worth adding (a bare recall pointer with a UUID is ~80 bytes).
	minRAGPromptEntryBytes = 120
)

// buildAggressiveRAGPromptEntries renders the served memories in rank order.
// The top memory may use the deep-details path (full text, aggressiveDetailedRAGMemoryChars);
// every other memory is capped at aggressiveAutoRAGMemoryChars. The entries
// joined with ragPromptEntrySeparator never exceed aggressiveRetrievedMemoriesChars,
// the budget applyAggressivePromptContextBudgets later enforces on the whole
// section: once it is used up the remaining memories are dropped, and the
// last kept memory is shortened to the space left.
func buildAggressiveRAGPromptEntries(served []rankedMemory, wantsDeepDetails bool, getFull func(string) (string, error)) []promptMemoryEntry {
	return buildAggressiveRAGPromptEntriesWithin(served, wantsDeepDetails, getFull, aggressiveRetrievedMemoriesChars)
}

// buildAggressiveRAGPromptEntriesWithin is buildAggressiveRAGPromptEntries with
// an explicit byte budget for the joined entries. ExecuteAgentLoop passes
// ragMemoryBudgetAfterSections so the follow-up sections that trail the
// memories keep their room.
func buildAggressiveRAGPromptEntriesWithin(served []rankedMemory, wantsDeepDetails bool, getFull func(string) (string, error), budget int) []promptMemoryEntry {
	if len(served) == 0 || budget < minRAGPromptEntryBytes {
		return nil
	}
	entries := make([]promptMemoryEntry, 0, len(served))
	used := 0 // bytes of the entries so far, joined with ragPromptEntrySeparator
	for i, item := range served {
		room := budget - used
		if len(entries) > 0 {
			room -= len(ragPromptEntrySeparator)
			if room < minRAGPromptEntryBytes {
				break
			}
		}
		var text string
		if i == 0 && wantsDeepDetails && getFull != nil && item.docID != "" {
			if full, err := getFull(item.docID); err == nil && full != "" && shouldServeRAGMemory(full) {
				const header = "[Detailed Memory]\n"
				text = header + completeMemoryForPrompt(full, item.docID, min(aggressiveDetailedRAGMemoryChars, room)-len(header))
			}
		}
		if text == "" {
			text = completeMemoryForPrompt(item.text, item.docID, min(aggressiveAutoRAGMemoryChars, room))
		}
		if text == "" {
			continue
		}
		if len(entries) > 0 {
			used += len(ragPromptEntrySeparator)
		}
		used += len(text)
		entries = append(entries, promptMemoryEntry{docID: item.docID, text: text})
	}
	return entries
}

// followUpPromptSectionChars caps each of the follow-up sections that trail the
// retrieved memories in flags.RetrievedMemories.
const followUpPromptSectionChars = 230

// buildFollowUpPromptSections reads the pending follow-ups, the recent day
// anchors and the last 72h episodes that are relevant to lastUserMsg and
// renders each non-empty group as one section (see formatFollowUpPromptSections).
// The pending actions are returned as well so the caller can resolve them later.
// The sections are built before the memories are packed so that
// ragMemoryBudgetAfterSections knows their real size.
func buildFollowUpPromptSections(stm *memory.SQLiteMemory, lastUserMsg string) ([]string, []memory.EpisodicMemory) {
	if stm == nil || lastUserMsg == "" {
		return nil, nil
	}
	var pending []memory.EpisodicMemory
	if actions, err := stm.GetPendingEpisodicActionsForQuery(lastUserMsg, 1); err == nil {
		pending = actions
	}
	var anchors, episodes []string
	if lines, err := stm.GetRecentDayAnchors(5); err == nil {
		anchors = selectRelevantRecentMemoryLines(lastUserMsg, lines, 1)
	}
	if cards, err := stm.GetRecentEpisodicMemoryCards(72, 5); err == nil {
		for _, card := range cards {
			if card.Source == "memory_analysis" && card.Title == operationalDetailTitle {
				if !operationalDetailRelevant(lastUserMsg, card.Summary) {
					continue
				}
				episodes = []string{card.PromptLine()}
			} else {
				episodes = selectRelevantRecentMemoryLines(lastUserMsg, []string{card.PromptLine()}, 1)
			}
			if len(episodes) != 0 {
				break
			}
		}
	}
	return formatFollowUpPromptSections(pending, anchors, episodes), pending
}

// formatFollowUpPromptSections renders "[Pending Follow-Ups]", "[Recent Day
// Anchors]" and "[Last 72h Episodes]" (in this order, each capped at
// followUpPromptSectionChars); a group without entries yields no section.
func formatFollowUpPromptSections(pending []memory.EpisodicMemory, anchors, episodes []string) []string {
	var sections []string
	add := func(header string, lines []string) {
		if len(lines) == 0 {
			return
		}
		if section := compactMemoryForPrompt(header+"\n- "+strings.Join(lines, "\n- "), followUpPromptSectionChars); section != "" {
			sections = append(sections, section)
		}
	}
	pendingLines := make([]string, 0, len(pending))
	for _, action := range pending {
		line := action.EventDate + " | " + action.Title + " — " + action.Summary
		if trigger := strings.TrimSpace(action.TriggerQuery); trigger != "" {
			line += " | trigger: " + trigger
		}
		pendingLines = append(pendingLines, line)
	}
	add("[Pending Follow-Ups]", pendingLines)
	add("[Recent Day Anchors]", anchors)
	add("[Last 72h Episodes]", episodes)
	return sections
}

// appendPromptSections appends the sections to the retrieved-memories text with
// ragPromptEntrySeparator, keeping the memories first.
func appendPromptSections(existing string, sections []string) string {
	for _, section := range sections {
		if existing == "" {
			existing = section
		} else {
			existing += ragPromptEntrySeparator + section
		}
	}
	return existing
}

// ragMemoryBudgetAfterSections returns what is left of
// aggressiveRetrievedMemoriesChars for the memory entries once the sections
// (each behind a ragPromptEntrySeparator) are reserved. Memories packed into
// this budget plus the sections fit applyAggressivePromptContextBudgets without
// the final fit cutting anything.
func ragMemoryBudgetAfterSections(sections []string) int {
	budget := aggressiveRetrievedMemoriesChars
	for _, section := range sections {
		budget -= len(ragPromptEntrySeparator) + len(section)
	}
	return max(budget, 0)
}

// recordPackedRAGMemories counts as used only the served memories that made it
// into the prompt (entries): their access counter and usage record are updated
// (when stm is set) and their IDs are added to the used-ID set. A memory the
// packer dropped stays untouched so it can be served on a later turn.
func recordPackedRAGMemories(stm *memory.SQLiteMemory, sessionID string, usedDocIDs map[string]int, served []rankedMemory, entries []promptMemoryEntry) {
	packed := make([]rankedMemory, 0, len(entries))
	for _, entry := range entries {
		if entry.docID == "" {
			continue
		}
		for _, item := range served {
			if item.docID == entry.docID {
				packed = append(packed, item)
				break
			}
		}
	}
	if stm != nil {
		for _, item := range packed {
			_ = stm.UpdateMemoryAccess(item.docID)
			_ = stm.RecordMemoryUsage(item.docID, "ltm_retrieved", sessionID, item.score, false)
		}
	}
	markMemoryDocIDsUsed(usedDocIDs, packed)
}

func selectRAGMemoriesForOnDemand(ranked []rankedMemory, cfg config.MemoryOnDemandRetrievalConfig, logger *slog.Logger) ([]rankedMemory, []rankedMemory) {
	if len(ranked) == 0 {
		return nil, nil
	}
	essentialLimit := cfg.MaxEssentialMemories
	if essentialLimit <= 0 {
		essentialLimit = 1
	}
	if !cfg.Enabled {
		return selectServedRAGMemories(ranked, 1, logger), nil
	}
	availableLimit := cfg.MaxAvailableMemories
	if availableLimit < 0 {
		availableLimit = 0
	}
	served := selectServedRAGMemories(ranked, essentialLimit+availableLimit, logger)
	if len(served) <= essentialLimit {
		return served, nil
	}
	essential := append([]rankedMemory(nil), served[:essentialLimit]...)
	available := append([]rankedMemory(nil), served[essentialLimit:]...)
	return essential, available
}

func buildAvailableMemoryIndex(available []rankedMemory, maxChars int) string {
	lines := make([]string, 0, len(available))
	for _, item := range available {
		if strings.TrimSpace(item.docID) == "" || strings.TrimSpace(item.text) == "" {
			continue
		}
		teaser := compactMemoryForPrompt(item.text, 96)
		lines = append(lines, "- [memory:"+item.docID+"] source=ltm score="+formatScore(item.score)+" - "+teaser)
	}
	return kgquery.FitEntries(lines, "\n", maxChars)
}

func appendAvailableContextIndex(existing, addition string, maxChars int) string {
	return kgquery.FitEntries(strings.Split(strings.TrimSpace(existing+"\n"+addition), "\n"), "\n", maxChars)
}

func formatScore(score float64) string {
	return strings.TrimRight(strings.TrimRight(fmt.Sprintf("%.2f", score), "0"), ".")
}

func memoryDedupeMapForScope(scope, sessionID string, turnMap map[string]int) map[string]int {
	if turnMap == nil {
		turnMap = make(map[string]int)
	}
	if normalizeMemoryDedupeScope(scope) != "session" || strings.TrimSpace(sessionID) == "" {
		return turnMap
	}

	memoryDedupeSessions.Lock()
	defer memoryDedupeSessions.Unlock()
	return cloneMemoryDedupeMap(memoryDedupeSessions.bySession[sessionID])
}

func persistMemoryDedupeMapForScope(scope, sessionID string, ids map[string]int) {
	if normalizeMemoryDedupeScope(scope) != "session" || strings.TrimSpace(sessionID) == "" {
		return
	}

	memoryDedupeSessions.Lock()
	defer memoryDedupeSessions.Unlock()
	if len(ids) == 0 {
		delete(memoryDedupeSessions.bySession, sessionID)
		return
	}
	existing := memoryDedupeSessions.bySession[sessionID]
	if existing == nil {
		existing = make(map[string]int, len(ids))
		memoryDedupeSessions.bySession[sessionID] = existing
	}
	for id, count := range ids {
		if strings.TrimSpace(id) == "" || count <= 0 {
			continue
		}
		if count > existing[id] {
			existing[id] = count
		}
	}
	if len(existing) > memoryDedupeSessionMaxIDs {
		delete(memoryDedupeSessions.bySession, sessionID)
	}
}

func normalizeMemoryDedupeScope(scope string) string {
	switch strings.ToLower(strings.TrimSpace(scope)) {
	case "session":
		return "session"
	default:
		return "turn"
	}
}

func cloneMemoryDedupeMap(src map[string]int) map[string]int {
	dst := make(map[string]int, len(src))
	for id, count := range src {
		if strings.TrimSpace(id) == "" || count <= 0 {
			continue
		}
		dst[id] = count
	}
	return dst
}

func applyAggressivePromptContextBudgets(flags *prompts.ContextFlags) {
	if flags == nil {
		return
	}
	flags.RetrievedMemories = kgquery.FitEntries(strings.Split(sanitizeMemoryForPrompt(flags.RetrievedMemories), "\n---\n"), "\n---\n", aggressiveRetrievedMemoriesChars)
	flags.AvailableMemoryContextIndex = kgquery.FitEntries(strings.Split(sanitizeMemoryForPrompt(flags.AvailableMemoryContextIndex), "\n"), "\n", aggressiveAvailableContextChars)
	flags.AvailableKnowledgeContextIndex = kgquery.FitEntries(strings.Split(sanitizeMemoryForPrompt(flags.AvailableKnowledgeContextIndex), "\n"), "\n", aggressiveAvailableContextChars)
	flags.PredictedMemories = compactMemoryForPrompt(flags.PredictedMemories, aggressivePredictedMemoriesChars)
	flags.RecentActivityOverview = compactMemoryForPrompt(flags.RecentActivityOverview, aggressiveRecentOverviewChars)
	flags.KnowledgeContext = compactKnowledgeContextForPrompt(flags.KnowledgeContext, aggressiveKnowledgeContextChars)
	flags.ErrorPatternContext = compactMemoryForPrompt(flags.ErrorPatternContext, aggressiveErrorPatternChars)
	flags.LearnedRulesContext = compactMemoryForPrompt(flags.LearnedRulesContext, aggressiveLearnedRulesChars)
	flags.ReuseContext = compactMemoryForPrompt(flags.ReuseContext, aggressiveReuseContextChars)
}

type runtimePromptContextOptions struct {
	UserText         string
	MessageSource    string
	RecentTools      []string
	SessionUsedTools map[string]bool
	ReuseLookup      ReuseLookupResult
}

func applyRuntimePromptContextPolicy(flags *prompts.ContextFlags, opts runtimePromptContextOptions) {
	if flags == nil {
		return
	}
	flags.CapabilityCreationIntent = flags.CapabilityCreationIntent || shouldInjectCapabilityCreationPrompt(opts.UserText, opts.RecentTools, opts.SessionUsedTools)
	flags.DaemonSkillsIntent = flags.DaemonSkillsIntent || shouldInjectDaemonSkillsPrompt(opts.UserText, opts.RecentTools, opts.SessionUsedTools)
	if flags.InternetExposed && !shouldInjectInternetExposureWarning(opts.UserText, opts.RecentTools, opts.SessionUsedTools, flags) {
		flags.InternetExposed = false
	}
	if !shouldInjectReachableChatChannelsContext(opts.UserText, opts.MessageSource, opts.RecentTools, opts.SessionUsedTools) {
		flags.ChatChannelsContext = ""
	}
	if !shouldInjectSpaceAgentRuntimePrompt(opts.UserText, opts.RecentTools, opts.SessionUsedTools) {
		flags.SpaceAgentEnabled = false
		flags.SpaceAgentPublicURL = ""
	}
	if !shouldInjectUserProfilingPrompt(opts.UserText) {
		flags.UserProfilingEnabled = false
		flags.UserProfileSummary = ""
	}
	if !shouldInjectReuseLookupPrompt(opts.UserText, opts.ReuseLookup) {
		flags.ReuseContext = ""
	}
	applyRuntimePromptContextBudgets(flags)
}

func shouldInjectCapabilityCreationPrompt(userText string, recentTools []string, sessionUsed map[string]bool) bool {
	text := normalizeAdaptiveIntentText(userText)
	cues := []string{
		"create skill", "erstelle skill", "python skill", "agent skill", "agent-skill",
		"skill.md", "skill md", "agentskills", "agentskills io", "codex skill", "claude skill", "skill package",
		"create tool", "erstelle tool", "new tool", "neues tool", "tool bridge",
		"internal_tools", "list_skill_templates", "create_skill_from_template",
		"reusable capability", "wiederverwendbare f higkeit", "wiederverwendbare faehigkeit",
		"create capability", "new capability", "capability creation", "skill template", "tool template",
	}
	if containsAnyRuntimeCue(text, cues) {
		return true
	}
	for _, tool := range recentTools {
		if isCapabilityCreationTool(tool) {
			return true
		}
	}
	for tool := range sessionUsed {
		if isCapabilityCreationTool(tool) {
			return true
		}
	}
	return false
}

func shouldInjectDaemonSkillsPrompt(userText string, recentTools []string, sessionUsed map[string]bool) bool {
	text := normalizeAdaptiveIntentText(userText)
	cues := []string{
		"daemon", "daemon skill", "daemon skills", "manage_daemon", "long-running",
		"long running", "background watcher", "background listener", "background monitor",
		"watcher", "listener", "monitor daemon", "dauerhaft", "hintergrunddienst",
		"hintergrund watcher", "hintergrund monitor", "wake_agent",
	}
	if containsAnyRuntimeCue(text, cues) {
		return true
	}
	for _, tool := range recentTools {
		if isDaemonSkillTool(tool) {
			return true
		}
	}
	for tool := range sessionUsed {
		if isDaemonSkillTool(tool) {
			return true
		}
	}
	return false
}

func shouldInjectInternetExposureWarning(userText string, recentTools []string, sessionUsed map[string]bool, flags *prompts.ContextFlags) bool {
	text := normalizeAdaptiveIntentText(userText)
	cues := []string{
		"homepage", "web deploy", "website", "deploy", "deployment", "caddy",
		"reverse proxy", "reverse-proxy", "public url", "publicly", "internet",
		"expose", "exposed", "domain", "https", "tls", "port", "ports",
		"docker", "container", "network", "netzwerk", "tailscale", "cloudflare",
		"tunnel", "web capture", "screenshot url", "scrape", "crawler",
	}
	if containsAnyRuntimeCue(text, cues) {
		return true
	}
	for _, tool := range recentTools {
		if isInternetExposureTool(tool) {
			return true
		}
	}
	for tool := range sessionUsed {
		if isInternetExposureTool(tool) {
			return true
		}
	}
	if flags != nil {
		for _, tool := range flags.ActiveNativeTools {
			if isInternetExposureTool(tool) {
				return true
			}
		}
	}
	return false
}

func applyRuntimePromptContextBudgets(flags *prompts.ContextFlags) {
	if flags == nil {
		return
	}
	flags.OperationalIssueReminder = compactMemoryForPrompt(flags.OperationalIssueReminder, runtimeOperationalIssueChars)
	flags.CurrentToolRoute = compactMemoryForPrompt(flags.CurrentToolRoute, runtimeCurrentToolRouteChars)
}

func shouldInjectReachableChatChannelsContext(userText, messageSource string, recentTools []string, sessionUsed map[string]bool) bool {
	source := strings.TrimSpace(strings.ToLower(messageSource))
	if source != "" && source != "web_chat" {
		return true
	}
	text := normalizeAdaptiveIntentText(userText)
	cues := []string{
		"send", "sende", "sent", "message", "nachricht", "benachrichtig", "notify",
		"notification", "telegram", "whatsapp", "discord", "ntfy", "pushover", "sms", "rocketchat",
		"rocket chat", "agodesk", "kontakt", "contact", "chat channel", "kanal",
	}
	if containsAnyRuntimeCue(text, cues) {
		return true
	}
	for _, tool := range recentTools {
		if isChatChannelTool(tool) {
			return true
		}
	}
	for tool := range sessionUsed {
		if isChatChannelTool(tool) {
			return true
		}
	}
	return false
}

func shouldInjectSpaceAgentRuntimePrompt(userText string, recentTools []string, sessionUsed map[string]bool) bool {
	text := normalizeAdaptiveIntentText(userText)
	cues := []string{
		"space agent", "space_agent", "sidecar", "delegier", "delegate", "delegation",
		"workspace handoff", "workspace übergabe", "workspace uebergabe", "arbeitsbereich",
		"parallel", "subagent", "co agent", "coagent",
	}
	if containsAnyRuntimeCue(text, cues) {
		return true
	}
	for _, tool := range recentTools {
		if strings.EqualFold(strings.TrimSpace(tool), "space_agent") {
			return true
		}
	}
	for tool := range sessionUsed {
		if strings.EqualFold(strings.TrimSpace(tool), "space_agent") {
			return true
		}
	}
	return false
}

func shouldInjectUserProfilingPrompt(userText string) bool {
	text := normalizeAdaptiveIntentText(userText)
	cues := []string{
		"profile", "profil", "präferenz", "praeferenz", "präferenzen", "praeferenzen",
		"pr ferenz", "pr ferenzen",
		"preference", "preferences", "personalisiert", "personalisiere", "personalisierung",
		"about me", "über mich", "ueber mich", "ber mich", "was weisst du", "was wei t du",
		"kennst du über mich", "kennst du ueber mich", "kennst du ber mich", "user profile", "nutzerprofil",
	}
	return containsAnyRuntimeCue(text, cues)
}

func shouldInjectOperationalIssueReminderForTurn(userText, reminder string, debugOrError bool) bool {
	if strings.TrimSpace(reminder) == "" {
		return false
	}
	text := normalizeAdaptiveIntentText(userText)
	if debugOrError || containsAnyRuntimeCue(text, []string{
		"debug", "fehler", "error", "failed", "failure", "problem", "probleme",
		"log", "logs", "kaputt", "hängt", "haengt", "trace", "stacktrace",
	}) {
		return true
	}
	reminderTokens := runtimeCueTokenSet(normalizeAdaptiveIntentText(reminder))
	for token := range runtimeCueTokenSet(text) {
		if reminderTokens[token] {
			return true
		}
	}
	return false
}

func isChatChannelTool(name string) bool {
	name = strings.ToLower(strings.TrimSpace(name))
	if name == "" {
		return false
	}
	cues := []string{
		"telegram", "whatsapp", "discord", "ntfy", "pushover", "sms", "rocketchat", "rocket_chat",
		"send_notification", "send_message", "send_sms", "send_image", "send_video",
	}
	return containsAnyRuntimeCue(name, cues)
}

func isCapabilityCreationTool(name string) bool {
	name = strings.ToLower(strings.TrimSpace(name))
	if name == "" {
		return false
	}
	cues := []string{
		"create_skill_from_template", "list_skill_templates", "skills_engine",
		"execute_skill", "list_agent_skills", "activate_agent_skill",
		"run_agent_skill_script", "run_tool", "tool_bridge",
	}
	return containsAnyRuntimeCue(name, cues)
}

func isDaemonSkillTool(name string) bool {
	name = strings.ToLower(strings.TrimSpace(name))
	if name == "" {
		return false
	}
	return strings.Contains(name, "daemon") || strings.EqualFold(name, "manage_daemon")
}

func isInternetExposureTool(name string) bool {
	name = strings.ToLower(strings.TrimSpace(name))
	if name == "" {
		return false
	}
	cues := []string{
		"homepage", "docker", "container", "network", "network_ping", "network_scan",
		"upnp", "fritzbox", "tailscale", "cloudflare", "tunnel", "web_capture",
		"web_scraper", "browser_automation", "api_request", "http", "netlify",
		"vercel", "s3", "caddy",
	}
	return containsAnyRuntimeCue(name, cues)
}

func containsAnyRuntimeCue(text string, cues []string) bool {
	for _, cue := range cues {
		if strings.Contains(text, cue) {
			return true
		}
	}
	return false
}

func runtimeCueTokenSet(text string) map[string]bool {
	tokens := make(map[string]bool)
	for _, token := range strings.Fields(text) {
		token = strings.Trim(token, ".,:;!?()[]{}\"'")
		if len(token) >= 4 {
			tokens[token] = true
		}
	}
	return tokens
}

func shouldInjectSpecialistAwareness(userText, suggestion string) bool {
	text := normalizeAdaptiveIntentText(userText + " " + suggestion)
	if text == "" {
		return false
	}
	cues := []string{
		"co agent", "coagent", "co agents", "specialist", "specialists",
		"spezialist", "spezialisten", "delegier", "delegat", "parallel",
		"subagent", "researcher", "reviewer", "security expert",
		"expert agent", "worker agent",
	}
	for _, cue := range cues {
		if strings.Contains(text, cue) {
			return true
		}
	}
	return false
}

func shouldExposeRuntimePaths(userText string, recentTools []string, sessionUsed map[string]bool) bool {
	text := normalizeAdaptiveIntentText(userText)
	cues := []string{
		"skill", "skills", "agent skill", "skill md", "agentskills",
		"create skill", "python skill", "custom tool", "create tool",
		"save tool", "run tool", "tool erstellen", "werkzeug erstellen",
		"skript", "script", "tool bridge",
	}
	for _, cue := range cues {
		if strings.Contains(text, cue) {
			return true
		}
	}
	for _, name := range recentTools {
		if isRuntimePathTool(name) {
			return true
		}
	}
	for name := range sessionUsed {
		if isRuntimePathTool(name) {
			return true
		}
	}
	return false
}

func shouldInjectComposioContext(userText, composioContext string) bool {
	text := normalizeAdaptiveIntentText(userText)
	if text == "" || strings.TrimSpace(composioContext) == "" {
		return false
	}
	if strings.Contains(text, "composio") {
		return true
	}
	for _, line := range strings.Split(composioContext, "\n") {
		line = strings.TrimSpace(line)
		if !strings.HasPrefix(line, "-") {
			continue
		}
		slug := strings.TrimSpace(strings.TrimPrefix(strings.SplitN(line, ":", 2)[0], "-"))
		if slug != "" && strings.Contains(text, normalizeAdaptiveIntentText(slug)) {
			return true
		}
	}
	return false
}

func shouldInjectAgentSkillsCatalog(userText string) bool {
	text := normalizeAdaptiveIntentText(userText)
	for _, cue := range []string{
		"agent skill", "agent skills", "skill md", "skills katalog", "skills catalog",
		"aktiviere skill", "activate skill", "nutze skill", "use skill", "workflow paket",
	} {
		if strings.Contains(text, cue) {
			return true
		}
	}
	return false
}

func shouldInjectCodingRules(userText string) bool {
	text := normalizeAdaptiveIntentText(userText)
	for _, cue := range []string{
		"code", "coding", "implement", "programmier", "refactor", "debug", "bugfix",
		"quellcode", "source code", "skript", "script", "unit test", "integration test",
		"go datei", "python funktion", "javascript", "typescript",
	} {
		if strings.Contains(text, cue) {
			return true
		}
	}
	return false
}

func isRuntimePathTool(name string) bool {
	switch strings.TrimSpace(name) {
	case "execute_skill", "run_tool", "create_skill_from_template", "save_tool",
		"list_skills", "list_agent_skills", "activate_agent_skill", "run_agent_skill_script",
		"execute_python", "file_editor":
		return true
	default:
		return false
	}
}

func sanitizeMemoryForPrompt(text string) string {
	text = strings.TrimSpace(text)
	for i := 0; i < 2; i++ {
		text = security.StripThinkingTags(text)
		unescaped := html.UnescapeString(text)
		if unescaped == text {
			break
		}
		text = unescaped
	}
	return strings.TrimSpace(security.StripThinkingTags(text))
}

func wantsDetailedMemory(query string) bool {
	q := strings.ToLower(query)
	cues := []string{
		"detail", "details", "exact", "specific", "precise",
		"genau", "details", "welche", "wann", "konkret",
	}
	for _, cue := range cues {
		if strings.Contains(q, cue) {
			return true
		}
	}
	return false
}

func selectServedRAGMemories(ranked []rankedMemory, topK int, logger *slog.Logger) []rankedMemory {
	if topK <= 0 || len(ranked) == 0 {
		return nil
	}
	served := make([]rankedMemory, 0, topK)
	for _, item := range ranked {
		if !shouldServeRAGMemory(item.text) {
			if logger != nil {
				logger.Debug("[RAG] Dropped stale transient memory", "preview", Truncate(item.text, 80))
			}
			continue
		}
		served = append(served, item)
		if len(served) >= topK {
			break
		}
	}
	return served
}

func trim422Messages(msgs []openai.ChatCompletionMessage) []openai.ChatCompletionMessage {
	toolResponseIDs := make(map[string]bool, len(msgs))
	for _, m := range msgs {
		if m.Role == openai.ChatMessageRoleTool && m.ToolCallID != "" {
			toolResponseIDs[m.ToolCallID] = true
		}
	}

	type toolRound struct {
		assistantIdx int
		assistant    openai.ChatCompletionMessage
		toolResults  []openai.ChatCompletionMessage
	}
	var rounds []toolRound
	var nonToolMsgs []openai.ChatCompletionMessage

	for i := 0; i < len(msgs); i++ {
		m := msgs[i]
		switch m.Role {
		case openai.ChatMessageRoleTool:
			continue
		case openai.ChatMessageRoleAssistant:
			if len(m.ToolCalls) > 0 {
				round := toolRound{assistantIdx: len(nonToolMsgs), assistant: m}
				for j := i + 1; j < len(msgs); j++ {
					if msgs[j].Role == openai.ChatMessageRoleTool {
						for _, tc := range m.ToolCalls {
							// Require both IDs to be non-empty — "" == "" is a false match
							// that causes the API to return 400 "tool_call_id  is not found".
							if tc.ID != "" && msgs[j].ToolCallID != "" && msgs[j].ToolCallID == tc.ID {
								round.toolResults = append(round.toolResults, msgs[j])
								break
							}
						}
						if len(round.toolResults) == len(m.ToolCalls) {
							break
						}
					} else {
						break
					}
				}
				rounds = append(rounds, round)
				for j := i + 1; j < len(msgs) && msgs[j].Role == openai.ChatMessageRoleTool; j++ {
					i = j
				}
				continue
			}
			nonToolMsgs = append(nonToolMsgs, m)
		default:
			nonToolMsgs = append(nonToolMsgs, m)
		}
	}

	lastCompleteRound := -1
	hasAnyEmptyID := false
	for ri := len(rounds) - 1; ri >= 0; ri-- {
		r := rounds[ri]
		if len(r.toolResults) != len(r.assistant.ToolCalls) {
			continue
		}
		// Exclude rounds where any ToolCall has an empty ID — empty IDs cause
		// the API to return 400 "tool_call_id  is not found".
		validIDs := true
		for _, tc := range r.assistant.ToolCalls {
			if tc.ID == "" {
				validIDs = false
				hasAnyEmptyID = true
				break
			}
		}
		if validIDs {
			for _, tc := range r.assistant.ToolCalls {
				if args := strings.TrimSpace(tc.Function.Arguments); args != "" && !json.Valid([]byte(args)) {
					validIDs = false
					break
				}
			}
		}
		if validIDs {
			lastCompleteRound = ri
			break
		}
	}

	sysEnd := 0
	for sysEnd < len(nonToolMsgs) && nonToolMsgs[sysEnd].Role == openai.ChatMessageRoleSystem {
		sysEnd++
	}

	// Nuclear option: if ALL rounds have empty/mismatched IDs, the LLM is
	// consistently generating broken tool_call_ids. Strip ALL tool call history
	// and give it a clean slate with only system + last user message, so it
	// can't produce the same 400 error in an infinite loop.
	if hasAnyEmptyID && lastCompleteRound < 0 {
		// Keep only system messages + the last user message
		var lastUserMsg *openai.ChatCompletionMessage
		for i := len(nonToolMsgs) - 1; i >= 0; i-- {
			if nonToolMsgs[i].Role == openai.ChatMessageRoleUser {
				lastUserMsg = &nonToolMsgs[i]
				break
			}
		}
		trimmed := make([]openai.ChatCompletionMessage, 0, sysEnd+1)
		trimmed = append(trimmed, nonToolMsgs[:sysEnd]...)
		if lastUserMsg != nil {
			trimmed = append(trimmed, *lastUserMsg)
		}
		trimmed = append(trimmed, openai.ChatCompletionMessage{
			Role:    openai.ChatMessageRoleUser,
			Content: "[The previous tool call history was cleared because all tool calls had empty IDs. Please summarise what you were doing and continue from the last user request.]",
		})
		return trimmed
	}

	conversation := nonToolMsgs[sysEnd:]
	if len(conversation) > 4 {
		conversation = conversation[len(conversation)-4:]
	}
	for len(conversation) > 0 && conversation[0].Role != openai.ChatMessageRoleUser {
		conversation = conversation[1:]
	}

	trimmed := make([]openai.ChatCompletionMessage, 0, sysEnd+len(conversation)+1)
	trimmed = append(trimmed, nonToolMsgs[:sysEnd]...)

	if lastCompleteRound >= 0 {
		r := rounds[lastCompleteRound]
		trimmed = append(trimmed, r.assistant)
		trimmed = append(trimmed, r.toolResults...)
	}

	trimmed = append(trimmed, conversation...)
	trimmed = append(trimmed, openai.ChatCompletionMessage{
		Role:    openai.ChatMessageRoleUser,
		Content: "[The previous tool call history was trimmed due to a provider error. Please summarise what you were doing and continue.]",
	})

	// Final pass: run the shared sanitizer to catch any remaining orphaned
	// tool results that the round-based trimming above may have missed.
	// If the sanitizer still finds problems, fall back to the nuclear option
	// (strip ALL tool messages and keep only system + last user message).
	if sanitized, dropped := SanitizeToolMessages(trimmed); dropped > 0 {
		// Nuclear fallback: strip everything except system + last user message
		var lastUserMsg *openai.ChatCompletionMessage
		for i := len(nonToolMsgs) - 1; i >= 0; i-- {
			if nonToolMsgs[i].Role == openai.ChatMessageRoleUser {
				lastUserMsg = &nonToolMsgs[i]
				break
			}
		}
		nuclear := make([]openai.ChatCompletionMessage, 0, sysEnd+2)
		nuclear = append(nuclear, nonToolMsgs[:sysEnd]...)
		if lastUserMsg != nil {
			nuclear = append(nuclear, *lastUserMsg)
		}
		nuclear = append(nuclear, openai.ChatCompletionMessage{
			Role:    openai.ChatMessageRoleUser,
			Content: "[The previous tool call history was cleared due to persistent provider errors. Please summarise what you were doing and continue from the last user request.]",
		})
		return nuclear
	} else {
		trimmed = sanitized
	}

	return trimmed
}

// queuePendingToolCalls appends newly discovered pending tool calls to the
// current loop-local queue and immediately mirrors the result back into the
// shared loop state. Native multi-tool responses are executed from
// agentLoopState.pendingTCs inside executeAgentToolTurn, so keeping only the
// local slice up to date can drop later tool results and break provider-side
// tool_call_id matching.
func queuePendingToolCalls(state *agentLoopState, existing []ToolCall, newCalls []ToolCall) []ToolCall {
	if len(newCalls) == 0 {
		return existing
	}
	queued := append(existing, newCalls...)
	if state != nil {
		state.pendingTCs = queued
	}
	return queued
}

// SanitizeToolMessages validates and repairs tool-call integrity in a message
// slice. It ensures every role=tool message directly follows the assistant
// message that declared its tool_call_id, and strips unmatched tool calls from
// assistant messages. This is the last line of defence before sending messages
// to the LLM provider.
//
// Returns the (possibly modified) message slice and the number of dropped
// messages.
func SanitizeToolMessages(msgs []openai.ChatCompletionMessage) ([]openai.ChatCompletionMessage, int) {
	if len(msgs) == 0 {
		return msgs, 0
	}

	dropped := 0
	repaired := make([]openai.ChatCompletionMessage, 0, len(msgs))

	for i := 0; i < len(msgs); i++ {
		m := msgs[i]
		switch {
		case m.Role == openai.ChatMessageRoleTool:
			dropped++
			continue
		case m.Role != openai.ChatMessageRoleAssistant || len(m.ToolCalls) == 0:
			repaired = append(repaired, m)
			continue
		}

		expectedIDs := make(map[string]bool, len(m.ToolCalls))
		for _, tc := range m.ToolCalls {
			id := strings.TrimSpace(tc.ID)
			if id != "" {
				expectedIDs[id] = true
			}
		}
		if len(expectedIDs) == 0 {
			m.ToolCalls = nil
			if strings.TrimSpace(m.Content) == "" {
				dropped++
				continue
			}
			repaired = append(repaired, m)
			continue
		}

		consumedIDs := make(map[string]bool, len(expectedIDs))
		toolResults := make([]openai.ChatCompletionMessage, 0, len(expectedIDs))
		j := i + 1
		for j < len(msgs) && msgs[j].Role == openai.ChatMessageRoleTool {
			toolMsg := msgs[j]
			id := strings.TrimSpace(toolMsg.ToolCallID)
			if id == "" || !expectedIDs[id] || consumedIDs[id] {
				dropped++
				j++
				continue
			}
			consumedIDs[id] = true
			toolResults = append(toolResults, toolMsg)
			j++
		}

		matched := make([]openai.ToolCall, 0, len(m.ToolCalls))
		for _, tc := range m.ToolCalls {
			id := strings.TrimSpace(tc.ID)
			if id != "" && consumedIDs[id] {
				matched = append(matched, tc)
			}
		}
		if len(matched) == 0 {
			if strings.TrimSpace(m.Content) == "" {
				dropped++
			} else {
				m.ToolCalls = nil
				repaired = append(repaired, m)
			}
			i = j - 1
			continue
		}

		m.ToolCalls = matched
		repaired = append(repaired, m)
		repaired = append(repaired, toolResults...)
		i = j - 1
	}

	return repaired, dropped
}

var todoCheckboxLinePrefixes = []string{
	"- [ ] ",
	"- [x] ",
	"- [X] ",
	"* [ ] ",
	"* [x] ",
	"* [X] ",
}

func stripLeakedTodoList(content string) string {
	lines := strings.Split(content, "\n")
	filtered := make([]string, 0, len(lines))
	removed := 0
	for _, line := range lines {
		isTodo := false
		trimmed := strings.TrimLeft(line, " \t")
		for _, prefix := range todoCheckboxLinePrefixes {
			if strings.HasPrefix(trimmed, prefix) {
				isTodo = true
				break
			}
		}
		if isTodo {
			removed++
			continue
		}
		filtered = append(filtered, line)
	}
	result := strings.Join(filtered, "\n")
	result = strings.TrimSpace(result)
	if removed > 0 && result == "" {
		return content
	}
	return result
}
