package ui

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/launcher"
	"github.com/go-rod/rod/lib/proto"
)

// Review images of the Voxel World harbour: the day cycle, a shell-free poster frame, framed windows and the blocks of
// an opening and a closing window. They are written to the git-ignored reports/desktop-experience-themes/voxel/ and need
// a real GPU (software WebGL keeps the poster wallpaper, and the test is skipped then), so they only run on request:
//
//	AURAGO_RUN_BROWSER_SMOKE=1 AURAGO_THEME_RECORDINGS=1 go test ./ui -run '^TestDesktopVoxelWorldCloseUpsBrowser$' -count=1 -timeout 10m
//
// AURAGO_VOXEL_SOFTWARE_GL=1 additionally draws the harbour on software WebGL (slow, for a look only).
// Nothing here asserts looks; the scene contracts live in desktop_experience_themes_browser_test.go.

func voxelCloseUpDir() string {
	return filepath.Join("..", "reports", "desktop-experience-themes", "voxel")
}

// voxelShot writes a PNG of the page, or of a clip of it (CSS px, scaled by scale).
func voxelShot(t *testing.T, s *themeSweepSession, name string, clip *proto.PageViewport) {
	t.Helper()
	time.Sleep(150 * time.Millisecond) // let the compositor present the newest frame
	data, err := s.page.Screenshot(false, &proto.PageCaptureScreenshot{Format: proto.PageCaptureScreenshotFormatPng, Clip: clip})
	if err != nil {
		t.Fatalf("shot %s: %v", name, err)
	}
	if err := os.MkdirAll(voxelCloseUpDir(), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(voxelCloseUpDir(), name+".png"), data, 0o644); err != nil {
		t.Fatal(err)
	}
}

// voxelClipAround returns a w x h clip centred on (cx, cy), moved to stay inside the 1920x1080 viewport.
func voxelClipAround(cx, cy, w, h, scale float64) *proto.PageViewport {
	x := min(max(cx-w/2, 0), 1920-w)
	y := min(max(cy-h/2, 0), 1080-h)
	return &proto.PageViewport{X: x, Y: y, Width: w, Height: h, Scale: scale}
}

func TestDesktopVoxelWorldCloseUpsBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" || os.Getenv("AURAGO_THEME_RECORDINGS") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 and AURAGO_THEME_RECORDINGS=1 to write the Voxel World close-ups")
	}
	s := newThemeSweepSessionWithBrowser(t, "no-preference", func(l *launcher.Launcher) { l.Delete("disable-gpu").Set("enable-unsafe-swiftshader") })
	s.page.MustSetViewport(1920, 1080, 1, false)
	if os.Getenv("AURAGO_VOXEL_SOFTWARE_GL") == "1" {
		s.eval(t, `()=>{window.__auraVoxelSoftwareGL=true;}`)
	}
	s.store.set(map[string]string{"appearance.theme": "voxel_world", "appearance.wallpaper": "voxel_world", "windows.animations": "true"})
	s.pushSettings(t)
	s.waitFor(t, "harbour scene", 60*time.Second, `()=>{const f=AuraDesktopThemeFx.inspect();return f.renderer==='poster' || (f.rendererReady && f.scene.frames>3);}`)
	if s.eval(t, `()=>AuraDesktopThemeFx.inspect().renderer`).Value.Str() == "poster" {
		t.Skip("the harbour needs a GPU; this browser keeps the poster wallpaper")
	}
	// Headless timing must not degrade the shots: lock the best quality level.
	s.eval(t, `()=>AuraDesktopThemeFx.command('voxel.quality',{level:0})`)

	// setTime pins the hour and the clock and waits for a fresh picture and the fade-in.
	setTime := func(hour, freeze float64) {
		t.Helper()
		before := s.eval(t, `()=>AuraDesktopThemeFx.inspect().scene.frames`).Value.Int()
		s.eval(t, `(h,f)=>{AuraDesktopThemeFx.command('voxel.freeze',{t:f});AuraDesktopThemeFx.command('voxel.time',{hour:h});}`, hour, freeze)
		s.waitFor(t, "a new picture", 30*time.Second, `(n)=>AuraDesktopThemeFx.inspect().scene.frames>n && getComputedStyle(document.querySelector('.vd-fx-voxel-scene')).opacity==='1'`, before)
	}
	for _, shot := range []struct {
		name string
		hour float64
	}{{"dawn", 6.4}, {"day", 12.5}, {"golden", 17.4}, {"dusk", 19.6}, {"night", 22.5}} {
		setTime(shot.hour, 42)
		voxelShot(t, s, shot.name, nil)
	}

	// The poster: the golden hour without the shell.
	s.eval(t, `()=>{const style=document.createElement('style');style.id='voxel-poster-style';style.textContent='.vd-taskbar,.vd-icon,.vd-widget,.vd-dock,.vd-global-menu,.vd-start-menu{visibility:hidden!important}';document.head.appendChild(style);}`)
	setTime(17.4, 42)
	voxelShot(t, s, "poster", nil)
	s.eval(t, `()=>{document.getElementById('voxel-poster-style').remove();}`)

	// The moulding of the windows and the blocks of an opening and a closing window.
	idle := func() {
		t.Helper()
		s.waitFor(t, "blocks to retire", 20*time.Second, `()=>AuraDesktopThemeFx.inspect().blockCount===0`)
	}
	s.openApps(t, "files", "calculator")
	s.eval(t, `()=>{for(const w of auditTest.state.windows.values()){Object.assign(w.element.style,w.appId==='files'?{left:'140px',top:'120px',width:'700px',height:'560px'}:{left:'620px',top:'300px',width:'380px',height:'480px'});}dispatchEvent(new CustomEvent('aurago:desktop-windows-refresh'));}`)
	idle()
	voxelShot(t, s, "windows", nil)
	voxelShot(t, s, "frame-closeup", voxelClipAround(620, 300, 480, 320, 2))
	s.eval(t, `()=>{const record=AuraDesktopWindowEffects.snapshot().find(w=>w.appId==='calculator');dispatchEvent(new CustomEvent('aurago:desktop-window',{detail:{...record,phase:'open',silent:false}}));}`)
	voxelShot(t, s, "assembly", nil)
	idle()
	s.eval(t, `()=>{const w=[...auditTest.state.windows.values()].find(w=>w.appId==='calculator');void auditTest.closeWindow(w.id);}`)
	time.Sleep(350 * time.Millisecond)
	voxelShot(t, s, "crumble", nil)

	t.Log("inspect:", s.eval(t, `()=>JSON.stringify(AuraDesktopThemeFx.inspect())`).Value.Str())
	if errors := s.eval(t, `()=>fixtureErrors`).Value.String(); errors != "[]" {
		t.Fatalf("errors while shooting close-ups: %s", errors)
	}
}
