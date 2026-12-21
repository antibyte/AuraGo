package tools

import (
	"context"
	"encoding/json"
	"strings"
	"sync"

	"aurago/internal/config"
	"aurago/internal/radar"
)

const (
	radarResultMaxBytes = 48 * 1024
	radarMaxListLimit   = 100
	radarMaxHistory     = 30
)

// RadarToolRequest describes a read-only agent request to network_radar.
type RadarToolRequest struct {
	Operation  string `json:"operation"`
	Mode       string `json:"mode,omitempty"`
	Subnet     string `json:"subnet,omitempty"`
	Host       string `json:"host,omitempty"`
	MAC        string `json:"mac,omitempty"`
	ScanID     string `json:"scan_id,omitempty"`
	Query      string `json:"query,omitempty"`
	Category   string `json:"category,omitempty"`
	OnlyNew    bool   `json:"only_new,omitempty"`
	EnableSNMP bool   `json:"enable_snmp,omitempty"`
	Limit      int    `json:"limit,omitempty"`
}

// RadarToolRuntime is implemented by the server-owned Radar runtime.
type RadarToolRuntime interface {
	ListInterfaces(ctx context.Context) ([]radar.InterfaceInfo, radar.DockerNetworkNotice, error)
	ListScans(limit int) ([]radar.ScanListItem, error)
	GetScan(id string) (*radar.ScanRun, error)
	LatestScan() (*radar.ScanRun, error)
	RunScanSync(ctx context.Context, req radar.ScanRequest) (*radar.ScanRun, error)
	ProbeHost(ctx context.Context, ip string, opts radar.HostProbeOptions) (*radar.HostRecord, error)
}

var radarPublished = struct {
	sync.RWMutex
	runtime       RadarToolRuntime
	currentConfig func() *config.Config
}{}

// SetRadarRuntime publishes the server-owned Radar runtime and config getter
// for the read-only network_radar agent tool.
func SetRadarRuntime(rt RadarToolRuntime, currentConfig func() *config.Config) {
	radarPublished.Lock()
	defer radarPublished.Unlock()
	radarPublished.runtime = rt
	radarPublished.currentConfig = currentConfig
}

// WithdrawRadarRuntime removes rt only while it is still the published instance.
func WithdrawRadarRuntime(rt RadarToolRuntime) {
	if rt == nil {
		return
	}
	radarPublished.Lock()
	defer radarPublished.Unlock()
	if radarPublished.runtime == rt {
		radarPublished.runtime = nil
		radarPublished.currentConfig = nil
	}
}

func radarAgentAllowed(cfg *config.Config) bool {
	return cfg != nil && cfg.VirtualDesktop.Enabled && cfg.VirtualDesktop.Radar.Enabled && cfg.VirtualDesktop.Radar.AgentAccess
}

// RadarAvailable reports whether a published Radar runtime currently allows agent access.
func RadarAvailable() bool {
	radarPublished.RLock()
	rt := radarPublished.runtime
	getCfg := radarPublished.currentConfig
	radarPublished.RUnlock()
	return rt != nil && getCfg != nil && radarAgentAllowed(getCfg())
}

// RadarAvailableFor requires both the run's captured grant and the live grant.
func RadarAvailableFor(runConfig *config.Config) bool {
	return radarAgentAllowed(runConfig) && RadarAvailable()
}

