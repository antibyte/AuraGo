package server

import (
	"context"
	"crypto/rand"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"
)

// codeStudioGitPullScript fetches a branch and prints its commit. FETCH_HEAD can be that of
// another fetch, for example in the terminal, and not every branch has a ref that follows it.
// So the commit has a name of its own for as long as this takes.
//
//	$1 the root, $2 the branch of the remote, $3 the name, $4 names that begin with a lower
//	number are left over from a server that was stopped, $5... git fetch with the remote
const codeStudioGitPullScript = `root=$1 branch=$2 name=$3 left=$4
shift 4
ours() { ask_git -C "$root" "$@" 2>/dev/null; }
ours for-each-ref "--format=%(refname)" refs/aurago/pull | while IFS= read -r one; do
  time=${one##*/}
  if [ "${time%%-*}" -lt "$left" ] 2>/dev/null; then ours update-ref -d "$one"; fi
done
said=$("$@" "+$branch:$name" 2>&1)
code=$?
commit=$(ours rev-parse --verify --quiet "$name^{commit}")
ours update-ref -d "$name"
if [ "$code" -ne 0 ]; then
  printf "%s" "$said"
  exit "$code"
fi
printf "%s" "$commit"`

var codeStudioGitPull = codeStudioProgram(codeStudioGitShell, codeStudioGitPullScript)

// fetchCodeStudioGitPull returns the commit that the remote has for branch, or a code for
// codeStudioGitSyncError.
func fetchCodeStudioGitPull(ctx context.Context, b codeStudioBackend, remote, branch string) (commit, failure string) {
	now := time.Now()
	name := fmt.Sprintf("refs/aurago/pull/%d-%s", now.Unix(), strings.ToLower(rand.Text()))
	fetch := codeStudioGitArgv(b, append(codeStudioGitRemoteSettings(remote), "fetch", "--no-recurse-submodules", "--", remote)...)
	args := slices.Concat([]string{codeStudioGitHere(b), branch, name, strconv.FormatInt(now.Add(-time.Hour).Unix(), 10)}, fetch)
	result, err := codeStudioGitRun(ctx, b, codeStudioGitRemoteEnv, codeStudioGitPull, nil, codeStudioGitRemoteTime, args...)
	if err != nil { // the script may have been ended before it removed the name
		_, _ = b.Git(context.WithoutCancel(ctx), codeStudioGitTimeout, "update-ref", "-d", name)
	}
	if commit = strings.TrimSpace(result.Output); err == nil && result.ExitCode == 0 && codeStudioGitObjectPattern.MatchString(commit) {
		return commit, ""
	}
	return "", codeStudioGitRemoteFailure(result.Output)
}
