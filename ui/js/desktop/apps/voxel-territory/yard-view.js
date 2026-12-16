import { random } from './maps.js';

// Faded paint on rough boards. Wall runs stop at the actual openings, so
// light, sight and collision all share the door and window reveals.
const boards = [
    [0x9e5941, 0x844635, 0xa9644c], [0xb08050, 0x93633b, 0xac7549],
    [0x53756b, 0x4d6354, 0x667f70], [0x647581, 0x596573, 0x72828c],
];
const oak = 0x825137, trim = 0xd8bc8d, iron = 0x343838, brass = 0xc9974e;
const shakes = [0x50443e, 0x594e45, 0x494442, 0x655342];

export function yardView(hut, snow, land) {
    const { x, z, face, eaves, w, d, door, privy, style } = hut;
    const rnd = random(7453 + style * 1693), tones = boards[(style + Math.floor(style / 4)) % 4];
    const B = (u, y, v, a, b, c, color, shade = 1) =>
        land.box(x + u, y, z + face * v, a, b, c, color, shade, hut.owner);
    const edge = d / 2;
    for (const { type, u, base, v, width, height, depth } of hut.parts) {
        const y = base + height / 2;
        if (type === 'roof') {
            B(0, y, 0, width - 0.02, height, depth - 0.02, oak, 0.74);
            const n = Math.round(depth / 0.39);
            for (const sign of [-1, 1]) {
                const span = Math.min(width / 2, privy ? 0.4 : 0.56);
                const r = sign * (width - span) / 2;
                for (let j = 0; j < n; j++) {
                    const p = ((j + 0.5) / n - 0.5) * depth;
                    B(r, y + 0.051, p, span, 0.08, depth / n - 0.006, shakes[Math.floor(rnd() * 4)], 0.85 + rnd() * 0.3);
                    if (snow) B(r, y + 0.11, p, span - rnd() * 0.05, 0.072 + 0.05 * rnd(), depth / n, 0xdfeafa);
                }
                B(0, y, sign * (depth / 2 - 0.015), width, 0.12, 0.064, trim, 0.73);
            }
        } else if (type === 'jamb' || type === 'beam') B(u, y, v, width, height, depth, oak);
        else if (type === 'seat' || type === 'bench') {
            B(u, y, v, width, height, depth, 0x6d442d);
            for (let i = 0; i < 3; i++)
                B(0, height, v + (i - 1) * 0.204, width, 0.056, 0.198, 0xb18457, 0.79 + i * 0.09);
            if (privy) {
                for (const sign of [-1, 1]) {
                    B(0, height + 0.044, v + sign * 0.196, 0.38, 0.04, 0.1, trim);
                    B(sign * 0.185, height + 0.044, v, 0.104, 0.04, 0.308, trim);
                }
                B(0, height + 0.036, v, 0.27, 0.015, 0.295, 0x201c1a);
                B(-0.56, 0.6, v, 0.151, 0.15, 0.137, 0xe7d2ab);
                B(-0.56, 0.678, v, 0.06, 0.014, 0.065, 0x6c5540);
            } else {
                // Workshop bench with pull drawers, parts tins and a small vise.
                for (let j = 0; j < 5; j++) {
                    const p = (j - 2) * (width / 5);
                    B(p, 0.66, v + 0.316, width / 5 - 0.019, 0.28, 0.035, 0x996840);
                    B(p, 0.66, v + 0.35, 0.18, 0.04, 0.043, iron);
                }
                for (let j = 0; j < 6; j++) {
                    const p = -width * 0.39 + 0.186 * j, h = 0.14 + rnd() * 0.17;
                    B(p, 0.90 + h / 2, v, 0.14, h, 0.149, j % 2 ? 0x536e66 : 0x9b4432);
                    B(p, 0.916 + h, v, 0.157, 0.031, 0.16, iron);
                    B(p, 0.98, v + 0.076, 0.094, 0.062, 0.012, trim);
                }
                B(0.73, 1.01, v + 0.19, 0.43, 0.21, 0.21, 0x48586a);
                for (const k of [-1, 1]) B(0.73 + k * 0.114, 1.16, v + 0.19, 0.115, 0.12, 0.22, iron);
                B(1.02, 1, v + 0.19, 0.24, 0.035, 0.042, brass);
                B(1.13, 1, v + 0.19, 0.042, 0.29, 0.04, iron);
            }
        } else {
            const side = type === 'side', span = side ? depth : width;
            const count = Math.max(1, Math.round(height / 0.171));
            for (let j = 0; j < count; j++) {
                const h = height / count, p = base + (j + 0.5) * h;
                const ink = tones[Math.floor(rnd() * 3)], l = 0.79 + rnd() * 0.28;
                B(u, p, v, width, h - 0.002, depth, ink, l);
                const n = side ? Math.sign(u) : Math.sign(v);
                if (span > 0.48) {
                    const len = span * (0.12 + rnd() * 0.4);
                    const offset = (rnd() - 0.5) * (span - len);
                    B(u + (side ? n * 0.064 : offset), p + h * 0.12, v + (side ? offset : n * 0.064),
                        side ? 0.012 : len, 0.016, side ? len : 0.012, j % 5 ? ink : oak, l * 0.68);
                }
            }
        }
    }
    for (const sign of [-1, 1]) {
        for (const k of [-1, 1]) B(sign * (w / 2 - 0.059), eaves / 2, k * (edge - 0.066),
            0.163, eaves, 0.163, 0x543b2d);
        B(sign * (door / 2 + 0.066), 1.06, edge, 0.129, 2.12, 0.116, trim, 0.83);
        B(sign * (w / 2 - 0.022), privy ? 1.84 : 1.08, 0, 0.231, 0.089, privy ? 0.79 : 1.44, trim);
        if (!privy) {
            // Open, Z-braced sliding doors parked on either side of the opening.
            const centre = sign * (door / 2 + 0.585);
            for (let j = -2; j <= 2; j++) B(centre + j * 0.175, 1.05, edge + 0.047,
                0.172, 2.07, 0.105, oak, 0.78 + rnd() * 0.39);
            for (const k of [-1, 1]) B(centre, 1.05 + k * 0.77, edge + 0.125, 0.86, 0.115, 0.061, 0xa4754d);
            for (let j = -7; j <= 7; j++) B(centre + j * sign * 0.046, 1.05 + 0.1 * j,
                edge + 0.127, 0.147, 0.105, 0.057, 0xa4754d);
            B(centre - sign * 0.32, 1.03, edge + 0.165, 0.053, 0.21, 0.057, iron);
        }
    }
    if (privy) {
        // Enamel heart plaque on the post, with a matching vent over the seat.
        B(0.734, 1.59, edge + 0.04, 0.29, 0.32, 0.06, trim);
        for (const k of [-1, 1]) B(0.734 + k * 0.06, 1.641, edge + 0.075, 0.09, 0.073, 0.026, 0x8c3226);
        for (let j = 0; j < 3; j++) B(0.734, 1.58 - 0.042 * j, edge + 0.075, 0.21 - j * 0.072, 0.049, 0.028, 0x8c3226);
        for (let j = 0; j < 3; j++) B(0, 1.92 + j * 0.075, -edge + 0.13, 0.59, 0.052, 0.05, oak);
    } else {
        B(0, 2.225, edge + 0.053, w - 0.21, 0.091, 0.13, iron);
        B(0, 2.434, edge + 0.07, 0.54, 0.19, 0.106, 0x392f21);
        B(0, 2.42, edge + 0.13, 0.4, 0.098, 0.033, 0xf0cd7a);
    }
}
