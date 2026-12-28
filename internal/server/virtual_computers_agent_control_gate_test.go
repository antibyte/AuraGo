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

	virtualComputersLoadSetupState = func() (virtualComputersSetupState, error) {
		return virtualComputersSetupState{}, nil
	}
	if err := virtualComputersEnforceAgentControlGate(nil, oldCfg, newCfg); err == nil {
		t.Fatal("unverified workspace assets unexpectedly passed activation gate")
	}

	responseStatus := http.StatusOK
	responseBody := ""
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/workspace/capabilities" {
			http.NotFound(w, r)
			return
		}
		w.WriteHeader(responseStatus)
		_, _ = w.Write([]byte(responseBody))
	}))
	defer server.Close()
	newCfg.VirtualComputers.ControlPlane.BoringdURL = server.URL
	virtualComputersLoadSetupState = func() (virtualComputersSetupState, error) {
		return virtualComputersSetupState{
			WorkspaceAssetFingerprint: virtualcomputers.WorkspaceAssetFingerprint(),
			WorkspaceVerifiedAt:       time.Now().UTC(),
		}, nil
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
		t.Run(tc.name, func(t *testing.T) {
			responseStatus, responseBody = tc.status, tc.body
			gateErr := virtualComputersEnforceAgentControlGate(nil, oldCfg, newCfg)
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
