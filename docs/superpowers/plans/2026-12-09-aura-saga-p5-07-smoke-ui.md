### Task 7: Browser smoke and the UI fixes

The phase ends with one walk in a real browser (contract D17) and two fixes that the German text showed on the real stage.

- **Long exit names.** `Schwellenhaus` and similar words overflowed the compass keys. The button takes a size class from the longest word of the name.
- **Enter on the shelf.** The shelf focuses its first cover, which is the public story now. Focus sets the selected cover, so Enter opens the cover you see.
- **The probe stays testable.** It is hidden from players (`shelf: "dev"`); its smoke turns the dev flag on and selects the probe cover with ArrowRight.

**Files:**
- Test: `scripts/test-aura-saga-ui.mjs`
- Modify: `ui/css/desktop-app-aura-saga.css`
- Modify: `ui/js/desktop/apps/aura-saga/ui-actions.js`
- Modify: `ui/js/desktop/apps/aura-saga/ui-shelf.js`
- Test: `ui/desktop_aura_saga_browser_test.go`
- Test: `ui/desktop_aura_saga_fantasy_browser_test.go`

- [ ] **Step 1: Write the failing check**

Apply each diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

Two cases: a long German exit name gets `sg-exit-to--long` (10 or more letters in its longest word) or `sg-exit-to--longer` (13 or more), and on the shelf a focused cover becomes the selected one, so Enter opens the cover that has the focus.

```diff
diff --git a/scripts/test-aura-saga-ui.mjs b/scripts/test-aura-saga-ui.mjs
--- a/scripts/test-aura-saga-ui.mjs
+++ b/scripts/test-aura-saga-ui.mjs
@@ -3,7 +3,7 @@ import assert from 'node:assert/strict';
 import { check, summary, readPackFiles, readJson, probeLang } from './aura-saga-test-kit.mjs';
 import { loadApp } from './aura-saga-dom-kit.mjs';
 
-const NEED = ['kit', 'stage-paint', 'ui-log', 'ui-input', 'ui-actions', 'ui-hud', 'ui-panels', 'ui-page', 'ui-menu'];
+const NEED = ['kit', 'stage-paint', 'ui-log', 'ui-input', 'ui-actions', 'ui-hud', 'ui-panels', 'ui-page', 'ui-menu', 'ui-shelf'];
 const plain = (v) => JSON.parse(JSON.stringify(v));
 const DIR = 'ui/3d/aura-saga/v1/probe';
 
@@ -805,4 +805,43 @@ await check('unknown words are glyphs in ending page, journal and records; learn
     check1(env.find(page.el, 'sg-page-title'), true, gloss);
 });
 
+await check('compass: long exit names get a size class by their longest word', () => {
+    const { env, SG, session, host, build, ctx } = setup();
+    const actions = SG.uiActions.create(host, session, { run() {} });
+    const set = plain(build());
+    const names = { n: 'Das Ufer', ne: 'Lampengang', e: 'Gezeitengrund', se: 'Rathalle der Müller zum Fluss', s: 'Schwellenhaus', sw: 'Brückenplatz' };
+    set.exits = Object.keys(names).map((d) => Object.assign({}, set.exits[0], { dir: d, toName: names[d], enabled: true, custom: false }));
+    actions.render(set, { ctx });
+    const cls = (d) => env.find(env.byData(actions.parts.compass, 'dir', d), 'sg-exit-to').className.split(/\s+/).filter((c) => c.indexOf('sg-exit-to--') === 0);
+    assert.deepEqual(cls('n'), [], 'short name');
+    assert.deepEqual(cls('ne'), ['sg-exit-to--long'], '10 characters');
+    assert.deepEqual(cls('e'), ['sg-exit-to--longer'], '13 characters');
+    assert.deepEqual(cls('se'), [], 'a long name made of short words');
+    assert.deepEqual(cls('s'), ['sg-exit-to--longer'], 'Schwellenhaus is 13');
+    assert.deepEqual(cls('sw'), ['sg-exit-to--long'], 'Brückenplatz is 12 characters (umlaut counts once)');
+    actions.dispose();
+});
+
+await check('shelf: Enter opens the focused cover, arrows still move', () => {
+    const { env, SG, session, host } = setup();
+    const opened = [];
+    const shelf = SG.uiShelf.create(host, session, { open: (id, mode) => opened.push(id + ':' + mode) });
+    const entry = (id) => ({ id, look: {}, title: { en: id }, sourceLocale: 'en', endings: 1, tagline: { en: '' }, shelf: 'main' });
+    shelf.render([entry('aaa'), entry('bbb'), entry('ccc')], { stories: {} }, {}, []);
+    const covers = env.findAll(shelf.el, 'sg-cover');
+    assert.equal(covers.length, 3);
+    covers[1].focus();
+    shelf.activate();
+    assert.deepEqual(opened, ['bbb:new'], 'the focused cover opens');
+    env.find(covers[2], 'sg-btn').focus();
+    shelf.activate();
+    assert.deepEqual(opened, ['bbb:new', 'ccc:new'], 'focus inside a cover counts too');
+    shelf.move(-1);
+    assert.equal(env.document.activeElement, covers[1], 'arrow keys move from the focused cover');
+    shelf.move(1);
+    shelf.move(1);
+    assert.equal(env.document.activeElement, covers[0], 'and wrap');
+    shelf.dispose();
+});
+
 summary();
```

