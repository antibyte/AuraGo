package ui

import (
	"bytes"
	"fmt"
	"image"
	"image/png"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/launcher"
	"github.com/go-rod/rod/lib/proto"
)

// Exercise the actual close guard and manager pointer path, rather than manufacturing effect events.
func TestDesktopExperienceWindowLifecycleBrowser(t *testing.T) {
	s := newThemeSweepSession(t, "reduce")
	s.store.set(map[string]string{"appearance.theme": "electronic_dreams", "windows.animations": "false"})
	s.pushSettings(t)
	s.eval(t, `()=>{window.observedThemeEvents=[]; addEventListener('aurago:desktop-window',e=>observedThemeEvents.push({phase:e.detail.phase,id:e.detail.id,rect:e.detail.rect,velocity:e.detail.velocity}));}`)
	s.openApps(t, "calculator")
	if first := s.eval(t, `()=>observedThemeEvents[0]?.phase`).Value.Str(); first != "open" {
		t.Fatalf("window lifecycle must begin with open, got %q", first)
	}
	s.eval(t, `()=>{window.themeWindow=[...auditTest.state.windows.values()].find(w=>w.appId==='calculator');themeWindow.beforeClose=async()=>false;}`)
	s.eval(t, `async()=>{await auditTest.closeWindow(themeWindow.id);}`)
	if got := s.eval(t, `()=>({alive:auditTest.state.windows.has(themeWindow.id),closes:observedThemeEvents.filter(e=>e.phase==='close').length})`).Value; !got.Get("alive").Bool() || got.Get("closes").Int() != 0 {
		t.Fatalf("cancelled close emitted destruction: %s", got.String())
	}
	var point struct{ X, Y float64 }
	s.evalInto(t, &point, `()=>{const r=themeWindow.element.querySelector('.vd-window-titlebar').getBoundingClientRect();return {X:r.left+70,Y:r.top+r.height/2};}`)
	if err := s.page.Mouse.MoveTo(proto.Point{X: point.X, Y: point.Y}); err != nil {
		t.Fatal(err)
	}
	if err := s.page.Mouse.Down(proto.InputMouseButtonLeft, 1); err != nil {
		t.Fatal(err)
	}
	if err := s.page.Mouse.MoveTo(proto.Point{X: point.X + 65, Y: point.Y + 40}); err != nil {
		t.Fatal(err)
	}
	s.settle(t)
	if err := s.page.Mouse.Up(proto.InputMouseButtonLeft, 1); err != nil {
		t.Fatal(err)
	}
	if got := s.eval(t, `()=>{const p=observedThemeEvents.map(e=>e.phase);return ['open','drag-start','drag','drag-end'].every(x=>p.includes(x));}`).Value.Bool(); !got {
		t.Fatalf("manager events missing: %s", s.eval(t, `()=>observedThemeEvents`).Value.String())
	}
	s.eval(t, `async()=>{themeWindow.beforeClose=async()=>true;await auditTest.closeWindow(themeWindow.id);}`)
	if got := s.eval(t, `()=>({alive:auditTest.state.windows.has(themeWindow.id),closes:observedThemeEvents.filter(e=>e.phase==='close').length,remaining:AuraDesktopWindowEffects.snapshot().length})`).Value; got.Get("alive").Bool() || got.Get("closes").Int() != 1 || got.Get("remaining").Int() != 0 {
		t.Fatalf("accepted close lifecycle: %s", got.String())
	}
}

