import { clamp, dist, wrap } from './maps.js';
import { event, points } from './rules.js';
import { clear, trace, rebuild } from './world.js';
import { placeConvoy, separateTank } from './convoy.js';
import { ignite } from './heat.js';
import { vessels } from './frostpass.js';

export const escortRadius = 4.5;
export const repairRadius = 3.65;
export const plantRadius = 3;
export const fuseSeconds = 6;
export const hullStrength = 100;

export function startLeg(o, previous) {
    if (o.kind === 'demolish') {
        o.parked = { ...previous, moving: false };
        return;
    }
    const length = o.path.slice(1).reduce((d, [x, z], i) =>
        d + Math.hypot(x - o.path[i][0], z - o.path[i][1]), 0);
    Object.assign(o, {
        tank: true, integrity: previous?.integrity ?? hullStrength, length, travel: 0,
        service: previous?.service || 0, broken: !!previous?.broken,
        yaw: previous?.yaw ?? Math.atan2(o.path[1][1] - o.z, o.path[1][0] - o.x),
    });
}

// A line to the hull must hit the vehicle first. This also rejects blasts
// on the tunnel roof and behind a solid object before any scenery is cut.
export function hullContact(w, from, y) {
    const t = w.convoy;
    if (!t?.tank) return false;
    const dx = t.x - from.x, dy = 1.14 - y, dz = t.z - from.z;
    const d = Math.hypot(dx, dy, dz) || 0.001;
    const hit = {};
    const distance = trace(w, from.x, y, from.z, dx / d, dy / d, dz / d, d, hit);
    return hit.box?.kind === 'convoy' ? distance : false;
}

export function objectiveImpact(g, p, owner) {
    const o = g.objective;
    if (o.tank && !o.broken && o.fired === undefined && owner.team !== g.attack &&
        (p.kind === 'launcher' || p.kind === 'mortar') && dist(o, p) < 6) {
        const d = hullContact(g.world, p, p.y);
        if (d === false || d >= 2.8) return;
        const loss = (p.kind === 'launcher' ? 56 : 43) * clamp((2.8 - d) / 2.25, 0, 1);
        o.integrity = Math.max(0, o.integrity - Math.ceil(loss));
        if (!o.integrity) {
            o.broken = true;
            o.moving = false;
            o.service = 0;
            points(g, owner, 5);
        }
    }
    if (o.kind === 'demolish' && p.depot && p.team === g.attack) {
        o.detonated = g.time;
        o.owner = p.owner;
    }
}

export function atDepot(g, p) {
    return g.objective.kind === 'demolish' && !g.objective.detonated && Math.abs(p.y) < 0.75 &&
        (dist(p, g.objective) <= plantRadius || vessels.some(([x, z]) => Math.hypot(p.x - x, p.z - z) < 3.65));
}

export function escortStep(g, dt, blast) {
    const o = g.objective;
    o.moving = false;
    if (o.fired !== undefined) {
        if (g.time >= o.fired + 0.24) {
            const [x, z] = g.world.site.gate;
            blast(g, { kind: 'bomb', owner: o.driver, team: g.attack, x: x - 0.86, y: 1.91, z });
            return true;
        }
        return false;
    }
    let escort = null, engineer = null;
    for (const a of g.actors) {
        if (a.team !== g.attack || !a.hp || a.climbing || Math.abs(a.y) > 0.65 ||
            dist(a, o) > escortRadius || hullContact(g.world, a, a.y + a.height * 0.6) === false) continue;
        escort = a;
        if (a.role === 2 && a.using && dist(a, o) <= repairRadius) engineer = a;
    }
    o.working = !!escort;
    if (o.broken) {
        if (!engineer) return false;
        o.service = Math.min(1, o.service + dt / 4.5);
        o.integrity = Math.round(o.service * hullStrength);
        if (o.service >= 1) {
            o.broken = false;
            o.service = 0;
            points(g, engineer, 3);
            event(g, 'radio', engineer, 'done');
        }
        return false;
    }
    if (!escort) return false;
    const [tx, tz] = o.path[o.part];
    const dx = tx - o.x, dz = tz - o.z, left = Math.hypot(dx, dz);
    const delta = Math.min(left, dt * 0.32);
    o.yaw += clamp(wrap(Math.atan2(dz, dx) - o.yaw), -dt * 0.9, dt * 0.9);
    o.travel += delta;
    o.moving = true;
    o.x += dx * delta / left;
    o.z += dz * delta / left;
    g.progress = Math.min(0.999, o.travel / o.length);
    placeConvoy(g.world, o);
    for (const a of g.actors) if (a.hp) separateTank(g.world, a, clear);
    if (left > delta + 1e-6 || ++o.part < o.path.length) return false;
    if (!g.stage) return true;
    o.moving = false;
    o.fired = g.time;
    o.driver = escort.id;
    event(g, 'launch', escort, 'tank', { x: o.x + 3.15, y: 1.91, z: o.z });
    return false;
}

// Use a real charge, including ordinary engineer disarming, inventory and
// cooldown. Trigger the two reservoirs in sequence before the result screen.
export function depotStep(g, dt, activate, blast) {
    const o = g.objective;
    if (o.detonated) {
        if (!o.blown) {
            o.blown = true;
            for (const part of g.world.pass.tanks) part.gone = true;
            rebuild(g.world);
        }
        while ((o.explosions || 0) < vessels.length && g.time - o.detonated >= (o.explosions || 0) * 0.37) {
            const [x, z] = vessels[o.explosions || 0];
            o.explosions = (o.explosions || 0) + 1;
            ignite(g.world, { x, z, y: 0, w: 0, fuel: true }, g.time);
            blast(g, { kind: 'fuel', owner: o.owner, team: g.attack, x, y: 1.4, z });
        }
        g.progress = 1;
        return g.time - o.detonated >= 2.4;
    }
    const charge = g.devices.find(m => m.depot);
    if (charge) {
        o.fuse = charge.until;
        o.working = true;
        g.progress = 1 - 0.5 * (charge.until - g.time) / fuseSeconds;
        return false;
    }
    o.fuse = 0;
    const engineer = g.actors.find(a => a.team === g.attack && a.hp && a.role === 2 &&
        a.using && !a.climbing && Math.abs(a.y) < 0.6 && dist(o, a) <= plantRadius);
    o.working = !!engineer;
    if (!engineer || o.planter !== engineer.id || o.life !== engineer.life) o.arm = 0;
    if (engineer) {
        o.planter = engineer.id;
        o.life = engineer.life;
        o.arm = Math.min(1, o.arm + dt / 3.2);
        if (o.arm >= 1 && activate(g, engineer, 'bomb', o)) {
            o.arm = 0;
            points(g, engineer, 5);
        }
    }
    g.progress = o.arm * 0.5;
    return false;
}
