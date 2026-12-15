// Relative material weights for the structural boxes, not decorative trim.
// Keep the original weight as the reference for each authored footprint.
const density = { furniture: 0.26, loft: 0.55, landing: 0.63, roof: 0.72, rail: 0.4, panel: 0.32 };

export function deadLoad(frame, above = -Infinity) {
    let mass = 0, x = 0, z = 0, original = 0;
    for (const a of frame.parts) {
        const rho = density[a.kind] ?? 1;
        const height = a.y + a.h - Math.max(above, a.y);
        if (height <= 0) continue;
        const full = rho * a.w * height * a.d;
        original += full;
        if (a.gone) continue;
        if (!a.solids) {
            mass += full;
            x += a.x * full;
            z += a.z * full;
            continue;
        }
        for (const b of a.solids) {
            const h = b[4] - Math.max(above, b[1]);
            if (h <= 0) continue;
            const m = rho * (b[3] - b[0]) * h * (b[5] - b[2]);
            mass += m;
            x += (b[0] + b[3]) * 0.5 * m;
            z += (b[2] + b[5]) * 0.5 * m;
        }
    }
    return { mass, original, x: mass ? x / mass : frame.x, z: mass ? z / mass : frame.z };
}

// Four integration points per rectangle preserve its area, centre and both
// second moments. A thin surviving strip has very little bending resistance.
export function bearingPads(pads, x0, z0, x1, z1) {
    const area = (x1 - x0) * (z1 - z0) / 4;
    if (area <= 0) return;
    const dx = (x1 - x0) / Math.sqrt(12), dz = (z1 - z0) / Math.sqrt(12);
    for (const x of [(x0 + x1) / 2 - dx, (x0 + x1) / 2 + dx])
        for (const z of [(z0 + z1) / 2 - dz, (z0 + z1) / 2 + dz]) pads.push({ x, z, area });
}

// A rigid storey rests on compression-only vertical springs. Solve force
// and moment balance about the active contact centroid. Lifted bearings
// transmit no tension. Remove those contacts and solve again.
export function bearingPressure(load, pads, fullArea) {
    if (!load.mass) return 0;
    let active = pads;
    for (let pass = 0; pass < 24 && active.length; pass++) {
        let area = 0, cx = 0, cz = 0;
        for (const p of active) {
            area += p.area;
            cx += p.x * p.area;
            cz += p.z * p.area;
        }
        cx /= area;
        cz /= area;
        let xx = 0, zz = 0, xz = 0;
        for (const p of active) {
            const x = p.x - cx, z = p.z - cz;
            xx += x * x * p.area;
            zz += z * z * p.area;
            xz += x * z * p.area;
        }
        const determinant = xx * zz - xz * xz;
        if (determinant < 1e-12) return Infinity;
        const dx = load.x - cx, dz = load.z - cz;
        const tiltX = (dx * zz - dz * xz) / determinant;
        const tiltZ = (dz * xx - dx * xz) / determinant;
        let peak = 0, lifted = false;
        for (const p of active) {
            p.pressure = 1 / area + (p.x - cx) * tiltX + (p.z - cz) * tiltZ;
            peak = Math.max(peak, p.pressure);
            if (p.pressure < -1e-9) lifted = true;
        }
        if (!lifted) return peak * fullArea * load.mass / load.original;
        active = active.filter(p => p.pressure >= -1e-9);
    }
    return Infinity;
}
