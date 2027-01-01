package ui

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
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
	monitor     map[string]any
	writes      int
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
	case sub == "/monitors/options":
		writeJSON(200, map[string]any{"channels": []string{"ntfy", "telegram"}, "flows": []map[string]any{
			{"flow_id": "test", "name": "NAS", "kind": "manual", "node_id": "first", "label": "Backup"},
			{"flow_id": "test", "name": "NAS", "kind": "radar", "node_id": "up", "event": "radar_recovered", "label": "Online"},
		}})
	case sub == "/monitors" && r.Method == "GET":
		items := []map[string]any{}
		if f.monitor != nil {
			items = append(items, f.monitor)
		}
		writeJSON(200, map[string]any{"monitors": items})
	case sub == "/monitors" && r.Method == "POST" || sub == "/monitors/test" && r.Method == "PUT":
		var m map[string]any
		if err := json.NewDecoder(r.Body).Decode(&m); err != nil {
			writeJSON(400, nil)
			return
		}
		f.writes++
		m["id"], m["revision"], m["status"], m["changed"] = "test", f.writes, "online", "2026-03-04T12:00:00Z"
		m["host_key"], m["ip"], m["name"] = f.hosts[1]["host_key"], f.hosts[1]["ip"], "NAS <img src=x>"
		if m["paused"] == true {
			m["status"] = "paused"
		}
		f.monitor = m
		writeJSON(200, m)
	case sub == "/monitors/test" && r.Method == "DELETE":
		f.monitor = nil
		writeJSON(200, map[string]bool{"deleted": true})
	case sub == "/monitors/test/events":
		writeJSON(200, map[string]any{"events": []any{map[string]any{"event": "down", "ip": f.hosts[1]["ip"], "time": "2026-03-04T12:00:00Z", "since": "2026-03-04T11:59:00Z", "outage_seconds": 60,
			"actions": []any{map[string]any{"target": "ntfy", "state": "success"}, map[string]any{"target": "flow", "state": "skipped", "reason": "busy"}}}}})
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
	// The desktop audit shell only preloads desktop words. Exercise the
	// actual Radar strings, especially their widths on small screens.
	page.MustEval(`words => {window.SYSTEM_LANG='de';Object.assign(window.fixtureWords,JSON.parse(words))}`, readDesktopAssetText(t, "lang/radar/de.json"))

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

	// A draft is independent of scan updates and survives changes to the viewport.
	shot := func(label string) {
		if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" {
			if err := os.MkdirAll(dir, 0755); err != nil {
				t.Fatal(err)
			}
			page.MustScreenshot(filepath.Join(dir, "radar-"+label+".png"))
		}
	}
	page.MustEval(`() => {
		window.radarAction = name => document.querySelector('[data-act="'+name+'"]');
		radarAction('act-monitor').focus();
		radarAction('act-monitor').click();
	}`)
	page.MustWait(`() => !!document.querySelector('.rdr-mon-form')`)
	shot("device")
	page.Keyboard.MustType(input.Escape)
	page.MustWait(`() => !document.querySelector('.rdr-mon').open && document.activeElement===radarAction('act-monitor')`)
	page.Keyboard.MustType(input.Enter)
	page.MustWait(`() => !!document.querySelector('.rdr-mon[open] .rdr-mon-form')`)
	if !page.MustEval(`() => {
		const f=document.querySelector('.rdr-mon-form').elements;
		if (f.delay_seconds.value!=='60' || !f.reminder_minutes.disabled ||
			f['down-flow'].options.length!==2 || f['recovery-flow'].options.length!==3) return false;
		radarAction('mon-save').click();
		if(!document.querySelector('.rdr-mon-error').textContent) return false;
		f.delay_seconds.value=9; f['down-ntfy'].click(); f['down-telegram'].click();
		f.reminder_minutes.value=4; f['down-agent'].click(); f['down-instruction'].value='Prüfe den letzten NAS-Status.';
		f['down-flow'].value='0'; f['recovery-flow'].value='1';
		return !f.reminder_minutes.disabled && !f['down-instruction'].hidden;
	}`).Bool() {
		t.Fatal("monitor controls or validation")
	}
	for _, size := range [][2]int{{1440, 960}, {760, 900}, {390, 844}} {
		page.MustSetViewport(size[0], size[1], 1, false)
		if !page.MustEval(`() => {
			const d=document.querySelector('.rdr-mon'),b=d.querySelector('.rdr-mon-body'),r=d.getBoundingClientRect();
			if (getComputedStyle(radarAction('monitors').querySelector('.rdr-icon')).display==='none') return false;
			return d.open && r.left>=0 && r.right<=innerWidth+1 && r.bottom<=innerHeight+1 &&
				b.scrollWidth<=b.clientWidth+1 && d.querySelector('textarea').value==='Prüfe den letzten NAS-Status.' &&
				d.querySelector('h2').textContent==='Überwachen' && !d.textContent.includes('radar.mon_');
		}`).Bool() {
			t.Fatalf("monitor overflow or lost draft at %v", size)
		}
		shot(fmt.Sprintf("monitor-%d", size[0]))
	}
	if err := (proto.EmulationSetTouchEmulationEnabled{Enabled: true}).Call(page); err != nil {
		t.Fatal(err)
	}
	pos := page.MustEval(`() => {
		const box=document.querySelector('[name="recovery-agent"]');
		box.scrollIntoView({block:'center'});
		const r=box.getBoundingClientRect();
		return {x:r.x+r.width/2,y:r.y+r.height/2};
	}`)
	page.Touch.MustTap(pos.Get("x").Num(), pos.Get("y").Num())
	page.MustWait(`()=>document.querySelector('[name="recovery-agent"]').checked`)
	if err := (proto.EmulationSetTouchEmulationEnabled{Enabled: false}).Call(page); err != nil {
		t.Fatal(err)
	}
	shot("recovery-phone")
	page.MustEval(`() => {radarAction('mon-save').click();radarAction('mon-save').click()}`)
	page.MustWait(`() => !document.querySelector('.rdr-mon').open`)
	if !page.MustEval(`()=>radarAction('act-monitor').title.length>0 && radarAction('act-monitor').textContent===radarAction('act-monitor').title`).Bool() {
		t.Fatal("monitor label did not update")
	}
	fixture.mu.Lock()
	payload, _ := json.Marshal(fixture.monitor)
	writes := fixture.writes
	fixture.mu.Unlock()
	if writes != 1 || !strings.Contains(string(payload), "Prüfe den letzten NAS-Status.") || !strings.Contains(string(payload), `"node_id":"up"`) {
		t.Fatalf("save %d, %s", writes, payload)
	}
	page.MustSetViewport(1440, 960, 1, false)
	page.MustEval(`() => radarAction('monitors').click()`)
	page.MustWait(`() => !!radarAction('mon-edit')`)
	if page.MustEval(`() => !!document.querySelector('.rdr-mon img')`).Bool() {
		t.Fatal("device HTML executed")
	}
	page.MustEval(`() => radarAction('mon-edit').click()`)
	page.MustWait(`() => document.querySelector('.rdr-mon-form')?.elements.delay_seconds.value==='9'`)
	page.MustEval(`() => {document.querySelector('.rdr-mon-form').elements.delay_seconds.value=11;radarAction('mon-save').click()}`)
	page.MustWait(`() => !!radarAction('mon-pause')`)
	page.MustEval(`() => radarAction('mon-pause').click()`)
	page.MustWait(`() => !!document.querySelector('.rdr-mon [data-state="paused"]')`)
	page.MustEval(`() => radarAction('mon-pause').click()`)
	page.MustWait(`() => !!document.querySelector('.rdr-mon [data-state="online"]')`)
	page.MustEval(`() => radarAction('mon-history').click()`)
	page.MustWait(`() => !!document.querySelector('.rdr-mon [data-state="skipped"]')`)
	shot("history")
	page.MustEval(`() => window.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:true}}))`)
	page.MustWait(`() => !!radarAction('mon-history') && !radarAction('mon-delete')`)
	page.MustEval(`() => window.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:false}}))`)
	page.MustWait(`() => !!radarAction('mon-delete')`)
	page.MustEval(`() => {radarAction('mon-delete').click();radarAction('mon-confirm').click()}`)
	page.MustWait(`() => !!document.querySelector('.rdr-mon-body .rdr-mon-info') && !radarAction('mon-history')`)
	// The dialog ignores its buttons until the deletion is through.
	page.MustWait(`() => {const d=document.querySelector('.rdr-mon');if(d.open)radarAction('mon-close').click();return !d.open}`)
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

	// A scan already in flight must not replace an open monitor form.
	page.MustEval(`() => radarAction('act-monitor').click()`)
	page.MustWait(`() => !!document.querySelector('.rdr-mon-form')`)
	page.MustEval(`() => {document.querySelector('.rdr-mon-form').elements.delay_seconds.value=47}`)
	page.MustEval(`() => document.querySelector('.rdr-deck .rdr-btn-primary').click()`)
	page.MustWait(`() => performance.getEntriesByType('resource').some(e=>e.name.endsWith('/scans/scan-live-2')) && document.querySelector('.rdr-progress-pct')?.textContent === '100%'`)
	if !page.MustEval(`()=>document.querySelector('.rdr-mon-form')?.elements.delay_seconds.value==='47'`).Bool() {
		t.Fatal("scan replaced open monitor draft")
	}
	page.Keyboard.MustType(input.Escape)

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
