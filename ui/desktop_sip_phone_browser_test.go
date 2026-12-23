package ui

import (
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/launcher"
	"github.com/go-rod/rod/lib/proto"
)

// The phone app in a real browser, against a runtime that records every request and answers when the test says so.
// Each of the three browser tests has its own browser, because one lives for three minutes at most.
func TestDesktopSIPPhoneBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowser(t)

	t.Run("dialling", func(t *testing.T) { testSIPPhoneDialling(t, browser) })
	t.Run("call flow", func(t *testing.T) { testSIPPhoneCallFlow(t, browser) })
}

func TestDesktopSIPPhoneListsBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	// A mouse, not a touch screen: the tools of a row show under a pointer that can hover, and a machine without a mouse reports none.
	browser := newSmokeBrowserWith(t, func(l *launcher.Launcher) {
		l.Set("blink-settings", "primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4")
	})

	t.Run("contacts and handover", func(t *testing.T) { testSIPPhoneContactsAndHandover(t, browser) })
	t.Run("lists and volume", func(t *testing.T) { testSIPPhoneListsAndVolume(t, browser) })
}

const (
	sipPhoneLena  = "+49 30 23125 151"
	sipPhoneJonas = "sip:jonas@example.test"
)

// sipPhoneFixtureJS installs window.sip: the runtime stub, its log, the contacts endpoint and the mount helper.
const sipPhoneFixtureJS = `({words, queueContacts}) => {
	const sip = window.sip = { log: [], errors: [], requests: [] };
	addEventListener('error', event => sip.errors.push(String(event.message)));
	addEventListener('unhandledrejection', event => sip.errors.push(String(event.reason)));

	const tel = last => '+49 30 23125 ' + last;
	const contacts = sip.contacts = [
		{ name: 'Lena Vogelsang', mobile: tel(151), phone: tel(101) },
		{ name: 'Jonas Brettschneider', mobile: tel(152) },
		{ name: 'Praxis Dr. Ostermeyer-Lindenschmidt', phone: tel(107) }
	];
	const ago = seconds => new Date(Date.now() - seconds * 1000).toISOString();
	const history = (id, party, direction, age, seconds) => ({
		id, remote_party: party, direction, state: 'ended', end_reason: '',
		started_at: ago(age), answered_at: seconds ? ago(age - 5) : '', ended_at: ago(age - 5 - seconds)
	});
	const listeners = new Set();
	sip.state = {
		appState: {
			status: { enabled: true, registered: true }, capabilities: { dial: true }, blockers: [], dial_domain: 'example.test',
			recent_calls: [history('h1', tel(151), 'inbound', 600, 312), history('h2', 'sip:jonas@example.test', 'outbound', 4000, 95),
				history('h3', tel(999), 'inbound', 90000, 0), history('h4', tel(107), 'outbound', 100000, 0)],
			active_call: null
		},
		preferences: {
			favorites: [{ label: 'Lena Vogelsang', target: tel(151) }, { label: 'Jonas Brettschneider', target: 'sip:jonas@example.test' },
				{ label: 'Praxis Dr. Ostermeyer-Lindenschmidt', target: tel(107) }],
			volume: 0.65, input_device: '', output_device: '', ringtone_enabled: true
		},
		devices: {
			inputs: [{ deviceId: 'mic1', label: 'Jabra Evolve2 65 Wireless Headset Microphone (USB Audio Device)' }],
			outputs: [{ deviceId: 'spk1', label: 'Speakers (Realtek High Definition Audio, front panel output)' }]
		},
		sinkSelectionSupported: true, call: null, dialing: null, lastCall: null, secureContext: true,
		phase: 'idle', muted: false, silenced: false, observer: false, mediaOwned: false, error: ''
	};
	sip.emit = patch => {
		sip.state = { ...sip.state, ...patch };
		sip.state.appState = { ...sip.state.appState, active_call: sip.state.call };
		for (const listener of [...listeners]) listener(sip.state);
	};
	sip.call = fields => ({ id: 'live-1', direction: 'outbound', state: 'active', remote_party: tel(151), started_at: ago(70), answered_at: ago(65), ...fields });
	/* the running call, or the dial attempt, is over and leaves this result */
	sip.end = fields => {
		const call = sip.state.call || {};
		sip.emit({ call: null, dialing: null, mediaOwned: false, observer: false, muted: false, phase: 'idle', lastCall: {
			id: call.id || '', remote_party: call.remote_party || (sip.state.dialing || {}).target, direction: call.direction || 'outbound',
			started_at: ago(80), answered_at: null, ended_at: ago(0), end_reason: '', seconds: 0, outcome: 'ended', message: '', ...fields
		} });
	};

	const note = entry => { sip.log.push(entry); return Promise.resolve(); };
	window.SipPhoneRuntime = {
		getState: () => sip.state,
		subscribe: listener => { listeners.add(listener); listener(sip.state); return () => listeners.delete(listener); },
		initialize: () => {},
		refreshDevices: () => Promise.resolve(),
		dial: target => {
			sip.log.push('dial ' + target);
			sip.emit({ dialing: { target, at: Date.now() }, lastCall: null, phase: 'preparing' });
			return new Promise(resolve => {
				sip.finishDial = () => { sip.emit({ dialing: null, phase: 'idle' }); resolve(); };
			});
		},
		answer: () => {
			sip.log.push('answer');
			sip.emit({ phase: 'preparing' });
			return new Promise(resolve => {
				sip.finishAnswer = () => {
					sip.emit({ call: { ...sip.state.call, state: 'active', answered_at: ago(0) }, observer: false, mediaOwned: true, phase: 'active' });
					resolve();
				};
			});
		},
		reject: () => note('reject'),
		hangup: () => note('hangup'),
		sendDTMF: digit => note('dtmf ' + digit),
		setMuted: muted => { const done = note('mute ' + muted); sip.emit({ muted }); return done; },
		silence: on => { const done = note('silence ' + on); sip.emit({ silenced: on }); return done; },
		dismissLastCall: () => { sip.log.push('dismiss'); sip.emit({ lastCall: null }); },
		setVolume: () => note('volume'),
		setPreferences: preferences => {
			const done = note('preferences ' + Object.keys(preferences));
			sip.emit({ preferences: { ...sip.state.preferences, ...preferences } });
			return done;
		},
		setInputDevice: () => note('input'),
		setOutputDevice: () => note('output'),
		enableAudio: () => note('enable-audio'),
		getLevels: () => ({ theirs: 0.5, mine: 0.3 }),
		getTrace: () => ({ step: 0.1, samples: [] }),
		describeEndReason: reason => (reason ? 'reason:' + reason : '')
	};

	sip.context = extra => ({
		t: (key, params) => (words[key] || key).replace(/\{(\w+)\}/g, (all, name) => (params && name in params ? params[name] : all)),
		api: () => (queueContacts
			? new Promise((resolve, reject) => sip.requests.push({ resolve, reject }))
			: Promise.resolve({ contacts })),
		notify: () => {},
		...extra
	});
	sip.host = document.getElementById('phone');
	sip.mount = extra => SipPhoneApp.render(sip.host, 'test-phone', sip.context(extra));
}`

