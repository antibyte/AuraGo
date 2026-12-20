import * as T from 'three';
import { clamp, random } from './maps.js';
import { chooseChunks, tumble } from './tumbling.js';
import { fallingBlocks, fallRate, landingPatches } from './falling-blocks.js';

// Fill the physical footprint with broken courses. The small chips beyond
// its edge stay ankle-low. A later cut can remove the rubble by solid ID.
export function rubbleMesh(batch, a, site, gate = false) {
    const rnd = random(a.serial * 3571 + 43);
    const colors = [site.ground, 0xd5c7aa, 0x72685d, 0x8c7669, 0xc4815e, 0xe7d7b8, 0x974f38, 0xb7a387];
    const stone = () => colors[Math.floor(rnd() * colors.length)];
    const block = (x, y, z, w, h, d, color) =>
        batch.box(x, y + a.y, z, w, h, d, color, 0.87 + 0.54 * y / a.h + rnd() * 0.26, a.serial);
    if (a.timber) {
        const [ux, uz, along] = a.timber;
        const r = a.w / 2;
        if (along < 0) {
            // Fixed roots and splinters stay with the cuttable stump.
            block(a.x, a.h / 2, a.z, a.w, a.h, a.d, 0x59402b);
            block(a.x, a.h, a.z, a.w * 0.87, 0.022, a.d * 0.87, 0xc4995f);
            for (let j = 0; j < 11; j++) {
                const dx = Math.cos(j * 2.4), dz = Math.sin(j * 2.4);
                const h = 0.05 + rnd() * 0.14 * (1 - 0.78 * (ux * dx + uz * dz));
                block(a.x + r * dx * 0.8, a.h + h * 0.42, a.z + r * dz * 0.8, 0.054, h, 0.047,
                    j % 3 ? 0xd5ad73 : 0x966437);
            }
            return;
        }
        for (let j = -1; j <= 1; j++) {
            const x = a.x + j * 0.17 * ux, z = a.z + j * 0.17 * uz;
            const size = r * 1.65;
            const w = size * Math.abs(uz) + 0.19 * Math.abs(ux);
            const d = size * Math.abs(ux) + 0.19 * Math.abs(uz);
            block(x, r, z, w, a.h, d, along < 1 && j === -1 ? 0xb28b56 : 0x57402a);
            block(x, r, z, w + 0.08, a.h * 0.64, d + 0.08, 0x3e3022);
            block(x, a.h - 0.018, z, w * 0.6, 0.042, d * 0.6, 0x786146);
        }
        for (let j = 0; j < 5; j++) {
            const x = a.x + (rnd() - 0.5) * 1.08, z = a.z + (rnd() - 0.5) * 1.08;
            block(x, 0.035, z, 0.12, 0.063, 0.08, along > 2 ? 0x4c6037 : 0xbb8656);
        }
        return;
    }
    if (gate) {
        // Fold the steel slats onto their actual cuttable cover volumes.
        const layers = Math.ceil(a.h / 0.14), h = a.h / layers;
        for (let i = 0; i < layers; i++) {
            const x = a.x + (rnd() - 0.5) * 0.11, z = a.z + (rnd() - 0.5) * 0.21;
            const y = h * (i + 0.5), d = a.d * (0.82 + rnd() * 0.29);
            block(x, y, z, a.w, h, d, i % 3 ? 0x47565a : 0x885631);
            for (const sign of [-1, 1])
                block(x + sign * (a.w / 2 - 0.02), y, z, 0.062, h, d, 0x313533);
            if (i % 3 === 1) block(x - a.w / 2 - 0.04, y, z, 0.04, h, d * 0.42, 0xe7ab46);
        }
        return;
    }
    // Record the actual top of every course. Scatter used to assign an
    // independent height even to bricks completely outside the mound.
    const beds = [];
    function settle(x, z, w, h, d, color) {
        let base = 0;
        for (const b of beds) {
            if (b.top > base && Math.abs(x - b.x) < b.w / 2 && Math.abs(z - b.z) < b.d / 2)
                base = b.top;
        }
        block(x, base + h * 0.49, z, w, h, d, color);
    }
    const rows = Math.ceil(a.h / 0.24);
    for (let j = 0; j < rows; j++) {
        const height = a.h / rows;
        const nx = Math.ceil(a.w / (0.32 + rnd() * 0.27));
        const nz = Math.ceil(a.d / (0.33 + rnd() * 0.3));
        const w = a.w / nx, d = a.d / nz;
        for (let i = 0; i < nx; i++)
            for (let k = 0; k < nz; k++) {
                const x = a.x0 + (i + 0.5) * w, z = a.z0 + (k + 0.5) * d;
                const edge = Math.hypot((x - a.x) / a.w, (z - a.z) / a.d);
                const h = height * (j === rows - 1 ? Math.max(0.18, 1.34 - edge * (0.65 + rnd() * 1.38)) : 1);
                const spread = 0.34 * (1 - j / rows) ** 2 + rnd() * 0.1;
                const drift = j / rows * 0.16 - 0.08;
                beds.push({ x: x + drift, z: z - drift, w: w + spread, d: d + spread, top: j * height + h });
                block(x + drift, j * height + h / 2, z - drift, w + spread, h, d + spread, stone());
            }
    }
    // Loose courses of brick and fractured coping on the sloping flanks.
    for (let j = 0; j < 47; j++) {
        const angle = j * 2.4, r = rnd();
        const x = a.x + Math.cos(angle) * (a.w * 0.56 + r * 0.34);
        const z = a.z + Math.sin(angle) * (a.d * 0.56 + r * 0.34);
        const size = 0.13 + rnd() * 0.13;
        settle(x, z, size * 1.57, size, size * 1.31, stone());
    }
    for (let j = 0; j < 46; j++) {
        const angle = j * 2.4, r = rnd();
        const size = 0.046 + (1 - r) ** 2 * 0.2;
        const x = a.x + Math.cos(angle) * (a.w * 0.53 + r * 1.08);
        const z = a.z + Math.sin(angle) * (a.d * 0.53 + r * 1.08);
        block(x, size * 0.48, z, size * 1.34, size, size * 0.85, stone());
    }
    if (a.h > 0.75) {
        const sign = rnd() < 0.5 ? -1 : 1;
        for (let j = 0; j < 12; j++) {
            const x = a.x + (j - 5.5) * 0.136;
            const z = a.z + sign * (a.d * 0.56 - 0.02 * j);
            settle(x, z, 0.138, 0.19, 0.164, 0x9c663e);
        }
        settle(a.x + 0.16, a.z - 0.08, 0.31, 0.13, 0.37, stone());
    }
}

