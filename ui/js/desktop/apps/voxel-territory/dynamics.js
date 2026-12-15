import { cell } from './world.js';
import { relax } from './physics.js';

// Position-based bodies use seconds and metres. Contacts are refreshed
// once per fixed step, independently of the display frame rate.
export const dt = 1 / 60;

export function bodyFrom(points, radii, weights) {
    const p = new Float64Array(points.length * 10);
    for (let i = 0; i < points.length; i++) {
        points[i].toArray(p, i * 10);
        p[i * 10 + 3] = 1 / weights[i];
    }
    const bonds = [];
    function bind(i, j, min = points[i].distanceTo(points[j]), max = min, stiffness = 1) {
        bonds.push(i, j, min, max, stiffness);
    }
    return { p, radii, bind, bonds, last: p.slice(), velocity: new Float64Array(p.length), tick: 0 };
}

// Query only after a world edit. Recompute the same contact planes used
// during motion, including furniture and segments of a damaged wall.
export function contactsChanged(body, floorAt, world) {
    const { p, radii } = body;
    for (let i = 0; i < p.length; i += 10) {
        const x = p[i], y = p[i + 1], z = p[i + 2];
        const lower = p[i + 4];
        contacts(world, p, i, radii[i / 10], floorAt(x, z, y));
        if (Math.abs(lower - p[i + 4]) > 0.02 || x < p[i + 5] || x > p[i + 6] ||
            z < p[i + 7] || z > p[i + 8] || y > p[i + 9]) return true;
    }
    return false;
}

export function atRest({ p, last }) {
    let supported = 0;
    for (let i = 0; i < p.length; i += 10) {
        if (p[i + 1] <= p[i + 4] + 0.00001) supported++;
        for (let axis = i; axis < i + 3; axis++)
            if (Math.abs(p[axis] - last[axis]) > 0.007) return false;
    }
    return supported >= 3;
}

// Clip against the closest face of a solid. Use individual surviving boxes
// for damaged props, ledges and walls, so joints can pass through a breach.
function clip(p, i, r, x0, y0, z0, x1, y1, z1) {
    const x = p[i], y = p[i + 1], z = p[i + 2];
    if (x + r <= x0 || y + r <= y0 || z + r <= z0 || x - r >= x1 || y - r >= y1 || z - r >= z1) return;
    const dx = Math.min(x - x0, x1 - x), dy = Math.min(y - y0, y1 - y), dz = Math.min(z - z0, z1 - z);
    if (dy <= dx && dy <= dz) {
        if (y - y0 < y1 - y) p[i + 9] = Math.min(p[i + 9], y0 - r);
        else p[i + 4] = Math.max(p[i + 4], y1 + r);
    } else if (dx <= dz) {
        if (x - x0 < x1 - x) p[i + 6] = Math.min(p[i + 6], x0 - r);
        else p[i + 5] = Math.max(p[i + 5], x1 + r);
    } else {
        if (z - z0 < z1 - z) p[i + 8] = Math.min(p[i + 8], z0 - r);
        else p[i + 7] = Math.max(p[i + 7], z1 + r);
    }
}

function contacts(w, p, i, r, floor) {
    p[i + 4] = floor + r;
    p[i + 5] = -59;
    p[i + 6] = 59;
    p[i + 7] = -38;
    p[i + 8] = 39;
    p[i + 9] = 100;
    if (!w) return;
    for (const a of w.bins[cell(p[i], p[i + 2])] || []) {
        if (a.gone || a.parent?.gone || a.kind === 'stairs' || a.kind === 'hill' ||
            (a.kind === 'gate' && w.open) || (a.kind === 'raisedGate' && !w.open)) continue;
        if (a.solids) {
            for (const b of a.solids) clip(p, i, r, b[0], b[1], b[2], b[3], b[4], b[5]);
        } else clip(p, i, r, a.x0, a.y, a.z0, a.x1, a.y + a.h, a.z1);
    }
    // A very narrow crack should not pull a point below its supporting floor.
    p[i + 9] = Math.max(p[i + 4], p[i + 9]);
}

export function simulate(body, floorAt, world, iterations, restitution, backend) {
    const { p, last, velocity: v, radii, bonds } = body;
    last.set(p);
    for (let i = 0; i < p.length; i += 10) {
        v[i + 1] -= 18 * dt;
        for (let a = i; a < i + 3; a++) p[a] += v[a] * dt;
        const floor = floorAt(p[i], p[i + 2], last[i + 1]);
        contacts(world, p, i, radii[i / 10], floor);
    }
    relax(p, bonds, iterations, backend);
    for (let i = 0; i < p.length; i += 10) {
        const grounded = p[i + 1] <= p[i + 4] + 0.00001;
        const drag = grounded ? 0.62 : 0.985;
        v[i] = (p[i] - last[i]) * drag / dt;
        v[i + 2] = (p[i + 2] - last[i + 2]) * drag / dt;
        v[i + 1] = grounded ? (v[i + 1] < -1.25 ? -v[i + 1] * restitution : 0) :
            (p[i + 1] - last[i + 1]) * 0.991 / dt;
        // Bound depenetration impulses when cover is created under a body.
        const speed2 = v[i] ** 2 + v[i + 1] ** 2 + v[i + 2] ** 2;
        if (speed2 > 625) {
            const scale = 25 / Math.sqrt(speed2);
            for (let a = i; a < i + 3; a++) v[a] *= scale;
        }
    }
    body.tick++;
}

export function sampleBody(body, vectors, alpha) {
    const { p, last } = body;
    for (let j = 0; j < vectors.length; j++) {
        const i = j * 10;
        vectors[j].set(last[i] + (p[i] - last[i]) * alpha,
            last[i + 1] + (p[i + 1] - last[i + 1]) * alpha,
            last[i + 2] + (p[i + 2] - last[i + 2]) * alpha);
    }
}
