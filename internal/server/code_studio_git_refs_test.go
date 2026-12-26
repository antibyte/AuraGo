package server

import (
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Two branches on one commit: its hash cannot tell that the user was asked about the other
// one, so nothing may change once a request names the branch.
func TestCodeStudioGitKeepsToTheBranchThatWasAskedAbout(t *testing.T) {
	h, dir := newStudioGitFixture(t)
	git := func(args ...string) string { t.Helper(); return studioGitRun(t, dir, args...) }
	studioGitWrite(t, dir, "a.txt", "a\n")
	git("add", "-A")
	studioGitCommit(t, dir, 0, "first")
	studioGitWrite(t, dir, "a.txt", "b\n")
	head := studioGitCommit(t, dir, 1, "second", "-a")
	git("switch", "-q", "-c", "other")
	h.docker = studioGitFixture{dir: dir}
	requests := func(branch any) map[string]map[string]any {
		return map[string]map[string]any{
			"commit":      {"message": "new", "paths": []string{"b.txt"}, "branch": branch},
			"undo-commit": {"head": head, "branch": branch},
		}
	}
	handlers := map[string]http.HandlerFunc{"commit": h.handleGitCommit, "undo-commit": h.handleGitUndoCommit}
	studioGitWrite(t, dir, "b.txt", "b\n")
	for name, handler := range handlers {
		for _, branch := range []any{"main", "refs/heads/main", "", "oth"} {
			studioGitCode(t, handler, name, requests(branch)[name], 409, "git_branch_changed")
		}
		if git("rev-parse", "other") != head || git("rev-parse", "main") != head || git("status", "--porcelain") != "?? b.txt" {
			t.Fatalf("%s changed something: %s", name, git("status", "--porcelain", "-b"))
		}
	}
	studioGitCall(t, h.handleGitUndoCommit, "undo-commit", requests("other")["undo-commit"], 200, nil)
	git("reset", "-q", "--soft", head)
	studioGitCall(t, h.handleGitCommit, "commit", requests("refs/heads/other")["commit"], 200, nil)
	if git("log", "--format=%s", "-2") != "new\nsecond" || git("rev-parse", "main") != head {
		t.Errorf("log:\n%s", git("log", "--oneline", "--all", "--graph"))
	}
	// Without a branch HEAD is a name as well.
	git("switch", "-q", "--detach")
	studioGitWrite(t, dir, "c.txt", "c\n")
	studioGitCode(t, h.handleGitCommit, "commit", map[string]any{"message": "c", "paths": []string{"c.txt"}, "branch": "other"}, 409, "git_branch_changed")
	studioGitCall(t, h.handleGitCommit, "commit", map[string]any{"message": "c", "paths": []string{"c.txt"}, "branch": ""}, 200, nil)
}

// Undo and amend change only the last commit, only while it is the one the user saw and
// only while no remote has it.
func TestCodeStudioGitUndoAndAmend(t *testing.T) {
	h, dir := newStudioGitFixture(t)
	git := func(args ...string) string { t.Helper(); return studioGitRun(t, dir, args...) }
	origin := t.TempDir()
	studioGitRun(t, origin, "init", "-q", "--bare", "-b", "main")
	git("remote", "add", "origin", filepath.ToSlash(origin))
	studioGitWrite(t, dir, "a.txt", "a\n")
	git("add", "-A")
	first := studioGitCommit(t, dir, 0, "first")
	studioGitWrite(t, dir, "a.txt", "b\n")
	second := studioGitCommit(t, dir, 1, "second\n\nwith a body", "-a")
	h.docker = studioGitFixture{dir: dir, env: []string{"GIT_TRACE=1"}}
	undo := func(head string) map[string]string { return map[string]string{"head": head} }
	amend := func(head, message string) map[string]any {
		return map[string]any{"amend": true, "head": head, "message": message, "staged_only": true}
	}

	studioGitCode(t, h.handleGitUndoCommit, "undo-commit", undo(first), 409, "git_head_changed")
	studioGitCode(t, h.handleGitCommit, "commit", amend(first, "x"), 409, "git_head_changed")
	var reply struct {
		Status, Message, Head, Hash string
		Amended                     bool
	}
	studioGitCall(t, h.handleGitUndoCommit, "undo-commit", undo(second), 200, &reply)
	if reply.Message != "second\n\nwith a body" || reply.Head != first || git("rev-parse", "main") != first {
		t.Fatalf("undo %+v", reply)
	}
	if status := git("status", "--porcelain"); status != "M  a.txt" {
		t.Fatalf("undo must keep the change staged, status %q", status)
	}

	// Amend takes the staged change into the first commit; then only its message.
	studioGitCall(t, h.handleGitCommit, "commit", amend(first, "first, better"), 200, &reply)
	if !reply.Amended || reply.Head != git("rev-parse", "HEAD") || !strings.HasPrefix(reply.Head, reply.Hash) || git("rev-list", "--count", "HEAD") != "1" || git("show", "HEAD:a.txt") != "b" {
		t.Fatalf("amend %+v", reply)
	}
	studioGitCall(t, h.handleGitCommit, "commit", amend(reply.Head, "only words"), 200, &reply)
	if git("log", "-1", "--format=%s") != "only words" || git("show", "HEAD:a.txt") != "b" {
		t.Fatal("amend of the message changed the files")
	}

	git("push", "-q", "origin", "main")
	studioGitCode(t, h.handleGitUndoCommit, "undo-commit", undo(reply.Head), 409, "git_commit_published")
	studioGitWrite(t, dir, "a.txt", "c\n")
	studioGitCode(t, h.handleGitCommit, "commit", map[string]any{"amend": true, "head": reply.Head, "message": "x", "paths": []string{"a.txt"}}, 409, "git_commit_published")
	if status := git("status", "--porcelain"); status != "M a.txt" && status != " M a.txt" || git("diff", "--cached", "--name-only") != "" {
		t.Fatalf("a refused amend must not stage anything, status %q", status)
	}

	published := reply.Head
	third := studioGitCommit(t, dir, 2, "third", "-a")
	if err := os.WriteFile(filepath.Join(dir, ".git", "MERGE_HEAD"), []byte(third+"\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	studioGitCode(t, h.handleGitUndoCommit, "undo-commit", undo(third), 409, "git_operation_running")
	studioGitCode(t, h.handleGitCommit, "commit", amend(third, "x"), 409, "git_operation_running")
	if err := os.Remove(filepath.Join(dir, ".git", "MERGE_HEAD")); err != nil {
		t.Fatal(err)
	}
	git("switch", "-q", "--detach")
	studioGitCode(t, h.handleGitUndoCommit, "undo-commit", undo(third), 409, "git_detached_head")
	git("switch", "-q", "-c", "side", published)
	studioGitCommit(t, dir, 3, "side", "--allow-empty")
	git("merge", "-q", "--no-ff", "-m", "merge", "main")
	studioGitCode(t, h.handleGitUndoCommit, "undo-commit", undo(git("rev-parse", "HEAD")), 409, "git_merge_commit")

	// The first commit of a repository leaves an empty branch and staged files.
	git("switch", "-q", "--orphan", "fresh")
	studioGitWrite(t, dir, "only.txt", "only\n")
	git("add", "-A")
	root := studioGitCommit(t, dir, 4, "root")
	studioGitCall(t, h.handleGitUndoCommit, "undo-commit", undo(root), 200, &reply)
	if reply.Head != "" || reply.Message != "root" || git("status", "--porcelain") != "A  only.txt" || git("symbolic-ref", "HEAD") != "refs/heads/fresh" {
		t.Fatalf("undo of the first commit %+v, status %q", reply, git("status", "--porcelain"))
	}
	studioGitCode(t, h.handleGitCommit, "commit", amend(root, "x"), 409, "git_head_changed")

	studioGitWrite(t, dir, "sub/x.txt", "x\n")
	h.docker = studioGitFixture{dir: filepath.Join(dir, "sub")}
	studioGitCode(t, h.handleGitUndoCommit, "undo-commit", undo(root), 409, "git_workspace_subfolder")
}

func TestCodeStudioGitCommitFailuresAreCoded(t *testing.T) {
	for output, code := range map[string]string{
		"On branch main\nnothing to commit, working tree clean\n":              "git_nothing_to_commit",
		"error: Committing is not possible because you have unmerged files.":   "git_conflicts_unresolved",
		"error: gpg failed to sign the data\nfatal: failed to write":           "git_sign_failed",
		"fatal: Unable to create '/workspace/.git/index.lock': File exists.\n": "git_locked",
		"Please tell me who you are.":                                          "git_identity_required",
		"lint: see https://bot:s3cret@ci.example/run\n":                        "git_commit_failed",
	} {
		err := codeStudioGitCommitFailure(codeStudioExecResult{ExitCode: 1, Output: output})
		coded, ok := err.(*codeStudioRemoteError)
		if !ok || coded.Code != code || strings.Contains(coded.Message, "s3cret") {
			t.Fatalf("%q = %+v, want %s", output, err, code)
		}
	}
}
