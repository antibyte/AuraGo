package agent

import (
	"context"
	"fmt"
	"log/slog"
	"slices"
	"time"

	"aurago/internal/llm"
	"aurago/internal/prompts"
	"aurago/internal/security"

	"github.com/sashabaranov/go-openai"
)

// turnPromptCache is the run's last built base prompt.
type turnPromptCache struct {
	key    string
	prompt string
	at     time.Time
	guides []prompts.PromptSection
}

// turnPromptInput is what one build of the system prompt depends on besides the
// context flags.
type turnPromptInput struct {
	runCfg           RunConfig
	addenda          []prompts.PromptAddendum
	attempts         []string
	budget           *RequestBudget
	budgetMessages   []openai.ChatCompletionMessage
	tools            []openai.Tool
	model            string
	configuredBudget int
	coreMemory       string
	budgetHint       string
	// A layout retry shares this request's inventory, including an empty one.
	// It must never enter the run-wide base cache.
	managedSites *prompts.PromptAddendum
	// rebuild ignores the cache: a run released from the relocated layout
	// builds every prompt anew, so that its time line stays current.
	rebuild bool
}

type turnPrompt struct {
	prompts.PromptBuildResult
	cacheHit bool
}

// buildTurnSystemPrompt builds the system prompt, or takes it from the cache,
// and fits it to what the route budget leaves. It sets flags.TokenBudget and may
// be called again after the budget or the layout changed.
func buildTurnSystemPrompt(ctx context.Context, in *turnPromptInput, flags *prompts.ContextFlags, cache *turnPromptCache, tokens *tokenCountCache, logger *slog.Logger) (turnPrompt, error) {
	var out turnPrompt
	routeBudget, err := in.budget.systemPromptBudget(in.budgetMessages, in.tools, in.model, tokens)
	if err != nil {
		return out, err
	}
	flags.TokenBudget = in.configuredBudget
	if flags.TokenBudget <= 0 || flags.TokenBudget > routeBudget {
		flags.TokenBudget = routeBudget
	}

	runCfg := in.runCfg
	cfg := runCfg.Config
	keyFlags := *flags
	keyFlags.MessageCount = 0 // MessageCount only affects tier selection & metrics, not the prompt content.
	cacheKey, cacheKeyErr := "", error(nil)
	if runCfg.PreparedPrompt != nil {
		cacheKey = runCfg.PreparedPrompt.revision
	} else {
		cacheKey, cacheKeyErr = buildSystemPromptCacheKey(cfg.Directories.PromptsDir, &keyFlags, in.coreMemory, in.budgetHint)
	}
	out.cacheHit = !in.rebuild && cacheKeyErr == nil &&
		cacheKey != "" &&
		cacheKey == cache.key &&
		cache.prompt != "" &&
		!cache.at.IsZero() &&
		time.Since(cache.at) <= systemPromptCacheTTL
	if runCfg.StableSystemPrompt && cache.prompt != "" {
		// Isolated Game Maker phases have a fixed tool scope and contract.
		// Do not rewrite their prefix because of wall time, error counters,
		// guide selection, or unrelated background state.
		out.cacheHit = true
	}

	base, baseTokens := "", 0
	switch {
	case runCfg.PreparedPrompt != nil:
		base = runCfg.PreparedPrompt.system
		baseTokens = tokens.Count(base, in.model)
		out.cacheHit = cache.prompt == base
		cache.prompt = base
	case out.cacheHit:
		base, baseTokens = cache.prompt, tokens.Count(cache.prompt, in.model)
	default:
		flags.OptimizerEnabled = cfg.Agent.OptimizerEnabled
		built := prompts.BuildSystemPromptBaseDetailed(ctx, cfg.Directories.PromptsDir, flags, in.coreMemory, logger)
		base, baseTokens = built.Text, built.Tokens
		cache.guides = built.OptionalSections
		// The fallback prompt states the time itself and is never reused behind
		// a relocated layout, which would send it unchanged.
		_, _, split := llm.SplitTurnContext(base)
		if runCfg.StableSystemPrompt || (cacheKeyErr == nil && cacheKey != "" && (split || !flags.SeparateTurnContext)) {
			cache.key, cache.prompt, cache.at = cacheKey, base, time.Now()
		} else {
			cache.key, cache.prompt, cache.at = "", "", time.Time{}
		}
	}

	fitRequest := prompts.PromptFitRequest{
		OptionalSections: slices.Clip(cache.guides),
		Text:             base, Tokens: baseTokens, Model: in.model, TokenBudget: flags.TokenBudget,
		Addenda:             append([]prompts.PromptAddendum(nil), in.addenda...),
		SeparateTurnContext: flags.SeparateTurnContext,
	}
	if runCfg.PreparedPrompt == nil && !runCfg.StableSystemPrompt {
		if evidence := currentAttemptContext(in.attempts); evidence != "" {
			fitRequest.OptionalSections = append(fitRequest.OptionalSections, prompts.PromptSection{
				ID: "current_attempts", Priority: 900, Text: evidence,
			})
		}
		// In the tight-window fallback preserve the original history ahead of optional commentary.
		if !in.rebuild && (runCfg.MessageSource == "web_chat" || runCfg.MessageSource == "mcp-vscode-bridge") && reportsOnlyHistory(in.budgetMessages) {
			fitRequest.OptionalSections = append(fitRequest.OptionalSections, prompts.PromptSection{
				ID: "history_source", Priority: 890,
				Text: "\n\n# HISTORY SOURCE\nNo original tool outputs from previous requests are present. Never copy a past result into a new check. Report only the current request unless asked for a retrospective. Cite earlier chat replies as secondhand, even if they quote logs. A reply with no recorded tool result cannot establish an execution or supersede an observation. Cover only the requested IDs and targets, even for identical values. Earlier guesses about causes remain unverified. Old ⚙ numbers indicate order only. Clock readings do not measure tool duration. Distinguish the last reported state from the unverified present.\n",
			})
		}
	}
	fitRequest.Addenda = append(fitRequest.Addenda, meshCorePromptAddenda(cfg)...)
	if in.managedSites == nil {
		in.managedSites = &prompts.PromptAddendum{ID: "managed_websites", Text: security.IsolateExternalData(managedSitesPromptContext(ctx, runCfg))}
	}
	if in.managedSites.Text != "" {
		fitRequest.Addenda = append(fitRequest.Addenda, *in.managedSites)
	}
	if in.budgetHint != "" {
		fitRequest.Addenda = append(fitRequest.Addenda, prompts.PromptAddendum{ID: "budget_status", Text: in.budgetHint})
	}
	var fitErr error
	if runCfg.PreparedPrompt != nil {
		if len(runCfg.TrustedPromptAddenda) != 0 {
			return out, fmt.Errorf("prepared prompt cannot accept dynamic addenda")
		}
		if in.managedSites.Text != "" {
			out.PromptBuildResult, fitErr = prompts.FitSystemPromptToBudget(ctx, prompts.PromptFitRequest{Text: base, Tokens: baseTokens, Model: in.model, TokenBudget: flags.TokenBudget, Addenda: []prompts.PromptAddendum{*in.managedSites}}, logger)
		} else {
			out.PromptBuildResult = prompts.PromptBuildResult{Text: base, Tokens: baseTokens, Revision: runCfg.PreparedPrompt.revision, InputChars: len(base), InputTokens: baseTokens}
			if baseTokens > flags.TokenBudget {
				out.BudgetExceeded = &prompts.PromptBudgetExceededError{Budget: flags.TokenBudget, RequiredTokens: baseTokens}
			}
		}
	} else {
		out.PromptBuildResult, fitErr = prompts.FitSystemPromptToBudget(ctx, fitRequest, logger)
	}
	prompts.RecordPromptFit(prompts.PromptFitRecord{
		Timestamp:       time.Now(),
		CacheHit:        out.cacheHit,
		InputChars:      out.InputChars,
		OutputChars:     len(out.Text),
		InputTokens:     out.InputTokens,
		OutputTokens:    out.Tokens,
		InputGuides:     out.InputGuides,
		OutputGuides:    out.OutputGuides,
		FitFailed:       fitErr != nil,
		TokenBudget:     flags.TokenBudget,
		RemovedSections: out.RemovedSections,
		BudgetExceeded:  out.BudgetExceeded != nil,
	})
	if fitErr != nil {
		return out, fmt.Errorf("fit system prompt: %w", fitErr)
	}
	return out, nil
}

// A prior assistant reply can quote a result without carrying the original tool message.
func reportsOnlyHistory(messages []openai.ChatCompletionMessage) bool {
	replied := false
	for i := latestGenuineUserIndex(messages) - 1; i >= 0; i-- {
		m := messages[i]
		switch m.Role {
		case openai.ChatMessageRoleTool:
			// Bridge history loses call IDs. SanitizeToolMessages drops these orphan results before delivery.
			if m.ToolCallID != "" {
				return false
			}
		case openai.ChatMessageRoleFunction:
			return false
		case openai.ChatMessageRoleUser:
			if isTextModeToolResult(m) {
				return false
			}
		case openai.ChatMessageRoleAssistant:
			replied = replied || m.Content != ""
		}
	}
	return replied
}
