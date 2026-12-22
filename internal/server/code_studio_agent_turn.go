package server

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"strings"

	"aurago/internal/agent"
	"aurago/internal/desktop"
)

// A chat turn of Code Studio runs through the desktop chat. This file decides which
// conversation it belongs to and what it may do.

// codeStudioSessionPrefix starts the chat session of every Code Studio conversation. The
// session goes on with the workspace and the conversation. internal/agent knows the prefix
// too (isDesktopInnerVoiceSession).
const codeStudioSessionPrefix = "code-studio:"

var codeStudioConversationIDPattern = regexp.MustCompile(`^[a-z0-9]{8,32}$`)

func isCodeStudioChatContext(chat desktopChatContext) bool {
	return strings.EqualFold(strings.TrimSpace(chat.Source), "code-studio")
}

// chatWorkspaceID returns the workspace a Code Studio chat works in. Like everywhere else,
// no ID means the local one.
func (chat desktopChatContext) chatWorkspaceID() string {
	if id := strings.TrimSpace(chat.WorkspaceID); id != "" {
		return id
	}
	return codeStudioLocalWorkspaceID
}

// desktopChatSessionFor returns the chat session of a turn: a conversation of Code Studio
// has one of its own per workspace, all other windows share the one of the desktop.
func desktopChatSessionFor(chat desktopChatContext) string {
	ws := chat.chatWorkspaceID()
	if !isCodeStudioChatContext(chat) || !codeStudioChatWorkspaceIDPattern.MatchString(ws) ||
		!codeStudioConversationIDPattern.MatchString(chat.ConversationID) {
		return desktopChatSessionID
	}
	return codeStudioSessionPrefix + ws + ":" + chat.ConversationID
}

// isDesktopChatSession reports whether a session belongs to a chat of the desktop.
func isDesktopChatSession(sessionID string) bool {
	return sessionID == desktopChatSessionID || strings.HasPrefix(sessionID, codeStudioSessionPrefix)
}

// desktopChatActive reports whether a turn of any desktop chat runs or waits.
func desktopChatActive() bool {
	muSessionRequestLocks.Lock()
	defer muSessionRequestLocks.Unlock()
	for sessionID, lock := range sessionRequestLocks {
		if lock != nil && lock.refs > 0 && isDesktopChatSession(sessionID) {
			return true
		}
	}
	return false
}

// checkCodeStudioTurn refuses a turn that does not say clearly where it belongs or what it
// may do. Answering in the shared desktop chat would mix two conversations, and a mode
// this server does not know must not lead to a turn that may write.
func checkCodeStudioTurn(chat desktopChatContext) error {
	refuse := func(code, message string) error {
		return &codeStudioRemoteError{Status: http.StatusBadRequest, Code: code, Message: message}
	}
	switch mode := strings.ToLower(strings.TrimSpace(chat.Mode)); {
	case isCodeStudioChatContext(chat) && chat.ConversationID != "" && desktopChatSessionFor(chat) == desktopChatSessionID:
		return refuse("invalid_conversation", "This conversation has no valid ID.")
	case mode != "" && mode != codeStudioModeAgent && mode != codeStudioModeAsk:
		return refuse("invalid_mode", "This mode does not exist.")
	case mode == codeStudioModeAsk && !isCodeStudioChatContext(chat):
		return refuse("invalid_mode", "This mode only exists in Code Studio.")
	}
	return nil
}

const (
	codeStudioModeAgent = "agent"
	codeStudioModeAsk   = "ask"
)

// asksOnly reports whether the turn may only read.
func (chat desktopChatContext) asksOnly() bool {
	return isCodeStudioChatContext(chat) && strings.EqualFold(strings.TrimSpace(chat.Mode), codeStudioModeAsk)
}

// codeStudioTurnContext carries what the turn may do to everything it starts.
func codeStudioTurnContext(ctx context.Context, chat desktopChatContext) context.Context {
	if chat.asksOnly() {
		return desktop.WithReadOnly(ctx)
	}
	return ctx
}

// restrictCodeStudioAsk leaves the agent the tools that read a workspace. Two of them can
// write as well; the context of the turn (desktop.WithReadOnly) refuses that.
func restrictCodeStudioAsk(run *agent.RunConfig) {
	run.AllowedTools = []string{"virtual_desktop_files", "code_studio_workspace", "read_tool_output"}
	run.AllowedAgentSkills = []string{}
}

// buildCodeStudioAskContext tells the agent what it can do in the mode Ask. The routing of
// the ordinary desktop chat would only send it to tools it does not have there.
func buildCodeStudioAskContext(chat desktopChatContext) string {
	var b strings.Builder
	b.WriteString("The user asks about code in AuraGo Code Studio, in the mode Ask. You can read the workspace but change nothing in it: no file, no command, no app. Answer from the content supplied below and from what you read; name files with their path and line.")
	b.WriteString("\nIf the request needs a change, do not try it and do not announce it as done. Show the changed lines in your reply and say that the mode Agent can apply them.")
	switch ws := chat.codeStudioWorkspace; {
	case ws == nil:
		b.WriteString("\nRead with virtual_desktop_files: list_files, search_file, read_file_excerpt and read_file. A /workspace/<path> of this context is path <path> there.")
	case ws.Missing:
		b.WriteString("\nAuraGo cannot find the workspace of this window. Do not read files for it with any tool; tell the user to reopen the folder with Code Studio's workspace switcher.")
	default:
		b.WriteString("\nThe workspace is a folder on another host. Read it with code_studio_workspace and workspace_id \"" + ws.ID + "\": list_files, search, read_file_excerpt and read_file. A /workspace/<path> of this context is path <path> there; virtual_desktop_files does not reach this folder.")
	}
	writeCodeStudioEditorContext(&b, chat)
	return b.String()
}

// writeDesktopChatRefusal ends the stream of a turn that never started. The page finds
// the reason in the field code of llm_stream_done.
func writeDesktopChatRefusal(w http.ResponseWriter, sessionID string, err error) {
	code, message := "turn_failed", "The request could not be started."
	var coded *codeStudioRemoteError
	if errors.As(err, &coded) {
		code, message = coded.Code, coded.Message
	}
	sseWriteData(w, "error_recovery", message)
	payload, _ := json.Marshal(struct {
		LLMStreamDonePayload
		Code string `json:"code"`
	}{LLMStreamDonePayload{SessionID: sessionID, FinishReason: "error", Error: message}, code})
	sseWriteJSON(w, "llm_stream_done", payload)
	sseWriteDone(w)
}
