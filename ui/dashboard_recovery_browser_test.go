package ui

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// Exercise the shipped card bodies, CSS, event handlers and chart library with controlled response ordering.
func TestDashboardRecoveryBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := renderDashboardForBrowser(t)
	assets := http.FileServer(http.FS(Content))
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.URL.Path == "/dashboard":
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			_, _ = w.Write(page)
		case strings.HasPrefix(r.URL.Path, "/api/"):
			w.Header().Set("Content-Type", "application/json")
			if r.URL.Path == "/api/dashboard/summary" {
				_ = json.NewEncoder(w).Encode(dashboardOverviewSummaryFixture(true, 0))
				return
			}
			_, _ = w.Write([]byte("{}"))
		default:
			assets.ServeHTTP(w, r)
		}
	}))
	defer server.Close()

	p := newSmokeBrowser(t).MustPage().Timeout(45 * time.Second)
	defer p.Close()
	p.MustEvalOnNewDocument(`window.EventSource = class {
		constructor() { window.dashboardStream = this; }
		close() {}
	};`)
	check := string(mustReadUIFile(t, "testdata/dashboard-recovery.js"))
	for _, view := range []struct {
		theme string
		width int
	}{{"dark", 1440}, {"light", 390}} {
		p.MustSetViewport(view.width, 900, 1, false)
		p.MustNavigate(server.URL + "/dashboard?theme=" + view.theme + "#logs").MustWaitLoad()
		p.MustWait(`() => document.getElementById('card-logs').dataset.state === 'loaded'`)
		p.MustEval(`theme => document.documentElement.dataset.theme = theme`, view.theme)
		p.MustEval(check)
	}
}
