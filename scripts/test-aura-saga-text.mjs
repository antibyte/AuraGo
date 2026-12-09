// AuraSaga text suite: text lookup and markers, word counts, place variants, exits, distances, state helpers.
import assert from 'node:assert/strict';
import { loadCore, check, summary } from './aura-saga-test-kit.mjs';

const SG = loadCore(['core', 'rng', 'pack-schema', 'pack', 'rules', 'text', 'world', 'state']);
const j = (v) => JSON.parse(JSON.stringify(v));

function files() {
    return {
        story: {
            v: 1, id: 'fix', start: { place: 'steg' },
            meters: { tide: { min: 0, max: 3, start: 0 }, watches: { min: 0, max: 6, start: 6 } },
            sets: { words: ['wasser', 'licht'] },
            slots: { tasche: { cap: 2, pool: ['brief', 'lampe'] } },
            items: ['schluessel'],
            records: { fahrt: ['wahr', 'schonend'] },
            chapters: [{ id: 'abend', phases: ['daemmerung', 'nacht'] }],
            endings: ['ende']
        },
        places: {
            steg: {
                image: 'steg',
                exits: { n: { to: 'haus' }, down: { to: 'ufer' } },
                things: ['glocke', { id: 'kiste', when: { not: { flag: 'kiste_weg' } } }],
                people: [{ id: 'kind', when: { phase: 'daemmerung' } }],
                variants: [
                    { id: 'flut', when: { meter: 'tide', gte: 2 }, image: 'steg_flut', text: true,
                        exits: { down: null, boat: { to: 'kahn' } }, things: ['glocke'], people: [] },
                    { id: 'nebel', when: { flag: 'nebel' } }
                ]
            },
            haus: { open: { phase: 'daemmerung' }, exits: { s: { to: 'steg' }, in: { to: 'kammer', when: { has: 'schluessel' } } } },
            kammer: { exits: { out: { to: 'haus' } } },
            ufer: { exits: { up: { to: 'steg' } } },
            kahn: { exits: { out: { to: 'steg' } } },
            insel: {}
        },
        things: { glocke: {}, kiste: {} },
        people: { kind: { dialogue: 'kind' } },
        dialogue: { kind: {} },
        beats: {}, rules: [], windows: {}, ai: {}
    };
}

const pack = SG.pack.build(files());
const de = {
    'saga.fix.title': 'Titel DE',
    'saga.fix.record.fahrt.wahr': 'Wir fuhren bei Nacht.',
    'saga.fix.set.words.licht.gloss': 'Licht',
    'saga.fix.place.haus.name': 'Fährhaus'
};
const en = { 'saga.fix.title': 'Title EN', 'saga.fix.place.steg.name': 'Landing' };
const tables = [en, de];
const fresh = () => SG.state.initial(pack, 'seed-1');
const ctxOf = (st) => ({ pack, state: st, tables });

await check('lookup order across two tables', () => {
    assert.equal(SG.text.lookup(tables, 'saga.fix.title'), 'Title EN');
    assert.equal(SG.text.lookup(tables, 'saga.fix.place.haus.name'), 'Fährhaus');
    assert.equal(SG.text.lookup(tables, 'saga.fix.nope'), null);
    assert.equal(SG.text.lookup(de, 'saga.fix.title'), 'Titel DE');
});

await check('segments meter marker', () => {
    const st = fresh();
    st.meters.tide = 2;
    assert.deepEqual(j(SG.text.segments('Pegel {meter:tide} Fuß', ctxOf(st))), [
        { t: 'text', v: 'Pegel ' }, { t: 'meter', id: 'tide', v: '2' }, { t: 'text', v: ' Fuß' }
    ]);
});

await check('segments record marker', () => {
    const st = fresh();
    assert.deepEqual(j(SG.text.segments('{record:fahrt}', ctxOf(st))), [{ t: 'record', entry: 'fahrt', v: '' }]);
    st.records.fahrt = 'wahr';
    assert.deepEqual(j(SG.text.segments('{record:fahrt}', ctxOf(st))), [{ t: 'record', entry: 'fahrt', v: 'Wir fuhren bei Nacht.' }]);
});

await check('segments name marker', () => {
    assert.deepEqual(j(SG.text.segments('Zum {name:place.haus}.', ctxOf(fresh()))), [
        { t: 'text', v: 'Zum ' }, { t: 'name', kind: 'place', id: 'haus', v: 'Fährhaus' }, { t: 'text', v: '.' }
    ]);
});

await check('segments word known and unknown', () => {
    const st = fresh();
    assert.deepEqual(j(SG.text.segments('Das [[word:words.licht]] brennt', ctxOf(st))), [
        { t: 'text', v: 'Das ' }, { t: 'word', set: 'words', id: 'licht', known: false, v: 'licht' }, { t: 'text', v: ' brennt' }
    ]);
    st.sets.words.push('licht');
    assert.deepEqual(j(SG.text.segments('Das [[word:words.licht]] brennt', ctxOf(st)))[1],
        { t: 'word', set: 'words', id: 'licht', known: true, v: 'Licht' });
});

