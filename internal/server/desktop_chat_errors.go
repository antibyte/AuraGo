package server

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"

	"aurago/internal/budget"
	"aurago/internal/llm"
	"aurago/internal/memory"
)

// How a turn of the desktop chat says that it broke. The text is written for people in the
// language of the interface; the code is what a page can act on.

const (
	desktopTurnFailed     = "turn_failed"
	desktopTurnTimeout    = "turn_timeout"
	desktopTurnBudget     = "ai_budget"
	desktopTurnNoProvider = "ai_provider_unavailable"
)

// errDesktopNoModel is a turn that found no model to ask.
var errDesktopNoModel = errors.New("no language model is configured")

// desktopTurnErrorCode returns the code of a broken turn. A provider that is there but
// refuses the key or the request is turn_failed: its text says what is wrong.
func desktopTurnErrorCode(err error) string {
	var coded *codeStudioRemoteError
	switch {
	case errors.As(err, &coded):
		return coded.Code
	case errors.Is(err, budget.ErrCompletionBudgetBlocked):
		return desktopTurnBudget
	case errors.Is(err, errDesktopNoModel), errors.Is(err, errChosenProviderUnavailable):
		return desktopTurnNoProvider
	case errors.Is(err, context.Canceled):
		return desktopTurnFailed
	case errors.Is(err, context.DeadlineExceeded), llm.ClassifyError(err) == llm.ErrCategoryContextDeadline:
		return desktopTurnTimeout
	}
	return desktopTurnFailed
}

func desktopTurnErrorStatus(err error) int {
	var coded *codeStudioRemoteError
	if errors.As(err, &coded) {
		return coded.Status
	}
	switch code := desktopTurnErrorCode(err); {
	case code == desktopTurnBudget:
		return http.StatusTooManyRequests
	case code == desktopTurnNoProvider, errors.Is(err, memory.ErrSessionDeleted):
		return http.StatusConflict
	case code == desktopTurnTimeout:
		return http.StatusGatewayTimeout
	case errors.Is(err, context.Canceled): // by AuraGo, the page is still there
		return http.StatusServiceUnavailable
	}
	return http.StatusInternalServerError
}

// answerDesktopChatFailure is failDesktopChat for the route without a stream. checkpoint
// is what the broken turn has recorded, or nil.
func (s *Server) answerDesktopChatFailure(w http.ResponseWriter, err error, checkpoint map[string]any) {
	answer := map[string]any{"error": chatCompletionErrorMessage(desktopUILanguage(s), err), "code": desktopTurnErrorCode(err)}
	if checkpoint != nil {
		answer["checkpoint"] = checkpoint
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(desktopTurnErrorStatus(err))
	_ = json.NewEncoder(w).Encode(answer)
}

// desktopTurnStartError gives a turn that could not get its session a code of its own. The
// ID of a deleted conversation is never used again, so the page has to start a new one.
func desktopTurnStartError(chat desktopChatContext, err error) error {
	if errors.Is(err, memory.ErrSessionDeleted) && desktopChatSessionFor(chat) != desktopChatSessionID {
		return &codeStudioRemoteError{Status: http.StatusConflict, Code: "invalid_conversation", Message: "This conversation was deleted."}
	}
	return err
}

// writeDesktopChatFailure ends the stream of a broken turn. The page finds the code in
// llm_stream_done.
func writeDesktopChatFailure(w http.ResponseWriter, sessionID, code, message string) {
	sseWriteData(w, "error_recovery", message)
	payload, _ := json.Marshal(LLMStreamDonePayload{SessionID: sessionID, FinishReason: "error", Error: message, Code: code})
	sseWriteJSON(w, "llm_stream_done", payload)
	sseWriteDone(w)
}

// writeDesktopChatRefusal ends the stream of a turn that never started.
func writeDesktopChatRefusal(w http.ResponseWriter, sessionID string, err error) {
	message := "The request could not be started."
	var coded *codeStudioRemoteError
	if errors.As(err, &coded) {
		message = coded.Message
	}
	writeDesktopChatFailure(w, sessionID, desktopTurnErrorCode(err), message)
}

// failDesktopChat ends the stream with the text and the code of err.
func (s *Server) failDesktopChat(w http.ResponseWriter, sessionID string, err error) {
	writeDesktopChatFailure(w, sessionID, desktopTurnErrorCode(err), chatCompletionErrorMessage(desktopUILanguage(s), err))
}
