package server

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"reflect"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"

	"aurago/internal/config"
	"aurago/internal/credentials"
	"aurago/internal/remote"
	"aurago/internal/security"
	"aurago/internal/virtualcomputers"

	"github.com/gorilla/websocket"
	"golang.org/x/crypto/ssh"
)

var virtualComputersWSUpgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool {
		return desktopWSUpgrader.CheckOrigin(r)
	},
}

var virtualComputersTunnel = struct {
	sync.Mutex
	key   string
	close func()
}{}

type virtualComputersSetupRequest struct {
	SkipDesktop bool `json:"skip_desktop"`
}

type virtualComputersSSHExecutor struct {
	Host   string
	Port   int
	User   string
	Secret []byte
}

func (e virtualComputersSSHExecutor) Run(ctx context.Context, command string) (string, error) {
	return remote.ExecuteRemoteCommand(ctx, e.Host, e.Port, e.User, e.Secret, command)
}

func (e virtualComputersSSHExecutor) RunScript(ctx context.Context, script string) (string, error) {
	return remote.ExecuteRemoteScript(ctx, e.Host, e.Port, e.User, e.Secret, script)
}

func registerVirtualComputersRoutes(mux *http.ServeMux, s *Server) {
	mux.HandleFunc(virtualcomputers.ManagementBasePath, handleVirtualComputersManagementRedirect(s))
	mux.HandleFunc(virtualcomputers.ManagementBasePath+"/", handleVirtualComputersManagement(s))
	mux.HandleFunc("/api/virtual-computers/setup/status", handleVirtualComputersSetupStatus(s))
	mux.HandleFunc("/api/virtual-computers/setup/preflight", handleVirtualComputersSetupPreflight(s))
	mux.HandleFunc("/api/virtual-computers/setup/install", handleVirtualComputersSetupInstall(s))
	mux.HandleFunc("/api/virtual-computers/setup/repair", handleVirtualComputersSetupInstall(s))
	mux.HandleFunc("/api/virtual-computers/storage/test", handleVirtualComputersStorageTest(s))
	registerVirtualComputersStorageSwitchRoutes(mux, s)
	mux.HandleFunc("/api/virtual-computers/status", handleVirtualComputersStatus(s))
	mux.HandleFunc("/api/virtual-computers/templates", handleVirtualComputersTemplates(s))
	mux.HandleFunc("/api/virtual-computers/volumes", handleVirtualComputersVolumes(s))
	mux.HandleFunc("/api/virtual-computers/volumes/", handleVirtualComputersVolume(s))
	mux.HandleFunc("/api/virtual-computers/tasks", handleVirtualComputersTasks(s))
	mux.HandleFunc("/api/virtual-computers/tasks/", handleVirtualComputersTask(s))
	mux.HandleFunc("/api/virtual-computers/machines", handleVirtualComputersMachines(s))
	mux.HandleFunc("/api/virtual-computers/machines/", handleVirtualComputersMachine(s))
	registerVirtualWorkspaceRoutes(mux, s)
	// A healthy boringd can still have stale workspace assets. The startup probe
	// schedules repair only when local setup is unverified or a complete response
	// confirms an incompatibility; an unavailable probe never authorizes repair.
	triggerStartupAutoSetupIfNeeded(s)
}

func triggerStartupAutoSetupIfNeeded(s *Server) {
	cfg := virtualComputersConfigSnapshot(s)
	if !cfg.Enabled {
		// Integration off: stop leftover managed Garage without deleting data.
		go virtualComputersStopManagedGarageIfPresent(s, cfg)
		return
	}
	if !cfg.AutoSetup {
		return
	}
	// Keep routine restarts from reinstalling healthy boringd. Check workspace
	// compatibility asynchronously before deciding whether repair is needed.
	if virtualComputersHealthOK(cfg.BoringdURL) {
		if cfg.AgentControl.Enabled {
			go func() {
				probeState := virtualComputersWorkspaceAssetsProbe(cfg)
				if !reflect.DeepEqual(virtualComputersConfigSnapshot(s), cfg) {
					return
				}
				switch probeState {
				case workspaceAssetsProbeUnverified, workspaceAssetsProbeIncompatible:
					if s.Logger != nil {
						s.Logger.Warn("[VirtualComputers] Workspace setup needs verification; scheduling install/repair")
					}
					virtualComputersTriggerAutoSetup(s, cfg)
				case workspaceAssetsProbeUnknown:
					if s.Logger != nil {
						s.Logger.Warn("[VirtualComputers] Workspace compatibility could not be verified; skipping automatic install/repair")
					}
				case workspaceAssetsProbeCurrent:
					if s.Logger != nil {
						s.Logger.Info("[VirtualComputers] boringd and workspace assets are current; skipping startup auto-setup")
					}
					if cfg.AllowVolumes && cfg.Storage.Mode == virtualcomputers.StorageModeManagedGarage {
						virtualComputersReconcileManagedGarage(s, cfg)
					}
				}
			}()
			return
		}
		if s.Logger != nil {
			s.Logger.Info("[VirtualComputers] boringd is already healthy; skipping startup auto-setup")
		}
		if cfg.AllowVolumes && cfg.Storage.Mode == virtualcomputers.StorageModeManagedGarage {
			go virtualComputersReconcileManagedGarage(s, cfg)
		}
		return
	}
	virtualComputersTriggerAutoSetup(s, cfg)
}

// virtualComputersStorageStatusSnapshot is passive: no SSH and no docker lifecycle.
// Runtime health is confirmed only by explicit storage tests or install/repair.
func virtualComputersStorageStatusSnapshot(_ *Server, cfg virtualcomputers.ToolConfig) virtualcomputers.StorageStatus {
	mode := virtualcomputers.NormalizeStorageMode(cfg.Storage.Mode, cfg.Storage.Endpoint)
	st := virtualcomputers.StorageStatus{Mode: mode}
	if !cfg.AllowVolumes {
		st.Message = "volumes disabled"
		return st
	}
	st.Configured = strings.TrimSpace(cfg.S3AccessKeyID) != "" && strings.TrimSpace(cfg.S3SecretKey) != ""
	if mode == virtualcomputers.StorageModeManagedGarage {
		st.Configured = st.Configured && strings.TrimSpace(cfg.GarageRPCSecret) != ""
		// Keep passive status non-blocking: do not run docker/SSH here.
		st.ErrorCode = "runtime_unknown"
		st.Message = "unknown"
		return st
	}
	// external_s3: configured when endpoint + keys present; health not probed passively.
	st.Configured = st.Configured && strings.TrimSpace(cfg.Storage.Endpoint) != ""
	st.Message = "external_s3"
	st.ErrorCode = "runtime_unknown"
	return st
}

