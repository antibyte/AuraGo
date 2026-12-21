package server

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"image"
	"image/color"
	"image/png"
	"log/slog"
	"math"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

// TestWasBasGraphicsBrowser is exit criterion 1 of WasBas P3 (Part 0 sections 2 and 9.5). The real desktop shell, the
// real WasBas IDE and the real runner page run in the installed Chrome, with the server's asset route and workspace
// file routes. The test:
//   - writes a project with a PNG and a WAV asset and runs it;
//   - finds the drawn box and sprite in a screenshot of the runner frame;
//   - holds Right to move the sprite;
//   - stops the program.
//
// Gated by AURAGO_RUN_BROWSER_SMOKE=1:
//
//	AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run TestWasBasGraphicsBrowser -count=1 -timeout 15m

// wbgfxProgram is the frozen smoke program of Part 0 section 9.5.
const wbgfxProgram = `' gfxtest - P3 smoke program
Screen 320, 180
Dim dot = LoadImage("assets/dot.png")
Dim blip = LoadSound("assets/blip.wav")
PlaySound blip
Dim x As Double = 60
Do
    If KeyDown(KEY_RIGHT) Then x = x + 3
    If x > 280 Then x = 280
    Cls RGB(16, 32, 64)
    Rect 10, 10, 40, 40, RGB(0, 255, 0)
    DrawSprite dot, x, 120, 0, 6
    Flip
Loop
`

