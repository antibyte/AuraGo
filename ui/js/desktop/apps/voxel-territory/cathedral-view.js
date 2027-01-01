import { bulb } from './lamp-damage.js';
import { storey } from './landscape.js';
import { random } from './maps.js';

const limestone = 0xe9cd9f,
    ochre = 0xb7865c,
    ivory = 0xffe6b9,
    slate = 0x384353,
    walnut = 0x70381f,
    oak = 0xa06032,
    bronze = 0x98603a,
    brass = 0xd79c49,
    gold = 0xffca63,
    oxblood = 0x902b33,
    copper = 0x36726d;
const sides = [-1, 1];

// Work in nave coordinates, with the bell towers at the south end.
// Both batches participate in the town's cut log and spatial culling.
export function cathedralView(c, solid, lit, lamps) {
    const { x, z, half, end, eaves, top, tower } = c;
    const B = (u, y, v, ...args) => solid(x + u, y, z + v, ...args);
    const upperStart = Math.floor(eaves / storey), upperEnd = Math.ceil((top + 6) / storey);
    const upperPower = ((1 << upperEnd) - 1) & ~((1 << upperStart) - 1);
    const L = (u, y, v, ...args) => {
        const box = lit(x + u, y, z + v, ...args);
        if (Array.isArray(box)) box.powerMask = upperPower;
        return box;
    };
    const lamp = (u, y, v) => {
        const point = [x + u, y, z + v];
        lamps.push(point);
        return point;
    };
    const rnd = random(4183);
    for (const b of c.stone) solid(b.x, b.y + b.h / 2, b.z, b.w, b.h, b.d, b.kind === 'rail' ? ochre : limestone);
    for (const b of c.roofs) {
        solid(b.x, b.y + b.h / 2, b.z, b.w, b.h, b.d, ivory);
        solid(b.x, b.y + b.h + 0.045, b.z, b.w + 0.02, 0.13, b.d + 0.58, copper, 0.83 + rnd() * 0.25);
    }
    const tx = tower.x - x,
        tz = tower.z - z;
    for (const sign of sides) {
        for (const v of [-end, -5.7, -1.92, 1.92, 5.7, end]) {
            // Tapered exterior buttresses with alternating inset courses.
            for (let i = 0; i < 4; i++) {
                const w = 0.91 - i * 0.13;
                B(sign * (half + 0.22), 1.22 + 2.4 * i, v, w, 2.4, w, ochre);
                B(sign * (half + 0.22), 2.36 + 2.4 * i, v, w + 0.14, 0.18, w + 0.15, ivory);
            }
        }
        for (const y of [0.27, 3.13, 8.94, 9.54]) {
            const high = y > 5;
            const size = high ? 2 * end + 0.65 : end - 1.5;
            for (const k of high ? [0] : sides) B(sign * half, y, (k * (end + 1.5)) / 2, 0.59, 0.19, size, ochre);
        }
        for (const axis of [0, 1]) {
            const at = axis ? half : end;
            const face = (u, y, off, w, h, d, color) =>
                B(axis ? sign * (at + off) : u, y, axis ? u : sign * (at + off), axis ? d : w, h, axis ? w : d, color);
            for (const k of sides) {
                face(k * 1.72, 1.6, 0, 0.41, 3.2, 0.83, ochre);
                face(k * 1.72, 2.93, 0, 0.52, 0.22, 0.93, ivory);
                face(k * 1.72, 0.28, 0, 0.5, 0.54, 0.91, limestone);
                for (let j = 0; j < 11; j++) {
                    const t = j / 10;
                    face(k * 1.72 * (1 - t * t), 3.11 + 1.66 * t, 0, 0.37, 0.29, 0.78, j % 3 ? limestone : ochre);
                }
            }
            face(0, 3.15, 0, 3.31, 0.24, 0.71, ochre);
            if (!axis) {
                for (const k of sides) {
                    face(k * 3.64, 3.13, 0, 3.73, 0.16, 0.67, ochre);
                    face(k * 3.64, 9.41, 0.1, 3.75, 0.28, 0.66, ivory);
                }
                // The oak leaves fold back against the front and rear walls.
                for (const k of sides) {
                    const u = k * 2.71;
                    face(u, 1.55, 0.32, 1.43, 3.03, 0.14, walnut);
                    for (let j = -3; j <= 3; j++)
                        face(u + j * 0.187, 1.55, 0.405, 0.174, 2.91, 0.046, j % 2 ? oak : bronze);
                    for (const y of [0.44, 1.62, 2.71]) {
                        face(u, y, 0.446, 1.46, 0.104, 0.051, slate);
                        for (const i of [-1, 0, 1]) face(u + i * 0.51, y, 0.484, 0.072, 0.072, 0.04, brass);
                    }
                    face(k * 3.18, 1.33, 0.491, 0.13, 0.28, 0.081, brass);
                    face(k * 4.27, 2.37, 0.41, 0.21, 0.14, 0.51, bronze);
                    face(k * 4.27, 2.12, 0.63, 0.38, 0.55, 0.38, slate);
                    L(k * 4.27, 2.11, sign * (end + 0.63), 0.39, 0.32, 0.39, 0xffb150);
                    face(k * 4.27, 0.43, 0.032, 1.61, 0.82, 0.51, ochre);
                }
                face(0, 4.12, 0, 0.15, 1.21, 0.53, brass);
                face(0, 4.32, 0, 0.81, 0.14, 0.54, gold);
                L(0, 3.04, sign * end, 0.71, 0.085, 0.72, 0xffc267);
            }
        }
        belfry(B, L, sign * tx, tz, top, eaves, tower.w);
        const railZ = tower.lift.z - z + sign * 0.48;
        for (let y = 0.62; y < top; y += 1.96) B(half - 0.41, y, railZ, 0.43, 0.12, 0.12, slate);
        for (const y of [5.1, 9.18, 13.42]) {
            B(half - 0.24, y, railZ, 0.17, 0.57, 0.21, bronze);
            L(half - 0.34, y, railZ, 0.071, 0.41, 0.121, 0xffc478);
        }
    }
    // Deep reveals outside the illuminated glass. Both faces of a wall
    // have real relief and a contrasting edge around the leaded panes.
    for (const p of c.windows) {
        const a = p.axis;
        const frame = (u, y, w, h, color) =>
            solid(p.x + (a ? 0 : u), p.y + y, p.z + (a ? u : 0), a ? 0.59 : w, h, a ? w : 0.59, color);
        if (!p.id) {
            for (let i = 0; i < 64; i++) {
                const t = (Math.PI * i) / 32,
                    r = p.w / 2 + 0.095;
                frame(r * Math.cos(t), r * Math.sin(t), 0.24, 0.24, i % 4 ? ochre : ivory);
            }
        } else {
            frame(0, -p.h / 2, p.w + 0.38, 0.16, ivory);
            for (const k of sides) {
                frame(k * (p.w / 2 + 0.055), -0.61, 0.16, p.h - 1.21, ochre);
                for (let i = 0; i < 9; i++) {
                    const t = i / 8;
                    frame(k * (p.w / 2 + 0.055) * (1 - t * t), 1.22 + t * 1.31, 0.26, 0.23, i % 3 ? ochre : ivory);
                }
            }
        }
    }
    // Clustered columns carry transverse pointed arches and longitudinal ribs.
    for (const column of c.piers) {
        const u = column.x - x,
            v = column.z - z;
        const sign = Math.sign(u);
        B(u, 3.18, v, 0.69, 6.36, 0.69, limestone);
        for (const k of sides) {
            B(u + k * 0.34, 3.26, v, 0.12, 5.81, 0.22, ivory);
            B(u, 3.26, v + k * 0.34, 0.22, 5.81, 0.12, ivory);
        }
        for (const [y, w, h, color] of [
            [0.21, 0.91, 0.42, ochre],
            [0.49, 0.79, 0.16, ivory],
            [1, 0.82, 0.09, brass],
            [5.87, 0.84, 0.13, brass],
            [6.09, 0.94, 0.3, ochre],
            [6.33, 1.11, 0.21, ivory],
        ])
            B(u, y, v, w, h, w, color);
        for (let i = 0; i < 20; i++) {
            const t = (i + 0.5) / 20;
            const y = 6.43 + 5.44 * t,
                run = u * (1 - t * t);
            B(run, y, v, 0.35 + t * 0.26, 0.32, 0.47, i % 4 ? limestone : ochre);
            B(run - sign * 0.19, y - 0.14, v, 0.18 + t * 0.2, 0.31, 0.51, ochre);
            if (v < 6)
                for (const k of sides)
                    B(u, 6.36 + t * 2.92, v + 2.13 + k * 2.13 * (1 - t * t), 0.36, 0.27, 0.41, limestone);
        }
        if (sign > 0) B(0, 11.83, v, 0.66, 0.57, 0.59, brass);
    }
    for (const k of sides) B(k * 3.12, 10.02, 0, 0.52, 1.58, 2 * end, ochre);
    nave(c, B, L, lamp, rnd);
}

