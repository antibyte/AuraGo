### Task 2: Unknown words as glyphs

An unlearned word never shows its member id (contract, D4 and D5, section 1 part B). Before this task `text.js` printed `‹id›` into the epilogue and the journal, and the records were not resolved at all. Now the DOM views draw an unlearned word as a glyph canvas, as the log already did, and a learned word as its gloss. If the story's atlas has a sheet `glyphs_<set>` with at least as many frames as the set has members, member i is drawn as frame i of that sheet; otherwise the procedural rune of phase 2 stays.

The narrator is not touched: the server drops an unknown word on purpose.

**Files:**
- Test: `scripts/test-aura-saga-stage.mjs`
- Test: `scripts/test-aura-saga-text.mjs`
- Test: `scripts/test-aura-saga-ui.mjs`
- Modify: `ui/js/desktop/apps/aura-saga/text.js`
- Modify: `ui/js/desktop/apps/aura-saga/stage-paint.js`
- Modify: `ui/js/desktop/apps/aura-saga/ui-log.js`
- Modify: `ui/js/desktop/apps/aura-saga/ui-page.js`
- Modify: `ui/js/desktop/apps/aura-saga/ui-panels.js`
- Modify: `ui/js/desktop/apps/aura-saga/flow-play.js`

- [ ] **Step 1: Write the failing checks**

Apply each diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

The text suite checks `plain(segs, { unknown })` and its default `…`. The stage suite checks that the glyph canvas uses frame i of a sheet `glyphs_<set>` when the atlas has one with enough frames and draws the procedural rune of phase 2 otherwise. The UI suite checks that the ending page, the journal and the Schwellenbuch records show an unlearned word as a canvas and never as its id.

```diff
diff --git a/scripts/test-aura-saga-stage.mjs b/scripts/test-aura-saga-stage.mjs
--- a/scripts/test-aura-saga-stage.mjs
+++ b/scripts/test-aura-saga-stage.mjs
@@ -89,6 +89,47 @@ await check('missing picture paints a backdrop with three or more fills', () =>
     assert.ok(gc.getContext('2d').count('stroke') >= 2);
 });
 
+await check('glyph: atlas sheet glyphs_<set> draws the member frame, tinted; otherwise the rune', () => {
+    const { SG, env } = setup();
+    const look = SG.scene.look({ id: 'x', story: { id: 'x', meters: {} } });
+    const pack = { story: { sets: { ruf: ['a', 'b', 'c'] } } };
+    const drawn = [];
+    const art = (frames) => ({
+        info: (id) => (id === 'glyphs_ruf' ? { frames, pivot: 'center', cw: 8, ch: 8 } : null),
+        drawFrame: (ctx, id, frame, x, y, h) => { drawn.push([id, frame, x, y, h]); ctx.drawImage({}, 0, 0, 8, 8, 0, 0, 8, 8); return true; }
+    });
+    const paint = (member) => {
+        const c = SG.kit.canvas(28, 28);
+        SG.stagePaint.glyph(c, 'ruf', member, look);
+        return c.getContext('2d');
+    };
+    SG.stagePaint.setGlyphSource({ art: art([[0], [1], [2]]), pack });
+    const ctx = paint('b');
+    assert.deepEqual(drawn, [['glyphs_ruf', 1, 14, 14, 28]], 'member index 1 -> frame 1, centred');
+    assert.equal(ctx.count('stroke'), 0, 'no rune strokes on the art path');
+    assert.ok(ctx.ofOp('fillRect').length === 1 && ctx.globalCompositeOperation !== undefined, 'tint fill after the frame');
+    // too few frames, an unknown member, another set: the procedural rune
+    drawn.length = 0;
+    SG.stagePaint.setGlyphSource({ art: art([[0], [1]]), pack });
+    assert.ok(paint('b').count('stroke') >= 2 && drawn.length === 0, 'short sheet falls back');
+    SG.stagePaint.setGlyphSource({ art: art([[0], [1], [2]]), pack });
+    assert.ok(paint('zz').count('stroke') >= 2 && drawn.length === 0, 'unknown member falls back');
+    SG.stagePaint.setGlyphSource(null);
+    assert.ok(paint('b').count('stroke') >= 2 && drawn.length === 0, 'no source: rune');
+    // repaint reaches the glyph canvases below a node
+    SG.stagePaint.setGlyphSource({ art: art([[0], [1], [2]]), pack });
+    const holder = SG.kit.el('div');
+    const c = SG.kit.canvas(20, 20);
+    c.className = 'sg-glyph';
+    SG.kit.attr(c, 'data-sg-set', 'ruf');
+    SG.kit.attr(c, 'data-sg-id', 'c');
+    holder.appendChild(c);
+    env.document.body.appendChild(holder);
+    SG.stagePaint.repaintGlyphs(holder, look);
+    assert.deepEqual(drawn, [['glyphs_ruf', 2, 10, 10, 20]]);
+    SG.stagePaint.setGlyphSource(null);
+});
+
 await check('idle stage requests no frames; running stage caps at 30 fps', () => {
     const idle = setup();
     idle.stage.show(idle.scene({ fx: [], sprites: [] }), { fadeMs: 0 });
```

