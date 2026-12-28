package server

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/virtualcomputers"
)

func TestVirtualComputersAgentControlGateRequiresVerifiedAssets(t *testing.T) {
	originalLoad := virtualComputersLoadSetupState
	defer func() { virtualComputersLoadSetupState = originalLoad }()

	oldCfg := config.Config{}
	newCfg := config.Config{}
	newCfg.VirtualComputers.Enabled = true
	newCfg.Tools.VirtualComputers.Enabled = true
	newCfg.VirtualComputers.AgentControl.Enabled = true
	newCfg.VirtualComputers.ControlPlane.BoringdURL = "http://control-plane.invalid"

	virtualComputersLoadSetupState = func() (virtualComputersSetupState, error) {
		return virtualComputersSetupState{}, nil
	}
	gateErr := virtualComputersEnforceAgentControlGate(nil, oldCfg, newCfg)
	var setupErr virtualcomputers.WorkspaceRPCError
	if !errors.As(gateErr, &setupErr) || setupErr.Code != "control_plane_repair_required" {
		t.Fatalf("unverified install marker error=%v, want control_plane_repair_required", gateErr)
	}
	writer := httptest.NewRecorder()
	writeVirtualComputersAgentControlGateError(writer, gateErr)
	var setupResponse map[string]string
	if err := json.Unmarshal(writer.Body.Bytes(), &setupResponse); err != nil {
		t.Fatal(err)
	}
	if writer.Code != http.StatusServiceUnavailable || setupResponse["code"] != "control_plane_repair_required" {
		t.Fatalf("unverified install marker response status=%d body=%s", writer.Code, writer.Body.String())
	}

	currentBody, err := json.Marshal(virtualcomputers.WorkspaceControlPlaneStatus{
		ProtocolVersion:  virtualcomputers.WorkspaceProtocolVersion,
		AssetFingerprint: virtualcomputers.WorkspaceAssetFingerprint(),
	})
	if err != nil {
		t.Fatal(err)
	}
	mismatchBody, err := json.Marshal(virtualcomputers.WorkspaceControlPlaneStatus{
		ProtocolVersion:  "aurago.workspace.v0",
		AssetFingerprint: strings.Repeat("a", 64),
	})
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		name       string
		status     int
		body       string
		wantCode   string
		wantStatus int
	}{
		{name: "current", status: http.StatusOK, body: string(currentBody)},
		{name: "transient control plane failure", status: http.StatusBadGateway, body: `{"error":"private synthetic control-plane detail"}`, wantCode: "workspace_compatibility_unverified", wantStatus: http.StatusServiceUnavailable},
		{name: "incomplete response", status: http.StatusOK, body: `{}`, wantCode: "workspace_compatibility_unverified", wantStatus: http.StatusServiceUnavailable},
		{name: "confirmed protocol mismatch", status: http.StatusOK, body: string(mismatchBody), wantCode: "workspace_agent_upgrade_required", wantStatus: http.StatusConflict},
	} {
		tc := tc
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Path != "/v1/workspace/capabilities" {
					http.NotFound(w, r)
					return
				}
				w.WriteHeader(tc.status)
				_, _ = w.Write([]byte(tc.body))
			}))
			defer server.Close()

			virtualComputersLoadSetupState = func() (virtualComputersSetupState, error) {
				return virtualComputersSetupState{
					WorkspaceAssetFingerprint: virtualcomputers.WorkspaceAssetFingerprint(),
					WorkspaceVerifiedAt:       time.Now().UTC(),
				}, nil
			}
			cfg := newCfg
			cfg.VirtualComputers.ControlPlane.BoringdURL = server.URL
			gateErr := virtualComputersEnforceAgentControlGate(nil, oldCfg, cfg)
			if tc.wantCode == "" {
				if gateErr != nil {
					t.Fatalf("verified workspace assets rejected: %v", gateErr)
				}
				return
			}
			var rpcErr virtualcomputers.WorkspaceRPCError
			if !errors.As(gateErr, &rpcErr) || rpcErr.Code != tc.wantCode {
				t.Fatalf("gate error=%v, want code %s", gateErr, tc.wantCode)
			}
			writer := httptest.NewRecorder()
			writeVirtualComputersAgentControlGateError(writer, gateErr)
			var result map[string]string
			if err := json.Unmarshal(writer.Body.Bytes(), &result); err != nil {
				t.Fatal(err)
			}
			if writer.Code != tc.wantStatus || result["code"] != tc.wantCode || strings.Contains(writer.Body.String(), "private synthetic control-plane detail") {
				t.Fatalf("gate response status=%d body=%s", writer.Code, writer.Body.String())
			}
			if tc.wantCode == "workspace_compatibility_unverified" && strings.Contains(result["message"], "Install / Repair") {
				t.Fatalf("unverified probe incorrectly recommended repair: %s", result["message"])
			}
		})
	}
}

