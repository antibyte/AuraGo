package server

import (
	"context"
	_ "embed"
	"slices"
	"strings"
)

// The one place that knows what is in the way of a change of the working tree: everything
// that is there, where the change writes, and that is not this same file in the index. Git
// itself refuses only for some of it, and replaces a file that it ignores without a word.

//go:embed code_studio_git_way.sh
var codeStudioGitWayScript string

var codeStudioGitWaySteps = codeStudioProgram(`settings="`+strings.Join(codeStudioGitSettings, " ")+`"`, codeStudioGitWayScript)

// codeStudioGitWay is a change of the working tree, in the words of code_studio_git_way.sh.
type codeStudioGitWay struct {
	writes []string
	// sides is for a merge of any kind. If one of them has renamed a folder, Git moves the new
	// files of the other one there, to names that no commit has.
	sides []string
	names []string // for "names - -" and "here - -" in writes
}

// codeStudioGitWayTo is the change to another commit. from can be "" for the time before the
// first commit.
func codeStudioGitWayTo(from, to string) codeStudioGitWay {
	return codeStudioGitWay{writes: []string{codeStudioGitDifference(from, to)}}
}

// codeStudioGitWayOf is a merge that brings the difference of two commits into HEAD.
func codeStudioGitWayOf(from, to string) codeStudioGitWay {
	return codeStudioGitWay{writes: []string{codeStudioGitDifference(from, to)},
		sides: []string{codeStudioGitDifference(from, to), codeStudioGitDifference(from, "HEAD")}}
}

func codeStudioGitDifference(from, to string) string {
	return "tree " + firstNonEmpty(from, "-") + " " + firstNonEmpty(to, "-")
}

// checkCodeStudioGitWay refuses a change if something is in its way. settings belong to the
// command that makes the change.
func checkCodeStudioGitWay(ctx context.Context, b codeStudioBackend, way codeStudioGitWay) (settings []string, err error) {
	found, settings, err := codeStudioGitInTheWay(ctx, b, way)
	if err == nil && len(found) > 0 {
		err = errCodeStudioGitInTheWay(found)
	}
	return settings, err
}

func errCodeStudioGitInTheWay(paths []string) error {
	return newCodeStudioGitFilesError("git_would_overwrite", "Files that are not in Git would be overwritten. Move them away first.", paths...)
}

// codeStudioGitInTheWay returns the files, sorted, from the top of the repository. A name with a
// slash at the end is a folder that Git does not look into.
func codeStudioGitInTheWay(ctx context.Context, b codeStudioBackend, way codeStudioGitWay) (found, settings []string, err error) {
	lists, err := lookCodeStudioGitWay(ctx, b, way.names, slices.Concat([]string{"way"}, way.writes, []string{"+"}, way.sides)...)
	if err != nil {
		return nil, nil, err
	}
	found = lists[""]
	if _, many := lists["many"]; many {
		// Nobody has looked where Git would move new files to, so they stay where they are.
		settings = []string{"-c", "merge.directoryRenames=false"}
	} else if moves := codeStudioGitMoves(lists["renames"]); len(moves) > 0 {
		added, err := lookCodeStudioGitWay(ctx, b, nil, append([]string{"new"}, way.sides...)...)
		if err != nil {
			return nil, nil, err
		}
		if names := moves.of(added["new"]); len(names) > 0 {
			if lists, err = lookCodeStudioGitWay(ctx, b, names, "way", "names - -", "+"); err != nil {
				return nil, nil, err
			}
			found = append(found, lists[""]...)
		}
	}
	if len(found) == 0 {
		return nil, settings, nil
	}
	slices.Sort(found)
	found, err = codeStudioGitWithoutOtherCase(ctx, b, slices.Compact(found))
	return found, settings, err
}

