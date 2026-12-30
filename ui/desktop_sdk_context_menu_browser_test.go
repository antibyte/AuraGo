package ui

import (
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net/http"
	"regexp"
	"testing"
	"time"

	"aurago/internal/desktop"
	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

// sdkContextMenuProbeHTML is a generated app: it registers its menu through the real SDK and
// reports what comes back. The parent can ask it to open the menu at points of its own choice.
// It also reports the keys and presses it receives, and keeps its presses for itself.
const sdkContextMenuProbeHTML = `<!doctype html><html><head><meta charset="utf-8">%s<script src="/js/desktop/aura-desktop-sdk.js"></script>
<style>html,body{margin:0;width:100%%;height:100%%;overflow:hidden}</style></head><body><script>
const report=value=>parent.postMessage(Object.assign({probe:true},value),'*');
const items=Array.from({length:12},(_,i)=>({id:'item'+i,label:'Probe entry '+i,action:()=>report({kind:'action',id:'item'+i})}));
AuraDesktop.contextMenu.set(items);
addEventListener('message',event=>{if(event.data&&event.data.show)AuraDesktop.contextMenu.show(items,event.data.show);});
document.addEventListener('keydown',event=>report({kind:'key',key:event.key}),true);
document.addEventListener('keyup',event=>{if(event.key==='Enter'||event.key===' ')report({kind:'key',key:event.key+' release'})},true);
document.addEventListener('pointerdown',event=>{event.stopImmediatePropagation();report({kind:'press'});},true);
// The SDK's own contextmenu handler calls show through the same object.
const show=AuraDesktop.contextMenu.show;
AuraDesktop.contextMenu.show=(list,at)=>show(list,at).then(answer=>{report({kind:'shown'});return answer;});
// The answer to this request arrives after everything the shell has posted to this frame before.
addEventListener('message',event=>{const n=event.data&&event.data.sync;if(n)AuraDesktop.request('desktop:context',{}).then(()=>report({kind:'sync',n}));});
// Repeated, because widget frames can be ready before the test listens.
AuraDesktop.context().then(()=>setInterval(()=>report({kind:'ready'}),100));
</script></body></html>`

type sdkContextMenuPlacement struct {
	Left, Top, Width, Height       float64
	ViewWidth, ViewHeight          float64
	FrameLeft, FrameTop            float64
	FrameRight, FrameBottom, Items float64
}

const (
	sdkContextMenuWidgetFrame = ".vd-widget-frame"
	sdkContextMenuWindowFrame = `.vd-generated-frame[data-app-id="ctxprobe"]`
)

// serverScript returns a script that the server injects into app and widget pages.
func serverScript(t *testing.T, file, name string) string {
	t.Helper()
	found := regexp.MustCompile("(?s)const " + name + " = `(.*?)`").FindStringSubmatch(string(mustReadUIFile(t, "../internal/server/"+file)))
	if found == nil {
		t.Fatalf("%s not found in %s", name, file)
	}
	return found[1]
}

// openFrameProbeDesktop starts a desktop with the given apps and widgets; serve answers for their pages.
func openFrameProbeDesktop(t *testing.T, apps []desktop.AppManifest, widgets []desktop.Widget, serve func(r *http.Request) string) *rod.Page {
	t.Helper()
	requirePrecisionBrowserSmoke(t)

	settings := desktop.DesktopSettingDefaults()
	for key, value := range map[string]string{"windows.restore_session": "false", "windows.animations": "false", "pet.enabled": "false", "phone_gadget.enabled": "false", "desktop.show_widgets": "true"} {
		settings[key] = value
	}
	jsonHandler := func(value interface{}) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(value)
		})
	}
	return desktopAuditBrowserWithAPI(t, map[string]http.Handler{
		"/api/desktop/bootstrap": jsonHandler(map[string]interface{}{
			"enabled": true, "builtin_apps": desktop.BuiltinApps(), "shortcuts": []interface{}{}, "desktop_files": []interface{}{},
			"installed_apps": apps, "widgets": widgets,
			"workspace": map[string]interface{}{"readonly": false}, "settings": settings,
		}),
		"/api/desktop/embed-token":        jsonHandler(map[string]string{"token": ""}),
		"/api/desktop/integrations/todos": jsonHandler([]interface{}{}),
		"/files/desktop/": http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			_, _ = io.WriteString(w, serve(r))
		}),
	})
}

