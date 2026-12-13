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
].map(([x, y, z, w, h, d, material]) => ({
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
}));

export function placeConvoy(w, o) {
    if (!o?.path) {
        w.convoy = null;
        return null;
    }
    const part = Math.min(o.part || 1, o.path.length - 1);
    const stop = o.path[part],
        prev = o.path[part - 1];
    const yaw = Math.atan2(stop[1] - prev[1], stop[0] - prev[0]);
    const tilt = o.broken ? 0.075 : 0;
    const current = w.convoy;
    if (current && current.x === o.x && current.z === o.z && current.yaw === yaw && current.tilt === tilt)
        return current;
    return (w.convoy = {
        x: o.x,
        z: o.z,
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
    if (Math.abs(x * dz - z * dx) > 1.9 || Math.abs(x) > range + 1.9 || Math.abs(z) > range + 1.9) return;
    const u = x * o.c + z * o.s,
        du = dx * o.c + dz * o.s;
    const ox = u * o.ct + y * o.st,
        oy = y * o.ct - u * o.st,
        oz = z * o.c - x * o.s;
    const ax = 1 / (du * o.ct + dy * o.st || 1e-10);
    const ay = 1 / (dy * o.ct - du * o.st || 1e-10);
    const az = 1 / (dz * o.c - dx * o.s || 1e-10);
    for (const part of cargo) test(part, ox, oy, oz, ax, ay, az);
}
