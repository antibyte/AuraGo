package server

// Backup & Restore — creates/imports .ago archives (ZIP-based, optionally AES-256-GCM encrypted).
//
// .ago file format:
//   Plain (no password):    standard ZIP file, rename to .zip to inspect.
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
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"maps"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"aurago/internal/config"
	"aurago/internal/desktopstore"
	"aurago/internal/fileutil"
	"aurago/internal/mailer"
	"aurago/internal/memory"
	"aurago/internal/restorepending"
	"aurago/internal/security"
	promptsembed "aurago/prompts"

	"golang.org/x/crypto/argon2"
	_ "modernc.org/sqlite"
)

const agoMagic = "AGOE"

const (
	agoMaxExtractSize      int64  = 1 << 30
	agoMaxUploadSize       int64  = agoMaxExtractSize + (64 << 20)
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
	// Skipped lists data that could not be included (for example a database
	// outside the config root), so an incomplete backup is visible.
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

func encryptAGO(zipData []byte, password string) ([]byte, error) {
	return encryptAGOReader(bytes.NewReader(zipData), int64(len(zipData)), password)
}

func encryptAGOReader(reader io.Reader, size int64, password string) ([]byte, error) {
	if size < 0 || size > agoMaxUploadSize {
		return nil, fmt.Errorf("invalid backup archive size")
	}
	salt := make([]byte, agoSaltSize)
	if _, err := rand.Read(salt); err != nil {
		return nil, err
	}
	key := deriveBackupKey(password, salt)
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	nonce := make([]byte, gcm.NonceSize()) // 12 bytes
	if _, err := rand.Read(nonce); err != nil {
		return nil, err
	}
	headerSize := len(agoMagic) + 1 + len(salt) + len(nonce)
	out := make([]byte, headerSize+int(size)+gcm.Overhead())
	copy(out, agoMagic)
	out[len(agoMagic)] = agoKDFArgon2ID
	copy(out[len(agoMagic)+1:], salt)
	copy(out[len(agoMagic)+1+len(salt):], nonce)
	plaintext := out[headerSize : headerSize+int(size)]
	if _, err := io.ReadFull(reader, plaintext); err != nil {
		return nil, fmt.Errorf("read backup archive: %w", err)
	}
	return gcm.Seal(out[:headerSize], nonce, plaintext, nil), nil
}

func decryptAGO(data []byte, password string) ([]byte, error) {
	return decryptAGOReader(bytes.NewReader(data), int64(len(data)), password)
}

func decryptAGOReader(reader io.ReaderAt, size int64, password string) ([]byte, error) {
	if size < 4 || size > agoMaxUploadSize {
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

		zipFile, err := os.CreateTemp("", "aurago-backup-*.ago")
		if err != nil {
			jsonError(w, "Failed to stage backup archive", http.StatusInternalServerError)
			return
		}
		defer func() { zipFile.Close(); os.Remove(zipFile.Name()) }()
		if err := fileutil.RestrictToOwner(zipFile.Name()); err != nil {
			jsonError(w, "Failed to protect backup archive", http.StatusInternalServerError)
			return
		}
		zw := zip.NewWriter(zipFile)
		contents := []string{}
		seenZipPaths := map[string]struct{}{}
		totalSelectedBytes := int64(0)
		sqlitePaths := backupDirs.SQLite
		rawSQLiteFiles := make(map[string]bool)
		for _, database := range sqlitePaths {
			if abs, err := filepath.Abs(database); err == nil {
				for _, suffix := range []string{"", "-wal", "-shm", "-journal"} {
					rawSQLiteFiles[restoreDestinationKey(abs+suffix)] = true
				}
			}
		}

		// addFile adds a single file to the ZIP at the given zip-internal path.
		var skipOversized bool
		var skippedOversized []string
		var addFileLimit func(zipPath, filePath string, limit int64) (bool, error)
		addFile := func(zipPath, filePath string) (bool, error) {
			return addFileLimit(zipPath, filePath, agoMaxBackupEntrySize)
		}
		addFileLimit = func(zipPath, filePath string, limit int64) (bool, error) {
			if rawSQLiteFiles[restoreDestinationKey(filepath.Clean(filePath))] {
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
			if zipPath == "." {
				return false, nil
			}
			if _, exists := seenZipPaths[zipPath]; exists {
				return false, nil
			}
			if info.Size() > limit {
				if skipOversized {
					s.Logger.Warn("[Backup] Skipping oversized optional file", "path", filePath, "size_bytes", info.Size(), "limit_bytes", limit)
					skippedOversized = append(skippedOversized, fmt.Sprintf("%s (%d MiB)", filepath.Base(filePath), info.Size()>>20))
					return false, nil
				}
				return false, &agoEntryTooLargeError{path: filePath, size: info.Size(), limit: limit}
			}
			if totalSelectedBytes+info.Size() > agoMaxExtractSize {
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
			fw, err := zw.CreateHeader(fh)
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
			seenZipPaths[zipPath] = struct{}{}
			totalSelectedBytes += info.Size()
			return true, nil
		}

		// addDir recursively adds all files under dirPath into zipPrefix, skipping
		// paths (relative to dirPath, with a leading slash) that contain one of the
		// excludes substrings.
		addDir := func(zipPrefix, dirPath string, excludes ...string) (int, error) {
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
			skipWhatsAppStore := whatsAppStoreSkipper(backupDirs.DataDir)
			skipCodeStudioHistory := backupDirSkipper(codeStudioHistoryDir(backupDirs.DataDir))
			err = filepath.Walk(dirPath, func(path string, info os.FileInfo, err error) error {
				if err != nil {
					return fmt.Errorf("walk %s: %w", path, err)
				}
				// The linked-device keys never enter a backup, however a
				// configured directory reaches them. Neither does the local history
				// of Code Studio: checkpoints may hold secrets of a project.
				if skipWhatsAppStore(path, info) || skipCodeStudioHistory(path, info) {
					if info.IsDir() {
						return filepath.SkipDir
					}
					return nil
				}
				if info.IsDir() {
					return nil
				}
				rel, _ := filepath.Rel(dirPath, path)
				// Match against the path below the walked directory only: the
				// absolute path may legitimately contain "/images/" or similar.
				relSlash := "/" + filepath.ToSlash(rel)
				for _, ex := range excludes {
					if strings.Contains(relSlash, ex) {
						return nil
					}
				}
				fileAdded, err := addFile(zipPrefix+filepath.ToSlash(rel), path)
				if err != nil {
					return err
				}
				if fileAdded {
					added++
				}
				return nil
			})
			if err != nil {
				return added, err
			}
			return added, nil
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
		if _, err := addFile("config.yaml", absConfig); err != nil {
			s.Logger.Warn("[Backup] Failed to add config", "path", absConfig, "error", err)
			jsonError(w, agoBackupFailMsg("Failed to add config to backup", err), http.StatusInternalServerError)
			return
		}
		contents = append(contents, "config.yaml")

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
			if err := filepath.Walk(absPrompts, func(path string, info os.FileInfo, err error) error {
				if err != nil {
					return fmt.Errorf("walk prompts %s: %w", path, err)
				}
				if !info.Mode().IsRegular() {
					return nil
				}
				rel, _ := filepath.Rel(absPrompts, path)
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
				added, err := addFile("prompts/"+embedPath, path)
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
			contents = append(contents, fmt.Sprintf("prompts/ (custom only, %d file(s))", customPromptCount))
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
			if _, err := addFile("data/"+fname, filepath.Join(absData, fname)); err != nil {
				s.Logger.Warn("[Backup] Failed to add runtime file", "file", fname, "error", err)
				jsonError(w, agoBackupFailMsg("Failed to add runtime files to backup", err), http.StatusInternalServerError)
				return
			}
		}
		contents = append(contents, "data/ (runtime files)")

		// Generated user documents (Virtual Desktop Documents, send_document output).
		absDocuments := filepath.Join(absData, "documents")
		skipOversized = true
		docsAdded, docsErr := addDir("data/documents/", absDocuments)
		skipOversized = false
		if len(skippedOversized) > 0 {
			contents = append(contents, fmt.Sprintf("data/documents/ (%d Datei(en) über %d MiB übersprungen: %s)", len(skippedOversized), agoMaxBackupEntrySize>>20, strings.Join(skippedOversized, ", ")))
		}
		if added, err := docsAdded, docsErr; err != nil {
			s.Logger.Warn("[Backup] Failed to add documents", "path", absDocuments, "error", err)
			jsonError(w, agoBackupFailMsg("Failed to add documents to backup", err), http.StatusInternalServerError)
			return
		} else if added > 0 {
			contents = append(contents, "data/documents/")
		}

		// 4. SQLite databases + sidecars
		// Hold the inventory snapshot boundary through both immutable images and
		// the database snapshot so every recorded photo is included in the archive.
		s.findItMu.Lock()
		defer s.findItMu.Unlock()
		if added, err := addDir("data/findit-images/", filepath.Join(absData, "findit-images")); err != nil {
			jsonError(w, agoBackupFailMsg("Failed to add FindIt images to backup", err), http.StatusInternalServerError)
			return
		} else if added > 0 {
			contents = append(contents, "data/findit-images/")
		}

		sqliteStagingDir, err := os.MkdirTemp("", "aurago-sqlite-backup-*")
		if err != nil {
			jsonError(w, "Failed to prepare SQLite backup staging area", http.StatusInternalServerError)
			return
		}
		defer os.RemoveAll(sqliteStagingDir)
		if err := fileutil.RestrictToOwner(sqliteStagingDir); err != nil {
			jsonError(w, "Failed to protect backup staging area", http.StatusInternalServerError)
			return
		}

		memoryCopies := map[string]string{}
		memoryConsistency := ""
		// A configured memory group must be captured together. Minimal/offline
		// exports without a configured group retain their legacy, uncertified format.
		if s.Cfg.SQLite.ShortTermPath != "" && s.Cfg.SQLite.KnowledgeGraphPath != "" && config.DocumentCorpusPath(s.Cfg) != "" {
			destinations := map[string]string{}
			for name, source := range map[string]string{"short_term.sqlite": s.Cfg.SQLite.ShortTermPath, "knowledge_graph.sqlite": s.Cfg.SQLite.KnowledgeGraphPath, "documents.sqlite": config.DocumentCorpusPath(s.Cfg)} {
				destinations[name] = filepath.Join(sqliteStagingDir, "memory-"+name)
				absSource, pathErr := filepath.Abs(source)
				if pathErr != nil {
					jsonError(w, "Invalid memory database path", http.StatusInternalServerError)
					return
				}
				memoryCopies[absSource] = destinations[name]
			}
			if err := memory.CaptureMemorySnapshots(r.Context(), s.Cfg, destinations); err != nil {
				s.Logger.Warn("[Backup] Memory snapshot is incomplete", "error", err)
				if errors.Is(err, memory.ErrMemorySnapshotBlocked) {
					jsonError(w, "Memory backup blocked by an unfinished memory write; restart AuraGo and try again.", http.StatusServiceUnavailable)
					return
				}
				jsonError(w, "Failed to create a coordinated memory backup", http.StatusInternalServerError)
				return
			}
			memoryConsistency = "coordinated-three-db-read-snapshot-v1"
		}
		sqliteAdded := 0
		dbUserVersions := map[string]int{}
		var sqliteSkipped []string
		seenDatabases := make(map[string]bool)
		requiredDatabases := s.initializedBackupDatabases(sqlitePaths)
		for _, archiveName := range slices.Sorted(maps.Keys(sqlitePaths)) {
			absDB, err := filepath.Abs(sqlitePaths[archiveName])
			if err != nil {
				jsonError(w, "Invalid configured SQLite backup path", http.StatusInternalServerError)
				return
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
				root, rel, _, mapErr := backupDirs.MapPath(configRoot, zipPath)
				ok = mapErr == nil && sameRestorePath(filepath.Join(root, filepath.FromSlash(rel)), absDB)
			}
			if !ok || !agoIsSQLiteDBPath(zipPath) || !agoIsAllowedRestorePath(zipPath) || restorepending.IsReservedPath(zipPath) {
				zipPath = archiveName
			}
			snapshotPath := memoryCopies[absDB]
			var snapshotErr error
			if snapshotPath == "" {
				snapshotPath, snapshotErr = agoCreateSQLiteSnapshot(r.Context(), absDB, sqliteStagingDir)
			}
			if snapshotErr != nil {
				if os.IsNotExist(snapshotErr) && !requiredDatabases[pathKey] {
					continue
				}
				if config.IsBestEffortSQLiteBackup(s.Cfg, absDB) {
					s.Logger.Warn("[Backup] Skipping an unreadable optional SQLite database", "path", absDB, "error", snapshotErr)
					sqliteSkipped = append(sqliteSkipped, fmt.Sprintf("sqlite/%s skipped (snapshot failed)", filepath.Base(absDB)))
					continue
				}
				s.Logger.Warn("[Backup] Failed to create SQLite snapshot", "path", absDB, "error", snapshotErr)
				jsonError(w, "Failed to create a consistent SQLite backup: "+filepath.Base(absDB), http.StatusInternalServerError)
				return
			}
			if sameRestorePath(absDB, filepath.Join(absData, "mailer", "mailer.db")) {
				db, err := sql.Open("sqlite", agoSQLiteURI(snapshotPath, "mode=ro&immutable=1"))
				if err == nil {
					err = mailer.BackupAttachments(r.Context(), db, absData, func(name string, size int64) (io.Writer, error) {
						entry := "data/mailer/blobs/" + name
						if _, exists := seenZipPaths[entry]; exists || size < 0 || size > agoMaxBackupEntrySize || totalSelectedBytes > agoMaxExtractSize-size {
							return nil, errors.New("invalid or oversized mail attachment")
						}
						seenZipPaths[entry] = struct{}{}
						totalSelectedBytes += size
						return zw.Create(entry)
					})
					err = errors.Join(err, db.Close())
				}
				if err != nil {
					s.Logger.Warn("[Backup] Incomplete Mailer attachment snapshot", "error", err)
					jsonError(w, "Failed to back up all Mailer attachments", http.StatusInternalServerError)
					return
				}
			}
			if store := sqlitePaths[config.SQLiteArchivePrefix+"desktop_store.db"]; store != "" && sameRestorePath(absDB, store) {
				var vault desktopstore.SecretStore
				if s.Vault != nil {
					vault = s.Vault
				}
				if err := desktopstore.SanitizeBackup(r.Context(), snapshotPath, vault); err != nil {
					s.Logger.Warn("[Backup] Failed to protect Store secrets", "error", err)
					jsonError(w, "Failed to protect Store credentials in backup", http.StatusInternalServerError)
					return
				}
			}
			if _, duplicate := seenZipPaths[filepath.ToSlash(zipPath)]; duplicate {
				jsonError(w, "Conflicting SQLite backup paths", http.StatusInternalServerError)
				return
			}
			added, err := addFileLimit(zipPath, snapshotPath, agoMaxExtractSize)
			if err != nil {
				s.Logger.Warn("[Backup] Failed to add SQLite snapshot", "path", absDB, "error", err)
				jsonError(w, agoBackupFailMsg("Failed to add SQLite backup to archive", err), http.StatusInternalServerError)
				return
			}
			if added {
				sqliteAdded++
				if v, vErr := agoSQLiteUserVersion(snapshotPath); vErr == nil {
					dbUserVersions[zipPath] = v
				}
			} else {
				jsonError(w, "A staged SQLite snapshot disappeared", http.StatusInternalServerError)
				return
			}
		}
		if sqliteAdded > 0 {
			contents = append(contents, fmt.Sprintf("sqlite/ (%d consistent database snapshot(s))", sqliteAdded))
		}
		contents = append(contents, sqliteSkipped...)

		// 5. VectorDB (optional — can be large)
		if req.IncludeVectorDB {
			absVDB := backupDirs.VectorDB
			added, err := addDir("data/vectordb/", absVDB, "documents.sqlite")
			if err != nil {
				s.Logger.Warn("[Backup] Failed to add VectorDB", "path", absVDB, "error", err)
				jsonError(w, agoBackupFailMsg("Failed to add VectorDB files to backup", err), http.StatusInternalServerError)
				return
			}
			if added > 0 {
				contents = append(contents, "data/vectordb/")
			}
		}

		// 6. Skills (exclude OAuth credentials)
		absSkills := backupDirs.Skills
		if added, err := addDir("agent_workspace/skills/", absSkills,
			"client_secret.json", "client_secrets.json", "token.json"); err != nil {
			s.Logger.Warn("[Backup] Failed to add skills", "path", absSkills, "error", err)
			jsonError(w, agoBackupFailMsg("Failed to add skills to backup", err), http.StatusInternalServerError)
			return
		} else if added > 0 {
			contents = append(contents, "agent_workspace/skills/")
		}

		// 6b. Agent skills (installed/generated Agent Skills; exclude OAuth credentials)
		absAgentSkills := backupDirs.AgentSkills
		if absAgentSkills != "" {
			if added, err := addDir("agent_workspace/agent_skills/", absAgentSkills,
				"client_secret.json", "client_secrets.json", "token.json"); err != nil {
				s.Logger.Warn("[Backup] Failed to add agent skills", "path", absAgentSkills, "error", err)
				jsonError(w, agoBackupFailMsg("Failed to add agent skills to backup", err), http.StatusInternalServerError)
				return
			} else if added > 0 {
				contents = append(contents, "agent_workspace/agent_skills/")
			}
		}

		// 7. Tools
		absTools := backupDirs.Tools
		if added, err := addDir("agent_workspace/tools/", absTools); err != nil {
			s.Logger.Warn("[Backup] Failed to add tools", "path", absTools, "error", err)
			jsonError(w, agoBackupFailMsg("Failed to add tools to backup", err), http.StatusInternalServerError)
			return
		} else if added > 0 {
			contents = append(contents, "agent_workspace/tools/")
		}

		// 8. Workdir (optional — excludes images sub-dir to keep size manageable)
		if req.IncludeWorkdir {
			absWorkdir := backupDirs.Workspace
			added, err := addDir("agent_workspace/workdir/", absWorkdir, "/images/", "/attachments/")
			if err != nil {
				s.Logger.Warn("[Backup] Failed to add workdir", "path", absWorkdir, "error", err)
				jsonError(w, agoBackupFailMsg("Failed to add workdir files to backup", err), http.StatusInternalServerError)
				return
			}
			if added > 0 {
				contents = append(contents, "agent_workspace/workdir/")
			}
		}

		// 9. Vault secrets (only when a password is set — never in plain-text backups)
		vaultIncluded := false
		tokenStoreIncluded := false
		if req.Password != "" && s.Vault != nil {
			if vaultBlob, err := exportVaultSecretsFn(s.Vault, req.Password); err != nil {
				s.Logger.Warn("[Backup] Could not export vault secrets", "error", err)
				jsonError(w, "Vault secrets could not be exported; backup aborted so it is not silently incomplete.", http.StatusInternalServerError)
				return
			} else if len(vaultBlob) > 0 {
				if vw, err := zw.Create("vault_secrets.enc"); err == nil {
					if _, err := vw.Write(vaultBlob); err != nil {
						s.Logger.Warn("[Backup] Failed to write vault secrets", "error", err)
						jsonError(w, agoBackupFailMsg("Failed to add vault secrets to backup", err), http.StatusInternalServerError)
						return
					}
					vaultIncluded = true
					contents = append(contents, "vault_secrets.enc (secrets, encrypted)")
				} else {
					s.Logger.Warn("[Backup] Failed to create vault secrets entry", "error", err)
					jsonError(w, agoBackupFailMsg("Failed to add vault secrets to backup", err), http.StatusInternalServerError)
					return
				}
			}
			if tokenBlob, tokenCount, err := exportTokenStore(s.Vault, filepath.Join(absData, "tokens.json"), req.Password); err != nil {
				s.Logger.Warn("[Backup] Could not export portable token store", "error", err)
				jsonError(w, "API token store could not be exported; backup aborted so it is not silently incomplete.", http.StatusInternalServerError)
				return
			} else if len(tokenBlob) > 0 {
				if tw, err := zw.Create("token_store.enc"); err == nil {
					if _, err := tw.Write(tokenBlob); err != nil {
						s.Logger.Warn("[Backup] Failed to write token store", "error", err)
						jsonError(w, agoBackupFailMsg("Failed to add token store to backup", err), http.StatusInternalServerError)
						return
					}
					tokenStoreIncluded = true
					contents = append(contents, fmt.Sprintf("token_store.enc (%d API token metadata record(s), encrypted)", tokenCount))
				} else {
					s.Logger.Warn("[Backup] Failed to create token store entry", "error", err)
					jsonError(w, agoBackupFailMsg("Failed to add token store to backup", err), http.StatusInternalServerError)
					return
				}
			}
		}

		// 10. Write manifest
		hostname, _ := os.Hostname()
		manifest := agoManifest{
			MemoryConsistency: memoryConsistency,
			Version:           "1",
			CreatedAt:         time.Now().UTC().Format(time.RFC3339),
			Hostname:          hostname,
			Contents:          contents,
			VaultIncluded:     vaultIncluded,
			AppVersion:        readInstalledVersion(appInstallDir(s)),
			DBUserVersions:    dbUserVersions,
			Skipped:           sqliteSkipped,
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

		var output io.Reader = zipFile
		outputSize := info.Size()
		if req.Password != "" {
			outData, err := encryptAGOReader(zipFile, outputSize, req.Password)
			if err != nil {
				s.Logger.Error("[Backup] Encryption failed", "error", err)
				jsonError(w, "Encryption failed", http.StatusInternalServerError)
				return
			}
			output = bytes.NewReader(outData)
			outputSize = int64(len(outData))
		}

		w.Header().Set("Content-Type", "application/octet-stream")
		w.Header().Set("Content-Disposition", `attachment; filename="`+filename+`"`)
		w.Header().Set("Content-Length", fmt.Sprintf("%d", outputSize))
		if len(sqliteSkipped) > 0 {
			w.Header().Set("X-AuraGo-Backup-Skipped", fmt.Sprintf("%d", len(sqliteSkipped)))
		}
		if n, err := io.Copy(w, output); err != nil || n != outputSize {
			s.Logger.Warn("[Backup] Failed to write response", "error", err)
			return
		}
		exported, skipped = true, len(sqliteSkipped)

		s.Logger.Info("[Backup] Backup created",
			"filename", filename,
			"size_bytes", outputSize,
			"encrypted", req.Password != "", "vault_included", vaultIncluded, "token_store_included", tokenStoreIncluded, "vectordb", req.IncludeVectorDB,
			"workdir", req.IncludeWorkdir)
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

		// Multipart form — allow up to the archive extraction limit plus encryption/header overhead.
		r.Body = http.MaxBytesReader(w, r.Body, agoMaxUploadSize)
		if err := r.ParseMultipartForm(8 << 20); err != nil {
			s.Logger.Warn("[Backup] Invalid import form", "error", err)
			var tooLarge *http.MaxBytesError
			if errors.As(err, &tooLarge) {
				jsonError(w, "Die Backup-Datei ist zu groß.", http.StatusRequestEntityTooLarge)
				return
			}
			jsonError(w, "Invalid backup upload", http.StatusBadRequest)
			return
		}
		defer r.MultipartForm.RemoveAll()

		file, header, err := r.FormFile("file")
		if err != nil {
			jsonError(w, "No file uploaded", http.StatusBadRequest)
			return
		}
		defer file.Close()

		if !strings.HasSuffix(strings.ToLower(header.Filename), ".ago") {
			jsonError(w, "File must have .ago extension", http.StatusBadRequest)
			return
		}

		password := r.FormValue("password")

		var magic [4]byte
		if _, err := file.ReadAt(magic[:], 0); err != nil && !errors.Is(err, io.EOF) {
			s.Logger.Warn("[Backup] Failed to read import upload", "filename", header.Filename, "error", err)
			jsonError(w, "Failed to read uploaded backup", http.StatusBadRequest)
			return
		}

		// Detect and handle encryption
		var archive io.ReaderAt = file
		archiveSize := header.Size
		if string(magic[:]) == agoMagic {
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
			zipData, err := decryptAGOReader(file, header.Size, password)
			if err != nil {
				s.Logger.Warn("[Backup] Backup decryption failed", "filename", header.Filename, "error", err)
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusBadRequest)
				json.NewEncoder(w).Encode(map[string]string{
					"error":   "decryption_failed",
					"message": "Invalid backup password or corrupted encrypted backup file.",
				})
				return
			}
			archive = bytes.NewReader(zipData)
			archiveSize = int64(len(zipData))
		}

		// Open as ZIP
		zr, err := zip.NewReader(archive, archiveSize)
		if err != nil {
			s.Logger.Warn("[Backup] Invalid backup archive", "filename", header.Filename, "error", err)
			jsonError(w, "Invalid backup archive", http.StatusBadRequest)
			return
		}

		// Restore relative to the configured instance root, not the process CWD.
		configRoot, err := agoArchiveBaseDir(filepath.Dir(s.Cfg.ConfigPath))
		if err != nil {
			jsonError(w, "Cannot determine restore root", http.StatusInternalServerError)
			return
		}

		if len(zr.File) > agoMaxArchiveEntries {
			jsonError(w, "Backup archive contains too many entries", http.StatusBadRequest)
			return
		}

		var vaultEncData []byte // vault_secrets.enc bytes, if present
		var tokenStoreEncData []byte
		var backupManifest *agoManifest
		var importEntries []agoImportEntry
		var totalBytes int64
		restoreDirs := s.restoreDirs()
		restoreDestinations := make(map[string]bool)
		for _, f := range zr.File {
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
		restoreID, err := restorepending.StageWithChanges(configRoot, stagingRoot, pendingEntries, securityChanges)
		if err != nil {
			s.Logger.Error("[Backup] Failed to store pending restore", "error", err)
			jsonError(w, "Wiederherstellung konnte nicht vorgemerkt werden.", http.StatusInternalServerError)
			return
		}

		s.Logger.Info("[Backup] Import staged", "id", restoreID, "staged", staged, "vault_secrets", vaultRestored, "tokens", tokensRestored)

		msg := fmt.Sprintf("%d Dateien für die Wiederherstellung vorgemerkt.", staged)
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
		json.NewEncoder(w).Encode(map[string]interface{}{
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
		})
	}
}
