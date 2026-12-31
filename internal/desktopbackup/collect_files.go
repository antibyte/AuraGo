package desktopbackup

import (
	"container/heap"
	"context"
	"io/fs"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
)

// candidate is one ordinary file or empty folder of the workspace, or one item
// of a project or artefact folder.
type candidate struct {
	rel   string
	size  int64
	mtime int64
	mode  uint32
	dir   bool
}

func newCandidate(rel string, info fs.FileInfo, dir bool) *candidate {
	c := &candidate{rel: rel, mtime: info.ModTime().Unix(), mode: uint32(info.Mode().Perm()), dir: dir}
	if !dir {
		c.size = info.Size()
	}
	return c
}

// largestFirst is a heap with the largest candidate on top, so a bounded
// collection keeps the smallest ones.
type largestFirst []*candidate

func (h largestFirst) Len() int           { return len(h) }
func (h largestFirst) Less(i, j int) bool { return compareCandidates(h[i], h[j]) > 0 }
func (h largestFirst) Swap(i, j int)      { h[i], h[j] = h[j], h[i] }
func (h *largestFirst) Push(x any)        { *h = append(*h, x.(*candidate)) }
func (h *largestFirst) Pop() any {
	old := *h
	c := old[len(old)-1]
	*h = old[:len(old)-1]
	return c
}

func compareCandidates(a, b *candidate) int {
	switch {
	case a.size != b.size && a.size < b.size:
		return -1
	case a.size != b.size:
		return 1
	}
	return strings.Compare(a.rel, b.rel)
}

// walkWorkspace collects the ordinary files. It keeps at most MaxEntries of
// them and counts the others.
func (s *Selection) walkWorkspace(ctx context.Context) error {
	t, err := openTree(s.o.Roots.Workspace)
	if err != nil {
		if s.o.Roots.Workspace != "" && !isNotExist(err) {
			s.walk.Skip(".", ReasonUnreadable, 0)
		}
		return ctx.Err()
	}
	defer t.Close()
	for _, dir := range slices.Concat(mapKeys(s.layout.projects), mapKeys(s.layout.internal)) {
		// A workspace inside such a folder has no ordinary files of its own.
		if within(t.real, filepath.FromSlash(dir)) {
			s.walk.Skip(".", ReasonCollision, 0)
			return ctx.Err()
		}
	}
	kept := &largestFirst{}
	keep := func(c *candidate) {
		if !c.dir {
			s.count(1, c.size)
		}
		heap.Push(kept, c)
		if kept.Len() > s.o.MaxEntries {
			out := heap.Pop(kept).(*candidate)
			s.walk.Skip(out.rel, ReasonTooManyFiles, out.size)
		}
	}
	w := &walker{ctx: ctx, tree: t, layout: s.layout, workspace: true, report: &s.walk}
	w.visit = func(rel string, info fs.FileInfo, emptyDir bool) {
		if c := s.ordinary(t, rel, info, emptyDir); c != nil {
			keep(c)
		}
	}
	err = w.walk(".", nil)
	s.candidates = *kept
	slices.SortFunc(s.candidates, compareCandidates)
	return err
}

// ordinary filters one workspace entry.
func (s *Selection) ordinary(t *tree, rel string, info fs.FileInfo, emptyDir bool) *candidate {
	if !emptyDir {
		if s.o.ExcludeFile != nil && s.o.ExcludeFile(t.abs(rel)) {
			s.walk.omit(OmittedInternal)
			return nil
		}
		if s.o.Bundled != nil {
			// An error means: not known to be unchanged, so take it.
			if unchanged, err := s.o.Bundled(rel); err == nil && unchanged {
				s.walk.omit(OmittedBundled)
				return nil
			}
		}
		if s.sensitive(rel) {
			s.walk.Skip(rel, ReasonSecretNoPassword, info.Size())
			return nil
		}
	}
	if !s.storable(PrefixFiles + rel) {
		s.walk.Skip(rel, ReasonNameNotSupported, 0)
		return nil
	}
	if !emptyDir && info.Size() > s.o.MaxFile {
		s.walk.Skip(rel, ReasonTooLarge, info.Size())
		return nil
	}
	return newCandidate(rel, info, emptyDir)
}

// sensitive asks Options.Sensitive without the ".git" parts, because that
// rule matches everything below ".git".
func (s *Selection) sensitive(rel string) bool {
	if s.o.Sensitive == nil {
		return false
	}
	parts := slices.DeleteFunc(strings.Split(rel, "/"), func(p string) bool { return strings.EqualFold(p, ".git") })
	return len(parts) > 0 && s.o.Sensitive(strings.Join(parts, "/"))
}

// storable reports whether the running system can restore archivePath.
func (s *Selection) storable(archivePath string) bool {
	_, rel, err := Destination(s.o.Roots, archivePath)
	return err == nil && CheckPath(rel, runtime.GOOS) == nil
}

func mapKeys(m map[string]bool) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	return keys
}
