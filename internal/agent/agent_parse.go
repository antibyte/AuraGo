package agent

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"html"
	"log/slog"
	"math"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"aurago/internal/config"
	"aurago/internal/llm"
	"aurago/internal/memory"
	"aurago/internal/sandbox"
	"aurago/internal/security"
	"aurago/internal/tools"
	"aurago/internal/webhooks"

	"github.com/sashabaranov/go-openai"
)

var (
	localIPCache sync.Map
	localIPDial  = func(network, address string) (net.Conn, error) {
		return net.Dial(network, address)
	}
)

// guardianBlockClass is what the model is told about a block: a fixed category and
// a fixed next step. The judge's own reason is free text shaped by the call it
// judged, so it selects a class here and goes no further than the log.
type guardianBlockClass struct{ category, nextStep string }

func classifyGuardianBlock(reason string) guardianBlockClass {
	lower := strings.ToLower(strings.TrimSpace(reason))
	switch {
	case reason == guardianQuarantineNotice:
		return guardianBlockClass{guardianQuarantineNotice, "Do not repeat the blocked action blindly. Re-check the tool manual, choose a safer built-in workflow, or ask the user for an alternative approach."}
	case strings.Contains(lower, "remote code execution"), strings.Contains(lower, "curl pipe sh"), strings.Contains(lower, "wget pipe sh"), strings.Contains(lower, "pipe sh"):
		return guardianBlockClass{"remote code execution pattern", "Do not retry with curl|sh, wget|sh, or similar remote-install patterns. Use a built-in tool/manual-driven workflow instead, or ask the user for an alternative approach."}
	case strings.Contains(lower, "credentials"), strings.Contains(lower, "token"), strings.Contains(lower, "secret"):
		return guardianBlockClass{"credential handling", "Do not guess or hardcode credentials. Use the vault-backed workflow or ask the user to provide/store the required secret safely."}
	default:
		return guardianBlockClass{"action not permitted", "Do not repeat the blocked action blindly. Re-check the tool manual, choose a safer built-in workflow, or ask the user for an alternative approach."}
	}
}

func guardianBlockNextStep(reason string) string {
	return classifyGuardianBlock(reason).nextStep
}

// formatGuardianBlockedMessage words a block for the model with fixed text only.
func formatGuardianBlockedMessage(action, reason string, risk float64, _ bool, _ bool) string {
	class := classifyGuardianBlock(reason)
	base := fmt.Sprintf("[TOOL BLOCKED] Security check failed for %s: %s (risk: %.0f%%).", echoedToolName(action), class.category, risk*100)
	return base + " The block is final for this call. " + class.nextStep
}

// guardianQuarantineNotice is the only model-facing reason for a quarantine
// verdict. The scanner's own reason stays in the log.
const guardianQuarantineNotice = "security check quarantined this call before execution"

// fallbackToolOutputGuardian is the regex guardian a dispatch uses when its
// context carries none. One shared instance: building a guardian compiles scan
// rules.
var fallbackToolOutputGuardian = sync.OnceValue(func() *security.Guardian { return security.NewGuardian(nil) })

// ToolDispatchResult preserves the model-facing output together with a
// machine-readable execution status for protocol bridges such as MCP.
type ToolDispatchResult struct {
	Status  ToolResultStatus
	Output  string
	IsError bool
}

// DispatchToolCall executes the appropriate tool based on the parsed ToolCall.
// It automatically handles LLM Guardian pre-check, Redaction, Guardian sanitization,
// and ensures the output is correctly prefixed with "[Tool Output]\n" unless it's a known error marker.
// If the tool is blocked by Guardian, tc.GuardianBlocked and tc.GuardianBlockReason are set.
func DispatchToolCall(ctx context.Context, tc *ToolCall, dc *DispatchContext, userContext string) string {
	return DispatchToolCallResult(ctx, tc, dc, userContext).Output
}

// DispatchToolCallResult executes a tool and returns both its formatted output
// and a stable error flag. Existing string-only callers use DispatchToolCall.
func DispatchToolCallResult(ctx context.Context, tc *ToolCall, dc *DispatchContext, userContext string) (result ToolDispatchResult) {
	if tc == nil || dc == nil {
		return *actionPolicyRefusal("policy_unavailable", "Execution policy is unavailable.", ToolResultDenied)
	}
	if dc.AuthorizingUserIntent != nil {
		userContext = *dc.AuthorizingUserIntent
	}
	if ctx == nil {
		ctx = context.Background()
	}
	// Each call owns its effective policy and mutable dispatch metadata.
	originalDC := dc
	if hooks := dc.ExecutionHooks; hooks != nil && hooks.ObserveResult != nil {
		defer func() { hooks.ObserveResult(*tc, result) }()
	}
	local := *dc
	local.Ctx = ctx
	dc = &local
	defer func() { originalDC.ExecutionTimeMs = dc.ExecutionTimeMs }()
	defer func() { tc.DispatchStatus = result.Status }()
	defer recoverToolDispatch(dc, &result)
	var authorized bool
	dc.Cfg, authorized = dispatchAuthorization(dc.Cfg)
	if !authorized {
		return ToolDispatchResult{Output: authorizationChangedOutput, Status: ToolResultDenied, IsError: true}
	}
	// Standalone bridges own a short-lived catalog just like the main loop. A
	// bare discover_tools operation name (search, get_manual, ...) is rewritten
	// to discover_tools later and needs that catalog as much as the tool does.
	_, discoverOperation := discoverOperationNames[tc.Action]
	if dc.DiscoveryRunID == "" && GetToolCatalogState(dc.SessionID) == nil && (tc.Action == "invoke_tool" || tc.Action == "discover_tools" || discoverOperation) {
		local := *dc
		dc = &local
		dc.DiscoveryRunID = acquireDiscoveryRun()
		defer releaseDiscoveryRun(dc.DiscoveryRunID)
		setRunDiscoverToolsState(dc, dispatchCatalogSchemas(dc), nil)
	}
	*tc = prepareToolCall(*tc, dc)
	if tc.PreparationError != "" {
		return ToolDispatchResult{Output: tc.PreparationError, Status: classifyLegacyToolResult(tc.PreparationError), IsError: true}
	}
	dc.UserContext = userContext
	if refusal := checkDispatchActionPolicy(ctx, *tc, dc); refusal != nil {
		return *refusal
	}
	logger := dc.Logger
	// Tool output is never handed to the model unsanitised: a dispatch built
	// without a Guardian falls back to the default regex guardian.
	guardian := dc.Guardian
	if guardian == nil {
		guardian = fallbackToolOutputGuardian()
	}
	// Handlers must see the same effective Guardian as the outer dispatch.
	dc.Guardian = guardian
	llmGuardian := dc.LLMGuardian
	dc.UserContext = userContext

	// LLM Guardian: pre-execution security check
	if llmGuardian != nil {
		subject := guardianSubjectCall(*tc)
		check, sourceScan, controlScan, sourceWrite := storedFileGuardianCheck(subject, guardian)
		// Build guardian context: prefer the triggering user message over tc.Content
		guardianCtx := userContext
		if guardianCtx == "" && dc.AuthorizingUserIntent == nil && !sourceWrite {
			guardianCtx = subject.Content
		}
		if len(guardianCtx) > 300 {
			guardianCtx = guardianCtx[:300]
		}
		// Provenance, not a verdict: the judge sees that this session read content
		// from outside before the call it is judging.
		guardianCtx = guardianContextWithReads(guardianCtx, dc.SessionID)
		check.Context = guardianCtx
		sourceLevel := security.ThreatNone
		if sourceWrite {
			sourceLevel = sourceScan.Level
			if sourceScan.Incomplete || controlScan.Incomplete || controlScan.Level >= security.ThreatHigh {
				reason := security.QuarantineSuspicious
				if sourceScan.Incomplete || controlScan.Incomplete {
					reason = security.QuarantineIncomplete
				}
				reportGuardianToolDecision(dc, subject, security.ContentScanQuarantine(reason))
				tc.GuardianBlocked, tc.GuardianBlockReason = true, "quarantine"
				return ToolDispatchResult{Status: ToolResultDenied, Output: formatGuardianBlockedMessage(tc.Action, guardianQuarantineNotice, 0, false, false), IsError: true}
			}
		} else {
			check.RegexLevel = guardian.ScanForInjection(toolCallScanText(subject)).Level
		}
		trigger := check
		if sourceLevel > trigger.RegexLevel {
			trigger.RegexLevel = sourceLevel
		}
		if llmGuardian.ShouldCheck(trigger) {
			result := llmGuardian.EvaluateWithFailSafe(ctx, check)
			if sourceLevel >= security.ThreatHigh && result.Decision == security.DecisionAllow && (ctx.Err() != nil || strings.HasPrefix(result.Reason, "fail-safe:")) {
				result.Decision = security.DecisionQuarantine
			}
			if result.Decision == security.DecisionBlock || result.Decision == security.DecisionQuarantine {
				reportGuardianToolDecision(dc, subject, result)
				tc.GuardianBlocked = true
				event, reason := "[LLM Guardian] Blocked tool call", result.Reason
				if result.Decision == security.DecisionQuarantine {
					event, reason = "[LLM Guardian] Quarantined tool call", guardianQuarantineNotice
					tc.GuardianBlockReason = "quarantine"
				} else {
					tc.GuardianBlockReason = classifyGuardianBlock(reason).category
				}
				logger.Warn(event, "tool", tc.Action, "reason", result.Reason, "risk", result.RiskScore)
				if result.CheckTimedOut {
					// The fallback score is not a finding about the action or its arguments.
					tc.GuardianBlockReason = "security check timed out"
					msg := fmt.Sprintf("[TOOL BLOCKED] Security check timed out for %s before execution. The block is final for this call. Report the timeout. No verdict was reached. Do not retry or bypass the block.", echoedToolName(tc.Action))
					return ToolDispatchResult{Status: ToolResultDenied, Output: msg, IsError: true}
				}
				return ToolDispatchResult{
					Status:  ToolResultDenied,
					Output:  formatGuardianBlockedMessage(tc.Action, reason, result.RiskScore, false, false),
					IsError: true,
				}
			}
		}
	}

	// Guardian evaluation may have awaited a remote model. Recheck publication
	// after that wait, immediately before any handler or execution hook runs.
	dc.Cfg, authorized = dispatchAuthorization(originalDC.Cfg)
	if !authorized {
		return ToolDispatchResult{Output: authorizationChangedOutput, Status: ToolResultDenied, IsError: true}
	}
	if revokedNativeTools(originalDC.Cfg, dc.Cfg)[tc.Action] || (dc.ExecutionHooks != nil && originalDC.Cfg != dc.Cfg && authorizationGatesDiffer(reflect.ValueOf(originalDC.Cfg).Elem(), reflect.ValueOf(dc.Cfg).Elem())) {
		return ToolDispatchResult{Output: authorizationChangedOutput, Status: ToolResultDenied, IsError: true}
	}
	startTime := time.Now()
	var trustedStatus ToolResultStatus
	ctx = context.WithValue(ctx, toolOutcomeKey{}, &trustedStatus)
	origin := archivedOutputOrigin{Tool: tc.Action, Operation: tc.Operation}
	ctx = context.WithValue(ctx, archivedOutputOriginKey{}, &origin)
	// Run-scoped gates travel with this dispatch only. They narrow the
	// server-owned process snapshot and are never written process-wide.
	ctx = tools.WithRuntimePermissions(ctx, tools.RuntimePermissionsFromConfig(dc.Cfg))
	ctx = context.WithValue(ctx, externalContentSourceKey{}, security.ExternalToolSource(tc.Action, tc.Operation))
	rawResult := dispatchInner(ctx, *tc, dc)
	status := classifyLegacyToolResult(rawResult)
	if trustedStatus != "" {
		status = trustedStatus
	}
	if ctx.Err() != nil && status != ToolResultSuccess && trustedStatus != ToolResultUnknown {
		status = ToolResultCancelled
	}
	dc.ExecutionTimeMs = time.Since(startTime).Milliseconds()

	// Apply scrubbing and redaction to tool output.
	// Scrub() removes registered runtime secrets (vault keys, API tokens, etc.).
	// RedactSensitiveInfo() catches regex-identified patterns (key=value pairs, etc.).
	sanitized := security.RedactSensitiveInfo(security.Scrub(rawResult))
	// StripThinkingTags is for model prose and deliberately removes external_data
	// wrappers. Handler-owned isolation must survive with or without Guardian.
	if _, isolated := toolResultPayload(sanitized); !isolated {
		sanitized = security.StripThinkingTags(sanitized)
	}

	// Guardian: Sanitize tool output (isolation + role-marker stripping)
	checked := guardian.ProtectExternal(ctx, security.ExternalToolSource(tc.Action, tc.Operation), sanitized)
	sanitized = checked.Text
	if tc.Action == "read_tool_output" || tc.Action == "retrieve_original_output" {
		sanitized = guardian.SanitizeArchivedToolOutput(origin.Tool, sanitized)
	} else if origin.SelfAuthored {
		// The read returned the agent's own write from an untainted session:
		// scanned and warned, never withheld (see selfAuthoredFiles).
		if logger != nil {
			logger.Info("[Guardian] Filesystem read returned the agent's own write, scanning it as internal text",
				"tool", origin.Tool, "op", origin.Operation)
		}
		sanitized = guardian.SanitizeSelfAuthoredToolOutput(origin.Tool, sanitized)
	} else {
		sanitized = guardian.SanitizeToolOutput(origin.Tool, sanitized)
	}
	// The bridge owes a delivered answer. A held reply says nothing about nested side effects.
	if tc.Action == "ask_aurago" && strings.HasPrefix(sanitized, "[QUARANTINE NOTICE]\n") {
		status = ToolResultFailed
	}
	if tc.Action == "activate_agent_skill" || tc.Action == "get_skill_documentation" {
		status = recordSkillDelivery(*tc, status, sanitized)
	}
	if checked.Datamarked {
		sanitized += "\n" + security.DatamarkNotice
	}
	if n := invokeToolDirectNotice(*tc, dc); n != "" && !status.IsError() {
		sanitized += "\n" + n
	}

	// Make sure errors from execute_python are preserved for context
	if tc.Action == "execute_python" {
		if strings.Contains(sanitized, "[EXECUTION ERROR]") || strings.Contains(sanitized, "TIMEOUT") {
			// handled outside in isErrorState flags if necessary, but we preserve the string here
		}
	}

	output := formatToolOutputForModel(*tc, sanitized)
	// Flow document results contain generated artifact references, not source text.
	// Recording their paths as copied text blocks the authored attachment node.
	// Keep recording external reads and all model-directed tool conversations.
	if dc.MessageSource != MessageSourceFlow || tc.Action != "document_creator" || status != ToolResultSuccess {
		sourceCall := *tc
		sourceCall.Action, sourceCall.Operation = origin.Tool, origin.Operation
		recordIsolatedToolCallOutput(dc.SessionID, sourceCall, output)
	}
	return ToolDispatchResult{
		Output:  output,
		Status:  status,
		IsError: status.IsError(),
	}
}

