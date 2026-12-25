package server

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"
)

// Exercise the actual handlers, argv and stdin against isolated repositories.
// The transport replaces the managed container's /workspace with a temp dir.
type studioGitFixture struct {
	fakeCodeStudioDockerAPI
	dir string
	env []string
	// before runs ahead of every command, for what another process does meanwhile.
	before func(argv []string)
}

func (f studioGitFixture) Exec(ctx context.Context, id string, cmd []string, timeout time.Duration) (codeStudioExecResult, error) {
	return f.ExecWithStdin(ctx, id, cmd, nil, timeout)
}

func (f studioGitFixture) ExecWithStdin(ctx context.Context, _ string, argv []string, input []byte, timeout time.Duration) (codeStudioExecResult, error) {
	// These tests check what Git does, not how fast: on a busy machine starting one process
	// can take longer than a route waits.
	ctx, cancel := context.WithTimeout(ctx, max(timeout, 5*time.Minute))
	defer cancel()
	if f.before != nil {
		f.before(argv)
	}
	env := append([]string{}, f.env...)
	var guard []string // the check in front of every command, which gets the real folder and goes there
	folder := "/workspace"
	if len(argv) > 5 && argv[0] == "sh" && argv[2] == codeStudioGitRootScript && argv[4] == "/workspace" {
		guard, argv, folder = []string{"-c", argv[2], argv[3], filepath.ToSlash(f.dir)}, argv[5:], "."
	}
	run := func(program string, args []string) (codeStudioExecResult, error) {
		if guard != nil {
			program, args = studioGitShell(), slices.Concat(guard, []string{program}, args)
		}
		return studioGitRunCombined(ctx, exec.CommandContext(ctx, program, args...), env, input)
	}
	if argv[0] == "env" {
		argv = argv[1:]
		for len(argv) > 0 && strings.Contains(argv[0], "=") {
			env = append(env, argv[0])
			argv = argv[1:]
		}
	}
	program, args := "git", append([]string{}, argv[1:]...)
	if len(argv) > 5 && slices.Contains([]string{codeStudioGitRepoScript, codeStudioGitRepositoriesScript, codeStudioIgnoredScript, codeStudioGitPull}, argv[2]) ||
		len(argv) > 8 && slices.Contains([]string{codeStudioGitWaySteps, codeStudioGitMarkers}, argv[6]) {
		// These scripts look at the folder themselves. A Git command behind them names it too, or stays where they went.
		if argv[2] == codeStudioGitRepoScript {
			folder = "."
		}
		if at := slices.Index(argv, "git"); at > 0 && (argv[at+1] != "-C" || argv[at+2] != folder && !slices.Contains(argv[4:6], argv[at+2])) {
			return codeStudioExecResult{}, fmt.Errorf("unexpected folder in %q", argv)
		}
		for i, arg := range args {
			if rest, ok := strings.CutPrefix(arg, "/workspace"); ok && (rest == "" || rest[0] == '/') {
				args[i] = filepath.ToSlash(f.dir) + rest
			}
		}
		return run(studioGitShell(), args)
	}
	command := argv
	if len(argv) > 4 && argv[0] == "sh" && argv[1] == "-c" && argv[3] == "aurago-git" {
		// The constant scripts of the Git routes run in a real shell.
		program = studioGitShell()
		at := slices.Index(argv, "git")
		if at < 0 || !strings.HasPrefix(argv[2], codeStudioGitLook) &&
			!slices.Contains([]string{codeStudioGitStdoutScript, codeStudioGitStateScript, codeStudioGitBoundedScript}, argv[2]) {
			return codeStudioExecResult{}, fmt.Errorf("unexpected script %q", argv)
		}
		command = argv[at:]
	}
	isGit := func(argv []string) bool { return len(command) >= len(argv) && slices.Equal(command[:len(argv)], argv) }
	if !isGit(codeStudioGitIn(folder)) && !isGit(codeStudioGitWithPathspecs(folder)) {
		return codeStudioExecResult{}, fmt.Errorf("unexpected command %q", argv)
	}
	if guard == nil {
		args[len(args)-len(command)+2] = filepath.ToSlash(f.dir)
	}
	return run(program, args)
}

// StartProcess runs a command to its end and then hands out what it has printed.
func (f studioGitFixture) StartProcess(ctx context.Context, id string, spec codeStudioProcessSpec) (codeStudioManaged, error) {
	result, err := f.ExecWithStdin(ctx, id, spec.Argv, nil, time.Minute)
	return &studioGitEnded{Reader: strings.NewReader(result.Output), code: result.ExitCode}, err
}

