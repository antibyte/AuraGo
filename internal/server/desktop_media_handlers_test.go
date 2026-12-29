package server

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/config"
	"aurago/internal/desktop"
)

func TestDesktopMediaMountFilesAPI(t *testing.T) {
	t.Parallel()

	srv, dataDir := testDesktopMediaServer(t)
	audioDir := filepath.Join(dataDir, "audio")
	if err := os.MkdirAll(audioDir, 0o755); err != nil {
		t.Fatalf("mkdir audio: %v", err)
	}
	if err := os.WriteFile(filepath.Join(audioDir, "song.mp3"), []byte("mp3"), 0o644); err != nil {
		t.Fatalf("write song: %v", err)
	}

	req := httptest.NewRequest(http.MethodGet, "/api/desktop/files?path=Music", nil)
	rr := httptest.NewRecorder()
	handleDesktopFiles(srv)(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("status = %d body = %s", rr.Code, rr.Body.String())
	}
	var resp struct {
		Files []struct {
			Name      string `json:"name"`
			Path      string `json:"path"`
			WebPath   string `json:"web_path"`
			MediaKind string `json:"media_kind"`
			MIMEType  string `json:"mime_type"`
			Mount     string `json:"mount"`
		} `json:"files"`
	}
	if err := json.Unmarshal(rr.Body.Bytes(), &resp); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if len(resp.Files) != 1 {
		t.Fatalf("files = %+v", resp.Files)
	}
	got := resp.Files[0]
	if got.Name != "song.mp3" || got.Path != "Music/song.mp3" || got.WebPath != "/files/audio/song.mp3" || got.MediaKind != "audio" || got.MIMEType != "audio/mpeg" || got.Mount != "Music" {
		t.Fatalf("unexpected file entry: %+v", got)
	}
}

func TestDesktopMediaMountFilesAPIRecursivePagination(t *testing.T) {
	t.Parallel()

	srv, dataDir := testDesktopMediaServer(t)
	audioDir := filepath.Join(dataDir, "audio")
	if err := os.MkdirAll(filepath.Join(audioDir, "sets"), 0o755); err != nil {
		t.Fatalf("mkdir nested audio: %v", err)
	}
	for _, path := range []string{"song.mp3", "sets/live.ogg", "sets/demo.opus"} {
		if err := os.WriteFile(filepath.Join(audioDir, filepath.FromSlash(path)), []byte("audio"), 0o644); err != nil {
			t.Fatalf("write %s: %v", path, err)
		}
	}

	req := httptest.NewRequest(http.MethodGet, "/api/desktop/files?path=Music&recursive=true&limit=2", nil)
	rr := httptest.NewRecorder()
	handleDesktopFiles(srv)(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("status = %d body = %s", rr.Code, rr.Body.String())
	}
	var resp struct {
		Files   []struct{ Path string } `json:"files"`
		HasMore bool                    `json:"has_more"`
		Limit   int                     `json:"limit"`
		Offset  int                     `json:"offset"`
	}
	if err := json.Unmarshal(rr.Body.Bytes(), &resp); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if len(resp.Files) != 2 || !resp.HasMore || resp.Limit != 2 || resp.Offset != 0 {
		t.Fatalf("unexpected first page: %+v", resp)
	}

	req = httptest.NewRequest(http.MethodGet, "/api/desktop/files?path=Music&recursive=true&limit=2&offset=2", nil)
	rr = httptest.NewRecorder()
	handleDesktopFiles(srv)(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("status = %d body = %s", rr.Code, rr.Body.String())
	}
	resp = struct {
		Files   []struct{ Path string } `json:"files"`
		HasMore bool                    `json:"has_more"`
		Limit   int                     `json:"limit"`
		Offset  int                     `json:"offset"`
	}{}
	if err := json.Unmarshal(rr.Body.Bytes(), &resp); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if len(resp.Files) != 1 || resp.HasMore || resp.Offset != 2 {
		t.Fatalf("unexpected second page: %+v", resp)
	}
}

