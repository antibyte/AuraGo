package server

import (
	"context"
	"crypto/sha1" //nolint:gosec // Git names its objects with SHA-1.
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"hash"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
)

// How the Git routes of the workbench run Git and report its failures: standard output
// is separated from diagnostics, and every failure becomes a stable code.

// codeStudioGitTimeout ends a local Git command of these routes. It is generous: a busy
// host or a slow SSH connection is no reason to fail. A variable only for the tests that
// run real commands behind a real backend.
var codeStudioGitTimeout = 30 * time.Second

// codeStudioGitStdoutScript runs its arguments and passes standard output through
// unchanged. Both workspace transports merge standard error into the result, so a warning
// (a broken .gitattributes line, an unreadable global configuration, GIT_TRACE) would
// otherwise become file content or a list entry. Diagnostics are collected apart and
// follow only after a failure, where they are the reason.
const codeStudioGitStdoutScript = `exec 3>&1
err=$("$@" 2>&1 >&3 3>&-) && exit 0
code=$?
printf "%s" "$err"
exit "$code"`

// codeStudioGitStateScript reports what the guards of undo, amend, tags and remotes need
// in one round trip, as NUL-terminated key=value records.
const codeStudioGitStateScript = `cd "$3" || exit 1
dir=$("$@" rev-parse --git-dir 2>/dev/null) || exec "$@" rev-parse --git-dir
printf 'prefix=%s\000' "$("$@" rev-parse --show-prefix 2>/dev/null)"
printf 'head=%s\000' "$("$@" rev-parse --verify --quiet HEAD 2>/dev/null)"
printf 'branch=%s\000' "$("$@" symbolic-ref --quiet HEAD 2>/dev/null)"
if [ -s "$("$@" rev-parse --git-path shallow 2>/dev/null)" ]; then printf 'shallow=1\000'; fi
for name in MERGE_HEAD CHERRY_PICK_HEAD REVERT_HEAD rebase-merge rebase-apply sequencer BISECT_LOG; do
  if [ -e "$dir/$name" ]; then printf 'running=%s\000' "$name"; fi
done
exit 0`

// codeStudioGitBoundedScript stops Git as soon as "$1" bytes arrived: a frequent word in a
// large repository would otherwise send all of its lines. Status and diagnostics travel
// beside the pipe and follow the output only after a failure.
const codeStudioGitBoundedScript = `max=$1
shift
exec 3>&1
err=$({ { "$@" 2>&4 3>&- 4>&- || echo "status=$?" >&4; } | head -c "$max" >&3; } 4>&1)
case "$err" in *status=*) ;; *) exit 0 ;; esac
code=${err##*status=}
printf "%s" "${err%status=*}"
exit "$code"`

// codeStudioGitReadEnv goes with every Git command that only reads: it takes no lock that a
// commit in the terminal needs, and loads nothing from the remote of a partial clone. A
// command that writes must be able to do both. Only git diff still notes the new time of a
// file that was touched and not changed: Git would list such a file as changed otherwise.
var codeStudioGitReadEnv = []string{"GIT_OPTIONAL_LOCKS=0", "GIT_NO_LAZY_FETCH=1"}

// codeStudioGitEnglish: the answers are parsed, and nobody could answer a prompt.
var codeStudioGitEnglish = []string{"LC_ALL=C", "GIT_TERMINAL_PROMPT=0"}

// codeStudioGitReads reports whether a Git command only reads. One that is not listed here
// may write.
func codeStudioGitReads(args []string) bool {
	for len(args) > 2 && args[0] == "-c" {
		args = args[2:]
	}
	if len(args) == 0 {
		return false
	}
	command, rest := args[0], args[1:]
	switch command {
	case "blame", "cat-file", "diff", "for-each-ref", "grep", "log", "ls-files", "ls-tree", "merge-base", "rev-list", "rev-parse", "show", "status":
		return true
	case "branch":
		return slices.Equal(rest, []string{"-a"}) || slices.Equal(rest, []string{"--show-current"})
	case "config":
		return slices.ContainsFunc(rest, func(arg string) bool { return strings.HasPrefix(arg, "--get") })
	case "hash-object":
		return !slices.Contains(rest, "-w")
	case "remote":
		return len(rest) == 0 || rest[0] == "get-url"
	case "stash":
		return len(rest) > 0 && (rest[0] == "list" || rest[0] == "show")
	}
	return false
}

