package server

import (
	"bufio"
	"context"
	"encoding/json"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"aurago/internal/agent"
	"aurago/internal/config"
	"aurago/internal/invasion"
	"aurago/internal/inventory"
	"aurago/internal/llm"
	"aurago/internal/mqtt"
	"aurago/internal/prompts"
	"aurago/internal/tools"
	"aurago/internal/tools/outputcompress"
)

// ── Dashboard API Handlers ──────────────────────────────────────────────────
// Provides data for the /dashboard metrics page.
// All endpoints are guarded by WebConfig.Enabled in server.go route registration.

var githubListReposForServer = func(ctx context.Context, cfg tools.GitHubConfig, owner string) string {
	return tools.GitHubListRepos(ctx, cfg, owner, 0)
}

// handleDashboardSystem returns system metrics (CPU, RAM, Disk, Network, SSE clients, uptime).
func handleDashboardSystem(s *Server, sse *SSEBroadcaster, startedAt time.Time) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}

		// Parse the JSON from GetSystemMetrics
		raw := tools.GetSystemMetrics("")
		var metricsResult struct {
			Status string              `json:"status"`
			Data   tools.SystemMetrics `json:"data"`
		}
		if err := json.Unmarshal([]byte(raw), &metricsResult); err != nil {
			s.Logger.Error("Failed to parse system metrics", "error", err)
			jsonError(w, "Internal server error", http.StatusInternalServerError)
			return
		}

		response := map[string]interface{}{
			"cpu":            metricsResult.Data.CPU,
			"memory":         metricsResult.Data.Memory,
			"disk":           metricsResult.Data.Disk,
			"network":        metricsResult.Data.Network,
			"sse_clients":    sse.ClientCount(),
			"uptime_seconds": int(time.Since(startedAt).Seconds()),
		}
		if hostInfo := tools.GetHostInfo(); hostInfo.Uptime > 0 {
			response["host_uptime_seconds"] = int(hostInfo.Uptime)
		}

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(response)
	}
}

// handleDashboardActivity returns cron jobs, processes, webhooks, co-agents, and background tasks.
func handleDashboardActivity(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}

		// Cron Jobs
		var cronJobs interface{} = []struct{}{}
		if s.CronManager != nil {
			cronJobs = s.CronManager.GetJobs()
		}

		// Process Registry
		var processes interface{} = []struct{}{}
		if s.Registry != nil {
			processes = s.Registry.List()
		}

		// Webhooks summary
		webhookInfo := map[string]interface{}{"count": 0, "recent_events": 0}
		if s.WebhookManager != nil {
			hooks := s.WebhookManager.List()
			webhookInfo["count"] = len(hooks)
			if whLog := s.WebhookManager.GetLog(); whLog != nil {
				webhookInfo["recent_events"] = len(whLog.Recent(20))
			}
		}

		// Co-Agents
		var coagents interface{} = []struct{}{}
		if s.CoAgentRegistry != nil {
			coagents = s.CoAgentRegistry.List()
		}

		backgroundSummary := map[string]int{
			"queued":    0,
			"waiting":   0,
			"running":   0,
			"completed": 0,
			"failed":    0,
			"canceled":  0,
			"total":     0,
		}
		var backgroundTasks interface{} = []struct{}{}
		if s.BackgroundTasks != nil {
			summary := s.BackgroundTasks.Summary()
			backgroundSummary = map[string]int{
				"queued":    summary.Queued,
				"waiting":   summary.Waiting,
				"running":   summary.Running,
				"completed": summary.Completed,
				"failed":    summary.Failed,
				"canceled":  summary.Canceled,
				"total":     summary.Total,
			}
			backgroundTasks = s.BackgroundTasks.ListTasks(12)
		}

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"cron_jobs":               cronJobs,
			"processes":               processes,
			"webhooks":                webhookInfo,
			"coagents":                coagents,
			"background_tasks":        backgroundTasks,
			"background_task_summary": backgroundSummary,
		})
	}
}

