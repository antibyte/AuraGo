import { treatment } from './fieldwork.js';
import { rank, clamp, arena } from './maps.js';
import { profile } from './loadout.js';
import { crawlDelay, haltCrawl } from './crawl-pace.js';
import { woundFall } from './wound-fall.js';

export const ACCURACY = 5,
    SENSE = 6,
    REVIVE_TIME = 30,
    RESPAWN_DELAY = 10;
export const chargeTimes = [20, 45, 30, 40, 30];
export const emptySkills = () => [0, 0, 0, 0, 0, 0, 0];

export function event(g, type, a, code = '', extra = {}) {
    if (g.events.length < 120)
        g.events.push({ type, code, id: a.id, x: a.x, y: a.y, z: a.z, team: a.team, time: g.time, ...extra });
}

// Include all five classes and both shared tracks, independent of loadout.
export const serviceGrade = xp => xp.reduce((sum, value) => sum + rank(value), 0);

export function points(g, a, amount, skill = a.role) {
    if (arena(g.mode)) return;
    const before = a.xp[skill];
    a.points += amount;
    a.xp[skill] = Math.max(0, before + amount);
    if (a.human && rank(a.xp[skill]) > rank(before)) {
        event(g, 'promotion', a, skill, { stars: rank(a.xp[skill]), grade: serviceGrade(a.xp) });
    }
}

export function health(g, a) {
    const medics = g.actors.filter((b) => b.team === a.team && b.role === 1).length;
    a.base = Math.min(125, 100 + 10 * medics) + (rank(a.xp[SENSE]) >= 3 ? 15 : 0);
    a.max = a.role === 1 ? Math.floor(a.base * 1.12) : a.base;
    if (a.hp > a.max) a.hp = a.max;
}

export function refresh(g, a) {
    // Participation is sampled per life. Waiting and friendly contact grant nothing.
    if (g.time >= a.review) {
        if (a.dealt) points(g, a, !a.taken ? 2 : a.frag ? 8 : 5, SENSE);
        a.dealt = a.taken = a.frag = false;
        a.review += 30;
        health(g, a);
    }
    if (a.role === 1 && a.hp < a.max) a.hp = Math.min(a.max, a.hp + (a.hp < a.base ? 3 : 2));
}

// Death starts an individual clock. Repeated inputs cannot move the deadline.
export function joinWave(g, a) {
    if (!a.down) return;
    const at = Math.min(a.down, g.time);
    haltCrawl(a, at);
    a.down = 0;
    a.pain = null;
    a.respawn = g.mode === 'survival' ? 0 : at + RESPAWN_DELAY;
    if (a.human && g.order?.code === 'medic') g.order = null;
}

export function incapacitate(g, b, attacker, head) {
    b.task = b.focusMine = null;
    b.scan = 0;
    b.hp = 0;
    // A revive starts where the casualty landed. Do not retain a reservation
    // on a ladder that another actor might already be descending.
    if (b.rungs || b.climbing || b.crossing) {
        b.climbing = false;
        b.rungs = b.crossing = b.perch = b.landingAt = b.topOut = b.way = null;
        b.landingDelay = 0;
    }
    if (!b.shock?.topple) b.fall = { from: b.hitYaw, speed: b.speed, vy: b.vy, using: b.using };
    b.response = b.pain = null;
    b.defense = null;
    b.down = g.time + REVIVE_TIME;
    b.respawn = 0;
    b.deaths++;
    const delay = crawlDelay(b);
    b.crawlAt = delay ? g.time + delay : 0;
    b.speed = 0;
    b.using = false;
    b.disguise = b.disguiseTime = 0;
    b.uniformTaken = false;
    b.lean = 0;
    b.integrity = 40;
    b.slot = b.launcherOnly ? 5 : 3;
    if (b.launcherOnly) joinWave(g, b);
    b.headshot = head;
    b.reserved = 0;
    if (attacker) {
        if (b.team !== attacker.team) {
            attacker.kills++;
            attacker.frag = true;
            g.score[attacker.team]++;
            points(g, attacker, head ? 5 : 3, ACCURACY);
            if (attacker.role === 0 || attacker.role === 4) points(g, attacker, 3);
        } else points(g, attacker, -6, ACCURACY);
    }
    if (arena(g.mode)) {
        // Remember the location even if the actor respawns before time expires.
        const losses = g.lastLoss ??= [];
        losses[b.team] = { x: b.x, y: b.y, z: b.z, at: g.time };
    }
    event(g, 'down', b, head ? 'headshot' : '', { by: attacker?.id });
}

export function damage(g, b, attacker, zone, range) {
    const head = zone === 'head';
    const scale = clamp(1 - (range - 15) / 95, 0.58, 1);
    let loss = profile(attacker).power * (attacker.role === 4 && attacker.slot === 3 ? Math.max(0.92, scale) : scale);
    if (head) {
        loss = Math.max(50, loss * 2) * (b.helmet ? 0.8 : 1);
        b.helmet = false;
    } else if (zone === 'legs') loss *= 0.72;
    const upright = b.hp && b.height >= 1.6 && !b.climbing && !b.shock && !b.mounted && Math.abs(b.vy) < 0.25;
    suffer(g, b, attacker, loss, head, attacker);
    if (upright && !head && !b.hp && b.down) {
        const plan = woundFall(g, b);
        if (plan) b.fall.wound = plan;
    }
}

