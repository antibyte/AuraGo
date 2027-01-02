package agent

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode"

	"aurago/internal/budget"
	"aurago/internal/config"
	"aurago/internal/kgquality"
	"aurago/internal/llm"
	"aurago/internal/memory"
	"aurago/internal/prompts"

	"github.com/sashabaranov/go-openai"
)

const activityDigestPrompt = `You create compact structured activity digests for an AI agent timeline.

Summarize the handled turn into durable recent-memory fields.
Focus on:
- what the user wanted
- what the agent did
- what happened or was achieved
- important facts/decisions from this turn
- pending follow-ups that still matter
- keep intermediate failures separate from the last verified outcome for each target. Only unresolved work is pending.

Rules:
- Be concise and concrete.
- Prefer durable wording over chat filler.
- Keep each array item short.
- If there are no pending items, return an empty array.
- importance: 1=minor, 2=normal, 3=important, 4=critical
- entities can contain short identifiers like tools, project names, services, hosts, or files if clearly relevant.

Return ONLY valid JSON in this exact shape:
{"intent":"","user_goal":"","actions_taken":["string"],"outcomes":["string"],"important_points":["string"],"pending_items":["string"],"importance":2,"entities":["string"]}

User request:
%s

Assistant reply:
%s

Tools used:
%s

Tool summaries:
%s`

func (s *agentLoopState) trackActivityTool(tc ToolCall, rejected bool) {
	schemas := s.req.Tools
	if s.nativeSchemaSnapshot != nil {
		schemas = s.nativeSchemaSnapshot.full
	}
	name, operation := catalogToolIdentity(schemas, tc)
	if !providerNativeToolNamePattern.MatchString(name) {
		name = "tool"
	}
	if providerNativeToolNamePattern.MatchString(operation) {
		name += "." + operation
	}
	summary := compactActivityToolResult(name, tc.DispatchStatus)
	if rejected {
		summary = name + ": error (rejected)"
	} else if tc.Action != "" && !slices.Contains(s.turnToolNames, tc.Action) {
		s.turnToolNames = append(s.turnToolNames, tc.Action)
	}
	s.turnToolSummaries = append(s.turnToolSummaries, summary)
}

func compactActivityToolResult(action string, status ToolResultStatus) string {
	switch {
	case status == ToolResultSuccess:
		return action + ": completed"
	case status.IsError():
		return action + ": error (" + string(status) + ")"
	case status == ToolResultDeferred:
		return action + ": deferred"
	default:
		return action + ": unclassified"
	}
}

// The per-run list survives both history trimming and prompt-cache reuse.
func currentAttemptContext(summaries []string) string {
	errors := DeriveRunOutcomeFromSummaries(summaries).RecoveryLoopHits
	if errors == 0 {
		return ""
	}
	var b strings.Builder
	fmt.Fprintf(&b, "\n\n# CURRENT ATTEMPTS\nThis request had %d problems across %d attempts. Describe each in your own words, even after success. Verify recovery only for the same target. Distinguish rejections from execution. AuraGo adds the ⚙ trace automatically, omit it here.\n", errors, len(summaries))
	lines := activitySteps(summaries, 10)
	for i, line := range lines {
		if b.Len()+len(line) > 1024 && i < len(lines)-1 {
			continue
		}
		b.WriteString(line)
		b.WriteByte('\n')
	}
	return b.String()
}

// Models can echo an earlier footer, including the old numbered format.
var echoedAttemptReport = regexp.MustCompile(`(?:[\r\n]+⚙(?: (?:→ |… )?[0-9]*[✓✗⊘⏹⚠?] \x60[A-Za-z0-9_.:-]+\x60)+[ \t]*)+\s*\z`)

func (s *agentLoopState) reportsToolAttempts() bool {
	cfg := s.runCfg
	return (cfg.MessageSource == "web_chat" || cfg.MessageSource == "mcp-vscode-bridge") &&
		cfg.PreparedPrompt == nil && !cfg.StableSystemPrompt && !cfg.IsMission && !cfg.IsCoAgent &&
		s.req.ResponseFormat == nil
}

// Only delay the first answer to a direct check naming an available tool.
var checkRequest = regexp.MustCompile(`(?i)^\s*(?:\[[^\]\r\n]{1,80}\]\s*)?(?:bitte\s+|please\s+)?(?:pr[üu]fe?|lies|f[üu]hre|nutze|teste|check|read|run|execute|use|test)\b`)
var checkToolName = regexp.MustCompile(`\b[a-zA-Z][a-zA-Z0-9_-]*\b`)