func (studioGitFixture) EndProcesses(context.Context, string, codeStudioEndRequest) (codeStudioLeft, error) {
	return codeStudioLeft{}, nil
}

type studioGitEnded struct {
	io.Reader
	code int
}

func (p *studioGitEnded) Write(data []byte) (int, error)         { return len(data), nil }
func (p *studioGitEnded) CloseWrite() error                      { return nil }
func (p *studioGitEnded) Resize(context.Context, int, int) error { return nil }
func (p *studioGitEnded) Stderr() io.Reader                      { return nil }
func (p *studioGitEnded) Close() error                           { return nil }
func (p *studioGitEnded) Wait(context.Context) (*int, error)     { return &p.code, nil }

// studioGitShell finds the shell that ships with Git where the system has none.
func studioGitShell() string {
	if path, err := exec.LookPath("sh"); err == nil {
		return path
	}
	return filepath.Join(studioGitTools(), "sh.exe")
}

// studioGitTools is the folder of the shell and the tools that come with Git for Windows.
var studioGitTools = sync.OnceValue(func() string {
	out, _ := exec.Command("git", "--exec-path").Output()
	return filepath.Join(strings.TrimSpace(string(out)), "..", "..", "..", "usr", "bin")
})

// studioGitWindowsScript hands the folders the shell finds to Git in the form it knows there.
var studioGitWindowsScript = strings.NewReplacer(
	"GIT_CEILING_DIRECTORIES=${PWD%/*}/", `GIT_CEILING_DIRECTORIES=$(cygpath -m "${PWD%/*}/")`,
	"root=${PWD%/} nl=", `root=$(cygpath -m "$PWD") nl=`)

// studioGitRunCombined merges both output streams, as the Docker and SSH transports do.
func studioGitRunCombined(ctx context.Context, cmd *exec.Cmd, env []string, input []byte) (codeStudioExecResult, error) {
	// The Git shell on Windows would rewrite arguments that look like POSIX paths.
	cmd.Env = append(append(studioGitWatched(), "MSYS_NO_PATHCONV=1", "MSYS2_ARG_CONV_EXCL=*"), env...)
	if runtime.GOOS == "windows" {
		// The system has a find and a sort of its own.
		cmd.Env = append(cmd.Env, "PATH="+studioGitTools()+";"+os.Getenv("PATH"))
		for i, arg := range cmd.Args {
			cmd.Args[i] = studioGitWindowsScript.Replace(arg)
		}
	}
	cmd.Stdin = bytes.NewReader(input)
	cmd.WaitDelay = time.Minute
	out, err := cmd.CombinedOutput()
	if ctx.Err() != nil {
		return codeStudioExecResult{}, fmt.Errorf("fixture: %w", ctx.Err())
	}
	if _, ok := err.(*exec.ExitError); ok {
		err = nil
	}
	if err != nil {
		return codeStudioExecResult{}, err
	}
	return codeStudioExecResult{Output: string(out), ExitCode: cmd.ProcessState.ExitCode()}, nil
}

func newStudioGitFixture(t *testing.T) (codeStudioHandlers, string) {
	t.Helper()
	if _, err := exec.LookPath("git"); err != nil {
		t.Skip("git unavailable")
	}
	t.Setenv("GIT_CONFIG_NOSYSTEM", "1")
	t.Setenv("GIT_CONFIG_GLOBAL", os.DevNull)
	t.Setenv("GIT_TERMINAL_PROMPT", "0")
	t.Setenv("LC_ALL", "C")
	dir := t.TempDir()
	studioGitRun(t, dir, "init", "-b", "main")
	studioGitRun(t, dir, "config", "user.name", "Studio Test")
	studioGitRun(t, dir, "config", "user.email", "studio@example.invalid")
	studioGitRun(t, dir, "config", "core.autocrlf", "false")
	return codeStudioHandlers{server: testCodeStudioServerWithFakeCodeContainer(t, 1), docker: studioGitFixture{dir: dir}}, dir
}

func studioGitRun(t *testing.T, dir string, args ...string) string {
	t.Helper()
	cmd := exec.Command("git", append([]string{"-C", dir}, args...)...)
	out, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("git %q: %v: %s", args, err, out)
	}
	return strings.TrimSpace(string(out))
}

