### Task 2: Command language: `words`, `sentence`, `offers`, the locale sources and their generator

Every button of the game writes a readable sentence into the command line, and that same sentence, typed by hand, must resolve to the same command. `words` reads interface text (with a story override and rotating variants), `sentence` builds a sentence for a command from the templates `saga.ui.cmd.*` and resolves typed text (meta words, then an exact match against the sentences on offer, then the parser of phase 1), and `offers` groups what the engine allows right now into what the widgets show.

The interface text lives in `assets/aura-saga/i18n/<locale>.json`. The generator merges it with the parser word lists of `assets/aura-saga/lexicon/` into the shipped file `ui/lang/aura-saga/<locale>.json`. This task adds English and German sources only and ships nothing yet: a folder under `ui/lang/` that holds `en.json` must hold all 16 locales, which Task 5 delivers. Contract: sections 1.2, 2.1 and 10.

**Files:**
- Modify: `ui/js/desktop/apps/aura-saga/words.js` (replaces the stub)
- Modify: `ui/js/desktop/apps/aura-saga/sentence.js` (replaces the stub)
- Modify: `ui/js/desktop/apps/aura-saga/offers.js` (replaces the stub)
- Create: `assets/aura-saga/i18n/en.json`
- Create: `assets/aura-saga/i18n/de.json`
- Modify: `scripts/aura-saga-i18n.mjs` (replaces the stub)
- Create: `scripts/aura-saga-sentence-scene.mjs`
- Test: `scripts/test-aura-saga-sentence.mjs`
- Test: `scripts/test-aura-saga-i18n.mjs`

- [ ] **Step 1: Write the failing sentence suite and its helper**

The helper builds a small synthetic scene and a `lang` for any locale; the locale suite uses it too.

File: `scripts/aura-saga-sentence-scene.mjs`

```js
// AuraSaga synthetic round-trip scene: invented names (Xolo thing, Brim person, Kesh item, Dravo destination) that
// collide with no lexicon word, and every command form of contract 2.1. Shared by the sentence and i18n suites.
import { readJson } from './aura-saga-test-kit.mjs';

const plain = (v) => JSON.parse(JSON.stringify(v));
const DIRS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw', 'up', 'down', 'in', 'out'];

const NAMES = {
    'saga.rt.place.dravo.name': 'Dravo',
    'saga.rt.thing.xolo.name': 'Xolo',
    'saga.rt.person.brim.name': 'Brim',
    'saga.rt.item.kesh.name': 'Kesh',
    'saga.rt.exit.pelo.name': 'Pelo',
    'saga.rt.meter.mut.name': 'Zeb',
    'saga.rt.meter.hid.name': 'Qor',
    'saga.rt.verb.vimo.name': 'Vimo',
    'saga.rt.verb.tuvo.name': 'Tuvo',
    'saga.rt.topic.brim.one.label': 'Aluma',
    'saga.rt.topic.brim.two.label': 'Berun'
};

function files() {
    const places = {
        hub: { image: 'hub', exits: { pelo: { to: 'fill' } }, things: ['xolo'], people: ['brim'] },
        yard: { image: 'yard', exits: { n: { to: 'dravo' }, s: { to: 'hub' } }, things: [], people: [] },
        dravo: { image: 'dravo', exits: { s: { to: 'yard' } }, things: [], people: [] },
        fill: { image: 'fill', exits: { s: { to: 'hub' } }, things: [], people: [] }
    };
    DIRS.forEach((d) => {
        places['dz_' + d] = { image: 'fill', exits: { s: { to: 'hub' } }, things: [], people: [] };
        places.hub.exits[d] = { to: 'dz_' + d };
    });
    return {
        story: {
            v: 1, id: 'rt', sourceLocale: 'en', start: { place: 'hub' },
            meters: { mut: { min: 0, max: 3, start: 1, hud: 'counter' }, hid: { min: 0, max: 3, start: 0, hud: 'hidden' } },
            sets: {}, slots: {}, items: ['kesh'], records: {},
            chapters: [{ id: 'tag', phases: ['morgen'] }],
            verbs: { vimo: { target: 'none' }, tuvo: { target: 'thing' } },
            endings: ['fin']
        },
        places,
        things: {
            xolo: {
                verbs: {
                    look: [{ say: 'default' }, { with: 'kesh', say: 'mit' }],
                    take: [{ do: [{ set: 'got' }] }, { with: 'kesh', do: [{ set: 'got2' }] }],
                    use: [{ say: 'use' }, { with: 'kesh', say: 'usewith' }],
                    talk: [{ say: 'tk' }, { with: 'kesh', say: 'tkwith' }],
                    give: [{ with: 'kesh', say: 'gx' }],
                    tuvo: [{ say: 'tu', cost: { mut: 2 } }, { with: 'kesh', say: 'tuwith' }]
                }
            },
            vimo: { verbs: { vimo: [{ say: 'vi', cost: { hid: 1 } }] } }
        },
        people: {
            brim: {
                dialogue: 'brim',
                verbs: { talk: [{ with: 'kesh', say: 'tw' }], give: [{ with: 'kesh', say: 'gv' }], look: [{ with: 'kesh', say: 'lw' }] }
            }
        },
        dialogue: { brim: { greet: [{ say: 'hi' }], topics: [{ id: 'one', lines: 1 }, { id: 'two', lines: 1 }] } },
        beats: {},
        rules: [],
        windows: {},
        ai: { tone: 'calm', world: ['A yard.'], persons: {}, windows: {}, secrets: [] }
    };
}

// Returns { pack, states: { explore, yard, talk }, tables } for a loaded core `SG`.
export function syntheticScene(SG) {
    const pack = SG.pack.build(files());
    const start = plain(SG.state.initial(pack, 'rt'));
    start.items = ['kesh'];
    const yard = Object.assign(plain(start), { place: 'yard' });
    const talk = Object.assign(plain(start), { talk: { person: 'brim' } });
    return { pack, states: { explore: start, yard, talk }, tables: [Object.assign({}, NAMES)] };
}

// The story-locale lang of a locale: its UI source and lexicon source merged (what the generator writes).
export function localeLang(SG, locale, tables) {
    const ui = Object.assign({}, readJson(`assets/aura-saga/i18n/${locale}.json`), readJson(`assets/aura-saga/lexicon/${locale}.json`));
    return SG.words.lang(locale, ui, tables);
}
```

File: `scripts/test-aura-saga-sentence.mjs`

