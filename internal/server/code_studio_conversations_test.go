package server

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"unicode/utf8"

	"github.com/sashabaranov/go-openai"
)

// conversations calls the routes of one workspace.
func (b *studioTurnBench) conversations(want int, code, method, ws, id string) map[string]any {
	b.t.Helper()
	mux := http.NewServeMux()
	mux.HandleFunc("/api/code-studio/conversations", b.handlers.handleConversations)
	mux.HandleFunc("/api/code-studio/conversations/{id}", b.handlers.handleConversation)
	path := "/api/code-studio/conversations"
	if id != "" {
		path += "/" + id
	}
	req := httptest.NewRequest(method, path, nil)
	req.Header.Set(codeStudioWorkspaceHeader, ws)
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	var answer map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &answer); err != nil {
		b.t.Fatalf("%s %s: %d %s", method, path, rec.Code, rec.Body)
	}
	if got, _ := answer["code"].(string); rec.Code != want || got != code {
		b.t.Fatalf("%s %s = %d %s, want %d %q", method, path, rec.Code, rec.Body, want, code)
	}
	return answer
}

func (b *studioTurnBench) conversationIDs(ws string) []string {
	b.t.Helper()
	ids := []string{}
	for _, entry := range b.conversations(200, "", http.MethodGet, ws, "")["conversations"].([]any) {
		ids = append(ids, entry.(map[string]any)["id"].(string))
	}
	return ids
}

// conversationRuns reads from both routes whether somebody works in the conversation.
func (b *studioTurnBench) conversationRuns(ws, id string) bool {
	b.t.Helper()
	runs := b.conversations(200, "", http.MethodGet, ws, id)["running"].(bool)
	for _, item := range b.conversations(200, "", http.MethodGet, ws, "")["conversations"].([]any) {
		if entry := item.(map[string]any); entry["id"] == id && entry["running"] != runs {
			b.t.Errorf("%s in %s: the list says %v, the conversation %v", id, ws, entry["running"], runs)
		}
	}
	return runs
}

func TestCodeStudioConversations(t *testing.T) {
	b := newStudioTurnBench(t)
	if ids := b.conversationIDs("local"); len(ids) != 0 {
		t.Fatalf("conversations before the first one: %v", ids)
	}
	b.model.answer = func(_ context.Context, request openai.ChatCompletionRequest) (openai.ChatCompletionMessage, error) {
		if last := request.Messages[len(request.Messages)-1]; last.Role == openai.ChatMessageRoleTool {
			return openai.ChatCompletionMessage{Content: "<think>hidden thought</think>The file holds one line."}, nil
		}
		return studioToolCall("code_studio_workspace", map[string]any{"operation": "list_files", "path": "", "workspace_id": b.one}), nil
	}
	token := "ghp_" + strings.Repeat("a1", 12)
	question := "Why does\n  this fail with " + token + "? " + strings.Repeat("Please look at every file. ", 9)
	chat := studioChat(b.one, "conversation1")
	chat["attachments"] = []map[string]any{{"kind": "output", "text": "attached marker"}}
	b.turn(t.Context(), question, chat)
	b.model.answer = func(context.Context, openai.ChatCompletionRequest) (openai.ChatCompletionMessage, error) {
		return openai.ChatCompletionMessage{Content: "Yes."}, nil
	}
	b.turn(t.Context(), "Other workspace", studioChat(b.two, "conversation1"))
	b.turn(t.Context(), "Local", studioChat("local", "conversation2"))
	b.turn(t.Context(), "Newer", studioChat(b.one, "conversation10"))
	b.turn(t.Context(), "Shared desktop chat", map[string]any{"source": "desktop-chat"})

	for ws, want := range map[string][]string{b.one: {"conversation10", "conversation1"}, b.two: {"conversation1"}, "local": {"conversation2"}} {
		if got := b.conversationIDs(ws); !slices.Equal(got, want) {
			t.Errorf("%s: %v, want %v", ws, got, want)
		}
	}
	b.turn(t.Context(), "And now?", studioChat(b.one, "conversation1"))
	list := b.conversations(200, "", http.MethodGet, b.one, "")["conversations"].([]any)
	first := list[0].(map[string]any)
	title, _ := first["title"].(string)
	if first["id"] != "conversation1" || first["message_count"] != 4.0 || !strings.HasPrefix(title, "Why does this fail with [redacted]? Please") ||
		utf8.RuneCountInString(title) > 60 || !strings.HasSuffix(first["created_at"].(string), "Z") || !strings.HasSuffix(first["last_active_at"].(string), "Z") || len(first) != 6 || first["running"] != false {
		t.Errorf("entry: %v", first)
	}

	shown := b.conversations(200, "", http.MethodGet, b.one, "conversation1")
	text := studioJSON(t, shown)
	messages := shown["messages"].([]any)
	if shown["id"] != "conversation1" || shown["title"] != title || shown["running"] != false || len(messages) != 4 || strings.Contains(text, "attached marker") || strings.Contains(text, "hidden thought") {
		t.Fatalf("conversation: %s", text)
	}
	before := 0.0
	for i, want := range []string{"user " + question, "assistant The file holds one line.", "user And now?", "assistant Yes."} {
		m := messages[i].(map[string]any)
		if got := m["role"].(string) + " " + m["content"].(string); strings.TrimSpace(got) != strings.TrimSpace(want) || m["timestamp"] == "" || m["id"].(float64) <= before {
			t.Errorf("message %d: %v", i, m)
		}
		before = m["id"].(float64)
	}

	// Another workspace does not know the conversation, for reading and for deleting.
	for _, method := range []string{http.MethodGet, http.MethodDelete} {
		b.conversations(404, "conversation_not_found", method, "local", "conversation1")
		b.conversations(404, "conversation_not_found", method, b.one, "conversation2")
		b.conversations(404, "conversation_not_found", method, b.one, "never12345")
		b.conversations(404, "conversation_not_found", method, b.one, "conversation%25")
		b.conversations(404, "workspace_not_found", method, "ws_unknown1", "conversation1")
	}
}