// handleCronAPI handles legacy cron job CRUD operations.
func handleCronAPI(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if s.CronManager == nil {
			jsonError(w, "Cron scheduler not available", http.StatusServiceUnavailable)
			return
		}
		switch r.Method {
		case http.MethodGet:
			result, err := s.CronManager.ManageSchedule("list", "", "", "", dashboardLanguage(s))
			if err != nil {
				if s.Logger != nil {
					s.Logger.Error("Failed to list cron jobs", "error", err)
				}
				jsonError(w, "Failed to list cron jobs", http.StatusInternalServerError)
				return
			}
			w.Header().Set("Content-Type", "application/json")
			if _, err := w.Write([]byte(result)); err != nil && s.Logger != nil {
				s.Logger.Debug("failed to write cron list response", "error", err)
			}

		case http.MethodPost:
			var body dashboardCronjobUpdateRequest
			if err := decodeJSONRequest(w, r, &body, s); err != nil {
				jsonError(w, "Invalid cron job request", jsonDecodeStatus(err))
				return
			}
			body.ID = strings.TrimSpace(body.ID)
			body.CronExpr = strings.TrimSpace(body.CronExpr)
			body.TaskPrompt = strings.TrimSpace(body.TaskPrompt)
			if body.CronExpr == "" || body.TaskPrompt == "" {
				jsonError(w, "cron_expr and task_prompt required", http.StatusBadRequest)
				return
			}
			if body.Disabled != nil && *body.Disabled && body.ID == "" {
				jsonError(w, "id required when disabled is true", http.StatusBadRequest)
				return
			}
			if body.ID != "" && tools.FlowOwnsCronJob(s.MissionManagerV2, s.CronManager, body.ID) {
				jsonError(w, flowCronManagedMessage, http.StatusConflict)
				return
			}
			result, err := s.CronManager.ManageSchedule("add", body.ID, body.CronExpr, body.TaskPrompt, dashboardLanguage(s))
			if err != nil {
				if s.Logger != nil {
					s.Logger.Error("Failed to add cron job", "id", body.ID, "error", err)
				}
				jsonError(w, "Failed to add cron job", http.StatusInternalServerError)
				return
			}
			if !cronManagerSucceeded(result) {
				writeCronManagerStatus(w, result)
				return
			}
			if body.Disabled != nil && *body.Disabled {
				disableResult, err := s.CronManager.ManageSchedule("disable", body.ID, "", "", dashboardLanguage(s))
				if err != nil {
					jsonError(w, "Failed to disable cron job", http.StatusInternalServerError)
					return
				}
				if !cronManagerSucceeded(disableResult) {
					writeCronManagerStatus(w, disableResult)
					return
				}
			}
			writeCronManagerStatus(w, result)

		case http.MethodDelete:
			id := legacyCronIDFromRequest(r)
			if id == "" {
				jsonError(w, "id required", http.StatusBadRequest)
				return
			}
			if tools.IsFlowCronJob(s.CronManager, id) {
				jsonError(w, flowCronManagedMessage, http.StatusConflict)
				return
			}
			result, err := s.CronManager.ManageSchedule("remove", id, "", "", dashboardLanguage(s))
			if err != nil {
				if s.Logger != nil {
					s.Logger.Error("Failed to remove cron job", "id", id, "error", err)
				}
				jsonError(w, "Internal server error", http.StatusInternalServerError)
				return
			}
			if !writeCronManagerStatus(w, result) {
				return
			}

		case http.MethodPut:
			var body dashboardCronjobUpdateRequest
			if err := decodeJSONRequest(w, r, &body, s); err != nil || body.ID == "" || body.CronExpr == "" || body.TaskPrompt == "" {
				jsonError(w, "id, cron_expr, and task_prompt required", jsonDecodeStatus(err))
				return
			}
			body.ID = strings.TrimSpace(body.ID)
			body.CronExpr = strings.TrimSpace(body.CronExpr)
			body.TaskPrompt = strings.TrimSpace(body.TaskPrompt)
			if !dashboardCronjobExists(s.CronManager.GetJobs(), body.ID) {
				jsonError(w, "Cron job not found", http.StatusNotFound)
				return
			}
			if tools.IsFlowCronJob(s.CronManager, body.ID) {
				jsonError(w, flowCronManagedMessage, http.StatusConflict)
				return
			}
			if _, err := dashboardCronParser().Parse(body.CronExpr); err != nil {
				jsonError(w, "Invalid cron expression", http.StatusBadRequest)
				return
			}
			removeResult, err := s.CronManager.ManageSchedule("remove", body.ID, "", "", dashboardLanguage(s))
			if err != nil {
				if s.Logger != nil {
					s.Logger.Warn("Failed to remove old cron job before update", "id", body.ID, "error", err)
				}
				jsonError(w, "Failed to remove existing cron job", http.StatusInternalServerError)
				return
			}
			if !cronManagerSucceeded(removeResult) {
				writeCronManagerStatus(w, removeResult)
				return
			}
			result, err := s.CronManager.ManageSchedule("add", body.ID, body.CronExpr, body.TaskPrompt, dashboardLanguage(s))
			if err != nil {
				if s.Logger != nil {
					s.Logger.Error("Failed to add updated cron job", "id", body.ID, "error", err)
				}
				jsonError(w, "Internal server error", http.StatusInternalServerError)
				return
			}
			if !cronManagerSucceeded(result) {
				writeCronManagerStatus(w, result)
				return
			}
			if body.Disabled != nil && *body.Disabled {
				disableResult, err := s.CronManager.ManageSchedule("disable", body.ID, "", "", dashboardLanguage(s))
				if err != nil {
					jsonError(w, "Failed to disable updated cron job", http.StatusInternalServerError)
					return
				}
				if !cronManagerSucceeded(disableResult) {
					writeCronManagerStatus(w, disableResult)
					return
				}
			}
			writeCronManagerStatus(w, result)

		default:
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
		}
	}
}

