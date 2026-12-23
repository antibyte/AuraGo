package server

import (
	"context"
	"errors"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

// ignoredGit is the Docker client of the tests: a real Git that can be counted, held up
// and broken.
type ignoredGit struct {
	studioGitFixture
	mu        sync.Mutex
	questions [][]string // the paths of each question
	hold      chan struct{}
	fail      error
}

func (f *ignoredGit) Exec(ctx context.Context, id string, cmd []string, timeout time.Duration) (codeStudioExecResult, error) {
	return f.ExecWithStdin(ctx, id, cmd, nil, timeout)
}

func (f *ignoredGit) ExecWithStdin(ctx context.Context, id string, argv []string, input []byte, timeout time.Duration) (codeStudioExecResult, error) {
	if at := strings.Join(argv, "\n"); !strings.Contains(at, codeStudioIgnoredScript) {
		return f.studioGitFixture.ExecWithStdin(ctx, id, argv, input, timeout)
	}
	f.mu.Lock()
	for i, arg := range argv {
		if arg == "/workspace" {
			f.questions = append(f.questions, argv[i+1:])
		}
	}
	hold, fail := f.hold, f.fail
	f.mu.Unlock()
	if hold != nil {
		select {
		case <-hold:
		case <-ctx.Done():
			return codeStudioExecResult{}, ctx.Err()
		}
	}
	if fail != nil {
		return codeStudioExecResult{}, fail
	}
	return f.studioGitFixture.ExecWithStdin(ctx, id, argv, input, timeout)
}

func (f *ignoredGit) set(hold chan struct{}, fail error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.hold, f.fail = hold, fail
}

func (f *ignoredGit) asked() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return len(f.questions)
}

func ignoredHandlers(t *testing.T) (codeStudioHandlers, string, *studioAIModel, *ignoredGit) {
	t.Helper()
	h, dir, model := studioAIGitHandlers(t)
	git := &ignoredGit{studioGitFixture: h.docker.(studioGitFixture)}
	h.docker = git
	return h, dir, model, git
}

// idle waits until no question is running.
func (c *codeStudioIgnoredFiles) idle(t *testing.T) {
	t.Helper()
	for {
		var running chan struct{}
		c.mu.Lock()
		for _, file := range c.files {
			if file.asking != nil {
				running = file.asking
			}
		}
		c.mu.Unlock()
		if running == nil {
			return
		}
		select {
		case <-running:
		case <-time.After(5 * time.Minute):
			t.Fatal("a question does not end")
		}
	}
}

func TestCodeStudioAICompleteLeavesOutIgnoredFiles(t *testing.T) {
	h, dir, model, git := ignoredHandlers(t)
	app := dir + "/apps/my app"
	studioGitWrite(t, dir, ".gitignore", "/build/\n*.local\n-x\n:(glob)y\n*ü.txt\n")
	studioGitWrite(t, dir, "tracked.local", "kept\n")
	studioGitRun(t, dir, "add", "-f", ".gitignore", "tracked.local")
	studioGitWrite(t, app, "src/a.go", "one\n")
	studioGitRun(t, app, "init", "-q")
	studioGitWrite(t, app, ".gitignore", "notes.txt\n")

	ask := func(path string, status int, code string) map[string]any {
		t.Helper()
		return studioAICall(t, h.handleAIComplete, studioBody{"path": path, "prefix": "hunter2 = "}, status, code)
	}
	for _, path := range []string{"build/out.js", "build/not/there yet/a.js", "/workspace/settings.local", "-x", ":(glob)y", "docs/grün ü.txt", "apps/my app/src/notes.txt"} {
		ask(path, 422, "ai_ignored_file")
	}
	if len(model.seen()) != 0 {
		t.Fatal("an ignored file reached the model")
	}
	if caller := codeStudioAILimiterOf(h.server); len(caller.calls) != 1 {
		t.Fatalf("callers: %v", caller.calls)
	} else {
		for _, calls := range caller.calls {
			if len(calls) != 0 {
				t.Errorf("%d refused requests count", len(calls))
			}
		}
	}
	// The rules around a repository do not reach into it.
	for _, path := range []string{"main.go", "tracked.local", "new folder/a.go", "apps/my app/build/out.js", "apps/my app/settings.local", "notes.txt", ""} {
		ask(path, 200, "")
	}

	git.questions = nil
	reply := studioAICall(t, h.handleAIComplete, studioBody{"path": "src/one.go", "prefix": "a", "related": []studioBody{
		{"path": "b.local", "text": "hunter2"}, {"path": ".env", "text": "x"}, {"path": "src/two.go", "text": "func two() {}"}, {"path": "apps/my app/notes.txt", "text": "hunter2"}}}, 200, "")
	if got := studioJSON(t, reply["skipped"]); got != `[{"path":".env","reason":"secret"},{"path":"b.local","reason":"ignored"},{"path":"apps/my app/notes.txt","reason":"ignored"}]` {
		t.Errorf("skipped: %s", got)
	}
	if prompt := studioAILastPrompt(t, model); strings.Contains(prompt, "hunter2") || strings.Contains(prompt, "notes.txt") || !strings.Contains(prompt, "func two()") {
		t.Errorf("prompt:\n%s", prompt)
	}
	if git.asked() != 1 || len(git.questions[0]) != 4 {
		t.Errorf("questions: %q", git.questions)
	}
	// Whoever asks for an edit has chosen the file.
	model.answers = []string{"<replacement>b</replacement>"}
	rec := httptest.NewRecorder()
	h.handleAIEdit(rec, studioAIRequest(t, studioBody{"path": "b.local", "selection": "a", "instruction": "better"}))
	if strings.Contains(rec.Body.String(), "ai_ignored_file") || git.asked() != 1 {
		t.Errorf("edit: %d %s, %d questions", rec.Code, rec.Body, git.asked())
	}
}

