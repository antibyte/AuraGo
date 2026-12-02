package ui

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"aurago/internal/desktop"
	"aurago/internal/unkernel"
)

const unkernelFrameAllow = "display-capture; fullscreen; clipboard-read; clipboard-write; camera; microphone; serial; usb; bluetooth"

// TestDesktopUnkernelBootsAlpineBrowser opens Linux (unkernel) in the real Desktop shell and waits for Alpine's shell
// prompt in its window. Then it fetches a page from a local test server inside the guest through the Wisp endpoint.
//   - The page and its release files are the vendored ones (ui/unkernel), served by internal/unkernel with the
//     isolation headers and the page CSP.
//   - Inside the guest 127.0.0.1 is the guest itself. A test resolver therefore maps wisp-smoke.test to the server's
//     127.0.0.1, which AURAGO_SSRF_ALLOW_LOOPBACK admits.
//
// Needs Chrome with JSPI (137 or newer) and AURAGO_RUN_BROWSER_SMOKE=1.
func TestDesktopUnkernelBootsAlpineBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	if _, err := os.Stat(filepath.Join("unkernel", "index.html")); err != nil {
		t.Skipf("the vendored unkernel page is missing (node scripts/unkernel/vendor.mjs): %v", err)
	}
	t.Setenv("AURAGO_SSRF_ALLOW_LOOPBACK", "1")
	target := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = io.WriteString(w, "hello from AuraGo\n")
	}))
	defer target.Close()
	targetURL, err := url.Parse(target.URL)
	if err != nil {
		t.Fatal(err)
	}
	policy := &unkernel.DialPolicy{Resolve: func(_ context.Context, host string) ([]netip.Addr, error) {
		if host == "wisp-smoke.test" {
			return []netip.Addr{netip.MustParseAddr("127.0.0.1")}, nil
		}
		return nil, errors.New("only wisp-smoke.test resolves in this test")
	}}
	page := desktopAuditBrowserWith(t, map[string]http.Handler{
		unkernel.Prefix: unkernel.NewHandler(unkernel.Options{Files: os.DirFS("unkernel")}),
		"/api/unkernel/status": http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			_, _ = io.WriteString(w, `{"network":true,"reason":""}`)
		}),
		"/api/unkernel/wisp": unkernel.NewWispHandler(unkernel.WispOptions{
			Allowed:     func(*http.Request) error { return nil },
			Principal:   func(*http.Request) string { return "smoke" },
			CheckOrigin: desktop.SameHostWebSocketOrigin,
			Policy:      func() *unkernel.DialPolicy { return policy },
		}),
	}, nil).CancelTimeout().Timeout(5 * time.Minute)

	// The page reads its saved settings from this origin's localStorage: boot Alpine (small) instead of Debian.
	page.MustEval(`()=>{localStorage.setItem('kw.settings',JSON.stringify({distro:'alpine'}));auditTest.openApp('unkernel')}`)
	page.MustWait(`()=>!!document.querySelector('.uk-frame')`)
	want := "/unkernel/?worker=1|" + unkernelFrameAllow + "|false"
	if got := page.MustEval(`()=>{const f=document.querySelector('.uk-frame');return [f.getAttribute('src'),f.getAttribute('allow'),f.hasAttribute('sandbox')].join('|')}`).Str(); got != want {
		t.Fatalf("frame = %q, want %q", got, want)
	}

	// Same origin: the desktop page reads the frame's window directly.
	page.MustWait(`()=>{const w=document.querySelector('.uk-frame')?.contentWindow;const s=w&&w.KW&&typeof w.KW.screenText==='function'?w.KW.screenText():'';return /⇒\s*$/m.test(s)&&w.document.getElementById('app')?.dataset.state==='running'}`)

	cmd := fmt.Sprintf("for i in 1 2 3 4 5; do wget -qO- http://wisp-smoke.test:%s/ && exit 0; sleep 2; done; exit 1", targetURL.Port())
	out := page.MustEval(`async(cmd)=>{const r=await document.querySelector('.uk-frame').contentWindow.KW.vm.exec('/bin/sh',['-c',cmd]);return r.exitCode+'|'+String(r.stdout||'')+String(r.stderr||'')}`, cmd).Str()
	if !strings.HasPrefix(out, "0|") || !strings.Contains(out, "hello from AuraGo") {
		t.Fatalf("wget through Wisp = %q", out)
	}

	facts := page.MustEval(`async()=>{const w=document.querySelector('.uk-frame').contentWindow;const c=w.KW.config;const rs=await w.navigator.serviceWorker.getRegistrations();const preview=rs.some(r=>new URL(r.scope).pathname==='/unkernel/vm/');return [w.crossOriginIsolated,c.worker,c.net,c.distro?c.distro.name:'none',preview,w.KW.errors.filter(e=>e.fatal).length].join('|')}`).Str()
	if facts != "false|true|true|alpine|false|0" {
		t.Fatalf("page facts (isolated|worker|net|guest|preview worker|fatal errors) = %s", facts)
	}

	page.MustEval(`()=>{const w=[...auditTest.state.windows.values()].find(w=>w.appId==='unkernel');return auditTest.closeWindow(w.id)}`)
	page.MustWait(`()=>!document.querySelector('.uk-frame')`)
	if got := page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str(); got != "[]" {
		t.Fatalf("desktop errors: %s", got)
	}
}

