package diskmanagement

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"os"
	"path"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"aurago/internal/fileutil"
)

const stagingPrefix = ".aurago-volume-"

type Entry struct {
	Path, Name, Version string
	Size                int64
	Dir                 bool
	Modified            time.Time
}

// Files operates under a pinned, independently verified root in AuraGo's mount
// namespace. The privileged helper never opens file contents.
type Files struct {
	root          *os.Root
	device, mount string
	guard         func(context.Context, bool) error
}

var fileCommitMu sync.Mutex

func OpenFiles(access FileAccess, guard func(context.Context, bool) error) (*Files, error) {
	root, err := os.OpenRoot(access.Path)
	if err != nil {
		return nil, err
	}
	dir, err := root.Open(".")
	if err != nil {
		root.Close()
		return nil, err
	}
	defer dir.Close()
	device, mount, err := fileMountProof(dir)
	if err != nil || device != access.Proof || mount == "" {
		root.Close()
		return nil, Unavailable
	}
	return &Files{root: root, device: device, mount: mount, guard: guard}, nil
}

func (v *Files) Close() error { return v.root.Close() }

func ValidatePath(raw string) error {
	if raw == "" {
		return nil
	}
	if len(raw) > 4096 || strings.Count(raw, "/") >= 64 {
		return Invalid
	}
	for name := range strings.SplitSeq(raw, "/") {
		if !safeName(name) {
			return Invalid
		}
	}
	return nil
}

func safeName(name string) bool {
	if name == "" || name == "." || name == ".." || strings.HasPrefix(strings.ToLower(name), stagingPrefix) ||
		strings.ContainsAny(name, "\\:\x00\r\n<>\"|?*") || strings.TrimRight(name, " .") != name {
		return false
	}
	return filepath.IsLocal(name) && !strings.Contains(name, "/")
}

func ordinary(info os.FileInfo) bool {
	return (info.IsDir() || info.Mode().IsRegular()) && !isReparsePoint(info)
}

func (v *Files) verify(f *os.File, before os.FileInfo) (os.FileInfo, error) {
	info, err := f.Stat()
	if err != nil {
		return nil, err
	}
	device, mount, err := fileMountProof(f)
	if err != nil || device != v.device || mount != v.mount || !os.SameFile(info, before) {
		return nil, Protected
	}
	return info, nil
}

func (v *Files) directory(rel string) (*os.Root, error) {
	if err := ValidatePath(rel); err != nil {
		return nil, err
	}
	dir, err := v.root.OpenRoot(".")
	if err != nil || rel == "" {
		return dir, err
	}
	for name := range strings.SplitSeq(rel, "/") {
		next, err := v.childDirectory(dir, name)
		dir.Close()
		if err != nil {
			return nil, err
		}
		dir = next
	}
	return dir, nil
}

func (v *Files) childDirectory(parent *os.Root, name string) (*os.Root, error) {
	info, err := parent.Lstat(name)
	if err != nil {
		return nil, err
	}
	if !ordinary(info) || !info.IsDir() {
		return nil, Protected
	}
	child, err := parent.OpenRoot(name)
	if err != nil {
		return nil, err
	}
	f, err := child.Open(".")
	if err == nil {
		_, err = v.verify(f, info)
		f.Close()
	}
	if err != nil {
		child.Close()
		return nil, err
	}
	return child, nil
}

func (v *Files) parent(rel string) (*os.Root, string, error) {
	if rel == "" || ValidatePath(rel) != nil {
		return nil, "", Invalid
	}
	dir, name := path.Split(rel)
	parent, err := v.directory(strings.TrimSuffix(dir, "/"))
	return parent, name, err
}

func metadata(rel string, info os.FileInfo) Entry {
	e := Entry{Path: rel, Name: path.Base(rel), Dir: info.IsDir(), Modified: info.ModTime().UTC()}
	if !e.Dir {
		e.Size = info.Size()
	}
	return e
}

