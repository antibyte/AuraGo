package server

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/tools"
)

func TestNoisemakerAttemptReplay(t *testing.T) {
	var attempts noisemakerAttempts
	const id = "0123456789abcdef0123456789abcdef"
	var admitted atomic.Int32
	var group sync.WaitGroup
	for range 16 {
		group.Go(func() {
			done, code := attempts.begin(id)
			if done != nil {
				admitted.Add(1)
				done(true)
			} else if code != "noisemaker_duplicate" && code != "acestep_timeout" {
				t.Errorf("unexpected rejection %q", code)
			}
		})
	}
	group.Wait()
	if admitted.Load() != 1 {
		t.Fatalf("admitted %d requests for one click", admitted.Load())
	}
	done, code := attempts.begin(strings.ToUpper(id))
	if done != nil || code != "acestep_timeout" {
		t.Fatalf("lost previous timeout on retry: %q", code)
	}
	rec := httptest.NewRecorder()
	writeNoisemakerAttemptError(rec, code)
	if rec.Code != http.StatusUnprocessableEntity || !strings.Contains(rec.Body.String(), "acestep_timeout") {
		t.Fatalf("timeout reported as a retryable gateway failure: %d %s", rec.Code, rec.Body.String())
	}
}

func TestNoisemakerAttemptRetention(t *testing.T) {
	var attempts noisemakerAttempts
	for i := range noisemakerAttemptLimit {
		done, code := attempts.begin(fmt.Sprintf("%032x", i))
		if code != "" || done == nil {
			t.Fatalf("request %d failed with %q", i, code)
		}
	}
	next := strings.Repeat("f", 32)
	if done, code := attempts.begin(next); done != nil || code != "noisemaker_capacity" {
		t.Fatal("full guard evicted an in-flight request")
	}
	attempts.seen[[16]byte{}] = noisemakerAttempt{expires: time.Now().Add(-time.Minute)}
	if done, code := attempts.begin(next); done == nil || code != "" {
		t.Fatal("expired entry still occupied capacity")
	}
}

func TestNoisemakerGenerateRejectsReplayedPost(t *testing.T) {
	s := &Server{Cfg: noisemakerLocalConfig(t), Logger: slog.Default()}
	s.Cfg.MusicGeneration.Local.Model = config.LocalMusicFlash
	calls := 0
	h := noisemakerGenerateHandler(s, func(ctx context.Context, cfg *config.Config, p tools.MusicGenParams) tools.MusicGenResult {
		calls++
		if p.DurationSeconds != 120 || !cfg.UsesLocalMusic() {
			t.Fatal("wrong generation requested")
		}
		return tools.MusicGenResult{Status: "error", Error: context.DeadlineExceeded.Error()}
	})
	post := func(id string) string {
		t.Helper()
		r := httptest.NewRequest(http.MethodPost, "/api/desktop/noisemaker/generate", strings.NewReader(`{"prompt":"piano","instrumental":true,"duration_seconds":120}`))
		r.Header.Set("X-AuraGo-Generation-ID", id)
		rec := httptest.NewRecorder()
		h(rec, r)
		var body struct{ Code string }
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil || body.Code == "" {
			t.Fatalf("invalid response: %d %s", rec.Code, rec.Body.String())
		}
		if body.Code == "acestep_timeout" && rec.Code != http.StatusUnprocessableEntity {
			t.Fatalf("unexpected timeout status %d", rec.Code)
		}
		return body.Code
	}
	if post("bad-id") != "invalid_request_id" || calls != 0 {
		t.Fatal("accepted malformed request ID")
	}
	id := strings.Repeat("a", 32)
	for range 3 {
		if code := post(id); code != "acestep_timeout" || calls != 1 {
			t.Fatalf("timeout replay: code %q, %d model calls", code, calls)
		}
	}
	if post(strings.Repeat("b", 32)) != "acestep_timeout" || post("") != "acestep_timeout" || post("") != "acestep_timeout" || calls != 4 {
		t.Fatal("a fresh click or a legacy client was incorrectly blocked")
	}
}
