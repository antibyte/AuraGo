package desktoprestore

import (
	"errors"
	"io/fs"
	"log/slog"
	"os"
	"path/filepath"
	"sort"

	"aurago/internal/desktopbackup"
)

// holdsFiles reports whether dir contains anything but empty folders.
func holdsFiles(dir string) bool {
	found := false
	err := filepath.WalkDir(dir, func(_ string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		// Empty folders carry no data.
		if !entry.IsDir() {
			found = true
			return fs.SkipAll
		}
		return nil
	})
	return found || (err != nil && !errors.Is(err, fs.ErrNotExist))
}

// removeEmpty removes dir and its empty subfolders, innermost first.
func removeEmpty(dir string) {
	var dirs []string
	_ = filepath.WalkDir(dir, func(path string, entry fs.DirEntry, err error) error {
		if err == nil && entry.IsDir() {
			dirs = append(dirs, path)
		}
		return nil
	})
	sort.Sort(sort.Reverse(sort.StringSlice(dirs)))
	for _, d := range dirs {
		_ = os.Remove(d)
	}
}

// discard removes the prepared data of one restore and keeps everything that
// was moved away from the live folders.
func discard(root, id string) error {
	dir := restorePath(root, id)
	if err := os.RemoveAll(filepath.Join(dir, newDir)); err != nil {
		return err
	}
	// Temporary journals of an interrupted write.
	temps, _ := filepath.Glob(filepath.Join(dir, journalName+".tmp-*"))
	for _, tmp := range temps {
		_ = os.Remove(tmp)
	}
	for _, sub := range []string{oldDir, conflictDir} {
		if !holdsFiles(filepath.Join(dir, sub)) {
			removeEmpty(filepath.Join(dir, sub))
		}
	}
	_ = os.Remove(dir)
	_ = os.Remove(filepath.Dir(dir))
	return nil
}

// kept returns the folders of a root that hold replaced items.
func kept(root, id string) []string {
	var paths []string
	for _, sub := range []string{oldDir, conflictDir} {
		dir := filepath.Join(restorePath(root, id), sub)
		if entries, err := os.ReadDir(dir); err == nil && len(entries) > 0 {
			paths = append(paths, dir)
		}
	}
	return paths
}

// Result sums up the journals of a swapped restore. Call it before Finish.
func Result(r desktopbackup.Roots, id string) (Summary, error) {
	var s Summary
	journals, err := loadJournals(r, id)
	for _, j := range journals {
		s.add(j.Summary)
		s.KeptPaths = append(s.KeptPaths, kept(j.root, id)...)
	}
	return s, err
}

// Finish closes a successful restore: the prepared data goes, the replaced
// items of this restore stay, and those of earlier finished restores are
// removed. An unfinished or rolled back restore is never pruned.
func Finish(r desktopbackup.Roots, id string, log *slog.Logger) {
	if checkID(id) != nil {
		return
	}
	if log == nil {
		log = slog.Default()
	}
	mounts := loadMounts()
	for _, root := range distinctRoots(r) {
		base := filepath.Join(root, desktopbackup.RestoreDirName)
		info, err := os.Lstat(base)
		if err != nil || !info.IsDir() || info.Mode()&(fs.ModeSymlink|fs.ModeIrregular) != 0 {
			continue
		}
		if current := restorePath(root, id); exists(current) {
			// Marked first: a crash in between must not make old/ look unfinished.
			if err := os.WriteFile(filepath.Join(current, finishedName), []byte("ok\n"), 0o600); err != nil {
				log.Warn("[Restore] Could not mark the desktop restore as finished", "path", current, "error", err)
				continue
			}
			_ = os.Remove(filepath.Join(current, journalName))
			_ = discard(root, id)
			if len(kept(root, id)) == 0 {
				_ = os.Remove(filepath.Join(current, finishedName))
				_ = discard(root, id)
			}
		}
		entries, err := os.ReadDir(base)
		if err != nil {
			continue
		}
		for _, entry := range entries {
			other := entry.Name()
			if other == id || !entry.IsDir() || checkID(other) != nil {
				continue
			}
			dir := filepath.Join(base, other)
			if !exists(filepath.Join(dir, finishedName)) {
				if !exists(filepath.Join(dir, journalName)) {
					_ = discard(root, other) // only prepared, nothing was moved
				}
				continue
			}
			if containsMount(mounts, root, dir) {
				log.Warn("[Restore] Keeping an old restore folder that contains a mounted file system", "path", dir)
				continue
			}
			if err := os.RemoveAll(dir); err != nil {
				log.Warn("[Restore] Could not remove an old restore folder", "path", dir, "error", err)
			}
		}
		_ = os.Remove(base)
	}
}

func exists(path string) bool {
	_, err := os.Lstat(path)
	return err == nil
}

func containsMount(mounts mountTable, root, dir string) bool {
	found := false
	_ = filepath.WalkDir(dir, func(path string, entry fs.DirEntry, err error) error {
		if err != nil || !entry.IsDir() {
			return nil
		}
		info, err := entry.Info()
		if err == nil && mounts.isMount(root, path, info) {
			found = true
			return fs.SkipAll
		}
		return nil
	})
	return found
}
