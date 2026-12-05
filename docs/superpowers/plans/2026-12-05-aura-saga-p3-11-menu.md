### Task 11: Menu: three settings rows, the model page, the styles

The settings page of the in-game menu gets the volume of the narrator and three rows: "AI storyteller", "Narrator voice" and "AI model".

- The two switches are the player's own settings and can only narrow what the server allows. When the server does not offer a feature, the row is drawn disabled with a line that says why (switched off in AuraGo's settings, no model, budget used up, used up for today, no voice set up, the voice does not speak this language, the server did not answer, the AI rests after failures). A disabled row changes nothing.
- The model row shows the model that answers and opens the model page on Enter. The page lists AuraGo's main model and the models of the configured providers, marks the current one, and saves a choice. Only an administrator gets the list; in read-only mode the entries are shown but cannot be chosen.
- The menu owns no network code. It calls its handler object: `cb.ai()` for the state, `cb.models()`, `cb.setModel(choice)` and `cb.refresh()`. Task 12 wires the real handlers; the suite passes fake ones. An answer that arrives after the page was left, or the menu was closed, does nothing. Names of providers and models are data from the server and are shown with `textContent` only.

The style sheet gets the looks of a disabled row, the reason line, the model page, and the waiting mark of the command line: a small quill drawn with gradients, shown while `div.sg-cmd` carries `data-sg-busy`. The sheet has no `@keyframes` on purpose (a Go guard refuses them). Contract: section 8.

**Files:**
- Test: `scripts/test-aura-saga-ui.mjs`
- Modify: `ui/js/desktop/apps/aura-saga/ui-menu.js`
- Modify: `ui/css/desktop-app-aura-saga.css`

- [ ] **Step 1: Write the failing checks**

Four checks: the rows and their order; a row with a reason; the model page with its list, the marked entry, a save and a failed save; read-only and non-administrator. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/scripts/test-aura-saga-ui.mjs b/scripts/test-aura-saga-ui.mjs
--- a/scripts/test-aura-saga-ui.mjs
+++ b/scripts/test-aura-saga-ui.mjs
@@ -1,9 +1,9 @@
 // AuraSaga ui suite: ui-log, ui-input, ui-actions, ui-hud, ui-panels and ui-page against the fake browser.
 import assert from 'node:assert/strict';
-import { check, summary, readPackFiles, probeLang } from './aura-saga-test-kit.mjs';
+import { check, summary, readPackFiles, readJson, probeLang } from './aura-saga-test-kit.mjs';
 import { loadApp } from './aura-saga-dom-kit.mjs';
 
-const NEED = ['kit', 'stage-paint', 'ui-log', 'ui-input', 'ui-actions', 'ui-hud', 'ui-panels', 'ui-page'];
+const NEED = ['kit', 'stage-paint', 'ui-log', 'ui-input', 'ui-actions', 'ui-hud', 'ui-panels', 'ui-page', 'ui-menu'];
 const plain = (v) => JSON.parse(JSON.stringify(v));
 const DIR = 'ui/3d/aura-saga/v1/probe';
 
@@ -524,4 +524,184 @@ await check('page numbers and keys pick', () => {
     page.dispose();
 });
 
