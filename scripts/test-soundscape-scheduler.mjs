// Scheduler and ducking rules of the chat soundscape engine. Run: node scripts/test-soundscape-scheduler.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The engine is a classic browser script; evaluate it with a module object to get its pure parts.
const loaded = { exports: {} };
new Function('module', readFileSync(new URL('../ui/js/chat/soundscape-engine.js', import.meta.url), 'utf8'))(loaded);
const engine = loaded.exports;
const rng = engine.seededRandom(7);

// Shuffle: every track once per round, never twice in a row across the wrap.
const bag = engine.shuffleBag(3, rng);
const order = Array.from({ length: 300 }, () => bag());
for (let i = 0; i < order.length; i += 3) assert.equal(new Set(order.slice(i, i + 3)).size, 3);
assert.ok(order.every((value, i) => value !== order[i - 1]), 'a track repeated');

// Random one shots: times stay in range, one voice per kind, three together.
const entries = ['a', 'b', 'c', 'd'].map(id => ({ id, src: [id + '.ogg'], everyS: [10, 20] }));
const schedule = engine.randomSchedule(entries, rng, 100);
for (const item of schedule.items) {
    assert.ok(item.nextAt >= 103 && item.nextAt <= 112, 'first time ' + item.nextAt);
    for (let i = 0; i < 50; i++) {
        schedule.plan(item, 1000, false);
        assert.ok(item.nextAt >= 1010 && item.nextAt <= 1020);
        schedule.plan(item, 1000, true);
        assert.ok(item.nextAt >= 1003 && item.nextAt <= 1008);
    }
}
const [a, b, c, d] = schedule.items;
a.playing = b.playing = true;
assert.equal(schedule.free(a), false, 'same kind twice');
assert.equal(schedule.free(c), true);
c.playing = true;
assert.equal(schedule.free(d), false, 'a fourth voice');

// Events: rate limit, manifest gap, one answer chime.
const gate = engine.eventGate();
assert.equal(gate('sent', 1), true);
assert.equal(gate('sent', 1.2), false);
assert.equal(gate('sent', 1.3), true);
assert.equal(gate('scene:whale-pass', 10, 60), true);
assert.equal(gate('scene:whale-pass', 69, 60), false);
assert.equal(gate('received', 100), true);
assert.equal(gate('done', 101), false, 'second chime for one answer');
assert.equal(gate('done', 105), true);
assert.equal(gate('error', 200), true);
assert.equal(gate('done', 201), false, 'success chime after an error');

// Ducking: -18 dB, silence wins while a microphone is open.
const reasons = new Map();
assert.equal(engine.duckGain(reasons), 1);
reasons.set('tts', false);
assert.ok(Math.abs(20 * Math.log10(engine.duckGain(reasons)) + 18) < 1e-9);
reasons.set('record', true);
assert.equal(engine.duckGain(reasons), 0);
reasons.delete('record');
assert.ok(engine.duckGain(reasons) > 0);

// The safety clip is unity for normal levels and never exceeds -2 dBFS.
const curve = engine.clipCurve();
assert.equal(curve[1024], 0);
assert.ok(Math.abs(curve[1536] - 0.5) < 1e-6);
assert.ok(curve.every(value => Math.abs(value) <= 0.7941));

// Reverb impulse: seeded, unit energy, decays, built in slices.
let slices = 0;
let longest = 0;
let mark = performance.now();
const create = (channels, length) => {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return { getChannelData: i => data[i] };
};
const pause = () => new Promise(resolve => {
    longest = Math.max(longest, performance.now() - mark);
    slices++;
    setImmediate(() => { mark = performance.now(); resolve(); });
});
const first = await engine.impulse(48000, 3.4, 2400, 1, create, pause);
const again = await engine.impulse(48000, 3.4, 2400, 1, create, pause);
const left = first.getChannelData(0);
assert.deepEqual(left.slice(0, 100), again.getChannelData(0).slice(0, 100));
const energy = (from, to) => left.slice(from, to).reduce((sum, value) => sum + value * value, 0);
assert.ok(Math.abs(energy(0, left.length) - 1) < 0.01);
assert.ok(energy(0, 8000) > 100 * energy(left.length - 8000, left.length));
assert.ok(slices >= 80, 'slices ' + slices);
console.log('soundscape scheduler: ok (' + slices + ' impulse slices, longest ' + longest.toFixed(1) + ' ms wall clock)');