func isToolDispatchError(output string) bool {
	return classifyLegacyToolResult(output).IsError()
}

func formatToolOutputForModel(tc ToolCall, sanitized string) string {
	if strings.HasPrefix(sanitized, "[TOOL ") || strings.HasPrefix(sanitized, "[Tool ") {
		return sanitized
	}
	if tc.NativeCallID != "" {
		return sanitized
	}
	return "[Tool Output]\n" + sanitized
}

// getLocalIP returns a LAN-reachable IP address for the TTS audio server.
func getLocalIP(cfg *config.Config) string {
	host := cfg.Server.Host
	if serverHostNeedsLANIP(host) {
		if cached, ok := localIPCache.Load(host); ok {
			return cached.(string)
		}

		conn, err := localIPDial("udp", "8.8.8.8:80")
		if err == nil {
			defer conn.Close()
			if udpAddr, ok := conn.LocalAddr().(*net.UDPAddr); ok && udpAddr.IP != nil {
				resolved := udpAddr.IP.String()
				localIPCache.Store(host, resolved)
				return resolved
			}
		}
		localIPCache.Store(host, "127.0.0.1")
		return "127.0.0.1"
	}
	return host
}

func serverHostNeedsLANIP(host string) bool {
	normalized := strings.Trim(strings.ToLower(strings.TrimSpace(host)), "[]")
	switch normalized {
	case "", "0.0.0.0", "localhost":
		return true
	}
	if ip := net.ParseIP(normalized); ip != nil {
		return ip.IsLoopback() || ip.IsUnspecified()
	}
	return false
}

// runMemoryOrchestrator handles the Priority-Based Forgetting System across both RAG and Knowledge Graph.
func runMemoryOrchestrator(req memoryOrchestratorArgs, cfg *config.Config, logger *slog.Logger, client llm.ChatClient, longTermMem memory.VectorDB, shortTermMem *memory.SQLiteMemory, kg *memory.KnowledgeGraph) string {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	return runMemoryOrchestratorContext(ctx, req, cfg, logger, client, longTermMem, shortTermMem, kg)
}

func runMemoryOrchestratorContext(ctx context.Context, req memoryOrchestratorArgs, cfg *config.Config, logger *slog.Logger, client llm.ChatClient, longTermMem memory.VectorDB, shortTermMem *memory.SQLiteMemory, kg *memory.KnowledgeGraph) string {
	thresholdLow := req.ThresholdLow
	if thresholdLow == 0 {
		thresholdLow = 1
	}
	thresholdMedium := req.ThresholdMedium
	if thresholdMedium == 0 {
		thresholdMedium = 3
	}

	metas, err := shortTermMem.GetAllMemoryMeta(50000, 0)
	if err != nil {
		logger.Error("Failed to fetch memory tracking metadata", "error", err)
		return fmt.Sprintf(`{"status": "error", "message": "Failed to fetch metadata: %v"}`, err)
	}

	highCount, mediumCount, lowCount := 0, 0, 0
	var lowDocs []memory.MemoryMeta
	var mediumDocs []string
	mediumMetaByID := make(map[string]memory.MemoryMeta)

	for _, meta := range metas {
		if memory.IsMemoryArchived(meta) {
			continue
		}
		if meta.Protected || meta.KeepForever {
			highCount++
			continue
		}

		lastA, err := time.Parse(time.RFC3339, strings.Replace(meta.LastAccessed, " ", "T", 1)+"Z")
		_ = lastA
		_ = err

		priority := adjustedMemoryPriority(meta, time.Now())

		if priority < thresholdLow {
			lowCount++
			lowDocs = append(lowDocs, meta)
		} else if priority < thresholdMedium {
			mediumCount++
			mediumDocs = append(mediumDocs, meta.DocID)
			mediumMetaByID[meta.DocID] = meta
		} else {
			highCount++
		}
	}
	lowCandidates, mediumCandidates := lowCount, mediumCount
	partial := false

	graphRemoved := 0
	if !req.Preview {
		lowCount, mediumCount = 0, 0
		// 1. Archive low-priority metadata while retaining the vector. Keeping the
		// source allows explicit administrative recovery after archiving.
		for _, meta := range lowDocs {
			docID := meta.DocID
			changed, err := shortTermMem.ApplyAutomaticMemoryCurationActionContext(ctx, memory.MemoryCurationAction{
				DocID:        docID,
				Action:       memory.MemoryCurationActionArchive,
				Reason:       "memory maintenance low priority",
				ExpectedMeta: &meta,
			})
			if err != nil {
				partial = true
				logger.Warn("[MemoryMaintenance] Failed to archive low-priority memory", "doc_id", docID, "error", err)
				continue
			}
			if changed {
				lowCount++
			}
		}

		// 2. Process VectorDB Medium Priority (Compression)
		compressionClient, compressionModel := resolveHelperBackedLLM(cfg, client, cfg.LLM.Model)
		for _, docID := range mediumDocs {
			if eligible, err := memoryCompressionEligible(ctx, shortTermMem, docID); err != nil {
				partial = true
				logger.Warn("[MemoryMaintenance] Failed to read compression marker", "doc_id", docID, "error", err)
				continue
			} else if !eligible {
				continue
			}
			content, err := longTermMem.GetByID(docID)
			if err != nil {
				partial = true
				logger.Warn("[MemoryMaintenance] Failed to read medium-priority memory", "doc_id", docID, "error", err)
				continue
			}
			if len(content) < 300 {
				continue
			}

			compressionTimeout := time.Duration(cfg.CircuitBreaker.LLMTimeoutSeconds) * time.Second
			if compressionTimeout <= 0 {
				compressionTimeout = 10 * time.Minute
			}
			compressionCtx, cancelCompression := context.WithTimeout(context.Background(), compressionTimeout)
			resp, err := llm.ExecuteWithRetry(
				compressionCtx,
				compressionClient,
				openai.ChatCompletionRequest{
					Model: compressionModel,
					Messages: []openai.ChatCompletionMessage{
						{Role: openai.ChatMessageRoleSystem, Content: "You are an AI compressing old memories. Summarize the following RAG memory into a dense, concise bullet-point list containing only core facts. Lose the verbose narrative immediately."},
						{Role: openai.ChatMessageRoleUser, Content: content},
					},
					MaxTokens: 500,
				},
				logger,
				nil,
			)
			cancelCompression()
			if err != nil {
				partial = true
				logger.Warn("[MemoryMaintenance] Failed to compress medium-priority memory", "doc_id", docID, "error", err)
				continue
			}
			if len(resp.Choices) == 0 {
				partial = true
				logger.Warn("[MemoryMaintenance] Compression returned no completion", "doc_id", docID)
				continue
			}
			compressed := strings.TrimSpace(resp.Choices[0].Message.Content)
			if compressed == "" || resp.Choices[0].FinishReason == openai.FinishReasonLength {
				partial = true
				logger.Warn("[MemoryMaintenance] Compression completion empty or truncated", "doc_id", docID)
				continue
			}

			parts := strings.SplitN(content, "\n\n", 2)
			concept := "Compressed Memory"
			if len(parts) == 2 {
				concept = parts[0]
			}

			body := content
			if len(parts) == 2 {
				body = parts[1]
			}
			if len(compressed) >= len(body) {
				if err := markMemoryCompressed(ctx, shortTermMem, docID); err != nil {
					partial = true
					logger.Warn("[MemoryMaintenance] Failed to mark memory as compressed", "doc_id", docID, "error", err)
				}
				continue
			}

			expectedMeta, ok := mediumMetaByID[docID]
			if !ok {
				partial = true
				logger.Warn("[MemoryMaintenance] Missing metadata snapshot for compressed memory", "doc_id", docID)
				continue
			}
			ids, replaceErr := shortTermMem.ReplaceMemoryDocument(
				longTermMem,
				docID,
				concept,
				content,
				compressed,
				expectedMeta,
				"memory maintenance compressed into replacement memory",
				"agent",
			)
			if err := markMemoryCompressed(ctx, shortTermMem, ids...); err != nil {
				partial = true
				logger.Warn("[MemoryMaintenance] Failed to mark memory as compressed", "doc_id", docID, "error", err)
			}
			if replaceErr != nil {
				partial = true
				logger.Warn("[MemoryMaintenance] Failed to replace compressed memory", "doc_id", docID, "error", replaceErr)
				continue
			}
			mediumCount++
		}

		// 3. Process Graph Low Priority
		if shouldOptimizeKnowledgeGraph(cfg, kg) {
			removed, err := kg.OptimizeGraph(thresholdLow)
			if err != nil {
				partial = true
				logger.Warn("[MemoryMaintenance] Knowledge graph optimization failed", "error", err)
			} else {
				graphRemoved = removed
			}
		}
	}
	status := "success"
	if !req.Preview && partial {
		status = "partial"
	}
	if req.Preview {
		lowCount, mediumCount = lowCandidates, mediumCandidates
	}

	return fmt.Sprintf(
		`{"status": "%s", "preview": %v, "memory_rag": {"high_kept": %d, "medium_compressed": %d, "low_archived": %d}, "graph_nodes_archived": %d}`,
		status, req.Preview, highCount, mediumCount, lowCount, graphRemoved,
	)
}

