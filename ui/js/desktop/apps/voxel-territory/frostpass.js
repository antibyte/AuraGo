// Both bores climb to the same saddle. The depot stays on the valley
// floor, including its demolition zone, gate and vehicle parking apron.
export const bores = [
    { z: -4, width: 10, height: 5.3 },
    { z: 13, width: 4, height: 3.2 },
];
export const west = -27, east = -7, crosscut = (west + east) / 2;
export const gateX = 36;
export const wicket = { x: gateX, z: 18, width: 2.4, height: 2.66 };
// The notch is north of both bores. No two walkable layers share a route cell.
export const saddle = { z: -20, half: 3.2, lip: 8, run: 16, tag: -201 };
export const rampart = {
    x: gateX + 0.8, z: -20.2, width: 2.2, run: 12, end: -1.35, height: 6,
    extension: 2.6, length: 5.5,
};
export const overlook = [gateX + 1.18, -4.35, Math.PI - 0.28, rampart.height];
export const vessels = [[51, 0], [51, 8]];
export const spur = { x: 13, z: 17, levels: 21, rise: 0.235 };
const halfCrest = 3, grade = 0.15, steps = 16;

// Keep the tracks in contact over the full wheelbase. Soldiers walk on the
// individual 15 cm courses, the rigid chassis bridges several at once.
export function roadHeight(x) {
    return Math.max(0, Math.min(steps, steps + halfCrest - Math.abs(x - east))) * grade;
}

export function treadHeight(x) {
    return Math.round(roadHeight(x) / grade) * grade;
}

// Inset the broken corners along with each contour. Each course has a
// continuous walkable lip and a level, unobstructed centre at the top.
export function contour(level) {
    const r = (spur.levels - level) * 0.5;
    const w = 3.1 + r, d = 2.6 + r;
    const bevel = 0.65 + r * 0.31;
    const x = spur.x - 0.36 * Math.sin(r * 0.31);
    const z = spur.z + 0.28 * Math.sin(r * 0.4);
    const slices = [[x, z, w * 2, (d - bevel) * 2]];
    for (const sign of [-1, 1]) {
        slices.push([x, z + sign * (d - bevel * 0.75), 2 * w - bevel * 0.72, bevel / 2]);
        slices.push([x, z + sign * (d - bevel * 0.25), 2 * w - bevel * 1.8, bevel / 2]);
    }
    return slices;
}

export function snowSlopes(box, slopes) {
    for (let i = 1; i <= steps; i++) {
        const width = 2 * (halfCrest + steps - i + 0.5);
        const b = box(east, 3.5, width, 27 + (steps - i) * 1.1, grade * i, 'hill');
        b.course = grade;
        slopes.push(b);
    }
    for (let i = 1; i <= spur.levels; i++) {
        for (const row of contour(i)) {
            const b = box(...row, i * spur.rise, 'hill');
            b.course = spur.rise;
            slopes.push(b);
        }
    }
}

export function perimeter([x, z]) {
    const back = 57.5, north = -21, south = 25;
    const near = wicket.z - wicket.width / 2, far = wicket.z + wicket.width / 2;
    return [
        [x, (north - 7) / 2, 1.6, -7 - north],
        // A low firing embrasure directly in front of the heavy gun.
        [x, -4.5, 1.6, 5, 6.35],
        [x, (-2 + z - 4.5) / 2, 1.6, z - 4.5 + 2],
        [x, (near + z + 4.5) / 2, 1.6, near - z - 4.5],
        [x, (south + far) / 2, 1.6, south - far],
        [back, (north + south) / 2, 1.6, south - north],
        ...[north, south].map(v => [(back + x) / 2, v, back - x + 1.6, 1.6]),
    ];
}

