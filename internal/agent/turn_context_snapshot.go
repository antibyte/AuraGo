package agent

import (
	"fmt"
	"log/slog"
	"strings"
	"time"

	"aurago/internal/config"
	"aurago/internal/memory"
	"aurago/internal/prompts"

	openai "github.com/sashabaranov/go-openai"
)

type turnContextSnapshot struct {
	UserIntent string

	MemoryReady             bool
	MemoryDirty             bool
	RetrievedMemories       string
	PredictedMemories       string
	KnowledgeContext        string
	AvailableMemoryIndex    string
	AvailableKnowledgeIndex string
	RecentActivityOverview  string
	MemoryCandidates        map[string]string
	PendingActions          []memory.EpisodicMemory

	NotesReady        bool
	NotesDirty        bool
	HighPriorityNotes string

	PlanReady         bool
	PlanDirty         bool
	SessionPlanPrompt string

	PlannerReady      bool
	PlannerDirty      bool
	PlannerContext    string
	DailyTodoReminder string

	// MemoryAdditiveOnly reports that every memory write since the snapshot only
	// added facts, which the tool results already show. With
	// HoldAdditiveMemory, set for relocated runs, the snapshot then stays.
	MemoryAdditiveOnly bool
	HoldAdditiveMemory bool

	held turnHeld
}

// turnHeld keeps values that only shape tone or advice. A relocated run computes
// them once per user turn, so that its turn block stays the same between loop
// requests. Operative data is never held. With hold false every method returns
// the fresh value and keeps nothing.
type turnHeld struct {
	tier          string
	budgetHint    *string
	persona       *turnPersona
	profile       *string
	rulesText     string
	rules         []memory.LearnedRule
	ruleErrors    int
	errorPatterns string
	errorCount    int
}

func (s *turnContextSnapshot) holdTier(hold bool, decide func() string) string {
	if hold && s.held.tier != "" {
		return s.held.tier
	}
	tier := decide()
	if hold {
		s.held.tier = tier
	}
	return tier
}

func (s *turnContextSnapshot) holdBudgetHint(hold bool, read func() string) string {
	if hold && s.held.budgetHint != nil {
		return *s.held.budgetHint
	}
	hint := read()
	if hold {
		s.held.budgetHint = &hint
	}
	return hint
}

func (s *turnContextSnapshot) holdPersona(hold bool, load func() turnPersona) turnPersona {
	if hold && s.held.persona != nil {
		return *s.held.persona
	}
	persona := load()
	if hold {
		s.held.persona = &persona
	}
	return persona
}

func (s *turnContextSnapshot) holdProfile(hold bool, load func() string) string {
	if hold && s.held.profile != nil {
		return *s.held.profile
	}
	profile := load()
	if hold {
		s.held.profile = &profile
	}
	return profile
}

// holdLearnedRules refreshes an empty set and after a change of the error count.
func (s *turnContextSnapshot) holdLearnedRules(hold bool, errorCount int, load func() (string, []memory.LearnedRule)) (string, []memory.LearnedRule) {
	if hold && s.held.rulesText != "" && s.held.ruleErrors == errorCount {
		return s.held.rulesText, append([]memory.LearnedRule(nil), s.held.rules...)
	}
	text, rules := load()
	if hold {
		s.held.rulesText, s.held.rules, s.held.ruleErrors = text, append([]memory.LearnedRule(nil), rules...), errorCount
	}
	return text, rules
}

// holdErrorPatterns keeps the listing, whose ages change every minute, until the
// error count changes or dropErrorPatterns ends the error state.
func (s *turnContextSnapshot) holdErrorPatterns(hold bool, errorCount int, load func() string) string {
	if hold && s.held.errorPatterns != "" && s.held.errorCount == errorCount {
		return s.held.errorPatterns
	}
	text := load()
	if hold {
		s.held.errorPatterns, s.held.errorCount = text, errorCount
	}
	return text
}

func (s *turnContextSnapshot) dropErrorPatterns() { s.held.errorPatterns = "" }

// turnPersona holds the persona values of the prompt.
type turnPersona struct {
	line               string
	characterNotes     string
	narrativeVisible   bool
	emotion            string
	innerVoice         string
	innerVoiceCategory string
}

