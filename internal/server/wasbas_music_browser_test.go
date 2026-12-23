package server

import (
	"log/slog"
	"os"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/launcher"
)

// Observe the final Web Audio signal, including any effects, without a microphone.
func installWasBasOutputMeter(page *rod.Page) {
	page.MustEvalOnNewDocument(`
    const originalConnect=AudioNode.prototype.connect;
    AudioNode.prototype.connect=function(destination,...args){
      const ctx=this.context;
      if(destination===ctx.destination&&!window.meter){
        const meter=window.meter=ctx.createAnalyser();
        originalConnect.call(this,meter);
        const samples=new Float32Array(meter.fftSize);
        window.peak=0;
        setInterval(()=>{
          meter.getFloatTimeDomainData(samples);
          for(const sample of samples) window.peak=Math.max(window.peak,Math.abs(sample));
        },25);
      }
      return originalConnect.call(this,destination,...args);
    };
  `)
}

// Exercise the actual gallery, asset picker, export and isolated offline player.
func TestWasBasMusicBrowser(t *testing.T) {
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
	installWasBasOutputMeter(page)
	page.MustEval(`()=>{
    const click=HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click=function(){
      if(!this.download||!this.href.startsWith("blob:"))return click.call(this);
      fetch(this.href).then(res=>res.text()).then(html=>window.exportHTML=html);
    };
    auditTest.openApp("wasbas");
  }`)
	click := func(name string) {
		t.Helper()
		wbnbClick(t, page, name, wbnbRoot+` [data-wb="`+name+`"]`)
	}
	for _, id := range []string{"velvetkeys", "nighttrain", "coppertide", "arcadefx", "voicelink"} {
		t.Log(id)
		wbnbClick(t, page, "open "+id, wbnbRoot+` [data-id="`+id+`"]`)
		wbnbWait(t, page, "preview "+id, `()=>document.querySelector('.wb-app').dataset.example===`+wbnbJS(id))
		if id == "coppertide" || id == "nighttrain" {
			click("run")
			wbnbWait(t, page, "start "+id, `()=>document.querySelector('.wb-app').dataset.runState==='running'`)
			live := page.MustElement(wbnbWin + ` .wb-runner-frame`).MustFrame()
			wbnbWait(t, live, "IDE output "+id, `()=>window.peak>0.001`)
			click("stop")
			wbnbWait(t, page, "stop "+id, `()=>document.querySelector('.wb-app').dataset.runState==='idle'`)
		}
		click("export")
		click("download")
		wbnbWait(t, page, "download "+id, `()=>!!window.exportHTML`)
		page.MustEval(`()=>{
      const frame=document.createElement('iframe');
      frame.id="demo";
      frame.style.cssText="position:fixed;inset:0;width:800px;height:510px;z-index:999999;background:black";
      frame.srcdoc=window.exportHTML;
      window.exportHTML="";
      document.body.appendChild(frame);
    }`)
		wbnbWait(t, page, "standalone frame", `()=>document.querySelector('#demo').contentDocument.querySelector('iframe')!==null`)
		player := page.MustElement("#demo").MustFrame()
		inner := player.MustElement("iframe")
		frame := inner.MustFrame()
		if err := rod.Try(func() {
			frame.Timeout(20 * time.Second).MustWait(`()=>!!document.querySelector('canvas.wb-canvas')`)
			if id == "arcadefx" || id == "voicelink" {
				frame.Timeout(10 * time.Second).MustWait(`()=>!!window.meter`)
				frame.MustEval(`id=>document.dispatchEvent(new KeyboardEvent('keydown',{key:id==='arcadefx'?'=':'1',code:id==='arcadefx'?'Equal':'Digit1',bubbles:true}))`, id)
			}
			frame.Timeout(12 * time.Second).MustWait(`()=>window.peak>0.001`)
		}); err != nil {
			t.Fatalf("%s produced no signal: %v player %s frame %s", id, err, player.MustEval(`()=>document.body.innerText.slice(0,500)`), frame.MustEval(`()=>[document.body.innerText.slice(0,300),window.peak,window.meter?.context.state]`))
		}
		if id == "velvetkeys" {
			if !frame.MustEval(`async()=>{
        const R=WasBasRuntime, rate=44100;
        const patches='sine triangle saw square noise piano epiano organ pluck bell mallet bass lead brass strings pad choir flute glass kick snare hat clap tom cymbal'.split(' ');
        const effects='delay reverb chorus flanger phaser autopan tremolo ring drive crush lowpass highpass'.split(' ');
        const ctx=new OfflineAudioContext(2,rate*3,rate);
        const bank=R.synthBank(ctx,ctx.destination);
        const channel=bank.channel(1);
        for (const fx of effects) channel.rack.set(fx,0.12,0);
        for(let i=0;i<patches.length;i++){
          channel.patch=R.synthDSP.patch(patches[i]);
          bank.note(1,60,90,0.5,0,i/10);
        }
        const buffer=await ctx.startRendering();
        bank.dispose();
        const pcm=buffer.getChannelData(0);
        return pcm.every(Number.isFinite)&&pcm.some(v=>Math.abs(v)>0.001);
      }`).Bool() {
				t.Fatal("synth patches and effect chain failed to render")
			}
		}
		if got := player.MustEval(`()=>document.getElementById("notice").textContent`).String(); got != "" {
			t.Fatalf("%s player error %s", id, got)
		}
		page.MustEval(`()=>document.getElementById("demo").remove()`)
	}
}
