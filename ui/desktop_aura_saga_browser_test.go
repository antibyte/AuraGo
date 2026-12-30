package ui

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/launcher"
	"github.com/go-rod/rod/lib/proto"
)

// TestDesktopAuraSagaBrowser plays the dev story "probe" in the real desktop shell: the shelf, the prolog, a typed
// command, a verb and a chip, a choice page, two moves, an interlude page, the menu with a save, close and reopen with
// Resume, and the idle stage under the reduced-motion preference. See contract 12.3.

// auraSagaBrowser is the harness the smoke test shares with temporary screenshot tests: one desktop page, a run-wide
// list of console errors and page exceptions, and small helpers that fail with the game's own snapshot.
type auraSagaBrowser struct {
	t        *testing.T
	page     *rod.Page
	mu       sync.Mutex
	problems []string
	started  time.Time
	fx       *auraSagaFixtures
}

func newAuraSagaBrowser(t *testing.T, width, height int) *auraSagaBrowser {
	t.Helper()
	fx := newAuraSagaFixtures()
	versioned := auraSagaVersioned(fx)
	handlers := map[string]http.Handler{"/api/desktop/aura-saga/": fx, "/lang/aura-saga/": versioned, "/3d/aura-saga/": versioned}
	page := desktopAuditBrowserWith(t, handlers, func(l *launcher.Launcher) { l.Set("mute-audio") }).CancelTimeout().Timeout(5 * time.Minute)
	page.MustSetViewport(width, height, 1, false)
	// The shared fixture page has no build version. Give it one of the real shape before the app builds its first path.
	page.MustEval(`(v)=>{window.BUILD_VERSION=v}`, auraSagaBuildVersion)
	b := &auraSagaBrowser{t: t, page: page, started: time.Now(), fx: fx}
	// Ignored: messages about blocked audio autoplay or a suspended AudioContext, which headless Chrome may log before a
	// user gesture and which are no fault of the app.
	go page.EachEvent(func(e *proto.RuntimeExceptionThrown) {
		text := ""
		if e.ExceptionDetails.Exception != nil {
			text = e.ExceptionDetails.Exception.Description
		}
		b.add(fmt.Sprintf("exception: %s %s", e.ExceptionDetails.Text, text))
	}, func(e *proto.RuntimeConsoleAPICalled) {
		if e.Type != proto.RuntimeConsoleAPICalledTypeError {
			return
		}
		parts := make([]string, 0, len(e.Args))
		for _, a := range e.Args {
			parts = append(parts, a.Value.String())
		}
		text := strings.Join(parts, " ")
		lower := strings.ToLower(text)
		if strings.Contains(lower, "autoplay") || strings.Contains(lower, "audiocontext was not allowed") {
			return
		}
		b.add("console error: " + text)
	}, func(e *proto.LogEntryAdded) {
		// Failed resource loads (404 and the like) reach the page as log entries, not console calls.
		// The fixture answers the shell's event stream with plain JSON; that message is the fixture's, not the app's.
		if e.Entry.Level == proto.LogLogEntryLevelError && !strings.Contains(e.Entry.Text, "EventSource's response has a MIME type") {
			b.add(fmt.Sprintf("log error: %s %s", e.Entry.Text, e.Entry.URL))
		}
	})()
	if err := (proto.LogEnable{}).Call(page); err != nil {
		t.Fatalf("enable the log domain: %v", err)
	}
	if err := (proto.EmulationSetEmulatedMedia{Features: []*proto.EmulationMediaFeature{{Name: "prefers-reduced-motion", Value: "no-preference"}}}).Call(page); err != nil {
		t.Fatalf("emulate the motion preference: %v", err)
	}
	return b
}

// auraSagaBuildVersion has the shape of the build version the real server gives the page: the id of its asset set, 64
// hex characters (uiBuildVersion in internal/server/server_routes_ui.go).
const auraSagaBuildVersion = "0f1e2d3c4b5a69788796a5b4c3d2e1f00f1e2d3c4b5a69788796a5b4c3d2e1f0"

// auraSagaVersioned serves the app's packs, pictures and text tables under the rule of the real server
// (versionedUIHandler in internal/server/assets_handlers.go): a request whose v parameter is not the build version gets
// 409. The shared fixture serves a file whatever v says, which once hid a client that asked for v=dev.
func auraSagaVersioned(fx *auraSagaFixtures) http.Handler {
	static := http.FileServer(http.FS(Content))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if v := r.URL.Query().Get("v"); v != "" && v != auraSagaBuildVersion {
			fx.note("stale-version", nil)
			w.Header().Set("Cache-Control", "no-store")
			w.Header().Set("X-Content-Type-Options", "nosniff")
			http.Error(w, "Asset version changed. Reload this page.", http.StatusConflict)
			return
		}
		fx.note("versioned", nil)
		w.Header().Set("X-Content-Type-Options", "nosniff")
		static.ServeHTTP(w, r)
	})
}

func (b *auraSagaBrowser) add(text string) {
	b.mu.Lock()
	b.problems = append(b.problems, text)
	b.mu.Unlock()
}

// check fails when the page logged an exception or a console error since the start; it also reports the page errors
// the fixture collected.
func (b *auraSagaBrowser) check(label string) {
	b.t.Helper()
	b.t.Logf("%6.1fs %s", time.Since(b.started).Seconds(), label)
	b.mu.Lock()
	defer b.mu.Unlock()
	if fixture := b.page.MustEval(`()=>JSON.stringify(window.fixtureErrors||[])`).Str(); fixture != "[]" {
		b.problems = append(b.problems, "fixture errors: "+fixture)
	}
	if len(b.problems) > 0 {
		b.t.Fatalf("%s: %d page exception(s) or console error(s):\n%s", label, len(b.problems), strings.Join(b.problems, "\n"))
	}
}

func (b *auraSagaBrowser) snapshot() string {
	return b.page.MustEval(`()=>{const d=window.AuraSagaApp&&window.AuraSagaApp.debug;if(!d)return 'no debug object';const a=document.querySelector('.sg-app');return JSON.stringify({snapshot:d.snapshot(),screen:a&&a.dataset.sgScreen,mode:a&&a.dataset.sgMode,log:(document.querySelector('.sg-log-scroll')||{}).textContent&&document.querySelector('.sg-log-scroll').textContent.slice(-300)})}`).Str()
}

// wait waits for a page condition and fails with the game's snapshot instead of a bare timeout.
func (b *auraSagaBrowser) wait(timeout time.Duration, label, condition string) {
	b.t.Helper()
	if err := b.page.Timeout(timeout).Wait(rod.Eval(condition)); err != nil {
		b.t.Fatalf("%s: %v; game: %s", label, err, b.snapshot())
	}
}

