### Task 6: Storage and locale loading: `i18n`, `save`

`i18n` picks the locale, loads the interface table and the story tables through `net`, and builds the `T` facade the widgets read text from: `T.t` gives chrome text in the interface locale, `T.p` and `T.line` give play text in the story locale (the play screen runs in the language the story is told in). `save` is the only module that touches `localStorage`. It keeps slots, settings and progress, falls back to a store in memory when storage is unavailable, keeps the raw text of a damaged slot as a backup, joins autosaves, and writes settings as patches so two open windows do not overwrite each other. Contract: sections 1.3, 8, 10 and 18.

**Files:**
- Modify: `ui/js/desktop/apps/aura-saga/i18n.js` (replaces the stub)
- Modify: `ui/js/desktop/apps/aura-saga/save.js` (replaces the stub)
- Test: `scripts/test-aura-saga-store.mjs`

- [ ] **Step 1: Write the failing suite**

The suite replaces the stub of Task 1. Its checks are the complete test list of this task.

File: `scripts/test-aura-saga-store.mjs`

```js
// AuraSaga store suite: i18n.js (locale choice and table loading) and save.js (store, slots, settings, progress).
import assert from 'node:assert/strict';
import { check, summary, readPackFiles, readTable, ROOT_DIR } from './aura-saga-test-kit.mjs';
import { loadApp } from './aura-saga-dom-kit.mjs';
import { mergedTable } from './aura-saga-i18n.mjs';

const plain = (v) => JSON.parse(JSON.stringify(v));
const DIR = 'ui/3d/aura-saga/v1/probe';
const PROBE_ENTRY = { id: 'probe', sourceLocale: 'de', locales: ['de'] };
const NEED = ['kit', 'net', 'i18n', 'save', 'words', 'prefs', 'log-core', 'save-core'];

function buildPack(SG) {
    const files = plain(readPackFiles(DIR));
    files.ai = { persons: { faehrmann: {} } };
    return SG.pack.build(files);
}

function serveTables(env, locales) {
    const out = {};
    for (const l of locales) {
        out[l] = mergedTable(ROOT_DIR, l);
        env.json('/lang/aura-saga/' + l + '.json', out[l]);
    }
    env.json('/lang/aura-saga/probe/de.json', readTable('ui/lang/aura-saga/probe/de.json'));
    return out;
}

await check('i18n picks locale, falls back to en', () => {
    const { SG } = loadApp(NEED, { language: 'fr-CA' });
    const i = SG.i18n;
    assert.equal(i.LOCALES.length, 16);
    assert.equal(i.pickLocale({ lang: 'de' }), 'de');
    assert.equal(i.pickLocale({ lang: 'PT-br' }), 'pt');
    assert.equal(i.pickLocale({ lang: 'xx' }), 'fr', 'unknown shell language: browser language');
    assert.equal(i.pickLocale(null), 'fr');
    const e2 = loadApp(NEED, { language: 'tlh' });
    assert.equal(e2.SG.i18n.pickLocale({ lang: '' }), 'en', 'nothing usable: en');
    assert.equal(e2.SG.i18n.pickLocale({ lang: 42 }), 'en');
    assert.equal(i.storyLocale(PROBE_ENTRY, 'de'), 'de');
    assert.equal(i.storyLocale(PROBE_ENTRY, 'en'), 'de', 'locale not offered: source locale');
    assert.equal(i.storyLocale({ sourceLocale: 'en', locales: ['en', 'fr'] }, 'fr'), 'fr');
    assert.equal(i.storyLocale({}, 'zz'), 'en');
});

await check('story locale loads its own ui table; falls back to source locale', async () => {
    const { SG, env } = loadApp(NEED, { language: 'en' });
    const tables = serveTables(env, ['de', 'en']);
    const i = SG.i18n;
    const pack = buildPack(SG);

    const chrome = await i.loadUi('en');
    assert.equal(chrome.ok, true);
    assert.equal(chrome.locale, 'en');
    assert.deepEqual(plain(chrome.table), tables.en);
    await i.loadUi('en');
    assert.equal(env.fetches.filter((f) => f.path === '/lang/aura-saga/en.json').length, 1, 'a table is requested once');

    // English desktop, German story: the story's interface table is German, the chrome stays English.
    const loc = i.storyLocale(PROBE_ENTRY, 'en');
    const story = await i.loadStory('probe', loc, 'de');
    assert.equal(story.ok, true);
    assert.deepEqual(plain(story.ui), tables.de);
    assert.equal(story.tables.length, 1);
    assert.equal(story.tables[0]['saga.probe.title'], readTable('ui/lang/aura-saga/probe/de.json')['saga.probe.title']);
    const key = Object.keys(tables.de).find((k) => k.indexOf('saga.ui.') === 0 && !tables.de[k].includes('{') && tables.de[k] !== tables.en[k]);
    const lang = i.lang(story.locale, story.ui, story.tables);
    assert.equal(lang.locale, 'de');
    assert.equal(lang.lex.locale, 'de');
    const T = i.make({ chrome: chrome.table, lang, pack });
    assert.equal(T.t(key), tables.en[key], 't uses the interface language');
    assert.equal(T.p(key), tables.de[key], 'p uses the story language');
    assert.equal(T.t('saga.ui.no.such.key'), '');
    assert.equal(T.name('place', 'steg'), SG.words.name(lang, pack, 'place', 'steg'));
    assert.equal(T.text('saga.probe.title'), story.tables[0]['saga.probe.title']);
    const many = Object.keys(tables.de).find((k) => tables.de[k + '_2'] !== undefined && !tables.de[k].includes('{'));
    const seen = [T.line(many), T.line(many), T.line(many)];
    assert.equal(seen[0], tables.de[many]);
    assert.equal(seen[1], tables.de[many + '_2']);

    // French story locale that does not exist on disk: the source locale is used for table and interface.
    const fb = await i.loadStory('probe', 'fr', 'de');
    assert.equal(fb.ok, true);
    assert.equal(fb.locale, 'de');
    assert.deepEqual(plain(fb.ui), tables.de);
    // A desktop language without a table gets English chrome.
    const ui = await i.loadUi('it');
    assert.equal(ui.ok, true);
    assert.equal(ui.locale, 'en');
    // Nothing loads: ok false, no throw.
    const dead = await i.loadStory('nope', 'de', 'de');
    assert.equal(dead.ok, false);
    assert.equal((await i.loadUi('zz')).locale, 'en');
});

await check('save round trip with log and pres', async () => {
    const { SG, env } = loadApp(NEED);
    const pack = buildPack(SG);
    const store = SG.save.open();
    assert.equal(store.available, true);
    assert.equal(env.storage.keys().length, 0, 'the probe key is removed again');
    const state = SG.engine.start(pack, 'seed').state;
    const entries = [SG.logCore.heading('steg', null), SG.logCore.command('untersuche Fluss'), SG.logCore.ui('saga.ui.save.done')];
    const sticky = { grade: 'night', music: null, fx: [], sprites: [] };
    const log = SG.logCore.forSave(entries, sticky, null);

    assert.equal(SG.save.slotKey('probe', '2'), 'aurago.desktop.aura-saga.save.probe.2.v1');
    assert.equal(SG.save.slotKey('probe', '9'), '');
    assert.deepEqual(plain(SG.save.write(store, pack, '1', state, { at: 1234, title: 'Titel', log })), { ok: true, volatile: false });
    const info = plain(SG.save.list(store, 'probe'));
    assert.deepEqual(info.map((s) => s.slot), ['auto', '1', '2', '3']);
    assert.deepEqual(info[1], { slot: '1', status: 'ok', title: 'Titel', at: 1234 });
    assert.equal(info[0].status, 'empty');
    const loaded = SG.save.read(store, pack, '1');
    assert.equal(loaded.ok, true);
    assert.deepEqual(plain(loaded.state), plain(state));
    assert.deepEqual(plain(loaded.entries), plain(entries));
    assert.equal(loaded.sticky.grade, 'night');
    assert.equal(loaded.win, null);
    assert.equal(SG.save.read(store, pack, '2').error, 'empty');
    SG.save.remove(store, 'probe', '1');
    assert.equal(SG.save.list(store, 'probe')[1].status, 'empty');

    // Settings and the debounced writer.
    assert.deepEqual(plain(SG.save.readSettings(store)), plain(SG.prefs.SETTINGS));
    const first = SG.save.writeSettings(store, { music: 0.33, textSpeed: 'fast' });
    assert.equal(first.ok, true);
    assert.equal(first.settings.music, 0.35);
    assert.equal(first.settings.textSpeed, 'fast');
    assert.equal(SG.save.readSettings(store).music, 0.35);
    // a write carries only its own keys: another window's change survives
    assert.equal(SG.save.writeSettings(store, { muted: true }).settings.textSpeed, 'fast');
    assert.equal(SG.save.readSettings(store).textSpeed, 'fast');
    assert.equal(SG.save.writeSettings(store, { muted: false, bogus: 1 }).settings.muted, false);
    assert.equal(SG.save.writeSettings(store, { music: SG.prefs.SETTINGS.music, textSpeed: SG.prefs.SETTINGS.textSpeed }).ok, true);
    env.storage.set(SG.save.key('settings.v1'), 'x'.repeat(5000));
    assert.equal(SG.save.readSettings(store).music, 0.6, 'raw over 4096 characters is ignored');
    const results = [];
    const writer = SG.save.settingsWriter(store, { onResult: (r) => results.push(r) });
    writer.set({ sfx: 0.5 });
    writer.set({ music: 0.2 });
    writer.set({ sfx: 0.45 });
    assert.equal(writer.pending(), true);
    SG.save.writeSettings(store, { textSpeed: 'slow' });   // the other window writes meanwhile
    await env.elapse(299);
    assert.equal(SG.save.readSettings(store).sfx, 0.8);
    await env.elapse(2);
    const merged = SG.save.readSettings(store);
    assert.equal(merged.sfx, 0.45, 'later keys of the window win');
    assert.equal(merged.music, 0.2, 'the patches of the window are joined');
    assert.equal(merged.textSpeed, 'slow', 'the other window change is kept');
    assert.equal(results.length, 1);
    assert.deepEqual(plain(results[0].settings), plain(merged));
    assert.equal(writer.flush(), null, 'nothing pending');
    writer.set({ muted: true });
    assert.equal(writer.flush().settings.muted, true, 'flush writes at once and returns the merged settings');
    assert.equal(writer.pending(), false);
    SG.save.writeSettings(store, { sfx: 0.8, music: SG.prefs.SETTINGS.music, muted: false, textSpeed: SG.prefs.SETTINGS.textSpeed });

    // Autosave timing: delayed 1500 ms, forced joined to one write per second, at once on 'now', equal content skipped.
    const written = [];
    const saver = SG.save.autosaver(store, { onResult: (r) => written.push(r) });
    const jobOf = (turns) => () => ({ pack, state: Object.assign({}, state, { turns }), meta: { title: 'A', log } });
    const autoRaw = () => env.storage.get(SG.save.slotKey('probe', 'auto'));
    saver.request(jobOf(1), 'delayed');
    await env.elapse(1499);
    assert.equal(autoRaw(), null);
    await env.elapse(2);
    assert.equal(JSON.parse(autoRaw()).state.turns, 1);
    saver.request(jobOf(2), 'forced');
    await env.elapse(500);
    assert.equal(JSON.parse(autoRaw()).state.turns, 1, 'joined: not before 1000 ms after the last write');
    await env.elapse(600);
    assert.equal(JSON.parse(autoRaw()).state.turns, 2);
    saver.request(jobOf(2), 'now');
    assert.equal(written.length, 2, 'same content is skipped');
    saver.request(jobOf(3), 'now');
    assert.equal(JSON.parse(autoRaw()).state.turns, 3, 'now writes in the same call');
    saver.request(jobOf(4), 'delayed');
    saver.cancel();
    await env.elapse(3000);
    assert.equal(JSON.parse(autoRaw()).state.turns, 3);
    assert.equal(saver.pending(), false);
});

await check('quota returns reason quota', async () => {
    const { SG, env } = loadApp(NEED, { storage: 'quota' });
    const pack = buildPack(SG);
    const store = SG.save.open();
    assert.equal(store.available, true, 'a full store is still the browser store');
    const state = SG.engine.start(pack, 'seed').state;
    const log = SG.logCore.forSave([], SG.scene.emptySticky(), null);
    assert.deepEqual(plain(SG.save.write(store, pack, '1', state, { title: 't', log })), { ok: false, reason: 'quota' });
    const noRoom = SG.save.writeSettings(store, {});
    assert.equal(noRoom.ok, false);
    assert.equal(noRoom.reason, 'quota');
    assert.deepEqual(plain(noRoom.settings), plain(SG.prefs.SETTINGS));
    const prog = SG.save.writeProgress(store, SG.prefs.noteStart(null, 'probe', 5));
    assert.equal(prog.ok, false);
    assert.equal(prog.reason, 'quota');
    assert.equal(prog.progress.stories.probe.runs, 1);
    assert.equal(env.storage.keys().length, 0);

    // After a failed autosave the next attempt waits 30 s.
    const failures = [];
    const saver = SG.save.autosaver(store, { onResult: (r) => failures.push(r.reason || 'ok') });
    const job = () => ({ pack, state, meta: { title: 't', log } });
    saver.request(job, 'now');
    assert.deepEqual(failures, ['quota']);
    env.storage.mode = 'ok';
    saver.request(job, 'forced');
    await env.elapse(29000);
    assert.equal(failures.length, 1);
    await env.elapse(1500);
    assert.deepEqual(failures, ['quota', 'ok']);
});

await check('damaged slot reported and kept as .bak', () => {
    const { SG, env } = loadApp(NEED);
    const pack = buildPack(SG);
    const store = SG.save.open();
    const k1 = SG.save.slotKey('probe', '1');
    const k2 = SG.save.slotKey('probe', '2');
    const k3 = SG.save.slotKey('probe', '3');
    env.storage.set(k1, '{"format":"aura-saga-sav');
    env.storage.set(k2, JSON.stringify({ format: 'aura-saga-save', story: 'other', v: 1, state: {}, log: [] }));
    env.storage.set(k3, 'x'.repeat(400001));
    const info = plain(SG.save.list(store, 'probe'));
    assert.deepEqual(info.map((s) => s.status), ['empty', 'damaged', 'damaged', 'damaged']);
    assert.equal(env.storage.get(k1 + '.bak'), '{"format":"aura-saga-sav');
    assert.equal(env.storage.get(k1), '{"format":"aura-saga-sav', 'the damaged value itself stays');
    assert.ok(env.storage.get(k2 + '.bak'));
    assert.equal(env.storage.get(k3 + '.bak'), null, 'over 400000 characters: no copy');
    const res = SG.save.read(store, pack, '1');
    assert.equal(res.ok, false);
    assert.equal(res.error, 'damaged');
    env.storage.set(k1 + '.bak', 'first copy');
    SG.save.read(store, pack, '1');
    assert.equal(env.storage.get(k1 + '.bak'), 'first copy', 'the copy is written once');
    assert.equal(SG.save.read(store, pack, '2').ok, false);
    const state = SG.engine.start(pack, 'seed').state;
    assert.equal(SG.save.write(store, pack, '1', state, { title: 't', log: [] }).ok, true);
    assert.equal(env.storage.get(k1 + '.bak'), null, 'removed after the next successful write');
    assert.equal(SG.save.list(store, 'probe')[1].status, 'ok');
    // a slot whose envelope decodes but whose state cannot be read: the shelf must not call it ok
    const good = JSON.parse(env.storage.get(k1));
    [['state is a string', (e) => { e.state = 'broken'; }], ['state is missing', (e) => { delete e.state; }], ['v is 99', (e) => { e.v = 99; }]].forEach(([what, cut]) => {
        const e = JSON.parse(JSON.stringify(good));
        cut(e);
        const raw = JSON.stringify(e);
        env.storage.set(k2, raw);
        store.remove(k2 + '.bak');
        assert.equal(SG.save.read(store, pack, '2').ok, false, what + ': read rejects');
        store.remove(k2 + '.bak');
        assert.equal(SG.save.list(store, 'probe')[2].status, 'damaged', what + ': listed as damaged');
        assert.equal(env.storage.get(k2 + '.bak'), raw, what + ': kept as .bak');
        assert.equal(SG.save.list(store, 'probe', pack)[2].status, 'damaged', what + ': also with the pack at hand');
    });
});

await check('unavailable storage gives memory store', () => {
    const { SG, env } = loadApp(NEED, { storage: 'throw' });
    const pack = buildPack(SG);
    const store = SG.save.open();
    assert.equal(store.available, false);
    assert.equal(store.get('a'), null);
    assert.equal(store.set('a', 'b'), 'ok');
    assert.equal(store.get('a'), 'b');
    store.remove('a');
    assert.equal(store.get('a'), null);
    const state = SG.engine.start(pack, 'seed').state;
    assert.equal(SG.save.write(store, pack, 'auto', state, { title: 't', log: [] }).ok, true);
    assert.equal(SG.save.read(store, pack, 'auto').ok, true);
    assert.equal(SG.save.writeSettings(store, { sfx: 0.5 }).ok, true);
    assert.equal(SG.save.readSettings(store).sfx, 0.5);
    assert.equal(SG.save.dev(store), false);
    assert.equal(env.storage.data.size, 0);
});

await check('writeProgress merges with stored progress', () => {
    const { SG, env } = loadApp(NEED);
    const store = SG.save.open();
    env.storage.set(SG.save.key('progress.v1'), JSON.stringify({
        v: 1, stories: { probe: { endings: ['a', 'b'], last: 50, runs: 3 }, other: { endings: [], last: null, runs: 1 } }
    }));
    const mine = { v: 1, stories: { probe: { endings: ['c', 'a'], last: 20, runs: 2 }, third: { endings: ['z'], last: 7, runs: 1 } } };
    const res = SG.save.writeProgress(store, mine);
    assert.equal(res.ok, true);
    const stored = JSON.parse(env.storage.get(SG.save.key('progress.v1')));
    assert.deepEqual(stored.stories.probe, { endings: ['a', 'b', 'c'], last: 50, runs: 3 });
    assert.deepEqual(stored.stories.other, { endings: [], last: null, runs: 1 });
    assert.deepEqual(stored.stories.third, { endings: ['z'], last: 7, runs: 1 });
    assert.deepEqual(plain(res.progress), stored);
    assert.deepEqual(plain(SG.save.readProgress(store)), stored);
    env.storage.set(SG.save.key('dev.v1'), '1');
    assert.equal(SG.save.dev(store), true);
});

summary();
```

