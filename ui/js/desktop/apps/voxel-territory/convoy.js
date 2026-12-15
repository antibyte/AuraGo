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
    const tilt = o.broken && !o.tank ? 0.075 : 0;
    const current = w.convoy;
    if (current && current.x === o.x && current.z === o.z && current.yaw === yaw && current.tilt === tilt)
        return current;
    return (w.convoy = {
        x: o.x,
        z: o.z,
        tank: o.tank,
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

// Keep the route grid static. A turning hull pushes overlapping bodies out
// over the shortest free face without pushing them through nearby cover.
export function separateTank(w, p, clear) {
    const t = w.convoy;
    if (!t?.tank || p.y >= 2.46 || Math.abs(p.x - t.x) > 3.6 || Math.abs(p.z - t.z) > 3.6) return;
    const u = (p.x - t.x) * t.c + (p.z - t.z) * t.s;
    const v = (p.z - t.z) * t.c - (p.x - t.x) * t.s;
    const length = 2.97, width = 1.74;
    if (Math.abs(u) >= length || Math.abs(v) >= width) return;
    const side = [u, v >= 0 ? width : -width], end = [u >= 0 ? length : -length, v];
    for (const [x, z] of width - Math.abs(v) < length - Math.abs(u) ? [side, end] : [end, side]) {
        const tx = t.x + x * t.c - z * t.s, tz = t.z + x * t.s + z * t.c;
        if (!clear(w, tx, tz, p.y, 0.34, p.height)) continue;
        p.x = tx;
        p.z = tz;
        return;
    }
}
