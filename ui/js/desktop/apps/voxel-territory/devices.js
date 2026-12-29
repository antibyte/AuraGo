import { bounce, fuse, interval } from './grenade.js';
import { gunBlast } from './placement.js';
import { settleSupplies } from './supplies.js';
import { grenadeAlert } from './evacuation.js';
import { endpoint, pressure, pressureRadius, airRadius, slideBody } from './pressure.js';
import { hold, seconds } from './fieldwork.js';
import { flightTick, flightView, requestFlight } from './airstrike.js';
import { ignite, blastCloud } from './heat.js';
import { atDepot, fuseSeconds, missionRadio, objectiveImpact, tankOnMine } from './escort.js';
import { exposedProps, fractureProp } from './object-damage.js';
import { airstrikePressure, structureTick } from './collapse.js';
import { damageLadders } from './ladder-damage.js';
import { fell } from './timber.js';
import { applyCut, chipAt, breach, streetHeight, burstGlass } from './erosion.js';
import { fragmentRays, chipSurvivors } from './shrapnel.js';
import { rank, clamp, dist } from './maps.js';
import { event, points, SENSE } from './rules.js';
import { spray } from './flamethrower.js';
import { gear, items, LAUNCH_INTERVAL, hasFlame } from './loadout.js';
import { softGround } from './verges.js';
import { floorAt, rebuild, visible, trace, clear, withinReach } from './world.js';
import { opening, vaultBottom } from './passages.js';

export const mineLimit = 10;
export const mineCount = (g, team) => g.devices.filter((m) => m.kind === 'mine' && m.team === team).length;
export const personal = (a, m) => rank(a.xp[SENSE]) >= 4 && dist(a, m) < 4 && Math.abs(a.y - m.y) < 1.25;
export const known = (a, m) => a.team === m.team || m.marked || personal(a, m);
const effects = {
    fuel: [5.4, 122],
    grenade: [4.8, 104],
    launcher: [6, 150],
    mortar: [5, 116],
    bomb: [7, 155],
    satchel: [5.6, 130],
    support: [10, 210],
    mine: [3.35, 126],
};
const costs = { mine: 0.5, bomb: 1, satchel: 0.75, launcher: 1, mortar: 0.6, grenade: 0, smoke: 0.5, support: 1 };
export const costFor = (item, level) => costs[item] * (level >= 3 ? 0.75 : 1);
const pocket = (g, a, kind) => g.devices.find((m) => m.owner === a.id && !m.formerOwner && m.kind === kind);
// The detonator belongs to a charge already on the ground. It remains
// selectable while the next charge is replenishing.
export function emptyExplosive(a, slot, xp, remote) {
    if (slot === 4) return a.grenades ? null : 'grenade';
    const item = items[a.role][slot];
    if (item !== 'bomb' && item !== 'smoke' && !(item === 'satchel' && !remote)) return null;
    return a.charge < costFor(item, rank(xp[a.role])) ? item : null;
}

export function unavailable(g, a, slot) {
    return emptyExplosive(a, slot, a.xp, slot === 6 && a.role === 4 && pocket(g, a, 'satchel'));
}

