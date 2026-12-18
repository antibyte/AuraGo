package server

import (
	"bytes"
	"fmt"
	"image"
	"image/png"
	"log/slog"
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
)

// wbmirOpen writes the Hall of Mirrors gallery demo as a project (with an optional text change per file), opens it in
// the IDE and runs it. The runner frame is pinned to 640 x 480 at the top left so a clipped screenshot is the canvas 1:1.
// The camera consent bar is answered with a real click: allow or deny.
func wbmirOpen(t *testing.T, s *Server, name string, edit func(file, text string) string, allow bool) *rod.Page {
	t.Helper()
	return wbmirOpenWith(t, s, name, edit, allow, wbdevFakeDevices)
}

// wbmirOpenWith is wbmirOpen with its own Chrome flags (a fake camera that plays a video file, for example).
func wbmirOpenWith(t *testing.T, s *Server, name string, edit func(file, text string) string, allow bool, tune func(*launcher.Launcher)) *rod.Page {
	t.Helper()
	src := filepath.Join("..", "wasbas", "examples", "mirrors")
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
		text := string(data)
		if edit != nil {
			text = edit(e.Name(), text)
		}
		files["src/"+e.Name()] = text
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
	page := wbnbPageWith(t, s, tune)
	page.MustSetViewport(1280, 800, 1, false)
	page.MustEval(`()=>auditTest.openApp('wasbas',{path:'WasBas/` + name + `'})`)
	wbnbWait(t, page, "the project opens", `()=>document.querySelector(`+wbnbJS(wbnbRoot)+`)?.dataset.project==='WasBas/`+name+`'`)
	page.MustEval(`(sel)=>{const f=document.querySelector(sel);f.style.cssText+=';position:fixed;z-index:99999;left:0;top:60px;width:640px;height:480px;border:0;'}`, wbnbWin+` .wb-runner-frame`)
	wbnbClick(t, page, "the run button is ready", wbnbWin+` [data-wb="run"]`)
	if allow {
		wbdevBar(t, page, "cam", "allow")
	} else {
		wbdevBar(t, page, "cam", "deny")
	}
	r := page.MustElement(wbnbWin + ` .wb-runner-frame`).MustShape().Box()
	page.Mouse.MustMoveTo(r.X+r.Width/2, r.Y+r.Height/2).MustClick(proto.InputMouseButtonLeft)
	time.Sleep(1500 * time.Millisecond)
	return page
}

func wbmirShot(t *testing.T, page *rod.Page, dir, name string) {
	t.Helper()
	wbmirShotBytes(t, page, dir, name)
}

// wbmirShotBytes saves the runner canvas as a PNG and returns the file's bytes.
func wbmirShotBytes(t *testing.T, page *rod.Page, dir, name string) []byte {
	t.Helper()
	raw := page.MustEval(`(sel)=>{const r=document.querySelector(sel).getBoundingClientRect();return [r.left,r.top,r.width,r.height].join(',')}`, wbnbWin+` .wb-runner-frame`).String()
	var x, y, w, h float64
	fmt.Sscanf(raw, "%f,%f,%f,%f", &x, &y, &w, &h)
	data, err := page.Screenshot(false, &proto.PageCaptureScreenshot{Format: proto.PageCaptureScreenshotFormatPng, Clip: &proto.PageViewport{X: x, Y: y, Width: w, Height: h, Scale: 1}})
	if err != nil {
		t.Fatalf("screenshot %s: %v", name, err)
	}
	if err := os.WriteFile(filepath.Join(dir, name+".png"), data, 0o644); err != nil {
		t.Fatal(err)
	}
	t.Logf("shot %s", filepath.Join(dir, name+".png"))
	return data
}

// wbmirWriteY4M writes a Y4M video (4:2:0, 30 fps) of a white filled circle on black, radius r in the middle of a
// w x h picture, and returns its path. Chrome plays it as the fake camera and loops it.
func wbmirWriteY4M(t *testing.T, w, h, r, frames int) string {
	t.Helper()
	var buf bytes.Buffer
	fmt.Fprintf(&buf, "YUV4MPEG2 W%d H%d F30:1 Ip A1:1 C420jpeg\n", w, h)
	y := make([]byte, w*h)
	for j := 0; j < h; j++ {
		for i := 0; i < w; i++ {
			dx, dy := i-w/2, j-h/2
			if dx*dx+dy*dy <= r*r {
				y[j*w+i] = 235
			} else {
				y[j*w+i] = 16
			}
		}
	}
	c := bytes.Repeat([]byte{128}, (w/2)*(h/2))
	for f := 0; f < frames; f++ {
		buf.WriteString("FRAME\n")
		buf.Write(y)
		buf.Write(c)
		buf.Write(c)
	}
	path := filepath.Join(t.TempDir(), "circle.y4m")
	if err := os.WriteFile(path, buf.Bytes(), 0o644); err != nil {
		t.Fatal(err)
	}
	return path
}