type sipPhoneFixture struct {
	lang, theme   string
	width, height int
	queueContacts bool
}

type sipPhonePage struct {
	t         *testing.T
	page      *rod.Page
	lastClick time.Time
}

// newSIPPhonePage loads the two stylesheets, the data and look modules and the app, but does not mount it yet.
func newSIPPhonePage(t *testing.T, browser *rod.Browser, fixture sipPhoneFixture) *sipPhonePage {
	t.Helper()
	// Chrome applies blink-settings to a loaded page only, not to the empty first page of a tab.
	page := browser.MustPage("data:text/html,phone").MustWaitLoad()
	t.Cleanup(func() { _ = page.Close() })
	page.MustSetViewport(fixture.width, fixture.height, 1, false)
	page.MustSetDocumentContent(`<!doctype html><html lang="` + fixture.lang + `"><head><meta charset="utf-8"></head><body class="desktop-body"><div id="phone"></div></body></html>`)
	styles := `html, body { width: 100%; height: 100%; margin: 0; overflow: hidden; } #phone { width: 100vw; height: 100vh; }` +
		readDesktopAssetText(t, "css/desktop-sip-phone-shell.css") + readDesktopAssetText(t, "css/desktop-app-sip-phone.css")
	if err := page.AddStyleTag("", styles); err != nil {
		t.Fatalf("install SIP phone stylesheets: %v", err)
	}
	for _, path := range []string{
		"js/desktop/core/sip-phone-people.js",
		"js/desktop/core/sip-phone-look.js",
		"js/desktop/apps/sip-phone-view.js",
		"js/desktop/apps/sip-phone-call.js",
		"js/desktop/apps/sip-phone.js",
	} {
		if err := page.AddScriptTag("", readDesktopAssetText(t, path)); err != nil {
			t.Fatalf("load %s: %v", path, err)
		}
	}

	words := map[string]string{}
	for _, section := range []string{"desktop", "sip_phone"} {
		if err := json.Unmarshal([]byte(readDesktopAssetText(t, "lang/"+section+"/"+fixture.lang+".json")), &words); err != nil {
			t.Fatalf("parse lang/%s/%s.json: %v", section, fixture.lang, err)
		}
	}
	page.MustEval(`theme => { document.body.dataset.theme = theme; }`, fixture.theme)
	page.MustEval(sipPhoneFixtureJS, map[string]any{"words": words, "queueContacts": fixture.queueContacts})
	return &sipPhonePage{t: t, page: page}
}

func (p *sipPhonePage) mount() {
	p.page.MustEval(`() => sip.mount()`)
}

func (p *sipPhonePage) eval(script string, args ...any) {
	p.page.MustEval(script, args...)
}

// wait polls a JavaScript condition; what names the behaviour that is missing when it never becomes true.
func (p *sipPhonePage) wait(what, condition string, args ...any) {
	p.t.Helper()
	deadline := time.Now().Add(15 * time.Second)
	for {
		if p.page.MustEval(condition, args...).Bool() {
			return
		}
		if time.Now().After(deadline) {
			p.t.Fatalf("%s\ncondition: %s\nruntime log: %s\npage errors: %s", what, condition,
				p.page.MustEval(`() => sip.log.join(' | ')`).Str(), p.page.MustEval(`() => sip.errors.join(' | ')`).Str())
		}
		time.Sleep(20 * time.Millisecond)
	}
}

// expectLog compares everything the app asked of the runtime since the last call, in order.
func (p *sipPhonePage) expectLog(what string, want ...string) {
	p.t.Helper()
	got := p.page.MustEval(`() => sip.log.splice(0).join(' | ')`).Str()
	if got != strings.Join(want, " | ") {
		p.t.Errorf("%s: runtime requests = %q, want %q", what, got, strings.Join(want, " | "))
	}
}

