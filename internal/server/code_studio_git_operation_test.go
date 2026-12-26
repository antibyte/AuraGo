package server

import (
	"context"
	"encoding/json"
	"maps"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

type studioGitOperation struct {
	Status, Kind, Action, Result, Operation, Head, Previous, Branch, Code, Error, Message string
	Step, Steps                                                                           int
	Conflicts                                                                             codeStudioGitConflictList
	Files                                                                                 codeStudioNamed
	Parents                                                                               []string
	Target                                                                                codeStudioGitTarget
	Kept                                                                                  []codeStudioKeptFile
	NotKept                                                                               codeStudioNotKept `json:"not_kept"`
}

// studioGitBench is a workspace whose root is a repository with one commit, and the routes
// that change its history.
type studioGitBench struct {
	*codeStudioKeepBench
	git func(args ...string) string
}

func newStudioGitBench(b *codeStudioKeepBench) *studioGitBench {
	b.t.Helper()
	for path, handler := range map[string]http.HandlerFunc{"git/operation": b.handlers.handleGitOperation, "git/checkout": b.handlers.handleGitCheckout,
		"git/fetch": b.handlers.handleGitFetch, "git/sync": b.handlers.handleGitSync, "git/stash": b.handlers.handleGitStash, "git/graph": b.handlers.handleGitGraph} {
		b.mux.HandleFunc("/api/code-studio/"+path, handler)
	}
	g := &studioGitBench{codeStudioKeepBench: b, git: studioGitStart(b.t, b.root)}
	g.commit("base", map[string]string{"a.txt": "one\ntwo\nthree\n", ".gitignore": "*.log\n"})
	return g
}

func (g *studioGitBench) put(files map[string]string) {
	g.t.Helper()
	for name, content := range files {
		studioGitWrite(g.t, g.root, name, content)
		if err := os.Chmod(filepath.Join(g.root, name), 0o644); err != nil { // as Git writes it
			g.t.Fatal(err)
		}
	}
}

func (g *studioGitBench) commit(message string, files map[string]string) string {
	g.t.Helper()
	g.put(files)
	g.git(append([]string{"add", "-f", "--"}, slices.Collect(maps.Keys(files))...)...)
	g.git("commit", "-q", "-m", message)
	return g.git("rev-parse", "HEAD")
}

// branch makes a branch at from with one commit and returns to main.
func (g *studioGitBench) branch(name, from string, files map[string]string) string {
	g.t.Helper()
	g.git("switch", "-q", "-c", name, from)
	hash := g.commit("on "+name, files)
	g.git("switch", "-q", "main")
	return hash
}

// run sends an operation with the commit that is checked out, unless more names another.
func (g *studioGitBench) run(want int, kind, action string, more map[string]any) (answer studioGitOperation) {
	g.t.Helper()
	body := map[string]any{"kind": kind, "action": action, "head": g.git("rev-parse", "HEAD")}
	maps.Copy(body, more)
	g.ask(want, g.one, http.MethodPost, "git/operation", body, &answer)
	if want == http.StatusOK {
		if head := g.git("rev-parse", "HEAD"); answer.Status != "ok" || answer.Head != head || answer.Kept == nil || answer.NotKept.Paths == nil || answer.Conflicts.Paths == nil {
			g.t.Errorf("%s %s: %+v, HEAD is %s", kind, action, answer, head)
		}
	}
	return answer
}

func (g *studioGitBench) start(result, kind, ref string) studioGitOperation {
	g.t.Helper()
	answer := g.run(http.StatusOK, kind, "start", map[string]any{"ref": ref})
	if answer.Result != result {
		g.t.Fatalf("%s %s: %+v, want %s", kind, ref, answer, result)
	}
	return answer
}

func (g *studioGitBench) refuse(status int, code, kind, action string, more map[string]any) studioGitOperation {
	g.t.Helper()
	answer := g.run(status, kind, action, more)
	if answer.Code != code || answer.Error == "" {
		g.t.Errorf("%s %s %v: %+v, want %s", kind, action, more, answer, code)
	}
	return answer
}

func (g *studioGitBench) state(query string) (answer studioGitOperation) {
	g.t.Helper()
	g.ask(http.StatusOK, g.one, http.MethodGet, "git/operation"+query, nil, &answer)
	return answer
}

// files is the working tree without the repository.
func (g *studioGitBench) files() map[string]string {
	g.t.Helper()
	found := studioSnapshot(g.t, g.root)
	maps.DeleteFunc(found, func(name, _ string) bool {
		return name == "." || name == ".git" || strings.HasPrefix(name, ".git"+string(filepath.Separator))
	})
	return found
}

func (g *studioGitBench) idle() {
	g.t.Helper()
	if state := g.state(""); state.Operation != "" || state.Message != "" {
		g.t.Errorf("still waits: %+v", state)
	}
	if status := g.git("status", "--porcelain"); status != "" {
		g.t.Errorf("changes are left: %s", status)
	}
}

func (g *studioGitBench) hook(name, script string) {
	g.t.Helper()
	path := filepath.Join(g.root, ".git", "hooks", name)
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		g.t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte("#!/bin/sh\n"+script+"\n"), 0o755); err != nil {
		g.t.Fatal(err)
	}
	g.t.Cleanup(func() { _ = os.Remove(path) })
}

