import { wrap } from './maps.js';
import { bores, east, overlook, saddle } from './frostpass.js';
import { focusHeight, visible, withinReach } from './world.js';

const teamRadius = 20;
const stepRange = 6;
const quietRange = 2;
const halfView = 1.35;

// Keep optical identification separate from hearing and from the geometry
// checks used for navigation, physical interaction and cover tests.
export function inView(w, a, b) {
    // At the depot gun a silhouette against either dark portal is not an
    // identification. Apply this before target selection AND while tracking.
    // The ridge above, incoming grenades and nearby infantry keep normal sight.
    if (w.pass && !a.human && b.hp != null && b.y < saddle.lip && b.x < east + 4 &&
        (a.mounted || (a.job === 'gunner' && a.y >= overlook[3] &&
            (a.x - overlook[0]) ** 2 + (a.z - overlook[1]) ** 2 < 4))) {
        // Project targets beyond the far entrance onto the visible portal.
        // At the near end, allow for someone stepping sideways into daylight.
        const z = b.x < east ? a.z + (b.z - a.z) * (a.x - east) / (a.x - b.x) : b.z;
        const out = Math.max(0, b.x - east);
        for (const bore of bores) {
            const side = Math.max(0, Math.abs(z - bore.z) - bore.width / 2);
            if (out * out + side * side < 16) return false;
        }
    }
    const dx = b.x - a.x, dz = b.z - a.z, dy = b.y - a.y;
    const dark = w.site.mood === 'night' || w.site.mood === 'ember' || a.y < -1 || b.y < -1;
    const flat = dx * dx + dz * dz;
    if (flat + dy * dy > (dark ? 75 ** 2 : 150 ** 2)) return false;
    if (flat && Math.abs(wrap(Math.atan2(dz, dx) - a.yaw)) > halfView) return false;
    const pitch = Math.atan2(focusHeight(b) - a.y - a.height * 0.9, Math.sqrt(flat));
    return Math.abs(pitch - a.pitch) <= 1.12;
}

// A map report is a frozen observation, never a reference to a moving actor.
export function reportContact(g, observer, target) {
    (g.contacts ??= [[], []])[observer.team][target.id] = {
        x: target.x, y: target.y, z: target.z, at: g.time, life: target.life, id: target.id,
    };
}

export function mapContacts(g) {
    return (g.contacts || [[], []]).map((reports, team) => {
        if (!g.botsOnly && team !== g.team) return [];
        return reports.filter(r => g.time - r.at < 30 && g.actors[r.id].life === r.life);
    });
}

export function seesEnemy(g, a, b) {
    return b.hp > 0 && b.team !== a.team && b.shield <= g.time && b.disguise <= g.time &&
        inView(g.world, a, b) && visible(g.world, a, b);
}

function accompanied(g, a) {
    return g.actors.some(b => b !== a && b.team === a.team && b.hp &&
        (b.x - a.x) ** 2 + (b.z - a.z) ** 2 + (b.y - a.y) ** 2 <= teamRadius ** 2);
}

// Accumulate ground travel in the worker. Muting the mixer, pausing a
// rendered pose or switching cameras must never change who heard a step.
export function groundStep(g, source, travel) {
    if (!source.hp || source.vy || source.prone || source.speed < 0.55) return;
    const stride = (0.95 + 0.34 * Math.min(source.speed, 8.6)) * (source.height < 1.5 ? 0.85 : 1);
    source.footPhase += 2 * travel / stride;
    if (source.footPhase < 1) return;
    source.footPhase %= 1;
    // A crouched scout moves at 3 m/s. Quiet movement never hides a visible body.
    const quiet = source.role === 4 && source.speed <= 3.01;
    for (const a of g.actors) {
        if (a.human || !a.hp || a.team === source.team || a.target || a.crossing || a.climbing ||
            a.using || a.escape || a.listenAfter > g.time) continue;
        const dx = source.x - a.x, dz = source.z - a.z, dy = source.y - a.y;
        const d2 = dx * dx + dz * dz + dy * dy;
        if (d2 >= stepRange ** 2 || (quiet && d2 > quietRange ** 2) || (a.y < -1) !== (source.y < -1)) continue;
        const yaw = Math.atan2(dz, dx);
        if (Math.abs(wrap(yaw - a.yaw)) < 0.07 || accompanied(g, a)) continue;
        // A wall muffles distant steps. Smoke alone does not stop sound.
        if (d2 > 4 ** 2 && !withinReach(g.world, a, source)) continue;
        // Store only the bearing at contact, never an identity or a live position.
        a.listen = { yaw, from: g.time + 0.12, until: g.time + 1.12 };
        a.listenAfter = g.time + 2.4;
    }
}

export function listenYaw(g, a) {
    const cue = a.listen;
    if (!cue) return;
    if (cue.until < g.time || a.using || accompanied(g, a)) {
        a.listen = null;
        return;
    }
    if (g.time >= cue.from) return cue.yaw;
}
