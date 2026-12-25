package server

import (
	"context"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"
	"time"
)

// studioGitRootState is all of a repository that a command in another one could change.
func studioGitRootState(t *testing.T, dir string) string {
	t.Helper()
	var state strings.Builder
	for _, args := range [][]string{{"status", "--porcelain", "--branch"}, {"ls-files", "--stage"}, {"for-each-ref"}, {"config", "--local", "--list"}} {
		state.WriteString(studioGitRun(t, dir, args...) + "\n")
	}
	return state.String()
}

// studioGitLink makes link lead to target; on Windows a junction needs no special rights.
func studioGitLink(t *testing.T, target, link string) {
	t.Helper()
	if os.Symlink(target, link) == nil {
		return
	}
	if out, err := exec.Command("cmd", "/c", "mklink", "/J", link, target).CombinedOutput(); err != nil {
		t.Fatalf("link %s: %v %s", link, err, out)
	}
}

// The project app has its own repository, the workspace around it has one too.
func TestCodeStudioGitNestedRepository(t *testing.T) {
	h, dir := newStudioGitFixture(t)
	studioGitWrite(t, dir, "root.txt", "needle in the root\n")
	studioGitRun(t, dir, "add", "root.txt")
	studioGitCommit(t, dir, 0, "root")
	studioGitWrite(t, dir, "root.txt", "needle in the root\nstaged\n")
	studioGitRun(t, dir, "add", "root.txt")
	studioGitWrite(t, dir, "app/src/a.txt", "needle\n")
	studioGitWrite(t, dir, "damaged/.git/HEAD", "no repository\n")
	outside := t.TempDir()
	studioGitRun(t, outside, "init", "-q")
	studioGitLink(t, outside, filepath.Join(dir, "link"))
	root := studioGitRootState(t, dir)
	type body = map[string]any
	const file = "src/a.txt"

	for _, repo := range []string{"app", "app/src", "damaged", "missing"} {
		studioGitCode(t, h.handleGitStatus, "status?repo="+repo, nil, 409, "git_not_repository")
		studioGitCode(t, h.handleGitStage, "stage?repo="+repo, body{"paths": []string{file}}, 409, "git_not_repository")
	}
	studioGitCode(t, h.handleGitStatus, "status?repo=link", nil, 400, "invalid_path")
	studioGitCode(t, h.handleGitInit, "init?repo=link", body{}, 400, "invalid_path")
	studioGitCode(t, h.handleGitInit, "init?repo=missing", body{}, 400, "invalid_path")
	studioGitCall(t, h.handleGitInit, "init?repo=app", body{}, 200, nil)
	studioGitCode(t, h.handleGitInit, "init?repo=app", body{}, 409, "git_repository_exists")

	studioGitCall(t, h.handleGitIdentity, "identity?repo=app", body{"name": "App", "email": "app@example.invalid"}, 200, nil)
	for _, path := range []string{"/workspace/root.txt", "/workspace/app", "/workspace/application/a.txt", "../root.txt"} {
		studioGitCode(t, h.handleGitStage, "stage?repo=app", body{"paths": []string{path}}, 400, "invalid_path")
	}
	studioGitCall(t, h.handleGitStage, "stage?repo=app", body{"paths": []string{"/workspace/app/" + file}}, 200, nil)
	var status struct {
		Changes []map[string]string
		IsRepo  bool `json:"is_repo"`
	}
	studioGitCall(t, h.handleGitStatus, "status?repo=/workspace/app", nil, 200, &status)
	if !status.IsRepo || len(status.Changes) != 1 || status.Changes[0]["path"] != file {
		t.Fatalf("status %+v", status)
	}
	studioGitCall(t, h.handleGitCommit, "commit?repo=app", body{"message": "app", "staged_only": true}, 200, nil)
	var graph codeStudioGitGraph
	studioGitCall(t, h.handleGitGraph, "graph?repo=app", nil, 200, &graph)
	if len(graph.Commits) != 1 || graph.Commits[0].Subject != "app" || graph.Commits[0].Author != "App" {
		t.Fatalf("graph %+v", graph)
	}

	var content codeStudioGitFile
	studioGitCall(t, h.handleGitFile, studioGitFileQuery("HEAD", "/workspace/app/"+file)+"&repo=app", nil, 200, &content)
	if content.Path != file || content.Content != "needle\n" {
		t.Fatalf("file %+v", content)
	}
	studioGitCall(t, h.handleGitStageContent, "stage-content?repo=app", body{"path": file, "expected_blob": content.IndexBlob, "content": "needle\nstaged\n"}, 200, nil)
	var changed []string
	defer registerCodeStudioWorkspaceChangeHook(func(_ string, paths []string) { changed = append(changed, paths...) })()
	studioGitCall(t, h.handleGitDiscard, "discard?repo=app", body{"paths": []string{file}}, 200, nil)
	if data, err := os.ReadFile(filepath.Join(dir, "app", "src", "a.txt")); err != nil || string(data) != "needle\nstaged\n" {
		t.Fatalf("discard left %q %v", data, err)
	}
	if want := []string{"/workspace/app/" + file}; !slices.Equal(changed, want) {
		t.Fatalf("changed files %q, want %q", changed, want)
	}

	for _, path := range []string{"", "&path=src", "&path=/workspace/app", "&path=/workspace/app/src&include=*.txt"} {
		var found struct{ Results []codeStudioSearchResult }
		studioGitCall(t, h.handleSearch, "../search?source=git&q=needle&repo=app"+path, nil, 200, &found)
		if len(found.Results) != 1 || found.Results[0] != (codeStudioSearchResult{Path: "/workspace/app/" + file, Line: 1, Preview: "needle"}) {
			t.Fatalf("search %q: %+v", path, found)
		}
	}
	for _, path := range []string{"/workspace", "/workspace/root.txt", "../root.txt"} {
		studioGitCode(t, h.handleSearch, "../search?source=git&q=needle&repo=app&path="+path, nil, 400, "invalid_path")
	}
	if after := studioGitRootState(t, dir); after != root {
		t.Fatalf("the repository around the project changed:\n%s\nbefore:\n%s", after, root)
	}
}

