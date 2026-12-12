package ui

import (
	"fmt"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// Both galleries audition independently of the selected preset and sound master.
func TestDesktopPresetGalleriesBrowser(t *testing.T) {
	s := newThemeSweepSession(t, "no-preference")
	s.page.MustActivate()
	s.setViewport(t, 1360)
	s.openApps(t, "settings")
	s.waitFor(t, "theme gallery", 10*time.Second, `()=>document.querySelectorAll('.vd-preset').length===auditTest.desktopThemes().length`)
	s.eval(t, `async()=>{
        for (const img of document.querySelectorAll('.vd-theme-thumb img')) {
            img.loading='eager'; await img.decode();
            if(img.naturalWidth!==544 || img.naturalHeight!==340) throw Error(img.src);
        }
    }`)
	capture := func(name string) {
		if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" {
			s.settle(t)
			s.screenshot(t, filepath.Join(dir, name+".png"))
		}
	}
	capture("appearance")
	s.eval(t, `()=>{const el=document.querySelector('[data-desktop-theme="standard"]'); el.focus(); el.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));}`)
	if !s.eval(t, `()=>document.activeElement.dataset.desktopTheme==='fruity'&&!DesktopSounds.inspect().unlocked`).Value.Bool() {
		t.Fatal("Arrow navigation must only move focus")
	}
	s.eval(t, `()=>{const input=document.querySelector('.vd-settings-search-input');input.value='Orbit';input.dispatchEvent(new Event('input'));}`)
	if !s.eval(t, `()=>document.querySelectorAll('.vd-preset:not([hidden])').length===1 && !!document.querySelector('.vd-preset:not([hidden]) [data-desktop-theme="orbit"]')`).Value.Bool() {
		t.Fatal("search did not isolate the Orbit preset")
	}
	s.eval(t, `()=>{const input=document.querySelector('.vd-settings-search-input');input.value='';input.dispatchEvent(new Event('input'));
        window.galleryPlayCount=DesktopSounds.inspect().plays;
        window.DesktopSoundsRenderGate=new Promise(r=>window.releaseGallery=r);
        const b=document.querySelector('[data-sound-preview="orbit"]'); b.click(); b.click(); releaseGallery(); window.DesktopSoundsRenderGate=null;
    }`)
	s.waitFor(t, "cancelled cold preview", 4*time.Second, `()=>!DesktopSounds.inspect().unlocked && !window.DesktopSoundsPreviewActive && !document.querySelector('[data-audition]')`)
	// Give Web Audio a real activation, including when the browser blocks autoplay.
	s.page.Timeout(15 * time.Second).MustElement(`[data-sound-preview="amiga"]`).MustClick()
	s.waitFor(t, "live waveform", 10*time.Second, `()=>document.querySelector('[data-audition="playing"] .vd-audition-wave path')?.getAttribute('d')?.length>120`)
	if !s.eval(t, `()=>DesktopSounds.inspect().plays===galleryPlayCount+1`).Value.Bool() {
		t.Fatal("cancelled audition leaked audio")
	}
	s.eval(t, `()=>{const b=document.querySelector('[data-audition]');b.focus();b.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))}`)
	s.waitFor(t, "preview stopped", 4*time.Second, `()=> !DesktopSounds.inspect().unlocked && !window.DesktopSoundsPreviewActive`)
	if len(s.store.writesTo("appearance.theme"))+len(s.store.writesTo("sound.theme"))+len(s.store.writesTo("sound.enabled")) != 0 {
		t.Fatal("a preview wrote preferences")
	}
	s.eval(t, `()=>document.querySelector('[data-section="sound"]').click()`)
	s.eval(t, `async()=>{const imgs=document.querySelectorAll('.vd-sound-theme-art'); if(imgs.length!==17) throw Error('missing art'); for(const img of imgs){img.loading='eager';await img.decode()}}`)
	capture("sound")
	s.page.Timeout(15 * time.Second).MustElement(`[data-sound-preview="wood"]`).MustClick()
	s.waitFor(t, "wood playing", 10*time.Second, `()=>!!document.querySelector('[data-audition="playing"]')`)
	s.eval(t, `()=>{const range=document.querySelector('[data-setting-key="sound.volume"]'); range.value='0.45'; range.dispatchEvent(new Event('input'));range.dispatchEvent(new Event('change'));window.galleryRange=range;}`)
	s.waitFor(t, "volume update", 5*time.Second, `()=>auditTest.settingValue('sound.volume')==='0.45' && galleryRange.isConnected`)
	s.eval(t, `()=>document.querySelector('[data-section="appearance"]').click()`)
	s.waitFor(t, "preview released on navigation", 4*time.Second, `()=>!window.DesktopSoundsPreviewActive && !DesktopSounds.inspect().unlocked`)
	for _, width := range []int{390, 420, 1280} {
		s.closeAllWindows(t)
		s.setViewport(t, width)
		s.store.set(map[string]string{"appearance.theme": "fruity", "appearance.fruity_mode": "light", "appearance.wallpaper": "aurora"})
		s.pushSettings(t)
		s.openApps(t, "settings")
		for _, id := range []string{"appearance", "sound"} {
			s.eval(t, `id=>document.querySelector('[data-section="'+id+'"]').click()`, id)
			s.settle(t)
			if !s.eval(t, `()=>{const pane=document.querySelector('.vd-settings-pane');
                const gallery=pane.querySelector('[data-gallery]');const buttons=gallery.querySelectorAll('button');
                return pane.scrollWidth<=pane.clientWidth+1 && [...buttons].every(button=>button.scrollWidth<=button.clientWidth+1) &&
                    [...gallery.querySelectorAll('.vd-audition')].every(b=>b.getBoundingClientRect().height>=32)
            }`).Value.Bool() {
				t.Errorf("overflow or unreachable controls at %d in %s", width, id)
			}
			capture(fmt.Sprintf("%s-%d", id, width))
		}
	}
}