```js
// AuraSaga sentence suite: words, command sentences, matching, meta words, resolving, probe walks and offers.
import assert from 'node:assert/strict';
import { loadCore, check, summary, readJson, readPackFiles, probeLang, scanCore } from './aura-saga-test-kit.mjs';
import { syntheticScene, localeLang } from './aura-saga-sentence-scene.mjs';

const SG = loadCore(['core', 'pack', 'rules', 'text', 'world', 'state', 'dialogue', 'commands', 'engine', 'triggers', 'lexicon',
    'parser', 'director', 'words', 'sentence', 'offers']);
const plain = (v) => JSON.parse(JSON.stringify(v));
const probePack = SG.pack.build(readPackFiles('ui/3d/aura-saga/v1/probe'));
const scene = syntheticScene(SG);
const langOf = (locale, extra) => localeLang(SG, locale, [Object.assign({}, scene.tables[0], extra || {})]);
const ctxOf = (lang, state) => ({ pack: scene.pack, state, lang });
const cmdsOf = (state) => SG.commands.list(scene.pack, state);

for (const name of ['words', 'sentence', 'offers']) {
    assert.deepEqual(scanCore(name), [], name + ' breaks the core scan rules');
}

await check('fill is single pass, caps values, keeps unknown placeholders', () => {
    assert.equal(SG.words.fill('a {x} b {y}', { x: 'one', y: 2 }), 'a one b 2');
    // A value that looks like a placeholder is not expanded again (braces are stripped from values).
    const again = SG.words.fill('{a}', { a: '{b}', b: 'SECOND' });
    assert.notEqual(again, 'SECOND');
    assert.equal(again, 'b');
    assert.equal(SG.words.fill('{a}', { a: 'x'.repeat(300) }).length, 200);
    assert.equal(SG.words.fill('{a} {b}', { a: 'x' }), 'x {b}');
    assert.equal(SG.words.fill('{a}', { a: { no: 1 } }), '{a}');
    assert.equal(SG.words.fill('{a}', { a: NaN }), '{a}');
    assert.equal(SG.words.fill('{a}', { a: Infinity }), '{a}');
    assert.equal(SG.words.fill('{a}', { a: null }), '{a}');
    assert.equal(SG.words.fill('{toString}', {}), '{toString}');
});

await check('story override and variant rotation', () => {
    const base = probeLang(SG);
    const over = SG.words.lang('de', base.ui, [{ 'saga.probe.ui.parse.none': 'Eigen 1', 'saga.probe.ui.parse.none_2': 'Eigen 2' }]);
    assert.equal(SG.words.ui(over, probePack, 'parse.none'), 'Eigen 1');
    assert.equal(SG.words.ui(over, probePack, 'saga.ui.parse.none'), 'Eigen 1');
    assert.equal(SG.words.ui(base, probePack, 'parse.none'), base.ui['saga.ui.parse.none']);
    assert.equal(SG.words.ui(over, probePack, 'parse.many'), base.ui['saga.ui.parse.many']);
    assert.deepEqual([0, 1, 2, 3].map((n) => SG.words.variant(over, probePack, 'parse.none', n)), ['Eigen 1', 'Eigen 2', 'Eigen 1', 'Eigen 2']);
    const own = [0, 1, 2, 3, 4].map((n) => SG.words.variant(base, probePack, 'parse.none', n));
    assert.equal(new Set(own.slice(0, 4)).size, 4);
    assert.equal(own[4], own[0]);
    assert.equal(SG.words.variant(base, probePack, 'parse.none', -1), own[3]);
    assert.equal(SG.words.variant(base, null, 'parse.many', 5), base.ui['saga.ui.parse.many']);
    assert.equal(SG.words.ui(base, probePack, 'talk.with', { name: 'Kai' }).includes('Kai'), true);
    assert.equal(SG.words.ui(base, probePack, 'no.such.key'), '');
    assert.equal(SG.words.has(base, probePack, 'saga.ui.parse.none'), true);
    assert.equal(SG.words.has(base, probePack, 'saga.ui.no.such'), false);
    assert.equal(SG.words.has(base, probePack, 'saga.probe.place.steg.name'), true);
    assert.equal(SG.words.has(base, probePack, 'saga.probe.place.nowhere.name'), false);
    assert.equal(SG.words.name(base, probePack, 'person', 'faehrmann'), 'Der Fährmann');
    assert.equal(SG.words.name(base, probePack, 'person', 'nobody'), 'nobody');
});

await check('articles stripped from leading word only', () => {
    const de = langOf('de');
    const en = langOf('en');
    assert.equal(SG.words.bare(de, 'Der Fährmann'), 'Fährmann');
    assert.equal(SG.words.bare(de, 'die kleine Glocke'), 'kleine Glocke');
    assert.equal(SG.words.bare(de, 'Derby'), 'Derby');
    assert.equal(SG.words.bare(de, 'Fährmann der Nacht'), 'Fährmann der Nacht');
    assert.equal(SG.words.bare(de, 'Die'), 'Die');
    assert.equal(SG.words.bare(en, 'The Ferry'), 'Ferry');
    assert.equal(SG.words.bare(en, 'Another bell'), 'Another bell');
    const fr = SG.words.lang('fr', { 'saga.ui.cmd.articles': "le|la|l'" }, []);
    assert.equal(SG.words.bare(fr, "L'épée"), 'épée');
    assert.equal(SG.words.bare(fr, 'La clef'), 'clef');
    assert.equal(SG.words.bare(fr, 'Lampe'), 'Lampe');
});

await check('build covers every command form', () => {
    const en = langOf('en');
    const want = {
        explore: {
            'go:n': 'go north', 'go:up': 'go up', 'go:pelo': 'Pelo', look: 'look around', 'look:xolo': 'examine Xolo',
            'look:brim': 'examine Brim', 'look:kesh': 'examine Kesh', 'take:xolo': 'take Xolo', 'use:xolo': 'use Xolo',
            'talk:brim': 'talk to Brim', 'talk:xolo': 'talk to Xolo', 'use:xolo>kesh': 'use Kesh on Xolo',
            'give:brim>kesh': 'give Kesh to Brim', 'look:xolo>kesh': 'examine Xolo with Kesh',
            'take:xolo>kesh': 'take Xolo with Kesh', 'talk:xolo>kesh': 'talk to Xolo about Kesh',
            vimo: 'Vimo', 'tuvo:xolo': 'Tuvo Xolo', 'tuvo:xolo>kesh': 'Tuvo Xolo with Kesh'
        },
        yard: { 'go:n': 'go to Dravo', 'go:s': 'go south' },
        talk: { 'topic:one': 'Aluma', 'topic:two': 'Berun', leave: 'goodbye' }
    };
    for (const [name, table] of Object.entries(want)) {
        const ctx = ctxOf(en, scene.states[name]);
        const list = cmdsOf(scene.states[name]);
        for (const [id, text] of Object.entries(table)) {
            const cmd = SG.commands.find(list, id);
            assert.ok(cmd, `${name}: ${id} is not listed`);
            assert.equal(SG.sentence.build(ctx, cmd), text, `${name} ${id}`);
        }
        for (const c of list) assert.ok(SG.sentence.build(ctx, c), `${name}: ${c.id} has no sentence`);
    }
    // Slot forms and a choose label come from the probe and from the names list.
    const de = probeLang(SG);
    const put = plain(SG.state.initial(probePack, 's'));
    put.flags.found_lampe = true;
    const pctx = { pack: probePack, state: put, lang: de };
    assert.equal(SG.sentence.build(pctx, { id: 'slot:tasche+lampe' }), 'stecke Sturmlampe in Tasche');
    assert.equal(SG.sentence.build(pctx, { id: 'slot:tasche-lampe' }), 'nimm Sturmlampe aus Tasche');
    const names = [{ kind: 'choice', id: 'o1', names: ['Ja, bitte|ja'] }];
    assert.equal(SG.sentence.build(Object.assign({ names: names }, pctx), { id: 'choose:o1' }), 'Ja, bitte');
    assert.equal(SG.sentence.build(pctx, { id: 'look:faehrmann' }), 'untersuche Fährmann');
    assert.deepEqual(plain(SG.sentence.split('use:kiste>schluessel')),
        { verb: 'use', target: 'kiste', with: 'schluessel', dir: null, slot: null, item: null, op: null, topic: null, choice: null });
    assert.equal(SG.sentence.split('slot:tasche-lampe').op, 'remove');
    assert.equal(SG.sentence.split('go:boat').dir, 'boat');
    assert.equal(SG.sentence.labelOf(ctxOf(en, scene.states.yard), { id: 'go:n', to: 'dravo' }), 'Dravo');
    assert.equal(SG.sentence.labelOf(ctxOf(en, scene.states.explore), { id: 'take:xolo' }), 'Take');
});

await check('go uses destination name only when unique and free of direction words', () => {
    const goOf = (extra, locale) => {
        const lang = langOf(locale || 'en', extra);
        const state = scene.states.explore;
        return SG.sentence.build(ctxOf(lang, state), SG.commands.find(cmdsOf(state), 'go:n'));
    };
    assert.equal(goOf({ 'saga.rt.place.dz_n.name': 'Moro' }), 'go to Moro');
    assert.equal(goOf({ 'saga.rt.place.dz_n.name': 'Das Moro' }, 'de'), 'gehe zu Moro');
    assert.equal(goOf({}), 'go north');
    // Two exits with the same destination name: the direction form for both.
    assert.equal(goOf({ 'saga.rt.place.dz_n.name': 'Moro', 'saga.rt.place.dz_e.name': 'Moro' }), 'go north');
    // The name equals a visible entity name.
    assert.equal(goOf({ 'saga.rt.place.dz_n.name': 'Xolo' }), 'go north');
    // The name holds a direction word, a go word or a verb word.
    assert.equal(goOf({ 'saga.rt.place.dz_n.name': 'North Moro' }), 'go north');
    assert.equal(goOf({ 'saga.rt.place.dz_n.name': 'Moro Walk' }), 'go north');
    assert.equal(goOf({ 'saga.rt.place.dz_n.name': 'Moro Look' }), 'go north');
    assert.equal(goOf({ 'saga.rt.place.dz_n.name': 'Norden' }, 'de'), 'gehe nordwärts');
});

await check('match ignores case, punctuation and umlaut spelling; equal sentences give many', () => {
    const de = langOf('de');
    const state = scene.states.explore;
    const list = cmdsOf(state);
    const ctx = ctxOf(de, state);
    assert.equal(SG.sentence.match(ctx, '  UNTERSUCHE   xolo!! ', list), 'look:xolo');
    assert.equal(SG.sentence.match(ctx, 'untersuche xolo, bitte', list), null);
    assert.equal(SG.sentence.match(ctx, '', list), null);
    // Umlaut spelling on the probe: Fährbuch, Faehrbuch and FÄHRBUCH are the same sentence.
    const pde = probeLang(SG);
    const house = plain(SG.state.initial(probePack, 'p'));
    house.place = 'haus';
    const pctx = { pack: probePack, state: house, lang: pde };
    const plist = SG.commands.list(probePack, house);
    assert.equal(SG.sentence.match(pctx, 'untersuche Fährbuch', plist), 'look:buch');
    assert.equal(SG.sentence.match(pctx, 'Untersuche Faehrbuch.', plist), 'look:buch');
    assert.equal(SG.sentence.match(pctx, 'UNTERSUCHE FÄHRBUCH', plist), 'look:buch');
    // Two commands with one sentence: no single id, resolve lists both.
    const twin = langOf('en', { 'saga.rt.thing.xolo.name': 'Brim' });
    const tctx = ctxOf(twin, state);
    assert.equal(SG.sentence.match(tctx, 'examine Brim', list), null);
    const r = plain(SG.sentence.resolve(tctx, 'examine Brim', list, SG.commands.names(scene.pack, state, twin.tables)));
    assert.deepEqual(r, { kind: 'many', ids: ['look:xolo', 'look:brim'] });
    // Nospace languages ignore spaces.
    const ja = SG.words.lang('ja', Object.assign({}, readJson('assets/aura-saga/lexicon/ja.json'), { 'saga.ui.cmd.look_at': '{target}を調べる' }),
        [{ 'saga.rt.thing.xolo.name': 'ゾロ' }]);
    assert.equal(SG.sentence.match({ pack: scene.pack, state: state, lang: ja }, 'ゾロ を 調べる', list), 'look:xolo');
});

await check('meta words resolve before parser; empty input gives null', () => {
    const de = langOf('de');
    assert.equal(SG.sentence.meta(de, 'Inventar'), 'inventory');
    assert.equal(SG.sentence.meta(de, ' j '), 'journal');
    assert.equal(SG.sentence.meta(de, 'Speichern!'), 'save');
    assert.equal(SG.sentence.meta(de, 'laden'), 'load');
    assert.equal(SG.sentence.meta(de, 'Menü'), 'menu');
    assert.equal(SG.sentence.meta(de, 'MENUE'), 'menu');
    assert.equal(SG.sentence.meta(de, 'hilfe'), 'help');
    assert.equal(SG.sentence.meta(de, 'nochmal'), 'again');
    assert.equal(SG.sentence.meta(de, 'inventar xolo'), null);
    assert.equal(SG.sentence.meta(de, ''), null);
    assert.equal(SG.sentence.meta(de, '   '), null);
    assert.equal(SG.sentence.meta(de, '?!'), null);
    assert.equal(SG.sentence.meta(SG.words.lang('de', { 'saga.ui.meta.help': '|hilfe|' }, []), ''), null);
    assert.equal(SG.sentence.meta(SG.words.lang('de', {}, []), 'hilfe'), null);
    // A thing named like a meta word still loses to the meta word.
    const clash = langOf('de', { 'saga.rt.thing.xolo.name': 'Hilfe' });
    const state = scene.states.explore;
    const ctx = ctxOf(clash, state);
    const r = SG.sentence.resolve(ctx, 'hilfe', cmdsOf(state), SG.commands.names(scene.pack, state, clash.tables));
    assert.deepEqual(plain(r), { kind: 'meta', id: 'help' });
});

await check('resolve order meta, match, parser; shown sentence reports via match', () => {
    for (const locale of ['de', 'en']) {
        const lang = langOf(locale);
        for (const [name, state] of Object.entries(scene.states)) {
            const list = cmdsOf(state);
            const names = SG.commands.names(scene.pack, state, lang.tables);
            const ctx = ctxOf(lang, state);
            for (const c of list) {
                const r = plain(SG.sentence.resolve(ctx, SG.sentence.build(ctx, c), list, names));
                assert.deepEqual(r, { kind: 'one', id: c.id, via: 'match' }, `${locale} ${name} ${c.id}`);
            }
        }
    }
    const de = langOf('de');
    const state = scene.states.explore;
    const list = cmdsOf(state);
    const names = SG.commands.names(scene.pack, state, de.tables);
    const ctx = ctxOf(de, state);
    const res = (text) => plain(SG.sentence.resolve(ctx, text, list, names));
    assert.deepEqual(res('Hilfe'), { kind: 'meta', id: 'help' });
    assert.deepEqual(res('schau Xolo an'), { kind: 'one', id: 'look:xolo', via: 'parser' });
    assert.deepEqual(res('xyzzy plugh'), { kind: 'none', why: 'parse' });
    assert.deepEqual(res(''), { kind: 'none', why: 'empty' });
    assert.deepEqual(res('?!'), { kind: 'none', why: 'empty' });
    assert.deepEqual(res('a'.repeat(201)), { kind: 'none', why: 'long' });
    assert.notEqual(res('a'.repeat(200)).why, 'long');
    assert.deepEqual(res(42), { kind: 'none', why: 'empty' });
});

// ---- probe walks ------------------------------------------------------------------------------

function lcg(seed) {
    let s = seed >>> 0;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

// Applies a command and settles any AI window through its hand-written fallback (first option).
function stepOn(state, id) {
    const res = SG.engine.apply(probePack, state, id);
    let next = res.state;
    let windows = plain(res.events).filter((e) => e.t === 'window');
    for (let guard = 0; windows.length && guard < 4; guard += 1) {
        const fb = plain(SG.director.pickFallback(probePack, next, windows[0].id));
        if (!fb || !fb.id) break;
        const opt = fb.options[0] || null;
        const out = SG.engine.applyOption(probePack, next, windows[0].id, { bundle: opt ? opt.bundle : null, fallback: fb.id, fact: null });
        next = out.state;
        windows = plain(out.events).filter((e) => e.t === 'window');
    }
    return next;
}

await check('parser round trip probe walks de', () => {
    const lang = probeLang(SG);
    let checked = 0;
    const modes = new Set();
    for (const seed of [11, 23, 47]) {
        const rand = lcg(seed);
        let state = SG.engine.start(probePack, 'walk-' + seed).state;
        for (let turn = 0; turn < 60; turn += 1) {
            const list = SG.commands.list(probePack, state);
            if (!list.length) {
                state = SG.engine.start(probePack, 'walk-' + seed + '-' + turn).state;
                continue;
            }
            modes.add(state.beat ? 'beat' : (state.talk ? 'talk' : 'explore'));
            const names = SG.commands.names(probePack, state, lang.tables);
            const ctx = { pack: probePack, state, lang };
            for (const c of list) {
                const sentence = SG.sentence.build(ctx, c);
                assert.ok(sentence, `seed ${seed} turn ${turn}: ${c.id} has no sentence`);
                const viaResolve = plain(SG.sentence.resolve(ctx, sentence, list, names));
                assert.deepEqual(viaResolve, { kind: 'one', id: c.id, via: 'match' }, `seed ${seed} turn ${turn}: "${sentence}"`);
                if (c.verb !== 'slot') {
                    const parsed = plain(SG.parser.parse(sentence, lang.lex, list, names));
                    assert.deepEqual(parsed, { kind: 'one', id: c.id }, `seed ${seed} turn ${turn}: parser on "${sentence}"`);
                }
                checked += 1;
            }
            const enabled = list.filter((c) => c.enabled);
            const pick = enabled.length ? enabled[Math.floor(rand() * enabled.length)] : list[0];
            state = stepOn(state, pick.id);
        }
    }
    assert.ok(checked > 300, 'only ' + checked + ' sentences were checked');
    assert.ok(modes.has('explore'), 'the walks never reached explore mode');
});

// ---- offers -----------------------------------------------------------------------------------
const eq = (a, b, m) => assert.deepEqual(plain(a), b, m);

const offersOf = (locale, state, extra) => SG.offers.build(ctxOf(langOf(locale, extra), state));
const exploreSet = () => offersOf('en', scene.states.explore);
const ref = (kind, id) => ({ kind, id });

await check('offers group modes explore talk beat ended', () => {
    const set = exploreSet();
    assert.equal(set.mode, 'explore');
    assert.equal(set.look.id, 'look');
    assert.equal(set.look.sentence, 'look around');
    assert.equal(set.look.label, 'Look around');
    assert.equal(set.exits.length, 13);
    const pelo = set.exits.find((e) => e.dir === 'pelo');
    eq([pelo.custom, pelo.to, pelo.id], [true, 'fill', 'go:pelo']);
    assert.equal(set.exits.find((e) => e.dir === 'n').custom, false);
    assert.equal(offersOf('en', scene.states.yard).exits.find((e) => e.dir === 'n').toName, 'Dravo');
    eq(set.things.map((e) => e.id), ['xolo']);
    assert.equal(set.things[0].name, 'Xolo');
    assert.equal(set.things[0].primary.id, 'look:xolo');
    assert.equal(SG.offers.primary(set.things[0]).sentence, 'examine Xolo');
    assert.equal(set.people[0].primary.id, 'talk:brim');
    assert.equal(set.items[0].primary.id, 'look:kesh');
    assert.ok(set.items[0].verbs.some((o) => o.id === 'use:xolo>kesh'));
    eq(set.verbs.map((v) => v.verb), ['look', 'take', 'use', 'talk', 'give', 'tuvo']);
    eq(set.verbs.map((v) => v.any), [true, true, true, true, true, true]);
    assert.equal(set.verbs.find((v) => v.verb === 'give').needs, 'item');
    assert.equal(set.verbs.find((v) => v.verb === 'tuvo').label, 'Tuvo');
    eq(set.storyVerbs.map((o) => o.id), ['vimo']);
    eq([set.topics.length, set.choices.length, set.leave], [0, 0, null]);
    eq(Object.keys(plain(set)).sort(),
        ['choices', 'exits', 'items', 'leave', 'look', 'mode', 'people', 'slots', 'storyVerbs', 'things', 'topics', 'verbs']);
    // Talk.
    const talk = offersOf('en', scene.states.talk);
    assert.equal(talk.mode, 'talk');
    eq(talk.topics.map((o) => [o.id, o.label, o.sentence]), [['topic:one', 'Aluma', 'Aluma'], ['topic:two', 'Berun', 'Berun']]);
    eq([talk.leave.id, talk.leave.sentence, talk.leave.label], ['leave', 'goodbye', 'Leave']);
    eq([talk.exits.length, talk.things.length, talk.look], [0, 0, null]);
    // Beat and ended on the probe.
    const lang = probeLang(SG);
    const explore = SG.engine.start(probePack, 'modes').state;
    const start = stepOn(stepOn(explore, 'go:n'), 'use:buch');
    const beat = SG.offers.build({ pack: probePack, state: start, lang });
    assert.equal(beat.mode, 'beat');
    assert.ok(beat.choices.length >= 1 && beat.choices.every((o) => o.id.startsWith('choose:') && o.label));
    assert.equal(beat.exits.length, 0);
    const ended = plain(start);
    ended.beat = null;
    ended.ending = 'ueberfahrt';
    const done = SG.offers.build({ pack: probePack, state: ended, lang });
    eq([done.mode, done.exits.length, done.choices.length, done.look, done.leave], ['ended', 0, 0, null, null]);
    // The slot group of the probe.
    const slotState = plain(explore);
    slotState.beat = null;
    slotState.flags.found_lampe = true;
    slotState.flags.found_brief = true;
    slotState.slots.tasche = ['brief'];
    const slots = SG.offers.build({ pack: probePack, state: slotState, lang }).slots;
    assert.equal(slots.length, 1);
    eq([slots[0].slot, slots[0].name, slots[0].cap, slots[0].used], ['tasche', 'Tasche', 2, 1]);
    eq(slots[0].items.map((i) => [i.id, i.inSlot, i.offer.id]), [['brief', true, 'slot:tasche-brief'], ['lampe', false, 'slot:tasche+lampe']]);
});

await check('why closed, cost, full; cost text names the meter, hidden meter generic', () => {
    const en = langOf('en');
    const ctx = ctxOf(en, scene.states.explore);
    const list = cmdsOf(scene.states.explore);
    const tuvo = SG.commands.find(list, 'tuvo:xolo');
    assert.equal(tuvo.enabled, false);
    assert.equal(SG.offers.why(scene.pack, scene.states.explore, tuvo), 'cost');
    assert.equal(SG.offers.why(scene.pack, scene.states.explore, SG.commands.find(list, 'look:xolo')), null);
    const set = exploreSet();
    const offer = set.things[0].verbs.find((o) => o.id === 'tuvo:xolo');
    eq([offer.enabled, offer.why, offer.whyText], [false, 'cost', 'Not enough Zeb']);
    eq([offer.cost, offer.costText], [{ mut: 2 }, 'Zeb −2']);
    const vimo = set.storyVerbs[0];
    eq([vimo.why, vimo.costText], ['cost', 'costs something']);
    assert.equal(vimo.whyText, SG.words.ui(en, scene.pack, 'refuse.cost'));
    eq([set.look.cost, set.look.costText, set.look.why, set.look.whyText, set.look.enabled], [null, '', null, '', true]);
    assert.equal(SG.offers.costText(ctx, { mut: 1, hid: 1 }), 'Zeb −1, costs something');
    assert.equal(SG.offers.costText(ctx, null), '');
    assert.equal(SG.offers.costText(ctx, {}), '');
    // Closed: the probe's house is open at dusk only.
    const lang = probeLang(SG);
    const night = plain(SG.engine.start(probePack, 'closed').state);
    night.beat = null;
    night.place = 'steg';
    night.phase = 1;
    const go = SG.commands.find(SG.commands.list(probePack, night), 'go:n');
    assert.equal(go.enabled, false);
    assert.equal(SG.offers.why(probePack, night, go), 'closed');
    const exit = SG.offers.build({ pack: probePack, state: night, lang }).exits.find((e) => e.dir === 'n');
    eq([exit.why, exit.whyText, exit.enabled], ['closed', 'Vorerst geschlossen', false]);
    // Full: the slot holds its cap.
    const full = plain(night);
    full.flags.found_muschel = true;
    full.slots.tasche = ['brief', 'lampe'];
    const put = SG.commands.find(SG.commands.list(probePack, full), 'slot:tasche+muschel');
    assert.equal(SG.offers.why(probePack, full, put), 'full');
    const fullSet = SG.offers.build({ pack: probePack, state: full, lang });
    const shell = fullSet.slots[0].items.find((i) => i.id === 'muschel');
    eq([shell.offer.why, shell.offer.whyText], ['full', 'Tasche ist voll']);
});

await check('pend use and give two-step', () => {
    const set = exploreSet();
    const ids = (r) => r.next.map((p) => p.kind + ':' + p.id).sort();
    const pend = (verb, picks) => plain(SG.offers.pend(set, verb, picks));
    // use: a thing finishes at once, an item waits for a target.
    let r = pend('use', []);
    eq([r.done, ids(r)], [null, ['item:kesh', 'thing:xolo']]);
    r = pend('use', [ref('thing', 'xolo')]);
    eq([r.done.id, r.sentence], ['use:xolo', 'use Xolo']);
    r = pend('use', [ref('item', 'kesh')]);
    eq([r.done, ids(r), r.sentence], [null, ['thing:xolo'], 'use Kesh on …']);
    r = pend('use', [ref('item', 'kesh'), ref('thing', 'xolo')]);
    eq([r.done.id, r.sentence], ['use:xolo>kesh', 'use Kesh on Xolo']);
    r = pend('use', ['kesh', 'xolo']);
    assert.equal(r.done.id, 'use:xolo>kesh');
    // give: an item waits for a person, a person waits for an item.
    r = pend('give', []);
    eq([r.done, ids(r), r.sentence], [null, ['item:kesh', 'person:brim', 'thing:xolo'], 'give … to …']);
    r = pend('give', [ref('item', 'kesh')]);
    eq([r.done, ids(r), r.sentence], [null, ['person:brim', 'thing:xolo'], 'give Kesh to …']);
    r = pend('give', [ref('person', 'brim')]);
    eq([r.done, ids(r), r.sentence], [null, ['item:kesh'], 'give … to Brim']);
    r = pend('give', [ref('person', 'brim'), ref('item', 'kesh')]);
    eq([r.done.id, r.sentence], ['give:brim>kesh', 'give Kesh to Brim']);
    // look, take and talk finish on the first pick; a story verb without target finishes at once.
    assert.equal(pend('look', [ref('person', 'brim')]).done.id, 'look:brim');
    assert.equal(pend('look', [ref('item', 'kesh')]).done.id, 'look:kesh');
    assert.equal(pend('take', [ref('thing', 'xolo')]).done.id, 'take:xolo');
    assert.equal(pend('talk', [ref('person', 'brim')]).done.id, 'talk:brim');
    eq(ids(pend('take', [])), ['item:kesh', 'thing:xolo']);
    r = pend('tuvo', [ref('thing', 'xolo'), ref('item', 'kesh')]);
    eq([r.done.id, r.blocked, r.sentence], ['tuvo:xolo>kesh', null, 'Tuvo Xolo with Kesh']);
    assert.equal(pend('use', [ref('thing', 'nowhere')]).done, null);
    // a pick that fits no offer of the verb is dropped; picks in the result are the accepted ones
    r = pend('tuvo', [ref('person', 'brim')]);
    eq([r.done, r.blocked, r.picks, ids(r)], [null, null, [], ['item:kesh', 'thing:xolo']]);
    r = pend('use', [ref('person', 'brim')]);
    eq([r.done, r.picks, ids(r)], [null, [], ['item:kesh', 'thing:xolo']]);
    r = pend('use', ['kesh', 'xolo']);
    eq(r.picks, [ref('item', 'kesh'), ref('thing', 'xolo')]);
    assert.equal(r.blocked, null);
    // a completed but disabled offer is not done: it is blocked and next stays as without the last pick
    r = pend('tuvo', [ref('thing', 'xolo')]);
    eq([r.done, r.blocked && r.blocked.id, r.blocked && r.blocked.why, r.blocked && r.blocked.whyText, r.sentence, r.picks, ids(r)],
        [null, 'tuvo:xolo', 'cost', 'Not enough Zeb', 'Tuvo Xolo', [ref('thing', 'xolo')], ['item:kesh', 'thing:xolo']]);
    r = pend('vimo', []);
    eq([r.done, r.blocked.id, r.blocked.why, r.sentence], [null, 'vimo', 'cost', 'Vimo']);
});

summary();
```

