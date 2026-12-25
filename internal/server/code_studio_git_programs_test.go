package server

import (
	"maps"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"
	"time"
)

// studioGitTrap is a project whose settings name a program. arm sets it up in a repository
// with two commits; the program notes that it has run and then does what cat does.
type studioGitTrap struct {
	name string
	arm  func(t *testing.T, dir, program string, git func(...string) string)
	// plain are commands of the terminal that run it. Without them the setting must only stay
	// silent. A Git that does not know the setting is no reason to fail.
	plain    [][]string
	fresh    bool // only a new Git knows the setting
	harmless bool // all routes have to succeed
}

var studioGitTraps = []studioGitTrap{
	{name: "nothing", harmless: true, arm: func(*testing.T, string, string, func(...string) string) {}},
	{name: "fsmonitor", plain: [][]string{{"status"}}, arm: func(_ *testing.T, _, program string, git func(...string) string) {
		git("config", "core.fsmonitor", program)
	}},
	{name: "clean", plain: [][]string{{"status"}, {"diff"}, {"blame", "a.txt"}}, arm: func(t *testing.T, dir, program string, git func(...string) string) {
		git("config", "filter.x.clean", program)
		studioGitWrite(t, dir, ".gitattributes", "*.txt filter=x\n")
	}},
	{name: "process", plain: [][]string{{"status"}}, arm: func(t *testing.T, dir, program string, git func(...string) string) {
		git("config", "filter.x y.Z.process", program)
		git("config", "filter.x y.Z.required", "true")
		studioGitWrite(t, dir, ".git/info/attributes", "*.txt filter=x\n")
		git("config", "filter.x.process", program)
		git("config", "filter.x.required", "true")
	}},
	{name: "equal sign", plain: [][]string{{"status"}}, arm: func(t *testing.T, dir, program string, git func(...string) string) {
		git("config", "filter.x=y.clean", program)
		studioGitWrite(t, dir, ".gitattributes", "*.txt filter=x=y\n")
	}},
	{name: "included file", plain: [][]string{{"status"}}, arm: func(t *testing.T, dir, program string, git func(...string) string) {
		git("config", "include.path", "../shared.cfg")
		studioGitWrite(t, dir, "shared.cfg", "[core]\n\tfsmonitor = "+program+"\n[filter \"x\"]\n\tclean = "+program+"\n")
		studioGitWrite(t, dir, ".gitattributes", "*.txt filter=x\n")
	}},
	{name: "settings of a worktree", plain: [][]string{{"status"}}, arm: func(t *testing.T, dir, program string, git func(...string) string) {
		git("config", "extensions.worktreeConfig", "true")
		git("config", "--worktree", "filter.x.clean", program)
		studioGitWrite(t, dir, ".gitattributes", "*.txt filter=x\n")
	}},
	{name: "commondir", plain: [][]string{{"status"}}, arm: func(t *testing.T, dir, program string, _ func(...string) string) {
		// The settings of the repository itself stay as they are; only new files are added.
		if err := os.CopyFS(filepath.Join(dir, "notes"), os.DirFS(filepath.Join(dir, ".git"))); err != nil {
			t.Fatal(err)
		}
		settings, err := os.ReadFile(filepath.Join(dir, ".git", "config"))
		if err != nil {
			t.Fatal(err)
		}
		studioGitWrite(t, dir, "notes/config", string(settings)+"[core]\n\tfsmonitor = "+program+"\n[filter \"x\"]\n\tclean = "+program+"\n")
		studioGitWrite(t, dir, ".git/commondir", "../notes\n")
		studioGitWrite(t, dir, ".gitattributes", "*.txt filter=x\n")
	}},
	{name: "textconv", plain: [][]string{{"blame", "a.txt"}, {"diff"}, {"show", "HEAD"}, {"diff", "--cached"}}, arm: func(t *testing.T, dir, program string, git func(...string) string) {
		git("config", "diff.x.textconv", program)
		studioGitWrite(t, dir, ".gitattributes", "*.txt diff=x\n")
	}},
	{name: "diff driver", plain: [][]string{{"diff"}}, arm: func(t *testing.T, dir, program string, git func(...string) string) {
		git("config", "diff.x.command", program)
		studioGitWrite(t, dir, ".gitattributes", "*.txt diff=x\n")
	}},
	{name: "external diff", plain: [][]string{{"diff"}}, arm: func(_ *testing.T, _, program string, git func(...string) string) {
		git("config", "diff.external", program)
	}},
	{name: "signature", plain: [][]string{{"log"}}, arm: func(t *testing.T, dir, program string, git func(...string) string) {
		git("config", "gpg.program", program)
		git("config", "log.showSignature", "true")
		commit := "tree " + git("rev-parse", "HEAD^{tree}") + "\nparent " + git("rev-parse", "HEAD") + "\nauthor x <x@x> 1 +0000\ncommitter x <x@x> 1 +0000\n" +
			"gpgsig -----BEGIN PGP SIGNATURE-----\n \n iQ==\n -----END PGP SIGNATURE-----\n\nsigned\n"
		file := filepath.Join(t.TempDir(), "commit")
		if err := os.WriteFile(file, []byte(commit), 0o600); err != nil {
			t.Fatal(err)
		}
		git("update-ref", "refs/heads/main", git("hash-object", "-t", "commit", "-w", file))
	}},
	{name: "hooks", plain: [][]string{{"diff"}}, arm: func(t *testing.T, dir, program string, _ func(...string) string) {
		for _, name := range []string{"post-index-change", "reference-transaction", "pre-commit", "post-checkout"} {
			studioGitWrite(t, dir, ".git/hooks/"+name, "#!/bin/sh\n"+program+" </dev/null\n")
			if err := os.Chmod(filepath.Join(dir, ".git", "hooks", name), 0o755); err != nil {
				t.Fatal(err)
			}
		}
	}},
	{name: "folder of hooks", plain: [][]string{{"diff"}}, arm: func(t *testing.T, dir, program string, git func(...string) string) {
		git("config", "core.hooksPath", "tools")
		studioGitWrite(t, dir, "tools/post-index-change", "#!/bin/sh\n"+program+" </dev/null\n")
		if err := os.Chmod(filepath.Join(dir, "tools", "post-index-change"), 0o755); err != nil {
			t.Fatal(err)
		}
	}},
	{name: "hook in the settings", plain: [][]string{{"diff"}}, fresh: true, arm: func(_ *testing.T, _, program string, git func(...string) string) {
		git("config", "hook.x.command", program+" </dev/null; :")
		git("config", "hook.x.event", "post-index-change")
	}},
	{name: "submodule", plain: [][]string{{"status"}, {"diff"}}, arm: func(t *testing.T, dir, program string, git func(...string) string) {
		studioGitSubmodule(t, dir, program, git)
		git("config", "diff.submodule", "diff")
	}},
	{name: "submodule without a list", plain: [][]string{{"status"}}, arm: func(t *testing.T, dir, program string, git func(...string) string) {
		studioGitSubmodule(t, dir, program, git)
		if err := os.Remove(filepath.Join(dir, ".gitmodules")); err != nil {
			t.Fatal(err)
		}
	}},
	{name: "extension of git-lfs", plain: [][]string{{"status"}}, arm: func(t *testing.T, dir, program string, git func(...string) string) {
		git("config", "filter.lfs.clean", "git-lfs clean -- %f")
		git("config", "filter.lfs.smudge", "git-lfs smudge -- %f")
		git("config", "filter.lfs.process", "git-lfs filter-process")
		git("config", "filter.lfs.required", "true")
		git("config", "lfs.extension.x.clean", program)
		git("config", "lfs.extension.x.priority", "0")
		studioGitWrite(t, dir, ".gitattributes", "*.txt filter=lfs\n")
	}},
	{name: "partial clone", plain: [][]string{{"show", "HEAD"}}, arm: func(t *testing.T, dir, program string, git func(...string) string) {
		// A content that Git has to load from the remote.
		blob := git("rev-parse", "HEAD:a.txt")
		if err := os.Remove(filepath.Join(dir, ".git", "objects", blob[:2], blob[2:])); err != nil {
			t.Fatal(err)
		}
		git("config", "core.sshCommand", program+" </dev/null; :")
		git("config", "credential.helper", "!"+program)
		git("config", "remote.origin.url", "ssh://host.invalid/x")
		git("config", "remote.origin.promisor", "true")
		git("config", "remote.origin.partialCloneFilter", "blob:none")
	}},
	{name: "everything else", arm: func(t *testing.T, dir, program string, git func(...string) string) {
		for _, name := range []string{"core.pager", "core.editor", "sequence.editor", "core.askPass", "core.alternateRefsCommand", "interactive.diffFilter", "credential.helper",
			"core.sshCommand", "merge.x.driver", "trailer.x.command", "pager.status", "pager.diff", "pager.log", "pager.show", "pager.blame", "pager.branch", "pager.stash", "pager.tag",
			"alias.status", "alias.diff", "alias.log", "alias.blame", "remote.origin.vcs", "remote.origin.uploadpack", "remote.origin.receivepack", "gpg.ssh.program", "gpg.x509.program",
			"gpg.ssh.defaultKeyCommand", "uploadpack.packObjectsHook", "diff.tool", "difftool.x.cmd", "mergetool.x.cmd", "browser.x.cmd", "man.x.cmd", "sendemail.smtpServer"} {
			value := program
			if strings.HasPrefix(name, "alias.") {
				value = "!" + program
			}
			git("config", name, value)
		}
		git("config", "status.submoduleSummary", "true")
		studioGitWrite(t, dir, ".gitattributes", "*.txt merge=x diff=x\n")
	}},
}

