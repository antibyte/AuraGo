package server

import (
	"archive/zip"
	"bytes"
	"crypto/rand"
	"database/sql"
	"errors"
	"io"
	"log/slog"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/httpstream"
)

func TestAGO2Stream(t *testing.T) {
	const password = "correct horse"
	const record = ago2ChunkSize + ago2TagSize
	dir := t.TempDir()
	decrypt := func(data []byte, password string) ([]byte, error) {
		file, err := agoDecryptToFile(bytes.NewReader(data), int64(len(data)), password, dir)
		if err != nil {
			return nil, err
		}
		defer os.Remove(file.Name())
		defer file.Close()
		return os.ReadFile(file.Name())
	}
	var archive []byte // the last and largest: three full chunks and a rest
	for _, size := range []int{0, 1, ago2ChunkSize, ago2ChunkSize + 1, 3*ago2ChunkSize + 5} {
		plain := make([]byte, size)
		if _, err := rand.Read(plain); err != nil {
			t.Fatal(err)
		}
		var out bytes.Buffer
		if err := agoEncryptStream(&out, bytes.NewReader(plain), password); err != nil {
			t.Fatal(err)
		}
		if int64(out.Len()) != agoEncryptedSize(int64(size)) {
			t.Fatalf("size %d: encrypted %d, announced %d", size, out.Len(), agoEncryptedSize(int64(size)))
		}
		got, err := decrypt(out.Bytes(), password)
		if err != nil || !bytes.Equal(got, plain) {
			t.Fatalf("size %d: round trip failed: %v", size, err)
		}
		archive = out.Bytes()
	}
	chunk := func(i int) []byte { return archive[ago2HeaderSize+i*record : ago2HeaderSize+(i+1)*record] }
	header, rest := archive[:ago2HeaderSize], archive[ago2HeaderSize+3*record:]
	changedHeader := bytes.Clone(archive)
	changedHeader[ago2HeaderSize-1] ^= 1
	for name, data := range map[string][]byte{
		"cut at a chunk border": archive[:ago2HeaderSize+3*record],
		"cut inside a chunk":    archive[:ago2HeaderSize+record+100],
		"header only":           header,
		"swapped chunks":        slices.Concat(header, chunk(1), chunk(0), chunk(2), rest),
		"repeated chunk":        slices.Concat(header, chunk(0), chunk(0), chunk(1), chunk(2), rest),
		"appended chunk":        slices.Concat(archive, chunk(0)),
		"changed header":        changedHeader,
	} {
		if _, err := decrypt(data, password); !errors.Is(err, errAGODecrypt) {
			t.Errorf("%s: error = %v", name, err)
		}
	}
	if _, err := decrypt(archive, "wrong"); !errors.Is(err, errAGODecrypt) {
		t.Errorf("wrong password: error = %v", err)
	}
	if left, _ := os.ReadDir(dir); len(left) != 0 {
		t.Fatalf("temporary files left: %v", left)
	}
}

