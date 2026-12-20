package ui

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/go-rod/rod"
)

func TestDesktopESPSDRBrowser(t *testing.T) {
	words := map[string]string{}
	for _, section := range []string{"espsdr", "turboflash"} {
		if err := json.Unmarshal([]byte(readDesktopAssetText(t, "lang/"+section+"/de.json")), &words); err != nil {
			t.Fatal(err)
		}
	}
	const fixture = "/testdata/espsdr-fixture.mjs"
	module := readDesktopAssetText(t, fixture[1:])
	page := desktopAuditBrowserWithAPI(t, map[string]http.Handler{
		"/api/i18n": http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(map[string]any{"data": words})
		}),
		fixture: http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "text/javascript")
			fmt.Fprint(w, module)
		}),
	})
	page.MustSetViewport(1440, 980, 1, false)
	page.MustEval(`async words=>{
		Object.assign(fixtureWords, words);
		const {board,usbDevice}=await import('/testdata/espsdr-fixture.mjs');
		const serial = new EventTarget();
		window.espBoard = board();
		serial.requestPort=async()=>espBoard;
		Object.defineProperty(navigator,'serial',{ configurable:true,value:serial });
		const usb = new EventTarget();
		window.espUSB=usbDevice(espBoard);
		usb.requestDevice=async options=>{
			if (options.filters[0].vendorId!==espUSB.vendorId) throw Error('Missing vendor filter');
			return espUSB;
		};
		Object.defineProperty(navigator,'usb',{ configurable:true,value:usb });
		window.el = key => document.querySelector('.espsdr [data-el="'+key+'"]');
		window.policy = enabled => {
			Object.assign(auditTest.state.bootstrap,{serial_browser_enabled:enabled,usb_browser_enabled:false,readonly:false});
			document.dispatchEvent(new CustomEvent('aurago:desktop-policy'));
		};
		policy(false);
		auditTest.openApp('espsdr');
	}`, words)
	check := func(expression string) {
		t.Helper()
		for i := 0; i < 200; i++ {
			if page.MustEval("()=>Boolean(" + expression + ")").Bool() {
				return
			}
			time.Sleep(60 * time.Millisecond)
		}
		t.Fatal(expression, page.MustEval(`()=>JSON.stringify([fixtureErrors,document.querySelector('.espsdr')?.innerText,espBoard.commands.slice(-15)])`).Str())
	}
	capture := func(name string) {
		t.Helper()
		if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" {
			if err := os.WriteFile(filepath.Join(dir, "espsdr-"+name+".png"), page.MustScreenshot(), 0o644); err != nil {
				t.Fatal(err)
			}
		}
	}
	check(`el('connect')?.disabled && el('firmware').disabled && el('spectrum').width>300`)
	capture("idle")
	page.MustEval(`()=>{policy(true);el('connect').click()}`)
	check(`el('empty').hidden && el('chip').textContent==='ESP32-C5' && el('speed').textContent==='4 FFT' && !el('channels').checked`)
	page.MustEval(`()=>{el('channels').click();el('low').click()}`)
	check(`espBoard.commands.includes("FREQ 2442") && !el('channels').disabled && el('empty').hidden`)
	// Each new configuration clears the plotted history but keeps the device frame counter.
	const filled = `(() => {
		const c=el('water'), pixel=c.getContext('2d').getImageData(c.width>>1,c.height-2,1,1).data;
		return pixel[0]>25 && pixel[1]>40;
	})()`
	check(filled)
	capture("live")
	page.MustEval(`()=>{
		const canvas=el('spectrum'), rect=canvas.getBoundingClientRect();
		canvas.dispatchEvent(new WheelEvent('wheel',{clientX:rect.left+rect.width/2,deltaY:-100}));
	}`)
	check(`el('measure').textContent.includes('Δ 64 MHz')`)
	page.MustEval(`()=>{el('gpio').open=true;el('pins').querySelector('button').click()}`)
	check(`!espBoard.commands.some(s=>s.startsWith('GPIO '))`)
	page.MustEval(`()=>{el('enablePins').click();el('pins').querySelectorAll('button')[2].click()}`)
	check(`espBoard.commands.includes('GPIO 2 1') && el('empty').hidden`)
	page.MustEval(`()=>{el('iq').click()}`)
	check(`el('speed').textContent.includes('kS/s') && el('peak').textContent.includes('2452.0000')`)
	page.MustEval(`()=>{el('pause').click();el('clear').click()}`)
	check(`el('empty').hidden===false && el('status').textContent===fixtureWords['espsdr.paused']`)
	page.MustEval(`()=>{el('pause').click();el('spec').click();auditTest.state.bootstrap.settings['appearance.theme']='fruity';auditTest.applyDesktopSettings()}`)
	for _, size := range [][2]int{{820, 1024}, {390, 844}} {
		page.MustSetViewport(size[0], size[1], 1, false)
		page.MustEval(`()=>auditTest.refreshSpacesForViewport()`)
		check(`el('empty').hidden && el('settings').offsetHeight && el('spectrum').clientHeight>80 &&
			el('water').clientHeight>80 && el('firmware').getBoundingClientRect().right<=innerWidth &&
			el('spectrum').getBoundingClientRect().right<=innerWidth && el('side').offsetWidth===0`)
		check(filled)
		capture(fmt.Sprint(size[0]))
		page.MustEval(`()=>el('settings').click()`)
		check(`el('side').offsetWidth>0 && el('side').scrollWidth<=el('side').clientWidth+1`)
		page.MustEval(`()=>el('settings').click()`)
	}
	page.MustEval(`()=>el('firmware').click()`)
	check(`!el('overlay').hidden && espBoard.closed && espBoard.commands.includes('RELEASE')`)
	page.MustEval(`()=>{
		window.programs=window.releases=0;
		const target=AuraTurboFlash.profiles.find(p=>p.id==='esp32-c5');
		AuraTurboFlash.openESP=async(profile,port,job)=>{
			job.defer(()=>releases++);
			return {
				profile:target,capacity:4*1024*1024,read:async(_,n)=>new Uint8Array(n),
				program:async()=>programs++,verify:async()=>{},finish:async()=>{}
			};
		};
		el('next').click();
	}`)
	check(`!el('review').hidden && el('images').children.length===3 && el('next').disabled && !programs`)
	capture("flash")
	page.MustEval(`()=>el('cancel').click()`)
	check(`el('review').hidden && !el('next').disabled && !programs && releases===1`)
	page.MustEval(`()=>el('next').click()`)
	check(`!el('review').hidden && !el('consent').checked && el('next').disabled`)
	page.MustEval(`()=>{el('consent').click();el('next').click()}`)
	check(`programs===1 && releases===2 && el('flashStatus').textContent===fixtureWords['turboflash.result.ok']`)
	page.MustEval(`()=>el('next').click()`)
	check(`el('overlay').hidden && el('empty').hidden && !el('enablePins').checked`)
	page.MustEval(`()=>policy(false)`)
	check(`el('connect').disabled && espBoard.closed && el('firmware').disabled && !fixtureErrors.length`)
	page.MustEval(`()=>{
		auditTest.state.bootstrap.usb_browser_enabled=true;
		el('api').value='usb';
		el('api').dispatchEvent(new Event('change'));
		el('connect').click();
	}`)
	check(`!espBoard.closed && el('empty').hidden && el('speed').textContent==='4 FFT'`)
	page.MustEval(`()=>{ el('pause').click(); navigator.usb.dispatchEvent(Object.assign(new Event('disconnect'),{device:espUSB})); }`)
	check(`espBoard.closed && !el('connect').disabled && el('empty').hidden===false && !fixtureErrors.length`)
	page.MustEval(`()=>auditTest.openApp('turboflash')`)
	check(`document.querySelector('.tf-board') && AuraTurboFlash.avrDrivers?.stk1 && !fixtureErrors.length`)
}

