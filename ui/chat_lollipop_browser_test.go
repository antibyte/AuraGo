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

func TestLollipopEmbeddedAssetsAndLocales(t *testing.T) {
	const models = "3d/chat-lollipop/v1/"
	for name, size := range map[string][2]int{
		"img/lollipop/poster-4k.webp": {3840, 2160}, "img/lollipop/poster-2k.webp": {2048, 1152}, "img/lollipop/poster-mobile.webp": {1080, 1920},
	} {
		data, err := Content.ReadFile(name)
		if err != nil {
			t.Fatal(err)
		}
		cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
		if err != nil || cfg.Width != size[0] || cfg.Height != size[1] {
			t.Fatalf("invalid embedded image %s: %v %v", name, cfg, err)
		}
	}
	var valley struct {
		Layers []struct {
			Name  string `json:"name"`
			Cells [2]int `json:"cells"`
			At    int    `json:"at"`
		} `json:"layers"`
	}
	data, err := Content.ReadFile(models + "valley.json")
	if err != nil || json.Unmarshal(data, &valley) != nil {
		t.Fatalf("valley.json: %v", err)
	}
	relief, err := Content.ReadFile(models + "relief.bin")
	if err != nil {
		t.Fatal(err)
	}
	cells := 0
	for _, layer := range valley.Layers {
		if layer.At != cells {
			t.Errorf("relief of %s starts at %d, want %d", layer.Name, layer.At, cells)
		}
		cells += layer.Cells[0] * layer.Cells[1]
	}
	if len(relief) != cells*2 {
		t.Errorf("relief.bin has %d bytes, valley.json describes %d", len(relief), cells*2)
	}
	files := []string{"gummy-bear.glb", "biscuit-train.glb", "cloud.webp", "puff.webp"}
	for _, layer := range []string{"hills", "bridge", "ground", "left", "right"} {
		files = append(files, "valley-"+layer+"-l.webp", "valley-"+layer+"-m.webp")
	}
	for _, name := range files {
		if data, err := Content.ReadFile(models + name); err != nil || len(data) == 0 {
			t.Errorf("missing embedded Lollipop asset %s", name)
		}
	}
	if data, err := Content.ReadFile("img/lollipop/CREDITS.md"); err != nil || len(data) == 0 {
		t.Error("missing credits of the Lollipop pictures")
	}
	locales, err := Content.ReadDir("lang/chat")
	if err != nil {
		t.Fatal(err)
	}
	for _, locale := range locales {
		var dict map[string]string
		data, err := Content.ReadFile("lang/chat/" + locale.Name())
		if err != nil || json.Unmarshal(data, &dict) != nil || dict["chat.theme_lollipop"] == "" || dict["chat.lollipop_title"] == "" || dict["chat.soundscape_sound_plop"] == "" {
			t.Errorf("Lollipop label missing in %s", locale.Name())
		}
	}
}

