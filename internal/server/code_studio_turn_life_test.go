package server

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"aurago/internal/agent"
	"aurago/internal/codehistory"
	"aurago/internal/desktop"

	"github.com/sashabaranov/go-openai"
)

// studioTurnCheckpoint returns the event with the checkpoint and its place among events.
func studioTurnCheckpoint(t *testing.T, events []studioEvent) (map[string]any, int) {
	t.Helper()
	found, at := map[string]any(nil), -1
	for i, e := range events {
		var typed struct {
			Type    string
			Payload map[string]any
		}
		if json.Unmarshal([]byte(e.Raw), &typed) == nil && typed.Type == codeStudioCheckpointEvent {
			if found != nil {
				t.Errorf("a second event about the checkpoint: %s", e.Raw)
			}
			found, at = typed.Payload, i
		}
	}
	return found, at
}

func newStudioChatUndoBench(t *testing.T) (*studioTurnBench, *studioUndoBench) {
	t.Helper()
	b := newStudioTurnBench(t)
	undo := &studioUndoBench{codeStudioHistoryBench: b.codeStudioHistoryBench, ws: codeStudioLocalWorkspaceID, root: ""}
	undo.root = undo.service().Config().WorkspaceDir
	undo.routes()
	return b, undo
}

// Whole chat turns: the agent changes files with its tools, the page hears about the
// checkpoint before the answer ends, and the undo works for both kinds of workspaces.
func TestCodeStudioTurnWithCheckpoint(t *testing.T) {
	b, local := newStudioChatUndoBench(t)
	remote := &studioUndoBench{codeStudioHistoryBench: b.codeStudioHistoryBench, ws: b.one}
	local.put("Documents/a.txt", "before", 0o644)
	if err := b.disk.MkdirAll("/home/dev/one/Documents"); err != nil {
		t.Fatal(err)
	}
	b.putOnDisk("/home/dev/one/Documents/a.txt", "before")
	for _, test := range []struct {
		undo *studioUndoBench
		call func(op, path, content string) openai.ChatCompletionMessage
		read func(path string) string
	}{
		{local, func(op, path, content string) openai.ChatCompletionMessage {
			return studioToolCall("virtual_desktop_files", map[string]any{"operation": op, "path": path, "content": content})
		}, local.read},
		{remote, func(op, path, content string) openai.ChatCompletionMessage {
			return studioToolCall("code_studio_workspace", map[string]any{"operation": op, "path": path, "content": content, "workspace_id": b.one})
		}, func(path string) string {
			return strings.Replace(b.onDisk("/home/dev/one/"+path), "missing", "gone", 1)
		}},
	} {
		id := test.undo.checkpoint(http.StatusCreated, http.MethodPost, "checkpoints", nil).ID
		calls := 0
		b.model.answer = func(context.Context, openai.ChatCompletionRequest) (openai.ChatCompletionMessage, error) {
			switch calls++; calls {
			case 1:
				return test.call("write_file", "Documents/a.txt", "after"), nil
			case 2:
				return test.call("write_file", "Documents/new/b.txt", "new"), nil
			}
			return openai.ChatCompletionMessage{Content: "finished"}, nil
		}
		chat := studioChat(test.undo.ws, "conversation1")
		chat["checkpoint_id"] = id
		events := b.turn(t.Context(), "Change a.txt\nand add b.txt", chat)
		event, at := studioTurnCheckpoint(t, events)
		done := slices.IndexFunc(events, func(e studioEvent) bool { return e.Done })
		if event["id"] != id || event["state"] != "sealed" || event["file_count"] != 2.0 || event["truncated"] != false || event["commands"] != false ||
			event["interrupted"] != false || event["unlisted"] != 0.0 || event["conversation_id"] != "conversation1" || event["label"] != "Change a.txt and add b.txt" || at > done {
			t.Fatalf("event %d of %d: %v", at, done, event)
		}
		if got := test.read("Documents/a.txt") + test.read("Documents/new/b.txt"); got != "afternew" {
			t.Fatalf("after the turn: %q", got)
		}
		c := test.undo.show(id)
		test.undo.expectKinds(c, "modified Documents/a.txt", "created Documents/new/b.txt", "created Documents/new/")
		for _, f := range c.Files {
			if want := map[string]int{"modified": 1, "created": 0}[string(f.Kind)]; f.Added == nil || f.Deleted == nil || *f.Added != 1 || *f.Deleted != want {
				t.Errorf("lines of %s: %v %v", f.Path, f.Added, f.Deleted)
			}
		}
		if list := test.undo.checkpoint(http.StatusOK, http.MethodGet, "checkpoints?path=/workspace/Documents/a.txt&limit=5", nil).Checkpoints; len(list) != 1 || list[0].ID != id ||
			list[0].ConversationID != "conversation1" || list[0].Files != nil || list[0].FileCount != 2 {
			t.Errorf("list = %+v", list)
		}
		if got := test.undo.versions("Documents/a.txt"); !slices.Equal(got, []codehistory.Source{"agent", "baseline"}) {
			t.Errorf("history = %q", got)
		}
		if diff := test.undo.checkpoint(http.StatusOK, http.MethodGet, "checkpoints/"+id+"?path=/workspace/Documents/a.txt", nil); diff.Before != "before" || diff.After != "after" {
			t.Errorf("diff = %+v", diff)
		}
		if undone := test.undo.restore(http.StatusOK, id, false); undone.State != "restored" || len(undone.Failed) > 0 {
			t.Errorf("undo = %+v", undone)
		}
		if got := test.read("Documents/a.txt") + test.read("Documents/new/b.txt"); got != "beforegone" {
			t.Errorf("after the undo: %q", got)
		}

		// The same checkpoint cannot record a second turn.
		if refused, _ := studioEventNamed(b.turn(t.Context(), "Again", chat), "llm_stream_done"); refused.Code != "checkpoint_used" {
			t.Errorf("used again: %+v", refused)
		}
	}
	calls := 0
	b.model.answer = func(context.Context, openai.ChatCompletionRequest) (openai.ChatCompletionMessage, error) {
		calls++
		return openai.ChatCompletionMessage{Content: "finished"}, nil
	}
	foreign := remote.checkpoint(http.StatusCreated, http.MethodPost, "checkpoints", nil).ID
	for name, chat := range map[string]map[string]any{"unknown": studioChat("local", "conversation1"), "of another workspace": studioChat("local", "conversation1"),
		"without Code Studio": {"source": "desktop-chat"}} {
		chat["checkpoint_id"] = foreign
		if name == "unknown" {
			chat["checkpoint_id"] = "cp_never"
		}
		events := b.turn(t.Context(), "Go", chat)
		if refused, _ := studioEventNamed(events, "llm_stream_done"); refused.Code != "checkpoint_not_found" || calls != 0 {
			t.Errorf("%s: %d calls, %+v", name, calls, events)
		}
	}
	remote.checkpoint(http.StatusNotFound, http.MethodGet, "checkpoints/cp_never", nil)
	local.checkpoint(http.StatusNotFound, http.MethodGet, "checkpoints/"+foreign, nil)

	// The route without a stream has the checkpoint in its answer.
	id := local.checkpoint(http.StatusCreated, http.MethodPost, "checkpoints", nil).ID
	chat := studioChat("local", "conversation3")
	chat["checkpoint_id"] = id
	body, _ := json.Marshal(map[string]any{"message": "Hello", "context": chat})
	rec := httptest.NewRecorder()
	handleDesktopChat(b.server).ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/desktop/chat", strings.NewReader(string(body))))
	var answer struct {
		Answer     string
		Checkpoint studioCheckpoint
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &answer); err != nil || answer.Answer != "finished" || answer.Checkpoint.ID != id || answer.Checkpoint.State != "sealed" {
		t.Errorf("answer = %s", rec.Body)
	}
}

