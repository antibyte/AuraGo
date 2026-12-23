package server

import (
	"context"
	"fmt"
	"os"
	"strings"
	"testing"
	"time"

	"aurago/internal/desktop"
)

func studioAIGitHandlers(t *testing.T, answers ...string) (codeStudioHandlers, string, *studioAIModel) {
	t.Helper()
	h, dir := newStudioGitFixture(t)
	model, _ := useStudioAIModel(t, h.server, answers...)
	return h, dir, model
}

func studioAILastPrompt(t *testing.T, model *studioAIModel) string {
	t.Helper()
	requests := model.seen()
	if len(requests) == 0 {
		t.Fatal("the model was not asked")
	}
	return requests[len(requests)-1].Messages[1].Content
}

func TestCodeStudioAICommitMessage(t *testing.T) {
	h, dir, model := studioAIGitHandlers(t)
	git := func(args ...string) string { t.Helper(); return studioGitRun(t, dir, args...) }
	studioAICall(t, h.handleAICommitMessage, studioBody{}, 409, "ai_nothing_to_do")

	// The first commit has no parent and no earlier subjects.
	studioGitWrite(t, dir, "old name.go", "package a\r\n\r\nfunc a() {}\r\n\r\nfunc b() {}\r\n")
	studioGitWrite(t, dir, "gone.go", "package gone\n")
	git("add", "-A")
	model.answers = []string{`{"subject":"Start.","body":""}`}
	reply := studioAICall(t, h.handleAICommitMessage, studioBody{}, 200, "")
	if studioJSON(t, reply) != `{"body":"","skipped":[],"subject":"Start","truncated":false}` {
		t.Fatalf("reply = %v", reply)
	}
	studioGitCommit(t, dir, 1, "feat: start")

	git("mv", "old name.go", "neu ü.go")
	studioGitWrite(t, dir, "neu ü.go", "package a\r\n\r\nfunc a() {}\r\n\r\nfunc c() {}\r\n")
	git("rm", "-q", "gone.go")
	studioGitWrite(t, dir, ".env", "KEY=hunter2\n")
	studioGitWrite(t, dir, "key.txt", "-----BEGIN "+"PRIVATE KEY-----\nhunter2\n")
	studioGitWrite(t, dir, "logo.png", "\x89PNG\x00\x01")
	studioGitWrite(t, dir, "yarn.lock", "locked\n")
	git("add", "-A")
	studioGitWrite(t, dir, "later.go", "package later\n") // not staged
	model.answers = []string{"Sure!\n```json\n{\"subject\":\"feat: rename b\",\"body\":\"Because.\"}\n```"}
	reply = studioAICall(t, h.handleAICommitMessage, studioBody{}, 200, "")
	want := `{"body":"Because.","skipped":[{"path":".env","reason":"secret"},{"path":"key.txt","reason":"secret"},{"path":"logo.png","reason":"binary"},` +
		`{"path":"yarn.lock","reason":"generated"}],"subject":"feat: rename b","truncated":false}`
	if got := studioJSON(t, reply); got != want {
		t.Fatalf("got  %s\nwant %s", got, want)
	}
	prompt := studioAILastPrompt(t, model)
	for _, part := range []string{"feat: start", "=== neu ü.go (renamed from old name.go, +1 -1)\n", "-func b() {}\n", "+func c() {}\n", "=== gone.go (deleted, +0 -1)", ".env (content not shown: secret", "yarn.lock (content not shown: generated"} {
		if !strings.Contains(prompt, part) {
			t.Errorf("%q is missing in the prompt:\n%s", part, prompt)
		}
	}
	for _, part := range []string{"hunter2", "locked\n", "later", "package gone", "\r"} {
		if strings.Contains(prompt, part) {
			t.Errorf("%q is in the prompt:\n%s", part, prompt)
		}
	}
	if model.seen()[1].Messages[0].Content != codeStudioCommitPrompt {
		t.Error("the system prompt is not the constant one")
	}
}

