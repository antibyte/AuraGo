package agent

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"aurago/internal/prompts"
	promptsembed "aurago/prompts"
)

const systemPromptCacheTTL = 30 * time.Second

type systemPromptCacheKey struct {
	PromptsDir               string   `json:"prompts_dir"`
	PromptSourceFingerprint  string   `json:"prompt_source_fingerprint"`
	PromptCacheGeneration    uint64   `json:"prompt_cache_generation"`
	CoreMemory               string   `json:"core_memory"`
	EnabledTools             []string `json:"enabled_tools"`
	FeatureToggles           []string `json:"feature_toggles"`
	SkipIntegrationTools     []string `json:"skip_integration_tools"`
	ActiveNativeTools        []string `json:"active_native_tools"`
	EnabledNativeTools       []string `json:"enabled_native_tools"`
	AdaptiveFilteredTools    []string `json:"adaptive_filtered_tools"`
	Tier                     string   `json:"tier"`
	IsMission                bool     `json:"is_mission"`
	IsCoAgent                bool     `json:"is_co_agent"`
	IsEgg                    bool     `json:"is_egg"`
	IsErrorState             bool     `json:"is_error_state"`
	RequiresCoding           bool     `json:"requires_coding"`
	SystemLanguage           string   `json:"system_language"`
	CorePersonality          string   `json:"core_personality"`
	AdditionalPrompt         string   `json:"additional_prompt"`
	InnerVoice               string   `json:"inner_voice"`
	PredictedGuidesHash      string   `json:"predicted_guides_hash"`
	HighPriorityNotes        string   `json:"high_priority_notes"`
	AgentSkillsCatalog       string   `json:"agent_skills_catalog"`
	PlannerContext           string   `json:"planner_context"`
	DailyTodoReminder        string   `json:"daily_todo_reminder"`
	OperationalIssueReminder string   `json:"operational_issue_reminder"`
	CurrentToolRoute         string   `json:"current_tool_route"`
	SessionTodoItems         string   `json:"session_todo_items"`
	WebhooksDefinitions      string   `json:"webhooks_definitions"`
	RetrievedMemories        string   `json:"retrieved_memories"`
	AvailableMemoryIndex     string   `json:"available_memory_index"`
	AvailableKnowledgeIndex  string   `json:"available_knowledge_index"`
	RecentActivityOverview   string   `json:"recent_activity_overview"`
	PredictedMemories        string   `json:"predicted_memories"`
	ActiveProcesses          string   `json:"active_processes"`
	IsVoiceMode              bool     `json:"is_voice_mode"`
	SpecialistsStatus        string   `json:"specialists_status"`
	SpecialistsSuggestion    string   `json:"specialists_suggestion"`
	KnowledgeContext         string   `json:"knowledge_context"`
	ErrorPatternContext      string   `json:"error_pattern_context"`
	LearnedRulesContext      string   `json:"learned_rules_context"`
	ReuseContext             string   `json:"reuse_context"`
	ChatChannelsContext      string   `json:"chat_channels_context"`
	ComposioServicesContext  string   `json:"composio_services_context"`
	TaskRulesHash            string   `json:"task_rules_hash"`
	TaskRuleIDs              []string `json:"task_rule_ids"`
	HomepageDesignSystemHash string   `json:"homepage_design_system_hash"`
	EmotionDescription       string   `json:"emotion_description"`
	UserProfileSummary       string   `json:"user_profile_summary"`
	MessageSource            string   `json:"message_source"`
	SpaceAgentPublicURL      string   `json:"space_agent_public_url"`
	ToolsDir                 string   `json:"tools_dir"`
	SkillsDir                string   `json:"skills_dir"`
	CapabilityCreationIntent bool     `json:"capability_creation_intent"`
	DaemonSkillsIntent       bool     `json:"daemon_skills_intent"`
	Model                    string   `json:"model"`
	IsTextModeModel          bool     `json:"is_text_mode_model"`
	PersonalityLine          string   `json:"personality_line"`
	CharacterNotes           string   `json:"character_notes"`
	NarrativeVisible         bool     `json:"narrative_visible"`
	PersonaBoosterEnabled    bool     `json:"persona_booster_enabled"`
	PersonaAmplifier         string   `json:"persona_amplifier"`
	PersonaPhase             string   `json:"persona_phase"`
}

