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

// Sweep the point against the box expanded by its contact radius. Select
// the entering face, even when both sampled positions are outside. Points
// already inside new rubble use the nearest-face correction below.
function clip(p, i, r, x0, y0, z0, x1, y1, z1, old) {
    const x = p[i], y = p[i + 1], z = p[i + 2];
    const ox = old ? old[i] : x, oy = old ? old[i + 1] : y, oz = old ? old[i + 2] : z;
    x0 -= r;
    y0 -= r;
    z0 -= r;
    x1 += r;
    y1 += r;
    z1 += r;
    if ((ox <= x0 && x <= x0) || (ox >= x1 && x >= x1) ||
        (oy <= y0 && y <= y0) || (oy >= y1 && y >= y1) ||
        (oz <= z0 && z <= z0) || (oz >= z1 && z >= z1)) return;
    if (ox <= x0 || ox >= x1 || oy <= y0 || oy >= y1 || oz <= z0 || oz >= z1) {
        const tx = x === ox ? -Infinity : ((x > ox ? x0 : x1) - ox) / (x - ox);
        const ty = y === oy ? -Infinity : ((y > oy ? y0 : y1) - oy) / (y - oy);
        const tz = z === oz ? -Infinity : ((z > oz ? z0 : z1) - oz) / (z - oz);
        const t = Math.max(tx, ty, tz);
        const px = ox + (x - ox) * t, py = oy + (y - oy) * t, pz = oz + (z - oz) * t;
        if (px < x0 - 1e-7 || px > x1 + 1e-7 || py < y0 - 1e-7 || py > y1 + 1e-7 ||
            pz < z0 - 1e-7 || pz > z1 + 1e-7) return;
        if (t === ty) {
            if (y > oy) p[i + 9] = Math.min(p[i + 9], y0);
            else p[i + 4] = Math.max(p[i + 4], y1);
        } else if (t === tx) {
            if (x > ox) p[i + 6] = Math.min(p[i + 6], x0);
            else p[i + 5] = Math.max(p[i + 5], x1);
        } else {
            if (z > oz) p[i + 8] = Math.min(p[i + 8], z0);
            else p[i + 7] = Math.max(p[i + 7], z1);
        }
        return;
    }
    if (x <= x0 || y <= y0 || z <= z0 || x >= x1 || y >= y1 || z >= z1) return;
    const dx = Math.min(x - x0, x1 - x), dy = Math.min(y - y0, y1 - y), dz = Math.min(z - z0, z1 - z);
    if (dy <= dx && dy <= dz) {
        if (y - y0 < y1 - y) p[i + 9] = Math.min(p[i + 9], y0);
        else p[i + 4] = Math.max(p[i + 4], y1);
    } else if (dx <= dz) {
        if (x - x0 < x1 - x) p[i + 6] = Math.min(p[i + 6], x0);
        else p[i + 5] = Math.max(p[i + 5], x1);
    } else {
        if (z - z0 < z1 - z) p[i + 8] = Math.min(p[i + 8], z0);
        else p[i + 7] = Math.max(p[i + 7], z1);
    }
}

function contacts(w, p, i, r, floor, old) {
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
            for (const b of a.solids) clip(p, i, r, b[0], b[1], b[2], b[3], b[4], b[5], old);
        } else clip(p, i, r, a.x0, a.y, a.z0, a.x1, a.y + a.h, a.z1, old);
    }
    // A very narrow crack should not pull a point below its supporting floor.
    p[i + 9] = Math.max(p[i + 4], p[i + 9]);
}

export function simulate(body, floorAt, world, iterations, restitution, backend) {
    const { p, last, velocity: v, radii, bonds } = body;
    last.set(p);
    for (let i = 0; i < p.length; i += 10) {
        // Zero inverse mass marks a fixed joint in either solver.
        if (p[i + 3] === 0) {
            p[i + 4] = p[i + 9] = p[i + 1];
            p[i + 5] = p[i + 6] = p[i];
            p[i + 7] = p[i + 8] = p[i + 2];
            continue;
        }
        v[i + 1] -= 18 * dt;
        for (let a = i; a < i + 3; a++) p[a] += v[a] * dt;
        const floor = floorAt(p[i], p[i + 2], last[i + 1]);
        contacts(world, p, i, radii[i / 10], floor, last);
    }
    relax(p, bonds, iterations, backend, body.hinges);
    for (let i = 0; i < p.length; i += 10) {
        if (p[i + 3] === 0) continue;
        const grounded = p[i + 1] <= p[i + 4] + 0.00001;
        // Coulomb friction removes momentum in proportion to the support
        // impulse. Sliding corners come to rest without sticking in flight.
        const vx = (p[i] - last[i]) / dt, vz = (p[i + 2] - last[i + 2]) / dt;
        const drag = grounded ? Math.max(0, 1 - (body.friction ?? 0.68) *
            Math.max(0.3, -v[i + 1]) / Math.max(0.001, Math.sqrt(vx * vx + vz * vz))) : 0.985;
        v[i] = vx * drag;
        v[i + 2] = vz * drag;
        if ((vx > 0 && p[i] >= p[i + 6]) || (vx < 0 && p[i] <= p[i + 5])) v[i] = -v[i] * restitution;
        if ((vz > 0 && p[i + 2] >= p[i + 8]) || (vz < 0 && p[i + 2] <= p[i + 7])) v[i + 2] = -v[i + 2] * restitution;
        v[i + 1] = grounded ? (v[i + 1] < -1.25 ? -v[i + 1] * restitution : 0) :
            (p[i + 1] - last[i + 1]) * 0.991 / dt;
        if (p[i + 1] >= p[i + 9] && v[i + 1] > 0) v[i + 1] *= -restitution;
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
