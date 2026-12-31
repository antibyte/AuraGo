package desktopbackup

import (
	"context"
	"errors"
	"io/fs"
	"os"
	"path"
	"path/filepath"
)

func isNotExist(err error) bool { return errors.Is(err, fs.ErrNotExist) }

// folder is a project or artefact folder, which is archived whole or not at all.
type folder struct {
	items   []*candidate // rel is relative to the folder, "" for the folder itself
	files   int
	bytes   int64
	report  Report // secrets, links and omissions inside a kept folder
	reason  string // why the folder is left out
	missing bool
	empty   bool // a project that may be missing
	busy    bool // its lock was not obtained
}

// scanFolder lists sub below root. A folder that is missing, or reached over a
// link or mount, is unavailable.
func (s *Selection) scanFolder(ctx context.Context, root, sub, prefix string) (*tree, folder, error) {
	f := folder{reason: ReasonUnreadable}
	t, err := openTree(root)
	if err != nil {
		f.missing = isNotExist(err)
		return nil, f, ctx.Err()
	}
	var info fs.FileInfo
	for _, part := range []string{path.Dir(sub), sub} {
		info, err = t.root.Lstat(filepath.FromSlash(part))
		if err != nil {
			f.missing = isNotExist(err)
			t.Close()
			return nil, f, ctx.Err()
		}
		if isDir, reason := classify(t.abs(part), info, t); reason != "" || !isDir {
			t.Close()
			return nil, f, ctx.Err()
		}
	}
	f.reason = ""
	failed := ""
	inside := &Report{}
	w := &walker{ctx: ctx, tree: t, layout: s.layout, report: inside}
	w.visit = func(rel string, info fs.FileInfo, emptyDir bool) {
		below := ""
		if rel != sub {
			below = rel[len(sub)+1:]
		}
		c := newCandidate(below, info, emptyDir)
		switch {
		case !emptyDir && s.o.ExcludeFile != nil && s.o.ExcludeFile(t.abs(rel)):
			f.report.omit(OmittedInternal)
		case !emptyDir && s.sensitive(rel):
			f.report.Skip(rel, ReasonSecretNoPassword, c.size)
		case !s.storable(path.Join(prefix, below)):
			f.report.Skip(rel, ReasonNameNotSupported, c.size)
		case c.size > s.o.MaxFile:
			failed = ReasonTooLarge
		case len(f.items) >= s.o.MaxEntries:
			failed = ReasonTooManyFiles
		default:
			f.items = append(f.items, c)
			f.bytes += c.size
			if !emptyDir {
				f.files++
			}
		}
	}
	if err := w.walk(sub, info); err != nil {
		t.Close()
		return nil, f, err
	}
	// An unreadable part spoils the whole folder; links and names do not.
	if inside.SkippedCounts[ReasonUnreadable] > 0 {
		failed = ReasonUnreadable
	}
	f.report.merge(*inside)
	f.reason = failed
	return t, f, nil
}

func (s *Selection) scanProject(ctx context.Context, p Project) (folder, error) {
	t, f, err := s.openProject(ctx, p)
	if t != nil {
		t.Close()
	}
	return f, err
}

// openProject scans the folder of p and gives projects their reason.
func (s *Selection) openProject(ctx context.Context, p Project) (*tree, folder, error) {
	root, prefix := s.o.Roots.Workspace, PrefixCYDProjects
	if p.Kind == KindGameProject {
		root, prefix = s.o.Roots.Games, PrefixGameProjects
	}
	if _, err := KindOf(prefix + p.Slug); err != nil {
		return nil, folder{reason: ReasonNameNotSupported}, ctx.Err()
	}
	t, f, err := s.scanFolder(ctx, root, projectRel(p), prefix+p.Slug)
	if t != nil && p.Dir != "" {
		want, err1 := os.Stat(t.abs(projectRel(p)))
		got, err2 := os.Stat(p.Dir)
		if err1 != nil || err2 != nil || !os.SameFile(want, got) {
			f.reason = ReasonUnreadable
		}
	}
	if f.reason == ReasonUnreadable {
		f.reason = ReasonProjectUnavailable
	}
	f.empty = p.Empty
	return t, f, err
}

func (s *Selection) scanBuild(ctx context.Context, build string) (folder, error) {
	t, f, err := s.openBuild(ctx, build)
	if t != nil {
		t.Close()
	}
	return f, err
}

func (s *Selection) openBuild(ctx context.Context, build string) (*tree, folder, error) {
	if _, err := KindOf(PrefixCYDArtifacts + build); err != nil {
		return nil, folder{reason: ReasonNameNotSupported}, ctx.Err()
	}
	return s.scanFolder(ctx, s.o.Roots.CYDData, "artifacts/"+build, PrefixCYDArtifacts+build)
}

// blobRel is the path of a blob below the data folder of its app.
func blobRel(root Roots, b Blob) (string, string) {
	dir, base := "blobs", root.CYDData
	if b.Kind == KindGameBlob {
		dir, base = "game_maker_blobs", root.GameData
	}
	if !sha256Pattern.MatchString(b.SHA256) {
		return base, ""
	}
	return base, dir + "/" + b.SHA256[:2] + "/" + b.SHA256
}

func (s *Selection) statBlob(b Blob) (int64, string) {
	root, rel := blobRel(s.o.Roots, b)
	if rel == "" {
		return 0, ReasonNameNotSupported
	}
	t, err := openTree(root)
	if err != nil {
		return 0, ReasonUnreadable
	}
	defer t.Close()
	info, err := t.root.Lstat(filepath.FromSlash(rel))
	if err != nil || !info.Mode().IsRegular() && !isCloudFile(info) {
		return 0, ReasonUnreadable
	}
	if info.Size() > s.o.MaxFile {
		return info.Size(), ReasonTooLarge
	}
	return info.Size(), ""
}
