package server

import (
	"fmt"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

// studioGitAnswer is what the routes say about the programs of a repository.
type studioGitAnswer struct {
	Status, Code, Error string
	Programs            []codeStudioGitProgram
	ID                  string `json:"programs_id"`
	Count               int    `json:"programs_count"`
	State               string `json:"programs_state"`
	Changes             []map[string]string
	Failed              bool `json:"status_failed"`
	Diff                string
	Lines               []codeStudioGitBlameLine
}

func (a studioGitAnswer) changed() string {
	list := []string{}
	for _, change := range a.Changes {
		list = append(list, change["status"]+" "+change["path"])
	}
	slices.Sort(list)
	return strings.Join(list, ", ")
}

// studioGitConsentBench has the repository "app" with two committed files that a filter
// converts to upper case. The program of the filter notes that it has run.
type studioGitConsentBench struct {
	*codeStudioKeepBench
	dir, program string
	git          func(...string) string
	ran          func() string
	clock        int
}

func newStudioGitConsentBench(t *testing.T, b *codeStudioKeepBench) *studioGitConsentBench {
	t.Helper()
	c := &studioGitConsentBench{codeStudioKeepBench: b, dir: filepath.Join(b.root, "app")}
	b.t = t
	for path, handler := range studioGitReads(b.handlers) {
		if path != "files/list" && path != "file" && path != "files" && path != "download" && path != "history" {
			b.mux.HandleFunc("/api/code-studio/"+path, handler)
		}
	}
	b.mux.HandleFunc("/api/code-studio/git/programs", b.handlers.handleGitPrograms)
	b.mux.HandleFunc("/api/code-studio/git/sync", b.handlers.handleGitSync)
	note := filepath.Join(t.TempDir(), "ran")
	c.program = filepath.Join(filepath.Dir(note), "upper")
	if err := os.WriteFile(c.program, []byte("#!/bin/sh\necho ran >>'"+note+"'\nexec tr a-z A-Z\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	c.ran = func() string {
		text, _ := os.ReadFile(note)
		_ = os.Remove(note)
		return string(text)
	}
	c.git = c.repository(c.dir, c.program)
	return c
}

func (c *studioGitConsentBench) repository(dir, program string) func(...string) string {
	c.t.Helper()
	git := studioGitStart(c.t, dir)
	git("config", "filter.up.clean", program)
	studioGitWrite(c.t, dir, ".gitattributes", "*.txt filter=up\n")
	studioGitWrite(c.t, dir, "a.txt", "one\n")
	studioGitWrite(c.t, dir, "b.txt", "one\n")
	// Git compares a file as new as its index even if nothing has touched it.
	before := time.Date(2019, 1, 1, 0, 0, 0, 0, time.UTC)
	for _, name := range []string{"a.txt", "b.txt"} {
		if err := os.Chtimes(filepath.Join(dir, name), before, before); err != nil {
			c.t.Fatal(err)
		}
	}
	git("add", ".")
	git("commit", "-q", "-m", "one")
	return git
}

// touch gives a.txt another time, so that Git has to compare it.
func (c *studioGitConsentBench) touch() {
	c.clock++
	at := time.Date(2020, 1, 1, 0, c.clock, 0, 0, time.UTC)
	if err := os.Chtimes(filepath.Join(c.dir, "a.txt"), at, at); err != nil {
		c.t.Fatal(err)
	}
	c.ran()
}

func (c *studioGitConsentBench) status(repo string) (answer studioGitAnswer) {
	c.t.Helper()
	c.touch()
	c.ask(http.StatusOK, c.one, http.MethodGet, "git/status?repo="+repo, nil, &answer)
	return answer
}

func (c *studioGitConsentBench) say(want int, code, repo, id string, allow any) (answer studioGitAnswer) {
	c.t.Helper()
	c.ask(want, c.one, http.MethodPost, "git/programs?repo="+repo, map[string]any{"programs_id": id, "allow": allow}, &answer)
	if answer.Code != code || want != http.StatusOK && answer.Error == "" {
		c.t.Errorf("consent: %+v, want %q", answer, code)
	}
	return answer
}

func TestCodeStudioGitProgramsNeedAConsent(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		c := newStudioGitConsentBench(t, b)
		asks := c.status("app")
		want := []codeStudioGitProgram{{Name: "up", Kind: "clean", Command: c.program}}
		if !slices.Equal(asks.Programs, want) || asks.State != "ask" || asks.Count != 1 || len(asks.ID) != 64 {
			t.Fatalf("status: %+v", asks)
		}
		if ran := c.ran(); ran != "" {
			t.Error("a program has run without a consent")
		}
		if got := asks.changed(); got != "M a.txt" { // the price of a filter that is switched off
			t.Errorf("changes without the filter: %q", got)
		}

		c.say(http.StatusBadRequest, "invalid_request", "app", asks.ID, nil)
		c.say(http.StatusBadRequest, "invalid_request", "app", "", true)
		c.say(http.StatusConflict, "git_programs_changed", "app", strings.Repeat("0", 64), true)
		c.say(http.StatusConflict, "git_not_repository", "none", asks.ID, true)
		if again := c.status("app"); again.State != "ask" || again.ID != asks.ID {
			t.Errorf("after refused answers: %+v", again)
		}

		if answer := c.say(http.StatusOK, "", "app", asks.ID, true); answer.State != "allowed" || answer.ID != asks.ID {
			t.Errorf("allowed: %+v", answer)
		}
		if answer := c.status("app"); answer.State != "allowed" || answer.changed() != "" || c.ran() == "" {
			t.Errorf("with the consent: %+v", answer)
		}

		// The same commands in another repository are another question.
		c.repository(filepath.Join(c.root, "other"), c.program)
		if answer := c.status("other"); answer.State != "ask" || answer.ID != asks.ID {
			t.Errorf("other repository: %+v", answer)
		}

		// Another command under the same name, here in a file that the settings include.
		studioGitWrite(t, c.dir, "shared.cfg", "")
		c.git("config", "include.path", "../shared.cfg")
		included := c.status("app") // the agent can write such a file at any time
		if included.State != "ask" || included.ID == asks.ID || included.Count != 2 || !included.Failed || c.ran() != "" {
			t.Errorf("an included file without programs: %+v", included)
		}
		c.say(http.StatusOK, "", "app", included.ID, true)
		if answer := c.status("app"); answer.State != "allowed" || answer.Failed || answer.changed() != "?? shared.cfg" || c.ran() == "" {
			t.Errorf("with the consent for the file: %+v", answer)
		}
		studioGitWrite(t, c.dir, "shared.cfg", "[filter \"up\"]\n\tclean = "+c.program+" --again\n")
		if answer := c.status("app"); answer.State != "ask" || answer.ID == included.ID || c.ran() != "" {
			t.Errorf("another command: %+v", answer)
		}
		c.say(http.StatusConflict, "git_programs_changed", "app", included.ID, true)

		studioGitWrite(t, c.dir, "shared.cfg", "")
		if answer := c.status("app"); answer.State != "allowed" {
			t.Errorf("the allowed command again: %+v", answer)
		}
		c.git("config", "--unset", "include.path")
		c.ran()
		if answer := c.say(http.StatusOK, "", "app", asks.ID, false); answer.State != "refused" {
			t.Errorf("refused: %+v", answer)
		}
		if answer := c.status("app"); answer.State != "refused" || c.ran() != "" {
			t.Errorf("after a refusal: %+v", answer)
		}

		// The consent is in the data folder of AuraGo and goes with the workspace.
		c.say(http.StatusOK, "", "app", asks.ID, true)
		store, err := c.handlers.workspaceStore(t.Context())
		if err != nil {
			t.Fatal(err)
		}
		codeStudioWorkspaceSchemas.Delete(store.db) // as after a restart
		if store, err = c.handlers.workspaceStore(t.Context()); err != nil {
			t.Fatal(err)
		}
		if consent, err := store.GitConsent(t.Context(), c.one, "app"); err != nil || !consent.Allowed || consent.Programs.id() != asks.ID {
			t.Errorf("after a restart: %+v %v", consent, err)
		}
		if err := filepath.WalkDir(c.root, func(path string, _ os.DirEntry, err error) error {
			if strings.Contains(filepath.Base(path), "consent") || strings.Contains(filepath.Base(path), "programs") {
				t.Errorf("%s is in the workspace", path)
			}
			return err
		}); err != nil {
			t.Error(err)
		}
		if c.one != codeStudioLocalWorkspaceID {
			if err := store.Delete(t.Context(), c.one); err != nil {
				t.Fatal(err)
			}
			if consent, err := store.GitConsent(t.Context(), c.one, "app"); err != nil || consent.Programs != "" {
				t.Errorf("after the workspace is deleted: %+v %v", consent, err)
			}
		}
	})
}