func TestCodeStudioAIReview(t *testing.T) {
	h, dir, model := studioAIGitHandlers(t)
	git := func(args ...string) string { t.Helper(); return studioGitRun(t, dir, args...) }
	lines := func(changed string) string {
		return strings.Repeat("same\n", 20) + changed + strings.Repeat("same\n", 20)
	}
	finding := func(path string, line int) string {
		return fmt.Sprintf(`{"findings":[{"path":%q,"line":%d,"severity":"high","title":"Bad","detail":"Fix it."},{"path":"else.go","line":1,"severity":"high","title":"x","detail":"x"}]}`, path, line)
	}
	review := func(scope string, answers ...string) map[string]any {
		t.Helper()
		model.answers = answers
		return studioAICall(t, h.handleAIReview, studioBody{"scope": scope}, 200, "")
	}
	// No commit yet: everything is new.
	studioGitWrite(t, dir, "a.go", lines("one\n"))
	if got := studioJSON(t, review("worktree", finding("a.go", 21))); got != `{"findings":[{"detail":"Fix it.","line":21,"line_text":"one","path":"a.go","severity":"high","title":"Bad"}],"skipped":[],"truncated":false}` {
		t.Fatalf("without a commit: %s", got)
	}
	git("add", "-A")
	studioGitCommit(t, dir, 1, "start")
	studioAICall(t, h.handleAIReview, studioBody{"scope": "worktree"}, 409, "ai_nothing_to_do")

	// Staged and unstaged changes and new files; the line is moved to the changed one.
	studioGitWrite(t, dir, "a.go", lines("two\n"))
	git("add", "a.go")
	studioGitWrite(t, dir, "a.go", lines("three\n"))
	studioGitWrite(t, dir, "sub/- new ü.go", "first\nsecond\n")
	studioGitWrite(t, dir, "sub/.env", "KEY=hunter2\n")
	studioGitWrite(t, dir, "empty.txt", "")
	studioGitWrite(t, dir, "bin.dat", "a\x00b")
	studioGitWrite(t, dir, "large.txt", strings.Repeat("0123456789abcde\n", codeStudioAIReviewDiffMax/16+1))
	studioGitWrite(t, dir, "huge.txt", strings.Repeat("0123456789abcde\n", codeStudioAIBigFile/16+1))
	studioGitWrite(t, dir, "nested/x.txt", "x")
	studioGitRun(t, dir+"/nested", "init", "-q")
	studioGitWrite(t, dir, ".gitignore", "ignored.txt\n")
	studioGitWrite(t, dir, "ignored.txt", "ignored content\n")
	links := os.Symlink(dir+"/ignored.txt", dir+"/link.txt") == nil // Windows may refuse
	reply := review("worktree", finding("a.go", 3))
	if got := studioJSON(t, reply["findings"]); !strings.Contains(got, `"line":21,"line_text":"three","path":"a.go"`) || strings.Contains(got, "else.go") {
		t.Fatalf("findings = %s", got)
	}
	skipped := `[{"path":"bin.dat","reason":"binary"},{"path":"huge.txt","reason":"too_large"},{"path":"large.txt","reason":"too_large"},`
	if links {
		skipped += `{"path":"link.txt","reason":"binary"},`
	}
	skipped += `{"path":"nested/","reason":"binary"},{"path":"sub/.env","reason":"secret"}]`
	if got := studioJSON(t, reply["skipped"]); got != skipped || reply["truncated"] != true {
		t.Fatalf("got  %s\nwant %s", got, skipped)
	}
	prompt := studioAILastPrompt(t, model)
	for _, part := range []string{"   21 +three\n", "      -one\n", "=== sub/- new ü.go (new file, +2 -0)\n@@ line 1\n    1 +first\n    2 +second\n", "=== empty.txt (new file, +0 -0)\n"} {
		if !strings.Contains(prompt, part) {
			t.Errorf("%q is missing in the prompt:\n%.3000s", part, prompt)
		}
	}
	for _, part := range []string{"hunter2", "two\n", "ignored content"} {
		if strings.Contains(prompt, part) {
			t.Errorf("%q is in the prompt", part)
		}
	}
	if system := model.seen()[len(model.seen())-1].Messages[0].Content; !strings.HasPrefix(system, codeStudioReviewPrompt) || !strings.HasSuffix(system, "\nWrite title and detail in German.") {
		t.Errorf("system prompt ends with %q", system[len(codeStudioReviewPrompt):])
	}

	review("staged", `{"findings":[]}`)
	if prompt := studioAILastPrompt(t, model); !strings.Contains(prompt, "+two\n") || strings.Contains(prompt, "three") || strings.Contains(prompt, "new ü") {
		t.Fatalf("staged diff:\n%s", prompt)
	}

	// Nothing a model could read is no reason to pay for a call.
	git("reset", "-q", "--hard")
	git("clean", "-fdqx", "-e", "nested")
	_ = os.RemoveAll(dir + "/nested")
	studioGitWrite(t, dir, "go.sum", "x\n")
	calls := len(model.seen())
	if got := studioJSON(t, review("worktree")); got != `{"findings":[],"skipped":[{"path":"go.sum","reason":"generated"}],"truncated":false}` || len(model.seen()) != calls {
		t.Fatalf("only generated files: %s", got)
	}
}

