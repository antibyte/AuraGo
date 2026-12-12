package server

import (
	"log/slog"
	"os"
	"strings"
	"testing"
)

// Exercise the actual drag payload, designer history, editor, compiled timer and opaque runner.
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
	for _, theme := range []string{"VB6", "AuraGoDark", "AuraGoLight", "iOS", "Futuristic", "GlossyBlack", "Glass"} {
		click("[data-theme-choice=" + theme + "]")
		wbnbWait(t, page, "apply "+theme, `()=>document.querySelector('.wb-fd-work .wbf-window').dataset.skin===`+wbnbJS(theme)+` &&
			document.querySelector('[data-prop=Theme]').value===`+wbnbJS(theme))
	}
	click("[data-fd=undo]")
	wbnbWait(t, page, "undo theme", `()=>document.querySelector('[data-prop=Theme]').value==='GlossyBlack'`)
	click("[data-fd=redo]")
	page.MustEval(`()=>{
		const sheet=document.querySelector('[data-fd=sheet]');
		const r=sheet.getBoundingClientRect();
		for(const [type,y] of [['CommandButton',16],['Timer',88]]){
			const dataTransfer=new DataTransfer();
			const tool=document.querySelector('[data-tool='+type+']');
			tool.dispatchEvent(new DragEvent('dragstart',{dataTransfer,bubbles:true}));
			sheet.dispatchEvent(new DragEvent('drop',{dataTransfer,bubbles:true,clientX:r.left+24,clientY:r.top+y}));
		}
	}`)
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
	click("[data-wb=run]")
	wbnbWait(t, page, "the handler survives regeneration and receives the timer", `()=>window.formProof==='Command1Glass'`)
	click("[data-wb=stop]")
}
