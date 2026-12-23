package agent

import (
	"strings"

	"aurago/internal/llm"

	"github.com/sashabaranov/go-openai"
)

// InterruptedReasoningContent is the placeholder content written for a response
// that was cut off with only reasoning.
const InterruptedReasoningContent = "Generation was interrupted. Only an incomplete reasoning fragment was received; no source or tool call from this response was applied."

// IsInterruptedReasoningMessage reports the placeholder written for a response
// that was cut off with only reasoning. Nothing from that response was applied.
func IsInterruptedReasoningMessage(message openai.ChatCompletionMessage) bool {
	return message.Role == openai.ChatMessageRoleAssistant && len(message.ToolCalls) == 0 && message.Content == InterruptedReasoningContent
}

func interruptedReasoningMessage(reasoning string) openai.ChatCompletionMessage {
	return openai.ChatCompletionMessage{
		Role:             openai.ChatMessageRoleAssistant,
		Content:          InterruptedReasoningContent,
		ReasoningContent: reasoning,
	}
}

// sanitizeReasoningForContinuation prevents completed hidden reasoning from
// growing without bound, except for GLM history and opaque Responses state.
// Other providers retain only the newest required tool-call block.
func sanitizeReasoningForContinuation(messages []openai.ChatCompletionMessage, providerType, model string) []openai.ChatCompletionMessage {
	if providerRequiresFullReasoningContinuation(providerType, model) {
		return messages
	}
	return sanitizeReasoningForContinuationRequired(messages, providerRequiresReasoningContinuation(providerType, model))
}

// sanitizeReasoningForRequestRoutes preserves the newest continuation block
// when any eligible primary or failover route requires it.
func sanitizeReasoningForRequestRoutes(messages []openai.ChatCompletionMessage, routes []RequestRouteBudget, providerType, model string) []openai.ChatCompletionMessage {
	full, required := routeReasoningContinuation(routes, providerType, model)
	if full {
		return messages
	}
	return sanitizeReasoningForContinuationRequired(messages, required)
}

// routeReasoningContinuation reports what the request's routes need. A request
// may be sent through a fallback after final preparation, so primary-only
// decisions are unsafe.
func routeReasoningContinuation(routes []RequestRouteBudget, providerType, model string) (full, required bool) {
	if providerRequiresFullReasoningContinuation(providerType, model) {
		return true, true
	}
	required = providerRequiresReasoningContinuation(providerType, model)
	for _, route := range routes {
		if providerRequiresFullReasoningContinuation(route.Limits.Route.ProviderType, route.Limits.Route.Model) {
			return true, true
		}
		if providerRequiresReasoningContinuation(route.Limits.Route.ProviderType, route.Limits.Route.Model) {
			required = true
		}
	}
	return false, required
}

// maxTurnReasoningTokens bounds the reasoning replayed within one user turn; a
// tenth of the tightest input limit bounds it further.
const maxTurnReasoningTokens = 16 * 1024

// sanitizeTurnReasoning keeps the reasoning of every tool call behind the task
// message and drops that of earlier turns. Dropping it call by call would
// rewrite the sent prefix in every loop round. Above the cap only the newest
// block stays, once; the following rounds build on it again.
func sanitizeTurnReasoning(messages []openai.ChatCompletionMessage, budget *RequestBudget, providerType, model string, anchor int, cache *tokenCountCache) []openai.ChatCompletionMessage {
	full, required := routeReasoningContinuation(budget.Routes, providerType, model)
	if full {
		return messages
	}
	if !required {
		return sanitizeReasoningForContinuationRequired(messages, false)
	}
	kept := 0
	for i := range messages {
		switch {
		case llm.IsResponsesContinuation(messages[i].ReasoningContent):
		case i > anchor && messages[i].Role == openai.ChatMessageRoleAssistant && len(messages[i].ToolCalls) > 0:
			kept += cache.Count(messages[i].ReasoningContent, model)
		default:
			messages[i].ReasoningContent = ""
		}
	}
	if kept > min(budget.minInputLimit()/10, maxTurnReasoningTokens) {
		return sanitizeReasoningForContinuationRequired(messages, true)
	}
	return messages
}

// dropLoopReasoningUnderPressure keeps only the newest reasoning block when the
// request does not fit or history would have to be condensed: loop reasoning
// goes before any history.
func dropLoopReasoningUnderPressure(budget *RequestBudget, req *openai.ChatCompletionRequest, anchor int, systemPrompt string, cache *tokenCountCache, providerType string, preserveReasoning bool) {
	if preserveReasoning || anchor < 0 || anchor >= len(req.Messages) {
		return
	}
	if full, required := routeReasoningContinuation(budget.Routes, providerType, req.Model); full || !required {
		return
	}
	if _, err := budget.validate(req.Messages, req.Tools, cache); err == nil {
		limit := budget.historyWorkingSetLimitForMessages(req.Messages, anchor, systemPrompt, req.Tools, cache)
		if !shouldRunHistoryCompression(budget.maxCarriedHistoryTokens(req.Messages, anchor, cache), limit) {
			return
		}
	}
	req.Messages = sanitizeReasoningForContinuationRequired(append([]openai.ChatCompletionMessage(nil), req.Messages...), true)
}

func providerRequiresFullReasoningContinuation(providerType, model string) bool {
	provider := strings.ToLower(strings.TrimSpace(providerType))
	model = strings.ToLower(strings.TrimSpace(model))
	model = strings.TrimPrefix(strings.TrimPrefix(model, "z-ai/"), "zai/")
	return provider == "glm" || provider == "zai" || strings.HasPrefix(model, "glm-")
}

func sanitizeReasoningForContinuationRequired(messages []openai.ChatCompletionMessage, required bool) []openai.ChatCompletionMessage {
	if len(messages) == 0 {
		return messages
	}
	keepIndex := -1
	if required {
		for index := len(messages) - 1; index >= 0; index-- {
			if messages[index].Role == openai.ChatMessageRoleAssistant && len(messages[index].ToolCalls) > 0 {
				keepIndex = index
				break
			}
		}
	}
	for index := range messages {
		if index != keepIndex && !llm.IsResponsesContinuation(messages[index].ReasoningContent) {
			messages[index].ReasoningContent = ""
		}
	}
	return messages
}

func providerRequiresReasoningContinuation(providerType, model string) bool {
	combined := strings.ToLower(strings.TrimSpace(providerType) + " " + strings.TrimSpace(model))
	return strings.Contains(combined, "minimax") || strings.Contains(combined, "deepseek") || strings.Contains(combined, "anthropic") || strings.Contains(combined, "claude")
}
