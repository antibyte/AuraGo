import { subtract } from './erosion.js';

// Both the street plan and the lower floor use metres. Each path is the
// centreline of a three-metre barrel vault, widened locally into chambers.
export const bed = -4.8;
export const vaultBottom = -0.916;
// Inward normal, sacrificial depth and the reach of detailing into the aisle.
// Leave solid rock behind each lining, including where two outside corners meet.
function line(body, axis, sign, depth, trim) {
    body.lining = { axis, sign, depth, trim };
    return body;
}
const port = (x, z, side, well) => ({ x, z, side, well, half: well ? 1.5 : 4 });
const crypt = {
    ports: [port(-27, -5, -1, true), port(26, -11, 1, true)],
    paths: [
        [
            [-27, -5],
            [-21, -5],
            [-21, -11],
            [-8, -11],
            [-8, -16],
            [3, -16],
            [3, -11],
            [26, -11],
        ],
        [
            [-16, -11],
            [-16, -6],
        ],
        [
            [10, -11],
            [10, -16],
        ],
    ],
    chambers: [
        [-16, -11, 3],
        [3, -16, 2],
        [15, -11, 2],
    ],
    via: { x: -3, z: -16, y: bed },
};
const works = {
    ports: [port(-35, -11, -1, false), port(35, 17, 1, false)],
    paths: [
        [
            [-39, -11],
            [-24, -11],
            [-24, -4],
            [-14, -4],
            [-14, 5],
            [-4, 5],
            [-4, -3],
            [6, -3],
            [6, 7],
            [17, 7],
            [17, 17],
            [39, 17],
        ],
        [
            [-24, -11],
            [-24, -17],
            [-7, -17],
            [-7, -10],
            [-14, -10],
            [-14, -4],
        ],
        [
            [-24, -4],
            [-24, 12],
            [-14, 12],
            [-14, 5],
        ],
        [
            [-4, 5],
            [-4, 17],
            [6, 17],
            [6, 7],
        ],
        [
            [6, -3],
            [15, -3],
            [15, -11],
            [25, -11],
            [25, 7],
            [17, 7],
        ],
        [
            [17, 17],
            [17, 24],
            [25, 24],
            [25, 17],
        ],
        [
            [-14, 12],
            [-14, 20],
            [-20, 20],
        ],
        [
            [15, -3],
            [15, 1],
        ],
        [
            [-7, -17],
            [0, -17],
            [0, -12],
        ],
    ],
    chambers: [
        [-24, -4, 2],
        [-4, 5, 2],
        [6, -3, 2],
        [17, 17, 2],
        [25, -11, 2],
    ],
    via: { x: -4, z: -3, y: bed },
};
export const passages = (index) => (index === 0 ? crypt : index === 4 ? works : null);
export function opening(tunnel, x, z) {
    for (const p of tunnel.ports) if (Math.abs(x - p.x) < p.half && Math.abs(z - p.z) < 1.5) return p;
}
export function below(p, x) {
    return p && !p.well ? ((4 - (x - p.x) * p.side) * bed) / 8 : bed;
}
export function paving(tunnel, piece) {
    let parts = [piece];
    for (const p of tunnel.ports) parts = subtract(parts, [p.x - p.half, -0.8, p.z - 1.5, p.x + p.half, 0, p.z + 1.5]);
    return parts;
}
const key = (x, z) => z * 256 + x;
export function passagePlan(index, box) {
    const plan = passages(index);
    if (!plan) return null;
    const cells = new Map(),
        walls = [];
    function room(x, z, r = 1) {
        for (let i = x - r; i <= x + r; i++) for (let j = z - r; j <= z + r; j++) cells.set(key(i, j), { x: i, z: j });
    }
    for (const path of plan.paths) {
        let [x, z] = path[0];
        room(x, z);
        for (const [u, v] of path.slice(1)) {
            while (x !== u || z !== v) {
                x += Math.sign(u - x);
                z += Math.sign(v - z);
                room(x, z);
            }
        }
    }
    for (const args of plan.chambers) room(...args);
    const tiles = Array.from(cells.values());
    const wallDepth = 0.55, offsetFromEdge = 0.185;
    for (const { x, z } of tiles) {
        for (const [dx, dz] of [
            [-1, 0],
            [1, 0],
            [0, -1],
            [0, 1],
        ]) {
            if (cells.has(key(x + dx, z + dz))) continue;
            const wx = x + dx * 0.5,
                wz = z + dz * 0.5;
            const left = cells.has(key(x - dz, z - dx)) ? 0 : 0.46;
            const right = cells.has(key(x + dz, z + dx)) ? 0 : 0.46;
            const offset = (right - left) / 2, span = 1 + left + right;
            const body = box(
                wx + dx * offsetFromEdge + dz * offset, wz + dz * offsetFromEdge + dx * offset,
                dx ? wallDepth : span, dz ? wallDepth : span, 4, 'tunnel', bed,
            );
            line(body, dx ? 0 : 2, -dx || -dz, 0.375, 0.61);
            walls.push({ x: wx, z: wz, dx, dz, body });
        }
    }
    for (const p of plan.ports) {
        const { x, z, side, half, well } = p;
        // Match the stair rail's inside face to the lining below. Otherwise a
        // descending shoulder can enter a 9 cm lip before the floor snap.
        const inset = well ? 0 : wallDepth / 2 - offsetFromEdge;
        // Continue through the pavement so even a prone actor stays against
        // the same face when their head drops below street level.
        const base = well ? 0 : vaultBottom;
        for (const sign of [-1, 1]) {
            box(x, z + sign * (1.63 - inset / 2), half * 2 + 0.52, 0.26 + inset, 0.86 - base, 'tunnel', base);
            if (well) box(x + side * 1.62, z + sign * 1.19, 0.26, 1, 0.86, 'tunnel');
        }
        box(x - side * (half + 0.13), z, 0.26, 3, 0.86, 'tunnel');
        if (!well) {
            for (let i = 0; i < 24; i++) {
                const h = (23 - i) * 0.2;
                if (h) line(box(x + side * (4 - (i + 0.5) / 3), z, 1 / 3, 3, h, 'trim', bed), 1, 1, 0.125, 0.04);
            }
        }
    }
    // The same apertures cut the ray-occluding slab and the visible paving.
    const slabs = paving(plan, [-61, -0.8, -41, 61, 0, 41]).map(([x0, , z0, x1, , z1]) =>
        line({ x0, z0, x1, z1, y: vaultBottom, h: -vaultBottom, kind: 'tunnel' }, 1, -1, 0.375, 0.53),
    );
    slabs.push(line({ x0: -61, z0: -41, x1: 61, z1: 41, y: bed - 0.5, h: 0.5, kind: 'tunnel' }, 1, 1, 0.125, 0.06));
    return { ...plan, tiles, walls, slabs };
}
