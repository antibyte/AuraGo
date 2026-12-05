### Task 12: Play flow: AI windows, free talk, intent, narrator, the waiting mark

This task connects what Tasks 8 to 11 built to the game. Two new modules take their work from `flow-play.js`, which stays under its line budget (660).

- **`flow-ai.js`** fetches windows ahead. Whenever the step queue becomes idle it asks `SG.director.plan` which windows are near and starts one request per entry. When a window opens, `take(windowId, instance, done, instant)` calls `done` exactly once: at once with the answer that is already there; after at most 450 ms when the request is still out; with `null` otherwise. `null` means the hand-written fallback of phase 2 plays. A late answer for a window that was taken is dropped, and the story never waits longer than those 450 ms.
- **`flow-input.js`** owns what a typed sentence does. The path of phase 2 is unchanged and comes first: resolve, meta words, candidates. Only a sentence that matched nothing asks the model: in a talk with a person who has a persona, the free-talk call; while exploring, the intent call. A free-talk reply is typed as a step in front of the effects of `engine.applyTalk`; a reply that names a hand-written topic hands over to that topic and is not shown (decision D4). An intent answer writes "you mean: ..." and runs the command. A failed call writes the pause line or the "not understood" lines of phase 2. A new sentence, a chip, Escape, pause and the end of the story cancel a request that is out; its answer is then ignored.
- **`flow-play.js`** gets the `window` step that waits on `flowAi.take`, a `say` step for generated text, `beginTurn(res, command, forced, lead)` and `runCommand(id, null)` for "no echo". Outside instant mode every typed line passes `session.narrator.wrap`, so a spoken line holds the queue until it was spoken, or given up.
- **`flow-queue.js`** holds `running` across the finish of a handle: a handle that is finished from outside (a skip during the window wait) may push steps, which then only append and play once.
- **`flow.js`** creates `session.aiClient` and `session.narrator`, wires the four menu handlers of Task 11, refreshes the availability before a story starts and when the menu opens, and keeps of a story's `ai.json` only what the client needs. A damaged `ai.json` loads the story without AI. The unused `SG.ports` goes.
- **`ui-input.js`** gets `busy(on)`: `div.sg-cmd` carries `data-sg-busy` and `aria-busy` while a request is out, a hidden live region announces it, and a timer of `SG.kit` flips the value between `1` and `2` so that the quill of Task 11 rocks through a CSS transition. **`ui-log.js`** draws the `ai` log entry and shows "you mean" as a system line.

A story without `ai.json`, a switched-off AI and a missing model all give the same game as after phase 2, with no request and no waiting mark; one check proves it. Contract: sections 6.4 to 6.6 and 7.2.

**Files:**
- Test: `scripts/test-aura-saga-ui.mjs`
- Test: `scripts/test-aura-saga-ai.mjs`
- Modify: `ui/js/desktop/apps/aura-saga/flow-queue.js`
- Modify: `ui/js/desktop/apps/aura-saga/flow-ai.js` (replaces the stub)
- Modify: `ui/js/desktop/apps/aura-saga/flow-input.js` (replaces the stub)
- Modify: `ui/js/desktop/apps/aura-saga/flow-play.js`
- Modify: `ui/js/desktop/apps/aura-saga/flow.js`
- Modify: `ui/js/desktop/apps/aura-saga/ui-input.js`
- Modify: `ui/js/desktop/apps/aura-saga/ui-log.js`
- Modify: `ui/css/desktop-app-aura-saga.css`

- [ ] **Step 1: Write the failing checks of the input line and the log**

Two checks: the waiting mark (the attributes appear, flip on the fake clock and go with the timer) and the `ai` log entry (speaker, class, plain text). Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/scripts/test-aura-saga-ui.mjs b/scripts/test-aura-saga-ui.mjs
--- a/scripts/test-aura-saga-ui.mjs
+++ b/scripts/test-aura-saga-ui.mjs
@@ -704,4 +704,54 @@ await check('menu model page: read-only and non-administrator', async () => {
     user.menu.dispose();
 });
 
+await check('input busy mark: the attributes appear, flip on the fake clock, and go with the timer', () => {
+    const { env, SG, session, host } = setup();
+    const input = SG.uiInput.create(host, session, {});
+    const line = input.el;
+    assert.equal(line.hasAttribute('data-sg-busy'), false);
+    input.busy(true);
+    assert.equal(line.getAttribute('data-sg-busy'), '1');
+    assert.equal(line.getAttribute('aria-busy'), 'true');
+    assert.ok(env.text(line).includes(session.T.p('input.pending')), 'announced once');
+    input.busy(true);
+    assert.equal(env.pendingTimers(), 1, 'a second call starts no second timer');
+    env.advance(1299);
+    assert.equal(line.getAttribute('data-sg-busy'), '1');
+    env.advance(1);
+    assert.equal(line.getAttribute('data-sg-busy'), '2');
+    env.advance(1300);
+    assert.equal(line.getAttribute('data-sg-busy'), '1');
+    input.pending('a ghost');
+    assert.equal(line.getAttribute('data-sg-busy'), '1', 'the ghost of pending() is another thing');
+    input.busy(false);
+    assert.equal(line.hasAttribute('data-sg-busy'), false);
+    assert.equal(line.hasAttribute('aria-busy'), false);
+    assert.equal(env.pendingTimers(), 0, 'the timer is gone');
+    env.advance(5000);
+    assert.equal(line.hasAttribute('data-sg-busy'), false);
+    input.busy(true);
+    input.dispose();
+    assert.equal(env.pendingTimers(), 0, 'dispose stops the timer');
+});
+
+await check('log shows an ai entry: speaker, class, plain text', () => {
+    const { env, SG, session, host, state } = setup();
+    const log = SG.uiLog.create(host, session);
+    const bold = '<b>[[word:words.wasser]] {meter:watches}</b>';
+    log.add({ k: 'ai', p: [bold], sp: 'faehrmann', cls: 'speech' }, state);
+    log.add({ k: 'ai', p: ['Ohne Sprecher.'], cls: 'window' }, state);
+    log.add({ k: 'ai', p: ['Nur Text.'] }, state);
+    const rows = env.findAll(log.el, 'sg-line');
+    assert.equal(rows.length, 3);
+    assert.ok(rows[0].classList.contains('sg-line--speech'));
+    assert.equal(env.text(env.find(rows[0], 'sg-speaker')), session.T.name('person', 'faehrmann'));
+    assert.equal(env.text(env.find(rows[0], 'sg-text')), bold, 'no marker is read, no markup is made');
+    assert.ok(rows[1].classList.contains('sg-line--window') && !env.find(rows[1], 'sg-speaker'));
+    assert.ok(rows[2].classList.contains('sg-line--line'));
+    const typed = log.type({ k: 'ai', p: ['Getippt.'], sp: 'faehrmann' }, { cps: 45, state });
+    env.advance(30000);
+    assert.ok(typed.done());
+    assert.equal(env.findAll(log.el, 'sg-line--speech').length, 2, 'a speaker without a class is speech');
+});
+
 summary();
```

- [ ] **Step 2: Run the suite and see it fail**

Run: `node scripts/test-aura-saga-ui.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL input busy mark: the attributes appear, flip on the fake clock, and go with the timer`

- [ ] **Step 3: Add `busy` to `ui-input.js`, the `ai` entry to `ui-log.js` and the motion of the quill to the style sheet**

These modules are not in the graph index. Text search: `SG.uiInput.create` and `SG.uiLog.create` are called by `flow-play.js` and the suites; both changes add behaviour and keep what exists. The two style rules are plain rules under `.sg-app[data-sg-motion=full]`; the sheet still has no `@keyframes`. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/ui/js/desktop/apps/aura-saga/ui-input.js b/ui/js/desktop/apps/aura-saga/ui-input.js
--- a/ui/js/desktop/apps/aura-saga/ui-input.js
+++ b/ui/js/desktop/apps/aura-saga/ui-input.js
@@ -8,6 +8,7 @@
     const WRITE_MS = 160;
     const BUFFER_MS = 600;
     const PULSE_MS = 600;
+    const BUSY_FLIP_MS = 1300;
     const KIND_RE = /^[a-z]{1,16}$/;
 
     function chars(text) {
@@ -32,7 +33,10 @@
         kit.attr(ghost, 'aria-hidden', 'true');
         wrap.appendChild(prompt);
         wrap.appendChild(field);
+        const live = kit.el('span', 'sg-sr');
+        kit.attr(live, 'aria-live', 'polite');
         wrap.appendChild(ghost);
+        wrap.appendChild(live);
         parent.appendChild(wrap);
 
         const history = [];
@@ -46,6 +50,8 @@
         let cancelBuffer = null;
         let cancelWrite = null;
         let cancelPulse = null;
+        let cancelBusy = null;
+        let busyOn = false;
         let writing = null;
         let disposed = false;
         const offs = [];
@@ -63,6 +69,21 @@
             if (w) w.cancel();
         }
 
+        // While busy the mark flips between two poses (data-sg-busy 1 and 2); the style sheet turns that into a slow motion.
+        function flipBusy() {
+            cancelBusy = kit.clock.after(BUSY_FLIP_MS, function () {
+                cancelBusy = null;
+                if (!busyOn || disposed) return;
+                kit.attr(wrap, 'data-sg-busy', wrap.getAttribute('data-sg-busy') === '1' ? '2' : '1');
+                flipBusy();
+            });
+        }
+
+        function stopBusy() {
+            if (cancelBusy) cancelBusy();
+            cancelBusy = null;
+        }
+
         function showGhost() {
             const typed = field.value;
             let rest = '';
@@ -309,10 +330,22 @@
                     doSubmit();
                 }
             },
+            // The mark of a request that is out (free talk, intent): data-sg-busy and aria-busy on the line, announced once.
+            busy: function (on) {
+                const next = !!on;
+                if (disposed || next === busyOn) return;
+                busyOn = next;
+                stopBusy();
+                kit.attr(wrap, 'data-sg-busy', next ? '1' : null);
+                kit.attr(wrap, 'aria-busy', next ? 'true' : null);
+                live.textContent = next ? T.p('input.pending') : '';
+                if (next) flipBusy();
+            },
             history: function () { return history.slice(); },
             dispose: function () {
                 if (disposed) return;
                 disposed = true;
+                stopBusy();
                 stopWrite();
                 if (cancelBuffer) cancelBuffer();
                 if (cancelPulse) cancelPulse();
```

