package ui

import (
	"encoding/base64"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/launcher"
	"github.com/go-rod/rod/lib/proto"
)

func newSculptureSession(t *testing.T) *themeSweepSession {
	s := newThemeSweepSessionWithBrowser(t, "no-preference", func(l *launcher.Launcher) {
		l.Set("enable-unsafe-swiftshader")
		l.Set("use-angle", "swiftshader")
	})
	s.page.MustActivate()
	s.page.MustSetViewport(1440, 900, 1, false)
	return s
}

func TestDesktopSculptedThemesBrowser(t *testing.T) {
	s := newSculptureSession(t)
	for _, id := range []string{"dimension", "giger"} {
		t.Run(id, func(t *testing.T) {
			s.closeAllWindows(t)
			icon, sound := "whitesur", "black_gloss"
			if id == "giger" {
				icon, sound = "papirus", "workshop"
			}
			s.store.set(map[string]string{"appearance.theme": id, "appearance.wallpaper": id, "appearance.wallpaper_by_space": "{}", "windows.animations": "true", "appearance.theme_cursors": "true", "appearance.icon_theme": icon, "sound.theme": "desktop"})
			s.pushSettings(t)
			s.waitFor(t, "sculpture loaded", 45*time.Second, `()=>window.AuraDesktopThemeFx && (AuraDesktopThemeFx.inspect().rendererReady || !!AuraDesktopThemeFx.inspect().fallback)`)
			if !s.eval(t, `(id, sound) => {
        const f=AuraDesktopThemeFx.inspect();
        return f.activeId===id && f.triangles>40000 && document.body.dataset.cursorTheme===id &&
            DesktopSounds.inspect().theme===sound && document.querySelectorAll('.vd-sculpt-scene').length===1;
      }`, id, sound).Value.Bool() {
				t.Fatalf("unexpected stage %s", s.eval(t, `()=>JSON.stringify(AuraDesktopThemeFx.inspect())`).Value.Str())
			}
			capture := func(name string) {
				if d := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); d != "" {
					s.screenshot(t, filepath.Join(d, id+"-"+name+".png"))
				}
			}
			capture("world")
			s.openApps(t, "calculator")
			s.eval(t, `()=>{const el=document.querySelector('.vd-window[data-app-id="calculator"]');Object.assign(el.style,{left:'94px',top:'148px',width:'520px',height:'537px'});dispatchEvent(new CustomEvent('aurago:desktop-windows-refresh'))}`)
			s.waitFor(t, "3D controls at rest", 25*time.Second, `()=>document.querySelector('.vd-start-button .vd-sculpt-badge') && !!document.querySelector('.vd-window.active .vd-sculpt-frieze') && !AuraDesktopThemeFx.inspect().rafPending`)
			s.eval(t, `() => {
         const frieze=document.querySelector('.vd-sculpt-frieze');
         const rims=document.querySelectorAll('.vd-window.active .vd-window-button .vd-sculpt-rim');
         const buttons=document.querySelectorAll('.vd-window.active .vd-window-actions .vd-window-button:is([data-action=minimize],[data-action=maximize],[data-action=close])');
         if(buttons.length<2 || rims.length!==buttons.length || [...rims].some(el=>getComputedStyle(el).pointerEvents!=='none'))throw Error('control housing '+rims.length+'/'+buttons.length);
         const r=frieze.getBoundingClientRect();
         const title=document.querySelector('.vd-window.active .vd-window-title').getBoundingClientRect();
         if(r.width<60 || title.right>r.left+1 || getComputedStyle(frieze).pointerEvents!=='none')throw Error('ornament covers title');
         const c=frieze.getContext('2d');
         if(!c.getImageData(0,0,frieze.width,frieze.height).data.some((v,i)=>i%4===3 && v>0))throw Error('blank model');
         window.oldLens=frieze.toDataURL();
         dispatchEvent(new PointerEvent('pointermove',{clientX:innerWidth-1,clientY:120,pointerType:'mouse'}));
      }`)
			s.waitFor(t, "viewpoint reacts then sleeps", 25*time.Second, `()=>!AuraDesktopThemeFx.inspect().rafPending && document.querySelector('.vd-sculpt-frieze').toDataURL()!==oldLens`)
			capture("window")
			s.page.MustElement("#vd-start-button").MustClick()
			s.waitFor(t, "start still clickable", 8*time.Second, `()=>document.querySelector('#vd-start-button').getAttribute('aria-expanded')==='true'`)
			s.settle(t)
			capture("menu")
			s.page.MustElement("#vd-start-button").MustClick()
			s.openApps(t, "settings")
			s.waitFor(t, "ornament moves to resizable window", 30*time.Second, `()=>document.querySelectorAll('.vd-sculpt-rim').length===3 && document.querySelectorAll('.vd-sculpt-frieze').length===1 && !!document.querySelector('.vd-window.active[data-app-id="settings"] .vd-sculpt-frieze') && !AuraDesktopThemeFx.inspect().rafPending`)
			capture("settings")
			s.page.MustElement(`.vd-window.active .vd-window-button[data-action="close"]`).MustClick()
			s.waitFor(t, "decorative canvas lets the close click through", 12*time.Second, `()=>!document.querySelector('.vd-window[data-app-id="settings"]')`)
			s.page.MustElement(`.vd-window[data-app-id="calculator"] .vd-window-title`).MustClick()
			s.waitFor(t, "reactivating the calculator restores its ornament", 12*time.Second, `()=>!!document.querySelector('.vd-window.active[data-app-id="calculator"] .vd-sculpt-frieze')`)
			s.store.set(map[string]string{"appearance.wallpaper": "slate"})
			s.pushSettings(t)
			s.waitFor(t, "custom wallpaper keeps local models", 25*time.Second, `()=> !document.querySelector('.vd-sculpt-scene') && !!document.querySelector('.vd-window .vd-sculpt-frieze') && AuraDesktopThemeFx.inspect().rendererReady`)
			for _, value := range []string{"active", "none"} {
				if err := (proto.EmulationSetEmulatedMedia{Features: []*proto.EmulationMediaFeature{
					{Name: "prefers-reduced-motion", Value: "no-preference"},
					{Name: "forced-colors", Value: value},
				}}).Call(s.page); err != nil {
					t.Fatal(err)
				}
				s.waitFor(t, "forced colours release and restore local geometry", 15*time.Second, `active=>active ? !!AuraDesktopThemeFx.inspect().forcedColors && !document.querySelector('.vd-sculpt-badge') : !!AuraDesktopThemeFx.inspect().rendererReady`, value == "active")
			}
			s.store.set(map[string]string{"windows.animations": "false", "appearance.wallpaper": id})
			s.pushSettings(t)
			s.eval(t, `async id=>{
        if(document.querySelector('[class^="vd-sculpt-"]') || AuraDesktopThemeFx.activeId())throw Error('renderer did not dispose');
        for(const suffix of ['','-frieze','-badge','-rim']){
           const image=new Image();image.src='/img/wallpapers/themes/'+id+suffix+'.webp';await image.decode();
           if(suffix) {
               const c=document.createElement('canvas').getContext('2d');c.drawImage(image,0,0);
               if(c.getImageData(0,0,1,1).data[3]!==0) throw Error('opaque fallback '+suffix);
           }
        }
        if(!getComputedStyle(document.body).backgroundImage.includes(id+'.webp'))throw Error('missing poster');
      }`, id)
			capture("still")
			s.page.MustSetViewport(390, 844, 1, true)
			defer s.page.MustSetViewport(1440, 900, 1, false)
			// A mobile viewport alone can still report a mouse on desktop Chrome.
			if err := (proto.EmulationSetTouchEmulationEnabled{Enabled: true}).Call(s.page); err != nil {
				t.Fatal(err)
			}
			defer (proto.EmulationSetTouchEmulationEnabled{Enabled: false}).Call(s.page)
			s.waitFor(t, "portrait still", 8*time.Second, `id=>getComputedStyle(document.body).backgroundImage.includes(id+'-portrait.webp')`, id)
			s.eval(t, `async id=>{
          const image=new Image();image.src='/img/wallpapers/themes/'+id+'-portrait.webp';await image.decode();
          if(image.naturalHeight<2*image.naturalWidth)throw Error('wrong portrait aspect');
          // A compact taskbar keeps the agent button behind "More" (5192c37cd): the tray and "More" must fit, and
          // the opened panel must show the whole button where a press reaches it.
          const tray=document.querySelector('.vd-taskbar-system'), more=document.getElementById('vd-taskbar-more');
          const inside=el=>{const r=el.getBoundingClientRect();
              return r.width>=32 && r.height>=32 && r.left>=0 && r.top>=0 && r.right<=innerWidth+1 && r.bottom<=innerHeight+1 &&
                  el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));};
          const report=()=>JSON.stringify([...tray.querySelectorAll('button')].map(c=>[c.id,c.offsetWidth,c.offsetLeft]));
          if(tray.getBoundingClientRect().right>innerWidth+1 || !inside(more)) throw Error('compact tray clipped '+report());
          more.click();
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
          const clipped=!inside(document.getElementById('vd-agent-button')) && report();
          more.click();
          if(clipped) throw Error('agent button clipped '+clipped);
        }`, id)
			s.closeAllWindows(t)
			s.settle(t)
			capture("portrait")
		})
	}
}

