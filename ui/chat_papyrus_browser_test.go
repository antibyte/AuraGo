package ui

import (
	"context"
	"fmt"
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
)

// Use the actual Chat DOM, picker and theme loader. Only backend data and submission are
// fixtures; the pictures, WebGL and requestAnimationFrame are real. Menus, drawers and
// the speech dialog run through the rail shared with Galaxy and are covered by its smoke test.
func TestPapyrusBrowserSmoke(t *testing.T) {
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
	scene := strings.Replace(readDesktopAssetText(t, "js/chat/papyrus-scene.js"), "    window.AuraGoPapyrus =", `
    window.__papy = {get runtime(){return runtime}};
    window.AuraGoPapyrus =`, 1)
	scene = strings.Replace(scene, "rt.paint = AuraPapyrusWorld.create(", "await window.__gate(); alive(); rt.paint = AuraPapyrusWorld.create(", 1)
	scene = strings.ReplaceAll(scene, "requestAnimationFrame(", "window.__papyRequestFrame(")
	scene = strings.ReplaceAll(scene, "cancelAnimationFrame(", "window.__papyCancelFrame(")
	html := regexp.MustCompile(`(?s)<script\b[^>]*>.*?</script>`).ReplaceAllString(readDesktopAssetText(t, "index.html"), "")
	html = regexp.MustCompile(`\{\{[^}]*\}\}`).ReplaceAllString(html, "")
	fixture := `<script>
document.documentElement.lang='de';window.BUILD_VERSION='papyrus-browser-test';window.I18N=Object.assign(` + readDesktopAssetText(t, "lang/common/de.json") + `,` + readDesktopAssetText(t, "lang/chat/de.json") + `);
window.__errors=[];addEventListener('error',e=>__errors.push(e.message));
const error=console.error;console.error=(...a)=>{__errors.push(a.join(' '));error(...a)};
window.__gate=()=>location.search.includes('broken')?Promise.reject(new Error('fixture')):location.search.includes('late')?new Promise(open=>window.__open=open):Promise.resolve();
window.__sounds=[];window.AuraChatActivity={emit:(type,detail)=>__sounds.push([type,detail?.pan]),snapshot:()=>({busy:false,audio:[]})};
window.__pending=new Set();const nativeRAF=requestAnimationFrame.bind(window),nativeCancel=cancelAnimationFrame.bind(window);
window.__papyRequestFrame=fn=>{const id=nativeRAF(t=>{__pending.delete(id);fn(t)});__pending.add(id);return id};
window.__papyCancelFrame=id=>{__pending.delete(id);nativeCancel(id)};
if(location.search.includes('old')){const get=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(kind,...more){return /webgl/.test(kind)?null:get.call(this,kind,...more)}}
</script>
<script src="/js/shared/prepaint-theme.js?v=papyrus-browser-test"></script>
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
		case "/js/chat/papyrus-scene.js":
			w.Header().Set("Content-Type", "application/javascript")
			_, _ = w.Write([]byte(scene))
		case "/api/auth/status":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"enabled":true,"authenticated":true}`))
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
		if err := p.Timeout(90 * time.Second).Wait(rod.Eval(`() => window.__papy?.runtime?.ready && __papy.runtime.canvas.classList.contains('is-ready')`)); err != nil {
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
	p.MustSetViewport(1280, 720, 1, false)
	reduce("no-preference")
	p.MustNavigate(server.URL).MustWaitLoad()
	// The page itself listens to the event stream as well. Only what the theme adds has to go with it.
	listeners := p.MustEval(`() => AuraSSE.count()`).Int()
	p.MustElement("#chat-theme-btn").MustClick()
	p.MustElement(`.chat-theme-option[data-theme="papyrus"]`).MustClick()
	ready()
	check(`() => localStorage.getItem('aurago-theme')==='papyrus' && document.querySelector('#chat-theme-icon').dataset.chatIcon==='theme-papyrus' && !!document.querySelector('.papy-nav') && !!document.querySelector('.papy-status')`, "picker, persistence, icon, rail or status plate failed")
	p.MustReload().MustWaitLoad()
	ready()
	check(`() => document.documentElement.dataset.theme==='papyrus' && __pending.size===1`, "reload failed or duplicated scheduler")
	// The chat moves the painting. The steps are advanced by hand, without waiting for real time.
	check(`() => {__papy.runtime.nextGuest=1e9;const s=AuraGoPapyrus.debug({clock:12,seconds:3});return !s.busy && !s.night && !s.sealed && s.blots===0 && s.bearers.length===0 && s.gifts===0 && s.guests.length===0}`, "the painting was not calm at rest")
	check(`() => {
        __sounds.length=0;const s=AuraGoPapyrus,names=()=>__sounds.map(x=>x[0]);
        if(s.debug({chat:'sent',text:'Wann steigt der Nil?',seconds:0.1}).ibis!=='out')return false;
        const run=s.debug({chat:'start',seconds:9});if(!(run.busy && run.lively>0.9 && run.script.signs>0 && names().includes('scene:pen')))return false;
        if(s.debug({tool:'started',seconds:0.2}).bearers.length!==1)return false;
        const done=s.debug({tool:'succeeded',seconds:9});if(!(done.gifts===1 && names().includes('scene:procession') && names().includes('scene:gift')))return false;
        if(s.debug({chat:'received',seconds:0.1}).ibis!=='home')return false;
        const sealed=s.debug({seconds:1});if(!(sealed.sealed && names().includes('scene:seal')))return false;
        // Ink is only spilled when something went wrong.
        const rest=s.debug({chat:'idle',seconds:20});return !rest.busy && rest.lively<0.1 && rest.bearers.length===0 && rest.gifts===1 && !names().includes('scene:spill');
    }`, "sent, busy, tools, answer or idle did not reach the painting")
	check(`() => {
        __sounds.length=0;const s=AuraGoPapyrus,heard=name=>__sounds.some(x=>x[0]===name);
        s.debug({tool:'started',seconds:0.2});if(!(s.debug({tool:'failed',seconds:5.5}).blots===1 && heard('scene:spill')))return false;
        const hit=s.debug({chat:'error',seconds:0.05});if(!(hit.blots>=2 && hit.pose==='fright' && !hit.busy && heard('scene:startle')))return false;
        return s.debug({seconds:25}).blots===0 && __sounds.every(x=>Math.abs(x[1])<=0.75);
    }`, "a failure must spill ink that dries again")
	check(`() => {
        const s=AuraGoPapyrus,c=document.getElementById('papyrus-scene'),gl=c.getContext('webgl2'),mean=clock=>{s.debug({clock});const d=new Uint8Array(c.width*c.height*4);gl.readPixels(0,0,c.width,c.height,gl.RGBA,gl.UNSIGNED_BYTE,d);let sum=0;for(let i=0;i<d.length;i+=64)sum+=d[i]+d[i+1]+d[i+2];return sum/(d.length/64)/3};
        const noon=mean(12.5),night=mean(0),dark=s.debug().night;return noon>110 && night<noon-30 && night>20 && dark && !s.debug({clock:7}).night;
    }`, "the light does not follow the hour")
	check(`() => ['scarab','crocodile','flock','dragonfly','winged','hoopoe','owl','hawk','duck'].every(kind=>AuraGoPapyrus.debug({clock:21,visit:kind,seconds:0.5}).guests.includes(kind))`, "a visitor is missing")
	artifact("papyrus-night")
	p.MustEval(`() => AuraGoPapyrus.debug({clock:10,chat:'busy',tool:'started',seconds:3})`)
	artifact("papyrus-busy")
	check(`() => __pending.size===0 && (AuraGoPapyrus.sync(),__pending.size===1)`, "scene did not resume after stepping by hand")

	// The tools menu belongs to the composer at every width, not to the inline desktop toolbar.
	check(`() => {const more=document.getElementById('composer-more-btn'),panel=document.getElementById('composer-panel');more.click();const open=!panel.classList.contains('is-hidden') && panel.getBoundingClientRect().height>100;more.click();return open && panel.classList.contains('is-hidden')}`, "the tools menu does not open")
	p.MustElement("#user-input").MustInput("Der Schreiber hört zu")
	p.MustElement("#send-btn").MustClick()
	check(`() => __submitted==='Der Schreiber hört zu'`, "composer blocked by graphics")
	check(`() => getComputedStyle(document.getElementById('papyrus-scene')).pointerEvents==='none'`, "the scene takes clicks away from the chat")

	for i := 0; i < 2; i++ {
		check(`() => {const more=AuraSSE.count();setChatTheme('dark');return more>`+strconv.Itoa(listeners)+` && AuraSSE.count()===`+strconv.Itoa(listeners)+` && __papy.runtime===null && __pending.size===0 && !document.querySelector('#papyrus-scene,.papy-nav,.papy-status')}`, "theme change left canvas, rail, status plate, frames or listeners")
		p.MustEval(`() => setChatTheme('papyrus')`)
		ready()
		check(`() => __pending.size===1 && document.querySelectorAll('#papyrus-scene').length===1 && document.querySelectorAll('.papy-nav').length===1`, "theme restart duplicated something")
	}
	p.MustEval(`() => {Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));window.__paused=__papy.runtime.now}`)
	check(`() => __pending.size===0 && __papy.runtime.now===__paused`, "hidden tab did not pause")
	p.MustEval(`() => {delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))}`)
	check(`() => __pending.size===1`, "visible tab did not resume")
	// A lost graphics context shows the still picture until the scene is back.
	p.MustEval(`() => {window.__lose=__papy.runtime.gl.getExtension('WEBGL_lose_context');__lose.loseContext()}`)
	p.Timeout(20 * time.Second).MustWait(`() => __papy.runtime?.lost && __pending.size===0 && document.documentElement.style.getPropertyValue('--papy-poster').includes('poster.webp')`)
	p.MustEval(`() => {__lose.restoreContext()}`)
	ready()
	reduce("reduce")
	p.Timeout(30 * time.Second).MustWait(`() => __papy.runtime?.still && __papy.runtime.ready`)
	check(`() => {const before=__sounds.length;dispatchEvent(new CustomEvent('aurago:chat-activity',{detail:{type:'received'}}));return __pending.size===0 && !AuraGoPapyrus.debug().ibis && __sounds.length===before}`, "reduced motion must show one still picture without a running loop")
	check(`() => __errors.length===0`, "unexpected browser errors: "+p.MustEval(`() => __errors.join(' | ')`).Str())

	// Layout over the still picture.
	for _, size := range [][2]int{{1920, 1080}, {1180, 800}, {768, 1024}, {390, 844}} {
		p.MustSetViewport(size[0], size[1], 1, size[0] < 768)
		p.MustReload().MustWaitLoad()
		p.Timeout(30 * time.Second).MustWait(`() => window.__papy?.runtime?.ready && !!document.querySelector('.papy-nav')`)
		p.MustEval(`async () => {await document.fonts.ready; await new Promise(r=>setTimeout(r,300))}`)
		if small := p.MustEval(`() => {
            const buttons=[...document.querySelectorAll('.app-header button:not(.chat-theme-option),#chat-form > button,.papy-nav > a,.papy-nav > button')].filter(e=>e.getClientRects().length && getComputedStyle(e).visibility!=='hidden');
            return buttons.map(e=>[e.id||e.getAttribute('aria-label'),e.getBoundingClientRect()]).filter(([,r])=>r.width<44||r.height<44).map(([n,r])=>n+' '+r.width.toFixed(1)+'x'+r.height.toFixed(1)).concat(document.body.scrollWidth>innerWidth?['page wider than '+innerWidth]:[]).join(', ');
        }`).Str(); small != "" {
			t.Errorf("touch targets below 44px or overflow at %v: %s", size, small)
		}
		check(`() => {const m=document.getElementById('papyrus-scene').getBoundingClientRect();return m.left===0 && m.top===0 && m.width>=innerWidth && m.height>=innerHeight}`, fmt.Sprintf("the scene does not fill the page at %v", size))
		check(`() => AuraGoPapyrus.debug().script.signs>0`, fmt.Sprintf("no hieroglyphs on the wall at %v", size))
		artifact(fmt.Sprintf("papyrus-greeting-%dx%d", size[0], size[1]))

		// Only the trigger sits on lapis. The open menu labels sit on light paper.
		p.MustElement("#radialTrigger").MustClick()
		p.Timeout(5 * time.Second).MustWait(`() => {
			const last = document.querySelector('#radialMenu.open #radialLogout:not(.is-hidden)');
			return last && getComputedStyle(last).opacity === '1';
		}`)
		if low := p.MustEval(localWikipediaLowContrastJS, []string{
			".radial-item.active .radial-item-label",
			"a.radial-item:not(.active) .radial-item-label",
			"#radialLogout .radial-item-label",
		}).Str(); low != "" {
			t.Errorf("radial menu label contrast below 4.5:1 at %v: %s", size, low)
		}
		artifact(fmt.Sprintf("papyrus-menu-%dx%d", size[0], size[1]))
	}
	p.MustSetViewport(1280, 720, 1, false)
	reduce("no-preference")
	for _, mode := range []string{"broken", "old", "late"} {
		p.MustNavigate(server.URL + "/?" + mode)
		if mode == "late" {
			p.Timeout(30 * time.Second).MustWait(`() => window.__papy?.runtime && !__papy.runtime.ready && !!window.__open`)
			p.MustEval(`() => setChatTheme('dark')`)
			// Let the delayed pictures arrive after the theme has gone.
			p.MustEval(`() => {__open();return new Promise(resolve=>setTimeout(resolve,800))}`)
		} else {
			p.MustWaitLoad()
			p.Timeout(30 * time.Second).MustWait(`() => window.__papy && !__papy.runtime && !!document.documentElement.style.getPropertyValue('--papy-poster')`)
			check(`() => getComputedStyle(document.body,'::before').backgroundImage.includes('/img/papyrus/poster.webp')`, "still picture missing without the scene: "+mode)
		}
		check(`() => !document.querySelector('#papyrus-scene') && __pending.size===0`, "fallback or late load activated a discarded scene: "+mode)
	}
}