func legacyCronIDFromRequest(r *http.Request) string {
	if r == nil {
		return ""
	}
	if id := strings.TrimSpace(r.URL.Query().Get("id")); id != "" {
		return id
	}
	raw := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/cron/"), "/")
	if raw == "" || raw == r.URL.Path {
		return ""
	}
	if id, err := url.PathUnescape(raw); err == nil {
		return strings.TrimSpace(id)
	}
	return ""
}

// handleDashboardPromptStats returns aggregated prompt builder metrics.
func handleDashboardPromptStats() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(prompts.GetAggregatedStats())
	}
}

// handleDashboardToolStats returns aggregated tool usage statistics.
func handleDashboardToolStats(cfg *config.Config) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		stats := prompts.GetToolUsageStats()

		type response struct {
			prompts.ToolUsageAggregated
			AdaptiveEnabled     bool                         `json:"adaptive_enabled"`
			AdaptiveScores      []prompts.ToolDecayScore     `json:"adaptive_scores,omitempty"`
			MaxTools            int                          `json:"max_tools,omitempty"`
			MaxTotalTools       int                          `json:"max_total_tools,omitempty"`
			ProviderToolProfile string                       `json:"provider_tool_profile,omitempty"`
			LastFilterReport    agent.AgentToolFilterReport  `json:"last_tool_filter_report,omitempty"`
			AgentTelemetry      agent.AgentTelemetrySnapshot `json:"agent_telemetry"`
		}
		policy := agent.BuildToolingPolicy(cfg, "")
		telemetry := agent.GetAgentTelemetrySnapshot()
		resp := response{
			ToolUsageAggregated: stats,
			AdaptiveEnabled:     cfg.Agent.AdaptiveTools.Enabled,
			MaxTotalTools:       cfg.Agent.AdaptiveTools.MaxTotalTools,
			ProviderToolProfile: policy.ProviderToolProfile,
			LastFilterReport:    telemetry.LastToolFilterReport,
			AgentTelemetry:      telemetry,
		}
		if cfg.Agent.AdaptiveTools.Enabled {
			resp.AdaptiveScores = prompts.GetAdaptiveToolScores(cfg.Agent.AdaptiveTools.DecayHalfLifeDays, cfg.Agent.AdaptiveTools.WeightSuccessRate)
			resp.MaxTools = cfg.Agent.AdaptiveTools.MaxTools
		}
		json.NewEncoder(w).Encode(resp)
	}
}