func studioGitCall(t *testing.T, handler http.HandlerFunc, query string, body any, status int, dest any) {
	t.Helper()
	method := "GET"
	if body != nil {
		method = "POST"
	}
	data, err := json.Marshal(body)
	if err != nil {
		t.Fatal(err)
	}
	rec := httptest.NewRecorder()
	handler(rec, httptest.NewRequest(method, "/api/code-studio/git/"+query, bytes.NewReader(data)))
	if rec.Code != status {
		t.Fatalf("%s %s: got %d, want %d: %s", method, query, rec.Code, status, rec.Body.String())
	}
	if dest != nil {
		if err := json.Unmarshal(rec.Body.Bytes(), dest); err != nil {
			t.Fatal(err)
		}
	}
}

func TestCodeStudioGitHunkRoundTrip(t *testing.T) {
	h, dir := newStudioGitFixture(t)
	const path = "-Grüße [1].txt"
	write := func(data string) {
		t.Helper()
		if err := os.WriteFile(filepath.Join(dir, path), []byte(data), 0600); err != nil {
			t.Fatal(err)
		}
	}
	middle := "2\n3\n4\n5\n6\n7\n8\n9\n10\n11\n"
	write("first\n" + middle + "last\n")
	studioGitRun(t, dir, "add", "-A")
	studioGitRun(t, dir, "commit", "-m", "base")
	changed := "new\nextra\n" + middle + "end"
	write(changed)
	query := "diff?file=" + url.QueryEscape(path)
	var patch codeStudioGitPatch
	studioGitCall(t, h.handleGitDiff, query, nil, 200, &patch)
	if patch.Hunks != 2 || patch.Revision == "" {
		t.Fatalf("expected two editable hunks: %+v", patch)
	}
	body := map[string]any{"path": path, "revision": patch.Revision, "hunk": 2, "staged": false}
	write(changed + "!")
	studioGitCall(t, h.handleGitHunk, "hunk", body, 409, nil)
	if got := studioGitRun(t, dir, "diff", "--cached"); got != "" {
		t.Fatal(got)
	}
	write(changed)
	studioGitCall(t, h.handleGitHunk, "hunk", body, 200, nil)
	if got := studioGitRun(t, dir, "show", ":"+path); got != "first\n"+middle+"end" {
		t.Fatalf("wrong staged text %q", got)
	}
	studioGitCall(t, h.handleGitHunk, "hunk", body, 409, nil)
	studioGitCall(t, h.handleGitDiff, query+"&staged=true", nil, 200, &patch)
	body["revision"], body["hunk"], body["staged"] = patch.Revision, 1, true
	studioGitCall(t, h.handleGitHunk, "hunk", body, 200, nil)
	if got := studioGitRun(t, dir, "diff", "--cached"); got != "" {
		t.Fatalf("index changed: %s", got)
	}
	if got, err := os.ReadFile(filepath.Join(dir, path)); err != nil || string(got) != changed {
		t.Fatalf("worktree changed: %q, %v", got, err)
	}
}

