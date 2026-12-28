package server

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"

	"aurago/internal/config"
	"aurago/internal/gamemaker"
)

const gameMakerJSONLimit = 256 * 1024

func registerGameMakerRoutes(mux *http.ServeMux, s *Server) {
	mux.HandleFunc("/api/game-maker/capabilities", handleGameMakerCapabilities(s))
	mux.HandleFunc("/api/game-maker/model-limits", handleGameMakerModelLimits(s))
	mux.HandleFunc("/api/game-maker/asset-packs", handleGameMakerAssetPacks(s))
	mux.HandleFunc("/api/game-maker/asset-packs/", handleGameMakerAssetPacks(s))
	mux.HandleFunc("/api/game-maker/projects", handleGameMakerProjects(s))
	mux.HandleFunc("/api/game-maker/projects/", handleGameMakerProjectPath(s))
	mux.HandleFunc("/api/game-maker/jobs/", handleGameMakerJobPath(s))
	mux.HandleFunc("/api/game-maker/preview/", handleGameMakerPreview(s))
}

func handleGameMakerCapabilities(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !requireDesktopPermission(s, w, r, desktopScopeRead) {
			return
		}
		if r.Method != http.MethodGet {
			gameMakerError(w, http.StatusMethodNotAllowed, "method", "Method not allowed")
			return
		}
		if s == nil || s.Cfg == nil {
			gameMakerError(w, http.StatusServiceUnavailable, "unavailable", "server not configured")
			return
		}
		cfg := s.ConfigSnapshot()
		if cfg == nil {
			cfg = s.Cfg
		}
		var providers []gamemaker.Provider
		for _, provider := range cfg.Providers {
			if strings.TrimSpace(provider.ID) == "" || !config.ProviderUsageAllowsGeneralChat(&provider) {
				continue
			}
			usage := config.NormalizeProviderUsage(provider.Usage)
			if usage == "" {
				usage = config.ProviderUsageGeneral
			}
			providers = append(providers, gamemaker.Provider{
				ID: provider.ID, Name: provider.Name, Type: provider.Type, Model: provider.Model, Usage: usage,
			})
		}
		var skills []gamemaker.SkillInfo
		skillsReady := false
		var activeJob *gamemaker.ActiveJobInfo
		if s.GameMaker != nil {
			skills, skillsReady = s.GameMaker.SkillStatus()
			activeJob = s.GameMaker.ActiveJobInfo(r.Context())
		}
		writeGameMakerJSON(w, http.StatusOK, gamemaker.Capabilities{
			Enabled:              cfg.GameMaker.Enabled && s.GameMaker != nil,
			ReadOnly:             cfg.GameMaker.ReadOnly,
			AllowCreate:          cfg.GameMaker.AllowCreate && !cfg.GameMaker.ReadOnly,
			AllowEdit:            cfg.GameMaker.AllowEdit && !cfg.GameMaker.ReadOnly,
			AllowDelete:          cfg.GameMaker.AllowDelete && !cfg.GameMaker.ReadOnly,
			AllowMediaGeneration: cfg.GameMaker.AllowMediaGeneration,
			FormaModels:          s.GameMaker != nil && s.formaGameMakerAllowed(true),
			ImageGeneration:      cfg.GameMaker.AllowMediaGeneration && cfg.ImageGeneration.Enabled && cfg.ImageGeneration.APIKey != "",
			MusicGeneration:      cfg.GameMaker.AllowMediaGeneration && cfg.MusicConfigured(),
			CodeStudio:           cfg.VirtualDesktop.CodeStudio.Enabled,
			PhaserVersion:        gamemaker.PhaserVersion,
			ThreeVersion:         gamemaker.ThreeVersion,
			VoxelVersion:         gamemaker.VoxelVersion,
			SkillsReady:          skillsReady,
			Skills:               skills,
			Providers:            providers,
			DefaultProviderID:    cfg.LLM.Provider,
			DefaultModel:         cfg.LLM.Model,
			ActiveJob:            activeJob,
		})
	}
}