// However a turn ends, its checkpoint is complete and can be undone.
func TestCodeStudioAbortedTurnCanBeUndone(t *testing.T) {
	b, undo := newStudioChatUndoBench(t)
	undo.put("Documents/a.txt", "before", 0o644)
	for i, end := range []string{"page closed", "/stop", "model failed"} {
		ctx, cancel := context.WithCancel(t.Context())
		id := undo.checkpoint(http.StatusCreated, http.MethodPost, "checkpoints", nil).ID
		chat := studioChat("local", fmt.Sprintf("conversation%d", i))
		chat["checkpoint_id"] = id
		calls, stopped := 0, make(chan struct{})
		b.model.answer = func(ctx context.Context, _ openai.ChatCompletionRequest) (openai.ChatCompletionMessage, error) {
			if calls++; calls == 1 {
				return studioToolCall("virtual_desktop_files", map[string]any{"operation": "write_file", "path": "Documents/a.txt", "content": "after"}), nil
			}
			switch end {
			case "page closed":
				if c := undo.show(id); c.State != "open" || len(c.Files) != 1 {
					t.Errorf("while the turn runs: %+v", c)
				}
				if c := undo.restore(http.StatusConflict, id, false); c.Code != "checkpoint_running" {
					t.Errorf("undo while the turn runs: %+v", c)
				}
				if c := undo.checkpoint(http.StatusConflict, http.MethodDelete, "checkpoints/"+id, nil); c.Code != "checkpoint_running" {
					t.Errorf("delete while the turn runs: %+v", c)
				}
				cancel()
			case "/stop":
				go func() { defer close(stopped); b.turn(context.Background(), "/stop", chat) }()
			default:
				return openai.ChatCompletionMessage{}, errors.New("the model is gone")
			}
			<-ctx.Done()
			return openai.ChatCompletionMessage{}, ctx.Err()
		}
		b.turn(ctx, "Change it", chat)
		cancel()
		if end == "/stop" {
			<-stopped
		}
		c := undo.show(id)
		undo.expectKinds(c, "modified Documents/a.txt")
		if c.State != "sealed" || c.Interrupted || c.Truncated {
			t.Errorf("%s: %+v", end, c)
		}
		undo.restore(http.StatusOK, id, false)
		if got := undo.read("Documents/a.txt"); got != "before" {
			t.Errorf("%s: after the undo %q", end, got)
		}
	}
}

