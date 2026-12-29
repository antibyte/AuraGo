import { random } from './maps.js';

const iron = 0x323837,
    copper = 0xac7343;
// Enamel trade signs, stamped on both faces. Columns are seven centimetres.
// The silhouettes double as district cues without adding text to the HUD.
const signs = [
    // Anchor, sun, observatory, sheaf, gear, mountain, droplet.
    [0x225766, [28, 34, 34, 28, 8, 62, 8, 73, 107, 62, 8]],
    [0xa34526, [8, 73, 34, 28, 62, 107, 62, 28, 34, 73, 8]],
    [0x284458, [8, 8, 28, 42, 73, 127, 73, 42, 28, 8, 8]],
    [0x3e593c, [8, 42, 42, 28, 73, 42, 28, 73, 42, 28, 8]],
    [0x793f2c, [28, 28, 107, 127, 54, 99, 54, 127, 107, 28, 28]],
    [0x33515c, [0, 8, 8, 28, 20, 34, 42, 73, 93, 127, 0]],
    [0x963c28, [8, 8, 28, 28, 62, 62, 127, 123, 123, 62, 28]],
];
function tradeSign(face, site, u) {
    const [paint, rows] = signs[site];
    face(u, 3.47, 0.38, 0.175, 0.42, 0.26, iron);
    face(u, 3.64, 1.05, 0.096, 0.112, 1.69, iron);
    face(u, 3.65, 1.91, 0.148, 0.165, 0.135, copper);
    for (const k of [-1, 1]) face(u, 3.5, 1.32 + k * 0.255, 0.052, 0.28, 0.052, iron);
    face(u, 2.878, 1.32, 0.153, 1.133, 0.93, iron);
    face(u, 2.878, 1.32, 0.171, 1.045, 0.856, copper);
    face(u, 2.878, 1.32, 0.193, 0.974, 0.78, paint);
    for (let j = 0; j < rows.length; j++)
        for (let i = 0; i < 7; i++)
            if (rows[j] & (1 << i))
                face(u, 2.878 + (5 - j) * 0.072, 1.32 + (i - 3) * 0.075, 0.212, 0.074, 0.076, 0xffdc92, true, 0.48);
}

function drain(face, u, h) {
    face(u, h * 0.49, 0.395, 0.116, h * 0.98, 0.113, iron);
    face(u, h * 0.5, 0.453, 0.056, h - 0.45, 0.027, 0x806454);
    for (let y = 0.46; y < h - 0.25; y += 1.46) face(u, y, 0.38, 0.166, 0.089, 0.215, copper);
    for (let k = 0; k < 3; k++) {
        face(u, h - 0.54 - k * 0.092, 0.387, 0.301 - k * 0.064, 0.106, 0.23 - k * 0.03, iron);
        face(u, 0.315 - k * 0.084, 0.42 + k * 0.066, 0.152, 0.106, 0.153, iron);
    }
    face(u, 0.064, 0.709, 0.46, 0.033, 0.46, iron);
    for (let i = -2; i <= 2; i++) face(u + i * 0.082, 0.087, 0.709, 0.031, 0.023, 0.384, 0x847267);
}

function windowBox(face, u, bottom, snow, rnd) {
    face(u, bottom + 0.068, 0.521, 1.34, 0.213, 0.285, 0x77412c);
    face(u, bottom + 0.165, 0.515, 1.41, 0.054, 0.339, 0xae6541);
    for (let k = -1; k <= 1; k += 2) face(u + k * 0.419, bottom - 0.06, 0.636, 0.062, 0.28, 0.11, iron);
    for (let k = 0; k < 11; k++) {
        const pos = u - 0.57 + k * 0.115,
            top = bottom + 0.216 + rnd() * 0.113;
        face(pos, top, 0.49, 0.156, 0.159, 0.246, rnd() < 0.48 ? 0x365735 : 0x62743f);
        if (k % 2 === 0 || snow)
            face(
                pos,
                top + 0.091,
                0.53,
                0.146,
                snow ? 0.088 : 0.126,
                0.141,
                snow ? 0xe5f2fb : k % 3 ? 0xb93823 : 0xe9a435,
            );
    }
}

export function ridges(box, index, rich) {
    const peaks = random(719 + index);
    for (let i = 0; i < 64; i++) {
        const angle = i * Math.PI / 32;
        const x = Math.cos(angle) * 88, z = Math.sin(angle) * 70;
        // The ellipse cuts across the corners. Keep the entire 16 m shelf reach behind either wall.
        const scale = Math.max(1, Math.min((60 + 16) / Math.abs(x), (39 + 16) / Math.abs(z)));
        const height = (index < 3 ? 9 : 18) + peaks() * 18;
        ridge(box, index, x * scale, z * scale, height, 1747 + i * 1861 + index, rich);
    }
}

