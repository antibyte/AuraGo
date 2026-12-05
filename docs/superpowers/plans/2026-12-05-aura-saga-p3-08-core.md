### Task 8: Core: the outcome of a free talk, the AI view, the `ai` log entry, three settings

Five DOM-free modules learn what the AI phase needs. Nothing here talks to the server.

- `engine.applyTalk(pack, state, result)` applies what a free-talk reply may do to the game: a talk bundle of the persona (its effects run once per person and run, remembered under the seen key `talk:<person>.<bundle>`) and the end of the talk. A reply that does neither returns the same state object. The input state is never mutated, and `turns` does not change: free talk costs no turn.
- `state.normalise` keeps such a seen key only when the persona really has that bundle.
- `interlude.open` gets a fifth argument: a validated window value from the server. With it, the view is built from the generated paragraphs and options (`source: 'ai'`); without it, the hand-written fallback of phase 2 plays as before. A caller never gets an empty view.
- `logCore.ai(paragraphs, speaker, cls)` builds the log entry of generated text (at most four paragraphs of 900 characters). It is saved with the game, so a loaded save shows what was told.
- `prefs` gets `ai` (on), `narrator` (off) and the volume `voice`.

Contract: sections 6.1 and 8.

**Files:**
- Test: `scripts/test-aura-saga-engine.mjs`
- Test: `scripts/test-aura-saga-scene.mjs`
- Modify: `ui/js/desktop/apps/aura-saga/engine.js`
- Modify: `ui/js/desktop/apps/aura-saga/state.js`
- Modify: `ui/js/desktop/apps/aura-saga/interlude.js`
- Modify: `ui/js/desktop/apps/aura-saga/log-core.js`
- Modify: `ui/js/desktop/apps/aura-saga/prefs.js`

- [ ] **Step 1: Write the failing checks**

Three checks for `applyTalk` in the engine suite; in the scene suite the settings check expects the three new settings, and two new checks cover the `ai` log entry and the AI view. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/scripts/test-aura-saga-engine.mjs b/scripts/test-aura-saga-engine.mjs
--- a/scripts/test-aura-saga-engine.mjs
+++ b/scripts/test-aura-saga-engine.mjs
@@ -371,6 +371,86 @@ await check('apply never mutates its input state', () => {
     assert.ok(steps >= 20, 'only ' + steps + ' steps ran');
 });
 