// ExecuteNetworkRadar runs one read-only network_radar operation, enforcing
// captured and live config grants and bounding serialized JSON output.
func ExecuteNetworkRadar(ctx context.Context, cfg *config.Config, req RadarToolRequest) string {
	if !radarAgentAllowed(cfg) {
		return radarJSONError("policy_denied", "Radar is not enabled for this agent run.")
	}
	radarPublished.RLock()
	defer radarPublished.RUnlock()
	rt := radarPublished.runtime
	getCfg := radarPublished.currentConfig

	if rt == nil || getCfg == nil {
		return radarJSONError("unavailable", "Radar service is not available right now.")
	}
	if !radarAgentAllowed(getCfg()) {
		return radarJSONError("policy_denied", "Radar agent access is disabled.")
	}

	op := strings.ToLower(strings.TrimSpace(req.Operation))
	var payload any
	var err error

	switch op {
	case "interfaces":
		ifaces, notice, iErr := rt.ListInterfaces(ctx)
		if iErr != nil {
			err = iErr
		} else {
			payload = map[string]any{"status": "ok", "interfaces": ifaces, "docker_notice": notice}
		}

	case "history":
		limit := req.Limit
		if limit <= 0 || limit > radarMaxHistory {
			limit = 15
		}
		scans, lErr := rt.ListScans(limit)
		if lErr != nil {
			err = lErr
		} else {
			payload = map[string]any{"status": "ok", "count": len(scans), "scans": scans}
		}

	case "list_devices":
		run, gErr := loadRadarScan(rt, req.ScanID)
		if gErr != nil {
			err = gErr
		} else if run == nil {
			payload = map[string]any{"status": "ok", "count": 0, "devices": []radar.HostRecord{}, "message": "No Radar scan results exist yet. Run operation=scan first."}
		} else {
			filtered := filterRadarHosts(run.Hosts, req)
			limit := req.Limit
			if limit <= 0 || limit > radarMaxListLimit {
				limit = 50
			}
			truncated := false
			if len(filtered) > limit {
				filtered = filtered[:limit]
				truncated = true
			}
			payload = map[string]any{
				"status":    "ok",
				"scan_id":   run.ID,
				"mode":      run.Mode,
				"subnet":    run.Subnet,
				"summary":   run.Summary,
				"count":     len(filtered),
				"truncated": truncated,
				"devices":   compactRadarHosts(filtered, false),
			}
		}

	case "get_device":
		run, gErr := loadRadarScan(rt, req.ScanID)
		if gErr != nil {
			err = gErr
		} else if run == nil {
			return radarJSONError("not_found", "No Radar scan found.")
		} else {
			targetIP := strings.TrimSpace(req.Host)
			targetMAC := strings.ToLower(strings.NewReplacer(":", "", "-", "", ".", "").Replace(strings.TrimSpace(req.MAC)))
			if targetIP == "" && targetMAC == "" {
				return radarJSONError("invalid", "Provide host IP or mac for get_device.")
			}
			var match *radar.HostRecord
			for i := range run.Hosts {
				h := &run.Hosts[i]
				if targetIP != "" && h.IP == targetIP {
					match = h
					break
				}
				if targetMAC != "" {
					hm := strings.ToLower(strings.NewReplacer(":", "", "-", "", ".", "").Replace(h.MAC))
					if hm != "" && hm == targetMAC {
						match = h
						break
					}
				}
			}
			if match == nil {
				return radarJSONError("not_found", "Device not found in the selected Radar scan.")
			}
			payload = map[string]any{"status": "ok", "scan_id": run.ID, "subnet": run.Subnet, "device": match}
		}

	case "scan":
		mode := radar.ScanModeQuick
		if strings.EqualFold(strings.TrimSpace(req.Mode), string(radar.ScanModeDeep)) {
			mode = radar.ScanModeDeep
		}
		run, sErr := rt.RunScanSync(ctx, radar.ScanRequest{
			Mode:       mode,
			Subnet:     strings.TrimSpace(req.Subnet),
			EnableSNMP: req.EnableSNMP,
		})
		if sErr != nil {
			return radarJSONError("scan_failed", sErr.Error())
		}
		devices := run.Hosts
		truncated := false
		if len(devices) > radarMaxListLimit {
			devices = devices[:radarMaxListLimit]
			truncated = true
		}
		payload = map[string]any{
			"status":      "ok",
			"scan_id":     run.ID,
			"mode":        run.Mode,
			"subnet":      run.Subnet,
			"duration_ms": run.DurationMS,
			"summary":     run.Summary,
			"truncated":   truncated,
			"devices":     compactRadarHosts(devices, mode == radar.ScanModeQuick),
		}

	case "probe_host":
		ip := strings.TrimSpace(req.Host)
		if ip == "" {
			return radarJSONError("invalid", "host IP is required for probe_host.")
		}
		host, pErr := rt.ProbeHost(ctx, ip, radar.HostProbeOptions{EnableSNMP: req.EnableSNMP})
		if pErr != nil {
			return radarJSONError("probe_failed", pErr.Error())
		}
		payload = map[string]any{"status": "ok", "device": host}

	default:
		return radarJSONError("invalid", "Unknown network_radar operation. Use interfaces, list_devices, get_device, scan, probe_host, or history.")
	}

	// Recheck live grant after executing the operation before returning data.
	if !radarAgentAllowed(cfg) || !radarAgentAllowed(getCfg()) {
		return radarJSONError("policy_denied", "Radar agent access was disabled while running.")
	}
	if err != nil {
		return radarJSONError("unavailable", err.Error())
	}
	return fitRadarResultJSON(payload)
}

