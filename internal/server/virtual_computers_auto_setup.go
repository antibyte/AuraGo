package server

import (
	"context"
	"errors"
	"io"
	"net/http"
	"os"
	"reflect"
	"strings"
	"sync"
	"time"

	"aurago/internal/config"
	"aurago/internal/virtualcomputers"
)

const virtualComputersAutoSetupRetryCooldown = 5 * time.Minute
const virtualComputersAutoSetupMaxRetries = 3

// virtualComputersAutoSetupManualBackoff delays the next automatic attempt when a manual install/repair is running.
const virtualComputersAutoSetupManualBackoff = 30 * time.Second

var (
	virtualComputersAutoSetupNeeded = defaultVirtualComputersAutoSetupNeeded
	virtualComputersAutoSetupRunner = runVirtualComputersAutoSetup
)

type workspaceAssetsProbeState uint8

const (
	workspaceAssetsProbeUnknown workspaceAssetsProbeState = iota
	workspaceAssetsProbeUnverified
	workspaceAssetsProbeCurrent
	workspaceAssetsProbeIncompatible
)

var virtualComputersAutoSetupState = struct {
	sync.Mutex
	running             bool
	retryAfter          time.Time
	generation          uint64
	desiredServer       *Server
	desiredConfig       virtualcomputers.ToolConfig
	cancel              context.CancelFunc
	cancelGeneration    uint64
	consecutiveFailures int
	failuresLoaded      bool
}{}

func loadVirtualComputersAutoSetupFailures() {
	state, err := virtualComputersLoadSetupState()
	if err != nil {
		return
	}
	virtualComputersAutoSetupState.consecutiveFailures = state.ConsecutiveFailures
	virtualComputersAutoSetupState.failuresLoaded = true
}

func saveVirtualComputersAutoSetupFailures() {
	state, _ := virtualComputersLoadSetupState()
	state.ConsecutiveFailures = virtualComputersAutoSetupState.consecutiveFailures
	state.LastFailureAt = time.Now()
	_ = virtualComputersSaveSetupState(state)
}

func virtualComputersTriggerAutoSetup(s *Server, cfg virtualcomputers.ToolConfig) bool {
	return virtualComputersTriggerAutoSetupWithForce(s, cfg, false)
}

func virtualComputersTriggerAutoSetupWithForce(s *Server, cfg virtualcomputers.ToolConfig, force bool) bool {
	enabled := cfg.Enabled && cfg.AutoSetup
	virtualComputersAutoSetupState.Lock()
	configChanged := !reflect.DeepEqual(virtualComputersAutoSetupState.desiredConfig, cfg)
	if !enabled {
		virtualComputersAutoSetupState.generation++
		virtualComputersAutoSetupState.desiredServer = s
		virtualComputersAutoSetupState.desiredConfig = cfg
		virtualComputersAutoSetupState.retryAfter = time.Time{}
		cancel := virtualComputersAutoSetupState.cancel
		virtualComputersAutoSetupState.Unlock()
		if cancel != nil {
			cancel()
		}
		resetVirtualComputersManagementTunnel()
		clearWebhostsCache()
		return false
	}
	if virtualComputersAutoSetupState.running {
		if !configChanged && !force {
			virtualComputersAutoSetupState.Unlock()
			return false
		}
		virtualComputersAutoSetupState.generation++
		virtualComputersAutoSetupState.desiredServer = s
		virtualComputersAutoSetupState.desiredConfig = cfg
		cancel := virtualComputersAutoSetupState.cancel
		virtualComputersAutoSetupState.Unlock()
		if cancel != nil {
			cancel()
		}
		return false
	}
	if !force && !configChanged && time.Now().Before(virtualComputersAutoSetupState.retryAfter) {
		virtualComputersAutoSetupState.Unlock()
		return false
	}
	if !virtualComputersAutoSetupState.failuresLoaded {
		loadVirtualComputersAutoSetupFailures()
	}
	if !force && virtualComputersAutoSetupState.consecutiveFailures >= virtualComputersAutoSetupMaxRetries {
		if s != nil && s.Logger != nil {
			s.Logger.Warn("[VirtualComputers] Auto-setup has failed repeatedly; manual install/repair required")
		}
		virtualComputersAutoSetupState.Unlock()
		return false
	}
	// A manual install/repair owns virtualComputersManualSetup; never start a
	// second install next to it. Probe only, the runner takes the lock itself.
	if !virtualComputersManualSetup.TryLock() {
		virtualComputersAutoSetupState.desiredServer = s
		virtualComputersAutoSetupState.desiredConfig = cfg
		virtualComputersAutoSetupState.retryAfter = time.Now().Add(virtualComputersAutoSetupManualBackoff)
		virtualComputersAutoSetupState.Unlock()
		return false
	}
	virtualComputersManualSetup.Unlock()
	virtualComputersAutoSetupState.generation++
	virtualComputersAutoSetupState.desiredServer = s
	virtualComputersAutoSetupState.desiredConfig = cfg
	virtualComputersAutoSetupState.running = true
	virtualComputersAutoSetupState.Unlock()

	go reconcileVirtualComputersAutoSetup()
	return true
}

