import { trace, visible } from './world.js';
import { clamp } from './maps.js';

export const airLimit = 2;
const altitude = 34, speed = 19, radius = 15, descent = 1.65;
// Share the scatter plus direct blast margin, without disclosing drop sites.
export const warningRange = radius + 10;
export const payloadPending = f => f.bombs.some(b => !b.spent);

// Use the very same ray for the reticle, the human order and a bot's optics.
// The small offset puts the marker just outside the surface it struck.
export function airTarget(w, a) {
    const y = a.y + a.height * 0.9, c = Math.cos(a.pitch);
    const dx = c * Math.cos(a.yaw), dz = c * Math.sin(a.yaw), dy = Math.sin(a.pitch);
    const distance = trace(w, a.x, y, a.z, dx, dy, dz, 155);
    if (distance >= 155 || distance < 0.2) return null;
    const d = distance - 0.06;
    const mark = { x: a.x + dx * d, y: y + dy * d, z: a.z + dz * d, height: 0 };
    if (Math.abs(mark.x) > 59 || Math.abs(mark.z) > 38 || mark.y >= altitude ||
        !visible(w, a, mark) || trace(w, mark.x, mark.y, mark.z, 0, 1, 0, altitude) < altitude) return null;
    return mark;
}

export function aircraft(f, time) {
    const along = (time - f.arrival) * speed - radius;
    return { x: f.x + f.dx * along, y: altitude, z: f.z + f.dz * along };
}

export function requestFlight(g, a) {
    if (a.role !== 3 || a.climbing || (a.human ? a.slot !== 7 : a.showSlot !== 7 || a.showUntil <= g.time) ||
        g.strikesUsed >= airLimit) return false;
    const mark = airTarget(g.world, a);
    if (!mark) return false;
    const angle = a.yaw + (g.random() - 0.5) * 1.5;
    const f = {
        x: mark.x, z: mark.z, dx: Math.cos(angle), dz: Math.sin(angle), arrival: g.time + 10,
        team: a.team, owner: a.id, bombs: [],
    };
    // Sample one inner point and several sectors. At map edges reflect
    // outward offsets back into the playable area, keeping the circle intact.
    const count = 4 + Math.floor(g.random() * 3);
    for (let i = 0; i < count; i++) {
        const theta = angle + (i + g.random() * 0.48) * 2 * Math.PI / (count - 1);
        const r = i ? radius * (0.46 + 0.54 * g.random()) : 3 * g.random();
        let x = Math.cos(theta) * r, z = Math.sin(theta) * r;
        if (Math.abs(f.x + x) > 59) x = -x;
        if (Math.abs(f.z + z) > 38) z = -z;
        f.bombs.push({ tx: f.x + x, tz: f.z + z, along: x * f.dx + z * f.dz });
    }
    f.bombs.sort((a, b) => a.along - b.along);
    for (const [i, b] of f.bombs.entries()) {
        b.drop = f.arrival + i * 1.32 / (count - 1);
        const at = aircraft(f, b.drop);
        Object.assign(b, { x: at.x, y: at.y - 0.78, z: at.z });
    }
    g.flights.push(f);
    g.strikesUsed++;
    g.lastStrike = g.time;
    return true;
}

// Test each falling object against the current scene. An earlier impact
// can remove a roof before the next object reaches it.
export function flightTick(g, blast) {
    for (let i = g.flights.length - 1; i >= 0; i--) {
        const f = g.flights[i];
        if (g.time < f.arrival) continue;
        for (const b of f.bombs) {
            if (b.spent || g.time < b.drop) continue;
            const from = aircraft(f, b.drop), t = clamp((g.time - b.drop) / descent, 0, 1);
            const dx = (b.tx - from.x) * t + from.x - b.x;
            const dz = (b.tz - from.z) * t + from.z - b.z;
            const dy = (altitude - 0.78) * (1 - t * t) - b.y;
            const length = Math.hypot(dx, dy, dz);
            if (length < 1e-8 && t < 1) continue;
            const hit = length && trace(g.world, b.x, b.y, b.z, dx / length, dy / length, dz / length, length);
            const part = hit < length ? Math.max(0, hit - 0.09) / length : 1;
            b.x += dx * part;
            b.y += dy * part;
            b.z += dz * part;
            if (hit >= length && t < 1) continue;
            b.spent = true;
            blast(g, { kind: 'support', owner: f.owner, formerOwner: f.formerOwner, team: f.team, x: b.x, y: b.y + 0.09, z: b.z });
        }
        if (g.time - f.arrival > 7) g.flights.splice(i, 1);
    }
}

export function flightView(g, a, shared) {
    const optic = !g.botsOnly && a.hp && a.role === 3 && a.slot === 7;
    return {
        remainingCalls: airLimit - g.strikesUsed,
        airMark: optic && g.strikesUsed < airLimit && airTarget(g.world, a) || null,
        flights: shared?.flights ?? g.flights.map(f => ({
            ...f, warningRadius: payloadPending(f) ? warningRange : 0,
            bombs: f.bombs.filter(b => !b.spent && g.time >= b.drop).map(b => ({ ...b })),
        })),
    };
}
