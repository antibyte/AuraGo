package server

import (
	"encoding/json"
	"errors"
	"mime"
	"net/http"
	"strconv"

	"aurago/internal/tools"
)

func handleHomepageStudioPage(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		if r.Method != http.MethodGet && r.Method != http.MethodPost {
			w.Header().Set("Allow", "GET, POST")
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if !requireDesktopPermission(s, w, r, desktopScopeAdmin) {
			return
		}
		s.CfgMu.RLock()
		enabled, workspace := s.Cfg.VirtualDesktop.Enabled && s.Cfg.Homepage.Enabled, s.Cfg.Homepage.WorkspacePath
		s.CfgMu.RUnlock()
		if !enabled || workspace == "" || s.HomepageRegistryDB == nil {
			jsonError(w, "Homepage workspace unavailable", http.StatusServiceUnavailable)
			return
		}
		cfg := tools.HomepageConfig{WorkspacePath: workspace, Context: r.Context()}
		var result tools.HomepageStudioPage
		var err error
		if r.Method == http.MethodGet {
			id, parseErr := strconv.ParseInt(r.URL.Query().Get("site_id"), 10, 64)
			if parseErr != nil || id <= 0 {
				jsonError(w, "Invalid site ID", http.StatusBadRequest)
				return
			}
			result, err = tools.LoadHomepageStudioPage(cfg, s.HomepageRegistryDB, id, r.URL.Query().Get("page"))
		} else {
			if mediaType, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type")); mediaType != "application/json" {
				jsonError(w, "Expected application/json", http.StatusUnsupportedMediaType)
				return
			}
			var page tools.HomepageStudioPage
			if decodeDesktopJSON(w, r, &page, 5<<20) != nil {
				jsonError(w, "Invalid page", http.StatusBadRequest)
				return
			}
			result, err = tools.SaveHomepageStudioPage(cfg, s.HomepageRegistryDB, page, s.Logger)
		}
		switch {
		case err == nil:
			_ = json.NewEncoder(w).Encode(result)
		case errors.Is(err, tools.ErrStudioPageConflict):
			jsonError(w, "Page unavailable or changed", http.StatusConflict)
		case errors.Is(err, tools.ErrStudioPageInvalid):
			jsonError(w, "Invalid page", http.StatusUnprocessableEntity)
		case errors.Is(err, tools.ErrStudioPageUncertain):
			jsonError(w, "Save unconfirmed. Verify the current version before retrying.", http.StatusBadGateway)
		default:
			if s.Logger != nil {
				s.Logger.Warn("Homepage builder file operation failed", "error", err)
			}
			jsonError(w, "Could not access page", http.StatusInternalServerError)
		}
	}
}