func TestCodeStudioGitOperationMerge(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		g := newStudioGitBench(b)
		base := g.git("rev-parse", "HEAD")
		g.branch("side/fix#12", base, map[string]string{"side.txt": "side\n"})
		clash := g.branch("clash", base, map[string]string{"a.txt": "one\nCLASH\nthree\n", "clash.txt": "clash\n"})
		main := g.commit("on main", map[string]string{"a.txt": "one\nmain\nthree\n"})

		if state := g.state("?ref=clash"); state.Operation != "" || state.Branch != "main" || state.Head != main ||
			state.Target != (codeStudioGitTarget{Hash: clash, Ahead: 1, Behind: 1}) {
			t.Errorf("before: %+v", state)
		}
		g.git("update-ref", "refs/remotes/origin/main", main)
		if state := g.state("?ref=clash"); !state.Target.RemoteContains {
			t.Errorf("published: %+v", state.Target)
		}
		g.git("config", "branch.main.mergeOptions", "--squash --no-commit")
		answer := g.start(codeStudioGitDone, "merge", "side/fix#12")
		if answer.Previous != main || answer.Operation != "" || answer.Branch != "main" || g.git("log", "-1", "--format=%P %s") != main+" "+g.git("rev-parse", "side/fix#12")+" Merge branch 'side/fix#12'" {
			t.Errorf("merge: %+v, %s", answer, g.git("log", "-1", "--format=%P %s"))
		}
		g.start(codeStudioGitNothing, "merge", "refs/heads/side/fix#12")
		g.idle()

		before := g.files()
		answer = g.start(codeStudioGitConflicted, "merge", "clash")
		if answer.Operation != "merge" || answer.Conflicts.Count != 1 || !slices.Equal(answer.Conflicts.Paths, []string{"a.txt"}) || answer.Previous != answer.Head {
			t.Errorf("conflict: %+v", answer)
		}
		if text := g.read("/workspace/a.txt"); !strings.Contains(text, "<<<<<<< HEAD\n") || !strings.Contains(text, ">>>>>>> clash\n") {
			t.Errorf("the marks name no branch: %q", text)
		}
		if state := g.state(""); state.Operation != "merge" || state.Message != "Merge branch 'clash'" || !slices.Equal(state.Conflicts.Paths, []string{"a.txt"}) {
			t.Errorf("waiting: %+v", state)
		}
		g.refuse(http.StatusConflict, "git_conflicts_unresolved", "merge", "continue", nil)
		g.refuse(http.StatusConflict, "git_operation_running", "merge", "start", map[string]any{"ref": "clash"})
		g.refuse(http.StatusConflict, "git_operation_running", "rebase", "abort", nil)

		// What somebody has resolved comes back after an abort, whether it is staged or not.
		g.put(map[string]string{"a.txt": "one\nboth\nthree\n"})
		answer = g.run(http.StatusOK, "merge", "abort", nil)
		sameSnapshot(t, "abort", g.files(), before)
		g.idle()
		if answer.Result != codeStudioGitDone || len(answer.Kept) != 1 || answer.Kept[0].Path != "/workspace/a.txt" {
			t.Fatalf("abort: %+v", answer)
		}
		g.undoAll(codeStudioKeepAnswer{Kept: answer.Kept}, map[string]string{"/workspace/a.txt": "one\nboth\nthree\n"})
		g.git("checkout", "--", "a.txt")
		g.start(codeStudioGitConflicted, "merge", "clash")
		g.put(map[string]string{"a.txt": "one\nstaged\nthree\n"})
		g.git("add", "a.txt")
		if answer = g.run(http.StatusOK, "merge", "abort", nil); len(answer.Kept) != 1 || g.content(answer.Kept[0].ID) != "one\nstaged\nthree\n" {
			t.Errorf("abort of a staged file: %+v", answer)
		}

		g.start(codeStudioGitConflicted, "merge", "clash")
		g.put(map[string]string{"a.txt": "one\nboth\nthree\n"})
		g.git("add", "a.txt")
		if answer = g.run(http.StatusOK, "merge", "continue", nil); answer.Result != codeStudioGitDone || g.git("log", "-1", "--format=%s") != "Merge branch 'clash'" || g.git("rev-parse", "HEAD^2") != clash {
			t.Errorf("continue: %+v", answer)
		}
		g.refuse(http.StatusConflict, "git_operation_missing", "merge", "continue", nil)
		g.refuse(http.StatusConflict, "git_operation_missing", "merge", "abort", nil)

		// A fast-forward makes no commit, so nobody has to say who they are.
		g.git("switch", "-q", "-c", "behind", base)
		g.git("config", "--unset", "user.name")
		g.git("config", "--unset", "user.email")
		g.git("config", "user.useConfigOnly", "true")
		if answer = g.start(codeStudioGitDone, "merge", "main"); answer.Head != g.git("rev-parse", "main") || answer.Branch != "behind" {
			t.Errorf("fast-forward: %+v", answer)
		}
		g.git("switch", "-q", "clash")
		g.refuse(http.StatusConflict, "git_identity_required", "merge", "start", map[string]any{"ref": "side/fix#12"})
		g.refuse(http.StatusConflict, "git_identity_required", "rebase", "start", map[string]any{"ref": "side/fix#12"})
		g.refuse(http.StatusConflict, "git_identity_required", "cherry-pick", "start", map[string]any{"ref": "side/fix#12"})
		g.idle()
	})
}

