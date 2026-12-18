import { STEP, clamp } from './maps.js';
import { spaceStep } from './spacing.js';
import { sweep } from './world.js';

// Measure the actual shot at firing time. A wall or another body can cut the
// ray short. Return a signed pan only if the round passes the local player.
export function bulletPass(p, x, y, z, dx, dy, dz, range) {
    const across = dx * dx + dz * dz;
    if (across < 1e-8) return;
    const u = ((p.x - x) * dx + (p.z - z) * dz) / across;
    const high = p.y + p.height;
    const height = clamp(y + dy * u, p.y, high);
    // The closest point is either alongside the stance or beyond an end cap.
    const along = u * across + (height - y) * dy;
    if (along <= 0 || along >= range) return;
    const rx = x + dx * along - p.x, rz = z + dz * along - p.z, ry = y + dy * along - height;
    if (rx * rx + rz * rz + ry * ry >= 0.25) return;
    return clamp((rz * Math.cos(p.yaw) - rx * Math.sin(p.yaw)) * 2.4, -0.85, 0.85);
}

// Keep the incident ray (including spread), not the bearing to the shooter.
// The pose has a longer release than the actual transfer of momentum.
export function bulletHit(a, at, zone, contact, dx, dy, dz, loss) {
    const across = (contact.tz - a.z) * Math.cos(a.yaw) - (contact.tx - a.x) * Math.sin(a.yaw);
    const arm = zone === 'body' && Math.abs(across) > (a.prone ? 0.145 : 0.185);
    const strength = clamp(0.45 + loss / 60, 0.5, 1.15);
    // At most one impulse in flight. A burst can redirect it, never bank
    // velocity against a wall or launch the target like an explosion.
    a.bullet = { at, dx, dy, dz, strength, part: arm ? 'arm' : zone, side: across < 0 ? -1 : 1 };
}

export function bulletStep(g, a) {
    const b = a.bullet;
    const t = g.time - b.at;
    if (!a.hp || a.shock?.topple || a.fall?.ledge || t >= 0.24) {
        a.bullet = null;
        return;
    }
    if (t <= 0 || t > 0.1 + 1e-8 || a.climbing || a.rungs || a.mounted) return;
    // Integrate a linearly decaying shove over twelve physics ticks, even
    // between bot strides. Sweep and separate before normal locomotion.
    const stance = a.height < 1 ? 0.32 : a.height < 1.6 ? 0.68 : 1;
    const distance = 0.05 * stance * b.strength * (2 - (2 * t - STEP) / 0.1) * STEP / 0.1;
    const x = a.x, z = a.z;
    sweep(g.world, a, b.dx * distance, b.dz * distance);
    spaceStep(g, a, x, z, STEP);
}
