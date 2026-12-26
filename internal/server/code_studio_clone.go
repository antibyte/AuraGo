package server

import (
	"context"
	"crypto/rand"
	"net"
	"net/http"
	"net/url"
	pathpkg "path"
	"regexp"
	"strings"
	"time"

	"aurago/internal/desktop"
)

// Cloning a repository. The clone is a run, so progress, output and stopping come from the
// run service. The work is done by code_studio_new_folder.sh in the workspace: it allows
// only https and ssh, asks nothing and removes a clone that was not finished.

const (
	codeStudioCloneCheckTime = 30 * time.Second

	// codeStudioCloneCommand is what the process list shows, with the address and the folder
	// behind it. Everything else travels in the environment.
	codeStudioCloneCommand = `set -- clone "$CLONE_ROOT" "$2" "$CLONE_MARK" "$1" "$CLONE_BRANCH" "$CLONE_HTTP"; eval "$CLONE_STEPS"`

	codeStudioCloneStopped    = "clone_stopped"
	codeStudioCloneSubmodules = "clone_has_submodules"
)

var (
	errCodeStudioCloneURL         = codeStudioProjectError(http.StatusBadRequest, "clone_url_invalid", "Use an https or ssh address, or user@host:path.")
	errCodeStudioCloneCredentials = codeStudioProjectError(http.StatusBadRequest, "clone_credentials_in_url", "The address must not contain a password or token. Save the login with Git in the terminal of the workspace, then clone without it.")
	errCodeStudioCloneHTTP        = codeStudioProjectError(http.StatusBadRequest, "clone_http_public", "Use https for this server. Addresses with http work only for servers in your own network.")
	errCodeStudioCloneBranch      = codeStudioProjectError(http.StatusBadRequest, "clone_branch_invalid", "This is not a valid name of a branch or tag.")
	errCodeStudioCloneNetwork     = codeStudioProjectError(http.StatusConflict, "network_disabled", "The local workspace has no network access. Allow it in the settings of Code Studio first.")
	errCodeStudioCloneNotYet      = codeStudioProjectError(http.StatusConflict, "network_not_yet", "Network access is allowed now. The container gets it when it is replaced.")
)

// codeStudioClone is a checked request.
type codeStudioClone struct {
	url    string
	name   string // of the repository
	target string // relative to the workspace
	branch string // or tag; empty means the default branch
	http   bool   // the server is in the own network and may use http
}

func (c codeStudioClone) dir() string { return codeStudioWorkspaceRoot + "/" + c.target }