func TestCodeStudioGitOperationPickAndRevert(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		g := newStudioGitBench(b)
		base := g.git("rev-parse", "HEAD")
		side := g.branch("side", base, map[string]string{"side.txt": "side\n"})
		clash := g.branch("clash", base, map[string]string{"a.txt": "one\nCLASH\nthree\n"})
		g.commit("on main", map[string]string{"a.txt": "one\nmain\nthree\n"})

		if answer := g.start(codeStudioGitDone, "cherry-pick", side); g.git("log", "-1", "--format=%s") != "on side" || answer.Branch != "main" {
			t.Errorf("pick: %+v", answer)
		}
		picked := g.git("rev-parse", "HEAD")
		g.start(codeStudioGitNothing, "cherry-pick", side[:12])
		g.idle()
		g.start(codeStudioGitDone, "revert", picked)
		g.start(codeStudioGitNothing, "revert", picked)
		g.idle()

		g.start(codeStudioGitConflicted, "cherry-pick", "clash")
		if state := g.state(""); state.Operation != "cherry-pick" || state.Message != "on clash" {
			t.Errorf("waiting: %+v", state)
		}
		g.put(map[string]string{"a.txt": "one\nboth\nthree\n"})
		g.git("add", "a.txt")
		if answer := g.run(http.StatusOK, "cherry-pick", "continue", nil); answer.Result != codeStudioGitDone || g.git("log", "-1", "--format=%s") != "on clash" {
			t.Errorf("continue: %+v", answer)
		}
		g.start(codeStudioGitConflicted, "revert", clash)
		if answer := g.run(http.StatusOK, "revert", "skip", nil); answer.Result != codeStudioGitDone || answer.Operation != "" || len(answer.Kept) != 1 {
			t.Errorf("skip: %+v", answer)
		}
		// Resolved to what the branch has already: there is nothing left to commit.
		g.start(codeStudioGitConflicted, "cherry-pick", "clash")
		g.git("checkout", "--ours", "--", "a.txt")
		g.git("add", "a.txt")
		if answer := g.run(http.StatusOK, "cherry-pick", "continue", nil); answer.Result != codeStudioGitNothing || answer.Operation != "" {
			t.Errorf("continue with nothing: %+v", answer)
		}
		g.idle()

		g.git("switch", "-q", "-c", "merged", base)
		g.git("merge", "-q", "--no-ff", "-m", "a merge", "side")
		merge := g.git("rev-parse", "HEAD")
		g.git("switch", "-q", "main")
		for _, kind := range []string{"cherry-pick", "revert"} {
			if answer := g.refuse(http.StatusConflict, "git_parent_required", kind, "start", map[string]any{"ref": merge}); !slices.Equal(answer.Parents, []string{base, side}) {
				t.Errorf("parents of the merge: %q", answer.Parents)
			}
			g.refuse(http.StatusBadRequest, "invalid_request", kind, "start", map[string]any{"ref": merge, "parent": 3})
			g.refuse(http.StatusBadRequest, "invalid_request", kind, "start", map[string]any{"ref": side, "parent": 1})
			if answer := g.run(http.StatusOK, kind, "start", map[string]any{"ref": merge, "parent": 1}); answer.Result != codeStudioGitDone {
				t.Errorf("%s of a merge: %+v", kind, answer)
			}
		}
		g.idle()
	})
}

