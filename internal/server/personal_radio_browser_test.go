package server

import (
	"aurago/internal/config"
	"aurago/internal/i18n"
	"aurago/internal/personalradio"
	"aurago/internal/tools"
	"aurago/ui"
	"bytes"
	"context"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/launcher"
	"github.com/go-rod/rod/lib/proto"
)

const personalRadioBrowserFixture = `
window.radioErrors=[];window.addEventListener('error',e=>radioErrors.push(e.message));window.addEventListener('unhandledrejection',e=>radioErrors.push(String(e.reason)));
const originalFetch=window.fetch.bind(window);
window.radioI18nRequests=[];
window.fetch=(url,options)=>{const path=String(url);if(path.startsWith('/api/i18n?'))radioI18nRequests.push(path);return path.startsWith('/api/')&&!path.startsWith('/api/desktop/personal-radio/')&&!path.startsWith('/api/i18n?')?Promise.resolve(new Response('{}')):originalFetch(url,options);};
window.fixtureReady=(async()=>{
 if(Object.keys(window.I18N).some(key=>key.startsWith('personalRadio.')))throw Error('Radio translations must load through the app loader');
 radioTest.state.bootstrap={enabled:true,builtin_apps:[{id:'personal-radio',name:'Personal Radio',icon:'radio'}],apps:[],widgets:[],shortcuts:[],desktop_files:[],settings:{'appearance.theme':'standard','windows.restore_session':false}};
 document.body.dataset.theme='standard';document.body.dataset.animations='false';document.getElementById('vd-disabled').hidden=true;
 await radioTest.loadIconManifest();radioTest.openApp('personal-radio');
})();
`

func personalRadioBrowser(t *testing.T) *rod.Browser {
	t.Helper()
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1")
	}
	bin := ""
	for _, path := range []string{`C:\Program Files\Google\Chrome\Application\chrome.exe`, `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`, "chromium", "google-chrome"} {
		if resolved, err := exec.LookPath(path); err == nil {
			bin = resolved
			break
		}
	}
	if bin == "" {
		t.Skip("Chrome/Edge unavailable")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Minute)
	t.Cleanup(cancel)
	url, err := launcher.New().Context(ctx).Bin(bin).Headless(true).NoSandbox(true).Set("disable-gpu").Launch()
	if err != nil {
		t.Fatal(err)
	}
	browser := rod.New().ControlURL(url)
	if err = browser.Connect(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { browser.Close() })
	return browser
}

