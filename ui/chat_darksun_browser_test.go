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
func TestDarkSunBrowserSmoke(t *testing.T) {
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
	scene := strings.Replace(readDesktopAssetText(t, "js/chat/dark-sun-scene.js"), "    window.AuraGoDarkSun =", `
    window.__umbra = {get runtime(){return runtime}};
    window.AuraGoDarkSun =`, 1)
	scene = strings.Replace(scene, "const world = rt.world = AuraDarkSunWorld.create(", "await window.__gate(); alive(); const world = rt.world = AuraDarkSunWorld.create(", 1)
	scene = strings.ReplaceAll(scene, "requestAnimationFrame(", "window.__umbraRequestFrame(")
	scene = strings.ReplaceAll(scene, "cancelAnimationFrame(", "window.__umbraCancelFrame(")
	html := regexp.MustCompile(`(?s)<script\b[^>]*>.*?</script>`).ReplaceAllString(readDesktopAssetText(t, "index.html"), "")
	html = regexp.MustCompile(`\{\{[^}]*\}\}`).ReplaceAllString(html, "")
	fixture := `<script>
document.documentElement.lang='de';window.BUILD_VERSION='dark-sun-browser-test';window.I18N=Object.assign(` + readDesktopAssetText(t, "lang/common/de.json") + `,` + readDesktopAssetText(t, "lang/chat/de.json") + `);
window.__errors=[];addEventListener('error',e=>__errors.push(e.message));
const error=console.error;console.error=(...a)=>{__errors.push(a.join(' '));error(...a)};
window.__gate=()=>location.search.includes('broken')?Promise.reject(new Error('fixture')):location.search.includes('late')?new Promise(open=>window.__open=open):Promise.resolve();
window.__sounds=[];window.AuraChatActivity={emit:(type,detail)=>__sounds.push([type,detail?.pan]),snapshot:()=>({busy:false,audio:[]})};
window.__pending=new Set();const nativeRAF=requestAnimationFrame.bind(window),nativeCancel=cancelAnimationFrame.bind(window);
window.__umbraRequestFrame=fn=>{const id=nativeRAF(t=>{__pending.delete(id);fn(t)});__pending.add(id);return id};
window.__umbraCancelFrame=id=>{__pending.delete(id);nativeCancel(id)};
if(location.search.includes('old')){const get=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(kind,...more){return /webgl/.test(kind)?null:get.call(this,kind,...more)}}
</script>
<script src="/js/shared/prepaint-theme.js?v=dark-sun-browser-test"></script>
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
		case "/js/chat/dark-sun-scene.js":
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
		if err := p.Timeout(90 * time.Second).Wait(rod.Eval(`() => window.__umbra?.runtime?.ready && __umbra.runtime.canvas.classList.contains('is-ready')`)); err != nil {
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
	p.MustElement(`.chat-theme-option[data-theme="dark-sun"]`).MustClick()
	ready()
	check(`() => localStorage.getItem('aurago-theme')==='dark-sun' && document.querySelector('#chat-theme-icon').dataset.chatIcon==='theme-dark-sun' && !!document.querySelector('.umbra-nav') && !!document.querySelector('.umbra-status')`, "picker, persistence, icon, rail or status plate failed")
	p.MustReload().MustWaitLoad()
	ready()
	check(`() => document.documentElement.dataset.theme==='dark-sun' && __pending.size===1`, "reload failed or duplicated scheduler")
	// The chat moves the scene. The steps are advanced by hand, without waiting for real time.
	check(`() => {__umbra.runtime.nextGuest=1e9;const s=AuraGoDarkSun.debug({clock:12,seconds:3});return !s.busy && s.flash<0.01 && s.alarm<0.01 && s.ravens===0 && s.sparks===0 && s.lit.filter(x=>x>0).length===3}`, "the observatory was not calm at rest")
	check(`() => {
        __sounds.length=0;const s=AuraGoDarkSun,heard=name=>__sounds.some(x=>x[0]==='scene:'+name),bowls=x=>x.lit.filter(v=>v>0).length;
        const calm=s.debug().speed,sent=s.debug({chat:'sent',seconds:1});if(!(sent.ravens>0 && heard('lens') && heard('ravens')))return false;
        const run=s.debug({chat:'start',seconds:4});if(!(run.busy && run.speed>calm*1.5 && heard('rings')))return false;
        if(s.debug({tool:'started',seconds:0.2}).sparks!==1 || !heard('ember'))return false;
        if(bowls(s.debug({seconds:4}))!==4 || !heard('ignite'))return false;
        const answer=s.debug({chat:'received',seconds:0.25});if(!(answer.flash>0.8 && heard('diamond')))return false;
        const rest=s.debug({chat:'idle',seconds:20});return !rest.busy && rest.flash<0.01 && rest.speed<run.speed && !heard('eruption') && !heard('hiss');
    }`, "sent, busy, tools, answer or idle did not reach the scene")
	check(`() => {
        __sounds.length=0;const s=AuraGoDarkSun,heard=name=>__sounds.some(x=>x[0]==='scene:'+name),bowls=x=>x.lit.filter(v=>v>0).length;
        s.debug({chat:'sent',seconds:0.1});s.debug({tool:'started',seconds:4});const lit=bowls(s.debug());if(bowls(s.debug({tool:'failed',seconds:0.5}))!==lit-1 || !heard('hiss'))return false;
        const hit=s.debug({chat:'error',seconds:3});if(!(hit.alarm>0.7 && !hit.busy && heard('eruption')))return false;
        return s.debug({seconds:30}).alarm<0.02 && __sounds.every(x=>Math.abs(x[1])<=0.8);
    }`, "a failure must blow out a bowl, an error must make the sun erupt and calm down again")
	check(`() => {
        const s=AuraGoDarkSun,c=document.getElementById('dark-sun-scene'),gl=c.getContext('webgl2'),mean=clock=>{s.debug({clock,seconds:0.1});const d=new Uint8Array(c.width*c.height*4);gl.readPixels(0,0,c.width,c.height,gl.RGBA,gl.UNSIGNED_BYTE,d);let r=0,b=0;for(let i=0;i<d.length;i+=64){r+=d[i];b+=d[i+2]}return [r,b].map(x=>x/(d.length/64))};
        const [nr,nb]=mean(12.5),[er,eb]=mean(19),[mr,mb]=mean(0);window.__light=[nr,nb,er,eb,mr,mb].map(Math.round);
        return nr>55 && er/eb>nr/nb*1.15 && mr<nr*0.85 && mr/mb<nr/nb && mr>18;
    }`, "the light does not follow the hour: "+p.MustEval(`() => String(window.__light||'')`).Str())
	artifact("dark-sun-night")
	p.MustEval(`() => AuraGoDarkSun.debug({clock:10,chat:'busy',tool:'started',seconds:3})`)
	artifact("dark-sun-busy")
	check(`() => __pending.size===0 && (AuraGoDarkSun.sync(),__pending.size===1)`, "scene did not resume after stepping by hand")

	// The tools menu belongs to the composer at every width, not to the inline desktop toolbar.
	check(`() => {const more=document.getElementById('composer-more-btn'),panel=document.getElementById('composer-panel');more.click();const open=!panel.classList.contains('is-hidden') && panel.getBoundingClientRect().height>100;more.click();return open && panel.classList.contains('is-hidden')}`, "the tools menu does not open")
	p.MustElement("#user-input").MustInput("Die Sternwarte hört zu")
	p.MustElement("#send-btn").MustClick()
	check(`() => __submitted==='Die Sternwarte hört zu'`, "composer blocked by graphics")
	check(`() => getComputedStyle(document.getElementById('dark-sun-scene')).pointerEvents==='none'`, "the scene takes clicks away from the chat")

	for i := 0; i < 2; i++ {
		check(`() => {const more=AuraSSE.count();setChatTheme('dark');return more>`+strconv.Itoa(listeners)+` && AuraSSE.count()===`+strconv.Itoa(listeners)+` && __umbra.runtime===null && __pending.size===0 && !document.querySelector('#dark-sun-scene,.umbra-nav,.umbra-status')}`, "theme change left canvas, rail, status plate, frames or listeners")
		p.MustEval(`() => setChatTheme('dark-sun')`)
		ready()
		check(`() => __pending.size===1 && document.querySelectorAll('#dark-sun-scene').length===1 && document.querySelectorAll('.umbra-nav').length===1`, "theme restart duplicated something")
	}
	p.MustEval(`() => {Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));window.__paused=__umbra.runtime.now}`)
	check(`() => __pending.size===0 && __umbra.runtime.now===__paused`, "hidden tab did not pause")
	p.MustEval(`() => {delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))}`)
	check(`() => __pending.size===1`, "visible tab did not resume")
	// A lost graphics context shows the still picture until the scene is back.
	p.MustEval(`() => {window.__lose=__umbra.runtime.renderer.getContext().getExtension('WEBGL_lose_context');__lose.loseContext()}`)
	p.Timeout(20 * time.Second).MustWait(`() => __umbra.runtime?.lost && __pending.size===0 && document.documentElement.style.getPropertyValue('--umbra-poster').includes('poster-')`)
	p.MustEval(`() => {__lose.restoreContext()}`)
	ready()
	reduce("reduce")
	p.Timeout(30 * time.Second).MustWait(`() => __umbra.runtime?.still && __umbra.runtime.ready`)
	check(`() => {const before=__sounds.length;dispatchEvent(new CustomEvent('aurago:chat-activity',{detail:{type:'received'}}));return __pending.size===0 && AuraGoDarkSun.debug().flash===0 && __sounds.length===before}`, "reduced motion must show one still picture without a running loop")
	check(`() => __errors.length===0`, "unexpected browser errors: "+p.MustEval(`() => __errors.join(' | ')`).Str())

	// Layout over the still picture.
	for _, size := range [][2]int{{1920, 1080}, {1180, 800}, {768, 1024}, {390, 844}} {
		p.MustSetViewport(size[0], size[1], 1, size[0] < 768)
		p.MustReload().MustWaitLoad()
		p.Timeout(30 * time.Second).MustWait(`() => window.__umbra?.runtime?.ready && !!document.querySelector('.umbra-nav')`)
		p.MustEval(`async () => {await document.fonts.ready; await new Promise(r=>setTimeout(r,300))}`)
		if small := p.MustEval(`() => {
            const buttons=[...document.querySelectorAll('.app-header button:not(.chat-theme-option),#chat-form > button,.umbra-nav > a,.umbra-nav > button')].filter(e=>e.getClientRects().length && getComputedStyle(e).visibility!=='hidden');
            return buttons.map(e=>[e.id||e.getAttribute('aria-label'),e.getBoundingClientRect()]).filter(([,r])=>r.width<44||r.height<44).map(([n,r])=>n+' '+r.width.toFixed(1)+'x'+r.height.toFixed(1)).concat(document.body.scrollWidth>innerWidth?['page wider than '+innerWidth]:[]).join(', ');
        }`).Str(); small != "" {
			t.Errorf("touch targets below 44px or overflow at %v: %s", size, small)
		}
		check(`() => {const m=document.getElementById('dark-sun-scene').getBoundingClientRect();return m.left===0 && m.top===0 && m.width>=innerWidth && m.height>=innerHeight}`, fmt.Sprintf("the scene does not fill the page at %v", size))
		artifact(fmt.Sprintf("dark-sun-greeting-%dx%d", size[0], size[1]))
	}
	p.MustSetViewport(1280, 720, 1, false)
	reduce("no-preference")
	for _, mode := range []string{"broken", "old", "late"} {
		p.MustNavigate(server.URL + "/?" + mode)
		if mode == "late" {
			p.Timeout(30 * time.Second).MustWait(`() => window.__umbra?.runtime && !__umbra.runtime.ready && !!window.__open`)
			p.MustEval(`() => setChatTheme('dark')`)
			// Let the delayed pictures arrive after the theme has gone.
			p.MustEval(`() => {__open();return new Promise(resolve=>setTimeout(resolve,800))}`)
		} else {
			p.MustWaitLoad()
			p.Timeout(30 * time.Second).MustWait(`() => window.__umbra && !__umbra.runtime && !!document.documentElement.style.getPropertyValue('--umbra-poster')`)
			check(`() => getComputedStyle(document.body,'::before').backgroundImage.includes('/img/dark-sun/poster-')`, "still picture missing without the scene: "+mode)
		}
		check(`() => !document.querySelector('#dark-sun-scene') && __pending.size===0`, "fallback or late load activated a discarded scene: "+mode)
	}
}
