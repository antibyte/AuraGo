// Regatta 88: the race rules are deterministic, beatable, not trivial and bounded; the cabinet cleans up.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (name) => readFileSync(new URL(`../ui/js/desktop/apps/${name}`, import.meta.url), 'utf8');

const world = { window: {} };
vm.createContext(world);
vm.runInContext(read('sysworld-regatta-sim.js'), world);
const Sim = world.window.SysWorldRegattaSim;
const DT = Sim.STEP;

function race(seed, profile, frame = DT) {
    const sim = Sim.create(seed);
    const drive = Sim.driver(sim, profile === 'beginner' ? 'beginner' : 'ace');
    const s = sim.state;
    const seen = { crash: 0, jump: 0, leg: 0 };
    for (let i = 0; i < 60 * 600; i++) {
        let input = drive(frame);
        // full throttle and nothing else
        if (profile === 'throttle') input = { steer: 0, throttle: true, start: s.phase === 'ready' };
        sim.step(frame, input);
        const p = s.player;
        assert.ok(Math.abs(p.x) <= Sim.LIMIT, `boat left the fairway: ${p.x}`);
        assert.ok(p.v >= 0 && p.v <= 120, `speed out of range: ${p.v}`);
        assert.ok(p.y >= sim.heightAt(p.z) - 1e-6, 'hull under the water surface');
        assert.ok(p.z >= p.pz && p.z <= sim.course.length);
        for (const r of s.rivals) assert.ok(Math.abs(r.x) <= Sim.LIMIT && r.v >= 0 && Number.isFinite(r.z));
        assert.ok(s.position >= 1 && s.position <= 8);
        for (const e of s.events) if (e.type in seen) seen[e.type]++;
        s.events.length = 0;
        if (s.phase === 'finish' || s.phase === 'over') break;
    }
    return { sim, state: s, seen };
}

const snapshot = ({ state: s }) => JSON.stringify([s.phase, s.leg, s.score, s.time, s.position, s.player.z, s.player.x, s.rivals.map((r) => [r.z, r.x])]);

// same seed, same race; another seed, another race
assert.equal(snapshot(race(7, 'ace')), snapshot(race(7, 'ace')));
assert.notEqual(snapshot(race(7, 'ace')), snapshot(race(8, 'ace')));
assert.deepEqual(Array.from(Sim.create(3).course.curve.slice(0, 400)), Array.from(Sim.create(3).course.curve.slice(0, 400)));

for (const seed of [1, 2, 3, 11, 42, 1988, 9001, 77777]) {
    const ace = race(seed, 'ace');
    assert.equal(ace.state.phase, 'finish', `seed ${seed}: the computer driver must finish`);
    assert.equal(ace.seen.leg, 4, 'all five legs');
    assert.ok(ace.state.time > 8, `seed ${seed}: finishes with time in hand (${ace.state.time})`);
    assert.ok(ace.seen.jump > 5, 'the swell launches the boat');

    const lazy = race(seed, 'throttle');
    assert.equal(lazy.state.phase, 'over', `seed ${seed}: full throttle alone must not finish`);

    const novice = race(seed, 'beginner');
    assert.ok(novice.state.leg >= 2, `seed ${seed}: a beginner reaches leg 3 (got ${novice.state.leg + 1})`);
}

// the second round after the finish is faster and keeps the score
{
    const { sim, state } = race(5, 'ace');
    const score = state.score;
    for (let i = 0; i < 200; i++) sim.step(DT, {});
    sim.step(DT, { start: true });
    assert.equal(state.round, 1);
    assert.equal(state.phase, 'count');
    assert.equal(state.score, score);
}

// ---------------------------------------------------------------- the cabinet leaves nothing behind
const live = { listeners: 0, frames: new Set(), observers: 0, loops: 0, engines: 0 };
let frameId = 0;
const context2d = () => new Proxy({}, {
    get: (store, key) => {
        if (key in store) return store[key];
        if (key === 'createImageData' || key === 'getImageData') return (a, b, w, h) => ({ data: new Uint8ClampedArray((w || a) * (h || b) * 4) });
        if (key === 'measureText') return (text) => ({ width: String(text).length * 6 });
        if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => ({ addColorStop() {} });
        return () => {};
    }
});
class Node {
    constructor() { this.children = []; this.style = {}; this.parentNode = null; this.width = 0; this.height = 0; this.clientWidth = 640; this.clientHeight = 480; this.isConnected = true; }
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
    removeChild(c) { this.children.splice(this.children.indexOf(c), 1); c.parentNode = null; return c; }
    addEventListener() { live.listeners++; }
    removeEventListener() { live.listeners--; }
    setAttribute() {}
    focus() {}
    contains() { return false; }
    getContext() { return this.g || (this.g = context2d()); }
}
const cabinet = {
    window: {
        SysWorldRegattaSim: Sim, devicePixelRatio: 2,
        ResizeObserver: class { observe() { live.observers++; } disconnect() { live.observers--; } }
    },
    document: { createElement: () => new Node() },
    navigator: {},
    requestAnimationFrame: () => { live.frames.add(++frameId); return frameId; },
    cancelAnimationFrame: (id) => live.frames.delete(id),
    fetch: () => new Promise(() => {}),
    Image: class {},
    console
};
cabinet.ResizeObserver = cabinet.window.ResizeObserver;
vm.createContext(cabinet);
for (const name of ['sysworld-regatta-art.js', 'sysworld-regatta-view.js', 'sysworld-regatta.js']) vm.runInContext(read(name), cabinet);
const game = cabinet.window.SysWorldGames.regatta;
assert.equal(game.width, 640);
assert.equal(game.height, 480);
const synth = {
    tone() {}, noise() {}, duck() {}, stop() {},
    engine() { live.engines++; return { set() {}, stop() { live.engines--; } }; },
    loop() { live.loops++; return { fade() {}, stop() { live.loops--; } }; }
};
const host = new Node();
const ctx = { t: (_, fallback) => fallback, asset: (name) => name, audio: null, synth, reduced: false, isActive: () => true, best: { get: () => 0, set() {} } };
game.render(host, 'a', ctx);
assert.equal(host.children.length, 1);
assert.ok(live.listeners > 0 && live.observers === 1 && live.frames.size === 1);
game.render(host, 'a', ctx);
assert.equal(host.children.length, 1, 'rendering again replaces the old canvas');
game.dispose('a');
game.dispose('a');
assert.equal(host.children.length, 0);
assert.equal(live.listeners, 0);
assert.equal(live.observers, 0);
assert.equal(live.frames.size, 0);
assert.equal(live.engines, 0);
assert.equal(live.loops, 0);

console.log('system world regatta: ok');
