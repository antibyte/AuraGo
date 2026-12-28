package ui

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"

	"aurago/internal/gamemaker"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/launcher"
)

func TestGameMakerWorldAssetBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	bin, ok := browserExecutable()
	if !ok {
		t.Fatal("Chrome required")
	}
	catalogBytes, err := os.ReadFile("../internal/gamemaker/asset_packs/catalog.json")
	if err != nil {
		t.Fatal(err)
	}
	var catalog []gamemaker.StudioPack
	if err := json.Unmarshal(catalogBytes, &catalog); err != nil {
		t.Fatal(err)
	}
	for i := range catalog {
		p := &catalog[i]
		if p.Kind == "sprite2d" && p.ManifestSchema != 2 {
			continue
		}
		raw, err := os.ReadFile(filepath.Join("../internal/gamemaker/asset_packs", p.ID, "manifest.json"))
		if err != nil {
			t.Fatal(err)
		}
		var manifest struct {
			Assets []gamemaker.StudioAsset `json:"assets"`
		}
		if err := json.Unmarshal(raw, &manifest); err != nil {
			t.Fatal(err)
		}
		p.Assets = manifest.Assets
	}
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.Dir(".")))
	mux.Handle("/packs/runtime/", http.StripPrefix("/packs/runtime/", http.FileServer(http.Dir("../internal/gamemaker/runtime"))))
	mux.Handle("/packs/", http.StripPrefix("/packs/", http.FileServer(http.Dir("../internal/gamemaker/asset_packs"))))
	mux.HandleFunc("/catalog", func(w http.ResponseWriter, r *http.Request) {
		json.NewEncoder(w).Encode(map[string]any{"packs": catalog})
	})
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/css/desktop-shell.bundle.css"><link rel="stylesheet" href="/css/desktop-app-game-maker-studio.css">
<style>html,body,#app{margin:0;width:100%;height:100%;overflow:hidden}</style>
<body class="desktop-body" data-theme="standard"><div class="gm-studio" id="app"></div>
<script src="/js/desktop/apps/game-maker-studio-models.js"></script><script src="/js/desktop/apps/game-maker-studio-assets.js"></script>
<script>
window.details=[];window.errors=[];addEventListener('error',e=>errors.push(e.message));addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
window.liveURLs=new Set();const create=URL.createObjectURL.bind(URL),revoke=URL.revokeObjectURL.bind(URL);URL.createObjectURL=b=>{const url=create(b);liveURLs.add(url);return url};URL.revokeObjectURL=url=>{liveURLs.delete(url);revoke(url)};
window.livePaints=new Set();const schedule=window.requestAnimationFrame.bind(window),cancel=window.cancelAnimationFrame.bind(window);
window.requestAnimationFrame=fn=>{const id=schedule(t=>{livePaints.delete(id);fn(t)});livePaints.add(id);return id};
window.cancelAnimationFrame=id=>{livePaints.delete(id);cancel(id)};
window.hasInk=canvas=>canvas?.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data.some((n,i)=>i%4===3&&n>0);
window.pausesAndResumes=async(label,stop,play)=>{
    const read=()=>document.querySelector(label).textContent;
    document.querySelector(stop).click();
    const pose=read();
    await new Promise(resolve=>setTimeout(resolve,240));
    if(pose!==read()||livePaints.size!==0)return false;
    document.querySelector(play).click();
    return pose===read()&&livePaints.size===1;
};
(async()=>{const labels=await(await fetch('/lang/desktop/de.json')).json();window.state={container:document.getElementById('app'),selectedAssetSelections:[],selectedAssetDimensions:{},context:{esc:s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';'),t:k=>labels[k]||k},api:{assetPacks:o=>fetch('/catalog',o).then(r=>r.json()),assetPack:(id,o)=>fetch('/packs/'+id+'/sheet.json',o).then(r=>r.json()),assetPackImageURL:id=>'/packs/'+id+'/sheet.png',modelPack:(id,o)=>{details.push(id);return fetch('/packs/'+id+'/manifest.json',o).then(r=>r.json())},assetPackFileURL:(id,f)=>'/packs/'+id+'/'+f}};GameMakerStudioAssets.show(state,{showModal(s,html,ready){const layer=document.createElement('div');layer.className='gm-modal-layer';layer.innerHTML=html;s.container.append(layer);ready(layer)},modalError(_,message){errors.push(message)}})})();
</script>`)
	})
	server := httptest.NewServer(mux)
	defer server.Close()
	launch := launcher.New().Bin(bin).Headless(true).NoSandbox(true).Set("enable-unsafe-swiftshader")
	browser := rod.New().ControlURL(launch.MustLaunch()).MustConnect()
	defer launch.Cleanup()
	defer browser.Close()
	page := browser.MustPage(server.URL + "/fixture").MustWaitLoad().Timeout(70 * time.Second)
	page.MustSetViewport(1920, 1080, 1, false)
	page.MustWait(`()=>document.querySelector('[aria-setsize="984"]') && document.querySelectorAll('.gm-asset-card').length<50`)
	page.MustEval(`()=>{const grid=document.querySelector('[data-asset-cards]');grid.scrollTop=grid.scrollHeight}`)
	page.MustWait(`()=>document.querySelector('[aria-posinset="984"]') && document.querySelectorAll('.gm-asset-card').length<50`)
	if page.MustEval(`()=>details.length`).Int() != 0 {
		t.Fatal("scrolling downloaded a full manifest")
	}
	page.MustEval(`()=>document.querySelector('[data-asset-cards]').scrollTop=0`)
	page.MustWait(`()=>!!document.querySelector('[aria-posinset="1"]')`)
	choose := func(selector, value string) {
		t.Helper()
		if err := page.MustElement(selector).Select([]string{`option[value="` + value + `"]`}, true, rod.SelectorTypeCSSSector); err != nil {
			t.Fatal(err)
		}
	}
	page.MustElement(`[data-pack="human-characters-animated"]`).MustClick()
	page.MustWait(`()=>hasInk(document.querySelector('[data-asset-canvas]'))`)
	choose(`[data-asset-animation]`, "ranger_walk")
	page.MustWait(`()=>/ (9|10|11)$/.test(document.querySelector('[data-asset-frame]').textContent)`)
	if !page.MustEval(`()=>pausesAndResumes('[data-asset-frame]','[data-asset-stop]','[data-asset-play]')`).Bool() {
		t.Fatal("sheet preview lost its playhead on pause")
	}
	choose(`[data-asset-animation]`, "")
	page.MustWait(`()=>livePaints.size===0 && document.querySelector('[data-asset-frame]').textContent.endsWith(' 6')`)
	choose(`[data-asset-category]`, "vehicles-planes-top-down")
	page.MustElement(`[data-pack="vehicles-planes-top-down"]`).MustClick()
	page.MustWait(`()=>document.querySelector('[data-asset-assembly]')?.value==='tank' && hasInk(document.querySelector('[data-asset-canvas]'))`)
	page.MustElement(`[data-asset-play]`).MustClick()
	page.MustWait(`()=>livePaints.size===1`)
	// Same model ID in two packs must remain two distinct selections.
	for _, pack := range []string{"aurago-pirates-topdown", "aurago-pirates-side"} {
		choose(`[data-asset-category]`, pack)
		page.MustElement(`[data-asset-search]`).MustSelectAllText().MustInput("diver brass")
		page.MustWait(`()=>!!document.querySelector('[data-asset-cards] [aria-setsize="1"]')`)
		page.MustElement(`[data-select-entry="people-diver-brass"][data-entry-pack="` + pack + `"]`).MustClick()
	}
	if n := page.MustEval(`()=>state.selectedAssetSelections.length`).Int(); n != 2 {
		t.Fatalf("selection collision: %d", n)
	}
	page.MustElement(`[data-entry="people-diver-brass"][data-entry-pack="aurago-pirates-side"]`).MustClick()
	page.MustWait(`()=>document.querySelector('[data-status]')?.textContent.endsWith(' 1/12') && hasInk(document.querySelector('.gm-asset-stage canvas')) && livePaints.size===0`)
	page.MustElement(`[data-action]`).MustSelect("swim")
	page.MustElement(`[data-play]`).MustClick()
	page.MustWait(`()=>/ [4-8]\/12$/.test(document.querySelector('[data-status]').textContent)`)
	if !page.MustEval(`()=>pausesAndResumes('[data-status]','[data-pause]','[data-play]')`).Bool() {
		t.Fatal("atlas preview lost its playhead on pause")
	}
	choose(`[data-asset-category]`, "aurago-isometric")
	page.MustElement(`[data-asset-search]`).MustSelectAllText().MustInput("adventurer")
	page.MustElement(`[data-entry="people-adventurer"]`).MustClick()
	page.MustWait(`()=>document.querySelector('[data-elevation]')!==null&&livePaints.size===0`)
	page.MustElement(`[data-action]`).MustSelect("walk")
	page.MustElement(`[data-play]`).MustClick()
	choose(`[data-asset-category]`, "aurago-pirates-3d")
	page.MustElement(`[data-asset-search]`).MustSelectAllText().MustInput("sloop")
	page.MustElement(`[data-entry="ships-sloop"]`).MustClick()
	page.MustWait(`()=>document.querySelector('[data-model-status]')?.textContent===state.context.t('game_maker.model_rotate')`)
	page.MustElement(`[data-model-animation]`).MustSelect("damaged")
	page.MustEval(`()=>new Promise(resolve=>setTimeout(resolve,600))`)
	page.MustElement(`[data-model-lod]`).MustSelect("LOD 2")
	if root := os.Getenv("GAMEMAKER_WORLD_REPORTS"); root != "" {
		page.MustScreenshot(filepath.Join(root, "studio-ship-damaged.png"))
	}
	choose(`[data-asset-category]`, "aurago-isometric")
	page.MustElement(`[data-asset-search]`).MustSelectAllText().MustInput("adventurer")
	page.MustElement(`[data-entry="people-adventurer"]`).MustClick()
	page.MustWait(`()=>document.querySelector('[data-elevation]')!==null`)
	for _, theme := range []string{"standard", "light", "dark"} {
		page.MustEval(`theme=>{document.body.dataset.theme=theme==='standard'?'standard':'fruity';document.body.dataset.fruityMode=theme==='standard'?'dark':theme}`, theme)
		for _, width := range []int{1920, 390} {
			page.MustSetViewport(width, 1080, 1, width == 390)
			if !page.MustEval(`()=>document.documentElement.scrollWidth<=innerWidth`).Bool() {
				t.Fatalf("horizontal overflow: %s %d", theme, width)
			}
			if root := os.Getenv("GAMEMAKER_WORLD_REPORTS"); root != "" {
				os.MkdirAll(root, 0750)
				page.MustScreenshot(filepath.Join(root, fmt.Sprintf("studio-%s-%d.png", theme, width)))
			}
		}
	}
	page.MustEval(`()=>state.assetBrowserCleanup()`)
	if !page.MustEval(`()=>liveURLs.size===0&&livePaints.size===0&&errors.length===0`).Bool() {
		t.Fatal(page.MustEval(`()=>({urls:liveURLs.size,paints:livePaints.size,errors})`).JSON("", " "))
	}
}
