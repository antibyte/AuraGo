// AuraSaga director suite: near windows, staleness hash, cache, request plan, fallback pick, breaker, chronicle.
import assert from 'node:assert/strict';
import { loadCore, check, summary } from './aura-saga-test-kit.mjs';

const SG = loadCore(['pack', 'rules', 'world', 'state', 'triggers', 'director']);
const plain = (v) => JSON.parse(JSON.stringify(v));

// Four places in a line: d - a - b - c. The enter window waits at c, two exits from the start a.
const FILES = {
    story: {
        v: 1, id: 'dirfix', sourceLocale: 'de', start: { place: 'a' },
        meters: { mut: { min: 0, max: 5, start: 0, hud: 'counter' } },
        chapters: [{ id: 'abend', phases: ['tag', 'nacht'] }],
        endings: ['ende']
    },
    places: {
        d: { exits: { e: { to: 'a' } } },
        a: { exits: { w: { to: 'd' }, e: { to: 'b' } } },
        b: { exits: { w: { to: 'a' }, e: { to: 'c' } } },
        c: { exits: { w: { to: 'b' } } }
    },
    things: {}, people: {}, dialogue: {}, beats: {}, rules: [],
    windows: {
        ankunft: {
            trigger: 'enter', at: ['c'], reads: ['meter:mut', 'flag:offen'],
            fallbacks: [{ id: 'a', lines: 1 }, { id: 'b', lines: 1 }]
        },
        traum: {
            trigger: 'phase', when: { phase: 'nacht' }, instances: 2, reads: ['phase'],
            fallbacks: [{ id: 'eins', lines: 1 }, { id: 'zwei', lines: 1 }, { id: 'drei', lines: 1, when: { flag: 'mond' } }]
        }
    },
    ai: {
        tone: 'still', world: [], persons: {}, secrets: [],
        windows: { ankunft: { purpose: 'Ankunft am Ende des Wegs', brief: 'kurz' }, traum: { purpose: 'Ein Traum', brief: 'kurz' } }
    }
};
const pack = SG.pack.build(FILES);
const base = plain(SG.state.initial(pack, 'director-seed'));
function edit(fn) {
    const s = JSON.parse(JSON.stringify(base));
    fn(s);
    return s;
}

await check('near lists windows up to two exits away', () => {
    assert.deepEqual(plain(SG.director.near(pack, base)), [{ id: 'ankunft', instance: 1 }, { id: 'traum', instance: 1 }]);
    assert.deepEqual(plain(SG.director.near(pack, edit((s) => { s.place = 'd'; }))), [{ id: 'traum', instance: 1 }]);
    const later = edit((s) => { s.windows.ankunft = { played: 1, last: 0 }; s.phase = 1; });
    assert.deepEqual(plain(SG.director.near(pack, later)), [{ id: 'traum', instance: 1 }]);
});

await check('inputsHash follows only the declared reads', () => {
    const h = SG.director.inputsHash(pack, base, 'ankunft');
    assert.match(h, /^[0-9a-f]{8}$/);
    assert.notEqual(SG.director.inputsHash(pack, edit((s) => { s.meters.mut = 2; }), 'ankunft'), h);
    assert.notEqual(SG.director.inputsHash(pack, edit((s) => { s.flags.offen = true; }), 'ankunft'), h);
    assert.notEqual(SG.director.inputsHash(pack, edit((s) => { s.chronicle.push('Ein Fakt'); }), 'ankunft'), h);
    assert.equal(SG.director.inputsHash(pack, edit((s) => { s.flags.anders = true; s.place = 'b'; }), 'ankunft'), h);
});

await check('cache put, take, eviction and drop', () => {
    const c = SG.director.createCache(2);
    c.put('k|1', 'eins');
    c.put('k|2', 'zwei');
    c.put('k|3', 'drei');
    assert.equal(c.size(), 2);
    assert.equal(c.has('k|1'), false);
    assert.equal(c.take('k|2'), 'zwei');
    assert.equal(c.has('k|2'), false);
    assert.equal(c.take('k|2'), null);
    c.put('x|1', 'x');
    assert.equal(c.drop('k|'), 1);
    assert.equal(c.size(), 1);
    const d = SG.director.createCache();
    for (let i = 0; i < 9; i += 1) d.put('w|' + i, i);
    assert.equal(d.size(), 8);
    assert.equal(d.has('w|0'), false);
});