```diff
diff --git a/scripts/test-aura-saga-text.mjs b/scripts/test-aura-saga-text.mjs
--- a/scripts/test-aura-saga-text.mjs
+++ b/scripts/test-aura-saga-text.mjs
@@ -101,9 +101,10 @@ await check('plain joins segments', () => {
     const st = fresh();
     st.meters.tide = 2;
     const src = 'Das [[word:words.licht]] brennt {meter:tide}';
-    const open = String.fromCharCode(0x2039);
-    const close = String.fromCharCode(0x203a);
-    assert.equal(SG.text.plain(SG.text.segments(src, ctxOf(st))), 'Das ' + open + 'licht' + close + ' brennt 2');
+    const segs = SG.text.segments(src, ctxOf(st));
+    assert.equal(SG.text.plain(segs), 'Das ' + String.fromCharCode(0x2026) + ' brennt 2', 'an unknown word never prints its id');
+    assert.equal(SG.text.plain(segs, { unknown: '?' }), 'Das ? brennt 2');
+    assert.equal(SG.text.plain(segs, {}), 'Das ' + String.fromCharCode(0x2026) + ' brennt 2');
     st.sets.words.push('licht');
     assert.equal(SG.text.plain(SG.text.segments(src, ctxOf(st))), 'Das Licht brennt 2');
 });
```

