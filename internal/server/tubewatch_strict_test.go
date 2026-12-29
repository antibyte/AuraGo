package server

import (
	"bytes"
	"context"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/tubewatch"
)

func TestTubeWatchStrictDecodeRejectsUnknownAndTrailing(t *testing.T) {
	s, _, writeToken := testDesktopPermissionServer(t)
	s.Cfg.VirtualDesktop.Enabled = true
	svc, err := tubewatch.New(tubewatch.Options{Path: filepath.Join(t.TempDir(), "tubewatch.db"), ThumbDir: filepath.Join(t.TempDir(), "thumbs"), Fetcher: tubeWatchTestFetcher{},
		Policy: func() tubewatch.Policy { return tubewatch.Policy{Enabled: true} }})
	if err != nil {
		t.Fatal(err)
	}
	defer svc.Close()
	s.TubeWatch = svc
	id := "UC" + strings.Repeat("s", 22)
	now := time.Now()
	if err := svc.Store().InsertChannel(context.Background(), tubewatch.Channel{ID: id, Title: "S", Mode: tubewatch.ModeList, Status: tubewatch.ChannelOK, NextPollAt: now, CreatedAt: now}, ""); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.Store().InsertVideo(context.Background(), tubewatch.Video{ID: "vid00000002", ChannelID: id, Title: "V", PublishedAt: now, DetectedAt: now}); err != nil {
		t.Fatal(err)
	}
	do := func(method, path, body string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, "/api/desktop/tubewatch/"+path, strings.NewReader(body))
		r.Header.Set("Authorization", "Bearer "+writeToken)
		w := httptest.NewRecorder()
		s.handleTubeWatch(w, r)
		return w
	}
	for _, c := range []struct{ method, path, body string }{
		{"POST", "videos/seen-all", `{"channel":"` + id + `"}`},
		{"POST", "videos/seen-all", `{"channel_id":""} {"channel_id":""}`},
		{"PUT", "settings", `{"poll_minutes":15,"bogus_key":1}`},
	} {
		if w := do(c.method, c.path, c.body); w.Code != http.StatusBadRequest || !strings.Contains(w.Body.String(), `"invalid_input"`) {
			t.Fatalf("%s %s %s -> %d %s", c.method, c.path, c.body, w.Code, w.Body.String())
		}
	}
	if n, err := svc.Store().Counts(context.Background()); err != nil || n.New != 1 {
		t.Fatalf("counts after rejected requests = %+v, %v", n, err)
	}
}

func TestTubeWatchSettingsPutRejectsEmptyBody(t *testing.T) {
	s, _, writeToken := testDesktopPermissionServer(t)
	s.Cfg.VirtualDesktop.Enabled = true
	svc, err := tubewatch.New(tubewatch.Options{Path: filepath.Join(t.TempDir(), "tubewatch.db"), ThumbDir: filepath.Join(t.TempDir(), "thumbs"), Fetcher: tubeWatchTestFetcher{},
		Policy: func() tubewatch.Policy { return tubewatch.Policy{Enabled: true} }})
	if err != nil {
		t.Fatal(err)
	}
	defer svc.Close()
	s.TubeWatch = svc
	do := func(method, body string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, "/api/desktop/tubewatch/settings", strings.NewReader(body))
		r.Header.Set("Authorization", "Bearer "+writeToken)
		w := httptest.NewRecorder()
		s.handleTubeWatch(w, r)
		return w
	}
	if w := do("PUT", `{"poll_minutes":15}`); w.Code != http.StatusOK {
		t.Fatalf("seed settings -> %d %s", w.Code, w.Body.String())
	}
	// An empty body and every top-level value that is not an object must be refused: `null` decodes
	// without an error and would reset every setting to its zero value.
	for _, body := range []string{"", "null", " null ", "[]", "123", `"x"`} {
		if w := do("PUT", body); w.Code != http.StatusBadRequest || !strings.Contains(w.Body.String(), `"invalid_input"`) {
			t.Fatalf("PUT %q -> %d %s; want 400 invalid_input", body, w.Code, w.Body.String())
		}
	}
	st, err := svc.Settings(context.Background())
	if err != nil || st.PollMinutes != 15 {
		t.Fatalf("settings after rejected PUTs = %+v, %v; want poll_minutes 15", st, err)
	}
}

func TestTubeWatchErrorLoggingServerSideOnly(t *testing.T) {
	var buf bytes.Buffer
	s := &Server{Logger: slog.New(slog.NewTextHandler(&buf, nil))}
	for _, e := range []error{tubewatch.ErrInvalidInput, tubewatch.ErrNotFound, tubewatch.ErrDuplicate} {
		s.tubeWatchError(httptest.NewRecorder(), e)
	}
	if buf.Len() != 0 {
		t.Fatalf("client errors were logged: %s", buf.String())
	}
	w := httptest.NewRecorder()
	s.tubeWatchError(w, errWrap("fetch detail xyz", tubewatch.ErrResolveFailed))
	if !strings.Contains(buf.String(), "fetch detail xyz") || !strings.Contains(buf.String(), "WARN") {
		t.Fatalf("resolve failure not logged: %q", buf.String())
	}
	if strings.Contains(w.Body.String(), "xyz") {
		t.Fatalf("response leaks detail: %s", w.Body.String())
	}
}

type wrapErr struct {
	msg string
	err error
}

func (e wrapErr) Error() string           { return e.msg + ": " + e.err.Error() }
func (e wrapErr) Unwrap() error           { return e.err }
func errWrap(msg string, err error) error { return wrapErr{msg, err} }

func TestTubeWatchInitNilLogger(t *testing.T) {
	s := &Server{Cfg: &config.Config{}}
	s.Cfg.VirtualDesktop.Enabled = true
	s.initTubeWatch(context.Background())
	if s.TubeWatch != nil {
		s.closeTubeWatch()
	}
}
