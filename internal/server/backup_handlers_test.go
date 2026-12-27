package server

import (
	"archive/zip"
	"bytes"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"io"
	"io/fs"
	"log/slog"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/config"
	"aurago/internal/mailer"
	"aurago/internal/security"

	_ "modernc.org/sqlite"
)

func writeTestSQLiteDB(t *testing.T, path string) {
	t.Helper()
	db, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatalf("Open sqlite %s: %v", path, err)
	}
	defer db.Close()
	if _, err := db.Exec(`CREATE TABLE IF NOT EXISTS test_items (id INTEGER PRIMARY KEY, name TEXT)`); err != nil {
		t.Fatalf("Create sqlite table %s: %v", path, err)
	}
	if _, err := db.Exec(`INSERT INTO test_items (name) VALUES ('backup-test')`); err != nil {
		t.Fatalf("Insert sqlite row %s: %v", path, err)
	}
}

func newTestVault(t *testing.T, path, keyByte string) *security.Vault {
	t.Helper()
	vault, err := security.NewVault(strings.Repeat(keyByte, 32), path)
	if err != nil {
		t.Fatalf("NewVault: %v", err)
	}
	return vault
}

func TestEncryptAGOUsesVersionedArgon2idFormat(t *testing.T) {
	t.Parallel()

	plain := []byte("zip data")
	encrypted, err := encryptAGO(plain, "correct horse battery staple")
	if err != nil {
		t.Fatalf("encryptAGO: %v", err)
	}
	if len(encrypted) < len(agoMagic)+1 {
		t.Fatalf("encrypted data too short: %d", len(encrypted))
	}
	if string(encrypted[:len(agoMagic)]) != agoMagic {
		t.Fatalf("missing magic prefix")
	}
	if encrypted[len(agoMagic)] != agoKDFArgon2ID {
		t.Fatalf("kdf marker = %d, want %d", encrypted[len(agoMagic)], agoKDFArgon2ID)
	}

	decrypted, err := decryptAGO(encrypted, "correct horse battery staple")
	if err != nil {
		t.Fatalf("decryptAGO: %v", err)
	}
	if !bytes.Equal(decrypted, plain) {
		t.Fatalf("decrypted = %q, want %q", decrypted, plain)
	}
}

func TestDecryptAGOLegacySHA256FormatStillWorks(t *testing.T) {
	t.Parallel()

	plain := []byte("legacy zip data")
	salt := make([]byte, 16)
	if _, err := rand.Read(salt); err != nil {
		t.Fatalf("rand.Read(salt): %v", err)
	}
	salt[0] = agoKDFArgon2ID // Exercise the ambiguous legacy salt/current marker fallback.
	key := deriveLegacyBackupKey("old password", salt)
	block, err := aes.NewCipher(key)
	if err != nil {
		t.Fatalf("NewCipher: %v", err)
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		t.Fatalf("NewGCM: %v", err)
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		t.Fatalf("rand.Read(nonce): %v", err)
	}

	var legacy bytes.Buffer
	legacy.WriteString(agoMagic)
	legacy.Write(salt)
	legacy.Write(nonce)
	legacy.Write(gcm.Seal(nil, nonce, plain, nil))

	decrypted, err := decryptAGO(legacy.Bytes(), "old password")
	if err != nil {
		t.Fatalf("decryptAGO legacy: %v", err)
	}
	if !bytes.Equal(decrypted, plain) {
		t.Fatalf("decrypted = %q, want %q", decrypted, plain)
	}
}

func TestHandleBackupImportMasksDecryptionErrors(t *testing.T) {
	t.Parallel()

	cfg := &config.Config{}
	s := &Server{Cfg: cfg, Logger: slog.Default()}

	body := &bytes.Buffer{}
	writer := multipart.NewWriter(body)
	part, err := writer.CreateFormFile("file", "backup.ago")
	if err != nil {
		t.Fatalf("CreateFormFile: %v", err)
	}
	if _, err := part.Write([]byte("AGOEdefinitely-not-valid")); err != nil {
		t.Fatalf("Write: %v", err)
	}
	if err := writer.WriteField("password", "wrong-password"); err != nil {
		t.Fatalf("WriteField: %v", err)
	}
	if err := writer.Close(); err != nil {
		t.Fatalf("Close: %v", err)
	}

	req := httptest.NewRequest(http.MethodPost, "/api/backup/import", body)
	req.Header.Set("Content-Type", writer.FormDataContentType())
	rec := httptest.NewRecorder()

	handleBackupImport(s).ServeHTTP(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d; body=%s", rec.Code, http.StatusBadRequest, rec.Body.String())
	}
	var payload map[string]string
	if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
		t.Fatalf("Unmarshal: %v", err)
	}
	if payload["error"] != "decryption_failed" {
		t.Fatalf("error = %q, want decryption_failed", payload["error"])
	}
	if payload["message"] == "" || bytes.Contains([]byte(payload["message"]), []byte("cipher")) {
		t.Fatalf("expected redacted decryption message, got %q", payload["message"])
	}
}

