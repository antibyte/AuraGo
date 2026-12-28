package ui

import (
	"testing"

	"github.com/go-rod/rod/lib/input"
)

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
		if err := page.Keyboard.Press(input.Escape); err != nil {
			t.Fatal(err)
		}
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

	for _, width := range []int{320, 390, 430} {
		page.MustEval(`()=>{
			const a=auditTest;
			a.state.bootstrap.settings['appearance.theme']='fruity';
			a.applyDesktopSettings();
		}`)
		page.MustWait(`()=>document.body.dataset.theme==='fruity'`)
		page.MustSetViewport(width, 720, 1, false)
		page.MustWait(`()=>!!document.querySelector('.vd-dock-button[data-app-id="calculator"]')`)
		if !page.MustEval(`()=>{
			const dock=document.querySelector('.vd-dock');
			const launcher=dock?.querySelector('.vd-dock-button[data-app-id="calculator"]');
			const rect=launcher?.getBoundingClientRect();
			return !!dock&&!!rect&&rect.width>=30&&rect.left>=0&&rect.right<=innerWidth
				&&document.documentElement.scrollWidth<=innerWidth+1
				&&document.getElementById('vd-taskbar-more').hidden
				&&document.getElementById('vd-taskbar-window-overview').hidden;
		}`).Bool() {
			t.Fatalf("Fruity dock is clipped or exposes Standard controls at %d px", width)
		}
	}
}
