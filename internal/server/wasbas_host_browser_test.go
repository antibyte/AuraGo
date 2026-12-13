package server

import (
	"archive/zip"
	"aurago/internal/wbserver"
	"bytes"
	"encoding/base64"
	"github.com/go-rod/rod"
	"io"
	"log/slog"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"

	"aurago/internal/wbapp"
)

func TestWasBasHostBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("requires Chrome")
	}
	s, _, _ := testDesktopPermissionServer(t)
	configureDesktopAppsHandlerTest(t, s)
	s.Logger = slog.Default()
	s.Cfg.Auth.Enabled = false
	dir := t.TempDir()
	s.Cfg.Directories.DataDir = dir
	cache := filepath.Join(dir, "wasbas-runtimes", "fixture")
	if e := os.MkdirAll(cache, 0700); e != nil {
		t.Fatal(e)
	}
	binary := []byte("fixture only")
	if e := os.WriteFile(filepath.Join(cache, "wasbas-server_windows_amd64.exe"), binary, 0600); e != nil {
		t.Fatal(e)
	}
	t.Setenv("WASBAS_RUNTIME_PINS", "fixture,windows_amd64="+wbapp.Digest(binary))
	page := wbnbPage(t, s)
	page.MustEval(`()=>{window.capture=[];window.addEventListener('message',e=>{
   const m=e.data;if(m?.type==='wb:host'||m?.type==='wb:exit')capture.push(m.type+':'+(m.request?.op||m.status));
 });auditTest.openApp('wasbas')}`)
	wbnbWait(t, page, "open the IDE", `()=>!!document.querySelector('.wb-app [data-id=pulse]')`)
	click := func(name string) { t.Helper(); wbnbClick(t, page, "click "+name, wbnbRoot+` [data-wb="`+name+`"]`) }
	click("server")
	wbnbWait(t, page, "application gallery", `()=>document.querySelectorAll('[data-service=apps] option').length===10`)
	page.MustEval(`()=>{document.querySelector('[data-service=apps]').value='highscores';document.querySelector('[data-service=example]').click()}`)
	wbnbWait(t, page, "score project", `()=>document.querySelector('.wb-app[data-example=highscores]')?.dataset.runState==='running'`)
	frame := page.MustElement(wbnbWin + " .wb-runner-frame").MustFrame()
	wbDemoWait(t, frame, "Status", "Practice locally")
	wbDemoClick(t, frame, "Submit")
	wbnbWait(t, page, "host request", `()=>capture.includes("wb:host:server_call")`)
	wbDemoWait(t, frame, "Leaders", "850 points")
	frame.MustEval(`()=>document.querySelector('.wbf-title button').click()`)
	wbnbWait(t, page, "completed BASIC program", `()=>document.querySelector('.wb-app').dataset.lastExit==='done'`)
	click("server")
	wbnbWait(t, page, "loaded action", `()=>document.querySelector('[data-service=action]')?.value==='add_score'`)
	page.MustEval(`()=>{document.querySelector('[data-service=payload]').value=JSON.stringify({points:850}); document.querySelector('[data-service=preview]').click()}`)
	wbnbWait(t, page, "preview returns", `()=>{const out=document.querySelector('.wb-results')?.textContent;return !!out&&out!=='…'}`)
	if got := page.MustEval(`()=>document.querySelector('.wb-results').textContent`).String(); got != "[{\"points\":850}]" {
		t.Fatalf("unexpected score result %q", got)
	}
	page.MustEval(`()=>document.querySelector('[data-service=cancel]').click()`)
	click("export")
	wbnbWait(t, page, "platform selection", `()=>document.querySelectorAll('[data-wb=target] option').length===6 && !document.querySelector('[data-wb=download]').disabled`)
	page.MustEval(`()=>{HTMLAnchorElement.prototype.click=function(){window.zipName=this.download;fetch(this.href).then(r=>r.arrayBuffer()).then(b=>{window.zipMagic=new Uint8Array(b).slice(0,2).join();const reader=new FileReader();reader.onload=()=>window.packData=reader.result.split(',')[1];reader.readAsDataURL(new Blob([b]))})};
 const type=document.querySelector('[data-wb=type]');type.value='backend';type.onchange()}`)
	click("download")
	wbnbWait(t, page, "approved cached binary and archive", `()=>window.packData&&window.zipMagic==='80,75'&&window.zipName.endsWith('.zip')&&document.querySelector('.wb-progress').textContent.includes('SHA-256')`)
	data, e := base64.StdEncoding.DecodeString(page.MustEval(`()=>window.packData`).String())
	if e != nil {
		t.Fatal(e)
	}
	z, e := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if e != nil || len(z.File) != 2 || z.File[0].Name != "wasbas-server.exe" || z.File[1].Name != "app.wbpack" {
		t.Fatal("transport", e)
	}
	rf, e := z.File[1].Open()
	if e != nil {
		t.Fatal(e)
	}
	defer rf.Close()
	pack, e := io.ReadAll(rf)
	if e != nil {
		t.Fatal(e)
	}
	hash := page.MustEval(`()=>document.querySelector('.wb-progress').textContent.split(' ').pop()`).String()
	app, e := wbapp.LoadPackage(pack, hash)
	if e != nil {
		t.Fatal(e)
	}
	if bytes.Contains(app.Page, []byte("top_scores")) || bytes.Contains(app.Page, []byte("Function AddScore")) {
		t.Fatal("server source leaked")
	}
	cfg, e := wbserver.Parse(wbserver.Template)
	if e != nil {
		t.Fatal(e)
	}
	svc := httptest.NewUnstartedServer(nil)
	cfg.Server.Listen = svc.Listener.Addr().String()
	cfg.Server.Origin = "http://" + cfg.Server.Listen
	cfg.Setup = true
	cfg.Hash = hash
	cfg.Server.Guests = true
	cfg.Services.Functions = true
	cfg.Services.Public = []string{"add_score"}
	cfg.Database.Create = true
	cfg.Database.Insert = true
	cfg.Database.Read = true
	cfg.Database.Named = true
	state := t.TempDir()
	handler, e := wbserver.New(cfg, app, state)
	if e != nil {
		t.Fatal(e)
	}
	defer handler.Close()
	svc.Config.Handler = handler
	svc.Start()
	defer svc.Close()
	page.MustNavigate(svc.URL + "/").MustWaitLoad()
	page.MustElement("button[name=guest]").MustClick()
	if err := rod.Try(func() {
		page.Timeout(12 * time.Second).MustWait(`()=>!!document.getElementById('stage')?.querySelector('iframe')`)
	}); err != nil {
		t.Fatal("standalone playback", page.MustEval(`()=>JSON.stringify([location.pathname,document.body.innerText.slice(0,200),document.getElementById('package')!==null,!!window.WasBasIDE])`).String())
	}
	player := page.MustElement("#stage iframe").MustFrame()
	wbDemoWait(t, player, "Mode", "BACKEND")
	wbDemoClick(t, player, "Submit")
	wbDemoWait(t, player, "Leaders", "850 points")
	player.MustEval(`()=>document.querySelector('.wbf-title button').click()`)
	if err := rod.Try(func() {
		page.Timeout(18 * time.Second).MustWait(`()=>document.getElementById('status')?.textContent?.includes('exit code')||document.getElementById('notice')?.textContent`)
	}); err != nil {
		t.Fatal("standalone completion", page.MustEval(`()=>document.body.innerText.slice(0,200)`).String())
	}
	if _, e = os.Stat(filepath.Join(state, "shared", ".wasbas", "db", "game.sqlite")); e != nil {
		t.Fatal("guest action missing", e, page.MustEval(`()=>document.body.innerText`).String())
	}
}
