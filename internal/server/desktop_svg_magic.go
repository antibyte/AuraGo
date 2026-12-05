package server

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"strings"
	"time"

	"aurago/internal/svggen"
)

const svgMagicRoute = "/api/desktop/svg-magic/"

func (s *Server) svgMagicEnabled() bool {
	cfg := s.ConfigSnapshot()
	return cfg != nil && cfg.SVGGenerator.Enabled && cfg.VirtualDesktop.Enabled
}

func (s *Server) registerSVGMagic(mux *http.ServeMux) {
	mux.HandleFunc("GET "+svgMagicRoute+"status", s.handleSVGMagicStatus)
	mux.HandleFunc("POST "+svgMagicRoute+"convert", s.handleSVGMagicConvert)
}

func svgMagicJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func (s *Server) handleSVGMagicStatus(w http.ResponseWriter, r *http.Request) {
	if !requireDesktopOperation(s, w, r, desktopScopeRead, desktopRead) {
		return
	}
	cfg := s.ConfigSnapshot()
	if cfg == nil {
		svgMagicJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "desktop_disabled"})
		return
	}
	svgMagicJSON(w, http.StatusOK, struct {
		svggen.Status
		Enabled        bool `json:"enabled"`
		DesktopEnabled bool `json:"desktop_enabled"`
		ReadOnly       bool `json:"readonly"`
	}{
		Status:  s.svgGenerator.Status(cfg.Directories.DataDir),
		Enabled: cfg.SVGGenerator.Enabled, DesktopEnabled: cfg.VirtualDesktop.Enabled,
		ReadOnly: cfg.VirtualDesktop.ReadOnly,
	})
}

func (s *Server) svgMagicWriteAccess(w http.ResponseWriter, r *http.Request) (string, bool) {
	if !requireDesktopOperation(s, w, r, desktopScopeWrite, desktopWrite) {
		return "", false
	}
	if _, bearer := bearerCredential(r.Header.Get("Authorization")); !bearer && !checkCSRFOriginWithPolicy(r, true) {
		svgMagicJSON(w, http.StatusForbidden, map[string]string{"error": "csrf_check_failed"})
		return "", false
	}
	cfg := s.ConfigSnapshot()
	if cfg == nil || !cfg.VirtualDesktop.Enabled {
		svgMagicJSON(w, http.StatusForbidden, map[string]string{"error": "desktop_disabled"})
		return "", false
	}
	if !cfg.SVGGenerator.Enabled || strings.TrimSpace(cfg.Directories.DataDir) == "" {
		svgMagicJSON(w, http.StatusForbidden, map[string]string{"error": "disabled"})
		return "", false
	}
	return cfg.Directories.DataDir, true
}

func (s *Server) svgMagicAllowed(dataDir string) bool {
	cfg := s.ConfigSnapshot()
	return cfg != nil && cfg.SVGGenerator.Enabled && cfg.VirtualDesktop.Enabled &&
		!cfg.VirtualDesktop.ReadOnly && cfg.Directories.DataDir == dataDir
}

// watchSVGMagic cancels setup or conversion when its current configuration
// no longer permits work for the same data directory.
func (s *Server) watchSVGMagic(ctx context.Context, dataDir string, cancel context.CancelFunc) {
	tick := time.NewTicker(500 * time.Millisecond)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
			if !s.svgMagicAllowed(dataDir) {
				cancel()
				return
			}
		}
	}
}

// runSVGMagicSetup follows the published config, including settings
// saved after startup. Setup belongs to AuraGo, independent of browser sessions.
func (s *Server) runSVGMagicSetup(ctx context.Context, prepare func(context.Context, string) error) {
	tick := time.NewTicker(time.Second)
	defer tick.Stop()
	var observedDir string
	var retryAt time.Time
	var waitingForBuild bool
	for ctx.Err() == nil {
		dir := ""
		if cfg := s.ConfigSnapshot(); cfg != nil && s.svgMagicAllowed(cfg.Directories.DataDir) {
			dir = cfg.Directories.DataDir
		}
		if dir != observedDir {
			observedDir, retryAt = dir, time.Time{}
			waitingForBuild = false
		}
		if dir != "" && !waitingForBuild && !time.Now().Before(retryAt) && s.svgGenerator.NeedsSetup(dir) {
			setupCtx, cancel := context.WithTimeout(ctx, time.Hour)
			go s.watchSVGMagic(setupCtx, dir, cancel)
			err := prepare(setupCtx, dir)
			cancel()
			if err != nil && !errors.Is(err, context.Canceled) {
				if waitingForBuild = !svggen.SetupRetryable(err); !waitingForBuild {
					retryAt = time.Now().Add(30 * time.Second)
					s.svgGenerator.SetSetupRetry(dir, retryAt)
				}
			}
		}
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
		}
	}
}

