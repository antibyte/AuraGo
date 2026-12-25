package server

import (
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

func TestCodeStudioGitCheckout(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		g := newStudioGitBench(b)
		first := g.git("rev-parse", "HEAD")
		second := g.commit("second", map[string]string{"a.txt": "second\n", "own.log": "theirs"})
		checkout := func(want int, hash string) (answer struct {
			codeStudioGitCheckout
			Code, Error string
		}) {
			t.Helper()
			g.ask(want, g.one, http.MethodPost, "git/checkout", map[string]any{"hash": hash}, &answer)
			return answer
		}
		if answer := checkout(http.StatusOK, first[:10]); answer.codeStudioGitCheckout != (codeStudioGitCheckout{"ok", first, second, "main"}) {
			t.Errorf("checkout: %+v", answer)
		}
		if g.git("rev-parse", "--abbrev-ref", "HEAD") != "HEAD" || g.git("rev-parse", "HEAD") != first || g.git("rev-parse", "main") != second {
			t.Error("a branch has moved, or is still checked out")
		}
		g.put(map[string]string{"own.log": "mine"})
		if answer := checkout(http.StatusConflict, second); answer.Code != "git_would_overwrite" || g.read("/workspace/own.log") != "mine" {
			t.Errorf("an ignored file is in the way: %+v", answer)
		}
		if err := os.Remove(filepath.Join(g.root, "own.log")); err != nil {
			t.Fatal(err)
		}
		g.put(map[string]string{"a.txt": "mine\n"})
		if answer := checkout(http.StatusConflict, second); answer.Code != "git_would_overwrite" || g.read("/workspace/a.txt") != "mine\n" {
			t.Errorf("a change is in the way: %+v", answer)
		}
		g.git("checkout", "--", "a.txt")
		if answer := checkout(http.StatusOK, second); answer.codeStudioGitCheckout != (codeStudioGitCheckout{"ok", second, first, ""}) {
			t.Errorf("from a commit to a commit: %+v", answer)
		}
		for _, hash := range []string{"", "-f", "main", "HEAD", "--detach", "$(id)", first + "\n", "abc"} {
			if answer := checkout(http.StatusBadRequest, hash); answer.Code != "git_invalid_ref" {
				t.Errorf("%q: %+v", hash, answer)
			}
		}
		if answer := checkout(http.StatusNotFound, strings.Repeat("0", 40)); answer.Code != "git_ref_not_found" {
			t.Errorf("unknown: %+v", answer)
		}
		g.git("switch", "-q", "-c", "clash", first)
		g.commit("clash", map[string]string{"a.txt": "clash\n"})
		studioGitFails(t, g.root, "merge", "main")
		if answer := checkout(http.StatusConflict, first); answer.Code != "git_operation_running" {
			t.Errorf("during a merge: %+v", answer)
		}
	})
}

