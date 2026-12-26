package server

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"unicode"
)

// Branches, remote branches and tags as labels of the graph, and undo of the last commit.

type codeStudioGitGraphRef struct {
	Type    string `json:"type"` // branch, remote, tag, or head when HEAD is detached
	Name    string `json:"name"`
	Current bool   `json:"current"`
}

// codeStudioGitNamed is a branch or a tag that a request names, or a commit by its hash.
type codeStudioGitNamed struct {
	Ref     string // its full name, "" for a hash
	Hash    string // of the commit
	Parents []string
}

// validCodeStudioGitRef follows git check-ref-format: a branch "fix#12" of somebody else is
// a branch, too. None of these names is a pattern.
func validCodeStudioGitRef(name string) bool {
	if name == "" || len(name) > 1024 || name == "@" || strings.ContainsAny(name, ` ~^:?*[\`) || strings.ContainsFunc(name, unicode.IsControl) ||
		strings.Contains(name, "..") || strings.Contains(name, "@{") || strings.HasPrefix(name, "-") || strings.HasSuffix(name, ".") {
		return false
	}
	return !slices.ContainsFunc(strings.Split(name, "/"), func(part string) bool {
		return part == "" || part[0] == '.' || strings.HasSuffix(part, ".lock")
	})
}

// findCodeStudioGitRef resolves a name in the given spaces of refs. The first one that has
// it wins; a full name (refs/heads/...) says itself which one is meant.
func findCodeStudioGitRef(ctx context.Context, b codeStudioBackend, name string, spaces ...string) (string, error) {
	if !validCodeStudioGitRef(name) {
		return "", errCodeStudioGitInvalidRef
	}
	names := make([]string, len(spaces))
	for i, space := range spaces {
		if names[i] = space + name; strings.HasPrefix(name, space) {
			names = []string{name}
			break
		}
	}
	output, err := codeStudioGitRead(ctx, b, codeStudioGitTimeout, append([]string{"for-each-ref", "--format=%(refname)"}, names...)...)
	if err != nil {
		return "", err
	}
	found := strings.Split(output, "\n")
	for _, name := range names {
		if slices.Contains(found, name) {
			return name, nil
		}
	}
	return "", nil
}

// findCodeStudioGitCommit resolves what a request wants to merge, to pick or to go to.
func findCodeStudioGitCommit(ctx context.Context, b codeStudioBackend, name string) (codeStudioGitNamed, error) {
	ref, err := findCodeStudioGitRef(ctx, b, name, "refs/heads/", "refs/remotes/", "refs/tags/")
	if err != nil {
		return codeStudioGitNamed{}, err
	}
	if ref == "" {
		if !codeStudioGitHashPattern.MatchString(name) {
			return codeStudioGitNamed{}, errCodeStudioGitRefNotFound
		}
		hash, parents, err := codeStudioGitCommitOf(ctx, b, name)
		return codeStudioGitNamed{Hash: hash, Parents: parents}, err
	}
	output, err := codeStudioGitRead(ctx, b, codeStudioGitTimeout, "rev-list", "--parents", "--max-count=1", ref, "--")
	fields := strings.Fields(output)
	if err == nil && len(fields) == 0 {
		err = errCodeStudioGitRefNotFound // the tag of a file, for example
	}
	if err != nil {
		return codeStudioGitNamed{}, err
	}
	return codeStudioGitNamed{Ref: ref, Hash: fields[0], Parents: fields[1:]}, nil
}

// words describes it as Git does in the message of a merge.
func (n codeStudioGitNamed) words() string {
	for space, words := range map[string]string{"refs/heads/": "branch", "refs/remotes/": "remote-tracking branch", "refs/tags/": "tag"} {
		if name, ok := strings.CutPrefix(n.Ref, space); ok {
			return words + " '" + name + "'"
		}
	}
	return "commit '" + n.Hash + "'"
}

type codeStudioGitRefs struct {
	byCommit    map[string][]codeStudioGitGraphRef
	defaultHash string
	revision    string
	truncated   bool
}

// readCodeStudioGitRefs lists branches, remote branches and tags by commit. A repository
// with tens of thousands of refs loses the labels of tags first, then of remotes.
func readCodeStudioGitRefs(ctx context.Context, b codeStudioBackend, state codeStudioGitRepoState) (codeStudioGitRefs, error) {
	spaces := []string{"refs/heads", "refs/remotes", "refs/tags"}
	for {
		args := append([]string{"for-each-ref", "--format=%(objectname)%00%(*objectname)%00%(refname)%00%(symref)"}, spaces...)
		output, err := codeStudioGitRead(ctx, b, codeStudioGitTimeout, args...)
		if errors.Is(err, errCodeStudioGitTooLarge) && len(spaces) > 1 {
			spaces = spaces[:len(spaces)-1]
			continue
		}
		if err != nil {
			return codeStudioGitRefs{}, err
		}
		refs := parseCodeStudioGitRefs(output, state)
		refs.truncated = len(spaces) < 3
		return refs, nil
	}
}

func parseCodeStudioGitRefs(output string, state codeStudioGitRepoState) codeStudioGitRefs {
	refs := codeStudioGitRefs{byCommit: map[string][]codeStudioGitGraphRef{},
		revision: fmt.Sprintf("%x", sha256.Sum256([]byte(state.Head+"\x00"+state.Branch+"\x00"+output)))}
	tips := map[string]string{}
	remoteDefault := ""
	add := func(hash, kind, name string, current bool) {
		ref := codeStudioGitGraphRef{Type: kind, Name: name, Current: current}
		if current {
			refs.byCommit[hash] = append([]codeStudioGitGraphRef{ref}, refs.byCommit[hash]...)
		} else {
			refs.byCommit[hash] = append(refs.byCommit[hash], ref)
		}
	}
	for _, line := range strings.Split(output, "\n") {
		fields := strings.Split(line, "\x00")
		if len(fields) != 4 {
			continue
		}
		hash, name := fields[0], fields[2]
		if fields[1] != "" {
			hash = fields[1] // the commit of an annotated tag
		}
		tips[name] = hash
		if remote, ok := strings.CutSuffix(name, "/HEAD"); ok && fields[3] != "" {
			// refs/remotes/origin/HEAD names the default branch and is no branch itself.
			if remoteDefault == "" || remote == "refs/remotes/origin" {
				remoteDefault = fields[3]
			}
			continue
		}
		if short, ok := strings.CutPrefix(name, "refs/heads/"); ok {
			add(hash, "branch", short, name == state.Branch)
		} else if short, ok := strings.CutPrefix(name, "refs/remotes/"); ok {
			add(hash, "remote", short, false)
		} else if short, ok := strings.CutPrefix(name, "refs/tags/"); ok {
			add(hash, "tag", short, false)
		}
	}
	if state.Head != "" && state.Branch == "" {
		add(state.Head, "head", "HEAD", true)
	}
	refs.defaultHash = codeStudioGitDefaultHash(tips, remoteDefault, state.Head)
	return refs
}

// codeStudioGitDefaultHash is the tip that keeps the left lane of the graph: the local
// branch of the remote's default branch, else a usual main branch, else HEAD.
func codeStudioGitDefaultHash(tips map[string]string, remoteDefault, head string) string {
	candidates := []string{}
	if _, branch, ok := strings.Cut(strings.TrimPrefix(remoteDefault, "refs/remotes/"), "/"); ok {
		candidates = append(candidates, "refs/heads/"+branch, remoteDefault)
	}
	for _, name := range append(candidates, "refs/heads/main", "refs/heads/master", "refs/heads/trunk") {
		if hash := tips[name]; hash != "" {
			return hash
		}
	}
	return head
}

// handleGitUndoCommit is POST /api/code-studio/git/undo-commit: the branch moves back by
// one commit, files and index stay as they are.
func (h codeStudioHandlers) handleGitUndoCommit(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Head   string  `json:"head"`
		Branch *string `json:"branch"` // optional: the branch that the user sees
	}
	if !h.gitPost(w, r, &body) {
		return
	}
	head := strings.ToLower(body.Head)
	if !codeStudioGitObjectPattern.MatchString(head) {
		h.writeGitError(w, r, errCodeStudioGitInvalidRef)
		return
	}
	b, err := h.gitBackendFor(r)
	if err != nil {
		h.writeGitError(w, r, err)
		return
	}
	message, parent, err := codeStudioGitUndoCommit(r.Context(), b, head, body.Branch)
	if err != nil {
		h.writeGitError(w, r, err)
		return
	}
	writeJSON(w, map[string]string{"status": "ok", "message": message, "head": parent})
}

func codeStudioGitUndoCommit(ctx context.Context, b codeStudioBackend, head string, branch *string) (message, parent string, err error) {
	state, err := codeStudioGitRootState(ctx, b)
	if err == nil {
		err = state.checkBranch(branch)
	}
	if err != nil {
		return "", "", err
	}
	if state.Branch == "" && state.Head != "" {
		return "", "", codeStudioGitError(http.StatusConflict, "git_detached_head", "Switch to a branch first.")
	}
	if err := state.checkRewrite(ctx, b, head); err != nil {
		return "", "", err
	}
	output, err := codeStudioGitRead(ctx, b, codeStudioGitTimeout, "log", "--no-walk", "--no-color", "--no-show-signature", "--encoding=UTF-8", "--format=%P%x00%B", head, "--")
	if err != nil {
		return "", "", err
	}
	parents, message, _ := strings.Cut(output, "\x00")
	fields := strings.Fields(parents)
	if len(fields) > 1 {
		return "", "", codeStudioGitError(http.StatusConflict, "git_merge_commit", "A merge commit cannot be undone here.")
	}
	args := []string{"update-ref", "-m", "undo commit", "-d", "HEAD", head}
	if len(fields) == 1 {
		parent = fields[0]
		args = []string{"update-ref", "-m", "undo commit", "HEAD", parent, head}
	}
	// The old value makes the update atomic: a commit made in the terminal meanwhile stays.
	result, err := codeStudioGitOutput(ctx, b, nil, codeStudioGitTimeout, args...)
	if err != nil {
		return "", "", err
	}
	if result.ExitCode != 0 {
		if strings.Contains(result.Output, "but expected") {
			return "", "", errCodeStudioGitHeadChanged
		}
		return "", "", codeStudioGitFailure(result)
	}
	return strings.TrimRight(message, "\n"), parent, nil
}
