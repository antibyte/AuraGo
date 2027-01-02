import { random } from './maps.js';
import { clear, floorAt } from './world.js';
import { groundMap } from './verges.js';

// What people, weather and trees leave on the ground: footprints, leaves,
// manhole covers, chalk, roofing seams. Everything lies flat, goes into the
// cuttable street batch and disappears with its paving. Nothing collides.
// Keep the tallest piece below 4 cm: feet and wheels pass through it.
const iron = 0x3a4044, groove = 0x23282b;
const fallen = [
    [0x6d7a35, 0x8c7a34, 0x596b31],
    [0xb08a45, 0x8f7136, 0xc39a52],
    [0xc2622b, 0xd6913a, 0x9c4426, 0xb9782f],
    [0x8a7a35, 0xa8682f, 0x6b6a30, 0xc08a3a],
    [0x5b4a34, 0x6f5330],
];

function cover(B, x, z) {
    for (let i = -3; i <= 3; i++) {
        const half = Math.sqrt(0.2 - (i * 0.125) ** 2);
        B(x, 0.008, z + i * 0.125, half * 2, 0.018, 0.127, iron, 0.94 + (i & 1) * 0.1);
        if (Math.abs(i) < 3) for (const s of [-1, 1]) B(x + s * half * 0.5, 0.019, z + i * 0.125, half * 0.62, 0.008, 0.05, groove);
    }
    for (const s of [-1, 1]) B(x + s * 0.27, 0.021, z, 0.07, 0.009, 0.05, 0x8d8371);
}

// Ten squares of a game that stopped when the sirens went.
function hopscotch(B, x, z, along) {
    const line = (u, v, a, b) => along ? B(x + u, 0.006, z + v, a, 0.012, b, 0xd6cdb8, 0.92)
        : B(x + v, 0.006, z + u, b, 0.012, a, 0xd6cdb8, 0.92);
    const square = (u, v) => {
        for (const s of [-1, 1]) {
            line(u + s * 0.2, v, 0.028, 0.4);
            line(u, v + s * 0.2, 0.4, 0.028);
        }
    };
    for (const [u, v] of [[0, 0], [0.43, 0], [0.86, -0.215], [0.86, 0.215], [1.29, 0], [1.72, -0.215], [1.72, 0.215], [2.15, 0]]) square(u, v);
    B(along ? x + 0.9 : x + 0.24, 0.018, along ? z + 0.24 : z + 0.9, 0.08, 0.035, 0.06, 0x7d7468);
}

// A trail of boots pressed into the snow: heel and sole, left and right.
function trail(B, rnd, free, x, z, heading, steps, tone) {
    let side = 1;
    for (let i = 0; i < steps; i++) {
        heading += (rnd() - 0.5) * 0.14;
        const dx = Math.cos(heading), dz = Math.sin(heading);
        x += dx * 0.64;
        z += dz * 0.64;
        if (!free(x, z, 0.3)) return i;
        side = -side;
        const u = x - dz * side * 0.12, v = z + dx * side * 0.12, flat = Math.abs(dx) > Math.abs(dz);
        for (const [shift, length, width] of [[0.065, 0.19, 0.115], [-0.095, 0.095, 0.095]])
            B(u + dx * shift, 0.004, v + dz * shift, flat ? length : width, 0.012, flat ? width : length, tone, 0.92 + rnd() * 0.08);
    }
    return steps;
}

