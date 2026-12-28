package ui

import (
	"fmt"
	"net/http"
	"testing"

	"aurago/internal/desktop"
)

func TestDesktopToastAvoidsMaximizedWindowTitlebarBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	channel := serverScript(t, "desktop_sdk_channel.go", "desktopSDKChannelBootstrapScript")
	html := fmt.Sprintf(`<!doctype html><html><head><meta charset="utf-8">%s
<script src="/js/desktop/aura-desktop-sdk.js"></script>
<style>html,body{margin:0;width:100%%;height:100%%;overflow:hidden}</style></head><body></body></html>`, channel)
	page := openFrameProbeDesktop(t,
		[]desktop.AppManifest{{ID: "toastprobe", Name: "Toast probe", Entry: "toast.html", Permissions: []string{"notifications"}}},
		nil,
		func(*http.Request) string { return html })
	page.MustEval(`()=>auditTest.openApp('toastprobe')`)
	page.MustWait(`()=>!!document.querySelector('.vd-generated-frame[data-app-id="toastprobe"]')?.contentWindow.AuraDesktop?.notifications`)
	frame := `.vd-generated-frame[data-app-id="toastprobe"]`

	for _, configuration := range []struct {
		theme       string
		globalMenus bool
	}{
		{theme: "standard"},
		{theme: "fruity", globalMenus: true},
		{theme: "fruity"},
	} {
		page.MustEval(`theme=>{
			const a=auditTest;
			a.state.bootstrap.settings['appearance.theme']=theme;
			a.applyDesktopSettings();
			const win=a.state.windows.get(a.state.activeWindowId).element;
			win.classList.add('maximized');
		}`, configuration.theme)
		page.MustEval(`globalMenus=>{
			const win=auditTest.state.windows.get(auditTest.state.activeWindowId).element;
			document.body.dataset.globalMenus=globalMenus?'true':'false';
			win.classList.toggle('has-global-menu',globalMenus);
			win.classList.toggle('has-window-menu',!globalMenus&&document.body.dataset.theme==='fruity');
		}`, configuration.globalMenus)
		page.MustEval(`async selector=>{
			const frame=document.querySelector(selector);
			await frame.contentWindow.AuraDesktop.notifications.show({title:'Hinweis',message:'Der pausierte Hinweis bleibt schließbar.',duration:20000});
		}`, frame)
		page.MustWait(`()=>!!document.querySelector('.vd-toast')`)
		if !page.MustEval(`()=>{
			const win=auditTest.state.windows.get(auditTest.state.activeWindowId).element;
			const toast=document.querySelector('.vd-toast').getBoundingClientRect();
			const buttons=[...win.querySelectorAll('.vd-window-titlebar button')];
			return buttons.length>=3&&buttons.every(button=>{
				const r=button.getBoundingClientRect();
				return toast.right<=r.left||toast.left>=r.right||toast.bottom<=r.top||toast.top>=r.bottom;
			});
		}`).Bool() {
			t.Fatalf("%s/global menus %t: paused toast covers a maximized window titlebar action", configuration.theme, configuration.globalMenus)
		}
		page.MustEval(`()=>{
			const toast=document.querySelector('.vd-toast'),r=toast.getBoundingClientRect();
			window.__toastPoint={x:r.left+r.width/2,y:r.top+r.height/2};
		}`)
		point := page.MustEval(`()=>window.__toastPoint`)
		page.Mouse.MustMoveTo(point.Get("x").Num(), point.Get("y").Num())
		page.MustWait(`()=>document.querySelector('.vd-toast')?.classList.contains('vd-toast-paused')`)
		page.MustEval(`()=>document.querySelector('.vd-toast-close').focus()`)
		if !page.MustEval(`()=>document.querySelector('.vd-toast')?.classList.contains('vd-toast-paused')`).Bool() {
			t.Fatalf("%s: focusing the close control must keep the toast paused", configuration.theme)
		}
		page.MustElement(".vd-toast-close").MustClick()
		page.MustWait(`()=>!document.querySelector('.vd-toast')`)
	}
}
