### Task 12: Browser smoke test, the two guides, the final run

The Node suites prove the app against a fake browser. This task proves once, in a real one, that it loads through the desktop and plays: the shelf, a new game, a typed command, a clicked sentence, a choice page, a move, an interlude window, a save, a reload with resume, and a stage that stands still when the system asks for reduced motion. It is an acceptance test of finished code, so it has no red step: it must pass on its first run.

The two guides (`AGENTS.md`) tell the next person who changes the module folder or writes a story what this phase added. Contract: section 12.3.

**Files:**
- Test: `ui/desktop_aura_saga_browser_test.go`
- Modify: `ui/js/desktop/apps/aura-saga/AGENTS.md`
- Modify: `assets/aura-saga/AGENTS.md`

- [ ] **Step 1: Write the browser smoke test**

It runs only when `AURAGO_RUN_BROWSER_SMOKE=1` is set (gate `requirePrecisionBrowserSmoke`), fails on any console error, and sets the motion preference itself for every step whose result depends on it.

File: `ui/desktop_aura_saga_browser_test.go`

```go
package ui

import (
	"encoding/json"
	"fmt"
	"net/http"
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
}

func newAuraSagaBrowser(t *testing.T, width, height int) *auraSagaBrowser {
	t.Helper()
	page := desktopAuditBrowserWith(t, map[string]http.Handler{}, func(l *launcher.Launcher) { l.Set("mute-audio") }).CancelTimeout().Timeout(5 * time.Minute)
	page.MustSetViewport(width, height, 1, false)
	b := &auraSagaBrowser{t: t, page: page, started: time.Now()}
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

func TestDesktopAuraSagaBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	b := newAuraSagaBrowser(t, 1280, 800)
	page := b.page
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

	// 6. Back to the jetty: the interlude page with two options.
	page.MustElement(`button.sg-exit[data-sg-dir="s"]`).MustClick()
	b.wait(30*time.Second, "interlude page", `()=>!!document.querySelector('[data-sg-mode="window"] .sg-page[data-sg-page="window"]')&&document.querySelectorAll('.sg-page[data-sg-page="window"] .sg-page-line').length>=2`)
	b.key(input.Digit1)
	b.mode("explore")
	b.idle()
	if got := b.str(`()=>window.AuraSagaApp.debug.snapshot().placeId`); got != "steg" {
		t.Fatalf("jetty: the place is %q, want steg", got)
	}
	b.check("interlude")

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
```

- [ ] **Step 2: Run it without the gate: it compiles and skips**

Run: `go test ./ui -run "^TestDesktopAuraSagaBrowser$" -count=1`

Expected: exit code 0.

- [ ] **Step 3: Run it in a real browser**

This needs Chrome or Chromium on the machine. Run the command from a normal shell: headless Chrome does not start from a sandboxed tool shell (the error reads "Failed to get the debug url"). If a step fails, the message names it. Do not run the other browser suites of package `ui` for this plan; the full `Desktop.*Browser` run takes about eleven minutes. Old headless browsers of earlier runs may be alive on the machine: leave them alone.

Run: `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run "^TestDesktopAuraSagaBrowser$" -count=1 -timeout 30m`

Expected: exit code 0. The run takes about a minute.

- [ ] **Step 4: Update the two guides**

Both files are tracked although `AGENTS.md` is git-ignored here, so the commit step stages them with `-f`. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/ui/js/desktop/apps/aura-saga/AGENTS.md b/ui/js/desktop/apps/aura-saga/AGENTS.md
index 3e1c31620..ba9ac901b 100644
--- a/ui/js/desktop/apps/aura-saga/AGENTS.md
+++ b/ui/js/desktop/apps/aura-saga/AGENTS.md
@@ -4,8 +4,11 @@
 
 This folder holds the AuraSaga text-adventure engine. Each module is a classic script in one IIFE that attaches to
 the namespace `AuraSaga` (short `SG`); together they play a declarative story pack. The engine is a pure function:
