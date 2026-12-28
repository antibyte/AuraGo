package systemguard

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"slices"
	"strings"
)

var errIncomplete = errors.New("incomplete file integrity evidence")

type digestReader struct {
	ctx context.Context
	io.Reader
}

func (r digestReader) Read(b []byte) (int, error) {
	if err := r.ctx.Err(); err != nil {
		return 0, err
	}
	return r.Reader.Read(b)
}

func digestFile(ctx context.Context, root *os.Root, name string, remaining *int64) (string, error) {
	info, err := root.Lstat(name)
	if err != nil {
		return "", err
	}
	if !info.Mode().IsRegular() || info.Size() > *remaining {
		return "", errIncomplete
	}
	f, err := root.Open(name)
	if err != nil {
		return "", err
	}
	defer f.Close()
	h := sha256.New()
	n, err := io.Copy(h, digestReader{ctx, io.LimitReader(f, info.Size()+1)})
	if err != nil {
		return "", err
	}
	after, err := f.Stat()
	current, statErr := root.Lstat(name)
	if err != nil || statErr != nil || n != info.Size() || !os.SameFile(info, after) || !os.SameFile(after, current) ||
		!info.ModTime().Equal(current.ModTime()) || info.Size() != current.Size() || info.Mode() != current.Mode() {
		return "", errIncomplete
	}
	*remaining -= n
	return hex.EncodeToString(h.Sum(nil)), nil
}

// BinaryDigest measures the executable on disk. It is not a signature check.
func BinaryDigest(ctx context.Context, filename string) (string, error) {
	root, err := os.OpenRoot(filepath.Dir(filename))
	if err != nil {
		return "", err
	}
	defer root.Close()
	limit := int64(1 << 30)
	return digestFile(ctx, root, filepath.Base(filename), &limit)
}

func executable(name string, mode os.FileMode) bool {
	if mode&0111 != 0 || strings.EqualFold(name, "SKILL.md") {
		return true
	}
	switch strings.ToLower(filepath.Ext(name)) {
	case ".py", ".pyw", ".sh", ".bash", ".ps1", ".bat", ".cmd", ".js", ".mjs", ".cjs", ".ts", ".exe", ".com", ".dll", ".so", ".dylib", ".wasm":
		return true
	}
	return false
}

// ExtensionDigest includes relative names and executable modes, but returns only a group digest.
func ExtensionDigest(ctx context.Context, dir string) (digest string, err error) {
	meta, err := os.Lstat(dir)
	if err != nil {
		return "", err
	}
	if !meta.IsDir() {
		return "", errIncomplete
	}
	// Only a missing group root confirms removal. A disappearing child is a partial read.
	defer func() {
		if errors.Is(err, os.ErrNotExist) {
			err = errIncomplete
		}
	}()
	root, err := os.OpenRoot(dir)
	if err != nil {
		return "", err
	}
	defer root.Close()
	pending := []string{"."}
	var keys []string
	remaining := int64(512 << 20)
	entries := 10000
	for len(pending) > 0 {
		if err := ctx.Err(); err != nil {
			return "", err
		}
		base := pending[len(pending)-1]
		pending = pending[:len(pending)-1]
		folder, err := root.Open(base)
		if err != nil {
			return "", err
		}
		files, err := folder.ReadDir(entries + 1)
		folder.Close()
		if err != nil && !errors.Is(err, io.EOF) {
			return "", err
		}
		entries -= len(files)
		if entries < 0 {
			return "", errIncomplete
		}
		for _, entry := range files {
			if err := ctx.Err(); err != nil {
				return "", err
			}
			name := filepath.Join(base, entry.Name())
			info, err := root.Lstat(name)
			if err != nil {
				return "", err
			}
			if info.IsDir() {
				switch entry.Name() {
				case ".git", "__pycache__", ".venv":
					continue
				}
				pending = append(pending, name)
				continue
			}
			if !info.Mode().IsRegular() {
				return "", errIncomplete
			}
			if !executable(entry.Name(), info.Mode()) {
				continue
			}
			digest, err := digestFile(ctx, root, name, &remaining)
			if err != nil {
				return "", err
			}
			keys = append(keys, fmt.Sprintf("%s\x00%o\x00%s", filepath.ToSlash(name), info.Mode().Perm()&0111, digest))
		}
	}
	slices.Sort(keys)
	hash := sha256.Sum256([]byte(strings.Join(keys, "\x00")))
	return hex.EncodeToString(hash[:]), nil
}
