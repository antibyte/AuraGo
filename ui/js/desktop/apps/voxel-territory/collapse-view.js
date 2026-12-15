import * as T from 'three';
import { clamp, random } from './maps.js';

// Fill the physical footprint with broken courses. The small chips beyond
// its edge stay ankle-low. A later cut can remove the rubble by solid ID.
export function rubbleMesh(batch, a, site) {
    const rnd = random(a.serial * 3571 + 43);
    const colors = [site.ground, 0xd5c7aa, 0x72685d, 0x8c7669, 0xc4815e, 0xe7d7b8, 0x974f38, 0xb7a387];
    const stone = () => colors[Math.floor(rnd() * colors.length)];
    const block = (x, y, z, w, h, d, color) =>
        batch.box(x, y, z, w, h, d, color, 0.87 + 0.54 * y / a.h + rnd() * 0.26, a.serial);
    if (a.timber) {
        const [ux, uz, along] = a.timber;
        const r = a.w / 2;
        for (let j = -1; j <= 1; j++) {
            const x = a.x + j * 0.17 * ux, z = a.z + j * 0.17 * uz;
            const size = r * 1.65;
            const w = size * Math.abs(uz) + 0.19 * Math.abs(ux);
            const d = size * Math.abs(ux) + 0.19 * Math.abs(uz);
            block(x, r, z, w, a.h, d, !along && j === -1 ? 0xb28b56 : 0x57402a);
            block(x, r, z, w + 0.08, a.h * 0.64, d + 0.08, 0x3e3022);
            block(x, a.h - 0.018, z, w * 0.6, 0.042, d * 0.6, 0x786146);
        }
        for (let j = 0; j < 5; j++) {
            const x = a.x + (rnd() - 0.5) * 1.08, z = a.z + (rnd() - 0.5) * 1.08;
            block(x, 0.035, z, 0.12, 0.063, 0.08, along > 2 ? 0x4c6037 : 0xbb8656);
        }
        return;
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
                const h = height * (j === rows - 1 ? 1.34 - edge * (0.65 + rnd() * 1.38) : 1);
                const spread = 0.34 * (1 - j / rows) ** 2 + rnd() * 0.1;
                const drift = j / rows * 0.16 - 0.08;
                block(x + drift, j * height + h / 2, z - drift, w + spread, h, d + spread, stone());
            }
    }
    // Loose courses of brick and fractured coping on the sloping flanks.
    for (let j = 0; j < 47; j++) {
        const angle = j * 2.4, r = rnd();
        const x = a.x + Math.cos(angle) * (a.w * 0.56 + r * 0.34);
        const z = a.z + Math.sin(angle) * (a.d * 0.56 + r * 0.34);
        const size = 0.13 + rnd() * 0.13;
        const y = Math.max(size * 0.49, a.h * (1 - r) ** 2 * (0.48 + rnd() * 0.32));
        block(x, y, z, size * 1.57, size, size * 1.31, stone());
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
            block(x, a.h * (0.42 + j * 0.058), z, 0.138, 0.19, 0.164, 0x9c663e);
        }
        block(a.x + 0.16, a.h + 0.058, a.z - 0.08, 0.31, 0.13, 0.37, stone());
    }
}

// Split just the lost geometry. Adjacent chunks start in their exact places,
// then break apart in flight. All animation uses the match clock.
function fracture(e) {
    const rnd = random(87 + e.masonry.first * 73);
    const chunks = [];
    const size = e.whole ? 1.81 : 0.85;
    const limit = e.whole ? 3800 : 560;
    for (const [x, y, z, x1, y1, z1, color] of e.masonry.pieces || []) {
        const nx = Math.ceil((x1 - x) / size), ny = Math.ceil((y1 - y) / size), nz = Math.ceil((z1 - z) / size);
        const w = (x1 - x) / nx, h = (y1 - y) / ny, d = (z1 - z) / nz;
        if (w * h * d < 0.00006) continue;
        for (let i = 0; i < nx; i++)
            for (let j = 0; j < ny; j++)
                for (let k = 0; k < nz; k++) {
                    if (chunks.length === limit) return chunks;
                    const cy = y + (j + 0.5) * h;
                    const floor = Math.min(cy, h * 0.36 + rnd() * 0.14);
                    const impact = Math.sqrt((cy - floor) / 5.6);
                    // Lower courses buckle first. Adjacent upper floors start
                    // together and acquire a common lean towards the failed side.
                    const offset = e.n ? (z - e.z) / e.depth : (x - e.x) / e.width;
                    const lag = e.whole ? cy / e.height * 0.095 + 0.08 * (0.5 - e.side * offset) : 0;
                    const speed = e.side * (e.whole ? 0.32 + cy * 0.037 + rnd() * 0.38 : 0.45 + rnd() * 1.37);
                    const lateral = (rnd() - 0.5) * (e.whole ? 0.56 : 1.63);
                    chunks.push({
                        x: x + (i + 0.5) * w, y: cy, z: z + (k + 0.5) * d, w, h, d, color,
                        floor, impact, delay: lag + rnd() * 0.06, spin: (rnd() - 0.5) * (e.whole ? 0.79 : 3.6),
                        vx: e.n ? lateral : speed, vz: e.n ? speed : lateral,
                    });
                }
    }
    return chunks;
}

export function fallingMasonry(pool, history) {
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
        for (const e of events) {
            if (e.type === 'collapse') {
                falls.push({ time: e.time, duration: e.duration, whole: e.whole, chunks: fracture(e) });
                dust.push({ ...e, y: e.y + 0.6, scale: e.whole ? 1.14 : 0.41 });
            }
            if (e.type === 'settle') dust.push({ ...e, scale: e.whole ? 1.66 : e.code === 'timber' ? 0.43 : 0.84 });
        }
        while (dust.length && (dust.length > 8 || t - dust[0].time > 1.74)) dust.shift();
        while (falls.length && (falls.length > 6 || t - falls[0].time > falls[0].duration + 0.64)) falls.shift();
        for (const fall of falls) {
            for (const b of fall.chunks) {
                if (mesh.count === mesh.instanceMatrix.count) break;
                const age = Math.max(0, t - fall.time - b.delay);
                const bounce = Math.max(0, age - b.impact);
                const scale = 1 - clamp((bounce - 0.18) * 3.4, 0, 1);
                if (!scale) continue;
                const y = bounce ? b.floor + Math.max(0, bounce * (1.55 - 5.6 * bounce)) : b.y - 5.6 * age ** 2;
                const drift = Math.min(age, b.impact) + bounce * 0.32;
                const tip = drift ** 2 * (fall.whole ? 0.15 + 0.42 * Math.min(1, age / Math.max(0.01, b.impact)) ** 4 : 1);
                dummy.position.set(b.x + drift * b.vx, y, b.z + drift * b.vz);
                dummy.rotation.set(tip * b.vz, tip * b.spin, -tip * b.vx);
                dummy.scale.set(b.w * scale, b.h * scale, b.d * scale);
                dummy.updateMatrix();
                mesh.setMatrixAt(mesh.count, dummy.matrix);
                mesh.setColorAt(mesh.count++, tint.set(b.color));
            }
        }
        if (mesh.count) {
            mesh.instanceMatrix.needsUpdate = true;
            mesh.instanceColor.needsUpdate = true;
        }
        return dust;
    };
}
