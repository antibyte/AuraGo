package ui

import (
	"testing"
	"time"

	"github.com/go-rod/rod/lib/launcher"
)

// Giger, "the dock": the living hall with the white glider and the capsule around the windows. Light, hoses and mesh are
// checked without a browser in scripts/test-ui-regressions.mjs.

func newGigerDockSession(t *testing.T, motion string) *themeSweepSession {
	t.Helper()
	// The hook draws the dock on software WebGL as well, so the shaders are compiled on machines without a graphics card.
	s := newThemeSweepSessionWithBrowser(t, motion, func(l *launcher.Launcher) { l.Delete("disable-gpu").Set("enable-unsafe-swiftshader") })
	s.page.MustSetViewport(800, 500, 1, false)
	s.eval(t, `()=>{window.__auraGigerSoftwareGL=true;window.dock=()=>AuraDesktopThemeFx.inspect().scene;}`)
	s.store.set(map[string]string{"appearance.theme": "giger", "appearance.wallpaper": "giger", "windows.animations": "true"})
	s.pushSettings(t)
	s.waitFor(t, "the dock", 120*time.Second, `()=>{const f=window.AuraDesktopThemeFx?.inspect();return f?.activeId==='giger' && (f.renderer==='poster' || !!f.error || (f.scene?.ready && f.scene.frames>0));}`)
	if s.eval(t, `()=>AuraDesktopThemeFx.inspect().renderer`).Value.Str() == "poster" {
		t.Skip("this browser offers no WebGL2")
	}
	return s
}

func (s *themeSweepSession) gigerErrors(t *testing.T) {
	t.Helper()
	if got := s.eval(t, `()=>JSON.stringify([fixtureErrors,AuraDesktopThemeFx.inspect().error])`).Value.Str(); got != `[[],""]` {
		t.Fatal(got)
	}
}

// With reduced motion the dock draws once and again only on demand: no animation loop of its own.
func TestDesktopExperienceGigerDockStaticBrowser(t *testing.T) {
	s := newGigerDockSession(t, "reduce")
	s.settle(t)
	if got := s.eval(t, `async()=>{const before=dock().frames;await new Promise(r=>setTimeout(r,600));return [dock().frames-before,AuraDesktopThemeFx.inspect().rafPending].join();}`).Value.Str(); got != "0,false" {
		t.Fatalf("the still dock went on drawing: %s", got)
	}
	if got := s.eval(t, `()=>{const hosts=document.querySelectorAll('.vd-fx-giger-scene'),style=getComputedStyle(hosts[0]);return [hosts.length,style.zIndex,style.pointerEvents,AuraDesktopThemeFx.inspect().acts].join();}`).Value.Str(); got != "1,-1,none," {
		t.Fatalf("the still needs one inert host behind the shell and no window acts: %s", got)
	}
	// An explicit change (here the hour) draws one picture, and the picture shows the light of that hour.
	before := s.eval(t, `()=>dock().frames`).Value.Int()
	for i, hour := range []float64{16, 23} {
		s.eval(t, `hour=>{AuraDesktopThemeFx.command('giger.time',{hour});}`, hour)
		s.waitFor(t, "one picture for the new hour", 60*time.Second, `(n,hour)=>dock().frames===n && dock().hour===hour`, before+i+1, hour)
	}
	light := `async hour=>{AuraDesktopThemeFx.command('giger.time',{hour});const url=AuraDesktopThemeFx.command('giger.capture',{type:'image/png'}),image=new Image();image.src=url;await image.decode();
		const c=document.createElement('canvas').getContext('2d',{willReadFrequently:true});c.canvas.width=80;c.canvas.height=50;c.drawImage(image,0,0,80,50);
		const d=c.getImageData(0,0,80,50).data,sum=[0,0,0];let spread=0;for(let i=0;i<d.length;i+=4){for(let k=0;k<3;k++)sum[k]+=d[i+k]/4000;spread=Math.max(spread,d[i]);}return [sum[0]/sum[2],spread];}`
	day, night := s.eval(t, light, 16).Value.Arr(), s.eval(t, light, 23).Value.Arr()
	if day[0].Num() <= night[0].Num()+.05 || day[1].Num() < 120 {
		t.Fatalf("the afternoon must be warmer than the night and the picture not black: day %v, night %v", day, night)
	}
	s.gigerErrors(t)
}

