package ui

import (
	"fmt"
	"net/http"
	"strings"
	"sync/atomic"
	"testing"
)

func TestDesktopStoreConnectionStatesBrowser(t *testing.T) {
	var listings, writes atomic.Int32
	fixture := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			writes.Add(1)
			http.Error(w, "unexpected mutation", http.StatusMethodNotAllowed)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		switch strings.TrimPrefix(r.URL.Path, "/api/desktop/store/") {
		case "catalog":
			listings.Add(1)
			fmt.Fprint(w, `{"catalog":[
				{"id":"uptime-kuma","name":"Uptime Kuma","image":"fixture","description":"Example"},
				{"id":"n8n","name":"n8n","image":"fixture","description":"Example"},
				{"id":"bytestash","name":"ByteStash","image":"fixture","description":"Example"},
				{"id":"olivetin","name":"OliveTin","image":"fixture","description":"Example"}],
				"installed":[{"app_id":"uptime-kuma","status":"running"},{"app_id":"n8n","status":"running","update_required":true},
					{"app_id":"bytestash","status":"running"},{"app_id":"olivetin","status":"running"}],
				"docker_available":true,"mutations_allowed":true}`)
		case "apps/uptime-kuma/integration":
			fmt.Fprint(w, `{"revision":"1","url":"http://local.test","state":"error","conflict":true,"read":false}`)
		case "apps/n8n/integration":
			fmt.Fprint(w, `{"revision":"1","state":"setup_required"}`)
		case "apps/bytestash/integration":
			fmt.Fprint(w, `{"revision":"1","state":"error","conflict":true,"message":"Fixture probe failed"}`)
		default:
			http.NotFound(w, r)
		}
	})
	page := desktopAuditBrowserWithAPI(t, map[string]http.Handler{"/api/desktop/store/": fixture})
	defer page.Close()
	page.MustEval(`()=>auditTest.openApp('software-store')`)
	page.MustWait(`()=>document.querySelectorAll('.vd-store-card [data-action=integration]').length===4 &&
		!document.querySelector('.vd-store [data-action=refresh][aria-busy=true]')`)
	for _, width := range []int{1280, 390} {
		page.MustSetViewport(width, 844, 1, false)
		page.MustEval(`()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))`)
		errs := page.MustEval(`()=>{
			const problems=[], card=id=>document.querySelector('.vd-store-card[data-app-id="'+id+'"]');
			const reload=document.querySelector('.vd-store [data-action=refresh]');
			if(reload?.getAttribute('aria-label')!=='App-Liste neu laden')problems.push('reload label');
			for(const [id,status,name] of [['uptime-kuma','ig_separate','Uptime Kuma'],['n8n','ig_setup_required','n8n'],['bytestash','ig_error','ByteStash'],['olivetin','ig_unknown','OliveTin']]){
				const c=card(id), chip=c.querySelector('[data-action=integration]'), update=c.querySelector('[data-action=update]');
				const label=chip.getAttribute('aria-label');
				if(!label.includes(name)||!label.includes('Agent')||!label.includes(t('desktop.store.'+status)))problems.push(id+' state '+label);
				if(update?.getAttribute('aria-label')!=='Paket '+name+' aktualisieren')problems.push(id+' package label');
				if(['n8n','bytestash'].includes(id)&&!c.textContent.includes(t('desktop.store.first_'+id)))problems.push(id+' owner hint');
				if([c,chip,update].some(el=>el.scrollWidth>el.clientWidth+2))problems.push(id+' overflow');
			}
			return [...problems,...window.fixtureErrors].join(', ');
		}`).String()
		if errs != "" {
			t.Fatalf("Store at %d px: %s", width, errs)
		}
	}
	page.MustElement(`.vd-store-card[data-app-id="uptime-kuma"] [data-action=integration]`).MustClick()
	page.MustElement(`[data-ig-status]`)
	if !page.MustEval(`()=>{
		const form=document.querySelector('[data-ig-status]').closest('form');
		return form.querySelector('[data-ig-status]').textContent==='Separat eingerichtet' &&
			form.textContent.includes(t('desktop.store.ig_help_uptime-kuma')) && !form.elements.select_store_instance.checked;
	}`).Bool() {
		t.Fatal("Store must distinguish the manual connection and keep switching opt-in")
	}
	page.MustElement(`[data-ig-close]`).MustClick()
	page.MustElement(`.vd-store [data-action=refresh]`).MustClick()
	page.MustWait(`()=>!document.querySelector('.vd-store [data-action=refresh][aria-busy=true]')`)
	if listings.Load() < 2 || writes.Load() != 0 {
		t.Fatalf("catalog refresh made %d reads and %d writes", listings.Load(), writes.Load())
	}
}