func TestCodeStudioGitNestedRepositoryOverSSH(t *testing.T) {
	h, dir := newStudioGitFixture(t)
	const name, file = "it's $HOME (1)", "a b.txt"
	app := filepath.Join(dir, name)
	studioGitWrite(t, dir, "root.txt", "needle in the root\n")
	studioGitWrite(t, dir, name+"/"+file, "needle\n")
	studioGitWrite(t, dir, "plain/a.txt", "needle\n")
	studioGitRun(t, app, "init", "-q", "-b", "main")
	studioGitRun(t, app, "config", "user.name", "App")
	studioGitRun(t, app, "config", "user.email", "app@example.invalid")
	studioGitRun(t, app, "config", "core.autocrlf", "false")
	studioGitRun(t, app, "add", "-A")
	first := studioGitCommit(t, app, 0, "first")
	base := studioGitRun(t, app, "rev-parse", ":"+file)
	outside := t.TempDir()
	studioGitRun(t, outside, "init", "-q")
	studioGitLink(t, outside, filepath.Join(dir, "link"))
	root := studioGitRootState(t, dir)
	ws := "ws=" + studioGitOverSSH(t, &h, dir)
	repo := ws + "&repo=" + url.QueryEscape(name)

	studioGitCall(t, h.handleGitStageContent, "stage-content?"+repo, map[string]string{"path": "/workspace/" + name + "/" + file, "expected_blob": base, "content": "new\n"}, 200, nil)
	var status struct{ Changes []map[string]string }
	studioGitCall(t, h.handleGitStatus, "status?"+repo, nil, 200, &status)
	if len(status.Changes) != 1 || status.Changes[0]["path"] != file {
		t.Fatalf("status over SSH: %+v", status)
	}
	studioGitCall(t, h.handleGitCommit, "commit?"+repo, map[string]any{"message": "it's \"second\"", "staged_only": true}, 200, nil)
	var content codeStudioGitFile
	studioGitCall(t, h.handleGitFile, studioGitFileQuery("HEAD", file)+"&"+repo, nil, 200, &content)
	if content.Content != "new\n" || studioGitRun(t, app, "rev-parse", "HEAD^") != first {
		t.Fatalf("file over SSH: %+v", content)
	}
	var found struct{ Results []codeStudioSearchResult }
	studioGitCall(t, h.handleSearch, "../search?source=git&q=needle&"+repo, nil, 200, &found)
	if len(found.Results) != 1 || found.Results[0].Path != "/workspace/"+name+"/"+file {
		t.Fatalf("search over SSH: %+v", found)
	}

	studioGitCode(t, h.handleGitStatus, "status?repo=plain&"+ws, nil, 409, "git_not_repository")
	studioGitCode(t, h.handleGitCommit, "commit?repo=plain&"+ws, map[string]any{"message": "x", "add_all": true}, 409, "git_not_repository")
	studioGitCode(t, h.handleGitCommit, "commit?repo=link&"+ws, map[string]any{"message": "x", "add_all": true}, 400, "invalid_path")
	var list struct{ Repositories []codeStudioGitRepository }
	studioGitCall(t, h.handleGitRepositories, "repositories?"+ws, nil, 200, &list)
	if len(list.Repositories) != 2 || list.Repositories[0].Path != "" || list.Repositories[1].Path != name || list.Repositories[1].Branch != "main" {
		t.Fatalf("repositories over SSH: %+v", list)
	}
	if after := studioGitRootState(t, dir); after != root {
		t.Fatalf("the repository around the project changed:\n%s\nbefore:\n%s", after, root)
	}
}