```diff
diff --git a/scripts/test-aura-saga-ui.mjs b/scripts/test-aura-saga-ui.mjs
--- a/scripts/test-aura-saga-ui.mjs
+++ b/scripts/test-aura-saga-ui.mjs
@@ -761,4 +761,48 @@ await check('log shows an ai entry: speaker, class, plain text', () => {
     assert.equal(env.findAll(log.el, 'sg-line--speech').length, 2, 'a speaker without a class is speech');
 });
 
+await check('unknown words are glyphs in ending page, journal and records; learned ones show the gloss', () => {
+    const { env, SG, session, host, pack, lang, state, build } = setup();
+    const own = {
+        'saga.probe.journal.eintrag': 'Ein Zeichen im Buch: [[word:words.licht]].',
+        'saga.probe.record.fahrt.wahr': 'Notiert wurde [[word:words.licht]].'
+    };
+    const lang2 = { ...lang, tables: [own, ...lang.tables] };
+    const label = session.T.p('word.unknown');
+    const check1 = (node, known, gloss) => {
+        const text = env.text(node);
+        assert.ok(!text.includes('licht'), 'no member id in: ' + text);
+        const unknown = env.findAll(node, 'sg-word--unknown');
+        assert.equal(unknown.length, known ? 0 : 1);
+        if (!known) {
+            assert.equal(unknown[0].getAttribute('aria-label'), label);
+            assert.equal(env.findAll(unknown[0], 'sg-glyph').length, 1);
+        } else {
+            assert.ok(text.includes(gloss), 'gloss in: ' + text);
+        }
+    };
+    const panels = SG.uiPanels.create(host, session, { run: () => {} });
+    const panelOf = (id) => env.findAll(panels.el, 'sg-panel').find((p) => p.getAttribute('data-sg-tab') === id);
+    const entered = plain(state);
+    entered.journal = ['saga.probe.journal.eintrag'];
+    entered.records = { fahrt: 'wahr' };
+    panels.render(pack, entered, build(), lang2);
+    check1(env.find(panelOf('journal'), 'sg-jline'), false);
+    check1(env.find(panelOf('records'), 'sg-rec').children[1], false);
+    const page = SG.uiPage.create(host, session, { pick: () => {}, type: () => {} });
+    const segs = (st) => SG.text.segments('Das [[word:words.licht]] Ende', { pack, state: st, tables: lang.tables });
+    page.ending({ title: segs(entered), lines: [segs(entered), 'schlichter Text'], found: 1, total: 2 });
+    check1(env.find(page.el, 'sg-page-title'), false);
+    check1(env.findAll(page.el, 'sg-page-text')[0], false);
+    assert.equal(env.text(env.findAll(page.el, 'sg-page-text')[1]), 'schlichter Text');
+    const learned = plain(entered);
+    learned.sets.words = ['licht'];
+    const gloss = SG.text.lookup(lang.tables, SG.pack.textKey(pack, 'set', 'words', 'licht', 'gloss'));
+    panels.render(pack, learned, build(), lang2);
+    check1(env.find(panelOf('journal'), 'sg-jline'), true, gloss);
+    check1(env.find(panelOf('records'), 'sg-rec').children[1], true, gloss);
+    page.ending({ title: segs(learned), lines: [segs(learned)], found: 1, total: 2 });
+    check1(env.find(page.el, 'sg-page-title'), true, gloss);
+});
+
 summary();
```

- [ ] **Step 2: Run the three suites and see them fail**

Each suite fails on its first new check, because the modules do not know the new things yet.

Run: `node scripts/test-aura-saga-text.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL plain joins segments`

Run: `node scripts/test-aura-saga-stage.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL glyph: atlas sheet glyphs_<set> draws the member frame, tinted; otherwise the rune`

Run: `node scripts/test-aura-saga-ui.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL unknown words are glyphs in ending page, journal and records; learned ones show the gloss`

- [ ] **Step 3: Check the blast radius before you edit**

Measured for this plan (index at `931b0315a`). The AuraSaga modules are classic scripts that hang their functions on one namespace object, and the index matches common names such as `plain` and `glyph` across the whole repository. A text search over `ui/js/desktop/apps/aura-saga/` and `scripts/` finds the real callers.

| Symbol | Risk | Real callers | What this task does to it |
|---|---|---|---|
| `text.js` `plain` | HIGH (15 direct) | `flow-play.js` `plainOf`, `ui-panels.js` `plainOf`, `aura-saga-sim.mjs` `textWords`, the suites text, probe, ui and flow | The second argument is optional. The default for an unknown word changes from `‹id›` to `…`, so the asserting tests change in the same task. |
| `stage-paint.js` `glyph` | **CRITICAL** (39 direct) | `ui-log.js` `wordNode`, `ui-panels.js` `wordsBody`, `test-aura-saga-stage.mjs`; the other 36 are `glyph` helpers of other apps | The signature stays; the art comes in through a setter (`stagePaint.setArt`). Without art the phase 2 rune is drawn byte for byte as before. |

**Warning.** One row is CRITICAL, and it is a name collision: only three callers are real. Run the check again before you edit (`impact` with `target` set to the symbol and `direction: "upstream"`). If a result is now higher than the table says, stop and report it before you change anything. An UNKNOWN result is not an all-clear: repeat the text search.