func (b *auraSagaBrowser) key(k input.Key) {
	b.t.Helper()
	b.page.Keyboard.MustType(k)
}

func (b *auraSagaBrowser) str(js string, args ...any) string {
	return b.page.MustEval(js, args...).Str()
}

func (b *auraSagaBrowser) sleep(d time.Duration) { time.Sleep(d) }

// open opens the app from a clean store with the dev story on the shelf and waits for the probe cover.
func (b *auraSagaBrowser) open() {
	b.t.Helper()
	b.page.MustEval(`()=>{document.documentElement.lang='en';for(const k of Object.keys(localStorage))if(k.startsWith('aurago.desktop.aura-saga.'))localStorage.removeItem(k);localStorage.setItem('aurago.desktop.aura-saga.dev.v1','1');}`)
	b.openAgain()
}

func (b *auraSagaBrowser) openAgain() {
	b.t.Helper()
	b.page.MustEval(`()=>auditTest.openApp('aura-saga')`)
	b.wait(40*time.Second, "shelf shown", `()=>document.querySelector('.sg-app')?.dataset.sgScreen==='shelf'&&!!document.querySelector('.sg-cover[data-sg-story="probe"]')`)
	// The shelf file and the text table must have passed the version rule; without a hit the rule was not in the way.
	if ok, stale := b.fx.count("versioned"), b.fx.count("stale-version"); ok == 0 || stale != 0 {
		b.t.Fatalf("version rule: %d request(s) carried the build version, %d another one", ok, stale)
	}
}

// startProbe presses Enter on the focused cover and presses Enter until the prolog is read and the story is at the first
// place with offers.
func (b *auraSagaBrowser) startProbe() {
	b.t.Helper()
	// The shelf focuses its first cover, which is the public story now; the dev story sits behind it. Enter starts the cover
	// the shelf selected (not the focused node), so move the selection with the arrow key until the probe cover has it.
	b.wait(10*time.Second, "a cover has focus", `()=>document.activeElement&&document.activeElement.classList.contains('sg-cover')`)
	for i := 0; i < 4 && b.str(`()=>document.activeElement.dataset.sgStory||''`) != "probe"; i++ {
		b.key(input.ArrowRight)
		b.sleep(150 * time.Millisecond)
	}
	if got := b.str(`()=>document.activeElement.dataset.sgStory||''`); got != "probe" {
		b.t.Fatalf("shelf: the probe cover did not take the focus (%q)", got)
	}
	b.key(input.Enter)
	b.wait(40*time.Second, "play screen", `()=>document.querySelector('.sg-app')?.dataset.sgScreen==='play'`)
	// The shelf is gone and nothing was clicked: the focus must already be inside the app, or Enter and Space would go nowhere.
	if got := b.str(`()=>{const a=document.activeElement;return a&&a.closest&&a.closest('.sg-app')?'inside':(a?a.tagName+'.'+a.className:'none')}`); got != "inside" {
		b.t.Fatalf("play screen: the focus is not inside .sg-app after the story started: %s", got)
	}
	b.finishText("prolog")
}

// finishText presses Enter (skip) until the queue is idle and the story waits in explore mode.
func (b *auraSagaBrowser) finishText(label string) {
	b.t.Helper()
	for i := 0; i < 240; i++ {
		s := b.page.MustEval(`()=>{const d=window.AuraSagaApp.debug.snapshot();return d?d.mode+'|'+d.queueBusy:''}`).Str()
		if s == "explore|false" {
			return
		}
		b.key(input.Enter)
		b.sleep(250 * time.Millisecond)
	}
	b.t.Fatalf("%s: the queue did not finish; active element: %s; game: %s", label, b.str(`()=>{const a=document.activeElement;return a?a.tagName+'.'+a.className:'none'}`), b.snapshot())
}

func (b *auraSagaBrowser) mode(want string) {
	b.t.Helper()
	b.wait(20*time.Second, "mode "+want, fmt.Sprintf(`()=>document.querySelector('.sg-app')?.dataset.sgMode==='%s'`, want))
}

func (b *auraSagaBrowser) idle() {
	b.t.Helper()
	b.wait(30*time.Second, "queue idle", `()=>{const d=window.AuraSagaApp.debug.snapshot();return !!d&&!d.queueBusy}`)
}

// shot saves a screenshot for a human look when AURAGO_AURA_SAGA_SCREENSHOTS names a folder; otherwise it does nothing.
func (b *auraSagaBrowser) shot(nn int, station string) {
	b.t.Helper()
	dir := os.Getenv("AURAGO_AURA_SAGA_SCREENSHOTS")
	if dir == "" {
		return
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		b.t.Fatal(err)
	}
	b.sleep(250 * time.Millisecond)
	if err := os.WriteFile(filepath.Join(dir, fmt.Sprintf("aura-saga-%02d-%s.png", nn, station)), b.page.MustScreenshot(), 0o644); err != nil {
		b.t.Fatal(err)
	}
}

// waitFixture waits for a fixture counter condition and fails with the counters instead of a bare timeout.
func (b *auraSagaBrowser) waitFixture(timeout time.Duration, label string, ok func(*auraSagaFixtures) bool) {
	b.t.Helper()
	deadline := time.Now().Add(timeout)
	for !ok(b.fx) {
		if time.Now().After(deadline) {
			b.t.Fatalf("%s: not reached; fixture calls %s; game: %s", label, b.fx.summary(), b.snapshot())
		}
		b.sleep(50 * time.Millisecond)
	}
}

// menuPage presses Escape, opens the menu entry with the given English label and waits for the page to show.
func (b *auraSagaBrowser) menuPage(label, ready string) {
	b.t.Helper()
	b.key(input.Escape)
	b.wait(10*time.Second, "menu open", `()=>!!document.querySelector('.sg-menu .sg-menu-item')`)
	b.page.MustElementR(`.sg-menu button.sg-menu-item`, "^"+label+"$").MustClick()
	b.wait(10*time.Second, label+" page shown", ready)
}

// closeMenu presses Escape until the menu is gone.
func (b *auraSagaBrowser) closeMenu() {
	b.t.Helper()
	for i := 0; i < 8 && b.page.MustHas(`.sg-menu`); i++ {
		b.key(input.Escape)
		b.sleep(300 * time.Millisecond)
	}
	if b.page.MustHas(`.sg-menu`) {
		b.t.Fatalf("menu: it did not close with Escape; game: %s", b.snapshot())
	}
	b.mode("explore")
	b.idle()
}

