package ui

import (
	"fmt"
	"net/http"
	"path"
	"regexp"
	"testing"
	"time"

	"aurago/internal/desktop"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

// shellMenuProbeHTML is a generated page with or without the SDK. It keeps its presses for itself, reports the
// keys and presses it receives, and is ready once the shell holds its channel.
const shellMenuProbeHTML = `<!doctype html><html><head><meta charset="utf-8">%s%s<style>html,body{margin:0;width:100%%;height:100%%;overflow:hidden}</style></head><body><script>
const report=value=>parent.postMessage(Object.assign({shellProbe:true},value),'*'),sdk=window.AuraDesktop;
for(const type of ['keydown','keyup'])document.addEventListener(type,event=>report({kind:type,key:event.key}),true);
document.addEventListener('pointerdown',event=>{event.stopImmediatePropagation();report({kind:'press'});},true);
if(sdk){
	sdk.menu.set([{id:'file',label:'Probe file',items:[{id:'one',label:'Probe one',action:()=>report({kind:'action'})}]}]);
	addEventListener('message',event=>{if(event.data&&event.data.clear)sdk.contextMenu.clear().then(()=>report({kind:'cleared'}));});
}
// The shell receives the handshake before the first report, because both travel the same way.
window.__AURAGO_DESKTOP_SDK_CHANNEL__.onPort(()=>setInterval(()=>report({kind:'ready'}),100));
</script></body></html>`

func TestDesktopShellFileMenuEscapeBrowser(t *testing.T) {
	page := desktopAuditBrowserWithAPI(t, map[string]http.Handler{
		"/api/desktop/files": http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			fmt.Fprint(w, `{"files":[{"name":"alpha.txt","path":"Documents/alpha.txt","type":"file","size":12},{"name":"beta.txt","path":"Documents/beta.txt","type":"file","size":8}]}`)
		}),
	})
	page.MustEval(`()=>auditTest.openApp('files')`)
	page.MustWait(`()=>document.querySelectorAll('.file-manager .fm-list-row').length===2`)
	page.MustElement(`.file-manager [data-action="search-toggle"]`).MustClick()
	page.MustElement(".file-manager .fm-search-input").MustInput("alpha")
	const row = `.file-manager .fm-list-row[data-path="Documents/alpha.txt"]`
	page.MustWait(`sel=>!!document.querySelector(sel) && document.querySelectorAll('.file-manager .fm-list-row').length===1`, row)
	page.MustElement(row).MustClick()
	page.Mouse.MustClick(proto.InputMouseButtonRight)
	page.MustWait(`()=>!!document.querySelector('.vd-context-menu:not(.vd-context-menu-closing)')`)
	dispatchDesktopEscapeRepeat(t, page)
	page.MustWait(`()=>!document.querySelector('.vd-context-menu')`)
	if !page.MustEval(`sel=>document.activeElement?.matches(sel+'.selected') &&
		!document.querySelector('.file-manager [data-fm-search]').hidden &&
		document.querySelector('.file-manager .fm-search-input').value==='alpha'`, row).Bool() {
		t.Fatal("one Escape press closed more than the shell menu or lost row focus")
	}
	page.Keyboard.MustType(input.Escape)
	page.MustWait(`()=>document.querySelectorAll('.file-manager .fm-list-row').length===2`)
	if !page.MustEval(`sel=>document.activeElement?.matches('.file-manager [data-action="search-toggle"]') &&
		document.querySelector('.file-manager [data-fm-search]').hidden && !!document.querySelector(sel+'.selected') &&
		!fixtureErrors.length`, row).Bool() {
		t.Fatal("a separate Escape press should close only the filter and return to the search button")
	}
}

