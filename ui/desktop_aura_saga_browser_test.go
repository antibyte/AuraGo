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
