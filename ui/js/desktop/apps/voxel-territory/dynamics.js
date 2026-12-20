import { streetHeight } from './erosion.js';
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
    let changed = false;
    const eps = 1e-5;
    for (let i = 0; i < p.length; i += 10) {
        // A fixed pivot uses its own position as bounds. The ledge
        // release wakes it separately when the supporting sill breaks.
        if (p[i + 3] === 0) continue;
        const x = p[i], y = p[i + 1], z = p[i + 2];
        const lower = p[i + 4], left = p[i + 5], right = p[i + 6];
        const near = p[i + 7], far = p[i + 8], top = p[i + 9];
        contacts(world, p, i, radii[i / 10], floorAt(x, z, y, radii[i / 10]), null, body.joints);
        if (Math.abs(lower - p[i + 4]) > 0.02 || x < p[i + 5] - eps || x > p[i + 6] + eps ||
            z < p[i + 7] - eps || z > p[i + 8] + eps || y > p[i + 9] + eps ||
            (Math.abs(x - left) < eps && left - p[i + 5] > eps) ||
            (Math.abs(x - right) < eps && p[i + 6] - right > eps) ||
            (Math.abs(z - near) < eps && near - p[i + 7] > eps) ||
            (Math.abs(z - far) < eps && p[i + 8] - far > eps) ||
            (Math.abs(y - top) < eps && p[i + 9] - top > eps)) changed = true;
    }
    return changed;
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
    // A settled joint touches the face exactly. Preserve that plane on
    // refresh, or even an unrelated edit would look like a lost support.
    if (y > y0 && y < y1 && z > z0 && z < z1) {
        if (x <= x0 && x >= x0 - 1e-5) p[i + 6] = Math.min(p[i + 6], x0);
        if (x >= x1 && x <= x1 + 1e-5) p[i + 5] = Math.max(p[i + 5], x1);
    }
    if (x > x0 && x < x1 && y > y0 && y < y1) {
        if (z <= z0 && z >= z0 - 1e-5) p[i + 8] = Math.min(p[i + 8], z0);
        if (z >= z1 && z <= z1 + 1e-5) p[i + 7] = Math.max(p[i + 7], z1);
    }
    if (x > x0 && x < x1 && z > z0 && z < z1 && y <= y0 && y >= y0 - 1e-5)
        p[i + 9] = Math.min(p[i + 9], y0);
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

// The street is cut in 1/8 m columns. A limb below a lip hits the
// riser sideways. Sampling only the height under the predicted centre
// would lift it by a whole course in a single step, then let it drop back.
function pavingContact(w, p, i, r, old) {
    const x = p[i], z = p[i + 2], ox = old[i], oz = old[i + 2];
    const bottom = old[i + 1] - r;
    let support = -Infinity;
    for (let u = Math.floor((x - r) * 8) / 8; u < x + r; u += 0.125) {
        for (let v = Math.floor((z - r) * 8) / 8; v < z + r; v += 0.125) {
            const h = streetHeight(w, u + 0.0625, v + 0.0625);
            // Points initially embedded in the street have no entry face.
            const dx = Math.abs(ox - u - 0.0625) - 0.0625;
            const dz = Math.abs(oz - v - 0.0625) - 0.0625;
            if (h <= bottom + 0.005 || Math.max(dx, dz) <= 0) {
                support = Math.max(support, h);
            } else if (dx > dz) {
                if (ox < u) p[i + 6] = Math.min(p[i + 6], Math.max(ox, u - r));
                else p[i + 5] = Math.max(p[i + 5], Math.min(ox, u + 0.125 + r));
            } else {
                if (oz < v) p[i + 8] = Math.min(p[i + 8], Math.max(oz, v - r));
                else p[i + 7] = Math.max(p[i + 7], Math.min(oz, v + 0.125 + r));
            }
        }
    }
    p[i + 4] = (support === -Infinity ? streetHeight(w, ox, oz) : support) + r;
}