func buildSystemPromptCacheKey(promptsDir string, flags *prompts.ContextFlags, coreMemory, budgetHint string) (string, error) {
	_ = budgetHint // request-local addendum; intentionally excluded from the base-prompt key
	effectivePersonality, _ := prompts.ResolvePersonalityID(flags.CorePersonality)
	enabledTools := collectEnabledTools(flags)
	featureToggles := collectFeatureToggles(flags)

	// Hash PredictedGuides to include guide content in cache key without blowing up key size
	predictedGuidesHash := ""
	if len(flags.PredictedGuides) > 0 {
		h := sha256.New()
		for _, g := range flags.PredictedGuides {
			h.Write([]byte(g))
		}
		predictedGuidesHash = hex.EncodeToString(h.Sum(nil))
	}
	taskRulesHash := hashStringForPromptCache(flags.TaskRules)
	homepageDesignHash := hashStringForPromptCache(flags.HomepageDesignSystem)

	key := systemPromptCacheKey{
		PromptsDir:               promptsDir,
		PromptSourceFingerprint:  promptSourceFingerprint(promptsDir, effectivePersonality),
		PromptCacheGeneration:    prompts.PromptCacheGeneration(),
		CoreMemory:               coreMemory,
		EnabledTools:             enabledTools,
		FeatureToggles:           featureToggles,
		SkipIntegrationTools:     sortedStringCopy(flags.SkipIntegrationTools),
		ActiveNativeTools:        sortedStringCopy(flags.ActiveNativeTools),
		EnabledNativeTools:       sortedStringCopy(flags.EnabledNativeTools),
		AdaptiveFilteredTools:    sortedStringCopy(flags.AdaptiveFilteredTools),
		Tier:                     flags.Tier,
		IsMission:                flags.IsMission,
		IsCoAgent:                flags.IsCoAgent,
		IsEgg:                    flags.IsEgg,
		IsErrorState:             flags.IsErrorState,
		RequiresCoding:           flags.RequiresCoding,
		SystemLanguage:           flags.SystemLanguage,
		CorePersonality:          effectivePersonality,
		AdditionalPrompt:         flags.AdditionalPrompt,
		InnerVoice:               flags.InnerVoice,
		PredictedGuidesHash:      predictedGuidesHash,
		HighPriorityNotes:        flags.HighPriorityNotes,
		AgentSkillsCatalog:       flags.AgentSkillsCatalog,
		PlannerContext:           flags.PlannerContext,
		DailyTodoReminder:        flags.DailyTodoReminder,
		OperationalIssueReminder: flags.OperationalIssueReminder,
		CurrentToolRoute:         flags.CurrentToolRoute,
		SessionTodoItems:         flags.SessionTodoItems,
		WebhooksDefinitions:      flags.WebhooksDefinitions,
		RetrievedMemories:        flags.RetrievedMemories,
		AvailableMemoryIndex:     flags.AvailableMemoryContextIndex,
		AvailableKnowledgeIndex:  flags.AvailableKnowledgeContextIndex,
		RecentActivityOverview:   flags.RecentActivityOverview,
		PredictedMemories:        flags.PredictedMemories,
		ActiveProcesses:          flags.ActiveProcesses,
		IsVoiceMode:              flags.IsVoiceMode,
		SpecialistsStatus:        flags.SpecialistsStatus,
		SpecialistsSuggestion:    flags.SpecialistsSuggestion,
		KnowledgeContext:         flags.KnowledgeContext,
		ErrorPatternContext:      flags.ErrorPatternContext,
		LearnedRulesContext:      flags.LearnedRulesContext,
		ReuseContext:             flags.ReuseContext,
		ChatChannelsContext:      flags.ChatChannelsContext,
		ComposioServicesContext:  flags.ComposioServicesContext,
		TaskRulesHash:            taskRulesHash,
		TaskRuleIDs:              sortedStringCopy(flags.TaskRuleIDs),
		HomepageDesignSystemHash: homepageDesignHash,
		EmotionDescription:       flags.EmotionDescription,
		UserProfileSummary:       flags.UserProfileSummary,
		MessageSource:            flags.MessageSource,
		SpaceAgentPublicURL:      flags.SpaceAgentPublicURL,
		ToolsDir:                 flags.ToolsDir,
		SkillsDir:                flags.SkillsDir,
		CapabilityCreationIntent: flags.CapabilityCreationIntent,
		DaemonSkillsIntent:       flags.DaemonSkillsIntent,
		Model:                    flags.Model,
		IsTextModeModel:          flags.IsTextModeModel,
		PersonalityLine:          flags.PersonalityLine,
		CharacterNotes:           flags.CharacterNotes,
		NarrativeVisible:         flags.NarrativeVisible,
		PersonaBoosterEnabled:    flags.PersonaBoosterEnabled,
		PersonaAmplifier:         flags.PersonaAmplifier,
		PersonaPhase:             flags.PersonaPhase,
	}
	b, err := json.Marshal(key)
	if err != nil {
		return "", err
	}
	sum := sha256.Sum256(b)
	return hex.EncodeToString(sum[:]), nil
}

