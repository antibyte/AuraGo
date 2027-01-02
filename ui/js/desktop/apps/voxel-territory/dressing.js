import { random } from './maps.js';

// Street life for all seven towns: garlands over the lanes, plants and tools
// on the walls, boats at the quays. Presentation only. Nothing here collides,
// so it hugs a wall, hangs above head height or lies outside the playing area.
// Every detail is bound to its building or its cable and falls with it. The
// sequence below is private and never shifts the seeds of the town itself.
const iron = 0x303b40, rope = 0x8a7452, timber = 0x67452e, brass = 0xc38d49, cream = 0xead5aa;

function facade(w, land, lit, f) {
    const [x, z, wid, dep] = w.site.blocks[f.i];
    const reach = (f.axis ? wid : dep) / 2;
    const place = batch => (u, y, v, a, b, c, color, shade = 1) => batch.box(
        x + (f.axis ? f.side * (reach + v) : u), y, z + (f.axis ? u : f.side * (reach + v)),
        f.axis ? c : a, b, f.axis ? a : c, color, shade);
    return { put: place(land), glow: place(lit),
        at: u => f.axis ? [x + f.side * (reach + 0.4), z + u] : [x + u, z + f.side * (reach + 0.4)] };
}

// Free stretches of wall between the windows, the door, the balcony, the
// gutter and whatever has been hung up before.
function gaps(f, bottom, top, width) {
    let free = [[-f.len / 2 + 0.5, f.len / 2 - 0.5]];
    const block = (a, b) => {
        free = free.flatMap(([c, d]) => b <= c || a >= d ? [[c, d]] : [[c, a], [b, d]]).filter(([c, d]) => d - c >= width);
    };
    if (bottom < 3.3) block(-1.86, 1.86);
    if (f.balcony && bottom < 4.9 && top > 3.4) block(-2.2, 2.2);
    if (f.industrial && bottom < 2.5) block((f.len + 3) / 4 - 0.8, (f.len + 3) / 4 + 0.8);
    const outer = f.side * (f.len / 2 - 0.63);
    block(outer - 0.34, outer + 0.34);
    if (bottom < 0.8) block(f.side * (f.len / 2 - 1.42) - 0.5, f.side * (f.len / 2 - 1.42) + 0.5);
    for (const b of f.bays)
        if (b.y - b.half - 0.3 < top && b.y + b.half + 0.3 > bottom) block(b.u - 1.24, b.u + 1.24);
    for (const [a, b, c, d] of f.used) if (c < top && d > bottom) block(a, b);
    return free;
}

// Leaves climb in a loose column and thin out towards the tip. Each one
// touches the plaster, so a shell hole takes exactly the plants around it.
function climber(put, rnd, u, width, height, leaves, blossom) {
    const count = Math.round(height * 11 * (0.5 + width));
    let lean = 0;
    for (let i = 0; i < count; i++) {
        const t = i / count, size = 0.14 + rnd() * 0.15;
        lean += (rnd() - 0.5) * 0.16;
        lean = Math.max(-width * 0.22, Math.min(width * 0.22, lean));
        const spread = width * (0.42 + 0.12 * Math.sin(t * 7 + u)) * (1 - 0.6 * t * t);
        const du = lean + (rnd() - 0.5) * 2 * spread, deep = 0.1 + rnd() * 0.15 * (1 - 0.4 * t);
        const flower = blossom && t > 0.18 && rnd() < 0.34;
        put(u + du, 0.12 + t * height + rnd() * 0.1, 0.2 + deep / 2, size * (1 + rnd() * 0.5), size, deep,
            flower ? blossom[Math.floor(rnd() * blossom.length)] : leaves[Math.floor(rnd() * leaves.length)],
            0.72 + rnd() * 0.5);
    }
    put(u, height * 0.24, 0.235, 0.07, height * 0.48, 0.07, 0x4b3526);
}

function carpet(put, rnd, u, top, paint) {
    const [ground, band, accent] = paint, rows = 9, h = 0.125;
    for (let r = 0; r < rows; r++)
        put(u, top - (r + 0.5) * h, 0.555 - Math.min(r, 2) * 0.06, 0.98, h, 0.075, r % 8 === 0 ? accent : r % 4 === 1 ? band : ground,
            0.94 + (r % 2) * 0.08);
    for (let r = 2; r < 7; r++) {
        const wide = 2 - Math.abs(r - 4), v = 0.555 - 0.12 + 0.045;
        for (const s of wide ? [-1, 1] : [0]) put(u + s * wide * 0.135, top - (r + 0.5) * h, v, 0.13, h, 0.03, accent);
    }
    for (let i = 0; i < 7; i++) put(u - 0.42 + i * 0.14, top - rows * h - 0.04, 0.435, 0.05, 0.09, 0.045, accent);
}

function ring(put, u, y, v, radius, thick, deep, colors) {
    for (let i = 0; i < 12; i++) {
        const a = i * Math.PI / 6;
        put(u + Math.cos(a) * radius, y + Math.sin(a) * radius, v, thick, thick, deep, colors[Math.floor(i / 2) % colors.length]);
    }
}