func TestDesktopExperienceThemeAtomicSelectionBrowser(t *testing.T) {
	s := newThemeSweepSession(t, "reduce")
	s.store.set(map[string]string{"appearance.wallpaper": "forest", "appearance.wallpaper_by_space": `{"1":"midnight","2":"forest"}`, "appearance.theme_cursors": "false", "sound.theme": "wood", "sound.enabled": "false"})
	s.pushSettings(t)
	s.openApps(t, "settings")
	s.eval(t, `()=>{const send=window.fetch;window.themePuts=[];window.rejectTheme=false;window.fetch=async function(url,init){if(String(url).includes('/api/desktop/settings')&&init?.method==='PUT'){const body=JSON.parse(init.body);themePuts.push(body);if(rejectTheme&&body.settings?.['appearance.theme'])return new Response(JSON.stringify({error:'Fixture theme transaction rejected'}),{status:409,headers:{'Content-Type':'application/json'}});}return send.apply(this,arguments);};document.querySelector('[data-desktop-theme="windows_xp"]').click();}`)
	s.waitFor(t, "XP transaction", 10*time.Second, `()=>document.body.dataset.theme==='windows_xp' && !!document.querySelector('.vd-start-xp-links')`)
	if got := s.eval(t, `()=>({puts:themePuts.length,wallpaper:auditTest.settingValue('appearance.wallpaper'),spaces:auditTest.settingValue('appearance.wallpaper_by_space'),cursor:document.body.dataset.cursorTheme,sound:auditTest.settingValue('sound.theme'),enabled:auditTest.settingValue('sound.enabled'),keys:Object.keys(themePuts[0].settings).length})`).Value; got.Get("puts").Int() != 1 || got.Get("keys").Int() != 6 || got.Get("wallpaper").Str() != "windows_xp" || got.Get("spaces").Str() != "{}" || got.Get("cursor").Str() != "windows_xp" || got.Get("sound").Str() != "windows_xp" || got.Get("enabled").Str() != "false" {
		t.Fatalf("theme preset was not applied atomically or changed master mute: %s", got.String())
	}
	if got := s.eval(t, `()=>({theme:themePuts.find(x=>x.settings?.['appearance.theme'])?.settings['appearance.theme'],icon:auditTest.settingValue('appearance.icon_theme'),variant:document.body.dataset.startMenu})`).Value; got.Get("theme").Str() != "windows_xp" || got.Get("icon").Str() != "windows_xp" || got.Get("variant").Str() != "xp" {
		t.Fatalf("non-atomic theme selection: %s", got.String())
	}
	s.eval(t, `()=>{document.getElementById('vd-start-button').click();}`)
	s.waitFor(t, "XP Start menu", 3*time.Second, `()=>!document.getElementById('vd-start-menu').hidden`)
	if !s.eval(t, `()=>{const start=document.getElementById('vd-start-button'),label=start.querySelector('.vd-start-xp-label'),links=document.querySelector('.vd-start-xp-links'),r=start.getBoundingClientRect();return r.height<=48 && r.width>=90 && label.textContent.trim() && getComputedStyle(label).display!=='none' && links.children.length===4;}`).Value.Bool() {
		t.Fatal("XP Start menu dimensions/label/shortcuts missing")
	}
	s.eval(t, `()=>{document.getElementById('vd-start-button').click();}`)
	s.eval(t, `()=>{window.rejectTheme=true;document.querySelector('[data-desktop-theme="electronic_dreams"]').click();}`)
	s.waitFor(t, "rejected transaction notification", 5*time.Second, `()=>document.body.textContent.includes('Fixture theme transaction rejected')`)
	if got := s.eval(t, `()=>[auditTest.settingValue('appearance.theme'),auditTest.settingValue('appearance.icon_theme'),document.body.dataset.theme].join(',')`).Value.Str(); got != "windows_xp,windows_xp,windows_xp" {
		t.Fatalf("failed transaction partially applied: %s", got)
	}
	if !s.eval(t, `()=>['appearance.wallpaper','sound.theme'].every(key=>auditTest.settingValue(key)==='windows_xp') && document.body.dataset.cursorTheme==='windows_xp'`).Value.Bool() {
		t.Fatal("failed theme transaction changed a paired preset setting")
	}
	s.eval(t, `()=>{window.rejectTheme=false;}`)
	for _, id := range []string{"electronic_dreams", "green_slime", "voxel_world", "windows_xp"} {
		s.eval(t, `(id)=>document.querySelector('[data-desktop-theme="'+id+'"]').click()`, id)
		s.waitFor(t, "complete selected preset", 10*time.Second, `(id)=>document.body.dataset.theme===id && document.body.dataset.cursorTheme===id && ['appearance.wallpaper','sound.theme'].every(key=>auditTest.settingValue(key)===id)`, id)
	}
	s.page.MustReload().MustWaitLoad()
	s.waitFor(t, "saved preset after reload", 10*time.Second, `()=>document.body.dataset.theme==='windows_xp' && document.body.dataset.cursorTheme==='windows_xp' && ['appearance.wallpaper','sound.theme'].every(key=>auditTest.settingValue(key)==='windows_xp')`)
	// Later customizations belong to the user until they deliberately select a theme again.
	s.store.set(map[string]string{"appearance.wallpaper": "forest", "appearance.wallpaper_by_space": `{"2":"midnight"}`, "appearance.theme_cursors": "false", "sound.theme": "wood"})
	s.page.MustReload().MustWaitLoad()
	s.waitFor(t, "customized preset after reload", 10*time.Second, `()=>document.body.dataset.theme==='windows_xp' && auditTest.settingValue('appearance.wallpaper')==='forest' && auditTest.settingValue('appearance.wallpaper_by_space')==='{"2":"midnight"}' && auditTest.settingValue('sound.theme')==='wood' && document.body.dataset.cursorTheme!=='windows_xp'`)
}

