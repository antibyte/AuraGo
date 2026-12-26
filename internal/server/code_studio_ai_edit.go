package server

import (
	"errors"
	"regexp"
	"strings"
	"unicode/utf8"
)

// Inline edit. The answer replaces code the user already has, so everything here follows
// one rule: a doubtful answer is an error, and what the user did not ask to change (line
// endings, indentation, the last line break) stays as it was.

var (
	errCodeStudioAIUnreadable = errors.New("the model did not answer in the agreed form")
	errCodeStudioAITruncated  = errors.New("the answer of the model is not complete")
)

const (
	codeStudioReplacementOpen  = "<replacement>"
	codeStudioReplacementClose = "</replacement>"
	codeStudioNoteMaxChars     = 300
)

// codeStudioEditSpot is the code an edit belongs to.
type codeStudioEditSpot struct {
	Language, Before, Selection, After, Instruction string
}

var (
	codeStudioReasoningBeforeEdit = regexp.MustCompile(`(?is)^.*?</(?:think|thinking|reasoning)>\s*<replacement>`)
	codeStudioNote                = regexp.MustCompile(`(?s)<note>(.*?)(?:</note>|$)`)
	codeStudioFenceStart          = regexp.MustCompile("^\\s*```[A-Za-z0-9_+#.-]*[ \t]*\n")

	// A comment that stands for code the model left out.
	codeStudioPlaceholder = regexp.MustCompile(`(?im)^[ \t]*(?://|#|--|;|%|/\*+|<!--|\{/\*)[ \t]*(?:` +
		`(?:\.{3}|…)[ \t]*(?:\*/\}?|-->)?[ \t]*$|` +
		`[(\[]?(?:\.{3}|…)?[ \t]*(?:the |your )?(?:rest|remaining|remainder|existing|unchanged|other|previous|same|restlich\w*|bestehend\w*|unverändert\w*|übrig\w*)[^\n]*` +
		`(?:\.{3}|…|unchanged|omitted|as before|the same|remains|unverändert|wie bisher))`)
	codeStudioAboutIndent = regexp.MustCompile(`(?i)indent|einr[üu]ck|outdent|dedent`)
)

// parseCodeStudioEdit reads an answer. The error is errCodeStudioAIUnreadable without an
// edit and errCodeStudioAITruncated for one that is not complete.
func parseCodeStudioEdit(spot codeStudioEditSpot, raw string) (replacement, note string, err error) {
	text := stripCodeStudioLeadingReasoning(codeStudioLF(raw))
	if match := codeStudioReasoningBeforeEdit.FindString(text); match != "" && !strings.Contains(match[:len(match)-len(codeStudioReplacementOpen)], codeStudioReplacementClose) {
		text = text[len(match)-len(codeStudioReplacementOpen):]
	}
	_, body, found := strings.Cut(text, codeStudioReplacementOpen)
	if !found {
		return "", "", errCodeStudioAIUnreadable
	}
	content, after, ok := splitCodeStudioEdit(spot, body)
	if !ok {
		return "", "", errCodeStudioAITruncated
	}
	content = strings.TrimSuffix(strings.TrimPrefix(content, "\n"), "\n")
	selection := codeStudioLF(spot.Selection)
	if !strings.Contains(selection+spot.Instruction, "```") && !codeStudioIsMarkdown(strings.ToLower(spot.Language)) {
		content = unfenceCodeStudioEdit(content)
	}
	if placeholder := codeStudioPlaceholder.FindString(content); placeholder != "" &&
		!strings.Contains(selection, strings.TrimSpace(placeholder)) && codeStudioVisible(content)-codeStudioVisible(placeholder) < codeStudioVisible(selection) {
		return "", "", errCodeStudioAITruncated
	}
	if match := codeStudioNote.FindStringSubmatch(after); match != nil {
		note = codeStudioOneLine(match[1], codeStudioNoteMaxChars)
	}
	return spot.fitted(content), note, nil
}

// splitCodeStudioEdit finds the closing tag that ends the answer. The code can hold the
// same tag, and so can the note, so the right one is the last that is followed by nothing
// but the note.
func splitCodeStudioEdit(spot codeStudioEditSpot, body string) (content, after string, ok bool) {
	last := strings.LastIndex(body, codeStudioReplacementClose)
	for end := last; end >= 0; end = strings.LastIndex(body[:end], codeStudioReplacementClose) {
		after = strings.TrimSpace(strings.TrimSuffix(strings.TrimSpace(body[end+len(codeStudioReplacementClose):]), "```"))
		note, isNote := strings.CutPrefix(after, "<note>")
		note, closed := strings.CutSuffix(note, "</note>")
		if after == "" || isNote && closed && !strings.Contains(note, "<note>") {
			return body[:end], after, true
		}
	}
	// Something else follows. That is talk after the answer, or the answer was cut inside
	// code that holds the tag.
	if last < 0 || strings.Contains(spot.Selection+spot.Instruction, codeStudioReplacementClose) {
		return "", "", false
	}
	return body[:last], body[last+len(codeStudioReplacementClose):], true
}

func unfenceCodeStudioEdit(content string) string {
	open := codeStudioFenceStart.FindString(content)
	inner, closed := strings.CutSuffix(strings.TrimRight(content[len(open):], " \t\n"), "```")
	if open == "" || !closed || strings.Contains(inner, "```") {
		return content
	}
	return strings.TrimSuffix(inner, "\n")
}