// Links count as the file they lead to; one that leads out of the workspace is not followed.
func TestCodeStudioIgnoredFilesBehindLinks(t *testing.T) {
	h, dir, _, _ := ignoredHandlers(t)
	outside := t.TempDir()
	studioGitRun(t, outside, "init", "-q")
	studioGitWrite(t, outside, ".gitignore", "*\n")
	studioGitWrite(t, dir, ".gitignore", "/real/\n")
	studioGitWrite(t, dir, "real/a.go", "a\n")
	if os.Symlink(filepath.Join(dir, "real"), filepath.Join(dir, "link")) != nil || os.Symlink(outside, filepath.Join(dir, "away")) != nil {
		t.Skip("no symbolic links here")
	}
	got := h.ignoredFiles(t.Context(), studioAIRequest(t, nil), []string{"link/a.go", "away/a.go"})
	if !got["link/a.go"] || got["away/a.go"] {
		t.Errorf("ignored: %v", got)
	}
}

func TestCodeStudioIgnoredFilesAreRemembered(t *testing.T) {
	h, dir, _, git := ignoredHandlers(t)
	cache := codeStudioIgnoredOf(h.server)
	var clock sync.Mutex
	now := time.Now()
	cache.now = func() time.Time { clock.Lock(); defer clock.Unlock(); return now }
	later := func(d time.Duration) { clock.Lock(); defer clock.Unlock(); now = now.Add(d) }
	ignored := func() bool {
		t.Helper()
		return h.ignoredFiles(t.Context(), studioAIRequest(t, nil), []string{"a.txt"})["a.txt"]
	}
	expect := func(want bool, questions int, when string) {
		t.Helper()
		if got := ignored(); got != want || git.asked() != questions {
			t.Errorf("%s: %v after %d questions, want %v after %d", when, got, git.asked(), want, questions)
		}
	}
	expect(false, 1, "first")
	studioGitWrite(t, dir, ".gitignore", "a.txt\n")
	later(59 * time.Second)
	expect(false, 1, "fresh")

	// The old answer counts at once while Git takes its time, and Git is asked only once.
	hold := make(chan struct{})
	git.set(hold, nil)
	later(time.Second)
	for range 5 {
		if ignored() {
			t.Error("an answer before Git gave one")
		}
	}
	close(hold)
	cache.idle(t)
	expect(true, 2, "after the refresh")

	// Too old to use: the request waits.
	studioGitWrite(t, dir, ".gitignore", "")
	later(10 * time.Minute)
	expect(false, 3, "expired")

	// A failure keeps what is known, as long as that is usable.
	studioGitWrite(t, dir, ".gitignore", "a.txt\n")
	later(10 * time.Minute)
	expect(true, 4, "expired again")
	git.set(nil, errors.New("connection lost"))
	later(2 * time.Minute)
	for i := range 3 {
		if !ignored() {
			t.Error("a failure made the file readable")
		}
		cache.idle(t)
		if git.asked() != 5+i {
			t.Errorf("%d questions", git.asked())
		}
	}
	later(10 * time.Minute)
	expect(false, 8, "failure without an old answer")
	// The next request does not wait, but Git is asked again.
	hold = make(chan struct{})
	git.set(hold, nil)
	if ignored() {
		t.Error("an answer before Git gave one")
	}
	close(hold)
	cache.idle(t)
	expect(true, 9, "after the failure")

	// Another workspace is another file.
	if ask, _ := cache.lookUp("ws_other", []string{"a.txt"}); len(ask) != 1 {
		t.Error("the answer of another workspace counts")
	}
}