// openSDKContextMenuDesktop starts a desktop with the probe app as installed app and as widget. The page
// collects what the probe frames report in probeReady, probeActions and probe.
func openSDKContextMenuDesktop(t *testing.T) *rod.Page {
	t.Helper()
	bootstrap := serverScript(t, "desktop_sdk_channel.go", "desktopSDKChannelBootstrapScript")
	widget := fmt.Sprintf(sdkContextMenuProbeHTML, bootstrap)
	app := fmt.Sprintf(sdkContextMenuProbeHTML, bootstrap+serverScript(t, "server_routes_ui.go", "desktopAppKeyBridgeScript"))
	page := openFrameProbeDesktop(t,
		[]desktop.AppManifest{{ID: "ctxprobe", Name: "Context probe", Entry: "index.html"}},
		[]desktop.Widget{{ID: "ctxwidget", AppID: "ctxprobe", Title: "Probe widget", Entry: "widget.html", X: 3, Y: 1, W: 3, H: 2, Visible: true}},
		func(r *http.Request) string {
			if r.URL.Query().Get("widget_id") != "" {
				return widget
			}
			return app
		})
	page.MustEval(`()=>{window.probeReady=new Set();window.probeActions=[];window.probe={keys:[],presses:0,shown:0,sync:0};addEventListener('message',e=>{
		const d=e.data;if(!d||!d.probe)return;
		if(d.kind==='action')probeActions.push(d.id);
		else if(d.kind==='key')probe.keys.push({key:d.key,source:e.source});
		else if(d.kind==='press')probe.presses++;
		else if(d.kind==='shown')probe.shown++;
		else if(d.kind==='sync')probe.sync=d.n;
		else for(const f of document.querySelectorAll('iframe'))if(f.contentWindow===e.source)probeReady.add(f);
	});}`)
	return page
}

func setSDKContextMenuTheme(page *rod.Page, theme string) {
	page.MustEval(`theme=>{const a=auditTest;a.state.bootstrap.settings['appearance.theme']=theme;a.applyDesktopSettings();a.refreshSpacesForViewport();}`, theme)
}

func waitSDKContextMenuFrame(page *rod.Page, selector string) {
	page.MustWait(`sel=>{const f=document.querySelector(sel);return !!f&&probeReady.has(f);}`, selector)
}