func virtualComputersStopManagedGarageIfPresent(s *Server, cfg virtualcomputers.ToolConfig) {
	executor, err := virtualComputersSetupExecutor(s, cfg)
	if err != nil {
		// Missing SSH credentials or unsupported mode: nothing we can stop safely.
		return
	}
	gm := virtualcomputers.GarageManager{
		Executor:   executor,
		InstallDir: cfg.ControlPlane.InstallDir,
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	if _, err := gm.Stop(ctx); err != nil && s != nil && s.Logger != nil {
		s.Logger.Warn("[VirtualComputers] stop managed Garage", "error", err)
	}
}

func virtualComputersReconcileManagedGarage(s *Server, cfg virtualcomputers.ToolConfig) {
	cfg, err := virtualComputersEnsureGarageSecrets(s, cfg)
	if err != nil {
		if s != nil && s.Logger != nil {
			s.Logger.Warn("[VirtualComputers] garage secrets", "error", err)
		}
		return
	}
	executor, err := virtualComputersSetupExecutor(s, cfg)
	if err != nil {
		return
	}
	gm := virtualcomputers.GarageManager{
		Executor:    executor,
		InstallDir:  cfg.ControlPlane.InstallDir,
		AccessKeyID: cfg.S3AccessKeyID,
		SecretKey:   cfg.S3SecretKey,
		RPCSecret:   cfg.GarageRPCSecret,
		Fingerprint: virtualcomputers.StorageIdentityFromConfig(func() config.VirtualComputersConfig {
			if s == nil || s.Cfg == nil {
				return config.VirtualComputersConfig{}
			}
			s.CfgMu.RLock()
			defer s.CfgMu.RUnlock()
			return s.Cfg.VirtualComputers
		}()).Hash(),
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Minute)
	defer cancel()
	if out, err := gm.Ensure(ctx); err != nil && s != nil && s.Logger != nil {
		s.Logger.Warn("[VirtualComputers] reconcile managed Garage failed", "error", err, "out", security.Scrub(out))
	}
}

func handleVirtualComputersSetupStatus(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !requireDesktopPermission(s, w, r, desktopScopeRead) {
			return
		}
		if r.Method != http.MethodGet {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		cfg := virtualComputersConfigSnapshot(s)
		configured := strings.TrimSpace(cfg.BoringdURL) != ""
		controlPlaneHealthy := configured && virtualComputersHealthOK(cfg.BoringdURL)
		managementHealthy := configured && virtualComputersManagementHealthy(s, cfg)
		storageStatus := virtualComputersStorageStatusSnapshot(s, cfg)
		legacyAgentTasksReady := cfg.AllowAgentTasks && strings.TrimSpace(cfg.BoringAnthropicKey) != ""
		workspaceReady := false
		workspaceInstallVerified := virtualComputersWorkspaceSetupVerified()
		workspaceUpgradeRequired := false
		workspaceMessage := "agent control is disabled"
		workspaceIncompatible := false
		setupAtProbe := virtualComputersSetupRunSnapshot()
		if setupAtProbe.Running {
			workspaceMessage = "workspace verification waits for Install / Repair to finish"
		} else if cfg.AgentControl.Enabled {
			workspaceMessage = "workspace compatibility could not be verified"
		}
		if controlPlaneHealthy && !setupAtProbe.Running {
			if client, clientErr := virtualComputersClient(s); clientErr == nil {
				probeCtx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
				workspaceStatus, probeErr := client.WorkspaceCapabilities(probeCtx)
				cancel()
				if probeErr == nil {
					switch workspaceStatus.CompatibilityState() {
					case virtualcomputers.WorkspaceCompatibilityCurrent:
						if workspaceInstallVerified {
							workspaceReady = true
							workspaceMessage = "workspace control plane and installed assets are compatible; live guest status is not checked"
						} else {
							workspaceMessage = "workspace installation for the current assets has not been verified"
						}
					case virtualcomputers.WorkspaceCompatibilityMismatch:
						workspaceIncompatible = true
						workspaceUpgradeRequired = true
						workspaceMessage = "workspace protocol or asset fingerprint is incompatible"
					default:
						workspaceMessage = "workspace compatibility could not be verified"
					}
				}
			}
		}
		volumeRetention := false
		if cfg.AllowVolumes && controlPlaneHealthy {
			if client, clientErr := virtualComputersClient(s); clientErr == nil {
				volumeRetention = virtualComputersVolumeRetention(r.Context(), client)
			}
		}
		setup := virtualComputersSetupRunSnapshot()
		payload := map[string]interface{}{
			"status":               "ok",
			"enabled":              cfg.Enabled,
			"readonly":             cfg.ReadOnly,
			"configured":           configured,
			"auto_setup":           cfg.AutoSetup,
			"sudo_password_stored": virtualComputersSudoPassword(s) != "",
			"provider":             cfg.Provider,
			"control_plane":        cfg.ControlPlane,
			"control_plane_status": virtualcomputers.ComponentStatus{Configured: configured, Healthy: controlPlaneHealthy},
			"management":           virtualcomputers.ComponentStatus{Configured: configured, Healthy: managementHealthy},
			"storage":              storageStatus,
			"tailscale":            virtualComputersTailscaleStatus(s),
			"capabilities": map[string]bool{
				"volumes": cfg.AllowVolumes, "agent_tasks": cfg.AllowAgentTasks,
				"legacy_agent_tasks_ready": legacyAgentTasksReady,
				"publish":                  cfg.AllowPublish, "persistent": cfg.AllowPersistent, "agent_control": cfg.AgentControl.Enabled, "native_apps": cfg.AgentControl.Enabled && cfg.AgentControl.NativeAppsEnabled && !cfg.ReadOnly,
				"internet": cfg.AllowInternet, "volume_retention": volumeRetention,
			},
			"limits":                           virtualComputersLimits(cfg),
			"workspace_protocol":               virtualcomputers.WorkspaceProtocolVersion,
			"workspace_asset_fingerprint":      virtualcomputers.WorkspaceAssetFingerprint(),
			"workspace_ready":                  workspaceReady,
			"workspace_install_verified":       workspaceInstallVerified,
			"workspace_agent_upgrade_required": workspaceUpgradeRequired,
			"workspace_message":                workspaceMessage,
			"setup":                            setup,
			"repair_required":                  cfg.AgentControl.Enabled && !setup.Running && setup == setupAtProbe && workspaceIncompatible,
		}
		for key, value := range virtualComputersSetupMetadata(s, cfg, nil) {
			payload[key] = value
		}
		writeJSON(w, payload)
	}
}

func handleVirtualComputersSetupPreflight(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !requireDesktopPermission(s, w, r, desktopScopeAdmin) {
			return
		}
		if r.Method != http.MethodPost {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		cfg := virtualComputersConfigSnapshot(s)
		if !cfg.AutoSetup {
			jsonError(w, "virtual computer auto-setup is disabled", http.StatusForbidden)
			return
		}
		manager, err := virtualComputersSetupManager(s, cfg, "")
		if err != nil {
			virtualComputersRecordSetupState(s, r, "preflight", "failed")
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Minute)
		defer cancel()
		result, err := manager.Preflight(ctx)
		if err != nil {
			virtualComputersRecordSetupState(s, r, "preflight", "failed")
			jsonError(w, manager.RedactInstallLog(err.Error()), http.StatusBadGateway)
			return
		}
		state := "unsupported"
		if result.Supported {
			state = "supported"
		}
		virtualComputersRecordSetupState(s, r, "preflight", state)
		virtualComputersRecordAction(s, r, "preflight", "setup", "", map[string]interface{}{"supported": result.Supported})
		payload := map[string]interface{}{
			"status":   state,
			"result":   result,
			"message":  virtualComputersSetupMessage(cfg),
			"ssh_host": cfg.ControlPlane.Host,
		}
		for key, value := range virtualComputersSetupMetadata(s, cfg, result.Checks) {
			payload[key] = value
		}
		writeJSON(w, payload)
	}
}

func handleVirtualComputersSetupInstall(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !requireDesktopPermission(s, w, r, desktopScopeAdmin) {
			return
		}
		if r.Method != http.MethodPost {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		cfg := virtualComputersConfigSnapshot(s)
		if !cfg.AutoSetup {
			jsonError(w, "virtual computer auto-setup is disabled", http.StatusForbidden)
			return
		}
		if !virtualComputersManualSetup.TryLock() {
			writeVirtualComputersAPIError(w, "setup_in_progress", "Install / Repair is already running", http.StatusConflict)
			return
		}
		// The install goroutine owns the lock once started; every earlier return releases it here.
		lockHandedOff := false
		defer func() {
			if !lockHandedOff {
				virtualComputersManualSetup.Unlock()
			}
		}()
		if virtualComputersAutoSetupRunning() {
			writeVirtualComputersAPIError(w, "setup_in_progress", "Install / Repair is already running", http.StatusConflict)
			return
		}
		var req virtualComputersSetupRequest
		if err := decodeOptionalJSONRequest(w, r, &req, s); err != nil {
			jsonError(w, "invalid setup request", jsonDecodeStatus(err))
			return
		}
		token, generatedToken, err := virtualComputersEnsureBoringToken(s, cfg)
		if err != nil {
			virtualComputersRecordSetupState(s, r, "install", "failed")
			jsonError(w, err.Error(), http.StatusServiceUnavailable)
			return
		}
		cfg, err = virtualComputersEnsureGarageSecrets(s, cfg)
		if err != nil {
			virtualComputersRecordSetupState(s, r, "install", "failed")
			jsonError(w, err.Error(), http.StatusServiceUnavailable)
			return
		}
		manager, err := virtualComputersSetupManager(s, cfg, token)
		if err != nil {
			virtualComputersRecordSetupState(s, r, "install", "failed")
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}
		manager.InstallOptions = virtualComputersSetupOptions(cfg, token, req)
		if err := virtualComputersClearWorkspaceSetupVerified(); err != nil {
			virtualComputersRecordSetupState(s, r, "install", "failed")
			jsonError(w, "previous workspace verification could not be cleared", http.StatusInternalServerError)
			return
		}
		action := "install"
		if strings.HasSuffix(strings.TrimRight(r.URL.Path, "/"), "/repair") {
			action = "repair"
		}
		// The run outlives the request: closing the page must not kill a 10-25 minute build.
		detached := r.Clone(context.WithoutCancel(r.Context()))
		results := make(chan virtualComputersInstallResult, 1)
		virtualComputersBeginSetupRun(action)
		lockHandedOff = true
		go func() {
			defer virtualComputersManualSetup.Unlock()
			defer func() {
				if rec := recover(); rec != nil {
					virtualComputersEndSetupRun("failed", "Install / Repair stopped unexpectedly")
					results <- virtualComputersInstallResult{status: http.StatusInternalServerError, errMsg: "Install / Repair stopped unexpectedly"}
				}
			}()
			ctx, cancel := context.WithTimeout(context.Background(), 90*time.Minute)
			defer cancel()
			result, state, message := virtualComputersRunManualInstall(ctx, s, detached, cfg, manager, req, generatedToken)
			virtualComputersEndSetupRun(state, message)
			results <- result
		}()
		select {
		case result := <-results:
			if result.payload == nil {
				jsonError(w, result.errMsg, result.status)
				return
			}
			writeJSON(w, result.payload)
		case <-r.Context().Done():
			// The client went away; the install keeps running and its outcome shows in setup/status.
		}
	}
}

type virtualComputersInstallResult struct {
	status  int
	errMsg  string
	payload map[string]interface{}
}

// virtualComputersRunManualInstall performs the install and all bookkeeping. It returns the HTTP
// result plus the final run state and a safe message. It never touches a ResponseWriter.
func virtualComputersRunManualInstall(ctx context.Context, s *Server, r *http.Request, cfg virtualcomputers.ToolConfig, manager virtualcomputers.SetupManager, req virtualComputersSetupRequest, generatedToken bool) (virtualComputersInstallResult, string, string) {
	status, err := virtualComputersSetupInstall(ctx, manager)
	if err != nil {
		virtualComputersRecordSetupState(s, r, "install", "failed")
		virtualComputersRecordAction(s, r, "install_failed", "setup", "", map[string]interface{}{"message": status.Message})
		message := status.Message
		if message == "" {
			message = "Install / Repair failed"
		}
		return virtualComputersInstallResult{status: http.StatusBadGateway, errMsg: message}, "failed", message
	}
	virtualcomputers.ResetVolumeRetentionCache()
	state := "installed"
	if !status.Healthy {
		state = "unhealthy"
	}
	if status.Healthy && status.WorkspaceAgent.Healthy && !req.SkipDesktop {
		if markerErr := virtualComputersRecordWorkspaceSetupVerified(); markerErr != nil {
			virtualComputersRecordSetupState(s, r, "install", "failed")
			msg := "workspace verification succeeded but could not be recorded"
			return virtualComputersInstallResult{status: http.StatusInternalServerError, errMsg: msg}, "failed", msg
		}
	}
	virtualComputersRecordSetupState(s, r, "install", state)
	virtualComputersRecordAction(s, r, "install", "setup", "", map[string]interface{}{"healthy": status.Healthy, "token_generated": generatedToken})
	message := status.Message
	if state == "installed" {
		message = virtualComputersInstalledMessage(cfg)
	} else if message == "" {
		message = "Install / Repair verification failed"
	}
	payload := map[string]interface{}{
		"status":           state,
		"setup":            status,
		"token_configured": true,
		"token_generated":  generatedToken,
		"boringd_url":      cfg.BoringdURL,
		"message":          message,
	}
	for key, value := range virtualComputersSetupMetadata(s, cfg, status.Preflight.Checks) {
		payload[key] = value
	}
	return virtualComputersInstallResult{status: http.StatusOK, payload: payload}, state, message
}

func handleVirtualComputersStorageTest(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !requireDesktopPermission(s, w, r, desktopScopeAdmin) {
			return
		}
		if r.Method != http.MethodPost {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		// The test uses the values typed into the form (draft); keys come from the draft or the vault.
		draft, err := s.draftTestConfig(r)
		if err != nil {
			writeDraftTestConfigError(w, err)
			return
		}
		cfg := virtualcomputers.FromAuraConfig(draft)
		if !cfg.AllowVolumes {
			jsonError(w, "virtual computer volumes are disabled", http.StatusForbidden)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
		defer cancel()
		testCfg := virtualcomputers.StorageTestConfig{
			Endpoint: cfg.Storage.Endpoint, Bucket: cfg.Storage.Bucket, Region: cfg.Storage.Region,
			AccessKeyID: cfg.S3AccessKeyID, SecretKey: cfg.S3SecretKey, UseSSL: cfg.Storage.UseSSL,
		}
		// Managed Garage on ssh_host: open a short-lived local forward to remote 127.0.0.1:3900.
		var cleanup func()
		if cfg.Storage.Mode == virtualcomputers.StorageModeManagedGarage &&
			virtualComputersControlPlaneMode(cfg) == virtualcomputers.ControlPlaneSSHHost {
			// The tunnel logs in with the saved SSH credential, which must not follow a changed control plane.
			if saved := virtualComputersConfigSnapshot(s).ControlPlane; saved.Mode != cfg.ControlPlane.Mode || saved.Host != cfg.ControlPlane.Host ||
				saved.SSHPort != cfg.ControlPlane.SSHPort || saved.CredentialID != cfg.ControlPlane.CredentialID {
				writeVirtualComputersAPIError(w, "storage_unavailable", "The control plane changed: save it before testing the managed storage", http.StatusBadRequest)
				return
			}
			localEP, closer, tunErr := virtualComputersOpenStorageTunnel(s, cfg, "127.0.0.1:3900")
			if tunErr != nil {
				writeVirtualComputersAPIError(w, "storage_unavailable", security.Scrub(tunErr.Error()), http.StatusServiceUnavailable)
				return
			}
			cleanup = closer
			testCfg.Endpoint = localEP
			testCfg.UseSSL = false
		}
		if cleanup != nil {
			defer cleanup()
		}
		err = virtualcomputers.TestStorageConnection(ctx, testCfg)
		if err != nil {
			writeVirtualComputersAPIError(w, "storage_unavailable", security.Scrub(err.Error()), http.StatusServiceUnavailable)
			return
		}
		writeJSON(w, map[string]interface{}{
			"status":  "ok",
			"message": "S3 bucket is reachable",
			"mode":    cfg.Storage.Mode,
		})
	}
}

func handleVirtualComputersStatus(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !requireDesktopPermission(s, w, r, desktopScopeRead) {
			return
		}
		if r.Method != http.MethodGet {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		client, err := virtualComputersClient(s)
		if err != nil {
			jsonError(w, err.Error(), http.StatusServiceUnavailable)
			return
		}
		payload, err := client.Status(r.Context())
		if err != nil {
			writeVirtualComputersError(w, err)
			return
		}
		writeJSON(w, map[string]interface{}{"status": "ok", "boringd": payload, "tailscale": virtualComputersTailscaleStatus(s)})
	}
}

func handleVirtualComputersMachines(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		scope := desktopMethodScope(r.Method)
		if !requireDesktopPermission(s, w, r, scope) {
			return
		}
		client, err := virtualComputersClient(s)
		if err != nil {
			jsonError(w, err.Error(), http.StatusServiceUnavailable)
			return
		}
		switch r.Method {
		case http.MethodGet:
			virtualComputersMachineList(s, w, r, client)
		case http.MethodPost:
			if !virtualComputersMutationAllowed(s, w) {
				return
			}
			virtualComputersMachineLaunch(s, w, r, client)
		default:
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
		}
	}
}

func handleVirtualComputersMachine(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		machineID, tail := splitVirtualComputerMachinePath(r.URL.Path)
		if machineID == "" {
			jsonError(w, "machine id is required", http.StatusBadRequest)
			return
		}
		if strings.HasPrefix(tail, "web/") {
			handleVirtualComputerPreviewProxy(s, machineID, strings.TrimPrefix(tail, "web/")).ServeHTTP(w, r)
			return
		}
		if virtualComputersIsWSChannel(tail) {
			handleVirtualComputerWSProxy(s, machineID, strings.Trim(tail, "/")).ServeHTTP(w, r)
			return
		}

		scope := desktopMethodScope(r.Method)
		if !requireDesktopPermission(s, w, r, scope) {
			return
		}
		client, err := virtualComputersClient(s)
		if err != nil {
			jsonError(w, err.Error(), http.StatusServiceUnavailable)
			return
		}

		switch strings.Trim(tail, "/") {
		case "":
			switch r.Method {
			case http.MethodGet:
				machine, err := client.GetMachine(r.Context(), machineID)
				if err != nil {
					writeVirtualComputersError(w, err)
					return
				}
				writeJSON(w, map[string]interface{}{"status": "ok", "machine": machine})
			case http.MethodPatch:
				virtualComputersMachineRename(s, w, r, machineID)
			case http.MethodDelete:
				virtualComputersMachineDestroy(s, w, r, machineID, client)
			default:
				jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			}
		case "extend":
			if r.Method != http.MethodPost {
				jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
				return
			}
			virtualComputersMachineExtend(s, w, r, machineID, client)
		case "assign-agent":
			virtualComputersMachineAssignAgent(s, w, r, machineID)
		case "fork":
			if r.Method != http.MethodPost {
				jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
				return
			}
			if !virtualComputersMutationAllowed(s, w) {
				return
			}
			var req struct {
				Count      int  `json:"count"`
				TTLSeconds *int `json:"ttl_seconds"`
			}
			if err := decodeVirtualComputersJSON(w, r, &req); err != nil && err != io.EOF {
				jsonError(w, "Invalid JSON body", http.StatusBadRequest)
				return
			}
			if req.TTLSeconds != nil {
				writeVirtualComputersAPIError(w, "invalid_argument", "fork ttl_seconds is not supported by boringd", http.StatusBadRequest)
				return
			}
			if req.Count == 0 {
				req.Count = 1
			}
			cfg := virtualComputersConfigSnapshot(s)
			if req.Count < 1 || req.Count > virtualComputersMaxForks(cfg) {
				writeVirtualComputersAPIError(w, "invalid_argument", "count must be within the configured fork limit", http.StatusBadRequest)
				return
			}
			machines, err := client.ForkMachines(r.Context(), machineID, req.Count)
			if err != nil {
				writeVirtualComputersError(w, err)
				return
			}
			for _, machine := range machines {
				virtualComputersUpsertMachine(s, r, machine)
			}
			virtualComputersRecordAction(s, r, "fork", "machine", machineID, map[string]interface{}{"count": len(machines)})
			payload := map[string]interface{}{"status": "ok", "machines": machines}
			if len(machines) == 1 {
				payload["machine"] = machines[0]
			}
			writeJSON(w, payload)
		case "exec":
			if r.Method != http.MethodPost {
				jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
				return
			}
			if !virtualComputersMutationAllowed(s, w) {
				return
			}
			var body struct {
				Command string        `json:"command"`
				Args    []interface{} `json:"args"`
				Timeout int           `json:"timeout_seconds"`
			}
			if err := decodeVirtualComputersJSON(w, r, &body); err != nil {
				jsonError(w, "Invalid JSON body", http.StatusBadRequest)
				return
			}
			if len(body.Args) > 0 {
				writeVirtualComputersAPIError(w, "invalid_argument", "exec.args is not supported by boringd; include arguments in command", http.StatusBadRequest)
				return
			}
			req := virtualcomputers.ExecRequest{Command: body.Command, Timeout: body.Timeout}
			result, err := client.Exec(r.Context(), machineID, req)
			if err != nil {
				writeVirtualComputersError(w, err)
				return
			}
			virtualComputersRecordAction(s, r, "exec", "machine", machineID, nil)
			writeJSON(w, map[string]interface{}{"status": "ok", "result": result})
		case "screenshot":
			if r.Method != http.MethodGet {
				jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
				return
			}
			shot, err := client.Screenshot(r.Context(), machineID)
			if err != nil {
				writeVirtualComputersError(w, err)
				return
			}
			writeJSON(w, map[string]interface{}{"status": "ok", "screenshot": shot})
		case "upload":
			if r.Method != http.MethodPost {
				jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
				return
			}
			if !virtualComputersMutationAllowed(s, w) {
				return
			}
			var req struct {
				Filename      string `json:"filename"`
				Content       string `json:"content"`
				ContentBase64 string `json:"content_base64"`
			}
			if err := decodeVirtualComputersJSON(w, r, &req); err != nil {
				jsonError(w, "Invalid JSON body", http.StatusBadRequest)
				return
			}
			content := []byte(req.Content)
			if req.ContentBase64 != "" {
				decoded, err := base64.StdEncoding.DecodeString(req.ContentBase64)
				if err != nil {
					jsonError(w, "Invalid base64 content", http.StatusBadRequest)
					return
				}
				content = decoded
			}
			payload, err := client.Upload(r.Context(), machineID, req.Filename, content)
			if err != nil {
				writeVirtualComputersError(w, err)
				return
			}
			virtualComputersRecordAction(s, r, "upload", "machine", machineID, map[string]interface{}{"filename": req.Filename})
			writeJSON(w, map[string]interface{}{"status": "ok", "result": payload})
		case "download":
			if r.Method != http.MethodGet {
				jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
				return
			}
			virtualComputersMachineDownload(s, w, r, machineID, client)
		case "publish":
			if r.Method != http.MethodPost {
				jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
				return
			}
			cfg := virtualComputersConfigSnapshot(s)
			if !cfg.AllowPublish {
				jsonError(w, "publishing virtual computers is disabled", http.StatusForbidden)
				return
			}
			if !virtualComputersMutationAllowed(s, w) {
				return
			}
			var req struct {
				Name string `json:"name"`
			}
			if err := decodeVirtualComputersJSON(w, r, &req); err != nil {
				jsonError(w, "Invalid JSON body", http.StatusBadRequest)
				return
			}
			payload, err := client.Publish(r.Context(), machineID, req.Name)
			if err != nil {
				writeVirtualComputersError(w, err)
				return
			}
			virtualComputersRecordAction(s, r, "publish", "machine", machineID, nil)
			writeJSON(w, map[string]interface{}{"status": "ok", "result": payload})
		case "save":
			if r.Method != http.MethodPost {
				jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
				return
			}
			if !virtualComputersMutationAllowed(s, w) {
				return
			}
			cfg := virtualComputersConfigSnapshot(s)
			if !cfg.AllowVolumes {
				jsonError(w, "virtual computer volumes are disabled", http.StatusForbidden)
				return
			}
			var req struct {
				VolumeID string `json:"volume_id"`
			}
			if err := decodeVirtualComputersJSON(w, r, &req); err != nil {
				jsonError(w, "Invalid JSON body", http.StatusBadRequest)
				return
			}
			virtualComputersSaveMachine(s, w, r, machineID, req.VolumeID, client)
		default:
			jsonError(w, "Not found", http.StatusNotFound)
		}
	}
}

