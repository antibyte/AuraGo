package server

import (
	"context"
	_ "embed"
	pathpkg "path"
	"regexp"
	"slices"
	"strings"
)

// A reset at the end of an operation throws away what is only in the index or on the disk:
// resolved conflicts and what somebody has changed since the operation has begun.

//go:embed code_studio_git_risk.sh
var codeStudioGitRiskScript string

// codeStudioGitInTheWayOf finds the names in the words of Git.
var codeStudioGitInTheWayOf = regexp.MustCompile(`(?m)^(?:\t(.+)|error: Entry '(.+)' not uptodate\. Cannot merge\.|error: Untracked working tree file '(.+)' would be .+)$`)

// codeStudioGitChangeFailure is codeStudioGitFailure for a change of the whole working tree:
// it knows the files that Git has named.
func codeStudioGitChangeFailure(result codeStudioExecResult) error {
	failure := codeStudioGitFailure(result)
	if codeStudioAnswerTo(failure).Code != "git_would_overwrite" {
		return failure
	}
	overwrite := newCodeStudioGitFilesError("git_would_overwrite", "Local changes would be overwritten. Commit or stash them first.")
	for _, found := range codeStudioGitInTheWayOf.FindAllStringSubmatch(result.Output, -1) {
		overwrite.files.add(firstNonEmpty(found[1], found[2], found[3]))
	}
	return overwrite
}

// codeStudioGitLosses is what a reset to a commit takes away.
type codeStudioGitLosses struct {
	removal *codeStudioRemoval // nil if there is nothing
	// changed has the files that somebody has changed since the operation has begun and that
	// the reset writes. For them Git refuses it, unless it is a hard one.
	changed []string
}

// keepCodeStudioGitLosses puts contents into the local history that a reset to a commit
// removes, unless they are in the commit other or in HEAD. hard is for a reset that also
// takes changes away that are not in the index.
func (h codeStudioHandlers) keepCodeStudioGitLosses(ctx context.Context, b codeStudioBackend, other, to string, hard bool) (losses codeStudioGitLosses, err error) {
	command := slices.Concat(codeStudioGitAllowed(b), []string{"sh", "-c", codeStudioGitLook + codeStudioProgram(codeStudioGitRiskScript), "aurago-risk", other, to}, codeStudioGitIn(codeStudioGitHere(b)))
	result, err := codeStudioGitRun(withCodeStudioExecLimit(ctx, codeStudioKeepNames), b, codeStudioGitReadEnv, codeStudioGitStdoutScript, nil, codeStudioGitTimeout, command...)
	if err != nil {
		return losses, err
	}
	lists, err := parseCodeStudioGitLists(result)
	if err != nil {
		return losses, err
	}
	way := codeStudioGitWay{writes: []string{"index " + to + " -"}}
	if hard { // it brings missing files back, and what stands in the place of one goes
		way.writes, way.names = append(way.writes, "names - -"), lists["gone"]
	}
	if losses.changed, _, err = codeStudioGitInTheWay(ctx, b, way); err != nil {
		return losses, err
	}
	set := func(paths []string) map[string]bool {
		of := make(map[string]bool, len(paths))
		for _, path := range paths {
			of[path] = true
		}
		return of
	}
	lost, different, reset := set(lists["unmerged"]), set(lists["different"]), set(lists["reset"])
	for _, path := range lists["staged"] {
		if other == "" || different[path] {
			lost[path] = true
		}
	}
	for _, path := range lists["edited"] {
		if hard || reset[path] {
			losses.changed = append(losses.changed, path)
		}
	}
	for _, path := range losses.changed {
		lost[path] = true
	}
	if len(lost) == 0 {
		return losses, nil
	}
	paths := make([]string, 0, len(lost))
	for path := range lost {
		paths = append(paths, path)
	}
	slices.Sort(paths)
	folder := strings.TrimSuffix(codeStudioGitVirtualPath(b, ""), "/")
	losses.removal = h.keepCodeStudioFiles(ctx, b, paths, folder, pathpkg.Dir(realCodeStudioPath(ctx, b, folder+"/.git")))
	return losses, nil
}

// giveUp makes the way free for the reset. What is not safe in the history stays: the user
// has to decide about it.
func (l codeStudioGitLosses) giveUp(ctx context.Context, b codeStudioBackend, hard bool) error {
	if len(l.changed) == 0 {
		return nil
	}
	// Not promised: a history that is slow today. The next try finds the contents in it.
	safe, unsafe := l.removal.promised(), []string{}
	for _, path := range l.changed {
		if _, kept := safe[path]; !kept {
			unsafe = append(unsafe, path)
		}
	}
	if len(unsafe) > 0 {
		return newCodeStudioGitFilesError("git_would_overwrite", "These files have changed since the operation began, and the local history cannot keep them. "+
			"Copy what you still need, then discard the changes in them or move the files away, and try again.", unsafe...)
	}
	if hard {
		return nil
	}
	// Git refuses to touch a file that is not like the index, and resets one that is.
	names := []byte(strings.Join(l.changed, "\x00") + "\x00")
	result, err := codeStudioGitRun(ctx, b, nil, `exec xargs -0 "$@"`, names, codeStudioGitTimeout, codeStudioGitArgv(b, "add", "-f", "--")...)
	if err == nil && result.ExitCode != 0 {
		err = codeStudioGitFailure(result)
	}
	return err
}
