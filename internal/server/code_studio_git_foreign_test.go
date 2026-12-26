package server

import (
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

// Tests for projects whose settings, folders and notes of Git somebody has prepared.

// studioGitTrapSub makes a repository with a changed file and a filter for it.
func studioGitTrapSub(t *testing.T, dir, program string) func(...string) string {
	t.Helper()
	git := studioGitStart(t, dir)
	studioGitWrite(t, dir, "s.txt", "one\n")
	git("add", "s.txt")
	git("commit", "-q", "-m", "one")
	return func(args ...string) string {
		if len(args) > 0 {
			return git(args...)
		}
		git("config", "filter.x.clean", program)
		studioGitWrite(t, dir, ".git/info/attributes", "*.txt filter=x\n")
		studioGitWrite(t, dir, "s.txt", "two\n")
		return ""
	}
}

func studioGitModules(t *testing.T, dir, path string) {
	t.Helper()
	studioGitWrite(t, dir, ".gitmodules", "[submodule \"lib\"]\n\tpath = "+path+"\n\turl = ./lib\n")
}

// studioGitAdd adds a path to the repository at dir whose files are at tree.
func studioGitAdd(t *testing.T, dir, tree, path string) {
	t.Helper()
	cmd := exec.Command("git", "--git-dir="+filepath.Join(dir, ".git"), "--work-tree="+tree, "add", path)
	cmd.Dir = tree
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("%v %s", err, out)
	}
}

// Repositories whose files or settings are not where they seem to be.
var studioGitForeignTraps = []studioGitTrap{
	{name: "files in a folder below", plain: [][]string{{"status"}}, arm: func(t *testing.T, dir, program string, git func(...string) string) {
		sub := studioGitTrapSub(t, filepath.Join(dir, "tree", "lib"), program)
		git("config", "core.worktree", "../tree")
		studioGitAdd(t, dir, filepath.Join(dir, "tree"), "lib")
		studioGitModules(t, dir, "lib")
		sub()
	}},
	{name: "files in the folder above", plain: [][]string{{"status"}}, arm: func(t *testing.T, dir, program string, git func(...string) string) {
		beside := filepath.Join(filepath.Dir(dir), "beside")
		t.Cleanup(func() { _ = os.RemoveAll(beside) })
		sub := studioGitTrapSub(t, beside, program)
		git("config", "core.worktree", "../..")
		studioGitAdd(t, dir, filepath.Dir(dir), "beside")
		studioGitModules(t, dir, "beside")
		sub()
	}},
	{name: "files of a submodule elsewhere", plain: [][]string{{"status"}}, arm: func(t *testing.T, dir, program string, git func(...string) string) {
		mid := filepath.Join(dir, "mid")
		middle := studioGitTrapSub(t, mid, program)
		sub := studioGitTrapSub(t, filepath.Join(mid, "tree", "deep"), program)
		studioGitWrite(t, mid, "tree/s.txt", "one\n")
		studioGitAdd(t, mid, filepath.Join(mid, "tree"), "deep")
		middle("commit", "-q", "-m", "deep")
		git("add", "mid")
		middle("config", "core.worktree", "../tree")
		studioGitModules(t, dir, "mid")
		sub()
	}},
	{name: "a submodule whose name has the first control character", plain: [][]string{{"status"}, {"diff"}}, arm: func(t *testing.T, dir, program string, git func(...string) string) {
		sub := studioGitTrapSub(t, filepath.Join(dir, "lib\x01x"), program)
		git("add", "lib\x01x")
		studioGitModules(t, dir, "lib")
		sub()
	}},
	{name: "an included file that depends on the folder", plain: [][]string{{"status"}}, arm: func(t *testing.T, dir, program string, git func(...string) string) {
		if _, err := os.Stat("/proc/self/cwd"); err != nil {
			t.Skip("no /proc")
		}
		git("config", "include.path", "/proc/self/cwd/shared.cfg")
		git("config", "core.worktree", "../tree")
		studioGitWrite(t, dir, "tree/a.txt", "changed\n")
		studioGitWrite(t, dir, "tree/shared.cfg", "[filter \"x\"]\n\tclean = "+program+"\n")
		studioGitWrite(t, dir, ".git/info/attributes", "*.txt filter=x\n")
	}},
	{name: "a folder of Git without its name", plain: [][]string{{"status"}}, arm: func(t *testing.T, dir, program string, git func(...string) string) {
		git("config", "filter.x.clean", program)
		studioGitWrite(t, dir, ".gitattributes", "*.txt filter=x\n")
		if err := os.Rename(filepath.Join(dir, ".git"), filepath.Join(dir, "notes")); err != nil {
			t.Fatal(err)
		}
		studioGitWrite(t, dir, ".git", "gitdir: notes\n")
	}},
	{name: "settings behind a link", plain: [][]string{{"status"}}, arm: func(t *testing.T, dir, program string, git func(...string) string) {
		git("config", "filter.x.clean", program)
		studioGitWrite(t, dir, ".gitattributes", "*.txt filter=x\n")
		if err := os.Rename(filepath.Join(dir, ".git", "config"), filepath.Join(dir, "settings")); err != nil {
			t.Fatal(err)
		}
		if err := os.Symlink("../settings", filepath.Join(dir, ".git", "config")); err != nil {
			t.Skip(err)
		}
	}},
	{name: "a line break in the name of the folder with the settings", plain: [][]string{{"status"}}, arm: func(t *testing.T, dir, program string, git func(...string) string) {
		git("config", "filter.x.clean", program)
		studioGitWrite(t, dir, ".gitattributes", "*.txt filter=x\n")
		studioGitWrite(t, dir, "meta\nlink/x", "")
		for _, name := range []string{"config", "objects", "refs"} {
			if err := os.Rename(filepath.Join(dir, ".git", name), filepath.Join(dir, "meta\nlink", name)); err != nil {
				t.Fatal(err)
			}
		}
		studioGitWrite(t, dir, ".git/commondir", "../meta\nlink\n")
		studioGitWrite(t, dir, ".git/inside/x", "")
		if err := os.Symlink(".git/inside", filepath.Join(dir, "link")); err != nil {
			t.Skip(err)
		}
	}},
}

