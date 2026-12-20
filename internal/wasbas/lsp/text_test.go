package lsp

import (
	"path/filepath"
	"runtime"
	"testing"
	"unicode/utf8"

	"aurago/internal/wasbas/source"
)

func TestOffsetAt(t *testing.T) {
	cases := []struct {
		name       string
		text       string
		line, char int
		want       int
	}{
		{"start", "abc", 0, 0, 0},
		{"second line", "ab\ncd", 1, 1, 4},
		{"crlf", "ab\r\ncd", 1, 0, 4},
		{"lone cr", "ab\rcd", 1, 0, 3},
		{"end of line", "ab\ncd", 0, 2, 2},
		{"behind the line end", "ab\ncd", 0, 9, 2},
		{"behind the last line", "ab\ncd", 7, 0, 5},
		{"astral rune is two units", "a\U0001F600b", 0, 3, 5},
		{"inside an astral rune", "a\U0001F600b", 0, 2, 1},
		{"negative position", "abc", -1, -1, 0},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := offsetAt(c.text, c.line, c.char); got != c.want {
				t.Errorf("offsetAt(%q, %d, %d) = %d, want %d", c.text, c.line, c.char, got, c.want)
			}
		})
	}
}

func TestLineColAt(t *testing.T) {
	cases := []struct {
		name      string
		text      string
		offset    int
		line, col int
	}{
		{"start", "abc", 0, 1, 1},
		{"second line", "ab\ncd", 3, 2, 1},
		{"crlf", "ab\r\ncd", 4, 2, 1},
		{"lone cr", "ab\rcd", 3, 2, 1},
		{"astral rune", "a\U0001F600b", 5, 1, 4},
		{"inside an astral rune", "a\U0001F600b", 3, 1, 2},
		{"behind the text", "ab\ncd", 99, 2, 3},
		{"at the text end", "ab\ncd", 5, 2, 3},
		{"negative", "abc", -5, 1, 1},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			line, col := lineColAt(c.text, c.offset)
			if line != c.line || col != c.col {
				t.Errorf("lineColAt(%q, %d) = %d:%d, want %d:%d", c.text, c.offset, line, col, c.line, c.col)
			}
		})
	}
}

func TestOffsetAtLineColAtRoundTrip(t *testing.T) {
	text := "Dim total As Integer\r\ntotal = \"ä\" & \"\U0001F600\"\nPrint total\n"
	for offset := 0; offset <= len(text); offset++ {
		if offset < len(text) && (!utf8.RuneStart(text[offset]) || text[offset] == '\n' || text[offset] == '\r') {
			continue
		}
		line, col := lineColAt(text, offset)
		if got := offsetAt(text, line-1, col-1); got != offset {
			t.Errorf("offset %d: lineColAt = %d:%d, offsetAt = %d", offset, line, col, got)
		}
	}
}

func TestPositionOf(t *testing.T) {
	if got, want := positionOf(source.Pos{Line: 3, Col: 5}), (Position{Line: 2, Character: 4}); got != want {
		t.Errorf("positionOf(3:5) = %+v, want %+v", got, want)
	}
	if got, want := positionOf(source.Pos{}), (Position{}); got != want {
		t.Errorf("positionOf(no position) = %+v, want %+v", got, want)
	}
}

func TestRangeOf(t *testing.T) {
	span := source.Span{Start: source.Pos{Line: 2, Col: 3}, End: source.Pos{Line: 2, Col: 8}}
	if got, want := rangeOf(span), (Range{Start: Position{Line: 1, Character: 2}, End: Position{Line: 1, Character: 7}}); got != want {
		t.Errorf("rangeOf(%+v) = %+v, want %+v", span, got, want)
	}
	open := source.Span{Start: source.Pos{Line: 2, Col: 3}}
	if got, want := rangeOf(open), (Range{Start: Position{Line: 1, Character: 2}, End: Position{Line: 1, Character: 2}}); got != want {
		t.Errorf("rangeOf(%+v) = %+v, want %+v", open, got, want)
	}
	if got, want := rangeOf(source.Span{}), (Range{}); got != want {
		t.Errorf("rangeOf(no span) = %+v, want %+v", got, want)
	}
}

