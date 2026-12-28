package ui

import (
	"encoding/json"
	"net/http"
	"testing"
	"time"

	"aurago/internal/desktop"
	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

func dispatchDesktopEscapeRepeat(t *testing.T, page *rod.Page) {
	t.Helper()
	for _, event := range []proto.InputDispatchKeyEvent{
		{Type: proto.InputDispatchKeyEventTypeKeyDown, Key: "Escape", Code: "Escape", WindowsVirtualKeyCode: 27},
		{Type: proto.InputDispatchKeyEventTypeKeyDown, Key: "Escape", Code: "Escape", WindowsVirtualKeyCode: 27, AutoRepeat: true},
		{Type: proto.InputDispatchKeyEventTypeKeyDown, Key: "Escape", Code: "Escape", WindowsVirtualKeyCode: 27, AutoRepeat: true},
		{Type: proto.InputDispatchKeyEventTypeKeyUp, Key: "Escape", Code: "Escape", WindowsVirtualKeyCode: 27},
	} {
		if err := event.Call(page); err != nil {
			t.Fatalf("dispatch Escape sequence: %v", err)
		}
	}
}

func TestDesktopCompactTaskbarEscapeOwnsSDKPressBrowser(t *testing.T) {
	page := openSDKContextMenuDesktop(t).Timeout(90 * time.Second)
	setSDKContextMenuTheme(page, "standard")
	page.MustEval(`()=>auditTest.openApp('ctxprobe')`)
	waitSDKContextMenuFrame(page, sdkContextMenuWindowFrame)
	page.MustSetViewport(390, 844, 1, false)
	page.MustEval(`()=>{
		const frame=document.querySelector('.vd-generated-frame[data-app-id="ctxprobe"]');
		auditTest.focusWindow(frame.dataset.windowId);
		frame.focus();
		probe.keys=[];probe.sync=0;
	}`)
	page.MustElement("#vd-taskbar-more").MustClick()
	page.MustWait(`()=>document.getElementById('vd-taskbar-overflow').dataset.open==='true'`)
	page.MustEval(`()=>document.getElementById('vd-widget-drawer-btn').focus()`)
	page.MustWait(`()=>document.activeElement===document.getElementById('vd-widget-drawer-btn')`)
	dispatchDesktopEscapeRepeat(t, page)
	page.MustWait(`()=>document.getElementById('vd-taskbar-overflow').dataset.open==='false'`)
	page.MustEval(`()=>document.querySelector('.vd-generated-frame[data-app-id="ctxprobe"]').contentWindow.postMessage({sync:1},'*')`)
	page.MustWait(`()=>probe.sync===1`)
	if got := page.MustEval(`()=>probe.keys.filter(event=>event.key==='Escape').length`).Num(); got != 0 {
		t.Fatalf("active SDK app received %v compact-taskbar Escape events", got)
	}
}

func TestDesktopCompactTaskbarHiddenPinBrowser(t *testing.T) {
	page := desktopAuditBrowserWithAPI(t, map[string]http.Handler{
		"/api/desktop/bootstrap": http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			apps := desktop.BuiltinApps()
			for i := range apps {
				if apps[i].ID == "files" {
					apps[i].StartVisible = false
				}
			}
			settings := desktop.DesktopSettingDefaults()
			settings["windows.animations"] = "false"
			settings["appearance.theme"] = "standard"
			settings["appearance.dock_pins"] = `["calculator","files"]`
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]any{
				"enabled": true, "builtin_apps": apps, "settings": settings,
				"workspace": map[string]bool{"readonly": false},
			})
		}),
	})
	page.MustSetViewport(320, 720, 1, false)
	page.MustEval(`() => auditTest.openApp('calculator')`)
	const pin = "#vd-taskbar-overflow [data-pin-app-id='files']"
	page.MustWait(`() => !!document.querySelector('#vd-taskbar-apps [data-app-id="calculator"].running')`)
	for _, width := range []int{320, 390, 430, 540} {
		page.MustSetViewport(width, 720, 1, false)
		page.MustElement("#vd-taskbar-more").MustClick()
		if !page.MustEval(`sel => {
			const button = document.querySelector(sel);
			if (!button || !button.innerText.trim() || button.offsetHeight < 40) return false;
			const panel = document.getElementById('vd-taskbar-overflow');
			return panel.querySelectorAll('[data-pin-app-id]').length === 1
				&& panel.scrollWidth <= panel.clientWidth + 1
				&& !document.querySelector('#vd-start-menu button[data-app-id="files"]');
		}`, pin).Bool() {
			t.Fatalf("idle pin was hidden, duplicated or added to Start at %d px", width)
		}
		page.Keyboard.MustType(input.Escape)
		page.MustWait(`sel => !document.querySelector(sel) && document.activeElement?.id === 'vd-taskbar-more'`, pin)
	}
	page.MustSetViewport(390, 844, 1, false)
	page.MustElement("#vd-taskbar-more").MustClick()
	page.MustElement(pin).MustFocus()
	page.MustSetViewport(768, 720, 1, false)
	page.MustWait(`() => document.activeElement?.matches('#vd-taskbar-apps [data-pin-app-id="files"]') === true`)
	page.MustSetViewport(390, 844, 1, false)
	page.MustElement("#vd-taskbar-more").MustClick()
	page.MustElement(pin).MustHover()
	page.Mouse.MustClick(proto.InputMouseButtonRight)
	page.MustWait(`() => !!document.querySelector('.vd-context-menu [data-context-action="app-windows"]')
		&& document.activeElement?.matches('.vd-context-menu .vd-context-item') === true`)
	dispatchDesktopEscapeRepeat(t, page)
	page.MustWait(`() => !document.querySelector('.vd-context-menu')`)
	if !page.MustEval(`sel => document.getElementById('vd-taskbar-overflow').dataset.open === 'true'
		&& document.activeElement === document.querySelector(sel)`, pin).Bool() {
		t.Fatal("Escape must return to the idle pin without closing More")
	}
	page.Keyboard.MustType(input.Escape)
	page.MustWait(`sel => !document.querySelector(sel) && document.activeElement?.id === 'vd-taskbar-more'`, pin)
	page.MustElement("#vd-taskbar-more").MustClick()
	page.MustElement(pin).MustFocus()
	page.Keyboard.MustType(input.Enter)
	page.MustWait(`() => [...auditTest.state.windows.values()].some(win => win.appId === 'files') && document.getElementById('vd-taskbar-overflow').dataset.open === 'false'`)
	page.MustElement("#vd-taskbar-more").MustClick()
	if page.MustHas(pin) {
		t.Fatal("running Files was duplicated among idle pins")
	}
	page.MustSetViewport(768, 720, 1, false)
	page.MustWait(`() => document.getElementById('vd-taskbar-more').hidden && !document.querySelector('#vd-taskbar-overflow [data-pin-app-id]')`)
}

