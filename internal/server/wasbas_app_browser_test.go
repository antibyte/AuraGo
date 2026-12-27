package server

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	"aurago/internal/desktop"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/launcher"
	"github.com/go-rod/rod/lib/proto"
)

// TestWasBasAppBrowser is exit criterion 1 of WasBas P2 (Part 0 section 2). The real desktop shell and the real
// WasBas modules run in the installed Chrome. The workspace file routes, the WasBas routes and the sandboxed runner
// page come from the real server code. The test creates a project, types a program with an error, fixes it, runs it,
// starts an endless loop, clicks a window title bar during the loop, stops the loop and saves. Gated by
// AURAGO_RUN_BROWSER_SMOKE=1:
//
//	AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run TestWasBasAppBrowser -count=1 -timeout 15m

const (
	wbnbWin      = `.vd-window[data-app-id="wasbas"]`
	wbnbRoot     = wbnbWin + ` [data-wb="app"]`
	wbnbLoop     = "' Smoke\nPrint \"Looping\"\nDo: Loop\n"
	wbnbManifest = "{\n  \"entry\": \"src/main.bas\"\n}\n"
)

// wbnbRunState is the run state the app root exposes as data attributes.
type wbnbRunState struct {
	Run      string `json:"run"`
	Exit     string `json:"exit"`
	Seq      int    `json:"seq"`
	Replaced string `json:"replaced"`
}

