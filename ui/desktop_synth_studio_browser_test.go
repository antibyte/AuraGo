package ui

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

func TestDesktopSynthStudioBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	html := readDesktopAssetText(t, "desktop.html")
	html = regexp.MustCompile(`(?s)<script\b[^>]*>.*?</script>`).ReplaceAllString(html, "")
	html = regexp.MustCompile(`\{\{[^}]*\}\}`).ReplaceAllString(html, "")
	html = strings.Replace(html, "</head>", `<link rel="stylesheet" href="/css/desktop-app-synth-studio.css"><link rel="stylesheet" href="/css/desktop-app-synth-studio-frame.css"><link rel="stylesheet" href="/css/desktop-app-synth-studio-arrange.css"><link rel="stylesheet" href="/css/desktop-app-synth-studio-sound.css"><link rel="stylesheet" href="/css/desktop-app-synth-studio-mixer.css"><link rel="stylesheet" href="/css/desktop-app-synth-studio-perform.css"><link rel="stylesheet" href="/css/desktop-app-synth-studio-strudel.css"><link rel="stylesheet" href="/css/desktop-app-synth-studio-rb338.css"><link rel="stylesheet" href="/css/desktop-app-synth-studio-tracker.css"><link rel="stylesheet" href="/css/desktop-app-synth-studio-sid.css"><link rel="stylesheet" href="/css/desktop-app-synth-studio-speech.css"><style>body{margin:0}.vd-shell{height:100vh}</style></head>`, 1)
	scripts := []string{"/synth-shell.js", "/js/desktop/apps/writer-session.js", "/js/vendor/synth-studio/gm-data.js", "/js/desktop/apps/synth-studio-presets.js", "/js/desktop/apps/synth-studio-designer.js", "/js/vendor/synth-studio/tone-midi-2.0.28.bundle.js", "/js/desktop/apps/synth-studio-model.js", "/js/desktop/apps/synth-studio-demo-songs.js", "/js/desktop/apps/synth-studio-fx.js", "/js/desktop/apps/synth-studio-music.js", "/js/desktop/apps/synth-studio-voices.js", "/js/desktop/apps/synth-studio-audio.js", "/js/desktop/apps/synth-studio-export.js", "/js/desktop/apps/synth-studio-midi.js", "/js/desktop/apps/synth-studio-storage.js", "/js/desktop/apps/synth-studio-roll.js", "/js/desktop/apps/synth-studio-editor.js", "/js/desktop/apps/synth-studio-controls.js", "/js/desktop/apps/synth-studio-curves.js", "/js/desktop/apps/synth-studio-icons.js", "/js/desktop/apps/synth-studio-ticker.js", "/js/desktop/apps/synth-studio-shell.js", "/js/desktop/apps/synth-studio-library.js", "/js/desktop/apps/synth-studio-sound-browser.js", "/js/desktop/apps/synth-studio-sound-rack.js", "/js/desktop/apps/synth-studio-sound-kinds.js", "/js/desktop/apps/synth-studio-sound.js", "/js/desktop/apps/synth-studio-mixer.js", "/js/desktop/apps/synth-studio-params.js", "/js/desktop/apps/synth-studio-clips.js", "/js/desktop/apps/synth-studio-dock.js", "/js/desktop/apps/synth-studio-overview.js", "/js/desktop/apps/synth-studio-keyboard.js", "/js/desktop/apps/synth-studio-workspace.js", "/js/desktop/apps/synth-studio-compose.js", "/js/desktop/apps/synth-studio-performance.js", "/js/desktop/apps/synth-studio-stage.js", "/js/desktop/apps/synth-studio-rb338-model.js", "/js/desktop/apps/synth-studio-rb338-host.js", "/js/desktop/bundles/synth-studio-rb338.bundle.js", "/js/desktop/apps/synth-studio-tracker-abi.js", "/js/desktop/apps/synth-studio-tracker-model.js", "/js/desktop/apps/synth-studio-tracker-host.js", "/js/desktop/bundles/synth-studio-tracker.bundle.js", "/js/desktop/apps/synth-studio-sid-abi.js", "/js/desktop/apps/synth-studio-sid-model.js", "/js/desktop/apps/synth-studio-sid-host.js", "/js/desktop/bundles/synth-studio-sid.bundle.js", "/js/desktop/apps/synth-studio-speech-abi.js", "/js/desktop/apps/synth-studio-speech-lexicon.js", "/js/desktop/apps/synth-studio-speech-text.js", "/js/desktop/apps/synth-studio-speech-chips.js", "/js/desktop/apps/synth-studio-speech-ti99.js", "/js/desktop/apps/synth-studio-speech-pitch.js", "/js/desktop/apps/synth-studio-speech-score.js", "/js/desktop/apps/synth-studio-speech-host.js", "/js/desktop/bundles/synth-studio-speech.bundle.js", "/js/desktop/apps/synth-studio.js", "/testdata/synth-studio-fixture.js"}
	var tags strings.Builder
	scripts = append([]string{"/js/desktop/apps/synth-studio-strudel.js"}, scripts...)
	for _, path := range scripts {
		fmt.Fprintf(&tags, `<script src="%s"></script>`, path)
	}
	html = strings.Replace(html, "</body>", tags.String()+"</body>", 1)
	shell := readDesktopAssetText(t, "js/desktop/bundles/main.bundle.js")
	cut := strings.LastIndex(shell, "    ensureDesktopRadialMenuAnchor();")
	if cut < 0 {
		t.Fatal("desktop startup seam missing")
	}
	shell = shell[:cut] + `const synthOfficeContext=officeAppContext;officeAppContext=c=>({...synthOfficeContext(c),saveFileDialog:async()=>({path:'Documents/Synth Studio/Browser test.aurasynth'}),confirmDialog:async()=>true,promptDialog:async()=> 'Browser song'});window.synthTest={state,openApp,loadIconManifest,closeWindow,minimizeWindow};})();`
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(Content)))
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprint(w, html)
	})
	mux.HandleFunc("/synth-shell.js", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/javascript")
		fmt.Fprint(w, shell)
	})
	srv := httptest.NewServer(mux)
	defer srv.Close()
	// The page context carries one deadline for the whole run. The demo holds 138
	// clips and the responsive pass renders the arrangement twelve times, so the
	// budget has to cover the complete flow. The Tracker section adds a wasm
	// engine boot and an audible playback check. A fully loaded
	// machine needed 503 seconds for the complete flow.
	page := newSmokeBrowser(t).MustPage().Timeout(600 * time.Second)
	defer func() {
		_, _ = page.Eval(`()=>{for(const id of [...SynthStudioApp.instances.keys()])SynthStudioApp.dispose(id)}`)
		_ = page.Close()
	}()
	page.MustSetViewport(1440, 1000, 1, false)
	page.MustNavigate(srv.URL + "/fixture").MustWaitLoad()
	page.MustEval(`async()=>{await synthFixtureReady;await synthInstance().storage.ready;}`)
	check := func(name, js string) {
		t.Helper()
		if !page.MustEval(js).Bool() {
			t.Fatalf("%s; errors: %s", name, page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str())
		}
	}
	openLibrary := func() {
		t.Helper()
		if !page.MustEval(`()=>document.querySelector('.ss-app').classList.contains('ss-library-open')`).Bool() {
			page.MustEval(`()=>document.querySelector('[data-action=library]').click()`)
		}
		waitForJSBool(t, page, `()=>{const e=document.querySelector('.ss-library'),r=e.getBoundingClientRect();return getComputedStyle(e).visibility==='visible'&&r.left>=0&&r.right<=innerWidth}`)
	}
	closeLibrary := func() {
		t.Helper()
		if page.MustEval(`()=>document.querySelector('.ss-app').classList.contains('ss-library-open')`).Bool() {
			page.MustEval(`()=>document.querySelector('[data-action=library]').click()`)
		}
		waitForJSBool(t, page, `()=>getComputedStyle(document.querySelector('.ss-library')).visibility==='hidden'`)
	}
	check("app starts without errors", `()=>fixtureErrors.length===0 && document.querySelectorAll('.ss-library-item').length===252`) // 249 instruments plus the three Retro Speech chips
	// Regression: a restored Mix mode used to call renderMaster() during the
	// workspace's first render, before the app had initialised its master
	// constants, so the window never opened.
	reopen := func(seed string) {
		t.Helper()
		page.MustEval(`async(seed)=>{
			if(seed==='')localStorage.removeItem('aurago:synth-studio:view:2');else localStorage.setItem('aurago:synth-studio:view:2',seed);
			const id=[...SynthStudioApp.instances.keys()][0];
			await synthTest.closeWindow(id);
		}`, seed)
		waitForJSBool(t, page, `()=>SynthStudioApp.instances.size===0`)
		page.MustEval(`()=>{synthTest.openApp('synth-studio')}`)
		waitForJSBool(t, page, `()=>{const i=synthInstance();return !!i&&!!i.storage&&!!document.querySelector('[data-master-panel]')}`)
		page.MustEval(`async()=>{await synthInstance().storage.ready;}`)
	}
	reopen(`{"panel":"mix"}`)
	check("restored Mix mode opens without errors", `()=>fixtureErrors.length===0&&!!synthInstance()`)
	check("restored Mix mode shows the populated master panel", `()=>{const p=document.querySelector('[data-master-panel]');return !p.hidden&&p.querySelectorAll('[data-master-param]').length===14&&document.querySelector('[data-work-tab=mix]').getAttribute('aria-selected')==='true'}`)
	// No user gesture has occurred yet. Restoring a saved panel is not an audio failure.
	for _, panel := range []struct{ mode, prefix string }{{"tracker", "tk"}, {"rb338", "rb"}, {"sid", "sd"}} {
		reopen(fmt.Sprintf(`{"panel":"%s"}`, panel.mode))
		check("restored "+panel.mode+" waits without a blocked audio warning", fmt.Sprintf(`()=> {
			const app = document.querySelector('.ss-app'), panel = app.querySelector('[data-%[2]s-state]');
			return app.dataset.mode === '%[1]s' && panel?.getAttribute('data-%[2]s-state') === 'idle' &&
				![...app.querySelectorAll('[role=status]')].some(e => e.getClientRects().length && e.textContent.includes(t('synthStudio.%[2]s_audio_blocked')));
		}`, panel.mode, panel.prefix))
	}
	page.MustElement("[data-sd-docstate]").MustClick()
	waitForJSBool(t, page, `()=>!!document.querySelector('.ss-sd[data-sd-ready]') && synthInstance().sid().live().output.context.state === 'running'`)
	check("first click starts restored SID Studio", `()=>document.querySelector('[data-sd-banner]').hidden && !fixtureErrors.length`)
	// Refuse a resume on the real context, then let the next panel click retry it.
	page.MustEval(`async()=> {
		const ctx = synthInstance().sid().live().output.context;
		await ctx.suspend();
		ctx.resume = () => Promise.reject(new DOMException('Gesture required', 'NotAllowedError'));
	}`)
	page.MustElement("[data-sd-docstate]").MustClick()
	waitForJSBool(t, page, `()=>document.querySelector('[data-sd-banner-text]').textContent === t('synthStudio.sd_audio_blocked')`)
	page.MustEval(`()=>delete synthInstance().sid().live().output.context.resume`)
	page.MustElement("[data-sd-banner]").MustClick()
	waitForJSBool(t, page, `()=>document.querySelector('[data-sd-banner]').hidden && synthInstance().sid().live().output.context.state === 'running'`)
	reopen("")
	check("stored mode restored for later checks", `()=>fixtureErrors.length===0&&document.querySelector('[data-master-panel]').hidden`)
	// An empty arrangement has no track lane to make the off-screen loop end scrollable.
	page.MustElement("[data-action=new]").MustClick()
	waitForJSBool(t, page, `()=>{const i=synthInstance(),s=i.storage.state;return i.project().tracks.length===0&&s.dirty&&!s.loading}`)
	page.MustElement("[data-work-tab=performance]").MustClick()
	page.MustEval(`()=>{const set=(q,v)=>{const e=document.querySelector(q);if(e.type==='checkbox')e.checked=v;else e.value=v;e.dispatchEvent(new Event('change',{bubbles:true}));};set('[data-loop]',true);set('[data-loop-start]',1);set('[data-loop-end]',5);}`)
	waitForJSBool(t, page, `()=>{const p=synthInstance().project();return p.loop.enabled&&p.loop.start===0&&p.loop.end===4*1920}`)
	page.MustElement("[data-work-tab=notes]").MustClick()
	for _, sizeCase := range []struct {
		width int
		size  string
	}{{390, "phone"}, {768, "mid"}, {1280, "wide"}} {
		windowWidth := sizeCase.width
		page.MustEval(`width=>{const w=document.querySelector('[data-app-id="synth-studio"]');w.classList.remove('maximized');w.style.width=width+'px';w.style.height='800px';w.style.left='8px';w.style.top='8px';synthInstance().editor.setZoom(16);synthInstance().editor.scrollToTick(0);}`, windowWidth)
		waitForJSBool(t, page, fmt.Sprintf(`()=>{const app=document.querySelector('.ss-app'),view=document.querySelector('.ss-ruler-view');return app?.dataset.size===%q&&view&&view.clientWidth>0&&!!document.querySelector('.ss-loop-handle.is-end')}`, sizeCase.size))
		if windowWidth == 390 && !page.MustEval(`()=>parseFloat(document.querySelector('.ss-loop-handle.is-end').style.left)>document.querySelector('.ss-ruler-view').clientWidth`).Bool() {
			t.Fatal("the 390 px setup must place the loop end outside the visible ruler before focus")
		}
		page.MustElement(".ss-loop-handle.is-start").MustFocus()
		for _, kind := range []proto.InputDispatchKeyEventType{proto.InputDispatchKeyEventTypeKeyDown, proto.InputDispatchKeyEventTypeKeyUp} {
			if err := (proto.InputDispatchKeyEvent{Type: kind, Key: "Tab", Code: "Tab", WindowsVirtualKeyCode: 9}).Call(page); err != nil {
				t.Fatal(err)
			}
		}
		result := page.MustEval(`()=>{const h=document.querySelector('.ss-loop-handle.is-end'),v=document.querySelector('.ss-ruler-view'),r=h.getBoundingClientRect(),b=v.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return {focused:document.activeElement===h,visible:r.left>=b.left&&r.right<=b.right,hit:hit===h||h.contains(hit),x:parseFloat(h.style.left),view:v.clientWidth,scroll:document.querySelector('.ss-arrangement').scrollLeft}}`)
		if !result.Get("focused").Bool() || !result.Get("visible").Bool() || !result.Get("hit").Bool() {
			t.Fatalf("%d px: Tab must bring the loop-end handle into the visible ruler: %s", windowWidth, result.JSON("", ""))
		}
	}
	page.MustEval(`()=>{const w=document.querySelector('[data-app-id="synth-studio"]');w.style.width='1380px';w.style.height='800px';}`)
	waitForJSBool(t, page, `()=>document.querySelector('.ss-app')?.dataset.size==='wide'`)
	page.MustElement("[data-template=electronic]").MustClick()
	waitForJSBool(t, page, `()=>synthInstance().project().tracks.length===5`)
	check("template is sixteen bars and paused", `()=>{const p=synthInstance().project();return p.loop.end===30720&&!document.querySelector('[data-action=play]').classList.contains('is-active')}`)
	check("clip repeat bounds allocation before expansion", `()=>{
        const p=SynthStudioModel.create('Repeat limit'),t=SynthStudioModel.addTrack(p,'bass-sub'),c=SynthStudioModel.createClip(t.instrument,0);
        c.length=1;c.notes=Array.from({length:10},(_,i)=>({id:'bounded-'+i,pitch:60,start:0,duration:1,velocity:.5}));t.clips.push(c);
        const host=document.createElement('div');document.body.append(host);let code='';
        const editor=SynthStudioEditor.create(host,{getProject:()=>p,readonly:()=>false,tr:k=>k,mutate:fn=>{try{fn(SynthStudioModel.clone(p))}catch(e){code=e.code}}});
        editor.render();host.querySelector('[data-resize]').dispatchEvent(new PointerEvent('pointerdown',{button:0,clientX:0,shiftKey:true,bubbles:true}));
        document.dispatchEvent(new PointerEvent('pointermove',{clientX:500}));document.dispatchEvent(new PointerEvent('pointerup',{clientX:500}));
        editor.dispose();host.remove();return code==='E_PROJECT_LIMIT'&&c.notes.length===10;
    }`)
	page.MustElement("[data-menu=project]").MustClick()
	page.MustElement("[data-menu-panel=project] [data-action=demo]").MustClick()
	// The demo replaces the document asynchronously: the project is loaded and
	// then written to disk, and every storage state re-renders the arrangement.
	// Wait for the settled demo so the clip handle stays valid.
	waitForJSBool(t, page, `()=>{const p=synthInstance().project(),s=synthInstance().storage.state;return p.name==='Neon Sketch'&&p.loop.end===61440&&!s.loading}`)
	check("demo has audible notes", `()=>synthInstance().project().tracks.every(t=>t.clips.some(c=>c.notes.length))`)
	page.MustElement(".ss-clip").MustClick()
	check("clip opens notes and FX rack", `()=>document.querySelectorAll('.ss-note').length>0 && document.querySelectorAll('.ss-inspector [data-param]').length===8`)
	check("range sliders are drawn as knobs", `()=>{const i=[...document.querySelectorAll('.ss-inspector [data-param]')];return i.length===8&&i.every(e=>e.classList.contains('ss-ctl-native')&&e.nextElementSibling?.classList.contains('ss-ctl-knob'))}`)
	page.MustElement("[data-work-tab=sound]").MustClick()
	// Regression: the free slot is a valueless data-fx-add marker. A truthy
	// dataset check used to swallow every click, leaving the effect rack
	// unchanged. Use real pointer clicks on the visible rack and its menu.
	page.MustEval(`()=>{const i=synthInstance(),id=i.editor.selection().trackId;window.fxTrackId=id;window.fxBefore=i.project().tracks.find(t=>t.id===id).fx.inserts.length;}`)
	page.MustElement(".ss-inspector [data-fx-add]").MustClick()
	page.MustElement(".ss-popup [data-mix-fx=chorus]").MustClick()
	check("add effect appends a chorus insert to the rack", `()=>{const t=synthInstance().project().tracks.find(x=>x.id===fxTrackId),insert=t.fx.inserts.at(-1);return t.fx.inserts.length===fxBefore+1&&insert.type==='chorus'&&insert.mix===.3&&document.querySelectorAll('.ss-inspector .ss-fx-slot').length===fxBefore+1}`)
	page.MustElement(".ss-app [data-action=undo]").MustClick()
	check("add effect is one undo step", `()=>synthInstance().project().tracks.find(x=>x.id===fxTrackId).fx.inserts.length===fxBefore`)
	page.MustEval(`()=>{const s=document.querySelector('.ss-inspector [data-fx-preset]');s.value='ethereal';s.dispatchEvent(new Event('change',{bubbles:true}));}`)
	check("FX chain preset loads shimmer and pingpong inserts", `()=>{const types=synthInstance().project().tracks.find(x=>x.id===fxTrackId).fx.inserts.map(i=>i.type);return types.join(',')==='chorus,shimmer,pingpong'}`)
	page.MustElement(".ss-inspector [data-fx-move='1:-1']").MustClick()
	check("FX slot move reorders inserts cleanly", `()=>{const types=synthInstance().project().tracks.find(x=>x.id===fxTrackId).fx.inserts.map(i=>i.type);return types.join(',')==='shimmer,chorus,pingpong'}`)
	page.MustElement(".ss-app [data-action=undo]").MustClick()
	page.MustElement(".ss-app [data-action=undo]").MustClick()
	check("undo restores FX chain before preset", `()=>synthInstance().project().tracks.find(x=>x.id===fxTrackId).fx.inserts.length===fxBefore`)
	check("scope mode cycles spectrum -> scope -> mirror -> spectrum", `()=>{const c=document.querySelector('[data-analyser]');const seq=[c.dataset.scopeMode];for(let i=0;i<3;i++){c.click();seq.push(c.dataset.scopeMode);}return seq.join(',')==='spectrum,scope,mirror,spectrum'}`)
	knob := page.MustElement(".ss-inspector [data-param=tone] + .ss-ctl-knob")
	box := knob.MustShape().Box()
	cx, cy := box.X+box.Width/2, box.Y+box.Height/2
	toneBefore := page.MustEval(`()=>synthInstance().project().tracks[0].params.tone`).Num()
	dy := -60.0
	if toneBefore > 0.5 {
		dy = 60.0
	}
	page.Mouse.MustMoveTo(cx, cy)
	page.Mouse.MustDown(proto.InputMouseButtonLeft)
	page.Mouse.MustMoveTo(cx, cy+dy)
	page.Mouse.MustUp(proto.InputMouseButtonLeft)
	check("dragging a knob changes the model", `()=>Math.abs(synthInstance().project().tracks[0].params.tone-`+fmt.Sprint(toneBefore)+`)>.05`)
	check("the knob shows the new value", `()=>{const i=document.querySelector('.ss-inspector [data-param=tone]');return Math.abs(parseFloat(i.nextElementSibling.style.getPropertyValue('--ss-f'))-Number(i.value))<.02}`)
	page.MustElement("[data-action=undo]").MustClick()
	check("a knob drag is one undo step", `()=>Math.abs(synthInstance().project().tracks[0].params.tone-`+fmt.Sprint(toneBefore)+`)<.001`)
	page.MustElement("[data-work-tab=notes]").MustClick()
	page.MustEval(`()=>{window.originalTone=synthInstance().project().tracks[0].params.tone;const e=document.querySelector('[data-param=tone]');e.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));for(const v of [.2,.4,.65]){e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));}window.dispatchEvent(new PointerEvent('pointerup'));}`)
	check("parameter gesture commits", `()=>synthInstance().project().tracks[0].params.tone===.65`)
	page.MustElement("[data-action=undo]").MustClick()
	check("one undo restores whole gesture", `()=>synthInstance().project().tracks[0].params.tone===originalTone`)
	page.MustEval(`()=>{const e=document.querySelector('[data-param=tone]');e.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));e.value=.12;e.dispatchEvent(new Event('input',{bubbles:true}));window.dispatchEvent(new PointerEvent('pointercancel'));}`)
	check("cancelled gesture leaves model untouched", `()=>synthInstance().project().tracks[0].params.tone===originalTone`)
	// The master strip belongs to the project, not to a track, and it lives in
	// the transport area so the mix can be judged without opening a panel.
	page.MustElement("[data-action=master]").MustClick()
	waitForJSBool(t, page, `()=>{const p=document.querySelector('[data-master-panel]');return !!p&&!p.hidden}`)
	check("master panel opens with every control", `()=>{const p=document.querySelector('[data-master-panel]');return p.querySelectorAll('[data-master-param]').length===14&&!!p.querySelector('[data-master-select=echoSync]')&&!!p.querySelector('[data-master-param=threshold]')&&!!p.querySelector('[data-master-param=knee]')}`)
	page.MustEval(`()=>{const e=document.querySelector('[data-master-param=threshold]');e.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));e.value=-20;e.dispatchEvent(new Event('input',{bubbles:true}));window.dispatchEvent(new PointerEvent('pointerup'));}`)
	check("master gesture commits into the project", `()=>synthInstance().project().master.threshold===-20`)
	page.MustElement("[data-action=undo]").MustClick()
	check("master gesture is one undo step", `()=>synthInstance().project().master.threshold!==-20`)
	check("master volume is a hero knob with a dB readout and an LED meter", `()=>{const h=document.querySelector('.ss-master-hero'),e=h.querySelector('[data-master-param=volume]');return h.querySelector('.ss-ctl-knob').getBoundingClientRect().width>=100&&h.querySelector('output').textContent===SynthStudioCurves.format('gain',Number(e.value))&&/dB$/.test(h.querySelector('output').textContent)&&document.querySelectorAll('[data-led-meter] .ss-meter').length===2}`)
	page.MustEval(`()=>{const e=document.querySelector('[data-master-param=volume]');e.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));e.value=.4;e.dispatchEvent(new Event('input',{bubbles:true}));window.dispatchEvent(new PointerEvent('pointerup'));}`)
	check("master volume readout and project follow the knob", `()=>synthInstance().project().master.volume===.4&&document.querySelector('.ss-master-hero output').textContent===SynthStudioCurves.format('gain',.4)`)
	page.MustElement("[data-action=undo]").MustClick()
	check("master volume change is one undo step", `()=>synthInstance().project().master.volume!==.4&&document.querySelector('.ss-master-hero output').textContent===SynthStudioCurves.format('gain',synthInstance().project().master.volume)`)
	check("master EQ curve is drawn in the EQ group", `()=>{const c=document.querySelector('[data-master-panel] [data-curve=eq] .ss-curve-line');return !!c&&c.getAttribute('d').length>100&&!/NaN/.test(c.getAttribute('d'))&&!!c.closest('.ss-master-group').querySelector('[data-master-param=low]')}`)
	page.MustEval(`()=>{window.eqBefore=document.querySelector('[data-curve=eq] .ss-curve-line').getAttribute('d');const e=document.querySelector('[data-master-param=low]');e.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));e.value=e.value==='12'?'-12':'12';e.dispatchEvent(new Event('input',{bubbles:true}));}`)
	waitForJSBool(t, page, `()=>document.querySelector('[data-curve=eq] .ss-curve-line').getAttribute('d')!==eqBefore`)
	page.MustEval(`()=>window.dispatchEvent(new PointerEvent('pointerup'))`)
	page.MustElement("[data-action=undo]").MustClick()
	check("master EQ curve follows the gains and the undo", `()=>document.querySelector('[data-curve=eq] .ss-curve-line').getAttribute('d')===eqBefore`)
	if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" {
		if err := os.MkdirAll(dir, 0755); err != nil {
			t.Fatal(err)
		}
		page.MustEval(`()=>document.querySelector('[data-master-panel]').scrollIntoView({block:'start'})`)
		if err := os.WriteFile(filepath.Join(dir, "synth-master.png"), page.MustScreenshot(), 0644); err != nil {
			t.Fatal(err)
		}
	}
	page.MustEval(`()=>{const e=document.querySelector('[data-master-select=echoSync]');e.value='1/16';e.dispatchEvent(new Event('change',{bubbles:true}));}`)
	check("master sync selection commits", `()=>synthInstance().project().master.echoSync==='1/16'`)
	page.MustElement("[data-action=undo]").MustClick()
	check("master sync is one undo step", `()=>synthInstance().project().master.echoSync!=='1/16'`)
	page.MustElement("[data-action=master]").MustClick()
	waitForJSBool(t, page, `()=>{const p=document.querySelector('[data-master-panel]');return !!p&&p.hidden}`)
	page.MustEval(`()=>{const p=synthInstance().project(),t=p.tracks[2],clip=t.clips.find(clip=>clip.length===p.ppq*4);synthInstance().editor.select(t.id,clip.id);window.generatorOriginal=JSON.stringify(synthInstance().project());window.generatorClip=()=>synthInstance().project().tracks[2].clips.find(clip=>clip.length===synthInstance().project().ppq*4);}`)
	page.MustElement("[data-work-tab=performance]").MustClick()
	check("performance stage fits cleanly and keeps scroll inside panel", `()=>{
        const p=document.querySelector('.ss-performance-workbench'),sp=document.querySelector('[data-perform-panel=stage]');
        const r=sp.getBoundingClientRect(),b=document.querySelector('.ss-perform-bar').getBoundingClientRect(),f=document.querySelector('.ss-footer').getBoundingClientRect();
        return !sp.hidden && r.top>=b.bottom-1 && r.bottom<=f.top+1 && sp.scrollHeight<=sp.clientHeight+24 && [p,p.parentElement,p.closest('.ss-main'),p.closest('.ss-workspace')].every(a=>a.scrollTop===0);
    }`)
	check("chord and strum arp modes are offered", `()=>{const s=document.querySelector('[data-music=order]');return !!s?.querySelector('option[value=chord]')&&!!s?.querySelector('option[value=strum]')&&!!s?.querySelector('option[value=converge]')&&!!s?.querySelector('option[value=pinky]');}`)
	check("extended musical scales are offered", `()=>{const s=document.querySelector('[data-music=scale]');return ['dorian','phrygian','lydian','hirajoshi'].every(v=>!!s?.querySelector('option[value='+v+']'))}`)
	check("live performance effects are offered", `()=>document.querySelectorAll('[data-stage=fxFilter],[data-stage=fxRiser],[data-stage=fxStutter],[data-stage=fxTapeStop],[data-stage=fxDub],[data-stage=fxRoll]').length===6`)
	check("live performance effects are enabled", `()=>['fxFilter','fxRiser','fxStutter','fxTapeStop','fxDub','fxRoll'].every(k=>!document.querySelector('[data-stage='+k+']').disabled)`)
	page.MustEval(`()=>{document.querySelector('[data-stage=fxStutter]').click();document.querySelector('[data-stage=fxRiser]').click();document.querySelector('[data-stage=fxTapeStop]').click();document.querySelector('[data-stage=fxDub]').click();document.querySelector('[data-stage=fxRoll]').click();}`)
	check("stem export is offered", `()=>!!document.querySelector('[data-export] [value=stems]')`)
	page.MustElement("[data-perform-tab=compose]").MustClick()
	page.MustEval(`()=>{const e=document.querySelector('[data-music=generator]');e.value='arp';e.dispatchEvent(new Event('change',{bubbles:true}));}`)
	check("compose master-detail switches panel cleanly", `()=>document.querySelector('.ss-compose').dataset.activeGenerator==='arp' && getComputedStyle(document.querySelector('[data-gen-panel=arp]')).display!=='none'`)
	page.MustElement("[data-compose=generate]").MustClick()
	check("preview keeps original unchanged", `()=>JSON.stringify(synthInstance().project())===generatorOriginal&&!document.querySelector('.ss-preview').hidden`)
	page.MustElement("[data-compose=variant]").MustClick()
	page.MustElement("[data-compose=cancel]").MustClick()
	check("cancel preserves complete original", `()=>JSON.stringify(synthInstance().project())===generatorOriginal`)
	page.MustElement("[data-compose=generate]").MustClick()
	page.MustElement("[data-compose=apply]").MustClick()
	check("generator produces editable notes", `()=>generatorClip().notes.length===8`)
	page.MustElement("[data-action=undo]").MustClick()
	check("generator is one undo step", `()=>JSON.stringify(synthInstance().project())===generatorOriginal`)
	page.MustEval(`()=>{const set=(s,v)=>{const e=document.querySelector(s);e.value=v;e.dispatchEvent(new Event('change',{bubbles:true}));};set('[data-music=generator]','progression');set('[data-music=progression]','pop');set('[data-music=progression_rate]',1);}`)
	page.MustEval(`()=>document.querySelector('[data-compose=generate]').click()`)
	page.MustEval(`()=>document.querySelector('[data-compose=apply]').click()`)
	check("progression generator writes diatonic chords", `()=>{const n=generatorClip().notes;return n.length>=3&&n.length%3===0&&n.every(x=>[0,2,4,5,7,9,11].includes(((x.pitch%12)+12)%12));}`)
	page.MustElement("[data-action=undo]").MustClick()
	check("progression is one undo step", `()=>JSON.stringify(synthInstance().project())===generatorOriginal`)
	page.MustEval(`()=>{const set=(s,v)=>{const e=document.querySelector(s);e.value=v;e.dispatchEvent(new Event('change',{bubbles:true}));};set('[data-music=generator]','groove');set('[data-music=groove_transpose]',1);}`)
	page.MustEval(`()=>document.querySelector('[data-compose=generate]').click()`)
	page.MustEval(`()=>document.querySelector('[data-compose=apply]').click()`)
	check("groove lab transposes the clip", `()=>{const p=synthInstance().project(),before=JSON.parse(generatorOriginal).tracks[2].clips.find(c=>c.length===p.ppq*4).notes,after=generatorClip().notes,a=after.map(n=>n.pitch).sort((x,y)=>x-y),b=before.map(n=>n.pitch+1).sort((x,y)=>x-y);return a.length===b.length&&a.every((x,i)=>x===b[i]);}`)
	page.MustElement("[data-action=undo]").MustClick()
	check("groove lab is one undo step", `()=>JSON.stringify(synthInstance().project())===generatorOriginal`)
	page.MustElement("[data-work-tab=performance]").MustClick()
	page.MustElement("[data-perform-tab=stage]").MustClick()
	check("rapid chord changes cancel pending audition", `async()=>{
        const audio=synthInstance().audio,unlock=audio.unlock,noteOn=audio.noteOn,resolvers=[];let sounding=0;
        audio.unlock=()=>new Promise(r=>resolvers.push(r));audio.noteOn=()=>{sounding++;return()=>sounding--;};
        const pads=document.querySelectorAll('[data-chord]');
        try{
            pads[0].dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
            pads[1].dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
            for(const resolve of resolvers)resolve();await Promise.resolve();await Promise.resolve();
            const chordOnly=sounding===3;pads[1].dispatchEvent(new KeyboardEvent('keyup',{key:'Enter',bubbles:true}));return chordOnly&&sounding===0;
        }finally{audio.unlock=unlock;audio.noteOn=noteOn;}
    }`)
	page.MustEval(`()=>{const p=synthInstance().project(),t=p.tracks[0];synthInstance().editor.select(t.id,t.clips[0].id);}`)
	before := page.MustEval(`()=>synthInstance().project().tracks.length`).Int()
	openLibrary()
	page.MustElement("[data-category=leads]").MustClick()
	page.MustElement("[data-library-id=lead-saw] [data-insert]").MustClick()
	check("instrument creates track", fmt.Sprintf(`()=>synthInstance().project().tracks.length===%d`, before+1))
	page.MustElement(".ss-app [data-action=undo]").MustClick()
	check("undo restores track count", fmt.Sprintf(`()=>synthInstance().project().tracks.length===%d`, before))
	page.MustElement(".ss-app [data-action=redo]").MustClick()
	check("redo restores instrument", fmt.Sprintf(`()=>synthInstance().project().tracks.length===%d`, before+1))
	closeLibrary()
	// The programmable synthesizer: design the selected track's sound, save it
	// as a browser-local synth and see it applied as the track instrument. The
	// prompt seam of the fixture answers the name dialog with "Browser song".
	page.MustEval(`()=>{const p=synthInstance().project(),t=p.tracks.find(track=>track.instrument!=='drums-kit'&&track.instrument!=='gm-drums'&&!track.instrument.startsWith('drum-')&&track.clips.length);if(document.querySelector('.ss-sound-workbench').hidden)document.querySelector('[data-work-tab=sound]').click();synthInstance().editor.select(t.id,t.clips[0].id);window.designTrackId=t.id;window.designInstrument=t.instrument;window.designWave=(SynthStudioPresets.get(t.instrument).patch||{}).wave||'sawtooth';}`)
	page.MustElement(".ss-inspector [data-action=design]").MustClick()
	check("designer opens the full parameter surface", `()=>document.querySelectorAll('.ss-designer [data-designer-param]').length>=30&&document.querySelectorAll('.ss-designer-group').length===7&&!SynthStudioPresets.presets.some(p=>p.id==='user-preview')`)
	check("designer filter curve is drawn and follows type and cutoff", `()=>new Promise(r=>{const g=()=>document.querySelector('[data-designer] [data-curve=filter] .ss-curve-line').getAttribute('d'),before=g(),t=document.querySelector('[data-designer-param=filterType]');t.value='highpass';t.dispatchEvent(new Event('input',{bubbles:true}));requestAnimationFrame(()=>requestAnimationFrame(()=>{const after=g();const m=document.querySelector('[data-curve=filter] .ss-curve-marker'),x1=m.getAttribute('x1');const c=document.querySelector('[data-designer-param=cutoff]');c.value=.2;c.dispatchEvent(new Event('input',{bubbles:true}));requestAnimationFrame(()=>requestAnimationFrame(()=>r(before.length>100&&after!==before&&m.getAttribute('x1')!==x1&&!/NaN/.test(g()))));}));})`)
	check("designer envelope is four vertical faders with a shape preview", `()=>['attack','decay','sustain','release'].every(k=>{const e=document.querySelector('[data-designer-param='+k+']');return e.dataset.ssCtl==='vfader'&&e.nextElementSibling?.classList.contains('ss-ctl-vfader')&&e.nextElementSibling.getBoundingClientRect().height>=100})&&document.querySelector('[data-designer] [data-curve=adsr] .ss-curve-line').getAttribute('d').length>20`)
	page.MustEval(`()=>{document.querySelector('[data-designer-param=sustain] + .ss-ctl-vfader').scrollIntoView({block:'center'});window.vfLog={input:0,change:0,project:JSON.stringify(synthInstance().project()),shape:document.querySelector('[data-curve=adsr] .ss-curve-line').getAttribute('d'),start:Number(document.querySelector('[data-designer-param=sustain]').value)};const e=document.querySelector('[data-designer-param=sustain]');e.addEventListener('input',()=>vfLog.input++);e.addEventListener('change',()=>vfLog.change++);}`)
	vf := page.MustElement("[data-designer-param=sustain] + .ss-ctl-vfader").MustShape().Box()
	vx, vy := vf.X+vf.Width/2, vf.Y+vf.Height/2
	vdy := -30.0
	if page.MustEval(`()=>vfLog.start`).Num() > 0.6 {
		vdy = 30.0
	}
	page.Mouse.MustMoveTo(vx, vy)
	page.Mouse.MustDown(proto.InputMouseButtonLeft)
	page.Mouse.MustMoveTo(vx, vy+vdy/2)
	page.Mouse.MustMoveTo(vx, vy+vdy)
	page.Mouse.MustUp(proto.InputMouseButtonLeft)
	check("dragging a vertical fader moves the draft value, one change per drag", `()=>{const e=document.querySelector('[data-designer-param=sustain]');return Math.abs(Number(e.value)-vfLog.start)>.05&&vfLog.input>=2&&vfLog.change===1&&Math.abs(parseFloat(e.nextElementSibling.style.getPropertyValue("--ss-f"))-Number(e.value)/1.2)<.02&&document.querySelector('[data-curve=adsr] .ss-curve-line').getAttribute('d')!==vfLog.shape}`)
	check("the designer draft is not a project undo step", `()=>JSON.stringify(synthInstance().project())===vfLog.project`)
	page.MustEval(`()=>document.querySelector('[data-designer-param=sustain] + .ss-ctl-vfader').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))`)
	check("double click brings a vertical fader back to the opened instrument", `()=>Number(document.querySelector('[data-designer-param=sustain]').value)===vfLog.start`)
	page.MustEval(`()=>{window.relBefore=Number(document.querySelector("[data-designer-param=release]").value)}`)
	if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" {
		if err := os.WriteFile(filepath.Join(dir, "synth-designer.png"), page.MustScreenshot(), 0644); err != nil {
			t.Fatal(err)
		}
		page.MustEval(`()=>document.querySelector('[data-curve=filter]').scrollIntoView({block:'start'})`)
		if err := os.WriteFile(filepath.Join(dir, "synth-designer-filter.png"), page.MustScreenshot(), 0644); err != nil {
			t.Fatal(err)
		}
		page.MustEval(`()=>document.querySelector('[data-designer-param=sustain] + .ss-ctl-vfader').scrollIntoView({block:'center'})`)
	}
	page.MustElement("[data-designer-param=release]").MustFocus()
	for _, kind := range []proto.InputDispatchKeyEventType{proto.InputDispatchKeyEventTypeKeyDown, proto.InputDispatchKeyEventTypeKeyUp} {
		if err := (proto.InputDispatchKeyEvent{Type: kind, Key: "ArrowUp", Code: "ArrowUp", WindowsVirtualKeyCode: 38}).Call(page); err != nil {
			t.Fatal(err)
		}
	}
	check("arrow keys move a vertical fader", `()=>Number(document.querySelector("[data-designer-param=release]").value)>relBefore`)
	check("the mouse wheel moves the focused vertical fader", `()=>{const e=document.querySelector('[data-designer-param=release]'),before=Number(e.value);e.focus();e.nextElementSibling.dispatchEvent(new WheelEvent('wheel',{deltaY:-100,bubbles:true,cancelable:true}));return Number(e.value)>before}`)
	page.MustElement("[data-designer-action=mutate]").MustClick()
	check("designer mutate updates draft without creating project undo", `()=>!!SynthStudioPresets.get('user-preview')&&JSON.stringify(synthInstance().project())===vfLog.project`)
	page.MustElement("[data-designer-action=randomize]").MustClick()
	check("designer randomize generates a fresh valid patch draft", `()=>!!SynthStudioPresets.get('user-preview')&&Number.isFinite(SynthStudioPresets.get('user-preview').patch.cutoff)`)
	page.MustElement("[data-designer-action=reset]").MustClick()
	page.MustEval(`()=>{const e=document.querySelector('[data-designer-param=level]');e.value=1.5;e.dispatchEvent(new Event('input',{bubbles:true}));}`)
	check("parameter change drives the preview instrument", `()=>SynthStudioPresets.get('user-preview')&&SynthStudioPresets.get('user-preview').patch.level===1.5`)
	page.MustElement("[data-designer-action=saveAs]").MustClick()
	waitForJSBool(t, page, `()=>synthInstance().project().tracks.find(t=>t.id===designTrackId).instrument.startsWith('user-')`)
	check("saved synth becomes the track instrument", `()=>{const t=synthInstance().project().tracks.find(t=>t.id===designTrackId);return SynthStudioPresets.get(t.instrument).patch.level===1.5}`)
	check("saved synth is browser-local and listed", `()=>localStorage.getItem('aurago:synth-studio:patches:1').includes('Browser song')&&document.querySelector('[data-footer-count]').textContent.startsWith('121 Synths')&&!!document.querySelector('[data-category=user]')`)
	check("designer switches to update mode", `()=>{const name=document.querySelector('[data-designer-name]');return !!name&&name.value==='Browser song'&&!!document.querySelector('[data-designer-action=save]')}`)
	page.MustElement(".ss-app [data-action=undo]").MustClick()
	check("applying the synth is one undo step", `()=>synthInstance().project().tracks.find(t=>t.id===designTrackId).instrument===designInstrument`)
	page.MustElement(".ss-app [data-action=redo]").MustClick()
	waitForJSBool(t, page, `()=>synthInstance().project().tracks.find(t=>t.id===designTrackId)?.instrument.startsWith('user-')`)
	check("the sound panel keeps its channel strip beside the synth", `()=>!!document.querySelector('[data-designer]')&&document.querySelectorAll('.ss-inspector [data-param]').length===8`)
	// A user synth is a first-class instrument: it can be inserted from the
	// library like a factory patch, and the pencil opens its saved draft again.
	openLibrary()
	page.MustElement("[data-category=user]").MustClick()
	userID := page.MustEval(`()=>SynthStudioPresets.presets.find(p=>p.category==='user').id`).Str()
	tracksBeforeUser := page.MustEval(`()=>synthInstance().project().tracks.length`).Int()
	// The category click re-renders the library list; wait for the user row before clicking its insert button.
	waitForJSBool(t, page, fmt.Sprintf(`()=>!!document.querySelector('[data-library-id=%q] [data-insert]')`, userID))
	page.MustEval(fmt.Sprintf(`()=>{document.querySelector('[data-library-id=%q] [data-insert]').click();}`, userID))
	waitForJSBool(t, page, fmt.Sprintf(`()=>synthInstance().project().tracks.length===%d`, tracksBeforeUser+1))
	check("user synth inserts as an instrument", fmt.Sprintf(`()=>synthInstance().project().tracks.at(-1).instrument===%q`, userID))
	page.MustElement(".ss-app [data-action=undo]").MustClick()
	waitForJSBool(t, page, fmt.Sprintf(`()=>synthInstance().project().tracks.length===%d`, tracksBeforeUser))
	check("insert undo removes only the user-synth track", fmt.Sprintf(`()=>synthInstance().project().tracks.filter(t=>t.instrument===%q).length===1`, userID))
	openLibrary()
	page.MustElement("[data-library-id=" + userID + "] [data-edit-patch]").MustClick()
	check("library pencil reopens the saved synth", `()=>!!document.querySelector('[data-designer]')&&document.querySelector('[data-designer-name]').value==='Browser song'&&document.querySelector('[data-designer-param=wave]').value===designWave`)
	check("every synth section is in view without folding", `()=>[...document.querySelectorAll('[data-designer] .ss-designer-group')].filter(g=>g.getBoundingClientRect().height>60).length===7`)
	closeLibrary()
	page.MustElement("[data-work-tab=notes]").MustClick()
	// The track menu removes a track from the timeline. Reaching the delete
	// button at the bottom of the sound panel is not a way to delete a track.
	page.MustEval(`()=>{document.querySelectorAll('[data-track-menu]')[1].click();}`)
	check("track menu offers the track actions", `()=>{const m=document.querySelector('.ss-track-menu');return !!m&&!!m.querySelector('[data-track-menu-action=delete]')&&!!m.querySelector('[data-track-menu-action=duplicate]');}`)
	menuTracks := page.MustEval(`()=>synthInstance().project().tracks.length`).Int()
	page.MustElement(".ss-track-menu [data-track-menu-action=delete]").MustClick()
	waitForJSBool(t, page, fmt.Sprintf(`()=>synthInstance().project().tracks.length===%d`, menuTracks-1))
	check("track menu deletes the track", fmt.Sprintf(`()=>synthInstance().project().tracks.length===%d`, menuTracks-1))
	check("deleted track leaves a valid selection", `()=>{const p=synthInstance().project(),id=synthInstance().editor.selection().trackId;return !id||p.tracks.some(t=>t.id===id);}`)
	page.MustElement(".ss-app [data-action=undo]").MustClick()
	check("undo restores the deleted track", fmt.Sprintf(`()=>synthInstance().project().tracks.length===%d`, menuTracks))
	// Exercise the actual custom drag/drop payload through the arrangement listener.
	page.MustEval(`()=>{const d=new DataTransfer();d.setData('application/x-aurago-synth',JSON.stringify({type:'pattern',id:SynthStudioModel.patterns.find(p=>p.category==='leads').id}));document.querySelector('[data-empty-drop]').dispatchEvent(new DragEvent('drop',{dataTransfer:d,bubbles:true,cancelable:true}));}`)
	check("pattern drop creates notes", `()=>synthInstance().project().tracks.at(-1).clips[0].notes.length>0`)
	page.MustEval(`async()=>{await synthInstance().storage.save();}`)
	check("project saved through API", `()=>synthFiles.size===1 && [...synthFiles.values()][0].content.includes('"version":3') && !synthInstance().storage.state.dirty`)
	page.MustEval(`()=>{synthFailWrite=true;document.querySelector('[data-tempo]').value='135';document.querySelector('[data-tempo]').dispatchEvent(new Event('change',{bubbles:true}));}`)
	page.MustEval(`async()=>{try{await synthInstance().storage.save()}catch{}}`)
	check("failed save preserves project", `()=>synthInstance().storage.state.dirty && synthInstance().project().tempo===135`)
	page.MustEval(`async()=>{synthFailWrite=false;await synthInstance().storage.save();}`)
	page.MustElement(".ss-app [data-action=play]").MustClick()
	waitForJSBool(t, page, `()=>document.querySelector('[data-position]').textContent!=='001.1.1'`)
	page.MustElement(".ss-app [data-action=stop]").MustClick()
	check("stop resets transport", `()=>document.querySelector('[data-position]').textContent==='001.1.1'`)
	// Record through the real window keyboard listeners and shared audio clock.
	page.MustEval(`()=>{const c=document.querySelector('[data-count-in]');c.checked=false;c.dispatchEvent(new Event('change',{bubbles:true}));}`)
	page.MustElement(".ss-app [data-action=record]").MustClick()
	waitForJSBool(t, page, `()=>document.querySelector('[data-action=record]').getAttribute('aria-pressed')==='true'`)
	page.MustEval(`()=>document.querySelector('.ss-app').dispatchEvent(new KeyboardEvent('keydown',{key:'a',bubbles:true}))`)
	waitForJSBool(t, page, `()=>document.querySelector('[data-position]').textContent!=='001.1.1'`)
	page.MustEval(`()=>window.dispatchEvent(new KeyboardEvent('keyup',{key:'a'}))`)
	page.MustElement(".ss-app [data-action=stop]").MustClick()
	check("keyboard recording commits timed notes", `()=>{const n=synthInstance().project().tracks.at(-1).clips.at(-1).notes;return n.length===1&&n[0].pitch===60&&n[0].duration>=120&&n[0].duration<1920;}`)
	page.MustEval(`async()=>{await synthInstance().storage.save();}`)

	page.MustElement("[data-work-tab=performance]").MustClick()
	page.MustEval(`()=>{const set=(s,v)=>{const e=document.querySelector(s);e.value=v;e.dispatchEvent(new Event('change',{bubbles:true}));};set('[data-tempo]',240);set('[data-loop-start]',1);set('[data-loop-end]',2);}`)
	page.MustElement("[data-stage=sceneCreate]").MustClick()
	// The demo ships two scenes, the two new ones follow them.
	waitForJSBool(t, page, `()=>synthInstance().project().scenes.length===3`)
	page.MustEval(`()=>{const set=(s,v)=>{const e=document.querySelector(s);e.value=v;e.dispatchEvent(new Event('change',{bubbles:true}));};set('[data-loop-end]',3);set('[data-loop-start]',2);}`)
	page.MustElement("[data-stage=sceneCreate]").MustClick()
	waitForJSBool(t, page, `()=>synthInstance().project().scenes.length===4`)
	page.MustElement("[data-scene]").MustClick()
	waitForJSBool(t, page, `()=>document.querySelectorAll('.ss-scene-pads .active').length===1`)
	waitForJSBool(t, page, `()=>synthInstance().audio.elapsed()>.1`)
	page.MustEval(`()=>{document.querySelectorAll('[data-scene]')[1].click();document.querySelectorAll('[data-scene]')[0].click();}`)
	check("latest scene is visibly queued", `()=>document.querySelector('[data-scene]').classList.contains('queued')`)
	waitForJSBool(t, page, `()=>!synthInstance().audio.pendingChange()`)
	check("latest scene becomes active", `()=>document.querySelector('[data-scene]').classList.contains('active')`)
	page.MustElement("[data-action=stop]").MustClick()
	check("stop clears queued scenes", `()=>!document.querySelector('.ss-scene-pads .queued')&&!document.querySelector('.ss-scene-pads .active')`)
	page.MustEval(`()=>{const t=synthInstance().project().tracks[1];synthInstance().editor.select(t.id,t.clips[0].id);window.beforeTake=JSON.stringify(synthInstance().project());window.sourcePath=synthInstance().storage.state.path;}`)
	page.MustElement("[data-stage=takeRecord]").MustClick()
	waitForJSBool(t, page, `()=>synthInstance().stage.active()&&synthInstance().audio.running()`)
	page.MustEval(`async()=>{const e=document.querySelector('[data-macro=tone]');e.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0}));e.value=.2;e.dispatchEvent(new Event('input',{bubbles:true}));await new Promise(r=>setTimeout(r,100));e.value=.8;e.dispatchEvent(new Event('input',{bubbles:true}));window.dispatchEvent(new PointerEvent('pointerup'));}`)
	page.MustEval(`()=>document.querySelectorAll('[data-scene]')[0].click()`)
	waitForJSBool(t, page, `()=>!synthInstance().audio.pendingChange()`)
	page.MustElement("[data-stage=takeStop]").MustClick()
	page.MustEval(`async()=>await synthInstance().stage.guard()`)
	check("stopping a take restores editing", `()=>!document.querySelector('[data-tempo]').disabled&&!document.querySelector('[data-compose=generate]').disabled`)
	check("take preserves original and records automation", `()=>{const p=synthInstance().stage.readyTake();return JSON.stringify(synthInstance().project())===beforeTake&&p&&!p.loop.enabled&&p.tracks[1].automation.some(v=>v.parameter==='tone'&&v.value===.8);}`)
	page.MustEval(`async()=>{
        const p=synthInstance().stage.readyTake(),key=location.origin+':synth-studio:take:recovery-test';
        await OfficeSession.draft('put',key,{id:'recovery-take',content:JSON.stringify(p)},'synth-studio');
        window.recoveryHost=document.createElement('div');document.body.append(recoveryHost);window.recoveryLife=new AbortController();
        let ready;const loaded=new Promise(r=>ready=r);
        window.recoveredStage=SynthStudioStage.create(recoveryHost,{tr:k=>k,esc:s=>s,signal:recoveryLife.signal,audio:{meter:()=>0},project:()=>SynthStudioModel.create('Source'),track:()=>null,editable:()=>true,canPlay:()=>true,playing:()=>false,cursor:()=>0,whenReady:()=>loaded,confirm:async()=>true,sessionKey:'recovery-test',transport:recoveryHost,fail:e=>fixtureErrors.push(String(e))});
        recoveredStage.stop();ready();
    }`)
	waitForJSBool(t, page, `()=>!!recoveredStage.readyTake()`)
	check("take recovery waits for project loading", `()=>recoveredStage.readyTake().tracks.length===synthInstance().stage.readyTake().tracks.length`)
	page.MustEval(`()=>{recoveryLife.abort();recoveryHost.remove();}`)
	page.MustElement("[data-stage=takeAdopt]").MustClick()
	waitForJSBool(t, page, `()=>!synthInstance().stage.readyTake()`)
	check("take becomes a distinct unsaved project", `()=>synthInstance().storage.state.path===''&&synthInstance().storage.state.dirty&&synthInstance().project().scenes.length===0&&JSON.stringify(JSON.parse(synthFiles.get(sourcePath).content))===beforeTake`)
	page.MustEval(`()=>{const t=synthInstance().project().tracks[1];synthInstance().editor.select(t.id,t.clips[0].id);window.beforePointEdit=JSON.stringify(synthInstance().project());document.querySelector('.ss-automation-editor').open=true;const e=document.querySelector('[data-automation-value]');e.value='.33';document.querySelector('[data-stage=automationApply]').click();}`)
	check("take automation remains editable", `()=>synthInstance().project().tracks[1].automation.find(p=>p.parameter==='tone').value===.33`)
	page.MustElement("[data-action=undo]").MustClick()
	check("automation edit is one undo step", `()=>JSON.stringify(synthInstance().project())===beforePointEdit`)
	if err := (proto.EmulationSetEmulatedMedia{Features: []*proto.EmulationMediaFeature{{Name: "prefers-reduced-motion", Value: "reduce"}}}).Call(page); err != nil {
		t.Fatal(err)
	}
	for _, theme := range []string{"standard", "fruity"} {
		for _, mode := range []string{"dark", "light"} {
			for _, width := range []int{1280, 760, 420} {
				page.MustEval(`(theme,mode,width)=>{document.body.dataset.theme=theme;document.body.dataset.fruityMode=mode;document.body.dataset.mode=mode;document.body.dataset.scheme=mode;for(const [k,v] of [['--vd-text','#202731'],['--vd-theme-muted','#505c69']]){if(mode==='light')document.body.style.setProperty(k,v);else document.body.style.removeProperty(k);}const w=document.querySelector('[data-app-id="synth-studio"]');w.classList.remove('maximized');w.style.width=width+'px';w.style.height='800px';w.style.left='8px';w.style.top='8px';}`, theme, mode, width)
				page.MustElement("[data-work-tab=notes]").MustClick()
				page.MustEval(`()=>document.querySelector('.ss-clip').scrollIntoView({block:'nearest',inline:'nearest'})`)
				clickSynthClip(t, page)
				page.MustElement("[data-tool=select]").MustClick()
				page.MustEval(`()=>{const p=synthInstance().project();const t=p.tracks.find(track=>track.clips.some(c=>c.notes.length));if(t){const c=t.clips.find(c=>c.notes.length);synthInstance().editor.select(t.id,c.id);}synthInstance().editor.setPlayhead(0);const editor=document.querySelector('[data-note-editor]');window.beforeNoteEdit=JSON.stringify(synthInstance().project());editor.dispatchEvent(new KeyboardEvent('keydown',{key:'a',ctrlKey:true,bubbles:true}));document.querySelector('[data-copy-notes]').click();}`)
				page.MustElement("[data-paste-notes]").MustClick()
				check("copy/paste remains usable at this width", `()=>JSON.stringify(synthInstance().project())!==beforeNoteEdit`)
				page.MustElement("[data-action=undo]").MustClick()
				check("note edit restores the whole project", `()=>JSON.stringify(synthInstance().project())===beforeNoteEdit`)
				page.MustElement("[data-work-tab=performance]").MustClick()
				page.MustElement("[data-perform-tab=stage]").MustClick()
				check("performance stage stays inside workbench", `()=>{
                    const p=document.querySelector('.ss-performance-workbench'),sp=document.querySelector('[data-perform-panel=stage]'),r=sp.getBoundingClientRect(),footer=document.querySelector('.ss-footer').getBoundingClientRect();
                    const cards=[...sp.children];
                    return !sp.hidden&&r.top>=document.querySelector('.ss-perform-bar').getBoundingClientRect().bottom-1&&r.bottom<=footer.top+1&&cards.some(e=>{const c=e.getBoundingClientRect();return c.bottom>r.top&&c.top<r.bottom})&&[p,p.parentElement,p.closest('.ss-main'),p.closest('.ss-workspace')].every(e=>e.scrollTop===0);
                }`)
				check("performance pads have touch targets", `()=>[...document.querySelectorAll('.ss-scene-pads button,.ss-chord-pads button')].every(e=>{const r=e.getBoundingClientRect();return r.width>=44&&r.height>=44})`)
				page.MustElement("[data-perform-tab=compose]").MustClick()
				page.MustEval(`()=>{document.querySelector('.ss-compose [data-compose=generate]').focus()}`)
				check("compose workbench stays inside container", `()=>{
                    const p=document.querySelector('.ss-performance-workbench'),cp=document.querySelector('[data-perform-panel=compose]'),r=cp.getBoundingClientRect(),footer=document.querySelector('.ss-footer').getBoundingClientRect();
                    return !cp.hidden&&r.top>=document.querySelector('.ss-perform-bar').getBoundingClientRect().bottom-1&&r.bottom<=footer.top+1&&[p,p.parentElement,p.closest('.ss-main'),p.closest('.ss-workspace')].every(e=>e.scrollTop===0);
                }`)
				page.MustElement("[data-perform-tab=stage]").MustClick()
				t.Log(theme, mode, width, page.MustEval(`()=>{const a=document.querySelector('.ss-app'),r=a.getBoundingClientRect(),f=document.querySelector('.ss-footer').getBoundingClientRect();return JSON.stringify({width:a.clientWidth,scrollWidth:a.scrollWidth,bottom:r.bottom,footerBottom:f.bottom,arrange:document.querySelector('.ss-arrangement').clientHeight})}`).Str())
				if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" {
					if err := os.MkdirAll(dir, 0755); err != nil {
						t.Fatal(err)
					}
					if err := os.WriteFile(filepath.Join(dir, fmt.Sprintf("synth-%s-%s-%d.png", theme, mode, width)), page.MustScreenshot(), 0644); err != nil {
						t.Fatal(err)
					}
					if width == 1280 {
						page.MustElement("[data-perform-tab=compose]").MustClick()
						if err := os.WriteFile(filepath.Join(dir, fmt.Sprintf("synth-perform-compose-%s-%s-%d.png", theme, mode, width)), page.MustScreenshot(), 0644); err != nil {
							t.Fatal(err)
						}
						page.MustElement("[data-perform-tab=stage]").MustClick()
						page.MustEval(`()=>{const sp=document.querySelector('[data-perform-panel=stage]');sp.scrollTop=0;const pads=document.querySelector('.ss-scene-pads');window.padsMarkup=pads.innerHTML;const states=['active','queued','stopped is-selected','stopped'];pads.innerHTML=Array.from({length:8},(_,i)=>i<4?'<button type="button" data-scene="x'+i+'" class="'+states[i]+'" style="--ss-scene-color:var(--ss-color-'+i+')" aria-pressed="'+(i===0)+'"><strong>Scene '+(i+1)+'</strong><span>'+states[i].split(' ')[0]+'</span></button>':'<button type="button" disabled class="stopped" style="--ss-scene-color:var(--ss-color-'+(i%6)+')"><strong>—</strong><span>stopped</span></button>').join('')}`)
						if err := os.WriteFile(filepath.Join(dir, fmt.Sprintf("synth-perform-pads-%s-%s-%d.png", theme, mode, width)), page.MustScreenshot(), 0644); err != nil {
							t.Fatal(err)
						}
						page.MustEval(`()=>{document.querySelector('.ss-scene-pads').innerHTML=window.padsMarkup;document.querySelector('[data-perform-panel=stage]').scrollTop=0}`)
					}
				}
				check("responsive bounds", `()=>{const a=document.querySelector('.ss-app'),r=a.getBoundingClientRect(),f=document.querySelector('.ss-footer').getBoundingClientRect();return a.scrollWidth<=a.clientWidth+1 && f.bottom<=r.bottom+1 && document.querySelector('.ss-performance-workbench').clientHeight>=100;}`)
				page.MustElement("[data-work-tab=strudel]").MustClick()
				check("Strudel editor stays inside the workbench", `()=>{const el=document.querySelector('[data-strudel-code]'),p=el.closest('section'),r=p.getBoundingClientRect();return !p.hidden&&el.clientWidth>120&&r.right<=document.querySelector('.ss-app').getBoundingClientRect().right+1&&p.scrollWidth<=p.clientWidth+1;}`)
				if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" {
					if err := os.WriteFile(filepath.Join(dir, fmt.Sprintf("synth-strudel-%s-%s-%d.png", theme, mode, width)), page.MustScreenshot(), 0644); err != nil {
						t.Fatal(err)
					}
				}
				page.MustElement("[data-work-tab=performance]").MustClick()
			}
		}
	}
	page.MustEval(`()=>{const w=document.querySelector('[data-app-id="synth-studio"]');w.classList.remove('maximized');w.style.width='1380px';w.style.height='800px';w.style.left='8px';w.style.top='8px';}`)
	// Modes & cockpit UX checks
	page.MustElement("[data-work-tab=notes]").MustClick()
	check("compact 2-bar top chrome leaves vertical room", `()=>{const h=document.querySelector('.ss-header').getBoundingClientRect().height,tr=document.querySelector('.ss-transport').getBoundingClientRect().height;return h+tr<=115;}`)
	check("arrange shows the arrangement", `()=>document.querySelector('.ss-app').dataset.mode==='arrange'&&getComputedStyle(document.querySelector('.ss-arrangement')).display!=='none'`)
	page.MustElement("[data-action=quickStrip]").MustClick()
	check("quick sound opens in the dock without duplicating inspector params", `()=>document.querySelector('[data-dock-tab=sound]').getAttribute('aria-selected')==='true'&&document.querySelector('[data-quick-strip]').getBoundingClientRect().height>40&&document.querySelectorAll('.ss-inspector [data-param]').length===8`)
	page.MustElement("[data-action=quickStrip]").MustClick()
	page.MustEval(`()=>synthInstance().editor.select('','')`)
	check("note editor hides without a clip", `()=>document.querySelector('.ss-note-editor').hidden`)
	page.MustEval(`()=>{const p=synthInstance().project(),t=p.tracks.find(x=>x.instrument!=='drums-kit'&&x.instrument!=='gm-drums'&&!String(x.instrument||'').startsWith('drum-')&&x.clips.some(c=>!c.audio))||p.tracks[0];synthInstance().editor.select(t.id,t.clips[0].id)}`)
	check("note editor opens with a clip", `()=>!document.querySelector('.ss-note-editor').hidden`)
	if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" {
		if err := os.WriteFile(filepath.Join(dir, "synth-arrange.png"), page.MustScreenshot(), 0644); err != nil {
			t.Fatal(err)
		}
	}
	page.MustElement("[data-scale-fold]").MustClick()
	check("scale fold filters piano roll keys", `()=>document.querySelectorAll('.ss-keys button').length < 128`)
	page.MustElement("[data-scale-fold]").MustClick()
	page.MustElement("[data-editor-expand]").MustClick()
	check("expand editor enlarges piano roll", `()=>document.querySelector('.ss-app').classList.contains('ss-note-expanded')`)
	page.MustElement("[data-editor-expand]").MustClick()
	page.MustElement("[data-work-tab=sound]").MustClick()
	check("sound mode hides the arrangement and shows track rail and audition dock", `()=>{const a=document.querySelector('.ss-arrangement');const p=document.querySelector('.ss-sound-workbench');const d=document.querySelector('.ss-audition-dock');return getComputedStyle(a).display==='none'&&!p.hidden&&p.getBoundingClientRect().width>600&&document.querySelectorAll('.ss-rail-item').length===synthInstance().project().tracks.length&&!!d&&d.getBoundingClientRect().bottom<=document.querySelector('.ss-footer').getBoundingClientRect().top+1}`)
	if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" {
		if err := os.WriteFile(filepath.Join(dir, "synth-sound.png"), page.MustScreenshot(), 0644); err != nil {
			t.Fatal(err)
		}
	}
	page.MustElement(".ss-inspector [data-action=design]").MustClick()
	check("the synth shows three FM operators and the pinned piano", `()=>!!document.querySelector('.ss-designer') && document.querySelectorAll('.ss-designer [data-fm-op]').length===3 && getComputedStyle(document.querySelector('.ss-audition-dock')).display!=='none'`)
	if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" {
		if err := os.WriteFile(filepath.Join(dir, "synth-designer.png"), page.MustScreenshot(), 0644); err != nil {
			t.Fatal(err)
		}
	}
	page.MustElement("[data-work-tab=strudel]").MustClick()
	check("strudel hides global transport and toggles snippet reference", `()=>{const tr=document.querySelector('.ss-transport');return getComputedStyle(tr).display==='none'&&document.querySelectorAll('.ss-strudel-workbench output').length===1}`)
	page.MustElement("[data-strudel-ref-toggle]").MustClick()
	check("strudel reference opens with snippets", `()=>!document.querySelector('.ss-strudel-ref').hidden && document.querySelectorAll('[data-strudel-snippet]').length>6`)
	page.MustElement("[data-strudel-ref-toggle]").MustClick()
	page.MustElement("[data-work-tab=mix]").MustClick()
	check("mixer opens track strips alongside docked master panel", `()=>!document.querySelector('[data-master-panel]').hidden&&document.querySelector('[data-master-panel]').classList.contains('is-docked')&&document.querySelectorAll('[data-master-panel] [data-master-param]').length===14&&document.querySelectorAll('.ss-mix-strip').length===synthInstance().project().tracks.length`)
	if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" {
		if err := os.WriteFile(filepath.Join(dir, "synth-mix.png"), page.MustScreenshot(), 0644); err != nil {
			t.Fatal(err)
		}
	}
	page.MustElement("[data-work-tab=notes]").MustClick()
	check("leaving the mixer closes what it opened", `()=>document.querySelector('[data-master-panel]').hidden`)
	check("mode is remembered", `()=>JSON.parse(localStorage.getItem('aurago:synth-studio:view:2')).panel==='notes'`)
	// RB-338: the real wasm engine runs in a Worker; Focus View default + Full Rack toggle, a step edit and Send to Arrange.
	for _, asset := range []string{"/js/vendor/rb338/rb338-engine.wasm", "/js/vendor/rb338/Standard.rbm"} {
		resp, err := http.Get(srv.URL + asset)
		if err != nil {
			t.Fatal(err)
		}
		size := resp.ContentLength
		_ = resp.Body.Close()
		if resp.StatusCode != http.StatusOK || size == 0 {
			t.Fatalf("%s is not served: status %d, length %d", asset, resp.StatusCode, size)
		}
	}
	page.MustEval(`()=> {
		const host = SynthStudioRB338Host, live = host.live;
		host.live = opts => {
			host.live = live;
			const engine = live(opts);
			window.rbContext = engine.context;
			return engine;
		};
	}`)
	page.MustElement("[data-work-tab=rb338]").MustClick()
	waitForJSBool(t, page, `()=>!!document.querySelector('.ss-rb338-workbench[data-rb-ready]')||document.querySelector('.ss-rb338-workbench')?.dataset.rbState==='error'`)
	check("RB-338 engine is ready", `()=>fixtureErrors.length===0&&!!document.querySelector('.ss-rb338-workbench[data-rb-ready]')`)
	page.MustEval(`()=>{const w=document.querySelector('[data-app-id="synth-studio"]');w.classList.remove('maximized');w.style.width='1380px';w.style.height='800px';w.style.left='8px';w.style.top='8px';}`)
	check("RB-338 opens in Focus View with 4 live mixer channels visible", `()=>{const wb=document.querySelector('.ss-rb338-workbench');return wb.dataset.rbLayout==='focus'&&[...wb.querySelectorAll('.ss-rb-channel')].every(c=>getComputedStyle(c).display!=='none')}`)
	check("RB-338 LOOP key stays on the loop display row at 1380px", `()=>{const k=document.querySelector('.ss-rb338-workbench [data-rb="transport.loop"]').getBoundingClientRect(),d=document.querySelector('.ss-rb338-workbench [data-rb-out="transport.loop_end"]').getBoundingClientRect(),p=document.querySelector('.ss-rb338-workbench .ss-rb-transport').getBoundingClientRect();return Math.abs(k.bottom-d.bottom)<14&&k.right<=p.right+1&&k.left>=p.left}`)
	rbCounts := page.MustEval(`()=>{const q=s=>document.querySelectorAll('.ss-rb338-workbench '+s).length;return {d303:[...document.querySelectorAll('.ss-rb338-workbench .ss-rb-row[data-kind="303"]')].map(r=>r.querySelectorAll('.ss-rb-d303 [data-rb]').length),d303inputs:[...document.querySelectorAll('.ss-rb338-workbench .ss-rb-row[data-kind="303"]')].map(r=>r.querySelectorAll('.ss-rb-d303 input[data-rb], .ss-rb-d303 button[data-rb], .ss-rb-d303 [role=group][data-rb]').length),d808:q('.ss-rb-row[data-kind="808"] .ss-rb-device [data-rb]'),d909:q('.ss-rb-row[data-kind="909"] .ss-rb-device [data-rb]'),flam:q('[data-rb="tr909.flam"]'),faders:q('input[type=range][data-ss-kind=vfader][data-rb$=".level"]'),masterFader:q('input[type=range][data-rb="master.fader"]'),pcf:q('input[type=range][data-rb^="pcf."]')}}`)
	if got := rbCounts.JSON("", ""); got != `{"d303":[7,7],"d303inputs":[7,7],"d808":27,"d909":28,"faders":4,"flam":1,"masterFader":1,"pcf":4}` {
		t.Fatalf("RB-338 rack controls: %s", got)
	}
	page.MustElement(".ss-rb338-workbench [data-rb-fxtab='delay']").MustClick()
	check("RB-338 FX tabs switch active effect panel", `()=>document.querySelector('.ss-rb338-workbench').dataset.rbFxtab==='delay' && getComputedStyle(document.querySelector('.ss-rb338-workbench [data-fx-panel=delay]')).display!=='none' && getComputedStyle(document.querySelector('.ss-rb338-workbench [data-fx-panel=pcf]')).display==='none'`)
	page.MustElement(".ss-rb338-workbench .ss-rb-focus-tab[data-rb-focus='3']").MustClick()
	waitForJSBool(t, page, `()=>document.querySelector('.ss-rb338-workbench .ss-rb-row[data-row="3"]').classList.contains('is-focus')`)
	if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" {
		if err := os.WriteFile(filepath.Join(dir, "synth-rb338-focus.png"), page.MustScreenshot(), 0644); err != nil {
			t.Fatal(err)
		}
		page.MustElement(".ss-rb338-workbench [data-rb-layout='rack']").MustClick()
		waitForJSBool(t, page, `()=>document.querySelector('.ss-rb338-workbench').dataset.rbLayout==='rack'`)
		if err := os.WriteFile(filepath.Join(dir, "synth-rb338-rack.png"), page.MustScreenshot(), 0644); err != nil {
			t.Fatal(err)
		}
		page.MustElement(".ss-rb338-workbench [data-rb-layout='focus']").MustClick()
		waitForJSBool(t, page, `()=>document.querySelector('.ss-rb338-workbench').dataset.rbLayout==='focus'`)
	}
	page.MustEval(`()=>document.querySelector('.ss-rb338-workbench [data-rb-act=step][data-row="3"][data-step="0"]')?.scrollIntoView({block:'center'})`)
	stepBefore := page.MustEval(`()=>{const b=document.querySelector('.ss-rb338-workbench [data-rb-act=step][data-row="3"][data-step="0"]');return b?b.getAttribute('aria-pressed'):'missing'}`).Str()
	page.MustElement(".ss-rb338-workbench [data-rb-act=step][data-row=\"3\"][data-step=\"0\"]").MustClick()
	waitForJSBool(t, page, `()=>document.querySelector('.ss-rb338-workbench [data-rb-act=step][data-row="3"][data-step="0"]').getAttribute('aria-pressed')!==`+fmt.Sprintf("%q", stepBefore))
	page.MustElement(".ss-rb338-workbench [data-action=rb-send-arrange]").MustClick()
	waitForJSBool(t, page, `()=>{const p=synthInstance().project(),t=p.tracks.find(x=>x.instrument==='audio'&&x.clips[0]?.audio?.kind==='rb338');return !!t||fixtureErrors.length>0}`)
	waitForJSBool(t, page, `()=>{const p=synthInstance().project(),t=p.tracks.find(x=>x.instrument==='audio'&&x.clips[0]?.audio?.kind==='rb338');const b=t&&SynthStudioRB338Host.clips.buffer(t.clips[0]);if(!b)return false;let m=0;for(let c=0;c<b.numberOfChannels;c++){const d=b.getChannelData(c);for(let i=0;i<d.length;i++)m=Math.max(m,Math.abs(d[i]))}window.rbPeak=m;return m>0}`)
	check("Send to Arrange adds a rendered RB-338 audio clip in a v4 project", `()=>fixtureErrors.length===0&&synthInstance().project().version===4&&window.rbPeak>0`)
	waitForJSBool(t, page, `()=>rbContext.state === 'suspended'`)
	check("pausing the hidden rack preserves the Arrange confirmation", `()=>document.querySelector('[data-notice]').textContent === t('synthStudio.rb_sent')`)
	rbDemos := page.MustEval(`async()=>{const l=await (await fetch('/js/desktop/apps/rb338-demos/demos.json')).json();return l[0].title}`).Str()
	page.MustElement("[data-work-tab=rb338]").MustClick()
	page.MustElement(".ss-rb338-workbench [data-action=rb-demos]").MustClick()
	page.MustElement(".ss-rb338-workbench .ss-rb-demomenu [role=menuitem]").MustClick()
	waitForJSBool(t, page, `()=>(document.querySelector('.ss-rb338-workbench [data-rb-docstate]')?.textContent||'').startsWith(`+fmt.Sprintf("%q", rbDemos)+`)`)
	check("RB-338 demo menu loads the first demo", `()=>fixtureErrors.length===0&&document.querySelector('.ss-rb338-workbench .ss-rb-demomenu').hidden`)
	// ---- Tracker ----
	// libopenmpt runs in an AudioWorklet. A note typed on the ProTracker keyboard must reach the
	// MOD model and the running engine, and the pattern must play audibly.
	for _, asset := range []string{"/js/vendor/tracker/openmpt.wasm", "/js/desktop/apps/synth-studio-tracker-worklet.js", "/js/desktop/apps/synth-studio-tracker-abi.js"} {
		resp, err := http.Get(srv.URL + asset)
		if err != nil {
			t.Fatal(err)
		}
		size := resp.ContentLength
		_ = resp.Body.Close()
		if resp.StatusCode != http.StatusOK || size == 0 {
			t.Fatalf("%s is not served: status %d, length %d", asset, resp.StatusCode, size)
		}
	}
	tkWait := func(name, js string) {
		deadline := time.Now().Add(30 * time.Second)
		for !page.MustEval(js).Bool() {
			if time.Now().After(deadline) {
				t.Fatalf("Tracker: %s timed out (state %s)", name, page.MustEval(`()=>document.querySelector('.ss-tk')?.dataset.tkState||'missing'`).Str())
			}
			time.Sleep(100 * time.Millisecond)
		}
	}
	tkKey := func(key, code string, vk int) {
		for _, typ := range []proto.InputDispatchKeyEventType{proto.InputDispatchKeyEventTypeKeyDown, proto.InputDispatchKeyEventTypeKeyUp} {
			if err := (proto.InputDispatchKeyEvent{Type: typ, Key: key, Code: code, WindowsVirtualKeyCode: vk}).Call(page); err != nil {
				t.Fatal(err)
			}
		}
	}
	check("Tracker tab is offered", `()=>!!document.querySelector('[data-work-tab=tracker]')`)
	page.MustElement("[data-work-tab=tracker]").MustClick()
	tkWait("engine boot", `()=>!!document.querySelector('.ss-tk[data-tk-ready]')||document.querySelector('.ss-tk')?.dataset.tkState==='error'`)
	check("Tracker engine is ready and the arrangement transport is hidden", `()=>fixtureErrors.length===0&&!!document.querySelector('.ss-tk[data-tk-ready]')&&document.querySelector('.ss-tk').dataset.tkView==='editor'&&[...document.querySelectorAll('.ss-transport')].every(e=>getComputedStyle(e).display==='none')`)
	page.MustEval(`async()=>{const M=SynthStudioTrackerModel,s=M.emptySong({channels:4}),pcm=new Int8Array(64);for(let i=0;i<64;i++)pcm[i]=i<32?100:-100;Object.assign(s.samples[0],{name:'square',pcm,volume:64,finetune:0,loopStart:0,loopLength:64});return await synthInstance().tracker().openBytes(M.serialize(s),'tk-browser.mod',{view:'editor'})}`)
	tkWait("editor reload", `()=>!!document.querySelector('.ss-tk[data-tk-ready]')&&synthInstance().tracker().song().samples[0].name==='square'`)
	page.MustElement(`.ss-tk [data-tk-cell][data-row="0"][data-ch="0"][data-field="note"]`).MustClick()
	tkKey("Escape", "Escape", 27)
	check("Esc switches the Tracker to edit mode", `()=>document.querySelector('.ss-tk [data-tk-action=record]').getAttribute('aria-pressed')==='true'`)
	tkKey("z", "KeyZ", 90)
	tkWait("note in the model", `()=>{const c=SynthStudioTrackerModel.decodeCell(synthInstance().tracker().song().patterns[0][0]);return c.note===13&&c.sample===1}`)
	tkWait("note in the engine", `async()=>{const l=synthInstance().tracker().live();if(!l)return false;const t=await l.patternText(0);return String(t[0][0]).startsWith('C-5')}`)
	check("the typed note shows in the grid", `()=>document.querySelector('.ss-tk [data-tk-cell][data-row="0"][data-ch="0"][data-field="note"]').textContent==='C-2'`)
	tkWait("note preview fades", `()=>document.querySelector('.ss-tk').dataset.tkPeak==='0'`)
	page.MustElement(".ss-tk [data-tk-action=play-pattern]").MustClick()
	tkWait("pattern playback starts", `()=>synthInstance().tracker().isPlaying()`)
	tkWait("audible pattern playback", `()=>document.querySelector('.ss-tk').dataset.tkPeak==='1'`)
	check("Tracker plays without errors", `()=>fixtureErrors.length===0&&synthInstance().tracker().isPlaying()`)
	page.MustElement(".ss-tk [data-tk-action=stop]").MustClick()
	tkKey("Escape", "Escape", 27)
	check("Esc leaves edit mode", `()=>document.querySelector('.ss-tk [data-tk-action=record]').getAttribute('aria-pressed')==='false'`)
	// Plan 4: the Player opens a self-built AHX (THX v0) module, HivelyTracker plays it, and the player's
	// own analyser peak proves the signal. The 72 bytes equal buildTestAhx in scripts/test-synth-studio-tracker.mjs.
	{
		plWait := func(name, cond string) {
			t.Helper()
			check(name, `async()=>{const ok=()=>{try{return !!(`+cond+`)}catch(e){return false}};const end=Date.now()+20000;while(Date.now()<end){if(ok())return true;await new Promise(r=>setTimeout(r,50))}return ok()}`)
		}
		check("the player module is in the tracker bundle", `()=>typeof SynthStudioTrackerPlayer==='object'&&typeof SynthStudioTrackerPlayer.create==='function'`)
		page.MustElement("[data-work-tab=tracker]").MustClick()
		plWait("the tracker panel is shown", `!document.querySelector('[data-tracker-panel]').hidden&&!!document.querySelector('.ss-tk')`)
		page.MustEval(`async()=>{
			const head=[84,72,88,0,0,60,128,1,0,0,4,1,1,0],pos=[1,0,0,0,0,0,0,0],trk=[100,16,0,100,16,0,100,16,0,100,16,0];
			const ins=[64,3,1,64,1,64,200,1,0,0,0,0,0,0,0,0,32,32,0,0,1,1,1,0,0,0],txt=s=>[...s].map(c=>c.charCodeAt(0)).concat([0]);
			const ahx=Uint8Array.from([...head,...pos,...trk,...ins,...txt('TK test'),...txt('saw')]);
			if(ahx.length!==72)throw new Error('AHX fixture is '+ahx.length+' bytes');
			await synthInstance().tracker().openBytes(ahx,'tk-test.ahx',{view:'player'});
		}`)
		plWait("the player opens the AHX module with the hvl engine", `document.querySelector('.ss-tk-player').dataset.tkPlState==='ready'&&document.querySelector('.ss-tk-player').dataset.tkPlEngine==='hvl'`)
		check("the info panel shows the AHX module", `()=>{const p=document.querySelector('.ss-tk-player'),q=k=>p.querySelector('[data-tk-pl-info='+k+']').textContent;return document.querySelector('.ss-tk').dataset.tkView==='player'&&q('engine')==='hvl'&&q('title')==='TK test'&&q('channels')==='4'&&q('duration')==='--:--'&&[...p.querySelectorAll('[data-tk-pl-info=names] li')].map(e=>e.textContent).join()==='saw'&&p.querySelector('[data-tk-pl=seek]').hidden&&p.querySelector('[data-tk-pl=filter]').disabled&&p.querySelector('[data-tk-action=pl-open-editor]').disabled}`)
		page.MustElement(".ss-tk-player [data-tk-pl=loop]").MustClick()
		page.MustElement(".ss-tk-player [data-tk-action=pl-play]").MustClick()
		plWait("the AHX module is audible in the player", `document.querySelector('.ss-tk-player').dataset.tkPeak==='1'&&document.querySelector('.ss-tk-player').dataset.tkPlState==='playing'`)
		page.MustElement(".ss-tk-player [data-tk-action=pl-stop]").MustClick()
		plWait("stop ends player playback", `document.querySelector('.ss-tk-player').dataset.tkPlState==='ready'`)
		page.MustElement("[data-tk-action=view-editor]").MustClick()
		plWait("the editor view is back", `document.querySelector('.ss-tk').dataset.tkView==='editor'`)
		check("the player check leaves no browser errors", `()=>fixtureErrors.length===0`)
	}
	// Plan 5: the GPL assets are served, UADE renders a self-built AHX song (plan 1's 72-byte tune,
	// position repeated 128 times) in the render Worker, and discover names the companion file a
	// TFMX song asks for (its mdat carries the two Check2 offsets, like p5TfmxMdat). Everything goes
	// through SynthStudioTrackerHost (spec 9.2).
	{
		for _, asset := range []string{"/js/vendor/tracker/uade.wasm", "/js/vendor/tracker/uade-players.bin", "/js/vendor/tracker/sources.zip"} {
			res, err := http.Get(srv.URL + asset)
			if err != nil {
				t.Fatalf("GET %s: %v", asset, err)
			}
			res.Body.Close()
			if res.StatusCode != http.StatusOK {
				t.Fatalf("GET %s: status %d", asset, res.StatusCode)
			}
		}
		page.MustEval(`async()=>{
			const b=Uint8Array.from([84,72,88,0,0,60,128,1,0,0,4,1,1,0,1,0,0,0,0,0,0,0,100,16,0,100,16,0,100,16,0,100,16,0,64,3,1,64,1,64,200,1,0,0,0,0,0,0,0,0,32,32,0,0,1,1,1,0,0,0,84,75,32,116,101,115,116,0,115,97,119,0]);
			const n=128,off=52+8*n,head=Array.from(b.subarray(0,14)),pos=[];
			head[4]=off>>8;head[5]=off&255;head[6]=128|(n>>8);head[7]=n&255;
			for(let i=0;i<n;i++)pos.push(...b.subarray(14,22));
			const ahx=Uint8Array.from([...head,...pos,...b.subarray(22)]);
			const rend=SynthStudioTrackerHost.renderer();
			const r=await rend.render({engine:'uade',bytes:ahx,name:'AHX.tktest',files:[],maxSeconds:2});
			const dv=new DataView(r.wav);let peak=0;
			for(let o=44;o+1<dv.byteLength;o+=2)peak=Math.max(peak,Math.abs(dv.getInt16(o,true)));
			const mdat=new Uint8Array(2048);[...'TFMX-SONG by'].forEach((c,i)=>{mdat[i]=c.charCodeAt(0)});mdat[1538]=6;mdat[1539]=8;mdat[2046]=6;mdat[2047]=16;
			const missing=await rend.discover({bytes:mdat,name:'mdat.tktest',files:[]});
			window.__p5={frames:r.frames,peak,engine:r.info.engine,missing:missing.join(',')};
		}`)
		check("UADE renders a self-built AHX song in the render Worker", `()=>!!window.__p5&&window.__p5.engine==='uade'&&window.__p5.frames===88200&&window.__p5.peak>0`)
		check("UADE discover names the TFMX companion file", `()=>window.__p5.missing.split(',').includes('smpl.tktest')`)
		check("the UADE check leaves no browser errors", `()=>fixtureErrors.length===0`)
	}
	// Plan 6: a demo from the Demos menu plays, then Send to Arrange adds a rendered Tracker clip.
	tkFirst := page.MustEval(`async()=>{const l=await (await fetch('/js/desktop/apps/tracker-demos/demos.json')).json();return l.length===7?l[0].title:''}`).Str()
	if tkFirst == "" {
		t.Fatal("tracker-demos/demos.json must list seven demos")
	}
	page.MustElement("[data-work-tab=tracker]").MustClick()
	tkWait("Tracker ready for the demo", `()=>!!document.querySelector('.ss-tk[data-tk-ready]')`)
	page.MustEval(`()=>{const r=document.querySelector('.ss-tk');if(r.dataset.tkView!=='editor')r.querySelector('[data-tk-action="view-editor"]').click()}`)
	page.MustElement(`.ss-tk [data-tk-action="demos"]`).MustClick()
	page.MustElement(`.ss-tk [data-tk-demomenu] [role=menuitem]`).MustClick()
	tkWait("demo loaded", `()=>synthInstance().tracker()?.song?.()?.name===`+fmt.Sprintf("%q", tkFirst))
	page.MustElement(`.ss-tk [data-tk-action="play-song"]`).MustClick()
	tkWait("demo audible", `()=>document.querySelector('.ss-tk').dataset.tkPeak==='1'`)
	check("Tracker demo from the Demos menu plays with signal", `()=>fixtureErrors.length===0&&synthInstance().tracker().isPlaying()`)
	page.MustElement(`.ss-tk [data-tk-action="stop"]`).MustClick()
	page.MustElement(`.ss-tk [data-tk-action="send-arrange"]`).MustClick()
	page.MustElement(`.ss-tk [data-tk-arrmenu] [data-tk-arr="song"]`).MustClick()
	tkWait("Tracker clip rendered", `()=>{const p=synthInstance().project(),t=p.tracks.find(x=>x.instrument==='audio'&&x.name==='Tracker');const c=t&&t.clips.find(x=>x.audio&&x.audio.kind==='tracker');const b=c&&SynthStudioTrackerHost.clips.buffer(c);if(!b)return fixtureErrors.length>0;let m=0;for(let k=0;k<b.numberOfChannels;k++){const d=b.getChannelData(k);for(let i=0;i<d.length;i+=7)m=Math.max(m,Math.abs(d[i]))}window.tkClipPeak=m;return true}`)
	check("Send to Arrange adds an audio track 'Tracker' with a rendered tracker clip", `()=>{const p=synthInstance().project(),t=p.tracks.find(x=>x.instrument==='audio'&&x.name==='Tracker'),c=t&&t.clips[t.clips.length-1];return fixtureErrors.length===0&&p.version===4&&!!c&&c.audio.kind==='tracker'&&c.audio.mode==='song'&&c.audio.start===0&&c.audio.end===synthInstance().tracker().song().length&&window.tkClipPeak>0}`)
	// ---- Tracker end ----
	// ---- SID ----
	// GoatTracker runs in an AudioWorklet (goat.wasm). Alt+8 opens SID Studio; a note typed on the keyboard must
	// reach the song model and the running engine, and the pattern must play audibly.
	for _, asset := range []string{"/js/vendor/sid/goat.wasm", "/js/desktop/apps/synth-studio-sid-worklet.js", "/js/desktop/apps/synth-studio-sid-abi.js"} {
		resp, err := http.Get(srv.URL + asset)
		if err != nil {
			t.Fatal(err)
		}
		size := resp.ContentLength
		_ = resp.Body.Close()
		if resp.StatusCode != http.StatusOK || size == 0 {
			t.Fatalf("%s is not served: status %d, length %d", asset, resp.StatusCode, size)
		}
	}
	sdWait := func(name, js string) {
		deadline := time.Now().Add(30 * time.Second)
		for !page.MustEval(js).Bool() {
			if time.Now().After(deadline) {
				t.Fatalf("SID: %s timed out (state %s, errors %s)", name, page.MustEval(`()=>document.querySelector('.ss-sd')?.dataset.sdState||'missing'`).Str(), page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str())
			}
			time.Sleep(100 * time.Millisecond)
		}
	}
	sdKey := func(key, code string, vk, mods int) {
		for _, typ := range []proto.InputDispatchKeyEventType{proto.InputDispatchKeyEventTypeKeyDown, proto.InputDispatchKeyEventTypeKeyUp} {
			if err := (proto.InputDispatchKeyEvent{Type: typ, Key: key, Code: code, Modifiers: mods, WindowsVirtualKeyCode: vk}).Call(page); err != nil {
				t.Fatal(err)
			}
		}
	}
	check("SID tab is offered", `()=>!!document.querySelector('[data-work-tab=sid]')`)
	page.MustEval(`()=>document.querySelector('[data-work-tab=tracker]').focus()`)
	sdKey("8", "Digit8", 56, 1)
	sdWait("Alt+8 selects the SID tab", `()=>document.querySelector('[data-work-tab=sid]').getAttribute('aria-selected')==='true'`)
	sdWait("engine boot", `()=>!!document.querySelector('.ss-sd[data-sd-ready]')||document.querySelector('.ss-sd')?.dataset.sdState==='error'`)
	check("SID engine is ready and the arrangement transport is hidden", `()=>fixtureErrors.length===0&&!!document.querySelector('.ss-sd[data-sd-ready]')&&document.querySelector('.ss-sd').dataset.sdView==='editor'&&[...document.querySelectorAll('.ss-transport')].every(e=>getComputedStyle(e).display==='none')`)
	page.MustEval(`async()=>{const M=SynthStudioSidModel,s=M.emptySong();Object.assign(s.instruments[1],{ad:0x00,sr:0xF0,wave:1,name:'saw'});s.tables[0].left[0]=0x21;s.tables[0].right[0]=0x00;s.tables[0].left[1]=0xFF;s.tables[0].right[1]=0x00;return await synthInstance().sid().openBytes(M.serialize(s),'sd-browser.sng',{view:'editor'})}`)
	sdWait("editor reload", `()=>!!document.querySelector('.ss-sd[data-sd-ready]')&&synthInstance().sid().song().instruments[1].name==='saw'`)
	page.MustElement(`.ss-sd [data-sd-cell][data-voice="0"][data-row="0"][data-field="note"]`).MustClick()
	sdKey("Escape", "Escape", 27, 0)
	check("Esc switches SID Studio to edit mode", `()=>document.querySelector('.ss-sd [data-sd-action=record]').getAttribute('aria-pressed')==='true'`)
	peaksBefore := page.MustEval(`()=>Number(document.querySelector('.ss-sd').dataset.sdPeakCount)||0`).Int()
	sdKey("z", "KeyZ", 90, 0)
	sdWait("note in the model", `()=>{const M=SynthStudioSidModel,o=+document.querySelector('.ss-sd [data-sd-octave]').textContent,p=synthInstance().sid().song().patterns[0];return p[0]===M.noteForKey('KeyZ',o)&&p[1]===1}`)
	sdWait("note in the engine", `async()=>{const M=SynthStudioSidModel,l=synthInstance().sid().live('editor');if(!l)return false;const o=+document.querySelector('.ss-sd [data-sd-octave]').textContent,s=M.parse(await l.saveSong());return s.patterns[0][0]===M.noteForKey('KeyZ',o)}`)
	check("the typed note shows in the grid", `()=>{const M=SynthStudioSidModel,o=+document.querySelector('.ss-sd [data-sd-octave]').textContent;return document.querySelector('.ss-sd [data-sd-cell][data-voice="0"][data-row="0"][data-field="note"]').textContent===M.noteName(M.noteForKey('KeyZ',o))}`)
	// The key press and release are back to back, so the note is shorter than a poll: the panel's onset counter proves it sounded.
	sdWait("note preview sounds", fmt.Sprintf(`()=>(Number(document.querySelector('.ss-sd').dataset.sdPeakCount)||0)>%d`, peaksBefore))
	sdWait("note preview fades", `()=>document.querySelector('.ss-sd').dataset.sdPeak==='0'`)
	page.MustElement(".ss-sd [data-sd-action=play-pattern]").MustClick()
	sdWait("pattern playback starts", `()=>synthInstance().sid().isPlaying()`)
	sdWait("audible pattern playback", `()=>document.querySelector('.ss-sd').dataset.sdPeak==='1'`)
	check("SID Studio plays without errors", `()=>fixtureErrors.length===0&&synthInstance().sid().isPlaying()`)
	page.MustElement(".ss-sd [data-sd-action=stop]").MustClick()
	sdWait("playback stops", `()=>!synthInstance().sid().isPlaying()`)
	sdKey("Escape", "Escape", 27, 0)
	check("Esc leaves edit mode", `()=>document.querySelector('.ss-sd [data-sd-action=record]').getAttribute('aria-pressed')==='false'`)
	// Plan 4: the Player opens a .sid that goatexport.wasm exported from an editor song at runtime,
	// libsidplayfp plays it, and the player's own analyser peak proves the signal (plan 0 h).
	{
		for _, asset := range []string{"/js/vendor/sid/sidplay.wasm", "/js/vendor/sid/goatexport.wasm", "/js/desktop/apps/synth-studio-sid-worker.js"} {
			res, err := http.Get(srv.URL + asset)
			if err != nil {
				t.Fatalf("GET %s: %v", asset, err)
			}
			res.Body.Close()
			if res.StatusCode != http.StatusOK {
				t.Fatalf("GET %s: status %d", asset, res.StatusCode)
			}
		}
		sdPlWait := func(name, cond string) {
			t.Helper()
			check(name, `async()=>{const ok=()=>{try{return !!(`+cond+`)}catch(e){return false}};const end=Date.now()+30000;while(Date.now()<end){if(ok())return true;await new Promise(r=>setTimeout(r,50))}return ok()}`)
		}
		check("the player and its library are in the SID bundle", `()=>typeof SynthStudioSidPlayer==='object'&&typeof SynthStudioSidPlayer.create==='function'&&SynthStudioSidPlayer.MAX_SECONDS===900&&typeof SynthStudioSidLibrary==='object'`)
		page.MustElement("[data-work-tab=sid]").MustClick()
		sdPlWait("the SID panel is ready", `!!document.querySelector('.ss-sd[data-sd-ready]')`)
		page.MustEval(`async()=>{
			const M=SynthStudioSidModel,s=M.emptySong();
			s.name='P4 export';
			Object.assign(s.instruments[1],{ad:0,sr:0xF0,wave:1,name:'saw'});
			s.tables[0].left[0]=0x21;s.tables[0].right[0]=0;s.tables[0].left[1]=0xFF;s.tables[0].right[1]=0;
			s.patterns[0][0]=0x90;s.patterns[0][1]=1;
			const sid=await SynthStudioSidHost.renderer().exportSong({bytes:M.serialize(s),format:'sid',settings:M.DEFAULT_SETTINGS});
			if(!SynthStudioSidAbi.isSidBytes(sid))throw new Error('the export is not a PSID/RSID file');
			await synthInstance().sid().openBytes(sid,'p4-export.sid',{view:'player'});
		}`)
		sdPlWait("the player opens the exported tune", `document.querySelector('.ss-sd-player').dataset.sdPlState==='paused'`)
		check("the info panel shows the exported PSID", `()=>{const p=document.querySelector('.ss-sd-player'),q=k=>p.querySelector('[data-sd-pl-info='+k+']').textContent;return document.querySelector('.ss-sd').dataset.sdView==='player'&&q('title')==='P4 export'&&q('format').includes('PSID')&&q('subtunes')==='1'&&q('sids')==='1'&&p.querySelector('[data-sd-action=pl-open-editor]').hidden}`)
		page.MustEval(`()=>{const b=document.querySelector('.ss-sd-player [data-sd-action=pl-loop]');if(b.getAttribute('aria-pressed')!=='true')b.click()}`)
		page.MustElement(".ss-sd-player [data-sd-action=pl-play]").MustClick()
		sdPlWait("the exported tune is audible in the player", `document.querySelector('.ss-sd-player').dataset.sdPeak==='1'&&document.querySelector('.ss-sd-player').dataset.sdPlState==='playing'`)
		page.MustElement(".ss-sd-player [data-sd-action=pl-stop]").MustClick()
		sdPlWait("stop ends player playback", `document.querySelector('.ss-sd-player').dataset.sdPlState==='paused'`)
		check("the Classics list shows tunes or its empty note", `()=>{const l=document.querySelector('.ss-sd-player [data-sd-pl-list=classics]');return !!l&&(l.querySelectorAll('[data-sd-hvsc-item]').length>0||!!l.querySelector('.ss-sd-pl-empty'))}`)
		page.MustElement(".ss-sd [data-sd-action=view-editor]").MustClick()
		sdPlWait("the editor view is back", `document.querySelector('.ss-sd').dataset.sdView==='editor'`)
		check("the player check leaves no browser errors", `()=>fixtureErrors.length===0`)
	}
	// Plan 6: a demo from the Demos menu plays and goes to Arrange as a sid clip, a shipped HVSC tune
	// plays in the Player and goes to Arrange, and the Tracker Player hands a .sid file to SID Studio.
	{
		p6Wait := func(name, cond string, seconds int) {
			t.Helper()
			check(name, `async()=>{const ok=()=>{try{return !!(`+cond+`)}catch(e){return false}};const end=Date.now()+`+fmt.Sprint(seconds*1000)+`;while(Date.now()<end){if(ok())return true;await new Promise(r=>setTimeout(r,100))}return ok()}`)
		}
		sdDemo := page.MustEval(`async()=>{
			const l=await (await fetch('/js/desktop/apps/sid-demos/demos.json')).json();
			if(!Array.isArray(l)||l.length!==7)return '';
			const d=l.slice().sort((a,b)=>a.lengthMs-b.lengthMs)[0];
			const sng=new Uint8Array(await (await fetch('/js/desktop/apps/sid-demos/'+d.sng)).arrayBuffer());
			const idx=await (await fetch('/js/vendor/sid/hvsc/index.json')).json();
			const len=x=>Number((x.lengths||[])[x.startSubtune||0])||1e9;
			const pool=idx.tunes.filter(x=>x.format==='PSID'&&x.sids===1&&!x.basic).sort((a,b)=>len(a)-len(b));
			const tune=pool[0],other=pool.find(x=>x.title!==(tune&&tune.title));
			if(!tune||!other)return '';
			const get=async x=>new Uint8Array(await (await fetch('/js/vendor/sid/hvsc/'+x.file)).arrayBuffer());
			const b64=b=>{let s='';for(let i=0;i<b.length;i+=4096)s+=String.fromCharCode.apply(null,b.subarray(i,i+4096));return btoa(s)};
			const tuneBytes=await get(tune),otherBytes=await get(other);
			window.__p6={sng,tuneBytes,otherBytes,tuneB64:b64(tuneBytes),tuneTitle:SynthStudioSidModel.parseSidHeader(tuneBytes).title,otherTitle:SynthStudioSidModel.parseSidHeader(otherBytes).title};
			return d.id;
		}`).Str()
		if sdDemo == "" {
			t.Fatal("SID: sid-demos/demos.json must list seven demos and hvsc/index.json two single-SID PSID tunes")
		}
		page.MustElement("[data-work-tab=sid]").MustClick()
		p6Wait("SID: the panel is ready", `!!document.querySelector('.ss-sd[data-sd-ready]')`, 30)
		page.MustEval(`()=>{const r=document.querySelector('.ss-sd');if(r.dataset.sdView!=='editor')r.querySelector('[data-sd-action="view-editor"]').click()}`)
		p6Wait("SID: the editor view is shown", `document.querySelector('.ss-sd').dataset.sdView==='editor'`, 10)
		page.MustElement(`.ss-sd [data-sd-action="demos"]`).MustClick()
		page.MustElement(`.ss-sd [data-sd-demomenu] [data-sd-demo="` + sdDemo + `"]`).MustClick()
		p6Wait("SID: the demo from the Demos menu is loaded", `(()=>{const s=synthInstance().sid().song(),r=window.__p6.sng;if(!s)return false;const b=SynthStudioSidModel.serialize(s);return b.length===r.length&&b.every((v,i)=>v===r[i])})()`, 30)
		page.MustElement(`.ss-sd [data-sd-action="play-song"]`).MustClick()
		p6Wait("SID: the demo is audible", `document.querySelector('.ss-sd').dataset.sdPeak==='1'`, 30)
		check("SID: the demo plays without browser errors", `()=>fixtureErrors.length===0&&synthInstance().sid().isPlaying()`)
		page.MustElement(`.ss-sd [data-sd-action="stop"]`).MustClick()
		page.MustElement(`.ss-sd [data-sd-action="send-arrange"]`).MustClick()
		p6Wait("SID: the editor clip is rendered", `(()=>{const p=synthInstance().project(),t=p.tracks.find(x=>x.instrument==='audio'&&x.name==='SID'),c=t&&t.clips.find(x=>x.audio&&x.audio.kind==='sid');const b=c&&SynthStudioSidHost.clips.buffer(c);if(!b)return fixtureErrors.length>0;let m=0;for(let k=0;k<b.numberOfChannels;k++){const d=b.getChannelData(k);for(let i=0;i<d.length;i+=7)m=Math.max(m,Math.abs(d[i]))}window.__p6.editorPeak=m;return true})()`, 60)
		check("SID: Send to Arrange adds a rendered sid clip from the editor", `()=>{const t=synthInstance().project().tracks.find(x=>x.instrument==='audio'&&x.name==='SID'),c=t&&t.clips[t.clips.length-1],a=c&&c.audio;return fixtureErrors.length===0&&!!a&&a.kind==='sid'&&a.subtune===0&&a.start===0&&a.end>0&&a.end<=900000&&a.frames>0&&!('mode' in a)&&window.__p6.editorPeak>0}`)
		page.MustElement("[data-work-tab=sid]").MustClick()
		p6Wait("SID: the panel is shown again", `!document.querySelector('[data-sid-panel]').hidden`, 10)
		page.MustEval(`async()=>{await synthInstance().sid().openBytes(window.__p6.tuneBytes,'p6-tune.sid',{view:'player'})}`)
		p6Wait("SID: the Player shows the HVSC tune", `document.querySelector('.ss-sd').dataset.sdView==='player'&&document.querySelector('.ss-sd-player [data-sd-pl-info=title]').textContent.trim()===window.__p6.tuneTitle&&!['loading','error'].includes(document.querySelector('.ss-sd-player').dataset.sdPlState)`, 30)
		page.MustElement(`.ss-sd [data-sd-action="pl-play"]`).MustClick()
		p6Wait("SID: the HVSC tune is audible in the Player", `document.querySelector('.ss-sd-player').dataset.sdPeak==='1'&&document.querySelector('.ss-sd-player').dataset.sdPlState==='playing'`, 30)
		page.MustElement(`.ss-sd [data-sd-action="pl-stop"]`).MustClick()
		page.MustElement(`.ss-sd [data-sd-action="pl-send-arrange"]`).MustClick()
		p6Wait("SID: the Player clip is rendered", `(()=>{const p=synthInstance().project(),t=p.tracks.find(x=>x.instrument==='audio'&&x.name==='SID'),c=t&&t.clips.find(x=>x.audio&&x.audio.kind==='sid'&&x.audio.song===window.__p6.tuneB64);const b=c&&SynthStudioSidHost.clips.buffer(c);if(!b)return fixtureErrors.length>0;let m=0;for(let k=0;k<b.numberOfChannels;k++){const d=b.getChannelData(k);for(let i=0;i<d.length;i+=7)m=Math.max(m,Math.abs(d[i]))}window.__p6.playerPeak=m;return true})()`, 90)
		check("SID: Send to Arrange adds a rendered sid clip from the Player", `()=>{const t=synthInstance().project().tracks.find(x=>x.instrument==='audio'&&x.name==='SID');return fixtureErrors.length===0&&!!t&&t.clips.filter(x=>x.audio&&x.audio.kind==='sid').length===2&&window.__p6.playerPeak>0}`)
		page.MustElement("[data-work-tab=tracker]").MustClick()
		p6Wait("SID: the Tracker panel is shown for the hand-off", `!document.querySelector('[data-tracker-panel]').hidden`, 10)
		page.MustEval(`async()=>{const pl=document.querySelector('.ss-tk-player');window.__p6tk={state:pl.dataset.tkPlState,status:pl.querySelector('[data-tk-pl=status]').textContent};await synthInstance().tracker().openBytes(window.__p6.otherBytes,'p6-handoff.sid',{view:'player'})}`)
		p6Wait("SID: the Tracker Player hands the .sid file to the SID Player", `!document.querySelector('[data-sid-panel]').hidden&&document.querySelector('.ss-sd').dataset.sdView==='player'&&document.querySelector('.ss-sd-player [data-sd-pl-info=title]').textContent.trim()===window.__p6.otherTitle`, 30)
		check("SID: the hand-off leaves the Tracker Player untouched and raises no browser errors", `()=>{const pl=document.querySelector('.ss-tk-player');return !!window.__p6tk&&pl.dataset.tkPlState===window.__p6tk.state&&pl.querySelector('[data-tk-pl=status]').textContent===window.__p6tk.status&&fixtureErrors.length===0}`)
	}
	// ---- SID end ----
	// ---- SPEECH ----
	// Retro Speech in Arrange (plan 4, acceptance 6): an al2 speech track added to the project (v5) renders its
	// clip through the speech Worker, shows the text on the lane and in the clip bar, plays audibly, and renders
	// again after a clip-bar text change. The speech track is appended, so tracks[1] stays what later checks use.
	for _, asset := range []string{"/js/vendor/speech/speech.wasm", "/js/vendor/speech/roms/sp0256a-al2.bin", "/js/vendor/speech/cmudict.bin", "/js/desktop/apps/synth-studio-speech-worker.js", "/js/desktop/apps/synth-studio-speech-host.js"} {
		resp, err := http.Get(srv.URL + asset)
		if err != nil {
			t.Fatal(err)
		}
		size := resp.ContentLength
		_ = resp.Body.Close()
		if resp.StatusCode != http.StatusOK || size == 0 {
			t.Fatalf("speech: %s is not served: status %d, length %d", asset, resp.StatusCode, size)
		}
	}
	rsWait := func(name, cond string, seconds int) {
		t.Helper()
		check(name, `async()=>{const ok=()=>{try{return !!(`+cond+`)}catch(e){return false}};const end=Date.now()+`+fmt.Sprint(seconds*1000)+`;while(Date.now()<end){if(ok())return true;await new Promise(r=>setTimeout(r,100))}return ok()}`)
	}
	rsState := `(()=>{const p=synthInstance().project(),t=p.tracks.find(x=>x.id===window.__rs.trackId),c=t&&t.clips.find(x=>x.id===window.__rs.clipId);return t&&c?SynthStudioSpeechHost.clips.state(t,c,{tempo:p.tempo,ppq:p.ppq}):'none'})()`
	page.MustElement("[data-work-tab=notes]").MustClick()
	check("speech: the host and model v5 are loaded", `()=>!!window.SynthStudioSpeechHost&&!!SynthStudioSpeechHost.clips&&Array.isArray(SynthStudioModel.SPEECH_CHIPS)`)
	page.MustEval(`async()=>{
		const M=SynthStudioModel,p=synthInstance().project();
		const t=M.addTrack(p,'speech');t.name='Speech';t.speech.chip='al2';
		const c=M.createClip('speech',0);c.name='Speech clip';c.speech={text:'hel-lo world',lang:'en'};
		c.notes=[[57,0,480],[60,480,480],[64,960,900]].map(([pitch,start,duration])=>({id:M.newID('note'),pitch,start,duration,velocity:0.9}));
		t.clips.push(c);
		window.__rs={trackId:t.id,clipId:c.id};
		await synthInstance().storage.newDocument(p,{dirty:true});
		synthInstance().editor.select(t.id,c.id);
	}`)
	rsWait("speech: the v5 project is loaded with the speech clip selected", `synthInstance().project().version===5&&synthInstance().editor.selection().clipId===window.__rs.clipId`, 10)
	rsWait("speech: the clip render settles", `['ready','failed','too_long'].includes(`+rsState+`)`, 90)
	check("speech: the clip is rendered with sound", `()=>{const p=synthInstance().project(),t=p.tracks.find(x=>x.id===window.__rs.trackId),c=t.clips.find(x=>x.id===window.__rs.clipId),b=SynthStudioSpeechHost.clips.buffer(t,c,{tempo:p.tempo,ppq:p.ppq});if(!b||b.sampleRate!==44100)return false;const d=b.getChannelData(0);let m=0;for(let i=0;i<d.length;i++)m=Math.max(m,Math.abs(d[i]));window.__rs.peak=m;return m>0.01}`)
	check("speech: the lane, the clip bar and the inspector show the speech clip", `()=>{const id=window.__rs.clipId,lane=document.querySelector('.ss-clip.ss-clip-speech[data-clip="'+id+'"] > span'),input=document.querySelector('[data-rs-clipbar] [data-rs-cliptext]');return !!lane&&lane.textContent==='hel-lo world'&&!!input&&input.value==='hel-lo world'&&!!document.querySelector('[data-rs-clipstate="ready"]')&&!!document.querySelector('[data-inspector] .ss-rs-tag')&&!document.querySelector('[data-inspector] select[data-instrument]')&&fixtureErrors.length===0}`)
	rsPeak := page.MustEval(`async()=>{const a=synthInstance().audio,p=synthInstance().project();p.tracks.forEach(t=>{t.solo=t.id===window.__rs.trackId});await a.unlock();a.play(p,0,()=>{},()=>{}).catch(e=>{window.__rs.playError=String(e)});let m=0;const end=Date.now()+5000;while(Date.now()<end&&m<=0.01){m=Math.max(m,a.meter());await new Promise(r=>setTimeout(r,20))}a.stop();return m}`).Num()
	if rsPeak <= 0.01 {
		t.Fatalf("speech: the speech clip is not audible in Arrange (meter peak %.4f); play error: %s; errors: %s", rsPeak, page.MustEval(`()=>String(window.__rs.playError||'')`).Str(), page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str())
	}
	page.MustEval(`()=>{const i=document.querySelector('[data-rs-clipbar] [data-rs-cliptext]');i.value='good-bye';i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}))}`)
	rsWait("speech: the clip-bar text is committed", `(()=>{const t=synthInstance().project().tracks.find(x=>x.id===window.__rs.trackId),c=t&&t.clips.find(x=>x.id===window.__rs.clipId);return !!c&&!!c.speech&&c.speech.text==='good-bye'})()`, 10)
	rsWait("speech: the changed clip render settles", `['ready','failed','too_long'].includes(`+rsState+`)`, 90)
	check("speech: the changed clip is rendered and shown on the lane", `()=>`+rsState+`==='ready'&&document.querySelector('.ss-clip.ss-clip-speech[data-clip="'+window.__rs.clipId+'"] > span').textContent==='good-bye'&&fixtureErrors.length===0`)
	// Typed clip text is committed before the click that blurs the field arrives (review of plan 4, L2): real mouse and keyboard.
	rsText := "(()=>{const t=synthInstance().project().tracks.find(x=>x.id===window.__rs.trackId),c=t&&t.clips.find(x=>x.id===window.__rs.clipId);return c&&c.speech?c.speech.text+'|'+c.speech.lang:''})()"
	rsType := func(ch input.Key) {
		page.MustElement("[data-rs-clipbar] [data-rs-cliptext]").MustClick()
		page.Keyboard.MustType(input.End, ch)
	}
	rsWait("speech: the clip bar waits for typing", "(()=>{const i=document.querySelector('[data-rs-clipbar] [data-rs-cliptext]');return !!i&&!i.disabled})()", 10)
	page.MustEval("()=>{window.__rs.other=synthInstance().project().tracks.find(x=>x.id!==window.__rs.trackId).id;window.__rs.undo=0;document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s')setTimeout(()=>{window.__rs.prevented=e.defaultPrevented},0)})}")
	rsType(input.Digit1)
	page.MustElement("[data-rs-clipbar] [data-rs-cliplang=de]").MustClick()
	rsWait("speech: typed text and the language button click are both committed", rsText+"==='good-bye1|de'&&document.querySelector('[data-rs-cliplang=de]').getAttribute('aria-pressed')==='true'", 10)
	page.MustElement(".ss-app [data-action=undo]").MustClick()
	rsWait("speech: text and language were one history step", rsText+"==='good-bye|en'", 10)
	rsType(input.Digit2)
	page.MustElement(".ss-app [data-track-action=mute][data-id='" + page.MustEval("()=>window.__rs.other").Str() + "']").MustClick()
	rsWait("speech: typed text is committed and the other track is muted by one click", rsText+"==='good-bye2|en'&&synthInstance().project().tracks.find(x=>x.id===window.__rs.other).mute===true", 10)
	page.MustElement(".ss-app [data-action=undo]").MustClick()
	page.MustElement(".ss-app [data-action=undo]").MustClick()
	rsWait("speech: two undos remove the mute and the text", rsText+"==='good-bye|en'&&synthInstance().project().tracks.find(x=>x.id===window.__rs.other).mute===false", 10)
	rsType(input.Digit3)
	page.KeyActions().Press(input.ControlLeft).Type(input.KeyS).Release(input.ControlLeft).MustDo()
	rsWait("speech: Ctrl+S saves the typed text and keeps the field", "[...synthFiles.values()].some(f=>f.content.includes('good-bye3'))&&document.activeElement===document.querySelector('[data-rs-clipbar] [data-rs-cliptext]')&&document.querySelector('[data-rs-clipbar] [data-rs-cliptext]').value==='good-bye3'&&window.__rs.prevented===true", 10)
	page.MustElement(".ss-app [data-action=undo]").MustClick()
	rsWait("speech: the typed text is one history step", rsText+"==='good-bye|en'&&fixtureErrors.length===0", 10)
	{
		// Plan 5: Alt+9 opens the Speech tab. Speak renders audibly; a chip card and the test keyboard work;
		// "New speech track" adds a clip; Arrange's "Open in Speech tab" comes back to that clip.
		rsWait := func(name, js string) {
			t.Helper()
			deadline := time.Now().Add(30 * time.Second)
			for !page.MustEval(js).Bool() {
				if time.Now().After(deadline) {
					t.Fatalf("Speech: %s timed out (state %s, errors %s)", name, page.MustEval(`()=>document.querySelector('.ss-rs')?.dataset.rsState||'missing'`).Str(), page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str())
				}
				time.Sleep(100 * time.Millisecond)
			}
		}
		rsKey := func(key, code string, vk, mods int) {
			t.Helper()
			for _, typ := range []proto.InputDispatchKeyEventType{proto.InputDispatchKeyEventTypeKeyDown, proto.InputDispatchKeyEventTypeKeyUp} {
				if err := (proto.InputDispatchKeyEvent{Type: typ, Key: key, Code: code, Modifiers: mods, WindowsVirtualKeyCode: vk}).Call(page); err != nil {
					t.Fatal(err)
				}
			}
		}
		page.MustEval(`()=>{document.querySelector('.ss-app [data-template=electronic]').click();return true}`)
		rsWait("a fresh template project", `()=>{const p=synthInstance().project();return p.tracks.length===5&&!p.tracks.some(x=>x.instrument==='speech')}`)
		check("Speech tab is offered", `()=>!!document.querySelector('[data-work-tab=speech]')`)
		page.MustEval(`()=>document.querySelector('[data-work-tab=notes]').focus()`)
		rsKey("9", "Digit9", 57, 1)
		rsWait("Alt+9 selects the Speech tab", `()=>document.querySelector('[data-work-tab=speech]').getAttribute('aria-selected')==='true'`)
		rsWait("speech engine boot", `()=>!!document.querySelector('.ss-rs[data-rs-ready]')||document.querySelector('.ss-rs')?.dataset.rsState==='error'`)
		check("Speech engine is ready, the target is free text and the arrangement transport is hidden", `()=>fixtureErrors.length===0&&!!document.querySelector('.ss-rs[data-rs-ready]')&&document.querySelector('.ss-rs').dataset.rsTarget==='free'&&[...document.querySelectorAll('.ss-transport')].every(e=>getComputedStyle(e).display==='none')`)
		page.MustEval(`()=>{const s=document.querySelector('.ss-rs [data-rs-presets]');s.value='greeting';s.dispatchEvent(new Event('change',{bubbles:true}));return true}`)
		page.MustElement(`.ss-rs [data-rs-speak]`).MustClick()
		rsWait("Speak renders the greeting", `()=>Number(document.querySelector('.ss-rs').dataset.rsPeak)>0.01||fixtureErrors.length>0`)
		check("Speak renders audible speech without errors", `()=>fixtureErrors.length===0&&Number(document.querySelector('.ss-rs').dataset.rsPeak)>0.01`)
		page.MustElement(`.ss-rs [data-rs-stop]`).MustClick()
		page.MustElement(`.ss-rs [data-rs-chip-card=sc01]`).MustClick()
		check("the SC-01A chip card selects the free voice chip", `()=>{const r=document.querySelector('.ss-rs');const saved=JSON.parse(localStorage.getItem('aurago:synth-studio:speech:free')||'null');return r.dataset.rsChip==='sc01'&&r.querySelector('[data-rs-chip-card=sc01]').getAttribute('aria-pressed')==='true'&&!!saved&&saved.voice.chip==='sc01'}`)
		page.MustEval(`()=>document.querySelector('.ss-rs [data-rs-key="60"]').focus()`)
		rsKey("z", "KeyZ", 90, 0)
		rsWait("a test-keyboard key sings through the live cursor", `()=>{const c=SynthStudioSpeechHost.live().cursor();return (c.index===1&&c.count>1)||fixtureErrors.length>0}`)
		check("the live note leaves no browser errors", `()=>fixtureErrors.length===0`)
		page.MustElement(`.ss-rs [data-rs-new-track]`).MustClick()
		rsWait("New speech track adds a speech clip with the text", `()=>{const p=synthInstance().project(),tk=p.tracks.find(x=>x.instrument==='speech'),c=tk&&tk.clips[0];return (!!c&&!!c.speech&&c.speech.text===document.querySelector('.ss-rs [data-rs-text]').value&&c.notes.length>1&&tk.speech.chip==='sc01'&&document.querySelector('.ss-rs').dataset.rsTarget==='clip')||fixtureErrors.length>0}`)
		check("the new speech track is in a version 5 project without errors", `()=>fixtureErrors.length===0&&synthInstance().project().version===5`)
		page.MustElement(`[data-work-tab=notes]`).MustClick()
		// The clip renders now and its end redraw replaces the clip bar: click only after the state has settled.
		rsWait("the speech clip bar offers Open in Speech tab once the clip is rendered", `()=>{const bar=document.querySelector('.ss-rs-clipbar'),st=bar&&bar.querySelector('[data-rs-clipstate]');return !!bar&&!!bar.querySelector('[data-rs-clip-open]')&&!!st&&st.dataset.rsClipstate!=='pending'}`)
		page.MustElement(`.ss-rs-clipbar [data-rs-clip-open]`).MustClick()
		rsWait("Open in Speech tab returns to the clip", `()=>document.querySelector('[data-work-tab=speech]').getAttribute('aria-selected')==='true'&&document.querySelector('.ss-rs').dataset.rsTarget==='clip'`)
		check("the Speech tab round trip leaves no browser errors", `()=>fixtureErrors.length===0`)
		// Demo songs: the menu lists the songs, the first one loads, Arrange is shown and playback runs.
		page.MustElement(`[data-work-tab=speech]`).MustClick()
		rsWait("the Speech tab is back before the demo menu", `()=>document.querySelector('[data-work-tab=speech]').getAttribute('aria-selected')==='true'&&!document.querySelector('.ss-rs [data-rs-demos]').disabled`)
		page.MustElement(`.ss-rs [data-rs-demos]`).MustClick()
		rsWait("the demo menu lists the songs", `()=>document.querySelector('.ss-rs [data-rs-demos]').getAttribute('aria-expanded')==='true'&&document.querySelectorAll('.ss-rs [data-rs-demo-menu] [role=menuitem]').length>=4`)
		page.MustEval(`()=>{window.__rsDemo=document.querySelector('.ss-rs [data-rs-demo-menu] [role=menuitem] b').textContent;return true}`)
		page.MustElement(`.ss-rs [data-rs-demo-menu] [role=menuitem]`).MustClick()
		rsWait("the first demo song is loaded, Arrange is shown and playback runs", `()=>(synthInstance().project().name===window.__rsDemo&&document.querySelector('[data-work-tab=notes]').getAttribute('aria-selected')==='true'&&synthInstance().audio.running())||fixtureErrors.length>0`)
		check("the demo song is a speech project and plays without browser errors", `()=>fixtureErrors.length===0&&synthInstance().project().tracks.some(t=>t.instrument==='speech')&&document.querySelector('[data-action=play]').classList.contains('is-active')`)
		page.MustElement("[data-action=stop]").MustClick()
	}
	// Presets: the menu lists all eight in order and a German one speaks. The demo song above may leave a clip selected,
	// so the block clears the selection first: the tab then edits the free text.
	page.MustEval(`()=>{synthInstance().editor.select('','')}`)
	page.MustElement("[data-work-tab=speech]").MustClick()
	rsWait("speech presets: the tab edits free text", `document.querySelector('[data-work-tab=speech]').getAttribute('aria-selected')==='true'&&document.querySelector('.ss-rs').dataset.rsTarget==='free'`, 10)
	check("speech presets: the presets menu lists the eight presets in order", `()=>[...document.querySelectorAll('.ss-rs [data-rs-presets] option')].map(o=>o.value).filter(Boolean).join(',')==='greeting,countdown,alphabet,weather,computer-de,robot-de,numbers,goodbye'`)
	page.MustEval(`()=>{const s=document.querySelector('.ss-rs [data-rs-presets]');s.value='computer-de';s.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('.ss-rs').dataset.rsPeak='0'}`)
	rsWait("speech presets: the German preset fills the text and selects German", `/Computer/.test(document.querySelector('.ss-rs [data-rs-text]').value)&&document.querySelector('.ss-rs [data-rs-lang="de"]').getAttribute('aria-pressed')==='true'`, 10)
	rsWait("speech presets: the engine is ready and Speak is enabled", `!!document.querySelector('.ss-rs[data-rs-ready]')&&!document.querySelector('.ss-rs [data-rs-speak]').disabled`, 30)
	page.MustElement(".ss-rs [data-rs-speak]").MustClick()
	rsWait("speech presets: the German preset renders audible speech", `Number(document.querySelector('.ss-rs').dataset.rsPeak)>0.01`, 30)
	rsWait("speech presets: speaking ends", `document.querySelector('.ss-rs').dataset.rsState==='idle'`, 30)
	check("speech presets: no browser errors", `()=>fixtureErrors.length===0`)
	// ---- SPEECH end ----
	page.MustElement("[data-work-tab=notes]").MustClick()
	page.MustEval(`()=>{const w=document.querySelector('[data-app-id="synth-studio"]');w.classList.remove('maximized');w.style.width='420px';w.style.height='800px';w.style.left='8px';w.style.top='8px';}`)
	page.MustElement("[data-work-tab=performance]").MustClick()
	// On a phone the stage shows one block at a time; the XY pad has its own tab.
	page.MustElement(".ss-stage-tabs [data-stage-tab=xy]").MustClick()
	page.MustEval(`()=>{const t=synthInstance().project().tracks[1];synthInstance().editor.select(t.id,t.clips[0].id);window.beforeTouch=JSON.stringify(synthInstance().project());document.querySelector('[data-xy]').scrollIntoView({block:'center'});}`)
	if err := (proto.EmulationSetTouchEmulationEnabled{Enabled: true}).Call(page); err != nil {
		t.Fatal(err)
	}
	xy := page.MustEval(`()=>{const r=document.querySelector('[data-xy]').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}}`)
	touch := func(kind proto.InputDispatchTouchEventType, x, y float64) {
		t.Helper()
		points := []*proto.InputTouchPoint{}
		if kind != proto.InputDispatchTouchEventTypeTouchEnd && kind != proto.InputDispatchTouchEventTypeTouchCancel {
			points = append(points, &proto.InputTouchPoint{X: x, Y: y})
		}
		if err := (proto.InputDispatchTouchEvent{Type: kind, TouchPoints: points}).Call(page); err != nil {
			t.Fatal(err)
		}
	}
	touch(proto.InputDispatchTouchEventTypeTouchStart, xy.Get("x").Num()+xy.Get("w").Num()*.25, xy.Get("y").Num()+xy.Get("h").Num()*.75)
	touch(proto.InputDispatchTouchEventTypeTouchMove, xy.Get("x").Num()+xy.Get("w").Num()*.75, xy.Get("y").Num()+xy.Get("h").Num()*.25)
	touch(proto.InputDispatchTouchEventTypeTouchEnd, 0, 0)
	check("touch XY commits both parameters", `()=>{const p=synthInstance().project().tracks[1].params;return Math.abs(p.tone-.75)<.02&&Math.abs(p.reverb-.75)<.02}`)
	page.MustElement("[data-action=undo]").MustClick()
	check("one undo restores XY gesture", `()=>JSON.stringify(synthInstance().project())===beforeTouch`)
	check("XY marker follows restored sound", `()=>Math.abs(parseFloat(document.querySelector('.ss-xy-dot').style.left)/100-synthInstance().project().tracks[1].params.tone)<.001`)
	page.MustEval(`()=>{document.querySelector('[data-xy]').scrollIntoView({block:'center'});}`)
	xy = page.MustEval(`()=>{const r=document.querySelector('[data-xy]').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}}`)
	touch(proto.InputDispatchTouchEventTypeTouchStart, xy.Get("x").Num()+xy.Get("w").Num()*.2, xy.Get("y").Num()+xy.Get("h").Num()*.2)
	touch(proto.InputDispatchTouchEventTypeTouchCancel, 0, 0)
	check("touch cancellation preserves project", `()=>JSON.stringify(synthInstance().project())===beforeTouch`)
	page.MustElement("[data-macro=tone]").MustFocus()
	for _, kind := range []proto.InputDispatchKeyEventType{proto.InputDispatchKeyEventTypeKeyDown, proto.InputDispatchKeyEventTypeKeyDown, proto.InputDispatchKeyEventTypeKeyUp} {
		if err := (proto.InputDispatchKeyEvent{Type: kind, Key: "ArrowRight", Code: "ArrowRight", WindowsVirtualKeyCode: 39}).Call(page); err != nil {
			t.Fatal(err)
		}
	}
	check("keyboard slider changes sound", `()=>JSON.stringify(synthInstance().project())!==beforeTouch`)
	page.MustElement("[data-action=undo]").MustClick()
	check("one undo restores held keyboard gesture", `()=>JSON.stringify(synthInstance().project())===beforeTouch`)
	check("performance macros are drawn as knobs", `()=>[...document.querySelectorAll('[data-macro]')].length===2&&[...document.querySelectorAll('[data-macro]')].every(e=>e.classList.contains('ss-ctl-native')&&e.nextElementSibling?.classList.contains('ss-ctl-knob'))`)
	page.MustEval(`()=>document.querySelector('[data-macro=tone] + .ss-ctl-knob').scrollIntoView({block:'center'})`)
	macroBox := page.MustElement("[data-macro=tone] + .ss-ctl-knob").MustShape().Box()
	macroX, macroY := macroBox.X+macroBox.Width/2, macroBox.Y+macroBox.Height/2
	macroDY := -60.0
	macroBefore := page.MustEval(`()=>synthInstance().project().tracks[1].params.tone`).Num()
	if macroBefore > 0.5 {
		macroDY = 60.0
	}
	page.Mouse.MustMoveTo(macroX, macroY)
	page.Mouse.MustDown(proto.InputMouseButtonLeft)
	page.Mouse.MustMoveTo(macroX, macroY+macroDY)
	page.Mouse.MustUp(proto.InputMouseButtonLeft)
	check("dragging a macro knob changes the sound and the readout", `()=>{const e=document.querySelector('[data-macro=tone]');return Math.abs(synthInstance().project().tracks[1].params.tone-`+fmt.Sprint(macroBefore)+`)>.05&&Number(e.parentElement.querySelector('output').textContent)===Number(Number(e.value).toFixed(2))}`)
	page.MustElement("[data-action=undo]").MustClick()
	check("a macro knob drag is one undo step", `()=>JSON.stringify(synthInstance().project())===beforeTouch&&Math.abs(parseFloat(document.querySelector('[data-macro=tone] + .ss-ctl-knob').style.getPropertyValue('--ss-f'))-Number(document.querySelector('[data-macro=tone]').value))<.02`)
	page.MustEval(`()=>{const root=document.querySelector('.ss-app');root.classList.remove('ss-library-open');document.querySelector('[data-action=library]').click();}`)
	waitForJSBool(t, page, `()=>getComputedStyle(document.querySelector('.ss-library')).visibility==='visible'`)
	check("library drawer opens", `()=>document.querySelector('.ss-app').classList.contains('ss-library-open')`)
	check("reduced motion respected", `()=>matchMedia('(prefers-reduced-motion: reduce)').matches&&getComputedStyle(document.querySelector('.ss-xy-dot')).animationName==='none'`)
	page.MustEval(`()=>document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:true}}))`)
	check("live readonly revocation", `()=>document.querySelector('[data-action=record]').disabled && document.querySelector('[data-action=save]').disabled`)
	page.MustEval(`()=>document.dispatchEvent(new CustomEvent('aurago:auth-ended'))`)
	check("logout disposes editor", `()=>SynthStudioApp.instances.size===0`)
	check("no unhandled browser errors", `()=>fixtureErrors.length===0`)
}

// clickSynthClip clicks the first clip. A new window width draws the clips again, so the one just found may already be
// gone when the click arrives. rod waits for a vanished element until the page deadline, so each try has its own limit:
// without one, the next try never started.
func clickSynthClip(t *testing.T, page *rod.Page) {
	t.Helper()
	var err error
	for range 5 {
		if err = rod.Try(func() { page.MustElement(".ss-clip").Timeout(5 * time.Second).MustClick() }); err == nil {
			return
		}
	}
	t.Fatalf("click a clip: %v", err)
}