// handleClone is POST /api/code-studio/clone: starts a run that clones a repository into a
// new folder and answers with it.
func (h codeStudioHandlers) handleClone(w http.ResponseWriter, r *http.Request) {
	var body struct {
		URL    string `json:"url"`
		Dir    string `json:"dir"` // the new folder; empty means the name of the repository
		Branch string `json:"branch"`
	}
	if !h.readProjectRequest(w, r, desktopScopeWrite, desktopExecute, &body) {
		return
	}
	clone, err := newCodeStudioClone(body.URL, body.Dir, body.Branch)
	if err != nil {
		h.writeProjectError(w, r, err)
		return
	}
	run, err := h.startClone(r, clone)
	if err != nil {
		h.writeProjectError(w, r, err)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	writeJSON(w, struct {
		codeStudioRun
		// The whole path, unlike the field of the run, which every later answer has.
		Dir string `json:"dir"`
	}{run, clone.dir()})
}

func newCodeStudioClone(address, dir, branch string) (codeStudioClone, error) {
	clone, err := parseCodeStudioCloneURL(strings.TrimSpace(address))
	if err != nil {
		return codeStudioClone{}, err
	}
	if branch = strings.TrimSpace(branch); branch != "" {
		if clone.branch, err = sanitizeGitRef(branch); err != nil {
			return codeStudioClone{}, errCodeStudioCloneBranch
		}
	}
	if strings.TrimSpace(dir) == "" {
		dir = clone.name
	}
	clone.target, err = codeStudioNewFolderPath(dir)
	return clone, err
}

// parseCodeStudioCloneURL accepts what checkCodeStudioGitRemoteURL accepts, but http only
// for servers in the own network, and is stricter with a user name that can be a token.
func parseCodeStudioCloneURL(raw string) (codeStudioClone, error) {
	if err := checkCodeStudioGitRemoteURL(raw); err != nil {
		if coded, ok := err.(*codeStudioRemoteError); ok && coded.Code == "git_remote_url_password" {
			return codeStudioClone{}, errCodeStudioCloneCredentials
		}
		return codeStudioClone{}, errCodeStudioCloneURL
	}
	clone := codeStudioClone{url: raw}
	_, path, _ := strings.Cut(raw, ":")
	if before, rest, found := strings.Cut(raw, "://"); found {
		address, err := url.Parse(raw)
		if err != nil {
			return codeStudioClone{}, errCodeStudioCloneURL
		}
		clone.url, path = strings.ToLower(before)+"://"+rest, address.Path
		if address.Scheme != "ssh" && codeStudioLooksSecret(address.User.Username()) {
			return codeStudioClone{}, errCodeStudioCloneCredentials
		}
		if clone.http = address.Scheme == "http"; clone.http && !codeStudioHostIsPrivate(address.Hostname()) {
			return codeStudioClone{}, errCodeStudioCloneHTTP
		}
	}
	clone.name = strings.TrimSuffix(pathpkg.Base(strings.TrimRight(path, "/")), ".git")
	return clone, nil
}

// codeStudioLooksSecret: a long user name of letters and digits is more likely a token.
func codeStudioLooksSecret(user string) bool {
	return len(user) >= 20 && strings.ContainsAny(user, "0123456789") && strings.ContainsFunc(user, func(r rune) bool {
		return 'a' <= r && r <= 'z' || 'A' <= r && r <= 'Z'
	})
}

func codeStudioHostIsPrivate(host string) bool {
	if ip := net.ParseIP(host); ip != nil {
		return ip.IsLoopback() || ip.IsPrivate()
	}
	host = strings.ToLower(host)
	if !strings.Contains(host, ".") {
		return host != "" && host[0] > '9' // 134744072 and 0x8080808 are addresses as well
	}
	for _, zone := range []string{".local", ".lan", ".home.arpa", ".internal", ".localhost"} {
		if strings.HasSuffix(host, zone) {
			return true
		}
	}
	return false
}

func (h codeStudioHandlers) startClone(r *http.Request, clone codeStudioClone) (codeStudioRun, error) {
	ctx := r.Context()
	workspace, err := codeStudioWorkspaceID(r)
	if err != nil {
		return codeStudioRun{}, err
	}
	if workspace == codeStudioLocalWorkspaceID {
		svc, _, err := h.server.getDesktopService(ctx)
		if err != nil {
			return codeStudioRun{}, codeStudioUnavailableError{err}
		}
		if !svc.Config().CodeStudio.AllowNetwork {
			return codeStudioRun{}, errCodeStudioCloneNetwork
		}
		// A container in use keeps what it was started with; one that does not run is refused below.
		if status := svc.CodeContainer().Status(ctx); status.Running && status.StartNeeded == desktop.CodeContainerNetwork {
			return codeStudioRun{}, errCodeStudioCloneNotYet
		}
	}
	runs, err := h.runService()
	if err != nil {
		return codeStudioRun{}, err
	}
	b, err := h.backendFor(r)
	if err != nil {
		return codeStudioRun{}, err
	}
	release, err := h.reserveNewFolder(b.Info().ID, clone.target)
	if err != nil {
		return codeStudioRun{}, err
	}
	mark, private := rand.Text(), ""
	if clone.http {
		private = "http"
	}
	if err := execCodeStudioNewFolder(ctx, b, codeStudioCloneCheckTime, nil, "check", clone.target, mark); err != nil {
		release()
		return codeStudioRun{}, err
	}
	run, err := runs.Start(ctx, b, codeStudioRunSpec{Name: "Clone " + clone.name, Kind: codeStudioRunKindClone, Cwd: codeStudioWorkspaceRoot, Dir: clone.target,
		Argv: []string{"sh", "-c", codeStudioCloneCommand, "git clone", clone.url, clone.target},
		Env: map[string]string{"CLONE_STEPS": codeStudioNewFolderScript, "CLONE_ROOT": b.Info().Root, "CLONE_MARK": mark,
			"CLONE_BRANCH": clone.branch, "CLONE_HTTP": private},
		Settle: func(final codeStudioRunFinal, output []byte) codeStudioRunFinal {
			defer release()
			return h.settleClone(b, clone, mark, final, output)
		}})
	if err != nil {
		release()
	}
	return run, err
}

// settleClone says how the clone ended and removes what a killed one has left.
func (h codeStudioHandlers) settleClone(b codeStudioBackend, clone codeStudioClone, mark string, final codeStudioRunFinal, output []byte) codeStudioRunFinal {
	if final.ExitCode != nil && *final.ExitCode == 0 {
		// Complete, also if a stop came in the last moment.
		if final.State = codeStudioRunExited; final.ReasonCode != codeStudioRunStopIncomplete {
			final.ReasonCode, final.Reason = h.cloneNotice(b, clone)
		}
		ctx, cancel := context.WithTimeout(context.Background(), codeStudioCloneCheckTime)
		defer cancel()
		h.forgetGitConsent(ctx, b.Info().ID, clone.dir())
		h.notifyWorkspaceChange(b.Info().ID, clone.dir())
		return final
	}
	switch {
	case final.State == codeStudioRunStopped && final.ReasonCode == "":
		final.ReasonCode, final.Reason = codeStudioCloneStopped, "The clone was stopped."
	case final.State == codeStudioRunExited && final.ReasonCode == "":
		final.ReasonCode, final.Reason = codeStudioCloneFailure(*final.ExitCode, output)
	}
	if final.ExitCode == nil || *final.ExitCode > 128 { // a signal, so it could not clean up itself
		if err := cleanCodeStudioNewFolder(b, clone.target, mark); err != nil {
			h.warnCodeStudioFiles("Code Studio could not remove a stopped clone", "workspace", b.Info().ID, "error", err)
			final.Reason += " A part of it can still be in " + clone.dir() + ". Clone into this folder again, or delete it."
		}
	}
	return final
}

// cloneNotice says what the user has to know about a finished clone.
func (h codeStudioHandlers) cloneNotice(b codeStudioBackend, clone codeStudioClone) (code, text string) {
	ctx, cancel := context.WithTimeout(context.Background(), codeStudioCloneCheckTime)
	defer cancel()
	if _, err := b.Probe(ctx, clone.dir()+"/.gitmodules"); err != nil {
		if !codeStudioPreviewMissing(err) {
			h.warnCodeStudioFiles("Code Studio could not look for submodules", "workspace", b.Info().ID, "error", err)
		}
		return "", ""
	}
	return codeStudioCloneSubmodules, "The repository uses submodules. They were not fetched."
}

// codeStudioCloneCauses are searched in this order in the output of Git, in lower case.
var codeStudioCloneCauses = []struct {
	code, text string
	signs      []string
}{
	{"disk_full", errCodeStudioFolderFull.Error(), []string{"no space left on device", "disk quota exceeded"}},
	{"clone_ssh_missing", "The workspace has no ssh program. Use an https address.", []string{"cannot run ssh"}},
	{"clone_host_key_changed", "The SSH key of the server has changed. Find out why before you trust the new one.",
		[]string{"remote host identification has changed"}},
	{"clone_host_key_unknown", "The SSH key of the server is not known yet. Connect to it once with ssh in the terminal of the workspace and check the key.",
		[]string{"host key verification failed", "host key is known for"}},
	{"clone_certificate", "The certificate of the server cannot be trusted.",
		[]string{"ssl certificate problem", "certificate verification failed", "certificate verify failed", "certificate subject name"}},
	{"clone_unreachable", "The server does not answer. Check the address and the network of the workspace.",
		[]string{"could not resolve host", "name or service not known", "temporary failure in name resolution", "connection refused",
			"connection timed out", "operation timed out", "failed to connect", "couldn't connect", "could not connect", "network is unreachable", "no route to host"}},
	{"clone_protocol_refused", "The server or the Git settings lead to an address with a protocol that is not allowed. Only https and ssh are.",
		[]string{"' not allowed", `" disabled`, `" not supported`}},
	{"clone_redirected", "The server sends Git to another address. Use that address.",
		[]string{"returned error: 301", "returned error: 302", "returned error: 303", "returned error: 307", "returned error: 308", "unable to update url base"}},
	{"clone_auth_required", "The repository needs a login, or it does not exist. Save the login with Git in the terminal of the workspace, or use an SSH address with a key.",
		[]string{"authentication failed", "could not read username", "could not read password", "unable to get password from user", "permission denied (", "too many authentication failures",
			"returned error: 401", "returned error: 403"}},
	{"clone_branch_not_found", "The repository has no branch or tag with this name.", []string{"remote branch"}},
	{"clone_not_found", "There is no repository at this address, or you may not read it.",
		[]string{"not found", "does not appear to be a git repository", "does not exist", "returned error: 404"}},
	{"clone_interrupted", "The connection broke off before the clone was complete.",
		[]string{"early eof", "hung up unexpectedly", "rpc failed", "connection reset", "connection closed", "unexpected disconnect", "transfer closed"}},
	{"permission_denied", errCodeStudioFolderDenied.Error(), []string{"permission denied", "read-only file system"}},
	// The last line of every failure over SSH. The server gave its reason in a "remote:" line.
	{"clone_not_found", "There is no repository at this address, or you may not read it.", []string{"could not read from remote repository"}},
}

var codeStudioTerminalCodes = regexp.MustCompile(`\x1b\[[0-9;?]*[A-Za-z]`)

// codeStudioCloneFailure explains an exit code other than 0.
func codeStudioCloneFailure(exit int, output []byte) (code, text string) {
	if exit == codeStudioNewFolderStopped {
		return codeStudioCloneStopped, "The clone was stopped."
	}
	if exit >= codeStudioNewFolderOutside && exit < 100 {
		if coded, ok := codeStudioNewFolderFailure(codeStudioExecResult{ExitCode: exit}).(*codeStudioRemoteError); ok {
			return coded.Code, coded.Message
		}
	}
	var said strings.Builder
	clean := codeStudioTerminalCodes.ReplaceAllString(string(output), "")
	for line := range strings.FieldsFuncSeq(strings.ToLower(clean), func(r rune) bool { return r == '\n' || r == '\r' }) {
		if !strings.HasPrefix(line, "remote:") { // the server writes what it likes there
			said.WriteString(codeStudioWithoutNames(line) + "\n")
		}
	}
	for _, cause := range codeStudioCloneCauses {
		for _, sign := range cause.signs {
			if strings.Contains(said.String(), sign) {
				return cause.code, cause.text
			}
		}
	}
	return "clone_failed", "Git could not clone the repository. Its output says why."
}
