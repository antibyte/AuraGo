package ui

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
)

func TestDesktopInfraDockerManagerTargetBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	first, second := strings.Repeat("a", 64), strings.Repeat("a", 63)+"b"
	missing := strings.Repeat("a", 63) + "c"
	atlas := newInfraAppBrowserFixture()
	atlas.capabilities = map[string]bool{"write": false, "source_edit": false, "control": false}
	for _, entry := range []struct{ id, target string }{{"web", first}, {"worker", second}, {"gone", missing}, {"engine", "local"}} {
		node := infraPanelsNode(entry.id, "container", entry.id, "container", "", nil, nil)
		if entry.id == "engine" {
			node["kind"], node["icon"] = "device", "nas"
		}
		node["app_links"] = []any{map[string]any{"app": "docker-manager", "target_id": entry.target}}
		atlas.nodes = append(atlas.nodes, node)
	}
	manager := newDockerManagerFixture()
	manager.setReadonly(true)
	api := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/docker-manager/hosts/local/containers" || r.Method != http.MethodGet {
			manager.ServeHTTP(w, r)
			return
		}
		// All IDs share the same short prefix. The Infra names need not match Docker names.
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{"status": "ok", "containers": []any{
			dockerManagerContainer("local", "frontend", map[string]any{"id": first[:12], "full_id": first, "compose_project": "shop"}),
			dockerManagerContainer("local", "queue", map[string]any{"id": second[:12], "full_id": second, "state": "exited"}),
		}})
	})
	page := desktopAuditBrowserWithAPI(t, map[string]http.Handler{
		"/api/desktop/infra/": atlas, "/api/desktop/integrations/credentials": atlas, "/api/docker-manager/": api,
	})
	defer page.Close()
	page.MustSetViewport(1600, 1000, 1, false)
	page.MustEval(`()=>localStorage.setItem('docker-manager.ui.v1', JSON.stringify({scope:'h_nas', section:'stacks', filter:'stopped', collapsed:['p:shop']}))`)
	openInfraBrowserApp(page)
	page.MustWait(`()=>!!document.querySelector('[data-infra-app] [data-view="table"]')`)
	page.MustEval(`()=>document.querySelector('[data-infra-app] [data-view="table"]').click()`)
	page.MustWait(`()=>!!document.querySelector('[data-row="web"] [data-select]')`)
	selectAsset := func(id string) {
		t.Helper()
		page.MustEval(`id=>{
			auditTest.openApp('infra');
			document.querySelector('[data-row="'+id+'"] [data-select]').click();
		}`, id)
		page.MustWait(`id=>document.querySelector('[data-row="'+id+'"] [aria-current="true"]') &&
			!!document.querySelector('[data-inspector] [data-open-app="docker-manager"]')`, id)
	}
	checkDetail := func(id, name string) {
		t.Helper()
		page.MustWait(`(id,name)=>document.querySelector('[data-dm-app][data-section="containers"][data-readonly="true"] [data-drawer]:not([hidden]) h2')?.textContent===name &&
			!!document.querySelector('[data-drawer] [data-tab="overview"][aria-selected="true"]') &&
			!!document.querySelector('.dm-row[data-row-key="local/'+id+'"]')`, id, name)
		if n := page.MustEval(`()=>document.querySelectorAll('[data-dm-app]').length`).Int(); n != 1 {
			t.Fatalf("got %d Docker Manager windows, want one", n)
		}
	}
	selectAsset("web")
	page.MustEval(`()=>document.querySelector('[data-inspector] [data-action="open-first-app"]').click()`)
	checkDetail(first, "frontend")

	// A second launch replaces the previous selection and clears a conflicting search.
	page.MustEval(`()=>{const input=document.querySelector('[data-dm-app] [data-search]');input.value='frontend';input.dispatchEvent(new Event('input',{bubbles:true}))}`)
	selectAsset("worker")
	page.MustEval(`()=>document.querySelector('.infra-app-link[data-open-app="docker-manager"]').click()`)
	checkDetail(second, "queue")

	// A device link opens the whole list through the same desktop context menu as a map card.
	selectAsset("engine")
	page.MustEval(`()=>document.querySelector('[data-row="engine"]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:400,clientY:320}))`)
	page.MustWait(`()=>!!document.querySelector('.vd-context-menu [data-context-action="app-0"]')`)
	page.MustEval(`()=>document.querySelector('.vd-context-menu [data-context-action="app-0"]').click()`)
	page.MustWait(`()=>auditTest.state.windows.get(auditTest.state.activeWindowId)?.appId==='docker-manager' &&
		document.querySelector('[data-drawer]').hidden && document.querySelectorAll('.dm-row').length===2`)

	selectAsset("gone")
	page.MustEval(`()=>document.querySelector('[data-inspector] [data-action="open-first-app"]').click()`)
	page.MustWait(`()=>document.querySelector('[data-drawer]').hidden &&
		[...document.querySelectorAll('.dm-toast')].some(item=>item.textContent===fixtureWords['docker_manager.error_container_not_found'])`)
	if requests := manager.joined(); strings.Contains(requests, "/hosts/h_nas/containers") || strings.Contains(requests, "/containers/") {
		t.Fatalf("unexpected host or container action during navigation: %s", requests)
	}
	requireInfraBrowserClean(t, page)
}

func TestDesktopInfraDockerManagerDraftBrowser(t *testing.T) {
	page := desktopAuditBrowserWithAPI(t, map[string]http.Handler{
		"/api/docker-manager/":                newDockerManagerFixture(),
		"/js/vendor/codemirror-bundle.esm.js": http.NotFoundHandler(),
	})
	defer page.Close()
	page.MustEval(`()=>{
		localStorage.setItem('docker-manager.ui.v1', JSON.stringify({section:'stacks',scope:'local'}));
		auditTest.openApp('docker-manager');
	}`)
	page.MustElement(`.dm-srow-main[data-stack-key="local/shop"]`).MustClick()
	page.MustElement(`[data-action="stack-tab"][data-tab="compose"]`).MustClick()
	page.MustWait(`()=>document.querySelector('[data-ed-surface="compose"] textarea')?.value.includes('nginx:latest')`)
	page.MustEval(`()=>{
		const editor=document.querySelector('[data-ed-surface="compose"] textarea');
		editor.value+='# unsaved';
		editor.dispatchEvent(new Event('input',{bubbles:true}));
	}`)
	page.MustWait(`()=>!!document.querySelector('[data-action="stack-tab"][data-tab="compose"] .dm-dirty')`)
	// Targeted launches should leave this draft alone and reuse the second window.
	page.MustEval(`()=>{
		const target={section:'containers',host_id:'local'};
		auditTest.openApp('docker-manager',target);
		auditTest.openApp('docker-manager',target);
	}`)
	page.MustWait(`()=>!!document.querySelector('[data-dm-app][data-section="containers"] .dm-row')`)
	if !page.MustEval(`()=>document.querySelectorAll('[data-dm-app]').length===2 &&
		document.querySelector('[data-dm-app][data-section="stacks"] [data-ed-surface="compose"] textarea')?.value.endsWith('# unsaved')`).Bool() {
		t.Fatal("opening the container list displaced the draft or duplicated the target window")
	}
	requireInfraBrowserClean(t, page)
}
