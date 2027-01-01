package ui

import (
	"net/http"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
)

func TestDesktopPetAndLeafyOcclusionTabOrderBrowser(t *testing.T) {
	pet := `{"id":"openpets-default-3d","display_name":"Testpet","subcategory":"3d","spritesheet":"spritesheet.webp"}`
	page := desktopAuditBrowserWithAPI(t, map[string]http.Handler{
		"/api/docker-manager/": newDockerManagerFixture(),
		"/api/desktop/pets": http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"pets":[` + pet + `],"active_pet_id":"openpets-default-3d"}`))
		}),
		"/api/desktop/settings": http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"settings":{"pet.enabled":"true","pet.scale":"0.8","pet.position_x":"342","pet.position_y":"626","pet.always_on_top":"false","pet.gravity":"false"}}`))
		}),
	}).CancelTimeout().Timeout(2 * time.Minute)
	page.MustSetViewport(390, 844, 1, false)
	page.MustWait(`()=>!!document.querySelector('.vd-pet-sprite[role="button"]')`)
	page.MustEval(`async()=>{
		const sprite=document.querySelector('.vd-pet-sprite');
		// The browser case concerns the real keyboard-operable model-pet shell, not its WebGL draw.
		sprite.classList.remove('is-3d-loading');
		document.body.dataset.widgets='true';
		localStorage.removeItem('aurago.leafy.anchor.v1');
		await AuraLazyAssets.loadAll({
			styles:['/css/desktop-leafy.css'],
			scripts:['/js/desktop/leafy/geometry.js','/js/desktop/leafy/fallback.js','/js/desktop/leafy/mites.js','/js/desktop/leafy/pests.js','/js/desktop/leafy/runtime.js']
		});
		window.AuraLeafy.mount({
			api:async()=>({plant:{seed:731,age_hours:8,moisture:80,nutrients:80,vitality:100,branches:[],revision:1},pests:[]}),
			t:window.t,
			esc:value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char])),
			confirm:async()=>true,
			readonly:()=>false
		});
	}`)
	page.MustWait(`()=>document.querySelectorAll('.vd-pet-sprite,.vd-leafy-pot,.vd-leafy-move').length===3 &&
		!!window.AuraLeafy?.active?.layout && document.querySelector('.vd-leafy-pot')?.tabIndex===0`)
	if !page.MustEval(`()=>{
		const sprite=document.querySelector('.vd-pet-sprite'),rect=sprite.getBoundingClientRect();
		return sprite.tabIndex===0 && rect.left>=0 && rect.right<=innerWidth+0.5 &&
			window.auditTest.state.bootstrap.settings['pet.position_x']==='342';
	}`).Bool() {
		t.Fatal("the model pet must stay visible at narrow width without rewriting its saved position")
	}

	page.MustEval(`()=>{localStorage.setItem('docker-manager.ui.v1',JSON.stringify({scope:'local',section:'containers',extra:{'containers.group':'0'}}));return auditTest.openApp('docker-manager')}`)
	page.MustWait(`()=>!!document.querySelector('[data-dm-app] [data-refresh]') && document.querySelectorAll('.dm-row').length>0`)
	page.MustElement(`.vd-window[data-app-id="docker-manager"] [data-action="maximize"]`).MustClick()
	page.MustWait(`()=>document.querySelector('.vd-window[data-app-id="docker-manager"]')?.classList.contains('maximized') &&
		[...document.querySelectorAll('.vd-pet-sprite,.vd-leafy-pot,.vd-leafy-move')].every(element=>element.tabIndex===-1 && element.getAttribute('aria-hidden')==='true')`)
	if !page.MustEval(`()=>{
		const workspace=document.querySelector('.vd-workspace');
		const win=document.querySelector('.vd-window[data-app-id="docker-manager"]').getBoundingClientRect();
		const taskbar=document.querySelector('.vd-taskbar').getBoundingClientRect();
		return workspace.scrollWidth<=workspace.clientWidth && Math.abs(win.bottom-taskbar.top)<=1;
	}`).Bool() {
		t.Fatal("a maximized window must reach the taskbar without the workspace scrolling sideways")
	}
	page.MustElement(`[data-dm-app] [data-refresh]`).MustFocus()
	for index := 0; index < 12; index++ {
		page.Keyboard.MustType(input.Tab)
		if !page.MustEval(`()=>!document.activeElement.matches('.vd-pet-sprite,.vd-leafy-pot,.vd-leafy-move')`).Bool() {
			t.Fatalf("Tab %d reached a fully covered desktop overlay control", index+1)
		}
		if index < 6 && !page.MustEval(`()=>!!document.activeElement.closest('.dm-table')`).Bool() {
			t.Fatalf("Tab %d from Refresh left the Docker Manager table before its first six controls", index+1)
		}
	}
	if !page.MustEval(`()=>document.querySelector('.vd-leafy-shell')?.tabIndex===0`).Bool() {
		t.Fatal("the taskbar Leafy care launcher must stay keyboard reachable above the maximized window")
	}
	page.MustElement(".vd-leafy-shell").MustFocus()
	page.Keyboard.MustType(input.Enter)
	page.MustWait(`()=>!document.querySelector('.vd-leafy-panel').hidden && !!document.activeElement.closest('.vd-leafy-panel')`)
	page.MustElement(`.vd-leafy-panel [data-action="close"]`).MustClick()

	page.MustElement(`.vd-window[data-app-id="docker-manager"] [data-action="minimize"]`).MustClick()
	page.MustWait(`()=>document.querySelector('.vd-window[data-app-id="docker-manager"]')?.style.display==='none' &&
		[...document.querySelectorAll('.vd-pet-sprite,.vd-leafy-pot,.vd-leafy-move')].every(element=>element.tabIndex===0 && !element.hasAttribute('aria-hidden'))`)
	page.MustSetViewport(1280, 844, 1, false)
	windowID := page.MustEval(`()=>{
		const item=[...auditTest.state.windows.values()].find(entry=>entry.appId==='docker-manager');
		if(!item)throw Error('Docker Manager window missing after minimize');
		auditTest.focusWindow(item.id);
		return item.id;
	}`).String()
	page.MustWait(`()=>document.querySelector('.vd-window[data-app-id="docker-manager"]')?.style.display!=='none' &&
		document.querySelector('.vd-pet-sprite')?.tabIndex===-1`)
	page.MustEval(`id=>auditTest.moveWindowToSpace(id,'2')`, windowID)
	page.MustWait(`()=>document.querySelector('.vd-window[data-app-id="docker-manager"]')?.classList.contains('vd-space-hidden') &&
		document.querySelector('.vd-leafy-pot')?.tabIndex===0`)
	page.MustEval(`()=>auditTest.switchSpace('2')`)
	page.MustWait(`()=>!document.querySelector('.vd-window[data-app-id="docker-manager"]')?.classList.contains('vd-space-hidden') &&
		document.querySelector('.vd-leafy-pot')?.tabIndex===-1`)
	page.MustEval(`()=>auditTest.switchSpace('1')`)
	page.MustWait(`()=>document.querySelector('.vd-window[data-app-id="docker-manager"]')?.classList.contains('vd-space-hidden') &&
		document.querySelector('.vd-leafy-pot')?.tabIndex===0`)

	page.MustEval(`id=>auditTest.moveWindowToSpace(id,'1')`, windowID)
	page.MustEval(`id=>{
		const item=auditTest.state.windows.get(id),win=item.element,pot=document.querySelector('.vd-leafy-pot');
		const rect=pot.getBoundingClientRect();
		item.maximized=false;
		win.classList.remove('maximized');
		win.style.left=Math.round(rect.left+rect.width*.35)+'px';
		win.style.top=Math.round(rect.top-8)+'px';
		win.style.width='360px';
		win.style.height='280px';
		auditTest.focusWindow(id);
	}`, windowID)
	page.MustWait(`()=>{
		const pot=document.querySelector('.vd-leafy-pot'),rect=pot.getBoundingClientRect();
		const middle=document.elementFromPoint(rect.left+rect.width*.5,rect.top+rect.height*.5);
		const edge=document.elementFromPoint(rect.left+rect.width*.15,rect.top+rect.height*.5);
		const window=document.querySelector('.vd-window[data-app-id="docker-manager"]');
		return pot.tabIndex===0 && !pot.hasAttribute('aria-hidden') && window.contains(middle) && edge===pot;
	}`)
	if !page.MustEval(`()=>{
		const pot=document.querySelector('.vd-leafy-pot'),rect=pot.getBoundingClientRect();
		return pot.tabIndex===0 && !!document.elementFromPoint(rect.left+rect.width*.15,rect.top+rect.height*.5);
	}`).Bool() {
		t.Fatal("visible Leafy edges should keep the pot meaningfully keyboard reachable when its center is covered")
	}
	page.MustElement(`.vd-window[data-app-id="docker-manager"] [data-action="close"]`).MustClick()
	page.MustWait(`()=>!document.querySelector('.vd-window[data-app-id="docker-manager"]') &&
		[...document.querySelectorAll('.vd-pet-sprite,.vd-leafy-pot,.vd-leafy-move')].every(element=>element.tabIndex===0 && !element.hasAttribute('aria-hidden'))`)
	page.MustElement(".vd-leafy-pot").MustClick()
	page.MustWait(`()=>!document.querySelector('.vd-leafy-panel').hidden`)
}
