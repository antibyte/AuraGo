// The mountain runs across the entire playable valley. Its two openings
// share street elevation, so ordinary navigation can use both bores.
export const bores = [
    { z: -4, width: 10, height: 5.3 },
    { z: 13, width: 4, height: 3.2 },
];
export const west = -16, east = 4;
export const vessels = [[46, 0], [46, 8]];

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
    const stone = [], walls = [], tanks = [];
    let start = -41;
    for (const bore of [...bores, { z: 41, width: 0 }]) {
        const edge = bore.z - bore.width / 2;
        // A crosscut between the two bores lets infantry switch sides.
        const spans = start === 1 ? [[west, -8], [-4, east]] : [[west, east]];
        for (const [a, b] of spans)
            stone.push(box((a + b) / 2, (start + edge) / 2, b - a, edge - start, 8, 'rock'));
        if (!bore.width) break;
        stone.push(box((west + east) / 2, bore.z, east - west, bore.width, 8 - bore.height, 'rock', bore.height));
        start = edge + bore.width;
    }
    stone.push(box(-6, 6, 4, 10, 4.8, 'rock', 3.2));
    for (const args of perimeter(site.gate)) walls.push(box(...args, 6.6, 'perimeter'));
    for (const [x, z] of vessels) {
        for (let i = -4; i <= 4; i++) {
            const width = Math.sqrt(1 - (i / 4.65) ** 2) * 5.2;
            tanks.push(box(x, z + i * 0.565, width, 0.565, 6.7, 'reservoir'));
        }
    }
    return { stone, walls, tanks };
}