func (p *sipPhonePage) element(selector string) *rod.Element {
	p.t.Helper()
	element, err := p.page.Timeout(15 * time.Second).Element(selector)
	if err != nil {
		p.t.Fatalf("no element %q: %v", selector, err)
	}
	return element
}

// click is a real mouse click; rod first waits until the element can actually be hit. The phone takes two quick clicks
// on one spot for a double click, so an action button is only clicked once that time is over.
func (p *sipPhonePage) click(selector string) {
	p.t.Helper()
	if strings.Contains(selector, "data-sip-phone-action") {
		time.Sleep(time.Until(p.lastClick.Add(700 * time.Millisecond)))
	}
	if err := p.element(selector).Click(proto.InputMouseButtonLeft, 1); err != nil {
		p.t.Fatalf("click %q: %v", selector, err)
	}
	p.lastClick = time.Now()
}

// pointAt moves the pointer onto the element, once it can be hit.
func (p *sipPhonePage) pointAt(selector string) {
	p.t.Helper()
	if err := p.element(selector).Hover(); err != nil {
		p.t.Fatalf("point at %q: %v", selector, err)
	}
}

// doubleClick presses the same spot twice, whatever lies there the second time. The input carries its own time and click
// count like that of a real mouse, so a busy machine cannot turn it into two single clicks.
func (p *sipPhonePage) doubleClick(selector string) {
	p.t.Helper()
	p.pointAt(selector)
	at := p.page.Mouse.Position()
	start := float64(time.Now().UnixMilli()) / 1000
	for count := 1; count <= 2; count++ {
		for _, kind := range []proto.InputDispatchMouseEventType{proto.InputDispatchMouseEventTypeMousePressed, proto.InputDispatchMouseEventTypeMouseReleased} {
			event := proto.InputDispatchMouseEvent{
				Type: kind, X: at.X, Y: at.Y, Button: proto.InputMouseButtonLeft, ClickCount: count,
				Timestamp: proto.TimeSinceEpoch(start + float64(count)*0.15),
			}
			if err := event.Call(p.page); err != nil {
				p.t.Fatalf("double click %q: %v", selector, err)
			}
		}
	}
	p.lastClick = time.Now()
}

// pressTwice presses a key twice in quick succession, again with the time in the input.
func (p *sipPhonePage) pressTwice(key input.Key) {
	p.t.Helper()
	start := float64(time.Now().UnixMilli()) / 1000
	for count := 1; count <= 2; count++ {
		for _, kind := range []proto.InputDispatchKeyEventType{proto.InputDispatchKeyEventTypeKeyDown, proto.InputDispatchKeyEventTypeKeyUp} {
			event := key.Encode(kind, 0)
			event.Timestamp = proto.TimeSinceEpoch(start + float64(count)*0.15)
			if err := event.Call(p.page); err != nil {
				p.t.Fatalf("press key twice: %v", err)
			}
		}
	}
}

func (p *sipPhonePage) press(keys ...input.Key) {
	p.t.Helper()
	for _, key := range keys {
		if err := p.page.Keyboard.Type(key); err != nil {
			p.t.Fatalf("press key: %v", err)
		}
	}
}

func (p *sipPhonePage) noPageErrors() {
	p.t.Helper()
	if errors := p.page.MustEval(`() => sip.errors.join(' | ')`).Str(); errors != "" {
		p.t.Fatalf("the phone raised page errors: %s", errors)
	}
}

const sipPhoneNumberIs = `value => document.querySelector('[data-sip-phone="target"]').value === value`

func testSIPPhoneDialling(t *testing.T, browser *rod.Browser) {
	/* one theme in the narrow window, one in the wide two-column window, where the call covers the dial column only */
	for _, window := range []sipPhoneFixture{
		{lang: "en", theme: "standard", width: 420, height: 760},
		{lang: "en", theme: "fruity", width: 1000, height: 720},
	} {
		t.Run(window.theme, func(t *testing.T) {
			p := newSIPPhonePage(t, browser, window)
			p.mount()
			p.wait("the contacts must arrive", `() => !!document.querySelector('.sip-fav .sip-av')`)
			p.eval(`() => {
				sip.numberFocused = 0;
				document.querySelector('[data-sip-phone="target"]').addEventListener('focus', () => sip.numberFocused++);
			}`)
			const onPhone = `() => sip.numberFocused === 0 && document.activeElement === document.querySelector('.sip-phone')`
			key := func(digit string) string { return `.sip-dial [data-sip-digit="` + digit + `"]` }

			p.click(key("1"))
			p.click(key("2"))
			p.wait("clicked keys must type their digits", sipPhoneNumberIs, "12")
			p.wait("a clicked key must leave the focus on the phone", onPhone)
			p.click(`[data-sip-phone-action="backspace"]`)
			p.wait("backspace must remove the last digit", sipPhoneNumberIs, "1")
			p.wait("backspace must leave the focus on the phone", onPhone)

			p.pointAt(key("0"))
			p.page.Mouse.MustDown(proto.InputMouseButtonLeft)
			p.wait("holding 0 must write +", sipPhoneNumberIs, "1+")
			p.page.Mouse.MustUp(proto.InputMouseButtonLeft)
			p.wait("releasing a held 0 must not add a 0", sipPhoneNumberIs, "1+")
			p.wait("a held key must leave the focus on the phone", onPhone)

			p.press(input.Escape)
			p.wait("Escape must clear the number", sipPhoneNumberIs, "")
			for _, digit := range []string{"5", "3", "6", "2"} {
				p.click(key(digit))
			}
			p.wait("the T9 digits of Lena must find her", `() => document.querySelector('[data-sip-match="0"]')?.textContent.includes('Lena')`)
			p.press(input.Escape)

			/* a letter typed on the phone starts a name search in the field */
			p.press(input.KeyJ, input.KeyO, input.KeyN)
			p.wait("typed letters must reach the field and find Jonas", `() => document.querySelector('[data-sip-phone="target"]').value === 'jon'
				&& document.querySelector('[data-sip-match="0"]')?.textContent.includes('Jonas')`)
			p.pressTwice(input.Enter)
			p.wait("Enter must dial the match", `() => sip.log.length > 0`)
			p.expectLog("two presses of Enter on a name", "dial sip:jonas@example.test")
			p.eval(`() => sip.finishDial()`)
			p.wait("the call pane must close and the field be free again", `() => !document.querySelector('.sip-call.is-open')
				&& document.querySelector('[data-sip-phone="target"]').value === ''`)

			for _, digit := range []string{"1", "0", "2"} {
				p.click(key(digit))
			}
			p.wait("the number to dial must be typed", sipPhoneNumberIs, "102")
			p.doubleClick(".sip-dialcall")
			p.wait("the call pane must open", `() => document.querySelector('.sip-call.is-open')?.dataset.phase === 'out'`)
			p.expectLog("a double click on the green button", "dial 102")
			p.noPageErrors()
		})
	}
}