func handleVirtualComputersTemplates(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !requireDesktopPermission(s, w, r, desktopScopeRead) {
			return
		}
		if r.Method != http.MethodGet {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		client, err := virtualComputersClient(s)
		if err != nil {
			jsonError(w, err.Error(), http.StatusServiceUnavailable)
			return
		}
		templates, err := client.ListTemplates(r.Context())
		if err != nil {
			writeVirtualComputersError(w, err)
			return
		}
		virtualComputersSyncTemplates(s, r, templates)
		writeJSON(w, map[string]interface{}{"status": "ok", "templates": templates})
	}
}

func handleVirtualComputersVolumes(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !requireDesktopPermission(s, w, r, desktopMethodScope(r.Method)) {
			return
		}
		cfg := virtualComputersConfigSnapshot(s)
		if !cfg.AllowVolumes {
			jsonError(w, "virtual computer volumes are disabled", http.StatusForbidden)
			return
		}
		client, err := virtualComputersClient(s)
		if err != nil {
			jsonError(w, err.Error(), http.StatusServiceUnavailable)
			return
		}
		switch r.Method {
		case http.MethodGet:
			virtualComputersVolumeList(s, w, r, client)
		case http.MethodPost:
			virtualComputersVolumeCreate(s, w, r, cfg, client)
		default:
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
		}
	}
}