// A store that hangs delays the record and nothing else. A server that stops in the middle
// of a turn leaves a checkpoint that says so and still undoes what it has.
func TestCodeStudioTurnWithSlowStore(t *testing.T) {
	b := newStudioUndoBench(t)
	svc := b.service()
	b.put("p/a.txt", "a", 0o644)
	b.put("p/b.txt", "b", 0o644)
	ctx, turn := b.begin()
	hang, hanging := make(chan struct{}), make(chan struct{})
	if _, err := b.server.queueCodeStudioHistory(b.ws, false, func(context.Context, *codehistory.Store) error { close(hanging); <-hang; return nil }); err != nil {
		t.Fatal(err)
	}
	<-hanging
	studioMust(t, svc.WriteFile(ctx, "p/a.txt", "agent", desktop.SourceAgent), svc.DeletePath(ctx, "p/b.txt", desktop.SourceAgent))
	patience := codeStudioHistoryReadWait
	codeStudioHistoryReadWait = time.Millisecond
	early := turn.finish(context.Background())
	codeStudioHistoryReadWait = patience
	if early["state"] != codehistory.CheckpointOpen || early["id"] != turn.main.id {
		t.Errorf("while the store hangs: %v", early)
	}
	close(hang)
	<-turn.main.sealed
	c := b.show(turn.main.id)
	b.expectKinds(c, "modified p/a.txt", "deleted p/b.txt")
	if c.State != "sealed" || c.Interrupted || c.Truncated {
		t.Errorf("late, but complete: %+v", c)
	}
	b.restore(http.StatusOK, c.ID, false)
	if b.read("p/a.txt") != "a" || b.read("p/b.txt") != "b" {
		t.Error("the undo is not complete")
	}

	// Something that goes on after the turn is counted.
	studioMust(t, svc.WriteFile(ctx, "p/late.txt", "late", desktop.SourceAgent))
	if late := b.show(c.ID); !late.Truncated || late.Unlisted != 1 {
		t.Errorf("after the end: %+v", late)
	}

	ctx, turn = b.begin()
	studioMust(t, svc.WriteFile(ctx, "p/a.txt", "agent", desktop.SourceAgent))
	b.show(turn.main.id) // waits until it is recorded
	b.server.closeCodeStudioHistory()
	b.put("p/b.txt", "user", 0o644)
	studioMust(t, svc.WriteFile(ctx, "p/b.txt", "agent, not recorded", desktop.SourceAgent))
	if state := turn.finish(context.Background())["state"]; state != codehistory.CheckpointOpen {
		t.Errorf("a turn that outlives the store ends with %v", state)
	}
	<-turn.main.sealed
	b.server.codeStudioHistory = codeStudioHistoryRuntime{} // the server starts again
	c = b.show(turn.main.id)
	b.expectKinds(c, "modified p/a.txt")
	if c.State != "sealed" || !c.Interrupted {
		t.Errorf("after the restart: %+v", c)
	}
	b.restore(http.StatusOK, c.ID, false)
	if b.read("p/a.txt") != "a" {
		t.Error("what was recorded cannot be undone")
	}
}

