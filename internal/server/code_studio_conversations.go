package server

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"

	"aurago/internal/memory"
	"aurago/internal/security"
)

// The conversations with the AI in a workspace, so that the page can go on with an old one.
// Each is a chat session of its own (desktopChatSessionFor). An SSH workspace and the local
// one never see each other's.

const (
	codeStudioConversationsShown = 100
	codeStudioConversationTitle  = 60 // characters
	// codeStudioConversationWait covers a turn that starts between the look and the lock.
	codeStudioConversationWait = time.Second
)

var (
	errCodeStudioNoConversation = &codeStudioRemoteError{Status: http.StatusNotFound, Code: "conversation_not_found",
		Message: "This conversation does not exist in the workspace."}
	errCodeStudioConversationRunning = &codeStudioRemoteError{Status: http.StatusConflict, Code: "conversation_running",
		Message: "The AI still works in this conversation. Stop it first."}
)

type codeStudioConversation struct {
	ID           string `json:"id"`
	Title        string `json:"title"`
	CreatedAt    string `json:"created_at"`
	LastActiveAt string `json:"last_active_at"`
	MessageCount int    `json:"message_count"`
	// Running says whether a turn works in it or waits for its place, on whatever page it began.
	Running bool `json:"running"`
}

type codeStudioConversationMessage struct {
	ID        int64  `json:"id"`
	Role      string `json:"role"`
	Content   string `json:"content"`
	Timestamp string `json:"timestamp"`
}

// handleConversations is GET /api/code-studio/conversations: the conversations of the
// workspace, the last used one first. A token needs the same scope as for the chat.
func (h codeStudioHandlers) handleConversations(w http.ResponseWriter, r *http.Request) {
	if !h.permit(w, r, http.MethodGet, desktopScopeAdmin, desktopRead) {
		return
	}
	prefix, err := h.conversationPrefix(r)
	if err != nil {
		h.writeConversationError(w, r, err)
		return
	}
	// An answer is stored before its turn ends. Asked first, a turn that has ended by now is still
	// called running and looked at again; asked last, it could look over and without an answer.
	running := activeSessionRequests(prefix)
	sessions, err := h.server.ShortTermMem.SessionOverviews(r.Context(), prefix, codeStudioConversationsShown)
	if err != nil {
		h.writeConversationError(w, r, err)
		return
	}
	list := make([]codeStudioConversation, 0, len(sessions))
	for _, session := range sessions {
		conversation := newCodeStudioConversation(prefix, session)
		conversation.Running = running[session.ID]
		list = append(list, conversation)
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, map[string]any{"status": "ok", "conversations": list})
}

// handleConversation is GET /api/code-studio/conversations/{id} and DELETE. Checkpoints of
// a deleted conversation stay until they expire: they are the only way back for the files.
func (h codeStudioHandlers) handleConversation(w http.ResponseWriter, r *http.Request) {
	method, scope, op, work := http.MethodGet, desktopScopeAdmin, desktopRead, h.showConversation
	if r.Method != http.MethodGet {
		method, scope, op, work = http.MethodDelete, desktopScopeWrite, desktopWrite, h.deleteConversation
	}
	if !h.permit(w, r, method, scope, op) {
		return
	}
	prefix, err := h.conversationPrefix(r)
	id := r.PathValue("id")
	if err == nil && !codeStudioConversationIDPattern.MatchString(id) {
		err = errCodeStudioNoConversation
	}
	if err == nil {
		err = work(w, r, prefix, id)
	}
	if err != nil {
		h.writeConversationError(w, r, err)
	}
}

// conversationPrefix is what the sessions of all conversations of the workspace start with.
func (h codeStudioHandlers) conversationPrefix(r *http.Request) (string, error) {
	ws, err := h.previewWorkspaceID(r)
	if err != nil {
		return "", err
	}
	if h.server.ShortTermMem == nil {
		return "", &codeStudioRemoteError{Status: http.StatusServiceUnavailable, Code: "conversations_unavailable", Message: "Conversations are not available."}
	}
	return codeStudioSessionPrefix + ws + ":", nil
}