+// ---- applyTalk --------------------------------------------------------------------------------
+
+function talkPack() {
+    const files = plain(FILES);
+    files.people.faehrmann.ai = 'fae';
+    files.ai.persons = { fae: { persona: 'Wortkarg.', talkBundles: { vertrauen: [{ add: { mut: 1 } }], zu: [{ set: 'zu_an' }] } } };
+    return SG.pack.build(files);
+}
+
+await check('applyTalk applies a bundle once per person and run, and sets the seen key', () => {
+    const tp = talkPack();
+    const talking = SG.engine.apply(tp, SG.engine.start(tp, 's').state, 'talk:faehrmann').state;
+    assert.deepEqual(plain(talking.talk), { person: 'faehrmann' });
+    const before = JSON.stringify(talking);
+    const a = SG.engine.applyTalk(tp, talking, { bundle: 'vertrauen' });
+    assert.equal(JSON.stringify(talking), before, 'applyTalk mutated its input');
+    assert.deepEqual(brief(a.events), ['meter mut 0->1']);
+    assert.equal(a.state.meters.mut, 1);
+    assert.equal(a.state.seen['talk:faehrmann.vertrauen'], true);
+    assert.equal(a.state.turns, talking.turns);
+    assert.deepEqual(plain(a.state.talk), { person: 'faehrmann' });
+    const again = SG.engine.applyTalk(tp, a.state, { bundle: 'vertrauen' });
+    assert.equal(again.state, a.state);
+    assert.deepEqual(plain(again.events), []);
+    // The seen key survives normalise; an unknown bundle or person does not.
+    const kept = SG.state.normalise(tp, Object.assign(plain(a.state), { seen: { 'talk:faehrmann.vertrauen': true, 'talk:faehrmann.nope': true, 'talk:ghost.vertrauen': true } }));
+    assert.deepEqual(Object.keys(kept.seen), ['talk:faehrmann.vertrauen']);
+    assert.deepEqual(Object.keys(SG.state.normalise(pack, { seen: { 'talk:faehrmann.vertrauen': true } }).seen), []);
+});
+
+await check('normalise keeps a talk key while the persona data is missing, drops it for a person without a persona', () => {
+    const keys = { seen: { 'talk:faehrmann.vertrauen': true, 'talk:faehrmann.nope': true } };
+    const seenOf = (p, s) => Object.keys(SG.state.normalise(p, s).seen);
+    // talk bundles loaded: a missing bundle is dropped
+    assert.deepEqual(seenOf(talkPack(), keys), ['talk:faehrmann.vertrauen']);
+    // the persona is known but its talkBundles are empty: both keys stay
+    const empty = plain(FILES);
+    empty.people.faehrmann.ai = 'fae';
+    empty.ai.persons = { fae: { persona: 'Wortkarg.', talkBundles: {} } };
+    assert.deepEqual(seenOf(SG.pack.build(empty), keys), ['talk:faehrmann.vertrauen', 'talk:faehrmann.nope']);
+    // no ai file at all: both keys stay
+    assert.deepEqual(seenOf(Object.assign({}, talkPack(), { ai: null }), keys), ['talk:faehrmann.vertrauen', 'talk:faehrmann.nope']);
+    // a person without an ai reference: dropped
+    assert.deepEqual(seenOf(pack, keys), []);
+});
+
+await check('applyTalk ends the talk, runs bundle and end together, and ignores an empty result', () => {
+    const tp = talkPack();
+    const talking = SG.engine.apply(tp, SG.engine.start(tp, 's').state, 'talk:faehrmann').state;
+    const e = SG.engine.applyTalk(tp, talking, { end: true });
+    assert.equal(e.state.talk, null);
+    assert.deepEqual(brief(e.events), ['talk faehrmann false']);
+    assert.equal(e.state.turns, talking.turns);
+    const both = SG.engine.applyTalk(tp, talking, { bundle: 'zu', end: true });
+    assert.deepEqual(brief(both.events), ['talk faehrmann false']);
+    assert.equal(both.state.flags.zu_an, true);
+    assert.equal(both.state.talk, null);
+    for (const none of [{}, { bundle: 'unbekannt' }, { bundle: null, end: false }, null]) {
+        const r = SG.engine.applyTalk(tp, talking, none);
+        assert.equal(r.state, talking);
+        assert.deepEqual(plain(r.events), []);
+    }
+});
+
+await check('applyTalk refuses without a talk, without a persona and after an ending', () => {
+    const tp = talkPack();
+    const idle = SG.engine.start(tp, 's').state;
+    const none = SG.engine.applyTalk(tp, idle, { bundle: 'vertrauen' });
+    assert.equal(none.state, idle);
+    assert.deepEqual(brief(none.events).length, 1);
+    assert.equal(plain(none.events)[0].t, 'refuse');
+    // The plain pack has a person without a persona.
+    const talking = step(s0.state, 'talk:faehrmann').state;
+    const r = SG.engine.applyTalk(pack, talking, { bundle: 'vertrauen', end: true });
+    assert.equal(r.state, talking);
+    assert.equal(plain(r.events)[0].t, 'refuse');
+    const ended = Object.assign(plain(SG.engine.apply(tp, idle, 'talk:faehrmann').state), { ending: 'nacht' });
+    assert.equal(plain(SG.engine.applyTalk(tp, ended, { end: true }).events)[0].t, 'refuse');
+});
+
 await check('triggers and engine pass the core scan', () => {
     assert.deepEqual(scanCore('triggers').concat(scanCore('engine')), []);
 });
