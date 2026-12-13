package server

import (
	"log/slog"
	"os"
	"testing"
	"time"

	"github.com/go-rod/rod"
)

func wbDemoClick(t *testing.T, frame *rod.Page, name string) {
	t.Helper()
	selector := "[data-control=" + name + "]"
	if ok := frame.MustEval(`s=>{const el=document.querySelector(s); if (!el || el.disabled) return false; el.click(); return true}`, selector).Bool(); !ok {
		t.Fatalf("%s is unavailable: %s", name, frame.MustEval(`()=>document.body.innerText`))
	}
}

func wbDemoWait(t *testing.T, frame *rod.Page, name, want string) {
	t.Helper()
	if err := rod.Try(func() {
		frame.Timeout(20*time.Second).MustWait(`(id, want)=>{
            const el = document.querySelector('[data-control='+id+']');
            return !!el && String(el.value ?? el.textContent).includes(want)
        }`, name, want)
	}); err != nil {
		t.Fatalf("waiting for %s to contain %q: %v\n%s", name, want, err, frame.MustEval(`()=>Array.from(document.querySelectorAll('[data-control]'), el=>el.dataset.control+' '+(el.value??el.textContent)).join('\n')`).String())
	}
}

func TestWasBasApplicationGalleryBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("requires Chrome")
	}
	s, _, _ := testDesktopPermissionServer(t)
	configureDesktopAppsHandlerTest(t, s)
	s.Logger = slog.Default()
	s.Cfg.Auth.Enabled = false
	s.Cfg.Agent.AllowFilesystemWrite = true
	s.Cfg.Tools.OfficeDocument.Enabled = true
	s.Cfg.Tools.OfficeDocument.ReadOnly = false
	s.Cfg.Tools.OfficeWorkbook.Enabled = true
	s.Cfg.Tools.OfficeWorkbook.ReadOnly = false
	s.Cfg.Tools.DocumentCreator.Enabled = true
	s.Cfg.Tools.DocumentCreator.Backend = "maroto"
	page := wbnbPage(t, s)
	page.MustEval(`()=>{
        window.demoOps=[];
        window.addEventListener('message', e=>{if(e.data?.type==='wb:host') demoOps.push(e.data.request?.op)});
        auditTest.openApp('wasbas')
    }`)
	wbnbWait(t, page, "application group", `()=>document.querySelectorAll('.wb-groups [data-group=apps] [data-id]').length===10`)
	page.MustEval(`()=>{const f=document.querySelector('.wb-search input'); f.value='SQLite';f.dispatchEvent(new Event('input'))}`)
	wbnbWait(t, page, "find application by description", `()=>!!document.querySelector('[data-group=apps][open] li:not([hidden]) [data-id=inventory]')`)
	page.MustEval(`()=>{const f=document.querySelector('.wb-search input');f.value='';f.dispatchEvent(new Event('input'))}`)

	for _, id := range []string{"hostscope", "assistant", "decisions", "livechat", "relay", "weather", "reports", "highscores", "inventory", "fieldnotes"} {
		t.Log(id)
		page.MustEval(`()=>window.demoOps=[]`)
		wbnbClick(t, page, "gallery "+id, ".wb-groups [data-id="+id+"]")
		wbnbWait(t, page, "in-memory "+id, `()=>{const d=document.querySelector('.wb-app').dataset;
            return d.example===`+wbnbJS(id)+` && d.runState==='running' && !d.project && !document.querySelector('.wb-project-row')}`)
		frame := page.MustElement(wbnbWin + " .wb-runner-frame").MustFrame()
		wbDemoWait(t, frame, "Mode", "AURAGO")
		if ops := page.MustEval(`()=>demoOps.join(',')`).String(); ops != "" {
			t.Fatalf("opening %s issued host requests: %s", id, ops)
		}
		click := func(k string) { t.Helper(); wbDemoClick(t, frame, k) }
		wait := func(k, w string) { t.Helper(); wbDemoWait(t, frame, k, w) }
		switch id {
		case "hostscope":
			wait("Identity", "admin")
			wait("List", "database.read")
		case "assistant":
			wait("Reply", "heading")
			click("Sample")
			wait("Reply", "three things")
		case "decisions":
			wait("Result", "Light coat")
			frame.MustEval(`()=>{const e=document.querySelector('[data-control=Weather]');e.value='4';e.dispatchEvent(new Event('input'));e.dispatchEvent(new Event('change'))}`)
			wait("Result", "Warm coat")
		case "livechat":
			click("SendText")
			wait("Log", "Local  /  You: Hello from WasBas!")
		case "relay":
			click("Loopback")
			wait("Trace", "RX   WASBAS / ping 01")
		case "weather":
			wait("City", "Berlin")
			click("NextCity")
			wait("City", "Reykjavik")
		case "reports":
			for _, out := range []struct{ name, ext string }{{"Doc", "docx"}, {"Sheet", "xlsx"}, {"Report", "pdf"}} {
				click(out.name)
				wait("Status", "orders-42."+out.ext)
			}
		case "highscores":
			click("StartRound")
			wait("Points", "Aim")
			click("Freeze")
			wait("Points", "on the meter")
		case "inventory":
			wait("CountLabel", "4 units")
			click("OpenDb")
			wait("CountLabel", "0 units")
			for _, n := range []string{"1", "2", "3"} {
				click("Plus")
				wait("CountLabel", n+" units")
			}
			click("Search")
			wait("Rows", `"units":3`)
			click("Snapshot")
			wait("Status", "Saved")
			click("Remove")
			wait("CountLabel", "0 units")
		case "fieldnotes":
			click("AppendNote")
			wait("Entries", "Kingfisher")
			click("AppendNote")
			wait("Entries", "footbridge\n11:20")
			click("MakeTag")
			wait("Status", "Verified 6 bytes")
			wait("Folder", "tag.bin")
			click("EraseTag")
			wait("Folder", `["log.txt"]`)
		}
		frame.MustEval(`()=>document.querySelector('.wbf-title button').click()`)
		wbnbWait(t, page, "clean exit "+id, `()=>{const d=document.querySelector('.wb-app').dataset;return d.lastExit==='done' && d.runState==='idle'}`)
	}
	wbnbClick(t, page, "keep notebook", ".wb-toolbar [data-wb=keep]")
	wbnbWait(t, page, "save dialog", `()=>!!document.querySelector('.vd-modal-input')`)
	page.MustEval(`()=>{document.querySelector('.vd-modal-input').value='Notebook';document.querySelector('.vd-modal [type=submit]').click()}`)
	wbnbWait(t, page, "saved notebook", `()=>document.querySelector('.wb-app').dataset.project==='WasBas/Notebook'`)
	wbnbClick(t, page, "run saved notebook", ".wb-toolbar [data-wb=run]")
	wbnbWait(t, page, "run saved app", `()=>document.querySelector('.wb-app').dataset.runState==='running'`)
	frame := page.MustElement(wbnbWin + " .wb-runner-frame").MustFrame()
	wbDemoWait(t, frame, "Mode", "AURAGO")
	wbDemoClick(t, frame, "ReadLog")
	wbDemoWait(t, frame, "Entries", "no observations")

	// The exported notebook must still run without any host authority.
	frame.MustEval(`()=>document.querySelector('.wbf-title button').click()`)
	wbnbWait(t, page, "saved notebook closed", `()=>document.querySelector('.wb-app').dataset.runState==='idle'`)
	page.MustEval(`()=>{HTMLAnchorElement.prototype.click=function(){
        fetch(this.href).then(r=>r.text()).then(html=>{
            const player=document.createElement('iframe');
            player.id='notebook';
            player.srcdoc=html;
            document.body.appendChild(player);
        })
    }}`)
	wbnbClick(t, page, "export notebook", wbnbRoot+" [data-wb=export]")
	wbnbClick(t, page, "download HTML", wbnbRoot+" [data-wb=download]")
	wbnbWait(t, page, "HTML player", `()=>!!document.querySelector('#notebook')?.contentDocument?.querySelector('#stage iframe')`)
	offline := page.MustElement("#notebook").MustFrame().MustElement("#stage iframe").MustFrame()
	wbDemoWait(t, offline, "Mode", "HTML")
	wbDemoWait(t, offline, "Status", "In memory only")
	wbDemoClick(t, offline, "AppendNote")
	wbDemoWait(t, offline, "Entries", "Kingfisher")
	if !offline.MustEval(`()=>document.querySelector('[data-control=MakeTag]').disabled && document.querySelector('[data-control=EraseTag]').disabled`).Bool() {
		t.Fatal("HTML enabled project file writes")
	}
}