// Use the actual Chat DOM, picker and theme loader. Only backend data and submission are
// fixtures; the WebGL renderer and requestAnimationFrame are real. Menus, drawers and the
// speech dialog run through the rail shared with Galaxy and are covered by its smoke test.
func TestLollipopBrowserSmoke(t *testing.T) {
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
	scene := strings.Replace(readDesktopAssetText(t, "js/chat/lollipop-scene.js"), "    window.AuraGoLollipop =", `
    window.__lollipop = {get runtime(){return runtime}, regulate, levels: LADDER.length};
    window.AuraGoLollipop =`, 1)
	scene = strings.Replace(scene, "'?v=' +", "'?mode=' + encodeURIComponent(location.search.slice(1)) + '&v=' +", 1)
	scene = strings.ReplaceAll(scene, "requestAnimationFrame(", "window.__lollipopRequestFrame(")
	scene = strings.ReplaceAll(scene, "cancelAnimationFrame(", "window.__lollipopCancelFrame(")
	html := regexp.MustCompile(`(?s)<script\b[^>]*>.*?</script>`).ReplaceAllString(readDesktopAssetText(t, "index.html"), "")
	html = regexp.MustCompile(`\{\{[^}]*\}\}`).ReplaceAllString(html, "")
	fixture := `<script>
document.documentElement.lang='de';window.BUILD_VERSION='lollipop-browser-test';window.I18N=Object.assign(` + readDesktopAssetText(t, "lang/common/de.json") + `,` + readDesktopAssetText(t, "lang/chat/de.json") + `);
window.__errors=[];addEventListener('error',e=>__errors.push(e.message));
const error=console.error;console.error=(...a)=>{__errors.push(a.join(' '));error(...a)};
window.__sounds=[];window.AuraChatActivity={emit:(type,detail)=>__sounds.push([type,detail?.pan]),snapshot:()=>({busy:false,audio:[]})};
window.__pending=new Set();const nativeRAF=requestAnimationFrame.bind(window),nativeCancel=cancelAnimationFrame.bind(window);
window.__lollipopRequestFrame=fn=>{const id=nativeRAF(t=>{__pending.delete(id);fn(t)});__pending.add(id);return id};
window.__lollipopCancelFrame=id=>{__pending.delete(id);nativeCancel(id)};
if(location.search.includes('no-webgl')){const get=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(kind,...args){return /webgl/.test(kind)?null:get.call(this,kind,...args)}}
</script>
<script src="/js/shared/prepaint-theme.js?v=lollipop-browser-test"></script>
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
		case "/js/chat/lollipop-scene.js":
			w.Header().Set("Content-Type", "application/javascript")
			_, _ = w.Write([]byte(scene))
		case "/api/realtime-speech/config", "/api/realtime-speech/catalog":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"enabled":true,"profiles":[{"id":"local","name":"Live fixture","provider":"speech_lab","enabled":true}]}`))
		case "/api/chat/sessions", "/api/chat/sessions/default", "/api/integrations/webhosts":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"sessions":[],"webhosts":[],"session":{"id":"default"}}`))
		default:
			if strings.HasSuffix(r.URL.Path, "/puff.webp") {
				switch r.URL.Query().Get("mode") {
				case "missing":
					http.NotFound(w, r)
					return
				case "late":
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
		if err := p.Timeout(90 * time.Second).Wait(rod.Eval(`() => window.__lollipop?.runtime?.ready && __lollipop.runtime.canvas.classList.contains('is-ready')`)); err != nil {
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
	p.MustElement(`.chat-theme-option[data-theme="lollipop"]`).MustClick()
	ready()
	check(`() => localStorage.getItem('aurago-theme')==='lollipop' && document.querySelector('#chat-theme-icon').dataset.chatIcon==='theme-lollipop' && !!document.querySelector('.lollipop-nav')`, "picker, persistence, icon or navigation failed")
	p.MustReload().MustWaitLoad()
	ready()
	check(`() => document.documentElement.dataset.theme==='lollipop' && __pending.size===1`, "reload failed or duplicated scheduler")
	// The chat drives the valley. The steps are advanced by hand, without waiting for real time.
	check(`() => {
        const s=AuraGoLollipop,first=s.debug({level:__lollipop.levels-1});
        return first.calls>0 && first.triangles>100000 && first.train==='parked' && first.raining===0 && first.gloom===0;
    }`, "the valley was not drawn at rest")
	check(`() => {
        __sounds.length=0;const s=AuraGoLollipop,sent=s.debug({chat:'sent',seconds:0.5}),busy=s.debug({chat:'busy',seconds:4}),names=()=>__sounds.map(x=>x[0]);
        if(!(sent.train!=='parked' && busy.lively>0.8 && names().includes('scene:whistle') && names().includes('scene:train')))return false;
        const answer=s.debug({chat:'received',seconds:0.6});
        if(!(answer.raining>20 && names().includes('scene:sprinkles')))return false;
        const calm=s.debug({chat:'idle',seconds:30});
        return calm.train==='parked' && calm.raining===0 && calm.lively<0.1 && names().includes('scene:arrive');
    }`, "sent, busy, answer or idle did not reach the valley")
	check(`() => {
        __sounds.length=0;const s=AuraGoLollipop,fall=s.debug({chat:'error',seconds:1.5}),dark=s.debug({seconds:1.5}),after=s.debug({seconds:25});
        return fall.plunge && dark.gloom>0.5 && !after.plunge && after.gloom<0.05 && __sounds.some(x=>x[0]==='scene:plop') && __sounds.every(x=>Math.abs(x[1])<=0.8);
    }`, "an error must send one bear into the chocolate and bring it back")
	artifact("lollipop-scene")
	check(`() => __pending.size===0 && (AuraGoLollipop.sync(),__pending.size===1)`, "scene did not resume after stepping by hand")

	p.MustElement("#user-input").MustInput("Das Bonbontal bleibt bedienbar")
	p.MustElement("#send-btn").MustClick()
	check(`() => __submitted==='Das Bonbontal bleibt bedienbar'`, "composer blocked by graphics")
	check(`() => !!document.elementFromPoint(innerWidth/2,innerHeight/2)?.closest('#chat-box,.app-main,body') && getComputedStyle(document.getElementById('lollipop-scene')).pointerEvents==='none'`, "the scene takes clicks away from the chat")

	p.MustEval(`() => {window.__resources=()=>{const r=__lollipop.runtime,d=AuraGoLollipop.debug({level:__lollipop.levels-1});AuraGoLollipop.sync();return [r.renderer.info.memory.geometries,r.renderer.info.memory.textures,r.renderer.info.programs.length]};window.__baseline=__resources()}`)
	for i := 0; i < 2; i++ {
		check(`() => {window.__old=__lollipop.runtime;setChatTheme('dark');return __lollipop.runtime===null && __pending.size===0 && !document.querySelector('#lollipop-scene,.lollipop-nav,.lollipop-status,.lollipop-welcome,.lollipop-glyph') && __old.renderer.getContext().isContextLost()}`, "theme exit left parts of the theme or GPU resources")
		p.MustEval(`() => setChatTheme('lollipop')`)
		ready()
		// Things that have not been on the picture yet are not counted, so a fresh start may hold less.
		check(`() => __pending.size===1 && document.querySelectorAll('#lollipop-scene').length===1 && __resources().every((n,i)=>n<=__baseline[i])`, "theme restart grew resources")
	}
	p.MustEval(`() => {Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));window.__paused=__lollipop.runtime.now}`)
	check(`() => __pending.size===0 && __lollipop.runtime.now===__paused`, "hidden tab did not pause")
	p.MustEval(`() => {delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))}`)
	check(`() => __pending.size===1`, "visible tab did not resume")
	// The governor: slow pictures lower the level step by step, a single hitch does not.
	check(`() => {
        const r=__lollipop.runtime,feed=(gpu,frame,n)=>{r.stats.time=0;for(let i=0;i<n;i++)__lollipop.regulate(r,gpu,frame)};
        r.level=1;Object.assign(r.stats,{frames:0,gpu:0,gpuFrames:0,good:0,raised:false,locked:false});
        feed(3,400,60);if(r.level!==1)return false;
        feed(28,33,130);if(r.level!==2)return false;
        for(let i=0;i<9;i++)feed(60,70,80);
        return r.level===__lollipop.levels-1;
    }`, "the governor did not follow the load")

	p.MustEval(`() => {window.__gl=__lollipop.runtime.renderer.getContext();window.__loss=__gl.getExtension('WEBGL_lose_context');__loss.loseContext()}`)
	p.MustWait(`() => __lollipop.runtime.lost`)
	check(`() => __pending.size===0 && !__lollipop.runtime.canvas.classList.contains('is-ready')`, "context loss did not reveal the still picture")
	p.MustEval(`() => __loss.restoreContext()`)
	ready()
	check(`() => __lollipop.runtime.renderer.getContext()!==__gl`, "context restore failed to recreate resources")
	reduce("reduce")
	p.MustWait(`() => !__lollipop.runtime`)
	check(`() => __errors.length===0`, "unexpected browser errors: "+p.MustEval(`() => __errors.join(' | ')`).Str())

	// Layout over the still picture.
	for _, size := range [][2]int{{1920, 1080}, {1180, 800}, {768, 1024}, {390, 844}} {
		p.MustSetViewport(size[0], size[1], 1, size[0] < 768)
		p.MustReload().MustWaitLoad()
		p.Timeout(15 * time.Second).MustWait(`() => window.__lollipop && !__lollipop.runtime && !!document.querySelector('.lollipop-nav')`)
		p.MustEval(`async () => {await document.fonts.ready; await new Promise(r=>setTimeout(r,300))}`)
		if small := p.MustEval(`() => {
            const buttons=[...document.querySelectorAll('.app-header button:not(.chat-theme-option),#chat-form > button,.lollipop-nav > a,.lollipop-nav > button')].filter(e=>e.getClientRects().length && getComputedStyle(e).visibility!=='hidden');
            return buttons.map(e=>[e.id||e.getAttribute('aria-label'),e.getBoundingClientRect()]).filter(([,r])=>r.width<44||r.height<44).map(([n,r])=>n+' '+r.width.toFixed(1)+'x'+r.height.toFixed(1)).concat(document.body.scrollWidth>innerWidth?['page wider than window']:[]).join(', ');
        }`).Str(); small != "" {
			t.Errorf("touch targets below 44px or overflow at %v: %s", size, small)
		}
		check(`() => {
            const nav=document.querySelector('.lollipop-nav').getBoundingClientRect(),g=document.querySelector('.greeting-row').getBoundingClientRect(),send=document.getElementById('send-btn').getBoundingClientRect();
            return (innerWidth<768 ? g.top>=nav.bottom : g.left>=nav.right) && g.right<=innerWidth && send.right<=innerWidth && send.bottom<=innerHeight;
        }`, fmt.Sprintf("greeting, navigation or composer bounds at %v", size))
		artifact(fmt.Sprintf("lollipop-greeting-%dx%d", size[0], size[1]))
	}
	p.MustSetViewport(960, 540, 1, false)
	reduce("no-preference")
	for _, mode := range []string{"missing", "no-webgl", "late"} {
		p.MustNavigate(server.URL + "/?" + mode)
		if mode == "late" {
			p.Timeout(30 * time.Second).MustWait(`() => window.__lollipop?.runtime && !__lollipop.runtime.ready`)
			p.MustEval(`() => setChatTheme('dark')`)
			// Let the delayed pictures arrive after the theme has gone.
			p.MustEval(`() => new Promise(resolve=>setTimeout(resolve,1500))`)
		} else {
			p.MustWaitLoad()
			p.Timeout(60 * time.Second).MustWait(`() => window.__lollipop && !__lollipop.runtime`)
			check(`async () => {const image=new Image();image.src=getComputedStyle(document.body,'::before').backgroundImage.slice(5,-2);await image.decode();return image.naturalWidth>=1080}`, "complete still picture missing")
		}
		check(`() => !document.querySelector('#lollipop-scene') && __pending.size===0`, "fallback or late load activated a discarded renderer: "+mode)
	}
}
