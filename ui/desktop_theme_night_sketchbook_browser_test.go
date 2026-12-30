package ui

import (
	"testing"
	"time"

	"github.com/go-rod/rod/lib/launcher"
	"github.com/go-rod/rod/lib/proto"
	"github.com/ysmood/gson"
)

// Electronic Dreams, "the night sketchbook": the living drawing board behind the shell and the pencil work around the
// windows. The DOM-free plan is checked in scripts/test-ui-regressions.mjs.

// With reduced motion the board draws once and again only on demand: no animation loop of its own. The hook draws the
// still on software WebGL as well, so the shaders are compiled on machines without a graphics card.
func TestDesktopExperienceSketchbookSceneStaticBrowser(t *testing.T) {
	s := newThemeSweepSessionWithBrowser(t, "reduce", func(l *launcher.Launcher) { l.Delete("disable-gpu").Set("enable-unsafe-swiftshader") })
	s.page.MustSetViewport(1280, 720, 1, false)
	s.eval(t, `()=>{window.__auraDreamsSoftwareGL=true;}`)
	s.store.set(map[string]string{"appearance.theme": "electronic_dreams", "appearance.wallpaper": "electronic_dreams", "windows.animations": "true"})
	s.pushSettings(t)
	s.waitFor(t, "still sketchbook", 90*time.Second, `()=>{const f=window.AuraDesktopThemeFx?.inspect();return f?.activeId==='electronic_dreams' && !f.motion && (f.renderer==='poster' || (f.scene?.ready && f.scene.frames>0));}`)
	if s.eval(t, `()=>AuraDesktopThemeFx.inspect().renderer`).Value.Str() == "poster" {
		t.Skip("this browser offers no WebGL2")
	}
	s.settle(t)
	if got := s.eval(t, `async()=>{const before=AuraDesktopThemeFx.inspect().scene.frames;await new Promise(r=>setTimeout(r,600));return AuraDesktopThemeFx.inspect().scene.frames-before;}`).Value.Int(); got != 0 {
		t.Fatalf("the still sketchbook drew %d frames in 600 ms", got)
	}
	if got := s.eval(t, `()=>{const hosts=document.querySelectorAll('.vd-fx-dreams-scene'),style=getComputedStyle(hosts[0]);return [hosts.length,style.zIndex,style.pointerEvents,document.querySelectorAll('.vd-fx-dreams-canvas,.vd-fx-dreams-marker').length].join();}`).Value.Str(); got != "1,-1,none,0" {
		t.Fatalf("the still needs one inert host behind the shell and no pencil layer: %s", got)
	}
	// An explicit change (here the hour) draws one picture and dims the shell for the night.
	before := s.eval(t, `()=>{window.nightAt=hour=>{AuraDesktopThemeFx.command('dreams.time',{hour});return Number(document.body.style.getPropertyValue('--vd-theme-dreams-night'));};return AuraDesktopThemeFx.inspect().scene.frames;}`).Value.Int()
	if noon := s.eval(t, `()=>nightAt(12)`).Value.Num(); noon > .1 {
		t.Fatalf("it is night at noon: %v", noon)
	}
	s.waitFor(t, "one picture for the new hour", 30*time.Second, `n=>AuraDesktopThemeFx.inspect().scene.frames===n+1`, before)
	if night := s.eval(t, `()=>nightAt(23)`).Value.Num(); night < .95 {
		t.Fatalf("it is not dark at 23:00: %v", night)
	}
	s.waitFor(t, "one picture for the night", 30*time.Second, `n=>AuraDesktopThemeFx.inspect().scene.frames===n+2`, before)
	if got := s.eval(t, `()=>JSON.stringify([fixtureErrors,AuraDesktopThemeFx.inspect().error])`).Value.Str(); got != `[[],""]` {
		t.Fatal(got)
	}
}

