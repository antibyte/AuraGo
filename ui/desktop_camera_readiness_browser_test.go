package ui

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestDesktopCameraCaptureRequiresUsableFrameBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowser(t)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = w.Write([]byte("<!doctype html><html><body><div id=\"host\"></div></body></html>"))
	}))
	t.Cleanup(server.Close)
	page := browser.MustPage(server.URL + "/")
	t.Cleanup(func() { _ = page.Close() })
	if err := page.AddScriptTag("", normalizeAssetText(mustReadUIFile(t, "js/desktop/apps/camera.js"))); err != nil {
		t.Fatalf("load camera: %v", err)
	}
	page.MustEval(`() => {
		window.__cameraAttempts = 0;
		window.__recordStarts = 0;
		window.__menuItems = [];
		navigator.mediaDevices.getUserMedia = () => {
			window.__cameraAttempts += 1;
			if (window.__cameraAttempts === 1) return Promise.reject(Object.assign(new Error('no camera'), { name: 'NotFoundError' }));
			const canvas = document.createElement('canvas');
			canvas.width = 320; canvas.height = 180;
			canvas.getContext('2d').fillRect(0, 0, canvas.width, canvas.height);
			return Promise.resolve(canvas.captureStream(15));
		};
		navigator.mediaDevices.enumerateDevices = () => Promise.resolve([]);
		const originalAdd = navigator.mediaDevices.addEventListener.bind(navigator.mediaDevices);
		navigator.mediaDevices.addEventListener = (type, fn) => { if (type !== 'devicechange') originalAdd(type, fn); };
		navigator.mediaDevices.removeEventListener = () => {};
		window.MediaRecorder = class {
			constructor() { this.mimeType = 'video/webm'; this.listeners = {}; }
			static isTypeSupported() { return false; }
			addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
			start() { window.__recordStarts += 1; }
			stop() { (this.listeners.stop || []).forEach(fn => fn()); }
		};
		const host = document.getElementById('host');
		window.CameraApp.render(host, 'readiness', {
			t: key => key, esc: value => String(value == null ? '' : value), iconMarkup: () => '<i></i>',
			notify() {}, setWindowMenus() {}, clearWindowMenus() {},
			showContextMenu(x, y, items) { window.__menuItems = items; }, wireContextMenuBoundary() {}
		});
		const video = host.querySelector('[data-video]');
		window.__frameReady = false;
		Object.defineProperties(video, {
			readyState: { configurable: true, get: () => window.__frameReady ? 2 : 0 },
			videoWidth: { configurable: true, get: () => window.__frameReady ? 320 : 0 },
			videoHeight: { configurable: true, get: () => window.__frameReady ? 180 : 0 }
		});
	}`)
	page.Timeout(5 * time.Second).MustWait(`() => {
		const error = document.querySelector('[data-error]');
		const retry = document.querySelector('[data-action="retry"]');
		return !error.hidden && !retry.disabled && window.__cameraAttempts === 1;
	}`)
	if !page.MustEval(`() => {
		const capture = document.querySelector('[data-action="capture"]');
		const host = document.getElementById('host');
		host.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
		return capture.disabled && document.querySelector('[data-action="retry"]').closest('[hidden]') === null
			&& !!window.__menuItems[0] && window.__menuItems[0].disabled;
	}`).Bool() {
		t.Fatal("missing camera left a capture route enabled or hid its retry")
	}

	page.MustEval(`() => {
		const host = document.getElementById('host');
		host.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true }));
		host.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', bubbles: true, cancelable: true }));
	}`)
	if got := page.MustEval(`() => JSON.stringify({ starts: window.__recordStarts, mode: document.querySelector('.camera-app').dataset.mode })`).Str(); got != `{"starts":0,"mode":"photo"}` {
		t.Fatalf("shortcuts acted without a camera: %s", got)
	}

	clickSel(t, page, `[data-action="retry"]`)
	page.Timeout(5 * time.Second).MustWait(`() => window.__cameraAttempts === 2 && !!document.querySelector('[data-video]').srcObject`)
	if !page.MustEval(`() => document.querySelector('[data-action="capture"]').disabled`).Bool() {
		t.Fatal("capture enabled before the first usable frame")
	}
	page.MustEval(`() => {
		const host = document.getElementById('host');
		host.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
		window.__frameReady = true;
		document.querySelector('[data-video]').dispatchEvent(new Event('loadeddata'));
		host.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
	}`)
	page.Timeout(5 * time.Second).MustWait(`() => !document.querySelector('[data-action="capture"]').disabled`)
	if page.MustEval(`() => !!window.__menuItems[0]?.disabled`).Bool() {
		t.Fatal("context-menu capture stayed disabled after a usable frame")
	}
	page.MustEval(`() => {
		const host = document.getElementById('host');
		host.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', bubbles: true, cancelable: true }));
	}`)
	if got := page.MustEval(`() => JSON.stringify({ starts: window.__recordStarts, mode: document.querySelector('.camera-app').dataset.mode })`).Str(); got != `{"starts":0,"mode":"video"}` {
		t.Fatalf("camera started recording without an explicit capture action: %s", got)
	}
	page.MustEval(`() => document.getElementById('host').dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true }))`)
	if got := page.MustEval(`() => window.__recordStarts`).Int(); got != 1 {
		t.Fatalf("explicit Space did not start recording exactly once: %d", got)
	}
	page.MustEval(`() => window.CameraApp.dispose('readiness')`)
}
