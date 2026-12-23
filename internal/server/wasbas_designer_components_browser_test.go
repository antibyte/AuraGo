package server

import (
	"log/slog"
	"os"
	"strings"
	"testing"
)

// TestWasBasDesignerComponentsBrowser places and binds actual designer components,
// edits the generated handler, and runs it in the opaque browser runner.
func TestWasBasDesignerComponentsBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the WasBas browser smoke test")
	}
	s, _, _ := testDesktopPermissionServer(t)
	configureDesktopAppsHandlerTest(t, s)
	s.Logger = slog.Default()
	s.Cfg.Auth.Enabled = false
	page := wbnbPage(t, s)
	page.MustEval(`() => {
        new MutationObserver(() => {
            const flash = document.querySelector('.wb-app [data-wb=message][data-kind=error]');
            if (flash?.textContent) window.fixtureErrors.push('WasBas notice: ' + flash.textContent);
        }).observe(document.body, {subtree:true, childList:true, attributes:true, attributeFilter:['data-kind']});
		window.addEventListener("message", e => {
			if (e.data?.type === "wb:store") window.componentProof = e.data.store.data.proof;
		});
		auditTest.openApp("wasbas");
	}`)
	click := func(selector string) {
		t.Helper()
		wbnbClick(t, page, "click "+selector, wbnbRoot+" "+selector)
	}
	click("[data-wb=new-form]")
	wbnbWait(t, page, "form dialog", `()=>!!document.querySelector('.vd-modal .vd-modal-input')`)
	page.MustEval(`() => {
		document.querySelector('.vd-modal-input').value='ComponentTest';
		document.querySelector('.vd-modal [type=submit]').click();
	}`)
	wbnbWait(t, page, "designer is ready", `()=>{const app=document.querySelector('.wb-app');return app?.dataset.project==='WasBas/ComponentTest' && app.dataset.view==='design' && !!document.querySelector('[data-fd=sheet]')}`)
	click("[data-tool=Chart]")
	click("[data-tool=DataSource]")
	wbnbWait(t, page, "component tray", `()=>!!document.querySelector('[data-fd=tray] button')`)
	page.MustEval(`() => {
		const target=document.querySelector('[data-prop=Target]');
		target.value='Chart1'; target.dispatchEvent(new Event('change'));
	}`)
	click("[data-tool=CommandButton]")
	click("[data-fd=edit]")
	wbnbWait(t, page, "button handler", `()=>document.querySelector('.wb-app').dataset.view==='code'`)
	code := page.MustEval(`async()=>{
		const {EditorView}=await import('/js/vendor/codemirror-bundle.esm.js');
		return EditorView.findFromDOM(document.querySelector('.wb-app .cm-editor')).state.doc.toString();
	}`).String()
	const handler = "Sub Command1_Click()"
	if !strings.Contains(code, handler) || !strings.Contains(code, "AddHandler wbEvent") {
		t.Fatalf("missing generated event binding:\n%s", code)
	}
	code = strings.Replace(code, handler, handler+`
    Data1_Reload
    SaveData "proof", GuiGet("Chart1", "Series")`, 1)
	wbnbSetText(t, page, "edit component handler", code)
	click("[data-wb=run]")
	click("[data-wb=view-preview]")
	frame := page.MustElement(wbnbWin + ` .wb-runner-frame`).MustFrame()
	wbnbWait(t, frame, "chart and button", `()=>!!document.querySelector('[data-control=Chart1]') && !!document.querySelector('[data-control=Command1]')`)
	frame.MustEval(`()=>document.querySelector('[data-control=Command1]').click()`)
	wbnbWait(t, page, "data bound to chart", `()=>window.componentProof==='20|45|30|65'`)
}
