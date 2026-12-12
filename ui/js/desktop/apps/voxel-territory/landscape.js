// The same boxes define walkable floors, solid walls, sight lines and the visible masonry.
const designs = [
    {
        homes: [2, 10],
        towers: [
            [-3, -6],
            [19, -10],
        ],
        hills: [
            [-1, 21],
            [17, -29],
            [37, 22],
        ],
    },
    {
        homes: [2, 8],
        towers: [
            [-3, 0],
            [17, 0],
        ],
        hills: [
            [5, 26],
            [27, -27],
            [-29, -19],
        ],
    },
    {
        homes: [2, 9],
        towers: [
            [-19, -2],
            [6, 1],
        ],
        hills: [
            [21, 31],
            [31, -26],
            [-28, -29],
        ],
    },
    {
        homes: [3, 8],
        towers: [
            [-3, -12],
            [16, -12],
        ],
        hills: [
            [-24, 23],
            [24, -30],
            [-15, -31],
        ],
    },
    {
        homes: [2, 9],
        towers: [
            [-3, -27],
            [26, 14],
        ],
        hills: [
            [-5, 30],
            [44, -20],
            [-14, -31],
        ],
    },
    {
        homes: [3, 8],
        towers: [
            [-16, 1],
            [11, 0],
        ],
        hills: [
            [-5, 30],
            [15, -31],
            [-28, -31],
        ],
    },
];

export const terrainFor = (index) => designs[index];
export const storey = 3.2;
export const towerHeight = 8.4;

export function landscape(index, site, box) {
    const { homes, towers, hills } = designs[index];
    const access = [],
        structures = [],
        slopes = [];
    const slab = (x, z, w, d, y) => box(x, z, w, d, 0.18, 'landing', y - 0.18);
    // Keep an actual stairwell clear through each slab. A continuous ladder lets
    // the player step off at any storey and return by the same opening.
    const build = (x, z, w, d, tower) => {
        const lift = {
            x: x + w / 2 - 1.09,
            z: z + d / 2 - 1.09,
            levels: tower ? [towerHeight] : [storey, storey * 2, storey * 3],
            tower,
        };
        const levels = lift.levels;
        access.push(lift);
        const structure = { x, z, w, d, tower, lift, levels, parts: [] };
        structures.push(structure);
        for (const y of levels) {
            slab(x - 0.98, z, w - 1.96, d, y);
            slab(x + w / 2 - 0.98, z - 0.98, 1.96, d - 1.96, y);
        }
        if (!tower) slab(x, z, w, d, storey * 4);
        const block = (...v) => {
            const b = box(...v);
            structure.parts.push(b);
        };
        if (tower) {
            for (const i of [-1, 1])
                for (const j of [-1, 1]) block(x + i * 1.94, z + j * 1.94, 0.26, 0.26, towerHeight, 'pillar');
        }
        for (const axis of [0, 1])
            for (const side of [-1, 1]) {
                const length = axis ? d : w,
                    thick = tower ? 0.19 : 0.42;
                const face = (u, y, l, h, kind = 'upperWall') =>
                    block(
                        x + (axis ? (side * w) / 2 : u),
                        z + (axis ? u : (side * d) / 2),
                        axis ? thick : l,
                        axis ? l : thick,
                        h,
                        kind,
                        y,
                    );
                if (tower) {
                    face(0, towerHeight, length, 0.71, 'rail');
                    continue;
                }
                // The ground floor keeps the old three-metre passage. Some side
                // panels break away completely, leaving the supporting lintel.
                for (const sign of [-1, 1]) {
                    face(
                        (sign * (length + 3)) / 4,
                        0,
                        (length - 3) / 2,
                        2.65,
                        axis && sign < 0 ? 'panel' : 'lowerWall',
                    );
                }
                face(0, 2.65, length, storey - 2.65);
                for (const base of levels) {
                    face(0, base, length, 0.91, 'sill');
                    face(0, base + 2.49, length, storey - 2.49);
                    const opening = length * 0.32;
                    const post = (length - 2 * opening) / 3;
                    for (const sign of [-1, 0, 1]) face(sign * (post + opening), base + 0.91, post, 1.58);
                }
            }
    };
    for (const i of homes) build(...site.blocks[i].slice(0, 4), false);
    for (const [x, z] of towers) build(x, z, 4.2, 4.2, true);
    for (const [x, z] of hills) {
        for (let i = 0; i < 10; i++) {
            const size = 10.72 - 0.93 * i;
            slopes.push(box(x + 0.42 * Math.sin(i * 0.25), z - 0.03 * i, size, size * 0.94, 0.235 * (i + 1), 'hill'));
        }
    }
    return { homes, access, structures, slopes };
}

export function terrace(w, x, z, y, groundOnly = false) {
    const tiles = w.bins[(Math.round(z) + 40) * 121 + Math.round(x) + 60];
    let best = 0;
    if (!tiles) return 0;
    for (const b of tiles) {
        if (b.kind !== 'hill' && (groundOnly || b.kind !== 'landing')) continue;
        if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue;
        if (b.kind === 'hill' || y >= b.y + b.h - 0.15) best = Math.max(best, b.y + b.h);
    }
    return best;
}

export function climbAccess(w, a, climb, dt) {
    if (!climb) {
        a.landingDelay = 0;
        return false;
    }
    if (a.human && a.landingDelay > 0 && a.lastClimb === climb) {
        a.landingDelay -= dt;
        return true;
    }
    const ladder = w.access.find(
        (l) =>
            Math.abs(a.x - l.x) < 1.36 &&
            Math.abs(a.z - l.z) < 0.88 &&
            (climb > 0 ? a.y < l.levels.at(-1) - 0.001 : a.y > 0.001),
    );
    if (!ladder) return false;
    const next =
        climb > 0 ? ladder.levels.find((y) => y > a.y + 0.001) : ladder.levels.findLast((y) => y < a.y - 0.001) || 0;
    a.vy = 0;
    a.y += Math.sign(climb) * Math.min(Math.abs(a.y - next), dt * 3.8);
    a.z = ladder.z;
    a.x = ladder.x;
    if (Math.abs(a.y - next) < 0.001) {
        a.y = next;
        a.x -= 1.29;
        a.landingDelay = 0.48;
        a.lastClimb = climb;
    }
    return true;
}

export function syncBreaks(world, ids) {
    if (!ids || (ids.length === world.broken.length && ids.every((id, i) => world.broken[i] === id))) return;
    world.broken = ids.slice();
    for (const b of world.fragile) b.gone = ids.includes(b.id);
}
