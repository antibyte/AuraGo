package server

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/config"
	"aurago/internal/tools"
)

func TestHomepageStudioImageDesktopRoute(t *testing.T) {
	s, readToken, _ := testDesktopPermissionServer(t)
	adminToken, _, err := s.TokenManager.Create("fixture", []string{desktopScopeAdmin}, nil)
	if err != nil {
		t.Fatal(err)
	}
	s.Cfg.WebConfig.Enabled = true
	s.Cfg.ImageGeneration.Enabled = false
	mux := http.NewServeMux()
	s.registerConfigAPIRoutes(mux, nil)
	handler := desktopIntegrationHandler(s, mux)
	for _, tc := range []struct {
		method, token string
		status        int
	}{
		{"GET", readToken, 403}, {"POST", readToken, 403},
		{"GET", adminToken, 200}, {"POST", adminToken, 503},
	} {
		r := httptest.NewRequest(tc.method, "/api/desktop/integrations/homepage/studio-image", nil)
		r.Header.Set("Authorization", "Bearer "+tc.token)
		rr := httptest.NewRecorder()
		handler.ServeHTTP(rr, r)
		if rr.Code != tc.status || (rr.Code == 200 && !strings.Contains(rr.Body.String(), `"ready":false`)) {
			t.Fatalf("image route %s status %d, want %d", tc.method, rr.Code, tc.status)
		}
	}
}

func TestHomepageStudioImage(t *testing.T) {
	dir := t.TempDir()
	db, err := tools.InitImageGalleryDB(filepath.Join(dir, "gallery.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	s := &Server{Cfg: &config.Config{}, ImageGalleryDB: db}
	s.Cfg.VirtualDesktop.Enabled = true
	s.Cfg.Directories.DataDir = dir
	ig := &s.Cfg.ImageGeneration
	ig.ProviderType, ig.ResolvedModel = "openai", "studio-test"
	ig.DefaultSize, ig.DefaultQuality, ig.DefaultStyle = "1024x1024", "standard", "natural"
	ig.MaxMonthly = 1
	calls := 0
	generate := func(ctx context.Context, cfg tools.ImageGenConfig, prompt string, opts tools.ImageGenOptions) (*tools.ImageGenResult, error) {
		calls++
		if cfg.APIKey != ig.APIKey || cfg.Model != ig.ResolvedModel || cfg.DataDir != dir ||
			opts.Size != ig.DefaultSize || opts.Quality != ig.DefaultQuality || opts.Style != ig.DefaultStyle {
			t.Fatal("provider defaults were not used")
		}
		switch prompt {
		case "fail":
			return nil, errors.New("private provider response")
		case "cancel":
			s.revokeDesktopRuns()
			if ctx.Err() == nil {
				t.Fatal("provider context survived revocation")
			}
		case "forest":
		default:
			t.Fatal("unexpected prompt")
		}
		return &tools.ImageGenResult{Filename: "sample.png", WebPath: "/files/generated_images/sample.png", Prompt: prompt}, nil
	}
	handler := handleHomepageStudioImage(s, generate)
	request := func(method, body string, want int, fragment string) {
		t.Helper()
		r := httptest.NewRequest(method, "/api/homepage/studio-image", strings.NewReader(body))
		r.Header.Set("Content-Type", "application/json")
		rr := httptest.NewRecorder()
		handler.ServeHTTP(rr, r)
		out := rr.Body.String()
		if rr.Code != want || !strings.Contains(out, fragment) || strings.Contains(out, "private provider") ||
			strings.Contains(out, "fixture-credential") || strings.Contains(out, "forest") {
			t.Fatalf("unexpected or sensitive response for %s (status %d, want %d)", method, rr.Code, want)
		}
	}
	const input = `{"prompt":"  forest  "}`
	request("GET", "", 200, `"ready":false`)
	ig.Enabled = true
	request("GET", "", 200, `"ready":false`)
	request("POST", input, 503, "")
	ig.APIKey = "fixture-credential"
	ig.ResolvedModel = ""
	request("GET", "", 200, `"ready":false`)
	ig.ResolvedModel = "studio-test"
	request("GET", "", 200, `"ready":true`)
	s.Cfg.VirtualDesktop.ReadOnly = true
	request("GET", "", 200, `"ready":false`)
	request("POST", input, 403, "")
	s.Cfg.VirtualDesktop.ReadOnly = false
	request("PUT", input, 405, "")
	request("POST", `{"prompt":"  "}`, 400, "")
	request("POST", strings.Repeat("x", 17000), 400, "")
	if calls != 0 {
		t.Fatal("generation during discovery or invalid request")
	}
	request("POST", `{"prompt":"fail"}`, 502, "")
	request("POST", `{"prompt":"cancel"}`, 409, "")
	request(http.MethodPost, input, 200, "/files/generated_images/sample.png")
	request(http.MethodPost, input, 429, "")
	if count, err := tools.ImageGalleryMonthlyCount(db); calls != 3 || count != 1 || err != nil {
		t.Fatalf("calls=%d, gallery entries=%d, err=%v", calls, count, err)
	}
}
