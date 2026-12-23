// Sparks and water droplets of the ThreeDee duel: thin streaks stretched along their speed, with gravity and
// drag, that bounce once or die at the water, plus the short star flash of an impact. One instanced draw call.

import * as THREE from 'three';
import { SHAPE, createBatch } from './effect-noise.js';

const FLASHES = 6;
const FIELDS = 15;      // x y z, vx vy vz, age, life, size, drag, gravity, type, seed, palette, tail seconds
const PALETTES = 24;

export function createSparks(options = {}) {
    const max = options.max || 240;
    const random = options.random || Math.random;
    const batch = createBatch(max * 3 + FLASHES);
    const data = new Float32Array(max * FIELDS);
    const palettes = [];
    for (let i = 0; i < PALETTES; i++) palettes.push({ color: new THREE.Color(), core: new THREE.Color() });
    let nextPalette = 0;
    const flashes = [];
    for (let i = 0; i < FLASHES; i++) flashes.push({ age: 9, position: new THREE.Vector3(), color: new THREE.Color(), size: 0.3, seed: 0 });
    let nextFlash = 0;
    const scratch = new THREE.Color();
    let count = 0;
    let oldest = 0;
    const s = batch.args;
    let disposed = false;

    function palette(color, core) {
        const slot = nextPalette;
        nextPalette = (nextPalette + 1) % PALETTES;
        palettes[slot].color.set(color);
        palettes[slot].core.set(core);
        return slot;
    }

    function add(x, y, z, vx, vy, vz, life, size, drag, gravity, type, colours, stretch) {
        let slot = count;
        if (count < max) count++;
        else { slot = oldest; oldest = (oldest + 1) % max; }
        const o = slot * FIELDS;
        data[o] = x; data[o + 1] = y; data[o + 2] = z;
        data[o + 3] = vx; data[o + 4] = vy; data[o + 5] = vz;
        data[o + 6] = 0; data[o + 7] = life; data[o + 8] = size; data[o + 9] = drag; data[o + 10] = gravity;
        data[o + 11] = type; data[o + 12] = random(); data[o + 13] = colours; data[o + 14] = stretch;
    }

    // position, normal: world; spread 0 (a jet) .. 1 (a half sphere around the normal). `flash` scales the
    // star of the impact, 0 leaves it out.
    function burst(position, normal, settings) {
        if (disposed || !position) return;
        const o = settings || {};
        const n = o.count === undefined ? 70 : o.count;
        const speed = o.speed === undefined ? 3.6 : o.speed;
        const spread = o.spread === undefined ? 0.95 : o.spread;
        const life = o.life === undefined ? 0.55 : o.life;
        const size = o.size === undefined ? 0.0055 : o.size;
        const colours = palette(o.color === undefined ? 0xff6a10 : o.color, o.core === undefined ? 0xfff1d0 : o.core);
        let nx = normal ? normal.x : 0, ny = normal ? normal.y : 1, nz = normal ? normal.z : 0;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;
        for (let i = 0; i < n; i++) {
            let rx = random() * 2 - 1, ry = random() * 2 - 1, rz = random() * 2 - 1;
            const rl = Math.hypot(rx, ry, rz) || 1;
            rx /= rl; ry /= rl; rz /= rl;
            if (rx * nx + ry * ny + rz * nz < -0.15) { rx = -rx; ry = -ry; rz = -rz; }
            let dx = nx + (rx - nx) * spread, dy = ny + (ry - ny) * spread, dz = nz + (rz - nz) * spread;
            const dl = Math.hypot(dx, dy, dz) || 1;
            // mostly slow, a long tail of fast ones and a few that fly far; every fourth is a mere point
            const far = random() < 0.08;
            const dot = !far && random() < 0.25;
            const v = speed * (0.12 + Math.pow(random(), 2.2) * 1.5) * (far ? 1.9 : 1) / dl;
            dx *= v; dy *= v; dz *= v;
            add(position.x, position.y, position.z, dx, dy, dz,
                life * (far ? 1.2 + random() * 0.8 : 0.22 + Math.pow(random(), 1.4) * 1.3),
                size * (0.55 + random() * 0.9) * (dot ? 1.5 : 1),
                o.drag === undefined ? 1.7 : o.drag, o.gravity === undefined ? 5.6 : o.gravity,
                0, colours, dot ? 0.004 : 0.025 + random() * random() * 0.085);
        }
        const big = o.flash === undefined ? Math.min(1.2, n / 60) : o.flash;
        if (big > 0) {
            const f = flashes[nextFlash];
            nextFlash = (nextFlash + 1) % FLASHES;
            f.age = 0;
            f.position.copy(position);
            f.color.set(o.color === undefined ? 0xff9a3a : o.color);
            f.size = 0.62 * big;
            f.seed = random();
        }
    }

    // fine water thrown up from a point on the surface
    function spray(position, settings) {
        if (disposed || !position) return;
        const o = settings || {};
        const n = o.count === undefined ? 24 : o.count;
        const speed = o.speed === undefined ? 1.6 : o.speed;
        const colours = palette(o.color === undefined ? 0x9fd8ff : o.color, 0xffffff);
        for (let i = 0; i < n; i++) {
            const a = random() * Math.PI * 2;
            const out = speed * (0.15 + random() * 0.6);
            add(position.x + Math.cos(a) * 0.06, position.y + 0.02, position.z + Math.sin(a) * 0.06,
                Math.cos(a) * out, speed * (0.35 + random() * random() * 1.3), Math.sin(a) * out,
                0.5 + random() * 0.7, 0.003 + random() * random() * 0.008, 0.8, 4.8, 1, colours, 0.004 + random() * 0.01);
        }
    }

    function update(dt, view) {
        if (disposed) return;
        const step = dt > 0 ? Math.min(dt, 0.05) : 0;
        const waterY = view && view.waterY !== undefined ? view.waterY : -2.55;
        batch.begin();
        for (let i = 0; i < count; i++) {
            let o = i * FIELDS;
            data[o + 6] += step;
            const water = data[o + 11] > 0.5;
            const k = Math.exp(-data[o + 9] * step);
            data[o + 3] *= k;
            data[o + 4] = data[o + 4] * k - data[o + 10] * step;
            data[o + 5] *= k;
            data[o] += data[o + 3] * step;
            data[o + 1] += data[o + 4] * step;
            data[o + 2] += data[o + 5] * step;
            let dead = data[o + 6] >= data[o + 7];
            if (data[o + 1] < waterY && data[o + 4] < 0) {
                if (!water && data[o + 12] > 0.45 && data[o + 4] < -0.8) {
                    data[o + 1] = waterY;
                    data[o + 4] *= -0.32;
                    data[o + 3] *= 0.6;
                    data[o + 5] *= 0.6;
                    data[o + 7] *= 0.75;
                } else dead = true;
            }
            if (dead) {
                count--;
                if (i < count) data.copyWithin(o, count * FIELDS, (count + 1) * FIELDS);
                i--;
                continue;
            }
            const age = data[o + 6] / data[o + 7];
            const left = 1 - age;
            const x = data[o], y = data[o + 1], z = data[o + 2];
            const vx = data[o + 3], vy = data[o + 4], vz = data[o + 5];
            const size = data[o + 8];
            const set = palettes[data[o + 13]];
            const tail = Math.min(data[o + 14], data[o + 6]);
            if (water) {
                const glint = Math.sin(data[o + 12] * 90 + data[o + 6] * 34) > 0.82 ? 2.2 : 1;
                s[0] = x - vx * tail; s[1] = y - vy * tail; s[2] = z - vz * tail; s[3] = size; s[4] = x; s[5] = y; s[6] = z;
                s[7] = size * 1.6; s[8] = 0.85 * glint * Math.min(1, left * 2.4); s[9] = data[o + 12]; s[10] = 0.3 * glint;
                batch.push(SHAPE.STREAK, set.color);
            } else {
                // temperature: white hot when young, then orange, then a dull red
                scratch.copy(set.color).lerp(set.core, left * left * left);
                const light = 2.4 * Math.min(1, left * 2.0);
                // the tail bends with gravity: two pieces along the path it came
                const h = tail * 0.5, drop = 0.5 * data[o + 10];
                const mx = x - vx * h, my = y - vy * h - drop * h * h, mz = z - vz * h;
                const ex = x - vx * tail, ey = y - vy * tail - drop * tail * tail, ez = z - vz * tail;
                s[0] = ex; s[1] = ey; s[2] = ez; s[3] = size * 0.6; s[4] = mx; s[5] = my; s[6] = mz; s[7] = size * 1.1;
                s[8] = light * 0.45; s[9] = 0.0; s[10] = 0.45;
                batch.push(SHAPE.TRAIL, set.color);
                s[0] = mx; s[1] = my; s[2] = mz; s[3] = size * 1.1; s[4] = x; s[5] = y; s[6] = z; s[7] = size * 1.8;
                s[8] = light; s[9] = 0.45; s[10] = 0.45 + 0.55 * left;
                batch.push(SHAPE.TRAIL, scratch);
                // the hot head
                s[0] = x; s[1] = y; s[2] = z; s[3] = size * 3.2; s[4] = x; s[5] = y; s[6] = z; s[7] = 0; s[8] = light * 0.55;
                s[9] = data[o + 12]; s[10] = 0.35 * left;
                batch.push(SHAPE.GLOW, scratch);
            }
        }
        for (let i = 0; i < FLASHES; i++) {
            const f = flashes[i];
            if (f.age >= 0.16) continue;
            const left = 1 - f.age / 0.16;
            const p = f.position;
            s[0] = p.x; s[1] = p.y; s[2] = p.z; s[3] = f.size * (0.75 + 0.6 * (1 - left)); s[4] = p.x; s[5] = p.y; s[6] = p.z;
            s[7] = 0; s[8] = left * Math.sqrt(left); s[9] = f.seed; s[10] = 1;
            batch.push(SHAPE.STAR, f.color);
            f.age += step;
        }
        batch.end();
    }

    function clear() {
        if (disposed) return;
        count = 0;
        for (let i = 0; i < FLASHES; i++) flashes[i].age = 9;
        batch.begin();
        batch.end();
    }

    function dispose() {
        if (disposed) return;
        disposed = true;
        count = 0;
        batch.dispose();
    }

    batch.end();
    return { object: batch.mesh, burst, spray, update, clear, dispose, get count() { return count; } };
}
