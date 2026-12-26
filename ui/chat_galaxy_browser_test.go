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
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/launcher"
	"github.com/go-rod/rod/lib/proto"
	_ "golang.org/x/image/webp"
)

func TestGalaxyEmbeddedAssetsAndLocales(t *testing.T) {
	for name, size := range map[string][2]int{
		"spiral.webp": {1672, 941}, "clouds.webp": {1672, 941},
		"poster-4k.webp": {3840, 2160}, "poster-2k.webp": {2048, 1152}, "poster-mobile.webp": {1080, 1920},
	} {
		data, err := Content.ReadFile("img/galaxy/" + name)
		if err != nil {
			t.Fatal(err)
		}
		cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
		if err != nil || cfg.Width != size[0] || cfg.Height != size[1] {
			t.Fatalf("invalid embedded image %s: %v %v", name, cfg, err)
		}
	}
	locales, err := Content.ReadDir("lang/chat")
	if err != nil {
		t.Fatal(err)
	}
	if len(locales) != 16 {
		t.Fatalf("expected all 16 chat locales, got %d", len(locales))
	}
	for _, locale := range locales {
		var dict map[string]string
		data, err := Content.ReadFile("lang/chat/" + locale.Name())
		if err != nil || json.Unmarshal(data, &dict) != nil || strings.TrimSpace(dict["chat.theme_galaxy"]) == "" || dict["chat.galaxy_title"] == "" || dict["chat.galaxy_tools"] == "" {
			t.Errorf("Galaxy label missing in %s", locale.Name())
		}
	}
	for _, path := range []string{"3d/chat-galaxy/v1/galaxy-ship.glb", "img/galaxy/CREDITS.md", "img/chat-ui-icons/theme-galaxy.png", "img/galaxy/control-symbols.svg", "img/galaxy/LUCIDE-LICENSE.txt"} {
		if data, err := Content.ReadFile(path); err != nil || len(data) == 0 {
			t.Errorf("missing embedded Galaxy asset %s", path)
		}
	}
}