-`SG.engine.apply(pack, state, command) → { state, events }`. In phase P1 all 17 modules are DOM-free core modules
-that run in Node. Presentation (P2) and the server AI (P3) consume the events and call only the frozen APIs.
+`SG.engine.apply(pack, state, command) → { state, events }`. The 17 modules of phase P1 and eight more (`words`,
+`sentence`, `offers`, `scene`, `pacing`, `interlude`, `log-core`, `prefs`) are DOM-free core modules that run in Node.
+The other 26 modules of phase P2 are DOM modules: stage, widgets, audio, saves, screens and the desktop entry
+(`app.js`). They consume the events of the engine and call only the frozen APIs. The server AI (P3) will plug in
+through `SG.ports`, which is declared in `flow.js` and not called yet.
 
 ## Ownership
 
@@ -17,8 +20,9 @@ that run in Node. Presentation (P2) and the server AI (P3) consume the events an
   first version, and where they differ from this folder, this folder is right. The design is
   `docs/superpowers/specs/2026-12-04-aura-saga-design.md`; the five stories are in
   `docs/superpowers/specs/2026-12-04-aura-saga-story-bible.md`. Both are git-ignored and live in the main checkout.
-- Guards: `ui/desktop_aura_saga_test.go` (Go) and `scripts/aura-saga-test-kit.mjs` (Node vm sandbox, `check`,
-  `summary`, `scanCore`, pack and table loaders).
+- Guards: `ui/desktop_aura_saga_test.go`, `ui/desktop_aura_saga_data_test.go` and `ui/desktop_aura_saga_registration_test.go` (Go),
+  `scripts/aura-saga-test-kit.mjs` (Node vm sandbox, `check`,
+  `summary`, `scanCore`, `scanDom`, pack and table loaders) and `scripts/aura-saga-dom-kit.mjs` (the fake browser).
 
 ## Local Contracts
 
@@ -26,8 +30,10 @@ that run in Node. Presentation (P2) and the server AI (P3) consume the events an
 
 - `assets/aura-saga/modules.json` is the single source of the load order:
   `{ "version": 1, "base": "/js/desktop/apps/aura-saga/", "modules": [ { "file": "core.js", "kind": "core" } ] }`.
-  `kind` is `core` or `dom`; every P1 module is `core`.
-- P1 order: `core`, `rng`, `pack-schema`, `pack`, `rules`, `text`, `world`, `state`, `dialogue`, `commands`,
+  `kind` is `core` or `dom`. The list has 51 rows; `app.js` is last. `ui/js/desktop/core/module-loader.js` carries the
+  same list as a static array (the browser never reads `modules.json`), and `TestAuraSagaRegistration` fails when the
+  two differ.
+- P1 order (the first 17 rows): `core`, `rng`, `pack-schema`, `pack`, `rules`, `text`, `world`, `state`, `dialogue`, `commands`,
   `engine`, `triggers`, `lexicon`, `parser`, `director`, `ai-validate`, `save-core`.
 - Every `.js` file in this folder is listed exactly once and every listed file exists (`TestAuraSagaModulesExist`).
   Add the row in the same commit as the file.
@@ -78,12 +84,100 @@ Inside the test kit sandbox, `Math.random` and `Date.now` throw.
 - `triggers.run` knows five kinds: `start`, `enter`, `phase`, `command` and `option`. Repeating rules tick only in
   a `command` run.
 
