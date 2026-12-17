import { roadHeight } from './frostpass.js';

// Local boxes for the moving rail wagon. Use the same dimensions, turn
// and damaged tilt for drawing and scene queries, without baking the
// moving load into the static route grid.
export const cargo = [
    ...[-1, 1].flatMap((k) => [
        [0, 0.39, k * 0.75, 2.65, 0.32, 0.26, 'frame'],
        [k * 0.88, 0.7, 0, 0.24, 0.42, 1.81, 'axle'],
    ]),
    [0, 0.65, 0, 2.9, 0.27, 1.87, 'bed'],
    // A recessed backing closes the narrow seams between crates.
    [0, 1.32, 0, 2.34, 1.12, 1.43, 'frame'],
    ...[-1, 0, 1].map((k) => [k * 0.83, 1.34, 0, 0.76, 1.15, 1.54, 'crate']),
].map(localPart);

// Same hull, turret, hatch and front silhouette as the moving winter model.
export const track = { gauge: 1.114, width: 0.565, half: 2.12 };
const armour = [
    [0, 0.74, 0, 5.25, 1.48, 2.77],
    [-0.23, 1.9, 0, 2.59, 0.84, 2.08],
    [-0.77, 2.39, 0.245, 0.82, 0.14, 0.81],
    [2.05, 1.905, 0, 2.18, 0.24, 0.24],
].map(localPart);

function localPart([x, y, z, w, h, d, material]) {
    return {
        x,
        y: y - h / 2,
        z,
        w,
        h,
        d,
        material,
        kind: 'convoy',
        x0: x - w / 2,
        x1: x + w / 2,
        z0: z - d / 2,
        z1: z + d / 2,
    };
}

export function placeConvoy(w, o) {
    if (o?.parked) o = o.parked;
    if (!o?.path) {
        w.convoy = null;
        return null;
    }
    const part = Math.min(o.part || 1, o.path.length - 1);
    const stop = o.path[part],
        prev = o.path[part - 1];
    const yaw = o.yaw ?? Math.atan2(stop[1] - prev[1], stop[0] - prev[0]);
    const y = o.tank ? o.y ?? roadHeight(o.x) : 0;
    const span = track.half * Math.cos(yaw);
    const tilt = o.tank ? Math.atan2(roadHeight(o.x + span) - roadHeight(o.x - span), 2 * track.half)
        : o.broken ? 0.075 : 0;
    const current = w.convoy;
    if (current && current.x === o.x && current.y === y && current.z === o.z && current.yaw === yaw && current.tilt === tilt &&
        current.tank === !!o.tank)
        return current;
    // Cover the outer track guards and the tilted wagon bed, not just the crates.
    const body = o.tank ? armour[0] : cargo.find(p => p.material === 'bed');
    return (w.convoy = {
        x: o.x,
        y,
        z: o.z,
        tank: !!o.tank,
        halfLength: body.w / 2 + (o.tank ? 0.075 : (body.y + body.h) * Math.sin(tilt)),
        halfWidth: o.tank ? 1.51 : body.d / 2,
        height: o.tank ? 2.46 : 1.915 + 1.21 * Math.sin(tilt),
        yaw,
        tilt,
        c: Math.cos(yaw),
        s: Math.sin(yaw),
        ct: Math.cos(tilt),
        st: Math.sin(tilt),
    });
}

// Rotate the ray into wagon space once per query. Depth and distance stay
// in metres, exactly as for stationary scenery.
export function traceConvoy(o, x, y, z, dx, dy, dz, range, test) {
    x -= o.x;
    y -= o.y;
    z -= o.z;
    const extent = o.tank ? 3.2 : 1.9;
    if (Math.abs(x * dz - z * dx) > extent || Math.abs(x) > range + extent || Math.abs(z) > range + extent) return;
    const u = x * o.c + z * o.s,
        du = dx * o.c + dz * o.s;
    const ox = u * o.ct + y * o.st,
        oy = y * o.ct - u * o.st,
        oz = z * o.c - x * o.s;
    const ax = 1 / (du * o.ct + dy * o.st || 1e-10);
    const ay = 1 / (dy * o.ct - du * o.st || 1e-10);
    const az = 1 / (dz * o.c - dx * o.s || 1e-10);
    for (const part of o.tank ? armour : cargo) test(part, ox, oy, oz, ax, ay, az);
}

// Test a body in the local frame of the load. Keep the street graph static:
// only actors, not the bridge above or the tunnel below, have to move aside.
export function insideConvoy(t, x, z, y, h = 1.75, radius = 0.34) {
    if (!t) return false;
    x -= t.x;
    z -= t.z;
    const u = x * t.c + z * t.s;
    const base = t.tank ? t.y + u * t.st / t.ct : 0;
    return y < base + t.height && y + h > base && Math.abs(u) < t.halfLength + radius - 1e-7 &&
        Math.abs(z * t.c - x * t.s) < t.halfWidth + radius - 1e-7;
}

// Clip a route segment against the inflated load. Checking only its end
// would let a diagonal shortcut catch a corner on a rotated vehicle.
export function crossesConvoy(t, a, b) {
    const x = a.x - t.x, z = a.z - t.z, dx = b.x - a.x, dz = b.z - a.z;
    const u = x * t.c + z * t.s, v = z * t.c - x * t.s;
    const du = dx * t.c + dz * t.s || 1e-10, dv = dz * t.c - dx * t.s || 1e-10;
    const l = t.halfLength + 0.339, w = t.halfWidth + 0.339;
    const u0 = (-l - u) / du, u1 = (l - u) / du, v0 = (-w - v) / dv, v1 = (w - v) / dv;
    return Math.max(0, Math.min(u0, u1), Math.min(v0, v1)) < Math.min(1, Math.max(u0, u1), Math.max(v0, v1));
}

// Project a small overlap onto the nearest free face. When a turning corner
// is against a wall, try sliding along that face before trying a longer exit.
export function separateConvoy(w, p, clear) {
    const t = w.convoy;
    if (!insideConvoy(t, p.x, p.z, p.y, p.height)) return true;
    const u = (p.x - t.x) * t.c + (p.z - t.z) * t.s;
    const v = (p.z - t.z) * t.c - (p.x - t.x) * t.s;
    const length = t.halfLength + 0.34, width = t.halfWidth + 0.34;
    const side = v < 0 ? -width : width, end = u < 0 ? -length : length;
    const lateral = width - Math.abs(v) < length - Math.abs(u);
    const free = (x, z) => {
        const tx = t.x + x * t.c - z * t.s, tz = t.z + x * t.s + z * t.c;
        const steps = Math.ceil(Math.hypot(tx - p.x, tz - p.z) / 0.24);
        for (let i = 1; i <= steps; i++)
            if (!clear(w, p.x + (tx - p.x) * i / steps, p.z + (tz - p.z) * i / steps, p.y, 0.34, p.height))
                return false;
        p.x = tx;
        p.z = tz;
        return true;
    };
    if (lateral ? free(u, side) : free(end, v)) return true;
    for (let i = 1; i <= 8; i++) {
        const s = 0.08 * i;
        if (lateral ? free(u + s, side) || free(u - s, side) : free(end, v + s) || free(end, v - s)) return true;
    }
    return lateral ? free(end, v) : free(u, side);
}