// Use the actual Chat DOM, picker, drawer and modal code. Only backend data and
// submission are fixtures; the WebGL renderer and requestAnimationFrame are real.
// The page layout is checked over the still picture, so that a machine without a
// graphics card does not have to start the scene for every window size.
func TestGalaxyBrowserSmoke(t *testing.T) {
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
	scene := strings.Replace(readDesktopAssetText(t, "js/chat/galaxy-scene.js"), "    window.AuraGoGalaxy =", `
    window.__galaxy = {get runtime(){return runtime}, regulate, levels: LADDER.length};
    window.AuraGoGalaxy =`, 1)
	// The shared privacy policy strips Referer. Fault injection is explicit in
	// test-only asset URLs rather than depending on browser referrer behavior.
	scene = strings.Replace(scene, "'?v=' +", "'?mode=' + encodeURIComponent(location.search.slice(1)) + '&v=' +", 1)
	// Shared theme optics has an independent loop; observe only Galaxy's scheduler.
	scene = strings.ReplaceAll(scene, "requestAnimationFrame(", "window.__galaxyRequestFrame(")
	scene = strings.ReplaceAll(scene, "cancelAnimationFrame(", "window.__galaxyCancelFrame(")
	html := regexp.MustCompile(`(?s)<script\b[^>]*>.*?</script>`).ReplaceAllString(readDesktopAssetText(t, "index.html"), "")
	html = regexp.MustCompile(`\{\{[^}]*\}\}`).ReplaceAllString(html, "")
	fixture := `<script>
document.documentElement.lang='de';window.BUILD_VERSION='galaxy-browser-test';window.I18N=Object.assign(` + readDesktopAssetText(t, "lang/common/de.json") + `,` + readDesktopAssetText(t, "lang/chat/de.json") + `);
window.__errors=[];addEventListener('error',e=>__errors.push(e.message));
const error=console.error;console.error=(...a)=>{__errors.push(a.join(' '));error(...a)};
window.__sounds=[];window.AuraChatActivity={emit:(type,detail)=>__sounds.push([type,detail?.pan]),snapshot:()=>({busy:false,audio:[]})};
window.__pending=new Set();const nativeRAF=requestAnimationFrame.bind(window),nativeCancel=cancelAnimationFrame.bind(window);
window.__galaxyRequestFrame=fn=>{const id=nativeRAF(t=>{__pending.delete(id);fn(t)});__pending.add(id);return id};
window.__galaxyCancelFrame=id=>{__pending.delete(id);nativeCancel(id)};
if(location.search.includes('no-webgl')){const get=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(kind,...args){return /webgl/.test(kind)?null:get.call(this,kind,...args)}}
</script>
<script src="/js/shared/prepaint-theme.js?v=galaxy-browser-test"></script>
<script src="/js/shared/shared-core.js"></script><script src="/js/shared/lazy-assets.js"></script>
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
		case "/js/chat/galaxy-scene.js":
			w.Header().Set("Content-Type", "application/javascript")
			_, _ = w.Write([]byte(scene))
		case "/api/realtime-speech/config", "/api/realtime-speech/catalog":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"enabled":true,"profiles":[{"id":"local","name":"Live fixture","provider":"speech_lab","enabled":true}]}`))
		case "/api/chat/sessions", "/api/chat/sessions/default", "/api/integrations/webhosts":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"sessions":[],"webhosts":[],"session":{"id":"default"}}`))
		default:
			if strings.HasPrefix(r.URL.Path, "/img/galaxy/spiral") {
				if r.URL.Query().Get("mode") == "missing" {
					http.NotFound(w, r)
					return
				}
				if r.URL.Query().Get("mode") == "late" {
					time.Sleep(500 * time.Millisecond)
				}
			}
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
	version, err := (proto.BrowserGetVersion{}).Call(b)
	if err != nil {
		t.Fatal(err)
	}
	t.Logf("browser=%s", version.Product)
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
		p.Timeout(90 * time.Second).MustWait(`() => window.__galaxy?.runtime?.ready && __galaxy.runtime.canvas.classList.contains('is-ready')`)
	}
	artifact := func(name string) {
		if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" {
			if err := os.MkdirAll(dir, 0755); err != nil {
				t.Fatal(err)
			}
			p.MustScreenshot(filepath.Join(dir, name+".png"))
		}
	}
	p.MustSetViewport(1920, 1080, 1, false)
	reduce("no-preference")
	p.MustNavigate(server.URL).MustWaitLoad()
	p.MustElement("#chat-theme-btn").MustClick()
	p.MustElement(`.chat-theme-option[data-theme="galaxy"]`).MustClick()
	ready()
	check(`() => localStorage.getItem('aurago-theme')==='galaxy' && document.querySelector('meta[name="theme-color"]').content==='#05060d' && document.querySelector('#chat-theme-icon').dataset.chatIcon==='theme-galaxy'`, "picker, persistence, icon or theme color failed")
	p.MustReload().MustWaitLoad()
	ready()
	check(`() => document.documentElement.dataset.theme==='galaxy' && __pending.size===1`, "reload failed or duplicated scheduler")
	// The buttons are checked beside a resting scene: without a GPU a full frame of the black hole takes seconds.
	p.MustEval(`() => {AuraGoGalaxy.debug({level:__galaxy.levels-1})}`)
	p.MustElement("#chat-box").MustHover()
	p.Timeout(5 * time.Second).MustWait(`() => !document.querySelector('#chat-theme-btn:hover')`)
	color := p.MustEval(`() => getComputedStyle(document.getElementById('chat-theme-btn')).backgroundColor`).Str()
	p.MustElement("#chat-theme-btn").MustHover()
	p.Timeout(5 * time.Second).MustWait(fmt.Sprintf(`() => getComputedStyle(document.getElementById('chat-theme-btn')).backgroundColor !== %q`, color))
	p.MustElement("#chat-box").MustHover()
	// The chat drives the scene. The steps are advanced by hand, without waiting for real time.
	check(`() => {
        const g=AuraGoGalaxy,first=g.debug({level:__galaxy.levels-1});
        if(!(first.calls>0 && first.triangles>50000 && first.heat===0 && first.waves===0))return false;
        const busy=g.debug({chat:'busy',seconds:4});
        const answer=g.debug({chat:'received',seconds:0.4});
        const calm=g.debug({chat:'idle',seconds:9});
        const alarm=g.debug({chat:'error',seconds:3});
        const after=g.debug({seconds:20});
        return busy.heat>0.8 && answer.waves===1 && calm.heat<0.1 && calm.waves===0 && alarm.ember>0.8 && after.ember<0.1;
    }`, "busy, answer, idle or error did not reach the scene")
	artifact("galaxy-scene")
	check(`() => {
        __sounds.length=0;const g=AuraGoGalaxy;
        g.debug({chat:'sent',seconds:16});
        const names=__sounds.map(s=>s[0]);
        g.debug({star:true,seconds:2.5});
        return names[0]==='scene:probe' && names.includes('scene:flare') && __sounds.some(s=>s[0]==='scene:star') && g.debug().clumps===3 && __sounds.every(s=>Math.abs(s[1])<=0.8);
    }`, "probe, flare or torn star missing")
	check(`() => __pending.size===0 && (AuraGoGalaxy.sync(),__pending.size===1)`, "scene did not resume after stepping by hand")

	for _, size := range [][2]int{{1672, 941}, {1920, 1080}, {1366, 768}, {1180, 800}, {768, 1024}, {1024, 768}, {390, 844}, {430, 932}} {
		p.MustSetViewport(size[0], size[1], 1, size[0] < 768)
		p.MustNavigate(server.URL + "/?no-webgl").MustWaitLoad()
		p.Timeout(15 * time.Second).MustWait(`() => window.__galaxy && !__galaxy.runtime && !!document.querySelector('.galaxy-nav')`)
		p.MustEval(`async () => {await document.fonts.ready; await new Promise(r=>setTimeout(r,300))}`)
		if small := p.MustEval(`() => {
            const buttons=[...document.querySelectorAll('.app-header button:not(.chat-theme-option),#chat-form > button,.galaxy-nav > a,.galaxy-nav > button')].filter(e=>e.getClientRects().length && getComputedStyle(e).visibility!=='hidden');
            return buttons.map(e=>[e.id||e.getAttribute('aria-label'),e.getBoundingClientRect()]).filter(([,r])=>r.width<44||r.height<44).map(([n,r])=>n+' '+r.width.toFixed(1)+'x'+r.height.toFixed(1)).concat(document.body.scrollWidth>innerWidth?['page wider than window']:[]).join(', ');
        }`).Str(); small != "" {
			t.Errorf("touch targets below 44px or overflow at %v: %s", size, small)
		}
		check(`() => {
            const nav=document.querySelector('.galaxy-nav').getBoundingClientRect(),g=document.querySelector('.greeting-row').getBoundingClientRect();
            const input=document.getElementById('user-input').getBoundingClientRect(),send=document.getElementById('send-btn').getBoundingClientRect();
            return (innerWidth<768 ? g.top>=nav.bottom : g.left>=nav.right) && g.right<=innerWidth && input.width>=100 && send.right<=innerWidth && input.top>=0 && send.bottom<=innerHeight;
        }`, fmt.Sprintf("greeting, navigation or composer bounds at %v", size))
		check(`() => {
            const h=document.querySelector('.app-header').getBoundingClientRect(),f=document.querySelector('.app-footer').getBoundingClientRect();
            return h.top===0 && innerHeight-f.bottom<=16 && Math.abs(f.left+f.right-innerWidth)<2 && f.width<=innerWidth;
        }`, fmt.Sprintf("Galaxy bar size or edge spacing at %v", size))
		check(`() => {
            const controls=[...document.querySelectorAll('#chat-form > button')].map(b=>b.id);
            return controls.join(',')==='voice-btn,realtime-speech-btn,upload-btn,composer-more-btn,send-btn' && document.querySelector('#realtime-speech-btn .galaxy-control-label').textContent==='Live' && !document.querySelector('.galaxy-agents');
        }`, "Galaxy primary control order or Live label changed")
		// The dock slides in over 720 ms; measure the settled position.
		p.MustEval(`() => Promise.all(document.getAnimations().filter(a => a.transitionProperty && a.effect?.target?.id === 'chat-robot-mascot').map(a => a.finished.catch(() => {})))`)
		check(`() => {
            const m=document.getElementById('chat-robot-mascot'),nav=document.querySelector('.galaxy-nav');
            if(m.parentElement!==document.body || !(parseInt(getComputedStyle(m).zIndex)>parseInt(getComputedStyle(nav).zIndex)))return false;
            if(m.classList.contains('is-parked'))return innerWidth>=768;
            const r=m.getBoundingClientRect(),n=nav.getBoundingClientRect(),f=document.querySelector('.app-footer').getBoundingClientRect();
            if(innerWidth<768)return r.top>=n.top-1 && r.bottom<=n.bottom+1 && r.right<=n.right;
            return r.width>=44 && r.top>=n.bottom && r.bottom<=f.top && Math.abs((r.left+r.right)/2-(n.left+n.right)/2)<2;
        }`, fmt.Sprintf("robot is not docked at the navigation at %v", size))
		artifact(fmt.Sprintf("galaxy-greeting-%dx%d", size[0], size[1]))
		p.MustElement("#chat-theme-btn").MustClick()
		check(`() => {const d=document.getElementById('chat-theme-dropdown'),r=d.getBoundingClientRect();return !d.hidden && r.left>=0 && r.right<=innerWidth && r.bottom<=innerHeight && r.height>100}`, "Galaxy theme menu must remain reachable inside a scrolling header")
		p.MustElement(`.chat-theme-option[data-theme="galaxy"]`).MustClick()
		p.Timeout(10 * time.Second).MustElement(".galaxy-suggestion").MustClick()
		check(`() => document.getElementById('user-input').value===t('chat.galaxy_ideas') && document.activeElement.id==='user-input' && !window.__submitted`, "suggestion must prepare a draft without sending")
		p.Timeout(10 * time.Second).MustElement("#composer-more-btn").MustClick()
		check(`() => !document.getElementById('composer-panel').classList.contains('is-hidden') && document.getElementById('composer-more-btn').getAttribute('aria-expanded')==='true' && document.getElementById('upload-btn').parentElement.id==='chat-form' && document.getElementById('realtime-speech-btn').parentElement.id==='chat-form'`, "Galaxy tools or live speech placement failed")
		check(`() => {const b=document.querySelector('#composer-panel > button'),r=b.getBoundingClientRect();const hit=document.elementFromPoint(r.left+4,r.top+r.height/2);return !!hit && b.contains(hit)}`, "composer panel is covered by the navigation rail")
		artifact(fmt.Sprintf("galaxy-tools-%dx%d", size[0], size[1]))
		p.Keyboard.MustType(input.Escape)
		check(`() => document.getElementById('composer-panel').classList.contains('is-hidden')`, "Escape did not close Galaxy tools")
		p.MustElement("#realtime-speech-btn").MustClick()
		p.MustWait(`() => getComputedStyle(document.getElementById('realtime-speech-overlay')).opacity==='1'`)
		check(`() => {
            const overlay=document.getElementById('realtime-speech-overlay');
            return overlay.classList.contains('is-open') && !overlay.inert && overlay.getAttribute('aria-hidden')==='false' && overlay.contains(document.activeElement) && document.getElementById('realtime-speech-btn').getAttribute('aria-expanded')==='true' && !!overlay.querySelector('[data-realtime-start]') && !AuraRealtimeSpeech.sessionId;
        }`, "Live did not open the real speech dialog without starting a session")
		if size[0] == 1672 || size[0] == 390 {
			artifact(fmt.Sprintf("galaxy-live-%dx%d", size[0], size[1]))
		}
		p.Keyboard.MustType(input.Escape)
		check(`() => document.getElementById('realtime-speech-overlay').inert && document.activeElement.id==='realtime-speech-btn' && document.activeElement.getAttribute('aria-expanded')==='false'`, "Live dialog did not close and restore launcher focus")

		check(`() => {
            const r=AuraRealtimeSpeech,b=document.getElementById('realtime-speech-btn');
            try {
                r.sessionId='fixture'; r.adapter={connected:true}; r.state='listening'; r.userSpeaking=true; r.emit('state');
                return b.dataset.active==='true' && b.dataset.transmitting==='true' && b.getAttribute('aria-pressed')==='true' && b.querySelector('.galaxy-control-label').textContent==='Live';
            } finally {r.sessionId='';r.adapter=null;r.state='idle';r.userSpeaking=false;r.emit('state')}
        }`, "Live launcher lost its real session activity indicator")
		p.MustEval(`() => {
            const status=document.getElementById('connectionPill');status.className='pill pill-disconnected';status.textContent='Getrennt';
        }`)
		p.MustWait(`() => document.querySelector('.galaxy-welcome-status').dataset.state==='disconnected' && document.querySelector('.galaxy-welcome-status').textContent==='Getrennt'`)
		p.MustEval(`() => {const status=document.getElementById('connectionPill');status.className='pill pill-active';status.textContent='Verbunden'}`)
		check(`() => {
            const badge=document.getElementById('warnings-badge'),button=document.getElementById('warnings-btn');badge.textContent='128';
            const r=badge.getBoundingClientRect(),b=button.getBoundingClientRect();const fits=r.left>=b.left && r.right<=b.right && badge.scrollWidth<=badge.clientWidth;
            badge.classList.add('seen');const readable=parseFloat(getComputedStyle(badge).fontSize)>=12;
            badge.classList.remove('seen');badge.textContent='3';return fits && readable;
        }`, "warning counts are clipped or unreadable")
		p.MustEval(`() => {const c=document.getElementById('chat-content');c.insertAdjacentHTML('beforeend','<div class="msg-row user"><div class="message-stack"><div class="bubble user">Zeig mir, was heute wichtig ist.</div></div></div><div class="msg-row bot"><div class="message-stack"><div class="bubble bot"><p>Alles im Blick.</p><p>Deine Projekte, Termine und Ideen. Bereit für den nächsten Schritt.</p></div></div></div>')}`)
		p.MustWait(`() => !document.getElementById('chat-content').classList.contains('galaxy-welcome-only')`)
		artifact(fmt.Sprintf("galaxy-chat-%dx%d", size[0], size[1]))
	}
	p.MustSetViewport(2560, 1440, 2, false)
	p.MustNavigate(server.URL).MustWaitLoad()
	ready()
	check(`() => {const c=__galaxy.runtime.canvas;AuraGoGalaxy.debug({level:0});const best=c.width;AuraGoGalaxy.debug({level:__galaxy.levels-1});return best===3840 && c.width===2048}`, "high DPI missed the render limits of the best and the lowest level")
	p.MustSetViewport(430, 932, 1, true)
	p.MustReload().MustWaitLoad()
	ready()
	p.MustElement("#user-input").MustInput("Galaxy bleibt bedienbar")
	p.MustElement("#send-btn").MustClick()
	check(`() => __submitted==='Galaxy bleibt bedienbar'`, "composer blocked by graphics")
	p.MustEval(`() => {const c=document.getElementById('chat-content');window.__messages=c.innerHTML;c.insertAdjacentHTML('beforeend','<div class="msg-row bot"><div class="message-stack"><div class="bubble bot">Scroll fixture message.</div></div></div>'.repeat(30))}`)
	p.MustWait(`() => !document.getElementById('chat-content').classList.contains('galaxy-welcome-only')`)
	p.MustEval(`() => {document.getElementById('chat-box').scrollTop=100}`)
	if err := p.Timeout(5 * time.Second).Wait(rod.Eval(`() => document.getElementById('chat-box').scrollTop>0`)); err != nil {
		t.Fatalf("chat could not scroll: %v", err)
	}
	p.MustEval(`() => document.getElementById('chat-content').innerHTML=__messages`)
	for _, drawer := range []string{"session", "integrations"} {
		p.MustElement("#" + drawer + "-toggle-btn").MustClick()
		p.MustElement("#" + drawer + "-drawer.open")
		// Rod gives up at once on a button that still slides in from outside the window.
		p.Timeout(10*time.Second).MustWait(`id => {const r=document.getElementById(id).getBoundingClientRect();return r.left>=0 && r.right<=innerWidth}`, drawer+"-drawer-close")
		artifact("galaxy-" + drawer)
		p.MustElement("#" + drawer + "-drawer-close").MustClick()
	}
	p.MustEval(`() => {showAlert('Galaxy','Die Chatfunktionen bleiben erreichbar.');return true}`)
	p.MustElement("#modal-overlay.active")
	artifact("galaxy-dialog")
	p.MustElement("#modal-confirm").MustClick()

	p.MustSetViewport(1920, 1080, 1, false)
	p.MustReload().MustWaitLoad()
	ready()
	p.MustEval(`() => {window.__resources=()=>{const r=__galaxy.runtime,d=AuraGoGalaxy.debug({level:__galaxy.levels-1});AuraGoGalaxy.sync();return JSON.stringify([r.renderer.info.memory,r.renderer.info.programs.length,d.calls])};window.__baseline=__resources()}`)
	for i := 0; i < 3; i++ {
		// Three keeps an internal fallback texture in its counters after disposal;
		// context loss confirms that the driver has released all GPU allocations.
		check(`() => {window.__old=__galaxy.runtime;setChatTheme('dark');return __galaxy.runtime===null && __pending.size===0 && !document.querySelector('#galaxy-scene') && __old.renderer.getContext().isContextLost()}`, "theme exit leaked GPU resources")
		check(`() => !document.querySelector('.galaxy-nav,.galaxy-clock,.galaxy-welcome,.galaxy-glyph') && document.getElementById('upload-btn').parentElement.id==='composer-panel' && document.getElementById('composer-more-btn').previousElementSibling.id==='send-btn' && document.getElementById('realtime-speech-btn').previousElementSibling.id==='voice-btn' && !document.querySelector('#realtime-speech-btn .galaxy-control-label') && !document.getElementById('composer-panel').classList.contains('is-hidden') && document.getElementById('chat-robot-mascot').parentElement.id==='chat-box'`, "Galaxy controls were not restored to the default arrangement")
		p.MustEval(`() => setChatTheme('galaxy')`)
		ready()
		check(`() => {return __pending.size===1 && document.querySelectorAll('#galaxy-scene').length===1 && __resources()===__baseline}`, "theme restart grew resources")
	}
	p.MustEval(`() => {Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));window.__paused=__galaxy.runtime.now}`)
	check(`() => __pending.size===0 && __galaxy.runtime.now===__paused`, "hidden tab did not pause")
	p.MustEval(`() => {delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))}`)
	check(`() => __pending.size===1`, "visible tab did not resume")
	// The governor: slow pictures lower the level step by step, a single hitch does not.
	check(`() => {
        const r=__galaxy.runtime,feed=(gpu,frame,n)=>{r.stats.time=0;for(let i=0;i<n;i++)__galaxy.regulate(r,gpu,frame)};
        r.level=1;Object.assign(r.stats,{frames:0,gpu:0,gpuFrames:0,good:0,raised:false,locked:false});
        feed(3,400,60);if(r.level!==1)return false;
        feed(28,33,130);if(r.level!==2)return false;
        for(let i=0;i<9;i++)feed(60,70,80);
        return r.level===__galaxy.levels-1;
    }`, "the governor did not follow the load")

	p.MustEval(`() => {window.__gl=__galaxy.runtime.renderer.getContext();window.__loss=__gl.getExtension('WEBGL_lose_context');__loss.loseContext()}`)
	p.MustWait(`() => __galaxy.runtime.lost`)
	check(`() => __pending.size===0 && !__galaxy.runtime.canvas.classList.contains('is-ready')`, "context loss did not reveal poster")
	p.MustEval(`() => __loss.restoreContext()`)
	ready()
	check(`() => __galaxy.runtime.renderer.getContext()!==__gl`, "context restore failed to recreate resources")
	reduce("reduce")
	p.MustWait(`() => !__galaxy.runtime`)
	artifact("galaxy-reduced-motion")
	reduce("no-preference")
	ready()
	check(`() => __errors.length===0`, "unexpected browser errors: "+p.MustEval(`() => __errors`).Str())

	for _, mode := range []string{"missing", "no-webgl", "late"} {
		p.MustNavigate(server.URL + "/?" + mode)
		if mode == "late" {
			p.Timeout(30 * time.Second).MustWait(`() => window.__galaxy?.runtime && !__galaxy.runtime.ready`)
			p.MustEval(`() => setChatTheme('dark')`)
			// Let the delayed texture callbacks complete after the theme has exited.
			p.MustEval(`() => new Promise(resolve=>setTimeout(resolve,750))`)
		} else {
			p.MustWaitLoad()
			p.Timeout(60 * time.Second).MustWait(`() => window.__galaxy && !__galaxy.runtime`)
			check(`async () => {const image=new Image();image.src=getComputedStyle(document.body,'::before').backgroundImage.slice(5,-2);await image.decode();return image.naturalWidth>=2048}`, "complete fallback poster missing")
			artifact("galaxy-" + mode)
		}
		check(`() => !document.querySelector('#galaxy-scene') && __pending.size===0`, "fallback or late load activated a discarded renderer")
	}
}
