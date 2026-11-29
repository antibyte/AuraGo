package server

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"regexp"
	"runtime"
	"strings"
	"testing"
	"time"

	"aurago/ui"
	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/launcher"
)

func TestStarTraderStrudelPlayerPolicy(t *testing.T) {
	s, token, _ := testDesktopPermissionServer(t)
	s.Cfg.VirtualDesktop.Enabled = true
	handler := securityHeadersMiddleware(http.HandlerFunc(s.handleStarTraderStrudel), false, false)
	for _, tc := range []struct {
		name, method, token string
		status              int
	}{
		{"anonymous", "GET", "", 401}, {"invalid token", "GET", "invalid", 403},
		{"read", "GET", token, 200}, {"head", "HEAD", token, 200}, {"mutation", "POST", token, 405},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r := httptest.NewRequest(tc.method, "https://trader.test"+startraderStrudelPath, nil)
			if tc.token != "" {
				r.Header.Set("Authorization", "Bearer "+tc.token)
			}
			w := httptest.NewRecorder()
			handler.ServeHTTP(w, r)
			if w.Code != tc.status {
				t.Fatalf("status %d, want %d", w.Code, tc.status)
			}
			if tc.status == 405 && w.Header().Get("Allow") != "GET, HEAD" {
				t.Fatalf("Allow header %q", w.Header().Get("Allow"))
			}
			if tc.status != 200 {
				return
			}
			csp := w.Header().Get("Content-Security-Policy")
			for _, part := range []string{
				"sandbox allow-scripts;", "connect-src 'none'", "default-src 'none'", "frame-ancestors 'self'",
				"https://trader.test/js/vendor/strudel/strudel.js", "https://trader.test/js/desktop/apps/startrader/strudel-player.js",
			} {
				if !strings.Contains(csp, part) {
					t.Fatalf("missing %q in %s", part, csp)
				}
			}
			if strings.Contains(csp, "allow-same-origin") || w.Header().Get("X-Frame-Options") != "SAMEORIGIN" {
				t.Fatal("frame isolation lost")
			}
			if w.Header().Get("Cache-Control") != "no-store" || w.Header().Get("Referrer-Policy") != "no-referrer" {
				t.Fatal("cache or referrer policy lost")
			}
			if !strings.HasPrefix(w.Header().Get("Content-Type"), "text/html") {
				t.Fatalf("content type %q", w.Header().Get("Content-Type"))
			}
			if tc.method == "HEAD" {
				if w.Body.Len() != 0 {
					t.Fatal("HEAD returned a body")
				}
				return
			}
			body := w.Body.String()
			for _, part := range []string{
				`<meta name="startrader-parent" content="https://trader.test">`, `id="sound"`,
				`<script src="https://trader.test/js/vendor/strudel/strudel.js?v=`,
				`<script src="https://trader.test/js/desktop/apps/startrader/strudel-player.js?v=`,
			} {
				if !strings.Contains(body, part) {
					t.Fatalf("body misses %q: %s", part, body)
				}
			}
			if n := len(regexp.MustCompile(`<script src="[^"]+\?v=[^"]*"></script>`).FindAllString(body, -1)); n != 2 {
				t.Fatalf("want two versioned scripts, got %d", n)
			}
			if regexp.MustCompile(`<script(?:\s[^>]*)?>[^<]`).MatchString(body) {
				t.Fatal("inline script body")
			}
		})
	}

	t.Run("invalid host", func(t *testing.T) {
		r := httptest.NewRequest("GET", "https://trader.test"+startraderStrudelPath, nil)
		r.Host = "a b"
		r.Header.Set("Authorization", "Bearer "+token)
		w := httptest.NewRecorder()
		s.handleStarTraderStrudel(w, r)
		if w.Code != http.StatusBadRequest {
			t.Fatalf("status %d, want 400", w.Code)
		}
	})

	s.Cfg.VirtualDesktop.Enabled = false
	r := httptest.NewRequest("GET", "https://trader.test"+startraderStrudelPath, nil)
	r.Header.Set("Authorization", "Bearer "+token)
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, r)
	if w.Code != http.StatusServiceUnavailable {
		t.Fatalf("disabled Desktop: %d", w.Code)
	}
}

func TestStarTraderStrudelCSPNamesBothScripts(t *testing.T) {
	csp := startraderStrudelCSP("https://x.test")
	for _, part := range []string{"https://x.test/js/vendor/strudel/strudel.js", "https://x.test/js/desktop/apps/startrader/strudel-player.js", "blob:"} {
		if !strings.Contains(csp, part) {
			t.Fatalf("missing %q", part)
		}
	}
	if strings.Contains(csp, "synth-studio") {
		t.Fatal("CSP still names the Synth Studio player")
	}
}

func TestStarTraderStrudelBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1")
	}
	bin := os.Getenv("CHROME_BIN")
	if bin == "" {
		var ok bool
		bin, ok = launcher.LookPath()
		if !ok {
			t.Fatal("Chrome or Edge required")
		}
	}
	ctx, cancel := context.WithTimeout(context.Background(), 150*time.Second)
	defer cancel()
	l := launcher.New().Context(ctx).Bin(bin).Headless(true).NoSandbox(true).Leakless(runtime.GOOS != "windows").Set("autoplay-policy", "no-user-gesture-required")
	control, err := l.Launch()
	if err != nil {
		t.Fatal(err)
	}
	defer l.Kill()
	browser := rod.New().Context(ctx).ControlURL(control).MustConnect()
	defer browser.Close()
	s := newDesktopFilesystemTestServer(t)
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(ui.Content)))
	mux.HandleFunc(startraderStrudelPath, s.handleStarTraderStrudel)
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, _ *http.Request) {
		fmt.Fprint(w, `<!doctype html><div id="host"></div>`+
			`<script src="/js/desktop/apps/startrader/core.js"></script><script src="/js/desktop/apps/startrader/rng.js"></script>`+
			`<script src="/js/desktop/apps/startrader/music-tracks.js"></script><script src="/js/desktop/apps/startrader/music.js"></script><script>
window.errors=[];addEventListener('error',e=>errors.push(e.message));addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
window.changes=[];
window.music=StarTrader.music.create({host:document.querySelector('#host'),label:'Enable music',title:'StarTrader music',volume:0.8,onChange:s=>changes.push(s.state)});
window.wait=ms=>new Promise(r=>setTimeout(r,ms));
window.until=async(fn,ms)=>{const end=performance.now()+ms;while(performance.now()<end){if(fn())return true;await wait(50);}return false;};
</script>`)
	})
	srv := httptest.NewServer(securityHeadersMiddleware(mux, false, false))
	defer srv.Close()
	page := browser.MustPage().Timeout(140 * time.Second)
	defer page.Close()
	page.MustNavigate(srv.URL + "/fixture").MustWaitLoad()
	if page.MustEval(`()=>document.querySelectorAll('iframe').length`).Int() != 0 {
		t.Fatal("frame created before the first situation")
	}
	play := func(situation, archetype string) {
		page.MustEval(`(s,a)=>{const p=StarTrader.musicTracks.paramsFor('browser-smoke',3,a);music.setSituation(s,p,{immediate:true});}`, situation, archetype)
		if !page.MustEval(`()=>until(()=>['playing','blocked','error','unavailable'].includes(music.state().state),30000)`).Bool() {
			t.Fatalf("%s/%s: no answer from the frame", situation, archetype)
		}
		st := page.MustEval(`()=>music.state().state`).Str()
		if st == "blocked" {
			page.MustElement("iframe").MustFrame().MustElement("#sound").MustClick()
			if !page.MustEval(`()=>until(()=>music.state().state==='playing',10000)`).Bool() {
				t.Fatalf("%s/%s: still blocked after the click", situation, archetype)
			}
		} else if st != "playing" {
			t.Fatalf("%s/%s: state %s", situation, archetype, st)
		}
	}
	play("title", "league")
	frame := page.MustElement("iframe").MustFrame()
	if page.MustEval(`()=>document.querySelectorAll('iframe').length`).Int() != 1 {
		t.Fatal("expected exactly one frame")
	}
	tap := `()=>{const out=strudel.getSuperdoughAudioController().output;if(!window.__tap){const a=strudel.getAudioContext().createAnalyser();out.destinationGain.connect(a);window.__tap=a;}const a=window.__tap,b=new Float32Array(a.fftSize);a.getFloatTimeDomainData(b);return b.some(v=>Math.abs(v)>.0005);}`
	frame.MustWait(tap)
	if !frame.MustEval(`()=>['bd','sd','hh','oh','cp'].every(name=>strudel.getSound(name)?.data.type==='synth')`).Bool() {
		t.Fatal("drum voices missing")
	}
	if !frame.MustEval(`()=>{try{const n=new AudioWorkletNode(strudel.getAudioContext(),'supersaw-oscillator');n.disconnect();return true}catch{return false}}`).Bool() {
		t.Fatal("supersaw worklet failed to register")
	}
	if !page.MustEval(`()=>{try{document.querySelector('iframe').contentWindow.document;return false}catch(e){return e.name==='SecurityError'}}`).Bool() {
		t.Fatal("frame shares the desktop origin")
	}
	if !frame.MustEval(`async()=>{try{await fetch('/api/desktop/bootstrap');return false}catch{return true}}`).Bool() {
		t.Fatal("frame can reach APIs")
	}
	if page.MustEval(`()=>music.state().gainMode`).Str() != "native" {
		t.Fatal("expected the native master gain")
	}
	level := func() float64 {
		return frame.MustEval(`()=>strudel.getSuperdoughAudioController().output.destinationGain.gain.value`).Num()
	}
	page.MustEval(`()=>music.setVolume(0.5)`)
	time.Sleep(1200 * time.Millisecond)
	if got := level(); got < 0.2 || got > 0.22 {
		t.Fatalf("gain %f, want 0.2125", got)
	}
	page.MustEval(`()=>music.setVolume(0)`)
	time.Sleep(1200 * time.Millisecond)
	if got := level(); got > 0.001 {
		t.Fatalf("volume 0 left gain %f", got)
	}
	page.MustEval(`()=>music.setVolume(0.8)`)
	frame.MustWait(tap)

	for _, archetype := range []string{"league", "pirate"} {
		for _, name := range []string{"title", "port_core", "port_frontier", "port_pirate", "cruise", "tension", "combat", "hyper", "win", "loss"} {
			if archetype == "league" && name == "title" {
				continue
			}
			play(name, archetype)
		}
	}
	// forged messages: wrong origin and a stale request must not change the state
	before := page.MustEval(`()=>music.state().state`).Str()
	page.MustEval(`()=>dispatchEvent(new MessageEvent('message',{data:{startrader:1,type:'error',request:1,message:'forged'},origin:'null'}))`)
	if page.MustEval(`()=>music.state().state`).Str() != before {
		t.Fatal("forged message accepted")
	}
	page.MustEval(`()=>music.dispose()`)
	if page.MustEval(`()=>document.querySelectorAll('iframe').length`).Int() != 0 || page.MustEval(`()=>music.state().state`).Str() != "off" {
		t.Fatal("dispose left the frame")
	}
	if page.MustEval(`()=>errors.length`).Int() != 0 {
		t.Fatal(page.MustEval(`()=>JSON.stringify(errors)`).Str())
	}
}