func wbnbRead(t *testing.T, name string) string {
	t.Helper()
	data, err := os.ReadFile(filepath.Join("..", "..", "ui", filepath.FromSlash(name)))
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

func wbnbJS(s string) string {
	data, _ := json.Marshal(s)
	return string(data)
}

// wbnbWords merges the English desktop and WasBas words into one map.
func wbnbWords(t *testing.T) map[string]string {
	t.Helper()
	words := map[string]string{}
	for _, dir := range []string{"desktop", "wasbas"} {
		part := map[string]string{}
		if err := json.Unmarshal([]byte(wbnbRead(t, "lang/"+dir+"/en.json")), &part); err != nil {
			t.Fatal(err)
		}
		for key, value := range part {
			words[key] = value
		}
	}
	return words
}

// wbnbPage serves the desktop shell, the ui tree, the real workspace file routes and the real WasBas routes (check,
// build, format, reference, examples, runner page). It opens the page in the installed Chrome and returns it.
func wbnbPage(t *testing.T, s *Server) *rod.Page {
	t.Helper()
	return wbnbPageWith(t, s, nil)
}

// wbnbPageWith is wbnbPage with a hook that changes the Chrome flags before the launch; nil keeps them.
func wbnbPageWith(t *testing.T, s *Server, tune func(*launcher.Launcher)) *rod.Page {
	t.Helper()
	html := regexp.MustCompile(`(?s)<script\b[^>]*>.*?</script>`).ReplaceAllString(wbnbRead(t, "desktop.html"), "")
	html = regexp.MustCompile(`\{\{[^}]*\}\}`).ReplaceAllString(html, "")
	html = strings.Replace(html, "</body>", `<script>window.fixtureWords=`+wbnbRead(t, "lang/desktop/en.json")+`;window.t=(k,v)=>{let s=fixtureWords[k]||k;for(const [key,value] of Object.entries(v||{}))s=s.replaceAll('{{'+key+'}}',value).replaceAll('{'+key+'}',value);return s;};window.fixtureErrors=[];window.failedWasBas=[];addEventListener('error',e=>fixtureErrors.push(e.message));addEventListener('unhandledrejection',e=>fixtureErrors.push(String(e.reason)));window.WebSocket=class extends EventTarget{close(){}};</script><script src="/js/shared/lazy-assets.js"></script><script src="/js/desktop/core/module-loader.js"></script><script src="/audit-shell.js"></script></body>`, 1)
	shell := wbnbRead(t, "js/desktop/bundles/main.bundle.js")
	cut := strings.LastIndex(shell, "    ensureDesktopRadialMenuAnchor();")
	if cut < 0 {
		t.Fatal("startup seam missing in main.bundle.js")
	}
	shell = shell[:cut] + `window.auditTest={state,openApp,closeWindow};` + shell[cut:]
	settings := desktop.DesktopSettingDefaults()
	for key, value := range map[string]string{"windows.restore_session": "false", "windows.animations": "false", "pet.enabled": "false", "phone_gadget.enabled": "false", "desktop.show_widgets": "false"} {
		settings[key] = value
	}

	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.Dir(filepath.Join("..", "..", "ui"))))
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprint(w, html)
	})
	mux.HandleFunc("/audit-shell.js", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/javascript")
		fmt.Fprint(w, shell)
	})
	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.URL.Path == "/api/desktop/bootstrap" {
			var installed []desktop.AppManifest
			var shortcuts []desktop.Shortcut
			if s.Cfg.VirtualDesktop.AllowGeneratedApps {
				svc, _, err := s.getDesktopService(r.Context())
				if err != nil {
					t.Error(err)
					w.WriteHeader(500)
					return
				}
				boot, err := svc.Bootstrap(r.Context())
				if err != nil {
					t.Error(err)
					w.WriteHeader(500)
					return
				}
				installed, shortcuts = boot.InstalledApps, boot.Shortcuts
			}
			_ = json.NewEncoder(w).Encode(map[string]any{"enabled": true, "builtin_apps": desktop.BuiltinApps(), "installed_apps": installed, "widgets": []any{}, "shortcuts": shortcuts, "desktop_files": []any{}, "workspace": map[string]any{"readonly": false}, "settings": settings})
		} else {
			fmt.Fprint(w, `{"status":"ok","files":[],"pets":[],"settings":{},"enabled":false}`)
		}
	})
	mux.Handle("/api/desktop/apps", handleDesktopApps(s))
	mux.Handle("/api/desktop/files", handleDesktopFiles(s))
	mux.Handle("/api/desktop/file", handleDesktopFile(s))
	mux.Handle("/api/desktop/upload", handleDesktopUpload(s))
	mux.Handle("/api/desktop/copy", handleDesktopCopy(s))
	mux.Handle("/api/desktop/trash", handleDesktopTrash(s))
	registerWasBasRoutes(mux, s)
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)

	chrome, ok := launcher.LookPath()
	if !ok {
		t.Skip("no Chrome or Chromium is installed")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 12*time.Minute)
	t.Cleanup(cancel)
	l := launcher.New().Context(ctx).Bin(chrome).Headless(true).NoSandbox(true).Set("disable-gpu").Set("disable-dev-shm-usage")
	if tune != nil {
		tune(l)
	}
	control, err := l.Launch()
	if err != nil {
		t.Skipf("the browser did not start: %v", err)
	}
	t.Cleanup(l.Cleanup)
	browser := rod.New().Context(ctx).ControlURL(control)
	if err := browser.Connect(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = browser.Close() })
	page := browser.MustPage().Timeout(11 * time.Minute)
	t.Cleanup(func() { _ = page.Close() })
	page.MustSetViewport(1280, 900, 1, false)
	page.MustNavigate(srv.URL + "/fixture").MustWaitLoad()
	page.MustWait(`()=>!!window.auditTest?.state.ws`)
	page.MustEval(`(words)=>Object.assign(fixtureWords, words)`, wbnbWords(t))
	// Record every failed request to the WasBas API and to the workspace file route (not the listing route, which
	// answers 400 by design for the missing WasBas folder before the first project exists).
	page.MustEval(`()=>{const real=window.fetch.bind(window);window.fetch=async(...args)=>{const url=String(args[0]&&args[0].url||args[0]);const mine=url.includes('/api/wasbas/')||/\/api\/desktop\/file(\?|$)/.test(url);try{const res=await real(...args);if(mine&&!res.ok)failedWasBas.push(res.status+' '+url);return res;}catch(e){if(mine)failedWasBas.push('network '+url+' '+e);throw e;}};}`)
	return page
}

// wbnbDump describes the visible state of the app for a failure message.
func wbnbDump(page *rod.Page) string {
	var state string
	_ = rod.Try(func() {
		state = page.Timeout(10*time.Second).MustEval(`(sel)=>{const root=document.querySelector(sel);const text=(root?root.innerText:'(no WasBas root)').replace(/\s+/g,' ').slice(0,2000);return JSON.stringify({errors:window.fixtureErrors,failed:window.failedWasBas,data:root?Object.assign({},root.dataset):null,app:text});}`, wbnbRoot).String()
	})
	return state
}

