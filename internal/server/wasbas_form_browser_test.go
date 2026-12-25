package server

import (
	"log/slog"
	"os"
	"strings"
	"testing"

	"github.com/go-rod/rod/lib/proto"
)

// Exercise icon selection, source regeneration and the same catalog in the sandbox player.
func TestWasBasFormIconsBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the WasBas browser smoke test")
	}
	s, _, _ := testDesktopPermissionServer(t)
	configureDesktopAppsHandlerTest(t, s)
	s.Logger = slog.Default()
	s.Cfg.Auth.Enabled = false
	page := wbnbPage(t, s)
	page.MustEval(`()=>auditTest.openApp("wasbas")`)
	click := func(selector string) {
		t.Helper()
		wbnbClick(t, page, "click "+selector, wbnbRoot+" "+selector)
	}
	click("[data-wb=new-form]")
	wbnbWait(t, page, "form dialog", `()=>!!document.querySelector('.vd-modal .vd-modal-input')`)
	page.MustEval(`() => {
		document.querySelector('.vd-modal-input').value='IconTest';
		document.querySelector('.vd-modal [type=submit]').click();
	}`)
	click("[data-theme-choice=Ubuntu]")
	click("[data-prop=Icon]")
	click("[data-icon-choice=home]")
	click("[data-prop=IconColor] [data-value=White]")
	click("[data-tool=Icon]")
	wbnbWait(t, page, "new icon is display only", `()=>!!document.querySelector('[data-prop=Clickable][aria-checked=false]')`)
	click("[data-prop=Icon]")
	wbnbWait(t, page, "searchable icon gallery", `() => {
		const gallery = document.querySelector('.wb-fd-symbols[open]');
		if (gallery?.querySelectorAll('.wb-fd-iconchoice').length !== 100) return false;
		const search = gallery.querySelector('input');
		search.value = 'zoomin';
		search.dispatchEvent(new Event('input'));
		return gallery.querySelectorAll('.wb-fd-iconchoice:not([hidden])').length === 1;
	}`)
	click("[data-icon-choice=zoomin]")
	click("[data-fd=undo]")
	wbnbWait(t, page, "undo icon", `()=>!!document.querySelector('.wb-fd-work .wbf-Icon [data-wbf-icon=star]')`)
	click("[data-fd=redo]")
	click("[data-prop=IconColor] [data-value=Black]")
	click("[data-tool=Icon]")
	click("[data-prop=Clickable]")
	wbnbWait(t, page, "second icon is clickable", `()=>!!document.querySelector('[data-prop=Clickable][aria-checked=true]')`)
	click("[data-tool=CommandButton]")
	click("[data-prop=Icon]")
	click("[data-icon-choice=save]")
	click("[data-tool=ToolBar]")
	page.MustEval(`() => {
		const index = document.querySelector('.wb-fd-iconfield select');
		index.selectedIndex = 2;
		index.dispatchEvent(new Event('change'));
	}`)
	click("[data-prop=Icons]")
	click("[data-icon-choice=print]")
	const icons = `() => {
		const root = document.querySelector('.wbf-window[data-skin=Ubuntu]');
		return !!root?.querySelector('.wbf-title [data-wbf-icon=home][data-wbf-color=White]') &&
			!!root.querySelector('.wbf-Icon[role=img] [data-wbf-icon=zoomin][data-wbf-color=Black]') &&
			!!root.querySelector('button.wbf-Icon [data-wbf-icon=star]') &&
			!!root.querySelector('.wbf-CommandButton [data-wbf-icon=save]') &&
			!!root.querySelector('.wbf-ToolBar [data-index="2"] [data-wbf-icon=print]') &&
			root.querySelectorAll('.wbf-icon').length === 5 &&
			[...root.querySelectorAll('.wbf-icon')].every(img=>img.naturalWidth && img.clientWidth);
	}`
	wbnbWait(t, page, "designer icons", icons)
	click("[data-wb=run]")
	click("[data-wb=view-preview]")
	frame := page.MustElement(wbnbWin + ` .wb-runner-frame`).MustFrame()
	wbnbWait(t, frame, "compiled icons", icons)
	if !frame.MustEval(`() => {
		const image = document.querySelector('.wbf-Icon[role=img]');
		const button = document.querySelector('button.wbf-Icon');
		button.focus();
		image.focus();
		return document.activeElement === button && image.tabIndex === -1 &&
			getComputedStyle(image).opacity === '1' && getComputedStyle(image).cursor !== 'pointer' &&
			!image.onclick && !image.ondblclick && !image.onkeydown && !image.onpointerdown && !image.onpointerup &&
			typeof button.onclick === 'function' && button.tabIndex === 0;
	}`).Bool() {
		t.Fatal("only the clickable icon should receive input or take focus")
	}
	if !frame.MustEval(`() => {
		const root = document.querySelector('.wbf-window');
		const old = [...root.querySelectorAll('.wbf-icon')].map(img=>img.src);
		WasBasForms.applyTheme(null, 'Amiga', root);
		return [...root.querySelectorAll('.wbf-icon')].every((img,i)=>img.src !== old[i] &&
			img.src === WasBasForms.iconURL(img.dataset.wbfIcon, 'Amiga', img.dataset.wbfColor));
	}`).Bool() {
		t.Fatal("changing the form skin did not restyle all icons")
	}
}

