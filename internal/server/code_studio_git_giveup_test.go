package server

import (
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

// studioGitStopped begins an operation that stops at a conflict in a.txt. It has brought b.txt
// and new.txt with it and has taken gone.txt away. c.txt has nothing to do with it.
func studioGitStopped(g *studioGitBench, kind string) {
	g.t.Helper()
	brings := map[string]string{"a.txt": "one\ntheirs\nthree\n", "b.txt": "theirs\n", "new.txt": "new\n"}
	bring := func() {
		g.git("rm", "-q", "gone.txt")
		g.commit("theirs", brings)
	}
	g.commit("files", map[string]string{"b.txt": "b\n", "c.txt": "c\n", "gone.txt": "gone\n"})
	ref := "side"
	switch kind {
	case "revert":
		bring()
		g.git("revert", "--no-edit", "HEAD")
		g.git("tag", "side")
	case "rebase":
		g.git("switch", "-q", "-c", "topic")
		bring()
		g.git("switch", "-q", "main")
		ref = "main"
	default:
		g.git("switch", "-q", "-c", "side")
		bring()
		g.git("switch", "-q", "main")
	}
	g.commit("mine", map[string]string{"a.txt": "one\nmain\nthree\n"})
	if kind == "rebase" {
		g.git("switch", "-q", "topic")
	} else {
		g.put(map[string]string{"c.txt": "changed before\n"})
	}
	g.start(codeStudioGitConflicted, kind, ref)
}

var studioGitEnds = [][2]string{{"merge", "abort"}, {"cherry-pick", "abort"}, {"cherry-pick", "skip"}, {"revert", "abort"}, {"revert", "skip"}, {"rebase", "abort"}, {"rebase", "skip"}}

// Whatever the user has changed since the operation has begun: it can be given up, and the
// contents are in the local history.
func TestCodeStudioGitGiveUpAfterChanges(t *testing.T) {
	for _, end := range studioGitEnds {
		kind, action := end[0], end[1]
		t.Run(kind+" "+action, func(t *testing.T) {
			onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
				g := newStudioGitBench(b)
				studioGitStopped(g, kind)
				g.put(map[string]string{".git/info/exclude": "/gone.txt\n"})
				mine := map[string]string{"b.txt": "theirs and me", "new.txt": "new and me", "gone.txt": "mine again"}
				want := map[string]string{"a.txt": "one\nmain\nthree\n", "b.txt": "b\n", "gone.txt": "gone\n", "c.txt": "changed before\n"}
				status := "M c.txt"
				if kind == "rebase" {
					mine["c.txt"], want["c.txt"], status = "c and me", "c\n", ""
					if action == "abort" {
						want["a.txt"], want["b.txt"], want["new.txt"], want["gone.txt"] = "one\ntheirs\nthree\n", "theirs\n", "new\n", ""
					}
				}
				g.put(mine)
				answer := g.run(http.StatusOK, kind, action, nil)
				if answer.Result != codeStudioGitDone || answer.Operation != "" || answer.NotKept.Count != 0 {
					t.Errorf("%+v", answer)
				}
				for _, name := range []string{"a.txt", "b.txt", "c.txt", "new.txt", "gone.txt"} {
					if content, _ := os.ReadFile(filepath.Join(g.root, name)); string(content) != want[name] {
						if name == "gone.txt" && kind == "rebase" && action == "abort" && string(content) == "mine again" {
							continue // nothing takes it away: Git does not have it there
						}
						t.Errorf("%s is %q, want %q", name, content, want[name])
					}
				}
				if got := g.git("status", "--porcelain"); got != status {
					t.Errorf("status %q, want %q", got, status)
				}
				for name, content := range mine {
					if now, _ := os.ReadFile(filepath.Join(g.root, name)); string(now) == content {
						continue
					}
					i := slices.IndexFunc(answer.Kept, func(kept codeStudioKeptFile) bool { return kept.Path == "/workspace/"+name })
					if i < 0 {
						t.Errorf("%s is lost: %+v", name, answer.Kept)
						continue
					}
					g.readBack(answer.Kept[i].ID, content)
				}
			})
		})
	}
}