func TestVirtualComputersAgentControlGateConfigErrorsStayValidationFailures(t *testing.T) {
	originalLoad := virtualComputersLoadSetupState
	defer func() { virtualComputersLoadSetupState = originalLoad }()
	virtualComputersLoadSetupState = func() (virtualComputersSetupState, error) {
		return virtualComputersSetupState{
			WorkspaceAssetFingerprint: virtualcomputers.WorkspaceAssetFingerprint(),
			WorkspaceVerifiedAt:       time.Now().UTC(),
		}, nil
	}

	oldCfg := config.Config{}
	base := config.Config{}
	base.VirtualComputers.Enabled = true
	base.Tools.VirtualComputers.Enabled = true
	base.VirtualComputers.AgentControl.Enabled = true
	for _, tc := range []struct {
		name        string
		configure   func(*config.Config)
		wantMessage string
	}{
		{name: "native apps without agent control", configure: func(cfg *config.Config) {
			cfg.VirtualComputers.AgentControl.Enabled = false
			cfg.VirtualComputers.AgentControl.NativeAppsEnabled = true
		}, wantMessage: "agent control must be enabled before native applications"},
		{name: "virtual computers disabled", configure: func(cfg *config.Config) {
			cfg.VirtualComputers.Enabled = false
		}, wantMessage: "virtual_computers must be enabled before agent control"},
		{name: "virtual computers tool disabled", configure: func(cfg *config.Config) {
			cfg.Tools.VirtualComputers.Enabled = false
		}, wantMessage: "tools.virtual_computers must be enabled before agent control"},
		{name: "control plane URL missing", configure: func(*config.Config) {}, wantMessage: "boringd URL is not configured"},
	} {
		tc := tc
		t.Run(tc.name, func(t *testing.T) {
			cfg := base
			tc.configure(&cfg)
			gateErr := virtualComputersEnforceAgentControlGate(nil, oldCfg, cfg)
			if gateErr == nil || !strings.Contains(gateErr.Error(), tc.wantMessage) {
				t.Fatalf("gate error=%v, want %q", gateErr, tc.wantMessage)
			}
			writer := httptest.NewRecorder()
			writeVirtualComputersAgentControlGateError(writer, gateErr)
			var result map[string]string
			if err := json.Unmarshal(writer.Body.Bytes(), &result); err != nil {
				t.Fatal(err)
			}
			if writer.Code != http.StatusBadRequest || result["status"] != "error" || result["message"] != gateErr.Error() || result["code"] == "workspace_agent_upgrade_required" {
				t.Fatalf("validation response status=%d body=%s", writer.Code, writer.Body.String())
			}
		})
	}
}

func TestVirtualComputersAgentControlGateWriterDoesNotAssumeUpgrade(t *testing.T) {
	for _, tc := range []struct {
		name string
		err  error
	}{
		{name: "plain validation error", err: errors.New("synthetic configuration prerequisite is missing")},
		{name: "unclassified workspace error", err: virtualcomputers.WorkspaceRPCError{Message: "synthetic workspace prerequisite is missing"}},
	} {
		tc := tc
		t.Run(tc.name, func(t *testing.T) {
			writer := httptest.NewRecorder()
			writeVirtualComputersAgentControlGateError(writer, tc.err)
			var result map[string]string
			if err := json.Unmarshal(writer.Body.Bytes(), &result); err != nil {
				t.Fatal(err)
			}
			if writer.Code != http.StatusBadRequest || result["status"] != "error" || result["message"] == "" || result["code"] == "workspace_agent_upgrade_required" {
				t.Fatalf("unclassified error response status=%d body=%s", writer.Code, writer.Body.String())
			}
		})
	}
}