await check('segments keep unknown markers as text', () => {
    const src = '{foo:bar} und {meter:nix} [[word:words.feuer]]';
    assert.deepEqual(j(SG.text.segments(src, ctxOf(fresh()))), [{ t: 'text', v: src }]);
});

await check('plain joins segments', () => {
    const st = fresh();
    st.meters.tide = 2;
    const src = 'Das [[word:words.licht]] brennt {meter:tide}';
    const segs = SG.text.segments(src, ctxOf(st));
    assert.equal(SG.text.plain(segs), 'Das ' + String.fromCharCode(0x2026) + ' brennt 2', 'an unknown word never prints its id');
    assert.equal(SG.text.plain(segs, { unknown: '?' }), 'Das ? brennt 2');
    assert.equal(SG.text.plain(segs, {}), 'Das ' + String.fromCharCode(0x2026) + ' brennt 2');
    st.sets.words.push('licht');
    assert.equal(SG.text.plain(SG.text.segments(src, ctxOf(st))), 'Das Licht brennt 2');
});

await check('wordCount German and Japanese', () => {
    assert.equal(SG.text.wordCount('Der Fährmann wartet am Steg.'), 5);
    assert.equal(SG.text.wordCount('渡し守は桟橋で待っている'), 6);
    assert.equal(SG.text.wordCount(''), 0);
    assert.equal(SG.text.wordCount('   '), 0);
});

await check('variant selection and exit merge with null removal', () => {
    const st = fresh();
    assert.equal(SG.world.variant(pack, st, 'steg'), null);
    assert.deepEqual(j(SG.world.exits(pack, st, 'steg')), [
        { dir: 'n', to: 'haus', cost: null, open: true }, { dir: 'down', to: 'ufer', cost: null, open: true }
    ]);
    st.meters.tide = 2;
    assert.equal(SG.world.variant(pack, st, 'steg').id, 'flut');
    assert.deepEqual(j(SG.world.exits(pack, st, 'steg')), [
        { dir: 'n', to: 'haus', cost: null, open: true }, { dir: 'boat', to: 'kahn', cost: null, open: true }
    ]);
});

await check('view applies the active variant', () => {
    const st = fresh();
    assert.deepEqual(j(SG.world.view(pack, st)), {
        place: 'steg', variant: null, image: 'steg', descKey: 'saga.fix.place.steg.desc',
        exits: [{ dir: 'n', to: 'haus', cost: null, open: true }, { dir: 'down', to: 'ufer', cost: null, open: true }],
        things: ['glocke', 'kiste'], people: ['kind']
    });
    st.flags.kiste_weg = true;
    assert.deepEqual(j(SG.world.view(pack, st).things), ['glocke']);
    delete st.flags.kiste_weg;
    st.flags.nebel = true;
    const fog = j(SG.world.view(pack, st));
    assert.deepEqual([fog.variant, fog.image, fog.descKey], ['nebel', 'steg', 'saga.fix.place.steg.desc']);
    assert.deepEqual(fog.things, ['glocke', 'kiste']);
    st.meters.tide = 2;
    const flood = j(SG.world.view(pack, st));
    assert.deepEqual([flood.variant, flood.image, flood.descKey], ['flut', 'steg_flut', 'saga.fix.place.steg.variant.flut']);
    assert.deepEqual(flood.things, ['glocke']);
    assert.deepEqual(flood.people, []);
});

await check('isOpen and exit conditions', () => {
    const st = fresh();
    assert.equal(SG.world.isOpen(pack, st, 'haus'), true);
    assert.equal(SG.world.isOpen(pack, st, 'ufer'), true);
    assert.equal(SG.world.isOpen(pack, st, 'nirgends'), false);
    assert.deepEqual(j(SG.world.exits(pack, st, 'haus')).map((e) => e.dir), ['s']);
    st.items.push('schluessel');
    assert.deepEqual(j(SG.world.exits(pack, st, 'haus')), [
        { dir: 's', to: 'steg', cost: null, open: true }, { dir: 'in', to: 'kammer', cost: null, open: true }
    ]);
    st.phase = 1;
    assert.equal(SG.world.isOpen(pack, st, 'haus'), false);
});

await check('distance direct, two steps and unreachable', () => {
    const st = fresh();
    assert.equal(SG.world.distance(pack, st, 'steg', ['steg'], 5), 0);
    assert.equal(SG.world.distance(pack, st, 'steg', ['haus'], 5), 1);
    assert.equal(SG.world.distance(pack, st, 'steg', ['kammer'], 5), Infinity);
    st.items.push('schluessel');
    assert.equal(SG.world.distance(pack, st, 'steg', ['kammer', 'insel'], 5), 2);
    assert.equal(SG.world.distance(pack, st, 'steg', ['kammer'], 1), Infinity);
    assert.equal(SG.world.distance(pack, st, 'steg', ['insel'], 9), Infinity);
});

