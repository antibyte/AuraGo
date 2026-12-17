import { clamp, wrap } from './maps.js';
import { inView } from './perception.js';
import { visible } from './world.js';

// Match the centre of the fallen collision shape in line-of-sight queries.
export const fallenPoint = b => ({ x: b.x, y: b.y, z: b.z, height: 0.19 / 0.7 });

function available(g, a) {
    return a.hp > 0 && !a.human && !a.launcherOnly && !a.shock && !a.climbing && !a.crossing &&
        !a.using && !a.perch && !a.escape && !a.avoidFire && !a.passageTrip && !(a.retreat?.until > g.time) &&
        !a.target?.hp && !g.order?.ids.includes(a.id) && a.disguise <= g.time &&
        !['assist', 'order', 'plant', 'repair', 'disable', 'disarm', 'withdraw'].includes(a.job);
}

// Schedule the cue once in match time. The listener, audio settings, decoding
// latency and choice of recording must never affect the simulation.
export function painTick(g, b) {
    if (b.hp || b.down - g.time < 3 || b.shock) return;
    const chance = g.painRandom;
    const pain = b.pain ??= { due: g.time + 1.55 + chance() * 1.45, at: 0 };
    if (g.time < pain.due || g.time - Math.max(b.hitAt, b.fall?.launch?.at ?? 0, b.fall?.slide?.at ?? 0) < 1.25) return;
    pain.at = g.time;
    pain.due = g.time + 9 + chance() * 4;

    // One responder per cry. The location is frozen at emission, even if
    // debris subsequently moves the casualty. Do not share a team sighting.
    const cue = { ...fallenPoint(b), id: b.id, at: pain.at };
    let best, nearest = 5 ** 2;
    for (const a of g.actors) {
        if (a.team === b.team || a.response || !available(g, a) || Math.abs(a.y - b.y) > 1) continue;
        const d2 = (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
        if (d2 > nearest || !visible(g.world, a, cue)) continue;
        best = a;
        nearest = d2;
    }
    if (!best) return;
    cue.slot = best.pistol * 18 >= b.integrity && chance() < 0.5 ? 2 : 1;
    best.response = cue;
}

export function investigating(g, a) {
    const cue = a.response;
    if (!cue) return false;
    const b = g.actors[cue.id];
    if (available(g, a) && b?.down > g.time && !b.hp && b.pain?.at === cue.at && b.team !== a.team &&
        g.time - cue.at < 4.5 && !b.shock && Math.hypot(b.x - cue.x, b.y - cue.y, b.z - cue.z) < 0.25 &&
        visible(g.world, a, cue)) return true;
    a.response = null;
    return false;
}

// A sound can turn a listener. Only a personal sighting can start the
// interaction. Walk up, settle, then use an ordinary, interruptible action.
export function investigate(g, a, dt, act) {
    const cue = a.response;
    const x = cue.x - a.x, z = cue.z - a.z, d = Math.hypot(x, z);
    const turn = d > 0.01 ? wrap(Math.atan2(z, x) - a.yaw) : 0;
    a.yaw = wrap(a.yaw + clamp(turn * 0.36, -4.5 * dt, 4.5 * dt));
    const crouch = d < (a.height === 1.15 ? 1.9 : 1.55);
    if (crouch && a.height !== 1.15) a.stanceUntil = g.time + 0.76;
    a.height = crouch ? 1.15 : 1.75;
    const pitch = Math.atan2(cue.y + 0.19 - a.y - a.height * 0.9, d);
    a.pitch += clamp(pitch - a.pitch, -3.4 * dt, 3.4 * dt);
    if (Math.abs(turn) > 0.65 || !inView(g.world, a, cue)) return [0, 0];
    const speed = clamp((d - 0.88) * 5, 0, 3.25);
    if (d <= 1.14 && a.speed < 0.65 && !a.reload) {
        if (!cue.ready) {
            cue.ready = g.time + 0.23;
            a.slot = cue.slot;
            a.showUntil = 0;
        }
        if (g.time >= cue.ready && Math.abs(turn) < 0.1 && Math.abs(pitch - a.pitch) < 0.08)
            act(g, a, 0, g.actors[cue.id]);
    }
    return d > 0 ? [x * speed / d, z * speed / d] : [0, 0];
}