func TestHandleBackupImportRestoresIntoConfigRoot(t *testing.T) {
	instanceRoot := t.TempDir()
	otherCWD := t.TempDir()
	configPath := filepath.Join(instanceRoot, "config.yaml")
	if err := os.WriteFile(configPath, []byte("server:\n  port: 1234\n"), 0o600); err != nil {
		t.Fatalf("WriteFile(config): %v", err)
	}

	origWD, err := os.Getwd()
	if err != nil {
		t.Fatalf("Getwd: %v", err)
	}
	if err := os.Chdir(otherCWD); err != nil {
		t.Fatalf("Chdir(otherCWD): %v", err)
	}
	defer os.Chdir(origWD)

	cfg := &config.Config{ConfigPath: configPath}
	s := &Server{Cfg: cfg, Logger: slog.Default()}

	zipBuf := &bytes.Buffer{}
	zw := zip.NewWriter(zipBuf)
	w, err := zw.Create("data/state.json")
	if err != nil {
		t.Fatalf("Create zip entry: %v", err)
	}
	if _, err := w.Write([]byte(`{"restored":true}`)); err != nil {
		t.Fatalf("Write zip entry: %v", err)
	}
	if err := zw.Close(); err != nil {
		t.Fatalf("Close zip: %v", err)
	}

	body := &bytes.Buffer{}
	writer := multipart.NewWriter(body)
	part, err := writer.CreateFormFile("file", "backup.ago")
	if err != nil {
		t.Fatalf("CreateFormFile: %v", err)
	}
	if _, err := part.Write(zipBuf.Bytes()); err != nil {
		t.Fatalf("Write upload: %v", err)
	}
	if err := writer.Close(); err != nil {
		t.Fatalf("Close multipart: %v", err)
	}

	req := httptest.NewRequest(http.MethodPost, "/api/backup/import", body)
	req.Header.Set("Content-Type", writer.FormDataContentType())
	rec := httptest.NewRecorder()

	handleBackupImport(s).ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d; body=%s", rec.Code, http.StatusOK, rec.Body.String())
	}

	restoredPath := filepath.Join(instanceRoot, "data", "state.json")
	if _, err := os.Stat(restoredPath); !os.IsNotExist(err) {
		t.Fatalf("import must not publish before the restart: err=%v", err)
	}
	applyPendingRestoreForTest(t, configPath)
	data, err := os.ReadFile(restoredPath)
	if err != nil {
		t.Fatalf("ReadFile(restored): %v", err)
	}
	if string(data) != `{"restored":true}` {
		t.Fatalf("restored content = %q", string(data))
	}
	if _, err := os.Stat(filepath.Join(otherCWD, "data", "state.json")); !os.IsNotExist(err) {
		t.Fatalf("restore unexpectedly wrote to cwd: err=%v", err)
	}
}

func TestHandleBackupImportRejectsPathTraversal(t *testing.T) {
	t.Parallel()

	instanceRoot := t.TempDir()
	configPath := filepath.Join(instanceRoot, "config.yaml")
	if err := os.WriteFile(configPath, []byte("server:\n  port: 1234\n"), 0o600); err != nil {
		t.Fatalf("WriteFile(config): %v", err)
	}

	cfg := &config.Config{ConfigPath: configPath}
	s := &Server{Cfg: cfg, Logger: slog.Default()}

	zipBuf := &bytes.Buffer{}
	zw := zip.NewWriter(zipBuf)
	w, err := zw.Create("../evil.txt")
	if err != nil {
		t.Fatalf("Create zip entry: %v", err)
	}
	if _, err := w.Write([]byte("nope")); err != nil {
		t.Fatalf("Write zip entry: %v", err)
	}
	if err := zw.Close(); err != nil {
		t.Fatalf("Close zip: %v", err)
	}

	body := &bytes.Buffer{}
	writer := multipart.NewWriter(body)
	part, err := writer.CreateFormFile("file", "backup.ago")
	if err != nil {
		t.Fatalf("CreateFormFile: %v", err)
	}
	if _, err := part.Write(zipBuf.Bytes()); err != nil {
		t.Fatalf("Write upload: %v", err)
	}
	if err := writer.Close(); err != nil {
		t.Fatalf("Close multipart: %v", err)
	}

	req := httptest.NewRequest(http.MethodPost, "/api/backup/import", body)
	req.Header.Set("Content-Type", writer.FormDataContentType())
	rec := httptest.NewRecorder()

	handleBackupImport(s).ServeHTTP(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d; body=%s", rec.Code, http.StatusBadRequest, rec.Body.String())
	}
	if _, err := os.Stat(filepath.Join(instanceRoot, "evil.txt")); !os.IsNotExist(err) {
		t.Fatalf("unexpected restored traversal target: err=%v", err)
	}
}

func TestHandleBackupImportRejectsUnsupportedRestorePath(t *testing.T) {
	t.Parallel()

	instanceRoot := t.TempDir()
	configPath := filepath.Join(instanceRoot, "config.yaml")
	if err := os.WriteFile(configPath, []byte("server:\n  port: 1234\n"), 0o600); err != nil {
		t.Fatalf("WriteFile(config): %v", err)
	}

	cfg := &config.Config{ConfigPath: configPath}
	s := &Server{Cfg: cfg, Logger: slog.Default()}

	zipBuf := &bytes.Buffer{}
	zw := zip.NewWriter(zipBuf)
	w, err := zw.Create("start.bat")
	if err != nil {
		t.Fatalf("Create zip entry: %v", err)
	}
	if _, err := w.Write([]byte("echo owned")); err != nil {
		t.Fatalf("Write zip entry: %v", err)
	}
	if err := zw.Close(); err != nil {
		t.Fatalf("Close zip: %v", err)
	}

	body := &bytes.Buffer{}
	writer := multipart.NewWriter(body)
	part, err := writer.CreateFormFile("file", "backup.ago")
	if err != nil {
		t.Fatalf("CreateFormFile: %v", err)
	}
	if _, err := part.Write(zipBuf.Bytes()); err != nil {
		t.Fatalf("Write upload: %v", err)
	}
	if err := writer.Close(); err != nil {
		t.Fatalf("Close multipart: %v", err)
	}

	req := httptest.NewRequest(http.MethodPost, "/api/backup/import", body)
	req.Header.Set("Content-Type", writer.FormDataContentType())
	rec := httptest.NewRecorder()

	handleBackupImport(s).ServeHTTP(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d; body=%s", rec.Code, http.StatusBadRequest, rec.Body.String())
	}
	if _, err := os.Stat(filepath.Join(instanceRoot, "start.bat")); !os.IsNotExist(err) {
		t.Fatalf("unsupported restore path was written: err=%v", err)
	}
}