const sipPhonePhase = `phase => {
	const pane = document.querySelector('.sip-call');
	return pane.classList.contains('is-open') && pane.dataset.phase === phase;
}`

func testSIPPhoneCallFlow(t *testing.T, browser *rod.Browser) {
	p := newSIPPhonePage(t, browser, sipPhoneFixture{lang: "en", theme: "standard", width: 420, height: 760})
	p.mount()
	p.wait("the contacts must arrive", `() => !!document.querySelector('.sip-fav .sip-av')`)

	/* incoming: a ringing call belongs to nobody yet, so the runtime reports an observer */
	p.eval(`number => sip.emit({ call: sip.call({ id: 'in-1', direction: 'inbound', state: 'ringing', remote_party: number, answered_at: '' }), observer: true, phase: 'ringing' })`, sipPhoneLena)
	p.wait("a ringing call must open the incoming view", sipPhonePhase, "incoming")
	p.wait("the caller must be named", `() => document.querySelector('.sip-cname').textContent === 'Lena Vogelsang'`)
	p.click(`[data-sip-phone-action="silence"]`)
	p.wait("Silence must report its state", `() => document.querySelector('[data-sip-phone-action="silence"]').getAttribute('aria-pressed') === 'true'`)
	p.expectLog("silencing", "silence true")

	p.doubleClick(`[data-sip-phone-action="answer"]`)
	p.wait("Answer must be busy while the call is taken", `() => {
		const button = document.querySelector('[data-sip-phone-action="answer"]');
		return button.getAttribute('aria-busy') === 'true' && button.getAttribute('aria-disabled') === 'true';
	}`)
	p.expectLog("two clicks on Answer", "answer")
	p.eval(`() => sip.finishAnswer()`)
	p.wait("an answered call must be active", sipPhonePhase, "active")

	/* active call */
	const mute = `[data-sip-phone-action="mute"]`
	const mutePressed = `value => document.querySelector('[data-sip-phone-action="mute"]').getAttribute('aria-pressed') === value`
	p.click(mute)
	p.wait("Mute must show that the microphone is off", mutePressed, "true")
	p.click(mute)
	p.wait("a second click must unmute", mutePressed, "false")
	p.press(input.KeyM)
	p.wait("M must mute", mutePressed, "true")
	p.press(input.KeyM)
	p.wait("M must unmute", mutePressed, "false")
	p.expectLog("mute button and M key", "mute true", "mute false", "mute true", "mute false")

	p.click(`[data-sip-phone-action="toggle-keypad"]`)
	p.wait("Keys must open the in-call keypad", `() => document.querySelector('.sip-call').classList.contains('is-keys')
		&& document.querySelector('[data-sip-phone-action="toggle-keypad"]').getAttribute('aria-expanded') === 'true'`)
	p.click(`.sip-cpad [data-sip-digit="5"]`)
	p.press(input.Digit7)
	p.wait("sent tones must be shown", `() => document.querySelector('.sip-digits').textContent === '57'`)
	p.expectLog("tones from a key and from the keyboard", "dtmf 5", "dtmf 7")
	p.press(input.Escape)
	p.wait("Escape must close the keypad and return to the Keys button", `() => !document.querySelector('.sip-call').classList.contains('is-keys')
		&& document.activeElement === document.querySelector('[data-sip-phone-action="toggle-keypad"]')`)

	/* the call ends with the first click, and Done takes the place of Hang up under the pointer */
	p.eval(`() => {
		const hangup = SipPhoneRuntime.hangup;
		SipPhoneRuntime.hangup = () => {
			SipPhoneRuntime.hangup = hangup;
			const done = hangup();
			sip.end({ answered_at: new Date(Date.now() - 72000).toISOString(), seconds: 72, end_reason: 'local_hangup' });
			return done;
		};
	}`)
	time.Sleep(time.Until(p.lastClick.Add(700 * time.Millisecond)))
	p.doubleClick(`[data-sip-phone-action="hangup"]`)
	p.wait("an answered call must end in the result view and stay there", sipPhonePhase, "ended")
	p.expectLog("a double click on Hang up", "hangup")
	p.wait("the result must show the duration", `() => document.querySelector('.sip-ctimer').textContent === '1:12'`)
	p.click(`[data-sip-phone-action="done"]`)
	p.wait("Done must close the result", `() => !document.querySelector('.sip-call').classList.contains('is-open')`)
	p.expectLog("Done", "dismiss")

	/* a call that runs in another tab */
	p.eval(`() => sip.emit({ call: sip.call({ id: 'other' }), observer: true, mediaOwned: false, phase: 'active', lastCall: null })`)
	p.wait("an observer must see the call", sipPhonePhase, "active")
	p.wait("an observer may only hang up", `() => ['mute', 'toggle-keypad', 'toggle-volume', 'toggle-audio']
		.every(action => document.querySelector('[data-sip-phone-action="' + action + '"]').disabled)
		&& !document.querySelector('[data-sip-phone-action="hangup"]').disabled`)
	p.eval(`() => {
		for (const action of ['mute', 'toggle-keypad', 'toggle-volume', 'toggle-audio']) {
			document.querySelector('[data-sip-phone-action="' + action + '"]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
		}
		document.querySelector('.sip-cpad [data-sip-digit="5"]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
		document.querySelector('.sip-phone').focus();
	}`)
	p.press(input.KeyM, input.Digit5)
	p.wait("an observer's clicks and keys must not open anything", `() => !document.querySelector('.sip-call').matches('.is-keys, .is-audio, .is-muted')`)
	p.expectLog("an observer pressing everything but Hang up")
	p.click(`[data-sip-phone-action="hangup"]`)
	p.expectLog("an observer hanging up", "hangup")
	p.eval(`() => sip.end({ answered_at: new Date(Date.now() - 2000).toISOString(), seconds: 2 })`)
	p.wait("the observed call must end", sipPhonePhase, "ended")

	/* a call that fails says why, and can be tried again */
	const dialling = `number => sip.emit({ lastCall: null, dialing: { target: number, at: Date.now() }, phase: 'preparing' })`
	const failure = `([state, reason]) => document.querySelector('.sip-call').dataset.phase === 'failed'
		&& document.querySelector('.sip-cstate').textContent === state
		&& document.querySelector('.sip-ctimer').textContent.startsWith(reason)`
	p.eval(dialling, sipPhoneJonas)
	p.wait("dialling must show the outgoing view", sipPhonePhase, "out")
	p.eval(`() => sip.end({ outcome: 'failed', end_reason: 'busy' })`)
	p.wait("a busy line must be named", failure, []string{"Busy", "The other side is on another call."})
	p.eval(dialling, sipPhoneJonas)
	p.eval(`() => sip.end({ outcome: 'failed', end_reason: 'dial_failed', message: 'The PBX is not reachable.' })`)
	p.wait("a failed call must show the reason it was given", failure, []string{"Call not possible", "The PBX is not reachable."})
	p.eval(`() => sip.log.splice(0)`)
	p.click(`[data-sip-phone-action="again"]`)
	p.wait("Call again must go out again", sipPhonePhase, "out")
	p.expectLog("Call again", "dismiss", "dial "+sipPhoneJonas)
	p.noPageErrors()
}