export function suffer(g, b, attacker, loss, head, source, fatal = false, paid = 0) {
    if (b.braced > g.time) loss *= b.role === 1 ? 0.5 : 0.65;
    const amount = fatal ? b.hp : Math.round(loss) - paid;
    if (amount <= 0) return paid;
    b.hp = Math.max(0, b.hp - amount);
    b.hitAt = g.time;
    b.directional = Math.hypot(source.z - b.z, source.x - b.x) > 0.05;
    b.hitYaw = Math.atan2(source.z - b.z, source.x - b.x);
    b.alert = g.time + 2;
    if (!attacker) b.taken = true;
    else if (attacker.team !== b.team) {
        b.taken = attacker.dealt = true;
        if (head) attacker.heads++;
    }
    if (!b.hp) {
        incapacitate(g, b, attacker, head);
        if (fatal) joinWave(g, b);
    }
    return paid + amount;
}

// Bent medics lean well beyond the upright cylinder. Sweep overlapping
// volumes from the feet to the helmet, keeping the nearest unobstructed hit.
// The hit test already knows the exact head centre, including lean, prone
// offset and the medic's kneel. Save only a candidate until all nearer
// actors have shortened the ray. A direct hit takes priority over a flyby.
function nearHead(trace, b, t, rx, ry, rz) {
    if (t <= 0 || rx * rx + ry * ry + rz * rz >= 0.25) return;
    trace.headRange = t;
    trace.headPan = clamp((rz * Math.cos(b.yaw) - rx * Math.sin(b.yaw)) * 2.4, -0.85, 0.85);
}

function medicContact(a, b, dx, dy, dz, range, bend, trace) {
    const patient = b.task.target;
    const x = patient.x - b.x, z = patient.z - b.z;
    const distance = Math.hypot(x, z);
    const yaw = distance > 0.08 ? Math.atan2(z, x) : b.yaw;
    const back = clamp(0.73 - distance, 0, 0.52) * bend;
    const eye = a.y + a.height * 0.9 - b.y;
    const head = b.height < 1.6 ? 1.17 : 1.59;
    let zone;
    function sphere(forward, h, radius, part) {
        const u = b.x - a.x + (forward - back) * Math.cos(yaw);
        const v = b.z - a.z + (forward - back) * Math.sin(yaw);
        const t = dx * u + dy * (h - eye) + dz * v;
        if (trace && part === 'head') nearHead(trace, b, t, dx * t - u, dy * t + eye - h, dz * t - v);
        const disc = radius * radius - (u - t * dx) ** 2 - (h - eye - t * dy) ** 2 - (v - t * dz) ** 2;
        if (disc < 0 || t <= 0) return;
        const entry = Math.max(0, t - Math.sqrt(disc));
        if (entry >= range) return;
        range = entry;
        zone = part;
    }
    sphere(-0.15 * bend, 0.2, 0.245, 'legs');
    sphere(0.13 * bend, 0.54 - bend * 0.31, 0.235, 'legs');
    sphere(0, head * 0.51 * (1 - bend) + 0.43 * bend, 0.28, 'body');
    sphere(0.24 * bend, head * 0.68 * (1 - bend) + 0.56 * bend, 0.27, 'body');
    sphere(0.44 * bend, head * 0.82 * (1 - bend) + 0.66 * bend, 0.25, 'body');
    sphere(0.07 + 0.61 * bend, head + (0.79 - head) * bend, 0.2, 'head');
    return zone ? { zone, range } : null;
}

// Intersect the actual pose, including the forward offset of a prone head.
// Return the closest contact before scenery or another closer player.
export function contactZone(a, b, dx, dy, dz, range, trace) {
    const bend = treatment(b);
    if (bend) return medicContact(a, b, dx, dy, dz, range, bend, trace);
    const flat = b.height < 1;
    const crouched = b.height < 1.6;
    const cos = Math.cos(b.yaw),
        sin = Math.sin(b.yaw);
    const eye = a.y + a.height * 0.9 - b.y;
    const rx = b.x - a.x,
        rz = b.z - a.z;
    const h = flat ? 0.29 : crouched ? 1.17 : 1.59;
    const offset = flat ? 1.56 : 0.07;
    const x = rx + offset * cos - b.lean * sin,
        z = rz + offset * sin + b.lean * cos;
    const t = x * dx + (h - eye) * dy + z * dz;
    if (trace) nearHead(trace, b, t, dx * t - x, dy * t + eye - h, dz * t - z);
    const disc = 0.192 ** 2 - ((x - dx * t) ** 2 + (h - eye - dy * t) ** 2 + (z - dz * t) ** 2);
    let zone;
    if (disc >= 0 && t > 0 && t - Math.sqrt(disc) < range) {
        range = Math.max(0, t - Math.sqrt(disc));
        zone = 'head';
    }
    // A horizontal capsule for prone figures, a vertical one otherwise.
    const forward = flat ? dx * cos + dz * sin : dy;
    const origin = flat ? rx * cos + rz * sin : -eye;
    const side = flat ? rx * sin - rz * cos : rx;
    const top = flat ? 0.26 - eye : rz;
    const u = flat ? dx * sin - dz * cos : dx,
        v = flat ? dy : dz;
    const length = u * u + v * v;
    const dot = side * u + top * v;
    const radius = flat ? 0.255 : 0.345;
    const d = dot * dot - length * (side * side + top * top - radius * radius);
    if (d >= 0) {
        const root = Math.sqrt(d);
        let lo = length ? (dot - root) / length : -Infinity;
        let hi = length ? (dot + root) / length : Infinity;
        const height = flat ? 1.38 : h - 0.15;
        if (Math.abs(forward) > 1e-8) {
            const start = origin / forward,
                end = (origin + height) / forward;
            lo = Math.max(lo, Math.min(start, end));
            hi = Math.min(hi, Math.max(start, end));
        } else if (-origin < 0 || -origin > height) hi = -1;
        if (hi > 0 && lo <= hi && lo < range) {
            range = Math.max(0, lo);
            zone = forward * range - origin < height * 0.46 ? 'legs' : 'body';
        }
    }
    return zone ? { zone, range } : null;
}