- [ ] **Step 4: Unknown words as glyphs: the modules**

Apply each diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

`text.js` prints `opts.unknown` (default `…`) for an unknown word. The ending page, the journal and the records render word segments: an unlearned word becomes a glyph canvas, a learned word its gloss. `stage-paint.js` `glyph` takes frame i of `glyphs_<set>` through the session art handle when the sheet exists with at least as many frames as the set has members; `flow-play.js` preloads the sheet at the play start and repaints the glyphs when it has loaded. The stage card keeps plain text.

```diff
diff --git a/ui/js/desktop/apps/aura-saga/text.js b/ui/js/desktop/apps/aura-saga/text.js
--- a/ui/js/desktop/apps/aura-saga/text.js
+++ b/ui/js/desktop/apps/aura-saga/text.js
@@ -5,8 +5,6 @@
 
     const MARKER = /\{(meter|record|name):([a-z0-9_.]+)\}|\[\[word:([a-z0-9_]+)\.([a-z0-9_]+)\]\]/;
     const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
-    const OPEN = String.fromCharCode(0x2039);
-    const CLOSE = String.fromCharCode(0x203a);
 
     function hasOwn(o, k) {
         return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
@@ -82,10 +80,12 @@
         return out;
     }
 
-    function plain(segs) {
+    // An unknown word never prints its member id: it reads as opts.unknown (default an ellipsis).
+    function plain(segs, opts) {
+        const unknown = opts && typeof opts.unknown === 'string' ? opts.unknown : String.fromCharCode(0x2026);
         return (Array.isArray(segs) ? segs : []).map((s) => {
             if (!s) return '';
-            if (s.t === 'word' && !s.known) return OPEN + s.v + CLOSE;
+            if (s.t === 'word' && !s.known) return unknown;
             return s.v === undefined || s.v === null ? '' : String(s.v);
         }).join('');
     }
```

```diff
diff --git a/ui/js/desktop/apps/aura-saga/stage-paint.js b/ui/js/desktop/apps/aura-saga/stage-paint.js
--- a/ui/js/desktop/apps/aura-saga/stage-paint.js
+++ b/ui/js/desktop/apps/aura-saga/stage-paint.js
@@ -556,12 +556,56 @@
         ctx.restore();
     }
 
+    // The story's own glyph art: { art, pack } of the play session, or null. A set whose atlas has a sheet
+    // glyphs_<set> with a frame per member is drawn from that sheet; every other set keeps the procedural rune.
+    let glyphSource = null;
+
+    function setGlyphSource(src) {
+        glyphSource = src && src.art && src.pack ? { art: src.art, pack: src.pack } : null;
+    }
+
+    // Paints member `memberId` of `setId` from the atlas sheet. Returns false when there is no usable sheet.
+    function glyphFromArt(ctx, canvas, setId, memberId, c) {
+        const src = glyphSource;
+        const sets = src && src.pack && src.pack.story ? src.pack.story.sets : null;
+        const members = sets && Array.isArray(sets[setId]) ? sets[setId] : null;
+        if (!members || typeof src.art.info !== 'function') return false;
+        const sheetId = 'glyphs_' + setId;
+        const info = src.art.info(sheetId);
+        const at = members.indexOf(memberId);
+        if (!info || at < 0 || !Array.isArray(info.frames) || info.frames.length < members.length) return false;
+        const w = canvas.width;
+        const h = canvas.height;
+        ctx.clearRect(0, 0, w, h);
+        ctx.save();
+        const drawn = src.art.drawFrame(ctx, sheetId, at, w / 2, info.pivot === 'feet' ? h : h / 2, h, null);
+        if (drawn) {
+            ctx.globalCompositeOperation = 'source-in';
+            ctx.fillStyle = rgba(c.ink, 0.92);
+            ctx.fillRect(0, 0, w, h);
+        }
+        ctx.restore();
+        return drawn === true;
+    }
+
+    // Paints the glyph canvases below `rootNode` again (the sheets arrived after the words were drawn).
+    function repaintGlyphs(rootNode, look) {
+        if (!rootNode || typeof rootNode.querySelectorAll !== 'function') return;
+        const all = rootNode.querySelectorAll('canvas.sg-glyph');
+        for (let i = 0; i < all.length; i += 1) {
+            const set = all[i].getAttribute('data-sg-set');
+            const id = all[i].getAttribute('data-sg-id');
+            if (set && id) glyph(all[i], set, id, look || null);
+        }
+    }
+
     // A rune-like mark: strokes on a 3 by 3 grid chosen by the hash of the member id; the set decides the frame.
     // Only ids are used, never story text.
     function glyph(canvas, setId, memberId, look) {
         const ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
         if (!ctx) return;
         const c = palOf(look);
+        if (glyphFromArt(ctx, canvas, setId, memberId, c)) return;
         const w = canvas.width;
         const h = canvas.height;
         const u = Math.min(w, h);
@@ -607,5 +651,5 @@
         ctx.restore();
     }
 
-    SG.stagePaint = { backdrop: backdrop, plate: plate, cover: cover, coverPicture: coverPicture, ornament: ornament, glyph: glyph };
+    SG.stagePaint = { backdrop: backdrop, plate: plate, cover: cover, coverPicture: coverPicture, ornament: ornament, glyph: glyph, setGlyphSource: setGlyphSource, repaintGlyphs: repaintGlyphs };
 })(typeof window !== 'undefined' ? window : globalThis);
```

