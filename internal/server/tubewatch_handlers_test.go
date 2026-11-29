package server

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"aurago/internal/tubewatch"
)

type tubeWatchTestFetcher map[string]string

func (f tubeWatchTestFetcher) Get(_ context.Context, rawURL string, _ int64, _ http.Header, _ func([]byte) bool) (*tubewatch.FetchResult, error) {
	body, ok := f[rawURL]
	if !ok {
		return &tubewatch.FetchResult{Status: http.StatusNotFound}, nil
	}
	ct := "text/html"
	if strings.HasPrefix(rawURL, "https://i.ytimg.com/") {
		ct = "image/jpeg"
	}
	return &tubewatch.FetchResult{Status: http.StatusOK, Body: []byte(body), ContentType: ct}, nil
}

func TestTubeWatchHandlersScopesOriginReadOnlyAndRoutes(t *testing.T) {
	s, readToken, writeToken := testDesktopPermissionServer(t)
	s.Cfg.VirtualDesktop.Enabled = true
	id, other := "UC"+strings.Repeat("h", 22), "UC"+strings.Repeat("o", 22)
	feed := func(c string) string {
		return `<?xml version="1.0"?><feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns="http://www.w3.org/2005/Atom"><yt:channelId>` + c + `</yt:channelId><title>Handler</title></feed>`
	}
	fetcher := tubeWatchTestFetcher{
		"https://www.youtube.com/@handler":                          `<link rel="canonical" href="https://www.youtube.com/channel/` + id + `"><meta property="og:title" content="Handler"><meta property="og:image" content="https://yt3.googleusercontent.com/abc=s900-c-k">`,
		"https://www.youtube.com/feeds/videos.xml?channel_id=" + id: feed(id),
		"https://i.ytimg.com/vi/vid00000001/mqdefault.jpg":          "\xff\xd8\xff\xe0jpegdata",
	}
	var ro atomic.Bool
	svc, err := tubewatch.New(tubewatch.Options{Path: filepath.Join(t.TempDir(), "tubewatch.db"), ThumbDir: filepath.Join(t.TempDir(), "thumbs"), Fetcher: fetcher,
		Policy: func() tubewatch.Policy { return tubewatch.Policy{Enabled: true, ReadOnly: ro.Load()} }})
	if err != nil {
		t.Fatal(err)
	}
	defer svc.Close()
	s.TubeWatch = svc
	do := func(method, path, token, origin, ctype, body string) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(method, "/api/desktop/tubewatch/"+path, strings.NewReader(body))
		if token == "session" {
			r.AddCookie(&http.Cookie{Name: sessionCookieName, Value: createSessionValue(s.Cfg.Auth.SessionSecret, time.Now().Add(time.Hour))})
		} else if token != "" {
			r.Header.Set("Authorization", "Bearer "+token)
		}
		if origin != "" {
			r.Header.Set("Origin", origin)
		}
		if ctype != "" {
			r.Header.Set("Content-Type", ctype)
		}
		w := httptest.NewRecorder()
		s.handleTubeWatch(w, r)
		return w
	}
	expect := func(w *httptest.ResponseRecorder, status int, code string) {
		t.Helper()
		var body struct {
			Error struct{ Code string } `json:"error"`
		}
		_ = json.Unmarshal(w.Body.Bytes(), &body)
		if w.Code != status || (code != "" && body.Error.Code != code) {
			t.Fatalf("got %d %s, want %d %s", w.Code, w.Body.String(), status, code)
		}
	}
	expect(do("GET", "state", "", "", "", ""), 401, "")
	if w := do("GET", "state", readToken, "", "", ""); w.Code != 200 || w.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("state: %d %q", w.Code, w.Header().Get("Cache-Control"))
	}
	expect(do("POST", "check-now", readToken, "", "", ""), 403, "")
	expect(do("POST", "check-now", "session", "http://foreign.example", "", ""), 403, "forbidden")
	expect(do("POST", "check-now", "session", "http://example.com", "", ""), 200, "")
	if w := do("POST", "channels/resolve", writeToken, "", "", `{"input":"@handler"}`); w.Code != 200 || !strings.Contains(w.Body.String(), `"has_avatar":true`) {
		t.Fatalf("resolve: %d %s", w.Code, w.Body.String())
	}
	expect(do("POST", "channels/resolve", writeToken, "", "", `{"input":"not a channel"}`), 400, "invalid_input")
	expect(do("POST", "channels/resolve", writeToken, "", "", `{"input":"`+strings.Repeat("x", 70<<10)+`"}`), 413, "too_large")
	expect(do("POST", "channels", writeToken, "", "", `{"input":"@handler","mode":"notify"}`), 201, "")
	expect(do("POST", "channels", writeToken, "", "", `{"input":"@handler"}`), 409, "duplicate")
	if w := do("PATCH", "channels/"+id, writeToken, "", "", `{"paused":true}`); w.Code != 200 || !strings.Contains(w.Body.String(), `"paused":true`) {
		t.Fatalf("patch: %d %s", w.Code, w.Body.String())
	}
	expect(do("PATCH", "channels/"+other, writeToken, "", "", `{"paused":true}`), 404, "not_found")
	csv := "Channel Id,Channel Url,Channel Title\n" + other + ",http://www.youtube.com/channel/" + other + ",Other\n"
	if w := do("POST", "channels/import", writeToken, "", "text/csv", csv); w.Code != 200 || !strings.Contains(w.Body.String(), `"added":1`) {
		t.Fatalf("import: %d %s", w.Code, w.Body.String())
	}
	if _, err := svc.Store().InsertVideo(context.Background(), tubewatch.Video{ID: "vid00000001", ChannelID: id, Title: "One", PublishedAt: time.Now(), DetectedAt: time.Now()}); err != nil {
		t.Fatal(err)
	}
	if w := do("GET", "videos?filter=all&limit=10", readToken, "", "", ""); w.Code != 200 || !strings.Contains(w.Body.String(), "vid00000001") {
		t.Fatalf("videos: %d %s", w.Code, w.Body.String())
	}
	expect(do("POST", "videos/vid00000001/seen", writeToken, "", "", ""), 204, "")
	if w := do("POST", "videos/seen-all", writeToken, "", "", `{"channel_id":""}`); w.Code != 200 || !strings.Contains(w.Body.String(), `"count"`) {
		t.Fatalf("seen-all: %d", w.Code)
	}
	if w := do("POST", "videos/vid00000001/summarize", writeToken, "", "", ""); w.Code != 202 || !strings.Contains(w.Body.String(), `"state":"queued"`) {
		t.Fatalf("summarize: %d %s", w.Code, w.Body.String())
	}
	expect(do("POST", "videos/vid99999999/summarize", writeToken, "", "", ""), 404, "not_listed")
	expect(do("GET", "settings", readToken, "", "", ""), 200, "")
	if w := do("PUT", "settings", writeToken, "", "", `{"poll_minutes":5}`); w.Code != 200 || !strings.Contains(w.Body.String(), `"poll_minutes":10`) {
		t.Fatalf("settings: %d %s", w.Code, w.Body.String())
	}
	if w := do("GET", "thumb/vid00000001", readToken, "", "", ""); w.Code != 200 || w.Header().Get("Content-Type") != "image/jpeg" || w.Header().Get("Cache-Control") != "private, max-age=86400" {
		t.Fatalf("thumb: %d %v", w.Code, w.Header())
	}
	expect(do("GET", "thumb/bad", readToken, "", "", ""), 400, "invalid_input")
	expect(do("DELETE", "channels/"+other, writeToken, "", "", ""), 204, "")
	ro.Store(true)
	expect(do("POST", "check-now", writeToken, "", "", ""), 403, "read_only")
	ro.Store(false)
	s.CfgMu.Lock()
	s.Cfg.VirtualDesktop.ReadOnly = true
	s.CfgMu.Unlock()
	expect(do("POST", "check-now", writeToken, "", "", ""), 403, "")
}

