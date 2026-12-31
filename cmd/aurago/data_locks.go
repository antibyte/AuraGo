package main

import (
	"errors"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strings"

	"aurago/internal/config"
	"aurago/internal/desktopbackup"
	"aurago/internal/restorepending"
	"github.com/gofrs/flock"
)

type dataDirectoryLock struct {
	lock *flock.Flock
	info os.FileInfo
}

type dataDirectoryLocks map[string]dataDirectoryLock

func (locks dataDirectoryLocks) acquire(dirs ...string) error {
	sort.Strings(dirs)
	for _, dir := range dirs {
		if dir == "" {
			continue
		}
		dir, err := filepath.Abs(dir)
		if err != nil {
			return err
		}
		if err := os.MkdirAll(dir, 0700); err != nil {
			return err
		}
		dir, err = filepath.EvalSymlinks(dir)
		if err != nil {
			return err
		}
		key := dir
		if runtime.GOOS == "windows" {
			key = strings.ToLower(key)
		}
		if _, ok := locks[key]; ok {
			continue
		}
		info, err := os.Stat(dir)
		if err != nil {
			return err
		}
		alreadyHeld := false
		for _, held := range locks {
			if os.SameFile(info, held.info) {
				alreadyHeld = true
				break
			}
		}
		if alreadyHeld {
			continue
		}
		lock := flock.New(filepath.Join(dir, desktopbackup.DataLockName))
		if ok, err := lock.TryLock(); err != nil || !ok {
			lock.Close()
			return fmt.Errorf("data directory %q is locked or unavailable: %v", dir, err)
		}
		locks[key] = dataDirectoryLock{lock: lock, info: info}
	}
	return nil
}

func (locks dataDirectoryLocks) close() {
	for key, lock := range locks {
		_ = lock.lock.Close()
		delete(locks, key)
	}
}

func configuredDataDirectories(cfg *config.Config) []string {
	var dirs []string
	for _, file := range config.SQLiteDatabasePaths(cfg) {
		dirs = append(dirs, filepath.Dir(file))
	}
	return dirs
}

// removeStrayDataLocks deletes the empty lock files that earlier restores left
// inside skill packages, where they spoil the package. Links are not followed,
// and a lock that this or another process holds stays.
func removeStrayDataLocks(skillsDir string, locks dataDirectoryLocks, log *slog.Logger) {
	if skillsDir == "" {
		return
	}
	packages, err := os.ReadDir(skillsDir)
	if err != nil {
		return
	}
	removed := 0
	for _, pkg := range packages {
		if !pkg.IsDir() {
			continue
		}
		_ = filepath.WalkDir(filepath.Join(skillsDir, pkg.Name()), func(path string, d os.DirEntry, err error) error {
			if err != nil || !d.Type().IsRegular() || !desktopbackup.IsDataLock(d.Name()) {
				return nil
			}
			info, err := d.Info()
			if err != nil || info.Size() != 0 || locks.holds(filepath.Dir(path)) {
				return nil
			}
			lock := flock.New(path)
			free, err := lock.TryLock()
			// Closed before the removal: Windows cannot delete an open file.
			_ = lock.Close()
			if err == nil && free && os.Remove(path) == nil {
				removed++
			}
			return nil
		})
	}
	if removed > 0 {
		log.Info("Removed stray data lock files from skill packages", "count", removed)
	}
}

func (locks dataDirectoryLocks) holds(dir string) bool {
	info, err := os.Stat(dir)
	if err != nil {
		return true
	}
	for _, held := range locks {
		if os.SameFile(info, held.info) {
			return true
		}
	}
	return false
}

// Called under the installation lock; only lock failures stop startup here.
func prepareStartupRestore(configFile string, apply bool, locks dataDirectoryLocks, log *slog.Logger) (string, error) {
	root, err := restorepending.ConfigRoot(configFile)
	if err != nil {
		return "", err
	}
	cfg, _ := config.LoadReadOnly(configFile)
	opts := startupRestoreOptions(configFile, cfg, log)
	dirs := append(configuredDataDirectories(cfg), filepath.Join(root, "data"))
	if apply {
		affected, resolveErr := restorepending.AffectedDataDirectories(root, opts)
		dirs = append(dirs, affected...)
		if resolveErr != nil {
			log.Warn("Pending restore validation failed; acquiring state locks before rejection", "error", resolveErr)
		}
	}
	if err := locks.acquire(dirs...); err != nil {
		return "", err
	}
	if !apply {
		return "", nil
	}
	res, err := restorepending.Apply(root, opts)
	if errors.Is(err, restorepending.ErrDesktopRootsChanged) {
		// The previous configuration is back: apply once more with its folders
		// instead of starting with half-swapped desktop folders.
		log.Warn("Interrupted restore met other desktop folders; retrying with the restored previous configuration", "error", err)
		cfg, _ = config.LoadReadOnly(configFile)
		opts = startupRestoreOptions(configFile, cfg, log)
		affected, resolveErr := restorepending.AffectedDataDirectories(root, opts)
		if resolveErr != nil {
			log.Warn("Pending restore validation failed before the retry", "error", resolveErr)
		}
		if err := locks.acquire(append(configuredDataDirectories(cfg), affected...)...); err != nil {
			return root, err
		}
		if res, err = restorepending.Apply(root, opts); errors.Is(err, restorepending.ErrDesktopRootsChanged) {
			log.Error("Desktop folders are only partly restored; the restore stays pending and is retried at the next start", "error", err)
		}
	}
	if err != nil {
		status := ""
		if res != nil {
			status = res.Status
		}
		log.Error("System restore failed; continuing with the previous state", "status", status, "error", err)
	}
	// A restored configuration may point at additional databases. Lock those
	// directories while all pre-restore locks are still held, before opening any DB.
	restored, _ := config.LoadReadOnly(configFile)
	if err := locks.acquire(configuredDataDirectories(restored)...); err != nil {
		return root, err
	}
	return root, nil
}

// startupRestoreOptions resolves restore destinations from cfg, the active
// configuration (nil when it cannot be loaded).
func startupRestoreOptions(configFile string, cfg *config.Config, log *slog.Logger) restorepending.Options {
	return restorepending.Options{
		Logger:   log,
		Validate: func() error { _, err := config.LoadReadOnly(configFile); return err },
		ResolveDirs: func() (restorepending.Dirs, error) {
			if cfg == nil {
				return restorepending.Dirs{}, nil
			}
			return restorepending.Dirs{DataDir: cfg.Directories.DataDir, VectorDB: cfg.Directories.VectorDBDir, Prompts: cfg.Directories.PromptsDir, Skills: cfg.Directories.SkillsDir, AgentSkills: cfg.Directories.AgentSkillsDir, Tools: cfg.Directories.ToolsDir, Workspace: cfg.Directories.WorkspaceDir, SQLite: config.SQLiteArchivePaths(cfg)}, nil
		},
		ResolveDesktopRoots: func() (desktopbackup.Roots, error) {
			if cfg == nil {
				return desktopbackup.Roots{}, errors.New("the current configuration cannot be loaded")
			}
			return desktopbackup.RootsFromConfig(cfg), nil
		},
	}
}