// studioGitRefusingDocker answers like the guard in a folder without a repository.
type studioGitRefusingDocker struct{ recordingCodeStudioDockerAPI }

func (f *studioGitRefusingDocker) Exec(_ context.Context, _ string, argv []string, _ time.Duration) (codeStudioExecResult, error) {
	f.commands = append(f.commands, argv)
	return codeStudioExecResult{Output: "aurago-repo: none\n", ExitCode: 97}, nil
}

func (f *studioGitRefusingDocker) ExecWithStdin(ctx context.Context, id string, argv []string, _ []byte, timeout time.Duration) (codeStudioExecResult, error) {
	return f.Exec(ctx, id, argv, timeout)
}

// Every Git route works in the repository of the request: a name that leaves the workspace
// starts no command, and the first command of all others is guarded.
func TestCodeStudioGitRoutesTakeRepository(t *testing.T) {
	docker := &studioGitRefusingDocker{}
	h := codeStudioHandlers{server: testCodeStudioServerWithFakeCodeContainer(t, 1), docker: docker}
	hash := strings.Repeat("a", 40)
	type body = map[string]any
	paths := body{"paths": []string{"a"}}
	routes := []struct {
		handler http.HandlerFunc
		query   string
		body    any
	}{
		{h.handleGitStatus, "status?", nil},
		{h.handleGitPrograms, "programs?", body{"programs_id": strings.Repeat("a", 64), "allow": true}},
		{h.handleGitDiff, "diff?file=a", nil},
		{h.handleGitDiff, "diff?", nil},
		{h.handleGitHunk, "hunk?", body{"path": "a", "hunk": 1, "revision": strings.Repeat("a", 64)}},
		{h.handleGitSync, "sync?", body{"action": "fetch", "remote": "origin"}},
		{h.handleGitStash, "stash?", nil},
		{h.handleGitStash, "stash?", body{"action": "save"}},
		{h.handleGitCommit, "commit?", body{"message": "x", "paths": []string{"a"}}},
		{h.handleGitCommit, "commit?", body{"message": "x", "amend": true, "staged_only": true, "head": hash}},
		{h.handleGitBranch, "branch?", nil},
		{h.handleGitBranch, "branch?", body{"action": "switch", "name": "dev"}},
		{h.handleGitIdentity, "identity?", body{"name": "A", "email": "a@example.invalid"}},
		{h.handleGitLog, "log?", nil},
		{h.handleGitLog, "log?file=a", nil},
		{h.handleGitStage, "stage?", paths},
		{h.handleGitUnstage, "unstage?", paths},
		{h.handleGitDiscard, "discard?", paths},
		{h.handleGitInit, "init?", body{}},
		{h.handleGitShow, "show?hash=" + hash, nil},
		{h.handleGitBlame, "blame?path=a", nil},
		{h.handleGitBlame, "blame?path=a&rev=" + hash, nil},
		{h.handleGitGraph, "graph?", nil},
		{h.handleGitGraph, "graph?path=a", nil},
		{h.handleGitFile, "file?ref=HEAD&path=a", nil},
		{h.handleGitStageContent, "stage-content?", body{"path": "a", "expected_blob": hash, "content": ""}},
		{h.handleGitUndoCommit, "undo-commit?", body{"head": hash}},
		{h.handleGitOperation, "operation?", nil},
		{h.handleGitOperation, "operation?", body{"kind": "merge", "action": "start", "head": hash, "ref": "dev"}},
		{h.handleGitCheckout, "checkout?", body{"hash": hash}},
		{h.handleGitFetch, "fetch?", body{"unshallow": true}},
		{h.handleGitStash, "stash?", body{"action": "drop", "hash": hash}},
		{h.handleGitRemote, "remote?", nil},
		{h.handleGitRemote, "remote?", body{"action": "add", "name": "o", "url": "https://example.invalid/a.git"}},
		{h.handleGitTag, "tag?", nil},
		{h.handleGitTag, "tag?", body{"action": "create", "name": "v1", "hash": hash}},
		{h.handleGitResolve, "resolve?", body{"path": "a", "action": "mark"}},
		{h.handleSearch, "../search?source=git&q=x", nil},
	}
	source, err := os.ReadFile("code_studio_handlers.go")
	if err != nil {
		t.Fatal(err)
	}
	for _, match := range regexp.MustCompile(`"/api/code-studio/git/([\w-]+)"`).FindAllStringSubmatch(string(source), -1) {
		covered := false
		for _, route := range routes {
			covered = covered || strings.HasPrefix(route.query, match[1]+"?")
		}
		if !covered && match[1] != "repositories" {
			t.Errorf("git/%s is not in this table", match[1])
		}
	}
	for _, route := range routes {
		for _, repo := range []string{"..", "../app", "app/../../x", `..\app`, "/", "/etc", "/workspaces/app", "/workspace/../etc", "-C", "--git-dir=x", "a\nb", "a\x00b", "a\x7f", "\xff"} {
			studioGitCode(t, route.handler, route.query+"&repo="+url.QueryEscape(repo), route.body, 400, "invalid_path")
		}
		studioGitCode(t, route.handler, route.query+"&repo=app/.git", route.body, 409, "git_not_repository")
		if len(docker.commands) != 0 {
			t.Fatalf("%s: a refused name ran %q", route.query, docker.commands)
		}
		studioGitCode(t, route.handler, route.query+"&repo=app", route.body, 409, "git_not_repository")
		mode := "use"
		if strings.HasPrefix(route.query, "init") {
			mode = "create"
		}
		want := []string{"sh", "-c", codeStudioGitRepoScript, "aurago-repo", "/workspace", "/workspace/app", mode}
		if len(docker.commands) != 1 || !slices.Equal(docker.commands[0][:min(len(want), len(docker.commands[0]))], want) {
			t.Fatalf("%s ran %q", route.query, docker.commands)
		}
		docker.commands = nil
	}
}