// A folder of a project can be a repository of its own that is made of plain files, and
// somebody can open it as a workspace.
func TestCodeStudioWorkspaceThatIsAHiddenRepository(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		program, ran := studioGitProgram(t, t.TempDir(), "hidden")
		studioGitWrite(t, b.root, "HEAD", "ref: refs/heads/main\n")
		studioGitWrite(t, b.root, "objects/x/x", "x")
		studioGitWrite(t, b.root, "refs/x/x", "x")
		studioGitWrite(t, b.root, "config", "[core]\n\trepositoryformatversion = 0\n\tbare = false\n\tworktree = \".\"\n\tfsmonitor = "+program+"\n[filter \"x\"]\n\tclean = "+program+"\n")
		studioGitWrite(t, b.root, ".gitattributes", "* filter=x\n")
		ran()
		_ = exec.Command("git", "-C", b.root, "status").Run()
		if ran() == "" {
			t.Fatal("git status does not run the program, so this test shows nothing")
		}
		for path, handler := range studioGitReads(b.handlers) {
			if strings.HasPrefix(path, "git/") {
				b.mux.HandleFunc("/api/code-studio/"+path, handler)
			}
		}
		for _, query := range []string{"git/status", "git/diff", "git/operation", "git/log", "git/stash", "git/branch", "git/graph", "git/blame?path=config", "git/repositories", "files/list?path=/workspace"} {
			rec := b.send(b.one, http.MethodGet, query, nil)
			if said := ran(); said != "" {
				t.Errorf("GET %s has run a program of the project: %s", query, said)
			}
			if query == "git/graph" && !strings.Contains(rec.Body.String(), `"git_bare_repository"`) {
				t.Errorf("GET %s = %d %s", query, rec.Code, rec.Body)
			}
		}
	})
}

