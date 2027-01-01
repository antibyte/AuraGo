package agent

import (
	"context"
	"fmt"
	"sort"
	"time"

	"aurago/internal/memory"
	"aurago/internal/tools"

	"github.com/sashabaranov/go-openai"
)

func bridgeAllowedTools(dc *DispatchContext) []string {
	allowed := make([]string, 0)
	if dc != nil && dc.ToolScopeRestricted {
		for name := range dc.AllowedTools {
			if name != "ask_aurago" {
				allowed = append(allowed, name)
			}
		}
	}
	sort.Strings(allowed)
	return allowed
}

// AskAuraGoBridge executes a dedicated AuraGo debugging turn for MCP-based IDE agents.
// It uses an isolated session so the live debugging conversation does not pollute
// the main default chat history.
func AskAuraGoBridge(ctx context.Context, runCfg RunConfig, message string) (string, error) {
	cfg := runCfg.Config
	logger := runCfg.Logger
	shortTermMem := runCfg.ShortTermMem

	if cfg == nil || logger == nil || shortTermMem == nil || runCfg.LLMClient == nil {
		return "", fmt.Errorf("ask_aurago bridge is missing required dependencies")
	}

	sessionID := runCfg.SessionID
	if sessionID == "" || runCfg.AllowedTools == nil {
		return "", fmt.Errorf("ask_aurago requires an isolated session and explicit tool scope")
	}
	runCfg.SessionID = sessionID
	runCfg.MessageSource = "mcp-vscode-bridge"
	if _, allowed := normalizedAllowedToolSet(runCfg.AllowedTools)["tts"]; !allowed {
		ctx = WithVoiceOutputSuppressed(ctx)
	}

	if runCfg.Manifest == nil {
		runCfg.Manifest = tools.NewManifest(cfg.Directories.ToolsDir)
	}

	historyManager := memory.NewEphemeralHistoryManager()
	runCfg.HistoryManager = historyManager

	if recent, err := shortTermMem.GetSessionMessagesForBridge(sessionID); err == nil {
		if len(recent) > 80 {
			recent = recent[len(recent)-80:]
		}
		for _, msg := range recent {
			if !ShouldAppendHistoryMessage(msg.ID, nil) {
				continue
			}
			_ = historyManager.Add(msg.Role, msg.Content, msg.ID, msg.Pinned, msg.IsInternal)
		}
	}

	msgID, err := shortTermMem.InsertMessage(sessionID, openai.ChatMessageRoleUser, message, false, false)
	if err != nil {
		return "", fmt.Errorf("failed to persist bridge message: %w", err)
	}
	NoteInnerVoiceUserTurn(sessionID)
	if ShouldAppendHistoryMessage(msgID, err) {
		_ = historyManager.Add(openai.ChatMessageRoleUser, message, msgID, false, false)
	}

	finalMessages := []openai.ChatCompletionMessage{
		{Role: openai.ChatMessageRoleSystem},
	}
	if summary := historyManager.GetSummary(); summary != "" {
		finalMessages = append(finalMessages, openai.ChatCompletionMessage{
			Role:    openai.ChatMessageRoleSystem,
			Content: formatContextRecapForPrompt(summary),
		})
	}
	finalMessages = append(finalMessages, historyManager.GetForLLM()...)

	req := openai.ChatCompletionRequest{
		Model:    cfg.LLM.Model,
		Messages: finalMessages,
	}

	if _, hasDeadline := ctx.Deadline(); !hasDeadline {
		var cancel context.CancelFunc
		ctx, cancel = context.WithTimeout(ctx, 10*time.Minute)
		defer cancel()
	}

	resp, err := ExecuteAgentLoop(ctx, req, runCfg, false, NoopBroker{})
	if err != nil {
		return "", err
	}
	if len(resp.Choices) == 0 {
		return "", fmt.Errorf("ask_aurago bridge returned no choices")
	}
	answer := resp.Choices[0].Message.Content
	if answer == "" {
		return "", fmt.Errorf("ask_aurago bridge returned an empty response")
	}
	return answer, nil
}