- [ ] **Step 2: Run the suite and see it fail**

There are no locale sources yet and `words`, `sentence` and `offers` are empty stubs.

Run: `node scripts/test-aura-saga-sentence.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL fill is single pass, caps values, keeps unknown placeholders`

- [ ] **Step 3: Write the English and German interface text**

Both files have the same 224 keys and the same placeholders. Keys under `saga.ui.cmd.` are the sentence templates.

File: `assets/aura-saga/i18n/en.json`

```json
{
  "saga.ui.app.name": "AuraSaga",
  "saga.ui.app.loading": "Opening the shelf…",
  "saga.ui.app.failed": "The shelf could not be opened.",
  "saga.ui.app.retry": "Try again",
  "saga.ui.app.storage_off": "This browser keeps no saves right now. Your progress lasts until the window closes.",
  "saga.ui.shelf.heading": "Choose a story",
  "saga.ui.shelf.begin": "Begin",
  "saga.ui.shelf.begin_again": "Press again to begin anew. The autosave will be replaced.",
  "saga.ui.shelf.resume": "Resume",
  "saga.ui.shelf.endings": "{found} of {total} endings",
  "saga.ui.shelf.endings_none": "No ending found yet",
  "saga.ui.shelf.last": "Last read {when}",
  "saga.ui.shelf.told_in": "Told in {language}",
  "saga.ui.shelf.test": "Test story",
  "saga.ui.shelf.coming": "More stories are being written.",
  "saga.ui.shelf.empty": "The shelf is empty.",
  "saga.ui.shelf.broken": "This story cannot be opened right now.",
  "saga.ui.shelf.settings": "Settings",
  "saga.ui.shelf.hint": "Arrow keys choose, Enter opens.",
  "saga.ui.load.story": "Opening {title}…",
  "saga.ui.load.pack_failed": "The pages of {title} would not open. Nothing was lost.",
  "saga.ui.load.text_failed": "The text of {title} could not be loaded.",
  "saga.ui.load.back": "Back to the shelf",
  "saga.ui.error.auto_damaged": "The autosave of this story is damaged. Begin again or load a page.",
  "saga.ui.input.label": "Command",
  "saga.ui.input.hint": "What do you do?",
  "saga.ui.input.hint_talk": "Ask something, or say goodbye.",
  "saga.ui.input.hint_choice": "Choose a line, or type it.",
  "saga.ui.input.hint_wait": "Enter reads on.",
  "saga.ui.input.hint_ending": "Enter returns to the shelf.",
  "saga.ui.area.here": "Here",
  "saga.ui.area.people": "People",
  "saga.ui.area.ways": "Ways",
  "saga.ui.area.carried": "Carried",
  "saga.ui.area.actions": "Actions",
  "saga.ui.chips.none": "Nothing here stands out.",
  "saga.ui.chips.hands_empty": "Your hands are empty.",
  "saga.ui.chips.no_way": "No way leads on from here.",
  "saga.ui.verb.look": "Look",
  "saga.ui.verb.take": "Take",
  "saga.ui.verb.use": "Use",
  "saga.ui.verb.talk": "Talk",
  "saga.ui.verb.give": "Give",
  "saga.ui.verb.look_around": "Look around",
  "saga.ui.verb.leave": "Leave",
  "saga.ui.dir.n": "north",
  "saga.ui.dir.ne": "northeast",
  "saga.ui.dir.e": "east",
  "saga.ui.dir.se": "southeast",
  "saga.ui.dir.s": "south",
  "saga.ui.dir.sw": "southwest",
  "saga.ui.dir.w": "west",
  "saga.ui.dir.nw": "northwest",
  "saga.ui.dir.up": "up",
  "saga.ui.dir.down": "down",
  "saga.ui.dir.in": "in",
  "saga.ui.dir.out": "out",
  "saga.ui.dir_short.n": "N",
  "saga.ui.dir_short.ne": "NE",
  "saga.ui.dir_short.e": "E",
  "saga.ui.dir_short.se": "SE",
  "saga.ui.dir_short.s": "S",
  "saga.ui.dir_short.sw": "SW",
  "saga.ui.dir_short.w": "W",
  "saga.ui.dir_short.nw": "NW",
  "saga.ui.dir_short.up": "Up",
  "saga.ui.dir_short.down": "Down",
  "saga.ui.dir_short.in": "In",
  "saga.ui.dir_short.out": "Out",
  "saga.ui.cmd.look": "look around",
  "saga.ui.cmd.look_at": "examine {target}",
  "saga.ui.cmd.look_with": "examine {target} with {item}",
  "saga.ui.cmd.take": "take {target}",
  "saga.ui.cmd.take_with": "take {target} with {item}",
  "saga.ui.cmd.use": "use {target}",
  "saga.ui.cmd.use_with": "use {item} on {target}",
  "saga.ui.cmd.talk": "talk to {target}",
  "saga.ui.cmd.talk_with": "talk to {target} about {item}",
  "saga.ui.cmd.give": "give {item} to {target}",
  "saga.ui.cmd.go_dir": "go {dir}",
  "saga.ui.cmd.go_to": "go to {place}",
  "saga.ui.cmd.go_exit": "{exit}",
  "saga.ui.cmd.verb": "{verb}",
  "saga.ui.cmd.verb_target": "{verb} {target}",
  "saga.ui.cmd.verb_with": "{verb} {target} with {item}",
  "saga.ui.cmd.leave": "goodbye",
  "saga.ui.cmd.slot_put": "put {item} in {slot}",
  "saga.ui.cmd.slot_remove": "take {item} out of {slot}",
  "saga.ui.cmd.articles": "the|a|an",
  "saga.ui.cmd.gap": "…",
  "saga.ui.meta.inventory": "inventory|inv|i",
  "saga.ui.meta.journal": "journal|notes|j",
  "saga.ui.meta.carried": "You carry: {items}.",
  "saga.ui.meta.save": "save",
  "saga.ui.meta.load": "load|restore",
  "saga.ui.meta.menu": "menu|pause",
  "saga.ui.meta.help": "help",
  "saga.ui.meta.again": "again|g",
  "saga.ui.help.1": "Type what you do in a few words: look around, go north, or take with the name of something you see.",
  "saga.ui.help.2": "Every button writes its command into the line, so you learn the words by watching.",
  "saga.ui.help.3": "Enter reads on, Esc opens the menu, numbers pick a line on a page.",
  "saga.ui.parse.none": "Nothing here answers to that.",
  "saga.ui.parse.none_2": "You turn the thought over, but it leads nowhere here.",
  "saga.ui.parse.none_3": "That is not something you can do here.",
  "saga.ui.parse.none_4": "The words find no hold in this place.",
  "saga.ui.parse.hint": "Within reach:",
  "saga.ui.parse.many": "Which do you mean?",
  "saga.ui.parse.talk": "{name} waits for a question they can answer.",
  "saga.ui.parse.talk_2": "{name} does not follow. Ask about something else.",
  "saga.ui.parse.choice": "Choose one of the lines on the page.",
  "saga.ui.parse.too_long": "Too many words at once. Try one action.",
  "saga.ui.parse.again_none": "There is nothing to repeat yet.",
  "saga.ui.refuse.exit": "There is no way in that direction.",
  "saga.ui.refuse.exit_2": "That way does not go anywhere.",
  "saga.ui.refuse.closed": "That way is shut for now.",
  "saga.ui.refuse.closed_2": "Not now. It is closed.",
  "saga.ui.refuse.cost": "You do not have enough left for that.",
  "saga.ui.refuse.cost_2": "That would cost more than you have.",
  "saga.ui.refuse.unknown": "That does nothing here.",
  "saga.ui.refuse.unknown_2": "Nothing comes of it.",
  "saga.ui.refuse.unknown_3": "That is not possible right now.",
  "saga.ui.refuse.target": "You cannot find that here.",
  "saga.ui.refuse.target_2": "That is not within reach.",
  "saga.ui.refuse.full": "There is no room left for that.",
  "saga.ui.refuse.full_2": "It will not fit. Something has to make room.",
  "saga.ui.mark.item_give": "Now carried: {name}",
  "saga.ui.mark.item_take": "No longer carried: {name}",
  "saga.ui.mark.learn": "Understood: {word}",
  "saga.ui.mark.slot_put": "Into {slot}: {name}",
  "saga.ui.mark.slot_remove": "Out of {slot}: {name}",
  "saga.ui.mark.record": "Written: {label}",
  "saga.ui.phase.passes": "Time passes.",
  "saga.ui.talk.with": "Talking with {name}",
  "saga.ui.talk.leave": "Leave",
  "saga.ui.talk.none": "{name} has nothing more to say for now.",
  "saga.ui.page.continue": "Read on",
  "saga.ui.page.cost": "Costs {cost}",
  "saga.ui.page.disabled": "Not possible: {why}",
  "saga.ui.hud.cost": "{meter} −{n}",
  "saga.ui.hud.cost_hidden": "costs something",
  "saga.ui.hud.meter": "{meter}: {value} of {max}",
  "saga.ui.hud.save_failed": "The last save did not stick.",
  "saga.ui.hud.storage_off": "Saves are off",
  "saga.ui.hud.menu": "Menu",
  "saga.ui.why.closed": "Closed for now",
  "saga.ui.why.cost": "Not enough {meter}",
  "saga.ui.why.full": "{slot} is full",
  "saga.ui.panel.words": "Words",
  "saga.ui.panel.words_count": "{known} of {total} understood",
  "saga.ui.panel.journal": "Journal",
  "saga.ui.panel.journal_empty": "Nothing noted yet.",
  "saga.ui.panel.records": "Records",
  "saga.ui.panel.record_unwritten": "Not yet written",
  "saga.ui.panel.slot_free": "free",
  "saga.ui.panel.slot_count": "{used} of {cap}",
  "saga.ui.word.unknown": "unknown sign",
  "saga.ui.menu.title": "Paused",
  "saga.ui.menu.resume": "Back to the story",
  "saga.ui.menu.save": "Save",
  "saga.ui.menu.load": "Load",
  "saga.ui.menu.settings": "Settings",
  "saga.ui.menu.help": "How to play",
  "saga.ui.menu.restart": "Begin again",
  "saga.ui.menu.restart_again": "Press again to begin again. The autosave will be replaced.",
  "saga.ui.menu.shelf": "Back to the shelf",
  "saga.ui.menu.back": "Back",
  "saga.ui.menu.hint": "Esc returns to the story.",
  "saga.ui.save.page": "Page {n}",
  "saga.ui.save.auto": "Autosave",
  "saga.ui.save.empty": "Empty page",
  "saga.ui.save.damaged": "This page is damaged and cannot be read.",
  "saga.ui.save.overwrite": "Press again to write over this page.",
  "saga.ui.save.done": "Written to page {n}.",
  "saga.ui.save.quota": "There is no room left to save. Free a page or clear the browser's site storage.",
  "saga.ui.save.failed": "The save did not work.",
  "saga.ui.save.off": "Saving is not possible in this browser right now.",
  "saga.ui.save.loaded": "You pick up where you left off.",
  "saga.ui.save.load_failed": "That page could not be read. Nothing has changed.",
  "saga.ui.save.title": "{place} · {meter} {value}",
  "saga.ui.save.title_place": "{place}",
  "saga.ui.set.title": "Settings",
  "saga.ui.set.music": "Music",
  "saga.ui.set.ambience": "Ambience",
  "saga.ui.set.sfx": "Sounds",
  "saga.ui.set.mute": "All sound",
  "saga.ui.set.on": "On",
  "saga.ui.set.off": "Off",
  "saga.ui.set.volume": "{value} %",
  "saga.ui.set.text_speed": "Text speed",
  "saga.ui.set.speed_slow": "Slow",
  "saga.ui.set.speed_normal": "Normal",
  "saga.ui.set.speed_fast": "Fast",
  "saga.ui.set.speed_instant": "Instant",
  "saga.ui.set.motion": "Motion",
  "saga.ui.set.motion_system": "As the system",
  "saga.ui.set.motion_full": "Full",
  "saga.ui.set.motion_reduced": "Reduced",
  "saga.ui.ending.label": "Ending",
  "saga.ui.ending.found": "{found} of {total} endings found",
  "saga.ui.ending.new": "A new ending",
  "saga.ui.ending.known": "Read before",
  "saga.ui.ending.locked": "Not yet found",
  "saga.ui.ending.again": "Begin again",
  "saga.ui.ending.shelf": "Back to the shelf",
  "saga.ui.a11y.stage": "Picture of the scene",
  "saga.ui.a11y.log": "Story text",
  "saga.ui.a11y.compass": "Ways out",
  "saga.ui.a11y.pending": "Choose a target for: {verb}",
  "saga.ui.lang.cs": "Czech",
  "saga.ui.lang.da": "Danish",
  "saga.ui.lang.de": "German",
  "saga.ui.lang.el": "Greek",
  "saga.ui.lang.en": "English",
  "saga.ui.lang.es": "Spanish",
  "saga.ui.lang.fr": "French",
  "saga.ui.lang.hi": "Hindi",
  "saga.ui.lang.it": "Italian",
  "saga.ui.lang.ja": "Japanese",
  "saga.ui.lang.nl": "Dutch",
  "saga.ui.lang.no": "Norwegian",
  "saga.ui.lang.pl": "Polish",
  "saga.ui.lang.pt": "Portuguese",
  "saga.ui.lang.sv": "Swedish",
  "saga.ui.lang.zh": "Chinese"
}
```