// Resolve cover before changing connectivity. Every observer sees the same
// world revision, even when a single effect removes several voxel sections.
export function blast(g, p) {
    const w = g.world,
        owner = p.formerOwner ?? g.actors[p.owner];
    const [range, power] = effects[p.kind];
    if (w.pass) objectiveImpact(g, p, owner);
    gunBlast(g, p, range);
    // Resolve the event before casualties, then attach the actual cuts and hit positions.
    const underground = w.tunnel && p.y < 0 && p.y < streetHeight(w, p.x, p.z) - 0.001;
    const trees = underground ? [] : w.trees.filter(a => {
        if (a.gone) return false;
        const x = clamp(p.x, a.x0, a.x1), z = clamp(p.z, a.z0, a.z1), y = clamp(p.y, 0, a.h);
        return Math.hypot(x - p.x, z - p.z, y - p.y) <= range * 0.41 && endpoint(w, p, x, y, z);
    });
    const objects = underground || p.kind === 'mine' ? [] : exposedProps(w, p, range * 0.55, endpoint);
    const masonry = objects.length || underground || p.kind === 'bomb' || p.kind === 'launcher' || p.kind === 'mortar' || p.kind === 'fuel' || p.kind === 'support'
        ? { first: w.cuts.length, air: p.kind === 'support' } : null;
    const strikes = [], splinters = [], rays = fragmentRays(w, p, range);
    const source = { x: p.x, y: p.y, z: p.z, radius: range, code: p.kind };
    if (p.kind === 'launcher' && p.born !== undefined)
        source.flight = { vx: p.vx, vy: p.vy, vz: p.vz, born: p.born, owner: p.owner };
    if (underground && !opening(w.tunnel, p.x, p.z)) source.ceiling = vaultBottom;
    event(g, 'blast', owner, p.kind, { ...source, masonry, strikes, splinters });
    w.blasts.push(blastCloud(source, 0, { source, born: g.time, until: g.time + 2.35 }));
    for (const b of g.actors) {
        if (b.hp ? b.shield > g.time || (b !== owner && !g.friendly && b.team === p.team) : !b.fall) continue;
        const height = b.hp ? b.height : 0.39;
        const y = b.y + height * 0.48;
        const dy = clamp(p.y, b.y, b.y + height) - p.y;
        const d = Math.hypot(b.x - p.x, b.z - p.z, dy);
        if (d >= (p.kind === 'support' ? airRadius : pressureRadius) || !endpoint(w, p, b.x, y, b.z)) continue;
        if (!b.hp) {
            slideBody(g, b, p, d);
            continue;
        }
        const before = b.hp;
        pressure(g, b, owner, p, range, power, d);
        if (b.hp < before) strikes.push({ x: b.x, y, z: b.z, id: b.id, fragment: b.fall?.fragment });
    }
    const destroyed = [], crates = [];
    const reach = range * 0.65;
    for (const b of w.fragile) {
        if (b.gone || b.assembly || (p.kind === 'mine' && !b.fuel) || (p.kind === 'grenade' && b.kind === 'panel')) continue;
        if (p.x + reach < b.x0 || p.x - reach > b.x1 || p.z + reach < b.z0 || p.z - reach > b.z1) continue;
        const x = clamp(p.x, b.x0, b.x1),
            z = clamp(p.z, b.z0, b.z1),
            y = clamp(p.y, b.y, b.y + b.h);
        const distance = Math.hypot(x - p.x, z - p.z, y - p.y);
        if (distance > reach || !endpoint(w, p, x, y, z)) continue;
        if (b.fuel) {
            if (!b.pending) schedule(g, b, owner, 0.11 + 0.055 * distance);
        } else if (b.kind === 'crate') crates.push({ b, distance });
        else destroyed.push(b);
    }
    if (p.kind === 'support') {
        // Only damage present before this bomb can start a remote collapse.
        airstrikePressure(g, p);
        const panes = burstGlass(w, p, g.time);
        if (panes.length) event(g, 'glass', owner, '', { panes });
    }
    const first = w.cuts.length;
    for (const a of trees) fell(g, a, a.x - p.x, a.z - p.z);
    let opened = breach(w, p);
    if (g.gun) g.gun.y = w.pedestal.y = floorAt(w, g.gun.x, g.gun.z);
    for (const hit of objects) {
        const { obj, root } = hit;
        const previous = obj.stress || 0;
        const force = power * (1 - hit.distance / (range * 0.65)) ** 2;
        if (fractureProp(w, hit, force)) opened = true;
        if (obj.wood && obj.stress >= 1) schedule(g, root, owner, 0.24);
        if (!obj.wood && previous < 1.45 && obj.stress >= 1.45)
            ignite(w, { ...root, id: obj.owner, fuel: true }, g.time);
    }
    chipSurvivors(w, p, rays, splinters);
    damageLadders(g, first, destroyed, p);
    if (masonry) {
        masonry.end = w.cuts.length;
        masonry.panels = destroyed.filter((b) => b.kind === 'panel').map((b) => b.id);
    }
    breakCover(g, destroyed, opened);
    settleSupplies(g, p, first);
    for (const { b, distance } of crates) {
        wearCrate(g, b, owner, p.x, Math.round(2.35 * power * (1 - distance / range)));
    }
}