func refreshCachedSystemPromptNow(prompt string, now time.Time) string {
	const marker = "# NOW\n"
	idx := strings.Index(prompt, marker)
	if idx < 0 {
		return prompt
	}
	valueStart := idx + len(marker)
	valueEnd := valueStart
	if relEnd := strings.IndexByte(prompt[valueStart:], '\n'); relEnd >= 0 {
		valueEnd = valueStart + relEnd
	} else {
		valueEnd = len(prompt)
	}
	return prompt[:valueStart] + now.Format(time.RFC3339) + prompt[valueEnd:]
}

func refreshCachedSystemPromptNowAndCount(prompt string, now time.Time, model string, tokenCache *tokenCountCache) (string, int) {
	refreshed := refreshCachedSystemPromptNow(prompt, now)
	if tokenCache != nil {
		return refreshed, tokenCache.Count(refreshed, model)
	}
	return refreshed, prompts.CountTokensForModel(refreshed, model)
}

const promptSourceRevisionTTL = 60 * time.Second

type promptSourceFingerprintEntry struct {
	fingerprint  string
	diskRevision string
	checked      time.Time
	lastUsed     time.Time
}

var (
	promptSourceFingerprintMu    sync.Mutex
	promptSourceFingerprintCache = make(map[string]promptSourceFingerprintEntry)
	embeddedPromptDigestsOnce    sync.Once
	embeddedRootPromptDigest     string
	embeddedPersonalityDigests   map[string]string
)

func promptSourceFingerprint(promptsDir, profile string) string {
	cleanDir := strings.TrimSpace(promptsDir)
	if cleanDir != "" {
		cleanDir = filepath.Clean(cleanDir)
	}
	profile, _ = prompts.ResolvePersonalityID(profile)
	cacheKey := cleanDir + "\x00" + profile
	now := time.Now()

	promptSourceFingerprintMu.Lock()
	cached, ok := promptSourceFingerprintCache[cacheKey]
	if ok && now.Sub(cached.checked) < promptSourceRevisionTTL {
		cached.lastUsed = now
		promptSourceFingerprintCache[cacheKey] = cached
		promptSourceFingerprintMu.Unlock()
		return cached.fingerprint
	}
	promptSourceFingerprintMu.Unlock()

	diskRevision := diskPromptSourceRevision(cleanDir, profile)
	if ok && diskRevision == cached.diskRevision {
		cached.checked = now
		cached.lastUsed = now
		promptSourceFingerprintMu.Lock()
		promptSourceFingerprintCache[cacheKey] = cached
		promptSourceFingerprintMu.Unlock()
		return cached.fingerprint
	}

	fingerprint := computePromptSourceFingerprint(cleanDir, profile)
	promptSourceFingerprintMu.Lock()
	if _, exists := promptSourceFingerprintCache[cacheKey]; !exists && len(promptSourceFingerprintCache) >= 128 {
		evictOldestPromptFingerprintLocked()
	}
	promptSourceFingerprintCache[cacheKey] = promptSourceFingerprintEntry{
		fingerprint: fingerprint, diskRevision: diskRevision, checked: now, lastUsed: now,
	}
	promptSourceFingerprintMu.Unlock()
	return fingerprint
}