function highRoutes(box) {
    const { z, lip, half, run, tag } = saddle;
    const lift = { x: west - 1.04, z, side: -1, wall: west, exitX: west + 0.94, levels: [lip], tag };
    const trail = [], banks = [], stairs = [], rails = [];
    // Steps are solid all the way down. The retaining walls and cliff use
    // their normal material for shots, plus the same step rule as snow.
    function tread(list, x, z, w, d, h, kind) {
        const b = box(x, z, w, d, h, kind);
        b.tread = true;
        list.push(b);
    }
    // Level return grips, ten shallow courses to the crest, then a long
    // descent cut into the east face. Keep the centre line open both ways.
    for (let i = 0; i < 40; i++) {
        const rise = Math.max(0, Math.min(10, i - 3, 36 - i));
        tread(trail, west + 0.25 + i / 2, z, 0.5, 2 * half, lip + rise * 0.22, 'rock');
    }
    // Extend the lip by one course so boots can step up before the body
    // reaches the vertical end of the underlying eight-metre cliff.
    for (let i = 0; i < 32; i++) {
        const t = (i + 0.5) / 32;
        tread(trail, east + run * t, z, run / 32, 3.2 + 0.42 * Math.cos(t * 9),
            lip * (1 - i / 32), 'rock');
    }
    for (const sign of [-1, 1]) for (let i = 0; i < 10; i++) {
        const mid = trail[4 * i + 2], depth = 1.29 + sign * Math.sin(i * 0.77) * 0.53;
        banks.push(box(west + 1 + 2 * i, z + sign * (half - depth / 2), 2, depth,
            mid.h + 1.8 + 0.83 * Math.sin(i * 1.72 + sign) + 0.9 * Math.sin(i * 0.35), 'rock'));
    }
    // The depot stair turns at the north-west corner into a continuous
    // firing gallery. Its front ends before the gate and stays inside it.
    const r = rampart, corner = r.x + r.width;
    for (let i = 0; i < 24; i++) {
        const x = corner + (23.5 - i) * r.run / 24;
        tread(stairs, x, r.z + r.width / 2, r.run / 24, r.width, (i + 1) * r.height / 24, 'perimeter');
        box(x, r.z + r.width - 0.08, r.run / 24, 0.1, 0.09, 'perimeter', stairs[i].h + 0.775);
    }
    tread(stairs, r.x + r.width / 2, (r.z + r.end) / 2, r.width, r.end - r.z, r.height, 'perimeter');
    // Cantilever the lookout over the drum stack. The original ground
    // route underneath stays open and belongs to the lower navigation layer.
    const start = r.end - r.length, edge = corner + r.extension;
    const balcony = box(corner + r.extension / 2, r.end - r.length / 2,
        r.extension, r.length, 0.3, 'perimeter', r.height - 0.3);
    rails.push(box(corner - 0.08, (r.z + r.width + start) / 2, 0.16, start - r.z - r.width,
        0.85, 'perimeter', r.height));
    rails.push(box(balcony.x, start + 0.08, balcony.w, 0.16, 0.85, 'perimeter', r.height));
    rails.push(box(edge - 0.08, balcony.z, 0.16, balcony.d, 0.85, 'perimeter', r.height));
    rails.push(box((r.x + edge) / 2, r.end - 0.08, edge - r.x, 0.16, 0.85, 'perimeter', r.height));
    return { lift, trail, banks, stairs, rails, balcony };
}

export function passPlan(site, box) {
    const stone = [], walls = [], tanks = [], crags = [];
    function vault(from, to, z, width, clearance) {
        for (let x = from; x <= to; x++) {
            const roof = clearance + treadHeight(x);
            const edge = x === from || x === to;
            stone.push(box(edge ? x + Math.sign(crosscut - x) * 0.25 : x, z, edge ? 0.5 : 1,
                width, 8 - roof, 'rock', roof));
        }
    }
    let start = -41;
    for (const bore of [...bores, { z: 41, width: 0 }]) {
        const edge = bore.z - bore.width / 2;
        // A crosscut between the two bores lets infantry switch sides.
        const spans = start === 1 ? [[west, crosscut - 2], [crosscut + 2, east]] : [[west, east]];
        for (const [a, b] of spans)
            stone.push(box((a + b) / 2, (start + edge) / 2, b - a, edge - start, 8, 'rock'));
        if (!bore.width) break;
        vault(west, east, bore.z, bore.width, bore.height);
        start = edge + bore.width;
    }
    vault(crosscut - 2, crosscut + 2, 6, 10, 3.2);
    // Bedrock pokes through the snow beside the firing positions. It does
    // not lose its footing if a blast strips the surrounding snow.
    for (const [x, z, w, d, h] of [
        [10.5, 17.6, 1.1, 1.35, 5.79], [11.3, 18, 0.65, 0.83, 5.44],
        [15.2, 18.5, 1.46, 0.84, 5.56], [15.9, 17.9, 0.64, 0.68, 5.28],
        [8.6, 10.1, 1.65, 0.91, 3.46], [9.6, 10, 0.61, 0.85, 3.15],
        [21, 21.3, 1.12, 1.74, 3.48], [21.8, 21.6, 0.75, 1.14, 2.95],
    ]) crags.push(box(x, z, w, d, h, 'rock'));
    for (const [x, z, width, depth, h = 6.6] of perimeter(site.gate))
        walls.push(box(x, z, width, depth, h, 'perimeter'));
    const door = box(wicket.x, wicket.z, 0.27, wicket.width, wicket.height, 'shutter');
    box(wicket.x, wicket.z, 1.6, wicket.width, 6.6 - wicket.height, 'perimeter', wicket.height);
    door.travel = door.near = door.close = door.direction = door.closeAt = 0;
    for (const [x, z] of vessels) {
        for (let i = -4; i <= 4; i++) {
            const width = Math.sqrt(1 - (i / 4.65) ** 2) * 5.2;
            tanks.push(box(x, z + i * 0.565, width, 0.565, 6.7, 'reservoir'));
        }
    }
    return { stone, walls, tanks, crags, door, ...highRoutes(box) };
}