function strand(put, rnd, u, top, colors) {
    put(u, top + 0.06, 0.26, 0.05, 0.1, 0.12, iron);
    for (let i = 0; i < 10; i++)
        put(u + (i % 2 ? 0.03 : -0.03), top - 0.05 - i * 0.082, 0.27, 0.115 - i * 0.004, 0.1, 0.13,
            colors[Math.floor(rnd() * colors.length)], 0.8 + rnd() * 0.4);
}

// A lobster pot on its hook, two cork floats beside it.
function pot(put, u, y) {
    put(u, y, 0.25, 0.66, 0.46, 0.08, 0x2b2a26);
    for (let i = 0; i < 5; i++) put(u, y - 0.21 + i * 0.105, 0.34, 0.74, 0.05, 0.26 - Math.abs(i - 1) * 0.02, 0x9a7146, 0.9 + (i % 2) * 0.15);
    for (const s of [-1, 0, 1]) put(u + s * 0.33, y, 0.35, 0.06, 0.5, 0.28, timber);
    put(u - 0.12, y + 0.37, 0.27, 0.05, 0.3, 0.05, rope);
    put(u - 0.12, y + 0.53, 0.28, 0.1, 0.08, 0.16, iron);
    for (const [k, tone] of [[0, 0xd9764a], [1, 0xe5d3a4]]) {
        put(u + 0.5 + k * 0.15, y + 0.2 - k * 0.17, 0.25, 0.04, 0.42, 0.04, rope);
        put(u + 0.5 + k * 0.15, y - 0.04 - k * 0.17, 0.3, 0.15, 0.2, 0.15, tone);
    }
}

function oars(put, u) {
    for (const s of [-1, 1]) {
        put(u + s * 0.13, 1.18, 0.27, 0.06, 2.2, 0.06, 0xa4754d);
        put(u + s * 0.13, 2.02, 0.27, 0.17, 0.62, 0.05, s < 0 ? 0xe5d3a4 : 0x3f6f7c);
    }
    put(u, 1.5, 0.25, 0.46, 0.07, 0.1, iron);
}

function skis(put, u, paint) {
    for (const s of [-1, 1]) {
        put(u + s * 0.085, 1.02, 0.26, 0.1, 1.9, 0.05, paint);
        put(u + s * 0.085, 2.0, 0.3, 0.085, 0.13, 0.07, paint);
        put(u + s * 0.085, 1.02, 0.3, 0.085, 0.3, 0.05, iron);
        put(u + s * 0.25, 0.72, 0.25, 0.035, 1.3, 0.04, 0xa4754d);
        put(u + s * 0.25, 0.17, 0.25, 0.14, 0.035, 0.1, iron);
    }
}

function sled(put, u) {
    for (const s of [-1, 1]) {
        put(u + s * 0.23, 0.66, 0.33, 0.055, 1.28, 0.055, 0x8a5632);
        put(u + s * 0.23, 1.33, 0.29, 0.055, 0.1, 0.12, 0x8a5632);
    }
    for (let i = 0; i < 5; i++) put(u, 0.28 + i * 0.22, 0.26, 0.5, 0.14, 0.09, i % 2 ? 0xa4754d : 0xb08050);
}

function woodpile(put, rnd, u, width, snow) {
    const n = Math.round(width / 0.17);
    for (let r = 0; r < 6; r++) for (let k = 0; k < n; k++) {
        const size = 0.13 + rnd() * 0.035;
        put(u + (k - (n - 1) / 2) * 0.17 + (r % 2 ? 0.03 : -0.03), 0.09 + r * 0.155, 0.33, size, 0.145, 0.24 + rnd() * 0.05,
            (k + r) % 3 ? 0xb08a5c : 0x8f6238, 0.75 + rnd() * 0.45);
    }
    put(u, 1.0, 0.34, width + 0.16, 0.09, 0.36, snow ? 0xeaf0f6 : 0x6a4f3c);
    for (const s of [-1, 1]) put(u + s * (width / 2 + 0.03), 0.5, 0.33, 0.07, 0.98, 0.26, timber);
}

function cans(put, u) {
    for (const [k, h] of [[-0.2, 0.52], [0.15, 0.44]]) {
        put(u + k, h / 2, 0.36, 0.27, h, 0.27, 0x9aa5a5);
        put(u + k, h + 0.05, 0.36, 0.17, 0.12, 0.17, 0x87918f);
        put(u + k, h + 0.13, 0.36, 0.21, 0.05, 0.21, 0xaab3b0);
    }
}

// A furnace vent at the foot of the wall: glowing bed, iron bars, a hood.
function vent(put, glow, u) {
    put(u, 0.62, 0.25, 1.06, 0.76, 0.12, iron);
    for (let i = 0; i < 3; i++) glow(u, 0.42 + i * 0.17, 0.318, 0.86, 0.17, 0.03, [0xffa33f, 0xff7a29, 0xd94a1c][i], [0.85, 0.6, 0.35][i]);
    for (let i = -3; i <= 3; i++) put(u + i * 0.135, 0.6, 0.35, 0.045, 0.6, 0.045, 0x22282b);
    put(u, 1.04, 0.33, 1.2, 0.1, 0.28, 0x6a4a38);
}

