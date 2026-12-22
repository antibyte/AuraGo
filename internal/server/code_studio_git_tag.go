package server

import (
	"context"
	"net/http"
	"slices"
	"strconv"
	"strings"
)

// Tags: list, create, delete and push of one tag.

const codeStudioGitTagLimit = 1000

type codeStudioGitTag struct {
	Name      string `json:"name"`
	Hash      string `json:"hash"` // the tagged commit
	Annotated bool   `json:"annotated"`
	Date      string `json:"date"`
	Subject   string `json:"subject"`
}

type codeStudioGitTagRequest struct {
	Action  string `json:"action"`
	Name    string `json:"name"`
	Hash    string `json:"hash"`
	Message string `json:"message"`
	Remote  string `json:"remote"`
}

// handleGitTag is GET /api/code-studio/git/tag (list) and POST (create, delete, push).
func (h codeStudioHandlers) handleGitTag(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		if !h.permit(w, r, http.MethodGet, desktopScopeRead, desktopRead) {
			return
		}
		b, err := h.gitBackendFor(r)
		var tags []codeStudioGitTag
		if err == nil {
			tags, err = codeStudioGitTags(r.Context(), b)
		}
		if err != nil {
			h.writeGitError(w, r, err)
			return
		}
		truncated := len(tags) > codeStudioGitTagLimit
		writeJSON(w, map[string]any{"status": "ok", "tags": tags[:min(len(tags), codeStudioGitTagLimit)], "truncated": truncated})
		return
	}
	var body codeStudioGitTagRequest
	if !h.gitPost(w, r, &body) {
		return
	}
	if err := body.check(); err != nil {
		h.writeGitError(w, r, err)
		return
	}
	b, err := h.gitBackendFor(r)
	if err != nil {
		h.writeGitError(w, r, err)
		return
	}
	hash, err := body.run(r.Context(), b)
	if err != nil {
		h.writeGitError(w, r, err)
		return
	}
	writeJSON(w, map[string]string{"status": "ok", "name": body.Name, "hash": hash})
}

// codeStudioGitTags returns the newest tags, one more than the limit when there are more.
func codeStudioGitTags(ctx context.Context, b codeStudioBackend) ([]codeStudioGitTag, error) {
	const format = "--format=%(refname)%00%(objectname)%00%(*objectname)%00%(creatordate:iso-strict)%00%(contents:subject)"
	output, err := codeStudioGitRead(ctx, b, codeStudioGitTimeout, "for-each-ref", "--sort=-creatordate",
		"--count="+strconv.Itoa(codeStudioGitTagLimit+1), format, "refs/tags")
	if err != nil {
		return nil, err
	}
	tags := []codeStudioGitTag{}
	for _, line := range strings.Split(output, "\n") {
		fields := strings.Split(line, "\x00")
		if len(fields) != 5 {
			continue
		}
		tag := codeStudioGitTag{Name: strings.TrimPrefix(fields[0], "refs/tags/"), Hash: fields[1], Date: fields[3], Subject: fields[4]}
		if fields[2] != "" {
			tag.Hash, tag.Annotated = fields[2], true
		}
		tags = append(tags, tag)
	}
	return tags, nil
}

func (req *codeStudioGitTagRequest) check() error {
	invalid := func(code, message string) error { return codeStudioGitError(http.StatusBadRequest, code, message) }
	switch req.Action {
	case "create", "delete", "push":
	default:
		return invalid("invalid_request", "action must be create, delete or push.")
	}
	if !codeStudioGitRefNameValid(req.Name) {
		return errCodeStudioGitTagName
	}
	switch req.Action {
	case "create":
		if _, err := parseCodeStudioGitRevision(req.Hash); err != nil || strings.HasSuffix(req.Hash, "^") {
			return errCodeStudioGitInvalidRef
		}
		if req.Message = strings.TrimSpace(req.Message); len(req.Message) > 16<<10 || strings.ContainsRune(req.Message, 0) {
			return invalid("invalid_request", "The tag message is not valid.")
		}
	case "push":
		if name, err := sanitizeGitRef(req.Remote); err != nil || name != req.Remote {
			return invalid("git_remote_name_invalid", "This is not a valid name for a remote.")
		}
	}
	return nil
}

var errCodeStudioGitTagName = codeStudioGitError(http.StatusBadRequest, "git_tag_name_invalid", "This is not a valid name for a tag.")

