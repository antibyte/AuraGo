package server

import (
	"context"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"

	"aurago/internal/tubewatch"
)

// The state route is polled every minute per open window: it must send an ETag, answer 304 with an empty
// body for a matching If-None-Match, keep Cache-Control: no-store and send a new ETag after a change.
func TestTubeWatchStateETagAndNotModified(t *testing.T) {
	s, readToken, _ := testDesktopPermissionServer(t)
	s.Cfg.VirtualDesktop.Enabled = true
	svc, err := tubewatch.New(tubewatch.Options{Path: filepath.Join(t.TempDir(), "tubewatch.db"), ThumbDir: filepath.Join(t.TempDir(), "thumbs"), Fetcher: tubeWatchTestFetcher{},
		Policy: func() tubewatch.Policy { return tubewatch.Policy{Enabled: true} }})
	if err != nil {
		t.Fatal(err)
	}
	defer svc.Close()
	s.TubeWatch = svc
	get := func(ifNoneMatch string) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(http.MethodGet, "/api/desktop/tubewatch/state", nil)
		r.Header.Set("Authorization", "Bearer "+readToken)
		if ifNoneMatch != "" {
			r.Header.Set("If-None-Match", ifNoneMatch)
		}
		w := httptest.NewRecorder()
		s.handleTubeWatch(w, r)
		return w
	}

	first := get("")
	etag := first.Header().Get("ETag")
	if first.Code != http.StatusOK || etag == "" || first.Header().Get("Cache-Control") != "no-store" || first.Body.Len() == 0 {
		t.Fatalf("state -> %d, etag %q, cache %q, %d bytes; want 200 with an ETag and a body", first.Code, etag, first.Header().Get("Cache-Control"), first.Body.Len())
	}
	for _, header := range []string{etag, "W/" + etag, "*"} {
		w := get(header)
		if w.Code != http.StatusNotModified || w.Body.Len() != 0 || w.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("If-None-Match %q -> %d with %d bytes, cache %q; want 304 without a body", header, w.Code, w.Body.Len(), w.Header().Get("Cache-Control"))
		}
	}
	// A client may send several If-None-Match header lines; every one of them counts.
	getAll := func(values ...string) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(http.MethodGet, "/api/desktop/tubewatch/state", nil)
		r.Header.Set("Authorization", "Bearer "+readToken)
		for _, v := range values {
			r.Header.Add("If-None-Match", v)
		}
		w := httptest.NewRecorder()
		s.handleTubeWatch(w, r)
		return w
	}
	if w := getAll(`"stale"`, etag); w.Code != http.StatusNotModified || w.Body.Len() != 0 {
		t.Fatalf("a matching If-None-Match in a later header line -> %d with %d bytes; want 304 without a body", w.Code, w.Body.Len())
	}
	if w := getAll(`"stale"`, `"other"`); w.Code != http.StatusOK || w.Body.Len() == 0 {
		t.Fatalf("unrelated If-None-Match header lines -> %d with %d bytes; want 200 with a body", w.Code, w.Body.Len())
	}
	if w := get(`"stale"`); w.Code != http.StatusOK || w.Header().Get("ETag") != etag || w.Body.Len() == 0 {
		t.Fatalf("stale If-None-Match -> %d, etag %q, %d bytes; want 200 with the current ETag", w.Code, w.Header().Get("ETag"), w.Body.Len())
	}

	settings, err := svc.Settings(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	settings.PollMinutes = 45
	if _, err := svc.UpdateSettings(context.Background(), settings); err != nil {
		t.Fatal(err)
	}
	changed := get(etag)
	if changed.Code != http.StatusOK || changed.Header().Get("ETag") == etag || changed.Body.Len() == 0 {
		t.Fatalf("state after a change with the old ETag -> %d, etag %q, %d bytes; want 200 with a new ETag", changed.Code, changed.Header().Get("ETag"), changed.Body.Len())
	}
}