// A slow host delays only the first requests, and a request that ends does not end the
// question.
func TestCodeStudioIgnoredFilesDoNotHoldUpTyping(t *testing.T) {
	h, dir, _, git := ignoredHandlers(t)
	studioGitWrite(t, dir, ".gitignore", "a.txt\n")
	hold := make(chan struct{})
	git.set(hold, nil)
	codeStudioIgnoredWait = 50 * time.Millisecond // put back by useStudioAIModel
	cache := codeStudioIgnoredOf(h.server)
	now := time.Now()
	cache.now = func() time.Time { return now }

	gone, leave := context.WithCancel(t.Context())
	leave()
	if h.ignoredFiles(gone, studioAIRequest(t, nil), []string{"a.txt"})["a.txt"] {
		t.Error("an answer without Git")
	}
	if h.ignoredFiles(t.Context(), studioAIRequest(t, nil), []string{"a.txt"})["a.txt"] { // waits and gives up
		t.Error("an answer without Git")
	}
	codeStudioIgnoredWait = time.Hour
	now = now.Add(2 * time.Hour)
	if h.ignoredFiles(t.Context(), studioAIRequest(t, nil), []string{"a.txt"})["a.txt"] { // must not wait
		t.Error("an answer without Git")
	}
	close(hold)
	cache.idle(t)
	if got := h.ignoredFiles(t.Context(), studioAIRequest(t, nil), []string{"a.txt"}); !got["a.txt"] || git.asked() != 1 {
		t.Errorf("%v after %d questions", got, git.asked())
	}
}

func TestCodeStudioIgnoredFilesEndWithTheServer(t *testing.T) {
	h, _, _, git := ignoredHandlers(t)
	stop := context.CancelFunc(nil)
	h.server.integrationCtx, stop = context.WithCancel(context.Background())
	git.set(make(chan struct{}), nil) // never answers
	go func() {
		for git.asked() == 0 {
			time.Sleep(time.Millisecond)
		}
		stop()
	}()
	if got := h.ignoredFiles(t.Context(), studioAIRequest(t, nil), []string{"a.txt"}); got["a.txt"] {
		t.Errorf("ignored: %v", got)
	}
}

func TestCodeStudioIgnoredFilesKeepsAList(t *testing.T) {
	h, _, _, _ := ignoredHandlers(t)
	cache := codeStudioIgnoredOf(h.server)
	for i := range codeStudioIgnoredKept {
		at := time.Now()
		if i%2 == 0 {
			at = at.Add(-codeStudioIgnoredUsable)
		}
		cache.files[codeStudioIgnoredKey{"local", strings.Repeat("x", i)}] = &codeStudioIgnoredFile{at: at}
	}
	cache.lookUp("local", []string{"new"})
	if n := len(cache.files); n != codeStudioIgnoredKept/2+1 {
		t.Errorf("%d files are left", n)
	}
}

// No repository, no Git and an unknown workspace: suggestions work as they did.
func TestCodeStudioAICompleteWithoutGit(t *testing.T) {
	h, model, _ := studioAIHandlers(t)
	studioAICall(t, h.handleAIComplete, studioBody{"path": "a.txt", "prefix": "a"}, 200, "")
	h, dir, model2, git := ignoredHandlers(t)
	if err := os.RemoveAll(filepath.Join(dir, ".git")); err != nil {
		t.Fatal(err)
	}
	studioGitWrite(t, dir, ".gitignore", "a.txt\n")
	studioAICall(t, h.handleAIComplete, studioBody{"path": "a.txt", "prefix": "a"}, 200, "")
	studioAICall(t, h.handleAIComplete, studioBody{"path": "a.txt", "prefix": "ab"}, 200, "")
	if len(model.seen()) != 1 || len(model2.seen()) != 2 || git.asked() != 1 {
		t.Errorf("%d and %d model calls, %d questions", len(model.seen()), len(model2.seen()), git.asked())
	}
}