// espsdrEdgePage opens the ESPSDR window against the protocol fixture. useBoard()
// swaps the simulated firmware, and until() polls an expression with its own
// attempt budget for the cases that wait longer than the default check.
func espsdrEdgePage(t *testing.T) (*rod.Page, func(string, int)) {
	t.Helper()
	words := map[string]string{}
	for _, section := range []string{"espsdr", "turboflash"} {
		if err := json.Unmarshal([]byte(readDesktopAssetText(t, "lang/"+section+"/de.json")), &words); err != nil {
			t.Fatal(err)
		}
	}
	const fixture = "/testdata/espsdr-fixture.mjs"
	module := readDesktopAssetText(t, fixture[1:])
	page := desktopAuditBrowserWithAPI(t, map[string]http.Handler{
		"/api/i18n": http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(map[string]any{"data": words})
		}),
		fixture: http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "text/javascript")
			fmt.Fprint(w, module)
		}),
	})
	page.MustSetViewport(1440, 980, 1, false)
	page.MustEval(`async words=>{
		Object.assign(fixtureWords, words);
		const {board}=await import('/testdata/espsdr-fixture.mjs');
		const serial=new EventTarget();
		serial.requestPort=async()=>window.espBoard;
		Object.defineProperty(navigator,'serial',{configurable:true,value:serial});
		Object.defineProperty(navigator,'usb',{configurable:true,value:new EventTarget()});
		window.el=key=>document.querySelector('.espsdr [data-el="'+key+'"]');
		window.useBoard=(...args)=>(window.espBoard=board(...args));
		window.espBoard=board();
		window.policy=enabled=>{
			Object.assign(auditTest.state.bootstrap,{serial_browser_enabled:enabled,usb_browser_enabled:false,readonly:false});
			document.dispatchEvent(new CustomEvent('aurago:desktop-policy'));
		};
		policy(false);
		auditTest.openApp('espsdr');
	}`, words)
	until := func(expression string, attempts int) {
		t.Helper()
		for i := 0; i < attempts; i++ {
			if page.MustEval("()=>Boolean(" + expression + ")").Bool() {
				return
			}
			time.Sleep(60 * time.Millisecond)
		}
		t.Fatal(expression, page.MustEval(`()=>JSON.stringify([fixtureErrors,document.querySelector('.espsdr')?.innerText,espBoard?.commands.slice(-15)])`).Str())
	}
	return page, until
}

