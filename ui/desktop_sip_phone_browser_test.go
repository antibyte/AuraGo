package ui

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/go-rod/rod"
)

func TestDesktopSIPPhoneKeypadFocusBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowser(t)
	for _, theme := range []string{"standard", "fruity"} {
		t.Run(theme, func(t *testing.T) {
			page := browser.MustPage()
			defer page.MustClose()
			page.MustSetViewport(390, 844, 1, true)
			page.MustEval(`theme => {
				document.body.dataset.theme = theme;
				document.body.innerHTML = '<div id="phone"></div>';
				window.phoneState = {
					appState: {status: {enabled: true, registered: true}, capabilities: {dial: true}},
					preferences: {favorites: []}, call: null, secureContext: true
				};
				window.dialed = [];
				window.SipPhoneRuntime = {
					getState: () => phoneState,
					subscribe: fn => { fn(phoneState); return () => {}; },
					initialize: () => {}, refreshDevices: async () => {},
					dial: async target => { dialed.push(target); }
				};
			}`, theme)
			page.MustEval(`() => {` + readDesktopAssetText(t, "js/desktop/apps/sip-phone.js") + `}`)
			page.MustEval(`async () => {
				SipPhoneApp.render(document.querySelector('#phone'), 'test-phone', {
					t: key => key, esc: value => String(value || ''), iconMarkup: () => '',
					api: async () => []
				});
				await Promise.resolve();
				window.targetFocusCount = 0;
				document.querySelector('[data-sip-phone="target"]').addEventListener('focus', () => targetFocusCount++);
			}`)
			page.MustElement(`[data-sip-digit="1"]`).MustClick()
			page.MustElement(`[data-sip-digit="2"]`).MustClick()
			page.MustElement(`[data-sip-phone-action="backspace"]`).MustClick()
			page.MustEval(`async () => {
				const zero = document.querySelector('[data-sip-digit="0"]');
				zero.dispatchEvent(new PointerEvent('pointerdown', {pointerType: 'touch'}));
				await new Promise(resolve => setTimeout(resolve, 600));
				zero.dispatchEvent(new PointerEvent('pointerup', {pointerType: 'touch'}));
				zero.click();
			}`)
			if !page.MustEval(`() => document.querySelector('[data-sip-phone="target"]').value === '1+' && targetFocusCount === 0`).Bool() {
				t.Fatal("keypad digits, backspace or long-press focused the number field or changed the wrong digits")
			}
			page.MustElement(`[data-sip-phone-action="dial"]`).MustClick()
			if !page.MustEval(`() => dialed[0] === '1+' && targetFocusCount === 0`).Bool() {
				t.Fatal("dial must use the keypad value without focusing the number field")
			}
			page.MustElement(`[data-sip-phone="target"]`).MustClick().MustInput("sip:alice@example.test")
			page.MustEval(`() => document.querySelector('[data-sip-phone="target"]').dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter'}))`)
			if !page.MustEval(`() => targetFocusCount > 0 && dialed[1].includes('sip:alice@example.test')`).Bool() {
				t.Fatal("explicit number-field editing and Enter dialing must remain available")
			}
			page.MustEval(`() => SipPhoneApp.dispose('test-phone')`)
		})
	}
}

// TestDesktopSIPPhoneLaunchDialBrowser covers the People handoff: a launch
// context with a dial value preselects the number on the keypad, the app's
// open() handler re-selects it in an already mounted phone without dialing,
// and the keypad view is reachable again after the preselect.
func TestDesktopSIPPhoneLaunchDialBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowser(t)
	page := browser.MustPage()
	defer page.MustClose()
	page.MustSetViewport(390, 844, 1, true)
	page.MustEval(`() => {
		document.body.innerHTML = '<div id="phone"></div>';
		window.phoneState = {
			appState: {status: {enabled: true, registered: true}, capabilities: {dial: true}},
			preferences: {favorites: []}, call: null, secureContext: true
		};
		window.dialed = [];
		window.SipPhoneRuntime = {
			getState: () => phoneState,
			subscribe: fn => { fn(phoneState); return () => {}; },
			initialize: () => {}, refreshDevices: async () => {},
			dial: async target => { dialed.push(target); }
		};
	}`)
	page.MustEval(`() => {` + readDesktopAssetText(t, "js/desktop/apps/sip-phone.js") + `}`)
	page.MustEval(`async () => {
		SipPhoneApp.render(document.querySelector('#phone'), 'test-phone', {
			t: key => key, esc: value => String(value || ''), iconMarkup: () => '',
			api: async () => [], dial: '+49 30 123456'
		});
		await Promise.resolve();
	}`)
	if !page.MustEval(`() => document.querySelector('[data-sip-phone="target"]').value === '+49 30 123456' && document.querySelector('[data-sip-tab="keypad"]').classList.contains('is-active')`).Bool() {
		t.Fatal("a dial launch context must preselect the number on the keypad view")
	}
	page.MustEval(`() => SipPhoneApp.open('test-phone', { dial: 'sip:ada@example.test' })`)
	if !page.MustEval(`() => document.querySelector('[data-sip-phone="target"]').value === 'sip:ada@example.test' && dialed.length === 0`).Bool() {
		t.Fatal("open() must re-select the number without dialing it")
	}
	page.MustEval(`() => {
		const contactsTab = document.querySelector('[data-sip-tab="contacts"]');
		contactsTab.click();
		SipPhoneApp.open('test-phone', { dial: '102' });
	}`)
	if !page.MustEval(`() => document.querySelector('[data-sip-phone="target"]').value === '102' && document.querySelector('[data-sip-tab="keypad"]').classList.contains('is-active')`).Bool() {
		t.Fatal("open() must return from any tab to the keypad with the dial value")
	}
	page.MustEval(`() => {
		SipPhoneApp.open('test-phone', {});
		SipPhoneApp.open('missing-window', { dial: '103' });
	}`)
	if !page.MustEval(`() => document.querySelector('[data-sip-phone="target"]').value === '102' && dialed.length === 0`).Bool() {
		t.Fatal("open() without a dial value must keep the current keypad value and never dial")
	}
	page.MustEval(`() => SipPhoneApp.dispose('test-phone')`)
	page.MustEval(`async () => {
		SipPhoneApp.render(document.querySelector('#phone'), 'test-phone', {
			t: key => key, esc: value => String(value || ''), iconMarkup: () => '',
			api: async () => []
		});
		await Promise.resolve();
	}`)
	if !page.MustEval(`() => document.querySelector('[data-sip-phone="target"]').value === ''`).Bool() {
		t.Fatal("mounting without a dial context must open with an empty keypad value")
	}
	page.MustEval(`() => SipPhoneApp.dispose('test-phone')`)
}

