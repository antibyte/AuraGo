package server

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"aurago/internal/config"
	"aurago/internal/virtualcomputers"
)

// virtualComputersEnforceAgentControlGate prevents config from advertising
// workspace tools before a complete setup/repair verified boringd and both
// installed guest templates for the exact embedded asset fingerprint.
func virtualComputersEnforceAgentControlGate(s *Server, oldCfg, newCfg config.Config) error {
	if (oldCfg.VirtualComputers.AgentControl.Enabled || !newCfg.VirtualComputers.AgentControl.Enabled) && (oldCfg.VirtualComputers.AgentControl.NativeAppsEnabled || !newCfg.VirtualComputers.AgentControl.NativeAppsEnabled) {
		return nil
	}
	if newCfg.VirtualComputers.AgentControl.NativeAppsEnabled && !newCfg.VirtualComputers.AgentControl.Enabled {
		return fmt.Errorf("agent control must be enabled before native applications")
	}
	if !newCfg.VirtualComputers.Enabled {
		return fmt.Errorf("virtual_computers must be enabled before agent control")
	}
	if !newCfg.Tools.VirtualComputers.Enabled {
		return fmt.Errorf("tools.virtual_computers must be enabled before agent control")
	}
	if !virtualComputersWorkspaceSetupVerified() {
		return fmt.Errorf("workspace agent setup has not been verified for the current asset fingerprint; run Virtual Computers install/repair first")
	}
	cfg := virtualcomputers.FromAuraConfig(&newCfg)
	if strings.TrimSpace(cfg.BoringdURL) == "" {
		return fmt.Errorf("boringd URL is not configured")
	}
	if err := virtualComputersEnsureControlPlaneAccess(s, cfg); err != nil {
		return workspaceCompatibilityUnverifiedError()
	}
	client, err := virtualcomputers.NewClient(virtualcomputers.ClientConfig{
		BaseURL: cfg.BoringdURL,
		Token:   cfg.BoringToken,
		Timeout: 5 * time.Second,
	})
	if err != nil {
		return workspaceCompatibilityUnverifiedError()
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	status, err := client.WorkspaceCapabilities(ctx)
	if err != nil {
		return workspaceCompatibilityUnverifiedError()
	}
	switch status.CompatibilityState() {
	case virtualcomputers.WorkspaceCompatibilityCurrent:
		return nil
	case virtualcomputers.WorkspaceCompatibilityMismatch:
		return virtualcomputers.WorkspaceRPCError{
			Code:    "workspace_agent_upgrade_required",
			Message: "The control plane reports an incompatible workspace protocol or asset fingerprint. Run Install / Repair before enabling agent control.",
		}
	default:
		return workspaceCompatibilityUnverifiedError()
	}
}

func workspaceCompatibilityUnverifiedError() error {
	return virtualcomputers.WorkspaceRPCError{
		Code:    "workspace_compatibility_unverified",
		Message: "Workspace compatibility could not be verified. Check control-plane availability and try again. A repair need is not confirmed.",
	}
}

func writeVirtualComputersAgentControlGateError(w http.ResponseWriter, err error) {
	status := http.StatusConflict
	code := "workspace_agent_upgrade_required"
	message := err.Error()
	var rpcErr virtualcomputers.WorkspaceRPCError
	if errors.As(err, &rpcErr) {
		if strings.TrimSpace(rpcErr.Code) != "" {
			code = rpcErr.Code
		}
		if strings.TrimSpace(rpcErr.Message) != "" {
			message = rpcErr.Message
		}
		if code == "workspace_compatibility_unverified" {
			status = http.StatusServiceUnavailable
		}
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"status": "error", "code": code, "message": message})
}