```diff
diff --git a/ui/js/desktop/apps/aura-saga/ui-log.js b/ui/js/desktop/apps/aura-saga/ui-log.js
--- a/ui/js/desktop/apps/aura-saga/ui-log.js
+++ b/ui/js/desktop/apps/aura-saga/ui-log.js
@@ -12,6 +12,40 @@
     const CLASSES = ['line', 'desc', 'speech', 'beat', 'window', 'journal', 'refuse', 'sys', 'echo', 'mark', 'ending'];
     const EMPTY_STATE = { sets: {}, meters: {}, records: {}, slots: {} };
 
+    // One renderer for word segments, shared by the log, the ending page, the journal and the records: a learned word
+    // shows its gloss, an unknown one a small glyph canvas that reads as the generic unknown sign. Never the member id.
+    function wordNode(seg, T, look) {
+        const kit = SG.kit;
+        if (seg.known) {
+            const known = kit.el('span', 'sg-word sg-word--known', seg.v);
+            kit.attr(known, 'data-sg-set', seg.set);
+            kit.attr(known, 'data-sg-id', seg.id);
+            return known;
+        }
+        const unknown = kit.el('span', 'sg-word sg-word--unknown');
+        const glyph = kit.canvas(GLYPH_PX, GLYPH_PX);
+        glyph.className = 'sg-glyph';
+        kit.attr(glyph, 'data-sg-set', seg.set);
+        kit.attr(glyph, 'data-sg-id', seg.id);
+        if (SG.stagePaint) SG.stagePaint.glyph(glyph, seg.set, seg.id, look || null);
+        unknown.appendChild(glyph);
+        kit.attr(unknown, 'role', 'img');
+        kit.attr(unknown, 'aria-label', T.p('word.unknown'));
+        kit.attr(unknown, 'data-sg-set', seg.set);
+        kit.attr(unknown, 'data-sg-id', seg.id);
+        return unknown;
+    }
+
+    // Appends the segments (SG.text.segments) to a node: words through wordNode, everything else as text.
+    function appendSegs(node, segs, T, look) {
+        (Array.isArray(segs) ? segs : []).forEach(function (s) {
+            if (!s) return;
+            if (s.t === 'word') node.appendChild(wordNode(s, T, look));
+            else if (s.v !== undefined && s.v !== null && String(s.v) !== '') node.appendChild(SG.kit.el('span', null, String(s.v)));
+        });
+        return node;
+    }
+
     function create(parent, session) {
         const kit = SG.kit;
         const T = session.T;
@@ -109,22 +143,7 @@
         }
 
         function wordNode(seg) {
-            if (seg.known) {
-                const known = kit.el('span', 'sg-word sg-word--known', seg.v);
-                kit.attr(known, 'data-sg-set', seg.set);
-                kit.attr(known, 'data-sg-id', seg.id);
-                return known;
-            }
-            const unknown = kit.el('span', 'sg-word sg-word--unknown');
-            const glyph = kit.canvas(GLYPH_PX, GLYPH_PX);
-            glyph.className = 'sg-glyph';
-            if (SG.stagePaint) SG.stagePaint.glyph(glyph, seg.set, seg.id, lookOf());
-            unknown.appendChild(glyph);
-            kit.attr(unknown, 'role', 'img');
-            kit.attr(unknown, 'aria-label', T.p('word.unknown'));
-            kit.attr(unknown, 'data-sg-set', seg.set);
-            kit.attr(unknown, 'data-sg-id', seg.id);
-            return unknown;
+            return SG.uiLog.wordNode(seg, T, lookOf());
         }
 
         function fillAll(body, items) {
@@ -443,5 +462,5 @@
         return log;
     }
 
-    SG.uiLog = { create: create };
+    SG.uiLog = { create: create, wordNode: wordNode, appendSegs: appendSegs };
 })(typeof window !== 'undefined' ? window : globalThis);
```

