package server

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"
)

// The panel only needs names and local tracking information. Never return
// remote URLs, credential helper output or the raw result of a network command.
type codeStudioGitTracking struct {
	Branch   string   `json:"-"`
	Remotes  []string `json:"remotes"`
	Upstream string   `json:"upstream"`
	Ahead    int      `json:"ahead"`
	Behind   int      `json:"behind"`
	Gone     bool     `json:"gone"`
}

func (t *codeStudioGitTracking) parseHeader(header string) {
	name, flags, _ := strings.Cut(strings.TrimPrefix(header, "## "), " [")
	name = strings.TrimPrefix(strings.TrimPrefix(name, "No commits yet on "), "Initial commit on ")
	if strings.Contains(name, " ") {
		return // detached HEAD
	}
	t.Branch, t.Upstream, _ = strings.Cut(name, "...")
	for _, field := range strings.Split(strings.TrimSuffix(flags, "]"), ", ") {
		label, value, _ := strings.Cut(field, " ")
		switch label {
		case "ahead":
			t.Ahead, _ = strconv.Atoi(value)
		case "behind":
			t.Behind, _ = strconv.Atoi(value)
		case "gone":
			t.Gone = true
		}
	}
}

func codeStudioGitRemotes(ctx context.Context, b codeStudioBackend) ([]string, error) {
	result, err := b.Git(ctx, 10*time.Second, "remote")
	if err != nil {
		return nil, err
	}
	if result.ExitCode != 0 {
		return nil, codeStudioGitFailure(result)
	}
	names := []string{}
	for _, line := range strings.Split(result.Output, "\n") {
		line = strings.TrimSuffix(line, "\r")
		if name, err := sanitizeGitRef(line); err == nil && name == line && name != "." && !strings.HasPrefix(name, "/") {
			names = append(names, name)
		}
	}
	return names, nil
}

func (h codeStudioHandlers) gitWriteRequest(w http.ResponseWriter, r *http.Request, body any) bool {
	if !h.requirePermission(w, r, desktopScopeWrite) || h.rejectReadOnly(w) {
		return false
	}
	if r.Method != http.MethodPost {
		refuseCodeStudioMethod(w)
		return false
	}
	if !h.codeStudioBody(w, r, body) {
		return false
	}
	return true
}

type codeStudioGitSyncRequest struct {
	Action   string `json:"action"`
	Remote   string `json:"remote"`
	Branch   string `json:"branch"`
	Upstream string `json:"upstream"`
	Head     string `json:"head"`
}