func TestDesktopESPSDREdgeCases(t *testing.T) {
	page, until := espsdrEdgePage(t)
	check := func(expression string) { until(expression, 200) }

	check(`el('connect')?.disabled && el('firmware').disabled && el('spectrum').width>300`)

	// Firmware without gain control is refused once, with an explanation instead of a connect loop.
	page.MustEval(`()=>{useBoard('C5',true,{noGain:true});policy(true);el('connect').click()}`)
	check(`espBoard.closed && el('status').textContent===fixtureWords['espsdr.idle'] && el('chip').textContent==='' &&
		el('notice').textContent===fixtureWords['espsdr.nogain'] && !el('notice').hidden && !el('connect').disabled &&
		espBoard.commands.includes('RELEASE') && !espBoard.commands.some(s=>/^(CAP16|CAP20|SPEC )/.test(s))`)

	// A board without extended tuning can only shift the LO inside its channel grid.
	page.MustEval(`()=>{useBoard('C3',true,{legacyTune:true});el('connect').click()}`)
	check(`!espBoard.closed && el('chip').textContent==='ESP32-C3' && el('empty').hidden`)
	page.MustEval(`()=>{el('dc').value='offset';el('dc').dispatchEvent(new Event('change'))}`)
	check(`espBoard.commands.includes('FREQ 2417') && !el('dc').querySelector('option[value="offset"]').disabled`)
	page.MustEval(`()=>{el('frequency').value='2484';el('frequency').dispatchEvent(new Event('change'))}`)
	check(`espBoard.commands.includes('FREQ 2484') && el('dc').value==='raw' &&
		el('dc').querySelector('option[value="offset"]').disabled &&
		el('notice').textContent===fixtureWords['espsdr.offsetUnavailable']`)
	page.MustEval(`()=>{el('frequency').value='2412';el('frequency').dispatchEvent(new Event('change'))}`)
	check(`!el('dc').querySelector('option[value="offset"]').disabled && el('dc').value==='raw' &&
		el('notice').textContent!==fixtureWords['espsdr.offsetUnavailable']`)

	// A trackpad pinch arrives as ctrl+wheel and has to zoom the plots instead of the page.
	page.MustEval(`()=>{
		const canvas=el('spectrum'), rect=canvas.getBoundingClientRect();
		canvas.dispatchEvent(new WheelEvent('wheel',{clientX:rect.left+rect.width/2,deltaY:-100}));
	}`)
	check(`el('measure').textContent.includes('Δ 64 MHz')`)
	page.MustEval(`()=>{
		const canvas=el('spectrum'), rect=canvas.getBoundingClientRect();
		window.pinch=new WheelEvent('wheel',{clientX:rect.left+rect.width/2,deltaY:-1,ctrlKey:true,cancelable:true});
		canvas.dispatchEvent(window.pinch);
	}`)
	check(`(()=>window.pinch.defaultPrevented && parseFloat(el('measure').textContent.split('Δ ')[1])<64)()`)

	// Browser-side I/Q spectra are always DC-free, so filling the center bins is not offered there.
	page.MustEval(`()=>{el('dc').value='fill';el('dc').dispatchEvent(new Event('change'))}`)
	check(`el('dc').value==='fill' && !el('dc').querySelector('option[value="fill"]').disabled`)
	page.MustEval(`()=>el('iq').click()`)
	check(`el('dc').value==='raw' && el('dc').querySelector('option[value="fill"]').disabled &&
		el('speed').textContent.includes('kS/s')`)

	// Shift+Tab from outside the dialog has to land on the last button, not the one before it.
	page.MustEval(`()=>el('firmware').click()`)
	check(`!el('overlay').hidden && espBoard.closed && !el('cancel').disabled && !el('next').disabled`)
	page.MustEval(`()=>{
		document.activeElement.blur();
		el('overlay').dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',shiftKey:true,bubbles:true}));
	}`)
	check(`document.activeElement===el('next')`)
	page.MustEval(`()=>el('overlay').dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',bubbles:true}))`)
	check(`document.activeElement===el('cancel')`)

	// Cancelling a write in flight could leave an incomplete image, so the dialog locks it.
	page.MustEval(`()=>{
		window.programs=0;
		const target=AuraTurboFlash.profiles.find(p=>p.id==='esp32-c5');
		AuraTurboFlash.openESP=async(profile,port,job)=>{
			job.defer(()=>{});
			return {
				profile:target,capacity:4*1024*1024,read:async(_,n)=>new Uint8Array(n),
				program:()=>{programs++;return new Promise(resolve=>{window.finishWrite=resolve});},
				verify:async()=>{},finish:async()=>{}
			};
		};
		el('next').click();
	}`)
	check(`!el('review').hidden && el('images').children.length===3 && !programs && !el('cancel').disabled`)
	page.MustEval(`()=>{el('consent').click();el('next').click()}`)
	check(`programs===1 && el('cancel').disabled && el('flashStatus').textContent===fixtureWords['turboflash.stage.write']`)
	page.MustEval(`()=>{
		el('cancel').click();
		el('overlay').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
	}`)
	check(`programs===1 && el('cancel').disabled && !el('overlay').hidden &&
		el('flashStatus').textContent===fixtureWords['turboflash.stage.write']`)
	page.MustEval(`()=>finishWrite()`)
	check(`el('flashStatus').textContent===fixtureWords['turboflash.result.ok'] && !el('cancel').disabled && !el('overlay').hidden`)
	page.MustEval(`()=>el('cancel').click()`)
	check(`el('overlay').hidden && !fixtureErrors.length`)
}