```diff
diff --git a/ui/js/desktop/apps/aura-saga/ui-page.js b/ui/js/desktop/apps/aura-saga/ui-page.js
--- a/ui/js/desktop/apps/aura-saga/ui-page.js
+++ b/ui/js/desktop/apps/aura-saga/ui-page.js
@@ -62,6 +62,13 @@
             return '';
         }
 
+        // text is a string or a list of text segments (SG.text.segments): unknown words become glyphs.
+        function rich(node, text) {
+            if (Array.isArray(text) && SG.uiLog) SG.uiLog.appendSegs(node, text, T, session.look || null);
+            else node.appendChild(kit.el('span', null, Array.isArray(text) ? SG.text.plain(text) : (text || '')));
+            return node;
+        }
+
         function lineNode(list, i, label, note, enabled) {
             const li = kit.el('li');
             const b = kit.el('button', 'sg-page-line');
@@ -135,9 +142,9 @@
                 const v = view || {};
                 reset('ending');
                 if (v.art === true) kit.attr(el, 'data-sg-art', '1');
-                el.appendChild(kit.el('h2', 'sg-page-title', v.title || ''));
+                el.appendChild(rich(kit.el('h2', 'sg-page-title'), v.title));
                 (Array.isArray(v.lines) ? v.lines : []).forEach(function (t) {
-                    el.appendChild(kit.el('p', 'sg-page-text', t));
+                    el.appendChild(rich(kit.el('p', 'sg-page-text'), t));
                 });
                 if (v.isNew) el.appendChild(kit.el('p', 'sg-page-text', T.p('ending.new')));
                 const list = kit.el('ol', 'sg-page-lines');
```