+// ---- menu: the AI rows of the settings page and the model page (part C5) ----------------------------------------
+const EN = readJson('ui/lang/aura-saga/en.json');
+const SETTINGS = { music: 0.6, ambience: 0.7, sfx: 0.8, voice: 0.8, muted: false, textSpeed: 'normal', motion: 'system', ai: true, narrator: false };
+const DOC = {
+    choice: { provider: '', model: '' }, default: { provider: 'openrouter', model: 'main-model' }, fallback: false,
+    providers: [{ id: 'openrouter', name: 'OpenRouter', model: 'x', models: ['x', 'y'] }]
+};
+const aiState = (over) => Object.assign({
+    ai: { available: true, reason: '', model: 'main-model', fallback: false },
+    narrator: { available: true, reason: '', local: true }, admin: true, readonly: false
+}, over || {});
+
+function menuSetup(stateOver, handlers) {
+    const ctx = setup();
+    const chrome = {};
+    Object.keys(EN).forEach((k) => { chrome[k] = EN[k]; });
+    const T = ctx.SG.i18n.make({ chrome, lang: ctx.lang, pack: ctx.pack });
+    const session = Object.assign({}, ctx.session, { T });
+    const calls = { patches: [], models: 0, set: [], refresh: 0 };
+    const cb = Object.assign({
+        close() {}, settings: () => SETTINGS, setSetting: (patch) => { calls.patches.push(patch); },
+        ai: () => (stateOver === null ? null : aiState(stateOver))
+    }, handlers || {});
+    if (stateOver === null) delete cb.ai;
+    const menu = ctx.SG.uiMenu.create(ctx.host, session, cb);
+    return Object.assign(ctx, { menu, calls, cb, T });
+}
+const rowOf = (c, key) => c.env.byData(c.menu.el, 'set', key);
+const entries = (c) => c.env.findAll(c.menu.el, 'sg-model-entry');
+const msgOf = (c) => c.env.text(c.env.find(c.menu.el, 'sg-menu-msg'));
+const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };
+
+await check('menu settings: voice and AI rows, reasons, model row', () => {
+    const c = menuSetup({ ai: { available: false, reason: 'budget', model: 'main-model', fallback: false } });
+    c.menu.open('settings', { from: 'play' });
+    const keys = c.env.findAll(c.menu.el, 'sg-set-row').map((n) => n.getAttribute('data-sg-set'));
+    assert.deepEqual(keys, ['music', 'ambience', 'sfx', 'voice', 'muted', 'textSpeed', 'motion', 'ai', 'narrator', 'model']);
+    assert.equal(c.env.text(c.env.find(rowOf(c, 'voice'), 'sg-set-label')), EN['saga.ui.set.voice']);
+    const ai = rowOf(c, 'ai');
+    assert.ok(ai.classList.contains('sg-set-row--off'));
+    assert.equal(ai.getAttribute('aria-disabled'), 'true');
+    assert.equal(c.env.text(c.env.find(ai, 'sg-set-why')), EN['saga.ui.set.why.budget']);
+    assert.equal(c.env.text(c.env.find(ai, 'sg-set-value')), EN['saga.ui.set.off']);
+    assert.ok(c.env.find(ai, 'sg-set-inc').hasAttribute('disabled') && c.env.find(ai, 'sg-set-dec').hasAttribute('disabled'));
+    c.env.click(c.env.find(ai, 'sg-set-inc'));
+    for (let i = 0; i < 7; i += 1) c.menu.move(1);
+    c.menu.adjust(1);
+    c.menu.activate();
+    assert.deepEqual(plain(c.calls.patches), [], 'a row with a reason never changes the setting');
+    const narrator = rowOf(c, 'narrator');
+    assert.ok(!narrator.classList.contains('sg-set-row--off') && !narrator.getAttribute('aria-disabled'));
+    c.env.click(c.env.find(narrator, 'sg-set-inc'));
+    assert.deepEqual(plain(c.calls.patches), [{ narrator: true }]);
+    // the row that acts on Enter: no buttons, the name of the model, and it opens the model page
+    const model = rowOf(c, 'model');
+    assert.ok(model.classList.contains('sg-set-row--enter'));
+    assert.equal(c.env.findAll(model, 'sg-set-inc').length + c.env.findAll(model, 'sg-set-dec').length, 0);
+    assert.equal(c.env.text(c.env.find(model, 'sg-set-value')), 'main-model');
+    assert.equal(c.env.findAll(model, 'sg-set-why').length, 0);
+    c.menu.open('settings', { from: 'play', at: 9 });
+    c.menu.activate();
+    assert.equal(c.menu.page(), 'model', 'Enter on the model row opens the model page');
+    c.menu.back();
+    assert.equal(c.menu.page(), 'settings', 'Back returns to the settings');
+    c.menu.dispose();
+});
+
+await check('menu settings: fallback line, main model, reasons by state, no AI client', () => {
+    const c = menuSetup({
+        ai: { available: true, reason: '', model: 'gone', fallback: true },
+        narrator: { available: false, reason: 'language', local: false }
+    });
+    c.menu.open('settings', { from: 'play' });
+    const model = rowOf(c, 'model');
+    assert.equal(c.env.text(c.env.find(model, 'sg-set-value')), EN['saga.ui.set.model_main']);
+    assert.equal(c.env.text(c.env.find(model, 'sg-set-why')), EN['saga.ui.model.fallback']);
+    assert.ok(!model.classList.contains('sg-set-row--off'), 'the model row is never off');
+    assert.equal(c.env.text(c.env.find(rowOf(c, 'narrator'), 'sg-set-why')), EN['saga.ui.set.why.language']);
+    assert.ok(!rowOf(c, 'ai').classList.contains('sg-set-row--off'));
+    c.menu.dispose();
+    const old = menuSetup(null);
+    old.menu.open('settings', { from: 'play' });
+    ['ai', 'narrator'].forEach((k) => {
+        assert.ok(rowOf(old, k).classList.contains('sg-set-row--off'));
+        assert.equal(old.env.text(old.env.find(rowOf(old, k), 'sg-set-why')), EN['saga.ui.set.why.offline']);
+    });
+    old.menu.dispose();
+});
+
+await check('menu model page: list, current mark, save, failure, stale answers', async () => {
+    const list = deferred();
+    const saved = deferred();
+    const seen = { models: 0, set: [], refresh: 0 };
+    let doc = DOC;
+    const c = menuSetup({}, {
+        models: () => { seen.models += 1; return list.promise; },
+        setModel: (choice) => { seen.set.push(choice); return saved.promise; },
+        refresh: () => { seen.refresh += 1; return Promise.resolve(aiState()); }
+    });
+    c.menu.open('model', { from: 'play' });
+    assert.equal(c.env.text(c.env.find(c.menu.el, 'sg-menu-title')), EN['saga.ui.menu.model']);
+    assert.equal(c.env.text(c.env.find(c.menu.el, 'sg-model-now')), 'main-model', 'the name from the state shows at once');
+    assert.equal(entries(c).length, 0);
+    assert.equal(seen.models, 1);
+    list.resolve({ ok: true, value: doc });
+    await c.env.settle();
+    assert.equal(seen.models, 1, 'the list is asked once');
+    assert.equal(entries(c).length, 3, 'the main model and two models of one provider');
+    const main = c.env.byData(c.menu.el, 'choice', 'main');
+    assert.ok(main.classList.contains('sg-model-entry--current') && main.getAttribute('aria-current') === 'true');
+    assert.equal(c.env.text(c.env.find(main, 'sg-model-name')), EN['saga.ui.set.model_main']);
+    const x = entries(c)[1];
+    assert.equal(x.getAttribute('data-sg-provider'), 'openrouter');
+    assert.equal(x.getAttribute('data-sg-model'), 'x');
+    assert.equal(c.env.text(c.env.find(x, 'sg-model-name')), 'x');
+    assert.equal(c.env.text(c.env.find(x, 'sg-model-provider')), 'OpenRouter');
+    c.menu.move(1);
+    c.menu.activate();
+    assert.deepEqual(JSON.parse(JSON.stringify(seen.set)), [{ provider: 'openrouter', model: 'x' }]);
+    doc = Object.assign({}, DOC, { choice: { provider: 'openrouter', model: 'x' } });
+    saved.resolve({ ok: true, value: doc });
+    await c.env.settle();
+    assert.equal(msgOf(c), EN['saga.ui.model.saved']);
+    assert.equal(seen.refresh, 1, 'the state is refreshed after saving');
+    assert.ok(entries(c)[1].classList.contains('sg-model-entry--current'), 'the saved model is marked');
+    assert.equal(c.env.text(c.env.find(c.menu.el, 'sg-model-now')), 'x');
+    // a failed save shows the failed line and keeps the mark
+    const bad = menuSetup({}, { models: () => Promise.resolve({ ok: true, value: DOC }), setModel: () => Promise.resolve({ ok: false, code: 'model_unavailable' }) });
+    bad.menu.open('model', { from: 'play' });
+    await bad.env.settle();
+    bad.menu.move(2);
+    bad.menu.activate();
+    await bad.env.settle();
+    assert.equal(msgOf(bad), EN['saga.ui.model.failed']);
+    assert.ok(bad.env.byData(bad.menu.el, 'choice', 'main').classList.contains('sg-model-entry--current'));
+    // an answer that arrives after the page was left does nothing
+    const late = deferred();
+    const gone = menuSetup({}, { models: () => late.promise });
+    gone.menu.open('model', { from: 'play' });
+    gone.menu.back();
+    late.resolve({ ok: true, value: DOC });
+    await gone.env.settle();
+    assert.equal(gone.menu.page(), 'settings');
+    assert.equal(entries(gone).length, 0);
+    const closed = deferred();
+    const shut = menuSetup({}, { models: () => closed.promise });
+    shut.menu.open('model', { from: 'play' });
+    shut.menu.dispose();
+    closed.resolve({ ok: true, value: DOC });
+    await shut.env.settle();
+    assert.equal(shut.menu.isOpen(), false);
+    [c, bad, gone, shut].forEach((m) => m.menu.dispose());
+});
+
+await check('menu model page: read-only and non-administrator', async () => {
+    let asked = 0;
+    const ro = menuSetup({ readonly: true }, {
+        models: () => Promise.resolve({ ok: true, value: DOC }),
+        setModel: () => { asked += 1; return Promise.resolve({ ok: true, value: DOC }); }
+    });
+    ro.menu.open('model', { from: 'play' });
+    await ro.env.settle();
+    assert.equal(entries(ro).length, 3);
+    assert.ok(entries(ro).every((e) => e.getAttribute('aria-disabled') === 'true' && e.classList.contains('sg-model-entry--off')));
+    assert.ok(ro.env.findAll(ro.menu.el, 'sg-model-note').some((n) => ro.env.text(n) === EN['saga.ui.model.readonly']));
+    ro.menu.move(1);
+    ro.menu.activate();
+    await ro.env.settle();
+    assert.equal(asked, 0, 'read-only never saves');
+    let listed = 0;
+    const user = menuSetup({ admin: false }, { models: () => { listed += 1; return Promise.resolve({ ok: true, value: DOC }); } });
+    user.menu.open('model', { from: 'play' });
+    await user.env.settle();
+    assert.equal(listed, 0, 'no list is asked for without administrator rights');
+    assert.equal(entries(user).length, 0);
+    assert.ok(user.env.findAll(user.menu.el, 'sg-model-note').some((n) => user.env.text(n) === EN['saga.ui.model.admin']));
+    ro.menu.dispose();
+    user.menu.dispose();
+});
+
 summary();
