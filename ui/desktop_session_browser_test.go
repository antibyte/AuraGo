package ui

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"sync"
	"testing"
	"time"

	"aurago/internal/desktop"
	"github.com/go-rod/rod/lib/proto"
)

func TestDesktopSessionRestoreBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	html := regexp.MustCompile(`(?s)<script\b[^>]*>.*?</script>`).ReplaceAllString(readDesktopAssetText(t, "desktop.html"), "")
	html = regexp.MustCompile(`\{\{[^}]*\}\}`).ReplaceAllString(html, "")
	html = strings.Replace(html, "</body>", `<script>
window.fixtureErrors=[];
addEventListener('error', e=>fixtureErrors.push(e.message));
addEventListener('unhandledrejection', e=>fixtureErrors.push(String(e.reason)));
window.t=key=>key;
window.WebSocket=class extends EventTarget { close(){} };
</script><script src="/js/shared/lazy-assets.js"></script><script src="/js/desktop/core/module-loader.js"></script><script src="/session-shell.js"></script></body>`, 1)
	shell := readDesktopAssetText(t, "js/desktop/bundles/main.bundle.js")
	cut := strings.LastIndex(shell, "    ensureDesktopRadialMenuAnchor();")
	if cut < 0 {
		t.Fatal("desktop startup seam missing")
	}
	// Keep the real startup sequence, including restoration and URL app routing.
	shell = shell[:cut] + `window.sessionTest={state,openApp,closeWindow,focusWindow,minimizeWindow,toggleMaximizeWindow,assignWindowSpace,switchSpace,captureSessionSnapshot,persistSessionSnapshot,setDockPins,setDefaultAppForExtension};` + shell[cut:]
	settings := desktop.DesktopSettingDefaults()
	layout := desktop.DefaultWorkspaceLayout()
	storeLayout := func() {
		encoded, _ := json.Marshal(layout)
		settings[desktop.WorkspaceLayoutSettingKey] = string(encoded)
	}
	storeLayout()
	for key, value := range map[string]string{"windows.restore_session": "false", "windows.animations": "false", "pet.enabled": "false", "phone_gadget.enabled": "false", "desktop.show_widgets": "false", "appearance.theme": "fruity", "appearance.fruity_mode": "dark"} {
		settings[key] = value
	}
	var mu sync.Mutex
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(Content)))
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, r *http.Request) { fmt.Fprint(w, html) })
	mux.HandleFunc("/session-shell.js", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/javascript")
		fmt.Fprint(w, shell)
	})
	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/api/desktop/bootstrap":
			json.NewEncoder(w).Encode(map[string]interface{}{"enabled": true, "builtin_apps": desktop.BuiltinApps(), "installed_apps": []interface{}{}, "widgets": []interface{}{}, "shortcuts": []interface{}{}, "desktop_files": []interface{}{}, "workspace": map[string]interface{}{"readonly": false}, "settings": settings})
		case "/api/desktop/settings":
			if r.Method == http.MethodPut {
				var update struct {
					Key, Value string
					Settings   map[string]string `json:"settings"`
					Revision   *int64            `json:"revision"`
				}
				if err := json.NewDecoder(r.Body).Decode(&update); err != nil || (update.Key == "" && len(update.Settings) == 0) {
					http.Error(w, `{"error":"invalid setting"}`, http.StatusBadRequest)
					return
				}
				if update.Key != "" {
					update.Settings = map[string]string{update.Key: update.Value}
				}
				protected := false
				for key := range update.Settings {
					protected = protected || key == "session.windows" || key == "appearance.wallpaper" || key == "appearance.wallpaper_by_space"
				}
				if protected && (update.Revision == nil || *update.Revision != layout.Revision) {
					w.WriteHeader(http.StatusConflict)
					json.NewEncoder(w).Encode(map[string]interface{}{"code": "workspace_revision_conflict", "state": desktop.WorkspaceState{Layout: layout, Settings: settings}})
					return
				}
				for key, value := range update.Settings {
					settings[key] = value
				}
				if protected {
					layout.Revision++
					storeLayout()
				}
			}
			json.NewEncoder(w).Encode(map[string]interface{}{"settings": settings, "workspace": desktop.WorkspaceState{Layout: layout, Settings: settings}})
		case "/api/desktop/workspaces":
			json.NewEncoder(w).Encode(desktop.WorkspaceState{Layout: layout, Settings: settings})
		default:
			fmt.Fprint(w, `{"status":"ok","files":[],"pets":[],"settings":{},"enabled":false}`)
		}
	})
	server := httptest.NewServer(mux)
	defer server.Close()
	page := newSmokeBrowser(t).MustPage().Timeout(50 * time.Second)
	defer page.Close()
	page.MustSetViewport(1440, 1000, 1, false)
	waitBoot := func() {
		t.Helper()
		page.MustWaitLoad()
		page.MustWait(`()=>!!(window.sessionTest?.state.ws || window.fixtureErrors?.length)`)
		if errors := page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str(); errors != "[]" {
			t.Fatal(errors)
		}
	}
	snapshot := func() string {
		t.Helper()
		return page.MustEval(`()=>{const s=sessionTest.captureSessionSnapshot();s.windows.forEach(w=>delete w.z);s.windows.sort((a,b)=>a.appId.localeCompare(b.appId)||a.left-b.left);return JSON.stringify(s);}`).Str()
	}
	toggleRestore := func() {
		t.Helper()
		label := page.MustElement(`label:has([data-setting-key="windows.restore_session"])`)
		point := label.MustEval(`function(){const r=this.getBoundingClientRect();if(!this.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))throw Error('restore toggle is covered');return [r.x+r.width/2,r.y+r.height/2];}`).Arr()
		page.Mouse.MustMoveTo(point[0].Num(), point[1].Num()).MustClick(proto.InputMouseButtonLeft)
	}
	page.MustNavigate(server.URL + "/fixture")
	waitBoot()
	page.MustEval(`async()=>{
        await AuraDesktopModules.loadAppAssets('settings');
        await AuraDesktopModules.loadAppAssets('files');
        sessionTest.openApp('settings',{category:'windows'});
        sessionTest.openApp('files');
        const first=[...sessionTest.state.windows.values()].at(-1);
        Object.assign(first.element.style,{left:'120px',top:'90px',width:'700px',height:'620px'});
        sessionTest.minimizeWindow(first.id);
        await new Promise(r=>setTimeout(r,10));
        sessionTest.openApp('files',{forceNew:true});
        const second=[...sessionTest.state.windows.values()].at(-1);
        Object.assign(second.element.style,{left:'440px',top:'110px',width:'700px',height:'600px'});
        sessionTest.assignWindowSpace(second,'2');
        sessionTest.toggleMaximizeWindow(second.id);
        sessionTest.focusWindow([...sessionTest.state.windows.keys()][0]);
    }`)
	// Toggle the actual settings control; enabling must capture already-open windows.
	toggleRestore()
	page.MustWait(`()=>!!sessionTest.state.bootstrap.settings['session.windows']`)
	expected := snapshot()
	if strings.Contains(expected, `"viewportRestoreSize"`) {
		t.Fatalf("resizable app session unexpectedly contains a viewport restore target: %s", expected)
	}
	mu.Lock()
	persisted := settings["session.windows"]
	mu.Unlock()
	if !strings.Contains(persisted, `"appId":"files"`) {
		t.Fatalf("enabling restoration did not save open windows: %s", persisted)
	}
	page.MustReload()
	waitBoot()
	if actual := snapshot(); actual != expected {
		t.Fatalf("reload changed windows/bounds/state:\nwant %s\ngot  %s", expected, actual)
	}
	// A deep link must retain the restored session and reuse its settings window.
	page.MustNavigate(server.URL + "/fixture?app=settings")
	waitBoot()
	if actual := snapshot(); actual != expected {
		t.Fatalf("app deep link lost the session:\nwant %s\ngot  %s", expected, actual)
	}
	// Closing an app launched by a URL must stay closed when the session reloads.
	page.MustNavigate(server.URL + "/fixture?app=svg-magic&keep=one&keep=two#launch")
	waitBoot()
	page.MustElement(`.vd-window[data-app-id="svg-magic"] .svg-magic`)
	page.MustEval(`async()=>{
        const svg=[...sessionTest.state.windows.values()].find(w=>w.appId==='svg-magic');
        await sessionTest.closeWindow(svg.id);
    }`)
	page.MustWait(`()=>![...sessionTest.state.windows.values()].some(w=>w.appId==='svg-magic')`)
	page.MustReload()
	waitBoot()
	if reopened := page.MustEval(`()=>[...sessionTest.state.windows.values()].some(w=>w.appId==='svg-magic')`).Bool(); reopened {
		t.Fatal("reloading the desktop reopened the closed SVG Magic window")
	}
	if url := page.MustEval(`()=>location.search+location.hash`).Str(); url != "?keep=one&keep=two#launch" {
		t.Fatalf("launch URL retained or lost unrelated parameters: %s", url)
	}
	// Reload immediately after a change, while the 800 ms debounce is pending.
	page.MustEval(`()=>{
        const w=[...sessionTest.state.windows.values()].find(w=>w.appId==='files'&&w.maximized);
        sessionTest.toggleMaximizeWindow(w.id);
        if(w.element.style.left!=='440px'||w.element.style.top!=='110px')throw Error('maximized window lost its normal position');
        Object.assign(w.element.style,{left:'360px',top:'80px',width:'710px',height:'620px'});
        sessionTest.switchSpace('2');
    }`)
	expected = snapshot()
	page.MustNavigate(server.URL + "/fixture")
	waitBoot()
	if actual := snapshot(); actual != expected {
		t.Fatalf("reload lost pending geometry or active space:\nwant %s\ngot  %s", expected, actual)
	}
	// The same shell writer is used by dock pins and file associations.
	page.MustEval(`async()=>{await sessionTest.setDockPins(['calculator','settings']);await sessionTest.setDefaultAppForExtension('txt','editor');}`)
	mu.Lock()
	dock, defaults := settings["appearance.dock_pins"], settings["files.default_apps"]
	mu.Unlock()
	if dock != `["calculator","settings"]` || defaults != `{"txt":"editor"}` {
		t.Fatalf("shared settings writer failed: dock=%s defaults=%s", dock, defaults)
	}
	// Disabling the setting must survive reload and leave the desktop empty.
	page.MustEval(`()=>{sessionTest.switchSpace('1');sessionTest.openApp('settings',{category:'windows'});}`)
	toggleRestore()
	page.MustWait(`()=>sessionTest.state.bootstrap.settings['windows.restore_session']==='false'`)
	page.MustReload()
	waitBoot()
	if count := page.MustEval(`()=>sessionTest.state.windows.size`).Int(); count != 0 {
		t.Fatalf("restore disabled but reopened %d windows", count)
	}
	if got := page.MustEval(`()=>JSON.stringify([...document.querySelectorAll('.vd-dock-button[data-app-id]')].slice(0,2).map(button=>button.dataset.appId))`).Str(); got != `["calculator","settings"]` {
		t.Fatalf("reload changed the ordered dock pins: %s", got)
	}
	// Restore the calculator's registered desktop size after a session is saved
	// while the viewport is short. Keep this probe isolated from the user-sized
	// windows above so the generic window restore contract is checked separately.
	page.MustEval(`async()=>{
        await AuraDesktopModules.loadAppAssets('settings');
        sessionTest.openApp('settings',{category:'windows'});
    }`)
	toggleRestore()
	page.MustWait(`()=>sessionTest.state.bootstrap.settings['windows.restore_session']==='true'`)
	page.MustEval(`async()=>{
        const w=[...sessionTest.state.windows.values()].find(w=>w.appId==='settings');
        if(w) await sessionTest.closeWindow(w.id);
        await sessionTest.persistSessionSnapshot();
    }`)
	page.MustWait(`()=>sessionTest.state.windows.size===0`)
	page.MustSetViewport(390, 844, 1, false)
	page.MustEval(`async()=>{
        await AuraDesktopModules.loadAppAssets('calculator');
        sessionTest.openApp('calculator');
    }`)
	page.MustWait(`()=>[...sessionTest.state.windows.values()].some(w=>w.appId==='calculator')`)
	if got := page.MustEval(`()=>JSON.stringify([...sessionTest.state.windows.values()].find(w=>w.appId==='calculator')?.viewportRestoreSize||null)`).Str(); got != `{"width":380,"height":640}` {
		t.Fatalf("calculator did not retain its registered desktop size: %s", got)
	}
	page.MustSetViewport(844, 390, 1, false)
	page.MustWait(`()=>{const w=[...sessionTest.state.windows.values()].find(w=>w.appId==='calculator');return !!w&&parseInt(w.element.style.height,10)<w.viewportRestoreSize.height}`)
	page.MustEval(`async()=>{await sessionTest.persistSessionSnapshot();}`)
	if got := page.MustEval(`()=>JSON.stringify(sessionTest.captureSessionSnapshot().windows)`).Str(); !strings.Contains(got, `"viewportRestoreSize":{"width":380,"height":640}`) || strings.Count(got, `"appId":"`) != 1 {
		t.Fatalf("landscape snapshot lost the isolated calculator restore target: %s", got)
	}
	page.MustReload()
	waitBoot()
	got := page.MustEval(`()=>{const w=[...sessionTest.state.windows.values()].find(w=>w.appId==='calculator');return JSON.stringify({target:w?.viewportRestoreSize,height:parseInt(w?.element.style.height,10)})}`).Str()
	if !strings.Contains(got, `"target":{"width":380,"height":640}`) || !page.MustEval(`()=>{const w=[...sessionTest.state.windows.values()].find(w=>w.appId==='calculator');return !!w&&parseInt(w.element.style.height,10)<w.viewportRestoreSize.height}`).Bool() {
		t.Fatalf("landscape reload lost the calculator restore target: %s", got)
	}
	page.MustSetViewport(390, 844, 1, false)
	page.MustWait(`()=>{const w=[...sessionTest.state.windows.values()].find(w=>w.appId==='calculator');return !!w&&parseInt(w.element.style.width,10)===380&&parseInt(w.element.style.height,10)===640}`)
}
