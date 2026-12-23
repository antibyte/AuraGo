/* Aura Drift - checks of the pure part of the pickup drawing (aura-drift-pickups.js):
 * box timing against the simulation's respawn, camera fade, burst shards and the built geometry.
 * Usage: node scripts/test-aura-drift-pickups.mjs */
import { readFileSync } from 'node:fs';
import { loadSim } from './aura-drift-sim-loader.mjs';

const AD = loadSim(['pickups']);
const M = AD.pickupMath;
let failed = 0;
const check = (name, ok) => {
    if (ok) console.log('  ok  ' + name);
    else { failed++; console.log('FAIL  ' + name); }
};

const features = readFileSync(new URL('../ui/js/desktop/apps/aura-drift-features.js', import.meta.url), 'utf8');
const respawn = Number((/const CRATE = \{[^}]*respawn:\s*([\d.]+)/.exec(features) || [])[1]);
check('the drawing uses the respawn time of the simulation', respawn === M.RESPAWN);

const at = (since, reduced) => M.boxState(since, reduced, {});
check('a taken box is gone', at(1, false).alpha === 0 && at(1, false).scale === 0);
check('it is back at full size when it can be taken again', Math.abs(at(M.RESPAWN, false).scale - 1) < 1e-9 && at(M.RESPAWN + 90, false).alpha === 1);
let peak = 0;
for (let t = M.RESPAWN - 0.5; t <= M.RESPAWN; t += 0.01) peak = Math.max(peak, at(t, false).scale);
check('the respawn overshoots a little', peak > 1.03 && peak < 1.2);
check('reduced motion only fades', at(0.1, true).scale === 1 && at(0.1, true).alpha > 0.5 && at(1, true).alpha === 0 && at(M.RESPAWN, true).alpha === 1);

check('no box inside 2 m of the camera', M.nearFade(1.9) === 0);
check('a box at 3.4 m and beyond is solid', M.nearFade(3.4) === 1 && M.nearFade(60) === 1);
check('it fades in between', M.nearFade(2.7) > 0.1 && M.nearFade(2.7) < 0.9);

for (const gift of [false, true]) {
    const all = t => Array.from({ length: M.SHARDS }, (_, k) => M.burstShard(3, k, t, gift, {}));
    const early = all(0.05), late = all(M.BURST);
    const label = gift ? 'gift' : 'box';
    check(label + ': every piece is finite', early.concat(late).every(p => [p.x, p.y, p.z, p.angle, p.sx, p.sy, p.sz].every(Number.isFinite)));
    check(label + ': the pieces fly apart and end at size zero',
        all(0.2).reduce((s, p) => s + Math.hypot(p.x, p.z), 0) > early.reduce((s, p) => s + Math.hypot(p.x, p.z), 0) && late.every(p => p.sx === 0));
    check(label + ': the same burst in every replay', JSON.stringify(early) === JSON.stringify(all(0.05)));
    const kinds = new Set(early.map(p => p.kind));
    check(label + ': its own materials', gift ? kinds.has(2) && kinds.has(3) && !kinds.has(0) : kinds.has(0) && kinds.has(1) && !kinds.has(2));
}

const sound = b => b.pos.length === b.nor.length && b.pos.length % 9 === 0 && b.pos.every(Number.isFinite) && b.nor.every(Number.isFinite);
const box = M.itemBoxParts(false), low = M.itemBoxParts(true);
const reach = b => b.pos.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
check('item box geometry is complete', sound(box.core) && sound(box.shell) && sound(low.core) && low.shell.pos.length === 0);
check('the low box carries no inner wall and no solid mark', new Set(low.core.kind).has(4) && !new Set(low.core.kind).has(2));
check('the item box keeps its size', reach(box.shell) > 0.9 && reach(box.core) < 1.1);
check('gift geometry is complete', sound(M.giftParts()));

/* every triangle of the pad frame that looks up must be wound to face up, or it is culled */
const frame = M.padFrameParts(), bed = M.padBedParts();
const windingAgrees = b => {
    for (let i = 0; i < b.pos.length; i += 9) {
        const p = j => [b.pos[i + j * 3] + b.side[(i / 3 + j) * 2] * 5, b.pos[i + j * 3 + 1], b.pos[i + j * 3 + 2] + b.side[(i / 3 + j) * 2 + 1] * 3];
        const [a, c, d] = [p(0), p(1), p(2)];
        const u = c.map((v, k) => v - a[k]), w = d.map((v, k) => v - a[k]);
        const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        if (Math.hypot(...n) < 1e-9) continue;
        if (n[0] * b.nor[i] + n[1] * b.nor[i + 1] + n[2] * b.nor[i + 2] <= 0) return false;
    }
    return true;
};
check('pad frame faces outwards', sound(frame) && windingAgrees(frame));
check('pad glass faces upwards', sound(bed) && windingAgrees(bed));

if (failed) { console.log('\n' + failed + ' pickup check(s) failed.'); process.exit(1); }
console.log('\nAll pickup checks passed.');