func TestDesktopPresetMotionAndMixBrowser(t *testing.T) {
	s := newThemeSweepSession(t, "no-preference")
	s.page.MustActivate()
	s.store.set(map[string]string{"windows.animations": "true", "sound.enabled": "true", "sound.theme": "amiga"})
	s.pushSettings(t)
	s.setViewport(t, 1360)
	s.openApps(t, "settings")
	s.eval(t, `() => {
        const start = document.startViewTransition.bind(document);
        window.reveals = 0;
        document.startViewTransition = update => {
            const result = start(update);
            result.ready.then(()=>{window.reveals++});
            return result;
        };
        const original = AudioContext.prototype.createStereoPanner;
        window.panners = [];
        AudioContext.prototype.createStereoPanner = function () {
            const node=original.call(this);
            panners.push(node);
            return node;
        };
    }`)
	s.page.Timeout(15 * time.Second).MustElement(`[data-desktop-theme="cyberpunk"]`).MustClick()
	s.waitFor(t, "a single reveal", 15*time.Second, `()=>reveals===1 && document.body.dataset.theme==='cyberpunk' && !document.documentElement.hasAttribute('data-desktop-reveal')`)
	s.store.set(map[string]string{"windows.animations": "false"})
	s.pushSettings(t)
	s.page.Timeout(15 * time.Second).MustElement(`[data-desktop-theme="standard"]`).MustClick()
	s.waitFor(t, "immediate selection", 8*time.Second, `()=>document.body.dataset.theme==='standard' && DesktopSounds.inspect().unlocked`)
	s.eval(t, `async()=>{
        if(reveals!==1) throw Error('reveal with animations off');
        await DesktopSounds.renderEvent('crystal','window.open',0);
        await DesktopSounds.renderEvent('crystal','window.close',0);
        const el=document.querySelector('.vd-window[data-app-id="settings"]');
        el.style.width='480px';
        el.style.left='20px';
        panners.length=0;
        await desktopSound('window.open',{element:el});
        el.style.left='840px';
        await desktopSound('window.close',{element:el});
        if(panners.length!==2 || !(panners[0].pan.value<-.1 && panners[1].pan.value>.1)) throw Error('window stereo position');
        const bank=DesktopSounds.inspect().cachedTheme;
        await DesktopSounds.preview('wood');
        if(bank!=='crystal' || DesktopSounds.inspect().cachedTheme!==bank) throw Error('preview evicted active bank');
    }`)
}
