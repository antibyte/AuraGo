package security

import (
	"regexp"
	"slices"
	"strings"
)

// AssignedCredentialSpans returns the values that code or a settings file gives to a name
// such as password or client_secret, as pairs of byte offsets in their order and without
// overlaps. Nothing but that name says what they are, so a harmless value can be among
// them: only for text where a stand-in for such a value does no harm. CredentialSpans has
// the values that are credentials for certain.
func AssignedCredentialSpans(text string) [][2]int {
	spans := [][2]int{}
	add := func(rule *regexp.Regexp, fits func(string) bool) {
		for _, match := range rule.FindAllStringSubmatchIndex(text, -1) {
			for at := 2; at < len(match); at += 2 {
				if from, to := match[at], match[at+1]; from >= 0 && fits(text[from:to]) {
					spans = append(spans, [2]int{from, to})
				}
			}
		}
	}
	add(assignedQuotedRegex, looksAssignedCredential)
	add(assignedInStringRegex, func(value string) bool { return !loginTemplateRegex.MatchString(value) })
	add(assignedEnvRegex, func(value string) bool { return !loginTemplateRegex.MatchString(value) })
	add(assignedPlainRegex, func(value string) bool { return looksAssignedCredential(value) && !typeNameRegex.MatchString(value) })
	slices.SortFunc(spans, func(a, b [2]int) int { return a[0] - b[0] })
	apart := spans[:0]
	for _, span := range spans {
		if last := len(apart) - 1; last >= 0 && span[0] < apart[last][1] {
			apart[last][1] = max(apart[last][1], span[1])
		} else {
			apart = append(apart, span)
		}
	}
	return apart
}

const credentialName = `(?:password|passwd|passphrase|passwort|kennwort|pwd|secret|token|(?:api|access|secret|private|master|encryption|signing)[_-]?key)`

var (
	// dbPassword = "…", "client_secret": "…", password := `…`, let token: &str = "…", if pwd == '…'
	assignedQuotedRegex = regexp.MustCompile(`(?i)` + credentialName + "[\"'`]?\\]?" + `(?:\s*:\s*&?[\w.]{1,30}|[ \t]+string)?\s*(?::=|=>|[!=]?={1,2}|:)\s*` +
		"(?:\"([^\"\\\\\\s]{6,200})\"|'([^'\\\\\\s]{6,200})'|`([^`\\\\\\s]{6,200})`)")
	// The password in "Server=db;User=app;Password=…;"
	assignedInStringRegex = regexp.MustCompile(`(?i)[;"' ](?:password|pwd)=([^;"'\s]{4,200})(?:;|["'])`)
	// DB_PASSWORD=… in a settings file, a script, a Dockerfile or below environment:
	assignedEnvRegex = regexp.MustCompile(`(?m)^[+ \t-]*(?:export[ \t]+|ENV[ \t]+|ARG[ \t]+)?[A-Z0-9_]*(?:PASSWORD|PASSWD|PASSPHRASE|SECRET|TOKEN|API_?KEY|(?:ACCESS|SECRET|PRIVATE|MASTER)_KEY)=([^\s"'` + "`" + `$(]{6,200})[ \t\r]*$`)
	// db_password: … in YAML
	assignedPlainRegex = regexp.MustCompile(`(?im)^[+ \t-]*[\w.-]*` + credentialName + `:[ \t]+([^\s"'` + "`" + `$<>{}()\[\],;|&*!#]{8,200})[ \t]*(?:#.*)?\r?$`)

	typeNameRegex = regexp.MustCompile(`^(?:[A-Z][A-Za-z0-9]*|[\w-]+\.[\w.-]*)$`)
)

// looksAssignedCredential leaves out what mostly stands behind such a name in code as well:
// words ("required", "access_token"), rules ("required|min:8"), paths, addresses and templates.
func looksAssignedCredential(value string) bool {
	if loginTemplateRegex.MatchString(value) || strings.HasPrefix(value, "/") || strings.HasPrefix(value, ".") || strings.Contains(value, "://") || strings.Contains(value, "|") {
		return false
	}
	return strings.ContainsAny(value, "0123456789!@#$%^&*+=?~") && strings.ContainsFunc(value, func(r rune) bool { return r|0x20 >= 'a' && r|0x20 <= 'z' })
}