function breakCover(g, destroyed, opened = false) {
    if (!destroyed.length && !opened) return;
    const w = g.world;
    for (const b of destroyed) {
        if (b.gone) continue;
        b.gone = true;
        w.broken.push(b.id);
        if (b.decor?.model !== 'snowman') ignite(w, b, g.time);
    }
    rebuild(w, true);
    for (const b of g.actors) b.way = null;
}
// Use the simulation clock for secondary events, including in bot-only play.
// An object can own at most one pending transition. A direct hit on a hot
// drum supersedes the queued ignition, and a destroyed drum cannot fire twice.
function schedule(g, b, owner, delay) {
    b.pending = true;
    g.world.reactions.push({ b, owner, due: g.time + delay });
}
function detonate(g, b, owner) {
    breakCover(g, [b]);
    blast(g, { kind: 'fuel', owner: owner.id, formerOwner: owner, team: owner.team, x: b.x, y: b.y + 0.51, z: b.z });
}

const wearSteps = [18, 68, 132, 215];
function wearCrate(g, b, owner, x, power) {
    b.wear += power;
    b.stage ??= 0;
    b.left ??= x < b.x;
    if (b.pending || b.wear < wearSteps[b.stage]) return;
    const stage = ++b.stage;
    const y = [0, 1.16, 0.68, 0.33, 0.05][stage];
    const center = b.x + (b.left ? -0.6 : 0.6);
    event(g, 'splinter', owner, '', { x: center, y, z: b.z, stage, cover: b.id });
    if (stage === wearSteps.length) {
        breakCover(g, [b]);
        return;
    }
    // Both halves share the same collision box. Remove actual boards from
    // the hit side first, then the other lid and finally the side walls.
    function shear(cx, height) {
        applyCut(g.world, [cx - 0.6, height, b.z0 - 0.055, cx + 0.6, 1.56, b.z1 + 0.055, b.serial, 3]);
    }
    shear(center, y);
    if (stage > 1) shear(2 * b.x - center, stage === 2 ? 1.16 : 0.68);
    if (b.wear >= wearSteps[stage]) schedule(g, b, owner, 0.12);
}

function reactions(g) {
    const queue = g.world.reactions;
    for (let i = queue.length - 1; i >= 0; i--) {
        const { b, owner, due } = queue[i];
        if (due > g.time + 1e-8) continue;
        queue.splice(i, 1);
        b.pending = false;
        if (b.gone) continue;
        if (b.fuel) detonate(g, b, owner);
        else if (b.assembly) breakCover(g, [b]);
        else wearCrate(g, b, owner, b.x, 0);
    }
}

