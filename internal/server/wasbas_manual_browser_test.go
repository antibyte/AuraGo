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
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/launcher"
)

// TestWasBasManualBrowser is the WasBas Handbook smoke test (handbook Part 0 section 13). The real desktop shell, the
// real handbook window and the real WasBas IDE run in the installed Chrome. The book is the small fixture in
// testdata/wasbas-manual, so the test does not depend on the real chapters. The test opens the handbook at an anchor,
// searches, opens an example in WasBas, presses F1 on a keyword in the editor and lands on its reference entry. Gated by
// AURAGO_RUN_BROWSER_SMOKE=1:
//
//	AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run '^TestWasBasManualBrowser$' -count=1 -timeout 15m

const (
	wbmWin    = `.vd-window[data-app-id="wasbas-manual"]`
	wbmRoot   = wbmWin + ` [data-wbm="app"]`
	wbmIDEWin = `.vd-window[data-app-id="wasbas"]`
)

// wbmPage serves the desktop shell, the ui tree, the fixture book at /wasbas-manual/, the real workspace file routes
// and the real WasBas routes. It opens the page in the installed Chrome and returns it.
func wbmPage(t *testing.T, s *Server) *rod.Page {
	t.Helper()
	html := regexp.MustCompile(`(?s)<script\b[^>]*>.*?</script>`).ReplaceAllString(wbnbRead(t, "desktop.html"), "")
	html = regexp.MustCompile(`\{\{[^}]*\}\}`).ReplaceAllString(html, "")
	html = strings.Replace(html, "</body>", `<script>window.fixtureWords=`+wbnbRead(t, "lang/desktop/en.json")+`;window.t=(k,v)=>{let s=fixtureWords[k]||k;for(const [key,value] of Object.entries(v||{}))s=s.replaceAll('{{'+key+'}}',value).replaceAll('{'+key+'}',value);return s;};window.fixtureErrors=[];addEventListener('error',e=>fixtureErrors.push(e.message));addEventListener('unhandledrejection',e=>fixtureErrors.push(String(e.reason)));window.WebSocket=class extends EventTarget{close(){}};</script><script src="/js/shared/lazy-assets.js"></script><script src="/js/desktop/core/module-loader.js"></script><script src="/audit-shell.js"></script></body>`, 1)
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
	mux.Handle("/wasbas-manual/", http.StripPrefix("/wasbas-manual/", http.FileServer(http.Dir(filepath.Join("testdata", "wasbas-manual")))))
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
			_ = json.NewEncoder(w).Encode(map[string]any{"enabled": true, "builtin_apps": desktop.BuiltinApps(), "installed_apps": []any{}, "widgets": []any{}, "shortcuts": []any{}, "desktop_files": []any{}, "workspace": map[string]any{"readonly": false}, "settings": settings})
		} else {
			fmt.Fprint(w, `{"status":"ok","files":[],"pets":[],"settings":{},"enabled":false}`)
		}
	})
	mux.Handle("/api/desktop/files", handleDesktopFiles(s))
	mux.Handle("/api/desktop/file", handleDesktopFile(s))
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
	page.MustSetViewport(1440, 960, 1, false)
	page.MustNavigate(srv.URL + "/fixture").MustWaitLoad()
	page.MustWait(`()=>!!window.auditTest?.state.ws`)
	page.MustEval(`(words)=>Object.assign(fixtureWords, words)`, wbnbWords(t))
	return page
}

// wbmDump describes the handbook and the IDE window for a failure message.
func wbmDump(page *rod.Page) string {
	var state string
	_ = rod.Try(func() {
		state = page.Timeout(10*time.Second).MustEval(`(book,ide)=>{const text=sel=>{const el=document.querySelector(sel);return el?el.innerText.replace(/\s+/g,' ').slice(0,1500):'(none)';};const root=document.querySelector(book);return JSON.stringify({errors:window.fixtureErrors,handbook:root?Object.assign({},root.dataset):null,book:text(book),ide:text(ide)});}`, wbmRoot, wbmIDEWin).String()
	})
	return state
}

func wbmWait(t *testing.T, page *rod.Page, step, expr string) {
	t.Helper()
	if err := rod.Try(func() { page.Timeout(90 * time.Second).MustWait(expr) }); err != nil {
		t.Fatalf("step %q did not happen: %v\nwaited for: %s\nstate: %s", step, err, expr, wbmDump(page))
	}
}

