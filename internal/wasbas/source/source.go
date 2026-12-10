// Package source holds the files of one WasBas compilation and maps UTF-8 byte
// offsets to positions counted in UTF-16 code units (CodeMirror offsets).
package source

import (
	"sort"
	"unicode/utf8"
)

// FileSet holds the files of one compilation. File IDs are indices into Files.
type FileSet struct{ Files []*File }

// NewFileSet returns an empty file set.
func NewFileSet() *FileSet { return &FileSet{} }

// Add appends a file. path is project-relative with forward slashes ("main.bas", "src/main.bas").
// The file's dialect comes from a '$DIALECT line 1 (DetectDialect) and is modern otherwise.
func (fs *FileSet) Add(path, text string) *File {
	return fs.AddWithDialect(path, text, DialectModern)
}

// AddWithDialect appends a file like Add. def is the dialect when line 1 has no
// valid '$DIALECT metacommand; sema passes the manifest default (P4b-3).
func (fs *FileSet) AddWithDialect(path, text string, def Dialect) *File {
	d, ok := DetectDialect(text)
	if !ok {
		d = def
	}
	f := &File{ID: len(fs.Files), Path: path, Text: text, Dialect: d}
	f.buildLines()
	fs.Files = append(fs.Files, f)
	return f
}

// File returns the file with the given ID, or nil if out of range.
func (fs *FileSet) File(id int) *File {
	if fs == nil || id < 0 || id >= len(fs.Files) {
		return nil
	}
	return fs.Files[id]
}

// Path returns the path of file id, or "" if out of range.
func (fs *FileSet) Path(id int) string {
	if f := fs.File(id); f != nil {
		return f.Path
	}
	return ""
}

// File is one source file. Text is the original UTF-8 text (line endings preserved).
// Dialect is the file's dialect (P4b-3), set by Add or AddWithDialect.
type File struct {
	ID      int
	Path    string
	Text    string
	Dialect Dialect
	lines   []lineInfo
}

// lineInfo describes one line: bytes [start, end) are its content, its terminator
// (if any) ends before next, and unit is the UTF-16 offset of start.
type lineInfo struct {
	start int
	end   int
	next  int
	unit  int
}

func (f *File) buildLines() {
	t := f.Text
	lines := make([]lineInfo, 0, 16)
	start, unit := 0, 0
	for i := 0; i < len(t); i++ {
		c := t[i]
		if c != '\n' && c != '\r' {
			continue
		}
		next := i + 1
		if c == '\r' && next < len(t) && t[next] == '\n' {
			next++
		}
		lines = append(lines, lineInfo{start: start, end: i, next: next, unit: unit})
		unit += units(t[start:i]) + 1
		start = next
		i = next - 1
	}
	f.lines = append(lines, lineInfo{start: start, end: len(t), next: len(t), unit: unit})
}

func (f *File) table() []lineInfo {
	if f.lines == nil {
		f.buildLines()
	}
	return f.lines
}

// units counts the UTF-16 code units of s. Invalid bytes count as one unit each.
func units(s string) int {
	n := 0
	for i := 0; i < len(s); {
		r, size := utf8.DecodeRuneInString(s[i:])
		if r >= 0x10000 {
			n += 2
		} else {
			n++
		}
		i += size
	}
	return n
}

// PosAt converts a UTF-8 byte offset in Text to a Pos. The offset is clamped to
// [0, len(Text)]; an offset inside a line terminator maps to the terminator's position.
func (f *File) PosAt(byteOffset int) Pos {
	lines := f.table()
	off := byteOffset
	if off < 0 {
		off = 0
	}
	if off > len(f.Text) {
		off = len(f.Text)
	}
	i := sort.Search(len(lines), func(i int) bool { return lines[i].start > off }) - 1
	if i < 0 {
		i = 0
	}
	ln := lines[i]
	end := off
	if end > ln.end {
		end = ln.end
	}
	col := units(f.Text[ln.start:end])
	return Pos{File: f.ID, Offset: ln.unit + col, Line: i + 1, Col: col + 1}
}

// SpanAt converts a byte range [start, end) to a Span.
func (f *File) SpanAt(start, end int) Span {
	return Span{Start: f.PosAt(start), End: f.PosAt(end)}
}

// LineText returns line n (1-based) without its terminator; "" if out of range.
func (f *File) LineText(n int) string {
	lines := f.table()
	if n < 1 || n > len(lines) {
		return ""
	}
	ln := lines[n-1]
	return f.Text[ln.start:ln.end]
}

// LineCount returns the number of lines; a trailing terminator starts an empty last line.
func (f *File) LineCount() int { return len(f.table()) }

// Pos is a source position. Line and Col are 1-based; Col and Offset count UTF-16 code units.
// CRLF, LF and lone CR each end a line, and each terminator counts as ONE unit in Offset.
// The zero Pos (Line == 0) means "no position".
type Pos struct {
	File   int
	Offset int
	Line   int
	Col    int
}

// IsValid reports whether p carries a position.
func (p Pos) IsValid() bool { return p.Line > 0 }

// Span is [Start, End), End exclusive.
type Span struct{ Start, End Pos }

// IsValid reports whether s carries a position.
func (s Span) IsValid() bool { return s.Start.Line > 0 }
