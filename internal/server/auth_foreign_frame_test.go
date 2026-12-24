package server

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"aurago/internal/config"
)

// Whatever comes over another site arrives without the login, unless a tab opens a page;
// everything else keeps it.
func TestForeignFramesHaveNoLogin(t *testing.T) {
	s := &Server{Cfg: &config.Config{}}
	s.Cfg.Auth.Enabled, s.Cfg.Auth.PasswordHash, s.Cfg.Auth.SessionSecret = true, "hash", "foreign-frames"
	session := createSessionValue(s.Cfg.Auth.SessionSecret, time.Now().Add(time.Hour))
	var cookies string
	handler := desktopTicketMiddleware(authMiddleware(s, http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
		cookies = strings.Join(r.Header.Values("Cookie"), "|")
	})))
	ask := func(path, site, dest string) int {
		r := httptest.NewRequest(http.MethodGet, "https://aura.test"+path, nil)
		r.Header["Cookie"] = []string{"app=1; " + sessionCookieName + "=" + session, sessionCookieName + "=" + session + "; other=2"}
		for name, value := range map[string]string{"Sec-Fetch-Site": site, "Sec-Fetch-Dest": dest} {
			if value != "" {
				r.Header.Set(name, value)
			}
		}
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, r)
		return rec.Code
	}

	for _, dest := range []string{"iframe", "frame", "embed", "object", "IFrame", "image", "video", "script", "style", "empty", "websocket", "serviceworker", ""} {
		if status := ask("/api/x", "cross-site", dest); status != http.StatusUnauthorized {
			t.Errorf("%s through another site = %d", dest, status)
		}
		if status := ask("/files/desktop/a.html", "Cross-Site", dest); status != http.StatusTemporaryRedirect {
			t.Errorf("a page in %s through another site = %d", dest, status)
		}
		for _, site := range []string{"same-origin", "same-site", "none", ""} {
			if status := ask("/api/x", site, dest); status != http.StatusOK || strings.Count(cookies, session) != 2 {
				t.Errorf("%s from %q = %d with %q", dest, site, status, cookies)
			}
		}
	}
	// A tab keeps what the browser decided.
	for _, dest := range []string{"document", "Document"} {
		if status := ask("/api/x", "cross-site", dest); status != http.StatusOK || strings.Count(cookies, session) != 2 {
			t.Errorf("%q through another site = %d", dest, status)
		}
	}
	// A route that needs no login does not see it either, and other cookies stay.
	if status := ask("/api/auth/status", "cross-site", "iframe"); status != http.StatusOK || cookies != "app=1; other=2" {
		t.Errorf("an open route = %d with %q", status, cookies)
	}
	// The address of a desktop app carries its own right.
	const app = "Apps/a/index.html"
	token, err := issueDesktopEmbedToken(s.Cfg.Auth.SessionSecret, app, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	if status := ask(desktopTicketPrefix+token+"/files/desktop/"+app, "cross-site", "iframe"); status != http.StatusOK {
		t.Errorf("an app with its token = %d", status)
	}
}
