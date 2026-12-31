package desktopbackup

import (
	"context"
	"errors"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"

	"aurago/internal/fileutil"
)

// backupTempName is the server's backup working folder below the data folder.
const backupTempName = ".backup-tmp"

var (
	// Half-written files of desktop publications and file transfers, Code
	// Studio saves, CYD and Game Maker writers and restores.
	temporaryPrefixes = []string{".aurago-write-", ".aurago-copy-", ".aurago-code-write-",
		".cyd-write-", ".gm-write-", ".ago-restore-"}
	// desktop.InstallApp and desktop.DeleteApp move folders aside with these.
	appAsidePattern = regexp.MustCompile(`\.(replace|delete)-\d{14}\.\d{9}$`)
)

// tree is one live folder opened for reading.
type tree struct {
	root *os.Root
	base string // as configured; callbacks see paths below it
	real string // final path, for containment and overlap
	// named is false on volumes that cannot name a final path.
	named bool
	dev   uint64
}

func openTree(dir string) (*tree, error) {
	if dir == "" {
		return nil, fs.ErrNotExist
	}
	root, err := os.OpenRoot(dir)
	if err != nil {
		return nil, err
	}
	info, err := root.Stat(".")
	if err != nil {
		root.Close()
		return nil, err
	}
	t := &tree{root: root, base: dir, real: filepath.Clean(dir), dev: deviceOf(info)}
	if real, err := fileutil.FinalPath(dir); err == nil {
		t.real, t.named = real, true
	}
	return t, nil
}

func (t *tree) Close() { _ = t.root.Close() }

func (t *tree) abs(rel string) string { return filepath.Join(t.base, filepath.FromSlash(rel)) }

func realPath(dir string) string {
	if real, err := fileutil.FinalPath(dir); err == nil {
		return real
	}
	return filepath.Clean(dir)
}

func pathKey(p string) string { return FoldKey(filepath.ToSlash(filepath.Clean(p)), runtime.GOOS) }

func within(p, dir string) bool {
	p, dir = pathKey(p), strings.TrimSuffix(pathKey(dir), "/")
	return p == dir || strings.HasPrefix(p, dir+"/")
}

// layout names the folders that no walk may enter, because their content is
// archived elsewhere or not at all.
type layout struct {
	internal map[string]bool // data folders of AuraGo and the staging folder
	projects map[string]bool
}

func newLayout(o Options) layout {
	l := layout{internal: map[string]bool{}, projects: map[string]bool{}}
	add := func(set map[string]bool, root string, below ...string) {
		if root != "" {
			set[pathKey(filepath.Join(append([]string{realPath(root)}, below...)...))] = true
		}
	}
	add(l.internal, o.Roots.CYDData)
	add(l.internal, o.Roots.GameData, "game_maker_blobs")
	add(l.internal, o.Roots.GameData, "transactions")
	add(l.internal, o.StagingDir)
	for _, p := range o.Projects {
		if p.Kind == KindGameProject {
			add(l.projects, o.Roots.Games, "Games", p.Slug)
		} else {
			add(l.projects, o.Roots.Workspace, "CYD", p.Slug)
		}
	}
	return l
}

// walker visits one tree. Links, mounts and special files are reported and
// never entered or opened.
type walker struct {
	ctx       context.Context
	tree      *tree
	layout    layout
	workspace bool // apply the rules of the workspace root
	report    *Report
	visit     func(rel string, info fs.FileInfo, emptyDir bool)
}

// walk reads the folder rel ("." for the tree itself) in batches.
func (w *walker) walk(rel string, info fs.FileInfo) error {
	if err := w.ctx.Err(); err != nil {
		return err
	}
	dir, err := w.tree.root.Open(filepath.FromSlash(rel))
	if err != nil {
		w.report.Skip(rel, ReasonUnreadable, 0)
		return nil
	}
	defer dir.Close()
	empty := true
	for {
		entries, err := dir.ReadDir(512)
		for _, entry := range entries {
			empty = false
			if err := w.entry(path.Join(rel, entry.Name()), entry); err != nil {
				return err
			}
		}
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			w.report.Skip(rel, ReasonUnreadable, 0)
			return nil
		}
		if err := w.ctx.Err(); err != nil {
			return err
		}
	}
	if empty && info != nil {
		w.visit(rel, info, true)
	}
	return nil
}

func (w *walker) entry(rel string, entry fs.DirEntry) error {
	info, err := entry.Info()
	if err != nil {
		w.report.Skip(rel, ReasonUnreadable, 0)
		return nil
	}
	abs := w.tree.abs(rel)
	isDir, reason := classify(abs, info, w.tree)
	if reason == "" && !isDir && !info.Mode().IsRegular() && !isCloudFile(info) {
		reason = ReasonUnreadable // device, socket or pipe
	}
	real := filepath.Join(w.tree.real, filepath.FromSlash(rel))
	if isDir && w.layout.projects[pathKey(real)] {
		return nil // archived as a project
	}
	if isDir && w.layout.internal[pathKey(real)] {
		w.report.omit(OmittedInternal)
		return nil
	}
	if key := w.omitted(rel, isDir); key != "" {
		w.report.omit(key)
		return nil
	}
	if reason != "" {
		w.report.Skip(rel, reason, 0)
		return nil
	}
	if isDir {
		return w.walk(rel, info)
	}
	w.visit(rel, info, false)
	return nil
}

// omitted returns the Report.Omitted key of an entry left out on purpose.
func (w *walker) omitted(rel string, isDir bool) string {
	name, parent := path.Base(rel), path.Dir(rel)
	is := func(a, b string) bool { return FoldKey(a, runtime.GOOS) == FoldKey(b, runtime.GOOS) }
	for _, prefix := range temporaryPrefixes {
		if strings.HasPrefix(name, prefix) {
			return OmittedTemporary
		}
	}
	if strings.HasSuffix(name, ".repair-tmp") {
		return OmittedTemporary
	}
	if !isDir {
		if IsDataLock(name) {
			return OmittedInternal
		}
		return ""
	}
	switch name {
	case ".cyd-creator-staging", ".game-maker-staging", RestoreDirName:
		return OmittedTemporary
	case backupTempName:
		return OmittedInternal
	case "node_modules", "__pycache__", ".cache":
		return OmittedCaches
	case ".venv", "venv":
		if _, err := w.tree.root.Lstat(filepath.Join(filepath.FromSlash(rel), "pyvenv.cfg")); err == nil {
			return OmittedCaches
		}
	}
	switch {
	case w.workspace && parent == "." && is(name, "Trash"):
		return OmittedTrash
	case is(path.Base(parent), "CYD") && strings.Contains(name, ".cyd-backup-"),
		is(path.Base(parent), "Games") && (strings.Contains(name, ".gm-backup-") || strings.Contains(name, ".gm-delete-")):
		return OmittedTemporary
	case w.workspace && is(parent, "Apps") &&
		(appAsidePattern.MatchString(name) || strings.HasPrefix(name, ".") && strings.Contains(name, ".install-")):
		return OmittedTemporary
	}
	return ""
}