const sipPhoneContactsState = `state => document.querySelector('.sip-scroll').dataset.sipContactsState === state`

func testSIPPhoneContactsAndHandover(t *testing.T, browser *rod.Browser) {
	p := newSIPPhonePage(t, browser, sipPhoneFixture{lang: "en", theme: "standard", width: 420, height: 760, queueContacts: true})
	/* a favourite without a contact is listed as a person, so an empty address book needs an empty favourites list */
	p.eval(`() => { sip.state.preferences.favorites = []; }`)
	p.mount()
	p.wait("mounting must ask for the contacts once", `() => sip.requests.length === 1`)

	const tab = `[data-sip-tab="contacts"]`
	p.click(tab)
	p.wait("opening Contacts must load them again", `() => sip.requests.length === 2`)
	p.wait("loading must be announced", `() => {
		const list = document.querySelector('.sip-scroll');
		return list.dataset.sipContactsState === 'loading' && list.getAttribute('aria-busy') === 'true';
	}`)
	p.eval(`() => sip.requests[1].reject(new Error('offline'))`)
	p.wait("a failed load must say so", sipPhoneContactsState, "error")
	p.click(`[data-sip-phone-action="contacts-retry"]`)
	p.wait("Retry must load again", `() => sip.requests.length === 3`)
	p.eval(`() => sip.requests[2].resolve({ contacts: [] })`)
	p.wait("no contacts must be explained", `() => document.querySelector('.sip-scroll').dataset.sipContactsState === 'empty'
		&& document.querySelector('.sip-scroll .sip-empty').textContent.includes('No contacts with a phone number yet.')`)
	/* the answer to the mount request arrives last and is out of date */
	p.eval(`async () => { sip.requests[0].resolve({ contacts: [{ name: 'Stale Ghost', phone: '999' }] }); await new Promise(done => setTimeout(done, 0)); }`)
	p.wait("an older answer must not replace a newer one", `() => document.querySelector('.sip-scroll').dataset.sipContactsState === 'empty'
		&& !document.querySelector('.sip-phone').textContent.includes('Stale Ghost')`)

	p.click(tab)
	p.wait("Contacts must reload on every visit", `() => sip.requests.length === 4`)
	p.eval(`() => sip.requests[3].resolve({ contacts: sip.contacts })`)
	p.wait("contacts must be listed", `() => document.querySelector('.sip-scroll').dataset.sipContactsState === 'ready'
		&& document.querySelector('.sip-scroll').textContent.includes('Jonas Brettschneider')`)

	p.click(`[data-sip-phone="search"]`)
	p.press(input.KeyZ, input.KeyZ)
	p.wait("a search without hits must say so", sipPhoneContactsState, "no-results")
	p.click(`[data-sip-phone-action="clear-search"]`)
	p.wait("clearing the search must bring the list back", `() => document.querySelector('.sip-scroll').dataset.sipContactsState === 'ready'
		&& document.querySelector('[data-sip-phone="search"]').value === ''`)

	p.click(`[data-sip-number="` + sipPhoneLena + `"]`)
	p.wait("a number of a contact must be dialled", `() => document.querySelector('.sip-call').classList.contains('is-open')`)
	p.expectLog("dialling from a contact", "dial "+sipPhoneLena)
	p.eval(`() => sip.finishDial()`)
	p.wait("the call pane must close", `() => !document.querySelector('.sip-call').classList.contains('is-open')`)

	/* a second phone, such as the desktop gadget, keeps its own contacts */
	p.eval(`() => {
		sip.second = document.body.appendChild(document.createElement('div'));
		SipPhoneApp.render(sip.second, 'second-phone', sip.context());
		sip.second.querySelector('[data-sip-tab="contacts"]').click();
		sip.requests.at(-1).resolve({ contacts: [{ name: 'Second Only', phone: '998' }] });
	}`)
	p.wait("each phone must show the contacts of its own request", `() => sip.second.textContent.includes('Second Only')
		&& !sip.host.textContent.includes('Second Only') && sip.host.textContent.includes('Jonas Brettschneider')`)
	p.eval(`() => { SipPhoneApp.dispose('second-phone'); sip.second.remove(); }`)

	/* a number handed over by another app is preselected, never dialled */
	const preselected = `value => document.querySelector('[data-sip-phone="target"]').value === value
		&& document.querySelector('.sip-phone').dataset.sipView === 'keypad'
		&& document.activeElement === document.querySelector('.sip-dialcall')`
	p.eval(`() => SipPhoneApp.dispose('test-phone')`)
	p.eval(`() => sip.mount({ dial: '+49 30 23125 108' })`)
	p.wait("a launch context must preselect the number on the keypad", preselected, "+49 30 23125 108")
	p.click(tab)
	p.eval(`() => SipPhoneApp.open('test-phone', { dial: 'sip:ada@example.test' })`)
	p.wait("open() must return to the keypad with the number", preselected, "sip:ada@example.test")
	p.eval(`() => {
		SipPhoneApp.open('test-phone', {});
		SipPhoneApp.open('missing-window', { dial: '103' });
	}`)
	p.wait("open() without a number, or for no window, must change nothing", preselected, "sip:ada@example.test")
	p.expectLog("handing numbers over")

	/* a disposed phone is left alone by the answers still on their way */
	p.click(tab)
	p.wait("a load must be on its way", sipPhoneContactsState, "loading")
	written := p.page.MustEval(`async () => {
		SipPhoneApp.dispose('test-phone');
		let changes = 0;
		const observer = new MutationObserver(records => { changes += records.length; });
		observer.observe(sip.host, { subtree: true, childList: true, characterData: true, attributes: true });
		sip.requests.forEach((request, index) => (index % 2
			? request.reject(new Error('late'))
			: request.resolve({ contacts: [{ name: 'Disposed Ghost', phone: '999' }] })));
		await new Promise(done => setTimeout(done, 0));
		changes += observer.takeRecords().length;
		observer.disconnect();
		return changes;
	}`).Int()
	if written != 0 {
		t.Fatalf("late contact answers changed a disposed phone %d times", written)
	}
	p.noPageErrors()
}