func (s *Server) svgMagicReadImage(w http.ResponseWriter, r *http.Request) ([]byte, error) {
	content, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
	var file io.Reader
	switch content {
	case "image/png", "image/jpeg":
		r.Body = http.MaxBytesReader(w, r.Body, svggen.MaxInputBytes)
		file = r.Body
	case "application/json":
		var input struct {
			Path string `json:"path"`
		}
		if err := decodeDesktopJSON(w, r, &input, desktopSmallJSONBodyLimit); err != nil || strings.TrimSpace(input.Path) == "" {
			return nil, svggen.ErrImage
		}
		svc, _, err := s.getDesktopService(r.Context())
		if err != nil {
			return nil, svggen.ErrImage
		}
		f, entry, _, err := svc.OpenPreviewFile(r.Context(), input.Path)
		if err != nil {
			return nil, svggen.ErrImage
		}
		defer f.Close()
		if entry.Size <= 0 || entry.Size > svggen.MaxInputBytes {
			return nil, svggen.ErrImage
		}
		file = f
	default:
		return nil, svggen.ErrImage
	}
	data, err := io.ReadAll(io.LimitReader(file, svggen.MaxInputBytes+1))
	if err != nil || len(data) == 0 || len(data) > svggen.MaxInputBytes {
		return nil, svggen.ErrImage
	}
	return data, nil
}

func (s *Server) handleSVGMagicConvert(w http.ResponseWriter, r *http.Request) {
	dir, ok := s.svgMagicWriteAccess(w, r)
	if !ok {
		return
	}
	status := s.svgGenerator.Status(dir)
	if status.State != "ready" {
		code := status.State
		if status.Setup.Error != "" {
			code = status.Setup.Error
		}
		svgMagicJSON(w, http.StatusConflict, map[string]string{"error": code})
		return
	}
	data, err := s.svgMagicReadImage(w, r)
	if err != nil {
		svgMagicJSON(w, http.StatusBadRequest, map[string]string{"error": svggen.Code(err)})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Minute)
	defer cancel()
	if s.integrationCtx != nil {
		stop := context.AfterFunc(s.integrationCtx, cancel)
		defer stop()
	}
	if !s.svgMagicAllowed(dir) {
		svgMagicJSON(w, http.StatusForbidden, map[string]string{"error": "disabled"})
		return
	}
	go s.watchSVGMagic(ctx, dir, cancel)
	s.streamSVGMagic(ctx, w, dir, data)
}

func (s *Server) streamSVGMagic(ctx context.Context, w http.ResponseWriter, dataDir string, data []byte) {
	rc := http.NewResponseController(w)
	header := w.Header()
	header.Set("Content-Type", "text/event-stream; charset=utf-8")
	header.Set("Cache-Control", "no-store")
	header.Set("X-Accel-Buffering", "no")
	flush := func(payload string) bool {
		_ = rc.SetWriteDeadline(time.Now().Add(15 * time.Second))
		_, err := io.WriteString(w, payload)
		return err == nil && rc.Flush() == nil
	}
	if !flush(": svg-magic\n\n") {
		return
	}
	type result struct {
		svg string
		err error
	}
	out := make(chan result, 1)
	progress := make(chan string, 4)
	go func() {
		svg, err := s.svgGenerator.Convert(ctx, dataDir, data, func(state string) {
			select {
			case progress <- state:
			case <-ctx.Done():
			}
		})
		out <- result{svg, err}
	}()
	send := func(event, key, value string) bool {
		raw, _ := json.Marshal(map[string]string{key: value})
		return flush(fmt.Sprintf("event: %s\ndata: %s\n\n", event, raw))
	}
	heartbeat := time.NewTicker(10 * time.Second)
	defer heartbeat.Stop()
	for {
		select {
		case <-ctx.Done():
			if errors.Is(ctx.Err(), context.DeadlineExceeded) {
				send("failed", "error", "timed_out")
			}
			return
		case state := <-progress:
			if !send("phase", "state", state) {
				return
			}
		case <-heartbeat.C:
			if !flush(": ping\n\n") {
				return
			}
		case res := <-out:
			if ctx.Err() == nil && s.svgMagicAllowed(dataDir) {
				if res.err != nil {
					send("failed", "error", svggen.Code(res.err))
				} else {
					send("result", "svg", res.svg)
				}
			}
			return
		}
	}
}
