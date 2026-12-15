import { random } from './maps.js';

// Block, facade axis, outward normal and end of the facade. Select sealed
// decorative panes only. The climbable houses have actual open sight lines.
const fireFronts = [
    [
        [3, 1, -1, -1],
        [6, 0, 1, -1],
        [11, 0, -1, 1],
    ],
    [
        [0, 0, 1, 1],
        [4, 1, -1, 1],
        [10, 1, 1, 1],
    ],
    [
        [0, 0, -1, 1],
        [5, 1, -1, -1],
        [10, 0, -1, 1],
    ],
    [
        [0, 0, 1, 1],
        [7, 1, -1, -1],
        [11, 1, -1, -1],
    ],
    [
        [1, 1, -1, -1],
        [6, 0, -1, -1],
        [8, 0, 1, 1],
        [10, 0, -1, -1],
    ],
    [
        [2, 1, -1, 1],
        [6, 0, 1, -1],
        [9, 0, -1, 1],
    ],
    [[0, 0, 1, -1], [4, 1, 1, 1], [7, 0, -1, 1]],
];

export function damagedFront(w, i, rows) {
    const plan = fireFronts[w.index].find(([id]) => id === i);
    if (!plan) return null;
    const [, axis, side, sign] = plan;
    const [x, z, width, depth, roof] = w.site.blocks[i];
    const len = axis ? depth : width;
    const count = Math.floor(len / 3.15);
    const u = sign * len * (0.5 - 0.5 / count);
    const { y, half } = rows.at(-1);
    const offset = side * ((axis ? width : depth) * 0.5 + 0.54);
    const source = {
        x: x + (axis ? offset : u),
        y: y - half + 0.11,
        z: z + (axis ? u : offset),
        nx: axis ? side : 0,
        nz: axis ? 0 : side,
        size: 1.04,
    };
    return { axis, side, sign, u, y, half, roof, source };
}

// Chipped plaster, staggered headers and a branching fissure. All courses
// sit on the wall skin. No extra wall is inserted across an opening.
export function exposedBrick(face, u, y, radius, seed, depth = 0.224) {
    const rnd = random(seed);
    const h = radius * 0.21;
    for (let j = -4; j <= 4; j++) {
        const span = Math.sqrt(1 - (j / 4.6) ** 2) * radius;
        const left = u - span * (0.67 + rnd() * 0.44),
            right = u + span * (0.68 + rnd() * 0.41);
        const mid = (left + right) * 0.5,
            cy = y + j * h;
        face(mid, cy, depth, right - left + 0.125, h + 0.04, 0.037, 0x948578, false, 0.82 + rnd() * 0.2);
        face(mid, cy, depth + 0.019, right - left, h + 0.003, 0.029, 0x463c36);
        for (let l = left; l < right - 0.034; ) {
            const width = Math.min(right - l, l === left && j % 2 ? h : h * 2.08);
            face(
                l + width * 0.5,
                cy,
                depth + 0.036 + rnd() * 0.015,
                width - 0.014,
                h * 0.87,
                0.039,
                rnd() < 0.31 ? 0x88503a : 0xaa674d,
                false,
                0.62 + rnd() * 0.45,
            );
            l += width;
        }
    }
    let dx = 0;
    for (let n = 0; n < 10; n++) {
        const dir = n < 5 ? 1 : -1;
        dx += dir * (0.022 + rnd() * 0.03);
        face(u + dx, y + radius * 0.8 + n * 0.064, depth + 0.025, 0.053 + (10 - n) * 0.004, 0.078, 0.03, 0x463931);
    }
}

