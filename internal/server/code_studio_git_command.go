package server

import (
	"context"
	_ "embed"
	"slices"
	"strings"
	"time"
)

// How every Git command of Code Studio begins. What only shows something must not run a
// program that the project brings: the page asks by itself, and nobody has agreed. What the
// user starts runs as Git does it in the terminal, with its hooks and filters.
//
// Never write "git" into a command elsewhere: codeStudioGitArgv is for Go, ask_git for a script
// behind codeStudioGitShell. TestCodeStudioGitCommandsComeFromOnePlace looks for others.

// codeStudioGitSettings go with every command. They are the settings of a repository that run
// a program although no command needs it: a file system monitor, the check of signatures, and
// the diff inside of a submodule, for which Git asks the settings of that one. The last one is
// for a folder of a project that is a repository without a working tree, whose settings nobody
// has seen. A Git that does not know a setting ignores it.
var codeStudioGitSettings = []string{"-c", "core.fsmonitor=false", "-c", "log.showSignature=false", "-c", "diff.submodule=short", "-c", "safe.bareRepository=explicit"}

// codeStudioGitReadEnv goes with every Git command that only reads: it takes no lock that a
// commit in the terminal needs, and loads nothing from the remote of a partial clone, for
// which core.sshCommand names a program. The empty list of protocols does the same for a Git
// that does not know GIT_NO_LAZY_FETCH. A command that writes must be able to do both. Only
// git diff still notes the new time of a file that was touched and not changed: Git would
// list such a file as changed otherwise.
var codeStudioGitReadEnv = []string{"GIT_OPTIONAL_LOCKS=0", "GIT_NO_LAZY_FETCH=1", "GIT_ALLOW_PROTOCOL="}

// codeStudioGitEnglish: the answers are parsed, and nobody could answer a prompt.
var codeStudioGitEnglish = []string{"LC_ALL=C", "GIT_TERMINAL_PROMPT=0"}

// codeStudioGitShell is ask_git for scripts, to put in front of them. With git_by=exec Git takes
// the place of the shell or subshell that has nothing else to do.
var codeStudioGitShell = `git_by=command
ask_git() {
  $git_by git ` + strings.Join(codeStudioGitSettings, " ") + ` "$@"
}
`

// codeStudioGitRawShell is for scripts that compare files with the index and need no exact
// answer about filters: raw_git has none, whoever has set it up. 95 means that one of them
// has a name that Git cannot switch off.
const codeStudioGitRawShell = `raw_git() (
  filters=$(ask_git config --name-only --get-regexp '^filter[.].*[.](clean|smudge|process|required)$')
  if [ $? -gt 1 ]; then exit 95; fi
  case $filters in *=*) exit 95 ;; esac
  set -f
  IFS='
'
  for one in $filters; do set -- -c "$one=" "$@"; done
  ask_git -c core.hooksPath=/dev/null "$@"
)
`

//go:embed code_studio_git_look.sh
var codeStudioGitLookScript string

// codeStudioGitLook is the beginning of a script that compares files with the repository.
var codeStudioGitLook = codeStudioProgram(codeStudioGitShell, codeStudioGitLookScript)

var codeStudioGitLookOnce = codeStudioGitLook + "ask_programs \"$3\"\nlook_last \"$@\"\n"

// codeStudioGitReads reports whether a Git command only reads. One that is not listed here
// may write.
func codeStudioGitReads(args []string) bool {
	command, rest := codeStudioGitSubcommand(args)
	switch command {
	case "blame", "cat-file", "diff", "for-each-ref", "grep", "log", "ls-files", "ls-tree", "merge-base", "rev-list", "rev-parse", "show", "status":
		return true
	case "branch":
		return slices.Equal(rest, []string{"-a"}) || slices.Equal(rest, []string{"--show-current"})
	case "config":
		return slices.ContainsFunc(rest, func(arg string) bool { return strings.HasPrefix(arg, "--get") })
	case "hash-object":
		return !slices.Contains(rest, "-w")
	case "remote":
		return len(rest) == 0 || rest[0] == "get-url"
	case "stash":
		return len(rest) > 0 && (rest[0] == "list" || rest[0] == "show")
	}
	return false
}

// codeStudioGitLooks reports whether a Git command compares the files of the workspace with
// the repository, for which it converts them.
func codeStudioGitLooks(args []string) bool {
	command, _ := codeStudioGitSubcommand(args)
	return command == "status" || command == "diff" || command == "blame"
}

func codeStudioGitSubcommand(args []string) (command string, rest []string) {
	for len(args) > 2 && args[0] == "-c" {
		args = args[2:]
	}
	if len(args) == 0 {
		return "", nil
	}
	return args[0], args[1:]
}

// codeStudioGitIn is Git in the folder root. The script of a look and others read root from
// the third place.
func codeStudioGitIn(root string, args ...string) []string {
	return slices.Concat([]string{"git", "-C", root, "--literal-pathspecs"}, codeStudioGitSettings, args)
}

// codeStudioGitWithPathspecs is codeStudioGitIn for the few commands that need patterns in
// their paths.
func codeStudioGitWithPathspecs(root string, args ...string) []string {
	return slices.Concat([]string{"git", "-C", root}, codeStudioGitSettings, args)
}

// codeStudioGitArgv is the Git command args in the repository of b.
func codeStudioGitArgv(b codeStudioBackend, args ...string) []string {
	argv := codeStudioGitIn(b.Info().Root, args...)
	if !codeStudioGitLooks(args) {
		return argv
	}
	return slices.Concat(codeStudioGitAllowed(b), []string{"sh", "-c", codeStudioGitLookOnce, "aurago-git"}, argv)
}

// codeStudioGitAllowed is the beginning of a command that looks, with the programs that the
// user has allowed for this repository.
func codeStudioGitAllowed(b codeStudioBackend) []string {
	if allowed := b.allowedPrograms(""); allowed != "" {
		return []string{"env", "AURAGO_PROGRAMS=" + allowed}
	}
	return nil
}

// codeStudioGitCommand is codeStudioGitArgv with its environment, ready for Exec and Stream.
func codeStudioGitCommand(b codeStudioBackend, env []string, args ...string) []string {
	if codeStudioGitReads(args) {
		env = slices.Concat(env, codeStudioGitReadEnv)
	}
	argv := codeStudioGitArgv(b, args...)
	if len(env) == 0 {
		return argv
	}
	return slices.Concat([]string{"env"}, env, argv)
}

// codeStudioGitInput is codeStudioBackend.Git with stdin, for content that must never
// appear in an argument vector. Stdin is always attached: nil input is an empty file.
func codeStudioGitInput(ctx context.Context, b codeStudioBackend, stdin []byte, timeout time.Duration, args ...string) (codeStudioExecResult, error) {
	if stdin == nil {
		stdin = []byte{}
	}
	return b.Exec(ctx, codeStudioGitCommand(b, nil, args...), "", stdin, timeout)
}
