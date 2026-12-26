package server

import (
	"regexp"
	"strings"

	"aurago/internal/codehistory"
)

// loginExcerpt is a part of the auth.json of Composer without the line that says so: the
// entry of a host, or a login with a value that no translation has. A password of a few
// letters alone looks like a translation and is only recognised by the lines around it.
var loginExcerpt = regexp.MustCompile(`(?i)"[a-z0-9-]+(?:\.[a-z0-9-]+)+(?::[0-9]+)?"\s*:\s*[\[{]|` +
	`"(?:username|password|passphrase|(?:refresh-)?token|consumer-(?:key|secret)|[a-z0-9-]+(?:\.[a-z0-9-]+)+(?::[0-9]+)?)"\s*:\s*"(?:[^"\s]*[0-9]|[^"\s]{24})`)

// codeStudioShowsCredentials reports whether no model may see excerpt, a part of the file at
// path. Everything that the page sends or Git compares goes through it: the context of the
// chat, the AI routes and their diffs. Which names and contents count is decided by
// codehistory.HoldsCredentials, which the tools of the agent ask about whole files; an
// excerpt can lack what gives the file away, so more counts here.
func codeStudioShowsCredentials(path, excerpt string) bool {
	if strings.TrimSpace(excerpt) == "" {
		return false
	}
	return codehistory.HoldsCredentials(path, []byte(excerpt)) || codehistory.ShowsPrivateKey(excerpt) ||
		codehistory.MayHoldLogin(path) && loginExcerpt.MatchString(excerpt)
}