function belfry(B, L, u, v, top, eaves, span) {
    for (const [y, width, h, color] of [
        [eaves + 0.1, 0.65, 0.21, ivory],
        [top - 0.51, 0.78, 0.19, ochre],
        [top - 0.26, 0.91, 0.28, ivory],
        [top + 0.83, 0.44, 0.12, limestone],
    ]) {
        for (const k of sides) {
            B(u + (k * span) / 2, y, v, width, h, span + width, color);
            B(u, y, v + (k * span) / 2, span, h, width, color);
        }
    }
    for (const k of sides) {
        for (const j of sides) {
            B(u + (k * span) / 2, top - 3.11, v + (j * span) / 2, 0.62, 5.8, 0.62, ochre);
            B(u + k * 1.76, top + 3.71, v + j * 1.76, 0.64, 0.25, 0.64, brass);
            B(u + k * 1.76, top + 1, v + j * 1.76, 0.62, 0.27, 0.62, ivory);
            for (let i = 0; i < 8; i++) {
                const t = i / 7,
                    r = j * 1.76 * (1 - t * t);
                B(u + k * 1.76, top + 2.49 + t * 1.4, v + r, 0.46, 0.42, 0.48, limestone);
                B(u + r, top + 2.49 + t * 1.4, v + k * 1.76, 0.48, 0.42, 0.46, limestone);
            }
        }
        for (const j of [-1, 0, 1]) {
            const y = top - 3.17;
            B(u + j * 0.88, y, v + k * (span / 2 + 0.23), 0.66, 3.29, 0.09, slate);
            B(u + k * (span / 2 + 0.23), y, v + j * 0.88, 0.09, 3.29, 0.66, slate);
            // Opal glass transmits a soft neutral core with darker rebated edges.
            // Keep the nave's stained glass and the warm lanterns independent.
            const offset = k * (span / 2 + 0.29);
            for (const [width, height, depth, tint] of [
                [0.26, 2.84, 0.052, 0x94a7ae],
                [0.22, 2.76, 0.066, 0xb9cbd0],
                [0.16, 2.64, 0.08, 0xd5e1e1],
            ]) {
                L(u + j * 0.88, y, v + offset, width, height, depth, tint);
                L(u + offset, y, v + j * 0.88, depth, height, width, tint);
            }
        }
    }
    B(u, top + 4.15, v, 4.63, 0.23, 4.63, ochre);
    for (let i = 0; i < 16; i++) {
        const w = 4.72 - i * 0.285;
        B(u, top + 4.38 + i * 0.18, v, w, 0.19, w, i % 4 ? copper : slate);
    }
    B(u, top + 7.61, v, 0.15, 1.58, 0.15, brass);
    B(u, top + 7.92, v, 0.88, 0.16, 0.17, gold);
    // Bronze bell with a lip and clapper above the clear head space.
    const bx = u - 0.22,
        bz = v - 0.22;
    B(bx, top + 3.83, bz, 3.4, 0.21, 0.29, walnut);
    for (let i = 0; i < 9; i++) {
        const d = 0.66 + 0.59 * (i / 8) ** 2;
        for (const flip of [true, false])
            B(
                bx,
                top + 3.68 - i * 0.119,
                bz,
                flip ? d : d * 0.65,
                0.13,
                flip ? d * 0.65 : d,
                i === 1 || i === 7 ? brass : bronze,
            );
    }
    B(bx, top + 2.46, bz, 0.21, 0.29, 0.21, slate);
    L(bx, top + 2.825, bz, 1.23, 0.048, 0.77, 0xffb94a);
    L(bx, top + 2.825, bz, 0.77, 0.048, 1.23, 0xffb94a);
}

