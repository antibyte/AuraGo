import { clear, floorAt } from './world.js';
import { insideConvoy } from './convoy.js';

// Actors use a 34 cm horizontal radius. Steering is anticipatory, this
// contact constraint also applies to a human, a revive or a failed detour.
const diameter = 0.68;
export function spaceStep(g, a, ox, oz, dt) {
    const treating = a.task?.kind === 'syringe';
    if (!a.hp || a.rungs || (a.prone && !a.human && !treating)) return;
    const w = g.world;
    for (let pass = 0; pass < 3; pass++) {
        let changed = false;
        for (const b of g.actors) {
            if (b === a || !b.hp || b.shock?.topple) continue;
            const x = a.x - b.x, z = a.z - b.z;
            let width = diameter;
            // Two neighbouring patients can put the medics' heads in the
            // same space even when their feet are clear. Allow side-by-side work.
            if (treating && b.task?.kind === 'syringe' && Math.abs(x) < 1.6 && Math.abs(z) < 1.6) {
                const d = Math.hypot(x, z) || 1;
                width += 0.44 * (Math.max(0, -x * Math.cos(a.yaw) - z * Math.sin(a.yaw)) +
                    Math.max(0, x * Math.cos(b.yaw) + z * Math.sin(b.yaw))) / d;
            }
            if (Math.abs(x) >= width) continue;
            if (x * x + z * z >= width * width - 1e-8 ||
                a.y + a.height <= b.y + 0.08 || b.y + b.height <= a.y + 0.08) continue;
            const oldX = ox - b.x, oldZ = oz - b.z;
            const old = Math.hypot(oldX, oldZ);
            // Project out the inward part of a stride, retaining the tangent.
            // If already squeezed, restore space over several steps. A stable
            // normal breaks the symmetry of coincident spawn/revival points.
            const angle = old > 1e-6 ? Math.atan2(oldZ, oldX) :
                (a.id + b.id) * 2.4 + (a.id < b.id ? Math.PI : 0);
            const nx = Math.cos(angle), nz = Math.sin(angle);
            const separation = Math.min(width, old + 2.2 * dt);
            const shift = separation - (x * nx + z * nz);
            if (shift <= 0) continue;
            const tx = a.x + nx * shift, tz = a.z + nz * shift;
            if (clear(w, tx, tz, a.y, 0.34, a.height) &&
                !insideConvoy(w.convoy, tx, tz, a.y, a.height) &&
                (a.vy !== 0 || floorAt(w, tx, tz, a.y, false, 0.34) >= a.y - 0.3)) {
                a.x = tx;
                a.z = tz;
            } else {
                a.x = ox;
                a.z = oz;
                return;
            }
            changed = true;
        }
        if (!changed) break;
    }
}

export function waitForRungs(g, a, climb) {
    const ladder = a.rungs || a.crossing?.ladder;
    if (!ladder) return false;
    return g.actors.some(b => b !== a && b.hp && b.rungs === ladder &&
        (!a.rungs || ((b.y - a.y) * climb > 0 && Math.abs(a.y - b.y) < 1.95)));
}