```

```diff
diff --git a/scripts/test-aura-saga-scene.mjs b/scripts/test-aura-saga-scene.mjs
--- a/scripts/test-aura-saga-scene.mjs
+++ b/scripts/test-aura-saga-scene.mjs
@@ -344,7 +344,7 @@ await check('interlude commands parse by number and label', () => {
 
 // ---- log-core and prefs -----------------------------------------------------------------------
 
-await check('log-core clean drops foreign keys, bad ids and ai entries', () => {
+await check('log-core clean drops foreign keys and bad ids', () => {
     const L = SG.logCore;
     const good = [
         L.text(key('place', 'steg', 'desc'), null, 'desc'), L.text(key('topic', 'faehrmann', 'fahrt', 1), 'faehrmann', 'speech'),
@@ -359,7 +359,7 @@ await check('log-core clean drops foreign keys, bad ids and ai entries', () => {
         L.command('   '), L.ui('saga.ui.x', { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7 }), L.ui('saga.ui.x', { Bad: 1 }),
         L.ui('saga.ui.x', { nested: { a: 1 } }), L.mark('item', 'give', 'gold'), L.mark('item', 'drop', 'schluessel'), L.mark('learn', 'words', 'feuer'),
         L.mark('slot', 'tasche', 'put', 'gold'), L.mark('record', 'fahrt', 'frech'), L.mark('journal', 'saga.other.journal.x'),
-        L.mark('mystery', 'a'), L.ai(['Ein Absatz']), { k: 'zz' }, 'text', null, 7
+        L.mark('mystery', 'a'), { k: 'zz' }, 'text', null, 7
     ];
     const cleaned = L.clean(pack, [...bad.slice(0, 3), ...good, ...bad.slice(3)]);
     same(cleaned.entries, good);
@@ -371,7 +371,53 @@ await check('log-core clean drops foreign keys, bad ids and ai entries', () => {
     const cap = L.clean(pack, Array.from({ length: 450 }, (_, i) => L.command('n' + i)));
     assert.equal(cap.entries.length, L.LIVE_MAX);
     assert.equal(cap.entries[cap.entries.length - 1].s, 'n449');
+});
+
+await check('log-core ai entry: builder, clean rules and a save round trip', () => {
+    const L = SG.logCore;
     same(L.ai(['  eins  ', '', 'zwei']), { k: 'ai', p: ['eins', 'zwei'] });
+    same(L.ai(['a'], 'faehrmann', 'speech'), { k: 'ai', p: ['a'], sp: 'faehrmann', cls: 'speech' });
+    same(L.ai(['a', 'b', 'c', 'd', 'e']).p, ['a', 'b', 'c', 'd']);
+    const good = [L.ai(['Ein Absatz']), L.ai(['Die Antwort.', 'Noch eine.'], 'faehrmann', 'speech'), L.ai(['x'.repeat(1000)])];
+    const bad = [L.ai([]), L.ai(['a'], 'ghost'), L.ai(['a'], null, 'loud'), { k: 'ai', p: 'text' }, { k: 'ai', p: ['a', 5] },
+        { k: 'ai', p: ['1', '2', '3', '4', '5'] }, { k: 'ai' }];
+    const out = L.clean(pack, [bad[0], good[0], bad[1], good[1], bad[2], bad[3], bad[4], bad[5], bad[6], good[2]]).entries;
+    assert.equal(out.length, 3);
+    same(out.slice(0, 2), good.slice(0, 2));
+    assert.equal(Array.from(out[2].p[0]).length, 900);
+    // A save writes the entry and a load reads it back unchanged.
+    const saved = L.forSave([L.command('a'), good[1]], none(), null);
+    const env = SG.saveCore.wrap(pack, start.state, { at: 1, title: 't', log: saved });
+    same(L.clean(pack, JSON.parse(JSON.stringify(env.log))).entries, [L.command('a'), good[1]]);
+});
+
+await check('interlude AI view: lines, options o1 o2, choice and names with text labels', () => {
+    const ai = { id: 'w7', paragraphs: ['Der Nebel hob sich.', 'Ein Boot lag still.'], image: 'steg', grade: 'nacht', fact: 'Der Nebel hob sich.',
+        sprites: [{ sheet: 'faehrmann' }], options: [{ label: 'Einsteigen', bundle: 'mut' }, { label: 'Warten' }] };
+    const before = JSON.stringify(ai);
+    const view = SG.interlude.open(pack, start.state, 'begegnung', 1, ai);
+    assert.equal(JSON.stringify(ai), before);
+    same(view, { window: 'begegnung', instance: 1, source: 'ai', fallback: null, aiId: 'w7',
+        lines: [{ text: 'Der Nebel hob sich.', n: 0 }, { text: 'Ein Boot lag still.', n: 1 }],
+        options: [{ id: 'o1', label: { text: 'Einsteigen' }, bundle: 'mut' }, { id: 'o2', label: { text: 'Warten' }, bundle: null }],
+        fact: 'Der Nebel hob sich.', image: 'steg', sprites: [{ sheet: 'faehrmann' }], grade: 'nacht', continueOnly: false });
+    same(SG.interlude.choice(view, 'o1'), { bundle: 'mut', fallback: null, fact: 'Der Nebel hob sich.' });
+    same(SG.interlude.choice(view, 'o2'), { bundle: null, fallback: null, fact: 'Der Nebel hob sich.' });
+    const cmds = SG.interlude.commands(view);
+    same(cmds.map((c) => c.id), ['choose:o1', 'choose:o2']);
+    const names = SG.interlude.names(view, lang, pack);
+    same(names.map((n) => [n.kind, n.id, n.names]), [['choice', 'o1', ['Einsteigen']], ['choice', 'o2', ['Warten']]]);
+    same(SG.parser.parse('warten', lang.lex, cmds, names), { kind: 'one', id: 'choose:o2' });
+    // The pick feeds the engine: bundle played, no fallback key, the fact reaches the chronicle.
+    const done = SG.engine.applyOption(pack, start.state, 'begegnung', SG.interlude.choice(view, 'o1'));
+    assert.equal(done.state.meters.helfer, 1);
+    assert.ok(!Object.keys(done.state.seen).some((k) => k.startsWith('fallback:')));
+    assert.ok(done.state.chronicle[done.state.chronicle.length - 1].includes('Nebel'));
+    // No options: continue only; minimal value; an empty or missing value falls back.
+    const bare = SG.interlude.open(pack, start.state, 'traum', 1, { id: 'w8', paragraphs: ['Still.'] });
+    same([bare.continueOnly, bare.options.length, bare.image, bare.grade, bare.fact, bare.sprites.length], [true, 0, null, null, null, 0]);
+    assert.equal(SG.interlude.open(pack, start.state, 'traum', 1, { id: 'w9', paragraphs: [] }).source, 'fallback');
+    assert.equal(SG.interlude.open(pack, start.state, 'traum', 1, null).source, 'fallback');
 });
 
 await check('forSave keeps pres last within 200; clean reads only the last pres', () => {
@@ -404,12 +450,16 @@ await check('forSave keeps pres last within 200; clean reads only the last pres'
 
 await check('prefs clean clamps; noteStart sets last; noteEnding isNew once', () => {
     const P = SG.prefs;
-    same(P.SETTINGS, { music: 0.6, ambience: 0.7, sfx: 0.8, muted: false, textSpeed: 'normal', motion: 'system' });
+    same(P.SETTINGS, { music: 0.6, ambience: 0.7, sfx: 0.8, voice: 0.8, muted: false, textSpeed: 'normal', motion: 'system', ai: true, narrator: false });
     same(P.cleanSettings(null), P.SETTINGS);
     same(P.cleanSettings({ music: 7, ambience: -1, sfx: 0.33, muted: 'yes', textSpeed: 'warp', motion: 'full', extra: 1 }),
-        { music: 1, ambience: 0, sfx: 0.35, muted: false, textSpeed: 'normal', motion: 'full' });
+        { music: 1, ambience: 0, sfx: 0.35, voice: 0.8, muted: false, textSpeed: 'normal', motion: 'full', ai: true, narrator: false });
     same(P.cleanSettings({ music: NaN, sfx: '0.5', muted: true, textSpeed: 'instant', motion: 'reduced' }),
-        { music: 0.6, ambience: 0.7, sfx: 0.8, muted: true, textSpeed: 'instant', motion: 'reduced' });
+        { music: 0.6, ambience: 0.7, sfx: 0.8, voice: 0.8, muted: true, textSpeed: 'instant', motion: 'reduced', ai: true, narrator: false });
+    same(P.cleanSettings({ voice: 0.52, ai: false, narrator: true, extra: 1 }),
+        { music: 0.6, ambience: 0.7, sfx: 0.8, voice: 0.5, muted: false, textSpeed: 'normal', motion: 'system', ai: false, narrator: true });
+    same(P.cleanSettings({ voice: 'laut', ai: 'yes', narrator: 1 }).voice, 0.8);
+    same([P.cleanSettings({ ai: 'yes', narrator: 1 }).ai, P.cleanSettings({ ai: 'yes', narrator: 1 }).narrator], [true, false]);
     same(P.cleanProgress(undefined), { v: 1, stories: {} });
     const dirty = P.cleanProgress({ v: 9, stories: { probe: { endings: ['a', 'a', 'B', 5, 'b'], last: 'x', runs: -3 }, 'Bad Id': {}, other: 4 } });
     assert.equal(P.cleanProgress({ stories: { probe: { last: 1e20 } } }).stories.probe.last, null);
```

- [ ] **Step 2: Run both suites and see them fail**

Run: `node scripts/test-aura-saga-engine.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL applyTalk applies a bundle once per person and run, and sets the seen key`

Run: `node scripts/test-aura-saga-scene.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL log-core ai entry: builder, clean rules and a save round trip`

- [ ] **Step 3: Add `applyTalk` to the engine and the talk key to the state**

These modules are not in the graph index; the text search shows that `SG.engine` and `SG.state.normalise` are called by the flow modules and the suites only, and the change adds a member and one accepted key. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/ui/js/desktop/apps/aura-saga/engine.js b/ui/js/desktop/apps/aura-saga/engine.js
--- a/ui/js/desktop/apps/aura-saga/engine.js
+++ b/ui/js/desktop/apps/aura-saga/engine.js
@@ -199,5 +199,41 @@
         return { state: draft, events: events };
     }
 
-    SG.engine = { start: start, apply: apply, applyOption: applyOption };
+    // The persona of the person in talk mode, or null when there is none.
+    function personaOf(pack, state) {
+        const person = state.talk && typeof state.talk.person === 'string' ? state.talk.person : null;
+        if (!person || !hasOwn(pack.people, person)) return null;
+        const ref = pack.people[person].ai;
+        const persons = pack.ai && pack.ai.persons;
+        return typeof ref === 'string' && hasOwn(persons, ref) ? { person: person, persona: persons[ref] } : null;
+    }
+
+    // Applies the outcome of a free-talk reply: a talk bundle (once per person and run) and/or the end of the talk.
+    function applyTalk(pack, state, result) {
+        if (state.ending) return refusal(state, 'unknown');
+        const found = personaOf(pack, state);
+        if (!found) return refusal(state, 'unknown');
+        const res = result && typeof result === 'object' ? result : {};
+        const bundles = found.persona.talkBundles;
+        const bundle = typeof res.bundle === 'string' && hasOwn(bundles, res.bundle) ? res.bundle : null;
+        const seenKey = bundle ? 'talk:' + found.person + '.' + bundle : null;
+        const bundleDue = !!bundle && !(state.seen && state.seen[seenKey]);
+        const ends = res.end === true;
+        if (!bundleDue && !ends) return { state: state, events: [] };
+        const draft = SG.util.clone(state);
+        const events = [];
+        if (bundleDue) {
+            if (!draft.seen || typeof draft.seen !== 'object') draft.seen = {};
+            draft.seen[seenKey] = true;
+            SG.rules.apply(pack, draft, Array.isArray(bundles[bundle]) ? bundles[bundle] : [], events);
+        }
+        if (ends && draft.talk) {
+            draft.talk = null;
+            events.push({ t: 'talk', person: found.person, on: false });
+        }
+        SG.triggers.run(pack, draft, events, { kind: 'option' });
+        return { state: draft, events: events };
+    }
+
+    SG.engine = { start: start, apply: apply, applyOption: applyOption, applyTalk: applyTalk };
 })(typeof window !== 'undefined' ? window : globalThis);
```

```diff
diff --git a/ui/js/desktop/apps/aura-saga/state.js b/ui/js/desktop/apps/aura-saga/state.js
--- a/ui/js/desktop/apps/aura-saga/state.js
+++ b/ui/js/desktop/apps/aura-saga/state.js
@@ -47,10 +47,24 @@
         return i > 0 ? [id.slice(0, i), id.slice(i + 1)] : [null, null];
     }
 
+    // `talk:<person>.<bundle>`: the person has an `ai` reference. The bundle must exist only when the talk bundles
+    // of that persona are loaded; with missing AI data the key stays, so a save never changes because of it.
+    function talkOk(pack, id) {
+        const parts = split2(id);
+        if (!parts[0] || !hasOwn(pack.people, parts[0])) return false;
+        const ref = pack.people[parts[0]].ai;
+        if (typeof ref !== 'string') return false;
+        const persons = pack.ai && pack.ai.persons;
+        const persona = hasOwn(persons, ref) ? persons[ref] : null;
+        const bundles = hasOwn(persona, 'talkBundles') ? persona.talkBundles : null;
+        return !bundles || Object.keys(bundles).length === 0 || hasOwn(bundles, parts[1]);
+    }
+
     function seenOk(pack, key) {
-        const m = /^(beat|topic|window|rule|fallback):([a-z0-9_.]+)$/.exec(key);
+        const m = /^(beat|topic|window|rule|fallback|talk):([a-z0-9_.]+)$/.exec(key);
         if (!m) return false;
         const id = m[2];
+        if (m[1] === 'talk') return talkOk(pack, id);
         if (m[1] === 'beat') return hasOwn(pack.beats, id);
         if (m[1] === 'window') return hasOwn(pack.windows, id);
         if (m[1] === 'rule') return pack.rules.some((r) => r.id === id);
```

- [ ] **Step 4: Run the engine suite**

Run: `node scripts/test-aura-saga-engine.mjs`

Expected: exit code 0 and 24 lines that start with `PASS`.

- [ ] **Step 5: Add the AI view, the `ai` log entry and the three settings**

Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/ui/js/desktop/apps/aura-saga/interlude.js b/ui/js/desktop/apps/aura-saga/interlude.js
--- a/ui/js/desktop/apps/aura-saga/interlude.js
+++ b/ui/js/desktop/apps/aura-saga/interlude.js
@@ -1,4 +1,4 @@
-/* AuraSaga interlude: AI-window play through the hand-written fallbacks. DOM-free. */
+/* AuraSaga interlude: the view of an AI window, generated or hand-written fallback. DOM-free. */
 (function (root) {
     'use strict';
     const SG = root.AuraSaga = root.AuraSaga || {};
@@ -7,9 +7,29 @@
         return { bundle: null, fallback: null, fact: null };
     }
 
-    // `ai` is the seam for the AI phase and is always null here: the hand-written fallback plays.
+    // The view of a validated AI window value (it carries `id`); options get the ids o1, o2.
+    function aiView(windowId, instance, ai) {
+        const lines = (Array.isArray(ai.paragraphs) ? ai.paragraphs : []).map(function (text, n) { return { text: text, n: n }; });
+        const options = (Array.isArray(ai.options) ? ai.options : []).map(function (o, i) {
+            return { id: 'o' + (i + 1), label: { text: o.label }, bundle: typeof o.bundle === 'string' ? o.bundle : null };
+        });
+        return {
+            window: windowId, instance: instance, source: 'ai', fallback: null, aiId: ai.id,
+            lines: lines, options: options,
+            fact: typeof ai.fact === 'string' ? ai.fact : null,
+            image: typeof ai.image === 'string' ? ai.image : null,
+            sprites: Array.isArray(ai.sprites) ? ai.sprites.slice() : [],
+            grade: typeof ai.grade === 'string' ? ai.grade : null,
+            continueOnly: options.length === 0
+        };
+    }
+
+    // With a validated window value in `ai` the generated view plays; with null the hand-written fallback does.
     // Returns null when the window is unknown or no fallback holds.
     function open(pack, state, windowId, instance, ai) {
+        if (ai && typeof ai === 'object' && Array.isArray(ai.paragraphs) && ai.paragraphs.length) {
+            return aiView(windowId, instance, ai);
+        }
         const fb = SG.director.pickFallback(pack, state, windowId);
         if (!fb) return null;
         const lines = [];
@@ -40,7 +60,7 @@
     function names(view, lang, pack) {
         const options = view && Array.isArray(view.options) ? view.options : [];
         return options.map(function (o) {
-            const text = SG.text.lookup(lang && lang.tables, o.label.key);
+            const text = typeof o.label.text === 'string' ? o.label.text : SG.text.lookup(lang && lang.tables, o.label.key);
             return { kind: 'choice', id: o.id, names: text === null ? [] : [text] };
         });
     }
@@ -52,7 +72,7 @@
         return {
             bundle: found ? found.bundle : null,
             fallback: view && typeof view.fallback === 'string' ? view.fallback : null,
-            fact: null
+            fact: view && typeof view.fact === 'string' ? view.fact : null
         };
     }
 
```

```diff
diff --git a/ui/js/desktop/apps/aura-saga/log-core.js b/ui/js/desktop/apps/aura-saga/log-core.js
--- a/ui/js/desktop/apps/aura-saga/log-core.js
+++ b/ui/js/desktop/apps/aura-saga/log-core.js
@@ -10,12 +10,13 @@
     //   { k: 'u', key, p? }         UI line with flat params
     //   { k: 'm', t, a, b?, c? }    receipt; item (op, id), learn (set, id), slot (slot, op, id),
     //                               record (entry, variant), journal (text key)
-    //   { k: 'ai', p: [string] }    AI paragraphs (built here, dropped by clean in this phase)
+    //   { k: 'ai', p: [string], sp?, cls? }  generated paragraphs (1 to 4), sp = speaker person id
     //   { k: 'pres', grade, music, fx, sprites, win }  last entry of a save only
     const LIVE_MAX = 400;
     const SAVE_ENTRIES = 199;
     const SENTENCE_MAX = 200;
     const AI_MAX = 900;
+    const AI_PARAGRAPHS = 4;
     const PARAM_MAX = 6;
     const CLASSES = ['line', 'desc', 'speech', 'beat', 'window', 'journal', 'refuse', 'sys', 'echo', 'mark', 'ending'];
     const MARKS = ['item', 'learn', 'slot', 'record', 'journal'];
@@ -56,9 +57,17 @@
         return e;
     }
 
-    function ai(paragraphs) {
+    function aiParagraphs(paragraphs) {
         const list = Array.isArray(paragraphs) ? paragraphs : [];
-        return { k: 'ai', p: list.map(function (p) { return SG.util.plainLine(p, AI_MAX); }).filter(Boolean) };
+        return list.filter(function (p) { return typeof p === 'string'; })
+            .map(function (p) { return SG.util.plainLine(p, AI_MAX); }).filter(Boolean).slice(0, AI_PARAGRAPHS);
+    }
+
+    function ai(paragraphs, speaker, cls) {
+        const e = { k: 'ai', p: aiParagraphs(paragraphs) };
+        if (speaker) e.sp = speaker;
+        if (cls) e.cls = cls;
+        return e;
     }
 
     // ---- cleaning ---------------------------------------------------------------------------
@@ -129,6 +138,21 @@
             }
             return out;
         }
+        if (e.k === 'ai') {
+            const p = Array.isArray(e.p) && e.p.length <= AI_PARAGRAPHS && e.p.every(function (x) { return typeof x === 'string'; })
+                ? aiParagraphs(e.p) : [];
+            if (!p.length) return null;
+            const out = { k: 'ai', p: p };
+            if (e.sp !== undefined) {
+                if (!own(pack.people, e.sp)) return null;
+                out.sp = e.sp;
+            }
+            if (e.cls !== undefined) {
+                if (CLASSES.indexOf(e.cls) < 0) return null;
+                out.cls = e.cls;
+            }
+            return out;
+        }
         if (e.k === 'h') {
             if (!own(pack.places, e.place)) return null;
             const v = e.variant === null || e.variant === undefined ? null : e.variant;
```

```diff
diff --git a/ui/js/desktop/apps/aura-saga/prefs.js b/ui/js/desktop/apps/aura-saga/prefs.js
--- a/ui/js/desktop/apps/aura-saga/prefs.js
+++ b/ui/js/desktop/apps/aura-saga/prefs.js
@@ -3,10 +3,10 @@
     'use strict';
     const SG = root.AuraSaga = root.AuraSaga || {};
 
-    const SETTINGS = Object.freeze({ music: 0.6, ambience: 0.7, sfx: 0.8, muted: false, textSpeed: 'normal', motion: 'system' });
+    const SETTINGS = Object.freeze({ music: 0.6, ambience: 0.7, sfx: 0.8, voice: 0.8, muted: false, textSpeed: 'normal', motion: 'system', ai: true, narrator: false });
     const TEXT_SPEEDS = ['slow', 'normal', 'fast', 'instant'];
     const MOTIONS = ['system', 'full', 'reduced'];
-    const VOLUMES = ['music', 'ambience', 'sfx'];
+    const VOLUMES = ['music', 'ambience', 'sfx', 'voice'];
     const MAX_STORIES = 16;
     const MAX_ENDINGS = 16;
     const MAX_RUNS = 1000000;
@@ -32,6 +32,8 @@
         out.muted = typeof r.muted === 'boolean' ? r.muted : SETTINGS.muted;
         out.textSpeed = TEXT_SPEEDS.indexOf(r.textSpeed) >= 0 ? r.textSpeed : SETTINGS.textSpeed;
         out.motion = MOTIONS.indexOf(r.motion) >= 0 ? r.motion : SETTINGS.motion;
+        out.ai = typeof r.ai === 'boolean' ? r.ai : SETTINGS.ai;
+        out.narrator = typeof r.narrator === 'boolean' ? r.narrator : SETTINGS.narrator;
         return out;
     }
 
```

- [ ] **Step 6: Run the scene suite**

Run: `node scripts/test-aura-saga-scene.mjs`

Expected: exit code 0 and 17 lines that start with `PASS`.

- [ ] **Step 7: Run the whole AuraSaga chain and the Go guards**

Run: `npm run test:aura-saga`

Expected: exit code 0 and 305 lines that start with `PASS`.

Run: `go test ./ui -run "(?i)(AuraSaga)" -count=1`

Expected: exit code 0. The output ends with a line that starts with `ok` and names `aurago/ui`.

- [ ] **Step 8: Commit**

Run the graph check of section 0 first. `git diff --cached --name-only` must list only files of this task.

```bash
git add scripts/test-aura-saga-engine.mjs scripts/test-aura-saga-scene.mjs ui/js/desktop/apps/aura-saga/engine.js ui/js/desktop/apps/aura-saga/state.js ui/js/desktop/apps/aura-saga/interlude.js ui/js/desktop/apps/aura-saga/log-core.js ui/js/desktop/apps/aura-saga/prefs.js
git diff --cached --name-only
git commit -m "feat(aura-saga): core support for free talk, AI interludes and narrator settings" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- scripts/test-aura-saga-engine.mjs scripts/test-aura-saga-scene.mjs ui/js/desktop/apps/aura-saga/engine.js ui/js/desktop/apps/aura-saga/state.js ui/js/desktop/apps/aura-saga/interlude.js ui/js/desktop/apps/aura-saga/log-core.js ui/js/desktop/apps/aura-saga/prefs.js
```