// wbmClick waits for a selector to exist and be enabled, then clicks it.
func wbmClick(t *testing.T, page *rod.Page, step, selector string) {
	t.Helper()
	wbmWait(t, page, step, `()=>{const e=document.querySelector(`+wbnbJS(selector)+`);return !!e&&!e.disabled;}`)
	page.MustEval(`(s)=>document.querySelector(s).click()`, selector)
}

func TestWasBasManualBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the WasBas Handbook browser smoke test")
	}
	s, _, _ := testDesktopPermissionServer(t)
	configureDesktopAppsHandlerTest(t, s)
	s.Logger = slog.Default()
	s.Cfg.Auth.Enabled = false
	page := wbmPage(t, s)
	book := wbnbJS(wbmRoot)

	// 1. Open the handbook at a section anchor: the chapter shows, the sidebar marks it, the window context keeps it.
	page.MustEval(`()=>auditTest.openApp('wasbas-manual',{anchor:'loops--for-loops'})`)
	wbmWait(t, page, "the handbook opens at the For loops section", `()=>{const r=document.querySelector(`+book+`);return !!r&&r.dataset.anchor==='loops--for-loops'&&!!r.querySelector('h2#loops--for-loops');}`)
	wbmWait(t, page, "the sidebar marks the chapter and its section", `()=>{const r=document.querySelector(`+book+`);return !!r.querySelector('.wbm-nav-link[data-anchor="loops"][aria-current="page"]')&&!!r.querySelector('.wbm-nav-section[data-anchor="loops--for-loops"][aria-current="location"]');}`)
	wbmWait(t, page, "the window context keeps the anchor", `()=>[...auditTest.state.windows.values()].some(w=>w.appId==='wasbas-manual'&&w.context&&w.context.anchor==='loops--for-loops')`)

	// 2. Search: "for" lists the reference entry For … Next first, and the anchor becomes the search.
	page.MustEval(`(sel)=>{const input=document.querySelector(sel);input.value='for';input.dispatchEvent(new Event('input',{bubbles:true}));}`, wbmRoot+` [data-wbm="search"]`)
	wbmWait(t, page, "the search lists For … Next first", `()=>{const r=document.querySelector(`+book+`);const first=r.querySelector('.wbm-result');return r.dataset.anchor==='search:for'&&!!first&&first.dataset.anchor==='ref-for';}`)

	// 3. The sidebar leads back to the chapter; Open in editor shows the example in WasBas as a preview.
	wbmClick(t, page, "the chapter link is ready", wbmRoot+` .wbm-nav-link[data-anchor="loops"]`)
	wbmWait(t, page, "the chapter is back", `()=>{const r=document.querySelector(`+book+`);return r.dataset.anchor==='loops'&&!!r.querySelector('[data-wbm-action="open"]');}`)
	wbmClick(t, page, "the Open in editor button is ready", wbmRoot+` [data-wbm-action="open"]`)
	wbmWait(t, page, "WasBas names the example preview", `()=>(document.querySelector(`+wbnbJS(wbmIDEWin+` [data-wb="project-name"]`)+`)?.textContent||'').includes('Counting to three')`)
	wbmWait(t, page, "the editor holds the example", `()=>(document.querySelector(`+wbnbJS(wbmIDEWin+` .cm-content`)+`)?.textContent||'').includes('For i = 1 To 3')`)

	// 4. F1 on For in the editor moves the open handbook window (no second one) to the For entry.
	if err := rod.Try(func() {
		page.Timeout(30*time.Second).MustEval(`async(sel)=>{const {EditorView}=await import('/js/vendor/codemirror-bundle.esm.js');const view=EditorView.findFromDOM(document.querySelector(sel+' .cm-editor'));if(!view)throw new Error('no CodeMirror view');view.dispatch({selection:{anchor:1}});view.focus();}`, wbmIDEWin)
	}); err != nil {
		t.Fatalf("placing the cursor on For failed: %v\nstate: %s", err, wbmDump(page))
	}
	page.Keyboard.MustType(input.F1)
	wbmWait(t, page, "F1 opens the For entry", `()=>{const r=document.querySelector(`+book+`);return r.dataset.anchor==='ref-for'&&!!r.querySelector('h2#ref-for');}`)
	if n := page.MustEval(`(sel)=>document.querySelectorAll(sel).length`, wbmWin).Int(); n != 1 {
		t.Fatalf("%d handbook windows are open, want the one window reused by F1\nstate: %s", n, wbmDump(page))
	}

	// 5. No script error during the whole run.
	if got := page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).String(); got != "[]" {
		t.Fatalf("script errors in the page: %s\nstate: %s", got, wbmDump(page))
	}
}