func TestCodeStudioGitOperationRebase(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		g := newStudioGitBench(b)
		base := g.git("rev-parse", "HEAD")
		g.branch("topic", base, map[string]string{"a.txt": "one\ntopic\nthree\n"})
		g.git("switch", "-q", "topic")
		topic := g.commit("second", map[string]string{"second.txt": "second\n"})
		g.git("switch", "-q", "main")
		main := g.commit("on main", map[string]string{"a.txt": "one\nmain\nthree\n"})
		g.git("switch", "-q", "topic")

		g.start(codeStudioGitNothing, "rebase", base)
		g.put(map[string]string{"second.txt": "changed\n"})
		g.refuse(http.StatusConflict, "git_dirty", "rebase", "start", map[string]any{"ref": "main"})
		g.git("add", "-A")
		g.refuse(http.StatusConflict, "git_dirty", "rebase", "start", map[string]any{"ref": "main"})
		g.git("reset", "-q", "--hard")

		before := g.files()
		answer := g.start(codeStudioGitConflicted, "rebase", "main")
		if answer.Operation != "rebase" || answer.Branch != "topic" || answer.Head != main || answer.Previous != topic || answer.Step != 1 || answer.Steps != 2 || !slices.Equal(answer.Conflicts.Paths, []string{"a.txt"}) {
			t.Errorf("conflict: %+v", answer)
		}
		// An abort of a rebase resets everything: also a file that has nothing to do with it.
		g.put(map[string]string{"a.txt": "one\nboth\nthree\n", ".gitignore": "*.log\n*.tmp\n"})
		answer = g.run(http.StatusOK, "rebase", "abort", nil)
		sameSnapshot(t, "abort", g.files(), before)
		if len(answer.Kept) != 2 || answer.Head != topic || answer.Branch != "topic" {
			t.Errorf("abort: %+v", answer)
		}
		g.undoAll(codeStudioKeepAnswer{Kept: answer.Kept}, map[string]string{"/workspace/a.txt": "one\nboth\nthree\n", "/workspace/.gitignore": "*.log\n*.tmp\n"})
		g.git("reset", "-q", "--hard")

		g.start(codeStudioGitConflicted, "rebase", "main")
		if answer = g.run(http.StatusOK, "rebase", "skip", nil); answer.Result != codeStudioGitDone || g.git("log", "--format=%s", "main..topic") != "second" || answer.Branch != "topic" {
			t.Errorf("skip: %+v", answer)
		}
		g.idle()
		g.git("reset", "-q", "--hard", topic)
		g.start(codeStudioGitConflicted, "rebase", "main")
		g.put(map[string]string{"a.txt": "one\nboth\nthree\n"})
		g.git("add", "a.txt")
		g.put(map[string]string{"a.txt": "one\nmore\nthree\n"})
		g.refuse(http.StatusConflict, "git_dirty", "rebase", "continue", nil)
		g.git("add", "a.txt")
		if answer = g.run(http.StatusOK, "rebase", "continue", nil); answer.Result != codeStudioGitDone || g.git("log", "--format=%s", "main..topic") != "second\non topic" || g.read("/workspace/a.txt") != "one\nmore\nthree\n" {
			t.Errorf("continue: %+v", answer)
		}
		g.idle()
	})
}

