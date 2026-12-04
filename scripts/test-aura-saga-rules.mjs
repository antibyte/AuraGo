// AuraSaga rules suite: pack build defaults, every condition node, every effect node and costs.
import assert from 'node:assert/strict';
import { loadCore, check, summary } from './aura-saga-test-kit.mjs';

const NEED = ['core', 'rng', 'pack-schema', 'pack', 'rules'];
const SG = loadCore(NEED);
const j = (v) => JSON.parse(JSON.stringify(v));

function files() {
    return {
        story: {
            v: 1, id: 'fix', start: { place: 'a' },
            meters: { m: { min: 0, max: 6, start: 3 } },
            sets: { words: ['wasser', 'licht'] },
            slots: { bag: { cap: 1, pool: ['brief', 'lampe'] } },
            items: ['key'],
            records: { log: ['wahr', 'falsch'] },
            chapters: [{ id: 'c1', phases: ['p1', 'p2'] }, { id: 'c2', phases: ['p3'] }],
            endings: ['fin', 'other']
        },
        places: {
            a: { exits: { n: { to: 'b' } }, things: ['box'] },
            b: { exits: { s: { to: 'a', cost: { m: 1 } } } }
        },
        things: { box: { verbs: { use: [{ with: 'key', do: [{ set: 'open' }], say: 'opened' }, {}] } } },
        people: { kid: { dialogue: 'kid' } },
        dialogue: { kid: { greet: [{ say: 'hi' }], topics: [{ id: 'ask' }] } },
        beats: { intro: { lines: 1, choices: [{ id: 'yes' }] } },
        rules: [{ id: 'r1', when: { flag: 'never' }, do: [{ set: 'x' }] }],
        windows: { w: { at: ['a'], fallbacks: [{ id: 'f1' }, { id: 'f2', options: [{ id: 'o' }] }] } },
        ai: {}
    };
}

const pack = SG.pack.build(files());

function draft(over = {}) {
    return Object.assign({
        v: 1, story: 'fix', seed: 'seed-1', turns: 0, place: 'a', chapter: 0, phase: 0,
        flags: {}, meters: { m: 3 }, items: [], sets: { words: [] }, slots: { bag: [] }, records: {},
        visited: { a: true }, seen: {}, journal: [], chronicle: [], windows: {}, talk: null, beat: null, queue: [], pending: [], ending: null
    }, over);
}

function run(effects, d = draft()) {
    const events = [];
    SG.rules.apply(pack, d, effects, events);
    return { d, ev: j(events) };
}

await check('build fills the defaults of 2.11', () => {
    assert.equal(pack.id, 'fix');
    assert.equal(pack.v, 1);
    assert.deepEqual(j(pack.story.verbs), {});
    assert.equal(pack.story.start.beat, null);
    const a = pack.places.a;
    assert.equal(a.open, null);
    assert.deepEqual(j(a.variants), []);
    assert.deepEqual(j(a.people), []);
    assert.deepEqual(j(a.things), [{ id: 'box', when: null }]);
    assert.deepEqual(j(a.exits.n), { to: 'b', when: null, cost: null });
    assert.deepEqual(j(pack.places.b.exits.s), { to: 'a', when: null, cost: { m: 1 } });
    assert.deepEqual(j(pack.things.box.verbs.use[1]), { when: null, with: null, cost: null, do: [], say: 'default' });
    assert.equal(pack.things.box.verbs.use[0].say, 'opened');
    assert.deepEqual(j(pack.people.kid.verbs), {});
    assert.equal(pack.people.kid.ai, null);
    assert.deepEqual(j(pack.dialogue.kid.greet), [{ when: null, say: 'hi' }]);
    assert.deepEqual(j(pack.dialogue.kid.topics[0]), { id: 'ask', when: null, once: false, cost: null, lines: 1, do: [] });
    assert.deepEqual(j(pack.beats.intro), { lines: 1, scene: null, do: [], choices: [{ id: 'yes', when: null, cost: null, do: [] }] });
    assert.equal(pack.rules[0].once, true);
    assert.deepEqual(j(pack.windows.w), {
        at: ['a'], trigger: 'enter', when: null, instances: 1, cooldown: 0, reads: [], cast: [], images: [], sprites: [],
        bundles: {}, maxWords: 140,
        fallbacks: [{ id: 'f1', when: null, lines: 1, options: [] }, { id: 'f2', when: null, lines: 1, options: [{ id: 'o', bundle: null }] }]
    });
});

await check('build freezes and leaves the input alone', () => {
    const input = files();
    const p = SG.pack.build(input);
    assert.ok(Object.isFrozen(p));
    assert.ok(Object.isFrozen(p.story.meters.m));
    assert.ok(Object.isFrozen(p.places.a.things[0]));
    assert.ok(Object.isFrozen(p.windows.w.fallbacks[1].options));
    assert.equal(input.places.a.things[0], 'box');
    assert.equal(Object.isFrozen(input), false);
});

await check('build throws on a schema error', () => {
    const bad = files();
    bad.places.a.exits.n.to = 'zzz';
    assert.throws(() => SG.pack.build(bad), (e) => e.message.includes('places.json: a.exits.n.to: unknown place "zzz"'));
});

