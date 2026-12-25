package server

import (
	"bytes"
	"encoding/json"
	"image"
	"image/png"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"testing"

	"aurago/internal/config"
	"aurago/internal/tools"
)

func TestHomepageStudioPreviewResourcePaths(t *testing.T) {
	s := newHomepagePreviewScope("/site/")
	const candidates = "data:image/svg+xml,%3Csvg%3E 1x, //cdn/image.png 2x, ./photo.jpg 3x, /wide,a.jpg 4x, /small.jpg, /last.jpg"
	if got := s.srcset(candidates); got != "data:image/svg+xml,%3Csvg%3E 1x, //cdn/image.png 2x, ./photo.jpg 3x, /site/wide,a.jpg 4x, /site/small.jpg, /site/last.jpg" {
		t.Errorf("srcset = %s", got)
	}
	const css = `/* url(/ignored) */ a{content:'url(/text)';background:url(//cdn/img),url(#filter),url(data:image/png;base64,abc),url(https://host/img),url(../img),url("/photo a.jpg")} @import url('/theme.css');`
	want := strings.NewReplacer("/photo", "/site/photo", "/theme", "/site/theme").Replace(css)
	if got := s.css(css); got != want {
		t.Errorf("css = %s", got)
	}
	const html = `<script>let style="url(/unchanged)"</script><link imagesrcset="/wide.jpg 2x">`
	if got := string(scopeHomepagePreviewHTML([]byte(html), s.base)); got != strings.Replace(html, "/wide", "/site/wide", 1) {
		t.Errorf("HTML = %s", got)
	}
}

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
	var pixel bytes.Buffer
	if err := png.Encode(&pixel, image.NewRGBA(image.Rect(0, 0, 12, 12))); err != nil {
		t.Fatal(err)
	}
	for name, content := range map[string]string{
		"demo/dist/small.png":      pixel.String(),
		"demo/dist/large.png":      pixel.String(),
		"demo/dist/bg.png":         pixel.String(),
		"demo/dist/image.png":      pixel.String(),
		"demo/dist/theme.css":      "body{color:green}",
		"demo/package.json":        `{}`,
		"demo/index.html":          `<h1>Unbuilt source</h1>`,
		"demo/dist/index.html":     `<link href="/assets.css" rel="stylesheet"><style>b{background:url('/icon.svg')}</style><h1>Project preview</h1><img srcset="/small.png 1x, /large.png 2x" style="background:url(/bg.png)"><script src="/main.js" type="module"></script>`,
		"demo/dist/assets.css":     `@import "/theme.css"; body{background:URL( /image.png )}`,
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
	for _, asset := range []string{"small.png", "large.png", "bg.png", "assets.css", "icon.svg"} {
		if !strings.Contains(res.Body.String(), preview.URL+asset) {
			t.Errorf("unscoped asset %s", asset)
		}
	}
	res = request(serve, http.MethodGet, preview.URL+"assets.css")
	if res.Code != http.StatusOK || !strings.Contains(res.Body.String(), preview.URL+"theme.css") || !strings.Contains(res.Body.String(), preview.URL+"image.png") {
		t.Errorf("preview CSS returned %d %s", res.Code, res.Body.String())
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
	t.Run("browser assets", func(t *testing.T) {
		browser := personalRadioBrowser(t)
		var mu sync.Mutex
		hits := map[string]bool{}
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if file, ok := strings.CutPrefix(r.URL.Path, preview.URL); ok {
				mu.Lock()
				hits[file] = true
				mu.Unlock()
			}
			serve.ServeHTTP(w, r)
		}))
		defer server.Close()
		page := browser.MustPage(server.URL + preview.URL)
		defer page.MustClose()
		page.MustWaitLoad()
		if page.MustEval(`()=>document.querySelector('img')?.naturalWidth`).Int() != 12 {
			t.Error("responsive image did not load from the project")
		}
		mu.Lock()
		defer mu.Unlock()
		if !hits["small.png"] && !hits["large.png"] {
			t.Error("no scoped srcset request")
		}
		for _, file := range []string{"assets.css", "theme.css", "image.png", "bg.png"} {
			if !hits[file] {
				t.Errorf("no scoped request for %s", file)
			}
		}
	})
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