func computePromptSourceFingerprint(cleanDir, profile string) string {
	h := sha256.New()
	writePart := func(parts ...string) {
		for _, part := range parts {
			h.Write([]byte(part))
			h.Write([]byte{0})
		}
	}
	writeBytes := func(label string, data []byte) {
		writePart(label)
		sum := sha256.Sum256(data)
		h.Write(sum[:])
		h.Write([]byte{0})
	}

	writePart("dir", cleanDir)
	embeddedRootDigest, personalityDigests := embeddedPromptSourceDigests()
	writePart("embed-root-digest", embeddedRootDigest)
	if profile != "" {
		_, phaseRevision, _ := prompts.LoadPersonaPhaseCatalog(cleanDir, profile, nil)
		writePart("persona-phases", phaseRevision)
	}

	if cleanDir != "" {
		entries, err := os.ReadDir(cleanDir)
		if err != nil {
			entries = nil
		}
		var rootFiles []string
		for _, entry := range entries {
			if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".md") || isExcludedRootPromptCacheFile(entry.Name()) {
				continue
			}
			rootFiles = append(rootFiles, entry.Name())
		}
		sort.Strings(rootFiles)
		for _, name := range rootFiles {
			path := filepath.Join(cleanDir, name)
			if data, err := os.ReadFile(path); err == nil {
				writeBytes("disk-root:"+strings.ToLower(name), data)
			}
		}
	}

	if profile != "" {
		diskProfile := ""
		if cleanDir != "" {
			diskProfile = filepath.Join(cleanDir, "personalities", profile+".md")
		}
		if diskProfile != "" {
			if data, err := os.ReadFile(diskProfile); err == nil {
				writeBytes("disk-personality:"+profile, data)
				return hex.EncodeToString(h.Sum(nil))
			}
		}
		if digest, ok := personalityDigests[profile]; ok {
			writePart("embed-personality:"+profile, digest)
		} else {
			writePart("missing-personality", profile)
		}
	}

	return hex.EncodeToString(h.Sum(nil))
}

func embeddedPromptSourceDigests() (string, map[string]string) {
	embeddedPromptDigestsOnce.Do(func() {
		rootParts := make([]string, 0)
		embeddedPersonalityDigests = make(map[string]string)
		_ = fs.WalkDir(promptsembed.FS, ".", func(path string, d fs.DirEntry, err error) error {
			if err != nil || d == nil || d.IsDir() || !strings.HasSuffix(path, ".md") {
				return nil
			}
			data, readErr := fs.ReadFile(promptsembed.FS, path)
			if readErr != nil {
				return nil
			}
			sum := sha256.Sum256(data)
			digest := hex.EncodeToString(sum[:])
			if !strings.Contains(path, "/") && !isExcludedRootPromptCacheFile(path) {
				rootParts = append(rootParts, path+"="+digest)
			}
			if strings.HasPrefix(path, "personalities/") {
				name := strings.TrimSuffix(strings.TrimPrefix(path, "personalities/"), ".md")
				embeddedPersonalityDigests[name] = digest
			}
			return nil
		})
		sort.Strings(rootParts)
		sum := sha256.Sum256([]byte(strings.Join(rootParts, "\n")))
		embeddedRootPromptDigest = hex.EncodeToString(sum[:])
	})
	return embeddedRootPromptDigest, embeddedPersonalityDigests
}

func diskPromptSourceRevision(cleanDir, profile string) string {
	h := sha256.New()
	writeInfo := func(label string, info os.FileInfo) {
		_, _ = fmt.Fprintf(h, "%s:%d:%d\x00", label, info.Size(), info.ModTime().UnixNano())
	}
	if cleanDir != "" {
		if entries, err := os.ReadDir(cleanDir); err == nil {
			names := make([]string, 0, len(entries))
			for _, entry := range entries {
				if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".md") || isExcludedRootPromptCacheFile(entry.Name()) {
					continue
				}
				names = append(names, entry.Name())
			}
			sort.Strings(names)
			for _, name := range names {
				if info, err := os.Stat(filepath.Join(cleanDir, name)); err == nil {
					writeInfo("root:"+strings.ToLower(name), info)
				}
			}
		}
		if profile != "" {
			if info, err := os.Stat(filepath.Join(cleanDir, "personalities", profile+".md")); err == nil {
				writeInfo("personality:"+profile, info)
			} else {
				_, _ = h.Write([]byte("personality-missing:" + profile))
			}
			for _, name := range []string{profile, "_generic"} {
				if info, err := os.Stat(filepath.Join(cleanDir, "persona_phases", name+".yaml")); err == nil {
					writeInfo("persona-phases:"+name, info)
				}
			}
		}
	}
	return hex.EncodeToString(h.Sum(nil))
}