```diff
diff --git a/ui/js/desktop/apps/aura-saga/ui-log.js b/ui/js/desktop/apps/aura-saga/ui-log.js
--- a/ui/js/desktop/apps/aura-saga/ui-log.js
+++ b/ui/js/desktop/apps/aura-saga/ui-log.js
@@ -64,9 +64,9 @@
         function classOf(e) {
             if (e.k === 'c') return 'echo';
             if (e.k === 'm') return 'mark';
-            if (e.k === 'u') return /(^|\.)(refuse|parse)\./.test(e.key) ? 'refuse' : 'sys';
-            if (e.k === 't' && typeof e.cls === 'string' && CLASSES.indexOf(e.cls) >= 0) return e.cls;
-            return e.k === 't' && e.sp ? 'speech' : 'line';
+            if (e.k === 'u') return /(^|\.)(refuse|parse)\./.test(e.key) && e.key !== 'saga.ui.parse.meant' ? 'refuse' : 'sys';
+            if ((e.k === 't' || e.k === 'ai') && typeof e.cls === 'string' && CLASSES.indexOf(e.cls) >= 0) return e.cls;
+            return (e.k === 't' || e.k === 'ai') && e.sp ? 'speech' : 'line';
         }
 
         // The form for the screen reader region: unknown words read as the generic unknown sign.
@@ -189,7 +189,7 @@
             } else if (!(e.k === 'm' && e.t === 'journal')) {
                 const items = itemsOf(e, state);
                 const p = kit.el('p', 'sg-line sg-line--' + classOf(e));
-                if (e.k === 't' && e.sp) p.appendChild(kit.el('span', 'sg-speaker', T.name('person', e.sp)));
+                if ((e.k === 't' || e.k === 'ai') && e.sp) p.appendChild(kit.el('span', 'sg-speaker', T.name('person', e.sp)));
                 row.body = kit.el('span', 'sg-text');
                 p.appendChild(row.body);
                 row.node = p;
```

```diff
diff --git a/ui/css/desktop-app-aura-saga.css b/ui/css/desktop-app-aura-saga.css
--- a/ui/css/desktop-app-aura-saga.css
+++ b/ui/css/desktop-app-aura-saga.css
@@ -720,6 +720,9 @@
         radial-gradient(circle 1.6px at 8% 92%, var(--sg-ink) 0 100%, transparent 100%) no-repeat;
     transform-origin: 8% 92%;
 }
+/* The quill rocks gently: ui-input flips data-sg-busy between 1 and 2 about every 1300 ms, the transition moves it between the two poses. */
+.sg-app[data-sg-motion=full] .sg-cmd[data-sg-busy]::after { transition: transform 1200ms ease-in-out; }
+.sg-app[data-sg-motion=full] .sg-cmd[data-sg-busy="2"]::after { transform: translateY(-1px) rotate(-6deg); }
 
 /* ---- motion: full only, never under reduced; the desktop switch is read by the flow into data-sg-motion --- */
 @media (prefers-reduced-motion: no-preference) {
```

- [ ] **Step 4: Run the suite**

Run: `node scripts/test-aura-saga-ui.mjs`

Expected: exit code 0 and 16 lines that start with `PASS`.

- [ ] **Step 5: Write the failing checks of the flow**

Eleven checks: the queue across a window wait; `flow-ai` (a fresh answer, a changed read, the 450 ms wait, the steps of a view); and seven walks through the app: an answer fetched ahead and the walk of decision D12 through both windows, a slow answer, free talk, intent, a save made in an open window (decision D10), the game without AI, the narrator. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/scripts/test-aura-saga-ai.mjs b/scripts/test-aura-saga-ai.mjs
--- a/scripts/test-aura-saga-ai.mjs
+++ b/scripts/test-aura-saga-ai.mjs
@@ -1,9 +1,9 @@
 // AuraSaga AI suite: ai-client, flow-input and flow-ai. Parts add their checks; the stubs of later parts only load.
 import assert from 'node:assert/strict';
-import { check, summary } from './aura-saga-test-kit.mjs';
+import { check, summary, readJson, readPackFiles } from './aura-saga-test-kit.mjs';
 import { loadApp } from './aura-saga-dom-kit.mjs';
 
-const NEED = ['ai-client', 'flow-input', 'flow-ai'];
+const NEED = ['ai-client', 'flow-input', 'flow-ai', 'flow-queue', 'flow-play', 'flow', 'app'];
 const API = '/api/desktop/aura-saga/';
 const plain = (v) => JSON.parse(JSON.stringify(v));
 
@@ -384,4 +384,526 @@ await check('dispose aborts what is running; the app closing does too', async ()
     assert.equal(c.env.pendingTimers(), 0, 'dispose cancels it');
 });
 
