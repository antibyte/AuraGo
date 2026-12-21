package ui

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"
)

type radarBrowserFixture struct {
	mu          sync.Mutex
	readonly    bool
	scanID      string
	active      bool
	cancelled   bool
	probeCalls  int
	pingCalls   int
	metaUpdates int
	hosts       []map[string]any
}

func newRadarBrowserFixture() *radarBrowserFixture {
	return &radarBrowserFixture{
		scanID: "scan-browser-1",
		hosts: []map[string]any{
			{
				"host_key":          "mac:aa:bb:cc:00:00:01",
				"ip":                "192.168.178.1",
				"mac":               "aa:bb:cc:00:00:01",
				"vendor":            "AVM GmbH",
				"display_name":      "fritz.box",
				"category":          "router",
				"confidence":        96,
				"evidence":          []string{"upnp", "oui", "gateway"},
				"is_gateway":        true,
				"reachable":         true,
				"rtt_min_ms":        0.5,
				"rtt_avg_ms":        0.8,
				"rtt_max_ms":        1.2,
				"discovery_sources": []string{"arp", "ping", "upnp"},
				"ports": []map[string]any{
					{
						"port": 80, "protocol": "tcp", "state": "open", "service": "http",
						"http": map[string]any{"scheme": "http", "status_code": 200, "title": "FRITZ!Box"},
					},
				},
				"upnp": map[string]any{"friendly_name": "FRITZ!Box 7590", "manufacturer": "AVM"},
			},
			{
				"host_key":          "mac:aa:bb:cc:00:00:02",
				"ip":                "192.168.178.25",
				"mac":               "aa:bb:cc:00:00:02",
				"vendor":            "Synology",
				"display_name":      "nas-main",
				"category":          "nas",
				"confidence":        92,
				"evidence":          []string{"mdns", "oui", "port_5001"},
				"os_guess":          "Linux / DSM",
				"ttl":               64,
				"reachable":         true,
				"diff_status":       "new",
				"rtt_min_ms":        1.4,
				"rtt_avg_ms":        2.1,
				"rtt_max_ms":        3.0,
				"discovery_sources": []string{"arp", "ping", "mdns"},
				"ports": []map[string]any{
					{"port": 22, "protocol": "tcp", "state": "open", "service": "ssh", "banner": "OpenSSH_9.3"},
					{"port": 5001, "protocol": "tcp", "state": "open", "service": "https", "tls": map[string]any{"version": "TLS 1.3", "self_signed": true, "subject_cn": "nas-main.local"}},
				},
				"mdns_services": []map[string]any{
					{"instance": "NAS-Main", "service_type": "_smb._tcp", "port": 445},
				},
				"security_notes": []map[string]any{
					{"code": "tls_self_signed", "severity": "warning", "title": "Self-signed TLS certificate", "detail": "Verify certificate fingerprint", "port": 5001},
				},
			},
			{
				"host_key":          "mac:aa:bb:cc:00:00:03",
				"ip":                "192.168.178.60",
				"mac":               "aa:bb:cc:00:00:03",
				"vendor":            "Espressif",
				"display_name":      "shelly-lab",
				"category":          "smarthome",
				"confidence":        85,
				"reachable":         true,
				"fritz_interface":   "WLAN 2.4 GHz",
				"rtt_avg_ms":        18.2,
				"discovery_sources": []string{"ping", "mdns"},
				"ports":             []map[string]any{{"port": 80, "protocol": "tcp", "state": "open", "service": "http"}},
			},
		},
	}
}

