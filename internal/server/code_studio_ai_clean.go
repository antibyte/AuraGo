package server

import (
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"
)

// Ghost text. Chat models answer a completion with more than the missing text: they
// repeat the line that is being typed, go on with the code that already follows, close
// brackets twice and wrap everything in a fence. The functions here keep only what is
// missing at the cursor.

const (
	codeStudioCompletionMaxLines = 12
	codeStudioCompletionMaxChars = 1200
	// codeStudioOverlapWindow is how far a repetition is searched, in runes.
	codeStudioOverlapWindow = 400
	// codeStudioDistinctive is the number of visible characters from which a repetition
	// is no accident.
	codeStudioDistinctive = 8
)

// codeStudioCursor is the text around the cursor, as the model saw it.
type codeStudioCursor struct {
	Language, Prefix, Suffix string
	PrefixCut                bool // the file goes on before Prefix
}

// cleanCodeStudioCompletion returns the text to insert at the cursor, or "". cut means
// that the model was stopped by its output limit.
func cleanCodeStudioCompletion(at codeStudioCursor, raw string, cut bool) string {
	crlf := strings.Contains(at.Prefix+at.Suffix, "\r\n")
	at.Language = strings.ToLower(strings.TrimSpace(at.Language))
	at.Prefix, at.Suffix = codeStudioLF(at.Prefix), codeStudioLF(at.Suffix)
	text := stripCodeStudioReasoning(codeStudioLF(raw), at.Prefix+at.Suffix)
	text = unfenceCodeStudioCompletion(text, at.Language)
	if strings.EqualFold(strings.TrimSpace(text), "<none>") {
		return ""
	}
	if cut {
		text = text[:strings.LastIndexByte(text, '\n')+1]
	}
	for _, step := range []func(string) string{at.withoutTyped, at.withIndent, at.withoutFollowing, at.withoutExcess, at.limited, at.joined} {
		if text = step(text); strings.TrimSpace(text) == "" {
			return ""
		}
	}
	if crlf {
		text = strings.ReplaceAll(text, "\n", "\r\n")
	}
	return text
}

func codeStudioLF(text string) string { return strings.ReplaceAll(text, "\r\n", "\n") }

var (
	codeStudioReasoningOpen  = regexp.MustCompile(`(?i)^\s*<(?:think|thinking|reasoning)(?:\s[^>]*)?>`)
	codeStudioReasoningClose = regexp.MustCompile(`(?i)</(?:think|thinking|reasoning)>\n{0,2}`)
	// An answer in a fence, with at most one sentence in front of it.
	codeStudioFenceOpen = regexp.MustCompile("^(?:[^\n`]{0,200}:)?\\s*```([A-Za-z0-9_+#.-]*)[ \t]*\n")
)

// stripCodeStudioReasoning removes the reasoning in front of an answer. The same tags
// further on can be code, so security.StripThinkingTags is no choice here: it removes
// them everywhere. sources is the code the model saw.
func stripCodeStudioReasoning(text, sources string) string {
	text = stripCodeStudioLeadingReasoning(text)
	// Some chat templates write the opening tag themselves; then only the end arrives.
	if ends := codeStudioReasoningClose.FindAllStringIndex(text, -1); len(ends) > 0 && !codeStudioReasoningClose.MatchString(sources) {
		text = text[ends[len(ends)-1][1]:]
	}
	return text
}

func stripCodeStudioLeadingReasoning(text string) string {
	for codeStudioReasoningOpen.MatchString(text) {
		end := codeStudioReasoningClose.FindStringIndex(text)
		if end == nil {
			return "" // stopped while it was still thinking
		}
		text = text[end[1]:]
	}
	return text
}

func codeStudioIsMarkdown(language string) bool {
	return language == "markdown" || language == "md" || language == "mdx"
}

// unfenceCodeStudioCompletion returns the content of the fence around an answer. In
// Markdown a fence is ordinary text unless it says that it holds Markdown.
func unfenceCodeStudioCompletion(text, language string) string {
	open := codeStudioFenceOpen.FindStringSubmatchIndex(text)
	if open == nil {
		return text
	}
	markdown := codeStudioIsMarkdown(language)
	if markdown && !codeStudioIsMarkdown(strings.ToLower(text[open[2]:open[3]])) {
		return text
	}
	body := text[open[1]:]
	end := strings.Index("\n"+body, "\n```")
	if markdown {
		end = strings.LastIndex("\n"+body, "\n```")
	}
	if end >= 0 {
		return strings.TrimSuffix(body[:end], "\n")
	}
	return strings.TrimSuffix(strings.TrimRight(body, "\n"), "```")
}

