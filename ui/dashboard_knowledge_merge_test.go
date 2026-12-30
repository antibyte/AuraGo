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
			switch r.URL.Query().Get("offset") {
			case "0":
				io.WriteString(w, `{"id_duplicate_groups":1,"id_duplicate_candidates":[`+group+`]}`)
				return
			case "6":
				io.WriteString(w, `{"untyped_nodes":7,"untyped_sample":[{"id":"untyped-seven"}],"generic_nodes":7,"generic_sample":[{"id":"generic-seven"}],"duplicate_groups":7,"duplicate_candidates":[{"label":"Drive","ids":["duplicates-seven","other"],"count":2}],"id_duplicate_groups":7,"id_duplicate_candidates":[{"label":"Drive","ids":["disk_2","disk2"],"count":2,"conflicting_properties":2}],"isolated_nodes":7,"isolated_sample":[{"id":"seventh","label":"A rather long label that should wrap on a phone"}]}`)
				return
			case "12":
				w.WriteHeader(http.StatusBadGateway)
				return
			case "120":
				io.WriteString(w, `{"isolated_nodes":7,"isolated_sample":[]}`)
				return
			}
			io.WriteString(w, `{"untyped_nodes":7,"untyped_sample":[{"id":"untyped-one"}],"generic_nodes":7,"generic_sample":[{"id":"generic-one"}],"duplicate_groups":7,"id_duplicate_groups":9,"isolated_nodes":123,"isolated_sample":[{"id":"sample"}],"duplicate_candidates":[`+group+`],"id_duplicate_candidates":[`+group+`]}`)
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
		for (const el of document.querySelectorAll('#knowledge-quality-duplicates,#knowledge-quality-id-duplicates,#knowledge-quality-untyped,#knowledge-quality-generic')) {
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
				|| !document.querySelector('#knowledge-quality-duplicates caption')?.textContent.includes('7')) return 'incorrect sample size';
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

	const ids = "#knowledge-quality-id-duplicates"
	const isolated = "#knowledge-quality-isolated"
	page.MustEval(`() => { document.querySelector('#knowledge-quality-isolated').closest('details').open = true; }`)
	if !page.MustEval(`() => !!document.querySelector('#knowledge-quality-id-duplicates [data-page-next]')`).Bool() {
		t.Fatal("quality report hides accessible ID candidates beyond the first sample")
	}
	page.MustElement(ids + " [data-page-next]").MustFocus()
	page.Keyboard.MustType(input.Enter)
	waitForJSBool(t, page, `() => {
		const root = document.querySelector('#knowledge-quality-id-duplicates');
		return root.querySelector('[data-kg-open-node="disk_2"]') !== null &&
			root.querySelector('[data-page-next]').disabled && root.contains(document.activeElement) &&
			root.querySelectorAll('[data-kg-merge-source]').length === 2 &&
			root.querySelector('.kg-property-warning').textContent.includes('2') &&
			!!document.querySelector('#knowledge-quality-isolated [data-kg-open-node="sample"]');
	}`)
	page.MustElement(ids + " [data-page-prev]").MustClick()
	waitForJSBool(t, page, `() => !!document.querySelector('#knowledge-quality-id-duplicates [data-kg-open-node="storagenode"]')`)

	// A failed jump keeps the current rows and cursor. A shrinking list retries its last page.
	jump := func(value string) {
		t.Helper()
		page.MustElement(isolated + " input").MustSelectAllText().MustInput(value)
		page.Keyboard.MustType(input.Enter)
	}
	jump("3")
	waitForJSBool(t, page, `() => {
		const view = document.querySelector('#knowledge-quality-isolated');
		return view.querySelector('[role=alert]').textContent === t('dashboard.api_error') &&
			!!view.querySelector('button[data-kg-open-node="sample"]') && view.querySelector('input').value === '1';
	}`)
	// Finish an obsolete response after the second jump. Even a server that ignores
	// cancellation must not roll the cursor and the inspected node back.
	page.MustEval(`() => {
		const original = window.fetch;
		window.fetch = (url, opts) => {
			if (!String(url).endsWith('quality?limit=6&offset=18')) return original(url, opts);
			return new Promise(resolve => {
				window.finishOldQualityPage = () => {
					window.fetch = original;
					resolve(new Response(JSON.stringify({isolated_nodes: 123,isolated_sample: [{id:'stale'}]})));
				};
			});
		};
	}`)
	jump("4")
	waitForJSBool(t, page, `() => typeof window.finishOldQualityPage === 'function'`)
	jump("21")
	waitForJSBool(t, page, `() => !!document.querySelector('#knowledge-quality-isolated button[data-kg-open-node="seventh"]')`)
	page.MustEval(`async () => {
		window.finishOldQualityPage();
		await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
	}`)
	if !page.MustEval(`() => {
		const view = document.querySelector('#knowledge-quality-isolated');
		const field = view.querySelector('input');
		const range = view.querySelector('caption').textContent;
		const pager = view.querySelector('form');
		return field.value === '2' && field.max === '2' && view.querySelector('[data-page-next]').disabled &&
			range === t('dashboard.audit_page_meta', {start: 7,end: 7,total: 7}) &&
			pager.scrollWidth <= pager.clientWidth+1 && !pager.innerText.includes('dashboard.') &&
			pager.querySelectorAll('button').length === 3 && view.scrollWidth <= view.clientWidth+1;
	}`).Bool() {
		t.Fatal("knowledge page jump, totals or narrow controls are incorrect")
	}
	page.MustElement(isolated + " button[data-kg-open-node]").MustFocus()
	page.Keyboard.MustType(input.Enter)
	waitForJSBool(t, page, `() => document.querySelector('#kgDetailBody').textContent.includes('example source')`)
	page.Keyboard.MustType(input.Escape)
	waitForJSBool(t, page, `() => document.activeElement.matches('button[data-kg-open-node="seventh"]')`)
	if page.MustEval(`() => !!document.querySelector('#knowledge-quality-id-duplicates caption')`).Bool() {
		t.Fatal("a complete group list must not be captioned as a sample")
	}
	for _, name := range []string{"untyped", "generic", "duplicates"} {
		page.MustElement("#knowledge-quality-" + name + " [data-page-next]").MustClick()
		page.MustElement("#knowledge-quality-" + name + " [data-kg-open-node=\"" + name + "-seven\"]").MustWaitVisible()
	}
	if !page.MustEval(`() => ['untyped', 'generic', 'duplicates', 'isolated'].every(name => {
		const root = document.getElementById('knowledge-quality-' + name);
		return root.querySelector('input').value === '2' && !root.querySelector('[data-kg-merge-source]') &&
			!!root.querySelector('[data-kg-open-node="' + (name === 'isolated' ? 'seventh' : name + '-seven') + '"]');
	}) && !!document.querySelector('#knowledge-quality-id-duplicates [data-kg-open-node="storagenode"]')`).Bool() {
		t.Fatal("changing one quality list affected another or enabled a label merge")
	}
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
