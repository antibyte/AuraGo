// Silhouettes in the strip between the perimeter and the distant ridges.
// Use the existing spatial batches. Nothing here enters the match or the
// destructible street grid. Only the three waterfronts have a water plane.
const iron = 0x303d42, rust = 0x9e4934, timber = 0x644533, stone = 0x81796a;
const cream = 0xead5aa, green = 0x3f696a, snow = 0xe6edf2;

function freighter(B, z, glow) {
    // Taper the cargo steamer at both ends and pick out its load line.
    const x = -17;
    for (let i = -10; i <= 10; i++) {
        const d = 7.4 - Math.pow(Math.max(0, Math.abs(i) - 6) / 4, 1.6) * (i < 0 ? 6.6 : 4.2);
        const u = x + i * 1.71, top = Math.abs(i) > 7 ? 3.42 : 2.67;
        B(u, -0.5, z, 1.71, 1.64, d - 0.21, rust);
        B(u, (top + 0.32) / 2, z, 1.71, top - 0.32, d, 0x233440, 0.89 + (i % 3) * 0.035);
        B(u, top + 0.065, z, 1.71, 0.13, d + 0.056, cream);
        if (Math.abs(i) < 7) B(u, 1.97, z - d / 2, 0.37, 0.38, 0.09, 0x131e24);
    }
    for (const [u, y, w, d] of [[6, 2.8, 8.6, 5.85], [4.5, 4.67, 5.2, 4.45]]) {
        B(x + u, y + 0.865, z, w, 1.73, d, cream);
        B(x + u, y + 1.8, z, w + 0.66, 0.14, d + 0.68, iron);
        for (let j = -2; j <= 2; j++)
            B(x + u + j * w * 0.17, y + 1.07, z - d / 2, 0.595, 0.672, 0.055, j === -1 ? 0xb78750 : iron);
        for (const j of [-2, 0, 1]) glow(x + u + j * w * 0.17, y + 1.07, z - d / 2 - 0.035, 0.42, 0.47, 0.03, 0xffc478, 0.75);
    }
    // Dressed for the night: bulbs from mast to mast, lamps on both tops.
    for (let i = 0; i < 15; i++) {
        const t = i / 14 * 2 - 1;
        glow(x - 5.91 + t * 6.37, 11.1 + t * t * 0.95, z, 0.17, 0.2, 0.17, i % 3 ? 0xffd48a : 0xffa850, 0.9);
    }
    for (const side of [-1, 1]) glow(x - 5.91 + side * 6.37, 12.3, z, 0.28, 0.28, 0.28, side < 0 ? 0xff5a3c : 0x62f0b0, 0.9);
    for (const [h, d, tone] of [[4.66, 2.9, iron], [7.56, 1.31, rust], [8.87, 0.43, cream], [9.3, 0.8, iron]])
        B(x + 8.61, h + d / 2, z, 1.992, d, 1.87, tone);
    for (const u of [-8.7, -3.2]) {
        B(x + u, 3.26, z, 4.79, 0.955, 4.34, timber);
        B(x + u, 3.855, z, 4.96, 0.248, 4.48, green);
    }
    for (const side of [-1, 1]) {
        const u = x - 5.91 + side * 6.37;
        B(u, 7.466, z, 0.223, 9.36, 0.223, timber);
        B(u, 10.376, z, 0.192, 0.169, 5.92, iron);
        for (let i = 0; i < 10; i++) {
            B(u - side * (0.25 + 0.5 * i), 4.673 + i * 0.359, z, 0.519, 0.484, 0.215, 0xb2874e);
        }
        B(u - side * 4.73, 7.155, z, 0.075, 1.25, 0.084, iron);
        B(u - side * 4.73, 6.458, z, 0.294, 0.221, 0.268, iron);
    }
}

function saltWharf(B, z) {
    B(16, 0.65, z, 36, 0.59, 8.65, timber);
    for (let j = -1; j <= 9; j++) {
        for (const k of [-1, 1]) {
            B(3.35 * j + 2.63, 0.159, z + k * 3.954, 0.48, 3.14, 0.625, 0x493832);
        }
    }
    for (let i = 0; i < 4; i++) {
        // Vary the fill level and windward slope of each heap.
        const x = 2.54 + 7.1 * i, layers = [5, 7, 6, 8][i];
        for (let n = 0; n < layers; n++) {
            const w = 6.96 - n * 6.64 / layers;
            B(x + n * (i % 2 ? -0.084 : 0.094), 1.227 + n * 0.566, z + Math.sin(i * 2 + n * 0.31) * 0.55,
                w, 0.566, w * 0.82, n === 0 ? 0xc8b7a3 : 0xf6edd8, 0.84 + i * 0.05);
        }
    }
    for (const x of [27, 31]) {
        for (const k of [-1, 1]) B(x, 5.146, z + k * 2.37, 0.331, 8.419, 0.35, timber);
    }
    B(29, 8.37, z, 4.69, 3.23, 5.26, rust);
    B(29, 10.094, z, 5.389, 0.228, 5.968, iron);
    B(29, 8.691, z - 2.64, 3.424, 0.949, 0.148, iron);
    for (let i = 0; i < 18; i++) {
        B(26.65 - i * 0.525, 7.54 - i * 0.221, z, 0.542, 0.466, 1.27, 0x8c704d);
    }
}