func shouldOptimizeKnowledgeGraph(cfg *config.Config, kg *memory.KnowledgeGraph) bool {
	return cfg != nil && kg != nil && cfg.Tools.KnowledgeGraph.Enabled && !cfg.Tools.KnowledgeGraph.ReadOnly
}

// parseWorkflowPlan extracts tool names from a <workflow_plan>["t1","t2"]</workflow_plan> tag.
// Returns the parsed tool list and the content with the tag removed.
// If no tag is found, returns nil and the original content unchanged.
func parseWorkflowPlan(content string) ([]string, string) {
	const openTag = "<workflow_plan>"
	const closeTag = "</workflow_plan>"

	startIdx := strings.Index(content, openTag)
	if startIdx < 0 {
		return nil, content
	}
	endIdx := strings.Index(content[startIdx:], closeTag)
	if endIdx < 0 {
		return nil, content
	}
	endIdx += startIdx // absolute position

	inner := strings.TrimSpace(content[startIdx+len(openTag) : endIdx])
	if inner == "" {
		return nil, content
	}

	// Parse the JSON array of tool names
	var tools []string
	if err := json.Unmarshal([]byte(inner), &tools); err != nil {
		// Fallback: try comma-separated without JSON
		inner = strings.Trim(inner, "[]")
		for _, t := range strings.Split(inner, ",") {
			t = strings.Trim(strings.TrimSpace(t), "\"'")
			if t != "" {
				tools = append(tools, t)
			}
		}
	}

	if len(tools) == 0 {
		return nil, content
	}

	// Cap at 5 to prevent abuse
	if len(tools) > 5 {
		tools = tools[:5]
	}

	// Strip the tag from the content
	stripped := content[:startIdx] + content[endIdx+len(closeTag):]
	return tools, stripped
}

// extractExtraToolCalls scans content for additional valid JSON tool calls beyond the first
// one already parsed (identified by firstRawJSON). Used to handle LLM responses that contain
// multiple sequential tool calls in one message (e.g. two manage_memory adds).
func extractExtraToolCalls(content, firstRawJSON string) []ToolCall {
	var results []ToolCall
	// Skip past the already-extracted JSON blob so we don't re-parse it
	remaining := content
	if firstRawJSON != "" {
		idx := strings.Index(remaining, firstRawJSON)
		if idx >= 0 {
			remaining = remaining[idx+len(firstRawJSON):]
		}
	}
	// Extract all remaining valid JSON tool calls
	for {
		start := strings.Index(remaining, "{")
		if start == -1 {
			break
		}
		bStr := remaining[start:]
		found := false
		for j := strings.LastIndex(bStr, "}"); j > 0; {
			candidate := bStr[:j+1]
			normalized := normalizeTagsInJSON(candidate)
			var tmp ToolCall
			if json.Unmarshal([]byte(normalized), &tmp) == nil && tmp.Action != "" {
				tmp.IsTool = true
				tmp.RawJSON = candidate
				results = append(results, tmp)
				remaining = bStr[j+1:]
				found = true
				break
			}
			j = strings.LastIndex(bStr[:j], "}")
			if j < 0 {
				break
			}
		}
		if !found {
			break
		}
	}
	return results
}

var numericStringToolFields = map[string]bool{
	"wlan_index":   true,
	"tam_index":    true,
	"msg_index":    true,
	"phonebook_id": true,
	"limit":        true,
	"max_results":  true,
	"tail":         true,
	"offset":       true, // ecalc table paging; the ToolCall field is an int
}

var xmlIntegerToolFields = func() map[string]int {
	fields := make(map[string]int, len(numericStringToolFields))
	for name := range numericStringToolFields {
		fields[name] = strconv.IntSize
	}
	typ := reflect.TypeOf(ToolCall{})
	for i := 0; i < typ.NumField(); i++ {
		field := typ.Field(i)
		if field.Type.Kind() < reflect.Int || field.Type.Kind() > reflect.Int64 {
			continue
		}
		if name := strings.Split(field.Tag.Get("json"), ",")[0]; name != "" && name != "-" {
			fields[name] = field.Type.Bits()
		}
	}
	return fields
}()

// normalizeTagsInJSON pre-processes a JSON string before unmarshaling into ToolCall.
// It fixes a few recurring type mismatches that would otherwise cause the whole
// tool call to be discarded:
//   - "tags" sent as a JSON array        → converted to comma-separated string
//   - "body" sent as an object/array     → re-serialized as a JSON string
//   - selected numeric fields as strings → converted to JSON numbers
func normalizeTagsInJSON(s string) string {
	var raw map[string]json.RawMessage
	if err := json.Unmarshal([]byte(s), &raw); err != nil {
		return s
	}
	changed := false

	// tags: array → comma-separated string
	if tagsRaw, ok := raw["tags"]; ok && len(tagsRaw) > 0 && tagsRaw[0] == '[' {
		var arr []string
		if err := json.Unmarshal(tagsRaw, &arr); err == nil {
			if joined, err := json.Marshal(strings.Join(arr, ",")); err == nil {
				raw["tags"] = json.RawMessage(joined)
				changed = true
			}
		}
	}

	// body: object or array → JSON string
	// ToolCall.Body is string; if the LLM sends an object literal, json.Unmarshal
	// would fail on the whole struct and IsTool would never be set.
	if bodyRaw, ok := raw["body"]; ok && len(bodyRaw) > 0 && bodyRaw[0] != '"' {
		if encoded, err := json.Marshal(string(bodyRaw)); err == nil {
			raw["body"] = json.RawMessage(encoded)
			changed = true
		}
	}

	for field := range numericStringToolFields {
		fieldRaw, ok := raw[field]
		if !ok || len(fieldRaw) < 2 || fieldRaw[0] != '"' {
			continue
		}
		var asString string
		if err := json.Unmarshal(fieldRaw, &asString); err != nil {
			continue
		}
		if v, err := strconv.Atoi(strings.TrimSpace(asString)); err == nil {
			if encoded, err := json.Marshal(v); err == nil {
				raw[field] = json.RawMessage(encoded)
				changed = true
			}
		}
	}

	if !changed {
		return s
	}
	b, err := json.Marshal(raw)
	if err != nil {
		return s
	}
	return string(b)
}

// parseBracketToolCallBlock parses the body of a [TOOL_CALL]...[/TOOL_CALL] block.
// It handles the {tool => "name", args => {--key "value" ...}} format some models emit.
func parseBracketToolCallBlock(block string) (ToolCall, bool) {
	var tc ToolCall
	lower := strings.ToLower(block)

	toolIdx := strings.Index(lower, "tool")
	if toolIdx == -1 {
		return tc, false
	}
	// Find the arrow (=> or ->) that immediately follows the tool name.
	// First try -> (MiniMax variant), then fall back to => (standard).
	// Only accept an arrow if it appears within 40 chars of "tool" and
	// the character immediately before the arrow is whitespace or punctuation.
	searchAfterTool := toolIdx + 4
	searchLimit := searchAfterTool + 40
	if searchLimit > len(block) {
		searchLimit = len(block)
	}
	searchSlice := lower[searchAfterTool:searchLimit]

	arrowStr := "->"
	arrowIdx := strings.Index(searchSlice, arrowStr)
	arrowAbs := -1
	if arrowIdx != -1 {
		// Verify it's immediately after "tool" (only whitespace/separator between)
		beforeArrow := strings.TrimLeft(searchSlice[:arrowIdx], " \t->")
		if len(beforeArrow) == 0 {
			arrowAbs = searchAfterTool + arrowIdx
		}
	}
	if arrowAbs == -1 {
		// Fall back to standard => arrow
		arrowStr = "=>"
		arrowIdx = strings.Index(searchSlice, arrowStr)
		if arrowIdx != -1 {
			beforeArrow := strings.TrimLeft(searchSlice[:arrowIdx], " \t->")
			if len(beforeArrow) == 0 {
				arrowAbs = searchAfterTool + arrowIdx
			}
		}
	}
	if arrowAbs == -1 {
		return tc, false
	}
	afterArrow := strings.TrimSpace(block[arrowAbs+len(arrowStr):])
	if len(afterArrow) == 0 || (afterArrow[0] != '"' && afterArrow[0] != '\'') {
		return tc, false
	}
	quoteChar := afterArrow[0]
	closeQ := strings.IndexByte(afterArrow[1:], quoteChar)
	if closeQ == -1 {
		return tc, false
	}
	tc.Action = strings.TrimSpace(afterArrow[1 : 1+closeQ])
	if tc.Action == "" {
		return tc, false
	}

	fields := map[string]interface{}{
		"action": tc.Action,
	}
	rest := block
	for {
		dashIdx := strings.Index(rest, "--")
		if dashIdx == -1 {
			break
		}
		rest = rest[dashIdx+2:]
		keyEnd := strings.IndexAny(rest, " \t\r\n")
		if keyEnd == -1 {
			break
		}
		key := rest[:keyEnd]
		rest = strings.TrimLeft(rest[keyEnd:], " \t\r\n")
		if len(rest) == 0 {
			break
		}
		var val string
		if rest[0] == '"' || rest[0] == '\'' {
			qc := rest[0]
			i := 1
			for i < len(rest) {
				if rest[i] == qc && (i == 0 || rest[i-1] != '\\') {
					break
				}
				i++
			}
			val = rest[1:i]
			if i < len(rest) {
				rest = rest[i+1:]
			} else {
				rest = ""
			}
		} else {
			valEnd := strings.IndexAny(rest, " \t\r\n")
			if valEnd == -1 {
				val = rest
				rest = ""
			} else {
				val = rest[:valEnd]
				rest = rest[valEnd:]
			}
		}
		if key != "" && val != "" {
			fields[key] = val
		}
	}

	jsonBytes, err := json.Marshal(fields)
	if err != nil {
		return tc, false
	}
	var out ToolCall
	if err := json.Unmarshal(jsonBytes, &out); err != nil {
		return tc, false
	}
	out.IsTool = true
	out.RawJSON = string(jsonBytes)
	return out, true
}

func mergeToolCallParameterObject(tc *ToolCall, raw interface{}) {
	if tc == nil || raw == nil {
		return
	}

	var params map[string]interface{}
	switch v := raw.(type) {
	case map[string]interface{}:
		params = v
	case string:
		trimmed := strings.TrimSpace(v)
		if trimmed == "" {
			return
		}
		_ = json.Unmarshal([]byte(trimmed), &params)
	case json.RawMessage:
		if len(v) == 0 {
			return
		}
		_ = json.Unmarshal(v, &params)
	}
	if len(params) == 0 {
		return
	}

	if tc.Params == nil {
		tc.Params = make(map[string]interface{}, len(params))
	}
	for key, value := range params {
		if _, exists := tc.Params[key]; !exists {
			tc.Params[key] = value
		}
	}
}

