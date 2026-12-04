package ui

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// The Gallery image context menu offers "set as desktop wallpaper". The action must
// hand the mount-qualified desktop path ("file:Photos/…") to the shell's
// saveDesktopWallpaper helper and confirm the change; readonly desktops keep the
// entry visible but disabled and a multi-selection never offers it.
func TestDesktopGalleryWallpaperContextMenuBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := newSmokeBrowser(t).MustPage(galleryWallpaperBrowserOrigin(t)).Timeout(90 * time.Second)
	defer page.MustClose()
	page.MustSetViewport(1200, 860, 1, false)
	page.MustWaitLoad()
	waitForJSBool(t, page, `()=>!!document.querySelector('[data-gallery-item]')`)

	result := page.MustEval(`async()=>{
 const card=document.querySelector('[data-gallery-item]');
 const rect=card.getBoundingClientRect();
 card.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:rect.left+8,clientY:rect.top+8}));
 const items=window.menu||[];
 const entry=items.find(item=>item&&item.id==='set-wallpaper');
 if(!entry)return {found:false,ids:items.map(item=>item&&item.id)};
 const applied=await entry.action();
 return {found:true,label:entry.label,disabled:!!entry.disabled,applied,wallpaper:window.wallpaper,toast:(window.toasts[0]||{}).message||''};
}`)
	if !result.Get("found").Bool() {
		t.Fatalf("single-image context menu must offer the wallpaper action: %s", result.JSON("", ""))
	}
	if got := result.Get("label").Str(); got != "Als Hintergrundbild festlegen" {
		t.Fatalf("wallpaper action label = %q, want the German locale string", got)
	}
	if result.Get("disabled").Bool() {
		t.Fatal("wallpaper action must stay enabled on a writable desktop")
	}
	if !result.Get("applied").Bool() {
		t.Fatalf("wallpaper action did not report success: %s", result.JSON("", ""))
	}
	if got := result.Get("wallpaper").Str(); got != "file:Photos/photo-0.png" {
		t.Fatalf("wallpaper value = %q, want the mount-qualified gallery path", got)
	}
	if toast := result.Get("toast").Str(); !strings.Contains(toast, "ist jetzt das Hintergrundbild") {
		t.Fatalf("wallpaper confirmation = %q, want the German success message", toast)
	}

	// A multi-selection has no single image to apply.
	multi := page.MustEval(`()=>{
 const cards=[...document.querySelectorAll('[data-gallery-item]')].slice(0,2);
 for(const card of cards)card.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,ctrlKey:true}));
 const rect=cards[0].getBoundingClientRect();
 cards[0].dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:rect.left+8,clientY:rect.top+8}));
 return {ids:(window.menu||[]).map(item=>item&&item.id),selected:document.querySelectorAll('.vd-gallery-card.is-selected').length};
}`)
	if multi.Get("selected").Int() < 2 {
		t.Fatalf("ctrl-click must select two tiles before the multi-selection check: %s", multi.JSON("", ""))
	}
	for _, id := range multi.Get("ids").Arr() {
		if id.Str() == "set-wallpaper" {
			t.Fatal("multi-selection context menu must not offer the wallpaper action")
		}
	}

	// Readonly desktops keep the entry but disable it.
	readonly := page.MustEval(`async()=>{
 window.mount(true);
 await new Promise(resolve=>setTimeout(resolve,50));
 const card=document.querySelector('[data-gallery-item]');
 if(!card)return {found:false};
 const rect=card.getBoundingClientRect();
 card.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:rect.left+8,clientY:rect.top+8}));
 const entry=(window.menu||[]).find(item=>item&&item.id==='set-wallpaper');
 return {found:!!entry,disabled:!!(entry&&entry.disabled)};
}`)
	if !readonly.Get("found").Bool() || !readonly.Get("disabled").Bool() {
		t.Fatalf("readonly desktop must show the wallpaper action disabled: %s", readonly.JSON("", ""))
	}
}

func galleryWallpaperBrowserOrigin(t *testing.T) string {
	t.Helper()
	translations := mustReadUIFile(t, "lang/desktop/de.json")
	scripts := ""
	for _, name := range []string{"gallery-library", "gallery-metadata", "gallery-view", "gallery-wallpaper", "gallery-menus", "gallery-lightbox", "gallery"} {
		scripts += `<script src="/js/desktop/apps/` + name + `.js"></script>`
	}
	markup := `<!doctype html><html lang="de"><meta charset="utf-8"><link rel="stylesheet" href="/shared-variables.css"><link rel="stylesheet" href="/shared-components.css"><link rel="stylesheet" href="/css/desktop-shell.bundle.css"><link rel="stylesheet" href="/css/desktop-app-gallery.css"><style>body{margin:0}#host{width:1100px;height:760px;font:14px Arial,sans-serif}</style><body class="desktop-body" data-theme="standard"><div id="host"></div>` + scripts + `<script>
const locale=` + string(translations) + `;
const t=(k,p={})=>Object.entries(p).reduce((s,[key,v])=>s.replaceAll('{{'+key+'}}',String(v)),locale[k]||k);
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
window.files=Array.from({length:4},(_,i)=>({name:'photo-'+i+'.png',path:'Photos/photo-'+i+'.png',web_path:'/image.svg',media_kind:'image',size:1234,mod_time:'2026-10-10T10:00:00Z'}));
window.api=async url=>{if(url.includes('/files?'))return {files:structuredClone(files),has_more:false};if(url.endsWith('/metadata'))return {items:{},empty:{version:'empty',tags:[]}};if(url.endsWith('/categories'))return {categories:[],version:'rules1'};throw Error('Unexpected API '+url)};
window.wallpaper='';window.toasts=[];window.menu=null;
window.mount=readonly=>{GalleryApp.render(document.getElementById('host'),'gallery-test',{t,esc,api,readonly,mediaPreviewURL:()=>'/image.svg',notify:payload=>toasts.push(payload),saveDesktopWallpaper:async value=>{wallpaper=value;return true},showContextMenu:(x,y,items)=>{window.menu=items}})};
window.mount(false);
</script></html>`
	files := http.FileServer(http.Dir("."))
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/" {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			_, _ = w.Write([]byte(markup))
			return
		}
		if r.URL.Path == "/image.svg" {
			w.Header().Set("Content-Type", "image/svg+xml")
			_, _ = w.Write([]byte(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="#416873"/><path d="M0 120L70 25L120 120" fill="#afbfa3"/></svg>`))
			return
		}
		files.ServeHTTP(w, r)
	}))
	t.Cleanup(server.Close)
	return server.URL
}