// handleDashboardLogs returns the last N lines from the supervisor log file.
// Query param: ?lines=100 (default 100, max 500)
func handleDashboardLogs(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}

		maxLines := 100
		if n, err := strconv.Atoi(r.URL.Query().Get("lines")); err == nil && n > 0 {
			maxLines = n
		}
		if maxLines > 500 {
			maxLines = 500
		}

		logDir := s.Cfg.Logging.LogDir
		if logDir == "" {
			logDir = "./log"
		}

		logPath := filepath.Join(logDir, "aurago.log")
		lines, err := tailFile(logPath, maxLines)
		if err != nil {
			// Try maintenance.log as fallback for scheduled maintenance runs.
			logPath = filepath.Join(logDir, "maintenance.log")
			lines, err = tailFile(logPath, maxLines)
			if err != nil {
				w.Header().Set("Content-Type", "application/json")
				json.NewEncoder(w).Encode(map[string]interface{}{
					"lines":    []string{},
					"error":    "Log file not available",
					"log_file": logPath,
				})
				return
			}
		}

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"lines":    lines,
			"log_file": filepath.Base(logPath),
			"count":    len(lines),
		})
	}
}

// handleDashboardGitHubRepos returns GitHub repos for the dashboard widget.
// It returns only repos explicitly allowed in config or trusted agent-created repos.
func handleDashboardGitHubRepos(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}

		if !s.Cfg.GitHub.Enabled || s.Cfg.GitHub.Owner == "" {
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(map[string]interface{}{
				"enabled": false,
				"repos":   []struct{}{},
			})
			return
		}

		// Read token from vault
		token := ""
		if s.Vault != nil {
			t, err := s.Vault.ReadSecret("github_token")
			if err == nil {
				token = t
			}
		}

		if token == "" {
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(map[string]interface{}{
				"enabled":       true,
				"error":         "GitHub token not found in vault",
				"token_missing": true,
				"observed_at":   time.Now().UTC(),
				"repos":         []struct{}{},
			})
			return
		}

		trustedRepos := tools.GitHubTrustedProjectRepos(s.Cfg.Directories.DataDir, s.Cfg.GitHub.BaseURL)
		trustedMap := tools.GitHubTrustedProjectMap(s.Cfg.Directories.DataDir, s.Cfg.GitHub.BaseURL)
		ghCfg := tools.GitHubConfig{
			Token:        token,
			Owner:        s.Cfg.GitHub.Owner,
			BaseURL:      s.Cfg.GitHub.BaseURL,
			ReadOnly:     s.Cfg.GitHub.ReadOnly,
			AllowedRepos: s.Cfg.GitHub.AllowedRepos,
			TrustedRepos: trustedRepos,
		}

		raw := githubListReposForServer(r.Context(), ghCfg, "")
		var result map[string]interface{}
		if err := json.Unmarshal([]byte(raw), &result); err != nil {
			jsonError(w, "failed to parse GitHub response", http.StatusInternalServerError)
			return
		}

		if result["status"] != "ok" {
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(map[string]interface{}{
				"enabled":       true,
				"error":         result["message"],
				"github_status": result["github_status"],
				"observed_at":   time.Now().UTC(),
				"repos":         []struct{}{},
			})
			return
		}

		// Enrich repos with trusted status and filter defensively even when tests bypass the tool filter.
		repos := result["repos"]
		var filteredRepos []interface{}
		if repoList, ok := repos.([]interface{}); ok {
			for _, r := range repoList {
				if rm, ok := r.(map[string]interface{}); ok {
					repoOwner, repoName := githubRepoIdentity(s.Cfg.GitHub.Owner, rm)
					canonical := tools.GitHubCanonicalRepo(repoOwner, repoName)
					agentCreated := trustedMap[canonical]
					rm["tracked"] = agentCreated
					rm["agent_created"] = agentCreated
					if tools.GitHubRepoAllowed(ghCfg, repoOwner, repoName) {
						filteredRepos = append(filteredRepos, rm)
					}
				}
			}
		}
		if filteredRepos == nil {
			filteredRepos = []interface{}{}
		}

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"enabled":     true,
			"owner":       s.Cfg.GitHub.Owner,
			"observed_at": time.Now().UTC(),
			"repos":       filteredRepos,
			"count":       len(filteredRepos),
		})
	}
}

