package server

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/config"
	"aurago/internal/desktop"
	"aurago/internal/security"
)

// TestDesktopSignedAppServesOnlyCheckedFiles drives the real mux: a file request
// of a signed app checks that file alone and serves the checked bytes.
func TestDesktopSignedAppServesOnlyCheckedFiles(t *testing.T) {
	ctx := context.Background()
	dir := t.TempDir()
	vault, err := security.NewVault(strings.Repeat("e", 64), filepath.Join(dir, "vault.bin"))
	if err != nil {
		t.Fatalf("NewVault: %v", err)
	}
	cfg := &config.Config{}
	cfg.VirtualDesktop.Enabled = true
	cfg.VirtualDesktop.AllowGeneratedApps = true
	cfg.VirtualDesktop.MaxFileSizeMB = 5
	cfg.VirtualDesktop.WorkspaceDir = filepath.Join(dir, "desktop")
	cfg.SQLite.VirtualDesktopPath = filepath.Join(dir, "desktop.db")
	cfg.Directories.DataDir = filepath.Join(dir, "data")
	cfg.Directories.WorkspaceDir = filepath.Join(dir, "workspace")
	s := &Server{Cfg: cfg, Vault: vault, Logger: slog.New(slog.NewTextHandler(io.Discard, nil))}
	t.Cleanup(func() {
		if s.DesktopService != nil {
			_ = s.DesktopService.Close()
		}
	})
	svc, _, err := s.getDesktopService(ctx)
	if err != nil {
		t.Fatalf("desktop service: %v", err)
	}
	mux := http.NewServeMux()
	if _, err := s.registerUIRoutes(mux, make(chan struct{})); err != nil {
		t.Fatalf("registerUIRoutes: %v", err)
	}

	files := map[string]string{
		"index.html":  `<!doctype html><html><head><script src="app.js"></script><script src="extra.js"></script></head><body>page</body></html>`,
		"app.js":      "window.fromApp = 1;",
		"style.css":   "body{color:red}",
		"css/sub.css": ".sub{color:blue}",
		"data.bin":    "0123456789",
	}
	install := func(t *testing.T, id string, content map[string]string) {
		t.Helper()
		if err := svc.InstallApp(ctx, desktop.AppManifest{ID: id, Name: id, Entry: "index.html"}, content, desktop.SourceUser); err != nil {
			t.Fatalf("install %s: %v", id, err)
		}
	}
	write := func(t *testing.T, id, name, content string) {
		t.Helper()
		full := filepath.Join(cfg.VirtualDesktop.WorkspaceDir, "Apps", id, filepath.FromSlash(name))
		if err := os.WriteFile(full, []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	do := func(method, id, name, byteRange string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, "/files/desktop/Apps/"+id+"/"+name, nil)
		if byteRange != "" {
			req.Header.Set("Range", byteRange)
		}
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		return rec
	}
	served := func(t *testing.T, id, name, want string) {
		t.Helper()
		rec := do(http.MethodGet, id, name, "")
		if rec.Code != http.StatusOK || (name != "index.html" && rec.Body.String() != want) {
			t.Errorf("%s: %d %q, want %q", name, rec.Code, rec.Body.String(), want)
		}
	}
	refused := func(t *testing.T, id, name, reason string) {
		t.Helper()
		rec := do(http.MethodGet, id, name, "")
		if rec.Code != http.StatusConflict || strings.TrimSpace(rec.Body.String()) != "desktop asset integrity check failed: "+reason {
			t.Errorf("%s: %d %q, want 409 %s", name, rec.Code, rec.Body.String(), reason)
		}
	}
	page := func(t *testing.T, id string) string {
		t.Helper()
		rec := do(http.MethodGet, id, "index.html", "")
		if rec.Code != http.StatusOK {
			t.Fatalf("index.html: %d %s", rec.Code, rec.Body.String())
		}
		return rec.Body.String()
	}
	health := func(t *testing.T, id string) string {
		t.Helper()
		boot, err := svc.Bootstrap(ctx)
		if err != nil {
			t.Fatalf("Bootstrap: %v", err)
		}
		for _, app := range boot.InstalledApps {
			if app.ID == id {
				return app.Health + "/" + app.HealthReason
			}
		}
		t.Fatalf("app %s not listed", id)
		return ""
	}

	t.Run("untouched app", func(t *testing.T) {
		install(t, "clean", files)
		for name, content := range files {
			served(t, "clean", name, content)
		}
		if body := page(t, "clean"); !strings.Contains(body, files["app.js"]) || strings.Contains(body, `src="app.js`) {
			t.Errorf("app.js not inlined: %s", body)
		}
		if rec := do(http.MethodGet, "clean", "data.bin", "bytes=2-4"); rec.Code != http.StatusPartialContent || rec.Body.String() != "234" {
			t.Errorf("range: %d %q", rec.Code, rec.Body.String())
		}
		if rec := do(http.MethodHead, "clean", "data.bin", ""); rec.Code != http.StatusOK || rec.Header().Get("Content-Length") != "10" || rec.Body.Len() != 0 {
			t.Errorf("head: %d length %q body %q", rec.Code, rec.Header().Get("Content-Length"), rec.Body.String())
		}
	})

	t.Run("file outside the manifest", func(t *testing.T) {
		install(t, "extra", files)
		write(t, "extra", "extra.js", "MARK-untracked")
		refused(t, "extra", "extra.js", "integrity_file_untracked")
		if body := page(t, "extra"); strings.Contains(body, "MARK-") {
			t.Errorf("unlisted script inlined: %s", body)
		}
	})

	t.Run("only the requested file is checked", func(t *testing.T) {
		install(t, "styled", files)
		if got := health(t, "styled"); got != "/" {
			t.Fatalf("health before change: %s", got)
		}
		write(t, "styled", "style.css", "body{color:green}")
		refused(t, "styled", "style.css", "integrity_hash_mismatch")
		served(t, "styled", "css/sub.css", files["css/sub.css"])
		served(t, "styled", "data.bin", files["data.bin"])
		if got := health(t, "styled"); got != "broken/integrity_hash_mismatch" {
			t.Errorf("health after refusal: %s", got)
		}
	})

	t.Run("changed script", func(t *testing.T) {
		install(t, "scripted", files)
		write(t, "scripted", "app.js", "MARK-changed")
		refused(t, "scripted", "app.js", "integrity_hash_mismatch")
		if body := page(t, "scripted"); strings.Contains(body, "MARK-") || !strings.Contains(body, `<script src="app.js`) {
			t.Errorf("changed script inlined or tag lost: %s", body)
		}
	})

	t.Run("broken entry file", func(t *testing.T) {
		for id, breakEntry := range map[string]func(){
			"noentry": func() {
				if err := os.Remove(filepath.Join(cfg.VirtualDesktop.WorkspaceDir, "Apps", "noentry", "index.html")); err != nil {
					t.Fatal(err)
				}
			},
			"emptyentry": func() { write(t, "emptyentry", "index.html", "") },
		} {
			install(t, id, files)
			breakEntry()
			write(t, id, "style.css", "body{color:green}")
			refused(t, id, "style.css", "integrity_hash_mismatch")
		}
	})

	t.Run("forged manifest", func(t *testing.T) {
		install(t, "forged", files)
		db, err := sql.Open("sqlite", cfg.SQLite.VirtualDesktopPath)
		if err != nil {
			t.Fatal(err)
		}
		defer db.Close()
		var raw string
		if err := db.QueryRow(`SELECT manifest_json FROM desktop_apps WHERE id = 'forged'`).Scan(&raw); err != nil {
			t.Fatal(err)
		}
		var manifest desktop.AppManifest
		if err := json.Unmarshal([]byte(raw), &manifest); err != nil {
			t.Fatal(err)
		}
		sum := sha256.Sum256([]byte("body{color:green}"))
		manifest.Integrity.Hashes["style.css"] = "sha256:" + hex.EncodeToString(sum[:])
		changed, err := json.Marshal(manifest)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := db.Exec(`UPDATE desktop_apps SET manifest_json = ? WHERE id = 'forged'`, string(changed)); err != nil {
			t.Fatal(err)
		}
		write(t, "forged", "style.css", "body{color:green}")
		for name := range files {
			refused(t, "forged", name, "integrity_signature_invalid")
		}
	})

	t.Run("reinstall under the same id", func(t *testing.T) {
		install(t, "again", files)
		served(t, "again", "style.css", files["style.css"])
		updated := map[string]string{"index.html": "<p>new</p>", "style.css": "body{color:black}"}
		install(t, "again", updated)
		served(t, "again", "style.css", updated["style.css"])
		write(t, "again", "style.css", files["style.css"])
		refused(t, "again", "style.css", "integrity_hash_mismatch")
	})

	root := cfg.VirtualDesktop.WorkspaceDir
	at := func(rel string) string { return filepath.Join(root, filepath.FromSlash(rel)) }
	get := func(rel string) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/files/desktop/"+strings.ReplaceAll(rel, "%", "%25"), nil))
		return rec
	}
	expect := func(t *testing.T, rel string, code int, want string) {
		t.Helper()
		rec := get(rel)
		ok := rec.Code == code
		switch {
		case code == http.StatusConflict:
			ok = ok && strings.TrimSpace(rec.Body.String()) == "desktop asset integrity check failed: "+want
		case strings.HasSuffix(rel, ".html"):
			ok = ok && strings.Contains(rec.Body.String(), want) && !strings.Contains(rec.Body.String(), "MARK-")
		default:
			ok = ok && rec.Body.String() == want
		}
		if !ok {
			t.Errorf("%s: %d %q, want %d %q", rel, rec.Code, rec.Body.String(), code, want)
		}
	}
	sameEntry := func(a, b string) bool {
		first, errA := os.Stat(at(a))
		second, errB := os.Stat(at(b))
		return errA == nil && errB == nil && os.SameFile(first, second)
	}

	t.Run("other spellings of the folder", func(t *testing.T) {
		const id = "long-spelled-app"
		app := "Apps/" + id
		install(t, id, files)
		for _, name := range []string{"style.css", "css/sub.css", "app.js"} {
			write(t, id, name, "MARK-changed")
		}
		write(t, id, "extra.js", "MARK-unlisted")
		if err := os.MkdirAll(at("Documents"), 0o755); err != nil {
			t.Fatal(err)
		}
		for link, target := range map[string]string{
			"Alias": app, "AllApps": "Apps", "Apps/other": app, "li%41nk": app,
			"Styles": app + "/css", "Documents/lib": app,
		} {
			linkDirForTest(t, at(target), at(link))
		}
		folders := []string{"Alias", "AllApps/" + id, "Apps/other", "li%41nk"}
		for _, folder := range folders {
			if !sameEntry(folder, app) {
				t.Fatalf("%s does not lead to the app folder", folder)
			}
		}
		// Spellings only some file systems accept.
		for _, folder := range []string{"apps/" + id, "APPS/" + strings.ToUpper(id), "Apps./" + id, app + ".", "Apps/LONG-S~1"} {
			if sameEntry(folder, app) {
				folders = append(folders, folder)
			} else {
				t.Logf("left out on this machine: %s", folder)
			}
		}
		for _, folder := range folders {
			expect(t, folder+"/style.css", http.StatusConflict, "integrity_hash_mismatch")
			expect(t, folder+"/extra.js", http.StatusConflict, "integrity_file_untracked")
			expect(t, folder+"/data.bin", http.StatusOK, files["data.bin"])
			expect(t, folder+"/index.html", http.StatusOK, "page")
		}
		expect(t, "Styles/sub.css", http.StatusConflict, "integrity_hash_mismatch")
		if err := os.Symlink(at(app+"/style.css"), at("Documents/copy.css")); err == nil {
			expect(t, "Documents/copy.css", http.StatusConflict, "integrity_hash_mismatch")
		} else {
			t.Logf("left out on this machine: file symlink (%v)", err)
		}
		writeRootBoundFixture(t, at("Documents/index.html"), `<html><head><script src="lib/app.js"></script></head></html>`)
		expect(t, "Documents/index.html", http.StatusOK, `<script src="lib/app.js`)
	})

	t.Run("changed widget", func(t *testing.T) {
		if err := svc.WriteFile(ctx, "Widgets/status.html", "<p>status</p>", desktop.SourceUser); err != nil {
			t.Fatal(err)
		}
		widget := desktop.Widget{ID: "status", Title: "Status", Type: desktop.WidgetTypeCustom, Entry: "status.html", Visible: true}
		if err := svc.UpsertWidget(ctx, widget, desktop.SourceUser); err != nil {
			t.Fatal(err)
		}
		expect(t, "Widgets/status.html", http.StatusOK, "<p>status</p>")
		if err := os.WriteFile(at("Widgets/status.html"), []byte("MARK-changed"), 0o600); err != nil {
			t.Fatal(err)
		}
		expect(t, "Widgets/status.html", http.StatusConflict, "integrity_hash_mismatch")
	})

	t.Run("ordinary folders", func(t *testing.T) {
		const id = "beside"
		install(t, id, files)
		plain := map[string]string{
			"Documents/note.txt":       "note",
			"Apps/norow/index.html":    "<p>by hand</p>",
			"Apps/nasscad/probe.js":    "window.probe = 1;",
			"Documents/site/own.js":    "window.own = 1;",
			"Documents/site/other.css": "p{}",
		}
		// Where the file system tells apps from Apps, apps is an ordinary folder.
		if !sameEntry("apps", "Apps") {
			plain["apps/"+id+"/style.css"] = "p{color:plain}"
		}
		for rel, content := range plain {
			writeRootBoundFixture(t, at(rel), content)
		}
		linkDirForTest(t, at("Documents"), at("Plain"))
		for rel, content := range plain {
			expect(t, rel, http.StatusOK, content)
		}
		expect(t, "Plain/note.txt", http.StatusOK, "note")
		writeRootBoundFixture(t, at("Documents/site/index.html"), `<html><head><script src="own.js"></script></head></html>`)
		expect(t, "Documents/site/index.html", http.StatusOK, plain["Documents/site/own.js"])
	})
}