func handleVirtualComputersVolume(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !requireDesktopPermission(s, w, r, desktopMethodScope(r.Method)) {
			return
		}
		cfg := virtualComputersConfigSnapshot(s)
		if !cfg.AllowVolumes {
			jsonError(w, "virtual computer volumes are disabled", http.StatusForbidden)
			return
		}
		volumeID := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/virtual-computers/volumes/"), "/")
		if volumeID == "" {
			writeVirtualComputersAPIError(w, "invalid_argument", "volume id is required", http.StatusBadRequest)
			return
		}
		client, err := virtualComputersClient(s)
		if err != nil {
			jsonError(w, err.Error(), http.StatusServiceUnavailable)
			return
		}
		switch r.Method {
		case http.MethodGet:
			virtualComputersVolumeGet(s, w, r, volumeID, client)
		case http.MethodPatch:
			virtualComputersVolumePatch(s, w, r, cfg, volumeID, client)
		case http.MethodDelete:
			virtualComputersVolumeDelete(s, w, r, volumeID, client)
		default:
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
		}
	}
}

func handleVirtualComputersTasks(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !requireDesktopPermission(s, w, r, desktopMethodScope(r.Method)) {
			return
		}
		manager := virtualcomputers.DefaultTaskManager()
		if manager == nil {
			writeVirtualComputersAPIError(w, "storage_unavailable", "virtual computer task manager is unavailable", http.StatusServiceUnavailable)
			return
		}
		switch r.Method {
		case http.MethodGet:
			limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
			tasks, err := manager.ListTasks(r.URL.Query().Get("machine_id"), limit)
			if err != nil {
				writeVirtualComputersAPIError(w, "storage_unavailable", err.Error(), http.StatusServiceUnavailable)
				return
			}
			writeJSON(w, map[string]interface{}{"status": "ok", "tasks": tasks})
		case http.MethodPost:
			cfg := virtualComputersConfigSnapshot(s)
			if !virtualComputersMutationAllowed(s, w) {
				return
			}
			if !cfg.AllowAgentTasks {
				jsonError(w, "virtual computer agent tasks are disabled", http.StatusForbidden)
				return
			}
			if strings.TrimSpace(cfg.BoringAnthropicKey) == "" {
				writeVirtualComputersAPIError(w, "provider_unavailable", "select a configured native Anthropic API provider (api.anthropic.com) in Virtual Computers settings and run Install / Repair", http.StatusServiceUnavailable)
				return
			}
			var req struct {
				MachineID   string `json:"machine_id"`
				Kind        string `json:"kind"`
				Instruction string `json:"instruction"`
			}
			if err := decodeVirtualComputersJSON(w, r, &req); err != nil {
				jsonError(w, "Invalid JSON body", http.StatusBadRequest)
				return
			}
			client, err := virtualComputersClient(s)
			if err != nil {
				jsonError(w, err.Error(), http.StatusServiceUnavailable)
				return
			}
			owner, release, err := s.beginDesktopBackgroundRun(time.Hour)
			if err != nil {
				writeDesktopPolicyError(w, "desktop_readonly", "The desktop action was revoked.")
				return
			}
			task, done, err := manager.SubmitContext(owner, client, req.MachineID, req.Kind, req.Instruction)
			if err == nil {
				go func() { <-done; release() }()
			} else {
				release()
			}
			if err != nil {
				writeVirtualComputersAPIError(w, "invalid_argument", err.Error(), http.StatusBadRequest)
				return
			}
			virtualComputersRecordAction(s, r, "run_agent_task", "task", task.ID, map[string]interface{}{"machine_id": task.MachineID, "kind": task.Kind})
			writeJSON(w, map[string]interface{}{"task_id": task.ID, "status": task.Status})
		default:
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
		}
	}
}

func handleVirtualComputersTask(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !requireDesktopPermission(s, w, r, desktopMethodScope(r.Method)) {
			return
		}
		manager := virtualcomputers.DefaultTaskManager()
		if manager == nil {
			writeVirtualComputersAPIError(w, "storage_unavailable", "virtual computer task manager is unavailable", http.StatusServiceUnavailable)
			return
		}
		taskID := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/virtual-computers/tasks/"), "/")
		switch r.Method {
		case http.MethodGet:
			task, ok := manager.GetTask(taskID)
			if !ok {
				writeVirtualComputersAPIError(w, "not_found", "agent task was not found", http.StatusNotFound)
				return
			}
			writeJSON(w, map[string]interface{}{"status": "ok", "task": task})
		case http.MethodDelete:
			if !manager.CancelTask(taskID) {
				writeVirtualComputersAPIError(w, "not_found", "running agent task was not found", http.StatusNotFound)
				return
			}
			virtualComputersRecordAction(s, r, "cancel_agent_task", "task", taskID, nil)
			writeJSON(w, map[string]interface{}{"status": "ok"})
		default:
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
		}
	}
}

// virtualComputerPreviewPath is the address of the page that a guest shows on port.
func virtualComputerPreviewPath(machineID string, port int) string {
	return "/api/virtual-computers/machines/" + url.PathEscape(machineID) + "/web/" + strconv.Itoa(port) + "/"
}

