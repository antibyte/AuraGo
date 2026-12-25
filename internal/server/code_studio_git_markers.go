package server

import (
	"context"
	"net/http"
	"strings"
)

// codeStudioGitMarkersScript names the files with the marks of a conflict that a commit would
// take, while a merge or the like waits. $1 is the root. With "files" as $2 it looks into the
// files whose conflict is open, otherwise at what is staged of those that had one: the index
// remembers them after git add.
const codeStudioGitMarkersScript = `cd "$1" || exit 1
exec 3>&1
ours() { git $settings --literal-pathspecs "$@" || printf "//failed\000" >&3; }
cd "./$(ours rev-parse --show-cdup)" || exit 1
dir=$(ours rev-parse --git-dir) waits=
for name in MERGE_HEAD CHERRY_PICK_HEAD REVERT_HEAD rebase-merge rebase-apply; do
  if [ -e "$dir/$name" ]; then waits=1; fi
done
if [ -z "$waits" ]; then exit 0; fi
tab=$(printf "\t") list=--resolve-undo from=--cached
if [ "$2" = files ]; then list=--unmerged from=; fi
export settings tab from
ours ls-files $list -z | xargs -0 sh -c 'last=
  for one do
    one=${one#*"$tab"}
    if [ "$one" != "$last" ]; then printf "%s\000" "$one"; fi
    last=$one
  done' sh | ours check-attr -z --stdin conflict-marker-size | xargs -0 -n 3 sh -c 'if [ $# -lt 3 ]; then exit; fi
  size=$3
  case $size in "" | *[!0-9]* | ????*) size=7 ;; esac
  if [ "$size" -lt 1 ] || [ "$size" -gt 200 ]; then size=7; fi
  git $settings --literal-pathspecs grep $from -q -I -E --no-recurse-submodules -e "^(<{$size}|>{$size}|[|]{$size})([[:space:]]|\$)" -- "$1"
  case $? in 0) printf "%s\000" "$1" ;; 1) ;; *) printf "//failed\000" ;; esac' sh
exit 0`

var codeStudioGitMarkers = codeStudioProgram(`settings="`+strings.Join(codeStudioGitSettings, " ")+`"`, codeStudioGitMarkersScript)

// codeStudioGitFilesError is an answer that names the files it is about.
type codeStudioGitFilesError struct {
	*codeStudioRemoteError
	files codeStudioNamed // from the root of the repository
}

func (e *codeStudioGitFilesError) Unwrap() error { return e.codeStudioRemoteError }

func newCodeStudioGitFilesError(code, message string, paths ...string) *codeStudioGitFilesError {
	refusal := &codeStudioGitFilesError{codeStudioRemoteError: &codeStudioRemoteError{Status: http.StatusConflict, Code: code, Message: message},
		files: codeStudioNamed{Paths: []string{}}}
	for _, path := range paths {
		refusal.files.add(path)
	}
	return refusal
}

// checkCodeStudioGitMarkers refuses a commit of files whose conflict is not really solved. from
// is "files" before the command puts them into the index, "staged" for what is there.
func checkCodeStudioGitMarkers(ctx context.Context, b codeStudioBackend, from string) error {
	result, err := codeStudioGitRun(withCodeStudioExecLimit(ctx, codeStudioKeepNames), b, codeStudioGitReadEnv, codeStudioGitStdoutScript, nil, codeStudioGitTimeout,
		"sh", "-c", codeStudioGitMarkers, "aurago-marks", codeStudioGitHere(b), from)
	if err != nil {
		return err
	}
	lists, err := parseCodeStudioGitLists(result)
	if err == nil && len(lists[""]) > 0 {
		err = newCodeStudioGitFilesError("git_conflict_markers", "These files still contain conflict markers.", lists[""]...)
	}
	return err
}