func TestCodeStudioAIPullRequest(t *testing.T) {
	h, dir, model := studioAIGitHandlers(t)
	git := func(args ...string) string { t.Helper(); return studioGitRun(t, dir, args...) }
	const answer = `{"title":"Add b","body":"## What\nb"}`
	call := func(body studioBody) string {
		t.Helper()
		model.answers = []string{answer}
		return studioJSON(t, studioAICall(t, h.handleAIPullRequest, body, 200, ""))
	}
	studioAICall(t, h.handleAIPullRequest, studioBody{}, 409, "ai_nothing_to_do")
	studioGitWrite(t, dir, "a.go", "a\n")
	git("add", "-A")
	base := studioGitCommit(t, dir, 1, "start")
	git("branch", "-m", "trunk")
	studioAICall(t, h.handleAIPullRequest, studioBody{}, 409, "ai_no_base")
	git("branch", "-m", "main")
	studioAICall(t, h.handleAIPullRequest, studioBody{}, 409, "ai_no_branch")
	git("checkout", "-q", "-b", "feature/b#1")
	studioAICall(t, h.handleAIPullRequest, studioBody{}, 409, "ai_nothing_to_do")
	studioGitWrite(t, dir, "b.go", "b\n")
	git("add", "-A")
	studioGitCommit(t, dir, 2, "feat: b")

	if got := call(studioBody{}); got != `{"base":"main","body":"## What\nb","compare_url":"","head":"feature/b#1","provider":"","pushed":false,"skipped":[],"title":"Add b","truncated":false}` {
		t.Fatalf("without a remote: %s", got)
	}
	if prompt := studioAILastPrompt(t, model); !strings.Contains(prompt, "feat: b") || strings.Contains(prompt, "start") || !strings.Contains(prompt, "=== b.go (new file, +1 -0)\n@@ line 1\n+b\n") {
		t.Fatalf("prompt:\n%s", prompt)
	}

	// The default branch of the remote comes before main.
	git("remote", "add", "origin", "https://user:hunter2@github.com/owner/repo.git")
	git("update-ref", "refs/remotes/origin/develop", base)
	git("symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/develop")
	git("update-ref", "refs/remotes/origin/feature/b#1", base)
	got := call(studioBody{})
	if !strings.Contains(got, `"compare_url":"https://github.com/owner/repo/compare/develop...feature/b%231?expand=1"`) || !strings.Contains(got, `"base":"develop"`) ||
		!strings.Contains(got, `"provider":"github"`) || !strings.Contains(got, `"pushed":false`) || strings.Contains(got, "hunter2") {
		t.Fatalf("GitHub: %s", got)
	}
	if strings.Contains(studioAILastPrompt(t, model), "github.com") {
		t.Fatal("the model got the address of the remote")
	}
	git("update-ref", "refs/remotes/origin/feature/b#1", "HEAD")
	if got := call(studioBody{}); !strings.Contains(got, `"pushed":true`) {
		t.Fatalf("pushed: %s", got)
	}
	// A host nobody can recognise: the page gets all three links with one answer.
	git("remote", "set-url", "origin", "https://user:hunter2@git.example.org:8443/owner/repo.git")
	got = call(studioBody{})
	if !strings.Contains(got, `"compare_url":""`) || !strings.Contains(got, `"provider":"unknown"`) || strings.Contains(got, "hunter2") ||
		strings.Count(got, "https://git.example.org:8443/owner/repo/") != 3 {
		t.Fatalf("unknown host: %s", got)
	}
	if got := call(studioBody{"provider": "gitlab"}); !strings.Contains(got, "https://git.example.org:8443/owner/repo/-/merge_requests/new?") || !strings.Contains(got, `"provider":"gitlab"`) {
		t.Fatalf("chosen host: %s", got)
	}

	// The name on the remote counts once the last commit is there. A branch that only
	// follows the one it was made from keeps its own name.
	git("remote", "set-url", "origin", "git@github.com:owner/repo.git")
	git("checkout", "-q", "-b", "fix")
	git("config", "branch.fix.remote", "origin")
	git("config", "branch.fix.merge", "refs/heads/andi/fix")
	git("update-ref", "refs/remotes/origin/andi/fix", base)
	if got := call(studioBody{}); !strings.Contains(got, `"head":"fix","provider":"github","pushed":false`) {
		t.Fatalf("follows a branch without the last commit: %s", got)
	}
	git("update-ref", "refs/remotes/origin/andi/fix", "HEAD")
	if got := call(studioBody{"base": "main"}); !strings.Contains(got, `"head":"andi/fix","provider":"github","pushed":true`) || !strings.Contains(got, "/compare/main...andi/fix?") {
		t.Fatalf("pushed under another name: %s", got)
	}
	studioAICall(t, h.handleAIPullRequest, studioBody{"base": "nope"}, 409, "ai_no_base")

	// The review of a branch uses the same base, or the one of the request.
	model.answers = []string{`[{"path":"b.go","line":9,"severity":"low","title":"x","detail":"y"}]`, `{"findings":[]}`}
	if got := studioJSON(t, studioAICall(t, h.handleAIReview, studioBody{"scope": "branch", "base": "main"}, 200, "")); !strings.Contains(got, `"line":1,"line_text":"b","path":"b.go"`) {
		t.Fatalf("branch review: %s", got)
	}
	for _, name := range []string{"nope", "--output=x", "a..b"} {
		studioAICall(t, h.handleAIReview, studioBody{"scope": "branch", "base": name}, 409, "ai_no_base")
	}
	git("checkout", "-q", "--detach")
	studioAICall(t, h.handleAIPullRequest, studioBody{}, 409, "ai_no_branch")
}