func TestHandleBackupImportRejectsSymlinkEntries(t *testing.T) {
	t.Parallel()

	instanceRoot := t.TempDir()
	configPath := filepath.Join(instanceRoot, "config.yaml")
	if err := os.WriteFile(configPath, []byte("server:\n  port: 1234\n"), 0o600); err != nil {
		t.Fatalf("WriteFile(config): %v", err)
	}

	cfg := &config.Config{ConfigPath: configPath}
	s := &Server{Cfg: cfg, Logger: slog.Default()}

	zipBuf := &bytes.Buffer{}
	zw := zip.NewWriter(zipBuf)
	header := &zip.FileHeader{Name: "link.txt", Method: zip.Deflate}
	header.SetMode(os.ModeSymlink)
	w, err := zw.CreateHeader(header)
	if err != nil {
		t.Fatalf("CreateHeader: %v", err)
	}
	if _, err := w.Write([]byte("ignored")); err != nil {
		t.Fatalf("Write zip entry: %v", err)
	}
	if err := zw.Close(); err != nil {
		t.Fatalf("Close zip: %v", err)
	}

	body := &bytes.Buffer{}
	writer := multipart.NewWriter(body)
	part, err := writer.CreateFormFile("file", "backup.ago")
	if err != nil {
		t.Fatalf("CreateFormFile: %v", err)
	}
	if _, err := part.Write(zipBuf.Bytes()); err != nil {
		t.Fatalf("Write upload: %v", err)
	}
	if err := writer.Close(); err != nil {
		t.Fatalf("Close multipart: %v", err)
	}

	req := httptest.NewRequest(http.MethodPost, "/api/backup/import", body)
	req.Header.Set("Content-Type", writer.FormDataContentType())
	rec := httptest.NewRecorder()

	handleBackupImport(s).ServeHTTP(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d; body=%s", rec.Code, http.StatusBadRequest, rec.Body.String())
	}
}

func TestHandleBackupImportRejectsCorruptSQLiteBeforeOverwrite(t *testing.T) {
	t.Parallel()

	instanceRoot := t.TempDir()
	dataDir := filepath.Join(instanceRoot, "data")
	if err := os.MkdirAll(dataDir, 0o755); err != nil {
		t.Fatalf("MkdirAll(data): %v", err)
	}
	configPath := filepath.Join(instanceRoot, "config.yaml")
	if err := os.WriteFile(configPath, []byte("server:\n  port: 1234\n"), 0o600); err != nil {
		t.Fatalf("WriteFile(config): %v", err)
	}
	dbPath := filepath.Join(dataDir, "short_term.db")
	if err := os.WriteFile(dbPath, []byte("original-db"), 0o600); err != nil {
		t.Fatalf("WriteFile(existing db): %v", err)
	}

	cfg := &config.Config{ConfigPath: configPath}
	s := &Server{Cfg: cfg, Logger: slog.Default()}

	zipBuf := &bytes.Buffer{}
	zw := zip.NewWriter(zipBuf)
	w, err := zw.Create("data/short_term.db")
	if err != nil {
		t.Fatalf("Create zip entry: %v", err)
	}
	if _, err := w.Write([]byte("not a sqlite database")); err != nil {
		t.Fatalf("Write zip entry: %v", err)
	}
	if err := zw.Close(); err != nil {
		t.Fatalf("Close zip: %v", err)
	}

	body := &bytes.Buffer{}
	writer := multipart.NewWriter(body)
	part, err := writer.CreateFormFile("file", "backup.ago")
	if err != nil {
		t.Fatalf("CreateFormFile: %v", err)
	}
	if _, err := part.Write(zipBuf.Bytes()); err != nil {
		t.Fatalf("Write upload: %v", err)
	}
	if err := writer.Close(); err != nil {
		t.Fatalf("Close multipart: %v", err)
	}

	req := httptest.NewRequest(http.MethodPost, "/api/backup/import", body)
	req.Header.Set("Content-Type", writer.FormDataContentType())
	rec := httptest.NewRecorder()

	handleBackupImport(s).ServeHTTP(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d; body=%s", rec.Code, http.StatusBadRequest, rec.Body.String())
	}
	data, err := os.ReadFile(dbPath)
	if err != nil {
		t.Fatalf("ReadFile(existing db): %v", err)
	}
	if string(data) != "original-db" {
		t.Fatalf("corrupt restore overwrote existing db: %q", string(data))
	}
}

