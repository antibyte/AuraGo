import { endpoint } from './pressure.js';
import { arena, clamp, dist, rank } from './maps.js';
import { primary, reload, hasFlame } from './loadout.js';
import { activate, mineCount, mineLimit, costFor, previewLanding, arcPreview } from './devices.js';
import { trace, visible, cell } from './world.js';
import { inView, seesEnemy } from './perception.js';
import { hullContact } from './escort.js';
import { softGround } from './verges.js';
import { event } from './rules.js';
import { airLimit, airTarget } from './airstrike.js';
import { canSabotage, reserveCharge } from './demolition.js';

// A bot can switch to its sidearm under pressure. Reload the primary once
// the contact is gone, without repeatedly cancelling a reload in progress.
export function chooseWeapon(g, a) {
    if (a.launcherOnly || a.reload > 0) return;
    const close = a.target && dist(a, a.target) < 8;
    const pistol = (a.pistol || a.spare) && ((!a.ammo && (!a.reserve || close)) || (a.role === 4 && close && a.pistol));
    const jet = close && hasFlame(a) && a.fuel && dist(a, a.target) < (a.slot === 5 ? 7.9 : 7.2);
    const slot = jet ? 5 : close && dist(a, a.target) < (a.slot === 1 ? 1.6 : 1.36) ? 1 : pistol ? 2 : 3;
    if (a.slot !== slot) {
        a.slot = slot;
        a.next = Math.max(a.next, g.time + 0.13);
    }
    if (slot === 1 || slot === 5) return;
    const rounds = slot === 2 ? a.pistol : a.ammo;
    const capacity = slot === 2 ? 8 : primary[a.role].clip;
    if (!rounds || (!a.target && rounds < capacity * 0.33)) reload(a);
}

export function boostMedic(g, a) {
    if (a.role !== 1 || rank(a.xp[1]) < 4 || !a.syringes || a.charge < 1 || g.time < a.skillAt) return false;
    a.syringes--;
    a.braced = g.time + 10;
    a.charge = 0;
    a.slot = 3;
    a.releaseFire = true;
    event(g, 'skill', a, 'medic');
    return true;
}

function friendNear(g, a, location, radius) {
    return g.actors.some(
        (b) =>
            b !== a &&
            b.team === a.team &&
            (b.hp || b.down > g.time) &&
            Math.abs(b.y - location.y) < 3 &&
            dist(b, location) < radius,
    );
}

// Reject a blocked or unsafe option, then fall back to ordinary play.
// A smoke screen is useful in a contested sector or near a casualty.
function attempt(g, a, kind, slot, delay, target) {
    if (!activate(g, a, kind, target)) return false;
    a.deviceAt = g.time + delay;
    a.showSlot = slot;
    a.showUntil = g.time + 0.58;
    return true;
}

// Require a sustained, personal sighting. A new life at the same spot is a new contact.
export function watchForThrow(g, a, b) {
    if (!a.grenades || !b) {
        a.grenadeWatch = null;
        return;
    }
    const watch = a.grenadeWatch;
    if (!watch || watch.id !== b.id || watch.life !== b.life || g.time - watch.seen > 0.55) {
        a.grenadeWatch = { id: b.id, life: b.life, x: b.x, z: b.z, since: g.time, held: g.time, seen: g.time };
        return;
    }
    watch.seen = g.time;
    if (dist(watch, b) > 1.7) {
        watch.x = b.x;
        watch.z = b.z;
        watch.held = g.time;
    }
}

