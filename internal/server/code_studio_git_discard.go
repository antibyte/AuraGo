package server

import (
	"errors"
	"net/http"
	pathpkg "path"
	"slices"
	"strconv"
	"strings"
)

// codeStudioGitDiscardScript tells in one round trip what a discard of paths does: their
// status, all untracked files in depth, and the files Git was told to take for unchanged,
// which it replaces without showing them in the status. Each of the three lists ends with
// an empty record; "/" in the second one means that Git could not make it.
var codeStudioGitDiscardScript = codeStudioGitLook + `root=$3
shift ` + strconv.Itoa(len(codeStudioGitIn(""))) + `
run() { ask_git -C "$root" --literal-pathspecs "$@"; }
ask_programs "$root"
exec 3>&1
err=$(look_last ask_git -C "$root" --literal-pathspecs status --porcelain=v2 -z -- "$@" 2>&1 >&3 3>&-) || { code=$?; printf '%s' "$err"; exit "$code"; }
printf 'prefix=%s\000\000' "$(run rev-parse --show-prefix 2>/dev/null)"
run ls-files -o --exclude-standard -z -- "$@" 2>/dev/null || printf '/\000'
printf '\000'
run ls-files -v -z -- "$@" 2>/dev/null | tr '\000\n' '\n\001' | grep '^[a-z]' | tr '\n\001' '\000\n'
printf '\000'`

// handleGitDiscard is POST /api/code-studio/git/discard: paths go back to their state in
// the index, untracked ones are deleted. The contents go into the local history first.
func (h codeStudioHandlers) handleGitDiscard(w http.ResponseWriter, r *http.Request) {
	rels, b, ok := h.gitPathsRequest(w, r)
	if !ok {
		return
	}
	listed, err := codeStudioGitLooking(withCodeStudioExecLimit(r.Context(), codeStudioKeepNames), b, codeStudioGitDiscardScript, rels...)
	if err != nil {
		writeCodeStudioOpError(w, err)
		return
	}
	if listed.ExitCode != 0 {
		h.writeGitError(w, r, codeStudioGitFailure(listed))
		return
	}
	steps, lost, complete := planCodeStudioGitDiscard(listed.Output, rels)
	if !complete {
		h.reportNotKept(errors.New("git did not list all files of a discard"))
	}
	if gone, prefix := codeStudioGitGone(listed.Output); len(gone) > 0 {
		// Something else can stand in the place of a file that comes back. What the request itself
		// discards goes first.
		found, _, err := codeStudioGitInTheWay(r.Context(), b, codeStudioGitWay{writes: []string{"names - -"}, names: gone})
		found = slices.DeleteFunc(found, func(path string) bool { return slices.Contains(lost, strings.TrimPrefix(path, prefix)) })
		if err == nil && len(found) > 0 {
			err = errCodeStudioGitInTheWay(found)
		}
		if err != nil {
			h.writeGitOperationError(w, r, err)
			return
		}
	}
	folder := strings.TrimSuffix(codeStudioGitVirtualPath(b, ""), "/")
	removal := h.keepCodeStudioFiles(r.Context(), b, lost, folder, pathpkg.Dir(realCodeStudioPath(r.Context(), b, folder+"/.git")))
	if !h.gitSteps(w, r, b, steps) {
		return
	}
	virtual := make([]string, len(rels))
	for i, rel := range rels {
		virtual[i] = codeStudioGitVirtualPath(b, rel)
	}
	h.notifyWorkspaceChange(b.Info().ID, virtual...)
	writeJSON(w, removal.answer(r.Context(), false).in(map[string]any{"status": "ok"}))
}