// Real WebGL rendering is checked separately from the CPU-only theme sweep.
func TestDesktopExperienceMaterialsBrowser(t *testing.T) {
	s := newThemeSweepSessionWithBrowser(t, "no-preference", func(l *launcher.Launcher) { l.Delete("disable-gpu").Set("enable-unsafe-swiftshader") })
	s.page.MustSetViewport(1920, 1080, 1, false)
	s.openApps(t, "settings", "calculator")
	s.eval(t, `()=>{for(const w of auditTest.state.windows.values()){Object.assign(w.element.style,w.appId==='settings'?{left:'120px',top:'90px',width:'900px',height:'700px'}:{left:'1110px',top:'220px'});}}`)
	dir := filepath.Join("..", "reports", "desktop-experience-themes")
	if err := os.MkdirAll(dir, 0755); err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{"electronic_dreams", "windows_xp", "green_slime", "voxel_world"} {
		t.Run(id, func(t *testing.T) {
			icon := "papirus"
			if id == "windows_xp" {
				icon = id
			}
			s.store.set(map[string]string{"appearance.theme": id, "appearance.icon_theme": icon, "appearance.wallpaper": id, "windows.animations": "true"})
			s.pushSettings(t)
			// Reopen settings so the screenshot's selected card reflects the current theme.
			s.eval(t, `async()=>{const w=[...auditTest.state.windows.values()].find(w=>w.appId==='settings');if(w)await auditTest.closeWindow(w.id);}`)
			s.waitFor(t, "previous settings closed", 5*time.Second, `()=>![...auditTest.state.windows.values()].some(w=>w.appId==='settings')`)
			s.openApps(t, "settings")
			s.waitFor(t, "current settings", 5*time.Second, `()=>!!document.querySelector('.vd-theme-card')`)
			s.eval(t, `()=>{const w=[...auditTest.state.windows.values()].find(w=>w.appId==='settings');Object.assign(w.element.style,{left:'120px',top:'90px',width:'900px',height:'700px'});dispatchEvent(new CustomEvent('aurago:desktop-windows-refresh'));}`)
			s.eval(t, `(id)=>{document.querySelector('[data-desktop-theme="'+id+'"]').scrollIntoView({block:'center'});}`, id)
			if id != "windows_xp" {
				s.waitFor(t, "theme material host", 30*time.Second, `(id)=>window.AuraDesktopThemeFx?.activeId()===id`, id)
			}
			if id == "green_slime" {
				// The WebGL2 gel builds its programs on the driver's threads and loads the wallpaper texture.
				s.waitFor(t, "slime gel renderer", 60*time.Second, `()=>{const f=AuraDesktopThemeFx.inspect();return f.ready && f.backdrop!=='loading';}`)
				t.Log("slime renderer:", s.eval(t, `()=>{const f=AuraDesktopThemeFx.inspect();return f.renderer+' backdrop='+f.backdrop+' compileMs='+f.compileMs;}`).Value.String())
			}
			if id == "electronic_dreams" {
				// Software WebGL keeps the poster wallpaper on purpose; everything else draws the living sketchbook.
				s.waitFor(t, "sketchbook scene", 60*time.Second, `()=>{const f=AuraDesktopThemeFx.inspect();return (f.rendererReady && f.scene.frames>0) || (f.renderer==='poster' && f.software);}`)
				t.Log("sketchbook:", s.eval(t, `()=>JSON.stringify(AuraDesktopThemeFx.inspect())`).Value.Str())
				if got := s.eval(t, `()=>{const f=AuraDesktopThemeFx.inspect();return document.querySelectorAll('.vd-fx-dreams-scene').length===(f.software?0:1);}`).Value.Bool(); !got {
					t.Fatal("the sketchbook must have exactly one host behind the shell, and none on software WebGL")
				}
			}
			if id == "voxel_world" {
				// Software WebGL keeps the poster wallpaper on purpose; everything else draws the live harbour.
				s.waitFor(t, "harbour scene", 60*time.Second, `()=>{const f=AuraDesktopThemeFx.inspect();return (f.rendererReady && f.scene.frames>0) || (f.renderer==='poster' && f.software);}`)
				t.Log("harbour:", s.eval(t, `()=>JSON.stringify(AuraDesktopThemeFx.inspect())`).Value.Str())
				if got := s.eval(t, `()=>{const f=AuraDesktopThemeFx.inspect();return document.querySelectorAll('.vd-fx-voxel-scene').length===(f.software?0:1);}`).Value.Bool(); !got {
					t.Fatal("the harbour must have exactly one host behind the shell, and none on software WebGL")
				}
			}
			s.settle(t)
			s.screenshot(t, filepath.Join(dir, id+".png"))
			if got := s.eval(t, `()=>window.fixtureErrors`).Value.String(); got != "[]" {
				t.Fatalf("browser errors: %s", got)
			}
		})
	}
}

