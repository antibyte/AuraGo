package server

import (
	"cmp"
	"context"
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"
)

// Merge, rebase, cherry-pick and revert: begin, go on, leave a commit out, give up. The
// request may end at any time, the operation goes on to its end. What was begun here and
// cannot be brought to an end is taken back.

const (
	codeStudioGitOperationTime = 10 * time.Minute
	codeStudioGitTakeBackTime  = time.Minute
)

// How an operation has ended.
const (
	codeStudioGitDone       = "done"
	codeStudioGitNothing    = "nothing"   // there was nothing to do
	codeStudioGitConflicted = "conflicts" // it waits until they are resolved
	codeStudioGitStopped    = "stopped"   // it waits because a commit could not be made; the code says why
)

var (
	errCodeStudioGitNoCommit = codeStudioGitError(http.StatusConflict, "git_no_commit", "The repository has no commit yet.")
	errCodeStudioGitIdle     = codeStudioGitError(http.StatusConflict, "git_operation_missing", "This merge, rebase, cherry-pick or revert is not running anymore.")
	errCodeStudioGitIdentity = codeStudioGitError(http.StatusConflict, "git_identity_required", "Set your name and email for Git first.")
)

type codeStudioGitOperationRequest struct {
	Kind   string `json:"kind"`
	Action string `json:"action"`
	Head   string `json:"head"`   // the full hash of the commit that the user sees as the last one
	Ref    string `json:"ref"`    // start: a branch, a tag or a hash
	Hash   string `json:"hash"`   // start, optional: the full hash that ref had
	Parent int    `json:"parent"` // start: the side of a merge commit that stays, from 1
}

func (req *codeStudioGitOperationRequest) parse() error {
	if !slices.Contains([]string{codeStudioGitMerge, codeStudioGitRebase, codeStudioGitPick, codeStudioGitRevert}, req.Kind) {
		return codeStudioInvalidRequest("kind must be merge, rebase, cherry-pick or revert.")
	}
	if !slices.Contains([]string{"start", "continue", "skip", "abort"}, req.Action) {
		return codeStudioInvalidRequest("action must be start, continue, skip or abort.")
	}
	if req.Kind == codeStudioGitMerge && req.Action == "skip" {
		return codeStudioInvalidRequest("A merge is one commit. It has nothing to skip.")
	}
	req.Head, req.Hash = strings.ToLower(req.Head), strings.ToLower(req.Hash)
	if !codeStudioGitObjectPattern.MatchString(req.Head) || req.Hash != "" && !codeStudioGitObjectPattern.MatchString(req.Hash) {
		return errCodeStudioGitInvalidRef
	}
	if req.Action != "start" {
		if req.Ref != "" || req.Hash != "" || req.Parent != 0 {
			return codeStudioInvalidRequest("ref, hash and parent belong to start.")
		}
		return nil
	}
	if req.Ref == "" {
		return errCodeStudioGitInvalidRef
	}
	if req.Parent < 0 || req.Parent > 0 && req.Kind != codeStudioGitPick && req.Kind != codeStudioGitRevert {
		return codeStudioInvalidRequest("parent belongs to a cherry-pick or a revert.")
	}
	return nil
}

// codeStudioGitOperation is what one request does to a repository.
type codeStudioGitOperation struct {
	h       codeStudioHandlers
	b       codeStudioBackend
	req     codeStudioGitOperationRequest
	before  codeStudioGitOperationState
	removal *codeStudioRemoval

	after  codeStudioGitOperationState
	result string
	reason error // with codeStudioGitStopped
}

func (h codeStudioHandlers) runGitOperation(w http.ResponseWriter, r *http.Request) {
	page := r.Context() // permit adds the end of the permission to the context of r
	o := &codeStudioGitOperation{h: h}
	if !h.gitPost(w, r, &o.req) {
		return
	}
	if err := o.req.parse(); err != nil {
		h.writeGitError(w, r, err)
		return
	}
	var err error
	if o.b, err = h.gitBackendFor(r); err != nil {
		h.writeGitError(w, r, err)
		return
	}
	ctx, done, err := h.server.beginDesktopOperation(withCodeStudioWork(context.WithoutCancel(r.Context())), desktopWrite)
	if err != nil {
		writeCodeStudioOpError(w, h.server.codeStudioAccessOf(r, o.b.Info().ID).interruption())
		return
	}
	defer done()
	defer keepCodeStudioAnswerOpen(w)()
	err = o.run(ctx)
	switch {
	case page.Err() != nil:
	case err != nil && ctx.Err() != nil:
		writeCodeStudioOpError(w, h.server.codeStudioAccessOf(r, o.b.Info().ID).interruption())
	case err != nil:
		h.writeGitOperationError(w, r, err)
	default:
		writeJSON(w, o.answer(context.WithoutCancel(ctx)))
	}
}

