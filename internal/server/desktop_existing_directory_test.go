package server

import (
	"archive/zip"
	"bytes"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/desktop"
)

func TestDesktopUploadDoesNotRecreateMovedDirectory(t *testing.T) {
	s := newDesktopFilesystemTestServer(t)
	svc, _, err := s.getDesktopService(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	const dir = "Documents/Before"
	if err := svc.CreateDirectory(t.Context(), dir, desktop.SourceUser); err != nil {
		t.Fatal(err)
	}

	// Pause a real multipart upload after the file header, then move its parent.
	reader, stream := io.Pipe()
	defer stream.Close()
	form := multipart.NewWriter(stream)
	req := httptest.NewRequest(http.MethodPost, "/api/desktop/upload", reader)
	req.Header.Set("Content-Type", form.FormDataContentType())
	req.Header.Set("If-None-Match", "*")
	req.Header.Set("X-AuraGo-Require-Directory", "1")
	resp := httptest.NewRecorder()
	done := make(chan struct{})
	go func() {
		defer close(done)
		defer reader.Close()
		handleDesktopUpload(s)(resp, req)
	}()
	if err := form.WriteField("path", dir); err != nil {
		t.Fatal(err)
	}
	file, err := form.CreateFormFile("file", "late.txt")
	if err != nil {
		t.Fatal(err)
	}
	if err := svc.MovePath(t.Context(), dir, "Documents/After", desktop.SourceUser); err != nil {
		t.Fatal(err)
	}
	if _, err := io.WriteString(file, "late data"); err != nil {
		t.Fatal(err)
	}
	if err := form.Close(); err != nil {
		t.Fatal(err)
	}
	stream.Close()
	<-done
	if resp.Code != http.StatusNotFound || !strings.Contains(resp.Body.String(), "File or folder not found") {
		t.Fatalf("upload after move: %d %s", resp.Code, resp.Body.String())
	}
	if _, err := os.Lstat(filepath.Join(svc.Config().WorkspaceDir, dir)); !os.IsNotExist(err) {
		t.Fatalf("upload recreated the original directory: %v", err)
	}
	entries, err := os.ReadDir(filepath.Join(svc.Config().WorkspaceDir, "Documents/After"))
	if err != nil || len(entries) != 0 {
		t.Fatalf("upload followed the moved directory: %v, %v", entries, err)
	}
}

func TestDesktopSelectedDirectoryMustStillExist(t *testing.T) {
	s := newDesktopFilesystemTestServer(t)
	svc, _, err := s.getDesktopService(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if err := svc.WriteFile(t.Context(), "Documents/a.txt", "a", desktop.SourceUser); err != nil {
		t.Fatal(err)
	}
	var empty bytes.Buffer
	if err := zip.NewWriter(&empty).Close(); err != nil {
		t.Fatal(err)
	}
	if err := svc.WriteFile(t.Context(), "Documents/empty.zip", empty.String(), desktop.SourceUser); err != nil {
		t.Fatal(err)
	}
	if err := svc.CreateArchive(t.Context(), []string{"Documents/a.txt"}, "Documents/a.zip", desktop.SourceUser); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		route, method, body string
		handler             http.HandlerFunc
	}{
		{"file", "PUT", `{"path":"Documents/gone/file.txt","content":"new"}`, handleDesktopFile(s)},
		{"directory", "POST", `{"path":"Documents/gone/subfolder"}`, handleDesktopDirectory(s)},
		{"copy", "POST", `{"source_path":"Documents/a.txt","dest_path":"Documents/gone/copy.txt"}`, handleDesktopCopy(s)},
		{"archive", "POST", `{"paths":["Documents/a.txt"],"dest":"Documents/gone/new.zip"}`, handleDesktopArchive(s)},
		{"extract", "POST", `{"path":"Documents/a.zip","dest":"Documents/gone"}`, handleDesktopExtract(s)},
		{"extract", "POST", `{"path":"Documents/empty.zip","dest":"Documents/gone"}`, handleDesktopExtract(s)},
		{"file", "PATCH", `{"old_path":"Documents/a.txt","new_path":"Documents/gone/moved.txt"}`, handleDesktopFile(s)},
	} {
		t.Run(tc.method+" "+tc.route, func(t *testing.T) {
			dir := "gone-" + tc.method + "-" + tc.route
			req := httptest.NewRequest(tc.method, "/api/desktop/"+tc.route, strings.NewReader(strings.ReplaceAll(tc.body, "gone", dir)))
			req.Header.Set("Content-Type", "application/json")
			req.Header.Set("If-None-Match", "*")
			req.Header.Set("X-AuraGo-Require-Directory", "1")
			resp := httptest.NewRecorder()
			tc.handler(resp, req)
			if resp.Code != http.StatusNotFound || !strings.Contains(resp.Body.String(), "File or folder not found") {
				t.Fatalf("missing folder: %d %s", resp.Code, resp.Body.String())
			}
			if _, err := os.Stat(filepath.Join(svc.Config().WorkspaceDir, "Documents", dir)); !os.IsNotExist(err) {
				t.Fatalf("missing folder recreated: %v", err)
			}
		})
	}
	if got, err := os.ReadFile(filepath.Join(svc.Config().WorkspaceDir, "Documents/a.txt")); err != nil || string(got) != "a" {
		t.Fatalf("lost source: %q, %v", got, err)
	}
	for _, unique := range []bool{false, true} {
		saved, err := writeDesktopUploadFile(t.Context(), svc, "", "root.txt", []byte("root"), unique)
		if err != nil || filepath.Dir(saved) != "." {
			t.Fatalf("workspace root upload: %q, %v", saved, err)
		}
	}
	// The existing API still permits creating parents for an explicit new path.
	req := httptest.NewRequest(http.MethodPut, "/api/desktop/file", strings.NewReader(`{"path":"Documents/gone/file.txt","content":"new"}`))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("If-None-Match", "*")
	resp := httptest.NewRecorder()
	handleDesktopFile(s)(resp, req)
	if resp.Code != http.StatusOK {
		t.Fatalf("unconditional parent creation: %d %s", resp.Code, resp.Body.String())
	}
}

func TestDesktopStorageMissingDestinationKeepsSource(t *testing.T) {
	d, _ := newStorageTestSession(t)
	source := storageTestLocation("webdav", "source.txt")
	if _, err := d.put(source, strings.NewReader("original"), ""); err != nil {
		t.Fatal(err)
	}
	dst := storageTestLocation("local", "Documents/gone/target.txt")
	transfer := func() string {
		req := httptest.NewRequest(http.MethodPost, "/api/desktop/storage/transfer", nil)
		req.Header.Set("X-AuraGo-Require-Directory", "1")
		resp := httptest.NewRecorder()
		d.serveTransfer(resp, req, desktopStorageRequest{Location: source, Destination: dst, Mode: "move"})
		return resp.Body.String()
	}
	first := transfer()
	if _, err := os.Stat(filepath.Join(d.svc.Config().WorkspaceDir, "Documents/gone")); !os.IsNotExist(err) {
		t.Fatalf("recreated parent: %v", err)
	}
	if _, err := d.stat(source); err != nil {
		t.Fatalf("lost source: %v", err)
	}
	if !strings.Contains(first, `"error":"File or folder not found"`) || strings.Contains(first, `"status":"done"`) {
		t.Fatalf("missing destination was not reported safely: %s", first)
	}
	if err := d.svc.CreateDirectory(t.Context(), "Documents/gone", desktop.SourceUser); err != nil {
		t.Fatal(err)
	}
	if second := transfer(); !strings.Contains(second, `"status":"done"`) {
		t.Fatalf("retry after restore: %s", second)
	}
	if b, err := os.ReadFile(filepath.Join(d.svc.Config().WorkspaceDir, dst.Path)); err != nil || string(b) != "original" {
		t.Fatalf("unexpected restored content: %q, %v", b, err)
	}
}