// Compare the actual composited pixels with the effect layer hidden: the front
// frame must cross a lower window, while its contents must remain unobscured.
// Electronic Dreams paints over no window at all, see TestDesktopExperienceSketchbookMarksBrowser.
func TestDesktopExperienceEffectOcclusionBrowser(t *testing.T) {
	for _, id := range []string{"green_slime"} {
		t.Run(id, func(t *testing.T) { checkDesktopThemeOcclusion(t, id) })
	}
}

func checkDesktopThemeOcclusion(t *testing.T, id string) {
	t.Helper()
	s := newThemeSweepSessionWithBrowser(t, "reduce", func(l *launcher.Launcher) { l.Delete("disable-gpu").Set("enable-unsafe-swiftshader") })
	s.page.MustSetViewport(1920, 1080, 1, false)
	s.store.set(map[string]string{"appearance.theme": id, "appearance.wallpaper": id, "windows.animations": "false"})
	s.pushSettings(t)
	s.openApps(t, "files", "calculator")
	// Desktop objects are behind windows. Their rectangles must not punch holes
	// through the material frame of a foreground window (including WebGL fallback).
	s.eval(t, `()=>{for(const [name,top] of [['vd-widget',320],['vd-icon',460]]){const el=document.createElement('div');el.className=name;el.style.cssText='position:fixed;left:560px;top:'+top+'px;width:160px;height:120px;background:#604c80;z-index:10;';document.body.appendChild(el);}}`)
	s.eval(t, `()=>{for(const w of auditTest.state.windows.values()){Object.assign(w.element.style,w.appId==='files'?{left:'140px',top:'120px',width:'700px',height:'560px'}:{left:'620px',top:'300px',width:'380px',height:'480px'});}dispatchEvent(new CustomEvent('aurago:desktop-windows-refresh'));}`)
	s.waitFor(t, "two rendered windows", 30*time.Second, `(id)=>{const f=window.AuraDesktopThemeFx?.inspect();return f?.activeId===id && (f.ready || f.renderer==='fallback') && f.windowCount===2;}`, id)
	s.settle(t)
	var contentBounds []int
	s.evalInto(t, &contentBounds, `()=>{
        const win=[...auditTest.state.windows.values()].find(w=>w.appId==='calculator');
        const r=win.element.querySelector('.vd-window-content').getBoundingClientRect();
        return [Math.ceil(r.left+12),Math.ceil(r.top+12),Math.floor(r.right-12),Math.floor(r.bottom-12)];
    }`)
	contentArea := image.Rect(contentBounds[0], contentBounds[1], contentBounds[2], contentBounds[3])
	if contentArea.Dx() < 200 || contentArea.Dy() < 200 {
		t.Fatalf("front-window content is unexpectedly small: %v", contentArea)
	}
	capture := func() image.Image {
		t.Helper()
		data, err := s.page.Screenshot(false, &proto.PageCaptureScreenshot{Format: proto.PageCaptureScreenshotFormatPng})
		if err != nil {
			t.Fatal(err)
		}
		img, err := png.Decode(bytes.NewReader(data))
		if err != nil {
			t.Fatal(err)
		}
		return img
	}
	visible := capture()
	s.screenshot(t, filepath.Join("..", "reports", "desktop-experience-themes", id+"-overlap.png"))
	s.eval(t, `()=>{document.querySelector('.vd-theme-fx-layer').style.visibility='hidden';}`)
	s.settle(t)
	hidden := capture()
	var firstDifferences []string
	difference := func(region image.Rectangle) int {
		count := 0
		firstDifferences = nil
		for y := region.Min.Y; y < region.Max.Y; y++ {
			for x := region.Min.X; x < region.Max.X; x++ {
				r1, g1, b1, a1 := visible.At(x, y).RGBA()
				r2, g2, b2, a2 := hidden.At(x, y).RGBA()
				if r1 != r2 || g1 != g2 || b1 != b2 || a1 != a2 {
					if len(firstDifferences) < 8 {
						firstDifferences = append(firstDifferences, fmt.Sprintf("(%d,%d) %v / %v", x, y, visible.At(x, y), hidden.At(x, y)))
					}
					count++
				}
			}
		}
		return count
	}
	if changed := difference(image.Rect(605, 350, 620, 600)); changed < 100 {
		t.Fatalf("front theme frame disappeared over the lower window: only %d effect pixels", changed)
	}
	if changed := difference(contentArea); changed != 0 {
		t.Fatalf("theme effects painted over front-window contents: %d pixels in %v: %v", changed, contentArea, firstDifferences)
	}
}