function gauge(put, glow, u, y) {
    put(u, y - 0.42, 0.3, 0.13, 0.95, 0.13, 0x8a5136);
    put(u, y, 0.33, 0.38, 0.38, 0.16, iron);
    glow(u, y, 0.415, 0.27, 0.27, 0.02, 0xffdf9c, 0.5);
    put(u + 0.04, y + 0.05, 0.43, 0.035, 0.15, 0.02, 0x8f2f1f);
    ring(put, u, y - 0.72, 0.42, 0.17, 0.085, 0.07, [0xa8412b]);
    put(u, y - 0.72, 0.38, 0.1, 0.1, 0.14, iron);
}

function moonPhases(put, y) {
    for (let p = -2; p <= 2; p++) for (let r = -2; r <= 2; r++) {
        const half = Math.abs(r) === 2 ? 1 : 2;
        // Waxing on the left, full above the door, waning on the right.
        const from = p > 0 ? -half : Math.min(half, -half - p * 2), to = p < 0 ? half : Math.max(-half, half - p * 2);
        put(p * 0.62, y + r * 0.072, 0.235, (half * 2 + 1) * 0.072, 0.072, 0.05, 0x2c4560);
        if (to >= from) put(p * 0.62 + (from + to) * 0.036, y + r * 0.072, 0.262, (to - from + 1) * 0.072, 0.072, 0.04, 0xe7c878);
    }
}

function cat(put, u, y, fur) {
    put(u, y + 0.11, 0.42, 0.3, 0.2, 0.15, fur);
    put(u + 0.16, y + 0.25, 0.42, 0.15, 0.15, 0.15, fur, 1.1);
    for (const s of [-1, 1]) put(u + 0.16 + s * 0.05, y + 0.345, 0.42, 0.04, 0.05, 0.05, fur);
    put(u - 0.17, y + 0.02, 0.5, 0.055, 0.25, 0.055, fur, 0.85);
    put(u + 0.16, y + 0.215, 0.5, 0.06, 0.04, 0.02, cream);
}

// Frost grows at the eaves in clusters, never as an even comb.
function icicles(put, rnd, f) {
    for (let u = -f.len / 2 - 0.4; u < f.len / 2 + 0.4; u += 0.17 + rnd() * 0.5) {
        const len = 0.12 + Math.pow(rnd(), 2.2) * 0.62, y = f.h - 0.06;
        put(u, y - len * 0.3, 0.5, 0.085, len * 0.6, 0.085, 0xc4dcea, 1.1);
        put(u, y - len * 0.78, 0.5, 0.045, len * 0.45, 0.045, 0xd8ecf7, 1.15);
    }
    for (const b of f.bays) {
        if (b.poster || b.hit) continue;
        const low = b.y - b.half + 0.07;
        put(b.u, low + 0.035, 0.38, 1.5, 0.08, 0.27, 0xeaf0f6);
        put(b.u + 0.3, low + 0.085, 0.36, 0.66, 0.06, 0.2, 0xf3f6ff);
    }
}

