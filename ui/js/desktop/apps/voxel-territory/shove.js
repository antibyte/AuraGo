import { tryLedgeFall } from './ledge.js';
import { startTumble } from './pressure.js';
import { event } from './rules.js';
import { clear, floorAt, withinReach } from './world.js';

// Check the whole footprint along the outgoing path. This includes gaps
// blasted through a storey and excludes a drop behind a wall or window post.
function openDrop(w, b, dx, dz) {
    for (let n = 1; n <= 10; n++) {
        const x = b.x + dx * n * 0.15, z = b.z + dz * n * 0.15;
        if (!clear(w, x, z, b.y, 0.34, b.height)) return false;
        if (floorAt(w, x, z, b.y, false, 0.34) < b.y - 1.65 &&
            clear(w, x, z, b.y - 0.5, 0.34, b.height)) return true;
    }
    return false;
}

// An intended target comes only from the bot's current, verified sighting.
// The closest body intercepts the attempt, even if protected or friendly.
export function shove(g, a, intended) {
    if (!a.hp || a.shock || a.mounted || a.climbing || a.prone || a.lean ||
        a.shovedAt + 1.25 > g.time || a.next > g.time || Math.abs(a.vy) > 0.1) return false;
    const cos = Math.cos(a.yaw), sin = Math.sin(a.yaw);
    let b, distance = 1.65;
    for (const other of g.actors) {
        if (!other.hp || other === a || Math.abs(other.y - a.y) > 0.62) continue;
        const x = other.x - a.x, z = other.z - a.z, forward = x * cos + z * sin;
        if (forward < 0.08 || forward > distance || Math.abs(x * sin - z * cos) > 0.47) continue;
        const d = Math.hypot(x, z);
        if (d >= distance || forward < d * 0.8 || !withinReach(g.world, a, other)) continue;
        b = other;
        distance = d;
    }
    if (b && (b.shield > g.time || b.shock || b.climbing || b.mounted || b.prone ||
        (b.team === a.team && (!g.friendly || intended)))) b = null;
    if (intended && (intended !== b || b.disguise > g.time || Math.abs(b.vy) > 0.1)) return false;
    if (b) {
        const dx = (b.x - a.x) / distance, dz = (b.z - a.z) / distance;
        const yaw = Math.atan2(dz, dx);
        if (!tryLedgeFall(g, b, a, yaw)) {
            if (intended && !openDrop(g.world, b, dx, dz)) return false;
            b.shock = { topple: true, owner: a.id, vx: dx * 6.8, vz: dz * 6.8, remaining: 2.25 };
            startTumble(g, b, 2.85, yaw + Math.PI);
        }
        a.disguise = 0;
        b.scan = 0;
        b.focusMine = b.perch = null;
    }
    a.shovedAt = g.time;
    a.next = g.time + 0.44;
    a.shield = 0;
    a.using = a.zoom = false;
    event(g, 'action', a, b ? 'shove' : 'reach');
    return true;
}
