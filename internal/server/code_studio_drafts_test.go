package server

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/security"
)

func TestCodeStudioDraftsKey(t *testing.T) {
	s := testCodeStudioServerWithFakeCodeContainer(t, 1)
	var log bytes.Buffer
	s.Logger = slog.New(slog.NewTextHandler(&log, &slog.HandlerOptions{Level: slog.LevelDebug}))
	mux := http.NewServeMux()
	registerCodeStudioRoutes(mux, s)
	master := strings.Repeat("d", 64)
	vault := func(master string) *security.Vault {
		t.Helper()
		vault, err := security.NewVault(master, filepath.Join(t.TempDir(), "vault.bin"))
		if err != nil {
			t.Fatal(err)
		}
		return vault
	}
	tokens, err := security.NewTokenManager(vault(master), filepath.Join(t.TempDir(), "tokens.bin"))
	if err != nil {
		t.Fatal(err)
	}
	s.TokenManager = tokens
	bearer := func(scope string) http.Header {
		t.Helper()
		token, _, err := tokens.Create(scope, []string{scope}, nil)
		if err != nil {
			t.Fatal(err)
		}
		return http.Header{"Authorization": {"Bearer " + token}}
	}
	reader, writer := bearer(desktopScopeRead), bearer(desktopScopeWrite)
	configureServer(s, func(cfg *config.Config) { cfg.Auth.Enabled, cfg.Auth.SessionSecret = true, strings.Repeat("s", 32) })
	cookie := (&http.Cookie{Name: sessionCookieName, Value: createSessionValue(s.Cfg.Auth.SessionSecret, time.Now().Add(time.Hour))}).String()
	signedIn := http.Header{"Cookie": {cookie}}
	ask := func(method string, header http.Header, status int, code string) (answer codeStudioDraftsKey) {
		t.Helper()
		r := httptest.NewRequest(method, "/api/code-studio/drafts/key", nil)
		r.Header = header.Clone()
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, r)
		var refusal struct{ Code string }
		_ = json.Unmarshal(rec.Body.Bytes(), &refusal)
		if rec.Code != status || refusal.Code != code || json.Unmarshal(rec.Body.Bytes(), &answer) != nil {
			t.Fatalf("%s = %d %s, want %d %s", method, rec.Code, rec.Body, status, code)
		}
		if status == http.StatusOK && rec.Header().Get("Cache-Control") != "no-store" {
			t.Errorf("a cache may keep the key: %v", rec.Header())
		}
		return answer
	}

	ask(http.MethodGet, signedIn, http.StatusServiceUnavailable, "drafts_key_unavailable")
	s.Vault = vault(master)
	first := ask(http.MethodGet, signedIn, http.StatusOK, "")
	if key, err := base64.StdEncoding.DecodeString(first.Key); err != nil || len(key) != 32 || len(first.ID) != 16 {
		t.Fatalf("answer = %+v", first)
	}
	s.Vault = vault(master) // AuraGo has started again
	if again := ask(http.MethodGet, writer, http.StatusOK, ""); again != first {
		t.Errorf("the key changed from %+v to %+v", first, again)
	}
	s.Vault = vault(strings.Repeat("e", 64))
	if other := ask(http.MethodGet, signedIn, http.StatusOK, ""); other.Key == first.Key || other.ID == first.ID {
		t.Errorf("another master key gave %+v again", other)
	}

	ask(http.MethodPost, signedIn, http.StatusMethodNotAllowed, "method_not_allowed")
	ask(http.MethodGet, http.Header{}, http.StatusUnauthorized, "")
	ask(http.MethodGet, reader, http.StatusForbidden, "")
	// Nothing is written here, and the page needs the key to know its tabs again.
	configureServer(s, func(cfg *config.Config) { cfg.VirtualDesktop.ReadOnly = true })
	ask(http.MethodGet, signedIn, http.StatusOK, "")
	configureServer(s, func(cfg *config.Config) { cfg.VirtualDesktop.CodeStudio.Enabled = false })
	ask(http.MethodGet, signedIn, http.StatusForbidden, "code_studio_disabled")

	if scrubbed := security.Scrub("the key " + first.Key); strings.Contains(scrubbed, first.Key) {
		t.Error("the key is not known as a secret")
	}
	if strings.Contains(log.String(), first.Key) {
		t.Errorf("the key is in the log: %s", &log)
	}
}
