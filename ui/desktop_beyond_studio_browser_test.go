package ui

import (
	"testing"
	"time"

	"github.com/go-rod/rod/lib/proto"
)

// Keep the late-show camera independent from the model and cast endpoints.
func TestDesktopBeyondStudioBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	b := newBeyondBrowser(t, 1366, 860)
	p := b.page
	b.fx.with(func(f *beyondBrowserFixtures) { f.turns, f.gated = 2, true })
	if err := (proto.EmulationSetEmulatedMedia{Features: []*proto.EmulationMediaFeature{{Name: "prefers-reduced-motion", Value: "no-preference"}}}).Call(p); err != nil {
		t.Fatal(err)
	}
	p.MustEval(`()=>{window.SYSTEM_LANG='de'; document.documentElement.lang='de';}`)
	b.open()
	b.wait(20*time.Second, "the new programme poster", `()=>{const img=document.querySelector('.by-poster-stuhkreis img');
		return img?.naturalWidth>500 && img.src.endsWith('/scenes/studio-poster.webp') &&
			!performance.getEntriesByType('resource').some(r=>r.name.endsWith('/scenes/studio.webp'));}`)
	p.MustEval(`()=>{Beyond.POLL_MS=125;const Native=window.Audio;window.studioSound=[];
		window.Audio=function(){const audio=new Native();studioSound.push(audio);return audio;};}`)
	b.card("Stuhlkreis")
	b.wait(20*time.Second, "the complete studio and cast", `()=>document.querySelector('.by-wait')?.hidden &&
		document.querySelectorAll('.by-seat').length===4&&
		document.querySelector('.by-director').getAttribute('aria-pressed')==='true'&&
		document.querySelector('.by-film').clientWidth>550&&
		['studio','studio-table','guests-a','guests-b','guests-c','speaking-a','speaking-b','speaking-c'].every(id=>performance.getEntriesByType('resource').some(r=>r.name.endsWith('/scenes/'+id+'.webp')))`)
	b.shot("studio")
	b.click(".by-seat[data-seat='2']")
	b.wait(5*time.Second, "manual close-up", `()=>document.querySelector('.by-director').getAttribute('aria-pressed')==='false'`)
	b.click(".by-director")
	p.MustElement(".by-ep-start").MustClick()
	b.fx.release(1)
	b.wait(10*time.Second, "studio atmosphere and music while thinking", `()=>document.querySelector('.by-screen')?.dataset.phase==='thinking' &&
		studioSound.filter(s=>s.loop&&!s.paused&&s.currentTime>0).length===3 &&
		studioSound.some(s=>s.loop&&s.src.endsWith('/studio.ogg')&&s.volume>0)`)
	b.fx.release(1)
	b.wait(10*time.Second, "close-up, reply and broadcast caption", `()=>document.querySelector('.by-screen')?.dataset.phase==='speaking'&&
		document.querySelector('.by-screen').dataset.seat==='0'&&document.querySelector('.by-caption:not([hidden]) b')?.textContent===document.querySelector('.by-seat.is-active .by-seat-name').textContent&&
		document.querySelector('.by-seat.is-addressed')?.dataset.seat==='1'&&document.querySelector('.by-msg-text')?.textContent.length>=22`)
	b.shot("on-air")
	b.click(".by-mix summary")
	p.MustEval(`()=>{const s=document.querySelector('.by-mix input');s.value=0;s.dispatchEvent(new Event('input'));}`)
	b.wait(5*time.Second, "ambience fader leaves music alone", `()=>studioSound.filter(s=>s.loop&&s.volume>0).length===1 &&
		studioSound.some(s=>s.src.endsWith('/studio.ogg')&&s.volume>0)`)
	p.MustEval(`()=>{const s=document.querySelector('.by-mix input[data-channel="music"]');s.value=0;s.dispatchEvent(new Event('input'));}`)
	b.wait(5*time.Second, "mute music independently", `()=>studioSound.filter(s=>s.loop).every(s=>s.volume===0)`)
	b.click(".by-mix summary")
	p.MustSetViewport(390, 844, 1, true)
	p.MustEval(`()=>{const a=auditTest;a.refreshSpacesForViewport();a.applyWindowSnap(a.state.windows.get(a.state.activeWindowId).element,'maximize');}`)
	b.wait(10*time.Second, "the portrait stage and readable transcript", `()=>{const c=document.querySelector('.by-film'),v=document.querySelector('.by-body');
		return c.clientWidth<=390 && c.clientWidth>200 && c.clientHeight>160 && v.scrollWidth<=v.clientWidth+1 &&
			document.querySelector('.by-chat').clientHeight>=90 && [...document.querySelectorAll('.by-seat')].every(s=>s.getBoundingClientRect().right<=390);}`)
	b.shot("studio-portrait")
	b.click(".by-ep-start")
	b.wait(10*time.Second, "stop releases the sound and close-up", `()=>studioSound.every(s=>s.paused&&!s.hasAttribute('src')) &&
		document.querySelector('.by-screen').dataset.phase==='overview'&&
		document.querySelector('.by-ep-start').textContent==='Start'&&document.querySelector('.by-msg-text').textContent.length>300`)
	b.click(".by-ep-start")
	b.fx.release(1)
	b.wait(10*time.Second, "start after stop obtains another single-use cast", `()=>document.querySelector('.by-screen')?.dataset.phase==='thinking' &&
		document.querySelectorAll('.by-msg').length===0`)
	if got := b.fx.castTotal(); got != 2 {
		t.Fatalf("expected exactly two casts, got %d", got)
	}
	b.click(".by-header .by-btn-ghost")
	b.wait(10*time.Second, "closing the studio releases audio", `()=>!document.querySelector('.by-film')&&studioSound.every(s=>s.paused&&!s.hasAttribute('src'))`)
	b.check("late show and portrait layout")
}