// Git replaces a file without a word if it is one that it ignores, or lies in the way of a
// step in between.
func TestCodeStudioGitOperationSparesWhatGitIgnores(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		g := newStudioGitBench(b)
		base := g.git("rev-parse", "HEAD")
		if err := os.Symlink("a.txt", filepath.Join(g.root, "turns")); err != nil {
			t.Fatal(err)
		}
		g.git("add", "turns")
		g.git("commit", "-q", "-m", "a link")
		linked := g.git("rev-parse", "HEAD")
		const odd = "it's \"odd\"\n -x.log"
		logs := g.branch("logs", base, map[string]string{"own.log": "theirs", "deep/er.log": "theirs", odd: "theirs", "folder.log": "theirs", "free.txt": "free"})
		g.git("switch", "-q", "-c", "between", linked)
		g.commit("adds", map[string]string{"own.log": "in between"})
		g.git("rm", "-q", "own.log")
		g.git("commit", "-q", "-m", "removes")
		g.git("switch", "-q", "-c", "tidy", linked)
		g.git("rm", "-q", "turns")
		if err := os.Mkdir(filepath.Join(g.root, "turns"), 0o755); err != nil {
			t.Fatal(err)
		}
		tidy := g.commit("a folder now", map[string]string{"turns/x.txt": "x\n"})
		g.git("switch", "-q", "main")
		g.commit("on main", map[string]string{"main.txt": "main\n"})

		g.put(map[string]string{"own.log": "mine", "deep": "mine", odd: "mine", "folder.log/x": "mine"})
		before := g.files()
		want := []string{"deep", "folder.log/x", odd, "own.log"}
		for _, kind := range []string{"merge", "rebase", "cherry-pick"} {
			answer := g.refuse(http.StatusConflict, "git_would_overwrite", kind, "start", map[string]any{"ref": "logs"})
			slices.Sort(answer.Files.Paths)
			if answer.Files.Count != len(want) || !slices.Equal(answer.Files.Paths, want) {
				t.Errorf("%s in the way of: %+v", kind, answer.Files)
			}
		}
		g.ask(http.StatusConflict, g.one, http.MethodPost, "git/checkout", map[string]any{"hash": logs}, &studioGitOperation{})
		if err := os.Remove(filepath.Join(g.root, "deep")); err != nil {
			t.Fatal(err)
		}
		delete(before, "deep")
		g.git("switch", "-q", "between")
		if answer := g.refuse(http.StatusConflict, "git_would_overwrite", "rebase", "start", map[string]any{"ref": "main"}); !slices.Equal(answer.Files.Paths, []string{"own.log"}) {
			t.Errorf("a step in between: %+v", answer.Files)
		}
		g.git("switch", "-q", "main")
		sameSnapshot(t, "refused", g.files(), before)

		// A link that Git knows is not in the way of a folder.
		g.start(codeStudioGitDone, "merge", tidy)
		if g.read("/workspace/turns/x.txt") != "x\n" || g.read("/workspace/own.log") != "mine" {
			t.Error("the folder has not come")
		}

		// Git says itself which changes are in the way of a merge.
		g.put(map[string]string{"free.txt": "mine"})
		g.git("branch", "free", base)
		g.git("switch", "-q", "free")
		g.commit("free", map[string]string{"free.txt": "theirs"})
		g.git("switch", "-q", "main")
		g.put(map[string]string{"free.txt": "mine"})
		if answer := g.refuse(http.StatusConflict, "git_would_overwrite", "merge", "start", map[string]any{"ref": "free"}); !slices.Equal(answer.Files.Paths, []string{"free.txt"}) {
			t.Errorf("untracked: %+v", answer)
		}
		g.branch("text", base, map[string]string{"a.txt": "theirs\n"})
		g.put(map[string]string{"a.txt": "mine\n"})
		if answer := g.refuse(http.StatusConflict, "git_would_overwrite", "merge", "start", map[string]any{"ref": "text"}); !slices.Equal(answer.Files.Paths, []string{"a.txt"}) {
			t.Errorf("changed: %+v", answer)
		}
		if g.read("/workspace/a.txt") != "mine\n" || g.read("/workspace/free.txt") != "mine" {
			t.Error("a refused merge has changed files")
		}
	})
}

