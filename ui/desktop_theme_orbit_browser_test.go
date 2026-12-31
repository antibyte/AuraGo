package ui

import (
	"encoding/base64"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/launcher"
	"github.com/go-rod/rod/lib/proto"
)

// Browser tests of the Orbit theme: the live space scene behind the shell, its answers to clicks and what it must never
// do while the pointer moves or a window is dragged.
//
//	AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run '^TestDesktopOrbit(Browser|SoftwareFallbackBrowser|ReducedMotionBrowser|ContextLossBrowser|QualityLadderBrowser)$' -count=1 -timeout 15m
//
// Headless Chrome draws WebGL with SwiftShader, which the scene refuses unless window.__auraOrbitSoftwareGL is true, so
// the tests set that flag before the theme starts (the flag does nothing on a real GPU). Frames are slow on SwiftShader:
// the tests lock the smallest picture and wait for frame counters instead of timing. Frame rates on real graphics chips
// are measured by hand, see documentation/desktop-themes.md.

// newOrbitSession opens the fixture desktop at 1920x1080 in a headless browser that is allowed to use SwiftShader.
func newOrbitSession(t *testing.T, reducedMotion string, allowSoftwareGL bool) *themeSweepSession {
	t.Helper()
	s := newThemeSweepSessionWithBrowser(t, reducedMotion, func(l *launcher.Launcher) { l.Delete("disable-gpu").Set("enable-unsafe-swiftshader") })
	s.page.MustSetViewport(1920, 1080, 1, false)
	if allowSoftwareGL {
		s.eval(t, `()=>{window.__auraOrbitSoftwareGL=true;}`)
	}
	return s
}

// startOrbit selects the theme with its wallpaper, locks the quality level and waits until the scene has drawn.
func startOrbit(t *testing.T, s *themeSweepSession, animations bool, level int) {
	t.Helper()
	anim := "false"
	if animations {
		anim = "true"
	}
	s.store.set(map[string]string{"appearance.theme": "orbit", "appearance.wallpaper": "orbit", "windows.animations": anim})
	s.pushSettings(t)
	s.waitFor(t, "the orbit effect", 20*time.Second, `()=>AuraDesktopThemeFx.activeId()==='orbit'`)
	if !s.eval(t, `()=>!!AuraDesktopThemeFx.inspect().scene`).Value.Bool() {
		return // no graphics card: the poster is the wallpaper
	}
	s.eval(t, `(l)=>AuraDesktopThemeFx.command('orbit.quality',{level:l})`, level)
	s.waitFor(t, "the first frame of the orbit scene", 120*time.Second, `()=>{const s=AuraDesktopThemeFx.inspect().scene;return !!s && s.ready && s.frames>0;}`)
}

// orbitNeedsScene skips a test on machines whose browser has no WebGL2 at all.
func orbitNeedsScene(t *testing.T, s *themeSweepSession) {
	t.Helper()
	if s.eval(t, `()=>AuraDesktopThemeFx.inspect().renderer`).Value.Str() != "webgl2" {
		t.Skipf("the orbit scene needs WebGL2: %s", orbitJSON(t, s))
	}
}

func orbitJSON(t *testing.T, s *themeSweepSession) string {
	t.Helper()
	return s.eval(t, `()=>JSON.stringify(AuraDesktopThemeFx.inspect())`).Value.Str()
}