// writeGitOperationError adds to a refusal what the user needs to do something about it.
func (h codeStudioHandlers) writeGitOperationError(w http.ResponseWriter, r *http.Request, err error) {
	var overwrite *codeStudioGitOverwrite
	var side *codeStudioGitSideError
	switch {
	case errors.As(err, &overwrite):
		writeCodeStudioCoded(w, overwrite.Status, map[string]any{"error": overwrite.Message, "code": overwrite.Code, "files": overwrite.files})
	case errors.As(err, &side):
		writeCodeStudioCoded(w, side.Status, map[string]any{"error": side.Message, "code": side.Code, "parents": side.parents})
	default:
		h.writeGitError(w, r, err)
	}
}

// codeStudioGitSideError asks which side of a merge commit stays.
type codeStudioGitSideError struct {
	*codeStudioRemoteError
	parents []string
}

func (e *codeStudioGitSideError) Unwrap() error { return e.codeStudioRemoteError }

func (o *codeStudioGitOperation) answer(ctx context.Context) map[string]any {
	answer := o.after.in(map[string]any{"status": "ok", "kind": o.req.Kind, "action": o.req.Action, "result": o.result, "previous": o.before.Head})
	if o.reason != nil {
		reason := codeStudioAnswerTo(o.reason)
		logCodeStudioError(reason)
		answer["code"], answer["error"] = reason.Code, reason.Message
	}
	return o.removal.answer(ctx, false).in(answer)
}

func (o *codeStudioGitOperation) run(ctx context.Context) (err error) {
	if o.before, err = readCodeStudioGitOperation(ctx, o.b); err != nil {
		return err
	}
	running := o.before.Kind
	switch {
	case o.before.Prefix != "":
		return errCodeStudioGitSubfolder
	case o.before.Head == "":
		return errCodeStudioGitNoCommit
	case o.req.Action == "start" && (running != "" || o.before.Running):
		return errCodeStudioGitRunning
	case o.req.Action != "start" && running == "":
		return errCodeStudioGitIdle
	case o.req.Action != "start" && running != o.req.Kind:
		return errCodeStudioGitRunning
	case o.before.Head != o.req.Head:
		return errCodeStudioGitHeadChanged
	}
	switch o.req.Action {
	case "start":
		return o.start(ctx)
	case "continue":
		if o.before.Conflicts.Count > 0 {
			return codeStudioGitError(http.StatusConflict, "git_conflicts_unresolved", "Resolve the conflicts first.")
		}
		if !o.before.Identity {
			return errCodeStudioGitIdentity
		}
		if o.before.Changed && running == codeStudioGitRebase {
			return codeStudioGitError(http.StatusConflict, "git_dirty", "Stage your changes first. They become a part of this commit.")
		}
	case "skip":
		if !o.before.Identity {
			return errCodeStudioGitIdentity
		}
		err = o.keep(ctx, "HEAD")
	case "abort":
		to := "HEAD"
		if running == codeStudioGitRebase && o.before.Original != "" {
			to = o.before.Original
		}
		err = o.keep(ctx, to)
	}
	if err != nil {
		return err
	}
	return o.git(ctx, running, "--"+o.req.Action)
}

// keep stores what a skip or an abort throws away: resolved conflicts and other changes since
// the operation has begun.
func (o *codeStudioGitOperation) keep(ctx context.Context, to string) (err error) {
	other := o.before.Other
	if o.before.Kind == codeStudioGitRevert && other != "" {
		other += "^" // a revert brings the contents of the commit before
		if _, parents, err := codeStudioGitCommitOf(ctx, o.b, o.before.Other); err != nil || len(parents) == 0 {
			other = ""
		}
	}
	o.removal, err = o.h.keepCodeStudioGitLosses(ctx, o.b, other, to, o.before.Kind == codeStudioGitRebase)
	return err
}

func (o *codeStudioGitOperation) start(ctx context.Context) error {
	target, err := findCodeStudioGitCommit(ctx, o.b, o.req.Ref)
	if err != nil {
		return err
	}
	if o.req.Hash != "" && o.req.Hash != target.Hash {
		return errCodeStudioGitTargetChanged
	}
	args, from, to, err := o.plan(ctx, target)
	if err != nil {
		return err
	}
	if args == nil {
		o.after, o.result = o.before, codeStudioGitNothing
		return nil
	}
	if err := checkCodeStudioGitWay(ctx, o.b, from, to, o.req.Kind == codeStudioGitRebase); err != nil {
		return err
	}
	return o.git(ctx, args...)
}