- [ ] **Step 2: Run the UI suite and see it fail**

The exit buttons carry no size class, and the shelf selects by the arrow keys only.

Run: `node scripts/test-aura-saga-ui.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL compass: long exit names get a size class by their longest word`

- [ ] **Step 3: Fix the two UI problems**

Apply each diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

German exit names such as `Schwellenhaus` did not fit their key: the button shrinks the text by its longest word and hyphenates where the page language allows it. The shelf puts its selection where the focus goes, so Tab then Enter opens the cover you see.

```diff
diff --git a/ui/css/desktop-app-aura-saga.css b/ui/css/desktop-app-aura-saga.css
--- a/ui/css/desktop-app-aura-saga.css
+++ b/ui/css/desktop-app-aura-saga.css
@@ -378,7 +378,9 @@
     text-align: center; line-height: 1.15; overflow: hidden;
 }
 .sg-app .sg-exit-dir { font-size: .72em; font-variant-caps: all-small-caps; letter-spacing: .14em; color: var(--sg-rail-soft); text-transform: lowercase; }
-.sg-app .sg-exit-to { max-width: 100%; font-family: var(--sg-font); font-size: 1em; font-weight: 600; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; }
+.sg-app .sg-exit-to { max-width: 100%; font-family: var(--sg-font); font-size: 1em; font-weight: 600; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; hyphens: auto; }
+.sg-app .sg-exit-to--long { font-size: .86em; }
+.sg-app .sg-exit-to--longer { font-size: .76em; }
 .sg-app .sg-exit-cost { font-size: .72em; color: var(--sg-rail-soft); font-variant-numeric: tabular-nums; }
 .sg-app .sg-exit:hover:not(:disabled):not([aria-disabled=true]), .sg-app .sg-compass-look:hover { background: var(--sg-key-hover); }
 .sg-app .sg-exit:active:not(:disabled):not([aria-disabled=true]), .sg-app .sg-compass-look:active { background: var(--sg-key-on-bg); color: var(--sg-key-on-ink); box-shadow: var(--sg-key-on-edge); }
```

```diff
diff --git a/ui/js/desktop/apps/aura-saga/ui-actions.js b/ui/js/desktop/apps/aura-saga/ui-actions.js
--- a/ui/js/desktop/apps/aura-saga/ui-actions.js
+++ b/ui/js/desktop/apps/aura-saga/ui-actions.js
@@ -194,7 +194,9 @@
                 const b = button('compass', host, o.custom ? 'sg-exit sg-exit--custom' : 'sg-exit', null, { kind: 'offer', offer: o });
                 kit.attr(b, 'data-sg-dir', o.dir);
                 if (!o.custom) b.appendChild(kit.el('span', 'sg-exit-dir', T.p('dir_short.' + o.dir)));
-                b.appendChild(kit.el('span', 'sg-exit-to', o.custom ? o.label : o.toName));
+                const toText = o.custom ? o.label : o.toName;
+                const longest = String(toText || '').split(/\s+/).reduce(function (m, w) { return Math.max(m, Array.from(w).length); }, 0);
+                b.appendChild(kit.el('span', 'sg-exit-to' + (longest >= 13 ? ' sg-exit-to--longer' : longest >= 10 ? ' sg-exit-to--long' : ''), toText));
                 const note = o.enabled === false ? o.whyText : o.costText;
                 b.appendChild(kit.el('span', 'sg-exit-cost', note));
                 if (o.enabled === false) off(b, true, o.why);
```