// say types a sentence into the command line and presses Enter.
func (b *auraSagaBrowser) say(text string) {
	b.t.Helper()
	b.page.MustElement("input.sg-cmd-input").MustInput(text)
	b.key(input.Enter)
}

func TestDesktopAuraSagaSettingsFocusBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	b := newAuraSagaBrowser(t, 1280, 800)
	b.open()
	page := b.page
	const opener = ".sg-shelf > button.sg-btn--quiet"
	page.MustElement(opener).MustFocus()
	b.key(input.Enter)
	b.wait(10*time.Second, "settings opened from shelf", `()=>document.querySelectorAll('.sg-set-row button').length===18`)
	if !page.MustEval(`()=> {
		const menu=document.querySelector('.sg-menu');
		const names=[...menu.querySelectorAll('.sg-set-row button')].map(button=>{
			const row=button.closest('.sg-set-row'), label=button.getAttribute('aria-label')||'';
			return [button.textContent,row.querySelector('.sg-set-label').textContent,row.querySelector('.sg-set-value').textContent].every(x=>label.includes(x)) ? label : '';
		});
		return menu.getAttribute('role')==='dialog' && !!menu.getAttribute('aria-label') &&
			!names.includes('') && new Set(names).size===18 && document.querySelector('.sg-shelf').inert;
	}`).Bool() {
		t.Error("settings must cover the shelf and name all 18 buttons with direction, setting and value")
	}
	const minus = ".sg-set-row[data-sg-set=music] .sg-set-dec"
	page.MustElement(minus).MustFocus()
	for i := 0; i < 2; i++ {
		page.KeyActions().Press(input.ShiftLeft).Type(input.Tab).MustDo()
		if !page.MustEval(`()=>!!document.activeElement.closest('.sg-menu')`).Bool() {
			t.Fatalf("Shift+Tab %d left the settings", i+1)
		}
	}
	b.key(input.Tab)
	b.key(input.Tab)
	if !page.MustEval(`sel=>document.activeElement.matches(sel)`, minus).Bool() {
		t.Fatal("Tab did not return to the first setting")
	}
	before := b.str(`()=>document.activeElement.getAttribute('aria-label')`)
	b.key(input.Enter)
	if !page.MustEval(`(sel,old)=>document.activeElement.matches(sel) && document.activeElement.getAttribute('aria-label')!==old`, minus, before).Bool() {
		t.Fatal("decreasing music did not announce the new value at the same control")
	}
	b.key(input.Tab)
	b.key(input.Enter)
	if !page.MustEval(`()=>document.activeElement.matches('.sg-set-row[data-sg-set=music] .sg-set-inc')`).Bool() {
		t.Fatal("changing the setting lost the increase control")
	}
	b.key(input.Escape)
	if !page.MustEval(`sel=>document.activeElement.matches(sel) && !document.querySelector('.sg-shelf').inert`, opener).Bool() {
		t.Fatal("closing the menu must restore the shelf settings button")
	}
	b.check("settings focus")
}

func TestDesktopAuraSagaBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	b := newAuraSagaBrowser(t, 1280, 800)
	page := b.page
	fx := b.fx
	probe := loadAuraSagaProbeText(t)

	// 1. Open: the shelf with the probe cover.
	b.open()
	if got := b.str(`()=>document.querySelector('.sg-cover[data-sg-story="probe"] .sg-cover-title')?.textContent||''`); got != "Die letzte Fähre" {
		t.Fatalf("shelf: the probe cover title is %q", got)
	}
	// P4 station 1: the real cover picture replaces the painted cover (the real files go through the versioned handler).
	b.wait(20*time.Second, "cover picture on the shelf", `()=>document.querySelector('.sg-cover[data-sg-story="probe"]')?.dataset.sgCover==='art'`)
	b.shot(10, "shelf-cover")
	b.check("shelf")

	// 2. Enter opens the story; the prolog plays; the stage canvas has a size and is painted.
	b.startProbe()
	size := page.MustEval(`()=>{const c=document.querySelector('canvas.sg-stage');if(!c)return [0,0];const r=c.getBoundingClientRect();return [Math.round(r.width),Math.round(r.height)]}`).Arr()
	if len(size) != 2 || size[0].Int() < 300 || size[1].Int() < 169 {
		t.Fatalf("stage: canvas.sg-stage is %v, want at least 300x169", size)
	}
	colours := page.MustEval(`()=>{const c=document.querySelector('canvas.sg-stage');const x=document.createElement('canvas');x.width=48;x.height=27;const g=x.getContext('2d');g.drawImage(c,0,0,48,27);const d=g.getImageData(0,0,48,27).data,seen=new Set();for(let i=0;i<d.length;i+=4)seen.add(d[i]+','+d[i+1]+','+d[i+2]);return seen.size}`).Int()
	if colours < 3 {
		t.Fatalf("stage: the canvas is blank (%d distinct colours in a 48x27 sample)", colours)
	}
	if got := b.str(`()=>document.querySelector('.sg-app').dataset.sgMode`); got != "explore" {
		t.Fatalf("prolog: mode is %q after the prolog, want explore", got)
	}
	// P4 station 2: the prolog picture is drawn without sprites, and the song of the cue starts after the beat's lines (the
	// Enter presses of the prolog were the user gesture that unlocks audio).
	b.wait(20*time.Second, "prolog picture drawn", `()=>{const a=window.AuraSagaApp.debug.snapshot().art;return !!a&&a.picture==='prolog'&&a.pictureDrawn===true&&a.drawn.length===0}`)
	b.wait(20*time.Second, "the song plays", `()=>{const m=window.AuraSagaApp.debug.snapshot().music;return !!m&&m.kind==='song'&&m.id==='thema'&&m.status==='playing'}`)
	b.shot(11, "prolog")
	b.check("prolog")

	// 3. A typed command: the log shows the text of the river.
	page.MustElement("input.sg-cmd-input").MustInput("untersuche Fluss")
	b.key(input.Enter)
	b.idle()
	// P4 station 3: the command left the prolog picture; the jetty is drawn with the ferryman's sprite.
	b.wait(20*time.Second, "jetty picture with the ferryman", `()=>{const a=window.AuraSagaApp.debug.snapshot().art;return !!a&&a.picture==='steg'&&a.pictureDrawn===true&&a.drawn.indexOf('faehrmann')>=0}`)
	b.shot(12, "jetty-sprite")
	b.wait(20*time.Second, "log shows the river text", fmt.Sprintf(`()=>{const t=Array.from(document.querySelectorAll('.sg-log .sg-sr p, .sg-log .sg-line .sg-text')).map(n=>n.textContent).join(' ');return t.includes(%s)}`, auraSagaJSString(probe.riverStart)))
	b.check("typed command")

	// 4. Verb use, then the chip Bank: the sentence goes through the command line, then the beat page opens.
	page.MustEval(`()=>{window.__sgValues=[];const d=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value');Object.defineProperty(HTMLInputElement.prototype,'value',{configurable:true,get(){return d.get.call(this)},set(v){if(this.classList.contains('sg-cmd-input')&&v)window.__sgValues.push(String(v));d.set.call(this,v)}})}`)
	page.MustElement(`button.sg-verb[data-sg-verb="use"]`).MustClick()
	b.wait(5*time.Second, "verb use is pending", `()=>document.querySelector('button.sg-verb[data-sg-verb="use"]')?.getAttribute('aria-pressed')==='true'`)
	page.MustElementR(`button.sg-chip .sg-chip-name`, `^Bank$`).MustClick()
	b.mode("beat")
	if seen := b.str(`()=>JSON.stringify(window.__sgValues)`); !strings.Contains(seen, "Bank") {
		t.Fatalf("verb and chip: the command line never showed a sentence with Bank; values written: %s", seen)
	}
	b.wait(20*time.Second, "beat page shown", `()=>!!document.querySelector('.sg-page[data-sg-page="beat"] .sg-page-line')`)
	b.key(input.Digit2)
	b.mode("explore")
	b.idle()
	b.check("verb, chip and beat page")

	// 5. Through the compass to the ferry house.
	page.MustElement(`button.sg-exit[data-sg-dir="n"]`).MustClick()
	b.wait(20*time.Second, "arrived at the ferry house", `()=>window.AuraSagaApp.debug.snapshot().placeId==='haus'`)
	b.idle()
	b.mode("explore")
	if got := b.str(`()=>document.querySelector('.sg-hud-place')?.textContent||''`); !strings.Contains(got, "Das Fährhaus") {
		t.Fatalf("ferry house: the HUD place is %q, want Das Fährhaus", got)
	}
	b.wait(10*time.Second, "chip Fährbuch", `()=>Array.from(document.querySelectorAll('.sg-chip-name')).some(n=>n.textContent.trim()==='Fährbuch')`)
	b.check("ferry house")

	// 6. Back to the jetty: the first AI window plays with the generated text. The planner asked for it while the player was
	// in the ferry house, so the fixture has been called before the window opens and no second request follows.
	b.waitFixture(20*time.Second, "prefetch of the window begegnung", func(f *auraSagaFixtures) bool { return f.count("ai/window:begegnung") >= 1 })
	page.MustElement(`button.sg-exit[data-sg-dir="s"]`).MustClick()
	b.wait(30*time.Second, "interlude page", `()=>!!document.querySelector('[data-sg-mode="window"] .sg-page[data-sg-page="window"]')&&document.querySelectorAll('.sg-page[data-sg-page="window"] .sg-page-line').length>=1`)
	win := b.str(`()=>Array.from(document.querySelectorAll('.sg-log .sg-line--window')).map(n=>n.textContent).join(' | ')`)
	for _, want := range auraSagaFixtureWindowParagraphs {
		if !strings.Contains(win, want) {
			t.Fatalf("interlude: the log lacks the generated paragraph %q; the window lines are %q", want, win)
		}
	}
	if opt := b.str(`()=>Array.from(document.querySelectorAll('.sg-page[data-sg-page="window"] .sg-page-line')).map(n=>n.textContent).join(' | ')`); !strings.Contains(opt, auraSagaFixtureOption) {
		t.Fatalf("interlude: the page shows %q, want the option %q", opt, auraSagaFixtureOption)
	}
	if n := fx.count("ai/window:begegnung"); n != 1 {
		t.Fatalf("interlude: %d requests for the window begegnung, want 1 (the prefetch hit)", n)
	}
	b.shot(1, "interlude")
	b.key(input.Digit1)
	b.mode("explore")
	b.idle()
	if got := b.str(`()=>window.AuraSagaApp.debug.snapshot().placeId`); got != "steg" {
		t.Fatalf("jetty: the place is %q, want steg", got)
	}
	b.check("interlude")

	// 6b. Free talk with the ferryman: the busy mark while the fixture waits, then the generated reply as a speech line.
	b.say("sprich mit faehrmann")
	b.mode("talk")
	b.idle()
	b.say("Sag mal ehrlich")
	b.wait(10*time.Second, "busy mark while the reply is asked", `()=>!!document.querySelector('.sg-cmd[data-sg-busy]')&&document.querySelector('.sg-cmd').getAttribute('aria-busy')==='true'`)
	b.shot(2, "talk-busy")
	b.wait(15*time.Second, "reply in the log", fmt.Sprintf(`()=>!document.querySelector('.sg-cmd[data-sg-busy]')&&Array.from(document.querySelectorAll('.sg-log .sg-line--speech')).some(n=>n.textContent.includes(%s))`, auraSagaJSString(auraSagaFixtureReply)))
	b.idle()
	if n := fx.count("ai/talk"); n != 1 {
		t.Fatalf("free talk: %d talk requests, want 1", n)
	}
	if got := fx.lastBody("ai/talk"); got["person"] != "faehrmann" || got["story"] != "probe" {
		t.Fatalf("free talk: the request is %v, want person faehrmann in story probe", got)
	}
	b.shot(3, "talk-reply")
	b.say("tschau")
	b.mode("explore")
	b.idle()
	b.check("free talk")

	// 6c. A sentence only the model understands: the intent call picks the command of the river, after the "you mean" line.
	turns := b.page.MustEval(`()=>window.AuraSagaApp.debug.snapshot().turns`).Int()
	b.say("zzz qqq")
	b.wait(10*time.Second, "busy mark while the intent is asked", `()=>!!document.querySelector('.sg-cmd[data-sg-busy]')`)
	b.wait(15*time.Second, "you mean line", fmt.Sprintf(`()=>!document.querySelector('.sg-cmd[data-sg-busy]')&&Array.from(document.querySelectorAll('.sg-log .sg-line--sys')).some(n=>%s.some(p=>n.textContent.startsWith(p)&&n.textContent.includes('Fluss')))`, auraSagaJSON(auraSagaMeantPrefixes(t))))
	b.idle()
	if n := fx.count("ai/intent"); n != 1 {
		t.Fatalf("intent: %d intent requests, want 1", n)
	}
	if got := b.page.MustEval(`()=>window.AuraSagaApp.debug.snapshot().turns`).Int(); got != turns+1 {
		t.Fatalf("intent: turns %d to %d, want the command to run once", turns, got)
	}
	b.shot(4, "intent-meant")
	b.check("intent")

	// 6d. Settings: the AI and narrator rows are live; switch the narrator on. Then the model page: entries, one saved.
	b.menuPage("Settings", `()=>document.querySelectorAll('.sg-menu .sg-set-row[data-sg-set]').length>=10`)
	if off := b.str(`()=>JSON.stringify(['ai','narrator','model'].map(k=>{const r=document.querySelector('.sg-set-row[data-sg-set="'+k+'"]');return r?r.classList.contains('sg-set-row--off'):'missing'}))`); off != `[false,false,false]` {
		t.Fatalf("settings: the ai, narrator and model rows are off or missing: %s", off)
	}
	page.MustElement(`.sg-set-row[data-sg-set="narrator"] button.sg-set-inc`).MustClick()
	b.wait(10*time.Second, "narrator on", `()=>document.querySelector('.sg-set-row[data-sg-set="narrator"] .sg-set-value')?.textContent==='On'`)
	b.shot(5, "settings")
	page.MustElement(`.sg-set-row[data-sg-set="model"]`).MustClick()
	b.wait(10*time.Second, "model entries", `()=>document.querySelectorAll('.sg-models button.sg-model-entry[data-sg-choice]').length===4`)
	if cur := b.str(`()=>Array.from(document.querySelectorAll('.sg-model-entry--current')).map(n=>n.dataset.sgChoice).join(',')`); cur != "main" {
		t.Fatalf("model page: the current entry is %q, want main", cur)
	}
	b.shot(7, "model")
	page.MustElement(`.sg-models button.sg-model-entry[data-sg-choice="0-1"]`).MustClick()
	b.wait(10*time.Second, "model saved", `()=>(document.querySelector('.sg-menu .sg-menu-msg')?.textContent||'')==='The model is set.'&&!!document.querySelector('.sg-model-entry--current[data-sg-choice="0-1"]')`)
	if got := fx.lastBody("ai/model:PUT"); got["provider"] != "openrouter" || got["model"] != "y" || fx.count("ai/model:PUT") != 1 {
		t.Fatalf("model page: the saved choice is %v after %d PUT(s), want openrouter y once", got, fx.count("ai/model:PUT"))
	}
	b.closeMenu()

	// 6e. The narrator is on: a typed story line asks for one clip, and the game goes on while it plays.
	b.say("untersuche Bank")
	b.waitFixture(20*time.Second, "one narrate request", func(f *auraSagaFixtures) bool { return f.count("narrate") >= 1 })
	b.idle()
	if got := fx.lastBody("narrate"); got["story"] != "probe" || !strings.HasPrefix(fmt.Sprint(got["key"]), "saga.probe.") || got["part"] != float64(0) {
		t.Fatalf("narrator: the request is %v, want a story key of probe and part 0", got)
	}
	b.check("narrator")
	if bad := fx.unexpected(); len(bad) > 0 {
		t.Fatalf("fixtures: requests no route answers: %v", bad)
	}

	// 7. Escape opens the menu; the Save page; page 1; Escape closes the menu.
	b.key(input.Escape)
	b.wait(10*time.Second, "menu open", `()=>!!document.querySelector('.sg-menu .sg-menu-item')`)
	page.MustElementR(`.sg-menu button.sg-menu-item`, `^Save$`).MustClick()
	b.wait(10*time.Second, "save slots shown", `()=>document.querySelectorAll('.sg-menu button.sg-slot[data-sg-slot]').length>=3`)
	page.MustElement(`.sg-menu button.sg-slot[data-sg-slot="1"]`).MustClick()
	b.wait(10*time.Second, "save confirmed", `()=>(document.querySelector('.sg-menu .sg-menu-msg')?.textContent||'').includes('Written to page 1')`)
	for i := 0; i < 4 && page.MustHas(`.sg-menu`); i++ {
		b.key(input.Escape)
		b.sleep(300 * time.Millisecond)
	}
	if page.MustHas(`.sg-menu`) {
		t.Fatalf("menu: it did not close with Escape; game: %s", b.snapshot())
	}
	b.mode("explore")
	b.idle()
	before := page.MustEval(`()=>{const s=window.AuraSagaApp.debug.snapshot();return JSON.stringify({place:s.placeId,turns:s.turns,lines:document.querySelectorAll('.sg-log-scroll .sg-line').length})}`).Str()
	var was struct {
		Place string `json:"place"`
		Turns int    `json:"turns"`
		Lines int    `json:"lines"`
	}
	if err := json.Unmarshal([]byte(before), &was); err != nil || was.Turns < 3 || was.Lines < 3 {
		t.Fatalf("save: unexpected state before closing: %s (%v)", before, err)
	}
	b.check("menu and save")

	// 8. Close the window and open the app again: Resume restores the place, the log and the turn count.
	page.MustEval(`async()=>{await auditTest.closeWindow(auditTest.state.activeWindowId)}`)
	b.wait(10*time.Second, "window closed", `()=>!document.querySelector('.sg-app')`)
	// The second visit: the server reports the AI as unavailable.
	fx.setAIAvailable(false)
	b.openAgain()
	b.wait(5*time.Second, "Resume offered", `()=>!!document.querySelector('.sg-cover[data-sg-story="probe"] button[data-sg-act="resume"]')`)
	page.MustElement(`.sg-cover[data-sg-story="probe"] button[data-sg-act="resume"]`).MustClick()
	b.wait(40*time.Second, "resumed", `()=>document.querySelector('.sg-app')?.dataset.sgScreen==='play'&&!window.AuraSagaApp.debug.snapshot().queueBusy`)
	after := page.MustEval(`()=>{const s=window.AuraSagaApp.debug.snapshot();return JSON.stringify({place:s.placeId,turns:s.turns,lines:document.querySelectorAll('.sg-log-scroll .sg-line').length})}`).Str()
	var now struct {
		Place string `json:"place"`
		Turns int    `json:"turns"`
		Lines int    `json:"lines"`
	}
	if err := json.Unmarshal([]byte(after), &now); err != nil {
		t.Fatal(err)
	}
	if now.Place != "steg" || now.Place != was.Place || now.Turns != was.Turns || now.Lines < 3 {
		t.Fatalf("resume: before closing %s, after resuming %s", before, after)
	}
	b.check("close and resume")

	// 8a. The settings page of the second visit: the AI row is disabled and says why; the narrator row still works.
	b.menuPage("Settings", `()=>!!document.querySelector('.sg-set-row--off[data-sg-set="ai"][aria-disabled="true"]')`)
	if why := b.str(`()=>document.querySelector('.sg-set-row[data-sg-set="ai"] .sg-set-why')?.textContent||''`); why != auraSagaEnglishKey(t, "saga.ui.set.why.no_model") {
		t.Fatalf("second visit: the AI row says %q, want the reason no_model", why)
	}
	if b.page.MustHas(`.sg-set-row--off[data-sg-set="narrator"]`) || !b.page.MustHas(`.sg-set-row--off[data-sg-set="ai"] button.sg-set-inc[disabled]`) {
		t.Fatalf("second visit: the narrator row is off or the AI buttons are enabled")
	}
	b.shot(6, "settings-ai-off")
	b.closeMenu()
	b.check("second visit")

	// 8b. The narrow layout (the smallest window): the drawer is closed until a tab is pressed, Esc closes it, and the stage
	// takes the full width of its column while the log, the chips, the command line and the keys stay inside the app.
	if err := (proto.EmulationSetDeviceMetricsOverride{Width: 760, Height: 560, DeviceScaleFactor: 1}).Call(page); err != nil {
		t.Fatalf("resize to the narrow layout: %v", err)
	}
	b.wait(10*time.Second, "narrow layout", `()=>document.querySelector('.sg-app')?.dataset.sgLayout==='narrow'`)
	// Desktop chrome leaves different content heights on different runners.
	page.MustEval(`()=>{document.querySelector('.sg-app').style.maxHeight='431px'}`)
	b.sleep(600 * time.Millisecond)
	const narrowJS = `()=>{const q=s=>document.querySelector(s),r=s=>{const e=q(s);if(!e)return null;const b=e.getBoundingClientRect();return {x:b.x,y:b.y,w:b.width,h:b.height,b:b.bottom}};
		const open=Array.from(document.querySelectorAll('.sg-panel')).filter(p=>getComputedStyle(p).display!=='none').length;
		return JSON.stringify({open,app:r('.sg-app'),wrap:r('.sg-stage-wrap'),canvas:r('canvas.sg-stage'),main:r('.sg-main'),scroll:r('.sg-log-scroll'),chips:r('.sg-chips'),cmd:r('.sg-cmd'),compass:r('.sg-compass'),verbs:r('.sg-verbs'),tabs:r('.sg-tabs')})}`
	type narrowBox struct{ X, Y, W, H, B float64 }
	// encoding/json matches the lower-case keys of the script to these fields.
	var nb struct {
		Open                                                              int
		App, Wrap, Canvas, Main, Scroll, Chips, Cmd, Compass, Verbs, Tabs *narrowBox
	}
	narrow := func() {
		raw := b.str(narrowJS)
		if err := json.Unmarshal([]byte(raw), &nb); err != nil {
			t.Fatalf("narrow layout: %v in %s", err, raw)
		}
	}
	narrow()
	if nb.Open != 0 {
		t.Fatalf("narrow layout: %d panel(s) are shown before a tab was pressed: the drawer must start closed", nb.Open)
	}
	if nb.Canvas == nil || nb.Canvas.W < nb.Main.W-2*8-4 || nb.Canvas.H < 80 {
		t.Fatalf("narrow layout: the stage canvas is %+v, want the full width of the column (%.0f) and at least 80 px", nb.Canvas, nb.Main.W)
	}
	t.Logf("narrow layout at 760x560: stage %.0fx%.0f, log %.0f px, app %.0f px high", nb.Canvas.W, nb.Canvas.H, nb.Scroll.H, nb.App.H)
	if nb.Scroll.H < 100 {
		t.Fatalf("narrow layout: the log is %.0f px high, want room for four lines", nb.Scroll.H)
	}
	if nb.Wrap.B > nb.Scroll.Y+nb.Main.H || nb.Chips.Y < nb.Scroll.B-1 || nb.Cmd.Y < nb.Chips.B-1 || nb.Compass.Y < nb.Cmd.B-1 || nb.Verbs.Y < nb.Compass.B-1 || nb.Tabs.B > nb.App.B+1 {
		t.Fatalf("narrow layout: parts overlap or leave the app: %s", b.str(narrowJS))
	}
	page.MustElement(`.sg-tab`).MustClick()
	narrow()
	if nb.Open != 1 {
		t.Fatalf("narrow layout: pressing a tab shows %d panel(s), want 1", nb.Open)
	}
	b.key(input.Escape)
	b.sleep(300 * time.Millisecond)
	narrow()
	if nb.Open != 0 || b.str(`()=>document.querySelector('.sg-menu')?'menu':'none'`) != "none" {
		t.Fatalf("narrow layout: Esc must close the drawer and nothing else (open panels %d)", nb.Open)
	}
	b.check("narrow layout")
	page.MustEval(`()=>document.querySelector('.sg-app').style.removeProperty('max-height')`)

	// 9. Reduced motion: the idle stage draws no frames. With full motion the app may animate (the jetty has mist).
	page.MustEval(`()=>{document.body.dataset.animations='true'}`)
	b.wait(10*time.Second, "full motion", `()=>document.querySelector('.sg-app')?.dataset.sgMotion==='full'`)
	b.sleep(600 * time.Millisecond)
	fullFirst := page.MustEval(`()=>window.AuraSagaApp.debug.snapshot().frames`).Int()
	b.sleep(1000 * time.Millisecond)
	t.Logf("full motion: frames %d to %d in 1 s", fullFirst, page.MustEval(`()=>window.AuraSagaApp.debug.snapshot().frames`).Int())
	if err := (proto.EmulationSetEmulatedMedia{Features: []*proto.EmulationMediaFeature{{Name: "prefers-reduced-motion", Value: "reduce"}}}).Call(page); err != nil {
		t.Fatalf("emulate reduced motion: %v", err)
	}
	b.wait(10*time.Second, "reduced motion", `()=>document.querySelector('.sg-app')?.dataset.sgMotion==='reduced'`)
	b.sleep(600 * time.Millisecond)
	frames := func() int { return page.MustEval(`()=>window.AuraSagaApp.debug.snapshot().frames`).Int() }
	first := frames()
	b.sleep(2 * time.Second)
	if second := frames(); second != first {
		t.Fatalf("reduced motion: the idle stage drew frames (%d to %d in 2 s)", first, second)
	}
	b.check("reduced motion")

	// 10. P4 station 4: a fresh run to the ending bleiben (the walk of the probe suite: warten x3, pfeifen, choice bleiben).
	// The ending picture swaps in only after it loaded and faded, so the check waits for it.
	page.MustEval(`async()=>{await auditTest.closeWindow(auditTest.state.activeWindowId)}`)
	b.wait(10*time.Second, "window closed", `()=>!document.querySelector('.sg-app')`)
	if err := (proto.EmulationSetDeviceMetricsOverride{Width: 1280, Height: 800, DeviceScaleFactor: 1}).Call(page); err != nil {
		t.Fatalf("resize for the ending walk: %v", err)
	}
	if err := (proto.EmulationSetEmulatedMedia{Features: []*proto.EmulationMediaFeature{{Name: "prefers-reduced-motion", Value: "no-preference"}}}).Call(page); err != nil {
		t.Fatalf("emulate the motion preference: %v", err)
	}
	b.open()
	b.startProbe()
	for i := 0; i < 3; i++ {
		b.say("warte")
		b.idle()
		// The third wait opens the dream window; press Enter until the story waits in explore mode again.
		b.finishText(fmt.Sprintf("wait %d", i+1))
	}
	b.say("pfeife")
	b.mode("beat")
	b.wait(20*time.Second, "answer beat page", `()=>!!document.querySelector('.sg-page[data-sg-page="beat"] .sg-page-line')`)
	b.key(input.Digit1)
	b.wait(30*time.Second, "ending page", `()=>!!document.querySelector('.sg-page[data-sg-page="ending"]')`)
	b.wait(20*time.Second, "ending picture", `()=>{const a=window.AuraSagaApp.debug.snapshot().art;return !!a&&a.picture==='ending_bleiben'&&a.pictureDrawn===true&&a.drawn.length===0}`)
	if !b.page.MustHas(`.sg-page[data-sg-page="ending"][data-sg-art]`) {
		t.Fatalf("ending: the page lacks data-sg-art; game: %s", b.snapshot())
	}
	// art.picture switches when the 1.5 s fade starts; the screenshot waits for the fade to end.
	if os.Getenv("AURAGO_AURA_SAGA_SCREENSHOTS") != "" {
		b.sleep(1800 * time.Millisecond)
	}
	b.shot(13, "ending")
	b.check("ending")

	// 11. Station 5: no request under /3d/aura-saga/ failed or met the version rule (check reports page errors; the counters
	// say the files passed the rule).
	if stale := fx.count("stale-version"); stale != 0 {
		t.Fatalf("version rule: %d request(s) carried another build version", stale)
	}
	if bad := fx.unexpected(); len(bad) > 0 {
		t.Fatalf("fixtures: requests no route answers: %v", bad)
	}
	b.check("end of the run")
	t.Logf("fixture calls: %s", fx.summary())
}

