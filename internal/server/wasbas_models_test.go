package server

import (
	"bytes"
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"aurago/internal/wasbas/models"
)

// localNeedle3 is the verified weight file kept outside the repository. Tests that need real
// bytes skip when it is absent; no test downloads anything.
const localNeedle3 = `C:\disposable\wasbas\cactus\dl\models\needle3.cact`

func newWasBasModelsServer(t *testing.T, network bool, fetch models.Fetcher) *Server {
	t.Helper()
	s := newWasBasTestServer(false)
	s.Cfg.Directories.DataDir = t.TempDir()
	s.Cfg.Agent.AllowNetworkRequests = network
	s.wasbasModelFetch = fetch
	return s
}

func wasbasModelPost(s *Server, target, body, origin string) *httptest.ResponseRecorder {
	h := map[string]string{"Content-Type": "application/json"}
	if origin != "" {
		h["Origin"] = origin
	}
	return serveWasBas(s, http.MethodPost, target, body, h)
}

func wasbasModelFailFetch(ctx context.Context, url string) (io.ReadCloser, error) {
	return io.NopCloser(strings.NewReader("not the weights")), nil
}

func TestWasBasModelsList(t *testing.T) {
	for _, network := range []bool{false, true} {
		s := newWasBasModelsServer(t, network, nil)
		rr := serveWasBas(s, http.MethodGet, "/api/wasbas/models", "", nil)
		var got struct {
			Models    []models.Status `json:"models"`
			Downloads bool            `json:"downloads"`
		}
		wantWasBasStatus(t, rr, 200)
		decodeWasBasBody(t, rr, &got)
		if got.Downloads != network || len(got.Models) != 3 {
			t.Fatalf("network %v: %+v", network, got)
		}
		for i, name := range []string{"needle3", "whistle", "mirage"} {
			m := got.Models[i]
			if m.Name != name || m.State != "missing" || m.Size <= 0 || len(m.SHA256) != 64 {
				t.Errorf("model %d = %+v", i, m)
			}
		}
	}
	s := newWasBasModelsServer(t, true, nil)
	if rr := serveWasBas(s, http.MethodPost, "/api/wasbas/models", "", nil); rr.Code != 405 {
		t.Errorf("POST list = %d", rr.Code)
	}
}

func wantWasBasStatus(t *testing.T, rr *httptest.ResponseRecorder, status int) {
	t.Helper()
	if rr.Code != status {
		t.Fatalf("status = %d, want %d; body = %.300s", rr.Code, status, rr.Body.String())
	}
}

func TestWasBasModelsDownloadDenied(t *testing.T) {
	s := newWasBasModelsServer(t, false, wasbasModelFailFetch)
	rr := wasbasModelPost(s, "/api/wasbas/models/download", `{"name":"needle3"}`, "http://example.com")
	wantWasBasError(t, rr, 403, "network_denied")
	if st := s.wasbasModelStore(s.Cfg.Directories.DataDir).Status("needle3"); st.State != "missing" {
		t.Errorf("state after denied POST = %+v", st)
	}
}

func TestWasBasModelsDownloadUnknownName(t *testing.T) {
	s := newWasBasModelsServer(t, true, wasbasModelFailFetch)
	for _, body := range []string{`{"name":"nope"}`, `{"name":"../needle3"}`, `{"name":""}`} {
		wantWasBasError(t, wasbasModelPost(s, "/api/wasbas/models/download", body, "http://example.com"), 400, "unknown_model")
	}
	for _, body := range []string{`{"url":"http://127.0.0.1/x"}`, `not json`} {
		if rr := wasbasModelPost(s, "/api/wasbas/models/download", body, "http://example.com"); rr.Code != 400 {
			t.Errorf("body %q: status %d", body, rr.Code)
		}
	}
}

func TestWasBasModelsDownloadCSRF(t *testing.T) {
	var fetched int
	s := newWasBasModelsServer(t, true, func(ctx context.Context, url string) (io.ReadCloser, error) {
		fetched++
		return wasbasModelFailFetch(ctx, url)
	})
	for _, origin := range []string{"http://evil.example", ""} {
		rr := wasbasModelPost(s, "/api/wasbas/models/download", `{"name":"needle3"}`, origin)
		if rr.Code != 403 {
			t.Errorf("origin %q: status %d", origin, rr.Code)
		}
	}
	time.Sleep(50 * time.Millisecond)
	if fetched != 0 {
		t.Errorf("fetcher ran %d times for rejected requests", fetched)
	}
}