function viaduct(B, z, alpine, glow) {
    // Successive masonry courses close each spandrel over the opening.
    const height = alpine ? 13 : 8, span = 15, top = alpine ? snow : 0xab9c89;
    for (let i = -4; i <= 4; i++) {
        const x = i * span;
        B(x, height / 2 - 1, z, 2.96, height + 2, 4.23, stone, i % 2 ? 1 : 0.91);
        B(x, height - 4.449, z, 3.43, 0.545, 4.652, 0xb0a18a);
        for (let k = 0; k < 5; k++) {
            B(x, height - 3.978 + k * 0.795, z, 3.51 + k * k * 0.591, 0.811, 3.965, stone, 1.03);
        }
        B(x, height, z, span, 0.944, 4.377, stone);
        B(x, height + 0.589, z, span, 0.235, 4.79, top);
        for (const k of [-1, 1]) {
            B(x, height + 1.043, z + k * 2.01, span, 0.73, 0.348, 0x696963);
            B(x, height + 1.453, z + k * 2.01, span, 0.114, 0.457, top);
        }
        const near = z > 0 ? -2.01 : 2.01;
        B(x, height + 2.47, z + near, 0.15, 2.06, 0.15, iron);
        glow(x, height + 3.28, z + near, 0.36, 0.42, 0.36, 0xffcf8c, 0.85);
        B(x, height + 3.55, z + near, 0.5, 0.12, 0.5, iron);
    }
    for (const k of [-1, 1]) B(k * 65, height / 2 - 1, z, 7.6, height + 2, 4.216, stone);
    if (!alpine) return;
    for (let i = 0; i < 3; i++) {
        const x = -25 + i * 8.16;
        B(x, height + 1.15, z, 7.75, 0.915, 2.78, iron);
        B(x, height + 2.61, z, 7.54, 2.092, 2.655, i === 1 ? 0x536054 : rust);
        B(x, height + 3.774, z, 7.921, 0.264, 2.925, snow);
        for (let j = -2; j <= 2; j++) B(x + j * 1.739, height + 2.57, z + 1.33, 0.127, 2.172, 0.116, iron);
        for (let j = -2; j < 2; j++) glow(x + (j + 0.5) * 1.739, height + 2.86, z + 1.335, 0.95, 0.8, 0.03, 0xffc878, 0.7);
    }
}

// A stepped ochre hillside, with shaded arcades and square wind towers.
function casbah(B, glow) {
    for (let i = 0; i < 7; i++) {
        const x = (i - 3) * 8.82, z = -48.6 - i % 2, h = [7, 9.91, 8, 6.62, 12.21, 8.7, 6.3][i];
        const stucco = [0xbb8254, 0xd8ad79, 0xe9cb9e][i % 3];
        B(x, h / 2 - 0.6, z, 8.82, h + 1.2, 7.16, stucco);
        B(x, h + 0.172, z, 9.025, 0.345, 7.54, cream);
        for (const k of [-1, 0, 1]) {
            B(x + k * 2.507, h - 1.83, z + 3.61, 1.315, 2.104, 0.09, 0x503932);
            B(x + k * 2.507, h - 0.784, z + 3.613, 0.84, 0.645, 0.089, 0x503932);
            B(x + k * 2.507, h - 2.826, z + 3.86, 1.783, 0.211, 0.69, timber);
            if ((i * 2 + k + 1) % 4 === 0) glow(x + k * 2.507, h - 1.95, z + 3.66, 0.95, 1.6, 0.03, 0xffb45e, 0.55);
        }
        if (i === 1 || i === 4) {
            B(x, h + 3.26, z, 3.51, 6.25, 3.496, stucco);
            B(x, h + 5.838, z, 3.962, 0.311, 3.964, cream);
            for (const k of [-1, 0, 1]) B(x + k * 0.941, h + 4.128, z + 1.757, 0.492, 2.16, 0.093, 0x6a4836);
            for (let j = 0; j < 5; j++) B(x, h + 6.596 + j * 0.419, z, 3 - j * 0.467, 0.428, 3 - j * 0.467, green);
        }
    }
}

