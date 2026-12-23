package server

import (
	"encoding/json"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

// Answers in JSON. Models without structured output put reasoning, a fence or a sentence
// around the object and write line breaks into strings; all of that can be read without
// asking (and paying) again.

// decodeCodeStudioAIJSON reads the last object in text that has the key. With an item key,
// a bare list of objects that have it counts as the value of key. An empty list counts only
// without any object around it: {"problems":[]} is no answer to the question for findings.
func decodeCodeStudioAIJSON(text, key, item string, dst any) error {
	if end := codeStudioReasoningClose.FindAllStringIndex(text, -1); end != nil {
		if rest := text[end[len(end)-1][1]:]; strings.ContainsAny(rest, "{[") {
			text = rest
		}
	}
	for _, source := range []string{text, escapeCodeStudioJSONBreaks(text)} {
		found := codeStudioJSONValue(source, '{', func(raw json.RawMessage) bool {
			var fields map[string]json.RawMessage
			return json.Unmarshal(raw, &fields) == nil && fields[key] != nil
		})
		if found == nil && item != "" {
			items := codeStudioJSONValue(source, '[', func(raw json.RawMessage) bool {
				var fields []map[string]json.RawMessage
				if json.Unmarshal(raw, &fields) != nil {
					return false
				}
				return len(fields) > 0 && fields[0][item] != nil || len(fields) == 0 && !strings.Contains(source, "{")
			})
			if items != nil {
				found, _ = json.Marshal(map[string]json.RawMessage{key: items})
			}
		}
		if found != nil && json.Unmarshal(found, dst) == nil {
			return nil
		}
	}
	return errCodeStudioAIUnreadable
}

// codeStudioJSONValue returns the last value in text that starts with open and fits.
func codeStudioJSONValue(text string, open byte, fits func(json.RawMessage) bool) (found json.RawMessage) {
	for from := 0; ; {
		at := strings.IndexByte(text[from:], open)
		if at < 0 {
			return found
		}
		from += at
		decoder := json.NewDecoder(strings.NewReader(text[from:]))
		var raw json.RawMessage
		if decoder.Decode(&raw) == nil && fits(raw) {
			found = raw
			from += int(decoder.InputOffset())
		} else {
			from++
		}
	}
}

// escapeCodeStudioJSONBreaks writes line breaks and tabs inside strings the way JSON
// wants them.
func escapeCodeStudioJSONBreaks(text string) string {
	var out strings.Builder
	inside, escaped := false, false
	for _, r := range text {
		if inside && !escaped && r < ' ' {
			quoted := strconv.QuoteRune(r)
			if r == '\n' || r == '\r' || r == '\t' {
				out.WriteString(quoted[1 : len(quoted)-1])
			}
			continue
		}
		if r == '"' && !escaped {
			inside = !inside
		}
		escaped = inside && r == '\\' && !escaped
		out.WriteRune(r)
	}
	return out.String()
}

// codeStudioAIText is a string that a model may also write as null or as a list of lines.
type codeStudioAIText string

func (t *codeStudioAIText) UnmarshalJSON(data []byte) error {
	var text string
	if json.Unmarshal(data, &text) != nil {
		var lines []string
		if err := json.Unmarshal(data, &lines); err != nil {
			return err
		}
		text = strings.Join(lines, "\n")
	}
	*t = codeStudioAIText(strings.TrimSpace(codeStudioLF(text)))
	return nil
}

var codeStudioFirstNumber = regexp.MustCompile(`[0-9]{1,9}`)

// codeStudioAINumber is a line number that a model may also write as "12", "L12" or "12-15".
type codeStudioAINumber int

func (n *codeStudioAINumber) UnmarshalJSON(data []byte) error {
	value, _ := strconv.Atoi(string(codeStudioFirstNumber.Find(data)))
	*n = codeStudioAINumber(value)
	return nil
}

// ---- findings of a review ----

const codeStudioFindingsMax = 20

type codeStudioAIFinding struct {
	Path     string `json:"path"`
	Line     int    `json:"line"`
	Severity string `json:"severity"`
	Title    string `json:"title"`
	Detail   string `json:"detail"`
	// LineText is the line as it was reviewed, so that the page can find it again after an
	// edit. It comes from the diff, not from the model.
	LineText string `json:"line_text"`
}

var codeStudioSeverities = []string{"high", "medium", "low"}

func codeStudioSeverity(word string) string {
	switch strings.ToLower(strings.TrimSpace(word)) {
	case "high", "critical", "blocker", "severe", "error", "major":
		return "high"
	case "low", "minor", "info", "trivial", "nit", "note", "suggestion":
		return "low"
	}
	return "medium"
}

// readCodeStudioFindings reads a review. Every finding points to a file of the diff and to
// a line of the new file that was changed; what does not fit the diff is dropped.
func readCodeStudioFindings(text string, files []codeStudioAIFile) ([]codeStudioAIFinding, error) {
	var answer struct {
		Findings []struct {
			Path     codeStudioAIText   `json:"path"`
			File     codeStudioAIText   `json:"file"`
			Line     codeStudioAINumber `json:"line"`
			Severity codeStudioAIText   `json:"severity"`
			Title    codeStudioAIText   `json:"title"`
			Detail   codeStudioAIText   `json:"detail"`
		} `json:"findings"`
	}
	if err := decodeCodeStudioAIJSON(text, "findings", "title", &answer); err != nil {
		return nil, err
	}
	findings := []codeStudioAIFinding{}
	for _, found := range answer.Findings {
		path := string(found.Path)
		if path == "" {
			path = string(found.File)
		}
		file := codeStudioAIFileOf(files, path)
		if file == nil {
			continue
		}
		line := nearestCodeStudioLine(file.changedLines(), int(found.Line))
		finding := codeStudioAIFinding{Path: file.Path, Line: line, Severity: codeStudioSeverity(string(found.Severity)),
			Title: codeStudioOneLine(string(found.Title), 200), Detail: string(found.Detail)}
		if finding.Title == "" {
			finding.Title = codeStudioOneLine(finding.Detail, 120)
		}
		if line == 0 || finding.Title == "" || slices.ContainsFunc(findings, func(other codeStudioAIFinding) bool {
			return other.Path == finding.Path && other.Line == finding.Line && other.Title == finding.Title
		}) {
			continue
		}
		finding.LineText = file.lineText(line)
		findings = append(findings, finding)
	}
	slices.SortStableFunc(findings, func(a, b codeStudioAIFinding) int {
		return slices.Index(codeStudioSeverities, a.Severity) - slices.Index(codeStudioSeverities, b.Severity)
	})
	return findings[:min(len(findings), codeStudioFindingsMax)], nil
}

// ---- commit message and pull request ----

// readCodeStudioCommitMessage reads subject and body. A subject that is too long stays as
// it is: the user sees it before the commit, a cut one would only look finished.
func readCodeStudioCommitMessage(text string) (subject, body string, err error) {
	var answer struct {
		Subject codeStudioAIText `json:"subject"`
		Body    codeStudioAIText `json:"body"`
	}
	if err := decodeCodeStudioAIJSON(text, "subject", "", &answer); err != nil {
		return "", "", err
	}
	subject, more, _ := strings.Cut(string(answer.Subject), "\n")
	subject = strings.Join(strings.Fields(subject), " ")
	if strings.HasSuffix(subject, ".") && !strings.HasSuffix(subject, "..") {
		subject = strings.TrimSuffix(subject, ".")
	}
	if subject == "" {
		return "", "", errCodeStudioAIUnreadable
	}
	return subject, strings.TrimSpace(strings.TrimSpace(more) + "\n\n" + string(answer.Body)), nil
}

func readCodeStudioPullRequest(text string) (title, body string, err error) {
	var answer struct {
		Title codeStudioAIText `json:"title"`
		Body  codeStudioAIText `json:"body"`
	}
	if err := decodeCodeStudioAIJSON(text, "title", "", &answer); err != nil {
		return "", "", err
	}
	if title = strings.Join(strings.Fields(string(answer.Title)), " "); title == "" {
		return "", "", errCodeStudioAIUnreadable
	}
	return title, string(answer.Body), nil
}
