package server

import (
	"context"
	_ "embed"
	"net/http"
	pathpkg "path"
	"slices"
	"strings"
)

// Changes of the whole working tree and what is only there: Git itself protects files that
// it knows and those that it finds unexpectedly, but it replaces a file without a word when
// it is one of those it ignores, and giving up an operation throws resolved conflicts away.

//go:embed code_studio_git_risk.sh
var codeStudioGitRiskScript string

// codeStudioGitOverwrite refuses a change because of files that it would replace.
type codeStudioGitOverwrite struct {
	*codeStudioRemoteError
	files codeStudioNamed // from the root of the repository
}

func (e *codeStudioGitOverwrite) Unwrap() error { return e.codeStudioRemoteError }

func newCodeStudioGitOverwrite(message string) *codeStudioGitOverwrite {
	return &codeStudioGitOverwrite{codeStudioRemoteError: &codeStudioRemoteError{Status: http.StatusConflict, Code: "git_would_overwrite", Message: message},
		files: codeStudioNamed{Paths: []string{}}}
}

// codeStudioGitChangeFailure is codeStudioGitFailure for a change of the whole working tree:
// it knows the files that Git has named.
func codeStudioGitChangeFailure(result codeStudioExecResult) error {
	failure := codeStudioGitFailure(result)
	if codeStudioAnswerTo(failure).Code != "git_would_overwrite" {
		return failure
	}
	overwrite := newCodeStudioGitOverwrite("Local changes would be overwritten. Commit or stash them first.")
	for line := range strings.Lines(result.Output) {
		if name, ok := strings.CutPrefix(line, "\t"); ok {
			overwrite.files.add(strings.TrimSuffix(name, "\n"))
		}
	}
	return overwrite
}

func codeStudioGitRisk(ctx context.Context, b codeStudioBackend, args ...string) (map[string][]string, error) {
	command := slices.Concat(codeStudioGitAllowed(b), []string{"sh", "-c", codeStudioGitLook + codeStudioProgram(codeStudioGitRiskScript), "aurago-risk"}, args, codeStudioGitIn(b.Info().Root))
	result, err := codeStudioGitRun(withCodeStudioExecLimit(ctx, codeStudioKeepNames), b, codeStudioGitReadEnv, codeStudioGitStdoutScript, nil, codeStudioGitTimeout, command...)
	if err != nil {
		return nil, err
	}
	if result.ExitCode != 0 {
		return nil, codeStudioGitFailure(result)
	}
	if len(result.Output) > codeStudioKeepNames {
		return nil, errCodeStudioGitTooLarge
	}
	lists, list := map[string][]string{}, ""
	for _, record := range strings.Split(strings.TrimSuffix(result.Output, "\x00"), "\x00") {
		if name, ok := strings.CutPrefix(record, "//"); ok {
			list, lists[name] = name, []string{}
		} else if record != "" {
			lists[list] = append(lists[list], record)
		}
	}
	if _, failed := lists["failed"]; failed {
		return nil, codeStudioGitFailure(codeStudioExecResult{ExitCode: 1, Output: "the changes of the working tree cannot be listed"})
	}
	return lists, nil
}

// checkCodeStudioGitWay refuses a change of the working tree from one commit to another one
// if a file that Git does not track is in its way. from can be "" for the time before the
// first commit. replays is for a rebase, which makes every commit of from anew.
func checkCodeStudioGitWay(ctx context.Context, b codeStudioBackend, from, to string, replays bool) error {
	mode := ""
	if replays {
		mode = "steps"
	}
	lists, err := codeStudioGitRisk(ctx, b, "way", from, to, mode)
	if err != nil || len(lists["untracked"]) == 0 {
		return err
	}
	slices.Sort(lists["untracked"])
	overwrite := newCodeStudioGitOverwrite("Files that are not in Git would be overwritten. Move them away first.")
	for _, path := range slices.Compact(lists["untracked"]) {
		overwrite.files.add(path)
	}
	return overwrite
}

// keepCodeStudioGitLosses puts contents into the local history that a reset to a commit
// removes, unless they are in the commit other or in HEAD. hard is for a reset that also
// takes changes away that are not in the index.
func (h codeStudioHandlers) keepCodeStudioGitLosses(ctx context.Context, b codeStudioBackend, other, to string, hard bool) (*codeStudioRemoval, error) {
	mode := ""
	if hard {
		mode = "hard"
	}
	lists, err := codeStudioGitRisk(ctx, b, "lost", other, to, mode)
	if err != nil {
		return nil, err
	}
	lost, different := map[string]bool{}, map[string]bool{}
	for _, path := range lists["different"] {
		different[path] = true
	}
	for _, path := range lists["staged"] {
		if other == "" || different[path] {
			lost[path] = true
		}
	}
	for _, path := range slices.Concat(lists["unmerged"], lists["edited"], lists["untracked"]) {
		lost[path] = true
	}
	if len(lost) == 0 {
		return nil, nil
	}
	paths := make([]string, 0, len(lost))
	for path := range lost {
		paths = append(paths, path)
	}
	slices.Sort(paths)
	folder := strings.TrimSuffix(codeStudioGitVirtualPath(b, ""), "/")
	return h.keepCodeStudioFiles(ctx, b, paths, folder, pathpkg.Dir(realCodeStudioPath(ctx, b, folder+"/.git"))), nil
}