func TestHandleBackupImportSQLiteRestoreRequiresRestart(t *testing.T) {
	t.Parallel()

	instanceRoot := t.TempDir()
	dataDir := filepath.Join(instanceRoot, "data")
	if err := os.MkdirAll(dataDir, 0o755); err != nil {
		t.Fatalf("MkdirAll(data): %v", err)
	}
	configPath := filepath.Join(instanceRoot, "config.yaml")
	if err := os.WriteFile(configPath, []byte("server:\n  port: 1234\n"), 0o600); err != nil {
		t.Fatalf("WriteFile(config): %v", err)
	}
	srcDB := filepath.Join(t.TempDir(), "valid.db")
	db, err := sql.Open("sqlite", srcDB)
	if err != nil {
		t.Fatalf("Open sqlite: %v", err)
	}
	if _, err := db.Exec(`CREATE TABLE test_items (id INTEGER PRIMARY KEY, name TEXT)`); err != nil {
		db.Close()
		t.Fatalf("Create table: %v", err)
	}
	if err := db.Close(); err != nil {
		t.Fatalf("Close sqlite: %v", err)
	}
	dbBytes, err := os.ReadFile(srcDB)
	if err != nil {
		t.Fatalf("ReadFile(valid db): %v", err)
	}

	cfg := &config.Config{ConfigPath: configPath}
	s := &Server{Cfg: cfg, Logger: slog.Default()}

	zipBuf := &bytes.Buffer{}
	zw := zip.NewWriter(zipBuf)
	w, err := zw.Create("data/tresor.db")
	if err != nil {
		t.Fatalf("Create zip entry: %v", err)
	}
	if _, err := w.Write(dbBytes); err != nil {
		t.Fatalf("Write zip entry: %v", err)
	}
	if err := zw.Close(); err != nil {
		t.Fatalf("Close zip: %v", err)
	}

	body := &bytes.Buffer{}
	writer := multipart.NewWriter(body)
	part, err := writer.CreateFormFile("file", "backup.ago")
	if err != nil {
		t.Fatalf("CreateFormFile: %v", err)
	}
	if _, err := part.Write(zipBuf.Bytes()); err != nil {
		t.Fatalf("Write upload: %v", err)
	}
	if err := writer.Close(); err != nil {
		t.Fatalf("Close multipart: %v", err)
	}

	req := httptest.NewRequest(http.MethodPost, "/api/backup/import", body)
	req.Header.Set("Content-Type", writer.FormDataContentType())
	rec := httptest.NewRecorder()

	handleBackupImport(s).ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d; body=%s", rec.Code, http.StatusOK, rec.Body.String())
	}
	var payload map[string]interface{}
	if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
		t.Fatalf("Unmarshal: %v", err)
	}
	if payload["restart_required"] != true {
		t.Fatalf("restart_required = %#v, want true; payload=%v", payload["restart_required"], payload)
	}
}

