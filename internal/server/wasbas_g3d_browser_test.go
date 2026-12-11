package server

import (
	"bytes"
	"context"
	"encoding/json"
	"image/color"
	"image/png"
	"log/slog"
	"math"
	"os"
	"path/filepath"
	"testing"
	"time"

	"aurago/internal/wasbas/service"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/proto"
)

// TestWasBasG3dBrowser is exit criterion 2 of WasBas P6 (Part 0 sections 2 and 11). The real desktop shell, the real
// WasBas IDE and the real runner page run in Chrome with SwiftShader WebGL (wbgfxSwiftShader). The runner keeps the
// IDE's default device choice, loads the 3D runtime files and the three bundles on demand, and LoadMesh reads the lit,
// textured fixture cube of Part C3 through the asset route. The test checks, in order:
//   - the runner canvas names the WebGL2 device in data-gfx;
//   - within 15 s the runner picture shows at least 200 red-class and 200 yellow-class pixels of the texture's checks
//     (hue classes, so light and tone mapping may change the shades), at least 20 % of it differs from the clear
//     colour, and at least 100 pixels of the blue marker that the program draws after CameraPick through the screen
//     centre returned the mesh handle at frame 10;
//   - no green marker shows yet, and a real click at the frame centre makes the program's CameraPick under the mouse
//     return the mesh handle, so at least 100 pixels of the green marker show within 5 s;
//   - the page logged no script error.
//
// Gated by AURAGO_RUN_BROWSER_SMOKE=1:
//
//	AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run TestWasBasG3dBrowser -count=1 -timeout 15m
func TestWasBasG3dBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the WasBas 3D browser exit test")
	}
	// The frozen program builds in-process first, so a compile error fails at once with its diagnostics instead of a
	// 90 s wait for the run state (P6 Part E, change request E1).
	profile, err := service.ParseProfile("ide")
	if err != nil {
		t.Fatal(err)
	}
	proj, err := service.Project([]service.File{{Path: "wasbas.json", Text: wbnbManifest}, {Path: "src/main.bas", Text: wbg3dProgram}}, "")
	if err != nil {
		t.Fatal(err)
	}
	if built := service.Build(context.Background(), proj, profile); !built.OK {
		diags, _ := json.Marshal(built.Diagnostics)
		t.Fatalf("the frozen program does not build: %s", diags)
	}
	glb, err := os.ReadFile(filepath.Join("..", "wasbas", "testdata", "g3d", "lit-cube.glb"))
	if err != nil {
		t.Fatalf("read the Part C3 fixture (node scripts/wasbas/make-g3d-assets.mjs --fixtures writes it): %v", err)
	}

	s, _, _ := testDesktopPermissionServer(t)
	configureDesktopAppsHandlerTest(t, s)
	s.Logger = slog.Default()
	s.Cfg.Auth.Enabled = false
	dir := filepath.Join(s.Cfg.VirtualDesktop.WorkspaceDir, "WasBas", "g3dtest")
	for name, data := range map[string][]byte{
		"wasbas.json":    []byte(wbnbManifest),
		"src/main.bas":   []byte(wbg3dProgram),
		"assets/lit.glb": glb,
	} {
		file := filepath.Join(dir, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(file), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(file, data, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	page := wbnbPageWith(t, s, wbgfxSwiftShader)
	page.MustEval(`()=>auditTest.openApp('wasbas',{path:'WasBas/g3dtest'})`)
	wbnbWait(t, page, "the project opens", `()=>document.querySelector(`+wbnbJS(wbnbRoot)+`)?.dataset.project==='WasBas/g3dtest'`)
	before := wbnbState(t, page).Seq
	wbnbClick(t, page, "the run button is ready", wbnbWin+` [data-wb="run"]`)
	wbnbWait(t, page, "the program is running", `()=>document.querySelector(`+wbnbJS(wbnbRoot)+`)?.dataset.runState==='running'`)

	// 1. The runner draws on the WebGL2 device. The frame has an opaque origin, so rod evaluates inside it.
	frame := page.MustElement(wbnbWin + ` .wb-runner-frame`).MustFrame()
	if kind := frame.MustEval(`()=>document.querySelector('canvas.wb-canvas')?.dataset.gfx||''`).String(); kind != "webgl2" {
		t.Fatalf("the runner draws with %q, want webgl2\nstate: %s", kind, wbnbDump(page))
	}

	// 2. Within 15 s: the red and yellow checks of the texture, at least 20 % of the picture away from the clear
	// colour, and the blue marker of the centre pick at frame 10.
	var shot wbg3dShot
	for deadline := time.Now().Add(15 * time.Second); ; time.Sleep(250 * time.Millisecond) {
		if st := wbnbState(t, page); st.Seq != before {
			t.Fatalf("the program ended before the picture was checked: %+v\nstate: %s", st, wbnbDump(page))
		}
		shot = wbg3dShoot(t, page, frame)
		if shot.Red >= 200 && shot.Yellow >= 200 && shot.W > 0 && 5*shot.Changed >= shot.W*shot.H && shot.Blue >= 100 {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("after 15 s the runner picture shows %+v, want at least 200 red and 200 yellow pixels, 20 %% of the pixels away from the clear colour and 100 blue pixels\nstate: %s", shot, wbnbDump(page))
		}
	}
	// Nothing pressed the runner canvas yet, so the green marker must be off (change request E2).
	if shot.Green >= 100 {
		t.Fatalf("the green marker shows before the click: %+v\nstate: %s", shot, wbnbDump(page))
	}
	t.Logf("before the click: %+v", shot)

	// 3. A real click at the frame centre. The canvas fills the frame with object-fit: contain, so the click lands on
	// screen pixel 320, 180, and the program's pick under the mouse turns the green marker on within 5 s.
	raw := page.MustEval(`(sel)=>{const r=document.querySelector(sel).getBoundingClientRect();return JSON.stringify({x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)});}`, wbnbWin+` .wb-runner-frame`).String()
	var centre struct{ X, Y float64 }
	if err := json.Unmarshal([]byte(raw), &centre); err != nil {
		t.Fatalf("runner frame centre %q: %v", raw, err)
	}
	page.Mouse.MustMoveTo(centre.X, centre.Y).MustClick(proto.InputMouseButtonLeft)
	for deadline := time.Now().Add(5 * time.Second); ; time.Sleep(250 * time.Millisecond) {
		if st := wbnbState(t, page); st.Seq != before {
			t.Fatalf("the program ended after the click: %+v\nstate: %s", st, wbnbDump(page))
		}
		shot = wbg3dShoot(t, page, frame)
		if shot.Green >= 100 {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("5 s after the click at %s the runner picture shows %+v, want at least 100 green pixels\nstate: %s", raw, shot, wbnbDump(page))
		}
	}

	// 4. No script error in the page during the whole run.
	if got := page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).String(); got != "[]" {
		t.Fatalf("script errors in the page: %s\nstate: %s", got, wbnbDump(page))
	}
}

// wbg3dProgram is the frozen exit program of Part 0 section 11. The camera looks down -Z at the fixture cube, which is
// turned 20 degrees in pitch and 30 in yaw, so its top, front and left faces show; the directional light comes from
// above left on the camera's side and lights all three. The grey clear colour stays neutral, so no hue class counts
// it. At frame 10 a pick through the screen centre that returns the mesh handle turns the blue marker on; a left click
// whose pick under the mouse returns it turns the green marker on. Both markers are 2D rectangles drawn after
// RenderWorld.
const wbg3dProgram = `' g3dtest - P6 exit program (Part 0 section 11)
Screen 640, 360
WorldClearColor RGB(48, 48, 48)
Dim cam As Integer = CreateCamera(45)
PositionEntity cam, 0, 0, 2.1
Dim keyLight As Integer = CreateLight("directional", RGB(255, 255, 255), 2.5)
RotateEntity keyLight, -30, -15, 0
Dim fillLight As Integer = CreateLight("ambient")
Dim cube As Integer = LoadMesh("assets/lit.glb")
TurnEntity cube, 20, 30, 0
Dim frameNo As Integer
Dim centreHit, clickHit As Boolean
Do
    frameNo += 1
    ' Frame 10: pick through the screen centre; the cube's handle turns the blue marker on.
    If frameNo = 10 Then
        If CameraPick(cam, 320, 180) = cube Then centreHit = True
    End If
    ' A left click: pick under the mouse; the cube's handle turns the green marker on.
    If MouseHit(1) Then
        If CameraPick(cam, MouseX(), MouseY()) = cube Then clickHit = True
    End If
    RenderWorld cam
    If centreHit Then Rect 10, 10, 30, 30, RGB(0, 0, 255)
    If clickHit Then Rect 600, 10, 30, 30, RGB(0, 255, 0)
    Flip
Loop
`

// wbg3dShot is what one screenshot of the runner picture shows: the pixels of each hue class, the pixels that differ
// from the clear colour, the picture size in screenshot pixels, the clear colour as the screen shows it, and why no
// screenshot was taken (Wait).
type wbg3dShot struct {
	Red, Yellow, Green, Blue int
	Changed, W, H            int
	Clear                    color.NRGBA
	Wait                     string
}

// wbg3dShoot takes a CDP screenshot of the runner picture: the part of the canvas that object-fit: contain fills
// (wasbas-runner.css), clipped to the viewport, so the letterbox around it never counts. The clear colour is read near
// the picture's left edge, low down, where the program never draws. A hidden canvas or a picture outside the viewport
// gives a shot with only Wait set.
func wbg3dShoot(t *testing.T, page, frame *rod.Page) wbg3dShot {
	t.Helper()
	picRaw := frame.MustEval(`()=>{const c=document.querySelector('canvas.wb-canvas');if(!c||c.hidden||!c.width||!c.height)return '';const r=c.getBoundingClientRect();const s=Math.min(r.width/c.width,r.height/c.height);return JSON.stringify({x:r.left+(r.width-c.width*s)/2,y:r.top+(r.height-c.height*s)/2,w:c.width*s,h:c.height*s});}`).String()
	if picRaw == "" {
		return wbg3dShot{Wait: "the runner canvas is hidden"}
	}
	var pic struct{ X, Y, W, H float64 }
	if err := json.Unmarshal([]byte(picRaw), &pic); err != nil {
		t.Fatalf("runner picture box %q: %v", picRaw, err)
	}
	viewRaw := page.MustEval(`(sel)=>{const f=document.querySelector(sel);if(!f)return '';const r=f.getBoundingClientRect();return JSON.stringify({x:r.left+f.clientLeft,y:r.top+f.clientTop,w:innerWidth,h:innerHeight});}`, wbnbWin+` .wb-runner-frame`).String()
	var view struct{ X, Y, W, H float64 }
	if err := json.Unmarshal([]byte(viewRaw), &view); err != nil {
		t.Fatalf("runner frame box %q: %v\nstate: %s", viewRaw, err, wbnbDump(page))
	}
	x, y := view.X+pic.X, view.Y+pic.Y
	w, h := math.Min(pic.W, view.W-x), math.Min(pic.H, view.H-y)
	if w < 64 || h < 36 {
		return wbg3dShot{Wait: "the runner picture is not inside the viewport: picture " + picRaw + ", frame " + viewRaw}
	}
	data, err := page.Screenshot(false, &proto.PageCaptureScreenshot{Format: proto.PageCaptureScreenshotFormatPng, Clip: &proto.PageViewport{X: x, Y: y, Width: w, Height: h, Scale: 1}})
	if err != nil {
		t.Fatalf("screenshot of the runner picture: %v\nstate: %s", err, wbnbDump(page))
	}
	img, err := png.Decode(bytes.NewReader(data))
	if err != nil {
		t.Fatalf("decode the screenshot: %v", err)
	}
	b := img.Bounds()
	shot := wbg3dShot{W: b.Dx(), H: b.Dy()}
	shot.Clear = color.NRGBAModel.Convert(img.At(b.Min.X+4, b.Max.Y-5)).(color.NRGBA)
	for py := b.Min.Y; py < b.Max.Y; py++ {
		for px := b.Min.X; px < b.Max.X; px++ {
			c := color.NRGBAModel.Convert(img.At(px, py)).(color.NRGBA)
			switch wbg3dClass(c) {
			case 'r':
				shot.Red++
			case 'y':
				shot.Yellow++
			case 'g':
				shot.Green++
			case 'b':
				shot.Blue++
			}
			if wbg3dAbs(int(c.R)-int(shot.Clear.R))+wbg3dAbs(int(c.G)-int(shot.Clear.G))+wbg3dAbs(int(c.B)-int(shot.Clear.B)) > 24 {
				shot.Changed++
			}
		}
	}
	return shot
}

// wbg3dClass sorts a pixel into the hue classes of Part 0 section 11: 'r' red, 'y' yellow, 'g' green, 'b' blue, or 0
// for a dark, grey or other pixel. A value of at least 48/255 and a saturation of at least 0.5 keep every lit face of
// the checks in its class, whatever the light and the tone mapping do to the shade, and leave out the grey clear
// colour and the orange texels where red and yellow blend. The package's test files declare a two-argument min
// (multimodal_ingest_test.go), so this compares by hand instead of calling the min and max builtins.
func wbg3dClass(c color.NRGBA) byte {
	r, g, b := int(c.R), int(c.G), int(c.B)
	hi, lo := r, r
	for _, v := range [2]int{g, b} {
		if v > hi {
			hi = v
		}
		if v < lo {
			lo = v
		}
	}
	if hi < 48 || 2*(hi-lo) < hi {
		return 0
	}
	d := float64(hi - lo)
	var hue float64
	switch hi {
	case r:
		hue = 60 * float64(g-b) / d
	case g:
		hue = 120 + 60*float64(b-r)/d
	default:
		hue = 240 + 60*float64(r-g)/d
	}
	if hue < 0 {
		hue += 360
	}
	switch {
	case hue < 20 || hue >= 340:
		return 'r'
	case hue >= 35 && hue < 75:
		return 'y'
	case hue >= 90 && hue < 150:
		return 'g'
	case hue >= 200 && hue < 260:
		return 'b'
	}
	return 0
}

// wbg3dAbs is the absolute value of v.
func wbg3dAbs(v int) int {
	if v < 0 {
		return -v
	}
	return v
}
