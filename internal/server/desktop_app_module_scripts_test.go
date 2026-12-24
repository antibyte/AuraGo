package server

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/desktop"
	"aurago/internal/security"
)

// newDesktopModuleAppServer publishes one generated app and returns the routes;
// the caller picks the middleware chain.
func newDesktopModuleAppServer(t *testing.T, authEnabled bool, secret, appID string, files map[string]string) (*Server, *http.ServeMux) {
	t.Helper()
	dir := t.TempDir()
	cfg := &config.Config{}
	cfg.Auth.Enabled = authEnabled
	cfg.Auth.SessionSecret = secret
	cfg.Auth.PasswordHash = "configured"
	cfg.VirtualDesktop.Enabled = true
	cfg.VirtualDesktop.AllowGeneratedApps = true
	cfg.VirtualDesktop.MaxFileSizeMB = 5
	cfg.VirtualDesktop.WorkspaceDir = filepath.Join(dir, "desktop")
	cfg.SQLite.VirtualDesktopPath = filepath.Join(dir, "desktop.db")
	cfg.Directories.DataDir = filepath.Join(dir, "data")
	cfg.Directories.WorkspaceDir = filepath.Join(dir, "workspace")
	// The vault holds the key that signs the published app manifest.
	vault, err := security.NewVault(strings.Repeat("e", 64), filepath.Join(dir, "vault.bin"))
	if err != nil {
		t.Fatalf("NewVault: %v", err)
	}
	s := &Server{Cfg: cfg, Vault: vault, Logger: slog.New(slog.NewTextHandler(io.Discard, nil))}
	t.Cleanup(func() {
		if s.DesktopService != nil {
			_ = s.DesktopService.Close()
		}
	})
	svc, _, err := s.getDesktopService(context.Background())
	if err != nil {
		t.Fatalf("desktop service: %v", err)
	}
	if err := svc.InstallApp(context.Background(), desktop.AppManifest{ID: appID, Name: appID, Entry: "index.html"}, files, desktop.SourceUser); err != nil {
		t.Fatalf("install %s: %v", appID, err)
	}
	mux := http.NewServeMux()
	if _, err := s.registerUIRoutes(mux, make(chan struct{})); err != nil {
		t.Fatalf("registerUIRoutes: %v", err)
	}
	mux.HandleFunc("/api/desktop/embed-token", handleDesktopEmbedToken(s))
	return s, mux
}

