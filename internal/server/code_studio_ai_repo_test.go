package server

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// A project below the workspace root has a repository of its own. The AI routes work in
// it, and nothing of the repository around it reaches the model.
func TestCodeStudioAIWorksInTheNamedRepository(t *testing.T) {
	h, dir, model := studioAIGitHandlers(t)
	app := dir + "/apps/my app"
	studioGitWrite(t, dir, "root.txt", "outside\n")
	studioGitRun(t, dir, "add", "root.txt")
	studioGitWrite(t, app, "src/a.go", "one\n")
	studioGitRun(t, app, "init", "-q", "-b", "main")
	for _, setting := range [][]string{{"user.name", "Studio Test"}, {"user.email", "studio@example.invalid"}, {"core.autocrlf", "false"}} {
		studioGitRun(t, app, append([]string{"config"}, setting...)...)
	}
	studioGitRun(t, app, "add", "-A")
	studioGitCommit(t, app, 1, "start")
	studioGitRun(t, app, "checkout", "-q", "-b", "work")
	studioGitWrite(t, app, "src/a.go", "two\n")
	studioGitRun(t, app, "add", "-A")
	studioGitCommit(t, app, 2, "feat: two")
	studioGitWrite(t, app, "src/a.go", "three\n")
	studioGitRun(t, app, "add", "-A")
	studioGitWrite(t, app, "src/new.go", "new\n")
	studioGitWrite(t, app, "src/.env", "KEY=hunter2\n")

	in := func(handler http.HandlerFunc, repo string) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			query := r.URL.Query()
			query.Set("repo", repo)
			r.URL.RawQuery = query.Encode()
			handler(w, r)
		}
	}
	model.answers = []string{`{"findings":[{"path":"src/new.go","line":1,"severity":"low","title":"x","detail":"y"}]}`, `{"subject":"Three","body":""}`, `{"title":"Two","body":""}`}
	reply := studioAICall(t, in(h.handleAIReview, "apps/my app"), studioBody{"scope": "worktree"}, 200, "")
	if got := studioJSON(t, reply); !strings.Contains(got, `"path":"src/new.go"`) || !strings.Contains(got, `"skipped":[{"path":"src/.env","reason":"secret"}]`) {
		t.Fatalf("review: %s", got)
	}
	if reply := studioAICall(t, in(h.handleAICommitMessage, "/workspace/apps/my app"), studioBody{}, 200, ""); reply["subject"] != "Three" {
		t.Fatalf("commit message: %v", reply)
	}
	if reply := studioAICall(t, in(h.handleAIPullRequest, "apps/my app"), studioBody{}, 200, ""); reply["base"] != "main" || reply["head"] != "work" {
		t.Fatalf("pull request: %v", reply)
	}
	for i, request := range model.seen() {
		prompt := request.Messages[1].Content
		if strings.Contains(prompt, "root.txt") || strings.Contains(prompt, "outside") || strings.Contains(prompt, "hunter2") || !strings.Contains(prompt, "=== src/a.go (") {
			t.Errorf("prompt %d:\n%s", i, prompt)
		}
	}
	calls := len(model.seen())
	studioAICall(t, in(h.handleAICommitMessage, "apps"), studioBody{}, 409, "git_not_repository")
	studioAICall(t, in(h.handleAIReview, "../x"), studioBody{"scope": "staged"}, 400, "invalid_path")
	if len(model.seen()) != calls {
		t.Fatal("a refused repository reached the model")
	}
	// Ghost text and edits take the path of the file and need no repository.
	rec := httptest.NewRecorder()
	in(h.handleAIComplete, "apps")(rec, studioAIRequest(t, studioBody{"path": "apps/x.go", "prefix": "a"}))
	if rec.Code != 200 {
		t.Fatalf("completion: %d %s", rec.Code, rec.Body.String())
	}
}
