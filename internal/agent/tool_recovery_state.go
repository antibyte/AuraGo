package agent

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"hash"
	"hash/fnv"
	"log/slog"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"

	"aurago/internal/services/optimizer"
	"aurago/internal/storymaker"

	"github.com/sashabaranov/go-openai"
)

type toolRecoveryState struct {
	mu                    *sync.RWMutex // pointer avoids copylock vet warnings on struct return by value
	Policy                RecoveryPolicy
	LastToolError         string
	LastToolErrorKey      string
	lastFailedCall        string
	ConsecutiveErrorCount int
	TotalErrorCount       int // cumulative errors this session; never resets (unlike ConsecutiveErrorCount)
	LastToolCallSig       string
	DuplicateToolCount    int
	gameMakerDraftVersion uint64
	storyVersion          uint64
	storyPreviewVersion   uint64
	ToolCallFrequency     map[string]int
	BlockedToolSignatures map[string]struct{}
	RecoveryHintFrequency map[string]int
	ProcessedToolCallIDs  map[string]struct{}
	InstallFailures       map[string]int
	InstallLastErrors     map[string]string
	InstalledApps         map[string]bool
	DiagnosedApps         map[string]bool
}

const maxTrackedToolCallSignatures = 512
const maxProcessedToolCallIDs = 1024
const maxVirtualDesktopInstallFailures = 3

func newToolRecoveryState() toolRecoveryState {
	return newToolRecoveryStateWithPolicy(defaultRecoveryPolicy())
}

func newToolRecoveryStateWithPolicy(policy RecoveryPolicy) toolRecoveryState {
	return toolRecoveryState{
		mu:                    &sync.RWMutex{},
		Policy:                policy,
		ToolCallFrequency:     make(map[string]int),
		BlockedToolSignatures: make(map[string]struct{}),
		RecoveryHintFrequency: make(map[string]int),
		ProcessedToolCallIDs:  make(map[string]struct{}),
		InstallFailures:       make(map[string]int),
		InstallLastErrors:     make(map[string]string),
		InstalledApps:         make(map[string]bool),
		DiagnosedApps:         make(map[string]bool),
	}
}

func (s *toolRecoveryState) ensureMutex() {
	if s != nil && s.mu == nil {
		s.mu = &sync.RWMutex{}
	}
}

func virtualDesktopInstallKey(tc ToolCall) (string, bool) {
	action := strings.ToLower(strings.TrimSpace(tc.Action))
	operation := strings.ToLower(strings.TrimSpace(firstNonEmptyToolString(
		tc.Operation,
		toolArgString(tc.Params, "operation", "op"),
	)))
	if action == "virtual_desktop_app_install" {
		operation = "install_app"
	} else if (action != "virtual_desktop" && action != "virtual_desktop_apps") || operation != "install_app" {
		return "", false
	}

	appID := strings.ToLower(strings.TrimSpace(toolArgString(tc.Params, "app_id")))
	if appID == "" {
		switch manifest := tc.Params["manifest"].(type) {
		case map[string]interface{}:
			appID = strings.ToLower(strings.TrimSpace(toolArgString(manifest, "id")))
		case map[string]string:
			appID = strings.ToLower(strings.TrimSpace(manifest["id"]))
		}
	}
	if appID == "" {
		appID = "<unknown>"
	}
	return appID, true
}

func isVirtualDesktopToolAction(action string) bool {
	switch strings.ToLower(strings.TrimSpace(action)) {
	case "virtual_desktop", "virtual_desktop_files", "virtual_desktop_app_install", "virtual_desktop_apps", "virtual_desktop_widgets":
		return true
	default:
		return false
	}
}

