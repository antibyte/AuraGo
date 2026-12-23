package server

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/config"
	"aurago/internal/desktop"
)

// TestDesktopFileRoutesHideServerPaths pins the error contract of the desktop file
// routes: missing is 404, and no answer carries the server's directory layout.
func TestDesktopFileRoutesHideServerPaths(t *testing.T) {
	dir := t.TempDir()
	cfg := &config.Config{}
	cfg.VirtualDesktop.Enabled = true
	cfg.VirtualDesktop.MaxFileSizeMB = 5
	cfg.VirtualDesktop.WorkspaceDir = filepath.Join(dir, "desktop")
	cfg.SQLite.VirtualDesktopPath = filepath.Join(dir, "desktop.db")
	cfg.Directories.DataDir = filepath.Join(dir, "data")
	cfg.Directories.WorkspaceDir = filepath.Join(dir, "workspace")
	s := &Server{Cfg: cfg, Logger: slog.New(slog.NewTextHandler(io.Discard, nil))}
	t.Cleanup(func() {
		if s.DesktopService != nil {
			_ = s.DesktopService.Close()
		}
	})
	svc, _, err := s.getDesktopService(context.Background())
	if err != nil {
		t.Fatalf("desktop service: %v", err)
	}
	if err := svc.WriteFile(context.Background(), "Documents/a.txt", "a", desktop.SourceUser); err != nil {
		t.Fatalf("WriteFile: %v", err)
	}

	raw := svc.Config().WorkspaceDir
	escaped, _ := json.Marshal(raw)
	secrets := []string{raw, filepath.ToSlash(raw), strings.Trim(string(escaped), `"`), "no such file", "cannot find"}

	const missing = "Documents/nope/gone.txt"
	create := map[string]string{"If-None-Match": "*", "Content-Type": "application/json"}
	cases := []struct {
		name    string
		handler http.HandlerFunc
		method  string
		target  string
		body    string
		status  []int
		want    string
	}{
		{"get", handleDesktopFile(s), http.MethodGet, "/api/desktop/file?path=" + missing, "", []int{404}, "File or folder not found"},
		{"head", handleDesktopFile(s), http.MethodHead, "/api/desktop/file?path=" + missing, "", []int{404}, ""},
		{"download", handleDesktopDownload(s), http.MethodGet, "/api/desktop/download?path=" + missing, "", []int{404}, "File or folder not found"},
		{"preview", handleDesktopPreview(s), http.MethodGet, "/api/desktop/preview?path=Documents/nope.png", "", []int{404}, "File or folder not found"},
		{"list", handleDesktopFiles(s), http.MethodGet, "/api/desktop/files?path=Documents/nope", "", []int{404}, "File or folder not found"},
		{"list recursive", handleDesktopFiles(s), http.MethodGet, "/api/desktop/files?recursive=true&path=Documents/nope", "", []int{404}, "File or folder not found"},
		// Deleting stays idempotent: clients remove several paths in a row.
		{"delete", handleDesktopFile(s), http.MethodDelete, "/api/desktop/file?path=" + missing, "", []int{200}, `"status":"ok"`},
		{"delete the workspace", handleDesktopFile(s), http.MethodDelete, "/api/desktop/file?path=.", "", []int{400}, ""},
		{"move", handleDesktopFile(s), http.MethodPatch, "/api/desktop/file", `{"old_path":"` + missing + `","new_path":"Documents/b.txt"}`, []int{404}, "File or folder not found"},
		{"copy", handleDesktopCopy(s), http.MethodPost, "/api/desktop/copy", `{"source_path":"` + missing + `","dest_path":"Documents/c.txt"}`, []int{404}, "File or folder not found"},
		{"directory read as file", handleDesktopFile(s), http.MethodGet, "/api/desktop/file?path=Documents", "", []int{400}, "desktop path is a directory"},
		// Windows reports a listed file as a missing path, Unix as "not a directory".
		{"list a file", handleDesktopFiles(s), http.MethodGet, "/api/desktop/files?path=Documents/a.txt", "", []int{400, 404}, ""},
		// An over-long name is a path error that is not "missing" on every platform.
		{"invalid name", handleDesktopFile(s), http.MethodGet, "/api/desktop/file?path=Documents/" + strings.Repeat("n", 300), "", []int{400}, "The file operation failed"},
		{"invalid name head", handleDesktopFile(s), http.MethodHead, "/api/desktop/file?path=Documents/" + strings.Repeat("n", 300), "", []int{400}, ""},
		{"directory over file", handleDesktopDirectory(s), http.MethodPost, "/api/desktop/directory", `{"path":"Documents/a.txt/sub"}`, []int{400, 404}, ""},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			req := httptest.NewRequest(c.method, c.target, strings.NewReader(c.body))
			for k, v := range create {
				req.Header.Set(k, v)
			}
			rec := httptest.NewRecorder()
			c.handler.ServeHTTP(rec, req)
			body := rec.Body.String()
			ok := false
			for _, status := range c.status {
				ok = ok || rec.Code == status
			}
			if !ok {
				t.Errorf("status %d, want %v; body=%s", rec.Code, c.status, body)
			}
			if !strings.Contains(body, c.want) {
				t.Errorf("body %s, want %q", body, c.want)
			}
			for _, secret := range secrets {
				if strings.Contains(strings.ToLower(body), strings.ToLower(secret)) {
					t.Errorf("body discloses %q: %s", secret, body)
				}
			}
		})
	}
}
