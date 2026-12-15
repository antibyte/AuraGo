import { expose, uniformSource } from './scouting.js';
import { bed } from './passages.js';
import { crossingRoute, flankOrder, sighting } from './flank.js';
import { dist, wrap, clamp, arena } from './maps.js';
import { visible, nearest, onStreet, point, nextStep, cell, field, floorAt, focusHeight, trace } from './world.js';
import { ability, move, fire } from './match.js';
import { chooseWeapon, useEquipment, vergeGoal } from './tactics.js';
import { station, platformStep, deckStep, avoid } from './vantage.js';
import { primary } from './loadout.js';
import { sidestepFire } from './heat.js';
import { wants } from './supplies.js';
import { teamGoal, posture, approachStep } from './teamplay.js';

// Decisions run at 5 Hz, spread across different simulation ticks. Only the
// last observed position is retained when a contact disappears.
function perceive(g, a) {
    let best = null,
        weight = -Infinity;
    for (const b of g.actors) {
        if (b.team === a.team || !b.hp || b.shield > g.time) continue;
        const dx = b.x - a.x,
            dz = b.z - a.z,
            ds = dx * dx + dz * dz;
        if (ds > (a.role === 4 && a.y >= 3.2 ? 52 : 38) ** 2) continue;
        if (b.disguise > g.time && !expose(g, a, b)) continue;
        // Don't immediately waste a new uniform on a routine encounter.
        if (a.disguise > g.time && (g.time - a.concealedAt < 4 || dist(a, g.objective) > 7 || ds > 81)) continue;
        const bearing = wrap(Math.atan2(dz, dx) - a.yaw);
        const heard = ds < 18 ** 2 && g.time - b.lastShot < 0.5;
        if (Math.abs(bearing) > 1.35 && ds > 16 && !heard && a.alert < g.time) continue;
        // Prefer continuing an engagement, protecting a helper, or interrupting objective work.
        const threatening = heard && Math.cos(b.yaw - Math.atan2(-dz, -dx)) > 0.92;
        const score =
            -Math.sqrt(ds) +
            (b === a.target ? 6 : 0) +
            (b.using ? 7 : 0) +
            (threatening ? 3 : 0) +
            (b.role === 1 && b.job === 'assist' ? 2 : 0);
        if (score > weight && visible(g.world, a, b)) {
            best = b;
            weight = score;
        }
    }
    if (best !== a.target) a.ready = g.time + 0.22 + 0.33 * (1 - a.focus) + 0.13 * (1 - g.difficulty);
    a.target = best;
    if (best) {
        a.memory = sighting(g, best);
        a.lookUntil = g.time + 1.6;
    } else if (g.time > a.lookUntil) {
        // A scout's report changes facing only. Firing still requires a new sighting.
        const marked = g.actors.find(
            (b) =>
                b.team !== a.team &&
                b.hp &&
                b.disguise <= g.time &&
                b.mark > g.time &&
                dist(a, b) < 24 &&
                visible(g.world, a, b),
        );
        if (marked) {
            a.memory = { x: marked.x, z: marked.z };
            a.lookUntil = g.time + 0.8;
        }
    }
}
// The regular map runner yields the passage to a contact-driven diversion.
function passageGoal(g, a, attack) {
    const t = g.world.tunnel;
    if (!t) return;
    if (!a.passageTrip) {
        if (arena(g.mode) || a.id % 8 !== 5 || g.flanks?.[a.team]?.runner === a.id ||
            g.actors.some(b => b.team === a.team && b.hp && b.passageTrip)) return;
        if (a.passageAfter > g.time || !onStreet(g.world, a) || a.perch || a.crossing) return;
        const start = t.ports[attack ? 0 : 1];
        if (attack ? g.stage < 1 : g.stage >= 2) return;
        if ((a.x - start.x) * start.side < -18 && (attack || g.time > 4)) return;
        a.passageTrip = crossingRoute(t, attack ? 0 : 1);
    }
    const goal = a.passageTrip[0];
    if (dist(a, goal) < 1.1 && (goal.y < 0 ? a.y < -0.25 : onStreet(g.world, a))) {
        a.passageTrip.shift();
        if (!a.passageTrip.length) {
            a.passageTrip = null;
            a.passageAfter = g.time + 80;
            return;
        }
    }
    return a.passageTrip[0];
}

