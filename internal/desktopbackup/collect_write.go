package desktopbackup

import (
	"archive/zip"
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path"
	"strings"
	"time"
)

// archive is one running Write.
type archive struct {
	s      *Selection
	zw     *zip.Writer
	report Report
	room   room
	index  *IndexWriter
}

func (w *archive) run(ctx context.Context) error {
	for _, p := range w.s.o.Projects {
		if err := w.project(ctx, p); err != nil {
			return err
		}
	}
	if err := w.blobs(ctx); err != nil {
		return err
	}
	if err := w.files(ctx); err != nil {
		return err
	}
	for _, build := range w.s.o.Builds {
		prefix := PrefixCYDArtifacts + build
		err := w.folder(ctx, buildName(build), prefix, nil, func() (*tree, folder, string, error) {
			t, f, err := w.s.openBuild(ctx, build)
			return t, f, "artifacts/" + build, err
		})
		if err != nil {
			return err
		}
	}
	out, err := w.zw.CreateHeader(&zip.FileHeader{Name: IndexPath, Method: zip.Deflate, Modified: time.Now()})
	if err != nil {
		return fmt.Errorf("add desktop index: %w", err)
	}
	_, err = w.index.WriteTo(out)
	return err
}

func (w *archive) project(ctx context.Context, p Project) error {
	prefix := PrefixCYDProjects
	if p.Kind == KindGameProject {
		prefix = PrefixGameProjects
	}
	return w.folder(ctx, projectRel(p), prefix+p.Slug, p.Lock, func() (*tree, folder, string, error) {
		t, f, err := w.s.openProject(ctx, p)
		return t, f, projectRel(p), err
	})
}

// staged is one verified copy of a folder item.
type staged struct {
	c    *candidate
	file string // "" for folders
	sha  string
}

// folder copies one project or artefact folder into the staging folder under
// its lock, releases the lock, writes the copies and removes them. A failed
// copy is tried once more; then the whole folder is left out.
func (w *archive) folder(ctx context.Context, name, prefix string, lock func(context.Context) (func(), error),
	open func() (*tree, folder, string, error)) error {
	dir, err := os.MkdirTemp(w.s.o.StagingDir, "desktop-folder-*")
	if err != nil {
		w.report.Skip(name, ReasonNoSpace, 0)
		return nil
	}
	defer os.RemoveAll(dir)

	var copies []staged
	var found folder
	var reason string
	for attempt := 0; attempt < 2; attempt++ {
		copies, found, reason, err = w.copyFolder(ctx, dir, lock, open)
		if err != nil {
			return err
		}
		if found.busy || reason != ReasonProjectUnavailable && reason != ReasonUnreadable && reason != ReasonChangedWhileReading {
			break
		}
	}
	if found.missing && (found.empty || strings.HasPrefix(prefix, PrefixCYDArtifacts)) {
		return nil // failed and pruned builds and new projects have none
	}
	if !strings.HasPrefix(prefix, PrefixCYDArtifacts) {
		switch reason {
		case ReasonUnreadable, ReasonChangedWhileReading, ReasonLink, ReasonMount:
			reason = ReasonProjectUnavailable
		}
	}
	if reason != "" {
		w.report.Skip(name, reason, found.bytes)
		return nil
	}
	w.report.merge(found.report)
	var total int64
	for _, c := range copies {
		total += c.c.size
	}
	if reason := w.room.fits(total, len(copies)); reason != "" {
		w.report.Skip(name, reason, total)
		return nil
	}
	for _, c := range copies {
		archivePath := path.Join(prefix, c.c.rel)
		if c.c.dir {
			if err := w.addDir(name, archivePath, c.c); err != nil {
				return err
			}
			continue
		}
		file, err := os.Open(c.file)
		if err != nil {
			return fmt.Errorf("open staged copy: %w", err)
		}
		err = w.addFile(ctx, path.Join(name, c.c.rel), archivePath, c.c, c.sha, file)
		file.Close()
		if err != nil {
			return err
		}
		if err := os.Remove(c.file); err != nil {
			return fmt.Errorf("remove staged copy: %w", err)
		}
	}
	return nil
}

// copyFolder is one attempt. The lock is held only while it runs.
func (w *archive) copyFolder(ctx context.Context, dir string, lock func(context.Context) (func(), error),
	open func() (*tree, folder, string, error)) ([]staged, folder, string, error) {
	if lock != nil {
		unlock, err := lock(ctx)
		if err != nil {
			return nil, folder{busy: true}, ReasonProjectUnavailable, ctx.Err()
		}
		defer unlock()
	}
	t, f, sub, err := open()
	if t != nil {
		defer t.Close()
	}
	if err != nil || f.reason != "" {
		return nil, f, f.reason, err
	}
	if reason := w.room.fits(f.bytes, len(f.items)); reason != "" {
		return nil, f, reason, nil
	}
	copies := make([]staged, 0, len(f.items))
	for i, c := range f.items {
		if c.dir {
			copies = append(copies, staged{c: c})
			continue
		}
		file := fmt.Sprintf("%s%c%d", dir, os.PathSeparator, i)
		out, err := os.OpenFile(file, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0o600)
		if err != nil {
			return nil, f, ReasonNoSpace, nil
		}
		got, reason := readStable(ctx, t, path.Join(sub, c.rel), w.s.o.MaxFile, out)
		if err := out.Close(); err != nil && reason == "" {
			reason = ReasonNoSpace
		}
		if reason != "" {
			return nil, f, reason, ctx.Err()
		}
		got.c.rel = c.rel
		copies = append(copies, staged{c: got.c, file: file, sha: got.sha})
	}
	return copies, f, "", nil
}