// A board that never acknowledges the stream stop used to lock the window forever.
func TestDesktopESPSDRStuckCommandBrowser(t *testing.T) {
	page, until := espsdrEdgePage(t)
	check := func(expression string) { until(expression, 200) }

	check(`el('connect')?.disabled && el('firmware').disabled`)
	page.MustEval(`()=>{useBoard('C5',true,{ignoreStop:true});policy(true);el('connect').click()}`)
	check(`!espBoard.closed && el('chip').textContent==='ESP32-C5' && el('empty').hidden`)

	// The pending command keeps the window busy, but Disconnect stays available and releases the receiver.
	page.MustEval(`()=>{el('gpio').open=true;el('enablePins').click();el('pins').querySelectorAll('button')[2].click()}`)
	check(`el('status').textContent===fixtureWords['espsdr.busy'] && !el('connect').disabled && el('controls').disabled &&
		!espBoard.commands.includes('GPIO 2 1')`)
	page.MustEval(`()=>el('connect').click()`)
	check(`espBoard.closed && el('status').textContent===fixtureWords['espsdr.idle'] && !el('connect').disabled`)

	// Without that click the stop phase is bounded and releases the receiver with a failure notice.
	page.MustEval(`()=>el('connect').click()`)
	check(`!espBoard.closed && el('empty').hidden`)
	page.MustEval(`()=>{el('gpio').open=true;el('enablePins').click();el('pins').querySelectorAll('button')[2].click()}`)
	check(`el('status').textContent===fixtureWords['espsdr.busy'] && !el('connect').disabled`)
	until(`espBoard.closed && el('status').textContent===fixtureWords['espsdr.idle'] &&
		el('notice').textContent===fixtureWords['espsdr.failed'] && !fixtureErrors.length`, 250)
}