func TestDesktopUnkernelTabHandoffBrowser(t *testing.T) {
	var network atomic.Bool
	page := desktopAuditBrowserWith(t, map[string]http.Handler{
		unkernel.Prefix: unkernel.NewHandler(unkernel.Options{Files: os.DirFS("unkernel")}),
		"/api/unkernel/status": http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			fmt.Fprintf(w, `{"network":%t,"agent":false,"lang":"en"}`, network.Load())
		}),
	}, nil).CancelTimeout().Timeout(3 * time.Minute)
	const frame = `document.querySelector('.uk-frame')?.contentWindow`
	const marker = "/data/aurago-handoff-marker"
	waitWindow := func() {
		page.MustWait(`()=>{const w=` + frame + `;return w?.KW?.config?.distro?.name==='debian'&&w.document.getElementById('app')?.dataset.state==='running'}`)
	}
	page.MustEval(`()=>auditTest.openApp('unkernel')`)
	waitWindow()
	created := page.MustEval(`async(path)=>{const r=await `+frame+`.KW.vm.exec('/bin/sh',['-c','mountpoint -q /data && printf marker > "$1" && sync','sh',path],{user:'root'});return r.exitCode}`, marker).Int()
	if created != 0 {
		t.Fatal("could not write and sync the marker in the data disk")
	}
	page.MustEval(`()=>{window.unkernelFrameBeforePopup=document.querySelector('.uk-frame');window.realPopup=window.open;window.open=()=>null}`)
	page.MustElement(`.uk-app [data-action="tab"]`).MustClick()
	if !page.MustEval(`()=>window.unkernelFrameBeforePopup===document.querySelector('.uk-frame')&&!document.querySelector('.uk-hint').hidden`).Bool() {
		t.Fatal("a blocked popup did not preserve the running iframe")
	}
	page.MustEval(`()=>{window.open=window.realPopup}`)
	for _, enabled := range []bool{true, false} {
		network.Store(enabled)
		page.MustElement(`.uk-app [data-action="tab"]`).MustClick()
		page.MustWait(`()=>!!document.querySelector('.uk-app [data-action="here"]')`)
		found := false
		for _, candidate := range page.Browser().MustPages() {
			if !strings.Contains(candidate.MustInfo().URL, "/unkernel/") {
				continue
			}
			tab := candidate.Timeout(60 * time.Second)
			tab.MustWait(`()=>window.KW?.vm&&document.getElementById('app')?.dataset.state==='running'`)
			if got := tab.MustEval(`()=>KW.config.net`).Bool(); got != enabled || !tab.MustEval(`()=>crossOriginIsolated`).Bool() {
				t.Fatalf("tab network=%v, allowed=%v, url=%s", got, enabled, tab.MustInfo().URL)
			}
			if got := tab.MustEval(`async path=>(await KW.vm.exec('cat',[path])).stdout`, marker).Str(); got != "marker" {
				t.Fatalf("tab marker = %q", got)
			}
			if err := tab.Close(); err != nil {
				t.Fatal(err)
			}
			found = true
			break
		}
		if !found {
			t.Fatal("the standalone unkernel tab was not found")
		}
		page.MustElement(`.uk-app [data-action="here"]`).MustClick()
		waitWindow()
		if got := page.MustEval(`async path=>(await `+frame+`.KW.vm.exec('cat',[path])).stdout`, marker).Str(); got != "marker" {
			t.Fatalf("window marker after return = %q", got)
		}
	}
}