func TestHandleBackupCreateIncludesRuntimeFilesAndConsistentSQLiteSnapshots(t *testing.T) {
	t.Parallel()

	instanceRoot := t.TempDir()
	dataDir := filepath.Join(instanceRoot, "data")
	promptsDir := filepath.Join(instanceRoot, "prompts")
	skillsDir := filepath.Join(instanceRoot, "agent_workspace", "skills")
	toolsDir := filepath.Join(instanceRoot, "agent_workspace", "tools")
	workdir := filepath.Join(instanceRoot, "agent_workspace", "workdir")
	for _, dir := range []string{dataDir, promptsDir, skillsDir, toolsDir, workdir} {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			t.Fatalf("MkdirAll(%s): %v", dir, err)
		}
	}

	configPath := filepath.Join(instanceRoot, "config.yaml")
	if err := os.WriteFile(configPath, []byte("server:\n  port: 1234\n"), 0o600); err != nil {
		t.Fatalf("WriteFile(config): %v", err)
	}
	if err := os.WriteFile(filepath.Join(dataDir, "tokens.json"), []byte(`{"tokens":[]}`), 0o600); err != nil {
		t.Fatalf("WriteFile(tokens): %v", err)
	}
	if err := os.WriteFile(filepath.Join(dataDir, "missions_v2.json"), []byte(`[]`), 0o600); err != nil {
		t.Fatalf("WriteFile(missions): %v", err)
	}
	if err := os.WriteFile(filepath.Join(dataDir, "missions_v2_queue.json"), []byte(`[]`), 0o600); err != nil {
		t.Fatalf("WriteFile(missions queue): %v", err)
	}
	if err := os.WriteFile(filepath.Join(dataDir, "background_tasks.json"), []byte(`[]`), 0o600); err != nil {
		t.Fatalf("WriteFile(background_tasks): %v", err)
	}
	shortTermPath := filepath.Join(dataDir, "short_term.db")
	writeTestSQLiteDB(t, shortTermPath)
	if err := os.WriteFile(shortTermPath+"-wal", []byte("wal"), 0o600); err != nil {
		t.Fatalf("WriteFile(short_term.db-wal): %v", err)
	}
	missionHistoryPath := filepath.Join(dataDir, "mission_history.db")
	writeTestSQLiteDB(t, missionHistoryPath)
	launchpadPath := filepath.Join(dataDir, "launchpad.db")
	writeTestSQLiteDB(t, launchpadPath)
	systemTasksPath := filepath.Join(dataDir, config.SystemTasksDBFilename)
	writeTestSQLiteDB(t, systemTasksPath)
	galaxaPath := filepath.Join(dataDir, config.GalaxaDBFilename)
	writeTestSQLiteDB(t, galaxaPath)
	desktopStorePath := filepath.Join(dataDir, config.DesktopStoreDBFilename)
	writeTestSQLiteDB(t, desktopStorePath)
	tresorPath := filepath.Join(dataDir, config.TresorDBFilename)
	writeTestSQLiteDB(t, tresorPath)
	// B1: stores and files that were missing from the backup.
	agentSkillsDir := filepath.Join(instanceRoot, "agent_workspace", "agent_skills")
	for _, dir := range []string{filepath.Join(dataDir, "mailer"), filepath.Join(dataDir, "speech_lab"), filepath.Join(dataDir, "documents"), filepath.Join(agentSkillsDir, "demo")} {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			t.Fatalf("MkdirAll(%s): %v", dir, err)
		}
	}
	for _, rel := range []string{"huggingface.db", "manus.db", "sip_calls.db", "detective.db"} {
		writeTestSQLiteDB(t, filepath.Join(dataDir, filepath.FromSlash(rel)))
	}
	for _, rel := range []string{"core_memory.md", "github_trust.json", "speech_lab/deployment.json", "documents/report.md"} {
		if err := os.WriteFile(filepath.Join(dataDir, filepath.FromSlash(rel)), []byte("x"), 0o600); err != nil {
			t.Fatalf("WriteFile(%s): %v", rel, err)
		}
	}
	if err := os.WriteFile(filepath.Join(agentSkillsDir, "demo", "SKILL.md"), []byte("x"), 0o600); err != nil {
		t.Fatalf("WriteFile(agent skill): %v", err)
	}

	store, e := mailer.OpenStore(filepath.Join(dataDir, "mailer", "mailer.db"))
	if e != nil {
		t.Fatal(e)
	}
	defer store.Close()
	files, e := mailer.OpenBlobStore(filepath.Join(dataDir, "mailer", "blobs"), store, 0, 0)
	if e != nil {
		t.Fatal(e)
	}
	draft, e := store.SaveDraft(t.Context(), mailer.Draft{AccountID: "test", Subject: "backup fixture"})
	if e != nil {
		t.Fatal(e)
	}
	att, e := files.Put(t.Context(), "draft", draft.ID, "example.txt", "text/plain", strings.NewReader("sample"))
	inline, e := files.Put(t.Context(), "draft", draft.ID, "sticker.png", "image/png", strings.NewReader("sticker"))
	if e != nil {
		t.Fatal(e)
	}
	inline.Inline, inline.ContentID = true, "sticker"
	draft.Attachments = []mailer.Attachment{att, inline}
	draft, e = store.SaveDraft(t.Context(), draft)
	if e != nil {
		t.Fatal(e)
	}
	job, e := store.QueueSend(t.Context(), mailer.SendRequest{DraftID: draft.ID, Revision: draft.Revision}, draft)
	if e != nil {
		t.Fatal(e)
	}
	cfg := &config.Config{
		ConfigPath: configPath,
	}
	cfg.Directories.DataDir = dataDir
	cfg.Directories.PromptsDir = promptsDir
	cfg.Directories.SkillsDir = skillsDir
	cfg.Directories.ToolsDir = toolsDir
	cfg.Directories.WorkspaceDir = workdir
	cfg.Directories.AgentSkillsDir = agentSkillsDir
	cfg.SQLite.DetectivePath = filepath.Join(dataDir, "detective.db")
	cfg.SQLite.ShortTermPath = shortTermPath
	cfg.SQLite.MissionHistoryPath = missionHistoryPath
	cfg.SQLite.LaunchpadPath = launchpadPath

	s := &Server{Cfg: cfg, Logger: slog.Default()}

	req := httptest.NewRequest(http.MethodPost, "/api/backup/create", strings.NewReader(`{}`))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()

	handleBackupCreate(s).ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d; body=%s", rec.Code, http.StatusOK, rec.Body.String())
	}

	zr, err := zip.NewReader(bytes.NewReader(rec.Body.Bytes()), int64(rec.Body.Len()))
	if err != nil {
		t.Fatalf("zip.NewReader: %v", err)
	}

	entries := map[string]bool{}
	for _, f := range zr.File {
		entries[f.Name] = true
	}

	for _, want := range []string{
		"config.yaml",
		"data/tokens.json",
		"data/missions_v2.json",
		"data/missions_v2_queue.json",
		"data/background_tasks.json",
		"data/short_term.db",
		"data/mission_history.db",
		"data/launchpad.db",
		"data/system_tasks.db",
		"data/galaxa.db",
		"data/desktop_store.db",
		"data/tresor.db",
		"data/mailer/mailer.db",
		"data/mailer/blobs/" + att.ID + ".blob", "data/mailer/blobs/" + inline.ID + ".blob",
		"data/huggingface.db",
		"data/manus.db",
		"data/sip_calls.db",
		"data/detective.db",
		"data/core_memory.md",
		"data/github_trust.json",
		"data/speech_lab/deployment.json",
		"data/documents/report.md",
		"agent_workspace/agent_skills/demo/SKILL.md",
		"manifest.json",
	} {
		if !entries[want] {
			t.Fatalf("backup missing %s; entries=%v", want, entries)
		}
	}
	restored := t.TempDir()
	for _, name := range []string{"mailer.db", "blobs/" + att.ID + ".blob", "blobs/" + inline.ID + ".blob"} {
		payload, err := fs.ReadFile(zr, "data/mailer/"+name)
		if err != nil {
			t.Fatal(err)
		}
		dest := filepath.Join(restored, name)
		if err = os.MkdirAll(filepath.Dir(dest), 0700); err != nil {
			t.Fatal(err)
		}
		if err = os.WriteFile(dest, payload, 0600); err != nil {
			t.Fatal(err)
		}
	}
	copyDB, err := mailer.OpenStore(filepath.Join(restored, "mailer.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer copyDB.Close()
	copyFiles, err := mailer.OpenBlobStore(filepath.Join(restored, "blobs"), copyDB, 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	saved, err := copyDB.GetDraft(t.Context(), draft.ID)
	if err != nil || len(saved.Attachments) != 2 || saved.Attachments[1].ContentID != "sticker" {
		t.Fatalf("restored draft: %+v %v", saved, err)
	}
	scheduled, err := copyDB.GetOutbox(t.Context(), job.ID)
	if err != nil || scheduled.DraftID != draft.ID || scheduled.Status != "scheduled" {
		t.Fatalf("restored job: %+v %v", scheduled, err)
	}
	for i, a := range saved.Attachments {
		_, file, err := copyFiles.Open(t.Context(), a.ID)
		if err != nil {
			t.Fatal(err)
		}
		b, err := io.ReadAll(file)
		file.Close()
		if err != nil || string(b) != []string{"sample", "sticker"}[i] {
			t.Fatalf("restored file %d: %v", i, err)
		}
	}
	if err = os.Remove(filepath.Join(dataDir, "mailer", "blobs", att.ID+".blob")); err != nil {
		t.Fatal(err)
	}
	incomplete := httptest.NewRecorder()
	handleBackupCreate(s).ServeHTTP(incomplete, httptest.NewRequest(http.MethodPost, "/api/backup/create", strings.NewReader("{}")))
	if incomplete.Code != 500 || !strings.Contains(incomplete.Body.String(), "Mailer attachments") {
		t.Fatalf("missing file: %d", incomplete.Code)
	}
	if entries["data/short_term.db-wal"] {
		t.Fatal("backup should contain a consistent SQLite snapshot, not live WAL sidecars")
	}

	manifest, err := zr.Open("manifest.json")
	if err != nil {
		t.Fatalf("Open manifest: %v", err)
	}
	defer manifest.Close()
	manifestData, err := io.ReadAll(manifest)
	if err != nil {
		t.Fatalf("ReadAll manifest: %v", err)
	}
	if !bytes.Contains(manifestData, []byte("consistent database snapshot")) {
		t.Fatalf("manifest does not mention sqlite backup: %s", string(manifestData))
	}
}

func TestHandleBackupCreateRequiresPasswordForPlaintextConfigSecrets(t *testing.T) {
	t.Parallel()

	instanceRoot := t.TempDir()
	dataDir := filepath.Join(instanceRoot, "data")
	if err := os.MkdirAll(dataDir, 0o755); err != nil {
		t.Fatalf("MkdirAll(data): %v", err)
	}
	configPath := filepath.Join(instanceRoot, "config.yaml")
	configData := []byte("providers:\n  - id: main\n    api_key: plain-config-secret\n")
	if err := os.WriteFile(configPath, configData, 0o600); err != nil {
		t.Fatalf("WriteFile(config): %v", err)
	}

	cfg := &config.Config{ConfigPath: configPath}
	cfg.Directories.DataDir = dataDir
	s := &Server{Cfg: cfg, Logger: slog.Default()}

	req := httptest.NewRequest(http.MethodPost, "/api/backup/create", strings.NewReader(`{}`))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()

	handleBackupCreate(s).ServeHTTP(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d; body=%s", rec.Code, http.StatusBadRequest, rec.Body.String())
	}
}

func TestBackupCreateRequiresAdminBearerScope(t *testing.T) {
	t.Parallel()

	dir := t.TempDir()
	vault := newTestVault(t, filepath.Join(dir, "vault.bin"), "03")
	tokens, err := security.NewTokenManager(vault, filepath.Join(dir, "tokens.json"))
	if err != nil {
		t.Fatalf("NewTokenManager: %v", err)
	}
	rawToken, _, err := tokens.Create("limited token", []string{"webhook"}, nil)
	if err != nil {
		t.Fatalf("Create token: %v", err)
	}

	configPath := filepath.Join(dir, "config.yaml")
	if err := os.WriteFile(configPath, []byte("server:\n  port: 1234\n"), 0o600); err != nil {
		t.Fatalf("WriteFile(config): %v", err)
	}

	cfg := &config.Config{ConfigPath: configPath}
	cfg.WebConfig.Enabled = true
	cfg.Auth.Enabled = true
	cfg.Auth.PasswordHash = "$2a$12$not-a-real-hash-but-present"
	cfg.Auth.SessionSecret = "session-secret"
	s := &Server{Cfg: cfg, Logger: slog.Default(), TokenManager: tokens}

	mux := http.NewServeMux()
	s.registerConfigAPIRoutes(mux, nil)
	req := httptest.NewRequest(http.MethodPost, "/api/backup/create", strings.NewReader(`{}`))
	req.Header.Set("Authorization", "Bearer "+rawToken)
	rec := httptest.NewRecorder()

	authMiddleware(s, mux).ServeHTTP(rec, req)

	if rec.Code != http.StatusForbidden {
		t.Fatalf("status = %d, want %d; body=%s", rec.Code, http.StatusForbidden, rec.Body.String())
	}
}

func TestHandleBackupCreateIncludesRuntimeStateMarkers(t *testing.T) {
	t.Parallel()

	instanceRoot := t.TempDir()
	dataDir := filepath.Join(instanceRoot, "data")
	promptsDir := filepath.Join(instanceRoot, "prompts")
	skillsDir := filepath.Join(instanceRoot, "agent_workspace", "skills")
	toolsDir := filepath.Join(instanceRoot, "agent_workspace", "tools")
	workdir := filepath.Join(instanceRoot, "agent_workspace", "workdir")
	for _, dir := range []string{dataDir, promptsDir, skillsDir, toolsDir, workdir} {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			t.Fatalf("MkdirAll(%s): %v", dir, err)
		}
	}

	configPath := filepath.Join(instanceRoot, "config.yaml")
	if err := os.WriteFile(configPath, []byte("server:\n  port: 1234\n"), 0o600); err != nil {
		t.Fatalf("WriteFile(config): %v", err)
	}
	for name, content := range map[string]string{
		"heartbeat_state.json":          `{"last_run":"2026-06-16T10:00:00Z"}`,
		"embeddings_reset_pending.json": `{"reason":"test"}`,
	} {
		if err := os.WriteFile(filepath.Join(dataDir, name), []byte(content), 0o600); err != nil {
			t.Fatalf("WriteFile(%s): %v", name, err)
		}
	}

	cfg := &config.Config{ConfigPath: configPath}
	cfg.Directories.DataDir = dataDir
	cfg.Directories.PromptsDir = promptsDir
	cfg.Directories.SkillsDir = skillsDir
	cfg.Directories.ToolsDir = toolsDir
	cfg.Directories.WorkspaceDir = workdir
	s := &Server{Cfg: cfg, Logger: slog.Default()}

	req := httptest.NewRequest(http.MethodPost, "/api/backup/create", strings.NewReader(`{}`))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()

	handleBackupCreate(s).ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d; body=%s", rec.Code, http.StatusOK, rec.Body.String())
	}

	zr, err := zip.NewReader(bytes.NewReader(rec.Body.Bytes()), int64(rec.Body.Len()))
	if err != nil {
		t.Fatalf("zip.NewReader: %v", err)
	}
	entries := map[string]bool{}
	for _, f := range zr.File {
		entries[f.Name] = true
	}
	for _, want := range []string{
		"data/heartbeat_state.json",
		"data/embeddings_reset_pending.json",
	} {
		if !entries[want] {
			t.Fatalf("backup missing %s; entries=%v", want, entries)
		}
	}
}

