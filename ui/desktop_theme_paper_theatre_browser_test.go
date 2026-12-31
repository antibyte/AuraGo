package ui

import (
	"testing"
	"time"

	"github.com/go-rod/rod/lib/launcher"
	"github.com/go-rod/rod/lib/proto"
)

// Crazy, "the paper theatre": the living stage behind the shell and what it does to the windows. The DOM-free figures are
// checked in scripts/test-ui-regressions.mjs.

// With reduced motion the stage draws once and again only on demand: no animation loop of its own. The hook draws the still
// on software WebGL as well, so the shaders are compiled on machines without a graphics card.
func TestDesktopExperiencePaperTheatreStaticBrowser(t *testing.T) {
	s := newThemeSweepSessionWithBrowser(t, "reduce", func(l *launcher.Launcher) { l.Delete("disable-gpu").Set("enable-unsafe-swiftshader") })
	s.page.MustSetViewport(1280, 720, 1, false)
	s.eval(t, `()=>{window.__auraCrazySoftwareGL=true;}`)
	s.store.set(map[string]string{"appearance.theme": "crazy", "appearance.wallpaper": "crazy", "windows.animations": "true"})
	s.pushSettings(t)
	s.waitFor(t, "still paper theatre", 90*time.Second, `()=>{const f=window.AuraDesktopThemeFx?.inspect();return f?.activeId==='crazy' && !f.motion && (f.renderer==='poster' || (f.scene?.ready && f.scene.frames>0));}`)
	if s.eval(t, `()=>AuraDesktopThemeFx.inspect().renderer`).Value.Str() == "poster" {
		t.Skip("this browser offers no WebGL2")
	}
	s.settle(t)
	if got := s.eval(t, `async()=>{const before=AuraDesktopThemeFx.inspect().scene.frames;await new Promise(r=>setTimeout(r,600));return AuraDesktopThemeFx.inspect().scene.frames-before;}`).Value.Int(); got != 0 {
		t.Fatalf("the still stage drew %d frames in 600 ms", got)
	}
	if got := s.eval(t, `()=>{const hosts=document.querySelectorAll('.vd-fx-crazy-scene'),style=getComputedStyle(hosts[0]);return [hosts.length,style.zIndex,style.pointerEvents,document.querySelectorAll('.vd-fx-crazy-act,.vd-fx-crazy-legs').length].join();}`).Value.Str(); got != "1,-1,none,0" {
		t.Fatalf("the still needs one inert host behind the shell and no window acts: %s", got)
	}
	// An explicit change (here the hour) draws one picture; the moon relieves the sun.
	before := s.eval(t, `()=>AuraDesktopThemeFx.inspect().scene.frames`).Value.Int()
	for i, want := range []struct {
		hour float64
		sky  string
	}{{12, "sun"}, {23, "moon"}} {
		s.eval(t, `hour=>{AuraDesktopThemeFx.command('crazy.time',{hour});}`, want.hour)
		s.waitFor(t, "one picture for the new hour", 30*time.Second, `(n,sky)=>{const f=AuraDesktopThemeFx.inspect().scene;return f.frames===n && f.sky===sky;}`, before+i+1, want.sky)
	}
	if got := s.eval(t, `()=>JSON.stringify([fixtureErrors,AuraDesktopThemeFx.inspect().error])`).Value.Str(); got != `[[],""]` {
		t.Fatal(got)
	}
}