// codeStudioGitWithoutOtherCase leaves out what is a file of the index under a name with other
// capitals. It looks at the disk: core.ignorecase can be wrong after a repository has moved.
func codeStudioGitWithoutOtherCase(ctx context.Context, b codeStudioBackend, found []string) ([]string, error) {
	index, err := lookCodeStudioGitWay(ctx, b, nil, "index")
	if err != nil || len(index[""]) == 0 {
		return found, err
	}
	names := make(map[string]string, len(index[""]))
	for _, path := range index[""] {
		names[strings.ToLower(path)] = path
	}
	var pairs []string
	for _, path := range found {
		if name, ok := names[strings.ToLower(path)]; ok {
			pairs = append(pairs, path, name)
		}
	}
	if len(pairs) == 0 {
		return found, nil
	}
	same, err := lookCodeStudioGitWay(ctx, b, pairs, "same")
	if err != nil {
		return nil, err
	}
	return slices.DeleteFunc(found, func(path string) bool { return slices.Contains(same[""], path) }), nil
}

func lookCodeStudioGitWay(ctx context.Context, b codeStudioBackend, names []string, args ...string) (map[string][]string, error) {
	command := slices.Concat([]string{"sh", "-c", codeStudioGitWaySteps, "aurago-way", codeStudioGitHere(b)}, args)
	input := []byte(strings.Join(names, "\x00"))
	if len(names) > 0 {
		input = append(input, 0)
	}
	result, err := codeStudioGitRun(withCodeStudioExecLimit(ctx, codeStudioKeepNames), b, codeStudioGitReadEnv, codeStudioGitStdoutScript, input, codeStudioGitTimeout, command...)
	if err != nil {
		return nil, err
	}
	return parseCodeStudioGitLists(result)
}

// parseCodeStudioGitLists reads records of which one that begins with "//" names the list of
// those behind it.
func parseCodeStudioGitLists(result codeStudioExecResult) (map[string][]string, error) {
	if result.ExitCode != 0 {
		return nil, codeStudioGitFailure(result)
	}
	if len(result.Output) > codeStudioKeepNames {
		return nil, errCodeStudioGitTooLarge
	}
	lists, list := map[string][]string{}, ""
	for _, record := range strings.Split(strings.TrimSuffix(result.Output, "\x00"), "\x00") {
		if name, ok := strings.CutPrefix(record, "//"); ok {
			list, lists[name] = name, append([]string{}, lists[name]...)
		} else if record != "" {
			lists[list] = append(lists[list], record)
		}
	}
	if _, failed := lists["failed"]; failed {
		return nil, codeStudioGitFailure(codeStudioExecResult{ExitCode: 1, Output: "the changes of the working tree cannot be listed"})
	}
	return lists, nil
}

// codeStudioGitFolderMoves has the new names of every folder from which a side of a merge has
// moved a file, both with a slash at the end. Git takes the one that most files have moved to,
// and only if nothing is left in the old one. Here every possible one counts.
type codeStudioGitFolderMoves map[string][]string

// codeStudioGitMoves reads the output of git diff --name-status for renames.
func codeStudioGitMoves(renames []string) codeStudioGitFolderMoves {
	moves := codeStudioGitFolderMoves{}
	for i := 0; i+2 < len(renames); i += 3 {
		from, to := strings.Split(renames[i+1], "/"), strings.Split(renames[i+2], "/")
		from, to = from[:len(from)-1], to[:len(to)-1]
		for len(from) > 1 && len(to) > 0 && from[len(from)-1] == to[len(to)-1] { // old/x/y to new/x/y is old to new
			from, to = from[:len(from)-1], to[:len(to)-1]
		}
		if len(from) == 0 || slices.Equal(from, to) {
			continue // the top is never renamed, and a file can have a new name in its folder
		}
		old, target := strings.Join(from, "/")+"/", strings.Join(append(slices.Clone(to), ""), "/")
		if !slices.Contains(moves[old], target) {
			moves[old] = append(moves[old], target)
		}
	}
	return moves
}

// of returns the names that new files would get.
func (m codeStudioGitFolderMoves) of(added []string) (names []string) {
	for _, path := range added {
		for i := range path {
			if path[i] == '/' {
				for _, target := range m[path[:i+1]] {
					names = append(names, target+path[i+1:])
				}
			}
		}
	}
	return names
}