// plan returns the command that begins the operation, nil if there is nothing to do, and the
// two commits whose difference it brings into the working tree.
func (o *codeStudioGitOperation) plan(ctx context.Context, target codeStudioGitNamed) (args []string, from, to string, err error) {
	if o.req.Kind == codeStudioGitPick || o.req.Kind == codeStudioGitRevert {
		return o.planOne(target)
	}
	compared, err := compareCodeStudioGitTarget(ctx, o.b, o.before.Head, target.Hash)
	if err != nil {
		return nil, "", "", err
	}
	if o.req.Kind == codeStudioGitRebase {
		if o.before.Changed || o.before.Staged {
			return nil, "", "", errCodeStudioGitDirty
		}
		if compared.Ahead > 0 && !o.before.Identity {
			return nil, "", "", errCodeStudioGitIdentity
		}
		if compared.Ahead == 0 && compared.Behind == 0 {
			return nil, "", "", nil
		}
		return []string{codeStudioGitRebase, target.Hash}, "HEAD", target.Hash, nil
	}
	if compared.Behind == 0 {
		return nil, "", "", nil
	}
	if compared.Ahead > 0 && !o.before.Identity {
		return nil, "", "", errCodeStudioGitIdentity
	}
	base, err := codeStudioGitOutput(ctx, o.b, nil, codeStudioGitTimeout, "merge-base", "HEAD", target.Hash)
	if err != nil {
		return nil, "", "", err
	}
	from = strings.TrimSpace(base.Output)
	if base.ExitCode != 0 || !codeStudioGitObjectPattern.MatchString(from) {
		return nil, "", "", codeStudioGitError(http.StatusConflict, "git_unrelated_histories", "These histories have no commit in common.")
	}
	message := "Merge " + target.words()
	if branch := cmp.Or(o.before.branch(), "HEAD"); branch != "main" && branch != "master" {
		message += " into " + branch
	}
	// branch.<name>.mergeOptions can ask for a merge without a commit.
	return []string{codeStudioGitMerge, "--commit", "--no-squash", "--no-edit", "-m", message, "--", o.operand(ctx, target)}, from, target.Hash, nil
}

// operand is the name of the other side in the marks of a conflict, if Git takes it for this
// commit and nothing else.
func (o *codeStudioGitOperation) operand(ctx context.Context, target codeStudioGitNamed) string {
	for _, space := range []string{"refs/heads/", "refs/remotes/", "refs/tags/"} {
		name, ok := strings.CutPrefix(target.Ref, space)
		if !ok || strings.HasPrefix(name, "-") {
			continue
		}
		if hash, err := codeStudioGitRead(ctx, o.b, codeStudioGitTimeout, "rev-parse", "--verify", "--quiet", name+"^{commit}"); err == nil && strings.TrimSpace(hash) == target.Hash {
			return name
		}
	}
	return target.Hash
}

func (o *codeStudioGitOperation) planOne(target codeStudioGitNamed) (args []string, from, to string, err error) {
	args = []string{o.req.Kind}
	if o.req.Kind == codeStudioGitRevert {
		args = append(args, "--no-edit")
	}
	side := 1
	switch parents := len(target.Parents); {
	case o.req.Parent > parents || o.req.Parent > 0 && parents == 1:
		return nil, "", "", codeStudioInvalidRequest("This commit has no such parent.")
	case parents > 1 && o.req.Parent == 0:
		return nil, "", "", &codeStudioGitSideError{&codeStudioRemoteError{Status: http.StatusConflict, Code: "git_parent_required",
			Message: "This is a merge commit. Say which of its parents stays."}, target.Parents}
	case parents > 1:
		side = o.req.Parent
		args = append(args, "--mainline="+strconv.Itoa(side))
	}
	if !o.before.Identity {
		return nil, "", "", errCodeStudioGitIdentity
	}
	if o.before.Staged {
		return nil, "", "", errCodeStudioGitDirty
	}
	to = target.Hash
	if len(target.Parents) > 0 {
		from = target.Parents[side-1]
	}
	if o.req.Kind == codeStudioGitRevert {
		from, to = to, from
	}
	return append(args, target.Hash), from, to, nil
}