// wbmirCircle measures the bright disc in the mirror area (40,40 to 600,460) of a canvas shot: the longest run of
// bright pixels in a column (the height) and the run through the middle of that one (the width). Bright means above the middle between the
// darkest and the brightest luminance in that area.
func wbmirCircle(t *testing.T, data []byte) (w, h int) {
	t.Helper()
	img, err := png.Decode(bytes.NewReader(data))
	if err != nil {
		t.Fatal(err)
	}
	lum := func(x, y int) int {
		r, g, b, _ := img.At(x, y).RGBA()
		return int(r>>8)*77 + int(g>>8)*150 + int(b>>8)*29
	}
	area := image.Rect(40, 40, 600, 460)
	lo, hi := 1<<30, -1
	for y := area.Min.Y; y < area.Max.Y; y++ {
		for x := area.Min.X; x < area.Max.X; x++ {
			l := lum(x, y)
			lo, hi = min(lo, l), max(hi, l)
		}
	}
	mid := (lo + hi) / 2
	cx, cy := 0, 0
	for x := area.Min.X; x < area.Max.X; x++ {
		run := 0
		for y := area.Min.Y; y < area.Max.Y; y++ {
			if lum(x, y) > mid {
				run++
				if run > h {
					h, cx, cy = run, x, y-run/2
				}
			} else {
				run = 0
			}
		}
	}
	if h == 0 {
		t.Fatal("no bright disc in the shot")
	}
	for x := cx; x >= area.Min.X && lum(x, cy) > mid; x-- {
		w++
	}
	for x := cx + 1; x < area.Max.X && lum(x, cy) > mid; x++ {
		w++
	}
	return w, h
}

func wbmirKey(page *rod.Page, k input.Key) {
	_ = page.Keyboard.Press(k)
	time.Sleep(80 * time.Millisecond)
	_ = page.Keyboard.Release(k)
}

var wbmirDigits = []input.Key{input.Digit1, input.Digit2, input.Digit3, input.Digit4, input.Digit5, input.Digit6}

var wbmirMeasureLine = regexp.MustCompile(`([A-Z][A-Z -]+) (\d+) tenths of ms`)

// wbmirMeasure steps through the six effects, presses M after each has settled and returns the ms/frame per effect.
func wbmirMeasure(t *testing.T, page *rod.Page) []string {
	t.Helper()
	var out []string
	for i, k := range wbmirDigits {
		wbmirKey(page, k)
		time.Sleep(3 * time.Second)
		wbmirKey(page, input.KeyM)
		time.Sleep(600 * time.Millisecond)
		text := page.MustEval(`(sel)=>document.querySelector(sel)?.innerText||''`, wbnbWin+` [data-wb="console-out"]`).String()
		all := wbmirMeasureLine.FindAllStringSubmatch(text, -1)
		if len(all) <= i {
			t.Fatalf("effect %d: no timing line yet in %q", i+1, text)
		}
		m := all[len(all)-1]
		var tenths int
		fmt.Sscanf(m[2], "%d", &tenths)
		out = append(out, fmt.Sprintf("%d %-16s %5.1f ms/frame", i+1, strings.TrimSpace(m[1]), float64(tenths)/10))
	}
	return out
}

