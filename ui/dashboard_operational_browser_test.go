package ui

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestDashboardAuditFiltersAndControlsBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	html := renderDashboardForBrowser(t)
	assets := http.FileServer(http.FS(Content))
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodDelete {
			t.Error("filter changes must never delete audit history")
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		if r.URL.Path == "/dashboard" {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			_, _ = w.Write(html)
			return
		}
		if !strings.HasPrefix(r.URL.Path, "/api/") {
			assets.ServeHTTP(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/api/dashboard/audit":
			if r.URL.Query().Get("q") != "" {
				io.WriteString(w, `{"entries":[],"total":0}`)
				return
			}
			io.WriteString(w, `{"entries":[{"id":"sample","source":"agent","status":"success","summary":"fixture row"}],"total":1}`)
		case "/api/dashboard/overview":
			io.WriteString(w, `{"integrations":{"mqtt":true,"bluetooth":false,"network_shares":true,"github":true,"paperless_ngx":true,"ollama_managed":false,"go2rtc":true,"evomap":true,"<probe>":false},"mqtt":{"connected":true},"camera_api":{"usable":false,"checked_at":"2026-10-01T10:03:00Z"},"needs_setup":{"network_shares":true,"evomap":true},"observed_at":"2026-10-01T10:04:00Z"}`)
		case "/api/dashboard/github-repos":
			io.WriteString(w, `{"enabled":true,"github_status":401,"error":"upstream diagnostic","repos":[],"observed_at":"2026-10-01T10:05:00Z"}`)
		case "/api/operational-issues":
			if r.Method != http.MethodGet {
				t.Errorf("unexpected issue mutation %s", r.Method)
				w.WriteHeader(http.StatusMethodNotAllowed)
				return
			}
			title := "All open"
			switch r.URL.Query().Get("status") {
			case "recent":
				title = "Recent occurrence"
			case "older":
				title = "Earlier occurrence"
			}
			io.WriteString(w, `{"items":[{"title":"`+title+`","status":"open","id":"fixture"}],"total":80,"status_counts":{"active":12,"recent":3,"archived":19}}`)
		case "/api/dashboard/logs":
			io.WriteString(w, `{"lines":["level=INFO item active","level=WARN item failed"],"count":2}`)
		default:
			io.WriteString(w, "{}")
		}
	}))
	defer server.Close()
	page := newSmokeBrowser(t).MustPage(server.URL + "/dashboard#audit").Timeout(75 * time.Second)
	defer page.MustClose()
	page.MustWaitLoad()
	waitForJSBool(t, page, `() => document.querySelectorAll('#audit-tbody tr').length === 1`)
	if !page.MustEval(`() => {
		const filters = [...document.querySelectorAll('#sec-problems .audit-select, #sec-audit .audit-select, .cronjobs-select')];
		const labels = filters.map(el => (el.getAttribute('aria-labelledby') || '').split(' ').map(id => document.getElementById(id)?.textContent.trim()).filter(Boolean));
		const cards = [...document.querySelectorAll('.collapse-toggle')];
		return labels.length >= 8 && labels.every(parts => parts.length === 2) &&
			new Set(labels.map(parts => parts.join(' '))).size === labels.length &&
			cards.length >= 35 && cards.every(b => b.title && b.title === b.getAttribute('aria-label') &&
				b.title.includes(b.closest('.dash-card').querySelector('.dash-card-title').textContent.trim()) &&
				document.getElementById(b.getAttribute('aria-controls')));
	}`).Bool() {
		t.Fatal("filter or card name is missing, ambiguous or disconnected")
	}
	toggle := page.MustElement("#card-audit-log .collapse-toggle")
	for _, value := range []string{"false", "true"} {
		toggle.MustClick()
		if !page.MustEval(`expanded => {
			const b = document.querySelector('#card-audit-log .collapse-toggle');
			return b.getAttribute('aria-expanded') === expanded &&
				b.title.startsWith(t(expanded === 'true' ? 'dashboard.activity_collapse' : 'dashboard.activity_expand')) &&
				b.title === b.getAttribute('aria-label');
		}`, value).Bool() {
			t.Fatal("collapse control does not announce its next action")
		}
	}
	page.MustElement("#audit-search").MustInput("no-match")
	waitForJSBool(t, page, `() => !document.querySelector('#audit-tbody tr') && document.querySelector('#audit-empty').textContent === t('dashboard.audit_no_matches')`)
	if !page.MustEval(`() => document.querySelector('#audit-clear-filtered').disabled`).Bool() {
		t.Fatal("empty results leave a destructive operation enabled")
	}
	page.MustElement("#audit-reset-filters").MustClick()
	waitForJSBool(t, page, `() => document.querySelector('#audit-tbody tr') && !document.querySelector('#audit-clear-filtered').disabled && !document.querySelector('#audit-search').value`)
	page.MustEval(`() => DashRouter.show('logs')`)
	waitForJSBool(t, page, `() => document.querySelectorAll('#log-viewer .log-line').length === 2`)
	filter := page.MustElement("#log-filter")
	filter.MustInput("[")
	waitForJSBool(t, page, `() => !document.querySelector('#log-filter').checkValidity() && document.querySelector('#log-filter').getAttribute('aria-invalid') === 'true' && !document.querySelector('#log-filter-error').hidden && !document.querySelector('#log-viewer').childElementCount`)
	filter.MustSelectAllText().MustInput("warn")
	waitForJSBool(t, page, `() => document.querySelector('#log-filter').checkValidity() && document.querySelector('#log-filter-error').hidden && document.querySelectorAll('#log-viewer .log-line').length === 1 && document.querySelector('#log-viewer').textContent.includes('failed')`)
	if !page.MustEval(`() => {
		renderHelperLLMCard({enabled:true, operations:{one:{requests:1,llm_calls:1}, two:{requests:2,llm_calls:2}}});
		const text = document.querySelector('#helper-llm-operations').textContent;
		return ['1 request','1 LLM call','2 Requests','2 LLM calls'].every(s => text.includes(s)) && !/1 (requests|LLM calls)/i.test(text) && !text.includes('(s)');
	}`).Bool() {
		t.Fatal("helper LLM usage lost literal singular or plural labels")
	}
	page.MustSetViewport(390, 844, 1, false)
	page.MustEval(`() => DashRouter.show('problems')`)
	waitForJSBool(t, page, `() => document.querySelector('#operational-issues-tbody').textContent.includes('All open')`)
	for _, sample := range []struct{ status, title string }{{"recent", "Recent occurrence"}, {"older", "Earlier occurrence"}} {
		page.MustEval(`status => {
			const select = document.querySelector('#operational-issues-status');
			select.value = status;
			select.dispatchEvent(new Event('change'));
		}`, sample.status)
		waitForJSBool(t, page, `() => document.querySelector('#operational-issues-tbody').textContent.includes('`+sample.title+`')`)
	}
	if !page.MustEval(`() => {
		const counts = document.getElementById('operational-issues-counts');
		return counts.textContent === '12 open · 3 in the last 24h · 19 archived' &&
			counts.clientWidth > 0 && counts.scrollWidth <= counts.clientWidth + 1;
	}`).Bool() {
		t.Fatal("issue age summary is missing or clipped")
	}
	page.MustEval(`() => document.getElementById('operational-issues-next').click()`)
	waitForJSBool(t, page, `() => !document.getElementById('operational-issues-prev').disabled`)
	if !page.MustEval(`async () => {
		const original = window.fetch;
		const select = document.getElementById('operational-issues-status');
		const pending = [];
		window.fetch = (url, options) => {
			if (!String(url).startsWith('/api/operational-issues?')) return original(url, options);
			return new Promise(resolve => pending.push(title => resolve(new Response(JSON.stringify({items:[{title}],total:1})))));
		};
		try {
			select.value = 'recent';
			const first = loadOperationalIssues(true);
			const prev = document.getElementById('operational-issues-prev');
			const next = document.getElementById('operational-issues-next');
			if (!prev.disabled || !next.disabled) return false;
			next.click();
			if (pending.length !== 1) return false;
			select.value = 'older';
			const second = loadOperationalIssues(true);
			pending[1]('current selection');
			await second;
			pending[0]('stale selection');
			await first;
			const rows = document.getElementById('operational-issues-tbody').textContent;
			return rows.includes('current selection') && !rows.includes('stale selection');
		} finally {
			window.fetch = original;
		}
	}`).Bool() {
		t.Fatal("late issue response replaced the current filter")
	}
	page.MustEval(`() => DashRouter.show('system')`)
	waitForJSBool(t, page, `() => document.querySelectorAll('#integration-grid .int-badge').length >= 7`)
	if !page.MustEval(`() => {
		const badges = [...document.querySelectorAll('#integration-grid .int-badge')];
		const named = key => badges.find(node => node.querySelector('.int-name')?.textContent.trim() === t('dashboard.integration_' + key));
		const matches = (key, state, time) => {
			const badge = named(key);
			return badge && badge.getAttribute('aria-label')?.includes(t('dashboard.' + state)) &&
				(time ? badge.querySelector('time')?.dateTime.includes(time) : !badge.querySelector('time'));
		};
		const error = document.querySelector('#github-content').textContent;
		return matches('github', 'integration_rejected', '10:05:00') && matches('mqtt', 'integration_reachable', '10:04:00') &&
			matches('network_shares', 'integration_setup_required', '10:04:00') && matches('go2rtc', 'integration_unavailable', '10:03:00') &&
			matches('paperless_ngx', 'integration_unchecked') && matches('ollama_managed', 'operations_disabled') &&
			matches('bluetooth', 'operations_disabled') &&
			error.includes('401') && !error.includes('upstream') &&
			!document.querySelector('#integration-grid probe') && badges.some(b => b.textContent.includes('<probe>')) &&
			badges.every(b => !b.textContent.includes('dashboard.') && b.scrollWidth <= b.clientWidth + 1);
	}`).Bool() {
		t.Fatal(page.MustEval(`() => JSON.stringify([document.querySelector('#github-content').textContent, ...[...document.querySelectorAll('#integration-grid .int-badge')].map(b => [b.getAttribute('aria-label'), b.scrollWidth, b.clientWidth])])`).String())
	}
}
