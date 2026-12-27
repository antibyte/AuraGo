package server

import (
	"archive/zip"
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"aurago/internal/codehistory"
	"aurago/internal/config"
	"aurago/internal/desktop"

	"github.com/pkg/sftp"
)

// The answers of the history must not depend on the speed of the machine.
func init() {
	codeStudioHistoryReadWait, codeStudioHistoryShutdown = time.Minute, time.Minute
	codeStudioHistoryJobLimit, codeStudioKeepWait = 10*time.Minute, 10*time.Minute
}

// codeStudioHistoryBench drives the routes against two SSH workspaces on a real SFTP
// server.
type codeStudioHistoryBench struct {
	t        *testing.T
	server   *Server
	handlers codeStudioHandlers
	mux      *http.ServeMux
	disk     *sftp.Client
	fixture  *codeStudioSSHFixture
	one, two string // workspace ids; their roots are /home/dev/one and /home/dev/two
}

func newCodeStudioHistoryBench(t *testing.T) *codeStudioHistoryBench {
	t.Helper()
	f := startCodeStudioSSHFixture(t)
	s, _ := codeStudioRemoteTestServer(t, f)
	remote := newCodeStudioRemote(f.testDial(t), slog.Default())
	t.Cleanup(remote.pool.closeAll)
	b := &codeStudioHistoryBench{t: t, server: s, disk: f.adminSFTP(t), fixture: f, mux: http.NewServeMux(),
		handlers: codeStudioHandlers{server: s, docker: &recordingCodeStudioDockerAPI{}, remote: remote}}
	workspaces, err := b.handlers.workspaceStore(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	for root, id := range map[string]*string{"/home/dev/one": &b.one, "/home/dev/two": &b.two} {
		if err := b.disk.MkdirAll(root); err != nil {
			t.Fatal(err)
		}
		rec, err := workspaces.Upsert(t.Context(), "dev1", root, "", nil)
		if err != nil {
			t.Fatal(err)
		}
		*id = rec.ID
	}
	b.mux.HandleFunc("/api/code-studio/file", b.handlers.handleFile)
	b.mux.HandleFunc("/api/code-studio/history", b.handlers.handleHistory)
	b.mux.HandleFunc("/api/code-studio/history/{id}", b.handlers.handleHistoryVersion)
	b.mux.HandleFunc("/api/code-studio/history/restore", b.handlers.handleHistoryRestore)
	b.mux.HandleFunc("/api/code-studio/workspaces/", b.handlers.handleWorkspaceItem)
	return b
}

type codeStudioHistoryAnswer struct {
	Code       string
	Content    string
	Binary     bool
	Size       int64
	Limit      int64
	Sha        string
	CurrentSHA string `json:"current_sha"`
	Kept       any    // false or true after a conflict, a list after a delete
	Reason     string // why a conflict keeps nothing
	Error      string
	Enabled    bool
	Skipped    string
	Source     string
	Deleted    int
	Versions   []codehistory.Version
	Items      []codehistory.RecoveryItem
}

func (b *codeStudioHistoryBench) call(want int, ws, method, path string, body any) codeStudioHistoryAnswer {
	b.t.Helper()
	var answer codeStudioHistoryAnswer
	b.ask(want, ws, method, path, body, &answer)
	return answer
}

func (b *codeStudioHistoryBench) ask(want int, ws, method, path string, body, answer any) {
	b.t.Helper()
	rec := b.send(ws, method, path, body)
	if rec.Code != want {
		b.t.Fatalf("%s %s = %d %s, want %d", method, path, rec.Code, rec.Body, want)
	}
	if err := json.Unmarshal(rec.Body.Bytes(), answer); err != nil {
		b.t.Fatalf("%s %s: %v in %s", method, path, err, rec.Body)
	}
}

func (b *codeStudioHistoryBench) send(ws, method, path string, body any) *httptest.ResponseRecorder {
	var payload io.Reader
	if body != nil {
		raw, _ := json.Marshal(body)
		payload = bytes.NewReader(raw)
	}
	req := httptest.NewRequest(method, "/api/code-studio/"+path, payload)
	req.Header.Set("Origin", "http://"+req.Host)
	req.Header.Set(codeStudioWorkspaceHeader, ws)
	rec := httptest.NewRecorder()
	b.mux.ServeHTTP(rec, req)
	return rec
}

func (b *codeStudioHistoryBench) save(path, content string) codeStudioHistoryAnswer {
	b.t.Helper()
	return b.call(http.StatusOK, b.one, http.MethodPut, "file", map[string]any{"path": path, "content": content})
}

// settle waits until the changes so far are in the store. The routes wait for a limited
// time only, which a busy machine can exceed.
func (b *codeStudioHistoryBench) settle() {
	b.t.Helper()
	job, err := b.server.queueCodeStudioHistory(b.one, false, func(context.Context, *codehistory.Store) error { return nil })
	if err != nil {
		b.t.Fatal(err)
	}
	<-job.done
}

func (b *codeStudioHistoryBench) history(path string, sources ...string) codeStudioHistoryAnswer {
	b.t.Helper()
	b.settle()
	answer := b.call(http.StatusOK, b.one, http.MethodGet, "history?path="+url.QueryEscape(path), nil)
	got := []string{}
	for _, v := range answer.Versions {
		got = append(got, string(v.Source))
	}
	if !slices.Equal(got, append([]string{}, sources...)) {
		b.t.Fatalf("history of %s = %v, want %v", path, got, sources)
	}
	return answer
}

func (b *codeStudioHistoryBench) onDisk(path string) string {
	b.t.Helper()
	f, err := b.disk.Open(path)
	if err != nil {
		return "missing"
	}
	defer f.Close()
	data, err := io.ReadAll(f)
	if err != nil {
		b.t.Fatal(err)
	}
	return string(data)
}

func (b *codeStudioHistoryBench) putOnDisk(path, content string) {
	b.t.Helper()
	f, err := b.disk.Create(path)
	if err != nil {
		b.t.Fatal(err)
	}
	defer f.Close()
	if _, err := io.WriteString(f, content); err != nil {
		b.t.Fatal(err)
	}
}

func TestCodeStudioHistoryRoutes(t *testing.T) {
	b := newCodeStudioHistoryBench(t)
	const file, disk = "/workspace/main.go", "/home/dev/one/main.go"
	b.putOnDisk(disk, "from outside")
	opened := b.call(http.StatusOK, b.one, http.MethodGet, "file?path="+file, nil)
	if opened.Content != "from outside" || opened.Binary || opened.Size != 12 || opened.Sha != codehistory.SHA256([]byte("from outside")) {
		t.Fatalf("file = %+v", opened)
	}

	b.save(file, "first")
	saved := b.save(file, "second")
	list := b.history(file, "save", "baseline")
	if !list.Enabled || list.Skipped != "" || list.Versions[0].SHA != saved.Sha {
		t.Fatalf("history = %+v", list)
	}
	found := b.call(http.StatusOK, b.one, http.MethodGet, "history?recovery=MAIN.GO", nil)
	if len(found.Items) != 2 || found.Items[0].Path != file || found.Items[0].Kind != "history" {
		t.Fatalf("recovery results %+v", found.Items)
	}
	if len(b.call(http.StatusOK, b.two, http.MethodGet, "history?recovery=", nil).Items) != 0 ||
		len(b.call(http.StatusOK, b.one, http.MethodGet, "history?recovery=unrelated", nil).Items) != 0 {
		t.Fatal("recovery ignored workspace or query")
	}
	baseline := list.Versions[1].ID
	if v := b.call(http.StatusOK, b.one, http.MethodGet, "history/"+baseline, nil); v.Content != "from outside" || v.Source != "baseline" {
		t.Fatalf("version = %+v", v)
	}

	// A version belongs to its workspace, also when its id is known.
	restore := func(want int, ws, id, sha string) codeStudioHistoryAnswer {
		t.Helper()
		return b.call(want, ws, http.MethodPost, "history/restore", map[string]string{"id": id, "expected_sha": sha})
	}
	for _, code := range []string{
		b.call(http.StatusNotFound, b.two, http.MethodGet, "history/"+baseline, nil).Code,
		b.call(http.StatusNotFound, codeStudioLocalWorkspaceID, http.MethodGet, "history/"+baseline, nil).Code,
		b.call(http.StatusNotFound, b.one, http.MethodGet, "history/unknown", nil).Code,
		restore(http.StatusNotFound, b.two, baseline, "").Code,
	} {
		if code != "history_not_found" {
			t.Fatalf("code = %q", code)
		}
	}
	if other := b.call(http.StatusOK, b.two, http.MethodGet, "history?path="+file, nil); len(other.Versions) != 0 {
		t.Fatalf("another workspace shows %+v", other.Versions)
	}

	// Restoring needs the state the user has seen, and keeps what it replaces.
	b.putOnDisk(disk, "changed by git")
	conflict := restore(http.StatusConflict, b.one, baseline, saved.Sha)
	if conflict.Code != "history_file_changed" || conflict.CurrentSHA != codehistory.SHA256([]byte("changed by git")) || b.onDisk(disk) != "changed by git" {
		t.Fatalf("conflict = %+v, on disk %q", conflict, b.onDisk(disk))
	}
	restored := restore(http.StatusOK, b.one, baseline, conflict.CurrentSHA)
	if b.onDisk(disk) != "from outside" || restored.Sha != opened.Sha {
		t.Fatalf("restored = %+v, on disk %q", restored, b.onDisk(disk))
	}
	list = b.history(file, "restore", "baseline", "save", "baseline")
	if _, err := time.Parse(time.RFC3339, list.Versions[0].Label); err != nil {
		t.Fatalf("label = %q", list.Versions[0].Label)
	}

	// The history follows a renamed folder and outlives a deleted file.
	b.save("/workspace/src/a.go", "a")
	b.call(http.StatusOK, b.one, http.MethodPatch, "file", map[string]string{"old_path": "/workspace/src", "new_path": "/workspace/lib"})
	b.history("/workspace/src/a.go")
	kept := b.history("/workspace/lib/a.go", "save").Versions[0]
	b.call(http.StatusOK, b.one, http.MethodDelete, "file?path=/workspace/lib/a.go", nil)
	if b.onDisk("/home/dev/one/lib/a.go") != "missing" {
		t.Fatal("the file was not deleted")
	}
	b.history("/workspace/lib/a.go", "baseline", "save") // what the delete promises has a version of its own
	restore(http.StatusOK, b.one, kept.ID, "")
	if got := b.onDisk("/home/dev/one/lib/a.go"); got != "a" {
		t.Fatalf("the deleted file came back as %q", got)
	}
	if again := restore(http.StatusConflict, b.one, kept.ID, ""); again.CurrentSHA != kept.SHA {
		t.Fatalf("restoring over a file nobody expected = %+v", again)
	}

	// Moving onto a file, or deleting one, that has no versions keeps its content.
	b.putOnDisk("/home/dev/one/target.go", "target")
	b.save("/workspace/source.go", "source")
	b.call(http.StatusOK, b.one, http.MethodPatch, "file", map[string]any{"old_path": "/workspace/source.go", "new_path": "/workspace/target.go", "replace": true})
	if got := b.history("/workspace/target.go", "save", "baseline").Versions[1].SHA; got != codehistory.SHA256([]byte("target")) {
		t.Fatal("the replaced file is not in the history")
	}
	b.putOnDisk("/home/dev/one/gone.go", "gone")
	b.call(http.StatusOK, b.one, http.MethodDelete, "file?path=/workspace/gone.go", nil)
	b.history("/workspace/gone.go", "baseline")

	// Secrets are named, never stored.
	b.putOnDisk("/home/dev/one/.env", "KEY=old")
	b.save("/workspace/.env", "KEY=new")
	if env := b.history("/workspace/.env"); env.Skipped != "secret" {
		t.Fatalf("history of .env = %+v", env)
	}
}

func TestCodeStudioHistoryAgentSwitchAndRemoval(t *testing.T) {
	b := newCodeStudioHistoryBench(t)
	const file = "/workspace/main.go"
	b.putOnDisk("/home/dev/one/main.go", "mine")
	agent, err := (codeStudioAgentWorkspaces{s: b.server}).Workspace(t.Context(), b.one)
	if err != nil {
		t.Fatal(err)
	}
	direct := agent.(codeStudioAgentWorkspace)
	if direct.backend, err = b.handlers.codeStudioBackendByID(t.Context(), b.one); err != nil { // dials the test server
		t.Fatal(err)
	}
	if err := direct.Write(t.Context(), file, []byte("by the agent")); err != nil {
		t.Fatal(err)
	}
	list := b.history(file, "agent", "baseline")
	if list.Versions[1].SHA != codehistory.SHA256([]byte("mine")) {
		t.Fatalf("the content before the agent is not in the history: %+v", list)
	}

	svc, _, err := b.server.getDesktopService(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if err := svc.SetSetting(t.Context(), desktop.CodeStudioHistorySetting, "false", "test"); err != nil {
		t.Fatal(err)
	}
	b.save(file, "private")
	b.save("/workspace/new.go", "private")
	if list := b.history(file, "agent", "baseline"); list.Enabled {
		t.Fatal("the switch is not in the answer")
	}
	b.history("/workspace/new.go")
	if err := svc.SetSetting(t.Context(), desktop.CodeStudioHistorySetting, "true", "test"); err != nil {
		t.Fatal(err)
	}

	b.save("/workspace/new.go", "public")
	b.history("/workspace/new.go", "save", "baseline")
	for _, path := range []string{"history?path=", "history?path=/workspace", "history?path=/etc/passwd"} {
		for _, method := range []string{http.MethodGet, http.MethodDelete} {
			if got := b.call(http.StatusBadRequest, b.one, method, path, nil); got.Code != "invalid_path" {
				t.Fatalf("%s %s = %+v", method, path, got)
			}
		}
	}
	if got := b.call(http.StatusOK, b.one, http.MethodDelete, "history?path="+file, nil); got.Deleted != 2 {
		t.Fatalf("deleted = %+v", got)
	}
	b.history(file)
	b.history("/workspace/new.go", "save", "baseline")
	b.call(http.StatusOK, b.one, http.MethodDelete, "history", nil)
	b.history("/workspace/new.go")

	b.save(file, "last")
	store, err := b.server.codeStudioHistoryStore(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	b.call(http.StatusOK, b.one, http.MethodDelete, "workspaces/"+b.one, nil)
	b.settle()
	if left, err := store.Workspaces(t.Context()); err != nil || len(left) != 0 {
		t.Fatalf("the removed workspace left %v, %v", left, err)
	}

	// What a crash during the removal leaves behind goes with the next clean-up.
	for _, ws := range []string{b.one, b.two} {
		if _, _, err := store.Record(t.Context(), codehistory.NewVersion{Workspace: ws, Path: file, Content: []byte("x"), Source: codehistory.SourceSave}); err != nil {
			t.Fatal(err)
		}
	}
	b.server.pruneCodeStudioHistory(t.Context(), store)
	if left, err := store.Workspaces(t.Context()); err != nil || !slices.Equal(left, []string{b.two}) {
		t.Fatalf("after the clean-up: %v, %v", left, err)
	}
}

func TestCodeStudioFileBinaryAndTooLarge(t *testing.T) {
	b := newCodeStudioHistoryBench(t)
	b.putOnDisk("/home/dev/one/logo.png", "\x89PNG\x00\x01")
	if got := b.call(http.StatusOK, b.one, http.MethodGet, "file?path=/workspace/logo.png", nil); !got.Binary || got.Content != "" || got.Size != 6 {
		t.Fatalf("binary file = %+v", got)
	}
	const limit = 1 << 20
	b.putOnDisk("/home/dev/one/big.txt", strings.Repeat("x", limit+1))
	for _, got := range []codeStudioHistoryAnswer{
		b.call(http.StatusRequestEntityTooLarge, b.one, http.MethodGet, "file?path=/workspace/big.txt", nil),
		b.call(http.StatusRequestEntityTooLarge, b.one, http.MethodPut, "file", map[string]string{"path": "/workspace/a.txt", "content": strings.Repeat("x", limit+1)}),
	} {
		if got.Code != "file_too_large" || got.Size != limit+1 || got.Limit != limit {
			t.Fatalf("too large = %+v", got)
		}
	}
	for text, want := range map[string]bool{
		"[Errno 2] No such file or directory: 'a.go'":        true, // managed runtime
		"/workspace/a.go: no such file or directory":         true, // SFTP
		"[Errno 13] Permission denied: 'a.go'":               false,
		"docker exec: the container code-1 is not running\n": false,
	} {
		if codeStudioFileMissing(codeStudioBadRequest(text)) != want {
			t.Errorf("missing file from %q, want %v", text, want)
		}
	}
}

// A history that hangs or cannot be opened must not be noticed by a save.
func TestCodeStudioSavesWithoutHistory(t *testing.T) {
	b := newCodeStudioHistoryBench(t)
	var log bytes.Buffer
	b.server.Logger = slog.New(slog.NewTextHandler(&log, nil))
	b.save("/workspace/a.go", "0")
	for range 3 { // a full disk: reading works, recording does not
		if _, err := b.server.queueCodeStudioHistory(b.one, true, func(context.Context, *codehistory.Store) error { return errors.New("disk full") }); err != nil {
			t.Fatal(err)
		}
		b.history("/workspace/a.go", "save")
	}
	if n := strings.Count(log.String(), "does not record"); n != 1 {
		t.Fatalf("the failure was logged %d times:\n%s", n, log.String())
	}
	hanging := make(chan struct{})
	if _, err := b.server.queueCodeStudioHistory(b.one, false, func(context.Context, *codehistory.Store) error { <-hanging; return nil }); err != nil {
		t.Fatal(err)
	}
	b.save("/workspace/a.go", "1") // waits once
	if !b.server.codeStudioHistory.waitPause.active() {
		t.Fatal("the next save waits again")
	}
	refused := 0
	for range codeStudioHistoryQueued + 5 {
		if _, err := b.server.queueCodeStudioHistory(b.one, true, func(context.Context, *codehistory.Store) error { return nil }); err != nil {
			refused++
		}
	}
	if refused != 7 { // the save above and what it replaced are waiting as well
		t.Fatalf("%d versions were refused", refused)
	}
	b.putOnDisk("/home/dev/one/c.go", "from outside")
	if got := b.saveExpecting(http.StatusConflict, "/workspace/c.go", "mine", codehistory.SHA256(nil)); got.Kept != false {
		t.Fatalf("content that was refused counts as kept: %+v", got)
	}
	close(hanging)
	if got := b.history("/workspace/a.go", "save").Versions[0].SHA; got != codehistory.SHA256([]byte("1")) {
		t.Fatal("the save during the hang was not recorded afterwards")
	}

	// The shutdown records what waits and refuses the rest.
	b.server.recordAtShutdown(t, b.one)

	broken := newCodeStudioHistoryBench(t)
	log.Reset()
	broken.server.Logger = slog.New(slog.NewTextHandler(&log, nil))
	if err := os.WriteFile(codeStudioHistoryDir(broken.server.Cfg.Directories.DataDir), []byte("a file, not a folder"), 0o600); err != nil {
		t.Fatal(err)
	}
	broken.save("/workspace/a.go", "1")
	broken.save("/workspace/a.go", "2")
	if got := broken.onDisk("/home/dev/one/a.go"); got != "2" {
		t.Fatalf("on disk %q", got)
	}
	if got := broken.call(http.StatusServiceUnavailable, broken.one, http.MethodGet, "history?path=/workspace/a.go", nil); got.Code != "history_unavailable" {
		t.Fatalf("history = %+v", got)
	}
	if n := strings.Count(log.String(), "does not record"); n != 1 {
		t.Fatalf("the failure was logged %d times:\n%s", n, log.String())
	}
}

func (s *Server) recordAtShutdown(t *testing.T, ws string) {
	t.Helper()
	h := codeStudioHandlers{server: s}
	h.recordCodeStudioFile(t.Context(), ws, codehistory.NewVersion{Path: "/workspace/late.go", Content: []byte("late"), Source: codehistory.SourceSave}, 0)
	s.closeCodeStudioHistory()
	if _, err := s.queueCodeStudioHistory(ws, false, nil); err == nil {
		t.Fatal("a change was accepted after the shutdown")
	}
	store, err := codehistory.Open(codeStudioHistoryDir(s.Cfg.Directories.DataDir), nil)
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()
	if versions, _, err := store.List(t.Context(), ws, "/workspace/late.go", 0); err != nil || len(versions) != 1 {
		t.Fatalf("the last save is not in the history: %v, %v", versions, err)
	}
}

// database opens the database of the history next to the store.
func (b *codeStudioHistoryBench) database() *sql.DB {
	b.t.Helper()
	db, err := sql.Open("sqlite", filepath.Join(codeStudioHistoryDir(b.server.Cfg.Directories.DataDir), "history.db"))
	if err != nil {
		b.t.Fatal(err)
	}
	b.t.Cleanup(func() { _ = db.Close() })
	return db
}

// When a job is finished, its versions survive a power failure. A save that changes nothing
// needs no sync.
func TestCodeStudioHistoryJobSyncsItsVersions(t *testing.T) {
	b := newCodeStudioHistoryBench(t)
	syncsAfter := func(content string) (n int) {
		job := b.handlers.queueCodeStudioVersion(b.one, codehistory.NewVersion{Path: "/workspace/a.go", Content: []byte(content), Source: codehistory.SourceSave}, nil)
		<-job.done
		if err := errors.Join(job.err, b.database().QueryRow(`SELECT count FROM syncs`).Scan(&n)); err != nil {
			t.Fatal(err)
		}
		return n
	}
	if one, two, same := syncsAfter("one"), syncsAfter("two"), syncsAfter("two"); one != 1 || two != 2 || same != 2 {
		t.Fatalf("%d, %d and %d syncs", one, two, same)
	}
}

// vectordb_dir may be data_dir. Checkpoints can hold secrets, so the store stays out.
func TestBackupSkipsTheCodeStudioHistory(t *testing.T) {
	root := t.TempDir()
	cfg := &config.Config{ConfigPath: filepath.Join(root, "config.yaml")}
	cfg.Directories.DataDir = filepath.Join(root, "data")
	cfg.Directories.VectorDBDir = cfg.Directories.DataDir
	cfg.Directories.PromptsDir = filepath.Join(root, "prompts")
	cfg.Directories.SkillsDir = filepath.Join(root, "skills")
	cfg.Directories.ToolsDir = filepath.Join(root, "tools")
	cfg.Directories.WorkspaceDir = filepath.Join(root, "workdir")
	store := codeStudioHistoryDir(cfg.Directories.DataDir)
	if err := os.MkdirAll(filepath.Join(store, "blobs", "ab"), 0o700); err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{cfg.ConfigPath, filepath.Join(store, "history.db"), filepath.Join(store, "blobs", "ab", "ab.gz"), filepath.Join(cfg.Directories.DataDir, "index.txt")} {
		if err := os.WriteFile(path, []byte("server:\n  port: 1234\n"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	rec := httptest.NewRecorder()
	handleBackupCreate(&Server{Cfg: cfg, Logger: slog.New(slog.DiscardHandler)}).ServeHTTP(rec,
		httptest.NewRequest(http.MethodPost, "/api/backup/create", strings.NewReader(`{"include_vectordb":true}`)))
	zr, err := zip.NewReader(bytes.NewReader(rec.Body.Bytes()), int64(rec.Body.Len()))
	if err != nil {
		t.Fatalf("status %d: %v", rec.Code, err)
	}
	names := []string{}
	for _, f := range zr.File {
		names = append(names, f.Name)
	}
	if !slices.Contains(names, "data/vectordb/index.txt") || strings.Contains(strings.Join(names, "\n"), "code_studio") {
		t.Fatalf("backup = %v", names)
	}
}