+// ---- flow-queue: a handle that is finished from outside may push steps ----------------------------------------------
+
+await check('queue: skip during a window wait plays the pushed lines once and in order; a flush plays them at once', async () => {
+    for (const how of ['skip', 'flush']) {
+        const { SG } = loadApp(NEED, { language: 'en' });
+        const log = [];
+        let q = null;
+        q = SG.flowQueue.create({}, {
+            exec(step, opts) {
+                if (step.s !== 'window') {
+                    log.push(step.key + (opts.instant ? '!' : ''));
+                    return null;
+                }
+                let done = false;
+                const subs = [];
+                const handle = {
+                    done: () => done,
+                    onDone: (fn) => { if (done) fn(); else subs.push(fn); },
+                    finish() {
+                        if (done) return;
+                        q.push([{ s: 'say', key: 'f1' }, { s: 'say', key: 'f2' }]);
+                        done = true;
+                        subs.splice(0).forEach((fn) => fn());
+                    }
+                };
+                if (opts.instant) { handle.finish(); return null; }
+                return handle;
+            }
+        });
+        let idled = 0;
+        q.onIdle(() => { idled += 1; });
+        q.push([{ s: 'say', key: 'a' }, { s: 'window' }]);
+        assert.equal(q.busy(), true, how + ': waiting for the window');
+        if (how === 'skip') assert.equal(q.skip(), true);
+        else q.flush();
+        assert.deepEqual(log, how === 'skip' ? ['a', 'f1', 'f2'] : ['a', 'f1!', 'f2!'], how);
+        assert.equal(q.busy(), false, how);
+        assert.equal(idled, 1, how + ': one idle');
+        q.dispose();
+    }
+});
+
+// ---- flow-ai with a fake client --------------------------------------------------------------------------------------
+
+const PROBE = 'ui/3d/aura-saga/v1/probe';
+const PACKFILES = readPackFiles(PROBE);
+const EN = readJson('ui/lang/aura-saga/en.json');
+const DE = readJson('ui/lang/aura-saga/de.json');
+const TABLE = readJson('ui/lang/aura-saga/probe/de.json');
+const SHELF = readJson('ui/3d/aura-saga/v1/shelf.json');
+const AIVAL = { id: 'w1', paragraphs: ['Der Nebel hebt sich ueber dem Steg.'], grade: 'nacht', options: [{ label: 'Mitgehen', bundle: 'mut' }, { label: 'Zusehen' }], fact: 'Der Fremde half mit.' };
+const TRAUM = { id: 'w2', paragraphs: ['Im Traum rauscht der Fluss.'] };
+
+function unit() {
+    const env = loadApp(NEED, { language: 'en' });
+    const SG = env.SG;
+    const files = plain(PACKFILES);
+    files.ai = { persons: { faehrmann: {} }, windows: { begegnung: {}, traum: {} } };
+    const pack = SG.pack.build(files);
+    const box = { state: SG.engine.apply(pack, SG.engine.start(pack, 'x').state, 'go:n').state, mode: 'explore' };
+    const asked = [];
+    const pending = [];
+    const client = {
+        usable: () => true, reset() {},
+        window(p, s, entry) { asked.push(entry); return new Promise((resolve) => { pending.push({ entry, resolve }); }); }
+    };
+    const session = { aiClient: client, settings: { ai: true } };
+    const flow = SG.flowAi.create(session, { pack: () => pack, state: () => box.state, locale: () => 'de', mode: () => box.mode });
+    const answer = async (i, value) => { pending[i].resolve(value ? { ok: true, value } : { ok: false, code: 'provider' }); await env.settle(); };
+    return { env, SG, pack, box, asked, pending, flow, answer, session };
+}
+
+await check('flow-ai: a fresh answer is taken once; a changed read drops it; nothing is left behind', async () => {
+    const u = unit();
+    assert.equal(u.box.state.place, 'haus');
+    u.flow.idle();
+    const ids = u.asked.map((e) => e.window);
+    assert.ok(ids.includes('begegnung'), 'the window next door is asked for: ' + ids);
+    assert.equal(u.asked.length, new Set(u.asked.map((e) => e.key)).size, 'every key once');
+    u.flow.idle();
+    assert.equal(u.asked.length, ids.length, 'the same plan is not asked twice');
+    await u.answer(ids.indexOf('begegnung'), AIVAL);
+    const got = [];
+    assert.equal(u.flow.take('begegnung', 1, (v) => got.push(v), false), null, 'a cached answer needs no handle');
+    assert.deepEqual(plain(got), [AIVAL]);
+    const again = [];
+    u.flow.take('begegnung', 1, (v) => again.push(v), false);
+    assert.deepEqual(again, [null], 'it was taken');
+    // another request, another read
+    const u2 = unit();
+    u2.flow.idle();
+    await u2.answer(u2.asked.map((e) => e.window).indexOf('begegnung'), AIVAL);
+    u2.box.state = plain(u2.box.state);
+    u2.box.state.meters.helfer = 1;
+    const miss = [];
+    assert.equal(u2.flow.take('begegnung', 1, (v) => miss.push(v), false), null);
+    assert.deepEqual(miss, [null], 'a changed read: the fallback plays');
+    // a failed answer is no cache entry
+    const u3 = unit();
+    u3.flow.idle();
+    await u3.answer(0, null);
+    const failed = [];
+    u3.flow.take(u3.asked[0].window, u3.asked[0].instance, (v) => failed.push(v), false);
+    assert.deepEqual(failed, [null]);
+});
+
+await check('flow-ai: an outstanding request is awaited for 450 ms, done runs once and before the handle is done', async () => {
+    const u = unit();
+    u.flow.idle();
+    const at = u.asked.map((e) => e.window).indexOf('begegnung');
+    const order = [];
+    const handle = u.flow.take('begegnung', 1, (v) => order.push(v ? 'value' : 'null'), false);
+    assert.ok(handle, 'a handle');
+    handle.onDone(() => order.push('handle'));
+    assert.equal(handle.done(), false);
+    u.env.advance(449);
+    assert.equal(handle.done(), false, 'still waiting at 449 ms');
+    u.env.advance(1);
+    assert.deepEqual(order, ['null', 'handle'], 'the fallback after 450 ms, done first');
+    await u.answer(at, AIVAL);
+    const late = [];
+    u.flow.take('begegnung', 1, (v) => late.push(v), false);
+    assert.deepEqual(late, [null], 'a late answer for a window that was played is dropped, not cached');
+    // in time
+    const t = unit();
+    t.flow.idle();
+    const seq = [];
+    const h = t.flow.take('begegnung', 1, (v) => seq.push(v ? v.id : 'null'), false);
+    h.onDone(() => seq.push('handle'));
+    t.env.advance(200);
+    await t.answer(t.asked.map((e) => e.window).indexOf('begegnung'), AIVAL);
+    assert.deepEqual(seq, ['w1', 'handle']);
+    t.env.advance(1000);
+    assert.deepEqual(seq, ['w1', 'handle'], 'once');
+    // instant, finish and cancel
+    const i = unit();
+    i.flow.idle();
+    const inst = [];
+    assert.equal(i.flow.take('begegnung', 1, (v) => inst.push(v), true), null, 'instant: no handle');
+    assert.deepEqual(inst, [null]);
+    const f = unit();
+    f.flow.idle();
+    const fin = [];
+    const fh = f.flow.take('begegnung', 1, (v) => fin.push(v), false);
+    fh.finish();
+    fh.finish();
+    assert.deepEqual(fin, [null], 'finish: done(null) once');
+    assert.equal(fh.done(), true);
+    assert.equal(f.env.pendingTimers(), 0, 'the wait timer is gone');
+    const c = unit();
+    c.flow.idle();
+    c.flow.cancel();
+    await c.answer(c.asked.map((e) => e.window).indexOf('begegnung'), AIVAL);
+    const dead = [];
+    c.flow.take('begegnung', 1, (v) => dead.push(v), false);
+    assert.deepEqual(dead, [null], 'an answer after a cancel is ignored');
+});
+
+await check('flow-ai: the setting "AI storyteller" off voids a cached and an outstanding answer', async () => {
+    // an answer fetched ahead and cached, then the switch goes off
+    const u = unit();
+    u.flow.idle();
+    await u.answer(u.asked.map((e) => e.window).indexOf('begegnung'), AIVAL);
+    u.session.settings = { ai: false };
+    const cached = [];
+    assert.equal(u.flow.take('begegnung', 1, (v) => cached.push(v), false), null, 'no handle');
+    assert.deepEqual(cached, [null], 'done(null) at once');
+    // a request is out, the switch goes off: no wait
+    const w = unit();
+    w.flow.idle();
+    w.session.settings = { ai: false };
+    const waited = [];
+    assert.equal(w.flow.take('begegnung', 1, (v) => waited.push(v), false), null, 'no handle');
+    assert.deepEqual(waited, [null], 'done(null) at once');
+    // the answer arrives after the switch went off: it is not cached
+    const l = unit();
+    l.flow.idle();
+    l.session.settings = { ai: false };
+    await l.answer(l.asked.map((e) => e.window).indexOf('begegnung'), AIVAL);
+    l.session.settings = { ai: true };
+    const later = [];
+    l.flow.take('begegnung', 1, (v) => later.push(v), false);
+    assert.deepEqual(later, [null], 'the old answer was not kept');
+});
+
+await check('flow-ai: the steps of a view, hand-written and generated', async () => {
+    const u = unit();
+    const fb = u.flow.viewSteps({ source: 'fallback', lines: [{ key: 'k1' }, { key: 'k2' }] });
+    assert.deepEqual(plain(fb), [
+        { s: 'say', wait: 'type', key: 'k1', speaker: null, cls: 'window', words: 0 },
+        { s: 'say', wait: 'type', key: 'k2', speaker: null, cls: 'window', words: 0 }
+    ]);
+    const ai = u.flow.viewSteps({ source: 'ai', aiId: 'x1', image: 'steg', grade: 'nacht', sprites: [{ sheet: 'reiher', clip: 'idle', slot: 1 }], lines: [{ text: 'Ein Wort davor.', n: 0 }, { text: 'Zwei.', n: 1 }] });
+    assert.deepEqual(plain(ai.map((s) => [s.s, s.kind || '', s.id || s.image || s.n])), [['stageImage', '', 'steg'], ['cue', 'grade', 'nacht'], ['cue', 'sprite', 'reiher'], ['say', '', 0], ['say', '', 1]]);
+    assert.deepEqual(plain(ai[3]), { s: 'say', wait: 'type', text: 'Ein Wort davor.', speaker: null, cls: 'window', ai: 'x1', n: 0, words: 3 });
+});
+
+// ---- the whole app: probe with the AI routes -----------------------------------------------------------------------------
+
+const PREFIX = 'aurago.desktop.aura-saga.';
+
+function appSetup(o) {
+    const opts = Object.assign({ meta: META, aiJson: true, settings: null }, o);
+    const env = loadApp(NEED, { language: 'en' });
+    env.json('/3d/aura-saga/v1/shelf.json', SHELF);
+    Object.keys(PACKFILES).forEach((name) => { if (name !== 'ai' || opts.aiJson) env.json('/3d/aura-saga/v1/probe/' + name + '.json', PACKFILES[name]); });
+    env.json('/lang/aura-saga/en.json', EN);
+    env.json('/lang/aura-saga/de.json', DE);
+    env.json('/lang/aura-saga/probe/de.json', TABLE);
+    if (opts.settings) env.storage.set(PREFIX + 'settings.v1', JSON.stringify(opts.settings));
+    const c = { env, SG: env.SG, host: env.mount(), app: env.sandbox.AuraSagaApp, windows: { begegnung: { json: AIVAL }, traum: { json: TRAUM } }, talks: [], intent: { json: { choice: 0 } } };
+    env.shell.setWindowBeforeClose = () => {};
+    if (opts.meta) env.route(API + 'meta', { json: opts.meta });
+    env.route(API + 'ai/window', (url, req) => c.windows[JSON.parse(req.body).window] || { status: 502, code: 'provider' });
+    env.route(API + 'ai/talk', () => (c.talks.length > 1 ? c.talks.shift() : c.talks[0]) || { status: 502, code: 'provider' });
+    env.route(API + 'ai/intent', (url, req) => (typeof c.intent === 'function' ? c.intent(JSON.parse(req.body)) : c.intent));
+    return c;
+}
+
+const snap = (c) => c.app.debug.snapshot('w1');
+const root = (c) => c.env.find(c.host, 'sg-app');
+const field = (c) => c.env.find(c.host, 'sg-cmd-input');
+const cmd = (c) => c.env.find(c.host, 'sg-cmd');
+const logEl = (c) => c.env.find(c.host, 'sg-log');
+const logText = (c) => c.env.text(logEl(c));
+const pageOf = (c) => c.env.find(c.host, 'sg-page');
+const lines = (c, cls) => c.env.findAll(logEl(c), 'sg-line--' + cls);
+const asks = (c, name) => c.env.requests(API + name);
+const helfer = (c) => c.env.findAll(c.env.byData(root(c), 'meter', 'helfer'), 'sg-pip--on').length;
+
+async function quiet(c, limitMs = 60000) {
+    for (let t = 0; t < limitMs; t += 100) {
+        c.env.advance(100);
+        await c.env.settle(3);
+        const s = snap(c);
+        if (s && !s.queueBusy && s.screen === 'play') {
+            c.env.advance(100);
+            await c.env.settle(3);
+            return;
+        }
+    }
+    throw new Error('the queue never went idle: ' + JSON.stringify(snap(c)));
+}
+
+async function start(c) {
+    c.app.render(c.host, 'w1', c.env.shell);
+    await c.env.settle();
+    c.env.click(c.env.find(c.host, 'sg-btn--primary'));
+    await c.env.settle();
+    await quiet(c);
+}
+
+async function say(c, text) {
+    c.env.typeText(field(c), text);
+    c.env.pressKey(field(c), 'Enter');
+    await quiet(c);
+}
+
+// Until the predicate holds (the fake clock runs in 100 ms slices).
+async function until(c, pred, limitMs = 20000) {
+    for (let t = 0; t < limitMs && !pred(); t += 100) {
+        c.env.advance(100);
+        await c.env.settle(3);
+    }
+    assert.ok(pred(), 'the condition came true: ' + JSON.stringify(snap(c)));
+}
+
+// A request is out until the busy mark is gone; then the turn it started plays.
+async function answered(c) {
+    await until(c, () => !cmd(c).hasAttribute('data-sg-busy'));
+    await quiet(c);
+}
+
+async function toTalk(c) {
+    await start(c);
+    await say(c, 'gehe zu Fährhaus');
+    await say(c, 'gehe zu Steg');
+    assert.equal(snap(c).mode, 'window');
+    await say(c, '1');
+    await say(c, 'sprich mit Fährmann');
+    assert.equal(snap(c).mode, 'talk');
+}
+
+await check('app: the answer fetched ahead plays with its text, options and effect; the walk of D12 hits both windows', async () => {
+    const c = appSetup();
+    await start(c);
+    assert.equal(asks(c, 'ai/window').filter((r) => r.json.window === 'traum').length, 1, 'the dream window is asked for at the start');
+    await say(c, 'gehe zu Fährhaus');
+    const early = asks(c, 'ai/window').filter((r) => r.json.window === 'begegnung');
+    assert.equal(early.length, 1, 'one request for the window next door');
+    assert.deepEqual(plain(early[0].json).window, 'begegnung');
+    await say(c, 'gehe zu Steg');
+    assert.equal(snap(c).mode, 'window');
+    assert.equal(lines(c, 'window').length, 1);
+    assert.equal(c.env.text(lines(c, 'window')[0]), AIVAL.paragraphs[0], 'the generated text, nothing from the fallback');
+    const labels = c.env.findAll(pageOf(c), 'sg-page-line').map((n) => c.env.text(n));
+    assert.equal(labels.length, 2);
+    assert.ok(labels[0].includes('Mitgehen') && labels[1].includes('Zusehen'), labels.join(' | '));
+    assert.equal(asks(c, 'ai/window').filter((r) => r.json.window === 'begegnung').length, 1, 'no second request: the prefetch hit');
+    c.env.pressKey(c.env.find(pageOf(c), 'sg-page-line'), '1');
+    await quiet(c);
+    assert.equal(helfer(c), 1, 'the bundle of the option');
+    assert.ok(c.env.findAll(logEl(c), 'sg-line--echo').some((n) => c.env.text(n) === 'Mitgehen'), 'the pick is echoed');
+    for (let i = 0; i < 8 && snap(c).mode !== 'window'; i += 1) await say(c, 'Warten');
+    assert.equal(snap(c).mode, 'window', 'the dream window opens');
+    assert.ok(logText(c).includes(TRAUM.paragraphs[0]), 'with the generated text');
+    assert.equal(c.env.findAll(pageOf(c), 'sg-page-line').length, 0, 'no options: continue only');
+    c.app.dispose('w1');
+});
+
+await check('app: a slow answer falls back after 450 ms; skip and flush during the wait play each line once', async () => {
+    for (const how of ['wait', 'Enter', 'Control']) {
+        const c = appSetup();
+        c.windows.begegnung = { json: AIVAL, delay: 45000 };
+        await start(c);
+        await say(c, 'gehe zu Fährhaus');
+        const before = lines(c, 'window').length;
+        c.env.typeText(field(c), 'gehe zu Steg');
+        c.env.pressKey(field(c), 'Enter');
+        for (let i = 0; i < 400 && snap(c).mode !== 'window'; i += 1) {
+            c.env.advance(50);
+            await c.env.settle(2);
+            if (how !== 'wait' && snap(c).mode !== 'window') c.env.pressKey(field(c), how);
+        }
+        assert.equal(snap(c).mode, 'window', how + ': the window opens without the answer');
+        await quiet(c);
+        const got = lines(c, 'window').map((n) => c.env.text(n));
+        assert.equal(got.length, before + 2, how + ': two fallback lines');
+        assert.ok(got.every((t) => t !== AIVAL.paragraphs[0]), how + ': nothing generated');
+        assert.equal(new Set(got).size, got.length, how + ': each line once');
+        c.env.advance(46000);
+        await c.env.settle(4);
+        assert.equal(lines(c, 'window').length, before + 2, how + ': the late answer adds nothing');
+        assert.equal(c.env.findAll(pageOf(c), 'sg-page-line').length, 2, how + ': the fallback options');
+        c.app.dispose('w1');
+    }
+});
+
+await check('app: free talk: the reply is a step in front of the effects, topic hand-over, bundle once, end, pause line, cancel by a chip', async () => {
+    const c = appSetup();
+    await toTalk(c);
+    assert.equal(helfer(c), 1);
+    assert.equal(field(c).getAttribute('placeholder'), DE['saga.ui.input.hint_talk_free'], 'the hint of free talk');
+    // 1: a reply with a bundle; the busy mark while the request is out
+    c.talks = [{ json: { id: 't1', reply: 'Die Fahrt kostet eine Muenze.', mood: 'warm', bundle: 'vertrauen' }, delay: 300 }];
+    const echoes = () => c.env.findAll(logEl(c), 'sg-line--echo').length;
+    const echoes0 = echoes();
+    c.env.typeText(field(c), 'Sag mal ehrlich');
+    c.env.pressKey(field(c), 'Enter');
+    await c.env.settle(3);
+    assert.equal(cmd(c).getAttribute('data-sg-busy'), '1', 'the busy mark');
+    assert.equal(cmd(c).getAttribute('aria-busy'), 'true');
+    assert.equal(echoes(), echoes0 + 1, 'the echo of the sentence');
+    assert.equal(asks(c, 'ai/talk').length, 1);
+    assert.deepEqual(plain(asks(c, 'ai/talk')[0].json).person, 'faehrmann');
+    await answered(c);
+    assert.equal(cmd(c).hasAttribute('data-sg-busy'), false, 'the mark is gone');
+    assert.equal(cmd(c).hasAttribute('aria-busy'), false);
+    const reply = lines(c, 'speech').filter((n) => c.env.text(n).includes('Die Fahrt kostet'));
+    assert.equal(reply.length, 1, 'the reply is a speech line');
+    assert.equal(c.env.text(c.env.find(reply[0], 'sg-speaker')), TABLE['saga.probe.person.faehrmann.name']);
+    assert.equal(helfer(c), 2, 'the bundle applied after the reply');
+    // 2: the same bundle again changes nothing; the turns of the talk travel
+    c.talks = [{ json: { id: 't2', reply: 'Noch eine Antwort.', bundle: 'vertrauen' } }];
+    c.env.typeText(field(c), 'Und dann');
+    c.env.pressKey(field(c), 'Enter');
+    await c.env.settle(3);
+    await answered(c);
+    assert.equal(helfer(c), 2, 'a bundle once per person');
+    assert.deepEqual(plain(asks(c, 'ai/talk')[1].json.history.map((t) => t.who)), ['you', 'them']);
+    // 3: a named topic hands over to the authored lines
+    c.talks = [{ json: { id: 't3', reply: 'Das bleibt ungesagt.', topic: 'wer' } }];
+    const e1 = echoes();
+    c.env.typeText(field(c), 'Erzaehl von dir');
+    c.env.pressKey(field(c), 'Enter');
+    await c.env.settle(3);
+    await answered(c);
+    assert.ok(!logText(c).includes('Das bleibt ungesagt.'), 'the generated reply is not shown');
+    assert.ok(logText(c).includes(TABLE['saga.probe.topic.faehrmann.wer.1'].slice(0, 20)), 'the authored lines play');
+    assert.equal(echoes(), e1 + 1, 'one echo only');
+    // 4: no answer in time: the pause line, the game goes on
+    c.talks = [{ hang: true }];
+    c.env.typeText(field(c), 'Hallo du da');
+    c.env.pressKey(field(c), 'Enter');
+    await c.env.settle(3);
+    assert.equal(cmd(c).getAttribute('data-sg-busy'), '1');
+    c.env.advance(14000);
+    await answered(c);
+    c.env.advance(4000);
+    await c.env.settle(2);
+    const name = TABLE['saga.probe.person.faehrmann.name'];
+    const pauses = [DE['saga.ui.talk.pause'], DE['saga.ui.talk.pause_2']].map((t) => t.replace('{name}', name));
+    assert.ok(pauses.some((t) => logText(c).includes(t)), 'the pause line');
+    assert.equal(cmd(c).hasAttribute('data-sg-busy'), false);
+    assert.equal(snap(c).mode, 'talk');
+    // 5: a chip while a request is out cancels it; the late answer shows nothing
+    c.talks = [{ json: { id: 't5', reply: 'Zu spaet gesprochen.' }, delay: 5000 }];
+    c.env.typeText(field(c), 'Wie spaet ist es');
+    c.env.pressKey(field(c), 'Enter');
+    await c.env.settle(3);
+    assert.equal(cmd(c).getAttribute('data-sg-busy'), '1');
+    const chip = c.env.allByData(c.host, 'id', 'topic:buch').find((n) => n.classList.contains('sg-chip'));
+    c.env.click(chip);
+    await c.env.settle(2);
+    assert.equal(cmd(c).hasAttribute('data-sg-busy'), false, 'the chip cancels the request');
+    await quiet(c);
+    c.env.advance(6000);
+    await c.env.settle(4);
+    assert.ok(!logText(c).includes('Zu spaet gesprochen.'), 'an answer after a cancel is ignored');
+    // 6: end
+    c.talks = [{ json: { id: 't6', reply: 'Geh jetzt.', end: true } }];
+    c.env.typeText(field(c), 'Danke dir');
+    c.env.pressKey(field(c), 'Enter');
+    await c.env.settle(3);
+    await answered(c);
+    assert.ok(logText(c).includes('Geh jetzt.'));
+    assert.equal(snap(c).mode, 'explore', 'the talk ended');
+    c.app.dispose('w1');
+});
+
+await check('app: intent: a command is run after "you mean"; none gives the P2 lines', async () => {
+    const c = appSetup();
+    await start(c);
+    c.intent = (body) => {
+        const at = body.commands.findIndex((t) => /Fluss/i.test(t));
+        return { json: { choice: at + 1 }, delay: 300 };
+    };
+    const turns = snap(c).turns;
+    c.env.typeText(field(c), 'zzz qqq');
+    c.env.pressKey(field(c), 'Enter');
+    await c.env.settle(3);
+    assert.equal(cmd(c).getAttribute('data-sg-busy'), '1', 'busy while the intent is asked');
+    await answered(c);
+    const sent = asks(c, 'ai/intent')[0].json;
+    assert.ok(sent.commands.length >= 3 && sent.commands.every((t) => typeof t === 'string'), 'only sentences travel');
+    const meant = DE['saga.ui.parse.meant'].replace('{command}', sent.commands.find((t) => /Fluss/i.test(t)));
+    assert.ok(logText(c).includes(meant), 'the "you mean" line');
+    assert.equal(snap(c).turns, turns + 1, 'the command ran');
+    assert.equal(cmd(c).hasAttribute('data-sg-busy'), false);
+    c.intent = { json: { choice: 0 } };
+    c.env.typeText(field(c), 'qqq zzz');
+    c.env.pressKey(field(c), 'Enter');
+    await c.env.settle(3);
+    await answered(c);
+    assert.equal(snap(c).turns, turns + 1, 'none: no turn');
+    c.env.advance(4000);
+    await c.env.settle(2);
+    assert.ok([DE['saga.ui.parse.none'], DE['saga.ui.parse.none_2'], DE['saga.ui.parse.none_3'], DE['saga.ui.parse.none_4']].some((t) => logText(c).includes(t)), 'the P2 line');
+    c.app.dispose('w1');
+});
+
+await check('app: a save made while an AI window is open reopens it with the hand-written fallback (D10)', async () => {
+    const c = appSetup();
+    await start(c);
+    await say(c, 'gehe zu Fährhaus');
+    await say(c, 'gehe zu Steg');
+    assert.equal(snap(c).mode, 'window');
+    assert.ok(logText(c).includes(AIVAL.paragraphs[0]));
+    c.env.pressKey(field(c), 'Escape');
+    c.env.click(c.env.findAll(c.env.find(c.host, 'sg-menu'), 'sg-menu-item')[1]);
+    c.env.click(c.env.byData(c.env.find(c.host, 'sg-menu'), 'slot', '1'));
+    c.app.dispose('w1');
+    c.host.replaceChildren();
+    c.app.render(c.host, 'w1', c.env.shell);
+    await c.env.settle();
+    c.env.click(c.env.find(c.host, 'sg-btn--primary'));
+    await c.env.settle();
+    await quiet(c);
+    assert.equal(snap(c).mode, 'window', 'the window is open again');
+    const labels = c.env.findAll(pageOf(c), 'sg-page-line').map((n) => c.env.text(n));
+    assert.equal(labels.length, 2);
+    assert.ok(labels.every((t) => !t.includes('Mitgehen') && !t.includes('Zusehen')), 'the hand-written options: ' + labels.join(' | '));
+    c.app.dispose('w1');
+});
+
+await check('app: without the AI the game plays as after phase 2: no request, no busy mark', async () => {
+    const off = [
+        { name: 'meta unreachable', meta: null },
+        { name: 'switched off by the player', meta: META, settings: { ai: false } },
+        { name: 'no ai.json', meta: META, aiJson: false }
+    ];
+    for (const o of off) {
+        const c = appSetup(o);
+        await toTalk(c);
+        assert.equal(field(c).getAttribute('placeholder'), DE['saga.ui.input.hint_talk'], o.name + ': the plain hint');
+        c.env.typeText(field(c), 'Sag mal ehrlich');
+        c.env.pressKey(field(c), 'Enter');
+        await c.env.settle(3);
+        assert.equal(cmd(c).hasAttribute('data-sg-busy'), false, o.name);
+        await quiet(c);
+        c.env.advance(4000);
+        await c.env.settle(2);
+        const name = TABLE['saga.probe.person.faehrmann.name'];
+        assert.ok([DE['saga.ui.parse.talk'], DE['saga.ui.parse.talk_2']].some((t) => logText(c).includes(t.replace('{name}', name))), o.name + ': the P2 line');
+        assert.equal(['ai/window', 'ai/talk', 'ai/intent'].map((n) => asks(c, n).length).reduce((a, b) => a + b, 0), 0, o.name + ': no request');
+        c.app.dispose('w1');
+    }
+});
+
+await check('app: the narrator speaks typed story lines, generated lines and the lines of the ending', async () => {
+    const c = appSetup({ settings: { narrator: true } });
+    c.env.route(API + 'narrate', { bytes: [1, 2, 3], headers: { 'Content-Type': 'audio/mpeg', 'X-Saga-Parts': '1' } });
+    await start(c);
+    await say(c, 'gehe zu Fährhaus');
+    const bodies = () => asks(c, 'narrate').map((r) => r.json);
+    assert.ok(bodies().some((b) => typeof b.key === 'string' && b.key.indexOf('saga.probe.') === 0 && b.part === 0), 'a story line asks for speech by its key');
+    assert.ok(bodies().every((b) => !('ai' in b) || typeof b.ai === 'string'));
+    await say(c, 'benutze Fährbuch');
+    await say(c, 'Es weicher schreiben');
+    await say(c, 'nimm Sturmlampe');
+    await say(c, 'stecke Sturmlampe in Tasche');
+    await say(c, 'gehe zu Steg');
+    assert.ok(bodies().some((b) => b.ai === 'w1' && b.n === 0), 'the generated paragraph asks by its id');
+    await say(c, '1');
+    await say(c, 'sprich mit Fährmann');
+    const before = bodies().length;
+    await say(c, TABLE['saga.probe.topic.faehrmann.fahrt.label']);
+    assert.equal(snap(c).mode, 'ending');
+    assert.ok(bodies().slice(before).some((b) => String(b.key).indexOf('saga.probe.ending.ueberfahrt') === 0), 'the ending lines are read');
+    c.app.dispose('w1');
+});
+
 summary();
