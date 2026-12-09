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
    env.json('/3d/aura-saga/v1/probe/text/de.json', readTable('ui/3d/aura-saga/v1/probe/text/de.json'));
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
    assert.equal(story.tables[0]['saga.probe.title'], readTable('ui/3d/aura-saga/v1/probe/text/de.json')['saga.probe.title']);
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
