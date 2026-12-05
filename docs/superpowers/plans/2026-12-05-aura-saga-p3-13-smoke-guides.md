### Task 13: Browser smoke test, guides, design amendments

The phase ends with one walk in a real browser, the guides for the next implementer, and the design document brought in line with what was built.

- **The smoke test** `TestDesktopAuraSagaBrowser` gets a fixture handler for the routes under `/api/desktop/aura-saga/` and new stations in its walk through the test story: the first AI window plays the generated text of the fixture (the test waits until the window was fetched ahead and asserts that it was asked for exactly once); a free sentence to the ferryman shows the waiting mark and then the fixture's reply as a speech line; a sentence the parser does not know runs a command after the "you mean" line and costs exactly one turn; the settings page shows the three rows, the narrator is switched on and one clip is asked for by a text key; the model page lists four entries and saves one with exactly one `PUT`; after a resume with the AI reported as unavailable the row is disabled with its reason. No console error and no failed request is allowed during the walk. The fixtures count their calls, and every answer passes the client's own validation, or the client would play the fallback.
- This is the one test of the plan that is written after the code it covers: it walks what Tasks 1 to 12 built, so it has no red step. It needs a real Chrome and the gate variable `AURAGO_RUN_BROWSER_SMOKE=1`; without the variable it skips, which proves nothing. Where a sandbox keeps Chrome from starting, run the command outside the sandbox.
- When `AURAGO_AURA_SAGA_SCREENSHOTS` names a folder, the walk saves seven pictures there (`aura-saga-p3-01-interlude.png` to `aura-saga-p3-07-model.png`). Look at them once: a test cannot judge a screen.
- **The guides** (`AGENTS.md` of the client modules, of story authoring, of the server) get what the next implementer must know: the five modules and their seams, the owners on `session`, the `reads` rule, what the client keeps of `ai.json`, free talk, the endpoints with their test seams and security rules.
- **The design document** gets its amendments, each marked "(amended in P3)": the config block, the limits of the endpoints and the new `narrate` row, the circuit breaker, the `reads` rule, the place of the waiting mark, the narrator's language, and "no look-ahead across lines".

Contract: sections 9, 12 and 13.

**Files:**
- Test: `ui/desktop_aura_saga_browser_test.go`
- Modify: `ui/js/desktop/apps/aura-saga/AGENTS.md`
- Modify: `assets/aura-saga/AGENTS.md`
- Modify: `internal/server/AGENTS.md`
- Modify: `docs/superpowers/specs/2026-12-04-aura-saga-design.md` (amendments only)

- [ ] **Step 1: Extend the browser smoke test**

The whole file is shown because the walk is one function. New against phase 2: the fixture type `auraSagaFixtures` with its counters, the helpers `shot`, `waitFixture`, `menuPage`, `closeMenu` and `say`, and the stations of this phase inside the walk.

File: `ui/desktop_aura_saga_browser_test.go`

```go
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
	handlers := map[string]http.Handler{"/api/desktop/aura-saga/": fx}
	page := desktopAuditBrowserWith(t, handlers, func(l *launcher.Launcher) { l.Set("mute-audio") }).CancelTimeout().Timeout(5 * time.Minute)
	page.MustSetViewport(width, height, 1, false)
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
}

// startProbe presses Enter on the focused cover and presses Enter until the prolog is read and the story is at the first
// place with offers.
func (b *auraSagaBrowser) startProbe() {
	b.t.Helper()
	b.wait(10*time.Second, "the cover has focus", `()=>document.activeElement&&document.activeElement.classList.contains('sg-cover')`)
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
	if err := os.WriteFile(filepath.Join(dir, fmt.Sprintf("aura-saga-p3-%02d-%s.png", nn, station)), b.page.MustScreenshot(), 0o644); err != nil {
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
	b.check("prolog")

	// 3. A typed command: the log shows the text of the river.
	page.MustElement("input.sg-cmd-input").MustInput("untersuche Fluss")
	b.key(input.Enter)
	b.idle()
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
	if err := json.Unmarshal([]byte(auraSagaRegRead(t, "lang/aura-saga/probe/de.json")), &table); err != nil {
		t.Fatalf("parse lang/aura-saga/probe/de.json: %v", err)
	}
	text := table["saga.probe.thing.fluss.look.default"]
	if text == "" {
		t.Fatal("lang/aura-saga/probe/de.json has no saga.probe.thing.fluss.look.default")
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
```