func (s *agentLoopState) requestedCheck(tools []openai.Tool) string {
	if !s.reportsToolAttempts() || s.toolCallCount != 0 || len(s.turnToolSummaries) != 0 || len(tools) == 0 ||
		!checkRequest.MatchString(s.lastUserMsg) || memory.HasToolDiagnostic(s.lastUserMsg) ||
		excludesTools(normalizeAdaptiveIntentText(s.lastUserMsg)) {
		return ""
	}
	for _, name := range checkToolName.FindAllString(s.lastUserMsg, 128) {
		if toolSchemaExists(name, tools) {
			return name
		}
	}
	return ""
}

func unverifiedDiagnostic(tool, content string, resp openai.ChatCompletionResponse) bool {
	return tool != "" && len(resp.Choices) == 1 && len(resp.Choices[0].Message.ToolCalls) == 0 &&
		memory.HasToolDiagnostic(content) && slices.Contains(checkToolName.FindAllString(content, 128), tool) && !json.Valid([]byte(content)) &&
		!strings.HasPrefix(strings.TrimSpace(content), "```")
}

// A model can omit a failed attempt even when given the complete transcript.
func (s *agentLoopState) withAttemptReport(content string) string {
	if !s.reportsToolAttempts() || content == "[Empty Response]" || strings.HasPrefix(strings.TrimSpace(content), "```") {
		return content
	}
	if strings.Contains(content, "\n⚙") {
		content = echoedAttemptReport.ReplaceAllString(content, "")
	}
	n := len(s.turnToolSummaries)
	if n < 2 || !DeriveRunOutcomeFromSummaries(s.turnToolSummaries[:n-1]).AnyToolError || json.Valid([]byte(content)) {
		return content
	}
	var report strings.Builder
	report.WriteString("\n\n⚙")
	separator := " "
	for i, summary := range s.turnToolSummaries {
		name, status, _ := strings.Cut(summary, ": ")
		mark := "✗"
		switch status {
		case "completed":
			mark = "✓"
		case "error (denied)", "error (rejected)":
			mark = "⊘"
		case "error (cancelled)":
			mark = "⏹"
		case "error (needs_setup)":
			mark = "⚠"
		case "deferred", "unclassified":
			mark = "?"
		}
		if n > 10 && i < n-1 && !strings.HasPrefix(status, "error") {
			separator = " … "
			continue
		}
		fmt.Fprintf(&report, "%s%s `%s`", separator, mark, name)
		separator = " → "
	}
	return content + report.String()
}

func captureActivityTurn(cfg *config.Config, logger *slog.Logger, shortTermMem *memory.SQLiteMemory, kg *memory.KnowledgeGraph, sessionID, channel, userRequest, assistantReply string, toolNames, toolSummaries []string, isAutonomous, userRelevant bool) {
	captureActivityTurnContext(context.Background(), cfg, logger, shortTermMem, kg, sessionID, channel, userRequest, assistantReply, toolNames, toolSummaries, isAutonomous, userRelevant)
}

func captureActivityTurnContext(ctx context.Context, cfg *config.Config, logger *slog.Logger, shortTermMem *memory.SQLiteMemory, kg *memory.KnowledgeGraph, sessionID, channel, userRequest, assistantReply string, toolNames, toolSummaries []string, isAutonomous, userRelevant bool) {
	if !runtimeMemoryWriteAllowed(cfg, "graph", sessionID) {
		kg = nil
	}
	if shortTermMem == nil {
		return
	}
	userRequest = strings.TrimSpace(userRequest)
	assistantReply = strings.TrimSpace(assistantReply)
	if userRequest == "" && assistantReply == "" && len(toolNames) == 0 {
		return
	}

	digest := buildActivityDigest(userRequest, assistantReply, toolNames, toolSummaries)
	source := "runtime_fallback"
	settings := resolveMemoryAnalysisSettings(cfg, shortTermMem)
	if settings.Enabled && settings.RealTime {
		ctx, cancel := context.WithTimeout(ctx, 20*time.Second)
		defer cancel()
		if llmDigest, err := buildActivityDigestWithConfiguredClient(ctx, cfg, userRequest, assistantReply, toolNames, toolSummaries); err == nil {
			digest = llmDigest
			source = "runtime_llm"
		} else if logger != nil {
			logger.Debug("[Activity] Falling back to heuristic digest", "error", err)
		}
	} else {
		source = "runtime"
	}
	persistActivityTurn(shortTermMem, kg, logger, sessionID, channel, userRequest, toolNames, isAutonomous, userRelevant, digest, source)
}

