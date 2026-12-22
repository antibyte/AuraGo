// Small checks of the ocean aquarium simulation (ui/js/chat/ocean-aquarium/behaviour.js).
//   node scripts/test-chat-ocean-aquarium.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSimulation, createReef, mulberry32, toImage, toWorld, SCHOOL_COUNT } from '../ui/js/chat/ocean-aquarium/behaviour.js';

const manifest = JSON.parse(readFileSync(new URL('../ui/3d/chat-ocean-aquarium/v1/manifest.json', import.meta.url)));
const species = Object.fromEntries(manifest.fauna.map((f) => [f.id, f]));

// stand-in reef: a solid wall 3 m away in both lower corners
const wall = (id, anchor) => ({
    id, anchor, rect: manifest.plates.find((p) => p.id === id).rect, cols: 4, rows: 4,
    z: Float32Array.from({ length: 16 }, (_, i) => (i >= 8 ? 3 : Infinity))
});
const plates = [wall('reef-left', 'left'), wall('reef-right', 'right')];
const make = (extra) => createSimulation(Object.assign({ seed: 7, tier: 'high', species, plates, anemone: manifest.plates[0].anemone, aspect: 16 / 9 }, extra));

// random numbers and view mapping
{
    const a = mulberry32(3), b = mulberry32(3);
    for (let i = 0; i < 100; i++) assert.equal(a(), b());
    const w = toWorld(0.7, -0.3, 5, {}), img = toImage(w.x, w.y, w.z, {});
    assert.ok(Math.abs(img.u - 0.7) < 1e-9 && Math.abs(img.v + 0.3) < 1e-9 && Math.abs(img.d - 5) < 1e-9);
    assert.equal(createReef(plates).at(0, 0.5), Infinity);
    assert.equal(createReef(plates).at(-1.5, -0.9), 3);
}

// same seed, same sea
{
    const a = make(), b = make();
    for (let i = 0; i < 600; i++) { a.advance(1 / 30, {}); b.advance(1 / 30, {}); }
    for (const id of Object.keys(a.groups)) assert.deepEqual(a.groups[id].pos, b.groups[id].pos, id);
}

// two minutes: school in its region with room between the fish, reef fish in front of the wall, whale on time
{
    const events = [];
    let whaleAt = -1;
    const sim = make({ firstWhaleDelay: 20, emit: (e) => events.push(e) });
    assert.equal(sim.inspect().big[0].id, 'manta', 'the first picture has its manta');
    const img = {};
    let inside = 0, total = 0, behind = 0, fish = 0, close = 0, checked = 0;
    for (let step = 0; step < 1200; step++) {
        sim.advance(0.1, { energy: step > 600 ? 1 : 0, pointer: step % 300 < 50 ? { u: -1, v: -0.4 } : null });
        const s = sim.inspect();
        if (whaleAt < 0 && s.big.some((a) => a.id === 'whale-shark')) whaleAt = s.time;
        for (const f of s.reefFish) {
            toImage(f.x, f.y, f.z, img);
            assert.ok(Number.isFinite(img.u + img.v + img.d), 'finite');
            fish++;
            if (img.d > sim.reef.at(img.u, img.v) + 0.05) behind++;
        }
        if (step % 20) continue;
        const p = s.school.pos;
        for (let i = 0; i < s.school.n; i++) {
            toImage(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], img);
            total++;
            if (img.u > 0 && img.u < 2.1 && img.v > -0.1 && img.v < 1.1 && img.d > 4 && img.d < 13) inside++;
            let best = Infinity;
            for (let j = 0; j < s.school.n; j++) {
                if (j !== i) best = Math.min(best, Math.hypot(p[i * 3] - p[j * 3], p[i * 3 + 1] - p[j * 3 + 1], p[i * 3 + 2] - p[j * 3 + 2]));
            }
            checked++;
            if (best < 0.05) close++;
        }
    }
    assert.ok(inside / total > 0.97, 'school stays at the upper right: ' + inside / total);
    assert.ok(close / checked < 0.005, 'school fish keep apart: ' + close / checked);
    assert.ok(behind / fish < 0.005, 'reef fish stay out of the reef: ' + behind / fish);
    assert.ok(Math.abs(whaleAt - 20) < 0.3, 'whale shark at ' + whaleAt);
    assert.ok(events.includes('school-turn') && events.includes('whale-pass'), events.join());
}

// tiers change at run time
{
    const sim = make();
    for (const tier of ['low', 'medium', 'high']) {
        sim.setTier(tier);
        sim.advance(0.1, {});
        assert.equal(sim.groups.scad.count + sim.groups['scad-lod'].count, SCHOOL_COUNT[tier]);
    }
    // a later window change moves the sea along instead of starting it over
    for (let i = 0; i < 100; i++) sim.advance(0.1, {});
    const time = sim.inspect().time, manta = sim.inspect().big.find((a) => a.id === 'manta');
    sim.setView({ aspect: 390 / 844, reefScale: 0.62, anchors: null });
    const after = sim.inspect();
    assert.equal(after.time, time);
    assert.deepEqual(after.big.find((a) => a.id === 'manta'), manta, 'large animals keep their route');
    const img = {};
    for (const f of after.reefFish) {
        toImage(f.x, f.y, f.z, img);
        assert.ok(Math.abs(img.u) <= 390 / 844 && img.d <= sim.reef.at(img.u, img.v) + 0.05, 'reef fish on screen and clear of the reef');
    }
    sim.advance(0.1, {});
    assert.ok(sim.groups.manta.count === 1);
}

console.log('chat ocean aquarium: all checks passed');
