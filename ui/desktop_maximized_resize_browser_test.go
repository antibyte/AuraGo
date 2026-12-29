package ui

import (
	"fmt"
	"net/http"
	"testing"
	"time"
)

// A window maximized on a wide desktop must follow later workspace changes
// without overwriting the geometry used when the user restores it.
func TestDesktopMaximizedWindowFollowsViewportResizeBrowser(t *testing.T) {
	page := desktopAuditBrowserWithAPI(t, nil).CancelTimeout().Timeout(90 * time.Second)
	for _, theme := range []string{"standard", "fruity"} {
		t.Run(theme, func(t *testing.T) {
			setDesktopMobileViewport(t, page, 1440, 900, false)
			page.MustEval(`theme=>{auditTest.state.bootstrap.settings['appearance.theme']=theme;auditTest.applyDesktopSettings();}`, theme)
			openDesktopMobileApp(t, page, "settings")
			id := page.MustEval(`()=>auditTest.state.activeWindowId`).Str()
			defer page.MustEval(`async id=>{await auditTest.closeWindow(id)}`, id)
			page.MustEval(`id=>{
				const a=auditTest,w=a.state.windows.get(id),e=w.element;
				if(w.maximized)e.querySelector('[data-action="maximize"]').click();
				a.applyResize(e,'se',{left:70,top:60,width:800,height:600},0,0);
				a.applyWindowSnap(e,'maximize');
				window.expectedMaximizedRestore=JSON.stringify(w.restoreBounds);
				window.expectedMaximizedMin=JSON.stringify([e.style.minWidth,e.style.minHeight]);
			}`, id)
			for _, viewport := range []struct {
				width, height int
				mobile        bool
			}{{320, 844, false}, {320, 844, true}, {640, 180, false}, {1440, 900, false}} {
				setDesktopMobileViewport(t, page, viewport.width, viewport.height, viewport.mobile)
				page.Timeout(5*time.Second).MustWait(`(id,mobile)=>{
					const e=auditTest.state.windows.get(id).element,b=auditTest.workspaceBoundsForWindow();
					const r=e.getBoundingClientRect();
					return r.width<=b.width+1 && (mobile || r.height<=b.height+1) && parseFloat(e.style.width)<=b.width+1 && parseFloat(e.style.minWidth)<=b.width+1 &&
						parseFloat(e.style.minHeight)<=b.height+1 && (mobile || parseFloat(e.style.height)<=b.height+1);
				}`, id, viewport.mobile)
				result := page.MustEval(`id=>{
					const a=auditTest,w=a.state.windows.get(id),e=w.element,r=e.getBoundingClientRect(),b=a.workspaceBoundsForWindow();
					return {maximized:w.maximized,restore:JSON.stringify(w.restoreBounds),width:r.width,height:r.height,
						minWidth:parseFloat(e.style.minWidth),minHeight:parseFloat(e.style.minHeight),availableWidth:b.width,availableHeight:b.height};
				}`, id)
				label := fmt.Sprintf("%s %dx%d mobile=%t", theme, viewport.width, viewport.height, viewport.mobile)
				if !result.Get("maximized").Bool() || result.Get("restore").Str() != page.MustEval(`()=>window.expectedMaximizedRestore`).Str() {
					t.Fatalf("%s: lost maximized state or restore bounds: %s", label, result.JSON("", ""))
				}
				if result.Get("width").Num() > result.Get("availableWidth").Num()+1 || result.Get("minWidth").Num() > result.Get("availableWidth").Num()+1 || result.Get("minHeight").Num() > result.Get("availableHeight").Num()+1 {
					t.Fatalf("%s: maximized window exceeds workspace limits: %s", label, result.JSON("", ""))
				}
				if !viewport.mobile && result.Get("height").Num() > result.Get("availableHeight").Num()+1 {
					t.Fatalf("%s: maximized window exceeds workspace height: %s", label, result.JSON("", ""))
				}
			}
			if !page.MustEval(`id=>{
				const e=auditTest.state.windows.get(id).element;
				return JSON.stringify([e.style.minWidth,e.style.minHeight])===window.expectedMaximizedMin;
			}`, id).Bool() {
				t.Fatal("returning to the wide desktop must restore the application's logical minimum")
			}
			page.MustEval(`async id=>{
				const e=auditTest.state.windows.get(id).element;
				e.querySelector('[data-action="maximize"]').click();
				await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
			}`, id)
			if !page.MustEval(`id=>{
				const w=auditTest.state.windows.get(id),e=w.element,b=JSON.parse(window.expectedMaximizedRestore);
				return !w.maximized && parseInt(e.style.left,10)===b.left && parseInt(e.style.top,10)===b.top &&
					parseInt(e.style.width,10)===b.width && parseInt(e.style.height,10)===b.height;
			}`, id).Bool() {
				t.Fatal("restoring on the wide desktop must recover the original usable geometry")
			}
		})
	}
}