func TestEndPosition(t *testing.T) {
	cases := []struct {
		name string
		text string
		want Position
	}{
		{"one line", "abc", Position{Line: 0, Character: 3}},
		{"trailing newline", "abc\n", Position{Line: 1, Character: 0}},
		{"crlf", "abc\r\ndef", Position{Line: 1, Character: 3}},
		{"astral rune", "a\U0001F600", Position{Line: 0, Character: 3}},
		{"empty", "", Position{}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := endPosition(c.text); got != c.want {
				t.Errorf("endPosition(%q) = %+v, want %+v", c.text, got, c.want)
			}
		})
	}
}

func TestNextLineAndLineEnd(t *testing.T) {
	cases := []struct {
		name  string
		text  string
		start int
		next  int
		ok    bool
		end   int
	}{
		{"lf", "ab\ncd", 0, 3, true, 2},
		{"crlf", "ab\r\ncd", 0, 4, true, 2},
		{"lone cr", "ab\rcd", 0, 3, true, 2},
		{"last line", "ab\ncd", 3, 0, false, 5},
		{"trailing lf", "ab\n", 0, 3, true, 2},
		{"empty", "", 0, 0, false, 0},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			next, ok := nextLine(c.text, c.start)
			if next != c.next || ok != c.ok {
				t.Errorf("nextLine(%q, %d) = %d, %v; want %d, %v", c.text, c.start, next, ok, c.next, c.ok)
			}
			if got := lineEnd(c.text, c.start); got != c.end {
				t.Errorf("lineEnd(%q, %d) = %d, want %d", c.text, c.start, got, c.end)
			}
		})
	}
}

func TestUTF16Len(t *testing.T) {
	cases := []struct {
		text string
		want int
	}{
		{"abc", 3},
		{"ä", 1},
		{"\U0001F600", 2},
		{"a\U0001F600b", 4},
		{"", 0},
	}
	for _, c := range cases {
		if got := utf16Len(c.text); got != c.want {
			t.Errorf("utf16Len(%q) = %d, want %d", c.text, got, c.want)
		}
	}
}

func TestWordAt(t *testing.T) {
	cases := []struct {
		name       string
		text       string
		offset     int
		qb         bool
		start, end int
	}{
		{"inside", "total = 1", 2, false, 0, 5},
		{"at the end", "total = 1", 5, false, 0, 5},
		{"at the start", "total = 1", 0, false, 0, 5},
		{"type suffix", "name$ = \"x\"", 3, false, 0, 5},
		{"behind the suffix", "name$ = \"x\"", 5, false, 0, 5},
		{"suffix itself", "name$ = \"x\"", 4, false, 0, 5},
		{"digits", "x = 42", 5, false, 4, 6},
		{"underscore", "_tmp = 1", 2, false, 0, 4},
		{"whitespace", "a + b", 3, false, 3, 3},
		{"operator", "a + b", 2, false, 2, 2},
		{"behind the text", "abc", 99, false, 0, 3},
		{"before the text", "abc", -1, false, 0, 3},
		{"empty", "", 0, false, 0, 0},
		// & is the concatenation operator in a modern file and a suffix in QB.
		{"concat, right operand", "prefix&name", 7, false, 7, 11},
		{"concat, left operand", "prefix&name", 3, false, 0, 6},
		{"concat, at the operator", "prefix&name", 6, false, 0, 6},
		{"QB suffix", "name& = 1", 4, true, 0, 5},
		{"QB suffix, behind it", "name& = 1", 5, true, 0, 5},
		{"QB suffix, the name after it", "name& other", 6, true, 6, 11},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			start, end := wordAt(c.text, c.offset, c.qb)
			if start != c.start || end != c.end {
				t.Errorf("wordAt(%q, %d, qb=%v) = %d, %d; want %d, %d", c.text, c.offset, c.qb, start, end, c.start, c.end)
			}
		})
	}
}