type auraSagaProbeText struct {
	riverStart string
}

// loadAuraSagaProbeText reads the first words of the river description from the probe's German table. Words the player
// has not learned are drawn as glyphs, so the check compares only the start of the sentence the log keeps for readers.
func loadAuraSagaProbeText(t *testing.T) auraSagaProbeText {
	t.Helper()
	var table map[string]string
	if err := json.Unmarshal([]byte(auraSagaRegRead(t, "3d/aura-saga/v1/probe/text/de.json")), &table); err != nil {
		t.Fatalf("parse 3d/aura-saga/v1/probe/text/de.json: %v", err)
	}
	text := table["saga.probe.thing.fluss.look.default"]
	if text == "" {
		t.Fatal("3d/aura-saga/v1/probe/text/de.json has no saga.probe.thing.fluss.look.default")
	}
	return auraSagaProbeText{riverStart: strings.Join(strings.Fields(text)[:3], " ")}
}

func auraSagaJSString(s string) string {
	raw, _ := json.Marshal(s)
	return string(raw)
}

// The fixed answers of the fixture routes. They pass the client's own validation (ai-validate.js): the paragraphs fit the
// probe window's 140 words, the option names the bundle "mut" of the window begegnung, the reply is at most 80 words.
var auraSagaFixtureWindowParagraphs = []string{
	"Der Fährmann hält ein Tau straff und nickt dir zu, ohne aufzusehen.",
	"An der Fähre klemmt eine Winde. Für sie braucht es eine zweite Hand.",
}

