import { breachRadii, chipAt } from './erosion.js';
import { trace } from './world.js';

// Trace against the undamaged scene. A wall opened by the main explosion
// must still shield the next room from this same burst of fragments.
export function fragmentRays(w, p, range) {
    const radius = breachRadii[p.kind] || 0;
    const limit = Math.min(5.5, range * 0.77);
    const rays = [];
    let nearest;
    function cast(x, y, z) {
        const length = Math.hypot(x, y, z);
        const dx = x / length, dy = y / length, dz = z / length;
        const hit = {};
        const d = trace(w, p.x, p.y, p.z, dx, dy, dz, limit, hit);
        if (d !== hit.distance || d < 0.001 || hit.axis === 1) return;
        const part = w.walls[hit.part];
        if (!part || part.fuel || part.kind === 'hill' || part.kind === 'tree') return;
        const ray = { dx, dy, dz, d, part, axis: hit.axis };
        if (!nearest || d < nearest.d) nearest = ray;
        if (d > radius + 0.08) rays.push(ray);
    }
    const seed = p.x * 2.2 + p.z * 1.7 + p.y;
    for (let i = 0; i < 16; i++) {
        const angle = seed + i * 2.39996;
        cast(Math.cos(angle), 0.04 + (i % 5) * 0.16, Math.sin(angle));
    }
    if (!nearest) return rays;
    // At a direct hit most radial samples land inside the future breach.
    // Send a second, grazing fan towards the surviving rim of that face.
    const { axis, dx, dz, d } = nearest;
    for (let i = 0; i < 10; i++) {
        const angle = seed + i * 2.39996;
        const r = Math.max(0.52, Math.sqrt(Math.max(0, radius ** 2 - d ** 2))) + 0.32 + (i % 3) * 0.19;
        const u = Math.cos(angle) * r;
        cast(dx * d + (axis ? u : 0), Math.sin(angle) * r, dz * d + (axis ? 0 : u));
    }
    return rays;
}

// Revalidate the exact entry point after bulk destruction. Never retarget
// the back wall or attach marks to moving vehicles and retired geometry.
export function chipSurvivors(w, p, rays, hits) {
    for (const { dx, dy, dz, d, part, axis } of rays) {
        if (part.gone || part.parent?.gone || part.solids?.length === 0) continue;
        const tx = p.x + dx * d, ty = p.y + dy * d, tz = p.z + dz * d;
        if (hits.some(h => (h.tx - tx) ** 2 + (h.ty - ty) ** 2 + (h.tz - tz) ** 2 < 0.09)) continue;
        const contact = {};
        const entry = trace(w, p.x, p.y, p.z, dx, dy, dz, d + 0.02, contact);
        if (contact.part !== part.serial || Math.abs(entry - d) > 0.001) continue;
        const facing = -Math.sign(axis ? dz : dx);
        const mark = { tx, ty, tz, part: part.serial, surface: part.kind, axis, facing };
        mark.cut = chipAt(w, part, mark, axis, facing);
        if (!mark.cut) continue;
        if (mark.cut === 'chip') mark.cutIndex = w.cuts.length - 1;
        hits.push(mark);
        if (hits.length === 6) break;
    }
}