// Only geometry that stopped the shot takes wear. The render event carries a
// struck part (even for shared cover) and the cut that defines its new face.
export function impactCover(g, hit, contact, dx, dy, dz, power, owner) {
    const b = hit.box;
    const wall = b && hit.distance === hit.range;
    if (wall && (b.kind === 'convoy' ? g.world.convoy?.tank : b.assembly?.model === 'tank'))
        contact.armour = true;
    // A stationary decal would float in mid-air when the wagon moves.
    if (wall && (b.kind === 'convoy' || b.kind === 'emplacement' || b.kind === 'shutter'))
        return Object.assign(contact, { metal: true });
    if (wall && b.fuel) {
        contact.metal = true;
        if (!b.gone) detonate(g, b, owner);
        return contact;
    }
    const axis = wall ? hit.axis : 1;
    const facing = -Math.sign([dx, dy, dz][axis]) || 1;
    const surface = wall ? b.kind : 'floor';
    const mark = { surface, axis, facing, cut: chipAt(g.world, wall ? b : null, contact, axis, facing) };
    if (wall) mark.part = hit.part ?? b.serial;
    if (mark.cut === 'chip') mark.cutIndex = g.world.cuts.length - 1;
    // Count each trunk contact once. Bark marks leave the core intact even on repeated hits.
    if (wall && b.kind === 'tree' && !b.gone) {
        b.trunkHits = (b.trunkHits || 0) + 1;
        if (b.trunkHits === 10) fell(g, b, dx, dz);
    }
    if (wall && b.id !== undefined) {
        mark.cover = b.id;
        if (b.kind === 'crate') wearCrate(g, b, owner, contact.tx, power);
        else {
            const strength = b.kind === 'panel' ? 530 : b.decor?.model === 'snowman' ? 36 : 125;
            b.wear += power;
            mark.wear = Math.min(1, b.wear / strength);
            if (b.wear >= strength) {
                if (b.kind === 'panel') damageLadders(g, g.world.cuts.length, [b]);
                breakCover(g, [b]);
            }
        }
    }
    return Object.assign(contact, mark);
}
function takedown(g, a) {
    const device = pocket(g, a, 'satchel');
    if (!device) return false;
    device.until = g.time;
    a.shield = 0;
    a.releaseFire = true;
    a.next = g.time + 0.4;
    return true;
}
// The preview and the action query the identical contact point, including
// short placement against cover. No hidden opposing device affects this result.
export function groundContact(g, a) {
    const w = g.world,
        dx = Math.cos(a.yaw),
        dz = Math.sin(a.yaw);
    const d = clamp(trace(w, a.x, a.y + 0.11, a.z, dx, 0, dz, 1.18) - 0.22, 0, 0.94);
    const x = a.x + dx * d,
        z = a.z + dz * d;
    const floor = floorAt(w, x, z, a.y),
        y = floor + 0.11;
    const clearSpot =
        Math.abs(y - a.y) <= 0.39 &&
        clear(w, x, z, y, 0.17, 0.1) &&
        !g.devices.some((m) => m.team === a.team && Math.hypot(x - m.x, z - m.z) < 1 && Math.abs(y - m.y) < 0.7);
    return { x, y, z, clearSpot, floor };
}
export function mineSite(g, a) {
    const { x, y, z, clearSpot, floor } = groundContact(g, a);
    const soil = softGround(g.index, x, floor, z);
    // The terminals, rack boxes and posts are interactive scenery. Their
    // feet have no player collision, but must never hide a planted marker.
    const valid =
        soil &&
        clearSpot &&
        a.role === 2 &&
        !a.vy &&
        !a.climbing &&
        a.y === 0 &&
        !(Math.abs(x - g.post.x) < 0.72 && Math.abs(z - g.post.z) < 0.55) &&
        !g.packs.some((p) => p.rack && Math.abs(x - p.x) < 0.49 && Math.abs(z - p.z) < 0.59) &&
        !g.world.site.route.some(
            ([tx, tz, kind]) => kind !== 'escort' && Math.abs(x - tx) < 0.66 && Math.abs(z - tz) < 0.52,
        ) &&
        Math.hypot(x - g.world.site.flag[0], z - g.world.site.flag[1]) > 0.48 &&
        trace(g.world, x, y, z, 0, 1, 0, 0.82) >= 0.82;
    return { x, y, z, soil, valid };
}