func ParseToolCall(content string) ToolCall {
	var tc ToolCall
	lowerContent := strings.ToLower(content)

	// Handle [TOOL_CALL]...[/TOOL_CALL] bracket format (custom model format).
	// Example: [TOOL_CALL]{tool => "generate_image", args => {--prompt "..." --size "1024x1792"}}[/TOOL_CALL]
	// Some models (e.g. MiniMax) use -> instead of => and ) instead of ] in the closing tag.
	if blockStart := strings.Index(lowerContent, "[tool_call]"); blockStart != -1 {
		searchArea := lowerContent[blockStart:]
		blockEnd := strings.Index(searchArea, "[/tool_call]")
		// Also check for malformed closing tag with ) instead of ]
		if blockEnd == -1 {
			blockEnd = strings.Index(searchArea, "[/tool_call)")
		}
		if blockEnd != -1 {
			block := content[blockStart+11 : blockStart+blockEnd]
			if parsed, ok := parseBracketToolCallBlock(block); ok {
				parsed.XMLFallbackDetected = true
				return parsed
			}
			// Fallback: model sent standard JSON inside [TOOL_CALL]...[/TOOL_CALL]
			// (e.g. [TOOL_CALL]{"tool": "docker_exec", "container": "caddy"}[/TOOL_CALL])
			trimmedBlock := strings.TrimSpace(block)
			if strings.HasPrefix(trimmedBlock, "{") {
				normalized := normalizeTagsInJSON(trimmedBlock)
				var tmp ToolCall
				if json.Unmarshal([]byte(normalized), &tmp) == nil {
					// Promote "tool" key to Action if Action is empty
					if tmp.Action == "" && tmp.Tool != "" {
						tmp.Action = tmp.Tool
					}
					if tmp.Action == "" && tmp.ToolCallAction != "" {
						tmp.Action = tmp.ToolCallAction
					}
					if tmp.Action == "" && tmp.Name != "" {
						tmp.Action = tmp.Name
					}
					if tmp.Action != "" {
						tmp.IsTool = true
						tmp.XMLFallbackDetected = true
						tmp.RawJSON = trimmedBlock
						return tmp
					}
				}
			}
		}
	}

	// <action>toolname</action> bare tag format — name only, no parameters.
	// Also handles the hybrid format <action>toolname","key":"value"...} where some models
	// replace {"action":"toolname" with <action>toolname (dropping the { and "action":" prefix).
	if idx := strings.Index(lowerContent, "<action>"); idx != -1 {
		rest := content[idx+8:]
		lowerRest := lowerContent[idx+8:]
		if endIdx := strings.Index(lowerRest, "</action>"); endIdx != -1 {
			// Format: <action>name</action> — bare name, no args
			name := strings.TrimSpace(rest[:endIdx])
			if name != "" && !strings.ContainsAny(name, " \t\n<>\"'{}[]") {
				tc.Action = name
				tc.IsTool = true
				tc.XMLFallbackDetected = true
				return tc
			}
		} else if strings.Contains(lowerRest, `"`) && strings.Contains(lowerRest, "}") {
			// Hybrid format: <action>toolname","key":"value"...}
			// Reconstruct as proper JSON by prepending {"action":"
			// Find the last closing brace to bound the JSON object.
			candidate := `{"action":"` + rest
			if closeIdx := strings.LastIndex(candidate, "}"); closeIdx != -1 {
				jsonStr := candidate[:closeIdx+1]
				normalized := normalizeTagsInJSON(jsonStr)
				var tmp ToolCall
				if json.Unmarshal([]byte(normalized), &tmp) == nil {
					if tmp.Action == "" && tmp.ToolCallAction != "" {
						tmp.Action = tmp.ToolCallAction
					}
					if tmp.Action == "" && tmp.Name != "" {
						tmp.Action = tmp.Name
					}
					if tmp.Action != "" {
						tmp.IsTool = true
						tmp.XMLFallbackDetected = true
						tmp.RawJSON = jsonStr
						return tmp
					}
				}
			}
		}
	}

	// Stepfun / OpenRouter <tool_call> fallback
	// Format 1: <function=name> ... </function>
	// Format 2: <tool_calls><invoke name="..."> ... </invoke></tool_calls>
	// Format 3a: minimax:tool_call\n<invoke name="..."> ... </invoke> (MiniMax XML format)
	// Format 3b: <minimax:tool_call>{"action":"name",...} or minimax:tool_call\n{"tool_call":"name",...}
	//            (GLM/Zhipu models that append a JSON object directly after the marker)
	if start := strings.Index(lowerContent, "minimax:tool_call"); start != -1 {
		if invStart := strings.Index(lowerContent[start:], "<invoke name="); invStart != -1 {
			// Format 3a: <invoke name="..."> XML body
			invStart += start
			invNameStart := invStart + 13
			invEndChar := strings.Index(lowerContent[invNameStart:], ">")
			if invEndChar != -1 {
				rawName := content[invNameStart : invNameStart+invEndChar]
				// Some models emit <invoke name="execute_shell","command":"..."> —
				// extract only the first quoted or unquoted token as the action name.
				if idx := strings.IndexAny(rawName, "\","); idx > 0 {
					rawName = rawName[:idx]
				}
				tc.Action = strings.Trim(strings.TrimSpace(rawName), "\"'")
				if tc.Action != "" {
					tc.IsTool = true
					tc.XMLFallbackDetected = true
					bodyStart := invNameStart + invEndChar + 1
					bodyEnd := strings.Index(lowerContent[bodyStart:], "</invoke>")
					if bodyEnd != -1 {
						parseXMLParams(&tc, content[bodyStart:bodyStart+bodyEnd])
					}
					return tc
				}
			}
		}
		// Format 3b: JSON object immediately follows the tag (GLM/Zhipu style)
		afterPrefix := content[start+len("minimax:tool_call"):]
		if braceIdx := strings.Index(afterPrefix, "{"); braceIdx != -1 {
			jsonSection := afterPrefix[braceIdx:]
			for j := strings.LastIndex(jsonSection, "}"); j >= 0; j = strings.LastIndex(jsonSection[:j], "}") {
				candidate := jsonSection[:j+1]
				normalized := normalizeTagsInJSON(candidate)
				var tmp ToolCall
				if json.Unmarshal([]byte(normalized), &tmp) == nil {
					// Promote proprietary key variants to Action
					if tmp.Action == "" && tmp.ToolCallAction != "" {
						tmp.Action = tmp.ToolCallAction
					}
					if tmp.Action == "" && tmp.Name != "" {
						tmp.Action = tmp.Name
					}
					if tmp.Action == "" && tmp.Tool != "" {
						tmp.Action = tmp.Tool
					}
					if tmp.Action != "" {
						tmp.IsTool = true
						tmp.XMLFallbackDetected = true
						tmp.RawJSON = candidate
						return tmp
					}
				}
				if j == 0 {
					break
				}
			}
		}
	}
	if start := strings.Index(lowerContent, "<function"); start != -1 && !strings.HasPrefix(lowerContent[start:], "<function=") {
		if parsed, ok := parseInvokeXMLToolCall(content, lowerContent, start); ok {
			return parsed
		}
	}
	if start := strings.Index(lowerContent, "<tool_calls>"); start != -1 {
		tc.IsTool = true
		// Extract first invoke
		if invStart := strings.Index(lowerContent[start:], "<invoke name="); invStart != -1 {
			invStart += start
			invNameStart := invStart + 13
			invEndChar := strings.Index(lowerContent[invNameStart:], ">")
			if invEndChar != -1 {
				tc.Action = strings.Trim(strings.TrimSpace(content[invNameStart:invNameStart+invEndChar]), "\"'")

				// Extract params
				bodyStart := invNameStart + invEndChar + 1
				bodyEnd := strings.Index(lowerContent[bodyStart:], "</invoke>")
				if bodyEnd != -1 {
					paramSearch := content[bodyStart : bodyStart+bodyEnd]
					parseXMLParams(&tc, paramSearch)
				}
			}
		}
		return tc
	}

	if start := strings.Index(lowerContent, "<function="); start != -1 {
		end := strings.Index(lowerContent[start:], ">")
		if end != -1 {
			actionName := content[start+10 : start+end]
			actionName = strings.Trim(strings.TrimSpace(actionName), "\"'")
			tc.IsTool = true
			tc.Action = actionName

			// Extract any JSON arguments inside <function=...>{...}</function> if present
			funcBodyStart := start + end + 1
			funcBodyEnd := strings.Index(lowerContent[funcBodyStart:], "</function>")
			if funcBodyEnd != -1 {
				jsonBody := content[funcBodyStart : funcBodyStart+funcBodyEnd]
				parseXMLParams(&tc, jsonBody)
			}

			// AGGRESSIVE RECOVERY for LLMs placing the python block OUTSIDE the JSON
			if (tc.Action == "execute_python" || tc.Action == "save_tool") && tc.Code == "" {
				if blockStart := strings.Index(content, "```python"); blockStart != -1 {
					if blockEnd := strings.Index(content[blockStart+9:], "```"); blockEnd != -1 {
						tc.Code = strings.TrimSpace(content[blockStart+9 : blockStart+9+blockEnd])
					}
				}
			}
			return tc
		}
	}

	// Also allow pure operation-only JSON through (e.g. native function call arguments leaked as plain text
	// by models that emit {"operation":"list_devices"} instead of using the structured tool_calls API).
	if (strings.Contains(lowerContent, "\"action\"") || strings.Contains(lowerContent, "'action'") || strings.Contains(lowerContent, "\"tool\"") || strings.Contains(lowerContent, "\"tool_call\"") || strings.Contains(lowerContent, "\"command\"") || strings.Contains(lowerContent, "\"operation\"") || (strings.Contains(lowerContent, "\"name\"") && strings.Contains(lowerContent, "\"arguments\""))) && (strings.Contains(lowerContent, "{") || strings.Contains(lowerContent, "```")) {
		extractedFromFence := false

		// Try all common fence variants: ```json, ``` json, ```JSON, plain ```
		fenceVariants := []string{"```json\n", "```json\r\n", "```json ", "```json", "``` json", "```JSON"}
		for _, fv := range fenceVariants {
			if start := strings.Index(content, fv); start != -1 {
				after := content[start+len(fv):]
				// Trim any leading whitespace/newline after the fence marker
				after = strings.TrimLeft(after, " \t\r\n")
				// Find closing ```
				if end := strings.Index(after, "```"); end != -1 {
					candidate := strings.TrimSpace(after[:end])
					if strings.HasPrefix(candidate, "{") {
						normalized := normalizeTagsInJSON(candidate)
						var tmp ToolCall
						if json.Unmarshal([]byte(normalized), &tmp) == nil && toolCallHasRecoverableFields(tmp) {
							tc = tmp
							extractedFromFence = true
							tc.RawJSON = candidate
							break
						} else if wrapped, ok := parseWrappedToolCallJSON(normalized); ok {
							tc = wrapped
							extractedFromFence = true
							tc.RawJSON = candidate
							break
						}
					}
				}
			}
		}

		if !extractedFromFence {
			// No fence or fence extraction failed — try raw brace extraction from content.
			// Try all '{' positions as potential JSON starts.
			for i := 0; i < len(content); i++ {
				if content[i] == '{' {
					bStr := content[i:]
					// Search from the end for the furthest '}' that yields a valid ToolCall
					for j := strings.LastIndex(bStr, "}"); j != -1; j = strings.LastIndex(bStr[:j], "}") {
						candidate := bStr[:j+1]
						normalized := normalizeTagsInJSON(candidate)
						var tmp ToolCall
						if json.Unmarshal([]byte(normalized), &tmp) == nil && toolCallHasRecoverableFields(tmp) {
							tc = tmp
							extractedFromFence = true
							tc.RawJSON = candidate
							break
						} else if wrapped, ok := parseWrappedToolCallJSON(normalized); ok {
							tc = wrapped
							extractedFromFence = true
							tc.RawJSON = candidate
							break
						}
					}
				}
				if extractedFromFence {
					break
				}
			}
		}
		if tc.Action != "" || tc.ToolCallAction != "" || tc.Operation != "" || tc.Name != "" || tc.Tool != "" || tc.Command != "" {
			tc.IsTool = true

			// AGGRESSIVE RECOVERY: Handle wrappers like {"action": "execute_tool", "tool": "name", "args": {...}}
			if (tc.Action == "execute_tool" || tc.Action == "run_tool" || tc.Action == "execute_tool_call") && tc.Tool != "" {
				tc.Action = tc.Tool
			}

			// Fallback: LLM used "tool" key instead of "action"
			if tc.Action == "" && tc.Tool != "" {
				tc.Action = tc.Tool
			}

			// Fallback: MiniMax / models that use "tool_call" key instead of "action"
			if tc.Action == "" && tc.ToolCallAction != "" {
				tc.Action = tc.ToolCallAction
			}

			// Fallback: LLM sent only "command" — treat as execute_shell
			if tc.Action == "" && tc.Command != "" {
				tc.Action = "execute_shell"
			}

			// Fallback: MeshCentral LLM hallucinated operation as action or omitted action entirely.
			// This covers the case where the model emits bare native-function-call arguments as plain
			// text (e.g. {"operation":"list_devices"} without an "action" wrapper).
			if tc.Action == "" && tc.Operation != "" {
				switch strings.ToLower(tc.Operation) {
				case "list_groups", "list_devices", "nodes", "meshes", "wake", "power_action", "run_command":
					// These operation values are unique to the meshcentral tool.
					tc.Action = "meshcentral"
				}
				// Generic heuristic: JSON body or struct fields hint at meshcentral.
				if tc.Action == "" {
					if strings.Contains(tc.RawJSON, "\"meshcentral\"") || tc.MeshID != "" || tc.NodeID != "" || tc.PowerAction != 0 {
						tc.Action = "meshcentral"
					}
				}
			}

			// Fallback: OpenAI native function_call format {"name": "tool", "arguments": {...}}
			if tc.Action == "" && tc.Name != "" {
				tc.Action = tc.Name
			}

			// If LLM uses 'arguments' (hallucination)
			if tc.Arguments != nil {
				if tc.Params == nil {
					tc.Params = make(map[string]interface{})
				}
				switch v := tc.Arguments.(type) {
				case map[string]interface{}:
					for k, val := range v {
						tc.Params[k] = val
					}
				case string:
					// Robust recovery: the LLM sometimes JSON-encodes the arguments into a string
					var argMap map[string]interface{}
					if err := json.Unmarshal([]byte(v), &argMap); err == nil {
						for k, val := range argMap {
							tc.Params[k] = val
						}
					}
				}
			}

			mergeToolCallParameterObject(&tc, tc.Parameters)

			// Recovery for map-based 'args' which fails to unmarshal into tc.Args ([]string)
			if argsMap, ok := tc.Args.(map[string]interface{}); ok {
				if tc.Params == nil {
					tc.Params = make(map[string]interface{})
				}
				for k, v := range argsMap {
					tc.Params[k] = v
				}
			}

			// Flatten action_input (LangChain-style nested params) into Params
			if tc.ActionInput != nil {
				if tc.Params == nil {
					tc.Params = make(map[string]interface{})
				}
				for k, v := range tc.ActionInput {
					tc.Params[k] = v
				}
			}

			// Final parameter promotion: Ensure specific fields are populated from Params if missing
			if tc.Params != nil {
				promoteString := func(target *string, keys ...string) {
					if *target != "" {
						return
					}
					for _, k := range keys {
						if v, ok := tc.Params[k].(string); ok && v != "" {
							*target = v
							return
						}
					}
				}
				promoteInt := func(target *int, keys ...string) {
					if *target != 0 {
						return
					}
					for _, k := range keys {
						if v, ok := tc.Params[k].(float64); ok && v != 0 {
							*target = int(v)
							return
						}
					}
				}

				promoteString(&tc.Hostname, "hostname", "host", "server_id")
				promoteString(&tc.IPAddress, "ip_address", "ip", "address")
				promoteString(&tc.Username, "username", "user")
				promoteString(&tc.Password, "password", "pass")
				promoteString(&tc.Tags, "tags", "tag")
				promoteString(&tc.PrivateKeyPath, "private_key_path", "key_path", "private_key")
				promoteString(&tc.ServerID, "server_id", "serverId", "id", "hostname", "host")
				promoteString(&tc.Command, "command", "cmd")
				promoteString(&tc.Tag, "tag", "tags")
				promoteString(&tc.LocalPath, "local_path", "localPath", "source")
				promoteString(&tc.RemotePath, "remote_path", "remotePath", "destination", "dest")
				promoteString(&tc.Direction, "direction")
				promoteString(&tc.Operation, "operation", "op")
				promoteString(&tc.DeviceID, "device_id", "deviceId", "deviceID")
				promoteString(&tc.DeviceName, "device_name", "deviceName")
				// As promoteString, but it remembers the name it promoted from (FilePathParam).
				if tc.FilePath == "" {
					for _, k := range []string{"file_path", "path", "filepath", "filename", "file"} {
						if v, ok := tc.Params[k].(string); ok && v != "" {
							tc.FilePath, tc.FilePathParam = v, k
							break
						}
					}
				}
				if tc.FilePath != "" && tc.Path == "" {
					tc.Path = tc.FilePath
				}
				promoteString(&tc.Destination, "destination", "dest", "target")
				if tc.Destination != "" && tc.Dest == "" {
					tc.Dest = tc.Destination
				}
				promoteString(&tc.Content, "content", "query")
				promoteString(&tc.Query, "query", "content")
				promoteString(&tc.Name, "name")
				promoteString(&tc.Description, "description")
				promoteString(&tc.Code, "code", "script")
				promoteString(&tc.Package, "package", "package_name")
				promoteString(&tc.ToolName, "tool_name", "toolName")
				promoteString(&tc.Label, "label")
				promoteString(&tc.TaskPrompt, "task_prompt")
				promoteString(&tc.Prompt, "prompt")
				// Notes / Vision / STT fields
				promoteString(&tc.Title, "title")
				promoteString(&tc.Category, "category")
				promoteString(&tc.DueDate, "due_date", "dueDate")
				// Home Assistant fields
				promoteString(&tc.EntityID, "entity_id", "entityId", "entity")
				promoteString(&tc.Domain, "domain")
				promoteString(&tc.Service, "service")
				// Docker fields
				promoteString(&tc.ContainerID, "container_id", "containerId", "container")
				promoteString(&tc.Image, "image")
				promoteString(&tc.Restart, "restart", "restart_policy")
				// Co-Agent fields
				promoteString(&tc.CoAgentID, "co_agent_id", "coAgentId", "coagent_id", "agent_id", "agentId")
				promoteString(&tc.Task, "task")
				// Invasion Control fields
				promoteString(&tc.NestID, "nest_id", "nestId")
				promoteString(&tc.NestName, "nest_name", "nestName")
				promoteString(&tc.EggID, "egg_id", "eggId")
				promoteString(&tc.EggName, "egg_name", "eggName")
				// context_hints is []string — promote manually
				if len(tc.ContextHints) == 0 {
					for _, k := range []string{"context_hints", "contextHints", "hints"} {
						if arr, ok := tc.Params[k].([]interface{}); ok && len(arr) > 0 {
							for _, v := range arr {
								if s, ok := v.(string); ok {
									tc.ContextHints = append(tc.ContextHints, s)
								}
							}
							break
						}
					}
				}

				promoteInt(&tc.Port, "port")
				promoteInt(&tc.PID, "pid")
				promoteInt(&tc.Priority, "priority")
				promoteInt(&tc.Done, "done")
				// Media Registry / Homepage Registry fields
				promoteString(&tc.MediaType, "media_type", "mediaType", "type")
				promoteString(&tc.TagMode, "tag_mode", "tagMode", "mode")
				promoteString(&tc.Reason, "reason")
				promoteString(&tc.Problem, "problem")
				promoteString(&tc.Status, "status")
				promoteString(&tc.Notes, "notes", "note")
				// NoteID is int64 — promote manually
				if tc.NoteID == 0 {
					for _, k := range []string{"note_id", "noteId", "id"} {
						if v, ok := tc.Params[k].(float64); ok && v != 0 {
							tc.NoteID = int64(v)
							break
						}
					}
				}
			}

			// AGGRESSIVE RECOVERY for LLMs placing the python block OUTSIDE the JSON
			if (tc.Action == "execute_python" || tc.Action == "save_tool") && tc.Code == "" {
				if blockStart := strings.Index(content, "```python"); blockStart != -1 {
					if blockEnd := strings.Index(content[blockStart+9:], "```"); blockEnd != -1 {
						tc.Code = strings.TrimSpace(content[blockStart+9 : blockStart+9+blockEnd])
					}
				}
			}
		}
		return tc
	}

	// ── Native-function bare-args fallback ───────────────────────────────────
	// Some providers (e.g. InceptionLabs Mercury) emit raw function arguments in
	// message content instead of proper ToolCalls, without an "action" field.
	// Infer the action from the unique field combination present in the JSON.
	if strings.Contains(lowerContent, "{") {
		for i := 0; i < len(content); i++ {
			if content[i] == '{' {
				bStr := content[i:]
				for j := strings.LastIndex(bStr, "}"); j != -1; j = strings.LastIndex(bStr[:j], "}") {
					candidate := bStr[:j+1]
					var tmp ToolCall
					if json.Unmarshal([]byte(candidate), &tmp) == nil && tmp.Action == "" {
						switch {
						case tmp.Path != "" && (tmp.Title != "" || tmp.Caption != "") && isSupportedVideoFormat(strings.TrimPrefix(filepath.Ext(tmp.Path), ".")):
							// send_video: {"path": "...mp4", "title": "..."}
							tmp.Action = "send_video"
						case tmp.Path != "" && tmp.Caption != "":
							// send_image: {"path": "...", "caption": "..."}
							tmp.Action = "send_image"
						case tmp.Skill != "" && tmp.SkillArgs != nil:
							// execute_skill: {"skill": "...", "skill_args": {...}}
							tmp.Action = "execute_skill"
						case tmp.Content != "" && tmp.Fact == "" && tmp.Command == "":
							// query_memory / store_memory: ambiguous without action, skip
						default:
							continue
						}
						if tmp.Action != "" {
							tmp.IsTool = true
							tmp.RawJSON = candidate
							return tmp
						}
					}
				}
				break
			}
		}
	}

	if command, ok := parseBareDiagnosticShellCommand(content); ok {
		return ToolCall{
			IsTool:  true,
			Action:  "execute_shell",
			Command: command,
		}
	}

	if looksLikeRawPythonResponse(content) {
		return ToolCall{RawCodeDetected: true}
	}

	return ToolCall{}
}