func handleGameMakerProjects(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if s == nil || s.GameMaker == nil {
			gameMakerError(w, http.StatusServiceUnavailable, "unavailable", "Game Maker service is unavailable")
			return
		}
		switch r.Method {
		case http.MethodGet:
			if !requireDesktopPermission(s, w, r, desktopScopeRead) {
				return
			}
			projects, err := s.GameMaker.ListProjects(r.Context())
			if err != nil {
				handleGameMakerError(w, err)
				return
			}
			writeGameMakerJSON(w, http.StatusOK, map[string]any{"projects": projects})
		case http.MethodPost:
			if !requireDesktopPermission(s, w, r, desktopScopeWrite) {
				return
			}
			var request gamemaker.CreateProjectRequest
			if err := decodeGameMakerJSON(w, r, &request); err != nil {
				return
			}
			project, err := s.GameMaker.CreateProject(r.Context(), request)
			if err != nil {
				handleGameMakerError(w, err)
				return
			}
			writeGameMakerJSON(w, http.StatusCreated, project)
		default:
			gameMakerError(w, http.StatusMethodNotAllowed, "method", "Method not allowed")
		}
	}
}

func handleGameMakerProjectPath(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if s == nil || s.GameMaker == nil {
			gameMakerError(w, http.StatusServiceUnavailable, "unavailable", "Game Maker service is unavailable")
			return
		}
		relative := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/game-maker/projects/"), "/")
		parts := strings.Split(relative, "/")
		if len(parts) == 0 || strings.TrimSpace(parts[0]) == "" {
			gameMakerError(w, http.StatusBadRequest, "invalid_request", "Project ID is required")
			return
		}
		projectID := parts[0]
		if len(parts) == 1 {
			handleGameMakerProjectRecord(w, r, s, projectID)
			return
		}
		switch parts[1] {
		case "jobs":
			handleGameMakerStartJob(w, r, s, projectID)
		case "messages":
			if len(parts) != 2 {
				handleGameMakerError(w, gamemaker.ErrNotFound)
				return
			}
			if !requireDesktopPermission(s, w, r, desktopScopeRead) {
				return
			}
			if r.Method != http.MethodGet {
				gameMakerError(w, 405, "method", "Method not allowed")
				return
			}
			before, err := strconv.ParseInt(r.URL.Query().Get("before"), 10, 64)
			if err != nil || before <= 0 {
				handleGameMakerError(w, gamemaker.ErrInvalidRequest)
				return
			}
			if _, err = s.GameMaker.GetProject(r.Context(), projectID); err != nil {
				handleGameMakerError(w, err)
				return
			}
			page, err := s.GameMaker.MessagesBefore(r.Context(), projectID, before)
			if err != nil {
				handleGameMakerError(w, err)
				return
			}
			writeGameMakerJSON(w, 200, page)
		case "events":
			handleGameMakerEvents(w, r, s, projectID)
		case "revisions":
			if len(parts) == 2 {
				handleGameMakerRevisions(w, r, s, projectID)
				return
			}
			if len(parts) == 4 && parts[3] == "restore" {
				number, err := strconv.ParseInt(parts[2], 10, 64)
				if err != nil {
					gameMakerError(w, http.StatusBadRequest, "invalid_request", "Invalid revision")
					return
				}
				handleGameMakerRestore(w, r, s, projectID, number)
				return
			}
			gameMakerError(w, http.StatusNotFound, "not_found", "Game Maker route not found")
		case "agent-captures":
			if len(parts) != 4 || r.Method != http.MethodGet {
				http.NotFound(w, r)
				return
			}
			if !requireDesktopPermission(s, w, r, desktopScopeRead) {
				return
			}
			data, err := s.GameMaker.AgentCaptureImage(r.Context(), projectID, parts[2], parts[3])
			if err != nil {
				handleGameMakerError(w, err)
				return
			}
			w.Header().Set("Content-Type", "image/jpeg")
			w.Header().Set("Cache-Control", "no-store")
			_, _ = w.Write(data)
		case "preview-token":
			handleGameMakerPreviewToken(w, r, s, projectID)
		case "play-state":
			if len(parts) != 2 {
				http.NotFound(w, r)
				return
			}
			handleGameMakerPlayState(w, r, s, projectID)
		case "play":
			if len(parts) != 2 {
				http.NotFound(w, r)
				return
			}
			handleGameMakerPlayer(w, r, s, projectID)
		case "preview-report":
			handleGameMakerPreviewReport(w, r, s, projectID)
		case "export":
			handleGameMakerExport(w, r, s, projectID)
		case "workspace-drift":
			if len(parts) != 2 {
				gameMakerError(w, http.StatusNotFound, "not_found", "Game Maker route not found")
				return
			}
			handleGameMakerWorkspaceDrift(w, r, s, projectID)
		default:
			gameMakerError(w, http.StatusNotFound, "not_found", "Game Maker route not found")
		}
	}
}