function worthThrowing(g, a, b, landing) {
    const watch = a.grenadeWatch;
    if (Math.abs(b.y - landing.y) > 1.6 || dist(b, landing) > 3.2 ||
        !endpoint(g.world, landing, b.x, b.y + b.height * 0.48, b.z)) return false;
    // A close pair, a gunner, or someone actually holding the objective
    // justifies spending the last grenade. Keep it against passing runners.
    for (const other of g.actors) {
        if (other === b || other.team === a.team || dist(landing, other) > 3.6 ||
            Math.abs(landing.y - other.y) > 1.6 || !seesEnemy(g, a, other)) continue;
        if (endpoint(g.world, landing, other.x, other.y + other.height * 0.48, other.z)) return true;
    }
    const held = g.time - watch.held;
    if (b.mounted || (held > 1 && (b.using || (!arena(g.mode) && dist(b, g.objective) < 4.5)))) return true;
    if (b.speed > 1.4) return false;
    return held >= (a.grenades === 1 ? 4.5 : 2.4) && (b.prone || b.height < 1.5 || b.job === 'cover' || b.job === 'guard');
}

function ranged(g, a, b, d) {
    if (
        a.role === 0 &&
        a.shells &&
        d >= 18 &&
        d <= 36 &&
        a.charge >= costFor('mortar', rank(a.xp[0])) &&
        a.tryAt <= g.time &&
        a.ready <= g.time &&
        Math.cos(a.yaw - Math.atan2(b.z - a.z, b.x - a.x)) > 0.98
    ) {
        const spot = arcPreview(g.world, a, b);
        if (
            spot &&
            dist(spot, b) < 2 &&
            Math.abs(spot.y - b.y) < 2 &&
            !friendNear(g, a, spot, 5) &&
            !g.shells.some((s) => s.team === a.team && s.kind === 'mortar') &&
            attempt(g, a, 'mortar', 6, 11, b)
        )
            return true;
    }
    const heavy = a.role === 0 && !hasFlame(a) && a.rockets && d > 9 && a.charge >= costFor('launcher', rank(a.xp[0]));
    // Let a human field specialist place the last marker. In a bot-only
    // match give the two calls breathing room and avoid friendly clusters.
    if (a.role === 3 && d > 16 && g.strikesUsed < airLimit && g.time >= 25 &&
        (!g.strikesUsed || (g.time - g.lastStrike > 80 && (g.botsOnly || g.role !== 3))) &&
        a.charge >= costFor('support', rank(a.xp[3])) && g.time >= a.ready && g.time >= a.tryAt &&
        Math.cos(a.yaw - Math.atan2(b.z - a.z, b.x - a.x)) > 0.996 && !friendNear(g, a, b, 11)) {
        const pitch = Math.atan2(b.y - a.y - a.height * 0.9, d);
        const mark = airTarget(g.world, { ...a, pitch });
        if (mark && dist(mark, b) < 3) {
            a.pitch = pitch;
            a.showSlot = 7;
            a.showUntil = g.time + 0.58;
            if (attempt(g, a, 'support', 7, 18)) return true;
        }
    }
    const screen =
        a.role === 4 &&
        a.charge >= costFor('smoke', rank(a.xp[4])) &&
        (a.hp < a.max * 0.7 ||
            g.objective.contested ||
            (a.team === g.attack && dist(a, g.objective) < 16) ||
            g.actors.some((p) => p.team === a.team && p.down > g.time && dist(a, p) < 9));
    const item = heavy ? 'launcher' : screen ? 'smoke' : 'grenade';
    if ((!heavy && d > 19) || (!screen && d < 7) || (item === 'grenade' && !a.grenades)) return false;
    if (g.time < a.ready || a.next > g.time || g.time < a.tryAt) return heavy;
    if (item === 'grenade') {
        const watch = a.grenadeWatch;
        if (!watch || watch.id !== b.id || watch.life !== b.life || g.time - watch.seen > 0.55 ||
            g.time - watch.since < (a.grenades === 1 ? 1.65 : 1.05) + a.prefer * 0.38) return false;
    }
    const aligned = Math.cos(a.yaw - Math.atan2(b.z - a.z, b.x - a.x)) > 0.996;
    if (!aligned) return heavy;
    a.tryAt = g.time + 1.1;
    const radius = heavy ? 6.2 : 5;
    const pitch = heavy
        ? Math.atan2(b.y + b.height * 0.52 - a.y - a.height * 0.9, d)
        : clamp((d - 10) * 0.039 - (screen ? 0.16 : 0.08), screen ? -0.27 : -0.34, 0.4);
    const landing = previewLanding(g, a, item, pitch);
    if (
        !landing ||
        dist(landing, b) > (screen ? 8 : 4.7) ||
        (!screen && (dist(a, landing) < radius || friendNear(g, a, landing, radius)))
    )
        return false;
    if (item === 'grenade' && !worthThrowing(g, a, b, landing)) return false;
    if (screen && g.world.smoke.some((f) => dist(f, landing) < 6)) return false;
    if (g.shells.some((s) => s.team === a.team && s.kind === item)) return false;
    // Activation reads the thrower's current pitch. Use the same aim that
    // cleared the teammate check, including the grenade's last bounce.
    const previous = a.pitch;
    a.pitch = pitch;
    if (attempt(g, a, item, item === 'grenade' ? 4 : 5, item === 'grenade' ? 18 : 12)) return true;
    a.pitch = previous;
    return false;
}

