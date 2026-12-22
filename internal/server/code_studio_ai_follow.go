package server

import (
	"regexp"
	"strings"
	"unicode/utf8"
)

// What follows the cursor: an answer must not repeat it, and must not close a bracket or
// a string that is closed there.

// codeStudioScan follows brackets, strings and comments through code of any language. It
// only has to notice a bracket or a quote that is there twice, so it knows no grammar.
type codeStudioScan struct {
	open    []codeStudioOpenBracket
	quote   rune // the quote that ends the current string
	comment rune // '/' in a line comment, '*' in a block comment
	hash    bool // # starts a comment
	cut     bool // text is missing at the start: a closer without a partner proves nothing
}

type codeStudioOpenBracket struct {
	closer rune
	here   bool
}

var codeStudioHashComments = map[string]bool{
	"python": true, "py": true, "ruby": true, "rb": true, "yaml": true, "yml": true, "toml": true, "perl": true,
	"r": true, "elixir": true, "makefile": true, "dockerfile": true, "shell": true, "bash": true, "sh": true, "ini": true,
}

// codeStudioLooseBrackets are the languages in which a bracket needs no partner.
var codeStudioLooseBrackets = map[string]bool{
	"markdown": true, "md": true, "mdx": true, "text": true, "plaintext": true, "txt": true, "shell": true, "bash": true,
	"sh": true, "zsh": true, "latex": true, "tex": true, "csv": true, "log": true,
}

// scan is the state at the cursor.
func (at codeStudioCursor) scan() *codeStudioScan {
	line := at.line()
	scan := &codeStudioScan{hash: codeStudioHashComments[at.Language], cut: at.PrefixCut}
	scan.read(at.Prefix[:len(at.Prefix)-len(line)], false)
	scan.read(line, true)
	return scan
}

// read goes on with text. here marks what it opens as belonging to the line of the
// cursor. It returns the number of closers that close nothing, and the first of them.
func (s *codeStudioScan) read(text string, here bool) (wrong, first int) {
	first = -1
	skip, last := false, rune(0)
	for i, r := range text {
		previous := last
		last = r
		if skip {
			skip, last = false, 0
			continue
		}
		switch {
		case r == '\n':
			if s.quote != '`' {
				s.quote = 0
			}
			if s.comment == '/' {
				s.comment = 0
			}
		case s.comment != 0:
			if s.comment == '*' && previous == '*' && r == '/' {
				s.comment = 0
			}
		case r == '\\':
			skip = true
		case s.quote != 0:
			if r == s.quote {
				s.quote = 0
			}
		case r == '"' || r == '`' || r == '\'' && !codeStudioWordRune(previous):
			s.quote = r
		case r == '/' && previous == '/' && !strings.HasSuffix(text[:i], ":/"), r == '#' && s.hash:
			s.comment = '/'
		case r == '*' && previous == '/':
			s.comment, last = '*', 0
		case r == '(':
			s.open = append(s.open, codeStudioOpenBracket{')', here})
		case r == '[':
			s.open = append(s.open, codeStudioOpenBracket{']', here})
		case r == '{':
			s.open = append(s.open, codeStudioOpenBracket{'}', here})
		case r == ')' || r == ']' || r == '}':
			if top := len(s.open) - 1; top >= 0 && s.open[top].closer == r {
				s.open = s.open[:top]
			} else if top >= 0 || !s.cut {
				if wrong++; first < 0 {
					first = i
				}
			}
		}
	}
	return wrong, first
}

func (s *codeStudioScan) openHere() int {
	n := 0
	for _, bracket := range s.open {
		if bracket.here {
			n++
		}
	}
	return n
}

// tail is the text behind the cursor up to the first line that says something.
func (at codeStudioCursor) tail() string {
	end := 0
	for end < len(at.Suffix) {
		line := codeStudioFirstLine(at.Suffix[end:])
		end += len(line)
		if strings.TrimSpace(line) != "" || end == len(at.Suffix) {
			break
		}
		end++
	}
	return at.Suffix[:end]
}

