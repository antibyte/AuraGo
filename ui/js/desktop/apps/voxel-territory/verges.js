import { clamp, random, sites } from './maps.js';
import { terrainFor } from './landscape.js';

// Worn routes traced from moving actors on each site. Endpoints, half-width,
// surface. A gap in the paving exposes earth, the intact stones stay hard.
const earth = 1,
    grass = 2,
    rubble = 3;
const paths = [
    [
        [-56, -5, -47, -6, 1.55, earth],
        [-39, -4, -31, -10, 1.74, rubble],
        [-29, -8, -24, -10, 1.42, grass],
        [-24, 1, -17, 1, 1.54, earth],
        [-9, 7, -4, 5, 1.85, rubble],
        [-3, 10, 3, 12, 1.53, grass],
        [-2, 2, 7, 2, 1.4, earth],
        [12, 6, 18, 4, 1.52, grass],
        [25, 5, 26, 0, 1.5, rubble],
        [29, -5, 37, -9, 1.52, earth],
        [33, -2, 39, -1, 1.42, grass],
        [43, -1, 47, -5, 1.69, rubble],
    ],
    [
        [-51, 0, -43, 2, 1.46, grass],
        [-38, 1, -33, 6, 1.44, earth],
        [-32, 8, -26, 12, 1.83, rubble],
        [-23, 9, -19, 3, 1.59, grass],
        [-15, -1, -8, -8, 1.63, earth],
        [-8, -10, -2, -13, 1.88, rubble],
        [-11, -19, -6, -17, 1.55, grass],
        [0, -9, 6, -6, 1.46, earth],
        [16, -12, 23, -9, 1.6, rubble],
        [22, -3, 21, 4, 1.62, grass],
        [23, 7, 29, 10, 1.54, earth],
        [44, 6, 48, 1, 1.67, rubble],
    ],
    [
        [-53, -5, -46, -11, 1.51, earth],
        [-37, -13, -31, -15, 1.84, grass],
        [-29, -17, -25, -12, 1.67, rubble],
        [-25, -11, -20, -6, 1.55, earth],
        [-18, -4, -13, -2, 1.54, grass],
        [-14, 5, -8, 11, 1.62, rubble],
        [-6, 7, 0, 5, 1.51, earth],
        [2, 6, 9, 8, 1.56, grass],
        [15, 9, 20, 11, 1.42, rubble],
        [23, 4, 29, 9, 1.62, earth],
        [29, 11, 35, 13, 1.72, grass],
        [41, 7, 47, 3, 1.4, rubble],
    ],
    [
        [-52, 4, -44, 8, 1.56, earth],
        [-40, 2, -33, 10, 1.56, rubble],
        [-34, 11, -29, 14, 1.66, grass],
        [-28, 8, -23, 4, 1.44, earth],
        [-24, 13, -17, 6, 1.6, grass],
        [-21, -1, -16, -2, 1.44, rubble],
        [-10, 6, -5, -1, 1.82, earth],
        [-2, -3, 4, -5, 1.52, grass],
        [11, 1, 18, -1, 1.61, rubble],
        [23, -2, 23, -10, 1.51, earth],
        [27, -14, 33, -11, 1.45, grass],
        [39, -13, 44, -10, 1.55, rubble],
    ],
    [
        [-52, -4, -45, -6, 1.54, earth],
        [-36, 1, -30, -2, 1.46, grass],
        [-29, -4, -26, -9, 1.67, rubble],
        [-26, -15, -19, -15, 1.59, earth],
        [-21, -11, -14, -9, 1.39, grass],
        [-12, -11, -6, -16, 1.78, rubble],
        [-2, -10, 6, -9, 1.57, earth],
        [9, -14, 15, -13, 1.48, grass],
        [18, -12, 21, -6, 1.69, rubble],
        [20, -1, 26, 2, 1.46, earth],
        [31, 6, 37, 5, 1.66, rubble],
        [41, 8, 46, 6, 1.48, grass],
    ],
    [
        [-51, 0, -46, 3, 1.47, grass],
        [-41, -2, -35, 2, 1.39, earth],
        [-36, 2, -30, 6, 1.85, rubble],
        [-28, 7, -21, 6, 1.45, grass],
        [-13, 9, -7, 13, 1.44, earth],
        [-9, 15, -3, 16, 1.68, rubble],
        [-1, 13, 5, 8, 1.46, grass],
        [8, 5, 16, 5, 1.66, earth],
        [20, 1, 26, -3, 1.45, rubble],
        [28, -3, 35, -9, 1.73, earth],
        [35, -11, 42, -10, 1.44, grass],
        [39, -5, 44, -1, 1.54, rubble],
    ],
    [
        [-50, 6, -40, 5, 1.6, earth],
        [-40, 5, -32, -3, 1.8, rubble],
        [-32, -3, -28, -4, 1.6, earth],
        [-33, 10, -29, 12, 1.4, grass],
        [13, -4, 16, -3, 1.8, earth],
        [16, -3, 24, 4, 1.8, rubble],
        [24, 4, 35, 4, 1.6, earth],
        [25, 28, 28, 22, 1.1, earth],
        [28, 22, 27, 12, 1.1, grass],
        [37, 4, 45, 4, 1.5, rubble],
        [42, 7, 47, 10, 1.7, earth],
    ],
];