func TestHandleBackupCreateFailsWhenRequestedDirectoryContainsOversizedFile(t *testing.T) {
	t.Parallel()

	instanceRoot := t.TempDir()
	dataDir := filepath.Join(instanceRoot, "data")
	promptsDir := filepath.Join(instanceRoot, "prompts")
	skillsDir := filepath.Join(instanceRoot, "agent_workspace", "skills")
	toolsDir := filepath.Join(instanceRoot, "agent_workspace", "tools")
	workdir := filepath.Join(instanceRoot, "agent_workspace", "workdir")
	vectorDir := filepath.Join(dataDir, "vectordb")
	for _, dir := range []string{dataDir, promptsDir, skillsDir, toolsDir, workdir, vectorDir} {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			t.Fatalf("MkdirAll(%s): %v", dir, err)
		}
	}

	configPath := filepath.Join(instanceRoot, "config.yaml")
	if err := os.WriteFile(configPath, []byte("server:\n  port: 1234\n"), 0o600); err != nil {
		t.Fatalf("WriteFile(config): %v", err)
	}
	oversizedPath := filepath.Join(vectorDir, "oversized.bin")
	f, err := os.Create(oversizedPath)
	if err != nil {
		t.Fatalf("Create oversized file: %v", err)
	}
	if err := f.Truncate(101 << 20); err != nil {
		_ = f.Close()
		t.Fatalf("Truncate oversized file: %v", err)
	}
	if err := f.Close(); err != nil {
		t.Fatalf("Close oversized file: %v", err)
	}

	cfg := &config.Config{ConfigPath: configPath}
	cfg.Directories.DataDir = dataDir
	cfg.Directories.PromptsDir = promptsDir
	cfg.Directories.SkillsDir = skillsDir
	cfg.Directories.ToolsDir = toolsDir
	cfg.Directories.WorkspaceDir = workdir
	cfg.Directories.VectorDBDir = vectorDir
	s := &Server{Cfg: cfg, Logger: slog.Default()}

	req := httptest.NewRequest(http.MethodPost, "/api/backup/create", strings.NewReader(`{"include_vectordb":true}`))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()

	handleBackupCreate(s).ServeHTTP(rec, req)

	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("status = %d, want %d; body=%s", rec.Code, http.StatusInternalServerError, rec.Body.String())
	}
}