// The stage lives: it draws frames, its figures answer a press, one thing walks for every window and a hidden page stands still.
func TestDesktopExperiencePaperTheatreLivesBrowser(t *testing.T) {
	s := newThemeSweepSessionWithBrowser(t, "no-preference", func(l *launcher.Launcher) { l.Delete("disable-gpu").Set("enable-unsafe-swiftshader") })
	s.page.MustSetViewport(1280, 720, 1, false)
	s.eval(t, `()=>{window.__auraCrazySoftwareGL=true;}`)
	s.store.set(map[string]string{"appearance.theme": "crazy", "appearance.wallpaper": "crazy", "windows.animations": "true"})
	s.pushSettings(t)
	s.waitFor(t, "living paper theatre", 90*time.Second, `()=>{const f=window.AuraDesktopThemeFx?.inspect();return f?.activeId==='crazy' && f.motion && (f.renderer==='poster' || (f.scene?.ready && f.scene.frames>2));}`)
	if s.eval(t, `()=>AuraDesktopThemeFx.inspect().renderer`).Value.Str() == "poster" {
		t.Skip("this browser offers no WebGL2")
	}
	s.eval(t, `()=>{AuraDesktopThemeFx.command('crazy.opening',{k:1});window.stage=()=>AuraDesktopThemeFx.inspect().scene;}`)
	// Who spins the sun gets a new backdrop.
	s.waitFor(t, "a sun that can be pressed", 15*time.Second, `()=>!!stage().boxes.sky`)
	backdrop := s.eval(t, `()=>stage().backdrop`).Value.Int()
	s.eval(t, `()=>{const f=stage(),b=f.boxes.sky;AuraDesktopThemeFx.command('crazy.press',{x:(b[0]+b[2]/2)*f.unit,y:(b[1]+b[3]/2)*f.unit});}`)
	s.waitFor(t, "the next backdrop", 15*time.Second, `n=>stage().backdrop===(n+1)%4`, backdrop)
	if got := s.eval(t, `()=>{const f=stage(),b=f.boxes.professor;return AuraDesktopThemeFx.command('crazy.press',{x:0,y:0})===''&&f.walkers;}`).Value.Int(); got != 3 {
		t.Fatalf("%d things on legs without a window, want 3", got)
	}
	s.openApps(t, "files", "calculator", "settings", "notes")
	s.waitFor(t, "one more thing on legs for the fourth window", 15*time.Second, `()=>stage().walkers===4`)
	if got := s.eval(t, `async()=>{const before=stage().frames;Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'));await new Promise(r=>setTimeout(r,100));const still=stage();await new Promise(r=>setTimeout(r,400));const after=AuraDesktopThemeFx.inspect();delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));return [before>0,after.paused,after.rafPending,after.scene.frames-still.frames].join();}`).Value.Str(); got != "true,true,false,0" {
		t.Fatalf("the hidden page kept drawing: %s", got)
	}
	s.waitFor(t, "the show goes on after the page came back", 15*time.Second, `()=>{const f=AuraDesktopThemeFx.inspect();window.livesFrom??=f.scene.frames;return !f.paused && f.scene.frames>livesFrom+2;}`)
	if got := s.eval(t, `()=>JSON.stringify([fixtureErrors,AuraDesktopThemeFx.inspect().error])`).Value.Str(); got != `[[],""]` {
		t.Fatal(got)
	}
}

