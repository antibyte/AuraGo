package prompts

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"sort"
	"strings"
)

// PromptSection is one typed prompt ledger entry. Priority is lower for
// sections that are shed earlier; Required sections are never section-shed.
type PromptSection struct {
	GuideExposure *ToolGuideExposure
	ID            string
	GroupID       string
	Text          string
	Priority      int
	Required      bool
	Tokens        int
}

// PromptDocument is the typed, token-accounted representation of a built
// system prompt.
type PromptDocument struct {
	Sections    []PromptSection
	TotalTokens int
	Revision    string
}

// PromptBuildResult extends the legacy text/token pair without changing the
// existing BuildSystemPrompt APIs.
type PromptBuildResult struct {
	GuideExposures  []ToolGuideExposure
	ExposedSections []string
	Text            string
	Tokens          int
	InputChars      int
	InputTokens     int
	InputGuides     int
	OutputGuides    int
	RemovedSections []string
	Revision        string
	BudgetExceeded  *PromptBudgetExceededError
	BuildError      error `json:"-"`
}

// PromptBaseResult is the budget-independent output of the expensive source
// assembly stage. It is safe to cache only within the owning agent run.
type PromptBaseResult struct {
	OptionalSections []PromptSection
	Text             string
	Tokens           int
	Revision         string
}

// PromptAddendum is trusted request-local system context appended before the
// final budget fit. ID selects a stable required section heading.
type PromptAddendum struct {
	ID   string
	Text string
}

// Stable IDs for trusted request-local execution contracts. These addenda are
// required prompt sections and are included in final fitting and revisions.
const (
	PromptAddendumA2A        = "a2a_execution_contract"
	PromptAddendumCoAgent    = "coagent_assignment"
	PromptAddendumSpecialist = "specialist_assignment"
)

// PromptFitRequest describes the cheap, request-local budget stage.
type PromptFitRequest struct {
	OptionalSections []PromptSection
	Text             string
	Tokens           int
	Model            string
	TokenBudget      int
	Addenda          []PromptAddendum
	// SeparateTurnContext must match ContextFlags.SeparateTurnContext of Text.
	SeparateTurnContext bool
}

// PromptBudgetExceededError reports that the mandatory system-prompt
// sections cannot fit. It intentionally carries no prompt text.
type PromptBudgetExceededError struct {
	Budget         int
	RequiredTokens int
}

func (e *PromptBudgetExceededError) Error() string {
	if e == nil {
		return "prompt_budget_exceeded"
	}
	return fmt.Sprintf("prompt_budget_exceeded: required=%d budget=%d", e.RequiredTokens, e.Budget)
}

func (e *PromptBudgetExceededError) Code() string { return "prompt_budget_exceeded" }

// PromptRevision returns a stable, content-only revision without parsing or
// tokenizing the prompt. Keep this cheap: cache-hit paths call it every turn.
func PromptRevision(text string) string {
	digest := sha256.Sum256([]byte(text))
	return hex.EncodeToString(digest[:8])
}

type promptBuildDetailsCollector struct {
	removed []string
}

type promptBuildDetailsContextKey struct{}

// budgetShedFullTokenizeHook is test-only instrumentation for the ledger's
// full-document tokenization count. Section tokenizations do not invoke it.
var budgetShedFullTokenizeHook func()

func noteBudgetShedFullTokenization() {
	if budgetShedFullTokenizeHook != nil {
		budgetShedFullTokenizeHook()
	}
}

func promptBuildContextWithCollector(ctx context.Context, collector *promptBuildDetailsCollector) context.Context {
	return context.WithValue(ctx, promptBuildDetailsContextKey{}, collector)
}

func recordRemovedPromptSections(ctx context.Context, removed []string) {
	collector, _ := ctx.Value(promptBuildDetailsContextKey{}).(*promptBuildDetailsCollector)
	if collector == nil {
		return
	}
	collector.removed = append([]string(nil), removed...)
}

func newPromptDocumentContext(ctx context.Context, text, model string, totalTokens int) PromptDocument {
	if totalTokens < 0 {
		totalTokens = countTokensWithModelContext(ctx, text, model)
	}
	sections := splitPromptSections(text)
	for i := range sections {
		sections[i].Tokens = countTokensWithModelContext(ctx, sections[i].Text, model)
	}
	return PromptDocument{
		Sections:    sections,
		TotalTokens: totalTokens,
		Revision:    PromptRevision(text),
	}
}