```

- [ ] **Step 6: Run the suite and see it fail**

`flow-ai` and `flow-input` are still the stubs of Task 1.

Run: `node scripts/test-aura-saga-ai.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL queue: skip during a window wait plays the pushed lines once and in order; a flush plays them at once`

- [ ] **Step 7: Hold `running` across a finish in `flow-queue.js`**

Text search: `SG.flowQueue.create` is called by `flow-play.js` and the suites. The flow suite of phase 2 must still pass; a later step runs it. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/ui/js/desktop/apps/aura-saga/flow-queue.js b/ui/js/desktop/apps/aura-saga/flow-queue.js
--- a/ui/js/desktop/apps/aura-saga/flow-queue.js
+++ b/ui/js/desktop/apps/aura-saga/flow-queue.js
@@ -100,8 +100,11 @@
                 if (!current || disposed) return false;
                 const c = current;
                 current = null;
+                // Held across finish(): a handle finished from outside may push steps, which then only append.
+                running = true;
                 if (c.cancel) c.cancel();
                 if (c.handle && !c.handle.done()) c.handle.finish();
+                running = false;
                 next();
                 return true;
             },
@@ -110,9 +113,9 @@
                 if (disposed) return;
                 const c = current;
                 current = null;
+                running = true;
                 if (c && c.cancel) c.cancel();
                 if (c && c.handle && !c.handle.done()) c.handle.finish();
-                running = true;
                 while (steps.length) {
                     const step = steps.shift();
                     if (step.s === 'pause') continue;
```

