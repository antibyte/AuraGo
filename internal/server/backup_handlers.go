package server

// Backup & Restore — creates/imports .ago archives (ZIP-based, optionally AES-256-GCM encrypted).
//
// .ago file format:
//   Plain (no password):    standard ZIP file, rename to .zip to inspect.
//   Encrypted (new):        "AGO2" chunked stream, see backup_crypto_stream.go.
//   Encrypted v2:           4-byte magic "AGOE" + KDF byte + 16-byte salt + nonce + AES-256-GCM(ZIP).
//   Encrypted legacy:       4-byte magic "AGOE" + 16-byte salt + 12-byte nonce + AES-256-GCM(ZIP).
//
// Vault secrets are included as vault_secrets.enc only when a backup password is set.
// They are encrypted independently with AES-256-GCM derived from the same password so they
// can be migrated to a new instance that has a different AURAGO_MASTER_KEY (e.g. systemd).

import (
	"archive/zip"
	"bytes"
	"crypto/aes"
	"crypto/cipher"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"aurago/internal/config"
	"aurago/internal/desktopbackup"
	"aurago/internal/desktoprestore"
	"aurago/internal/fileutil"
	"aurago/internal/restorepending"
	"aurago/internal/security"
	promptsembed "aurago/prompts"

	"golang.org/x/crypto/argon2"
	_ "modernc.org/sqlite"
)

const agoMagic = "AGOE"

// agoeMaxSize bounds the old encryption, which is decrypted in memory. AGO2 and plain archives may be larger.
const agoeMaxSize int64 = 1<<30 + 64<<20

const (
	agoMaxExtractSize int64 = 1 << 30
	// The headers of up to 80,000 desktop entries need more room than the data alone.
	agoMaxUploadSize       int64  = agoMaxExtractSize + (256 << 20)
	agoMaxArchiveEntries          = 100000
	agoMaxCompressionRatio uint64 = 1000
	agoSaltSize                   = 16
	agoKDFArgon2ID         byte   = 1
)

const vaultSecretsMagic = "AGOV"
const tokenStoreMagic = "AGOT"

// agoManifest is written as manifest.json at the ZIP root.
type agoManifest struct {
	MemoryConsistency string   `json:"memory_consistency,omitempty"`
	Version           string   `json:"version"`
	CreatedAt         string   `json:"created_at"`
	Hostname          string   `json:"hostname"`
	Contents          []string `json:"contents"`
	VaultIncluded     bool     `json:"vault_included,omitempty"`
	// AppVersion is the AuraGo version that created the backup.
	AppVersion string `json:"app_version,omitempty"`
	// DBUserVersions maps archive paths of included SQLite files to their PRAGMA user_version.
	DBUserVersions map[string]int `json:"db_user_versions,omitempty"`
	// Skipped names files and databases that could not be included, so an incomplete backup is visible.
	// It is capped and ends with the total when more are missing.
	Skipped []string `json:"skipped,omitempty"`
}

type agoImportEntry struct {
	file    *zip.File
	clean   string
	dest    string
	isDir   bool
	mode    os.FileMode
	stage   string
	zipPath string
}

// vaultSkipKeys contains secrets that are instance-specific and must not be
// migrated between systems. All other vault keys (integration credentials) are
// included in the encrypted vault export.
var vaultSkipKeys = map[string]bool{
	// Session secret is randomly generated per-instance for JWT/cookie signing.
	// Migrating it would NOT break logins, but it's safer to let each instance
	// generate its own — existing sessions on the new instance would be invalidated
	// anyway after a restore+restart.
	"auth_session_secret": true,
}

// ── Vault export / import ────────────────────────────────────────────────────

// exportVaultSecrets reads all transferable secrets from the vault and returns
// them as an AES-256-GCM blob encrypted with the given backup password.
// Returns nil, nil if the vault is nil or has no transferable secrets.
func exportVaultSecrets(vault *security.Vault, password string) ([]byte, error) {
	if vault == nil {
		return nil, nil
	}
	data, err := vault.BackupSnapshot()
	if err != nil {
		return nil, fmt.Errorf("vault snapshot: %w", err)
	}
	for key, value := range data {
		if vaultSkipKeys[key] || value == "" {
			delete(data, key)
		}
	}
	if len(data) == 0 {
		return nil, nil
	}
	plain, err := json.Marshal(data)
	if err != nil {
		return nil, fmt.Errorf("vault marshal: %w", err)
	}
	// Derive per-blob key with a fresh salt so it's independent of the zip encryption.
	return encryptBackupPasswordBlob(vaultSecretsMagic, plain, password)
}

// importVaultSecrets decrypts vault_secrets.enc data and writes every secret
// into the running vault. Returns the number of secrets written.
func importVaultSecrets(vault *security.Vault, encData []byte, password string) (int, error) {
	if vault == nil {
		return 0, nil
	}
	plain, err := decryptVaultSecretsBlob(encData, password)
	if err != nil {
		return 0, err
	}
	var data map[string]string
	if err := json.Unmarshal(plain, &data); err != nil {
		return 0, fmt.Errorf("vault secrets parse: %w", err)
	}
	for key := range data {
		if vaultSkipKeys[key] {
			delete(data, key)
		}
	}
	count, err := vault.RestoreBackupSnapshot(data)
	if err != nil {
		return 0, fmt.Errorf("vault restore: %w", err)
	}
	return count, nil
}

// ── Key derivation ───────────────────────────────────────────────────────────

// deriveBackupKey derives a 32-byte AES-256 key from a password and random salt
// using Argon2id for newly created encrypted backups.
func deriveBackupKey(password string, salt []byte) []byte {
	return argon2.IDKey([]byte(password), salt, 3, 64*1024, 4, 32)
}

// deriveLegacyBackupKey keeps old SHA-256-loop backups readable.
func deriveLegacyBackupKey(password string, salt []byte) []byte {
	h := sha256.New()
	h.Write([]byte(password))
	h.Write(salt)
	key := h.Sum(nil)
	for i := 0; i < 65535; i++ {
		h.Reset()
		h.Write(key)
		h.Write(salt)
		key = h.Sum(nil)
	}
	return key
}

// ── Encrypt / Decrypt ────────────────────────────────────────────────────────

func decryptAGO(data []byte, password string) ([]byte, error) {
	return decryptAGOReader(bytes.NewReader(data), int64(len(data)), password)
}

