package server

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/inventory"
	"aurago/internal/radar"
	"gopkg.in/yaml.v3"
)

func radarTestServer(t *testing.T) (*Server, *http.ServeMux) {
	t.Helper()
	cfg := &config.Config{}
	cfg.Directories.DataDir = t.TempDir()
	cfg.Server.Host = "127.0.0.1"
	cfg.VirtualDesktop.Enabled = true
	cfg.VirtualDesktop.Radar.Enabled = true
	cfg.VirtualDesktop.Radar.AgentAccess = true
	invDB, err := inventory.InitDB(filepath.Join(t.TempDir(), "inventory.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = invDB.Close() })
	s := &Server{Cfg: cfg, InventoryDB: invDB}
	s.startRadar()
	t.Cleanup(s.closeRadar)
	mux := http.NewServeMux()
	registerRadarRoutes(mux, s)
	return s, mux
}

func radarTestReq(mux http.Handler, method, path, peer, origin, body string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, "http://localhost"+radarAPI+path, strings.NewReader(body))
	req.RemoteAddr = peer
	if origin != "" {
		req.Header.Set("Origin", origin)
	}
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	return rec
}

func TestRadarRoutesSecurityReadOnlyAndMeta(t *testing.T) {
	s, mux := radarTestServer(t)
	local := "127.0.0.1:4321"

	// Remote auth-off browser rejected.
	if rec := radarTestReq(mux, "GET", "/state", "203.0.113.5:4321", "", ""); rec.Code != http.StatusForbidden {
		t.Fatalf("remote auth-off GET /state = %d, want 403", rec.Code)
	}

	// Localhost state returns 200.
	stateRec := radarTestReq(mux, "GET", "/state", local, "", "")
	if stateRec.Code != http.StatusOK {
		t.Fatalf("GET /state = %d (%s)", stateRec.Code, stateRec.Body.String())
	}

	// Missing Origin on mutation rejected (CSRF).
	if rec := radarTestReq(mux, "POST", "/scans", local, "", `{"mode":"quick"}`); rec.Code != http.StatusForbidden {
		t.Fatalf("CSRF check failed, got %d", rec.Code)
	}

	// Reject public CIDR scan.
	if rec := radarTestReq(mux, "POST", "/scans", local, "http://localhost", `{"mode":"quick","subnet":"8.8.8.0/24"}`); rec.Code != http.StatusBadRequest {
		t.Fatalf("public CIDR scan got %d, want 400", rec.Code)
	}

	// Save host metadata.
	metaRec := radarTestReq(mux, "PUT", "/hosts/mac:dc396f112233/meta", local, "http://localhost", `{"mac":"DC:39:6F:11:22:33","ip":"192.168.178.1","custom_label":"FRITZ!Box EG","notes":"Hauptrouter","trusted":true}`)
	if metaRec.Code != http.StatusOK {
		t.Fatalf("PUT meta = %d (%s)", metaRec.Code, metaRec.Body.String())
	}
	var saved radar.HostMeta
	if err := json.Unmarshal(metaRec.Body.Bytes(), &saved); err != nil || saved.CustomLabel != "FRITZ!Box EG" || !saved.Trusted {
		t.Fatalf("unexpected saved meta: %+v (%v)", saved, err)
	}

	// Inventory import creates protocol=none and preserves existing authenticated records.
	authDev := inventory.DeviceRecord{
		ID: "trusted-1", Name: "ServerOne", Type: "server", Protocol: inventory.ProtocolSSH,
		IPAddress: "192.168.178.10", Port: 22, Username: "admin", CredentialID: "cred-1",
		Description: "Production SSH", Tags: []string{"prod"},
	}
	if err := inventory.AddDevice(s.InventoryDB, authDev); err != nil {
		t.Fatal(err)
	}
	impRec := radarTestReq(mux, "POST", "/hosts/import-inventory", local, "http://localhost", `{"name":"ServerOne","ip":"192.168.178.99","mac":"AA:BB:CC:DD:EE:FF","category":"server"}`)
	if impRec.Code != http.StatusOK {
		t.Fatalf("import-inventory = %d (%s)", impRec.Code, impRec.Body.String())
	}
	gotDev, err := inventory.GetDeviceByID(s.InventoryDB, "trusted-1")
	if err != nil || gotDev.Protocol != inventory.ProtocolSSH || gotDev.IPAddress != "192.168.178.10" || gotDev.Username != "admin" {
		t.Fatalf("authenticated inventory device overwritten: %+v (%v)", gotDev, err)
	}

	// Read-only mode blocks mutations but keeps state and cancel open.
	s.Cfg.VirtualDesktop.ReadOnly = true
	if rec := radarTestReq(mux, "POST", "/scans", local, "http://localhost", `{"mode":"quick"}`); rec.Code != http.StatusLocked {
		t.Fatalf("readonly POST /scans = %d, want 423", rec.Code)
	}
	if rec := radarTestReq(mux, "POST", "/hosts/wol", local, "http://localhost", `{"mac":"DC:39:6F:11:22:33"}`); rec.Code != http.StatusLocked {
		t.Fatalf("readonly POST /hosts/wol = %d, want 423", rec.Code)
	}
	if rec := radarTestReq(mux, "GET", "/state", local, "", ""); rec.Code != http.StatusOK {
		t.Fatalf("readonly GET /state = %d, want 200", rec.Code)
	}
	if rec := radarTestReq(mux, "POST", "/scans/missing/cancel", local, "http://localhost", ""); rec.Code != http.StatusNoContent {
		t.Fatalf("readonly cancel = %d, want 204", rec.Code)
	}

	// Disabling Radar blocks even GET /state.
	s.Cfg.VirtualDesktop.Radar.Enabled = false
	if rec := radarTestReq(mux, "GET", "/state", local, "", ""); rec.Code != http.StatusForbidden {
		t.Fatalf("disabled GET /state = %d, want 403", rec.Code)
	}
	_ = bytes.Buffer{}
}

func TestRadarCapabilityDefaultsAndMetaOverlayOnReload(t *testing.T) {
	s, mux := radarTestServer(t)
	local := "127.0.0.1:4321"
	caps := desktopCapabilities{s}
	if !caps.HasCapability("radar") {
		t.Fatal("expected radar capability true when desktop and radar enabled")
	}
	s.Cfg.VirtualDesktop.Radar.Enabled = false
	if caps.HasCapability("radar") {
		t.Fatal("expected radar capability false when radar disabled")
	}
	s.Cfg.VirtualDesktop.Radar.Enabled = true
	s.Cfg.VirtualDesktop.Enabled = false
	if caps.HasCapability("radar") {
		t.Fatal("expected radar capability false when desktop disabled")
	}
	s.Cfg.VirtualDesktop.Enabled = true

	// injectRadarDefaults exposes effective booleans when omitted and preserves explicit false.
	var omitted map[string]interface{}
	if err := yaml.Unmarshal([]byte("virtual_desktop:\n  enabled: true\n"), &omitted); err != nil {
		t.Fatal(err)
	}
	injectRadarDefaults(omitted, s.Cfg)
	rSec := omitted["virtual_desktop"].(map[string]interface{})["radar"].(map[string]interface{})
	if rSec["enabled"] != true || rSec["agent_access"] != true {
		t.Fatalf("injectRadarDefaults omitted = %#v", rSec)
	}
	var explicit map[string]interface{}
	if err := yaml.Unmarshal([]byte("virtual_desktop:\n  radar:\n    enabled: false\n    agent_access: false\n"), &explicit); err != nil {
		t.Fatal(err)
	}
	injectRadarDefaults(explicit, s.Cfg)
	rExp := explicit["virtual_desktop"].(map[string]interface{})["radar"].(map[string]interface{})
	if rExp["enabled"] != false || rExp["agent_access"] != false {
		t.Fatalf("injectRadarDefaults explicit = %#v", rExp)
	}

	// Persist a scan, update meta, clear in-memory cache (simulating restart), verify overlay and clearing label.
	now := time.Now().UTC()
	run := &radar.ScanRun{
		ID: "scan-meta-1", Mode: radar.ScanModeQuick, Subnet: "192.168.178.0/24",
		Status: radar.StatusCompleted, StartedAt: now, FinishedAt: &now,
		Hosts: []radar.HostRecord{{
			HostKey: "mac:aa1122334455", IP: "192.168.178.20", MAC: "AA:11:22:33:44:55",
			DisplayName: "nas.local", Hostnames: []radar.HostnameEntry{{Value: "nas.local", Source: "mdns"}},
			Category: radar.CategoryNAS, Reachable: true,
		}},
	}
	s.radarMu.RLock()
	rt := s.radar
	s.radarMu.RUnlock()
	if err := rt.store.SaveScan(run); err != nil {
		t.Fatal(err)
	}
	if rec := radarTestReq(mux, "PUT", "/hosts/mac:aa1122334455/meta", local, "http://localhost", `{"mac":"AA:11:22:33:44:55","ip":"192.168.178.20","custom_label":"Main NAS","notes":"Rack","trusted":true}`); rec.Code != http.StatusOK {
		t.Fatalf("PUT meta = %d (%s)", rec.Code, rec.Body.String())
	}
	rt.mu.Lock()
	rt.last = nil
	rt.mu.Unlock()

	getRec := radarTestReq(mux, "GET", "/scans/scan-meta-1", local, "", "")
	if getRec.Code != http.StatusOK {
		t.Fatalf("GET scan = %d (%s)", getRec.Code, getRec.Body.String())
	}
	var got radar.ScanRun
	if err := json.Unmarshal(getRec.Body.Bytes(), &got); err != nil {
		t.Fatal(err)
	}
	if len(got.Hosts) != 1 || got.Hosts[0].CustomLabel != "Main NAS" || got.Hosts[0].DisplayName != "Main NAS" || !got.Hosts[0].Trusted {
		t.Fatalf("GET scan missing overlaid meta: %+v", got.Hosts)
	}
	// Clear label and verify discovered fallback name is restored.
	if rec := radarTestReq(mux, "PUT", "/hosts/mac:aa1122334455/meta", local, "http://localhost", `{"mac":"AA:11:22:33:44:55","ip":"192.168.178.20","custom_label":"","notes":"","trusted":false}`); rec.Code != http.StatusOK {
		t.Fatalf("clear meta = %d (%s)", rec.Code, rec.Body.String())
	}
	getRec2 := radarTestReq(mux, "GET", "/scans/scan-meta-1", local, "", "")
	var got2 radar.ScanRun
	if err := json.Unmarshal(getRec2.Body.Bytes(), &got2); err != nil {
		t.Fatal(err)
	}
	if got2.Hosts[0].DisplayName != "nas.local" || got2.Hosts[0].Trusted {
		t.Fatalf("clearing custom_label did not restore fallback name: %+v", got2.Hosts[0])
	}
}
