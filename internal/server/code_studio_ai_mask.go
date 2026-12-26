package server

import (
	"fmt"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"aurago/internal/security"
)

// Credentials in code that goes to a model. A name takes the place of each, so that the
// model still sees where there is a value and which ones are equal. The names hold a random
// id: no file contains one by accident, and one that a model writes is recognised for
// certain. Such a name must never get into a file: there it would replace the credential.

var errCodeStudioAISecretCopied = codeStudioAIError(http.StatusBadGateway, "ai_secret_copied", "The answer would write a credential to another place. It was not used.")

type codeStudioAIMask struct {
	id     string // upper case
	names  *regexp.Regexp
	traces *regexp.Regexp // of a name, also a damaged or a cut one
	values []string       // the credential behind the name with the number 1, 2, ...
	// The values that are credentials for certain. Only the name in front of the other ones
	// says so. They are hidden as well, but can also be the password of a test: an edit may
	// write them again.
	certain map[string]bool
}

func newCodeStudioAIMask(id string) *codeStudioAIMask {
	id = strings.ToUpper(id)
	return &codeStudioAIMask{id: id, certain: map[string]bool{}, names: regexp.MustCompile(`SECRET_([0-9]+)_` + id),
		traces: regexp.MustCompile(`(?i)` + id + `|SECRET_[0-9]+_` + id[:2])}
}

// hide replaces the credentials in parts that follow each other in a file. A credential
// that is cut by the end of a part gets a name in each: half of it is no longer
// recognisable. For the same reason text is cut only after this.
func (m *codeStudioAIMask) hide(parts ...string) []string {
	text := strings.Join(parts, "")
	// A text can come here twice, and password = "SECRET_1_4F2A90C7" looks like one, too.
	spans := slices.DeleteFunc(codeStudioCredentialSpans(text), func(span codeStudioCredentialSpan) bool {
		return span.assumed && m.names.MatchString(text[span.from:span.to])
	})
	hidden, begin := make([]string, len(parts)), 0
	for i, part := range parts {
		var out strings.Builder
		done := 0
		for _, span := range spans {
			if from, to := max(span.from-begin, 0), min(span.to-begin, len(part)); from < to {
				out.WriteString(part[done:from] + m.name(part[from:to]))
				if !span.assumed {
					m.certain[part[from:to]] = true
				}
				done = to
			}
		}
		hidden[i] = out.String() + part[done:]
		begin += len(part)
	}
	return hidden
}

// codeStudioCredentialSpan is a credential in a text. assumed: only its name says so.
type codeStudioCredentialSpan struct {
	from, to int
	assumed  bool
}

// codeStudioCredentialSpans has them in their order. Where both rules find one, the whole
// place is a credential for certain.
func codeStudioCredentialSpans(text string) []codeStudioCredentialSpan {
	var all, apart []codeStudioCredentialSpan
	for _, span := range security.CredentialSpans(text) {
		all = append(all, codeStudioCredentialSpan{from: span[0], to: span[1]})
	}
	for _, span := range security.AssignedCredentialSpans(text) {
		all = append(all, codeStudioCredentialSpan{from: span[0], to: span[1], assumed: true})
	}
	slices.SortStableFunc(all, func(a, b codeStudioCredentialSpan) int { return a.from - b.from })
	for _, span := range all {
		if last := len(apart) - 1; last >= 0 && span.from < apart[last].to {
			apart[last].to, apart[last].assumed = max(apart[last].to, span.to), apart[last].assumed && span.assumed
		} else {
			apart = append(apart, span)
		}
	}
	return apart
}

const codeStudioCovered = "[hidden]"

// codeStudioCoverCredentials is for text that no model has to give back.
func codeStudioCoverCredentials(text string) (string, bool) {
	var out strings.Builder
	done, covered := 0, false
	for _, span := range codeStudioCredentialSpans(text) {
		if text[span.from:span.to] == codeStudioCovered {
			continue
		}
		out.WriteString(text[done:span.from] + codeStudioCovered)
		done, covered = span.to, true
	}
	return out.String() + text[done:], covered
}

func (m *codeStudioAIMask) name(value string) string {
	n := slices.Index(m.values, value) + 1
	if n == 0 {
		m.values = append(m.values, value)
		n = len(m.values)
	}
	return fmt.Sprintf("SECRET_%d_%s", n, m.id)
}

// in reports whether text holds a name or what is left of one.
func (m *codeStudioAIMask) in(text string) bool { return m.traces.MatchString(text) }

// restore puts the credentials back into code that replaces selection, both as the model
// saw them. A credential that the selection does not have, or not as often, would be
// written to a new place; that is an error, and so is a damaged name. An assumed one can
// also come from the lines around the selection: it stays in its file.
func (m *codeStudioAIMask) restore(code, selection string) (string, error) {
	left := map[string]int{}
	for _, name := range m.names.FindAllString(selection, -1) {
		left[name]++
	}
	copied := false
	code = m.names.ReplaceAllStringFunc(code, func(name string) string {
		n, _ := strconv.Atoi(m.names.FindStringSubmatch(name)[1])
		if n >= 1 && n <= len(m.values) && !m.certain[m.values[n-1]] {
			return m.values[n-1]
		}
		if left[name]--; left[name] < 0 || n < 1 || n > len(m.values) {
			copied = true
			return name
		}
		return m.values[n-1]
	})
	switch {
	case copied:
		return "", errCodeStudioAISecretCopied
	case m.in(code):
		return "", errCodeStudioAIUnreadable
	}
	return code, nil
}

// readable takes the names out of text that is only read, such as a commit message.
func (m *codeStudioAIMask) readable(text string) string {
	return m.names.ReplaceAllString(text, security.RedactedText(""))
}

// codeStudioInsideCredential reports whether the cursor stands inside of a credential.
func codeStudioInsideCredential(prefix, suffix string) bool {
	return slices.ContainsFunc(codeStudioCredentialSpans(prefix+suffix), func(span codeStudioCredentialSpan) bool {
		return span.from < len(prefix) && len(prefix) < span.to
	})
}