func decryptAGOReader(reader io.ReaderAt, size int64, password string) ([]byte, error) {
	if size < 4 || size > agoeMaxSize {
		return nil, fmt.Errorf("invalid encrypted .ago file size")
	}
	var header [4 + 1 + agoSaltSize + 12]byte
	n, err := reader.ReadAt(header[:], 0)
	if err != nil && !errors.Is(err, io.EOF) {
		return nil, fmt.Errorf("read backup header: %w", err)
	}
	if n < 4 || string(header[:4]) != agoMagic {
		return nil, fmt.Errorf("not an encrypted .ago file")
	}
	if n < 4+agoSaltSize+12 {
		return nil, fmt.Errorf("invalid encrypted .ago file (too short)")
	}
	buffer := make([]byte, int(size)-4-agoSaltSize-12)
	open := func(offset int, salt, nonce []byte, derive func(string, []byte) []byte) ([]byte, error) {
		payload := buffer[:int(size)-offset]
		if _, err := reader.ReadAt(payload, int64(offset)); err != nil {
			return nil, fmt.Errorf("read encrypted backup: %w", err)
		}
		block, err := aes.NewCipher(derive(password, salt))
		if err != nil {
			return nil, err
		}
		gcm, err := cipher.NewGCM(block)
		if err != nil {
			return nil, err
		}
		return gcm.Open(payload[:0], nonce, payload, nil)
	}
	var currentErr error
	if header[4] == agoKDFArgon2ID && n == len(header) {
		plaintext, err := open(len(header), header[5:5+agoSaltSize], header[5+agoSaltSize:], deriveBackupKey)
		if err == nil {
			return plaintext, nil
		}
		currentErr = err
	}
	// Reload ciphertext before the legacy fallback: a failed in-place Open may overwrite it.
	plaintext, err := open(4+agoSaltSize+12, header[4:4+agoSaltSize], header[4+agoSaltSize:4+agoSaltSize+12], deriveLegacyBackupKey)
	if err != nil {
		if currentErr != nil {
			err = currentErr
		}
		return nil, fmt.Errorf("decryption failed (wrong password?): %w", err)
	}
	return plaintext, nil
}

func decryptBackupGCM(payload []byte, key []byte) ([]byte, error) {
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	nonceSize := gcm.NonceSize()
	if len(payload) < nonceSize {
		return nil, fmt.Errorf("nonce missing")
	}
	return gcm.Open(nil, payload[:nonceSize], payload[nonceSize:], nil)
}

func decryptVaultSecretsBlob(encData []byte, password string) ([]byte, error) {
	if bytes.HasPrefix(encData, []byte(vaultSecretsMagic)) {
		plain, err := decryptBackupPasswordBlob(vaultSecretsMagic, encData, password)
		if err != nil {
			return nil, fmt.Errorf("vault secrets %w", err)
		}
		return plain, nil
	}

	if len(encData) < agoSaltSize+12 {
		return nil, fmt.Errorf("vault_secrets.enc too short")
	}
	salt := encData[:agoSaltSize]
	plain, err := decryptBackupGCM(encData[agoSaltSize:], deriveLegacyBackupKey(password, salt))
	if err != nil {
		return nil, fmt.Errorf("vault secrets decryption failed (wrong password?): %w", err)
	}
	return plain, nil
}

func agoArchiveBaseDir(targetDir string) (string, error) {
	absBase, err := filepath.Abs(targetDir)
	if err != nil {
		return "", err
	}
	if resolved, err := filepath.EvalSymlinks(absBase); err == nil {
		absBase = resolved
	}
	return filepath.Clean(absBase), nil
}

func agoSafeDestination(baseDir, name string) (string, error) {
	dest := filepath.Clean(filepath.Join(baseDir, name))
	rel, err := filepath.Rel(baseDir, dest)
	if err != nil {
		return "", err
	}
	if rel == ".." || strings.HasPrefix(rel, ".."+string(os.PathSeparator)) {
		return "", fmt.Errorf("path traversal")
	}
	return dest, nil
}

func agoEnsureSafePath(baseDir, dest string, dirTarget bool) error {
	rel, err := filepath.Rel(baseDir, dest)
	if err != nil {
		return err
	}
	if rel == "." && dirTarget {
		return nil
	}
	parts := strings.Split(filepath.Clean(rel), string(os.PathSeparator))
	current := baseDir
	limit := len(parts)
	if !dirTarget {
		limit--
	}
	for i := 0; i < limit; i++ {
		current = filepath.Join(current, parts[i])
		info, err := os.Lstat(current)
		if err != nil {
			if os.IsNotExist(err) {
				continue
			}
			return err
		}
		if info.Mode()&os.ModeSymlink != 0 {
			return fmt.Errorf("refusing to restore through symlink path: %s", current)
		}
		if !info.IsDir() {
			return fmt.Errorf("refusing to restore through non-directory path: %s", current)
		}
	}
	if !dirTarget {
		if info, err := os.Lstat(dest); err == nil && info.Mode()&os.ModeSymlink != 0 {
			return fmt.Errorf("refusing to overwrite symlink target: %s", dest)
		}
	}
	return nil
}

func agoRelZipPath(baseDir, absPath string) (string, bool) {
	rel, err := filepath.Rel(baseDir, absPath)
	if err != nil {
		return "", false
	}
	clean := filepath.Clean(rel)
	if clean == "." || clean == ".." || strings.HasPrefix(clean, ".."+string(os.PathSeparator)) {
		return "", false
	}
	return filepath.ToSlash(clean), true
}

func agoAtomicCopyFile(src, dest string, perm os.FileMode) error {
	if err := os.MkdirAll(filepath.Dir(dest), 0o755); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(filepath.Dir(dest), ".ago-restore-*")
	if err != nil {
		return err
	}
	tmpName := tmp.Name()
	defer os.Remove(tmpName)

	if err := tmp.Chmod(perm); err != nil {
		tmp.Close()
		return err
	}
	if perm.Perm()&0077 == 0 {
		if err := fileutil.RestrictToOwner(tmpName); err != nil {
			tmp.Close()
			return err
		}
	}
	in, err := os.Open(src)
	if err != nil {
		tmp.Close()
		return err
	}
	if _, err := io.Copy(tmp, in); err != nil {
		in.Close()
		tmp.Close()
		return err
	}
	if err := in.Close(); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Sync(); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	if err := fileutil.Rename(tmpName, dest); err != nil {
		return err
	}
	// Best-effort parent directory fsync for durability. Some platforms/filesystems
	// reject syncing directories, so a failure here must not make a completed restore
	// look failed after the file is already atomically renamed.
	if dir, err := os.Open(filepath.Dir(dest)); err == nil {
		_ = dir.Sync()
		_ = dir.Close()
	}
	return nil
}

func agoIsSQLiteDBPath(clean string) bool {
	name := strings.ToLower(filepath.Base(clean))
	return strings.HasSuffix(name, ".db") || strings.HasSuffix(name, ".sqlite")
}

func agoIsSQLiteRelatedPath(clean string) bool {
	name := strings.ToLower(filepath.Base(clean))
	return agoIsSQLiteDBPath(clean) || strings.HasSuffix(name, ".db-wal") || strings.HasSuffix(name, ".db-shm") || strings.HasSuffix(name, ".sqlite-wal") || strings.HasSuffix(name, ".sqlite-shm")
}

func agoValidateSQLiteDB(path string) error {
	db, err := sql.Open("sqlite", agoSQLiteURI(path, "mode=ro&immutable=1"))
	if err != nil {
		return fmt.Errorf("open sqlite: %w", err)
	}
	defer db.Close()

	var result string
	if err := db.QueryRow("PRAGMA integrity_check(1)").Scan(&result); err != nil {
		return fmt.Errorf("sqlite integrity check failed: %w", err)
	}
	if result != "ok" {
		return fmt.Errorf("sqlite integrity check failed: %s", result)
	}
	return nil
}

// ── Create backup ────────────────────────────────────────────────────────────