// The machine lives: it draws frames, answers a press, rings for a new notice and stands still on a hidden page.
func TestDesktopExperienceSketchbookSceneLivesBrowser(t *testing.T) {
	s := newThemeSweepSessionWithBrowser(t, "no-preference", func(l *launcher.Launcher) { l.Delete("disable-gpu").Set("enable-unsafe-swiftshader") })
	s.page.MustSetViewport(1280, 720, 1, false)
	s.eval(t, `()=>{window.__auraDreamsSoftwareGL=true;}`)
	s.store.set(map[string]string{"appearance.theme": "electronic_dreams", "appearance.wallpaper": "electronic_dreams", "windows.animations": "true"})
	s.pushSettings(t)
	s.waitFor(t, "living sketchbook", 90*time.Second, `()=>{const f=window.AuraDesktopThemeFx?.inspect();return f?.activeId==='electronic_dreams' && f.motion && (f.renderer==='poster' || (f.scene?.ready && f.scene.frames>2));}`)
	if s.eval(t, `()=>AuraDesktopThemeFx.inspect().renderer`).Value.Str() == "poster" {
		t.Skip("this browser offers no WebGL2")
	}
	s.eval(t, `()=>{AuraDesktopThemeFx.command('dreams.opening',{k:1});}`)
	// The light bulb flower switches the current off and on again when it is pressed.
	s.eval(t, `()=>{window.current=()=>AuraDesktopThemeFx.inspect().scene.machine;window.pressBulb=()=>{const f=AuraDesktopThemeFx.inspect().scene,bulb=f.machine.spots.find(s=>s.id==='bulb');AuraDesktopThemeFx.command('dreams.press',{x:bulb.x*f.unit,y:bulb.y*f.unit});};}`)
	// The fixture has no live connection, so every wait sets the state it needs on the connection dot.
	s.eval(t, `()=>{window.connection=state=>{document.getElementById('vd-ws-state').dataset.state=state;return true;};}`)
	s.waitFor(t, "current flowing", 15*time.Second, `()=>connection('online') && current().on && current().power===1`)
	s.waitFor(t, "current cut while the connection is lost", 15*time.Second, `()=>connection('offline') && current().on && current().power===0`)
	s.waitFor(t, "current back with the connection", 15*time.Second, `()=>connection('online') && current().power===1`)
	s.eval(t, `()=>pressBulb()`)
	s.waitFor(t, "current switched off", 15*time.Second, `()=>connection('online') && !current().on && current().power===0`)
	s.eval(t, `()=>pressBulb()`)
	s.waitFor(t, "current switched on", 15*time.Second, `()=>connection('online') && current().on && current().power===1`)
	if got := s.eval(t, `async()=>{const before=AuraDesktopThemeFx.inspect().scene.frames;Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'));await new Promise(r=>setTimeout(r,100));const still=AuraDesktopThemeFx.inspect();await new Promise(r=>setTimeout(r,400));const after=AuraDesktopThemeFx.inspect();delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));return [before>0,after.paused,after.rafPending,after.scene.frames-still.scene.frames].join();}`).Value.Str(); got != "true,true,false,0" {
		t.Fatalf("the hidden page kept drawing: %s", got)
	}
	s.waitFor(t, "the machine goes on after the page came back", 15*time.Second, `()=>{const f=AuraDesktopThemeFx.inspect();window.livesFrom??=f.scene.frames;return !f.paused && f.scene.frames>livesFrom+2;}`)
	if got := s.eval(t, `()=>JSON.stringify([fixtureErrors,AuraDesktopThemeFx.inspect().error])`).Value.Str(); got != `[[],""]` {
		t.Fatal(got)
	}
}