// ---- characters and lines ----

func codeStudioWordRune(r rune) bool { return r == '_' || unicode.IsLetter(r) || unicode.IsDigit(r) }

func codeStudioHasWord(text string) bool { return strings.ContainsFunc(text, codeStudioWordRune) }

func codeStudioFirstRune(text string) rune {
	r, size := utf8.DecodeRuneInString(text)
	if size == 0 {
		return 0
	}
	return r
}

func codeStudioLastRune(text string) rune {
	r, size := utf8.DecodeLastRuneInString(text)
	if size == 0 {
		return 0
	}
	return r
}

// codeStudioVisible counts the characters that are not white space.
func codeStudioVisible(text string) int {
	n := 0
	for _, r := range text {
		if !unicode.IsSpace(r) {
			n++
		}
	}
	return n
}

func codeStudioIndent(line string) string {
	return line[:len(line)-len(strings.TrimLeft(line, " \t"))]
}

func codeStudioFirstLine(text string) string {
	line, _, _ := strings.Cut(text, "\n")
	return line
}

// line is what stands before the cursor on its line.
func (at codeStudioCursor) line() string {
	return at.Prefix[strings.LastIndexByte(at.Prefix, '\n')+1:]
}

// behind is what stands after the cursor on its line.
func (at codeStudioCursor) behind() string { return codeStudioFirstLine(at.Suffix) }

// ---- what is already typed ----

func (at codeStudioCursor) withoutTyped(text string) string {
	line := at.line()
	indent := codeStudioIndent(line)
	if indent == line {
		return at.aligned(indent, at.afterLinesAbove("", text))
	}
	trimmed := strings.TrimLeft(text, " \t\n")
	if n := at.typedOverlap(line, text); n > 0 {
		return text[n:]
	}
	// On a new line a short repetition is a new statement, not a second try.
	if n := at.typedOverlap(line, trimmed); n > 0 && (!strings.Contains(text[:len(text)-len(trimmed)], "\n") || codeStudioVisible(trimmed[:n]) > 2) {
		return trimmed[n:]
	}
	if rest := at.afterLinesAbove(line[len(indent):], text); rest != text {
		return rest
	}
	if quote := at.openQuote(line); quote != 0 && codeStudioFirstRune(text) == quote && codeStudioWordRune(codeStudioFirstRune(text[1:])) {
		return text[1:] // the string is already open
	}
	if strings.HasSuffix(line, " ") || strings.HasSuffix(line, "\t") {
		return strings.TrimLeft(text, " \t")
	}
	return text
}

// typedOverlap returns how many bytes at the start of text repeat the end of the prefix.
func (at codeStudioCursor) typedOverlap(line, text string) int {
	window := at.Prefix
	for i, n := len(window), 0; i > 0; n++ {
		if n == codeStudioOverlapWindow {
			window = window[i:]
			break
		}
		_, size := utf8.DecodeLastRuneInString(window[:i])
		i -= size
	}
	for n := min(len(window), len(text)); n > 0; n-- {
		if (n == len(text) || utf8.RuneStart(text[n])) && strings.HasSuffix(window, text[:n]) && at.repeatsTyped(line, text[:n], text[n:]) {
			return n
		}
	}
	return 0
}

const codeStudioOperators = "=!<>&|+-*:/%^~?."