func wbnbWait(t *testing.T, page *rod.Page, step, expr string) {
	t.Helper()
	if err := rod.Try(func() { page.Timeout(90 * time.Second).MustWait(expr) }); err != nil {
		t.Fatalf("step %q did not happen: %v\nwaited for: %s\nstate: %s", step, err, expr, wbnbDump(page))
	}
}

// wbnbClick waits for a selector to exist and be enabled, then clicks it.
func wbnbClick(t *testing.T, page *rod.Page, step, selector string) {
	t.Helper()
	wbnbWait(t, page, step, `()=>{const e=document.querySelector(`+wbnbJS(selector)+`);return !!e&&!e.disabled;}`)
	page.MustEval(`(s)=>document.querySelector(s).click()`, selector)
}

// wbnbSetText replaces the editor text through a CodeMirror transaction marked as typing, so the app sees a user edit.
func wbnbSetText(t *testing.T, page *rod.Page, step, text string) {
	t.Helper()
	if err := rod.Try(func() {
		page.Timeout(30*time.Second).MustEval(`async(sel,text)=>{const {EditorView}=await import('/js/vendor/codemirror-bundle.esm.js');const view=EditorView.findFromDOM(document.querySelector(sel+' .cm-editor'));if(!view)throw new Error('no CodeMirror view');view.dispatch({changes:{from:0,to:view.state.doc.length,insert:text},userEvent:'input.type'});}`, wbnbWin, text)
	}); err != nil {
		t.Fatalf("step %q: setting the editor text failed: %v\nstate: %s", step, err, wbnbDump(page))
	}
}

func wbnbState(t *testing.T, page *rod.Page) wbnbRunState {
	t.Helper()
	raw := page.MustEval(`(sel)=>{const r=document.querySelector(sel);return JSON.stringify(r?{run:r.dataset.runState,exit:r.dataset.lastExit,seq:Number(r.dataset.exitSeq),replaced:r.dataset.runReplaced}:{});}`, wbnbRoot).String()
	var st wbnbRunState
	if err := json.Unmarshal([]byte(raw), &st); err != nil {
		t.Fatalf("read the run state %q: %v", raw, err)
	}
	return st
}

func TestWasBasAppBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the WasBas browser smoke test")
	}
	s, _, _ := testDesktopPermissionServer(t)
	configureDesktopAppsHandlerTest(t, s)
	s.Logger = slog.Default()
	s.Cfg.Auth.Enabled = false
	page := wbnbPage(t, s)

	// 1. Open WasBas and create the project "Smoke" through the New project dialog.
	page.MustEval(`()=>auditTest.openApp('wasbas')`)
	wbnbClick(t, page, "the new-project button is ready", wbnbWin+` [data-wb="new-project"]`)
	wbnbWait(t, page, "the project name dialog opens", `()=>!!document.querySelector('.vd-modal .vd-modal-input')`)
	page.MustEval(`()=>{const input=document.querySelector('.vd-modal .vd-modal-input');input.value='Smoke';document.querySelector('.vd-modal [type="submit"]').click();}`)

	// 2. The project opens with the template program in the editor.
	wbnbWait(t, page, "the project opens", `()=>document.querySelector(`+wbnbJS(wbnbRoot)+`)?.dataset.project==='WasBas/Smoke'`)
	wbnbWait(t, page, "the editor shows the template", `()=>(document.querySelector(`+wbnbJS(wbnbWin+` .cm-content`)+`)?.textContent||'').includes('Hello, WasBas!')`)

	// 3. A program with an undeclared name: Problems shows WB2001 on line 3.
	wbnbSetText(t, page, "the program with an error is typed", "' Smoke\nPrint \"Hello, smoke\"\nPrint missing\n")
	wbnbWait(t, page, "Problems shows WB2001 on line 3", `()=>!!document.querySelector(`+wbnbJS(wbnbWin+` [data-wb="problem"][data-code="WB2001"][data-line="3"]`)+`)`)

	// 4. The fix empties Problems.
	wbnbSetText(t, page, "the fixed program is typed", "' Smoke\nPrint \"Hello, smoke\"\nPrint 6 * 7\n")
	wbnbWait(t, page, "Problems is empty", `()=>!!document.querySelector(`+wbnbJS(wbnbWin+` [data-wb="problems"][data-count="0"]`)+`)`)

	// 5. Run: the program ends with done, and the runner's output reaches the console panel.
	wbnbClick(t, page, "the run button is ready", wbnbWin+` [data-wb="run"]`)
	wbnbWait(t, page, "the program finishes", `()=>{const r=document.querySelector(`+wbnbJS(wbnbRoot)+`);return r?.dataset.lastExit==='done'&&Number(r.dataset.exitSeq)>=1;}`)
	if out := page.MustEval(`(sel)=>document.querySelector(sel)?.textContent||''`, wbnbWin+` [data-wb="console-out"]`).String(); !strings.Contains(out, "Hello, smoke") || !strings.Contains(out, "42") {
		t.Fatalf("console output = %q, want Hello, smoke and 42\nstate: %s", out, wbnbDump(page))
	}

	// 6. An endless loop runs.
	wbnbSetText(t, page, "the endless loop is typed", wbnbLoop)
	before := wbnbState(t, page).Seq
	wbnbClick(t, page, "the run button is ready for the loop", wbnbWin+` [data-wb="run"]`)
	wbnbWait(t, page, "the loop is running", `()=>document.querySelector(`+wbnbJS(wbnbRoot)+`)?.dataset.runState==='running'`)

	// 7. The desktop answers a click during the loop: another window becomes active, then a real mouse click on the
	// WasBas title bar makes WasBas the active window again while the loop keeps running.
	page.MustEval(`()=>auditTest.openApp('calculator')`)
	wbnbWait(t, page, "the calculator becomes the active window", `()=>auditTest.state.windows.get(auditTest.state.activeWindowId)?.appId==='calculator'`)
	raw := page.MustEval(`()=>{const calc=[...auditTest.state.windows.values()].find(w=>w.appId==='calculator');calc.element.style.top='460px';const win=[...auditTest.state.windows.values()].find(w=>w.appId==='wasbas');const r=win.element.querySelector('.vd-window-title').getBoundingClientRect();const x=Math.round(r.left+Math.min(r.width/2,40)),y=Math.round(r.top+r.height/2);const hit=document.elementFromPoint(x,y);return JSON.stringify({x,y,inside:!!hit&&win.element.contains(hit),id:String(win.id)});}`).String()
	var target struct {
		X      float64 `json:"x"`
		Y      float64 `json:"y"`
		Inside bool    `json:"inside"`
		ID     string  `json:"id"`
	}
	if err := json.Unmarshal([]byte(raw), &target); err != nil || !target.Inside {
		t.Fatalf("no free point on the WasBas title bar: %s (%v)\nstate: %s", raw, err, wbnbDump(page))
	}
	page.Mouse.MustMoveTo(target.X, target.Y).MustClick(proto.InputMouseButtonLeft)
	wbnbWait(t, page, "the title bar click activates WasBas during the loop", `()=>String(auditTest.state.activeWindowId)===`+wbnbJS(target.ID))
	if st := wbnbState(t, page); st.Run == "idle" || st.Seq != before {
		t.Fatalf("the loop ended before Stop: %+v (exit count before the run: %d)\nstate: %s", st, before, wbnbDump(page))
	}

	// 8. Stop: the runner reports stopped within 1 s, through its own wb:exit (not the 500 ms frame replacement).
	raw = page.MustEval(`async(sel)=>{const root=document.querySelector(sel);const before=Number(root.dataset.exitSeq);const t0=performance.now();root.querySelector('[data-wb="stop"]').click();while(performance.now()-t0<5000){if(Number(root.dataset.exitSeq)>before)return JSON.stringify({ms:Math.round(performance.now()-t0),exit:root.dataset.lastExit,replaced:root.dataset.runReplaced});await new Promise(r=>setTimeout(r,10));}return JSON.stringify({ms:-1,exit:root.dataset.lastExit,replaced:root.dataset.runReplaced});}`, wbnbRoot).String()
	var stop struct {
		Ms       int    `json:"ms"`
		Exit     string `json:"exit"`
		Replaced string `json:"replaced"`
	}
	if err := json.Unmarshal([]byte(raw), &stop); err != nil {
		t.Fatalf("stop timing %q: %v", raw, err)
	}
	if stop.Ms < 0 || stop.Ms > 1000 || stop.Exit != "stopped" || stop.Replaced != "false" {
		t.Fatalf("Stop = %+v, want stopped within 1000 ms without replacing the runner frame\nstate: %s", stop, wbnbDump(page))
	}

	// 9. Save: the tab turns clean and the workspace holds the loop program and the template manifest.
	wbnbClick(t, page, "the save button is ready", wbnbWin+` [data-wb="save"]`)
	wbnbWait(t, page, "the saved tab is clean", `()=>!!document.querySelector(`+wbnbJS(wbnbWin+` [data-wb="tab"][data-path="src/main.bas"][data-dirty="false"]`)+`)`)
	dir := filepath.Join(s.Cfg.VirtualDesktop.WorkspaceDir, "WasBas", "Smoke")
	if got, err := os.ReadFile(filepath.Join(dir, "src", "main.bas")); err != nil || string(got) != wbnbLoop {
		t.Fatalf("src/main.bas on disk = %q (%v), want %q", got, err, wbnbLoop)
	}
	if got, err := os.ReadFile(filepath.Join(dir, "wasbas.json")); err != nil || string(got) != wbnbManifest {
		t.Fatalf("wasbas.json on disk = %q (%v), want %q", got, err, wbnbManifest)
	}

	// 10. No script error and no failed request to the WasBas API or the workspace file route during the whole run.
	if got := page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).String(); got != "[]" {
		t.Fatalf("script errors in the page: %s\nstate: %s", got, wbnbDump(page))
	}
	if got := page.MustEval(`()=>JSON.stringify(window.failedWasBas)`).String(); got != "[]" {
		t.Fatalf("failed requests to /api/wasbas/ or /api/desktop/file: %s\nstate: %s", got, wbnbDump(page))
	}
}

