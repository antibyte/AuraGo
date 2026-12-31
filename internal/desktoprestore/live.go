package desktoprestore

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"runtime"
	"strings"

	"aurago/internal/desktopbackup"
	"aurago/internal/fileutil"
)

// liveTree looks at the live folders without following links out of them.
type liveTree struct {
	mounts mountTable
	names  map[string]map[string]string // folder -> folded name -> name on disk
}

func newLiveTree() *liveTree {
	return &liveTree{mounts: loadMounts(), names: map[string]map[string]string{}}
}

func sameDir(a, b string) bool {
	ai, errA := os.Stat(a)
	bi, errB := os.Stat(b)
	return errA == nil && errB == nil && os.SameFile(ai, bi)
}

// diskName returns how name is spelled in dir, so that a case-insensitive file
// system keeps the user's spelling across swap and rollback. listed is false
// when the listing of dir, read once, does not hold name under any spelling.
func (t *liveTree) diskName(dir, name string) (spelled string, listed bool) {
	if runtime.GOOS != "windows" && runtime.GOOS != "darwin" {
		return name, true
	}
	names, ok := t.names[dir]
	if !ok {
		entries, err := os.ReadDir(dir)
		if err != nil {
			return name, true
		}
		names = make(map[string]string, len(entries))
		for _, e := range entries {
			names[desktopbackup.FoldKey(e.Name(), runtime.GOOS)] = e.Name()
		}
		t.names[dir] = names
	}
	if real, ok := names[desktopbackup.FoldKey(name, runtime.GOOS)]; ok {
		return real, true
	}
	return name, false
}

// obstacle reports why abs, an existing component below root, must not be
// entered or replaced: it is a link or junction, or another file system.
func (t *liveTree) obstacle(root, abs string, info fs.FileInfo) (string, error) {
	switch {
	case info.Mode()&fs.ModeSymlink != 0:
		return desktopbackup.ReasonLink, nil
	case info.Mode()&fs.ModeIrregular != 0:
		// Windows: cloud folders stay below the root, junctions do not.
		rel, err := filepath.Rel(root, abs)
		if err != nil {
			return "", err
		}
		realRoot, errRoot := fileutil.FinalPath(root)
		real, errReal := fileutil.FinalPath(abs)
		if !info.IsDir() || errRoot != nil || errReal != nil || foldKey(real) != foldKey(filepath.Join(realRoot, rel)) {
			return desktopbackup.ReasonLink, nil
		}
	}
	if t.mounts.isMount(root, abs, info) {
		return desktopbackup.ReasonMount, nil
	}
	return "", nil
}

// inspect walks rel below root. It returns rel spelled as on disk, the info of
// the destination (nil when it does not exist) and the reason to leave it alone.
func (t *liveTree) inspect(root, rel string) (actual string, info fs.FileInfo, reason string, err error) {
	parts := strings.Split(rel, "/")
	dir := root
	for i, part := range parts {
		var listed bool
		parts[i], listed = t.diskName(dir, part)
		parent := dir
		dir = filepath.Join(dir, parts[i])
		info, err = os.Lstat(dir)
		if errors.Is(err, fs.ErrNotExist) {
			return strings.Join(parts, "/"), nil, "", nil
		}
		if err != nil {
			return rel, nil, desktopbackup.ReasonUnreadable, nil
		}
		// Windows also opens a file by its short name ("CONFIG~1.YAM"): what
		// exists but is not listed under this name is another entry.
		if !listed && runtime.GOOS == "windows" {
			delete(t.names, parent) // the entry may be newer than the listing
			if _, again := t.diskName(parent, parts[i]); !again {
				return rel, nil, ReasonCollision, nil
			}
		}
		if reason, err = t.obstacle(root, dir, info); err != nil || reason != "" {
			return rel, nil, reason, err
		}
		if i < len(parts)-1 && !info.IsDir() {
			return rel, nil, ReasonTypeConflict, nil
		}
	}
	return strings.Join(parts, "/"), info, "", nil
}

// sameContent reports whether the regular file abs has the indexed size and hash.
func sameContent(abs string, info fs.FileInfo, e desktopbackup.Entry) bool {
	if !info.Mode().IsRegular() || info.Size() != e.Size {
		return false
	}
	f, err := os.Open(abs)
	if err != nil {
		return false
	}
	defer f.Close()
	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return false
	}
	return hex.EncodeToString(h.Sum(nil)) == e.SHA256
}

// omittedDir names folders a backup leaves out on purpose; on their own they do
// not make a project differ from the backup.
func omittedDir(name string) bool {
	switch name {
	case "node_modules", ".venv", "venv", "__pycache__", ".cache":
		return true
	}
	return false
}

type projectDiff struct {
	added, replaced, unchanged int
	movedAside                 int // live files that the indexed entries do not have
	equal                      bool
	reason                     string // the folder must not be moved
}

// diffProject compares the live folder dir with the indexed entries, keyed by
// their path inside the project.
func (t *liveTree) diffProject(root, dir string, entries map[string]desktopbackup.Entry) (projectDiff, error) {
	d := projectDiff{equal: true}
	want := make(map[string]desktopbackup.Entry, len(entries))
	for rel, e := range entries {
		want[desktopbackup.FoldKey(rel, runtime.GOOS)] = e
	}
	err := filepath.WalkDir(dir, func(abs string, entry fs.DirEntry, err error) error {
		if err != nil {
			d.reason = desktopbackup.ReasonUnreadable
			return fs.SkipAll
		}
		info, err := os.Lstat(abs)
		if err != nil {
			d.reason = desktopbackup.ReasonUnreadable
			return fs.SkipAll
		}
		if abs != dir && t.mounts.isMount(root, abs, info) {
			d.reason = desktopbackup.ReasonMount
			return fs.SkipAll
		}
		if abs == dir {
			return nil
		}
		rel, err := filepath.Rel(dir, abs)
		if err != nil {
			return err
		}
		key := desktopbackup.FoldKey(filepath.ToSlash(rel), runtime.GOOS)
		e, listed := want[key]
		delete(want, key)
		switch {
		case entry.IsDir():
			if !listed && omittedDir(entry.Name()) {
				return fs.SkipDir
			}
			if listed && !e.Dir {
				d.equal = false
				d.replaced++
			}
		case !listed || e.Dir:
			d.equal = false
			if !desktopbackup.IsDataLock(entry.Name()) {
				d.movedAside++
			}
		case sameContent(abs, info, e):
			d.unchanged++
		default:
			d.equal = false
			d.replaced++
		}
		return nil
	})
	for rel, e := range want {
		// Parent folders of listed files need not be listed themselves.
		if rel != "" {
			d.equal = false
			if !e.Dir {
				d.added++
			}
		}
	}
	return d, err
}

// parentDirs returns the folders above rel, outermost first.
func parentDirs(rel string) []string {
	var dirs []string
	for dir := path.Dir(rel); dir != "."; dir = path.Dir(dir) {
		dirs = append([]string{dir}, dirs...)
	}
	return dirs
}