func newSIPPhonePolishPage(t *testing.T, browser *rod.Browser, width, height int, contactMode string) *rod.Page {
	t.Helper()
	page := browser.MustPage()
	page.MustSetViewport(width, height, 1, true)
	page.MustSetDocumentContent(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="phone"></div></body></html>`)
	fixtureCSS := `
		:root { color-scheme: dark; }
		html, body { width: 100%; height: 100%; margin: 0; overflow: hidden; }
		body { background: #11141b; }
		#phone { width: 100vw; height: 100vh; }
	`
	if err := page.AddStyleTag("", fixtureCSS+readDesktopAssetText(t, "css/desktop-app-sip-phone.css")); err != nil {
		t.Fatalf("install SIP phone stylesheet: %v", err)
	}
	page.MustEval(`() => {
		document.body.dataset.theme = 'standard';
		document.body.dataset.scheme = 'dark';
	}`)
	page.MustEval(`mode => {
		window.sipTestState = {
			appState: {
				status: {enabled: true, registered: true, bind_address: 'sip:owner@example.test'},
				capabilities: {dial: true},
				recent_calls: [{
					remote_party: 'sip:history@example.test',
					direction: 'outbound',
					state: 'ended',
					started_at: '2026-11-29T10:00:00.000Z',
					answered_at: '2026-11-29T10:00:05.000Z',
					ended_at: '2026-11-29T10:02:05.000Z'
				}]
			},
			preferences: {favorites: [], volume: 0.4, input_device: '', output_device: '', ringtone_enabled: true},
			devices: {inputs: [], outputs: []},
			sinkSelectionSupported: false,
			call: null,
			secureContext: true,
			phase: 'idle',
			muted: false,
			observer: false
		};
		window.sipTestListeners = new Set();
		window.sipTestNotifications = [];
		window.sipTestClipboard = [];
		window.sipTestDialCalls = [];
		window.sipTestAnswerCalls = [];
		window.sipTestMuteCalls = [];
		window.sipTestDTMFCalls = [];
		window.sipTestVolumeCalls = [];
		window.sipTestPreferenceCalls = [];
		window.sipTestHangupCalls = [];
		window.sipTestTranslations = {
			'desktop.sip_phone_app_name': 'Phone',
			'desktop.sip_phone_contacts_empty': 'Localized empty contacts',
			'desktop.sip_phone_contacts_no_results': 'Localized no matching contacts',
			'desktop.clear': 'Localized clear',
			'desktop.retry': 'Localized retry',
			'desktop.copied': 'Localized copied',
			'desktop.saved': 'Localized saved',
			'desktop.loading': 'Localized loading',
			'desktop.load_failed': 'Localized load failure'
		};
		window.sipTestEmit = () => {
			for (const listener of Array.from(sipTestListeners)) listener(sipTestState);
		};
		window.sipTestContext = api => ({
			t: key => sipTestTranslations[key] || key,
			esc: value => String(value == null ? '' : value).replace(/[&<>"']/g, char => ({
				'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
			}[char])),
			iconMarkup: () => '',
			api,
			notify: note => sipTestNotifications.push(note)
		});
		Object.defineProperty(navigator, 'clipboard', {
			configurable: true,
			value: {writeText: value => {
				sipTestClipboard.push(String(value));
				return Promise.resolve();
			}}
		});
		window.sipTestMakeContactAPI = () => {
			const requests = [];
			return {
				requests,
				api: () => new Promise((resolve, reject) => requests.push({resolve, reject}))
			};
		};
		window.sipTestContacts = sipTestMakeContactAPI();
		window.sipTestContactAPI = mode === 'queue' ? sipTestContacts.api : () => new Promise(() => {});
		window.sipTestResolveContacts = (index, contacts) => sipTestContacts.requests[index].resolve({contacts});
		window.sipTestRejectContacts = (index, error) => sipTestContacts.requests[index].reject(error);
		window.sipTestFlush = async () => {
			for (let i = 0; i < 5; i++) await Promise.resolve();
		};
		window.SipPhoneRuntime = {
			getState: () => sipTestState,
			subscribe: listener => {
				sipTestListeners.add(listener);
				listener(sipTestState);
				return () => sipTestListeners.delete(listener);
			},
			initialize: () => {},
			refreshDevices: () => Promise.resolve(),
			dial: target => {
				sipTestDialCalls.push(target);
				sipTestState = {...sipTestState, phase: 'preparing'};
				sipTestEmit();
				return new Promise(resolve => {
					window.sipTestFinishDial = () => {
						sipTestState = {...sipTestState, phase: 'idle'};
						sipTestEmit();
						resolve();
					};
				});
			},
			answer: () => {
				sipTestAnswerCalls.push(true);
				sipTestState = {...sipTestState, phase: 'preparing'};
				sipTestEmit();
				return new Promise(resolve => {
					window.sipTestFinishAnswer = () => {
						sipTestState = {...sipTestState, phase: 'idle'};
						sipTestEmit();
						resolve();
					};
				});
			},
			setVolume: value => {
				sipTestVolumeCalls.push(String(value));
				sipTestState = {...sipTestState, preferences: {...sipTestState.preferences, volume: Number(value)}};
				sipTestEmit();
				return Promise.resolve();
			},
			setMuted: muted => {
				sipTestMuteCalls.push(muted);
				sipTestState = {...sipTestState, muted};
				sipTestEmit();
				return Promise.resolve();
			},
			sendDTMF: digit => {
				sipTestDTMFCalls.push(digit);
				return Promise.resolve();
			},
			setPreferences: preferences => {
				sipTestPreferenceCalls.push(preferences);
				sipTestState = {...sipTestState, preferences: {...sipTestState.preferences, ...preferences}};
				sipTestEmit();
				return Promise.resolve();
			},
			hangup: () => {
				sipTestHangupCalls.push(true);
				return Promise.resolve();
			},
			reject: () => Promise.resolve(),
			enableAudio: () => Promise.resolve(),
			setInputDevice: () => Promise.resolve(),
			setOutputDevice: () => Promise.resolve()
		};
	}`, contactMode)
	page.MustEval(`() => {` + readDesktopAssetText(t, "js/desktop/apps/sip-phone.js") + `}`)
	return page
}

func saveSIPPhonePolishScreenshot(t *testing.T, page *rod.Page, name string) {
	t.Helper()
	dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR")
	if dir == "" {
		return
	}
	if err := os.MkdirAll(dir, 0755); err != nil {
		t.Fatalf("create SIP phone artifact directory: %v", err)
	}
	page.MustScreenshot(filepath.Join(dir, name))
}

func assertSIPPhoneNoHorizontalOverflow(t *testing.T, page *rod.Page) {
	t.Helper()
	result := page.MustEval(`() => {
		const root = document.querySelector('#phone .sip-phone');
		const screen = document.querySelector('#phone .sip-phone-screen');
		if (!root || !screen) return {ok: false, reason: 'missing phone'};
		const bounds = screen.getBoundingClientRect();
		const offenders = Array.from(screen.querySelectorAll('*')).map(element => {
			const rect = element.getBoundingClientRect();
			return {element, rect};
		}).filter(({rect}) => rect.width > 0 && (rect.right > bounds.right + 1 || rect.left < bounds.left - 1))
			.slice(0, 12).map(({element, rect}) => ({
				tag: element.tagName,
				className: String(element.className || ''),
				text: String(element.textContent || '').trim().slice(0, 80),
				left: Math.round(rect.left),
				right: Math.round(rect.right),
				width: Math.round(rect.width)
			}));
		const metrics = {
			viewport: window.innerWidth,
			document: document.documentElement.scrollWidth,
			rootClient: root.clientWidth,
			rootScroll: root.scrollWidth,
			screenClient: screen.clientWidth,
			screenScroll: screen.scrollWidth,
			offenders
		};
		return {
			ok: document.documentElement.scrollWidth <= window.innerWidth + 1 &&
				root.scrollWidth <= root.clientWidth + 1 &&
				screen.scrollWidth <= screen.clientWidth + 1,
			metrics
		};
	}`)
	if !result.Get("ok").Bool() {
		t.Fatalf("SIP phone must not overflow horizontally: %s", result.JSON("", ""))
	}
}

// The phone screen must never reach past the device frame. Its corner arc has
// to stay concentric with the chassis corner, and the clip wrapper keeps that
// true even when the screen itself is painted with square corners.
func TestDesktopSIPPhoneScreenCornersStayInsideDeviceFrameBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowser(t)
	page := newSIPPhonePolishPage(t, browser, 900, 900, "hold")
	defer page.MustClose()
	defer page.MustEval(`() => SipPhoneApp.dispose('test-phone')`)
	page.MustEval(`() => SipPhoneApp.render(document.querySelector('#phone'), 'test-phone', sipTestContext(sipTestContactAPI))`)
	waitForJSBool(t, page, `() => !!document.querySelector('[data-sip-tab="keypad"]')`)

	result := page.MustEval(`() => {
		const device = document.querySelector('#phone .sip-phone-device');
		const clip = document.querySelector('#phone .sip-phone-screen-clip');
		const screen = document.querySelector('#phone .sip-phone-screen');
		const statusBar = document.querySelector('#phone .sip-phone-statusbar');
		if (!device || !clip || !screen || !statusBar) return {ok: false, reason: 'missing phone parts'};
		const radius = element => parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0;
		const deviceRect = device.getBoundingClientRect();
		const clipRect = clip.getBoundingClientRect();
		const screenRect = screen.getBoundingClientRect();
		const statusRect = statusBar.getBoundingClientRect();
		const deviceRadius = radius(device);
		const clipRadius = radius(clip);
		const screenRadius = radius(screen);
		const statusRadius = radius(statusBar);
		const centre = (rect, value) => [rect.left + value, rect.top + value];
		const deviceCentre = centre(deviceRect, deviceRadius);
		const clipCentre = centre(clipRect, clipRadius);
		const screenCentre = centre(screenRect, screenRadius);
		const near = (left, right) => Math.abs(left - right) <= 1;
		// A backdrop filter paints its own rectangle and ignores the rounded
		// clip of the screen, so the status bar has to carry the screen radius
		// itself. Its painted arc must therefore stay inside the chassis.
		const usedStatusRadius = Math.min(statusRadius, statusRect.height);
		const statusCentre = centre(statusRect, usedStatusRadius);
		const centreDistance = Math.hypot(statusCentre[0] - deviceCentre[0], statusCentre[1] - deviceCentre[1]);
		return {
			ok: deviceRadius > 0 && clipRadius > 0 && screenRadius > 0 &&
				near(clipCentre[0], deviceCentre[0]) && near(clipCentre[1], deviceCentre[1]) &&
				near(screenCentre[0], deviceCentre[0]) && near(screenCentre[1], deviceCentre[1]) &&
				getComputedStyle(clip).overflow === 'hidden' &&
				statusRadius > 0 && centreDistance + usedStatusRadius <= deviceRadius + 1,
			deviceRadius,
			clipRadius,
			screenRadius,
			statusRadius,
			usedStatusRadius,
			deviceCentre,
			clipCentre,
			screenCentre,
			statusCentre,
			centreDistance: Math.round(centreDistance * 100) / 100,
			clipOverflow: getComputedStyle(clip).overflow
		};
	}`)
	if !result.Get("ok").Bool() {
		t.Fatalf("SIP phone screen corners must stay concentric with the device frame: %s", result.JSON("", ""))
	}
}

func TestDesktopSIPPhoneInteractionPolishBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowser(t)
	for _, size := range []struct {
		name          string
		width, height int
	}{
		{name: "390x620", width: 390, height: 620},
		{name: "320x568", width: 320, height: 568},
	} {
		t.Run(size.name, func(t *testing.T) {
			page := newSIPPhonePolishPage(t, browser, size.width, size.height, "hold")
			defer page.MustClose()
			defer page.MustEval(`() => SipPhoneApp.dispose('test-phone')`)
			page.MustEval(`() => SipPhoneApp.render(document.querySelector('#phone'), 'test-phone', sipTestContext(sipTestContactAPI))`)
			waitForJSBool(t, page, `() => !!document.querySelector('[data-sip-tab="keypad"]')`)

			if !page.MustEval(`() => {
				const root = document.querySelector('#phone .sip-phone');
				const device = document.querySelector('#phone .sip-phone-device');
				return getComputedStyle(root).display === 'flex' &&
					getComputedStyle(root).containerType === 'size' &&
					getComputedStyle(device).borderRadius === '0px';
			}`).Bool() {
				t.Fatal("browser fixture must load the real narrow-screen SIP phone CSS")
			}
			assertSIPPhoneNoHorizontalOverflow(t, page)

			if !page.MustEval(`() => {
				const tabs = Array.from(document.querySelectorAll('#phone [role="tab"]'));
				const list = document.querySelector('#phone [role="tablist"]');
				const panel = document.querySelector('#phone [role="tabpanel"]');
				if (!list || !panel || tabs.length !== 5) return false;
				const active = tabs.find(tab => tab.getAttribute('aria-selected') === 'true');
				if (!active || panel.getAttribute('aria-labelledby') !== active.id) return false;
				if (!tabs.every(tab => tab.getAttribute('aria-controls') === panel.id &&
					tab.tabIndex === (tab === active ? 0 : -1))) return false;
				const press = (tab, key) => {
					tab.focus();
					tab.dispatchEvent(new KeyboardEvent('keydown', {key, bubbles: true, cancelable: true}));
					return document.activeElement && document.activeElement.dataset.sipTab;
				};
				const keypad = tabs.find(tab => tab.dataset.sipTab === 'keypad');
				return press(keypad, 'ArrowLeft') === 'contacts' &&
					press(document.activeElement, 'ArrowRight') === 'keypad' &&
					press(document.activeElement, 'Home') === 'favorites' &&
					press(document.activeElement, 'End') === 'settings';
			}`).Bool() {
				t.Fatal("SIP tabs need linked tabpanel semantics, roving tabindex and Arrow/Home/End navigation")
			}
			page.MustEval(`() => document.querySelector('[data-sip-tab="keypad"]').click()`)
			if size.width == 390 {
				saveSIPPhonePolishScreenshot(t, page, "sip-phone-keypad.png")
			}

			page.MustEval(`() => {
				const input = document.querySelector('[data-sip-phone="target"]');
				input.value = 'sip:favorite@example.test';
				input.dispatchEvent(new Event('input', {bubbles: true}));
				document.querySelector('[data-sip-phone-action="favorite"]').click();
			}`)
			waitForJSBool(t, page, `() => sipTestPreferenceCalls.length === 1 && sipTestNotifications.length === 1`)
			if !page.MustEval(`() => sipTestPreferenceCalls[0].favorites[0].target === 'sip:favorite@example.test' &&
				typeof sipTestNotifications[0].message === 'string' && sipTestNotifications[0].message.length > 0`).Bool() {
				t.Fatal("favorite feedback must update preferences and notify the user")
			}
			page.MustEval(`() => document.querySelector('[data-sip-tab="recents"]').click()`)
			waitForJSBool(t, page, `() => !!document.querySelector('[data-sip-copy]')`)
			page.MustEval(`() => document.querySelector('[data-sip-copy]').click()`)
			waitForJSBool(t, page, `() => sipTestClipboard.length === 1 && sipTestNotifications.length === 2`)
			if !page.MustEval(`() => sipTestClipboard[0] === 'sip:history@example.test' &&
				sipTestNotifications[1].message === sipTestTranslations['desktop.copied']`).Bool() {
				t.Fatal("copy must write the number and report localized feedback through notify")
			}
			page.MustEval(`() => document.querySelector('[data-sip-tab="keypad"]').click()`)

			page.MustEval(`() => {
				const input = document.querySelector('[data-sip-phone="target"]');
				input.value = 'sip:alice@example.test';
				input.dispatchEvent(new Event('input', {bubbles: true}));
				const dial = () => document.querySelector('[data-sip-phone-action="dial"]');
				dial().click();
				dial().click();
			}`)
			if !page.MustEval(`() => {
				const button = document.querySelector('[data-sip-phone-action="dial"]');
				return sipTestDialCalls.length === 1 && sipTestDialCalls[0] === 'sip:alice@example.test' &&
					button.getAttribute('aria-busy') === 'true' && button.getAttribute('aria-disabled') === 'true';
			}`).Bool() {
				t.Fatal("preparing Dial must expose busy/disabled ARIA and reject duplicate submissions")
			}
			page.MustEval(`() => sipTestFinishDial()`)
			waitForJSBool(t, page, `() => document.querySelector('[data-sip-phone-action="dial"]').getAttribute('aria-busy') === 'false'`)

			if !page.MustEval(`() => {
				const uri = 'sip:' + 'x'.repeat(180) + '@example.test';
				const input = document.querySelector('[data-sip-phone="target"]');
				input.value = uri;
				input.dispatchEvent(new Event('input', {bubbles: true}));
				const screen = document.querySelector('.sip-phone-screen').getBoundingClientRect();
				const target = document.querySelector('.sip-phone-target').getBoundingClientRect();
				return input.value === uri && target.left >= screen.left - 1 && target.right <= screen.right + 1 &&
					document.documentElement.scrollWidth <= window.innerWidth + 1;
			}`).Bool() {
				t.Fatal("a long unbroken SIP URI must remain contained by the phone screen")
			}
			assertSIPPhoneNoHorizontalOverflow(t, page)

			page.MustEval(`() => {
				sipTestState = {
					...sipTestState,
					call: {id: 'call-incoming', remote_party: 'sip:incoming@example.test', direction: 'inbound', state: 'ringing'},
					phase: 'idle'
				};
				sipTestEmit();
			}`)
			waitForJSBool(t, page, `() => !!document.querySelector('[data-sip-phone-action="answer"]')`)
			page.MustEval(`() => {
				const answer = () => document.querySelector('[data-sip-phone-action="answer"]');
				answer().click();
				answer().click();
			}`)
			if !page.MustEval(`() => {
				const answer = document.querySelector('[data-sip-phone-action="answer"]');
				return sipTestAnswerCalls.length === 1 && answer.getAttribute('aria-busy') === 'true' &&
					answer.getAttribute('aria-disabled') === 'true';
			}`).Bool() {
				t.Fatal("preparing Answer must expose busy/disabled ARIA and reject duplicate submissions")
			}
			page.MustEval(`() => sipTestFinishAnswer()`)
			waitForJSBool(t, page, `() => document.querySelector('[data-sip-phone-action="answer"]').getAttribute('aria-busy') === 'false'`)

			page.MustEval(`() => {
				const uri = 'sip:' + 'active'.repeat(30) + '@example.test';
				sipTestState = {
					...sipTestState,
					call: {id: 'call-polish', remote_party: uri, direction: 'outbound', state: 'active', answered_at: new Date().toISOString()},
					muted: false,
					phase: 'idle'
				};
				sipTestEmit();
			}`)
			waitForJSBool(t, page, `() => !!document.querySelector('[data-sip-phone="volume"]')`)
			activeCall := page.MustEval(`() => {
				const mute = document.querySelector('[data-sip-phone-action="mute"]');
				const keypad = document.querySelector('[data-sip-phone-action="toggle-keypad"]');
				const controlled = document.getElementById(keypad.getAttribute('aria-controls'));
				const heading = document.querySelector('.sip-phone-active-call > h1');
				const screen = document.querySelector('.sip-phone-screen');
				if (!heading || !screen) return {ok: false, html: document.querySelector('.sip-phone-active-call')?.innerHTML || ''};
				const headingRect = heading.getBoundingClientRect();
				const screenRect = screen.getBoundingClientRect();
				return {
					ok: mute.getAttribute('aria-pressed') === 'false' &&
						keypad.getAttribute('aria-expanded') === 'false' && controlled && controlled.hidden &&
						headingRect.left >= screenRect.left - 1 && headingRect.right <= screenRect.right + 1 &&
						getComputedStyle(heading).overflowWrap === 'anywhere'
				};
			}`)
			if !activeCall.Get("ok").Bool() {
				t.Fatalf("active call needs Mute/Keypad ARIA and contained long-party text: %s", activeCall.JSON("", ""))
			}
			if !page.MustEval(`() => {
				const volume = document.querySelector('[data-sip-phone="volume"]');
				window.sipTestVolumeNode = volume;
				volume.focus();
				volume.value = '0.65';
				volume.dispatchEvent(new Event('input', {bubbles: true}));
				return document.querySelector('[data-sip-phone="volume"]') === sipTestVolumeNode &&
					document.activeElement === sipTestVolumeNode && sipTestVolumeNode.value === '0.65' &&
					sipTestVolumeNode.getAttribute('aria-valuetext') === '65 %' &&
					sipTestVolumeCalls[sipTestVolumeCalls.length - 1] === '0.65';
			}`).Bool() {
				t.Fatal("synchronous volume emits must preserve the range node, focus, value and percentage aria-valuetext")
			}
			page.MustEval(`() => {
				document.querySelector('[data-sip-phone="volume"]').focus();
				sipTestState = {
					...sipTestState,
					appState: {
						...sipTestState.appState,
						status: {...sipTestState.appState.status, bind_address: 'sip:same-call-rerender@example.test'}
					}
				};
				sipTestEmit();
			}`)
			waitForJSBool(t, page, `() => {
				const volume = document.querySelector('#phone [data-sip-phone="volume"]');
				return document.activeElement === volume && volume.dataset.sipFocusKey === 'volume';
			}`)
			page.MustEval(`() => document.querySelector('[data-sip-phone-action="mute"]').click()`)
			waitForJSBool(t, page, `() => document.querySelector('[data-sip-phone-action="mute"]').getAttribute('aria-pressed') === 'true'`)
			if !page.MustEval(`() => sipTestMuteCalls[sipTestMuteCalls.length - 1] === true`).Bool() {
				t.Fatal("Mute must publish its active state")
			}
			page.MustEval(`() => document.querySelector('[data-sip-phone-action="toggle-keypad"]').click()`)
			if !page.MustEval(`() => {
				const keypad = document.querySelector('[data-sip-phone-action="toggle-keypad"]');
				const controlled = document.getElementById(keypad.getAttribute('aria-controls'));
				return keypad.getAttribute('aria-expanded') === 'true' && controlled && !controlled.hidden;
			}`).Bool() {
				t.Fatal("Keypad must expand its controlled active-call keypad")
			}
			page.MustEval(`() => document.querySelector('[data-sip-digit="5"]').click()`)
			if !page.MustEval(`() => sipTestDTMFCalls[sipTestDTMFCalls.length - 1] === '5'`).Bool() {
				t.Fatal("an active call must send DTMF digits")
			}
			if size.width == 390 {
				saveSIPPhonePolishScreenshot(t, page, "sip-phone-active-call.png")
			}
			assertSIPPhoneNoHorizontalOverflow(t, page)

			page.MustEval(`() => {
				sipTestState = {...sipTestState, observer: true};
				sipTestEmit();
			}`)
			waitForJSBool(t, page, `() => document.querySelector('[data-sip-phone-action="mute"]').disabled &&
				document.querySelector('[data-sip-phone-action="toggle-keypad"]').disabled &&
				document.querySelector('[data-sip-phone="volume"]').disabled`)
			if !page.MustEval(`() => {
				const hangup = document.querySelector('[data-sip-phone-action="hangup"]');
				const mute = document.querySelector('[data-sip-phone-action="mute"]');
				const digit = document.querySelector('[data-sip-digit="5"]');
				const beforeMute = sipTestMuteCalls.length;
				const beforeDTMF = sipTestDTMFCalls.length;
				mute.dispatchEvent(new MouseEvent('click', {bubbles: true}));
				digit.dispatchEvent(new MouseEvent('click', {bubbles: true}));
				return !hangup.disabled && sipTestMuteCalls.length === beforeMute && sipTestDTMFCalls.length === beforeDTMF;
			}`).Bool() {
				t.Fatal("observer mode must disable media controls in markup and handlers while keeping Hang Up enabled")
			}
			page.MustEval(`() => document.querySelector('[data-sip-phone-action="hangup"]').click()`)
			waitForJSBool(t, page, `() => sipTestHangupCalls.length === 1`)
			assertSIPPhoneNoHorizontalOverflow(t, page)
		})
	}
}

func TestDesktopSIPPhoneContactsLifecycleBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowser(t)
	page := newSIPPhonePolishPage(t, browser, 390, 620, "queue")
	defer page.MustClose()
	defer page.MustEval(`() => {
		SipPhoneApp.dispose('test-phone');
		SipPhoneApp.dispose('test-phone-two');
	}`)
	page.MustEval(`() => SipPhoneApp.render(document.querySelector('#phone'), 'test-phone', sipTestContext(sipTestContactAPI))`)
	waitForJSBool(t, page, `() => sipTestContacts.requests.length === 1`)
	page.MustEval(`() => document.querySelector('[data-sip-tab="contacts"]').click()`)
	waitForJSBool(t, page, `() => sipTestContacts.requests.length === 2 &&
		document.querySelector('#phone [data-sip-contacts-state]')?.dataset.sipContactsState === 'loading'`)
	if !page.MustEval(`() => document.querySelector('#phone .sip-phone-contact-list').getAttribute('aria-busy') === 'true'`).Bool() {
		t.Fatal("loading contacts must expose aria-busy")
	}
	assertSIPPhoneNoHorizontalOverflow(t, page)

	page.MustEval(`() => {
		const contacts = Array.from({length: 18}, (_, index) => ({
			name: 'Contact ' + String(index + 1).padStart(2, '0'),
			phone: '+49151' + String(index + 1).padStart(8, '0'),
			mobile: ''
		}));
		sipTestResolveContacts(1, contacts);
	}`)
	waitForJSBool(t, page, `() => document.querySelector('#phone [data-sip-contacts-state]')?.dataset.sipContactsState === 'ready' &&
		document.querySelectorAll('#phone [data-sip-contact-dial]').length === 18`)
	page.MustEval(`async () => {
		sipTestResolveContacts(0, [{name: 'Stale Contact', phone: '999'}]);
		await sipTestFlush();
	}`)
	if !page.MustEval(`() => document.querySelectorAll('#phone [data-sip-contact-dial]').length === 18 &&
		!document.querySelector('#phone').textContent.includes('Stale Contact')`).Bool() {
		t.Fatal("the newest contacts request must win over an older late response")
	}

	page.MustEval(`() => {
		const input = document.querySelector('[data-sip-phone="contact-search"]');
		input.value = 'Contact';
		input.dispatchEvent(new Event('input', {bubbles: true}));
		input.focus();
		input.setSelectionRange(2, 5, 'forward');
		const view = document.querySelector('#phone .sip-phone-view-contacts');
		view.scrollTop = 90;
		window.sipTestContactsViewBefore = {
			value: input.value,
			start: input.selectionStart,
			end: input.selectionEnd,
			direction: input.selectionDirection,
			scrollTop: view.scrollTop
		};
		sipTestState = {
			...sipTestState,
			appState: {
				...sipTestState.appState,
				status: {...sipTestState.appState.status, bind_address: 'sip:unrelated-rerender@example.test'}
			}
		};
		sipTestEmit();
	}`)
	waitForJSBool(t, page, `() => {
		const input = document.querySelector('#phone [data-sip-phone="contact-search"]');
		const view = document.querySelector('#phone .sip-phone-view-contacts');
		const before = sipTestContactsViewBefore;
		return document.activeElement === input && input.dataset.sipFocusKey === 'contact-search' &&
			input.value === before.value && input.selectionStart === before.start && input.selectionEnd === before.end &&
			input.selectionDirection === before.direction && before.scrollTop > 0 && Math.abs(view.scrollTop - before.scrollTop) <= 1;
	}`)

	page.MustEval(`() => {
		const input = document.querySelector('[data-sip-phone="contact-search"]');
		input.value = 'nobody';
		input.dispatchEvent(new Event('input', {bubbles: true}));
	}`)
	waitForJSBool(t, page, `() => document.querySelector('#phone [data-sip-contacts-state]')?.dataset.sipContactsState === 'no-results'`)
	if !page.MustEval(`() => {
		const rows = Array.from(document.querySelectorAll('#phone [data-sip-contact-dial]'));
		const empty = Array.from(document.querySelectorAll('#phone .sip-phone-empty-state')).find(element => !element.hidden);
		const clear = document.querySelector('#phone [data-sip-contact-clear]');
		return rows.every(row => row.hidden) && empty &&
			empty.textContent.includes(sipTestTranslations['desktop.sip_phone_contacts_no_results']) && clear && !clear.disabled;
	}`).Bool() {
		t.Fatal("no-results must hide rows, show localized copy and expose a clear-search action")
	}
	saveSIPPhonePolishScreenshot(t, page, "sip-phone-contacts-no-results.png")
	assertSIPPhoneNoHorizontalOverflow(t, page)

	page.MustEval(`() => document.querySelector('#phone [data-sip-contact-clear]').click()`)
	waitForJSBool(t, page, `() => {
		const input = document.querySelector('#phone [data-sip-phone="contact-search"]');
		const noResults = document.querySelector('#phone [data-sip-contact-empty="no-results"]');
		return input.value === '' && document.activeElement === input &&
			document.querySelector('#phone [data-sip-contacts-state]')?.dataset.sipContactsState === 'ready' &&
			Array.from(document.querySelectorAll('#phone [data-sip-contact-dial]')).filter(row => !row.hidden).length === 18 &&
			(!noResults || noResults.hidden);
	}`)

	page.MustEval(`() => document.querySelector('#phone [data-sip-tab="contacts"]').click()`)
	waitForJSBool(t, page, `() => sipTestContacts.requests.length === 3 &&
		document.querySelector('#phone [data-sip-contacts-state]')?.dataset.sipContactsState === 'loading'`)
	if !page.MustEval(`() => document.querySelectorAll('#phone [data-sip-contact-dial]').length === 18 &&
		document.querySelector('#phone .sip-phone-contact-list').getAttribute('aria-busy') === 'true'`).Bool() {
		t.Fatal("a contacts refresh must retain known rows while loading")
	}
	page.MustEval(`async () => {
		sipTestRejectContacts(2, new Error('offline'));
		await sipTestFlush();
	}`)
	waitForJSBool(t, page, `() => document.querySelector('#phone [data-sip-contacts-state]')?.dataset.sipContactsState === 'error'`)
	if !page.MustEval(`() => {
		const retry = document.querySelector('#phone [data-sip-contact-retry]');
		return document.querySelectorAll('#phone [data-sip-contact-dial]').length === 18 && retry && !retry.disabled &&
			retry.textContent.includes(sipTestTranslations['desktop.retry']) &&
			document.querySelector('#phone .sip-phone-contact-list').getAttribute('aria-busy') === 'false';
	}`).Bool() {
		t.Fatal("a refresh error must retain rows and offer a localized Retry action")
	}
	page.MustEval(`() => document.querySelector('#phone [data-sip-contact-retry]').click()`)
	waitForJSBool(t, page, `() => sipTestContacts.requests.length === 4 &&
		document.querySelector('#phone [data-sip-contacts-state]')?.dataset.sipContactsState === 'loading'`)
	page.MustEval(`() => sipTestResolveContacts(3, [
		{name: 'Retry One', phone: '101'},
		{name: 'Retry Two', phone: '102'}
	])`)
	waitForJSBool(t, page, `() => document.querySelector('#phone [data-sip-contacts-state]')?.dataset.sipContactsState === 'ready' &&
		document.querySelectorAll('#phone [data-sip-contact-dial]').length === 2`)

	page.MustEval(`() => document.querySelector('#phone [data-sip-tab="contacts"]').click()`)
	waitForJSBool(t, page, `() => sipTestContacts.requests.length === 5`)
	page.MustEval(`() => sipTestResolveContacts(4, [])`)
	waitForJSBool(t, page, `() => document.querySelector('#phone [data-sip-contacts-state]')?.dataset.sipContactsState === 'empty'`)
	if !page.MustEval(`() => {
		const empty = Array.from(document.querySelectorAll('#phone .sip-phone-empty-state')).find(element => !element.hidden);
		return empty && empty.textContent.includes(sipTestTranslations['desktop.sip_phone_contacts_empty']) &&
			document.querySelectorAll('#phone [data-sip-contact-dial]').length === 0;
	}`).Bool() {
		t.Fatal("an empty successful response must show localized empty-state copy")
	}

	page.MustEval(`() => document.querySelector('#phone [data-sip-tab="contacts"]').click()`)
	waitForJSBool(t, page, `() => sipTestContacts.requests.length === 6`)
	page.MustEval(`() => document.querySelector('#phone [data-sip-tab="keypad"]').click()`)
	page.MustEval(`async () => {
		sipTestResolveContacts(5, [{name: 'Ghost After Leave', phone: '999'}]);
		await sipTestFlush();
	}`)
	page.MustEval(`() => document.querySelector('#phone [data-sip-tab="contacts"]').click()`)
	waitForJSBool(t, page, `() => sipTestContacts.requests.length === 7`)
	page.MustEval(`() => sipTestResolveContacts(6, [{name: 'Known After Return', phone: '202'}])`)
	waitForJSBool(t, page, `() => document.querySelector('#phone [data-sip-contacts-state]')?.dataset.sipContactsState === 'ready' &&
		document.querySelectorAll('#phone [data-sip-contact-dial]').length === 1`)
	if !page.MustEval(`() => document.querySelector('#phone').textContent.includes('Known After Return') &&
		!document.querySelector('#phone').textContent.includes('Ghost After Leave')`).Bool() {
		t.Fatal("a contacts response from before leaving the tab must be ignored")
	}

	page.MustEval(`() => document.querySelector('#phone [data-sip-tab="contacts"]').click()`)
	waitForJSBool(t, page, `() => sipTestContacts.requests.length === 8`)
	page.MustEval(`() => {
		const host = document.createElement('div');
		host.id = 'phone-two';
		host.style.cssText = 'position:fixed;left:-10000px;top:0;width:390px;height:620px';
		document.body.appendChild(host);
		window.sipTestSecondContacts = sipTestMakeContactAPI();
		SipPhoneApp.render(host, 'test-phone-two', sipTestContext(sipTestSecondContacts.api));
		host.querySelector('[data-sip-tab="contacts"]').click();
	}`)
	waitForJSBool(t, page, `() => sipTestSecondContacts.requests.length === 2`)
	page.MustEval(`async () => {
		sipTestSecondContacts.requests[1].resolve({contacts: [{name: 'Second Instance Beta', phone: '303'}]});
		sipTestSecondContacts.requests[0].resolve({contacts: [{name: 'Second Instance Stale', phone: '999'}]});
		await sipTestFlush();
	}`)
	waitForJSBool(t, page, `() => document.querySelector('#phone-two [data-sip-contacts-state]')?.dataset.sipContactsState === 'ready' &&
		document.querySelectorAll('#phone-two [data-sip-contact-dial]').length === 1`)
	page.MustEval(`() => sipTestResolveContacts(7, [{name: 'First Instance Updated', phone: '404'}])`)
	waitForJSBool(t, page, `() => document.querySelector('#phone [data-sip-contacts-state]')?.dataset.sipContactsState === 'ready' &&
		document.querySelector('#phone').textContent.includes('First Instance Updated')`)
	if !page.MustEval(`() => document.querySelectorAll('#phone-two [data-sip-contact-dial]').length === 1 &&
		document.querySelector('#phone-two').textContent.includes('Second Instance Beta') &&
		!document.querySelector('#phone-two').textContent.includes('Second Instance Stale')`).Bool() {
		t.Fatal("contacts request generations must remain isolated per phone instance")
	}

	page.MustEval(`() => {
		document.querySelector('#phone [data-sip-tab="contacts"]').click();
		document.querySelector('#phone-two [data-sip-tab="contacts"]').click();
	}`)
	waitForJSBool(t, page, `() => sipTestContacts.requests.length === 9 && sipTestSecondContacts.requests.length === 3`)
	page.MustEval(`() => {
		SipPhoneApp.dispose('test-phone');
		SipPhoneApp.dispose('test-phone-two');
		window.sipTestDisposedFirstMarkup = document.querySelector('#phone').innerHTML;
		window.sipTestDisposedSecondMarkup = document.querySelector('#phone-two').innerHTML;
	}`)
	page.MustEval(`async () => {
		sipTestResolveContacts(8, [{name: 'Disposed First Ghost', phone: '999'}]);
		sipTestSecondContacts.requests[2].resolve({contacts: [{name: 'Disposed Second Ghost', phone: '999'}]});
		await sipTestFlush();
	}`)
	if !page.MustEval(`() => document.querySelector('#phone').innerHTML === sipTestDisposedFirstMarkup &&
		document.querySelector('#phone-two').innerHTML === sipTestDisposedSecondMarkup &&
		!document.querySelector('#phone').textContent.includes('Disposed First Ghost') &&
		!document.querySelector('#phone-two').textContent.includes('Disposed Second Ghost')`).Bool() {
		t.Fatal("late contacts responses must not repaint disposed phone instances")
	}
}