func virtualComputersRetryAutoSetupAfterSudoCredentialChange(s *Server) bool {
	cfg := virtualComputersConfigSnapshot(s)
	if !cfg.Enabled || !cfg.AutoSetup || virtualComputersControlPlaneMode(cfg) != virtualcomputers.ControlPlaneLocalHost {
		return false
	}
	virtualComputersAutoSetupState.Lock()
	virtualComputersAutoSetupState.consecutiveFailures = 0
	virtualComputersAutoSetupState.Unlock()
	return virtualComputersTriggerAutoSetupWithForce(s, cfg, true)
}

func reconcileVirtualComputersAutoSetup() {
	for {
		virtualComputersAutoSetupState.Lock()
		generation := virtualComputersAutoSetupState.generation
		s := virtualComputersAutoSetupState.desiredServer
		cfg := virtualComputersAutoSetupState.desiredConfig
		if !cfg.Enabled || !cfg.AutoSetup {
			virtualComputersAutoSetupState.running = false
			virtualComputersAutoSetupState.cancel = nil
			virtualComputersAutoSetupState.cancelGeneration = 0
			virtualComputersAutoSetupState.Unlock()
			return
		}
		ctx, cancel := context.WithTimeout(context.Background(), 90*time.Minute)
		virtualComputersAutoSetupState.cancel = cancel
		virtualComputersAutoSetupState.cancelGeneration = generation
		virtualComputersAutoSetupState.Unlock()

		// Single flight with manual install/repair: skip, never wait, when a
		// manual run holds the shared mutex.
		if !virtualComputersManualSetup.TryLock() {
			cancel()
			virtualComputersAutoSetupState.Lock()
			if virtualComputersAutoSetupState.cancelGeneration == generation {
				virtualComputersAutoSetupState.cancel = nil
				virtualComputersAutoSetupState.cancelGeneration = 0
			}
			virtualComputersAutoSetupState.running = false
			virtualComputersAutoSetupState.retryAfter = time.Now().Add(virtualComputersAutoSetupManualBackoff)
			virtualComputersAutoSetupState.Unlock()
			return
		}
		attempted := virtualComputersAutoSetupNeeded(s, cfg)
		var runErr error
		if attempted {
			virtualComputersBeginSetupRun("auto")
			runErr = virtualComputersAutoSetupRunner(ctx, s, cfg)
			if runErr != nil {
				virtualComputersEndSetupRun("failed", runErr.Error())
			} else {
				virtualComputersEndSetupRun("installed", "Automatic setup completed")
			}
		}
		virtualComputersManualSetup.Unlock()
		cancel()

		virtualComputersAutoSetupState.Lock()
		if virtualComputersAutoSetupState.cancelGeneration == generation {
			virtualComputersAutoSetupState.cancel = nil
			virtualComputersAutoSetupState.cancelGeneration = 0
		}
		if virtualComputersAutoSetupState.generation != generation {
			virtualComputersAutoSetupState.Unlock()
			continue
		}
		virtualComputersAutoSetupState.running = false
		if attempted && runErr != nil {
			virtualComputersAutoSetupState.retryAfter = time.Now().Add(virtualComputersAutoSetupRetryCooldown)
			virtualComputersAutoSetupState.consecutiveFailures++
			saveVirtualComputersAutoSetupFailures()
		} else {
			virtualComputersAutoSetupState.retryAfter = time.Time{}
			if runErr == nil {
				virtualComputersAutoSetupState.consecutiveFailures = 0
				saveVirtualComputersAutoSetupFailures()
			}
		}
		virtualComputersAutoSetupState.Unlock()

		if runErr != nil {
			virtualComputersLogManagementError(s, "automatic setup failed", runErr)
		} else if attempted && s != nil && s.Logger != nil {
			s.Logger.Info("[VirtualComputers] Automatic Boring Computers provisioning completed")
		}
		return
	}
}

