package lsp

import (
	"net/url"
	"path/filepath"
	"runtime"
	"strings"
	"unicode"
	"unicode/utf8"

	"aurago/internal/wasbas/source"
)

// Position is an LSP position: a 0-based line and a 0-based character offset
// counted in UTF-16 code units.
type Position struct {
	Line      int `json:"line"`
	Character int `json:"character"`
}

// Range is an LSP range, End exclusive.
type Range struct {
	Start Position `json:"start"`
	End   Position `json:"end"`
}

// positionOf converts a WasBas position (1-based line, 1-based UTF-16 column).
func positionOf(p source.Pos) Position {
	return Position{Line: max(p.Line-1, 0), Character: max(p.Col-1, 0)}
}

// rangeOf converts a WasBas span. A span without a location gives 0:0-0:0.
func rangeOf(s source.Span) Range {
	if !s.IsValid() {
		return Range{}
	}
	end := s.End
	if !end.IsValid() {
		end = s.Start
	}
	return Range{Start: positionOf(s.Start), End: positionOf(end)}
}

// nextLine returns the offset after the line terminator that starts at or
// after start, and whether there is one. LF, CRLF and a lone CR each end a line.
func nextLine(text string, start int) (int, bool) {
	for i := start; i < len(text); i++ {
		switch text[i] {
		case '\n':
			return i + 1, true
		case '\r':
			if i+1 < len(text) && text[i+1] == '\n' {
				return i + 2, true
			}
			return i + 1, true
		}
	}
	return 0, false
}

// lineEnd returns the offset of the terminator of the line that starts at
// start, or len(text).
func lineEnd(text string, start int) int {
	for i := start; i < len(text); i++ {
		if text[i] == '\n' || text[i] == '\r' {
			return i
		}
	}
	return len(text)
}

// utf16Len counts the UTF-16 code units of s.
func utf16Len(s string) int {
	n := 0
	for _, r := range s {
		if r >= 0x10000 {
			n += 2
		} else {
			n++
		}
	}
	return n
}

// offsetAt converts an LSP position to a byte offset in text. A line or
// character beyond the text is clamped to its end.
func offsetAt(text string, line, character int) int {
	if line < 0 || character < 0 {
		return 0
	}
	start := 0
	for i := 0; i < line; i++ {
		next, ok := nextLine(text, start)
		if !ok {
			return len(text)
		}
		start = next
	}
	end := lineEnd(text, start)
	if character == 0 {
		return start
	}
	units := 0
	for off := start; off < end; {
		r, size := utf8.DecodeRuneInString(text[off:end])
		width := 1
		if r >= 0x10000 {
			width = 2
		}
		if units+width > character {
			return off
		}
		units += width
		off += size
	}
	return end
}

// endPosition returns the LSP position after the last character of text.
func endPosition(text string) Position {
	line, start := 0, 0
	for {
		next, ok := nextLine(text, start)
		if !ok {
			break
		}
		line++
		start = next
	}
	return Position{Line: line, Character: utf16Len(text[start:lineEnd(text, start)])}
}

// isIdentRune reports whether r can be part of a WasBas identifier.
func isIdentRune(r rune) bool {
	return r == '_' || unicode.IsLetter(r) || unicode.IsDigit(r)
}

// isSuffixRune reports whether r is a type suffix of a WasBas name: $ % ! #
// always, and & in a QB file. In a modern file & is the concatenation
// operator, so prefix&name is two names there and one name in QB.
func isSuffixRune(r rune, qb bool) bool {
	switch r {
	case '$', '%', '!', '#':
		return true
	case '&':
		return qb
	}
	return false
}

// isIdentName reports whether name is a usable WasBas identifier: identifier
// runes with at most one type suffix of the dialect.
func isIdentName(name string, qb bool) bool {
	if name == "" {
		return false
	}
	runes := []rune(name)
	if isSuffixRune(runes[len(runes)-1], qb) {
		runes = runes[:len(runes)-1]
	}
	if len(runes) == 0 || unicode.IsDigit(runes[0]) {
		return false
	}
	for _, r := range runes {
		if !isIdentRune(r) {
			return false
		}
	}
	return true
}

// wordStart returns the start of the identifier that ends at or contains
// offset. A cursor right behind a type suffix belongs to the name before it.
func wordStart(text string, offset int, qb bool) int {
	start := offset
	for start > 0 {
		r, size := utf8.DecodeLastRuneInString(text[:start])
		if !isIdentRune(r) {
			break
		}
		start -= size
	}
	if start == offset && start > 0 {
		if r, size := utf8.DecodeLastRuneInString(text[:start]); isSuffixRune(r, qb) {
			inner := start - size
			for inner > 0 {
				r, size := utf8.DecodeLastRuneInString(text[:inner])
				if !isIdentRune(r) {
					break
				}
				inner -= size
			}
			if inner < start-size {
				start = inner
			}
		}
	}
	return start
}

// wordAt returns the byte range of the identifier around offset: the run of
// identifier runes that touches offset, plus its type suffix. An offset that
// touches no identifier gives an empty range.
func wordAt(text string, offset int, qb bool) (int, int) {
	if offset < 0 {
		offset = 0
	}
	if offset > len(text) {
		offset = len(text)
	}
	for offset > 0 && offset < len(text) && !utf8.RuneStart(text[offset]) {
		offset--
	}
	start, end := wordStart(text, offset, qb), offset
	for end < len(text) {
		r, size := utf8.DecodeRuneInString(text[end:])
		if !isIdentRune(r) {
			break
		}
		end += size
	}
	if end < len(text) {
		if r, size := utf8.DecodeRuneInString(text[end:]); isSuffixRune(r, qb) {
			end += size
		}
	}
	if start == end {
		return offset, offset
	}
	return start, end
}

// pathFromURI converts a file URI to an OS path. It refuses everything that is
// not a file URI with an absolute path, a query or a fragment, and a segment
// that decodes to a path separator.
func pathFromURI(uri string) (string, bool) {
	rest := uri
	if len(rest) < len("file://") || !strings.EqualFold(rest[:len("file://")], "file://") {
		return "", false
	}
	rest = rest[len("file://"):]
	if len(rest) >= len("localhost/") && strings.EqualFold(rest[:len("localhost/")], "localhost/") {
		rest = rest[len("localhost"):]
	}
	if !strings.HasPrefix(rest, "/") || strings.ContainsAny(rest, "?#") {
		return "", false
	}
	segments := strings.Split(rest[1:], "/")
	for i, segment := range segments {
		decoded, err := url.PathUnescape(segment)
		if err != nil || strings.ContainsAny(decoded, "/\x00") {
			return "", false
		}
		segments[i] = decoded
	}
	p := "/" + strings.Join(segments, "/")
	if runtime.GOOS == "windows" {
		if len(p) >= 3 && p[0] == '/' && isDriveLetter(p[1]) && p[2] == ':' {
			p = p[1:]
		}
		return filepath.FromSlash(p), true
	}
	return p, true
}

// isDriveLetter reports whether c is a Windows drive letter.
func isDriveLetter(c byte) bool {
	return (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z')
}

// uriFromPath converts an OS path to a file URI.
func uriFromPath(path string) string {
	slash := filepath.ToSlash(path)
	if !strings.HasPrefix(slash, "/") {
		slash = "/" + slash
	}
	u := url.URL{Scheme: "file", Path: slash}
	return u.String()
}