```diff
diff --git a/ui/js/desktop/apps/aura-saga/ui-panels.js b/ui/js/desktop/apps/aura-saga/ui-panels.js
--- a/ui/js/desktop/apps/aura-saga/ui-panels.js
+++ b/ui/js/desktop/apps/aura-saga/ui-panels.js
@@ -37,10 +37,12 @@
             return SG.text.lookup(lang.tables, key);
         }
 
-        function plainOf(lang, pack, state, key) {
+        // Fills a node with the text for `key`, markers resolved; unknown words become glyphs. False when the key has no text.
+        function fillText(node, lang, pack, state, key) {
             const source = lookup(lang, key);
-            if (source === null) return '';
-            return SG.text.plain(SG.text.segments(source, { pack: pack, state: state, tables: lang.tables }));
+            if (source === null) return false;
+            SG.uiLog.appendSegs(node, SG.text.segments(source, { pack: pack, state: state, tables: lang.tables }), T, session.look || null);
+            return true;
         }
 
         function hasJournal(lang, pack, state) {
@@ -155,6 +157,8 @@
                 const row = kit.el('div', 'sg-word-row');
                 const g = kit.canvas(GLYPH_PX, GLYPH_PX);
                 g.className = 'sg-glyph';
+                kit.attr(g, 'data-sg-set', id);
+                kit.attr(g, 'data-sg-id', m);
                 if (SG.stagePaint) SG.stagePaint.glyph(g, id, m, session.look || null);
                 row.appendChild(g);
                 const isKnown = learned.indexOf(m) >= 0;
@@ -175,7 +179,9 @@
                 return;
             }
             keys.forEach(function (key) {
-                panel.appendChild(kit.el('p', 'sg-jline', plainOf(lang, pack, state, key) || key));
+                const line = kit.el('p', 'sg-jline');
+                if (!fillText(line, lang, pack, state, key) || !line.childNodes.length) line.appendChild(kit.el('span', null, key));
+                panel.appendChild(line);
             });
         }
 
@@ -185,8 +191,11 @@
                 const label = lookup(lang, SG.pack.textKey(pack, 'record', entry, 'label'));
                 dl.appendChild(kit.el('dt', null, label === null ? entry : label));
                 const variant = state.records && own(state.records, entry) ? state.records[entry] : null;
-                const text = typeof variant === 'string' ? lookup(lang, SG.pack.textKey(pack, 'record', entry, variant)) : null;
-                dl.appendChild(kit.el('dd', null, text === null ? T.p('panel.record_unwritten') : text));
+                const dd = kit.el('dd');
+                const written = typeof variant === 'string' &&
+                    fillText(dd, lang, pack, state, SG.pack.textKey(pack, 'record', entry, variant));
+                if (!written) dd.appendChild(kit.el('span', null, T.p('panel.record_unwritten')));
+                dl.appendChild(dd);
             });
             panel.appendChild(dl);
         }
```