// Set AURAGO_SCULPTURE_POSTERS to an output directory to rebuild the offline
// views from exactly the geometry and shaders used by the desktop.
func TestDesktopSculptedPostersBrowser(t *testing.T) {
	dir := os.Getenv("AURAGO_SCULPTURE_POSTERS")
	if dir == "" || os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_SCULPTURE_POSTERS and AURAGO_RUN_BROWSER_SMOKE=1 to export the models")
	}
	s := newSculptureSession(t)
	if err := os.MkdirAll(dir, 0755); err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{"dimension", "giger"} {
		var images map[string]string
		s.evalInto(t, &images, `async id=>{
          await AuraDesktopModules.loadBundle('desktop-theme-fx');
          const {THREE}=await import('/js/vendor/desktop-themes/orbit-runtime.js');
          const canvas=document.createElement('canvas');
          const stage=AuraSculpture.stage(THREE,id,true,canvas);
          const views={};
          try {
              for (const [view,w,h] of [['frieze',640,128],['badge',224,224],['rim',144,144],['world',2400,1500],['portrait',900,1920]]) {
                  stage.size(w,h);
                  stage.pose(0,0,0);
                  stage.draw(view==='portrait'?'world':view,w,h);
                  views[view]=canvas.toDataURL('image/webp',.94);
              }
              return views;
          } finally { stage.dispose(); }
        }`, id)
		for _, view := range []string{"world", "portrait", "frieze", "badge", "rim"} {
			raw, ok := strings.CutPrefix(images[view], "data:image/webp;base64,")
			if !ok {
				t.Fatalf("%s %s did not produce WebP", id, view)
			}
			data, err := base64.StdEncoding.DecodeString(raw)
			if err != nil {
				t.Fatal(err)
			}
			file := id
			if view != "world" {
				file += "-" + view
			}
			if err := os.WriteFile(filepath.Join(dir, file+".webp"), data, 0644); err != nil {
				t.Fatal(err)
			}
			t.Logf("%s.webp %d bytes", file, len(data))
		}
	}
}
