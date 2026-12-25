package server

import (
	"context"
	"net/http"
	"slices"
	"strconv"
	"strings"
)

// List of the repositories in a workspace.

const (
	// codeStudioGitRepositoryLimit is how many repositories below the root are listed.
	codeStudioGitRepositoryLimit = 100
	// codeStudioGitRepositoryDepth is how many folders deep a repository may lie.
	codeStudioGitRepositoryDepth = 5
)

type codeStudioGitRepository struct {
	Path     string `json:"path"` // relative to the workspace, "" for its root
	Branch   string `json:"branch"`
	Head     string `json:"head"` // "" before the first commit
	Detached bool   `json:"detached"`
}

// codeStudioGitRepositoriesScript walks the folders once and asks Git about every folder
// with a .git entry. "$1" is the root, "$2" the limit, "$3" the depth of the entries.
//
// find never follows a symbolic link. It does not enter folders of dependencies and build
// results, which hold most of the files of a workspace; a project in the root may still
// have such a name. Names with a line break are left out, no request could name them. A
// .git that is no repository is skipped, and like in codeStudioGitRepoScript Git must not
// answer for a folder above. One that Git refuses for another reason (foreign owner) stays
// in the list, because its routes can tell the user why.
var codeStudioGitRepositoriesScript = codeStudioGitShell + `cd -P "$1" || exit 1
command -v git >/dev/null || exit 127
command -v find >/dev/null || { echo "find is not installed"; exit 1; }
max=$2 depth=$3 root=${PWD%/} nl='
'
exec 2>/dev/null
show() {
  if names=$(ask_git -C "$2" rev-parse HEAD --symbolic-full-name HEAD); then
    head=${names%%"$nl"*} ref=${names#*"$nl"}
  else
    case "$(ask_git -C "$2" rev-parse --git-dir 2>&1)" in *"not a git repository"*) return ;; esac
    head= ref=$(ask_git -C "$2" symbolic-ref --quiet HEAD)
  fi
  case $1 in *:*) if [ -n "$(ask_git -C "$2" rev-parse --show-prefix)" ]; then return; fi ;; esac
  printf 'repo\000%s\000%s\000%s\000' "$1" "$ref" "$head"
}
show "" "$root/"
skip="node_modules bower_components vendor venv .venv .tox site-packages __pycache__ target dist build out
  .next .nuxt .cache .local .cargo .rustup .gradle .m2 .npm .nvm .terraform"
set -- -path ./.git -o -name "*$nl*"
for name in $skip; do set -- "$@" -o -name "$name"; done
{
  for name in $skip; do
    if [ ! -L "$name" ] && [ -e "$name/.git" ]; then echo "./$name/.git"; fi
  done
  find . -maxdepth "$depth" \( "$@" \) -prune -o -name .git -prune -print
} | sort | {
  count=0
  while IFS= read -r entry; do
    count=$((count + 1))
    if [ "$count" -gt "$max" ]; then printf 'more\000'; break; fi
    entry=${entry#./}
    entry=${entry%/.git}
    GIT_CEILING_DIRECTORIES=$root/
    case $entry in */*) GIT_CEILING_DIRECTORIES=$root/${entry%/*}/ ;; esac
    export GIT_CEILING_DIRECTORIES
    show "$entry" "$root/$entry"
  done
}
exit 0`

// handleGitRepositories is GET /api/code-studio/git/repositories.
func (h codeStudioHandlers) handleGitRepositories(w http.ResponseWriter, r *http.Request) {
	if !h.permit(w, r, http.MethodGet, desktopScopeRead, desktopRead) {
		return
	}
	b, err := h.backendFor(r)
	var repositories []codeStudioGitRepository
	truncated := false
	if err == nil {
		repositories, truncated, err = codeStudioGitRepositories(r.Context(), b, codeStudioGitRepositoryLimit)
	}
	if err != nil {
		h.writeGitError(w, r, err)
		return
	}
	writeJSON(w, map[string]any{"status": "ok", "repositories": repositories, "truncated": truncated})
}

// codeStudioGitRepositories lists the root, when Git works there, and up to limit others.
func codeStudioGitRepositories(ctx context.Context, b codeStudioBackend, limit int) ([]codeStudioGitRepository, bool, error) {
	result, err := codeStudioGitRunReading(ctx, b, codeStudioGitRepositoriesScript, nil, codeStudioGitTimeout,
		b.Info().Root, strconv.Itoa(limit), strconv.Itoa(codeStudioGitRepositoryDepth+1))
	if err != nil {
		return nil, false, err
	}
	if result.ExitCode != 0 {
		return nil, false, codeStudioGitFailure(result)
	}
	repositories, truncated := parseCodeStudioGitRepositories(result.Output)
	return repositories, truncated, nil
}

func parseCodeStudioGitRepositories(output string) ([]codeStudioGitRepository, bool) {
	repositories, truncated := []codeStudioGitRepository{}, false
	fields := strings.Split(output, "\x00")
	for i := 0; i < len(fields); i++ {
		if fields[i] == "more" {
			truncated = true
		}
		if fields[i] != "repo" || i+3 >= len(fields) {
			continue
		}
		path, ref, head := fields[i+1], fields[i+2], fields[i+3]
		i += 3
		// A name that no request may use would only lead to an error.
		if rel, err := codeStudioGitRepoPath(path); err != nil || rel != path {
			continue
		}
		repositories = append(repositories, codeStudioGitRepository{Path: path, Branch: strings.TrimPrefix(ref, "refs/heads/"), Head: head})
		if last := &repositories[len(repositories)-1]; ref == "HEAD" {
			last.Branch, last.Detached = "", true
		}
	}
	slices.SortFunc(repositories, func(a, b codeStudioGitRepository) int { return strings.Compare(a.Path, b.Path) })
	return repositories, truncated
}