const towns = [
    // Harbour: lamps and signal flags, lobster pots, oars and life rings.
    { spans: ['bulbs', 'signals'], wire: 'bulbs', wall(f, put, glow, rnd, hang) {
        hang(1.3, 2.5, 1.3, u => pot(put, u - 0.15, 1.85));
        hang(0.1, 2.5, 0.6, u => oars(put, u));
        hang(1.2, 2.3, 0.95, u => {
            ring(put, u, 1.75, 0.27, 0.34, 0.17, 0.12, [0xd24f35, 0xeee3c8]);
            put(u, 2.17, 0.25, 0.05, 0.2, 0.06, rope);
        });
        if (f.i % 3 === 1) hang(0, 3.1, 0.9, u => climber(put, rnd, u, 0.9, 2.9, [0x3c5a38, 0x4f6f3f, 0x31493a]));
    } },
    // Salt town: pennants, woven carpets, dried peppers, bougainvillea.
    { spans: ['pennants'], carpets: [[0xa9432c, 0xe2b65a, 0xf0dfb6], [0x2f6a73, 0xd9a552, 0xf0dfb6], [0x8c2f4a, 0xe0b46a, 0xefe1bf]],
        wall(f, put, glow, rnd, hang) {
            if ((f.i + f.axis) % 2 === 0) hang(0, 3.2, 1, u => climber(put, rnd, u, 1.15, Math.min(f.h - 0.8, 4.4),
                [0x5c7a3f, 0x47643a, 0x6f8a49], [0xc23a78, 0xd9528f, 0xa82c68]), 0.5);
            hang(1.4, 2.6, 0.34, u => strand(put, rnd, u, 2.46, [0xb0281c, 0xc93f22, 0x8f1f1a]));
            hang(1.4, 2.6, 0.34, u => strand(put, rnd, u, 2.4, [0xe4cf9a, 0xd8bd80, 0xefe0b9]));
        } },
    // Observatory: paper lanterns, moon phases, carpets and jasmine.
    { spans: ['lanterns', 'pennants'], wire: 'lanterns', carpets: [[0x31476e, 0xd2a452, 0xefe0bd], [0x7a3550, 0xd9a552, 0xf0dfb6]],
        wall(f, put, glow, rnd, hang) {
            if (!f.balcony && f.h > 5.5 && f.axis === 0) moonPhases(put, 3.62);
            if ((f.i + f.axis) % 2) hang(0, 3.2, 1, u => climber(put, rnd, u, 1.1, Math.min(f.h - 0.8, 4.8),
                [0x4c6b3c, 0x5f7d45, 0x3c5735], [0xf1dfe2, 0xe3a3b4, 0xd9809b]), 0.5);
            hang(1.4, 2.6, 0.34, u => strand(put, rnd, u, 2.45, [0xd99a3a, 0xc97f2c, 0xe7b75c]));
        } },
    // Rain valley: umbrellas, hops, ivy, milk cans and firewood.
    { spans: ['umbrellas', 'hops'], wire: 'umbrellas', wall(f, put, glow, rnd, hang) {
        if ((f.i + f.axis) % 2 === 0) hang(0, 3.2, 1.05, u => climber(put, rnd, u, 1.5, Math.min(f.h - 0.7, 5.6),
            [0x3a5c33, 0x4a7040, 0x2f4b31, 0x5f7a3c], f.i % 3 === 0 ? [0xa84a2b, 0xc06a33] : null), 0.7);
        hang(0, 0.7, 0.72, u => cans(put, u));
        hang(0, 1.1, 1.3, u => woodpile(put, rnd, u, 1.05, false));
    } },
    // Foundry: pipe bridges, glowing vents and pressure gauges.
    { spans: ['pipes', 'bulbs'], wire: 'bulbs', wall(f, put, glow, rnd, hang) {
        hang(0, 1.15, 1.3, u => vent(put, glow, u));
        hang(0.9, 2.6, 0.62, u => gauge(put, glow, u, 2.1));
    } },
    // Snow towns: fir garlands, skis, sleds, firewood and ice at the eaves.
    { spans: ['firs'], wire: 'firs', wall: snowed },
    { spans: ['firs'], wire: 'firs', wall: snowed },
];

function snowed(f, put, glow, rnd, hang) {
    icicles(put, rnd, f);
    hang(0, 1.1, 1.3, u => woodpile(put, rnd, u, 1.05, true));
    hang(0, 2.1, 0.66, u => skis(put, u, [0xa63a2a, 0x2f6a73, 0xc98f3a][f.i % 3]));
    hang(0, 1.45, 0.62, u => sled(put, u));
}

