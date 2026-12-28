import { expose, looksFriendly, uniformSource } from './scouting.js';
import { bed } from './passages.js';
import { crossingRoute, flankOrder, sighting } from './flank.js';
import { dist, wrap, clamp, arena } from './maps.js';
import { clear, visible, nearest, onStreet, point, nextStep, cell, field, floorAt, focusHeight, trace } from './world.js';
import { ability, move, fire } from './match.js';
import { shove } from './shove.js';
import { botAimAdjustment } from './marksmanship.js';
import { chooseWeapon, useEquipment, vergeGoal, watchForThrow } from './tactics.js';
import { station, platformStep, deckStep, avoid } from './vantage.js';
import { primary } from './loadout.js';
import { sidestepFire } from './heat.js';
import { wants, revive } from './supplies.js';
import { spaceStep } from './spacing.js';
import { activate } from './devices.js';
import { routePreference } from './groups.js';
import { teamGoal, posture, approachStep, ridgePost } from './teamplay.js';
import { inView, listenYaw, seesEnemy, reportContact } from './perception.js';
import { crewGun, leaveGun } from './placement.js';
import { depotDuty, routesFor } from './depot.js';
import { evacuate, strikeRefuge } from './evacuation.js';
import { investigating, investigate } from './pain.js';
import { crossesConvoy, insideConvoy } from './convoy.js';
import { defendTunnel } from './tunnel-defense.js';
import { blockedLane, descent, detour, freeFeet } from './detour.js';
import { canSabotage, demolitionGoal, reserveCharge } from './demolition.js';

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
        if (!inView(g.world, a, b)) continue;
        if (b.disguise > g.time && !expose(g, a, b)) continue;
        // Don't immediately waste a new uniform on a routine encounter.
        if (a.disguise > g.time && (g.time - a.concealedAt < 4 || dist(a, g.objective) > 7 || ds > 81)) continue;
        const heard = ds < 18 ** 2 && g.time - b.lastShot < 0.5;
        // Prefer continuing an engagement, protecting a helper, or interrupting objective work.
        const threatening = heard && Math.cos(b.yaw - Math.atan2(-dz, -dx)) > 0.92;
        const score =
            -Math.sqrt(ds) +
            (b === a.target ? 6 : 0) +
            (b.using ? 7 : 0) +
            (threatening ? 3 : 0) +
            (b.role === 1 && b.job === 'assist' ? 2 : 0);
        const contact = g.contacts?.[a.team][b.id];
        const stale = !contact || contact.life !== b.life || g.time - contact.at >= 0.25;
        if ((score > weight || stale) && visible(g.world, a, b)) {
            if (stale) reportContact(g, a, b);
            if (score > weight) {
                best = b;
                weight = score;
            }
        }
    }
    if (best !== a.target) {
        a.ready = g.time + 0.22 + 0.33 * (1 - a.focus) + 0.13 * (1 - g.difficulty);
        a.ready += botAimAdjustment(best, g.difficulty).delay;
    }
    a.target = best;
    watchForThrow(g, a, best);
    if (best) {
        a.listen = null;
        a.memory = sighting(g, best);
        a.lookUntil = g.time + 1.6;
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
    if ((g.world.falling.length || a.escape || a.grenadeUntil > g.time) && evacuate(g, a)) return;
    // Finish the crossing before accepting an interaction that stops movement.
    if (a.climbing && a.crossing) return;
    const refuge = g.flights.length && strikeRefuge(g, a);
    if (refuge) {
        leaveGun(g, a);
        a.task = a.focusMine = a.plan = a.pair = a.listen = null;
        a.scan = 0;
        a.using = a.prone = false;
        if (a.y >= 3) {
            descent(g.world, a);
            if (a.perch) a.perch.returning = true;
        } else a.perch = null;
        if (a.goal !== refuge) a.way = a.recover = a.convoyPath = null;
        a.job = 'airCover';
        a.goal = refuge;
        if (dist(a, refuge) < 1.5) perceive(g, a);
        else a.target = null;
        checkProgress(g, a, refuge);
        return;
    }
    if (a.task || (a.scan && a.role === 2)) return;
    perceive(g, a);
    if (a.mounted) return;
    if ((g.world.tunnel || g.world.pass) && defendTunnel(g, a)) {
        chooseWeapon(g, a);
        if (a.target && a.defense.phase === 'peek') useEquipment(g, a);
        return;
    }
    if (g.world.pass && depotDuty(g, a)) {
        const m = g.gun;
        if (a.job !== 'gunner' || !a.goal) {
            a.plan = a.pair = a.way = a.recover = a.defense = a.convoyPath = null;
            a.job = 'gunner';
            a.goal = { x: Math.round(m.x + 0.84), y: m.y, z: Math.round(m.z) };
        }
        checkProgress(g, a, a.goal);
        return;
    }
    if (investigating(g, a)) {
        a.job = 'check';
        a.crateStop = a.listen = null;
        a.stanceUntil = 0;
        a.plan = a.pair = a.way = a.recover = null;
        a.goal = a.response;
        a.prone = false;
        return;
    }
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
    const slot = a.id % g.teamSize;
    const order = g.order;
    if (order?.ids.includes(a.id)) {
        const position = ['medic', 'supply'].includes(order.code) ? g.actors[order.sender ?? g.player] : order;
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
    if (o.tank) {
        // Walk alongside the tracks. Going to the centre would leave the
        // engineer trying to path through the hull and block other escorts.
        if (!attack && a.role === 0 && !o.broken) {
            // Reserve two different overlooks ahead of the escorted vehicle.
            // A firing solution still requires individual sight and a clear trajectory.
            const x = Math.min(g.world.site.gate[0] - 3, o.x + (slot === 5 ? 23 : 15));
            const path = g.world.site.route[1][3];
            const i = path.findIndex(([u]) => u > x);
            const [u, v] = path[Math.max(0, i - 1)];
            const z = i < 0 ? path.at(-1)[1] : !i ? v : v + (path[i][1] - v) * (x - u) / (path[i][0] - u);
            propose(59, 'guard', { x, z: z + (slot === 5 ? -2.7 : 2.7) });
        }
        if (attack && (a.role === 2 || slot === 0 || slot === 5)) {
            const side = slot % 8 < 4 ? -1 : 1;
            const offset = slot >= 8 ? -2.35 : a.role === 2 ? -0.75 : 0.85;
            const c = Math.cos(o.yaw), s = Math.sin(o.yaw);
            const repair = o.broken && a.role === 2;
            propose(repair ? 112 : 64, repair ? 'repair' : 'escort', {
                x: o.x + c * offset - s * side * 2.45,
                z: o.z + s * offset + c * side * 2.45,
            });
        }
    } else if (o.kind === 'demolish') {
        const charge = g.devices.find(m => m.depot);
        if (!charge && attack && a.role === 2) propose(99, 'plant', o);
        if (!attack && a.role === 2) propose(104, 'disarm', charge || o);
        if (charge && attack && dist(a, charge) < 8)
            propose(110, 'withdraw', { x: charge.x - 8, z: charge.z + (slot % 8 < 4 ? 4 : -4) });
    } else if (o.path && !(o.protectedUntil > g.time)) {
        if (attack && o.broken && a.role === 2) {
            // The navigation target must stay outside the solid cargo bed.
            const hull = g.world.convoy;
            const side = slot % 8 < 4 ? -1.95 : 1.95;
            propose(109, 'repair', hull ? { x: o.x - hull.s * side, z: o.z + hull.c * side } : o);
        }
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
        const resume = o.path && !o.broken && !o.working && (slot === 0 || slot === 5);
        propose(a.role === 2 && o.kind === 'build' ? 91 : resume ? 82 : 55, 'work', {
            x: o.x + Math.cos(angle) * radius,
            z: o.z + Math.sin(angle) * radius,
        });
    } else {
        const angle = slot * 2.399 + a.prefer + Math.floor(g.time / 18) * 0.7;
        // Keep a pair on the point, bring the inner screen back when it is contested.
        const r = slot % 3 === 0 || (o.working && slot % 2 === 0) ? 2.85 : 5 + slot * (g.teamSize === 16 ? 0.4 : 0.56);
        propose(52, 'guard', { x: o.x + Math.cos(angle) * r, z: o.z + Math.sin(angle) * r });
    }
    // Ducking behind a crate breaks sight. Keep the chosen side through
    // that loss of contact instead of undoing the move at the next decision.
    const stop = a.crateStop;
    if (stop) {
        if (stop.box.gone || stop.stage !== g.stage || stop.until <= g.time || a.perch || a.crossing ||
            !g.world.walk[stop.cell] || visible(g.world, a.target || stop.from, stop.spot)) {
            a.crateStop = null;
            a.peekUntil = g.time + 0.68;
        } else if (value < 81) propose(81, 'cover', stop.spot);
    }
    if (value < 70 && (a.hp < a.max * 0.5 || a.reload || a.shelter?.until > g.time)) {
        const spot = shelter(g, a);
        if (spot) propose(70, 'cover', spot);
    }
    if (a.target && (a.hp < a.max * 0.5 || a.reload) && value < 70 && !(a.peekUntil > g.time)) {
        // When under pressure choose a nearby screened position on the objective side.
        let best = Infinity,
            cover = null;
        for (const box of g.world.fragile) {
            const { x, z, kind, gone } = box;
            if (gone || kind !== 'crate') continue;
            const d = Math.hypot(a.x - x, a.z - z);
            if (d > 7) continue;
            const angle = Math.atan2(z - a.target.z, x - a.target.x);
            const cell = nearest(g.world, x + 2 * Math.cos(angle), z + 2 * Math.sin(angle));
            const spot = { ...point(cell), y: g.world.level[cell], height: 1.15 };
            const price = d + dist(spot, o) * 0.35;
            if (price < best && !visible(g.world, a.target, spot)) {
                cover = { box, spot, cell };
                best = price;
            }
        }
        if (cover) {
            const { x, y, z, height } = a.target;
            a.crateStop = {
                ...cover, from: { x, y, z, height }, stage: g.stage,
                until: g.time + 1.05 + Math.min(1.45, dist(a, cover.spot) / 4),
            };
            propose(70, 'cover', cover.spot);
        }
    }
    // A brief loss of sight while ducking is too short to start changing.
    if (a.role === 4 && !a.perch && !a.target && !a.crossing && !a.avoidFire && a.disguise <= g.time &&
        (!a.memory || g.time - a.memory.at >= 0.65)) {
        const body = uniformSource(g.world, g.actors, a, g.time, 10);
        if (body) propose(84 - dist(a, body), 'uniform', body);
    }
    if (a.role === 2 && value < 67) {
        const site = demolitionGoal(g, a);
        if (site) propose(67, 'breach', site);
    }
    if (a.role === 2 && value < 60 && !reserveCharge(g, a)) {
        const patch = vergeGoal(g, a);
        if (patch) propose(60, 'verge', patch);
    }
    if (a.retreat?.until > g.time) propose(140, 'withdraw', a.retreat);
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
    const ridge = g.world.pass && ridgePost(g, a, job);
    if (!ridge && a.y >= 3) descent(g.world, a);
    const watch = !ridge && job !== 'breach' && (a.y >= 0 || onStreet(g.world, a)) && station(g, a, job, goal);
    if (watch) {
        goal = watch;
        job = a.perch.rescue ? job : 'watch';
        a.recover = null;
    }
    if (ridge) {
        a.pair = null;
        a.plan = ridge;
        goal = ridge.spot;
    } else if (job === 'flank') {
        a.pair = null;
        a.plan = flank;
    } else goal = teamGoal(g, a, job, goal);
    const destination = nearest(g.world, goal.x, goal.z, goal.y);
    const pos = point(destination);
    if (goal.y < -0.01 || g.world.pass) pos.y = g.world.level[destination];
    if (a.job !== job || !a.goal || dist(pos, a.goal) > 0.9 || a.goal.y !== pos.y) {
        if (a.plan && a.goal && dist(a, a.goal) < 0.7) a.timeCheck = g.time + 1.4;
        a.way = null;
    }
    if (job === 'uniform') a.recover = null;
    a.job = job;
    a.goal = pos;
    // Let the last shot settle and face the support. A distant contact
    // must not keep restarting a firing burst at the planting point.
    if (job === 'breach' && dist(a, goal) < 1.5 && a.target && dist(a, a.target) > 9 &&
        g.time - a.hitAt > 1.1) a.target = null;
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
    checkProgress(g, a, pos, watch, goal);
}

function checkProgress(g, a, pos, watch, goal) {
    if (a.crossing) return;
    if (a.timeCheck === undefined || a.timeCheck <= g.time) {
        const walking = !a.prone && !a.using && !a.task && !a.mounted && a.vy === 0;
        const stalled = walking && Math.hypot(a.x - a.lastX, a.z - a.lastZ) < 0.5;
        const seeking = walking && !(stalled && freeFeet(g, a)) && dist(a, pos) > 1.6 &&
            !(watch && (a.y >= 3 || dist(a, goal) < 1.25));
        if (!seeking) a.progress = null;
        const advancing = a.recover?.lane && a.recover !== a.lastRecovery;
        a.lastRecovery = a.recover;
        const lane = seeking && (!a.recover || stalled) && !advancing && blockedLane(g, a, pos, stalled);
        if (seeking && !advancing && (stalled || lane)) {
            a.stuck++;
            a.way = a.convoyPath = null;
            a.recover = detour(g, a, pos, lane);
            if (lane) {
                a.progress = null;
                a.diverted = lane;
            }
        } else a.stuck = 0;
        a.timeCheck = g.time + 1.4;
        a.lastX = a.x;
        a.lastZ = a.z;
    }
}
// A moving obstacle should never invalidate the shared, static route fields.
// Only search the streets immediately around a blocked waypoint. Follow the
// chosen side until clear, even if the global route still points through it.
function passVehicle(w, a, goal, waypoint) {
    const t = w.convoy;
    if (!t || a.y < -0.3 || a.y >= t.y + t.height || Math.abs(a.x - t.x) > 7 || Math.abs(a.z - t.z) > 7) {
        a.convoyPath = null;
        return waypoint;
    }
    const plan = a.convoyPath;
    if (plan && plan.links === w.links && dist(plan.goal, goal) < 1.2 && dist(plan, t) < 0.55 &&
        Math.abs(plan.yaw - t.yaw) < 0.15) {
        while (plan.path.length && dist(a, plan.path.at(-1)) < 0.3) plan.path.pop();
        if (plan.path.length && !crossesConvoy(t, a, plan.path.at(-1))) return plan.path.at(-1);
    }
    a.convoyPath = null;
    if (!crossesConvoy(t, a, waypoint)) return waypoint;
    const alongside = insideConvoy(t, goal.x, goal.z, goal.y || 0);
    if (alongside && dist(a, goal) < (t.tank ? 3.6 : 2.45)) return standingPoint(a);
    const start = nearest(w, a.x, a.z, a.y), costs = field(w, goal);
    const queue = [{ x: a.x, z: a.z, i: start, depth: 0 }], seen = new Set([start]);
    let best, score = Infinity;
    for (let j = 0; j < queue.length; j++) {
        const from = queue[j];
        if (from.depth >= 9) continue;
        for (const i of w.links[from.i]) {
            if (seen.has(i) || !costs[i] || Math.abs(w.level[i] - (t.tank ? w.level[from.i] : a.y)) > 0.55) continue;
            const p = point(i);
            if (crossesConvoy(t, from, p)) continue;
            seen.add(i);
            const next = { x: p.x, z: p.z, i, depth: from.depth + 1, from };
            queue.push(next);
            const blocked = crossesConvoy(t, p, goal);
            if (!alongside && costs[i] >= costs[start] && blocked) continue;
            const value = next.depth + costs[i] + dist(p, goal) * 0.25 + (blocked ? 5 : 0);
            if (value < score) { best = next; score = value; }
        }
    }
    if (!best) return standingPoint(a);
    const path = [];
    for (let p = best; p.from; p = p.from) path.push({ x: p.x, z: p.z, y: w.level[p.i] });
    a.convoyPath = { path, goal, x: t.x, z: t.z, yaw: t.yaw, links: w.links };
    return path.at(-1);
}

function standingPoint(a) {
    return { x: a.x, z: a.z, y: a.y };
}

// Arrival and local separation must balance continuously. A full walking
// speed on one side of a fixed stopping radius makes neighbours reverse
// every other tick when two bots are assigned the same destination.
function route(g, a, goal, dt) {
    if (goal === a.recover) {
        const speed = Math.min(3.55 / Math.max(0.3, dist(a, goal)), 1 / dt);
        return [(goal.x - a.x) * speed, (goal.z - a.z) * speed, 0];
    }
    if (a.job === 'defendTunnel') {
        const d = dist(a, goal), speed = Math.min(3.35, Math.max(0, d - 0.075) * 8) / (d || 1);
        return [(goal.x - a.x) * speed, (goal.z - a.z) * speed, 0];
    }
    const platform = a.perch && platformStep(a, dt);
    if (platform) return platform;
    if (!a.way || dist(a, a.way) < 0.25)
        a.way = approachStep(g.world, a, goal) || nextStep(routesFor(g, a), a, goal, routePreference(g, a));
    if (g.world.convoy || a.convoyPath) a.way = passVehicle(g.world, a, goal, a.way);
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
    const braking = dx * a.strideX + dz * a.strideZ < a.strideX ** 2 + a.strideZ ** 2;
    const blend = a.escape
        ? Math.min(1, 44 * dt / Math.max(delta, 0.01), dt * 18)
        : Math.min(1 - Math.exp(-(braking ? 16 : 12) * dt), (braking ? 38 : 32) * dt / Math.max(delta, 0.01));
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

// A fresh sight picture is required for every round. A short cluster
// in the cone of fire can justify a longer burst than an isolated target.
function fireBurst(g, a, b, d) {
    if (a.role === 0 && a.slot === 5 && !a.launcherOnly) return activate(g, a, 'flame');
    fire(g, a, (0.17 - a.focus * 0.055) * (1.2 - g.difficulty * 0.22));
    if (a.lastShot !== g.time || a.slot !== 3 || !a.ammo || !b.hp) return false;
    const heavy = a.role === 0;
    if (!heavy && a.role !== 1 && a.role !== 3) return false;
    const burst = a.burst;
    if (burst?.target === b && burst.life === b.life && burst.until >= g.time && burst.left > 0) {
        burst.until = a.next + 0.065;
        return --burst.left > 0;
    }
    const group = d < 35 && g.actors.some(t => t !== b && t.team !== a.team && t.hp &&
        Math.abs(wrap(Math.atan2(t.z - a.z, t.x - a.x) - a.yaw)) < 0.2 &&
        Math.abs(t.y - b.y) < 2.5 && dist(t, b) < 8 && seesEnemy(g, a, t));
    const chance = heavy ? (d < 12 ? 0.68 : 0.35) : (d < 10 ? 0.34 : 0.1);
    if (!group && (d > (heavy ? 26 : 17) || g.random() >= chance)) return false;
    const left = (group ? (heavy ? 3 : 2) : heavy ? 2 : 1) + Math.floor(g.random() * 2);
    a.burst = { target: b, life: b.life, left, until: a.next + 0.065 };
    return true;
}

// A cut can put the centre of a stationary bot over a gap while the
// collision radius still touches the rim. Normal cliff avoidance vetoes
// even the first step back. Find a foothold within that same footprint.
function regainFooting(g, a, dt) {
    if ((a.rungs && !a.rungs.gaps) || (!a.vy && a.y <= 0)) return false;
    const w = g.world, { x, y, z } = a;
    if (!a.vy && floorAt(w, x, z, y) >= y - 0.18) return false;
    if (a.target && !seesEnemy(g, a, a.target)) a.target = null;
    leaveGun(g, a);
    // A single step down the crater rim briefly has a vertical velocity.
    // Keep the way out while landing it. Real falls still drop the route.
    if (!a.recover?.lane || a.vy >= 0 || !onStreet(w, a) || y - floorAt(w, x, z, y) > 0.3)
        a.recover = null;
    a.task = a.way = a.crossing = a.perch = a.landingAt = null;
    a.scan = a.strideX = a.strideZ = 0;
    a.using = false;
    if (!a.vy && floorAt(w, x, z, y, false, 0.34) >= y - 0.18) {
        let best = Infinity, dx = 0, dz = 0;
        for (const b of w.bins[cell(x, z)]) {
            if (b.gone || b.parent?.gone) continue;
            for (const s of b.solids || [[b.x0, b.y, b.z0, b.x1, b.y + b.h, b.z1]]) {
                if (Math.abs(s[4] - y) > 0.18 || x < s[0] - 0.34 || x > s[3] + 0.34 ||
                    z < s[2] - 0.34 || z > s[5] + 0.34) continue;
                const u = clamp(x, s[0], s[3]), v = clamp(z, s[2], s[5]);
                const d = Math.hypot(u - x, v - z);
                if (!d || d >= best || floorAt(w, u, v, y) < y - 0.18) continue;
                best = d;
                dx = u - x;
                dz = v - z;
            }
        }
        if (best < Infinity) {
            // A surviving post can block the retreat. In that case slide
            // off the lip rather than balancing against the post forever.
            const back = clear(w, x + dx, z + dz, y, 0.34, a.height);
            const speed = back ? Math.min(1 / dt, 2.4 / best) : -1.5 / best;
            move(g, a, dx * speed, dz * speed, dt);
            return true;
        }
    }
    // Continue the normal apex, collision and landing damage calculation
    // even while orders are missing, interrupted or waiting for a ladder.
    move(g, a, 0, 0, dt);
    return true;
}

export function steer(g, a, dt) {
    if (regainFooting(g, a, dt)) return;
    // Check warnings at the movement rate. The first pieces may already
    // have broken loose by the time the next ordinary decision is due.
    if ((g.world.falling.length || a.escape || a.grenadeUntil > g.time) && evacuate(g, a)) {
        leaveGun(g, a);
        a.scan = 0;
        a.focusMine = null;
        a.task = null;
        a.using = false;
        const x = a.escape.x - a.x, z = a.escape.z - a.z, d = Math.hypot(x, z);
        const speed = Math.min(8.6, d * 9) / (d || 1);
        if (d > 0.2) a.yaw = wrap(a.yaw + clamp(wrap(Math.atan2(z, x) - a.yaw), -dt * 5, dt * 5));
        walk(g, a, x * speed, z * speed, dt);
        return;
    }
    if (a.job !== 'airCover' && crewGun(g, a, dt, fire, walk)) return;
    if (a.task || (a.role === 2 && a.scan)) {
        const task = a.task;
        const depot = task?.target === g.objective;
        a.using = depot || !!a.scan;
        a.showSlot = task?.kind === 'bomb' && !depot ? 6 : 5;
        a.showUntil = g.time + 0.1;
        if (task?.kind === 'syringe') {
            // The interaction radius includes the approach. Take the last step
            // under normal collision rules and leave room for the casualty to rise.
            const b = task.target;
            const x = b.x - a.x, z = b.z - a.z, d = Math.hypot(x, z);
            const yaw = d > 0.05 ? Math.atan2(z, x) : a.yaw;
            a.yaw = wrap(a.yaw + clamp(wrap(yaw - a.yaw), -6 * dt, 6 * dt));
            a.pitch += (Math.atan2(b.y + 0.28 - a.y - 0.96, Math.max(0.55, d)) - a.pitch) * 0.2;
            if (task.last === g.time) a.strideX = a.strideZ = 0;
            if (!a.prone && !b.hp && b.down > g.time && Math.abs(a.y - b.y) < 0.45 && Math.abs(d - 0.64) > 0.05) {
                const speed = clamp((d - 0.64) * 6, -1.1, 2.7);
                walk(g, a, Math.cos(yaw) * speed, Math.sin(yaw) * speed, dt);
            } else {
                a.speed = a.strideX = a.strideZ = 0;
                spaceStep(g, a, a.x, a.z, dt);
            }
            revive(g, a);
            return;
        }
        a.speed = a.strideX = a.strideZ = 0;
        a.pitch += (-0.63 - a.pitch) * 0.18;
        if (task?.kind === 'bomb' && !depot && (reserveCharge(g, a) ||
            (a.job === 'breach' && !canSabotage(g, a)))) {
            a.task = null;
            a.demolition = null;
            return;
        }
        if (task?.kind === 'bomb' && !depot && !task.target && activate(g, a, 'bomb')) {
            a.demolition = null;
            a.deviceAt = g.time + 18;
            a.retreat = { x: a.x - 9 * Math.cos(a.yaw), z: a.z - 9 * Math.sin(a.yaw), until: g.time + 3 };
        }
        if (a.task && g.time - a.task.last > 0.06) a.task = null;
        return;
    }
    // A new pose must pass the same test as first contact, including on a ladder.
    if (a.target && !seesEnemy(g, a, a.target)) a.target = null;
    if (a.target && a.y >= 2 && !a.crossing && a.job !== 'airCover' && g.time >= a.ready &&
        dist(a, a.target) < 1.65 && shove(g, a, a.target)) {
        a.burst = null;
        a.strideX = a.strideZ = 0;
        move(g, a, 0, 0, dt);
        return;
    }
    // New orders and path recovery can wait until both feet are on a floor.
    if (a.crossing) {
        move(g, a, 0, 0, dt, Math.sign(a.crossing.level - a.y));
        // Start the walking progress check at the actual dismount. Time on
        // the rungs or in the queue is not time spent stuck on the ground.
        if (!a.crossing) {
            a.lastX = a.x;
            a.lastZ = a.z;
            a.timeCheck = g.time + 1.4;
        }
        return;
    }
    // A stage change or revive can clear the goal between decisions.
    if (!a.goal) return;
    if (a.job === 'check') {
        if (a.goal !== a.response || !investigating(g, a)) {
            walk(g, a, 0, 0, dt);
            return;
        }
        let [dx, dz] = investigate(g, a, dt, fire);
        if (g.devices.length) [dx, dz] = avoid(g, a, dx, dz);
        walk(g, a, dx, dz, dt);
        return;
    }
    if (a.recover?.lane && a.recover.lane.stage !== g.stage) a.recover = null;
    if (a.recover && (g.time >= a.recover.until || Math.abs(a.y - a.recover.y) > 0.45 ||
        dist(a, a.recover) < 0.23 || dist(a, a.goal) < 0.75)) {
        a.recover = g.time < a.recover.until && dist(a, a.recover) < 0.23 && dist(a, a.goal) >= 0.75
            ? a.recover.next : null;
        a.way = null;
    }
    const goal = a.recover || a.goal;
    const holding = a.job === 'cover' && !a.recover && dist(a, goal) < (a.height < 1.6 ? 1.52 : 1.16);
    const changing = a.job === 'uniform' && uniformSource(g.world, g.actors, a, g.time);
    const defense = a.job === 'defendTunnel' && a.defense;
    const preparing = a.job === 'breach' && !a.recover && dist(a, goal) < 1.5 && !a.target;
    const desired = defense ? (defense.phase === 'peek' && defense.screened ? 1.75 : 1.15) :
        holding || changing || preparing ? 1.15 : posture(g, a);
    // A sighting or a small correction at a waypoint must not cause a
    // second stance change before the first one has time to finish.
    const deliberate = !changing && !a.avoidFire && !a.perch &&
        ['guard', 'work', 'cover', 'patrol', 'pickup', 'flag', 'assist', 'uniform', 'post', 'flank'].includes(a.job);
    if (!deliberate || desired < 1 || a.prone || !(a.stanceUntil > g.time)) {
        if (desired !== a.height) a.stanceUntil = deliberate || changing ? g.time + (desired < 1.6 ? 0.76 : 0.62) : 0;
        if (desired <= a.height || clear(g.world, a.x, a.z, a.y, 0.34, desired)) a.height = desired;
        else if (a.height < 1 && clear(g.world, a.x, a.z, a.y, 0.34, 1.15)) a.height = 1.15;
    }
    // A low ceiling after a blast may force a short crawl out. Only an
    // actual sentry order locks the feet and occupies the prone slot.
    a.prone = desired < 1 && a.height < 1;
    if (a.prone) a.strideX = a.strideZ = 0;
    a.using = a.job !== 'airCover' && !defense && (
        !!changing ||
        (a.job === 'plant' && dist(a, g.objective) < 3) ||
        (['repair', 'disable'].includes(a.job) && dist(a, g.objective) < (g.objective.tank ? 3.65 : 2.9)) ||
        (a.job === 'post' && dist(a, g.post) < 2.5) ||
        (dist(a, g.objective) < 4.4 &&
            a.team === g.attack &&
            (g.objective.kind === 'build' ? a.role === 2 : ['evacuate', 'transmit'].includes(g.objective.kind))));
    let [dx, dz, climb] = changing || a.prone ? [0, 0, 0] : route(g, a, goal, dt);
    if (climb) {
        a.strideX = a.strideZ = 0;
        a.headingX = a.headingZ = a.movingUntil = 0;
        move(g, a, 0, 0, dt, climb);
        return;
    }
    if (!a.target) {
        // Only a deliberate stride changes idle facing. Do not turn to track
        // a few centimetres of crowd separation or alternate at a waypoint.
        a.headingX += (a.strideX - a.headingX) * 0.32;
        a.headingZ += (a.strideZ - a.headingZ) * 0.32;
        if (a.headingX ** 2 + a.headingZ ** 2 > 1.6) a.movingUntil = g.time + 0.22;
        const studying = a.role === 4 && !changing && a.focusMine && !a.focusMine.marked ? a.focusMine : null;
        const focus =
            changing ||
            studying ||
            (a.job === 'breach' && dist(a, goal) < 1.5 ? a.demolition?.aim : null) ||
            (a.job === 'verge' ? a.goal : null) ||
            (a.memory && g.time < a.lookUntil ? a.memory : a.plan?.focus || (a.movingUntil > g.time ? null : g.objective));
        const x = focus ? focus.x - a.x : a.headingX;
        const z = focus ? focus.z - a.z : a.headingZ;
        const bearing = !defense && !changing && !studying ? (a.alert > g.time && g.time - a.hitAt < 0.75
            ? a.hitYaw : listenYaw(g, a)) : undefined;
        if (bearing !== undefined || x * x + z * z > 0.25) {
            const turn = wrap((bearing ?? Math.atan2(z, x)) - a.yaw);
            const rate = bearing !== undefined ? 5 : 4.5;
            a.yaw = wrap(a.yaw + clamp(turn * (1 - Math.exp(-13 * dt)), -dt * rate, dt * rate));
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
        if (!moving && Math.abs(delta) < 0.11 && g.time >= a.ready && g.time + 1e-8 >= a.next) {
            // The view can lag behind a turn beside a corner. Check the
            // actual centre line as well as the ray to the intended target.
            const d = Math.hypot(a.x - b.x, a.z - b.z, dy);
            const c = Math.cos(a.pitch);
            if (
                trace(g.world, a.x, eye, a.z, Math.cos(a.yaw) * c, Math.sin(a.pitch), Math.sin(a.yaw) * c, d, null, true) >=
                d - 0.02
            ) {
                let blocked = false;
                if (g.friendly)
                    for (const peer of g.actors) {
                        if (peer === a || !peer.hp || !looksFriendly(a, peer, g.time)) continue;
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
                }
                if (blocked || !fireBurst(g, a, b, d)) {
                    a.burst = null;
                    a.next = Math.max(a.next, g.time + (exposed ? 0.42 : 0.21) + g.random() * 0.16);
                }
            }
        }
    }
    // Neighbours yield within doorways; no actor can permanently block a path.
    for (const b of g.actors) {
        if (a.prone || b === a || !b.hp || Math.abs(b.x - a.x) > 1.25 || Math.abs(b.z - a.z) > 1.25 ||
            a.y + a.height <= b.y + 0.08 || b.y + b.height <= a.y + 0.08)
            continue;
        const d = dist(a, b);
        // Leave passing room before contact. On a head-on approach each
        // walker keeps to its own right. Don't circle a shared destination.
        if (d > 0.01 && d < 1.24 && dist(a, goal) > 1.16) {
            const x = (b.x - a.x) / d, z = (b.z - a.z) / d;
            const ahead = (goal.x - a.x) * x + (goal.z - a.z) * z;
            const closing = dx * x + dz * z;
            const passing = a.yieldTo === b.id && g.time < a.yieldUntil;
            if (ahead > d && (passing || (closing > 0.7 && Math.abs(dx * z - dz * x) < closing * 0.7))) {
                if (!passing) {
                    const tangent = (goal.z - a.z) * x - (goal.x - a.x) * z;
                    a.yieldSide = tangent < -0.16 ? -1 : 1;
                    a.yieldTo = b.id;
                    a.yieldUntil = g.time + 0.65;
                }
                const change = (a.yieldSide * 3.25 + dx * z - dz * x) * Math.min(1, (1.24 - d) * 2.7);
                dx -= z * change;
                dz += x * change;
                a.way = null;
            }
        }
        if (d < 0.82 && d > 0.001) {
            dx += ((a.x - b.x) * (0.82 - d) * 4) / d;
            dz += ((a.z - b.z) * (0.82 - d) * 4) / d;
        }
    }
    if (g.devices.length) [dx, dz] = avoid(g, a, dx, dz);
    if (a.avoidFire && (!a.recover || dist(a.avoidFire, a.recover) < 0.68 + a.avoidFire.size * 1.18))
        [dx, dz] = sidestepFire(a, dx, dz);
    if (a.prone && (dx || dz)) {
        a.prone = false;
        a.height = 1.75;
        a.plan = null;
    }
    walk(g, a, dx, dz, dt);
}