// The store takes no more files at some point. The files that somebody wrote come first,
// the checkpoint shows the others, and the undo brings back the rest.
func TestCodeStudioCheckpointLimits(t *testing.T) {
	b := newStudioUndoBench(t)
	svc := b.service()
	const files = 520
	for i := range files - 1 {
		b.put(fmt.Sprintf("p/many/node_modules/%03d.txt", i), fmt.Sprintf("content %d", i), 0o644)
	}
	b.put("p/many/zebra.go", "written by the user", 0o644)
	ctx, turn := b.begin()
	start := time.Now()
	studioMust(t, svc.DeletePath(ctx, "p/many", desktop.SourceAgent))
	t.Logf("the agent waited %v for a folder with %d files", time.Since(start).Round(time.Millisecond), files)
	start = time.Now()
	c := b.end(turn)
	t.Logf("recorded %v after the end", time.Since(start).Round(time.Millisecond))
	kept := 0
	for _, f := range c.Files {
		if f.Restorable {
			kept++
		}
	}
	if len(c.Files) != files || kept != codehistory.DefaultLimits().CheckpointFiles || !c.Truncated || c.Unlisted != 0 {
		t.Fatalf("%d files, %d of them kept, truncated %v, unlisted %d", len(c.Files), kept, c.Truncated, c.Unlisted)
	}
	start = time.Now()
	undone := b.restore(http.StatusOK, c.ID, false)
	t.Logf("%d files undone in %v", kept, time.Since(start).Round(time.Millisecond))
	if len(undone.Restored) != kept || len(undone.Failed) != files-kept || b.read("p/many/node_modules/007.txt") != "content 7" || b.read("p/many/zebra.go") != "written by the user" {
		t.Errorf("%d restored, %d failed", len(undone.Restored), len(undone.Failed))
	}
	if got := b.versions("p/many/zebra.go"); !slices.Equal(got, []codehistory.Source{"baseline"}) { // the same content needs no second version
		t.Errorf("history = %q", got)
	}
}

// A checkpoint holds one workspace. What the turn does elsewhere is counted, reaches the
// local history there, and co-agents belong to the turn as well.
func TestCodeStudioTurnBeyondItsWorkspace(t *testing.T) {
	b := newStudioUndoBench(t)
	svc := b.service()
	b.put("p/a.txt", "a", 0o644)
	b.ws = b.one
	ctx, turn := b.begin()
	studioMust(t, svc.WriteFile(ctx, "p/a.txt", "agent", desktop.SourceAgent))
	run := agent.RunConfig{}
	turn.watch(&run)
	studioMust(t, run.ExecutionHooks.BeforeTool(ctx, agent.ToolCall{Action: "virtual_desktop_files"}))
	if c := b.show(turn.main.id); c.Commands {
		t.Error("a file tool counts as a command")
	}
	studioMust(t, run.ExecutionHooks.BeforeTool(ctx, agent.ToolCall{Action: "execute_shell"}))
	c := b.end(turn)
	if len(c.Files) != 0 || !c.Truncated || c.Unlisted != 1 || !c.Commands {
		t.Errorf("checkpoint = %+v", c)
	}
	b.ws = codeStudioLocalWorkspaceID
	if got := b.versions("p/a.txt"); !reflect.DeepEqual(got, []codehistory.Source{"agent", "baseline"}) {
		t.Errorf("history of the other workspace = %q", got)
	}

	_, turn = b.begin()
	coAgent := turn.attach(context.Background())
	studioMust(t, svc.WriteFile(coAgent, "p/a.txt", "co-agent", desktop.SourceAgent))
	c = b.end(turn)
	b.expectKinds(c, "modified p/a.txt")
	if gone := b.send(b.ws, http.MethodDelete, "checkpoints/"+c.ID, nil); gone.Code != http.StatusNoContent || b.read("p/a.txt") != "co-agent" {
		t.Errorf("keep = %d %s", gone.Code, gone.Body)
	}
	b.checkpoint(http.StatusNotFound, http.MethodGet, "checkpoints/"+c.ID, nil)
}
