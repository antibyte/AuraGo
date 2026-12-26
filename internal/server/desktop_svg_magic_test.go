package server

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"aurago/internal/config"
	"aurago/internal/svggen"
)

func TestSVGMagicPreviewStream(t *testing.T) {
	cfg := &config.Config{}
	cfg.VirtualDesktop.Enabled = true
	cfg.SVGGenerator.Enabled = true
	cfg.Directories.DataDir = t.TempDir()
	s := &Server{Cfg: cfg}
	for _, tt := range []struct {
		name string
		err  error
		last string
	}{
		{"complete", nil, "event: result\ndata: {\"svg\":\"final\"}"},
		{"limited", svggen.ErrOutputLimit, "event: failed\ndata: {\"error\":\"output_limit\"}"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			w := httptest.NewRecorder()
			s.streamSVGMagic(t.Context(), w, cfg.Directories.DataDir, func(_ context.Context, phase, preview func(string)) (string, error) {
				phase("generating")
				preview("first")
				preview("second")
				return "final", tt.err
			})
			want := ": svg-magic\n\nevent: phase\ndata: {\"state\":\"generating\"}\n\n" +
				"event: preview\ndata: {\"svg\":\"first\"}\n\nevent: preview\ndata: {\"svg\":\"second\"}\n\n" + tt.last + "\n\n"
			if !w.Flushed || w.Body.String() != want || w.Header().Get("Cache-Control") != "no-store" {
				t.Fatalf("unexpected stream: %q", w.Body.String())
			}
		})
	}
	t.Run("access revoked", func(t *testing.T) {
		w := httptest.NewRecorder()
		s.streamSVGMagic(t.Context(), w, cfg.Directories.DataDir, func(_ context.Context, phase, preview func(string)) (string, error) {
			readonly := *cfg
			readonly.VirtualDesktop.ReadOnly = true
			s.cfgSnapshot.Store(&readonly)
			preview("private")
			return "private", nil
		})
		if strings.Contains(w.Body.String(), "private") {
			t.Fatal("sent image data after write access was revoked")
		}
	})
}

func TestSVGMagicConversionDeadline(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		cfg := &config.Config{}
		cfg.VirtualDesktop.Enabled = true
		cfg.SVGGenerator.Enabled = true
		cfg.Directories.DataDir = t.TempDir()
		s := &Server{Cfg: cfg}
		run := func(ctx context.Context, duration time.Duration) string {
			w := httptest.NewRecorder()
			s.streamSVGMagic(ctx, w, cfg.Directories.DataDir, func(ctx context.Context, _, preview func(string)) (string, error) {
				select {
				case <-time.After(duration):
					preview("late")
					return "final", nil
				case <-ctx.Done():
					return "", ctx.Err()
				}
			})
			return w.Body.String()
		}

		body := run(t.Context(), 45*time.Minute)
		if !strings.Contains(body, "event: preview") || !strings.Contains(body, "event: result\ndata: {\"svg\":\"final\"}\n\n") {
			t.Fatal("slow conversion lost its preview or result")
		}
		start := time.Now()
		body = run(t.Context(), 61*time.Minute)
		if elapsed := time.Since(start); elapsed != time.Hour || !strings.HasSuffix(body, "event: failed\ndata: {\"error\":\"timed_out\"}\n\n") {
			t.Fatalf("expected a timeout after one hour, stream ended after %v", elapsed)
		}
		ctx, cancel := context.WithCancel(t.Context())
		defer cancel()
		start = time.Now()
		time.AfterFunc(time.Second, cancel)
		body = run(ctx, 45*time.Minute)
		if elapsed := time.Since(start); elapsed != time.Second || strings.Contains(body, "event:") {
			t.Fatalf("request cancellation should end the stream silently after one second, got %v", elapsed)
		}
	})
}

func TestSVGMagicStatusAndAccess(t *testing.T) {
	cfg := &config.Config{}
	cfg.Directories.DataDir = t.TempDir()
	cfg.VirtualDesktop.Enabled = true
	s := &Server{Cfg: cfg}
	capabilities := desktopCapabilities{s: s}
	if capabilities.HasCapability("svg_generator") {
		t.Fatal("disabled SVG Generator exposed SVG Magic")
	}
	mux := http.NewServeMux()
	s.registerSVGMagic(mux)
	request := func(method, path string, origin bool) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, "https://aura.example/api/desktop/svg-magic/"+path, nil)
		if origin {
			r.Header.Set("Origin", "https://aura.example")
		}
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		return w
	}
	response := request(http.MethodGet, "status", false)
	var status struct {
		Enabled bool
		State   string
	}
	if response.Code != http.StatusOK || json.Unmarshal(response.Body.Bytes(), &status) != nil ||
		status.Enabled || status.State != "runtime_missing" {
		t.Fatalf("status: %d %s", response.Code, response.Body.String())
	}
	if response = request(http.MethodPost, "convert", true); response.Code != http.StatusForbidden {
		t.Fatalf("disabled: %d %s", response.Code, response.Body.String())
	}
	cfg.SVGGenerator.Enabled = true
	if !capabilities.HasCapability("svg_generator") {
		t.Fatal("enabled SVG Generator did not expose SVG Magic")
	}
	if response = request(http.MethodPost, "convert", false); response.Code != http.StatusForbidden {
		t.Fatalf("cross-origin: %d %s", response.Code, response.Body.String())
	}
	if response = request(http.MethodPost, "runtime/install", true); response.Code != http.StatusNotFound {
		t.Fatalf("manual installation endpoint: %d %s", response.Code, response.Body.String())
	}
	cfg.VirtualDesktop.ReadOnly = true
	if response = request(http.MethodPost, "convert", true); response.Code != http.StatusForbidden {
		t.Fatalf("readonly: %d %s", response.Code, response.Body.String())
	}
}

func TestSVGMagicSetupFollowsPublishedConfig(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		ctx, cancel := context.WithCancel(t.Context())
		defer cancel()
		base := &config.Config{}
		base.Directories.DataDir = t.TempDir()
		base.VirtualDesktop.Enabled = true
		s := &Server{}
		s.cfgSnapshot.Store(base)
		type attempt struct {
			ctx context.Context
			dir string
		}
		attempts := make(chan attempt, 4)
		result := make(chan error, 4)
		go s.runSVGMagicSetup(ctx, func(ctx context.Context, dir string) error {
			attempts <- attempt{ctx, dir}
			select {
			case err := <-result:
				return err
			case <-ctx.Done():
				return ctx.Err()
			}
		})
		time.Sleep(2 * time.Second)
		if len(attempts) != 0 {
			t.Fatal("setup ran while disabled")
		}
		enabled := *base
		enabled.SVGGenerator.Enabled = true
		s.cfgSnapshot.Store(&enabled)
		first := <-attempts
		if first.dir != enabled.Directories.DataDir {
			t.Fatalf("setup directory %q", first.dir)
		}
		result <- errors.New("temporary download failure")
		synctest.Wait()
		time.Sleep(15 * time.Second)
		if len(attempts) != 0 {
			t.Fatal("setup retried before the delay")
		}
		second := <-attempts
		readonly := enabled
		readonly.VirtualDesktop.ReadOnly = true
		s.cfgSnapshot.Store(&readonly)
		<-second.ctx.Done()
		time.Sleep(2 * time.Second)
		if len(attempts) != 0 {
			t.Fatal("setup restarted on a read-only desktop")
		}
	})
}