func buildToolSignature(tc ToolCall) string {
	path := firstNonEmptyToolString(toolArgString(tc.Params, "path", "file_path"), tc.Path, tc.FilePath)
	dest := firstNonEmptyToolString(toolArgString(tc.Params, "dest", "destination"), tc.Dest, tc.Destination)

	h := fnv.New64a()
	writeToolSignatureField(h, "action", tc.Action)
	writeToolSignatureField(h, "sub_operation", tc.SubOperation)
	writeToolSignatureField(h, "operation", tc.Operation)
	writeToolSignatureField(h, "command", tc.Command)
	writeToolSignatureField(h, "code", tc.Code)
	writeToolSignatureField(h, "path", path)
	writeToolSignatureField(h, "destination", dest)
	writeToolSignatureField(h, "pattern", toolArgString(tc.Params, "pattern"))
	writeToolSignatureField(h, "glob", toolArgString(tc.Params, "glob"))
	writeToolSignatureField(h, "query", tc.Query)
	writeToolSignatureField(h, "sampling_strategy", toolArgString(tc.Params, "sampling_strategy"))
	writeToolSignatureIntField(h, "max_tokens", toolArgInt(tc.Params, 0, "max_tokens"))
	writeToolSignatureIntField(h, "start_line", toolArgInt(tc.Params, 0, "start_line"))
	writeToolSignatureIntField(h, "end_line", toolArgInt(tc.Params, 0, "end_line"))
	writeToolSignatureIntField(h, "line_count", toolArgInt(tc.Params, 0, "line_count"))
	writeToolSignatureField(h, "old", toolArgString(tc.Params, "old"))
	writeToolSignatureField(h, "new", toolArgString(tc.Params, "new"))
	writeToolSignatureField(h, "marker", toolArgString(tc.Params, "marker"))
	writeToolSignatureField(h, "content", tc.Content)
	writeToolSignatureField(h, "url", tc.URL)
	writeToolSignatureField(h, "method", tc.Method)
	writeToolSignatureInterfaceMap(h, "params", tc.Params)
	writeToolSignatureStringMap(h, "headers", tc.Headers)
	writeToolSignatureField(h, "skill", tc.Skill)
	writeToolSignatureInterfaceMap(h, "skill_args", tc.SkillArgs)
	writeToolSignatureItems(h, "items", tc.Items)
	return strconv.FormatUint(h.Sum64(), 16)
}

func writeToolSignatureField(h hash.Hash64, name, value string) {
	_, _ = h.Write([]byte(name))
	_, _ = h.Write([]byte{0})
	_, _ = h.Write([]byte(value))
	_, _ = h.Write([]byte{0})
}

func writeToolSignatureIntField(h hash.Hash64, name string, value int) {
	writeToolSignatureField(h, name, strconv.Itoa(value))
}