export function activate(g, a, item = gear(a), target = null) {
    if (item === 'flame') return spray(g, a, schedule);
    if (item === 'launcher' && hasFlame(a)) return false;
    if (a.next > g.time || a.reload || a.hp <= 0 || a.lean || !Object.hasOwn(costs, item)) return false;
    if (a.launcherOnly && (item !== 'launcher' || a.climbing || (a.prone && a.speed > 0))) return false;
    if (item === 'satchel' && takedown(g, a)) return true;
    const cost = a.launcherOnly ? 0 : costFor(item, rank(a.xp[a.role]));
    if (a.charge < cost || (item === 'grenade' && !a.grenades) || (item === 'launcher' && !a.rockets)) return false;
    const w = g.world;
    const p = { owner: a.id, team: a.team, kind: item, x: a.x, z: a.z, y: a.y + 0.11, height: 0.21 };
    if (item === 'support') {
        if (!requestFlight(g, a)) return false;
        event(g, 'radio', a, 'airstrike');
    } else if (['mine', 'bomb', 'satchel'].includes(item)) {
        if ((item === 'mine' || item === 'bomb') && (a.role !== 2 || a.climbing || a.scan)) return false;
        if (a.vy) return false;
        const mine = item === 'mine';
        const terminal = item === 'bomb' && target === g.objective && atDepot(g, a) && a.team === g.attack;
        const at = terminal ? { x: target.x, y: 0.11, z: target.z, clearSpot: true } :
            mine ? mineSite(g, a) : groundContact(g, a);
        if (mine ? !at.valid || mineCount(g, a.team) >= mineLimit : !at.clearSpot) return false;
        p.x = at.x;
        p.y = at.y;
        p.z = at.z;
        p.live = g.time + 1.4;
        p.until = item === 'bomb' ? g.time + fuseSeconds : Infinity;
        if (item === 'bomb' && !hold(g, a, 'bomb', terminal ? target : null, at)) return false;
        if (item === 'bomb' && a.team === g.attack && a.role === 2 && atDepot(g, p)) {
            if (g.devices.some(m => m.depot)) return false;
            p.depot = true;
            p.until = g.time + fuseSeconds;
            g.objective.fuse = p.until;
            missionRadio(g, 'depot-guard', 'depot-defuse');
        }
        p.marked = false;
        g.devices.push(p);
    } else {
        if (item === 'mortar') {
            if (a.role !== 0 || !a.shells || !arc(w, p, a, target)) return false;
            a.shells--;
            // Commit the round once. The recording starts with the shell sliding
            // down the tube, and the flash and kick belong to the ignition.
            p.igniteAt = g.time + 0.22;
            p.life = a.life;
        } else velocity(p, a, item, a.pitch, g.time);
        g.shells.push(p);
        if (item === 'grenade') a.grenades--;
        if (item === 'launcher' && !a.launcherOnly) a.rockets--;
    }
    a.next = g.time + (a.launcherOnly ? LAUNCH_INTERVAL : 0.72);
    a.releaseFire = !a.launcherOnly;
    if (a.launcherOnly) a.lastShot = g.time;
    a.shield = 0;
    if (item !== 'smoke') a.disguise = 0;
    a.charge = Math.max(0, a.charge - cost);
    event(g, item === 'mortar' ? 'load' : item === 'launcher' ? 'launch' : 'skill', a, item);
    if (a.human && !a.launcherOnly && !['mortar', 'satchel', 'mine', 'support'].includes(item)) a.slot = 3;
    return true;
}
// A fixed animation curve in normalized game time. The preview and the
// worker traverse the same segments so an overhang can interrupt the effect.
function arc(world, p, a, target) {
    const dx = Math.cos(a.yaw),
        dz = Math.sin(a.yaw);
    const y = a.y + a.height * 0.9;
    if (a.vy || a.climbing || trace(world, a.x, y, a.z, 0, 1, 0, 3) < 3) return false;
    if (!target) {
        const c = Math.cos(a.pitch),
            s = Math.sin(a.pitch);
        const length = trace(world, a.x, y, a.z, dx * c, s, dz * c, 36);
        const d = length < 36 ? c * length : 30;
        const x = a.x + dx * d,
            z = a.z + dz * d;
        target = { x, z, y: length < 36 ? y + s * length : floorAt(world, x, z, 20) };
    }
    const distance = dist(a, target);
    if (distance < 7 || distance > 36 || Math.abs(target.x) > 59.8 || Math.abs(target.z) > 39.8) return false;
    Object.assign(p, {
        x: a.x,
        y,
        z: a.z,
        fromX: a.x,
        fromY: y,
        fromZ: a.z,
        toX: target.x,
        toY: target.y + 0.13,
        toZ: target.z,
        frame: 0,
    });
    return true;
}
function arcStep(g, p, preview) {
    const t = ++p.frame / 48;
    const dx = p.fromX + (p.toX - p.fromX) * t - p.x,
        dy = p.fromY + (p.toY - p.fromY) * t + 36 * t * (1 - t) - p.y,
        dz = p.fromZ + (p.toZ - p.fromZ) * t - p.z;
    const d = Math.hypot(dx, dy, dz);
    const length = trace(g.world, p.x, p.y, p.z, dx / d, dy / d, dz / d, d);
    const part = length < d ? Math.max(0, length - 0.07) / d : 1;
    p.x += dx * part;
    p.y += dy * part;
    p.z += dz * part;
    if (length >= d && t < 1) return false;
    if (!preview) blast(g, p);
    return true;
}
export function arcPreview(world, a, target) {
    const p = {};
    if (!arc(world, p, a, target)) return null;
    const view = { world };
    while (!arcStep(view, p, true)) {}
    return { x: p.x, y: p.y, z: p.z };
}