// codeStudioGitCommand is the Git command args in the folder root.
func codeStudioGitCommand(root string, env []string, args ...string) []string {
	if codeStudioGitReads(args) {
		env = append(slices.Clone(env), codeStudioGitReadEnv...)
	}
	var command []string
	if len(env) > 0 {
		command = append([]string{"env"}, env...)
	}
	return append(append(command, "git", "-C", root, "--literal-pathspecs"), args...)
}

// codeStudioGitScript runs a constant script that only reads. Its arguments are the Git
// command of the workspace followed by args; none of them is ever part of the script text.
func codeStudioGitScript(ctx context.Context, b codeStudioBackend, script string, stdin []byte, timeout time.Duration, args ...string) (codeStudioExecResult, error) {
	command := append([]string{"git", "-C", b.Info().Root, "--literal-pathspecs"}, args...)
	return codeStudioGitShell(ctx, b, script, stdin, timeout, command...)
}

// codeStudioGitShell runs a script that only reads.
func codeStudioGitShell(ctx context.Context, b codeStudioBackend, script string, stdin []byte, timeout time.Duration, args ...string) (codeStudioExecResult, error) {
	return codeStudioGitRun(ctx, b, codeStudioGitReadEnv, script, stdin, timeout, args...)
}

// codeStudioGitRun pins the language Git answers in and never prompts. Standard input is
// always attached: that transport bounds the output and waits for the real exit code.
func codeStudioGitRun(ctx context.Context, b codeStudioBackend, env []string, script string, stdin []byte, timeout time.Duration, args ...string) (codeStudioExecResult, error) {
	if stdin == nil {
		stdin = []byte{}
	}
	argv := slices.Concat([]string{"env"}, codeStudioGitEnglish, env, []string{"sh", "-c", script, "aurago-git"}, args)
	return b.Exec(ctx, argv, "", stdin, timeout)
}

// codeStudioGitOutput runs Git; a successful result holds standard output only.
func codeStudioGitOutput(ctx context.Context, b codeStudioBackend, stdin []byte, timeout time.Duration, args ...string) (codeStudioExecResult, error) {
	var env []string
	if codeStudioGitReads(args) {
		env = codeStudioGitReadEnv
	}
	return codeStudioGitRun(ctx, b, env, codeStudioGitStdoutScript, stdin, timeout, append([]string{"git", "-C", b.Info().Root, "--literal-pathspecs"}, args...)...)
}

// codeStudioGitRead returns the complete standard output of a Git command that must succeed.
func codeStudioGitRead(ctx context.Context, b codeStudioBackend, timeout time.Duration, args ...string) (string, error) {
	result, err := codeStudioGitOutput(ctx, b, nil, timeout, args...)
	if err != nil {
		return "", err
	}
	if result.ExitCode != 0 {
		return "", codeStudioGitFailure(result)
	}
	if len(result.Output) > codeStudioExecOutputLimit {
		return "", errCodeStudioGitTooLarge
	}
	return result.Output, nil
}

// codeStudioGitLong runs a Git command for as long as it needs, up to limit, and never asks
// for a message. When ctx ends before that, Git is told to stop and can take its lock files
// away.
func codeStudioGitLong(ctx context.Context, b codeStudioBackend, limit time.Duration, long bool, args ...string) (codeStudioExecResult, error) {
	argv := codeStudioGitCommand(b.Info().Root, append(slices.Clone(codeStudioGitEnglish), "GCM_INTERACTIVE=never", "GIT_EDITOR=:", "GIT_SEQUENCE_EDITOR=:"), args...)
	repo, below := b.(codeStudioGitRepoBackend)
	if below {
		argv, b = repo.guarded(argv), repo.codeStudioBackend
	}
	streams, err := codeStudioStreamsOf(b)
	if err != nil {
		return codeStudioExecResult{}, err
	}
	ctx, cancel := context.WithTimeout(ctx, limit)
	defer cancel()
	output := newCodeStudioCappedBuffer(codeStudioExecOutputLimit)
	code, err := streams.Stream(ctx, codeStudioStream{Argv: argv, Stdout: output, Stderr: output, Long: long})
	result := codeStudioExecResult{ExitCode: code, Output: output.String()}
	if err == nil && below {
		err = codeStudioGitRepoRefusal(result)
	}
	return result, err
}