func TestEncryptedBackupRestoresTokenStoreWithNewVaultKey(t *testing.T) {
	t.Parallel()

	sourceRoot := t.TempDir()
	sourceData := filepath.Join(sourceRoot, "data")
	if err := os.MkdirAll(sourceData, 0o755); err != nil {
		t.Fatalf("MkdirAll(sourceData): %v", err)
	}
	sourceConfig := filepath.Join(sourceRoot, "config.yaml")
	if err := os.WriteFile(sourceConfig, []byte("server:\n  port: 1234\n"), 0o600); err != nil {
		t.Fatalf("WriteFile(source config): %v", err)
	}
	sourceVault := newTestVault(t, filepath.Join(sourceData, "vault.bin"), "01")
	sourceTM, err := security.NewTokenManager(sourceVault, filepath.Join(sourceData, "tokens.json"))
	if err != nil {
		t.Fatalf("NewTokenManager(source): %v", err)
	}
	if _, _, err := sourceTM.Create("admin token", []string{"admin"}, nil); err != nil {
		t.Fatalf("Create token: %v", err)
	}

	sourceCfg := &config.Config{ConfigPath: sourceConfig}
	sourceCfg.Directories.DataDir = sourceData
	sourceCfg.Directories.PromptsDir = filepath.Join(sourceRoot, "prompts")
	sourceCfg.Directories.SkillsDir = filepath.Join(sourceRoot, "agent_workspace", "skills")
	sourceCfg.Directories.ToolsDir = filepath.Join(sourceRoot, "agent_workspace", "tools")
	sourceCfg.Directories.WorkspaceDir = filepath.Join(sourceRoot, "agent_workspace", "workdir")
	for _, dir := range []string{sourceCfg.Directories.PromptsDir, sourceCfg.Directories.SkillsDir, sourceCfg.Directories.ToolsDir, sourceCfg.Directories.WorkspaceDir} {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			t.Fatalf("MkdirAll(%s): %v", dir, err)
		}
	}
	sourceServer := &Server{Cfg: sourceCfg, Vault: sourceVault, Logger: slog.Default()}

	createReq := httptest.NewRequest(http.MethodPost, "/api/backup/create", strings.NewReader(`{"password":"portable"}`))
	createReq.Header.Set("Content-Type", "application/json")
	createRec := httptest.NewRecorder()
	handleBackupCreate(sourceServer).ServeHTTP(createRec, createReq)
	if createRec.Code != http.StatusOK {
		t.Fatalf("create status = %d, want %d; body=%s", createRec.Code, http.StatusOK, createRec.Body.String())
	}

	destRoot := t.TempDir()
	destData := filepath.Join(destRoot, "data")
	if err := os.MkdirAll(destData, 0o755); err != nil {
		t.Fatalf("MkdirAll(destData): %v", err)
	}
	destConfig := filepath.Join(destRoot, "config.yaml")
	if err := os.WriteFile(destConfig, []byte("server:\n  port: 4321\n"), 0o600); err != nil {
		t.Fatalf("WriteFile(dest config): %v", err)
	}
	destVault := newTestVault(t, filepath.Join(destData, "vault.bin"), "02")
	destCfg := &config.Config{ConfigPath: destConfig}
	destCfg.Directories.DataDir = destData
	destServer := &Server{Cfg: destCfg, Vault: destVault, Logger: slog.Default()}

	body := &bytes.Buffer{}
	writer := multipart.NewWriter(body)
	part, err := writer.CreateFormFile("file", "backup.ago")
	if err != nil {
		t.Fatalf("CreateFormFile: %v", err)
	}
	if _, err := part.Write(createRec.Body.Bytes()); err != nil {
		t.Fatalf("Write upload: %v", err)
	}
	if err := writer.WriteField("password", "portable"); err != nil {
		t.Fatalf("WriteField(password): %v", err)
	}
	if err := writer.Close(); err != nil {
		t.Fatalf("Close multipart: %v", err)
	}

	importReq := httptest.NewRequest(http.MethodPost, "/api/backup/import", body)
	importReq.Header.Set("Content-Type", writer.FormDataContentType())
	importRec := httptest.NewRecorder()
	handleBackupImport(destServer).ServeHTTP(importRec, importReq)
	if importRec.Code != http.StatusOK {
		t.Fatalf("import status = %d, want %d; body=%s", importRec.Code, http.StatusOK, importRec.Body.String())
	}

	// A token store the instance does not know yet needs explicit confirmation.
	assertAwaitingConfirmationThenConfirm(t, destServer, importRec, 1)
	applyPendingRestoreForTest(t, destServer.Cfg.ConfigPath)
	destTM, err := security.NewTokenManager(destVault, filepath.Join(destData, "tokens.json"))
	if err != nil {
		t.Fatalf("NewTokenManager(dest): %v", err)
	}
	if got := len(destTM.List()); got != 1 {
		t.Fatalf("restored token count = %d, want 1", got)
	}
}