const (
	backupCreateMaxBodyBytes     = 64 << 10
	backupCreateMaxPasswordBytes = 1024
)

// exportVaultSecretsFn is a seam so tests can force vault export failures.
var exportVaultSecretsFn = exportVaultSecrets

// handleBackupCreate builds a .ago archive from the running instance's files
// and streams it to the client as a download.
func handleBackupCreate(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}

		var req struct {
			Password        string `json:"password"`
			IncludeVectorDB bool   `json:"include_vectordb"`
			IncludeWorkdir  bool   `json:"include_workdir"`
			IncludeDesktop  *bool  `json:"include_desktop"` // missing means true
		}
		// Never fall back to a plaintext backup because of a malformed or
		// truncated request: reject it instead.
		body, err := io.ReadAll(io.LimitReader(r.Body, backupCreateMaxBodyBytes+1))
		if err != nil {
			jsonError(w, "Invalid request body", http.StatusBadRequest)
			return
		}
		if len(body) > backupCreateMaxBodyBytes {
			jsonError(w, "Request body too large", http.StatusBadRequest)
			return
		}
		if len(bytes.TrimSpace(body)) > 0 {
			if err := json.Unmarshal(body, &req); err != nil {
				jsonError(w, "Invalid JSON request body", http.StatusBadRequest)
				return
			}
		}
		if len(req.Password) > backupCreateMaxPasswordBytes {
			jsonError(w, "Password too long", http.StatusBadRequest)
			return
		}

		backupDirs := s.restoreDirs()
		dataDir := backupDirs.DataDir
		if dataDir == "" || s.Cfg.ConfigPath == "" {
			jsonError(w, "Missing backup configuration or data directory", http.StatusInternalServerError)
			return
		}
		if !s.backup.slot.TryLock() {
			writeBackupBusy(w)
			return
		}
		defer s.backup.slot.Unlock()
		// The body is read; the build writes nothing for as long as it takes.
		_ = http.NewResponseController(w).SetReadDeadline(time.Time{})
		setBackupWriteWindow(w, backupBuildWindow)
		exported, skipped := false, 0
		defer func() { s.recordBackupExport(dataDir, exported, req.Password != "", skipped) }()

		absConfig, err := filepath.Abs(s.Cfg.ConfigPath)
		if err != nil {
			jsonError(w, "Cannot resolve backup configuration", http.StatusInternalServerError)
			return
		}
		// filepath.Abs("") would silently include the process working directory.
		for _, dir := range []*string{&backupDirs.DataDir, &backupDirs.Prompts, &backupDirs.Skills, &backupDirs.AgentSkills, &backupDirs.Tools, &backupDirs.VectorDB, &backupDirs.Workspace} {
			if *dir == "" {
				continue
			}
			*dir, err = filepath.Abs(*dir)
			if err != nil {
				jsonError(w, "Cannot resolve backup directory", http.StatusInternalServerError)
				return
			}
		}
		configRoot := filepath.Dir(absConfig)
		includeDesktop := req.IncludeDesktop == nil || *req.IncludeDesktop

		tempDir, err := newBackupOpDir(backupDirs.DataDir)
		if err != nil {
			s.Logger.Warn("[Backup] Failed to prepare temp directory", "error", err)
			jsonError(w, "Failed to stage backup archive", http.StatusInternalServerError)
			return
		}
		defer os.RemoveAll(tempDir)
		zipFile, err := os.CreateTemp(tempDir, "archive-*.ago")
		if err != nil {
			jsonError(w, "Failed to stage backup archive", http.StatusInternalServerError)
			return
		}
		defer zipFile.Close()
		if err := fileutil.RestrictToOwner(zipFile.Name()); err != nil {
			jsonError(w, "Failed to protect backup archive", http.StatusInternalServerError)
			return
		}
		zw := zip.NewWriter(zipFile)
		sqlitePaths := backupDirs.SQLite
		archive := newAgoArchive(r.Context(), s.Logger, zw, backupDirs.DataDir, sqlitePaths)
		if includeDesktop {
			archive.desktop = s.desktopOwnedFolders()
		}

		configBytes, err := os.ReadFile(absConfig)
		if err != nil {
			s.Logger.Warn("[Backup] Failed to read config", "path", absConfig, "error", err)
			jsonError(w, "Failed to read config for backup", http.StatusInternalServerError)
			return
		}
		if req.Password == "" && agoConfigContainsPlaintextSecret(configBytes) {
			jsonError(w, "Backup password required because config.yaml contains plaintext secrets", http.StatusBadRequest)
			return
		}
		if _, err := archive.addFile("config.yaml", absConfig); err != nil {
			s.Logger.Warn("[Backup] Failed to add config", "path", absConfig, "error", err)
			jsonError(w, agoBackupFailMsg("Failed to add config to backup", err), http.StatusInternalServerError)
			return
		}
		archive.contents = append(archive.contents, "config.yaml")

		// 2. prompts/ — only custom files (user-created or user-modified).
		// Files that exist in the embedded defaults and are byte-identical are
		// skipped; they come bundled with the binary so there is no need to back
		// them up.  Only new personalities or edited prompt files are included.
		absPrompts := backupDirs.Prompts
		customPromptCount := 0
		if promptInfo, err := os.Lstat(absPrompts); err == nil {
			if !promptInfo.IsDir() || promptInfo.Mode()&os.ModeSymlink != 0 {
				s.Logger.Warn("[Backup] Prompts path is not a regular directory", "path", absPrompts)
				jsonError(w, agoBackupFailMsg("Failed to add prompts to backup", err), http.StatusInternalServerError)
				return
			}
			skipBackupTemp := backupDirSkipper(backupTempRoot(backupDirs.DataDir))
			realPrompts := agoRealPath(absPrompts)
			if err := filepath.Walk(absPrompts, func(path string, info os.FileInfo, err error) error {
				if err != nil {
					return fmt.Errorf("walk prompts %s: %w", path, err)
				}
				if info.IsDir() && skipBackupTemp(path, info) {
					return filepath.SkipDir
				}
				rel, _ := filepath.Rel(absPrompts, path)
				if info.IsDir() && rel != "." && restorepending.IsReservedPath("prompts/"+filepath.ToSlash(rel)) {
					return filepath.SkipDir
				}
				if !info.Mode().IsRegular() || archive.desktop.has(filepath.Join(realPrompts, rel)) {
					return nil
				}
				embedPath := filepath.ToSlash(rel)

				if embedBytes, err := fs.ReadFile(promptsembed.FS, embedPath); err == nil && info.Size() == int64(len(embedBytes)) {
					diskBytes, err := os.ReadFile(path)
					if err != nil {
						return fmt.Errorf("read prompt %s: %w", path, err)
					}
					if bytes.Equal(diskBytes, embedBytes) {
						return nil
					}
				}

				// Include: either not in embed (user-created) or content differs (user-modified)
				added, err := archive.addFile("prompts/"+embedPath, path)
				if err != nil {
					return err
				}
				if added {
					customPromptCount++
				}
				return nil
			}); err != nil {
				s.Logger.Warn("[Backup] Failed to add prompts", "path", absPrompts, "error", err)
				jsonError(w, agoBackupFailMsg("Failed to add prompts to backup", err), http.StatusInternalServerError)
				return
			}
		} else if !os.IsNotExist(err) {
			s.Logger.Warn("[Backup] Failed to stat prompts directory", "path", absPrompts, "error", err)
			jsonError(w, agoBackupFailMsg("Failed to add prompts to backup", err), http.StatusInternalServerError)
			return
		}
		if customPromptCount > 0 {
			archive.contents = append(archive.contents, fmt.Sprintf("prompts/ (custom only, %d file(s))", customPromptCount))
		}

		// 3. Curated runtime files
		//
		// Deliberately NOT backed up (re-downloadable, derived, or machine identity):
		//   - data/tsnet (Tailscale node state): the node identity must not be cloned
		//     to another machine; the restored install re-registers instead.
		//   - data/whatsapp (WhatsApp linked-device keys): a restored copy would clone
		//     the linked device; the owner relinks after a restore.
		//   - downloads, piper voices, models and caches: re-downloadable.
		//   - workspace_search.db and similar derived indexes: rebuilt from files.
		//   - Flow pre-restore.db/restored.db: private offline restore staging,
		//     recovered separately from encrypted purge/pre-restore backups.
		// SQLite stores are listed in config.SQLiteDatabasePaths (exclusions are
		// documented and guarded by internal/audit TestSQLiteOpensAreBackedUpOrExcluded).
		absData := backupDirs.DataDir
		dataFiles := []string{
			"chat_history.json", "state.json", "graph.json",
			"crontab.json", "current_plan.md", "character_journal.md",
			"budget.json", "tokens.json", "webhooks.json", "webhook_log.json",
			"background_tasks.json", "missions_v2.json", "missions_v2_queue.json",
			"heartbeat_state.json", "embeddings_reset_pending.json",
			"core_memory.md", "github_trust.json",
			"speech_lab/deployment.json",
		}
		for _, fname := range dataFiles {
			if _, err := archive.addFile("data/"+fname, filepath.Join(absData, fname)); err != nil {
				s.Logger.Warn("[Backup] Failed to add runtime file", "file", fname, "error", err)
				jsonError(w, agoBackupFailMsg("Failed to add runtime files to backup", err), http.StatusInternalServerError)
				return
			}
		}
		archive.contents = append(archive.contents, "data/ (runtime files)")

		// Generated user documents (Virtual Desktop Documents, send_document output).
		absDocuments := filepath.Join(absData, "documents")
		archive.skipOversized = true
		docsAdded, docsErr := archive.addDir("data/documents/", absDocuments)
		archive.skipOversized = false
		if len(archive.oversized) > 0 {
			archive.contents = append(archive.contents, fmt.Sprintf("data/documents/ (%d Datei(en) über %d MiB übersprungen)", len(archive.oversized), agoMaxBackupEntrySize>>20))
		}
		if added, err := docsAdded, docsErr; err != nil {
			s.Logger.Warn("[Backup] Failed to add documents", "path", absDocuments, "error", err)
			jsonError(w, agoBackupFailMsg("Failed to add documents to backup", err), http.StatusInternalServerError)
			return
		} else if added > 0 {
			archive.contents = append(archive.contents, "data/documents/")
		}

		// 4. FindIt and SQLite databases + sidecars
		sqliteStagingDir := filepath.Join(tempDir, "sqlite")
		if err := os.Mkdir(sqliteStagingDir, 0o700); err != nil {
			jsonError(w, "Failed to prepare SQLite backup staging area", http.StatusInternalServerError)
			return
		}
		if err := fileutil.RestrictToOwner(sqliteStagingDir); err != nil {
			jsonError(w, "Failed to protect backup staging area", http.StatusInternalServerError)
			return
		}
		if failure := archive.addFindItData(s, sqlitePaths, sqliteStagingDir); failure != nil {
			jsonError(w, failure.msg, failure.status)
			return
		}
		databases, failure := archive.addSQLiteDatabases(s, backupDirs, configRoot, sqliteStagingDir)
		if failure != nil {
			jsonError(w, failure.msg, failure.status)
			return
		}
		archive.desktop.addProjects(r.Context(), archive, s)

		// 5. VectorDB (optional — can be large)
		if req.IncludeVectorDB {
			absVDB := backupDirs.VectorDB
			added, err := archive.addDir("data/vectordb/", absVDB, "documents.sqlite")
			if err != nil {
				s.Logger.Warn("[Backup] Failed to add VectorDB", "path", absVDB, "error", err)
				jsonError(w, agoBackupFailMsg("Failed to add VectorDB files to backup", err), http.StatusInternalServerError)
				return
			}
			if added > 0 {
				archive.contents = append(archive.contents, "data/vectordb/")
			}
		}

		// 6. Skills (exclude OAuth credentials)
		absSkills := backupDirs.Skills
		if added, err := archive.addDir("agent_workspace/skills/", absSkills,
			"client_secret.json", "client_secrets.json", "token.json"); err != nil {
			s.Logger.Warn("[Backup] Failed to add skills", "path", absSkills, "error", err)
			jsonError(w, agoBackupFailMsg("Failed to add skills to backup", err), http.StatusInternalServerError)
			return
		} else if added > 0 {
			archive.contents = append(archive.contents, "agent_workspace/skills/")
		}

		// 6b. Agent skills (installed/generated Agent Skills; exclude OAuth credentials)
		absAgentSkills := backupDirs.AgentSkills
		if absAgentSkills != "" {
			if added, err := archive.addDir("agent_workspace/agent_skills/", absAgentSkills,
				"client_secret.json", "client_secrets.json", "token.json"); err != nil {
				s.Logger.Warn("[Backup] Failed to add agent skills", "path", absAgentSkills, "error", err)
				jsonError(w, agoBackupFailMsg("Failed to add agent skills to backup", err), http.StatusInternalServerError)
				return
			} else if added > 0 {
				archive.contents = append(archive.contents, "agent_workspace/agent_skills/")
			}
		}

		// 7. Tools
		absTools := backupDirs.Tools
		if added, err := archive.addDir("agent_workspace/tools/", absTools); err != nil {
			s.Logger.Warn("[Backup] Failed to add tools", "path", absTools, "error", err)
			jsonError(w, agoBackupFailMsg("Failed to add tools to backup", err), http.StatusInternalServerError)
			return
		} else if added > 0 {
			archive.contents = append(archive.contents, "agent_workspace/tools/")
		}

		// 8. Workdir (optional — excludes images sub-dir to keep size manageable)
		if req.IncludeWorkdir {
			absWorkdir := backupDirs.Workspace
			added, err := archive.addDir("agent_workspace/workdir/", absWorkdir, "/images/", "/attachments/")
			if err != nil {
				s.Logger.Warn("[Backup] Failed to add workdir", "path", absWorkdir, "error", err)
				jsonError(w, agoBackupFailMsg("Failed to add workdir files to backup", err), http.StatusInternalServerError)
				return
			}
			if added > 0 {
				archive.contents = append(archive.contents, "agent_workspace/workdir/")
			}
		}

		// 9. Vault secrets (only when a password is set — never in plain-text backups)
		vaultIncluded, tokenStoreIncluded, failure := archive.addSecrets(s, req.Password)
		if failure != nil {
			jsonError(w, failure.msg, failure.status)
			return
		}

		// 10. Desktop files and app projects, last: they get what is left of the size limit.
		var report desktopbackup.Report
		for _, sk := range databases.skipped {
			report.Skip(sk.Path, sk.Reason, sk.Size)
		}
		for _, sk := range archive.oversized {
			report.Skip(sk.Path, sk.Reason, sk.Size)
		}
		if includeDesktop {
			desktopReport, failure := archive.addDesktop(s, req.Password, tempDir)
			if failure != nil {
				jsonError(w, failure.msg, failure.status)
				return
			}
			report = agoMergeReports(report, desktopReport)
		}
		missing := agoSkippedTotal(report)

		// 11. Write manifest
		hostname, _ := os.Hostname()
		manifest := agoManifest{
			MemoryConsistency: databases.memoryConsistency,
			Version:           "1",
			CreatedAt:         time.Now().UTC().Format(time.RFC3339),
			Hostname:          hostname,
			Contents:          archive.contents,
			VaultIncluded:     vaultIncluded,
			AppVersion:        readInstalledVersion(appInstallDir(s)),
			DBUserVersions:    databases.userVersions,
			Skipped:           agoManifestSkipped(report),
		}
		if mw, err := zw.Create("manifest.json"); err == nil {
			if err := json.NewEncoder(mw).Encode(manifest); err != nil {
				s.Logger.Error("[Backup] Failed to write manifest", "error", err)
				jsonError(w, "Failed to create backup manifest", http.StatusInternalServerError)
				return
			}
		} else {
			s.Logger.Error("[Backup] Failed to create manifest entry", "error", err)
			jsonError(w, "Failed to create backup manifest", http.StatusInternalServerError)
			return
		}

		if err := zw.Close(); err != nil {
			s.Logger.Error("[Backup] Failed to finalize ZIP", "error", err)
			jsonError(w, "Failed to create backup archive", http.StatusInternalServerError)
			return
		}

		info, err := zipFile.Stat()
		if err != nil {
			jsonError(w, "Failed to read backup archive size", http.StatusInternalServerError)
			return
		}
		if _, err := zipFile.Seek(0, io.SeekStart); err != nil {
			jsonError(w, "Failed to read backup archive", http.StatusInternalServerError)
			return
		}
		filename := fmt.Sprintf("aurago_backup_%s.ago", time.Now().Format("20060102_150405"))

		outputSize := info.Size()
		if req.Password != "" {
			if outputSize > agoMaxUploadSize {
				s.Logger.Error("[Backup] Encryption failed", "error", "invalid backup archive size")
				jsonError(w, "Encryption failed", http.StatusInternalServerError)
				return
			}
			outputSize = agoEncryptedSize(outputSize)
		}
		// 10 min plus the size at 256 KiB/s, at most 4 h.
		setBackupWriteWindow(w, chibiArtifactWriteWindow(outputSize))

		w.Header().Set("Content-Type", "application/octet-stream")
		w.Header().Set("Content-Disposition", `attachment; filename="`+filename+`"`)
		w.Header().Set("Content-Length", fmt.Sprintf("%d", outputSize))
		if missing > 0 {
			w.Header().Set("X-AuraGo-Backup-Skipped", fmt.Sprintf("%d", missing))
		}
		w.Header().Set("X-AuraGo-Backup-Report", s.keepBackupReport(report))
		if req.Password != "" {
			err = agoEncryptStream(w, zipFile, req.Password)
		} else {
			_, err = io.Copy(w, zipFile)
		}
		if err != nil {
			s.Logger.Warn("[Backup] Failed to write response", "error", err)
			return
		}
		exported, skipped = true, missing

		s.Logger.Info("[Backup] Backup created",
			"filename", filename,
			"size_bytes", outputSize,
			"encrypted", req.Password != "", "vault_included", vaultIncluded, "token_store_included", tokenStoreIncluded, "vectordb", req.IncludeVectorDB,
			"workdir", req.IncludeWorkdir, "desktop", includeDesktop, "left_out", missing)
	}
}