// Place equipment only when the bot can see an intact obstruction in
// front of it and its route actually runs toward that obstruction.
function opening(g, a) {
    const kind = a.role === 2 ? 'bomb' : 'satchel';
    if (a.charge < costFor(kind, rank(a.xp[a.role])) || a.y > 0.45 || !a.goal || dist(a, a.goal) < 3) return false;
    const obstacle = g.world.fragile.find(
        (b) =>
            !b.gone &&
            b.kind !== 'prop' &&
            Math.abs(b.x - a.x) < b.w * 0.5 + 1.55 &&
            Math.abs(b.z - a.z) < b.d * 0.5 + 1.55 &&
            dist(b, a.goal) < dist(a, a.goal) &&
            (b.x - a.x) * Math.cos(a.yaw) + (b.z - a.z) * Math.sin(a.yaw) > 0.2 &&
            visible(g.world, a, { x: clamp(a.x, b.x0, b.x1), y: b.y, z: clamp(a.z, b.z0, b.z1), height: 1 }),
    );
    if (!obstacle || friendNear(g, a, a, 4)) return false;
    if (!attempt(g, a, kind, 6, 18)) return !!a.task;
    a.retreat = { x: a.x - 9 * Math.cos(a.yaw), z: a.z - 9 * Math.sin(a.yaw), until: g.time + 3 };
    return true;
}

function readyForGround(g, a) {
    return (
        a.role === 2 &&
        a.y === 0 &&
        !a.target &&
        !a.using &&
        !a.vy &&
        !a.climbing &&
        a.shield <= g.time &&
        !a.reload &&
        a.next <= g.time &&
        a.deviceAt <= g.time &&
        a.charge >= costFor('mine', rank(a.xp[2])) &&
        dist(a, g.objective) < 9 &&
        mineCount(g, a.team) < mineLimit &&
        !g.devices.some((m) => m.team === a.team && dist(m, a) < 4)
    );
}

// A brief detour to an accessible soft tile may interrupt ordinary walking,
// never orders, rescues or construction. Keep the chosen tile until arrival.
export function vergeGoal(g, a) {
    if (!readyForGround(g, a) || a.perch || a.recover || a.avoidFire || a.crossing) return null;
    const w = g.world;
    if (a.job === 'verge') {
        // A stage change or revive can clear the goal between decisions.
        if (!a.goal || g.time >= a.vergeUntil || dist(a, a.goal) < 0.48) {
            a.tryVerge = g.time + 4;
            return null;
        }
        return a.goal;
    }
    if (a.tryVerge > g.time) return null;
    a.tryVerge = g.time + 0.6;
    let goal = null,
        best = 4.8;
    for (let z = Math.round(a.z) - 4; z <= Math.round(a.z) + 4; z++)
        for (let x = Math.round(a.x) - 4; x <= Math.round(a.x) + 4; x++) {
            const d = Math.hypot(x - a.x, z - a.z);
            if (
                d < 0.6 ||
                d >= best ||
                !w.walk[cell(x, z)] ||
                w.level[cell(x, z)] !== 0 ||
                !softGround(g.index, x, 0, z)
            )
                continue;
            const candidate = { x, y: 0, z, height: 0.22 };
            if (dist(g.objective, candidate) >= 8.9 || !visible(w, a, candidate)) continue;
            goal = candidate;
            best = d;
        }
    if (goal) a.vergeUntil = g.time + 1.6;
    return goal;
}

