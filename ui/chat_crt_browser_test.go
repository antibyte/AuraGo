package ui

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"image"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/launcher"
	"github.com/go-rod/rod/lib/proto"
	_ "golang.org/x/image/webp"
)

func TestRetroCRTEmbeddedPartsAndLocales(t *testing.T) {
	const path = "img/crt/"
	// Width and height of the shipped pictures; frames and their order are a contract with the style sheet.
	total := 0
	for name, want := range map[string][2]int{
		"key.webp": {144, 288}, "key-small.webp": {104, 208}, "knob.webp": {2160, 240}, "button-round.webp": {88, 176},
		"meter.webp": {416, 280}, "meter-glass.webp": {416, 280}, "well.webp": {416, 192}, "drive.webp": {416, 296},
		"vent.webp": {416, 28}, "screw.webp": {64, 32}, "badge.webp": {296, 48},
		"poster-green.webp": {1440, 919}, "poster-amber.webp": {1440, 919}, "poster-white.webp": {1440, 919},
	} {
		data, err := Content.ReadFile(path + name)
		if err != nil {
			t.Fatal(err)
		}
		cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
		if err != nil {
			t.Fatalf("invalid embedded image %s: %v", name, err)
		}
		if got := [2]int{cfg.Width, cfg.Height}; got != want {
			t.Errorf("%s is %v, want %v", name, got, want)
		}
		if !strings.HasPrefix(name, "poster-") {
			total += len(data)
		}
	}
	if total > 250<<10 {
		t.Errorf("control parts have %d bytes, the budget is 250 KB", total)
	}
	if data, err := Content.ReadFile(path + "CREDITS.md"); err != nil || !bytes.Contains(data, []byte("assets/chat-crt/build_parts.py")) {
		t.Error("missing credits of the Retro CRT parts")
	}
	locales, err := Content.ReadDir("lang/chat")
	if err != nil {
		t.Fatal(err)
	}
	for _, locale := range locales {
		var dict map[string]string
		data, err := Content.ReadFile("lang/chat/" + locale.Name())
		if err != nil || json.Unmarshal(data, &dict) != nil || dict["chat.theme_retro_crt"] == "" || dict["chat.crt_title"] == "" || dict["chat.soundscape_sound_degauss"] == "" {
			t.Errorf("Retro CRT label missing in %s", locale.Name())
		}
	}
}