function ridge(box, index, x, z, height, seed, rich) {
    const rnd = random(seed);
    const north = index >= 3,
        snow = index === 5 || index === 6;
    const shelf = north ? 0x4c575b : index === 1 ? 0xc08a56 : 0x9f7756;
    const lean = (rnd() - 0.5) * 8;
    let top = 0;
    const layers = rich ? 13 : 7;
    for (let i = 0; i < layers; i++) {
        const f = (i + 1) / layers;
        const w = 28 - 25 * f + rnd() * 1.28;
        const d = w * (0.82 + 0.24 * rnd());
        const h = height / layers;
        const yy = (i + 0.5) * h - 1;
        box(x + lean * f, yy, z, w, h + 0.14, d, snow && f > 0.69 ? 0xcbd6df : shelf, 0.77 + 0.28 * rnd());
        if (rich && i > 3 && i < 11 && rnd() < 0.6) {
            const sign = rnd() < 0.5 ? 1 : -1;
            box(
                x + lean * f + w * 0.41 * sign,
                yy - 0.3 * h,
                z + (rnd() - 0.5) * w,
                w * 0.35,
                h * 1.6,
                d * 0.54,
                shelf,
                0.81 + rnd() * 0.15,
            );
        }
        top = yy + 0.5 * h;
    }
    if (!rich || !north || index === 4) return;
    for (let j = 0; j < 3; j++) {
        const cx = x + lean + rnd() * 2.75 - 1.42,
            cz = z + rnd() * 2.39 - 1.17;
        const size = 0.79 + rnd() * 1.23;
        box(cx, top + 0.51 * size, cz, 0.25, 1.15 * size, 0.25, 0x423626);
        for (let l = 0; l < 4; l++) {
            const wide = (1.34 - l * 0.316) * size;
            box(cx, top + size * (0.84 + l * 0.63), cz, wide, 0.74 * size, wide, l === 3 && snow ? 0xd4e1e4 : 0x344c39);
        }
    }
}

// New props sit on masonry and its curb or above head height. Keep the three
// metre doorways and open upper-storey window returns unobstructed.
export function frontage(face, index, block, axis, side, len, h, scarred, rich) {
    const seed = 381 + index * 2211 + block * 139 + axis * 61 + side * 7;
    const rnd = random(seed);
    const outer = side * (len * 0.5 - 0.63),
        snow = index === 5 || index === 6;
    const industrial = index === 4;
    if (!industrial && (block + axis) % 2 === 0) drain(face, outer, h);
    if (!scarred && (block + axis + side) % 3 === 0 && len > 9) tradeSign(face, index, -outer * 0.8);
    if (!scarred && industrial) {
        const u = (len + 3) * 0.25;
        face(u, 1.8, 0.47, 1.39, 0.94, 0.17, iron);
        for (let j = 0; j < 7; j++) face(u, 1.44 + j * 0.116, 0.58, 1.24, 0.059, 0.175, 0x7d7770);
        face(u, 1.19, 0.47, 0.79, 0.095, 0.15, copper);
        for (let j = 0; j < 4; j++) face(u - 0.28 + j * 0.185, 1.01, 0.429, 0.073, 0.38, 0.088, iron);
    }
    // Sidewalk edge in broken runs, with a lowered threshold across the arch.
    for (const sign of [-1, 1]) {
        const count = Math.floor((len - 3) / 1.58);
        const size = (len - 3) / (count * 2);
        for (let j = 0; j < count; j++) {
            const mid = sign * (1.5 + (j + 0.5) * size);
            const height = 0.035 + rnd() * 0.035;
            face(
                mid,
                height * 0.5,
                0.688,
                size - 0.014,
                height,
                0.887,
                snow ? 0xd4e1e4 : 0x9a8b7b,
                false,
                0.76 + 0.34 * rnd(),
            );
            face(
                mid,
                height * 0.5,
                1.175,
                size - 0.012,
                height + 0.021,
                0.213,
                snow ? 0xeaf0f6 : 0x988772,
                false,
                0.89 + 0.35 * rnd(),
            );
        }
    }
    if (!rich) return;
    const street = axis ? block % 3 === 0 : side === 1;
    if (!scarred && street && !industrial && len >= 9.6) {
        const n = Math.floor(len / 3.15);
        windowBox(face, len * (0.5 - 0.5 / n), 0.99, snow, rnd);
    }
    // Cast-iron service hatch and brass hinge plates.
    const hatch = side * (len * 0.5 - 1.42);
    face(hatch, 0.471, 0.314, 0.864, 0.493, 0.058, iron);
    face(hatch, 0.47, 0.354, 0.776, 0.443, 0.055, 0x555453);
    for (let i = -2; i <= 2; i++) face(hatch + i * 0.124, 0.498, 0.393, 0.051, 0.215, 0.032, 0x262524);
    for (const sign of [-1, 1]) face(hatch + sign * 0.34, 0.356, 0.401, 0.064, 0.134, 0.045, copper);
}

export function verge(box, x, z, rnd, index) {
    const cold = index === 5 || index === 6,
        dry = index < 3;
    const stone = dry ? 0xba9570 : cold ? 0xcbd8e2 : 0x82766a;
    const size = 0.06 + rnd() * 0.11;
    box(x, 0.018, z, size, 0.026, size * 0.86, stone, 0.68 + rnd() * 0.51);
    // Gather tufts in joints instead of leaving tall posts in the street.
    for (let j = 0; j < 4; j++) {
        const h = 0.038 + rnd() * 0.09;
        box(x + rnd() * 0.27, h * 0.5, z + rnd() * 0.22, 0.027, h, 0.039, cold ? 0xb0bec0 : dry ? 0x927549 : 0x596139);
    }
}
