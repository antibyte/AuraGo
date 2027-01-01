package agent

import (
	"aurago/internal/budget"
	"aurago/internal/config"
	"aurago/internal/llm"
	"aurago/internal/prompts"
	"context"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"github.com/sashabaranov/go-openai"
)

// CompressHistory only mutates the in-flight req.Messages slice for the current agent
// request. It intentionally does not persist compressed drops to SQLite or
// HistoryManager; the session compression coordinator owns persistent default-
// session updates and reuses that exact summary in the active request.

// compressionCooldown is the minimum number of messages between two compression runs
// to avoid repeatedly compressing the same conversation window.
const compressionCooldown = 5

// compressionThresholdPct triggers compression when total tokens exceed this fraction
// of the context window (after reserving the completion margin).
const compressionThresholdPct = 0.80

// compressionToolBlockMaxChars caps one tool block in the summary transcript.
const compressionToolBlockMaxChars = 12000

// compressionKeepTail is the number of recent messages (excluding system) to always preserve.
// These are never compressed so the LLM retains recent conversational context.
const compressionKeepTail = 6

// summaryMaxTokens caps the LLM response for the summary generation.
// It scales with the number of messages being compressed to allow richer
// summaries for larger windows while staying compact for small ones.
func summaryMaxTokensForCount(droppedMessages int) int {
	tokens := 30 * droppedMessages
	if tokens < 1024 {
		tokens = 1024
	}
	if tokens > historySummaryMaxTokens {
		tokens = historySummaryMaxTokens
	}
	return tokens
}

// CompressHistoryResult describes what happened during a compression attempt.
type CompressHistoryResult struct {
	Compressed       bool
	DroppedCount     int
	SummaryTokens    int
	TotalTokens      int // total message tokens (excl. system prompt) after compression
	Summary          string
	CurrentUserIndex int
}

// CompressHistory checks whether the conversation history exceeds the compression
// threshold and, if so, summarises the oldest messages into a single system-role
// message. The summary replaces the compressed messages in-place.
//
// Parameters:
//   - messages: the full message slice (index 0 is the system prompt)
//   - maxHistoryTokens: the effective context budget (context_window - completion_margin)
//   - model: the LLM model identifier to use for the summary call
//   - client: LLM client for the summary request
//   - lastCompressionMsg: the message count at the last compression (for cooldown)
//   - logger: structured logger
//
// Returns the (possibly rewritten) messages, the updated lastCompressionMsg counter,
// and a result struct.
func CompressHistory(
	ctx context.Context,
	messages []openai.ChatCompletionMessage,
	maxHistoryTokens int,
	model string,
	client llm.ChatClient,
	lastCompressionMsg int,
	logger *slog.Logger,
) ([]openai.ChatCompletionMessage, int, CompressHistoryResult) {
	anchorIndex := protectedTaskMessageIndex(messages, "")
	return compressHistoryForTaskAnchor(ctx, messages, maxHistoryTokens, model, client, lastCompressionMsg, logger, "", anchorIndex, nil)
}

// compressHistoryForRequest protects the original human request even when later
// assistant/tool messages make it older than the ordinary compression tail.
func compressHistoryForRequest(
	ctx context.Context,
	messages []openai.ChatCompletionMessage,
	maxHistoryTokens int,
	model string,
	client llm.ChatClient,
	lastCompressionMsg int,
	logger *slog.Logger,
	currentUserText string,
) ([]openai.ChatCompletionMessage, int, CompressHistoryResult) {
	anchorIndex := protectedTaskMessageIndex(messages, currentUserText)
	return compressHistoryForTaskAnchor(ctx, messages, maxHistoryTokens, model, client, lastCompressionMsg, logger, currentUserText, anchorIndex, nil)
}

// The reply budget includes reasoning even for a small batch of messages.
func fitSummaryRequest(cfg *config.Config, req *openai.ChatCompletionRequest, logger *slog.Logger) bool {
	if cfg == nil {
		return true
	}
	output, err := maintenanceCompletionBudget(cfg, *req)
	if err != nil {
		if logger != nil {
			logger.Warn("[Compression] Summary request does not fit the helper route", "error", err)
		}
		return false
	}
	req.MaxTokens = output
	return true
}