func TestDesktopSDKContextMenuPositionBrowser(t *testing.T) {
	page := openSDKContextMenuDesktop(t)
	const widgetFrame, windowFrame = sdkContextMenuWidgetFrame, sdkContextMenuWindowFrame

	placement := func(selector string) sdkContextMenuPlacement {
		var p sdkContextMenuPlacement
		err := page.MustEval(`sel=>{const m=document.querySelector('.vd-context-menu'),f=document.querySelector(sel).getBoundingClientRect();
			return {Left:parseFloat(m.style.left),Top:parseFloat(m.style.top),Width:m.offsetWidth,Height:m.offsetHeight,ViewWidth:innerWidth,ViewHeight:innerHeight,
			FrameLeft:f.left,FrameTop:f.top,FrameRight:f.right,FrameBottom:f.bottom,Items:m.querySelectorAll('[data-context-action]').length};}`, selector).Unmarshal(&p)
		if err != nil {
			t.Fatal(err)
		}
		return p
	}
	// check compares the menu corner with the wanted point, moved inwards only where the screen needs it.
	check := func(name, selector string, x, y float64) {
		t.Helper()
		p := placement(selector)
		wantLeft := math.Max(8, math.Min(x, p.ViewWidth-p.Width-8))
		wantTop := math.Max(8, math.Min(y, p.ViewHeight-8-p.Height))
		if math.Abs(p.Left-wantLeft) > 2 || math.Abs(p.Top-wantTop) > 2 {
			t.Errorf("%s: menu at (%.1f, %.1f), want (%.1f, %.1f); pointer (%.1f, %.1f), frame origin (%.1f, %.1f)",
				name, p.Left, p.Top, wantLeft, wantTop, x, y, p.FrameLeft, p.FrameTop)
		}
		if p.Left < 0 || p.Top < 0 || p.Left+p.Width > p.ViewWidth || p.Top+p.Height > p.ViewHeight {
			t.Errorf("%s: menu leaves the screen: %+v", name, p)
		}
		if p.Items != 12 {
			t.Errorf("%s: menu shows %.0f app items, want 12", name, p.Items)
		}
	}
	closeMenu := func() {
		page.MustEval(`()=>{document.body.click();}`)
		page.MustWait(`()=>!document.querySelector('.vd-context-menu')`)
	}
	// rightClick presses the real mouse button over a fraction of the frame's on-screen box.
	rightClick := func(name, selector string, fx, fy float64) {
		t.Helper()
		point := page.MustEval(`(sel,fx,fy)=>{const f=document.querySelector(sel),r=f.getBoundingClientRect();
			const x=Math.round(r.left+r.width*fx),y=Math.round(r.top+r.height*fy);
			return {x,y,hit:document.elementFromPoint(x,y)===f};}`, selector, fx, fy)
		x, y := point.Get("x").Num(), point.Get("y").Num()
		if !point.Get("hit").Bool() {
			t.Fatalf("%s: frame is not under the pointer (%.0f, %.0f)", name, x, y)
		}
		page.Mouse.MustMoveTo(x, y)
		page.Mouse.MustClick(proto.InputMouseButtonRight)
		page.MustWait(`()=>!!document.querySelector('.vd-context-menu [data-context-action]')`)
		check(name, selector, x, y)
		// The chosen entry must still reach the app.
		page.MustEval(`()=>{probeActions.length=0;document.querySelector('.vd-context-menu [data-context-action]').click();}`)
		page.MustWait(`()=>probeActions.join()==='item0'`)
	}
	// setWindow puts the probe window into one geometry, starting from a plain restored window.
	setWindow := func(mode string) {
		page.MustEval(`mode=>{const a=auditTest,el=document.querySelector('.vd-window[data-window-id="'+a.state.activeWindowId+'"]')||a.state.windows.get(a.state.activeWindowId).element;
			el.style.transform='';el.style.transformOrigin='';
			const b=a.workspaceBoundsForWindow();
			const place=(l,t)=>{el.style.left=l+'px';el.style.top=t+'px';el.style.width='560px';el.style.height='420px';};
			if(mode==='moved')place(430,210);
			if(mode==='corner')place(b.width-560,b.height-420);
			if(mode==='scaled'){place(380,190);el.style.transformOrigin='0 0';el.style.transform='scale(0.75)';}
			if(mode==='maximized')el.querySelector('[data-action="maximize"]').click();
		}`, mode)
	}
	for _, theme := range []string{"standard", "fruity"} {
		page.MustSetViewport(1280, 900, 1, false)
		setSDKContextMenuTheme(page, theme)

		waitSDKContextMenuFrame(page, widgetFrame)
		rightClick(theme+"/widget", widgetFrame, 0.5, 0.5)

		page.MustEval(`()=>auditTest.openApp('ctxprobe')`)
		waitSDKContextMenuFrame(page, windowFrame)
		rightClick(theme+"/first position", windowFrame, 0.5, 0.4)

		for _, tc := range []struct {
			mode   string
			fx, fy float64
			dpr    float64
		}{
			{"moved", 0.3, 0.3, 1},
			{"moved", 0.3, 0.3, 1.5},
			{"scaled", 0.6, 0.6, 1},
			{"corner", 0.98, 0.97, 1},
			{"maximized", 0.4, 0.3, 1},
			{"maximized", 0.99, 0.99, 1},
		} {
			page.MustSetViewport(1280, 900, tc.dpr, false)
			// A second "maximized" row reuses the maximised window.
			if !page.MustEval(`m=>m==='maximized'&&auditTest.state.windows.get(auditTest.state.activeWindowId).maximized===true`, tc.mode).Bool() {
				setWindow(tc.mode)
			}
			rightClick(fmt.Sprintf("%s/%s at %.2f,%.2f dpr %.1f", theme, tc.mode, tc.fx, tc.fy, tc.dpr), windowFrame, tc.fx, tc.fy)
		}

		// The frame is untrusted: a point far outside it may not move the menu beyond its own area.
		page.MustEval(`()=>document.querySelector('.vd-window [data-action="maximize"]').click()`)
		setWindow("moved")
		for _, tc := range []struct {
			name, point string
			right, down bool
		}{
			{"beyond the lower right", `({x:99999,y:99999})`, true, true},
			{"beyond the upper left", `({x:-99999,y:-99999})`, false, false},
			{"not finite", `({x:Infinity,y:NaN})`, false, false},
		} {
			page.MustEval(`(sel,point)=>document.querySelector(sel).contentWindow.postMessage({show:eval(point)},'*')`, windowFrame, tc.point)
			page.MustWait(`()=>!!document.querySelector('.vd-context-menu [data-context-action]')`)
			p := placement(windowFrame)
			x, y := p.FrameLeft, p.FrameTop
			if tc.right {
				x = p.FrameRight
			}
			if tc.down {
				y = p.FrameBottom
			}
			check(theme+"/"+tc.name, windowFrame, x, y)
			closeMenu()
		}
		page.MustEval(`()=>auditTest.closeWindow(auditTest.state.activeWindowId)`)
		page.MustWait(`sel=>!document.querySelector(sel)`, windowFrame)
	}
	if got := page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str(); got != "[]" {
		t.Fatal(got)
	}
}