await check('textKey', () => {
    assert.equal(SG.pack.textKey(pack, 'place', 'a', 'desc'), 'saga.fix.place.a.desc');
    assert.equal(SG.pack.textKey(pack, 'title'), 'saga.fix.title');
});

const CONDITIONS = [
    ['all', { all: [{ flag: 'f' }, { at: 'a' }] }, draft({ flags: { f: true } }), draft()],
    ['any', { any: [{ flag: 'f' }, { flag: 'g' }] }, draft({ flags: { g: true } }), draft()],
    ['not', { not: { flag: 'f' } }, draft(), draft({ flags: { f: true } })],
    ['flag', { flag: 'f' }, draft({ flags: { f: true } }), draft()],
    ['meter eq', { meter: 'm', eq: 3 }, draft(), draft({ meters: { m: 4 } })],
    ['meter gte', { meter: 'm', gte: 3 }, draft(), draft({ meters: { m: 2 } })],
    ['meter lte', { meter: 'm', lte: 3 }, draft(), draft({ meters: { m: 4 } })],
    ['meter between', { meter: 'm', between: [2, 3] }, draft(), draft({ meters: { m: 1 } })],
    ['has', { has: 'key' }, draft({ items: ['key'] }), draft()],
    ['at', { at: 'b' }, draft({ place: 'b' }), draft()],
    ['visited', { visited: 'b' }, draft({ visited: { a: true, b: true } }), draft()],
    ['seen', { seen: 'beat:intro' }, draft({ seen: { 'beat:intro': true } }), draft()],
    ['chapter', { chapter: 'c2' }, draft({ chapter: 1 }), draft()],
    ['phase', { phase: 'p2' }, draft({ phase: 1 }), draft()],
    ['slot contains', { slot: 'bag', contains: 'brief' }, draft({ slots: { bag: ['brief'] } }), draft()],
    ['slot gte', { slot: 'bag', gte: 1 }, draft({ slots: { bag: ['lampe'] } }), draft()],
    ['slot lte', { slot: 'bag', lte: 0 }, draft(), draft({ slots: { bag: ['lampe'] } })],
    ['inSet', { inSet: 'words', id: 'licht' }, draft({ sets: { words: ['licht'] } }), draft()],
    ['record', { record: 'log' }, draft({ records: { log: 'falsch' } }), draft()],
    ['record is', { record: 'log', is: 'wahr' }, draft({ records: { log: 'wahr' } }), draft({ records: { log: 'falsch' } })],
    ['ending', { ending: 'fin' }, draft(), draft(), { endings: ['fin'] }]
];

for (const [name, cond, yes, no, yesCtx] of CONDITIONS) {
    await check('condition ' + name, () => {
        assert.equal(SG.rules.test(pack, yes, cond, yesCtx), true);
        assert.equal(SG.rules.test(pack, no, cond), false);
    });
}

await check('condition null is true', () => {
    assert.equal(SG.rules.test(pack, draft(), null), true);
    assert.equal(SG.rules.test(pack, draft(), undefined), true);
});

await check('condition chance is seeded', () => {
    const st = draft({ seed: 'seed-1', turns: 4 });
    const expected = SG.rng.fromSeed('seed-1', 'coin', 4).next() < 0.5;
    assert.equal(SG.rules.test(pack, st, { chance: 0.5, salt: 'coin' }), expected);
    assert.equal(SG.rules.test(pack, st, { chance: 0.5, salt: 'coin' }), expected);
    assert.equal(SG.rules.test(pack, st, { chance: 0, salt: 'coin' }), false);
    assert.equal(SG.rules.test(pack, st, { chance: 1, salt: 'coin' }), true);
});

await check('effect set and clear', () => {
    const { d, ev } = run([{ set: 'f' }]);
    assert.equal(d.flags.f, true);
    assert.deepEqual(ev, []);
    run([{ clear: 'f' }], d);
    assert.equal('f' in d.flags, false);
});

await check('effect add clamps and emits meter', () => {
    assert.deepEqual(run([{ add: { m: 2 } }]).ev, [{ t: 'meter', id: 'm', from: 3, to: 5 }]);
    const up = run([{ add: { m: 9 } }]);
    assert.equal(up.d.meters.m, 6);
    assert.deepEqual(up.ev, [{ t: 'meter', id: 'm', from: 3, to: 6 }]);
    assert.equal(run([{ add: { m: -9 } }]).d.meters.m, 0);
});

await check('effect setMeter clamps and skips no-ops', () => {
    const r = run([{ setMeter: { m: 10 } }]);
    assert.equal(r.d.meters.m, 6);
    assert.deepEqual(r.ev, [{ t: 'meter', id: 'm', from: 3, to: 6 }]);
    assert.deepEqual(run([{ setMeter: { m: 3 } }]).ev, []);
});