// wbgfxDotPNG is assets/dot.png: 8x8 opaque magenta (#FF00FF).
func wbgfxDotPNG(t *testing.T) []byte {
	t.Helper()
	img := image.NewNRGBA(image.Rect(0, 0, 8, 8))
	for y := 0; y < 8; y++ {
		for x := 0; x < 8; x++ {
			img.SetNRGBA(x, y, color.NRGBA{R: 0xff, B: 0xff, A: 0xff})
		}
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

// wbgfxBlipWAV is assets/blip.wav: 0.1 s of a 440 Hz tone, 16-bit mono PCM at 22,050 Hz.
func wbgfxBlipWAV() []byte {
	const rate, samples = 22050, 2205
	header := struct {
		Riff     [4]byte
		Size     uint32
		Wave     [8]byte
		FmtSize  uint32
		Format   uint16
		Channels uint16
		Rate     uint32
		ByteRate uint32
		Align    uint16
		Bits     uint16
		Data     [4]byte
		DataSize uint32
	}{[4]byte{'R', 'I', 'F', 'F'}, 36 + 2*samples, [8]byte{'W', 'A', 'V', 'E', 'f', 'm', 't', ' '}, 16, 1, 1, rate, 2 * rate, 2, 16, [4]byte{'d', 'a', 't', 'a'}, 2 * samples}
	pcm := make([]int16, samples)
	for i := range pcm {
		pcm[i] = int16(16000 * math.Sin(2*math.Pi*440*float64(i)/rate))
	}
	var buf bytes.Buffer
	_ = binary.Write(&buf, binary.LittleEndian, header)
	_ = binary.Write(&buf, binary.LittleEndian, pcm)
	return buf.Bytes()
}

// wbgfxShot counts the magenta, green, cyan and yellow pixels of a runner screenshot and the mean x of the magenta
// ones. Cyan and yellow serve the particle check of TestWasBasGfxDevicesBrowser (particles Part 0 section 10.4).
type wbgfxShot struct {
	Magenta, Green, Cyan, Yellow int
	MeanX                        float64
}

// wbgfxNear is the tolerance of section 9.5: ±40 per channel.
func wbgfxNear(v uint8, want int) bool {
	d := int(v) - want
	return d >= -40 && d <= 40
}

// wbgfxShoot takes a CDP screenshot clipped to the runner frame's box (inside the viewport) and counts the colours.
func wbgfxShoot(t *testing.T, page *rod.Page) wbgfxShot {
	t.Helper()
	raw := page.MustEval(`(sel)=>{const f=document.querySelector(sel);if(!f)return '';const r=f.getBoundingClientRect();return JSON.stringify({x:r.left,y:r.top,w:Math.min(r.width,innerWidth-r.left),h:Math.min(r.height,innerHeight-r.top)});}`, wbnbWin+` .wb-runner-frame`).String()
	var box struct{ X, Y, W, H float64 }
	if err := json.Unmarshal([]byte(raw), &box); err != nil || box.W < 32 || box.H < 32 {
		t.Fatalf("no runner frame box: %q (%v)\nstate: %s", raw, err, wbnbDump(page))
	}
	data, err := page.Screenshot(false, &proto.PageCaptureScreenshot{Format: proto.PageCaptureScreenshotFormatPng, Clip: &proto.PageViewport{X: box.X, Y: box.Y, Width: box.W, Height: box.H, Scale: 1}})
	if err != nil {
		t.Fatalf("screenshot of the runner frame: %v\nstate: %s", err, wbnbDump(page))
	}
	img, err := png.Decode(bytes.NewReader(data))
	if err != nil {
		t.Fatalf("decode the screenshot: %v", err)
	}
	var shot wbgfxShot
	sumX := 0
	b := img.Bounds()
	for y := b.Min.Y; y < b.Max.Y; y++ {
		for x := b.Min.X; x < b.Max.X; x++ {
			c := color.NRGBAModel.Convert(img.At(x, y)).(color.NRGBA)
			switch {
			case wbgfxNear(c.R, 255) && wbgfxNear(c.G, 0) && wbgfxNear(c.B, 255):
				shot.Magenta++
				sumX += x - b.Min.X
			case wbgfxNear(c.R, 0) && wbgfxNear(c.G, 255) && wbgfxNear(c.B, 0):
				shot.Green++
			case wbgfxNear(c.R, 0) && wbgfxNear(c.G, 255) && wbgfxNear(c.B, 255):
				shot.Cyan++
			case wbgfxNear(c.R, 255) && wbgfxNear(c.G, 255) && wbgfxNear(c.B, 0):
				shot.Yellow++
			}
		}
	}
	if shot.Magenta > 0 {
		shot.MeanX = float64(sumX) / float64(shot.Magenta)
	}
	return shot
}

func TestWasBasGraphicsBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the WasBas graphics browser smoke test")
	}
	s, _, _ := testDesktopPermissionServer(t)
	configureDesktopAppsHandlerTest(t, s)
	s.Logger = slog.Default()
	s.Cfg.Auth.Enabled = false

	// The fixture project: the manifest, the frozen program and the two assets, written before the IDE opens.
	dir := filepath.Join(s.Cfg.VirtualDesktop.WorkspaceDir, "WasBas", "gfxtest")
	for name, data := range map[string][]byte{
		"wasbas.json":     []byte(wbnbManifest),
		"src/main.bas":    []byte(wbgfxProgram),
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
	page := wbnbPage(t, s)

	// 1. Open the project through the launch path and press Run.
	page.MustEval(`()=>auditTest.openApp('wasbas',{path:'WasBas/gfxtest'})`)
	wbnbWait(t, page, "the project opens", `()=>document.querySelector(`+wbnbJS(wbnbRoot)+`)?.dataset.project==='WasBas/gfxtest'`)
	before := wbnbState(t, page).Seq
	wbnbClick(t, page, "the run button is ready", wbnbWin+` [data-wb="run"]`)

	// 2. The program runs. Give it 1 s for the asset loads and the first frames.
	wbnbWait(t, page, "the program is running", `()=>document.querySelector(`+wbnbJS(wbnbRoot)+`)?.dataset.runState==='running'`)
	time.Sleep(time.Second)

	// 3 and 4. Screenshot the runner frame until the green box and the magenta sprite are both drawn (at most 10 s more).
	var first wbgfxShot
	for deadline := time.Now().Add(10 * time.Second); ; time.Sleep(250 * time.Millisecond) {
		if st := wbnbState(t, page); st.Seq != before {
			t.Fatalf("the program ended before the screenshot: %+v\nstate: %s", st, wbnbDump(page))
		}
		first = wbgfxShoot(t, page)
		if first.Magenta >= 100 && first.Green >= 100 {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("the runner frame shows %d magenta and %d green pixels, want at least 100 of each\nstate: %s", first.Magenta, first.Green, wbnbDump(page))
		}
	}

	// 5. A real click focuses the runner frame and lets its sound play. Then hold Right for 600 ms through the rod
	// keyboard, release it, wait 300 ms and screenshot again.
	raw := page.MustEval(`(sel)=>{const r=document.querySelector(sel).getBoundingClientRect();return JSON.stringify({x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)});}`, wbnbWin+` .wb-runner-frame`).String()
	var centre struct{ X, Y float64 }
	if err := json.Unmarshal([]byte(raw), &centre); err != nil {
		t.Fatalf("runner frame centre %q: %v", raw, err)
	}
	page.Mouse.MustMoveTo(centre.X, centre.Y).MustClick(proto.InputMouseButtonLeft)
	time.Sleep(200 * time.Millisecond)
	if err := page.Keyboard.Press(input.ArrowRight); err != nil {
		t.Fatalf("press Right: %v", err)
	}
	time.Sleep(600 * time.Millisecond)
	if err := page.Keyboard.Release(input.ArrowRight); err != nil {
		t.Fatalf("release Right: %v", err)
	}
	time.Sleep(300 * time.Millisecond)
	second := wbgfxShoot(t, page)

	// 6. The sprite moved right by at least 8 pixels, and the program is still running (no error exit).
	if st := wbnbState(t, page); st.Seq != before || st.Run == "idle" {
		t.Fatalf("the program ended while Right was held: %+v\nstate: %s", st, wbnbDump(page))
	}
	if second.Magenta < 100 || second.MeanX-first.MeanX < 8 {
		t.Fatalf("magenta mean x %.1f -> %.1f (%d pixels after), want a move of at least 8 pixels\nstate: %s", first.MeanX, second.MeanX, second.Magenta, wbnbDump(page))
	}

	// 7. Stop: the run ends with stopped within 2 s.
	raw = page.MustEval(`async(sel)=>{const root=document.querySelector(sel);const before=Number(root.dataset.exitSeq);const t0=performance.now();root.querySelector('[data-wb="stop"]').click();while(performance.now()-t0<5000){if(Number(root.dataset.exitSeq)>before)return JSON.stringify({ms:Math.round(performance.now()-t0),exit:root.dataset.lastExit});await new Promise(r=>setTimeout(r,10));}return JSON.stringify({ms:-1,exit:root.dataset.lastExit});}`, wbnbRoot).String()
	var stop struct {
		Ms   int    `json:"ms"`
		Exit string `json:"exit"`
	}
	if err := json.Unmarshal([]byte(raw), &stop); err != nil {
		t.Fatalf("stop timing %q: %v", raw, err)
	}
	if stop.Ms < 0 || stop.Ms > 2000 || stop.Exit != "stopped" {
		t.Fatalf("Stop = %+v, want stopped within 2000 ms\nstate: %s", stop, wbnbDump(page))
	}

	// No script error, and no failed request to the WasBas API (the asset route included), during the whole run.
	if got := page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).String(); got != "[]" {
		t.Fatalf("script errors in the page: %s\nstate: %s", got, wbnbDump(page))
	}
	if got := page.MustEval(`()=>JSON.stringify(window.failedWasBas)`).String(); got != "[]" {
		t.Fatalf("failed requests to /api/wasbas/ or /api/desktop/file: %s\nstate: %s", got, wbnbDump(page))
	}
}
