package desktopbackup

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"path"
)

// The index is one JSON object per line: a header, one line per entry and an
// end line with the totals.
const (
	IndexFormat     = 1
	MaxIndexBytes   = 64 << 20
	MaxIndexEntries = 80_000

	CodeIndexInvalid      = "desktop_index_invalid"
	CodeFormatUnsupported = "desktop_format_unsupported"

	maxIndexLineBytes = 64 << 10
)

var (
	ErrIndexInvalid      = errors.New(CodeIndexInvalid)
	ErrFormatUnsupported = errors.New(CodeFormatUnsupported)
	// ErrIndexFull is returned by IndexWriter.Add at the entry or size limit.
	ErrIndexFull = errors.New("desktop backup index is full")
)

// Header is the first line of an index.
type Header struct {
	Format int    `json:"format"`
	OS     string `json:"os"`
}

type fileLine struct {
	P string `json:"p"`
	S int64  `json:"s"`
	H string `json:"h"`
	M uint32 `json:"m"`
	T int64  `json:"t"`
}

type dirLine struct {
	P string `json:"p"`
	D bool   `json:"d"`
}

type endLine struct {
	End     bool  `json:"end"`
	Entries int   `json:"entries"`
	Bytes   int64 `json:"bytes"`
}

// entrySet validates entries the same way when writing and reading.
type entrySet struct {
	files, dirs map[string]bool // dirs: listed or parent of a listed entry
	listedDirs  map[string]bool
	entries     int
	bytes       int64
}

func newEntrySet() *entrySet {
	return &entrySet{files: map[string]bool{}, dirs: map[string]bool{}, listedDirs: map[string]bool{}}
}

func (s *entrySet) add(e Entry) error {
	item, err := KindOf(e.Path)
	if err != nil {
		return err
	}
	blob := item.Kind == KindCYDBlob || item.Kind == KindGameBlob
	switch {
	case item.Kind == KindIndex:
		return errors.New("the index cannot list itself")
	case e.Dir && blob:
		return fmt.Errorf("folder entry in a blob store: %q", e.Path)
	case !e.Dir && item.Rel == "":
		return fmt.Errorf("file in place of a folder: %q", e.Path)
	case !e.Dir && (!sha256Pattern.MatchString(e.SHA256) || e.Size < 0 || e.Size > math.MaxInt64-s.bytes):
		return fmt.Errorf("invalid size or hash: %q", e.Path)
	case !e.Dir && blob && e.SHA256 != item.SHA256:
		return fmt.Errorf("blob name does not match its hash: %q", e.Path)
	case s.files[e.Path] || s.listedDirs[e.Path]:
		return fmt.Errorf("duplicate path: %q", e.Path)
	case !e.Dir && s.dirs[e.Path]:
		return fmt.Errorf("path is a file and a folder: %q", e.Path)
	case s.entries >= MaxIndexEntries:
		return ErrIndexFull
	}
	for p := path.Dir(e.Path); p != "."; p = path.Dir(p) {
		if s.files[p] {
			return fmt.Errorf("path is a file and a folder: %q", p)
		}
		s.dirs[p] = true
	}
	if e.Dir {
		s.dirs[e.Path], s.listedDirs[e.Path] = true, true
	} else {
		s.files[e.Path] = true
		s.bytes += e.Size
	}
	s.entries++
	return nil
}

// IndexWriter collects the index in memory, because it is written after the
// entries it describes.
type IndexWriter struct {
	buf bytes.Buffer
	set *entrySet
}

// NewIndexWriter starts an index written on the system goos.
func NewIndexWriter(goos string) *IndexWriter {
	w := &IndexWriter{set: newEntrySet()}
	line, _ := json.Marshal(Header{Format: IndexFormat, OS: goos})
	w.buf.Write(append(line, '\n'))
	return w
}

