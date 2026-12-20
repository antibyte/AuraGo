import { STEP } from './maps.js';
import { event } from './rules.js';

const travelTicks = Math.round(0.45 / STEP);
const holdTicks = Math.round(2 / STEP);

export function hasAccess(g, a) {
    return a.team !== g.attack || (a.role === 4 && a.disguise > g.time);
}

// Neither the moving leaf nor a temporary disguise changes the shared graph.
// Actual movement and visibility always test the current steel panel.
export function routesFor(g, a) {
    const w = g.world;
    return w.pass && hasAccess(g, a) ? w.pass.patrol : w;
}

export function shutterTick(g) {
    const d = g.world.pass.door;
    let near = 0, close = 0, occupied = false;
    for (const a of g.actors) {
        if (!(a.hp || a.down > g.time) || a.y >= d.h || a.y < -0.65) continue;
        const x = Math.abs(a.x - d.x), z = Math.abs(a.z - d.z);
        if (x > 2.15 || z > d.d / 2 + 0.4) continue;
        if (x < d.w / 2 + 0.48) occupied = true;
        if (a.hp && z <= d.d / 2 && hasAccess(g, a)) {
            near |= 1 << a.id;
            if (x < 0.93) close |= 1 << a.id;
        }
    }
    // Trigger once on approach, including a second visitor from the far side.
    // Someone beside the doorway cannot hold it open indefinitely.
    const arrived = (near & ~d.near) || (d.travel < travelTicks && (close & ~d.close));
    d.near = near;
    d.close = close;
    if (arrived && d.travel === travelTicks) d.closeAt = g.tick + holdTicks;
    const open = arrived || (occupied && d.direction < 0);
    if (open && d.direction <= 0 && d.travel < travelTicks) {
        d.direction = 1;
        event(g, 'action', d, 'shutter-up', { id: -1, y: 1.25 });
    } else if (d.travel === travelTicks && !occupied && g.tick >= d.closeAt) {
        d.direction = -1;
        event(g, 'action', d, 'shutter-down', { id: -1, y: 1.25 });
    }
    if (!d.direction) return;
    d.travel += d.direction;
    const t = d.travel / travelTicks;
    d.y = d.h * t * t * (3 - 2 * t);
    if (d.travel === travelTicks) d.closeAt = g.tick + holdTicks;
    if (d.travel === travelTicks || !d.travel) d.direction = 0;
}

export function yieldGun(g, a) {
    const player = g.actors[g.player], m = g.gun;
    return player.human && player.team === a.team && player.hp && Math.abs(player.y - m.y) < 0.5 &&
        Math.hypot(player.x - m.x, player.z - m.z) < 1.8;
}

// One soldier covers the approach. A second fireteam can replace a casualty.
// Once the main gate falls, resume normal defence of the tanks.
export function depotDuty(g, a) {
    const m = g.gun;
    if (!m || g.world.open || a.team === g.attack || m.user >= 0 || a.crossing || a.perch ||
        g.order?.ids.includes(a.id) || a.escape || a.avoidFire) return false;
    const slot = m.broken ? 2 : 5;
    if (a.id % 8 !== slot || a.role !== (m.broken ? 2 : 0)) return false;
    const first = g.actors[a.team * g.teamSize + slot];
    if (first !== a && first.hp && first.job !== 'airCover' && first.job !== 'order' && !first.escape) return false;
    return m.broken || !yieldGun(g, a);
}