// testSIPPhoneListsAndVolume covers the wide window: the list switcher, the tools of a row, and the call controls that
// must survive the state updates arriving while they are used.
func testSIPPhoneListsAndVolume(t *testing.T, browser *rod.Browser) {
	p := newSIPPhonePage(t, browser, sipPhoneFixture{lang: "en", theme: "standard", width: 1000, height: 720})
	p.eval(`() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: value => { sip.copied = value; return Promise.resolve(); } } })`)
	p.mount()
	p.wait("the contacts must arrive", `() => !!document.querySelector('.sip-fav .sip-av')`)
	const toast = `message => document.querySelector('.sip-toast[role="status"]')?.textContent === message`
	const row = `.sip-item[data-sip-row="` + sipPhoneLena + `"]`

	p.wait("the calls must be listed", `row => !!document.querySelector(row)`, row)
	p.pointAt(row)
	p.click(row + ` [data-sip-copy]`)
	p.wait("Copy must confirm", toast, "Number copied")
	p.wait("Copy must take the number of the row", `value => sip.copied === value`, sipPhoneLena)
	p.expectLog("copying a number")

	const selected = `mode => {
		const tab = document.querySelector('[data-sip-list="' + mode + '"]');
		return tab.getAttribute('aria-selected') === 'true' && tab.tabIndex === 0 && document.activeElement === tab
			&& document.querySelectorAll('[data-sip-list][tabindex="0"]').length === 1;
	}`
	p.click(`[data-sip-list="recents"]`)
	p.press(input.ArrowRight)
	p.wait("the right arrow must open Contacts", selected, "contacts")
	p.press(input.Home)
	p.wait("Home must return to Recents", selected, "recents")
	p.press(input.End)
	p.wait("End must open Contacts", selected, "contacts")

	const star = `[data-sip-star]`
	p.eval(`name => { sip.star = [...document.querySelectorAll('.sip-item')].find(item => item.textContent.includes(name)).querySelector('[data-sip-star]').dataset.sipStar; }`, "Lena Vogelsang")
	key := p.page.MustEval(`() => CSS.escape(sip.star)`).Str()
	p.click(star[:len(star)-1] + `="` + key + `"]`)
	p.wait("removing a favourite must be confirmed", toast, "Lena Vogelsang removed from favorites")
	p.wait("the star must go out and the favourite leave the dial view", `() => {
		const star = [...document.querySelectorAll('[data-sip-star]')].find(node => node.dataset.sipStar === sip.star);
		return star.getAttribute('aria-pressed') === 'false' && ![...document.querySelectorAll('.sip-fav')].some(node => node.textContent.includes('Lena'));
	}`)
	p.expectLog("removing a favourite", "preferences favorites")

	/* the runtime answers a change of volume with new states while the slider is still in use */
	p.eval(`() => sip.emit({ call: sip.call({}), mediaOwned: true, phase: 'active' })`)
	p.wait("the call must be shown", sipPhonePhase, "active")
	p.click(`[data-sip-phone-action="toggle-volume"]`)
	const slider = `value => {
		const input = document.querySelector('.sip-call [data-sip-phone="volume"]');
		sip.slider ||= input;
		return input === sip.slider && document.activeElement === input && input.value === value && input.getAttribute('aria-valuetext') === value + ' %';
	}`
	p.wait("Volume must open with the focus on the slider", slider, "65")
	p.press(input.ArrowRight)
	p.wait("the slider must follow the key", slider, "66")
	p.expectLog("changing the volume", "volume")
	p.eval(`() => sip.emit({ preferences: { ...sip.state.preferences, volume: 0.66 } })`)
	p.eval(`() => sip.emit({ call: { ...sip.state.call } })`)
	p.wait("a state update must keep the slider, its focus and its value", slider, "66")
	p.press(input.Escape)

	/* a fast keyboard user means every press */
	p.eval(`() => document.querySelector('[data-sip-phone-action="mute"]').focus()`)
	p.press(input.Enter, input.Tab, input.Enter)
	p.wait("Enter, Tab, Enter must press both buttons", `() => document.querySelector('.sip-call').classList.contains('is-keys')
		&& document.querySelector('[data-sip-phone-action="mute"]').getAttribute('aria-pressed') === 'true'`)
	p.expectLog("Enter, Tab, Enter", "mute true")
	p.noPageErrors()
}

