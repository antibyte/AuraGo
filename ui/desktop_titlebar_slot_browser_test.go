package ui

import (
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

// titlebarSlotFixture opens a window whose app fills its title bar the way Code Studio does: a menu host, two buttons, a
// clickable field with an input, and free space around them.
const titlebarSlotFixture = `()=>{
	window.AuraDesktopModules.appAssetsReady=()=>true;
	window.slotLog=[];
	window.slotDeck=()=>{
		const deck=document.createElement('div');
		deck.style.cssText='display:flex;align-items:center;gap:12px;height:100%;padding:0 12px';
		deck.innerHTML='<div data-window-menu-host></div><button type="button" data-slot="run">Run</button><div role="button" tabindex="0" data-slot="field" style="flex:0 1 220px;padding:4px 8px;min-width:60px"><input data-slot="input" aria-label="Search" style="width:60px"></div><span data-slot="free" style="flex:1 1 auto;min-width:40px;height:100%"></span><button type="button" data-slot="dock">Dock</button>';
		deck.addEventListener('click',event=>{const hit=event.target.closest('[data-slot]');if(hit)slotLog.push(hit.dataset.slot);});
		return deck;
	};
	const items=[{id:'new',label:'New',action:()=>slotLog.push('menu-new')},{id:'save',label:'Save',action(){}}];
	window.WriterApp={render(host,id,ctx){
		window.slotContext=ctx;
		host.innerHTML='<p>Slot fixture</p>';
		ctx.setWindowMenus(id,[{id:'file',label:'File',items},{id:'edit',label:'Edit',items}]);
	}};
	window.slotWin=()=>[...auditTest.state.windows.values()].find(win=>win.appId==='writer');
	window.slotPoint=selector=>{const r=slotWin().element.querySelector(selector).getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];};
	window.slotBox=()=>{const e=slotWin().element;return [e.offsetLeft,e.offsetTop,e.offsetWidth,e.offsetHeight].join();};
	auditTest.openApp('writer');
	Object.assign(slotWin().element.style,{left:'140px',top:'120px',width:'900px',height:'500px'});
	// The frame as the skin builds it, for the check that null restores it exactly.
	window.slotFrame=()=>{const el=slotWin().element;return el.className+el.querySelector('.vd-window-titlebar').outerHTML.replace(/>\s+</g,'><');};
}`

// titlebarSlotReport checks what must hold in every skin: one row, the skin's own window buttons on their native side and
// not covered, the menus where the skin wants them, and a DOM order that follows the picture.
const titlebarSlotReport = `side=>{
	const el=slotWin().element, bar=el.querySelector('.vd-window-titlebar'), b=bar.getBoundingClientRect(), errors=[];
	const box=node=>node.getBoundingClientRect(), shown=node=>node.checkVisibility()&&box(node).width>0;
	const wrapper=bar.querySelector('.vd-window-titlebar-slot'), w=box(wrapper);
	const height=parseFloat(getComputedStyle(bar).getPropertyValue('--vd-titlebar-slot-height'));
	if(Math.abs(b.height-height)>1.5)errors.push('the bar is '+b.height+' px high instead of one row of '+height);
	if(box(el.querySelector('[data-window-content]')).top>b.bottom+2)errors.push('a gap under the bar');
	const buttons=[...bar.querySelectorAll('.vd-window-button')].filter(shown);
	if(!buttons.some(node=>node.dataset.action==='close'))errors.push('no close button');
	if(buttons.some(node=>node.dataset.action==='ai-context'))errors.push('the AI button must stay in the menu');
	for(const node of buttons){
		const r=box(node), left=side==='start'||(side==='split'&&node.dataset.action==='close');
		if(r.top<b.top-1||r.bottom>b.bottom+1||r.left<box(el).left-1||r.right>box(el).right+1)errors.push(node.dataset.action+' leaves the window');
		if(left?r.right>w.left+1:r.left<w.right-1)errors.push(node.dataset.action+' is on the wrong side');
		const hit=document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2);
		if(!node.contains(hit))errors.push(node.dataset.action+' is covered by '+(hit?hit.outerHTML.slice(0,90):'nothing')+' at '+[r.left,r.top,r.right,r.bottom].map(Math.round));
	}
	const menus=document.querySelector('.vd-window-menubar[data-owner-window="'+el.dataset.windowId+'"]'), global=document.body.dataset.globalMenus==='true';
	if(!menus)errors.push('the menus are gone');
	else if(global?bar.contains(menus):menus.parentElement!==wrapper.querySelector('[data-window-menu-host]'))errors.push('the menus are in the wrong place');
	const stops=[...bar.querySelectorAll('button,input,[tabindex="0"]')].filter(node=>shown(node)&&!node.closest('.vd-window-menu-popover'));
	stops.reduce((before,node)=>{if(box(node).left<box(before).left)errors.push('DOM order differs from the picture at '+node.outerHTML.slice(0,60));return node;});
	return errors.join('; ')||'ok';
}`

func TestDesktopTitlebarSlotBrowser(t *testing.T) {
	page := desktopAuditBrowserWithAPI(t, nil)
	page = page.CancelTimeout().Timeout(3 * time.Minute)
	page.MustEval(titlebarSlotFixture)
	mount := func(options string) {
		t.Helper()
		if !page.MustEval(`options=>slotContext.setWindowTitlebarSlot(slotWin().id,slotDeck(),JSON.parse(options))`, options).Bool() {
			t.Fatal("a window with a title bar must accept a slot")
		}
	}
	point := func(selector string) (float64, float64) {
		t.Helper()
		p := page.MustEval(`selector=>slotPoint(selector)`, selector).Arr()
		return p[0].Num(), p[1].Num()
	}
	click := func(selector string, count int) {
		t.Helper()
		x, y := point(selector)
		page.Mouse.MustMoveTo(x, y)
		if err := page.Mouse.Click(proto.InputMouseButtonLeft, count); err != nil {
			t.Fatal(err)
		}
	}
	drag := func(selector string) bool {
		t.Helper()
		before := page.MustEval(`()=>slotBox()`).Str()
		x, y := point(selector)
		page.Mouse.MustMoveTo(x, y).MustDown(proto.InputMouseButtonLeft).MustMoveTo(x+20, y+15).MustMoveTo(x+40, y+30)
		// Window moves are drawn once per frame.
		page.MustEval(`()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))`)
		page.Mouse.MustUp(proto.InputMouseButtonLeft)
		return page.MustEval(`()=>slotBox()`).Str() != before
	}
	maximized := func() bool { return page.MustEval(`()=>!!slotWin().maximized`).Bool() }

	t.Run("one row in every kind of skin", func(t *testing.T) {
		mount(`{}`)
		for _, skin := range []struct{ theme, side string }{{"standard", "end"}, {"fruity", "start"}, {"amiga", "split"}, {"lollipop", "end"}, {"windows_xp", "end"}, {"standard", "end"}} {
			page.MustEval(`theme=>{auditTest.state.bootstrap.settings['appearance.theme']=theme;auditTest.applyDesktopSettings();}`, skin.theme)
			if result := page.MustEval(titlebarSlotReport, skin.side).Str(); result != "ok" {
				t.Errorf("%s: %s", skin.theme, result)
			}
			// Real Tab presses, from the first control to the last one in the bar.
			page.MustEval(`()=>{const bar=slotWin().element.querySelector('.vd-window-titlebar');[...bar.querySelectorAll('button')].find(node=>node.checkVisibility()).focus();}`)
			last, stops := -1.0, 0
			for range 12 {
				x := page.MustEval(`()=>{const bar=slotWin().element.querySelector('.vd-window-titlebar'),node=document.activeElement;return bar.contains(node)?node.getBoundingClientRect().left:-1;}`).Num()
				if x < 0 {
					break
				}
				if x < last {
					t.Errorf("%s: Tab jumps back from %.0f to %.0f", skin.theme, last, x)
				}
				last = x
				stops++
				page.Keyboard.MustType(input.Tab)
			}
			if stops < 6 {
				t.Errorf("%s: Tab reached only %d controls of the bar", skin.theme, stops)
			}
		}
	})

	t.Run("only free space moves and maximizes the window", func(t *testing.T) {
		for _, control := range []string{`[data-slot="run"]`, `[data-slot="field"]`, `[data-slot="input"]`, `.vd-window-menu-button`} {
			if drag(control) {
				t.Errorf("dragging %s must not move the window", control)
			}
			page.Keyboard.MustType(input.Escape)
		}
		page.MustEval(`()=>{slotLog.length=0;}`)
		click(`[data-slot="run"]`, 2)
		click(`[data-slot="input"]`, 2)
		click(`[data-slot="field"]`, 2)
		if maximized() {
			t.Error("a double click on a control must not maximize the window")
		}
		if log := page.MustEval(`()=>[...new Set(slotLog)].join()`).Str(); log != "run,input,field" && log != "run,input" {
			t.Errorf("the controls must get their clicks, got %q", log)
		}
		if !drag(`[data-slot="free"]`) {
			t.Error("dragging the free space must move the window")
		}
		click(`[data-slot="free"]`, 2)
		if !maximized() {
			t.Error("a double click on the free space must maximize the window")
		}
		click(`[data-action="maximize"]`, 1)
		if maximized() {
			t.Error("the window button must restore the window")
		}
	})

	t.Run("menus open below the bar", func(t *testing.T) {
		click(`.vd-window-menu-button`, 1)
		if gap := page.MustEval(`()=>{const el=slotWin().element,pop=el.querySelector('.vd-window-menu.open > .vd-window-menu-popover');return pop?pop.getBoundingClientRect().top-el.querySelector('.vd-window-titlebar').getBoundingClientRect().bottom:-999;}`).Num(); gap < 0 || gap > 12 {
			t.Errorf("the menu opens %.1f px below the bar", gap)
		}
		page.MustEval(`()=>{slotLog.length=0;}`)
		click(`.vd-window-menu.open .vd-window-menu-item`, 1)
		if log := page.MustEval(`()=>slotLog.join()`).Str(); log != "menu-new" {
			t.Errorf("the menu command did not run: %q", log)
		}
	})

	t.Run("null restores the bar of the skin", func(t *testing.T) {
		for _, theme := range []string{"fruity", "amiga", "standard"} {
			result := page.MustEval(`theme=>{
				const id=slotWin().id, ctx=slotContext;
				auditTest.state.bootstrap.settings['appearance.theme']=theme;auditTest.applyDesktopSettings();
				ctx.setWindowTitlebarSlot(id,null);
				const plain=slotFrame();
				if(plain.includes('titlebar-slot'))return 'the slot is still there';
				ctx.setWindowTitlebarSlot(id,slotDeck());
				ctx.setWindowTitlebarSlot(id,slotDeck(),{inlineMenus:false,aiButton:true});
				if(slotFrame()===plain)return 'the second slot did not mount';
				ctx.setWindowTitlebarSlot(id,null);
				return slotFrame()===plain?'ok':slotFrame();
			}`, theme).Str()
			if result != "ok" {
				t.Errorf("%s: %s", theme, result)
			}
		}
	})

	t.Run("touch", func(t *testing.T) {
		mount(`{}`)
		setDesktopMobileViewport(t, page, 390, 844, true)
		// The fixture is too wide for the phone here. The window buttons must stay in the window and win the click.
		if result := page.MustEval(titlebarSlotReport, "end").Str(); strings.Contains(result, "leaves the window") || strings.Contains(result, "is covered") {
			t.Errorf("phone, app part too wide: %s", result)
		}
		page.MustEval(`()=>{slotWin().element.querySelector('[data-window-menu-host]').style.display='none';}`)
		if result := page.MustEval(titlebarSlotReport, "end").Str(); result != "ok" {
			t.Errorf("phone: %s", result)
		}
		hold := func(selector string) bool {
			x, y := point(selector)
			page.Touch.MustStart(&proto.InputTouchPoint{X: x, Y: y})
			time.Sleep(900 * time.Millisecond)
			open := page.MustEval(`()=>!!document.querySelector('.vd-context-menu')`).Bool()
			page.Touch.MustEnd()
			return open
		}
		if hold(`[data-slot="run"]`) {
			t.Error("a long press on a control must not open the window menu")
		}
		if !hold(`[data-slot="free"]`) {
			t.Error("a long press on the free space must open the window menu")
		}
		page.Keyboard.MustType(input.Escape)
	})

	t.Run("closing the window releases the slot", func(t *testing.T) {
		assertTitlebarSlotReleased(t, page)
	})
	if errs := page.MustEval(`()=>fixtureErrors.join('; ')`).Str(); errs != "" {
		t.Errorf("page errors: %s", errs)
	}
}

func assertTitlebarSlotReleased(t *testing.T, page *rod.Page) {
	t.Helper()
	page.MustEval(`async()=>{
		const win=slotWin();
		window.slotRefs=[new WeakRef(win.titlebarSlot.wrapper),new WeakRef(win.titlebarSlot.wrapper.firstElementChild)];
		window.slotRecord=win;
		document.activeElement?.blur();
		await auditTest.closeWindow(win.id);
	}`)
	page.Timeout(10 * time.Second).MustWait(`()=>!slotWin()`)
	if page.MustEval(`()=>{const kept=!!slotRecord.titlebarSlot;window.slotRecord=null;return kept;}`).Bool() {
		t.Error("the window record still holds its slot")
	}
	if page.MustEval(`()=>!!document.querySelector('.vd-window-titlebar-slot,.vd-window-menubar')`).Bool() {
		t.Error("parts of the slot are still in the document")
	}
	alive := -1
	for range 20 {
		if err := (proto.HeapProfilerCollectGarbage{}).Call(page); err != nil {
			t.Fatal(err)
		}
		if alive = page.MustEval(`()=>slotRefs.filter(ref=>ref.deref()).length`).Int(); alive == 0 {
			return
		}
		time.Sleep(200 * time.Millisecond)
	}
	t.Errorf("%d slot elements are still in memory after the window closed", alive)
}
