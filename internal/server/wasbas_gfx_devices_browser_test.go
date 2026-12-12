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
// transparent-mask checks. Both devices must map frame 1 of the sheet.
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
Do
    Cls RGB(16, 32, 64)
    tile.Draw()
    DrawSprite dot, 200, 125, 0, 6
    Flip
Loop
`

// TestWasBasGfxDevicesBrowser exercises the real IDE and runner, once on the WebGL2 device and once
// on the Canvas2D device, in Chrome with SwiftShader WebGL (the flags of ui/webgl_smoke_browser_test.go). The runner
// URL carries the init option ?gfx=<mode>: the fixture page adds it to the IDE's runner frame address before the app
// opens. Each run must name the requested device in data-gfx on the runner canvas, so a silent fallback fails, and
// must show the warped green sprite and the magenta sprite with the colour counts of the P3 test. Gated by
// AURAGO_RUN_BROWSER_SMOKE=1:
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

			// The warped green sprite and the magenta sprite are drawn within 10 s.
			var shot wbgfxShot
			for deadline := time.Now().Add(10 * time.Second); ; time.Sleep(250 * time.Millisecond) {
				if st := wbnbState(t, page); st.Seq != before {
					t.Fatalf("the program ended before the screenshot: %+v\nstate: %s", st, wbnbDump(page))
				}
				shot = wbgfxShoot(t, page)
				if shot.Magenta >= 100 && shot.Green >= 100 {
					break
				}
				if time.Now().After(deadline) {
					t.Fatalf("%s: the runner frame shows %d magenta and %d green pixels, want at least 100 of each\nstate: %s", mode, shot.Magenta, shot.Green, wbnbDump(page))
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