func TestPersonalRadioBrowser(t *testing.T) {
	browser := personalRadioBrowser(t)
	read := func(path string) string {
		b, err := ui.Content.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		return string(b)
	}
	cfg := &config.Config{}
	cfg.VirtualDesktop.Enabled = true
	cfg.Directories.DataDir = t.TempDir()
	openingPlan := make(chan struct{})
	libraryGate := make(chan struct{})
	musicSteps := make(chan int, 2)
	registry, err := tools.InitMediaRegistryDB(filepath.Join(cfg.Directories.DataDir, "registry.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer registry.Close()
	server := &Server{Cfg: cfg, MediaRegistryDB: registry}
	svc, err := personalradio.New(personalradio.Options{Directory: filepath.Join(cfg.Directories.DataDir, "personal-radio"), Adapters: personalradio.Adapters{
		Library: func(ctx context.Context, p personalradio.Station, accept func(personalradio.LibraryTrack, io.ReadSeeker) error) error {
			if p.Name == "Registry Radio" {
				select {
				case <-libraryGate:
				case <-ctx.Done():
					return ctx.Err()
				}
			}
			return server.personalRadioLibrary(ctx, p, accept)
		},
		Plan: func(ctx context.Context, req personalradio.EditorialRequest) (personalradio.Plan, error) {
			if req.Opening == nil {
				return personalradio.Plan{}, nil
			}
			select {
			case <-openingPlan:
			case <-ctx.Done():
				return personalradio.Plan{}, ctx.Err()
			}
			return personalradio.Plan{Moderation: "Willkommen! Deine Musik wird vorbereitet. Sobald genügend Titel bereit sind, geht es los."}, nil
		},
		Speak: func(context.Context, personalradio.Station, string) (personalradio.Audio, error) {
			return personalradio.Audio{Data: personalRadioTestWave(8000, 3, 9), Extension: "wav"}, nil
		},
		Generate: func(ctx context.Context, _ personalradio.Station, _, _ string) (personalradio.Production, error) {
			var seed int
			select {
			case seed = <-musicSteps:
			case <-ctx.Done():
				return personalradio.Production{}, ctx.Err()
			}
			path := filepath.Join(cfg.Directories.DataDir, fmt.Sprintf("generated-%d.wav", seed))
			if err := os.WriteFile(path, personalRadioTestWave(8000, 180, seed), 0600); err != nil {
				return personalradio.Production{}, err
			}
			return personalradio.Production{Path: path, Title: fmt.Sprintf("New music %d", seed)}, nil
		},
	}})
	if err != nil {
		t.Fatal(err)
	}
	defer svc.Close()
	p := personalradio.DefaultStation()
	p.Name = "Late Night Radio"
	p.Topics = "Jazz und leise Gedanken"
	p.Mode = "local"
	p.Moderation = "off"
	p.ReserveMinutes = 5
	p.MinTracks = 2
	p, err = svc.SaveStation(p)
	if err != nil {
		t.Fatal(err)
	}
	for i := 1; i <= 2; i++ {
		_, err = svc.Import(context.Background(), p.ID, bytes.NewReader(personalRadioTestWave(8000, 180, i)), "wav", fmt.Sprintf("Night session %d", i), "local", "Lo-fi", 0)
		if err != nil {
			t.Fatal(err)
		}
	}
	server.PersonalRadio = svc
	i18n.Load(ui.Content, slog.Default())
	html := regexp.MustCompile(`(?s)<script\b[^>]*>.*?</script>`).ReplaceAllString(read("desktop.html"), "")
	html = regexp.MustCompile(`\{\{[^}]*\}\}`).ReplaceAllString(html, "")
	html = strings.Replace(html, "</head>", `<style>body{margin:0}.vd-shell{height:100vh}</style></head>`, 1)
	// Keep production section filtering, translation lookup and lazy app loading.
	// Reading the full locale JSON here would hide a missing loader registration.
	scripts := `<script type="application/json" id="aurago-template-data">__RADIO_TEMPLATE_DATA__</script>
<script src="/js/shared/template-data.js"></script>
<script>window._auragoSharedInitialized=true;</script>
<script src="/js/shared/shared-core.js"></script>
<script src="/js/shared/lazy-assets.js"></script>
<script src="/js/desktop/core/module-loader.js"></script>
<script src="/radio-shell.js"></script>
<script src="/radio-fixture.js"></script>`
	html = strings.Replace(html, "</body>", scripts+"</body>", 1)
	shell := read("js/desktop/bundles/main.bundle.js")
	cut := strings.LastIndex(shell, "    ensureDesktopRadialMenuAnchor();")
	if cut < 0 {
		t.Fatal("shell startup seam missing")
	}
	shell = shell[:cut] + `window.radioTest={state,openApp,loadIconManifest,closeWindow};})();`
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(ui.Content)))
	mux.HandleFunc("/api/desktop/personal-radio/", server.handlePersonalRadio)
	mux.HandleFunc("/api/i18n", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprintf(w, `{"data":%s}`, getI18NJSONForSections(normalizeLang(r.URL.Query().Get("lang")), strings.Split(r.URL.Query().Get("sections"), ",")...))
	})
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		lang := r.URL.Query().Get("lang")
		if lang == "" {
			lang = "de"
		}
		data := uiTemplateData(normalizeLang(lang), "desktop")
		fmt.Fprint(w, strings.Replace(html, "__RADIO_TEMPLATE_DATA__", fmt.Sprint(data["TemplateDataJSON"]), 1))
	})
	mux.HandleFunc("/radio-shell.js", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/javascript")
		fmt.Fprint(w, shell)
	})
	mux.HandleFunc("/radio-fixture.js", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/javascript")
		fmt.Fprint(w, personalRadioBrowserFixture)
	})
	origin := httptest.NewServer(mux)
	defer origin.Close()
	page := browser.MustPage().Timeout(90 * time.Second)
	defer page.Close()
	page.MustSetViewport(1280, 920, 1, false)
	page.MustNavigate(origin.URL + "/fixture").MustWaitLoad()
	page.MustEval(`async()=>await fixtureReady`)
	wait := func(js string) {
		t.Helper()
		deadline := time.Now().Add(12 * time.Second)
		for time.Now().Before(deadline) {
			if page.MustEval(js).Bool() {
				return
			}
			time.Sleep(60 * time.Millisecond)
		}
		t.Fatalf("condition failed: %s; errors: %s", js, page.MustEval(`()=>JSON.stringify(radioErrors)`).Str())
	}
	wait(`()=>window.PersonalRadioRuntime?.state?.stations?.length===1 && !!document.querySelector('.pr-app')`)
	assertLocalized := func() {
		t.Helper()
		if page.MustEval(`()=>document.querySelector('[data-app-id="personal-radio"]').outerHTML.includes('personalRadio.')`).Bool() {
			t.Fatal("Personal Radio exposes untranslated keys after production app loading")
		}
	}
	assertLocalized()
	if got := page.MustElement(".pr-app [data-action=new]").MustText(); got != "＋ Neuer Sender" {
		t.Fatal("German app label:", got)
	}
	page.MustElement(".pr-app [data-action=start]").MustClick()
	wait(`()=>PersonalRadioRuntime.position().position>500`)
	if got := svc.Snapshot(); got.Status != "playing" {
		t.Fatal("real playback not acknowledged", got.Status)
	}
	page.MustElement(".pr-app [data-action=pause]").MustClick()
	wait(`()=>PersonalRadioRuntime.state.state.status==='paused'`)
	before := page.MustEval(`()=>PersonalRadioRuntime.position().position`).Int()
	time.Sleep(180 * time.Millisecond)
	after := page.MustEval(`()=>PersonalRadioRuntime.position().position`).Int()
	if after-before > 50 {
		t.Fatal("pause advanced audio clock", before, after)
	}
	page.MustElement(".pr-app [data-action=start]").MustClick()
	wait(`()=>PersonalRadioRuntime.state.state.status!=='paused'`)
	page.MustEval(`async()=>{window.beforeClosePosition=PersonalRadioRuntime.position().position;await radioTest.closeWindow([...radioTest.state.windows.keys()][0]);}`)
	wait(`()=>!document.querySelector('.pr-app')&&!document.querySelector('.pr-mini').hidden&&PersonalRadioRuntime.position().position>beforeClosePosition+150`)
	if got := page.MustEval(`()=>document.querySelector('[data-pr-mini=stop]').getAttribute('aria-label')`).Str(); got != "Stoppen" {
		t.Fatal("German mini-player label:", got)
	}
	page.MustElement("[data-pr-mini=open]").MustClick()
	wait(`()=>!!document.querySelector('.pr-app')`)
	assertLocalized()
	if got := page.MustEval(`()=>radioI18nRequests.filter(url=>new URL(url,location.href).searchParams.get('sections')==='personalRadio').length`).Int(); got != 1 {
		t.Fatal("radio section should load once across close/reopen:", got)
	}
	page.MustElement(".pr-app [data-tab=library]").MustClick()
	wait(`()=>document.querySelectorAll('.pr-track').length===2`)
	resizeRadio := func(theme string, width, height int) {
		page.MustEval(`(theme,width,height)=>{document.body.dataset.theme=theme;document.body.dataset.fruityMode='light';const w=document.querySelector('[data-app-id="personal-radio"]');w.style.width=width+'px';w.style.height=height+'px';w.style.left='10px';w.style.top='10px';}`, theme, width, height)
	}
	captureLayouts := func(prefix string) {
		for _, theme := range []string{"standard", "fruity"} {
			for _, width := range []int{1060, 420} {
				resizeRadio(theme, width, 800)
				if !page.MustEval(`()=>{const x=document.querySelector('.pr-app');return x.scrollWidth<=x.clientWidth+2}`).Bool() {
					t.Fatal("horizontal overflow", theme, width)
				}
				if prefix != "" {
					if !page.MustEval(`()=>{const box=document.querySelector('[data-pr=preparation]'),app=document.querySelector('.pr-app');return !box.hidden&&box.getBoundingClientRect().bottom<app.getBoundingClientRect().bottom;}`).Bool() {
						t.Fatal("startup panel clipped", theme, width)
					}
				}
				if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" {
					os.MkdirAll(dir, 0755)
					png, err := page.Screenshot(false, &proto.PageCaptureScreenshot{Format: proto.PageCaptureScreenshotFormatPng})
					if err != nil {
						t.Fatal(err)
					}
					os.WriteFile(filepath.Join(dir, fmt.Sprintf("personal-radio-%s%s-%d.png", prefix, theme, width)), png, 0644)
				}
			}
		}
	}
	captureLayouts("")
	assertEditorLayout := func(nameVisible bool) {
		t.Helper()
		layout := page.MustEval(`()=>{
			const app = document.querySelector('.pr-app');
			const bounds = app.getBoundingClientRect();
			const visible = selector => {
				const el = app.querySelector('.pr-settings ' + selector);
				const rect = el.getBoundingClientRect();
				const x = rect.x + rect.width / 2;
				return rect.top >= bounds.top && rect.bottom <= bounds.bottom &&
					[rect.top + 2, rect.bottom - 2].every(y => el.contains(document.elementFromPoint(x, y)));
			};
			return {
				height: bounds.height, name: visible('[name=name]'),
				save: visible('[type=submit]'), cancel: visible('[data-action=cancel]'),
				overflow: app.scrollWidth > app.clientWidth + 2
			};
		}`)
		if !layout.Get("save").Bool() || !layout.Get("cancel").Bool() || layout.Get("overflow").Bool() || (nameVisible && !layout.Get("name").Bool()) {
			t.Fatal("short station editor layout:", layout)
		}
	}
	resizeRadio("fruity", 420, 334)
	page.MustEval(`()=>{window.beforeEditorPosition=PersonalRadioRuntime.position().position;}`)
	page.MustElement(".pr-header [data-action=new]").MustClick()
	assertEditorLayout(true)
	if got := page.MustElement(".pr-settings-title").MustText(); got != "Neuer Sender" {
		t.Fatal("German station editor title:", got)
	}
	if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" {
		png, err := page.Screenshot(false, &proto.PageCaptureScreenshot{Format: proto.PageCaptureScreenshotFormatPng,
			Clip: &proto.PageViewport{X: 10, Y: 10, Width: 420, Height: 334, Scale: 1}})
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(dir, "personal-radio-editor-fruity-420x334.png"), png, 0644); err != nil {
			t.Fatal(err)
		}
	}
	page.MustElement(".pr-settings [name=name]").MustSelectAllText().MustInput("Compact station")
	resizeRadio("standard", 360, 280)
	assertEditorLayout(true)
	page.MustEval(`()=>{const fields=document.querySelector('.pr-settings-scroll');fields.scrollTop=fields.scrollHeight;}`)
	assertEditorLayout(false)
	page.MustElement(".pr-settings [data-action=next]").MustClick()
	if got := page.MustElement(".pr-steps [aria-current=step]").MustText(); got != "Musik" {
		t.Fatal("Next should select the music step:", got)
	}
	page.MustElement(".pr-settings [data-action=back]").MustClick()
	if got := page.MustElement(".pr-settings [name=name]").MustProperty("value").Str(); got != "Compact station" {
		t.Fatal("station draft was lost after resizing and changing steps:", got)
	}
	wait(`()=>PersonalRadioRuntime.position().position>beforeEditorPosition+150`)
	page.MustElement(".pr-settings [type=submit]").MustClick()
	wait(`()=>!document.querySelector('.pr-settings')&&document.querySelector('[data-pr=station]').selectedOptions[0]?.textContent==='Compact station'`)
	page.MustElement(".pr-header [data-action=new]").MustClick()
	page.MustElement(".pr-settings [data-action=cancel]").MustClick()
	if !page.MustEval(`()=>document.activeElement?.dataset.action==='new'&&document.querySelector('[data-tab=library]').getAttribute('aria-selected')==='true'`).Bool() {
		t.Fatal("cancel should return to the library and restore focus to New station")
	}
	resizeRadio("fruity", 420, 800)
	page.MustEval(`id=>{const select=document.querySelector('[data-pr=station]');select.value=id;select.dispatchEvent(new Event('change'));}`, p.ID)
	page.MustElement(".pr-app [data-action=stop]").MustClick()
	wait(`()=>PersonalRadioRuntime.state.state.status==='stopped'`)
	page.MustElement(".pr-app [data-action=settings]").MustClick()
	wait(`()=>!!document.querySelector('.pr-settings')`)
	assertLocalized()
	page.MustElement(".pr-settings [name=name]").MustSelectAllText().MustInput("Edited station")
	page.MustElement(".pr-settings [type=submit]").MustClick()
	wait(`()=>!document.querySelector('.pr-settings')&&document.querySelector('[data-pr=station]').selectedOptions[0]?.textContent==='Edited station'`)
	page.MustElement(".pr-app [data-action=start]").MustClick()
	wait(`()=>PersonalRadioRuntime.position().position>500`)
	page.MustEval(`()=>{window.stopTestFetch=window.fetch;window.fetch=(url,options)=>String(url).endsWith('/stop')?Promise.reject(Error('radio_request_failed')):stopTestFetch(url,options);}`)
	page.MustElement(".pr-app [data-action=stop]").MustClick()
	wait(`()=>!PersonalRadioRuntime.active`)
	time.Sleep(2200 * time.Millisecond)
	if page.MustEval(`()=>PersonalRadioRuntime.position().position`).Int() != 0 {
		t.Fatal("failed stop request revived local playback")
	}
	page.MustEval(`async()=>{window.fetch=stopTestFetch;await PersonalRadioRuntime.control('stop');}`)
	wait(`()=>PersonalRadioRuntime.state.state.status==='stopped'`)
	other, err := svc.Start(p.ID, "another-radio-device", false)
	if err != nil {
		t.Fatal(err)
	}
	svc.Tick()
	page.MustEval(`async()=>await PersonalRadioRuntime.refresh()`)
	wait(`()=>PersonalRadioRuntime.state.state.owner==='another-radio-device'`)
	if page.MustElement(".pr-app [data-action=start]").MustProperty("disabled").Bool() {
		t.Fatal("another device's station cannot be taken over")
	}
	if err = svc.Control("another-radio-device", other.Epoch, "stop", ""); err != nil {
		t.Fatal(err)
	}
	page.MustEval(`async()=>await PersonalRadioRuntime.refresh()`)
	// A cold station exercises the real startup UI and audio lifecycle while
	// deterministic provider gates make each preparation phase observable.
	cold := personalradio.DefaultStation()
	cold.Name = "Startup Radio"
	cold.Topics = "Jazz und leise Gedanken"
	cold.Mode = "generated"
	cold.ReserveMinutes, cold.MinTracks, cold.LibraryMinutes = 5, 2, 6
	cold, err = svc.SaveStation(cold)
	if err != nil {
		t.Fatal(err)
	}
	page.MustEval(`async id=>{await PersonalRadioRuntime.refresh();const select=document.querySelector('[data-pr=station]');select.value=id;select.dispatchEvent(new Event('change'));document.querySelector('[data-tab=program]').click();}`, cold.ID)
	page.MustEval(`()=>{window.startFetch=window.fetch;window.fetch=(url,options)=>String(url).endsWith('/start')?Promise.reject(Error('radio_request_failed')):startFetch(url,options);}`)
	page.MustElement(".pr-app [data-action=start]").MustClick()
	wait(`()=>!PersonalRadioRuntime.startingStation&&!document.querySelector('[data-pr=notice]').hidden&&!document.querySelector('[data-action=start]').disabled`)
	page.MustEval(`()=>{window.fetch=(url,options)=>String(url).endsWith('/start')?new Promise(resolve=>{window.releaseRadioStart=()=>resolve(startFetch(url,options));}):startFetch(url,options);document.querySelector('[data-action=start]').click();}`)
	wait(`()=>!!window.releaseRadioStart`)
	if !page.MustEval(`()=>{const box=document.querySelector('[data-pr=preparation]');return !box.hidden&&box.innerText.includes('Sender wird gestartet')&&document.querySelector('[data-action=start]').disabled&&document.querySelector('[data-action=start]').getAttribute('aria-busy')==='true';}`).Bool() {
		t.Fatal("start has no immediate prominent pending feedback")
	}
	page.MustEval(`()=>{releaseRadioStart();window.fetch=startFetch;}`)
	wait(`()=>document.querySelector('[data-pr=preparation-title]').textContent==='Begrüßung wird vorbereitet…'`)
	if got := page.MustElement("[data-pr=preparation-counts]").MustText(); got != "0 / 2 Titel · 0 / 5 min bereit" {
		t.Fatal("incorrect initial progress", got)
	}
	close(openingPlan)
	wait(`()=>PersonalRadioRuntime.state.state.opening_status==='playing'&&PersonalRadioRuntime.position().position>0`)
	if got := svc.Snapshot(); got.MusicReady || got.BufferMS != 0 || got.Current == "" {
		t.Fatal("opening did not play before music readiness", got)
	}
	wait(`()=>PersonalRadioRuntime.state.state.opening_status==='done'&&PersonalRadioRuntime.state.state.music_busy&&document.querySelector('[data-pr=preparation-title]').textContent===t('personalRadio.generating')`)
	if !page.MustEval(`()=>{const box=document.querySelector('[data-pr=preparation]'),app=document.querySelector('.pr-app'),button=document.querySelector('[data-action=stop]');const r=box.getBoundingClientRect(),a=app.getBoundingClientRect();return !box.hidden&&r.top>=a.top&&r.bottom<a.bottom&&parseFloat(getComputedStyle(document.querySelector('[data-pr=preparation-title]')).fontSize)>=18&&!button.disabled&&document.querySelector('[data-pr=preparation-hint]').innerText.includes('automatisch');}`).Bool() {
		t.Fatal("preparation is not prominent and actionable after the opening")
	}
	assertLocalized()
	captureLayouts("startup-")
	page.MustEval(`()=>{document.querySelector('[data-app-id="personal-radio"]').style.height='600px';document.querySelector('[data-action=stop]').scrollIntoView({block:'nearest',behavior:'instant'});}`)
	if !page.MustEval(`()=>{const button=document.querySelector('[data-action=stop]'),app=document.querySelector('.pr-app'),r=button.getBoundingClientRect(),a=app.getBoundingClientRect();return r.top>=a.top-1&&r.bottom<=a.bottom+1&&app.scrollWidth<=app.clientWidth+2;}`).Bool() {
		t.Fatal("stop is unreachable in a small window", page.MustEval(`()=>{const app=document.querySelector('.pr-app');return JSON.stringify({button:document.querySelector('[data-action=stop]').getBoundingClientRect().toJSON(),app:app.getBoundingClientRect().toJSON(),scrollTop:app.scrollTop,scrollWidth:app.scrollWidth,clientWidth:app.clientWidth,scrollHeight:app.scrollHeight,clientHeight:app.clientHeight});}`).Str())
	}
	page.MustEval(`()=>{document.querySelector('[data-app-id="personal-radio"]').style.height='800px';document.querySelector('.pr-app').scrollTop=0;}`)
	musicSteps <- 11
	wait(`()=>document.querySelector('[data-pr=preparation-counts]').textContent==='1 / 2 Titel · 3 / 5 min bereit'`)
	if got := svc.Snapshot(); got.MusicReady || got.Current != "" {
		t.Fatal("music started before reserve", got)
	}
	if !page.MustEval(`()=>document.querySelector('[data-pr=preparation-progress]').value===0.5`).Bool() {
		t.Fatal("progress does not reflect both track and duration requirements")
	}
	musicSteps <- 12
	wait(`()=>PersonalRadioRuntime.state.state.music_ready&&PersonalRadioRuntime.position().position>500&&document.querySelector('[data-pr=preparation]').hidden`)
	if got := svc.Snapshot(); got.Status != "playing" || got.Queue[0].Kind != "music" {
		t.Fatal("music did not start automatically", got)
	}
	page.MustElement(".pr-app [data-action=stop]").MustClick()
	wait(`()=>PersonalRadioRuntime.state.state.status==='stopped'`)
	if errors := page.MustEval(`()=>JSON.stringify(radioErrors)`).Str(); errors != "[]" {
		t.Fatal(errors)
	}
	for i := 21; i <= 22; i++ {
		path := filepath.Join(cfg.Directories.DataDir, fmt.Sprintf("registry-%d.wav", i))
		if err = os.WriteFile(path, personalRadioTestWave(8000, 3, i), 0600); err != nil {
			t.Fatal(err)
		}
		if _, _, err = tools.RegisterMedia(registry, tools.MediaItem{MediaType: "music", SourceTool: "generate_music", Filename: filepath.Base(path), FilePath: path, Description: "Existing Lo-fi", Prompt: "Warm lo-fi instrumental", Tags: []string{"instrumental"}}); err != nil {
			t.Fatal(err)
		}
	}
	fromRegistry := personalradio.DefaultStation()
	fromRegistry.Name = "Registry Radio"
	fromRegistry, err = svc.SaveStation(fromRegistry)
	if err != nil {
		t.Fatal(err)
	}
	page.MustEval(`async id=>{await PersonalRadioRuntime.refresh();const select=document.querySelector('[data-pr=station]');select.value=id;select.dispatchEvent(new Event('change'));document.querySelector('[data-action=start]').click();}`, fromRegistry.ID)
	wait(`()=>PersonalRadioRuntime.state.state.opening_status==='done'&&document.querySelector('[data-pr=preparation-title]').textContent===t('personalRadio.library_searching')`)
	if got := page.MustElement("[data-pr=preparation-counts]").MustText(); got != "0 / 2 Titel bereit · 0 min Musik" {
		t.Fatal("automatic reserve label", got)
	}
	captureLayouts("registry-")
	close(libraryGate)
	wait(`()=>PersonalRadioRuntime.state.state.music_ready&&PersonalRadioRuntime.position().position>200`)
	wait(`()=>PersonalRadioRuntime.state.state.music_busy`)
	if got := svc.Snapshot(); got.RequiredMS != 0 || got.BufferMS != 6000 || got.GeneratedToday != 1 {
		t.Fatal("registry playback waited for generation", got)
	}
	page.MustElement(".pr-app [data-action=stop]").MustClick()
	wait(`()=>PersonalRadioRuntime.state.state.status==='stopped'`)
	page.MustNavigate(origin.URL + "/fixture?lang=en").MustWaitLoad()
	page.MustEval(`async()=>await fixtureReady`)
	wait(`()=>!!document.querySelector('.pr-app')`)
	assertLocalized()
	if got := page.MustElement(".pr-app [data-action=new]").MustText(); got != "＋ New station" {
		t.Fatal("English app label:", got)
	}
}