func newBackupCreateTestServer(t *testing.T) *Server {
	t.Helper()
	instanceRoot := t.TempDir()
	dataDir := filepath.Join(instanceRoot, "data")
	if err := os.MkdirAll(dataDir, 0o755); err != nil {
		t.Fatalf("MkdirAll(data): %v", err)
	}
	configPath := filepath.Join(instanceRoot, "config.yaml")
	if err := os.WriteFile(configPath, []byte("server:\n  port: 1234\n"), 0o600); err != nil {
		t.Fatalf("WriteFile(config): %v", err)
	}
	cfg := &config.Config{ConfigPath: configPath}
	cfg.Directories.DataDir = dataDir
	return &Server{Cfg: cfg, Logger: slog.Default()}
}

func TestHandleBackupCreateRejectsBadBodies(t *testing.T) {
	t.Parallel()

	cases := map[string]string{
		"oversize body":     `{"password":"` + strings.Repeat("a", backupCreateMaxBodyBytes) + `"}`,
		"invalid json":      `{"password":`,
		"password too long": `{"password":"` + strings.Repeat("a", backupCreateMaxPasswordBytes+1) + `"}`,
	}
	for name, body := range cases {
		body := body
		t.Run(name, func(t *testing.T) {
			s := newBackupCreateTestServer(t)
			req := httptest.NewRequest(http.MethodPost, "/api/backup/create", strings.NewReader(body))
			rec := httptest.NewRecorder()
			handleBackupCreate(s).ServeHTTP(rec, req)
			if rec.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, want 400; body=%.200s", rec.Code, rec.Body.String())
			}
			if rec.Header().Get("Content-Disposition") != "" {
				t.Fatalf("unexpected archive download for %s", name)
			}
		})
	}
}

func TestHandleBackupCreateEmptyBodyStillCreatesPlainBackup(t *testing.T) {
	t.Parallel()

	s := newBackupCreateTestServer(t)
	// Plain-text backups are refused only when config secrets exist; this one has none.
	req := httptest.NewRequest(http.MethodPost, "/api/backup/create", strings.NewReader(""))
	rec := httptest.NewRecorder()
	handleBackupCreate(s).ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body=%.200s", rec.Code, rec.Body.String())
	}
}

// Not parallel: swaps the package-level export seam.
func TestHandleBackupCreateAbortsWhenVaultExportFails(t *testing.T) {
	orig := exportVaultSecretsFn
	exportVaultSecretsFn = func(*security.Vault, string) ([]byte, error) {
		return nil, io.ErrUnexpectedEOF
	}
	t.Cleanup(func() { exportVaultSecretsFn = orig })

	s := newBackupCreateTestServer(t)
	s.Vault = newTestVault(t, filepath.Join(filepath.Dir(s.Cfg.ConfigPath), "data", "vault.bin"), "01")
	req := httptest.NewRequest(http.MethodPost, "/api/backup/create", strings.NewReader(`{"password":"portable"}`))
	rec := httptest.NewRecorder()
	handleBackupCreate(s).ServeHTTP(rec, req)
	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("status = %d, want 500; body=%.200s", rec.Code, rec.Body.String())
	}
	if !strings.Contains(rec.Body.String(), "backup aborted") {
		t.Fatalf("body = %s, want abort message", rec.Body.String())
	}
	if rec.Header().Get("Content-Disposition") != "" {
		t.Fatal("unexpected archive download")
	}
}