// A pull does the same as a merge: git pull itself would replace files that Git ignores.
func TestCodeStudioGitPullSparesWhatGitIgnores(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		g := newStudioGitBench(b)
		origin := t.TempDir()
		studioGitRun(t, origin, "init", "-q", "--bare", "-b", "main")
		g.git("remote", "add", "origin", origin)
		g.git("push", "-q", "-u", "origin", "main")
		base := g.git("rev-parse", "HEAD")
		theirs := g.branch("theirs", base, map[string]string{"own.log": "theirs", "deep/er.log": "theirs", "new.txt": "new\n"})
		g.git("push", "-q", "origin", "theirs:main")
		g.put(map[string]string{"own.log": "mine", "deep": "mine", "other.log": "mine"})
		g.git("config", "--add", "core.excludesFile", filepath.Join(g.root, ".git", "own-excludes"))
		studioGitWrite(t, g.root, ".git/own-excludes", "deep\n")
		pull := func(want int, head string) (answer struct {
			Status, Code, Error string
			Files               codeStudioNamed
		}) {
			t.Helper()
			g.ask(want, g.one, http.MethodPost, "git/sync", codeStudioGitSyncRequest{Action: "pull", Remote: "origin", Branch: "main", Upstream: "origin/main", Head: head}, &answer)
			return answer
		}
		before := g.files()
		answer := pull(http.StatusConflict, base)
		slices.Sort(answer.Files.Paths)
		if answer.Code != "git_would_overwrite" || !slices.Equal(answer.Files.Paths, []string{"deep", "own.log"}) || g.git("rev-parse", "HEAD") != base {
			t.Errorf("ignored files are in the way: %+v", answer)
		}
		sameSnapshot(t, "refused", g.files(), before)
		for _, name := range []string{"deep", "own.log"} {
			if err := os.Remove(filepath.Join(g.root, name)); err != nil {
				t.Fatal(err)
			}
		}
		g.git("config", "branch.main.mergeOptions", "--squash")
		if answer := pull(http.StatusOK, base); answer.Status != "ok" || g.git("rev-parse", "HEAD") != theirs || g.git("symbolic-ref", "HEAD") != "refs/heads/main" {
			t.Errorf("pull: %+v", answer)
		}
		if g.read("/workspace/own.log") != "theirs" || g.read("/workspace/other.log") != "mine" || g.git("status", "--porcelain") != "" {
			t.Error("the files are not those of the commit")
		}
		pull(http.StatusOK, theirs) // nothing new
		if answer := pull(http.StatusConflict, base); answer.Code != "git_target_changed" {
			t.Errorf("an old commit: %+v", answer)
		}
	})
}

