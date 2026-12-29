package ui

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
)

func TestDesktopWinampKeyboardHelpLocales(t *testing.T) {
	locales := []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"}
	englishBytes, err := Content.ReadFile("lang/desktop/en.json")
	if err != nil {
		t.Fatal(err)
	}
	var english map[string]string
	if err := json.Unmarshal(englishBytes, &english); err != nil {
		t.Fatal(err)
	}
	englishHelp := strings.TrimSpace(english["desktop.winamp_keyboard_help"])
	if englishHelp == "" {
		t.Fatal("English Webamp keyboard help is missing")
	}
	for _, locale := range locales {
		data, err := Content.ReadFile("lang/desktop/" + locale + ".json")
		if err != nil {
			t.Fatalf("read %s locale: %v", locale, err)
		}
		var words map[string]string
		if err := json.Unmarshal(data, &words); err != nil {
			t.Fatalf("parse %s locale: %v", locale, err)
		}
		for _, key := range []string{"desktop.winamp_menu", "desktop.winamp_equalizer", "desktop.winamp_balance"} {
			if strings.TrimSpace(words[key]) == "" || locale != "en" && words[key] == english[key] {
				t.Errorf("%s locale needs its own %s", locale, key)
			}
		}
		help := strings.TrimSpace(words["desktop.winamp_keyboard_help"])
		if help == "" {
			t.Errorf("%s locale is missing Webamp keyboard help", locale)
		} else if locale != "en" && help == englishHelp {
			t.Errorf("%s locale reuses the English Webamp keyboard help", locale)
		}
	}
}