export function burnedWindow(face, damage, seed, rich) {
    const rnd = random(seed),
        { u, y, half, roof, sign } = damage;
    // The smoke stain follows the rising plume and darkens the cornice.
    const bottom = y - half;
    for (let j = 0; j < 16; j++) {
        const f = j / 16,
            dy = bottom + f * (roof - bottom);
        const spread = 1.17 - 0.38 * f + 0.35 * rnd();
        const mid = u + Math.sin(j * 0.72) * 0.102 - sign * f * 0.25;
        const offset = dy > roof - 0.55 ? 0.352 : 0.252;
        face(mid, dy, offset, spread * 2, 0.09 + (roof - bottom) / 16, 0.047, 0x574339, false, 0.73 + 0.27 * rnd());
        face(
            mid,
            dy,
            offset + 0.034,
            spread * 1.52,
            0.08 + (roof - bottom) / 16,
            0.038,
            0x302a29,
            false,
            0.75 + 0.3 * rnd(),
        );
    }
    // The failed cornice exposes a broken lintel with staggered brick courses.
    for (let i = 0; i < 11; i++) {
        const dy = 0.083 + rnd() * 0.205;
        face(u + (i - 5) * 0.216, roof - dy * 0.5, 0.405, 0.206, dy, 0.279, i % 3 ? 0x48352d : 0x85533d);
        if (i < 2 || i > 8) face(u + (i - 5) * 0.216, roof - 0.312, 0.427, 0.214, 0.216, 0.255, 0x76513e);
    }
    exposedBrick(face, u - sign * 1.23, bottom + 0.28, 0.62, seed + 987, 0.294);
    face(u, y, 0.344, 1.52, 2 * half, 0.135, 0x211c1c);
    face(u, y, 0.42, 1.23, 2 * half - 0.19, 0.041, 0x120e0d);
    face(u, bottom + 0.42, 0.45, 1.12, 0.66, 0.041, 0xff6821, true);
    for (const k of [-1, 1]) {
        face(u + k * 0.68, y - 0.15, 0.436, 0.094, 2 * half - 0.22, 0.099, 0x49332b);
        for (let j = 0; j < 6; j++) {
            const l = 0.08 + 0.27 * rnd();
            face(
                u + k * (0.59 - l * 0.5),
                y + half - 0.18 - j * 0.109,
                0.463,
                l,
                0.103,
                0.057,
                j % 2 ? 0x443630 : 0x725440,
            );
        }
    }
    face(u, bottom, 0.414, 1.71, 0.19, 0.39, 0x4e3b2e);
    for (let j = 0; j < 9; j++)
        face(u - 0.65 + j * 0.139, bottom + 0.15 + j * 0.061, 0.522, 0.172, 0.143, 0.097, 0x261e1d);
    // Detached shutter hanging from a single hinge.
    for (let j = 0; j < 8; j++)
        face(
            u + sign * (0.88 + j * 0.036),
            bottom + 0.63 - j * 0.12,
            0.481,
            0.42,
            0.099,
            0.098,
            j % 3 ? 0x3e382f : 0x62432e,
        );
    // Distinct rubble skirt, loose roof tiles and charred lath below the sill.
    for (let j = 0; j < (rich ? 68 : 29); j++) {
        const t = rnd(),
            h = 0.025 + 0.18 * (1 - t) * rnd(),
            s = 0.08 + 0.21 * rnd();
        face(
            u + (rnd() - 0.5) * 3.3,
            h * 0.5,
            0.34 + t * t * 1.45,
            s,
            h,
            s * (0.42 + rnd() * 0.51),
            [0x59463d, 0x985139, 0x473632, 0x998474, 0x322c29][j % 5],
            false,
            0.75 + rnd() * 0.49,
        );
    }
    for (let j = 0; j < 5; j++)
        face(u - sign * rnd(), 0.035, 0.71 + 0.14 * j, 0.42 + rnd() * 0.7, 0.07, 0.092, 0x372c25);
}

// Broken brick returns at the edges of a real breach. Keep the centre clear.
export function fracture(panel, box) {
    const rnd = random(panel.id + 397);
    for (const sign of [-1, 1]) {
        const end = sign === 1 ? panel.z1 : panel.z0;
        for (let n = 0; n < 11; n++) {
            const length = 0.055 + 0.19 * rnd() + 0.29 * (1 - n / 11) ** 5;
            box(
                panel.x,
                (n + 0.5) * 0.24,
                end - (sign * length) / 2,
                panel.w + 0.035,
                0.223,
                length,
                n % 3 ? 0x784735 : 0x382e2a,
                0.8 + rnd() * 0.36,
            );
        }
    }
    for (let n = 0; n < 22; n++) {
        const depth = 0.03 + 0.2 * rnd();
        box(
            panel.x,
            2.65 - depth * 0.5,
            panel.z0 + ((n + 0.5) * panel.d) / 22,
            panel.w + 0.036,
            depth,
            panel.d / 22,
            0x443531,
        );
    }
}