// codeStudioGitBounded returns at most limit bytes of standard output and whether there was
// more. A cut result says nothing about the exit code: Git was stopped.
func codeStudioGitBounded(ctx context.Context, b codeStudioBackend, limit int, timeout time.Duration, command ...string) (codeStudioExecResult, bool, error) {
	result, err := codeStudioGitShell(ctx, b, codeStudioGitBoundedScript, nil, timeout, append([]string{strconv.Itoa(limit + 1)}, command...)...)
	if err != nil || len(result.Output) <= limit {
		return result, false, err
	}
	return codeStudioExecResult{Output: result.Output[:limit]}, true, nil
}

// ---- failures ----

func codeStudioGitError(status int, code, message string) error {
	return &codeStudioRemoteError{Status: status, Code: code, Message: message}
}

var (
	errCodeStudioGitTooLarge      = codeStudioGitError(http.StatusRequestEntityTooLarge, "git_output_too_large", "Git returned more data than can be shown.")
	errCodeStudioGitInvalidPath   = codeStudioGitError(http.StatusBadRequest, "invalid_path", "This path is not a file in the workspace.")
	errCodeStudioGitInvalidRef    = codeStudioGitError(http.StatusBadRequest, "git_invalid_ref", "This is not a valid revision.")
	errCodeStudioGitRefNotFound   = codeStudioGitError(http.StatusNotFound, "git_ref_not_found", "This commit does not exist in the repository.")
	errCodeStudioGitUnreadable    = codeStudioGitError(http.StatusBadGateway, "git_blob_unreadable", "Git did not return the exact content of this file.")
	errCodeStudioGitObjectMissing = codeStudioGitError(http.StatusConflict, "git_object_missing", "This content is not in the workspace yet: it was cloned only in part. Fetch it in the terminal.")
	errCodeStudioGitDiffChanged   = codeStudioGitError(http.StatusConflict, "git_diff_changed", "The file changed in the meantime. Review it again.")
	errCodeStudioGitHeadChanged   = codeStudioGitError(http.StatusConflict, "git_head_changed", "The last commit changed in the meantime.")
	errCodeStudioGitPublished     = codeStudioGitError(http.StatusConflict, "git_commit_published", "This commit is already on a remote and cannot be changed.")
	errCodeStudioGitRunning       = codeStudioGitError(http.StatusConflict, "git_operation_running", "Finish the running merge, rebase, cherry-pick or revert first.")
	errCodeStudioGitSpecialFile   = codeStudioGitError(http.StatusConflict, "git_special_file", "This is a symbolic link or a submodule, not a text file.")
	errCodeStudioGitSubfolder     = codeStudioGitError(http.StatusConflict, "git_workspace_subfolder", "This workspace is only a part of a larger repository.")
)