```

- [ ] **Step 2: Run the suite and see it fail**

Run: `node scripts/test-aura-saga-ui.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL menu settings: voice and AI rows, reasons, model row`

- [ ] **Step 3: Add the rows and the model page to `ui-menu.js`**

The module is not in the graph index. Text search: `SG.uiMenu.create` is called by `flow.js` and by the suites; the existing members keep their behaviour and `rebuild` is new. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/ui/js/desktop/apps/aura-saga/ui-menu.js b/ui/js/desktop/apps/aura-saga/ui-menu.js
--- a/ui/js/desktop/apps/aura-saga/ui-menu.js
+++ b/ui/js/desktop/apps/aura-saga/ui-menu.js
@@ -7,7 +7,11 @@
     const VOLUME_STEP = 0.1;
     const SPEEDS = ['slow', 'normal', 'fast', 'instant'];
     const MOTIONS = ['system', 'full', 'reduced'];
-    const VOLUMES = ['music', 'ambience', 'sfx'];
+    const VOLUMES = ['music', 'ambience', 'sfx', 'voice'];
+    const WHY = ['disabled', 'no_model', 'budget', 'daily_limit', 'offline', 'paused', 'not_configured', 'language'];
+    const MAX_PROVIDERS = 32;
+    const MAX_MODELS = 64;
+    const NAME_MAX = 120;
     const FAIL_KEYS = { quota: 'save.quota', off: 'save.off', size: 'save.failed', slot: 'save.failed' };
 
     function stepOf(list, value, d) {
@@ -16,7 +20,8 @@
     }
 
     // handlers: close(), resume(), slots() -> [slotInfo of auto, 1, 2, 3], save(slot) -> { ok, reason },
-    //   load(slot), restart(), shelf(), settings() -> settings, setSetting(patch), help() -> [keys]
+    //   load(slot), restart(), shelf(), settings() -> settings, setSetting(patch), help() -> [keys],
+    //   ai() -> state of the AI client, models() / setModel({ provider, model }) / refresh() -> promises
     function create(parent, session, handlers) {
         const kit = SG.kit;
         const T = session.T;
@@ -34,6 +39,11 @@
         let armedItem = null;
         let focused = null;
         let cancelArm = null;
+        let modelAt = 0;
+        let modelDoc = null;
+        let modelAsked = false;
+        let modelToken = 0;
+        let saving = false;
 
         function disarm() {
             if (cancelArm) cancelArm();
@@ -153,20 +163,53 @@
             });
         }
 
-        function settingRow(host, key, label, valueText, change) {
-            const row = kit.el('div', 'sg-set-row');
+        // opts.why: a text, draws the row disabled (change is never called). opts.enter: no buttons, Enter or a click acts.
+        // opts.note: a line below an active row. Returns the index of the row among the items.
+        function settingRow(host, key, label, valueText, change, opts) {
+            const o = opts || {};
+            const off = typeof o.why === 'string' && o.why !== '';
+            const row = kit.el('div', 'sg-set-row' + (off ? ' sg-set-row--off' : '') + (o.enter ? ' sg-set-row--enter' : ''));
             kit.attr(row, 'data-sg-set', key);
             row.appendChild(kit.el('span', 'sg-set-label', label));
-            const dec = kit.el('button', 'sg-set-dec', String.fromCodePoint(0x2212));
-            const val = kit.el('span', 'sg-set-value', valueText);
-            const inc = kit.el('button', 'sg-set-inc', '+');
-            row.appendChild(dec);
-            row.appendChild(val);
-            row.appendChild(inc);
+            let dec = null;
+            let inc = null;
+            if (!o.enter) {
+                dec = kit.el('button', 'sg-set-dec', String.fromCodePoint(0x2212));
+                row.appendChild(dec);
+            }
+            row.appendChild(kit.el('span', 'sg-set-value', valueText));
+            if (!o.enter) {
+                inc = kit.el('button', 'sg-set-inc', '+');
+                row.appendChild(inc);
+            }
+            const line = off ? o.why : (typeof o.note === 'string' ? o.note : '');
+            if (line) row.appendChild(kit.el('span', 'sg-set-why', line));
             host.appendChild(row);
             const index = items.length;
-            const item = { node: row, label: null, again: null, adjust: change, dec: dec, act: function () { change(1); } };
-            items.push(item);
+            if (off) {
+                kit.attr(row, 'aria-disabled', 'true');
+                kit.attr(row, 'tabindex', '0');
+                [dec, inc].forEach(function (b) {
+                    if (!b) return;
+                    kit.attr(b, 'type', 'button');
+                    kit.attr(b, 'disabled', true);
+                    kit.attr(b, 'aria-disabled', 'true');
+                });
+                items.push({ node: row, label: null, again: null, adjust: null, act: function () {} });
+                return index;
+            }
+            if (o.enter) {
+                kit.attr(row, 'role', 'button');
+                kit.attr(row, 'tabindex', '0');
+                const entry = { node: row, label: null, again: null, adjust: null, act: change };
+                items.push(entry);
+                kit.on(row, 'click', function () {
+                    at = index;
+                    press(entry);
+                }, session.signal);
+                return index;
+            }
+            items.push({ node: row, label: null, again: null, adjust: change, dec: dec, act: function () { change(1); } });
             [[dec, -1], [inc, 1]].forEach(function (pair) {
                 kit.attr(pair[0], 'type', 'button');
                 kit.on(pair[0], 'click', function () {
@@ -174,6 +217,7 @@
                     change(pair[1]);
                 }, session.signal);
             });
+            return index;
         }
 
         function settingsPage() {
@@ -199,6 +243,140 @@
             settingRow(box, 'motion', T.t('set.motion'), T.t('set.motion_' + s.motion), function (d) {
                 apply({ motion: stepOf(MOTIONS, s.motion, d) });
             });
+            // The AI rows follow the state of the AI client; without one (an old caller) they are drawn off: offline.
+            const st = aiState();
+            [['ai', 'ai'], ['narrator', 'narrator']].forEach(function (pair) {
+                const reason = offReason(st, pair[0]);
+                settingRow(box, pair[0], T.t('set.' + pair[0]), s[pair[1]] && !reason ? T.t('set.on') : T.t('set.off'), function () {
+                    const patch = {};
+                    patch[pair[1]] = !s[pair[1]];
+                    apply(patch);
+                }, reason ? { why: T.t('set.why.' + reason) } : null);
+            });
+            const fallback = !!(st && st.ai && st.ai.fallback);
+            modelAt = settingRow(box, 'model', T.t('set.model'), modelName(st && st.ai ? st.ai.model : '', fallback), function () {
+                menu.open('model', { from: origin });
+            }, { enter: true, note: fallback ? T.t('model.fallback') : '' });
+        }
+
+        function aiState() {
+            const st = typeof cb.ai === 'function' ? cb.ai() : null;
+            return st && typeof st === 'object' ? st : null;
+        }
+
+        function offReason(st, side) {
+            const part = st && st[side];
+            if (part && part.available) return '';
+            return part && WHY.indexOf(part.reason) >= 0 ? part.reason : 'offline';
+        }
+
+        // The name of a model comes from the server: a string, cut, shown with textContent only.
+        function modelName(name, mainAnswers) {
+            if (mainAnswers || typeof name !== 'string' || name === '') return T.t('set.model_main');
+            return name.slice(0, NAME_MAX);
+        }
+
+        function whenDone(p, fn, allowSync) {
+            if (p && typeof p.then === 'function') p.then(fn, function () { fn(null); });
+            else if (allowSync) fn(p);
+        }
+
+        function modelOpen(token) {
+            return opened && current === 'model' && token === modelToken;
+        }
+
+        function rebuildModel(pick) {
+            menu.open('model', { keepMsg: true, keepDoc: true, pick: !!pick, at: at });
+        }
+
+        function modelEntry(box, spec, locked, token) {
+            const b = kit.el('button', 'sg-model-entry' + (spec.current ? ' sg-model-entry--current' : '') + (locked ? ' sg-model-entry--off' : ''));
+            kit.attr(b, 'data-sg-choice', spec.id);
+            if (spec.choice.provider) {
+                kit.attr(b, 'data-sg-provider', spec.choice.provider);
+                kit.attr(b, 'data-sg-model', spec.choice.model);
+            }
+            if (spec.current) kit.attr(b, 'aria-current', 'true');
+            if (locked) kit.attr(b, 'aria-disabled', 'true');
+            b.appendChild(kit.el('span', 'sg-model-name', spec.name));
+            if (spec.provider) b.appendChild(kit.el('span', 'sg-model-provider', spec.provider));
+            const item = addItem(box, b, {
+                act: function () {
+                    if (locked || saving) return;
+                    saving = true;
+                    whenDone(typeof cb.setModel === 'function' ? cb.setModel(spec.choice) : null, function (res) {
+                        saving = false;
+                        if (!modelOpen(token)) return;
+                        const ok = !!(res && res.ok);
+                        msg = T.t(ok ? 'model.saved' : 'model.failed');
+                        if (ok && res.value && typeof res.value === 'object') modelDoc = res.value;
+                        rebuildModel();
+                        if (typeof cb.refresh === 'function') {
+                            whenDone(cb.refresh(), function () { if (modelOpen(token)) rebuildModel(); }, false);
+                        }
+                    }, true);
+                }
+            });
+            return item;
+        }
+
+        function modelPage(data) {
+            if (!data.keepDoc) {
+                modelDoc = null;
+                modelAsked = false;
+                saving = false;
+                modelToken += 1;
+            }
+            const token = modelToken;
+            const st = aiState();
+            const admin = !!(st && st.admin);
+            const readonly = !!(st && st.readonly);
+            const doc = modelDoc;
+            const choice = doc && doc.choice && typeof doc.choice === 'object' ? doc.choice : null;
+            const mainChosen = !choice || !choice.provider;
+            const fallbackNow = doc ? !!doc.fallback : !!(st && st.ai && st.ai.fallback);
+            const showMain = fallbackNow || (doc ? mainChosen : false);
+            const raw = doc ? (choice ? choice.model : '') : (st && st.ai ? st.ai.model : '');
+            card.appendChild(kit.el('p', 'sg-model-now', modelName(raw, showMain)));
+            if (fallbackNow) card.appendChild(kit.el('p', 'sg-model-note', T.t('model.fallback')));
+            if (!admin) {
+                card.appendChild(kit.el('p', 'sg-model-note', T.t('model.admin')));
+                return;
+            }
+            if (readonly) card.appendChild(kit.el('p', 'sg-model-note', T.t('model.readonly')));
+            if (!doc) {
+                if (modelAsked) return;
+                modelAsked = true;
+                whenDone(typeof cb.models === 'function' ? cb.models() : null, function (res) {
+                    if (!modelOpen(token)) return;
+                    if (res && res.ok && res.value && typeof res.value === 'object') modelDoc = res.value;
+                    else msg = T.t('model.failed');
+                    rebuildModel(true);
+                }, false);
+                return;
+            }
+            const box = kit.el('div', 'sg-models');
+            kit.attr(box, 'role', 'group');
+            card.appendChild(box);
+            const main = doc.default && typeof doc.default.model === 'string' ? doc.default.model.slice(0, NAME_MAX) : '';
+            const entries = [{ id: 'main', name: T.t('set.model_main'), provider: main, choice: { provider: '', model: '' }, current: mainChosen }];
+            (Array.isArray(doc.providers) ? doc.providers : []).slice(0, MAX_PROVIDERS).forEach(function (p, pi) {
+                if (!p || typeof p.id !== 'string' || p.id === '') return;
+                const models = (Array.isArray(p.models) && p.models.length ? p.models : [p.model]).filter(function (m) { return typeof m === 'string' && m !== ''; });
+                const label = typeof p.name === 'string' && p.name !== '' ? p.name.slice(0, NAME_MAX) : p.id.slice(0, NAME_MAX);
+                models.slice(0, MAX_MODELS).forEach(function (m, mi) {
+                    entries.push({
+                        id: pi + '-' + mi, name: m.slice(0, NAME_MAX), provider: label, choice: { provider: p.id, model: m },
+                        current: !mainChosen && choice.provider === p.id && choice.model === m
+                    });
+                });
+            });
+            let start = -1;
+            entries.forEach(function (spec) {
+                const item = modelEntry(box, spec, readonly, token);
+                if (spec.current && start < 0) start = items.indexOf(item);
+            });
+            if (data.pick && start >= 0) at = start;
         }
 
         function helpPage() {
@@ -206,7 +384,7 @@
             keys.forEach(function (text) { card.appendChild(kit.el('p', 'sg-menu-line', text)); });
         }
 
-        const TITLES = { main: 'menu.title', save: 'menu.save', load: 'menu.load', settings: 'set.title', help: 'menu.help' };
+        const TITLES = { main: 'menu.title', save: 'menu.save', load: 'menu.load', settings: 'set.title', help: 'menu.help', model: 'menu.model' };
 
         function build(page, data) {
             disarm();
@@ -223,6 +401,7 @@
             if (page === 'main') mainPage();
             else if (page === 'save' || page === 'load') slotsPage(page);
             else if (page === 'settings') settingsPage();
+            else if (page === 'model') modelPage(data || {});
             else helpPage();
             if (page !== 'main') menuButton(card, T.t('menu.back'), { act: function () { menu.back(); } });
         }
@@ -285,9 +464,16 @@
             },
             back: function () {
                 if (!opened) return;
-                if (current === 'main' || origin === 'shelf') cb.close();
+                if (current === 'model') menu.open('settings', { from: origin, at: modelAt });
+                else if (current === 'main' || origin === 'shelf') cb.close();
                 else menu.open('main', { from: origin });
             },
+            // Builds the open settings or model page again (a refresh answer arrived), keeping the message and the cursor.
+            rebuild: function () {
+                if (!opened) return;
+                if (current === 'settings') menu.open('settings', { keepMsg: true, at: at });
+                else if (current === 'model') menu.open('model', { keepMsg: true, keepDoc: true, at: at });
+            },
             dispose: function () {
                 menu.close();
             }
```

