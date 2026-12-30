package ui

import (
	"path/filepath"
	"testing"
	"time"
)

func TestDesktopWasBasIconsBrowser(t *testing.T) {
	s := newThemeSweepSession(t, "reduce")
	s.eval(t, `() => {
		const a = auditTest;
		const names = ['Phasenriss', 'PULSE 128', 'Projekt Eins', 'Projekt Ernte', '東京 <img src=x>'];
		const installed_apps = names.map((name,i) => ({
			id:'wbapp-'+String(i).repeat(32), runtime:'wasbas@1', category:'installed',
			name, icon:'json', metadata:{logo_path:'/ignored.png',wasbas_icon_png:'not-a-png'}
		}));
		const shortcuts = installed_apps.map(app => ({id:'legacy-'+app.id,target_type:'app',target_id:app.id,icon:'json'}));
		shortcuts[4].name = '東京';
		a.state.bootstrap = {...a.state.bootstrap, installed_apps, shortcuts};
		a.state.startCategory = 'installed';
		a.state.startQuery = '';
		a.renderIcons(); a.renderStartApps();
		document.getElementById('vd-start-button').click();
	}`)
	for _, theme := range []struct{ shell, icons string }{{"standard", "papirus"}, {"fruity", "whitesur"}} {
		s.store.set(map[string]string{"appearance.theme": theme.shell, "appearance.icon_theme": theme.icons, "appearance.wallpaper": "nebula_flow"})
		s.pushSettings(t)
		s.eval(t, `() => {
			auditTest.state.startCategory = 'installed';
			auditTest.renderIcons(); auditTest.renderStartApps();
			if (document.getElementById('vd-start-menu').hidden) document.getElementById('vd-start-button').click();
		}`)
		s.waitFor(t, "legacy WasBas shortcuts match their distinct launcher artwork", 15*time.Second, `() => {
			const src = new Set();
			for (const {id} of auditTest.state.bootstrap.installed_apps) {
				const menu = document.querySelector('.vd-start-item[data-app-id="'+id+'"] img');
				const shortcut = document.querySelector('.vd-icon[data-app-id="'+id+'"] img');
				if (!menu?.naturalWidth || !shortcut?.naturalWidth || shortcut.src !== menu.src ||
					!menu.src.startsWith('data:image/svg+xml,') || decodeURIComponent(menu.src).includes('<img') ||
					shortcut.getBoundingClientRect().width < 37) return false;
				src.add(menu.src);
			}
			return src.size === 5 && !window.WasBasApp;
		}`)
		s.screenshot(t, filepath.Join("reports", "desktop-app-identity-icons", "wasbas-"+theme.shell+"-menu.png"))
		s.eval(t, `() => document.getElementById('vd-start-button').click()`)
		s.screenshot(t, filepath.Join("reports", "desktop-app-identity-icons", "wasbas-"+theme.shell+".png"))
	}
}

