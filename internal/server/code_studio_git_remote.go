package server

import (
	"context"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"unicode"
)

// Remotes: names and addresses of other copies of the repository.

type codeStudioGitRemote struct {
	Name string `json:"name"`
	URL  string `json:"url"`
	// PushURL is set when Git pushes to another address than it fetches from.
	PushURL string `json:"push_url"`
	// Redacted: the saved address holds more than url shows, for example a password.
	Redacted bool `json:"redacted"`
}

// handleGitRemote is GET /api/code-studio/git/remote (list) and POST (add, set-url, remove).
func (h codeStudioHandlers) handleGitRemote(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Action string `json:"action"`
		Name   string `json:"name"`
		URL    string `json:"url"`
	}
	var args []string
	if r.Method == http.MethodPost {
		if !h.gitPost(w, r, &body) {
			return
		}
		var err error
		if args, err = codeStudioGitRemoteArgs(body.Action, body.Name, body.URL); err != nil {
			h.writeGitError(w, r, err)
			return
		}
	} else if !h.permit(w, r, http.MethodGet, desktopScopeRead, desktopRead) {
		return
	}
	b, err := h.gitBackendFor(r)
	if err == nil && args != nil {
		err = codeStudioGitChangeRemote(r.Context(), b, args)
	}
	var remotes []codeStudioGitRemote
	if err == nil {
		remotes, err = codeStudioGitRemoteList(r.Context(), b)
	}
	if err != nil {
		h.writeGitError(w, r, err)
		return
	}
	writeJSON(w, map[string]any{"status": "ok", "remotes": remotes})
}

func codeStudioGitRemoteArgs(action, name, address string) ([]string, error) {
	switch action {
	case "add", "set-url", "remove":
	default:
		return nil, codeStudioGitError(http.StatusBadRequest, "invalid_request", "action must be add, set-url or remove.")
	}
	if clean, err := sanitizeGitRef(name); err != nil || clean != name || name == "." || strings.HasPrefix(name, "/") {
		return nil, codeStudioGitError(http.StatusBadRequest, "git_remote_name_invalid", "This is not a valid name for a remote.")
	}
	if action == "remove" {
		return []string{"remote", "remove", "--", name}, nil
	}
	if err := checkCodeStudioGitRemoteURL(address); err != nil {
		return nil, err
	}
	return []string{"remote", action, "--", name, address}, nil
}

func codeStudioGitChangeRemote(ctx context.Context, b codeStudioBackend, args []string) error {
	if _, err := codeStudioGitRootState(ctx, b); err != nil {
		return err
	}
	result, err := codeStudioGitOutput(ctx, b, nil, codeStudioGitTimeout, args...)
	if err != nil || result.ExitCode == 0 {
		return err
	}
	text := strings.ToLower(result.Output)
	switch {
	case strings.Contains(text, "already exists"):
		return codeStudioGitError(http.StatusConflict, "git_remote_exists", "A remote with this name already exists.")
	case strings.Contains(text, "no such remote"):
		return codeStudioGitError(http.StatusNotFound, "git_remote_not_found", "This remote does not exist.")
	case strings.Contains(text, "not a valid remote name"):
		return codeStudioGitError(http.StatusBadRequest, "git_remote_name_invalid", "This is not a valid name for a remote.")
	}
	return codeStudioGitFailure(result)
}

func codeStudioGitRemoteList(ctx context.Context, b codeStudioBackend) ([]codeStudioGitRemote, error) {
	remotes := []codeStudioGitRemote{}
	// config, unlike remote -v, also shows no address that url.<base>.insteadOf completes.
	result, err := codeStudioGitOutput(ctx, b, nil, codeStudioGitTimeout, "config", "-z", "--get-regexp", `^remote\..*\.(url|pushurl)$`)
	if err != nil {
		return nil, err
	}
	if result.ExitCode == 1 {
		// No match, and the output is diagnostics at most. Outside of a repository it looks
		// the same.
		_, err := codeStudioGitState(ctx, b)
		return remotes, err
	}
	if result.ExitCode != 0 {
		return nil, codeStudioGitFailure(result)
	}
	index := map[string]int{}
	for _, record := range strings.Split(result.Output, "\x00") {
		key, address, _ := strings.Cut(record, "\n")
		name, push := strings.CutSuffix(strings.TrimPrefix(key, "remote."), ".pushurl")
		if !push {
			name = strings.TrimSuffix(name, ".url")
		}
		if clean, err := sanitizeGitRef(name); err != nil || clean != name {
			continue
		}
		at, known := index[name]
		if !known {
			at = len(remotes)
			index[name] = at
			remotes = append(remotes, codeStudioGitRemote{Name: name})
		}
		remote := &remotes[at]
		shown, redacted := codeStudioGitDisplayURL(address)
		if push && remote.PushURL == "" {
			remote.PushURL = shown
		} else if !push && remote.URL == "" {
			remote.URL = shown
		} else {
			continue
		}
		remote.Redacted = remote.Redacted || redacted
	}
	return remotes, nil
}