func splitPromptSections(text string) []PromptSection {
	if text == "" {
		return nil
	}
	lines := strings.SplitAfter(text, "\n")
	sections := make([]PromptSection, 0, 24)
	var current strings.Builder
	currentID := "preamble"
	currentGroupID := "preamble"
	currentPriority := 1000
	currentRequired := true
	type headingPolicy struct {
		level    int
		groupID  string
		priority int
		required bool
	}
	stack := make([]headingPolicy, 0, 6)
	flush := func() {
		if current.Len() == 0 {
			return
		}
		sections = append(sections, PromptSection{
			ID:       currentID,
			GroupID:  currentGroupID,
			Text:     current.String(),
			Priority: currentPriority,
			Required: currentRequired,
		})
		current.Reset()
	}
	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		// The builder closes the compact profile with TURN CONTEXT. Its own
		// Markdown headings must not turn selected voice instructions optional.
		if currentGroupID == promptSectionPersona && trimmed != "# TURN CONTEXT" {
			current.WriteString(line)
			continue
		}
		level := markdownHeadingLevel(trimmed)
		if level > 0 {
			flush()
			currentID = trimmed
			for len(stack) > 0 && stack[len(stack)-1].level >= level {
				stack = stack[:len(stack)-1]
			}
			priority, required, known := promptSectionDirectPolicy(currentID)
			groupID := currentID
			if known {
				groupID = canonicalPromptSectionID(currentID)
			}
			if !known && len(stack) > 0 && !stack[len(stack)-1].required {
				parent := stack[len(stack)-1]
				priority, required, groupID = parent.priority, false, parent.groupID
			}
			currentPriority, currentRequired, currentGroupID = priority, required, groupID
			stack = append(stack, headingPolicy{level: level, groupID: groupID, priority: priority, required: required})
		}
		current.WriteString(line)
	}
	flush()
	return sections
}

func markdownHeadingLevel(line string) int {
	if !strings.HasPrefix(line, "#") {
		return 0
	}
	index := 0
	for index < len(line) && line[index] == '#' {
		index++
	}
	if index > 0 && index <= 6 && index < len(line) && line[index] == ' ' {
		return index
	}
	return 0
}

func promptSectionDirectPolicy(id string) (int, bool, bool) {
	id = canonicalPromptSectionID(id)
	if id == promptSectionPersona || id == promptSectionPersonaState || id == promptSectionPersonaPhase || id == promptSectionTaskRules {
		return 1000, true, true
	}
	for priority, header := range promptOptionalHeaders(false) {
		if id == header {
			return priority, false, true
		}
	}
	for priority, header := range promptOptionalHeaders(true) {
		if id == header {
			return priority, false, true
		}
	}
	if id == promptSectionRetrievedMemories {
		return 100, false, true
	}
	return 1000, true, false
}

const (
	promptSectionToolGuides            = "# TOOL GUIDES"
	promptSectionPredictedContext      = "# PREDICTED CONTEXT"
	promptSectionRecentActivity        = "# LAST 7 DAYS OVERVIEW"
	promptSectionUserProfiling         = "## USER PROFILING"
	promptSectionUnifiedMemory         = "# UNIFIED MEMORY CONTEXT"
	promptSectionRelevantKnowledge     = "# RELEVANT KNOWLEDGE"
	promptSectionKnownErrors           = "# KNOWN ERROR PATTERNS"
	promptSectionLearnedRules          = "# LEARNED RULES"
	promptSectionReuseContext          = "# REUSE-FIRST CONTEXT"
	promptSectionActiveReminders       = "### ACTIVE REMINDERS"
	promptSectionPlannerContext        = "### PLANNER CONTEXT"
	promptSectionDailyTodo             = "### DAILY TODO REMINDER"
	promptSectionOperationalNotice     = "### REQUIRED USER NOTICE"
	promptSectionReflectionAdvisory    = "### MODEL-GENERATED REFLECTION (ADVISORY)"
	promptSectionActiveTasks           = "### ACTIVE TASK LIST"
	promptSectionOutgoingWebhooks      = "# OUTGOING WEBHOOKS"
	promptSectionTaskRules             = "# TASK RULES"
	promptSectionHomepageDesign        = "# HOMEPAGE DESIGN SYSTEM"
	promptSectionAgentSkills           = "# AGENT SKILLS CATALOG"
	promptSectionPersonaSignals        = "### PERSONA SIGNALS"
	promptSectionPersonaState          = "### PERSONA STATE"
	promptSectionPersonaPhase          = "### PERSONA PHASE"
	promptSectionPersonaCharacter      = "### PERSONA CHARACTER"
	promptSectionPersona               = "# PERSONA"
	promptSectionAvailableContextIndex = "# AVAILABLE CONTEXT INDEX"
	promptSectionRetrievedMemories     = "# RETRIEVED MEMORIES"
	promptSectionBudgetStatus          = "# BUDGET STATUS"
)