// Exercise real mouse drags from the element list, designer history, editor, compiled timer and opaque runner.
func TestWasBasFormBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the WasBas browser smoke test")
	}
	s, _, _ := testDesktopPermissionServer(t)
	configureDesktopAppsHandlerTest(t, s)
	s.Logger = slog.Default()
	s.Cfg.Auth.Enabled = false
	page := wbnbPage(t, s)
	page.MustEval(`()=>{
		window.addEventListener("message",e=>{
			if(e.data?.type==="wb:store")window.formProof=e.data.store.data.proof;
		});
		auditTest.openApp("wasbas");
	}`)
	click := func(selector string) {
		t.Helper()
		wbnbClick(t, page, "click "+selector, wbnbRoot+" "+selector)
	}
	click("[data-wb=new-form]")
	wbnbWait(t, page, "form dialog", `()=>!!document.querySelector('.vd-modal .vd-modal-input')`)
	page.MustEval(`()=>{
		document.querySelector('.vd-modal-input').value='TimerTest';
		document.querySelector('.vd-modal [type=submit]').click();
	}`)
	wbnbWait(t, page, "blank form", `()=>!!document.querySelector('.wb-app[data-view=design] [data-fd=sheet]')`)
	// Switching palettes must use the same undo stack and survive regenerating the event loop.
	for _, theme := range []string{"VB6", "AuraGoDark", "AuraGoLight", "iOS", "Futuristic", "GlossyBlack", "Glass", "Ubuntu", "Amiga"} {
		click("[data-theme-choice=" + theme + "]")
		wbnbWait(t, page, "apply "+theme, `() => {
			const work=document.querySelector('.wb-fd-work');
			const tile=document.querySelector('[data-theme-choice=`+theme+`]');
			return work.dataset.wbfTheme===`+wbnbJS(theme)+` && work.querySelector('.wbf-window').dataset.skin===work.dataset.wbfTheme &&
				tile.getAttribute('aria-pressed')==='true' && getComputedStyle(tile.querySelector('i')).backgroundImage!=='none' &&
				(work.dataset.wbfTheme==='VB6' || getComputedStyle(work).backgroundImage!=='none');
		}`)
	}
	click("[data-fd=undo]")
	wbnbWait(t, page, "undo theme", `()=>document.querySelector('[data-theme-choice=Ubuntu]').getAttribute('aria-pressed')==='true' &&
		document.querySelector('.wb-fd-work .wbf-window').dataset.skin==='Ubuntu'`)
	click("[data-fd=redo]")
	// drag places a tool with real mouse input so that its center is released at (x, y) of the window's client area.
	drag := func(kind, name string, x, y float64) {
		t.Helper()
		tool := wbnbRoot + " [data-tool=" + kind + "]"
		wbnbWait(t, page, kind+" tool is reachable", `()=>{
			const tool=document.querySelector(`+wbnbJS(tool)+`);
			if(!tool)return false;
			tool.scrollIntoView({block:'nearest'});
			const r=tool.getBoundingClientRect();
			return tool.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
		}`)
		at := page.MustEval(`(tool,x,y)=>{
			const r=document.querySelector(tool).getBoundingClientRect();
			const sheet=document.querySelector('[data-fd=sheet]'), s=sheet.getBoundingClientRect();
			const z=s.width/sheet.offsetWidth;
			return {fromX:r.left+r.width/2, fromY:r.top+r.height/2, toX:s.left+x*z, toY:s.top+y*z};
		}`, tool, x, y)
		to := proto.NewPoint(at.Get("toX").Num(), at.Get("toY").Num())
		page.Mouse.MustMoveTo(at.Get("fromX").Num(), at.Get("fromY").Num()).MustDown(proto.InputMouseButtonLeft)
		if err := page.Mouse.MoveLinear(to, 8); err != nil {
			t.Fatal(err)
		}
		page.Mouse.MustUp(proto.InputMouseButtonLeft)
		item := `.wb-fd-item[data-name=` + name + `]`
		wbnbWait(t, page, name+" is placed", `()=>!!document.querySelector('`+item+`')`)
		if off := page.MustEval(`(item,x,y)=>{
			const e=document.querySelector(item);
			return Math.max(Math.abs(e.offsetLeft+e.offsetWidth/2-x), Math.abs(e.offsetTop+e.offsetHeight/2-y));
		}`, item, x, y).Num(); off > 8 {
			t.Fatalf("%s lies %.1f px away from the drop point", name, off)
		}
	}
	drag("CommandButton", "Command1", 85, 37)
	drag("Timer", "Timer1", 61, 123)
	wbnbWait(t, page, "two controls", `()=>document.querySelectorAll('.wb-fd-item').length===2`)
	click("[data-fd=undo]")
	wbnbWait(t, page, "timer removed", `()=>document.querySelectorAll('.wb-fd-item').length===1`)
	click("[data-fd=redo]")
	click("[data-fd=edit]")
	wbnbWait(t, page, "timer handler", `()=>document.querySelector('.wb-app').dataset.view==='code'`)
	code := page.MustEval(`async()=>{
		const {EditorView}=await import('/js/vendor/codemirror-bundle.esm.js');
		return EditorView.findFromDOM(document.querySelector('.wb-app .cm-editor')).state.doc.toString();
	}`).String()
	const handler = "Sub Timer1_Timer()"
	if !strings.Contains(code, handler) || !strings.Contains(code, `Case "Timer1_Timer"`) || !strings.Contains(code, `GuiAdd "CommandButton", "Command1"`) {
		t.Fatalf("unexpected generated program:\n%s", code)
	}
	code = strings.Replace(code, handler, handler+`
    SaveData "proof", GuiGet("Command1", "Caption") & GuiGet("Form1", "Theme")
    GuiSet "Timer1", "Enabled", "0"`, 1)
	wbnbSetText(t, page, "edit the event body", code)
	click("[data-wb=view-design]")
	click("[data-tool=Label]")
	// Keep the generated timer in the main window when adding a second form.
	click("[data-fd=addWindow]")
	click("[data-theme-choice=Ubuntu]")
	click("[data-tool=TextBox]")
	wbnbWait(t, page, "two forms with separate controls", `()=>document.querySelectorAll('.wb-fd-work .wbf-window').length===2 &&
		!!document.querySelector('.wb-fd-work [data-form=Form2] [data-control=Text1]') &&
		!!document.querySelector('.wb-fd-work [data-form=Form1] [data-control=Timer1]')`)
	click(".wb-fd-wins [role=tab]:nth-of-type(2)")
	wbnbWait(t, page, "second window is selected", `()=>{
		const tab=document.querySelector('.wb-fd-wins [role=tab]:nth-of-type(2)');
		return tab.getAttribute('aria-selected')==='true' && !!document.querySelector('[data-theme-choice=Ubuntu][aria-pressed=true]');
	}`)
	click("[data-fd=removeWindow]")
	wbnbWait(t, page, "removing a window removes its widgets", `()=>!document.querySelector('.wb-fd-work [data-control=Text1]')`)
	click("[data-fd=undo]")
	click("[data-wb=run]")
	click("[data-wb=view-preview]")
	wbnbWait(t, page, "the handler survives regeneration and receives the timer", `()=>window.formProof==='Command1Amiga'`)
	frame := page.MustElement(wbnbWin + ` .wb-runner-frame`).MustFrame()
	wbnbWait(t, frame, "designer windows retain their own skins", `() => {
		const main=document.querySelector('.wbf-window[data-form=Form1][data-skin=Amiga]');
		const second=document.querySelector('.wbf-window[data-form=Form2][data-skin=Ubuntu]');
		return main && !!second?.querySelector('[data-control=Text1]') &&
			getComputedStyle(main).borderRadius==='0px' && getComputedStyle(second).borderRadius!=='0px';
	}`)
	if !frame.MustEval(`() => {
		const win=document.querySelector('.wbf-window[data-form=Form2]');
		const title=win.querySelector('.wbf-title');
		const field=win.querySelector('[data-control=Text1]');
		field.value='Draft';
		field.dispatchEvent(new Event('input'));
		const left=win.offsetLeft;
		title.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
		if (win.offsetLeft!==left+8) return false;
		title.querySelector('button').click();
		const main=document.querySelector('.wbf-window[data-form=Form1]');
		if (!win.hidden || main.hidden || main.dataset.active!=='true') return false;
		document.querySelector('.wbf-switcher [data-form=Form2]').click();
		return !win.hidden && win.dataset.active==='true' && field.value==='Draft' && field.isConnected;
	}`).Bool() {
		t.Fatal("moving, closing or reopening the secondary window failed")
	}
	frame.MustEval(`()=>document.querySelector('.wbf-window[data-form=Form1] .wbf-title button').click()`)
	wbnbWait(t, page, "main window ends the run", `()=>document.querySelector('.wb-app').dataset.runState==='idle'`)
	wbnbWait(t, frame, "dispose releases the entire desktop", `()=>!document.querySelector('.wbf-viewport')`)
}