const (
	auraSagaFixtureOption = "Mit anpacken"
	auraSagaFixtureReply  = "Die Überfahrt kostet nichts, sagt der Alte. Nur dein Name gehört ins Buch."
)

// auraSagaFixtures imitates the routes under /api/desktop/aura-saga/ and counts the calls per route (and per window for
// ai/window). It answers every request with 200; anything else it does not know is recorded and answered with 404.
type auraSagaFixtures struct {
	mu          sync.Mutex
	aiAvailable bool
	talkDelay   time.Duration
	choice      map[string]string
	calls       map[string]int
	bodies      map[string]map[string]any
	unknown     []string
	serial      int
}

func newAuraSagaFixtures() *auraSagaFixtures {
	return &auraSagaFixtures{
		aiAvailable: true,
		talkDelay:   700 * time.Millisecond,
		choice:      map[string]string{"provider": "", "model": ""},
		calls:       map[string]int{},
		bodies:      map[string]map[string]any{},
	}
}

func (f *auraSagaFixtures) setAIAvailable(on bool) {
	f.mu.Lock()
	f.aiAvailable = on
	f.mu.Unlock()
}

func (f *auraSagaFixtures) count(name string) int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.calls[name]
}

func (f *auraSagaFixtures) lastBody(name string) map[string]any {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.bodies[name]
}