- [ ] **Step 2: Format check and vet**

Run: `test -z "$(gofmt -l ui/desktop_aura_saga_browser_test.go)"`

Expected: exit code 0. It prints nothing.

Run: `go vet ./ui`

Expected: exit code 0.

- [ ] **Step 3: Run the walk in a real browser**

A line that says the test was skipped means the gate variable did not reach the test.

Run: `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run "^TestDesktopAuraSagaBrowser" -count=1 -timeout 10m`

Expected: exit code 0. The output ends with a line that starts with `ok` and names `aurago/ui`. The run takes about two minutes.

- [ ] **Step 4: Update the three guides**

These files exist and are tracked. If a diff does not apply because a guide changed in the meantime, add the new paragraphs by hand at the place the diff names and change nothing else. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/ui/js/desktop/apps/aura-saga/AGENTS.md b/ui/js/desktop/apps/aura-saga/AGENTS.md
--- a/ui/js/desktop/apps/aura-saga/AGENTS.md
+++ b/ui/js/desktop/apps/aura-saga/AGENTS.md
@@ -7,8 +7,9 @@ the namespace `AuraSaga` (short `SG`); together they play a declarative story pa
 `SG.engine.apply(pack, state, command) → { state, events }`. The 17 modules of phase P1 and eight more (`words`,
 `sentence`, `offers`, `scene`, `pacing`, `interlude`, `log-core`, `prefs`) are DOM-free core modules that run in Node.
 The other 26 modules of phase P2 are DOM modules: stage, widgets, audio, saves, screens and the desktop entry
-(`app.js`). They consume the events of the engine and call only the frozen APIs. The server AI (P3) will plug in
-through `SG.ports`, which is declared in `flow.js` and not called yet.
+(`app.js`). They consume the events of the engine and call only the frozen APIs. The server AI and the narrator
+(P3) reach the game through five more DOM modules (see "Phase 3" below). `SG.ports` of phase 2 is gone; nothing
+reads it.
 
 ## Ownership
 
@@ -30,7 +31,7 @@ through `SG.ports`, which is declared in `flow.js` and not called yet.
 
 - `assets/aura-saga/modules.json` is the single source of the load order:
   `{ "version": 1, "base": "/js/desktop/apps/aura-saga/", "modules": [ { "file": "core.js", "kind": "core" } ] }`.
-  `kind` is `core` or `dom`. The list has 51 rows; `app.js` is last. `ui/js/desktop/core/module-loader.js` carries the
+  `kind` is `core` or `dom`. The list has 56 rows; `app.js` is last. `ui/js/desktop/core/module-loader.js` carries the
   same list as a static array (the browser never reads `modules.json`), and `TestAuraSagaRegistration` fails when the
   two differ.
 - P1 order (the first 17 rows): `core`, `rng`, `pack-schema`, `pack`, `rules`, `text`, `world`, `state`, `dialogue`, `commands`,
@@ -91,7 +92,7 @@ Inside the test kit sandbox, `Math.random` and `Date.now` throw.
 - Core modules (`kind: core`) know no browser and have the header ending `DOM-free.` They are checked by
   `TestAuraSagaCoreModulesAreDOMFree` and by `scanCore` in the Node kit.
 - DOM modules (`kind: dom`) have the header `/* AuraSaga <module>: <summary>. DOM. */`. They must have no top-level side
-  effect besides `SG.<name> = …`, because the Node kit loads all 51 files into the one core sandbox, which has no
+  effect besides `SG.<name> = …`, because the Node kit loads all 56 files into the one core sandbox, which has no
   `window`. `TestAuraSagaDomModules` and `scanDom` check header, size (below 700 lines), the forbidden list and the
   four seams below. The class prefix `sg-` is checked by `TestAuraSagaClassPrefix`: every class literal starts with
   `sg-`, and no class or selector is built from a pack id (ids go into `data-sg-*` attributes).