func TestDesktopExperienceStaticAndFallbackBrowser(t *testing.T) {
	s := newThemeSweepSession(t, "reduce")
	s.openApps(t, "calculator")
	// Exercise context creation failure even on machines where software WebGL is available.
	s.eval(t, `()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){if(type==='webgl'||type==='webgl2'||type==='experimental-webgl')return null;return original.call(this,type,...args);};}`)
	for _, id := range []string{"electronic_dreams", "green_slime", "voxel_world", "crazy", "giger"} {
		s.store.set(map[string]string{"appearance.theme": id, "appearance.wallpaper": id, "windows.animations": "true"})
		s.pushSettings(t)
		s.waitFor(t, "static materials", 30*time.Second, `(id)=>window.AuraDesktopThemeFx?.activeId()===id`, id)
		if id == "electronic_dreams" {
			// The poster, the paper of the windows and the ruler are plain CSS: the theme is complete without WebGL.
			s.waitFor(t, "poster wallpaper of the sketchbook without WebGL", 30*time.Second, `()=>{const f=AuraDesktopThemeFx.inspect(),win=document.querySelector('.vd-window');
				return f.renderer==='poster' && !document.querySelector('.vd-fx-dreams-scene') && getComputedStyle(win,'::after').borderImageSource.includes('/night-sketchbook/ui/') &&
					[document.body,...document.body.querySelectorAll('*')].some(el=>getComputedStyle(el).backgroundImage.includes('wallpapers/themes/electronic_dreams'));}`)
		}
		if id == "crazy" {
			// The poster, the picture frame of the windows and the mouth of the taskbar are plain CSS: the theme is complete without WebGL.
			s.waitFor(t, "poster wallpaper of the paper theatre without WebGL", 30*time.Second, `()=>{const f=AuraDesktopThemeFx.inspect(),win=document.querySelector('.vd-window');
				return f.renderer==='poster' && !document.querySelector('.vd-fx-crazy-scene') && getComputedStyle(win,'::after').borderImageSource.includes('/paper-theatre/ui/') &&
					[document.body,...document.body.querySelectorAll('*')].some(el=>getComputedStyle(el).backgroundImage.includes('wallpapers/themes/crazy'));}`)
		}
		if id == "giger" {
			// The poster, the pearl hull of the windows and the spine of the taskbar are plain CSS: the theme is complete without WebGL.
			s.waitFor(t, "poster wallpaper of the dock without WebGL", 30*time.Second, `()=>{const f=AuraDesktopThemeFx.inspect(),win=document.querySelector('.vd-window');
				return f.renderer==='poster' && !document.querySelector('.vd-fx-giger-scene') && getComputedStyle(win,'::after').borderImageSource.includes('/giger-dock/ui/') &&
					[document.body,...document.body.querySelectorAll('*')].some(el=>getComputedStyle(el).backgroundImage.includes('wallpapers/themes/giger'));}`)
		}
		if id == "voxel_world" {
			// The poster, the moulding of the windows and the shelf are plain CSS: the theme is complete without WebGL.
			s.waitFor(t, "poster wallpaper without WebGL", 30*time.Second, `()=>{const f=AuraDesktopThemeFx.inspect(),win=document.querySelector('.vd-window');
				return f.renderer==='poster' && !document.querySelector('.vd-fx-voxel-scene') && getComputedStyle(win,'::after').borderImageSource.includes('/voxel-world/ui/frame') &&
					[document.body,...document.body.querySelectorAll('*')].some(el=>getComputedStyle(el).backgroundImage.includes('wallpapers/themes/voxel_world'));}`)
		}
		s.settle(t)
		// Initial wallpaper, mask and resize updates can each request a static frame.
		// Once those changes settle, reduced motion must leave no running frame loop.
		s.waitFor(t, id+" static renderer to remain idle", 6*time.Second, `async()=>{
            const before=AuraDesktopThemeFx.inspect();
            await new Promise(resolve=>setTimeout(resolve,300));
            const after=AuraDesktopThemeFx.inspect();
            return !after.motion && !after.rafPending && after.frameCount===before.frameCount &&
                after.windowCount===1 && getComputedStyle(document.querySelector('.vd-theme-fx-layer')).pointerEvents==='none';
        }`)
	}
	// Repeated switching must leave exactly one owner/layer and no stale renderer resurrection.
	for i := 0; i < 3; i++ {
		for _, id := range []string{"voxel_world", "green_slime", "crazy", "giger", "electronic_dreams", "standard"} {
			s.store.set(map[string]string{"appearance.theme": id})
			s.pushSettings(t)
		}
	}
	s.settle(t)
	if got := s.eval(t, `()=>({layers:document.querySelectorAll('.vd-theme-fx-layer').length,scenes:document.querySelectorAll('.vd-fx-voxel-scene,.vd-fx-dreams-scene,.vd-fx-crazy-scene,.vd-fx-giger-scene').length,active:AuraDesktopThemeFx.activeId(),errors:fixtureErrors})`).Value; got.Get("layers").Int() != 0 || got.Get("scenes").Int() != 0 || got.Get("active").Str() != "" || got.Get("errors").String() != "[]" {
		t.Fatalf("effects leaked after switching: %s", got.String())
	}
}

