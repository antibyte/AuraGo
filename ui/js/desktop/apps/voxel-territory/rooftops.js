// The occupied roofs keep their whole walking surface. Mount the hardware
// inside the existing chimney footprint, diagonally opposite the ladder.
export function chimneyMast(B, c, roof, vane) {
    const x = c.x, z = c.z - 0.294;
    B(x, roof + 1.429, z, 0.19, 0.07, 0.157, 0x896347);
    B(x, roof + 2.163, z, 0.061, 1.46, 0.061, iron);
    if (vane) {
        B(x, roof + 2.944, z, 0.116, 0.126, 0.116, brass);
        B(x, roof + 2.557, z, 1.337, 0.055, 0.058, brass);
        B(x, roof + 2.321, z, 0.063, 0.046, 0.671, iron);
        for (let i = 0; i < 4; i++) {
            B(x - 0.648 + i * 0.064, roof + 2.557, z, 0.067, 0.084 + i * 0.079, 0.069, copper);
            B(x + 0.383 + i * 0.08, roof + 2.557, z, 0.082, 0.141 + i * 0.056, 0.076, copper);
        }
    } else {
        for (const [dy, span] of [[2.81, 1.7], [2.26, 1.25]]) {
            B(x, roof + dy, z, span, 0.046, 0.049, iron);
            for (const sign of [-1, 1]) {
                const end = x + sign * (span / 2 - 0.068);
                B(end, roof + dy, z, 0.081, 0.138, 0.081, 0xd3c5a3);
                B(end, roof + dy + 0.057, z, 0.107, 0.037, 0.108, 0x6a9083);
            }
        }
    }
}

const iron = 0x303b40, brass = 0xd09a47, copper = 0x52847e, timber = 0x643e29;
const linen = [0xe8ddbe, 0xb35239, 0x477880, 0xcea15c];

// One short sagging run between two braced poles. Keep each fold in
// contact with the cord so a severed line can fall with its washing.
function washing(B, x, y, z, seed) {
    for (const side of [-1, 1]) {
        const a = x + side * 2.04;
        B(a, y + 0.142, z, 0.391, 0.284, 0.364, 0x967253);
        B(a, y + 1.13, z, 0.104, 2.26, 0.104, timber);
        B(a, y + 2.092, z, 0.137, 0.12, 0.139, 0xb88b57);
    }
    for (let i = 0; i < 17; i++) {
        const u = (i - 8) * 0.24, top = y + 1.849 + 0.059 * u * u;
        B(x + u, top, z, 0.244, 0.056, 0.038, 0x795b3f);
        const j = i % 6;
        if (j === 0 || j === 5 || i > 15) continue;
        const n = Math.floor(i / 6), len = [1.035, 1.34, 0.88][n];
        const shade = j % 2 ? 0.86 : 1.035, v = z + (j % 2 ? -0.024 : 0.018);
        B(x + u, top - len / 2, v, 0.24, len, 0.072, linen[(n + seed) % 4], shade);
        B(x + u, top - len + 0.119, v, 0.24, 0.058, 0.078, linen[(n + seed + 2) % 4], shade);
        if (j === 1 || j === 4 || i === 15) B(x + u, top + 0.034, v, 0.046, 0.158, 0.09, 0xd4a365);
    }
}

function windTower(B, x, y, z) {
    const plaster = 0xe7be86;
    B(x, y + 0.776, z, 1.287, 1.552, 1.287, plaster);
    B(x, y + 1.509, z, 1.468, 0.143, 1.468, 0xab673e);
    B(x, y + 2.057, z, 1.171, 0.966, 1.171, 0x443630);
    for (const k of [-1, 1]) {
        for (const j of [-1, 0, 1]) {
            B(x + k * 0.595, y + 2.054, z + j * 0.59, 0.14, 0.969, 0.137, plaster);
        }
        B(x, y + 2.054, z + k * 0.595, 0.138, 0.969, 0.14, plaster);
    }
    B(x, y + 2.599, z, 1.56, 0.145, 1.56, 0xeed6aa);
    B(x, y + 2.71, z, 1.31, 0.09, 1.31, 0xad6442);
}

// The roof is built from twelve courses. Seat the dormer on the
// fourth tread and run the cheeks back into the slope.
function dormer(B, x, y, z, depth, side, snow) {
    const run = (depth + 1.15) * 0.375 - 0.095, front = z + side * run;
    const face = (dx, dy, dz, w, h, d, tint) => B(x + dx, y + dy, front + side * dz, w, h, d, tint);
    face(0, 0.514, -run / 2, 1.724, 1.04, run + 0.024, timber);
    face(0, 0.091, 0.042, 2.035, 0.136, 0.33, snow ? 0xe5edf6 : copper);
    face(0, 0.567, 0.042, 1.414, 0.841, 0.09, 0x253538);
    for (let i = 0; i < 6; i++) face(0, 0.263 + i * 0.123, 0.102, 1.344, 0.06, 0.137, 0xb78a5b);
    face(0, 0.553, 0.146, 0.079, 0.878, 0.105, timber);
    for (let i = 0; i < 5; i++) {
        const span = 2.15 - i * 0.39;
        face(0, 1.086 + i * 0.142, (0.25 - run) / 2, span, 0.142, run + 0.25, snow ? 0xe2ebf5 : 0x854833);
        face(0, 1.042 + i * 0.142, 0.239, span - 0.046, 0.096, 0.082, 0x56352c);
    }
}

export function roofDetail(B, index, block, [x, z, w, d, h]) {
    const side = z > 0 ? -1 : 1;
    if (index < 3) {
        if (block % 3 === 0) windTower(B, x + w / 2 - 1.29, h + 0.15, z - d / 2 + 1.3);
        else washing(B, x, h + 0.15, z + side * (d / 2 - 1.68), index + block);
    } else if (index === 4) {
        // A riveted ridge ventilator, clear of the smokestack.
        const u = x - w * 0.211, y = h + 2.432;
        B(u, y + 0.367, z, 2.84, 0.741, 0.716, iron);
        for (let j = 0; j < 5; j++) B(u, y + j * 0.136 + 0.106, z, 2.955, 0.068, 0.869, 0x8f7970);
        for (const k of [-1, 0, 1]) B(u + k * 1.296, y + 0.413, z, 0.104, 0.837, 0.928, 0x874631);
        B(u, y + 0.824, z, 3.314, 0.16, 1.146, 0x495d5e);
        B(u, y + 0.949, z, 3.172, 0.13, 0.732, copper);
    } else {
        dormer(B, x - w * 0.234, h + 0.915, z, d, side, index >= 5);
    }
}