// handleGitHubReposForUI returns all GitHub repos with an `allowed` flag for the config UI.
// Used by the config section to let the user pick which repos the agent may access.
func handleGitHubReposForUI(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodPost {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}

		w.Header().Set("Content-Type", "application/json")

		ghSettings := s.Cfg.GitHub
		token := ""
		if r.Method == http.MethodPost {
			// The config page sends the unsaved form values (draft); the token comes from the draft or the vault.
			draft, err := s.draftTestConfig(r)
			if err != nil {
				writeDraftTestConfigError(w, err)
				return
			}
			ghSettings = draft.GitHub
			token = ghSettings.Token
		} else {
			if !ghSettings.Enabled {
				json.NewEncoder(w).Encode(map[string]interface{}{
					"status":  "error",
					"message": "GitHub integration is not enabled",
				})
				return
			}
			if s.Vault != nil {
				t, err := s.Vault.ReadSecret("github_token")
				if err == nil {
					token = t
				}
			}
		}
		if token == "" {
			json.NewEncoder(w).Encode(map[string]interface{}{
				"status":        "error",
				"message":       "GitHub token not found in vault",
				"token_missing": true,
			})
			return
		}

		ghCfg := tools.GitHubConfig{
			Token:                 token,
			Owner:                 ghSettings.Owner,
			BaseURL:               ghSettings.BaseURL,
			ReadOnly:              ghSettings.ReadOnly,
			AllowedRepos:          ghSettings.AllowedRepos,
			TrustedRepos:          tools.GitHubTrustedProjectRepos(s.Cfg.Directories.DataDir, ghSettings.BaseURL),
			ListReposUnrestricted: true,
		}

		raw := githubListReposForServer(r.Context(), ghCfg, "")
		var result map[string]interface{}
		if err := json.Unmarshal([]byte(raw), &result); err != nil {
			json.NewEncoder(w).Encode(map[string]interface{}{
				"status":  "error",
				"message": "failed to parse GitHub response",
			})
			return
		}

		if result["status"] != "ok" {
			json.NewEncoder(w).Encode(map[string]interface{}{
				"status":        "error",
				"message":       result["message"],
				"github_status": result["github_status"],
			})
			return
		}

		// Annotate repos
		allowedCfg := tools.GitHubConfig{
			Owner:        ghSettings.Owner,
			AllowedRepos: ghSettings.AllowedRepos,
		}
		trustedMap := tools.GitHubTrustedProjectMap(s.Cfg.Directories.DataDir, ghSettings.BaseURL)
		legacyMap := make(map[string]bool)
		for _, repo := range tools.GitHubLegacyProjectRepos(s.Cfg.Directories.WorkspaceDir) {
			legacyMap[repo] = true
		}
		repos := result["repos"]
		if repoList, ok := repos.([]interface{}); ok {
			for _, r := range repoList {
				if rm, ok := r.(map[string]interface{}); ok {
					repoOwner, repoName := githubRepoIdentity(ghSettings.Owner, rm)
					canonical := tools.GitHubCanonicalRepo(repoOwner, repoName)
					rm["allowed"] = tools.GitHubRepoAllowed(allowedCfg, repoOwner, repoName)
					rm["agent_created"] = trustedMap[canonical]
					rm["trust_migration_required"] = legacyMap[canonical] && !trustedMap[canonical] && !tools.GitHubRepoAllowed(allowedCfg, repoOwner, repoName)
				}
			}
		}

		json.NewEncoder(w).Encode(map[string]interface{}{
			"status": "ok",
			"repos":  repos,
			"count":  result["count"],
		})
	}
}

func githubRepoIdentity(defaultOwner string, repo map[string]interface{}) (string, string) {
	name, _ := repo["name"].(string)
	fullName, _ := repo["full_name"].(string)
	owner, repoName := tools.GitHubSplitFullName(fullName)
	if repoName == "" {
		repoName = name
	}
	if owner == "" {
		owner = defaultOwner
	}
	return owner, repoName
}

