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
// fixtures; the pictures, their colours and requestAnimationFrame are real. Menus, drawers and
// the speech dialog run through the rail shared with Galaxy and are covered by its smoke test.
func TestEightBitBrowserSmoke(t *testing.T) {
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
	scene := strings.Replace(readDesktopAssetText(t, "js/chat/8bit-scene.js"), "    window.AuraGoBit =", `
    window.__bit = {get runtime(){return runtime}};
    window.AuraGoBit =`, 1)
	scene = strings.Replace(scene, "rt.world = await loading;", "await window.__gate(); rt.world = await loading;", 1)
	scene = strings.ReplaceAll(scene, "requestAnimationFrame(", "window.__bitRequestFrame(")
	scene = strings.ReplaceAll(scene, "cancelAnimationFrame(", "window.__bitCancelFrame(")
	html := regexp.MustCompile(`(?s)<script\b[^>]*>.*?</script>`).ReplaceAllString(readDesktopAssetText(t, "index.html"), "")
	html = regexp.MustCompile(`\{\{[^}]*\}\}`).ReplaceAllString(html, "")
	fixture := `<script>
document.documentElement.lang='de';window.BUILD_VERSION='8bit-browser-test';window.I18N=Object.assign(` + readDesktopAssetText(t, "lang/common/de.json") + `,` + readDesktopAssetText(t, "lang/chat/de.json") + `);
window.__errors=[];addEventListener('error',e=>__errors.push(e.message));
const error=console.error;console.error=(...a)=>{__errors.push(a.join(' '));error(...a)};
window.__gate=()=>location.search.includes('broken')?Promise.reject(new Error('fixture')):location.search.includes('late')?new Promise(open=>window.__open=open):Promise.resolve();
window.__sounds=[];window.AuraChatActivity={emit:(type,detail)=>__sounds.push([type,detail?.pan]),snapshot:()=>({busy:false,audio:[]})};
window.__pending=new Set();const nativeRAF=requestAnimationFrame.bind(window),nativeCancel=cancelAnimationFrame.bind(window);
window.__bitRequestFrame=fn=>{const id=nativeRAF(t=>{__pending.delete(id);fn(t)});__pending.add(id);return id};
window.__bitCancelFrame=id=>{__pending.delete(id);nativeCancel(id)};
if(location.search.includes('old'))delete window.DecompressionStream;
</script>
<script src="/js/shared/prepaint-theme.js?v=8bit-browser-test"></script>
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
		case "/js/chat/8bit-scene.js":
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
		if err := p.Timeout(90 * time.Second).Wait(rod.Eval(`() => window.__bit?.runtime?.ready && __bit.runtime.canvas.classList.contains('is-ready')`)); err != nil {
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
	p.MustElement(`.chat-theme-option[data-theme="8bit"]`).MustClick()
	ready()
	check(`() => localStorage.getItem('aurago-theme')==='8bit' && document.querySelector('#chat-theme-icon').dataset.chatIcon==='theme-8bit' && !!document.querySelector('.bit-nav') && !!document.getElementById('bit-coins')`, "picker, persistence, icon, rail or status bar failed")
	p.MustReload().MustWaitLoad()
	ready()
	check(`() => document.documentElement.dataset.theme==='8bit' && __pending.size===1`, "reload failed or duplicated scheduler")
	// One art pixel is a whole number of screen pixels, and the hero stands above the composer.
	check(`() => {
        const s=AuraGoBit.debug(),r=document.getElementById('bit-scene').getBoundingClientRect(),form=document.getElementById('chat-form').getBoundingClientRect();
        return Number.isInteger(s.at.dots) && s.at.dots>=1 && r.left===0 && r.top===0 && r.width>=innerWidth && r.height>=innerHeight && s.at.floor*s.at.unit<=form.top && s.at.floor*s.at.unit>form.top-60;
    }`, "the grid is not whole or the ground lies over the composer")
	// The chat drives the world. The steps are advanced by hand, without waiting for real time.
	check(`() => {__bit.runtime.nextGuest=1e9;const s=AuraGoBit.debug({clock:12,seconds:3});return s.speed===0 && s.actors.length===0 && s.bits===0 && s.chest===null && !s.night && s.hero!=='run0'}`, "the world was not calm at rest")
	check(`() => {
        __sounds.length=0;const s=AuraGoBit,names=()=>__sounds.map(x=>x[0]);
        s.debug({chat:'sent'});if(!(__bit.runtime.dove && names().includes('scene:letter')))return false;
        const run=s.debug({chat:'busy',seconds:1.5});if(!(run.busy && run.speed>60 && /^run/.test(run.hero) && run.cam>40))return false;
        const met=s.debug({tool:{state:'started',tool_name:'web_search'},seconds:1});if(met.actors.length!==1)return false;
        let coins=0;const count=()=>coins++;addEventListener('aurago:bit-coin',count);
        const done=s.debug({tool:{state:'succeeded',tool_name:'web_search'},seconds:4});removeEventListener('aurago:bit-coin',count);
        if(!(done.actors.length===0 && coins===2 && names().includes('scene:coin') && names().includes('scene:jump')))return false;
        const chest=s.debug({chat:'received',seconds:3});if(!(chest.chest>0 && names().includes('scene:chest')))return false;
        const rest=s.debug({chat:'idle',seconds:4});
        if(rest.busy || rest.speed!==0 || names().includes('scene:dizzy'))return false;
        __bit.runtime.chest=null;s.debug({tool:{state:'started',tool_name:'shell'},seconds:1});s.debug({tool:{state:'succeeded',tool_name:'shell'}});
        const hold=s.debug({chat:'received',seconds:0.1}),free=s.debug({seconds:6});
        return hold.actors.length===1 && hold.chest===null && free.actors.length===0 && free.chest>0;
    }`, "sent, busy, tools, answer or idle did not reach the world")
	check(`() => {
        __sounds.length=0;const s=AuraGoBit;s.debug({tool:{state:'started',tool_name:'shell'},seconds:1});
        const bad=s.debug({tool:{state:'failed',tool_name:'shell'},seconds:1.6});if(!(bad.speed===0 && ['land','dizzy'].includes(bad.hero)))return false;
        s.debug({seconds:6});const hit=s.debug({chat:'error',seconds:0.1}),after=s.debug({seconds:6});
        return ['land','dizzy'].includes(hit.hero) && after.speed===0 && after.actors.length===0 && __sounds.some(x=>x[0]==='scene:dizzy') && __sounds.every(x=>Math.abs(x[1])<=0.75);
    }`, "a failure must knock the hero down and pass")
	// The colours follow the hour: noon is bright, midnight dark, and a lit window stays bright.
	check(`() => {
        const s=AuraGoBit,c=document.getElementById('bit-scene'),mean=clock=>{s.debug({clock});const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let sum=0;for(let i=0;i<d.length;i+=16)sum+=d[i]+d[i+1]+d[i+2];return sum/(d.length/16)/3};
        const noon=mean(12),night=mean(0);return noon>110 && night<75 && night>15 && s.debug().night;
    }`, "the light does not follow the hour")
	check(`() => {const s=AuraGoBit.debug({quiet:50,seconds:0.5}).hero,z=AuraGoBit.debug({quiet:120,seconds:0.5}).hero,up=AuraGoBit.debug({chat:'sent',seconds:0.05}).hero;return s==='sit' && z==='sleep' && !['sit','sleep'].includes(up)}`, "the hero did not rest or did not wake up")
	artifact("8bit-night")
	p.MustEval(`() => AuraGoBit.debug({clock:18.4,chat:'busy',tool:{state:'started',tool_name:'docker_manage'},seconds:2})`)
	artifact("8bit-run")
	check(`() => __pending.size===0 && (AuraGoBit.sync(),__pending.size===1)`, "scene did not resume after stepping by hand")

	p.MustElement("#user-input").MustInput("Das Abenteuer bleibt bedienbar")
	p.MustElement("#send-btn").MustClick()
	check(`() => __submitted==='Das Abenteuer bleibt bedienbar'`, "composer blocked by graphics")
	check(`() => !!document.elementFromPoint(innerWidth/2,innerHeight/2)?.closest('#chat-box,.app-main,body') && getComputedStyle(document.getElementById('bit-scene')).pointerEvents==='none'`, "the scene takes clicks away from the chat")

	for i := 0; i < 2; i++ {
		check(`() => {const more=AuraSSE.count();setChatTheme('dark');return more>`+strconv.Itoa(listeners)+` && AuraSSE.count()===`+strconv.Itoa(listeners)+` && __bit.runtime===null && __pending.size===0 && !document.querySelector('#bit-scene,.bit-nav,#bit-coins')}`, "theme change left canvas, rail, status bar, frames or listeners")
		p.MustEval(`() => setChatTheme('8bit')`)
		ready()
		check(`() => __pending.size===1 && document.querySelectorAll('#bit-scene').length===1 && document.querySelectorAll('.bit-nav').length===1 && document.querySelectorAll('#bit-coins').length===1`, "theme restart duplicated something")
	}
	p.MustEval(`() => {Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));window.__paused=__bit.runtime.now}`)
	check(`() => __pending.size===0 && __bit.runtime.now===__paused`, "hidden tab did not pause")
	p.MustEval(`() => {delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))}`)
	check(`() => __pending.size===1`, "visible tab did not resume")
	reduce("reduce")
	p.Timeout(30 * time.Second).MustWait(`() => __bit.runtime?.still && __bit.runtime.ready`)
	check(`() => {const before=__sounds.length;dispatchEvent(new CustomEvent('aurago:chat-activity',{detail:{type:'received'}}));return __pending.size===0 && AuraGoBit.debug().hero && !__bit.runtime.chest && __sounds.length===before}`, "reduced motion must show one still picture without a running loop")
	check(`() => __errors.length===0`, "unexpected browser errors: "+p.MustEval(`() => __errors.join(' | ')`).Str())

	// Layout over the still picture.
	for _, size := range [][2]int{{1920, 1080}, {1180, 800}, {768, 1024}, {390, 844}} {
		p.MustSetViewport(size[0], size[1], 1, size[0] < 768)
		p.MustReload().MustWaitLoad()
		p.Timeout(15 * time.Second).MustWait(`() => window.__bit?.runtime?.ready && !!document.querySelector('.bit-nav')`)
		p.MustEval(`async () => {await document.fonts.ready; await new Promise(r=>setTimeout(r,300))}`)
		if small := p.MustEval(`() => {
            const buttons=[...document.querySelectorAll('.app-header button:not(.chat-theme-option),#chat-form > button,.bit-nav > a,.bit-nav > button')].filter(e=>e.getClientRects().length && getComputedStyle(e).visibility!=='hidden');
            return buttons.map(e=>[e.id||e.getAttribute('aria-label'),e.getBoundingClientRect()]).filter(([,r])=>r.width<44||r.height<44).map(([n,r])=>n+' '+r.width.toFixed(1)+'x'+r.height.toFixed(1)).concat(document.body.scrollWidth>innerWidth?['page wider than '+innerWidth]:[]).join(', ');
        }`).Str(); small != "" {
			t.Errorf("touch targets below 44px or overflow at %v: %s", size, small)
		}
		// The gopher stands free: beside the chat on a wide page, above the composer everywhere.
		check(`() => {const {home,floor,unit,wide,strip}=AuraGoBit.debug().at,x=home*unit,y=floor*unit,content=document.getElementById('chat-content').getBoundingClientRect(),form=document.getElementById('chat-form').getBoundingClientRect();return x>20 && x<innerWidth && y<=form.top && (!wide || strip<=60 || x+20<content.left)}`, fmt.Sprintf("the hero is hidden at %v", size))
		artifact(fmt.Sprintf("8bit-greeting-%dx%d", size[0], size[1]))
	}
	p.MustSetViewport(1280, 720, 1, false)
	reduce("no-preference")
	for _, mode := range []string{"broken", "old", "late"} {
		p.MustNavigate(server.URL + "/?" + mode)
		if mode == "late" {
			p.Timeout(30 * time.Second).MustWait(`() => window.__bit?.runtime && !__bit.runtime.ready && !!window.__open`)
			p.MustEval(`() => setChatTheme('dark')`)
			// Let the delayed pictures arrive after the theme has gone.
			p.MustEval(`() => {__open();return new Promise(resolve=>setTimeout(resolve,800))}`)
		} else {
			p.MustWaitLoad()
			p.Timeout(30 * time.Second).MustWait(`() => window.__bit && !__bit.runtime`)
			check(`() => getComputedStyle(document.body,'::before').backgroundImage.includes('gradient') || getComputedStyle(document.body).backgroundImage.includes('gradient')`, "plain sky missing without the pictures: "+mode)
		}
		check(`() => !document.querySelector('#bit-scene') && __pending.size===0`, "fallback or late load activated a discarded scene: "+mode)
	}
}
