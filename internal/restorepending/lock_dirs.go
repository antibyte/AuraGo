package restorepending

import (
	"os"
	"path/filepath"
	"sort"
	"strings"
)

// AffectedDataDirectories reads the validated restore destinations without any
// cleanup or writes. The restore state directory is returned even on invalid input.
func AffectedDataDirectories(configRoot string, opts Options) ([]string, error) {
	dirs := []string{dataDir(configRoot)}
	pending := pendingDir(configRoot)
	var m Manifest
	if err := readJSON(filepath.Join(pending, manifestName), &m); err != nil {
		if os.IsNotExist(err) {
			return dirs, nil
		}
		return dirs, err
	}
	if m.AwaitingConfirmation() {
		return dirs, nil
	}
	targets, err := resolve(configRoot, pending, m, opts)
	if err != nil {
		return dirs, err
	}
	seen := map[string]bool{dirs[0]: true}
	add := func(dir string) {
		dir = filepath.Clean(dir)
		if !seen[dir] {
			seen[dir] = true
			dirs = append(dirs, dir)
		}
	}
	// Only database folders get their own lock. Everything else is covered by the
	// lock of its base folder: a lock file inside a package or project would
	// become part of it.
	var mapping Dirs
	if len(targets) > 0 {
		if mapping, err = resolveDirs(opts); err != nil {
			mapping = Dirs{}
		}
	}
	databases := map[string]bool{}
	for _, t := range targets {
		switch {
		case t.SQLite && !t.Dir:
			databases[t.dest] = true
			add(filepath.Dir(t.dest))
		default:
			base, ok := baseFolder(configRoot, mapping, t.Clean)
			switch {
			case ok:
				add(base)
			case t.Dir:
				add(t.dest)
			default:
				add(filepath.Dir(t.dest))
			}
		}
	}
	// Desktop destinations are user folders and get no lock file; only the CYD
	// Creator and Game Maker data folders are covered.
	desktop, err := planDesktop(configRoot, pending, m, targets, opts)
	if err != nil {
		return dirs, err
	}
	if desktop != nil {
		for _, dir := range []string{desktop.roots.CYDData, desktop.roots.GameData} {
			if dir != "" {
				add(dir)
			}
		}
	}
	// A crash may have published config.yaml already. Rollback still writes the
	// original journal destinations, even if configured paths now differ.
	if records, err := loadJournal(filepath.Join(dataDir(configRoot), rollbackDirName, m.ID)); err == nil {
		if mapping, err = resolveDirs(opts); err != nil {
			mapping = Dirs{}
		}
		bases := baseFolders(configRoot, mapping)
		for _, r := range records {
			dir := filepath.Dir(r.Dest)
			if !databases[r.Dest] && !isDatabaseName(r.Dest) {
				longest := ""
				for _, base := range bases {
					if within(base, r.Dest) && len(base) > len(longest) {
						longest = base
					}
				}
				if longest != "" {
					dir = longest
				}
			}
			add(dir)
		}
	}
	sort.Strings(dirs)
	return dirs, nil
}

var basePrefixes = []string{"data/", vectorPrefix, promptsPrefix, skillsPrefix, agentSkillsPrefix, toolsPrefix, workspacePrefix}

// baseFolder is the folder whose lock covers the restore entry clean: the
// configured folder of its prefix, or that prefix below the configuration root.
func baseFolder(configRoot string, d Dirs, clean string) (string, bool) {
	if root, _, mapped, err := d.MapPath(configRoot, clean); err == nil && mapped {
		return root, true
	}
	// data/vectordb without a configured folder is covered by data.
	for _, prefix := range basePrefixes {
		if prefix != vectorPrefix && (clean == strings.TrimSuffix(prefix, "/") || strings.HasPrefix(clean, prefix)) {
			return filepath.Join(configRoot, filepath.FromSlash(prefix)), true
		}
	}
	if clean == "config.yaml" {
		return configRoot, true
	}
	return "", false
}

func baseFolders(configRoot string, d Dirs) []string {
	var bases []string
	for _, prefix := range basePrefixes {
		if base, ok := baseFolder(configRoot, d, strings.TrimSuffix(prefix, "/")); ok {
			bases = append(bases, base)
		}
	}
	return bases
}

func isDatabaseName(path string) bool {
	name := strings.ToLower(filepath.Base(path))
	for _, suffix := range []string{"-wal", "-shm", "-journal"} {
		name = strings.TrimSuffix(name, suffix)
	}
	switch filepath.Ext(name) {
	case ".db", ".sqlite", ".sqlite3":
		return true
	}
	return false
}
