package ui

import (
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
		help := strings.TrimSpace(words["desktop.winamp_keyboard_help"])
		if help == "" {
			t.Errorf("%s locale is missing Webamp keyboard help", locale)
		} else if locale != "en" && help == englishHelp {
			t.Errorf("%s locale reuses the English Webamp keyboard help", locale)
		}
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
	if err := page.AddScriptTag("", normalizeAssetText(mustReadUIFile(t, "js/desktop/apps/planning-gallery-music.js"))); err != nil {
		t.Fatalf("load Music Player source: %v", err)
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