func studioGitSubmodule(t *testing.T, dir, program string, git func(...string) string) {
	t.Helper()
	inner := filepath.Join(dir, "lib one")
	sub := studioGitStart(t, inner)
	studioGitWrite(t, inner, "b.txt", "one\n")
	sub("add", "b.txt")
	sub("commit", "-q", "-m", "one")
	studioGitWrite(t, dir, ".gitmodules", "[submodule \"lib\"]\n\tpath = lib one\n\turl = ./lib\n")
	git("add", ".gitmodules", "lib one")
	git("commit", "-q", "-m", "submodule")
	sub("config", "filter.x.clean", program)
	sub("config", "diff.external", program)
	sub("config", "core.fsmonitor", program)
	studioGitWrite(t, inner, ".gitattributes", "*.txt filter=x\n")
	studioGitWrite(t, inner, "b.txt", "two\n")
}

// studioGitProgram makes the program of a trap. ran tells whether it has run since the last time.
func studioGitProgram(t *testing.T, folder, name string) (program string, ran func() string) {
	t.Helper()
	program = filepath.Join(folder, "program-"+strings.ReplaceAll(name, " ", "-"))
	note := program + ".ran"
	if err := os.WriteFile(program, []byte("#!/bin/sh\necho \"$*\" >>'"+note+"'\nexec cat\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	return program, func() string {
		text, err := os.ReadFile(note)
		if err != nil {
			return ""
		}
		_ = os.Remove(note)
		return "arguments " + string(text)
	}
}

// studioGitLFS is a git-lfs that runs its extensions as the real one does, and a git-crypt.
func studioGitLFS(t *testing.T) {
	t.Helper()
	bin := t.TempDir()
	for name, script := range map[string]string{
		"git-lfs": "command=$(git config lfs.extension.x.clean) && eval \"$command\" </dev/null >/dev/null\n" +
			"case $1 in filter-process) exit 1 ;; clean) sed 's/^/lfs /' ;; *) sed 's/^lfs //' ;; esac\n",
		"git-crypt": "case $1 in clean) tr a-z A-Z ;; diff) tr A-Z a-z <\"$2\" ;; *) tr A-Z a-z ;; esac\n",
	} {
		if err := os.WriteFile(filepath.Join(bin, name), []byte("#!/bin/sh\n"+script), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	t.Setenv("PATH", bin+string(os.PathListSeparator)+os.Getenv("PATH"))
}

// studioGitReads are the routes that show something of a project, with what they ask for.
func studioGitReads(h codeStudioHandlers) map[string]http.HandlerFunc {
	return map[string]http.HandlerFunc{"git/status": h.handleGitStatus, "git/diff": h.handleGitDiff, "git/operation": h.handleGitOperation, "git/stash": h.handleGitStash,
		"git/branch": h.handleGitBranch, "git/log": h.handleGitLog, "git/show": h.handleGitShow, "git/blame": h.handleGitBlame, "git/graph": h.handleGitGraph,
		"git/file": h.handleGitFile, "git/remote": h.handleGitRemote, "git/tag": h.handleGitTag, "git/repositories": h.handleGitRepositories,
		"files/list": h.handleFileList, "files": h.handleFiles, "file": h.handleFile, "download": h.handleDownload, "search": h.handleSearch, "history": h.handleHistory}
}

// What only shows runs nothing that a project brings: every GET, the checks before an
// operation, the context of the AI and the look at the workspace around a turn of the agent.
func TestCodeStudioShowingRunsNoProgramOfAProject(t *testing.T) {
	studioGitCoversReads(t)
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		studioGitLFS(t)
		mux := http.NewServeMux()
		for path, handler := range studioGitReads(b.handlers) {
			mux.HandleFunc("/api/code-studio/"+path, handler)
		}
		b.mux = mux
		for _, trap := range studioGitTraps {
			t.Run(trap.name, func(t *testing.T) { trap.spring(t, b) })
		}
	})
}

func (trap studioGitTrap) spring(t *testing.T, b *codeStudioKeepBench) {
	dir := filepath.Join(b.root, "project")
	t.Cleanup(func() { _ = os.RemoveAll(dir) })
	program, ran := studioGitProgram(t, t.TempDir(), trap.name)
	git := studioGitStart(t, dir)
	studioGitWrite(t, dir, "a.txt", "one\n")
	studioGitWrite(t, dir, "b.txt", "one\n")
	git("add", ".")
	git("commit", "-q", "-m", "one")
	studioGitWrite(t, dir, "a.txt", "one\ntwo\n")
	git("commit", "-q", "-am", "two")
	git("branch", "dev", "HEAD~1")
	head := git("rev-parse", "HEAD")
	studioGitWrite(t, dir, "a.txt", "stashed\n")
	git("stash", "-q")
	studioGitWrite(t, dir, "b.txt", "one\nstaged\n")
	git("add", "b.txt")
	studioGitWrite(t, dir, "new.txt", "new\n")
	trap.arm(t, dir, program, git)
	studioGitWrite(t, dir, "a.txt", "one\ntwo\nthree\n")
	ran()

	step := 0
	touched := func() { // Git compares a file only when its time is another one
		step++
		at := time.Date(2020, 1, 1, 0, step, 0, 0, time.UTC)
		for _, name := range []string{"a.txt", "b.txt", "lib one/b.txt"} {
			_ = os.Chtimes(filepath.Join(dir, filepath.FromSlash(name)), at, at)
		}
	}
	for _, args := range trap.plain {
		touched()
		_, _ = exec.Command("git", append([]string{"-C", dir}, args...)...).CombinedOutput()
		if ran() == "" {
			if trap.fresh {
				t.Skip("this Git does not know the setting")
			}
			t.Fatalf("git %q does not run the program, so this test shows nothing", args)
		}
	}
	silent := func(what string) {
		t.Helper()
		if said := ran(); said != "" {
			t.Errorf("%s has run a program of the project: %s", what, said)
		}
	}

	queries := []string{"git/status?", "git/diff?", "git/diff?file=a.txt", "git/diff?file=new.txt", "git/diff?staged=true", "git/operation?", "git/operation?ref=dev",
		"git/stash?", "git/branch?", "git/log?", "git/log?path=a.txt", "git/show?hash=" + head, "git/blame?path=a.txt", "git/blame?path=a.txt&rev=" + head, "git/graph?",
		"git/graph?path=a.txt", "git/file?ref=HEAD&path=a.txt", "git/file?ref=:0&path=b.txt", "git/remote?", "git/tag?", "git/repositories?",
		"files/list?path=/workspace", "files/list?path=/workspace/project", "files?path=/workspace/project",
		"file?path=/workspace/project/a.txt", "download?path=/workspace/project", "search?source=git&q=one", "search?q=one&path=/workspace/project", "history?path=/workspace/project/a.txt"}
	for _, query := range queries {
		touched()
		rec := b.send(b.one, http.MethodGet, query+"&repo=project", nil)
		ours := !strings.HasPrefix(query, "file?") && !strings.HasPrefix(query, "files?") && !strings.Contains(query, "&path=/")
		if trap.harmless && rec.Code != http.StatusOK && (ours || b.one != codeStudioLocalWorkspaceID) { // realContainer has another root
			t.Errorf("GET %s = %d %s, so this test shows nothing", query, rec.Code, rec.Body)
		}
		silent("GET " + query)
	}
	// Refused before Git has done anything.
	for path, body := range map[string]any{
		"git/operation": map[string]any{"kind": "merge", "action": "start", "ref": "main", "head": strings.Repeat("a", 40)},
		"git/stash":     map[string]any{"action": "apply", "hash": strings.Repeat("a", 40)},
	} {
		touched()
		if rec := b.send(b.one, http.MethodPost, path+"?repo=project", body); rec.Code < 400 {
			t.Errorf("%s = %d %s", path, rec.Code, rec.Body)
		}
		silent("POST " + path)
	}

	request := httptest.NewRequest(http.MethodGet, "/api/code-studio/git/status?repo=project", nil)
	request.Header.Set(codeStudioWorkspaceHeader, b.one)
	workspace, err := b.handlers.gitBackendFor(request)
	if err != nil {
		t.Fatal(err)
	}
	for name, look := range map[string]func(){
		"the check for changes":     func() { _ = codeStudioGitClean(t.Context(), workspace) },
		"what an abort throws away": func() { _, _ = b.handlers.keepCodeStudioGitLosses(t.Context(), workspace, "", "HEAD", true) },
		"files in the way":          func() { _, _ = checkCodeStudioGitWay(t.Context(), workspace, codeStudioGitWayOf("HEAD~1", "HEAD")) },
		"changes for the AI": func() {
			_, _ = readCodeStudioAIWorktree(t.Context(), workspace, codeStudioGitRepoState{Head: head}, 3, 1<<20)
		},
		"staged changes for the AI":     func() { _, _ = readCodeStudioAIDiff(t.Context(), workspace, 3, "--cached") },
		"what the AI should not see":    func() { _, _ = b.handlers.askIgnored(t.Context(), b.one, []string{"project/a.txt"}) },
		"changes of another commit":     func() { _, _ = readCodeStudioAIDiff(t.Context(), workspace, 3, "HEAD~1", "HEAD") },
		"the state of the repository":   func() { _, _ = codeStudioGitState(t.Context(), workspace) },
		"the names of all repositories": func() { _, _, _ = codeStudioGitRepositories(t.Context(), workspace, 100) },
	} {
		touched()
		look()
		silent(name)
	}
	if ssh, ok := workspace.(codeStudioGitRepoBackend).codeStudioBackend.(*codeStudioSSHBackend); ok {
		touched()
		folder, err := ssh.takeSnapshot(t.Context())
		silent("the look before a turn")
		if err == nil {
			studioGitWrite(t, dir, "a.txt", "of the agent\n")
			_, err = ssh.compareSnapshot(t.Context(), folder)
			silent("the look after a turn")
		}
		if err != nil {
			t.Error(err)
		}
	}
}

// studioGitCoversReads fails for a Git route that is in none of the lists.
func studioGitCoversReads(t *testing.T) {
	t.Helper()
	posts := []string{"git/programs", "git/resolve", "git/identity", "git/fetch", "git/checkout", "git/hunk", "git/sync", "git/commit", "git/stage", "git/unstage", "git/discard", "git/init", "git/stage-content", "git/undo-commit"}
	source, err := os.ReadFile("code_studio_handlers.go")
	if err != nil {
		t.Fatal(err)
	}
	reads := slices.Collect(maps.Keys(studioGitReads(codeStudioHandlers{})))
	for _, match := range regexp.MustCompile(`"/api/code-studio/(git/[\w-]+)"`).FindAllStringSubmatch(string(source), -1) {
		if !slices.Contains(reads, match[1]) && !slices.Contains(posts, match[1]) {
			t.Errorf("%s is not in this test", match[1])
		}
	}
}