// orbitNoErrors fails on page errors, console errors and exceptions.
func orbitNoErrors(t *testing.T, s *themeSweepSession) {
	t.Helper()
	if got := s.eval(t, `()=>fixtureErrors`).Value.String(); got != "[]" {
		t.Errorf("page errors: %s", got)
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, line := range s.console {
		if (strings.HasPrefix(line, "error:") || strings.HasPrefix(line, "exception:")) && !strings.Contains(line, "ResizeObserver loop") {
			t.Errorf("console: %s", line)
		}
	}
}

const orbitFramesIn = `async(ms)=>{const n=()=>AuraDesktopThemeFx.inspect().scene.frames,before=n();await new Promise(r=>setTimeout(r,ms));return n()-before;}`

func TestDesktopOrbitBrowser(t *testing.T) {
	s := newOrbitSession(t, "no-preference", true)
	startOrbit(t, s, true, 3)
	orbitNeedsScene(t, s)
	s.waitFor(t, "the scene canvas to be visible", 15*time.Second, `()=>{const h=document.querySelector('.vd-fx-orbit-scene');return !!h && !!h.querySelector('canvas') && getComputedStyle(h).opacity==='1';}`)
	t.Log("scene:", orbitJSON(t, s))
	s.waitFor(t, "a running scene", 60*time.Second, `(n)=>AuraDesktopThemeFx.inspect().scene.frames>=n`, s.eval(t, `()=>AuraDesktopThemeFx.inspect().scene.frames`).Value.Int()+3)

	// 1. No surface of the shell blurs the scene behind it: the scene moves all the time, so a blur would be computed again
	// for every frame. This was a large part of the stutter of the first Orbit theme.
	s.openApps(t, "files", "calculator")
	s.eval(t, `()=>document.querySelector('.vd-start-button').click()`)
	s.waitFor(t, "the start menu", 5*time.Second, `()=>{const m=document.querySelector('.vd-start-menu');return !!m && getComputedStyle(m).display!=='none' && m.getBoundingClientRect().height>100;}`)
	if got := s.eval(t, `()=>[...document.querySelectorAll('.vd-window,.vd-window-titlebar,.vd-window-content,.vd-taskbar,.vd-widget,.vd-start-menu,.vd-start-menu-backdrop')].filter(e=>getComputedStyle(e).backdropFilter!=='none').map(e=>e.className)`).Value.String(); got != "[]" {
		t.Errorf("surfaces with a backdrop blur: %s", got)
	}
	s.eval(t, `()=>document.querySelector('.vd-start-button').click()`)

	// 2. Pointer travel and a window drag write nothing on the body: one custom property there restyles the whole desktop.
	s.eval(t, `()=>{window.orbitWrites=[];new MutationObserver(l=>l.forEach(m=>window.orbitWrites.push(m.attributeName))).observe(document.body,{attributes:true,attributeFilter:['style']});}`)
	grip := s.eval(t, `()=>{const w=[...auditTest.state.windows.values()].find(w=>w.appId==='calculator');Object.assign(w.element.style,{left:'700px',top:'300px'});const r=w.element.querySelector('.vd-window-titlebar').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};}`).Value
	x, y := grip.Get("x").Num(), grip.Get("y").Num()
	move := func(x, y float64) {
		t.Helper()
		if err := s.page.Mouse.MoveTo(proto.Point{X: x, Y: y}); err != nil {
			t.Fatal(err)
		}
		time.Sleep(16 * time.Millisecond)
	}
	for i := 0; i < 8; i++ {
		move(300+float64(i)*60, 900)
	}
	move(x, y)
	if err := s.page.Mouse.Down(proto.InputMouseButtonLeft, 1); err != nil {
		t.Fatal(err)
	}
	for i := 1; i <= 8; i++ {
		move(x+float64(i)*30, y+float64(i)*8)
	}
	if err := s.page.Mouse.Up(proto.InputMouseButtonLeft, 1); err != nil {
		t.Fatal(err)
	}
	if got := s.eval(t, `()=>window.orbitWrites`).Value.String(); got != "[]" {
		t.Errorf("moving the pointer and dragging a window wrote on the body: %s", got)
	}
	if left := s.eval(t, `()=>document.querySelector('.vd-window[data-app-id="calculator"]').getBoundingClientRect().left`).Value.Num(); left < 900 {
		t.Errorf("the calculator was not dragged, left is %.0f", left)
	}

	// 3. A window that covers the desktop puts the scene to rest, and it wakes up afterwards.
	s.eval(t, `()=>{const w=[...auditTest.state.windows.values()].find(w=>w.appId==='files');auditTest.toggleMaximizeWindow(w.id);}`)
	s.waitFor(t, "the resting scene behind a maximized window", 10*time.Second, `()=>AuraDesktopThemeFx.inspect().scene.covered===true`)
	if got := s.eval(t, orbitFramesIn, 900).Value.Int(); got != 0 {
		t.Errorf("the covered scene drew %d frames in 900 ms", got)
	}
	s.eval(t, `()=>{for(const w of [...auditTest.state.windows.values()])void auditTest.closeWindow(w.id);}`)
	s.waitFor(t, "the scene to run again", 10*time.Second, `()=>AuraDesktopThemeFx.inspect().scene.covered===false`)

	// 4. A click on the bare desktop signals. What it hits decides the picture and the size of the sound (a spy around
	// DesktopSounds.play records it, the sound system itself decides what is audible).
	s.eval(t, `()=>{window.orbitSounds=[];const sounds=window.DesktopSounds;if(!sounds)return;const play=sounds.play;sounds.play=function(...args){window.orbitSounds.push(args[0]+':'+(args[1]&&args[1].variant));return play.apply(this,args);};}`)
	for _, hit := range []struct {
		x, y       int
		kind, size string
	}{{1500, 400, "planet", "large"}, {300, 940, "rings", "medium"}, {420, 640, "sky", "small"}} {
		if got := s.eval(t, `(x,y)=>AuraDesktopThemeFx.command('orbit.ping',{x,y})`, hit.x, hit.y).Value.Str(); got != hit.kind {
			t.Errorf("a ping at %d,%d hit %q, want %q", hit.x, hit.y, got, hit.kind)
		}
		if got := s.eval(t, `()=>window.DesktopSounds?window.orbitSounds.at(-1):'none'`).Value.Str(); got != "none" && got != "orbit.ping:"+hit.size {
			t.Errorf("the ping on the %s played %q", hit.kind, got)
		}
	}
	pings := s.eval(t, `()=>AuraDesktopThemeFx.inspect().pings`).Value.Int()
	time.Sleep(400 * time.Millisecond) // longer than the interval between two pings
	s.page.Mouse.MustMoveTo(420, 700)
	s.page.Mouse.MustClick(proto.InputMouseButtonLeft)
	s.waitFor(t, "the ping of a real click", 5*time.Second, `(n)=>AuraDesktopThemeFx.inspect().pings===n+1`, pings)

	// 5. Without window animations the scene stays, as a still picture.
	s.store.set(map[string]string{"windows.animations": "false"})
	s.pushSettings(t)
	s.waitFor(t, "the still scene", 120*time.Second, `()=>{const f=AuraDesktopThemeFx.inspect();return f.motion===false && !!f.scene && f.scene.ready && f.scene.frames>0;}`)
	time.Sleep(600 * time.Millisecond) // the picture that follows the last change of the layout
	if got := s.eval(t, orbitFramesIn, 800).Value.Int(); got != 0 {
		t.Errorf("the still scene drew %d frames in 800 ms", got)
	}

	// 6. Another wallpaper has no scene, another theme leaves nothing behind.
	s.store.set(map[string]string{"appearance.wallpaper": "groupshoot", "windows.animations": "true"})
	s.pushSettings(t)
	s.waitFor(t, "the theme without its scene", 20*time.Second, `()=>{const f=AuraDesktopThemeFx.inspect();return f.activeId==='orbit' && f.wallpaper==='other' && !f.scene && !document.querySelector('.vd-fx-orbit-scene');}`)
	s.store.set(map[string]string{"appearance.theme": "standard"})
	s.pushSettings(t)
	s.waitFor(t, "the orbit effect to stop", 10*time.Second, `()=>AuraDesktopThemeFx.activeId()==='' && !document.querySelector('.vd-theme-fx-layer,.vd-fx-orbit-scene')`)
	orbitNoErrors(t, s)
}

// Reduced motion shows one still picture and runs no loop.
func TestDesktopOrbitReducedMotionBrowser(t *testing.T) {
	s := newOrbitSession(t, "reduce", true)
	startOrbit(t, s, true, 3)
	orbitNeedsScene(t, s)
	if s.eval(t, `()=>AuraDesktopThemeFx.inspect().motion`).Value.Bool() {
		t.Fatal("reduced motion did not reach the effect")
	}
	time.Sleep(400 * time.Millisecond) // the redraw after the quality command
	if got := s.eval(t, orbitFramesIn, 800).Value.Int(); got != 0 {
		t.Errorf("the still scene drew %d frames in 800 ms", got)
	}
	before := s.eval(t, `()=>AuraDesktopThemeFx.inspect().scene.frames`).Value.Int()
	s.eval(t, `()=>AuraDesktopThemeFx.command('orbit.freeze',{t:20})`)
	s.waitFor(t, "one new picture after a change of the clock", 30*time.Second, `(n)=>AuraDesktopThemeFx.inspect().scene.frames===n+1`, before)
	if got := s.eval(t, `()=>AuraDesktopThemeFx.command('orbit.ping',{x:900,y:300})`).Value; !got.Nil() {
		t.Errorf("a ping without motion returned %s", got.String())
	}
	orbitNoErrors(t, s)
}

// Without a graphics card the scene stays away and the poster wallpapers show, one for each orientation.
func TestDesktopOrbitSoftwareFallbackBrowser(t *testing.T) {
	// The default browser flags (no GPU) leave WebGL to the software path or to nothing at all.
	s := newThemeSweepSession(t, "no-preference")
	s.page.MustSetViewport(1920, 1080, 1, false)
	startOrbit(t, s, true, 3)
	if got := s.eval(t, `()=>AuraDesktopThemeFx.inspect().renderer`).Value.Str(); got == "webgl2" {
		t.Skipf("this machine gives headless Chrome a hardware GPU (%s)", orbitJSON(t, s))
	} else if got != "poster" {
		t.Fatalf("renderer %q, want poster: %s", got, orbitJSON(t, s))
	}
	if got := s.eval(t, `()=>document.querySelectorAll('.vd-fx-orbit-scene').length`).Value.Int(); got != 0 {
		t.Errorf("%d scene hosts without a scene", got)
	}
	for _, poster := range []struct {
		name          string
		width, height int
	}{{"orbit.webp", 1920, 1080}, {"orbit-portrait.webp", 1080, 1920}} {
		s.page.MustSetViewport(poster.width, poster.height, 1, false)
		s.waitFor(t, "the poster "+poster.name, 10*time.Second, `(name)=>getComputedStyle(document.body).backgroundImage.includes('/img/wallpapers/themes/'+name)`, poster.name)
		if got := s.eval(t, `async(name)=>{const i=new Image();i.src='/img/wallpapers/themes/'+name;await i.decode();return [i.naturalWidth,i.naturalHeight];}`, poster.name).Value; got.Get("0").Int() != poster.width || got.Get("1").Int() != poster.height {
			t.Errorf("the poster %s is %s", poster.name, got.String())
		}
	}
	orbitNoErrors(t, s)
}

// A lost WebGL context hides the scene, a restored one brings it back with new frames.
func TestDesktopOrbitContextLossBrowser(t *testing.T) {
	s := newOrbitSession(t, "no-preference", true)
	startOrbit(t, s, true, 3)
	orbitNeedsScene(t, s)
	// Resolves once the loss event is over: Chrome refuses restoreContext() inside it.
	if !s.eval(t, `async()=>{const c=document.querySelector('.vd-fx-orbit-scene canvas'),ext=c.getContext('webgl2').getExtension('WEBGL_lose_context');if(!ext)return false;const lost=new Promise(r=>c.addEventListener('webglcontextlost',r,{once:true}));ext.loseContext();await lost;await new Promise(r=>setTimeout(r,50));window.__orbitLose=ext;return true;}`).Value.Bool() {
		t.Skip("this browser has no WEBGL_lose_context")
	}
	if got := s.eval(t, `()=>({backend:AuraDesktopThemeFx.inspect().scene.backend,opacity:document.querySelector('.vd-fx-orbit-scene').style.opacity})`).Value; got.Get("backend").Str() != "lost" || got.Get("opacity").Str() != "0" {
		t.Errorf("after the loss: %s", got.String())
	}
	frames := s.eval(t, `()=>AuraDesktopThemeFx.inspect().scene.frames`).Value.Int()
	s.eval(t, `()=>window.__orbitLose.restoreContext()`)
	s.waitFor(t, "the restored scene", 120*time.Second, `(n)=>{const s=AuraDesktopThemeFx.inspect().scene;return s.backend==='webgl2' && s.ready && s.frames>n+2 && document.querySelector('.vd-fx-orbit-scene').style.opacity==='1';}`, frames)
	orbitNoErrors(t, s)
}

// Every quality level draws a smaller picture than the one before, and a slow graphics chip steps down by itself.
func TestDesktopOrbitQualityLadderBrowser(t *testing.T) {
	s := newOrbitSession(t, "no-preference", true)
	s.page.MustSetViewport(1280, 720, 1, false)
	startOrbit(t, s, true, 0)
	orbitNeedsScene(t, s)
	last := 1 << 30
	for level := 0; level < 4; level++ {
		got := s.eval(t, `(l)=>{AuraDesktopThemeFx.command('orbit.quality',{level:l});const s=AuraDesktopThemeFx.inspect().scene;return {quality:s.quality,width:s.canvas[0],real:document.querySelector('.vd-fx-orbit-scene canvas').width};}`, level).Value
		if got.Get("quality").Int() != level || got.Get("width").Int() >= last || got.Get("width").Int() != got.Get("real").Int() {
			t.Errorf("level %d: %s after a width of %d", level, got.String(), last)
		}
		last = got.Get("width").Int()
	}
	// Released at the top level, with every frame of the page held up for longer than the wanted pace allows.
	s.eval(t, `()=>{AuraDesktopThemeFx.command('orbit.quality',{level:null});const slow=()=>{const t=performance.now();while(performance.now()-t<55){}if(AuraDesktopThemeFx.inspect().scene.quality===0)requestAnimationFrame(slow);};requestAnimationFrame(slow);}`)
	s.waitFor(t, "the scene to step down on a slow page", 90*time.Second, `()=>AuraDesktopThemeFx.inspect().scene.quality>0`)
	orbitNoErrors(t, s)
}

// TestDesktopOrbitPosterBrowser renders the poster wallpapers for landscape and portrait: the still picture of the
// reduced-motion desktop, straight from the scene canvas without the shell. Needs ffmpeg and only runs on request:
//
//	AURAGO_RUN_BROWSER_SMOKE=1 AURAGO_ORBIT_POSTER=1 go test ./ui -run '^TestDesktopOrbitPosterBrowser$' -count=1 -timeout 15m
func TestDesktopOrbitPosterBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" || os.Getenv("AURAGO_ORBIT_POSTER") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 and AURAGO_ORBIT_POSTER=1 to render the Orbit posters")
	}
	s := newOrbitSession(t, "reduce", true)
	startOrbit(t, s, true, 0)
	orbitNeedsScene(t, s)
	for _, poster := range []struct {
		name          string
		width, height int
	}{{"orbit.webp", 1920, 1080}, {"orbit-portrait.webp", 1080, 1920}} {
		s.page.MustSetViewport(poster.width, poster.height, 1, false)
		s.waitFor(t, "the picture size of "+poster.name, 60*time.Second, `(w,h)=>{const c=AuraDesktopThemeFx.inspect().scene.canvas;return c[0]===w && c[1]===h;}`, poster.width, poster.height)
		url := s.eval(t, `()=>AuraDesktopThemeFx.command('orbit.capture',{type:'image/png'})`).Value.Str()
		raw, ok := strings.CutPrefix(url, "data:image/png;base64,")
		if !ok {
			t.Fatalf("orbit.capture returned %.40q", url)
		}
		data, err := base64.StdEncoding.DecodeString(raw)
		if err != nil {
			t.Fatal(err)
		}
		capture := filepath.Join(t.TempDir(), "orbit-capture.png")
		if err := os.WriteFile(capture, data, 0o644); err != nil {
			t.Fatal(err)
		}
		path := filepath.Join("img", "wallpapers", "themes", poster.name)
		if out, err := exec.Command("ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", capture, "-c:v", "libwebp", "-quality", "90", "-compression_level", "6", path).CombinedOutput(); err != nil {
			t.Fatalf("webp poster: %v %s", err, out)
		}
		info, err := os.Stat(path)
		if err != nil {
			t.Fatal(err)
		}
		t.Logf("wrote %s (%d bytes)", path, info.Size())
	}
	orbitNoErrors(t, s)
}
