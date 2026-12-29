package ui

import (
	"testing"
	"time"
)

// Exercise a registry that already had projects named icons and fonts.
func TestDesktopAppearanceRecoveryBrowser(t *testing.T) {
	s := newThemeSweepSession(t, "reduce")
	s.eval(t, `() => {
        const a = auditTest, original = window.fetch;
        const pack = { id: 'icons_' + '1'.repeat(32), name: 'Leaf', kind: 'icons', count: 1, bytes: 42 };
        const index = { dirs: [{min:16,max:128,scale:1}], icons: {'system-file-manager': [{d:0,f:'0.svg'}]} };
        const json = (body,status=200) => new Response(JSON.stringify(body), {status,headers:{'Content-Type':'application/json'}});
        window.fetch = async (url,opts) => {
            const u = new URL(url.url||url,location.href);
            if (u.pathname === '/api/desktop/embed-token') {
                window.projectPath = u.searchParams.get('path');
                return json({});
            }
            if (u.pathname !== '/api/desktop/appearance') return original(url,opts);
            if (u.searchParams.get('item') !== 'index') return json({catalog:[]});
            return window.indexAvailable ? json(index) : json({},503);
        };
        const boot = a.state.bootstrap;
        const projects = ['icons','fonts'].map(id => ({
            id, name:'My '+id, entry:'index.html', icon:'apps', builtin:false, start_visible:true
        }));
        window.publishApps = (installed_apps) => {
            a.state.bootstrap = {...a.state.bootstrap, installed_apps};
            a.applyDesktopSettings();
            a.renderStartApps();
        };
        window.iconsRoot = () => document.querySelector('.vd-window[data-app-id="aurago-icons"] .look-app');
        boot.builtin_apps = boot.builtin_apps.map(app => ['icons','fonts'].includes(app.id) ? {...app,id:'aurago-'+app.id} : app);
        boot.settings['appearance.icon_theme'] = pack.id;
        boot.appearance = {packs:[pack]};
        publishApps(projects);
    }`)
	s.eval(t, `() => auditTest.openApp('icons')`)
	s.waitFor(t, "the original ID opens the project", 12*time.Second, `() =>
        window.projectPath === 'Apps/icons/index.html' && !document.querySelector('.look-app')`)
	s.openApps(t, "aurago-icons")
	s.waitFor(t, "failed index with retry", 15*time.Second, `() => !!iconsRoot()?.querySelector('[data-op=retry]')`)
	s.eval(t, `() => { window.indexAvailable = true; iconsRoot().querySelector('[data-op=retry]').click(); }`)
	s.waitFor(t, "the preview retry also restores live icons", 12*time.Second, `() =>
        !!iconsRoot()?.querySelector('.look-icon-board img') &&
        auditTest.themeIconPath('files','app',48).includes('item=0.svg')`)
	s.eval(t, `() => auditTest.openApp('aurago-icons', {targetApp:'icons'})`)
	s.waitFor(t, "the generated project remains distinct from its system launcher", 10*time.Second, `() =>
        iconsRoot()?.querySelector('.look-caption h2')?.textContent === 'My icons' &&
        !!iconsRoot().querySelector('[data-choose=aurago-icons]')`)
	s.eval(t, `() => publishApps([...auditTest.state.bootstrap.installed_apps, {id:'new-app', name:'New', icon:'folder'}])`)
	s.waitFor(t, "live app addition", 8*time.Second, `() =>
        !!iconsRoot().querySelector('option[value="new-app"]') &&
        iconsRoot().querySelector('[data-choose=icons]').getAttribute('aria-pressed') === 'true'`)
	s.eval(t, `() => publishApps(auditTest.state.bootstrap.installed_apps.map(app =>
        app.id === 'icons' ? {...app, name:'Renamed'} : app))`)
	s.waitFor(t, "selected project renamed in both panes", 8*time.Second, `() =>
        iconsRoot().querySelector('.look-caption h2').textContent === 'Renamed' &&
        iconsRoot().querySelector('option[value=icons]').textContent === 'Renamed'`)
	s.eval(t, `() => publishApps(auditTest.state.bootstrap.installed_apps.filter(app => app.id !== 'icons'))`)
	s.waitFor(t, "removed project cleared from both pickers", 8*time.Second, `() =>
        !iconsRoot().querySelector('[data-choose=icons], option[value=icons]') &&
        iconsRoot().querySelector('.look-caption h2').textContent !== 'Renamed'`)
}

func TestDesktopAppearanceFontLoadingBrowser(t *testing.T) {
	s := newThemeSweepSession(t, "reduce")
	// Route each private face to real local bytes. Only the first request
	// uses an unavailable resource; the retry must construct a new face.
	s.eval(t, `() => {
        const a = auditTest, original = window.fetch, Face = window.FontFace;
        const packs = Array.from({length:32}, (_,i) => ({
            id:'font_'+String(i+1).padStart(32,'0'), name:'Face '+i, kind:'font', format:'woff2', bytes:10000
        }));
        window.firstID = packs[0].id;
        window.faceAt = i => [...document.fonts].find(f => f.family === 'Aura_'+packs[i].id);
        window.FontFace = new Proxy(Face, {construct(C,args) {
            if (args[0].startsWith('Aura_font_') && (args[0] !== 'Aura_'+firstID || args[1].includes('retry='))) {
                args[1] = 'url("/fonts/Geist-Regular.woff2?sample='+args[0]+'")';
            }
            return new C(...args);
        }});
        window.fetch = async (url, opts={}) => {
            const u = new URL(url.url||url,location.href);
            const json = value => new Response(JSON.stringify(value), {headers:{'Content-Type':'application/json'}});
            if (u.pathname === '/api/desktop/appearance') return json({catalog:[]});
            if (u.pathname === '/api/desktop/settings' && opts.method==='PUT') return json(JSON.parse(opts.body));
            return original(url,opts);
        };
        a.state.bootstrap = {...a.state.bootstrap, appearance:{packs}};
        a.applyDesktopSettings();
        window.fontsRoot = () => document.querySelector('.vd-window[data-app-id="fonts"] .look-app');
    }`)
	s.openApps(t, "fonts")
	s.waitFor(t, "only the visible font rows load", 15*time.Second, `() =>
        faceAt(0)?.status === 'error' && faceAt(1)?.status === 'loaded' && faceAt(31)?.status === 'unloaded'`)
	s.eval(t, `() => {
        window.failedFace=faceAt(0);
        fontsRoot().querySelector('[data-choose="'+firstID+'"]').click();
    }`)
	s.waitFor(t, "the selected face recovers in place", 15*time.Second, `() =>
        faceAt(0)!==failedFace && faceAt(0).status==='loaded' && !document.fonts.has(failedFace)`)
	s.eval(t, `() => fontsRoot().querySelector('[data-op=apply]').click()`)
	s.waitFor(t, "recovered face applied", 12*time.Second, `() =>
        auditTest.settingValue('appearance.font')===firstID && getComputedStyle(document.body).fontFamily.includes(firstID) &&
        !fontsRoot().hasAttribute('aria-busy')`)
	s.eval(t, `() => { const list=fontsRoot().querySelector('.look-items'); list.scrollTop=list.scrollHeight; }`)
	s.waitFor(t, "scrolling loads the remaining preview", 15*time.Second, `() => faceAt(31).status==='loaded'`)
}