File: `assets/aura-saga/i18n/de.json`

```json
{
  "saga.ui.app.name": "AuraSaga",
  "saga.ui.app.loading": "Das Regal wird geöffnet…",
  "saga.ui.app.failed": "Das Regal ließ sich nicht öffnen.",
  "saga.ui.app.retry": "Noch einmal versuchen",
  "saga.ui.app.storage_off": "Dieser Browser speichert derzeit nichts. Dein Fortschritt bleibt, bis das Fenster geschlossen wird.",
  "saga.ui.shelf.heading": "Wähle eine Geschichte",
  "saga.ui.shelf.begin": "Beginnen",
  "saga.ui.shelf.begin_again": "Noch einmal drücken, um neu zu beginnen. Der Autospeicherstand wird ersetzt.",
  "saga.ui.shelf.resume": "Fortsetzen",
  "saga.ui.shelf.endings": "{found} von {total} Enden",
  "saga.ui.shelf.endings_none": "Noch kein Ende gefunden",
  "saga.ui.shelf.last": "Zuletzt gelesen: {when}",
  "saga.ui.shelf.told_in": "Erzählt auf {language}",
  "saga.ui.shelf.test": "Testgeschichte",
  "saga.ui.shelf.coming": "Weitere Geschichten werden noch geschrieben.",
  "saga.ui.shelf.empty": "Das Regal ist leer.",
  "saga.ui.shelf.broken": "Diese Geschichte lässt sich gerade nicht öffnen.",
  "saga.ui.shelf.settings": "Einstellungen",
  "saga.ui.shelf.hint": "Pfeiltasten wählen, Enter öffnet.",
  "saga.ui.load.story": "{title} wird geöffnet…",
  "saga.ui.load.pack_failed": "Die Seiten von {title} ließen sich nicht öffnen. Nichts ist verloren gegangen.",
  "saga.ui.load.text_failed": "Der Text von {title} konnte nicht geladen werden.",
  "saga.ui.load.back": "Zurück zum Regal",
  "saga.ui.error.auto_damaged": "Der Autospeicherstand dieser Geschichte ist beschädigt. Beginne neu oder lade eine Seite.",
  "saga.ui.input.label": "Befehl",
  "saga.ui.input.hint": "Was tust du?",
  "saga.ui.input.hint_talk": "Frage etwas oder verabschiede dich.",
  "saga.ui.input.hint_choice": "Wähle eine Zeile oder tippe sie.",
  "saga.ui.input.hint_wait": "Enter liest weiter.",
  "saga.ui.input.hint_ending": "Enter führt zurück zum Regal.",
  "saga.ui.area.here": "Hier",
  "saga.ui.area.people": "Personen",
  "saga.ui.area.ways": "Wege",
  "saga.ui.area.carried": "Bei dir",
  "saga.ui.area.actions": "Handlungen",
  "saga.ui.chips.none": "Hier fällt nichts weiter auf.",
  "saga.ui.chips.hands_empty": "Deine Hände sind leer.",
  "saga.ui.chips.no_way": "Von hier führt kein Weg weiter.",
  "saga.ui.verb.look": "Ansehen",
  "saga.ui.verb.take": "Nehmen",
  "saga.ui.verb.use": "Benutzen",
  "saga.ui.verb.talk": "Sprechen",
  "saga.ui.verb.give": "Geben",
  "saga.ui.verb.look_around": "Umsehen",
  "saga.ui.verb.leave": "Verabschieden",
  "saga.ui.dir.n": "nordwärts",
  "saga.ui.dir.ne": "nordöstlich",
  "saga.ui.dir.e": "ostwärts",
  "saga.ui.dir.se": "südöstlich",
  "saga.ui.dir.s": "südwärts",
  "saga.ui.dir.sw": "südwestlich",
  "saga.ui.dir.w": "westwärts",
  "saga.ui.dir.nw": "nordwestlich",
  "saga.ui.dir.up": "hinauf",
  "saga.ui.dir.down": "hinunter",
  "saga.ui.dir.in": "hinein",
  "saga.ui.dir.out": "hinaus",
  "saga.ui.dir_short.n": "N",
  "saga.ui.dir_short.ne": "NO",
  "saga.ui.dir_short.e": "O",
  "saga.ui.dir_short.se": "SO",
  "saga.ui.dir_short.s": "S",
  "saga.ui.dir_short.sw": "SW",
  "saga.ui.dir_short.w": "W",
  "saga.ui.dir_short.nw": "NW",
  "saga.ui.dir_short.up": "Hinauf",
  "saga.ui.dir_short.down": "Hinunter",
  "saga.ui.dir_short.in": "Hinein",
  "saga.ui.dir_short.out": "Hinaus",
  "saga.ui.cmd.look": "sieh dich um",
  "saga.ui.cmd.look_at": "untersuche {target}",
  "saga.ui.cmd.look_with": "untersuche {target} mit {item}",
  "saga.ui.cmd.take": "nimm {target}",
  "saga.ui.cmd.take_with": "nimm {target} mit {item}",
  "saga.ui.cmd.use": "benutze {target}",
  "saga.ui.cmd.use_with": "benutze {item} an {target}",
  "saga.ui.cmd.talk": "sprich mit {target}",
  "saga.ui.cmd.talk_with": "sprich mit {target} über {item}",
  "saga.ui.cmd.give": "gib {item} an {target}",
  "saga.ui.cmd.go_dir": "gehe {dir}",
  "saga.ui.cmd.go_to": "gehe zu {place}",
  "saga.ui.cmd.go_exit": "{exit}",
  "saga.ui.cmd.verb": "{verb}",
  "saga.ui.cmd.verb_target": "{verb} {target}",
  "saga.ui.cmd.verb_with": "{verb} {target} mit {item}",
  "saga.ui.cmd.leave": "auf wiedersehen",
  "saga.ui.cmd.slot_put": "stecke {item} in {slot}",
  "saga.ui.cmd.slot_remove": "nimm {item} aus {slot}",
  "saga.ui.cmd.articles": "der|die|das|den|dem|des|ein|eine|einen|einem|einer|eines",
  "saga.ui.cmd.gap": "…",
  "saga.ui.meta.inventory": "inventar|besitz|i",
  "saga.ui.meta.journal": "tagebuch|journal|notizen|j",
  "saga.ui.meta.carried": "Du trägst: {items}.",
  "saga.ui.meta.save": "speichern|sichern",
  "saga.ui.meta.load": "laden|wiederherstellen",
  "saga.ui.meta.menu": "menü|menu|pause",
  "saga.ui.meta.help": "hilfe",
  "saga.ui.meta.again": "nochmal|wiederholen|g",
  "saga.ui.help.1": "Tippe in wenigen Worten, was du tust: sieh dich um, gehe nordwärts, oder nimm etwas, das du siehst, mit seinem Namen.",
  "saga.ui.help.2": "Jede Schaltfläche schreibt ihren Befehl in die Zeile, so lernst du die Worte beim Zusehen.",
  "saga.ui.help.3": "Enter liest weiter, Esc öffnet das Menü, Zahlen wählen eine Zeile auf einer Seite.",
  "saga.ui.parse.none": "Darauf antwortet hier nichts.",
  "saga.ui.parse.none_2": "Du wendest den Gedanken hin und her, doch er führt hier zu nichts.",
  "saga.ui.parse.none_3": "Das lässt sich hier nicht tun.",
  "saga.ui.parse.none_4": "Die Worte finden an diesem Ort keinen Halt.",
  "saga.ui.parse.hint": "In Reichweite:",
  "saga.ui.parse.many": "Welches davon meinst du?",
  "saga.ui.parse.talk": "{name} wartet auf eine Frage, die sich beantworten lässt.",
  "saga.ui.parse.talk_2": "{name} versteht nicht. Frage nach etwas anderem.",
  "saga.ui.parse.choice": "Wähle eine der Zeilen auf der Seite.",
  "saga.ui.parse.too_long": "Zu viele Worte auf einmal. Versuche eine einzige Handlung.",
  "saga.ui.parse.again_none": "Es gibt noch nichts zu wiederholen.",
  "saga.ui.refuse.exit": "In dieser Richtung führt kein Weg weiter.",
  "saga.ui.refuse.exit_2": "Dieser Weg führt nirgendwohin.",
  "saga.ui.refuse.closed": "Dieser Weg ist vorerst versperrt.",
  "saga.ui.refuse.closed_2": "Jetzt nicht. Es ist verschlossen.",
  "saga.ui.refuse.cost": "Dafür bleibt dir nicht genug.",
  "saga.ui.refuse.cost_2": "Das würde mehr kosten, als du hast.",
  "saga.ui.refuse.unknown": "Das bewirkt hier nichts.",
  "saga.ui.refuse.unknown_2": "Es kommt nichts dabei heraus.",
  "saga.ui.refuse.unknown_3": "Das geht im Augenblick nicht.",
  "saga.ui.refuse.target": "Das findest du hier nicht.",
  "saga.ui.refuse.target_2": "Das liegt nicht in Reichweite.",
  "saga.ui.refuse.full": "Dafür ist kein Platz mehr.",
  "saga.ui.refuse.full_2": "Es passt nicht hinein. Etwas muss erst Platz machen.",
  "saga.ui.mark.item_give": "Nun bei dir: {name}",
  "saga.ui.mark.item_take": "Nicht mehr bei dir: {name}",
  "saga.ui.mark.learn": "Verstanden: {word}",
  "saga.ui.mark.slot_put": "In {slot}: {name}",
  "saga.ui.mark.slot_remove": "Aus {slot}: {name}",
  "saga.ui.mark.record": "Aufgeschrieben: {label}",
  "saga.ui.phase.passes": "Die Zeit vergeht.",
  "saga.ui.talk.with": "Im Gespräch: {name}",
  "saga.ui.talk.leave": "Verabschieden",
  "saga.ui.talk.none": "{name} hat vorerst nichts mehr zu sagen.",
  "saga.ui.page.continue": "Weiterlesen",
  "saga.ui.page.cost": "Kostet {cost}",
  "saga.ui.page.disabled": "Nicht möglich: {why}",
  "saga.ui.hud.cost": "{meter} −{n}",
  "saga.ui.hud.cost_hidden": "kostet etwas",
  "saga.ui.hud.meter": "{meter}: {value} von {max}",
  "saga.ui.hud.save_failed": "Das letzte Speichern ist nicht gelungen.",
  "saga.ui.hud.storage_off": "Speichern ist aus",
  "saga.ui.hud.menu": "Menü",
  "saga.ui.why.closed": "Vorerst geschlossen",
  "saga.ui.why.cost": "Nicht genug {meter}",
  "saga.ui.why.full": "{slot} ist voll",
  "saga.ui.panel.words": "Worte",
  "saga.ui.panel.words_count": "{known} von {total} verstanden",
  "saga.ui.panel.journal": "Tagebuch",
  "saga.ui.panel.journal_empty": "Noch nichts notiert.",
  "saga.ui.panel.records": "Aufzeichnungen",
  "saga.ui.panel.record_unwritten": "Noch nicht geschrieben",
  "saga.ui.panel.slot_free": "frei",
  "saga.ui.panel.slot_count": "{used} von {cap}",
  "saga.ui.word.unknown": "unbekanntes Zeichen",
  "saga.ui.menu.title": "Pause",
  "saga.ui.menu.resume": "Zurück zur Geschichte",
  "saga.ui.menu.save": "Speichern",
  "saga.ui.menu.load": "Laden",
  "saga.ui.menu.settings": "Einstellungen",
  "saga.ui.menu.help": "Spielhilfe",
  "saga.ui.menu.restart": "Neu beginnen",
  "saga.ui.menu.restart_again": "Noch einmal drücken, um neu zu beginnen. Der Autospeicherstand wird ersetzt.",
  "saga.ui.menu.shelf": "Zurück zum Regal",
  "saga.ui.menu.back": "Zurück",
  "saga.ui.menu.hint": "Esc führt zurück zur Geschichte.",
  "saga.ui.save.page": "Seite {n}",
  "saga.ui.save.auto": "Autospeicherstand",
  "saga.ui.save.empty": "Leere Seite",
  "saga.ui.save.damaged": "Diese Seite ist beschädigt und lässt sich nicht lesen.",
  "saga.ui.save.overwrite": "Noch einmal drücken, um diese Seite zu überschreiben.",
  "saga.ui.save.done": "Auf Seite {n} geschrieben.",
  "saga.ui.save.quota": "Zum Speichern ist kein Platz mehr. Gib eine Seite frei oder leere den Websitespeicher des Browsers.",
  "saga.ui.save.failed": "Das Speichern hat nicht geklappt.",
  "saga.ui.save.off": "Speichern ist in diesem Browser gerade nicht möglich.",
  "saga.ui.save.loaded": "Du machst dort weiter, wo du aufgehört hast.",
  "saga.ui.save.load_failed": "Diese Seite ließ sich nicht lesen. Nichts hat sich geändert.",
  "saga.ui.save.title": "{place} · {meter} {value}",
  "saga.ui.save.title_place": "{place}",
  "saga.ui.set.title": "Einstellungen",
  "saga.ui.set.music": "Musik",
  "saga.ui.set.ambience": "Umgebungsklang",
  "saga.ui.set.sfx": "Geräusche",
  "saga.ui.set.mute": "Aller Ton",
  "saga.ui.set.on": "An",
  "saga.ui.set.off": "Aus",
  "saga.ui.set.volume": "{value} %",
  "saga.ui.set.text_speed": "Textgeschwindigkeit",
  "saga.ui.set.speed_slow": "Langsam",
  "saga.ui.set.speed_normal": "Normal",
  "saga.ui.set.speed_fast": "Schnell",
  "saga.ui.set.speed_instant": "Sofort",
  "saga.ui.set.motion": "Bewegung",
  "saga.ui.set.motion_system": "Wie das System",
  "saga.ui.set.motion_full": "Voll",
  "saga.ui.set.motion_reduced": "Reduziert",
  "saga.ui.ending.label": "Ende",
  "saga.ui.ending.found": "{found} von {total} Enden gefunden",
  "saga.ui.ending.new": "Ein neues Ende",
  "saga.ui.ending.known": "Schon gelesen",
  "saga.ui.ending.locked": "Noch nicht gefunden",
  "saga.ui.ending.again": "Neu beginnen",
  "saga.ui.ending.shelf": "Zurück zum Regal",
  "saga.ui.a11y.stage": "Bild der Szene",
  "saga.ui.a11y.log": "Text der Geschichte",
  "saga.ui.a11y.compass": "Ausgänge",
  "saga.ui.a11y.pending": "Wähle ein Ziel für: {verb}",
  "saga.ui.lang.cs": "Tschechisch",
  "saga.ui.lang.da": "Dänisch",
  "saga.ui.lang.de": "Deutsch",
  "saga.ui.lang.el": "Griechisch",
  "saga.ui.lang.en": "Englisch",
  "saga.ui.lang.es": "Spanisch",
  "saga.ui.lang.fr": "Französisch",
  "saga.ui.lang.hi": "Hindi",
  "saga.ui.lang.it": "Italienisch",
  "saga.ui.lang.ja": "Japanisch",
  "saga.ui.lang.nl": "Niederländisch",
  "saga.ui.lang.no": "Norwegisch",
  "saga.ui.lang.pl": "Polnisch",
  "saga.ui.lang.pt": "Portugiesisch",
  "saga.ui.lang.sv": "Schwedisch",
  "saga.ui.lang.zh": "Chinesisch"
}
```