```diff
diff --git a/ui/js/desktop/apps/aura-saga/ui-shelf.js b/ui/js/desktop/apps/aura-saga/ui-shelf.js
--- a/ui/js/desktop/apps/aura-saga/ui-shelf.js
+++ b/ui/js/desktop/apps/aura-saga/ui-shelf.js
@@ -132,6 +132,11 @@
                 offs.push(kit.on(primary, 'click', function () { open('new'); }, session.signal));
             }
             const rec = { node: node, primary: primary, id: entry.id, resume: auto === 'ok' };
+            // Enter acts on the cover that has focus, not on the one the arrow keys last chose.
+            offs.push(kit.on(node, 'focusin', function () {
+                const i = covers.indexOf(rec);
+                if (i >= 0) at = i;
+            }, session.signal));
             return rec;
         }
 
```

- [ ] **Step 4: Write the browser smokes**

Apply each diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

The probe's smoke selects the probe cover with ArrowRight (it is the second cover now; the dev flag is the localStorage key `aurago.desktop.aura-saga.dev.v1` = `1`). The new smoke `TestDesktopAuraSagaBrowserFantasy` serves the real files through the versioned handler and walks: the shelf with the fantasy cover and no probe, the prologue with its picture and song, a place with Lir's sprite, a drowned variant (state injected through the save), and an ending panel with an unlearned-word glyph in the epilogue; no 409, no unexpected fixture call, no page error.

```diff
diff --git a/ui/desktop_aura_saga_browser_test.go b/ui/desktop_aura_saga_browser_test.go
--- a/ui/desktop_aura_saga_browser_test.go
+++ b/ui/desktop_aura_saga_browser_test.go
@@ -170,7 +170,16 @@ func (b *auraSagaBrowser) openAgain() {
 // place with offers.
 func (b *auraSagaBrowser) startProbe() {
 	b.t.Helper()
-	b.wait(10*time.Second, "the cover has focus", `()=>document.activeElement&&document.activeElement.classList.contains('sg-cover')`)
+	// The shelf focuses its first cover, which is the public story now; the dev story sits behind it. Enter starts the cover
+	// the shelf selected (not the focused node), so move the selection with the arrow key until the probe cover has it.
+	b.wait(10*time.Second, "a cover has focus", `()=>document.activeElement&&document.activeElement.classList.contains('sg-cover')`)
+	for i := 0; i < 4 && b.str(`()=>document.activeElement.dataset.sgStory||''`) != "probe"; i++ {
+		b.key(input.ArrowRight)
+		b.sleep(150 * time.Millisecond)
+	}
+	if got := b.str(`()=>document.activeElement.dataset.sgStory||''`); got != "probe" {
+		b.t.Fatalf("shelf: the probe cover did not take the focus (%q)", got)
+	}
 	b.key(input.Enter)
 	b.wait(40*time.Second, "play screen", `()=>document.querySelector('.sg-app')?.dataset.sgScreen==='play'`)
 	// The shelf is gone and nothing was clicked: the focus must already be inside the app, or Enter and Space would go nowhere.
```

File: `ui/desktop_aura_saga_fantasy_browser_test.go`