func compressHistoryForTaskAnchor(
	ctx context.Context,
	messages []openai.ChatCompletionMessage,
	maxHistoryTokens int,
	model string,
	client llm.ChatClient,
	lastCompressionMsg int,
	logger *slog.Logger,
	currentUserText string,
	anchorIndex int,
	cfg *config.Config,
) ([]openai.ChatCompletionMessage, int, CompressHistoryResult) {
	result := CompressHistoryResult{CurrentUserIndex: anchorIndex}
	if !validTaskAnchor(messages, anchorIndex, currentUserText) {
		return messages, lastCompressionMsg, result
	}

	// Need at least system + cooldown-tail + 1 compressible message
	if len(messages) < 2+compressionKeepTail {
		return messages, lastCompressionMsg, result
	}

	// Cooldown: don't compress again too soon
	if len(messages)-lastCompressionMsg < compressionCooldown {
		return messages, lastCompressionMsg, result
	}

	// Calculate total tokens in the compressible window (exclude system message at index 0,
	// which is never compressed and is counted separately in the prompt budget).
	// Subtract system prompt tokens from the available budget so that compression triggers
	// early enough to prevent the context guard from hard-trimming without a summary.
	sysTokens := prompts.CountTokensForModel(messageTextWithReasoningForAccounting(messages[0]), model) + 4
	availableForHistory := maxHistoryTokens - sysTokens
	if availableForHistory < 0 {
		availableForHistory = 0
	}

	totalTokens := 0
	for _, m := range messages[1:] {
		totalTokens += prompts.CountTokensForModel(messageTextWithReasoningForAccounting(m), model) + 4
	}

	threshold := int(float64(availableForHistory) * compressionThresholdPct)
	if totalTokens <= threshold {
		result.TotalTokens = totalTokens
		return messages, lastCompressionMsg, result
	}

	logger.Info("[Compression] Token threshold exceeded, compressing history",
		"tokens", totalTokens, "threshold", threshold, "messages", len(messages))

	// Identify compressible window: everything between system (0) and the tail.
	//
	// Extend the protected tail backward to avoid splitting a tool-call group:
	// an assistant message with ToolCalls and its following role=tool messages
	// must stay together so the LLM retains multi-turn tool context.
	tailStart := len(messages) - compressionKeepTail
	if tailStart < 1 {
		tailStart = 1
	}
	// Walk backward from tailStart: if the message just before tailStart is a
	// role=tool result (it has a ToolCallID), keep pulling in earlier messages
	// until we reach the assistant message that triggered those tool calls.
	for tailStart > 1 {
		prev := messages[tailStart-1]
		if prev.Role == openai.ChatMessageRoleTool || prev.ToolCallID != "" {
			tailStart--
			continue
		}
		// Also protect the assistant message that contains the ToolCalls slice.
		if prev.Role == openai.ChatMessageRoleAssistant && len(prev.ToolCalls) > 0 {
			tailStart--
			continue
		}
		break
	}
	protectedStart := tailStart
	if anchorIndex >= 1 && anchorIndex < protectedStart {
		protectedStart = anchorIndex
	}
	for _, index := range newestNativeToolRoundIndices(messages, 2) {
		if index >= 1 && index < protectedStart {
			protectedStart = index
		}
	}
	// Keep the exact human task and the two newest complete native tool rounds
	// outside the summary transcript even when they precede the ordinary tail.
	// Keep the retained answer's question out of the summary too. A recap of
	// just the question can incorrectly report a completed task as pending.
	for _, group := range buildConversationGroups(messages) {
		if group.start > 0 && group.start < protectedStart && protectedStart < group.end {
			protectedStart = group.start
			break
		}
	}
	tailStart = protectedStart
	compressible := messages[1:tailStart]
	if len(compressible) == 0 {
		return messages, lastCompressionMsg, result
	}

	summaryPrompt := buildSafeConversationSummaryPrompt(
		"Compress earlier requests into a bounded factual recap. Preserve decisions, requirements, identifiers and output references. Omit greetings and repetition. Output only the recap.",
		buildCompressionTranscript(compressible),
	)

	summaryReq := openai.ChatCompletionRequest{
		Model: model,
		Messages: []openai.ChatCompletionMessage{
			{Role: openai.ChatMessageRoleUser, Content: summaryPrompt},
		},
		MaxTokens:   summaryMaxTokensForCount(len(compressible)),
		Temperature: 0.2,
	}
	if !fitSummaryRequest(cfg, &summaryReq, logger) {
		return messages, lastCompressionMsg, result
	}

	summaryCtx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()

	resp, err := budget.CompleteChat(summaryCtx, client, summaryReq, llm.ModelRoute{Model: model}, "compression", summaryReq.MaxTokens, prompts.CountTokensForModelContext)
	if err != nil {
		logger.Warn("[Compression] LLM summary failed, skipping compression", "error", err)
		return messages, lastCompressionMsg, result
	}

	summary := ""
	if len(resp.Choices) > 0 && resp.Choices[0].FinishReason != openai.FinishReasonLength {
		summary = strings.TrimSpace(resp.Choices[0].Message.Content)
	}
	if summary == "" || prompts.CountTokensForModel(summary, model) > historySummaryMaxTokens {
		logger.Warn("[Compression] LLM returned empty, truncated, or oversized summary; skipping compression")
		return messages, lastCompressionMsg, result
	}

	// Build the replacement message
	summaryContent := formatConversationSummaryForPrompt("[CONVERSATION SUMMARY]", summary)
	summaryMsg := openai.ChatCompletionMessage{
		Role:    openai.ChatMessageRoleSystem,
		Content: summaryContent,
	}

	// Reconstruct: system + summary + tail
	newMessages := make([]openai.ChatCompletionMessage, 0, 2+compressionKeepTail)
	newMessages = append(newMessages, messages[0]) // system prompt
	newMessages = append(newMessages, summaryMsg)
	newMessages = append(newMessages, messages[tailStart:]...)

	result.Compressed = true
	result.Summary = summary
	result.DroppedCount = len(compressible)
	result.SummaryTokens = prompts.CountTokensForModel(summaryContent, model)
	// The reconstructed slice is [system, summary, old tail...]. Map the
	// protected identity into that new coordinate system after removing the
	// compressed prefix.
	result.CurrentUserIndex = 2 + anchorIndex - tailStart

	// Compute total message tokens for the compressed result (excl. system prompt at index 0).
	compressedTotal := result.SummaryTokens + 4 // summary message overhead
	for _, m := range messages[tailStart:] {
		compressedTotal += prompts.CountTokensForModel(messageTextWithReasoningForAccounting(m), model) + 4
	}
	result.TotalTokens = compressedTotal

	logger.Info("[Compression] History compressed",
		"dropped_messages", result.DroppedCount,
		"summary_tokens", result.SummaryTokens,
		"new_message_count", len(newMessages))

	return newMessages, len(newMessages), result
}