func looksLikeRawPythonResponse(content string) bool {
	trimmed := strings.TrimSpace(strings.ReplaceAll(content, "\r\n", "\n"))
	if trimmed == "" {
		return false
	}
	if isStandalonePythonFence(trimmed) {
		return true
	}
	lines := strings.Split(trimmed, "\n")
	firstLine := strings.ToLower(strings.TrimSpace(lines[0]))
	if isPythonCodeStart(firstLine) {
		return true
	}
	if strings.HasPrefix(firstLine, "#") {
		return hasPythonCodeLine(lines[1:])
	}
	return false
}

func isStandalonePythonFence(content string) bool {
	firstBreak := strings.Index(content, "\n")
	if firstBreak == -1 {
		return false
	}
	opening := strings.ToLower(strings.TrimSpace(content[:firstBreak]))
	if opening != "```python" && opening != "```py" {
		return false
	}
	rest := content[firstBreak+1:]
	closing := strings.LastIndex(rest, "```")
	if closing == -1 {
		return false
	}
	return strings.TrimSpace(rest[closing+3:]) == ""
}

func hasPythonCodeLine(lines []string) bool {
	inFence := false
	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		if strings.HasPrefix(trimmed, "```") || strings.HasPrefix(trimmed, "~~~") {
			inFence = !inFence
			continue
		}
		if inFence || trimmed == "" || strings.HasPrefix(trimmed, "#") {
			continue
		}
		if isPythonCodeStart(strings.ToLower(trimmed)) {
			return true
		}
		return false
	}
	return false
}

