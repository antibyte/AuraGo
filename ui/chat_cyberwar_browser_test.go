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
	"github.com/go-rod/rod/lib/launcher"
	"github.com/go-rod/rod/lib/proto"
	_ "golang.org/x/image/webp"
)

func TestCyberwarEmbeddedMapAndLocales(t *testing.T) {
	const path = "img/cyberwar/"
	size := map[string][2]int{}
	total := 0
	for _, name := range []string{"land.webp", "poster.webp"} {
		data, err := Content.ReadFile(path + name)
		if err != nil {
			t.Fatal(err)
		}
		cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
		if err != nil {
			t.Fatalf("invalid embedded image %s: %v", name, err)
		}
		size[name] = [2]int{cfg.Width, cfg.Height}
		if name == "land.webp" {
			total += len(data)
		}
	}
	if size["poster.webp"] != [2]int{1920, 1080} {
		t.Errorf("poster.webp is %v, want 1920x1080", size["poster.webp"])
	}
	var world struct {
		Unit   float64               `json:"unit"`
		Top    float64               `json:"top"`
		Bottom float64               `json:"bottom"`
		Nodes  [][4]any              `json:"nodes"`
		Zones  map[string][2]float64 `json:"zones"`
	}
	data, err := Content.ReadFile(path + "world.json")
	if err != nil || json.Unmarshal(data, &world) != nil {
		t.Fatalf("world.json: %v", err)
	}
	if total += len(data); total > 300<<10 {
		t.Errorf("map data has %d bytes, the budget is 300 KB", total)
	}
	if world.Unit <= 0 || world.Top <= world.Bottom || len(world.Nodes) < 60 {
		t.Fatalf("world.json is incomplete: unit %v, top %v, bottom %v, %d cities", world.Unit, world.Top, world.Bottom, len(world.Nodes))
	}
	codes := map[string]bool{}
	for _, node := range world.Nodes {
		code, _ := node[0].(string)
		if !regexp.MustCompile(`^[A-Z]{3}$`).MatchString(code) || codes[code] {
			t.Errorf("city code %q is invalid or used twice", code)
		}
		codes[code] = true
	}
	for _, zone := range []string{"Europe/Berlin", "America/New_York", "Asia/Tokyo", "Australia/Sydney"} {
		if _, ok := world.Zones[zone]; !ok {
			t.Errorf("world.json does not know the time zone %s", zone)
		}
	}
	if data, err := Content.ReadFile(path + "CREDITS.md"); err != nil || !bytes.Contains(data, []byte("Natural Earth")) {
		t.Error("missing credits of the Cyberwar map")
	}
	locales, err := Content.ReadDir("lang/chat")
	if err != nil {
		t.Fatal(err)
	}
	for _, locale := range locales {
		var dict map[string]string
		data, err := Content.ReadFile("lang/chat/" + locale.Name())
		if err != nil || json.Unmarshal(data, &dict) != nil || dict["chat.theme_cyberwar"] == "" || dict["chat.cyberwar_title"] == "" || dict["chat.soundscape_sound_uplink"] == "" {
			t.Errorf("Cyberwar label missing in %s", locale.Name())
		}
	}
}