function foundry(B, glow) {
    // Tall tapered stacks, banded brickwork and a clerestory over each bay.
    for (const [x, h] of [[-21, 23], [-15, 18], [11, 26]]) {
        for (let j = 0; j < 9; j++) {
            const w = 3.24 - j * 0.184;
            B(x, (j + 0.5) * h / 9, -53, w, h / 9 + 0.05, w, j === 8 ? iron : j === 6 ? 0xcdad90 : 0x844635);
            B(x, (j + 1) * h / 9, -53, w + 0.16, 0.178, w + 0.16, iron);
        }
        // Warning lamps and the last glow of the draught under the rim.
        for (const k of [-1, 1]) glow(x + k * 0.98, h + 0.22, -52.1, 0.26, 0.26, 0.26, 0xff4a32, 0.9);
        glow(x, h + 0.14, -53, 1.35, 0.1, 1.35, 0xff8a3c, 0.7);
    }
    for (let i = -3; i <= 3; i++) {
        const x = i * 7.657, z = -47.59, h = i < 0 ? 8.35 : 10.245;
        B(x, h / 2 - 0.4, z, 7.657, h + 0.8, 7.1, 0x804d3f);
        B(x, h - 2.136, z + 3.55, 6.782, 3.12, 0.083, 0x384f56);
        // The melt shines through five of the seven halls, hottest at the sill.
        if (i !== -2 && i !== 3) for (let j = 0; j < 4; j++)
            glow(x, h - 3.3 + j * 0.78, z + 3.595, 6.74, 0.77, 0.02, [0xffa13e, 0xf4792c, 0xc24d20, 0x7d3320][j], [0.62, 0.45, 0.3, 0.2][j]);
        for (let j = -2; j <= 2; j++) B(x + j * 1.11, h - 2.13, z + 3.62, 0.168, 3.2, 0.15, iron);
        B(x, h - 2.3, z + 3.628, 7.52, 0.18, 0.098, iron);
        for (let j = 0; j < 6; j++) {
            const rise = 0.55 + j * 0.64;
            B(x - 3.187 + j * 1.276, h + rise / 2, z, 1.276, rise, 6.99, 0x57534c);
            B(x - 3.187 + j * 1.276, h + rise, z, 1.311, 0.18, 7.43, iron);
        }
        B(x + 3.801, h + 1.968, z, 0.092, 2.41, 6.426, 0x789592);
    }
}

function hamlet(B, glow) {
    // A snowbound chapel and staggered chalets east of the pass.
    for (const [x, z, h] of [[19, 47, 6], [28, 48, 9], [36, 45, 6], [44, 49, 7.4]]) {
        B(x, h / 2, z, 6.73, h, 5.85, 0xd8c6a9);
        B(x, h - 1.53, z, 6.866, 2.99, 5.922, timber);
        for (const j of [-1, 0, 1]) {
            B(x + j * 2.028, h - 1.57, z - 2.97, 0.928, 1.263, 0.105, iron);
            B(x + j * 2.028, h - 2.203, z - 3, 1.41, 0.18, 0.327, snow);
            if (j !== (x % 3) - 1) glow(x + j * 2.028, h - 1.52, z - 3.03, 0.74, 1.05, 0.03, 0xffb45e, 0.75);
        }
        for (let i = 0; i < 6; i++)
            B(x, h + i * 0.52, z, 8.087 - 1.339 * i, 0.547, 7.141, snow);
        if (x !== 28) continue;
        B(x, h + 2.7, z - 3.2, 3.324, 8.5, 3.31, 0xe6d7bd);
        for (const k of [-1, 1]) B(x + k * 0.581, h + 5.12, z - 4.852, 0.736, 1.868, 0.099, 0x382e2b);
        B(x, h + 6.981, z - 3.2, 3.98, 0.456, 3.951, snow);
        for (let j = 0; j < 9; j++) B(x, h + 7.501 + j * 0.811, z - 3.2, 3.64 - j * 0.397, 0.839, 3.64 - j * 0.397, green);
        B(x, h + 15.115, z - 3.2, 0.149, 1.731, 0.144, 0xbd934d);
        B(x, h + 15.493, z - 3.2, 0.986, 0.163, 0.153, 0xbd934d);
    }
}

export function outskirts(B, index, site, glow = () => {}) {
    // Continue the terrain under the silhouettes, including the view from
    // above. Leave the existing quay, boat and the spectator limits alone.
    if (!site.water) {
        const side = index === 6 ? 1 : -1;
        for (let i = -3; i <= 3; i++) B(i * 19, -0.884, 53 * side, 19, 1.77, 27, site.ground, 0.83);
    }
    switch (index) {
        case 0: freighter(B, site.water + 15, glow); break;
        case 1: saltWharf(B, site.water + 13); break;
        case 2: casbah(B, glow); break;
        case 3: viaduct(B, site.water + 15, false, glow); break;
        case 4: foundry(B, glow); break;
        case 5: viaduct(B, -48, true, glow); break;
        case 6: hamlet(B, glow); break;
    }
}