+## Phase 2: the playable surface
+
+### Two kinds of module
+
+- Core modules (`kind: core`) know no browser and have the header ending `DOM-free.` They are checked by
+  `TestAuraSagaCoreModulesAreDOMFree` and by `scanCore` in the Node kit.
+- DOM modules (`kind: dom`) have the header `/* AuraSaga <module>: <summary>. DOM. */`. They must have no top-level side
+  effect besides `SG.<name> = …`, because the Node kit loads all 51 files into the one core sandbox, which has no
+  `window`. `TestAuraSagaDomModules` and `scanDom` check header, size (below 700 lines), the forbidden list and the
+  four seams below. The class prefix `sg-` is checked by `TestAuraSagaClassPrefix`: every class literal starts with
+  `sg-`, and no class or selector is built from a pack id (ids go into `data-sg-*` attributes).
+- Where a DOM module needs a browser feature, it asks a seam, so every feature has one owner:
+  - `kit.js` owns `document.`, timers (`kit.clock.after`, `kit.clock.frame`), `performance.now`, `Date.now(`,
+    `Math.random(`, `matchMedia`, `ResizeObserver` and `Intl.`. `kit.el` sets class and text only; `kit.attr` has an
+    allow-list of attribute names, so nothing can set `on*`, `href` or `src`.
+  - `net.js` owns `fetch(` and `new Image`. Paths come only from `net.paths.*`, which check every part and add `?v=`.
+  - `save.js` owns `localStorage`, with a memory store when storage is off.
+  - `audio.js` owns `AudioContext`.
+- Why: a seam can be faked in one place, and the guards can forbid the rest. Do not widen a seam list to make a module
+  pass; move the call into the seam.
+
+### Testing a DOM module
+
+- `scripts/aura-saga-dom-kit.mjs` is a fake browser: a small DOM, a manual clock, `fetch`, `Image`, `localStorage`
+  (modes `ok`, `quota`, `throw`), `matchMedia`, `ResizeObserver`, a recording 2D canvas and a recording
+  `AudioContext`. `loadApp(need, options)` loads the modules and returns `{ SG, env }`; `env.advance(ms)`,
+  `env.frame()` and `await env.settle()` move time and promises; `click`, `pressKey` and `typeText` act like a user.
+- A DOM suite is written like this: load the modules it needs, mount a root with `env.mount()`, build the widget,
+  drive it with `click` and `pressKey`, advance the clock, then assert on the DOM (`env.byData`, `env.text`) or on the
+  canvas recorder. Suites print one `PASS <name>` line per check; the check lists are in the plan and are complete.
+- The fake has no layout and no CSS. Pixels, focus order, real audio, the real `ResizeObserver` and the real shell are
+  proven only by the browser smoke `TestDesktopAuraSagaBrowser` (`AURAGO_RUN_BROWSER_SMOKE=1`, see Verification).
+  Anything visual is checked there or by looking at a screenshot.
+
+### Text comes from locale keys
+
+- No module contains a display string. Chrome text is `T.t('shelf.begin')` (the UI table of the desktop language, key
+  `saga.ui.shelf.begin`); play text is `T.p(key)` or `T.line(key)` (story override first, then the story-locale table).
+  The play screen runs in the story locale: `ui-log`, `ui-input`, `ui-actions`, `ui-hud`, `ui-panels`, `ui-page` and
+  `stage` use `T.p` only, even for their `aria-label`s; `T.t` belongs to `ui-shelf`, `ui-menu` and `flow` (shelf, menu,
+  loading and error screens). A missing key gives an empty string and one console warning, so a typo is visible in the
+  smoke test.
+- The one exception is `shell.t('desktop.aura_saga_load_failed')` for the error screen shown before any table is loaded.
+- A literal `'saga.ui.…'` and every `T.t('…')` must exist in `ui/lang/aura-saga/en.json`
+  (`TestAuraSagaLiteralTextKeysExist`). Literals of the form `t('key', 'text')` and `t('key') || 'text'` are forbidden by
+  repository tests. Add a key to `assets/aura-saga/i18n/en.json` first, then run `scripts/aura-saga-i18n.mjs`
+  (see `assets/aura-saga/AGENTS.md`); never edit `ui/lang/aura-saga/<locale>.json` by hand.
+
+### Frame loop and audio
+
+- The stage draws only through `kit.clock.frame`, at most 30 frames per second, and only while something moves: a fade,
+  a grade mix, a card, a moving effect, drift (with a picture) or an animated sprite. Otherwise it draws once per change
+  and asks for no frames. `debug.snapshot().frames` counts draws, which is how the smoke test proves the idle stage is
+  idle.
+- Reduced motion means the desktop animation switch (`body[data-animations="false"]`), the system setting, or the app
+  setting `motion`. Under it nothing moves: no particles, no drift, short fades, no slide. The stylesheet puts every
+  transition under `prefers-reduced-motion: no-preference` and `data-sg-motion=full`.
+- An inactive window (another desktop window has focus, the window is hidden or minimised, the page is hidden) stops the
+  frame loop and suspends audio. `kit.watchActive` polls `shell.isActive()` every 400 ms because no event fires when
+  another window takes the focus.
+- Audio is procedural (no audio files). The `AudioContext` is created on the first `pointerdown` or `keydown` in the
+  app (`audio.unlock()`); before that every call only records the wish. Volumes are squared, then ramped with
+  `setTargetAtTime`. At most 16 sound-effect voices play at once. The music scheduler is pumped by a timer, not by the
+  frame loop, because frames stop with the stage.
+
+### Where saves live
+
+- `localStorage`, only through `save.js`, keys under `aurago.desktop.aura-saga.`: `settings.v1`, `progress.v1`,
+  `save.<story>.<slot>.v1` (slots `auto`, `1`, `2`, `3`), `save.<story>.<slot>.v1.bak` (raw copy of a damaged slot) and
+  `dev.v1` (`"1"` shows dev stories such as the probe on the shelf).
+- The window closes through `shell.setWindowBeforeClose`; `app.js` flushes the autosave there and again in `dispose`.
+  A closed window is not restored with the desktop session (`session-runtime.js`).
+- Saves are validated on read (`save-core`, `log-core.clean`); text of a save never reaches the DOM as markup.
+
+### Registration
+
+- The app is registered in `internal/desktop/types.go` (`BuiltinApps`), `module-loader.js` (assets), `desktop-foundation.js`
+  (glyph, global name), `menus-and-routing.js` (render branch), `window-shell-runtime.js` (size presets),
+  `session-runtime.js` (no restore) and the 16 `ui/lang/desktop/*.json` files (`desktop.app_aura_saga`,
+  `desktop.aura_saga_load_failed`). After a change to any `core/` file run `npm run build:ui`; the bundle is generated.
+- The shell calls `AuraSagaApp.render(host, windowId, shell)` with `shell = { esc, t, api, readonly, notify, lang,
+  isActive, setWindowBeforeClose, focusWindow }` and `AuraSagaApp.dispose(windowId)` on close.
+- `ui/css/desktop-app-aura-saga.css` scopes every selector under `.sg-app`, has no `@import` and no remote `url(`, and reads
+  the desktop material tokens (`--vd-mat-*`). Mind that `--vd-mat-card-color` and the like are *background* colours; text
+  uses `--vd-text` or the `*-text` tokens (`TestAuraSagaStylesheetScoped`).
+
 ## Work Guidance
 
 - Read plan section 2 before changing a module and implement its shapes exactly. To change the contract, update the
   plan first, then the modules, the tests and both AuraSaga guides, all in one change.
 - Keep the Node suites lean: they print `PASS <name>` per check and end with `ok <n> checks in <ms> ms`. Values from
   the vm sandbox have foreign prototypes, so compare them after `JSON.parse(JSON.stringify(value))`.
