package security

import (
	"regexp"
	"slices"
	"strings"
)

// CredentialSpans returns where text holds a credential, as pairs of byte offsets in their
// order and without overlaps: registered secrets, tokens with a well-known shape, bearer
// tokens and the login in an address. It is for text that has to come back unchanged, such
// as source code: unlike RedactForDisplay it goes by the value alone and never by a name
// such as "key" in front of it, which in code stands before almost anything.
func CredentialSpans(text string) [][2]int {
	var found [][]int
	for _, entry := range registeredEntries(false) {
		found = append(found, entry.spans(text)...)
	}
	found = append(found, displayTokenRegex.FindAllStringIndex(text, -1)...)
	for _, match := range bearerTokenRegex.FindAllStringSubmatchIndex(text, -1) {
		found = append(found, match[4:6])
	}
	for _, match := range urlCredentialsRegex.FindAllStringSubmatchIndex(text, -1) {
		if login := match[4:6]; !loginTemplateRegex.MatchString(text[login[0]:login[1]]) {
			found = append(found, login)
		}
	}
	slices.SortFunc(found, func(a, b []int) int { return a[0] - b[0] })
	spans := [][2]int{}
	for _, span := range found {
		if last := len(spans) - 1; last >= 0 && span[0] < spans[last][1] {
			spans[last][1] = max(spans[last][1], span[1])
		} else if span[0] < span[1] {
			spans = append(spans, [2]int{span[0], span[1]})
		}
	}
	return spans
}

// loginTemplateRegex finds a login that code puts together: %s:%s, ${user}:${password}.
var loginTemplateRegex = regexp.MustCompile(`%[sdvq]|[${}<>]`)

// spans returns every form of the value that scrubSensitiveEntry replaces.
func (entry sensitiveEntry) spans(text string) (found [][]int) {
	patterns := append([]*regexp.Regexp{entry.fragmented, entry.hex}, entry.urlEncoded...)
	for _, pattern := range patterns {
		if pattern != nil {
			found = append(found, pattern.FindAllStringIndex(text, -1)...)
		}
	}
	for _, literal := range append([]string{entry.value}, entry.base64...) {
		for from := 0; literal != ""; {
			at := strings.Index(text[from:], literal)
			if at < 0 {
				break
			}
			found = append(found, []int{from + at, from + at + len(literal)})
			from += at + len(literal)
		}
	}
	return found
}