```go
package ui

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
	"github.com/ysmood/gson"
)

// TestDesktopAuraSagaBrowserFantasy walks the public story "fantasy" (Das siebte Jahr) in the real desktop shell: the
// shelf without the dev story, the prolog with its song, a place with Lir's sprite, a drowned place in its flut variant,
// and an ending panel with glyph nodes for the Naar words the player has not learned. States are injected through the
// autosave slot, the way a stored game would arrive. See contract P5 D17.

// fantasyOpenShelf opens the app on a clean store without the dev flag and waits for the fantasy cover.
func (b *auraSagaBrowser) fantasyOpenShelf() {
	b.t.Helper()
	b.page.MustEval(`()=>{document.documentElement.lang='en';for(const k of Object.keys(localStorage))if(k.startsWith('aurago.desktop.aura-saga.'))localStorage.removeItem(k);}`)
	b.fantasyReopen()
}

func (b *auraSagaBrowser) fantasyReopen() {
	b.t.Helper()
	b.page.MustEval(`()=>auditTest.openApp('aura-saga')`)
	b.wait(40*time.Second, "shelf shown", `()=>document.querySelector('.sg-app')?.dataset.sgScreen==='shelf'&&!!document.querySelector('.sg-cover[data-sg-story="fantasy"]')`)
}

func (b *auraSagaBrowser) closeApp() {
	b.t.Helper()
	b.page.MustEval(`async()=>{await auditTest.closeWindow(auditTest.state.activeWindowId)}`)
	b.wait(10*time.Second, "window closed", `()=>!document.querySelector('.sg-app')`)
}

// fantasyResumeWith closes the app, writes a save of the fantasy story into the autosave slot and resumes it. `state`
// holds the fields that differ from a fresh game; the game normalises the rest.
func (b *auraSagaBrowser) fantasyResumeWith(state map[string]any) {
	b.t.Helper()
	b.closeApp()
	raw, err := json.Marshal(state)
	if err != nil {
		b.t.Fatal(err)
	}
	b.page.MustEval(`(raw)=>{const s=JSON.parse(raw);s.v=window.AuraSaga.VERSION;s.story='fantasy';s.seed=s.seed||'smoke';
		const env={format:'aura-saga-save',v:window.AuraSaga.VERSION,story:'fantasy',packV:1,at:Date.now(),title:'smoke',state:s,log:[]};
		localStorage.setItem('aurago.desktop.aura-saga.save.fantasy.auto.v1',JSON.stringify(env))}`, string(raw))
	b.fantasyReopen()
	b.wait(5*time.Second, "Resume offered", `()=>!!document.querySelector('.sg-cover[data-sg-story="fantasy"] button[data-sg-act="resume"]')`)
	b.page.MustElement(`.sg-cover[data-sg-story="fantasy"] button[data-sg-act="resume"]`).MustClick()
	b.wait(40*time.Second, "resumed", `()=>document.querySelector('.sg-app')?.dataset.sgScreen==='play'&&!window.AuraSagaApp.debug.snapshot().queueBusy`)
}

// fantasyArt waits until the stage shows the named picture, fully drawn, and returns the sheets drawn on it.
func (b *auraSagaBrowser) fantasyArt(label, picture string) []gson.JSON {
	b.t.Helper()
	b.wait(30*time.Second, label, fmt.Sprintf(`()=>{const a=window.AuraSagaApp.debug.snapshot().art;return !!a&&a.picture===%s&&a.pictureDrawn===true}`, auraSagaJSString(picture)))
	// Let the sprite sheets load and a frame draw them.
	b.sleep(1200 * time.Millisecond)
	return b.page.MustEval(`()=>window.AuraSagaApp.debug.snapshot().art.drawn`).Arr()
}

func drawnHas(drawn []gson.JSON, id string) bool {
	for _, d := range drawn {
		if d.Str() == id {
			return true
		}
	}
	return false
}

func TestDesktopAuraSagaBrowserFantasy(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	b := newAuraSagaBrowser(t, 1280, 800)
	page := b.page

	// 1. The shelf without the dev flag: the fantasy cover with its picture and title, no probe.
	b.fantasyOpenShelf()
	if got := b.str(`()=>document.querySelector('.sg-cover[data-sg-story="fantasy"] .sg-cover-title')?.textContent||''`); got != "Das siebte Jahr" {
		t.Fatalf("shelf: the fantasy cover title is %q", got)
	}
	b.wait(20*time.Second, "fantasy cover picture", `()=>document.querySelector('.sg-cover[data-sg-story="fantasy"]')?.dataset.sgCover==='art'`)
	if n := b.page.MustEval(`()=>document.querySelectorAll('.sg-cover[data-sg-story="probe"]').length`).Int(); n != 0 {
		t.Fatalf("shelf: the probe cover is shown without the dev flag")
	}
	if n := b.page.MustEval(`()=>document.querySelectorAll('.sg-cover').length`).Int(); n != 1 {
		t.Fatalf("shelf: %d covers, want only fantasy", n)
	}
	b.shot(20, "fantasy-shelf")
	b.check("fantasy shelf")

	// 2. Begin: the prolog plays and its song is requested and playing.
	b.wait(10*time.Second, "the fantasy cover has focus", `()=>document.activeElement&&document.activeElement.dataset&&document.activeElement.dataset.sgStory==='fantasy'`)
	b.key(input.Enter)
	b.wait(40*time.Second, "play screen", `()=>document.querySelector('.sg-app')?.dataset.sgScreen==='play'`)
	b.finishText("fantasy prolog")
	if got := b.str(`()=>window.AuraSagaApp.debug.snapshot().placeId`); got != "tam" {
		t.Fatalf("prolog: the place is %q, want tam", got)
	}
	b.wait(20*time.Second, "prolog picture drawn", `()=>{const a=window.AuraSagaApp.debug.snapshot().art;return !!a&&a.picture==='prolog'&&a.pictureDrawn===true}`)
	b.wait(20*time.Second, "the prolog song plays", `()=>{const m=window.AuraSagaApp.debug.snapshot().music;return !!m&&m.kind==='song'&&m.id==='schwellenlied'&&m.status==='playing'}`)
	if !page.MustEval(`()=>performance.getEntriesByType('resource').some(e=>/\/fantasy\/audio\/schwellenlied\.ogg/.test(e.name))`).Bool() {
		t.Fatalf("prolog: no request for fantasy/audio/schwellenlied.ogg; game: %s", b.snapshot())
	}
	b.shot(21, "fantasy-prolog")
	b.check("fantasy prolog")

	// 3. Tam's hut after the choice "verstecken": Lir stands on the stage with her sprite.
	b.fantasyResumeWith(map[string]any{"place": "tam", "chapter": 1, "phase": 0, "turns": 30, "flags": map[string]bool{"lir_verstecken": true}, "records": map[string]string{"lir": "verstecken"}})
	drawn := b.fantasyArt("Tam's hut picture", "tam")
	if !drawnHas(drawn, "lir") {
		t.Fatalf("Tam's hut: Lir's sprite is not drawn, drawn sheets: %v; game: %s", drawn, b.snapshot())
	}
	b.shot(22, "fantasy-tam-lir")
	b.check("fantasy tam with Lir")

	// 4. The market with the tide high: the flut variant picture is the one loaded, not the dry one.
	b.fantasyResumeWith(map[string]any{"place": "markt", "chapter": 1, "phase": 1, "turns": 60, "meters": map[string]int{"tide": 5}})
	drawn = b.fantasyArt("drowned market picture", "markt_flut")
	if !drawnHas(drawn, "fische") {
		t.Fatalf("drowned market: the flut variant's fish sprite is not drawn, drawn sheets: %v; game: %s", drawn, b.snapshot())
	}
	if got := b.str(`()=>window.AuraSagaApp.debug.snapshot().art.picture`); got == "markt" || got == "markt_nass" {
		t.Fatalf("drowned market: the stage shows the dry picture %q", got)
	}
	b.shot(23, "fantasy-markt-flut")
	b.check("fantasy drowned market")

	// 5. An ending whose text holds Naar words the player has not learned: the panel shows glyph nodes, not ids or markup.
	b.fantasyResumeWith(map[string]any{"place": "markt", "chapter": 2, "phase": 1, "turns": 200, "ending": "pfandkind"})
	b.wait(30*time.Second, "ending page", `()=>!!document.querySelector('.sg-page[data-sg-page="ending"]')`)
	b.wait(20*time.Second, "ending picture", `()=>{const a=window.AuraSagaApp.debug.snapshot().art;return !!a&&a.picture==='ending_pfandkind'&&a.pictureDrawn===true}`)
	glyphs := b.str(`()=>JSON.stringify(Array.from(document.querySelectorAll('.sg-page[data-sg-page="ending"] canvas.sg-glyph')).map(c=>c.dataset.sgSet+'.'+c.dataset.sgId))`)
	if !strings.Contains(glyphs, "flutworte.pfand") {
		t.Fatalf("ending: no glyph node for flutworte.pfand in the ending panel; glyphs %s; game: %s", glyphs, b.snapshot())
	}
	text := b.str(`()=>document.querySelector('.sg-page[data-sg-page="ending"]').textContent`)
	if strings.Contains(text, "[[word") || strings.Contains(text, "flutworte.") || strings.Contains(text, "flutworte") {
		t.Fatalf("ending: the panel shows raw word markup or an id: %q", text)
	}
	colours := page.MustEval(`()=>{const c=document.querySelector('.sg-page[data-sg-page="ending"] canvas.sg-glyph');const g=c.getContext('2d').getImageData(0,0,c.width,c.height).data,seen=new Set();for(let i=0;i<g.length;i+=4)seen.add(g[i]+','+g[i+1]+','+g[i+2]+','+g[i+3]);return seen.size}`).Int()
	if colours < 2 {
		t.Fatalf("ending: the glyph canvas is blank (%d distinct pixels)", colours)
	}
	b.sleep(1800 * time.Millisecond)
	b.shot(24, "fantasy-ending-glyph")
	b.check("fantasy ending")

	if stale := b.fx.count("stale-version"); stale != 0 {
		t.Fatalf("version rule: %d request(s) carried another build version", stale)
	}
	if bad := b.fx.unexpected(); len(bad) > 0 {
		t.Fatalf("fixtures: requests no route answers: %v", bad)
	}
	b.check("end of the fantasy run")
}
```

