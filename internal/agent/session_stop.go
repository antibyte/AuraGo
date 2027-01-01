package agent

import (
	"slices"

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

// Keep only known action names. Arguments, file names and raw errors can
// contain private data or instructions from a remote source.
func (s *agentLoopState) recordStopAction(tc ToolCall, status ToolResultStatus, blocked bool) {
	switch tc.Action {
	case "create_skill_from_template", "set_skill_documentation", "save_tool", "generate_image",
		"document_creator", "homepage_project", "homepage_file", "homepage_deploy",
		"office_document", "office_workbook", "filesystem", "archive", "image_processing",
		"pdf_operations", "execute_skill", "api_request", "execute_python", "docker", "web_scraper":
	default:
		return
	}
	var mark string
	switch {
	case blocked || status == ToolResultDenied:
		mark = "⊘ "
	case status.IsError():
		mark = "✗ "
	case status == ToolResultSuccess:
		switch tc.Action {
		case "create_skill_from_template", "set_skill_documentation", "save_tool", "generate_image":
			mark = "✓ "
		default:
			switch tc.Operation {
			case "create_pdf", "html_to_pdf", "markdown_to_pdf", "init_project", "write_file", "edit_file",
				"write", "patch", "set_range", "set_cell", "insert_image", "resize", "convert", "create":
				mark = "✓ "
			}
		}
	}
	if line := mark + tc.Action; mark != "" && !slices.Contains(s.stopActions, line) {
		s.stopActions = append(s.stopActions, line)
	}
}

func (s *agentLoopState) persistUserStop() string {
	content := "⏹ Stopped."
	for _, action := range s.stopActions {
		content += "\n" + action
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