func isPythonCodeStart(line string) bool {
	return strings.HasPrefix(line, "import ") ||
		(strings.HasPrefix(line, "from ") && strings.Contains(line, " import ")) ||
		strings.HasPrefix(line, "def ") ||
		strings.HasPrefix(line, "class ") ||
		strings.HasPrefix(line, "print(")
}

func parseBareDiagnosticShellCommand(content string) (string, bool) {
	cmd := strings.TrimSpace(content)
	if cmd == "" || strings.ContainsAny(cmd, "\r\n") {
		return "", false
	}
	if strings.HasPrefix(cmd, "```") || strings.HasPrefix(cmd, "{") || strings.HasPrefix(cmd, "[") {
		return "", false
	}

	lower := strings.ToLower(cmd)
	blocked := []string{
		";", "&&", " sudo ", " su ", " rm ", " del ", " rmdir ",
		" chmod ", " chown ", " shutdown", " reboot", " curl ", " wget ",
		"docker rm", "docker stop", "docker restart", "docker kill", "docker run",
		"docker exec", "docker compose down", "docker compose rm",
		"powershell -enc", "powershell -encodedcommand",
	}
	padded := " " + lower + " "
	for _, blockedPattern := range blocked {
		if strings.Contains(padded, blockedPattern) {
			return "", false
		}
	}

	allowedPrefixes := []string{
		"docker stats", "docker ps", "docker system df", "docker compose ps",
		"free", "ps", "top", "df", "du", "tasklist", "get-process",
		"get-ciminstance", "get-counter", "wmic",
	}
	for _, prefix := range allowedPrefixes {
		if lower == prefix || strings.HasPrefix(lower, prefix+" ") || strings.HasPrefix(lower, prefix+"|") || strings.HasPrefix(lower, prefix+"\t") {
			return cmd, true
		}
	}

	return "", false
}

func toolCallHasRecoverableFields(tc ToolCall) bool {
	return tc.Action != "" ||
		tc.ToolCallAction != "" ||
		tc.Tool != "" ||
		tc.Command != "" ||
		tc.Name != "" ||
		tc.Operation != ""
}

func parseWrappedToolCallJSON(raw string) (ToolCall, bool) {
	type wrapperCall struct {
		Name      string      `json:"name"`
		Operation string      `json:"operation"`
		Path      string      `json:"path"`
		Content   string      `json:"content"`
		Target    string      `json:"target"`
		Arguments interface{} `json:"arguments"`
		Function  struct {
			Name      string      `json:"name"`
			Arguments interface{} `json:"arguments"`
		} `json:"function"`
	}
	type wrapper struct {
		ToolCalls []wrapperCall `json:"tool_calls"`
	}

	var parsed wrapper
	if err := json.Unmarshal([]byte(raw), &parsed); err != nil || len(parsed.ToolCalls) == 0 {
		return ToolCall{}, false
	}

	first := parsed.ToolCalls[0]
	tc := ToolCall{
		Action:    strings.TrimSpace(first.Name),
		Operation: strings.TrimSpace(first.Operation),
		Path:      strings.TrimSpace(first.Path),
		Content:   first.Content,
		Target:    strings.TrimSpace(first.Target),
		Arguments: first.Arguments,
	}
	if tc.Action == "" {
		tc.Action = strings.TrimSpace(first.Function.Name)
	}
	if first.Function.Arguments != nil {
		tc.Arguments = first.Function.Arguments
	}
	if tc.Action == "" && !toolCallHasRecoverableFields(tc) {
		return ToolCall{}, false
	}
	tc.IsTool = true
	return tc, true
}

func parseXMLParams(tc *ToolCall, body string) {
	hasXMLParams := false
	var integerParams map[string]int
	lowerBody := strings.ToLower(body)
	paramSearch := lowerBody

	for {
		// Support <parameter=name> and <parameter name="...">
		pStart := strings.Index(paramSearch, "<parameter")
		if pStart == -1 {
			break
		}
		pAttrEnd := strings.Index(paramSearch[pStart:], ">")
		if pAttrEnd == -1 {
			break
		}
		pAttrEnd += pStart

		attrStr := body[pStart : pAttrEnd+1]
		paramName := ""
		if strings.Contains(attrStr, "=") {
			// <parameter=name>
			eqIdx := strings.Index(attrStr, "=")
			paramName = strings.Trim(strings.TrimSpace(attrStr[eqIdx+1:len(attrStr)-1]), "\"' ")
		} else if strings.Contains(attrStr, "name=") {
			// <parameter name="name">
			nameIdx := strings.Index(attrStr, "name=")
			paramName = strings.Trim(strings.TrimSpace(attrStr[nameIdx+5:len(attrStr)-1]), "\"' ")
		}

		vStart := pAttrEnd + 1
		vEndOffset := strings.Index(paramSearch[vStart:], "</parameter>")
		if vEndOffset == -1 {
			break
		}

		paramVal := strings.TrimSpace(body[vStart : vStart+vEndOffset])
		hasXMLParams = true

		switch paramName {
		case "code":
			tc.Code = paramVal
		case "name":
			tc.Name = strings.Trim(paramVal, "\"'")
		case "tool_name":
			tc.ToolName = strings.Trim(paramVal, "\"'")
		case "package":
			tc.Package = strings.Trim(paramVal, "\"'")
		case "key":
			tc.Key = strings.Trim(paramVal, "\"'")
		case "value":
			tc.Value = strings.Trim(paramVal, "\"'")
		case "skill":
			tc.Skill = strings.Trim(paramVal, "\"'")
		case "skill_args", "params":
			_ = json.Unmarshal([]byte(paramVal), &tc.Params)
			tc.SkillArgs = tc.Params
		case "operation":
			tc.Operation = strings.Trim(paramVal, "\"'")
		case "file_path", "path":
			tc.FilePath = strings.Trim(paramVal, "\"'")
			tc.Path = tc.FilePath
			// Both names land in the same fields; remember which one the model used
			// (send_telegram reads only file_path). Never in Params: execute_skill
			// synthesizes its arguments from the fields only while Params is empty.
			tc.FilePathParam = paramName
		case "destination", "dest":
			tc.Destination = strings.Trim(paramVal, "\"'")
			tc.Dest = tc.Destination
		case "content":
			tc.Content = paramVal
		case "query":
			tc.Query = paramVal
		case "plan":
			// Keep the legacy task_prompt alias and the structured tool argument.
			tc.TaskPrompt = paramVal
			if tc.Params == nil {
				tc.Params = make(map[string]interface{})
			}
			tc.Params["plan"] = paramVal
			decodeNativeJSONStringObjectArgs(tc.Params)
		case "task_prompt", "description":
			tc.TaskPrompt = paramVal
		case "prompt":
			tc.Prompt = paramVal
		case "title":
			tc.Title = strings.Trim(paramVal, "\"'")
		case "category":
			tc.Category = strings.Trim(paramVal, "\"'")
		case "priority":
			if v, err := strconv.Atoi(strings.TrimSpace(paramVal)); err == nil {
				tc.Priority = v
			}
		case "due_date":
			tc.DueDate = strings.Trim(paramVal, "\"'")
		case "note_id":
			if v, err := strconv.ParseInt(strings.TrimSpace(paramVal), 10, 64); err == nil {
				tc.NoteID = v
			}
		case "done":
			if v, err := strconv.Atoi(strings.TrimSpace(paramVal)); err == nil {
				tc.Done = v
			}
		case "args":
			_ = json.Unmarshal([]byte(paramVal), &tc.Args)
		case "new_str":
			// MiniMax and other models use "new_str" instead of the canonical "new" key.
			// Map to tc.Params["new"] so decodeFileEditorArgs can retrieve it.
			if tc.Params == nil {
				tc.Params = make(map[string]interface{})
			}
			tc.Params["new"] = paramVal
		default:
			// Store all unrecognized params in tc.Params so tool decode functions
			// (e.g. decodeFileEditorArgs) can retrieve them via toolArgString.
			if paramName != "" {
				if tc.Params == nil {
					tc.Params = make(map[string]interface{})
				}
				if _, alreadySet := tc.Params[paramName]; !alreadySet {
					tc.Params[paramName] = paramVal
					if bits, integer := xmlIntegerToolFields[paramName]; integer {
						if integerParams == nil {
							integerParams = make(map[string]int)
						}
						integerParams[paramName] = bits
					}
				}
			}
		}

		// advance
		advance := vStart + vEndOffset + 12
		if advance >= len(paramSearch) {
			break
		}
		paramSearch = paramSearch[advance:]
		body = body[advance:]
	}
	if len(integerParams) > 0 {
		normalizeXMLIntegerParams(tc, integerParams)
	}

	// 2. If no XML parameters were found, fallback to parsing as JSON
	if !hasXMLParams {
		jsonBody := strings.TrimSpace(body)
		// Strip markdown markdown block strings
		if strings.HasPrefix(jsonBody, "```json") {
			jsonBody = strings.TrimPrefix(jsonBody, "```json")
		} else if strings.HasPrefix(jsonBody, "```") {
			jsonBody = strings.TrimPrefix(jsonBody, "```")
		}
		jsonBody = strings.TrimSuffix(jsonBody, "```")
		jsonBody = strings.TrimSpace(jsonBody)

		if strings.HasPrefix(jsonBody, "{") {
			_ = json.Unmarshal([]byte(jsonBody), tc)
		}
	}
}

func normalizeXMLIntegerParams(tc *ToolCall, fields map[string]int) {
	values := make(map[string]int64, len(fields))
	for name, bits := range fields {
		raw := tc.Params[name]
		text, ok := raw.(string)
		if !ok {
			encoded, err := json.Marshal(raw)
			if err != nil {
				continue
			}
			text = string(encoded)
		}
		if value, err := strconv.ParseInt(strings.TrimSpace(text), 10, bits); err == nil {
			values[name] = value
		}
	}
	if len(values) == 0 {
		return
	}
	encoded, err := json.Marshal(values)
	if err != nil {
		return
	}
	decoded := *tc
	if err := json.Unmarshal([]byte(normalizeTagsInJSON(string(encoded))), &decoded); err != nil {
		return
	}
	for name, value := range values {
		// Match JSON numeric arguments for existing consumers; retain large integers
		// exactly, including a skill_args map sharing Params.
		var normalized interface{} = value
		if value >= -(1<<53) && value <= 1<<53 {
			normalized = float64(value)
		}
		tc.Params[name] = normalized
		decoded.Params[name] = normalized
	}
	*tc = decoded
}

func parseInvokeXMLToolCall(content, lowerContent string, searchStart int) (ToolCall, bool) {
	if searchStart < 0 || searchStart >= len(lowerContent) {
		searchStart = 0
	}

	invStart := strings.Index(lowerContent[searchStart:], "<invoke name=")
	if invStart == -1 {
		return ToolCall{}, false
	}
	invStart += searchStart
	invNameStart := invStart + len("<invoke name=")
	invEndChar := strings.Index(lowerContent[invNameStart:], ">")
	if invEndChar == -1 {
		return ToolCall{}, false
	}

	actionName := parseInvokeActionName(content[invNameStart : invNameStart+invEndChar])
	if actionName == "" {
		return ToolCall{}, false
	}

	tc := ToolCall{
		Action:              actionName,
		IsTool:              true,
		XMLFallbackDetected: true,
	}
	bodyStart := invNameStart + invEndChar + 1
	if bodyEnd := strings.Index(lowerContent[bodyStart:], "</invoke>"); bodyEnd != -1 {
		parseXMLParams(&tc, content[bodyStart:bodyStart+bodyEnd])
	}
	return tc, true
}

func parseInvokeActionName(raw string) string {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return ""
	}
	if raw[0] == '"' || raw[0] == '\'' {
		quote := raw[0]
		raw = raw[1:]
		if end := strings.IndexByte(raw, quote); end != -1 {
			return strings.TrimSpace(raw[:end])
		}
	}
	if idx := strings.IndexAny(raw, " \t\r\n,>"); idx != -1 {
		raw = raw[:idx]
	}
	return strings.Trim(strings.TrimSpace(raw), "\"'")
}