// Nobody can allow what the page cannot show.
func TestCodeStudioGitProgramsThatCannotBeShown(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		c := newStudioGitConsentBench(t, b)
		c.git("config", "filter.up.smudge", "echo \"\x1b[31m\"\nrm -rf \u202ex")
		answer := c.status("app")
		if len(answer.Programs) != 2 || answer.Programs[1].Command != "echo \"\ufffd[31m\"\ufffdrm -rf \ufffdx" || answer.Programs[1].Kind != "smudge" || answer.Programs[1].Cut {
			t.Errorf("control characters: %+v", answer.Programs)
		}
		c.say(http.StatusOK, "", "app", answer.ID, true)

		long := strings.Repeat("ä", 299) + "xy"
		c.git("config", "filter.up.smudge", long)
		answer = c.status("app")
		if len(answer.Programs) != 2 || answer.Programs[1].Command != long[:len(long)-1] || !answer.Programs[1].Cut || answer.Programs[0].Cut {
			t.Errorf("long command: %+v", answer.Programs)
		}
		c.say(http.StatusConflict, "git_programs_hidden", "app", answer.ID, true)
		c.say(http.StatusOK, "", "app", answer.ID, false)

		for i := range 20 {
			c.git("config", fmt.Sprintf("filter.up%02d.clean", i), "true")
		}
		c.git("config", "filter.up.smudge", "cat")
		answer = c.status("app")
		if len(answer.Programs) != 20 || answer.Count != 22 {
			t.Errorf("%d of %d programs", len(answer.Programs), answer.Count)
		}
		c.say(http.StatusConflict, "git_programs_hidden", "app", answer.ID, true)
		if answer = c.status("app"); answer.State != "ask" || c.ran() != "" {
			t.Errorf("too many programs: %+v", answer)
		}
	})
}