// sipPhoneLayoutProblems measures what a user would meet: nothing sticks out sideways, every button that can be
// reached is big enough to hit, and the main button of the view lies wholly inside the phone.
const sipPhoneLayoutProblems = `async main => {
	/* views cross over with a short delay even without motion: measure once everything has arrived */
	const moving = () => document.getAnimations().some(animation => animation.playState === 'running' && animation.effect.getTiming().iterations !== Infinity);
	do await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
	while (moving());
	const phone = document.querySelector('.sip-phone');
	const bounds = phone.getBoundingClientRect();
	const problems = [];
	const name = element => element.tagName.toLowerCase() + '.' + [...element.classList].join('.')
		+ (element.dataset.sipPhoneAction ? '[' + element.dataset.sipPhoneAction + ']' : '')
		+ ' "' + element.textContent.trim().slice(0, 30) + '"';
	const shown = element => element.getClientRects().length > 0 && element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
		&& !element.closest('[inert]');
	const outside = rect => rect.left < bounds.left - 1 || rect.right > bounds.right + 1;

	if (document.documentElement.scrollWidth > innerWidth + 1) problems.push('the page scrolls sideways');
	for (const element of phone.querySelectorAll('*')) {
		/* the favourites are the one row that is meant to scroll sideways */
		if (!shown(element) || element.closest('.sip-favs, canvas, svg')) continue;
		if (/auto|scroll/.test(getComputedStyle(element).overflowX) && element.scrollWidth > element.clientWidth + 1) {
			problems.push(name(element) + ' scrolls sideways by ' + (element.scrollWidth - element.clientWidth));
		}
		const ownText = [...element.childNodes].some(node => node.nodeType === 3 && node.textContent.trim());
		if ((ownText || element.matches('button, input, a')) && outside(element.getBoundingClientRect())) {
			problems.push(name(element) + ' sticks out sideways');
		}
	}

	const primary = '[data-sip-digit], .sip-dialcall, .sip-hang, .sip-ctrl, .sip-accept, .sip-reject';
	for (const button of phone.querySelectorAll('button, a[href]')) {
		if (!shown(button)) continue;
		const rect = button.getBoundingClientRect();
		const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
		/* rows scrolled out of a list are reached by scrolling */
		const scroller = button.closest('.sip-scroll, .sip-body, .sip-favs, .sip-opts, .sip-audiopanel');
		if (scroller) {
			const view = scroller.getBoundingClientRect();
			if (x < view.left || x > view.right || rect.top < view.top - 1 || rect.bottom > view.bottom + 1) continue;
		}
		/* the hit area is what answers to the pointer, including what a pseudo element adds around the button */
		const reaches = (atX, atY) => button.contains(document.elementFromPoint(atX, atY));
		const extent = (dx, dy) => {
			let before = 0, after = 0;
			while (before < 32 && reaches(x - dx * (before + 1), y - dy * (before + 1))) before++;
			while (after < 32 && reaches(x + dx * (after + 1), y + dy * (after + 1))) after++;
			return before + after + 1;
		};
		const height = Math.max(rect.height, extent(0, 1));
		const width = Math.max(rect.width, extent(1, 0));
		const size = Math.round(width) + 'x' + Math.round(height);
		if (button.matches(primary)) {
			if (height < 43.5 || width < 43.5) problems.push(name(button) + ' is a main button of only ' + size);
		} else if (height < 39.5 && width < 39.5) {
			problems.push(name(button) + ' is too small to hit: ' + size);
		}
	}

	if (main) {
		const button = document.querySelector(main);
		const rect = button.getBoundingClientRect();
		const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
		if (!shown(button) || outside(rect) || rect.top < bounds.top - 1 || rect.bottom > bounds.bottom + 1 || !button.contains(hit)) {
			problems.push(main + ' is not wholly inside the phone and free to press: x ' + Math.round(rect.left) + '..' + Math.round(rect.right)
				+ ', y ' + Math.round(rect.top) + '..' + Math.round(rect.bottom) + ' in ' + bounds.width + 'x' + bounds.height
				+ (shown(button) ? '' : ', hidden') + ', at its centre lies ' + (hit ? name(hit) + ' of ' + name(hit.parentElement) : 'nothing'));
		}
	}
	return problems;
}`