// The shell draws its menus over app frames but never receives input that lands in one. All input here is real:
// a synthetic event inside a frame is not trusted and would prove nothing.
func TestDesktopShellMenuDismissBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	channel := serverScript(t, "desktop_sdk_channel.go", "desktopSDKChannelBootstrapScript")
	keyBridge := serverScript(t, "server_routes_ui.go", "desktopAppKeyBridgeScript")
	page := openFrameProbeDesktop(t,
		[]desktop.AppManifest{{ID: "menusdk", Name: "Menu probe", Entry: "sdk.html"}, {ID: "menuplain", Name: "Plain probe", Entry: "plain.html"}},
		[]desktop.Widget{
			{ID: "widgetsdk", AppID: "menusdk", Title: "Widget probe", Entry: "sdk.html", X: 9, Y: 0, W: 3, H: 2, Visible: true},
			{ID: "widgetplain", Title: "Plain widget", Entry: "plain.html", X: 6, Y: 0, W: 3, H: 2, Visible: true},
		},
		func(r *http.Request) string {
			injected, sdk := channel, ""
			if r.URL.Query().Get("widget_id") == "" {
				injected += keyBridge
			}
			if path.Base(r.URL.Path) == "sdk.html" {
				sdk = `<script src="/js/desktop/aura-desktop-sdk.js"></script>`
			}
			return fmt.Sprintf(shellMenuProbeHTML, injected, sdk)
		}).CancelTimeout().Timeout(90 * time.Second)
	page.MustEval(`()=>{window.menuProbe={ready:new Set(),seen:[],cleared:0};addEventListener('message',e=>{const d=e.data;if(!d||!d.shellProbe)return;
		if(d.kind==='ready'){for(const f of document.querySelectorAll('iframe'))if(f.contentWindow===e.source)menuProbe.ready.add(f);}
		else if(d.kind==='cleared')menuProbe.cleared++;
		else menuProbe.seen.push({kind:d.kind,key:d.key||'',source:e.source});
	});}`)

	// The navigation menu comes from shared.js, which this desktop runs without.
	for _, name := range []string{"initRadialMenu", "injectRadialMenu"} {
		page.MustEval(`source=>{(0,eval)(source);}`, regexp.MustCompile(`(?s)function `+name+`\(\) \{.*?\n\}`).FindString(readDesktopAssetText(t, "shared.js")))
	}
	page.MustEval(`()=>injectRadialMenu()`)

	const sdkWindow, plainWindow = `.vd-generated-frame[data-app-id="menusdk"]`, `.vd-generated-frame[data-app-id="menuplain"]`
	frames := []struct{ name, selector string }{
		{"app", sdkWindow},
		{"app without SDK", plainWindow},
		{"widget", `.vd-widget-frame[data-widget-id="widgetsdk"]`},
		{"widget without app and SDK", `.vd-widget-frame[data-widget-id="widgetplain"]`},
	}
	// eventually polls a page condition for a short time, so that one run lists every failing case.
	eventually := func(condition string, args ...interface{}) bool {
		return page.MustEval(`(condition,args)=>new Promise(done=>{const test=eval(condition),end=Date.now()+700;
			(function poll(){if(test(...args))return done(true);if(Date.now()>end)return done(false);setTimeout(poll,20);})();})`, condition, append([]interface{}{}, args...)).Bool()
	}
	waitFrame := func(selector string) {
		page.MustWait(`sel=>{const f=document.querySelector(sel);return !!f&&menuProbe.ready.has(f);}`, selector)
	}
	click := func(selector string) {
		t.Helper()
		point := page.MustEval(`sel=>{for(const el of document.querySelectorAll(sel)){const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
			if(r.width&&el.contains(document.elementFromPoint(x,y)))return {x,y};}return null;}`, selector)
		if point.Nil() {
			t.Fatalf("%s is not under the pointer", selector)
		}
		page.Mouse.MustMoveTo(point.Get("x").Num(), point.Get("y").Num())
		page.Mouse.MustClick(proto.InputMouseButtonLeft)
	}
	// press clicks a point where the frame itself is hit, so never on the menu above it.
	press := func(name, selector string) {
		t.Helper()
		point := page.MustEval(`sel=>{const f=document.querySelector(sel),r=f.getBoundingClientRect(),s=getComputedStyle(f),pad=parseFloat(s.paddingLeft)||0;
			for(const fy of [.5,.9,.1])for(const fx of [.5,.95,.05,.75,.25]){const x=Math.round(r.left+pad+(r.width-2*pad)*fx),y=Math.round(r.top+pad+(r.height-2*pad)*fy);
				if(document.elementFromPoint(x,y)===f)return {x,y};}return null;}`, selector)
		if point.Nil() {
			t.Fatalf("%s: no point of the frame is under the pointer", name)
		}
		page.Mouse.MustMoveTo(point.Get("x").Num(), point.Get("y").Num())
		page.Mouse.MustClick(proto.InputMouseButtonLeft)
	}
	reset := func() { page.MustEval(`()=>{menuProbe.seen=[];}`) }
	// escapes types a marker key after the Escape press. It takes the same way, so when it has arrived in the
	// frame, everything before has arrived too. The answer names what the frames saw of Escape.
	escapes := func(name, selector string) string {
		t.Helper()
		page.Keyboard.MustType(input.KeyQ)
		if !eventually(`sel=>{const own=document.querySelector(sel).contentWindow;return menuProbe.seen.some(k=>k.kind==='keyup'&&k.key==='q'&&k.source===own);}`, selector) {
			t.Errorf("%s: the marker key did not reach the frame", name)
		}
		return page.MustEval(`()=>menuProbe.seen.filter(k=>k.key==='Escape').map(k=>k.kind).join()`).Str()
	}

	// The Fruity dock scrolls and grows under the pointer, so its start button is no steady target; the one in the
	// menu bar is.
	menus := []struct{ name, opener, shown string }{
		{"window menu", `[data-window-menu="file"]`, `!!document.querySelector('.vd-window-menu.open')`},
		{"start menu", `#vd-start-button, .vd-global-brand`, `!document.getElementById('vd-start-menu').hidden`},
	}
	popups := []struct{ name, opener, shown string }{
		{"clock popup", `#vd-clock`, `!!document.querySelector('#vd-clock-popup:not([hidden])')`},
		{"notification centre", `#vd-notification-button`, `!!document.querySelector('#vd-notification-center:not([hidden])')`},
		{"quick settings", `#vd-quick-settings-button`, `!!document.querySelector('#vd-quick-settings:not([hidden])')`},
		{"window layouts", ``, `!!document.getElementById('vd-window-layout-menu')`},
		{"navigation menu", `#radialTrigger`, `!!document.querySelector('#radialMenu.open')`},
	}
	open := func(name, opener, shown string) {
		t.Helper()
		// The menu bar of the Fruity theme belongs to the active window.
		page.MustEval(`sel=>auditTest.focusWindow(document.querySelector(sel).dataset.windowId)`, sdkWindow)
		reset()
		if opener == "" {
			page.MustEval(`()=>auditTest.openWindowLayoutMenu(auditTest.state.activeWindowId)`)
		} else {
			click(opener)
		}
		if !eventually(`()=>` + shown) {
			t.Fatalf("%s: does not open", name)
		}
	}
	expectClosed := func(name, shown string) {
		t.Helper()
		if !eventually(`()=>!(` + shown + `)`) {
			t.Errorf("%s: stays open", name)
			page.MustEval(`()=>{document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));document.body.click();}`)
			page.MustWait(`()=>!(` + shown + `)`)
		}
	}

	for _, theme := range []string{"standard", "fruity"} {
		setSDKContextMenuTheme(page, theme)
		waitFrame(frames[2].selector)
		waitFrame(frames[3].selector)
		place := func(selector string, left int) {
			waitFrame(selector)
			page.MustEval(`(sel,left)=>{const el=auditTest.state.windows.get(document.querySelector(sel).dataset.windowId).element,b=auditTest.workspaceBoundsForWindow();
				el.style.width='300px';el.style.height='300px';el.style.left=left+'px';el.style.top=(b.height-300)+'px';}`, selector, left)
		}
		page.MustEval(`()=>auditTest.openApp('menusdk')`)
		place(sdkWindow, 640)

		// An app that finishes loading takes the keyboard, also under an open start menu.
		start := menus[1]
		name := theme + "/start menu, app starts under it"
		open(name, start.opener, start.shown)
		page.MustEval(`()=>auditTest.openApp('menuplain')`)
		place(plainWindow, 960)
		page.Keyboard.MustType(input.Escape)
		expectClosed(name, start.shown)
		page.MustEval(`sel=>document.querySelector(sel).focus()`, plainWindow)
		if got := escapes(name, plainWindow); got != "" {
			t.Errorf("%s: app saw %s of the Escape press", name, got)
		}

		for _, menu := range menus {
			for _, frame := range frames {
				name := theme + "/" + menu.name + "/" + frame.name
				open(name, menu.opener, menu.shown)
				press(name, frame.selector)
				expectClosed(name+", click", menu.shown)
				if !eventually(`sel=>menuProbe.seen.filter(k=>k.kind==='press'&&k.source===document.querySelector(sel).contentWindow).length===1`, frame.selector) {
					t.Errorf("%s: the frame did not receive the press", name)
				}

				open(name, menu.opener, menu.shown)
				page.MustEval(`sel=>document.querySelector(sel).focus()`, frame.selector)
				// The frame learns of the open menu through a message. A hand is slower than that, this test is not.
				time.Sleep(100 * time.Millisecond)
				page.Keyboard.MustType(input.Escape)
				expectClosed(name+", Escape", menu.shown)
				if got := escapes(name, frame.selector); got != "" {
					t.Errorf("%s: frame saw %s of the Escape press that closed the menu", name, got)
				}
				reset()
				page.Keyboard.MustType(input.Escape)
				if got := escapes(name, frame.selector); got != "keydown,keyup" {
					t.Errorf("%s: frame saw %q of an Escape press without a menu", name, got)
				}
			}

			// The click on the menu bar leaves the keyboard with the shell, which passes unused keys on to the app.
			name := theme + "/" + menu.name + "/Escape in the shell"
			open(name, menu.opener, menu.shown)
			page.Keyboard.MustType(input.Escape)
			expectClosed(name, menu.shown)
			if menu.name == start.name && !page.MustEval(`()=>document.activeElement.matches('#vd-start-button, .vd-global-brand, [data-fruity-dock-orb]') && document.activeElement.getClientRects().length > 0`).Bool() {
				t.Errorf("%s: focus did not return to a visible start button", name)
			}
			if got := escapes(name, sdkWindow); got != "" {
				t.Errorf("%s: app saw %s", name, got)
			}

			// What an app does by itself is not input: apps clear their context menu while they start.
			name = theme + "/" + menu.name + "/contextMenu.clear"
			open(name, menu.opener, menu.shown)
			page.MustEval(`sel=>{menuProbe.cleared=0;document.querySelector(sel).contentWindow.postMessage({clear:true},'*');}`, sdkWindow)
			page.MustWait(`()=>menuProbe.cleared===1`)
			if !page.MustEval(`()=>` + menu.shown).Bool() {
				t.Errorf("%s: closes the menu", name)
			} else {
				press(name, sdkWindow)
				expectClosed(name, menu.shown)
			}
		}

		name = theme + "/window menu entry"
		open(name, menus[0].opener, menus[0].shown)
		click(`.vd-window-menu.open [data-menu-action]`)
		if !eventually(`()=>menuProbe.seen.some(k=>k.kind==='action')`) {
			t.Errorf("%s: the choice did not reach the app", name)
		}
		expectClosed(name, menus[0].shown)
		name = theme + "/start menu entry"
		open(name, start.opener, start.shown)
		click(`#vd-start-menu .vd-start-item`)
		if !eventually(`()=>auditTest.state.windows.size===3`) {
			t.Errorf("%s: the app did not open", name)
		}
		expectClosed(name, start.shown)
		page.MustEval(`()=>auditTest.closeWindow(auditTest.state.activeWindowId)`)
		page.MustWait(`()=>auditTest.state.windows.size===2`)

		for _, popup := range popups {
			name := theme + "/" + popup.name
			open(name, popup.opener, popup.shown)
			press(name, frames[3].selector)
			expectClosed(name+", click", popup.shown)
		}

		page.MustEval(`()=>{for(const id of [...auditTest.state.windows.keys()])auditTest.closeWindow(id);}`)
		page.MustWait(`()=>auditTest.state.windows.size===0`)
	}
	if got := page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str(); got != "[]" {
		t.Fatal(got)
	}
}