// Git cannot switch off a filter with "=" in its name: then nothing runs without the consent.
func TestCodeStudioGitProgramsThatCannotBeSwitchedOff(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		c := newStudioGitConsentBench(t, b)
		c.git("config", "--unset", "filter.up.clean")
		c.git("config", "filter.u=p.clean", c.program)
		studioGitWrite(t, c.dir, ".gitattributes", "*.txt filter=u=p\n")
		status := c.status("app")
		if len(status.Programs) != 1 || status.Programs[0].Name != "u=p" || !status.Failed || len(status.Changes) != 0 {
			t.Errorf("status: %+v", status)
		}
		var diff studioGitAnswer
		c.ask(http.StatusConflict, c.one, http.MethodGet, "git/diff?repo=app", nil, &diff)
		if diff.Code != "git_programs_blocked" || c.ran() != "" {
			t.Errorf("diff: %+v", diff)
		}
		c.say(http.StatusOK, "", "app", status.ID, true)
		if status = c.status("app"); status.Failed || status.changed() != "M .gitattributes" || c.ran() == "" {
			t.Errorf("status with the consent: %+v", status)
		}
	})
}

// What git-lfs, git-crypt and the user himself have set up runs as before.
func TestCodeStudioGitKnownProgramsRun(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		c := newStudioGitConsentBench(t, b)
		studioGitLFS(t)
		known := []struct {
			name, setting, attribute string
			commands                 []string
		}{
			{"git-lfs", "filter.lfs", "filter=lfs", []string{"git-lfs clean -- %f", "git-lfs smudge -- %f"}},
			{"git-lfs that leaves the contents away", "filter.lfs", "filter=lfs", []string{"git-lfs clean -- %f", "git-lfs smudge --skip -- %f"}},
			{"old git-lfs", "filter.lfs", "filter=lfs", []string{"git-lfs clean %f", "git-lfs smudge %f"}},
			{"git-crypt", "filter.git-crypt", "filter=git-crypt diff=git-crypt", []string{`"git-crypt" clean`, `"git-crypt" smudge`}},
			{"git-crypt with a key", "filter.git-crypt-my_key", "filter=git-crypt-my_key", []string{"git-crypt clean --key-name=my_key", "git-crypt smudge --key-name=my_key"}},
		}
		for i, tool := range known {
			dir := fmt.Sprintf("known%d", i)
			git := studioGitStart(t, filepath.Join(c.root, dir))
			c.dir = filepath.Join(c.root, dir)
			git("config", tool.setting+".clean", tool.commands[0])
			git("config", tool.setting+".smudge", tool.commands[1])
			git("config", tool.setting+".required", "true")
			git("config", "diff.git-crypt.textconv", `"git-crypt" diff`)
			studioGitWrite(t, c.dir, ".gitattributes", "*.txt "+tool.attribute+"\n")
			studioGitWrite(t, c.dir, "a.txt", "one\ntwo\n")
			studioGitWrite(t, c.dir, "b.txt", "one\n")
			git("add", ".")
			git("commit", "-q", "-m", "one")
			studioGitWrite(t, c.dir, "b.txt", "two\n")
			if status := c.status(dir); status.Failed || status.Count != 0 || status.ID != "" || status.State != "" || status.changed() != "M b.txt" {
				t.Errorf("%s: %+v", tool.name, status)
			}
			var blame studioGitAnswer
			c.ask(http.StatusOK, c.one, http.MethodGet, "git/blame?path=a.txt&repo="+dir, nil, &blame)
			if len(blame.Lines) != 2 || blame.Lines[1].Author != "Studio Test" {
				t.Errorf("%s, blame: %+v", tool.name, blame)
			}
		}

		for i, setting := range [][2]string{{"filter.lfs.clean", "git-lfs clean -- %f; true"}, {"filter.lfs.clean", "/opt/git-lfs clean -- %f"}, {"filter.lfs.clean", "./git-lfs clean -- %f"},
			{"filter.lfs.clean", "true\ngit-lfs clean -- %f"}, {"filter.lfs.process", "git-lfs filter-process --skip x"}, {"filter.media.clean", "git-lfs clean -- %f"},
			{"filter.git-crypt.clean", "git-crypt smudge"}, {"filter.git-crypt-a.clean", "git-crypt clean --key-name=b"}, {"filter.git-crypt-a b.clean", "git-crypt clean --key-name=a b"},
			{"filter.git-crypt.clean", `"git-crypt" clean "$(true)"`}, {"lfs.extension.x.clean", "true"}} {
			dir := fmt.Sprintf("unknown%d", i)
			git := studioGitStart(t, filepath.Join(c.root, dir))
			git("config", setting[0], setting[1])
			if status := c.status(dir); status.Count != 1 || status.State != "ask" {
				t.Errorf("%s = %q: %+v", setting[0], setting[1], status)
			}
		}

		// The settings of the user: the file of his home folder, and one that it includes.
		c.dir = filepath.Join(c.root, "app")
		own := filepath.Join(t.TempDir(), "gitconfig")
		if err := os.WriteFile(own+".more", []byte("[filter \"up\"]\n\tclean = "+c.program+"\n"), 0o600); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(own, []byte("[include]\n\tpath = "+own+".more\n"), 0o600); err != nil {
			t.Fatal(err)
		}
		t.Setenv("GIT_CONFIG_GLOBAL", own)
		if status := c.status("app"); status.Count != 0 || status.changed() != "" || c.ran() == "" {
			t.Errorf("the command of the user, repeated by the repository: %+v", status)
		}
		c.git("config", "--unset", "filter.up.clean")
		if status := c.status("app"); status.Count != 0 || status.changed() != "" || c.ran() == "" {
			t.Errorf("the command of the user: %+v", status)
		}
		c.git("config", "filter.up.clean", c.program+" x")
		if status := c.status("app"); status.Count != 1 || c.ran() != "" {
			t.Errorf("another command than that of the user: %+v", status)
		}
	})
}