@@ -172,6 +173,42 @@ Inside the test kit sandbox, `Math.random` and `Date.now` throw.
   the desktop material tokens (`--vd-mat-*`). Mind that `--vd-mat-card-color` and the like are *background* colours; text
   uses `--vd-text` or the `*-text` tokens (`TestAuraSagaStylesheetScoped`).
 
+## Phase 3: the AI storyteller and the narrator
+
+Contract: `docs/superpowers/plans/2026-12-05-aura-saga-p3-contract.md`. The server side is
+`internal/aurasaga` and `internal/server/aura_saga_*.go`. The game plays without a model and without a voice: every
+AI path ends in the hand-written text of phase 2, and no AI or narrator failure may stop a turn or hold the queue
+longer than the waits below (450 ms for a window, 2500 ms for a spoken line).
+
+### The five modules and their seams
+
+- `ai-client.js` is the one owner of the calls under `/api/desktop/aura-saga/` (through `SG.net.send` and
+  `SG.net.speech`; `fetch(` stays in `net.js`). It validates every answer with `SG.aiValidate` again, keeps the
+  availability from `meta`, and owns the circuit breaker (3 failures in a row, a new one after 180 s and at every
+  story start through `reset()`). `speak` ignores the breaker. Nothing else sends an AI request.
+- `flow-ai.js` plans and holds the windows: `idle()` asks `SG.director.plan` after each turn, `take()` returns a
+  cached answer at once, waits at most `WAIT_MS` (450) for an outstanding one or gives the fallback, `viewSteps`
+  builds the step list of a window view. An answer for an instance that was taken is dropped.
+- `flow-input.js` is what a typed sentence does (resolve, meta words, candidates, "not understood") plus the two AI
+  paths: free talk in `talk` mode and the intent call in `explore` mode. One request at a time; `cancel()` runs
+  first in `runOffer`, on Escape, in `pause` and in `dispose`. It moved out of `flow-play.js` (together with
+  `uiLine` and `variantKey`) to keep that file below its budget.
+- `narrator.js` turns log lines into speech requests. It never holds the story: it wraps the typing handle
+  (`wrap`), gives a line up 2500 ms after the typing ended, reads the ending page (`read`) and keeps a clip cache.
+  It keeps no story state; `vars` for a key are built from the state passed to it. `audio-voice.js` plays one
+  decoded clip at a time on the `voice` bus and ducks music and ambience through `audio.duck`.
+- Owners on `session`: `flow.js` makes `session.aiClient` and `session.narrator` once, next to `session.audio`, and
+  disposes them with the app. The play flow and the menu reach both through `session`; nothing else creates one.
+- `flow-play.js` keeps the turn loop; `exec('say')` has a second form for generated text (`text`, `ai`, `n`), and
+  `beginTurn(res, command, forced, lead)` puts the optional `lead` steps in front of the planned ones.
+- `ui-menu.js` draws the three rows (AI storyteller, Narrator voice, AI model) and the model page. It only asks `cb`
+  (`ai()`, `models()`, `setModel()`, `refresh()`); a disabled row shows `saga.ui.set.why.<reason>`.
+- A generated answer is data: strict validation, `textContent` only, an effect only through a bundle of the pack.
+  A save keeps ids and the log, never a generated page; a window open at save time reopens with its fallback.
+- Tests: `scripts/test-aura-saga-ai.mjs` and `scripts/test-aura-saga-voice.mjs` (fake fetch with `env.route`, fake
+  audio decode) and the browser smoke `TestDesktopAuraSagaBrowser`, which answers the six routes with counted
+  fixtures (`AURAGO_AURA_SAGA_SCREENSHOTS=<folder>` saves one PNG per station).
+
 ## Work Guidance
 
 - Read plan section 2 before changing a module and implement its shapes exactly. To change the contract, update the
