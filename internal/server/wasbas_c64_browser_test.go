package server

import (
	"bytes"
	"image/png"
	"log/slog"
	"os"
	"testing"
	"time"

	"github.com/go-rod/rod"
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
	wbnbWait(t, frame, "C64 form", `()=>!!document.querySelector('[data-control=Display] canvas')`)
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
	// A real binary image exceeds the JSON import limit and contains both
	// NUL and non-UTF-8 bytes. Select the second entry, then execute SYS49152.
	chooseEmulatorFile(t, frame, "drive.d64", `()=>{
        const disk=new Uint8Array(174848);
        const dir=358*256;
        disk.set([0,255,130,1,0,65,66,67,160],dir);
        disk.set([130,1,1,83,89,83,160],dir+34);
        disk.set([0,4,0,32,96],0);
        disk.set([0,9,0,192,169,3,141,32,208,96],256);
        return disk;
    }`)
	wbnbWait(t, frame, "C64 directory", `()=>document.querySelector('[data-control=Programs]')?.options[1]?.text==='SYS'`)
	frame.MustEval(`()=>{
        const list=document.querySelector('[data-control=Programs]');
        list.value='1';
        list.dispatchEvent(new Event('input'));
        document.querySelector('[data-control=LoadOnly]').click();
    }`)
	wbnbWait(t, frame, "C64 load without starting", `()=>document.querySelector('[data-control=MachineState]').textContent.includes('Loaded $C000')`)
	frame.MustEval(`()=>document.querySelector('[data-control=Launch]').click()`)
	wbnbWait(t, frame, "C64 run", `()=>document.querySelector('[data-control=MachineState]').textContent.includes('Started $C000')`)
	waitEmulatorBorder(t, frame, 117, 206, 200)
	frame.MustEval(`()=>document.querySelector('[data-control=Eject]').click()`)
	wbnbWait(t, frame, "C64 eject and keyboard focus", `()=>document.querySelector('[data-control=Launch]').disabled && document.activeElement.tagName==='CANVAS'`)
	wbnbClick(t, page, "stop C64", wbnbRoot+" [data-wb=stop]")
	wbnbWait(t, page, "C64 stopped", `()=>document.querySelector('.wb-app').dataset.runState==='idle'`)
}

// Check the guest display, independently of the loader status. Both test
// programs set the hardware border color through the emulated CPU.
func waitEmulatorBorder(t *testing.T, frame *rod.Page, red, green, blue int) {
	t.Helper()
	canvas := frame.MustElement("[data-control=Display] canvas")
	until := time.Now().Add(10 * time.Second)
	for time.Now().Before(until) {
		img, err := png.Decode(bytes.NewReader(canvas.MustScreenshot()))
		if err != nil {
			t.Fatal(err)
		}
		b := img.Bounds()
		r, g, v, _ := img.At(b.Min.X+b.Dx()/2, b.Min.Y+b.Dy()/24).RGBA()
		if wbgfxNear(uint8(r>>8), red) && wbgfxNear(uint8(g>>8), green) && wbgfxNear(uint8(v>>8), blue) {
			return
		}
		time.Sleep(100 * time.Millisecond)
	}
	t.Fatalf("guest did not set border to RGB(%d, %d, %d)", red, green, blue)
}

func chooseEmulatorFile(t *testing.T, frame *rod.Page, name, build string) {
	t.Helper()
	frame.MustEval(`()=>document.querySelector('[data-control=Choose]').click()`)
	wbnbWait(t, frame, "local media dialog", `()=>!!document.querySelector('dialog[open] input[type=file]')`)
	frame.MustEval(`name=>{
        const input=document.querySelector('dialog[open] input[type=file]');
        if (!input.accept.split(',').includes(name.slice(-4))) throw Error(input.accept);
        const transfer=new DataTransfer();
        transfer.items.add(new File([(`+build+`)()],name));
        input.files=transfer.files;
        input.dispatchEvent(new Event('change'));
    }`, name)
}

func TestWasBasSpectrumBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the WasBas browser smoke test")
	}
	s, _, _ := testDesktopPermissionServer(t)
	configureDesktopAppsHandlerTest(t, s)
	s.Logger = slog.Default()
	s.Cfg.Auth.Enabled = false
	page := wbnbPage(t, s)
	page.MustEval(`()=>auditTest.openApp("wasbas")`)
	wbnbClick(t, page, "open Spectrum", wbnbRoot+" [data-group=graphics] [data-id=zxspectrum]")
	wbnbWait(t, page, "Spectrum running", `()=>document.querySelector('.wb-app').dataset.runState==='running'`)
	el := page.MustElement(wbnbWin + " .wb-runner-frame")
	frame := el.MustFrame()
	wbnbWait(t, frame, "Spectrum form", `()=>!!document.querySelector('[data-control=Display] canvas')`)
	chooseEmulatorFile(t, frame, "demo.tap", `()=>{
        const block=a=>[a.length+1,0,...a,a.reduce((x,y)=>x^y,0)];
        const body=[0,10,9,0,231,50,14,0,0,2,0,0,13];
        return new Uint8Array([...block([0,0,68,69,77,79,32,32,32,32,32,32,13,0,0,128,13,0]),...block([255,...body])]);
    }`)
	wbnbWait(t, frame, "Spectrum directory", `()=>document.querySelector('[data-control=Programs]')?.options[0]?.text.includes('DEMO')`)
	frame.MustEval(`()=>document.querySelector('[data-control=Launch]').click()`)
	wbnbWait(t, frame, "Spectrum BASIC loaded by ROM", `()=>document.querySelector('[data-control=MachineState]').textContent.includes('Loaded block 2 / 2')`)
	waitEmulatorBorder(t, frame, 215, 0, 0)
	chooseEmulatorFile(t, frame, "bad.tap", `()=>new Uint8Array([5,0,0])`)
	wbnbWait(t, frame, "invalid image disables launch", `()=>document.querySelector('[data-control=Launch]').disabled && document.querySelector('[data-control=MachineState]').textContent.includes('Invalid tape length')`)
	wbnbClick(t, page, "stop Spectrum", wbnbRoot+" [data-wb=stop]")
	wbnbWait(t, page, "Spectrum stopped", `()=>document.querySelector('.wb-app').dataset.runState==='idle'`)
}