// Use the actual Chat DOM, picker and theme loader. Only backend data and submission are
// fixtures; the WebGL renderer and requestAnimationFrame are real. Menus, drawers and the
// speech dialog run through the rail shared with Galaxy and are covered by its smoke test.
func TestRetroCRTBrowserSmoke(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	bin, ok := browserExecutable()
	if !ok {
		browserSmokeUnavailable(t, "Chrome or Edge required")
	}
	extract := func(path, pattern string) string {
		s := regexp.MustCompile(pattern).FindString(readDesktopAssetText(t, path))
		if s == "" {
			t.Fatalf("missing fixture source %s in %s", pattern, path)
		}
		return s
	}
	controls := extract("js/chat/main/state-dom.js", `(?ms)^function bindHeaderActivation\(.*?^}`) + "\n" +
		extract("js/chat/main/state-dom.js", `(?ms)^function applyChatIcon\(.*?^}`) + "\n" +
		extract("js/chat/main/bootstrap.js", `(?ms)^const THEME_ICON_KEYS = \{.*?^};`) + "\n" +
		extract("js/chat/main/bootstrap.js", `(?ms)^function initChatThemePicker\(.*?^}`)
	controls += "\nconst _desktopMQ=window.matchMedia('(min-width:768px)'); const composerPanel=document.getElementById('composer-panel'),composerMoreBtn=document.getElementById('composer-more-btn'); function closeMoodFeedbackRow(){} function closeCheatsheetPicker(){}\n" +
		extract("js/chat/main/i18n-ui-chrome.js", `(?ms)^function isDesktopView\(.*?^}`) + "\n" +
		extract("js/chat/main/i18n-ui-chrome.js", `(?ms)^function closeComposerPanel\(.*?^}`) + "\n" +
		extract("js/chat/main/i18n-ui-chrome.js", `(?ms)^function toggleComposerPanel\(.*?^}`) + "\n" +
		extract("js/chat/main/composer-uploads.js", `(?ms)^if \(composerMoreBtn && composerPanel\) \{.*?^}`) + "\n" +
		extract("js/chat/main/composer-uploads.js", `(?ms)^if \(composerPanel\) \{.*?^}`)
	scene := strings.Replace(readDesktopAssetText(t, "js/chat/crt-scene.js"), "    window.AuraGoCrt =", `
    window.__crt = {get runtime(){return runtime}, regulate, levels: LADDER.length};
    window.AuraGoCrt =`, 1)
	scene = strings.Replace(scene, "await rt.tube.compile();", "await window.__gate(); await rt.tube.compile();", 1)
	scene = strings.ReplaceAll(scene, "requestAnimationFrame(", "window.__crtRequestFrame(")
	scene = strings.ReplaceAll(scene, "cancelAnimationFrame(", "window.__crtCancelFrame(")
	html := regexp.MustCompile(`(?s)<script\b[^>]*>.*?</script>`).ReplaceAllString(readDesktopAssetText(t, "index.html"), "")
	html = regexp.MustCompile(`\{\{[^}]*\}\}`).ReplaceAllString(html, "")
	fixture := `<script>
document.documentElement.lang='de';window.BUILD_VERSION='crt-browser-test';window.I18N=Object.assign(` + readDesktopAssetText(t, "lang/common/de.json") + `,` + readDesktopAssetText(t, "lang/chat/de.json") + `);
window.__errors=[];addEventListener('error',e=>__errors.push(e.message));
const error=console.error;console.error=(...a)=>{__errors.push(a.join(' '));error(...a)};
window.__gate=()=>location.search.includes('broken')?Promise.reject(new Error('fixture')):location.search.includes('late')?new Promise(open=>window.__open=open):Promise.resolve();
window.__sounds=[];window.AuraChatActivity={emit:(type,detail)=>__sounds.push([type,detail?.pan]),snapshot:()=>({busy:false,audio:[]})};
window.__pending=new Set();const nativeRAF=requestAnimationFrame.bind(window),nativeCancel=cancelAnimationFrame.bind(window);
window.__crtRequestFrame=fn=>{const id=nativeRAF(t=>{__pending.delete(id);fn(t)});__pending.add(id);return id};
window.__crtCancelFrame=id=>{__pending.delete(id);nativeCancel(id)};
if(location.search.includes('no-webgl')){const get=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(kind,...args){return /webgl/.test(kind)?null:get.call(this,kind,...args)}}
</script>
<script src="/js/shared/prepaint-theme.js?v=crt-browser-test"></script>
<script src="/js/shared/shared-core.js"></script><script>window.AuraSSE=(()=>{const map={};return {connect:()=>{},isConnected:()=>true,on:(type,fn)=>(map[type]??=new Set()).add(fn),off:(type,fn)=>map[type]?.delete(fn),send:(type,data)=>[...(map[type]||[])].forEach(fn=>fn(data)),count:()=>Object.values(map).reduce((n,set)=>n+set.size,0)}})();</script><script src="/js/shared/lazy-assets.js"></script>
<script src="/js/shared/shared-chat.js"></script><script src="/js/chat/ui-icons.js"></script>
<script src="/js/realtime-speech/provider-common.js"></script><script src="/js/realtime-speech/core.js"></script>
<script src="/js/realtime-speech/panel.js"></script><script src="/js/realtime-speech/webchat.js"></script>
<script src="/js/chat/modules/session-drawer.js"></script><script src="/js/chat/modules/integrations-drawer.js"></script>
<script>` + controls + `
document.querySelectorAll('[data-i18n]').forEach(el=>el.textContent=t(el.dataset.i18n));
document.querySelectorAll('[data-i18n-aria-label]').forEach(el=>el.setAttribute('aria-label',t(el.dataset.i18nAriaLabel)));
document.querySelector('.greeting-text').textContent=t('chat.greeting');
document.getElementById('user-input').placeholder=t('chat.input_placeholder');
document.getElementById('tokenCounter').textContent='0 Token';
document.getElementById('moodText').textContent='Fokussiert';
AuraChatIcons.applyIcon(document.getElementById('moodEmoji'),'target');
document.getElementById('personality-label').textContent='Thinker';
document.getElementById('personality-current-icon').src='/img/personas/thinker.png';
document.getElementById('moodToggle').style.display='flex';
document.getElementById('debug-pill').classList.add('is-hidden');
document.getElementById('connectionPill').textContent='Verbunden';
document.getElementById('logout-btn').classList.remove('is-hidden');
document.getElementById('logout-btn').textContent=t('chat.logout_label');
document.getElementById('warnings-badge').classList.remove('is-hidden');
document.getElementById('warnings-badge').textContent='3';
document.getElementById('chat-form').addEventListener('submit',e=>{e.preventDefault();window.__submitted=document.getElementById('user-input').value});
SessionDrawer.init();initTheme();initChatThemePicker();
</script><script src="/js/chat/robot-mascot.js"></script><script src="/js/chat/theme-effects.js"></script>`
	html = strings.Replace(html, "</body>", fixture+"</body>", 1)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		switch r.URL.Path {
		case "/":
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			_, _ = w.Write([]byte(html))
		case "/js/chat/crt-scene.js":
			w.Header().Set("Content-Type", "application/javascript")
			_, _ = w.Write([]byte(scene))
		case "/api/realtime-speech/config", "/api/realtime-speech/catalog":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"enabled":true,"profiles":[{"id":"local","name":"Live fixture","provider":"speech_lab","enabled":true}]}`))
		case "/api/chat/sessions", "/api/chat/sessions/default", "/api/integrations/webhosts":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"sessions":[],"webhosts":[],"session":{"id":"default"}}`))
		default:
			http.FileServer(http.FS(Content)).ServeHTTP(w, r)
		}
	}))
	defer server.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Minute)
	defer cancel()
	l := launcher.New().Context(ctx).Bin(bin).Headless(true).NoSandbox(true).Set("enable-unsafe-swiftshader")
	url := l.MustLaunch()
	defer func() { l.Kill(); l.Cleanup() }()
	b := rod.New().Context(ctx).ControlURL(url).MustConnect()
	defer b.Close()
	p := b.MustPage("about:blank")
	defer p.Close()
	reduce := func(value string) {
		t.Helper()
		if err := (proto.EmulationSetEmulatedMedia{Features: []*proto.EmulationMediaFeature{{Name: "prefers-reduced-motion", Value: value}}}).Call(p); err != nil {
			t.Fatal(err)
		}
	}
	check := func(js, message string) {
		t.Helper()
		if !p.MustEval(js).Bool() {
			t.Error(message)
		}
	}
	ready := func() {
		t.Helper()
		if err := p.Timeout(90 * time.Second).Wait(rod.Eval(`() => window.__crt?.runtime?.ready && __crt.runtime.canvas.classList.contains('is-ready')`)); err != nil {
			t.Fatalf("scene not ready: %v; page errors: %s", err, p.MustEval(`() => __errors.join(' | ')`).Str())
		}
	}
	artifact := func(name string) {
		if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" {
			if err := os.MkdirAll(dir, 0755); err != nil {
				t.Fatal(err)
			}
			p.MustScreenshot(filepath.Join(dir, name+".png"))
		}
	}
	// A small window: a machine without a graphics card draws every pixel by hand.
	p.MustSetViewport(960, 540, 1, false)
	reduce("no-preference")
	p.MustNavigate(server.URL).MustWaitLoad()
	// The page itself listens to the event stream as well. Only what the theme adds has to go with it.
	listeners := p.MustEval(`() => AuraSSE.count()`).Int()
	p.MustElement("#chat-theme-btn").MustClick()
	p.MustElement(`.chat-theme-option[data-theme="retro-crt"]`).MustClick()
	ready()
	check(`() => localStorage.getItem('aurago-theme')==='retro-crt' && document.querySelector('#chat-theme-icon').dataset.chatIcon==='theme-retro-crt' && !!document.querySelector('.crt-nav') && __sounds.some(x=>x[0]==='scene:power')`, "picker, persistence, icon, navigation or the switch failed")
	p.MustReload().MustWaitLoad()
	ready()
	check(`() => document.documentElement.dataset.theme==='retro-crt' && document.documentElement.dataset.crtPhosphor==='green' && document.documentElement.dataset.crtEffect==='1' && __pending.size===1`, "reload failed or duplicated scheduler")
	// The housing follows the style sheet.
	check(`() => {
        const css=getComputedStyle(document.documentElement),px=n=>parseFloat(css.getPropertyValue('--crt-'+n)),g=AuraGoCrt.debug().glass;
        return g.x===px('left') && g.y===px('top') && g.w===innerWidth-px('left')-px('right') && g.h===innerHeight-px('top')-px('bottom');
    }`, "the glass does not follow the style sheet")
	// The chat drives the picture. The steps are advanced by hand, without waiting for real time.
	check(`() => {
        const first=AuraGoCrt.debug({level:__crt.levels-1,on:1,seconds:1});
        return first.on===1 && first.things===0 && first.sparks===0 && first.waves===0 && !first.busy && first.tear===0 && first.center.every(Number.isFinite);
    }`, "the picture was not calm at rest")
	check(`() => {
        __sounds.length=0;const s=AuraGoCrt,names=()=>__sounds.map(x=>x[0]);
        const sent=s.debug({chat:'sent'}),busy=s.debug({chat:'busy',seconds:1});
        if(!(sent.waves>0 && busy.busy && busy.signal>0.4 && names().includes('scene:pulse')))return false;
        const started=s.debug({tool:{state:'started',tool_name:'web_search'},seconds:1});
        if(!(started.things===1 && names().includes('scene:object')))return false;
        const done=s.debug({tool:{state:'succeeded',tool_name:'web_search'},seconds:0.2});
        if(!(done.things===0 && done.sparks>0 && names().includes('scene:spark')))return false;
        s.debug({seconds:6});
        const answer=s.debug({chat:'received',seconds:0.5});
        return answer.waves>0 && !s.debug({chat:'idle'}).busy && !names().includes('scene:glitch');
    }`, "sent, busy, tools, answer or idle did not reach the picture")
	check(`() => {
        __sounds.length=0;const s=AuraGoCrt;s.debug({tool:{state:'started',tool_name:'shell'},seconds:0.5});
        const bad=s.debug({tool:{state:'failed',tool_name:'shell'},seconds:0.1}),hit=s.debug({chat:'error'}),after=s.debug({seconds:8});
        return bad.things===0 && bad.sparks>0 && bad.tear>0 && hit.tear===1 && after.tear===0 && after.sparks===0 && __sounds.some(x=>x[0]==='scene:glitch') && __sounds.every(x=>Math.abs(x[1])<=0.75);
    }`, "a failure must tear the picture and calm down again")
	// Nobody lands where there is no room beside the chat: a comet falls instead.
	check(`() => {
        const s=AuraGoCrt,r=__crt.runtime,visit=kind=>s.debug({visit:kind,seconds:0.5}).guest;
        r.nextGuest=1e9;
        if(visit('lander')!=='comet' || visit('saucer')!=='saucer' || visit('comet')!=='comet')return false;
        const {spots,strips}=r;Object.assign(r,{spots:[150,null],strips:[300,0]});
        const landed=visit('lander')==='lander';Object.assign(r,{spots,strips});
        return landed && s.debug({seconds:25}).guest==='';
    }`, "a guest did not come or did not leave")
	check(`() => {dispatchEvent(new CustomEvent('aurago:crt-degauss'));const on=AuraGoCrt.debug().wobble,off=AuraGoCrt.debug({seconds:3}).wobble;return on===1 && off===0}`, "the coil did not shake the picture")
	p.MustEval(`() => AuraGoCrt.debug({chat:'sent',tool:{state:'started',tool_name:'web_search'},seconds:1.2})`)
	artifact("crt-scene")
	check(`() => __pending.size===0 && (AuraGoCrt.sync(),__pending.size===1)`, "scene did not resume after stepping by hand")

	p.MustElement("#user-input").MustInput("Das Terminal bleibt bedienbar")
	p.MustElement("#send-btn").MustClick()
	check(`() => __submitted==='Das Terminal bleibt bedienbar'`, "composer blocked by graphics")
	check(`() => !!document.elementFromPoint(innerWidth/2,innerHeight/2)?.closest('#chat-box,.app-main,body') && getComputedStyle(document.getElementById('crt-scene')).pointerEvents==='none'`, "the scene takes clicks away from the chat")

	for i := 0; i < 2; i++ {
		check(`() => {window.__old=__crt.runtime;const more=AuraSSE.count();setChatTheme('dark');return more>`+strconv.Itoa(listeners)+` && AuraSSE.count()===`+strconv.Itoa(listeners)+` && __crt.runtime===null && __pending.size===0 && !document.querySelector('#crt-scene,.crt-nav,.crt-status,.crt-welcome,.crt-glyph,.crt-instruments,.crt-picture-row') && __old.gl.isContextLost()}`, "theme exit left parts of the theme, listeners or GPU resources")
		p.MustEval(`() => setChatTheme('retro-crt')`)
		ready()
		check(`() => __pending.size===1 && document.querySelectorAll('#crt-scene').length===1 && document.querySelectorAll('.crt-status').length===1 && document.querySelectorAll('.crt-picture-row').length===1`, "theme restart duplicated something")
	}
	p.MustEval(`() => {Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));window.__paused=__crt.runtime.now}`)
	check(`() => __pending.size===0 && __crt.runtime.now===__paused`, "hidden tab did not pause")
	p.MustEval(`() => {delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))}`)
	check(`() => __pending.size===1`, "visible tab did not resume")
	// The governor: slow pictures lower the level step by step, a single hitch does not.
	check(`() => {
        const r=__crt.runtime,feed=(frame,n,gpu=null)=>{for(let i=0;i<n;i++)__crt.regulate(r,gpu,frame)},calm=()=>Object.assign(r.stats,{time:0,frames:0,gpu:0,gpuFrames:0});
        // A remote session at 32 pictures a second with an idle graphics card keeps the full sharpness.
        r.level=0;calm();feed(31,300,2);if(r.level!==0)return false;
        r.level=__crt.levels-2;calm();
        feed(400,20);if(r.level!==__crt.levels-2)return false;
        feed(33,120);if(r.level!==__crt.levels-2)return false;
        feed(70,120);
        return r.level===__crt.levels-1;
    }`, "the governor did not follow the load")

	p.MustEval(`() => {window.__gl=__crt.runtime.gl;window.__loss=__gl.getExtension('WEBGL_lose_context');__loss.loseContext()}`)
	p.MustWait(`() => __crt.runtime.lost`)
	check(`() => __pending.size===0 && !__crt.runtime.canvas.classList.contains('is-ready')`, "context loss did not reveal the glass below")
	p.MustEval(`() => __loss.restoreContext()`)
	ready()
	check(`() => __crt.runtime.gl!==__gl`, "context restore failed to recreate resources")
	reduce("reduce")
	p.Timeout(30 * time.Second).MustWait(`() => __crt.runtime?.still && __crt.runtime.ready`)
	check(`() => __pending.size===0 && AuraGoCrt.debug().on===1 && !getComputedStyle(document.documentElement).getPropertyValue('--crt-poster').trim()`, "reduced motion must show one still picture without a running loop")
	check(`() => __errors.length===0`, "unexpected browser errors: "+p.MustEval(`() => __errors.join(' | ')`).Str())

	// Layout over the still picture.
	for _, size := range [][2]int{{1920, 1080}, {1180, 800}, {768, 1024}, {390, 844}} {
		p.MustSetViewport(size[0], size[1], 1, size[0] < 768)
		p.MustReload().MustWaitLoad()
		p.Timeout(15 * time.Second).MustWait(`() => window.__crt?.runtime?.ready && !!document.querySelector('.crt-nav')`)
		p.MustEval(`async () => {await document.fonts.ready; await new Promise(r=>setTimeout(r,300))}`)
		if small := p.MustEval(`() => {
            const buttons=[...document.querySelectorAll('.app-header button:not(.chat-theme-option),#chat-form > button,.crt-nav > a,.crt-nav > button,.crt-knob,.crt-degauss')].filter(e=>e.getClientRects().length && getComputedStyle(e).visibility!=='hidden');
            return buttons.map(e=>[e.id||e.getAttribute('aria-label'),e.getBoundingClientRect()]).filter(([,r])=>r.width<44||r.height<44).map(([n,r])=>n+' '+r.width.toFixed(1)+'x'+r.height.toFixed(1)).concat(document.body.scrollWidth>innerWidth?['page wider than window']:[]).join(', ');
        }`).Str(); small != "" {
			t.Errorf("touch targets below 44px or overflow at %v: %s", size, small)
		}
		// Header, greeting and composer lie on the glass, the keys beside or below it.
		check(`() => {
            const css=getComputedStyle(document.documentElement),px=n=>parseFloat(css.getPropertyValue('--crt-'+n)),box=e=>document.querySelector(e).getBoundingClientRect();
            const glass={left:px('left'),top:px('top'),right:innerWidth-px('right'),bottom:innerHeight-px('bottom')},inside=r=>r.left>=glass.left && r.right<=glass.right && r.top>=glass.top-1 && r.bottom<=glass.bottom+1;
            const nav=box('.crt-nav');
            return ['.app-header','.greeting-row','#chat-form','#send-btn'].every(e=>inside(box(e))) && (innerWidth<768 ? nav.top>=glass.bottom : nav.right<=glass.left);
        }`, fmt.Sprintf("header, greeting or composer left the glass at %v", size))
		if size[0] == 1920 {
			// The panel: knobs, drive and instruments, with real values only.
			check(`() => {
                const panel=document.querySelector('.crt-instruments'),knob=panel.querySelector('[data-crt-setting="phosphor"] button'),html=document.documentElement,ink=()=>AuraGoCrt.debug().ink.join();
                const text=()=>panel.querySelector('.crt-meter').textContent+panel.querySelector('.crt-levels').textContent;
                if(/\d\s*%/.test(text()))return false;
                const green=ink();__sounds.length=0;knob.click();
                if(!(html.dataset.crtPhosphor==='amber' && localStorage.getItem('aurago.crt.phosphor')==='amber' && ink()!==green && __sounds.some(x=>x[0]==='scene:knob')))return false;
                knob.click();knob.click();
                return html.dataset.crtPhosphor==='green' && ink()===green;
            }`, "the panel invented a number or the phosphor knob did not switch and come round")
			check(`() => {
                const drive=document.querySelector('.crt-drive'),act=(state,name)=>AuraSSE.send('agent_action',{state,tool_name:name,id:name});
                __sounds.length=0;act('started','web_search');
                if(!(drive.dataset.state==='in' && drive.textContent.includes('web_search') && __sounds.some(x=>x[0]==='scene:disk')))return false;
                act('succeeded','web_search');if(drive.dataset.state!=='ok')return false;
                act('started','shell');act('failed','shell');
                return drive.dataset.state==='failed';
            }`, "the disk drive did not follow the tools")
			check(`() => {
                AuraSSE.send('system_metrics',{available:{cpu:true,memory:true,disk:false,network:false},cpu:{usage_percent:42},memory:{used_percent:61,used:1,total:2},disk:{used_percent:0},network:{}});
                const meter=document.querySelector('.crt-meter').textContent,[memory,disk]=[...document.querySelectorAll('.crt-bar')].map(e=>e.textContent);
                return meter.includes('42') && memory.includes('61') && !/\d/.test(disk);
            }`, "the instruments do not show the measured values")
			t.Run("music", func(t *testing.T) { checkRetroCRTMusic(t, p) })
		}
		if size[0] < 1024 {
			check(`() => {document.getElementById('composer-more-btn').click();const picks=[...document.querySelectorAll('.crt-picture-row button')];return picks.length===3 && picks.every(e=>{const r=e.getBoundingClientRect();return r.height>=44 && r.width>=44 && r.right<=innerWidth})}`, fmt.Sprintf("the picture row in the tools menu is incomplete at %v", size))
			p.MustEval(`() => document.getElementById('composer-more-btn').click()`)
		}
		artifact(fmt.Sprintf("crt-greeting-%dx%d", size[0], size[1]))
	}
	p.MustSetViewport(960, 540, 1, false)
	reduce("no-preference")
	for _, mode := range []string{"broken", "no-webgl", "late"} {
		p.MustNavigate(server.URL + "/?" + mode)
		if mode == "late" {
			p.Timeout(30 * time.Second).MustWait(`() => window.__crt?.runtime && !__crt.runtime.ready && !!window.__open`)
			p.MustEval(`() => setChatTheme('dark')`)
			// Let the delayed shaders finish after the theme has gone.
			p.MustEval(`() => {__open();return new Promise(resolve=>setTimeout(resolve,1500))}`)
		} else {
			p.MustWaitLoad()
			p.Timeout(60 * time.Second).MustWait(`() => window.__crt && !__crt.runtime`)
			check(`async () => {const image=new Image();image.src=getComputedStyle(document.body,'::before').backgroundImage.match(/url\("([^"]+)/)[1];await image.decode();return image.naturalWidth===1440 && image.src.includes('poster-green')}`, "complete still picture missing")
		}
		check(`() => !document.querySelector('#crt-scene') && __pending.size===0`, "fallback or late load activated a discarded renderer: "+mode)
	}
}