// handleDashboardOverview returns a composite snapshot of agent status, integrations, missions, invasion, indexer, devices, MQTT, notes, security, context, and last activity.
func handleDashboardOverview(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}

		cfg := s.ConfigSnapshot()
		effectivePersonality, _ := prompts.ResolvePersonalityID(cfg.Personality.CorePersonality)

		// ── Agent Info ─────────────────────────────────────────
		agentInfo := map[string]interface{}{
			"model":          cfg.LLM.Model,
			"provider":       cfg.LLM.ProviderType,
			"personality":    effectivePersonality,
			"context_window": cfg.Agent.ContextWindow,
			"busy":           tools.IsBusy(),
			"debug":          agent.GetDebugMode(),
			"maintenance":    cfg.Maintenance.Enabled,
		}

		// ── Integrations (all Enabled flags) ──────────────────
		integrations := dashboardIntegrationFlags(cfg)
		localWikipedia := dashboardLocalWikipediaSummary(cfg, s.dashboardLocalWikipediaStatusSource())

		// ── Missions Summary ──────────────────────────────────
		missionsSummary := map[string]interface{}{
			"total": 0, "enabled": 0, "running": 0, "queued": 0,
		}
		if s.MissionManagerV2 != nil {
			missions := s.MissionManagerV2.List()
			enabledCount := 0
			runningCount := 0
			for _, m := range missions {
				if m.Enabled {
					enabledCount++
				}
				if m.Status == "running" {
					runningCount++
				}
			}
			queue, runningID := s.MissionManagerV2.GetQueue()
			queueLen := 0
			if queue != nil {
				queueLen = len(queue.List())
			}
			if runningID != "" {
				runningCount = 1
			}
			missionsSummary = map[string]interface{}{
				"total":   len(missions),
				"enabled": enabledCount,
				"running": runningCount,
				"queued":  queueLen,
			}
		}

		// ── Invasion Summary ──────────────────────────────────
		invasionSummary := map[string]interface{}{
			"nests": 0, "eggs": 0, "connected_eggs": 0, "connected_nests": []string{},
		}
		if s.InvasionDB != nil {
			nests, _ := invasion.ListNests(s.InvasionDB)
			eggs, _ := invasion.ListEggs(s.InvasionDB)
			invasionSummary["nests"] = len(nests)
			invasionSummary["eggs"] = len(eggs)
		}
		if s.EggHub != nil {
			invasionSummary["connected_eggs"] = s.EggHub.ConnectionCount()
			invasionSummary["connected_nests"] = s.EggHub.ConnectedNests()
		}

		// ── Indexer Status ────────────────────────────────────
		indexerStatus := map[string]interface{}{
			"enabled": false,
		}
		if fi := s.fileIndexer(); fi != nil {
			status := fi.Status()
			indexerStatus = map[string]interface{}{
				"enabled":       true,
				"running":       status.Running,
				"total_files":   status.TotalFiles,
				"indexed_files": status.IndexedFiles,
				"last_scan_at":  status.LastScanAt,
			}
		}

		// ── Devices Count ─────────────────────────────────────
		deviceCount := 0
		if s.InventoryDB != nil {
			devices, err := inventory.ListAllDevices(s.InventoryDB)
			if err == nil {
				deviceCount = len(devices)
			}
		}

		// ── MQTT Status ───────────────────────────────────────
		mqttStatus := map[string]interface{}{
			"enabled":   cfg.MQTT.Enabled,
			"connected": false,
			"buffer":    0,
		}
		if cfg.MQTT.Enabled {
			mqttStatus["connected"] = mqtt.IsConnected()
			mqttStatus["buffer"] = mqtt.BufferLen()
			mqttStatus["stats"] = mqtt.RuntimeStats()
		}

		// ── Notes Summary ─────────────────────────────────────
		notesSummary := map[string]interface{}{
			"total": 0, "open": 0, "done": 0,
		}
		if s.ShortTermMem != nil {
			allNotes, err := s.ShortTermMem.ListNotes("", -1)
			if err == nil {
				open := 0
				done := 0
				for _, n := range allNotes {
					if n.Done {
						done++
					} else {
						open++
					}
				}
				notesSummary = map[string]interface{}{
					"total": len(allNotes),
					"open":  open,
					"done":  done,
				}
			}
		}

		// ── Security Summary ──────────────────────────────────
		securitySummary := map[string]interface{}{
			"vault_keys": 0, "tokens": 0,
		}
		if s.Vault != nil {
			keys, err := s.Vault.ListKeys()
			if err == nil {
				securitySummary["vault_keys"] = len(keys)
			}
		}
		if tm := s.currentTokenManager(); tm != nil {
			securitySummary["tokens"] = tm.Count()
		}

		// ── Context Summary ───────────────────────────────────
		contextSummary := map[string]interface{}{
			"total_chars": 0, "has_summary": false,
		}
		if s.HistoryManager != nil {
			contextSummary["total_chars"] = s.HistoryManager.TotalChars()
			contextSummary["has_summary"] = s.HistoryManager.GetSummary() != ""
		}

		// ── Last Activity ─────────────────────────────────────
		lastActivityHours := float64(-1)
		if s.ShortTermMem != nil {
			h, err := s.ShortTermMem.GetHoursSinceLastUserMessage("")
			if err == nil {
				lastActivityHours = h
			}
		}

		// ── Cheat Sheets Summary ──────────────────────────────
		cheatsheetsSummary := map[string]interface{}{
			"total": 0, "active": 0,
		}
		if s.CheatsheetDB != nil {
			total, active, _, _ := tools.CheatsheetCount(s.CheatsheetDB)
			cheatsheetsSummary["total"] = total
			cheatsheetsSummary["active"] = active
		}

		// ── Tunnel Status ─────────────────────────────────────
		tunnelInfo := map[string]interface{}{}
		_ = json.Unmarshal([]byte(tools.CloudflareTunnelStatus(s.buildTunnelConfig(), s.Registry, s.Logger)), &tunnelInfo)
		if url, ok := tunnelInfo["tunnel_url"].(string); ok {
			tunnelInfo["url"] = url
		}

		// ── Skills Summary ────────────────────────────────────
		skillsSummary := map[string]interface{}{
			"total": 0, "agent": 0, "user": 0, "pending": 0,
		}
		if s.SkillManager != nil {
			total, agentN, userN, pending, err := s.SkillManager.GetStats()
			if err == nil {
				skillsSummary = map[string]interface{}{
					"total": total, "agent": agentN, "user": userN, "pending": pending,
				}
			}
		}

		// ── Daemon Skills Summary ─────────────────────────────
		daemonsSummary := map[string]interface{}{
			"total": 0, "running": 0, "stopped": 0, "error_count": 0, "auto_disabled": 0,
		}
		if s.DaemonSupervisor != nil {
			states := s.DaemonSupervisor.ListDaemons()
			running, stopped, errored, autoDisabled := 0, 0, 0, 0
			for _, st := range states {
				switch string(st.Status) {
				case "running", "starting":
					running++
				case "error":
					errored++
					if st.AutoDisabled {
						autoDisabled++
					}
				case "disabled":
					autoDisabled++
				default:
					stopped++
				}
			}
			daemonsSummary = map[string]interface{}{
				"total":         len(states),
				"running":       running,
				"stopped":       stopped,
				"error_count":   errored,
				"auto_disabled": autoDisabled,
			}
		}

		plannerSummary := buildPlannerOverview(s)
		// Read only local state. Refreshing the dashboard must not start a fleet of probes.
		needsSetup := map[string]bool{
			"network_shares": cfg.NetworkShares.Enabled && !cfg.Runtime.NetworkShares.Usable,
			"bluetooth":      cfg.Bluetooth.Enabled && !cfg.Runtime.Bluetooth.Usable,
			"evomap":         cfg.Evomap.Enabled && !evomapStatusFromConfig(cfg.Evomap).NodeSecretConfigured,
		}
		var cameraAPI map[string]any
		if cfg.Go2RTC.Enabled && s.Go2RTC != nil {
			if usable, checked := s.Go2RTC.LastAPICheck(); checked != "" {
				cameraAPI = map[string]any{"usable": usable, "checked_at": checked}
			}
		}
		var rustFSStatus interface{}
		if s.RustFS != nil {
			rustFSStatus = s.RustFS.Status()
		}
		maintenanceSummary := buildMaintenanceStatusSummary(s, cfg)
		memoryHealth := map[string]interface{}{
			"pending_writes": 0,
			"write_warning":  false,
		}
		if s.ShortTermMem != nil {
			if count, err := s.ShortTermMem.CountPendingMemoryWrites(); err == nil {
				memoryHealth["pending_writes"] = count
				memoryHealth["write_warning"] = count > 0
			}
		}

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"agent":               agentInfo,
			"integrations":        integrations,
			"observed_at":         time.Now().UTC(),
			"needs_setup":         needsSetup,
			"camera_api":          cameraAPI,
			"rustfs":              rustFSStatus,
			"missions":            missionsSummary,
			"invasion":            invasionSummary,
			"indexer":             indexerStatus,
			"devices":             deviceCount,
			"mqtt":                mqttStatus,
			"notes":               notesSummary,
			"security":            securitySummary,
			"context":             contextSummary,
			"last_activity_hours": lastActivityHours,
			"cheatsheets":         cheatsheetsSummary,
			"tunnel":              tunnelInfo,
			"skills":              skillsSummary,
			"daemons":             daemonsSummary,
			"planner":             plannerSummary,
			"maintenance":         maintenanceSummary,
			"memory":              memoryHealth,
			"local_wikipedia":     localWikipedia,
		})
	}
}