// A project that is moved between the check and the command does not hand its name on: the command
// stays with the folder that was checked.
func TestCodeStudioGitStaysWithTheFolderItHasChecked(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		for _, name := range []string{"project", "other"} {
			dir := filepath.Join(b.root, name)
			git := studioGitStart(t, dir)
			studioGitWrite(t, dir, "a.txt", name+"\n")
			git("add", ".")
			git("commit", "-q", "-m", "one")
		}
		request := httptest.NewRequest(http.MethodGet, "/api/code-studio/git/status?repo=project", nil)
		request.Header.Set(codeStudioWorkspaceHeader, b.one)
		workspace, err := b.handlers.gitBackendFor(request)
		if err != nil {
			t.Fatal(err)
		}
		moved := []string{"sh", "-c", `mv ../project ../away && mv ../other ../project && exec "$@"`, "move"}
		result, err := workspace.Exec(t.Context(), slices.Concat(moved, codeStudioGitArgv(workspace, "show", "HEAD:a.txt")), "", nil, time.Minute)
		if err != nil || result.ExitCode != 0 || result.Output != "project\n" {
			t.Errorf("%v %+v", err, result)
		}
	})
}

func TestCodeStudioShowingAProjectWithForeignFoldersRunsNothing(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		b.mux = http.NewServeMux()
		for path, handler := range studioGitReads(b.handlers) {
			b.mux.HandleFunc("/api/code-studio/"+path, handler)
		}
		for _, trap := range studioGitForeignTraps {
			t.Run(trap.name, func(t *testing.T) { trap.spring(t, b) })
		}
	})
}