func TestDesktopAppIdentityIconsBrowser(t *testing.T) {
	s := newThemeSweepSession(t, "reduce")
	want := map[string]string{
		"findit":            "/img/findit/icon.webp",
		"detective":         "/img/desktop-icons/detective.svg",
		"kaggle":            "/img/desktop-icons/kaggle.svg",
		"pet-picker":        "/img/desktop-icons/pet-picker.svg",
		"retro-games":       "/img/desktop-icons/retro-games.svg",
		"store-bytestash":   "/img/desktop-icons/bytestash.svg",
		"store-code-server": "/img/desktop-icons/code-server.svg",
	}
	s.eval(t, `() => {
		const a = auditTest;
		a.state.bootstrap = {...a.state.bootstrap, installed_apps: [
			{id:'store-bytestash',name:'ByteStash',icon:'code',category:'dev'},
			{id:'store-code-server',name:'code-server',icon:'code',category:'dev'},
			{id:'fixture-space',name:'Space Invaders',icon:'space-invaders'},
			{id:'fixture-logo',name:'Custom logo',icon:'search',metadata:{logo_path:'/img/desktop-icons/kaggle.svg'}}
		]};
		const ids = ['findit','detective','kaggle','pet-picker','retro-games','store-bytestash','store-code-server'];
		a.state.bootstrap.shortcuts = ids.map(id => ({id:'identity-'+id,target_type:'app',target_id:id,icon:'code'}));
		a.state.startCategory = 'all';
		a.state.startQuery = '';
		localStorage.setItem('aurago.desktop.recentApps.v1',JSON.stringify(['findit']));
		a.renderIcons(); a.renderStartApps();
		document.getElementById('vd-start-button').click();
	}`)
	s.eval(t, `() => {
		const a=auditTest, app=id=>a.state.bootstrap.builtin_apps.find(item=>item.id===id);
		window.identityShortcutFixture=a.state.bootstrap.shortcuts;
		a.state.bootstrap.shortcuts=[...window.identityShortcutFixture,
			{id:'locale-files',target_type:'app',target_id:'files',name:app('files').name},
			{id:'custom-files',target_type:'app',target_id:'files',name:'Meine Dateien'},
			{id:'locale-store',target_type:'app',target_id:'software-store',name:app('software-store').name},
			{id:'custom-store',target_type:'app',target_id:'software-store',name:'Mein Store'},
			{id:'locale-cameras',target_type:'app',target_id:'network-cameras',name:app('network-cameras').name},
			{id:'dir-Trash',target_type:'directory',path:'Trash',name:'Trash'}];
		a.renderIcons();
	}`)
	if !s.eval(t, `() => {
		const label=id=>document.querySelector('.vd-icon[data-id="'+id+'"] .vd-icon-label')?.textContent;
		return label('locale-files')===window.t('desktop.app_files')&&label('locale-store')===window.t('desktop.app_software_store')&&
			label('locale-cameras')===window.t('desktop.app_network_cameras')&&label('dir-Trash')===window.t('desktop.notes_trash')&&
			label('custom-files')==='Meine Dateien'&&label('custom-store')==='Mein Store';
	}`).Value.Bool() {
		t.Fatal("default desktop shortcut labels must follow the locale while custom labels stay unchanged")
	}
	s.eval(t, `() => { auditTest.state.bootstrap.shortcuts=window.identityShortcutFixture; auditTest.renderIcons(); }`)
	for _, iconTheme := range []string{"papirus", "whitesur"} {
		for _, surface := range []struct{ theme, scheme string }{{"standard", "dark"}, {"fruity", "light"}, {"fruity", "dark"}} {
			s.store.set(map[string]string{"appearance.theme": surface.theme, "appearance.fruity_mode": surface.scheme, "appearance.icon_theme": iconTheme})
			s.pushSettings(t)
			s.eval(t, `() => {
				auditTest.renderIcons(); auditTest.renderStartApps();
				if (document.getElementById('vd-start-menu').hidden) document.getElementById('vd-start-button').click();
			}`)
			s.waitFor(t, "distinct app artwork in the menu and shortcuts", 15*time.Second, `(want,size) => {
				if (document.getElementById('vd-start-menu').hidden) return false;
				const paths = new Set();
				for (const [id,path] of Object.entries(want)) {
					const menu = document.querySelector('.vd-start-item[data-app-id="'+id+'"] img');
					const shortcut = document.querySelector('.vd-icon[data-id="identity-'+id+'"] img');
					for (const img of [menu,shortcut]) {
						if (!img || !img.complete || !img.naturalWidth || img.hidden || new URL(img.src).pathname !== path || new URL(img.src).searchParams.get('v') !== 'dev') return false;
					}
					const frame = menu.parentElement;
					if (Math.abs(frame.getBoundingClientRect().width-size)>1 || getComputedStyle(frame).padding !== '0px') return false;
					paths.add(new URL(menu.src).pathname);
				}
				return paths.size === Object.keys(want).length;
			}`, want, map[string]int{"standard": 30, "fruity": 38}[surface.theme])
			if !s.eval(t, `() => {
				const custom = document.querySelector('.vd-start-item[data-app-id="fixture-logo"] img');
				const studio = document.querySelector('.vd-start-item[data-app-id="code-studio"] img');
				return new URL(custom.src).pathname === '/img/desktop-icons/kaggle.svg' && studio.src.includes('/icons/code-studio.svg');
			}`).Value.Bool() {
				t.Fatal("app artwork lost to a generic icon or a dedicated theme mapping changed")
			}
			s.waitFor(t, "visible launcher and recent icons", 10*time.Second, `async () => {
				const icons = [document.querySelector('.vd-start-item[data-app-id="fixture-space"] img'), document.querySelector('[data-category="recent"] img')];
				for (const img of icons) {
					if (!img?.complete || !img.naturalWidth) return false;
					const canvas = document.createElement('canvas'); canvas.width = canvas.height = 32;
					const ctx = canvas.getContext('2d'); ctx.drawImage(img,0,0,32,32);
					const pixels = ctx.getImageData(0,0,32,32).data;
					let colored = 0;
					for (let i=0;i<pixels.length;i+=4) if (pixels[i+3]>100 && pixels[i+2]-pixels[i]>50) colored++;
					if (colored < 25) return false;
				}
				return true;
			}`)
			// Capture the same categories as the report, using the real menu and theme assets.
			for _, category := range []string{"office", "ai", "dev", "games", "installed"} {
				s.eval(t, `(category) => { auditTest.state.startCategory=category; auditTest.renderStartApps(); }`, category)
				s.screenshot(t, filepath.Join("reports", "desktop-app-identity-icons", iconTheme+"-"+surface.theme+"-"+surface.scheme+"-"+category+".png"))
			}
			s.eval(t, `() => { auditTest.state.startCategory='all'; auditTest.renderStartApps(); }`)
		}
	}
}
