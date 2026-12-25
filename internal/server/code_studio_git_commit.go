package server

import (
	"context"
	"net/http"
	"strings"
	"time"
)

// codeStudioGitCommitTimeout leaves time for hooks that check or format the code.
const codeStudioGitCommitTimeout = 2 * time.Minute

type codeStudioGitCommitRequest struct {
	Message    string   `json:"message"`
	AddAll     bool     `json:"add_all"`
	StagedOnly bool     `json:"staged_only"`
	Paths      []string `json:"paths"`
	Amend      bool     `json:"amend"`
	Head       string   `json:"head"`   // with amend: the full hash of the commit to replace
	Branch     *string  `json:"branch"` // optional: the branch that the user sees
	AsIs       bool     `json:"as_is"`  // lines that look like the marks of a conflict belong into the files
}

// parse checks the request before anything runs and returns the paths to stage.
func (req *codeStudioGitCommitRequest) parse(r *http.Request) ([]string, error) {
	invalid := func(code, message string) error { return codeStudioGitError(http.StatusBadRequest, code, message) }
	req.Message = strings.TrimSpace(req.Message)
	if req.Message == "" || strings.ContainsRune(req.Message, 0) {
		return nil, invalid("git_message_required", "commit message is required")
	}
	if req.AddAll && req.StagedOnly {
		return nil, invalid("invalid_request", "add_all and staged_only exclude each other")
	}
	if req.Amend {
		if req.Head = strings.ToLower(req.Head); !codeStudioGitObjectPattern.MatchString(req.Head) {
			return nil, errCodeStudioGitInvalidRef
		}
	}
	rels := []string{}
	// staged_only commits the index as it is: no path is added first.
	if !req.AddAll && !req.StagedOnly {
		for _, raw := range req.Paths {
			rel, err := codeStudioGitCodedPath(r, raw)
			if err != nil {
				return nil, err
			}
			rels = append(rels, rel)
		}
	}
	return rels, nil
}

// handleGitCommit is POST /api/code-studio/git/commit. With amend it replaces the last
// commit, as long as that is still head and no remote has it.
func (h codeStudioHandlers) handleGitCommit(w http.ResponseWriter, r *http.Request) {
	var body codeStudioGitCommitRequest
	if !h.gitPost(w, r, &body) {
		return
	}
	rels, err := body.parse(r)
	if err != nil {
		h.writeGitError(w, r, err)
		return
	}
	b, err := h.gitBackendFor(r)
	if err != nil {
		h.writeGitError(w, r, err)
		return
	}
	ctx := r.Context()
	if body.Amend || body.Branch != nil {
		state, err := codeStudioGitState(ctx, b)
		if err == nil {
			err = state.checkBranch(body.Branch)
		}
		if err == nil && body.Amend {
			err = state.checkRewrite(ctx, b, body.Head)
		}
		if err != nil {
			h.writeGitError(w, r, err)
			return
		}
	}
	if err := body.stage(ctx, b, rels); err != nil {
		h.writeGitOperationError(w, r, err)
		return
	}
	args := []string{"commit", "-m", body.Message}
	if body.Amend {
		// Staging can take long. Do not amend a commit that arrived meanwhile.
		if head, _, err := codeStudioGitCommitOf(ctx, b, "HEAD"); err != nil || head != body.Head {
			if err == nil {
				err = errCodeStudioGitHeadChanged
			}
			h.writeGitError(w, r, err)
			return
		}
		args = []string{"commit", "--amend", "-m", body.Message}
	}
	result, err := b.Git(ctx, codeStudioGitCommitTimeout, args...)
	if err == nil && result.ExitCode != 0 {
		err = codeStudioGitCommitFailure(result)
	}
	if err != nil {
		h.writeGitError(w, r, err)
		return
	}
	reply := map[string]any{"status": "ok"}
	if body.Amend {
		head, _, _ := codeStudioGitCommitOf(ctx, b, "HEAD")
		reply["head"], reply["hash"], reply["amended"] = head, head[:min(len(head), 7)], true
	} else {
		hashResult, _ := b.Git(ctx, 5*time.Second, "rev-parse", "--short", "HEAD")
		reply["hash"] = strings.TrimSpace(hashResult.Output)
	}
	writeJSON(w, reply)
}

// stage puts the files of the request into the index. This commit can be the one that ends a
// merge. A conflict that is still open stays so if a file is refused: Git forgets it with add.
func (req *codeStudioGitCommitRequest) stage(ctx context.Context, b codeStudioBackend, rels []string) error {
	if !req.AsIs && (req.AddAll || len(rels) > 0) {
		if err := checkCodeStudioGitMarkers(ctx, b, "files"); err != nil {
			return err
		}
	}
	if err := codeStudioGitStagePaths(ctx, b, req.AddAll, rels); err != nil || req.AsIs {
		return err
	}
	return checkCodeStudioGitMarkers(ctx, b, "staged")
}

func codeStudioGitStagePaths(ctx context.Context, b codeStudioBackend, all bool, rels []string) error {
	steps := [][]string{}
	if all {
		steps = append(steps, []string{"add", "-A"})
	}
	for _, rel := range rels {
		steps = append(steps, []string{"add", "--", rel})
	}
	for _, args := range steps {
		result, err := b.Git(ctx, 30*time.Second, args...)
		if err != nil {
			return err
		}
		if result.ExitCode != 0 {
			failure := codeStudioAnswerTo(codeStudioGitFailure(result))
			if failure.Code == "git_failed" {
				failure.Status, failure.Code, failure.Message = http.StatusBadRequest, "git_add_failed", "A file could not be staged."
			}
			return failure
		}
	}
	return nil
}

// codeStudioGitCommitFailure names the usual reasons. Everything else comes from a hook or
// from Git itself; that text is what the user needs, without the credentials of its URLs.
func codeStudioGitCommitFailure(result codeStudioExecResult) error {
	text := strings.ToLower(result.Output)
	for _, reason := range []struct{ text, code, message string }{
		{"you have unmerged files", "git_conflicts_unresolved", "Resolve the conflicts first."},
		{"would make it empty", "git_commit_empty", "The commit would be empty. Undo it instead."},
		{"nothing to commit", "git_nothing_to_commit", "There is nothing to commit."},
		{"no changes added to commit", "git_nothing_to_commit", "There is nothing staged to commit."},
		{"nothing added to commit", "git_nothing_to_commit", "There is nothing staged to commit."},
		{"failed to sign the data", "git_sign_failed", "Git could not sign the commit. Commit in the terminal instead."},
	} {
		if strings.Contains(text, reason.text) {
			return codeStudioGitError(http.StatusConflict, reason.code, reason.message)
		}
	}
	if codeStudioGitIdentityMissing(text) {
		// The panel compares the message with this name to open the identity form.
		return codeStudioGitError(http.StatusConflict, "git_identity_required", "git_identity_required")
	}
	if known, ok := codeStudioGitFailure(result).(*codeStudioRemoteError); ok && known.Code != "git_failed" {
		return known
	}
	return codeStudioGitError(http.StatusBadRequest, "git_commit_failed", codeStudioGitExecError(result.Output, "commit failed"))
}
