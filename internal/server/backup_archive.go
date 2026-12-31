package server

import (
	"archive/zip"
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"maps"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"aurago/internal/config"
	"aurago/internal/desktopbackup"
	"aurago/internal/desktopstore"
	"aurago/internal/mailer"
	"aurago/internal/memory"
	"aurago/internal/restorepending"
)

// agoArchive collects the entries of one backup.
type agoArchive struct {
	ctx        context.Context
	logger     *slog.Logger
	zw         *zip.Writer
	dataDir    string
	seen       map[string]struct{}
	totalBytes int64
	rawSQLite  map[string]bool
	contents   []string
	// snapshots maps restoreDestinationKey(database path) to its staged snapshot, so later steps read the same state.
	snapshots     map[string]agoSnapshot
	skipOversized bool
	oversized     []desktopbackup.Skipped
	// desktop is nil when the backup has no desktop part.
	desktop *desktopOwned
}

type agoSnapshot struct {
	path string
	err  error
}

// backupFailure is a failed build step: the public message and status of the answer.
type backupFailure struct {
	msg    string
	status int
}

func newAgoArchive(ctx context.Context, logger *slog.Logger, zw *zip.Writer, dataDir string, sqlitePaths map[string]string) *agoArchive {
	a := &agoArchive{
		ctx: ctx, logger: logger, zw: zw, dataDir: dataDir,
		seen: map[string]struct{}{}, rawSQLite: map[string]bool{}, contents: []string{},
		snapshots: map[string]agoSnapshot{},
	}
	// Live database files are never copied raw; they enter as snapshots.
	for _, database := range sqlitePaths {
		if abs, err := filepath.Abs(database); err == nil {
			for _, suffix := range []string{"", "-wal", "-shm", "-journal"} {
				a.rawSQLite[restoreDestinationKey(abs+suffix)] = true
			}
		}
	}
	return a
}

// addFile adds a single file to the ZIP at the given zip-internal path.
func (a *agoArchive) addFile(zipPath, filePath string) (bool, error) {
	return a.addFileLimit(zipPath, filePath, agoMaxBackupEntrySize)
}

func (a *agoArchive) addFileLimit(zipPath, filePath string, limit int64) (bool, error) {
	if err := a.ctx.Err(); err != nil {
		return false, fmt.Errorf("backup request ended: %w", err)
	}
	// Data folder locks are held by the running process and mean nothing elsewhere.
	if desktopbackup.IsDataLock(filepath.Base(filePath)) || a.rawSQLite[restoreDestinationKey(filepath.Clean(filePath))] {
		return false, nil
	}
	info, err := os.Lstat(filePath)
	if err != nil {
		if os.IsNotExist(err) {
			return false, nil
		}
		return false, fmt.Errorf("stat %s: %w", filePath, err)
	}
	if !info.Mode().IsRegular() {
		return false, nil
	}
	zipPath = filepath.ToSlash(filepath.Clean(zipPath))
	// An import refuses the names of restore bookkeeping, so they never enter.
	if zipPath == "." || restorepending.IsReservedPath(zipPath) {
		return false, nil
	}
	if _, exists := a.seen[zipPath]; exists {
		return false, nil
	}
	if info.Size() > limit {
		if a.skipOversized {
			a.logger.Warn("[Backup] Skipping oversized optional file", "path", filePath, "size_bytes", info.Size(), "limit_bytes", limit)
			a.oversized = append(a.oversized, desktopbackup.Skipped{Path: zipPath, Reason: desktopbackup.ReasonTooLarge, Size: info.Size()})
			return false, nil
		}
		return false, &agoEntryTooLargeError{path: filePath, size: info.Size(), limit: limit}
	}
	if a.totalBytes+info.Size() > agoMaxExtractSize {
		return false, fmt.Errorf("backup selection exceeds maximum size limit")
	}
	f, err := os.Open(filePath)
	if err != nil {
		return false, fmt.Errorf("open %s: %w", filePath, err)
	}
	fh, err := zip.FileInfoHeader(info)
	if err != nil {
		_ = f.Close()
		return false, fmt.Errorf("create zip header for %s: %w", filePath, err)
	}
	fh.Name = zipPath
	fh.Method = zip.Deflate
	fw, err := a.zw.CreateHeader(fh)
	if err != nil {
		_ = f.Close()
		return false, fmt.Errorf("create zip entry %s: %w", zipPath, err)
	}
	if _, err := io.Copy(fw, f); err != nil {
		_ = f.Close()
		return false, fmt.Errorf("copy %s into backup: %w", filePath, err)
	}
	if err := f.Close(); err != nil {
		return false, fmt.Errorf("close %s: %w", filePath, err)
	}
	a.seen[zipPath] = struct{}{}
	a.totalBytes += info.Size()
	return true, nil
}