func Truncate(s string, n int) string {
	if len(s) <= n {
		return s
	}
	return truncateUTF8Prefix(s, n) + "..."
}

func truncateUTF8Prefix(s string, maxBytes int) string {
	if maxBytes <= 0 || s == "" {
		return ""
	}
	if len(s) <= maxBytes {
		return s
	}

	cut := maxBytes
	for cut > 0 && cut < len(s) && !utf8.RuneStart(s[cut]) {
		cut--
	}
	for cut > 0 && !utf8.ValidString(s[:cut]) {
		cut--
		for cut > 0 && cut < len(s) && !utf8.RuneStart(s[cut]) {
			cut--
		}
	}
	return s[:cut]
}

func truncateUTF8HeadTail(s string, maxBytes int) string {
	if maxBytes <= 0 || s == "" {
		return ""
	}
	if len(s) <= maxBytes {
		return s
	}

	marker := "\n[... omitted ...]\n"
	if len(marker)+2 >= maxBytes {
		return truncateUTF8Prefix(s, maxBytes)
	}
	remaining := maxBytes - len(marker)
	headBytes := remaining / 2
	tailBytes := remaining - headBytes
	head := truncateUTF8Prefix(s, headBytes)
	tailStart := len(s) - tailBytes
	for tailStart > 0 && tailStart < len(s) && !utf8.RuneStart(s[tailStart]) {
		tailStart++
	}
	if tailStart >= len(s) {
		return head + marker
	}
	tail := s[tailStart:]
	for !utf8.ValidString(tail) && tailStart < len(s) {
		tailStart++
		tail = s[tailStart:]
	}
	return head + marker + tail
}

func truncateUTF8ToLimit(s string, limit int, suffix string) string {
	if limit <= 0 {
		return ""
	}
	if len(s) <= limit {
		return s
	}
	if suffix == "" {
		return truncateUTF8Prefix(s, limit)
	}
	if len(suffix) >= limit {
		return truncateUTF8Prefix(suffix, limit)
	}
	return truncateUTF8Prefix(s, limit-len(suffix)) + suffix
}

// isFollowUpQuestion returns true when a follow_up task_prompt looks like a
// question directed at the user rather than a self-contained task for the agent.
// Using follow_up to ask for user input causes infinite recursion because each
// invocation re-triggers the same unanswerable question.
func isFollowUpQuestion(prompt string) bool {
	// Ends with a question mark → almost certainly a user-facing question
	if strings.HasSuffix(prompt, "?") {
		return true
	}

	// Common German/English phrases that introduce a request for user input
	lower := strings.ToLower(prompt)
	questionPhrases := []string{
		"bitte gib",
		"bitte teile",
		"bitte sag",
		"bitte nenne",
		"bitte geben sie",
		"please provide",
		"please tell me",
		"please give",
		"please specify",
		"please enter",
		"köntest du",
		"könntest du",
		"kannst du mir",
		"what is the",
		"what path",
		"which path",
		"what interval",
	}
	for _, phrase := range questionPhrases {
		if strings.Contains(lower, phrase) {
			return true
		}
	}
	return false
}

// GetActiveProcessStatus returns a comma-separated string of PIDs for the manifest sysprompt.
func GetActiveProcessStatus(registry *tools.ProcessRegistry) string {
	list := registry.List()
	if len(list) == 0 {
		return "None"
	}
	var pids []int
	for _, p := range list {
		alive, _ := p["alive"].(bool)
		if alive {
			pid, _ := p["pid"].(int)
			pids = append(pids, pid)
		}
	}
	if len(pids) == 0 {
		return "None"
	}
	// The registry lists a map; the line must not reorder between requests.
	slices.Sort(pids)
	names := make([]string, len(pids))
	for i, pid := range pids {
		names[i] = fmt.Sprintf("PID:%d", pid)
	}
	return sanitizeActiveProcessStatus(strings.Join(names, ", "))
}

// externalDataTag matches a fence opener or closer, including a type attribute.
// The daemon line is escaped once here. The prompt builder must not escape it again.
var externalDataTag = regexp.MustCompile(`(?i)</?external_data\b[^>]*>`)

func sanitizeActiveProcessStatus(status string) string {
	status = strings.NewReplacer("\r\n", " ", "\n", " ", "\r", " ").Replace(status)
	status = externalDataTag.ReplaceAllString(status, "")
	return html.EscapeString(status)
}

// runGitCommand helper runs a git command with enforced environment and safe.directory config.
func runGitCommand(dir string, args ...string) ([]byte, error) {
	// Add safe.directory to bypass ownership warnings when running as root in user dirs
	fullArgs := append([]string{"-c", "safe.directory=" + dir}, args...)
	cmd := exec.Command("git", fullArgs...)
	cmd.Dir = dir

	// Ensure HOME is set, otherwise git may fail with exit status 128
	home, _ := os.UserHomeDir()
	if home == "" {
		home = "/root" // Default for root-run services
	}
	cmd.Env = append(sandbox.FilterEnv(os.Environ()), "HOME="+home)

	return cmd.CombinedOutput()
}

// handleWebhookToolCall processes manage_webhooks tool calls.
func handleWebhookToolCall(req manageWebhooksArgs, mgr *webhooks.Manager, vault webhooks.SignatureSecretStore, logger *slog.Logger) string {
	switch req.Operation {
	case "list":
		list := mgr.List()
		type summary struct {
			ID      string `json:"id"`
			Name    string `json:"name"`
			Slug    string `json:"slug"`
			Enabled bool   `json:"enabled"`
			URL     string `json:"url"`
		}
		out := make([]summary, len(list))
		for i, w := range list {
			out[i] = summary{ID: w.ID, Name: w.Name, Slug: w.Slug, Enabled: w.Enabled, URL: "/webhook/" + w.Slug}
		}
		data, _ := json.Marshal(map[string]any{"status": "ok", "webhooks": out})
		return "Tool Output: " + string(data)

	case "get":
		if req.ID == "" {
			return `Tool Output: {"status":"error","message":"id is required"}`
		}
		w, err := mgr.Get(req.ID)
		if err != nil {
			return fmt.Sprintf(`Tool Output: {"status":"error","message":"%s"}`, err)
		}
		data, _ := json.Marshal(map[string]any{"status": "ok", "webhook": w})
		return "Tool Output: " + string(data)

	case "create":
		w := webhooks.Webhook{
			Name:    req.Name,
			Slug:    req.Slug,
			Enabled: true,
		}
		if req.TokenID != "" {
			w.TokenID = req.TokenID
		}
		created, err := mgr.Create(w)
		if err != nil {
			return fmt.Sprintf(`Tool Output: {"status":"error","message":"%s"}`, err)
		}
		logger.Info("Webhook created via tool", "id", created.ID, "slug", created.Slug)
		data, _ := json.Marshal(map[string]any{"status": "ok", "webhook_id": created.ID, "slug": created.Slug, "url": "/webhook/" + created.Slug})
		return "Tool Output: " + string(data)

	case "update":
		if req.ID == "" {
			return `Tool Output: {"status":"error","message":"id is required"}`
		}
		patch := webhooks.Webhook{Name: req.Name, Slug: req.Slug, Enabled: req.Enabled}
		if req.TokenID != "" {
			patch.TokenID = req.TokenID
		}
		updated, err := mgr.UpdateWithOptions(req.ID, patch, webhooks.UpdateOptions{EnabledSet: req.EnabledSet})
		if err != nil {
			return fmt.Sprintf(`Tool Output: {"status":"error","message":"%s"}`, err)
		}
		logger.Info("Webhook updated via tool", "id", updated.ID)
		data, _ := json.Marshal(map[string]any{"status": "ok", "webhook_id": updated.ID})
		return "Tool Output: " + string(data)

	case "delete":
		if req.ID == "" {
			return `Tool Output: {"status":"error","message":"id is required"}`
		}
		err := mgr.DeleteWithSignatureSecret(vault, req.ID)
		if err != nil {
			return fmt.Sprintf(`Tool Output: {"status":"error","message":"%s"}`, err)
		}
		logger.Info("Webhook deleted via tool", "id", req.ID)
		return `Tool Output: {"status":"ok","message":"webhook deleted"}`

	case "logs":
		whLog := mgr.GetLog()
		n := 20
		var entries []webhooks.LogEntry
		if req.ID != "" {
			entries = whLog.ForWebhook(req.ID, n)
		} else {
			entries = whLog.Recent(n)
		}
		data, _ := json.Marshal(map[string]any{"status": "ok", "entries": entries})
		return "Tool Output: " + string(data)

	default:
		return `Tool Output: {"status":"error","message":"Unknown operation. Use: list, get, create, update, delete, logs"}`
	}
}

// decodeBase64 decodes a standard or URL-safe base64 string.
func decodeBase64(s string) ([]byte, error) {
	// Try standard encoding first, then URL-safe
	data, err := base64.StdEncoding.DecodeString(s)
	if err != nil {
		data, err = base64.URLEncoding.DecodeString(s)
	}
	if err != nil {
		data, err = base64.RawStdEncoding.DecodeString(s)
	}
	return data, err
}

// calculateEffectiveMaxCalls applies the server-owned tool budget and optional
// Homepage policy. Model arguments cannot grant additional calls.
func calculateEffectiveMaxCalls(runCfg RunConfig, tc ToolCall, homepageActiveInChain bool, personalityEnabled bool, shortTermMem *memory.SQLiteMemory, logger *slog.Logger) int {
	if runCfg.ToolCallLimit > 0 {
		return runCfg.ToolCallLimit
	}
	cfg := runCfg.Config
	if cfg == nil {
		return 10
	}
	effectiveMaxCalls := cfg.CircuitBreaker.MaxToolCalls
	if effectiveMaxCalls <= 0 {
		effectiveMaxCalls = 10
	}

	// 2. Homepage Tool: absolutes Limit für komplexe Web-Workflows
	// Gilt sobald Homepage in der aktuellen Kette aktiv ist ODER der aktuelle Call homepage ist.
	isHomepage := isHomepageRuleTool(tc.Action) || tc.Tool == "homepage"
	if (isHomepage || homepageActiveInChain) && cfg.Homepage.Enabled && cfg.Homepage.CircuitBreakerMaxCalls > 0 {
		if cfg.Homepage.CircuitBreakerMaxCalls > effectiveMaxCalls {
			logger.Debug("[Circuit Breaker] Homepage max calls applied", "base_limit", effectiveMaxCalls, "homepage_limit", cfg.Homepage.CircuitBreakerMaxCalls)
			effectiveMaxCalls = cfg.Homepage.CircuitBreakerMaxCalls
		}
	}

	// Model arguments never widen a server-owned execution limit.

	return effectiveMaxCalls
}

// calculateEffectivePromptTokenBudget starts from the adaptive base prompt
// budget and temporarily raises it further for homepage action chains when
// explicitly allowed in config. The homepage uplift scales relative to the
// higher homepage circuit breaker limit.
func calculateEffectivePromptTokenBudget(cfg *config.Config, tc ToolCall, homepageActiveInChain bool, logger *slog.Logger) int {
	if cfg == nil {
		return 0
	}

	baseBudget := config.CalculateAdaptiveSystemPromptTokenBudget(cfg)
	if baseBudget <= 0 {
		return 0
	}

	if !cfg.Homepage.Enabled || !cfg.Homepage.AllowTemporaryTokenBudgetOverflow {
		return baseBudget
	}

	isHomepage := tc.Action == "homepage" || tc.Action == "homepage_tool" || tc.Tool == "homepage"
	if !isHomepage && !homepageActiveInChain {
		return baseBudget
	}

	baseCalls := cfg.CircuitBreaker.MaxToolCalls
	if baseCalls <= 0 {
		baseCalls = 1
	}

	homepageCalls := cfg.Homepage.CircuitBreakerMaxCalls
	if homepageCalls <= baseCalls {
		return baseBudget
	}

	scaledBudget := int(math.Round(float64(baseBudget) * (float64(homepageCalls) / float64(baseCalls))))
	if scaledBudget <= baseBudget {
		return baseBudget
	}

	contextWindow := cfg.Agent.ContextWindow
	if contextWindow <= 0 {
		contextWindow = 163840
	}
	maxBudget := contextWindow - 8192
	if maxBudget < baseBudget {
		maxBudget = baseBudget
	}
	if scaledBudget > maxBudget {
		scaledBudget = maxBudget
	}

	if logger != nil && scaledBudget > baseBudget {
		logger.Debug("[Prompt Budget] Homepage token budget override applied",
			"base_budget", baseBudget,
			"effective_budget", scaledBudget,
			"base_calls", baseCalls,
			"homepage_calls", homepageCalls)
	}

	return scaledBudget
}