function contacts(w, p, i, r, floor, old, joints) {
    p[i + 4] = floor + r;
    p[i + 5] = -59;
    p[i + 6] = 59;
    p[i + 7] = -38;
    p[i + 8] = 39;
    p[i + 9] = 100;
    // A removed piece of equipment can still provide an orientation
    // constraint. Its hidden anchor must no longer rest on any surface.
    if (joints && r === 0) {
        p[i + 4] = -100;
        return;
    }
    if (!w) return;
    if (joints && w.paving && (floor < 0 || (old || p)[i + 1] < r - 0.005) &&
        floor === streetHeight(w, p[i], p[i + 2]))
        pavingContact(w, p, i, r, old || p);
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

// Test a rendered joint against furniture and broken slabs as well as the
// floor. Only the accepted resting position becomes a new solver point.
const probe = new Float64Array(10);
export function clearance(world, floorAt, x, y, z, radius, out = probe, i = 0) {
    const height = floorAt(x, z, y, radius);
    if (!world && out === probe) return y - height - radius;
    out[i] = x;
    out[i + 1] = y;
    out[i + 2] = z;
    contacts(world, out, i, radius, height, null, true);
    return Math.min(y - out[i + 4], x - out[i + 5], out[i + 6] - x, z - out[i + 7], out[i + 8] - z, out[i + 9] - y);
}

// A tightly folded limb can have two valid hinge solutions. Keep the
// solve near the previous one, with room for incoming motion plus a small
// correction. These temporary bounds are not physical contact planes.
function localSolve(p, last, v, bounds, linked) {
    bounds.set(p);
    for (let i = 0; i < linked; i += 10) {
        if (!p[i + 3]) continue;
        const step = dt * (0.95 + Math.sqrt(v[i] ** 2 + v[i + 1] ** 2 + v[i + 2] ** 2));
        p[i + 4] = Math.min(last[i + 1] + step, Math.max(p[i + 4], last[i + 1] - step));
        p[i + 5] = Math.min(last[i] + step, Math.max(p[i + 5], last[i] - step));
        p[i + 6] = Math.max(last[i] - step, Math.min(p[i + 6], last[i] + step));
        p[i + 7] = Math.min(last[i + 2] + step, Math.max(p[i + 7], last[i + 2] - step));
        p[i + 8] = Math.max(last[i + 2] - step, Math.min(p[i + 8], last[i + 2] + step));
        p[i + 9] = Math.max(last[i + 1] - step, Math.min(p[i + 9], last[i + 1] + step));
    }
}

export function simulate(body, floorAt, world, iterations, restitution, backend) {
    const { p, last, velocity: v, radii, bonds } = body;
    // Only the linked joints share momentum. Loose items and debris
    // must not feed energy back into the skeleton on contact.
    const linked = (body.joints || 0) * 10;
    let available = 0, incoming = 0, outgoing = 0;
    const slip = linked && floorAt.revision ? (body.slip ??= {}) : null;
    last.set(p);
    for (let i = 0; i < p.length; i += 10) {
        // Zero inverse mass marks a fixed joint in either solver.
        if (p[i + 3] === 0) {
            p[i + 4] = p[i + 9] = p[i + 1];
            p[i + 5] = p[i + 6] = p[i];
            p[i + 7] = p[i + 8] = p[i + 2];
            continue;
        }
        if (i < linked) available += (v[i] ** 2 + v[i + 1] ** 2 + v[i + 2] ** 2) / p[i + 3];
        v[i + 1] -= 18 * dt;
        if (i < linked) incoming += (v[i] ** 2 + v[i + 1] ** 2 + v[i + 2] ** 2) / p[i + 3];
        for (let a = i; a < i + 3; a++) p[a] += v[a] * dt;
        const radius = radii[i / 10];
        const floor = floorAt(p[i], p[i + 2], last[i + 1], radius, slip);
        if (slip && i < linked && radius && p[i + 1] <= floor + radius + 0.005) {
            p[i] += slip.x * 18 * dt * dt;
            p[i + 2] += slip.z * 18 * dt * dt;
        }
        contacts(world, p, i, radius, floor, last, body.joints);
    }
    // A prescribed pivot moves the sockets independently of their
    // velocities. Allow the rest of the body to follow the support.
    const passive = linked && !body.pivot;
    if (passive) localSolve(p, last, v, body.bounds ??= p.slice(), linked);
    relax(p, bonds, iterations, backend, body.hinges);
    for (let i = 0; i < p.length; i += 10) {
        if (passive && i < linked) for (let j = i + 4; j < i + 10; j++) p[j] = body.bounds[j];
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
        if (i < linked) {
            available += 36 * (last[i + 1] - p[i + 1]) / p[i + 3];
            outgoing += Math.min(speed2, 625) / p[i + 3];
        }
    }
    // Positional corrections resolve overlaps but must never launch a
    // resting body. Allow work by gravity and impulses already in v.
    available = Math.min(available, incoming);
    if (outgoing > 0 && outgoing > available) {
        const scale = Math.sqrt(Math.max(0, available) / outgoing);
        for (let i = 0; i < linked; i += 10)
            for (let a = i; a < i + 3; a++) v[a] *= scale;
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
