package agent

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	"aurago/internal/config"
	"aurago/internal/prompts"
	"aurago/internal/radar"
	"aurago/internal/tools"
)

type stubAgentRadarRuntime struct{}

func (stubAgentRadarRuntime) ListInterfaces(context.Context) ([]radar.InterfaceInfo, radar.DockerNetworkNotice, error) {
	return []radar.InterfaceInfo{{Name: "eth0", IPv4: "192.168.1.5", CIDR: "192.168.1.0/24", IsDefault: true}}, radar.DockerNetworkNotice{NetworkMode: "native"}, nil
}
func (stubAgentRadarRuntime) ListScans(int) ([]radar.ScanListItem, error) { return nil, nil }
func (stubAgentRadarRuntime) GetScan(string) (*radar.ScanRun, error)      { return nil, nil }
func (stubAgentRadarRuntime) LatestScan() (*radar.ScanRun, error)         { return nil, nil }
func (stubAgentRadarRuntime) RunScanSync(context.Context, radar.ScanRequest) (*radar.ScanRun, error) {
	return &radar.ScanRun{ID: "r1", Mode: radar.ScanModeQuick, Subnet: "192.168.1.0/24", Status: radar.StatusCompleted}, nil
}
func (stubAgentRadarRuntime) ProbeHost(_ context.Context, ip string, _ radar.HostProbeOptions) (*radar.HostRecord, error) {
	return &radar.HostRecord{IP: ip, DisplayName: "LabHost", Category: radar.CategoryServer, Reachable: true}, nil
}

func TestNetworkRadarSchemaFlagRoleAndDispatch(t *testing.T) {
	cfg := &config.Config{}
	cfg.VirtualDesktop.Enabled = true
	cfg.VirtualDesktop.Radar.Enabled = true
	cfg.VirtualDesktop.Radar.AgentAccess = true
	if !buildToolFlagsFromConfig(cfg).NetworkRadarEnabled {
		t.Fatal("expected NetworkRadarEnabled true")
	}
	cfg.VirtualDesktop.Radar.AgentAccess = false
	if buildToolFlagsFromConfig(cfg).NetworkRadarEnabled {
		t.Fatal("expected NetworkRadarEnabled false when agent_access=false")
	}
	cfg.VirtualDesktop.Radar.AgentAccess = true

	// Cache key includes network_radar.
	if !strings.Contains(ToolFeatureFlags{NetworkRadarEnabled: true}.Key(), "network_radar") {
		t.Fatal("ToolFeatureFlags.Key missing network_radar")
	}
	if !containsName(collectEnabledTools(&prompts.ContextFlags{NetworkRadarEnabled: true}), "network_radar") {
		t.Fatal("prompt cache key ignores network_radar")
	}

	// Schema hidden when disabled, present when enabled.
	if containsName(toolNames(builtinToolSchemas(ToolFeatureFlags{})), "network_radar") {
		t.Fatal("network_radar exposed when disabled")
	}
	schemas := builtinToolSchemas(ToolFeatureFlags{NetworkRadarEnabled: true})
	if !containsName(toolNames(schemas), "network_radar") {
		t.Fatal("network_radar missing when enabled")
	}

	// A2A peers are refused.
	if msg := a2aRestriction(ToolCall{Action: "network_radar", Operation: "list_devices"}); !strings.Contains(msg, "policy_denied") {
		t.Fatalf("expected A2A denial, got %q", msg)
	}

	// Target mapping.
	desc := DescribeAction(ToolCall{Action: "network_radar", Operation: "list_devices"}, nil)
	if desc.Mutating {
		t.Fatalf("expected network_radar list_devices non-mutating, got %+v", desc)
	}

	// Live dispatch.
	rt := stubAgentRadarRuntime{}
	tools.SetRadarRuntime(rt, func() *config.Config { return cfg })
	defer tools.WithdrawRadarRuntime(rt)

	out := dispatchNetworkRadar(t.Context(), ToolCall{Action: "network_radar", Params: map[string]interface{}{"operation": "interfaces"}}, &DispatchContext{Cfg: cfg})
	var parsed map[string]any
	if err := json.Unmarshal([]byte(out), &parsed); err != nil || parsed["status"] != "ok" {
		t.Fatalf("dispatchNetworkRadar failed: %s (%v)", out, err)
	}
}