func evictOldestPromptFingerprintLocked() {
	oldestKey := ""
	var oldest time.Time
	for key, entry := range promptSourceFingerprintCache {
		if oldestKey == "" || entry.lastUsed.Before(oldest) {
			oldestKey = key
			oldest = entry.lastUsed
		}
	}
	if oldestKey != "" {
		delete(promptSourceFingerprintCache, oldestKey)
	}
}

func isRootToolPromptCacheFile(name string) bool {
	base := strings.ToLower(filepath.Base(name))
	return strings.HasPrefix(base, "tools_") && strings.HasSuffix(base, ".md")
}

func isExcludedRootPromptCacheFile(name string) bool {
	base := strings.ToLower(filepath.Base(name))
	return base == "mission_preparation.md" || isRootToolPromptCacheFile(base)
}

func hashStringForPromptCache(value string) string {
	if value == "" {
		return ""
	}
	sum := sha256.Sum256([]byte(value))
	return hex.EncodeToString(sum[:])
}

func sortedStringCopy(values []string) []string {
	if len(values) == 0 {
		return nil
	}
	out := make([]string, 0, len(values))
	for _, value := range values {
		if value != "" {
			out = append(out, value)
		}
	}
	sort.Strings(out)
	return out
}

func collectEnabledTools(flags *prompts.ContextFlags) []string {
	var tools []string
	if flags.DockerEnabled {
		tools = append(tools, "docker")
	}
	if flags.HomeAssistantEnabled {
		tools = append(tools, "homeassistant")
	}
	if flags.DiscordEnabled {
		tools = append(tools, "discord")
	}
	if flags.TelegramEnabled {
		tools = append(tools, "telegram")
	}
	if flags.WhatsAppEnabled {
		tools = append(tools, "whatsapp")
	}
	if flags.ObsidianEnabled {
		tools = append(tools, "obsidian")
	}
	if flags.EmailEnabled {
		tools = append(tools, "email")
	}
	if flags.WebhooksEnabled {
		tools = append(tools, "webhooks")
	}
	if flags.ProxmoxEnabled {
		tools = append(tools, "proxmox")
	}
	if flags.FrigateEnabled {
		tools = append(tools, "frigate")
	}
	if flags.Go2RTCEnabled {
		tools = append(tools, "go2rtc")
	}
	if flags.RuViewEnabled {
		tools = append(tools, "ruview")
	}
	if flags.LayerlingEnabled {
		tools = append(tools, "layerling")
	}
	if flags.LocalWikipediaEnabled {
		tools = append(tools, "local_wikipedia")
	}
	if flags.RetroGamesEnabled {
		tools = append(tools, "retro_games")
	}
	if flags.StorymakerEnabled {
		tools = append(tools, "storymaker")
	}
	if flags.FormaEnabled {
		tools = append(tools, "forma_model")
	}
	if flags.TubeWatchEnabled {
		tools = append(tools, "tubewatch")
	}
	if flags.BrowserLinuxEnabled {
		tools = append(tools, "browser_linux")
	}
	if flags.NetworkRadarEnabled {
		tools = append(tools, "network_radar")
	}
	if flags.ThreeDPrinterEnabled {
		tools = append(tools, "three_d_printer")
	}
	if flags.OllamaEnabled {
		tools = append(tools, "ollama")
	}
	if flags.TailscaleEnabled {
		tools = append(tools, "tailscale")
	}
	if flags.AnsibleEnabled {
		tools = append(tools, "ansible")
	}
	if flags.InvasionControlEnabled {
		tools = append(tools, "invasioncontrol")
	}
	if flags.GitHubEnabled {
		tools = append(tools, "github")
	}
	if flags.MQTTEnabled {
		tools = append(tools, "mqtt")
	}
	if flags.NodeREDEnabled {
		tools = append(tools, "node_red")
	}
	if flags.OliveTinEnabled {
		tools = append(tools, "olivetin")
	}
	if flags.BeszelEnabled {
		tools = append(tools, "beszel")
	}
	if flags.FileBrowserEnabled {
		tools = append(tools, "filebrowser")
	}
	if flags.StirlingPDFEnabled {
		tools = append(tools, "stirling_pdf")
	}
	if flags.ZiroExportEnabled {
		tools = append(tools, "ziro_export")
	}
	if flags.AdGuardEnabled {
		tools = append(tools, "adguard")
	}
	if flags.UptimeKumaEnabled {
		tools = append(tools, "uptimekuma")
	}
	if flags.GrafanaEnabled {
		tools = append(tools, "grafana")
	}
	if flags.MCPEnabled {
		tools = append(tools, "mcp")
	}
	if flags.SandboxEnabled {
		tools = append(tools, "sandbox")
	}
	if flags.MeshCentralEnabled {
		tools = append(tools, "meshcentral")
	}
	if flags.HomepageEnabled {
		tools = append(tools, "homepage")
	}
	if flags.NetlifyEnabled {
		tools = append(tools, "netlify")
	}
	if flags.HereNowEnabled {
		tools = append(tools, "here_now")
	}
	if flags.TregEnabled {
		tools = append(tools, "treg")
	}
	if flags.VercelEnabled {
		tools = append(tools, "vercel")
	}
	if flags.CloudflareTunnelEnabled {
		tools = append(tools, "cloudflaretunnel")
	}
	if flags.GoogleWorkspaceEnabled {
		tools = append(tools, "googleworkspace")
	}
	if flags.OneDriveEnabled {
		tools = append(tools, "onedrive")
	}
	if flags.JellyfinEnabled {
		tools = append(tools, "jellyfin")
	}
	if flags.TrueNASEnabled {
		tools = append(tools, "truenas")
	}
	if flags.KoofrEnabled {
		tools = append(tools, "koofr")
	}
	if flags.ChromecastEnabled {
		tools = append(tools, "chromecast")
	}
	if flags.BluetoothEnabled {
		tools = append(tools, "bluetooth")
	}
	if flags.NetworkSharesEnabled {
		tools = append(tools, "networkshares")
	}
	if flags.WebDAVEnabled {
		tools = append(tools, "webdav")
	}
	if flags.PaperlessNGXEnabled {
		tools = append(tools, "paperlessngx")
	}
	if flags.VirusTotalEnabled {
		tools = append(tools, "virustotal")
	}
	if flags.GolangciLintEnabled {
		tools = append(tools, "golangcilint")
	}
	if flags.BraveSearchEnabled {
		tools = append(tools, "brave_search")
	}
	if flags.ImageGenerationEnabled {
		tools = append(tools, "imagegeneration")
	}
	if flags.MusicGenerationEnabled {
		tools = append(tools, "musicgeneration")
	}
	if flags.VideoGenerationEnabled {
		tools = append(tools, "videogeneration")
	}
	if flags.RemoteControlEnabled {
		tools = append(tools, "remotecontrol")
	}
	if flags.MemoryEnabled {
		tools = append(tools, "memory")
	}
	if flags.KnowledgeGraphEnabled {
		tools = append(tools, "knowledgegraph")
	}
	if flags.SecretsVaultEnabled {
		tools = append(tools, "secretsvault")
	}
	if flags.SchedulerEnabled {
		tools = append(tools, "scheduler")
	}
	if flags.NotesEnabled {
		tools = append(tools, "notes")
	}
	if flags.JournalEnabled {
		tools = append(tools, "journal")
	}
	if flags.MissionsEnabled {
		tools = append(tools, "missions")
	}
	if flags.StopProcessEnabled {
		tools = append(tools, "stopprocess")
	}
	if flags.InventoryEnabled {
		tools = append(tools, "inventory")
	}
	if flags.MemoryMaintenanceEnabled {
		tools = append(tools, "memorymaintenance")
	}
	if flags.WOLEnabled {
		tools = append(tools, "wol")
	}
	if flags.MediaRegistryEnabled {
		tools = append(tools, "mediaregistry")
	}
	if flags.HomepageRegistryEnabled {
		tools = append(tools, "homepageregistry")
	}
	if flags.DocumentCreatorEnabled {
		tools = append(tools, "documentcreator")
	}
	if flags.MediaConversionEnabled {
		tools = append(tools, "mediaconversion")
	}
	if flags.VideoDownloadEnabled {
		tools = append(tools, "videodownload")
	}
	if flags.WebCaptureEnabled {
		tools = append(tools, "webcapture")
	}
	if flags.BrowserAutomationEnabled {
		tools = append(tools, "browserautomation")
	}
	if flags.NetworkPingEnabled {
		tools = append(tools, "networkping")
	}
	if flags.WebScraperEnabled {
		tools = append(tools, "webscraper")
	}
	if flags.S3Enabled {
		tools = append(tools, "s3")
	}
	if flags.NetworkScanEnabled {
		tools = append(tools, "networkscan")
	}
	if flags.FormAutomationEnabled {
		tools = append(tools, "formautomation")
	}
	if flags.UPnPScanEnabled {
		tools = append(tools, "upnpscan")
	}
	if flags.FritzBoxSystemEnabled {
		tools = append(tools, "fritzboxsystem")
	}
	if flags.FritzBoxNetworkEnabled {
		tools = append(tools, "fritzboxnetwork")
	}
	if flags.FritzBoxTelephonyEnabled {
		tools = append(tools, "fritzboxtelephony")
	}
	if flags.FritzBoxSmartHomeEnabled {
		tools = append(tools, "fritzboxsmarthome")
	}
	if flags.FritzBoxStorageEnabled {
		tools = append(tools, "fritzboxstorage")
	}
	if flags.FritzBoxTVEnabled {
		tools = append(tools, "fritzboxtv")
	}
	if flags.TelnyxEnabled {
		tools = append(tools, "telnyx")
	}
	if flags.A2AEnabled {
		tools = append(tools, "a2a")
	}
	if flags.MiniMaxTTSEnabled {
		tools = append(tools, "minimaxtts")
	}
	if flags.CoAgentEnabled {
		tools = append(tools, "coagent")
	}
	if flags.SpaceAgentEnabled {
		tools = append(tools, "space_agent")
	}
	sort.Strings(tools)
	return tools
}