// The shell never receives input that lands in an app frame, so the SDK has to report it. All input here is
// real: synthetic events inside the frame are not trusted and would prove nothing.
func TestDesktopSDKContextMenuDismissBrowser(t *testing.T) {
	// A broken shell costs one poll per failing case, more than the usual page timeout allows.
	page := openSDKContextMenuDesktop(t).CancelTimeout().Timeout(90 * time.Second)

	// eventually polls a page condition for a short time, so that one run lists every failing case.
	eventually := func(condition string, args ...interface{}) bool {
		return page.MustEval(`(condition,args)=>new Promise(done=>{const test=eval(condition),end=Date.now()+1500;
			(function poll(){if(test(...args))return done(true);if(Date.now()>end)return done(false);setTimeout(poll,20);})();})`, condition, append([]interface{}{}, args...)).Bool()
	}
	forceClose := func() {
		page.MustEval(`()=>{document.body.click();}`)
		page.MustWait(`()=>!document.querySelector('.vd-context-menu')`)
	}
	expectGone := func(name string) {
		t.Helper()
		if !eventually(`()=>!document.querySelector('.vd-context-menu')`) {
			t.Errorf("%s: menu stays open", name)
			forceClose()
		}
	}
	// press clicks a real mouse button on a point where the frame itself is hit, so never on the menu. The
	// fractions refer to the content box: a press on the frame's padding (widgets) lands in the shell.
	press := func(name, selector string, button proto.InputMouseButton, fractions ...float64) {
		t.Helper()
		point := page.MustEval(`(sel,list)=>{const f=document.querySelector(sel),r=f.getBoundingClientRect(),s=getComputedStyle(f),px=v=>parseFloat(v)||0;
			const left=r.left+f.clientLeft+px(s.paddingLeft),top=r.top+f.clientTop+px(s.paddingTop);
			const width=f.clientWidth-px(s.paddingLeft)-px(s.paddingRight),height=f.clientHeight-px(s.paddingTop)-px(s.paddingBottom);
			for(let i=0;i<list.length;i+=2){const x=Math.round(left+width*list[i]),y=Math.round(top+height*list[i+1]);
				if(document.elementFromPoint(x,y)===f)return {x,y};}
			return null;}`, selector, fractions)
		if point.Nil() {
			t.Fatalf("%s: no point of the frame is under the pointer", name)
		}
		page.Mouse.MustMoveTo(point.Get("x").Num(), point.Get("y").Num())
		page.Mouse.MustClick(button)
	}
	// open right-clicks the frame and waits until the frame has the answer to its menu request.
	open := func(name, selector string) {
		t.Helper()
		page.MustEval(`()=>{probe.shown=0;}`)
		press(name, selector, proto.InputMouseButtonRight, 0.5, 0.5)
		page.MustWait(`()=>probe.shown>0&&!!document.querySelector('.vd-context-menu [data-context-action]')`)
	}
	leftClickOutsideMenu := func(name, selector string) {
		t.Helper()
		page.MustEval(`()=>{probe.presses=0;}`)
		press(name, selector, proto.InputMouseButtonLeft, 0.05, 0.05, 0.05, 0.5, 0.05, 0.95, 0.5, 0.05, 0.95, 0.05, 0.95, 0.5, 0.95, 0.95, 0.5, 0.95)
		expectGone(name)
		if !eventually(`()=>probe.presses===1`) {
			t.Errorf("%s: app did not receive the press", name)
		}
	}
	syncs := 0
	// escapes counts the Escape presses the probe frames have seen since the last reset of probe.keys. One that
	// reached another frame than the given one counts as 100, so no expected number can match it.
	escapes := func(selector string) int {
		t.Helper()
		syncs++
		page.MustEval(`(sel,n)=>document.querySelector(sel).contentWindow.postMessage({sync:n},'*')`, selector, syncs)
		page.MustWait(`n=>probe.sync===n`, syncs)
		return page.MustEval(`sel=>{const own=document.querySelector(sel).contentWindow;
			return probe.keys.filter(k=>k.key==='Escape').reduce((sum,k)=>sum+(k.source===own?1:100),0);}`, selector).Int()
	}
	resetKeys := func() { page.MustEval(`()=>{probe.keys=[];}`) }

	for _, theme := range []string{"standard", "fruity"} {
		setSDKContextMenuTheme(page, theme)
		waitSDKContextMenuFrame(page, sdkContextMenuWidgetFrame)
		page.MustEval(`()=>auditTest.openApp('ctxprobe')`)
		waitSDKContextMenuFrame(page, sdkContextMenuWindowFrame)
		// The window goes to the lower right corner, clear of the widget.
		page.MustEval(`()=>{const a=auditTest,el=a.state.windows.get(a.state.activeWindowId).element,b=a.workspaceBoundsForWindow();
			el.style.left=(b.width-560)+'px';el.style.top=(b.height-420)+'px';el.style.width='560px';el.style.height='420px';}`)

		for _, frame := range []struct{ name, selector string }{
			{"widget", sdkContextMenuWidgetFrame},
			{"window", sdkContextMenuWindowFrame},
		} {
			name := theme + "/" + frame.name

			open(name+"/a", frame.selector)
			leftClickOutsideMenu(name+"/a left click in the same frame", frame.selector)

			open(name+"/b", frame.selector)
			// The key goes to an app, not to the shell. Which frame has it shows in the counts below: Chrome can leave
			// activeElement on the window's iframe after real input has moved the focus to the widget.
			if !page.MustEval(`()=>document.activeElement.tagName==='IFRAME'`).Bool() {
				t.Errorf("%s/b: the focus is in the shell", name)
			}
			resetKeys()
			page.Keyboard.MustType(input.Escape)
			expectGone(name + "/b Escape")
			if got := escapes(frame.selector); got != 0 {
				t.Errorf("%s/b: app saw %d Escape presses while its menu was open, want 0", name, got)
			}

			page.Keyboard.MustType(input.Escape)
			if got := escapes(frame.selector); got != 1 {
				t.Errorf("%s/c: app saw %d Escape presses in total, want only the one without a menu", name, got)
			}

			open(name+"/d", frame.selector)
			forceClose()
			escapes(frame.selector)
			resetKeys()
			page.Keyboard.MustType(input.Escape)
			if got := escapes(frame.selector); got != 1 {
				t.Errorf("%s/d: app saw %d Escape presses after the shell closed the menu, want 1", name, got)
			}

			open(name+"/e", frame.selector)
			entry := page.MustEval(`()=>{const r=document.querySelector('.vd-context-menu [data-context-action]').getBoundingClientRect();
				probeActions.length=0;return {x:r.left+r.width/2,y:r.top+r.height/2};}`)
			page.Mouse.MustMoveTo(entry.Get("x").Num(), entry.Get("y").Num())
			page.Mouse.MustClick(proto.InputMouseButtonLeft)
			if !eventually(`()=>probeActions.join()==='item0'`) {
				t.Errorf("%s/e: the chosen entry did not reach the app", name)
			}
			expectGone(name + "/e choosing an entry")
		}

		open(theme+"/widget then window", sdkContextMenuWidgetFrame)
		leftClickOutsideMenu(theme+"/menu of the widget, left click in the window", sdkContextMenuWindowFrame)
		open(theme+"/window then widget", sdkContextMenuWindowFrame)
		leftClickOutsideMenu(theme+"/menu of the window, left click in the widget", sdkContextMenuWidgetFrame)

		page.MustEval(`()=>auditTest.closeWindow(auditTest.state.activeWindowId)`)
		page.MustWait(`sel=>!document.querySelector(sel)`, sdkContextMenuWindowFrame)
	}
	if got := page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str(); got != "[]" {
		t.Fatal(got)
	}
}