// Hung between two facing fronts. A point runs from wall to wall.
function festoon(kind, put, glow, rnd, steps, at) {
    const cord = kind === 'pipes' ? null : kind === 'hops' ? 0x50652f : kind === 'firs' ? 0x2f4a35 : iron;
    const line = (i, drop, a, b, c, color, shade, lit) => (lit ? glow : put)(...at(i), drop, a, b, c, color, shade);
    for (let i = 0; i < steps; i++) {
        if (cord) line(i, 0, 0, 0.055, 0.055, cord);
        switch (kind) {
            case 'bulbs':
                if (i % 4 !== 2) break;
                line(i, 0.09, 0.07, 0.13, 0.07, 0x23292b);
                line(i, 0.21, 0.13, 0.15, 0.13, i % 12 === 2 ? 0xffb25a : 0xffd48a, 0.9, true);
                break;
            case 'signals': {
                if (i % 2) break;
                const [a, b] = [[0xc23b2c, 0xefe3c6], [0x2c5f8c, 0xefe3c6], [0xe3b53f, 0x2c5f8c], [0xefe3c6, 0xc23b2c]][(i / 2) % 4];
                line(i, 0.13, 0.4, 0.13, 0.04, a);
                line(i, 0.26, 0.4, 0.13, 0.04, b);
                line(i, 0.37, 0.4, 0.09, 0.04, a);
                break;
            }
            case 'pennants': {
                if (i % 2) break;
                const tint = [0xbf4a2e, 0xe3ae45, 0x2f7478, 0xefdfba][(i / 2) % 4];
                for (let r = 0; r < 4; r++) line(i, 0.06 + r * 0.095, 0.38 - r * 0.1, 0.095, 0.035, tint, 1 - r * 0.04);
                break;
            }
            case 'lanterns': {
                if (i % 6 !== 3) break;
                const blue = i % 12 === 3;
                line(i, 0.14, 0.035, 0.24, 0.035, iron);
                line(i, 0.27, 0.2, 0.05, 0.2, brass);
                line(i, 0.43, 0.28, 0.28, 0.28, blue ? 0x86b6e6 : 0xffc069, blue ? 0.42 : 0.6, true);
                line(i, 0.595, 0.2, 0.05, 0.2, brass);
                line(i, 0.68, 0.05, 0.13, 0.05, blue ? 0xd9a552 : 0xb0452c);
                break;
            }
            case 'hops':
                for (let k = 0; k < 2; k++) line(i, 0.04 + rnd() * 0.26, 0.15 + rnd() * 0.17, 0.12 + rnd() * 0.1, 0.14 + rnd() * 0.16,
                    rnd() < 0.35 ? 0xa9b45c : rnd() < 0.5 ? 0x5d7c3b : 0x48663a, 0.8 + rnd() * 0.4);
                break;
            case 'firs':
                line(i, 0.07, 0.27, 0.19 + rnd() * 0.07, 0.19 + rnd() * 0.07, i % 2 ? 0x38573f : 0x2c4634, 0.85 + rnd() * 0.3);
                if (i % 2 === 0) line(i, -0.05, 0.25, 0.05, 0.15, 0xeaf0f6);
                if (i % 5 === 2) line(i, 0.235, 0.1, 0.12, 0.1, 0xffc878, 0.85, true);
                else if (i % 5 === 4) line(i, 0.2, 0.12, 0.12, 0.12, 0xb5332a);
                break;
            case 'umbrellas': {
                if (i % 5 !== 2) break;
                const n = Math.floor(i / 5), tint = [0xc4452f, 0xe0a93c, 0x2f7f86, 0xd8cfae, 0x6f4d86][n % 5];
                line(i, 0.16 + (n % 2) * 0.06, 0.04, 0.3 + (n % 2) * 0.12, 0.04, iron);
                for (let r = 0; r < 4; r++)
                    line(i, 0.3 + (n % 2) * 0.12 + r * 0.075, 0.24 + r * 0.24, 0.08, 0.24 + r * 0.24, tint, 1.08 - r * 0.07);
                line(i, 0.84 + (n % 2) * 0.12, 0.045, 0.56, 0.045, timber);
                break;
            }
            case 'pipes':
                line(i, 0, 0, 0.3, 0.3, 0x7a4a36);
                line(i, 0.34, 0, 0.17, 0.17, 0x55656a);
                if (i % 6 === 3) {
                    line(i, 0.12, 0.13, 0.68, 0.46, iron);
                    line(i, -0.26, 0.13, 0.12, 0.13, brass);
                }
                if (i % 12 === 9) line(i, 0.53, 0.16, 0.18, 0.16, 0xff9a4a, 0.8, true);
                break;
        }
    }
}

// Pairs of fronts across a lane, widest variety first. Keep clear of roofs
// with a crossing, of ladders, of landmarks and of the gate.
function lanes(w, fronts) {
    const { blocks, landmark, gate } = w.site, found = [];
    for (const f of fronts) {
        if (f.side < 0 || f.scarred) continue;
        const [x, z, wid, dep, h] = blocks[f.i];
        for (const g of fronts) {
            if (g.axis !== f.axis || g.side > 0 || g.scarred || g.i === f.i) continue;
            const [u, v, a, b, k] = blocks[g.i];
            const from = f.axis ? x + wid / 2 : z + dep / 2, to = f.axis ? u - a / 2 : v - b / 2;
            const lo = f.axis ? Math.max(z - dep / 2, v - b / 2) : Math.max(x - wid / 2, u - a / 2);
            const hi = f.axis ? Math.min(z + dep / 2, v + b / 2) : Math.min(x + wid / 2, u + a / 2);
            const gap = to - from, top = Math.min(h, k) - 0.64;
            if (gap < 2.6 || gap > 17 || hi - lo < 1.7 || top < 4.1) continue;
            const mid = (from + to) / 2;
            // Another building in between would be run through.
            if (blocks.some(([p, q, r, s], i) => i !== f.i && i !== g.i && (f.axis
                ? Math.abs(p - mid) < (r + gap) / 2 && q + s / 2 > lo && q - s / 2 < hi
                : Math.abs(q - mid) < (s + gap) / 2 && p + r / 2 > lo && p - r / 2 < hi))) continue;
            for (const t of hi - lo > 7 ? [0.24, 0.76] : [0.5]) found.push({ f, g, from, to, top, c: lo + 0.7 + (hi - lo - 1.4) * t });
        }
    }
    const kept = [];
    for (const s of found.sort((a, b) => (a.to - a.from) - (b.to - b.from))) {
        const at = t => s.f.axis ? [s.from + (s.to - s.from) * t, s.c] : [s.c, s.from + (s.to - s.from) * t];
        const sag = 0.28 + (s.to - s.from) * 0.05;
        const blocked = [0, 0.25, 0.5, 0.75, 1].some(t => {
            const [x, z] = at(t);
            return Math.hypot(x - landmark[0], z - landmark[1]) < 6 || Math.hypot(x - gate[0], z - gate[1]) < 6 ||
                w.ladders.some(l => Math.hypot(x - l.x, z - l.z) < 2) ||
                w.decks.some(d => [d.walkway, d.stairs].some(b => b && Math.abs(x - b.x) < b.w / 2 + 1.6 && Math.abs(z - b.z) < b.d / 2 + 1.6)) ||
                kept.some(k => k.near(x, z));
        });
        if (blocked || s.top - sag < 3.5) continue;
        s.at = at;
        s.sag = sag;
        s.near = (x, z) => [0, 0.5, 1].some(t => { const [a, b] = at(t); return Math.hypot(a - x, b - z) < 5; });
        kept.push(s);
        if (kept.length === 7) break;
    }
    return kept;
}