func collectFeatureToggles(flags *prompts.ContextFlags) []string {
	var toggles []string
	if flags.AllowShell {
		toggles = append(toggles, "allow_shell")
	}
	if flags.AllowPython {
		toggles = append(toggles, "allow_python")
	}
	if flags.AllowFilesystemWrite {
		toggles = append(toggles, "allow_filesystem_write")
	}
	if flags.AllowNetworkRequests {
		toggles = append(toggles, "allow_network_requests")
	}
	if flags.AllowRemoteShell {
		toggles = append(toggles, "allow_remote_shell")
	}
	if flags.AllowSelfUpdate {
		toggles = append(toggles, "allow_self_update")
	}
	if flags.InternetExposed {
		toggles = append(toggles, "internet_exposed")
	}
	if flags.HomepageAllowLocalServer {
		toggles = append(toggles, "homepage_allow_local_server")
	}
	if flags.IsDocker {
		toggles = append(toggles, "is_docker")
	}
	if flags.NativeToolsEnabled {
		toggles = append(toggles, "native_tools")
	}
	if flags.VoiceOutputActive {
		toggles = append(toggles, "voice_output")
	}
	if flags.IsDebugMode {
		toggles = append(toggles, "debug_mode")
	}
	if flags.IsMaintenanceMode {
		toggles = append(toggles, "maintenance_mode")
	}
	if flags.CapabilityCreationIntent {
		toggles = append(toggles, "capability_creation_intent")
	}
	if flags.DaemonSkillsIntent {
		toggles = append(toggles, "daemon_skills_intent")
	}
	if flags.MemoryEnabled {
		toggles = append(toggles, "memory")
	}
	if flags.KnowledgeGraphEnabled {
		toggles = append(toggles, "knowledge_graph")
	}
	if flags.SecretsVaultEnabled {
		toggles = append(toggles, "secrets_vault")
	}
	if flags.SchedulerEnabled {
		toggles = append(toggles, "scheduler")
	}
	if flags.NotesEnabled {
		toggles = append(toggles, "notes")
	}
	if flags.JournalEnabled {
		toggles = append(toggles, "journal")
	}
	if flags.MissionsEnabled {
		toggles = append(toggles, "missions")
	}
	if flags.MemoryMaintenanceEnabled {
		toggles = append(toggles, "memory_maintenance")
	}
	if flags.UnifiedMemoryBlock {
		toggles = append(toggles, "unified_memory_block")
	}
	if flags.UserProfilingEnabled {
		toggles = append(toggles, "user_profiling")
	}
	if flags.SpecialistsAvailable {
		toggles = append(toggles, "specialists")
	}
	sort.Strings(toggles)
	return toggles
}
