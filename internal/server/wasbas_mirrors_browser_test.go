package server

import (
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

// wbmirOpen writes the Hall of Mirrors gallery demo as a project (with an optional text change per file), opens it in
// the IDE and runs it. The runner frame is pinned to 640 x 480 at the top left so a clipped screenshot is the canvas 1:1.
// The camera consent bar is answered with a real click: allow or deny.
func wbmirOpen(t *testing.T, s *Server, name string, edit func(file, text string) string, allow bool) *rod.Page {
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
	page := wbnbPageWith(t, s, wbdevFakeDevices)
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
		t.Skip("set WASBAS_SHOTS_DIR to a folder for the screenshots and measure.txt")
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
	report.WriteString("\n640x480: not measured. The demo is built for a fixed 320x240 working size (scene, fold tables and centres are sized for it);\n")
	report.WriteString("doubling SW and SH fails with runtime error 9. The pixel loops scale with the pixel count (about 4x).\n")
	if err := os.WriteFile(filepath.Join(dir, "measure.txt"), []byte(report.String()), 0o644); err != nil {
		t.Fatal(err)
	}
	t.Log("\n" + report.String())
}
