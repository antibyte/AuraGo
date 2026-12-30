package server

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"aurago/internal/desktop"
	"golang.org/x/image/font/gofont/goregular"
)

func TestDesktopAppearanceHTTP(t *testing.T) {
	s, read, write, admin := desktopWorkspaceHandlerFixture(t)
	h := handleDesktopAppearance(s)
	request := func(token, method, query string, body []byte, expect int) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(method, "/api/desktop/appearance"+query, bytes.NewReader(body))
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != expect {
			t.Fatalf("%s %s: %d want %d", method, query, rec.Code, expect)
		}
		return rec
	}
	for _, token := range []string{read, write} {
		request(token, "POST", "?kind=font", goregular.TTF, http.StatusForbidden)
		request(token, "GET", "", nil, http.StatusForbidden)
	}
	catalog := request(admin, "GET", "", nil, http.StatusOK)
	if !strings.Contains(catalog.Body.String(), "Manrope") || !strings.Contains(catalog.Body.String(), "Numix Circle") {
		t.Fatal("missing catalog entries")
	}
	request(admin, "POST", "?catalog="+url.QueryEscape("https://invalid"), nil, http.StatusBadRequest)
	request(admin, "POST", "?kind=font", []byte("not a font"), http.StatusBadRequest)
	request(admin, "POST", "?app_id=files", make([]byte, desktop.AppIconLimit+1), http.StatusRequestEntityTooLarge)
	request(admin, "PUT", "?app_id=files", []byte(`{"icon":"papirus:folder"}`), http.StatusOK)
	request(admin, "PUT", "?app_id=files", []byte(`{"icon":"papirus:no-such-icon"}`), http.StatusBadRequest)
	request(admin, "PUT", "?app_id=files", []byte(`{}`), http.StatusBadRequest)
	request(admin, "PUT", "?app_id=files", []byte(`{"icon":"logo:https://invalid"}`), http.StatusBadRequest)
	font := request(admin, "POST", "?kind=font&name=Go.ttf", goregular.TTF, http.StatusOK)
	var result struct {
		ID string `json:"id"`
	}
	if err := json.Unmarshal(font.Body.Bytes(), &result); err != nil || !strings.HasPrefix(result.ID, "font_") {
		t.Fatal(err)
	}
	q := "?pack=" + result.ID
	response := request(admin, "GET", q+"&item=ttf", nil, http.StatusOK)
	if !bytes.Equal(response.Body.Bytes(), goregular.TTF) || response.Header().Get("Content-Type") != "font/ttf" || response.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Fatal("bad font delivery")
	}
	request(admin, "GET", q+"&item=info", nil, http.StatusNotFound)
	request(admin, "DELETE", q, nil, http.StatusOK)
	request(admin, "GET", q+"&item=ttf", nil, http.StatusNotFound)

	var buf bytes.Buffer
	w := zip.NewWriter(&buf)
	const image = `<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h8v8z"/></svg>`
	for name, value := range map[string]string{"index.theme": "[Icon Theme]\nName=Sample\nDirectories=apps\n[apps]\nSize=32\n", "apps/console.svg": image} {
		f, err := w.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := io.WriteString(f, value); err != nil {
			t.Fatal(err)
		}
	}
	if err := w.Close(); err != nil {
		t.Fatal(err)
	}
	pack := request(admin, "POST", "?kind=icons", buf.Bytes(), http.StatusOK)
	if err := json.Unmarshal(pack.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	svg := request(admin, "GET", "?pack="+result.ID+"&item=0.svg", nil, http.StatusOK)
	if svg.Body.String() != image || !strings.Contains(svg.Header().Get("Content-Security-Policy"), "sandbox") || svg.Header().Get("Content-Type") != "image/svg+xml" {
		t.Fatal("SVG isolation missing")
	}
	svc, _, err := s.getDesktopService(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	boot, err := svc.Bootstrap(t.Context())
	if err != nil || boot.Appearance == nil || boot.Appearance.AppIcons["files"] != "papirus:folder" {
		t.Fatal(err)
	}
	req := httptest.NewRequest("GET", "/api/desktop/bootstrap", nil)
	req.Header.Set("Authorization", "Bearer "+read)
	if filterDesktopBootstrap(s, req, boot).Appearance != nil {
		t.Fatal("private appearance leaked")
	}
	s.CfgMu.Lock()
	s.Cfg.VirtualDesktop.ReadOnly = true
	s.CfgMu.Unlock()
	request(admin, "DELETE", "?pack="+result.ID, nil, http.StatusForbidden)
	request(admin, "POST", "?kind=font", goregular.TTF, http.StatusForbidden)
	request(admin, "GET", "?pack="+result.ID+"&item=index", nil, http.StatusOK)
}

func TestDesktopAppearanceBrowserOrigin(t *testing.T) {
	s := newDesktopFilesystemTestServer(t)
	for _, origin := range []string{"", "https://invalid.example", "null"} {
		req := httptest.NewRequest("POST", "/api/desktop/appearance?kind=font", bytes.NewReader(goregular.TTF))
		req.Header.Set("Origin", origin)
		rec := httptest.NewRecorder()
		handleDesktopAppearance(s).ServeHTTP(rec, req)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("origin %q: %d", origin, rec.Code)
		}
	}
}
