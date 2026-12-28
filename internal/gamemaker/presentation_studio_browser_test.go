package gamemaker

import (
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod"
)

// Render the real asset browser and desktop materials; only its HTTP/context host is a fixture.
func presentationStudioRoute(w http.ResponseWriter, r *http.Request) bool {
	if r.URL.Path == "/catalog" {
		index, err := studioIndex()
		if err != nil {
			http.Error(w, err.Error(), 500)
			return true
		}
		fmt.Fprint(w, index.body)
		return true
	}
	if r.URL.Path == "/studio" {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprint(w, presentationStudioFixture)
		return true
	}
	files := map[string]string{
		"/studio.js":  "js/desktop/apps/game-maker-studio-assets.js",
		"/studio.css": "css/desktop-app-game-maker-studio.css",
		"/shell.css":  "css/desktop-shell.bundle.css",
		"/en.json":    "lang/desktop/en.json",
	}
	if file, ok := files[r.URL.Path]; ok {
		b, err := os.ReadFile(filepath.Join("..", "..", "ui", filepath.FromSlash(file)))
		if err != nil {
			http.Error(w, err.Error(), 500)
			return true
		}
		kind := "application/json"
		if strings.HasSuffix(file, ".js") {
			kind = "text/javascript"
		}
		if strings.HasSuffix(file, ".css") {
			kind = "text/css"
		}
		w.Header().Set("Content-Type", kind)
		w.Write(b)
		return true
	}
	return false
}