function rowingBoat(B, x, z, paint) {
    for (let i = -6; i <= 6; i++) {
        const t = Math.abs(i) / 6, half = 0.7 * Math.sqrt(1.04 - t * t * (i < 0 ? 0.86 : 1)), u = x + i * 0.31, lift = t * t * 0.17;
        B(u, -0.5 + lift, z, 0.32, 0.16, half * 1.7, 0x5a3d29);
        for (const s of [-1, 1]) {
            B(u, -0.28 + lift, z + s * half, 0.32, 0.36, 0.1, paint, 0.92 + (i % 2 ? 0.08 : 0));
            B(u, -0.08 + lift, z + s * (half + 0.02), 0.33, 0.07, 0.15, cream);
        }
    }
    for (const k of [-0.9, 0.25, 1.1]) B(x + k, -0.17, z, 0.27, 0.06, 1.2, 0xa4754d);
    for (const s of [-1, 1]) {
        B(x + 0.1, -0.02, z + s * 0.3, 2.5, 0.055, 0.06, 0xb18457);
        B(x + 1.5, -0.02, z + s * 0.3, 0.5, 0.05, 0.17, 0xb18457);
    }
}

function waterfront(w, B, glow, rnd) {
    const edge = w.site.water, index = w.index;
    // Cast heads and feet turn the bare posts of the quay into bollards.
    for (let k = -58; k <= 58; k += 4) {
        B(k, 1.02, edge, 0.52, 0.13, 0.52, 0x2b3437);
        B(k, 0.35, edge, 0.56, 0.1, 0.56, 0x2b3437);
        const n = (k + 58) / 4;
        if (n % 3 === 1) {
            for (let i = 0; i < 12; i++) {
                const a = i * Math.PI / 6;
                B(k + 2 + Math.cos(a) * 0.36, -0.12 + Math.sin(a) * 0.36, edge + 0.6, 0.2, 0.2, 0.2, 0x1e2224, 0.85 + (i % 2) * 0.3);
            }
            for (const s of [-1, 1]) B(k + 2 + s * 0.16, 0.3, edge + 0.54, 0.05, 0.22, 0.1, rope);
        } else if (n % 3 === 2) for (let i = 0; i < 14; i++) {
            const a = i * 0.79, r = i < 8 ? 0.34 : 0.2;
            B(k + 1.1 + Math.cos(a) * r, 0.345 + (i < 8 ? 0 : 0.05), edge + Math.sin(a) * r * 0.9, 0.17, 0.09, 0.17, 0xa98d5f, 0.85 + rnd() * 0.3);
        }
    }
    const moor = (x, z, k) => {
        for (let i = 0; i < 10; i++) {
            const t = (i + 0.5) / 10;
            B(k + (x - k) * t, 0.86 - 0.9 * t - 0.42 * t * (1 - t) * 2, edge + 0.25 + (z - edge - 0.25) * t,
                Math.abs(x - k) / 10 + 0.05, 0.1, Math.abs(z - edge) / 10 + 0.05, rope);
        }
    };
    if (index === 1) {
        // The basin is drained later on. Everything here stands on the bed.
        for (let i = 0; i < 11; i++) {
            const x = -50 + i * 10 + rnd() * 3, z = edge + 1.9 + rnd() * 1.6, h = 3.6 + rnd() * 0.9;
            B(x, h / 2 - 2.8, z, 0.24, h, 0.24, timber, 0.8 + rnd() * 0.4);
            B(x, h - 2.86, z, 0.3, 0.13, 0.3, 0xefe2cd);
            B(x, -0.72, z, 0.36, 0.5, 0.36, 0xf3e9da, 0.95);
            B(x + 0.05, -1.25, z, 0.31, 0.62, 0.31, 0xe2d3bf);
        }
        for (const [x, z, paint] of [[-43, 12, 0xb85a38], [-20, 15, 0xe8d7ae], [46, 11, 0xc98f3a]]) dhow(B, x, edge + z, paint);
        return;
    }
    const paints = index ? [0x3f6a4a, 0x8f5a34] : [0x2f6f86, 0xa63f2d, 0x3f6a4a, 0xc0913e];
    for (let i = 0; i < paints.length; i++) {
        const k = [-38, -10, 18, 46][i] + (index ? 4 : 0), x = k + 2.6, z = edge + 2.1 + rnd() * 0.5;
        rowingBoat(B, x, z, paints[i]);
        moor(x - 1.8, z, k);
    }
    for (let i = 0; i < (index ? 3 : 6); i++) {
        const x = -50 + i * (index ? 38 : 19) + rnd() * 7, z = edge + 6 + rnd() * 2.6, red = i % 2;
        B(x, -0.34, z, 0.86, 0.5, 0.86, red ? 0xb23a2a : 0x2f6f5a);
        B(x, 0.16, z, 0.56, 0.52, 0.56, red ? 0xc24a35 : 0x3b8068);
        B(x, 0.52, z, 0.3, 0.2, 0.3, cream);
        B(x, 0.78, z, 0.07, 0.34, 0.07, iron);
        glow(x, 1.02, z, 0.2, 0.2, 0.2, red ? 0xff5a3c : 0x62f0b0, 0.8);
    }
    if (index !== 3) return;
    for (let i = 0; i < 13; i++) {
        const x = -56 + i * 9 + rnd() * 4, z = edge + 1 + rnd() * 0.8;
        for (let j = 0; j < 11; j++) {
            const h = 0.9 + rnd() * 0.9, u = x + (rnd() - 0.5) * 1.3, v = z + (rnd() - 0.5) * 0.7;
            B(u, h / 2 - 0.62, v, 0.055, h, 0.055, j % 3 ? 0x62803f : 0x87964c, 0.8 + rnd() * 0.4);
            if (j % 4 === 0) B(u, h - 0.6, v, 0.1, 0.24, 0.1, 0x6a4426);
        }
        for (let j = 0; j < 5; j++) {
            const u = x + 2.4 + (rnd() - 0.5) * 3, v = edge + 1.6 + rnd() * 2.8, s = 0.34 + rnd() * 0.25;
            B(u, -0.45, v, s, 0.07, s, j % 2 ? 0x4c7a45 : 0x3d6840);
            if (j === 1) B(u, -0.37, v, 0.17, 0.13, 0.17, 0xf0d8dc);
        }
    }
}

