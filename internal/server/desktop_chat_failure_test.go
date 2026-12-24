package server

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/sashabaranov/go-openai"

	"aurago/internal/tools"
)

func TestDesktopStopBypassesSessionTurnAndQuestion(t *testing.T) {
	for _, stream := range []bool{false, true} {
		t.Run(map[bool]string{false: "json", true: "stream"}[stream], func(t *testing.T) {
			s := newTestDesktopChatServer(t)
			s.Cfg.VirtualDesktop.ReadOnly = true // Cleanup remains available after revocation.
			active, release, err := s.ShortTermMem.BeginSessionTurn(context.Background(), desktopChatSessionID)
			if err != nil {
				t.Fatal(err)
			}
			defer release()
			tools.RegisterQuestion(desktopChatSessionID, &tools.PendingQuestion{Question: "Continue?", AllowFreeText: true})
			defer tools.CancelQuestion(desktopChatSessionID)
			rec := httptest.NewRecorder()
			req := httptest.NewRequest(http.MethodPost, "/api/desktop/chat", bytes.NewBufferString(`{"message":"/stop"}`))
			done := make(chan struct{})
			go func() {
				defer close(done)
				if stream {
					handleDesktopChatStream(s)(rec, req)
				} else {
					handleDesktopChat(s)(rec, req)
				}
			}()
			select {
			case <-done:
			case <-time.After(20 * time.Second):
				t.Fatal("stop waited behind active session")
			}
			if rec.Code != http.StatusOK || active.Err() != context.Canceled || tools.HasPendingQuestion(desktopChatSessionID) {
				t.Fatalf("stop failed: status=%d cancelled=%v pending=%v", rec.Code, active.Err(), tools.HasPendingQuestion(desktopChatSessionID))
			}
		})
	}
}

func TestDesktopPreparationFailureClosesStreamWithError(t *testing.T) {
	s := newTestDesktopChatServer(t) // No LLM client: preparation must fail without a model call.
	rec := httptest.NewRecorder()
	handleDesktopChatStream(s)(rec, httptest.NewRequest(http.MethodPost, "/api/desktop/chat/stream", bytes.NewBufferString(`{"message":"hello"}`)))
	body := rec.Body.String()
	for _, marker := range []string{`"event":"llm_stream_done"`, `"finish_reason":"error"`, `"error":`, "[DONE]"} {
		if !strings.Contains(body, marker) {
			t.Fatalf("missing %s: %s", marker, body)
		}
	}
	if strings.Contains(body, `"event":"final_response"`) {
		t.Fatal("failure replayed an earlier assistant response")
	}
}

// A turn that broke never looks like one that worked, and both routes say the same about it.
func TestDesktopChatFailuresAreTheSameOnBothRoutes(t *testing.T) {
	answer := func(t *testing.T, b *studioTurnBench, chat map[string]any) (int, map[string]any) {
		t.Helper()
		body, _ := json.Marshal(map[string]any{"message": "Go", "context": chat})
		rec, fields := postJSON(t, handleDesktopChat(b.server), "/api/desktop/chat", string(body))
		if strings.Contains(rec.Body.String(), "hunter2") {
			t.Errorf("the answer tells too much: %s", rec.Body)
		}
		return rec.Code, fields
	}
	for _, test := range []struct {
		name    string
		prepare func(b *studioTurnBench, chat map[string]any)
		status  int
		code    string
	}{
		{"no model", func(b *studioTurnBench, _ map[string]any) { b.server.Cfg.LLM.Model, b.server.Cfg.LLM.BaseURL = "", "" }, http.StatusConflict, "ai_provider_unavailable"},
		{"the chosen provider is gone", func(_ *studioTurnBench, chat map[string]any) {
			chat["source"], chat["provider_id"] = "homepage-studio", "gone"
		}, http.StatusConflict, "ai_provider_unavailable"},
		{"the model breaks", func(b *studioTurnBench, _ map[string]any) {
			b.model.answer = func(context.Context, openai.ChatCompletionRequest) (openai.ChatCompletionMessage, error) {
				return openai.ChatCompletionMessage{}, &openai.APIError{HTTPStatusCode: 401, Message: "the key sk-hunter2 is wrong"}
			}
		}, http.StatusInternalServerError, "turn_failed"},
	} {
		t.Run(test.name, func(t *testing.T) {
			b := newStudioTurnBench(t)
			chat := studioChat("local", "conversation1")
			test.prepare(b, chat)
			status, fields := answer(t, b, chat)
			done, _ := studioEventNamed(b.turn(t.Context(), "Go", chat), "llm_stream_done")
			var stream struct{ Error string }
			_ = json.Unmarshal([]byte(done.Raw), &stream)
			if status != test.status || fields["code"] != test.code || fields["error"] == "" || fields["answer"] != nil {
				t.Errorf("answer = %d %v, want %d %s", status, fields, test.status, test.code)
			}
			if done.Code != test.code || stream.Error != fields["error"] {
				t.Errorf("the stream says %s", done.Raw)
			}
		})
	}
	t.Run("with a checkpoint", func(t *testing.T) {
		b, undo := newStudioChatUndoBench(t)
		calls := 0
		b.model.answer = func(context.Context, openai.ChatCompletionRequest) (openai.ChatCompletionMessage, error) {
			if calls++; calls == 1 {
				return studioToolCall("virtual_desktop_files", map[string]any{"operation": "write_file", "path": "Documents/a.txt", "content": "after"}), nil
			}
			return openai.ChatCompletionMessage{}, &openai.APIError{HTTPStatusCode: 401, Message: "the key sk-hunter2 is wrong"}
		}
		chat := studioChat("local", "conversation1")
		chat["checkpoint_id"] = undo.checkpoint(http.StatusCreated, http.MethodPost, "checkpoints", nil).ID
		status, fields := answer(t, b, chat)
		checkpoint, _ := fields["checkpoint"].(map[string]any)
		if status != http.StatusInternalServerError || checkpoint["id"] != chat["checkpoint_id"] || checkpoint["file_count"] != 1.0 {
			t.Errorf("answer = %d %v", status, fields)
		}
	})
	t.Run("ended while it waits for another turn", func(t *testing.T) {
		b := newStudioTurnBench(t)
		chat := studioChat("local", "conversation1")
		_, release, err := b.server.ShortTermMem.BeginSessionTurn(t.Context(), "code-studio:local:conversation1")
		if err != nil {
			t.Fatal(err)
		}
		defer release()
		revoke := func() {
			waitCodeStudioLSP(t, "the admission of the turn", func() bool {
				b.server.codeStudioWork.mu.Lock()
				defer b.server.codeStudioWork.mu.Unlock()
				return len(b.server.codeStudioWork.runs) > 0
			})
			time.Sleep(50 * time.Millisecond) // it waits for the session now
			b.server.revokeDesktopRuns()
		}
		go revoke()
		if status, fields := answer(t, b, chat); status != http.StatusServiceUnavailable || fields["code"] != "turn_failed" {
			t.Errorf("answer = %d %v", status, fields)
		}
		go revoke()
		if done, _ := studioEventNamed(b.turn(t.Context(), "Go", chat), "llm_stream_done"); done.Code != "turn_failed" {
			t.Errorf("the stream says %q", done.Raw)
		}
	})
}