func verifyStandaloneWebampKeyboard(t *testing.T, page *rod.Page) {
	t.Helper()
	const main = "#webamp #main-window "
	open := func() {
		page.MustEval(`clip=>{
			const base=window.fetch;
			window.fetch=(url,options)=>{
				if(!String(url).startsWith('/api/desktop/files?path=Music'))return base(url,options);
				window.fetch=base;
				return Promise.resolve(reply({files:[{type:'file',name:'silence.wav',path:'Music/silence.wav',web_path:clip}]}));
			};
			aurora.openApp('music-player');
		}`, "data:audio/wav;base64,"+base64.StdEncoding.EncodeToString(auraSagaFixtureWAV()))
		page.Timeout(15 * time.Second).MustElement(main + "#play")
	}
	open()
	if missing := page.MustEval(`()=>['option','close','play','pause','stop','previous','next','shuffle','repeat','equalizer-button','playlist-button'].filter(id=>{
		const b=document.querySelector('#webamp #main-window #'+id);
		return !b||b.tabIndex!==0||b.getAttribute('role')!=='button'||!b.getAttribute('aria-label');
	}).join(', ')`).Str(); missing != "" {
		t.Fatalf("standalone Winamp controls missing keyboard semantics: %s", missing)
	}
	page.MustEval(`()=>{window.webampClicks=[];document.getElementById('webamp').addEventListener('click',e=>webampClicks.push(e.target.id))}`)
	page.MustElement(main + "#previous").MustFocus()
	page.Keyboard.MustType(input.Tab, input.Enter, input.Tab, input.Space)
	if got := page.MustEval(`()=>webampClicks.join(',')`).Str(); got != "play,pause" {
		t.Fatalf("expected one activation per key, got %q", got)
	}
	volume := page.MustElement(main + "#volume input")
	for id, want := range map[string]string{"balance": "Stereo-Balance", "position": "Spulen"} {
		if label := page.MustElement(main + "#" + id).MustAttribute("aria-label"); label == nil || *label != want {
			t.Errorf("standalone Winamp %s has no localized name", id)
		}
	}
	if label := volume.MustAttribute("aria-label"); label == nil || *label != "Lautstärke" {
		t.Fatal("standalone Winamp slider has no localized name")
	}
	volume.MustFocus()
	before := volume.MustProperty("value").Str()
	page.Keyboard.MustType(input.ArrowLeft)
	if volume.MustProperty("value").Str() == before {
		t.Fatal("arrow keys did not change Winamp volume")
	}
	page.Keyboard.MustType(input.ArrowRight)
	for _, id := range []string{"equalizer", "playlist"} {
		button := page.MustElement(main + "#" + id + "-button")
		button.MustFocus()
		page.Keyboard.MustType(input.Enter)
		page.Timeout(3*time.Second).MustWait(`id=>!document.querySelector('#webamp #'+id+'-window')&&document.activeElement.getAttribute('aria-pressed')==='false'`, id)
		page.Keyboard.MustType(input.Space)
		page.Timeout(3*time.Second).MustWait(`id=>!!document.querySelector('#webamp #'+id+'-window')&&document.activeElement.getAttribute('aria-pressed')==='true'`, id)
	}
	page.Mouse.MustMoveTo(1, 1)
	option := page.MustElement(main + "#option")
	option.MustFocus()
	if expanded := option.MustAttribute("aria-expanded"); expanded == nil || *expanded != "false" {
		t.Fatal("standalone Winamp does not announce a closed menu")
	}
	page.Keyboard.MustType(input.Enter)
	const openMenu = `()=>document.querySelector('#webamp #option').getAttribute('aria-expanded')==='true'&&!!document.activeElement.closest('#webamp-context-menu')`
	const closedMenu = `()=>!document.querySelector('#webamp-context-menu .context-menu')&&document.activeElement.id==='option'&&document.activeElement.getAttribute('aria-expanded')==='false'`
	page.Timeout(3 * time.Second).MustWait(openMenu)
	const inSubmenu = `()=>{const list=document.activeElement.closest('#webamp-context-menu li.parent[aria-expanded="true"] > ul');return !!list?.getClientRects().length&&getComputedStyle(list).visibility==='visible'}`
	page.Keyboard.MustType(input.ArrowDown, input.ArrowRight)
	if !page.MustEval(inSubmenu).Bool() {
		t.Fatalf("standalone Winamp submenu hidden after keyboard navigation without preloading the app stylesheet")
	}
	page.Keyboard.MustType(input.Escape)
	page.Timeout(3 * time.Second).MustWait(closedMenu)
	page.Keyboard.MustType(input.Enter)
	page.Timeout(3 * time.Second).MustWait(openMenu)
	page.Keyboard.MustType(input.Tab, input.Enter)
	page.Timeout(3 * time.Second).MustWait(inSubmenu)
	page.Keyboard.MustType(input.ArrowLeft)
	page.Timeout(3 * time.Second).MustWait(`()=>document.activeElement.matches('#webamp-context-menu li.parent[aria-expanded="false"]')&&!document.activeElement.querySelector('ul').getClientRects().length`)
	page.Keyboard.MustType(input.ArrowRight)
	page.Timeout(3 * time.Second).MustWait(inSubmenu)
	page.Keyboard.MustType(input.Escape)
	page.Timeout(3 * time.Second).MustWait(closedMenu)
	option.MustClick()
	page.Timeout(3 * time.Second).MustWait(openMenu)
	page.MustElement(`#webamp-context-menu li[aria-label="Skins"]`).MustHover()
	page.Timeout(3 * time.Second).MustWait(`()=>!!document.querySelector('#webamp-context-menu li[aria-label="Skins"][aria-expanded="true"] > ul')?.getClientRects().length`)
	page.Keyboard.MustType(input.ArrowDown, input.ArrowRight)
	page.Timeout(3 * time.Second).MustWait(inSubmenu)
	if !page.MustEval(`()=>document.activeElement.closest('li.parent').parentElement.querySelectorAll(':scope > li[aria-expanded="true"]').length===1`).Bool() {
		t.Fatal("keyboard navigation left a different submenu open under the pointer")
	}
	page.Keyboard.MustType(input.Escape)
	page.Timeout(3 * time.Second).MustWait(closedMenu)
	option.MustClick()
	page.Timeout(3 * time.Second).MustWait(openMenu)
	page.MustElement(main + "#volume input").MustClick()
	page.Timeout(3 * time.Second).MustWait(`()=>!document.querySelector('#webamp-context-menu .context-menu')&&document.querySelector('#webamp #option').getAttribute('aria-expanded')==='false'`)
	page.MustElement(main + "#close").MustFocus()
	page.Keyboard.MustType(input.Enter)
	const disposed = `()=>!aurora.state.webampMusic&&!document.getElementById('vd-webamp-host')&&!document.querySelector('#webamp, #webamp-context-menu')`
	page.Timeout(5 * time.Second).MustWait(disposed)
	open()
	if !page.MustEval(`()=>document.querySelectorAll('#webamp').length===1&&document.querySelectorAll('#webamp #main-window [role="button"][aria-label]').length===11`).Bool() {
		t.Fatal("standalone Winamp reopened without its named controls")
	}
	page.MustElement(main + "#close").MustFocus()
	page.Keyboard.MustType(input.Enter)
	page.Timeout(5 * time.Second).MustWait(disposed)
	if errors := page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str(); errors != "[]" {
		t.Fatal(errors)
	}
}