// The preview is isolated from the project runner. Exercise both dimensions in
// one dialog and insert the generated command through the real CodeMirror API.
func wbnbEffects(t *testing.T, page *rod.Page) {
	t.Helper()
	click := func(selector string) { t.Helper(); wbnbClick(t, page, "effect "+selector, selector) }
	click(".wb-tabs-row [data-wb=insert-effect]")
	waitPreview := func() {
		t.Helper()
		wbnbWait(t, page, "effect preview", `()=>document.querySelectorAll('.wb-fx-list button').length===30 &&
			document.querySelector('.wb-fx [role=status]')?.hidden && document.querySelectorAll('.wb-fx iframe').length===1`)
	}
	waitPreview()
	click(".wb-fx-list [data-index='5']")
	page.MustEval(`() => {
		const range = document.querySelector('.wb-fx [data-param="4"] input[type=range]');
		range.value = 128;
		range.dispatchEvent(new Event('input'));
	}`)
	wbnbWait(t, page, "2D parameters", `()=>document.querySelector('.wb-fx code').textContent.startsWith('Effect2D "spellcast", 320, 180, 128, ')`)
	if dir := os.Getenv("WASBAS_FX_CAPTURE"); dir != "" {
		time.Sleep(time.Second)
		page.MustScreenshot(filepath.Join(dir, "editor-2d.png"))
	}
	click(".wb-fx [data-action='3d']")
	waitPreview()
	click(".wb-fx-list [data-index='22']")
	page.MustEval(`() => {
		const fx = document.querySelector('.wb-fx');
		const set = (selector, value) => {
			const el = fx.querySelector(selector);
			el.value = value;
			el.dispatchEvent(new Event('input'));
		};
		set('[data-param="3"] [type=range]', '0.25');
		set('[data-param="5"] [type=range]', '0.37');
		set('[type=color]', '#49ccff');
	}`)
	if dir := os.Getenv("WASBAS_FX_CAPTURE"); dir != "" {
		time.Sleep(time.Second)
		page.MustScreenshot(filepath.Join(dir, "editor-3d.png"))
	}
	page.MustSetViewport(390, 844, 1, false)
	wbnbWait(t, page, "effect selector does not cover 3D on mobile", `() => {
		const r = sel => document.querySelector('.wb-fx ' + sel).getBoundingClientRect();
		return r('select').width > 80 && r('[data-action="3d"]').right <= r('select').left &&
			r('[data-action=insert]').bottom <= innerHeight && r('iframe').height > 90;
	}`)
	if dir := os.Getenv("WASBAS_FX_CAPTURE"); dir != "" {
		page.MustScreenshot(filepath.Join(dir, "editor-portrait.png"))
	}
	page.MustSetViewport(1280, 900, 1, false)
	wbnbWait(t, page, "3D preview remains active", `()=>document.querySelector('.wb-fx [role=status]').hidden && document.querySelector('.wb-app').dataset.runState==='idle'`)
	click(".wb-fx [data-action=insert]")
	wbnbWait(t, page, "effect inserted", `()=>!document.querySelector('.wb-fx') &&
		document.querySelector('.wb-app .cm-content').textContent.includes('Effect3D "reactor", 0, 0, 0.25, 1, 0.37, &H49CCFF, 1, 1, 0, 1, 1')`)
	wbnbSetText(t, page, "mix insertion target", "Screen 640, 360\n")
	click(".wb-tabs-row [data-wb=insert-effect]")
	waitPreview()
	click(".wb-fx [data-action=add]")
	click(".wb-fx [data-action=distort]")
	click(".wb-fx-list [data-index='37']")
	click(".wb-fx [data-action=earlier]")
	wbnbWait(t, page, "lens first", `()=>document.querySelector('.wb-fx-track button').textContent.includes('swirl') &&
		document.querySelector('.wb-fx [data-action=distort] span').getBoundingClientRect().width>0 &&
		!document.querySelector('.wb-fx input[type=color]').getClientRects().length && document.querySelectorAll('.wb-fx-list button').length===20`)
	click(".wb-fx [data-action=later]")
	page.MustEval(`()=>{const el=document.querySelector('.wb-fx [data-name]');el.value='Solar Tide';el.dispatchEvent(new Event('input'))}`)
	click(".wb-fx [data-action=save]")
	wbnbWait(t, page, "named effect persisted", `()=>document.querySelector('.wb-fx [data-mixes]').value==='Solar Tide'`)
	if dir := os.Getenv("WASBAS_FX_CAPTURE"); dir != "" {
		time.Sleep(time.Second)
		page.MustScreenshot(filepath.Join(dir, "editor-mix.png"))
	}
	click(".wb-fx [data-action=remove]")
	click(".wb-fx [data-action=close]")
	click(".wb-tabs-row [data-wb=insert-effect]")
	waitPreview()
	page.MustEval(`()=>{const el=document.querySelector('.wb-fx [data-mixes]');el.value='Solar Tide';el.dispatchEvent(new Event('change'))}`)
	wbnbWait(t, page, "mix loaded", `()=>document.querySelector('.wb-fx code').textContent==='Fx_Solar_Tide 320, 180' &&
		document.querySelectorAll('.wb-fx-track button').length===2 && document.querySelectorAll('.wb-fx iframe').length===1`)
	click(".wb-fx [data-action=insert]")
	wbnbWait(t, page, "portable mix inserted", `()=>{const src=document.querySelector('.wb-app .cm-content').textContent;
		return src.includes('Fx_Solar_Tide 320, 180') && src.includes('Private Sub Fx_Solar_Tide(') &&
			src.indexOf('Effect2D "fire"')>=0 && src.indexOf('Effect2D "swirl"')>src.indexOf('Effect2D "fire"')}`)
	click(".wb-tabs-row [data-wb=insert-effect]")
	waitPreview()
	page.MustEval(`()=>{const el=document.querySelector('.wb-fx [data-mixes]');el.value='@glassworks';el.dispatchEvent(new Event('change'))}`)
	click(".wb-fx-track button:nth-child(2)")
	page.MustSetViewport(390, 844, 1, false)
	wbnbWait(t, page, "editable demo mix in portrait", `() => {
		const fx=document.querySelector('.wb-fx');
		const rect=sel=>fx.querySelector(sel).getBoundingClientRect();
		return fx.querySelectorAll('.wb-fx-track button').length===3 &&
			fx.querySelector('code').textContent==='Fx_SolarTide 320, 180' &&
			rect('[data-action=distort] svg').width>0 && rect('[data-name]').width>60 &&
			rect('[data-action=forget]').right<=innerWidth && rect('[data-action=insert]').bottom<=innerHeight &&
			rect('iframe').height>90 && fx.scrollWidth<=fx.clientWidth+1;
	}`)
	if dir := os.Getenv("WASBAS_FX_CAPTURE"); dir != "" {
		time.Sleep(time.Second)
		page.MustScreenshot(filepath.Join(dir, "editor-mix-portrait.png"))
	}
	page.MustSetViewport(1280, 900, 1, false)
	click(".wb-fx [data-action=close]")
	wbnbWait(t, page, "effect dismissed", `()=>!document.querySelector('.wb-fx') && document.querySelectorAll('.wb-app .wb-runner-frame').length===1`)
}

