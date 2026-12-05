package ui

import (
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"testing"
)

func TestDesktopTurboFlashBrowser(t *testing.T) {
	words := readDesktopAssetText(t, "lang/turboflash/de.json")
	const serialFixture = "/testdata/turboflash-serial-fixture.mjs"
	fixture := readDesktopAssetText(t, serialFixture[1:])
	page := desktopAuditBrowserWithAPI(t, map[string]http.Handler{
		"/api/i18n": http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			fmt.Fprintf(w, "{\"data\":%s}", words)
		}),
		serialFixture: http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "text/javascript")
			fmt.Fprint(w, fixture)
		}),
	})
	page.MustEval(`async words=>{
		Object.assign(window.fixtureWords, JSON.parse(words));
		const {unoDevice} = await import('/testdata/turboflash-serial-fixture.mjs');
		const update = changes => {
			Object.assign(auditTest.state.bootstrap, changes);
			document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:changes}));
		};
		window.turboTest = {update, unoDevice, picks: 0, board: unoDevice()};
		const serial = new EventTarget();
		serial.requestPort = async () => { turboTest.picks++; return turboTest.board.port; };
		Object.defineProperty(navigator,'serial',{ configurable:true,value:serial });
	}`, words)
	page.MustElement("#vd-start-button").MustClick()
	page.MustElement("#vd-start-search").MustInput("TurboFlash")
	page.MustWait(`()=>[...document.querySelectorAll('#vd-start-apps button')].some(b=>b.textContent.includes('TurboFlash'))`)
	page.MustEval(`()=>[...document.querySelectorAll('#vd-start-apps button')].find(b=>b.textContent.includes('TurboFlash')).click()`)
	page.MustWait(`()=>Boolean(document.querySelector('.tf-select')?.disabled && window.I18N?.['turboflash.start'])`)
	page.MustEval(`()=>turboTest.update({serial_browser_enabled:true,usb_browser_enabled:false,readonly:false})`)
	page.MustEval(`async()=>{
		const board=document.querySelector('.tf-board');
		const artwork=document.querySelector('.tf-art img');
		const canvas=document.createElement('canvas');
		canvas.width=64;
		canvas.height=64;
		const context=canvas.getContext('2d',{willReadFrequently:true});
		const assertArtwork=async name=>{
			await artwork.decode();
			const src=new URL(artwork.currentSrc);
			if(src.pathname!=='/img/turboflash/'+name+'.webp' || !src.searchParams.has('v') || !artwork.naturalWidth) {
				throw Error('Incorrect versioned artwork for '+name);
			}
			context.clearRect(0,0,64,64);
			context.drawImage(artwork,0,0,64,64);
			const samples=context.getImageData(0,0,64,64).data;
			let clear=0, subject=0;
			for(let index=3;index<samples.length;index+=4) {
				if(samples[index]===0) clear++;
				if(samples[index]>220) subject++;
			}
			if(clear<200 || subject<200) throw Error('Missing transparent background or board in '+name);
		};
		const select=id=>{
			board.value=id;
			board.dispatchEvent(new Event('change'));
		};
		if(board.value!=='' || !document.querySelector('.tf-browse').disabled || !document.querySelector('.tf-select').disabled) {
			throw Error('The board picker should start empty');
		}
		await assertArtwork('logo');
		for(const profile of AuraTurboFlash.profiles){
			select(profile.id);
			await assertArtwork(profile.artwork);
		}
		select('');
		await assertArtwork('logo');
		select('uno');
		await assertArtwork('uno');
	}`)
	page.MustWait(`()=>!document.querySelector('.tf-select').disabled`)
	page.MustEval(`()=>{
		const files=new DataTransfer();
		files.items.add(new File([':020000000709EE\n:00000001FF'],'fixture.hex'));
		const picker=document.querySelector('.tf-files');
		picker.files=files.files;
		picker.dispatchEvent(new Event('change'));
	}`)
	page.MustWait(`()=>!document.querySelector('.tf-plan').hidden`)
	page.MustElement(".tf-select").MustClick()
	page.MustWait(`()=>!document.querySelector('.tf-start').disabled`)
	if !page.MustEval(`()=>turboTest.picks===1 && turboTest.board.port.opens===0 && document.querySelector('.tf-plan li').textContent==='0x0 – 0x7F'`).Bool() {
		t.Fatal("the chooser touched hardware or the preview did not show the actual erase page")
	}
	page.MustElement(".tf-start").MustClick()
	page.MustWait(`()=>document.querySelector('.tf-status').textContent===fixtureWords['turboflash.result.ok']`)
	if !page.MustEval(`()=>turboTest.board.bytes[0]===7 && turboTest.board.bytes[1]===9 && turboTest.board.port.closes===1`).Bool() {
		t.Fatal("firmware bytes were not verified and the serial port released")
	}
	page.MustEval(`()=>{
		turboTest.board = turboTest.unoDevice({onWrite:()=>turboTest.update({serial_browser_enabled:false})});
	}`)
	page.MustElement(".tf-select").MustClick()
	page.MustWait(`()=>!document.querySelector('.tf-start').disabled`)
	page.MustElement(".tf-start").MustClick()
	page.MustWait(`()=>document.querySelector('.tf-status').textContent===fixtureWords['turboflash.result.interrupted']`)
	if !page.MustEval(`()=>turboTest.board.writes===1 && turboTest.board.port.closes===1`).Bool() {
		t.Fatal("live revocation did not stop the job and release the serial port")
	}
	page.MustEval(`()=>turboTest.update({readonly:true})`)
	page.MustWait(`()=>document.querySelector('.tf-select').disabled && document.querySelector('.tf-start').disabled`)
	for _, theme := range []string{"standard", "fruity"} {
		page.MustEval(`theme=>{
			auditTest.state.bootstrap.settings['appearance.theme']=theme;
			auditTest.applyDesktopSettings();
		}`, theme)
		page.MustSetViewport(420, 740, 1, false)
		page.MustEval(`()=>auditTest.refreshSpacesForViewport()`)
		if !page.MustEval(`()=>{
			const app=document.querySelector('.tf');
			const body=app.querySelector('.tf-body').getBoundingClientRect();
			const action=app.querySelector('.tf-start').getBoundingClientRect();
			const transport=app.querySelector('.tf-transport').getBoundingClientRect();
			const fields=app.querySelector('.tf-fields').getBoundingClientRect();
			const image=app.querySelector('.tf-art img').getBoundingClientRect();
			const slot=app.querySelector('.tf-art').getBoundingClientRect();
			return app.clientWidth>0 && app.scrollWidth<=app.clientWidth+1 &&
				image.width>0 && image.left>=slot.left && image.right<=slot.right && image.bottom<=slot.bottom+1 &&
				image.top>=body.top && image.bottom<=body.bottom+1 &&
				transport.bottom<=fields.top+1 &&
				action.height>0 && action.bottom<=Math.min(app.getBoundingClientRect().bottom, innerHeight)+1;
		}`).Bool() {
			t.Fatalf("TurboFlash or its action bar overflows the compact %s window", theme)
		}
		if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" {
			if err := os.WriteFile(filepath.Join(dir, "turboflash-"+theme+".png"), page.MustScreenshot(), 0o644); err != nil {
				t.Fatal(err)
			}
		}
	}
	if !page.MustEval(`()=>!fixtureErrors.some(s=>/turboflash|TurboFlash|navigator\.serial/.test(s))`).Bool() {
		t.Fatal(page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str())
	}
}