func TestDesktopMusicPlayerAccessibleControlsBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowser(t)
	mux := http.NewServeMux()
	mux.HandleFunc("/js/vendor/webamp/webamp.bundle.min.mjs", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
		_, _ = w.Write([]byte(webampAccessibilityFixtureModule))
	})
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = w.Write([]byte(`<!doctype html><html><head><meta charset="utf-8"></head><body>
			<div id="vd-window-layer"></div><div id="frame" style="width:380px;height:400px"><div id="host"></div></div>
		</body></html>`))
	})
	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)
	page := browser.MustPage(server.URL + "/")
	t.Cleanup(func() { _ = page.Close() })
	page.MustSetViewport(390, 844, 1, false)
	if err := page.AddStyleTag("", normalizeAssetText(mustReadUIFile(t, "css/desktop-app-planning.css"))); err != nil {
		t.Fatalf("load launcher styles: %v", err)
	}
	page.MustEval(`() => {
		window.__runtimeErrors = [];
		window.addEventListener('error', event => window.__runtimeErrors.push(String(event.message || event.error || 'error')));
		window.addEventListener('unhandledrejection', event => window.__runtimeErrors.push(String(event.reason && (event.reason.stack || event.reason.message) || event.reason)));
		window.state = { windows: new Map(), webampMusic: null };
		state.windows.set('music-window', { element: document.getElementById('frame') });
		window.$ = id => document.getElementById(id);
		window.contentEl = () => document.getElementById('host');
		window.t = key => key;
		window.esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
		window.iconMarkup = () => '';
		window.api = () => new Promise(resolve => { window.__releaseFiles = () => resolve({ files: [{ type: 'file', name: 'one.mp3', path: 'Music/one.mp3', web_path: '/files/one.mp3' }] }); });
		window.desktopEmbedURL = async path => path;
		window.showDesktopNotification = () => {};
		window.showContextMenu = () => {};
		window.wireContextMenuBoundary = () => {};
		window.setWindowMenus = () => {};
		window.openDesktopFileDialog = async () => ({ canceled: true });
		window.promptDialog = async () => '';
		window.notifyWebampMediaSessionChanged = () => {};
		window.notifyWebampMediaSessionStopped = () => {};
		window.WEBAMP_MODULE_PATH = '/js/vendor/webamp/webamp.bundle.min.mjs';
		window.WEBAMP_TRACK_SCAN_LIMIT = 1000;
		window.WEBAMP_AUDIO_PATTERN = /\.(mp3|wav|flac|ogg|m4a|opus)$/i;
	}`)
	for _, name := range []string{"webamp-keyboard.js", "planning-gallery-music.js"} {
		if err := page.AddScriptTag("", normalizeAssetText(mustReadUIFile(t, "js/desktop/apps/"+name))); err != nil {
			t.Fatalf("load Music Player source %s: %v", name, err)
		}
	}
	page.MustEval(`() => {
		window.closeWindow = id => { window.__closedWindow = id; disposeWebampMusic(id); };
		window.renderMusicPlayer('music-window');
	}`)
	if err := page.Timeout(5 * time.Second).Wait(rod.Eval(`() => typeof window.__releaseFiles === 'function'`)); err != nil {
		state := page.MustEval(`() => JSON.stringify({ render: typeof window.renderMusicPlayer, host: !!document.querySelector('.vd-webamp-launcher'), status: document.querySelector('[data-status]')?.textContent || '', release: typeof window.__releaseFiles, errors: window.__runtimeErrors })`).Str()
		t.Fatalf("music launcher did not start its file scan: %v %s", err, state)
	}
	if !page.MustEval(`() => [...document.querySelectorAll('[data-webamp-action]'), document.querySelector('[data-webamp-volume]')].every(control => control.disabled)`).Bool() {
		t.Fatal("Webamp controls were enabled before the player loaded")
	}
	page.MustEval(`() => window.__releaseFiles()`)
	page.Timeout(8 * time.Second).MustWait(`() => document.querySelector('#vd-webamp-host')?.dataset.fixtureWebamp === 'ready' && !document.querySelector('[data-webamp-action="play"]').disabled`)

	if result := page.MustEval(`() => {
		const group = document.querySelector('.vd-webamp-launcher-actions');
		const help = document.getElementById(group.getAttribute('aria-describedby'));
		const controls = [...group.querySelectorAll('button')];
		const volume = document.querySelector('[data-webamp-volume]');
		const label = volume.closest('label');
		const widths = [...controls, volume].map(control => control.getBoundingClientRect());
		if (group.getAttribute('role') !== 'group' || !help?.textContent.trim()) return 'missing labelled group or keyboard help';
		if (controls.length !== 5 || controls.some(button => button.tagName !== 'BUTTON' || button.tabIndex < 0 || !button.textContent.trim() || button.disabled)) return 'playback controls are not named, focusable buttons';
		if (volume.type !== 'range' || volume.tabIndex < 0 || !label.textContent.includes('desktop.audio_player_volume')) return 'volume is not a named keyboard slider';
		if (widths.some(rect => rect.height < 44 || rect.left < -1 || rect.right > innerWidth + 1)) return 'a playback control misses the 44px target or viewport';
		return '';
	}`).Str(); result != "" {
		t.Fatal(result)
	}

	page.MustEval(`() => {
		document.querySelector('[data-webamp-action="play"]').click();
		document.querySelector('[data-webamp-action="pause"]').click();
		document.querySelector('[data-webamp-action="playlist"]').click();
		const equalizer = document.querySelector('[data-webamp-action="equalizer"]');
		equalizer.click(); equalizer.click();
	}`)
	page.MustElement(`[data-webamp-volume]`).MustFocus()
	page.Keyboard.MustType(input.ArrowRight)
	if got := page.MustEval(`() => JSON.stringify(state.webampMusic.instance.calls)`).Str(); !strings.Contains(got, `"method":"play"`) || !strings.Contains(got, `"method":"pause"`) || !strings.Contains(got, `"type":"TOGGLE_WINDOW","windowId":"playlist"`) || strings.Count(got, `"type":"TOGGLE_WINDOW","windowId":"equalizer"`) != 2 || !strings.Contains(got, `"method":"volume","value":51`) {
		t.Fatalf("accessible controls did not reach Webamp: %s", got)
	}
	page.MustEval(`() => document.querySelector('[data-webamp-action="close"]').click()`)
	if got := page.MustEval(`() => JSON.stringify({ closed: window.__closedWindow, active: !!state.webampMusic })`).Str(); got != `{"closed":"music-window","active":false}` {
		t.Fatalf("close control did not close the Webamp owner: %s", got)
	}
}

const webampAccessibilityFixtureModule = `let latest;
export default class Webamp {
  static browserIsSupported() { return true; }
  constructor() {
    this.calls = [];
    this.volume = 50;
    this.listeners = new Set();
    this.store = {
      getState: () => ({ media: { volume: this.volume } }),
      subscribe: listener => { this.listeners.add(listener); return () => this.listeners.delete(listener); },
      dispatch: action => { this.calls.push(action); }
    };
    latest = this;
  }
  async renderWhenReady(host) { host.dataset.fixtureWebamp = 'ready'; }
  onClose(callback) { this.closeCallback = callback; return () => { this.closeCallback = null; }; }
  play() { this.calls.push({ method: 'play' }); }
  pause() { this.calls.push({ method: 'pause' }); }
  setVolume(value) { this.volume = value; this.calls.push({ method: 'volume', value }); this.listeners.forEach(listener => listener()); }
  setTracksToPlay() {}
  reopen() {}
  dispose() {}
}`