// With reduced motion the harbour draws once and again only on demand: no animation loop of its own. The hook draws the
// still on software WebGL as well, so the shaders are compiled on machines without a graphics card.
func TestDesktopExperienceVoxelSceneStaticBrowser(t *testing.T) {
	s := newThemeSweepSessionWithBrowser(t, "reduce", func(l *launcher.Launcher) { l.Delete("disable-gpu").Set("enable-unsafe-swiftshader") })
	s.page.MustSetViewport(1280, 720, 1, false)
	s.eval(t, `()=>{window.__auraVoxelSoftwareGL=true;}`)
	s.store.set(map[string]string{"appearance.theme": "voxel_world", "appearance.wallpaper": "voxel_world", "windows.animations": "true"})
	s.pushSettings(t)
	s.waitFor(t, "still harbour", 90*time.Second, `()=>{const f=AuraDesktopThemeFx.inspect();return f.activeId==='voxel_world' && !f.motion && (f.renderer==='poster' || (f.scene?.ready && f.scene.frames>0));}`)
	if s.eval(t, `()=>AuraDesktopThemeFx.inspect().renderer`).Value.Str() == "poster" {
		t.Skip("this browser offers no WebGL2")
	}
	s.settle(t)
	if got := s.eval(t, `async()=>{const before=AuraDesktopThemeFx.inspect().scene.frames;await new Promise(r=>setTimeout(r,600));return AuraDesktopThemeFx.inspect().scene.frames-before;}`).Value.Int(); got != 0 {
		t.Fatalf("the still harbour rendered %d frames in 600 ms", got)
	}
	// An explicit change (here the hour) draws one picture and lights the lanterns of the taskbar.
	before := s.eval(t, `()=>{window.duskAt=hour=>{AuraDesktopThemeFx.command('voxel.time',{hour});return Number(getComputedStyle(document.body).getPropertyValue('--vd-theme-voxel-dusk'));};return AuraDesktopThemeFx.inspect().scene.frames;}`).Value.Int()
	if noon := s.eval(t, `()=>duskAt(12)`).Value.Num(); noon != 0 {
		t.Fatalf("the lanterns shine at noon: %v", noon)
	}
	s.waitFor(t, "one picture for the new hour", 30*time.Second, `n=>AuraDesktopThemeFx.inspect().scene.frames===n+1`, before)
	if night := s.eval(t, `()=>duskAt(23)`).Value.Num(); night != 1 {
		t.Fatalf("the lanterns are not fully lit at night: %v", night)
	}
	s.waitFor(t, "one picture for the night", 30*time.Second, `n=>AuraDesktopThemeFx.inspect().scene.frames===n+2`, before)
	if got := s.eval(t, `()=>JSON.stringify([fixtureErrors,AuraDesktopThemeFx.inspect().error])`).Value.Str(); got != `[[],""]` {
		t.Fatal(got)
	}
}