// codeStudioGitRefNameValid follows git check-ref-format. Unlike sanitizeGitRef it accepts
// every tag Git accepts (v1.0+build, release#3), so a listed tag can also be deleted.
func codeStudioGitRefNameValid(name string) bool {
	if name == "" || len(name) > 200 || name == "@" || strings.HasPrefix(name, "-") || strings.HasSuffix(name, ".") ||
		strings.Contains(name, "..") || strings.Contains(name, "@{") || strings.ContainsAny(name, " ~^:?*[\\") {
		return false
	}
	for i := 0; i < len(name); i++ {
		if name[i] < 0x20 || name[i] == 0x7f {
			return false
		}
	}
	for _, part := range strings.Split(name, "/") {
		if part == "" || strings.HasPrefix(part, ".") || strings.HasSuffix(part, ".lock") {
			return false
		}
	}
	return true
}

// run changes one tag and returns the commit it names.
func (req codeStudioGitTagRequest) run(ctx context.Context, b codeStudioBackend) (string, error) {
	if _, err := codeStudioGitRootState(ctx, b); err != nil {
		return "", err
	}
	if req.Action == "create" {
		return req.create(ctx, b)
	}
	ref := "refs/tags/" + req.Name
	found, err := codeStudioGitOutput(ctx, b, nil, codeStudioGitTimeout, "rev-parse", "--verify", "--quiet", ref+"^0")
	if err != nil {
		return "", err
	}
	hash := strings.TrimSpace(found.Output)
	if found.ExitCode != 0 || hash == "" {
		return "", codeStudioGitError(http.StatusNotFound, "git_tag_not_found", "This tag does not exist.")
	}
	if req.Action == "delete" {
		result, err := codeStudioGitOutput(ctx, b, nil, codeStudioGitTimeout, "tag", "-d", "--", req.Name)
		if err == nil && result.ExitCode != 0 {
			err = codeStudioGitFailure(result)
		}
		return hash, err
	}
	remotes, err := codeStudioGitRemotes(ctx, b)
	if err != nil {
		return "", err
	}
	if !slices.Contains(remotes, req.Remote) {
		return "", codeStudioGitError(http.StatusNotFound, "git_remote_not_found", "This remote does not exist.")
	}
	// One full refspec without "+": never another ref, never a forced update.
	switch failure := codeStudioGitRemoteExec(ctx, b, req.Remote, "push", "--no-follow-tags", "--recurse-submodules=no", "--", req.Remote, ref+":"+ref); failure {
	case "":
		return hash, nil
	case "git_tag_exists":
		return "", codeStudioGitError(http.StatusConflict, "git_remote_tag_exists", "The remote already has another tag with this name.")
	case "git_auth_failed":
		return "", codeStudioGitError(http.StatusBadGateway, failure, "Check the Git credentials in this workspace.")
	default:
		return "", codeStudioGitError(http.StatusBadGateway, "git_sync_failed", "Check the remote and network in this workspace.")
	}
}

func (req codeStudioGitTagRequest) create(ctx context.Context, b codeStudioBackend) (string, error) {
	hash, _, err := codeStudioGitCommitOf(ctx, b, req.Hash)
	if err != nil {
		return "", err
	}
	if hash == "" {
		return "", errCodeStudioGitRefNotFound
	}
	// tag.gpgSign would turn a plain tag into a signed one and open an editor for its text.
	args := []string{"-c", "tag.gpgSign=false", "tag"}
	if req.Message != "" {
		args = []string{"tag", "-a", "-m", req.Message}
	}
	result, err := codeStudioGitOutput(ctx, b, nil, codeStudioGitTimeout, append(args, "--", req.Name, hash)...)
	if err != nil || result.ExitCode == 0 {
		return hash, err
	}
	text := strings.ToLower(result.Output)
	switch {
	case strings.Contains(text, "already exists"), strings.Contains(text, "' exists; cannot create"):
		return "", codeStudioGitError(http.StatusConflict, "git_tag_exists", "A tag with this name already exists.")
	case strings.Contains(text, "not a valid tag name"):
		return "", errCodeStudioGitTagName
	case strings.Contains(text, "failed to sign the data"), strings.Contains(text, "unable to sign the tag"):
		return "", codeStudioGitError(http.StatusConflict, "git_sign_failed", "Git could not sign the tag. Create it in the terminal instead.")
	}
	return "", codeStudioGitFailure(result)
}