```

````diff
diff --git a/assets/aura-saga/AGENTS.md b/assets/aura-saga/AGENTS.md
--- a/assets/aura-saga/AGENTS.md
+++ b/assets/aura-saga/AGENTS.md
@@ -110,15 +110,18 @@ that falls into a waiting beat or a talk is not lost: the window opens when the
 
 ```json
 { "begegnung": { "trigger": "enter", "at": ["steg"], "when": { "visited": "haus" }, "instances": 1,
-    "reads": ["meter:helfer", "place"], "cast": ["faehrmann"],
+    "reads": ["meter:helfer", "slot:tasche"], "cast": ["faehrmann"],
     "bundles": { "mut": [ { "add": { "helfer": 1 } } ] }, "maxWords": 140,
     "fallbacks": [ { "id": "a", "lines": 2, "options": [ { "id": "ja", "bundle": "mut" }, { "id": "nein" } ] },
                    { "id": "b", "lines": 2, "options": [ { "id": "ja", "bundle": "mut" }, { "id": "nein" } ] } ] } }
 ```
 
-`ai.json`: read by the server only. It holds the tone, world facts, personas (`knows` facts gated by `unlockedBy`,
+`ai.json`: the server reads all of it. It holds the tone, world facts, personas (`knows` facts gated by `unlockedBy`,
 `talkBundles`, `topics`, `fragments` per slot item), window briefs and gated secrets. `unlockedBy` is `beat:<id>`,
-`flag:<id>` or `topic:<tree>.<id>`.
+`flag:<id>` or `topic:<tree>.<id>`. The client fetches the file next to the eight pack files (it may be missing or
+damaged: the story then plays without AI) and keeps only `persons[*].topics`, `persons[*].talkBundles` and the window
+ids, to validate a talk answer and apply a talk bundle. `unlockedBy` gates what reaches a prompt, not what the shipped
+file shows: a player who opens `ai.json` can read the secrets (D2; the endings are readable in the locale file too).
 
 ```json
 { "tone": "Knapp, konkret.", "world": ["Ein Fährsteg am Abend."],
@@ -324,6 +327,19 @@ Story quality rules (story bible, section 0):
 - AI windows: each has a dramatic purpose, an allowed cast, allowed images and sprites, and narrow effects. It needs
   at least two hand-written fallbacks, and as many as it has appearances. Secrets stay out of the AI brief until they
   are unlocked. Fallbacks count towards the word budget.
+- `reads` (amended in P3, rule D12): an interlude is asked for before its window plays, and the answer is cached under
+  a hash of the values in `reads`; every change of a read value asks for a new interlude. A window's `reads` must
+  therefore not name what its own trigger changes: not `place` for an `enter` window, not `phase` for a `phase`
+  window (the linter refuses both). Also leave out a meter that a rule raises in the very turn that opens the window
+  (the probe's `traum` reads `meter:count`, not `meter:tide`, because `nacht_faellt` raises `tide` in the turn that
+  changes the phase): such a read makes every prefetched answer miss. Keep the list short; a meter that moves every
+  turn costs a model call per turn while the window is near. The prompt then says where and when the scene plays
+  from `at` and `when.phase`, so the text still fits the moment.
+- Free talk (P3): a person with an `ai` persona answers free speech in `talk` mode. A talk bundle applies once per
+  person and run (`seen['talk:<person>.<bundle>']`), so free talk cannot farm a meter; give a bundle a small effect.
+  When the model names a `topic` of the persona, the game hands over to the authored lines of that topic and the
+  generated reply is not shown: everything the plot depends on stays in hand-written words. A persona with no
+  topic and no talk bundle switches free talk off for that person.
 
 Authoring patterns that the contract makes necessary:
 
````

```diff
diff --git a/internal/server/AGENTS.md b/internal/server/AGENTS.md
--- a/internal/server/AGENTS.md
+++ b/internal/server/AGENTS.md
@@ -354,6 +354,11 @@ Server-owned HTTP and cross-component integration contracts.
 - Chat runtime wiring: `chibiSenseiRuntime` holds `chat` (a `chatrt.Manager`), `chatMu` and `chatRuns` (the run that loaded each instance key last). `chibiChatConfig` sets the cache root to `<data>/chibi_sensei/runtime`. `chibiSenseiLauncherOverride` (`server.go`) replaces the launcher of the next opened runtime in tests; use `chatrttest.New(true)`. `chibiSmoker` (`chibi_sensei_smoke.go`) is the orchestrator's `Smoker`; it maps `chatrt` refusals to the skipped codes `runtime_not_installed`, `runtime_disabled` and `runtime_busy`. A retired runtime closes its chat manager (`chat.Close()` in `chibi_sensei_service.go`); closing `retiring` cancels the running answers, and their streams still send the error and end events.
 - Verify `go test ./internal/server -run '(?i)(ChibiSensei|DesktopReadonlyCleanupRoutes)' -count=1 -timeout 10m` and `AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run '^TestChibiSenseiAppRealServerBrowser$' -count=1 -timeout 15m`; also `go test ./internal/chibisensei/chatrt/... -count=1`.
 
+### AuraSaga
+
+- `/api/desktop/aura-saga/` (`aura_saga_handlers.go` router and `meta`, `aura_saga_ai.go` route and model call chain for `ai/window`, `ai/talk`, `ai/intent`, `aura_saga_model.go` `ai/model`, `aura_saga_narrate.go` `narrate`, `aura_saga_service.go` runtime). The package `internal/aurasaga` holds everything that needs no HTTP: story view, digest, gating, prompts, validation, speech chunks, narration cache, daily counters, the in-memory store of generated texts. The runtime (`acquireAuraSaga`) is made once per data directory: loader, `Usage` (`<data>/aura-saga/usage.json`), `TextStore`, two window slots, two talk/intent slots, two narrator slots. Every AI route and `narrate` need `desktop:write` and are a read operation (they work on a read-only desktop; `aura_saga.ai.enabled`, `max_calls_per_day` and `narrator.enabled` are the switches); `PUT ai/model` is a write and needs an administrator. `auraSagaRouteConfig` is the one decision of the model route (a saved provider that is gone falls back to the main model and `meta` says `fallback`).
+- Test seams: `Server.auraSagaLLMOverride` (fake `llm.ChatClient`) and `Server.auraSagaTTSOverride` (fake synthesis); stories come from `Server.auraSagaUI` (`os.DirFS("../../ui")` in tests). Fixtures: `auraSagaFixture` and `auraSagaNarratorFixture`. Verify `go test ./internal/aurasaga ./internal/config ./internal/server -run '(?i)(AuraSaga)' -count=1` and the browser smoke `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run '^TestDesktopAuraSagaBrowser' -count=1 -timeout 10m`.
+- Security rules (binding): a request names ids and carries only the player's sentence, every other prompt word comes from shipped files; free text passes `CleanFreeText`, stands inside `security.IsolateExternalData` and both prompt texts pass `GateScanComposedPrompt` before the call; the model's answer is validated against the pack whitelists (`CheckWindow`, `CheckTalk`, `CheckIntent`, a Go port of the client's `ai-validate.js` with the same limits) and the client validates again. Nothing from a request forms a path except the story id and locale (fixed patterns); cache files are named by a hash. Errors and info logs carry codes, never prompts, answers, the player's words or provider messages; every list, body and call has a cap or a deadline.
 
 ### Retro-Net Terminal
 
```

- [ ] **Step 5: Write the amendments into the design document**

Every changed place carries "(amended in P3)". Nothing else in the document changes. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/docs/superpowers/specs/2026-12-04-aura-saga-design.md b/docs/superpowers/specs/2026-12-04-aura-saga-design.md
--- a/docs/superpowers/specs/2026-12-04-aura-saga-design.md
+++ b/docs/superpowers/specs/2026-12-04-aura-saga-design.md
@@ -71,7 +71,7 @@ Three rules keep option 1 honest:
 | Scripts | `scripts/aura-saga-new.mjs`, `aura-saga-text.mjs`, `aura-saga-lint.mjs`, `aura-saga-sim.mjs`, `aura-saga-i18n.mjs`, `build-aura-saga-art.py`, `build-aura-saga-audio.mjs`, `test-aura-saga-*.mjs` |
 | Go package | `internal/aurasaga/` (pack reader, prompt assembly, validation, narration cache) |
 | Handlers | `internal/server/aura_saga_handlers.go`, `aura_saga_ai.go`, `aura_saga_model.go`, `aura_saga_narrate.go` |
-| Config | `internal/config/aura_saga.go` |
+| Config | `internal/config/aura_saga.go`; the seven keys have a block "AuraSaga" on the config page "Virtual Desktop" (`ui/cfg/virtual_desktop.js`), next to the Storymaker block, not a section of their own (amended in P3) |
 
 Story ids are genre ids (`scifi`, `medieval`, `fantasy`, `mystic`, `cyberpunk`), so titles can still change.
 
@@ -157,9 +157,10 @@ Endpoints under `/api/desktop/aura-saga/` (session-authenticated desktop routes,
 
 | Endpoint | Purpose | Limits |
 |---|---|---|
-| `POST ai/window` | one interlude for a named window from a state digest | body 16 KB, 45 s, 900 tokens, text ≤ 140 words |
-| `POST ai/talk` | one reply of a character | body 24 KB, 20 s, 350 tokens, reply ≤ 80 words, history ≤ 8 turns |
-| `POST ai/intent` | map free text to one valid command or none | body 12 KB, 8 s |
+| `POST ai/window` | one interlude for a named window from a state digest | body 64 KiB, 45 s, 1200 tokens, text ≤ 140 words (amended in P3) |
+| `POST ai/talk` | one reply of a character | body 96 KiB, 12 s, 600 tokens, reply ≤ 80 words, history ≤ 8 turns (amended in P3) |
+| `POST ai/intent` | map free text to one valid command or none | body 32 KiB, 8 s, 200 tokens (amended in P3) |
+| `POST narrate` | one speech part of a story text key or a generated text id | body 8 KiB, 45 s (amended in P3) |
 | `GET meta` | AI and narrator availability, model, budget state | |
 | `GET/PUT ai/model` | per-app provider and model (the Storymaker and Chibi Sensei pattern) | |
 
@@ -171,29 +172,42 @@ Endpoints under `/api/desktop/aura-saga/` (session-authenticated desktop routes,
   whitelists, word caps, script check per language, no names outside the cast.
 - **LLM call:** the `chibiLLM.Complete` chain (budget check, `security.GateScanComposedPrompt` on system and user
   text, strict json_schema with json_object retry, `llm.NormalizeJSONContent`). Budget category `aura_saga`. Config:
-  `aura_saga.ai.{enabled, provider, model, max_calls_per_day}` (default 400). Two semaphores: one for prefetch, one
-  for talk and intent, so a prefetch never blocks a reply.
+  `aura_saga.ai.{enabled, provider, model, max_calls_per_day}` (default 400), set in the block "AuraSaga" on the
+  config page "Virtual Desktop" and, for provider and model, in the game menu (amended in P3). Two semaphores: one
+  for prefetch, one for talk and intent, so a prefetch never blocks a reply.
 - **One step ahead:** a window is *near* when its condition holds now or after the next beat and one of its places is
   at most two exits away. The client then requests it in the background (at most two outstanding). The result is
   cached under story, window, instance, locale and a hash of the state values the window declares it reads; if one of
   them changes before the window plays, the result is dropped. On arrival a fresh result plays at once; otherwise the
   game waits no longer than the scene crossfade (300–600 ms) and plays a hand-written fallback. Dreams are requested
-  when the night begins. Three failures in a row switch to fallbacks until the next story start.
+  when the night begins. Three failures in a row switch to fallbacks; the circuit breaker re-arms 3 minutes after it
+  opened and at every story start (amended in P3).
+- **`reads` rule (amended in P3):** the interlude is asked for before its window plays, so the hash of `reads` must be
+  the same at planning time and at the turn that plays the window. A window's `reads` therefore must not name what
+  its own trigger changes: not `place` for an `enter` window, not `phase` for a `phase` window (the linter refuses
+  both), and not a meter a rule raises in that very turn. Otherwise every prefetched answer would miss. The prompt
+  names the place or the phase of the trigger instead.
 - **Consistency:** every played AI situation leaves one short fact in a chronicle that is saved and sent with later
   requests. Hand-written key scenes can react to the bundles an interlude applied.
 - **Latency that remains:** free conversation (1–6 s) and the intent fallback (1–2 s) cannot be pre-generated. The
-  character switches to a listening pose, a quill animates in the log, sound continues, chips stay clickable, and a
-  talk call that exceeds 12 s ends with an in-character pause line. Everything else never waits.
+  character switches to a listening pose, a quill animates on the command line (the waiting mark; amended in P3, it
+  is not in the log), sound continues, chips stay clickable, and a talk call that exceeds 12 s ends with an
+  in-character pause line. Everything else never waits.
 
 ## 8. Narrator
 
 - `POST /api/desktop/aura-saga/narrate` takes text **keys** (and the id of a just-generated AI text), never free
   text; the server resolves them from the shipped locale file. Synthesis through `tools.BuildTTSConfig` and
   `tools.TTSSynthesizeInMemoryContext` (AuraGo's default TTS).
+- **Language (amended in P3):** the narrator reads in the language of the story text. For the built-in voices (Phonon,
+  sanoTTS) the server sets the speech language to the request's locale whatever `tts.language` says; a voice that does
+  not speak that language is not offered (the toggle is disabled with the reason `language`).
 - Disk cache under the data directory, keyed by provider, voice, language, speed and text, with an LRU cap
   (`aura_saga.narrator.cache_mb`, default 200). A replay costs nothing.
-- Prefetch: with a local TTS the next likely texts are synthesised ahead; with a cloud TTS only the current text is
-  requested, sentence by sentence, under a daily character cap (`max_daily_cloud_chars`).
+- No look-ahead across lines (amended in P3): a line is requested when it is typed, for a local and for a cloud
+  voice alike; within a long line the next part is requested while the current one plays. A cloud voice runs under a
+  daily character cap (`max_daily_cloud_chars`). A line whose clip has not arrived 2.5 s after its typing ended stays
+  silent and the story goes on.
 - Music ducks by 9 dB and ambience by 6 dB while the narrator speaks. If TTS is not configured the toggle is disabled
   with a short reason.
 
```

- [ ] **Step 6: Run everything once more**

This is the state the phase is handed over in.

Run: `npm run test:aura-saga`

Expected: exit code 0 and 344 lines that start with `PASS`.

Run: `go test ./ui -run "(?i)(AuraSaga)" -count=1`

Expected: exit code 0. The output ends with a line that starts with `ok` and names `aurago/ui`.

Run: `go build ./...`

Expected: exit code 0.

Run: `go test ./internal/aurasaga -count=1`

Expected: exit code 0.

Run: `go test ./internal/config -run "(?i)(AuraSaga)" -count=1`

Expected: exit code 0.

Run: `go test ./internal/server -run "(?i)(AuraSaga)" -count=1`

Expected: exit code 0.

Run: `go test ./internal/tools -run "(?i)(TTSCacheKey)" -count=1`

Expected: exit code 0.

- [ ] **Step 7: Commit**

Run the graph check of section 0 first. `git diff --cached --name-only` must list only files of this task.

```bash
git add -f ui/desktop_aura_saga_browser_test.go ui/js/desktop/apps/aura-saga/AGENTS.md assets/aura-saga/AGENTS.md internal/server/AGENTS.md docs/superpowers/specs/2026-12-04-aura-saga-design.md
git diff --cached --name-only
git commit -m "test(aura-saga): browser walk through AI window, free talk, intent, narrator and model page; guides and design amendments" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- ui/desktop_aura_saga_browser_test.go ui/js/desktop/apps/aura-saga/AGENTS.md assets/aura-saga/AGENTS.md internal/server/AGENTS.md docs/superpowers/specs/2026-12-04-aura-saga-design.md
```
