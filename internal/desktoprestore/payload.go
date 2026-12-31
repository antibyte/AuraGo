package desktoprestore

import (
	"archive/zip"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"

	"aurago/internal/desktopbackup"
	"aurago/internal/fileutil"
)

// PayloadInfo describes a written payload.
type PayloadInfo struct {
	Bytes     int64  // size of the payload file
	SHA256    string // hash of the payload file
	Entries   int    // indexed entries
	Files     int    // indexed files
	FileBytes int64  // uncompressed size of the indexed files
	Ignored   int    // archive entries that the index does not list
}

// Payload is an opened payload with its complete index.
type Payload struct {
	zr      *zip.ReadCloser
	os      string
	entries []desktopbackup.Entry
	files   map[string]*zip.File
}

// Close releases the payload file.
func (p *Payload) Close() error { return p.zr.Close() }

func invalidPayload(format string, args ...any) error {
	return fmt.Errorf("%w: "+format, append([]any{desktopbackup.ErrIndexInvalid}, args...)...)
}

// readPayloadIndex reads the index among the desktop entries and returns the
// content entry of every indexed file and the number of unlisted entries.
func readPayloadIndex(files []*zip.File) (desktopbackup.Header, []desktopbackup.Entry, map[string]*zip.File, *zip.File, int, error) {
	var header desktopbackup.Header
	byName := make(map[string]*zip.File, len(files))
	twice := map[string]bool{}
	for _, f := range files {
		if byName[f.Name] != nil {
			twice[f.Name] = true
		}
		byName[f.Name] = f
	}
	index := byName[desktopbackup.IndexPath]
	if index == nil || twice[desktopbackup.IndexPath] {
		return header, nil, nil, nil, 0, invalidPayload("the index is missing or listed twice")
	}
	rc, err := index.Open()
	if err != nil {
		return header, nil, nil, nil, 0, invalidPayload("open index: %w", err)
	}
	defer rc.Close()
	var entries []desktopbackup.Entry
	header, err = desktopbackup.ReadIndex(rc, func(e desktopbackup.Entry) error {
		entries = append(entries, e)
		return nil
	})
	if err != nil {
		return header, nil, nil, nil, 0, err
	}
	content := make(map[string]*zip.File, len(entries))
	for _, e := range entries {
		if e.Dir {
			continue
		}
		f := byName[e.Path]
		if f == nil || twice[e.Path] || strings.HasSuffix(f.Name, "/") || f.UncompressedSize64 != uint64(e.Size) {
			return header, nil, nil, nil, 0, invalidPayload("entry %q is missing or has the wrong size", e.Path)
		}
		content[e.Path] = f
	}
	return header, entries, content, index, len(files) - len(content) - 1, nil
}

// copyVerified copies exactly the indexed content of e from f into w.
func copyVerified(w io.Writer, f *zip.File, e desktopbackup.Entry) error {
	rc, err := f.Open()
	if err != nil {
		return invalidPayload("open %q: %w", e.Path, err)
	}
	defer rc.Close()
	h := sha256.New()
	out := &writeErr{w: w}
	n, err := io.Copy(io.MultiWriter(out, h), io.LimitReader(rc, e.Size+1))
	switch {
	case out.err != nil:
		return fmt.Errorf("write %q: %w", e.Path, out.err)
	case err != nil:
		return invalidPayload("read %q: %w", e.Path, err)
	case n != e.Size || hex.EncodeToString(h.Sum(nil)) != e.SHA256:
		return invalidPayload("content of %q does not match the index", e.Path)
	}
	return nil
}

// writeErr keeps the write error apart from a damaged source.
type writeErr struct {
	w   io.Writer
	err error
}

func (w *writeErr) Write(p []byte) (int, error) {
	n, err := w.w.Write(p)
	if err != nil {
		w.err = err
	}
	return n, err
}

// WritePayload verifies the archive's desktop entries against their index and
// copies them raw into dest. Unlisted entries are left out and counted. Errors
// about the archive wrap desktopbackup.ErrIndexInvalid or ErrFormatUnsupported.
func WritePayload(ctx context.Context, dest string, files []*zip.File) (PayloadInfo, error) {
	var info PayloadInfo
	_, entries, content, index, ignored, err := readPayloadIndex(files)
	if err != nil {
		return info, err
	}
	info.Entries, info.Ignored = len(entries), ignored
	for _, e := range entries {
		if e.Dir {
			continue
		}
		if err := ctx.Err(); err != nil {
			return info, err
		}
		if err := copyVerified(io.Discard, content[e.Path], e); err != nil {
			return info, err
		}
		info.Files++
		info.FileBytes += e.Size
	}

	tmp, err := os.CreateTemp(filepath.Dir(dest), ".desktop-payload-*")
	if err != nil {
		return info, fmt.Errorf("create desktop payload: %w", err)
	}
	defer os.Remove(tmp.Name())
	defer tmp.Close()
	sum := sha256.New()
	zw := zip.NewWriter(io.MultiWriter(tmp, sum))
	if err := zw.Copy(index); err != nil {
		return info, fmt.Errorf("copy desktop index: %w", err)
	}
	for _, e := range entries {
		if e.Dir {
			continue
		}
		if err := ctx.Err(); err != nil {
			return info, err
		}
		if err := zw.Copy(content[e.Path]); err != nil {
			return info, fmt.Errorf("copy %q into the desktop payload: %w", e.Path, err)
		}
	}
	if err := zw.Close(); err != nil {
		return info, fmt.Errorf("finish desktop payload: %w", err)
	}
	if err := tmp.Sync(); err != nil {
		return info, fmt.Errorf("sync desktop payload: %w", err)
	}
	stat, err := tmp.Stat()
	if err != nil {
		return info, fmt.Errorf("inspect desktop payload: %w", err)
	}
	if err := tmp.Close(); err != nil {
		return info, fmt.Errorf("close desktop payload: %w", err)
	}
	info.Bytes, info.SHA256 = stat.Size(), hex.EncodeToString(sum.Sum(nil))
	if err := fileutil.Rename(tmp.Name(), dest); err != nil {
		return info, fmt.Errorf("publish desktop payload: %w", err)
	}
	return info, nil
}

// OpenPayload opens a payload and reads its index.
func OpenPayload(file string) (*Payload, error) {
	zr, err := zip.OpenReader(file)
	if err != nil {
		return nil, invalidPayload("open payload: %w", err)
	}
	header, entries, content, _, _, err := readPayloadIndex(zr.File)
	if err != nil {
		zr.Close()
		return nil, err
	}
	return &Payload{zr: zr, os: header.OS, entries: entries, files: content}, nil
}
