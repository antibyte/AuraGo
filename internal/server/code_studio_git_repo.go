package server

import (
	"context"
	"net/http"
	pathpkg "path"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

// Projects lie in subfolders of the workspace, each with a repository of its own. A Git
// request names one with the query parameter repo; without it everything works on the
// root of the workspace.

var (
	errCodeStudioGitRepoFolder = codeStudioGitError(http.StatusBadRequest, "invalid_path", "This folder is not in the workspace.")
	errCodeStudioGitRepoNone   = codeStudioGitError(http.StatusConflict, "git_not_repository", "This folder is not a Git repository.")
	errCodeStudioGitRepoExists = codeStudioGitError(http.StatusConflict, "git_repository_exists", "This folder is already a Git repository.")
	errCodeStudioGitElsewhere  = codeStudioGitError(http.StatusConflict, "git_files_elsewhere", "The settings of this repository say that its files are in another folder. Code Studio does not open it.")
)

// codeStudioGitRepoPath checks the name of a repository and returns it relative to the
// workspace, "" for its root. The list of repositories only offers names that pass here.
func codeStudioGitRepoPath(raw string) (string, error) {
	if raw == "" {
		return "", nil
	}
	if strings.HasPrefix(raw, "-") || !utf8.ValidString(raw) || strings.ContainsFunc(raw, unicode.IsControl) {
		return "", errCodeStudioGitRepoFolder
	}
	path := strings.ReplaceAll(raw, "\\", "/")
	if !strings.HasPrefix(path, "/") {
		path = codeStudioWorkspaceRoot + "/" + path
	}
	path, err := sanitizeCodeStudioPath(path)
	if err != nil {
		return "", errCodeStudioGitRepoFolder
	}
	rel := strings.TrimPrefix(strings.TrimPrefix(path, codeStudioWorkspaceRoot), "/")
	if strings.Contains("/"+rel+"/", "/.git/") {
		return "", errCodeStudioGitRepoNone // Git would take its own folder for a bare repository
	}
	return rel, nil
}

func codeStudioGitRepoOf(r *http.Request) (string, error) {
	return codeStudioGitRepoPath(r.URL.Query().Get("repo"))
}

// gitBackendFor is backendFor for the repository a request names. Info().Root, Git and Exec
// of the result work in that repository; file operations keep the paths of the workspace.
// Every command checks first that the repository has its files in its own folder.
func (h *codeStudioHandlers) gitBackendFor(r *http.Request) (codeStudioBackend, error) {
	repo, err := codeStudioGitRepoOf(r)
	if err != nil {
		return nil, err
	}
	b, err := h.backendFor(r)
	if err != nil {
		return nil, err
	}
	return codeStudioGitRepoBackend{codeStudioBackend: b, repo: repo}, nil
}

// codeStudioGitRequestPath returns a path of a request relative to the repository it names.
// An absolute path is one of the workspace and has to lie in that repository.
func codeStudioGitRequestPath(r *http.Request, raw string) (string, error) {
	repo, err := codeStudioGitRepoOf(r)
	if err != nil {
		return "", err
	}
	rel, err := codeStudioGitAddPath(raw)
	if repo == "" {
		return rel, err
	}
	if err == nil && strings.HasPrefix(strings.ReplaceAll(raw, "\\", "/"), "/") {
		inside := false
		if rel, inside = strings.CutPrefix(rel, repo+"/"); !inside {
			err = errCodeStudioGitInvalidPath
		}
	}
	if err != nil {
		return "", errCodeStudioGitInvalidPath
	}
	return rel, nil
}

// writeCodeStudioGitPathError answers a refused path.
func writeCodeStudioGitPathError(w http.ResponseWriter, err error) {
	coded, ok := err.(*codeStudioRemoteError)
	if !ok {
		coded = errCodeStudioInvalidPath
	}
	writeCodeStudioRemoteError(w, coded)
}

// codeStudioGitVirtualPath returns the workspace path of a file in the repository of b.
func codeStudioGitVirtualPath(b codeStudioBackend, rel string) string {
	if repo := codeStudioGitRepoBelow(b); repo != "" {
		rel = repo + "/" + rel
	}
	return codeStudioWorkspaceRoot + "/" + rel
}

// codeStudioGitRepoBelow returns the folder of the repository of b, "" for the workspace itself.
func codeStudioGitRepoBelow(b codeStudioBackend) string {
	repo, _ := b.(codeStudioGitRepoBackend)
	return repo.repo
}

// codeStudioGitRepoBackend is a workspace seen from one of its repositories.
type codeStudioGitRepoBackend struct {
	codeStudioBackend
	repo   string // relative to the workspace, "" for the workspace itself
	create bool   // for git init: the folder must not be a repository yet
}

// codeStudioGitRepoScript goes into a repository below the root of the workspace and then runs
// the command, so the check costs no round trip of its own. "$1" is the root, "$2" the repository.
//
// cd -P resolves symbolic links, therefore a link cannot lead out of the workspace. The
// ceiling keeps Git from looking for a repository in the folders above, also when .git is
// damaged. A colon separates ceilings, so below a folder with one in its name Git itself
// has to say that this is the root.
var codeStudioGitRepoScript = codeStudioProgram(codeStudioGitCarried, `refuse() { echo "aurago-repo: $1"; exit 97; }
cd -P "$1" 2>/dev/null || refuse outside
root=${PWD%/}
if [ "$3" = create ]; then
  cd -P "$2" 2>/dev/null || refuse outside
else
  cd -P "$2" 2>/dev/null || refuse none
fi
case $PWD in "$root"/?*) ;; *) refuse outside ;; esac
if [ "$3" = create ]; then
  if [ -f .git ] || [ -L .git ]; then refuse exists; fi
elif [ ! -f .git ] && [ ! -e .git/HEAD ] && [ ! -L .git/HEAD ]; then
  refuse none
fi
GIT_CEILING_DIRECTORIES=${PWD%/*}/
export GIT_CEILING_DIRECTORIES
if [ "$3" = create ]; then
  if [ -e .git ] && ask_git rev-parse --git-dir >/dev/null 2>&1; then refuse exists; fi
else
  case $PWD in *:*) if [ -n "$(ask_git rev-parse --show-prefix 2>/dev/null)" ]; then refuse none; fi ;; esac
  AURAGO_ROOT=$root
  `+codeStudioGitOwnTree(".")+`fi
shift 3
exec "$@"`)

func (b codeStudioGitRepoBackend) Info() codeStudioWorkspaceInfo {
	info := b.codeStudioBackend.Info()
	info.Root = pathpkg.Join(info.Root, b.repo)
	return info
}

func (b codeStudioGitRepoBackend) allowedPrograms(string) string {
	return b.codeStudioBackend.allowedPrograms(b.repo)
}

// Exec runs argv in the repository. A folder that is not the root of one is an error and
// not a result, because many callers read a failed Git command as "nothing there".
func (b codeStudioGitRepoBackend) Exec(ctx context.Context, argv []string, vcwd string, stdin []byte, timeout time.Duration) (codeStudioExecResult, error) {
	if vcwd != "" {
		return b.codeStudioBackend.Exec(ctx, argv, vcwd, stdin, timeout)
	}
	result, err := b.codeStudioBackend.Exec(ctx, b.guarded(argv), "", stdin, timeout)
	if err == nil {
		err = b.refusal(result)
	}
	return result, err
}

func (b codeStudioGitRepoBackend) guarded(argv []string) []string {
	if b.repo == "" {
		return append([]string{"sh", "-c", codeStudioGitRootScript, "aurago-repo", b.Info().Root}, argv...)
	}
	mode := "use"
	if b.create {
		mode = "create"
	}
	return append([]string{"sh", "-c", codeStudioGitRepoScript, "aurago-repo", b.codeStudioBackend.Info().Root, b.Info().Root, mode}, argv...)
}

func (b codeStudioGitRepoBackend) refusal(result codeStudioExecResult) error {
	switch _, reason, _ := strings.Cut(result.Output, "aurago-repo: "); {
	case result.ExitCode == 97 && strings.HasPrefix(reason, "elsewhere"):
		return errCodeStudioGitElsewhere
	case b.repo == "": // a workspace without a repository is no error
	case result.ExitCode == 97 && strings.HasPrefix(reason, "outside"):
		return errCodeStudioGitRepoFolder
	case result.ExitCode == 97 && strings.HasPrefix(reason, "exists"):
		return errCodeStudioGitRepoExists
	case result.ExitCode == 97 && strings.HasPrefix(reason, "none"),
		// git diff (129) and git config --local have words of their own for it.
		(result.ExitCode == 128 || result.ExitCode == 129) && codeStudioGitNotRepository(result.Output),
		result.ExitCode == 128 && strings.Contains(result.Output, "only be used inside a git repository"):
		return errCodeStudioGitRepoNone
	}
	return nil
}

// Git pins English messages like the SSH backend does; they are parsed.
func (b codeStudioGitRepoBackend) Git(ctx context.Context, timeout time.Duration, args ...string) (codeStudioExecResult, error) {
	return b.Exec(ctx, codeStudioGitCommand(b, codeStudioGitEnglish, args...), "", nil, timeout)
}