func TestWasBasModelsDownloadFailsOnWrongBytes(t *testing.T) {
	var urls []string
	s := newWasBasModelsServer(t, true, func(ctx context.Context, url string) (io.ReadCloser, error) {
		urls = append(urls, url)
		return wasbasModelFailFetch(ctx, url)
	})
	rr := wasbasModelPost(s, "/api/wasbas/models/download", `{"name":"needle3"}`, "http://example.com")
	wantWasBasStatus(t, rr, 202)
	if !strings.Contains(rr.Body.String(), `"started":true`) {
		t.Fatalf("body = %s", rr.Body.String())
	}
	st := waitWasBasModel(t, s, "needle3", "failed")
	if st.Reason != "checksum" {
		t.Errorf("reason = %q", st.Reason)
	}
	if len(urls) != 1 || urls[0] != models.URL(mustModel(t, "needle3")) {
		t.Errorf("fetched %v", urls)
	}
	wantWasBasError(t, serveWasBas(s, http.MethodGet, "/api/wasbas/models/file?name=needle3", "", nil), 404, "not_found")
}

func mustModel(t *testing.T, name string) models.Model {
	t.Helper()
	m, ok := models.Lookup(name)
	if !ok {
		t.Fatalf("no model %s", name)
	}
	return m
}

func waitWasBasModel(t *testing.T, s *Server, name, want string) models.Status {
	t.Helper()
	store := s.wasbasModelStore(s.Cfg.Directories.DataDir)
	deadline := time.Now().Add(60 * time.Second)
	for time.Now().Before(deadline) {
		if st := store.Status(name); st.State == want {
			return st
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatalf("model %s never reached %s: %+v", name, want, store.Status(name))
	return models.Status{}
}

func TestWasBasModelsDownloadAndFile(t *testing.T) {
	weights, err := os.ReadFile(localNeedle3)
	if err != nil {
		t.Skip("local needle3 weights not available")
	}
	s := newWasBasModelsServer(t, true, func(ctx context.Context, url string) (io.ReadCloser, error) {
		return io.NopCloser(bytes.NewReader(weights)), nil
	})
	wantWasBasError(t, serveWasBas(s, http.MethodGet, "/api/wasbas/models/file?name=needle3", "", nil), 404, "not_found")
	rr := wasbasModelPost(s, "/api/wasbas/models/download", `{"name":"needle3"}`, "http://example.com")
	wantWasBasStatus(t, rr, 202)
	st := waitWasBasModel(t, s, "needle3", "ready")
	if st.Loaded != st.Size && st.Loaded != 0 {
		t.Errorf("status = %+v", st)
	}
	if _, err := os.Stat(filepath.Join(s.Cfg.Directories.DataDir, "wasbas-models", "needle3.cact")); err != nil {
		t.Fatal(err)
	}
	// A second POST for a ready model starts nothing.
	rr = wasbasModelPost(s, "/api/wasbas/models/download", `{"name":"needle3"}`, "http://example.com")
	wantWasBasStatus(t, rr, 202)
	if !strings.Contains(rr.Body.String(), `"started":false`) {
		t.Errorf("second POST body = %s", rr.Body.String())
	}
	rr = serveWasBas(s, http.MethodGet, "/api/wasbas/models/file?name=needle3", "", nil)
	wantWasBasStatus(t, rr, 200)
	m := mustModel(t, "needle3")
	if got := rr.Header().Get("ETag"); got != `"`+m.SHA256+`"` {
		t.Errorf("ETag = %q", got)
	}
	if got := rr.Header().Get("Content-Type"); got != "application/octet-stream" {
		t.Errorf("Content-Type = %q", got)
	}
	if !bytes.Equal(rr.Body.Bytes(), weights) {
		t.Error("served bytes differ from the weights")
	}
	wantWasBasError(t, serveWasBas(s, http.MethodGet, "/api/wasbas/models/file?name=..%2Fneedle3", "", nil), 404, "not_found")
	wantWasBasError(t, serveWasBas(s, http.MethodGet, "/api/wasbas/models/file?name=whistle", "", nil), 404, "not_found")
}