function velocity(p, a, item, pitch, time) {
    const speed = item === 'launcher' ? 46 : 16;
    p.y = a.y + a.height * 0.9;
    p.vx = Math.cos(a.yaw) * speed * Math.cos(pitch);
    p.vz = Math.sin(a.yaw) * speed * Math.cos(pitch);
    p.vy = Math.sin(pitch) * speed + (item === 'launcher' ? 0 : 3.1);
    p.born = time;
    p.until = time + (item === 'grenade' ? fuse : 3);
    if (item === 'grenade') p.nextStep = time + interval;
}

// Test a proposed action on a private copy using the actual game collisions.
// Never create an effect, consume inventory or draw match randomness here.
export function previewLanding(g, a, kind, pitch) {
    const p = { x: a.x, z: a.z, kind, owner: a.id };
    velocity(p, a, kind, pitch, g.time);
    if (kind === 'grenade') {
        for (let i = 0; i < fuse / interval; i++) {
            bounce(g.world, p);
            if (Math.abs(p.x) > 60 || Math.abs(p.z) > 40) return null;
            if (!p.vx && !p.vy && !p.vz) break;
        }
        return p;
    }
    for (let i = 0; i < 90; i++) {
        if (advance(g, p, 1 / 30, true)) return p.landed ? p : null;
    }
    return null;
}
function land(g, p) {
    if (p.kind === 'smoke') {
        event(g, 'action', p.formerOwner ?? g.actors[p.owner], 'vent', { x: p.x, y: p.y, z: p.z, groundImpact: p.groundImpact });
        g.world.smoke.push({ x: p.x, y: p.y + 1.2, z: p.z, born: g.time, until: g.time + 10, radius: 0.4 });
    } else blast(g, p);
}
function advance(g, p, dt, preview = false) {
    if (p.kind === 'mortar') return arcStep(g, p, preview);
    if (p.kind !== 'launcher') p.vy -= 17 * dt;
    const v = Math.hypot(p.vx, p.vy, p.vz) || 0.001,
        dx = p.vx / v,
        dy = p.vy / v,
        dz = p.vz / v;
    const contact = !preview && dy < 0 && p.kind === 'smoke' ? {} : null;
    let d = trace(g.world, p.x, p.y, p.z, dx, dy, dz, v * dt, contact);
    if (p.kind === 'launcher') {
        for (const b of g.actors) {
            if (!b.hp || (b.id === p.owner && !p.formerOwner)) continue;
            const x = b.x - p.x,
                z = b.z - p.z,
                y = b.y + b.height * 0.5 - p.y;
            const t = clamp(x * dx + z * dz + y * dy, 0, d);
            if ((x - dx * t) ** 2 + (z - dz * t) ** 2 + ((y - dy * t) * 0.55) ** 2 < 0.44 ** 2)
                d = Math.max(0, t - 0.05);
        }
    }
    const hit = d < v * dt;
    // Read the contact normal before backing away from the hit. Paving
    // and crater floors have no box ID. Reject a wall or an expired fuse.
    if (hit && contact) {
        const y = p.y + dy * d;
        p.groundImpact = contact.box && contact.distance === d
            ? contact.axis === 1
            : Math.abs(y - floorAt(g.world, p.x + dx * d, p.z + dz * d, y)) < 0.035;
    }
    if (hit) d = Math.max(0, d - 0.07);
    p.x += dx * d;
    p.z += dz * d;
    p.y += dy * d;
    if (Math.abs(p.x) > 60 || Math.abs(p.z) > 40) return true;
    if (hit || p.until <= g.time) {
        if (preview) p.landed = true;
        else land(g, p);
        return true;
    }
    return false;
}

function inOptics(a, m, d, forward) {
    const y = m.y - a.y - a.height * 0.9;
    return forward * Math.cos(a.pitch) + y * Math.sin(a.pitch) >= Math.hypot(d, y) * 0.988;
}