func loadRadarScan(rt RadarToolRuntime, scanID string) (*radar.ScanRun, error) {
	if strings.TrimSpace(scanID) != "" {
		return rt.GetScan(strings.TrimSpace(scanID))
	}
	return rt.LatestScan()
}

func filterRadarHosts(hosts []radar.HostRecord, req RadarToolRequest) []radar.HostRecord {
	q := strings.ToLower(strings.TrimSpace(req.Query))
	cat := strings.ToLower(strings.TrimSpace(req.Category))
	out := make([]radar.HostRecord, 0, len(hosts))
	for _, h := range hosts {
		if req.OnlyNew && h.DiffStatus != radar.DiffNew {
			continue
		}
		if cat != "" && strings.ToLower(h.Category) != cat {
			continue
		}
		if q != "" {
			hay := strings.ToLower(h.IP + " " + h.MAC + " " + h.DisplayName + " " + h.Vendor + " " + h.OSGuess + " " + h.Category + " " + h.CustomLabel)
			for _, p := range h.Ports {
				hay += " " + p.Service + " " + p.Product
				if p.HTTP != nil {
					hay += " " + p.HTTP.Title + " " + p.HTTP.AppName
				}
			}
			if !strings.Contains(hay, q) {
				continue
			}
		}
		out = append(out, h)
	}
	return out
}

func compactRadarHosts(hosts []radar.HostRecord, dropDetails bool) []radar.HostRecord {
	out := make([]radar.HostRecord, len(hosts))
	for i, h := range hosts {
		c := h
		if dropDetails {
			c.MDNSServices = nil
			c.Evidence = nil
			ports := make([]radar.PortRecord, len(h.Ports))
			for j, p := range h.Ports {
				p.Banner = ""
				if p.TLS != nil {
					tCopy := *p.TLS
					tCopy.SANs = nil
					p.TLS = &tCopy
				}
				ports[j] = p
			}
			c.Ports = ports
		}
		out[i] = c
	}
	return out
}

func fitRadarResultJSON(payload any) string {
	b, err := json.Marshal(payload)
	if err != nil {
		return radarJSONError("unavailable", "Failed to serialize Radar result.")
	}
	if len(b) <= radarResultMaxBytes {
		return string(b)
	}
	// Strip verbose nested fields and reduce list size while always emitting valid JSON.
	if m, ok := payload.(map[string]any); ok {
		if devs, ok := m["devices"].([]radar.HostRecord); ok {
			compacted := compactRadarHosts(devs, true)
			m["truncated"] = true
			for n := len(compacted); n > 0; n /= 2 {
				m["devices"] = compacted[:n]
				if b2, err := json.Marshal(m); err == nil && len(b2) <= radarResultMaxBytes {
					return string(b2)
				}
			}
			m["devices"] = []radar.HostRecord{}
			if b3, err := json.Marshal(m); err == nil && len(b3) <= radarResultMaxBytes {
				return string(b3)
			}
		}
		var devPtr *radar.HostRecord
		switch d := m["device"].(type) {
		case *radar.HostRecord:
			if d != nil {
				c := compactRadarHosts([]radar.HostRecord{*d}, true)[0]
				devPtr = &c
			}
		case radar.HostRecord:
			c := compactRadarHosts([]radar.HostRecord{d}, true)[0]
			devPtr = &c
		}
		if devPtr != nil {
			m["truncated"] = true
			m["device"] = devPtr
			if b2, err := json.Marshal(m); err == nil && len(b2) <= radarResultMaxBytes {
				return string(b2)
			}
			for _, capPorts := range []int{40, 15, 5, 0} {
				if len(devPtr.Ports) > capPorts {
					devPtr.Ports = devPtr.Ports[:capPorts]
				}
				if b3, err := json.Marshal(m); err == nil && len(b3) <= radarResultMaxBytes {
					return string(b3)
				}
			}
		}
	}
	return `{"status":"ok","truncated":true,"message":"Radar output exceeded 48 KiB budget; narrow query or limit."}`
}

func radarJSONError(code, msg string) string {
	b, _ := json.Marshal(map[string]string{"status": "error", "code": code, "message": msg})
	return string(b)
}