func (v *Files) List(rel string) ([]Entry, error) {
	return v.list(rel, false)
}

func (v *Files) ListTransfer(rel string) ([]Entry, error) {
	return v.list(rel, true)
}

func (v *Files) list(rel string, strict bool) ([]Entry, error) {
	dir, err := v.directory(rel)
	if err != nil {
		return nil, err
	}
	defer dir.Close()
	f, err := dir.Open(".")
	if err != nil {
		return nil, err
	}
	defer f.Close()
	files, err := f.ReadDir(10001)
	if err != nil && err != io.EOF {
		return nil, err
	}
	if len(files) > 10000 {
		return nil, Invalid
	}
	result := make([]Entry, 0, len(files))
	for _, file := range files {
		if !safeName(file.Name()) {
			if strict {
				return nil, Protected
			}
			continue
		}
		info, err := dir.Lstat(file.Name())
		if err != nil || !ordinary(info) {
			if strict {
				return nil, Protected
			}
			continue
		}
		if info.IsDir() {
			child, err := v.childDirectory(dir, file.Name())
			if err != nil {
				if strict {
					return nil, err
				}
				continue
			}
			child.Close()
		} else {
			probe, _, err := v.openRegular(dir, file.Name(), info)
			if err != nil {
				if strict {
					return nil, err
				}
				continue
			}
			probe.Close()
		}
		result = append(result, metadata(path.Join(rel, file.Name()), info))
	}
	return result, nil
}

func (v *Files) Open(ctx context.Context, rel, version string, max int64) (*os.File, error) {
	dir, name, err := v.parent(rel)
	if err != nil {
		return nil, err
	}
	defer dir.Close()
	info, err := dir.Lstat(name)
	if err != nil {
		return nil, err
	}
	f, info, err := v.openRegular(dir, name, info)
	if err != nil {
		return nil, err
	}
	if version != "" {
		current, err := fileVersion(ctx, f, info, max)
		if err != nil || current != version {
			f.Close()
			return nil, Conflict
		}
		if _, err = f.Seek(0, io.SeekStart); err != nil {
			f.Close()
			return nil, err
		}
	}
	return f, nil
}

func (v *Files) openRegular(dir *os.Root, name string, info os.FileInfo) (*os.File, os.FileInfo, error) {
	if !ordinary(info) || !info.Mode().IsRegular() {
		return nil, nil, Protected
	}
	f, err := dir.OpenFile(name, safeReadFlags(), 0)
	if err != nil {
		return nil, nil, err
	}
	actual, err := v.verify(f, info)
	if err != nil || !actual.Mode().IsRegular() {
		f.Close()
		return nil, nil, Protected
	}
	return f, actual, nil
}

func (v *Files) Stat(ctx context.Context, rel string, max int64) (Entry, error) {
	if rel == "" {
		info, err := v.root.Stat(".")
		if err != nil {
			return Entry{}, err
		}
		return metadata(rel, info), nil
	}
	dir, name, err := v.parent(rel)
	if err != nil {
		return Entry{}, err
	}
	defer dir.Close()
	return v.statEntry(ctx, dir, name, rel, max)
}

func (v *Files) statEntry(ctx context.Context, dir *os.Root, name, rel string, max int64) (Entry, error) {
	info, err := dir.Lstat(name)
	if err != nil {
		return Entry{}, err
	}
	e := metadata(rel, info)
	if info.IsDir() {
		child, err := v.childDirectory(dir, name)
		if err == nil {
			child.Close()
		}
		return e, err
	}
	f, actual, err := v.openRegular(dir, name, info)
	if err != nil {
		return Entry{}, err
	}
	defer f.Close()
	e = metadata(rel, actual)
	e.Version, err = fileVersion(ctx, f, actual, max)
	return e, err
}

type contextReader struct {
	ctx context.Context
	io.Reader
}