// codeStudioGitGone returns the files that Git misses, from the output of
// codeStudioGitDiscardScript, and those of which it does not say so, whether they are there or not. They begin at the top of the repository, the workspace at prefix.
// A repository in the place of a file is another type of it, and just as much in the way.
func codeStudioGitGone(output string) (gone []string, prefix string) {
	status, rest, _ := cutCodeStudioRecords(output)
	for i := 0; i < len(status); i++ {
		prefix, _ = strings.CutPrefix(status[i], "prefix=")
		count := map[byte]int{'1': 9, '2': 10}[status[i][0]]
		fields := strings.SplitN(status[i], " ", max(count, 1))
		if count > 0 && len(fields) == count && (strings.HasSuffix(fields[1], "D") || strings.HasSuffix(fields[1], "T")) {
			gone = append(gone, fields[count-1])
		}
		if count == 10 {
			i++ // the name before the rename
		}
	}
	_, rest, _ = cutCodeStudioRecords(rest)
	assumed, _, _ := cutCodeStudioRecords(rest)
	for _, entry := range assumed {
		if name, ok := strings.CutPrefix(entry, "h "); ok {
			gone = append(gone, prefix+name)
		}
	}
	return gone, prefix
}

// planCodeStudioGitDiscard reads the output of codeStudioGitDiscardScript. The server
// decides itself which paths are untracked: only those are deleted with git clean; every
// other path is restored from the index. lost names the files whose content that removes.
func planCodeStudioGitDiscard(output string, rels []string) (steps [][]string, lost []string, complete bool) {
	status, rest, _ := cutCodeStudioRecords(output)
	others, rest, listed := cutCodeStudioRecords(rest)
	assumed, _, complete := cutCodeStudioRecords(rest)

	// Git names the paths of the status from the top of the repository, which can be above
	// the workspace.
	prefix := ""
	if len(status) > 0 {
		prefix, _ = strings.CutPrefix(status[len(status)-1], "prefix=")
	}
	untracked := map[string]bool{} // true for a folder
	for i := 0; i < len(status); i++ {
		// 1 XY sub mH mI mW hH hI path, 2 with a score before the path, u with a third stage.
		count := map[byte]int{'1': 9, '2': 10, 'u': 11, '?': 2}[status[i][0]]
		fields := strings.SplitN(status[i], " ", max(count, 1))
		if count == 0 || len(fields) != count {
			continue
		}
		path, mode := strings.TrimPrefix(fields[count-1], prefix), ""
		switch fields[0] {
		case "?":
			untracked[strings.TrimSuffix(path, "/")] = strings.HasSuffix(path, "/")
			continue
		case "2":
			i++ // the path before the rename follows as a record of its own
			mode = fields[5]
		case "1":
			mode = fields[5]
		case "u":
			mode = fields[6]
		}
		// A deleted file has no content to lose, and Git does not touch what is in a submodule.
		if !strings.HasSuffix(fields[1], ".") && mode != "000000" && strings.HasPrefix(fields[2], "N") {
			lost = append(lost, path)
		}
	}
	for _, entry := range assumed {
		if len(entry) > 2 {
			lost = append(lost, entry[2:])
		}
	}

	var files, dirs, tracked []string
	for _, rel := range rels {
		isDir, isUntracked := untracked[rel]
		switch {
		case isUntracked && isDir:
			dirs = append(dirs, rel)
		case isUntracked:
			files = append(files, rel)
		default:
			tracked = append(tracked, rel)
		}
	}
	lost = append(lost, files...)
	emptied := map[string]bool{}
	for _, dir := range dirs {
		emptied[dir] = true
	}
	for _, path := range others {
		switch {
		case path == "/":
			listed = false
		case strings.HasSuffix(path, "/"): // a repository of its own, which git clean leaves alone
		default:
			for dir := pathpkg.Dir(path); dir != "."; dir = pathpkg.Dir(dir) {
				if emptied[dir] {
					lost = append(lost, path)
					break
				}
			}
		}
	}
	if !listed && len(dirs) > 0 {
		lost, complete = append(lost, dirs...), false // counts as not kept
	}

	if len(files) > 0 {
		steps = append(steps, append([]string{"clean", "-f", "-q", "--"}, files...))
	}
	if len(dirs) > 0 {
		steps = append(steps, append([]string{"clean", "-f", "-q", "-d", "--"}, dirs...))
	}
	if len(tracked) > 0 {
		steps = append(steps, append([]string{"restore", "--worktree", "--"}, tracked...))
	}
	return steps, lost, complete
}