// The history takes no binary files. Then the answer names them, nothing has happened, and both
// ways that it speaks of lead on.
func TestCodeStudioGitGiveUpWithoutHistory(t *testing.T) {
	for _, end := range studioGitEnds {
		kind, action := end[0], end[1]
		t.Run(kind+" "+action, func(t *testing.T) {
			onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
				g := newStudioGitBench(b)
				studioGitStopped(g, kind)
				g.put(map[string]string{"b.txt": "\x00mine", "new.txt": "\x00mine"})
				before, status := g.files(), g.git("status", "--porcelain")
				answer := g.refuse(http.StatusConflict, "git_would_overwrite", kind, action, nil)
				if !slices.Equal(answer.Files.Paths, []string{"b.txt", "new.txt"}) || answer.Files.Count != 2 {
					t.Errorf("files: %+v", answer.Files)
				}
				sameSnapshot(t, "refused", g.files(), before)
				if got := g.git("status", "--porcelain"); got != status || g.state("").Operation != kind {
					t.Errorf("status %q, before %q; %+v", got, status, g.state(""))
				}
				if code, _, text := g.send1("git/discard", map[string]any{"paths": []string{"b.txt"}}); code != http.StatusOK {
					t.Fatalf("discard: %d %s", code, text)
				}
				studioMust(t, os.Rename(filepath.Join(g.root, "new.txt"), filepath.Join(t.TempDir(), "away")))
				if answer := g.run(http.StatusOK, kind, action, nil); answer.Result != codeStudioGitDone || g.state("").Operation != "" {
					t.Errorf("%+v", answer)
				}
			})
		})
	}
}

// Commits that still wait write files too, and the user can have made one since the operation
// has stopped.
func TestCodeStudioGitOperationLooksAhead(t *testing.T) {
	for _, kind := range []string{"rebase", "cherry-pick", "revert"} {
		t.Run(kind, func(t *testing.T) {
			onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
				g := newStudioGitBench(b)
				if kind == "revert" {
					g.commit("own", map[string]string{"own.log": "theirs\n"})
				}
				g.git("switch", "-q", "-c", "topic")
				if kind == "revert" {
					g.git("rm", "-q", "own.log")
					g.git("commit", "-q", "-m", "one")
					g.commit("two", map[string]string{"a.txt": "one\ntheirs\nthree\n"})
				} else {
					g.commit("one", map[string]string{"a.txt": "one\ntheirs\nthree\n"})
					g.commit("two", map[string]string{"own.log": "theirs\n"})
				}
				if kind == "revert" {
					g.commit("mine", map[string]string{"a.txt": "one\nmine\nthree\n"})
					studioGitFails(t, g.root, "revert", "--no-edit", "topic~1", "topic~2")
				} else {
					g.git("switch", "-q", "main")
					g.commit("mine", map[string]string{"a.txt": "one\nmine\nthree\n"})
				}
				switch kind {
				case "rebase":
					g.git("switch", "-q", "topic")
					g.start(codeStudioGitConflicted, kind, "main")
				case "cherry-pick":
					studioGitFails(t, g.root, "cherry-pick", "main..topic")
				}
				g.put(map[string]string{"a.txt": "one\nboth\nthree\n", "own.log": "MINE\n"})
				g.git("add", "a.txt")
				before := g.files()
				for _, action := range []string{"continue", "skip"} {
					if answer := g.refuse(http.StatusConflict, "git_would_overwrite", kind, action, nil); !slices.Equal(answer.Files.Paths, []string{"own.log"}) {
						t.Errorf("%s: %+v", action, answer)
					}
					sameSnapshot(t, action, g.files(), before)
				}
				studioMust(t, os.Remove(filepath.Join(g.root, "own.log")))
				if answer := g.run(http.StatusOK, kind, "continue", nil); answer.Result != codeStudioGitDone || g.read("/workspace/own.log") != "theirs\n" || g.read("/workspace/a.txt") != "one\nboth\nthree\n" {
					t.Errorf("%+v", answer)
				}
				g.idle()
			})
		})
	}
}

// A rebase of commits that are there already does nothing, so nothing is in its way.
func TestCodeStudioGitRebaseOfNothing(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		g := newStudioGitBench(b)
		g.git("branch", "before")
		g.commit("brings it", map[string]string{"own.log": "old\n"})
		g.git("rm", "-q", "own.log")
		g.git("commit", "-q", "-m", "takes it away")
		g.put(map[string]string{"own.log": "MINE\n"})
		g.start(codeStudioGitNothing, "rebase", "before")
		if g.read("/workspace/own.log") != "MINE\n" {
			t.Error("own.log is replaced")
		}
	})
}