// sipPhoneLayoutStepsJS leads through the views without the pointer: only the resting layout is measured.
const sipPhoneLayoutStepsJS = `() => {
	document.body.dataset.animations = 'false';
	const phone = () => document.querySelector('.sip-phone');
	const press = action => phone().querySelector('[data-sip-phone-action="' + action + '"]').click();
	const list = mode => {
		const tab = phone().querySelector('[data-sip-tab="' + mode + '"]');
		(tab.getClientRects().length ? tab : phone().querySelector('[data-sip-list="' + mode + '"]')).click();
	};
	sip.steps = {
		recents: () => list('recents'),
		contacts: () => list('contacts'),
		keypad: () => phone().querySelector('[data-sip-tab="keypad"]').click(),
		settings: () => press('settings'),
		closeSettings: () => press('close-sheet'),
		talk: () => sip.emit({ call: sip.call({ remote_party: '+49 30 23125 107' }), mediaOwned: true, phase: 'active' }),
		keys: () => press('toggle-keypad'),
		audio: () => press('toggle-audio'),
		endCall: () => { sip.end({ outcome: 'cancelled' }); SipPhoneRuntime.dismissLastCall(); }
	};
}`

func TestDesktopSIPPhoneLayoutBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowser(t)

	sizes := []struct{ Width, Height int }{{316, 520}, {340, 580}, {420, 760}, {1000, 720}}
	// open leads from the view before into this one, leave leads back to the resting phone.
	views := []struct{ name, open, leave, ready, main string }{
		{name: "dial", ready: `() => !!document.querySelector('.sip-fav .sip-av')`, main: ".sip-dialcall"},
		{name: "recents", open: "recents", leave: "keypad", ready: `() => !!document.querySelector('.sip-scroll [data-sip-row]')`},
		{name: "contacts", open: "contacts", leave: "keypad", ready: `() => !!document.querySelector('.sip-scroll [data-sip-number]')`},
		{name: "settings", open: "settings", leave: "closeSettings", ready: `() => !!document.querySelector('.sip-sheet [data-sip-select]')`},
		{name: "active call", open: "talk", ready: `() => document.querySelector('.sip-call').dataset.phase === 'active'`, main: ".sip-hang"},
		{name: "call keypad", open: "keys", ready: `() => !!document.querySelector('.sip-call.is-keys')`, main: ".sip-hang"},
		{name: "audio panel", open: "audio", leave: "endCall", ready: `() => !!document.querySelector('.sip-call.is-audio [data-sip-devs] h3')`, main: ".sip-hang"},
	}

	for _, lang := range []string{"en", "de", "el"} {
		t.Run(lang, func(t *testing.T) {
			p := newSIPPhonePage(t, browser, sipPhoneFixture{lang: lang, theme: "standard", width: 420, height: 760})
			p.eval(sipPhoneLayoutStepsJS)
			p.mount()
			for _, size := range sizes {
				p.page.MustSetViewport(size.Width, size.Height, 1, false)
				p.wait("the phone must fill the window and pick its columns", `([width, height]) => {
					const phone = document.querySelector('.sip-phone');
					return phone.clientWidth === width && phone.clientHeight === height
						&& (document.querySelector('.sip-list').style.display === 'none') === (width < 756);
				}`, []int{size.Width, size.Height})
				for _, view := range views {
					if view.open != "" {
						p.eval(`step => sip.steps[step]()`, view.open)
					}
					p.wait("the view "+view.name+" must open", view.ready)
					var problems []string
					if err := p.page.MustEval(sipPhoneLayoutProblems, view.main).Unmarshal(&problems); err != nil {
						t.Fatalf("read the layout measurement: %v", err)
					}
					if len(problems) > 0 {
						t.Errorf("%s, %dx%d, %s:\n  %s", lang, size.Width, size.Height, view.name, strings.Join(problems, "\n  "))
					}
					if view.leave != "" {
						p.eval(`step => sip.steps[step]()`, view.leave)
					}
				}
			}
			p.noPageErrors()
		})
	}
}