// The dock lives: it draws frames, glider and water answer a press, the glider leans towards the pointer and a hidden page
// stands still.
func TestDesktopExperienceGigerDockLivesBrowser(t *testing.T) {
	s := newGigerDockSession(t, "no-preference")
	s.eval(t, `()=>{AuraDesktopThemeFx.command('giger.quality',{level:2});}`)
	s.waitFor(t, "a running dock", 60*time.Second, `()=>dock().frames>2`)
	if got := s.eval(t, `()=>[[.62,.5],[.62,.93],[.3,.1]].map(([x,y])=>AuraDesktopThemeFx.command('giger.poke',{x:x*innerWidth,y:y*innerHeight})).join()`).Value.Str(); got != "craft,floor,wall" {
		t.Fatalf("glider, water and wall must answer a press: %s", got)
	}
	if got := s.eval(t, `()=>dock().flare`).Value.Num(); got <= 0 {
		t.Fatal("the gills must flare after a press on the glider")
	}
	s.eval(t, `()=>{window.nudge=setInterval(()=>document.dispatchEvent(new PointerEvent('pointermove',{clientX:innerWidth-4,clientY:innerHeight/2,pointerType:'mouse',bubbles:true})),60);}`)
	s.waitFor(t, "the glider to lean towards the pointer and the lamp to light", 60*time.Second, `()=>dock().tilt[0]>.15 && dock().lamp>.2`)
	s.eval(t, `()=>{clearInterval(nudge);}`)
	if got := s.eval(t, `async()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'));await new Promise(r=>setTimeout(r,100));const still=dock().frames;await new Promise(r=>setTimeout(r,500));const after=AuraDesktopThemeFx.inspect();delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));return [after.paused,after.rafPending,after.scene.frames-still].join();}`).Value.Str(); got != "true,false,0" {
		t.Fatalf("the hidden page kept drawing: %s", got)
	}
	s.waitFor(t, "the dock to go on after the page came back", 60*time.Second, `()=>{const f=AuraDesktopThemeFx.inspect();window.livesFrom??=f.scene.frames;return !f.paused && f.scene.frames>livesFrom+2;}`)
	s.gigerErrors(t)
}

// Every act closes or opens the capsule, names itself to the skin, never takes a click and clears the layer.
func TestDesktopExperienceGigerDockActsBrowser(t *testing.T) {
	s := newThemeSweepSession(t, "no-preference")
	s.page.MustSetViewport(1600, 900, 1, false)
	s.store.set(map[string]string{"appearance.theme": "giger", "appearance.wallpaper": "midnight", "windows.animations": "true"})
	s.pushSettings(t)
	s.waitFor(t, "theme without its wallpaper", 30*time.Second, `()=>{const f=window.AuraDesktopThemeFx?.inspect();return f?.activeId==='giger' && f.motion && f.renderer==='none' && !document.querySelector('.vd-fx-giger-scene') && f.acts.loaded;}`)
	idle := func(what string) {
		t.Helper()
		s.waitFor(t, what, 15*time.Second, `()=>AuraDesktopThemeFx.inspect().acts.live===0 && !document.querySelector('.vd-theme-fx-layer').childElementCount && !document.querySelector('[data-giger-hull]')`)
	}
	s.openApps(t, "calculator")
	idle("the capsule to open")
	s.eval(t, `()=>{window.calc=[...auditTest.state.windows.values()].find(w=>w.appId==='calculator');window.act=run=>{const r=calc.element.getBoundingClientRect();run();const over=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
		return [calc.element.dataset.gigerHull,document.querySelectorAll('.vd-fx-giger-capsule').length,!over?.closest('.vd-theme-fx-layer')].join();};}`)
	for _, step := range []struct{ name, run, want string }{
		{"minimize", `()=>act(()=>auditTest.minimizeWindow(calc.id))`, "shut,1,true"},
		{"restore", `()=>act(()=>auditTest.focusWindow(calc.id))`, "part,1,true"},
		{"close", `()=>act(()=>void auditTest.closeWindow(calc.id))`, "shut,1,true"},
	} {
		if got := s.eval(t, step.run).Value.Str(); got != step.want {
			t.Fatalf("%s: %s, want %s", step.name, got, step.want)
		}
		idle(step.name + " to end")
	}
	s.waitFor(t, "the window to be gone", 5*time.Second, `()=>![...auditTest.state.windows.values()].some(w=>w.appId==='calculator')`)
	if got := s.eval(t, `()=>AuraDesktopThemeFx.inspect().acts.played.join()`).Value.Str(); got != "open,minimize,restore,close" {
		t.Fatalf("acts played: %s", got)
	}
	s.gigerErrors(t)
}