func handleVirtualComputerPreviewProxy(s *Server, machineID, tail string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		scope := desktopMethodScope(r.Method)
		operation := desktopMethodOperation(r.Method)
		if websocket.IsWebSocketUpgrade(r) && (r.Method == http.MethodGet || r.Method == http.MethodHead) {
			scope = desktopScopeWrite
			operation = desktopExecute
		}
		if !requireDesktopOperation(s, w, r, scope, operation) {
			return
		}
		portPart, suffix, ok := strings.Cut(tail, "/")
		if !ok {
			suffix = ""
		}
		port, err := strconv.Atoi(portPart)
		if err != nil {
			jsonError(w, "invalid preview port", http.StatusBadRequest)
			return
		}
		cfg := virtualComputersConfigSnapshot(s)
		if operation != desktopRead && cfg.ReadOnly {
			jsonError(w, "virtual computers are read-only", http.StatusForbidden)
			return
		}
		client, err := virtualComputersClient(s)
		if err != nil {
			jsonError(w, err.Error(), http.StatusServiceUnavailable)
			return
		}
		target, err := client.PreviewTargetURL(machineID, port, suffix)
		if err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}
		if serveIsolatedVMPreviewLaunch(s, w, r, machineID, port, suffix) {
			return
		}
		if !virtualComputerPreviewProxyAllowed(s, r, scope, operation) {
			writeDesktopPolicyError(w, "desktop_permission_revoked", "Virtual computer preview access was revoked.")
			return
		}
		virtualComputersSetExposure(s, r, virtualcomputers.ExposureRecord{
			MachineID: machineID,
			Channel:   "web:" + strconv.Itoa(port),
			URL:       r.URL.Path,
			Active:    true,
		})
		proxy := &httputil.ReverseProxy{
			Director: func(req *http.Request) {
				req.URL.Scheme = target.Scheme
				req.URL.Host = target.Host
				req.URL.Path = target.Path
				query := req.URL.RawQuery
				req.URL.RawQuery = target.RawQuery
				if query != "" {
					if req.URL.RawQuery != "" {
						req.URL.RawQuery += "&"
					}
					req.URL.RawQuery += query
				}
				req.Host = target.Host
				// The legacy boringd web route is unauthenticated and forwards headers
				// to the guest. Remove AuraGo credentials but preserve guest login state.
				cookies := req.Cookies()
				req.Header.Del("Cookie")
				for _, cookie := range cookies {
					if !reservedPreviewCookie(cookie.Name) {
						req.AddCookie(cookie)
					}
				}
				if rawToken, bearer := bearerCredential(req.Header.Get("Authorization")); bearer && rawToken != "" {
					if tm := s.currentTokenManager(); tm != nil {
						if _, valid := tm.Validate(rawToken, ""); valid {
							req.Header.Del("Authorization")
						}
					}
				}
				req.Header.Del(agodeskDevTokenHeader)
				req.Header.Del("X-Internal-Token")
				req.Header.Del("X-Internal-FollowUp")
				req.Header.Del("Proxy-Authorization")
			},
			ModifyResponse: func(resp *http.Response) error {
				cookies := resp.Header.Values("Set-Cookie")
				resp.Header.Del("Set-Cookie")
				for _, value := range cookies {
					name, _, _ := strings.Cut(value, "=")
					if !reservedPreviewCookie(strings.TrimSpace(name)) {
						resp.Header.Add("Set-Cookie", value)
					}
				}
				// The page shares the origin of AuraGo, so the browser does not tell who opens it.
				leavePreview(r, resp, previewRequestOrigin(r), virtualComputerPreviewPath(machineID, port), s.ConfigSnapshot().Server.UILanguage)
				return nil
			},
			ErrorHandler: func(w http.ResponseWriter, r *http.Request, err error) {
				jsonError(w, err.Error(), http.StatusBadGateway)
			},
		}
		proxyCtx, cancel := context.WithCancel(r.Context())
		defer cancel()
		proxyRequest := r.WithContext(proxyCtx)
		monitorDone := make(chan struct{})
		go func() {
			defer close(monitorDone)
			ticker := time.NewTicker(250 * time.Millisecond)
			defer ticker.Stop()
			for {
				select {
				case <-proxyCtx.Done():
					return
				case <-ticker.C:
					if !virtualComputerPreviewProxyAllowed(s, r, scope, operation) {
						cancel()
						return
					}
				}
			}
		}()
		proxy.ServeHTTP(w, proxyRequest)
		cancel()
		<-monitorDone
	}
}

func virtualComputerPreviewProxyAllowed(s *Server, r *http.Request, scope string, operation desktopOperation) bool {
	if !desktopWSAuthorizationValid(s, r, scope) {
		return false
	}
	cfg := virtualComputersConfigSnapshot(s)
	if !cfg.Enabled || (operation != desktopRead && cfg.ReadOnly) {
		return false
	}
	if operation != desktopRead {
		s.CfgMu.RLock()
		readOnly := s.Cfg == nil || s.Cfg.VirtualDesktop.ReadOnly
		s.CfgMu.RUnlock()
		if readOnly {
			return false
		}
	}
	return true
}

func handleVirtualComputerWSProxy(s *Server, machineID, channel string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		scope := desktopScopeRead
		operation := desktopRead
		if channel == "tty" || channel == "vnc" || channel == "agent" || channel == "shell-agent" {
			scope = desktopScopeWrite
			operation = desktopExecute
		}
		if !requireDesktopOperation(s, w, r, scope, operation) {
			return
		}
		if channel == "tty" || channel == "vnc" || channel == "agent" || channel == "shell-agent" {
			cfg := virtualComputersConfigSnapshot(s)
			if cfg.ReadOnly {
				jsonError(w, "virtual computers are read-only", http.StatusForbidden)
				return
			}
			if (channel == "agent" || channel == "shell-agent") && !cfg.AllowAgentTasks {
				jsonError(w, "virtual computer agent tasks are disabled", http.StatusForbidden)
				return
			}
		}
		client, err := virtualComputersClient(s)
		if err != nil {
			jsonError(w, err.Error(), http.StatusServiceUnavailable)
			return
		}
		upstreamURL, header, err := client.WebSocketURL(machineID, channel, r.URL.Query().Get("goal"))
		if err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}
		virtualComputersSetExposure(s, r, virtualcomputers.ExposureRecord{
			MachineID: machineID,
			Channel:   channel,
			URL:       r.URL.Path,
			Active:    true,
		})
		upstream, _, err := websocket.DefaultDialer.DialContext(r.Context(), upstreamURL, header)
		if err != nil {
			jsonError(w, err.Error(), http.StatusBadGateway)
			return
		}
		if r.Context().Err() != nil {
			_ = upstream.Close()
			return
		}
		if !virtualComputerWSAllowed(s, r, channel) {
			_ = upstream.Close()
			jsonError(w, "Virtual computer WebSocket access was revoked", http.StatusForbidden)
			return
		}
		downstream, err := virtualComputersWSUpgrader.Upgrade(w, r, nil)
		if err != nil {
			_ = upstream.Close()
			return
		}
		proxyCtx, cancel := context.WithCancel(r.Context())
		var closeOnce sync.Once
		closeBoth := func() {
			closeOnce.Do(func() {
				cancel()
				_ = downstream.Close()
				_ = upstream.Close()
			})
		}
		stopContextClose := context.AfterFunc(proxyCtx, closeBoth)
		defer func() {
			closeBoth()
			stopContextClose()
		}()

		var copies sync.WaitGroup
		copies.Add(2)
		go func() {
			defer copies.Done()
			copyVirtualComputerWS(upstream, downstream)
			closeBoth()
		}()
		go func() {
			defer copies.Done()
			copyVirtualComputerWS(downstream, upstream)
			closeBoth()
		}()
		policyDone := make(chan struct{})
		go func() {
			defer close(policyDone)
			ticker := time.NewTicker(250 * time.Millisecond)
			defer ticker.Stop()
			for {
				select {
				case <-proxyCtx.Done():
					return
				case <-ticker.C:
					if !virtualComputerWSAllowed(s, r, channel) {
						closeBoth()
						return
					}
				}
			}
		}()

		copies.Wait()
		closeBoth()
		<-policyDone
	}
}

func virtualComputerWSAllowed(s *Server, r *http.Request, channel string) bool {
	scope := desktopScopeRead
	writes := channel == "tty" || channel == "vnc" || channel == "agent" || channel == "shell-agent"
	if writes {
		scope = desktopScopeWrite
	}
	if !desktopWSAuthorizationValid(s, r, scope) {
		return false
	}
	cfg := virtualComputersConfigSnapshot(s)
	if !cfg.Enabled || (writes && cfg.ReadOnly) || ((channel == "agent" || channel == "shell-agent") && !cfg.AllowAgentTasks) {
		return false
	}
	if writes {
		s.CfgMu.RLock()
		readonly := s.Cfg == nil || s.Cfg.VirtualDesktop.ReadOnly
		s.CfgMu.RUnlock()
		if readonly {
			return false
		}
	}
	return true
}

func copyVirtualComputerWS(dst, src *websocket.Conn) {
	for {
		messageType, data, err := src.ReadMessage()
		if err != nil {
			return
		}
		if err := dst.WriteMessage(messageType, data); err != nil {
			return
		}
	}
}

func virtualComputersClient(s *Server) (*virtualcomputers.Client, error) {
	cfg := virtualComputersConfigSnapshot(s)
	if !cfg.Enabled {
		return nil, fmt.Errorf("virtual computers are disabled")
	}
	if strings.TrimSpace(cfg.BoringdURL) == "" {
		return nil, fmt.Errorf("boringd URL is not configured")
	}
	if err := virtualComputersEnsureControlPlaneAccess(s, cfg); err != nil {
		return nil, err
	}
	return virtualcomputers.NewClient(virtualcomputers.ClientConfig{
		BaseURL: cfg.BoringdURL,
		Token:   cfg.BoringToken,
		Timeout: 30 * time.Second,
	})
}

func writeVirtualComputersError(w http.ResponseWriter, err error) {
	classified := virtualcomputers.ClassifyError(err)
	writeVirtualComputersAPIError(w, classified.Code, classified.Message, classified.HTTPStatus)
}

func writeVirtualComputersAPIError(w http.ResponseWriter, code, message string, status int) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"status": "error", "code": code, "error": message})
}