func TestDesktopMediaMountFilePatchAndDeleteAPI(t *testing.T) {
	t.Parallel()

	srv, dataDir := testDesktopMediaServer(t)
	photosDir := filepath.Join(dataDir, "generated_images")
	if err := os.MkdirAll(photosDir, 0o755); err != nil {
		t.Fatalf("mkdir photos: %v", err)
	}
	if err := os.WriteFile(filepath.Join(photosDir, "old.png"), []byte("png"), 0o644); err != nil {
		t.Fatalf("write image: %v", err)
	}

	patchBody := []byte(`{"old_path":"Photos/old.png","new_path":"Photos/new.png"}`)
	req := httptest.NewRequest(http.MethodPatch, "/api/desktop/file", bytes.NewReader(patchBody))
	req.Header.Set("If-None-Match", "*")
	rr := httptest.NewRecorder()
	handleDesktopFile(srv)(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("patch status = %d body = %s", rr.Code, rr.Body.String())
	}
	if _, err := os.Stat(filepath.Join(photosDir, "new.png")); err != nil {
		t.Fatalf("renamed image missing: %v", err)
	}

	req = httptest.NewRequest(http.MethodDelete, "/api/desktop/file?path=Photos/new.png", nil)
	rr = httptest.NewRecorder()
	handleDesktopFile(srv)(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("delete status = %d body = %s", rr.Code, rr.Body.String())
	}
	if _, err := os.Stat(filepath.Join(photosDir, "new.png")); !os.IsNotExist(err) {
		t.Fatalf("image still exists or unexpected stat error: %v", err)
	}

	req = httptest.NewRequest(http.MethodPatch, "/api/desktop/file", strings.NewReader(`{"old_path":"Music/a.mp3","new_path":"Photos/a.mp3"}`))
	req.Header.Set("If-None-Match", "*")
	rr = httptest.NewRecorder()
	handleDesktopFile(srv)(rr, req)
	if rr.Code != http.StatusBadRequest {
		t.Fatalf("cross-mount patch status = %d, want 400", rr.Code)
	}
}

