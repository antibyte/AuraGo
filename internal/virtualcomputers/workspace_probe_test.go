package virtualcomputers

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestWorkspaceControlPlaneCompatibilityStateRequiresReportedIdentity(t *testing.T) {
	cases := []struct {
		name   string
		status WorkspaceControlPlaneStatus
		want   WorkspaceCompatibilityState
	}{
		{name: "empty", status: WorkspaceControlPlaneStatus{}, want: WorkspaceCompatibilityUnverified},
		{name: "protocol without fingerprint", status: WorkspaceControlPlaneStatus{ProtocolVersion: WorkspaceProtocolVersion}, want: WorkspaceCompatibilityUnverified},
		{name: "malformed protocol", status: WorkspaceControlPlaneStatus{ProtocolVersion: "older-protocol", AssetFingerprint: strings.Repeat("a", 64)}, want: WorkspaceCompatibilityUnverified},
		{name: "explicit protocol mismatch", status: WorkspaceControlPlaneStatus{ProtocolVersion: "aurago.workspace.v0", AssetFingerprint: strings.Repeat("a", 64)}, want: WorkspaceCompatibilityMismatch},
		{name: "malformed fingerprint", status: WorkspaceControlPlaneStatus{ProtocolVersion: WorkspaceProtocolVersion, AssetFingerprint: "older-fingerprint"}, want: WorkspaceCompatibilityUnverified},
		{name: "explicit fingerprint mismatch", status: WorkspaceControlPlaneStatus{ProtocolVersion: WorkspaceProtocolVersion, AssetFingerprint: strings.Repeat("a", 64)}, want: WorkspaceCompatibilityMismatch},
		{name: "uppercase current fingerprint", status: WorkspaceControlPlaneStatus{ProtocolVersion: WorkspaceProtocolVersion, AssetFingerprint: strings.ToUpper(WorkspaceAssetFingerprint())}, want: WorkspaceCompatibilityCurrent},
		{name: "current", status: WorkspaceControlPlaneStatus{ProtocolVersion: WorkspaceProtocolVersion, AssetFingerprint: WorkspaceAssetFingerprint()}, want: WorkspaceCompatibilityCurrent},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := tc.status.CompatibilityState(); got != tc.want {
				t.Fatalf("CompatibilityState() = %v, want %v", got, tc.want)
			}
		})
	}
}

func TestRequireWorkspaceControlPlaneSeparatesProbeFailureFromMismatch(t *testing.T) {
	cases := []struct {
		name       string
		statusCode int
		body       string
		status     WorkspaceControlPlaneStatus
		wantCode   string
		wantRepair bool
	}{
		{name: "upstream unavailable", statusCode: http.StatusBadGateway, body: `{"error":"opaque synthetic upstream detail"}`, wantCode: "workspace_compatibility_unverified"},
		{name: "incomplete response", statusCode: http.StatusOK, body: `{}`, wantCode: "workspace_compatibility_unverified"},
		{name: "explicit protocol mismatch", statusCode: http.StatusOK, status: WorkspaceControlPlaneStatus{ProtocolVersion: "aurago.workspace.v0", AssetFingerprint: strings.Repeat("a", 64)}, wantCode: "workspace_agent_upgrade_required", wantRepair: true},
		{name: "malformed identity", statusCode: http.StatusOK, status: WorkspaceControlPlaneStatus{ProtocolVersion: WorkspaceProtocolVersion, AssetFingerprint: "older-fingerprint"}, wantCode: "workspace_compatibility_unverified"},
		{name: "explicit fingerprint mismatch", statusCode: http.StatusOK, status: WorkspaceControlPlaneStatus{ProtocolVersion: WorkspaceProtocolVersion, AssetFingerprint: strings.Repeat("a", 64)}, wantCode: "workspace_agent_upgrade_required", wantRepair: true},
		{name: "compatible", statusCode: http.StatusOK, status: WorkspaceControlPlaneStatus{ProtocolVersion: WorkspaceProtocolVersion, AssetFingerprint: WorkspaceAssetFingerprint()}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Path != "/v1/workspace/capabilities" {
					http.NotFound(w, r)
					return
				}
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(tc.statusCode)
				if tc.body != "" {
					_, _ = io.WriteString(w, tc.body)
					return
				}
				_ = json.NewEncoder(w).Encode(tc.status)
			}))
			defer server.Close()
			client, err := NewClient(ClientConfig{BaseURL: server.URL, Timeout: time.Second})
			if err != nil {
				t.Fatal(err)
			}
			err = requireWorkspaceControlPlane(context.Background(), client)
			if tc.wantCode == "" {
				if err != nil {
					t.Fatalf("requireWorkspaceControlPlane() = %v, want success", err)
				}
				return
			}
			var rpc WorkspaceRPCError
			if !errors.As(err, &rpc) || rpc.Code != tc.wantCode {
				t.Fatalf("requireWorkspaceControlPlane() = %v, want code %q", err, tc.wantCode)
			}
			if strings.Contains(err.Error(), "opaque synthetic upstream detail") {
				t.Fatal("probe error exposed the upstream response body")
			}
			gotRepair := strings.Contains(err.Error(), "Install / Repair")
			if gotRepair != tc.wantRepair {
				t.Fatalf("repair guidance = %v, want %v: %v", gotRepair, tc.wantRepair, err)
			}
		})
	}
}