func virtualComputersEnsureControlPlaneAccess(s *Server, cfg virtualcomputers.ToolConfig) error {
	mode := virtualComputersControlPlaneMode(cfg)
	if mode == virtualcomputers.ControlPlaneLocalHost {
		if strings.TrimSpace(cfg.BoringdURL) == "" {
			return nil
		}
		if !virtualComputersHealthOK(cfg.BoringdURL) {
			return fmt.Errorf("local boringd is not reachable at %s; run Virtual Computers setup install or repair", cfg.BoringdURL)
		}
		return nil
	}
	if mode != virtualcomputers.ControlPlaneSSHHost {
		return nil
	}
	if strings.TrimSpace(cfg.ControlPlane.Host) == "" && strings.TrimSpace(cfg.ControlPlane.CredentialID) == "" {
		return nil
	}
	localAddr, ok := virtualComputersLoopbackListenAddr(cfg.BoringdURL)
	if !ok {
		return nil
	}
	if virtualComputersHealthOK(cfg.BoringdURL) {
		return nil
	}
	executor, err := virtualComputersSSHSetupExecutor(s, cfg)
	if err != nil {
		return fmt.Errorf("virtual computer SSH tunnel setup failed: %w", err)
	}
	key := fmt.Sprintf("%s:%d>%s", executor.Host, executor.Port, localAddr)

	virtualComputersTunnel.Lock()
	defer virtualComputersTunnel.Unlock()
	if virtualComputersTunnel.key == key && virtualComputersTunnel.close != nil {
		if virtualComputersHealthOK(cfg.BoringdURL) {
			return nil
		}
		virtualComputersTunnel.close()
		virtualComputersTunnel.key = ""
		virtualComputersTunnel.close = nil
	}
	if virtualComputersTunnel.close != nil {
		virtualComputersTunnel.close()
		virtualComputersTunnel.key = ""
		virtualComputersTunnel.close = nil
	}
	closeFn, err := startVirtualComputersSSHTunnel(executor, localAddr, localAddr, s)
	if err != nil {
		return fmt.Errorf("start virtual computer SSH tunnel: %w", err)
	}
	virtualComputersTunnel.key = key
	virtualComputersTunnel.close = closeFn
	return nil
}

func virtualComputersLoopbackListenAddr(rawURL string) (string, bool) {
	parsed, err := url.Parse(strings.TrimSpace(rawURL))
	if err != nil || parsed.Scheme == "" || parsed.Host == "" {
		return "", false
	}
	host := strings.ToLower(parsed.Hostname())
	switch host {
	case "localhost", "127.0.0.1":
		host = "127.0.0.1"
	case "::1":
	default:
		return "", false
	}
	port := parsed.Port()
	if port == "" {
		switch parsed.Scheme {
		case "http":
			port = "80"
		case "https":
			port = "443"
		default:
			return "", false
		}
	}
	return net.JoinHostPort(host, port), true
}

func virtualComputersHealthOK(baseURL string) bool {
	parsed, err := url.Parse(strings.TrimRight(strings.TrimSpace(baseURL), "/") + "/healthz")
	if err != nil {
		return false
	}
	client := http.Client{Timeout: 1200 * time.Millisecond}
	resp, err := client.Get(parsed.String())
	if err != nil {
		return false
	}
	defer resp.Body.Close()
	return resp.StatusCode >= 200 && resp.StatusCode < 300
}

func startVirtualComputersSSHTunnel(executor virtualComputersSSHExecutor, localAddr, remoteAddr string, s *Server) (func(), error) {
	sshCfg, err := remote.GetSSHConfig(executor.User, executor.Secret)
	if err != nil {
		return nil, err
	}
	address := fmt.Sprintf("%s:%d", executor.Host, executor.Port)
	sshCfg.HostKeyAlgorithms = remote.HostKeyAlgorithms(sshCfg.HostKeyCallback, address)
	client, err := ssh.Dial("tcp", address, sshCfg)
	if err != nil {
		return nil, err
	}
	listener, err := net.Listen("tcp", localAddr)
	if err != nil {
		client.Close()
		return nil, err
	}
	var once sync.Once
	closeFn := func() {
		once.Do(func() {
			_ = listener.Close()
			_ = client.Close()
		})
	}
	go serveVirtualComputersSSHTunnel(listener, client, remoteAddr, s)
	return closeFn, nil
}

func serveVirtualComputersSSHTunnel(listener net.Listener, client *ssh.Client, remoteAddr string, s *Server) {
	for {
		localConn, err := listener.Accept()
		if err != nil {
			return
		}
		go proxyVirtualComputersTunnelConn(localConn, client, remoteAddr, s)
	}
}

func proxyVirtualComputersTunnelConn(localConn net.Conn, client *ssh.Client, remoteAddr string, s *Server) {
	remoteConn, err := client.Dial("tcp", remoteAddr)
	if err != nil {
		if s != nil && s.Logger != nil {
			s.Logger.Warn("[VirtualComputers] SSH tunnel dial failed", "error", err)
		}
		_ = localConn.Close()
		return
	}
	done := make(chan struct{}, 2)
	go func() {
		_, _ = io.Copy(remoteConn, localConn)
		_ = remoteConn.Close()
		_ = localConn.Close()
		done <- struct{}{}
	}()
	go func() {
		_, _ = io.Copy(localConn, remoteConn)
		_ = remoteConn.Close()
		_ = localConn.Close()
		done <- struct{}{}
	}()
	<-done
}

func virtualComputersConfigSnapshot(s *Server) virtualcomputers.ToolConfig {
	if s == nil || s.Cfg == nil {
		return virtualcomputers.ToolConfig{}
	}
	s.CfgMu.RLock()
	cfgCopy := *s.Cfg
	s.CfgMu.RUnlock()
	return virtualcomputers.FromAuraConfig(&cfgCopy)
}

func virtualComputersMutationAllowed(s *Server, w http.ResponseWriter) bool {
	cfg := virtualComputersConfigSnapshot(s)
	if cfg.ReadOnly {
		jsonError(w, "virtual computers are read-only", http.StatusForbidden)
		return false
	}
	return true
}

func virtualComputersTailscaleStatus(s *Server) map[string]interface{} {
	out := map[string]interface{}{
		"enabled":    false,
		"serve_http": false,
		"path":       "/virtual-computers",
	}
	if s == nil || s.Cfg == nil {
		return out
	}
	s.CfgMu.RLock()
	tsnetCfg := s.Cfg.Tailscale.TsNet
	out["enabled"] = tsnetCfg.Enabled
	out["serve_http"] = tsnetCfg.ServeHTTP
	out["host"] = tsnetCfg.Hostname
	if tsnetCfg.Enabled && tsnetCfg.ServeHTTP && strings.TrimSpace(tsnetCfg.Hostname) != "" {
		out["url"] = "https://" + strings.TrimSpace(tsnetCfg.Hostname) + "/virtual-computers"
	}
	s.CfgMu.RUnlock()
	return out
}

func virtualComputersControlPlaneMode(cfg virtualcomputers.ToolConfig) string {
	mode := strings.ToLower(strings.TrimSpace(cfg.ControlPlane.Mode))
	if mode == "" {
		return virtualcomputers.ControlPlaneSSHHost
	}
	return mode
}

func virtualComputersSetupMessage(cfg virtualcomputers.ToolConfig) string {
	if virtualComputersControlPlaneMode(cfg) == virtualcomputers.ControlPlaneLocalHost {
		return "Local boring-computers setup requires Ubuntu/Linux with /dev/kvm, systemd, and root or passwordless sudo."
	}
	return "boring-computers setup requires Ubuntu with /dev/kvm and x86_64/amd64 or arm64/aarch64."
}

func virtualComputersInstalledMessage(cfg virtualcomputers.ToolConfig) string {
	boringdURL := strings.TrimSpace(cfg.BoringdURL)
	if boringdURL == "" {
		boringdURL = strings.TrimSpace(cfg.ControlPlane.BoringdURL)
	}
	if boringdURL == "" {
		boringdURL = config.DefaultVirtualComputersBoringdURL
	}
	if virtualComputersControlPlaneMode(cfg) == virtualcomputers.ControlPlaneLocalHost {
		return "boringd is installed locally at " + boringdURL + "; AuraGo keeps the token server-side."
	}
	return "boringd is installed at " + boringdURL + " through the control-plane connection; AuraGo keeps the token server-side."
}

func virtualComputersSetupMetadata(s *Server, cfg virtualcomputers.ToolConfig, checks map[string]string) map[string]interface{} {
	mode := virtualComputersControlPlaneMode(cfg)
	if len(checks) == 0 && mode == virtualcomputers.ControlPlaneLocalHost {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		if out, err := (virtualcomputers.LocalCommandExecutor{}).Preflight(ctx); err == nil {
			checks = virtualcomputers.ParsePreflightOutput(out).Checks
		}
	}
	hostOS := strings.ToLower(strings.TrimSpace(checks["HOST_OS"]))
	arch := strings.TrimSpace(checks["ARCH"])
	if mode == virtualcomputers.ControlPlaneLocalHost {
		if hostOS == "" {
			hostOS = runtime.GOOS
		}
		if arch == "" {
			arch = runtime.GOARCH
		}
	}
	hasSudoOrRoot := virtualComputersCheckBool(s, mode, checks, "HAS_SUDO_OR_ROOT")
	if mode == virtualcomputers.ControlPlaneLocalHost && virtualComputersSudoPassword(s) != "" {
		if available, ok := hasSudoOrRoot.(bool); ok && !available {
			hasSudoOrRoot = nil
		}
	}
	return map[string]interface{}{
		"mode":              mode,
		"host_os":           hostOS,
		"arch":              arch,
		"running_in_docker": virtualComputersCheckBool(s, mode, checks, "RUNNING_IN_DOCKER"),
		"has_kvm":           virtualComputersCheckBool(s, mode, checks, "HAS_KVM"),
		"has_systemd":       virtualComputersCheckBool(s, mode, checks, "HAS_SYSTEMD"),
		"has_sudo_or_root":  hasSudoOrRoot,
	}
}

func virtualComputersCheckBool(s *Server, mode string, checks map[string]string, key string) interface{} {
	if value, ok := checks[key]; ok && strings.TrimSpace(value) != "" {
		return value == "1"
	}
	if key == "RUNNING_IN_DOCKER" && mode == virtualcomputers.ControlPlaneLocalHost && s != nil && s.Cfg != nil {
		s.CfgMu.RLock()
		defer s.CfgMu.RUnlock()
		return s.Cfg.Runtime.IsDocker
	}
	return nil
}