// Keep the real audio elements and clock. Seek past the middle of each song so
// the test covers a full shuffle round and its handover without waiting minutes.
func checkRetroCRTMusic(t *testing.T, p *rod.Page) {
	p.MustEval(`async () => {
        await AuraLazyAssets.loadScript('/js/chat/soundscape.js');
        const AudioElement = window.Audio;
        const songs = window.__songs = [];
        window.Audio = function (...args) {
            const el = new AudioElement(...args);
            el.addEventListener('playing', () => {
                const last = songs.at(-1)?.el;
                if (last === el) return; // resuming after a seek
                songs.push({el, src:new URL(el.currentSrc).pathname, overlap:!!last && !last.paused && !last.ended});
            });
            return el;
        };
    }`)
	p.MustElement("#chat-soundscape-btn").MustClick()
	p.MustElement("#chat-soundscape-switch").MustClick()
	for i := 1; i <= 4; i++ {
		err := p.Timeout(15 * time.Second).Wait(rod.Eval(`n => __songs.length === n &&
            __songs.at(-1).el.currentTime > .1 && __songs.at(-1).el.duration > 60 &&
            document.querySelector('#chat-soundscape-btn').dataset.state === 'playing'`, i))
		if err != nil {
			t.Fatalf("song %d did not play: %v, status: %s", i, err, p.MustElement("#chat-soundscape-status").MustText())
		}
		if i < 4 {
			p.MustEval(`() => {const el = __songs.at(-1).el; el.currentTime = el.duration - 5}`)
		}
	}
	if !p.MustEval(`() => {
        const tracks = __songs.map(song => song.src);
        return new Set(tracks.slice(0, 3)).size === 3 && tracks[2] !== tracks[3] &&
            tracks.every(src => src.startsWith('/img/soundscapes/retro-crt/')) &&
            __songs.slice(1).every(song => song.overlap);
    }`).Bool() {
		t.Errorf("expected three distinct CRT songs with overlapping handovers: %s",
			p.MustEval(`() => JSON.stringify(__songs.map(({src, overlap}) => ({src, overlap})))`).Str())
	}
	p.MustElement("#chat-soundscape-switch").MustClick()
	p.Timeout(5 * time.Second).MustWait(`() => __songs.every(song => song.el.paused) &&
        document.querySelector('#chat-soundscape-btn').dataset.state === 'off'`)
	p.MustElement("#chat-soundscape-btn").MustClick()
}