- [ ] **Step 4: Write `words.js`: interface text with story override and variants**

File: `ui/js/desktop/apps/aura-saga/words.js`

```js
/* AuraSaga words: text helpers shared by core and DOM: template fill, in-world line lookup with story override and variants, display names, article stripping and the story-locale lang bundle. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const UI_PREFIX = 'saga.ui.';
    const MAX_VALUE = 200;
    const MAX_VARIANTS = 9;
    const PLACEHOLDER = /\{([a-z0-9_]+)\}/g;
    const APOSTROPHES = ["'", String.fromCharCode(0x2019)];

    function hasOwn(obj, key) {
        return obj !== null && typeof obj === 'object' && Object.prototype.hasOwnProperty.call(obj, key);
    }

    function str(table, key) {
        return hasOwn(table, key) && typeof table[key] === 'string' ? table[key] : null;
    }

    // Single pass: text that came from a value is never scanned again. Values are strings or finite numbers.
    function fill(template, params) {
        const text = typeof template === 'string' ? template : '';
        const values = params !== null && typeof params === 'object' ? params : {};
        return text.replace(PLACEHOLDER, function (whole, key) {
            if (!hasOwn(values, key)) return whole;
            const v = values[key];
            if (typeof v === 'string') return SG.util.plainLine(v, MAX_VALUE);
            if (typeof v === 'number' && isFinite(v)) return String(v);
            return whole;
        });
    }

    function tablesOf(lang) {
        return lang && Array.isArray(lang.tables) ? lang.tables : [];
    }

    function packId(pack) {
        return pack && SG.util.isId(pack.id) ? pack.id : null;
    }

    // The part of a key after `saga.ui.`; a key without a prefix counts as that part; other `saga.` keys give null.
    function uiRest(key) {
        if (typeof key !== 'string' || !key) return null;
        if (key.indexOf(UI_PREFIX) === 0) return key.slice(UI_PREFIX.length);
        return key.indexOf('saga.') === 0 ? null : key;
    }

    // Story override `saga.<story>.ui.<rest>` in the story tables first, then the story-locale UI table.
    function rawUi(lang, pack, rest) {
        const id = packId(pack);
        if (id) {
            const hit = SG.text.lookup(tablesOf(lang), 'saga.' + id + '.ui.' + rest);
            if (hit !== null && hit !== '') return hit;
        }
        const own = str(lang && lang.ui, UI_PREFIX + rest);
        return own !== null && own !== '' ? own : null;
    }

    function raw(lang, pack, key) {
        const rest = uiRest(key);
        if (rest !== null) return rawUi(lang, pack, rest);
        if (typeof key !== 'string' || !key) return null;
        const hit = SG.text.lookup(tablesOf(lang), key);
        return hit !== null && hit !== '' ? hit : null;
    }

    function ui(lang, pack, key, params) {
        const text = raw(lang, pack, key);
        return text === null ? '' : fill(text, params);
    }

    function has(lang, pack, key) {
        return raw(lang, pack, key) !== null;
    }

    // key, key_2, key_3 ... as far as they exist without a gap. A story that overrides the base line brings its own set.
    function variantList(lang, pack, rest) {
        const id = packId(pack);
        const sources = [];
        if (id && SG.text.lookup(tablesOf(lang), 'saga.' + id + '.ui.' + rest) !== null) {
            sources.push(function (k) { return SG.text.lookup(tablesOf(lang), 'saga.' + id + '.ui.' + k); });
        }
        sources.push(function (k) { return str(lang && lang.ui, UI_PREFIX + k); });
        for (let s = 0; s < sources.length; s += 1) {
            const out = [];
            for (let n = 1; n <= MAX_VARIANTS; n += 1) {
                const t = sources[s](n === 1 ? rest : rest + '_' + n);
                if (t === null || t === '') break;
                out.push(t);
            }
            if (out.length) return out;
        }
        return [];
    }

    // n is a running counter (any integer); it wraps over the variants that exist.
    function variant(lang, pack, key, n) {
        const rest = uiRest(key);
        if (rest === null) return '';
        const list = variantList(lang, pack, rest);
        if (!list.length) return '';
        const i = Number.isInteger(n) ? n : 0;
        return list[((i % list.length) + list.length) % list.length];
    }

    // First alternative of the `name` key; the id when the table has none.
    function name(lang, pack, kind, id) {
        if (typeof id !== 'string') return '';
        if (!packId(pack) || typeof kind !== 'string') return id;
        const text = SG.text.lookup(tablesOf(lang), SG.pack.textKey(pack, kind, id, 'name'));
        const first = typeof text === 'string' ? text.split('|')[0].trim() : '';
        return first || id;
    }

    function articlesOf(lang) {
        const list = str(lang && lang.ui, UI_PREFIX + 'cmd.articles');
        return (list === null ? '' : list).split('|').map(function (a) {
            return a.trim().toLowerCase();
        }).filter(Boolean);
    }

    // Removes one leading article: a word followed by a space, or an elided prefix such as l' when the list holds it.
    // The name is never emptied.
    function bare(lang, text) {
        const s = typeof text === 'string' ? text.trim() : '';
        if (!s) return '';
        const articles = articlesOf(lang);
        const lower = s.toLowerCase();
        for (let i = 0; i < articles.length; i += 1) {
            const a = articles[i];
            const elided = APOSTROPHES.indexOf(a.charAt(a.length - 1)) >= 0;
            if (!elided && lower.indexOf(a + ' ') !== 0) continue;
            if (elided && lower.indexOf(a) !== 0) continue;
            const cut = s.slice(a.length).trim();
            if (cut) return cut;
        }
        return s;
    }

    function lang(locale, uiTable, tables) {
        const table = uiTable !== null && typeof uiTable === 'object' ? uiTable : {};
        const list = (Array.isArray(tables) ? tables : []).filter(function (t) { return t !== null && typeof t === 'object'; });
        return { locale: String(locale || ''), ui: table, tables: list, lex: SG.lexicon.build(locale, table) };
    }

    SG.words = { fill: fill, ui: ui, variant: variant, name: name, bare: bare, has: has, lang: lang };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 5: Write `sentence.js`: build a sentence for a command, resolve typed text**

File: `ui/js/desktop/apps/aura-saga/sentence.js`

```js
/* AuraSaga sentence: readable command sentences, exact-sentence matching, meta words and input resolution. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const MAX_INPUT = 200;
    const MAX_MANY = 4;
    const META_IDS = ['inventory', 'journal', 'save', 'load', 'menu', 'help', 'again'];
    const FOLD = { 'ä': 'ae', 'ö': 'oe', 'ü': 'ue' };
    const WITH_FORM = { use: 'use_with', give: 'give', look: 'look_with', take: 'take_with', talk: 'talk_with' };
    const DOT = ' ' + String.fromCharCode(0xb7) + ' ';

    function hasOwn(obj, key) {
        return obj !== null && typeof obj === 'object' && Object.prototype.hasOwnProperty.call(obj, key);
    }

    function isNospace(lang) {
        return !!lang && !!lang.lex && lang.lex.mode === 'nospace';
    }

    // lexicon.normalise, then the umlaut fold of parser.js (space languages only; nospace drops the spaces).
    function norm(lang, text) {
        const t = SG.lexicon.normalise(text, lang && lang.lex);
        if (isNospace(lang)) return t.replace(/ /g, '');
        return t.replace(/[äöü]/g, function (c) { return FOLD[c]; });
    }

    // Ids have the form verb, verb:target, verb:target>item, go:dir, slot:s+i, slot:s-i, topic:x, choose:x.
    function split(id) {
        const out = { verb: null, target: null, with: null, dir: null, slot: null, item: null, op: null, topic: null, choice: null };
        if (typeof id !== 'string' || !id) return out;
        const colon = id.indexOf(':');
        if (colon < 0) {
            out.verb = id;
            return out;
        }
        const verb = id.slice(0, colon);
        const rest = id.slice(colon + 1);
        out.verb = verb;
        if (verb === 'go') {
            out.dir = rest;
        } else if (verb === 'topic') {
            out.topic = rest;
        } else if (verb === 'choose') {
            out.choice = rest;
        } else if (verb === 'slot') {
            const m = /^([^+-]+)([+-])(.+)$/.exec(rest);
            if (m) {
                out.slot = m[1];
                out.op = m[2] === '+' ? 'put' : 'remove';
                out.item = m[3];
            }
        } else {
            const gt = rest.indexOf('>');
            out.target = gt < 0 ? rest : rest.slice(0, gt);
            out.with = gt < 0 ? null : rest.slice(gt + 1);
        }
        return out;
    }

    function listOf(ctx) {
        if (ctx && Array.isArray(ctx.commands)) return ctx.commands;
        if (!ctx || !ctx.pack || !ctx.state) return [];
        return SG.commands.list(ctx.pack, ctx.state);
    }

    function withList(ctx, commands, names) {
        return { pack: ctx.pack, state: ctx.state, lang: ctx.lang, commands: commands, names: names || ctx.names || null };
    }

    function cmdOf(ctx, command) {
        if (command !== null && typeof command === 'object' && typeof command.id === 'string') return command;
        const found = typeof command === 'string' ? SG.commands.find(listOf(ctx), command) : null;
        return found || { id: typeof command === 'string' ? command : '' };
    }

    function tpl(ctx, key, params) {
        return SG.words.ui(ctx.lang, ctx.pack, 'cmd.' + key, params);
    }

    function nameKey(ctx, kind, id) {
        return SG.pack.textKey(ctx.pack, kind, id, 'name');
    }

    // First alternative of a name key as written (null when the table has no such key).
    function nameOrNull(ctx, kind, id) {
        const text = SG.text.lookup(ctx.lang.tables, nameKey(ctx, kind, id));
        const first = typeof text === 'string' ? text.split('|')[0].trim() : '';
        return first || null;
    }

    function bareName(ctx, kind, id) {
        const n = nameOrNull(ctx, kind, id);
        return SG.words.bare(ctx.lang, n === null ? id : n);
    }

    // The entity kind of a target id: the command's own kind, else the first pack table that knows the id.
    function kindOf(ctx, cmd, id) {
        if (cmd && typeof cmd.kind === 'string') return cmd.kind;
        if (hasOwn(ctx.pack.people, id)) return 'person';
        if (hasOwn(ctx.pack.things, id)) return 'thing';
        return 'item';
    }

    function slotItemName(ctx, slot, item) {
        return SG.words.bare(ctx.lang, SG.words.name(ctx.lang, ctx.pack, 'slot', slot + '.' + item));
    }

    function slotName(ctx, slot) {
        return SG.words.bare(ctx.lang, SG.words.name(ctx.lang, ctx.pack, 'slot', slot));
    }

    // ---- go sentences -------------------------------------------------------------------------

    function phrasesOf(lex) {
        const out = [];
        function add(list) { (list || []).forEach(function (p) { out.push(p); }); }
        add(lex.go);
        Object.keys(lex.dirs || {}).forEach(function (d) { add(lex.dirs[d]); });
        Object.keys(lex.verbs || {}).forEach(function (v) { add(lex.verbs[v]); });
        return out;
    }

    function holdsPhrase(lang, text, phrase) {
        const t = norm(lang, text);
        const p = norm(lang, phrase);
        if (!p) return false;
        if (isNospace(lang)) return t.indexOf(p) >= 0;
        return (' ' + t + ' ').indexOf(' ' + p + ' ') >= 0;
    }

    function entityAlts(ctx, kind, id) {
        const out = [];
        [nameKey(ctx, kind, id), SG.pack.textKey(ctx.pack, kind, id, 'alias')].forEach(function (key) {
            const text = SG.text.lookup(ctx.lang.tables, key);
            if (typeof text === 'string') text.split('|').forEach(function (a) { if (a.trim()) out.push(a.trim()); });
        });
        return out;
    }

    // The destination name may stand for a go command only when it is unique among the listed exits, equals no
    // visible entity name and holds no direction, go or verb word of the lexicon.
    function goToOk(ctx, list, placeName) {
        const lang = ctx.lang;
        const want = norm(lang, placeName);
        if (!want) return false;
        let same = 0;
        const seen = Object.create(null);
        list.forEach(function (c) {
            if (c.verb === 'go' && typeof c.to === 'string') {
                const n = nameOrNull(ctx, 'place', c.to);
                if (n !== null && norm(lang, SG.words.bare(lang, n)) === want) same += 1;
            }
            [[c.kind, c.target], ['item', c.with]].forEach(function (pair) {
                const kind = pair[0];
                const id = pair[1];
                if (typeof kind !== 'string' || typeof id !== 'string' || seen[kind + ':' + id]) return;
                seen[kind + ':' + id] = true;
                const clash = entityAlts(ctx, kind, id).some(function (a) {
                    return norm(lang, a) === want || norm(lang, SG.words.bare(lang, a)) === want;
                });
                if (clash) same += 2;
            });
        });
        if (same !== 1) return false;
        return !phrasesOf(lang.lex || {}).some(function (p) { return holdsPhrase(lang, placeName, p); });
    }

    function dirLabel(ctx, dir) {
        return SG.words.ui(ctx.lang, ctx.pack, 'dir.' + dir) || dir;
    }

    function goSentence(ctx, cmd, parts) {
        const dir = parts.dir;
        if (SG.DIRS.indexOf(dir) < 0) {
            const exit = nameOrNull(ctx, 'exit', dir);
            if (exit !== null) return tpl(ctx, 'go_exit', { exit: SG.words.bare(ctx.lang, exit) });
        }
        let to = typeof cmd.to === 'string' ? cmd.to : null;
        if (to === null) {
            const found = SG.commands.find(listOf(ctx), cmd.id);
            to = found && typeof found.to === 'string' ? found.to : null;
        }
        const place = to === null ? null : nameOrNull(ctx, 'place', to);
        if (place !== null) {
            const bare = SG.words.bare(ctx.lang, place);
            if (goToOk(ctx, listOf(ctx), bare)) return tpl(ctx, 'go_to', { place: bare });
        }
        return tpl(ctx, 'go_dir', { dir: dirLabel(ctx, dir) });
    }

    // ---- labels of topics and choices -----------------------------------------------------------

    function firstAlt(text) {
        return typeof text === 'string' ? SG.util.plainLine(text.split('|')[0], MAX_INPUT) : '';
    }

    function fromNames(ctx, kind, id) {
        const names = ctx.names;
        if (!Array.isArray(names)) return '';
        for (let i = 0; i < names.length; i += 1) {
            const n = names[i];
            if (n && n.kind === kind && n.id === id && Array.isArray(n.names) && n.names.length) return firstAlt(n.names[0]);
        }
        return '';
    }

    function topicLabel(ctx, id) {
        const given = fromNames(ctx, 'topic', id);
        if (given) return given;
        const person = ctx.state && ctx.state.talk ? ctx.state.talk.person : null;
        const tree = person && hasOwn(ctx.pack.people, person) ? ctx.pack.people[person].dialogue : null;
        if (!tree) return '';
        return firstAlt(SG.text.lookup(ctx.lang.tables, SG.pack.textKey(ctx.pack, 'topic', tree, id, 'label')));
    }

    function choiceLabel(ctx, id) {
        const given = fromNames(ctx, 'choice', id);
        if (given) return given;
        const beat = ctx.state && ctx.state.beat ? ctx.state.beat.id : null;
        if (!beat) return '';
        return firstAlt(SG.text.lookup(ctx.lang.tables, SG.pack.textKey(ctx.pack, 'beat', beat, 'choice', id)));
    }

    // ---- build ----------------------------------------------------------------------------------

    function isStoryVerb(ctx, verb) {
        return hasOwn(ctx.pack.story.verbs, verb);
    }

    function storyVerbName(ctx, verb) {
        return SG.words.bare(ctx.lang, SG.words.name(ctx.lang, ctx.pack, 'verb', verb));
    }

    function targetSentence(ctx, cmd, parts) {
        const verb = parts.verb;
        const target = bareName(ctx, kindOf(ctx, cmd, parts.target), parts.target);
        const item = parts.with ? bareName(ctx, 'item', parts.with) : null;
        if (isStoryVerb(ctx, verb)) {
            const v = storyVerbName(ctx, verb);
            if (item !== null) return tpl(ctx, 'verb_with', { verb: v, target: target, item: item });
            return tpl(ctx, 'verb_target', { verb: v, target: target });
        }
        if (item !== null) return hasOwn(WITH_FORM, verb) ? tpl(ctx, WITH_FORM[verb], { target: target, item: item }) : '';
        if (verb === 'look') return tpl(ctx, 'look_at', { target: target });
        if (verb === 'take' || verb === 'use' || verb === 'talk') return tpl(ctx, verb, { target: target });
        return '';
    }

    function build(ctx, command) {
        if (!ctx || !ctx.pack || !ctx.lang) return '';
        const cmd = cmdOf(ctx, command);
        const parts = split(cmd.id);
        const verb = parts.verb;
        if (verb === 'look' && parts.target === null) return tpl(ctx, 'look');
        if (verb === 'leave') return tpl(ctx, 'leave');
        if (verb === 'go') return goSentence(ctx, cmd, parts);
        if (verb === 'topic') return topicLabel(ctx, parts.topic);
        if (verb === 'choose') return choiceLabel(ctx, parts.choice);
        if (verb === 'slot') {
            if (!parts.slot) return '';
            const params = { item: slotItemName(ctx, parts.slot, parts.item), slot: slotName(ctx, parts.slot) };
            return tpl(ctx, parts.op === 'put' ? 'slot_put' : 'slot_remove', params);
        }
        if (parts.target !== null) return targetSentence(ctx, cmd, parts);
        if (isStoryVerb(ctx, verb)) return tpl(ctx, 'verb', { verb: storyVerbName(ctx, verb) });
        return '';
    }

    // The sentence while a verb waits for its targets; a missing part shows as the gap sign.
    // picks hold { kind, id } entries (or bare ids, whose kind the pack tells).
    function pending(ctx, verb, picks) {
        if (!ctx || !ctx.pack || !ctx.lang || typeof verb !== 'string') return '';
        const gap = SG.words.ui(ctx.lang, ctx.pack, 'cmd.gap');
        let target = null;
        let item = null;
        (Array.isArray(picks) ? picks : []).forEach(function (p) {
            const id = typeof p === 'string' ? p : (p && typeof p.id === 'string' ? p.id : null);
            if (id === null) return;
            const kind = p && typeof p === 'object' && typeof p.kind === 'string' ? p.kind : kindOf(ctx, null, id);
            if (kind === 'item') {
                if (item === null) item = bareName(ctx, 'item', id);
            } else if (target === null) {
                target = bareName(ctx, kind, id);
            }
        });
        const t = target === null ? gap : target;
        const i = item === null ? gap : item;
        if (isStoryVerb(ctx, verb)) {
            const v = storyVerbName(ctx, verb);
            if (item !== null) return tpl(ctx, 'verb_with', { verb: v, target: t, item: i });
            return tpl(ctx, 'verb_target', { verb: v, target: t });
        }
        if (verb === 'give') return tpl(ctx, 'give', { target: t, item: i });
        if (verb === 'use') return item !== null ? tpl(ctx, 'use_with', { target: t, item: i }) : tpl(ctx, 'use', { target: t });
        if (verb === 'look') return tpl(ctx, 'look_at', { target: t });
        if (verb === 'take' || verb === 'talk') return tpl(ctx, verb, { target: t });
        return '';
    }

    function verbLabel(ctx, verb) {
        if (isStoryVerb(ctx, verb)) return storyVerbName(ctx, verb);
        return SG.words.ui(ctx.lang, ctx.pack, 'verb.' + verb);
    }

    // The short text of a button: destination, verb, item or topic label.
    function labelOf(ctx, command) {
        if (!ctx || !ctx.pack || !ctx.lang) return '';
        const cmd = cmdOf(ctx, command);
        const parts = split(cmd.id);
        const verb = parts.verb;
        if (verb === 'look' && parts.target === null) return SG.words.ui(ctx.lang, ctx.pack, 'verb.look_around');
        if (verb === 'leave') return SG.words.ui(ctx.lang, ctx.pack, 'talk.leave');
        if (verb === 'topic') return topicLabel(ctx, parts.topic);
        if (verb === 'choose') return choiceLabel(ctx, parts.choice);
        if (verb === 'slot') return parts.slot ? slotItemName(ctx, parts.slot, parts.item) : '';
        if (verb === 'go') {
            const dir = parts.dir;
            if (SG.DIRS.indexOf(dir) < 0) {
                const exit = nameOrNull(ctx, 'exit', dir);
                if (exit !== null) return exit;
            }
            const to = typeof cmd.to === 'string' ? cmd.to : null;
            const place = to === null ? null : nameOrNull(ctx, 'place', to);
            return place !== null ? place : dirLabel(ctx, dir);
        }
        if (parts.target !== null) {
            const base = verbLabel(ctx, verb);
            return parts.with ? base + DOT + SG.words.name(ctx.lang, ctx.pack, 'item', parts.with) : base;
        }
        return verbLabel(ctx, verb);
    }

    // ---- matching and resolving -----------------------------------------------------------------

    // Ids of the commands whose shown sentence equals the input.
    function matches(ctx, input, commands) {
        const want = norm(ctx.lang, typeof input === 'string' ? input : '');
        if (!want) return [];
        const full = withList(ctx, commands);
        const ids = [];
        commands.forEach(function (c) {
            if (!c || typeof c.id !== 'string') return;
            const s = build(full, c);
            if (s && norm(ctx.lang, s) === want && ids.indexOf(c.id) < 0) ids.push(c.id);
        });
        return ids;
    }

    function match(ctx, input, commands) {
        const list = Array.isArray(commands) ? commands : listOf(ctx);
        const ids = matches(ctx, input, list);
        return ids.length === 1 ? ids[0] : null;
    }

    function meta(lang, input) {
        const want = norm(lang, typeof input === 'string' ? input : '');
        if (!want) return null;
        for (let i = 0; i < META_IDS.length; i += 1) {
            const raw = lang && lang.ui ? lang.ui['saga.ui.meta.' + META_IDS[i]] : null;
            if (typeof raw !== 'string') continue;
            const hit = raw.split('|').some(function (alt) {
                const a = norm(lang, alt);
                return a !== '' && a === want;
            });
            if (hit) return META_IDS[i];
        }
        return null;
    }

    function resolve(ctx, input, commands, names) {
        if (typeof input !== 'string' || !input.trim()) return { kind: 'none', why: 'empty' };
        if (input.length > MAX_INPUT) return { kind: 'none', why: 'long' };
        if (!norm(ctx.lang, input)) return { kind: 'none', why: 'empty' };
        const metaId = meta(ctx.lang, input);
        if (metaId) return { kind: 'meta', id: metaId };
        const list = Array.isArray(commands) ? commands : listOf(ctx);
        const nameList = Array.isArray(names) ? names : SG.commands.names(ctx.pack, ctx.state, ctx.lang.tables);
        const shown = matches(withList(ctx, list, nameList), input, list);
        if (shown.length === 1) return { kind: 'one', id: shown[0], via: 'match' };
        if (shown.length > 1) return { kind: 'many', ids: shown.slice(0, MAX_MANY) };
        const r = SG.parser.parse(input, ctx.lang.lex, list, nameList);
        if (r.kind === 'one') return { kind: 'one', id: r.id, via: 'parser' };
        if (r.kind === 'many') return { kind: 'many', ids: r.ids.slice() };
        return { kind: 'none', why: 'parse' };
    }

    SG.sentence = { build: build, pending: pending, labelOf: labelOf, match: match, meta: meta, resolve: resolve, split: split };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 6: Write `offers.js`: what the widgets may offer right now**

File: `ui/js/desktop/apps/aura-saga/offers.js`

```js
/* AuraSaga offers: command list to grouped offers with labels, sentences, cost text, disabled reasons and default actions. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    function hasOwn(obj, key) {
        return obj !== null && typeof obj === 'object' && Object.prototype.hasOwnProperty.call(obj, key);
    }

    function meterOf(pack, id) {
        return hasOwn(pack.story.meters, id) ? pack.story.meters[id] : null;
    }

    function isHidden(pack, id) {
        const def = meterOf(pack, id);
        return !!def && def.hud === 'hidden';
    }

    function slotOf(pack, id) {
        return hasOwn(pack.story.slots, id) ? pack.story.slots[id] : null;
    }

    // The first meter of the cost that the state cannot pay, or null.
    function lacking(pack, state, cost) {
        const ids = cost && typeof cost === 'object' ? Object.keys(cost) : [];
        for (let i = 0; i < ids.length; i += 1) {
            const def = meterOf(pack, ids[i]);
            if (!def) return ids[i];
            const have = state && state.meters && typeof state.meters[ids[i]] === 'number' ? state.meters[ids[i]] : def.start;
            if (have - cost[ids[i]] < def.min) return ids[i];
        }
        return null;
    }

    function why(pack, state, command) {
        if (!command || typeof command.id !== 'string') return null;
        const parts = SG.sentence.split(command.id);
        if (parts.verb === 'slot' && parts.op === 'put') {
            const slot = slotOf(pack, parts.slot);
            const used = state && state.slots && Array.isArray(state.slots[parts.slot]) ? state.slots[parts.slot].length : 0;
            if (slot && used >= slot.cap) return 'full';
        }
        if (parts.verb === 'go' && typeof command.to === 'string' && !SG.world.isOpen(pack, state, command.to)) return 'closed';
        if (command.cost && lacking(pack, state, command.cost) !== null) return 'cost';
        return command.enabled === false ? 'closed' : null;
    }

    function costText(ctx, cost) {
        if (!ctx || !cost || typeof cost !== 'object') return '';
        const out = [];
        let hidden = false;
        Object.keys(cost).forEach(function (id) {
            const n = cost[id];
            if (typeof n !== 'number' || !(n > 0)) return;
            if (isHidden(ctx.pack, id)) {
                hidden = true;
                return;
            }
            out.push(SG.words.ui(ctx.lang, ctx.pack, 'hud.cost', { meter: SG.words.name(ctx.lang, ctx.pack, 'meter', id), n: n }));
        });
        if (hidden) out.push(SG.words.ui(ctx.lang, ctx.pack, 'hud.cost_hidden'));
        return out.join(', ');
    }

    function whyText(ctx, command, reason) {
        if (reason === 'closed') return SG.words.ui(ctx.lang, ctx.pack, 'why.closed');
        if (reason === 'full') {
            const parts = SG.sentence.split(command.id);
            return SG.words.ui(ctx.lang, ctx.pack, 'why.full', { slot: SG.words.name(ctx.lang, ctx.pack, 'slot', parts.slot) });
        }
        if (reason === 'cost') {
            const id = lacking(ctx.pack, ctx.state, command.cost);
            if (id === null || isHidden(ctx.pack, id)) return SG.words.ui(ctx.lang, ctx.pack, 'refuse.cost');
            return SG.words.ui(ctx.lang, ctx.pack, 'why.cost', { meter: SG.words.name(ctx.lang, ctx.pack, 'meter', id) });
        }
        return '';
    }

    function makeOffer(ctx, cmd) {
        const reason = cmd.enabled === false ? why(ctx.pack, ctx.state, cmd) || 'closed' : null;
        const cost = cmd.cost && Object.keys(cmd.cost).length ? SG.util.clone(cmd.cost) : null;
        return {
            id: cmd.id,
            verb: cmd.verb,
            label: SG.sentence.labelOf(ctx, cmd),
            sentence: SG.sentence.build(ctx, cmd),
            cost: cost,
            costText: costText(ctx, cost),
            enabled: cmd.enabled !== false,
            why: reason,
            whyText: reason ? whyText(ctx, cmd, reason) : ''
        };
    }

    function verbOffers(ctx, commands) {
        const story = ctx.pack.story.verbs;
        const out = [];
        SG.BASE_VERBS.forEach(function (v) {
            out.push({ verb: v, label: SG.words.ui(ctx.lang, ctx.pack, 'verb.' + v), any: false, needs: v === 'give' ? 'item' : 'target' });
        });
        Object.keys(story).forEach(function (v) {
            if (story[v].target === 'none') return;
            out.push({ verb: v, label: SG.words.name(ctx.lang, ctx.pack, 'verb', v), any: false, needs: 'target' });
        });
        out.forEach(function (o) {
            o.any = commands.some(function (c) { return c.verb === o.verb && (typeof c.target === 'string'); });
        });
        return out;
    }

    function entityOf(ctx, commands, offerOf, kind, id) {
        const verbs = [];
        commands.forEach(function (c) {
            if ((c.target === id && c.kind === kind) || (kind === 'item' && c.with === id)) verbs.push(offerOf(c));
        });
        const byId = function (want) {
            for (let i = 0; i < verbs.length; i += 1) if (verbs[i].id === want) return verbs[i];
            return null;
        };
        const primary = kind === 'person' ? (byId('talk:' + id) || byId('look:' + id)) : byId('look:' + id);
        return { kind: kind, id: id, name: SG.words.name(ctx.lang, ctx.pack, kind, id), primary: primary, verbs: verbs };
    }

    function slotGroups(ctx, commands, offerOf) {
        const out = [];
        Object.keys(ctx.pack.story.slots).forEach(function (slotId) {
            const def = ctx.pack.story.slots[slotId];
            const content = ctx.state.slots && Array.isArray(ctx.state.slots[slotId]) ? ctx.state.slots[slotId] : [];
            const items = [];
            (Array.isArray(def.pool) ? def.pool : []).forEach(function (item) {
                const inSlot = content.indexOf(item) >= 0;
                const want = 'slot:' + slotId + (inSlot ? '-' : '+') + item;
                const cmd = SG.commands.find(commands, want);
                if (!cmd && !inSlot) return;
                items.push({
                    id: item,
                    name: SG.words.name(ctx.lang, ctx.pack, 'slot', slotId + '.' + item),
                    inSlot: inSlot,
                    offer: cmd ? offerOf(cmd) : null
                });
            });
            out.push({ slot: slotId, name: SG.words.name(ctx.lang, ctx.pack, 'slot', slotId), cap: def.cap, used: content.length, items: items });
        });
        return out;
    }

    function modeOf(state) {
        if (state.ending) return 'ended';
        if (state.beat) return 'beat';
        if (state.talk) return 'talk';
        return 'explore';
    }

    function build(ctx) {
        const pack = ctx.pack;
        const state = ctx.state;
        const commands = SG.commands.list(pack, state);
        const sctx = { pack: pack, state: state, lang: ctx.lang, commands: commands, names: null };
        const cache = Object.create(null);
        const offerOf = function (cmd) {
            if (!cache[cmd.id]) cache[cmd.id] = makeOffer(sctx, cmd);
            return cache[cmd.id];
        };
        const mode = modeOf(state);
        const set = {
            mode: mode, look: null, exits: [], things: [], people: [], items: [], verbs: [], storyVerbs: [],
            topics: [], choices: [], leave: null, slots: []
        };
        if (mode === 'talk') {
            commands.forEach(function (c) {
                if (c.verb === 'topic') set.topics.push(offerOf(c));
                else if (c.verb === 'leave') set.leave = offerOf(c);
            });
        } else if (mode === 'beat') {
            commands.forEach(function (c) { if (c.verb === 'choose') set.choices.push(offerOf(c)); });
        } else if (mode === 'explore') {
            const view = SG.world.view(pack, state);
            commands.forEach(function (c) {
                if (c.id === 'look') {
                    set.look = offerOf(c);
                } else if (c.verb === 'go') {
                    const o = Object.assign({}, offerOf(c));
                    o.dir = c.dir;
                    o.to = c.to;
                    o.toName = SG.words.name(ctx.lang, pack, 'place', c.to);
                    o.custom = SG.DIRS.indexOf(c.dir) < 0;
                    set.exits.push(o);
                } else if (hasOwn(pack.story.verbs, c.verb) && typeof c.target !== 'string') {
                    set.storyVerbs.push(offerOf(c));
                }
            });
            view.things.forEach(function (id) { set.things.push(entityOf(sctx, commands, offerOf, 'thing', id)); });
            view.people.forEach(function (id) { set.people.push(entityOf(sctx, commands, offerOf, 'person', id)); });
            (Array.isArray(state.items) ? state.items : []).forEach(function (id) {
                set.items.push(entityOf(sctx, commands, offerOf, 'item', id));
            });
            set.verbs = verbOffers(sctx, commands);
            set.slots = slotGroups(sctx, commands, offerOf);
        }
        // The context stays with the set (not enumerable, so the set remains plain data) for the pending sentence.
        Object.defineProperty(set, 'ctx', { value: sctx, enumerable: false });
        return set;
    }

    function primary(entity) {
        if (!entity) return null;
        if (entity.primary) return entity.primary;
        return Array.isArray(entity.verbs) && entity.verbs.length ? entity.verbs[0] : null;
    }

    function sameEntity(a, b) {
        return a.kind === b.kind && a.id === b.id;
    }

    // picks: { kind, id } entries from the entities of the set (a bare id finds the first entity of that id).
    // A pick is kept only when an offer of this verb uses that entity. A completed offer that is disabled is
    // returned as `blocked` (done stays null) so the caller can show its reason.
    function pend(set, verb, picks, ctxArg) {
        const entities = [].concat(set.things, set.people, set.items);
        const offers = Object.create(null);
        entities.forEach(function (e) { e.verbs.forEach(function (o) { offers[o.id] = o; }); });
        set.storyVerbs.forEach(function (o) { offers[o.id] = o; });
        const listed = function (id) { return hasOwn(offers, id) ? offers[id] : null; };
        const chosen = [];
        (Array.isArray(picks) ? picks : []).forEach(function (p) {
            const found = entities.filter(function (e) {
                return typeof p === 'string' ? e.id === p : (p && sameEntity(e, p));
            })[0];
            if (found && found.verbs.some(function (o) { return o.verb === verb; })) chosen.push({ kind: found.kind, id: found.id });
        });
        const ref = function (e) { return { kind: e.kind, id: e.id }; };
        const own = listed(verb);
        const story = !!(own && own.verb === verb && set.storyVerbs.indexOf(own) >= 0);
        const resolve = function (list) {
            const tgt = list.filter(function (p) { return p.kind !== 'item'; })[0] || null;
            const itm = list.filter(function (p) { return p.kind === 'item'; })[0] || null;
            let done = null;
            let next = [];
            if (story) {
                done = own;
            } else if (tgt && itm) {
                done = listed(verb + ':' + tgt.id + '>' + itm.id);
            } else if (tgt) {
                done = verb === 'give' ? null : listed(verb + ':' + tgt.id);
                if (!done) {
                    next = set.items.filter(function (e) { return listed(verb + ':' + tgt.id + '>' + e.id); }).map(ref);
                }
            } else if (itm) {
                done = listed(verb + ':' + itm.id);
                if (!done) {
                    next = entities.filter(function (e) {
                        return e.kind !== 'item' && listed(verb + ':' + e.id + '>' + itm.id);
                    }).map(ref);
                }
            } else {
                next = entities.filter(function (e) {
                    return e.verbs.some(function (o) { return o.verb === verb; });
                }).map(ref);
            }
            return { done: done, next: next };
        };
        let res = resolve(chosen);
        let done = res.done;
        let blocked = null;
        if (done && done.enabled === false) {
            blocked = done;
            done = null;
            res = resolve(story ? chosen : chosen.slice(0, -1));
            if (res.done) res = { done: null, next: [] };
        }
        const ctx = ctxArg || set.ctx;
        const sentence = done || blocked ? (done || blocked).sentence : (ctx ? SG.sentence.pending(ctx, verb, chosen) : '');
        return { done: done, next: res.next, sentence: sentence, picks: chosen, blocked: blocked };
    }

    SG.offers = { build: build, why: why, costText: costText, primary: primary, pend: pend };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 7: Run the suite and see it pass**

Run: `node scripts/test-aura-saga-sentence.mjs`

Expected: exit code 0 and 12 lines that start with `PASS`.

- [ ] **Step 8: Write the failing locale suite**

Its list `EXPECTED` names German and English for now. Task 5 raises it to all 16 locales.

File: `scripts/test-aura-saga-i18n.mjs`

```js
// AuraSaga i18n suite: source tables, lexicon keys, generator output and the sentence round trip per locale.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { loadCore, check, summary, readJson, ROOT_DIR } from './aura-saga-test-kit.mjs';
import { syntheticScene, localeLang } from './aura-saga-sentence-scene.mjs';
import { LOCALES, MAX_BYTES, checkLocale, generate, mergedTable, mergedText, outPath } from './aura-saga-i18n.mjs';

// Part A covers de and en; Part A2 raises this list to all 16 locales.
const EXPECTED = ['de', 'en'];
const GENERATOR = path.join(ROOT_DIR, 'scripts', 'aura-saga-i18n.mjs');
const DIRS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw', 'up', 'down', 'in', 'out'];
const SG = loadCore(['core', 'pack', 'rules', 'text', 'world', 'state', 'dialogue', 'commands', 'lexicon', 'parser', 'words', 'sentence']);
const plain = (v) => JSON.parse(JSON.stringify(v));
const uiOf = (locale) => readJson(`assets/aura-saga/i18n/${locale}.json`);
const lexOf = (locale) => readJson(`assets/aura-saga/lexicon/${locale}.json`);

await check("sources share en's key set and placeholders", () => {
    const en = uiOf('en');
    const keys = Object.keys(en);
    assert.ok(keys.length >= 200, 'en holds only ' + keys.length + ' keys');
    assert.ok(keys.every((k) => k.startsWith('saga.ui.')));
    for (const d of DIRS) {
        assert.ok(`saga.ui.dir.${d}` in en && `saga.ui.dir_short.${d}` in en, 'direction ' + d);
    }
    for (const l of LOCALES) assert.ok(`saga.ui.lang.${l}` in en, 'language name ' + l);
    for (const locale of EXPECTED) {
        const res = checkLocale(ROOT_DIR, locale, en);
        assert.deepEqual(res.errors, [], locale);
        const ui = uiOf(locale);
        assert.deepEqual(Object.keys(ui).sort(), keys.slice().sort(), locale + ' key set');
        for (const [key, value] of Object.entries(ui)) {
            assert.ok(!key.startsWith('saga.ui.meta.help') || !value.includes('?'), locale + ' help word with ?');
        }
    }
    // German narrator and interface lines: no exclamation marks.
    for (const [key, value] of Object.entries(uiOf('de'))) assert.ok(!value.includes('!'), 'de ' + key + ' has an exclamation mark');
});

await check('lex keys complete, mode valid', () => {
    for (const locale of EXPECTED) {
        const raw = lexOf(locale);
        const table = Object.assign({}, uiOf(locale), raw);
        const lex = SG.lexicon.build(locale, table);
        assert.ok(['space', 'nospace'].includes(raw['saga.lex.mode']), locale + ' mode');
        assert.equal(lex.mode, raw['saga.lex.mode']);
        for (const v of ['look', 'take', 'use', 'talk', 'give']) assert.ok(lex.verbs[v].length > 0, `${locale} verb ${v}`);
        for (const d of DIRS) assert.ok(lex.dirs[d].length > 0, `${locale} dir ${d}`);
        for (const f of ['go', 'lookAround', 'leave', 'stop', 'suffix']) assert.ok(lex[f].length > 0, `${locale} ${f}`);
        // Each direction word shown on a button is a word the parser knows for that direction.
        for (const d of DIRS) {
            const shown = SG.lexicon.normalise(table['saga.ui.dir.' + d]);
            assert.ok(lex.dirs[d].includes(shown), `${locale}: saga.ui.dir.${d} "${shown}" is not in saga.lex.dir.${d}`);
        }
        // Each template with an item holds a word of the verb it stands for.
        const withVerb = { look_with: 'look', take_with: 'take', use_with: 'use', talk_with: 'talk', give: 'give' };
        for (const [tplKey, verb] of Object.entries(withVerb)) {
            const text = ' ' + SG.lexicon.normalise(table['saga.ui.cmd.' + tplKey].replace(/\{[a-z]+\}/g, ' ')) + ' ';
            const compact = text.replace(/ /g, '');
            const hit = lex.verbs[verb].some((w) => (lex.mode === 'nospace' ? compact.includes(w.replace(/ /g, '')) : text.includes(' ' + w + ' ')));
            assert.ok(hit, `${locale}: saga.ui.cmd.${tplKey} holds no ${verb} word`);
        }
    }
});

function tmpRoot(locales) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aura-saga-i18n-'));
    for (const sub of ['assets/aura-saga/i18n', 'assets/aura-saga/lexicon', 'ui/lang/aura-saga/probe']) fs.mkdirSync(path.join(root, sub), { recursive: true });
    for (const l of locales) {
        fs.copyFileSync(path.join(ROOT_DIR, 'assets/aura-saga/i18n/en.json'), path.join(root, 'assets/aura-saga/i18n', l + '.json'));
        fs.copyFileSync(path.join(ROOT_DIR, 'assets/aura-saga/lexicon/en.json'), path.join(root, 'assets/aura-saga/lexicon', l + '.json'));
    }
    return root;
}

const runGenerator = (args) => spawnSync(process.execPath, [GENERATOR].concat(args), { encoding: 'utf8' });

await check('generated files equal --check output, each under 64 KB', () => {
    for (const locale of EXPECTED) {
        const text = mergedText(ROOT_DIR, locale);
        assert.ok(Buffer.byteLength(text, 'utf8') <= MAX_BYTES, locale + ' is over the size limit');
        assert.ok(text.endsWith('}\n') && !text.endsWith('\n\n'));
        const table = mergedTable(ROOT_DIR, locale);
        assert.deepEqual(Object.keys(table), Object.keys(table).slice().sort());
        assert.equal(text, JSON.stringify(JSON.parse(text), null, 2) + '\n');
        assert.deepEqual(Object.keys(table).sort(), Object.keys(Object.assign({}, uiOf(locale), lexOf(locale))).sort());
        assert.ok(Object.keys(table).every((k) => k.startsWith('saga.ui.') || k.startsWith('saga.lex.')));
    }
    // The real repository: the generator is clean, and while locales are missing nothing is generated yet.
    const gen = generate(ROOT_DIR);
    assert.deepEqual(gen.errors, []);
    const real = runGenerator(['--check']);
    assert.equal(real.status, 0, real.stdout + real.stderr);
    assert.match(real.stdout, /\d+ of 16 locales present/);
    if (!gen.complete) {
        for (const l of LOCALES) assert.equal(fs.existsSync(outPath(ROOT_DIR, l)), false, `${l} was generated too early`);
    }
    // Fewer than 16 locales: reports and exits 0; a generated file makes --check fail; nothing is written.
    const few = tmpRoot(['en', 'de']);
    try {
        let r = runGenerator(['--root', few]);
        assert.equal(r.status, 0, r.stdout + r.stderr);
        assert.match(r.stdout, /2 of 16 locales present/);
        assert.deepEqual(fs.readdirSync(path.join(few, 'ui/lang/aura-saga')), ['probe']);
        assert.equal(runGenerator(['--root', few, '--check']).status, 0);
        fs.writeFileSync(path.join(few, 'ui/lang/aura-saga/de.json'), '{}\n');
        assert.equal(runGenerator(['--root', few, '--check']).status, 1);
        // Sixteen locales: a run writes all files, --check agrees, and a changed file or a broken source fails.
        const all = tmpRoot(LOCALES);
        r = runGenerator(['--root', all, '--check']);
        assert.equal(r.status, 1, 'a missing generated file must fail --check');
        r = runGenerator(['--root', all]);
        assert.equal(r.status, 0, r.stdout + r.stderr);
        assert.equal(LOCALES.filter((l) => fs.existsSync(outPath(all, l))).length, 16);
        assert.equal(runGenerator(['--root', all, '--check']).status, 0);
        fs.appendFileSync(outPath(all, 'cs'), ' ');
        assert.equal(runGenerator(['--root', all, '--check']).status, 1);
        fs.writeFileSync(path.join(all, 'assets/aura-saga/i18n/cs.json'), JSON.stringify(Object.assign({}, uiOf('en'), { 'saga.ui.app.retry': '' })));
        assert.equal(runGenerator(['--root', all]).status, 1);
        const broken = Object.assign({}, uiOf('en'), { 'saga.ui.shelf.last': 'Last read' });
        fs.writeFileSync(path.join(all, 'assets/aura-saga/i18n/cs.json'), JSON.stringify(broken));
        r = runGenerator(['--root', all]);
        assert.equal(r.status, 1);
        assert.match(r.stderr, /placeholders/);
        fs.rmSync(all, { recursive: true, force: true });
    } finally {
        fs.rmSync(few, { recursive: true, force: true });
    }
});

await check('parser round trip synthetic scene, every locale', () => {
    for (const locale of EXPECTED) {
        const scene = syntheticScene(SG);
        const lang = localeLang(SG, locale, scene.tables);
        let forms = 0;
        for (const [name, state] of Object.entries(scene.states)) {
            const list = SG.commands.list(scene.pack, state);
            const names = SG.commands.names(scene.pack, state, lang.tables);
            const ctx = { pack: scene.pack, state, lang };
            for (const c of list) {
                const sentence = SG.sentence.build(ctx, c);
                assert.ok(sentence, `${locale} ${name}: ${c.id} has no sentence`);
                const parsed = plain(SG.parser.parse(sentence, lang.lex, list, names));
                assert.deepEqual(parsed, { kind: 'one', id: c.id }, `${locale} ${name}: "${sentence}" for ${c.id}`);
                const shown = plain(SG.sentence.resolve(ctx, sentence, list, names));
                assert.deepEqual(shown, { kind: 'one', id: c.id, via: 'match' }, `${locale} ${name}: match of "${sentence}"`);
                forms += 1;
            }
        }
        // The scene holds every form of contract 2.1.
        const all = [];
        for (const state of Object.values(scene.states)) SG.commands.list(scene.pack, state).forEach((c) => all.push(c.id));
        for (const d of DIRS) assert.ok(all.includes('go:' + d), `${locale}: no exit ${d}`);
        for (const id of ['look', 'look:xolo', 'look:brim', 'look:kesh', 'take:xolo', 'use:xolo', 'talk:brim', 'talk:xolo', 'use:xolo>kesh',
            'look:xolo>kesh', 'take:xolo>kesh', 'talk:xolo>kesh', 'give:brim>kesh', 'vimo', 'tuvo:xolo', 'tuvo:xolo>kesh', 'go:pelo',
            'topic:one', 'topic:two', 'leave']) {
            assert.ok(all.includes(id), `${locale}: scene lacks ${id}`);
        }
        assert.ok(forms >= 35, locale + ' checked ' + forms);
    }
});

await check('zh and ja nospace', () => {
    for (const locale of ['zh', 'ja']) {
        if (!EXPECTED.includes(locale)) continue;
        const scene = syntheticScene(SG);
        const lang = localeLang(SG, locale, scene.tables);
        assert.equal(lang.lex.mode, 'nospace', locale);
        const state = scene.states.explore;
        const list = SG.commands.list(scene.pack, state);
        const names = SG.commands.names(scene.pack, state, lang.tables);
        const ctx = { pack: scene.pack, state, lang };
        for (const c of list) {
            // A player may type the shown sentence with spaces between the characters.
            const spaced = Array.from(SG.sentence.build(ctx, c)).join(' ');
            const r = plain(SG.sentence.resolve(ctx, spaced, list, names));
            assert.deepEqual([r.kind, r.id], ['one', c.id], `${locale}: "${spaced}"`);
        }
    }
});

summary();
```

- [ ] **Step 9: Run the locale suite and see it fail**

The generator is still the stub and exports nothing.

Run: `node scripts/test-aura-saga-i18n.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `SyntaxError: The requested module './aura-saga-i18n.mjs' does not provide an export named 'LOCALES'`

- [ ] **Step 10: Write the generator**

File: `scripts/aura-saga-i18n.mjs`

```js
// AuraSaga i18n generator: merges assets/aura-saga/i18n/<locale>.json (saga.ui.*) with
// assets/aura-saga/lexicon/<locale>.json (saga.lex.*) into ui/lang/aura-saga/<locale>.json.
// Usage: node scripts/aura-saga-i18n.mjs [--check] [--root <dir>]
// Until all 16 locales have both sources nothing is written; a run only reports how many are present, and
// --check fails when a generated locale file already exists.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const LOCALES = ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh'];
export const MASTER = 'en';
export const MAX_BYTES = 65536;
export const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIRS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw', 'up', 'down', 'in', 'out'];
const LEX_KEYS = ['mode', 'verb.look', 'verb.take', 'verb.use', 'verb.talk', 'verb.give', 'go']
    .concat(DIRS.map((d) => 'dir.' + d), ['look_around', 'leave', 'stop', 'suffix'])
    .map((k) => 'saga.lex.' + k);
const BAD_CHARS = /[\p{Cc}�]/u;

const uiPath = (root, locale) => path.join(root, 'assets', 'aura-saga', 'i18n', locale + '.json');
const lexPath = (root, locale) => path.join(root, 'assets', 'aura-saga', 'lexicon', locale + '.json');
export const outDir = (root) => path.join(root, 'ui', 'lang', 'aura-saga');
export const outPath = (root, locale) => path.join(outDir(root), locale + '.json');

function readFlat(file, errors) {
    let value;
    try {
        const raw = fs.readFileSync(file, 'utf8');
        value = JSON.parse(raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw);
    } catch (err) {
        errors.push(file + ': cannot read (' + err.message + ')');
        return null;
    }
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
        errors.push(file + ': must be a flat object');
        return null;
    }
    return value;
}

export function placeholders(text) {
    const out = new Set();
    for (const m of String(text).matchAll(/\{([a-z0-9_]+)\}/g)) out.add(m[1]);
    return [...out].sort().join(',');
}

export function isPresent(root, locale) {
    return fs.existsSync(uiPath(root, locale)) && fs.existsSync(lexPath(root, locale));
}

export function presentLocales(root = DEFAULT_ROOT) {
    return LOCALES.filter((l) => isPresent(root, l));
}

// Reads both sources of one locale: the raw tables and the read errors.
export function readSources(root, locale) {
    const errors = [];
    const ui = readFlat(uiPath(root, locale), errors);
    const lex = readFlat(lexPath(root, locale), errors);
    return { ui, lex, errors };
}

function checkValues(table, prefix, label, errors) {
    for (const [key, value] of Object.entries(table)) {
        if (!key.startsWith(prefix)) errors.push(`${label}: key ${key} does not start with ${prefix}`);
        if (typeof value !== 'string' || value === '') errors.push(`${label}: ${key} is empty or not a string`);
        else if (BAD_CHARS.test(value)) errors.push(`${label}: ${key} holds a control character or U+FFFD`);
    }
}

// Errors of one locale against the English master (null: no comparison) and the merged table with sorted keys.
export function checkLocale(root, locale, master) {
    const { ui, lex, errors } = readSources(root, locale);
    if (!ui || !lex) return { table: null, errors };
    checkValues(ui, 'saga.ui.', `i18n/${locale}`, errors);
    checkValues(lex, 'saga.lex.', `lexicon/${locale}`, errors);
    if (master && locale !== MASTER) {
        for (const key of Object.keys(master)) {
            if (!(key in ui)) errors.push(`i18n/${locale}: missing key ${key}`);
            else if (placeholders(ui[key]) !== placeholders(master[key])) {
                errors.push(`i18n/${locale}: ${key} has placeholders {${placeholders(ui[key])}}, en has {${placeholders(master[key])}}`);
            }
        }
        for (const key of Object.keys(ui)) if (!(key in master)) errors.push(`i18n/${locale}: extra key ${key}`);
    }
    for (const key of LEX_KEYS) if (!(key in lex)) errors.push(`lexicon/${locale}: missing key ${key}`);
    if (lex['saga.lex.mode'] !== 'space' && lex['saga.lex.mode'] !== 'nospace') {
        errors.push(`lexicon/${locale}: saga.lex.mode must be space or nospace`);
    }
    const merged = Object.assign({}, lex, ui);
    const table = {};
    for (const key of Object.keys(merged).sort()) table[key] = merged[key];
    return { table, errors };
}

export function render(table) {
    return JSON.stringify(table, null, 2) + '\n';
}

// The merged table of one locale straight from the sources (no written files needed).
export function mergedTable(root, locale) {
    const { table, errors } = checkLocale(root, locale, null);
    if (!table) throw new Error(errors.join('\n'));
    return table;
}

export function mergedText(root, locale) {
    return render(mergedTable(root, locale));
}

// Generated text of every present locale, with all errors found.
export function generate(root = DEFAULT_ROOT) {
    const present = presentLocales(root);
    const errors = [];
    const files = {};
    const master = present.includes(MASTER) ? readSources(root, MASTER).ui : null;
    if (!master) errors.push(`i18n/${MASTER}: the key master is missing`);
    for (const locale of present) {
        const res = checkLocale(root, locale, master);
        errors.push(...res.errors);
        if (!res.table) continue;
        const text = render(res.table);
        if (Buffer.byteLength(text, 'utf8') > MAX_BYTES) errors.push(`${locale}: generated file is over ${MAX_BYTES} bytes`);
        files[locale] = text;
    }
    return { present, files, errors, complete: present.length === LOCALES.length };
}

function run(argv) {
    let root = DEFAULT_ROOT;
    let check = false;
    for (let i = 0; i < argv.length; i += 1) {
        if (argv[i] === '--check') check = true;
        else if (argv[i] === '--root' && argv[i + 1]) root = path.resolve(argv[++i]);
        else {
            console.error('aura-saga-i18n: unknown argument ' + argv[i]);
            return 2;
        }
    }
    const res = generate(root);
    const problems = res.errors.slice();
    console.log(`aura-saga-i18n: ${res.present.length} of ${LOCALES.length} locales present`);
    if (!res.complete) {
        if (check) {
            for (const locale of LOCALES) {
                if (fs.existsSync(outPath(root, locale))) {
                    problems.push(`ui/lang/aura-saga/${locale}.json exists but only ${res.present.length} of ${LOCALES.length} locales have sources`);
                }
            }
        }
    } else if (check) {
        for (const locale of LOCALES) {
            const file = outPath(root, locale);
            if (!fs.existsSync(file)) problems.push(`ui/lang/aura-saga/${locale}.json is missing`);
            else if (res.files[locale] !== undefined && fs.readFileSync(file, 'utf8') !== res.files[locale]) {
                problems.push(`ui/lang/aura-saga/${locale}.json differs from the generator output`);
            }
        }
    } else if (!problems.length) {
        fs.mkdirSync(outDir(root), { recursive: true });
        for (const locale of LOCALES) fs.writeFileSync(outPath(root, locale), res.files[locale]);
        console.log(`aura-saga-i18n: wrote ${LOCALES.length} files`);
    }
    for (const p of problems) console.error('aura-saga-i18n: ' + p);
    return problems.length ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = run(process.argv.slice(2));
}
```

- [ ] **Step 11: Run the locale suite and the generator check**

Run: `node scripts/test-aura-saga-i18n.mjs`

Expected: exit code 0 and 5 lines that start with `PASS`.

Run: `node scripts/aura-saga-i18n.mjs --check`

Expected: exit code 0.

- [ ] **Step 12: Run the whole AuraSaga chain and the Go guards**

Run: `npm run test:aura-saga`

Expected: exit code 0 and 221 lines that start with `PASS`.

Run: `go test ./ui -run "(?i)(AuraSaga)" -count=1`

Expected: exit code 0. The output ends with a line that starts with `ok` and names `aurago/ui`.

- [ ] **Step 13: Commit**

Run the graph check of section 0 first. `git diff --cached --name-only` must list only files of this task.

```bash
git add ui/js/desktop/apps/aura-saga/words.js ui/js/desktop/apps/aura-saga/sentence.js ui/js/desktop/apps/aura-saga/offers.js assets/aura-saga/i18n/en.json assets/aura-saga/i18n/de.json scripts/aura-saga-i18n.mjs scripts/aura-saga-sentence-scene.mjs scripts/test-aura-saga-sentence.mjs scripts/test-aura-saga-i18n.mjs
git diff --cached --name-only
git commit -m "feat(aura-saga): command sentences, offers and locale sources" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- ui/js/desktop/apps/aura-saga/words.js ui/js/desktop/apps/aura-saga/sentence.js ui/js/desktop/apps/aura-saga/offers.js assets/aura-saga/i18n/en.json assets/aura-saga/i18n/de.json scripts/aura-saga-i18n.mjs scripts/aura-saga-sentence-scene.mjs scripts/test-aura-saga-sentence.mjs scripts/test-aura-saga-i18n.mjs
```