// OfflineAudioContext renders the actual production player with 120 short PCM
// segments. Checking every rendered sample catches gaps hidden by fake clocks.
func TestPersonalRadioAudioContinuityBrowser(t *testing.T) {
	browser := personalRadioBrowser(t)
	origin := httptest.NewServer(http.FileServer(http.FS(ui.Content)))
	defer origin.Close()
	page := browser.MustPage(origin.URL + "/desktop.html").Timeout(90 * time.Second)
	defer page.Close()
	page.MustWaitLoad()
	source, err := ui.Content.ReadFile("js/desktop/apps/personal-radio-player.js")
	if err != nil {
		t.Fatal(err)
	}
	if err := page.AddScriptTag("", string(source)); err != nil {
		t.Fatal(err)
	}
	results := page.MustEval(`async()=>{
 const results=[];
 for(const mixed of [false,true]) {
  const rate=8000,total=120;
  const segments=Array.from({length:total},(_,i)=>({id:'s'+i,asset_id:'a'+i,kind:mixed&&i%7===3?'news':'music',duration_ms:mixed&&i%7===3?100:2500,rate:mixed?[8000,24000,44100][i%3]:8000}));
  let end=.15+segments[0].duration_ms/1000;
  for(let i=1;i<total;i++){const a=segments[i-1],b=segments[i],aSec=a.duration_ms/1000,bSec=b.duration_ms/1000;
   const overlap=a.kind==='music'&&b.kind==='music'?Math.min(2,aSec/8,bSec/8):a.kind==='music'?Math.min(1.25,aSec/8,bSec/5):b.kind==='music'?Math.min(1.4,aSec/5,bSec/8):0;
   end+=bSec-overlap;}
  const ctx=new OfflineAudioContext(1,Math.ceil((end+1)*rate),rate);let starts=0,ends=0;const errors=[];
  const player=new PersonalRadioPlayer({audio:async id=>{const s=segments[Number(id.slice(1))],frames=s.duration_ms*s.rate/1000,a=new ArrayBuffer(44+frames*2),v=new DataView(a);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,s.rate,true);v.setUint16(34,16,true);v.setUint32(40,frames*2,true);for(let i=44;i<a.byteLength;i+=2)v.setInt16(i,3000,true);return a;},event:(id,kind)=>{if(kind==='started')starts++;if(kind==='ended')ends++;if(kind==='failed')errors.push(id);},error:e=>errors.push(e.message),progress:()=>{}});
  // The offline clock is real; expose its suspended scheduling boundary as a
  // running state so the production pump can enqueue between rendered blocks.
  player.context=new Proxy(ctx,{get(target,key){if(key==='state')return 'running';const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;}});player.master=ctx.createGain();player.master.connect(ctx.destination);player.running=true;player.update(segments);await player.pump();
  const step=async at=>{await ctx.suspend(at);await player.pump();if(at+.5<end+.5)step(at+.5);await ctx.resume();};step(.5);
  const audio=await ctx.startRendering(),samples=audio.getChannelData(0);let gaps=0,longest=0,run=0,min=1,max=0;
  for(let i=Math.ceil(.16*rate);i<Math.floor((end-.01)*rate);i++){const v=Math.abs(samples[i]);if(v<.01){gaps++;run++;longest=Math.max(longest,run);}else run=0;min=Math.min(min,v);max=Math.max(max,v);}
  player.reset();results.push({mixed,starts,ends,gaps,longest_ms:longest/rate*1000,min,max,errors});
 }
 return results;
 }`)
	for _, result := range results.Arr() {
		t.Log(result.String())
		if result.Get("longest_ms").Num() > 50 || result.Get("starts").Int() != 120 || result.Get("errors").String() != "[]" {
			t.Fatal("audible gaps or missing transitions", result.String())
		}
	}
	recovery := page.MustEval(`async()=>{
 const ctx=new OfflineAudioContext(1,5*8000,8000),failures=[],starts=[];
 const player=new PersonalRadioPlayer({audio:async(id,offset)=>{if(id==='a0'&&offset>=90000)throw Error('radio_audio_failed');const a=new ArrayBuffer(44+30000*8*2),v=new DataView(a);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,8000,true);v.setUint16(34,16,true);v.setUint32(40,a.byteLength-44,true);for(let i=44;i<a.byteLength;i+=2)v.setInt16(i,3000,true);return a;},event:(id,kind)=>{if(kind==='failed')failures.push(id);if(kind==='started')starts.push(id);},error:()=>{},progress:()=>{}});
 player.context=new Proxy(ctx,{get(target,key){if(key==='state')return 'running';const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;}});player.master=ctx.createGain();player.master.connect(ctx.destination);player.running=true;
 player.update(Array.from({length:3},(_,i)=>({id:'s'+i,asset_id:'a'+i,kind:'music',duration_ms:120000})));await player.pump();
 let resumedAt=0;
 const step=async at=>{await ctx.suspend(at);await player.pump();await player.pump();if(at===1)resumedAt=player.slots[0].start;if(at<2)step(2);await ctx.resume();};step(1);
 await ctx.startRendering();player.reset();return {failures,starts,resumedAt};
 }`)
	failures, starts := recovery.Get("failures").Arr(), recovery.Get("starts").Arr()
	if len(failures) != 1 || failures[0].Str() != "s0" || len(starts) != 2 || starts[0].Str() != "s0" || starts[1].Str() != "s1" || recovery.Get("resumedAt").Num() > 1.5 {
		t.Fatal("failed audio retained its old transition time", recovery.String())
	}
	late := page.MustEval(`async()=>{
 const rate=8000,ctx=new OfflineAudioContext(1,2*rate,rate),errors=[],failed=[];
 const frames=rate,wav=new ArrayBuffer(44+frames*2),view=new DataView(wav);
 view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,rate,true);view.setUint16(34,16,true);view.setUint32(40,frames*2,true);
 for(let i=44;i<wav.byteLength;i+=2)view.setInt16(i,3000,true);
 const player=new PersonalRadioPlayer({audio:async()=>wav.slice(0),event:(id,kind)=>{if(kind==='failed')failed.push(id);},error:e=>errors.push(e.message),progress:()=>{}});
 player.context=new Proxy(ctx,{get(target,key){if(key==='state')return 'running';const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;}});
 player.master=ctx.createGain();player.master.connect(ctx.destination);player.running=true;
 const gain=ctx.createGain();gain.connect(player.master);
 const slot={segment:{id:'late',asset_id:'late',kind:'music',duration_ms:1000},gain,duration:1,start:0,offset:1000,scheduledTo:0,buffers:new Map(),nodes:new Set()};
 let scheduled=0;
 const run=async()=>{await ctx.suspend(0.4);try{slot.buffers.set(0,player.pcm(wav));player.schedule(slot);}catch(e){errors.push(e.message);}scheduled=slot.nodes.size;await ctx.resume();};
 run();
 const audio=await ctx.startRendering(),samples=audio.getChannelData(0);
 let heard=0;for(let i=Math.floor(0.5*rate);i<Math.floor(0.9*rate);i++)if(Math.abs(samples[i])>0.01)heard++;
 return {errors,failed,scheduled,heard};
 }`)
	if late.Get("errors").String() != "[]" || late.Get("failed").String() != "[]" || late.Get("scheduled").Int() != 1 || late.Get("heard").Int() < 1000 {
		t.Fatal("late audio window failed the segment", late.String())
	}
	opening := page.MustEval(`async()=>{
 const ctx=new OfflineAudioContext(1,7*8000,8000),starts=[],errors=[];
 const segments=[{id:'intro',asset_id:'intro',kind:'moderation',opening:true,duration_ms:1000},{id:'m1',asset_id:'m1',kind:'music',duration_ms:2000},{id:'m2',asset_id:'m2',kind:'music',duration_ms:2000}];
 const player=new PersonalRadioPlayer({audio:async id=>{const frames=segments.find(s=>s.id===id).duration_ms*8,a=new ArrayBuffer(44+frames*2),v=new DataView(a);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,8000,true);v.setUint16(34,16,true);v.setUint32(40,frames*2,true);for(let i=44;i<a.byteLength;i+=2)v.setInt16(i,3000,true);return a;},event:(id,kind)=>{if(kind==='started')starts.push(id);},error:e=>errors.push(e.message),progress:()=>{}});
 player.context=new Proxy(ctx,{get(target,key){if(key==='state')return 'running';const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;}});player.master=ctx.createGain();player.master.connect(ctx.destination);player.running=true;
 player.update(segments.slice(0,1));await player.pump();const openingStart=player.slots[0].start;let primedEarly=false,musicStartedEarly=false;
 const steps=[.5,1.5,2,3,4,6];
 const pump=async index=>{const at=steps[index];await ctx.suspend(at);if(at===.5)player.update(segments.slice(0,2));if(at===2)player.update(segments);await player.pump();if(at<2){primedEarly||=player.primed;musicStartedEarly||=player.slots.some(s=>s.segment.kind==='music'&&s.start!=null);}if(index+1<steps.length)pump(index+1);await ctx.resume();};pump(0);
 const audio=await ctx.startRendering(),samples=audio.getChannelData(0);player.reset();
 return {openingStart,primedEarly,musicStartedEarly,starts,errors,openingSample:samples[4000],waitingSample:samples[12000],musicSample:samples[20000]};
 }`)
	openingStarts := opening.Get("starts").Arr()
	if opening.Get("openingStart").Num() != .15 || opening.Get("primedEarly").Bool() || opening.Get("musicStartedEarly").Bool() || len(openingStarts) != 3 || openingStarts[0].Str() != "intro" || openingStarts[1].Str() != "m1" || openingStarts[2].Str() != "m2" || opening.Get("errors").String() != "[]" || opening.Get("openingSample").Num() < .01 || opening.Get("waitingSample").Num() != 0 || opening.Get("musicSample").Num() < .01 {
		t.Fatal("opening bypassed music preparation or failed to bridge startup", opening.String())
	}
}