// git runs one command and finds out what is true afterwards.
func (o *codeStudioGitOperation) git(ctx context.Context, args ...string) error {
	settings := []string{}
	for _, setting := range []string{"merge.autoStash=false", "rebase.autoStash=false", "rebase.autoSquash=false", "rebase.updateRefs=false",
		"merge.stat=false", "rebase.stat=false", "submodule.recurse=false"} {
		settings = append(settings, "-c", setting)
	}
	result, err := codeStudioGitLong(ctx, o.b, codeStudioGitOperationTime, false, append(settings, args...)...)
	defer o.h.notifyWorkspaceChange(o.b.Info().ID)
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), codeStudioGitTakeBackTime)
	defer cancel()
	after, stateErr := readCodeStudioGitOperation(ctx, o.b)
	if o.after = after; err != nil {
		if stateErr == nil && o.req.Action == "start" && after.ours() {
			o.takeBack(ctx)
		}
		return err
	}
	if stateErr != nil {
		return stateErr
	}
	if after.Kind != "" && after.Kind == o.req.Kind {
		return o.waits(ctx, result)
	}
	unmoved := after.Head == o.before.Head
	if result.ExitCode != 0 && unmoved && !(o.picks() && codeStudioGitIsEmpty(result)) {
		return o.failure(result)
	}
	o.result = codeStudioGitDone
	if unmoved && o.req.Action == "start" {
		o.result = codeStudioGitNothing
	}
	return nil
}

func (o *codeStudioGitOperation) picks() bool {
	return o.req.Kind == codeStudioGitPick || o.req.Kind == codeStudioGitRevert
}

// waits tells why an operation has not come to its end.
func (o *codeStudioGitOperation) waits(ctx context.Context, result codeStudioExecResult) error {
	unmoved := o.after.Head == o.before.Head && o.after.Step == o.before.Step && o.after.Other == o.before.Other
	switch {
	case o.req.Action == "abort", o.req.Action == "skip" && unmoved:
		return o.failure(result)
	case o.after.Conflicts.Count > 0:
		o.result = codeStudioGitConflicted
		return nil
	case o.picks() && !o.after.Staged && codeStudioGitIsEmpty(result):
		// The branch has this change already. Git waits for somebody to say that this is fine.
		if skipped, err := codeStudioGitLong(ctx, o.b, codeStudioGitTakeBackTime, false, o.req.Kind, "--skip"); err != nil {
			return err
		} else if skipped.ExitCode != 0 {
			return codeStudioGitFailure(skipped)
		}
		state, err := readCodeStudioGitOperation(ctx, o.b)
		if o.after = state; err != nil {
			return err
		}
		o.result = codeStudioGitDone
		if state.Head == o.before.Head {
			o.result = codeStudioGitNothing
		}
		return nil
	case result.ExitCode == 0: // a rebase that stops where it was told to
		o.result = codeStudioGitStopped
		return nil
	case o.req.Action == "continue" && unmoved:
		return o.failure(result)
	}
	o.result, o.reason = codeStudioGitStopped, o.failure(result)
	return nil
}

func codeStudioGitIsEmpty(result codeStudioExecResult) bool {
	return strings.Contains(result.Output, "is now empty") || strings.Contains(result.Output, "nothing to commit")
}

// takeBack ends what this request has begun and could not bring to an end.
func (o *codeStudioGitOperation) takeBack(ctx context.Context) {
	result, err := codeStudioGitLong(ctx, o.b, codeStudioGitTakeBackTime, false, o.req.Kind, "--abort")
	if err == nil && result.ExitCode != 0 {
		err = codeStudioGitFailure(result)
	}
	if err != nil {
		o.h.warnCodeStudioFiles("code studio could not take a git operation back", "kind", o.req.Kind, "error", err)
	}
}

// failure names the reason why Git has stopped without a conflict. What a hook says is for
// the user.
func (o *codeStudioGitOperation) failure(result codeStudioExecResult) error {
	switch code := codeStudioAnswerTo(codeStudioGitCommitFailure(result)).Code; {
	case code == "git_would_overwrite":
		return codeStudioGitChangeFailure(result)
	case code == "git_identity_required":
		return errCodeStudioGitIdentity
	case code != "git_commit_failed":
		return codeStudioGitCommitFailure(result)
	case o.req.Action != "abort" && o.after.hook(o.req.Kind, o.req.Action):
		return codeStudioGitError(http.StatusConflict, "git_hook_refused", codeStudioGitExecError(result.Output, "A hook of this repository has refused this."))
	}
	return codeStudioGitFailure(result)
}
