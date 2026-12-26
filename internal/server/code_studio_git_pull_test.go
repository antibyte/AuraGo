package server

import (
	"fmt"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// Another fetch at the same time, for example in the terminal, writes FETCH_HEAD too.
func TestCodeStudioGitPullTakesItsOwnCommit(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		g := newStudioGitBench(b)
		origin := t.TempDir()
		studioGitRun(t, origin, "init", "-q", "--bare", "-b", "main")
		g.git("remote", "add", "origin", origin)
		g.git("push", "-q", "-u", "origin", "main")
		base := g.git("rev-parse", "HEAD")
		theirs := g.branch("theirs", base, map[string]string{"theirs.log": "theirs\n"})
		other := g.branch("other", base, map[string]string{"other.txt": "other\n"})
		g.git("push", "-q", "origin", "theirs:main", "other:other")

		bin := t.TempDir()
		real, err := exec.LookPath("git")
		if err != nil {
			t.Fatal(err)
		}
		reached, goOn := filepath.Join(bin, "reached"), filepath.Join(bin, "go")
		shim := func(after string) {
			t.Helper()
			script := "#!/bin/sh\ncase \" $* \" in *' fetch '*) '" + real + "' \"$@\"; code=$?; " + after + "; exit $code ;; esac\nexec '" + real + "' \"$@\"\n"
			if err := os.WriteFile(filepath.Join(bin, "git"), []byte(script), 0o755); err != nil {
				t.Fatal(err)
			}
		}
		t.Setenv("PATH", bin+string(os.PathListSeparator)+os.Getenv("PATH"))
		body := func(head string) codeStudioGitSyncRequest {
			return codeStudioGitSyncRequest{Action: "pull", Remote: "origin", Branch: "main", Upstream: "origin/main", Head: head}
		}
		ours := func(when string, want ...string) {
			t.Helper()
			if refs := g.git("for-each-ref", "--format=%(refname)", "refs/aurago"); refs != strings.Join(want, "\n") {
				t.Errorf("%s: %q is left", when, refs)
			}
		}

		shim("sleep 300 & echo $$ >'" + reached + "'; while [ ! -e '" + goOn + "' ]; do sleep 0.1; done; kill $!")
		g.leave("git/sync", fmt.Sprintf(`{"action":"pull","remote":"origin","branch":"main","upstream":"origin/main","head":"%s"}`, base), reached, goOn)
		for deadline := time.Now().Add(time.Minute); g.git("for-each-ref", "refs/aurago") != "" && time.Now().Before(deadline); {
			time.Sleep(50 * time.Millisecond)
		}
		ours("the page has gone")
		if g.git("rev-parse", "HEAD") != base {
			t.Error("a pull without its page goes on")
		}

		now := time.Now()
		young := fmt.Sprintf("refs/aurago/pull/%d-young", now.Add(-time.Minute).Unix())
		g.git("update-ref", fmt.Sprintf("refs/aurago/pull/%d-old", now.Add(-2*time.Hour).Unix()), other)
		g.git("update-ref", young, other)
		shim("'" + real + "' -C '" + g.root + "' fetch -q origin other")
		g.put(map[string]string{"theirs.log": "mine"})
		var answer struct{ Status, Code string }
		g.ask(http.StatusConflict, g.one, http.MethodPost, "git/sync", body(base), &answer)
		if answer.Code != "git_would_overwrite" || g.git("rev-parse", "HEAD") != base {
			t.Errorf("a file is in the way: %+v", answer)
		}
		ours("refused", young)
		if err := os.Remove(filepath.Join(g.root, "theirs.log")); err != nil {
			t.Fatal(err)
		}
		g.ask(http.StatusOK, g.one, http.MethodPost, "git/sync", body(base), &answer)
		if head := g.git("rev-parse", "HEAD"); head != theirs || g.git("rev-parse", "origin/main") != theirs || g.git("status", "--porcelain") != "" {
			t.Errorf("HEAD is %s, theirs %s, that of the other fetch %s", head, theirs, other)
		}
		ours("pulled", young)

		g.git("remote", "set-url", "origin", filepath.Join(bin, "nothing.git"))
		g.ask(http.StatusBadGateway, g.one, http.MethodPost, "git/sync", body(theirs), &answer)
		if answer.Code == "" || answer.Code == "git_failed" {
			t.Errorf("without a remote: %+v", answer)
		}
		ours("failed", young)
	})
}