// ── Import backup ────────────────────────────────────────────────────────────

// handleBackupImport restores files from a .ago archive into the running instance.
func handleBackupImport(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}

		if !s.backup.slot.TryLock() {
			writeBackupBusy(w)
			return
		}
		defer s.backup.slot.Unlock()
		tempDir, err := newBackupOpDir(s.backupDataDir())
		if err != nil {
			s.Logger.Warn("[Backup] Failed to prepare temp directory", "error", err)
			jsonError(w, "Failed to prepare restore staging area", http.StatusInternalServerError)
			return
		}
		defer os.RemoveAll(tempDir)

		if r.ContentLength > 0 && !agoHasSpace(w, tempDir, r.ContentLength+backupImportMargin) {
			return
		}

		// Multipart form — allow up to the archive extraction limit plus encryption/header overhead.
		upload, err := s.receiveBackupUpload(w, r, tempDir)
		if err != nil {
			s.Logger.Warn("[Backup] Invalid import form", "error", err)
			var tooLarge *http.MaxBytesError
			switch {
			case errors.As(err, &tooLarge):
				jsonError(w, "Die Backup-Datei ist zu groß.", http.StatusRequestEntityTooLarge)
			case errors.Is(err, errBackupUploadStore):
				jsonError(w, "Failed to stage restore files", http.StatusInternalServerError)
			default:
				jsonError(w, "Invalid backup upload", http.StatusBadRequest)
			}
			return
		}
		if upload.file == nil {
			jsonError(w, "No file uploaded", http.StatusBadRequest)
			return
		}
		file := upload.file
		defer file.Close()

		if !strings.HasSuffix(strings.ToLower(upload.filename), ".ago") {
			jsonError(w, "File must have .ago extension", http.StatusBadRequest)
			return
		}

		password := upload.password

		var magic [4]byte
		if _, err := file.ReadAt(magic[:], 0); err != nil && !errors.Is(err, io.EOF) {
			s.Logger.Warn("[Backup] Failed to read import upload", "filename", upload.filename, "error", err)
			jsonError(w, "Failed to read uploaded backup", http.StatusBadRequest)
			return
		}

		// Detect and handle encryption
		var archive io.ReaderAt = file
		archiveSize := upload.size
		if string(magic[:]) == agoMagic || string(magic[:]) == ago2Magic {
			if password == "" {
				// Special case: tell UI that a password is required
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusBadRequest)
				json.NewEncoder(w).Encode(map[string]string{
					"error":   "password_required",
					"message": "Diese Backup-Datei ist verschlüsselt. Bitte Passwort eingeben.",
				})
				return
			}
			decryptionFailed := func(err error) {
				s.Logger.Warn("[Backup] Backup decryption failed", "filename", upload.filename, "error", err)
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusBadRequest)
				json.NewEncoder(w).Encode(map[string]string{
					"error":   "decryption_failed",
					"message": "Invalid backup password or corrupted encrypted backup file.",
				})
			}
			if string(magic[:]) == ago2Magic {
				if !agoHasSpace(w, tempDir, upload.size+backupImportMargin) {
					return
				}
				plain, err := agoDecryptToFile(file, upload.size, password, tempDir)
				if errors.Is(err, errAGODecrypt) {
					decryptionFailed(err)
					return
				}
				var info os.FileInfo
				if err == nil {
					defer plain.Close()
					info, err = plain.Stat()
				}
				if err != nil {
					s.Logger.Warn("[Backup] Failed to stage decrypted backup", "error", err)
					jsonError(w, "Failed to stage restore files", http.StatusInternalServerError)
					return
				}
				archive, archiveSize = plain, info.Size()
			} else {
				if upload.size > agoeMaxSize {
					jsonError(w, "Die Backup-Datei ist zu groß.", http.StatusRequestEntityTooLarge)
					return
				}
				zipData, err := decryptAGOReader(file, upload.size, password)
				if err != nil {
					decryptionFailed(err)
					return
				}
				archive, archiveSize = bytes.NewReader(zipData), int64(len(zipData))
			}
		}

		// Open as ZIP
		zr, err := zip.NewReader(archive, archiveSize)
		if err != nil {
			s.Logger.Warn("[Backup] Invalid backup archive", "filename", upload.filename, "error", err)
			jsonError(w, "Invalid backup archive", http.StatusBadRequest)
			return
		}

		// Restore relative to the configured instance root, not the process CWD.
		configRoot, err := agoArchiveBaseDir(filepath.Dir(s.Cfg.ConfigPath))
		if err != nil {
			jsonError(w, "Cannot determine restore root", http.StatusInternalServerError)
			return
		}

		files, desktopFiles := agoSplitDesktop(zr.File)
		desktopBytes, payloadBytes, desktopOK := agoDesktopSizes(desktopFiles)
		if len(files) > agoMaxArchiveEntries || len(desktopFiles) > agoMaxArchiveEntries {
			jsonError(w, "Backup archive contains too many entries", http.StatusBadRequest)
			return
		}

		var vaultEncData []byte // vault_secrets.enc bytes, if present
		var tokenStoreEncData []byte
		var backupManifest *agoManifest
		var importEntries []agoImportEntry
		if !desktopOK {
			jsonError(w, "Backup archive exceeds maximum size", http.StatusBadRequest)
			return
		}
		totalBytes := desktopBytes
		restoreDirs := s.restoreDirs()
		backupDataDir := s.backupDataDir()
		restoreDestinations := make(map[string]bool)
		for _, f := range files {
			clean := filepath.Clean(filepath.FromSlash(f.Name))
			if clean == "." {
				continue
			}
			if strings.HasPrefix(clean, "..") || filepath.IsAbs(clean) {
				s.Logger.Warn("[Backup] Unsafe path in archive", "path", f.Name)
				jsonError(w, "Backup archive contains unsafe paths", http.StatusBadRequest)
				return
			}
			if f.Mode()&os.ModeSymlink != 0 {
				s.Logger.Warn("[Backup] Symlink entry rejected", "path", f.Name)
				jsonError(w, "Backup archive contains unsupported symlink entries", http.StatusBadRequest)
				return
			}
			if f.CompressedSize64 > 0 && f.UncompressedSize64 > 0 {
				ratio := f.UncompressedSize64 / f.CompressedSize64
				if ratio > agoMaxCompressionRatio {
					s.Logger.Warn("[Backup] Suspicious compression ratio", "path", f.Name, "ratio", ratio)
					jsonError(w, "Backup archive looks corrupted or malicious", http.StatusBadRequest)
					return
				}
			}
			if f.UncompressedSize64 > uint64(agoMaxExtractSize) {
				jsonError(w, "Backup archive exceeds maximum size", http.StatusBadRequest)
				return
			}
			totalBytes += int64(f.UncompressedSize64)
			if totalBytes > agoMaxExtractSize {
				jsonError(w, "Backup archive exceeds maximum size", http.StatusBadRequest)
				return
			}

			// Archives made on Linux after a restore hold empty lock files; publishing one over a held lock would fail.
			if !f.FileInfo().IsDir() && desktopbackup.IsDataLock(filepath.Base(clean)) {
				continue
			}

			// vault_secrets.enc is never written to disk — handled separately below.
			if clean == "vault_secrets.enc" {
				rc, err := f.Open()
				if err != nil {
					jsonError(w, "Failed to read vault secrets from backup", http.StatusBadRequest)
					return
				}
				vaultEncData, err = io.ReadAll(io.LimitReader(rc, 8<<20))
				rc.Close()
				if err != nil {
					jsonError(w, "Failed to read vault secrets from backup", http.StatusBadRequest)
					return
				}
				continue
			}
			if clean == "token_store.enc" {
				rc, err := f.Open()
				if err != nil {
					jsonError(w, "Failed to read token store from backup", http.StatusBadRequest)
					return
				}
				tokenStoreEncData, err = io.ReadAll(io.LimitReader(rc, 8<<20))
				rc.Close()
				if err != nil {
					jsonError(w, "Failed to read token store from backup", http.StatusBadRequest)
					return
				}
				continue
			}

			// manifest.json — read for schema version check, skip file-system restore.
			if clean == "manifest.json" {
				rc, err := f.Open()
				if err != nil {
					jsonError(w, "Failed to read backup manifest", http.StatusBadRequest)
					return
				}
				var m agoManifest
				jsonErr := json.NewDecoder(io.LimitReader(rc, 1<<20)).Decode(&m)
				rc.Close()
				if jsonErr != nil {
					s.Logger.Warn("[Backup] Corrupt backup manifest", "error", jsonErr)
					jsonError(w, "Das Backup-Manifest ist beschädigt.", http.StatusBadRequest)
					return
				}
				backupManifest = &m
				continue
			}

			if !agoIsAllowedRestorePath(clean) || restorepending.IsReservedPath(clean) {
				s.Logger.Warn("[Backup] Unsupported restore path in archive", "path", f.Name)
				jsonError(w, "Backup archive contains unsupported restore paths", http.StatusBadRequest)
				return
			}

			// Prefixes with a configured directory (prompts, skills, tools, workdir,
			// vector database) go where the ACTIVE config reads them, never where
			// the archive's own config.yaml would point.
			destinationRoot, relDest, mapped, err := restoreDirs.MapPath(configRoot, filepath.ToSlash(clean))
			var destPath string
			if err == nil {
				destPath, err = agoSafeDestination(destinationRoot, filepath.FromSlash(relDest))
			}
			if err == nil && mapped {
				if info, statErr := os.Lstat(destinationRoot); statErr == nil && info.Mode()&os.ModeSymlink != 0 {
					err = fmt.Errorf("restore root %s is a symlink", destinationRoot)
				}
			}
			if err == nil && agoIsBackupTempTarget(clean, destPath, backupDataDir) {
				s.Logger.Warn("[Backup] Unsupported restore path in archive", "path", f.Name)
				jsonError(w, "Backup archive contains unsupported restore paths", http.StatusBadRequest)
				return
			}
			if err != nil {
				s.Logger.Warn("[Backup] Illegal path in archive", "path", f.Name, "error", err)
				jsonError(w, "Backup archive contains unsafe paths", http.StatusBadRequest)
				return
			}
			if err := agoEnsureSafePath(destinationRoot, destPath, f.FileInfo().IsDir()); err != nil {
				s.Logger.Warn("[Backup] Unsafe restore destination", "path", f.Name, "error", err)
				jsonError(w, "Restore target path is unsafe", http.StatusBadRequest)
				return
			}
			destKey := restoreDestinationKey(destPath)
			if restoreDestinations[destKey] || (strings.HasPrefix(filepath.ToSlash(clean), config.SQLiteArchivePrefix) && f.FileInfo().IsDir()) {
				jsonError(w, "Backup archive contains conflicting restore entries", http.StatusBadRequest)
				return
			}
			restoreDestinations[destKey] = true
			importEntries = append(importEntries, agoImportEntry{
				file:    f,
				clean:   clean,
				dest:    destPath,
				isDir:   f.FileInfo().IsDir(),
				mode:    f.Mode().Perm(),
				zipPath: f.Name,
			})
		}

		// Folder settings of a foreign config.yaml must not point AuraGo away from where the files go.
		pins := s.agoPinWorkspace(agoStagedConfigData(importEntries), configRoot, importEntries)
		if !agoHasSpace(w, configRoot, totalBytes-desktopBytes+payloadBytes+backupImportMargin) {
			return
		}

		stagingRoot, err := os.MkdirTemp(configRoot, ".ago-import-*")
		if err != nil {
			jsonError(w, "Failed to prepare restore staging area", http.StatusInternalServerError)
			return
		}
		defer os.RemoveAll(stagingRoot)
		if err := fileutil.RestrictToOwner(stagingRoot); err != nil {
			jsonError(w, "Failed to protect restore staging area", http.StatusInternalServerError)
			return
		}

		for i := range importEntries {
			entry := &importEntries[i]
			entry.stage = filepath.Join(stagingRoot, entry.clean)
			if entry.isDir {
				if err := os.MkdirAll(entry.stage, 0o755); err != nil {
					s.Logger.Warn("[Backup] Failed to stage directory", "path", entry.zipPath, "error", err)
					jsonError(w, "Failed to stage restore files", http.StatusInternalServerError)
					return
				}
				continue
			}
			if err := os.MkdirAll(filepath.Dir(entry.stage), 0o755); err != nil {
				s.Logger.Warn("[Backup] Failed to stage file parent", "path", entry.zipPath, "error", err)
				jsonError(w, "Failed to stage restore files", http.StatusInternalServerError)
				return
			}
			rc, err := entry.file.Open()
			if err != nil {
				s.Logger.Warn("[Backup] Failed to open archive entry", "path", entry.zipPath, "error", err)
				jsonError(w, "Failed to read backup archive", http.StatusBadRequest)
				return
			}
			data, readErr := io.ReadAll(io.LimitReader(rc, int64(entry.file.UncompressedSize64)+1))
			rc.Close()
			if readErr != nil {
				s.Logger.Warn("[Backup] Failed to read archive entry", "path", entry.zipPath, "error", readErr)
				jsonError(w, "Failed to read backup archive", http.StatusBadRequest)
				return
			}
			if uint64(len(data)) > entry.file.UncompressedSize64 {
				s.Logger.Warn("[Backup] Entry exceeded declared size", "path", entry.zipPath)
				jsonError(w, "Backup archive is inconsistent", http.StatusBadRequest)
				return
			}
			perm := entry.mode
			if agoIsSQLiteRelatedPath(entry.clean) {
				perm = 0o600
			}
			if perm == 0 {
				perm = 0o644
			}
			if err := config.WriteFileAtomic(entry.stage, data, perm); err != nil {
				s.Logger.Warn("[Backup] Failed to stage file", "path", entry.zipPath, "error", err)
				jsonError(w, "Failed to stage restore files", http.StatusInternalServerError)
				return
			}
		}

		var payload *restorepending.DesktopPayload
		var desktopAnswer *agoDesktopImport
		var desktopApps desktoprestore.AppChanges
		if len(desktopFiles) > 0 {
			var ok bool
			if payload, desktopAnswer, desktopApps, ok = s.stageDesktop(r.Context(), w, stagingRoot, desktopFiles); !ok {
				return
			}
		}

		for _, entry := range importEntries {
			if entry.isDir || !agoIsSQLiteDBPath(entry.clean) {
				continue
			}
			if err := agoValidateSQLiteDB(entry.stage); err != nil {
				s.Logger.Warn("[Backup] SQLite integrity check failed", "path", entry.zipPath, "error", err)
				jsonError(w, "Backup contains a corrupted SQLite database", http.StatusBadRequest)
				return
			}
		}

		if err := agoApplyPins(importEntries, pins); err != nil {
			s.Logger.Warn("[Backup] Could not retain local folders", "error", err)
			jsonError(w, "Backup configuration cannot retain local folders", http.StatusBadRequest)
			return
		}

		if err := agoKeepMappedSQLiteLocations(importEntries, restoreDirs); err != nil {
			s.Logger.Warn("[Backup] Could not retain local SQLite paths", "error", err)
			jsonError(w, "Backup configuration cannot retain local SQLite paths", http.StatusBadRequest)
			return
		}

		// Version check: a backup that is newer than the running binary cannot be
		// migrated down and is rejected; older ones are migrated at start.
		var warnings []string
		if backupManifest == nil {
			warnings = append(warnings, "Das Backup enthält kein Manifest (älteres Backup); die Version konnte nicht geprüft werden.")
		} else if backupManifest.AppVersion != "" {
			switch agoCompareAppVersions(backupManifest.AppVersion, readInstalledVersion(appInstallDir(s))) {
			case 1:
				s.Logger.Warn("[Backup] Backup is newer than this AuraGo version", "backup_version", backupManifest.AppVersion)
				jsonError(w, "Das Backup stammt von einer neueren AuraGo-Version ("+backupManifest.AppVersion+"). Bitte AuraGo zuerst aktualisieren.", http.StatusBadRequest)
				return
			case agoVersionUnknown:
				warnings = append(warnings, "Die AuraGo-Version des Backups ("+backupManifest.AppVersion+") konnte nicht mit der installierten Version verglichen werden.")
			}
		}
		if backupManifest != nil {
			for _, sk := range backupManifest.Skipped {
				warnings = append(warnings, "Das Backup ist unvollständig: "+sk)
			}
		}
		olderDBs, newerDBs := agoCheckBackupDBVersions(importEntries)
		if len(newerDBs) > 0 {
			s.Logger.Warn("[Backup] Backup is newer than this AuraGo version", "databases", newerDBs)
			jsonError(w, "Das Backup stammt von einer neueren AuraGo-Version (Datenbanken: "+agoJoinLabels(newerDBs)+"). Bitte AuraGo zuerst aktualisieren.", http.StatusBadRequest)
			return
		}
		if len(olderDBs) > 0 {
			warnings = append(warnings, "Das Backup stammt von einer älteren AuraGo-Version; die Datenbanken werden beim Neustart migriert: "+agoJoinLabels(olderDBs))
		}

		// Token store: re-encrypt with the local vault key and stage it next to the
		// other files. It is NOT written live, because the running process could
		// overwrite it again before the restart.
		tokensRestored := 0
		tokenErr := ""
		var tokensForSummary []security.Token
		if len(tokenStoreEncData) > 0 && password != "" && s.Vault != nil {
			const tokenRel = "data/tokens.json"
			n, err := importTokenStore(s.Vault, tokenStoreEncData, password, restorepending.StageFilePath(stagingRoot, tokenRel))
			if err != nil {
				s.Logger.Warn("[Backup] Token store import failed", "error", err)
				tokenErr = err.Error()
				warnings = append(warnings, "Token-Import fehlgeschlagen: "+err.Error())
			} else {
				tokensRestored = n
				stagedTokens, readErr := readTokenFile(s.Vault, restorepending.StageFilePath(stagingRoot, tokenRel))
				if readErr != nil {
					s.Logger.Warn("[Backup] Staged token store unreadable", "error", readErr)
					jsonError(w, "Der Token-Speicher des Backups ist unlesbar.", http.StatusBadRequest)
					return
				}
				if scopeErr := validateRestoredTokenScopes(stagedTokens); scopeErr != nil {
					s.Logger.Warn("[Backup] Token store with unknown scopes rejected", "error", scopeErr)
					jsonError(w, "Das Backup enthält API-Token mit unbekannten Berechtigungen und wurde abgelehnt: "+scopeErr.Error(), http.StatusBadRequest)
					return
				}
				tokensForSummary = stagedTokens
				found := false
				for _, entry := range importEntries {
					if filepath.ToSlash(entry.clean) == tokenRel {
						found = true
						break
					}
				}
				if !found {
					importEntries = append(importEntries, agoImportEntry{
						clean: filepath.FromSlash(tokenRel),
						dest:  filepath.Join(configRoot, "data", "tokens.json"),
						mode:  0o600,
					})
				}
			}
		}

		// Vault secrets: decrypt with the backup password and stage them,
		// re-encrypted with the local vault key. They are merged into the vault at
		// the next start, only if the file restore was applied as well.
		vaultRestored := 0
		vaultErr := ""
		var warningCodes []string
		var stagedVaultData map[string]string
		if payload == nil && agoBringsProjects(importEntries, restoreDirs.SQLite) {
			warningCodes = append(warningCodes, "desktop_files_missing")
		}
		if len(vaultEncData) > 0 && password != "" && s.Vault != nil {
			stagedSecrets, skippedFlowKeys, err := stageVaultSecretsMap(s.Vault, vaultEncData, password, restorepending.StagedVaultPath(stagingRoot), restoreHasFlowsDatabase(s.Cfg, importEntries), restoreContainsFlowsDatabase(importEntries))
			if errors.Is(err, errFlowKeyPairingRequired) {
				jsonError(w, "flow_key_pairing_required", http.StatusBadRequest)
				return
			}
			if err != nil {
				s.Logger.Warn("[Backup] Vault secrets staging failed", "error", err)
				vaultErr = err.Error()
				warnings = append(warnings, "Vault-Import fehlgeschlagen: "+err.Error())
			} else {
				if skippedFlowKeys {
					warningCodes = append(warningCodes, "flow_keys_skipped")
				}
				vaultRestored = len(stagedSecrets)
				stagedVaultData = stagedSecrets
			}
		}

		// Security summary: what would a foreign backup change about access?
		securityChanges := s.agoComputeSecurityChanges(importEntries, stagedVaultData, tokensForSummary, filepath.Join(filepath.Dir(s.Cfg.ConfigPath), "data", "tokens.json"))
		agoAddDesktopApps(securityChanges, desktopApps)
		if securityChanges.Empty() {
			securityChanges = nil
		}

		// Publish the validated staging tree as the single pending restore. The
		// files are applied at the next start, before any database is opened.
		pendingEntries := make([]restorepending.Entry, 0, len(importEntries))
		staged := 0
		for _, entry := range importEntries {
			perm := entry.mode
			if agoIsSQLiteRelatedPath(entry.clean) {
				perm = 0o600
			}
			var pinnedDestination string
			if strings.HasPrefix(filepath.ToSlash(entry.clean), config.SQLiteArchivePrefix) {
				pinnedDestination = entry.dest
			}
			pendingEntries = append(pendingEntries, restorepending.Entry{
				Clean:             filepath.ToSlash(entry.clean),
				Dir:               entry.isDir,
				Mode:              uint32(perm),
				SQLite:            agoIsSQLiteRelatedPath(entry.clean),
				PinnedDestination: pinnedDestination,
			})
			if !entry.isDir {
				staged++
			}
		}
		s.CfgSaveMu.Lock()
		defer s.CfgSaveMu.Unlock()
		s.clearWebAuthnTransactions()
		restoreID, err := restorepending.StageWithChanges(configRoot, stagingRoot, pendingEntries, securityChanges, payload)
		if err != nil {
			s.Logger.Error("[Backup] Failed to store pending restore", "error", err)
			jsonError(w, "Wiederherstellung konnte nicht vorgemerkt werden.", http.StatusInternalServerError)
			return
		}

		s.Logger.Info("[Backup] Import staged", "id", restoreID, "staged", staged, "vault_secrets", vaultRestored, "tokens", tokensRestored)

		msg := fmt.Sprintf("%d Dateien für die Wiederherstellung vorgemerkt.", staged)
		if desktopAnswer != nil {
			msg += fmt.Sprintf(" %d Desktop-Dateien vorgemerkt.", desktopAnswer.Files)
		}
		if vaultRestored > 0 {
			msg += fmt.Sprintf(" %d Vault-Secrets vorgemerkt.", vaultRestored)
		}
		if vaultErr != "" {
			msg += " Vault-Import fehlgeschlagen."
		}
		if tokensRestored > 0 {
			msg += fmt.Sprintf(" %d API-Token-Datensätze vorgemerkt.", tokensRestored)
		}
		if tokenErr != "" {
			msg += " Token-Import fehlgeschlagen."
		}
		awaiting := !securityChanges.Empty()
		if awaiting {
			msg += " Die Wiederherstellung enthält sicherheitsrelevante Änderungen und wird erst nach ausdrücklicher Bestätigung beim nächsten Start angewendet; bis dahin ändert sich nichts."
		} else {
			msg += " Dateien, Vault-Secrets und API-Token werden erst beim nächsten Start von AuraGo angewendet (Neustart erforderlich); bis dahin ändert sich nichts."
		}

		status := "ok"
		if vaultErr != "" || tokenErr != "" || len(warningCodes) > 0 {
			status = "partial"
		}
		if warnings == nil {
			warnings = []string{}
		}
		w.Header().Set("Content-Type", "application/json")
		answer := map[string]interface{}{
			"warning_codes":         warningCodes,
			"status":                status,
			"pending_restore":       true,
			"restart_required":      !awaiting,
			"restore_id":            restoreID,
			"awaiting_confirmation": awaiting,
			"security_changes":      securityChanges,
			"staged":                staged,
			"vault_restored":        vaultRestored,
			"tokens_restored":       tokensRestored,
			"warnings":              warnings,
			"message":               msg,
		}
		if desktopAnswer != nil {
			answer["desktop"] = desktopAnswer
		}
		_ = json.NewEncoder(w).Encode(answer)
	}
}