// canonicalPromptSectionID maps the builder's display headings to stable
// policy identifiers. Only known dynamic suffixes are accepted; arbitrary
// headings remain required by default.
func canonicalPromptSectionID(id string) string {
	id = strings.TrimSpace(id)
	switch {
	case strings.HasPrefix(id, "# PERSONA (ACTIVE PROFILE:"):
		return promptSectionPersona
	case strings.HasPrefix(id, "### ACTIVE REMINDERS (high-priority notes)"):
		return promptSectionActiveReminders
	case id == "### PLANNER CONTEXT ###":
		return promptSectionPlannerContext
	case id == "### DAILY TODO REMINDER ###":
		return promptSectionDailyTodo
	case id == "### REQUIRED USER NOTICE ###":
		return promptSectionOperationalNotice
	case id == operationalIssueAdvisoryHeading:
		return promptSectionReflectionAdvisory
	case id == "### ACTIVE TASK LIST ###":
		return promptSectionActiveTasks
	default:
		return id
	}
}

type promptSectionGroup struct {
	ID       string
	Priority int
	Tokens   int
}

func (d PromptDocument) optionalGroups() []promptSectionGroup {
	byID := make(map[string]*promptSectionGroup)
	order := make([]string, 0, len(d.Sections))
	for _, section := range d.Sections {
		if section.Required {
			continue
		}
		id := section.GroupID
		if id == "" {
			id = section.ID
		}
		group := byID[id]
		if group == nil {
			group = &promptSectionGroup{ID: id, Priority: section.Priority}
			byID[id] = group
			order = append(order, id)
		}
		group.Tokens += section.Tokens
	}
	groups := make([]promptSectionGroup, 0, len(order))
	for _, id := range order {
		groups = append(groups, *byID[id])
	}
	sort.SliceStable(groups, func(i, j int) bool { return groups[i].Priority < groups[j].Priority })
	return groups
}

func (d PromptDocument) hasOptionalGroup(id string) bool {
	id = canonicalPromptSectionID(id)
	for _, section := range d.Sections {
		groupID := section.GroupID
		if groupID == "" {
			groupID = section.ID
		}
		if !section.Required && canonicalPromptSectionID(groupID) == id {
			return true
		}
	}
	return false
}

func (d PromptDocument) estimatedTokens() int {
	total := 0
	for _, section := range d.Sections {
		total += section.Tokens
	}
	return total
}

func (d PromptDocument) renderWithoutGroups(removed map[string]bool) string {
	var result strings.Builder
	for _, section := range d.Sections {
		groupID := section.GroupID
		if groupID == "" {
			groupID = section.ID
		}
		if !removed[groupID] {
			result.WriteString(section.Text)
		}
	}
	return result.String()
}

func promptOptionalHeaders(unifiedMemory bool) []string {
	// These advisory personality notes are shed before task guidance under
	// pressure; the mandatory core Persona and Persona State remain required.
	headers := []string{promptSectionPersonaSignals, promptSectionPersonaCharacter, promptSectionToolGuides}
	if unifiedMemory {
		headers = append(headers, promptSectionUserProfiling, promptSectionUnifiedMemory)
	} else {
		headers = append(headers, promptSectionPredictedContext, promptSectionRecentActivity, promptSectionUserProfiling)
	}
	return append(headers,
		promptSectionRelevantKnowledge,
		promptSectionKnownErrors,
		promptSectionLearnedRules,
		promptSectionReuseContext,
		promptSectionActiveReminders,
		promptSectionPlannerContext,
		promptSectionDailyTodo,
		promptSectionOperationalNotice,
		promptSectionReflectionAdvisory,
		promptSectionActiveTasks,
		promptSectionOutgoingWebhooks,
		promptSectionHomepageDesign,
		promptSectionAgentSkills,
		promptSectionAvailableContextIndex,
	)
}