func (f *radarBrowserFixture) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	sub := strings.TrimPrefix(r.URL.Path, "/api/desktop/radar")
	writeJSON := func(status int, v any) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		_ = json.NewEncoder(w).Encode(v)
	}
	f.mu.Lock()
	defer f.mu.Unlock()

	switch {
	case sub == "/state" && r.Method == http.MethodGet:
		writeJSON(http.StatusOK, map[string]any{
			"enabled":       true,
			"agent_access":  true,
			"readonly":      f.readonly,
			"interfaces":    []map[string]any{{"name": "eth0", "ipv4": "192.168.178.10", "cidr": "192.168.178.0/24", "is_default": true, "host_count": 254}},
			"docker_notice": map[string]any{"in_docker": true, "network_mode": "bridge", "limited_l2": true},
			"history": []map[string]any{
				{"id": f.scanID, "mode": "deep", "subnet": "192.168.178.0/24", "status": "completed", "started_at": "2026-12-21T00:00:00Z"},
			},
			"last": map[string]any{
				"id":          f.scanID,
				"mode":        "deep",
				"subnet":      "192.168.178.0/24",
				"status":      "completed",
				"duration_ms": 4200,
				"progress":    map[string]any{"phase": "completed", "completed_phases": []string{"arp", "ping", "discovery", "ports", "deep", "correlate"}, "percent": 100, "total_targets": 254},
				"summary":     map[string]any{"total_hosts": len(f.hosts), "online_hosts": len(f.hosts), "new_hosts": 1, "total_open_ports": 4, "security_warnings": 1},
				"hosts":       f.hosts,
			},
		})
	case sub == "/scans" && r.Method == http.MethodPost:
		f.active = true
		f.cancelled = false
		writeJSON(http.StatusAccepted, map[string]any{"id": "scan-live-2", "mode": "quick", "subnet": "192.168.178.0/24", "status": "running"})
	case sub == "/scans/scan-live-2/stream" && r.Method == http.MethodGet:
		flusher, ok := w.(http.Flusher)
		if !ok {
			http.Error(w, "no flusher", http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "text/event-stream")
		w.Header().Set("Cache-Control", "no-store")
		send := func(ev string, payload any) {
			b, _ := json.Marshal(payload)
			_, _ = fmt.Fprintf(w, "event: %s\ndata: %s\n\n", ev, b)
			flusher.Flush()
		}
		hostJSON := f.hosts[1]
		f.mu.Unlock()
		send("phase", map[string]any{"type": "phase", "scan_id": "scan-live-2", "progress": map[string]any{"phase": "deep", "completed_phases": []string{"arp", "ping"}, "percent": 55, "total_targets": 254, "active_host": "192.168.178.25", "active_probe": "TLS"}})
		send("host_discovered", map[string]any{"type": "host_discovered", "scan_id": "scan-live-2", "host": hostJSON, "progress": map[string]any{"phase": "deep", "completed_phases": []string{"arp", "ping"}, "percent": 65, "total_targets": 254, "active_host": "192.168.178.25", "active_probe": "TLS"}})
		send("completed", map[string]any{"type": "completed", "scan_id": "scan-live-2", "summary": map[string]any{"total_hosts": 3, "online_hosts": 3, "new_hosts": 1, "total_open_ports": 4, "security_warnings": 1}})
		f.mu.Lock()
	case sub == "/scans/scan-live-2" && r.Method == http.MethodGet:
		writeJSON(http.StatusOK, map[string]any{
			"id":          "scan-live-2",
			"mode":        "quick",
			"subnet":      "192.168.178.0/24",
			"status":      "completed",
			"duration_ms": 2100,
			"progress":    map[string]any{"phase": "completed", "completed_phases": []string{"arp", "ping", "discovery", "ports", "deep", "correlate"}, "percent": 100, "total_targets": 254},
			"summary":     map[string]any{"total_hosts": len(f.hosts), "online_hosts": len(f.hosts), "new_hosts": 1, "total_open_ports": 4, "security_warnings": 1},
			"hosts":       f.hosts,
		})
	case strings.HasSuffix(sub, "/cancel") && r.Method == http.MethodPost:
		f.cancelled = true
		w.WriteHeader(http.StatusNoContent)
	case sub == "/hosts/probe" && r.Method == http.MethodPost:
		f.probeCalls++
		writeJSON(http.StatusOK, f.hosts[1])
	case sub == "/hosts/ping" && r.Method == http.MethodPost:
		f.pingCalls++
		writeJSON(http.StatusOK, map[string]any{
			"host": "192.168.178.25", "sent": 10, "received": 10, "packet_loss": 0,
			"min_ms": 1.1, "avg_ms": 2.0, "max_ms": 3.4, "jitter_ms": 0.4,
			"samples": []map[string]any{
				{"seq": 1, "rtt_ms": 1.2, "success": true},
				{"seq": 2, "rtt_ms": 2.1, "success": true},
				{"seq": 3, "rtt_ms": 1.8, "success": true},
				{"seq": 4, "rtt_ms": 3.4, "success": true},
			},
		})
	case strings.HasSuffix(sub, "/meta") && r.Method == http.MethodPut:
		f.metaUpdates++
		var body map[string]any
		_ = json.NewDecoder(r.Body).Decode(&body)
		writeJSON(http.StatusOK, map[string]any{
			"host_key": "mac:aa:bb:cc:00:00:02", "custom_label": body["custom_label"],
			"notes": body["notes"], "trusted": body["trusted"],
		})
	default:
		writeJSON(http.StatusNotFound, map[string]any{"error": "not_found"})
	}
}

func TestDesktopRadarBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	fixture := newRadarBrowserFixture()
	page := desktopAuditBrowserWithAPI(t, map[string]http.Handler{
		"/api/desktop/radar/": fixture,
	})
	page = page.CancelTimeout().Timeout(90 * time.Second)
	defer page.Close()
	page.MustSetViewport(1440, 960, 1, false)

	page.MustEval(`() => {
		window.__radarErrors = [];
		window.addEventListener('error', (e) => window.__radarErrors.push(String(e.message || e)));
		window.addEventListener('unhandledrejection', (e) => window.__radarErrors.push(String(e.reason || e)));
		auditTest.openApp('radar');
	}`)
	page.MustWait(`() => !!document.querySelector('.rdr-app') && document.querySelector('.rdr-progress-pct')?.textContent === '100%'`)

	// Verify Docker bridge-mode banner rendered.
	if !page.MustEval(`() => !!document.querySelector('.rdr-banner-warn')`).Bool() {
		t.Fatal("expected Docker bridge warning banner")
	}

	// Switch views: topology -> cards -> table -> scope -> cards
	for _, labelIdx := range []int{1, 2, 3, 0, 2} {
		page.MustEval(fmt.Sprintf(`() => document.querySelectorAll('.rdr-filterbar .rdr-seg-btn')[%d].click()`, labelIdx))
	}
	page.MustWait(`() => document.querySelectorAll('.rdr-card').length === 3`)
	// Verify search input retains focus across live results updates.
	page.MustEval(`() => {
		const input = document.querySelector('.rdr-search-input');
		input.focus();
		input.value = 'synology';
		input.dispatchEvent(new Event('input', { bubbles: true }));
	}`)
	if !page.MustEval(`() => document.activeElement === document.querySelector('.rdr-search-input') && document.querySelectorAll('.rdr-card').length === 1`).Bool() {
		t.Fatal("search input must keep focus and narrow cards to Synology")
	}
	// Reset search & switch to cards, open inspector on NAS.
	page.MustEval(`() => {
		const input = document.querySelector('.rdr-search-input');
		input.value = '';
		input.dispatchEvent(new Event('input', { bubbles: true }));
		document.querySelectorAll('.rdr-filterbar .rdr-seg-btn')[2].click();
	}`)
	page.MustWait(`() => document.querySelectorAll('.rdr-card').length === 3`)
	// Verify selecting host with omitted rtt_min_ms/rtt_max_ms/rtt_jitter_ms does not throw.
	page.MustEval(`() => document.querySelectorAll('.rdr-card')[2].click()`)
	page.MustWait(`() => document.querySelector('.rdr-insp-name')?.textContent?.includes('shelly-lab')`)
	page.MustEval(`() => document.querySelectorAll('.rdr-card')[1].click()`)
	page.MustWait(`() => document.querySelector('.rdr-insp-name')?.textContent?.includes('nas-main')`)

	// Cycle all 4 ARIA inspector tabs.
	for i := 0; i < 4; i++ {
		page.MustEval(fmt.Sprintf(`() => document.querySelectorAll('.rdr-tab')[%d].click()`, i))
	}
	// Trigger Live Ping and verify sparkline SVG renders.
	page.MustEval(`() => {
		const btns = [...document.querySelectorAll('.rdr-insp-actions .rdr-btn')];
		const ping = btns.find(b => /ping/i.test(b.textContent));
		if (ping) ping.click();
	}`)
	page.MustWait(`() => !!document.querySelector('.rdr-sparkline-svg')`)

	// Run a live SSE scan and confirm completion.
	page.MustEval(`() => document.querySelector('.rdr-deck .rdr-btn-primary').click()`)
	page.MustWait(`() => document.querySelector('.rdr-progress-pct')?.textContent === '100%'`)

	// Narrow viewport check & clean error check.
	page.MustSetViewport(760, 900, 1, false)
	page.MustEval(`() => { document.querySelectorAll('.rdr-filterbar .rdr-seg-btn')[0].click(); }`)
	errs := page.MustEval(`() => window.__radarErrors`).Arr()
	if len(errs) > 0 {
		t.Fatalf("unexpected page errors: %v", errs)
	}
	// Read-only policy event disables start button.
	page.MustEval(`() => window.dispatchEvent(new CustomEvent('aurago:desktop-policy', { detail: { readonly: true } }))`)
	if !page.MustEval(`() => document.querySelector('.rdr-deck .rdr-btn-primary').disabled`).Bool() {
		t.Fatal("expected start scan button to be disabled in read-only mode")
	}
}
