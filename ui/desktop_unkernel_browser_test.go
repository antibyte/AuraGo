package ui

import (
	"net/http"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/go-rod/rod"

	"aurago/internal/unkernel"
)

const unkernelFrameAllow = "display-capture; fullscreen; clipboard-read; clipboard-write; camera; microphone; serial; usb; bluetooth"

// TestDesktopUnkernelBootsAlpineBrowser opens Linux (unkernel) in the real Desktop shell and waits for Alpine's shell
// prompt in its window. The page and its release files are the vendored ones (ui/unkernel), served by
// internal/unkernel with the isolation headers and the page CSP; the guest has no network (Stage 1).
// Needs Chrome with JSPI (137 or newer) and AURAGO_RUN_BROWSER_SMOKE=1.
func TestDesktopUnkernelBootsAlpineBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	if _, err := os.Stat(filepath.Join("unkernel", "index.html")); err != nil {
		t.Skipf("the vendored unkernel page is missing (node scripts/unkernel/vendor.mjs): %v", err)
	}
	page := desktopAuditBrowserWith(t, map[string]http.Handler{
		unkernel.Prefix: unkernel.NewHandler(unkernel.Options{Files: os.DirFS("unkernel")}),
	}, nil).CancelTimeout().Timeout(5 * time.Minute)

	// The page reads its saved settings from this origin's localStorage: boot Alpine (small) instead of Debian.
	page.MustEval(`()=>{localStorage.setItem('kw.settings',JSON.stringify({distro:'alpine'}));auditTest.openApp('unkernel')}`)
	page.MustWait(`()=>!!document.querySelector('.uk-frame')`)
	want := "/unkernel/?worker=1&net=0|" + unkernelFrameAllow + "|false"
	if got := page.MustEval(`()=>{const f=document.querySelector('.uk-frame');return [f.getAttribute('src'),f.getAttribute('allow'),f.hasAttribute('sandbox')].join('|')}`).Str(); got != want {
		t.Fatalf("frame = %q, want %q", got, want)
	}

	// Same origin: the desktop page reads the frame's window directly.
	page.MustWait(`()=>{const w=document.querySelector('.uk-frame')?.contentWindow;const s=w&&w.KW&&typeof w.KW.screenText==='function'?w.KW.screenText():'';return /⇒\s*$/m.test(s)&&w.document.getElementById('app')?.dataset.state==='running'}`)
	// rod's MustWait does not await a promise, so the async check goes through Wait with ByPromise.
	if err := page.Wait(rod.Eval(`()=>document.querySelector('.uk-frame').contentWindow.navigator.serviceWorker.getRegistrations().then(rs=>rs.some(r=>new URL(r.scope).pathname==='/unkernel/vm/'))`).ByPromise()); err != nil {
		t.Fatalf("service worker scope /unkernel/vm/ never registered: %v", err)
	}
	facts := page.MustEval(`async()=>{const w=document.querySelector('.uk-frame').contentWindow;const c=w.KW.config;const rs=await w.navigator.serviceWorker.getRegistrations();const scope=rs.map(r=>new URL(r.scope).pathname).find(p=>p==='/unkernel/vm/')||'';return [w.crossOriginIsolated,c.worker,c.net,c.distro?c.distro.name:'none',scope,w.KW.errors.filter(e=>e.fatal).length].join('|')}`).Str()
	if facts != "false|true|false|alpine|/unkernel/vm/|0" {
		t.Fatalf("page facts (isolated|worker|net|guest|service worker scope|fatal errors) = %s", facts)
	}

	page.MustEval(`()=>{const w=[...auditTest.state.windows.values()].find(w=>w.appId==='unkernel');return auditTest.closeWindow(w.id)}`)
	page.MustWait(`()=>!document.querySelector('.uk-frame')`)
	if got := page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str(); got != "[]" {
		t.Fatalf("desktop errors: %s", got)
	}
}
