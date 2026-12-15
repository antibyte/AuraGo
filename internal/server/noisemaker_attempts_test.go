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
			done, _, code := attempts.begin(id)
			if done != nil {
				admitted.Add(1)
				done(noisemakerAttempt{timedOut: true})
			} else if code != "noisemaker_duplicate" && code != "acestep_timeout" {
				t.Errorf("unexpected rejection %q", code)
			}
		})
	}
	group.Wait()
	if admitted.Load() != 1 {
		t.Fatalf("admitted %d requests for one click", admitted.Load())
	}
	done, _, code := attempts.begin(strings.ToUpper(id))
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
		done, _, code := attempts.begin(fmt.Sprintf("%032x", i))
		if code != "" || done == nil {
			t.Fatalf("request %d failed with %q", i, code)
		}
	}
	next := strings.Repeat("f", 32)
	if done, _, code := attempts.begin(next); done != nil || code != "noisemaker_capacity" {
		t.Fatal("full guard evicted an in-flight request")
	}
	attempts.seen[[16]byte{}] = noisemakerAttempt{expires: time.Now().Add(-time.Minute)}
	if done, _, code := attempts.begin(next); done == nil || code != "" {
		t.Fatal("expired entry still occupied capacity")
	}
}

func TestNoisemakerGenerateReplaysCompletedSong(t *testing.T) {
	cfg := noisemakerLocalConfig(t)
	cfg.MusicGeneration.Local.Model = config.LocalMusicFlash
	s := noisemakerSetupRegistry(t, cfg)
	const filename = "flash.mp3"
	id := noisemakerRegisterTrack(t, s, cfg, filename)
	const body = `{"prompt":"piano","style":"jazz","instrumental":true,"duration_seconds":30,"cover":true}`
	calls := 0
	h := noisemakerGenerateHandler(s, func(context.Context, *config.Config, tools.MusicGenParams) tools.MusicGenResult {
		calls++
		return tools.MusicGenResult{Status: "ok", Title: "Rain Anthem", Filename: filename, WebPath: "/files/audio/" + filename, MediaID: id}
	})
	post := func(session, request string, status int) map[string]any {
		t.Helper()
		r := httptest.NewRequest(http.MethodPost, "/api/desktop/noisemaker/generate", strings.NewReader(request))
		r.Header.Set("X-AuraGo-Generation-ID", strings.Repeat("c", 32))
		r.AddCookie(&http.Cookie{Name: sessionCookieName, Value: session})
		rec := httptest.NewRecorder()
		h(rec, r)
		var data map[string]any
		if err := json.Unmarshal(rec.Body.Bytes(), &data); err != nil || rec.Code != status || calls != 1 {
			t.Fatalf("got %d, want %d, %d model calls, response %s", rec.Code, status, calls, rec.Body.String())
		}
		if status == http.StatusConflict && (data["code"] != "noisemaker_duplicate" || data["track"] != nil || data["web_path"] != nil) {
			t.Fatalf("unexpected duplicate response: %v", data)
		}
		return data
	}
	post("owner", body, http.StatusOK)
	post("other", body, http.StatusConflict)
	post("owner", strings.Replace(body, "30", "60", 1), http.StatusConflict)
	// A replay must only read the library, never reapply the original metadata.
	if err := tools.UpdateMediaText(s.MediaRegistryDB, id, "edited", ""); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		data := post("owner", body, http.StatusOK)
		track, _ := data["track"].(map[string]any)
		if data["status"] != "ok" || data["media_id"] != float64(id) || data["web_path"] != "/files/audio/"+filename ||
			data["title"] != "Rain Anthem" || data["cover_url"] != "/files/generated_images/cover.png" ||
			track["id"] != float64(id) || track["style"] != "edited" {
			t.Fatalf("lost completed track: %v", data)
		}
	}
	if err := tools.DeleteMedia(s.MediaRegistryDB, id); err != nil {
		t.Fatal(err)
	}
	post("owner", body, http.StatusConflict)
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