func captureActivityTurnWithDigest(shortTermMem *memory.SQLiteMemory, kg *memory.KnowledgeGraph, sessionID, channel, userRequest string, toolNames []string, isAutonomous, userRelevant bool, digest memory.ActivityDigest, source string) {
	persistActivityTurn(shortTermMem, kg, nil, sessionID, channel, userRequest, toolNames, isAutonomous, userRelevant, digest, source)
}

func persistActivityTurn(shortTermMem *memory.SQLiteMemory, kg *memory.KnowledgeGraph, logger *slog.Logger, sessionID, channel, userRequest string, toolNames []string, isAutonomous, userRelevant bool, digest memory.ActivityDigest, source string) {
	if shortTermMem == nil {
		return
	}
	err := shortTermMem.WithSessionWrite(context.Background(), sessionID, func() error {
		persistActivityTurnWritable(shortTermMem, kg, logger, sessionID, channel, userRequest, toolNames, isAutonomous, userRelevant, digest, source)
		return nil
	})
	if err != nil && logger != nil {
		logger.Debug("[Activity] Source session unavailable")
	}
}

func persistActivityTurnWritable(shortTermMem *memory.SQLiteMemory, kg *memory.KnowledgeGraph, logger *slog.Logger, sessionID, channel, userRequest string, toolNames []string, isAutonomous, userRelevant bool, digest memory.ActivityDigest, source string) {
	if shortTermMem == nil {
		return
	}
	userRequest = redactAutomaticUserText(userRequest)
	digest = redactActivityDigest(digest)
	today := time.Now().Format("2006-01-02")
	linkedJournalIDs := make([]int64, 0, 6)
	if entries, err := shortTermMem.GetJournalEntries(today, today, nil, 10); err == nil {
		for _, entry := range entries {
			if entry.SessionID == sessionID {
				linkedJournalIDs = append(linkedJournalIDs, entry.ID)
			}
		}
	}
	turnID, err := shortTermMem.InsertActivityTurn(memory.ActivityTurn{
		Timestamp:        time.Now().UTC().Format(time.RFC3339),
		Date:             today,
		SessionID:        sessionID,
		Channel:          channel,
		IsAutonomous:     isAutonomous,
		UserRelevant:     userRelevant,
		Status:           "completed",
		Importance:       digest.Importance,
		Intent:           digest.Intent,
		UserRequest:      userRequest,
		UserGoal:         digest.UserGoal,
		ActionsTaken:     digest.ActionsTaken,
		Outcomes:         digest.Outcomes,
		ImportantPoints:  digest.ImportantPoints,
		PendingItems:     digest.PendingItems,
		ToolNames:        toolNames,
		LinkedJournalIDs: linkedJournalIDs,
		LinkedMemoryIDs:  digest.Entities,
		Source:           source,
	})
	if err == nil && kg != nil {
		syncActivityTurnToKnowledgeGraph(kg, turnID, today, sessionID, channel, digest, source, logger)
	}
}

func syncActivityTurnToKnowledgeGraph(kg *memory.KnowledgeGraph, turnID int64, date, sessionID, channel string, digest memory.ActivityDigest, source string, logger *slog.Logger) {
	if kg == nil || turnID <= 0 {
		return
	}

	entities := digest.Entities
	if len(entities) < 1 {
		return
	}

	cleanEntities := make([]string, 0, len(entities))
	for _, raw := range entities {
		label := strings.TrimSpace(raw)
		if kgquality.IsGenericEntity(label) {
			continue
		}
		entityID := normalizeActivityEntityID(label)
		if entityID == "" || kgquality.IsGenericEntity(entityID) {
			continue
		}
		entityID = "activity_entity:" + entityID
		if err := kg.AddNodeDeferred(entityID, label, map[string]string{
			"type":       "activity_entity",
			"source":     "activity_turn",
			"session_id": sessionID,
			"last_seen":  date,
		}); err != nil {
			if logger != nil {
				logger.Warn("[Activity] Failed to sync entity to knowledge graph",
					"turn_id", turnID,
					"entity_id", entityID,
					"label", label,
					"channel", channel,
					"source", source,
					"error", err)
			}
			continue
		}
		cleanEntities = append(cleanEntities, entityID)
	}

	for i := 0; i < len(cleanEntities); i++ {
		for j := i + 1; j < len(cleanEntities); j++ {
			a, b := cleanEntities[i], cleanEntities[j]
			if a > b {
				a, b = b, a
			}
			if err := kg.IncrementCoOccurrence(a, b, date); err != nil && logger != nil {
				logger.Warn("[Activity] Failed to update KG co-occurrence",
					"turn_id", turnID,
					"entity_a", a,
					"entity_b", b,
					"date", date,
					"error", err)
			}
		}
	}
}