func TestDesktopCompactTaskbarBrowser(t *testing.T) {
	page := desktopAuditBrowser(t)
	page.MustEval(`async()=>{
		const a=auditTest;
		a.state.bootstrap.settings['windows.animations']='false';
		a.state.bootstrap.settings['appearance.theme']='standard';
		a.state.bootstrap.settings['appearance.dock_pins']=JSON.stringify(['calculator','files','writer','terminal']);
		a.applyDesktopSettings();
		for(const appId of ['calculator','writer','terminal','editor','files']){
			a.openApp(appId,{forceNew:true});
			await new Promise(resolve=>requestAnimationFrame(resolve));
		}
	}`)
	page.MustWait(`()=>document.querySelectorAll('#vd-taskbar-apps .vd-task-button.running').length>=3`)
	if !page.MustEval(`()=>document.getElementById('vd-space-pager')?.parentElement?.id==='vd-taskbar-overflow'`).Bool() {
		t.Fatal("space pager was not mounted in the shared tray/overflow group")
	}

	for _, width := range []int{320, 390, 430} {
		page.MustSetViewport(width, 720, 1, false)
		page.MustWait(`()=>!document.getElementById('vd-taskbar-more')?.hidden`)
		if !page.MustEval(`()=>{
			const bar=document.querySelector('.vd-taskbar');
			const apps=document.getElementById('vd-taskbar-apps');
			const more=document.getElementById('vd-taskbar-more');
			const overview=document.getElementById('vd-taskbar-window-overview');
			const running=[...apps.querySelectorAll('.vd-task-button.running')].filter(node=>getComputedStyle(node).display!=='none');
			const appRect=apps.getBoundingClientRect();
			const visibleRunning=running.some(node=>{
				const rect=node.getBoundingClientRect();
				return rect.width>=40&&rect.left>=appRect.left-1&&rect.right<=appRect.right+1;
			});
			const buttons=[more,overview].map(node=>node.getBoundingClientRect());
			const unusedPins=[...apps.querySelectorAll('.vd-task-button.pinned:not(.running)')].every(node=>getComputedStyle(node).display==='none');
			return document.body.dataset.theme==='standard'&&visibleRunning&&unusedPins&&apps.getBoundingClientRect().width>=42
				&&buttons.every(rect=>rect.width>=38&&rect.left>=0&&rect.right<=innerWidth)
				&&bar.getBoundingClientRect().left>=0&&bar.getBoundingClientRect().right<=innerWidth
				&&document.documentElement.scrollWidth<=innerWidth+1&&more.getAttribute('aria-expanded')==='false';
		}`).Bool() {
			t.Fatalf("Standard taskbar is clipped or leaves no full running app at %d px", width)
		}

		page.MustEval(`()=>document.getElementById('vd-taskbar-more').click()`)
		page.MustWait(`()=>document.getElementById('vd-taskbar-more').getAttribute('aria-expanded')==='true'`)
		if !page.MustEval(`()=>{
			const panel=document.getElementById('vd-taskbar-overflow');
			const rect=panel.getBoundingClientRect();
			const ids=['vd-fullscreen-button','vd-widget-drawer-btn','vd-show-desktop-btn','vd-notification-button','vd-quick-settings-button','vd-clock','vd-live-speech-button','vd-agent-button'];
			const controls=ids.map(id=>document.getElementById(id));
			const visible=controls.every(node=>node&&getComputedStyle(node).display!=='none'&&node.getBoundingClientRect().width>=30);
			return panel.dataset.open==='true'&&rect.width>160&&rect.left>=0&&rect.right<=innerWidth&&rect.top>=0&&rect.bottom<=innerHeight&&visible;
		}`).Bool() {
			t.Fatalf("taskbar overflow actions are hidden or clipped at %d px", width)
		}
		page.Keyboard.MustType(input.Escape)
		page.MustWait(`()=>document.getElementById('vd-taskbar-more').getAttribute('aria-expanded')==='false'`)
		if !page.MustEval(`()=>document.activeElement===document.getElementById('vd-taskbar-more')`).Bool() {
			t.Fatalf("Escape did not return focus to More at %d px", width)
		}

		page.MustEval(`()=>document.getElementById('vd-taskbar-more').click()`)
		page.MustWait(`()=>document.getElementById('vd-taskbar-overflow').dataset.open==='true'`)
		page.MustEval(`()=>document.getElementById('vd-agent-button').click()`)
		page.MustWait(`()=>[...auditTest.state.windows.values()].some(win=>win.appId==='agent-chat')&&document.getElementById('vd-taskbar-overflow').dataset.open==='false'`)

		page.MustEval(`()=>document.getElementById('vd-taskbar-window-overview').click()`)
		page.MustWait(`()=>AuraDesktopWindowOverview.isOpen()&&document.querySelector('#vd-window-overview')?.dataset.overviewMode==='switcher'`)
		if err := page.Keyboard.Press(input.Escape); err != nil {
			t.Fatal(err)
		}
		page.MustWait(`()=>!AuraDesktopWindowOverview.isOpen()`)
	}

	for _, width := range []int{431, 460, 480, 540, 640} {
		page.MustSetViewport(width, 720, 1, false)
		page.MustEval(`async()=>{
			await new Promise(resolve=>requestAnimationFrame(resolve));
			await new Promise(resolve=>requestAnimationFrame(resolve));
			const more=document.getElementById('vd-taskbar-more');
			const panel=document.getElementById('vd-taskbar-overflow');
			if(!more.hidden&&panel.dataset.open!=='true')more.click();
			await new Promise(resolve=>requestAnimationFrame(resolve));
			document.getElementById('vd-agent-button')?.focus({preventScroll:false});
		}`)
		geometry := page.MustEval(`()=>{
			const bar=document.querySelector('.vd-taskbar').getBoundingClientRect();
			const apps=document.getElementById('vd-taskbar-apps').getBoundingClientRect();
			const system=document.querySelector('.vd-taskbar-system').getBoundingClientRect();
			const systemNode=document.querySelector('.vd-taskbar-system');
			const agent=document.getElementById('vd-agent-button').getBoundingClientRect();
			const panel=document.getElementById('vd-taskbar-overflow').getBoundingClientRect();
			const panelNode=document.getElementById('vd-taskbar-overflow');
			const running=[...document.querySelectorAll('#vd-taskbar-apps .vd-task-button.running')].map(node=>{
				const rect=node.getBoundingClientRect(); return [node.dataset.appId,Math.round(rect.left),Math.round(rect.right),Math.round(rect.width),getComputedStyle(node).display];
			});
			return JSON.stringify({viewport:innerWidth,bar:[Math.round(bar.left),Math.round(bar.right)],appsWidth:Math.round(apps.width),
				system:[Math.round(system.left),Math.round(system.right)],agent:[Math.round(agent.left),Math.round(agent.right)],
				overflowOpen:document.getElementById('vd-taskbar-overflow').dataset.open==='true',panel:[Math.round(panel.left),Math.round(panel.right)],
				moreHidden:document.getElementById('vd-taskbar-more').hidden,compactMatch:matchMedia('(max-width: 540px)').matches,shell:document.body.dataset.shell,
				active:document.activeElement?.id,agentHosted:innerWidth<=540?panelNode.dataset.open==='true'&&panelNode.contains(document.getElementById('vd-agent-button')):panelNode.dataset.open==='false'&&systemNode.contains(document.getElementById('vd-agent-button')),running,
				documentWidth:document.documentElement.scrollWidth});
		}`).Str()
		t.Logf("taskbar geometry at %d px: %s", width, geometry)
		if !page.MustEval(`()=>{
			const bar=document.querySelector('.vd-taskbar');
			const apps=document.getElementById('vd-taskbar-apps');
			const system=document.querySelector('.vd-taskbar-system');
			const agent=document.getElementById('vd-agent-button');
			const more=document.getElementById('vd-taskbar-more');
			const panel=document.getElementById('vd-taskbar-overflow');
			const running=[...apps.querySelectorAll('.vd-task-button.running')].filter(node=>getComputedStyle(node).display!=='none');
			const appRect=apps.getBoundingClientRect();
			const visibleRunning=running.some(node=>{
				const rect=node.getBoundingClientRect();
				return rect.width>=40&&rect.left>=appRect.left-1&&rect.right<=appRect.right+1;
			});
			const rect=agent.getBoundingClientRect(),systemRect=system.getBoundingClientRect(),panelRect=panel.getBoundingClientRect();
			const compact=innerWidth<=540;
			const agentHosted=compact?panel.dataset.open==='true'&&panel.contains(agent):panel.dataset.open==='false'&&system.contains(agent);
			return document.body.dataset.theme==='standard'&&more.hidden===!compact&&agentHosted
				&& visibleRunning&&document.activeElement===agent&&rect.width>=38&&rect.left>=0&&rect.right<=innerWidth
				&&rect.top>=0&&rect.bottom<=innerHeight
				&&(!compact||(panelRect.left>=0&&panelRect.right<=innerWidth&&panelRect.top>=0&&panelRect.bottom<=innerHeight))
				&&bar.getBoundingClientRect().left>=0&&bar.getBoundingClientRect().right<=innerWidth
				&&document.documentElement.scrollWidth<=innerWidth+1;
		}`).Bool() {
			t.Fatalf("Standard taskbar clips a running app or focused Agent at %d px", width)
		}
	}

	for _, width := range []int{320, 390, 430} {
		page.MustEval(`()=>{
			const a=auditTest;
			a.state.bootstrap.settings['appearance.theme']='fruity';
			a.applyDesktopSettings();
		}`)
		page.MustWait(`()=>document.body.dataset.theme==='fruity'`)
		page.MustSetViewport(width, 720, 1, false)
		page.MustWait(`()=>!!document.querySelector('.vd-dock-button[data-app-id="calculator"]')`)
		t.Logf("fruity geometry at %d px: %s", width, page.MustEval(`()=>{
			const dock=document.querySelector('.vd-dock')?.getBoundingClientRect();
			const dockNode=document.querySelector('.vd-dock');
			const scroll=dockNode?.querySelector('.vd-dock-scroll');
			const track=dockNode?.querySelector('.vd-dock-track');
			const launcherNode=dockNode?.querySelector('.vd-dock-button');
			const launcher=launcherNode?.getBoundingClientRect();
			const scrollRect=scroll?.getBoundingClientRect();
			const arrows=[...dockNode?.querySelectorAll('.vd-dock-scroll-button')||[]].map(node=>{
				const rect=node.getBoundingClientRect(); return [Math.round(rect.left),Math.round(rect.right),getComputedStyle(node).display];
			});
			return JSON.stringify({viewport:innerWidth,theme:document.body.dataset.theme,shell:document.body.dataset.shell,
				dock:dock&&[Math.round(dock.left),Math.round(dock.right),Math.round(dock.width)],
				launcher:launcher&&[Math.round(launcher.left),Math.round(launcher.right),Math.round(launcher.width)],
				scroll:scroll&&[Math.round(scroll.getBoundingClientRect().left),Math.round(scroll.getBoundingClientRect().right),scroll.scrollLeft,scroll.scrollWidth],
				track:track&&[Math.round(track.getBoundingClientRect().left),Math.round(track.getBoundingClientRect().right),track.scrollWidth],
				transform:launcherNode&&getComputedStyle(launcherNode).transform,animation:launcherNode&&getComputedStyle(launcherNode).animationName,
				arrows,
				moreHidden:document.getElementById('vd-taskbar-more').hidden,overviewHidden:document.getElementById('vd-taskbar-window-overview').hidden,
				documentWidth:document.documentElement.scrollWidth});
		}`).Str())
		if !page.MustEval(`()=>{
			const dock=document.querySelector('.vd-dock');
			const launcher=dock?.querySelector('.vd-dock-button');
			const rect=launcher?.getBoundingClientRect();
			const scroll=dock?.querySelector('.vd-dock-scroll')?.getBoundingClientRect();
			const arrows=[...dock?.querySelectorAll('.vd-dock-scroll-button')||[]];
			const reachable=!!rect&&!!scroll&&rect.width>=40&&rect.left>=scroll.left-1&&rect.right<=scroll.right+1;
			const arrowsReachable=arrows.length===2&&arrows.every(button=>{
				const arrow=button.getBoundingClientRect();
				return getComputedStyle(button).display!=='none'&&arrow.width>=30&&arrow.left>=0&&arrow.right<=innerWidth;
			});
			return !!dock&&!!rect&&rect.width>=30&&rect.left>=0&&rect.right<=innerWidth
				&&document.documentElement.scrollWidth<=innerWidth+1
				&&reachable&&(!dock.classList.contains('vd-dock-overflowing')||arrowsReachable)
				&&document.getElementById('vd-taskbar-more').hidden
				&&document.getElementById('vd-taskbar-window-overview').hidden;
		}`).Bool() {
			t.Fatalf("Fruity dock is clipped or exposes Standard controls at %d px", width)
		}
	}
}
