package ui

import (
	"testing"
	"time"

	"aurago/internal/beyond"
	"github.com/go-rod/rod/lib/proto"
)

func TestDesktopBeyondPauseBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	b := newBeyondBrowser(t, 1280, 800)
	b.fx.with(func(f *beyondBrowserFixtures) { f.turns, f.gated = 2, true })
	p := b.page
	if err := (proto.EmulationSetEmulatedMedia{Features: []*proto.EmulationMediaFeature{{Name: "prefers-reduced-motion", Value: "no-preference"}}}).Call(p); err != nil {
		t.Fatal(err)
	}
	p.MustEval(`()=>{window.SYSTEM_LANG='de'; document.documentElement.lang='de';}`)
	b.open()
	p.MustEval(`()=>{Beyond.POLL_MS=100; const real=Beyond.net.run; window.offline=false;
		Beyond.net.run=(...args)=>window.offline?Promise.resolve({ok:false,status:503}):real(...args);}`)
	b.card("Stuhlkreis")
	b.wait(20*time.Second, "cast", `()=>document.querySelectorAll('.by-seat').length===4`)
	b.click(".by-ep-start")
	b.fx.release(2)
	b.wait(10*time.Second, "typing", `()=>document.querySelector('.by-msg-text')?.textContent.length>4`)
	p.MustElement(".by-pause").MustClick()
	b.wait(5*time.Second, "paused", `()=>document.querySelector('.by-pause.is-paused')?.textContent==='Fortsetzen'&&
		document.querySelector('.by-run-status').textContent==='Pausiert'`)
	if !p.MustEval(`async()=>{const line=document.querySelector('.by-msg-text'),text=line.textContent;
		await new Promise(resolve=>setTimeout(resolve,350)); return text.length>0&&text.length<300&&line.textContent===text;}`).Bool() {
		t.Fatal("typewriter advanced during pause")
	}
	b.shot("paused-studio")
	b.click(".by-pause")
	b.wait(5*time.Second, "continues typing", `()=>document.querySelector('.by-msg-text').textContent.length>45`)
	p.MustEval(`()=>window.offline=true`)
	b.wait(5*time.Second, "lost connection keeps stop", `()=>document.querySelector('.by-connection').textContent.includes('wiederhergestellt')&&document.querySelector('.by-ep-start').textContent==='Stopp'`)
	p.MustEval(`()=>window.offline=false`)
	b.wait(5*time.Second, "reconnected once", `()=>!document.querySelector('.by-connection').textContent&&document.querySelectorAll('.by-msg').length===1`)
	p.MustEval(`()=>{const pause=Beyond.net.pause; Beyond.net.pause=async(...args)=>{
		Beyond.net.pause=pause;await pause(...args);return {ok:false,status:0};
	};}`)
	b.click(".by-pause")
	b.wait(5*time.Second, "recover missing pause reply before close", `()=>!!document.querySelector('.by-pause.is-paused')&&Beyond.store.saved().length===1`)
	id := b.fx.lastRun(beyond.KindStuhkreis)
	b.reopen()
	b.wait(5*time.Second, "saved link", `()=>document.querySelector('.by-reopen')?.textContent.includes('Stuhlkreis')`)
	b.shot("paused-programme")
	b.click(".by-reopen")
	b.wait(10*time.Second, "restored cast and transcript", `()=>document.querySelectorAll('.by-seat').length===4&&
		document.querySelectorAll('.by-msg').length===1&&!!document.querySelector('.by-pause.is-paused')`)
	if b.fx.castTotal() != 1 || b.fx.hasStop(id) {
		t.Fatal("replaced or stopped the paused discussion")
	}
	b.click(".by-pause")
	b.fx.release(2)
	b.wait(10*time.Second, "next contribution from same run", `()=>document.querySelectorAll('.by-msg').length===2`)
	b.click(".by-ep-start")
	b.click(".by-header .by-btn-ghost")
	b.wait(5*time.Second, "active bookmark removed", `()=>!!document.querySelector('.by-home')&&!document.querySelector('.by-reopen')`)
	p.MustSetViewport(390, 844, 1, true)
	p.MustEval(`()=>{const a=auditTest;a.refreshSpacesForViewport();a.applyWindowSnap(a.state.windows.get(a.state.activeWindowId).element,'maximize');}`)
	b.shot("home-portrait")
	b.card("Robinson")
	b.click(".by-robinson .by-btn-primary")
	b.wait(10*time.Second, "island", `()=>document.querySelector('.by-hud')?.hidden===false`)
	b.fx.release(2)
	b.wait(10*time.Second, "log", `()=>document.querySelectorAll('.by-journal-item').length>0`)
	b.click(".by-pause")
	b.wait(5*time.Second, "paused island in portrait", `()=>{const body=document.querySelector('.by-body');
		return !!document.querySelector('.by-pause.is-paused')&&document.querySelector('.by-hud-steps button').disabled&&
			body.scrollWidth<=body.clientWidth+1&&document.querySelector('.by-pause').getBoundingClientRect().right<=390;}`)
	b.shot("paused-island")
	b.click(".by-header .by-btn-ghost")
	b.click(".by-reopen")
	b.wait(10*time.Second, "paused island restored", `()=>document.querySelectorAll('.by-journal-item').length>0&&!!document.querySelector('.by-pause.is-paused')`)
	b.click(".by-robinson .by-btn-primary")
	b.wait(10*time.Second, "Stop while paused", `()=>document.querySelector('.by-pause')?.hidden&&document.querySelector('.by-run-status').dataset.status==='stopped'`)
	b.click(".by-header .by-btn-ghost")
	b.wait(5*time.Second, "no paused island", `()=>!document.querySelector('.by-reopen')`)
	b.check("pause, recovery and stop")
}

func TestDesktopBeyondDelayedStartBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	b := newBeyondBrowser(t, 900, 620)
	p := b.page
	p.MustEval(`()=>{window.SYSTEM_LANG='de';document.documentElement.lang='de';}`)
	b.open()
	p.MustEval(`()=>{Beyond.net.startRobinson=()=>new Promise(resolve=>window.releaseStart=resolve);
		window.stopped=[];Beyond.net.stop=async(_,id)=>{stopped.push(id);return {ok:true}};}`)
	b.card("Robinson")
	b.click(".by-robinson .by-btn-primary")
	b.click(".by-header .by-btn-ghost")
	p.MustEval(`()=>releaseStart({ok:true,value:{run_id:'late'}})`)
	b.wait(5*time.Second, "late start stopped", `()=>stopped.join(',')==='late'&&!!document.querySelector('.by-home')`)
	b.check("late start")
}