func loadTurnPersona(cfg *config.Config, stm *memory.SQLiteMemory, synthesizer *memory.EmotionSynthesizer, meta memory.PersonalityMeta, policy emotionBehaviorPolicy, sessionID string, isMission, isCoAgent bool) turnPersona {
	persona := turnPersona{
		line:             mergeEmotionBehaviorPrompt(stm.GetPersonalityLineWithMeta(cfg.Personality.EngineV2, meta), policy),
		characterNotes:   stm.FormatCharacterNotesForPrompt(memory.MaxCharacterNotesInPrompt),
		narrativeVisible: stm.NarrativeVisible(),
		emotion:          latestEmotionDescription(stm, synthesizer),
	}
	if shouldInjectInnerVoiceIntoPrompt(cfg, 0, isMission, isCoAgent) {
		persona.innerVoice, persona.innerVoiceCategory = getInnerVoiceForPrompt(sessionID, cfg.Personality.InnerVoice.DecayTurns, cfg.Personality.InnerVoice.DecayMaxAgeSecs)
	}
	return persona
}

// apply writes the persona into flags. The inner voice and its stance hint are
// added only while voiceOpen; the flags outlive the iteration, so they are
// cleared otherwise.
func (p turnPersona) apply(flags *prompts.ContextFlags, voiceOpen bool, sessionID string, logger *slog.Logger) {
	flags.PersonalityLine = p.line
	flags.CharacterNotes = p.characterNotes
	flags.NarrativeVisible = p.narrativeVisible
	if p.emotion != "" {
		flags.EmotionDescription = p.emotion
	}
	flags.InnerVoice = ""
	if !voiceOpen || p.innerVoice == "" {
		return
	}
	flags.InnerVoice = p.innerVoice
	// The category selects a fixed Go-written hint for the trusted persona line;
	// the free-text thought stays untrusted.
	hint := innerVoiceStanceHint(p.innerVoiceCategory)
	flags.PersonalityLine = mergeAdditionalPrompt(flags.PersonalityLine, hint)
	logger.Info("[InnerVoice] Injecting inner voice into system prompt",
		"session_id", sessionID,
		"category", p.innerVoiceCategory,
		"stance_hint", hint != "",
		"content_len", len(p.innerVoice))
}

// decideTurnPromptTier picks the prompt tier from the conversation signals.
func decideTurnPromptTier(flags prompts.ContextFlags, isMission bool, policy ToolingPolicy, scope AgentTelemetryScope, logger *slog.Logger) string {
	tier := prompts.DetermineTierAdaptive(&flags)
	if isMission {
		return "minimal"
	}
	flags.Tier = tier
	adjusted := applyTelemetryAwarePromptTier(policy, flags, tier)
	if adjusted != tier {
		RecordToolPolicyEventForScope(scope, "prompt_tier_compact")
		logger.Info("[ToolingPolicy] Telemetry-aware prompt tier adjustment",
			"provider", scope.ProviderType,
			"model", scope.Model,
			"from", tier,
			"to", adjusted,
			"message_count", flags.MessageCount,
			"failure_rate", policy.TelemetrySnapshot.FailureRate)
	}
	return adjusted
}

// recentErrorPatternContext lists known tool errors as hypotheses to re-test.
// Unresolved entries older than a day are left out.
func recentErrorPatternContext(stm *memory.SQLiteMemory, now time.Time) string {
	patterns, err := stm.GetRecentErrors(3)
	if err != nil {
		return ""
	}
	var out strings.Builder
	for _, pattern := range patterns {
		if pattern.Resolution == "" {
			if seen, parseErr := time.Parse(time.RFC3339, pattern.LastSeen); parseErr == nil && now.Sub(seen) > 24*time.Hour {
				continue
			}
		}
		if out.Len() == 0 {
			out.WriteString("Previously observed tool errors. Treat each as a hypothesis to re-test under current conditions, not as a constraint. They may already be fixed.\n")
		}
		fmt.Fprintf(&out, "- [advisory, verify] Tool: %s | Error: %s | seen %dx", pattern.ToolName, pattern.ErrorMessage, pattern.OccurrenceCount)
		if age := formatErrorAge(pattern.LastSeen, now); age != "" {
			fmt.Fprintf(&out, " | last %s", age)
		}
		if pattern.Resolution != "" {
			fmt.Fprintf(&out, " | Resolution: %s", pattern.Resolution)
		}
		out.WriteString("\n")
	}
	return out.String()
}