// Under sail beside the salt wharf. The keel reaches below the lowest tide.
function dhow(B, x, z, paint) {
    for (let i = -5; i <= 5; i++) {
        const t = Math.abs(i) / 5;
        B(x + i * 0.9, -0.9 + t * t * 0.35, z, 0.92, 2.6 + t * t * 0.7, 2.1 * Math.sqrt(1.08 - t * t), 0x6a4429);
        B(x + i * 0.9, 0.42 + t * t * 0.7, z, 0.94, 0.16, 2.2 * Math.sqrt(1.1 - t * t), paint);
    }
    B(x + 0.6, 4, z, 0.18, 7.4, 0.18, timber);
    for (let r = 0; r < 13; r++) {
        const wide = 5.6 * (1 - r / 13);
        B(x + 0.9 - wide / 2 + r * 0.2, 1.7 + r * 0.46, z + 0.16, wide, 0.47, 0.11, r % 4 === 3 ? paint : 0xf1e4c8);
    }
}

// Twelve sleepy houses across the harbour. Their windows are the far shore.
function farShore(B, glow, rnd) {
    for (let i = 0; i < 15; i++) {
        const x = i < 4 ? -60 + i * 6.4 : 5 + (i - 4) * 5.6, h = 2.6 + rnd() * 3.2, wide = 3.4 + rnd() * 1.6, z = 58.5 + rnd() * 2;
        B(x, h / 2 - 0.8, z, wide, h + 1.6, 4, [0x4c5560, 0x5b5351, 0x49505c][i % 3]);
        for (let r = 0; r < 4; r++) B(x, h + 0.2 + r * 0.42, z, wide + 0.5 - r * 1.05, 0.43, 4.4, 0x332f35);
        for (let k = 0; k < 4; k++) if (rnd() < 0.68)
            glow(x + (k % 2 ? 0.28 : -0.28) * wide, h * (k < 2 ? 0.32 : 0.74), z - 2.03, 0.5, 0.62, 0.04, k === 1 ? 0xffe0a0 : 0xffb863, 0.55 + rnd() * 0.35);
    }
    for (let i = 0; i < 9; i++) {
        const x = 8 + i * 6.2;
        B(x, 0.5, 55.6, 0.14, 2.4, 0.14, iron);
        glow(x, 1.75, 55.6, 0.24, 0.26, 0.24, 0xffcd84, 0.9);
    }
    B(32, -0.25, 55.8, 58, 0.5, 1.6, 0x4a4b4f);
}