// Scan only what lies inside the binocular view. An unconfirmed contact
// never reaches another player's snapshot or the squad's route choices.
function inspect(g, a, dt) {
    const engineer = a.role === 2 && !a.task && !a.climbing && !a.shock?.topple &&
        (a.human ? a.slot === 5 && a.using : !a.target || a.job === 'disarm' || a.scan > 0);
    const scout = a.role === 4 && !a.climbing && (a.human ? a.slot === 7 : !a.target && a.job !== 'uniform');
    let at = null,
        score = Infinity;
    if (engineer || scout) {
        for (const m of g.devices) {
            if (m.team === a.team || m.until <= g.time) continue;
            const d = dist(m, a);
            if (engineer) {
                if (d > 1.8 || Math.abs(m.y - a.y) > 0.9 || (m.kind === 'mine' && !known(a, m))) continue;
            } else {
                if (m.marked || m.kind !== 'mine' || d > 42) continue;
                const f = (m.x - a.x) * Math.cos(a.yaw) + (m.z - a.z) * Math.sin(a.yaw);
                if (a.human ? !inOptics(a, m, d, f) : f < d * 0.775) continue;
            }
            if (d < score && visible(g.world, a, m)) {
                at = m;
                score = d;
            }
        }
    }
    if (!at || a.focusMine !== at) a.scan = 0;
    a.focusMine = at;
    if (!at) return;
    if (scout && !a.human) {
        a.showSlot = 7;
        a.showUntil = g.time + dt;
        // Start the confirmation timer only once the bot has centred its optics.
        const forward = (at.x - a.x) * Math.cos(a.yaw) + (at.z - a.z) * Math.sin(a.yaw);
        if (!inOptics(a, at, score, forward)) {
            a.scan = 0;
            return;
        }
    }
    const duration = engineer ? (at.kind === 'mine' ? seconds.mine : seconds.defuse) : a.human ? 0.72 : 1.15;
    a.scan = Math.min(1, a.scan + dt / duration);
    if (a.scan < 0.999) return;
    if (engineer) g.devices.splice(g.devices.indexOf(at), 1);
    else {
        at.marked = true;
        a.spottedUntil = g.time + 1.65;
    }
    a.focusMine = null;
    a.scan = 0;
    points(g, a, engineer ? 4 : 3);
    event(g, 'skill', a, engineer ? 'tool' : 'spot');
}
// Grenades use a 30 Hz clock relative to release, even between equipment ticks.
// The fixed deadline never moves on contact, on a bounce or when the thrower dies.
export function projectileTick(g, dt = 0) {
    for (let i = g.shells.length - 1; i >= 0; i--) {
        const p = g.shells[i];
        if (p.igniteAt != null) {
            if (g.time < p.igniteAt) continue;
            const a = p.formerOwner ?? g.actors[p.owner];
            if (a?.hp && a.life === p.life) {
                a.loft = g.time;
                event(g, 'launch', a, 'mortar');
            }
            p.igniteAt = null;
        }
        if (p.kind !== 'grenade') {
            if (dt && advance(g, p, dt)) g.shells.splice(i, 1);
            continue;
        }
        if (g.time + 1e-8 < p.nextStep && g.time + 1e-8 < p.until) continue;
        const contact = bounce(g.world, p);
        p.nextStep += interval;
        if (contact) event(g, 'action', p.formerOwner ?? g.actors[p.owner], 'grenade-land', contact);
        if (p.landed) grenadeAlert(g, p, contact);
        if (Math.abs(p.x) > 60 || Math.abs(p.z) > 40) g.shells.splice(i, 1);
        else if (g.time + 1e-8 >= p.until) {
            g.shells.splice(i, 1);
            blast(g, p);
        }
    }
}

// A live mine latches to the first boot. Allow a short braking distance,
// then measure the next step from where the soldier actually stopped.
function releasesMine(g, m) {
    if (g.world.pass && tankOnMine(g, m)) return true;
    const p = m.pressure;
    if (!p) {
        const a = g.actors.find(b => b.hp && b.team !== m.team && b.shield <= g.time &&
            Math.abs(b.y - m.y) < 0.58 && dist(b, m) < 1.07 && withinReach(g.world, b, m));
        if (a) {
            m.pressure = { id: a.id, life: a.life, x: a.x, z: a.z, lastX: a.x, lastZ: a.z };
            event(g, 'action', a, 'mine-pressure', { x: m.x, y: m.y, z: m.z });
        }
        return false;
    }
    const a = g.actors[p.id];
    if (!a?.hp || a.life !== p.life || Math.abs(a.y - m.y) > 0.64) return true;
    const travel = dist(a, p);
    if (travel > 1.55 || (travel > 0.32 && dist(a, m) > 1.18)) return true;
    if (p.stop) return dist(a, p.stop) > 0.14;
    if (Math.hypot(a.x - p.lastX, a.z - p.lastZ) < 0.009) p.stop = { x: a.x, z: a.z };
    p.lastX = a.x;
    p.lastZ = a.z;
    return false;
}

