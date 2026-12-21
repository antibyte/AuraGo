package tools

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"testing"

	"aurago/internal/config"
	"aurago/internal/radar"
)

type stubRadarRuntime struct {
	scan *radar.ScanRun
}

func (s *stubRadarRuntime) ListInterfaces(context.Context) ([]radar.InterfaceInfo, radar.DockerNetworkNotice, error) {
	return []radar.InterfaceInfo{{Name: "eth0", IPv4: "192.168.1.2", CIDR: "192.168.1.0/24", IsDefault: true}}, radar.DockerNetworkNotice{NetworkMode: "native"}, nil
}
func (s *stubRadarRuntime) ListScans(int) ([]radar.ScanListItem, error) {
	if s.scan == nil {
		return nil, nil
	}
	return []radar.ScanListItem{{ID: s.scan.ID, Mode: s.scan.Mode, Subnet: s.scan.Subnet, Status: s.scan.Status}}, nil
}
func (s *stubRadarRuntime) GetScan(id string) (*radar.ScanRun, error) {
	if s.scan != nil && s.scan.ID == id {
		return s.scan, nil
	}
	return nil, nil
}
func (s *stubRadarRuntime) LatestScan() (*radar.ScanRun, error) { return s.scan, nil }
func (s *stubRadarRuntime) RunScanSync(context.Context, radar.ScanRequest) (*radar.ScanRun, error) {
	return s.scan, nil
}
func (s *stubRadarRuntime) ProbeHost(_ context.Context, ip string, _ radar.HostProbeOptions) (*radar.HostRecord, error) {
	return &radar.HostRecord{IP: ip, Category: radar.CategoryServer, Reachable: true}, nil
}

func TestExecuteNetworkRadarPolicyAndOps(t *testing.T) {
	cfg := &config.Config{}
	cfg.VirtualDesktop.Enabled = true
	cfg.VirtualDesktop.Radar.Enabled = true
	cfg.VirtualDesktop.Radar.AgentAccess = true

	rt := &stubRadarRuntime{scan: &radar.ScanRun{
		ID:     "s1",
		Mode:   radar.ScanModeQuick,
		Subnet: "192.168.1.0/24",
		Status: radar.StatusCompleted,
		Hosts: []radar.HostRecord{
			{IP: "192.168.1.1", MAC: "DC:39:6F:11:22:33", DisplayName: "FRITZ!Box", Category: radar.CategoryRouter, Reachable: true},
			{IP: "192.168.1.10", MAC: "00:11:32:AA:BB:CC", DisplayName: "NAS", Category: radar.CategoryNAS, DiffStatus: radar.DiffNew, Reachable: true},
		},
	}}
	SetRadarRuntime(rt, func() *config.Config { return cfg })
	defer WithdrawRadarRuntime(rt)

	if !RadarAvailableFor(cfg) {
		t.Fatal("expected RadarAvailableFor true")
	}

	raw := ExecuteNetworkRadar(t.Context(), cfg, RadarToolRequest{Operation: "list_devices", OnlyNew: true})
	var listRes struct {
		Status  string             `json:"status"`
		Count   int                `json:"count"`
		Devices []radar.HostRecord `json:"devices"`
	}
	if err := json.Unmarshal([]byte(raw), &listRes); err != nil || listRes.Status != "ok" || listRes.Count != 1 {
		t.Fatalf("list_devices unexpected: %s (%v)", raw, err)
	}

	devRaw := ExecuteNetworkRadar(t.Context(), cfg, RadarToolRequest{Operation: "get_device", MAC: "dc-39-6f-11-22-33"})
	var devRes struct {
		Status string           `json:"status"`
		Device radar.HostRecord `json:"device"`
	}
	if err := json.Unmarshal([]byte(devRaw), &devRes); err != nil || devRes.Status != "ok" || devRes.Device.IP != "192.168.1.1" {
		t.Fatalf("get_device unexpected: %s (%v)", devRaw, err)
	}

	// Revoking agent access blocks execution immediately.
	cfg.VirtualDesktop.Radar.AgentAccess = false
	denied := ExecuteNetworkRadar(t.Context(), cfg, RadarToolRequest{Operation: "interfaces"})
	if err := json.Unmarshal([]byte(denied), &devRes); err != nil || devRes.Status != "error" {
		t.Fatalf("expected denied error, got %s", denied)
	}
}

func TestFitRadarResultJSONAlwaysValidWithinBudget(t *testing.T) {
	bigBanner := strings.Repeat("B", 2048)
	var hosts []radar.HostRecord
	for i := 0; i < 60; i++ {
		hosts = append(hosts, radar.HostRecord{
			IP:          fmt.Sprintf("192.168.1.%d", i+1),
			DisplayName: fmt.Sprintf("host-%d", i+1),
			Ports: []radar.PortRecord{
				{Port: 80, Protocol: "tcp", Service: "http", Banner: bigBanner},
				{Port: 443, Protocol: "tcp", Service: "https", Banner: bigBanner},
			},
			MDNSServices: []radar.MDNSServiceRecord{{Instance: bigBanner, ServiceType: "_http._tcp"}},
		})
	}
	listOut := fitRadarResultJSON(map[string]any{"status": "ok", "devices": hosts})
	if len(listOut) > radarResultMaxBytes || !json.Valid([]byte(listOut)) {
		t.Fatalf("list output invalid or too large: len=%d valid=%v", len(listOut), json.Valid([]byte(listOut)))
	}

	var manyPorts []radar.PortRecord
	for p := 1; p <= 200; p++ {
		manyPorts = append(manyPorts, radar.PortRecord{Port: p, Protocol: "tcp", Service: "svc", Banner: bigBanner})
	}
	singleOut := fitRadarResultJSON(map[string]any{"status": "ok", "device": &radar.HostRecord{IP: "192.168.1.9", Ports: manyPorts}})
	if len(singleOut) > radarResultMaxBytes || !json.Valid([]byte(singleOut)) {
		t.Fatalf("single device output invalid or too large: len=%d valid=%v", len(singleOut), json.Valid([]byte(singleOut)))
	}
}
