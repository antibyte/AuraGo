package server

import (
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"
)

// studioGitWatch puts a program in front of Git for all commands of a workspace. It notes
// every start that lacks the settings of codeStudioGitSettings, and the test fails for it.
// What the test itself asks Git does not count.
func studioGitWatch(t *testing.T) {
	t.Helper()
	git, err := exec.LookPath("git")
	if err != nil {
		t.Fatal(err)
	}
	bin := t.TempDir()
	missing := filepath.Join(bin, "missing")
	script := "#!/bin/sh\ncase \" $* \" in *' " + strings.Join(codeStudioGitSettings, " ") + " '*) ;; *) echo \"git $*\" >>'" + missing + "' ;; esac\n" +
		// A test can have its own git behind this one.
		"case $PATH in '" + bin + ":'*) PATH=${PATH#*:}; export PATH; exec git \"$@\" ;; esac\nexec '" + git + "' \"$@\"\n"
	if err := os.WriteFile(filepath.Join(bin, "git"), []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv(studioGitWatchFolder, bin)
	t.Cleanup(func() {
		if commands, err := os.ReadFile(missing); err == nil {
			t.Errorf("these commands do not come from codeStudioGitArgv or ask_git:\n%s", commands)
		}
	})
}

const studioGitWatchFolder = "AURAGO_TEST_GIT_WATCH"

// studioGitTyped stands in front of a command that the agent types: its Git is that of the
// terminal, and studioGitWatch sees only what Code Studio itself runs around it.
const studioGitTyped = `PATH=${PATH#"$` + studioGitWatchFolder + `:"}; `

// studioGitWatched is the environment of a command of a workspace.
func studioGitWatched() []string {
	env := os.Environ()
	if bin := os.Getenv(studioGitWatchFolder); bin != "" {
		env = append(env, "PATH="+bin+string(os.PathListSeparator)+os.Getenv("PATH"))
	}
	return env
}

// A command that only an SSH host or the container can run does not reach studioGitWatch.
func TestCodeStudioGitCommandsComeFromOnePlace(t *testing.T) {
	files, err := filepath.Glob("code_studio*.*")
	if err != nil {
		t.Fatal(err)
	}
	argument := regexp.MustCompile(`"git",\s*"-|"git -`)
	script := regexp.MustCompile("(?m)(?:^|[(|;&{!`]|\\b(?:exec|then|do|else|elif|if|while|until|xargs|env|command)\\b|\\$git_by\\b)[ \t]*git[ \t]+[$\"'a-z-]")
	allowed := map[string][]string{
		"code_studio_git_command.go": {`[]string{"git", "-C", root, "--literal-pathspecs"}`, `[]string{"git", "-C", root}`, "$git_by git `"},
		"code_studio_new_folder.sh":  {"exec git $settings "},
		"code_studio_git_way.sh":     {"ours() { git $settings "},
		"code_studio_git_markers.go": {"ours() { git $settings ", "git $settings --literal-pathspecs grep "},
		"code_studio_folder_zip.go":  {"git    bool"},
		"code_studio_tools.go":       {"`git --version`"},
	}
	for _, name := range files {
		if strings.HasSuffix(name, "_test.go") {
			continue
		}
		source, err := os.ReadFile(name)
		if err != nil {
			t.Fatal(err)
		}
		for number, line := range strings.Split(string(source), "\n") {
			if text := strings.TrimSpace(line); strings.HasPrefix(text, "//") || strings.HasPrefix(text, "#") {
				continue
			}
			if (argument.MatchString(line) || script.MatchString(line)) && !slices.ContainsFunc(allowed[name], func(part string) bool { return strings.Contains(line, part) }) {
				t.Errorf("%s:%d starts Git by itself: %s", name, number+1, line)
			}
		}
	}
	for _, line := range []string{"git status", "  if git diff --quiet; then", `x=$(git -C "$1" log)`, "a | git hash-object", "exec git clone", "$git_by git log", `[]string{"git", "-C", root, "log"}`, "`git log`"} {
		if !argument.MatchString(line) && !script.MatchString(line) {
			t.Errorf("not found: %s", line)
		}
	}
}

// Dropbear, the SSH server of small devices, takes commands of up to 9000 bytes.
func TestCodeStudioGitScriptsFitIntoAnSSHCommand(t *testing.T) {
	workspace := &codeStudioLocalBackend{}
	const root = "/home/developer/projects/customer"
	b := codeStudioGitRepoBackend{codeStudioBackend: workspace, repo: "sub/project"}
	run := func(script string, args ...string) []string {
		return b.guarded(slices.Concat([]string{"env"}, codeStudioGitEnglish, codeStudioGitReadEnv, []string{"sh", "-c", script, "aurago-git"}, args, codeStudioGitIn(root)))
	}
	for name, argv := range map[string][]string{
		"look":      run(codeStudioGitStdoutScript, codeStudioGitArgv(workspace, "status")...),
		"bounded":   run(codeStudioGitBoundedScript, codeStudioGitArgv(workspace, "diff")...),
		"programs":  run(codeStudioGitProgramsScript),
		"risk":      run(codeStudioGitStdoutScript, "sh", "-c", codeStudioGitLook+codeStudioProgram(codeStudioGitRiskScript)),
		"hidden":    run(codeStudioGitStdoutScript, "sh", "-c", codeStudioGitLook+codeStudioProgram(codeStudioGitHiddenScript)),
		"operation": run(codeStudioGitOperationSteps),
		"changes":   run(codeStudioGitChangesScript),
		"discard":   run(codeStudioGitDiscardScript),
		"way": run(codeStudioGitStdoutScript, "sh", "-c", codeStudioGitWaySteps, "aurago-way", root, "way",
			"tree "+strings.Repeat("0", 40)+" "+strings.Repeat("1", 40), "commits HEAD ^"+strings.Repeat("0", 40), "+",
			"tree "+strings.Repeat("0", 40)+" "+strings.Repeat("1", 40), "commits HEAD ^"+strings.Repeat("0", 40)),
		"markers": run(codeStudioGitStdoutScript, "sh", "-c", codeStudioGitMarkers, "aurago-marks", root, "staged"),
		"list":    {"sh", "-c", codeStudioFileList},
		"folder":  {"sh", "-c", codeStudioNewFolderScript},
	} {
		if command := codeStudioSSHCommandLine("cd " + shellQuote(root) + " && exec " + codeStudioShellJoin(argv)); len(command) > 8900 {
			t.Errorf("%s has %d bytes", name, len(command))
		}
	}
}
