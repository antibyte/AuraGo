package server

import (
	"context"
	"net/http"
	"slices"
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

// codeStudioGitStashScript drops the stash with the hash "$1", or puts it back with "restore"
// as "$2". Git drops by the number only, and another stash can get that one in between: then
// it returns to the list, as the newest, and the exit code is 98. A stash that is not there is 99.
const codeStudioGitStashScript = `hash=$1 action=$2
shift 2
number=$("$@" rev-list --walk-reflogs --format=%H refs/stash -- 2>/dev/null | grep -v '^commit' | grep -nx "$hash" | head -n 1 | cut -d : -f 1)
store() {
  one=$1
  shift
  "$@" stash store -m "$("$@" log --no-walk --format=%s "$one" --)" "$one"
}
if [ "$action" = restore ]; then
  if [ -n "$number" ]; then exit 0; fi
  store "$hash" "$@"
  exit
fi
if [ -z "$number" ]; then exit 99; fi
said=$("$@" stash drop "stash@{$((number - 1))}" 2>&1) || { code=$?; printf '%s' "$said"; exit "$code"; }
case $said in *"($hash)"*) exit 0 ;; esac
other=${said##*(}
store "${other%)*}" "$@"
exit 98`

// codeStudioGitStashEntry drops a stash or puts a dropped one back. Its commit stays in the
// repository until Git cleans up, two weeks later at the earliest.
func codeStudioGitStashEntry(ctx context.Context, b codeStudioBackend, action, hash string) error {
	if action == "restore" {
		_, parents, err := codeStudioGitCommitOf(ctx, b, hash)
		if err != nil {
			return err
		}
		if len(parents) != 2 && len(parents) != 3 {
			return codeStudioInvalidRequest("This commit is not a stash.")
		}
	}
	command := append([]string{hash, action}, codeStudioGitWithPathspecs(codeStudioGitHere(b))...)
	// Once begun it comes to its end, also when the page leaves: half of it can lose a stash.
	result, err := codeStudioGitRun(context.WithoutCancel(ctx), b, nil, codeStudioGitStashScript, nil, codeStudioGitTimeout, command...)
	switch {
	case err != nil:
		return err
	case result.ExitCode == 98 || result.ExitCode == 99:
		return errCodeStudioGitTargetChanged
	case result.ExitCode != 0:
		return codeStudioGitFailure(result)
	}
	return nil
}

// checkCodeStudioGitStash looks for what is in the way of a stash. It is a commit whose first
// parent is the one it was made on; a third one has the files that Git did not know.
func checkCodeStudioGitStash(ctx context.Context, b codeStudioBackend, hash string) (settings []string, err error) {
	_, parents, err := codeStudioGitCommitOf(ctx, b, hash)
	if err != nil {
		return nil, err
	}
	if len(parents) < 2 {
		return nil, errCodeStudioGitTargetChanged
	}
	way := codeStudioGitWayOf(parents[0], hash)
	if len(parents) > 2 {
		way.writes = append(way.writes, codeStudioGitDifference("", parents[2]))
	}
	return checkCodeStudioGitWay(ctx, b, way)
}

// checkCodeStudioGitSave refuses a stash that would lose something without a word. Missing files
// come back, and what stands in the place of one goes. The stash takes along what Git does not
// know yet, but not what Git ignores, and no repository.
func checkCodeStudioGitSave(ctx context.Context, b codeStudioBackend) error {
	head, err := codeStudioGitOutput(ctx, b, nil, codeStudioGitTimeout, "rev-parse", "--verify", "--quiet", "HEAD")
	if err != nil || head.ExitCode != 0 { // Git itself says that there is no commit yet
		return err
	}
	ctx = withCodeStudioExecLimit(ctx, codeStudioKeepNames)
	result, err := codeStudioGitOutput(ctx, b, nil, codeStudioGitTimeout, "diff", "--name-only", "--no-renames", "--ignore-submodules", "--diff-filter=DT", "-z", "--")
	if err != nil {
		return err
	}
	gone, err := parseCodeStudioGitLists(result)
	if err != nil {
		return err
	}
	found, _, err := codeStudioGitInTheWay(ctx, b, codeStudioGitWay{writes: []string{"index HEAD -", "names - -"}, names: gone[""]})
	if err != nil || len(found) == 0 {
		return err
	}
	// git check-ignore does not take --literal-pathspecs. "./" in front makes any name an ordinary one.
	result, err = codeStudioGitRunReading(ctx, b, codeStudioGitStdoutScript, []byte("./"+strings.Join(found, "\x00./")+"\x00"), codeStudioGitTimeout,
		codeStudioGitWithPathspecs(codeStudioGitHere(b), "check-ignore", "-z", "--stdin")...)
	if err != nil {
		return err
	}
	if result.ExitCode == 1 { // none
		result = codeStudioExecResult{}
	}
	ignored, err := parseCodeStudioGitLists(result)
	if err != nil {
		return err
	}
	found = slices.DeleteFunc(found, func(path string) bool {
		return !strings.HasSuffix(path, "/") && !slices.Contains(ignored[""], "./"+path)
	})
	if len(found) > 0 {
		return errCodeStudioGitInTheWay(found)
	}
	return nil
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
		if !slices.Contains([]string{"save", "apply", "drop", "restore"}, body.Action) || len(body.Message) > 512 || strings.ContainsAny(body.Message, "\x00\r\n") {
			refuseCodeStudioRequest(w, "action must be save, apply, drop or restore, with a message of one line.")
			return
		}
	}
	if body.Action != "" && body.Action != "save" || body.Hash != "" {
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
	if body.Action == "drop" || body.Action == "restore" {
		if err := codeStudioGitStashEntry(r.Context(), b, body.Action, strings.ToLower(body.Hash)); err != nil {
			h.writeGitError(w, r, err)
			return
		}
		writeJSON(w, map[string]string{"status": "ok", "hash": strings.ToLower(body.Hash)})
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
		settings, err := checkCodeStudioGitStash(r.Context(), b, body.Hash)
		if err != nil {
			h.writeGitOperationError(w, r, err)
			return
		}
		// Apply, never pop: keep the original snapshot even on success.
		args = append(settings, "stash", "apply", "--index", body.Hash)
	} else {
		if message := strings.TrimSpace(body.Message); message != "" {
			args = append(args, "-m", message)
		}
		if err := checkCodeStudioGitSave(r.Context(), b); err != nil {
			h.writeGitOperationError(w, r, err)
			return
		}
		settings, done, err := h.protectCodeStudioGitHidden(r.Context(), b)
		if err != nil {
			h.writeGitError(w, r, err)
			return
		}
		defer done()
		args = append(settings, args...)
	}
	// Stash generates its own pathspecs when cleaning untracked files.
	// --literal-pathspecs would leave those files behind after a successful
	// push. This command accepts no path operands from the client.
	command := slices.Concat([]string{"env"}, codeStudioGitEnglish, codeStudioGitWithPathspecs(codeStudioGitHere(b), args...))
	result, err := b.Exec(r.Context(), command, "", nil, 30*time.Second)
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