// toolCallScanText extracts the most security-relevant text fields from a ToolCall
// for regex-based injection scanning.
func guardianSubjectCall(tc ToolCall) ToolCall {
	if !strings.EqualFold(strings.TrimSpace(tc.Action), "invoke_tool") {
		return tc
	}
	toolName := stringValueFromMap(tc.Params, "tool_name", "name", "tool")
	if toolName == "" {
		return tc
	}
	args := mapValueFromMap(tc.Params, "arguments", "params", "skill_args")
	if args == nil {
		args = flattenedInvokeArgs(tc.Params)
	}
	inner := toolCallFromInvokeArgs(toolName, args)
	if strings.TrimSpace(inner.Action) == "" {
		inner.Action = toolName
	}
	return inner
}

func toolCallScanText(tc ToolCall) string {
	parts := make([]string, 0, 4)
	if tc.Command != "" {
		parts = append(parts, tc.Command)
	}
	if tc.Code != "" {
		parts = append(parts, tc.Code)
	}
	if tc.Content != "" {
		parts = append(parts, tc.Content)
	}
	if tc.Body != "" {
		parts = append(parts, tc.Body)
	}
	if tc.URL != "" {
		parts = append(parts, tc.URL)
	}
	return strings.Join(parts, "\n")
}

// toolCallParams extracts key parameters from a ToolCall as a flat map for LLM Guardian evaluation.
func toolCallParams(tc ToolCall) map[string]string {
	m := make(map[string]string)
	if tc.Operation != "" {
		m["operation"] = tc.Operation
	}
	if tc.Command != "" {
		m["command"] = tc.Command
	}
	if tc.Code != "" {
		m["code"] = tc.Code
	}
	if path := firstNonEmpty(tc.FilePath, tc.Path); path != "" {
		m["file_path"] = guardianDisplayPath(tc, path)
		if scope := guardianPathScope(tc, path); scope != "" {
			m["path_scope"] = scope
		}
	}
	if dest := firstNonEmpty(tc.Destination, tc.Dest); dest != "" {
		m["destination"] = guardianDisplayPath(tc, dest)
	}
	if len(tc.Items) > 0 {
		m["item_count"] = strconv.Itoa(len(tc.Items))
		m["items_summary"] = guardianItemsSummary(tc)
		if path := firstNonEmpty(batchItemValue(tc.Items[0], "file_path", "path")); path != "" {
			m["first_item_path"] = guardianDisplayPath(tc, path)
		}
		if dest := firstNonEmpty(batchItemValue(tc.Items[0], "destination", "dest")); dest != "" {
			m["first_item_destination"] = guardianDisplayPath(tc, dest)
		}
	}
	if tc.URL != "" {
		m["url"] = tc.URL
	}
	if tc.Hostname != "" {
		m["hostname"] = tc.Hostname
	}
	if tc.Name != "" {
		m["name"] = tc.Name
	}
	switch tc.Action {
	case "send_email":
		addGuardianEmailParams(m, tc)
	case "send_telegram":
		addGuardianTelegramParams(m, tc)
	case "send_whatsapp":
		addGuardianWhatsAppParams(m, tc)
	}
	return m
}

// Bounds, in bytes, of the send_email, send_telegram and send_whatsapp parameters the LLM Guardian sees.
// The values are also part of its cache key, so calls that differ in one of them are judged
// and cached apart; each cut keeps the head and the tail (truncateUTF8HeadTail).
const (
	guardianRecipientBytes = 600
	guardianSubjectBytes   = 200
	guardianBodyBytes      = 300
	// guardianAttachmentBytes bounds each attachment path and guardianAttachmentsBytes the whole
	// list. send_email takes at most guardianMaxAttachments files; every one of them is listed,
	// so a path cannot hide behind innocuous ones, and every one keeps its head and its tail.
	guardianAttachmentBytes  = 56
	guardianAttachmentsBytes = 600
	guardianMaxAttachments   = 10
)

// addGuardianEmailParams adds what decides where a send_email goes and what it carries:
// the recipients, the subject, the head and tail of the body, and the attachment paths. Without
// them every send_email would have the same (empty) parameters and cache key, and a verdict for
// a mail to a friend would be reused for a mail with a secret file to another address. The
// values are read the way the dispatch reads them.
func addGuardianEmailParams(m map[string]string, tc ToolCall) {
	req := decodeEmailSendArgs(tc)
	if req.To != "" {
		m["to"] = truncateUTF8HeadTail(req.To, guardianRecipientBytes)
		if n := guardianRecipientCount(req.To); n > 0 {
			m["recipient_count"] = strconv.Itoa(n)
		}
	}
	if req.Subject != "" {
		m["subject"] = truncateUTF8HeadTail(req.Subject, guardianSubjectBytes)
	}
	if req.Body != "" {
		m["body"] = truncateUTF8HeadTail(req.Body, guardianBodyBytes)
	}
	if n := len(req.Attachments); n > 0 {
		m["attachment_count"] = strconv.Itoa(n)
		m["attachments"] = guardianAttachmentList(tc, req.Attachments)
	}
}

// guardianRecipientCount is the number of non-empty comma-separated entries of a recipient list.
func guardianRecipientCount(to string) int {
	n := 0
	for _, rcpt := range strings.Split(to, ",") {
		if strings.TrimSpace(rcpt) != "" {
			n++
		}
	}
	return n
}

// addGuardianTelegramParams adds the text, the title and the file of a send_telegram. The file
// is also read from the parameters, which toolCallParams' typed fields do not cover.
func addGuardianTelegramParams(m map[string]string, tc ToolCall) {
	req := decodeSendTelegramArgs(tc)
	if req.Title != "" {
		m["title"] = truncateUTF8HeadTail(req.Title, guardianSubjectBytes)
	}
	if req.Message != "" {
		m["message"] = truncateUTF8HeadTail(req.Message, guardianBodyBytes)
	}
	// Only the file the call sends: the generic file_path above also takes tc.Path (a
	// stray path argument), which send_telegram ignores.
	delete(m, "file_path")
	delete(m, "path_scope")
	if req.FilePath != "" {
		m["file_path"] = truncateUTF8HeadTail(guardianDisplayPath(tc, req.FilePath), guardianRecipientBytes)
		if scope := guardianPathScope(tc, req.FilePath); scope != "" {
			m["path_scope"] = scope
		}
	}
}

// addGuardianWhatsAppParams adds the text and the file of a send_whatsapp with the bounds of
// send_telegram. There is no recipient to show: the message always goes to the owner.
func addGuardianWhatsAppParams(m map[string]string, tc ToolCall) {
	req := decodeSendWhatsAppArgs(tc)
	if req.Message != "" {
		m["message"] = truncateUTF8HeadTail(req.Message, guardianBodyBytes)
	}
	// Only the file the call sends, as for send_telegram: a stray path argument is no file.
	delete(m, "file_path")
	delete(m, "path_scope")
	if req.FilePath != "" {
		m["file_path"] = truncateUTF8HeadTail(guardianDisplayPath(tc, req.FilePath), guardianRecipientBytes)
		if scope := guardianPathScope(tc, req.FilePath); scope != "" {
			m["path_scope"] = scope
		}
	}
}

// guardianAttachmentList renders attachment paths for the Guardian: every path up to
// guardianMaxAttachments, each cut to guardianAttachmentBytes, joined and bounded as a whole.
func guardianAttachmentList(tc ToolCall, paths []string) string {
	paths = paths[:min(len(paths), guardianMaxAttachments)]
	parts := make([]string, len(paths))
	for i, p := range paths {
		parts[i] = truncateUTF8HeadTail(guardianDisplayPath(tc, p), guardianAttachmentBytes)
	}
	return truncateUTF8HeadTail(strings.Join(parts, ", "), guardianAttachmentsBytes)
}

func guardianItemsSummary(tc ToolCall) string {
	if len(tc.Items) == 0 {
		return ""
	}

	indexes := guardianBatchSummaryIndexes(len(tc.Items))
	parts := make([]string, 0, len(indexes)+1)
	for _, index := range indexes {
		item := tc.Items[index]
		fields := []string{fmt.Sprintf("index=%d", index)}
		if path := firstNonEmpty(batchItemValue(item, "file_path", "path")); path != "" {
			fields = append(fields, "file_path="+guardianDisplayPath(tc, path))
			if scope := guardianPathScope(tc, path); scope != "" {
				fields = append(fields, "path_scope="+scope)
			}
		}
		if dest := firstNonEmpty(batchItemValue(item, "destination", "dest")); dest != "" {
			fields = append(fields, "destination="+guardianDisplayPath(tc, dest))
			if scope := guardianPathScope(tc, dest); scope != "" {
				fields = append(fields, "destination_scope="+scope)
			}
		}
		parts = append(parts, strings.Join(fields, " "))
	}
	if omitted := len(tc.Items) - len(indexes); omitted > 0 {
		parts = append(parts, fmt.Sprintf("omitted_items=%d", omitted))
	}
	return truncateUTF8HeadTail(strings.Join(parts, "; "), 1200)
}

func guardianBatchSummaryIndexes(count int) []int {
	if count <= 0 {
		return nil
	}
	const maxSummaryItems = 6
	if count <= maxSummaryItems {
		indexes := make([]int, count)
		for i := range indexes {
			indexes[i] = i
		}
		return indexes
	}

	headCount := maxSummaryItems / 2
	tailCount := maxSummaryItems - headCount
	indexes := make([]int, 0, maxSummaryItems)
	for i := 0; i < headCount; i++ {
		indexes = append(indexes, i)
	}
	for i := count - tailCount; i < count; i++ {
		indexes = append(indexes, i)
	}
	return indexes
}

func firstNonEmpty(values ...string) string {
	for _, value := range values {
		if strings.TrimSpace(value) != "" {
			return value
		}
	}
	return ""
}

func batchItemValue(item map[string]interface{}, keys ...string) string {
	for _, key := range keys {
		if value, ok := item[key]; ok {
			if s, ok := value.(string); ok && strings.TrimSpace(s) != "" {
				return s
			}
		}
	}
	return ""
}

func guardianPathScope(tc ToolCall, path string) string {
	if path == "" {
		return ""
	}
	if tc.Action == "filesystem" || tc.Action == "filesystem_op" || tc.Action == "file_reader_advanced" || tc.Action == "smart_file_read" || tc.Action == "workspace_search" || tc.Action == "file_search" || tc.Action == "file_editor" {
		clean := filepath.ToSlash(filepath.Clean(path))
		if strings.HasPrefix(clean, "../") && !strings.HasPrefix(clean, "../../") {
			return "project_root_relative"
		}
	}
	return ""
}

func guardianDisplayPath(tc ToolCall, path string) string {
	if guardianPathScope(tc, path) != "project_root_relative" {
		return path
	}
	clean := filepath.ToSlash(filepath.Clean(path))
	clean = strings.TrimPrefix(clean, "../")
	return "project_root/" + clean
}
