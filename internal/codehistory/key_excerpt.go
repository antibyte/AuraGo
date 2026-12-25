package codehistory

import (
	"regexp"
	"strings"
)

var (
	// PuTTY signs its keys: that line stands behind the key.
	privateKeyFooter = regexp.MustCompile(`-----END (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----|Private-MAC: *[0-9a-f]{40}`)

	// A line of a key, also inside a string or a list of strings.
	keyLine = regexp.MustCompile(`^\s*["'` + "`" + `]?(=?[A-Za-z0-9+/]+={0,2})["'` + "`" + `]?\s*[+.,;)\\]*\s*$`)
	// What is left of such a string between two lines of the key.
	keyLineRest = regexp.MustCompile(`^[\s"'` + "`" + `+.,;()\\]*$`)
	// The end of a BEGIN line whose start lies before the excerpt.
	cutKeyHeader = regexp.MustCompile(`^[A-Z0-9 ]*-{5}["'` + "`" + `]?$`)

	writtenLineBreak = strings.NewReplacer(`\r\n`, "\n", `\n`, "\n", "\r\n", "\n")
)

// keyLineLengths are those of PEM and PGP, OpenSSH and MIME.
var keyLineLengths = map[int]bool{64: true, 70: true, 76: true}

// ShowsPrivateKey is HasPrivateKey for an excerpt of a file. The excerpt can hold only the
// end of a key, or a part from its middle: then it begins with lines of the key, and
// nothing in it says what they are. Such lines count as a private key, although they could
// as well come from a certificate. Whole files belong to HasPrivateKey: they show their
// BEGIN line, and data in Base64 is no secret there.
func ShowsPrivateKey(excerpt string) bool {
	if HasPrivateKey(excerpt) || privateKeyFooter.MatchString(excerpt) {
		return true
	}
	seen, upper, lower, lengths := false, false, false, map[int]int{}
	for _, line := range strings.Split(strings.Trim(writtenLineBreak.Replace(excerpt), "\n"), "\n") {
		match := keyLine.FindStringSubmatch(line)
		switch {
		case match != nil:
			seen = true
			lengths[len(match[1])]++
			// Hashes have 64 characters, too, but only the digits of hexadecimal numbers.
			upper = upper || strings.ContainsAny(match[1], "GHIJKLMNOPQRSTUVWXYZ")
			lower = lower || strings.ContainsAny(match[1], "ghijklmnopqrstuvwxyz")
		case keyLineRest.MatchString(line):
		case !seen && cutKeyHeader.MatchString(strings.TrimSpace(line)):
		default:
			// Something else follows. In a key that is only its END line, and that would
			// have been found above unless it is cut itself.
			if !strings.HasPrefix(strings.TrimLeft(line, " \t\"'`"), "-----E") || strings.HasSuffix(strings.TrimRight(line, " \t\"'`,;"), "-----") {
				return false
			}
		}
	}
	for length, lines := range lengths {
		if lines > 1 && keyLineLengths[length] && upper && lower {
			return true
		}
	}
	return false
}