func handleGameMakerProjectRecord(w http.ResponseWriter, r *http.Request, s *Server, projectID string) {
	switch r.Method {
	case http.MethodGet:
		if !requireDesktopPermission(s, w, r, desktopScopeRead) {
			return
		}
		cursor, err := s.GameMaker.EventCursor(r.Context(), projectID)
		if err != nil {
			handleGameMakerError(w, err)
			return
		}
		project, err := s.GameMaker.GetProject(r.Context(), projectID)
		if err != nil {
			handleGameMakerError(w, err)
			return
		}
		page, err := s.GameMaker.MessagesBefore(r.Context(), projectID, 0)
		if err != nil {
			handleGameMakerError(w, err)
			return
		}
		body := map[string]any{"project": project, "messages": page.Messages, "has_older": page.HasOlder, "event_cursor": cursor}
		if job, ok, jobErr := s.GameMaker.LatestJob(r.Context(), projectID); jobErr != nil {
			handleGameMakerError(w, jobErr)
			return
		} else if ok {
			body["latest_job"] = job
		}
		if summary, summaryErr := s.GameMaker.LatestPlanSummary(r.Context(), projectID); summaryErr != nil {
			handleGameMakerError(w, summaryErr)
			return
		} else if len(summary) > 0 {
			body["plan_summary"] = summary
		}
		writeGameMakerJSON(w, http.StatusOK, body)
	case http.MethodPatch:
		if !requireDesktopPermission(s, w, r, desktopScopeWrite) {
			return
		}
		var request gamemaker.UpdateProjectRequest
		if err := decodeGameMakerJSON(w, r, &request); err != nil {
			return
		}
		project, err := s.GameMaker.UpdateProject(r.Context(), projectID, request)
		if err != nil {
			handleGameMakerError(w, err)
			return
		}
		writeGameMakerJSON(w, http.StatusOK, project)
	case http.MethodDelete:
		if !requireDesktopPermission(s, w, r, desktopScopeWrite) {
			return
		}
		if err := s.GameMaker.DeleteProject(r.Context(), projectID); err != nil {
			handleGameMakerError(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	default:
		gameMakerError(w, http.StatusMethodNotAllowed, "method", "Method not allowed")
	}
}

func handleGameMakerWorkspaceDrift(w http.ResponseWriter, r *http.Request, s *Server, projectID string) {
	if r.Method != http.MethodGet {
		gameMakerError(w, http.StatusMethodNotAllowed, "method", "Method not allowed")
		return
	}
	if !requireDesktopPermission(s, w, r, desktopScopeRead) {
		return
	}
	project, err := s.GameMaker.GetProject(r.Context(), projectID)
	if err != nil {
		handleGameMakerError(w, err)
		return
	}
	drift, err := s.GameMaker.WorkspaceDrift(r.Context(), project)
	if err != nil {
		handleGameMakerError(w, err)
		return
	}
	writeGameMakerJSON(w, http.StatusOK, drift)
}

func handleGameMakerStartJob(w http.ResponseWriter, r *http.Request, s *Server, projectID string) {
	if !requireDesktopPermission(s, w, r, desktopScopeWrite) {
		return
	}
	if r.Method != http.MethodPost {
		gameMakerError(w, http.StatusMethodNotAllowed, "method", "Method not allowed")
		return
	}
	var request gamemaker.StartJobRequest
	if err := decodeGameMakerJSON(w, r, &request); err != nil {
		return
	}
	providerID := strings.TrimSpace(request.ProviderID)
	if providerID == "" {
		if project, err := s.GameMaker.GetProject(r.Context(), projectID); err == nil {
			providerID = strings.TrimSpace(project.ProviderID)
		}
	}
	if cfg := s.ConfigSnapshot(); cfg != nil && providerID != "" {
		if provider := cfg.FindProvider(providerID); provider != nil && !config.ProviderUsageAllowsGeneralChat(provider) {
			gameMakerError(w, http.StatusBadRequest, "invalid_request", "selected Game Maker provider is not available for general chat")
			return
		}
	}
	job, err := s.GameMaker.StartJob(r.Context(), projectID, request)
	if err != nil {
		handleGameMakerError(w, err)
		return
	}
	writeGameMakerJSON(w, http.StatusAccepted, job)
}

func handleGameMakerJobPath(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if s == nil || s.GameMaker == nil {
			gameMakerError(w, http.StatusServiceUnavailable, "unavailable", "Game Maker service is unavailable")
			return
		}
		if !requireDesktopPermission(s, w, r, desktopScopeWrite) {
			return
		}
		parts := strings.Split(strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/game-maker/jobs/"), "/"), "/")
		if len(parts) != 2 || (parts[1] != "cancel" && parts[1] != "build") || r.Method != http.MethodPost {
			gameMakerError(w, http.StatusNotFound, "not_found", "Game Maker route not found")
			return
		}
		if parts[1] == "build" {
			writeGameMakerJSON(w, http.StatusOK, s.GameMaker.BuildJob(r.Context(), parts[0]))
			return
		}
		if err := s.GameMaker.CancelJob(r.Context(), parts[0]); err != nil {
			handleGameMakerError(w, err)
			return
		}
		writeGameMakerJSON(w, http.StatusAccepted, map[string]any{"status": "cancelling"})
	}
}

func handleGameMakerRevisions(w http.ResponseWriter, r *http.Request, s *Server, projectID string) {
	if !requireDesktopPermission(s, w, r, desktopScopeRead) {
		return
	}
	if r.Method != http.MethodGet {
		gameMakerError(w, http.StatusMethodNotAllowed, "method", "Method not allowed")
		return
	}
	revisions, err := s.GameMaker.ListRevisions(r.Context(), projectID)
	if err != nil {
		handleGameMakerError(w, err)
		return
	}
	writeGameMakerJSON(w, http.StatusOK, map[string]any{"revisions": revisions})
}

func handleGameMakerRestore(w http.ResponseWriter, r *http.Request, s *Server, projectID string, revision int64) {
	if !requireDesktopPermission(s, w, r, desktopScopeWrite) {
		return
	}
	if r.Method != http.MethodPost {
		gameMakerError(w, http.StatusMethodNotAllowed, "method", "Method not allowed")
		return
	}
	restored, err := s.GameMaker.RestoreRevision(r.Context(), projectID, revision)
	if err != nil {
		handleGameMakerError(w, err)
		return
	}
	writeGameMakerJSON(w, http.StatusCreated, restored)
}

func handleGameMakerPreviewToken(w http.ResponseWriter, r *http.Request, s *Server, projectID string) {
	if !requireDesktopPermission(s, w, r, desktopScopeRead) {
		return
	}
	if r.Method != http.MethodPost {
		gameMakerError(w, http.StatusMethodNotAllowed, "method", "Method not allowed")
		return
	}
	grant, err := s.GameMaker.CreatePreviewGrant(projectID)
	if err != nil {
		handleGameMakerError(w, err)
		return
	}
	writeGameMakerJSON(w, http.StatusCreated, grant)
}

func handleGameMakerPreviewReport(w http.ResponseWriter, r *http.Request, s *Server, projectID string) {
	if !requireDesktopPermission(s, w, r, desktopScopeRead) {
		return
	}
	if r.Method != http.MethodPost {
		gameMakerError(w, http.StatusMethodNotAllowed, "method", "Method not allowed")
		return
	}
	var report gamemaker.PreviewReport
	// Only preview reports accept two bounded PNG captures. Other JSON endpoints
	// retain their smaller request limit.
	if err := decodeGameMakerJSONLimit(w, r, &report, 1500000); err != nil {
		return
	}
	if err := s.GameMaker.ReportPreview(projectID, report); err != nil {
		handleGameMakerError(w, err)
		return
	}
	writeGameMakerJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func handleGameMakerPreview(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if s == nil || s.GameMaker == nil {
			http.NotFound(w, r)
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		setGameMakerPreviewHeaders(w)
		relative := strings.TrimPrefix(r.URL.Path, "/api/game-maker/preview/")
		parts := strings.SplitN(relative, "/", 2)
		if len(parts) != 2 {
			http.NotFound(w, r)
			return
		}
		data, contentType, err := s.GameMaker.PreviewFile(parts[0], parts[1])
		if err != nil {
			if errors.Is(err, gamemaker.ErrInvalidToken) {
				http.Error(w, "Preview token expired", http.StatusUnauthorized)
				return
			}
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", contentType)
		if r.Method == http.MethodGet {
			_, _ = w.Write(data)
		}
	}
}

// Same-origin connects let Phaser fetch token-scoped preview assets. The iframe's
// opaque sandbox origin still withholds AuraGo cookies and API response access.
const gameMakerPreviewCSP = "sandbox allow-scripts allow-pointer-lock; default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self'; connect-src 'self'; worker-src 'self' blob:; frame-ancestors 'self'; object-src 'none'; base-uri 'none'; form-action 'none'"

func setGameMakerPreviewHeaders(w http.ResponseWriter) {
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Cross-Origin-Resource-Policy", "cross-origin")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("Content-Security-Policy", gameMakerPreviewCSP)
	w.Header().Set("X-Content-Type-Options", "nosniff")
}

func handleGameMakerExport(w http.ResponseWriter, r *http.Request, s *Server, projectID string) {
	if !requireDesktopPermission(s, w, r, desktopScopeRead) {
		return
	}
	if r.Method != http.MethodGet {
		gameMakerError(w, http.StatusMethodNotAllowed, "method", "Method not allowed")
		return
	}
	// Complete the ZIP before committing download headers. Otherwise a missing
	// blob, cancellation or disk error turns into a successful but broken ZIP.
	archive, err := os.CreateTemp("", "aurago-game-export-*.zip")
	if err != nil {
		gameMakerError(w, http.StatusInternalServerError, "internal", "Could not prepare game export")
		return
	}
	defer func() {
		_ = archive.Close()
		_ = os.Remove(archive.Name())
	}()
	exportName, err := s.GameMaker.WriteExport(r.Context(), projectID, archive)
	if err != nil {
		if s.Logger != nil {
			s.Logger.Warn("Game Maker export failed", "project_id", projectID, "error", err)
		}
		handleGameMakerError(w, err)
		return
	}
	w.Header().Set("Content-Type", "application/zip")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, strings.ReplaceAll(exportName, `"`, "")))
	http.ServeContent(w, r, exportName, time.Time{}, archive)
}

func decodeGameMakerJSON(w http.ResponseWriter, r *http.Request, destination any) error {
	return decodeGameMakerJSONLimit(w, r, destination, gameMakerJSONLimit)
}

func writeGameMakerJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func firstNonEmptyGameMakerString(values ...string) string {
	for _, value := range values {
		if value = strings.TrimSpace(value); value != "" {
			return value
		}
	}
	return ""
}