// The settings of a project of somebody else name a project of the user as its files.
func TestCodeStudioGitStaysInItsOwnFolder(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		g := &studioGitBench{codeStudioKeepBench: b}
		for path, handler := range map[string]http.HandlerFunc{"git/operation": b.handlers.handleGitOperation, "git/stash": b.handlers.handleGitStash, "git/branch": b.handlers.handleGitBranch,
			"git/status": b.handlers.handleGitStatus, "git/checkout": b.handlers.handleGitCheckout, "git/sync": b.handlers.handleGitSync, "git/fetch": b.handlers.handleGitFetch} {
			b.mux.HandleFunc("/api/code-studio/"+path, handler)
		}
		git := studioGitStart(t, filepath.Join(b.root, "theirs"))
		studioGitWrite(t, b.root, "theirs/main.go", "theirs\n")
		git("add", ".")
		git("commit", "-q", "-m", "one")
		git("branch", "other")
		mine := map[string]string{"mine/main.go": "MY WORK\n", "mine/notes.txt": "MY NOTES\n"}
		for name, content := range mine {
			studioGitWrite(t, b.root, name, content)
		}
		git("config", "core.worktree", "../../mine")
		head := git("rev-parse", "HEAD")
		for path, body := range map[string]map[string]any{
			"git/discard":   {"paths": []string{"main.go", "notes.txt"}},
			"git/stash":     {"action": "save"},
			"git/branch":    {"action": "switch", "name": "other"},
			"git/checkout":  {"hash": head},
			"git/operation": {"kind": "merge", "action": "start", "head": head, "ref": "other"},
			"git/status":    nil,
		} {
			method := http.MethodPost
			if body == nil {
				method = http.MethodGet
			}
			var answer struct{ Code string }
			g.ask(http.StatusConflict, g.one, method, path+"?repo=theirs", body, &answer)
			if answer.Code != "git_files_elsewhere" {
				t.Errorf("%s: %s", path, answer.Code)
			}
			for name, want := range mine {
				if text, _ := os.ReadFile(filepath.Join(b.root, name)); string(text) != want {
					t.Errorf("%s: %s is %q", path, name, text)
				}
			}
		}
	})
}

// A folder that is a part of a repository above the workspace, and a linked worktree, are nothing special.
func TestCodeStudioGitAcceptsOrdinaryFolders(t *testing.T) {
	b := newCodeStudioKeepBench(t, true)
	b.mux.HandleFunc("/api/code-studio/git/status", b.handlers.handleGitStatus)
	git := studioGitStart(t, filepath.Dir(b.root))
	studioGitWrite(t, b.root, "a.txt", "one\n")
	git("add", ".")
	git("commit", "-q", "-m", "one")
	studioGitWrite(t, b.root, "a.txt", "two\n")
	var status struct {
		IsRepo          bool `json:"is_repo"`
		Changes         []struct{ Path string }
		ProgramsBlocked bool `json:"programs_blocked"`
		Programs        []codeStudioGitProgram
	}
	b.ask(http.StatusOK, b.one, http.MethodGet, "git/status", nil, &status)
	if !status.IsRepo || status.ProgramsBlocked || len(status.Programs) > 0 || len(status.Changes) != 1 || !strings.HasSuffix(status.Changes[0].Path, "a.txt") {
		t.Errorf("a part of a repository: %+v", status)
	}
	git("worktree", "add", "-q", filepath.Join(b.root, "linked"))
	studioGitWrite(t, b.root, "linked/new.txt", "new\n")
	b.ask(http.StatusOK, b.one, http.MethodGet, "git/status?repo=linked", nil, &status)
	if !status.IsRepo || status.ProgramsBlocked || len(status.Programs) > 0 || len(status.Changes) != 1 || !strings.HasSuffix(status.Changes[0].Path, "new.txt") {
		t.Errorf("a linked worktree: %+v", status)
	}
}

