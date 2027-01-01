package agent

import (
	"aurago/internal/memory"
	"aurago/internal/tools"

	"github.com/sashabaranov/go-openai"
)

// StopSession interrupts dispatch and cancels active and queued ingress runs.
func StopSession(store *memory.SQLiteMemory, sessionID string) {
	InterruptSession(sessionID)
	tools.CancelQuestion(sessionID)
	if store != nil {
		store.CancelSessionRuns(sessionID)
	}
}

func (s *agentLoopState) persistUserStop() string {
	content := "⏹ Stopped."
	// Retain the completed operations without copying arguments or tool output.
	for _, action := range s.savedSkillActions {
		content += "\n✓ " + action
	}
	cfg := s.runCfg
	if cfg.ShortTermMem == nil {
		return content
	}
	id, err := cfg.ShortTermMem.InsertMessage(cfg.SessionID, openai.ChatMessageRoleAssistant, content, false, false)
	if err != nil {
		s.currentLogger.Error("Failed to persist stop message to SQLite", "error", err)
	}
	if cfg.SessionID == "default" && cfg.HistoryManager != nil && ShouldAppendHistoryMessage(id, err) {
		cfg.HistoryManager.Add(openai.ChatMessageRoleAssistant, content, id, false, false)
	}
	return content
}