- [ ] **Step 2: Run the suite and see it fail**

It fails because the modules of this task are still the empty stubs of Task 1.

Run: `node scripts/test-aura-saga-store.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL i18n picks locale, falls back to en`

- [ ] **Step 3: Write `i18n.js`: locale choice, tables, the `T` facade**

File: `ui/js/desktop/apps/aura-saga/i18n.js`

```js
/* AuraSaga i18n: locale choice, loading the UI and story tables and the T text facade. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const LOCALES = Object.freeze(['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh']);
    const FALLBACK = 'en';
    const UI_PREFIX = 'saga.ui.';
    const MAX_TABLE_CHARS = 262144;

    // Loaded UI tables by locale: a table is requested once per page.
    const tables = Object.create(null);
    const warned = Object.create(null);

    function hasOwn(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    function known(code) {
        return typeof code === 'string' && LOCALES.indexOf(code) !== -1;
    }

    // 'de-AT', 'de_AT' and 'DE' all give 'de'; anything that is not one of the 16 codes gives ''.
    function normal(raw) {
        if (typeof raw !== 'string') return '';
        const base = raw.trim().toLowerCase().split(/[-_]/)[0];
        return known(base) ? base : '';
    }

    function shellLang(shell) {
        if (!shell) return '';
        let v = shell.lang;
        if (typeof v === 'function') {
            try {
                v = v.call(shell);
            } catch (err) {
                v = '';
            }
        }
        return normal(v);
    }

    function pickLocale(shell) {
        const fromShell = shellLang(shell);
        if (fromShell) return fromShell;
        const nav = SG.kit && SG.kit.root ? SG.kit.root.navigator : null;
        const fromNav = nav ? normal(nav.language) : '';
        return fromNav || FALLBACK;
    }

    function storyLocale(entry, uiLocale) {
        const list = entry && Array.isArray(entry.locales) ? entry.locales.filter(known) : [];
        const ui = normal(uiLocale) || FALLBACK;
        if (list.indexOf(ui) !== -1) return ui;
        const source = entry ? normal(entry.sourceLocale) : '';
        if (source) return source;
        return list.length ? list[0] : FALLBACK;
    }

    // Only string values of a flat object are kept; anything else is not a table.
    function cleanTable(value) {
        if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
        const out = {};
        let count = 0;
        Object.keys(value).forEach(function (k) {
            if (typeof value[k] === 'string') {
                out[k] = value[k];
                count += 1;
            }
        });
        return count ? out : null;
    }

    function fetchUi(locale, signal) {
        if (hasOwn(tables, locale)) return Promise.resolve({ ok: true, table: tables[locale] });
        return SG.net.json(SG.net.paths.uiTable(locale), { signal: signal, maxChars: MAX_TABLE_CHARS }).then(function (res) {
            const table = res.ok ? cleanTable(res.value) : null;
            if (!table) return { ok: false, table: null, error: res.ok ? 'json' : res.error };
            tables[locale] = table;
            return { ok: true, table: table };
        });
    }

    // The table of the desktop language; when it cannot be loaded, English. `locale` tells which one arrived.
    function loadUi(uiLocale, signal) {
        const want = normal(uiLocale) || FALLBACK;
        return fetchUi(want, signal).then(function (res) {
            if (res.ok || want === FALLBACK || (signal && signal.aborted)) {
                return { ok: res.ok, table: res.table || {}, locale: want, error: res.error || '' };
            }
            return fetchUi(FALLBACK, signal).then(function (en) {
                return { ok: en.ok, table: en.table || {}, locale: FALLBACK, error: en.error || '' };
            });
        });
    }

    function fetchStoryTable(storyId, locale, signal) {
        return SG.net.json(SG.net.paths.storyTable(storyId, locale), { signal: signal, maxChars: MAX_TABLE_CHARS }).then(function (res) {
            const table = res.ok ? cleanTable(res.value) : null;
            return table ? { ok: true, table: table } : { ok: false, table: null, error: res.ok ? 'json' : res.error };
        });
    }

    // ui = UI table of the story locale, tables = [story table of the story locale, source-locale table when it differs].
    // When the story locale cannot be loaded, the source locale is used for both and `locale` names the one that arrived.
    function loadStory(storyId, storyLoc, sourceLocale, signal) {
        const want = normal(storyLoc) || FALLBACK;
        const source = normal(sourceLocale) || want;
        const attempt = function (locale) {
            const jobs = [fetchUi(locale, signal), fetchStoryTable(storyId, locale, signal)];
            if (locale !== source) jobs.push(fetchStoryTable(storyId, source, signal));
            return Promise.all(jobs).then(function (r) {
                if (!r[0].ok || !r[1].ok) {
                    return { ok: false, locale: locale, ui: {}, tables: [], error: (r[0].ok ? r[1] : r[0]).error || 'network' };
                }
                const list = [r[1].table];
                if (r[2] && r[2].ok) list.push(r[2].table);
                return { ok: true, locale: locale, ui: r[0].table, tables: list, error: '' };
            });
        };
        return attempt(want).then(function (res) {
            if (res.ok || want === source || (signal && signal.aborted)) return res;
            return attempt(source);
        });
    }

    function langOf(locale, ui, list) {
        return SG.words.lang(locale, ui, list);
    }

    function warnOnce(key) {
        if (hasOwn(warned, key)) return;
        warned[key] = true;
        if (typeof console !== 'undefined' && console && typeof console.warn === 'function') {
            console.warn('aura-saga: missing text key ' + key.slice(0, 80));
        }
    }

    // chrome = flat UI table of the desktop language; lang = story-locale bundle; pack = the loaded pack (or null).
    function make(parts) {
        const o = parts || {};
        const chrome = o.chrome !== null && typeof o.chrome === 'object' ? o.chrome : {};
        const lang = o.lang || langOf('', {}, []);
        const pack = o.pack || null;
        const counters = Object.create(null);

        const t = function (key, params) {
            const k = typeof key === 'string' && key.indexOf('saga.') !== 0 ? UI_PREFIX + key : String(key);
            if (hasOwn(chrome, k) && typeof chrome[k] === 'string' && chrome[k] !== '') return SG.words.fill(chrome[k], params);
            warnOnce(k);
            return '';
        };
        const p = function (key, params) {
            return SG.words.ui(lang, pack, key, params);
        };
        // key, key_2, key_3 ... in turn, so the same variant does not come twice in a row.
        const line = function (key, params) {
            const id = String(key);
            const n = hasOwn(counters, id) ? counters[id] : 0;
            counters[id] = n + 1;
            const picked = SG.words.variant(lang, pack, key, n);
            return picked === '' ? p(key, params) : SG.words.fill(picked, params);
        };
        const text = function (key) {
            return SG.text.lookup(lang.tables, key);
        };
        const segments = function (key, state) {
            const source = text(key);
            return source === null ? [] : SG.text.segments(source, { pack: pack, state: state || {}, tables: lang.tables });
        };
        const name = function (kind, id) {
            return SG.words.name(lang, pack, kind, id);
        };
        return {
            t: t, p: p, line: line, text: text, segments: segments, name: name,
            locale: lang.locale, ui: lang.ui, tables: lang.tables, lex: lang.lex, lang: lang
        };
    }

    SG.i18n = {
        LOCALES: LOCALES, pickLocale: pickLocale, storyLocale: storyLocale, loadUi: loadUi, loadStory: loadStory,
        lang: langOf, make: make
    };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 4: Write `save.js`: slots, settings, progress, autosave**

File: `ui/js/desktop/apps/aura-saga/save.js`

```js
/* AuraSaga save: localStorage store with memory fallback: slots, settings, progress and backups of damaged data. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const PREFIX = 'aurago.desktop.aura-saga.';
    const SLOTS = Object.freeze(['auto', '1', '2', '3']);
    const SETTINGS_MAX = 4096;
    const PROGRESS_MAX = 65536;
    const BAK_MAX = 400000;
    const MAX_STORIES = 16;
    const MAX_ENDINGS = 16;
    const DELAY_MS = 1500;
    const JOIN_MS = 1000;
    const RETRY_MS = 30000;
    const SETTINGS_DEBOUNCE_MS = 300;

    function hasOwn(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    function key(name) {
        return typeof name === 'string' ? PREFIX + name : '';
    }

    function slotKey(story, slot) {
        if (!SG.util.isId(story) || SLOTS.indexOf(slot) === -1) return '';
        return key('save.' + story + '.' + slot + '.v1');
    }

    // ---- store ---------------------------------------------------------------------------

    function isQuota(err) {
        if (!err) return false;
        return err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED' || err.code === 22 || err.code === 1014;
    }

    function memoryStore() {
        const map = new Map();
        return {
            available: false,
            get: function (k) { return map.has(k) ? map.get(k) : null; },
            set: function (k, v) { map.set(k, String(v)); return 'ok'; },
            remove: function (k) { map.delete(k); }
        };
    }

    function browserStore(ls) {
        return {
            available: true,
            get: function (k) {
                try {
                    const v = ls.getItem(k);
                    return typeof v === 'string' ? v : null;
                } catch (err) {
                    return null;
                }
            },
            set: function (k, v) {
                try {
                    ls.setItem(k, String(v));
                    return 'ok';
                } catch (err) {
                    return isQuota(err) ? 'quota' : 'off';
                }
            },
            remove: function (k) {
                try {
                    ls.removeItem(k);
                } catch (err) { /* nothing to remove */ }
            }
        };
    }

    // A write and remove of probe.v1 decides. A full store still counts as available: writes then report 'quota'.
    function open() {
        let ls = null;
        try {
            ls = root.localStorage;
            if (!ls) return memoryStore();
            const probe = key('probe.v1');
            try {
                ls.setItem(probe, '1');
            } catch (err) {
                if (!isQuota(err)) return memoryStore();
            }
            ls.removeItem(probe);
        } catch (err) {
            return isQuota(err) && ls ? browserStore(ls) : memoryStore();
        }
        return browserStore(ls);
    }

    function readJson(store, name, max) {
        const raw = store.get(key(name));
        if (typeof raw !== 'string' || raw.length > max) return null;
        try {
            return JSON.parse(raw);
        } catch (err) {
            return null;
        }
    }

    function writeJson(store, name, value, max) {
        let text;
        try {
            text = JSON.stringify(value);
        } catch (err) {
            return 'off';
        }
        if (typeof text !== 'string' || text.length > max) return 'size';
        return store.set(key(name), text);
    }

    // ---- settings and progress -----------------------------------------------------------

    function readSettings(store) {
        return SG.prefs.cleanSettings(readJson(store, 'settings.v1', SETTINGS_MAX));
    }

    // Copies the own keys of `patch` onto `into`; a later patch wins.
    function assignPatch(into, patch) {
        if (SG.util.isObj(patch)) {
            Object.keys(patch).forEach(function (k) {
                if (k !== '__proto__') into[k] = patch[k];
            });
        }
        return into;
    }

    // Reads the stored settings again, applies only the keys of `patch` and writes. `settings` is the merged value.
    function writeSettings(store, patch) {
        const merged = SG.prefs.cleanSettings(assignPatch(Object.assign({}, readSettings(store)), patch));
        const status = writeJson(store, 'settings.v1', merged, SETTINGS_MAX);
        return status === 'ok' ? { ok: true, settings: merged } : { ok: false, reason: status, settings: merged };
    }

    // Debounced writer for the settings page: set(patch) joins the patches of a 300 ms window (later keys win)
    // and writes them through writeSettings. flush() writes at once and returns the result, or null when nothing is pending.
    function settingsWriter(store, opts) {
        const onResult = opts && typeof opts.onResult === 'function' ? opts.onResult : null;
        let latest = null;
        let cancel = null;
        const flush = function () {
            if (cancel) cancel();
            cancel = null;
            if (latest === null) return null;
            const patch = latest;
            latest = null;
            const res = writeSettings(store, patch);
            if (onResult) onResult(res);
            return res;
        };
        return {
            set: function (patch) {
                latest = assignPatch(latest || {}, patch);
                if (cancel) cancel();
                cancel = SG.kit.clock.after(SETTINGS_DEBOUNCE_MS, function () {
                    cancel = null;
                    flush();
                });
            },
            flush: flush,
            pending: function () { return latest !== null; }
        };
    }

    function readProgress(store) {
        return SG.prefs.cleanProgress(readJson(store, 'progress.v1', PROGRESS_MAX));
    }

    // Endings as a union, runs as the larger number, last as the later time.
    function mergeProgress(a, b) {
        const out = { v: 1, stories: {} };
        [a, b].forEach(function (p) {
            Object.keys(p.stories).forEach(function (id) {
                const rec = p.stories[id];
                if (!hasOwn(out.stories, id)) {
                    if (Object.keys(out.stories).length >= MAX_STORIES) return;
                    out.stories[id] = { endings: [], last: null, runs: 0 };
                }
                const dst = out.stories[id];
                rec.endings.forEach(function (e) {
                    if (dst.endings.indexOf(e) < 0 && dst.endings.length < MAX_ENDINGS) dst.endings.push(e);
                });
                dst.runs = Math.max(dst.runs, rec.runs);
                if (rec.last !== null && (dst.last === null || rec.last > dst.last)) dst.last = rec.last;
            });
        });
        return SG.prefs.cleanProgress(out);
    }

    // Reads the stored progress again, merges and writes. `progress` in the result is the merged value.
    function writeProgress(store, progress) {
        const merged = mergeProgress(readProgress(store), SG.prefs.cleanProgress(progress));
        const status = writeJson(store, 'progress.v1', merged, PROGRESS_MAX);
        return status === 'ok' ? { ok: true, progress: merged } : { ok: false, reason: status, progress: merged };
    }

    // ---- slots ---------------------------------------------------------------------------

    // Keeps the raw text of a damaged slot once, and only while it is small enough.
    function keepBackup(store, k, raw) {
        const bak = k + '.bak';
        if (typeof raw !== 'string' || raw.length > BAK_MAX || store.get(bak) !== null) return;
        store.set(bak, raw);
    }

    function damaged(slot) {
        return { slot: slot, status: 'damaged', title: '', at: null };
    }

    // The one check of a stored slot, shared by read and list: decode, then unwrap. A slot that fails keeps its raw text as .bak.
    // Without a pack (the shelf has none) unwrap runs on a stub that only knows the story id; its failures come before
    // the state is normalised, so a throw there means every check passed.
    function verify(store, k, raw, pack, storyId) {
        const env = SG.saveCore.decode(raw);
        let res = { ok: false, error: 'damaged' };
        if (env !== null) {
            try {
                res = SG.saveCore.unwrap(pack || { id: storyId }, env);
            } catch (err) {
                if (pack) throw err;
                res = { ok: true, state: null, log: [] };
            }
        }
        if (!res.ok) keepBackup(store, k, raw);
        return { res: res, env: env };
    }

    function infoOf(store, storyId, slot, pack) {
        const k = slotKey(storyId, slot);
        const raw = k ? store.get(k) : null;
        if (raw === null) return { slot: slot, status: 'empty', title: '', at: null };
        const v = verify(store, k, raw, pack, storyId);
        if (!v.res.ok) return damaged(slot);
        const env = v.env;
        return {
            slot: slot,
            status: 'ok',
            title: typeof env.title === 'string' ? SG.util.plainLine(env.title, 200) : '',
            at: typeof env.at === 'number' && Number.isFinite(env.at) ? env.at : null
        };
    }

    // `pack` is optional: with it the check is exactly the one of read, without it the story id decides.
    function list(store, storyId, pack) {
        return SLOTS.map(function (slot) { return infoOf(store, storyId, slot, pack); });
    }

    // meta = { at, title, log } with `log` as logCore.forSave returns it; or { entries, sticky, win } instead of `log`.
    function envelope(pack, state, meta) {
        const m = SG.util.isObj(meta) ? meta : {};
        const log = Array.isArray(m.log) ? m.log : SG.logCore.forSave(m.entries, m.sticky, m.win);
        const at = typeof m.at === 'number' && Number.isFinite(m.at) ? m.at : SG.kit.clock.now();
        return SG.saveCore.wrap(pack, state, { at: m.at === null ? null : at, title: m.title, log: log });
    }

    function write(store, pack, slot, state, meta) {
        const k = pack ? slotKey(pack.id, slot) : '';
        if (!k) return { ok: false, reason: 'slot' };
        const text = SG.saveCore.encode(envelope(pack, state, meta));
        if (text === null) return { ok: false, reason: 'size' };
        const status = store.set(k, text);
        if (status !== 'ok') return { ok: false, reason: status };
        store.remove(k + '.bak');
        return { ok: true, volatile: !store.available };
    }

    function fail(error) {
        return { ok: false, state: null, entries: [], sticky: SG.scene.emptySticky(), win: null, error: error };
    }

    function read(store, pack, slot) {
        const k = pack ? slotKey(pack.id, slot) : '';
        if (!k) return fail('slot');
        const raw = store.get(k);
        if (raw === null) return fail('empty');
        const res = verify(store, k, raw, pack, pack.id).res;
        if (!res.ok) return fail(res.error || 'format');
        const log = SG.logCore.clean(pack, res.log);
        return { ok: true, state: res.state, entries: log.entries, sticky: log.sticky, win: log.win, error: null };
    }

    function remove(store, storyId, slot) {
        const k = slotKey(storyId, slot);
        if (!k) return false;
        store.remove(k);
        store.remove(k + '.bak');
        return true;
    }

    function dev(store) {
        return store.get(key('dev.v1')) === '1';
    }

    // ---- autosave timing -----------------------------------------------------------------

    // request(job, kind): job() returns { pack, state, meta } at the moment of the write, so the freshest state is saved.
    //   'delayed' waits 1500 ms (restarted by the next delayed request); 'forced' waits for nothing but the join.
    //   Both are joined to one write per 1000 ms and wait 30 s after a failure. 'now' writes in the same call.
    // A write whose content (ignoring the time stamp) equals the last written one is skipped.
    function autosaver(store, hooks) {
        const onResult = hooks && typeof hooks.onResult === 'function' ? hooks.onResult : function () {};
        let cancel = null;
        let pending = null;
        let lastWriteAt = -Infinity;
        let failedAt = -Infinity;
        let lastSig = null;

        const commit = function (job) {
            const snap = job();
            if (!snap || !snap.pack) return null;
            const meta = SG.util.isObj(snap.meta) ? snap.meta : {};
            const sig = SG.saveCore.encode(envelope(snap.pack, snap.state, Object.assign({}, meta, { at: null })));
            if (sig !== null && sig === lastSig) return { ok: true, skipped: true };
            const res = write(store, snap.pack, 'auto', snap.state, meta);
            lastWriteAt = SG.kit.clock.now();
            if (res.ok) {
                lastSig = sig;
                failedAt = -Infinity;
            } else {
                failedAt = lastWriteAt;
            }
            onResult(res);
            return res;
        };

        const earliest = function () {
            return Math.max(lastWriteAt + JOIN_MS, failedAt + RETRY_MS);
        };

        const arm = function (due) {
            if (cancel) cancel();
            cancel = SG.kit.clock.after(Math.max(0, due - SG.kit.clock.now()), function () {
                cancel = null;
                const wait = earliest() - SG.kit.clock.now();
                if (wait > 1) {
                    arm(earliest());
                    return;
                }
                const job = pending.job;
                pending = null;
                commit(job);
            });
            pending.due = due;
        };

        const request = function (job, kind) {
            if (typeof job !== 'function') return null;
            if (kind === 'now') {
                if (cancel) cancel();
                cancel = null;
                pending = null;
                return commit(job);
            }
            const forced = kind === 'forced';
            const want = Math.max(SG.kit.clock.now() + (forced ? 0 : DELAY_MS), earliest());
            let due = want;
            let isForced = forced;
            if (pending && pending.forced) {
                due = Math.min(want, pending.due);
                isForced = true;
            }
            pending = { job: job, forced: isForced, due: due };
            arm(due);
            return null;
        };

        return {
            request: request,
            cancel: function () {
                if (cancel) cancel();
                cancel = null;
                pending = null;
            },
            pending: function () { return pending !== null; }
        };
    }

    SG.save = {
        SLOTS: SLOTS, key: key, slotKey: slotKey, open: open,
        readSettings: readSettings, writeSettings: writeSettings, settingsWriter: settingsWriter,
        readProgress: readProgress, writeProgress: writeProgress,
        list: list, write: write, read: read, remove: remove, dev: dev, autosaver: autosaver
    };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 5: Run the suite and see it pass**

Run: `node scripts/test-aura-saga-store.mjs`

Expected: exit code 0 and 7 lines that start with `PASS`.

- [ ] **Step 6: Run the whole AuraSaga chain and the Go guards**

Run: `npm run test:aura-saga`

Expected: exit code 0 and 260 lines that start with `PASS`.

Run: `go test ./ui -run "(?i)(AuraSaga)" -count=1`

Expected: exit code 0. The output ends with a line that starts with `ok` and names `aurago/ui`.

- [ ] **Step 7: Commit**

Run the graph check of section 0 first. `git diff --cached --name-only` must list only files of this task.

```bash
git add ui/js/desktop/apps/aura-saga/i18n.js ui/js/desktop/apps/aura-saga/save.js scripts/test-aura-saga-store.mjs
git diff --cached --name-only
git commit -m "feat(aura-saga): locale loading and saves" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- ui/js/desktop/apps/aura-saga/i18n.js ui/js/desktop/apps/aura-saga/save.js scripts/test-aura-saga-store.mjs
```
