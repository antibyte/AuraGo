package server

import (
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// The user has told Git to take config.json for unchanged and has his own settings in it. No
// status shows that, so whatever a command does: they stay, and so does the mark.
func TestCodeStudioGitSparesHiddenChanges(t *testing.T) {
	operation := func(want int, kind, action, ref string) func(g *studioGitBench) {
		return func(g *studioGitBench) {
			more := map[string]any{}
			if ref != "" {
				more["ref"] = ref
			}
			g.run(want, kind, action, more)
		}
	}
	for _, test := range []struct {
		name    string
		files   map[string]string // changed by the user as well
		staged  bool
		from    string
		request []func(g *studioGitBench)
	}{
		{name: "saved stash", files: map[string]string{"c.txt": "mine\n"}, request: []func(g *studioGitBench){func(g *studioGitBench) {
			if code, _, text := g.send1("git/stash", map[string]any{"action": "save"}); code != http.StatusOK || g.read("/workspace/c.txt") != "c\n" {
				g.t.Errorf("save: %d %s", code, text)
			}
		}}},
		{name: "refused merge", files: map[string]string{"a.txt": "mine\n"}, request: []func(g *studioGitBench){operation(http.StatusConflict, "merge", "start", "side")}},
		{name: "refused merge with a staged file", files: map[string]string{"c.txt": "mine\n"}, staged: true,
			request: []func(g *studioGitBench){operation(http.StatusConflict, "merge", "start", "side")}},
		{name: "merge of the same file", request: []func(g *studioGitBench){operation(http.StatusConflict, "merge", "start", "settings")}},
		{name: "merge", request: []func(g *studioGitBench){operation(http.StatusOK, "merge", "start", "clean")}},
		{name: "abort of a merge", request: []func(g *studioGitBench){operation(http.StatusOK, "merge", "start", "side"), operation(http.StatusOK, "merge", "abort", "")}},
		{name: "abort of a rebase", from: "side", request: []func(g *studioGitBench){operation(http.StatusOK, "rebase", "start", "main"), operation(http.StatusOK, "rebase", "abort", "")}},
		{name: "skip of a rebase", from: "side", request: []func(g *studioGitBench){operation(http.StatusOK, "rebase", "start", "main"), operation(http.StatusOK, "rebase", "skip", "")}},
	} {
		for _, sparse := range []bool{false, true} {
			t.Run(test.name+map[bool]string{true: " in a sparse checkout"}[sparse], func(t *testing.T) {
				onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
					g := newStudioGitBench(b)
					base := g.commit("files", map[string]string{"config.json": "shared\n", "other.json": "shared\n", "c.txt": "c\n", "far/away.txt": "far\n"})
					g.branch("side", base, map[string]string{"a.txt": "one\ntheirs\nthree\n"})
					g.branch("clean", base, map[string]string{"clean.txt": "clean\n", "other.json": "newer\n"})
					g.branch("settings", base, map[string]string{"config.json": "theirs\n"})
					g.commit("on main", map[string]string{"a.txt": "one\nmain\nthree\n"})
					if test.from != "" {
						g.git("switch", "-q", test.from)
					}
					if sparse {
						g.put(map[string]string{".git/info/sparse-checkout": "/*\n!/far/\n"})
						g.git("config", "core.sparseCheckout", "true")
						g.git("read-tree", "-m", "-u", "HEAD")
					}
					g.git("update-index", "--assume-unchanged", "config.json", "other.json")
					g.put(test.files)
					g.put(map[string]string{"config.json": "MINE\n"})
					if test.staged {
						g.git("add", "-A")
					}
					for _, request := range test.request {
						request(g)
						if text := g.read("/workspace/config.json"); text != "MINE\n" {
							t.Fatalf("config.json is %q", text)
						}
						if marks := g.git("-c", "core.sparseCheckout=false", "ls-files", "-v", "config.json"); marks != "h config.json" {
							t.Errorf("marks: %q", marks)
						}
					}
					if test.name == "merge" {
						// Only the file with changes is protected: the other one gets its new content.
						if text := g.read("/workspace/other.json"); text != "newer\n" || g.read("/workspace/clean.txt") != "clean\n" {
							t.Errorf("other.json is %q", text)
						}
					}
					if _, err := os.Stat(filepath.Join(g.root, "far/away.txt")); (err != nil) != sparse {
						t.Errorf("far/away.txt: %v", err)
					}
					if left, _ := filepath.Glob(filepath.Join(os.TempDir(), "tmp.*")); len(left) > 0 {
						t.Errorf("left behind: %s", strings.Join(left, " "))
					}
				})
			})
		}
	}
}

// A hidden file that is gone, with a folder in its place: no status names it, and a reset would
// make room for it.
func TestCodeStudioGitKeepsWhatStandsForAHiddenFile(t *testing.T) {
	for _, step := range []string{"abort", "skip", "discard", "stash"} {
		for _, name := range []string{"place/mine.txt", "place/mine.log"} { // Git ignores the second one
			t.Run(step+" "+name, func(t *testing.T) {
				onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
					g := newStudioGitBench(b)
					g.routes()
					base := g.commit("files", map[string]string{"place": "a file\n", "c.txt": "c\n"})
					g.branch("side", base, map[string]string{"a.txt": "one\ntheirs\nthree\n"})
					if step == "abort" || step == "skip" {
						g.commit("on main", map[string]string{"a.txt": "one\nmain\nthree\n"})
						g.start("conflicts", "rebase", "side")
					}
					g.git("update-index", "--assume-unchanged", "place")
					studioMust(t, os.Remove(filepath.Join(g.root, "place")))
					g.put(map[string]string{name: "MINE\n"})
					code, text := 0, ""
					switch step {
					case "discard":
						code, _, text = g.send1("git/discard", map[string]any{"paths": []string{"place"}})
						if code != http.StatusConflict || !strings.Contains(text, "git_would_overwrite") {
							t.Errorf("%d %s", code, text)
						}
					case "stash":
						g.put(map[string]string{"c.txt": "changed\n"})
						code, _, text = g.send1("git/stash", map[string]any{"action": "save"})
					default:
						g.run(http.StatusOK, "rebase", step, nil)
					}
					if g.read("/workspace/"+name) != "MINE\n" {
						t.Errorf("%s has replaced the file: %d %s", step, code, text)
					}
				})
			})
		}
	}
}