func (f *auraSagaFixtures) unexpected() []string {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]string(nil), f.unknown...)
}

func (f *auraSagaFixtures) summary() string {
	f.mu.Lock()
	defer f.mu.Unlock()
	raw, _ := json.Marshal(f.calls)
	return string(raw)
}

// note counts a call and keeps its decoded JSON body.
func (f *auraSagaFixtures) note(name string, body map[string]any) {
	f.mu.Lock()
	f.calls[name]++
	if body != nil {
		f.bodies[name] = body
	}
	f.mu.Unlock()
}

func (f *auraSagaFixtures) nextID() string {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.serial++
	return fmt.Sprintf("%032x", f.serial)
}

func auraSagaFixtureJSON(w http.ResponseWriter, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	_ = json.NewEncoder(w).Encode(value)
}

// auraSagaFixtureWAV is a valid 16-bit mono 8 kHz WAV: the 44-byte header and a quarter second of silence.
func auraSagaFixtureWAV() []byte {
	const rate, samples = 8000, 2000
	var buf bytes.Buffer
	buf.WriteString("RIFF")
	_ = binary.Write(&buf, binary.LittleEndian, uint32(36+samples*2))
	buf.WriteString("WAVEfmt ")
	for _, v := range []any{uint32(16), uint16(1), uint16(1), uint32(rate), uint32(rate * 2), uint16(2), uint16(16)} {
		_ = binary.Write(&buf, binary.LittleEndian, v)
	}
	buf.WriteString("data")
	_ = binary.Write(&buf, binary.LittleEndian, uint32(samples*2))
	buf.Write(make([]byte, samples*2))
	return buf.Bytes()
}

