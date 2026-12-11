# WasBas P6 — Part E: Browser exit test

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prove exit criterion 2 of P6 (Part 0 §2, §11) in the real IDE and the real runner page with `TestWasBasG3dBrowser`:
- the runner draws on the WebGL2 device;
- the lit, textured fixture GLB is drawn and shows its texture colours;
- a program-side `CameraPick` through the screen centre and a real click both return the mesh handle.

**Architecture:**
- **One gated rod test, one new file.** `internal/server/wasbas_g3d_browser_test.go` follows `wasbas_gfx_devices_browser_test.go:22-81`. It uses `wbnbPageWith(t, s, wbgfxSwiftShader)` (Chrome with SwiftShader WebGL), writes a project with `assets/lit.glb` (the bytes of `internal/wasbas/testdata/g3d/lit-cube.glb`), opens it in the IDE and presses Run. It is gated by `AURAGO_RUN_BROWSER_SMOKE=1`, like its siblings.
- **Default device.** The test does not add `?gfx=` to the runner URL. The runner's default `auto` takes WebGL2 whenever a context exists (`runner.js:771`, `gfx-webgl.js:717-725`; `CONTEXT` at `gfx-webgl.js:30` has no `failIfMajorPerformanceCaveat`). So `data-gfx="webgl2"` also proves the IDE's real path.
- **Frozen program** (`wbg3dProgram`):
  - `Screen 640, 360`, a neutral grey `WorldClearColor`, a camera with a 45° FOV at (0, 0, 2.1) looking down −Z;
  - a directional key light (`RotateEntity keyLight, -30, -15, 0`: it shines along (0.224, −0.5, −0.837)) and the default ambient light;
  - `LoadMesh("assets/lit.glb")`, then `TurnEntity cube, 20, 30, 0` (pitch 20°, yaw 30°).
  - Then a frame loop: at frame 10, `CameraPick(cam, 320, 180)`; after `MouseHit(1)`, `CameraPick(cam, MouseX(), MouseY())`. A hit on the cube's handle turns on the blue marker (`Rect 10, 10, 30, 30`) or the green marker (`Rect 600, 10, 30, 30`), drawn after every `RenderWorld`.
- **Picture geometry (hand-computed).**
  - The top, front and left faces show. Their n·l is 0.68, 0.41 and 0.61, so every visible face is directly lit.
  - The projected hull spans x 184–502 and y 48–355 of 640 × 360. That is about 31 % of the picture, well above the 20 % bar, and clear of both markers.
- **Pixel classes.**
  - Hue classes with saturation ≥ 0.5 and value ≥ 48/255: red is below 20° or from 340°; yellow is 35–75°; green is 90–150°; blue is 200–260°.
  - With three's ACES fit, the lit checks come out at about (204, 0, 20) (hue ≈ 354°) and (209, 190, 55) (hue ≈ 53°). Dimmer faces keep their hue. The grey clear colour stays neutral after tone mapping, because both ACES matrices map grey to grey, so it is in no class.
  - Orange texels where red and yellow blend are in no class.
- **Screenshot.**
  - The test clips each CDP screenshot to the runner *picture*: the canvas area that `object-fit: contain` fills (`wasbas-runner.css:53-65`). The letterbox never counts.
  - "Differs from the clear colour" means a channel-sum distance above 24 from the clear colour as the screen shows it. That colour is sampled at the picture's left edge near the bottom, where the program never draws.
- **Fail fast (CR-E1).** After the gate, the test builds the frozen program in-process with `service.Project` and `service.Build` (profile `ide`), before Chrome starts.
- **Click proof (CR-E2).** The shot that passes check 2 must show no green marker. Then a real click at the runner frame centre is pixel (320, 180) (`canvasPoint`, `runner.js:150-158`).
- **No `min`/`max` builtins.** `internal/server/multimodal_ingest_test.go:241` declares `func min(a, b int) int` in the same package, so the helpers compare by hand.

**Tech Stack:** Go 1.27.4 (standard library, `aurago/internal/wasbas/service`), go-rod (already used by the siblings), Chrome with SwiftShader WebGL2, Git Bash.

**Tasks and batches:** E1 is batch 8 (§15), alone. It needs batch 7 done. It uses only code from A (on-demand loading), B (API), C (runtime and the C3 fixture); it does not use D.