func virtualComputersIsWSChannel(tail string) bool {
	switch strings.Trim(tail, "/") {
	case "tty", "vnc", "agent", "shell-agent":
		return true
	default:
		return false
	}
}

func splitVirtualComputerMachinePath(path string) (string, string) {
	rest := strings.TrimPrefix(path, "/api/virtual-computers/machines/")
	rest = strings.TrimPrefix(rest, "/")
	if rest == "" {
		return "", ""
	}
	machineID, tail, _ := strings.Cut(rest, "/")
	return machineID, tail
}

func virtualComputersLedger(s *Server) (*virtualcomputers.Ledger, bool, error) {
	if s == nil || s.Cfg == nil {
		return nil, false, nil
	}
	if s.VirtualComputersDB != nil {
		return s.VirtualComputersDB, false, nil
	}
	s.CfgMu.RLock()
	path := s.Cfg.SQLite.VirtualComputersPath
	s.CfgMu.RUnlock()
	if strings.TrimSpace(path) == "" {
		return nil, false, nil
	}
	ledger, err := virtualcomputers.OpenLedger(path)
	return ledger, ledger != nil, err
}

func virtualComputersWithLedger(s *Server, r *http.Request, fn func(*virtualcomputers.Ledger) error) {
	if fn == nil {
		return
	}
	ledger, owned, err := virtualComputersLedger(s)
	if err != nil {
		virtualComputersLogLedgerError(s, err)
		return
	}
	if ledger == nil {
		return
	}
	if owned {
		defer ledger.Close()
	}
	if err := fn(ledger); err != nil {
		virtualComputersLogLedgerError(s, err)
	}
}

func virtualComputersLogLedgerError(s *Server, err error) {
	if err == nil || s == nil || s.Logger == nil {
		return
	}
	s.Logger.Warn("[VirtualComputers] ledger update failed", "error", err)
}

func virtualComputersSetupManager(s *Server, cfg virtualcomputers.ToolConfig, token string) (virtualcomputers.SetupManager, error) {
	executor, err := virtualComputersSetupExecutor(s, cfg)
	if err != nil {
		return virtualcomputers.SetupManager{}, err
	}
	sudoPassword := ""
	if virtualComputersControlPlaneMode(cfg) == virtualcomputers.ControlPlaneLocalHost {
		if localExecutor, ok := executor.(virtualcomputers.LocalCommandExecutor); ok {
			sudoPassword = localExecutor.SudoPassword
		}
	}
	return virtualcomputers.SetupManager{
		Executor:       executor,
		Token:          token,
		SudoPassword:   sudoPassword,
		InstallOptions: virtualComputersSetupOptions(cfg, token, virtualComputersSetupRequest{}),
	}, nil
}

func virtualComputersSudoPassword(s *Server) string {
	if s == nil || s.Vault == nil {
		return ""
	}
	password, err := s.Vault.ReadSecret("sudo_password")
	if err != nil || strings.TrimSpace(password) == "" {
		return ""
	}
	return password
}

func virtualComputersSetupOptions(cfg virtualcomputers.ToolConfig, token string, req virtualComputersSetupRequest) virtualcomputers.SetupInstallOptions {
	boringdURL := strings.TrimSpace(cfg.BoringdURL)
	if boringdURL == "" {
		boringdURL = strings.TrimSpace(cfg.ControlPlane.BoringdURL)
	}
	mode := virtualcomputers.NormalizeStorageMode(cfg.Storage.Mode, cfg.Storage.Endpoint)
	projectGarage := mode == virtualcomputers.StorageModeManagedGarage && cfg.AllowVolumes
	s3Endpoint, s3Bucket, s3Region, s3UseSSL := cfg.Storage.Endpoint, cfg.Storage.Bucket, cfg.Storage.Region, cfg.Storage.UseSSL
	if mode == virtualcomputers.StorageModeManagedGarage {
		// Always project fixed managed coordinates into boringd.env (never user YAML leftovers).
		s3Endpoint = config.ManagedGarageEndpoint
		s3Bucket = config.ManagedGarageBucket
		s3Region = config.ManagedGarageRegion
		s3UseSSL = false
	}
	return virtualcomputers.SetupInstallOptions{
		InstallDir:          cfg.ControlPlane.InstallDir,
		BoringdURL:          boringdURL,
		Token:               token,
		AnthropicKey:        cfg.BoringAnthropicKey,
		OpenRouterKey:       cfg.BoringOpenRouterKey,
		StorageMode:         mode,
		S3AccessKeyID:       cfg.S3AccessKeyID,
		S3SecretKey:         cfg.S3SecretKey,
		S3Endpoint:          s3Endpoint,
		S3Bucket:            s3Bucket,
		S3Region:            s3Region,
		S3UseSSL:            s3UseSSL,
		GarageRPCSecret:     cfg.GarageRPCSecret,
		ControlPlaneMode:    cfg.ControlPlane.Mode,
		ControlPlaneHost:    cfg.ControlPlane.Host,
		MaxRunningMachines:  cfg.MaxRunningMachines,
		MaxForks:            cfg.MaxForks,
		AllowInternet:       cfg.AllowInternet,
		AllowPersistent:     cfg.AllowPersistent,
		AllowPublish:        cfg.AllowPublish,
		AllowVolumes:        cfg.AllowVolumes,
		SkipDesktop:         req.SkipDesktop,
		VerifyWorkspace:     true,
		ProjectGarage:       projectGarage,
		VolumeQuotaMB:       cfg.VolumeQuota(),
		VolumeMaxTTLSeconds: cfg.VolumeMaxTTL(),
	}
}

// virtualComputersOpenStorageTunnel opens a temporary local TCP listener forwarded to remoteAddr
// on the control-plane SSH host. Returns local endpoint host:port and a cleanup func.
func virtualComputersOpenStorageTunnel(s *Server, cfg virtualcomputers.ToolConfig, remoteAddr string) (string, func(), error) {
	exec, err := virtualComputersSSHSetupExecutor(s, cfg)
	if err != nil {
		return "", nil, err
	}
	sshCfg, err := remote.GetSSHConfig(exec.User, exec.Secret)
	if err != nil {
		return "", nil, err
	}
	address := fmt.Sprintf("%s:%d", exec.Host, exec.Port)
	sshCfg.HostKeyAlgorithms = remote.HostKeyAlgorithms(sshCfg.HostKeyCallback, address)
	client, err := ssh.Dial("tcp", address, sshCfg)
	if err != nil {
		return "", nil, fmt.Errorf("ssh dial for storage tunnel: %w", err)
	}
	// Bind once and keep the listener — do not close/rebind (TOCTOU on ephemeral ports).
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		_ = client.Close()
		return "", nil, fmt.Errorf("listen local storage tunnel: %w", err)
	}
	localAddr := listener.Addr().String()
	var once sync.Once
	closeFn := func() {
		once.Do(func() {
			_ = listener.Close()
			_ = client.Close()
		})
	}
	go serveVirtualComputersSSHTunnel(listener, client, remoteAddr, s)
	return localAddr, closeFn, nil
}

// virtualComputersEnsureGarageSecrets generates and vault-stores managed Garage secrets when missing.
func virtualComputersEnsureGarageSecrets(s *Server, cfg virtualcomputers.ToolConfig) (virtualcomputers.ToolConfig, error) {
	mode := virtualcomputers.NormalizeStorageMode(cfg.Storage.Mode, cfg.Storage.Endpoint)
	if mode != virtualcomputers.StorageModeManagedGarage || !cfg.AllowVolumes {
		return cfg, nil
	}
	if strings.TrimSpace(cfg.S3AccessKeyID) != "" && strings.TrimSpace(cfg.S3SecretKey) != "" && strings.TrimSpace(cfg.GarageRPCSecret) != "" {
		return cfg, nil
	}
	if s == nil || s.Vault == nil {
		return cfg, fmt.Errorf("vault is required to create managed Garage credentials")
	}
	ak, sk, rpc := cfg.S3AccessKeyID, cfg.S3SecretKey, cfg.GarageRPCSecret
	if strings.TrimSpace(ak) == "" || strings.TrimSpace(sk) == "" || strings.TrimSpace(rpc) == "" {
		genAK, genSK, genRPC, err := virtualcomputers.GenerateGarageSecrets()
		if err != nil {
			return cfg, err
		}
		if strings.TrimSpace(ak) == "" {
			ak = genAK
		}
		if strings.TrimSpace(sk) == "" {
			sk = genSK
		}
		if strings.TrimSpace(rpc) == "" {
			rpc = genRPC
		}
	}
	if err := s.Vault.WriteSecret("virtual_computers_garage_access_key_id", ak); err != nil {
		return cfg, fmt.Errorf("store garage access key: %w", err)
	}
	if err := s.Vault.WriteSecret("virtual_computers_garage_secret_key", sk); err != nil {
		return cfg, fmt.Errorf("store garage secret key: %w", err)
	}
	if err := s.Vault.WriteSecret("virtual_computers_garage_rpc_secret", rpc); err != nil {
		return cfg, fmt.Errorf("store garage rpc secret: %w", err)
	}
	security.RegisterSensitive(ak)
	security.RegisterSensitive(sk)
	security.RegisterSensitive(rpc)
	s.CfgMu.Lock()
	if s.Cfg != nil {
		newCfg := *s.Cfg
		newCfg.VirtualComputers.GarageAccessKeyID = ak
		newCfg.VirtualComputers.GarageSecretKey = sk
		newCfg.VirtualComputers.GarageRPCSecret = rpc
		s.replaceConfigSnapshot(&newCfg)
	}
	s.CfgMu.Unlock()
	cfg.S3AccessKeyID = ak
	cfg.S3SecretKey = sk
	cfg.GarageRPCSecret = rpc
	return cfg, nil
}