func TestPersonalRadioVoiceMixBrowser(t *testing.T) {
	browser := personalRadioBrowser(t)
	origin := httptest.NewServer(http.FileServer(http.FS(ui.Content)))
	defer origin.Close()
	page := browser.MustPage(origin.URL + "/desktop.html").Timeout(90 * time.Second)
	defer page.Close()
	page.MustWaitLoad()
	source, err := ui.Content.ReadFile("js/desktop/apps/personal-radio-player.js")
	if err != nil {
		t.Fatal(err)
	}
	if err := page.AddScriptTag("", string(source)); err != nil {
		t.Fatal(err)
	}
	results := page.MustEval(`async()=>{
 const results=[];
 for(const extended of [false,true]) {
  const rate=8000,segments=[{id:'music-in',asset_id:'music-in',kind:'music',duration_ms:32000},{id:'voice',asset_id:'voice',kind:'moderation',duration_ms:12000},{id:'music-out',asset_id:'music-out',kind:'music',duration_ms:10000}];
  const ctx=new OfflineAudioContext(1,56*rate,rate),errors=[],events=[];
  const player=new PersonalRadioPlayer({audio:async id=>{const segment=segments.find(s=>s.id===id),frames=segment.duration_ms*rate/1000,a=new ArrayBuffer(44+frames*2),v=new DataView(a),level=id==='voice'?10000:5000;
   v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,rate,true);v.setUint16(34,16,true);v.setUint32(40,frames*2,true);
   for(let i=44;i<a.byteLength;i+=2)v.setInt16(i,level,true);return a;},event:(id,kind)=>events.push(id+':'+kind),error:e=>errors.push(e.message),progress:()=>{}});
  player.context=new Proxy(ctx,{get(target,key){if(key==='state')return 'running';const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;}});
  player.master=ctx.createGain();player.master.connect(ctx.destination);player.running=true;
  if(extended)player.moderationTransitions=2;
  player.update(segments);await player.pump();
  const [music,voice,next]=player.slots,overlap=music.start+music.duration-voice.start,returnOverlap=voice.start+voice.duration-next.start;
  let onAir='';const checkpoints=[voice.start+.5,next.start+.2,voice.start+voice.duration+.2];
  const sample=(samples,second)=>samples[Math.round(second*rate)];
  const drive=async index=>{await ctx.suspend(checkpoints[index]);await player.pump();if(index===0)onAir=player.position().current;if(index+1<checkpoints.length)drive(index+1);await ctx.resume();};drive(0);
  const audio=await ctx.startRendering();
  const samples=audio.getChannelData(0),around=[];
  for(let second of [voice.start-.2,voice.start,voice.start+.2,next.start-.2,next.start,next.start+.2,voice.start+voice.duration+.1])around.push(sample(samples,second));
  results.push({extended,overlap,returnOverlap,onAir,underVoice:sample(samples,voice.start+2),around,errors,events});player.reset();
 }
 return results;
 }`)
	items := results.Arr()
	if len(items) != 2 {
		t.Fatal("missing mix renders", results.String())
	}
	normal, bed := items[0], items[1]
	if normal.Get("overlap").Num() < 1 || normal.Get("overlap").Num() > 1.3 || bed.Get("overlap").Num() < 3.9 || bed.Get("overlap").Num() > 4.1 {
		t.Fatal("moderation blend or occasional music bed timing", results.String())
	}
	for _, result := range items {
		events := result.Get("events").Arr()
		if result.Get("returnOverlap").Num() < 1.2 || result.Get("onAir").Str() != "voice" || result.Get("errors").String() != "[]" || len(events) != 3 || events[0].Str() != "music-in:started" || events[1].Str() != "voice:started" || events[2].Str() != "music-out:started" {
			t.Fatal("voice/music transition state", result.String())
		}
		for _, sample := range result.Get("around").Arr() {
			if sample.Num() < 0.01 {
				t.Fatal("audio gap at speech boundary", result.String())
			}
		}
	}
	if normal.Get("underVoice").Num() < 0.30 || normal.Get("underVoice").Num() > 0.31 || bed.Get("underVoice").Num() < 0.315 || bed.Get("underVoice").Num() > 0.32 {
		t.Fatal("music bed must remain quiet below intelligible speech", results.String())
	}
}