func TestCodeStudioGitSyncAndStashRoundTrip(t *testing.T) {
	h, dir := newStudioGitFixture(t)
	git := func(args ...string) string { t.Helper(); return studioGitRun(t, dir, args...) }
	write := func(path, content string) {
		t.Helper()
		if err := os.WriteFile(filepath.Join(dir, path), []byte(content), 0600); err != nil {
			t.Fatal(err)
		}
	}
	origin := t.TempDir()
	studioGitRun(t, origin, "init", "--bare", "-b", "main")
	git("remote", "add", "origin", origin)
	write("demo", "base\n")
	git("add", "demo")
	git("commit", "-m", "first")
	req := codeStudioGitSyncRequest{Remote: "origin", Branch: "main", Action: "publish", Head: git("rev-parse", "HEAD")}
	studioGitCall(t, h.handleGitSync, "sync", req, 200, nil)
	req.Upstream = "origin/main"
	req.Action = "push"
	write("demo", "next\n")
	git("commit", "-am", "next")
	studioGitCall(t, h.handleGitSync, "sync", req, 409, nil)
	req.Head = git("rev-parse", "HEAD")
	var status struct{ Tracking codeStudioGitTracking }
	studioGitCall(t, h.handleGitStatus, "status", nil, 200, &status)
	if status.Tracking.Ahead != 1 || status.Tracking.Upstream != req.Upstream || strings.Join(status.Tracking.Remotes, ",") != "origin" {
		t.Fatalf("tracking %+v", status)
	}
	studioGitCall(t, h.handleGitSync, "sync", req, 200, nil)
	other := t.TempDir()
	studioGitRun(t, other, "clone", origin, ".")
	studioGitRun(t, other, "-c", "user.name=Other", "-c", "user.email=other@example.invalid", "commit", "--allow-empty", "-m", "from peer")
	studioGitRun(t, other, "push", "origin", "main")
	req.Action = "fetch"
	studioGitCall(t, h.handleGitSync, "sync", req, 200, nil)
	studioGitCall(t, h.handleGitStatus, "status", nil, 200, &status)
	if status.Tracking.Behind != 1 || status.Tracking.Ahead != 0 {
		t.Fatalf("tracking %+v", status)
	}
	write("demo", "index\n")
	git("add", "demo")
	write("demo", "working\n")
	write("notes", "new file\n")
	req.Action = "pull"
	studioGitCall(t, h.handleGitSync, "sync", req, 409, nil)
	studioGitCall(t, h.handleGitStash, "stash", map[string]string{"action": "save", "message": "pending"}, 200, nil)
	var stashes struct{ Stashes []map[string]string }
	studioGitCall(t, h.handleGitStash, "stash", nil, 200, &stashes)
	if len(stashes.Stashes) != 1 || git("status", "--porcelain") != "" {
		t.Fatalf("stash: %+v, status: %s", stashes, git("status", "--porcelain"))
	}
	hash := stashes.Stashes[0]["hash"]
	var preview codeStudioGitPatch
	studioGitCall(t, h.handleGitStash, "stash?hash="+hash, nil, 200, &preview)
	if !strings.Contains(preview.Diff, "+new file") {
		t.Fatalf("missing untracked file: %s", preview.Diff)
	}
	studioGitCall(t, h.handleGitSync, "sync", req, 200, nil)
	if git("rev-parse", "HEAD") != studioGitRun(t, other, "rev-parse", "HEAD") {
		t.Fatal("did not fast-forward")
	}
	apply := map[string]string{"action": "apply", "hash": hash}
	studioGitCall(t, h.handleGitStash, "stash", apply, 200, nil)
	if git("show", ":demo") != "index" || !strings.Contains(git("diff"), "+working") || !strings.Contains(git("status", "--porcelain"), "?? notes") || git("rev-parse", "refs/stash") != hash {
		t.Fatal("stash did not preserve the index, working copy, new file and backup")
	}
	studioGitCall(t, h.handleGitStash, "stash", apply, 409, nil)
}

func TestCodeStudioGitReviewGuards(t *testing.T) {
	docker := &recordingCodeStudioDockerAPI{}
	h := codeStudioHandlers{server: testCodeStudioServerWithFakeCodeContainer(t, 1), docker: docker}
	studioGitCall(t, h.handleGitDiff, "diff?file=../outside", nil, 400, nil)
	studioGitCall(t, h.handleGitHunk, "hunk", nil, 405, nil)
	studioGitCall(t, h.handleGitHunk, "hunk", map[string]any{"path": "../outside", "hunk": 1, "revision": strings.Repeat("a", 64)}, 400, nil)
	studioGitCall(t, h.handleGitSync, "sync", map[string]string{"action": "fetch", "remote": "https://example.invalid"}, 400, nil)
	studioGitCall(t, h.handleGitSync, "sync", map[string]string{"action": "force", "remote": "origin"}, 400, nil)
	studioGitCall(t, h.handleGitStash, "stash", map[string]string{"action": "apply", "hash": "stash@{0}"}, 400, nil)
	h.server.Cfg.VirtualDesktop.ReadOnly = true
	for path, handler := range map[string]http.HandlerFunc{"sync": h.handleGitSync, "stash": h.handleGitStash, "hunk": h.handleGitHunk} {
		studioGitCall(t, handler, path, map[string]string{}, 403, nil)
	}
	if len(docker.commands) != 0 {
		t.Fatalf("rejected requests executed %q", docker.commands)
	}
}

func TestCodeStudioGitSyncRefusesDivergedTips(t *testing.T) {
	h, dir := newStudioGitFixture(t)
	git := func(args ...string) string { t.Helper(); return studioGitRun(t, dir, args...) }
	origin := t.TempDir()
	studioGitRun(t, origin, "init", "--bare", "-b", "main")
	git("remote", "add", "origin", origin)
	git("commit", "--allow-empty", "-m", "shared")
	git("push", "-u", "origin", "main")
	git("switch", "-c", "peer")
	git("commit", "--allow-empty", "-m", "remote change")
	remote := git("rev-parse", "HEAD")
	git("push", "origin", "peer:main")
	git("switch", "main")
	git("commit", "--allow-empty", "-m", "local change")
	local := git("rev-parse", "HEAD")
	for _, action := range []string{"pull", "push"} {
		request := codeStudioGitSyncRequest{Remote: "origin", Branch: "main", Upstream: "origin/main", Head: local, Action: action}
		var reply map[string]string
		studioGitCall(t, h.handleGitSync, "sync", request, 502, &reply)
		if reply["code"] != "git_diverged" || git("rev-parse", "HEAD") != local || studioGitRun(t, origin, "rev-parse", "HEAD") != remote {
			t.Fatalf("%s changed a tip or returned unexpected diagnostics: %v", action, reply)
		}
	}
}