func writeToolSignatureStringMap(h hash.Hash64, name string, values map[string]string) {
	if len(values) == 0 {
		writeToolSignatureField(h, name, "")
		return
	}
	keys := make([]string, 0, len(values))
	for key := range values {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	writeToolSignatureField(h, name+"#len", strconv.Itoa(len(keys)))
	for _, key := range keys {
		writeToolSignatureField(h, name+"."+key, values[key])
	}
}

func writeToolSignatureInterfaceMap(h hash.Hash64, name string, values map[string]interface{}) {
	if len(values) == 0 {
		writeToolSignatureField(h, name, "")
		return
	}
	keys := make([]string, 0, len(values))
	for key := range values {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	writeToolSignatureField(h, name+"#len", strconv.Itoa(len(keys)))
	for _, key := range keys {
		writeToolSignatureValue(h, name+"."+key, values[key])
	}
}

func writeToolSignatureItems(h hash.Hash64, name string, items []map[string]interface{}) {
	writeToolSignatureField(h, name+"#len", strconv.Itoa(len(items)))
	for index, item := range items {
		writeToolSignatureInterfaceMap(h, name+"["+strconv.Itoa(index)+"]", item)
	}
}

func writeToolSignatureValue(h hash.Hash64, name string, value interface{}) {
	switch typed := value.(type) {
	case nil:
		writeToolSignatureField(h, name, "<nil>")
	case string:
		writeToolSignatureField(h, name, typed)
	case bool:
		writeToolSignatureField(h, name, strconv.FormatBool(typed))
	case int:
		writeToolSignatureField(h, name, strconv.Itoa(typed))
	case int64:
		writeToolSignatureField(h, name, strconv.FormatInt(typed, 10))
	case float64:
		writeToolSignatureField(h, name, strconv.FormatFloat(typed, 'g', -1, 64))
	case map[string]interface{}:
		writeToolSignatureInterfaceMap(h, name, typed)
	case map[string]string:
		writeToolSignatureStringMap(h, name, typed)
	case []map[string]interface{}:
		writeToolSignatureItems(h, name, typed)
	case []string:
		writeToolSignatureField(h, name+"#len", strconv.Itoa(len(typed)))
		for index, item := range typed {
			writeToolSignatureField(h, name+"["+strconv.Itoa(index)+"]", item)
		}
	case []interface{}:
		writeToolSignatureField(h, name+"#len", strconv.Itoa(len(typed)))
		for index, item := range typed {
			writeToolSignatureValue(h, name+"["+strconv.Itoa(index)+"]", item)
		}
	default:
		writeToolSignatureField(h, name, fmt.Sprintf("%T:%v", value, value))
	}
}

func recoveryHintForToolFailure(tc ToolCall, resultContent string) string {
	base := "Do not repeat the exact same tool call. Inspect the last error, read the tool manual if needed, verify the relevant files or inputs, and then choose a genuinely different approach."
	errText := extractErrorMessage(resultContent)
	if errText == "" {
		errText = resultContent
	}
	lower := strings.ToLower(errText)

	switch {
	case tc.Action == "read_tool_output" && strings.Contains(lower, "ref is required"):
		return "read_tool_output requires the output_ref/ref from a previous compact tool result. Do not call it without a ref; inspect the prior tool output for an output_ref first, or continue with the compact output if no ref was provided."
	case tc.Action == "homepage" && strings.Contains(lower, `missing script: "build"`):
		return "The project has no build script. Treat it as a static site or fix package.json before trying again. Check whether project_dir is correct and whether a dist/build/output directory is even needed."
	case tc.Action == "homepage" && strings.Contains(lower, "path is required"):
		return `Homepage file operations require a relative path inside the homepage workspace. Retry with path/file_path including the project directory, for example {"operation":"write_file","path":"my-site/index.html","content":"..."} or {"operation":"read_file","path":"my-site/src/main.ts"}. Do not use filesystem for homepage project files.`
	case tc.Action == "homepage" && strings.Contains(lower, "absolute paths not allowed"):
		return "Use a relative homepage workspace path such as 'ki-news', not '/workspace/ki-news'. Do not retry until project_dir/path arguments are relative."
	case tc.Action == "homepage" && strings.Contains(lower, "deploy path does not exist"):
		return "Check the homepage workspace first with homepage list_files/read_file. If files were created via the filesystem tool, recreate them with homepage write_file in the correct project directory."
	case tc.Action == "filesystem" && strings.Contains(lower, "unknown filesystem operation"):
		return "Use the exact filesystem operations read_file or write_file, not read or write. Correct the operation name before retrying."
	case isVirtualDesktopToolAction(tc.Action) && (strings.Contains(lower, "files are required") || strings.Contains(lower, "files must be an object")):
		return "Generated app installation is atomic. Call virtual_desktop_app_install once with both manifest and a non-empty files object keyed by app-relative path. Do not point at or rely on a file already written in the workspace; read its content first and include it in files."
	case isVirtualDesktopToolAction(tc.Action) && strings.Contains(lower, "desktop app entry file is missing"):
		return "The files object must contain a key exactly equal to manifest.entry, for example manifest.entry='index.html' with files={'index.html':'<non-empty HTML>'}. Send the complete manifest and file set through virtual_desktop_app_install."
	case isVirtualDesktopToolAction(tc.Action) && strings.Contains(lower, "app_id is required"):
		return "Opening or diagnosing an app requires app_id. Use virtual_desktop_apps list_apps to find the installed ID, then retry with that exact app_id. Installation instead uses virtual_desktop_app_install with manifest.id."
	case isVirtualDesktopToolAction(tc.Action) && strings.Contains(lower, "desktop app") && strings.Contains(lower, "not found"):
		return "The requested app is not installed or built-in. Use virtual_desktop_apps list_apps to see available apps, then use a valid app_id. Install a generated app atomically with virtual_desktop_app_install before opening it."
	case isVirtualDesktopToolAction(tc.Action) && strings.Contains(lower, "desktop widget") && strings.Contains(lower, "not found"):
		return "The requested widget is not registered. Use virtual_desktop_widgets list_widgets to see available widgets, or create a standalone widget by writing non-empty HTML to Widgets/<widget_id>.html or Widgets/<widget_id>/index.html."
	case isVirtualDesktopToolAction(tc.Action) && strings.Contains(lower, "entry file is unavailable"):
		return "The app is registered but its entry file is missing or empty. Use virtual_desktop_apps diagnose_app to inspect the issue, then reinstall it atomically with virtual_desktop_app_install."
	case isVirtualDesktopToolAction(tc.Action) && strings.Contains(lower, "path is required"):
		return "Virtual desktop file operations require a workspace-relative path such as 'Apps/my-app/index.html' or 'Widgets/weather.html'. Do not use absolute paths like '/workspace/...' or host filesystem paths."
	case isVirtualDesktopToolAction(tc.Action) && strings.Contains(lower, "content is required"):
		return "Apps/ and Widgets/ paths require non-empty content. Provide complete HTML or script content, or use patch_file for targeted edits."
	case isVirtualDesktopToolAction(tc.Action) && strings.Contains(lower, "desktop widget html file must not be empty"):
		return "Standalone widget HTML files must contain non-empty HTML. Rewrite the widget with valid HTML content."
	case isVirtualDesktopToolAction(tc.Action) && (strings.Contains(lower, "desktop path escapes workspace") || strings.Contains(lower, "absolute") || strings.Contains(lower, "/workspace") || strings.Contains(lower, "host filesystem")):
		return "Virtual desktop file operations require a workspace-relative path such as 'Apps/my-app/index.html' or 'Widgets/weather.html'. Do not use absolute paths like '/workspace/...' or host filesystem paths. Use only the relative path inside the virtual desktop workspace."
	case isVirtualDesktopToolAction(tc.Action) && (strings.Contains(lower, "icon must use") || strings.Contains(lower, "icon_catalog")):
		return "The specified desktop icon is not supported. Use virtual_desktop_files status to retrieve the icon_catalog, then choose a preferred or alias semantic name, or omit manifest.icon so AuraGo infers one. Do not use emoji or arbitrary icon strings."
	default:
		return base
	}
}

func recoveryHintKey(hint string) string {
	h := fnv.New64a()
	writeToolSignatureField(h, "hint", strings.TrimSpace(hint))
	return strconv.FormatUint(h.Sum64(), 16)
}

func (s *toolRecoveryState) shouldSendRecoveryHintLocked(hint string, maxHits int) bool {
	if s == nil || strings.TrimSpace(hint) == "" {
		return true
	}
	if maxHits <= 0 {
		maxHits = 2
	}
	key := recoveryHintKey(hint)
	if s.RecoveryHintFrequency == nil {
		s.RecoveryHintFrequency = make(map[string]int)
	}
	s.RecoveryHintFrequency[key]++
	return s.RecoveryHintFrequency[key] <= maxHits
}

func isGenericToolSignature(tc ToolCall, toolSig string) bool {
	pattern := toolArgString(tc.Params, "pattern")
	glob := toolArgString(tc.Params, "glob")
	sampling := toolArgString(tc.Params, "sampling_strategy")
	maxTokens := toolArgInt(tc.Params, 0, "max_tokens")
	startLine := toolArgInt(tc.Params, 0, "start_line")
	endLine := toolArgInt(tc.Params, 0, "end_line")
	lineCount := toolArgInt(tc.Params, 0, "line_count")
	old := toolArgString(tc.Params, "old")
	newValue := toolArgString(tc.Params, "new")
	marker := toolArgString(tc.Params, "marker")

	return tc.Action != "" &&
		tc.SubOperation == "" &&
		tc.Command == "" &&
		tc.Code == "" &&
		tc.Operation == "" &&
		tc.Path == "" &&
		tc.FilePath == "" &&
		tc.Destination == "" &&
		tc.Dest == "" &&
		pattern == "" &&
		glob == "" &&
		tc.Query == "" &&
		sampling == "" &&
		maxTokens == 0 &&
		startLine == 0 &&
		endLine == 0 &&
		lineCount == 0 &&
		old == "" &&
		newValue == "" &&
		marker == "" &&
		tc.Content == "" &&
		tc.URL == "" &&
		tc.Method == "" &&
		len(tc.Params) == 0 &&
		len(tc.Headers) == 0 &&
		tc.Skill == "" &&
		len(tc.SkillArgs) == 0 &&
		len(tc.Items) == 0
}

func isCoAgentMonitoringToolCall(tc ToolCall) bool {
	action := strings.ToLower(strings.TrimSpace(tc.Action))
	if action != "co_agent" && action != "co_agents" {
		return false
	}
	operation := strings.ToLower(strings.TrimSpace(firstNonEmptyToolString(
		tc.Operation,
		tc.SubOperation,
		toolArgString(tc.Params, "operation", "op"),
	)))
	switch operation {
	case "list", "status", "get_status", "get_result", "result":
		return true
	default:
		return false
	}
}

func (s *toolRecoveryState) handleDuplicateToolCall(tc ToolCall, req *openai.ChatCompletionRequest, logger *slog.Logger, scope AgentTelemetryScope) bool {
	if isCoAgentMonitoringToolCall(tc) {
		s.mu.Lock()
		s.DuplicateToolCount = 0
		s.LastToolCallSig = ""
		s.mu.Unlock()
		return false
	}

	toolSig := buildToolSignature(tc)
	s.mu.Lock()
	defer s.mu.Unlock()
	// A check reads the current work even when its arguments stay the same.
	// Keep unrelated calls and unsuccessful edits under their original limit.
	if tc.Action == "game_maker_validate" || (tc.Action == "game_maker_project" && toolCallSnapshotOperation(tc) == "build") {
		toolSig += ":" + strconv.FormatUint(s.gameMakerDraftVersion, 10)
	} else if tc.Action == storymaker.ToolCheck || tc.Action == storymaker.ToolView {
		version := s.storyVersion
		if draft, _ := toolArgBool(tc.Params, "draft"); tc.Action == storymaker.ToolView && draft {
			version = s.storyPreviewVersion
		}
		toolSig += ":" + strconv.FormatUint(version, 10)
	}
	if installKey, ok := virtualDesktopInstallKey(tc); ok && s.InstallFailures[installKey] >= maxVirtualDesktopInstallFailures {
		RecordToolRecoveryEventForScope(scope, "virtual_desktop_install_budget_blocked")
		if logger != nil {
			logger.Warn("[Sync] Virtual desktop install failure budget exhausted",
				"app_id", installKey, "failures", s.InstallFailures[installKey])
		}
		abortMsg := fmt.Sprintf(
			"CIRCUIT BREAKER: Generated app installation for '%s' has already failed %d times in this turn. "+
				"Do not attempt another installation in this turn. Report the latest concrete error without claiming the app is installed, and wait for a new user turn. Recovery guidance: %s",
			installKey, s.InstallFailures[installKey], recoveryHintForToolFailure(tc, s.InstallLastErrors[installKey]))
		if req != nil {
			req.Messages = append(req.Messages, openai.ChatCompletionMessage{Role: openai.ChatMessageRoleSystem, Content: abortMsg})
		}
		return true
	}
	if toolSig == s.LastToolCallSig && !isGenericToolSignature(tc, toolSig) {
		s.DuplicateToolCount++
	} else {
		s.DuplicateToolCount = 0
		s.LastToolCallSig = toolSig
	}
	if _, exists := s.ToolCallFrequency[toolSig]; !exists && len(s.ToolCallFrequency) >= maxTrackedToolCallSignatures {
		s.ToolCallFrequency = make(map[string]int, maxTrackedToolCallSignatures)
		s.BlockedToolSignatures = make(map[string]struct{})
	}
	s.ToolCallFrequency[toolSig]++
	freqCount := s.ToolCallFrequency[toolSig]

	if (s.DuplicateToolCount >= s.Policy.duplicateConsecutiveHits() || freqCount >= s.Policy.duplicateFrequencyHits()) && !isGenericToolSignature(tc, toolSig) {
		RecordToolRecoveryEventForScope(scope, "duplicate_tool_call_blocked")
		if logger != nil {
			logger.Warn("[Sync] Duplicate tool call detected — circuit breaker triggered",
				"action", tc.Action, "consecutive", s.DuplicateToolCount, "total", freqCount)
		}
		abortMsg := fmt.Sprintf(
			"CIRCUIT BREAKER: You are calling '%s' with the exact same parameters for the %d. time. "+
				"Repeating it will produce the same result. Do NOT call it again. "+
				"Either try a completely DIFFERENT approach (different command, different tool) or "+
				"inform the user about the situation and ask what they want to do next. "+
				"Before any alternative retry, inspect the previous error, read the relevant tool manual, and verify the target files/paths.",
			tc.Action, freqCount)
		req.Messages = append(req.Messages, openai.ChatCompletionMessage{
			Role:    openai.ChatMessageRoleSystem,
			Content: abortMsg,
		})
		s.DuplicateToolCount = 0
		s.LastToolCallSig = ""
		if s.BlockedToolSignatures == nil {
			s.BlockedToolSignatures = make(map[string]struct{})
		}
		s.BlockedToolSignatures[toolSig] = struct{}{}
		// Do NOT delete ToolCallFrequency[toolSig] here.
		// Keeping the frequency count ensures every subsequent call to the same
		// signature immediately re-triggers the circuit breaker (freqCount stays
		// above the threshold), preventing the LLM from looping indefinitely by
		// cycling through groups of N calls between resets.
		return true
	}

	return false
}

func (s *toolRecoveryState) shouldRecordFirstErrorInChain() bool {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.ConsecutiveErrorCount == 0
}

func recoveryCallKey(tc ToolCall) string {
	// Native-only parameters are excluded from the action ledger's JSON.
	return fmt.Sprintf("%s:%x", hashToolCallArgs(tc), sha256.Sum256([]byte(tc.NativeArgsRaw)))
}

func (s *toolRecoveryState) resolvedError(tc ToolCall) string {
	s.mu.RLock()
	defer s.mu.RUnlock()
	if s.ConsecutiveErrorCount > 0 && s.lastFailedCall == recoveryCallKey(tc) {
		return s.LastToolError
	}
	return ""
}

func (s *toolRecoveryState) updateToolErrorState(tc ToolCall, resultContent string, req *openai.ChatCompletionRequest, logger *slog.Logger, scope AgentTelemetryScope, promptVersion string, execTimeMs int64) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	if callID := strings.TrimSpace(tc.NativeCallID); callID != "" {
		if s.ProcessedToolCallIDs == nil {
			s.ProcessedToolCallIDs = make(map[string]struct{})
		}
		if _, processed := s.ProcessedToolCallIDs[callID]; processed {
			return false
		}
		if len(s.ProcessedToolCallIDs) >= maxProcessedToolCallIDs {
			s.ProcessedToolCallIDs = make(map[string]struct{}, maxProcessedToolCallIDs)
		}
		s.ProcessedToolCallIDs[callID] = struct{}{}
	}
	hasSandboxFailure := containsSandboxFailure(resultContent)
	isToolError := containsToolError(resultContent) || hasSandboxFailure
	if tc.DispatchStatus != "" {
		isToolError = tc.DispatchStatus.IsError()
	}

	// Async trace logging for optimization
	consecutiveCount := s.ConsecutiveErrorCount
	go func() {
		errMsg := ""
		if isToolError {
			errMsg = extractErrorMessage(resultContent)
			if len(errMsg) > 200 {
				errMsg = errMsg[:200]
			}
		}

		if promptVersion == "" {
			promptVersion = "v1"
		}

		// In the context of the recovery state, we might not always have exec time, passing 0 for now.
		if tc.DispatchStatus == "" || tc.DispatchStatus == ToolResultSuccess || tc.DispatchStatus == ToolResultFailed {
			optimizer.LogToolTrace(tc.Action, !isToolError, consecutiveCount, promptVersion, errMsg, execTimeMs, toolCallSnapshotOperation(tc), toolTraceActionIdentity(tc))
		}
	}()

	if isToolError {
		s.TotalErrorCount++
		if installKey, ok := virtualDesktopInstallKey(tc); ok {
			if s.InstallFailures == nil {
				s.InstallFailures = make(map[string]int)
			}
			if s.InstallLastErrors == nil {
				s.InstallLastErrors = make(map[string]string)
			}
			s.InstallFailures[installKey]++
			s.InstallLastErrors[installKey] = resultContent
		}
		errorKey := normalizedToolErrorKey(tc.Action, resultContent)
		if errorKey == s.LastToolErrorKey {
			s.ConsecutiveErrorCount++
			hint := recoveryHintForToolFailure(tc, resultContent)
			if s.ConsecutiveErrorCount == 2 && req != nil && s.shouldSendRecoveryHintLocked(hint, 2) {
				req.Messages = append(req.Messages, openai.ChatCompletionMessage{
					Role:    openai.ChatMessageRoleSystem,
					Content: "RECOVERY HINT: " + hint,
				})
			}
			if s.ConsecutiveErrorCount >= s.Policy.identicalToolErrorHits() {
				RecordToolRecoveryEventForScope(scope, "identical_tool_error_blocked")
				if logger != nil {
					logger.Warn("[Sync] Consecutive identical error — circuit breaker triggered",
						"action", tc.Action, "count", s.ConsecutiveErrorCount)
				}
				abortMsg := fmt.Sprintf(
					"CIRCUIT BREAKER: The tool '%s' returned the same error %d times in a row. "+
						"You MUST stop retrying it — calling it again will produce the exact same result. "+
						"Do NOT call '%s' again this session. "+
						"Instead: inform the user about the error, explain what likely needs to be fixed "+
						"(e.g. wrong URL, missing credentials, wrong relative path, missing build script, service unavailable), and wait for their input. "+
						"Recovery guidance: %s",
					tc.Action, s.ConsecutiveErrorCount, tc.Action, recoveryHintForToolFailure(tc, resultContent))
				req.Messages = append(req.Messages, openai.ChatCompletionMessage{
					Role:    openai.ChatMessageRoleSystem,
					Content: abortMsg,
				})
				s.ConsecutiveErrorCount = 0
				s.LastToolError = ""
				s.LastToolErrorKey = ""
				s.lastFailedCall = ""
				return true
			}
		} else {
			s.ConsecutiveErrorCount = 1
		}
		s.LastToolError = resultContent
		s.LastToolErrorKey = errorKey
		s.lastFailedCall = recoveryCallKey(tc)
		return false
	}

	if installKey, ok := virtualDesktopInstallKey(tc); ok {
		delete(s.InstallFailures, installKey)
		delete(s.InstallLastErrors, installKey)
	}
	if tc.Action == "game_maker_file" && tc.DispatchStatus == ToolResultSuccess {
		switch gameMakerFileOperation(tc, true) {
		case "write", "replace", "replace_many":
			s.gameMakerDraftVersion++
		}
	}
	if tc.Action == storymaker.ToolStory && tc.DispatchStatus == ToolResultSuccess {
		op := strings.ToLower(strings.TrimSpace(firstNonEmptyToolString(toolArgString(tc.Params, "operation"), tc.Operation, tc.ActionType)))
		if storymaker.ChangesFilm(op) {
			s.storyVersion++
		} else if op == "dry_run" {
			payload, _ := toolResultPayload(resultContent)
			if toolResultJSON(payload)["preview_ready"] == true || toolArgString(tc.Params, "op") == "insert_code_scene" {
				s.storyPreviewVersion++
			}
		}
	}
	s.ConsecutiveErrorCount = 0
	s.LastToolError = ""
	s.LastToolErrorKey = ""
	s.lastFailedCall = ""
	s.resetBlockedDuplicateSignaturesAfterSuccessLocked(buildToolSignature(tc))
	return false
}

var (
	recoveryUUIDPattern      = regexp.MustCompile(`(?i)\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b`)
	recoveryTimestampPattern = regexp.MustCompile(`\b\d{4}-\d{2}-\d{2}[T ][0-9:.+-]+Z?\b`)
	recoveryCallIDPattern    = regexp.MustCompile(`(?i)\b(tool_?call_?id|call_?id|request_?id)\s*[:=]\s*[^\s,;]+`)
)

func normalizedToolErrorKey(toolName, resultContent string) string {
	errorText := extractErrorMessage(resultContent)
	if strings.TrimSpace(errorText) == "" {
		errorText = resultContent
	}
	lower := strings.ToLower(errorText)
	if index := strings.Index(lower, "suggested next step"); index >= 0 {
		errorText = errorText[:index]
	}
	var lines []string
	for _, line := range strings.Split(strings.ReplaceAll(errorText, "\r\n", "\n"), "\n") {
		lowerLine := strings.ToLower(strings.TrimSpace(line))
		if strings.Contains(lowerLine, "_guardian_justification") || strings.HasPrefix(lowerLine, "guardian instruction") {
			continue
		}
		lines = append(lines, line)
	}
	normalized := strings.ToLower(strings.Join(strings.Fields(strings.Join(lines, " ")), " "))
	normalized = recoveryUUIDPattern.ReplaceAllString(normalized, "<uuid>")
	normalized = recoveryTimestampPattern.ReplaceAllString(normalized, "<timestamp>")
	normalized = recoveryCallIDPattern.ReplaceAllString(normalized, "$1=<id>")
	sum := sha256.Sum256([]byte(strings.ToLower(strings.TrimSpace(toolName)) + "\x00" + normalized))
	return hex.EncodeToString(sum[:12])
}

func (s *toolRecoveryState) resetBlockedDuplicateSignaturesAfterSuccessLocked(successSig string) {
	if len(s.BlockedToolSignatures) == 0 {
		return
	}
	for blockedSig := range s.BlockedToolSignatures {
		if blockedSig == successSig {
			continue
		}
		delete(s.ToolCallFrequency, blockedSig)
		delete(s.BlockedToolSignatures, blockedSig)
	}
}

func containsToolError(resultContent string) bool {
	return containsAny(resultContent,
		`"status": "error"`,
		`"status":"error"`,
		`[EXECUTION ERROR]`,
	)
}

func containsSandboxFailure(resultContent string) bool {
	hasNonZeroExitCode := strings.Contains(resultContent, `"exit_code":`) &&
		!strings.Contains(resultContent, `"exit_code": 0`) &&
		!strings.Contains(resultContent, `"exit_code":0`)
	return hasNonZeroExitCode || containsAny(resultContent, `"sandbox_error":true`, `"sandbox_failure":true`)
}

func containsAny(s string, needles ...string) bool {
	for _, needle := range needles {
		if needle != "" && strings.Contains(s, needle) {
			return true
		}
	}
	return false
}
