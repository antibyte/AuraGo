// Both bores climb to the same saddle. The depot stays on the valley
// floor, including its demolition zone, gate and vehicle parking apron.
export const bores = [
    { z: -4, width: 10, height: 5.3 },
    { z: 13, width: 4, height: 3.2 },
];
export const west = -27, east = -7, crosscut = (west + east) / 2;
export const gateX = 36;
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
    return [
        [x, (north + z - 4.5) / 2, 1.6, z - 4.5 - north],
        [x, (south + z + 4.5) / 2, 1.6, south - z - 4.5],
        [back, (north + south) / 2, 1.6, south - north],
        ...[north, south].map(v => [(back + x) / 2, v, back - x + 1.6, 1.6]),
    ];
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
    for (const args of perimeter(site.gate)) walls.push(box(...args, 6.6, 'perimeter'));
    for (const [x, z] of vessels) {
        for (let i = -4; i <= 4; i++) {
            const width = Math.sqrt(1 - (i / 4.65) ** 2) * 5.2;
            tanks.push(box(x, z + i * 0.565, width, 0.565, 6.7, 'reservoir'));
        }
    }
    return { stone, walls, tanks, crags };
}
