package server

import (
	"context"
	"net/http"
	"slices"
	"strings"
	"time"
)

type codeStudioGitCheckout struct {
	Status         string `json:"status"`
	Head           string `json:"head"`
	Previous       string `json:"previous"`
	PreviousBranch string `json:"previous_branch"` // "" for a detached HEAD
}

// handleGitCheckout is POST /api/code-studio/git/checkout: the working tree of one commit,
// without a branch. The answer names what was checked out before, which is the way back.
func (h codeStudioHandlers) handleGitCheckout(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Hash string `json:"hash"`
	}
	if !h.gitPost(w, r, &body) {
		return
	}
	if !codeStudioGitHashPattern.MatchString(body.Hash) {
		h.writeGitError(w, r, errCodeStudioGitInvalidRef)
		return
	}
	b, err := h.gitBackendFor(r)
	if err != nil {
		h.writeGitError(w, r, err)
		return
	}
	ctx, done, err := h.server.beginDesktopOperation(withCodeStudioWork(context.WithoutCancel(r.Context())), desktopWrite)
	if err != nil {
		writeCodeStudioOpError(w, h.server.codeStudioAccessOf(r, b.Info().ID).interruption())
		return
	}
	defer done()
	defer keepCodeStudioAnswerOpen(w)()
	before, head, err := codeStudioGitDetach(ctx, b, body.Hash)
	if head != "" {
		h.notifyWorkspaceChange(b.Info().ID)
	}
	if err != nil {
		h.writeGitOperationError(w, r, err)
		return
	}
	writeJSON(w, codeStudioGitCheckout{Status: "ok", Head: head, Previous: before.Head, PreviousBranch: strings.TrimPrefix(before.Branch, "refs/heads/")})
}

// codeStudioGitDetach returns the commit as soon as the working tree can have changed.
func codeStudioGitDetach(ctx context.Context, b codeStudioBackend, name string) (before codeStudioGitRepoState, head string, err error) {
	if before, err = codeStudioGitRootState(ctx, b); err != nil {
		return before, "", err
	}
	if before.Running {
		return before, "", errCodeStudioGitRunning
	}
	hash, _, err := codeStudioGitCommitOf(ctx, b, name)
	if err != nil {
		return before, "", err
	}
	if _, err := checkCodeStudioGitWay(ctx, b, codeStudioGitWayTo("HEAD", hash)); err != nil {
		return before, "", err
	}
	// Without the option Git replaces files that it ignores and that have come in between.
	result, err := codeStudioGitLong(ctx, b, codeStudioGitOperationTime, false, "switch", "--detach", "--no-overwrite-ignore", hash)
	if err == nil && result.ExitCode != 0 {
		return before, "", codeStudioGitChangeFailure(result)
	}
	return before, hash, err
}

// checkCodeStudioGitSwitch refuses to go to a branch if something is in the way. name can also
// be that of a remote branch, for which Git makes a local one. If there is no such branch, or
// more than one, the switch itself says so.
func checkCodeStudioGitSwitch(ctx context.Context, b codeStudioBackend, name string) error {
	local, remote := "refs/heads/"+name, []string{}
	output, err := codeStudioGitRead(ctx, b, codeStudioGitTimeout, "for-each-ref", "--format=%(objectname) %(refname)", local, "refs/remotes/*/"+name)
	if err != nil {
		return err
	}
	for line := range strings.Lines(output) {
		hash, ref, _ := strings.Cut(strings.TrimSpace(line), " ")
		if ref == local {
			remote = []string{hash}
			break
		}
		if strings.HasPrefix(ref, "refs/remotes/") {
			remote = append(remote, hash)
		}
	}
	if len(remote) != 1 {
		return nil
	}
	_, err = checkCodeStudioGitWay(ctx, b, codeStudioGitWayTo("HEAD", remote[0]))
	return err
}

// handleGitFetch is POST /api/code-studio/git/fetch. With unshallow it gets the commits that
// a shallow clone has left out. It takes as long as that does.
func (h codeStudioHandlers) handleGitFetch(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Remote    string `json:"remote"` // optional
		Unshallow bool   `json:"unshallow"`
	}
	if !h.gitPost(w, r, &body) {
		return
	}
	b, err := h.gitBackendFor(r)
	if err != nil {
		h.writeGitError(w, r, err)
		return
	}
	defer keepCodeStudioAnswerOpen(w)()
	answer, err := codeStudioGitFetch(r.Context(), b, body.Remote, body.Unshallow)
	if err != nil {
		h.writeGitError(w, r, err)
		return
	}
	writeJSON(w, answer)
}

func codeStudioGitFetch(ctx context.Context, b codeStudioBackend, remote string, unshallow bool) (map[string]any, error) {
	state, err := codeStudioGitState(ctx, b)
	if err != nil {
		return nil, err
	}
	if remote, err = codeStudioGitRemoteFor(ctx, b, state.Branch, remote); err != nil {
		return nil, err
	}
	args := append(codeStudioGitRemoteSettings(remote), "fetch", "--no-recurse-submodules")
	if unshallow && state.Shallow { // Git takes it for an error if nothing is missing
		args = append(args, "--unshallow")
	}
	result, err := codeStudioGitLong(ctx, b, codeStudioGitOperationTime, true, append(args, "--", remote)...)
	if err != nil {
		return nil, err
	}
	if result.ExitCode != 0 { // the output can hold addresses and credentials
		return nil, codeStudioGitSyncError(codeStudioGitRemoteFailure(result.Output))
	}
	if state, err = codeStudioGitState(ctx, b); err != nil {
		return nil, err
	}
	return map[string]any{"status": "ok", "remote": remote, "shallow": state.Shallow}, nil
}

// codeStudioGitRemoteFor checks the name of a remote, or finds the one that Git itself would
// take: that of the branch, else origin, else the only one there is.
func codeStudioGitRemoteFor(ctx context.Context, b codeStudioBackend, branch, name string) (string, error) {
	remotes, err := codeStudioGitRemotes(ctx, b)
	if err != nil {
		return "", err
	}
	if name != "" {
		if !slices.Contains(remotes, name) {
			return "", codeStudioGitError(http.StatusNotFound, "git_remote_not_found", "This remote does not exist.")
		}
		return name, nil
	}
	if branch != "" {
		of, err := codeStudioGitRead(ctx, b, 10*time.Second, "for-each-ref", "--format=%(upstream:remotename)", branch)
		if err != nil {
			return "", err
		}
		if of = strings.TrimSpace(of); slices.Contains(remotes, of) {
			return of, nil
		}
	}
	switch {
	case slices.Contains(remotes, "origin"):
		return "origin", nil
	case len(remotes) == 1:
		return remotes[0], nil
	}
	return "", codeStudioGitError(http.StatusConflict, "git_remote_missing", "This repository has no remote to fetch from, or more than one. Name the remote.")
}
