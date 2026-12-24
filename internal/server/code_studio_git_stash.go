package server

import (
	"context"
	"net/http"
	"strings"
	"time"
)

// Show the most recent stashes. A full object ID is stable when another
// window or a terminal creates a newer stash and renumbers the reflog.
func codeStudioGitStashes(ctx context.Context, b codeStudioBackend) ([]map[string]string, error) {
	result, err := b.Git(ctx, 15*time.Second, "stash", "list", codeStudioGitLogFormat, "-n", "50")
	if err != nil {
		return nil, err
	}
	if result.ExitCode != 0 {
		return nil, codeStudioGitFailure(result)
	}
	return parseGitLog(result.Output), nil
}

func (h codeStudioHandlers) handleGitStash(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Action  string `json:"action"`
		Message string `json:"message"`
		Hash    string `json:"hash"`
	}
	if r.Method == http.MethodGet {
		if !h.requirePermission(w, r, desktopScopeRead) {
			return
		}
		body.Hash = r.URL.Query().Get("hash")
	} else {
		if !h.gitWriteRequest(w, r, &body) {
			return
		}
		if body.Action != "save" && body.Action != "apply" || len(body.Message) > 512 || strings.ContainsAny(body.Message, "\x00\r\n") {
			refuseCodeStudioRequest(w, "action must be save or apply, with a message of one line.")
			return
		}
	}
	if body.Action == "apply" || body.Hash != "" {
		if !codeStudioGitIsHex(body.Hash) || (len(body.Hash) != 40 && len(body.Hash) != 64) {
			refuseCodeStudioRequest(w, "hash must be the full name of a stash.")
			return
		}
	}
	b, err := h.gitBackendFor(r)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	if err := codeStudioGitCheckRoot(r.Context(), b); err != nil {
		writeCodeStudioOpError(w, err)
		return
	}
	if body.Action != "save" {
		list, err := codeStudioGitStashes(r.Context(), b)
		if err != nil {
			writeCodeStudioOpError(w, err)
			return
		}
		if body.Hash == "" {
			writeJSON(w, map[string]any{"status": "ok", "stashes": list})
			return
		}
		found := false
		for _, stash := range list {
			if stash["hash"] == body.Hash {
				found = true
				break
			}
		}
		if !found {
			writeCodeStudioOpError(w, errCodeStudioGitTargetChanged)
			return
		}
	}
	if r.Method == http.MethodGet {
		result, err := b.Git(r.Context(), 30*time.Second, "stash", "show", "--include-untracked", "--patch", "--no-color", "--no-ext-diff", "--no-textconv", body.Hash)
		if err != nil {
			writeCodeStudioOpError(w, err)
			return
		}
		if result.ExitCode != 0 {
			h.writeGitError(w, r, codeStudioGitFailure(result))
			return
		}
		diff, truncated := truncateCodeStudioGitDiff(result.Output, codeStudioGitShowDiffLimit)
		writeJSON(w, codeStudioGitPatch{Status: "ok", Diff: diff, Truncated: truncated})
		return
	}
	args := []string{"stash", "push", "--include-untracked"}
	if body.Action == "apply" {
		if err := codeStudioGitClean(r.Context(), b); err != nil {
			writeCodeStudioOpError(w, err)
			return
		}
		// Apply, never pop: keep the original snapshot even on success.
		args = []string{"stash", "apply", "--index", body.Hash}
	} else if message := strings.TrimSpace(body.Message); message != "" {
		args = append(args, "-m", message)
	}
	// Stash generates its own pathspecs when cleaning untracked files.
	// --literal-pathspecs would leave those files behind after a successful
	// push. This command accepts no path operands from the client.
	cmd := []string{"env", "LC_ALL=C", "GIT_TERMINAL_PROMPT=0", "git", "-C", b.Info().Root}
	result, err := b.Exec(r.Context(), append(cmd, args...), "", nil, 30*time.Second)
	// An unsuccessful apply can leave conflict markers in the workspace.
	h.notifyWorkspaceChange(b.Info().ID)
	if err != nil {
		writeCodeStudioOpError(w, err)
		return
	}
	if result.ExitCode != 0 {
		failure := codeStudioAnswerTo(codeStudioGitFailure(result))
		if failure.Code == "git_failed" && body.Action == "apply" {
			failure.Status, failure.Code = http.StatusConflict, "git_stash_conflict"
			failure.Message = "The stash does not fit the files as they are now. Look for conflict marks in them."
		}
		h.writeGitError(w, r, failure)
		return
	}
	writeJSON(w, map[string]string{"status": "ok"})
}