// A stepped gap in the parapet or pitched roof exposes the timbers. The
// underlying structural floor remains solid, including beneath snow.
export function brokenRoof(box, x, z, w, d, h, damage, south, snow, seed) {
    const rnd = random(seed);
    const sx = damage.axis ? damage.side : damage.sign,
        sz = damage.axis ? damage.sign : damage.side;
    const beam = 0x49332b,
        brick = 0x87513d,
        slate = 0x57443b;
    if (south) {
        for (const k of [-1, 1]) {
            const length = k === sz ? w - 3.85 : w;
            const depth = k === sx ? d - 3.1 : d;
            const a = x - (sx * (w - length)) / 2,
                b = z - (sz * (d - depth)) / 2;
            box(a, h + 0.46, z + (k * d) / 2, length, 0.75, 0.32, 0xad7755);
            box(x + (k * w) / 2, h + 0.46, b, 0.32, 0.75, depth, 0xad7755);
            box(a, h + 0.89, z + (k * d) / 2, length + 0.2, 0.15, 0.52, 0xd4ac84);
            box(x + (k * w) / 2, h + 0.89, b, 0.52, 0.15, depth + 0.2, 0xd4ac84);
        }
        for (let n = 0; n < 3; n++)
            for (let j = 0; j < 4 - n; j++) {
                box(
                    x + sx * (w / 2 - 3.7 + 0.35 * j),
                    h + 0.255 + n * 0.21,
                    z + (sz * d) / 2,
                    0.32,
                    0.198,
                    0.39,
                    brick,
                );
                box(
                    x + (sx * w) / 2,
                    h + 0.255 + n * 0.21,
                    z + sz * (d / 2 - 2.95 + 0.35 * j),
                    0.39,
                    0.198,
                    0.32,
                    brick,
                );
            }
    } else {
        // Sawtooth edges leave the opposite slope standing. Build each
        // shingle course from its eave to the ridge without filling the attic.
        const material = snow ? 0xe0e7eb : slate;
        for (let k = 0; k < 12; k++) {
            const dz = (d + 1.15) / 24,
                rise = h + 0.22 + k * 0.19;
            for (const sign of [-1, 1]) {
                const cut = sign === sz ? 1.26 + 2.55 * (1 - k / 12) + rnd() * 0.85 : 0.22 + rnd() * 0.59;
                const z0 = z + sign * (11.5 - k) * dz;
                box(x - (sx * cut) / 2, rise, z0, w + 0.85 - cut, 0.25, dz + 0.055, material, 0.85 + 0.14 * rnd());
                if (sign === sz)
                    for (let j = 0; j < 3; j++) {
                        const chip = 0.07 + rnd() * 0.27;
                        box(
                            x + sx * (w * 0.5 + 0.425 - cut + chip * 0.5),
                            rise + (j - 1) * 0.008,
                            z0 + ((j - 1) * dz) / 3,
                            chip,
                            0.21,
                            dz / 3,
                            j % 2 ? beam : material,
                        );
                    }
            }
        }
        // Close the undamaged gable. The opposite one has a snapped king post.
        for (let n = 0; n < 11; n++) {
            box(x - sx * (w / 2 - 0.16), h + 0.22 + n * 0.184, z, 0.31, 0.191, (d * (11 - n)) / 12, slate);
            if (n < 7) box(x + sx * (w / 2 - 0.21), h + 0.22 + n * 0.184, z, 0.257, 0.191, 0.262, beam);
        }
        for (let i = 0; i < 6; i++) {
            const bx = x + sx * (w / 2 - 0.23 - i * 0.75);
            for (const sign of [-1, 1])
                for (let j = 0; j < 12; j++) {
                    if (i < 2 && j < (i ? 5 : 9) && sign === sz) continue;
                    const by = h + 0.21 + j * 0.18,
                        bz = z + (sign * d * (11.5 - j)) / 24;
                    box(bx, by, bz, 0.179, 0.245, d / 24 + 0.05, beam);
                    if (sign === sz && j % 3 === 1 && i > 0 && i !== 5 && !(i === 1 && j < 7)) {
                        box(bx - sx * 0.35, by + 0.105, bz, 0.84, 0.081, 0.093, 0x312a27);
                    }
                }
        }
        for (let n = 0; n < 16; n++) {
            box(
                x + sx * (w / 2 - 0.3 - n * 0.13),
                h + 0.23 + n * 0.052,
                z + sz * (d / 2 - 1.6 - 0.046 * n),
                0.165,
                0.168,
                0.161,
                0x382d27,
            );
        }
        box(x - sx * w * 0.26, h + 2, z - 0.6, 0.81, 3.8, 0.72, brick);
        box(x - sx * w * 0.26, h + 3.91, z - 0.6, 1.08, 0.24, 0.92, slate);
    }
    for (let n = 0; n < 42; n++) {
        const s = 0.13 + 0.33 * rnd();
        box(
            x + sx * (w * 0.5 - rnd() * 3),
            h + 0.15 + s * 0.32,
            z + sz * (d * 0.5 - rnd() * 2.9),
            s,
            s * 0.64,
            0.2 + rnd() * 0.19,
            n % 2 ? brick : slate,
            0.47 + 0.51 * rnd(),
        );
    }
}