func TestDesktopPreviewServesWorkspaceImagesInline(t *testing.T) {
	t.Parallel()

	srv, _ := testDesktopMediaServer(t)
	imageDir := filepath.Join(srv.Cfg.VirtualDesktop.WorkspaceDir, "Pictures")
	if err := os.MkdirAll(imageDir, 0o755); err != nil {
		t.Fatalf("mkdir pictures: %v", err)
	}
	imageBytes := []byte{0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n', 0, 0, 0, 0}
	if err := os.WriteFile(filepath.Join(imageDir, "sample.png"), imageBytes, 0o644); err != nil {
		t.Fatalf("write image: %v", err)
	}

	req := httptest.NewRequest(http.MethodGet, "/api/desktop/preview?path=Pictures/sample.png", nil)
	rr := httptest.NewRecorder()
	handleDesktopPreview(srv)(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("status = %d body = %s", rr.Code, rr.Body.String())
	}
	if got := rr.Header().Get("Content-Type"); !strings.HasPrefix(got, "image/png") {
		t.Fatalf("content type = %q, want image/png", got)
	}
	if got := rr.Header().Get("Content-Disposition"); !strings.Contains(got, "inline") || !strings.Contains(got, "sample.png") {
		t.Fatalf("content disposition = %q", got)
	}
	if !bytes.Equal(rr.Body.Bytes(), imageBytes) {
		t.Fatalf("preview body = %v, want %v", rr.Body.Bytes(), imageBytes)
	}
}

func TestDesktopPreviewRejectsNonImages(t *testing.T) {
	t.Parallel()

	srv, _ := testDesktopMediaServer(t)
	docDir := filepath.Join(srv.Cfg.VirtualDesktop.WorkspaceDir, "Documents")
	if err := os.MkdirAll(docDir, 0o755); err != nil {
		t.Fatalf("mkdir documents: %v", err)
	}
	if err := os.WriteFile(filepath.Join(docDir, "note.txt"), []byte("hello"), 0o644); err != nil {
		t.Fatalf("write text: %v", err)
	}

	req := httptest.NewRequest(http.MethodGet, "/api/desktop/preview?path=Documents/note.txt", nil)
	rr := httptest.NewRecorder()
	handleDesktopPreview(srv)(rr, req)
	if rr.Code != http.StatusUnsupportedMediaType {
		t.Fatalf("status = %d body = %s", rr.Code, rr.Body.String())
	}
}

func TestDesktopUploadAndDownloadPreserveBinaryOfficeBytes(t *testing.T) {
	t.Parallel()

	srv, _ := testDesktopMediaServer(t)
	payload := []byte{0x50, 0x4b, 0x03, 0x04, 0x00, 0xff, 0x10, 0x80, 0x00, 0x01}
	body := &bytes.Buffer{}
	writer := multipart.NewWriter(body)
	if err := writer.WriteField("path", "Documents"); err != nil {
		t.Fatalf("write path field: %v", err)
	}
	part, err := writer.CreateFormFile("file", "book.xlsx")
	if err != nil {
		t.Fatalf("create file part: %v", err)
	}
	if _, err := part.Write(payload); err != nil {
		t.Fatalf("write file part: %v", err)
	}
	if err := writer.Close(); err != nil {
		t.Fatalf("close multipart: %v", err)
	}

	req := httptest.NewRequest(http.MethodPost, "/api/desktop/upload", body)
	req.Header.Set("Content-Type", writer.FormDataContentType())
	req.Header.Set("If-None-Match", "*")
	rr := httptest.NewRecorder()
	handleDesktopUpload(srv)(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("upload status = %d body = %s", rr.Code, rr.Body.String())
	}

	req = httptest.NewRequest(http.MethodGet, "/api/desktop/download?path=Documents/book.xlsx", nil)
	rr = httptest.NewRecorder()
	handleDesktopDownload(srv)(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("download status = %d body = %s", rr.Code, rr.Body.String())
	}
	got, err := io.ReadAll(rr.Body)
	if err != nil {
		t.Fatalf("read download: %v", err)
	}
	if !bytes.Equal(got, payload) {
		t.Fatalf("download bytes = %v, want %v", got, payload)
	}
	if got := rr.Header().Get("Content-Disposition"); !strings.Contains(got, "attachment") || !strings.Contains(got, "book.xlsx") {
		t.Fatalf("content disposition = %q", got)
	}
}

func TestHandleDesktopUploadUniqueAvoidsOverwrite(t *testing.T) {
	t.Parallel()

	srv, _ := testDesktopMediaServer(t)
	ctx := context.Background()
	svc, _, err := srv.getDesktopService(ctx)
	if err != nil {
		t.Fatalf("getDesktopService: %v", err)
	}

	firstResp := uploadDesktopFile(t, srv, "Desktop", "report.txt", "first", true)
	if firstResp.Path != "Desktop/report.txt" {
		t.Fatalf("first path = %q, want Desktop/report.txt", firstResp.Path)
	}
	secondResp := uploadDesktopFile(t, srv, "Desktop", "report.txt", "second", true)
	if secondResp.Path != "Desktop/report (1).txt" {
		t.Fatalf("second path = %q, want Desktop/report (1).txt", secondResp.Path)
	}

	firstData, _, err := svc.ReadFileBytes(ctx, "Desktop/report.txt")
	if err != nil {
		t.Fatalf("read first file: %v", err)
	}
	if string(firstData) != "first" {
		t.Fatalf("first file = %q, want first", string(firstData))
	}
	secondData, _, err := svc.ReadFileBytes(ctx, "Desktop/report (1).txt")
	if err != nil {
		t.Fatalf("read second file: %v", err)
	}
	if string(secondData) != "second" {
		t.Fatalf("second file = %q, want second", string(secondData))
	}
}

func TestHandleDesktopUploadReplacesObservedVersion(t *testing.T) {
	t.Parallel()

	srv, _ := testDesktopMediaServer(t)
	ctx := context.Background()
	svc, _, err := srv.getDesktopService(ctx)
	if err != nil {
		t.Fatalf("getDesktopService: %v", err)
	}

	uploadDesktopFile(t, srv, "Desktop", "report.txt", "first", false)
	secondResp := uploadDesktopFile(t, srv, "Desktop", "report.txt", "second", false, desktop.NoteVersion([]byte("first")))
	if secondResp.Path != "Desktop/report.txt" {
		t.Fatalf("second path = %q, want Desktop/report.txt", secondResp.Path)
	}

	data, _, err := svc.ReadFileBytes(ctx, "Desktop/report.txt")
	if err != nil {
		t.Fatalf("read file: %v", err)
	}
	if string(data) != "second" {
		t.Fatalf("file = %q, want second", string(data))
	}
}

type desktopUploadJSON struct {
	Status string `json:"status"`
	Path   string `json:"path"`
}

func uploadDesktopFile(t *testing.T, srv *Server, destPath, filename, content string, unique bool, versions ...string) desktopUploadJSON {
	t.Helper()
	body := &bytes.Buffer{}
	writer := multipart.NewWriter(body)
	if err := writer.WriteField("path", destPath); err != nil {
		t.Fatalf("write path field: %v", err)
	}
	if unique {
		if err := writer.WriteField("unique", "1"); err != nil {
			t.Fatalf("write unique field: %v", err)
		}
	}
	part, err := writer.CreateFormFile("file", filename)
	if err != nil {
		t.Fatalf("create file part: %v", err)
	}
	if _, err := part.Write([]byte(content)); err != nil {
		t.Fatalf("write file part: %v", err)
	}
	if err := writer.Close(); err != nil {
		t.Fatalf("close multipart: %v", err)
	}

	req := httptest.NewRequest(http.MethodPost, "/api/desktop/upload", body)
	req.Header.Set("Content-Type", writer.FormDataContentType())
	if len(versions) > 0 {
		req.Header.Set("If-Match", versions[0])
	} else {
		req.Header.Set("If-None-Match", "*")
	}
	rr := httptest.NewRecorder()
	handleDesktopUpload(srv)(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("upload status = %d body = %s", rr.Code, rr.Body.String())
	}
	var resp desktopUploadJSON
	if err := json.Unmarshal(rr.Body.Bytes(), &resp); err != nil {
		t.Fatalf("decode upload response: %v", err)
	}
	return resp
}

func TestDesktopDownloadTextPreviewRanges(t *testing.T) {
	s, reader, _, _ := desktopWorkspaceHandlerFixture(t)
	svc, _, err := s.getDesktopService(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	for _, size := range []int{0, 26, 70000} {
		data := bytes.Repeat([]byte("x"), size)
		if err := svc.WriteFileBytes(context.Background(), "Shared/preview.html", data, desktop.SourceUser); err != nil {
			t.Fatal(err)
		}
		req := httptest.NewRequest(http.MethodGet, "/api/desktop/download?path=Shared/preview.html", nil)
		req.Header.Set("Authorization", "Bearer "+reader)
		req.Header.Set("Range", "bytes=0-65535")
		w := httptest.NewRecorder()
		handleDesktopDownload(s)(w, req)
		status := http.StatusPartialContent
		if size == 0 {
			status = http.StatusOK
		}
		if w.Code != status || !bytes.Equal(w.Body.Bytes(), data[:min(size, 64<<10)]) ||
			w.Header().Get("ETag") != desktop.NoteVersion(data) || !strings.HasPrefix(w.Header().Get("Content-Disposition"), "attachment") {
			t.Fatalf("preview for %d bytes: status=%d length=%d", size, w.Code, w.Body.Len())
		}
	}
}

func TestDesktopDownloadCanServeMediaInline(t *testing.T) {
	t.Parallel()

	srv, _ := testDesktopMediaServer(t)
	audioDir := filepath.Join(srv.Cfg.VirtualDesktop.WorkspaceDir, "Documents")
	if err := os.MkdirAll(audioDir, 0o755); err != nil {
		t.Fatalf("mkdir documents: %v", err)
	}
	if err := os.WriteFile(filepath.Join(audioDir, "song.mp3"), []byte("mp3"), 0o644); err != nil {
		t.Fatalf("write audio: %v", err)
	}

	req := httptest.NewRequest(http.MethodGet, "/api/desktop/download?path=Documents/song.mp3&inline=1", nil)
	rr := httptest.NewRecorder()
	handleDesktopDownload(srv)(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("download status = %d body = %s", rr.Code, rr.Body.String())
	}
	if got := rr.Header().Get("Content-Type"); !strings.HasPrefix(got, "audio/mpeg") {
		t.Fatalf("content type = %q, want audio/mpeg", got)
	}
	if got := rr.Header().Get("Content-Disposition"); !strings.Contains(got, "inline") || !strings.Contains(got, "song.mp3") {
		t.Fatalf("content disposition = %q", got)
	}
}

func testDesktopMediaServer(t *testing.T) (*Server, string) {
	t.Helper()
	tmp := t.TempDir()
	dataDir := filepath.Join(tmp, "data")
	cfg := &config.Config{}
	cfg.VirtualDesktop.Enabled = true
	cfg.VirtualDesktop.WorkspaceDir = filepath.Join(tmp, "workspace", "virtual_desktop")
	cfg.SQLite.VirtualDesktopPath = filepath.Join(tmp, "virtual_desktop.db")
	cfg.SQLite.MediaRegistryPath = filepath.Join(tmp, "media_registry.db")
	cfg.SQLite.ImageGalleryPath = filepath.Join(tmp, "image_gallery.db")
	cfg.Directories.DataDir = dataDir
	cfg.Directories.WorkspaceDir = filepath.Join(tmp, "workspace")
	cfg.Tools.DocumentCreator.OutputDir = filepath.Join(dataDir, "documents")
	srv := newServerFromOptions(StartOptions{
		Cfg:          cfg,
		Logger:       slog.Default(),
		AccessLogger: slog.Default(),
		ShutdownCh:   make(chan struct{}),
	})
	t.Cleanup(func() {
		srv.DesktopMu.Lock()
		if srv.DesktopService != nil {
			_ = srv.DesktopService.Close()
		}
		srv.DesktopMu.Unlock()
	})
	return srv, dataDir
}