// openQuote is the quote of the string that is open at the end of line. One line is
// enough, and a string literal that confused the scan further up does no harm.
func (at codeStudioCursor) openQuote(line string) rune {
	scan := &codeStudioScan{hash: codeStudioHashComments[at.Language]}
	scan.read(line, true)
	return scan.quote
}

// misfits counts what is wrong between text and the code behind it: closers without a
// partner, brackets of this line that stay open and a string that never ends.
func (at codeStudioCursor) misfits(text string) int {
	scan, tail := at.scan(), at.tail()
	scan.read(text, true)
	wrong, _ := scan.read(tail, false)
	wrong += scan.openHere()
	joined := at.line() + text + codeStudioFirstLine(tail)
	if quote := at.openQuote(joined[strings.LastIndexByte(joined, '\n')+1:]); quote == '"' || quote == '\'' {
		wrong++
	}
	return wrong
}

// withoutFollowing removes from the end of an answer what stands behind the cursor.
func (at codeStudioCursor) withoutFollowing(text string) string {
	line, behind := at.line(), strings.TrimSpace(at.behind())
	fresh := strings.TrimSpace(line) == ""
	switch {
	case behind == "":
		text = strings.TrimRight(text, " \t\n")
	case !fresh && strings.Contains(text, "\n"):
		first := strings.TrimRight(codeStudioFirstLine(text), " \t")
		if short, ok := strings.CutSuffix(first, behind); ok && at.misfits(short) <= at.misfits(first) {
			return short
		}
		if codeStudioHasWord(behind) || strings.ContainsAny(behind, "{([") {
			text = first // there is code behind the cursor: only its line can be completed
		}
	}
	for n := min(len(text), len(at.Suffix)); n > 0; n-- {
		if n < len(text) && !utf8.RuneStart(text[len(text)-n]) {
			continue
		}
		if again := text[len(text)-n:]; strings.HasPrefix(at.Suffix, again) && at.repeatsFollowing(text, again) {
			text = text[:len(text)-n]
			break
		}
	}
	return at.withoutLinesBelow(text)
}

func (at codeStudioCursor) repeatsFollowing(text, again string) bool {
	if text == again && len(text) == 1 && strings.Contains("=&|+-:/*<>", text) {
		return false // "=" in front of "= b" makes a comparison
	}
	// Whole lines of code are repeated even if the answer opened the block they close.
	for i, line := range strings.Split(again, "\n") {
		if line = codeStudioClosingTags.ReplaceAllString(line, ""); i > 0 && codeStudioVisible(line) > 3 && codeStudioHasWord(line) {
			return true
		}
	}
	if tag := codeStudioLastClosingTag(again); tag != "" && codeStudioOpensTag(text, tag) {
		return false
	}
	return at.misfits(text[:len(text)-len(again)]) <= at.misfits(text)
}

var (
	codeStudioClosingTag  = regexp.MustCompile(`</([A-Za-z][\w.:-]*)\s*>\s*$`)
	codeStudioClosingTags = regexp.MustCompile(`</[^>]*>`)
)

func codeStudioLastClosingTag(text string) string {
	if match := codeStudioClosingTag.FindStringSubmatch(text); match != nil {
		return match[1]
	}
	return ""
}

// codeStudioOpensTag reports whether every </name> in text has its own opening tag there.
func codeStudioOpensTag(text, name string) bool {
	opened := 0
	for rest := text; ; {
		at := strings.Index(rest, "<"+name)
		if at < 0 {
			break
		}
		rest = rest[at+1+len(name):]
		tag, _, _ := strings.Cut(rest, ">")
		if !strings.HasSuffix(tag, "/") && (rest == "" || strings.ContainsRune("> \t\n/", rune(rest[0]))) {
			opened++
		}
	}
	return opened >= strings.Count(text, "</"+name)
}