await check('plan keeps two requests at most and skips cached and outstanding keys', () => {
    const cache = SG.director.createCache();
    const first = plain(SG.director.plan(pack, base, cache, 'de', []));
    assert.deepEqual(first.map((r) => r.window), ['ankunft', 'traum']);
    assert.equal(first[0].instance, 1);
    assert.equal(first[0].key, 'dirfix|ankunft|1|de|' + SG.director.inputsHash(pack, base, 'ankunft'));
    assert.equal(first[0].key, SG.director.cacheKey(pack, 'ankunft', 1, 'de', first[0].hash));
    assert.deepEqual(plain(SG.director.plan(pack, base, cache, 'de', ['x', 'y'])), []);
    assert.deepEqual(plain(SG.director.plan(pack, base, cache, 'de', [first[0].key])).map((r) => r.window), ['traum']);
    cache.put(first[1].key, { paragraphs: ['Traum'] });
    assert.deepEqual(plain(SG.director.plan(pack, base, cache, 'de', [])).map((r) => r.window), ['ankunft']);
    assert.equal(cache.has(first[1].key), true);
});

await check('plan drops a stale cached result and asks again', () => {
    const cache = SG.director.createCache();
    const old = plain(SG.director.plan(pack, base, cache, 'de', []))[0];
    const other = 'dirfix|ankunft|1|en|' + old.hash;
    cache.put(old.key, { paragraphs: ['alt'] });
    cache.put(other, { paragraphs: ['old'] });
    const next = plain(SG.director.plan(pack, edit((s) => { s.meters.mut = 3; }), cache, 'de', []));
    assert.equal(cache.has(old.key), false);
    assert.equal(cache.has(other), true);
    assert.equal(next[0].window, 'ankunft');
    assert.notEqual(next[0].hash, old.hash);
});

await check('pickFallback prefers unseen fallbacks, honours when and is seeded', () => {
    const pick = (s) => SG.director.pickFallback(pack, s, 'traum').id;
    const first = pick(base);
    assert.ok(['eins', 'zwei'].includes(first));
    assert.equal(pick(base), first);
    assert.equal(pick(edit((s) => { s.seen['fallback:traum.eins'] = true; })), 'zwei');
    const bothSeen = (s) => { s.seen['fallback:traum.eins'] = true; s.seen['fallback:traum.zwei'] = true; };
    assert.ok(['eins', 'zwei'].includes(pick(edit(bothSeen))));
    assert.equal(pick(edit((s) => { bothSeen(s); s.flags.mond = true; })), 'drei');
    assert.equal(SG.director.pickFallback(pack, base, 'gibtsnicht'), null);
});

await check('breaker opens after three failures in a row', () => {
    const b = SG.director.createBreaker();
    b.fail();
    b.fail();
    assert.equal(b.isOpen(), false);
    b.fail();
    assert.equal(b.isOpen(), true);
    b.ok();
    assert.equal(b.isOpen(), true);
    const c = SG.director.createBreaker(3);
    c.fail();
    c.fail();
    c.ok();
    c.fail();
    c.fail();
    assert.equal(c.isOpen(), false);
});

await check('chronicle trims, cuts and keeps the last 12', () => {
    const draft = { chronicle: [] };
    for (let i = 1; i <= 14; i += 1) SG.director.chronicle(draft, ' Tatsache ' + i + ' ');
    assert.equal(draft.chronicle.length, 12);
    assert.equal(draft.chronicle[0], 'Tatsache 3');
    assert.equal(draft.chronicle[11], 'Tatsache 14');
    SG.director.chronicle(draft, 'x'.repeat(200));
    SG.director.chronicle(draft, '   ');
    SG.director.chronicle(draft, 42);
    SG.director.chronicle(draft, null);
    assert.equal(draft.chronicle.length, 12);
    assert.equal(draft.chronicle[11], 'x'.repeat(140));
    const empty = {};
    SG.director.chronicle(empty, 'eins');
    assert.deepEqual(plain(empty.chronicle), ['eins']);
});

await check('V5 chronicle stores one plain line', () => {
    const draft = { chronicle: [] };
    SG.director.chronicle(draft, 'a' + String.fromCodePoint(10) + 'b' + String.fromCodePoint(0x202e));
    assert.deepEqual(plain(draft.chronicle), ['a b']);
});

await check('V6 inputsHash sees chronicle content', () => {
    const full = (last) => edit((s) => {
        s.chronicle = Array.from({ length: 11 }, (_, i) => 'Fakt ' + i);
        s.chronicle.push(last);
    });
    const h = SG.director.inputsHash(pack, full('Ende A'), 'ankunft');
    assert.notEqual(SG.director.inputsHash(pack, full('Ende B'), 'ankunft'), h);
    assert.equal(SG.director.inputsHash(pack, full('Ende A'), 'ankunft'), h);
});

summary();
