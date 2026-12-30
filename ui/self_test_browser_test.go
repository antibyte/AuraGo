package ui

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
)

func TestSelfTestDashboardBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	dashboard := renderDashboardForBrowser(t)
	id := strings.Repeat("a", 32)
	const blockedTargets = 36
	var starts atomic.Int32
	var hideSelected atomic.Bool
	var failCatalog, failHistory atomic.Bool
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.URL.Path == "/dashboard":
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			_, _ = w.Write(dashboard)
		case r.URL.Path == "/api/self-tests/catalog" && failCatalog.Load(), r.URL.Path == "/api/self-tests" && r.Method == http.MethodGet && failHistory.Load():
			w.WriteHeader(http.StatusServiceUnavailable)
		case r.URL.Path == "/api/self-tests/catalog":
			inventory := []any{
				map[string]any{"name": "evomap", "kind": "native", "enabled": true, "callable": false, "status": "missing_node_secret"},
				map[string]any{"name": "integration:evomap", "kind": "integration", "enabled": true, "callable": false, "status": "admin_only"},
				map[string]any{"name": "list_skills", "kind": "native", "enabled": !hideSelected.Load(), "callable": true, "status": "active"},
				map[string]any{"name": "list_agent_skills", "kind": "native", "enabled": true, "callable": true, "status": "active"},
				map[string]any{"name": "list_skill_templates", "kind": "native", "enabled": true, "callable": true, "status": "active"},
			}
			for i := 0; i < blockedTargets; i++ {
				inventory = append(inventory, map[string]any{
					"name": "unsupported_target_" + fmt.Sprintf("%02d_", i) + strings.Repeat("x", 120),
					"kind": "native", "enabled": true, "callable": false, "status": "future_status_code",
				})
			}
			_ = json.NewEncoder(w).Encode(map[string]any{"inventory": inventory})
		case r.URL.Path == "/api/self-tests" && r.Method == "POST":
			starts.Add(1)
			var request struct {
				Targets []string `json:"targets"`
			}
			if err := json.NewDecoder(r.Body).Decode(&request); err != nil || len(request.Targets) != 1 || request.Targets[0] != "list_skills" {
				t.Error("refresh must preserve the single target in the submitted request")
			}
			w.WriteHeader(202)
			_, _ = fmt.Fprintf(w, `{"id":%q,"status":"complete","summary":{"enabled_tools":1,"executed_tools":1,"verdicts":{"PASS":1}},"cases":[{"template_id":"SYS-01","tool":"<img src=x onerror=alert(1)>","verdict":"PASS","cleanup":"verified"}]}`, id)
		case r.URL.Path == "/api/self-tests":
			_, _ = w.Write([]byte(`{"runs":[]}`))
		case r.URL.Path == "/events":
			w.Header().Set("Content-Type", "text/event-stream")
			_, _ = w.Write([]byte(": connected\n\n"))
			if f, ok := w.(http.Flusher); ok {
				f.Flush()
			}
			<-r.Context().Done()
		case r.URL.Path == "/sw.js":
			http.NotFound(w, r)
		case strings.HasPrefix(r.URL.Path, "/api/"):
			_, _ = w.Write([]byte(`{}`))
		default:
			http.FileServer(http.FS(Content)).ServeHTTP(w, r)
		}
	}))
	t.Cleanup(func() { server.CloseClientConnections(); server.Close() })
	browser := newSmokeBrowser(t)
	for _, theme := range []string{"light", "dark"} {
		for _, width := range []int{1440, 390, 320} {
			t.Run(fmt.Sprintf("%s-%d", theme, width), func(t *testing.T) {
				p := browser.MustPage("about:blank")
				defer p.MustClose()
				p.MustSetViewport(width, 950, 1, false)
				p.MustNavigate(server.URL + "/dashboard#tools").MustWaitLoad()
				p.Timeout(20 * time.Second).MustWait(`() => window.AuraSelfTests && document.getElementById('selftest-target').options.length === ` + fmt.Sprint(6+blockedTargets) + ` && !document.getElementById('sec-tools').hidden`)
				if !p.MustEval(`() => {
					const target = document.getElementById('selftest-target');
					const options = [...target.options];
					const evomap = options.find(option => option.value === 'evomap');
					const evomapIntegration = options.find(option => option.value === 'integration:evomap');
					const skillOptions = ['list_skills', 'list_agent_skills', 'list_skill_templates'].map(name => options.find(option => option.value === name));
					const hint = document.getElementById('selftest-prerequisites-hint');
					const details = document.getElementById('selftest-prerequisites');
					const summary = document.getElementById('selftest-prerequisites-summary');
					const list = document.getElementById('selftest-prerequisite-list');
					return options[0].value === '' && !options[0].disabled && evomap?.disabled && evomapIntegration?.disabled && skillOptions.every(option => option && !option.disabled) &&
						evomap.textContent !== evomapIntegration.textContent && !hint.hidden && hint.textContent.length < 80 && !details.hidden && !details.open &&
						target.getAttribute('aria-describedby') === hint.id && !details.hasAttribute('aria-live') && details.getAttribute('role') !== 'status' &&
						list.children.length === 38 && summary.textContent.includes('38') && list.textContent.includes('evomap') &&
						!list.textContent.includes('missing_node_secret') && !list.textContent.includes('admin_only') && !list.textContent.includes('future_status_code');
				}`).Bool() {
					t.Fatal("target prerequisite disclosure was not localized, collapsed, and isolated to unavailable targets")
				}
				p.MustElement("#selftest-prerequisites summary").MustFocus()
				p.Keyboard.MustType(input.Space)
				p.Timeout(5 * time.Second).MustWait(`() => document.getElementById('selftest-prerequisites').open`)
				if !p.MustEval(`() => {
					const card = document.getElementById('card-selftest');
					const list = document.getElementById('selftest-prerequisite-list');
					return card.scrollWidth <= card.clientWidth + 1 && list.scrollWidth <= list.clientWidth + 1 &&
						document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1;
				}`).Bool() {
					t.Fatalf("long prerequisite names widened the dashboard at %d px", width)
				}
				if !p.MustEval(`async () => { const details = document.getElementById('selftest-prerequisites'); await window.AuraSelfTests.load(); return details.open; }`).Bool() {
					t.Fatal("a catalog refresh changed the user's open disclosure state")
				}
				p.Keyboard.MustType(input.Space)
				p.Timeout(5 * time.Second).MustWait(`() => !document.getElementById('selftest-prerequisites').open`)
				p.MustEval(`theme => document.documentElement.setAttribute('data-theme', theme)`, theme)
				if p.MustEval(`() => document.querySelector('#card-selftest details[data-disclosure]').open`).Bool() {
					t.Fatal("case details must start closed")
				}
				p.MustEval(`() => { const s=document.getElementById('selftest-profile'); s.value='targeted'; s.dispatchEvent(new Event('change', {bubbles:true})); }`)
				p.Timeout(5 * time.Second).MustWait(`() => !document.getElementById('selftest-bindings-panel').hidden`)
				p.MustEval(`() => { const s=document.getElementById('selftest-profile'); s.value='read'; s.dispatchEvent(new Event('change', {bubbles:true})); }`)
				if !p.MustEval(`() => {
					const target = document.getElementById('selftest-target');
					const start = document.getElementById('selftest-start');
					target.value = 'evomap'; target.dispatchEvent(new Event('change', {bubbles:true}));
					const toolBlocked = start.disabled;
					target.value = 'integration:evomap'; target.dispatchEvent(new Event('change', {bubbles:true}));
					const integrationBlocked = start.disabled;
					target.value = 'list_skills'; target.dispatchEvent(new Event('change', {bubbles:true}));
					const otherTarget = !start.disabled;
					target.value = ''; target.dispatchEvent(new Event('change', {bubbles:true}));
					return toolBlocked && integrationBlocked && otherTarget && !start.disabled;
				}`).Bool() {
					t.Fatal("an unavailable target disabled Start for other targets or the full run")
				}
				p.MustElement("#selftest-target").MustFocus()
				p.Keyboard.MustType(input.ArrowDown)
				if !p.MustEval(`() => document.getElementById('selftest-target').value === 'list_agent_skills'`).Bool() {
					t.Fatal("arrow navigation must skip unavailable targets")
				}
				p.Keyboard.MustType(input.ArrowDown, input.ArrowDown)
				if !p.MustEval(`() => document.getElementById('selftest-target').value === 'list_skills'`).Bool() {
					t.Fatal("keyboard navigation did not select the individual tool")
				}
				failCatalog.Store(true)
				catalogFailed := p.MustEval(`async () => {
					await window.AuraSelfTests.load();
					const target = document.getElementById('selftest-target');
					return target.disabled && target.value === 'list_skills' && document.getElementById('selftest-start').disabled &&
						!document.getElementById('selftest-catalog-error').hidden;
				}`).Bool()
				failCatalog.Store(false)
				if !catalogFailed {
					t.Fatal("a catalog failure must block Start and keep the selected target")
				}
				failHistory.Store(true)
				historyFailed := p.MustEval(`async () => {
					await window.AuraSelfTests.load();
					const target = document.getElementById('selftest-target');
					return !target.disabled && target.value === 'list_skills' && !document.getElementById('selftest-start').disabled &&
						document.getElementById('selftest-catalog-error').hidden && !!document.getElementById('selftest-status').textContent;
				}`).Bool()
				failHistory.Store(false)
				if !historyFailed {
					t.Fatal("a history failure must not invalidate a fresh catalog")
				}
				hideSelected.Store(true)
				blocked := p.MustEval(`async () => {
					await window.AuraSelfTests.load();
					const target = document.getElementById('selftest-target');
					return target.value === 'list_skills' && target.selectedOptions[0]?.disabled && document.getElementById('selftest-start').disabled;
				}`).Bool()
				hideSelected.Store(false)
				if !blocked {
					t.Fatal("removing a selected target must never switch to a full run")
				}
				if !p.MustEval(`async () => {
					await window.AuraSelfTests.load();
					return document.getElementById('selftest-target').value === 'list_skills' && !document.getElementById('selftest-start').disabled;
				}`).Bool() {
					t.Fatal("a restored target must remain selected and become runnable")
				}
				p.MustElement("#selftest-start").MustClick()
				p.Timeout(10 * time.Second).MustWait(`() => document.querySelectorAll('#selftest-rows tr').length === 1 && !document.getElementById('selftest-report').hidden`)
				if p.MustEval(`() => !!document.querySelector('#selftest-rows img') || document.getElementById('selftest-stop').disabled !== true`).Bool() {
					t.Fatal("unsafe result rendering or incorrect completed controls")
				}
				if !p.MustEval(`() => document.getElementById('selftest-report').getAttribute('href').endsWith('/report.md')`).Bool() {
					t.Fatal("report link missing")
				}
				if p.MustEval(`() => { const c=document.getElementById('card-selftest'); return c.scrollWidth > c.clientWidth + 1; }`).Bool() {
					t.Fatal("self-test card overflows")
				}
			})
		}
	}
	if starts.Load() != 6 {
		t.Fatalf("unexpected starts: %d", starts.Load())
	}
}