const density = 6,
    width = 120 * density,
    height = 80 * density;
const cache = [];
export function clearGroundMaps() {
    cache.length = 0;
}
export function groundMap(index) {
    if (cache[index]) return cache[index];
    const site = sites[index],
        terrain = terrainFor(index);
    const pixels = new Uint8Array(width * height * 4),
        details = [];
    const rnd = random(753169 + index);
    const palette = [
        [132, 84, 48],
        [163, 109, 61],
        [155, 96, 55],
        [119, 75, 44],
        [125, 79, 49],
        [117, 79, 54],
        [116, 105, 97],
    ][index];
    for (const [x0, z0, x1, z1, radius, type] of paths[index]) {
        const dx = x1 - x0,
            dz = z1 - z0,
            len = Math.hypot(dx, dz),
            margin = radius + 0.7;
        for (
            let j = Math.floor((Math.min(z0, z1) - margin + 40) * density);
            j < (Math.max(z0, z1) + margin + 40) * density;
            j++
        ) {
            for (
                let i = Math.floor((Math.min(x0, x1) - margin + 60) * density);
                i < (Math.max(x0, x1) + margin + 60) * density;
                i++
            ) {
                const x = (i + 0.5) / density - 60,
                    z = (j + 0.5) / density - 40;
                const along = ((x - x0) * dx + (z - z0) * dz) / len;
                const across = ((x - x0) * dz - (z - z0) * dx) / len;
                const d = Math.hypot(along - clamp(along, 0, len), across);
                const waviness = 0.18 * Math.sin(x * 2 + z) + 0.12 * Math.cos(z * 3.1 - x * 0.7);
                const edge = radius + waviness + 0.35 * (rnd() - 0.5) - d;
                if (edge < 0 || z >= (site.water ?? 40) - 0.55) continue;
                if (
                    site.blocks.some(
                        ([cx, cz, w, h]) => Math.abs(x - cx) < w * 0.5 + 0.28 && Math.abs(z - cz) < h * 0.5 + 0.28,
                    ) ||
                    terrain.towers.some(([cx, cz]) => Math.abs(x - cx) < 2.13 && Math.abs(z - cz) < 2.13) ||
                    terrain.hills.some(([cx, cz]) => Math.abs(x - cx) < 5.36 && Math.abs(z - cz) < 5.04)
                )
                    continue;
                const rut = Math.abs(Math.abs(across + 0.085 * Math.sin(along * 1.24)) - 0.67) < 0.17;
                const tuft = type === grass && (Math.abs(across) > 0.35 || rnd() < 0.24);
                const tint = tuft ? (site.mood === 'snow' ? [109, 115, 69] : [96, 125, 49]) : palette;
                const shade =
                    (0.85 + 0.36 * rnd() + 0.09 * Math.sin(x * 3 + z * 0.8)) *
                    (type === earth && rut ? 0.64 : edge < 0.23 ? 0.69 : 1);
                const offset = (j * width + i) * 4;
                for (let c = 0; c < 3; c++) pixels[offset + c] = Math.round(tint[c] * shade);
                pixels[offset + 3] = type;
                if (tuft && rnd() < 0.18) details.push({ x, z, tuft: true });
                else if (rnd() < (edge < 0.42 && type === rubble ? 0.32 : 0.028))
                    details.push({ x, z, large: type === rubble });
            }
        }
    }
    return (cache[index] = { pixels, width, height, details });
}

export function softGround(index, x, y, z) {
    if (y !== 0 || x < -60 || x >= 60 || z < -40 || z >= 40) return false;
    const { pixels } = groundMap(index);
    return pixels[(Math.floor((z + 40) * density) * width + Math.floor((x + 60) * density)) * 4 + 3] !== 0;
}

// Loose stones and grass emerge from the same cells that tint the paving.
export function roadside(index, box) {
    const rnd = random(832 + index);
    for (const { x, z, tuft, large } of groundMap(index).details) {
        if (tuft) {
            const h = 0.07 + rnd() * 0.14;
            box(x, h * 0.5, z, 0.072, h, 0.059, 0x627833, 0.8 + rnd() * 0.46);
            box(x + 0.052, h * 0.36, z + 0.031, 0.044, h * 0.72, 0.047, 0x9ca84e, 0.76 + rnd() * 0.38);
        } else {
            const r = (0.055 + 0.065 * rnd()) * (large ? 1.67 : 1);
            box(x, r * 0.19, z, r, r * 0.44, r * 0.72, large ? 0x9d8e78 : 0x795b3b, 0.62 + rnd() * 0.6);
        }
    }
}
