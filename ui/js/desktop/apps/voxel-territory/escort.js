import { clamp, dist, wrap } from './maps.js';
import { event, points } from './rules.js';
import { trace, rebuild } from './world.js';
import { ignite } from './heat.js';
import { roadHeight, vessels } from './frostpass.js';
import { insideConvoy } from './convoy.js';
import { seconds } from './fieldwork.js';

export const escortRadius = 4.5;
export const repairRadius = 3.65;
export const plantRadius = 3;
export const fuseSeconds = 12;
export const hullStrength = 100;

export function startLeg(o, previous) {
    if (o.kind === 'demolish') {
        o.parked = { ...previous, moving: false };
        return;
    }
    const length = o.path.slice(1).reduce((d, [x, z], i) =>
        d + Math.hypot(x - o.path[i][0], z - o.path[i][1]), 0);
    Object.assign(o, {
        tank: true, y: roadHeight(o.x), integrity: previous?.integrity ?? hullStrength, length, travel: 0,
        odometer: previous?.odometer ?? 0,
        service: previous?.service || 0, broken: !!previous?.broken,
        yaw: previous?.yaw ?? Math.atan2(o.path[1][1] - o.z, o.path[1][0] - o.x),
    });
}

// A line to the hull must hit the vehicle first. This also rejects blasts
// on the tunnel roof and behind a solid object before any scenery is cut.
export function hullContact(w, from, y) {
    const t = w.convoy;
    if (!t) return false;
    const dx = t.x - from.x, dy = t.y + 1.14 - y, dz = t.z - from.z;
    const d = Math.hypot(dx, dy, dz) || 0.001;
    const hit = {};
    const distance = trace(w, from.x, y, from.z, dx / d, dy / d, dz / d, d, hit);
    return hit.box?.kind === 'convoy' ? distance : false;
}

// Command speaks to both sides, including the stopwatch return leg.
// Emit only when the objective changes state, never on a repair tick.
export function missionRadio(g, order, counter) {
    const { x, y = 0, z } = g.objective;
    for (const team of [0, 1]) {
        event(g, 'radio', { id: -1, x, y, z, team }, team === g.attack ? order : counter, { command: true });
    }
}

// Test the rotated hull at road height, including the space between tracks.
// A mine on a different level or beside the vehicle must not fire remotely.
export function tankOnMine(g, mine) {
    const o = g.objective, t = g.world.convoy;
    return o.tank && !o.broken && o.fired === undefined && mine.team !== g.attack && t?.tank &&
        Math.abs(mine.y - roadHeight(mine.x)) < 0.4 && insideConvoy(t, mine.x, mine.z, mine.y - 0.26, 0.4, 0);
}

export function objectiveImpact(g, p, owner) {
    const o = g.objective;
    if (o.tank && !o.broken && o.fired === undefined && owner.team !== g.attack &&
        (p.kind === 'launcher' || p.kind === 'mortar' || p.kind === 'mine') && dist(o, p) < 6) {
        let loss;
        if (p.kind === 'mine') {
            if (!tankOnMine(g, p)) return;
            loss = hullStrength / 5;
        } else {
            const d = hullContact(g.world, p, p.y);
            if (d === false || d >= 2.8) return;
            loss = (p.kind === 'launcher' ? 56 : 43) * clamp((2.8 - d) / 2.25, 0, 1);
        }
        o.integrity = Math.max(0, o.integrity - Math.ceil(loss));
        if (!o.integrity) {
            o.broken = true;
            o.moving = false;
            o.service = 0;
            points(g, owner, 5);
            missionRadio(g, 'tank-repair', 'tank-stop');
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

// Share service range and physical access with the HUD. A player on a
// roof, below the tunnel or behind a wall cannot work through it.
export function vehicleAccess(world, o, a) {
    if (!a.hp || a.climbing || Math.abs(a.y - (o.y ?? 0)) > (o.tank ? 0.65 : 1)) return 'blocked';
    const d = dist(a, o);
    if (d > escortRadius) return 'outside';
    if (hullContact(world, a, a.y + a.height * 0.6) === false) return 'blocked';
    return d <= (o.tank ? repairRadius : 3) ? 'service' : 'escort';
}

// A damaged convoy stays on its route. Field repairs never reset its waypoint.
export function serviceVehicle(g, o, dt) {
    o.worker = undefined;
    if (o.protectedUntil > g.time) return false;
    const worker = g.actors.find(
        (a) =>
            a.hp &&
            a.using &&
            !a.task && !a.scan && !a.climbing &&
            vehicleAccess(g.world, o, a) === 'service' &&
            (o.broken ? a.team === g.attack && a.role === 2 : a.team !== g.attack && (a.role === 4 || a.role === 2)),
    );
    o.worker = worker?.id;
    if (!worker) {
        if (!o.broken) o.service = Math.max(0, (o.service || 0) - dt / 3);
        return !!o.broken;
    }
    o.service = (o.service || 0) + (o.broken ? dt / seconds.wagon : dt * (worker.boost > g.time ? 1.8 : 1) / 3);
    if (o.service >= 1 - 1e-8) {
        o.broken = !o.broken;
        o.service = 0;
        if (!o.broken) o.protectedUntil = g.time + 35;
        points(g, worker, o.broken ? 5 : 3);
        if (o.broken) missionRadio(g, 'wagon-repair', 'wagon-stop');
        else event(g, 'radio', worker, 'done');
    }
    return !!o.broken;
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
        if (a.team !== g.attack) continue;
        const access = vehicleAccess(g.world, o, a);
        if (access !== 'escort' && access !== 'service') continue;
        escort = a;
        if (a.role === 2 && a.using && !a.task && !a.scan && access === 'service') engineer = a;
    }
    o.working = !!escort;
    if (o.broken) {
        o.worker = engineer?.id;
        if (!engineer) return false;
        o.service = Math.min(1, o.service + dt / seconds.tank + 1e-12);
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
    const delta = Math.min(left, dt * 0.63);
    o.yaw += clamp(wrap(Math.atan2(dz, dx) - o.yaw), -dt * 0.9, dt * 0.9);
    o.travel += delta;
    o.odometer += delta;
    o.moving = true;
    o.x += dx * delta / left;
    o.z += dz * delta / left;
    o.y = roadHeight(o.x);
    g.progress = Math.min(0.999, o.travel / o.length);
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
            rebuild(g.world, true);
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
        a.using && !a.climbing && !a.scan && (!a.task || a.task.target === o) &&
        Math.abs(a.y) < 0.6 && dist(o, a) <= plantRadius);
    o.working = !!engineer;
    if (!engineer || o.planter !== engineer.id || o.life !== engineer.life) o.arm = 0;
    if (engineer) {
        o.planter = engineer.id;
        o.life = engineer.life;
        if (activate(g, engineer, 'bomb', o)) {
            o.arm = 0;
            points(g, engineer, 5);
        } else o.arm = engineer.task ? 1 - (engineer.task.until - g.time) / seconds.bomb : 0;
    }
    g.progress = o.arm * 0.5;
    return false;
}
