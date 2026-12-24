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
}

func newCodeStudioAIMask(id string) *codeStudioAIMask {
	id = strings.ToUpper(id)
	return &codeStudioAIMask{id: id, names: regexp.MustCompile(`SECRET_([0-9]+)_` + id),
		traces: regexp.MustCompile(`(?i)` + id + `|SECRET_[0-9]+_` + id[:2])}
}

// hide replaces the credentials in parts that follow each other in a file. A credential
// that is cut by the end of a part gets a name in each: half of it is no longer
// recognisable. For the same reason text is cut only after this.
func (m *codeStudioAIMask) hide(parts ...string) []string {
	spans := security.CredentialSpans(strings.Join(parts, ""))
	hidden, begin := make([]string, len(parts)), 0
	for i, part := range parts {
		var out strings.Builder
		done := 0
		for _, span := range spans {
			if from, to := max(span[0]-begin, 0), min(span[1]-begin, len(part)); from < to {
				out.WriteString(part[done:from] + m.name(part[from:to]))
				done = to
			}
		}
		hidden[i] = out.String() + part[done:]
		begin += len(part)
	}
	return hidden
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
// written to a new place; that is an error, and so is a damaged name.
func (m *codeStudioAIMask) restore(code, selection string) (string, error) {
	left := map[string]int{}
	for _, name := range m.names.FindAllString(selection, -1) {
		left[name]++
	}
	copied := false
	code = m.names.ReplaceAllStringFunc(code, func(name string) string {
		n, _ := strconv.Atoi(m.names.FindStringSubmatch(name)[1])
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
	return slices.ContainsFunc(security.CredentialSpans(prefix+suffix), func(span [2]int) bool {
		return span[0] < len(prefix) && len(prefix) < span[1]
	})
}