func (r contextReader) Read(p []byte) (int, error) {
	if err := r.ctx.Err(); err != nil {
		return 0, err
	}
	return r.Reader.Read(p)
}

func fileVersion(ctx context.Context, f *os.File, info os.FileInfo, max int64) (string, error) {
	if info.Size() > max {
		return "", Invalid
	}
	hash := sha256.New()
	n, err := io.Copy(hash, io.LimitReader(contextReader{ctx, f}, max+1))
	if err != nil {
		return "", err
	}
	after, err := f.Stat()
	if err != nil || n != info.Size() || after.Size() != n || after.ModTime() != info.ModTime() {
		return "", Conflict
	}
	return fmt.Sprintf("\"%x\"", hash.Sum(nil)), nil
}

func (v *Files) Mkdir(ctx context.Context, rel string) error {
	dir, name, err := v.parent(rel)
	if err != nil {
		return err
	}
	defer dir.Close()
	return v.commit(ctx, func() error { return dir.Mkdir(name, 0755) })
}

func (v *Files) Put(ctx context.Context, rel string, reader io.Reader, version string, max int64) (Entry, error) {
	dir, name, err := v.parent(rel)
	if err != nil {
		return Entry{}, err
	}
	defer dir.Close()
	staged := stagingPrefix + rand.Text()
	out, err := dir.OpenFile(staged, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return Entry{}, err
	}
	defer dir.Remove(staged)
	hash := sha256.New()
	n, err := io.Copy(io.MultiWriter(out, hash), io.LimitReader(contextReader{ctx, reader}, max+1))
	if err == nil && n > max {
		err = Invalid
	}
	if err == nil {
		err = out.Sync()
	}
	err = errors.Join(err, out.Close())
	if err != nil {
		return Entry{}, err
	}
	err = v.commit(ctx, func() error {
		if version == "" {
			return renameNoReplace(dir, staged, dir, name)
		}
		current, err := v.statEntry(ctx, dir, name, rel, max)
		if err != nil || current.Dir || current.Version != version {
			return Conflict
		}
		return dir.Rename(staged, name)
	})
	if err != nil {
		return Entry{}, err
	}
	info, err := dir.Lstat(name)
	if err != nil {
		return Entry{}, err
	}
	e := metadata(rel, info)
	e.Version = fmt.Sprintf("\"%x\"", hash.Sum(nil))
	return e, nil
}

func (v *Files) Rename(ctx context.Context, from, to, version string, max int64) error {
	if from == to || strings.HasPrefix(to, from+"/") {
		return Invalid
	}
	source, oldName, err := v.parent(from)
	if err != nil {
		return err
	}
	defer source.Close()
	target, newName, err := v.parent(to)
	if err != nil {
		return err
	}
	defer target.Close()
	return v.commit(ctx, func() error {
		entry, err := v.statEntry(ctx, source, oldName, from, max)
		if err != nil {
			return err
		}
		if !entry.Dir && (version == "" || entry.Version != version) {
			return Conflict
		}
		return renameNoReplace(source, oldName, target, newName)
	})
}

func (v *Files) Remove(ctx context.Context, rel, version string, emptyDirectory bool, max int64) error {
	dir, name, err := v.parent(rel)
	if err != nil {
		return err
	}
	defer dir.Close()
	return v.commit(ctx, func() error {
		entry, err := v.statEntry(ctx, dir, name, rel, max)
		if err != nil {
			return err
		}
		if entry.Dir != emptyDirectory || (!entry.Dir && (version == "" || entry.Version != version)) {
			return Conflict
		}
		return dir.Remove(name)
	})
}

func (v *Files) commit(ctx context.Context, change func() error) error {
	fileCommitMu.Lock()
	defer fileCommitMu.Unlock()
	if err := v.guard(ctx, true); err != nil {
		return err
	}
	return fileutil.PublishContext(ctx, change)
}