// codeStudioGitFailure turns a failed command into a stable code. Git's own words go to
// the log at most (see writeGitError), never into the answer.
func codeStudioGitFailure(result codeStudioExecResult) error {
	text := strings.ToLower(result.Output)
	has := func(parts ...string) bool {
		for _, part := range parts {
			if strings.Contains(text, part) {
				return true
			}
		}
		return false
	}
	switch {
	case result.ExitCode == 127:
		return codeStudioGitError(http.StatusConflict, "git_not_installed", "Git is not installed in this workspace.")
	case codeStudioGitNotRepository(text):
		return codeStudioGitError(http.StatusConflict, "git_not_repository", "This folder is not a Git repository.")
	case has("lazy fetching disabled", "from promisor remote"):
		return errCodeStudioGitObjectMissing
	case has("dubious ownership"):
		return codeStudioGitError(http.StatusConflict, "git_unsafe_repository", "Git refuses this repository because another user owns it.")
	case has(".lock': file exists", "cannot lock ref", "unable to lock", "could not lock"):
		return codeStudioGitError(http.StatusConflict, "git_locked", "Another Git command is running in this repository. Try again.")
	case codeStudioGitIdentityMissing(text):
		return codeStudioGitError(http.StatusConflict, "git_identity_required", "Set your name and email for Git first.")
	case has("overwritten by checkout", "overwritten by merge", "overwritten by cherry-pick", "overwritten by revert",
		"would be removed by", "would lose untracked files", "not uptodate. cannot merge"): // the page looks for these words
		return codeStudioGitError(http.StatusConflict, "git_would_overwrite", "Local changes would be overwritten by checkout. Commit or stash them first.")
	case has("you have unstaged changes", "index contains uncommitted changes"):
		return errCodeStudioGitDirty
	case has("not possible to fast-forward"):
		return codeStudioGitError(http.StatusConflict, "git_diverged", "The settings of this repository allow only a fast-forward, and the branches have diverged.")
	case has("refusing to merge unrelated histories"):
		return codeStudioGitError(http.StatusConflict, "git_unrelated_histories", "These histories have no commit in common.")
	case has("not fully merged"):
		return codeStudioGitError(http.StatusConflict, "git_branch_not_merged", "This branch is not fully merged: some of its commits are on no other branch.")
	case has("a branch named"):
		return codeStudioGitError(http.StatusConflict, "git_branch_exists", "A branch with this name already exists.")
	case has("invalid reference: ", "error: branch '"):
		return codeStudioGitError(http.StatusNotFound, "git_branch_not_found", "This branch does not exist.")
	case has("already checked out at", "already used by worktree"):
		return codeStudioGitError(http.StatusConflict, "git_branch_in_use", "This branch is checked out in another folder.")
	case has("resolve your current index first"):
		return codeStudioGitError(http.StatusConflict, "git_conflicts_unresolved", "Resolve the conflicts first.")
	case has("do not have the initial commit yet"):
		return codeStudioGitError(http.StatusConflict, "git_no_commit", "The repository has no commit yet.")
	case has("ignored by one of your .gitignore files"):
		return codeStudioGitError(http.StatusConflict, "git_path_ignored", "Git ignores this file.")
	case has("did not match any file", "no such path"):
		return codeStudioGitError(http.StatusNotFound, "git_path_not_found", "Git does not find this file.")
	case has("no space left on device"):
		return codeStudioGitError(http.StatusInsufficientStorage, "git_disk_full", "The disk of this workspace is full.")
	case has("permission denied", "read-only file system", "operation not permitted", "insufficient permission"):
		return codeStudioGitError(http.StatusConflict, "git_permission_denied", "Git may not write to this repository.")
	}
	detail, _ := capCodeStudioExecOutput(codeStudioGitScrub(strings.TrimSpace(result.Output)), 2000)
	return &codeStudioRemoteError{Status: http.StatusBadGateway, Code: "git_failed", Message: "Git could not finish this step.",
		Err: fmt.Errorf("git exited with %d: %s", result.ExitCode, detail)}
}

var (
	codeStudioGitUserInfo    = regexp.MustCompile(`([A-Za-z][A-Za-z0-9+.-]*://)[^/\s]*@`)
	codeStudioGitQuerySecret = regexp.MustCompile(`(?i)([?&][^=&\s]*(?:token|key|secret|password|auth)[^=&\s]*=)[^&\s]+`)
)

// codeStudioGitScrub removes credentials of URLs from Git and hook output.
func codeStudioGitScrub(text string) string {
	return codeStudioGitQuerySecret.ReplaceAllString(codeStudioGitUserInfo.ReplaceAllString(text, "$1"), "$1***")
}

// writeGitError is writeCodeStudioOpError for the Git routes: a command that took too long
// has a code of its own, and the log names the route.
func (h codeStudioHandlers) writeGitError(w http.ResponseWriter, r *http.Request, err error) {
	coded := codeStudioAnswerTo(err)
	if errors.Is(coded.Err, context.DeadlineExceeded) {
		coded = &codeStudioRemoteError{Status: http.StatusGatewayTimeout, Code: "git_timeout", Message: "Git took too long.", Err: err}
	}
	if coded.Err != nil && r.Context().Err() == nil && h.server != nil && h.server.Logger != nil {
		h.server.Logger.Warn("code studio git request failed", "route", r.URL.Path, "code", coded.Code,
			"error", codeStudioGitScrub(coded.Err.Error()))
	}
	writeCodeStudioRemoteError(w, coded)
}

// gitPost checks the gate of a writing route and reads its body.
func (h codeStudioHandlers) gitPost(w http.ResponseWriter, r *http.Request, body any) bool {
	if !h.permit(w, r, http.MethodPost, desktopScopeWrite, desktopWrite) {
		return false
	}
	return h.codeStudioBody(w, r, body)
}