// codeStudioGitDisplayURL returns an address without anything that can be a credential,
// and whether something was left out. A user name for https can be a token, so only ssh
// keeps it.
func codeStudioGitDisplayURL(raw string) (string, bool) {
	shown := strings.Map(func(r rune) rune {
		if unicode.IsControl(r) {
			return -1
		}
		return r
	}, raw)
	if at := strings.IndexByte(shown, ':'); at >= 0 && strings.HasPrefix(shown[at:], "::") {
		return shown[:at+2], true // remote helper: the rest is a command or its secret
	}
	scheme, rest, isURL := strings.Cut(shown, "://")
	if !isURL {
		// user@host:path has no place for a password. "user:password@host" is not an address.
		if at := strings.LastIndexByte(shown, '@'); at > 0 && strings.Contains(shown[:at], ":") && !strings.Contains(shown[:at], "/") {
			return shown[at+1:], true
		}
		return shown, shown != raw
	}
	if end := strings.IndexAny(rest, "?#"); end >= 0 {
		rest = rest[:end]
	}
	authority, _, _ := strings.Cut(rest, "/")
	at := strings.LastIndexByte(authority, '@')
	if _, port, found := strings.Cut(authority, ":"); at < 0 && found && strings.Trim(port, "0123456789") != "" && !strings.HasPrefix(authority, "[") {
		at = strings.LastIndexByte(rest, '@') // a password with an unescaped slash
	}
	if at >= 0 {
		user, host := rest[:at], rest[at+1:]
		user, _, _ = strings.Cut(user, ":")
		if rest = host; strings.HasPrefix(strings.ToLower(scheme), "ssh") && user != "" {
			rest = user + "@" + host
		}
	}
	shown = scheme + "://" + rest
	return shown, shown != raw
}

var (
	codeStudioGitHostPattern = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]*$`)
	codeStudioGitUserPattern = regexp.MustCompile(`^[A-Za-z0-9_][A-Za-z0-9._-]*$`)
	codeStudioGitSCPPattern  = regexp.MustCompile(`^([^@:/]+)@([^@:/\[\]]+|\[[0-9A-Fa-f:.]+\]):([^:-].*)$`)
	codeStudioGitTokenPrefix = regexp.MustCompile(`^(?:gh[a-z]_|github_pat_|gl[a-z]+-|x-token-auth$|x-access-token$)`)
)

// checkCodeStudioGitRemoteURL accepts https, http, ssh and user@host:path. Git would also
// run local commands for an address (ext::, helpers) or pass a host such as
// -oProxyCommand to ssh; neither gets this far.
func checkCodeStudioGitRemoteURL(raw string) error {
	invalid := codeStudioGitError(http.StatusBadRequest, "git_remote_url_invalid", "Use an https, http or ssh address, or user@host:path.")
	unsafe := func(r rune) bool {
		return unicode.IsControl(r) || unicode.IsSpace(r) || r == '\\' || r == unicode.ReplacementChar
	}
	if raw == "" || len(raw) > 2048 || strings.HasPrefix(raw, "-") || strings.ContainsFunc(raw, unsafe) {
		return invalid
	}
	host := func(name string) bool {
		return codeStudioGitHostPattern.MatchString(name) || net.ParseIP(strings.Trim(name, "[]")) != nil
	}
	if !strings.Contains(raw, "://") {
		parts := codeStudioGitSCPPattern.FindStringSubmatch(raw)
		if parts == nil || !codeStudioGitUserPattern.MatchString(parts[1]) || !host(parts[2]) {
			return invalid
		}
		return nil
	}
	address, err := url.Parse(raw)
	if err != nil {
		return invalid
	}
	if _, found := address.User.Password(); found || address.Scheme != "ssh" && codeStudioGitIsToken(address.User.Username()) {
		return codeStudioGitError(http.StatusBadRequest, "git_remote_url_password", "The address must not contain a password or token. Save it with the Git credentials of the workspace.")
	}
	user := address.User.Username()
	switch {
	case address.Scheme != "https" && address.Scheme != "http" && address.Scheme != "ssh",
		!host(address.Hostname()),
		address.User != nil && !codeStudioGitUserPattern.MatchString(strings.ReplaceAll(user, "@", ".")),
		strings.Trim(address.Path, "/") == "" || strings.HasPrefix(address.Path, "/-"),
		address.RawQuery != "" || address.ForceQuery || address.Fragment != "" || strings.Contains(raw, "#"):
		return invalid
	}
	return nil
}

// codeStudioGitIsToken recognises access tokens that are used as the user name of an
// address. User names end at 39 characters on the large hosts.
func codeStudioGitIsToken(user string) bool {
	return len(user) > 39 || codeStudioGitTokenPrefix.MatchString(user)
}