await check('enter emits place and text, first only once', () => {
    const d = fresh();
    const ev = [];
    SG.world.enter(pack, d, 'steg', ev);
    assert.equal(d.place, 'steg');
    assert.equal(d.visited.steg, true);
    assert.deepEqual(j(ev), [{ t: 'place', id: 'steg', variant: null, first: true }, { t: 'text', key: 'saga.fix.place.steg.desc' }]);
    const ev2 = [];
    d.meters.tide = 2;
    SG.world.enter(pack, d, 'steg', ev2);
    assert.deepEqual(j(ev2), [
        { t: 'place', id: 'steg', variant: 'flut', first: false }, { t: 'text', key: 'saga.fix.place.steg.variant.flut' }
    ]);
});

await check('initial state shape', () => {
    assert.deepEqual(j(SG.state.initial(pack, 'seed-1')), {
        v: 1, story: 'fix', seed: 'seed-1', turns: 0, place: 'steg', chapter: 0, phase: 0,
        flags: {}, meters: { tide: 0, watches: 6 }, items: [], sets: { words: [] }, slots: { tasche: [] }, records: {},
        visited: {}, seen: {}, journal: [], chronicle: [], windows: {}, talk: null, beat: null, queue: [], pending: [], ending: null
    });
});

await check('normalise repairs a damaged object', () => {
    const raw = {
        v: 1, story: 'other', seed: 'seed-9', turns: -3, place: 'mond', chapter: 4, phase: 'x',
        flags: { ok: true, 'Bad Id': true, off: false }, meters: { tide: 99, watches: 'viel', ghost: 1 },
        items: ['schluessel', 'schluessel', 'stein'], sets: { words: ['licht', 'feuer'], fremd: ['x'] },
        slots: { tasche: ['brief', 'lampe', 'brief', 'gold'] }, records: { fahrt: 'wahr', nix: 'a' },
        visited: { steg: true, mond: true }, seen: { 'beat:nope': true, 'window:x': true },
        journal: ['saga.fix.journal.a', 7], chronicle: Array.from({ length: 15 }, (_, i) => 'f' + i + 'x'.repeat(200)),
        windows: { nope: { played: 1, last: 0 } }, talk: { person: 'kind' }, beat: { id: 'nope' }, queue: ['nope'], ending: 'ende'
    };
    const n = j(SG.state.normalise(pack, raw));
    assert.deepEqual([n.v, n.story, n.seed, n.turns, n.place, n.chapter, n.phase], [1, 'fix', 'seed-9', 0, 'steg', 0, 0]);
    assert.deepEqual(n.flags, { ok: true });
    assert.deepEqual(n.meters, { tide: 3, watches: 6 });
    assert.deepEqual(n.items, ['schluessel']);
    assert.deepEqual(n.sets, { words: ['licht'] });
    assert.deepEqual(n.slots, { tasche: ['brief', 'lampe'] });
    assert.deepEqual(n.records, { fahrt: 'wahr' });
    assert.deepEqual(n.visited, { steg: true });
    assert.deepEqual(n.seen, {});
    assert.deepEqual(n.journal, ['saga.fix.journal.a']);
    assert.equal(n.chronicle.length, 12);
    assert.ok(n.chronicle[0].startsWith('f3'));
    assert.ok(n.chronicle.every((x) => x.length === 140));
    assert.deepEqual(n.windows, {});
    assert.deepEqual(n.talk, { person: 'kind' });
    assert.deepEqual([n.beat, n.queue, n.ending], [null, [], 'ende']);
    assert.deepEqual(j(SG.state.normalise(pack, null)), j(SG.state.initial(pack, '')));
});

await check('normalise keeps only the known pending values in order', () => {
    const n = SG.state.normalise(pack, { pending: ['phase', 'x', 'enter', 'phase'] });
    assert.deepEqual(j(n.pending), ['enter', 'phase']);
});

await check('normalise cleans the chronicle and the journal', () => {
    const n = SG.state.normalise(pack, {
        chronicle: ['a' + String.fromCharCode(10) + 'b', 7, '   '],
        journal: ['saga.x.journal.a', 'Bad Key', 'saga.x.journal.a', 5]
    });
    assert.deepEqual(j(n.chronicle), ['a b']);
    assert.deepEqual(j(n.journal), ['saga.x.journal.a']);
});

await check('digest is sorted and holds ids only', () => {
    const st = fresh();
    st.flags = { zeta: true, alpha: true };
    st.items = ['schluessel'];
    st.sets.words = ['wasser', 'licht'];
    st.slots.tasche = ['lampe', 'brief'];
    st.records = { fahrt: 'wahr' };
    st.seen = { 'window:b': true, 'beat:a': true };
    st.phase = 1;
    st.chronicle = ['zwei', 'eins'];
    assert.deepEqual(j(SG.state.digest(pack, st)), {
        place: 'steg', chapter: 'abend', phase: 'nacht', meters: { tide: 0, watches: 6 },
        flags: ['alpha', 'zeta'], items: ['schluessel'], sets: { words: ['licht', 'wasser'] },
        slots: { tasche: ['brief', 'lampe'] }, records: { fahrt: 'wahr' }, seen: ['beat:a', 'window:b'],
        chronicle: ['zwei', 'eins']
    });
    assert.equal(SG.state.chapterId(pack, st), 'abend');
    assert.equal(SG.state.phaseId(pack, st), 'nacht');
});

summary();