export function traces(w, land, street, tufts) {
    const rnd = random(5150 + w.index * 91), { site } = w, snow = site.mood === 'snow';
    const ground = groundMap(w.index), B = street;
    const edge = (x, z) => Math.min(...site.blocks.map(([cx, cz, a, b]) =>
        Math.max(Math.abs(x - cx) - a / 2, Math.abs(z - cz) - b / 2)));
    const bare = (x, z) => {
        const i = Math.floor((x + 60) * 6), j = Math.floor((z + 40) * 6);
        return i >= 0 && j >= 0 && i < ground.width && j < ground.height && !ground.pixels[(j * ground.width + i) * 4 + 3];
    };
    const free = (x, z, r) => Math.abs(x) < 57 && Math.abs(z) < 36.5 && z < (site.water ?? 40) - 1.2 &&
        edge(x, z) > r && bare(x, z) && floorAt(w, x, z) === 0 && clear(w, x, z, 0, r, 1);
    const spot = (r, near = Infinity, tries = 60) => {
        for (let i = 0; i < tries; i++) {
            const x = rnd() * 112 - 56, z = rnd() * 74 - 37;
            if (free(x, z, r) && edge(x, z) < near) return [x, z];
        }
    };
    if (snow) {
        for (let n = 0, left = 420; n < 40 && left > 0; n++) {
            const at = spot(0.7);
            if (at) left -= trail(B, rnd, free, ...at, rnd() * 6.283, 12 + Math.floor(rnd() * 22),
                // The deep snow of the pass lightens whatever lies on it.
                w.index === 6 ? 0x6d6a68 : 0xb2afab);
        }
        // Snow lies between and on the blades. Green alone looks like June.
        for (const [x, h, z] of tufts) {
            const roll = rnd();
            if (roll < 0.55) B(x + 0.01, h + 0.012, z + 0.01, 0.11, 0.03, 0.095, 0xe9f1f8, 0.96 + roll * 0.08);
            if (roll > 0.72) {
                const a = 0.16 + rnd() * 0.3, b = 0.14 + rnd() * 0.24;
                B(x + rnd() * 0.3 - 0.15, 0.012, z + rnd() * 0.3 - 0.15, a, 0.03, b, 0xe6eef6, 0.93 + rnd() * 0.1);
            }
        }
    } else {
        // Leaves gather under the trees and blow towards the house walls.
        const tints = fallen[w.index];
        for (const t of w.trees) {
            const count = w.index === 4 ? 7 : w.index === 1 ? 9 : 16;
            for (let i = 0; i < count; i++) {
                const a = rnd() * 6.283, r = 0.6 + rnd() * rnd() * 4.6, x = t.x + Math.cos(a) * r, z = t.z + Math.sin(a) * r;
                if (!free(x, z, 0.16)) continue;
                const long = 0.07 + rnd() * 0.06;
                B(x, 0.007, z, long, 0.013, 0.05 + rnd() * 0.05, tints[Math.floor(rnd() * tints.length)], 0.82 + rnd() * 0.3);
            }
        }
        const covers = [];
        for (let i = 0; i < 40 && covers.length < 6; i++) {
            const at = spot(1);
            if (!at || covers.some(c => Math.hypot(c[0] - at[0], c[1] - at[1]) < 15)) continue;
            covers.push(at);
            cover(B, ...at);
        }
        if (w.index !== 4) for (let i = 0; i < 30; i++) {
            const at = spot(1.3, 2.6), along = rnd() < 0.5;
            if (!at || ![0.6, 1.2, 1.8, 2.3].every(u => free(at[0] + (along ? u : 0), at[1] + (along ? 0 : u), 0.4))) continue;
            hopscotch(B, ...at, along);
            break;
        }
    }
    // Roofing felt is laid in strips and mended for years. The walking
    // surface stays flat and clear.
    if (w.index > 2) return;
    const seam = [0x4d4640, 0x9a7350, 0x6f4f40][w.index];
    for (const [i, [x, z, a, b, h]] of site.blocks.entries()) {
        if (i === site.cathedral || w.homes.includes(i)) continue;
        land.frame = w.frames[i];
        const across = a > b, length = across ? a : b, width = (across ? b : a) - 1.1, y = h + 0.155;
        for (let u = -length / 2 + 1.5; u < length / 2 - 0.9; u += 1.9)
            land.box(x + (across ? u : 0), y, z + (across ? 0 : u), across ? 0.07 : width, 0.012, across ? width : 0.07, seam, 0.85);
        for (let n = 0; n < 3; n++)
            land.box(x + (rnd() - 0.5) * (a - 3), y + 0.002, z + (rnd() - 0.5) * (b - 3), 0.5 + rnd() * 0.8, 0.014, 0.4 + rnd() * 0.6,
                n ? 0x6b5a4b : seam, 0.82 + rnd() * 0.1);
    }
    land.frame = null;
}
