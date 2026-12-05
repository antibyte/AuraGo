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