func (h codeStudioHandlers) handleGitSync(w http.ResponseWriter, r *http.Request) {
	var body codeStudioGitSyncRequest
	if !h.gitWriteRequest(w, r, &body) {
		return
	}
	switch body.Action {
	case "fetch", "pull", "push", "publish":
	default:
		refuseCodeStudioRequest(w, "action must be fetch, pull, push or publish.")
		return
	}
	if remote, err := sanitizeGitRef(body.Remote); err != nil || remote != body.Remote {
		refuseCodeStudio(w, http.StatusBadRequest, "git_remote_name_invalid", "This is not a valid name for a remote.")
		return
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
	remotes, err := codeStudioGitRemotes(r.Context(), b)
	if err != nil || !slices.Contains(remotes, body.Remote) {
		writeCodeStudioOpError(w, errCodeStudioGitTargetChanged)
		return
	}
	args := []string{"fetch", "--no-recurse-submodules", "--", body.Remote}
	if body.Action != "fetch" {
		args, err = body.branchCommand(r.Context(), b)
		if err != nil {
			writeCodeStudioOpError(w, err)
			return
		}
	}
	if failure := codeStudioGitRemoteExec(r.Context(), b, body.Remote, args...); failure != "" {
		writeCodeStudioOpError(w, codeStudioGitSyncError(failure))
		return
	}
	if body.Action == "pull" {
		h.finishGitPull(w, r, b, body)
		return
	}
	writeJSON(w, map[string]string{"status": "ok"})
}

// finishGitPull takes over what a pull has fetched. The request may end from here on.
func (h codeStudioHandlers) finishGitPull(w http.ResponseWriter, r *http.Request, b codeStudioBackend, req codeStudioGitSyncRequest) {
	ctx, done, err := h.server.beginDesktopOperation(withCodeStudioWork(context.WithoutCancel(r.Context())), desktopWrite)
	if err != nil {
		writeCodeStudioOpError(w, h.server.codeStudioAccessOf(r, b.Info().ID).interruption())
		return
	}
	defer done()
	defer keepCodeStudioAnswerOpen(w)()
	begun, err := codeStudioGitForward(ctx, b, "refs/heads/"+req.Branch, req.Head)
	if begun {
		h.notifyWorkspaceChange(b.Info().ID)
	}
	switch {
	case err != nil && ctx.Err() != nil:
		writeCodeStudioOpError(w, h.server.codeStudioAccessOf(r, b.Info().ID).interruption())
	case err != nil:
		h.writeGitOperationError(w, r, err)
	default:
		writeJSON(w, map[string]string{"status": "ok"})
	}
}

// codeStudioGitForward moves the branch that is checked out to the commit that Git has just
// fetched. git pull does both in one step, but it replaces files that Git ignores without a
// word. begun reports whether files can have changed.
func codeStudioGitForward(ctx context.Context, b codeStudioBackend, branch, head string) (begun bool, err error) {
	state, err := codeStudioGitState(ctx, b)
	if err != nil {
		return false, err
	}
	if state.Branch != branch || state.Head != head || state.Running { // it was free to move meanwhile
		return false, errCodeStudioGitTargetChanged
	}
	fetched, err := codeStudioGitRead(ctx, b, codeStudioGitTimeout, "rev-parse", "--verify", "FETCH_HEAD^{commit}")
	if err != nil {
		return false, err
	}
	hash := strings.TrimSpace(fetched)
	compared, err := compareCodeStudioGitTarget(ctx, b, head, hash)
	switch {
	case err != nil:
		return false, err
	case compared.Behind == 0:
		return false, nil
	case compared.Ahead > 0:
		return false, codeStudioGitSyncError("git_diverged")
	}
	if err := checkCodeStudioGitWay(ctx, b, head, hash, false); err != nil {
		return false, err
	}
	result, err := codeStudioGitLong(ctx, b, codeStudioGitOperationTime, false, "-c", "merge.autoStash=false", "-c", "submodule.recurse=false",
		codeStudioGitMerge, "--ff-only", "--commit", "--no-squash", "--no-stat", "--no-overwrite-ignore", hash)
	if err == nil && result.ExitCode != 0 {
		err = codeStudioGitChangeFailure(result)
	}
	return true, err
}

// codeStudioGitRemoteExec runs one command that talks to a configured remote and returns
// a code for its failure, "" on success. Its output can hold addresses and credentials,
// so it never leaves this function.
//
// Both backends run in the workspace with its own existing credentials. An explicit
// refspec in args prevents push.default and configured push refspecs from publishing
// other branches. Disable mirror and implicit tag pushes.
func codeStudioGitRemoteExec(ctx context.Context, b codeStudioBackend, remote string, args ...string) string {
	command := codeStudioGitCommand(b, append(slices.Clone(codeStudioGitEnglish), "GCM_INTERACTIVE=never"), append(codeStudioGitRemoteSettings(remote), args...)...)
	result, err := b.Exec(ctx, command, "", nil, 90*time.Second)
	if err == nil && result.ExitCode == 0 {
		return ""
	}
	return codeStudioGitRemoteFailure(result.Output)
}

func codeStudioGitRemoteSettings(remote string) []string {
	return []string{"-c", "remote." + remote + ".mirror=false", "-c", "protocol.ext.allow=never"}
}

func codeStudioGitRemoteFailure(output string) string {
	output = strings.ToLower(output)
	switch {
	case strings.Contains(output, "tag already exists"):
		return "git_tag_exists"
	case strings.Contains(output, "fast-forward"), strings.Contains(output, "fetch first"), strings.Contains(output, "diverg"):
		return "git_diverged"
	case strings.Contains(output, "authentication"), strings.Contains(output, "permission denied"), strings.Contains(output, "could not read username"):
		return "git_auth_failed"
	}
	return "git_sync_failed"
}

// codeStudioGitSyncError is the answer for a code of codeStudioGitRemoteExec.
func codeStudioGitSyncError(code string) error {
	switch code {
	case "git_diverged":
		return codeStudioGitError(http.StatusBadGateway, code, "Fast-forward unavailable. Fetch and check both branches.")
	case "git_auth_failed":
		return codeStudioGitError(http.StatusBadGateway, code, "Check the Git credentials in this workspace.")
	}
	return codeStudioGitError(http.StatusBadGateway, "git_sync_failed", "Check the remote and network in this workspace.")
}

var (
	errCodeStudioGitTargetChanged = codeStudioGitError(http.StatusConflict, "git_target_changed", "The branch or stash changed in the meantime.")
	errCodeStudioGitDirty         = codeStudioGitError(http.StatusConflict, "git_dirty", "Commit or stash your changes first.")
	errCodeStudioGitUnstaged      = codeStudioGitError(http.StatusConflict, "git_dirty", "Stage your changes first. They become a part of this commit.")
)

// An SSH workspace may point at a subdirectory of a larger checkout.
// Repository-wide operations must not modify the parent project.
func codeStudioGitCheckRoot(ctx context.Context, b codeStudioBackend) error {
	result, err := b.Git(ctx, 10*time.Second, "rev-parse", "--show-prefix")
	if err != nil {
		return err
	}
	if result.ExitCode != 0 || strings.TrimRight(result.Output, "\r\n") != "" {
		return errCodeStudioGitTargetChanged
	}
	return nil
}

func codeStudioGitClean(ctx context.Context, b codeStudioBackend) error {
	programs, status, err := readCodeStudioGitPrograms(ctx, b, "status", "--porcelain=v1", "-z", "--untracked-files=all")
	if err != nil {
		return err
	}
	if status.ExitCode != 0 || status.Output != "" && !codeStudioGitUnsure(programs, b.allowedPrograms(""), status.Output) {
		return errCodeStudioGitDirty
	}
	return nil
}

// Recheck the branch, tip and actual upstream ref after the confirmation
// dialog. Never derive a push destination by interpreting a ref as a URL.
func (req codeStudioGitSyncRequest) branchCommand(ctx context.Context, b codeStudioBackend) ([]string, error) {
	branch, err := sanitizeGitRef(req.Branch)
	if err != nil || branch != req.Branch || !codeStudioGitIsHex(req.Head) || (len(req.Head) != 40 && len(req.Head) != 64) {
		return nil, errCodeStudioGitInvalidRef
	}
	local := "refs/heads/" + branch
	const format = "--format=%(HEAD)%09%(refname)%09%(objectname)%09%(upstream:remotename)%09%(upstream:remoteref)"
	result, err := b.Git(ctx, 10*time.Second, "for-each-ref", format, local)
	if err != nil {
		return nil, err
	}
	fields := strings.Split(strings.TrimRight(result.Output, "\r\n"), "\t")
	if result.ExitCode != 0 || len(fields) != 5 || fields[0] != "*" || fields[1] != local || fields[2] != req.Head {
		return nil, errCodeStudioGitTargetChanged
	}
	destination := fields[4]
	if req.Action == "publish" {
		if req.Upstream != "" || fields[3] != "" || destination != "" {
			return nil, errCodeStudioGitTargetChanged
		}
		destination = local
	} else if fields[3] != req.Remote || !strings.HasPrefix(destination, "refs/heads/") ||
		req.Upstream != req.Remote+"/"+strings.TrimPrefix(destination, "refs/heads/") {
		return nil, errCodeStudioGitTargetChanged
	}
	if req.Action == "pull" {
		if err := codeStudioGitClean(ctx, b); err != nil {
			return nil, err
		}
		return []string{"fetch", "--no-recurse-submodules", "--", req.Remote, destination}, nil // the rest is finishGitPull
	}
	// Push the confirmed object even if the terminal advances the local
	// branch while the remote transport is connecting. Setting upstream on a
	// new branch requires its ref name, so recheck that branch above.
	source := req.Head
	args := []string{"push", "--no-follow-tags", "--recurse-submodules=no"}
	if req.Action == "publish" {
		args = append(args, "--set-upstream")
		source = local
	}
	return append(args, "--", req.Remote, fmt.Sprintf("%s:%s", source, destination)), nil
}