func checkPresentationStudio(t *testing.T, browser *rod.Browser, url, report string, effects, sounds int) {
	page := browser.MustPage(url + "/studio").Timeout(5 * time.Minute)
	defer page.Close()
	page.MustSetViewport(1366, 768, 1, false)
	page.MustWaitLoad()
	page.MustWait(`n=>Number(document.querySelector('[aria-setsize]')?.getAttribute('aria-setsize'))===n`, effects+sounds)
	page.MustElement(`[data-asset-kind]`).MustSelect("Effects")
	page.MustElement(`[data-presentation="forest-rain"]`).MustClick()
	page.MustWait(`()=>document.querySelector('[data-fx-stage] canvas')&&document.querySelector('[data-fx-status]').textContent!=='Loading…'`)
	for _, theme := range []string{"standard", "fruity-dark", "fruity-light"} {
		page.MustEval(`theme=>{document.body.dataset.theme=theme==='standard'?'standard':'fruity';document.body.dataset.fruityMode=theme.endsWith('light')?'light':'dark'}`, theme)
		for _, dim := range []string{"3d", "2d"} {
			page.MustElement(`[data-fx-dimension]`).MustSelect(dim)
			page.MustWait(`()=>document.querySelectorAll('[data-fx-stage] canvas').length===1`)
			page.MustScreenshot(filepath.Join(report, "studio-"+theme+"-"+dim+".png"))
		}
	}
	page.MustElement(`[data-select-presentation="forest-rain"]`).MustClick()
	if os.Getenv("GAMEMAKER_PRESENTATION_GALLERY") == "1" {
		manifest, err := readPresentationPack(EffectsPackID)
		if err != nil {
			t.Fatal(err)
		}
		for _, asset := range manifest.Assets {
			page.MustElement(`[data-presentation="` + asset.ID + `"]`).MustClick()
			for _, dim := range []string{"3d", "2d"} {
				page.MustElement(`[data-fx-dimension]`).MustSelect(dim)
				page.MustWait(`()=>document.querySelectorAll('[data-fx-stage] canvas').length===1&&document.querySelector('[data-fx-status]').textContent==='Click the scene to trigger the effect'`)
				frames := 25
				if asset.ID == "hit-flash" || asset.ID == "muzzle-flash" {
					frames = 1
				}
				page.MustEval(`n=>new Promise(resolve=>{function tick(){if(--n<=0)resolve();else requestAnimationFrame(tick)}requestAnimationFrame(tick)})`, frames)
				page.MustScreenshot(filepath.Join(report, "effect-"+dim+"-"+asset.ID+".png"))
			}
			t.Log("rendered", asset.ID)
		}
		for _, quality := range []string{"Low", "Medium", "High", "Auto"} {
			page.MustElement(`[data-fx-quality]`).MustSelect(quality)
			page.MustElement(`[data-fx-play]`).MustClick()
		}
	}
	page.MustElement(`[data-select-presentation="teleport"]`).MustClick()
	page.MustElement(`[data-asset-kind]`).MustSelect("Sounds")
	page.MustWait(`n=>document.querySelectorAll('[data-presentation]').length===n`, sounds)
	if page.MustElement(`[data-select-presentation="teleport"]`).MustProperty("checked").Bool() {
		t.Fatal("effect selection also marked the identically named sound")
	}
	page.MustElement(`[data-select-presentation="respawn"]`).MustClick()
	page.MustElement(`[data-presentation="respawn"]`).MustClick()
	page.MustWait(`()=>document.querySelector('[data-fx-parameters] select')?.value==='respawn'`)
	if !page.MustEval(`()=>window.state.selectedPresentation.sounds.some(s=>s.sound==='respawn'&&s.event==='respawn')&&document.querySelector('[data-fx-parameters] select').value==='respawn'`).Bool() {
		t.Fatal("respawn sound should default to the respawn event")
	}
	page.MustElement(`[data-asset-category]`).MustSelect("Sounds · Interface")
	if !page.MustEval(`()=>{const rows=[...document.querySelectorAll('[data-presentation]')];return rows.length===21&&rows.every(row=>row.dataset.presentation.startsWith('ui-'))}`).Bool() {
		t.Fatal("interface category did not isolate all 21 UI sounds")
	}
	page.MustElement(`[data-asset-search]`).MustInput("ui-confirm")
	page.MustWait(`()=>document.querySelectorAll('[data-presentation]').length===1`)
	page.MustElement(`[data-select-presentation="ui-confirm"]`).MustClick()
	page.MustElement(`[data-presentation="ui-confirm"]`).MustClick()
	page.MustElement(`[data-fx-play]`).MustClick()
	page.MustWait(`()=>document.querySelector('audio').readyState>=2`)
	if !page.MustEval(`()=>window.state.selectedPresentation.sounds.some(s=>s.sound==='ui-confirm'&&s.event==='ui')&&document.querySelector('[data-fx-status]').textContent.includes(' ms')`).Bool() {
		t.Fatal("UI sound binding or duration missing")
	}
	page.MustEval(`()=>{const search=document.querySelector('[data-asset-search]');search.value='';search.dispatchEvent(new Event('input'))}`)
	page.MustElement(`[data-asset-category]`).MustSelect("All categories")
	page.MustElement(`[data-select-presentation="bow-shot"]`).MustClick()
	page.MustElement(`[data-select-presentation="rifle"]`).MustClick()
	page.MustElement(`[data-presentation="rifle"]`).MustClick()
	page.MustElement(`[data-fx-play]`).MustClick()
	page.MustWait(`()=>document.querySelector('audio').readyState>=2`)
	if !page.MustEval(`()=>window.state.selectedPresentation.environment==='forest-rain'&&['rifle','bow-shot'].every(id=>window.state.selectedPresentation.sounds.some(s=>s.sound===id&&s.event==='shot'))`).Bool() {
		t.Fatal("studio selection lost")
	}
	page.MustEval(`()=>{window.previousAudio=document.querySelector('audio')}`)
	page.MustElement(`[data-presentation="rain-heavy"]`).MustClick()
	if !page.MustEval(`()=>window.previousAudio.paused&&!window.previousAudio.getAttribute('src')&&document.querySelectorAll('audio').length===1`).Bool() {
		t.Fatal("sound preview leaked")
	}
	page.MustSetViewport(390, 844, 2, true)
	page.MustScreenshot(filepath.Join(report, "studio-touch.png"))
	if !page.MustEval(`()=>document.documentElement.scrollWidth<=innerWidth`).Bool() {
		t.Fatal("studio horizontal overflow")
	}
	if !page.MustEval(`() => {
		const ids = [...document.querySelectorAll('[data-select-presentation]:not(:checked)')].map(e=>e.dataset.selectPresentation);
		const pick = id => document.querySelector('[data-select-presentation="'+id+'"]').click();
		for (const id of ids.slice(0,40-window.state.selectedPresentation.sounds.length)) pick(id);
		const snapshot = GameMakerStudioAssets.selectionSnapshot(window.state);
		if (snapshot.presentation.sounds.length !== 40) return false;
		pick('ui-drop');
		return window.state.selectedPresentation.sounds.length === 40 &&
		    !document.querySelector('[data-select-presentation="ui-drop"]').checked &&
		    window.errors.pop() === 'Select up to 40 sounds.';
	}`).Bool() {
		t.Fatal("sound selection exceeded its limit or lost stored bindings")
	}
	page.MustEval(`()=>window.state.assetBrowserCleanup()`)
	if e := page.MustEval(`()=>JSON.stringify(window.errors)`).String(); e != "[]" {
		t.Fatal(e)
	}
}

const presentationStudioFixture = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/shell.css"><link rel="stylesheet" href="/studio.css"><style>html,body{margin:0;width:100%;height:100%;overflow:hidden}#host{position:absolute;inset:0}</style></head><body class="desktop-body" data-theme="standard"><div id="host" class="gm-studio"></div><script>window.errors=[];addEventListener('error',e=>window.errors.push(e.message));addEventListener('unhandledrejection',e=>window.errors.push(String(e.reason)))</script><script src="/studio.js"></script><script type="module">
const dict=await(await fetch('/en.json')).json(),host=document.getElementById('host');
const t=key=>dict[key]||key,esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
window.state={container:host,context:{t,esc},api:{assetPacks:async()=>({packs:(await(await fetch('/catalog')).json()).packs.filter(p=>['effect','audio'].includes(p.kind))}),modelPack:async id=>(await fetch('/packs/'+id+'/manifest.json')).json(),assetPackFileURL:(id,file)=>id==='runtime'?'/runtime/'+file:'/packs/'+id+'/'+file}};
GameMakerStudioAssets.show(window.state,{showModal(state,html,setup){host.innerHTML='<div class="gm-modal-layer">'+html+'</div>';setup(host.firstChild)},modalError(layer,message){window.errors.push(message)}});
</script></body></html>`