func (s *turnContextSnapshot) restoreMemory(flags *prompts.ContextFlags) (map[string]string, []memory.EpisodicMemory, bool) {
	if s == nil || flags == nil || !s.MemoryReady || s.MemoryDirty && !(s.HoldAdditiveMemory && s.MemoryAdditiveOnly) {
		return nil, nil, false
	}
	flags.RetrievedMemories = s.RetrievedMemories
	flags.PredictedMemories = s.PredictedMemories
	flags.KnowledgeContext = s.KnowledgeContext
	flags.AvailableMemoryContextIndex = s.AvailableMemoryIndex
	flags.AvailableKnowledgeContextIndex = s.AvailableKnowledgeIndex
	flags.RecentActivityOverview = s.RecentActivityOverview
	return cloneStringMap(s.MemoryCandidates), append([]memory.EpisodicMemory(nil), s.PendingActions...), true
}

func (s *turnContextSnapshot) captureMemory(flags *prompts.ContextFlags, candidates map[string]string, pending []memory.EpisodicMemory) {
	if s == nil || flags == nil {
		return
	}
	s.RetrievedMemories = flags.RetrievedMemories
	s.PredictedMemories = flags.PredictedMemories
	s.KnowledgeContext = flags.KnowledgeContext
	s.AvailableMemoryIndex = flags.AvailableMemoryContextIndex
	s.AvailableKnowledgeIndex = flags.AvailableKnowledgeContextIndex
	s.RecentActivityOverview = flags.RecentActivityOverview
	s.MemoryCandidates = cloneStringMap(candidates)
	s.PendingActions = append([]memory.EpisodicMemory(nil), pending...)
	s.MemoryReady = true
	s.MemoryDirty = false
	s.MemoryAdditiveOnly = false
}

func (s *turnContextSnapshot) restorePlanner() (string, string, bool) {
	if s == nil || !s.PlannerReady || s.PlannerDirty {
		return "", "", false
	}
	return s.PlannerContext, s.DailyTodoReminder, true
}

func (s *turnContextSnapshot) capturePlanner(contextText, reminder string) {
	if s == nil {
		return
	}
	s.PlannerContext = contextText
	s.DailyTodoReminder = reminder
	s.PlannerReady = true
	s.PlannerDirty = false
}

func cloneStringMap(input map[string]string) map[string]string {
	if len(input) == 0 {
		return make(map[string]string)
	}
	out := make(map[string]string, len(input))
	for key, value := range input {
		out[key] = value
	}
	return out
}

func skipToolsForGuideSnapshot(tools []openai.Tool, adaptiveFiltered []string) []string {
	out := make([]string, 0, len(tools)+len(adaptiveFiltered))
	for _, tool := range tools {
		if tool.Function != nil {
			out = append(out, tool.Function.Name)
		}
	}
	return append(out, adaptiveFiltered...)
}

func mergeTurnGuideSnapshot(priority, cached []string, limit int) []string {
	if limit <= 0 {
		limit = 5
	}
	merged := make([]string, 0, min(limit, len(priority)+len(cached)))
	seen := make(map[string]struct{}, len(priority)+len(cached))
	for _, source := range [][]string{priority, cached} {
		for _, guide := range source {
			guide = strings.TrimSpace(guide)
			if guide == "" {
				continue
			}
			if _, exists := seen[guide]; exists {
				continue
			}
			seen[guide] = struct{}{}
			merged = append(merged, guide)
			if len(merged) >= limit {
				return merged
			}
		}
	}
	return merged
}

func invalidateTurnSnapshotAfterTool(s *agentLoopState, call ToolCall, failed bool) {
	if s == nil || s.turnSnapshot == nil || failed {
		return
	}
	if strings.TrimSpace(string(call.Todo)) != "" {
		s.turnSnapshot.PlanDirty = true
	}
	categories := turnSnapshotMutationCategories(call)
	if categories&snapshotMemory != 0 {
		s.turnSnapshot.MemoryAdditiveOnly = isAdditiveMemoryWrite(call) && (!s.turnSnapshot.MemoryDirty || s.turnSnapshot.MemoryAdditiveOnly)
		s.turnSnapshot.MemoryDirty = true
	}
	if categories&snapshotNotes != 0 {
		s.turnSnapshot.NotesDirty = true
	}
	if categories&snapshotSessionPlan != 0 {
		s.turnSnapshot.PlanDirty = true
	}
	if categories&snapshotPlanner != 0 {
		s.turnSnapshot.PlannerDirty = true
	}
}