func removedTextBetween(before, after string) string {
	if len(after) >= len(before) {
		return ""
	}
	prefix := 0
	for prefix < len(after) && before[prefix] == after[prefix] {
		prefix++
	}
	suffix := 0
	for suffix < len(after)-prefix &&
		before[len(before)-1-suffix] == after[len(after)-1-suffix] {
		suffix++
	}
	end := len(before) - suffix
	if end < prefix {
		return ""
	}
	return before[prefix:end]
}

func trimRetrievedMemoriesLedgerContext(ctx context.Context, prompt string, budget, estimatedTokens int, model string) (string, bool, bool, int, error) {
	const header = "# RETRIEVED MEMORIES"
	const separator = "\n---\n"
	if err := promptContextErr(ctx); err != nil {
		return "", false, false, estimatedTokens, err
	}
	index := strings.Index(prompt, header)
	if index < 0 || (index > 0 && prompt[index-1] != '\n') || isInsideCodeBlock(prompt, index) {
		return prompt, false, false, estimatedTokens, nil
	}
	rest := prompt[index+len(header):]
	nextHeader := -1
	for i := 0; i < len(rest); i++ {
		if rest[i] == '\n' && i+1 < len(rest) && rest[i+1] == '#' {
			j := i + 1
			for j < len(rest) && rest[j] == '#' {
				j++
			}
			if j < len(rest) && rest[j] == ' ' {
				nextHeader = i + 1
				break
			}
		}
	}
	sectionContent, afterSection := rest, ""
	if nextHeader >= 0 {
		sectionContent, afterSection = rest[:nextHeader], rest[nextHeader:]
	}
	beforeSection := prompt[:index]
	// The builder isolates the complete memory ledger. Drop entries inside that
	// boundary and then close it again; never trim the already wrapped string.
	sectionPrefix, sectionSuffix := "", ""
	body := strings.TrimSpace(sectionContent)
	if open := strings.Index(body, "<external_data>"); open >= 0 {
		close := strings.LastIndex(body, "</external_data>")
		if close > open && strings.TrimSpace(body[close+len("</external_data>"):]) == "" {
			sectionPrefix = body[:open] + "<external_data>\n"
			sectionSuffix = "\n</external_data>"
			body = strings.TrimSpace(body[open+len("<external_data>") : close])
		}
	}
	rawEntries := strings.Split(body, separator)
	entries := make([]string, 0, len(rawEntries))
	for _, entry := range rawEntries {
		if trimmed := strings.TrimSpace(entry); trimmed != "" {
			entries = append(entries, trimmed)
		}
	}
	if len(entries) == 0 {
		updated := removeSection(prompt, header)
		removedTokens := countTokensWithModelContext(ctx, removedTextBetween(prompt, updated), model)
		return updated, false, true, maxInt(0, estimatedTokens-removedTokens), nil
	}

	originalCount := len(entries)
	for estimatedTokens > budget && len(entries) > 0 {
		last := len(entries) - 1
		removedTokens := countTokensWithModelContext(ctx, entries[last], model)
		if last > 0 {
			removedTokens += countTokensWithModelContext(ctx, separator, model)
		}
		estimatedTokens = maxInt(0, estimatedTokens-removedTokens)
		entries = entries[:last]
	}
	if len(entries) == originalCount {
		return prompt, false, false, estimatedTokens, nil
	}
	if len(entries) == 0 {
		updated := strings.TrimRight(beforeSection, "\n ") + "\n\n" + afterSection
		return updated, false, true, estimatedTokens, nil
	}
	updated := beforeSection + header + "\n" + sectionPrefix + strings.Join(entries, separator) + sectionSuffix + "\n\n" + afterSection
	return updated, true, false, estimatedTokens, nil
}

func maxInt(a, b int) int {
	if a > b {
		return a
	}
	return b
}