func TestCodeStudioGitOperationRefuses(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		g := newStudioGitBench(b)
		base := g.git("rev-parse", "HEAD")
		side := g.branch("side", base, map[string]string{"side.txt": "side\n"})
		main := g.commit("on main", map[string]string{"main.txt": "main\n"})
		before := g.files()

		g.refuse(http.StatusConflict, "git_head_changed", "merge", "start", map[string]any{"ref": "side", "head": base})
		// Another branch on the same commit is not the one that the user was asked about.
		g.git("switch", "-q", "-c", "twin")
		for _, kind := range []string{"merge", "rebase", "cherry-pick"} {
			for _, branch := range []string{"main", "refs/heads/main", "", "twi"} {
				g.refuse(http.StatusConflict, "git_branch_changed", kind, "start", map[string]any{"ref": "side", "branch": branch})
			}
		}
		g.refuse(http.StatusBadRequest, "invalid_request", "merge", "abort", map[string]any{"branch": "twin"})
		if at := g.git("rev-parse", "HEAD"); at != main {
			t.Fatalf("twin is at %s, want %s", at, main)
		}
		if answer := g.run(http.StatusOK, "merge", "start", map[string]any{"ref": "side", "branch": "twin"}); answer.Result != "done" {
			t.Errorf("the branch that was asked about: %+v", answer)
		}
		g.git("switch", "-q", "main")
		g.git("branch", "-q", "-D", "twin")
		g.refuse(http.StatusConflict, "git_target_changed", "merge", "start", map[string]any{"ref": "side", "hash": base})
		for _, ref := range []string{"-rf", "--upload-pack=x", "$(id) x", "a\nb", "../side", "side..main", "side^", "@{-1}", ":/base", "", "@", " side", "side ", "si*de", "a//b", "/side"} {
			g.refuse(http.StatusBadRequest, "git_invalid_ref", "merge", "start", map[string]any{"ref": ref})
		}
		for _, ref := range []string{"$(id)", "`id`", "sid", strings.Repeat("n", 255), side[:39] + "x", strings.Repeat("0", 40), "refs/heads/none", "HEAD~"[:4] + "x"} {
			if answer := g.run(http.StatusNotFound, "merge", "start", map[string]any{"ref": ref}); answer.Code != "git_ref_not_found" {
				t.Errorf("%q: %+v", ref, answer)
			}
		}
		for name, more := range map[string]map[string]any{
			"kind": {"kind": "bisect", "ref": "side"}, "action": {"action": "quit", "ref": "side"}, "skip a merge": {"action": "skip"},
			"parent of a merge": {"ref": "side", "parent": 1}, "negative": {"kind": "revert", "ref": "side", "parent": -1}, "ref of an abort": {"action": "abort", "ref": "side"},
		} {
			if answer := g.run(http.StatusBadRequest, "merge", "start", more); answer.Code != "invalid_request" {
				t.Errorf("%s: %+v", name, answer)
			}
		}
		g.git("checkout", "-q", "--orphan", "alone")
		g.git("commit", "-q", "-m", "another beginning")
		g.refuse(http.StatusConflict, "git_unrelated_histories", "merge", "start", map[string]any{"ref": "main"})
		g.git("switch", "-q", "main")
		g.git("config", "merge.ff", "only")
		g.refuse(http.StatusConflict, "git_diverged", "merge", "start", map[string]any{"ref": "side"})
		g.git("config", "--unset", "merge.ff")

		g.hook("pre-rebase", "echo 'no rebase today'; exit 1")
		if answer := g.refuse(http.StatusConflict, "git_hook_refused", "rebase", "start", map[string]any{"ref": "side"}); !strings.Contains(answer.Error, "no rebase today") {
			t.Errorf("the words of the hook are missing: %q", answer.Error)
		}
		g.hook("commit-msg", "echo 'no ticket'; exit 1")
		if answer := g.start(codeStudioGitStopped, "merge", "side"); answer.Code != "git_hook_refused" || !strings.Contains(answer.Error, "no ticket") || answer.Operation != "merge" || answer.Conflicts.Count != 0 {
			t.Errorf("a hook refuses: %+v", answer)
		}
		g.refuse(http.StatusConflict, "git_hook_refused", "merge", "continue", nil)
		if answer := g.run(http.StatusOK, "merge", "abort", nil); len(answer.Kept) != 0 || answer.NotKept.Count != 0 {
			t.Errorf("nothing of the user was in it: %+v", answer)
		}
		if err := os.Remove(filepath.Join(g.root, ".git", "hooks", "commit-msg")); err != nil {
			t.Fatal(err)
		}
		g.git("config", "commit.gpgSign", "true")
		g.git("config", "gpg.program", "false")
		if answer := g.start(codeStudioGitStopped, "merge", "side"); answer.Code != "git_sign_failed" {
			t.Errorf("no signature: %+v", answer)
		}
		g.run(http.StatusOK, "merge", "abort", nil)
		if g.git("rev-parse", "HEAD") != main {
			t.Error("the branch has moved")
		}
		sameSnapshot(t, "refused", g.files(), before)
		g.idle()

		g.git("bisect", "start")
		g.refuse(http.StatusConflict, "git_operation_running", "merge", "start", map[string]any{"ref": "side"})
		g.refuse(http.StatusConflict, "git_operation_running", "merge", "abort", nil)
	})
}