+- A change to a shared registration file also needs the tests of the other apps that read it as text: run
+  `go test ./ui -run "(?i)(Registration|I18n|Materials|LineBudget|IconSize|BuiltinApp|StartMenu|Unkernel|Bundle|Shell)" -count=1`.
 - Before editing an existing function, run the GitNexus impact check that the root `CLAUDE.md` requires.
 - New `AGENTS.md` files and everything under `docs/` are git-ignored: `git add -f <path>`, then `git ls-files <path>`.
 
@@ -96,6 +190,9 @@ Inside the test kit sandbox, `Math.random` and `Date.now` throw.
   `node scripts/test-aura-saga-compile.mjs`, `node scripts/test-aura-saga-probe.mjs`, `node scripts/test-aura-saga-lint.mjs`,
   `node scripts/test-aura-saga-sim.mjs`
 - `go test ./ui -run "(?i)(AuraSaga)" -count=1`
+- Browser smoke (a real headless Chrome; start it from a normal shell, not from a sandbox):
+  `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run "^TestDesktopAuraSagaBrowser$" -count=1 -timeout 30m`. The test emulates
+  the motion preference itself, because headless Chrome inherits the Windows animation setting.
 
 ## Child DOX Index
 
```

```diff
diff --git a/assets/aura-saga/AGENTS.md b/assets/aura-saga/AGENTS.md
index ae4e4625e..5587d2e7b 100644
--- a/assets/aura-saga/AGENTS.md
+++ b/assets/aura-saga/AGENTS.md
@@ -25,8 +25,11 @@ worked example. Read its files alongside this guide.
 | `ui/3d/aura-saga/v1/<story>/*.json` | The nine pack files (shipped) |
 | `assets/aura-saga/stories/<story>/text/de/*.md` | German source text (not shipped) |
 | `ui/lang/aura-saga/<story>/<locale>.json` | Compiled text, generated; never edit by hand |