**Files:**
- Create `internal/server/wasbas_g3d_browser_test.go`: `TestWasBasG3dBrowser`, the frozen program `wbg3dProgram` and the screenshot helpers `wbg3dShot`, `wbg3dShoot`, `wbg3dClass` and `wbg3dAbs` (E1).

---

## Part 0 change requests

**CR-E1: E1 builds the frozen program before the browser starts.**
- *Change:* add to §11 after "the frozen program …": "Right after the gate, the test builds the program in-process (`service.Project` with `wasbas.json` and `src/main.bas`, `service.Build` with profile `ide`). If the build is not OK, the test fails with the diagnostics as JSON."
- *Evidence:*
  - Without it, a compile error shows only as the 90 s timeout of `wbnbWait` "the program is running" (`internal/server/wasbas_app_browser_test.go:166-171`). Its dump cuts the app text at 2,000 characters (`:161`).
  - The program is frozen by reading the builtin rows, not by running them.
  - The server package already imports `service` (`internal/server/wasbas_asset.go:16`, `:67`). The IDE's build route makes the same two calls (`wasbas_handlers.go:117-127`).
- *Reason:* a readable failure in about a second, and it runs even where Chrome cannot start. It adds no test function and no ungated check.

**CR-E2: check 3 first requires that no green marker shows.**
- *Change:* §11 check 3 becomes: "the shot that passes check 2 has fewer than 100 green pixels; then a real click at the frame centre gives at least 100 green pixels within 5 s."
- *Evidence:*
  - `MouseHit` is True once per press since the last call (`builtins/input.go:21-22`, `runtime/input.js:278-282`).
  - Before the click the test presses nothing on the runner canvas. `wbnbClick` clicks the IDE's Run button with `element.click()` in the top document (`wasbas_app_browser_test.go:174-178`).
  - So a green marker before the click can only come from a bug, and check 3 alone would not notice it.
- *Reason:* check 3 then proves that the click caused the pick. It costs one assertion inside E1.

**Coordinator note (facts checked in the dry worktree `D:/dev-scratch/wasbas-p6-dry`):**
- E1 has no Old texts and edits no existing symbol. It reuses these helpers read-only:
  - `wbnbPageWith` (`wasbas_app_browser_test.go:85`), `wbnbDump` (`:158`), `wbnbWait` (`:166`), `wbnbClick` (`:174`), `wbnbState` (`:190`), `wbnbJS` (`:56`);
  - the constants `wbnbWin`, `wbnbRoot` and `wbnbManifest` (`:33-36`);
  - `wbgfxSwiftShader` (`wasbas_gfx_devices_browser_test.go:85`).
- **Asset path.** The asset route has no extension filter (`wasbas_asset.go:26-55`). The IDE forwards any `assets/…` path (`wasbas-run.js:338-361`).
- **Embedded texture.** The runner CSP allows `blob:` for `img-src` and `connect-src` (`wasbas_runner.go:26`). So the PNG inside the GLB can decode in the sandbox.
- **Loaded model and picking.**
  - `LoadMesh` registers the glTF root as a top-level `model` entity (`gfx3d.js:97-104`).
  - `CameraPick` walks up to the nearest registered ancestor (`gfx3d.js:290-301`), so a hit on the `Cube` mesh returns the `LoadMesh` handle.
  - The fixture cube is centred at the origin (`make-g3d-assets.mjs:335`, `:389-401`).
- **Lighting defaults.**
  - The renderer clears with alpha 1 (`gfx3d-render.js:345`). The default clear colour is 0 (`gfx3d-scene.js:22`); the program sets a grey on purpose.
  - Default intensities: ambient 0.4, directional 2.5 (`gfx3d.js:23`).
  - A directional light shines along its local −Z (`gfx3d-scene.js:303-326`).
- **Mouse.** `MouseX` and `MouseY` floor and clamp to the screen (`input.js:159-163`, `:266-271`).

---

### Task E1: The browser exit test `TestWasBasG3dBrowser`

**Files:**
- Create: `internal/server/wasbas_g3d_browser_test.go`
- Test: `internal/server/wasbas_g3d_browser_test.go` (`TestWasBasG3dBrowser`)

**Minimal tests** (§13 E1): exactly one test function, `TestWasBasG3dBrowser`, gated by `AURAGO_RUN_BROWSER_SMOKE=1`. Its checks are the four of §11, plus the two assertions of CR-E1 and CR-E2. Nothing else is added.

