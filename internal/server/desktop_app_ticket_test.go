package server

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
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
	"time"

	"aurago/internal/config"
	"aurago/internal/desktop"
	"aurago/internal/security"
)

// TestDesktopAppTicketServesOnlyPublishedAppFiles drives the real chain: the sandboxed
// app iframe sends no cookie for its sub-resources, only the ticket in the path.
func TestDesktopAppTicketServesOnlyPublishedAppFiles(t *testing.T) {
	const secret = "desktop-app-ticket-session-secret"
	const camera = "/api/3d-printers/x/camera/stream"
	dir := t.TempDir()
	vault, err := security.NewVault(strings.Repeat("e", 64), filepath.Join(dir, "vault.bin"))
	if err != nil {
		t.Fatalf("NewVault: %v", err)
	}
	tokens, err := security.NewTokenManager(vault, filepath.Join(dir, "tokens.bin"))
	if err != nil {
		t.Fatalf("NewTokenManager: %v", err)
	}
	bearer, _, err := tokens.Create("desktop", []string{desktopScopeAdmin}, nil)
	if err != nil {
		t.Fatalf("Create token: %v", err)
	}

	cfg := &config.Config{}
	cfg.Auth.Enabled = true
	cfg.Auth.SessionSecret = secret
	cfg.Auth.PasswordHash = "configured"
	cfg.VirtualDesktop.Enabled = true
	cfg.VirtualDesktop.AllowGeneratedApps = true
	cfg.VirtualDesktop.MaxFileSizeMB = 5
	cfg.VirtualDesktop.WorkspaceDir = filepath.Join(dir, "desktop")
	cfg.SQLite.VirtualDesktopPath = filepath.Join(dir, "desktop.db")
	cfg.Directories.DataDir = filepath.Join(dir, "data")
	cfg.Directories.WorkspaceDir = filepath.Join(dir, "workspace")
	s := &Server{Cfg: cfg, Vault: vault, TokenManager: tokens, Logger: slog.New(slog.NewTextHandler(io.Discard, nil))}
	t.Cleanup(func() {
		if s.DesktopService != nil {
			_ = s.DesktopService.Close()
		}
	})
	svc, _, err := s.getDesktopService(context.Background())
	if err != nil {
		t.Fatalf("desktop service: %v", err)
	}

	page := `<!doctype html><html><head><link rel="stylesheet" href="style.css"><script src="late.js"></script></head><body><img src="` + camera + `">MARK-page</body></html>`
	files := map[string]string{
		"index.html":  page,
		"page.html":   page,
		"style.css":   "body{color:red}/*MARK-css*/",
		"pic.png":     "\x89PNG MARK-png",
		"font.woff2":  "wOF2 MARK-font",
		"data.json":   `{"m":"MARK-json"}`,
		"sound.mp3":   "ID3 MARK-audio",
		"css/sub.css": "/*MARK-sub*/",
	}
	for id, content := range map[string]map[string]string{
		"app-one": files,
		"app-two": {"index.html": "<p>MARK-other</p>", "style.css": "/*MARK-other*/"},
	} {
		if err := svc.InstallApp(context.Background(), desktop.AppManifest{ID: id, Name: id, Entry: "index.html"}, content, desktop.SourceUser); err != nil {
			t.Fatalf("install %s: %v", id, err)
		}
	}
	writeFile := func(rel, content string) {
		t.Helper()
		full := filepath.Join(cfg.VirtualDesktop.WorkspaceDir, filepath.FromSlash(rel))
		if err := os.MkdirAll(filepath.Dir(full), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(full, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	writeFile("Apps/app-one/untracked.css", "/*MARK-untracked*/")
	writeFile("Apps/app-one/late.js", "/*MARK-late*/")
	writeFile("Documents/secret.txt", "MARK-document")

	mux := http.NewServeMux()
	if _, err := s.registerUIRoutes(mux, make(chan struct{})); err != nil {
		t.Fatalf("registerUIRoutes: %v", err)
	}
	mux.HandleFunc("/api/desktop/embed-token", handleDesktopEmbedToken(s))
	mux.HandleFunc("/api/auth/logout", handleAuthLogoutAPI(s))
	chain := desktopTicketMiddleware(authMiddleware(s, mux))

	do := func(method, target string, cookie string, header map[string]string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, target, nil)
		if cookie != "" {
			req.AddCookie(&http.Cookie{Name: sessionCookieName, Value: cookie})
		}
		for k, v := range header {
			req.Header.Set(k, v)
		}
		rec := httptest.NewRecorder()
		chain.ServeHTTP(rec, req)
		return rec
	}
	newSession := func(ttl time.Duration) string { return createSessionValue(secret, time.Now().Add(ttl)) }
	ticket := func(t *testing.T, path, cookie string, header map[string]string) (string, time.Time) {
		t.Helper()
		rec := do(http.MethodGet, "/api/desktop/embed-token?path="+path, cookie, header)
		var body struct {
			Token   string    `json:"token"`
			Expires time.Time `json:"expires_at"`
		}
		if rec.Code != http.StatusOK || json.Unmarshal(rec.Body.Bytes(), &body) != nil || body.Token == "" {
			t.Fatalf("embed-token: %d %s", rec.Code, rec.Body.String())
		}
		return body.Token, body.Expires
	}
	at := func(token, rel string) string { return desktopTicketPrefix + token + "/files/desktop/" + rel }
	// sign builds tickets the endpoint would never issue, such as expired ones.
	sign := func(path, cookie string, expires time.Time) string {
		sid := sessionRevocationKey(secret, cookie)
		raw, err := json.Marshal(map[string]any{"path": path, "exp": expires.Unix(), "sid": hex.EncodeToString(sid[:])})
		if err != nil {
			t.Fatal(err)
		}
		part := base64.RawURLEncoding.EncodeToString(raw)
		mac := hmac.New(sha256.New, []byte(secret))
		mac.Write([]byte(part))
		return part + "." + base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	}
	refused := func(t *testing.T, method, target string) {
		t.Helper()
		rec := do(method, target, "", nil)
		switch rec.Code {
		case http.StatusUnauthorized, http.StatusTemporaryRedirect, http.StatusNotFound:
		default:
			t.Errorf("%s %s: status %d, want refusal", method, target[strings.Index(target, "/files/"):], rec.Code)
		}
		if strings.Contains(rec.Body.String(), "MARK-") {
			t.Errorf("%s %s leaked content: %s", method, target[strings.Index(target, "/files/"):], rec.Body.String())
		}
		if got := rec.Header().Get("Access-Control-Allow-Origin"); got != "" {
			t.Errorf("refusal carries ACAO %q", got)
		}
	}

	session := newSession(time.Hour)
	token, _ := ticket(t, "Apps/app-one/index.html", session, nil)

	t.Run("own published files", func(t *testing.T) {
		otherEntry, _ := ticket(t, "Apps/app-one/page.html", session, nil)
		for _, tok := range []string{token, otherEntry} {
			for _, name := range []string{"style.css", "pic.png", "font.woff2", "data.json", "sound.mp3", "css/sub.css"} {
				for _, method := range []string{http.MethodGet, http.MethodHead} {
					rec := do(method, at(tok, "Apps/app-one/"+name), "", nil)
					if rec.Code != http.StatusOK {
						t.Errorf("%s %s: status %d %s", method, name, rec.Code, rec.Body.String())
						continue
					}
					if method == http.MethodGet && rec.Body.String() != files[name] {
						t.Errorf("%s: body %q", name, rec.Body.String())
					}
					if got := rec.Header().Get("Access-Control-Allow-Origin"); got != "*" {
						t.Errorf("%s %s: ACAO %q", method, name, got)
					}
				}
			}
		}
		for _, name := range []string{"style.css", "css/sub.css"} {
			rec := do(http.MethodGet, "/files/desktop/Apps/app-one/"+name, session, nil)
			if rec.Code != http.StatusOK || rec.Header().Get("Access-Control-Allow-Origin") != "" {
				t.Errorf("cookie access to %s: status %d ACAO %q", name, rec.Code, rec.Header().Get("Access-Control-Allow-Origin"))
			}
		}
	})

	t.Run("everything else", func(t *testing.T) {
		for _, rel := range []string{
			"Apps/app-two/style.css", "Apps/app-two/index.html",
			"Apps/app-one/untracked.css", "Apps/app-one/late.js", "Apps/app-one/missing.css",
			"Documents/secret.txt",
			"Apps/app-one/../app-two/style.css", "Apps/app-one/%2e%2e/app-two/style.css",
			"Apps/app-one/%252e%252e/app-two/style.css", "Apps/app-one/st%2579le.css",
			"Apps/app-one/STYLE.css", "Apps/APP-ONE/style.css", "apps/app-one/style.css",
			"Apps/app-one/style.css%20", "Apps/app-one//style.css", "Apps/app-one/sub%5C..%5Cstyle.css",
		} {
			refused(t, http.MethodGet, at(token, rel))
		}
		refused(t, http.MethodPost, at(token, "Apps/app-one/style.css"))
	})

	t.Run("bad tickets", func(t *testing.T) {
		target := "Apps/app-one/style.css"
		refused(t, http.MethodGet, at(sign("Apps/app-one/index.html", session, time.Now().Add(-time.Second)), target))
		// Not the last character: some of its bits are padding, so another one can stand for the same signature.
		changed, place := []byte(token), len(token)-10
		if changed[place]++; !strings.ContainsRune("BCDEFGHIJKLMNOPQRSTUVWXYZbcdefghijklmnopqrstuvwxyz123456789", rune(changed[place])) {
			changed[place] = 'A'
		}
		refused(t, http.MethodGet, at(string(changed), target))
		fromBearer, _ := ticket(t, "Apps/app-one/index.html", "", map[string]string{"Authorization": "Bearer " + bearer})
		refused(t, http.MethodGet, at(fromBearer, target))
		refused(t, http.MethodGet, at(fromBearer, "Apps/app-one/sound.mp3"))
	})

	t.Run("session end", func(t *testing.T) {
		short := newSession(30 * time.Second)
		_, expires := ticket(t, "Apps/app-one/index.html", short, nil)
		if limit := sessionExpiry(secret, short); expires.After(limit) {
			t.Errorf("ticket expires %v after its session %v", expires, limit)
		}

		leaving := newSession(time.Hour)
		tok, _ := ticket(t, "Apps/app-one/index.html", leaving, nil)
		if rec := do(http.MethodGet, at(tok, "Apps/app-one/style.css"), "", nil); rec.Code != http.StatusOK {
			t.Fatalf("before logout: %d", rec.Code)
		}
		if rec := do(http.MethodPost, "/api/auth/logout", leaving, map[string]string{"Origin": "http://example.com"}); rec.Code != http.StatusOK {
			t.Fatalf("logout: %d %s", rec.Code, rec.Body.String())
		}
		refused(t, http.MethodGet, at(tok, "Apps/app-one/style.css"))
		refused(t, http.MethodGet, at(tok, "Apps/app-one/index.html"))
	})

	t.Run("camera tickets need the cookie", func(t *testing.T) {
		for _, name := range []string{"index.html", "page.html"} {
			tok, _ := ticket(t, "Apps/app-one/"+name, session, nil)
			alone := do(http.MethodGet, at(tok, "Apps/app-one/"+name), "", nil)
			if alone.Code != http.StatusOK || !strings.Contains(alone.Body.String(), "MARK-page") {
				t.Fatalf("%s with ticket alone: %d", name, alone.Code)
			}
			if body := alone.Body.String(); strings.Contains(body, desktopTicketPrefix) {
				t.Errorf("%s with ticket alone mints a camera ticket", name)
			} else if strings.Contains(body, "MARK-late") {
				t.Errorf("%s with ticket alone inlines an unpublished script", name)
			}
			both := do(http.MethodGet, at(tok, "Apps/app-one/"+name), session, nil)
			if both.Code != http.StatusOK || !strings.Contains(both.Body.String(), desktopTicketPrefix) {
				t.Errorf("%s with cookie and ticket: %d, camera ticket missing", name, both.Code)
			}
		}
	})

	t.Run("tampered covered file", func(t *testing.T) {
		writeFile("Apps/app-one/style.css", "/*changed*/")
		if rec := do(http.MethodGet, at(token, "Apps/app-one/style.css"), "", nil); rec.Code != http.StatusConflict {
			t.Errorf("status %d, want 409: %s", rec.Code, rec.Body.String())
		}
	})
}