// The long wires across the squares already sag between two roofs. Small
// round fittings suit any direction and share the fate of their wire.
function trimmed(kind, B, L, { length, at }) {
    const pitch = { bulbs: 1.15, lanterns: 2.3, umbrellas: 2.1, firs: 1.3 }[kind], count = Math.floor((length - 7) / pitch);
    for (let i = 0; i < count; i++) {
        const [x, y, z] = at(0.5 + (i - (count - 1) / 2) * pitch / length);
        if (kind === 'bulbs' || kind === 'firs') {
            B(x, y - 0.09, z, 0.08, 0.14, 0.08, kind === 'firs' ? 0x2f4a35 : 0x23292b);
            L(x, y - 0.22, z, 0.14, 0.16, 0.14, i % 3 ? 0xffd48a : 0xffb25a, 0.9);
        } else if (kind === 'lanterns') {
            B(x, y - 0.13, z, 0.04, 0.22, 0.04, iron);
            B(x, y - 0.26, z, 0.21, 0.05, 0.21, brass);
            L(x, y - 0.42, z, 0.29, 0.28, 0.29, i % 2 ? 0x86b6e6 : 0xffc069, i % 2 ? 0.42 : 0.6);
            B(x, y - 0.585, z, 0.21, 0.05, 0.21, brass);
        } else {
            const tint = [0xc4452f, 0xe0a93c, 0x2f7f86, 0xd8cfae, 0x6f4d86][i % 5], drop = 0.14 + (i % 2) * 0.13;
            B(x, y - drop / 2 - 0.06, z, 0.045, drop + 0.14, 0.045, iron);
            for (let r = 0; r < 4; r++) B(x, y - drop - 0.11 - r * 0.075, z, 0.24 + r * 0.24, 0.08, 0.24 + r * 0.24, tint, 1.08 - r * 0.07);
            B(x, y - drop - 0.66, z, 0.045, 0.56, 0.045, timber);
        }
    }
}

export function dressing(w, land, lit, fronts, lines) {
    const rnd = random(90210 + w.index * 77), town = towns[w.index];
    const B = (...v) => land.box(...v), L = (...v) => lit.box(...v);
    const clear = ([x, z]) => !w.ladders.some(l => Math.hypot(x - l.x, z - l.z) < 1.5) &&
        !w.decks.some(d => [d.walkway, d.stairs, ...d.supports].some(b =>
            b && Math.abs(x - b.x) < b.w / 2 + 0.9 && Math.abs(z - b.z) < b.d / 2 + 0.9));
    let cats = 2;
    for (const f of fronts) {
        if (f.scarred) continue;
        land.frame = lit.frame = w.frames[f.i];
        const { put, glow, at } = facade(w, land, lit, f);
        f.used = [];
        const hang = (bottom, top, width, draw, chance = 0.42) => {
            const free = gaps(f, bottom, top, width), roll = rnd(), pick = rnd(), slide = rnd();
            if (!free.length || roll > chance) return;
            const [a, b] = free[Math.floor(pick * free.length)], u = a + width / 2 + slide * (b - a - width);
            if (!clear(at(u))) return;
            f.used.push([u - width / 2, u + width / 2, bottom, top]);
            draw(u);
        };
        town.wall(f, put, glow, rnd, hang);
        for (const b of f.bays) {
            if (b.poster || b.hit || b.y < 3) continue;
            const roll = rnd(), low = b.y - b.half + 0.07;
            if (f.balcony && Math.abs(b.u) < 3.1) continue;
            // The enamel sign above the door stays readable.
            if (town.carpets && roll < 0.3 && (Math.abs(b.u) > 2 || low > 5)) carpet(put, rnd, b.u, low + 0.02, town.carpets[Math.floor(roll * 1000) % town.carpets.length]);
            else if (cats && roll > 0.86) cat(put, b.u - 0.2 + roll * 0.3, low + 0.01, [0x2a2522, 0xb8692f][--cats]);
        }
    }
    for (const [n, s] of lanes(w, fronts).entries()) {
        const { axis } = s.f, kind = town.spans[n % town.spans.length], span = s.to - s.from;
        // Anchor plates stay with their wall, the line goes with either end.
        for (const [f, end, sign] of [[s.f, s.from, 1], [s.g, s.to, -1]]) {
            land.frame = w.frames[f.i];
            const p = end + sign * 0.27, size = kind === 'pipes' ? 0.56 : 0.16;
            B(axis ? p : s.c, s.top, axis ? s.c : p, axis ? 0.16 : size, size, axis ? size : 0.16, iron);
        }
        land.frame = lit.frame = null;
        land.cable = lit.cable = [w.frames[s.f.i], w.frames[s.g.i]];
        const from = s.from + 0.24, length = span - 0.48, steps = Math.round(length * 4), run = length / steps;
        const sag = kind === 'pipes' ? 0 : s.sag;
        const draw = batch => (along, y, drop, a, b, c, color, shade = 1) => batch.box(axis ? along : s.c, y - drop, axis ? s.c : along,
            axis ? a || run + 0.02 : c, b, axis ? c : a || run + 0.02, color, shade);
        festoon(kind, draw(land), draw(lit), rnd, steps, i => {
            const t = (i + 0.5) / steps;
            return [from + length * t, s.top - 4 * sag * t * (1 - t)];
        });
        land.cable = lit.cable = null;
    }
    land.frame = lit.frame = null;
    if (town.wire) for (const line of lines) {
        land.cable = lit.cable = line.cable;
        trimmed(town.wire, B, L, line);
    }
    land.cable = lit.cable = null;
    if (w.site.water) {
        land.decor = true;
        waterfront(w, B, L, rnd);
        land.decor = false;
    }
    if (w.index === 0) farShore(B, L, rnd);
}