func newBackupStreamServer(t *testing.T) (*Server, string) {
	t.Helper()
	root := t.TempDir()
	cfg := &config.Config{ConfigPath: filepath.Join(root, "config.yaml")}
	cfg.Directories.DataDir = filepath.Join(root, "data")
	if err := os.MkdirAll(filepath.Join(root, "data", "documents"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(cfg.ConfigPath, []byte("server:\n  port: 1234\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	return &Server{Cfg: cfg, Logger: slog.Default()}, root
}

// listenerWithTimeouts mirrors newAgentHTTPServer with short limits.
func listenerWithTimeouts(t *testing.T, handler http.Handler, timeout time.Duration) *httptest.Server {
	t.Helper()
	server := httptest.NewUnstartedServer(httpstream.WithWriteTimeout(handler, timeout))
	server.Config.ReadTimeout, server.Config.WriteTimeout = timeout, timeout
	server.Start()
	t.Cleanup(server.Close)
	return server
}

func backupImportForm(t *testing.T, name string, archive []byte, password string) (string, []byte) {
	t.Helper()
	var body bytes.Buffer
	form := multipart.NewWriter(&body)
	part, err := form.CreateFormFile("file", name)
	if err != nil {
		t.Fatal(err)
	}
	part.Write(archive)
	form.WriteField("password", password)
	form.Close()
	return form.FormDataContentType(), body.Bytes()
}

func backupStateZip(t *testing.T, entry string) []byte {
	t.Helper()
	var out bytes.Buffer
	zw := zip.NewWriter(&out)
	w, err := zw.Create(entry)
	if err != nil {
		t.Fatal(err)
	}
	w.Write([]byte(`{"restored":true}`))
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	return out.Bytes()
}

func importBackupForTest(s *Server, contentType string, body []byte) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodPost, "/api/backup/import", bytes.NewReader(body))
	req.Header.Set("Content-Type", contentType)
	rec := httptest.NewRecorder()
	handleBackupImport(s).ServeHTTP(rec, req)
	return rec
}

func TestBackupImportReadsOldAndNewEncryptedArchives(t *testing.T) {
	plain := backupStateZip(t, "data/state.json")
	old, err := encryptAGO(plain, "secret")
	if err != nil {
		t.Fatal(err)
	}
	var current bytes.Buffer
	if err := agoEncryptStream(&current, bytes.NewReader(plain), "secret"); err != nil {
		t.Fatal(err)
	}
	for name, archive := range map[string][]byte{"AGOE": old, "AGO2": current.Bytes()} {
		s, root := newBackupStreamServer(t)
		contentType, body := backupImportForm(t, "backup.ago", archive, "secret")
		if rec := importBackupForTest(s, contentType, body); rec.Code != http.StatusOK {
			t.Fatalf("%s: %d %s", name, rec.Code, rec.Body)
		}
		if left, _ := os.ReadDir(filepath.Join(root, "data", backupTempDirName)); len(left) != 0 {
			t.Fatalf("%s: temporary files left: %v", name, left)
		}
		contentType, body = backupImportForm(t, "backup.ago", archive, "")
		if rec := importBackupForTest(s, contentType, body); !strings.Contains(rec.Body.String(), "password_required") {
			t.Fatalf("%s without password: %d %s", name, rec.Code, rec.Body)
		}
	}
}

func TestBackupTempDirectoryStaysPrivate(t *testing.T) {
	s, root := newBackupStreamServer(t)
	dataDir := filepath.Join(root, "data")
	leftover := filepath.Join(dataDir, backupTempDirName, "aurago-backup-old", "archive.ago")
	outside := filepath.Join(t.TempDir(), "keep")
	for _, file := range []string{leftover, outside} {
		os.MkdirAll(filepath.Dir(file), 0o755)
		if err := os.WriteFile(file, []byte("x"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	linked := os.Symlink(filepath.Dir(outside), filepath.Join(dataDir, backupTempDirName, "link")) == nil

	// A configured directory that contains the data directory must not pull the temp files in.
	s.Cfg.Directories.WorkspaceDir = root
	rec := httptest.NewRecorder()
	handleBackupCreate(s).ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/backup/create", strings.NewReader(`{"include_workdir":true}`)))
	if rec.Code != http.StatusOK {
		t.Fatal(rec.Code, rec.Body.String())
	}
	zr, err := zip.NewReader(bytes.NewReader(rec.Body.Bytes()), int64(rec.Body.Len()))
	if err != nil {
		t.Fatal(err)
	}
	for _, f := range zr.File {
		if strings.Contains(f.Name, backupTempDirName) {
			t.Fatalf("temp file in backup: %s", f.Name)
		}
	}

	clearBackupTemp(dataDir, slog.Default())
	if _, err := os.Stat(leftover); !os.IsNotExist(err) {
		t.Fatalf("leftover not removed: %v", err)
	}
	if _, err := os.Stat(outside); linked && err != nil {
		t.Fatalf("cleanup followed a link: %v", err)
	}

	contentType, body := backupImportForm(t, "backup.ago", backupStateZip(t, "data/.Backup-Tmp/x.json"), "")
	if rec := importBackupForTest(s, contentType, body); rec.Code != http.StatusBadRequest || !strings.Contains(rec.Body.String(), "unsupported restore paths") {
		t.Fatalf("restore into temp directory: %d %s", rec.Code, rec.Body)
	}
}

func TestBackupCreateOutlivesListenerTimeouts(t *testing.T) {
	s, _ := newBackupStreamServer(t)
	s.Cfg.SQLite.PlannerPath = createSQLiteBackupFixture(t, filepath.Join(s.Cfg.Directories.DataDir, "planner.db"))
	server := listenerWithTimeouts(t, handleBackupCreate(s), 300*time.Millisecond)
	// Stall the build beyond both listener limits.
	s.findItMu.Lock()
	time.AfterFunc(900*time.Millisecond, s.findItMu.Unlock)
	resp, err := http.Post(server.URL, "application/json", strings.NewReader(`{}`))
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	data, err := io.ReadAll(resp.Body)
	if err != nil || resp.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, read = %v, body = %.200s", resp.StatusCode, err, data)
	}
	if _, err := zip.NewReader(bytes.NewReader(data), int64(len(data))); err != nil {
		t.Fatal(err)
	}
}

func createSQLiteBackupFixture(t *testing.T, path string) string {
	t.Helper()
	db, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if _, err := db.Exec(`CREATE TABLE t(v TEXT)`); err != nil {
		t.Fatal(err)
	}
	return path
}

func TestBackupImportUploadWindow(t *testing.T) {
	s, _ := newBackupStreamServer(t)
	s.backup.uploadIdle = 700 * time.Millisecond
	server := listenerWithTimeouts(t, handleBackupImport(s), 300*time.Millisecond)
	contentType, body := backupImportForm(t, "backup.ago", backupStateZip(t, "data/state.json"), "")
	post := func(send func(*io.PipeWriter)) (int, string) {
		reader, writer := io.Pipe()
		defer writer.Close()
		go send(writer)
		client := &http.Client{Timeout: 10 * time.Second}
		resp, err := client.Post(server.URL, contentType, reader)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		data, _ := io.ReadAll(resp.Body)
		return resp.StatusCode, string(data)
	}

	// Longer than the listener's read limit, never idle for long.
	status, answer := post(func(w *io.PipeWriter) {
		step := len(body)/8 + 1
		for start := 0; start < len(body); start += step {
			w.Write(body[start:min(start+step, len(body))])
			time.Sleep(100 * time.Millisecond)
		}
		w.Close()
	})
	if status != http.StatusOK {
		t.Fatalf("slow upload: %d %s", status, answer)
	}

	started := time.Now()
	status, answer = post(func(w *io.PipeWriter) { w.Write(body[:len(body)/2]) })
	if status != http.StatusBadRequest || !strings.Contains(answer, "Invalid backup upload") {
		t.Fatalf("idle upload: %d %s", status, answer)
	}
	if elapsed := time.Since(started); elapsed > 5*time.Second {
		t.Fatalf("idle upload dropped after %v", elapsed)
	}
}

func TestBackupRunsOneAtATimeWithoutBlockingFindIt(t *testing.T) {
	s, root := newBackupStreamServer(t)
	// Incompressible and larger than any socket buffer, so the download stalls while the client does not read.
	blob := make([]byte, 32<<20)
	rand.Read(blob)
	if err := os.WriteFile(filepath.Join(root, "data", "documents", "large.bin"), blob, 0o600); err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(handleBackupCreate(s))
	defer server.Close()
	create := func() *http.Response {
		resp, err := http.Post(server.URL, "application/json", strings.NewReader(`{}`))
		if err != nil {
			t.Fatal(err)
		}
		return resp
	}

	first := create()
	if first.StatusCode != http.StatusOK {
		t.Fatalf("first status = %d", first.StatusCode)
	}
	if !s.findItMu.TryLock() {
		t.Fatal("FindIt stays locked during the download")
	}
	s.findItMu.Unlock()
	busy := create()
	answer, _ := io.ReadAll(busy.Body)
	busy.Body.Close()
	if busy.StatusCode != http.StatusConflict || !strings.Contains(string(answer), `"error":"backup_busy"`) {
		t.Fatalf("second backup: %d %s", busy.StatusCode, answer)
	}
	contentType, body := backupImportForm(t, "backup.ago", backupStateZip(t, "data/state.json"), "")
	if rec := importBackupForTest(s, contentType, body); rec.Code != http.StatusConflict {
		t.Fatalf("import during backup: %d %s", rec.Code, rec.Body)
	}

	first.Body.Close() // disconnect mid-download
	deadline := time.Now().Add(10 * time.Second)
	for !s.backup.slot.TryLock() {
		if time.Now().After(deadline) {
			t.Fatal("slot still taken after the client disconnected")
		}
		time.Sleep(20 * time.Millisecond)
	}
	s.backup.slot.Unlock()
}