func normalizeActivityEntityID(label string) string {
	label = strings.TrimSpace(strings.ToLower(label))
	if label == "" {
		return ""
	}

	var b strings.Builder
	lastUnderscore := false
	for _, r := range label {
		switch {
		case unicode.IsLetter(r) || unicode.IsDigit(r):
			b.WriteRune(r)
			lastUnderscore = false
		case unicode.IsSpace(r) || r == '-' || r == '_' || r == '.':
			if b.Len() > 0 && !lastUnderscore {
				b.WriteByte('_')
				lastUnderscore = true
			}
		}
	}
	return strings.Trim(b.String(), "_")
}

func buildActivityDigestWithConfiguredClient(ctx context.Context, cfg *config.Config, userRequest, assistantReply string, toolNames, toolSummaries []string) (memory.ActivityDigest, error) {
	settings := resolveMemoryAnalysisSettings(cfg, nil)
	if !settings.Enabled || !settings.RealTime {
		return memory.ActivityDigest{}, fmt.Errorf("memory analysis disabled")
	}
	llmCfg := resolveMemoryAnalysisLLMConfig(cfg)
	if llmCfg.model == "" {
		return memory.ActivityDigest{}, fmt.Errorf("memory analysis model is empty")
	}
	client := llm.NewClientFromProviderWithConfig(cfg, llmCfg.providerType, llmCfg.baseURL, llmCfg.apiKey, llmCfg.accountID, llmCfg.gatewayID)
	model := llmCfg.model
	if model == "" {
		return memory.ActivityDigest{}, fmt.Errorf("memory analysis model is empty")
	}
	return buildActivityDigestWithLLM(ctx, llm.WrapOpenAIClient(client), model, userRequest, assistantReply, toolNames, toolSummaries, llm.ModelRoute{ProviderType: llmCfg.providerType, BaseURL: llmCfg.baseURL, Model: model})
}

func buildActivityDigestWithLLM(ctx context.Context, client llm.ChatClient, model, userRequest, assistantReply string, toolNames, toolSummaries []string, routes ...llm.ModelRoute) (memory.ActivityDigest, error) {
	if client == nil {
		return memory.ActivityDigest{}, fmt.Errorf("nil activity digest client")
	}
	prompt := fmt.Sprintf(
		activityDigestPrompt,
		isolateAgentPromptExternalData(truncateActivityDigestInput(userRequest, 1600)),
		isolateAgentPromptExternalData(truncateActivityDigestInput(assistantReply, 1800)),
		isolateAgentPromptExternalData(strings.Join(uniqueActivityStrings(toolNames, 12), ", ")),
		isolateAgentPromptExternalData(strings.Join(activitySteps(toolSummaries, 12), "\n")),
	)
	route := llm.ModelRoute{Model: model}
	if len(routes) > 0 {
		route = routes[0]
	}
	resp, err := budget.CompleteChat(ctx, client, openai.ChatCompletionRequest{
		Model: model,
		Messages: []openai.ChatCompletionMessage{
			{Role: openai.ChatMessageRoleUser, Content: prompt},
		},
		Temperature: 0.1,
		MaxTokens:   700,
	}, route, "memory_analysis", 700, prompts.CountTokensForModelContext)
	if err != nil {
		return memory.ActivityDigest{}, fmt.Errorf("activity digest llm call: %w", err)
	}
	if len(resp.Choices) == 0 || strings.TrimSpace(resp.Choices[0].Message.Content) == "" {
		return memory.ActivityDigest{}, fmt.Errorf("empty activity digest response")
	}
	return parseActivityDigestResponse(resp.Choices[0].Message.Content)
}

func parseActivityDigestResponse(raw string) (memory.ActivityDigest, error) {
	raw = trimJSONResponse(raw)
	var digest memory.ActivityDigest
	if err := json.Unmarshal([]byte(raw), &digest); err != nil {
		return memory.ActivityDigest{}, fmt.Errorf("parse activity digest: %w", err)
	}
	return normalizeActivityDigest(digest), nil
}