func TestWordStart(t *testing.T) {
	cases := []struct {
		name   string
		text   string
		offset int
		qb     bool
		want   int
	}{
		{"inside", "total", 3, false, 0},
		{"end", "total", 5, false, 0},
		{"start", "total", 0, false, 0},
		{"after a dot", "a.b", 2, false, 2},
		{"before the suffix", "name$", 4, false, 0},
		{"behind the suffix", "name$", 5, false, 0},
		{"behind a space", "x = 1", 1, false, 0},
		{"only a suffix", "$", 1, false, 1},
		{"behind the concat operator", "prefix&", 7, false, 7},
		{"behind the QB suffix", "prefix&", 7, true, 0},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := wordStart(c.text, c.offset, c.qb); got != c.want {
				t.Errorf("wordStart(%q, %d, qb=%v) = %d, want %d", c.text, c.offset, c.qb, got, c.want)
			}
		})
	}
}

func TestIsIdentName(t *testing.T) {
	cases := []struct {
		name string
		qb   bool
		want bool
	}{
		{"total", false, true},
		{"name$", false, true},
		{"_tmp", false, true},
		{"a1", false, true},
		{"ä", false, true},
		{"", false, false},
		{"1a", false, false},
		{"$", false, false},
		{"a$b", false, false},
		{"a b", false, false},
		{"a%!", false, false},
		{"name&", false, false},
		{"name&", true, true},
	}
	for _, c := range cases {
		if got := isIdentName(c.name, c.qb); got != c.want {
			t.Errorf("isIdentName(%q, qb=%v) = %v, want %v", c.name, c.qb, got, c.want)
		}
	}
}

func TestPathFromURI(t *testing.T) {
	cases := []struct {
		name string
		uri  string
		want string // on a POSIX host
		win  string // on Windows
		ok   bool
	}{
		{"absolute", "file:///workspace/src/main.bas", "/workspace/src/main.bas", `\workspace\src\main.bas`, true},
		{"localhost", "file://localhost/workspace/main.bas", "/workspace/main.bas", `\workspace\main.bas`, true},
		{"percent encoded", "file:///work%20space/my%2Bfile.bas", "/work space/my+file.bas", `\work space\my+file.bas`, true},
		{"drive letter", "file:///C:/work/main.bas", "/C:/work/main.bas", `C:\work\main.bas`, true},
		{"scheme case", "FILE:///workspace/main.bas", "/workspace/main.bas", `\workspace\main.bas`, true},
		{"http", "http://example.com/main.bas", "", "", false},
		{"relative", "file:relative.bas", "", "", false},
		{"query", "file:///workspace/main.bas?v=1", "", "", false},
		{"fragment", "file:///workspace/main.bas#top", "", "", false},
		{"encoded separator", "file:///workspace/a%2Fb.bas", "", "", false},
		{"encoded nul", "file:///workspace/a%00b.bas", "", "", false},
		{"bad escape", "file:///workspace/%zz.bas", "", "", false},
		{"no path", "file://", "", "", false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			want := c.want
			if runtime.GOOS == "windows" {
				want = c.win
			}
			got, ok := pathFromURI(c.uri)
			if ok != c.ok || (ok && got != want) {
				t.Errorf("pathFromURI(%q) = %q, %v; want %q, %v", c.uri, got, ok, want, c.ok)
			}
		})
	}
}

func TestURIFromPath(t *testing.T) {
	cases := []struct {
		name string
		path string
		want string
	}{
		{"posix", "/workspace/main.bas", "file:///workspace/main.bas"},
		{"space", "/workspace/my file.bas", "file:///workspace/my%20file.bas"},
		{"non-ascii", "/workspace/ä.bas", "file:///workspace/%C3%A4.bas"},
		{"relative", "main.bas", "file:///main.bas"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := uriFromPath(c.path); got != c.want {
				t.Errorf("uriFromPath(%q) = %q, want %q", c.path, got, c.want)
			}
		})
	}
}

func TestPathURIRoundTrip(t *testing.T) {
	paths := []string{
		filepath.Join(t.TempDir(), "my file.bas"),
		filepath.Join(t.TempDir(), "src", "ä.bas"),
		filepath.Join(t.TempDir(), "a+b#c.bas"),
	}
	for _, path := range paths {
		got, ok := pathFromURI(uriFromPath(path))
		if !ok || got != path {
			t.Errorf("pathFromURI(uriFromPath(%q)) = %q, %v", path, got, ok)
		}
	}
}