func TestCodeStudioConversationDelete(t *testing.T) {
	b, undo := newStudioChatUndoBench(t)
	entered, leave := make(chan struct{}), make(chan struct{})
	b.model.answer = func(ctx context.Context, _ openai.ChatCompletionRequest) (openai.ChatCompletionMessage, error) {
		close(entered)
		select {
		case <-leave:
		case <-ctx.Done():
		}
		return openai.ChatCompletionMessage{Content: "finished"}, ctx.Err()
	}
	chat := studioChat("local", "conversation1")
	checkpoint := undo.checkpoint(http.StatusCreated, http.MethodPost, "checkpoints", nil).ID
	chat["checkpoint_id"] = checkpoint
	done := make(chan []studioEvent)
	go func() { done <- b.turn(context.Background(), "Remember marmalade", chat) }()
	<-entered
	b.conversations(409, "conversation_running", http.MethodDelete, "local", "conversation1")
	// Every page learns that somebody works in it, and only in it.
	if !b.conversationRuns("local", "conversation1") {
		t.Error("the conversation of a turn that works is not called running")
	}
	close(leave)
	if end, _ := studioEventNamed(<-done, "llm_stream_done"); end.Code != "" {
		t.Fatalf("the refused deletion broke the turn: %+v", end)
	}
	b.model.answer = func(context.Context, openai.ChatCompletionRequest) (openai.ChatCompletionMessage, error) {
		return openai.ChatCompletionMessage{Content: "finished"}, nil
	}
	b.turn(t.Context(), "Other", studioChat("local", "conversation2"))
	b.turn(t.Context(), "Other", studioChat(b.one, "conversation1"))
	release := lockSessionRequest("code-studio:" + b.one + ":conversation1")
	if b.conversationRuns("local", "conversation1") || b.conversationRuns("local", "conversation2") || !b.conversationRuns(b.one, "conversation1") {
		t.Error("a turn in another workspace counts here, or not there")
	}
	release()

	b.conversations(200, "", http.MethodDelete, "local", "conversation1")
	b.conversations(404, "conversation_not_found", http.MethodGet, "local", "conversation1")
	b.conversations(404, "conversation_not_found", http.MethodDelete, "local", "conversation1")
	if ids := b.conversationIDs("local"); !slices.Equal(ids, []string{"conversation2"}) {
		t.Errorf("left: %v", ids)
	}
	if ids := b.conversationIDs(b.one); !slices.Equal(ids, []string{"conversation1"}) {
		t.Errorf("the same ID in another workspace: %v", ids)
	}
	if messages, err := b.server.ShortTermMem.GetSessionMessages("code-studio:local:conversation1"); err != nil || len(messages) != 0 {
		t.Errorf("messages: %v, %v", messages, err)
	}
	// Its checkpoint is the only way back for the files and stays.
	if c := undo.show(checkpoint); c.ConversationID != "conversation1" || c.State != "sealed" {
		t.Errorf("checkpoint: %+v", c)
	}
	// A page that still shows the conversation learns that it needs a new one.
	calls := len(b.model.requests)
	if end, _ := studioEventNamed(b.turn(t.Context(), "Go on", studioChat("local", "conversation1")), "llm_stream_done"); end.Code != "invalid_conversation" || len(b.model.requests) != calls {
		t.Errorf("a turn in the deleted conversation: %+v", end)
	}
}

func TestCodeStudioConversationsWithoutTheStore(t *testing.T) {
	b := newStudioTurnBench(t)
	b.server.ShortTermMem = nil
	b.conversations(503, "conversations_unavailable", http.MethodGet, "local", "")
	b.conversations(503, "conversations_unavailable", http.MethodDelete, "local", "conversation1")
}