func TestCodeStudioGitRepositories(t *testing.T) {
	h, dir := newStudioGitFixture(t)
	studioGitWrite(t, dir, "a.txt", "a\n")
	studioGitRun(t, dir, "add", "a.txt")
	head := studioGitCommit(t, dir, 0, "first")
	studioGitRun(t, dir, "worktree", "add", "-q", "--detach", filepath.Join(dir, "tree"))
	for _, name := range []string{"apps/web", "build", "build/cache", "node_modules/dep", "a/b/c/d/e", "a/b/c/d/e2/f"} {
		studioGitRun(t, dir, "init", "-q", "-b", "dev", filepath.Join(dir, filepath.FromSlash(name)))
	}
	studioGitWrite(t, dir, "damaged/.git/HEAD", "no repository\n")

	var reply struct {
		Repositories []codeStudioGitRepository
		Truncated    bool
	}
	studioGitCall(t, h.handleGitRepositories, "repositories", nil, 200, &reply)
	want := []codeStudioGitRepository{
		{Branch: "main", Head: head},
		{Path: "a/b/c/d/e", Branch: "dev"},
		{Path: "apps/web", Branch: "dev"},
		{Path: "build", Branch: "dev"},
		{Path: "tree", Head: head, Detached: true},
	}
	if !slices.Equal(reply.Repositories, want) || reply.Truncated {
		t.Fatalf("repositories %+v, want %+v", reply, want)
	}
	b, err := h.backendFor(httptest.NewRequest(http.MethodGet, "/api/code-studio/git/repositories", nil))
	if err != nil {
		t.Fatal(err)
	}
	if list, truncated, err := codeStudioGitRepositories(t.Context(), b, 2); err != nil || !truncated || !slices.Equal(list, want[:3]) {
		t.Fatalf("limit: %+v %v %v", list, truncated, err)
	}
}

