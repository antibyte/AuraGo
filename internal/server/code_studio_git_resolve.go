package server

import (
	"context"
	"net/http"
	"strconv"
	"strings"
)

// Conflict resolution of one file.

// handleGitResolve is POST /api/code-studio/git/resolve: mark the edited file as resolved,
// take one side completely, or delete the file. The last two remove what is in the
// workspace, so its content goes into the local history first.
func (h codeStudioHandlers) handleGitResolve(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Path   string `json:"path"`
		Action string `json:"action"`
	}
	if !h.gitPost(w, r, &body) {
		return
	}
	rel, ok := h.gitPath(w, r, body.Path)
	if !ok {
		return
	}
	switch body.Action {
	case "mark", "ours", "theirs", "delete":
	default:
		h.writeGitError(w, r, codeStudioGitError(http.StatusBadRequest, "invalid_request", "action must be mark, ours, theirs or delete."))
		return
	}
	b, err := h.gitBackendFor(r)
	if err != nil {
		h.writeGitError(w, r, err)
		return
	}
	var removal *codeStudioRemoval
	changed, err := codeStudioGitResolve(r.Context(), b, rel, body.Action, func() {
		removal = h.keepCodeStudioPath(r.Context(), b, rel)
	})
	if changed {
		h.notifyWorkspaceChange(b.Info().ID, codeStudioGitVirtualPath(b, rel))
	}
	remaining := 0
	if err == nil {
		remaining, err = codeStudioGitConflicts(r.Context(), b)
	}
	if err != nil {
		h.writeGitOperationError(w, r, err)
		return
	}
	writeJSON(w, removal.answer(r.Context(), false).in(map[string]any{"status": "ok", "path": rel, "remaining": remaining}))
}

// codeStudioGitResolve reports whether the file in the workspace can have changed, also
// when a later step failed. It calls keep right before the content of the file goes.
func codeStudioGitResolve(ctx context.Context, b codeStudioBackend, rel, action string, keep func()) (changed bool, err error) {
	entries, err := codeStudioGitIndexEntries(ctx, b, rel)
	if err != nil {
		return false, err
	}
	stages := map[int]bool{}
	submodule := false
	for _, entry := range entries {
		stages[entry.Stage] = true
		submodule = submodule || entry.Mode == codeStudioGitModeSubmodule
	}
	if len(entries) == 0 || stages[0] {
		return false, codeStudioGitError(http.StatusConflict, "git_not_conflicted", "This file has no conflict anymore.")
	}
	// Checking out or deleting a submodule can lose work inside it.
	if submodule && action != "mark" {
		return false, errCodeStudioGitSpecialFile
	}
	if action == "ours" && !stages[2] || action == "theirs" && !stages[3] {
		return false, codeStudioGitError(http.StatusConflict, "git_stage_missing", "This side deleted the file.")
	}
	run := func(args ...string) error {
		result, err := codeStudioGitOutput(ctx, b, nil, codeStudioGitTimeout, args...)
		if err == nil && result.ExitCode != 0 {
			err = codeStudioGitFailure(result)
		}
		return err
	}
	switch action {
	case "delete":
		keep()
		return true, run("rm", "-f", "-q", "--", rel)
	case "mark":
		if err := codeStudioGitCheckResolved(ctx, b, rel); err != nil {
			return false, err
		}
		return false, run("add", "--", rel)
	}
	if _, err := checkCodeStudioGitWay(ctx, b, codeStudioGitWay{writes: []string{"here - -"}, names: []string{rel}}); err != nil {
		return false, err
	}
	keep()
	if err := run("checkout", "--"+action, "--", rel); err != nil {
		return true, err
	}
	return true, run("add", "--", rel)
}

// codeStudioGitCheckResolved refuses a file that is gone or still holds conflict markers.
// Git searches the file in place, so its size does not matter and nothing is transferred.
func codeStudioGitCheckResolved(ctx context.Context, b codeStudioBackend, rel string) error {
	gone, err := codeStudioGitRead(ctx, b, codeStudioGitTimeout, "ls-files", "-d", "-z", "--", rel)
	if err != nil {
		return err
	}
	if gone != "" {
		return codeStudioGitError(http.StatusConflict, "git_file_missing", "The file does not exist anymore. Delete it or take one side.")
	}
	attributes, err := codeStudioGitAttributes(ctx, b, rel, "conflict-marker-size")
	if err != nil {
		return err
	}
	size, err := strconv.Atoi(attributes["conflict-marker-size"])
	if err != nil || size < 1 || size > 200 {
		size = 7
	}
	// Not "=======": that is also how headings are underlined.
	pattern := "^(" + strings.Repeat("<", size) + "|" + strings.Repeat(">", size) + "|" + strings.Repeat("[|]", size) + ")([[:space:]]|$)"
	result, err := codeStudioGitOutput(ctx, b, nil, codeStudioGitTimeout, "grep", "-q", "-I", "-E", "--no-recurse-submodules", "-e", pattern, "--", rel)
	if err != nil {
		return err
	}
	switch result.ExitCode {
	case 0:
		return codeStudioGitError(http.StatusConflict, "git_conflict_markers", "The file still contains conflict markers.")
	case 1:
		return nil
	}
	return codeStudioGitFailure(result)
}

// codeStudioGitConflicts counts the files that are still in conflict.
func codeStudioGitConflicts(ctx context.Context, b codeStudioBackend) (int, error) {
	output, err := codeStudioGitRead(ctx, b, codeStudioGitTimeout, "ls-files", "-u", "-z")
	if err != nil {
		return 0, err
	}
	paths := map[string]bool{}
	for _, record := range strings.Split(output, "\x00") {
		if _, path, ok := strings.Cut(record, "\t"); ok {
			paths[path] = true
		}
	}
	return len(paths), nil
}