// codeStudioGitCodedPath is codeStudioGitRequestPath for the routes whose errors all have a code.
func codeStudioGitCodedPath(r *http.Request, raw string) (string, error) {
	rel, err := codeStudioGitRequestPath(r, raw)
	if _, coded := err.(*codeStudioRemoteError); err != nil && !coded {
		err = errCodeStudioGitInvalidPath
	}
	return rel, err
}

// gitPath checks a path from a request before anything runs and returns it relative to the
// repository of the request.
func (h codeStudioHandlers) gitPath(w http.ResponseWriter, r *http.Request, raw string) (string, bool) {
	rel, err := codeStudioGitCodedPath(r, raw)
	if err != nil {
		writeCodeStudioOpError(w, err)
		return "", false
	}
	return rel, true
}

// ---- objects, index and attributes ----

var codeStudioGitObjectPattern = regexp.MustCompile(`^(?:[0-9a-f]{40}|[0-9a-f]{64})$`)

// codeStudioGitBlobID is the name Git gives content. Comparing it proves that the bytes
// that arrived are the bytes in the object database. width is the length of the names in
// this repository (SHA-1 or SHA-256).
func codeStudioGitBlobID(content []byte, width int) string {
	var digest hash.Hash = sha1.New() //nolint:gosec // The object format of Git, not a security decision.
	if width == sha256.Size*2 {
		digest = sha256.New()
	}
	fmt.Fprintf(digest, "blob %d\x00", len(content))
	digest.Write(content)
	return hex.EncodeToString(digest.Sum(nil))
}

const (
	codeStudioGitModeFile       = "100644"
	codeStudioGitModeExecutable = "100755"
	codeStudioGitModeSubmodule  = "160000"
)

type codeStudioGitEntry struct {
	Mode, Hash string
	Stage      int   // index entries: 0, or 1 to 3 in a conflict
	Size       int64 // tree entries of files only
}

// codeStudioGitIndexEntries returns the entries of exactly one path: none when it is not
// tracked, one, or up to three stages in a conflict.
func codeStudioGitIndexEntries(ctx context.Context, b codeStudioBackend, rel string) ([]codeStudioGitEntry, error) {
	output, err := codeStudioGitRead(ctx, b, codeStudioGitTimeout, "ls-files", "-s", "-z", "--", rel)
	if err != nil {
		return nil, err
	}
	entries := []codeStudioGitEntry{}
	for _, record := range strings.Split(output, "\x00") {
		meta, path, ok := strings.Cut(record, "\t")
		fields := strings.Fields(meta)
		// A folder lists the files below it. They are not this path.
		if !ok || path != rel || len(fields) != 3 || !codeStudioGitObjectPattern.MatchString(fields[1]) {
			continue
		}
		stage := strings.Index("0123", fields[2])
		if len(fields[2]) != 1 || stage < 0 {
			continue
		}
		entries = append(entries, codeStudioGitEntry{Mode: fields[0], Hash: fields[1], Stage: stage})
	}
	return entries, nil
}

// codeStudioGitAttributes returns the attributes that are set for one path.
func codeStudioGitAttributes(ctx context.Context, b codeStudioBackend, rel string, names ...string) (map[string]string, error) {
	args := append(append([]string{"check-attr", "-z"}, names...), "--", rel)
	output, err := codeStudioGitRead(ctx, b, codeStudioGitTimeout, args...)
	if err != nil {
		return nil, err
	}
	set := map[string]string{}
	fields := strings.Split(output, "\x00")
	for i := 0; i+2 < len(fields); i += 3 {
		if value := fields[i+2]; value != "unspecified" && value != "unset" {
			set[fields[i+1]] = value
		}
	}
	return set, nil
}

// ---- revisions and repository state ----

// codeStudioGitRevision is a commit a client may name: HEAD, a (shortened) hash, or the
// first parent of one of them.
type codeStudioGitRevision struct {
	Name   string
	Parent bool
}

func parseCodeStudioGitRevision(raw string) (codeStudioGitRevision, error) {
	name, parent := strings.CutSuffix(raw, "^")
	if name != "HEAD" && !codeStudioGitHashPattern.MatchString(name) {
		return codeStudioGitRevision{}, errCodeStudioGitInvalidRef
	}
	return codeStudioGitRevision{Name: name, Parent: parent}, nil
}