func TestTubeWatchErrorMapping(t *testing.T) {
	for _, c := range []struct {
		err    error
		status int
		code   string
	}{
		{tubewatch.ErrInvalidInput, 400, "invalid_input"}, {tubewatch.ErrNotFound, 404, "not_found"}, {tubewatch.ErrDuplicate, 409, "duplicate"},
		{tubewatch.ErrResolveFailed, 422, "resolve_failed"}, {tubewatch.ErrConsentRequired, 422, "consent_required"}, {tubewatch.ErrReadOnly, 403, "read_only"},
		{tubewatch.ErrDisabled, 403, "disabled"}, {tubewatch.ErrRateLimited, 429, "rate_limited"}, {tubewatch.ErrTooLarge, 413, "too_large"},
		{tubewatch.ErrNotListed, 404, "not_listed"}, {tubewatch.ErrNoTranscript, 503, "unavailable"}, {errors.New("boom"), 500, "internal"},
	} {
		w := httptest.NewRecorder()
		(&Server{}).tubeWatchError(w, fmt.Errorf("wrapped: %w", c.err))
		if w.Code != c.status || !strings.Contains(w.Body.String(), `"code":"`+c.code+`"`) {
			t.Fatalf("%v -> %d %s", c.err, w.Code, w.Body.String())
		}
	}
}
