package ui

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
)

func TestDashboardKnowledgeGraphMergeBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	html := renderDashboardForBrowser(t)
	assets := http.FileServer(http.FS(Content))
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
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
		case "/api/knowledge-graph/quality":
			const group = `{"label":"Storage","ids":["storage_node","storagenode"],"count":2,"recommended_target_id":"storagenode","conflicting_properties":3}`
			io.WriteString(w, `{"duplicate_groups":1,"id_duplicate_groups":9,"isolated_nodes":123,"isolated_sample":[{"id":"sample"}],"duplicate_candidates":[`+group+`],"id_duplicate_candidates":[`+group+`]}`)
		case "/api/knowledge-graph/node":
			io.WriteString(w, `{"node":{"id":"storagenode","label":"Storage","properties":{"source":"example source"}}}`)
		case "/api/knowledge-graph/merge":
			t.Error("inspect and cancel must never merge nodes")
			w.WriteHeader(http.StatusMethodNotAllowed)
		default:
			io.WriteString(w, "{}")
		}
	}))
	defer server.Close()
	page := newSmokeBrowser(t).MustPage(server.URL + "/dashboard#knowledge").Timeout(60 * time.Second)
	defer page.MustClose()
	page.MustWaitLoad()
	waitForJSBool(t, page, `() => !!document.querySelector('[data-kg-merge-source]')`)
	page.MustEval(`() => {
		for (const el of document.querySelectorAll('#knowledge-quality-duplicates,#knowledge-quality-id-duplicates')) {
			el.closest('details').open = true;
		}
	}`)
	for _, width := range []int{1280, 390} {
		page.MustSetViewport(width, 844, 1, false)
		err := page.MustEval(`() => {
			const root = document.querySelector('#knowledge-quality-id-duplicates');
			const ids = root.querySelector('caption')?.textContent || '';
			const isolated = document.querySelector('#knowledge-quality-isolated caption')?.textContent || '';
			if (!ids.includes('1') || !ids.includes('9') || !isolated.includes('123')
				|| document.querySelector('#knowledge-quality-duplicates caption')) return 'incorrect sample size';
			const actions = [...root.querySelectorAll('button[data-kg-merge-source]')];
			if (actions.length !== 2 || actions[0].dataset.kgMergeTarget !== 'storagenode') return 'missing merge direction';
			for (const button of actions) {
				const cell = button.closest('td').getBoundingClientRect(), r = button.getBoundingClientRect();
				if (r.width < 24 || r.left < cell.left || r.right > cell.right+1 || button.scrollWidth > button.clientWidth+1)
					return 'action overflows cell '+Math.round(cell.width)+'px';
			}
			const warnings = [...document.querySelectorAll('.kg-property-warning')];
			if (warnings.length !== 2 || !warnings.every(el => el.textContent.includes('3') && el.offsetHeight > 0)) return 'missing group count';
			if (document.querySelector('#knowledge-quality-duplicates [data-kg-merge-source]')) return 'label-only merge enabled';
			if (root.querySelectorAll('button[data-kg-open-node]').length !== 2) return 'IDs not keyboard accessible';
			return '';
		}`).Str()
		if err != "" {
			t.Fatalf("%d: %s", width, err)
		}
	}
	page.MustElement("#knowledge-quality-id-duplicates button[data-kg-open-node]").MustFocus()
	page.Keyboard.MustType(input.Enter)
	waitForJSBool(t, page, `() => document.querySelector('#kgDetailBody').textContent.includes('example source')`)
	page.Keyboard.MustType(input.Escape)
	waitForJSBool(t, page, `() => document.activeElement.matches('button[data-kg-open-node]')`)
	page.MustElement("[data-kg-merge-source]").MustClick()
	waitForJSBool(t, page, `() => document.activeElement.id === 'shared-modal-cancel'`)
	if !page.MustEval(`() => {
		const message = document.querySelector('#shared-modal-message').textContent;
		const button = document.querySelector('#shared-modal-confirm');
		return ['storage_node','storagenode','3'].every(word => message.includes(word))
			&& !message.includes('dashboard.') && button.classList.contains('btn-danger')
			&& button.textContent === t('dashboard.knowledge_quality_merge_btn');
	}`).Bool() {
		t.Fatal("merge prompt lacks conflict warning, direction or clear destructive action")
	}
	page.Keyboard.MustType(input.Enter)
	waitForJSBool(t, page, `() => document.activeElement.matches('[data-kg-merge-source]')`)
}

func TestDashboardKnowledgeGraphMergeContract(t *testing.T) {
	t.Parallel()

	widgetsJS := readDesktopAssetText(t, "js/dashboard/widgets-knowledge.js")
	mainJS := readDesktopAssetText(t, "js/dashboard/main.js")
	dashboardHTML := readDashboardMarkup(t)
	for _, marker := range []string{
		"function mergeKnowledgeGraphNodes",
		"/api/knowledge-graph/merge",
		"data-kg-merge-source",
		"kg-table-wrap",
		"rawIDs.flatMap(targetID",
		"sourceID !== targetID",
		"showConfirm(",
		"knowledge_quality_merge_btn",
	} {
		if !strings.Contains(widgetsJS, marker) {
			t.Fatalf("dashboard widgets JS missing merge marker %q", marker)
		}
	}
	if !strings.Contains(mainJS, "data-kg-merge-source") || !strings.Contains(mainJS, "mergeKnowledgeGraphNodes") {
		t.Fatal("dashboard main JS missing knowledge graph merge handler")
	}
	if !strings.Contains(dashboardHTML, `/js/dashboard/widgets-knowledge.js?v={{.BuildVersion}}`) {
		t.Fatal("dashboard knowledge widget must be cache-busted by the running build version")
	}
	if strings.Contains(widgetsJS+mainJS, "alert(") {
		t.Fatal("dashboard knowledge merge UI must use modals/toasts instead of alert()")
	}
}