// makeStudioReadOnly starts the desktop service again, as a change of the setting does.
func makeStudioReadOnly(t *testing.T, s *Server) {
	t.Helper()
	_ = s.DesktopService.Close() // it also looks for containers this test does not have
	s.Cfg.VirtualDesktop.ReadOnly = true
	service, err := desktop.NewService(desktop.ConfigFromAuraConfig(s.Cfg))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = service.Close() })
	service.CodeContainer().SetDockerClient(&fakeServerCodeContainerDocker{
		containers: []desktop.CodeDockerContainer{{ID: "code-1", Names: []string{"/aurago-code-studio"}}},
		inspectByName: map[string]desktop.CodeDockerInspect{
			"code-1": {ID: "code-1", Name: "/aurago-code-studio", State: desktop.CodeDockerState{Running: true}, NetworkMode: "none"},
		},
	})
	if err := service.Init(context.Background()); err != nil {
		t.Fatal(err)
	}
	s.DesktopService = service
}

// Review and pull request text cost money but change nothing; the other routes write or
// prepare a change.
func TestCodeStudioAIReadOnlyDesktop(t *testing.T) {
	h, dir, model := studioAIGitHandlers(t, `{"findings":[]}`, `{"title":"b","body":""}`)
	studioGitWrite(t, dir, "a.go", "a\n")
	studioGitRun(t, dir, "add", "-A")
	studioGitCommit(t, dir, 1, "start")
	studioGitRun(t, dir, "checkout", "-q", "-b", "b")
	studioGitWrite(t, dir, "a.go", "b\n")
	studioGitRun(t, dir, "add", "-A")
	studioGitCommit(t, dir, 2, "b")
	studioGitWrite(t, dir, "a.go", "c\n")
	makeStudioReadOnly(t, h.server)
	studioAICall(t, h.handleAIEdit, studioBody{"selection": "a", "instruction": "x"}, 403, "desktop_readonly")
	studioAICall(t, h.handleAIComplete, studioBody{"prefix": "a"}, 403, "desktop_readonly")
	studioAICall(t, h.handleAICommitMessage, studioBody{}, 403, "desktop_readonly")
	studioAICall(t, h.handleAIReview, studioBody{"scope": "worktree"}, 200, "")
	studioAICall(t, h.handleAIPullRequest, studioBody{}, 200, "")
	if n := len(model.seen()); n != 2 {
		t.Fatalf("%d calls", n)
	}
}