// tailFile reads the last N lines from a file efficiently.
func tailFile(path string, n int) ([]string, error) {
	file, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer file.Close()

	// Read all lines (aurago.log is truncated on restart, so it's bounded)
	scanner := bufio.NewScanner(file)
	scanner.Buffer(make([]byte, 0, 256*1024), 256*1024) // 256KB max line
	var allLines []string
	for scanner.Scan() {
		allLines = append(allLines, scanner.Text())
	}
	if err := scanner.Err(); err != nil {
		return nil, err
	}

	// Return last N lines
	if len(allLines) <= n {
		return allLines, nil
	}
	return allLines[len(allLines)-n:], nil
}

// handleDashboardHelperLLM returns Helper-LLM usage and batching metrics for the dashboard.
func handleDashboardHelperLLM(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}

		s.CfgMu.RLock()
		enabled := llm.IsHelperLLMAvailable(s.Cfg)
		s.CfgMu.RUnlock()

		snapshot := agent.SnapshotHelperLLMRuntimeStats()
		if snapshot.Operations == nil {
			snapshot.Operations = map[string]agent.HelperLLMOperationStats{}
		}

		totals := agent.HelperLLMOperationStats{}
		for _, op := range snapshot.Operations {
			totals.Requests += op.Requests
			totals.CacheHits += op.CacheHits
			totals.LLMCalls += op.LLMCalls
			totals.Fallbacks += op.Fallbacks
			totals.BatchedItems += op.BatchedItems
			totals.SavedCalls += op.SavedCalls
		}

		response := map[string]interface{}{
			"enabled":           enabled,
			"updated_at":        nil,
			"totals":            totals,
			"operations":        snapshot.Operations,
			"decision_profiles": s.decisionHub().helperStatus(),
		}
		if !snapshot.UpdatedAt.IsZero() {
			response["updated_at"] = snapshot.UpdatedAt
		}

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(response)
	}
}

// handleDashboardGuardian returns LLM Guardian metrics for the dashboard card.
func handleDashboardGuardian(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}

		s.CfgMu.RLock()
		enabled := s.Cfg.LLMGuardian.Enabled
		level := s.Cfg.LLMGuardian.DefaultLevel
		failSafe := s.Cfg.LLMGuardian.FailSafe
		s.CfgMu.RUnlock()

		response := map[string]interface{}{
			"enabled":   enabled,
			"level":     level,
			"fail_safe": failSafe,
		}

		if guardian := s.currentLLMGuardian(); guardian != nil && guardian.Metrics != nil {
			snap := guardian.Metrics.Snapshot()
			response["metrics"] = snap
		} else {
			response["metrics"] = nil
		}

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(response)
	}
}

// handleDashboardCompression returns output compression statistics for the dashboard.
// GET /api/dashboard/compression
func handleDashboardCompression(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		snap := outputcompress.GetCompressionSnapshot()
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(snap)
	}
}