export function equipmentTick(g, dt) {
    if (g.flights?.length) flightTick(g, blast);
    if (g.world.reactions.length) reactions(g);
    projectileTick(g, dt);
    structureTick(g);
    const blasts = g.world.blasts;
    for (let i = blasts.length - 1; i >= 0; i--) {
        const cloud = blasts[i];
        if (cloud.until <= g.time) blasts.splice(i, 1);
        else blastCloud(cloud.source, g.time - cloud.born, cloud);
    }
    const clouds = g.world.smoke;
    for (let i = clouds.length - 1; i >= 0; i--) {
        const puff = clouds[i];
        if (puff.until <= g.time + 1e-8) clouds.splice(i, 1);
        else {
            // The cloud keeps spreading. Thin the medium itself, so even a
            // ray through the centre eventually sees the scene behind it.
            const t = clamp(1 - (puff.until - g.time) / 4.5, 0, 1);
            puff.radius = Math.min(3.8, 0.4 + (g.time - puff.born) * 2) + 0.65 * t * t;
            puff.density = (1 - t * t * (3 - 2 * t)) ** 2;
        }
    }
    if (!g.devices.length) {
        for (const a of g.actors)
            if (a.focusMine) {
                a.focusMine = null;
                a.scan = 0;
            }
        return;
    }
    for (const a of g.actors) if (a.hp && (a.role === 2 || a.role === 4)) inspect(g, a, dt);
    for (let i = g.devices.length - 1; i >= 0; i--) {
        const m = g.devices[i];
        if (m.kind === 'mine' ? m.live > g.time || !releasesMine(g, m) : m.until > g.time) continue;
        g.devices.splice(i, 1);
        blast(g, m);
    }
}
export function equipmentView(g, a, shared) {
    const devices = [];
    const count = mineCount(g, a.team);
    const charge = a.hp && a.slot === 6 && (a.role === 2 || a.role === 4) && !g.botsOnly;
    const remote = !!pocket(g, a, 'satchel');
    const site = charge ? groundContact(g, a) : null;
    if (site) {
        site.valid = site.clearSpot && !a.vy && !a.climbing && !a.lean && !a.scan && !(a.prone && a.speed);
        site.delay = Math.max(0, a.next - g.time);
        site.release = !!a.releaseFire;
        site.ready = site.valid && !site.delay && !site.release && a.charge >= costFor(gear(a), rank(a.xp[a.role]));
    }
    const placement = a.hp && a.role === 2 && a.slot === 10 && !g.botsOnly ? mineSite(g, a) : null;
    if (placement)
        placement.ready =
            placement.valid &&
            count < mineLimit &&
            !a.reload &&
            !a.lean &&
            a.next <= g.time &&
            a.charge >= costFor('mine', rank(a.xp[2]));
    for (const m of g.devices) {
        if (g.botsOnly && m.kind === 'mine' && !m.marked) continue;
        const hidden = m.kind === 'mine' && m.team !== a.team && !m.marked;
        if (hidden && !personal(a, m) && !(a.hp && a.slot === 7 && a.role === 4 && m === a.focusMine)) continue;
        devices.push({ x: m.x, y: m.y, z: m.z, team: m.team, kind: m.kind, local: hidden, until: m.until });
    }
    return {
        devices,
        ...flightView(g, a, shared),
        arc: a.hp && a.role === 0 && a.slot === 6 && !g.botsOnly ? arcPreview(g.world, a) : null,
        mineCount: count,
        placement: placement ?? (remote ? null : site),
        spotted: !g.botsOnly && a.spottedUntil > g.time,
        broken: shared?.broken ?? g.world.broken.slice(),
        shells: shared?.shells ?? g.shells.filter(p => p.igniteAt == null).map(({ x, y, z, kind, owner, born, vx, vy, vz }) =>
            ({ x, y, z, kind, owner, born, vx, vy, vz })),
        smoke: shared?.smoke ?? g.world.smoke.map((m) => ({ ...m })),
        chargeSite: site, remote,
    };
}
