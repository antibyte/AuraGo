package server

import (
	"bytes"
	"image/png"
	"log/slog"
	"os"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/launcher"
)

// Exercise the actual gallery runner. Command logs alone cannot distinguish
// a boot prompt from an empty image, or a note event from silent output.
func TestWasBasC64Browser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the WasBas browser smoke test")
	}
	s, _, _ := testDesktopPermissionServer(t)
	configureDesktopAppsHandlerTest(t, s)
	s.Logger = slog.Default()
	s.Cfg.Auth.Enabled = false
	page := wbnbPageWith(t, s, func(l *launcher.Launcher) {
		l.Set("autoplay-policy", "no-user-gesture-required")
	})
	page.MustEvalOnNewDocument(`
		const connect = AudioNode.prototype.connect;
		AudioNode.prototype.connect = function(dst, ...args) {
			if (dst === this.context.destination && !window.meter) {
				const meter = window.meter = this.context.createAnalyser();
				connect.call(this, meter);
				const buf = new Float32Array(meter.fftSize);
				window.peak = 0;
				setInterval(() => {
					meter.getFloatTimeDomainData(buf);
					for (const v of buf) window.peak = Math.max(window.peak, Math.abs(v));
				}, 25);
			}
			return connect.call(this, dst, ...args);
		};`)
	page.MustEval(`()=>auditTest.openApp("wasbas")`)
	wbnbClick(t, page, "open C64", wbnbRoot+" [data-group=graphics] [data-id=c64]")
	wbnbWait(t, page, "C64 preview", `()=>document.querySelector('.wb-app').dataset.example==='c64'`)
	wbnbClick(t, page, "run C64", wbnbRoot+" [data-wb=run]")
	wbnbWait(t, page, "C64 running", `()=>document.querySelector('.wb-app').dataset.runState==='running'`)
	el := page.MustElement(wbnbWin + " .wb-runner-frame")
	frame := el.MustFrame()
	key := func(code, text string, down bool) {
		frame.MustEval(`(code,key,down)=>document.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code,key,bubbles:true}))`, code, text, down)
	}
	waitScreen := func(name string, flight bool) {
		t.Helper()
		deadline := time.Now().Add(20 * time.Second)
		for time.Now().Before(deadline) {
			data := el.MustScreenshot()
			img, err := png.Decode(bytes.NewReader(data))
			if err != nil {
				t.Fatal(err)
			}
			var blue, yellow, cyan int
			b := img.Bounds()
			for y := b.Min.Y; y < b.Max.Y; y++ {
				for x := b.Min.X; x < b.Max.X; x++ {
					r, g, v, _ := img.At(x, y).RGBA()
					// Scaling and display color management can vary individual channels.
					if wbgfxNear(uint8(r>>8), 62) && wbgfxNear(uint8(g>>8), 50) && wbgfxNear(uint8(v>>8), 162) {
						blue++
					}
					if r>>8 > 220 && g>>8 > 220 && v>>8 < 150 {
						yellow++
					}
					if r>>8 < 150 && g>>8 > 180 && v>>8 > 170 {
						cyan++
					}
				}
			}
			if flight && yellow > 30 && cyan > 30 || !flight && blue > b.Dx()*b.Dy()/6 {
				return
			}
			time.Sleep(100 * time.Millisecond)
		}
		t.Fatalf("missing %s in C64 output: %s", name, wbnbDump(page))
	}
	waitScreen("boot", false)
	key("F1", "F1", true)
	waitScreen("flight", true)
	key("F1", "F1", false)
	key("Space", " ", true)
	wbnbWait(t, frame, "audible C64 voice", `()=>window.peak>0.001`)
	key("Space", " ", false)
	key("F4", "F4", true)
	waitScreen("break", false)
	key("F4", "F4", false)
	wbnbClick(t, page, "stop C64", wbnbRoot+" [data-wb=stop]")
	wbnbWait(t, page, "C64 stopped", `()=>document.querySelector('.wb-app').dataset.runState==='idle'`)
}
