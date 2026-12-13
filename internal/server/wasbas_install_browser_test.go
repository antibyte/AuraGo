package server

import (
	"context"
	"log/slog"
	"os"
	"path/filepath"
	"testing"

	openai "github.com/sashabaranov/go-openai"
)

func TestWasBasInstallBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("requires Chrome")
	}
	s := wasbasGeneratorServer(t, func(context.Context, openai.ChatCompletionRequest) (string, error) {
		return "Print HostMode()\nSaveData \"result\", \"42\"\nPrint \"Snapshot A\"", nil
	})
	s.Logger = slog.Default()
	page := wbnbPage(t, s)
	click := func(sel string) { t.Helper(); wbnbClick(t, page, sel, sel) }
	wait := func(step, expr string) { t.Helper(); wbnbWait(t, page, step, expr) }
	page.MustEval(`()=>auditTest.openApp('wasbas')`)
	click("[data-wb=generate-start]")
	page.MustEval(`()=>{const el=document.querySelector('[data-agent=prompt]');el.value='New app';el.dispatchEvent(new Event('input'))}`)
	click("[data-agent=submit]")
	wait("review generated code", `()=>!document.querySelector('[data-agent=result]').hidden`)
	click("[data-agent=review]")
	click("[data-agent=submit]")
	wait("unsaved program", `()=>!!document.querySelector('.wb-tab[data-dirty=true]')`)
	install := func() {
		t.Helper()
		click(".wb-toolbar [data-wb=install]")
		wait("install dialog", `()=>!!document.querySelector('.wb-install[open] [type=submit]:enabled')`)
		page.MustEval(`()=>{const el=document.querySelector('.wb-install [data-wb=filename]');el.value='Test Rechner';el.dispatchEvent(new Event('input'))}`)
		click(".wb-install [type=submit]")
	}
	install()
	wait("installation requires reviewing storage access", `()=>document.querySelector('.wb-install [data-review] code')?.textContent.includes('SaveData')&&document.querySelector('.wb-install [type=submit]').disabled`)
	if page.MustEval(`()=>!!document.querySelector('.vd-icon[data-app-id^=wbapp-]')`).Bool() {
		t.Fatal("installation before review")
	}
	page.MustSetViewport(390, 844, 1, false)
	if !page.MustEval(`()=>{const d=document.querySelector('.wb-install');return d.scrollWidth<=d.clientWidth+1&&d.getBoundingClientRect().right<=innerWidth}`).Bool() {
		t.Fatal("install dialog overflows")
	}
	click(".wb-install [data-review] input")
	click(".wb-install [type=submit]")
	const icon = `.vd-icon[data-app-id^="wbapp-"]`
	wait("desktop icon and installed record", `()=>document.querySelector('.vd-icon[data-app-id^=wbapp-] .vd-icon-label')?.textContent==='Test Rechner' && auditTest.state.bootstrap.installed_apps.some(a=>a.name==='Test Rechner' && a.start_visible && a.runtime==='wasbas@1')`)
	page.MustSetViewport(1280, 900, 1, false)
	id := page.MustEval(`sel=>document.querySelector(sel).dataset.appId`, icon).String()
	click(".wb-install [data-wb=cancel-export]")
	wbnbSetText(t, page, "new draft", "Print \"Snapshot B\"\n")
	install()
	wait("explicit update", `()=>!!document.querySelector('.wb-install [data-update]:not([hidden])')`)
	click(".wb-install [data-wb=cancel-export]")
	if page.MustEval(`()=>!!document.querySelector('.wb-player,.wb-project-row')`).Bool() {
		t.Fatal("installation ran or saved the draft")
	}

	page.MustReload().MustWaitLoad()
	wait("shortcut after reload", `()=>!!window.auditTest?.state.ws&&!!document.querySelector('.vd-icon[data-app-id^=wbapp-]')`)
	page.MustEval(`(words,sel)=>{
        Object.assign(fixtureWords,words);
        window.output='';
        addEventListener('message',e=>{if(e.data?.type==='wb:stdout')output+=e.data.text});
        document.querySelector(sel).dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));
    }`, wbnbWords(t), icon)
	wait("standalone window runs the installed snapshot", `()=>document.querySelector('.wb-player')?.dataset.exit==='done'&&output.includes('aurago')&&output.includes('Snapshot A')`)
	if !page.MustEval(`()=>!document.querySelector('.vd-window[data-app-id=wasbas]')&&!window.WasBasApp&&document.querySelector('.wb-player iframe').getAttribute('sandbox')==='allow-scripts allow-pointer-lock'&&!output.includes('Snapshot B')`).Bool() {
		t.Fatal("editor or untrusted runtime loaded")
	}
	click(".wb-player [data-player=restart]")
	wait("restart", `()=>output.split('Snapshot A').length===3`)
	page.MustEval(`()=>{const w=[...auditTest.state.windows.values()].find(w=>w.appId.startsWith('wbapp-'));auditTest.closeWindow(w.id)}`)
	wait("player cleanup", `()=>!document.querySelector('.wb-player')`)
	if _, err := os.Stat(filepath.Join(s.Cfg.VirtualDesktop.WorkspaceDir, "WasBasData", id, ".wasbas", "save", "store.json")); err != nil {
		t.Fatal(err)
	}
}
