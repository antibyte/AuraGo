package server

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"net/http"

	"aurago/internal/config"
	"aurago/internal/obsidian"
	"aurago/internal/security"
)

func registerObsidianHandlers(mux *http.ServeMux, s *Server) {
	mux.HandleFunc("/api/obsidian/status", handleObsidianStatus(s))
}

func handleObsidianStatus(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		w.Header().Set("Content-Type", "application/json")

		s.CfgMu.RLock()
		cfg := s.Cfg.Obsidian
		s.CfgMu.RUnlock()

		if !cfg.Enabled {
			json.NewEncoder(w).Encode(map[string]interface{}{
				"status": "disabled",
			})
			return
		}

		status, failure := probeObsidian(r.Context(), cfg, s.Vault)
		if failure != nil {
			w.WriteHeader(http.StatusServiceUnavailable)
			state := "offline"
			if failure.code == "obsidian_settings" {
				state = "error"
			}
			_ = json.NewEncoder(w).Encode(map[string]string{"status": state, "error": failure.message, "code": failure.code})
			return
		}

		json.NewEncoder(w).Encode(map[string]interface{}{
			"status":           "online",
			"authenticated":    status.Authenticated,
			"api_version":      status.Versions["self"],
			"obsidian_version": status.Versions["obsidian"],
		})
	}
}

func probeObsidian(ctx context.Context, cfg config.ObsidianConfig, vault *security.Vault) (*obsidian.ServerStatus, *integrationCheckFailure) {
	client, err := obsidian.NewClient(cfg, vault)
	if err != nil {
		return nil, &integrationCheckFailure{"obsidian_settings", "Check the Obsidian host and API key"}
	}
	defer client.Close()
	status, err := client.Ping(ctx)
	if err == nil {
		return status, nil
	}
	var cert *tls.CertificateVerificationError
	var record tls.RecordHeaderError
	switch {
	case errors.Is(err, obsidian.ErrUnexpectedStatus):
		return nil, &integrationCheckFailure{"obsidian_response", "Expected the Local REST API status response"}
	case errors.As(err, &cert), errors.As(err, &record):
		return nil, &integrationCheckFailure{"obsidian_tls", "Check HTTPS and the Obsidian certificate"}
	default:
		return nil, &integrationCheckFailure{"obsidian_offline", "Could not reach the Obsidian Local REST API"}
	}
}

// handleObsidianTest checks the Obsidian REST API with the saved settings or the
// unsaved {"draft": ...} values (nothing is persisted).
func handleObsidianTest(s *Server) http.HandlerFunc {
	return handleConfiguredIntegrationTest(s, integrationTestSpec{
		name:    "Obsidian",
		enabled: func(cfg *config.Config) bool { return cfg.Obsidian.Enabled },
		check: func(ctx context.Context, cfg *config.Config) error {
			// The draft already resolved its key. Never look up the saved key again.
			if _, failure := probeObsidian(ctx, cfg.Obsidian, nil); failure != nil {
				return failure
			}
			return nil
		},
	})
}