- [ ] **Step 4: Run the suite**

Run: `node scripts/test-aura-saga-ui.mjs`

Expected: exit code 0 and 14 lines that start with `PASS`.

- [ ] **Step 5: Add the styles**

Every selector stays under `.sg-app` and every colour comes from the variables of the sheet. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/ui/css/desktop-app-aura-saga.css b/ui/css/desktop-app-aura-saga.css
--- a/ui/css/desktop-app-aura-saga.css
+++ b/ui/css/desktop-app-aura-saga.css
@@ -687,6 +687,40 @@
 .sg-app .sg-set-dec[aria-disabled=true], .sg-app .sg-set-inc[aria-disabled=true] { opacity: .4; border-style: dashed; cursor: not-allowed; }
 .sg-app .sg-set-dec:hover:not([aria-disabled=true]), .sg-app .sg-set-inc:hover:not([aria-disabled=true]) { background: var(--sg-tint); border-color: var(--sg-accent-ink); }
 
+/* ---- settings rows that are off or act on Enter, the model page, the busy quill ----------------- */
+.sg-app .sg-set-why { grid-column: 1 / -1; margin-top: -2px; font-size: .84em; font-style: italic; letter-spacing: 0; color: var(--sg-ink-soft); }
+.sg-app .sg-set-row--off { cursor: not-allowed; }
+.sg-app .sg-set-row--off .sg-set-label, .sg-app .sg-set-row--off .sg-set-value { color: var(--sg-ink-soft); }
+.sg-app .sg-set-row--enter { grid-template-columns: minmax(0, 1fr) auto; border-left: 3px solid transparent; cursor: pointer; }
+.sg-app .sg-set-row--enter .sg-set-value::after { content: " \203a"; font-style: normal; color: var(--sg-accent-ink); }
+.sg-app .sg-set-row--enter:hover, .sg-app .sg-set-row--enter:focus-visible { background: var(--sg-tint); border-left-color: var(--sg-accent-ink); }
+.sg-app .sg-set-row--off:focus-visible { outline: 1px dotted var(--sg-focus); outline-offset: -2px; }
+.sg-app .sg-model-now { margin: 0 0 8px; text-align: center; font-size: 1.1em; font-style: italic; overflow-wrap: anywhere; }
+.sg-app .sg-model-note { margin: 0 0 8px; text-align: center; font-size: .88em; font-style: italic; color: var(--sg-ink-soft); }
+.sg-app .sg-models { display: flex; flex-direction: column; margin-top: 6px; }
+.sg-app .sg-model-entry {
+    display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: baseline; column-gap: 12px; width: 100%; min-height: 44px; padding: 7px 10px;
+    text-align: left; background: transparent; border: 0; border-bottom: 1px dotted var(--sg-ink-soft); border-left: 3px solid transparent; border-radius: 0; color: var(--sg-ink);
+}
+.sg-app .sg-model-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
+.sg-app .sg-model-provider { max-width: 14em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--sg-ink-soft); font-size: .86em; font-style: italic; }
+.sg-app .sg-model-entry:hover:not([aria-disabled=true]), .sg-app .sg-model-entry:focus-visible { background: var(--sg-tint); border-left-color: var(--sg-accent-ink); }
+.sg-app .sg-model-entry:active:not([aria-disabled=true]) { background: color-mix(in srgb, var(--sg-accent) 22%, var(--sg-paper)); }
+.sg-app .sg-model-entry--current { border-left-color: var(--sg-accent); font-weight: 600; }
+.sg-app .sg-model-entry--current .sg-model-name::before { content: "\2022  "; color: var(--sg-accent-ink); }
+.sg-app .sg-model-entry--off { color: var(--sg-ink-soft); cursor: not-allowed; }
+
+/* Busy mark: a small quill in the command line while a model answers (data-sg-busy is set by ui-input). Drawn with gradients only. Still: the sheet guard refuses @keyframes. */
+.sg-app .sg-cmd[data-sg-busy] { position: relative; }
+.sg-app .sg-cmd[data-sg-busy]::after {
+    content: ""; position: absolute; top: 50%; right: max(18px, calc((100% - 72ch) / 2)); width: 22px; height: 22px; margin-top: -11px; pointer-events: none;
+    background:
+        radial-gradient(ellipse 4px 8px at 66% 34%, var(--sg-accent-ink) 0 92%, transparent 100%) no-repeat,
+        linear-gradient(135deg, transparent calc(50% - 1px), var(--sg-ink-soft) calc(50% - 1px) calc(50% + 1px), transparent calc(50% + 1px)) no-repeat,
+        radial-gradient(circle 1.6px at 8% 92%, var(--sg-ink) 0 100%, transparent 100%) no-repeat;
+    transform-origin: 8% 92%;
+}
+
 /* ---- motion: full only, never under reduced; the desktop switch is read by the flow into data-sg-motion --- */
 @media (prefers-reduced-motion: no-preference) {
     .sg-app[data-sg-motion=full] .sg-page { transition: transform 220ms ease-out, opacity 220ms ease-out; }
```

- [ ] **Step 6: Run the whole AuraSaga chain and the Go guards**

Run: `npm run test:aura-saga`

Expected: exit code 0 and 330 lines that start with `PASS`.

Run: `go test ./ui -run "(?i)(AuraSaga)" -count=1`

Expected: exit code 0. The output ends with a line that starts with `ok` and names `aurago/ui`.

- [ ] **Step 7: Commit**

Run the graph check of section 0 first. `git diff --cached --name-only` must list only files of this task.

```bash
git add scripts/test-aura-saga-ui.mjs ui/js/desktop/apps/aura-saga/ui-menu.js ui/css/desktop-app-aura-saga.css
git diff --cached --name-only
git commit -m "feat(aura-saga): settings rows for AI and narrator, model page" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- scripts/test-aura-saga-ui.mjs ui/js/desktop/apps/aura-saga/ui-menu.js ui/css/desktop-app-aura-saga.css
```