// Construction lines, measures, eraser and doodles: always beside the windows, never over one, and the loop of the pencil
// layer ends with the last mark.
func TestDesktopExperienceSketchbookMarksBrowser(t *testing.T) {
	s := newThemeSweepSession(t, "no-preference")
	s.page.MustSetViewport(1920, 1080, 1, false)
	s.store.set(map[string]string{"appearance.theme": "electronic_dreams", "appearance.wallpaper": "midnight", "windows.animations": "true"})
	s.pushSettings(t)
	s.waitFor(t, "theme without its wallpaper", 30*time.Second, `()=>{const f=window.AuraDesktopThemeFx?.inspect();return f?.activeId==='electronic_dreams' && f.motion && f.renderer==='none' && !document.querySelector('.vd-fx-dreams-scene');}`)
	idle := func(what string) {
		t.Helper()
		s.waitFor(t, what, 15*time.Second, `()=>{const f=AuraDesktopThemeFx.inspect();return f.marks.length===0 && !f.measuring && !f.rafPending;}`)
	}
	// Painted pixels over the visible windows and everywhere else, read from the pencil canvas itself.
	s.eval(t, `()=>{window.pencil=()=>{const canvas=document.querySelector('.vd-fx-dreams-canvas'),k=canvas.width/canvas.getBoundingClientRect().width,data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
		const rects=[...document.querySelectorAll('.vd-window')].filter(w=>w.style.display!=='none').map(w=>w.getBoundingClientRect());let over=0,beside=0;
		for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++)if(data[(y*canvas.width+x)*4+3]){const px=(x+.5)/k,py=(y+.5)/k;if(rects.some(r=>px>r.left&&px<r.right&&py>r.top&&py<r.bottom))over++;else beside++;}
		return {over,beside};};
		// Follows one kind of mark from its first to its last frame and keeps the worst and the richest picture.
		window.watchPencil=async busy=>{const worst={over:0,beside:0,frames:0},end=performance.now()+6000;let seen=false;
			while(performance.now()<end){await new Promise(r=>requestAnimationFrame(()=>setTimeout(r)));const f=AuraDesktopThemeFx.inspect(),now=busy(f);if(!now){if(seen)break;continue;}seen=true;const p=pencil();worst.over=Math.max(worst.over,p.over);worst.beside=Math.max(worst.beside,p.beside);worst.frames++;}
			return worst;};}`)
	check := func(what string, got gson.JSON) {
		t.Helper()
		if got.Get("over").Int() != 0 || got.Get("beside").Int() < 200 {
			t.Fatalf("%s: the pencil must draw beside the windows and never over one: %s", what, got.String())
		}
	}

	s.openApps(t, "files", "calculator")
	s.waitFor(t, "construction lines of the new windows", 5*time.Second, `()=>AuraDesktopThemeFx.inspect().marksDrawn>5`)
	idle("construction lines to fade")
	s.eval(t, `()=>{for(const w of auditTest.state.windows.values()){Object.assign(w.element.style,w.appId==='files'?{left:'140px',top:'120px',width:'700px',height:'560px'}:{left:'620px',top:'300px',width:'380px',height:'480px'});}dispatchEvent(new CustomEvent('aurago:desktop-windows-refresh'));}`)

	// A window on the move carries its measures with it.
	var point struct{ X, Y float64 }
	s.evalInto(t, &point, `()=>{const w=[...auditTest.state.windows.values()].find(w=>w.appId==='calculator');auditTest.focusWindow(w.id);const r=w.element.querySelector('.vd-window-titlebar').getBoundingClientRect();return {X:r.left+70,Y:r.top+r.height/2};}`)
	if err := s.page.Mouse.MoveTo(proto.Point{X: point.X, Y: point.Y}); err != nil {
		t.Fatal(err)
	}
	if err := s.page.Mouse.Down(proto.InputMouseButtonLeft, 1); err != nil {
		t.Fatal(err)
	}
	if err := s.page.Mouse.MoveTo(proto.Point{X: point.X + 40, Y: point.Y + 20}); err != nil {
		t.Fatal(err)
	}
	s.waitFor(t, "measures at the moving window", 5*time.Second, `()=>AuraDesktopThemeFx.inspect().measuring`)
	time.Sleep(350 * time.Millisecond) // the measures fade in within 160 ms
	check("measures", s.eval(t, `()=>pencil()`).Value)
	if err := s.page.Mouse.Up(proto.InputMouseButtonLeft, 1); err != nil {
		t.Fatal(err)
	}
	idle("measures to fade")

	check("eraser", s.eval(t, `async()=>{const watched=watchPencil(f=>f.marks.includes('erase'));void auditTest.closeWindow([...auditTest.state.windows.values()].find(w=>w.appId==='calculator').id);return watched;}`).Value)
	idle("eraser to finish")

	// A touch on the bare desktop doodles only as a tap (released within 500 ms and 8 px, not cancelled); a pan does not.
	touch := s.eval(t, `()=>{const el=document.elementFromPoint(1200,500);let id=0;const fire=(type,x)=>el.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerType:'touch',pointerId:id,isPrimary:true,button:0,clientX:x,clientY:500}));
		const count=()=>AuraDesktopThemeFx.inspect().marks.length;
		id=7;fire('pointerdown',1200);fire('pointermove',1240);fire('pointercancel',1240);const afterPan=count();
		id=8;fire('pointerdown',1200);fire('pointermove',1240);fire('pointerup',1240);const afterDrag=count();
		id=9;fire('pointerdown',1200);const afterDown=count();fire('pointerup',1202);
		return {target:el.className||el.tagName,afterPan,afterDrag,afterDown,afterTap:count()};}`).Value
	if touch.Get("afterPan").Int() != 0 || touch.Get("afterDrag").Int() != 0 || touch.Get("afterDown").Int() != 0 || touch.Get("afterTap").Int() != 1 {
		t.Fatalf("a doodle must appear on the release of a tap only: %s", touch.String())
	}
	// A hidden page drops the running marks at once.
	if got := s.eval(t, `()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'));const f=AuraDesktopThemeFx.inspect(),p=pencil();delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));return [f.paused,f.rafPending,f.marks.length,p.beside].join();}`).Value.Str(); got != "true,false,0,0" {
		t.Fatalf("the hidden page kept its pencil marks: %s", got)
	}
	idle("quiet sheet")
	if got := s.eval(t, `()=>JSON.stringify([fixtureErrors,AuraDesktopThemeFx.inspect().error])`).Value.Str(); got != `[[],""]` {
		t.Fatal(got)
	}
}