// TestWasBasMirrorsShots takes review screenshots of the Hall of Mirrors demo (fallback scene, photo strip, fake
// camera) and measures the frame cost of every effect at 320 x 240 (the timer has 1 ms resolution). 640 x 480 is not supported by the demo.
// Gated by AURAGO_RUN_BROWSER_SMOKE=1 and WASBAS_SHOTS_DIR:
//
//	AURAGO_RUN_BROWSER_SMOKE=1 WASBAS_SHOTS_DIR=C:/disposable/wasbas/cactus/shots go test ./internal/server -run TestWasBasMirrorsShots -count=1 -timeout 30m
func TestWasBasMirrorsShots(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the Hall of Mirrors screenshot harness")
	}
	dir := os.Getenv("WASBAS_SHOTS_DIR")
	if dir == "" {
		t.Skip("set WASBAS_SHOTS_DIR to a folder for the screenshots and mirrors-measure.txt")
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	s, _, _ := testDesktopPermissionServer(t)
	configureDesktopAppsHandlerTest(t, s)
	s.Logger = slog.Default()
	s.Cfg.Auth.Enabled = false

	var report strings.Builder
	t.Run("fallback", func(t *testing.T) {
		page := wbmirOpen(t, s, "mirfallback", nil, false)
		for i, k := range wbmirDigits {
			wbmirKey(page, k)
			time.Sleep(2500 * time.Millisecond)
			wbmirShot(t, page, dir, fmt.Sprintf("mirrors-fallback-%d", i+1))
		}
		for i := 0; i < 3; i++ {
			wbmirKey(page, wbmirDigits[i])
			time.Sleep(900 * time.Millisecond)
			wbmirKey(page, input.KeyP)
			time.Sleep(600 * time.Millisecond)
		}
		wbmirShot(t, page, dir, "mirrors-fallback-photos")
		report.WriteString("Hall of Mirrors, runner canvas 640x480, fake-less fallback scene, Chrome, Canvas2D device\n")
		report.WriteString("working size 320x240 (the demo's full mode; a real clock is present)\n")
		for _, l := range wbmirMeasure(t, page) {
			report.WriteString(l + "\n")
		}
	})
	t.Run("camera", func(t *testing.T) {
		page := wbmirOpen(t, s, "mircamera", nil, true)
		time.Sleep(1500 * time.Millisecond)
		for _, n := range []int{1, 3, 4, 6} {
			wbmirKey(page, wbmirDigits[n-1])
			time.Sleep(2500 * time.Millisecond)
			wbmirShot(t, page, dir, fmt.Sprintf("mirrors-camera-%d", n))
		}
	})
	// A camera that is not 4:3 must not be stretched: a white circle of 200 pixels on black (a 16:9 video of 640 x 360
	// and a 4:3 one of 640 x 480, both written by the test and played by Chrome's fake camera) has to stay round in
	// the Thermal picture, which only maps colours and does not warp.
	for _, c := range []struct {
		name string
		w, h int
	}{{"camera43", 640, 480}, {"camera169", 640, 360}} {
		t.Run(c.name, func(t *testing.T) {
			video := wbmirWriteY4M(t, c.w, c.h, 100, 10)
			tune := func(l *launcher.Launcher) {
				wbdevFakeDevices(l)
				l.Set("use-file-for-fake-video-capture", video)
			}
			page := wbmirOpenWith(t, s, "mir"+c.name, nil, true, tune)
			time.Sleep(1500 * time.Millisecond)
			wbmirKey(page, input.Digit2)
			time.Sleep(2500 * time.Millisecond)
			w, h := wbmirCircle(t, wbmirShotBytes(t, page, dir, "mirrors-"+c.name+"-thermal"))
			ratio := float64(w) / float64(h)
			line := fmt.Sprintf("%dx%d camera, circle in the Thermal picture: width %d, height %d, ratio %.3f", c.w, c.h, w, h, ratio)
			t.Log(line)
			report.WriteString(line + "\n")
			if w < 150 || ratio < 0.95 || ratio > 1.05 {
				t.Fatalf("the circle is not round: width %d, height %d, ratio %.3f", w, h, ratio)
			}
			if c.h == 360 {
				for _, n := range []int{1, 3} {
					wbmirKey(page, wbmirDigits[n-1])
					time.Sleep(2500 * time.Millisecond)
					wbmirShot(t, page, dir, fmt.Sprintf("mirrors-%s-%d", c.name, n))
				}
			}
		})
	}
	report.WriteString("\n640x480: not measured. The demo is built for a fixed 320x240 working size (scene, fold tables and centres are sized for it);\n")
	report.WriteString("doubling SW and SH fails with runtime error 9. The pixel loops scale with the pixel count (about 4x).\n")
	if err := os.WriteFile(filepath.Join(dir, "mirrors-measure.txt"), []byte(report.String()), 0o644); err != nil {
		t.Fatal(err)
	}
	t.Log("\n" + report.String())
}