func defaultVirtualComputersAutoSetupNeeded(s *Server, cfg virtualcomputers.ToolConfig) bool {
	if cfg.AgentControl.Enabled {
		switch virtualComputersWorkspaceAssetsProbe(cfg) {
		case workspaceAssetsProbeUnverified, workspaceAssetsProbeIncompatible:
			return true
		}
	}
	if virtualComputersEnsureControlPlaneAccess(s, cfg) != nil {
		return true
	}
	if virtualComputersEnsureManagementAccess(s, cfg) != nil {
		return true
	}
	return !virtualComputersManagementRevisionMatches(virtualComputersManagementURL)
}

func virtualComputersWorkspaceAssetsProbe(cfg virtualcomputers.ToolConfig) workspaceAssetsProbeState {
	if !virtualComputersWorkspaceSetupVerified() {
		return workspaceAssetsProbeUnverified
	}
	client, err := virtualcomputers.NewClient(virtualcomputers.ClientConfig{
		BaseURL: cfg.BoringdURL,
		Token:   cfg.BoringToken,
		Timeout: 5 * time.Second,
	})
	if err != nil {
		return workspaceAssetsProbeUnknown
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	status, err := client.WorkspaceCapabilities(ctx)
	if err != nil {
		return workspaceAssetsProbeUnknown
	}
	switch status.CompatibilityState() {
	case virtualcomputers.WorkspaceCompatibilityCurrent:
		return workspaceAssetsProbeCurrent
	case virtualcomputers.WorkspaceCompatibilityMismatch:
		return workspaceAssetsProbeIncompatible
	default:
		return workspaceAssetsProbeUnknown
	}
}

func virtualComputersManagementRevisionMatches(baseURL string) bool {
	client := http.Client{Timeout: 1200 * time.Millisecond}
	resp, err := client.Get(virtualcomputers.ManagementRevisionURL(baseURL))
	if err != nil {
		return false
	}
	defer resp.Body.Close()
	if resp.StatusCode < http.StatusOK || resp.StatusCode >= http.StatusMultipleChoices {
		return false
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 128))
	return err == nil && strings.TrimSpace(string(body)) == virtualcomputers.PinnedUpstreamRevision
}

func runVirtualComputersAutoSetup(ctx context.Context, s *Server, cfg virtualcomputers.ToolConfig) error {
	token, _, err := virtualComputersEnsureBoringToken(s, cfg)
	if err != nil {
		return err
	}
	cfg, err = virtualComputersEnsureGarageSecrets(s, cfg)
	if err != nil {
		return err
	}
	manager, err := virtualComputersSetupManager(s, cfg, token)
	if err != nil {
		return errors.New("prepare automatic setup: " + err.Error())
	}
	manager.InstallOptions = virtualComputersSetupOptions(cfg, token, virtualComputersSetupRequest{})
	if err := virtualComputersClearWorkspaceSetupVerified(); err != nil {
		return errors.New("clear previous workspace verification: " + err.Error())
	}
	status, err := manager.Install(ctx)
	if err != nil {
		return errors.New(manager.RedactInstallLog(err.Error()))
	}
	if !status.Healthy {
		return errors.New(manager.RedactInstallLog(status.Message))
	}
	if !status.WorkspaceAgent.Healthy {
		return errors.New("workspace agent verification did not pass")
	}
	if err := virtualComputersRecordWorkspaceSetupVerified(); err != nil {
		return errors.New("record workspace verification: " + err.Error())
	}
	virtualcomputers.ResetVolumeRetentionCache()
	resetVirtualComputersManagementTunnel()
	clearWebhostsCache()
	return nil
}

func virtualComputersAutoSetupAfterConfigChange(s *Server, oldCfg, newCfg config.Config) {
	if reflect.DeepEqual(oldCfg.VirtualComputers, newCfg.VirtualComputers) {
		return
	}
	virtualComputersTriggerAutoSetup(s, virtualcomputers.FromAuraConfig(&newCfg))
}

func resetVirtualComputersAutoSetupState() {
	virtualComputersAutoSetupState.Lock()
	cancel := virtualComputersAutoSetupState.cancel
	virtualComputersAutoSetupState.running = false
	virtualComputersAutoSetupState.retryAfter = time.Time{}
	virtualComputersAutoSetupState.generation++
	virtualComputersAutoSetupState.desiredServer = nil
	virtualComputersAutoSetupState.desiredConfig = virtualcomputers.ToolConfig{}
	virtualComputersAutoSetupState.cancel = nil
	virtualComputersAutoSetupState.cancelGeneration = 0
	virtualComputersAutoSetupState.consecutiveFailures = 0
	virtualComputersAutoSetupState.failuresLoaded = false
	virtualComputersAutoSetupState.Unlock()
	_ = os.Remove(virtualComputersSetupStatePath)
	if cancel != nil {
		cancel()
	}
}