// Add appends one entry. It refuses whatever ReadIndex would refuse.
func (w *IndexWriter) Add(e Entry) error {
	var v any = fileLine{P: e.Path, S: e.Size, H: e.SHA256, M: e.Mode, T: e.MTime}
	if e.Dir {
		v = dirLine{P: e.Path, D: true}
	}
	line, err := json.Marshal(v)
	if err != nil {
		return fmt.Errorf("encode desktop index entry: %w", err)
	}
	// 128 bytes are kept for the end line.
	if len(line) >= maxIndexLineBytes || w.buf.Len()+len(line)+128 > MaxIndexBytes {
		return ErrIndexFull
	}
	if err := w.set.add(e); err != nil {
		return err
	}
	w.buf.Write(append(line, '\n'))
	return nil
}

// WriteTo writes the finished index including the end line.
func (w *IndexWriter) WriteTo(out io.Writer) (int64, error) {
	end, err := json.Marshal(endLine{End: true, Entries: w.set.entries, Bytes: w.set.bytes})
	if err != nil {
		return 0, fmt.Errorf("encode desktop index end: %w", err)
	}
	n, err := out.Write(w.buf.Bytes())
	if err != nil {
		return int64(n), fmt.Errorf("write desktop index: %w", err)
	}
	m, err := out.Write(append(end, '\n'))
	if err != nil {
		return int64(n + m), fmt.Errorf("write desktop index end: %w", err)
	}
	return int64(n + m), nil
}

// ReadIndex streams the index and calls fn for every valid entry. The index is
// only proven complete when ReadIndex returns nil: callers must discard what
// they collected otherwise. Errors wrap ErrIndexInvalid or
// ErrFormatUnsupported; an error of fn is returned as it is.
func ReadIndex(r io.Reader, fn func(Entry) error) (Header, error) {
	invalid := func(format string, args ...any) error {
		return fmt.Errorf("%w: "+format, append([]any{ErrIndexInvalid}, args...)...)
	}
	limited := &io.LimitedReader{R: r, N: MaxIndexBytes + 1}
	lines := bufio.NewReaderSize(limited, maxIndexLineBytes)
	next := func() ([]byte, error) {
		line, err := lines.ReadSlice('\n')
		switch {
		case limited.N <= 0:
			return nil, invalid("larger than %d bytes", MaxIndexBytes)
		case errors.Is(err, io.EOF):
			return nil, invalid("the end line is missing or incomplete")
		case err != nil:
			return nil, invalid("read line: %w", err)
		}
		return line, nil
	}

	var header Header
	line, err := next()
	if err != nil {
		return header, err
	}
	if err := json.Unmarshal(line, &header); err != nil || header.Format < 1 {
		return header, invalid("bad header")
	}
	if header.Format > IndexFormat {
		return header, fmt.Errorf("%w: format %d", ErrFormatUnsupported, header.Format)
	}

	set := newEntrySet()
	for {
		line, err := next()
		if err != nil {
			return header, err
		}
		var v struct {
			fileLine
			D       bool  `json:"d"`
			End     bool  `json:"end"`
			Entries int   `json:"entries"`
			Bytes   int64 `json:"bytes"`
		}
		if err := json.Unmarshal(line, &v); err != nil {
			return header, invalid("bad line: %w", err)
		}
		if v.End {
			if v.Entries != set.entries || v.Bytes != set.bytes {
				return header, invalid("totals do not match the entries")
			}
			if _, err := lines.ReadByte(); !errors.Is(err, io.EOF) {
				return header, invalid("data after the end line")
			}
			return header, nil
		}
		e := Entry{Path: v.P, Size: v.S, SHA256: v.H, Mode: v.M, MTime: v.T, Dir: v.D}
		if e.Dir {
			e.Size, e.SHA256 = 0, ""
		}
		if err := set.add(e); err != nil {
			return header, invalid("%w", err)
		}
		if fn != nil {
			if err := fn(e); err != nil {
				return header, err
			}
		}
	}
}
