package server

import (
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"aurago/internal/gamemaker"
)

func handleGameMakerEvents(w http.ResponseWriter, r *http.Request, s *Server, projectID string) {
	serveGameMakerEvents(w, r, s, projectID, 15*time.Second)
}

// Revalidate without sending a second HTTP status into an established stream.
func gameMakerStreamAllowed(s *Server, r *http.Request) bool {
	s.CfgMu.RLock()
	if s.Cfg == nil || !s.Cfg.VirtualDesktop.Enabled || !s.Cfg.GameMaker.Enabled {
		s.CfgMu.RUnlock()
		return false
	}
	auth, secret := s.Cfg.Auth.Enabled, s.Cfg.Auth.SessionSecret
	s.CfgMu.RUnlock()
	if token, bearer := bearerCredential(r.Header.Get("Authorization")); bearer {
		return token != "" && desktopTokenHasScope(s, token, desktopScopeRead)
	}
	return !auth || IsAuthenticated(r, secret)
}

func serveGameMakerEvents(w http.ResponseWriter, r *http.Request, s *Server, projectID string, interval time.Duration) {
	if !requireDesktopPermission(s, w, r, desktopScopeRead) {
		return
	}
	if r.Method != http.MethodGet {
		gameMakerError(w, 405, "method", "Method not allowed")
		return
	}
	if !gameMakerStreamAllowed(s, r) {
		handleGameMakerError(w, gamemaker.ErrDisabled)
		return
	}
	if _, ok := w.(http.Flusher); !ok {
		gameMakerError(w, 500, "internal", "Streaming unavailable")
		return
	}
	afterID := int64(0)
	if raw := firstNonEmptyGameMakerString(r.Header.Get("Last-Event-ID"), r.URL.Query().Get("after")); raw != "" {
		n, err := strconv.ParseInt(raw, 10, 64)
		if err != nil || n < 0 {
			handleGameMakerError(w, gamemaker.ErrInvalidRequest)
			return
		}
		afterID = n
	}
	if _, err := s.GameMaker.GetProject(r.Context(), projectID); err != nil {
		handleGameMakerError(w, err)
		return
	}
	events, unsubscribe, err := s.GameMaker.Subscribe(projectID)
	if err != nil {
		handleGameMakerError(w, err)
		return
	}
	defer unsubscribe()
	w.Header().Set("Content-Type", "text/event-stream; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache, no-store")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")
	controller := http.NewResponseController(w)
	defer controller.SetWriteDeadline(time.Time{})
	writePending := func() bool {
		for {
			if r.Context().Err() != nil || !gameMakerStreamAllowed(s, r) {
				return false
			}
			replay, err := s.GameMaker.EventsAfter(r.Context(), projectID, afterID, 500)
			_ = controller.SetWriteDeadline(time.Now().Add(20 * time.Second))
			if err != nil {
				if r.Context().Err() == nil {
					slog.Warn("Game Maker event replay failed", "error", err)
					fmt.Fprint(w, "event: stream_error\ndata: {\"code\":\"internal\"}\n\n")
					_ = controller.Flush()
				}
				return false
			}
			for _, event := range replay {
				data, err := json.Marshal(event)
				if err != nil {
					return false
				}
				if _, err = fmt.Fprintf(w, "id: %d\nevent: %s\ndata: %s\n\n", event.ID, event.Type, data); err != nil {
					return false
				}
				afterID = event.ID
			}
			if len(replay) > 0 && controller.Flush() != nil {
				return false
			}
			if len(replay) < 500 {
				return true
			}
		}
	}
	if !writePending() {
		return
	}
	// An unnumbered marker preserves Last-Event-ID for native reconnection.
	if _, err := fmt.Fprint(w, "event: stream_ready\ndata: {\"type\":\"stream_ready\"}\n\n"); err != nil || controller.Flush() != nil {
		return
	}
	heartbeat := time.NewTicker(interval)
	defer heartbeat.Stop()
	for {
		select {
		case <-r.Context().Done():
			return
		case <-events:
			if !writePending() {
				return
			}
		case <-heartbeat.C:
			if _, err := s.GameMaker.GetProject(r.Context(), projectID); err != nil || !writePending() {
				return
			}
			if _, err := fmt.Fprint(w, ": heartbeat\n\n"); err != nil || controller.Flush() != nil {
				return
			}
		}
	}
}