func TestDesktopExperienceWindowOperationsBrowser(t *testing.T) {
	s := newThemeSweepSession(t, "reduce")
	s.openApps(t, "files")
	s.eval(t, `()=>{window.operationWindow=[...auditTest.state.windows.values()].find(w=>w.appId==='files');}`)
	for _, id := range []string{"electronic_dreams", "windows_xp", "green_slime", "voxel_world", "crazy"} {
		t.Run(id, func(t *testing.T) {
			s.store.set(map[string]string{"appearance.theme": id, "windows.animations": "false"})
			s.pushSettings(t)
			s.eval(t, `()=>{auditTest.toggleMaximizeWindow(operationWindow.id);}`)
			if !s.eval(t, `()=>operationWindow.maximized`).Value.Bool() {
				t.Fatal("maximize failed")
			}
			s.eval(t, `()=>{auditTest.toggleMaximizeWindow(operationWindow.id);auditTest.applyWindowSnap(operationWindow.element,'right-half',{showPartnerChooser:false});}`)
			if !s.eval(t, `()=>{const r=operationWindow.element.getBoundingClientRect();return operationWindow.snapped==='right-half' && r.right<=innerWidth+1;}`).Value.Bool() {
				t.Fatal("snap escaped workspace")
			}
			s.eval(t, `()=>{auditTest.minimizeWindow(operationWindow.id);}`)
			s.waitFor(t, "minimize", 3*time.Second, `()=>operationWindow.element.style.display==='none'`)
			s.eval(t, `()=>{auditTest.focusWindow(operationWindow.id);}`)
			s.waitFor(t, "restore", 3*time.Second, `()=>operationWindow.element.getBoundingClientRect().width>0`)
			s.eval(t, `()=>{auditTest.switchSpace('2');}`)
			if s.eval(t, `()=>AuraDesktopWindowEffects.snapshot().length`).Value.Int() != 0 {
				t.Fatal("inactive workspace retained an effect window")
			}
			s.eval(t, `()=>{auditTest.switchSpace('1');window.dialogResult='pending';auditTest.modalDialog({title:'Theme dialog',message:'Readable and interactive',input:true,value:'stable'}).then(v=>dialogResult=v);}`)
			s.waitFor(t, "modal", 3*time.Second, `()=>!!document.querySelector('.vd-modal-input')`)
			if !s.eval(t, `()=>{const el=document.querySelector('.vd-modal-input'),r=el.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===el && document.activeElement===el;}`).Value.Bool() {
				t.Fatal("effect obscured or intercepted modal input")
			}
			s.eval(t, `()=>{document.querySelector('.vd-modal [data-cancel]').click();}`)
			s.waitFor(t, "modal cancellation", 3*time.Second, `()=>dialogResult!=='pending' && !document.querySelector('.vd-modal')`)
		})
	}
}