// A stash, an abort and a discard bring a missing file back. What stands in its place goes.
func TestCodeStudioGitKeepsWhatStandsInThePlaceOfAFile(t *testing.T) {
	const mine = "MINE and nowhere else\n"
	for _, trial := range []struct {
		name, path string
		repository bool
		stashed    bool // a stash takes it along
	}{
		{name: "ignored file", path: "place/mine.log"},
		{name: "ignored folder", path: "place/x.log/deep/mine.txt"},
		{name: "repository", path: "place/mine.txt", repository: true},
		{name: "repository further down", path: "place/work/mine.txt", repository: true},
		{name: "file with a name like a pattern", path: "place/:(top)*.log"},
		{name: "new file", path: "place/mine.txt", stashed: true},
	} {
		for _, step := range []string{"stash", "abort", "skip", "discard"} {
			for _, over := range []bool{false, true} {
				if over && step != "stash" {
					continue
				}
				t.Run(trial.name+" "+step+map[bool]string{true: " over ssh"}[over], func(t *testing.T) {
					g := newStudioGitBench(newCodeStudioKeepBench(t, over))
					g.routes()
					base := g.commit("place", map[string]string{"place": "a file\n"})
					g.branch("side", base, map[string]string{"a.txt": "one\ntheirs\nthree\n"})
					if step == "abort" || step == "skip" {
						g.commit("on main", map[string]string{"a.txt": "one\nmain\nthree\n"})
						g.start("conflicts", "rebase", "side")
					}
					studioMust(t, os.Remove(filepath.Join(g.root, "place")))
					g.put(map[string]string{trial.path: mine})
					if trial.repository {
						studioGitRun(t, filepath.Dir(filepath.Join(g.root, trial.path)), "init", "-q")
					}
					path, body := "git/stash", map[string]any{"action": "save"}
					switch step {
					case "discard":
						path, body = "git/discard", map[string]any{"paths": []string{"place"}}
					case "abort", "skip":
						path, body = "git/operation", map[string]any{"kind": "rebase", "action": step, "head": g.git("rev-parse", "HEAD")}
					}
					rec := g.send(g.one, http.MethodPost, path, body)
					there, _ := os.ReadFile(filepath.Join(g.root, trial.path))
					switch {
					case step == "stash" && trial.stashed:
						if rec.Code != http.StatusOK || g.git("show", "stash@{0}^3:"+trial.path) != strings.TrimSpace(mine) {
							t.Errorf("%d %s", rec.Code, rec.Body)
						}
					case (step == "abort" || step == "skip") && !trial.repository: // or the local history has it
						if string(there) != mine && !strings.Contains(rec.Body.String(), `{"path":"/workspace/`+trial.path+`","id":"`) {
							t.Errorf("%s is gone: %d %s", trial.path, rec.Code, rec.Body)
						}
					case string(there) != mine:
						t.Errorf("%s is gone: %d %s", trial.path, rec.Code, rec.Body)
					case rec.Code < 400:
						t.Errorf("went through: %d %s", rec.Code, rec.Body)
					case !strings.Contains(rec.Body.String(), "place"):
						t.Errorf("the answer names nothing: %s", rec.Body)
					}
				})
			}
		}
	}
}

// submodule.recurse in the settings of a project would let git restore and git switch change the
// files of a submodule, for which nobody was asked.
func TestCodeStudioGitLeavesTheFilesOfSubmodulesAlone(t *testing.T) {
	g := newStudioGitBench(newCodeStudioKeepBench(t, false))
	g.routes()
	inner := filepath.Join(g.root, "lib")
	sub := studioGitTrapSub(t, inner, "")
	studioGitModules(t, g.root, "lib")
	g.git("add", ".gitmodules", "lib")
	g.git("commit", "-q", "-m", "submodule")
	g.git("submodule", "absorbgitdirs")
	g.git("config", "submodule.lib.active", "true")
	g.git("config", "submodule.lib.url", "./lib")
	g.git("switch", "-q", "-c", "newer")
	studioGitWrite(t, inner, "s.txt", "two\n")
	sub("commit", "-q", "-am", "two")
	g.git("add", "lib")
	g.git("commit", "-q", "-m", "newer lib")
	g.git("config", "submodule.recurse", "true")
	g.git("switch", "-q", "main")
	for path, body := range map[string]map[string]any{
		"git/discard":  {"paths": []string{"lib"}},
		"git/stash":    {"action": "save"},
		"git/branch":   {"action": "switch", "name": "newer"},
		"git/checkout": {"hash": g.git("rev-parse", "newer")},
	} {
		studioGitWrite(t, inner, "s.txt", "MINE in the submodule\n")
		rec := g.send(g.one, http.MethodPost, path, body)
		if text, _ := os.ReadFile(filepath.Join(inner, "s.txt")); string(text) != "MINE in the submodule\n" {
			t.Errorf("%s = %d %s: lib/s.txt is %q", path, rec.Code, rec.Body, text)
		}
	}
}

