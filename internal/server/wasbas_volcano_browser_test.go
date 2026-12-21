package server

import (
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/launcher"
	"github.com/go-rod/rod/lib/proto"
)

// wbvolOpen copies the Volcano Night gallery demo into the project WasBas/<name>, opens it with the runner on the
// graphics device mode (webgl2 or 2d, through the ?gfx= init option of the runner frame), pins the runner frame to
// 960 x 540 at the top left, so a clipped screenshot is the canvas 1:1, runs it and checks the device.
func wbvolOpen(t *testing.T, s *Server, name, mode string) *rod.Page {
	t.Helper()
	src := filepath.Join("..", "wasbas", "examples", "volcano")
	dir := filepath.Join(s.Cfg.VirtualDesktop.WorkspaceDir, "WasBas", name)
	files := map[string]string{"wasbas.json": wbnbManifest}
	entries, err := os.ReadDir(src)
	if err != nil {
		t.Fatal(err)
	}
	for _, e := range entries {
		if filepath.Ext(e.Name()) != ".bas" {
			continue
		}
		data, err := os.ReadFile(filepath.Join(src, e.Name()))
		if err != nil {
			t.Fatal(err)
		}
		files["src/"+e.Name()] = string(data)
	}
	for file, data := range files {
		p := filepath.Join(dir, filepath.FromSlash(file))
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte(data), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	tune := wbgfxSwiftShader
	if os.Getenv("WASBAS_SHOT_GPU") == "1" {
		// The real GPU: ANGLE on Direct3D 11, no SwiftShader opt-in, the GPU blocklist ignored.
		tune = func(l *launcher.Launcher) {
			l.Delete("disable-gpu")
			l.Delete("enable-unsafe-swiftshader")
			l.Set("use-angle", "d3d11")
			l.Set("ignore-gpu-blocklist")
		}
	}
	page := wbnbPageWith(t, s, tune)
	// The IDE sets frame.src to the bare runner path; the wrapped setter appends the mode (TestWasBasGfxDevicesBrowser).
	page.MustEval(`(mode)=>{const d=Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype,'src');Object.defineProperty(HTMLIFrameElement.prototype,'src',{configurable:true,enumerable:d.enumerable,get(){return d.get.call(this);},set(v){const s=String(v);d.set.call(this,s==='/api/desktop/wasbas/runner'?s+'?gfx='+mode:s);}});}`, mode)
	page.MustEval(`()=>auditTest.openApp('wasbas',{path:'WasBas/` + name + `'})`)
	wbnbWait(t, page, "the project opens", `()=>document.querySelector(`+wbnbJS(wbnbRoot)+`)?.dataset.project==='WasBas/`+name+`'`)
	page.MustEval(`(sel)=>{const f=document.querySelector(sel);f.style.cssText+=';position:fixed;z-index:99999;left:0;top:40px;width:960px;height:540px;border:0;'}`, wbnbWin+` .wb-runner-frame`)
	wbnbClick(t, page, "the run button is ready", wbnbWin+` [data-wb="run"]`)
	wbnbWait(t, page, "the program is running", `()=>document.querySelector(`+wbnbJS(wbnbRoot)+`)?.dataset.runState==='running'`)
	frame := page.MustElement(wbnbWin + ` .wb-runner-frame`).MustFrame()
	kind := ""
	for deadline := time.Now().Add(15 * time.Second); kind != mode && time.Now().Before(deadline); time.Sleep(250 * time.Millisecond) {
		kind = frame.MustEval(`()=>document.querySelector('canvas.wb-canvas')?.dataset.gfx||''`).String()
	}
	if kind != mode {
		t.Fatalf("the runner draws with %q, want %q\nstate: %s", kind, mode, wbnbDump(page))
	}
	if os.Getenv("WASBAS_SHOT_GPU") == "1" {
		r := page.MustEval(`()=>{const c=document.createElement('canvas');const g=c.getContext('webgl2');if(!g)return 'no webgl2';const e=g.getExtension('WEBGL_debug_renderer_info');return e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):'no renderer info';}`).String()
		t.Logf("renderer: %s", r)
	}
	return page
}

// wbvolFPS measures the frame rate of the page over d with requestAnimationFrame.
func wbvolFPS(page *rod.Page, d time.Duration) float64 {
	return page.MustEval(`(ms)=>new Promise(res=>{let n=0;const t0=performance.now();const f=()=>{n++;if(performance.now()-t0>=ms)res(n*1000/(performance.now()-t0));else requestAnimationFrame(f);};requestAnimationFrame(f);})`, d.Milliseconds()).Num()
}

// TestWasBasVolcanoShots takes the review screenshots of the Volcano Night demo (2D particles, Part 5) on the WebGL2
// and the Canvas2D device: the opening frames, the calm night, two fireworks, an eruption and the storm (twice, to catch lightning).
// Gated by AURAGO_RUN_BROWSER_SMOKE=1 and WASBAS_SHOTS_DIR; WASBAS_SHOT_MODES (for example "webgl2") limits the devices:
//
//	AURAGO_RUN_BROWSER_SMOKE=1 WASBAS_SHOTS_DIR=C:/disposable/wasbas/particles2d/shots/round1 go test ./internal/server -run TestWasBasVolcanoShots -count=1 -timeout 30m
func TestWasBasVolcanoShots(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the Volcano Night screenshot harness")
	}
	dir := os.Getenv("WASBAS_SHOTS_DIR")
	if dir == "" {
		t.Skip("set WASBAS_SHOTS_DIR to a folder for the screenshots")
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	s, _, _ := testDesktopPermissionServer(t)
	configureDesktopAppsHandlerTest(t, s)
	s.Logger = slog.Default()
	s.Cfg.Auth.Enabled = false
	modes := []string{"webgl2", "2d"}
	if m := os.Getenv("WASBAS_SHOT_MODES"); m != "" {
		modes = strings.Split(m, ",")
	}
	for _, mode := range modes {
		t.Run(mode, func(t *testing.T) {
			page := wbvolOpen(t, s, "volcano"+mode, mode)
			seq := wbnbState(t, page).Seq
			shot := func(n int, scene string, wait time.Duration) {
				time.Sleep(wait)
				if st := wbnbState(t, page); st.Seq != seq {
					t.Fatalf("the program ended before the %s shot: %+v\nstate: %s", scene, st, wbnbDump(page))
				}
				wbmirShot(t, page, dir, fmt.Sprintf("volcano-%s-%d-%s", mode, n, scene))
			}
			gpu := os.Getenv("WASBAS_SHOT_GPU") == "1"
			shot(0, "start", 300*time.Millisecond)
			calm := 5 * time.Second
			if gpu {
				calm = 12 * time.Second
			}
			shot(1, "calm", calm)
			if gpu {
				t.Logf("calm: %.1f fps (requestAnimationFrame)", wbvolFPS(page, 2*time.Second))
			}
			// The click focuses the runner and launches a firework at the clicked spot; F launches the next preset one.
			r := page.MustElement(wbnbWin + ` .wb-runner-frame`).MustShape().Box()
			page.Mouse.MustMoveTo(r.X+r.Width*0.22, r.Y+r.Height*0.25).MustClick(proto.InputMouseButtonLeft)
			time.Sleep(300 * time.Millisecond)
			wbmirKey(page, input.KeyF)
			// SwiftShader needs the long waits; at real speed (amp 4) the rocket flies 0.7 to 0.8 s, the shells live 1.9 s and the crackle peaks about 0.3 s later.
			fw1, fw2 := 2200*time.Millisecond, 700*time.Millisecond
			if gpu {
				fw1, fw2 = 850*time.Millisecond, 1900*time.Millisecond
			}
			shot(2, "firework", fw1)
			shot(6, "firework2", fw2)
			time.Sleep(3 * time.Second)
			wbmirKey(page, input.Space)
			shot(3, "eruption", 400*time.Millisecond)
			time.Sleep(3 * time.Second)
			wbmirKey(page, input.KeyD)
			shot(4, "storm", 10*time.Second)
			shot(5, "storm2", 1500*time.Millisecond)
			if gpu {
				t.Logf("storm: %.1f fps (requestAnimationFrame)", wbvolFPS(page, 2*time.Second))
			}
			if got := page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).String(); got != "[]" {
				t.Fatalf("script errors in the page: %s\nstate: %s", got, wbnbDump(page))
			}
		})
	}
}
