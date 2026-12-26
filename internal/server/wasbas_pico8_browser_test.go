package server

import (
	"log/slog"
	"os"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
)

// Run the actual gallery build in its sandbox. Check the guest canvas, the
// Designer widgets and a complete edit -> text cartridge -> local import.
func TestWasBasPico8Browser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the WasBas browser smoke test")
	}
	s, _, _ := testDesktopPermissionServer(t)
	configureDesktopAppsHandlerTest(t, s)
	s.Logger = slog.Default()
	s.Cfg.Auth.Enabled = false
	page := wbnbPage(t, s)
	installWasBasOutputMeter(page)
	page.MustEval(`()=>auditTest.openApp("wasbas")`)
	wbnbClick(t, page, "open Pico Station", wbnbRoot+" [data-group=graphics] [data-id=pico8]")
	wbnbWait(t, page, "Pico Station running", `()=>document.querySelector('.wb-app').dataset.example==='pico8' && document.querySelector('.wb-app').dataset.runState==='running'`)
	el := page.MustElement(wbnbWin + " .wb-runner-frame")
	frame := el.MustFrame()
	click := func(name string) { frame.MustEval(`n=>document.querySelector('[data-control='+n+']').click()`, name) }
	status := func(s string) {
		t.Helper()
		wbnbWait(t, frame, s, `()=>document.querySelector('[data-control=Status]')?.textContent.includes('`+s+`')`)
	}
	// Give the previous note and the analyser buffer time to drain. Each
	// cartridge must sustain audio after the transition, even without firing.
	checkOutput := func(label string, audible bool) {
		t.Helper()
		time.Sleep(200 * time.Millisecond)
		frame.MustEval(`()=>{window.peak=0}`)
		if audible {
			if err := rod.Try(func() {
				frame.Timeout(8 * time.Second).MustWait(`()=>window.meter?.context.state==='running' && window.peak>0.04`)
			}); err != nil {
				state := frame.MustEval(`()=>JSON.stringify({peak:window.peak, audio:window.meter?.context.state,
					control:document.querySelector('[data-control=Sound]')?.textContent})`).Str()
				t.Fatalf("%s produced no audible output (%s): %v", label, state, err)
			}
			return
		}
		time.Sleep(450 * time.Millisecond)
		if peak := frame.MustEval(`()=>window.peak`).Num(); peak > 0.0001 {
			t.Fatalf("%s still producing sound, peak %f", label, peak)
		}
	}
	tap := func(key input.Key) {
		t.Helper()
		frame.MustEval(`()=>document.querySelector('[data-control=Display] canvas').focus()`)
		if err := page.Keyboard.Type(key); err != nil {
			t.Fatal(err)
		}
	}
	status("Neon Wake")
	wbnbWait(t, frame, "enable sound and six illustrated tabs", `()=>
		document.querySelector('[data-control=Sound]').textContent==='Enable sound' &&
		!!document.querySelector('[data-control=Sound] [data-wbf-icon=volume]') &&
		document.querySelectorAll('[data-control=Pages] [data-wbf-icon]').length===6`)
	tap(input.KeyY) // Physical Z on QWERTZ, including short taps.
	checkOutput("Neon Wake", true)
	tap(input.KeyM)
	wbnbWait(t, frame, "mute", `()=>document.querySelector('[data-control=Sound]').textContent==='Unmute'`)
	checkOutput("muted", false)
	click("Sound")
	wbnbWait(t, frame, "unmute", `()=>document.querySelector('[data-control=Sound]').textContent==='Mute' &&
		!!document.querySelector('[data-control=Sound] [data-wbf-icon=mute]')`)
	checkOutput("unmuted", true)
	tap(input.KeyP)
	status("Paused")
	wbnbWait(t, frame, "resume action", `()=>!!document.querySelector('[data-control=HoldBtn] [data-wbf-icon=play]')`)
	checkOutput("paused", false)
	click("HoldBtn")
	status("Playing")
	checkOutput("resumed", true)
	click("Harvest")
	status("Moon Orchard")
	checkOutput("Moon Orchard", true)
	click("Relay")
	status("Relay Zero")
	checkOutput("Relay Zero", true)
	tab := func(id int) {
		frame.MustEval(`n=>document.querySelectorAll('[data-control=Pages] button')[n].click()`, id)
	}
	tab(2)
	status("Studio")
	for i, name := range []string{"Pick a sprite", "Pick a tile", "Paint pitches", "Arrange up"} {
		if i > 0 {
			tab(i + 2)
		}
		wbnbWait(t, frame, name, `()=>document.querySelector('[data-control=HintA]').textContent.includes('`+name+`')`)
	}
	tab(1)
	wbnbWait(t, frame, "edit Lua", `()=>document.querySelector('[data-control=Editor]')?.value.includes('relay zero')`)
	frame.MustEval(`()=>{
  const e=document.querySelector('[data-control=Editor]');
  e.value='function _draw() cls(11) end';
  e.dispatchEvent(new Event('input'));
 }`)
	click("Reboot")
	status("Playing")
	waitEmulatorBorder(t, frame, 0, 228, 54)
	page.MustEval(`()=>window.addEventListener('message',e=>{if(e.data?.type==='wb:download') window.picoCart=e.data})`)
	click("WriteCart")
	wbnbWait(t, frame, "save cartridge", `()=>!!document.querySelector('dialog[open] button')`)
	frame.MustEval(`()=>document.querySelector('dialog[open] button').click()`)
	wbnbWait(t, page, "text download", `()=>document.querySelector('.wb-download-dialog[open]')?.textContent.includes('export.p8') && window.picoCart?.text.includes('__sfx__')`)
	cart := page.MustEval(`()=>window.picoCart.text`).Str()
	// Confirm without leaving a download on the test machine.
	page.MustEval(`()=>{
   const click=HTMLAnchorElement.prototype.click;
   HTMLAnchorElement.prototype.click=function(){window.picoName=this.download};
   try { document.querySelector('.wb-download-dialog[open] button').click() } finally { HTMLAnchorElement.prototype.click=click }
   if(window.picoName!=='export.p8')throw Error('wrong name')
 }`)
	status("Cartridge saved")
	click("Wake")
	status("Neon Wake")
	open := func(data string) {
		t.Helper()
		click("OpenCart")
		wbnbWait(t, frame, "import dialog", `()=>!!document.querySelector('dialog[open] input[type=file]')`)
		frame.MustEval(`data=>{
   const input=document.querySelector('dialog[open] input[type=file]');
   if(!input.accept.split(',').includes('.p8')) throw Error(input.accept);
   const transfer=new DataTransfer();
   transfer.items.add(new File([data],'local.p8'));
   input.files=transfer.files;
   input.dispatchEvent(new Event('change'));
  }`, data)
	}
	open("broken")
	status("Expected")
	open(cart)
	status("local.p8")
	waitEmulatorBorder(t, frame, 0, 228, 54)
	wbnbClick(t, page, "stop Pico Station", wbnbRoot+" [data-wb=stop]")
	wbnbWait(t, page, "stopped", `()=>document.querySelector('.wb-app').dataset.runState==='idle'`)
}
