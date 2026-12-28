package server

import (
	"context"
	"encoding/json"
	"net/http"
	"time"

	"aurago/internal/tools"
)

// handleMusicGenerationTest returns a handler that tests music generation API connectivity.
func handleMusicGenerationTest(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}

		cfg, ok := s.testConfigForRequest(w, r)
		if !ok {
			return
		}

		w.Header().Set("Content-Type", "application/json")

		if !cfg.MusicGeneration.Enabled {
			json.NewEncoder(w).Encode(map[string]string{"status": "error", "message": "Music generation is not enabled"})
			return
		}

		apiKey := cfg.MusicGeneration.APIKey
		providerType := cfg.MusicGeneration.ProviderType
		if !cfg.MusicConfigured() {
			json.NewEncoder(w).Encode(map[string]string{"status": "error", "message": "No music generation provider configured"})
			return
		}

		// Allow override via query param for legacy callers, map to provider type
		providerParam := r.URL.Query().Get("provider")
		if providerParam != "" && providerParam != providerType {
			// If a specific provider was requested that doesn't match, return early
			json.NewEncoder(w).Encode(map[string]string{"status": "error", "message": "Requested provider does not match configured provider"})
			return
		}

		ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
		defer cancel()
		if cfg.UsesLocalMusic() {
			if s.LocalMusic == nil {
				jsonError(w, "acestep_not_ready", http.StatusServiceUnavailable)
				return
			}
			if err := s.LocalMusic.TestConnection(ctx); err != nil {
				jsonError(w, localMusicTestErrorCode(err), http.StatusServiceUnavailable)
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]string{"status": "ok"})
			return
		}

		ok, msg := tools.TestMusicConnection(ctx, providerType, apiKey)
		if ok {
			json.NewEncoder(w).Encode(map[string]string{"status": "ok", "message": msg})
		} else {
			json.NewEncoder(w).Encode(map[string]string{"status": "error", "message": msg})
		}
	}
}

func localMusicTestErrorCode(err error) string {
	if err == nil {
		return "acestep_not_ready"
	}
	switch err.Error() {
	case "acestep_standby", "acestep_starting", "acestep_busy", "acestep_not_ready", "acestep_models_not_ready", "acestep_profile_changed":
		return err.Error()
	default:
		return "acestep_not_ready"
	}
}