func virtualComputersSetupExecutor(s *Server, cfg virtualcomputers.ToolConfig) (virtualcomputers.CommandExecutor, error) {
	switch virtualComputersControlPlaneMode(cfg) {
	case virtualcomputers.ControlPlaneLocalHost:
		return virtualcomputers.LocalCommandExecutor{SudoPassword: virtualComputersSudoPassword(s)}, nil
	case virtualcomputers.ControlPlaneSSHHost:
		return virtualComputersSSHSetupExecutor(s, cfg)
	default:
		return nil, fmt.Errorf("unsupported virtual computer control-plane mode %q", cfg.ControlPlane.Mode)
	}
}

func virtualComputersSSHSetupExecutor(s *Server, cfg virtualcomputers.ToolConfig) (virtualComputersSSHExecutor, error) {
	cp := cfg.ControlPlane
	port := cp.SSHPort
	if port <= 0 {
		port = 22
	}
	if strings.TrimSpace(cp.CredentialID) != "" {
		return virtualComputersSetupExecutorFromCredential(s, cp.CredentialID, cp.Host, port)
	}

	user, host, parsedPort := parseVirtualComputersSSHTarget(cp.Host, port)
	if host == "" {
		return virtualComputersSSHExecutor{}, fmt.Errorf("virtual computer control-plane host is required")
	}
	if user == "" {
		user = "root"
	}
	secret := strings.TrimSpace(safeConfigSSHSecret(s))
	if secret == "" && s != nil && s.Vault != nil {
		secret, _ = s.Vault.ReadSecret("virtual_computers_ssh_secret")
	}
	if strings.TrimSpace(secret) == "" {
		return virtualComputersSSHExecutor{}, fmt.Errorf("virtual computer SSH secret is missing; store virtual_computers_ssh_secret in the vault or select an SSH credential")
	}
	return virtualComputersSSHExecutor{Host: host, Port: parsedPort, User: user, Secret: []byte(secret)}, nil
}

func virtualComputersSetupExecutorFromCredential(s *Server, credentialID, fallbackHost string, fallbackPort int) (virtualComputersSSHExecutor, error) {
	if s == nil || s.InventoryDB == nil {
		return virtualComputersSSHExecutor{}, fmt.Errorf("inventory database is not available for SSH credential lookup")
	}
	if s.Vault == nil {
		return virtualComputersSSHExecutor{}, fmt.Errorf("vault is not available for SSH credential lookup")
	}
	cred, err := credentials.GetByID(s.InventoryDB, strings.TrimSpace(credentialID))
	if err != nil {
		return virtualComputersSSHExecutor{}, fmt.Errorf("load SSH credential: %w", err)
	}
	if cred.Type != "" && !strings.EqualFold(cred.Type, "ssh") {
		return virtualComputersSSHExecutor{}, fmt.Errorf("credential %q is type %q, not ssh", cred.Name, cred.Type)
	}
	user := strings.TrimSpace(cred.Username)
	host := strings.TrimSpace(cred.Host)
	if host == "" {
		host = strings.TrimSpace(fallbackHost)
	}
	parsedUser, parsedHost, parsedPort := parseVirtualComputersSSHTarget(host, fallbackPort)
	if parsedUser != "" {
		user = parsedUser
	}
	if parsedHost != "" {
		host = parsedHost
	}
	if user == "" {
		user = "root"
	}
	secretID := strings.TrimSpace(cred.CertificateVaultID)
	if secretID == "" {
		secretID = strings.TrimSpace(cred.PasswordVaultID)
	}
	if secretID == "" {
		return virtualComputersSSHExecutor{}, fmt.Errorf("credential %q has no SSH password or private key stored in the vault", cred.Name)
	}
	secret, err := s.Vault.ReadSecret(secretID)
	if err != nil {
		return virtualComputersSSHExecutor{}, fmt.Errorf("read SSH credential secret: %w", err)
	}
	if strings.TrimSpace(host) == "" {
		return virtualComputersSSHExecutor{}, fmt.Errorf("virtual computer SSH credential has no host")
	}
	return virtualComputersSSHExecutor{Host: host, Port: parsedPort, User: user, Secret: []byte(secret)}, nil
}

func parseVirtualComputersSSHTarget(target string, defaultPort int) (user, host string, port int) {
	port = defaultPort
	if port <= 0 {
		port = 22
	}
	target = strings.TrimSpace(target)
	if target == "" {
		return "", "", port
	}
	if before, after, ok := strings.Cut(target, "@"); ok {
		user = strings.TrimSpace(before)
		target = strings.TrimSpace(after)
	}
	if h, p, err := net.SplitHostPort(target); err == nil {
		host = strings.Trim(h, "[]")
		if parsed, parseErr := strconv.Atoi(p); parseErr == nil && parsed > 0 {
			port = parsed
		}
		return user, host, port
	}
	if strings.Count(target, ":") == 1 {
		if h, p, ok := strings.Cut(target, ":"); ok {
			if parsed, err := strconv.Atoi(p); err == nil && parsed > 0 {
				return user, strings.TrimSpace(h), parsed
			}
		}
	}
	return user, strings.Trim(target, "[]"), port
}

func safeConfigSSHSecret(s *Server) string {
	if s == nil || s.Cfg == nil {
		return ""
	}
	s.CfgMu.RLock()
	defer s.CfgMu.RUnlock()
	return s.Cfg.VirtualComputers.ControlPlane.SSHSecret
}

func virtualComputersEnsureBoringToken(s *Server, cfg virtualcomputers.ToolConfig) (string, bool, error) {
	if token := strings.TrimSpace(cfg.BoringToken); token != "" {
		return token, false, nil
	}
	if s == nil || s.Vault == nil {
		return "", false, fmt.Errorf("vault is required to create the boringd token")
	}
	raw, err := GenerateRandomHex(32)
	if err != nil {
		return "", false, fmt.Errorf("generate boringd token: %w", err)
	}
	token := "boring_" + raw
	if err := s.Vault.WriteSecret("virtual_computers_boring_token", token); err != nil {
		return "", false, fmt.Errorf("store boringd token in vault: %w", err)
	}
	s.CfgMu.Lock()
	if s.Cfg != nil {
		newCfg := *s.Cfg
		newCfg.VirtualComputers.BoringToken = token
		s.replaceConfigSnapshot(&newCfg)
	}
	s.CfgMu.Unlock()
	return token, true, nil
}

func virtualComputersActor(r *http.Request) string {
	if r == nil {
		return "server"
	}
	if _, isBearer := bearerCredential(r.Header.Get("Authorization")); isBearer {
		return "desktop_token"
	}
	return "ui"
}

func virtualComputersRecordSetupState(s *Server, r *http.Request, key, value string) {
	virtualComputersWithLedger(s, r, func(ledger *virtualcomputers.Ledger) error {
		return ledger.SetSetupState(r.Context(), key, value)
	})
}

func virtualComputersRecordAction(s *Server, r *http.Request, action, targetType, targetID string, metadata map[string]interface{}) {
	virtualComputersWithLedger(s, r, func(ledger *virtualcomputers.Ledger) error {
		return ledger.RecordAction(r.Context(), virtualcomputers.ActionRecord{
			Actor:      virtualComputersActor(r),
			Action:     action,
			TargetType: targetType,
			TargetID:   targetID,
			Metadata:   metadata,
		})
	})
}

func virtualComputersUpsertMachine(s *Server, r *http.Request, machine virtualcomputers.Machine) {
	virtualComputersWithLedger(s, r, func(ledger *virtualcomputers.Ledger) error {
		return ledger.UpsertMachine(r.Context(), machine)
	})
}

func virtualComputersDeleteMachine(s *Server, r *http.Request, machineID string) {
	virtualComputersWithLedger(s, r, func(ledger *virtualcomputers.Ledger) error {
		return ledger.DeleteMachine(r.Context(), machineID)
	})
}

func virtualComputersSyncMachines(s *Server, r *http.Request, machines []virtualcomputers.Machine) {
	virtualComputersWithLedger(s, r, func(ledger *virtualcomputers.Ledger) error {
		for _, machine := range machines {
			if err := ledger.UpsertMachine(r.Context(), machine); err != nil {
				return err
			}
		}
		return nil
	})
}

func virtualComputersSyncTemplates(s *Server, r *http.Request, templates []virtualcomputers.Template) {
	virtualComputersWithLedger(s, r, func(ledger *virtualcomputers.Ledger) error {
		for _, template := range templates {
			if err := ledger.UpsertTemplate(r.Context(), template); err != nil {
				return err
			}
		}
		return nil
	})
}

func virtualComputersUpsertVolume(s *Server, r *http.Request, volume virtualcomputers.Volume) {
	virtualComputersWithLedger(s, r, func(ledger *virtualcomputers.Ledger) error {
		return ledger.UpsertVolume(r.Context(), volume)
	})
}

func virtualComputersSyncVolumes(s *Server, r *http.Request, volumes []virtualcomputers.Volume) {
	virtualComputersWithLedger(s, r, func(ledger *virtualcomputers.Ledger) error {
		for _, volume := range volumes {
			if err := ledger.UpsertVolume(r.Context(), volume); err != nil {
				return err
			}
		}
		return nil
	})
}

func virtualComputersSetExposure(s *Server, r *http.Request, exposure virtualcomputers.ExposureRecord) {
	virtualComputersWithLedger(s, r, func(ledger *virtualcomputers.Ledger) error {
		return ledger.SetExposure(r.Context(), exposure)
	})
}

func decodeVirtualComputersJSON(w http.ResponseWriter, r *http.Request, dst interface{}) error {
	r.Body = http.MaxBytesReader(w, r.Body, desktopMediumJSONBodyLimit)
	return json.NewDecoder(r.Body).Decode(dst)
}