**No red phase:** E1 tests code that batches 1–7 already landed, so there is no implementation step. The ungated run (Step 3) proves that the file compiles and that the gate works. The gated run (Step 4) must pass at once. A failure there is a bug in A–C: triage it with the table in Step 4 and report it. Never loosen a threshold or change the program to make it pass.

**Breaks and fixes:** none. The file is new. Its identifiers use the free prefix `wbg3d`. Without the gate it only skips.

- [ ] **Step 1: Check the preconditions**

No GitNexus impact step: this task edits no existing function, type or var. It creates one file and only calls the helpers below.

```bash
git ls-files --error-unmatch internal/wasbas/testdata/g3d/lit-cube.glb
```
Expected: prints `internal/wasbas/testdata/g3d/lit-cube.glb` (committed by C3). If git reports an error, batch 6 is not in: stop and report.

```bash
git grep -n -E "^func (wbnbPageWith|wbgfxSwiftShader|wbnbWait|wbnbClick|wbnbState|wbnbDump|wbnbJS)\(|^[[:space:]]+(wbnbWin|wbnbRoot|wbnbManifest)[[:space:]]+=" -- internal/server
```
Expected: 10 lines:
- six `func` lines in `internal/server/wasbas_app_browser_test.go`;
- `func wbgfxSwiftShader(` in `internal/server/wasbas_gfx_devices_browser_test.go`;
- the three constants in `wasbas_app_browser_test.go`.

A missing line means a helper was renamed: stop and report.

```bash
git grep -n -e "wbg3d" -e "TestWasBasG3dBrowser" -- internal/server
```
Expected: no output (exit status 1). The prefix and the test name are free.

- [ ] **Step 2: Write the test**

File: `internal/server/wasbas_g3d_browser_test.go`
```go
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
```

- [ ] **Step 3: Format check and the ungated run**

```bash
gofmt -l internal/server/wasbas_g3d_browser_test.go
```
Expected: no output. If it prints the path, run `gofmt -w internal/server/wasbas_g3d_browser_test.go`, which changes whitespace only, and note it in the report.

```bash
env -u AURAGO_RUN_BROWSER_SMOKE GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/server -run 'TestWasBasG3dBrowser' -count=1 -v
```
Expected:
- `--- SKIP: TestWasBasG3dBrowser`, with the line `set AURAGO_RUN_BROWSER_SMOKE=1 to run the WasBas 3D browser exit test`, then `ok  	aurago/internal/server`.
- `go test`'s built-in vet subset (printf and others) reports nothing.
- The first build of the server test binary can take several minutes.
- A compile error here is a typo in this file: fix it and report.

- [ ] **Step 4: Run the exit test**

```bash
AURAGO_RUN_BROWSER_SMOKE=1 GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/server -run 'TestWasBasG3dBrowser' -count=1 -timeout 15m -v
```
Expected: `--- PASS: TestWasBasG3dBrowser`, then `ok  	aurago/internal/server`. The log has one line `before the click: {Red:… Yellow:… Green:0 Blue:… Changed:… W:… H:… Clear:{…} Wait:}`. Sanity ranges, given W × H as the picture size:
- `Changed` is about 30 % of W × H;
- `Red` and `Yellow` are each roughly 10–15 % of W × H;
- `Blue` is about 900 × (W / 640)²;
- `Clear` is a neutral grey (R = G = B, about 31).

Rules for this step:
- **A SKIP is not a pass.** "no Chrome or Chromium is installed" or "the browser did not start" means the environment failed. Report it. On this machine, `go test` browser tests have started Chrome from the plain Bash tool. If Chrome dies with a crashpad access error, the coordinator reruns the command from PowerShell with the sandbox off.
- **Stopping a hung run.** Stop only the `go test` process you started (its PID). Never kill `chrome.exe` by image name: other sessions' browsers run on this machine.
- **No tuning.** Do not change a threshold, the program or the helpers to make the test pass. A failure is a defect in A–C. Report the failure line and the `state:` dump, with the owner from this table:

