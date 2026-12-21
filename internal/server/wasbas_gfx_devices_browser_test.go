package server

import (
	"log/slog"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/launcher"
)

// The green patch appears only after two overlapping hulls pass the live
// transparent-mask checks. Both devices must map frame 1 of the sheet. The cyan
// block is 300 additive particles; the yellow Rect drawn after them must keep the
// normal blend (particles Part 0 section 10.4).
const wbgfxSpriteProgram = `Screen 320, 180
Dim dot = LoadImage("assets/dot.png")
Dim blip = LoadSound("assets/blip.wav")
PlaySound blip
Dim sheet = CreateImage(16, 8)
SetFrames sheet, 8, 8
Dim x, y As Integer
For y = 0 To 7
    For x = 8 To 15
        SetPixel sheet, x, y, RGB(0,255,0)
    Next
Next
Dim tile As New Sprite2D(sheet, 45, 50)
Dim probe As New Sprite2D(dot, 45, 50)
tile.Scale(-6, 5)
tile.Rotate(18)
tile.Warp(1, 2, -2)
If Not tile.Overlaps(probe) OrElse tile.Hits(probe) Then End
tile.Frame = 1
If Not tile.Hits(probe) Then End
Dim fx = CreateParticles(400)
ParticleMotion fx, 0, 0, 0, 0, 0
ParticleRate fx, 0, 100
ParticleShape fx, "rect", 60, 40
ParticleLook fx, RGB(0, 255, 255), RGB(0, 255, 255), 12, 12
ParticleFade fx, 1, 1, 0, 0
ParticleBlend fx, 1
ParticlePosition fx, 270, 40, True
ParticleBurst fx, 300
Do
    Cls RGB(16, 32, 64)
    tile.Draw()
    DrawSprite dot, 200, 125, 0, 6
    UpdateParticles
    DrawParticles fx
    Rect 250, 140, 40, 20, RGB(255, 255, 0), True
    Flip
Loop
`

// TestWasBasGfxDevicesBrowser exercises the real IDE and runner, once on the WebGL2 device and once
// on the Canvas2D device, in Chrome with SwiftShader WebGL (the flags of ui/webgl_smoke_browser_test.go). The runner
// URL carries the init option ?gfx=<mode>: the fixture page adds it to the IDE's runner frame address before the app
// opens. Each run must name the requested device in data-gfx on the runner canvas, so a silent fallback fails, and
// must show the warped green sprite and the magenta sprite with the colour counts of the P3 test, plus at least 100
// cyan pixels of additive particles and 100 yellow pixels of a Rect drawn after them in normal blend (particles Part 0
// section 10.4). Gated by AURAGO_RUN_BROWSER_SMOKE=1:
//
//	AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run TestWasBasGfxDevicesBrowser -count=1 -timeout 15m
func TestWasBasGfxDevicesBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the WasBas graphics device browser test")
	}
	s, _, _ := testDesktopPermissionServer(t)
	configureDesktopAppsHandlerTest(t, s)
	s.Logger = slog.Default()
	s.Cfg.Auth.Enabled = false
	dir := filepath.Join(s.Cfg.VirtualDesktop.WorkspaceDir, "WasBas", "gfxdev")
	for name, data := range map[string][]byte{
		"wasbas.json":     []byte(wbnbManifest),
		"src/main.bas":    []byte(wbgfxSpriteProgram),
		"assets/dot.png":  wbgfxDotPNG(t),
		"assets/blip.wav": wbgfxBlipWAV(),
	} {
		file := filepath.Join(dir, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(file), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(file, data, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	for _, mode := range []string{"webgl2", "2d"} {
		t.Run(mode, func(t *testing.T) {
			page := wbnbPageWith(t, s, wbgfxSwiftShader)
			// The IDE sets frame.src to the bare runner path; the wrapped setter appends the mode.
			page.MustEval(`(mode)=>{const d=Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype,'src');Object.defineProperty(HTMLIFrameElement.prototype,'src',{configurable:true,enumerable:d.enumerable,get(){return d.get.call(this);},set(v){const s=String(v);d.set.call(this,s==='/api/desktop/wasbas/runner'?s+'?gfx='+mode:s);}});}`, mode)
			page.MustEval(`()=>auditTest.openApp('wasbas',{path:'WasBas/gfxdev'})`)
			wbnbWait(t, page, "the project opens", `()=>document.querySelector(`+wbnbJS(wbnbRoot)+`)?.dataset.project==='WasBas/gfxdev'`)
			before := wbnbState(t, page).Seq
			wbnbClick(t, page, "the run button is ready", wbnbWin+` [data-wb="run"]`)
			wbnbWait(t, page, "the program is running", `()=>document.querySelector(`+wbnbJS(wbnbRoot)+`)?.dataset.runState==='running'`)

			// The runner names its device on the canvas. The frame has an opaque origin, so rod evaluates inside it.
			frame := page.MustElement(wbnbWin + ` .wb-runner-frame`).MustFrame()
			if kind := frame.MustEval(`()=>document.querySelector('canvas.wb-canvas')?.dataset.gfx||''`).String(); kind != mode {
				t.Fatalf("the runner draws with %q, want %q (runner query %q)\nstate: %s", kind, mode, frame.MustEval(`()=>location.search`).String(), wbnbDump(page))
			}

			// The warped green sprite, the magenta sprite, the cyan particles and the yellow Rect appear within 10 s.
			// A particle blend that leaked into the Rect would draw it additively over the background (B = 64), so
			// the yellow count would stay near 0.
			var shot wbgfxShot
			for deadline := time.Now().Add(10 * time.Second); ; time.Sleep(250 * time.Millisecond) {
				if st := wbnbState(t, page); st.Seq != before {
					t.Fatalf("the program ended before the screenshot: %+v\nstate: %s", st, wbnbDump(page))
				}
				shot = wbgfxShoot(t, page)
				if shot.Magenta >= 100 && shot.Green >= 100 && shot.Cyan >= 100 && shot.Yellow >= 100 {
					break
				}
				if time.Now().After(deadline) {
					t.Fatalf("%s: the runner frame shows %d magenta, %d green, %d cyan and %d yellow pixels, want at least 100 of each\nstate: %s", mode, shot.Magenta, shot.Green, shot.Cyan, shot.Yellow, wbnbDump(page))
				}
			}
			if got := page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).String(); got != "[]" {
				t.Fatalf("script errors in the page: %s\nstate: %s", got, wbnbDump(page))
			}
		})
	}
}

// wbgfxSwiftShader turns the WasBas launcher into the SwiftShader WebGL launcher of ui/webgl_smoke_browser_test.go: no
// --disable-gpu, ANGLE on SwiftShader, and the unsafe-SwiftShader opt-in that current Chrome needs.
func wbgfxSwiftShader(l *launcher.Launcher) {
	l.Delete("disable-gpu")
	l.Set("use-angle", "swiftshader")
	l.Set("enable-unsafe-swiftshader")
}