// repeatsTyped decides whether typed, which both ends the line and starts the answer, is
// a repetition. rest is the answer after it. A legitimate ")" or a second "=" has to
// survive, so short overlaps need a reason.
func (at codeStudioCursor) repeatsTyped(line, typed, rest string) bool {
	visible := codeStudioVisible(typed)
	if visible == 0 || visible >= codeStudioDistinctive {
		return visible > 0
	}
	before := rune(0)
	if len(typed) < len(line) {
		before = codeStudioLastRune(line[:len(line)-len(typed)])
	}
	next := codeStudioFirstRune(rest)
	whole := len(typed) >= len(strings.TrimLeft(line, " \t"))
	mark := strings.TrimSpace(typed)
	if codeStudioHasWord(mark) {
		if codeStudioWordRune(before) && codeStudioWordRune(codeStudioFirstRune(typed)) {
			return false // only the end of a longer word: "gre" and "e"
		}
		if !strings.ContainsFunc(mark, unicode.IsLetter) && !strings.Contains(mark, "_") {
			return rest != "" && before != '.' // a number that was only repeated ends there
		}
		word := !strings.ContainsFunc(mark, func(r rune) bool { return !codeStudioWordRune(r) })
		return whole || mark == typed && !strings.ContainsAny(mark, " \t") || word && len(mark) > 2 && mark != "long"
	}
	switch {
	case strings.Trim(mark, "([{") == "":
		// Without the repetition only if the typed bracket would stay open.
		scan := at.scan()
		scan.read(typed+rest, true)
		scan.read(at.tail(), false)
		return scan.openHere() > 0
	case strings.Trim(mark, ")]}") == "":
		if whole && (len(mark) > 1 || mark == "}") {
			return true
		}
		scan := at.scan()
		wrong, _ := scan.read(typed, true)
		return wrong > 0
	case len(mark) == 1 && strings.Contains("\"'`", mark):
		if at.openQuote(line) == codeStudioFirstRune(mark) {
			return next != 0 && !strings.ContainsRune(")]},;:+ \n", next)
		}
		return !codeStudioWordRune(next) && !strings.HasSuffix(line, mark+mark)
	case mark == "," || mark == ";":
		return true
	case mark == ".":
		return unicode.IsLetter(next)
	case strings.Trim(mark, codeStudioOperators) == "":
		return mark != typed || mark == ":" && next == ' ' || len(mark) > 1 && !strings.ContainsRune(codeStudioOperators, next)
	}
	return true
}

// afterLinesAbove removes lines at the start of text that repeat the lines before the
// cursor, whatever their indentation. typed is the unfinished line, which the answer then
// has to go on with.
func (at codeStudioCursor) afterLinesAbove(typed, text string) string {
	above := []string{}
	lines := strings.Split(at.Prefix, "\n")
	for i := len(lines) - 2; i >= 0 && len(above) < codeStudioCompletionMaxLines; i-- {
		if line := strings.TrimSpace(lines[i]); line != "" {
			above = append(above, line)
		}
	}
	answer := strings.SplitAfter(text, "\n")
	for n := len(above); n > 0; n-- {
		seen, visible, end := 0, 0, 0
		for i, line := range answer {
			content := strings.TrimSpace(line)
			if seen == n {
				end = i
				break
			}
			if content == "" {
				continue
			}
			if content != above[n-1-seen] {
				break
			}
			seen++
			visible += codeStudioVisible(content)
			end = i + 1
		}
		if seen < n || visible < codeStudioDistinctive {
			continue
		}
		rest := strings.Join(answer[end:], "")
		if typed == "" {
			return rest
		}
		if after, ok := strings.CutPrefix(strings.TrimLeft(rest, " \t\n"), typed); ok {
			return after
		}
	}
	return text
}

// codeStudioOpensBlock reports whether the next line belongs one level deeper.
func codeStudioOpensBlock(text string) bool {
	last := codeStudioLastRune(strings.TrimSpace(text))
	return last != 0 && strings.ContainsRune("{([:", last)
}

// aligned fits an answer to a line that holds only indentation.
func (at codeStudioCursor) aligned(indent, text string) string {
	body := text
	for {
		line, rest, more := strings.Cut(body, "\n")
		if !more || strings.TrimSpace(line) != "" {
			break
		}
		body = rest
	}
	own := codeStudioIndent(body)
	fresh := strings.TrimSpace(at.Prefix) == "" || codeStudioOpensBlock(at.Prefix)
	switch {
	case strings.HasPrefix(own, indent) && (len(body) == len(text) || indent != "" || fresh):
		return body[len(indent):]
	case len(body) < len(text):
		return text // leaves this block: the empty lines are meant
	}
	return body[len(own):]
}

// withIndent moves an answer whose block starts at column zero below the current line.
func (at codeStudioCursor) withIndent(text string) string {
	indent := codeStudioIndent(at.line())
	first, rest, more := strings.Cut(text, "\n")
	if indent == "" || !more || !codeStudioOpensBlock(at.line()+first) || at.Language == "yaml" || codeStudioIsMarkdown(at.Language) {
		return text
	}
	lines := strings.Split(rest, "\n")
	for _, line := range lines {
		content := strings.TrimSpace(line)
		if content == "" {
			continue
		}
		level := strings.ContainsRune(")]}", codeStudioFirstRune(content)) || strings.HasPrefix(content, "case ") || strings.HasPrefix(content, "default")
		if strings.HasPrefix(line, indent) && (level || len(codeStudioIndent(line)) > len(indent)) {
			return text
		}
		break
	}
	return first + "\n" + codeStudioShift(rest, indent)
}