// studioGitPreviewFile is a new file in the project app; link tells what the shell finds.
type studioGitPreviewFile struct {
	studioGitNewFile
	link bool
}

func (f *studioGitPreviewFile) Info() codeStudioWorkspaceInfo {
	return codeStudioWorkspaceInfo{Root: codeStudioWorkspaceRoot}
}

func (f *studioGitPreviewFile) Exec(_ context.Context, argv []string, _ string, _ []byte, _ time.Duration) (codeStudioExecResult, error) {
	if slices.Contains(argv, "ls-files") {
		return codeStudioExecResult{Output: "new.txt\x00"}, nil
	}
	if argv[len(argv)-1] == "/workspace/app/new.txt" && !f.link {
		return codeStudioExecResult{}, nil
	}
	return codeStudioExecResult{ExitCode: 1}, nil
}

func (f *studioGitPreviewFile) Read(ctx context.Context, path string, limit int64) ([]byte, error) {
	if path != "/workspace/app/new.txt" {
		return nil, os.ErrNotExist
	}
	return f.studioGitNewFile.Read(ctx, f.physical, limit)
}

// A project can be reached through a link inside the workspace, a new file must not be one.
func TestCodeStudioGitUntrackedPreviewInRepository(t *testing.T) {
	for physical, statuses := range map[string][2]int{
		"/workspace/app/new.txt":  {200, 200},
		"/workspace/real/new.txt": {200, 409},
	} {
		for i, status := range statuses {
			file := &studioGitPreviewFile{studioGitNewFile{physical: physical, data: []byte("hello\n")}, i == 1}
			b := codeStudioGitRepoBackend{codeStudioBackend: file, repo: "app"}
			var patch codeStudioGitPatch
			studioGitCall(t, func(w http.ResponseWriter, r *http.Request) {
				codeStudioHandlers{}.previewGitUntracked(w, r, b, "new.txt")
			}, "diff", nil, status, &patch)
			if status == 200 && !strings.Contains(patch.Diff, "+hello") {
				t.Fatalf("%s: %+v", physical, patch)
			}
		}
	}
}
