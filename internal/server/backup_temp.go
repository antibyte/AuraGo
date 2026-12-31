package server

import (
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"aurago/internal/fileutil"
)

// backupTempDirName holds archive, upload, decrypted and SQLite staging files below the data directory, because the
// system temp directory may be a small RAM disk. It never enters a backup and no archive may restore into it.
const backupTempDirName = ".backup-tmp"

// backupRuntime is the per-server state of backup and import.
type backupRuntime struct {
	slot sync.Mutex // one backup or import at a time
	// uploadIdle and uploadMax override the upload read window in tests.
	uploadIdle, uploadMax time.Duration

	reportMu sync.Mutex
	reports  []agoBackupReport // newest last, at most backupReportsKept

	estimateMu sync.Mutex
	estimate   *agoBackupEstimate
	estimateAt time.Time
}

// backupDataDir is the configured data directory, else the default below the config file. It may be empty.
func (s *Server) backupDataDir() string {
	s.CfgMu.RLock()
	defer s.CfgMu.RUnlock()
	if dir := s.Cfg.Directories.DataDir; dir != "" {
		return dir
	}
	if s.Cfg.ConfigPath != "" {
		return filepath.Join(filepath.Dir(s.Cfg.ConfigPath), "data")
	}
	return ""
}

func backupTempRoot(dataDir string) string {
	if dataDir == "" {
		return ""
	}
	if abs, err := filepath.Abs(dataDir); err == nil {
		dataDir = abs
	}
	return filepath.Join(dataDir, backupTempDirName)
}

// isRealDir reports a directory that is neither a symlink nor a junction.
func isRealDir(info os.FileInfo) bool {
	return info.IsDir() && info.Mode()&(os.ModeSymlink|os.ModeIrregular) == 0
}

// newBackupOpDir creates the private working directory of one backup or import; the caller removes it. Without any
// data directory (no config file) it falls back to the system temp directory.
func newBackupOpDir(dataDir string) (string, error) {
	root := backupTempRoot(dataDir)
	if root != "" {
		if err := os.MkdirAll(root, 0o700); err != nil {
			return "", fmt.Errorf("create backup temp directory: %w", err)
		}
		info, err := os.Lstat(root)
		if err != nil {
			return "", fmt.Errorf("inspect backup temp directory: %w", err)
		}
		if !isRealDir(info) {
			return "", fmt.Errorf("backup temp directory %s is not a regular directory", root)
		}
		if err := fileutil.RestrictToOwner(root); err != nil {
			return "", fmt.Errorf("protect backup temp directory: %w", err)
		}
	}
	dir, err := os.MkdirTemp(root, "aurago-backup-*")
	if err != nil {
		return "", fmt.Errorf("create backup working directory: %w", err)
	}
	if err := fileutil.RestrictToOwner(dir); err != nil {
		os.RemoveAll(dir)
		return "", fmt.Errorf("protect backup working directory: %w", err)
	}
	return dir, nil
}

// clearBackupTemp removes what an interrupted run left behind. Links are never followed: a linked temp directory is
// left alone, and RemoveAll removes a linked child itself.
func clearBackupTemp(dataDir string, logger *slog.Logger) {
	root := backupTempRoot(dataDir)
	if root == "" {
		return
	}
	info, err := os.Lstat(root)
	if errors.Is(err, fs.ErrNotExist) {
		return
	}
	if err != nil || !isRealDir(info) {
		logger.Warn("[Backup] Leftover temp directory not cleared", "path", root, "error", err)
		return
	}
	entries, err := os.ReadDir(root)
	if err != nil {
		logger.Warn("[Backup] Failed to read leftover temp directory", "path", root, "error", err)
		return
	}
	for _, entry := range entries {
		if err := os.RemoveAll(filepath.Join(root, entry.Name())); err != nil {
			logger.Warn("[Backup] Failed to remove leftover temp file", "name", entry.Name(), "error", err)
		}
	}
}

// agoIsBackupTempTarget reports an archive entry that names the backup temp directory or would be written into it.
func agoIsBackupTempTarget(clean, dest, dataDir string) bool {
	slash := strings.ToLower(filepath.ToSlash(clean))
	name := "data/" + backupTempDirName
	if slash == name || strings.HasPrefix(slash, name+"/") {
		return true
	}
	root := backupTempRoot(dataDir)
	return root != "" && pathStaysWithinDir(root, dest)
}