// codeStudioOneLine joins text to one line of at most limit characters.
func codeStudioOneLine(text string, limit int) string {
	text = strings.Join(strings.Fields(text), " ")
	if utf8.RuneCountInString(text) <= limit {
		return text
	}
	return strings.TrimSpace(string([]rune(text)[:limit-1])) + "…"
}

// fitted gives content the shape of the selection where the model lost it.
func (spot codeStudioEditSpot) fitted(content string) string {
	selection := codeStudioLF(spot.Selection)
	if content == selection || content+"\n" == selection {
		return spot.Selection
	}
	if content == "" {
		return ""
	}
	if mark := string(rune(0xFEFF)); strings.HasPrefix(selection, mark) {
		content = mark + strings.ReplaceAll(content, mark, "") // the model cannot see it
	}
	content = spot.indented(selection, content)
	after := codeStudioLF(spot.After)
	switch {
	case strings.HasSuffix(selection, "\n") && !strings.HasSuffix(content, "\n"):
		content += "\n" // the next line would move up
	case selection != "" && !strings.HasSuffix(selection, "\n") && after != "" && !strings.HasPrefix(after, "\n"):
		content = strings.TrimRight(content, "\n") // there is code behind the selection
	}
	return spot.withLineEndings(content)
}

// indented restores the indentation of the selection when the model left it out.
func (spot codeStudioEditSpot) indented(selection, content string) string {
	before := codeStudioLF(spot.Before)
	base := before[strings.LastIndexByte(before, '\n')+1:]
	if strings.TrimSpace(base) != "" {
		return content // the selection starts in the middle of a line
	}
	outside := base != "" // the indentation stands in front of the selection
	if outside && strings.HasPrefix(content, base) && !strings.HasPrefix(selection, " ") && !strings.HasPrefix(selection, "\t") {
		content = content[len(base):] // the first line has it twice
	}
	if !outside {
		base = codeStudioIndent(codeStudioFirstLine(selection))
	}
	if base == "" || codeStudioIndent(content) != "" || codeStudioAboutIndent.MatchString(spot.Instruction) {
		return content
	}
	first, rest, more := strings.Cut(content, "\n")
	depth, several := codeStudioLeastIndent(selection)
	now, _ := codeStudioLeastIndent(content)
	// Lines that are as deep as before lost nothing, even where the language indents less
	// than expected, like the cases of a switch in Go.
	if lost := !several || now != depth; more && lost && codeStudioLinesHave(selection, base) {
		if !codeStudioLinesHave(content, base) {
			rest = codeStudioShift(rest, base)
		} else {
			at := codeStudioCursor{Language: strings.ToLower(spot.Language), Prefix: base}
			_, rest, _ = strings.Cut(at.withIndent(content), "\n")
		}
	}
	if !outside {
		first = base + first
	}
	if more {
		return first + "\n" + rest
	}
	return first
}

// codeStudioLinesHave reports whether every line after the first starts with indent.
func codeStudioLinesHave(text, indent string) bool {
	for _, line := range strings.Split(text, "\n")[1:] {
		if strings.TrimSpace(line) != "" && !strings.HasPrefix(line, indent) {
			return false
		}
	}
	return true
}

// codeStudioLeastIndent is the smallest indentation of the lines after the first, if there
// are any.
func codeStudioLeastIndent(text string) (indent string, several bool) {
	for _, line := range strings.Split(text, "\n")[1:] {
		if strings.TrimSpace(line) == "" {
			continue
		}
		if own := codeStudioIndent(line); !several || len(own) < len(indent) {
			indent, several = own, true
		}
	}
	return indent, several
}

func codeStudioShift(text, indent string) string {
	lines := strings.Split(text, "\n")
	for i, line := range lines {
		if strings.TrimSpace(line) != "" {
			lines[i] = indent + line
		}
	}
	return strings.Join(lines, "\n")
}

// withLineEndings gives every line its line ending back: unchanged lines at both ends of
// the selection keep their own, new lines get the usual one.
func (spot codeStudioEditSpot) withLineEndings(content string) string {
	around := spot.Selection
	if !strings.Contains(around, "\n") {
		around = spot.Before + spot.After
	}
	crlf := strings.Count(around, "\r\n")
	if crlf == 0 {
		return content
	}
	usual := "\n"
	if 2*crlf >= strings.Count(around, "\n") {
		usual = "\r\n"
	}
	old, lines := strings.SplitAfter(spot.Selection, "\n"), strings.SplitAfter(content, "\n")
	same := func(a, b string) bool { return strings.TrimRight(a, "\r\n") == strings.TrimRight(b, "\r\n") }
	endings := make([]string, len(lines))
	for i := 0; i < min(len(old), len(lines)) && same(old[i], lines[i]); i++ {
		endings[i] = old[i][len(strings.TrimRight(old[i], "\r\n")):]
	}
	for i := 1; i <= min(len(old), len(lines)) && same(old[len(old)-i], lines[len(lines)-i]); i++ {
		endings[len(lines)-i] = old[len(old)-i][len(strings.TrimRight(old[len(old)-i], "\r\n")):]
	}
	var out strings.Builder
	for i, line := range lines {
		body, broken := strings.CutSuffix(line, "\n")
		out.WriteString(body)
		switch {
		case broken && endings[i] != "":
			out.WriteString(endings[i])
		case broken:
			out.WriteString(usual)
		}
	}
	return out.String()
}