+| `ui/3d/aura-saga/v1/shelf.json` | The shelf: one entry per story (shipped, written by hand) |
 | `assets/aura-saga/modules.json` | Engine load order (not story data) |
 | `assets/aura-saga/lexicon/<locale>.json`, `parser-golden/<locale>.json` | Parser word lists and golden phrases |
+| `assets/aura-saga/i18n/<locale>.json` | Interface texts of the app (`saga.ui.*`), the master is `en` |
+| `ui/lang/aura-saga/<locale>.json` | Interface texts plus lexicon, generated, 16 files, never edit by hand |
 
 All ids match `^[a-z][a-z0-9_]{0,39}$`. Until every translation exists, a story locale folder holds only `de.json`;
 a folder that holds `en.json` must hold all 16 locales.
@@ -234,6 +237,71 @@ Ein zweiter Absatz.
   that already has a pack folder, a source folder or a text table, Windows device names such as `con`, and a
   `--title` that would break the source file.
 
+### Presentation: how a story looks and sounds
+
+Everything the player sees and hears beyond the text is data in the pack. Presentation keys are optional; a story
+without them still plays, on a painted backdrop with the default look. `node scripts/aura-saga-lint.mjs <story>` runs
+`scene.check` and reports a bad value as an error. Colours are `#rrggbb` only; coordinates are fractions (0 to 1) of
+the 1600 by 900 frame. Unknown ids are dropped (an unknown `sfx` is silent, any `music` id picks a mood), so a typo
+costs the effect, not the game: run the linter.
+
+- `story.json` `look`: `{ "palette": { "ink", "paper", "accent", "shade", "glow" }, "type", "ornament" }`. `type` is
+  `serif`, `humanist`, `grotesk`, `mono` or `slab` (local font stacks, no font files). `ornament` is `rule`, `knot`, `wave`,
+  `circuit`, `star`, `leaf` or `frost`. Pick ink on paper with real contrast: the log is ink on paper. The same `look`
+  goes into the shelf entry, which draws the cover.
+- `story.json` `effects`: a map of effect definitions, `{ "dunst": { "type": "fog", "density": 0.35 } }`. The types are
+  `rain`, `snow`, `dust`, `embers`, `fog`, `smoke`, `leaves`, `waterline`, `glitch` and `candle`; each has its own numbers
+  (see `SG.scene.FX_TYPES` in `ui/js/desktop/apps/aura-saga/scene.js`). A place lists effect ids in `fx` (at most 6 per
+  scene); an id with no definition falls back to the built-in type of the same name. `waterline` can follow a meter
+  with `"meter": "tide", "levels": [...]`, one height per meter value. Under reduced motion particles are not drawn;
+  fog and the waterline stay as a still picture.
+- `story.json` `ambiences` maps a place's `ambience` id to a bed: a built-in (`water`, `wind`, `room`), `{ "base", "level" }`
+  or a full bed object (noise layers with filter and LFO, plus timed events `drip`, `gust` or `creak`). An unknown id
+  is silence. The bed crossfades when the player changes place.
+- `story.json` `synth`: the music is generated, not played from a file. Use a built-in preset id (`calm`) or an object
+  that overrides fields of it (`root`, `scale`, `bpm`, voices, moods). The moods `calm`, `tense` and `end` exist in every
+  preset; a music cue picks one by name.
+- `story.json` `grades`: colour grades by id, which replace or add to the built-ins `dusk`, `night` and `candle`:
+  `{ "tint", "mode", "amount", "vignette", "desat", "lift", "flicker" }`. A place sets `grade`; a variant can replace it,
+  and an interior keeps its own light.
+- Places: `fx`, `ambience`, `grade`, `drift` (slow camera drift, default true; it needs a picture), `sprites`,
+  `hotspots` (`{ "kind": "thing" | "person" | "exit", "id", "rect": [x, y, w, h] }`, so the stage can be clicked) and
+  `stand` (`{ "<person>": { "x", "y", "layer" } }`). A variant may replace `sprites`, `fx`, `ambience`, `grade` and
+  `hotspots`. Without art the stage is not clickable and the chips are the way in.
+- Cues: the effect `{ "cue": { "kind": "music" | "sfx" | "sprite" | "fx" | "grade", "id": … } }` in any `do` list changes
+  the presentation from then on; `"id": "none"` clears it (for `sfx` nothing is kept, it plays once). Cues stay in
+  effect across a save and load.
+- Sprites and pictures arrive with the art phase. The shelf entry lists the picture names (`art`, bare names such
+  as `cover` or `ending_bleiben`) and whether an atlas exists (`atlas`); the app requests only what the shelf lists, so a
+  story never causes a 404.
+- Chapter and phase names: `chapter.<id>.name` and `phase.<id>.name` give the card that appears on the stage when
+  they change. `tagline` is the line under the title on the shelf. A story can also give its own wording of any
+  interface line marked in-world, as `saga.<story>.ui.<rest>` (with `_2` and `_3` variants); that is how a genre gets
+  its own voice.
+
+### The shelf file
+
+`ui/3d/aura-saga/v1/shelf.json` lists the stories, at most 64 KB, written by hand. An entry has `id`, `shelf`, `order`,
+`sourceLocale`, `locales` (the locales that exist on disk), `endings` (the number the shelf counts against), `look`
+(as in `story.json`), `title` and `tagline` per locale, `art` and `atlas`. `shelf` is `true` (shown), `"dev"` (shown when no
+`true` entry exists, or when the player has set `dev.v1`; it carries the "Test story" ribbon) or `false`. The first
+`true` entry hides the probe. `TestAuraSagaShelf` checks that each id has a pack folder and each listed picture exists.
+
+### Interface texts and how locale files become shipped files
+
+- The texts of the app itself (shelf, menu, refusals, the words of the command line) are not in a pack. They are
+  `assets/aura-saga/i18n/<locale>.json` (flat, keys `saga.ui.*`, `en` is the master) and
+  `assets/aura-saga/lexicon/<locale>.json` (keys `saga.lex.*`: verbs, directions, word endings, `mode` `space` or `nospace`).
+- `node scripts/aura-saga-i18n.mjs` merges both into the 16 files of `ui/lang/aura-saga/<locale>.json`, sorted. It fails,
+  and never fills a gap with English, when a key set or a `{placeholder}` set differs from `en`, a value is empty or
+  broken, or a file is over 64 KB. `--check` writes nothing and fails when a shipped file is stale. Edit the sources,
+  run the generator, commit both.
+- A new interface key therefore needs 16 translations, and a new language word list needs a golden-phrase file
+  (`parser-golden/<locale>.json`, written with names in that language) so the parser tests cover it.
+- The story's own text follows the same rule in its folder: sources in German Markdown, compiled by
+  `aura-saga-text.mjs` into `ui/lang/aura-saga/<story>/<locale>.json`. A story folder holds only `de.json` until every
+  translation exists; the app then plays the story in its source locale and keeps the chrome in the interface language.
+
 ## Work Guidance
 
 Story quality rules (story bible, section 0):