const volume = b => (b[3] - b[0]) * (b[4] - b[1]) * (b[5] - b[2]);
export function fallingMasonry(pool, history, world, stones) {
    const mesh = pool(4608);
    mesh.name = 'Falling masonry';
    mesh.castShadow = mesh.receiveShadow = true;
    const dummy = new T.Object3D(), tint = new T.Color();
    return (events, t, reset) => {
        mesh.count = 0;
        if (reset) {
            history.falls = [];
            history.dust = [];
            return [];
        }
        const falls = history.falls ??= [], dust = history.dust ??= [];
        // A pressure wave can release many walls and small spalls in one
        // tick. Budget the blocks, never evict a wall midway through its fall.
        for (let i = falls.length - 1; i >= 0; i--)
            if (t - falls[i].time > falls[i].duration + 1.15) falls.splice(i, 1);
        for (const event of events) {
            const breach = event.type === 'blast' && event.code === 'support' && event.masonry?.breach;
            const e = breach ? { ...event, type: 'collapse', blastOrigin: true, duration: 0.1, side: 1, n: 0 } : event;
            if (e.type === 'collapse' || e.type === 'spall') {
                const pieces = breach || e.masonry.pieces || [];
                if (!pieces.length) continue;
                if (breach || pieces.length > 200) pieces.sort((a, b) => volume(b) - volume(a));
                const chunks = fallingBlocks(world, e, pieces, e.whole ? 3800 : breach ? 960 : 560);
                if (!chunks.length) continue;
                const budget = 32 - falls.reduce((n, f) => n + f.rigid, 0);
                const rigid = chooseChunks(chunks, Math.min(e.whole ? 20 : 8, Math.max(0, budget)));
                const duration = chunks.reduce((end, b) => Math.max(end, b.delay + b.impact), e.duration);
                const impacts = e.type === 'collapse' ? landingPatches(chunks, 3.2)
                    .filter(p => p.energy > 0.035).slice(0, e.whole ? 6 : 2) : [];
                falls.push({ time: e.time, duration, whole: e.whole, chunks, rigid, impacts });
                if (e.type === 'collapse') dust.push({ x: e.x, y: e.y + 0.6, z: e.z, time: e.time,
                    scale: e.whole ? 0.88 : 0.5 });
            }
            if (e.type === 'settle') dust.push({ ...e, scale: e.whole ? 1.29 : e.code === 'timber' ? 0.43 : 1.01 });
        }
        for (const fall of falls) for (const p of fall.impacts) {
            if (p.emitted || t < fall.time + p.at) continue;
            p.emitted = true;
            dust.push({ x: p.x, y: p.y + 0.12, z: p.z, time: fall.time + p.at,
                scale: Math.min(1.38, 0.38 + Math.cbrt(p.energy) * 0.38) });
        }
        while (dust.length && (dust.length > 8 || t - dust[0].time > 1.74)) dust.shift();
        // Interleave the heaviest pieces from concurrent failures so one
        // building cannot consume the entire pool during an airstrike.
        const longest = falls.reduce((n, f) => Math.max(n, f.chunks.length), 0);
        draw: for (let i = 0; i < longest; i++) {
            for (const fall of falls) {
                if (mesh.count === mesh.instanceMatrix.count) break draw;
                const b = fall.chunks[i];
                if (!b || b.retained) continue;
                const age = Math.max(0, t - fall.time - b.delay);
                const bounce = Math.max(0, age - b.impact);
                // Keep heavy courses on the ground until their rubble is visible.
                // Fine debris sheds energy and disappears under the impact dust first.
                const rest = b.rigid ? 0.62 : Math.min(0.52, 0.12 + Math.cbrt(b.w * b.h * b.d) * 0.42);
                const bury = fall.whole && !b.rigid && b.floor - b.h / 2 < 0.02
                    ? Math.max(rest, fall.duration - b.delay - b.impact + 0.06) : rest;
                const settle = stones && bounce >= bury && !b.checked && Math.max(b.w, b.h, b.d) < 1.25;
                const scale = settle ? 1 : 1 - clamp((bounce - bury) * 3.4, 0, 1);
                if (!scale) continue;
                const rebound = Math.min(2.15, b.impact * (1.46 + 0.54 * Math.abs(b.spin)));
                const y = bounce ? b.floor + Math.max(0, bounce * (rebound - fallRate * bounce)) : b.y - fallRate * age ** 2;
                const drift = Math.min(age, b.impact) + 0.088 * (1 - Math.exp(-5 * bounce));
                const tip = drift ** 2 * (fall.whole ? 0.24 + 0.33 * Math.min(1, age / Math.max(0.01, b.impact)) ** 3 : 1);
                dummy.position.set(b.x + drift * b.vx, y, b.z + drift * b.vz);
                dummy.rotation.set(tip * b.vz, tip * b.spin, -tip * b.vx);
                if (b.rigid && bounce > 0) tumble(b, dummy, bounce, fall.whole, world);
                // Sink into the settled mass instead of shrinking blocks in mid-air.
                if (bounce && scale < 1) dummy.position.y -= (1 - scale) * b.h * 0.5;
                dummy.scale.set(b.w * scale, b.h * scale, b.d * scale);
                dummy.updateMatrix();
                mesh.setMatrixAt(mesh.count, dummy.matrix);
                mesh.setColorAt(mesh.count++, tint.set(b.color));
                if (settle) {
                    b.checked = true;
                    b.retained = stones.keep(mesh);
                }
            }
        }
        if (mesh.count) {
            mesh.instanceMatrix.needsUpdate = true;
            mesh.instanceColor.needsUpdate = true;
        }
        return dust;
    };
}