| Failure message | Likely cause | Owner |
|---|---|---|
| `the frozen program does not build: [...]` | a builtin row or signature differs from Part 0 §5 | B3; report the diagnostic |
| `the runner draws with "2d", want webgl2` | no WebGL2 context: SwiftShader flags or the Chrome build | environment; P5b device |
| `the program ended …` and the dump shows `lastExit` `trap` with `load: <file>` | on-demand loading or a vendor bundle | A3, A1 |
| `the program ended …` with runtime error 53 or 73 | the GLB loader in the sandboxed runner | C3 |
| shot stays at `Wait:the runner canvas is hidden` | `RenderWorld` never opened the screen | B1 `render_world`; runner `showCanvas` |
| `Red` and `Yellow` low while `Changed` passes | texture not decoded or wrong colour pipeline | C3 texture path; C2 output pass |
| `Changed` below 20 % | nothing drawn | C1 `drawLayer`; C2 `frame` |
| `Blue` below 100 with the cube drawn | centre pick, or the 2D overlay after `RenderWorld` | C4 `pick` and C2 `viewCamera`; C1 `endExternal` |
| `the green marker shows before the click` | a mouse press reached the program without a click | runner input; A3 |
| `Green` below 100 after the click | pointer mapping or the pick under the mouse | runner `canvasPoint`; C4 |
| `script errors in the page: …` | the message names the script | the part that owns it |

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "test(wasbas): browser exit test for 3D rendering and picking" -- internal/server/wasbas_g3d_browser_test.go
```
Expected: detect-changes reports the new test symbols. It is PARTIAL because of foreign dirty files (for example `assets/minigolf/**`); note that in the report. The commit names one path. Run no other git command that changes state (`git add`, `git commit`, `git stash`, `git reset`, `git checkout`, `git restore`, `git clean`, `git push`).

## Self-review

- **Part 0 coverage:**
  - §2 exit 2: `data-gfx` webgl2; a nonblank picture showing the texture's colours; a centre `CameraPick` and a click both return the mesh handle.
  - §11:
    - `wbnbPageWith(t, s, wbgfxSwiftShader)`;
    - the project with `assets/lit.glb` read from `../wasbas/testdata/g3d/lit-cube.glb`;
    - the program: `Screen 640, 360`, a camera, a directional and an ambient light, `LoadMesh`, a turn of 30° yaw and 20° pitch, the frame-10 pick with the blue `Rect 10, 10, 30, 30`, and the `MouseHit(1)` pick with the green `Rect 600, 10, 30, 30`;
    - checks 1–4 in order, with hue classes and the 15 s and 5 s budgets;
    - the exact command.
  - The program also sets a neutral `WorldClearColor` and explicit camera and light poses. These refine §11 and contradict nothing.
  - §13 E1: one test function, gated. §15: batch 8. §3: the one file `internal/server/wasbas_g3d_browser_test.go`.
  - CR-E1 and CR-E2 are the only additions.
- **Placeholder scan:** the File block is complete. "…" appears only in Expected lines, for values that depend on the pane size and the run time.
- **Names and signatures** (checked in `D:/dev-scratch/wasbas-p6-dry/internal/wasbas/builtins/`):
  - `g3d.go`:
    - `RenderWorld` `:44-45` (optional camera);
    - `WorldClearColor` `:46-47` (color, no statement id);
    - `CreateCamera` `:67-68` (optional fov#);
    - `CameraPick` `:75-76` (camera, x#, y# → Integer);
    - `LoadMesh` `:114-115` (path$ → Integer, suspends);
    - `PositionEntity` `:123-124` (optional Boolean `global` omitted);
    - `RotateEntity` `:129-130`;
    - `TurnEntity` `:131-132`;
    - `CreateLight` `:188-189` (kind$, optional color, optional intensity#).
  - `gfx.go`: `Screen` `:20-21`; `Rect` `:30-31` (x, y, w, h, color; optional Boolean `filled` defaults to True); `Flip` `:72-73`; `RGB` `:82-83`.
  - `input.go`: `MouseX` and `MouseY` `:13-16` (Integer, widened to Double for `CameraPick`); `MouseHit` `:21-22` (Boolean).
  - No Boolean-taking row such as `WorldShadows` or `LightShadow` is used. `True` is assigned only to Boolean variables.
  - The literals pass sema: `"directional"` and `"ambient"` are valid WB2501 light kinds (`sema/g3dcheck.go:25-27`), and `.glb` is a valid WB6006 extension (`:34`).
  - Statement forms follow programs that already compile: multi-name `Dim … As Boolean`, `+=`, single-line `If … Then`, `Do … Loop`.
  - Go helper names are checked in Step 1. The `min` builtin is shadowed in the package and is not used.
- **Generate and commit lines:** no Generate step. One commit names its one path explicitly. No out-of-repo file is written.