@@ -279,6 +347,7 @@ Authoring patterns that the contract makes necessary:
 
 - `node scripts/aura-saga-text.mjs <story> --check`, `node scripts/aura-saga-lint.mjs <story>`,
   `node scripts/aura-saga-sim.mjs <story>`
+- `node scripts/aura-saga-i18n.mjs --check`
 - `node scripts/test-aura-saga-compile.mjs`, `node scripts/test-aura-saga-probe.mjs`
 - `go test ./ui -run "(?i)(AuraSaga)" -count=1`
 
```

- [ ] **Step 5: Final run**

Run: `npm run test:aura-saga`

Expected: exit code 0 and 295 lines that start with `PASS`.

Run: `go test ./ui -run "(?i)(AuraSaga)" -count=1`

Expected: exit code 0. The output ends with a line that starts with `ok` and names `aurago/ui`.

Run: `npm run check:ui`

Expected: exit code 0.

Run: `! go test ./ui -run '^TestFrontend_StaticI18nKeysExistInEnglishBundle$' -count=1 2>&1 | grep "apps/aura-saga/"`

Expected: exit code 0. It prints nothing.

- [ ] **Step 6: Commit**

Run the graph check of section 0 first. `git diff --cached --name-only` must list only files of this task.

```bash
git add -f ui/desktop_aura_saga_browser_test.go ui/js/desktop/apps/aura-saga/AGENTS.md assets/aura-saga/AGENTS.md
git diff --cached --name-only
git commit -m "test(aura-saga): browser smoke test; guides for phase 2" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- ui/desktop_aura_saga_browser_test.go ui/js/desktop/apps/aura-saga/AGENTS.md assets/aura-saga/AGENTS.md
```