// A remembered firing position is fixed. Never track the opponent through
// the pile. Test the actual surviving stone, including any subsequent holes.
function screened(w, from, to) {
    const dx = to.x - from.x, dy = 1.04 - from.y, dz = to.z - from.z;
    const d = Math.hypot(dx, dy, dz);
    if (d < 0.1) return false;
    const hit = {};
    trace(w, from.x, from.y, from.z, dx / d, dy / d, dz / d, d, hit);
    return hit.box?.kind === 'rubble';
}

function shelter(g, a) {
    const w = g.world;
    if (!w.rubble.length || (a.y < -0.05 && !onStreet(w, a)) || a.y > 0.2 || a.perch || a.crossing) return null;
    const old = a.shelter;
    const enemy = a.target;
    const from = enemy ? { x: enemy.x, y: enemy.y + enemy.height * 0.9, z: enemy.z } : old?.from;
    if (old?.life === a.life && old.until > g.time && screened(w, from, old) &&
        nearest(w, old.x, old.z) === old.cell && field(w, a)[old.cell]) return old;
    a.shelter = null;
    if (!enemy) return null;
    let best = Infinity;
    for (const b of w.rubble) {
        if (b.h < 1.1 || dist(b, a) > 7 || b.solids?.length === 0) continue;
        const d = dist(b, from);
        if (d < 0.1) continue;
        const dx = (b.x - from.x) / d, dz = (b.z - from.z) / d;
        // A low shoulder can occupy the closest cell. Search behind the
        // actual silhouette rather than snapping sideways out of cover.
        const x = Math.round(b.x + dx * 1.9), z = Math.round(b.z + dz * 1.9);
        for (let i = x - 1; i <= x + 1; i++)
            for (let j = z - 1; j <= z + 1; j++) {
                if (Math.abs(i) > 58 || j < -37 || j > w.maxZ) continue;
                const id = cell(i, j);
                if (!w.walk[id] || w.level[id]) continue;
                const c = { x: i, z: j };
                if (dist(c, b) > 3.1 || !screened(w, from, c)) continue;
                const steps = field(w, a)[id];
                if (!steps || steps > 11) continue;
                const cost = steps + dist(c, g.objective) * 0.2;
                if (cost < best) {
                    best = cost;
                    a.shelter = { ...c, cell: id, from, life: a.life, until: g.time + Math.min(3, 1.25 + steps * 0.2) };
                }
            }
    }
    return a.shelter;
}

