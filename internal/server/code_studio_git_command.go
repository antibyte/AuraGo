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
// behind codeStudioGitShell or codeStudioGitOwnShell. TestCodeStudioGitCommandsComeFromOnePlace looks for others.

// codeStudioGitSettings go with every command. They are the settings of a repository that run
// a program although no command needs it: a file system monitor, the check of signatures, and
// the diff inside of a submodule, for which Git asks the settings of that one. The next one is
// for a folder of a project that is a repository without a working tree, whose settings nobody
// has seen. With the last one no command goes into the submodules: what it would replace there
// is not in the local history. A Git that does not know a setting ignores it.
var codeStudioGitSettings = []string{"-c", "core.fsmonitor=false", "-c", "log.showSignature=false", "-c", "diff.submodule=short", "-c", "safe.bareRepository=explicit", "-c", "submodule.recurse=false"}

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
var codeStudioGitShell = `git_by=command nl="
"
ask_git() {
  $git_by git ` + strings.Join(codeStudioGitSettings, " ") + ` "$@"
}
`

// codeStudioGitOwnShell is codeStudioGitShell with own_tree.
//
// "own_tree FOLDER" fails if Git takes other files for those of the repository than the ones
// around its .git. core.worktree in the settings of a project can name any folder. Git would
// show, replace and delete the files there, and read settings there that nobody has looked at.
// A folder without a repository is fine: Git says that itself.
//
// Afterwards $loose names a file with settings of the repository that is an ordinary file below
// AURAGO_ROOT, the workspace. The agent keeps out of .git, but not out of that one.
var codeStudioGitOwnShell = codeStudioGitShell + `own_tree() {
  at= loose= up=$(ask_git -C "$1" rev-parse --is-inside-work-tree --show-cdup --show-prefix --git-path config --git-path config.worktree 2>/dev/null) || return 0
  # Five answers. More of them mean a line break in the name of a folder, and nobody can tell them apart.
  case $up in *"$nl"*"$nl"*"$nl"*"$nl"*"$nl"*) return 1 ;; true*) ;; *) return 1 ;; esac
  own=${up##*"$nl"}
  config=${up%"$nl"*}
  config=${config##*"$nl"}
  up=${up#true"$nl"}
  up=${up%%"$nl"*}
  while [ ${#at} -lt ${#up} ]; do
    if [ -e "$1/$at.git" ]; then return 1; fi
    at=../$at
  done
  if [ ! -e "$1/$at.git" ]; then return 1; fi
  settle "$1" "$own"
  settle "$1" "$config"
}
settle() {
  case $2 in /*) set -- "$2" ;; *) set -- "$1/$2" ;; esac
  if [ -L "$1" ]; then loose=$1; fi
  case $(cd -P "${1%/*}" 2>/dev/null && pwd -P)/ in
  */.git/*) ;;
  / | "$AURAGO_ROOT"/*) loose=$1 ;;
  esac
}
`

// codeStudioGitCarried is codeStudioGitOwnShell for the script that goes into the repository. It
// hands it on to the one behind it in AURAGO_GIT: some SSH hosts take only short commands, and
// it would be in there twice.
var codeStudioGitCarried = "AURAGO_GIT=" + shellQuote(codeStudioProgram(codeStudioGitOwnShell)) + `
export AURAGO_GIT
eval "$AURAGO_GIT"`

// codeStudioGitRootScript runs a command in the repository "$1", unless its files are elsewhere.
var codeStudioGitRootScript = codeStudioProgram(codeStudioGitCarried, `cd -P "$1" || exit 128
AURAGO_ROOT=${PWD%/}`, codeStudioGitOwnTree("."), `shift
exec "$@"`)

// codeStudioGitOwnTree is the check in front of every command in the repository folder.
func codeStudioGitOwnTree(folder string) string {
	return `if ! own_tree ` + folder + `; then
  echo "aurago-repo: elsewhere"
  exit 97
fi
AURAGO_LOOSE=$loose
export AURAGO_ROOT AURAGO_LOOSE
`
}

// codeStudioGitRawShell is for scripts behind codeStudioGitOwnShell that compare files with the index and need no exact
// answer about filters: raw_git has none, whoever has set it up. 95 means that Git cannot
// switch one of them off because of its name, that its settings come from a file which the
// agent can change at any time, or that it would compare the files of another folder.
const codeStudioGitRawShell = `raw_git() (
  if ! own_tree . || [ -n "$loose" ]; then exit 95; fi
  keys='^filter[.].*[.](clean|smudge|process|required)$|^include(if[.].*)?[.]path$'
  filters=$(ask_git config --show-scope --name-only --get-regexp "$keys")
  case $? in
    0 | 1) ;;
    129) # Git before 2.26 does not say whose a setting is
      if ask_git config --local --get-regexp '^include|^extensions[.]worktreeconfig$' >/dev/null; then exit 95; fi
      filters=$(ask_git config --name-only --get-regexp "${keys%|*}" | sed 's/^/any /')
      ;;
    *) exit 95 ;;
  esac
  set -f
  IFS=$nl
  for one in $filters; do
    case $one in
      system*.path | global*.path | command*.path) continue ;;
      *.path | *=*) exit 95 ;;
    esac
    set -- -c "${one#*[[:space:]]}=" "$@"
  done
  ask_git -c core.hooksPath=/dev/null "$@"
)
`

//go:embed code_studio_git_look.sh
var codeStudioGitLookScript string

// codeStudioGitLook is the beginning of a script that compares files with the repository. It runs
// behind codeStudioGitRootScript or codeStudioGitRepoScript.
var codeStudioGitLook = codeStudioProgram(`eval "${AURAGO_GIT:?}"
unset AURAGO_GIT`, codeStudioGitLookScript)

var codeStudioGitLookOnce = codeStudioGitLook + "ask_programs \"$3\"\nlook_last \"$@\"\n"

// codeStudioGitReads reports whether a Git command only reads. One that is not listed here
// may write.
func codeStudioGitReads(args []string) bool {
	command, rest := codeStudioGitSubcommand(args)
	switch command {
	case "blame", "cat-file", "check-ignore", "diff", "for-each-ref", "grep", "log", "ls-files", "ls-tree", "merge-base", "rev-list", "rev-parse", "show", "status":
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

// codeStudioGitHere is the folder of the repository of b for a command and for a script in it. Where
// a check goes in front of the command it has gone into the folder, and the command stays there: a
// project can be moved at any time, and then its name leads to another one that nobody has checked.
func codeStudioGitHere(b codeStudioBackend) string {
	if _, checked := b.(codeStudioGitRepoBackend); checked {
		return "."
	}
	return b.Info().Root
}

// codeStudioGitIn is Git in the folder root, see codeStudioGitHere. The script of a look and others
// read root from the third place.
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
	argv := codeStudioGitIn(codeStudioGitHere(b), args...)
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
