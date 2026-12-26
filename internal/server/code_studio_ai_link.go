package server

import (
	"net"
	"net/url"
	"regexp"
	"strings"
)

// The link to the page where a host compares two branches and opens a pull request.
// A remote address can hold a password or a token, so the link is built from the parts
// that are known to be harmless and the address itself is never shown.

const (
	codeStudioHostGitHub  = "github"
	codeStudioHostGitLab  = "gitlab"
	codeStudioHostGitea   = "gitea" // Forgejo has the same pages
	codeStudioHostUnknown = "unknown"
)

var (
	codeStudioHostName    = regexp.MustCompile(`^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*$`)
	codeStudioRepoSegment = regexp.MustCompile(`^[A-Za-z0-9._~-]+$`)
	codeStudioScpRemote   = regexp.MustCompile(`^(?:[^@/\\\s]*@)?([^@:/\\\s]{2,}):([^\\]+)$`)
	// Access tokens have fixed beginnings. One of them in the path of an address (some
	// package hosts do that) must not end up in a link.
	codeStudioTokenSegment = regexp.MustCompile(`^(?:gh[a-z]_|github_pat_|gl[a-z]{2,8}-|gitea_|x-access-token|x-oauth-basic|oauth2$)|[0-9a-fA-F]{40}`)
)

// codeStudioCompareURL returns the compare page for the remote and the kind of its host.
// provider is the user's choice for a host that cannot be recognised by its name. The
// link is empty when the address has no web page that is certain; the kind is "" for an
// address that is no host at all.
func codeStudioCompareURL(remote, provider, base, head string) (link, kind string) {
	site, repo, host := codeStudioRemoteSite(remote)
	if site == "" {
		return "", ""
	}
	kind = codeStudioHostKind(host)
	if kind == codeStudioHostUnknown && codeStudioKnownHost(provider) {
		kind = provider
	}
	if base == "" || head == "" {
		return "", kind
	}
	switch kind {
	case codeStudioHostGitHub:
		return site + repo + "/compare/" + codeStudioEscapeBranch(base) + "..." + codeStudioEscapeBranch(head) + "?expand=1", kind
	case codeStudioHostGitLab:
		return site + repo + "/-/merge_requests/new?merge_request[source_branch]=" + url.QueryEscape(head) +
			"&merge_request[target_branch]=" + url.QueryEscape(base), kind
	case codeStudioHostGitea:
		return site + repo + "/compare/" + codeStudioEscapeBranch(base) + "..." + codeStudioEscapeBranch(head), kind
	}
	return "", kind
}

func codeStudioKnownHost(provider string) bool {
	return provider == codeStudioHostGitHub || provider == codeStudioHostGitLab || provider == codeStudioHostGitea
}

// codeStudioRemoteSite rebuilds "https://host[:port]" and "/owner/repo" from a remote
// address. User, password, query and fragment are never read into the result.
func codeStudioRemoteSite(remote string) (site, repo, host string) {
	remote = strings.TrimSpace(remote)
	scheme, port, path := "https", "", ""
	if strings.Contains(remote, "://") {
		parsed, err := url.Parse(remote)
		if err != nil {
			return "", "", ""
		}
		switch parsed.Scheme {
		case "http", "https":
			scheme, port = parsed.Scheme, parsed.Port()
		case "ssh": // its port says nothing about the web page
		default:
			return "", "", ""
		}
		host, path = parsed.Hostname(), parsed.EscapedPath()
	} else if match := codeStudioScpRemote.FindStringSubmatch(remote); match != nil {
		host, path = match[1], match[2]
	}
	host = strings.ToLower(strings.TrimSuffix(host, "."))
	if ip := net.ParseIP(host); ip != nil && ip.To4() == nil {
		host = "[" + ip.String() + "]"
	} else if !codeStudioHostName.MatchString(host) || codeStudioTokenSegment.MatchString(host) {
		return "", "", ""
	}
	segments := strings.Split(strings.Trim(path, "/"), "/")
	last := len(segments) - 1
	segments[last] = strings.TrimSuffix(segments[last], ".git")
	if len(segments) < 2 {
		return "", "", ""
	}
	for _, segment := range segments {
		if !codeStudioRepoSegment.MatchString(segment) || segment == "." || segment == ".." || codeStudioTokenSegment.MatchString(segment) {
			return "", "", ""
		}
	}
	site = scheme + "://" + host
	if port != "" {
		site += ":" + port
	}
	return site, "/" + strings.Join(segments, "/"), host
}

func codeStudioHostKind(host string) string {
	if host == "codeberg.org" {
		return codeStudioHostGitea
	}
	for _, label := range strings.Split(host, ".") {
		switch {
		case strings.Contains(label, "github"):
			return codeStudioHostGitHub
		case strings.Contains(label, "gitlab"):
			return codeStudioHostGitLab
		case strings.Contains(label, "gitea"), strings.Contains(label, "forgejo"):
			return codeStudioHostGitea
		}
	}
	return codeStudioHostUnknown
}

func codeStudioEscapeBranch(name string) string {
	parts := strings.Split(name, "/")
	for i, part := range parts {
		parts[i] = url.PathEscape(part)
	}
	return strings.Join(parts, "/")
}