await check('effect give and take', () => {
    const g = run([{ give: 'key' }]);
    assert.deepEqual(j(g.d.items), ['key']);
    assert.deepEqual(g.ev, [{ t: 'item', op: 'give', id: 'key' }]);
    const t = run([{ take: 'key' }], g.d);
    assert.deepEqual(j(t.d.items), []);
    assert.deepEqual(t.ev, [{ t: 'item', op: 'take', id: 'key' }]);
});

await check('effect move goes through world.enter', () => {
    const SG2 = loadCore(NEED);
    const pack2 = SG2.pack.build(files());
    const calls = [];
    SG2.world = {
        enter(p, d, id, events) {
            calls.push(id);
            d.place = id;
            events.push({ t: 'place', id, variant: null, first: true });
        }
    };
    const d = draft();
    const events = [];
    SG2.rules.apply(pack2, d, [{ move: 'b' }], events);
    assert.deepEqual(calls, ['b']);
    assert.equal(d.place, 'b');
    assert.deepEqual(j(events), [{ t: 'place', id: 'b', variant: null, first: true }]);
});

await check('effect learn', () => {
    const { d, ev } = run([{ learn: { set: 'words', id: 'licht' } }]);
    assert.deepEqual(j(d.sets.words), ['licht']);
    assert.deepEqual(ev, [{ t: 'learn', set: 'words', id: 'licht' }]);
});

await check('effect slotPut and full slot refuse', () => {
    const put = run([{ slotPut: { slot: 'bag', id: 'brief' } }]);
    assert.deepEqual(j(put.d.slots.bag), ['brief']);
    assert.deepEqual(put.ev, [{ t: 'slot', slot: 'bag', op: 'put', id: 'brief' }]);
    const full = run([{ slotPut: { slot: 'bag', id: 'lampe' } }], put.d);
    assert.deepEqual(j(full.d.slots.bag), ['brief']);
    assert.deepEqual(full.ev, [{ t: 'refuse', why: 'full', key: 'saga.ui.refuse.full' }]);
});

await check('effect slotRemove', () => {
    const { d, ev } = run([{ slotRemove: { slot: 'bag', id: 'brief' } }], draft({ slots: { bag: ['brief'] } }));
    assert.deepEqual(j(d.slots.bag), []);
    assert.deepEqual(ev, [{ t: 'slot', slot: 'bag', op: 'remove', id: 'brief' }]);
});

await check('effect record', () => {
    const { d, ev } = run([{ record: { entry: 'log', variant: 'wahr' } }]);
    assert.equal(d.records.log, 'wahr');
    assert.deepEqual(ev, [{ t: 'record', entry: 'log', variant: 'wahr' }]);
});

await check('effect beat queues', () => {
    const { d, ev } = run([{ beat: 'intro' }]);
    assert.deepEqual(j(d.queue), ['intro']);
    assert.deepEqual(ev, []);
});

await check('effect advance wraps phases and stops at the end', () => {
    const d = draft();
    assert.deepEqual(run([{ advance: 'phase' }], d).ev, [{ t: 'phase', chapter: 'c1', phase: 'p2' }]);
    assert.deepEqual([d.chapter, d.phase], [0, 1]);
    assert.deepEqual(run([{ advance: 'phase' }], d).ev, [{ t: 'phase', chapter: 'c2', phase: 'p3' }]);
    assert.deepEqual([d.chapter, d.phase], [1, 0]);
    assert.deepEqual(run([{ advance: 'phase' }], d).ev, []);
    assert.deepEqual([d.chapter, d.phase], [1, 0]);
    const c = run([{ advance: 'chapter' }], draft({ phase: 1 }));
    assert.deepEqual([c.d.chapter, c.d.phase], [1, 0]);
    assert.deepEqual(c.ev, [{ t: 'phase', chapter: 'c2', phase: 'p3' }]);
});

await check('effect journal', () => {
    const { d, ev } = run([{ journal: 'fund' }]);
    assert.deepEqual(j(d.journal), ['saga.fix.journal.fund']);
    assert.deepEqual(ev, [{ t: 'journal', key: 'saga.fix.journal.fund' }]);
});

await check('effect cue', () => {
    assert.deepEqual(run([{ cue: { kind: 'sfx', id: 'glocke' } }]).ev, [{ t: 'cue', kind: 'sfx', id: 'glocke' }]);
});

await check('effect ending only once', () => {
    const { d, ev } = run([{ ending: 'fin' }, { ending: 'other' }]);
    assert.equal(d.ending, 'fin');
    assert.deepEqual(ev, [{ t: 'ending', id: 'fin' }]);
});

await check('cost cannot be paid at the meter minimum', () => {
    assert.equal(SG.rules.canPay(pack, draft({ meters: { m: 0 } }), { m: 1 }), false);
    assert.equal(SG.rules.canPay(pack, draft({ meters: { m: 1 } }), { m: 1 }), true);
    assert.equal(SG.rules.canPay(pack, draft(), null), true);
    const d = draft();
    const events = [];
    SG.rules.pay(pack, d, { m: 2 }, events);
    assert.equal(d.meters.m, 1);
    assert.deepEqual(j(events), [{ t: 'meter', id: 'm', from: 3, to: 1 }]);
});

summary();