func TestDesktopAppModuleScriptsLoadTheirOwnFiles(t *testing.T) {
	const secret = "desktop-app-module-session-secret"
	const entry = "Apps/modapp/index.html"
	files := map[string]string{
		"index.html": `<!doctype html><html><head><link rel="stylesheet" href="style.css">
<script src="js/plain.js"></script>
<script src="js/async-defer-module.js"></script>
<script type="module" src="js/app.mjs"></script>
<script src="js/reordered.mjs" type="module"></script>
<script defer src="js/deferred.js"></script>
<script src="js/async.js" async></script>
<script nomodule src="js/legacy.js"></script>
</head><body><img src="/api/3d-printers/x/camera/stream">MARK-page</body></html>`,
		"style.css":                "body{color:red}",
		"js/plain.js":              "/*plain*/",
		"js/async-defer-module.js": "/*name-only*/",
		"js/app.mjs":               "/*app*/",
		"js/reordered.mjs":         "/*reordered*/",
		"js/deferred.js":           "/*deferred*/",
		"js/async.js":              "/*async*/",
		"js/legacy.js":             "/*legacy*/",
	}
	inlined := func(attrs, name string) string {
		return regexp.QuoteMeta("<script" + attrs + ">\n/*" + name + "*/\n</script>")
	}
	// A file name that merely contains the keywords does not make a script external.
	alwaysInlined := []string{inlined("", "plain"), inlined("", "name-only")}
	const version = `\?desktop_v=\d+`
	external := append([]string{
		`<script type="module" src="js/app\.mjs"></script>`,
		`<script src="js/reordered\.mjs" type="module"></script>`,
		`<script defer src="js/deferred\.js` + version + `"></script>`,
		`<script src="js/async\.js` + version + `" async></script>`,
		`<script nomodule src="js/legacy\.js(` + version + `)?"></script>`,
		`href="style\.css` + version + `"`,
	}, alwaysInlined...)
	withoutTicket := append([]string{
		inlined(` type="module"`, "app"), inlined(` type="module"`, "reordered"),
		inlined("", "deferred"), inlined("", "async"),
	}, alwaysInlined...)
	match := func(t *testing.T, rec *httptest.ResponseRecorder, patterns []string) {
		t.Helper()
		if rec.Code != http.StatusOK {
			t.Fatalf("page: %d %s", rec.Code, rec.Body.String())
		}
		for _, pattern := range patterns {
			if !regexp.MustCompile(pattern).Match(rec.Body.Bytes()) {
				t.Errorf("page lacks %q", pattern)
			}
		}
		if t.Failed() {
			head, _, _ := strings.Cut(rec.Body.String(), "</head>")
			t.Logf("served head (tail):\n%s", head[max(0, len(head)-700):])
		}
	}
	type request func(target, cookie string) *httptest.ResponseRecorder
	setup := func(t *testing.T, authEnabled bool, sessionSecret string) (*Server, request) {
		s, mux := newDesktopModuleAppServer(t, authEnabled, sessionSecret, "modapp", files)
		chain := desktopTicketMiddleware(authMiddleware(s, mux))
		return s, func(target, cookie string) *httptest.ResponseRecorder {
			req := httptest.NewRequest(http.MethodGet, target, nil)
			req.Host = "127.0.0.1:8088" // without a login only such hosts are served
			if cookie != "" {
				req.AddCookie(&http.Cookie{Name: sessionCookieName, Value: cookie})
			}
			rec := httptest.NewRecorder()
			chain.ServeHTTP(rec, req)
			return rec
		}
	}
	token := func(t *testing.T, do request, path, cookie string) string {
		t.Helper()
		rec := do("/api/desktop/embed-token?path="+path, cookie)
		var body struct {
			Token string `json:"token"`
		}
		if rec.Code != http.StatusOK || json.Unmarshal(rec.Body.Bytes(), &body) != nil {
			t.Fatalf("embed-token %s: %d %s", path, rec.Code, rec.Body.String())
		}
		return body.Token
	}
	at := func(tok, rel string) string { return desktopTicketPrefix + tok + "/files/desktop/" + rel }

	t.Run("login on", func(t *testing.T) {
		_, do := setup(t, true, secret)
		session := createSessionValue(secret, time.Now().Add(time.Hour))
		tok := token(t, do, entry, session)
		for name, cookie := range map[string]string{"ticket alone": "", "ticket and cookie": session} {
			t.Run(name, func(t *testing.T) { match(t, do(at(tok, entry), cookie), external) })
		}
		t.Run("cookie without ticket", func(t *testing.T) {
			match(t, do("/files/desktop/"+entry, session), append([]string{inlined("", "deferred")}, alwaysInlined...))
		})
	})

	for name, sessionSecret := range map[string]string{"login off, fresh installation": "", "login off, secret set": secret} {
		t.Run(name, func(t *testing.T) {
			s, do := setup(t, false, sessionSecret)
			foreign := []string{"Documents/secret.txt", "Apps/other/file.js"}
			for _, rel := range append([]string{"Apps/modapp/untracked.html"}, foreign...) {
				full := filepath.Join(s.Cfg.VirtualDesktop.WorkspaceDir, filepath.FromSlash(rel))
				if err := os.MkdirAll(filepath.Dir(full), 0o755); err != nil {
					t.Fatal(err)
				}
				if err := os.WriteFile(full, []byte("MARK-foreign"), 0o644); err != nil {
					t.Fatal(err)
				}
			}
			t.Run("page without ticket", func(t *testing.T) { match(t, do("/files/desktop/"+entry, ""), withoutTicket) })
			t.Run("no ticket for anything else", func(t *testing.T) {
				for _, path := range []string{"Documents/secret.txt", "Apps/modapp/untracked.html"} {
					if got := token(t, do, path, ""); got != "" {
						t.Errorf("%s: unexpected ticket", path)
					}
				}
			})
			t.Run("ticket for the published app", func(t *testing.T) {
				tok := token(t, do, entry, "")
				if tok == "" {
					t.Fatal("embed-token returned no ticket for the published page")
				}
				page := do(at(tok, entry), "")
				match(t, page, external)
				if regexp.MustCompile(desktopTicketPrefix).Match(page.Body.Bytes()) {
					t.Error("page mints a camera ticket without a login")
				}
				check := func(target, acao string) {
					t.Helper()
					rec := do(target, "")
					if got := rec.Header().Get("Access-Control-Allow-Origin"); rec.Code != http.StatusOK || got != acao {
						t.Errorf("%s: status %d ACAO %q, want 200 %q", target[max(0, len(target)-40):], rec.Code, got, acao)
					}
				}
				check(at(tok, "Apps/modapp/js/app.mjs"), "*")
				check("/files/desktop/Apps/modapp/js/app.mjs", "")
				for _, rel := range foreign {
					check(at(tok, rel), "")
				}
			})
			// Last: it turns the login on for this server.
			t.Run("ticket is worthless once the login is on", func(t *testing.T) {
				tok := token(t, do, entry, "")
				if tok == "" {
					t.Fatal("embed-token returned no ticket for the published page")
				}
				s.CfgMu.Lock()
				s.Cfg.Auth.Enabled = true
				if s.Cfg.Auth.SessionSecret == "" {
					s.Cfg.Auth.SessionSecret = secret
				}
				s.CfgMu.Unlock()
				for _, rel := range []string{"Apps/modapp/js/app.mjs", entry} {
					rec := do(at(tok, rel), "")
					switch rec.Code {
					case http.StatusUnauthorized, http.StatusTemporaryRedirect, http.StatusNotFound:
					default:
						t.Errorf("%s: status %d, want refusal", rel, rec.Code)
					}
					if regexp.MustCompile(`MARK-|/\*app\*/`).Match(rec.Body.Bytes()) || rec.Header().Get("Access-Control-Allow-Origin") != "" {
						t.Errorf("%s: refusal leaks content or ACAO: %s", rel, rec.Body.String())
					}
				}
			})
		})
	}
}