// Use the actual Chat DOM, picker and theme loader. Only backend data and submission are
// fixtures; the WebGL renderer and requestAnimationFrame are real. Menus, drawers and the
// speech dialog run through the rail shared with Galaxy and are covered by its smoke test.
func TestCyberwarBrowserSmoke(t *testing.T) {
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
	scene := strings.Replace(readDesktopAssetText(t, "js/chat/cyberwar-scene.js"), "    window.AuraGoCyberwar =", `
    window.__cyberwar = {get runtime(){return runtime}, regulate, levels: LADDER.length};
    window.AuraGoCyberwar =`, 1)
	scene = strings.Replace(scene, "'?v=' +", "'?mode=' + encodeURIComponent(location.search.slice(1)) + '&v=' +", 1)
	scene = strings.ReplaceAll(scene, "requestAnimationFrame(", "window.__cyberwarRequestFrame(")
	scene = strings.ReplaceAll(scene, "cancelAnimationFrame(", "window.__cyberwarCancelFrame(")
	html := regexp.MustCompile(`(?s)<script\b[^>]*>.*?</script>`).ReplaceAllString(readDesktopAssetText(t, "index.html"), "")
	html = regexp.MustCompile(`\{\{[^}]*\}\}`).ReplaceAllString(html, "")
	fixture := `<script>
document.documentElement.lang='de';window.BUILD_VERSION='cyberwar-browser-test';window.I18N=Object.assign(` + readDesktopAssetText(t, "lang/common/de.json") + `,` + readDesktopAssetText(t, "lang/chat/de.json") + `);
window.__errors=[];addEventListener('error',e=>__errors.push(e.message));
const error=console.error;console.error=(...a)=>{__errors.push(a.join(' '));error(...a)};
window.__sounds=[];window.AuraChatActivity={emit:(type,detail)=>__sounds.push([type,detail?.pan]),snapshot:()=>({busy:false,audio:[]})};
window.__pending=new Set();const nativeRAF=requestAnimationFrame.bind(window),nativeCancel=cancelAnimationFrame.bind(window);
window.__cyberwarRequestFrame=fn=>{const id=nativeRAF(t=>{__pending.delete(id);fn(t)});__pending.add(id);return id};
window.__cyberwarCancelFrame=id=>{__pending.delete(id);nativeCancel(id)};
if(location.search.includes('no-webgl')){const get=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(kind,...args){return /webgl/.test(kind)?null:get.call(this,kind,...args)}}
</script>
<script src="/js/shared/prepaint-theme.js?v=cyberwar-browser-test"></script>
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
	release := make(chan struct{})
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		switch r.URL.Path {
		case "/":
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			_, _ = w.Write([]byte(html))
		case "/js/chat/cyberwar-scene.js":
			w.Header().Set("Content-Type", "application/javascript")
			_, _ = w.Write([]byte(scene))
		case "/api/realtime-speech/config", "/api/realtime-speech/catalog":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"enabled":true,"profiles":[{"id":"local","name":"Live fixture","provider":"speech_lab","enabled":true}]}`))
		case "/api/chat/sessions", "/api/chat/sessions/default", "/api/integrations/webhosts":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"sessions":[],"webhosts":[],"session":{"id":"default"}}`))
		default:
			if strings.HasSuffix(r.URL.Path, "/land.webp") {
				switch r.URL.Query().Get("mode") {
				case "missing":
					http.NotFound(w, r)
					return
				case "late":
					// The map waits until the test lets it go, however slow the machine is.
					select {
					case <-release:
					case <-r.Context().Done():
						return
					}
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
		if err := p.Timeout(90 * time.Second).Wait(rod.Eval(`() => window.__cyberwar?.runtime?.ready && __cyberwar.runtime.canvas.classList.contains('is-ready')`)); err != nil {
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
	p.MustElement("#chat-theme-btn").MustClick()
	p.MustElement(`.chat-theme-option[data-theme="cyberwar"]`).MustClick()
	ready()
	check(`() => localStorage.getItem('aurago-theme')==='cyberwar' && document.querySelector('#chat-theme-icon').dataset.chatIcon==='theme-cyberwar' && !!document.querySelector('.cyberwar-nav')`, "picker, persistence, icon or navigation failed")
	p.MustReload().MustWaitLoad()
	ready()
	check(`() => document.documentElement.dataset.theme==='cyberwar' && __pending.size===1`, "reload failed or duplicated scheduler")
	// The chat drives the map. The steps are advanced by hand, without waiting for real time.
	check(`() => {
        const s=AuraGoCyberwar,first=s.debug({level:__cyberwar.levels-1,reveal:9000});
        return first.nodes>=20 && first.labels>=10 && first.red===0 && !first.busy && first.home.every(Number.isFinite) && first.shield>=54;
    }`, "the map was not drawn at rest")
	check(`() => {
        __sounds.length=0;const s=AuraGoCyberwar,names=()=>__sounds.map(x=>x[0]);
        const sent=s.debug({chat:'sent'}),busy=s.debug({chat:'busy',seconds:1});
        if(!(sent.arcs>0 && busy.busy && names().includes('scene:uplink')))return false;
        const started=s.debug({tool:{state:'started',tool_name:'web_search'},seconds:2});
        if(!(started.arcs>0 && names().includes('scene:link')))return false;
        s.debug({tool:{state:'succeeded',tool_name:'web_search'},seconds:2});
        const answer=s.debug({chat:'received',seconds:2});
        return answer.waves>0 && !s.debug({chat:'idle'}).busy && !names().includes('scene:impact');
    }`, "sent, busy, tools, answer or idle did not reach the map")
	check(`() => {
        __sounds.length=0;const s=AuraGoCyberwar,hit=s.debug({chat:'error',seconds:2.4}),after=s.debug({seconds:40});
        return hit.hits>0 && hit.alarm>0.5 && after.alarm<0.05 && __sounds.some(x=>x[0]==='scene:impact') && __sounds.every(x=>Math.abs(x[1])<=0.75);
    }`, "an error must break on the shield and fade again")
	check(`() => {
        const level=v=>dispatchEvent(new CustomEvent('aurago:cyberwar-threat',{detail:{level:v}}));
        level(1);const high=AuraGoCyberwar.debug({seconds:4}).alarm;level(0);const low=AuraGoCyberwar.debug({seconds:12}).alarm;
        return high>0.6 && low<0.1;
    }`, "the threat level did not colour the shield")
	// Home is the city of the browser's own time zone; the map may be framed around any place on earth.
	check(`() => [[-33.9,151.2],[40.7,-74],[64.1,-21.9],[-54.8,-68.3]].every(zone=>{const d=AuraGoCyberwar.debug({zone});return d.home[0]>0 && d.home[0]<innerWidth && d.home[1]>40 && d.home[1]<innerHeight-40})`, "home left the picture")
	p.MustEval(`() => AuraGoCyberwar.debug({zone:[52.5,13.4],chat:'sent',seconds:1.2})`)
	artifact("cyberwar-scene")
	check(`() => __pending.size===0 && (AuraGoCyberwar.sync(),__pending.size===1)`, "scene did not resume after stepping by hand")

	p.MustElement("#user-input").MustInput("Das Lagezentrum bleibt bedienbar")
	p.MustElement("#send-btn").MustClick()
	check(`() => __submitted==='Das Lagezentrum bleibt bedienbar'`, "composer blocked by graphics")
	check(`() => !!document.elementFromPoint(innerWidth/2,innerHeight/2)?.closest('#chat-box,.app-main,body') && getComputedStyle(document.getElementById('cyberwar-scene')).pointerEvents==='none'`, "the scene takes clicks away from the chat")

	for i := 0; i < 2; i++ {
		check(`() => {window.__old=__cyberwar.runtime;setChatTheme('dark');return __cyberwar.runtime===null && __pending.size===0 && !document.querySelector('#cyberwar-scene,.cyberwar-nav,.cyberwar-status,.cyberwar-welcome,.cyberwar-glyph,.cyberwar-instruments') && __old.gl.isContextLost()}`, "theme exit left parts of the theme or GPU resources")
		p.MustEval(`() => setChatTheme('cyberwar')`)
		ready()
		check(`() => __pending.size===1 && document.querySelectorAll('#cyberwar-scene').length===1 && document.querySelectorAll('.cyberwar-status').length===1`, "theme restart duplicated something")
	}
	p.MustEval(`() => {Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));window.__paused=__cyberwar.runtime.now}`)
	check(`() => __pending.size===0 && __cyberwar.runtime.now===__paused`, "hidden tab did not pause")
	p.MustEval(`() => {delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))}`)
	check(`() => __pending.size===1`, "visible tab did not resume")
	// The governor: slow pictures lower the level step by step, a single hitch does not.
	check(`() => {
        const r=__cyberwar.runtime,feed=(frame,n,gpu=null)=>{for(let i=0;i<n;i++)__cyberwar.regulate(r,gpu,frame)},calm=()=>Object.assign(r.stats,{time:0,frames:0,gpu:0,gpuFrames:0});
        // A remote session at 32 pictures a second with an idle graphics card keeps the full sharpness.
        r.level=0;calm();feed(31,300,2);if(r.level!==0)return false;
        r.level=__cyberwar.levels-2;calm();
        feed(400,20);if(r.level!==__cyberwar.levels-2)return false;
        feed(33,120);if(r.level!==__cyberwar.levels-2)return false;
        feed(70,120);
        return r.level===__cyberwar.levels-1;
    }`, "the governor did not follow the load")

	p.MustEval(`() => {window.__gl=__cyberwar.runtime.gl;window.__loss=__gl.getExtension('WEBGL_lose_context');__loss.loseContext()}`)
	p.MustWait(`() => __cyberwar.runtime.lost`)
	check(`() => __pending.size===0 && !__cyberwar.runtime.canvas.classList.contains('is-ready')`, "context loss did not reveal the still picture")
	p.MustEval(`() => __loss.restoreContext()`)
	ready()
	check(`() => __cyberwar.runtime.gl!==__gl`, "context restore failed to recreate resources")
	reduce("reduce")
	p.Timeout(30 * time.Second).MustWait(`() => __cyberwar.runtime?.still && __cyberwar.runtime.ready`)
	check(`() => __pending.size===0 && AuraGoCyberwar.debug().arcs===3 && !getComputedStyle(document.documentElement).getPropertyValue('--cyberwar-poster').trim()`, "reduced motion must show one still map without a running loop")
	check(`() => __errors.length===0`, "unexpected browser errors: "+p.MustEval(`() => __errors.join(' | ')`).Str())

	// Layout over the still map.
	for _, size := range [][2]int{{1920, 1080}, {1180, 800}, {768, 1024}, {390, 844}} {
		p.MustSetViewport(size[0], size[1], 1, size[0] < 768)
		p.MustReload().MustWaitLoad()
		p.Timeout(15 * time.Second).MustWait(`() => window.__cyberwar?.runtime?.ready && !!document.querySelector('.cyberwar-nav')`)
		p.MustEval(`async () => {await document.fonts.ready; await new Promise(r=>setTimeout(r,300))}`)
		if small := p.MustEval(`() => {
            const buttons=[...document.querySelectorAll('.app-header button:not(.chat-theme-option),#chat-form > button,.cyberwar-nav > a,.cyberwar-nav > button')].filter(e=>e.getClientRects().length && getComputedStyle(e).visibility!=='hidden');
            return buttons.map(e=>[e.id||e.getAttribute('aria-label'),e.getBoundingClientRect()]).filter(([,r])=>r.width<44||r.height<44).map(([n,r])=>n+' '+r.width.toFixed(1)+'x'+r.height.toFixed(1)).concat(document.body.scrollWidth>innerWidth?['page wider than window']:[]).join(', ');
        }`).Str(); small != "" {
			t.Errorf("touch targets below 44px or overflow at %v: %s", size, small)
		}
		check(`() => {
            const nav=document.querySelector('.cyberwar-nav').getBoundingClientRect(),g=document.querySelector('.greeting-row').getBoundingClientRect(),send=document.getElementById('send-btn').getBoundingClientRect();
            return (innerWidth<768 ? g.top>=nav.bottom : g.left>=nav.right) && g.right<=innerWidth && send.right<=innerWidth && send.bottom<=innerHeight;
        }`, fmt.Sprintf("greeting, navigation or composer bounds at %v", size))
		artifact(fmt.Sprintf("cyberwar-greeting-%dx%d", size[0], size[1]))
	}
	p.MustSetViewport(960, 540, 1, false)
	reduce("no-preference")
	for _, mode := range []string{"missing", "no-webgl", "late"} {
		p.MustNavigate(server.URL + "/?" + mode)
		if mode == "late" {
			p.Timeout(30 * time.Second).MustWait(`() => window.__cyberwar?.runtime && !__cyberwar.runtime.ready`)
			p.MustEval(`() => setChatTheme('dark')`)
			// Let the delayed map arrive after the theme has gone.
			close(release)
			p.MustEval(`() => new Promise(resolve=>setTimeout(resolve,1500))`)
		} else {
			p.MustWaitLoad()
			p.Timeout(60 * time.Second).MustWait(`() => window.__cyberwar && !__cyberwar.runtime`)
			check(`async () => {const image=new Image();image.src=getComputedStyle(document.body,'::before').backgroundImage.slice(5,-2);await image.decode();return image.naturalWidth===1920}`, "complete still picture missing")
		}
		check(`() => !document.querySelector('#cyberwar-scene') && __pending.size===0`, "fallback or late load activated a discarded renderer: "+mode)
	}
}