// Commit returns the full hash, or "" when there is none: HEAD of a repository without
// commits, or the parent of a first commit.
func (rev codeStudioGitRevision) Commit(ctx context.Context, b codeStudioBackend) (string, error) {
	hash, parents, err := codeStudioGitCommitOf(ctx, b, rev.Name)
	if err != nil || !rev.Parent {
		return hash, err
	}
	if len(parents) == 0 {
		return "", nil
	}
	return parents[0], nil
}

// codeStudioGitCommitOf resolves HEAD or a hash to a commit and its parents.
func codeStudioGitCommitOf(ctx context.Context, b codeStudioBackend, name string) (string, []string, error) {
	result, err := codeStudioGitOutput(ctx, b, nil, codeStudioGitTimeout, "rev-list", "--parents", "--max-count=1", name+"^0", "--")
	if err != nil {
		return "", nil, err
	}
	if result.ExitCode != 0 {
		// Anything else (a damaged object, a foreign owner) must not look like "no commits".
		if !strings.Contains(result.Output, "bad revision") {
			return "", nil, codeStudioGitFailure(result)
		}
		if name == "HEAD" {
			return "", nil, nil
		}
		return "", nil, errCodeStudioGitRefNotFound
	}
	fields := strings.Fields(result.Output)
	if len(fields) == 0 {
		return "", nil, errCodeStudioGitRefNotFound
	}
	// A branch can be called "beef". Only an object name may answer for a hash.
	if name != "HEAD" && !strings.HasPrefix(fields[0], strings.ToLower(name)) {
		return "", nil, errCodeStudioGitRefNotFound
	}
	return fields[0], fields[1:], nil
}

type codeStudioGitRepoState struct {
	Prefix  string // path of the workspace inside the repository, "" at its root
	Head    string // "" before the first commit
	Branch  string // full ref name, "" when HEAD is detached
	Running bool   // merge, rebase, cherry-pick, revert, am or bisect
	Shallow bool   // the older commits were not cloned
}

func codeStudioGitState(ctx context.Context, b codeStudioBackend) (codeStudioGitRepoState, error) {
	state := codeStudioGitRepoState{}
	result, err := codeStudioGitScript(ctx, b, codeStudioGitStateScript, nil, codeStudioGitTimeout)
	if err != nil {
		return state, err
	}
	if result.ExitCode != 0 {
		return state, codeStudioGitFailure(result)
	}
	return parseCodeStudioGitState(result.Output)
}

func parseCodeStudioGitState(output string) (codeStudioGitRepoState, error) {
	state, seen := codeStudioGitRepoState{}, false
	for _, record := range strings.Split(output, "\x00") {
		key, value, _ := strings.Cut(record, "=")
		switch key {
		case "prefix":
			state.Prefix = value
		case "head":
			state.Head = value
		case "branch":
			state.Branch, seen = value, true
		case "running":
			state.Running = true
		case "shallow":
			state.Shallow = true
		}
	}
	if !seen || state.Head != "" && !codeStudioGitObjectPattern.MatchString(state.Head) {
		return state, codeStudioGitFailure(codeStudioExecResult{Output: "unexpected repository state"})
	}
	return state, nil
}

// codeStudioGitRootState refuses a workspace below the root of its repository, where the
// change would reach the project around it.
func codeStudioGitRootState(ctx context.Context, b codeStudioBackend) (codeStudioGitRepoState, error) {
	state, err := codeStudioGitState(ctx, b)
	if err == nil && state.Prefix != "" {
		err = errCodeStudioGitSubfolder
	}
	return state, err
}

// checkRewrite allows a change of the last commit only while it is still the one the user
// saw, nothing else is in progress and no remote has it.
func (state codeStudioGitRepoState) checkRewrite(ctx context.Context, b codeStudioBackend, head string) error {
	if state.Head == "" || state.Head != head {
		return errCodeStudioGitHeadChanged
	}
	if state.Running {
		return errCodeStudioGitRunning
	}
	remote, err := codeStudioGitRead(ctx, b, codeStudioGitTimeout, "for-each-ref", "--count=1", "--contains", head, "--format=%(refname)", "refs/remotes")
	if err != nil {
		return err
	}
	if remote != "" {
		return errCodeStudioGitPublished
	}
	return nil
}