// buildCompressionTranscript condenses messages for the summary LLM call.
func buildCompressionTranscript(messages []openai.ChatCompletionMessage) string {
	var transcript strings.Builder
	for _, m := range messages {
		role := m.Role
		content := shortRecapText(m)
		maxMsgLen := 500
		if role == openai.ChatMessageRoleTool || role == openai.ChatMessageRoleSystem || role == openai.ChatMessageRoleUser {
			maxMsgLen = 2000
		}
		switch {
		case isToolSummarySystem(m):
			content = newestToolBlockEntries(content, compressionToolBlockMaxChars)
		case len(content) > maxMsgLen:
			content = truncateUTF8HeadTail(content, maxMsgLen)
		}
		fmt.Fprintf(&transcript, "[%s]: %s\n", role, content)
	}
	return transcript.String()
}

// newestToolBlockEntries shortens a long tool block by dropping its oldest
// entries whole. The newest entry always stays.
func newestToolBlockEntries(content string, maxChars int) string {
	if len(content) <= maxChars {
		return content
	}
	block := parseTaskStateBlock(content)
	if len(block.entries) == 0 {
		return content
	}
	chars := func(message openai.ChatCompletionMessage) int { return len(message.Content) }
	shortened := renderTaskStateBlock(block, maxChars, chars)
	if len(parseTaskStateBlock(shortened.Content).entries) == 0 {
		last := len(block.entries) - 1
		shortened = renderTaskStateBlock(taskStateBlock{entries: block.entries[last:], omitted: block.omitted + last}, -1, chars)
	}
	return shortened.Content
}
