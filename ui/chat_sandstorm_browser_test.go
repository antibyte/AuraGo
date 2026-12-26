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
func TestSandstormBrowserSmoke(t *testing.T) {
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
	scene := strings.Replace(readDesktopAssetText(t, "js/chat/sandstorm-scene.js"), "    window.AuraGoSandstorm =", `
    window.__sand = {get runtime(){return runtime}};
    window.AuraGoSandstorm =`, 1)
	scene = strings.Replace(scene, "rt.data = data;", "await window.__gate(); alive(); rt.data = data;", 1)
	scene = strings.ReplaceAll(scene, "requestAnimationFrame(", "window.__sandRequestFrame(")
	scene = strings.ReplaceAll(scene, "cancelAnimationFrame(", "window.__sandCancelFrame(")
	html := regexp.MustCompile(`(?s)<script\b[^>]*>.*?</script>`).ReplaceAllString(readDesktopAssetText(t, "index.html"), "")
	html = regexp.MustCompile(`\{\{[^}]*\}\}`).ReplaceAllString(html, "")
	fixture := `<script>
document.documentElement.lang='de';window.BUILD_VERSION='sandstorm-browser-test';window.I18N=Object.assign(` + readDesktopAssetText(t, "lang/common/de.json") + `,` + readDesktopAssetText(t, "lang/chat/de.json") + `);
window.__errors=[];addEventListener('error',e=>__errors.push(e.message));
const error=console.error;console.error=(...a)=>{__errors.push(a.join(' '));error(...a)};
window.__gate=()=>location.search.includes('broken')?Promise.reject(new Error('fixture')):location.search.includes('late')?new Promise(open=>window.__open=open):Promise.resolve();
window.__sounds=[];window.AuraChatActivity={emit:(type,detail)=>__sounds.push([type,detail?.pan]),snapshot:()=>({busy:false,audio:[]})};
window.__pending=new Set();const nativeRAF=requestAnimationFrame.bind(window),nativeCancel=cancelAnimationFrame.bind(window);
window.__sandRequestFrame=fn=>{const id=nativeRAF(t=>{__pending.delete(id);fn(t)});__pending.add(id);return id};
window.__sandCancelFrame=id=>{__pending.delete(id);nativeCancel(id)};
if(location.search.includes('old')){const get=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(kind,...more){return /webgl/.test(kind)?null:get.call(this,kind,...more)}}
</script>
<script src="/js/shared/prepaint-theme.js?v=sandstorm-browser-test"></script>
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
		case "/js/chat/sandstorm-scene.js":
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
		if err := p.Timeout(90 * time.Second).Wait(rod.Eval(`() => window.__sand?.runtime?.ready && __sand.runtime.canvas.classList.contains('is-ready')`)); err != nil {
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
	p.MustElement(`.chat-theme-option[data-theme="sandstorm"]`).MustClick()
	ready()
	check(`() => localStorage.getItem('aurago-theme')==='sandstorm' && document.querySelector('#chat-theme-icon').dataset.chatIcon==='theme-sandstorm' && !!document.querySelector('.sand-nav') && !!document.querySelector('.sand-status')`, "picker, persistence, icon, rail or status plate failed")
	p.MustReload().MustWaitLoad()
	ready()
	check(`() => document.documentElement.dataset.theme==='sandstorm' && __pending.size===1`, "reload failed or duplicated scheduler")
	// The chat steers the voyage. The steps are advanced by hand, without waiting for real time.
	check(`() => {__sand.runtime.nextGuest=1e9;const s=AuraGoSandstorm.debug({clock:12,seconds:3});return !s.busy && s.storm<0.1 && s.bolts===0 && s.leaps===0 && !s.night && s.guests.length===0}`, "the desert was not calm at rest")
	check(`() => {
        __sounds.length=0;const s=AuraGoSandstorm,names=()=>__sounds.map(x=>x[0]),calm=s.debug().speed;
        const sent=s.debug({chat:'sent',seconds:0.1});if(!(sent.falcon==='out' && sent.lit===0))return false;
        const run=s.debug({chat:'start',seconds:9});if(!(run.busy && run.storm>0.5 && run.speed>calm*1.5 && names().includes('scene:flap')))return false;
        const met=s.debug({tool:'started',seconds:0.2});if(met.leaps<1)return false;
        const done=s.debug({tool:'succeeded',seconds:4});if(!(done.lit===1 && names().includes('scene:lantern') && names().includes('scene:skip')))return false;
        const home=s.debug({chat:'received',seconds:0.1});if(!(home.falcon==='home' && home.rays>0.8))return false;
        const rest=s.debug({chat:'idle',seconds:20});
        // A storm at work only glows. Bolt and thunder are kept for what went wrong.
        return !rest.busy && rest.storm<0.1 && !names().includes('scene:thunder');
    }`, "sent, busy, tools, answer or idle did not reach the scene")
	check(`() => {
        __sounds.length=0;const s=AuraGoSandstorm;
        const bad=s.debug({tool:'failed',seconds:0.05});if(!(bad.bolts===1 && __sounds.some(x=>x[0]==='scene:thunder')))return false;
        s.debug({seconds:6});const hit=s.debug({chat:'error',seconds:0.05}),after=s.debug({seconds:25});
        return hit.bolts>=1 && hit.pose==='alarm' && hit.storm>0.6 && after.bolts===0 && after.storm<0.1 && __sounds.every(x=>Math.abs(x[1])<=0.75);
    }`, "a failure must bring lightning and pass")
	check(`() => {
        const s=AuraGoSandstorm,c=document.getElementById('sandstorm-scene'),gl=c.getContext('webgl2'),mean=clock=>{s.debug({clock});const d=new Uint8Array(c.width*c.height*4);gl.readPixels(0,0,c.width,c.height,gl.RGBA,gl.UNSIGNED_BYTE,d);let sum=0;for(let i=0;i<d.length;i+=64)sum+=d[i]+d[i+1]+d[i+2];return sum/(d.length/64)/3};
        const noon=mean(12.5),night=mean(0);return noon>120 && night<100 && night>20 && s.debug().night && Math.min(...s.debug().lamps)>0.5;
    }`, "light and lanterns do not follow the hour")
	check(`() => ['caravan','whale','weed','falcon','ship','star'].every(kind=>AuraGoSandstorm.debug({clock:21,visit:kind,seconds:0.5}).guests.includes(kind))`, "a visitor is missing")
	artifact("sandstorm-night")
	p.MustEval(`() => AuraGoSandstorm.debug({clock:18.4,chat:'busy',tool:'started',seconds:2})`)
	artifact("sandstorm-storm")
	check(`() => __pending.size===0 && (AuraGoSandstorm.sync(),__pending.size===1)`, "scene did not resume after stepping by hand")

	// The tools menu belongs to the composer at every width, not to the inline desktop toolbar.
	check(`() => {const more=document.getElementById('composer-more-btn'),panel=document.getElementById('composer-panel');more.click();const open=!panel.classList.contains('is-hidden') && panel.getBoundingClientRect().height>100;more.click();return open && panel.classList.contains('is-hidden')}`, "the tools menu does not open")
	p.MustElement("#user-input").MustInput("Das Sandschiff bleibt lenkbar")
	p.MustElement("#send-btn").MustClick()
	check(`() => __submitted==='Das Sandschiff bleibt lenkbar'`, "composer blocked by graphics")
	check(`() => getComputedStyle(document.getElementById('sandstorm-scene')).pointerEvents==='none'`, "the scene takes clicks away from the chat")

	for i := 0; i < 2; i++ {
		check(`() => {const more=AuraSSE.count();setChatTheme('dark');return more>`+strconv.Itoa(listeners)+` && AuraSSE.count()===`+strconv.Itoa(listeners)+` && __sand.runtime===null && __pending.size===0 && !document.querySelector('#sandstorm-scene,.sand-nav,.sand-status')}`, "theme change left canvas, rail, status plate, frames or listeners")
		p.MustEval(`() => setChatTheme('sandstorm')`)
		ready()
		check(`() => __pending.size===1 && document.querySelectorAll('#sandstorm-scene').length===1 && document.querySelectorAll('.sand-nav').length===1`, "theme restart duplicated something")
	}
	p.MustEval(`() => {Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));window.__paused=__sand.runtime.now}`)
	check(`() => __pending.size===0 && __sand.runtime.now===__paused`, "hidden tab did not pause")
	p.MustEval(`() => {delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))}`)
	check(`() => __pending.size===1`, "visible tab did not resume")
	// A lost graphics context shows the still picture until the scene is back.
	p.MustEval(`() => {window.__lose=__sand.runtime.gl.getExtension('WEBGL_lose_context');__lose.loseContext()}`)
	p.Timeout(20 * time.Second).MustWait(`() => __sand.runtime?.lost && __pending.size===0 && document.documentElement.style.getPropertyValue('--sand-poster').includes('poster.webp')`)
	p.MustEval(`() => {__lose.restoreContext()}`)
	ready()
	reduce("reduce")
	p.Timeout(30 * time.Second).MustWait(`() => __sand.runtime?.still && __sand.runtime.ready`)
	check(`() => {const before=__sounds.length;dispatchEvent(new CustomEvent('aurago:chat-activity',{detail:{type:'received'}}));return __pending.size===0 && AuraGoSandstorm.debug().rays===0 && __sounds.length===before}`, "reduced motion must show one still picture without a running loop")
	check(`() => __errors.length===0`, "unexpected browser errors: "+p.MustEval(`() => __errors.join(' | ')`).Str())

	// Layout over the still picture.
	for _, size := range [][2]int{{1920, 1080}, {1180, 800}, {768, 1024}, {390, 844}} {
		p.MustSetViewport(size[0], size[1], 1, size[0] < 768)
		p.MustReload().MustWaitLoad()
		p.Timeout(30 * time.Second).MustWait(`() => window.__sand?.runtime?.ready && !!document.querySelector('.sand-nav')`)
		p.MustEval(`async () => {await document.fonts.ready; await new Promise(r=>setTimeout(r,300))}`)
		if small := p.MustEval(`() => {
            const buttons=[...document.querySelectorAll('.app-header button:not(.chat-theme-option),#chat-form > button,.sand-nav > a,.sand-nav > button')].filter(e=>e.getClientRects().length && getComputedStyle(e).visibility!=='hidden');
            return buttons.map(e=>[e.id||e.getAttribute('aria-label'),e.getBoundingClientRect()]).filter(([,r])=>r.width<44||r.height<44).map(([n,r])=>n+' '+r.width.toFixed(1)+'x'+r.height.toFixed(1)).concat(document.body.scrollWidth>innerWidth?['page wider than '+innerWidth]:[]).join(', ');
        }`).Str(); small != "" {
			t.Errorf("touch targets below 44px or overflow at %v: %s", size, small)
		}
		check(`() => {const m=document.getElementById('sandstorm-scene').getBoundingClientRect();return m.left===0 && m.top===0 && m.width>=innerWidth && m.height>=innerHeight}`, fmt.Sprintf("the scene does not fill the page at %v", size))
		artifact(fmt.Sprintf("sandstorm-greeting-%dx%d", size[0], size[1]))
	}
	p.MustSetViewport(1280, 720, 1, false)
	reduce("no-preference")
	for _, mode := range []string{"broken", "old", "late"} {
		p.MustNavigate(server.URL + "/?" + mode)
		if mode == "late" {
			p.Timeout(30 * time.Second).MustWait(`() => window.__sand?.runtime && !__sand.runtime.ready && !!window.__open`)
			p.MustEval(`() => setChatTheme('dark')`)
			// Let the delayed pictures arrive after the theme has gone.
			p.MustEval(`() => {__open();return new Promise(resolve=>setTimeout(resolve,800))}`)
		} else {
			p.MustWaitLoad()
			p.Timeout(30 * time.Second).MustWait(`() => window.__sand && !__sand.runtime && !!document.documentElement.style.getPropertyValue('--sand-poster')`)
			check(`() => getComputedStyle(document.body,'::before').backgroundImage.includes('/img/sandstorm/poster.webp')`, "still picture missing without the scene: "+mode)
		}
		check(`() => !document.querySelector('#sandstorm-scene') && __pending.size===0`, "fallback or late load activated a discarded scene: "+mode)
	}
}