func TestCodeStudioGitOperationInProjects(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		g := newStudioGitBench(b)
		app := filepath.Join(b.root, "app")
		git := studioGitStart(t, app)
		send := func(want int, repo string, body map[string]any) (answer studioGitOperation) {
			t.Helper()
			b.ask(want, b.one, http.MethodPost, "git/operation?repo="+repo, body, &answer)
			return answer
		}
		body := map[string]any{"kind": "merge", "action": "start", "head": strings.Repeat("a", 40), "ref": "side"}
		if answer := send(http.StatusConflict, "app", body); answer.Code != "git_no_commit" {
			t.Errorf("without a commit: %+v", answer)
		}
		studioGitWrite(t, app, "a.txt", "one\n")
		git("add", "-A")
		git("commit", "-q", "-m", "one")
		git("switch", "-q", "-c", "side")
		studioGitWrite(t, app, "a.txt", "two\n")
		git("commit", "-q", "-a", "-m", "two")
		git("switch", "-q", "main")
		studioGitWrite(t, app, "a.txt", "three\n")
		git("commit", "-q", "-a", "-m", "three")
		body["head"] = git("rev-parse", "HEAD")
		if answer := send(http.StatusOK, "app", body); answer.Result != codeStudioGitConflicted || !slices.Equal(answer.Conflicts.Paths, []string{"a.txt"}) {
			t.Errorf("project: %+v", answer)
		}
		studioGitWrite(t, app, "a.txt", "both\n")
		delete(body, "ref")
		body["action"] = "abort"
		if answer := send(http.StatusOK, "app", body); len(answer.Kept) != 1 || answer.Kept[0].Path != "/workspace/app/a.txt" || g.content(answer.Kept[0].ID) != "both\n" {
			t.Errorf("abort in the project: %+v", answer)
		}
		if err := os.MkdirAll(filepath.Join(b.root, "part"), 0o755); err != nil {
			t.Fatal(err)
		}
		if answer := send(http.StatusConflict, "part", body); answer.Code != "git_not_repository" {
			t.Errorf("a folder of the repository: %+v", answer)
		}
	})
}

// The page goes away while Git works, or an administrator takes the right to write.
func TestCodeStudioGitOperationEndsWhole(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		g := newStudioGitBench(b)
		side := g.branch("side", "main", map[string]string{"side.txt": "side\n"})
		main := g.commit("on main", map[string]string{"main.txt": "main\n"})
		before := g.files()
		reached, goOn := filepath.Join(t.TempDir(), "reached"), filepath.Join(t.TempDir(), "go")
		g.hook("commit-msg", "echo $$ >'"+reached+"'; while [ ! -e '"+goOn+"' ]; do sleep 0.1; done")
		begin := func(ctx context.Context) (*httptest.ResponseRecorder, chan struct{}) {
			raw, _ := json.Marshal(map[string]any{"kind": "merge", "action": "start", "head": main, "ref": "side"})
			req := httptest.NewRequestWithContext(ctx, http.MethodPost, "/api/code-studio/git/operation", strings.NewReader(string(raw)))
			req.Header.Set("Origin", "http://"+req.Host)
			req.Header.Set(codeStudioWorkspaceHeader, b.one)
			rec, done := httptest.NewRecorder(), make(chan struct{})
			go func() { defer close(done); b.mux.ServeHTTP(rec, req) }()
			for deadline := time.Now().Add(time.Minute); ; time.Sleep(20 * time.Millisecond) {
				if text, _ := os.ReadFile(reached); strings.HasSuffix(string(text), "\n") {
					return rec, done
				}
				if time.Now().After(deadline) {
					t.Fatal("the hook does not run")
				}
			}
		}

		rec, done := begin(t.Context())
		next := *b.server.ConfigSnapshot()
		next.VirtualDesktop.ReadOnly = true
		replace := func() {
			b.server.CfgMu.Lock()
			defer b.server.CfgMu.Unlock()
			b.server.replaceConfigSnapshot(&next)
		}
		replace()
		<-done
		if rec.Code != http.StatusForbidden || !strings.Contains(rec.Body.String(), `"desktop_readonly"`) {
			t.Errorf("read-only: %d %s", rec.Code, rec.Body)
		}
		waitForStudioProgram(t, reached)
		if head := g.git("rev-parse", "HEAD"); head != main {
			t.Errorf("HEAD is %s", head)
		}
		sameSnapshot(t, "taken back", g.files(), before)
		writable := next
		writable.VirtualDesktop.ReadOnly = false
		next = writable
		replace()
		g.idle()

		if err := os.Remove(reached); err != nil {
			t.Fatal(err)
		}
		ctx, leave := context.WithCancel(t.Context())
		_, done = begin(ctx)
		leave()
		time.Sleep(200 * time.Millisecond)
		if err := os.WriteFile(goOn, nil, 0o600); err != nil {
			t.Fatal(err)
		}
		<-done
		if parents := g.git("log", "-1", "--format=%P"); parents != main+" "+side {
			t.Errorf("the merge has not come to its end: %s", parents)
		}
		g.idle()
	})
}