// addDir recursively adds all files under dirPath into zipPrefix, skipping paths (relative to dirPath, with a
// leading slash) that contain one of the excludes substrings.
func (a *agoArchive) addDir(zipPrefix, dirPath string, excludes ...string) (int, error) {
	if dirPath == "" {
		return 0, nil
	}
	rootInfo, err := os.Lstat(dirPath)
	if err != nil {
		if os.IsNotExist(err) {
			return 0, nil
		}
		return 0, fmt.Errorf("stat directory %s: %w", dirPath, err)
	}
	if !rootInfo.IsDir() || rootInfo.Mode()&os.ModeSymlink != 0 {
		return 0, fmt.Errorf("backup directory is not a regular directory: %s", dirPath)
	}
	added := 0
	skipWhatsAppStore := whatsAppStoreSkipper(a.dataDir)
	skipCodeStudioHistory := backupDirSkipper(codeStudioHistoryDir(a.dataDir))
	skipBackupTemp := backupDirSkipper(backupTempRoot(a.dataDir))
	realBase := agoRealPath(dirPath)
	err = filepath.Walk(dirPath, func(path string, info os.FileInfo, err error) error {
		if err != nil {
			return fmt.Errorf("walk %s: %w", path, err)
		}
		// The linked-device keys never enter a backup, however a configured directory reaches them. Neither do the
		// local history of Code Studio (checkpoints may hold secrets of a project) and the backup's own temp files.
		if skipWhatsAppStore(path, info) || skipCodeStudioHistory(path, info) || skipBackupTemp(path, info) {
			if info.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		rel, _ := filepath.Rel(dirPath, path)
		if info.IsDir() {
			if rel != "." && restorepending.IsReservedPath(zipPrefix+filepath.ToSlash(rel)) {
				return filepath.SkipDir
			}
			return nil
		}
		if a.desktop.has(filepath.Join(realBase, rel)) {
			return nil
		}
		// Match against the path below the walked directory only: the absolute path may legitimately contain
		// "/images/" or similar.
		relSlash := "/" + filepath.ToSlash(rel)
		for _, ex := range excludes {
			if strings.Contains(relSlash, ex) {
				return nil
			}
		}
		fileAdded, err := a.addFile(zipPrefix+filepath.ToSlash(rel), path)
		if err != nil {
			return err
		}
		if fileAdded {
			added++
		}
		return nil
	})
	return added, err
}

// addFindItData adds the inventory images and snapshots the FindIt database under one lock, so every recorded photo
// is included. The lock ends here: neither the rest of the build nor the download blocks FindIt.
func (a *agoArchive) addFindItData(s *Server, sqlitePaths map[string]string, stagingDir string) *backupFailure {
	s.findItMu.Lock()
	defer s.findItMu.Unlock()
	if added, err := a.addDir("data/findit-images/", filepath.Join(a.dataDir, "findit-images")); err != nil {
		return &backupFailure{agoBackupFailMsg("Failed to add FindIt images to backup", err), http.StatusInternalServerError}
	} else if added > 0 {
		a.contents = append(a.contents, "data/findit-images/")
	}
	if database := sqlitePaths[config.SQLiteArchivePrefix+"findit.db"]; database != "" {
		abs, err := filepath.Abs(database)
		if err != nil {
			return &backupFailure{"Invalid configured SQLite backup path", http.StatusInternalServerError}
		}
		path, err := agoCreateSQLiteSnapshot(a.ctx, abs, stagingDir)
		a.snapshots[restoreDestinationKey(abs)] = agoSnapshot{path: path, err: err}
	}
	return nil
}

type agoSQLiteResult struct {
	memoryConsistency string
	userVersions      map[string]int
	skipped           []desktopbackup.Skipped
}

// addSQLiteDatabases adds consistent snapshots of every SQLite store, plus the Mailer attachments of its snapshot.
func (a *agoArchive) addSQLiteDatabases(s *Server, dirs restorepending.Dirs, configRoot, stagingDir string) (agoSQLiteResult, *backupFailure) {
	result := agoSQLiteResult{userVersions: map[string]int{}}
	fail := func(msg string, status int) (agoSQLiteResult, *backupFailure) {
		return result, &backupFailure{msg, status}
	}
	sqlitePaths := dirs.SQLite
	absData := a.dataDir
	memoryCopies := map[string]string{}
	// A configured memory group must be captured together. Minimal/offline
	// exports without a configured group retain their legacy, uncertified format.
	if s.Cfg.SQLite.ShortTermPath != "" && s.Cfg.SQLite.KnowledgeGraphPath != "" && config.DocumentCorpusPath(s.Cfg) != "" {
		destinations := map[string]string{}
		for name, source := range map[string]string{"short_term.sqlite": s.Cfg.SQLite.ShortTermPath, "knowledge_graph.sqlite": s.Cfg.SQLite.KnowledgeGraphPath, "documents.sqlite": config.DocumentCorpusPath(s.Cfg)} {
			destinations[name] = filepath.Join(stagingDir, "memory-"+name)
			absSource, pathErr := filepath.Abs(source)
			if pathErr != nil {
				return fail("Invalid memory database path", http.StatusInternalServerError)
			}
			memoryCopies[absSource] = destinations[name]
		}
		if err := memory.CaptureMemorySnapshots(a.ctx, s.Cfg, destinations); err != nil {
			a.logger.Warn("[Backup] Memory snapshot is incomplete", "error", err)
			if errors.Is(err, memory.ErrMemorySnapshotBlocked) {
				return fail("Memory backup blocked by an unfinished memory write; restart AuraGo and try again.", http.StatusServiceUnavailable)
			}
			return fail("Failed to create a coordinated memory backup", http.StatusInternalServerError)
		}
		result.memoryConsistency = "coordinated-three-db-read-snapshot-v1"
	}
	sqliteAdded := 0
	seenDatabases := make(map[string]bool)
	requiredDatabases := s.initializedBackupDatabases(sqlitePaths)
	for _, archiveName := range slices.Sorted(maps.Keys(sqlitePaths)) {
		absDB, err := filepath.Abs(sqlitePaths[archiveName])
		if err != nil {
			return fail("Invalid configured SQLite backup path", http.StatusInternalServerError)
		}
		pathKey := restoreDestinationKey(absDB)
		if seenDatabases[pathKey] {
			continue
		}
		seenDatabases[pathKey] = true
		zipPath, ok := agoRelZipPath(configRoot, absDB)
		if archiveName == config.SQLiteArchivePrefix+"documents.db" {
			zipPath, ok = "data/vectordb/documents.sqlite", true
		}
		if ok {
			root, rel, _, mapErr := dirs.MapPath(configRoot, zipPath)
			ok = mapErr == nil && sameRestorePath(filepath.Join(root, filepath.FromSlash(rel)), absDB)
		}
		if !ok || !agoIsSQLiteDBPath(zipPath) || !agoIsAllowedRestorePath(zipPath) || restorepending.IsReservedPath(zipPath) {
			zipPath = archiveName
		}
		snapshot, staged := a.snapshots[pathKey]
		if !staged {
			if snapshot.path = memoryCopies[absDB]; snapshot.path == "" {
				snapshot.path, snapshot.err = agoCreateSQLiteSnapshot(a.ctx, absDB, stagingDir)
			}
			a.snapshots[pathKey] = snapshot
		}
		snapshotPath := snapshot.path
		if snapshotErr := snapshot.err; snapshotErr != nil {
			if os.IsNotExist(snapshotErr) && !requiredDatabases[pathKey] {
				continue
			}
			if config.IsBestEffortSQLiteBackup(s.Cfg, absDB) {
				a.logger.Warn("[Backup] Skipping an unreadable optional SQLite database", "path", absDB, "error", snapshotErr)
				result.skipped = append(result.skipped, desktopbackup.Skipped{Path: "sqlite/" + filepath.Base(absDB), Reason: agoReasonDatabaseUnreadable})
				continue
			}
			a.logger.Warn("[Backup] Failed to create SQLite snapshot", "path", absDB, "error", snapshotErr)
			return fail("Failed to create a consistent SQLite backup: "+filepath.Base(absDB), http.StatusInternalServerError)
		}
		if sameRestorePath(absDB, filepath.Join(absData, "mailer", "mailer.db")) {
			db, err := sql.Open("sqlite", agoSQLiteURI(snapshotPath, "mode=ro&immutable=1"))
			if err == nil {
				err = mailer.BackupAttachments(a.ctx, db, absData, func(name string, size int64) (io.Writer, error) {
					entry := "data/mailer/blobs/" + name
					if _, exists := a.seen[entry]; exists || size < 0 || size > agoMaxBackupEntrySize || a.totalBytes > agoMaxExtractSize-size {
						return nil, errors.New("invalid or oversized mail attachment")
					}
					a.seen[entry] = struct{}{}
					a.totalBytes += size
					return a.zw.Create(entry)
				})
				err = errors.Join(err, db.Close())
			}
			if err != nil {
				a.logger.Warn("[Backup] Incomplete Mailer attachment snapshot", "error", err)
				return fail("Failed to back up all Mailer attachments", http.StatusInternalServerError)
			}
		}
		if store := sqlitePaths[config.SQLiteArchivePrefix+"desktop_store.db"]; store != "" && sameRestorePath(absDB, store) {
			var vault desktopstore.SecretStore
			if s.Vault != nil {
				vault = s.Vault
			}
			if err := desktopstore.SanitizeBackup(a.ctx, snapshotPath, vault); err != nil {
				a.logger.Warn("[Backup] Failed to protect Store secrets", "error", err)
				return fail("Failed to protect Store credentials in backup", http.StatusInternalServerError)
			}
		}
		if _, duplicate := a.seen[filepath.ToSlash(zipPath)]; duplicate {
			return fail("Conflicting SQLite backup paths", http.StatusInternalServerError)
		}
		added, err := a.addFileLimit(zipPath, snapshotPath, agoMaxExtractSize)
		if err != nil {
			a.logger.Warn("[Backup] Failed to add SQLite snapshot", "path", absDB, "error", err)
			return fail(agoBackupFailMsg("Failed to add SQLite backup to archive", err), http.StatusInternalServerError)
		}
		if !added {
			return fail("A staged SQLite snapshot disappeared", http.StatusInternalServerError)
		}
		sqliteAdded++
		if v, vErr := agoSQLiteUserVersion(snapshotPath); vErr == nil {
			result.userVersions[zipPath] = v
		}
	}
	if sqliteAdded > 0 {
		a.contents = append(a.contents, fmt.Sprintf("sqlite/ (%d consistent database snapshot(s))", sqliteAdded))
	}
	for _, sk := range result.skipped {
		a.contents = append(a.contents, sk.Path+agoSnapshotFailedSuffix)
	}
	return result, nil
}

// addSecrets adds the password-encrypted vault secrets and API token store. Plain backups carry neither.
func (a *agoArchive) addSecrets(s *Server, password string) (vaultIncluded, tokensIncluded bool, _ *backupFailure) {
	if password == "" || s.Vault == nil {
		return false, false, nil
	}
	write := func(name string, blob []byte) error {
		w, err := a.zw.Create(name)
		if err == nil {
			_, err = w.Write(blob)
		}
		return err
	}
	fail := func(logMsg, msg string, err error) (bool, bool, *backupFailure) {
		a.logger.Warn(logMsg, "error", err)
		return false, false, &backupFailure{msg, http.StatusInternalServerError}
	}
	vaultBlob, err := exportVaultSecretsFn(s.Vault, password)
	if err != nil {
		return fail("[Backup] Could not export vault secrets", "Vault secrets could not be exported; backup aborted so it is not silently incomplete.", err)
	}
	if len(vaultBlob) > 0 {
		if err := write("vault_secrets.enc", vaultBlob); err != nil {
			return fail("[Backup] Failed to write vault secrets", agoBackupFailMsg("Failed to add vault secrets to backup", err), err)
		}
		vaultIncluded = true
		a.contents = append(a.contents, "vault_secrets.enc (secrets, encrypted)")
	}
	tokenBlob, tokenCount, err := exportTokenStore(s.Vault, filepath.Join(a.dataDir, "tokens.json"), password)
	if err != nil {
		return fail("[Backup] Could not export portable token store", "API token store could not be exported; backup aborted so it is not silently incomplete.", err)
	}
	if len(tokenBlob) > 0 {
		if err := write("token_store.enc", tokenBlob); err != nil {
			return fail("[Backup] Failed to write token store", agoBackupFailMsg("Failed to add token store to backup", err), err)
		}
		tokensIncluded = true
		a.contents = append(a.contents, fmt.Sprintf("token_store.enc (%d API token metadata record(s), encrypted)", tokenCount))
	}
	return vaultIncluded, tokensIncluded, nil
}
