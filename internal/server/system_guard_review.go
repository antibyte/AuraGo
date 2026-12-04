package server

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"slices"
	"strings"
	"time"

	"aurago/internal/budget"
	"aurago/internal/config"
	"aurago/internal/llm"
	"aurago/internal/prompts"
	"aurago/internal/systemguard"

	"github.com/sashabaranov/go-openai"
)

const systemGuardBudgetLabel = "systemguard"

const systemGuardReviewPrompt = "Prioritize the supplied AuraGo security findings for a home-lab administrator. The input contains only fixed finding IDs, rule codes and severities. Choose up to three finding IDs that should be reviewed first. Prefer critical, actionable evidence and do not infer new risks. Return only a JSON object with one array named priority. Use the supplied IDs only. An empty array is allowed. No explanations or commands."

func (s *Server) reviewSystemGuard(ctx context.Context, cfg *config.Config, client llm.ChatClient, findings []systemguard.Finding) ([]string, string) {
	if len(findings) == 0 {
		return nil, "not_needed"
	}
	if client == nil || cfg.LLM.Model == "" {
		return nil, "unavailable"
	}
	tracker := s.budgetTrackerSnapshot()
	if tracker != nil && tracker.IsBlocked(systemGuardBudgetLabel) {
		return nil, "budget"
	}
	type fact struct {
		ID       string `json:"id"`
		Code     string `json:"code"`
		Severity string `json:"severity"`
	}
	facts := make([]fact, 0, min(len(findings), 60))
	for _, item := range findings[:min(len(findings), 60)] {
		facts = append(facts, fact{ID: item.ID, Code: item.Code, Severity: item.Severity})
	}
	data, _ := json.Marshal(facts)
	route := llm.ModelRoute{ProviderID: cfg.LLM.Provider, ProviderType: cfg.LLM.ProviderType, BaseURL: cfg.LLM.BaseURL, Model: cfg.LLM.Model, Primary: true}
	if provider := cfg.FindProvider(route.ProviderID); provider != nil {
		route.ContextWindowOverride = provider.ContextWindow
		route.MaxOutputTokensOverride = provider.MaxOutputTokens
	}
	limits := llm.ResolveModelLimitsCached(route, cfg.Agent.ContextWindow)
	input := prompts.CountTokensForModel(systemGuardReviewPrompt, route.Model) + prompts.CountTokensForModel(string(data), route.Model) + 32
	wanted := 512
	if limits.Reasoning {
		wanted = min(llm.ReasoningOutputTokens, 8192)
	}
	maxOutput, err := llm.JSONCompletionOutputBudget(limits, min(wanted, limits.ContextWindow-input-256), input)
	if err != nil {
		return nil, "unavailable"
	}
	ctx, cancel := context.WithTimeout(ctx, 40*time.Second)
	defer cancel()
	request := openai.ChatCompletionRequest{
		Model: route.Model, MaxTokens: min(wanted, maxOutput),
		ResponseFormat: llm.JSONResponseFormat(llm.ResolveConfigProviderCapabilities(cfg).StructuredOutputs),
		Messages: []openai.ChatCompletionMessage{
			{Role: openai.ChatMessageRoleSystem, Content: systemGuardReviewPrompt},
			{Role: openai.ChatMessageRoleUser, Content: string(data)},
		},
	}
	response, err := budget.CompleteChat(budget.WithTracking(ctx, tracker, systemGuardBudgetLabel), client, request, route, systemGuardBudgetLabel, request.MaxTokens, prompts.CountTokensForModelContext)
	switch {
	case errors.Is(err, budget.ErrCompletionBudgetBlocked):
		return nil, "budget"
	case errors.Is(ctx.Err(), context.DeadlineExceeded):
		return nil, "timeout"
	case err != nil || len(response.Choices) == 0:
		return nil, "failed"
	}
	choice := response.Choices[0]
	if choice.FinishReason == openai.FinishReasonLength || len(choice.Message.ToolCalls) != 0 {
		return nil, "failed"
	}
	priority, ok := parseSystemGuardPriority(choice.Message.Content, findings[:len(facts)])
	if !ok {
		return nil, "failed"
	}
	return priority, "completed"
}

func parseSystemGuardPriority(content string, findings []systemguard.Finding) ([]string, bool) {
	if len(content) > 1024 {
		return nil, false
	}
	var response struct {
		Priority []string `json:"priority"`
	}
	decoder := json.NewDecoder(strings.NewReader(content))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&response); err != nil || response.Priority == nil || len(response.Priority) > 3 {
		return nil, false
	}
	if err := decoder.Decode(new(any)); err != io.EOF {
		return nil, false
	}
	seen := map[string]bool{}
	for _, id := range response.Priority {
		if seen[id] || !slices.ContainsFunc(findings, func(f systemguard.Finding) bool { return f.ID == id }) {
			return nil, false
		}
		seen[id] = true
	}
	return response.Priority, true
}
