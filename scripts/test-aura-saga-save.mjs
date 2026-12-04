// AuraSaga save suite: envelope round trip, rejections, migrations, normalisation and decode limits.
import assert from 'node:assert/strict';
import { loadCore, check, summary } from './aura-saga-test-kit.mjs';

const SG = loadCore(['core', 'rng', 'pack-schema', 'pack', 'rules', 'text', 'world', 'state', 'save-core']);
const j = (v) => JSON.parse(JSON.stringify(v));

function files() {
    return {
        story: { v: 1, id: 'fix', start: { place: 'a' }, meters: { m: { min: 0, max: 6, start: 3 } }, items: ['key'] },
        places: { a: { exits: { n: { to: 'b' } } }, b: {} },
        things: {}, people: {}, dialogue: {}, beats: {}, rules: [], windows: {}, ai: {}
    };
}

const pack = SG.pack.build(files());

function sample() {
    const st = SG.state.initial(pack, 'seed-1');
    st.turns = 4;
    st.flags.door = true;
    st.meters.m = 5;
    st.items.push('key');
    st.visited.a = true;
    st.chronicle.push('Der Fährmann nickte.');
    return st;
}

const META = { at: '2026-12-04T10:00:00Z', title: 'Am Steg', log: ['saga.fix.place.a.desc'] };

await check('round trip keeps state and log', () => {
    const st = sample();
    const env = SG.saveCore.wrap(pack, st, META);
    assert.deepEqual(j({ format: env.format, v: env.v, story: env.story, packV: env.packV, at: env.at, title: env.title }),
        { format: 'aura-saga-save', v: 1, story: 'fix', packV: 1, at: '2026-12-04T10:00:00Z', title: 'Am Steg' });
    const text = SG.saveCore.encode(env);
    assert.equal(typeof text, 'string');
    const back = SG.saveCore.unwrap(pack, SG.saveCore.decode(text));
    assert.equal(back.ok, true);
    assert.equal(back.error, null);
    assert.deepEqual(j(back.state), j(st));
    assert.deepEqual(j(back.log), ['saga.fix.place.a.desc']);
});

await check('unwrap rejects a wrong format', () => {
    const env = j(SG.saveCore.wrap(pack, sample(), META));
    const res = SG.saveCore.unwrap(pack, Object.assign(env, { format: 'other-save' }));
    assert.deepEqual([res.ok, res.error, res.state], [false, 'format', null]);
    assert.equal(SG.saveCore.unwrap(pack, null).error, 'format');
});

await check('unwrap rejects a wrong story', () => {
    const env = j(SG.saveCore.wrap(pack, sample(), META));
    const res = SG.saveCore.unwrap(pack, Object.assign(env, { story: 'other' }));
    assert.deepEqual([res.ok, res.error], [false, 'story']);
});

await check('unwrap rejects a newer version', () => {
    const env = j(SG.saveCore.wrap(pack, sample(), META));
    const res = SG.saveCore.unwrap(pack, Object.assign(env, { v: SG.VERSION + 1 }));
    assert.deepEqual([res.ok, res.error], [false, 'version']);
});

await check('a registered migration upgrades an older envelope', () => {
    const old = j(SG.saveCore.wrap(pack, sample(), META));
    old.v = 0;
    old.state.meters = {};
    old.state.energy = 2;
    SG.saveCore.MIGRATIONS[0] = (env) => {
        env.state.meters = { m: env.state.energy };
        delete env.state.energy;
        return env;
    };
    const res = SG.saveCore.unwrap(pack, old);
    delete SG.saveCore.MIGRATIONS[0];
    assert.equal(res.ok, true);
    assert.equal(res.state.meters.m, 2);
    assert.equal('energy' in res.state, false);
    const missing = SG.saveCore.unwrap(pack, old);
    assert.deepEqual([missing.ok, missing.error], [false, 'version']);
});

await check('normalise clamps a tampered meter', () => {
    const env = j(SG.saveCore.wrap(pack, sample(), META));
    env.state.meters.m = 99;
    const res = SG.saveCore.unwrap(pack, env);
    assert.equal(res.ok, true);
    assert.equal(res.state.meters.m, 6);
});

await check('the log is bounded and cleaned, encode refuses an oversized save', () => {
    assert.equal(SG.saveCore.LOG_MAX, 200);
    const long = Array.from({ length: 250 }, (_, i) => 'e' + i);
    const back = SG.saveCore.unwrap(pack, SG.saveCore.wrap(pack, sample(), { log: long }));
    assert.deepEqual(j(back.log), long.slice(50));
    const mixed = SG.saveCore.unwrap(pack, SG.saveCore.wrap(pack, sample(), { log: [1, null, 'a', { k: 1 }, [2]] }));
    assert.deepEqual(j(mixed.log), ['a', { k: 1 }]);
    assert.equal(SG.saveCore.encode(SG.saveCore.wrap(pack, sample(), { title: 'x'.repeat(400001) })), null);
});

await check('decode limits', () => {
    assert.equal(SG.saveCore.FORMAT, 'aura-saga-save');
    assert.equal(SG.saveCore.MAX_BYTES, 400000);
    assert.equal(SG.saveCore.decode(42), null);
    assert.equal(SG.saveCore.decode('{"a":'), null);
    assert.equal(SG.saveCore.decode('x'.repeat(400001)), null);
    assert.deepEqual(j(SG.saveCore.decode('{"a":1}')), { a: 1 });
});

summary();