export function think(g, a) {
    perceive(g, a);
    const o = g.objective,
        attack = a.team === g.attack;
    let job = 'run',
        value = 0,
        goal = o;
    function propose(score, kind, pos) {
        if (score > value) {
            value = score;
            job = kind;
            goal = pos;
        }
    }
    const slot = a.id % 8;
    const order = g.order;
    if (order?.ids.includes(a.id)) {
        const position = ['medic', 'supply'].includes(order.code) ? g.actors[g.player] : order;
        propose(125, 'order', position);
        if (dist(a, position) < 2.5 && order.code === 'here') {
            order.ids = order.ids.filter((id) => id !== a.id);
            if (!order.ids.length) g.order = null;
        }
    }
    // Reserve assistance for one responder. A specialist can still finish
    // an interaction if nobody else is within reach.
    if (a.role === 1 || a.role === 3) {
        for (const b of g.actors) {
            if (b.team !== a.team || b === a || (b.reserved > g.time && b.owner !== a.id)) continue;
            const need =
                a.role === 1
                    ? b.down > g.time && a.syringes
                        ? 119
                        : b.hp && b.hp < b.max * 0.6
                          ? 75
                          : 0
                    : b.hp && b.reserve < primary[b.role].clip + 1 && a.charge >= 0.5
                      ? 77
                      : 0;
            const d = dist(a, b);
            if (need && d < 22 && a.y < -1 === b.y < -1 && (b.down || a.charge >= 0.5))
                propose(need - d * 1.8, 'assist', b);
        }
    }
    // Prefer a nearby bag over a long retreat. Empty reserves make supply urgent.
    const empty = !a.launcherOnly && !a.ammo && !a.reserve;
    const holding = !attack && dist(a, o) < 6 && a.target && a.hp > 35 && !empty;
    const hurt = a.hp < a.max * 0.72;
    if (!holding && (hurt || a.reserve < primary[a.role].clip || (a.role === 1 && !a.syringes))) {
        for (const p of g.packs) {
            if (p.ready > g.time || !wants(a, p.kind) || a.y < -1 !== p.y < -1) continue;
            const d = dist(a, p);
            if (p.kind === 'health' && hurt && d < (a.hp < 32 ? 16 : 9))
                propose((a.hp < 32 ? 96 : 78) - d * 1.6, 'pickup', p);
            if (
                p.kind === 'ammo' &&
                (empty || (d < 8 && (a.reserve < primary[a.role].clip || (!a.syringes && a.role === 1))))
            )
                propose(empty ? 107 - d * 0.25 : 74 - d * 1.3, 'pickup', p);
        }
    }
    const skirmish = arena(g.mode);
    if (!skirmish && g.post.owner !== a.team && !a.target) {
        const d = dist(a, g.post);
        const sabotage = a.role === 4 && g.post.owner >= 0;
        if ((a.role === 2 || sabotage) && d < 15) propose(76 - d, 'post', g.post);
    }
    if (!skirmish && g.flag !== a.team && slot === 4 && g.stage < 2) {
        const [x, z] = g.world.site.flag;
        propose(63, 'flag', { x, z });
    }
    if (o.path && !(o.protectedUntil > g.time)) {
        if (attack && o.broken && a.role === 2) propose(109, 'repair', o);
        if (!attack && !o.broken && a.role === 4 && dist(a, o) < 16) propose(72, 'disable', o);
    }
    if (skirmish) {
        const radius = a.launcherOnly ? 9 + (slot % 4) * 3 : 8;
        const regroup =
            a.memory && a.lookUntil > g.time
                ? a.memory
                : {
                      x: Math.cos(slot * 2.4 + Math.floor(g.time / 10)) * radius,
                      z: Math.sin(slot * 2.4 + Math.floor(g.time / 10)) * radius,
                  };
        propose(55, 'patrol', regroup);
    } else if (attack) {
        const angle = slot * 2.4 + a.prefer * 0.6;
        const radius = a.role === 2 ? 1.25 : slot === 0 || slot === 5 ? 3.7 : 2.5;
        propose(a.role === 2 && o.kind === 'build' ? 91 : 55, 'work', {
            x: o.x + Math.cos(angle) * radius,
            z: o.z + Math.sin(angle) * radius,
        });
    } else {
        const angle = slot * 2.399 + a.prefer + Math.floor(g.time / 18) * 0.7;
        // Keep a pair on the point, bring the inner screen back when it is contested.
        const r = slot % 3 === 0 || (o.working && slot % 2 === 0) ? 2.85 : 5 + slot * 0.56;
        propose(52, 'guard', { x: o.x + Math.cos(angle) * r, z: o.z + Math.sin(angle) * r });
    }
    if (value < 70 && (a.hp < a.max * 0.5 || a.reload || a.shelter?.until > g.time)) {
        const spot = shelter(g, a);
        if (spot) propose(70, 'cover', spot);
    }
    if (a.target && (a.hp < a.max * 0.5 || a.reload) && value < 70) {
        // When under pressure choose a nearby screened position on the objective side.
        let best = Infinity,
            cover = null;
        for (const { x, z, kind, gone } of g.world.fragile) {
            if (gone || kind !== 'crate') continue;
            const d = Math.hypot(a.x - x, a.z - z);
            if (d > 7) continue;
            const angle = Math.atan2(z - a.target.z, x - a.target.x);
            const c = point(nearest(g.world, x + 2 * Math.cos(angle), z + 2 * Math.sin(angle)));
            const price = d + dist(c, o) * 0.35;
            if (price < best && !visible(g.world, a.target, { ...c, y: 0, height: 1.15 })) {
                cover = c;
                best = price;
            }
        }
        if (cover) propose(70, 'cover', cover);
    }
    if (a.role === 4 && !a.perch && !a.target && !a.crossing && !a.avoidFire && a.disguise <= g.time) {
        const body = uniformSource(g.world, g.actors, a, g.time, 10);
        if (body) propose(84 - dist(a, body), 'uniform', body);
    }
    if (a.role === 2 && value < 60) {
        const patch = vergeGoal(g, a);
        if (patch) propose(60, 'verge', patch);
    }
    if (a.retreat?.until > g.time) propose(140, 'withdraw', a.retreat);
    if (onStreet(g.world, a) && !a.crossing && !a.perch)
        for (const f of g.world.falling) {
            // Escape the footprint of a failing structure or the swept line
            // of a falling tree. Neither has a single exterior wall normal.
            if (f.frame || f.timber || f.fragment) {
                const dx = a.x - f.x, dz = a.z - f.z;
                let x, z;
                if (f.timber) {
                    const along = dx * f.ux + dz * f.uz;
                    const side = dz * f.ux - dx * f.uz;
                    if (along < -0.7 || along > f.extent + 0.8 || Math.abs(side) > 1.4) continue;
                    const step = (side < 0 ? -2.35 : 2.35) - side;
                    x = a.x - step * f.uz;
                    z = a.z + step * f.ux;
                } else {
                    const rx = (f.frame?.width || 1) / 2 + 1.8;
                    const rz = (f.frame?.depth || 1) / 2 + 1.8;
                    if (Math.abs(dx) > rx || Math.abs(dz) > rz) continue;
                    const across = rx - Math.abs(dx) < rz - Math.abs(dz);
                    x = across ? f.x + (dx < 0 ? -1 : 1) * (rx + 1) : a.x;
                    z = across ? a.z : f.z + (dz < 0 ? -1 : 1) * (rz + 1);
                }
                const cell = nearest(g.world, x, z);
                if (field(g.world, a)[cell]) propose(150, 'withdraw', point(cell));
                continue;
            }
            const out = f.side * ((f.n ? a.z : a.x) - f.wall);
            if (out < -0.4 || out > 2.8 || Math.abs(f.n ? a.x - f.x : a.z - f.z) > 2.45) continue;
            const x = a.x + (f.n ? 0 : f.side * (3.4 - out));
            const z = a.z + (f.n ? f.side * (3.4 - out) : 0);
            const cell = nearest(g.world, x, z);
            if (field(g.world, a)[cell]) propose(150, 'withdraw', point(cell));
        }
    // Finish the lip first so a flanker takes the exit path on the very
    // same decision instead of turning back towards the shaft for one step.
    const passage = passageGoal(g, a, attack);
    const flank = flankOrder(g, a, job);
    if (flank) propose(85, 'flank', flank.spot);
    if (passage && a.passageTrip) propose(85, 'passage', passage);
    if (job === 'assist') {
        goal.owner = a.id;
        goal.reserved = g.time + 0.6;
    }
    const watch = (a.y >= 0 || onStreet(g.world, a)) && station(g, a, job, goal);
    if (watch) {
        goal = watch;
        job = a.perch.rescue ? job : 'watch';
        a.recover = null;
    }
    if (job === 'flank') {
        a.pair = null;
        a.plan = flank;
    } else goal = teamGoal(g, a, job, goal);
    const destination = nearest(g.world, goal.x, goal.z, goal.y);
    const pos = point(destination);
    if (goal.y < -0.01) pos.y = g.world.level[destination];
    if (a.job !== job || !a.goal || dist(pos, a.goal) > 0.9 || a.goal.y !== pos.y) {
        if (a.plan && a.goal && dist(a, a.goal) < 0.7) a.timeCheck = g.time + 1.4;
        a.way = null;
    }
    if (job === 'uniform') a.recover = null;
    a.job = job;
    a.goal = pos;
    chooseWeapon(g, a);
    const busy = useEquipment(g, a);
    if (
        !busy &&
        a.disguise <= g.time &&
        job !== 'uniform' &&
        (a.role === 1 || a.role === 3 || (a.role === 2 && attack) || a.target) &&
        !(
            a.role === 0 &&
            (a.braced > g.time ||
                ((a.rockets || a.shells) &&
                    a.charge >= 0.6 &&
                    a.target &&
                    dist(a, a.target) > 9 &&
                    a.deviceAt <= g.time))
        ) &&
        ability(g, a)
    ) {
        if (a.role === 1 || a.role === 3) {
            a.showSlot = a.role === 1 && a.skillAt - g.time < 0.8 ? 5 : 6;
            a.showUntil = g.time + 0.45;
        }
    }
    if (a.crossing || (watch && (a.y >= 3 || dist(a, goal) < 1.25))) return;
    if (a.timeCheck === undefined || a.timeCheck <= g.time) {
        if (Math.hypot(a.x - a.lastX, a.z - a.lastZ) < 0.5 && dist(a, pos) > 2) {
            a.stuck++;
            a.way = null;
            // Re-centre on a reachable cell before requesting a fresh path.
            const cell = nearest(g.world, a.x + (g.random() - 0.5) * 3, a.z + (g.random() - 0.5) * 3, a.y);
            // A small correction should never trigger a trip up or down a ladder.
            a.recover = Math.abs(g.world.level[cell] - a.y) < 1 ? { ...point(cell), y: g.world.level[cell] } : null;
        } else a.stuck = 0;
        a.timeCheck = g.time + 1.4;
        a.lastX = a.x;
        a.lastZ = a.z;
    }
}
// Arrival and local separation must balance continuously. A full walking
// speed on one side of a fixed stopping radius makes neighbours reverse
// every other tick when two bots are assigned the same destination.
function route(g, a, goal, dt) {
    const platform = a.perch && platformStep(a, dt);
    if (platform) return platform;
    if (!a.way || dist(a, a.way) < 0.25) a.way = approachStep(g.world, a, goal) || nextStep(g.world, a, goal);
    const k = a.way;
    if (g.world.tunnel && (a.y < 0 && !onStreet(g.world, a)) !== (k.y < 0)) {
        const well = g.world.tunnel.ports.find((p) => p.well && k.z === p.z && Math.abs(k.x - p.x) <= 2);
        if (well) {
            a.crossing = { ladder: well, level: k.y < 0 ? bed : 0 };
            return [0, 0, k.y < 0 ? -1 : 1];
        }
    }
    const crossing = deckStep(g.world, a, k);
    if (crossing) return crossing;
    // Use normal travel speed on the quiet part of a long side route.
    const transit = a.plan?.kind === 'flank' && !a.target && dist(a, goal) > 2;
    const speed = (a.plan && !transit ? 2.85 : a.target ? 3.65 : 5.7) + a.tempo * 0.9;
    const last = k.x === goal.x && k.z === goal.z;
    const distance = dist(a, k);
    // At a corner the normal arrival margin can leave the crouched body
    // just outside the screened cell. Finish the last part of the step.
    const margin = a.plan?.duckUntil > g.time || a.plan?.kind === 'flank' ? 0.035 : 0.25;
    const desired = last ? Math.max(0, (distance - margin) * 6) : distance / dt;
    const m = Math.min(speed, desired) / (distance || 1);
    return [(k.x - a.x) * m, (k.z - a.z) * m, 0];
}