// Restoring a maximized window after the viewport shrinks must clamp the saved
// geometry to the current workspace so the app's own controls stay reachable.
func TestDesktopMaximizedWindowRestoreClampsToCurrentViewportBrowser(t *testing.T) {
	fixture := newHomeDashFixture(t)
	page := desktopAuditBrowserWithAPI(t, map[string]http.Handler{"/api/desktop/homedash/": fixture}).CancelTimeout().Timeout(90 * time.Second)
	t.Cleanup(fixture.shutdown)
	setDesktopMobileViewport(t, page, 1280, 720, false)
	page.MustEval(`words=>{Object.assign(window.fixtureWords,JSON.parse(words));document.documentElement.lang='de';}`, readDesktopAssetText(t, "lang/homedash/de.json"))
	openDesktopMobileApp(t, page, "homedash")
	page.MustWait(`()=>!!document.querySelector('.hdx-empty [data-action="create-starter"]')`)
	page.MustEval(`()=>document.querySelector('.hdx-empty [data-action="create-starter"]').click()`)
	page.Timeout(10 * time.Second).MustWait(`()=>document.querySelectorAll('.hdx-view .hd-root .hd-page > .hd-widget').length===6`)
	id := page.MustEval(`()=>auditTest.state.activeWindowId`).Str()
	defer page.MustEval(`async id=>{await auditTest.closeWindow(id)}`, id)
	geometry := func() string {
		return page.MustEval(`id=>{
			const a=auditTest,w=a.state.windows.get(id),e=w.element,r=e.getBoundingClientRect(),b=a.workspaceBoundsForWindow();
			const controls=[...e.querySelectorAll('.hdx-bar :is(.hdx-back,.hdx-switch,.hdx-look,.hdx-edit)')].filter(c=>!c.hidden).map(c=>{const x=c.getBoundingClientRect();return {left:x.left,right:x.right,top:x.top,bottom:x.bottom};});
			return JSON.stringify({viewport:[innerWidth,innerHeight],workspace:b,window:{left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height,maximized:w.maximized},controls});
		}`, id).Str()
	}

	page.MustEval(`id=>{
		const a=auditTest,e=a.state.windows.get(id).element;
		a.applyResize(e,'se',{left:40,top:24,width:1180,height:560},0,0);
		e.querySelector('[data-action="maximize"]').click();
	}`, id)
	page.Timeout(5*time.Second).MustWait(`id=>auditTest.state.windows.get(id)?.maximized===true`, id)
	setDesktopMobileViewport(t, page, 390, 844, false)
	page.MustWait(`id=>{
		const a=auditTest,w=a.state.windows.get(id),e=w?.element,b=a.workspaceBoundsForWindow();
		return !!w?.maximized&&parseFloat(e.style.width)<=b.width+1&&parseFloat(e.style.height)<=b.height+1;
	}`, id)
	page.MustEval(`id=>auditTest.state.windows.get(id).element.querySelector('[data-action="maximize"]').click()`, id)
	page.Timeout(5*time.Second).MustWait(`id=>!auditTest.state.windows.get(id)?.maximized`, id)
	if got := page.MustEval(`()=>JSON.stringify([...document.querySelectorAll('.hdx-bar :is(.hdx-back,.hdx-switch,.hdx-look,.hdx-edit)')].filter(e=>!e.hidden).map(e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom}}))`).Str(); !page.MustEval(`()=>{
		const controls=[...document.querySelectorAll('.hdx-bar :is(.hdx-back,.hdx-switch,.hdx-look,.hdx-edit)')].filter(e=>!e.hidden);
		return controls.length===4&&controls.every(e=>{const r=e.getBoundingClientRect();return r.left>=-1&&r.right<=innerWidth+1&&r.top>=-1&&r.bottom<=innerHeight+1;});
	}`).Bool() {
		t.Fatalf("restored HomeDash controls must remain reachable at 390x844: controls=%s layout=%s", got, geometry())
	}

	// Repeat in the reverse direction: maximize in the narrow viewport, widen,
	// then restore. The saved narrow geometry must be bounded by the wider workspace.
	page.MustEval(`id=>auditTest.state.windows.get(id).element.querySelector('[data-action="maximize"]').click()`, id)
	page.Timeout(5*time.Second).MustWait(`id=>auditTest.state.windows.get(id)?.maximized===true`, id)
	setDesktopMobileViewport(t, page, 1280, 720, false)
	page.MustWait(`id=>{
		const a=auditTest,w=a.state.windows.get(id),e=w?.element,b=a.workspaceBoundsForWindow();
		return !!w?.maximized&&parseFloat(e.style.width)<=b.width+1&&parseFloat(e.style.height)<=b.height+1;
	}`, id)
	page.MustEval(`id=>auditTest.state.windows.get(id).element.querySelector('[data-action="maximize"]').click()`, id)
	page.Timeout(5*time.Second).MustWait(`id=>!auditTest.state.windows.get(id)?.maximized`, id)
	if !page.MustEval(`()=>{
		const controls=[...document.querySelectorAll('.hdx-bar :is(.hdx-back,.hdx-switch,.hdx-look,.hdx-edit)')].filter(e=>!e.hidden);
		return controls.length===4&&controls.every(e=>{const r=e.getBoundingClientRect();return r.left>=-1&&r.right<=innerWidth+1&&r.top>=-1&&r.bottom<=innerHeight+1;});
	}`).Bool() {
		t.Fatalf("restored HomeDash controls must remain reachable after returning to 1280x720: %s", geometry())
	}

	// Touch/mobile mode uses the same restore bounds while preserving its own
	// workspace reserve and responsive HomeDash toolbar.
	setDesktopMobileViewport(t, page, 390, 844, true)
	page.MustEval(`id=>auditTest.state.windows.get(id).element.querySelector('[data-action="maximize"]').click()`, id)
	page.Timeout(5*time.Second).MustWait(`id=>auditTest.state.windows.get(id)?.maximized===true`, id)
	page.MustEval(`id=>auditTest.state.windows.get(id).element.querySelector('[data-action="maximize"]').click()`, id)
	page.Timeout(5*time.Second).MustWait(`id=>!auditTest.state.windows.get(id)?.maximized`, id)
	if !page.MustEval(`()=>{
		const controls=[...document.querySelectorAll('.hdx-bar :is(.hdx-back,.hdx-switch,.hdx-look,.hdx-edit)')].filter(e=>!e.hidden);
		return controls.length===4&&controls.every(e=>{const r=e.getBoundingClientRect();return r.left>=-1&&r.right<=innerWidth+1&&r.top>=-1&&r.bottom<=innerHeight+1;});
	}`).Bool() {
		t.Fatalf("restored HomeDash controls must remain reachable in touch mobile mode: %s", geometry())
	}
}
