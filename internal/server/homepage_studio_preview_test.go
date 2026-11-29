package server

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"

	"aurago/internal/config"
	"aurago/internal/tools"
)

func TestHomepageStudioStaticProjectPreview(t *testing.T) {
	workspace := t.TempDir()
	db, err := tools.InitHomepageRegistryDB(filepath.Join(t.TempDir(), "registry.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	project := filepath.Join(workspace, "demo")
	output := filepath.Join(project, "dist")
	if err := os.MkdirAll(output, 0700); err != nil {
		t.Fatal(err)
	}
	for name, content := range map[string]string{
		"demo/package.json":        `{}`,
		"demo/index.html":          `<h1>Unbuilt source</h1>`,
		"demo/dist/index.html":     `<h1>Project preview</h1><script src="/main.js" type="module"></script>`,
		"demo/dist/main.js":        `document.body.dataset.ready = 'true';`,
		"demo/dist/secrets.json":   `{}`,
		"demo/dist/private.html":   `-----BEGIN PRIVATE KEY-----`,
		"demo/dist/private.JS.map": `{}`,
		"outside.html":             `<h1>Outside the project</h1>`,
	} {
		if err := os.WriteFile(filepath.Join(workspace, filepath.FromSlash(name)), []byte(content), 0600); err != nil {
			t.Fatal(err)
		}
	}
	id, _, err := tools.RegisterProject(db, tools.HomepageProject{Name: "demo", ProjectDir: "demo", Framework: "vite"})
	if err != nil {
		t.Fatal(err)
	}
	s := &Server{Cfg: &config.Config{}, HomepageRegistryDB: db}
	s.Cfg.Homepage.Enabled = true
	s.Cfg.Homepage.WorkspacePath = workspace
	link := handleHomepageStudioPreviewLink(s)
	serve := securityHeadersMiddleware(handleHomepageStudioPreview(s), false, false)
	request := func(handler http.Handler, method, target string) *httptest.ResponseRecorder {
		t.Helper()
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, httptest.NewRequest(method, target, nil))
		return rec
	}
	linkPath := "/api/homepage/studio-preview?site_id=" + strconv.FormatInt(id, 10)
	res := request(link, http.MethodGet, linkPath)
	var preview struct {
		Available bool   `json:"available"`
		URL       string `json:"url"`
	}
	if err := json.Unmarshal(res.Body.Bytes(), &preview); err != nil || res.Code != http.StatusOK || !preview.Available || !strings.HasPrefix(preview.URL, homepageStudioPreviewPrefix) {
		t.Fatalf("preview link returned %d %s (%v)", res.Code, res.Body.String(), err)
	}
	res = request(serve, http.MethodGet, preview.URL)
	if res.Code != http.StatusOK || !strings.Contains(res.Body.String(), "Project preview") ||
		!strings.Contains(res.Body.String(), `src="`+preview.URL+`main.js"`) ||
		!strings.Contains(res.Header().Get("Content-Security-Policy"), "sandbox allow-scripts") ||
		strings.Contains(res.Header().Get("Content-Security-Policy"), "allow-same-origin") || res.Header().Get("X-Frame-Options") != "" {
		t.Fatalf("preview document returned %d %s", res.Code, res.Body.String())
	}
	res = request(serve, http.MethodGet, preview.URL+"main.js")
	if res.Code != http.StatusOK || res.Header().Get("Access-Control-Allow-Origin") != "*" || !strings.Contains(res.Body.String(), "dataset.ready") {
		t.Fatalf("preview module returned %d %s", res.Code, res.Body.String())
	}
	for _, name := range []string{"../outside.html", "secrets.json", "private.html", "private.JS.map"} {
		if res := request(serve, http.MethodGet, preview.URL+name); res.Code != http.StatusNotFound {
			t.Errorf("%s returned %d", name, res.Code)
		}
	}
	if res := request(serve, http.MethodGet, homepageStudioPreviewPrefix+"invalid/index.html"); res.Code != http.StatusUnauthorized {
		t.Fatalf("invalid capability returned %d", res.Code)
	}
	s.Cfg.Auth.Enabled = true
	if res := request(link, http.MethodGet, linkPath); res.Code != http.StatusUnauthorized {
		t.Fatalf("unauthenticated link returned %d", res.Code)
	}
	if err := tools.ArchiveHomepageSite(db, id, "test", "archive preview fixture"); err != nil {
		t.Fatal(err)
	}
	if res := request(serve, http.MethodGet, preview.URL); res.Code != http.StatusNotFound {
		t.Fatalf("archived project capability returned %d", res.Code)
	}
}
