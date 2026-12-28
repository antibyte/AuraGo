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
}