func (f *auraSagaFixtures) modelDoc() map[string]any {
	f.mu.Lock()
	choice := map[string]string{"provider": f.choice["provider"], "model": f.choice["model"]}
	f.mu.Unlock()
	return map[string]any{
		"choice":   choice,
		"default":  map[string]string{"provider": "openrouter", "model": "main-model"},
		"fallback": false,
		"providers": []any{
			map[string]any{"id": "openrouter", "name": "OpenRouter", "model": "x", "models": []string{"x", "y"}},
			map[string]any{"id": "mistral", "name": "Mistral", "model": "z", "models": []string{"z"}},
		},
	}
}

func (f *auraSagaFixtures) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	name := strings.TrimPrefix(r.URL.Path, "/api/desktop/aura-saga/")
	var body map[string]any
	if r.Method == http.MethodPost || r.Method == http.MethodPut {
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			http.Error(w, `{"error":"bad body","code":"invalid_request"}`, http.StatusBadRequest)
			return
		}
	}
	switch {
	case name == "meta" && r.Method == http.MethodGet:
		f.note("meta", nil)
		f.mu.Lock()
		on := f.aiAvailable
		f.mu.Unlock()
		ai := map[string]any{"enabled": true, "available": on, "reason": "", "model": "main-model", "fallback": false, "calls_left": 388}
		if !on {
			ai = map[string]any{"enabled": true, "available": false, "reason": "no_model", "model": "", "fallback": false, "calls_left": 388}
		}
		auraSagaFixtureJSON(w, map[string]any{"ai": ai, "narrator": map[string]any{"enabled": true, "available": true, "reason": "", "local": true}, "admin": true, "readonly": false})
	case name == "ai/model" && r.Method == http.MethodGet:
		f.note("ai/model:GET", nil)
		auraSagaFixtureJSON(w, f.modelDoc())
	case name == "ai/model" && r.Method == http.MethodPut:
		f.note("ai/model:PUT", body)
		f.mu.Lock()
		f.choice["provider"], _ = body["provider"].(string)
		f.choice["model"], _ = body["model"].(string)
		f.mu.Unlock()
		auraSagaFixtureJSON(w, f.modelDoc())
	case name == "ai/window" && r.Method == http.MethodPost:
		window, _ := body["window"].(string)
		f.note("ai/window", body)
		f.note("ai/window:"+window, body)
		answer := map[string]any{"id": f.nextID(), "paragraphs": []string{"Die Nacht legt sich auf den Fluss. Für einen Atemzug ist alles still."}}
		if window == "begegnung" {
			answer = map[string]any{"id": f.nextID(), "paragraphs": auraSagaFixtureWindowParagraphs, "options": []any{map[string]string{"label": auraSagaFixtureOption, "bundle": "mut"}}}
		}
		auraSagaFixtureJSON(w, answer)
	case name == "ai/talk" && r.Method == http.MethodPost:
		f.note("ai/talk", body)
		f.mu.Lock()
		delay := f.talkDelay
		f.mu.Unlock()
		select {
		case <-time.After(delay):
		case <-r.Context().Done():
			return
		}
		auraSagaFixtureJSON(w, map[string]any{"id": f.nextID(), "reply": auraSagaFixtureReply, "mood": "warm"})
	case name == "ai/intent" && r.Method == http.MethodPost:
		f.note("ai/intent", body)
		choice := 0
		commands, _ := body["commands"].([]any)
		for i, c := range commands {
			if s, _ := c.(string); strings.Contains(s, "Fluss") {
				choice = i + 1
				break
			}
		}
		// The answer takes a moment, so a slow machine sees the busy mark too: the wait polls about once a second.
		time.Sleep(2 * time.Second)
		auraSagaFixtureJSON(w, map[string]int{"choice": choice})
	case name == "narrate" && r.Method == http.MethodPost:
		f.note("narrate", body)
		clip := auraSagaFixtureWAV()
		w.Header().Set("Content-Type", "audio/wav")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "private, no-store")
		w.Header().Set("X-Saga-Parts", "1")
		w.Header().Set("X-Saga-Cached", "0")
		w.Header().Set("Content-Length", fmt.Sprint(len(clip)))
		_, _ = w.Write(clip)
	default:
		f.mu.Lock()
		f.unknown = append(f.unknown, r.Method+" "+name)
		f.mu.Unlock()
		http.NotFound(w, r)
	}
}

func auraSagaJSON(v any) string {
	raw, _ := json.Marshal(v)
	return string(raw)
}

// auraSagaEnglishKey reads one key of the English interface table.
func auraSagaEnglishKey(t *testing.T, key string) string {
	t.Helper()
	var table map[string]string
	if err := json.Unmarshal([]byte(auraSagaRegRead(t, "lang/aura-saga/en.json")), &table); err != nil {
		t.Fatalf("parse lang/aura-saga/en.json: %v", err)
	}
	if table[key] == "" {
		t.Fatalf("lang/aura-saga/en.json has no %s", key)
	}
	return table[key]
}

// auraSagaMeantPrefixes are the starts of the "you mean" line in the story language and in the interface language.
func auraSagaMeantPrefixes(t *testing.T) []string {
	t.Helper()
	var out []string
	for _, rel := range []string{"lang/aura-saga/de.json", "lang/aura-saga/en.json"} {
		var table map[string]string
		if err := json.Unmarshal([]byte(auraSagaRegRead(t, rel)), &table); err != nil {
			t.Fatalf("parse %s: %v", rel, err)
		}
		prefix := strings.TrimSuffix(table["saga.ui.parse.meant"], "{command}")
		if prefix == "" {
			t.Fatalf("%s has no saga.ui.parse.meant", rel)
		}
		out = append(out, prefix)
	}
	return out
}
