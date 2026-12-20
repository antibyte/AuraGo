import { clamp } from './maps.js';
import { event, suffer } from './rules.js';
import { hasFlame } from './loadout.js';
import { trace } from './world.js';
import { fireLimit } from './heat.js';

// Thirty samples per second on both the 120 Hz player and 30 Hz bot clock.
// Carry fractional damage across samples, including odd maximum HP values.
export const flameRange = 8;
function burn(g, a, b) {
    if (b.flameHit === g.tick) return;
    b.flameHit = g.tick;
    if (!(b.cryUntil > g.time)) {
        event(g, 'burn', b, 'burn-' + (1 + ((b.id + b.life + g.tick) & 1)));
        b.cryUntil = g.time + 2.4;
    }
    const scale = b.braced > g.time ? (b.role === 1 ? 0.5 : 0.65) : 1;
    const damage = (b.heatFraction || 0) + b.max * 0.01 * scale;
    const whole = Math.floor(damage + 1e-8);
    b.heatFraction = damage - whole;
    // A burning surface under the jet must not apply a second contact tick.
    b.burnAt = Math.max(b.burnAt || 0, g.time + 0.12);
    if (!whole) return;
    const lethal = b.hp <= whole;
    suffer(g, b, a, whole / scale, false, a, lethal);
    if (lethal) b.charred = true;
}

function catchFire(g, a, hit, x, y, z, schedule) {
    const w = g.world;
    const b = hit.box, part = w.walls[hit.part] || b;
    if (!b || b.gone) return;
    if (b.fuel && !b.pending) schedule(g, b, a, 0.35);
    const wood = part.assembly?.wood || b.decor?.wood || ['tree', 'crate', 'loft', 'wheel'].includes(b.kind) ||
        ['shed', 'outhouse'].includes(w.frames[b.member]?.kind);
    if ((!wood && !b.fuel) || b.decor?.model === 'snowman') return;
    if (b.kind === 'crate' && !b.pending) {
        b.wear += 3;
        schedule(g, b, a, 0.18);
    }
    const fire = w.debris.find(f => f.ignited === b.serial);
    if (fire) {
        fire.born = g.time;
        return;
    }
    w.debris.push({ x, y, z, nx: 0, nz: 0, size: 0.61, born: g.time, life: 9, ignited: b.serial });
    if (w.debris.length > fireLimit) w.debris.shift();
}

export function spray(g, a, schedule) {
    if (!hasFlame(a) || a.slot !== 5 || !a.fuel || a.hp <= 0 || a.lean || a.climbing || a.mounted ||
        a.reload || a.next > g.time + 1e-8 || a.shock || a.fall?.launch) return false;
    const eye = a.y + a.height * 0.9, c = Math.cos(a.pitch);
    const dx = Math.cos(a.yaw) * c, dz = Math.sin(a.yaw) * c, dy = Math.sin(a.pitch);
    const hit = {};
    const range = trace(g.world, a.x, eye, a.z, dx, dy, dz, flameRange, hit);
    a.shield = 0;
    a.fuel--;
    a.jet = { length: range, until: g.time + 0.065 };
    a.next = g.time + 1 / 30;
    for (const b of g.actors) {
        if (a === b || !b.hp || b.shield > g.time || (!g.friendly && a.team === b.team)) continue;
        const x = b.x - a.x, z = b.z - a.z;
        const y = clamp(eye + dy * (dx * x + dz * z), b.y + 0.12, b.y + b.height - 0.06) - eye;
        const along = x * dx + y * dy + z * dz;
        if (along <= 0 || along > range) continue;
        const d2 = x * x + y * y + z * z;
        if (d2 - along * along > (0.32 + along * 0.067) ** 2) continue;
        const d = Math.sqrt(d2);
        // The cone can brush a second target. Check its own ray around cover.
        if (trace(g.world, a.x, eye, a.z, x / d, y / d, z / d, d) < d - 0.01) continue;
        burn(g, a, b);
    }
    if (hit.box && hit.distance <= range + 0.001) {
        const r = Math.max(0, range - 0.09);
        catchFire(g, a, hit, a.x + dx * r, eye + dy * r, a.z + dz * r, schedule);
    }
    return true;
}