- [ ] **Step 8: Write `flow-ai.js`**

File: `ui/js/desktop/apps/aura-saga/flow-ai.js`

```js
/* AuraSaga flow-ai: prefetch plan after each turn, the window wait, cache and outstanding requests. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const WAIT_MS = 450;

    function own(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    function takenKey(window, instance) {
        return window + '|' + instance;
    }

    // `parts` gives { pack(), state(), locale(), mode() } of the play flow.
    function create(session, parts) {
        let cache = SG.director.createCache();
        let out = Object.create(null);        // cache key -> request that is on its way
        let taken = Object.create(null);      // 'window|instance' of every window that was asked for in this run of the story
        let epoch = 0;
        let disposed = false;

        function client() {
            return session.aiClient || null;
        }

        // The player's own switch decides; read it at the moment of the call (settings is replaced on every change).
        function aiOn() {
            return !!session.settings && session.settings.ai === true;
        }

        function start(entry) {
            const rec = { key: entry.key, window: entry.window, instance: entry.instance, mine: epoch, dead: false, subs: [] };
            out[entry.key] = rec;
            client().window(parts.pack(), parts.state(), entry, parts.locale()).then(function (res) {
                if (out[rec.key] === rec) delete out[rec.key];
                if (rec.dead || disposed || rec.mine !== epoch) return;
                const value = aiOn() && res && res.ok && res.value ? res.value : null;
                const waiters = rec.subs.splice(0);
                if (waiters.length) waiters.forEach(function (fn) { fn(value); });
                else if (value && !own(taken, takenKey(rec.window, rec.instance))) cache.put(rec.key, value);
            });
        }

        // A handle that calls done(value) when the answer arrives within WAIT_MS, else done(null); done runs once and before the handle reports done.
        function waitHandle(rec, done) {
            let finished = false;
            let called = false;
            let cancel = null;
            const subs = [];
            const call = function (v) {
                if (called) return;
                called = true;
                done(v);
            };
            const arrive = function (v) {
                call(v);
                end();
            };
            function end() {
                if (finished) return;
                finished = true;
                if (cancel) cancel();
                cancel = null;
                const at = rec.subs.indexOf(arrive);
                if (at >= 0) rec.subs.splice(at, 1);
                subs.splice(0).forEach(function (fn) { fn(); });
            }
            rec.subs.push(arrive);
            cancel = SG.kit.clock.after(WAIT_MS, function () {
                cancel = null;
                call(null);
                end();
            });
            return {
                done: function () { return finished; },
                onDone: function (fn) {
                    if (typeof fn !== 'function') return;
                    if (finished) fn(); else subs.push(fn);
                },
                finish: function () {
                    call(null);
                    end();
                }
            };
        }

        const flowAi = {
            begin: function () {
                flowAi.cancel();
                taken = Object.create(null);
                cache = SG.director.createCache();
                if (client()) client().reset();
            },
            // The step queue became idle: ask for the windows that are near.
            idle: function () {
                const c = client();
                const m = parts.mode();
                const pack = parts.pack();
                if (disposed || !c || !c.usable() || (m !== 'explore' && m !== 'talk') || !pack.ai || Object.keys(pack.ai.windows).length === 0) return;
                SG.director.plan(pack, parts.state(), cache, parts.locale(), Object.keys(out)).forEach(start);
            },
            // done(value) runs exactly once; the returned handle (or null) is for the queue.
            take: function (windowId, instance, done, instant) {
                const pack = parts.pack();
                const hash = SG.director.inputsHash(pack, parts.state(), windowId);
                const key = SG.director.cacheKey(pack, windowId, instance, parts.locale(), hash);
                taken[takenKey(windowId, instance)] = true;
                if (!aiOn()) {
                    done(null);
                    return null;
                }
                if (cache.has(key)) {
                    done(cache.take(key));
                    return null;
                }
                if (!instant && !disposed && own(out, key)) return waitHandle(out[key], done);
                done(null);
                return null;
            },
            // The steps of an open window view, for a hand-written and for a generated one.
            viewSteps: function (view) {
                const steps = [];
                if (view.source !== 'ai') {
                    view.lines.forEach(function (l) { steps.push({ s: 'say', wait: 'type', key: l.key, speaker: null, cls: 'window', words: 0 }); });
                    return steps;
                }
                if (view.image) steps.push({ s: 'stageImage', wait: 'none', image: view.image });
                if (view.grade) steps.push({ s: 'cue', kind: 'grade', id: view.grade });
                view.sprites.forEach(function (sp) { steps.push({ s: 'cue', kind: 'sprite', id: sp.sheet }); });
                view.lines.forEach(function (l) {
                    steps.push({ s: 'say', wait: 'type', text: l.text, speaker: null, cls: 'window', ai: view.aiId, n: l.n, words: SG.text.wordCount(l.text) });
                });
                return steps;
            },
            // Story end and dispose: answers that arrive later are ignored.
            cancel: function () {
                epoch += 1;
                Object.keys(out).forEach(function (k) { out[k].dead = true; });
                out = Object.create(null);
            },
            dispose: function () {
                if (disposed) return;
                flowAi.cancel();
                disposed = true;
            }
        };
        return flowAi;
    }

    SG.flowAi = { create: create, WAIT_MS: WAIT_MS };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 9: Write `flow-input.js`**

File: `ui/js/desktop/apps/aura-saga/flow-input.js`

```js
/* AuraSaga flow-input: what a typed sentence does: resolve, meta words, candidates, no match, free talk, intent. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    function own(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    const MAX_TURNS = 8;
    const MAX_TURN_CHARS = 1280;
    const MAX_COMMANDS = 48;
    // A talk request that did not come back: the person is silent for a while.
    const PAUSE_CODES = ['timeout', 'provider', 'busy', 'too_large', 'network', 'http'];

    // `parts` gives the play flow's current values as functions (contract section 6.5).
    function create(session, parts) {
        const counters = Object.create(null);
        let disposed = false;
        let current = null;      // the talk or intent request that is out: { dead }
        let turns = [];          // the turns of this conversation: { who: 'you'|'them', text }
        let talkPerson = null;

        function personaOf(person) {
            const pack = parts.pack();
            const entry = person && own(pack.people, person) ? pack.people[person] : null;
            const persons = pack.ai && pack.ai.persons;
            return entry && typeof entry.ai === 'string' && own(persons, entry.ai) ? persons[entry.ai] : null;
        }

        // Free talk needs the AI and a persona with something the model can name: a topic or a talk bundle.
        function canTalk() {
            const state = parts.state();
            const c = session.aiClient;
            if (!state || !state.talk || !c || !c.usable()) return false;
            const p = personaOf(state.talk.person);
            return !!p && ((Array.isArray(p.topics) && p.topics.length > 0) || (!!p.talkBundles && Object.keys(p.talkBundles).length > 0));
        }

        function cancel() {
            if (!current) return;
            current.dead = true;
            current = null;
            if (parts.input()) parts.input().busy(false);
        }

        function begin() {
            cancel();
            current = { dead: false };
            parts.input().busy(true);
            return current;
        }

        // True when the answer of `job` is still wanted; the busy mark goes off.
        function settle(job) {
            if (disposed || job.dead || job !== current) return false;
            current = null;
            parts.input().busy(false);
            return parts.alive();
        }

        // key, key_2, key_3 ... in turn; the log stores the key that was used.
        function variantKey(base) {
            const list = [base];
            for (let n = 2; n <= 9 && SG.words.has(parts.lang(), parts.pack(), base + '_' + n); n += 1) list.push(base + '_' + n);
            const n = own(counters, base) ? counters[base] : 0;
            counters[base] = n + 1;
            return list[n % list.length];
        }

        function uiLine(base, params, vary) {
            const key = vary ? variantKey(base) : base;
            return parts.log().type(parts.logCore().ui(key, params), { cps: parts.cps(), state: parts.state() });
        }

        function candidates(ids, byId) {
            const list = ids.map(function (id) { return byId[id]; }).filter(Boolean);
            if (list.length < 2) return false;
            uiLine('saga.ui.parse.many', null, false);
            parts.log().candidates(list, function (offer) { parts.runCommand(offer.id, offer.sentence); });
            return true;
        }

        function meta(id) {
            const state = parts.state();
            if (id === 'inventory') {
                const names = state.items.map(function (i) { return session.T.name('item', i); });
                if (names.length) uiLine('saga.ui.meta.carried', { items: names.join(', ') }, false);
                else uiLine('saga.ui.chips.hands_empty', null, false);
                parts.actions().pulse('target');
            } else if (id === 'journal') {
                parts.panels().show('journal');
            } else if (id === 'again') {
                const last = parts.lastId();
                const cmd = last ? SG.commands.find(SG.commands.list(parts.pack(), state), last) : null;
                if (cmd && cmd.enabled) parts.runCommand(cmd.id, SG.sentence.build(parts.ctx(), cmd));
                else uiLine('saga.ui.parse.again_none', null, false);
            } else {
                session.flow.openMenu(id === 'menu' ? 'main' : id);
            }
        }

        function noMatch(res) {
            const m = parts.mode();
            if (res.why === 'long') uiLine('saga.ui.parse.too_long', null, false);
            else if (m === 'talk') uiLine('saga.ui.parse.talk', { name: session.T.name('person', parts.state().talk.person) }, true);
            else if (m === 'beat' || m === 'window') uiLine('saga.ui.parse.choice', null, false);
            else {
                uiLine('saga.ui.parse.none', null, true);
                uiLine('saga.ui.parse.hint', null, false);
            }
            parts.sfx('unknown');
            parts.actions().pulse(m === 'explore' ? 'hint' : 'unknown');
            parts.input().pulse('unknown');
        }

        function talkFailed(person, code) {
            const params = { name: session.T.name('person', person) };
            if (PAUSE_CODES.indexOf(code) >= 0) uiLine('saga.ui.talk.pause', params, true);
            else noMatch({ why: 'parse' });
        }

        function remember(who, text) {
            turns.push({ who: who, text: Array.from(text).slice(0, MAX_TURN_CHARS).join('') });
            while (turns.length > MAX_TURNS) turns.shift();
        }

        function talkAnswer(person, text, r) {
            const state = parts.state();
            if (!state.talk || state.talk.person !== person) return;
            if (!r.ok || !r.value) {
                if (r.code !== 'abort') talkFailed(person, r.code);
                return;
            }
            const v = r.value;
            remember('you', text);
            const cmd = v.topic ? SG.commands.find(SG.commands.list(parts.pack(), state), 'topic:' + v.topic) : null;
            if (cmd && cmd.enabled) {
                parts.runCommand(cmd.id, null);
                return;
            }
            remember('them', v.reply);
            const res = SG.engine.applyTalk(parts.pack(), state, { bundle: v.bundle || null, end: v.end === true });
            if (v.end === true) turns = [];
            parts.beginTurn(res, null, false, [{
                s: 'say', wait: 'type', text: v.reply, speaker: person, cls: 'speech', ai: v.id, n: 0, words: SG.text.wordCount(v.reply)
            }]);
        }

        function talk(text) {
            const person = parts.state().talk.person;
            if (talkPerson !== person) turns = [];
            talkPerson = person;
            const job = begin();
            session.aiClient.talk(parts.pack(), parts.state(), person, text, turns.slice(), parts.lang().locale).then(function (r) {
                if (settle(job)) talkAnswer(person, text, r || { ok: false });
            });
            return true;
        }

        function intent(text) {
            const pack = parts.pack();
            const ctx = parts.ctx();
            const list = SG.commands.list(pack, parts.state()).filter(function (c) { return c.enabled; }).map(function (c) {
                return { id: c.id, text: SG.sentence.build(ctx, c) };
            }).filter(function (c) { return c.text; }).slice(0, MAX_COMMANDS);
            if (!list.length) return false;
            const job = begin();
            session.aiClient.intent(pack, text, list, parts.lang().locale).then(function (r) {
                if (!settle(job) || parts.mode() !== 'explore') return;
                const hit = r && r.ok && r.command ? list.filter(function (c) { return c.id === r.command; })[0] : null;
                if (!hit) {
                    noMatch({ why: 'parse' });
                    return;
                }
                parts.log().add(parts.logCore().ui('saga.ui.parse.meant', { command: hit.text }), parts.state());
                parts.runCommand(hit.id, hit.text);
            });
            return true;
        }

        // The sentence matched nothing: ask the model when it may be asked. False means the P2 lines apply.
        function ask(text) {
            const c = session.aiClient;
            if (!c || !c.usable()) return false;
            const m = parts.mode();
            if (m === 'talk') return canTalk() && talk(text);
            return m === 'explore' && intent(text);
        }

        function submit(text) {
            if (disposed || !parts.alive() || typeof text !== 'string') return;
            cancel();
            if (!parts.state().talk) {
                turns = [];
                talkPerson = null;
            }
            if (parts.queue().busy()) parts.queue().flush();
            const m = parts.mode();
            const inWindow = m === 'window';
            const pack = parts.pack();
            const state = parts.state();
            const lang = parts.lang();
            const view = parts.view();
            const commands = inWindow ? SG.interlude.commands(view) : SG.commands.list(pack, state);
            const names = inWindow ? SG.interlude.names(view, lang, pack) : SG.commands.names(pack, state, lang.tables);
            const res = SG.sentence.resolve(parts.ctx(), text, commands, names);
            if (res.kind === 'one' && inWindow) {
                parts.chooseOption(res.id.slice('choose:'.length));
                return;
            }
            if (res.kind === 'one') {
                parts.runCommand(res.id, text);
                return;
            }
            parts.log().add(parts.logCore().command(text), state);
            parts.input().clear();
            if (res.kind === 'meta') meta(res.id);
            else if (res.kind === 'many' && !inWindow && candidates(res.ids, parts.offersById())) parts.sfx('unknown');
            else if (!(res.kind === 'none' && res.why === 'parse' && ask(text))) noMatch(res.kind === 'none' ? res : { why: 'parse' });
        }

        return {
            submit: submit,
            uiLine: uiLine,
            variantKey: variantKey,
            canTalk: canTalk,
            cancel: cancel,
            pending: function () { return current !== null; },
            dispose: function () {
                cancel();
                disposed = true;
            }
        };
    }

    SG.flowInput = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 10: Wire both into `flow-play.js`**

What moved to `flow-input.js` is removed here: `variantKey`, `uiLine`, `candidates`, `meta`, `noMatch` and `submit`. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/ui/js/desktop/apps/aura-saga/flow-play.js b/ui/js/desktop/apps/aura-saga/flow-play.js
--- a/ui/js/desktop/apps/aura-saga/flow-play.js
+++ b/ui/js/desktop/apps/aura-saga/flow-play.js
@@ -43,7 +43,14 @@
         let panels = null;
         let page = null;
         let autosaver = null;
-        const counters = Object.create(null);
+        const flowInput = SG.flowInput.create(session, {
+            alive: alive, mode: mode, ctx: ctx, cps: cps, sfx: sfx, offersById: offersById,
+            runCommand: runCommand, chooseOption: chooseOption, beginTurn: beginTurn, openMenu: function (p) { session.flow.openMenu(p); },
+            pack: function () { return pack; }, state: function () { return state; }, lang: function () { return lang; }, view: function () { return view; },
+            lastId: function () { return lastId; }, queue: function () { return queue; }, log: function () { return log; }, logCore: function () { return logCore; },
+            input: function () { return input; }, actions: function () { return actions; }, panels: function () { return panels; }
+        });
+        const flowAi = SG.flowAi.create(session, { pack: function () { return pack; }, state: function () { return state; }, locale: function () { return lang ? lang.locale : ''; }, mode: mode });
 
         function ctx() {
             return { pack: pack, state: state, lang: lang };
@@ -64,20 +71,6 @@
             return segs.length ? SG.text.plain(segs) : T.p(key);
         }
 
-        // key, key_2, key_3 ... in turn; the log stores the key that was used.
-        function variantKey(base) {
-            const list = [base];
-            for (let n = 2; n <= 9 && SG.words.has(lang, pack, base + '_' + n); n += 1) list.push(base + '_' + n);
-            const n = own(counters, base) ? counters[base] : 0;
-            counters[base] = n + 1;
-            return list[n % list.length];
-        }
-
-        function uiLine(base, params, vary) {
-            const key = vary ? variantKey(base) : base;
-            return log.type(logCore.ui(key, params), { cps: cps(), state: state });
-        }
-
         function phaseName() {
             const key = SG.pack.textKey(pack, 'phase', SG.state.phaseId(pack, state), 'name');
             return SG.words.has(lang, pack, key) ? T.name('phase', SG.state.phaseId(pack, state)) : '';
@@ -102,7 +95,7 @@
         function setMode() {
             const m = mode();
             kit.attr(session.root, 'data-sg-mode', m);
-            input.hint(T.p(HINTS[m]));
+            input.hint(T.p(m === 'talk' && flowInput.canTalk() ? 'input.hint_talk_free' : HINTS[m]));
             return m;
         }
 
@@ -177,7 +170,7 @@
 
         function refuseLine(step) {
             const isUi = typeof step.key === 'string' && step.key.indexOf('saga.ui.') === 0;
-            const key = !isUi && SG.words.has(lang, pack, step.key) ? step.key : variantKey('saga.ui.refuse.' + step.why);
+            const key = !isUi && SG.words.has(lang, pack, step.key) ? step.key : flowInput.variantKey('saga.ui.refuse.' + step.why);
             const entry = isUi || key !== step.key ? logCore.ui(key) : logCore.text(key, null, 'refuse');
             const h = log.type(entry, { cps: cps(), state: state });
             sfx('refuse');
@@ -188,6 +181,9 @@
         function showEnding(id, isNew) {
             const text = SG.pacing.ending(pack, lang, id);
             ended = true;
+            flowAi.cancel();
+            flowInput.cancel();
+            session.narrator.read(text.lineKeys.map(function (k) { return { key: k }; }), state);
             session.audio.music.play(SG.scene.musicOf(pack, { music: 'end' }));
             sfx('ending');
             page.ending({
@@ -205,17 +201,19 @@
             showEnding(step.id, noted.isNew);
         }
 
-        function windowStep(step) {
-            view = SG.interlude.open(pack, state, step.id, step.instance, null);
-            if (!view) {
-                applyOption(SG.interlude.empty(), step.id, null);
-                return;
-            }
-            winRef = { id: step.id, instance: step.instance };
-            const steps = view.lines.map(function (l) { return { s: 'say', wait: 'type', key: l.key, speaker: null, cls: 'window', words: 0 }; });
-            steps.push({ s: 'windowPage', wait: 'input' });
-            queue.push(steps);
-            setMode();
+        // The answer of the AI (or null: the hand-written fallback) opens the view; a handle is returned while the answer is awaited.
+        function windowStep(step, instant) {
+            return flowAi.take(step.id, step.instance, function (ai) {
+                if (disposed) return;
+                view = SG.interlude.open(pack, state, step.id, step.instance, ai);
+                if (!view) {
+                    applyOption(SG.interlude.empty(), step.id, null);
+                    return;
+                }
+                winRef = { id: step.id, instance: step.instance };
+                queue.push(flowAi.viewSteps(view).concat([{ s: 'windowPage', wait: 'input' }]));
+                setMode();
+            }, instant);
         }
 
         function markStep(step) {
@@ -246,8 +244,12 @@
         function exec(step, opts) {
             const instant = !!(opts && opts.instant);
             switch (step.s) {
-                case 'say':
-                    return log.type(logCore.text(step.key, step.speaker, step.cls), { cps: instant ? 0 : cps(), state: state });
+                case 'say': {
+                    const typed = typeof step.text === 'string';
+                    const entry = typed ? logCore.ai([step.text], step.speaker, step.cls) : logCore.text(step.key, step.speaker, step.cls);
+                    const h = log.type(entry, { cps: instant ? 0 : cps(), state: state });
+                    return instant ? h : session.narrator.wrap(h, typed ? { ai: step.ai, n: step.n } : { key: step.key }, state);
+                }
                 case 'refuse':
                     return refuseLine(step);
                 case 'heading': {
@@ -302,7 +304,7 @@
                     setMode();
                     return null;
                 }
-                case 'window': windowStep(step); return null;
+                case 'window': return windowStep(step, instant);
                 case 'windowPage':
                     if (view) {
                         if (view.continueOnly) {
@@ -338,11 +340,12 @@
             return out;
         }
 
-        function beginTurn(res, command, forced) {
+        // `lead` (optional) is a list of steps that play before the planned ones: the typed reply of a free-talk answer.
+        function beginTurn(res, command, forced, lead) {
             const before = state;
             const accepted = res.state !== before;
             state = res.state;
-            const steps = plan(res.events, command, SG.state.chapterId(pack, before));
+            const steps = (Array.isArray(lead) ? lead : []).concat(plan(res.events, command, SG.state.chapterId(pack, before)));
             if (accepted) {
                 const heading = steps.some(function (s) { return s.s === 'heading'; });
                 pendingSave = forced || heading ? 'forced' : 'delayed';
@@ -390,13 +393,15 @@
             page.hide();
             input.clear();
             actions.cancel();
-            log.add(logCore.command(echo), state);
+            session.narrator.stop();
+            if (echo !== null) log.add(logCore.command(echo), state);
             if (res.state !== state && command && command.verb !== 'choose') lastId = id;
             armIdle();
             beginTurn(res, command, command && command.verb === 'choose');
         }
 
         function runOffer(offer) {
+            flowInput.cancel();
             if (!canAct() || !offer || offer.enabled === false || input.writing() || !flushed(offer.id)) return;
             page.hide();
             input.write(offer.sentence).onDone(function () { if (!disposed) runCommand(offer.id, offer.sentence); });
@@ -416,7 +421,7 @@
         function chooseOption(optionId) {
             if (!view) return;
             const opt = view.options.filter(function (o) { return o.id === optionId; })[0] || null;
-            applyOption(SG.interlude.choice(view, optionId), view.window, opt ? T.p(opt.label.key) : null);
+            applyOption(SG.interlude.choice(view, optionId), view.window, opt ? (typeof opt.label.text === 'string' ? opt.label.text : T.p(opt.label.key)) : null);
         }
 
         function pick(index) {
@@ -436,68 +441,6 @@
             }
         }
 
-        function candidates(ids, byId) {
-            const list = ids.map(function (id) { return byId[id]; }).filter(Boolean);
-            if (list.length < 2) return false;
-            uiLine('saga.ui.parse.many', null, false);
-            log.candidates(list, function (offer) { runCommand(offer.id, offer.sentence); });
-            return true;
-        }
-
-        function meta(id) {
-            if (id === 'inventory') {
-                const names = state.items.map(function (i) { return T.name('item', i); });
-                if (names.length) uiLine('saga.ui.meta.carried', { items: names.join(', ') }, false);
-                else uiLine('saga.ui.chips.hands_empty', null, false);
-                actions.pulse('target');
-            } else if (id === 'journal') {
-                panels.show('journal');
-            } else if (id === 'again') {
-                const cmd = lastId ? SG.commands.find(SG.commands.list(pack, state), lastId) : null;
-                if (cmd && cmd.enabled) runCommand(cmd.id, SG.sentence.build({ pack: pack, state: state, lang: lang }, cmd));
-                else uiLine('saga.ui.parse.again_none', null, false);
-            } else {
-                session.flow.openMenu(id === 'menu' ? 'main' : id);
-            }
-        }
-
-        function noMatch(res) {
-            const m = mode();
-            if (res.why === 'long') uiLine('saga.ui.parse.too_long', null, false);
-            else if (m === 'talk') uiLine('saga.ui.parse.talk', { name: T.name('person', state.talk.person) }, true);
-            else if (m === 'beat' || m === 'window') uiLine('saga.ui.parse.choice', null, false);
-            else {
-                uiLine('saga.ui.parse.none', null, true);
-                uiLine('saga.ui.parse.hint', null, false);
-            }
-            sfx('unknown');
-            actions.pulse(m === 'explore' ? 'hint' : 'unknown');
-            input.pulse('unknown');
-        }
-
-        function submit(text) {
-            if (!alive() || typeof text !== 'string') return;
-            if (queue.busy()) queue.flush();
-            const m = mode();
-            const inWindow = m === 'window';
-            const commands = inWindow ? SG.interlude.commands(view) : SG.commands.list(pack, state);
-            const names = inWindow ? SG.interlude.names(view, lang, pack) : SG.commands.names(pack, state, lang.tables);
-            const res = SG.sentence.resolve(ctx(), text, commands, names);
-            if (res.kind === 'one' && inWindow) {
-                chooseOption(res.id.slice('choose:'.length));
-                return;
-            }
-            if (res.kind === 'one') {
-                runCommand(res.id, text);
-                return;
-            }
-            log.add(logCore.command(text), state);
-            input.clear();
-            if (res.kind === 'meta') meta(res.id);
-            else if (res.kind === 'many' && !inWindow && candidates(res.ids, offersById())) sfx('unknown');
-            else noMatch(res.kind === 'none' ? res : { why: 'parse' });
-        }
-
         function skip() {
             return queue.skip() || log.skip();
         }
@@ -520,6 +463,7 @@
                 return true;
             }
             if (k === 'Escape') {
+                flowInput.cancel();
                 if (actions.pending()) actions.cancel();
                 else if (m === 'talk' && offerSet.leave && offerSet.leave.enabled !== false) runOffer(offerSet.leave);
                 else session.flow.openMenu('main');
@@ -577,7 +521,7 @@
                 pick: function () { sfx('pick'); },
                 blocked: function () { sfx('refuse'); }
             });
-            input = SG.uiInput.create(host.main, session, { submit: submit, key: function (ev) { return session.flow.inputKey(ev); }, canFocus: function () { return session.flow.canFocus(); } });
+            input = SG.uiInput.create(host.main, session, { submit: flowInput.submit, key: function (ev) { return session.flow.inputKey(ev); }, canFocus: function () { return session.flow.canFocus(); } });
             panels = SG.uiPanels.create(host.rail, session, { run: runOffer });
             page = SG.uiPage.create(stage.el, session, { pick: pick, type: function () { input.focus(); } });
             stage.onHit(onHit);
@@ -588,6 +532,7 @@
                 pendingSave = null;
                 if (!queue.busy() && mode() !== 'ending' && !(page.isOpen())) input.focus();
                 armIdle();
+                flowAi.idle();
             });
             autosaver = SG.save.autosaver(session.store, { onResult: onSaved });
         }
@@ -630,6 +575,8 @@
                 play.el = playEl;
                 buildWidgets(host, o.assets);
                 session.audio.music.setStory(pack);
+                flowAi.begin();
+                session.narrator.begin(pack, lang.locale, lang.tables);
                 hud.mark('nosave', !session.store.available);
                 sticky = SG.scene.emptySticky();
                 started = true;
@@ -647,7 +594,7 @@
                 if (!page.isOpen()) input.focus();
                 armIdle();
             },
-            submit: submit,
+            submit: flowInput.submit,
             run: runOffer,
             pick: pick,
             key: key,
@@ -658,6 +605,8 @@
             pause: function () {
                 if (!started || disposed) return;
                 queue.pause();
+                flowInput.cancel();
+                session.narrator.stop();
                 if (idleCancel) idleCancel();
                 idleCancel = null;
             },
@@ -679,6 +628,9 @@
                 if (disposed) return;
                 if (started && !ended) autosave('now');
                 disposed = true;
+                flowAi.dispose();
+                flowInput.dispose();
+                session.narrator.stop();
                 if (idleCancel) idleCancel();
                 if (started) {
                     autosaver.cancel();
```

- [ ] **Step 11: Create the owners and the menu handlers in `flow.js`**

Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/ui/js/desktop/apps/aura-saga/flow.js b/ui/js/desktop/apps/aura-saga/flow.js
--- a/ui/js/desktop/apps/aura-saga/flow.js
+++ b/ui/js/desktop/apps/aura-saga/flow.js
@@ -3,9 +3,6 @@
     'use strict';
     const SG = root.AuraSaga = root.AuraSaga || {};
 
-    // Seams for the AI phase: declared here, never called in this phase.
-    SG.ports = { ai: null, voice: null };
-
     const PACK_FILES = ['story', 'places', 'things', 'people', 'dialogue', 'beats', 'rules', 'windows'];
     const WIDE_MIN = 1100;
     const PALETTE = ['ink', 'paper', 'accent', 'shade', 'glow'];
@@ -31,6 +28,14 @@
         let seen = null;             // the key event the command line already passed to key()
         let disposed = false;
         let writer = null;
+        let locale = '';             // the language of the story that plays, else the desktop language
+        // Made once per window, next to session.audio; the play flow and the menu reach them through the session.
+        session.aiClient = SG.aiClient.create(session);
+        session.narrator = SG.narrator.create(session);
+
+        function refreshAi() {
+            return session.aiClient.refresh(locale || session.uiLocale);
+        }
 
         // ---- root attributes --------------------------------------------------------------------
 
@@ -112,6 +117,7 @@
                     return;
                 }
                 session.chrome = r[0].table;
+                refreshAi();
                 session.T = bootT = SG.i18n.make({ chrome: r[0].table, lang: SG.i18n.lang(r[0].locale, {}, []) });
                 entries = r[1].ok ? cleanEntries(r[1].value) : null;
                 if (entries === null) {
@@ -128,6 +134,7 @@
             disposePlay();
             applyLook(null, null);
             session.T = bootT;
+            locale = '';
             session.progress = SG.save.readProgress(session.store);
             if (shelf) shelf.dispose();
             shelf = SG.uiShelf.create(rootEl, session, { open: openStory, settings: function () { openMenu('settings'); } });
@@ -145,24 +152,41 @@
 
         function loadPack(entry) {
             if (own(packs, entry.id)) return Promise.resolve(packs[entry.id]);
-            return Promise.all(PACK_FILES.map(function (f) {
+            // ai.json is not one of the eight: it may be missing or broken, and the story then plays as without the AI.
+            const files = PACK_FILES.concat(['ai']);
+            return Promise.all(files.map(function (f) {
                 return SG.net.json(SG.net.paths.pack(entry.id, f), { signal: signal });
             })).then(function (res) {
-                if (res.some(function (r) { return !r.ok; })) return null;
-                const files = {};
-                PACK_FILES.forEach(function (f, i) { files[f] = res[i].value; });
+                if (res.slice(0, PACK_FILES.length).some(function (r) { return !r.ok; })) return null;
+                const src = {};
+                PACK_FILES.forEach(function (f, i) { src[f] = res[i].value; });
+                const stub = {};
+                Object.keys(src.people || {}).forEach(function (id) {
+                    const ref = src.people[id] && src.people[id].ai;
+                    if (typeof ref === 'string') stub[ref] = {};
+                });
+                const extra = res[PACK_FILES.length];
                 const persons = {};
-                Object.keys(files.people || {}).forEach(function (id) {
-                    const ref = files.people[id] && files.people[id].ai;
-                    if (typeof ref === 'string') persons[ref] = {};
+                Object.keys(stub).forEach(function (ref) {
+                    const p = extra.ok && SG.util.isObj(extra.value) && SG.util.isObj(extra.value.persons) && own(extra.value.persons, ref) ? extra.value.persons[ref] : null;
+                    persons[ref] = SG.util.isObj(p) ? { topics: p.topics, talkBundles: p.talkBundles } : {};
                 });
-                files.ai = { persons: persons };
-                try {
-                    packs[entry.id] = SG.pack.build(files);
-                } catch (err) {
-                    return null;
+                // A damaged ai.json (the schema refuses it) leaves the stub: free talk is off, the story plays.
+                // The window ids of ai.json stay as empty entries: without them no window is asked for (flow-ai).
+                const windows = {};
+                if (extra.ok && SG.util.isObj(extra.value) && SG.util.isObj(extra.value.windows)) {
+                    Object.keys(extra.value.windows).forEach(function (id) { windows[id] = {}; });
                 }
-                return packs[entry.id];
+                const tries = [{ persons: persons, windows: windows }, { persons: stub }];
+                for (let i = 0; i < tries.length; i += 1) {
+                    try {
+                        packs[entry.id] = SG.pack.build(Object.assign({}, src, { ai: tries[i] }));
+                        return packs[entry.id];
+                    } catch (err) {
+                        // try the next form
+                    }
+                }
+                return null;
             });
         }
 
@@ -213,6 +237,8 @@
             const look = SG.scene.look(pack);
             applyLook(entry.id, look);
             applyMotion();
+            locale = lang.locale;
+            refreshAi();
             play = SG.flowPlay.create(session);
             show('play', null);
             play.start(pack, lang, { seed: newSeed(), resume: resume, assets: { art: Array.isArray(entry.art) ? entry.art : [], atlas: entry.atlas === true } });
@@ -253,6 +279,7 @@
             session.audio.setVolumes(session.settings);
             applyMotion();
             writer.set(patch);
+            if (patch && patch.narrator === false) session.narrator.stop();
         }
 
         function menuHandlers() {
@@ -280,7 +307,11 @@
                 },
                 settings: function () { return session.settings; },
                 setSetting: applySettings,
-                help: function () { return [1, 2, 3].map(function (n) { return session.T.p('help.' + n); }); }
+                help: function () { return (session.aiClient.usable() ? [1, 2, 3, 4] : [1, 2, 3]).map(function (n) { return session.T.p('help.' + n); }); },
+                ai: function () { return session.aiClient.state(); },
+                models: function () { return session.aiClient.models(); },
+                setModel: function (choice) { return session.aiClient.setModel(choice); },
+                refresh: refreshAi
             };
         }
 
@@ -297,6 +328,11 @@
                 if (session.audio) session.audio.sfx('menu_open');
             }
             menu.open(inPlay ? page : 'settings', { from: inPlay ? 'play' : 'shelf' });
+            // The answer may change what the settings page shows: the open page is built again when it settles.
+            const open = menu;
+            refreshAi().then(function () {
+                if (menu === open && !disposed) menu.rebuild();
+            });
         }
 
         function closeMenuNow() {
@@ -389,6 +425,8 @@
                 closeMenuNow();
                 if (shelf) shelf.dispose();
                 shelf = null;
+                session.narrator.dispose();
+                session.aiClient.dispose();
             }
         };
 
```

- [ ] **Step 12: Run the AI suite and the flow suite of phase 2**

Run: `node scripts/test-aura-saga-ai.mjs`

Expected: exit code 0 and 22 lines that start with `PASS`.

Run: `node scripts/test-aura-saga-flow.mjs`

Expected: exit code 0 and 10 lines that start with `PASS`.

- [ ] **Step 13: Check the line budget of `flow-play.js`**

Run: `test "$(wc -l < ui/js/desktop/apps/aura-saga/flow-play.js)" -le 660`

Expected: exit code 0. The command prints nothing.

- [ ] **Step 14: Run the whole AuraSaga chain and the Go guards**

Run: `npm run test:aura-saga`

Expected: exit code 0 and 344 lines that start with `PASS`.

Run: `go test ./ui -run "(?i)(AuraSaga)" -count=1`

Expected: exit code 0. The output ends with a line that starts with `ok` and names `aurago/ui`.

- [ ] **Step 15: Commit**

Run the graph check of section 0 first. `git diff --cached --name-only` must list only files of this task.

```bash
git add scripts/test-aura-saga-ui.mjs scripts/test-aura-saga-ai.mjs ui/js/desktop/apps/aura-saga/flow-queue.js ui/js/desktop/apps/aura-saga/flow-ai.js ui/js/desktop/apps/aura-saga/flow-input.js ui/js/desktop/apps/aura-saga/flow-play.js ui/js/desktop/apps/aura-saga/flow.js ui/js/desktop/apps/aura-saga/ui-input.js ui/js/desktop/apps/aura-saga/ui-log.js ui/css/desktop-app-aura-saga.css
git diff --cached --name-only
git commit -m "feat(aura-saga): AI windows, free talk, intent fallback and narrator in the play flow" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- scripts/test-aura-saga-ui.mjs scripts/test-aura-saga-ai.mjs ui/js/desktop/apps/aura-saga/flow-queue.js ui/js/desktop/apps/aura-saga/flow-ai.js ui/js/desktop/apps/aura-saga/flow-input.js ui/js/desktop/apps/aura-saga/flow-play.js ui/js/desktop/apps/aura-saga/flow.js ui/js/desktop/apps/aura-saga/ui-input.js ui/js/desktop/apps/aura-saga/ui-log.js ui/css/desktop-app-aura-saga.css
```