- [ ] **Step 5: Format check and vet**

Run: `test -z "$(gofmt -l ui/desktop_aura_saga_browser_test.go ui/desktop_aura_saga_fantasy_browser_test.go)"`

Expected: exit code 0. It prints nothing.

Run: `go vet ./ui`

Expected: exit code 0.

- [ ] **Step 6: Run the UI suite, the chain and the Go guards**

Run: `node scripts/test-aura-saga-ui.mjs`

Expected: exit code 0 and 19 lines that start with `PASS`.

Run: `npm run test:aura-saga`

Expected: exit code 0 and 422 lines that start with `PASS`.

Run: `go test ./ui -run "(?i)(AuraSaga)" -count=1`

Expected: exit code 0. The output ends with a line that starts with `ok` and names `aurago/ui`.

- [ ] **Step 7: Run both walks in a real browser**

This needs a real Chrome and `AURAGO_RUN_BROWSER_SMOKE=1`; without the variable the tests skip, which proves nothing. Where a sandbox keeps Chrome from starting, run the command outside the sandbox. The walks use their own headless Chrome and need no dev server. **The probe walk is timing-dependent at one check** (`busy mark while the intent is asked`, step 6c of the old walk, which this plan does not touch): the fixture answers `/ai/intent` at once, so the busy mark can be gone before the poll sees it. In the dry run the walk failed there in 2 of about 7 runs and passed in the others, so the command tries up to three times; any other failure is real. The fantasy walk does not use that fixture call and passed every time.