```diff
diff --git a/ui/js/desktop/apps/aura-saga/flow-play.js b/ui/js/desktop/apps/aura-saga/flow-play.js
--- a/ui/js/desktop/apps/aura-saga/flow-play.js
+++ b/ui/js/desktop/apps/aura-saga/flow-play.js
@@ -68,7 +68,13 @@
 
         function plainOf(key) {
             const segs = T.segments(key, state);
-            return segs.length ? SG.text.plain(segs) : T.p(key);
+            return segs.length ? SG.text.plain(segs, { unknown: T.p('word.unknown') }) : T.p(key);
+        }
+
+        // Segments of a text key for the DOM views (glyph for an unknown word); a plain string when the key has none.
+        function richOf(key) {
+            const segs = T.segments(key, state);
+            return segs.length ? segs : T.p(key);
         }
 
         function phaseName() {
@@ -188,7 +194,7 @@
             sfx('ending');
             page.ending({
                 art: stage.showEnding(id),
-                title: plainOf(text.titleKey), lines: text.lineKeys.map(plainOf), isNew: isNew,
+                title: richOf(text.titleKey), lines: text.lineKeys.map(richOf), isNew: isNew,
                 found: SG.prefs.found(session.progress, pack.id).length, total: pack.story.endings.length
             });
             setMode();
@@ -514,8 +520,21 @@
             return { main: main, rail: rail };
         }
 
+        // Unknown words are drawn from the story's glyph sheets (glyphs_<set>) when it ships them; the words already
+        // on screen are painted again once a sheet has arrived.
+        function loadGlyphArt(art) {
+            if (!SG.stagePaint) return;
+            SG.stagePaint.setGlyphSource({ art: art, pack: pack });
+            Object.keys(pack.story.sets || {}).forEach(function (setId) {
+                art.sheet('glyphs_' + setId).then(function (ok) {
+                    if (ok && !disposed && playEl) SG.stagePaint.repaintGlyphs(playEl, session.look);
+                });
+            });
+        }
+
         function buildWidgets(host, assets) {
-            session.stage = stage = SG.stage.create(host.main, session, SG.art.create(pack.id, assets || {}, session.signal));
+            const art = SG.art.create(pack.id, assets || {}, session.signal);
+            session.stage = stage = SG.stage.create(host.main, session, art);
             stage.setPack(pack);
             log = SG.uiLog.create(host.main, session);
             hud = SG.uiHud.create(host.rail, session, { menu: function () { session.flow.openMenu('main'); } });
@@ -529,6 +548,7 @@
             panels = SG.uiPanels.create(host.rail, session, { run: runOffer });
             page = SG.uiPage.create(stage.el, session, { pick: pick, type: function () { input.focus(); } });
             stage.onHit(onHit);
+            loadGlyphArt(art);
             queue = SG.flowQueue.create(session, { exec: exec });
             queue.onIdle(function () {
                 log.refreshWords(state);
@@ -651,6 +671,7 @@
                     if (stage) stage.dispose();
                 }
                 session.stage = null;
+                if (SG.stagePaint) SG.stagePaint.setGlyphSource(null);
                 if (playEl && playEl.parentNode) playEl.parentNode.removeChild(playEl);
             }
         };
```

- [ ] **Step 5: Check the line budgets of the changed modules**

Run: `test "$(wc -l < ui/js/desktop/apps/aura-saga/text.js)" -lt 700 && test "$(wc -l < ui/js/desktop/apps/aura-saga/flow-play.js)" -lt 700 && test "$(wc -l < ui/js/desktop/apps/aura-saga/stage-paint.js)" -lt 700 && test "$(wc -l < ui/js/desktop/apps/aura-saga/ui-panels.js)" -lt 700`

Expected: exit code 0. The command prints nothing.

- [ ] **Step 6: Run the whole AuraSaga chain and the Go guards**

Run: `npm run test:aura-saga`

Expected: exit code 0 and 375 lines that start with `PASS`.

Run: `go test ./ui -run "(?i)(AuraSaga)" -count=1`

Expected: exit code 0. The output ends with a line that starts with `ok` and names `aurago/ui`.

- [ ] **Step 7: Commit**

Run the graph checks of section 0 first (`impact` before an existing function is edited, `detect_changes` with `scope: "all"` before this commit). `git diff --cached --name-only` must list only files of this task.

```bash
git add scripts/test-aura-saga-stage.mjs scripts/test-aura-saga-text.mjs scripts/test-aura-saga-ui.mjs ui/js/desktop/apps/aura-saga/text.js ui/js/desktop/apps/aura-saga/stage-paint.js ui/js/desktop/apps/aura-saga/ui-log.js ui/js/desktop/apps/aura-saga/ui-page.js ui/js/desktop/apps/aura-saga/ui-panels.js ui/js/desktop/apps/aura-saga/flow-play.js
git diff --cached --name-only
git commit -m "feat(aura-saga): unknown words as glyphs in journal, records and endings (P5 part B)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- scripts/test-aura-saga-stage.mjs scripts/test-aura-saga-text.mjs scripts/test-aura-saga-ui.mjs ui/js/desktop/apps/aura-saga/text.js ui/js/desktop/apps/aura-saga/stage-paint.js ui/js/desktop/apps/aura-saga/ui-log.js ui/js/desktop/apps/aura-saga/ui-page.js ui/js/desktop/apps/aura-saga/ui-panels.js ui/js/desktop/apps/aura-saga/flow-play.js
```