func TestCodeStudioGitSyncOnlyUsesNamedRemotes(t *testing.T) {
	h := codeStudioHandlers{server: testCodeStudioServerWithFakeCodeContainer(t, 1)}
	for _, tc := range []struct {
		name    string
		results []codeStudioExecResult
		status  int
		code    string
	}{
		{"subdirectory", []codeStudioExecResult{{Output: "subdir/\n"}}, 409, "git_target_changed"},
		{"not configured", []codeStudioExecResult{{}, {Output: "backup\n"}}, 409, "git_target_changed"},
		{"sanitized failure", []codeStudioExecResult{{}, {Output: "origin\n"}, {ExitCode: 128, Output: "fatal: authentication failed for https://example.invalid/private"}}, 502, "git_auth_failed"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			docker := &recordingCodeStudioDockerAPI{results: tc.results}
			h.docker = docker
			var reply map[string]string
			studioGitCall(t, h.handleGitSync, "sync", codeStudioGitSyncRequest{Action: "fetch", Remote: "origin"}, tc.status, &reply)
			if reply["code"] != tc.code || strings.Contains(reply["error"], "example.invalid") || len(docker.commands) != len(tc.results) {
				t.Fatalf("reply=%v commands=%q", reply, docker.commands)
			}
		})
	}
}

type studioGitNewFile struct {
	codeStudioBackend
	data     []byte
	physical string
	size     int64
	reads    int
}

func (f *studioGitNewFile) Git(_ context.Context, _ time.Duration, args ...string) (codeStudioExecResult, error) {
	if strings.Join(args, " ") != "ls-files -z --others --exclude-standard -- new.txt" {
		return codeStudioExecResult{}, fmt.Errorf("unexpected command %q", args)
	}
	return codeStudioExecResult{Output: "new.txt\x00"}, nil
}

func (f *studioGitNewFile) Probe(context.Context, string) (codeStudioFileProbe, error) {
	return codeStudioFileProbe{Path: f.physical, Size: f.size}, nil
}

func (f *studioGitNewFile) Read(_ context.Context, path string, limit int64) ([]byte, error) {
	f.reads++
	if path != f.physical || limit > codeStudioGitShowDiffLimit {
		return nil, fmt.Errorf("invalid preview read")
	}
	return f.data, nil
}

func TestCodeStudioGitUntrackedPreview(t *testing.T) {
	h := codeStudioHandlers{}
	for _, tc := range []struct {
		name  string
		file  studioGitNewFile
		want  int
		reads int
	}{
		{"new", studioGitNewFile{physical: "/workspace/new.txt", data: []byte("hello\nsecond")}, 200, 1},
		{"binary", studioGitNewFile{physical: "/workspace/new.txt", data: []byte("bin\x00data")}, 200, 1},
		{"large", studioGitNewFile{physical: "/workspace/new.txt", size: codeStudioGitShowDiffLimit + 1}, 200, 0},
		{"symlink", studioGitNewFile{physical: "/workspace/other.txt"}, 409, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			rec := httptest.NewRecorder()
			h.previewGitUntracked(rec, httptest.NewRequest("GET", "/api/code-studio/git/diff", nil), &tc.file, "new.txt")
			if rec.Code != tc.want || tc.file.reads != tc.reads {
				t.Fatalf("status=%d reads=%d body=%s", rec.Code, tc.file.reads, rec.Body.String())
			}
			if rec.Code != 200 {
				return
			}
			var patch codeStudioGitPatch
			if err := json.Unmarshal(rec.Body.Bytes(), &patch); err != nil {
				t.Fatal(err)
			}
			if patch.Revision != "" || patch.Binary != (tc.name == "binary") || patch.Truncated != (tc.name == "large") || (tc.name == "new" && !strings.Contains(patch.Diff, "+hello\n+second\n")) {
				t.Fatalf("preview %+v", patch)
			}
		})
	}
}