// The time of the model starts when it is asked. A slow repository has a limit of its own,
// and says so.
func TestCodeStudioAIGitTakesNoTimeFromTheModel(t *testing.T) {
	h, dir, model := studioAIGitHandlers(t, `{"subject":"Start","body":""}`)
	studioGitWrite(t, dir, "a.go", "a\n")
	studioGitRun(t, dir, "add", "-A")
	var last time.Time
	fixture := h.docker.(studioGitFixture)
	fixture.before = func([]string) { last = time.Now() }
	h.docker = fixture
	studioAICall(t, h.handleAICommitMessage, studioBody{}, 200, "")
	if last.IsZero() || model.deadline.Before(last.Add(codeStudioAICommit.timeout)) {
		t.Fatalf("last Git command at %v, end of the model's time %v", last, model.deadline)
	}
	codeStudioAIGitTimeout = -codeStudioAICommit.timeout // the time is over before Git starts
	studioAICall(t, h.handleAICommitMessage, studioBody{}, 504, "git_timeout")
	if n := len(model.seen()); n != 1 {
		t.Fatalf("%d calls", n)
	}
}

// A model with a small window gets a smaller diff instead of an error.
func TestCodeStudioAISmallModel(t *testing.T) {
	h, dir, model := studioAIGitHandlers(t, `{"subject":"Add numbers","body":""}`)
	for i := range h.server.Cfg.Providers {
		h.server.Cfg.Providers[i].ContextWindow, h.server.Cfg.Providers[i].MaxOutputTokens = 4096, 1024
	}
	studioGitWrite(t, dir, "small.go", "package small\n")
	studioGitWrite(t, dir, "numbers.txt", strings.Repeat("12 47 93 08 51\n", 3000))
	studioGitRun(t, dir, "add", "-A")
	reply := studioAICall(t, h.handleAICommitMessage, studioBody{}, 200, "")
	if got := studioJSON(t, reply["skipped"]); reply["truncated"] != true || got != `[{"partial":true,"path":"numbers.txt","reason":"too_large"}]` {
		t.Fatalf("reply = %v", reply)
	}
	if prompt := studioAILastPrompt(t, model); !strings.Contains(prompt, "+package small") || !strings.Contains(prompt, "+12 47 93") {
		t.Fatalf("prompt: %.500s", prompt)
	}
}