// The notes of a running operation become arguments of Git.
func TestCodeStudioGitTakesOnlyNamesOfCommitsFromItsNotes(t *testing.T) {
	g := newStudioGitBench(newCodeStudioKeepBench(t, true))
	g.branch("side", "main", map[string]string{"a.txt": "one\ntheirs\nthree\n"})
	g.commit("on main", map[string]string{"a.txt": "one\nmain\nthree\n"})
	g.start("conflicts", "merge", "side")
	precious := filepath.Join(filepath.Dir(g.root), "precious")
	studioMust(t, os.WriteFile(precious, []byte("outside\n"), 0o600))
	g.put(map[string]string{".git/MERGE_HEAD": "--output=../precious\n"})
	for _, action := range []string{"abort", "continue"} {
		if answer := g.run(http.StatusConflict, "merge", action, nil); answer.Code != "git_operation_damaged" {
			t.Errorf("%s: %+v", action, answer)
		}
	}
	if text, _ := os.ReadFile(precious); string(text) != "outside\n" {
		t.Errorf("the file outside of the workspace is %q", text)
	}
}

// A file with settings in the project is named, and nothing runs before the user has allowed it.
func TestCodeStudioGitAsksForFilesWithSettings(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		c := newStudioGitConsentBench(t, b)
		studioGitWrite(t, c.dir, "tools.cfg", "[filter \"up\"]\n\tclean = "+c.program+"\n")
		c.git("config", "--unset", "filter.up.clean")
		c.git("config", "include.path", "../tools.cfg")
		c.git("config", "includeIf.onbranch:main.path", "../tools.cfg")
		c.ran()
		blocked := func() bool {
			var answer struct {
				Blocked bool `json:"programs_blocked"`
			}
			c.ask(http.StatusOK, c.one, http.MethodGet, "git/status?repo=app", nil, &answer)
			return answer.Blocked
		}
		answer := c.status("app")
		if !blocked() || answer.State != "ask" || c.ran() != "" {
			t.Errorf("%+v", answer)
		}
		for _, want := range []codeStudioGitProgram{
			{Name: "include", Kind: "path", Command: "../tools.cfg"},
			{Name: "includeif.onbranch:main", Kind: "path", Command: "../tools.cfg"},
		} {
			if !slices.Contains(answer.Programs, want) {
				t.Errorf("%+v is missing in %+v", want, answer.Programs)
			}
		}
		c.say(http.StatusOK, "", "app", answer.ID, true)
		if answer = c.status("app"); blocked() || answer.State != "allowed" {
			t.Errorf("allowed: %+v", answer)
		}
	})
}

// What was said about a project does not hold for another one that comes into its place.
func TestCodeStudioGitForgetsTheConsentForAFolder(t *testing.T) {
	b := newCodeStudioKeepBench(t, true)
	c := newStudioGitConsentBench(t, b)
	allow := func() {
		t.Helper()
		c.say(http.StatusOK, "", "app", c.status("app").ID, true)
		if state := c.status("app").State; state != "allowed" {
			t.Fatalf("the consent is %s, so this test shows nothing", state)
		}
	}
	expect := func(what string) {
		t.Helper()
		if state := c.status("app").State; state != "ask" {
			t.Errorf("%s: the consent is %s", what, state)
		}
	}
	allow()
	b.ask(http.StatusOK, b.one, http.MethodDelete, "file?path=/workspace/app", nil, new(any))
	c.repository(c.dir, c.program)
	expect("deleted")
	allow()
	b.ask(http.StatusOK, b.one, http.MethodPatch, "file", map[string]any{"old_path": "/workspace/app", "new_path": "/workspace/away"}, new(any))
	c.repository(c.dir, c.program)
	expect("moved")

	store, err := b.handlers.workspaceStore(t.Context())
	studioMust(t, err)
	names := []string{"", "app", "app/inner", "application", "ap%", "x/app"}
	for _, name := range names {
		studioMust(t, store.SaveGitConsent(t.Context(), b.one, name, codeStudioGitConsent{Programs: "x", Allowed: true}))
	}
	studioMust(t, store.ForgetGitConsent(t.Context(), b.one, "app"))
	left := []string{}
	for _, name := range names {
		consent, err := store.GitConsent(t.Context(), b.one, name)
		if studioMust(t, err); consent.Allowed {
			left = append(left, name)
		}
	}
	if want := []string{"", "application", "ap%", "x/app"}; !slices.Equal(left, want) {
		t.Errorf("left %q, want %q", left, want)
	}
}
