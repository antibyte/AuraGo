package ui

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"sync/atomic"
	"testing"
)

func TestDesktopSystemGuardLocales(t *testing.T) {
	en := storymakerLocale(t, "systemguard", "en")
	for _, lang := range strings.Fields("cs da de el es fr hi it ja nl no pl pt sv zh") {
		translations := storymakerLocale(t, "systemguard", lang)
		if len(translations) != len(en) {
			t.Errorf("%s has %d SystemGuard strings, want %d", lang, len(translations), len(en))
		}
		for key := range en {
			if strings.TrimSpace(translations[key]) == "" {
				t.Errorf("%s lacks %s", lang, key)
			}
		}
	}
}

func TestDesktopSystemGuardBrowser(t *testing.T) {
	var running atomic.Bool
	var readonly atomic.Bool
	var monitoring, accepted, radar atomic.Bool
	page := desktopAuditBrowserWithAPI(t, map[string]http.Handler{
		"/api/desktop/systemguard/": http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			switch strings.TrimPrefix(r.URL.Path, "/api/desktop/systemguard/") {
			case "state":
				var active interface{}
				if running.Load() {
					active = map[string]string{"id": "test-run", "phase": "checking"}
				}
				json.NewEncoder(w).Encode(map[string]interface{}{
					"scope": "native", "model": "fixture", "active": active, "readonly": readonly.Load(),
					"guardian":        map[string]bool{"local": true},
					"radar_available": true,
					"monitor": map[string]any{"checks": map[string]string{"listeners": "partial"}, "enabled": monitoring.Load(), "radar": radar.Load(), "weekly": map[string]any{"at": "2026-01-03T10:00:00Z", "critical": 2, "warnings": 4, "accepted": 1, "resolved": 5}, "alerts": []any{
						map[string]any{"id": "test-alert", "source": "listeners", "code": "new_listener", "severity": "warning", "detail": "TCP 5432 <img id=unsafe-watch>", "before": "loopback", "after": "all", "first": "2026-01-01T10:00:00Z", "accepted": accepted.Load()},
						map[string]any{"id": "old", "code": "cert_due", "severity": "warning", "resolved": "2026-01-02T10:00:00Z"},
					}},
					"last": json.RawMessage(`{"phase":"completed","review":"budget","finished_at":"2026-01-01T10:00:00Z","report":{
						"scope":"native","platform":"Linux","version":"fixture","checks":[{"id":"listeners","status":"ok"},{"id":"backup","status":"finding","detail":"2026-01-01 <img id=unsafe-backup>"},{"id":"binary_integrity","status":"partial"}],"findings":[],
						"sockets":[{"protocol":"tcp","address":"127.0.0.1","port":8080,"binding":"loopback","service":"<img id=unsafe-systemguard>"}]}}`),
				})
			case "monitor/radar-on", "monitor/radar-off":
				if r.Method != "POST" || readonly.Load() {
					http.Error(w, "blocked", 403)
					return
				}
				radar.Store(strings.HasSuffix(r.URL.Path, "-on"))
				w.WriteHeader(http.StatusNoContent)
			case "monitor/enable", "monitor/week/test-alert", "monitor/reopen/test-alert":
				if r.Method != "POST" || readonly.Load() {
					http.Error(w, "blocked", 403)
					return
				}
				monitoring.Store(true)
				accepted.Store(strings.Contains(r.URL.Path, "/week/"))
				w.WriteHeader(http.StatusNoContent)
			case "scans":
				running.Store(true)
				w.WriteHeader(http.StatusAccepted)
				fmt.Fprint(w, `{"id":"test-run","phase":"checking"}`)
			case "scans/test-run/cancel":
				running.Store(false)
				w.WriteHeader(http.StatusNoContent)
			case "events":
				if r.URL.Query().Get("source") == "discord" {
					fmt.Fprint(w, `{"items":[],"total":0,"limit":30,"offset":0}`)
					return
				}
				fmt.Fprint(w, `{"items":[{"id":1,"timestamp":"2026-01-01T10:00:00Z","source":"telegram","stage":"incoming","decision":"block","reason":"suspicious"}],"total":1,"limit":30,"offset":0}`)
			default:
				http.NotFound(w, r)
			}
		}),
	})
	page.MustEval(`words=>Object.assign(window.fixtureWords,JSON.parse(words))`, readDesktopAssetText(t, "lang/systemguard/de.json"))
	page.MustEval(`()=>auditTest.openApp('systemguard')`)
	page.MustWait(`()=>document.querySelector('[data-sg-start]')?.disabled===false`)
	page.MustEval(`()=>document.querySelector('[data-sg-tab="overview"]')?.focus()`)
	page.MustEval(`()=>document.querySelector('[data-sg-tab="overview"]')?.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))`)
	page.MustWait(`()=>document.querySelector('[data-sg-tab="guardian"]')?.getAttribute('aria-selected')==='true'`)
	page.MustElement(`[data-sg-tab="guardian"]`).MustClick()
	page.MustWait(`()=>document.querySelector('.sg-event')?.textContent.includes('Telegram')`)
	page.MustEval(`()=>{const el=document.querySelector('[data-sg-source]');el.value='discord';el.dispatchEvent(new Event('change'));}`)
	page.MustWait(`()=>document.querySelector('[data-sg-events] .sg-empty')?.textContent.includes('Für diese Auswahl')`)
	page.MustWait(`()=>!document.querySelector('[data-sg-reset]')?.disabled`)
	page.MustElement("[data-sg-reset]").MustClick()
	page.MustWait(`()=>document.querySelector('[data-sg-source]')?.value==='' && document.querySelector('.sg-event')?.textContent.includes('Telegram')`)
	page.MustElement(`[data-sg-tab="monitor"]`).MustClick()
	page.MustElement("[data-sg-radar]").MustClick()
	page.MustWait(`()=>document.querySelector('[data-sg-radar]')?.getAttribute('aria-pressed')==='true'`)
	page.MustElement("[data-sg-radar]").MustClick()
	page.MustWait(`()=>document.querySelector('[data-sg-radar]')?.getAttribute('aria-pressed')==='false' && document.querySelector('[data-sg-weekly]').textContent.includes('5')`)
	page.MustElement(`[data-sg-switch]`).MustClick()
	page.MustWait(`()=>document.querySelector('[data-sg-action=week]')?.disabled===false`)
	if page.MustEval(`()=>!document.querySelector('[data-sg-alerts] .sg-partial') || !!document.getElementById('unsafe-watch') || !document.querySelector('[data-sg-alerts]').textContent.includes('5432')`).Bool() {
		t.Fatal("unsafe or missing port evidence")
	}
	page.MustElement(`[data-sg-action=week]`).MustClick()
	page.MustWait(`()=>document.querySelector('[data-sg-group=accepted]').textContent.includes('1')`)
	page.MustElement(`[data-sg-group=accepted]`).MustClick()
	page.MustElement(`[data-sg-action=reopen]`).MustClick()
	page.MustWait(`()=>document.querySelector('[data-sg-group=open]').textContent.includes('1')`)
	page.MustElement(`[data-sg-group=resolved]`).MustClick()
	page.MustWait(`()=>document.querySelector('[data-sg-alerts]').textContent.includes('TLS')`)
	page.MustElement("[data-sg-start]").MustClick()
	page.MustWait(`()=>document.querySelector('[data-sg-start]')?.textContent.includes('abbrechen')`)
	readonly.Store(true)
	page.MustElement("[data-sg-start]").MustClick()
	page.MustWait(`()=>!document.querySelector('[data-sg-view="scan"]').hidden && document.querySelector('.sg-table')?.textContent.includes('127.0.0.1') && document.querySelector('[data-sg-start]').disabled`)
	if page.MustEval(`()=>!!document.getElementById('unsafe-systemguard') || !!document.getElementById('unsafe-backup') || !document.querySelector('[data-sg-checks]').textContent.includes('2026-01-01')`).Bool() {
		t.Fatal("process evidence was interpreted as markup")
	}
	if !page.MustEval(`()=>document.querySelector('[data-sg-tab="scan"]')?.getAttribute('aria-selected')==='true'`).Bool() {
		t.Fatal("scan tab is not marked selected in the scan view")
	}
	page.MustEval(`()=>{const el=document.querySelector('[data-sg-socket-filter]');el.value='nomatch';el.dispatchEvent(new Event('input',{bubbles:true}));}`)
	page.MustWait(`()=>document.querySelector('[data-sg-listeners]')?.textContent.includes('Nichts passt zu diesem Filter')`)
	page.MustEval(`()=>{const el=document.querySelector('[data-sg-socket-filter]');el.value='8080';el.dispatchEvent(new Event('input',{bubbles:true}));}`)
	page.MustWait(`()=>document.querySelector('.sg-table')?.textContent.includes('127.0.0.1')`)
	page.MustEval(`()=>{const el=document.querySelector('[data-sg-socket-filter]');el.value='';el.dispatchEvent(new Event('input',{bubbles:true}));}`)
	page.MustElement(`[data-sg-tab="monitor"]`).MustClick()
	page.MustElement(`[data-sg-group=open]`).MustClick()
	page.MustWait(`()=>document.querySelector('[data-sg-switch]').disabled && document.querySelector('[data-sg-radar]').disabled && document.querySelector('[data-sg-action=week]')?.disabled`)
	for _, theme := range []string{"standard", "fruity"} {
		page.MustEval(`theme=>{auditTest.state.bootstrap.settings['appearance.theme']=theme;auditTest.applyDesktopSettings();}`, theme)
		page.MustSetViewport(420, 740, 1, false)
		page.MustEval(`()=>auditTest.refreshSpacesForViewport()`)
		if !page.MustElement(".sg-window").MustVisible() {
			t.Fatalf("SystemGuard is hidden in %s", theme)
		}
		if !page.MustEval(`()=>{const el=document.querySelector('[data-sg-view=monitor]');return el.clientWidth>0 && el.scrollWidth<=el.clientWidth+1}`).Bool() {
			t.Fatalf("monitor overflows in %s", theme)
		}
	}
}