func newCodeStudioConversation(prefix string, session memory.SessionOverview) codeStudioConversation {
	return codeStudioConversation{ID: strings.TrimPrefix(session.ID, prefix), CreatedAt: session.CreatedAt, LastActiveAt: session.LastActiveAt,
		Title: codeStudioOneLine(security.RedactForDisplay(session.FirstQuestion), codeStudioConversationTitle), MessageCount: session.MessageCount}
}

func (h codeStudioHandlers) showConversation(w http.ResponseWriter, r *http.Request, prefix, id string) error {
	running := sessionRequestActive(prefix + id) // first, as in the list
	conversation, err := h.findConversation(r.Context(), prefix, id)
	if err != nil {
		return err
	}
	stored, err := h.server.ShortTermMem.GetSessionMessages(prefix + id)
	if err != nil {
		return err
	}
	messages := make([]codeStudioConversationMessage, 0, len(stored))
	for _, m := range stored {
		content := m.Content
		switch m.Role {
		case "assistant":
			content = security.StripThinkingTags(content)
		case "user":
		default:
			continue
		}
		if strings.TrimSpace(content) != "" {
			messages = append(messages, codeStudioConversationMessage{ID: m.ID, Role: m.Role, Content: security.Scrub(content), Timestamp: m.Timestamp})
		}
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, map[string]any{"status": "ok", "id": id, "title": conversation.Title, "running": running, "messages": messages})
	return nil
}

// findConversation looks a conversation up. One of another workspace has another prefix
// and is as unknown as one that never was.
func (h codeStudioHandlers) findConversation(ctx context.Context, prefix, id string) (codeStudioConversation, error) {
	session, err := h.server.ShortTermMem.SessionOverview(ctx, prefix+id)
	if err != nil {
		return codeStudioConversation{}, err
	}
	if session == nil {
		return codeStudioConversation{}, errCodeStudioNoConversation
	}
	return newCodeStudioConversation(prefix, *session), nil
}

func (h codeStudioHandlers) deleteConversation(w http.ResponseWriter, r *http.Request, prefix, id string) error {
	if _, err := h.findConversation(r.Context(), prefix, id); err != nil {
		return err
	}
	store, session := h.server.ShortTermMem, prefix+id
	if sessionRequestActive(session) {
		return errCodeStudioConversationRunning
	}
	// From here on a new turn waits, and finds the conversation deleted.
	wait, cancel := context.WithTimeout(r.Context(), codeStudioConversationWait)
	release, err := store.LockSessionTurn(wait, session)
	cancel()
	if err != nil {
		if r.Context().Err() == nil {
			err = errCodeStudioConversationRunning
		}
		return err
	}
	defer release()
	// A page that goes away must not leave a half deleted conversation.
	ctx := context.WithoutCancel(r.Context())
	job, err := store.PrepareChatPrivacyDeletion(ctx, session, h.server.currentLongTermMem(), h.server.KG, false)
	if job.DeletionJobID == "" {
		return err
	}
	if err == nil {
		_ = store.ProcessDuePrivacyDeletionJobs(ctx, h.server.currentLongTermMem(), h.server.KG, time.Now().UTC(), 1)
	}
	if current, err := store.GetPrivacyDeletionJob(ctx, job.DeletionJobID); err == nil {
		job = current
	}
	if !job.TranscriptDeleted {
		// Nobody can see the conversation any more, and the job tries again.
		writeCodeStudioCoded(w, http.StatusMultiStatus, map[string]any{"status": "partial", "code": "deletion_incomplete"})
		return nil
	}
	writeJSON(w, map[string]any{"status": "ok"})
	return nil
}

// writeConversationError keeps the text of unknown errors in the log.
func (h codeStudioHandlers) writeConversationError(w http.ResponseWriter, r *http.Request, err error) {
	var coded *codeStudioRemoteError
	if !errors.As(err, &coded) {
		coded = &codeStudioRemoteError{Status: http.StatusInternalServerError, Code: "conversations_failed", Message: "The conversations could not be read or changed."}
		if r.Context().Err() == nil {
			h.codeStudioLogger().Warn("code studio conversation request failed", "route", r.Pattern, "error", err)
		}
	}
	writeCodeStudioRemoteError(w, coded)
}
