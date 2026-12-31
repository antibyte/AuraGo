package desktopbackup

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"io"
	"os"
	"path/filepath"
)

// spoolMemory is the largest copy held in memory.
const spoolMemory = 4 << 20

// testAfterOpen lets a test change a file while it is read.
var testAfterOpen func(rel string)

type contextReader struct {
	ctx context.Context
	r   io.Reader
}

func (c contextReader) Read(p []byte) (int, error) {
	if err := c.ctx.Err(); err != nil {
		return 0, err
	}
	return c.r.Read(p)
}

// stickyWriter remembers a write error, to tell it from a read error.
type stickyWriter struct {
	w   io.Writer
	err error
}

func (s *stickyWriter) Write(p []byte) (int, error) {
	n, err := s.w.Write(p)
	if err != nil {
		s.err = err
	}
	return n, err
}

type readResult struct {
	c   *candidate
	sha string
}

// readStable copies the regular file rel to out. It returns a reason when the
// file is not what it was, cannot be read to its end or changes meanwhile.
func readStable(ctx context.Context, t *tree, rel string, maxSize int64, out io.Writer) (readResult, string) {
	var none readResult
	name := filepath.FromSlash(rel)
	before, err := t.root.Lstat(name)
	if err != nil {
		return none, ReasonUnreadable
	}
	if isDir, reason := classify(t.abs(rel), before, t); reason != "" {
		return none, reason
	} else if isDir || !before.Mode().IsRegular() && !isCloudFile(before) {
		return none, ReasonUnreadable
	}
	file, err := t.root.OpenFile(name, os.O_RDONLY|openFlags, 0)
	if err != nil {
		return none, ReasonUnreadable
	}
	defer file.Close()
	opened, err := file.Stat()
	if err != nil || opened.IsDir() || !os.SameFile(before, opened) {
		return none, ReasonChangedWhileReading
	}
	if opened.Size() > maxSize {
		return none, ReasonTooLarge
	}
	if testAfterOpen != nil {
		testAfterOpen(rel)
	}
	hash := sha256.New()
	sink := &stickyWriter{w: out}
	n, err := io.Copy(io.MultiWriter(sink, hash), contextReader{ctx, io.LimitReader(file, opened.Size()+1)})
	switch {
	case sink.err != nil:
		return none, ReasonNoSpace
	case err != nil:
		return none, ReasonUnreadable
	}
	after, err := file.Stat()
	if err != nil || n != opened.Size() || after.Size() != opened.Size() || !after.ModTime().Equal(opened.ModTime()) {
		return none, ReasonChangedWhileReading
	}
	return readResult{c: newCandidate(rel, opened, false), sha: hex.EncodeToString(hash.Sum(nil))}, ""
}

// spool holds one copy, in memory or else in a file of dir.
type spool struct {
	dir  string
	mem  bytes.Buffer
	file *os.File
}

func (s *spool) Write(p []byte) (int, error) {
	if s.file == nil {
		if s.mem.Len()+len(p) <= spoolMemory {
			return s.mem.Write(p)
		}
		file, err := os.CreateTemp(s.dir, "desktop-file-*")
		if err != nil {
			return 0, err
		}
		s.file = file
		if _, err := file.Write(s.mem.Bytes()); err != nil {
			return 0, err
		}
		s.mem.Reset()
	}
	return s.file.Write(p)
}

// Reset empties the spool for the next attempt.
func (s *spool) Reset() {
	s.Close()
	s.mem.Reset()
}

func (s *spool) Reader() (io.Reader, error) {
	if s.file == nil {
		return bytes.NewReader(s.mem.Bytes()), nil
	}
	if _, err := s.file.Seek(0, io.SeekStart); err != nil {
		return nil, err
	}
	return s.file, nil
}

func (s *spool) Close() {
	if s.file != nil {
		s.file.Close()
		os.Remove(s.file.Name())
		s.file = nil
	}
}
