package ui

import (
	"fmt"
	"path/filepath"
	"testing"
	"time"

	"aurago/internal/desktop"
)

// The catalog previews ship with the web UI. Discovery must never fetch
// external artwork, a remote stylesheet or a font from a third party.
func TestDesktopAppearanceCatalog(t *testing.T) {
	for _, item := range desktop.AppearanceCatalog() {
		names := []string{item.ID + ".webp"}
		if item.Kind == "icons" {
			names = nil
			ext := ".svg"
			if item.ID == "paper" || item.ID == "moka" {
				ext = ".png"
			}
			for i := 1; i <= 5; i++ {
				names = append(names, fmt.Sprintf("%s-%d%s", item.ID, i, ext))
			}
		}
		for _, name := range names {
			if data, err := Content.ReadFile("img/desktop-appearance/" + name); err != nil || len(data) == 0 {
				t.Errorf("preview %s: %v", name, err)
			}
		}
	}
}

func TestDesktopAppearanceBrowser(t *testing.T) {
	s := newThemeSweepSession(t, "reduce")
	// Only the appearance mutations are doubled. The shell still uses its
	// normal startup, settings, app loader and complete bootstrap refresh.
	s.eval(t, `catalog => {
        const original=window.fetch;
        const library={packs:[],app_icons:{}};
        const respond=data=>new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}});
        window.fetch=async (url,options={})=>{
            const u=new URL(url.url||url,location.href);
            if(u.pathname==='/api/desktop/appearance') {
                if(options.method==='POST' && u.searchParams.has('catalog')){
                    return new Promise((resolve,reject)=>options.signal.addEventListener('abort',()=>{
                        window.cancelledDownload=true;
                        reject(new DOMException('cancelled','AbortError'));
                    },{once:true}));
                }
                if(options.method==='PUT'){
                    const key=u.searchParams.get('app_id');
                    const icon=JSON.parse(options.body).icon;
                    if(icon) library.app_icons[key]=icon;
                    else delete library.app_icons[key];
                    return respond({status:'ok'});
                }
                return respond({catalog});
            }
            const result=await original(url,options);
            if (u.pathname!=='/api/desktop/bootstrap') return result;
            const boot=await result.json();
            boot.appearance=library;
            boot.shortcuts=[{id:'settings-link',target_id:'settings',target_type:'app',icon:'settings'}];
            return respond(boot);
        };
        window.lookRoot=id=>document.querySelector('.vd-window[data-app-id="'+id+'"] .look-app');
    }`, desktop.AppearanceCatalog())
	s.openApps(t, "settings", "icons")
	s.waitFor(t, "installed icon themes", 20*time.Second, `()=>lookRoot('icons')?.querySelectorAll('[data-choose]').length>=7`)
	s.eval(t, `()=>lookRoot('icons').querySelector('[data-tab=discover]').click()`)
	s.waitFor(t, "local previews of each pack", 15*time.Second, `()=> {
        const icons=lookRoot('icons');
        const images=Array.from(icons.querySelectorAll('.look-strip img'));
        images.forEach(img=>img.loading='eager');
        return images.length===20 && images.every(img=>img.complete && img.naturalWidth>0 && new URL(img.src).origin===location.origin);
    }`)
	s.screenshot(t, filepath.Join("reports", "desktop-appearance", "catalog.png"))
	s.eval(t, `()=>lookRoot('icons').querySelector('[data-install]').click()`)
	s.waitFor(t, "cancel while installing", 10*time.Second, `()=>!!lookRoot('icons').querySelector('[data-op=cancel]:enabled')`)
	s.eval(t, `()=>lookRoot('icons').querySelector('[data-op=cancel]').click()`)
	s.waitFor(t, "cancelled download and available navigation", 10*time.Second, `()=>!!window.cancelledDownload && !lookRoot('icons').querySelector('button:disabled')`)
	s.eval(t, `()=>auditTest.openApp('icons',{targetApp:'settings'})`)
	s.waitFor(t, "the existing picker focused on Settings", 10*time.Second, `()=> {
        const r=lookRoot('icons');
        return r?.querySelector('[data-choose=settings]')?.getAttribute('aria-pressed')==='true' && !!r.querySelector('[data-icon][title=folder]');
    }`)
	s.eval(t, `()=>lookRoot('icons').querySelector('[data-icon][title=folder]').click()`)
	s.waitFor(t, "a persisted choice across bootstrap and window refresh", 15*time.Second, `()=> {
        const a=auditTest;
        const custom=a.state.bootstrap.appearance?.app_icons?.settings;
        const selected=lookRoot('icons')?.querySelector('[data-icon][aria-pressed=true]');
        return custom==='papirus:folder' && selected?.title==='folder' && !lookRoot('icons').querySelector('[data-tab=library]').disabled;
    }`)
	s.eval(t, `()=>{auditTest.state.startCategory='all';auditTest.renderStartApps();}`)
	s.waitFor(t, "consistent artwork on shortcut, title and menu", 10*time.Second, `()=> {
        const path=auditTest.themeIconPath('papirus:folder');
        const selectors=['.vd-icon[data-id=settings-link] img','.vd-window[data-app-id=settings] .vd-window-header-icon img','.vd-start-item[data-app-id=settings] img'];
        return selectors.every(sel=>[...document.querySelectorAll(sel)].some(img=>new URL(img.src).pathname===path));
    }`)
	s.screenshot(t, filepath.Join("reports", "desktop-appearance", "picker.png"))
	s.eval(t, `()=>lookRoot('icons').querySelector('[data-op=reset]').click()`)
	s.waitFor(t, "app icon restored", 10*time.Second, `()=>!auditTest.state.bootstrap.appearance?.app_icons?.settings && lookRoot('icons').querySelector('[data-op=reset]').disabled && !lookRoot('icons').hasAttribute('aria-busy')`)
	s.closeAllWindows(t)
	s.store.set(map[string]string{"appearance.theme": "fruity", "appearance.fruity_mode": "light", "appearance.icon_theme": "whitesur"})
	s.pushSettings(t)
	s.openApps(t, "fonts")
	s.eval(t, `()=> {
        const r=lookRoot('fonts');
        r.querySelector('[data-choose=serif]').click();
        const sample=r.querySelector('[data-sample]');
        sample.value='ÄÖÜ 123';
        sample.dispatchEvent(new Event('input',{bubbles:true}));
        r.querySelector('[data-op=apply]').click();
    }`)
	s.waitFor(t, "active font with intact sample", 10*time.Second, `()=>auditTest.settingValue('appearance.font')==='serif' && getComputedStyle(document.body).fontFamily.includes('Georgia') && lookRoot('fonts').querySelector('[data-sample]').value==='ÄÖÜ 123' && !lookRoot('fonts').hasAttribute('aria-busy')`)
	s.screenshot(t, filepath.Join("reports", "desktop-appearance", "specimen.png"))
	if !s.eval(t, `()=> {
        const r=lookRoot('fonts');
        return r.querySelector('[data-op=apply]').getBoundingClientRect().bottom<=r.querySelector('.look-detail').getBoundingClientRect().bottom+1;
    }`).Value.Bool() {
		t.Fatal("the font action bar is below the fold at desktop size")
	}
	s.eval(t, `()=>lookRoot('fonts').querySelector('[data-tab=discover]').click()`)
	s.waitFor(t, "fully sized font samples and reachable install buttons", 10*time.Second, `()=> {
        const cards=[...lookRoot('fonts').querySelectorAll('article')];
        return cards.length===16 && cards.every(card=>{
            const button=card.querySelector('[data-install]').getBoundingClientRect();
            return button.height>=30 && button.bottom<=card.getBoundingClientRect().bottom+1 && card.scrollHeight<=card.clientHeight+1;
        });
    }`)
	s.screenshot(t, filepath.Join("reports", "desktop-appearance", "fonts.png"))
	s.page.MustSetViewport(390, 844, 1, true)
	s.waitFor(t, "portrait viewport", 10*time.Second, `()=>innerWidth===390 && innerHeight===844`)
	s.eval(t, `()=>{auditTest.refreshSpacesForViewport();lookRoot('fonts').querySelector('[data-tab=library]').click()}`)
	s.settle(t)
	for _, app := range []string{"fonts", "icons"} {
		if app == "icons" {
			s.closeAllWindows(t)
			s.openApps(t, "icons")
			s.eval(t, `()=>lookRoot('icons').querySelector('[data-tab=apps]').click()`)
			s.settle(t)
		}
		s.waitFor(t, app+" portrait layout", 10*time.Second, `id=>{
            const r=lookRoot(id), jump=r?.querySelector('[data-jump]');
            const rect=r?.getBoundingClientRect();
            return jump?.offsetWidth>0 && rect.left>=0 && rect.right<=innerWidth+1 &&
                [...r.querySelectorAll('.look-bar,.look-detail,.look-actions,.look-grid,.look-main')].every(node=>node.scrollWidth<=node.clientWidth+1);
        }`, app)
		s.screenshot(t, filepath.Join("reports", "desktop-appearance", app+"-portrait.png"))
	}
	s.eval(t, `()=> {
        auditTest.state.bootstrap.readonly=true;
        document.dispatchEvent(new CustomEvent('aurago:desktop-policy'));
    }`)
	s.waitFor(t, "read-only preview without mutation controls", 10*time.Second, `()=> {
        const r=lookRoot('icons');
        return r.querySelector('[data-op=import]').disabled && r.querySelector('[data-op=image]').disabled &&
            !r.querySelector('[data-icon]:enabled') && !r.querySelector('[data-tab=library]').disabled;
    }`)
	if errs := s.eval(t, `()=>fixtureErrors.join(' / ')`).Value.Str(); errs != "" {
		t.Fatal(errs)
	}
}