func normalizeActivityDigest(digest memory.ActivityDigest) memory.ActivityDigest {
	if digest.Importance < 1 || digest.Importance > 4 {
		digest.Importance = 2
	}
	digest.Intent = truncateActivityDigestInput(digest.Intent, 220)
	if strings.TrimSpace(digest.UserGoal) == "" {
		digest.UserGoal = digest.Intent
	}
	digest.UserGoal = truncateActivityDigestInput(digest.UserGoal, 220)
	digest.ActionsTaken = uniqueActivityStrings(digest.ActionsTaken, 6)
	digest.Outcomes = uniqueActivityStrings(digest.Outcomes, 5)
	digest.ImportantPoints = uniqueActivityStrings(digest.ImportantPoints, 5)
	digest.PendingItems = uniqueActivityStrings(digest.PendingItems, 5)
	digest.Entities = filterActivityDigestEntities(uniqueActivityStrings(digest.Entities, 8))
	return digest
}

func filterActivityDigestEntities(entities []string) []string {
	filtered := make([]string, 0, len(entities))
	for _, entity := range entities {
		if kgquality.IsGenericEntity(entity) || kgquality.IsGenericEntity(normalizeActivityEntityID(entity)) {
			continue
		}
		filtered = append(filtered, entity)
	}
	return filtered
}

// Reserve the last observation and keep errors ahead of routine successes.
func activitySteps(steps []string, limit int) []string {
	out := make([]string, 0, min(len(steps), limit))
	for i, step := range steps {
		room := limit - len(out)
		if len(steps)-i > room && (room <= 1 || !strings.Contains(step, ": error")) {
			continue
		}
		out = append(out, fmt.Sprintf("%d. %s", i+1, step))
	}
	return out
}

func buildActivityDigest(userRequest, assistantReply string, toolNames, toolSummaries []string) memory.ActivityDigest {
	intent := userRequest
	if intent == "" {
		intent = "Autonomous follow-up"
	}
	intent = truncateUTF8HeadTail(intent, 200)
	actions := make([]string, 0, len(toolSummaries)+1)
	if len(toolSummaries) > 0 {
		actions = append(actions, activitySteps(toolSummaries, 6)...)
	} else if len(toolNames) > 0 {
		actions = append(actions, strings.Join(toolNames, ", "))
	} else {
		actions = append(actions, "Responded directly in chat")
	}

	outcomes := make([]string, 0, 4)
	if assistantReply != "" {
		reply := strings.Join(strings.Fields(assistantReply), " ")
		outcomes = append(outcomes, truncateUTF8HeadTail(reply, 240))
	}
	if len(toolSummaries) > 0 {
		outcomes = append(outcomes, activitySteps(toolSummaries, 4)...)
	}

	important := make([]string, 0, 6)
	if userRequest != "" {
		important = append(important, "User request: "+intent)
	}
	if len(toolNames) > 0 {
		important = append(important, "Tools used: "+strings.Join(toolNames, ", "))
	}

	importance := 1
	if len(toolNames) >= 3 {
		importance = 3
	} else if len(toolNames) > 0 || len(strings.Fields(assistantReply)) > 40 {
		importance = 2
	}
	replyLower := strings.ToLower(assistantReply)
	if strings.Contains(replyLower, "todo") || strings.Contains(replyLower, "next") || strings.Contains(replyLower, "offen") {
		importance = 3
	}

	return memory.ActivityDigest{
		Intent:          intent,
		UserGoal:        intent,
		ActionsTaken:    uniqueActivityStrings(actions, 6),
		Outcomes:        uniqueActivityStrings(outcomes, 5),
		ImportantPoints: uniqueActivityStrings(important, 5),
		PendingItems:    []string{},
		Importance:      importance,
		Entities:        []string{}, // Tool names are not valid KG entities
	}
}

func uniqueActivityStrings(items []string, limit int) []string {
	seen := map[string]struct{}{}
	out := make([]string, 0, len(items))
	for _, item := range items {
		item = strings.TrimSpace(item)
		if item == "" {
			continue
		}
		if _, ok := seen[item]; ok {
			continue
		}
		seen[item] = struct{}{}
		out = append(out, item)
		if limit > 0 && len(out) >= limit {
			break
		}
	}
	return out
}

func truncateActivityDigestInput(text string, maxLen int) string {
	text = strings.Join(strings.Fields(strings.TrimSpace(text)), " ")
	if maxLen <= 0 || len(text) <= maxLen {
		return text
	}
	return strings.TrimSpace(prompts.TruncateWithEllipsis(text, maxLen))
}
