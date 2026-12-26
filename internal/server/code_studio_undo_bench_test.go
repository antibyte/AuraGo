package server

import (
	"context"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"aurago/internal/codehistory"
	"aurago/internal/desktop"
)

// The answers of the checkpoints must not depend on the speed of the machine.
func init() {
	codeStudioTurnClaimWait, codeStudioTurnSealPause = 5*time.Minute, time.Millisecond
	codeStudioSnapshotTakeLimit, codeStudioSnapshotCompareLimit = 5*time.Minute, 5*time.Minute
}

// studioUndoBench runs agent turns in a real folder and undoes them through the routes.
type studioUndoBench struct {
	*codeStudioHistoryBench
	ws   string
	root string // of the workspace on this computer
}

// newStudioUndoBench uses the local workspace.
func newStudioUndoBench(t *testing.T) *studioUndoBench {
	t.Helper()
	b := &studioUndoBench{codeStudioHistoryBench: newCodeStudioHistoryBench(t), ws: codeStudioLocalWorkspaceID}
	svc, _, err := b.server.getDesktopService(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	b.root = svc.Config().WorkspaceDir
	b.routes()
	return b
}

func (b *studioUndoBench) routes() {
	b.mux.HandleFunc("/api/code-studio/checkpoints", b.handlers.handleCheckpoints)
	b.mux.HandleFunc("/api/code-studio/checkpoints/{id}", b.handlers.handleCheckpoint)
	b.mux.HandleFunc("/api/code-studio/checkpoints/{id}/restore", b.handlers.handleCheckpointRestore)
}

func (b *studioUndoBench) service() *desktop.Service {
	b.t.Helper()
	svc, _, err := b.server.getDesktopService(b.t.Context())
	if err != nil {
		b.t.Fatal(err)
	}
	return svc
}

func (b *studioUndoBench) path(rel string) string {
	return filepath.Join(b.root, filepath.FromSlash(rel))
}

// put writes a file past every hook, as another program would.
func (b *studioUndoBench) put(rel, content string, mode os.FileMode) {
	b.t.Helper()
	if err := os.MkdirAll(filepath.Dir(b.path(rel)), 0o755); err != nil {
		b.t.Fatal(err)
	}
	if err := os.WriteFile(b.path(rel), []byte(content), mode); err != nil {
		b.t.Fatal(err)
	}
	if err := os.Chmod(b.path(rel), mode); err != nil {
		b.t.Fatal(err)
	}
}

func (b *studioUndoBench) read(rel string) string {
	b.t.Helper()
	data, err := os.ReadFile(b.path(rel))
	if os.IsNotExist(err) {
		return "gone"
	}
	if err != nil {
		b.t.Fatal(err)
	}
	return string(data)
}

type studioCheckpoint struct {
	Code, Error, ID, State, Label, Kind, Before, After string
	Commands, Truncated, Interrupted, Compared         bool
	Unlisted                                           int
	FileCount                                          int    `json:"file_count"`
	ConversationID                                     string `json:"conversation_id"`
	Files                                              []codeStudioCheckpointEntry
	Folders                                            []codeStudioCheckpointFolder
	Checkpoints                                        []studioCheckpoint
	Conflicts, Restored                                []string
	Failed                                             []codeStudioUndoFailure
	KeptFolders                                        []string `json:"kept_folders"`
	Kept                                               []codeStudioKeptFile
	NotKept                                            codeStudioNotKept `json:"not_kept"`
}

func (b *studioUndoBench) checkpoint(want int, method, path string, body any) studioCheckpoint {
	b.t.Helper()
	var answer studioCheckpoint
	b.ask(want, b.ws, method, path, body, &answer)
	return answer
}

// begin starts a turn with a checkpoint, the way the chat routes do.
func (b *studioUndoBench) begin() (context.Context, *codeStudioTurn) {
	b.t.Helper()
	id := b.checkpoint(http.StatusCreated, http.MethodPost, "checkpoints", nil).ID
	ctx, turn, err := b.server.beginCodeStudioTurn(b.t.Context(), desktopChatContext{Source: "code-studio", WorkspaceID: b.ws,
		ConversationID: "conversation1", CheckpointID: id}, "Please change\nthis.")
	if err != nil {
		b.t.Fatal(err)
	}
	return ctx, turn
}

// end ends a turn and returns its checkpoint.
func (b *studioUndoBench) end(turn *codeStudioTurn) studioCheckpoint {
	b.t.Helper()
	summary := turn.finish(context.Background())
	<-turn.main.sealed // a slow disk can take longer than an answer waits
	c := b.show(turn.main.id)
	if c.State != "sealed" || summary["state"] != codehistory.CheckpointSealed && summary["state"] != codehistory.CheckpointOpen {
		b.t.Fatalf("the turn ended with %v, the checkpoint is %s", summary, c.State)
	}
	return c
}

func (b *studioUndoBench) show(id string) studioCheckpoint {
	b.t.Helper()
	return b.checkpoint(http.StatusOK, http.MethodGet, "checkpoints/"+id, nil)
}

func (b *studioUndoBench) restore(want int, id string, force bool, paths ...string) studioCheckpoint {
	b.t.Helper()
	body := map[string]any{"force": force}
	if len(paths) > 0 {
		body["paths"] = paths
	}
	return b.checkpoint(want, http.MethodPost, "checkpoints/"+id+"/restore", body)
}

// kinds lists what the turn did, as "kind path" or "moved from > path". Folders end with /.
func (c studioCheckpoint) kinds() []string {
	list := []string{}
	for _, f := range c.Files {
		name := string(f.Kind) + " " + f.Path
		if f.From != "" {
			name = string(f.Kind) + " " + f.From + " > " + f.Path
		}
		list = append(list, strings.ReplaceAll(name, codeStudioWorkspaceRoot+"/", ""))
	}
	for _, f := range c.Folders {
		list = append(list, string(f.Kind)+" "+strings.TrimPrefix(f.Path, codeStudioWorkspaceRoot+"/")+"/")
	}
	slices.Sort(list)
	return list
}

func (b *studioUndoBench) expectKinds(c studioCheckpoint, want ...string) {
	b.t.Helper()
	if want == nil {
		want = []string{}
	}
	slices.Sort(want)
	if got := c.kinds(); !reflect.DeepEqual(got, want) {
		b.t.Errorf("the turn did %q, want %q", got, want)
	}
}

// versions returns the sources of the local history of a file, newest first.
func (b *studioUndoBench) versions(rel string) []codehistory.Source {
	b.t.Helper()
	var sources []codehistory.Source
	for _, v := range b.call(http.StatusOK, b.ws, http.MethodGet, "history?path=/workspace/"+rel, nil).Versions {
		sources = append(sources, v.Source)
	}
	return sources
}

// studioLog collects a log that several goroutines write.
type studioLog struct {
	mu   sync.Mutex
	text strings.Builder
}

func (l *studioLog) Write(p []byte) (int, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.text.Write(p)
}

func (l *studioLog) String() string {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.text.String()
}

func (b *studioUndoBench) captureLog() *studioLog {
	log := &studioLog{}
	b.server.Logger = slog.New(slog.NewTextHandler(log, &slog.HandlerOptions{Level: slog.LevelDebug}))
	return log
}

func studioMust(t *testing.T, errs ...error) {
	t.Helper()
	for _, err := range errs {
		if err != nil {
			t.Fatal(err)
		}
	}
}