// Git before 2.26 does not say in which file a setting is.
func TestCodeStudioGitProgramsWithAnOldGit(t *testing.T) {
	studioGitOld(t)
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		c := newStudioGitConsentBench(t, b)
		asks := c.status("app")
		if asks.Count != 1 || asks.State != "ask" || c.ran() != "" {
			t.Errorf("status: %+v", asks)
		}
		c.say(http.StatusOK, "", "app", asks.ID, true)
		if answer := c.status("app"); answer.State != "allowed" || answer.changed() != "" || c.ran() == "" {
			t.Errorf("with the consent: %+v", answer)
		}
		own := filepath.Join(t.TempDir(), "gitconfig")
		if err := os.WriteFile(own, []byte("[filter \"up\"]\n\tclean = "+c.program+"\n"), 0o600); err != nil {
			t.Fatal(err)
		}
		t.Setenv("GIT_CONFIG_GLOBAL", own)
		if status := c.status("app"); status.Count != 0 || status.changed() != "" || c.ran() == "" {
			t.Errorf("the command of the user: %+v", status)
		}
		c.git("config", "--unset", "filter.up.clean")
		c.git("config", "--unset", "core.bare")
		t.Setenv("GIT_CONFIG_GLOBAL", os.DevNull)
		if status := c.status("app"); status.Count != 0 || status.Failed {
			t.Errorf("without programs: %+v", status)
		}
	})
}