func TestCodeStudioGitStashByHash(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		g := newStudioGitBench(b)
		for _, name := range []string{"first", "second", "third"} {
			g.put(map[string]string{"a.txt": name + "\n"})
			g.git("stash", "push", "-q", "-m", name)
		}
		list := func() []string { return strings.Split(g.git("stash", "list", "--format=%H %s"), "\n") }
		stash := func(want int, action, hash string) (answer struct{ Code, Hash string }) {
			t.Helper()
			g.ask(want, g.one, http.MethodPost, "git/stash", map[string]any{"action": action, "hash": hash}, &answer)
			return answer
		}
		before := list()
		hash, _, _ := strings.Cut(before[1], " ")
		if answer := stash(http.StatusOK, "drop", hash); answer.Hash != hash || !reflect.DeepEqual(list(), []string{before[0], before[2]}) {
			t.Errorf("drop: %+v, left %q", answer, list())
		}
		if answer := stash(http.StatusConflict, "drop", hash); answer.Code != "git_target_changed" || len(list()) != 2 {
			t.Errorf("dropped twice: %+v", answer)
		}
		for range 2 {
			stash(http.StatusOK, "restore", hash)
			if !reflect.DeepEqual(list(), []string{before[1], before[0], before[2]}) {
				t.Errorf("restored: %q", list())
			}
		}
		if answer := stash(http.StatusBadRequest, "restore", g.git("rev-parse", "HEAD")); answer.Code != "invalid_request" {
			t.Errorf("a commit is no stash: %+v", answer)
		}
		if answer := stash(http.StatusNotFound, "restore", strings.Repeat("0", 40)); answer.Code != "git_ref_not_found" {
			t.Errorf("unknown: %+v", answer)
		}
		for _, bad := range []string{"", hash[:12], "stash@{0}", "-q"} {
			if answer := stash(http.StatusBadRequest, "drop", bad); answer.Code != "invalid_request" {
				t.Errorf("%q: %+v", bad, answer)
			}
		}

		// Somebody saves a stash after the look at the list and before the drop.
		real, err := exec.LookPath("git")
		if err != nil {
			t.Fatal(err)
		}
		bin := t.TempDir()
		script := "#!/bin/sh\ncase \" $* \" in *' stash drop '*)\n  if mkdir '" + bin + "/once' 2>/dev/null; then echo late >a.txt; '" + real + "' stash push -q -m late; fi;;\nesac\nexec '" + real + "' \"$@\"\n"
		if err := os.WriteFile(filepath.Join(bin, "git"), []byte(script), 0o755); err != nil {
			t.Fatal(err)
		}
		t.Setenv("PATH", bin+string(os.PathListSeparator)+os.Getenv("PATH"))
		t.Chdir(g.root)
		if answer := stash(http.StatusConflict, "drop", hash); answer.Code != "git_target_changed" {
			t.Errorf("another stash has the number: %+v", answer)
		}
		if after := list(); len(after) != 4 || !strings.HasSuffix(after[0], ": late") && !strings.HasSuffix(after[1], ": late") {
			t.Errorf("a stash is lost: %q", after)
		}
		stash(http.StatusOK, "drop", hash)
		if after := strings.Join(list(), "\n"); strings.Contains(after, hash) || len(list()) != 3 {
			t.Errorf("the second try: %q", after)
		}
	})
}

func TestCodeStudioGitFetchUnshallow(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		g := newStudioGitBench(b)
		for _, name := range []string{"two", "three"} {
			g.commit(name, map[string]string{"a.txt": name + "\n"})
		}
		away := filepath.Join(filepath.Dir(filepath.Dir(b.root)), "away.git")
		g.git("clone", "-q", "--bare", g.root, away)
		studioGitRun(t, b.root, "clone", "-q", "--depth", "1", "file://"+away, "app")
		type answer struct {
			Code, Error, Remote string
			Shallow             bool
		}
		fetch := func(want int, repo string, body map[string]any) (got answer) {
			t.Helper()
			g.ask(want, g.one, http.MethodPost, "git/fetch?repo="+repo, body, &got)
			return got
		}
		graph := func(repo string) (got codeStudioGitGraph) {
			t.Helper()
			g.ask(http.StatusOK, g.one, http.MethodGet, "git/graph?repo="+repo, nil, &got)
			return got
		}
		if got := graph("app"); !got.Shallow || len(got.Commits) != 1 {
			t.Errorf("shallow clone: %+v", got)
		}
		if got := fetch(http.StatusOK, "app", map[string]any{}); got != (answer{Remote: "origin", Shallow: true}) {
			t.Errorf("a plain fetch: %+v", got)
		}
		for range 2 { // the second time nothing is missing
			if got := fetch(http.StatusOK, "app", map[string]any{"unshallow": true}); got != (answer{Remote: "origin"}) {
				t.Errorf("unshallow: %+v", got)
			}
		}
		if got := graph("app"); got.Shallow || len(got.Commits) != 3 {
			t.Errorf("complete: %+v", got)
		}
		for _, name := range []string{"none", "--upload-pack=x", "$(id)", "file://" + away} {
			if got := fetch(http.StatusNotFound, "app", map[string]any{"remote": name}); got.Code != "git_remote_not_found" {
				t.Errorf("%q: %+v", name, got)
			}
		}
		if got := fetch(http.StatusConflict, "", map[string]any{"unshallow": true}); got.Code != "git_remote_missing" {
			t.Errorf("no remote: %+v", got)
		}
		studioGitRun(t, filepath.Join(b.root, "app"), "remote", "set-url", "origin", "file://"+away+"-gone")
		rec := g.send(g.one, http.MethodPost, "git/fetch?repo=app", map[string]any{})
		if rec.Code < 400 || !strings.Contains(rec.Body.String(), `"git_sync_failed"`) || strings.Contains(rec.Body.String(), "away") {
			t.Errorf("a remote that is gone: %d %s", rec.Code, rec.Body)
		}
	})
}