function nave(c, B, L, lamp, rnd) {
    // Inlaid limestone pavement, dark edging and a worn crimson runner.
    for (let i = -10; i <= 10; i++)
        for (let j = -18; j <= 18; j++) {
            const edge = Math.abs(i) === 7 || Math.abs(j) === 15;
            B(
                i * 0.5,
                0.017,
                j * 0.5,
                0.494,
                0.033,
                0.494,
                edge ? slate : (i + j) % 2 ? 0xb9a588 : 0xe9d5af,
                0.8 + rnd() * 0.24,
            );
        }
    for (const axis of [0, 1]) {
        const length = axis ? 10.54 : 2 * c.end - 0.47;
        const weave = (u, y, v, w, h, d, color) =>
            B(axis ? v : u, y + axis * 0.005, axis ? u : v, axis ? d : w, h, axis ? w : d, color);
        weave(0, 0.04, 0, 1.65, 0.01, length, oxblood);
        for (const sign of sides) {
            weave(sign * 0.74, 0.046, 0, 0.09, 0.006, length, brass);
            weave(sign * 0.625, 0.047, 0, 0.035, 0.006, length, gold);
            for (let i = 3; i * 0.39 < length / 2; i++)
                for (const k of sides) weave(sign * 0.52, 0.048, i * k * 0.39, 0.085, 0.008, 0.13, ochre);
        }
    }
    // Eight-pointed star at the crossing.
    for (let i = -10; i <= 10; i++)
        for (let j = -10; j <= 10; j++) {
            const r = Math.hypot(i, j);
            if (r > 10) continue;
            const star = r < 5.9 + 2.45 * Math.cos(8 * Math.atan2(i, j));
            B(i * 0.111, 0.061, j * 0.111, 0.11, 0.015, 0.11, r > 9 || star ? gold : slate);
        }

    for (const pew of c.pews) {
        const u = pew.x - c.x,
            v = pew.z - c.z;
        B(u, 0.45, v, pew.w, 0.11, 0.52, oak);
        B(u, 0.73, v + 0.21, pew.w, 0.47, 0.091, walnut);
        B(u, 0.972, v + 0.21, pew.w + 0.06, 0.075, 0.132, oak);
        B(u, 0.66, v + 0.29, pew.w - 0.19, 0.06, 0.11, oak);
        for (const k of sides) {
            B(u + k * 0.815, 0.37, v, 0.135, 0.69, 0.52, walnut);
            B(u + k * 0.815, 0.736, v - 0.056, 0.148, 0.094, 0.51, oak);
            B(u + k * 0.815, 0.86, v + 0.17, 0.14, 0.43, 0.16, oak);
            B(u + k * 0.815, 1.07, v + 0.17, 0.12, 0.069, 0.14, brass);
        }
        for (let i = -1; i <= 1; i++) {
            B(u + i * 0.51, 0.81, v + 0.267, 0.38, 0.18, 0.026, oak);
            if (rnd() < 0.33) B(u + i * 0.51, 0.732, v + 0.314, 0.18, 0.25, 0.048, slate);
        }
    }
    const candle = (u, y, v, h) => {
        B(u, y + 0.035, v, 0.135, 0.07, 0.135, brass);
        B(u, y + h / 2 + 0.05, v, 0.083, h, 0.083, ivory);
        L(u, y + h + 0.11, v, 0.063, 0.115, 0.064, 0xffc14b);
        L(u, y + h + 0.18, v, 0.032, 0.062, 0.033, 0xffecb2);
    };
    // Two suspended brass crowns. Each ring has one local light budget.
    for (const v of [-4.26, 4.26]) {
        const ringLamp = lamp(0, 4.12, v);
        B(0, 8.29, v, 0.059, 7.85, 0.059, bronze);
        B(0, 4.42, v, 0.29, 0.35, 0.29, brass);
        for (const k of sides) B(0, 4.45, v, k < 0 ? 1.9 : 0.08, 0.089, k < 0 ? 0.08 : 1.9, bronze);
        for (let i = 0; i < 32; i++) {
            const t = (Math.PI * i) / 16;
            const u = 0.94 * Math.cos(t),
                w = v + 0.94 * Math.sin(t);
            B(u, 4.5, w, 0.198, 0.14, 0.198, i % 2 ? bronze : brass);
            if (i % 2) continue;
            candle(u, 4.57, w, 0.21);
            if (i === 0) L(u, 4.34, w, 0.073, 0.206, 0.073, 0xffbe66).powerSource = ringLamp;
            else if (i % 4 === 0) L(u, 4.34, w, 0.073, 0.206, 0.073, 0xffbe66);
        }
    }
    // Matching wall sconces mark the transept and illuminate the ladder foot.
    for (const k of sides)
        for (const v of [-6.4, -2.13, 2.13, 6.4]) {
            B(k * 2.65, 2.45, v, 0.27, 0.15, 0.24, bronze);
            B(k * 2.635, 2.7, v, 0.075, 0.52, 0.27, bronze);
            bulb(L(k * 2.53, 2.72, v, 0.27, 0.29, 0.28, 0xffbd63),
                Math.abs(v) > 5 ? lamp(k * 1.94, 3.34, v) : null);
        }

    // Side chapel with a gilded retable, a linen altar cloth and votives.
    const u = c.altar.x - c.x,
        v = c.altar.z - c.z;
    B(u, 0.55, v, 2.21, 1.06, 0.89, ochre);
    B(u, 0.18, v, 2.37, 0.25, 1.05, limestone);
    B(u, 1.074, v, 2.4, 0.13, 1.1, ivory);
    B(u, 0.905, v + 0.53, 1.23, 0.5, 0.061, oxblood);
    B(u, 0.91, v + 0.57, 0.052, 0.36, 0.04, gold);
    B(u, 0.97, v + 0.574, 0.24, 0.05, 0.041, gold);
    B(u, 2.09, v - 0.48, 1.73, 1.92, 0.18, walnut);
    for (let i = -7; i <= 7; i++) {
        const h = 2.52 - Math.abs(i) * 0.12;
        B(u + i * 0.12, 1.14 + h / 2, v - 0.43, 0.117, h, 0.125, i % 2 ? brass : bronze);
    }
    B(u, 2.44, v - 0.32, 0.155, 1.53, 0.18, gold);
    B(u, 2.74, v - 0.32, 0.94, 0.137, 0.19, gold);
    for (const k of sides) {
        for (let i = 0; i < 4; i++) candle(u + k * (0.46 + i * 0.19), 1.14, v + 0.17, 0.13 + i * 0.107);
        B(u + k * 0.15, 1.19, v + 0.17, 0.29, 0.074, 0.38, oxblood);
        B(u + k * 0.15, 1.24, v + 0.17, 0.27, 0.039, 0.34, ivory);
    }

    // Oak pipe organ with grouped ranks, visible mouths and two manuals.
    const a = c.organ.x - c.x,
        b = c.organ.z - c.z;
    B(a, 1.13, b - 0.22, 2.64, 2.26, 1, walnut);
    B(a, 0.52, b, 2.64, 1.04, 1.43, oak);
    for (const i of [-1, 0, 1]) {
        const mid = a + i * 0.813;
        B(mid, 1.86, b + 0.32, 0.7, 0.73, 0.11, oak);
        B(mid, 1.86, b + 0.39, 0.56, 0.61, 0.05, walnut);
        for (let j = -3; j <= 3; j++) {
            const h = 1.34 + Math.abs(i) * 0.67 - Math.abs(j) * 0.18;
            const px = mid + j * 0.109;
            B(px, 2.26 + h / 2, b - 0.39, 0.104, h, 0.24, 0xa2adb1);
            B(px, 2.46, b - 0.255, 0.068, 0.076, 0.062, slate);
            B(px, 2.26 + h, b - 0.39, 0.108, 0.06, 0.26, brass);
        }
    }
    for (const y of [0.2, 1.02, 2.22]) B(a, y, b - 0.21, 2.76, 0.13, 1.07, brass);
    for (let i = 0; i < 2; i++) {
        B(a, 1.08 + i * 0.12, b + 0.51 - i * 0.16, 1.95, 0.098, 0.36, walnut);
        for (let j = 0; j < 31; j++) {
            const key = a + (j - 15) * 0.054;
            B(key, 1.142 + i * 0.12, b + 0.51 - i * 0.16, 0.051, 0.057, 0.31, ivory);
            if (![2, 6].includes(j % 7))
                B(key + 0.027, 1.199 + i * 0.12, b + 0.454 - i * 0.16, 0.031, 0.059, 0.17, slate);
        }
    }
}