func TestWorkspaceReconcileClassifiesProbeFailureAndRecovery(t *testing.T) {
	var phase atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/workspace/capabilities" {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		switch phase.Load() {
		case 0:
			w.WriteHeader(http.StatusBadGateway)
			_, _ = io.WriteString(w, `{"error":"opaque synthetic upstream detail"}`)
		case 1:
			_ = json.NewEncoder(w).Encode(WorkspaceControlPlaneStatus{ProtocolVersion: WorkspaceProtocolVersion, AssetFingerprint: strings.Repeat("a", 64)})
		default:
			_ = json.NewEncoder(w).Encode(WorkspaceControlPlaneStatus{ProtocolVersion: WorkspaceProtocolVersion, AssetFingerprint: WorkspaceAssetFingerprint()})
		}
	}))
	defer server.Close()
	ledger, err := OpenLedger(filepath.Join(t.TempDir(), "workspace-probe.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer ledger.Close()

	var mu sync.Mutex
	var issues []WorkspaceOperationalIssue
	manager, err := NewWorkspaceManager(ledger, slog.Default(), WorkspaceManagerOptions{
		ClientFactory: func(ToolConfig) (*Client, error) {
			return NewClient(ClientConfig{BaseURL: server.URL, Timeout: time.Second})
		},
		IssueReporter: func(issue WorkspaceOperationalIssue) {
			mu.Lock()
			issues = append(issues, issue)
			mu.Unlock()
		},
		ReconcileInterval: time.Hour,
	})
	if err != nil {
		t.Fatal(err)
	}
	defer manager.Close()

	var rpc WorkspaceRPCError
	if err := manager.Reconcile(context.Background(), ToolConfig{}); !errors.As(err, &rpc) || rpc.Code != "workspace_compatibility_unverified" {
		t.Fatalf("unavailable probe error = %v, want neutral unverified code", err)
	}
	mu.Lock()
	first := append([]WorkspaceOperationalIssue(nil), issues...)
	mu.Unlock()
	if len(first) != 1 || first[0].Kind != "control_plane_probe_unverified" || first[0].Resolved || strings.Contains(first[0].Detail, "opaque synthetic upstream detail") {
		t.Fatalf("unavailable probe notice = %+v", first)
	}

	phase.Store(1)
	if err := manager.Reconcile(context.Background(), ToolConfig{}); !errors.As(err, &rpc) || rpc.Code != "workspace_agent_upgrade_required" {
		t.Fatalf("explicit mismatch error = %v, want confirmed incompatibility", err)
	}
	mu.Lock()
	second := append([]WorkspaceOperationalIssue(nil), issues...)
	mu.Unlock()
	if len(second) != 3 || second[1].Kind != "control_plane_probe_unverified" || !second[1].Resolved || second[2].Kind != "guest_protocol" || second[2].Resolved {
		t.Fatalf("mismatch notices did not resolve probe failure and record incompatibility: %+v", second)
	}

	phase.Store(2)
	if err := manager.Reconcile(context.Background(), ToolConfig{}); err != nil {
		t.Fatalf("compatible recovery = %v", err)
	}
	mu.Lock()
	third := append([]WorkspaceOperationalIssue(nil), issues...)
	mu.Unlock()
	if len(third) != 5 || third[3].Kind != "guest_protocol" || !third[3].Resolved || third[4].Kind != "control_plane_probe_unverified" || !third[4].Resolved {
		t.Fatalf("compatible recovery did not resolve only matching global notices: %+v", third)
	}
}