func (w *archive) blobs(ctx context.Context) error {
	for _, b := range orderedBlobs(w.s.o.Blobs) {
		if err := ctx.Err(); err != nil {
			return err
		}
		size, reason := w.s.statBlob(b)
		if reason == "" {
			reason = w.room.fits(size, 1)
		}
		if reason != "" {
			w.report.Skip(blobName(b), reason, size)
			continue
		}
		root, rel := blobRel(w.s.o.Roots, b)
		prefix := PrefixCYDBlobs
		if b.Kind == KindGameBlob {
			prefix = PrefixGameBlobs
		}
		t, err := openTree(root)
		if err != nil {
			w.report.Skip(blobName(b), ReasonUnreadable, size)
			continue
		}
		err = w.single(ctx, t, blobName(b), rel, prefix+b.SHA256[:2]+"/"+b.SHA256, b.SHA256)
		t.Close()
		if err != nil {
			return err
		}
	}
	return nil
}

func (w *archive) files(ctx context.Context) error {
	t, err := openTree(w.s.o.Roots.Workspace)
	if err != nil {
		for _, c := range w.s.candidates {
			w.report.Skip(c.rel, ReasonUnreadable, c.size)
		}
		return nil
	}
	defer t.Close()
	for _, c := range w.s.candidates {
		if err := ctx.Err(); err != nil {
			return err
		}
		if reason := w.room.fits(c.size, 1); reason != "" {
			w.report.Skip(c.rel, reason, c.size)
			continue
		}
		if c.dir {
			err = w.addDir(c.rel, PrefixFiles+c.rel, c)
		} else {
			err = w.single(ctx, t, c.rel, c.rel, PrefixFiles+c.rel, "")
		}
		if err != nil {
			return err
		}
	}
	return nil
}

// single copies one file aside, checks it and writes it. wantSHA is the name
// of a blob or "".
func (w *archive) single(ctx context.Context, t *tree, name, rel, archivePath, wantSHA string) error {
	buffer := &spool{dir: w.s.o.StagingDir}
	defer buffer.Close()
	var got readResult
	var reason string
	for attempt := 0; attempt < 2; attempt++ {
		buffer.Reset()
		got, reason = readStable(ctx, t, rel, w.s.o.MaxFile, buffer)
		if reason == "" && wantSHA != "" && got.sha != wantSHA {
			reason = ReasonUnreadable
		}
		if reason != ReasonUnreadable && reason != ReasonChangedWhileReading {
			break
		}
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	var src io.Reader
	if reason == "" {
		var err error
		if src, err = buffer.Reader(); err != nil {
			reason = ReasonNoSpace
		}
	}
	if reason != "" {
		w.report.Skip(name, reason, 0)
		return nil
	}
	return w.addFile(ctx, name, archivePath, got.c, got.sha, src)
}

func (w *archive) addDir(name, archivePath string, c *candidate) error {
	if reason := w.room.fits(0, 1); reason != "" {
		w.report.Skip(name, reason, 0)
		return nil
	}
	if w.indexed(name, Entry{Path: archivePath, Dir: true}, 0) {
		w.room.take(0, 1)
	}
	return nil
}

// addFile indexes the verified copy and writes it. The index comes first: what
// it refuses never reaches the archive.
func (w *archive) addFile(ctx context.Context, name, archivePath string, c *candidate, sha string, src io.Reader) error {
	if reason := w.room.fits(c.size, 1); reason != "" {
		w.report.Skip(name, reason, c.size)
		return nil
	}
	e := Entry{Path: archivePath, Size: c.size, SHA256: sha, Mode: c.mode, MTime: c.mtime}
	if !w.indexed(name, e, c.size) {
		return nil
	}
	w.room.take(c.size, 1)
	header := &zip.FileHeader{Name: archivePath, Method: compression(archivePath), Modified: time.Unix(c.mtime, 0)}
	header.SetMode(fs.FileMode(c.mode).Perm())
	out, err := w.zw.CreateHeader(header)
	if err != nil {
		return fmt.Errorf("add %q: %w", archivePath, err)
	}
	if _, err := io.Copy(out, contextReader{ctx, src}); err != nil {
		return fmt.Errorf("write %q: %w", archivePath, err)
	}
	w.report.Files++
	w.report.Bytes += c.size
	return nil
}

func (w *archive) indexed(name string, e Entry, size int64) bool {
	err := w.index.Add(e)
	switch {
	case errors.Is(err, ErrIndexFull):
		w.report.Skip(name, ReasonTooManyFiles, size)
	case err != nil:
		w.report.Skip(name, ReasonNameNotSupported, size)
	}
	return err == nil
}

// compression stores what is compressed already.
func compression(name string) uint16 {
	switch strings.ToLower(path.Ext(name)) {
	case ".jpg", ".jpeg", ".png", ".webp", ".mp4", ".mp3", ".ogg", ".zip", ".gz", ".glb", ".woff2", ".pdf":
		return zip.Store
	}
	return zip.Deflate
}
