package ui

import (
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"regexp"
	"testing"

	"aurago/internal/desktop"
	"github.com/go-rod/rod/lib/proto"
)

// sdkContextMenuProbeHTML is a generated app: it registers its menu through the real SDK and
// reports what comes back. The parent can ask it to open the menu at points of its own choice.
const sdkContextMenuProbeHTML = `<!doctype html><html><head><meta charset="utf-8">%s<script src="/js/desktop/aura-desktop-sdk.js"></script>
<style>html,body{margin:0;width:100%%;height:100%%;overflow:hidden}</style></head><body><script>
const report=value=>parent.postMessage(Object.assign({probe:true},value),'*');
const items=Array.from({length:12},(_,i)=>({id:'item'+i,label:'Probe entry '+i,action:()=>report({kind:'action',id:'item'+i})}));
AuraDesktop.contextMenu.set(items);
addEventListener('message',event=>{if(event.data&&event.data.show)AuraDesktop.contextMenu.show(items,event.data.show);});
// Repeated, because widget frames can be ready before the test listens.
AuraDesktop.context().then(()=>setInterval(()=>report({kind:'ready'}),100));
</script></body></html>`

type sdkContextMenuPlacement struct {
	Left, Top, Width, Height       float64
	ViewWidth, ViewHeight          float64
	FrameLeft, FrameTop            float64
	FrameRight, FrameBottom, Items float64
}

func TestDesktopSDKContextMenuPositionBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)

	// The frame gets the same channel bootstrap that the server injects into generated apps.
	channel := regexp.MustCompile("(?s)const desktopSDKChannelBootstrapScript = `(.*?)`").
		FindStringSubmatch(string(mustReadUIFile(t, "../internal/server/desktop_sdk_channel.go")))
	if channel == nil {
		t.Fatal("desktop SDK channel bootstrap not found")
	}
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
	page := desktopAuditBrowserWithAPI(t, map[string]http.Handler{
		"/api/desktop/bootstrap": jsonHandler(map[string]interface{}{
			"enabled": true, "builtin_apps": desktop.BuiltinApps(), "shortcuts": []interface{}{}, "desktop_files": []interface{}{},
			"installed_apps": []desktop.AppManifest{{ID: "ctxprobe", Name: "Context probe", Entry: "index.html"}},
			"widgets":        []desktop.Widget{{ID: "ctxwidget", AppID: "ctxprobe", Title: "Probe widget", Entry: "widget.html", X: 3, Y: 1, W: 3, H: 2, Visible: true}},
			"workspace":      map[string]interface{}{"readonly": false}, "settings": settings,
		}),
		"/api/desktop/embed-token": jsonHandler(map[string]string{"token": ""}),
		"/files/desktop/": http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			fmt.Fprintf(w, sdkContextMenuProbeHTML, channel[1])
		}),
	})
	page.MustEval(`()=>{window.probeReady=new Set();window.probeActions=[];addEventListener('message',e=>{
		if(!e.data||!e.data.probe)return;
		if(e.data.kind==='action')probeActions.push(e.data.id);
		else for(const f of document.querySelectorAll('iframe'))if(f.contentWindow===e.source)probeReady.add(f);
	});}`)

	const widgetFrame = ".vd-widget-frame"
	const windowFrame = `.vd-generated-frame[data-app-id="ctxprobe"]`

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
	waitFrame := func(selector string) {
		page.MustWait(`sel=>{const f=document.querySelector(sel);return !!f&&probeReady.has(f);}`, selector)
	}

	for _, theme := range []string{"standard", "fruity"} {
		page.MustSetViewport(1280, 900, 1, false)
		page.MustEval(`theme=>{const a=auditTest;a.state.bootstrap.settings['appearance.theme']=theme;a.applyDesktopSettings();a.refreshSpacesForViewport();}`, theme)

		waitFrame(widgetFrame)
		rightClick(theme+"/widget", widgetFrame, 0.5, 0.5)

		page.MustEval(`()=>auditTest.openApp('ctxprobe')`)
		waitFrame(windowFrame)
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