Run: `for i in 1 2 3; do AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run "^TestDesktopAuraSagaBrowser$" -count=1 -timeout 20m && break; done`

Expected: exit code 0. The output ends with a line that starts with `ok` and names `aurago/ui`. The probe walk takes about a minute and a half.

Run: `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run "^TestDesktopAuraSagaBrowserFantasy$" -count=1 -timeout 20m`

Expected: exit code 0. The output ends with a line that starts with `ok` and names `aurago/ui`. The fantasy walk takes about half a minute.

- [ ] **Step 8: Commit**

Run the graph checks of section 0 first (`impact` before an existing function is edited, `detect_changes` with `scope: "all"` before this commit). `git diff --cached --name-only` must list only files of this task.

```bash
git add scripts/test-aura-saga-ui.mjs ui/css/desktop-app-aura-saga.css ui/js/desktop/apps/aura-saga/ui-actions.js ui/js/desktop/apps/aura-saga/ui-shelf.js ui/desktop_aura_saga_browser_test.go ui/desktop_aura_saga_fantasy_browser_test.go
git diff --cached --name-only
git commit -m "test(aura-saga): browser smoke walks "Das siebte Jahr"; long German exit names fit their key; Enter opens the focused cover (P5)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- scripts/test-aura-saga-ui.mjs ui/css/desktop-app-aura-saga.css ui/js/desktop/apps/aura-saga/ui-actions.js ui/js/desktop/apps/aura-saga/ui-shelf.js ui/desktop_aura_saga_browser_test.go ui/desktop_aura_saga_fantasy_browser_test.go
```