function walk(g, a, dx, dz, dt) {
    // Limit acceleration using the distance actually travelled. A wall
    // cancels the blocked component so the bot can slide around a corner.
    const delta = Math.hypot(dx - a.strideX, dz - a.strideZ);
    const blend = Math.min(1, (dt * 44) / Math.max(delta, 0.01), dt * 18);
    let vx = a.strideX + (dx - a.strideX) * blend;
    let vz = a.strideZ + (dz - a.strideZ) * blend;
    const x = a.x,
        z = a.z;
    // At a walkway edge or open shaft, keep the supported component of
    // motion. A neighbour yielding to another bot must not push it off.
    if ((a.y >= 3 || (g.world.tunnel && onStreet(g.world, a))) && a.vy === 0) {
        if (floorAt(g.world, x + vx * dt, z, a.y) < a.y - 0.3) vx = 0;
        if (floorAt(g.world, x + vx * dt, z + vz * dt, a.y) < a.y - 0.3) vz = 0;
    }
    const stop = vx * vx + vz * vz < 0.004;
    move(g, a, stop ? 0 : vx, stop ? 0 : vz, dt);
    a.strideX = (a.x - x) / dt;
    a.strideZ = (a.z - z) / dt;
}

export function steer(g, a, dt) {
    // New orders and path recovery can wait until both feet are on a floor.
    if (a.crossing) {
        move(g, a, 0, 0, dt, Math.sign(a.crossing.level - a.y));
        return;
    }
    if (!a.goal) return;
    if (a.recover && dist(a, a.recover) < 0.55) {
        a.recover = null;
        a.way = null;
    }
    const goal = a.recover || a.goal;
    const holding = a.job === 'cover' && dist(a, goal) < (a.height < 1.6 ? 1.52 : 1.16);
    const changing = a.job === 'uniform' && uniformSource(g.world, g.actors, a, g.time);
    a.height = holding || changing ? 1.15 : posture(g, a);
    a.prone = a.height < 1;
    if (a.prone) a.strideX = a.strideZ = 0;
    a.using =
        !!changing ||
        (['repair', 'disable'].includes(a.job) && dist(a, g.objective) < 2.9) ||
        (a.job === 'post' && dist(a, g.post) < 2.5) ||
        (dist(a, g.objective) < 4.4 &&
            a.team === g.attack &&
            (g.objective.kind === 'build' ? a.role === 2 : ['evacuate', 'transmit'].includes(g.objective.kind)));
    let [dx, dz, climb] = changing || a.prone ? [0, 0, 0] : route(g, a, goal, dt);
    if (climb) {
        a.strideX = a.strideZ = 0;
        a.headingX = a.headingZ = a.movingUntil = 0;
        a.timeCheck = g.time + Math.abs(a.crossing.level - a.y) / 3.6 + 1.4;
        move(g, a, 0, 0, dt, climb);
        return;
    }
    // A sighting belongs to this pose only. Never read a hidden actor's
    // changing coordinates between decisions, even at point-blank range.
    if (
        a.target &&
        (!a.target.hp || a.target.disguise > g.time || a.target.shield > g.time || !visible(g.world, a, a.target))
    )
        a.target = null;
    if (!a.target) {
        a.target = null;
        // Only a deliberate stride changes idle facing. Do not turn to track
        // a few centimetres of crowd separation or alternate at a waypoint.
        a.headingX += (a.strideX - a.headingX) * 0.32;
        a.headingZ += (a.strideZ - a.headingZ) * 0.32;
        if (a.headingX ** 2 + a.headingZ ** 2 > 1.6) a.movingUntil = g.time + 0.22;
        const studying = a.role === 4 && !changing && a.focusMine && !a.focusMine.marked ? a.focusMine : null;
        const focus =
            changing ||
            studying ||
            (a.job === 'verge' ? a.goal : null) ||
            (a.memory && g.time < a.lookUntil ? a.memory : a.plan?.focus || (a.movingUntil > g.time ? null : g.objective));
        const x = focus ? focus.x - a.x : a.headingX;
        const z = focus ? focus.z - a.z : a.headingZ;
        if (x * x + z * z > 0.25) {
            const turn = wrap(Math.atan2(z, x) - a.yaw);
            a.yaw = wrap(a.yaw + clamp(turn * 0.45, -dt * 5, dt * 5));
        }
        if (studying) a.pitch += (Math.atan2(studying.y - a.y - a.height * 0.9, Math.hypot(x, z)) - a.pitch) * 0.28;
        else if (changing) a.pitch += (-0.64 - a.pitch) * 0.2;
        else a.pitch *= 0.8;
    } else {
        const b = a.target;
        const delta = wrap(Math.atan2(b.z - a.z, b.x - a.x) - a.yaw);
        a.yaw = wrap(a.yaw + clamp(delta, -dt * 5.8, dt * 5.8));
        const eye = a.y + a.height * 0.9;
        const dy = focusHeight(b) - eye;
        const pitch = Math.atan2(dy, dist(a, b));
        a.pitch += clamp(pitch - a.pitch, -dt * 4, dt * 4);
        // Finish the short dash or rescue first. Close encounters still
        // interrupt movement immediately.
        const moving = a.speed > 1.2 && dist(a, goal) > 0.55 && dist(a, b) > 6;
        const exposed = a.plan && !a.plan.hide && dist(a, b) > 9;
        if (!moving && Math.abs(delta) < 0.11 && g.time >= a.ready && g.time >= a.next) {
            // The view can lag behind a turn beside a corner. Check the
            // actual centre line as well as the ray to the intended target.
            const d = Math.hypot(a.x - b.x, a.z - b.z, dy);
            const c = Math.cos(a.pitch);
            if (
                trace(g.world, a.x, eye, a.z, Math.cos(a.yaw) * c, Math.sin(a.pitch), Math.sin(a.yaw) * c, d) >=
                d - 0.02
            ) {
                let blocked = false;
                if (g.friendly)
                    for (const peer of g.actors) {
                        if (peer === a || peer.team !== a.team || !peer.hp) continue;
                        const x = peer.x - a.x,
                            z = peer.z - a.z,
                            s = Math.sin(a.yaw),
                            c = Math.cos(a.yaw),
                            d = x * c + z * s;
                        if (d > 0 && d < dist(a, b) && Math.abs(x * s - z * c) < 0.5) {
                            blocked = true;
                            break;
                        }
                    }
                if (blocked && !a.prone) {
                    // Yield the obstructed line instead of spending the next burst on a teammate.
                    const sign = a.id % 2 ? 1 : -1;
                    dx -= Math.sin(a.yaw) * sign * 2.7;
                    dz += Math.cos(a.yaw) * sign * 2.7;
                } else if (!blocked) fire(g, a, (0.17 - a.focus * 0.055) * (1.2 - g.difficulty * 0.22));
                a.next = Math.max(a.next, g.time + (exposed ? 0.42 : 0.21) + g.random() * 0.16);
            }
        }
    }
    // Neighbours yield within doorways; no actor can permanently block a path.
    for (const b of g.actors) {
        if (a.prone || b === a || !b.hp || Math.abs(b.y - a.y) > 1.65 || Math.abs(b.x - a.x) > 1 || Math.abs(b.z - a.z) > 1)
            continue;
        const d = dist(a, b);
        if (d < 0.82 && d > 0.001) {
            dx += ((a.x - b.x) * (0.82 - d) * 4) / d;
            dz += ((a.z - b.z) * (0.82 - d) * 4) / d;
        }
    }
    if (g.devices.length) [dx, dz] = avoid(g, a, dx, dz);
    if (a.avoidFire) [dx, dz] = sidestepFire(a, dx, dz);
    if (a.prone && (dx || dz)) {
        a.prone = false;
        a.height = 1.75;
        a.plan = null;
    }
    walk(g, a, dx, dz, dt);
}
