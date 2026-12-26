package server

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"image"
	"image/png"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"

	"aurago/internal/config"
)

func TestPixelConfigIncludesCapabilities(t *testing.T) {
	cfg := &config.Config{}
	cfg.ImageGeneration.Enabled = true
	cfg.ImageGeneration.ProviderType = "openai"
	cfg.ImageGeneration.ResolvedModel = "dall-e-3"
	cfg.ImageGeneration.DefaultSize = "1024x1024"
	cfg.ImageGeneration.MaxMonthly = 100

	s := &Server{
		Cfg:    cfg,
		Logger: slog.New(slog.NewTextHandler(io.Discard, nil)),
	}

	req := httptest.NewRequest(http.MethodGet, "/api/pixel/config", nil)
	rr := httptest.NewRecorder()
	handlePixelConfig(s).ServeHTTP(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", rr.Code, rr.Body.String())
	}

	var body map[string]interface{}
	if err := json.Unmarshal(rr.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	for _, key := range []string{"supports_remove_bg", "supports_upscale", "max_monthly", "daily_count"} {
		if _, ok := body[key]; !ok {
			t.Fatalf("config missing %q: %v", key, body)
		}
	}
	if body["supports_upscale"] != true {
		t.Fatalf("supports_upscale should be true, got %v", body["supports_upscale"])
	}
	if body["supports_remove_bg"] != true {
		t.Fatalf("supports_remove_bg should be true for openai, got %v", body["supports_remove_bg"])
	}
}

func TestPixelUpscaleDisabledWhenImageGenOff(t *testing.T) {
	cfg := &config.Config{}
	cfg.VirtualDesktop.Enabled = true
	cfg.ImageGeneration.Enabled = false

	s := &Server{
		Cfg:    cfg,
		Logger: slog.New(slog.NewTextHandler(io.Discard, nil)),
	}

	req := httptest.NewRequest(http.MethodPost, "/api/pixel/upscale", bytes.NewReader([]byte(`{"source_data":"data:image/png;base64,AA=="}`)))
	rr := httptest.NewRecorder()
	handlePixelUpscale(s).ServeHTTP(rr, req)

	if rr.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, body = %s", rr.Code, rr.Body.String())
	}
}

func TestPixelUpscaleReturnsPNG(t *testing.T) {
	src := image.NewRGBA(image.Rect(0, 0, 8, 8))
	var pngBuf bytes.Buffer
	if err := png.Encode(&pngBuf, src); err != nil {
		t.Fatalf("encode png: %v", err)
	}

	s := newDesktopFilesystemTestServer(t)
	s.Cfg.ImageGeneration.Enabled = true

	payload, _ := json.Marshal(map[string]interface{}{
		"source_data": "data:image/png;base64," + base64.StdEncoding.EncodeToString(pngBuf.Bytes()),
		"scale":       2,
	})
	req := httptest.NewRequest(http.MethodPost, "/api/pixel/upscale", bytes.NewReader(payload))
	rr := httptest.NewRecorder()
	handlePixelUpscale(s).ServeHTTP(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", rr.Code, rr.Body.String())
	}

	var body map[string]interface{}
	if err := json.Unmarshal(rr.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if body["status"] != "ok" {
		t.Fatalf("unexpected status: %v", body)
	}
	if int(body["width"].(float64)) != 16 || int(body["height"].(float64)) != 16 {
		t.Fatalf("expected 16x16 upscale, got %v x %v", body["width"], body["height"])
	}
	if body["format"] != "png" {
		t.Fatalf("format = %v, want png", body["format"])
	}
}

func TestPixelGenerateReportsPNGFormat(t *testing.T) {
	t.Setenv("AURAGO_SSRF_ALLOW_LOOPBACK", "1")
	src := image.NewRGBA(image.Rect(0, 0, 4, 4))
	var pngBuf bytes.Buffer
	if err := png.Encode(&pngBuf, src); err != nil {
		t.Fatalf("encode png: %v", err)
	}
	provider := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/images/generations" {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"data": []map[string]string{{"b64_json": base64.StdEncoding.EncodeToString(pngBuf.Bytes())}},
		})
	}))
	defer provider.Close()

	s := newDesktopFilesystemTestServer(t)
	s.Cfg.ImageGeneration.Enabled = true
	s.Cfg.ImageGeneration.ProviderType = "openai"
	s.Cfg.ImageGeneration.BaseURL = provider.URL + "/v1"
	s.Cfg.ImageGeneration.APIKey = "sk-test"
	s.Cfg.ImageGeneration.ResolvedModel = "dall-e-3"
	s.Cfg.ImageGeneration.DefaultSize = "1024x1024"

	payload, _ := json.Marshal(map[string]interface{}{"prompt": "a test image"})
	req := httptest.NewRequest(http.MethodPost, "/api/pixel/generate", bytes.NewReader(payload))
	rr := httptest.NewRecorder()
	handlePixelGenerate(s).ServeHTTP(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", rr.Code, rr.Body.String())
	}
	var body map[string]interface{}
	if err := json.Unmarshal(rr.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if body["format"] != "png" {
		t.Fatalf("format = %v, want png", body["format"])
	}
}

func TestImageFormatFromFilename(t *testing.T) {
	cases := map[string]string{
		"img_123.png":  "png",
		"img_123.jpeg": "jpeg",
		"img_123.jpg":  "jpeg",
		"img_123.webp": "webp",
		"img_123":      "png",
	}
	for name, want := range cases {
		if got := imageFormatFromFilename(name); got != want {
			t.Fatalf("imageFormatFromFilename(%q) = %q, want %q", name, got, want)
		}
	}
}

func TestPixelRemoveBGDisabledWithoutImg2Img(t *testing.T) {
	cfg := &config.Config{}
	cfg.VirtualDesktop.Enabled = true
	cfg.ImageGeneration.Enabled = true
	cfg.ImageGeneration.ProviderType = "google"

	s := &Server{
		Cfg:    cfg,
		Logger: slog.New(slog.NewTextHandler(io.Discard, nil)),
	}

	req := httptest.NewRequest(http.MethodPost, "/api/pixel/remove-bg", bytes.NewReader([]byte(`{"source_data":"data:image/png;base64,AA=="}`)))
	rr := httptest.NewRecorder()
	handlePixelRemoveBG(s).ServeHTTP(rr, req)

	if rr.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, body = %s", rr.Code, rr.Body.String())
	}
}