// Foot, dentures, hand, tongue and chicken legs: every act names its end to the skin, never takes a click and clears the
// layer; after the last one nothing is left that could cost time.
func TestDesktopExperiencePaperTheatreActsBrowser(t *testing.T) {
	s := newThemeSweepSession(t, "no-preference")
	s.page.MustSetViewport(1920, 1080, 1, false)
	s.store.set(map[string]string{"appearance.theme": "crazy", "appearance.wallpaper": "midnight", "windows.animations": "true"})
	s.pushSettings(t)
	s.waitFor(t, "theme without its wallpaper", 30*time.Second, `()=>{const f=window.AuraDesktopThemeFx?.inspect();return f?.activeId==='crazy' && f.motion && f.renderer==='none' && !document.querySelector('.vd-fx-crazy-scene') && f.acts.loaded===10;}`)
	idle := func(what string) {
		t.Helper()
		s.waitFor(t, what, 15*time.Second, `()=>{const a=AuraDesktopThemeFx.inspect().acts;return a.live===0 && !a.legs && !document.querySelector('.vd-theme-fx-layer').childElementCount;}`)
	}
	open := func() {
		t.Helper()
		s.openApps(t, "calculator")
		idle("the hand that let the window down")
	}

	open()
	for _, kind := range []string{"stomp", "bite", "snatch"} {
		got := s.eval(t, `kind=>{AuraDesktopThemeFx.command('crazy.exit',{kind});const w=[...auditTest.state.windows.values()].find(w=>w.appId==='calculator'),r=w.element.getBoundingClientRect();
			void auditTest.closeWindow(w.id);const over=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
			return [w.element.dataset.crazyExit,AuraDesktopThemeFx.inspect().acts.live>0,!over?.closest('.vd-theme-fx-layer')].join();}`, kind).Value.Str()
		if got != kind+",true,true" {
			t.Fatalf("closing by %s: %s", kind, got)
		}
		s.waitFor(t, "the window to be gone", 5*time.Second, `()=>![...auditTest.state.windows.values()].some(w=>w.appId==='calculator')`)
		idle(kind + " to end")
		open()
	}

	// A minimised window goes down the throat and comes out again.
	s.eval(t, `()=>{const w=[...auditTest.state.windows.values()].find(w=>w.appId==='calculator');window.swallowed=w;auditTest.minimizeWindow(w.id);}`)
	s.waitFor(t, "the tongue", 3*time.Second, `()=>!!document.querySelector('.vd-fx-crazy-act[data-act="tongue"]')`)
	idle("the mouth to close")
	s.eval(t, `()=>{auditTest.focusWindow(swallowed.id);}`)
	idle("the window to be spat out")

	// A dragged window runs on legs, and only then.
	var point struct{ X, Y float64 }
	s.evalInto(t, &point, `()=>{Object.assign(swallowed.element.style,{left:'620px',top:'260px'});const r=swallowed.element.querySelector('.vd-window-titlebar').getBoundingClientRect();return {X:r.left+90,Y:r.top+r.height/2};}`)
	if err := s.page.Mouse.MoveTo(proto.Point{X: point.X, Y: point.Y}); err != nil {
		t.Fatal(err)
	}
	if err := s.page.Mouse.Down(proto.InputMouseButtonLeft, 1); err != nil {
		t.Fatal(err)
	}
	if err := s.page.Mouse.MoveTo(proto.Point{X: point.X + 60, Y: point.Y + 20}); err != nil {
		t.Fatal(err)
	}
	s.waitFor(t, "chicken legs under the moving window", 5*time.Second, `()=>AuraDesktopThemeFx.inspect().acts.legs && document.querySelectorAll('.vd-fx-crazy-legs [data-act="shank"]').length>=2`)
	if err := s.page.Mouse.Up(proto.InputMouseButtonLeft, 1); err != nil {
		t.Fatal(err)
	}
	idle("the legs to be pulled in")
	if got := s.eval(t, `()=>JSON.stringify([fixtureErrors,AuraDesktopThemeFx.inspect().error])`).Value.Str(); got != `[[],""]` {
		t.Fatal(got)
	}
}

// The page style must not paint an opened select dark on this light theme, and the last row of desktop icons ends above the
// upper lip of the taskbar, which stands higher than the box of the taskbar.
func TestDesktopExperiencePaperTheatreShellBrowser(t *testing.T) {
	s := newThemeSweepSession(t, "reduce")
	s.page.MustSetViewport(1280, 800, 1, false) // without the reserve this height would take one row more
	s.store.set(map[string]string{"appearance.theme": "crazy", "appearance.wallpaper": "midnight", "windows.animations": "false"})
	s.pushSettings(t)
	s.waitFor(t, "the Crazy theme", 30*time.Second, `()=>window.AuraDesktopThemeFx?.activeId()==='crazy'`)
	s.eval(t, `()=>{auditTest.state.desktopFiles=Array.from({length:14},(_,i)=>({name:'note-'+i+'.txt',path:'Desktop/note-'+i+'.txt',type:'file'}));auditTest.renderIcons();}`)
	s.settle(t)
	icons := s.eval(t, `()=>{const rects=[...document.querySelectorAll('.vd-icon')].map(i=>i.getBoundingClientRect()),lip=document.querySelector('.vd-taskbar').getBoundingClientRect().top-13;return {columns:new Set(rects.map(r=>Math.round(r.left))).size,low:rects.filter(r=>r.bottom>lip).length};}`).Value
	if icons.Get("columns").Int() < 2 || icons.Get("low").Int() != 0 {
		t.Fatalf("the first column must be full and end above the lip: %s", icons.String())
	}
	s.openApps(t, "calculator")
	if got := s.eval(t, `()=>{const select=document.querySelector('.vd-calc-mode-select'),light=value=>{const c=(value.match(/[\d.]+/g)||[]).map(Number);return c.length>=3&&(c[3]??1)>.9&&Math.min(c[0],c[1],c[2])>200;};
		select.focus();return [document.activeElement===select,light(getComputedStyle(select).backgroundColor),light(getComputedStyle(select.options[0]).backgroundColor),!light(getComputedStyle(select.options[0]).color)].join();}`).Value.Str(); got != "true,true,true,true" {
		t.Fatalf("a focused select and its list must keep the paper of the theme: %s", got)
	}
}