// isAdditiveMemoryWrite reports a write that cannot make a retrieved fact wrong.
func isAdditiveMemoryWrite(call ToolCall) bool {
	call = toolCallForExecutionTracking(call)
	return strings.EqualFold(strings.TrimSpace(call.Action), "remember") ||
		oneOf(toolCallSnapshotOperation(call), "add", "create", "store", "save", "append", "add_node", "add_edge")
}

func toolCallMutatesState(call ToolCall) bool {
	return turnSnapshotMutationCategories(call) != 0
}

type turnSnapshotCategory uint8

const (
	snapshotMemory turnSnapshotCategory = 1 << iota
	snapshotNotes
	snapshotSessionPlan
	snapshotPlanner
)

func turnSnapshotMutationCategories(call ToolCall) turnSnapshotCategory {
	call = toolCallForExecutionTracking(call)
	action := strings.ToLower(strings.TrimSpace(call.Action))
	operation := toolCallSnapshotOperation(call)
	switch action {
	case "correct_memory":
		if operation == "apply" {
			return snapshotMemory
		}
		return 0
	case "remember":
		category := strings.ToLower(strings.TrimSpace(call.Category))
		if category == "" && call.Params != nil {
			if raw, ok := call.Params["category"].(string); ok {
				category = strings.ToLower(strings.TrimSpace(raw))
			}
		}
		switch category {
		case "task":
			return snapshotNotes
		case "":
			return snapshotMemory | snapshotNotes
		default:
			return snapshotMemory
		}
	case "manage_memory", "core_memory":
		if oneOf(operation, "", "read", "query", "search", "list", "get", "status", "view_profile") {
			return 0
		}
		return snapshotMemory
	case "manage_knowledge", "knowledge_graph":
		if oneOf(operation, "", "query", "search", "get", "get_node", "get_neighbors", "subgraph", "list", "status",
			"graph_health", "explore", "suggest_relations", "suggest_inferred_relations", "export_jsonld", "explain_edge", "list_conflicts") {
			return 0
		}
		return snapshotMemory
	case "manage_journal", "journal":
		if oneOf(operation, "", "list", "search", "get", "get_summary", "status") {
			return 0
		}
		return snapshotMemory
	case "archive_memory", "optimize_memory":
		return snapshotMemory
	case "memory_reflect":
		return snapshotMemory | snapshotPlanner
	case "manage_notes", "notes", "todo":
		if oneOf(operation, "", "list", "get", "search", "status") {
			return 0
		}
		return snapshotNotes
	case "manage_todos", "manage_appointments":
		if oneOf(operation, "", "list", "get", "search", "status") {
			return 0
		}
		// Planner writes synchronize their corresponding KG nodes.
		return snapshotPlanner | snapshotMemory
	case "manage_plan":
		if oneOf(operation, "", "list", "get", "status") {
			return 0
		}
		return snapshotSessionPlan
	default:
		return 0
	}
}

func toolCallSnapshotOperation(call ToolCall) string {
	operation := strings.ToLower(strings.TrimSpace(firstNonEmpty(call.Operation, call.ActionType, call.SubOperation)))
	if operation == "" && call.Params != nil {
		for _, key := range []string{"operation", "op", "action_type", "sub_operation"} {
			if raw, ok := call.Params[key].(string); ok && strings.TrimSpace(raw) != "" {
				operation = strings.ToLower(strings.TrimSpace(raw))
				break
			}
		}
	}
	return operation
}

type turnGuidePreparationState uint8

const (
	turnGuidesNotEligible turnGuidePreparationState = iota
	turnGuidesResolvedWithoutSearch
	turnGuidesSearchEligible
)

func classifyTurnGuidePreparation(suppress bool, tier string, explicitTools []string) turnGuidePreparationState {
	if suppress {
		return turnGuidesResolvedWithoutSearch
	}
	// History tier controls prompt size, not access to relevant workflow help.
	// The request fitter remains responsible for the optional guide budget.
	return turnGuidesSearchEligible
}

func oneOf(value string, candidates ...string) bool {
	for _, candidate := range candidates {
		if value == candidate {
			return true
		}
	}
	return false
}