// TestWasBasProjectLibraryBrowser covers previews and folder actions against the real Desktop handlers.
func TestWasBasProjectLibraryBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the WasBas browser smoke test")
	}
	s, _, _ := testDesktopPermissionServer(t)
	configureDesktopAppsHandlerTest(t, s)
	s.Logger = slog.Default()
	s.Cfg.Auth.Enabled = false
	page := wbnbPageWith(t, s, wbgfxSwiftShader)
	page.MustEval(`()=>auditTest.openApp('wasbas')`)
	click := func(selector string) {
		t.Helper()
		wbnbClick(t, page, "click "+selector, selector)
	}
	submit := func(name string) {
		t.Helper()
		wbnbWait(t, page, "name dialog", `()=>!!document.querySelector('.vd-modal-input')`)
		page.MustEval(`name=>{document.querySelector('.vd-modal-input').value=name}`, name)
		click(".vd-modal [type=submit]")
	}
	wbnbWait(t, page, "grouped examples", `()=>document.querySelectorAll('.wb-groups details:not([data-group=apps]) [data-id]').length===68 &&
		document.querySelectorAll('.wb-groups [data-group=physics] :is([data-id=pinwheel],[data-id=breakwater])').length===2 &&
		document.querySelectorAll('.wb-groups [data-group=games] :is([data-id=emberward],[data-id=riftrush])').length===2 &&
		document.querySelectorAll('.wb-groups [data-group=graphics] :is([data-id=lightworks],[data-id=glassworks])').length===2 &&
		document.querySelectorAll('.wb-groups [data-group=world] [data-id=aether]').length===1 &&
		document.querySelectorAll('.wb-groups [data-group=graphics] [data-id=c64]').length===1 &&
		document.querySelectorAll('.wb-groups [data-group=graphics] [data-id=zxspectrum]').length===1 &&
		document.querySelectorAll('.wb-groups [data-group=graphics] [data-id=pico8]').length===1 &&
		document.querySelectorAll('.wb-groups [data-group=apps] [data-id]').length===10 &&
		document.querySelectorAll('.wb-groups [data-group=music] [data-id]').length===6 &&
		document.querySelectorAll('.wb-groups [data-group=sprites] [data-id]').length===3 &&
		document.querySelectorAll('.wb-groups [data-group=network] [data-id]').length===3 &&
		document.querySelectorAll('.wb-groups [data-group=gui][open] [data-id]').length===3`)
	page.MustEval(`() => {
		const filter = document.querySelector('.wb-search input');
		filter.value = 'orbitlab';
		filter.dispatchEvent(new Event('input'));
	}`)
	wbnbWait(t, page, "filter hides empty groups", `()=>document.querySelectorAll('.wb-groups details:not([hidden])').length===1`)
	page.MustEval(`() => {
		const filter = document.querySelector('.wb-search input');
		filter.value = '';
		filter.dispatchEvent(new Event('input'));
	}`)
	wbnbWait(t, page, "clear restores groups", `()=>document.querySelectorAll('.wb-groups details[open]').length===1 &&
		document.querySelectorAll('.wb-groups details[hidden]').length===0`)
	for _, id := range []string{"pinwheel", "breakwater", "glassworks", "lightworks", "aether", "emberward", "riftrush", "orbitlab", "stepgrid", "wavescope"} {
		click(".wb-groups [data-id=" + id + "]")
		// Graphics examples open in the editor. Only form previews auto-run.
		if id == "pinwheel" || id == "breakwater" || id == "glassworks" || id == "lightworks" || id == "aether" || id == "emberward" || id == "riftrush" {
			wbnbWait(t, page, id+" opens", `()=>document.querySelector('.wb-app').dataset.example===`+wbnbJS(id))
			click(wbnbWin + ` [data-wb="run"]`)
		}
		wbnbWait(t, page, id+" runs from memory", `()=>{const el=document.querySelector('.wb-app');return el.dataset.example==='`+id+`' &&
			el.dataset.runState==='running' && !el.dataset.project && !document.querySelector('.wb-project-row')}`)
		click(".wb-toolbar [data-wb=stop]")
		wbnbWait(t, page, "stop", `()=>document.querySelector('.wb-app').dataset.runState==='idle'`)
	}
	wbnbSetText(t, page, "effect insertion target", "Screen 640, 360\n")
	wbnbEffects(t, page)
	wbnbSetText(t, page, "edit preview", "Print 4711\n")
	page.MustEval(`() => {
		const root = document.querySelector('.wb-app');
		root.dispatchEvent(new KeyboardEvent('keydown', {ctrlKey:true, shiftKey:true, key:'F', code:'KeyF'}));
		const input = root.querySelector('.wb-palette[open] input');
		input.value = '4711';
		input.dispatchEvent(new Event('input'));
	}`)
	wbnbWait(t, page, "project search includes unsaved text", `()=>document.querySelector('.wb-palette [role=option]')?.textContent.includes('4711')`)
	click(".wb-palette [role=option]")
	wbnbWait(t, page, "result closes command palette", `()=>!document.querySelector('.wb-palette[open]')`)
	click(".wb-groups [data-id=wavescope]")
	wbnbWait(t, page, "repeat click preserves edits", `()=>!document.querySelector('[data-id=wavescope][aria-busy]') &&
		document.querySelector('.wb-app .cm-content').textContent.includes('4711')`)
	click(".wb-toolbar [data-wb=keep]")
	click(".vd-modal [data-cancel]")
	wbnbWait(t, page, "cancel leaves no copy", `()=>!document.querySelector('.vd-modal-input,.wb-project-row')`)
	click(".wb-toolbar [data-wb=keep]")
	submit("Lab")
	wbnbWait(t, page, "explicit save creates one project", `()=>document.querySelectorAll('.wb-project-row').length===1 &&
		document.querySelector('.wb-app').dataset.project==='WasBas/Lab'`)
	wbnbSetText(t, page, "edit project", "Print 12345\n")
	click(".wb-project-row [data-wb=more]")
	click(".wb-project-row [data-action=rename]")
	submit("Signal")
	wbnbWait(t, page, "rename retains unsaved edits", `()=>document.querySelector('[data-root="WasBas/Signal"]') &&
		document.querySelector('.wb-app').dataset.project==='WasBas/Signal' && document.querySelector('.wb-app .cm-content').textContent.includes('12345')`)
	click(".wb-toolbar [data-wb=save]")
	wbnbWait(t, page, "save at renamed path", `()=>document.querySelector('.wb-toolbar [data-wb=save]').disabled`)
	click(".wb-project-row [data-wb=more]")
	click(".wb-project-row [data-action=duplicate]")
	submit("Twin")
	wbnbWait(t, page, "duplicate", `()=>document.querySelectorAll('.wb-project-row').length===2`)
	click(".wb-project-row [data-wb=more]")
	click(".wb-project-row [data-action=trash]")
	click(".vd-modal [data-cancel]")
	wbnbWait(t, page, "cancel trash", `()=>!document.querySelector('.vd-modal') && document.querySelectorAll('.wb-project-row').length===2`)
	click(".wb-project-row [data-wb=more]")
	click(".wb-project-row [data-action=trash]")
	click(".vd-modal [type=submit]")
	wbnbWait(t, page, "return to welcome", `()=>document.querySelectorAll('.wb-project-row').length===1 &&
		document.querySelector('.wb-app').dataset.welcome==='true'`)
	click(`.wb-project-row [data-root="WasBas/Twin"]`)
	wbnbWait(t, page, "duplicate contains latest save", `()=>document.querySelector('.wb-app .cm-content').textContent.includes('12345')`)
}