function intercept(g, a, o) {
    const d = dist(a, o);
    if (d < 9 || d > 36 || a.ready > g.time || a.tryAt > g.time) return false;
    const b = { x: o.x, z: o.z, y: o.y, height: 2.2 };
    if (!inView(g.world, a, b) || Math.cos(a.yaw - Math.atan2(o.z - a.z, o.x - a.x)) < 0.995) return false;
    const eye = a.y + a.height * 0.9;
    const contact = hullContact(g.world, a, eye);
    if (contact === false) return false;
    const dy = o.y + 1.14 - eye;
    const fraction = Math.max(0, contact - 0.2) / Math.hypot(d, dy);
    if (!visible(g.world, a, { x: a.x + (o.x - a.x) * fraction, z: a.z + (o.z - a.z) * fraction,
        y: eye + dy * fraction, height: 0 })) return false;
    if (a.shells && d > 16 && (a.id % 8 === 5 || !a.rockets || hasFlame(a))) {
        const spot = arcPreview(g.world, a, b);
        if (spot && dist(spot, b) < 2.8 && spot.y < b.y + 3 && !friendNear(g, a, spot, 5) &&
            attempt(g, a, 'mortar', 6, 9, b)) return true;
    }
    if (hasFlame(a) || !a.rockets || a.charge < costFor('launcher', rank(a.xp[0]))) return false;
    const pitch = Math.atan2(dy, d);
    const spot = previewLanding(g, a, 'launcher', pitch);
    if (!spot || dist(spot, o) > 3.2 || friendNear(g, a, spot, 5)) return false;
    a.pitch = pitch;
    return attempt(g, a, 'launcher', 5, 9);
}

export function useEquipment(g, a) {
    // The launcher is the primary here. The normal steering pass owns firing.
    if (a.launcherOnly) return false;
    if (
        a.climbing ||
        a.using ||
        a.shield > g.time ||
        a.reload ||
        a.slot === 1 ||
        a.disguise > g.time ||
        a.job === 'uniform'
    )
        return false;
    const target = a.target;
    if (a.role === 4) {
        const remote = g.devices.find((m) => m.kind === 'satchel' && !m.formerOwner && m.owner === a.id);
        if (remote && remote.live <= g.time && dist(a, remote) > 6 && !friendNear(g, a, remote, 6)) {
            if (attempt(g, a, 'satchel', 6, 9)) {
                a.retreat = null;
                return true;
            }
        }
    }
    if (a.role === 1 && target && a.hp < a.max * 0.5 && a.job !== 'assist' && boostMedic(g, a)) {
        a.showSlot = 8;
        a.showUntil = g.time + 0.48;
        return true;
    }
    if (g.time < a.deviceAt || a.next > g.time) return false;
    const o = g.objective;
    if (o.tank && !o.broken && a.team !== g.attack && a.role === 0 && intercept(g, a, o)) return true;
    if (a.role === 2 && reserveCharge(g, a)) return false;
    if (a.job === 'breach') {
        if (!target && canSabotage(g, a)) {
            activate(g, a, 'bomb');
            return !!a.task;
        }
        return false;
    }
    if (target) {
        if (!seesEnemy(g, a, target)) return false;
        const d = dist(a, target);
        return ranged(g, a, target, d);
    }
    if (
        (a.role === 2 || a.role === 4) &&
        !a.perch &&
        !['order', 'repair', 'assist', 'post'].includes(a.job) &&
        (a.role !== 4 || !g.devices.some((m) => m.kind === 'satchel' && !m.formerOwner && m.owner === a.id)) &&
        opening(g, a)
    )
        return true;
    if (readyForGround(g, a)) return attempt(g, a, 'mine', 10, 24);
    return false;
}