// withoutLinesBelow removes lines at the end of an answer that repeat the next lines of
// the file. A line that is also there further down proves nothing on its own: "if err !=
// nil {" follows itself all the time.
func (at codeStudioCursor) withoutLinesBelow(text string) string {
	line, behind := at.line(), at.behind()
	fresh := strings.TrimSpace(line) == ""
	below := []string{}
	if strings.TrimSpace(behind) != "" {
		if !fresh {
			return text
		}
		below = append(below, strings.TrimRight(line+behind, " \t"))
	}
	for _, next := range strings.Split(at.Suffix, "\n")[1:] {
		if next = strings.TrimRight(next, " \t"); next != "" {
			below = append(below, next)
		}
	}
	parts, start := strings.SplitAfter(text, "\n"), 0
	for i, part := range parts {
		if at.repeatsLines(line, parts, i, below) {
			before := strings.TrimRight(text[:start], " \t\n")
			if at.repeatsFollowing(text, text[len(before):]) {
				if before != "" && strings.TrimSpace(behind) != "" {
					before += "\n"
				}
				return before
			}
		}
		start += len(part)
	}
	return text
}

// repeatsLines reports whether the answer from line i on is the start of below.
func (at codeStudioCursor) repeatsLines(line string, parts []string, i int, below []string) bool {
	seen := 0
	for n := i; n < len(parts); n++ {
		own := strings.TrimRight(parts[n], " \t\n")
		if n == 0 {
			own = line + own
		}
		if strings.TrimSpace(own) == "" {
			if n == i {
				return false
			}
			continue
		}
		if seen == len(below) || own != below[seen] {
			return false
		}
		seen++
	}
	return seen > 0
}

// withoutExcess cuts an answer at the first closing bracket that has nothing to close.
func (at codeStudioCursor) withoutExcess(text string) string {
	if codeStudioLooseBrackets[at.Language] {
		return text
	}
	scan := at.scan()
	if _, first := scan.read(text, true); first >= 0 {
		return text[:first]
	}
	// The bracket fits, but the code behind the cursor closes the same one.
	inner := &codeStudioScan{hash: scan.hash, quote: at.scan().quote, comment: at.scan().comment}
	if _, first := inner.read(text, true); first >= 0 && at.unmatchedBehind(text[:first]) < at.unmatchedBehind(text) {
		return text[:first]
	}
	return text
}

// unmatchedBehind counts the closers behind the cursor that would close nothing.
func (at codeStudioCursor) unmatchedBehind(text string) int {
	scan := at.scan()
	scan.read(text, true)
	wrong, _ := scan.read(at.tail(), false)
	return wrong
}

// limited keeps a short piece that ends with a complete statement where there is one.
func (at codeStudioCursor) limited(text string) string {
	lines := strings.SplitAfter(text, "\n")
	if len(lines) <= codeStudioCompletionMaxLines && utf8.RuneCountInString(text) <= codeStudioCompletionMaxChars {
		return text
	}
	scan := at.scan()
	depth := len(scan.open)
	size, end, closed := 0, 0, 0
	for i, line := range lines {
		if size += utf8.RuneCountInString(line); size > codeStudioCompletionMaxChars || i == codeStudioCompletionMaxLines {
			break
		}
		scan.read(line, true)
		end += len(line)
		deeper := i+1 < len(lines) && len(codeStudioIndent(lines[i+1])) > len(codeStudioIndent(line))
		if len(scan.open) <= depth && scan.quote == 0 && !(deeper && codeStudioOpensBlock(line)) {
			closed = end
		}
	}
	if closed > 0 {
		end = closed
	}
	return strings.TrimRight(text[:end], " \t\n")
}

var codeStudioOneLineHead = regexp.MustCompile(`^(?:if|for|while|with|switch|catch)\b`)

// joined separates an answer from the code that stands directly behind the cursor.
func (at codeStudioCursor) joined(text string) string {
	line, behind := at.line(), at.behind()
	if strings.TrimSpace(behind) == "" {
		return strings.TrimRight(text, " \t\n")
	}
	last := codeStudioLastRune(text)
	glued := codeStudioWordRune(codeStudioFirstRune(behind))
	if strings.TrimSpace(line) != "" {
		if glued && codeStudioWordRune(last) && !codeStudioWordRune(codeStudioLastRune(line)) {
			return text + " "
		}
		return text
	}
	switch {
	case last == '\n':
		return text + line
	case glued && codeStudioWordRune(last):
		return text + " "
	case glued && (last == ';' || last == '}' || last == ')' && !codeStudioOneLineHead.MatchString(text)):
		return text + "\n" + line
	}
	return text
}