// studioGitOld makes a Git that does not know what older ones did not know.
func studioGitOld(t *testing.T) {
	t.Helper()
	git, err := exec.LookPath("git")
	if err != nil {
		t.Skip("git unavailable")
	}
	bin := t.TempDir()
	script := "#!/bin/sh\ncase \" $* \" in *' --show-scope '*) echo \"error: unknown option \\`show-scope'\" >&2; exit 129 ;; esac\nexec '" + git + "' \"$@\"\n"
	if err := os.WriteFile(filepath.Join(bin, "git"), []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", bin+string(os.PathListSeparator)+os.Getenv("PATH"))
}

// Settings that nobody can read are no reason to run what they may name.
func TestCodeStudioGitDamagedSettings(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		c := newStudioGitConsentBench(t, b)
		settings, err := os.ReadFile(filepath.Join(c.dir, ".git", "config"))
		if err != nil {
			t.Fatal(err)
		}
		studioGitWrite(t, c.dir, ".git/config", string(settings)+"[broken\n")
		if status := c.status("app"); !status.Failed || status.Count != 0 || c.ran() != "" {
			t.Errorf("status: %+v", status)
		}
		var diff studioGitAnswer
		c.ask(http.StatusBadGateway, c.one, http.MethodGet, "git/diff?repo=app", nil, &diff)
		if diff.Code != "git_failed" || c.ran() != "" {
			t.Errorf("diff: %+v", diff)
		}
	})
}

// A file that only looks changed because its filter is switched off is no reason to refuse
// an operation: Git looks again, with the filter, before it replaces anything.
func TestCodeStudioGitOperationsWithoutAConsent(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		c := newStudioGitConsentBench(t, b)
		b.mux.HandleFunc("/api/code-studio/git/hunk", b.handlers.handleGitHunk)
		c.git("switch", "-q", "-c", "dev")
		studioGitWrite(t, c.dir, "c.txt", "c\n")
		c.git("add", ".")
		c.git("commit", "-q", "-m", "on dev")
		c.git("switch", "-q", "-c", "work", "main")
		studioGitWrite(t, c.dir, "d.txt", "d\n")
		c.git("add", ".")
		c.git("commit", "-q", "-m", "on work")
		operation := func(want int, code string) {
			t.Helper()
			var answer studioGitOperation
			c.ask(want, c.one, http.MethodPost, "git/operation?repo=app", map[string]any{"kind": "rebase", "action": "start", "head": c.git("rev-parse", "HEAD"), "ref": "dev"}, &answer)
			if answer.Code != code {
				t.Errorf("rebase: %+v, want %q", answer, code)
			}
		}
		studioGitWrite(t, c.dir, "a.txt", "really changed\n")
		operation(http.StatusConflict, "git_dirty")
		studioGitWrite(t, c.dir, "a.txt", "one\n")
		c.touch()
		operation(http.StatusOK, "")
		if parent := c.git("rev-parse", "HEAD~1"); parent != c.git("rev-parse", "dev") {
			t.Errorf("the rebase has not moved the branch: %s", parent)
		}

		studioGitWrite(t, c.dir, "b.txt", "stashed\n")
		c.git("stash", "-q")
		hash := c.git("rev-parse", "stash@{0}")
		c.touch()
		var answer studioGitAnswer
		c.ask(http.StatusOK, c.one, http.MethodPost, "git/stash?repo=app", map[string]any{"action": "apply", "hash": hash}, &answer)
		if got := c.git("status", "--porcelain"); got != "M b.txt" {
			t.Errorf("after the stash: %q", got)
		}
	})
}