// In a shallow clone the oldest commit looks like the first one of all.
func TestCodeStudioGitOperationNeedsTheHistory(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		g := newStudioGitBench(b)
		source := t.TempDir()
		git := studioGitStart(t, source)
		commit := func(name, content string) {
			studioGitWrite(t, source, name, content)
			git("add", "-A")
			git("commit", "-q", "-m", name)
		}
		commit("a.txt", "one\n")
		git("switch", "-q", "-c", "topic")
		commit("t.txt", "topic\n")
		git("switch", "-q", "main")
		commit("m.txt", "main\n")
		g.git("-c", "protocol.file.allow=always", "clone", "-q", "--depth", "1", "--no-single-branch", "file://"+source, "part")
		part := func(args ...string) string { return studioGitRun(t, filepath.Join(g.root, "part"), args...) }
		part("config", "user.name", "x")
		part("config", "user.email", "x@example.invalid")
		part("switch", "-q", "topic")
		start := func(kind string) (int, studioGitOperation, string) {
			return g.send1("git/operation?repo=part", map[string]any{"kind": kind, "action": "start", "head": part("rev-parse", "HEAD"), "ref": "origin/main"})
		}
		head := part("rev-parse", "HEAD")
		for _, kind := range []string{"merge", "rebase", "cherry-pick", "revert"} {
			code, answer, text := start(kind)
			if code != http.StatusConflict || answer.Code != "git_history_incomplete" || !strings.Contains(answer.Error, "unshallow") {
				t.Errorf("%s: %d %s", kind, code, text)
			}
			if part("rev-parse", "HEAD") != head || part("status", "--porcelain") != "" {
				t.Errorf("%s has changed something", kind)
			}
		}
		part("-c", "protocol.file.allow=always", "fetch", "-q", "--unshallow")
		if code, answer, text := start("rebase"); code != http.StatusOK || answer.Result != codeStudioGitDone || part("rev-list", "--count", "HEAD") != "3" {
			t.Errorf("with the whole history: %d %s", code, text)
		}
		// Without a cut there is nothing to download.
		g.git("switch", "-q", "--orphan", "other")
		g.commit("another beginning", map[string]string{"o.txt": "other\n"})
		for _, kind := range []string{"merge", "rebase"} {
			g.refuse(http.StatusConflict, "git_unrelated_histories", kind, "start", map[string]any{"ref": "main"})
		}
	})
}

func TestCodeStudioGitNeverCommitsMarkers(t *testing.T) {
	for _, kind := range []string{"merge", "cherry-pick", "revert", "rebase"} {
		t.Run(kind, func(t *testing.T) {
			onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
				g := newStudioGitBench(b)
				g.routes()
				studioGitStopped(g, kind)
				head := g.git("rev-parse", "HEAD")
				named := func(what string, code int, answer studioGitOperation, text string) {
					t.Helper()
					if code != http.StatusConflict || answer.Code != "git_conflict_markers" || !slices.Equal(answer.Files.Paths, []string{"a.txt"}) {
						t.Errorf("%s: %d %s", what, code, text)
					}
					if g.git("rev-parse", "HEAD") != head || g.state("").Operation != kind {
						t.Fatalf("%s has committed: %s", what, g.git("show", "HEAD:a.txt"))
					}
				}
				message := map[string]any{"message": "all of it", "add_all": true}
				code, answer, text := g.send1("git/commit", message)
				named("commit of all files", code, answer, text)
				if state := g.state(""); state.Conflicts.Count != 1 {
					t.Errorf("the conflict is forgotten: %+v", state)
				}
				if code, _, text := g.send1("git/stage", map[string]any{"paths": []string{"a.txt"}}); code != http.StatusOK {
					t.Fatalf("stage: %d %s", code, text)
				}
				code, answer, text = g.send1("git/commit", map[string]any{"message": "staged", "staged_only": true})
				named("commit", code, answer, text)
				next := map[string]any{"kind": kind, "action": "continue", "head": head}
				code, answer, text = g.send1("git/operation", next)
				named("continue", code, answer, text)

				// Only what is staged counts.
				g.put(map[string]string{"a.txt": "solved\n"})
				if kind != "rebase" { // it wants all changes to be staged
					code, answer, text = g.send1("git/operation", next)
					named("continue after a change on the disk", code, answer, text)
				}
				g.put(map[string]string{"a.txt": "<<<<<<< on purpose\n"})
				g.git("add", "a.txt")
				next["as_is"] = true
				if code, answer, text := g.send1("git/operation", next); code != http.StatusOK || answer.Result != codeStudioGitDone || g.git("show", "HEAD:a.txt") != "<<<<<<< on purpose" {
					t.Errorf("as it is: %d %s", code, text)
				}

				// A commit without an operation is not looked at.
				g.put(map[string]string{"a.txt": "<<<<<<< a manual\n"})
				if code, _, text := g.send1("git/commit", message); code != http.StatusOK {
					t.Errorf("another commit: %d %s", code, text)
				}
			})
		})
	}
	g := newStudioGitBench(newCodeStudioKeepBench(t, false))
	g.refuse(http.StatusBadRequest, "invalid_request", "merge", "abort", map[string]any{"as_is": true})
}