// Windows are assembled from blocks and crumble onto the taskbar; the loop of the block canvas ends with the last block.
func TestDesktopExperienceVoxelBlocksBrowser(t *testing.T) {
	s := newThemeSweepSessionWithBrowser(t, "no-preference", func(l *launcher.Launcher) { l.Delete("disable-gpu").Set("enable-unsafe-swiftshader") })
	s.page.MustSetViewport(1920, 1080, 1, false)
	s.store.set(map[string]string{"appearance.theme": "voxel_world", "appearance.wallpaper": "midnight", "windows.animations": "true"})
	s.pushSettings(t)
	s.waitFor(t, "theme without its wallpaper", 30*time.Second, `()=>{const f=window.AuraDesktopThemeFx?.inspect();return f?.activeId==='voxel_world' && f.motion && f.renderer==='none' && !document.querySelector('.vd-fx-voxel-scene');}`)
	s.openApps(t, "calculator")
	s.waitFor(t, "window assembled from blocks", 5*time.Second, `()=>AuraDesktopThemeFx.inspect().blocksSpawned>60`)
	idle := func(what string) {
		t.Helper()
		s.waitFor(t, what, 15*time.Second, `()=>{const f=AuraDesktopThemeFx.inspect();return f.blockCount===0 && !f.rafPending;}`)
	}
	idle("assembly to end")
	s.eval(t, `()=>{const w=[...auditTest.state.windows.values()].find(w=>w.appId==='calculator');Object.assign(w.element.style,{left:'620px',top:'300px',width:'420px',height:'480px'});dispatchEvent(new CustomEvent('aurago:desktop-windows-refresh'));void auditTest.closeWindow(w.id);}`)
	s.waitFor(t, "crumbling window", 5*time.Second, `()=>{const f=AuraDesktopThemeFx.inspect();return f.blockCount>20 && f.blockCount<=f.maxBlocks && f.blockSamples.length>0;}`)
	s.waitFor(t, "blocks landing on the taskbar", 10*time.Second, `()=>AuraDesktopThemeFx.inspect().blocksLanded>0`)
	idle("blocks to retire")
	// A touch on the bare desktop bursts only as a tap (released within 500 ms and 8 px, not cancelled); a pan that starts on it does not.
	touch := s.eval(t, `()=>{const el=document.elementFromPoint(1200,500);let id=0;const fire=(type,x)=>el.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerType:'touch',pointerId:id,isPrimary:true,button:0,clientX:x,clientY:500}));
		const count=()=>AuraDesktopThemeFx.inspect().blockCount;
		id=7;fire('pointerdown',1200);fire('pointermove',1240);fire('pointercancel',1240);const afterPan=count();
		id=8;fire('pointerdown',1200);fire('pointermove',1240);fire('pointerup',1240);const afterDrag=count();
		id=9;fire('pointerdown',1200);const afterDown=count();fire('pointerup',1202);
		return {target:el.className||el.tagName,afterPan,afterDrag,afterDown,afterTap:count()};}`).Value
	if touch.Get("afterPan").Int() != 0 || touch.Get("afterDrag").Int() != 0 || touch.Get("afterDown").Int() != 0 || touch.Get("afterTap").Int() == 0 {
		t.Fatalf("touch burst must fire on the release of a tap only: %s", touch.String())
	}
	// A hidden page stops the blocks where they are; they finish when it comes back.
	s.eval(t, `()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'));}`)
	if !s.eval(t, `async()=>{const before=AuraDesktopThemeFx.inspect();await new Promise(r=>setTimeout(r,200));const after=AuraDesktopThemeFx.inspect();return after.paused && !after.rafPending && after.blockCount===before.blockCount && JSON.stringify(after.blockSamples)===JSON.stringify(before.blockSamples);}`).Value.Bool() {
		t.Fatal("the hidden page kept moving the blocks")
	}
	s.eval(t, `()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));}`)
	idle("blocks to finish after the page came back")
	if got := s.eval(t, `()=>JSON.stringify([fixtureErrors,AuraDesktopThemeFx.inspect().error])`).Value.Str(); got != `[[],""]` {
		t.Fatal(got)
	}
}
