import { emplacement, gunTick, gunView, leaveGun, operate } from './placement.js';
import { shutterTick } from './depot.js';
import { breath, bloom, botAimAdjustment, impulse, recoverAim } from './marksmanship.js';
import { tryLedgeFall, ledgeStep } from './ledge.js';
import { trackContact } from './overrun.js';
import { spaceStep, waitForRungs } from './spacing.js';
import { pressureStep } from './pressure.js';
import { shove } from './shove.js';
import { bulletHit, bulletStep, bulletPass } from './bullet-response.js';
import { fallenContact } from './fallen-contact.js';
import { crawlTick } from './crawl.js';
import { kernel, stride } from './physics.js';
import { teamSizeOf, respawnDelays, missionMinutes, roles, STEP, rank, random, clamp, dist, wrap, spawns, arena, PANZER_SECONDS } from './maps.js';
import { makeWorld, rebuild, nearest, point, floorAt, sweep, clear, trace, visible, withinReach, onStreet, flagHeight, atFlag } from './world.js';
import { placeConvoy, separateConvoy } from './convoy.js';
import { startLeg, escortStep, depotStep, serviceVehicle, vehicleAccess, missionRadio } from './escort.js';
import { changeUniform, expose, looksFriendly } from './scouting.js';
import { boostMedic } from './tactics.js';
import { heatTick } from './heat.js';
import { think, steer } from './squad.js';
import { fallenPoint, painTick } from './pain.js';
import { groundStep, inView, reportContact, mapContacts } from './perception.js';
import {
    event,
    points,
    health,
    emptySkills,
    chargeTimes,
    contactZone,
    damage,
    suffer,
    refresh,
    joinWave,
    ACCURACY,
    SENSE,
    incapacitate,
} from './rules.js';
import { provisions, collect, dropPack, revive, supplyAlly, postTick } from './supplies.js';
import { seconds, workView } from './fieldwork.js';

import { climbAccess, approach } from './landscape.js';
import { ladderLayout } from './rungs.js';
import { loadout, hasFlame, primary, profile, slots, finishReload, reload, LAUNCH_INTERVAL } from './loadout.js';
import { prepareDamage } from './collapse.js';
import { activate, blast, equipmentView, equipmentTick, projectileTick, impactCover, unavailable } from './devices.js';
import { personnel } from './personnel.js';

const roster = [0, 1, 2, 3, 4, 0, 1, 2];
export function createMatch({
    index = 0,
    team = 0,
    teamSize: requestedSize,
    role = 0,
    difficulty = 1,
    friendly = true,
    respawnDelay,
    seed = 713,
    botsOnly = false,
    xp = emptySkills(),
    mode = 'objective',
    attack = index % 2,
} = {}, previousActors, preparedWorld) {
    const teamSize = teamSizeOf(requestedSize);
    const launcherOnly = mode === 'panzerfaust';
    const world = preparedWorld ?? makeWorld(index, launcherOnly, arena(mode)),
        site = world.site;
    const g = {
        index,
        world,
        gun: emplacement(world),
        tick: 0,
        time: 0,
        duration: missionMinutes(site, teamSize) * 60,
        random: random(seed),
        painRandom: random(seed ^ 0x3c87f061),
        team,
        difficulty,
        friendly,
        respawnDelay: respawnDelays.includes(respawnDelay) ? respawnDelay : respawnDelays[0],
        attack,
        mode,
        leg: 0,
        seed,
        botsOnly,
        baseSpawn: !!site.depot && team !== attack && !arena(mode),
        ...provisions(index),
        devices: [],
        flights: [],
        strikesUsed: 0,
        shells: [],
        stage: 0,
        progress: 0,
        flag: -1,
        flagTime: 0,
        checkpoint: 0,
        winner: -1,
        actors: [],
        events: [],
        objective: null,
        order: null,
        spot: null,
        teamSize,
        reports: [],
        contacts: [[], []],
        contactRadio: [{ next: 0, last: -Infinity }, { next: 0, last: -Infinity }],
        flanks: [],
        player: team * teamSize,
        xp: arena(mode) ? emptySkills() : Object.assign(emptySkills(), xp),
        role: launcherOnly ? 0 : role,
        revived: 0,
        actions: 0,
        score: [0, 0],
        stats: { downs: 0, revives: 0, work: 0 },
        commands: 0,
    };
    for (let id = 0; id < 2 * teamSize; id++) {
        const side = Math.floor(id / teamSize), position = id % teamSize;
        const player = id === g.player && !botsOnly;
        const member = personnel(index, side)[position];
        const a = {
            id,
            name: member.name,
            appearance: member.appearance,
            team: side,
            launcherOnly,
            // Mission stock belongs to the player, independent of deaths and class changes.
            grenades: launcherOnly ? 0 : 2,
            role: launcherOnly ? 0 : player ? role : roster[position % roster.length],
            human: player,
            xp: player ? g.xp : previousActors?.[id].xp.slice() ?? emptySkills(),
            kills: 0,
            heads: 0,
            deaths: 0,
            points: 0,
            assists: 0,
            revives: 0,
            life: 0,
            hitAt: -5,
            lastShot: -5,
            prone: false,
            prefer: g.random(),
            tempo: g.random(),
            focus: g.random(),
            seed: g.random(),
            remember: null,
        };
        g.actors.push(a);
    }
    if (arena(mode)) {
        g.duration = launcherOnly ? PANZER_SECONDS : 180;
        if (launcherOnly) g.packs = g.packs.filter(p => p.kind === 'health');
    }
    for (const a of g.actors) spawn(g, a);
    if (arena(mode)) g.objective = { x: 0, z: 0, kind: mode };
    else changeStage(g, 0);
    event(g, 'radio', g.actors[g.player], 'start');
    return g;
}
function deploymentCell(g, a, x, z, sign) {
    const row = a.id % g.teamSize;
    const jitter = g.random() * 4 - 2;
    const lateral = ((row % roster.length) - 3.5) * 1.5;
    const single = g.teamSize === 8;
    // Deploy in two staggered rows. Search connected cells if a wall or
    // teammate would compress several arrivals into the same doorway.
    const back = row >= roster.length;
    const start = nearest(g.world, x + sign * (single ? jitter : (back ? -1.6 : 1.6) + jitter * 0.45),
        z + lateral + (back ? 0.5 : 0));
    const cells = new Set([start]);
    for (const cell of cells) {
        const p = point(cell);
        if (!g.actors.some(b => b !== a && b.hp && dist(b, p) < 0.96)) return p;
        for (const next of g.world.links[cell]) if (g.world.level[next] >= -0.3) cells.add(next);
    }
    return point(start);
}
// The human shares the campaign XP array. Remove earned bonuses without
// respawning, replenishing equipment or touching other match statistics.
export function resetRanks(g) {
    if (g.botsOnly || arena(g.mode)) return;
    const a = g.actors[g.player];
    g.xp.fill(0);
    a.points = 0;
    a.dealt = a.taken = a.frag = false;
    a.review = g.time + 30;
    health(g, a);
    a.capacity = primary[a.role].clip * 3;
    a.reserve = Math.min(a.reserve, a.capacity);
    if (a.role === 1) {
        a.limit = 10;
        a.syringes = Math.min(a.syringes, a.limit);
        a.braced = 0;
    }
    if (!slots(a.role, a.xp).includes(a.slot)) a.slot = 3;
    g.events = g.events.filter(e => e.type !== 'promotion');
}
export function spawn(g, a) {
    const forward = a.team === g.attack,
        sign = forward ? 1 : -1;
    const locations = spawns(g, a.team);
    const inside = g.world.pass && !forward && (a.id % 8 === 5 || a.id % 8 === 2);
    const { x, z } = (a.human ? a.baseSpawn ?? g.baseSpawn : inside) ? locations[0] : locations.at(-1);
    const pos = deploymentCell(g, a, x, z, sign);
    health(g, a);
    const limit = a.role === 1 ? (rank(a.xp[1]) >= 2 ? 12 : 10) : 0;
    const extra = +(rank(a.xp[ACCURACY]) >= 1) + +(a.role === 1 && rank(a.xp[1]) >= 1);
    Object.assign(a, pos, {
        y: floorAt(g.world, pos.x, pos.z, 3.2, true),
        apex: null,
        topOut: null,
        rungs: null,
        convoyPath: null,
        crossing: null,
        passageTrip: null,
        defense: null,
        wellDirection: 0,
        strideX: 0,
        strideZ: 0,
        headingX: 0,
        headingZ: 0,
        movingUntil: 0,
        detour: null,
        yieldTo: null,
        fireDetour: null,
        climbing: false,
        detached: false,
        landingDelay: 0,
        ladderYaw: 0,
        vy: 0,
        height: 1.75,
        yaw: forward ? 0 : Math.PI,
        pitch: 0,
        hp: a.base,
        helmet: true,
        headshot: false,
        fall: null,
        crawlAt: 0,
        shock: null,
        bullet: null,
        releaseFire: false,
        crouched: false, recoil: null, reachUntil: 0, directional: false,
        ...loadout(a, extra),
        limit,
        syringes: limit,
        pickupAt: 0,
        received: null,
        review: g.time + 30,
        dealt: false,
        taken: false,
        frag: false,
        disguise: 0,
        uniformTaken: false,
        coverRole: null,
        coverName: null,
        exposedUntil: 0,
        spottedUntil: 0,
        tryVerge: 0,
        vergeUntil: 0,
        uniformId: null,
        uniformLife: null,
        disguiseTime: 0,
        charge: 1,
        energy: 1,
        lean: 0,
        reload: 0,
        next: 0,
        down: 0,
        respawn: 0,
        shield: (g.tick + 5 / STEP) * STEP,
        // A longer shield must not delay the bots' opening equipment choices.
        deviceAt: a.human ? 0 : g.time + 2,
        target: null,
        goal: null,
        job: 'run',
        plan: null,
        pair: null,
        postAfter: 0,
        shelter: null,
        crateStop: null,
        peekUntil: 0,
        stanceUntil: 0,
        response: null,
        pain: null,
        memory: null,
        lookUntil: 0,
        using: false,
        task: null,
        footPhase: 0.5,
        listen: null,
        listenAfter: 0,
        escape: null,
        grenadeWatch: null,
        grenadeUntil: 0,
        speed: 0,
        firing: false,
        mark: 0,
        stuck: 0,
        lastX: pos.x,
        lastZ: pos.z,
        way: null,
        recover: null,
        progress: null,
        blockedLane: null,
        diverted: null,
        lastRecovery: null,
        timeCheck: 0,
        braced: 0,
        prone: false,
        walking: 0,
        alert: 0,
        skillAt: 0,
        shovedAt: -5,
        boost: 0,
        reserved: 0,
        remember: null,
        hitAt: -5,
        lastShot: -5,
        avoidFire: null,
        burnAt: 0,
    });
    // Pick a clear first view from the deployment cell even in a doorway.
    if (a.human) {
        const [tx, tz] = arena(g.mode) ? [0, 0] : g.world.site.route[g.stage];
        const target = Math.atan2(tz - a.z, tx - a.x);
        let best = -Infinity;
        for (let i = -12; i <= 12; i++) {
            const angle = target + (i * Math.PI) / 12;
            let score = -Math.abs(i) * 0.67;
            for (const spread of [-0.25, 0, 0.25])
                score +=
                    trace(g.world, a.x, a.y + 1.55, a.z, Math.cos(angle + spread), 0, Math.sin(angle + spread), 13) *
                    (spread ? 0.33 : 1);
            if (score > best) {
                best = score;
                a.yaw = angle;
            }
        }
    }
    if (g.world.convoy) separateConvoy(g.world, a, clear);
    a.life++;
    if (a.human && a.life > 1) event(g, 'action', a, 'deploy');
}
function syncConvoy(g) {
    const previous = g.world.convoy;
    const vehicle = placeConvoy(g.world, g.objective);
    if (!vehicle) return;
    if (vehicle.tank && previous?.tank && vehicle !== previous) trackContact(g, previous, vehicle);
    for (const a of g.actors) if (a.hp) separateConvoy(g.world, a, clear);
}
function changeStage(g, n) {
    g.stage = n;
    g.progress = 0;
    g.checkpoint = 0;
    const [x, z, kind, path] = g.world.site.route[n];
    const previous = g.objective;
    g.objective = { x, z, kind, path, part: 1, origin: { x, z } };
    if (g.world.pass) startLeg(g.objective, previous);
    if (n === 2) {
        g.world.open = true;
        rebuild(g.world, true);
    }
    syncConvoy(g);
    for (const a of g.actors) {
        a.goal = null;
        a.way = null;
    }
    g.order = null;
}
export function giveOrder(g, code, x, z, sender = g.player) {
    if (g.botsOnly || (g.mode === 'panzerfaust' && (code === 'medic' || code === 'supply'))) return;
    const p = g.actors[sender];
    if (!p.hp && (!p.down || code !== 'medic')) return;
    if (g.winner !== -1 || !['medic', 'supply', 'here', 'help'].includes(code)) return;
    const target =
        code === 'help'
            ? g.objective
            : code === 'here' && Number.isFinite(x) && Number.isFinite(z)
              ? point(nearest(g.world, x, z))
              : p;
    const choices = g.actors.filter(
        (a) =>
            a.team === p.team &&
            !a.human &&
            a.hp > 0 &&
            (code !== 'medic' || a.role === 1) &&
            (code !== 'supply' || a.role === 3),
    );
    choices.sort((a, b) => dist(a, target) - dist(b, target));
    const ids = choices.slice(0, code === 'help' || code === 'here' ? 2 : 1).map((a) => a.id);
    g.commands++;
    event(g, 'radio', p, code);
    const order = ids.length ? { code, x: target.x, z: target.z, until: g.time + 22, ids, sender } : null;
    if (g.online) g.online.orders[p.team] = order;
    else g.order = order;
    const responder = choices[0] || g.actors.find((a) => !a.human && !a.vacant && a.team === p.team);
    if (responder) event(g, 'radio', responder, ids.length ? 'yes' : 'no', { delay: 0.95 });
}
function finish(g, team) {
    if (g.mode === 'stopwatch' && !g.leg) {
        const first = { won: team === g.attack, time: g.time };
        const next = createMatch({
            index: g.index,
            team: g.team,
            teamSize: g.teamSize,
            role: g.role,
            mode: g.mode,
            friendly: g.friendly,
            respawnDelay: g.respawnDelay,
            difficulty: g.difficulty,
            seed: g.seed,
            botsOnly: g.online ? true : g.botsOnly,
            attack: 1 - g.attack,
            xp: g.xp,
        }, g.actors, g.online?.returnWorld);
        next.leg = 1;
        next.first = first;
        next.duration = first.time;
        for (const a of next.actors) {
            const previous = g.actors[a.id];
            for (const stat of ['kills', 'deaths', 'revives', 'heads', 'assists', 'points', 'grenades']) a[stat] = previous[stat];
        }
        next.score = g.score;
        Object.assign(g, next);
        return;
    }
    if (g.mode === 'stopwatch' && !g.first.won && team !== g.attack) team = 2;
    g.winner = team;
    if (team !== 2) event(g, 'radio', g.actors[g.player], team === g.team ? 'win' : 'defeat');
}
function swing(g, a, intended) {
    let victim,
        nearest = 1.65;
    const dx = Math.cos(a.yaw),
        dz = Math.sin(a.yaw);
    for (const b of g.actors) {
        if (b === a || (!b.hp && (b !== intended || !(b.down > g.time))) || b.shield > g.time) continue;
        const x = b.x - a.x,
            z = b.z - a.z;
        const y = b.y + (b.hp ? b.height * 0.57 : 0.19) - a.y - a.height * 0.69;
        const gap = Math.hypot(x, y, z);
        const facing = (x * dx + z * dz) * Math.cos(a.pitch) + y * Math.sin(a.pitch);
        if (gap >= nearest || facing < gap * 0.65 || !withinReach(g.world, a, b.hp ? b : fallenPoint(b))) continue;
        nearest = gap;
        victim = b;
    }
    if (intended && victim !== intended) return;
    a.swing = g.time;
    a.next = g.time + 0.53;
    a.shield = 0;
    const hit = !!victim && (g.friendly || victim.team !== a.team);
    event(g, 'swing', a, 'knife', {
        hit,
        victim: victim?.id,
        tx: victim?.x,
        ty: victim && victim.y + (victim.hp ? victim.height * 0.62 : 0.19),
        tz: victim?.z,
    });
    if (!hit) return;
    if (victim.hp) suffer(g, victim, a, 43, false, a);
    else if ((victim.integrity -= 43) <= 0) joinWave(g, victim);
}

export function fire(g, a, spread = 0, intended, zoom = false) {
    if (a.climbing || a.next > g.time + (a.mounted ? 1e-8 : 0) || a.reload > 0 || a.hp <= 0 || a.lean || (a.prone && a.speed > 0)) return;
    if (a.launcherOnly) return activate(g, a, 'launcher');
    if (a.slot === 1) return swing(g, a, intended);
    if (a.slot !== 2 && a.slot !== 3) return;
    if (a.mounted && (g.gun.user !== a.id || g.tick < g.gun.unlock)) return;
    if (!a.mounted && !(a.slot === 2 ? a.pistol : a.ammo)) {
        reload(a);
        if (a.human && !a.reload && !a.releaseFire) {
            // One hammer fall per pull, even on an automatic weapon.
            a.releaseFire = true;
            event(g, 'action', a, 'dry-fire');
        }
        return;
    }
    const gun = profile(a);
    const sway = zoom && gun.key === 'scope' ? breath(a, g.time) : null;
    const heat = bloom(a, gun, g.time);
    if (spread) spread = spread * gun.spread * (1 + 0.09 * heat) + heat * 0.002;
    if (!a.human) spread *= botAimAdjustment(a.target, g.difficulty).spread * (g.online ? 1.05 : 1);
    if (rank(a.xp[ACCURACY]) >= 3) spread *= 0.65;
    const yaw = a.yaw + (sway?.yaw ?? 0) + (g.random() - 0.5) * spread,
        pitch = a.pitch + (sway?.pitch ?? 0) + (g.random() - 0.5) * spread;
    const dx = Math.cos(yaw) * Math.cos(pitch),
        dz = Math.sin(yaw) * Math.cos(pitch),
        dy = Math.sin(pitch),
        ey = a.y + a.height * 0.9;
    const ears = g.online ? [] : null;
    const impact = {};
    let range = trace(g.world, a.x, ey, a.z, dx, dy, dz, 85, impact),
        victim,
        zone;
    // Trace historical cover read-only. Current cover can also stop a shot.
    const past = a.human && g.online?.history?.at(g, a);
    const barrier = past && trace(g.world, a.x, ey, a.z, dx, dy, dz, 85, null, false, past);
    if (past && barrier < range) {
        range = barrier;
        impact.historical = true;
    }
    for (const b of g.actors) {
        if (b === a || (!b.hp && b.down <= g.time) || b.shield > g.time) continue;
        const old = past && past.actors[b.id];
        if (old && (old.life !== b.life || old.generation !== b.generation || !!old.hp !== !!b.hp ||
            old.shield > past.tick * STEP)) continue;
        let near = null;
        if (b.hp && b.human) {
            near = ears ? {} : impact;
            if (ears) ears[b.id] = near;
        }
        const contact = b.hp ? contactZone(a, old || b, dx, dy, dz, range, near)
            : fallenContact(g, a, b, dx, dy, dz, range);
        if (!contact) continue;
        range = contact.range;
        zone = contact.zone;
        victim = b;
    }
    // A bot answering a sound must wait if another actor crosses its path.
    if (intended && (a.mounted ? victim && looksFriendly(a, victim, g.time) : victim !== intended)) return;
    if (a.human) impulse(a, gun, g.time, zoom);
    a.mgKey = gun.key;
    a.mgHeat = heat;
    if (a.slot === 2) a.pistol--;
    else if (!a.mounted) a.ammo--;
    a.lastShot = g.time;
    a.next = g.time + gun.delay;
    a.shield = 0;
    a.disguise = 0;
    const contact = { tx: a.x + range * dx, ty: ey + range * dy, tz: a.z + range * dz };
    if (!victim && !impact.historical && range < 85) {
        impact.range = range;
        impactCover(g, impact, contact, dx, dy, dz, gun.power, a);
    }
    const canHit = victim && (g.friendly || victim.team !== a.team);
    // Only the final shortened segment can make a sound at a listener's ear.
    for (const b of g.online ? g.actors : [g.actors[g.player]]) {
        if (!b?.human || !b.hp || b === a || b === victim) continue;
        const near = ears ? ears[b.id] : impact;
        const head = near?.headRange < range;
        const pan = head ? near.headPan : bulletPass(b, a.x, ey, a.z, dx, dy, dz, range);
        if (pan == null) continue;
        const cue = ears ? {} : contact;
        if (ears) (contact.passes ??= [])[b.id] = cue;
        cue.pass = pan;
        if (head) cue.headPass = true;
    }
    event(g, 'shot', a, zone, { ...contact, ey, slot: a.slot, mounted: !!a.mounted, hit: !!canHit,
        helmetHit: !!(canHit && zone === 'head' && victim.helmet), victim: canHit ? victim.id : undefined });
    if (!canHit) return;
    if (victim.hp) {
        const hp = victim.hp;
        damage(g, victim, a, zone, range);
        if (victim.hp <= 10) tryLedgeFall(g, victim, a);
        if (victim.hp && victim.hp < hp && !victim.shock?.topple)
            bulletHit(victim, g.time, zone, contact, dx, dy, dz, hp - victim.hp);
        else if (!victim.hp) victim.bullet = null;
    } else if ((victim.integrity -= 18) <= 0) joinWave(g, victim);
}

export function ability(g, a) {
    const r = a.role;
    if (a.launcherOnly || a.skillAt > g.time || a.hp <= 0) return false;
    if (r === 1 || r === 3) {
        if (!a.human) return supplyAlly(g, a);
        if (r === 1 && (revive(g, a) || a.task)) return true;
        return dropPack(g, a);
    }
    const cost = rank(a.xp[r]) >= (r === 2 ? 3 : 2) ? 0.32 : 0.48;
    if (a.charge < cost) return false;
    if (r === 0) a.braced = g.time + 5;
    else if (r === 2) {
        if (g.world.pass || g.mode === 'survival' || dist(a, g.objective) > 5) return false;
        a.boost = g.time + 5;
        points(g, a, 2);
    } else {
        let any = false;
        for (const b of g.actors)
            if (b.team !== a.team && b.hp > 0 && dist(a, b) < 35 &&
                (a.human || (b.shield <= g.time && inView(g.world, a, b))) && visible(g.world, a, b)) {
                if (b.disguise > g.time && !expose(g, a, b)) continue;
                b.mark = g.time + 4;
                if (inView(g.world, a, b)) reportContact(g, a, b);
                any = true;
            }
        if (!any) return false;
        points(g, a, 3);
        // A whole team shares one channel. Renewing a mark during an ongoing
        // encounter must not keep announcing it, even when scouts alternate.
        const channel = g.contactRadio[a.team];
        if (g.time >= channel.next && g.time - channel.last >= 12) {
            event(g, 'radio', a, 'contact');
            channel.next = g.time + 35;
        }
        channel.last = g.time;
    }
    a.charge -= cost;
    a.skillAt = g.time + 1.4;
    event(g, 'skill', a, roles[r]);
    return true;
}
export function move(g, a, dx, dz, dt, climb = 0) {
    const x = a.x,
        z = a.z;
    // Track actual displacement from the apex. A short ground snap in sweep()
    // can zero vertical velocity before a hard landing reaches this function.
    if (climb && waitForRungs(g, a, climb)) {
        a.speed = 0;
        return;
    }
    const climbing = climbAccess(g.world, a, climb, dt);
    a.climbing = !!a.rungs;
    if (climbing) {
        a.speed = 0;
        if (a.climbing) a.using = false;
        return;
    }
    a.apex = Math.max(a.apex ?? a.y, a.y);
    sweep(g.world, a, dx * dt, dz * dt);
    spaceStep(g, a, x, z, dt);
    const floor = floorAt(g.world, a.x, a.z, a.y, false, 0.34);
    a.vy -= 19 * dt;
    a.y += a.vy * dt;
    if (a.y <= floor) {
        const drop = a.apex - floor;
        a.apex = a.y = floor;
        if (drop > 0.42 && drop <= 1.65) event(g, 'action', a, 'land');
        if (drop > 1.65) {
            const loss = drop >= 7.6 ? a.hp : Math.max(1, Math.round((drop - 1.65) * (8 + drop * 1.52)));
            a.hp = Math.max(0, a.hp - loss);
            a.hitAt = g.time;
            a.directional = false;
            a.hitYaw = a.yaw;
            a.taken = true;
            event(g, 'land', a, 'fall', { loss });
            if (!a.hp) {
                incapacitate(g, a, null, false);
                if (drop >= 9.4) joinWave(g, a);
            }
        }
        a.vy = 0;
    }
    if (a.vy > 0 && !clear(g.world, a.x, a.z, a.y, 0.32, a.height)) {
        a.y -= a.vy * dt;
        a.vy = 0;
    }
    const step = Math.hypot(a.x - x, a.z - z);
    a.speed = step / dt;
    a.walking += step;
    if (step) groundStep(g, a, step);
}
function control(g, p, c) {
    p.yaw = wrap(p.yaw + (c.lookX || 0));
    p.pitch = clamp(p.pitch + (c.lookY || 0), -1.42, 1.42);
    c.lookX = c.lookY = 0;
    recoverAim(p, g.time);
    if (c.usePressed || c.use) p.reachUntil = g.time + 0.06;
    if (operate(g, p, c, fire)) {
        c.toggleDuck = c.prone = false;
        return;
    }
    if (c.prone) {
        p.prone = !p.prone;
        p.crouched = false;
    } else if (c.toggleDuck) {
        p.crouched = !p.crouched;
        p.prone = false;
    }
    c.prone = c.toggleDuck = false;
    const height = p.prone ? 0.68 : p.crouched || c.duck ? 1.18 : 1.75;
    if (height <= p.height || clear(g.world, p.x, p.z, p.y, 0.34, height)) p.height = height;
    const detach = p.climbing && (c.jump || c.left || c.right);
    if ((!c.up && !c.down) || (!p.vy && !p.climbing && !c.left && !c.right)) p.detached = false;
    if (detach) {
        // Keep a held direction from catching the very next rung on the way down.
        p.detached = true;
        p.rungs = null;
        p.climbing = false;
        p.vy = c.jump ? 2.35 : 0;
        c.jump = false;
    }
    if (c.jump && p.energy >= 0.15 && p.vy === 0 && p.y <= floorAt(g.world, p.x, p.z, p.y, false, 0.34) + 0.05) {
        // Clear the 0.91 m window ledge even with discrete gravity at 120 Hz.
        p.vy = 6.1;
        event(g, 'action', p, 'jump');
        p.energy -= 0.15;
        p.crouched = p.prone = false;
    }
    c.jump = false;
    const forward = +!!c.up - !!c.down,
        side = +!!c.right - !!c.left;
    const sprint = c.sprint && p.energy > 0.03 && p.height > 1.5 && forward > 0;
    const rest = rank(p.xp[SENSE]) >= 2 ? 0.184 : 0.115;
    p.energy = p.role === 1 && p.braced > g.time ? 1 : clamp(p.energy + STEP * (sprint ? -0.19 : rest), 0, 1);
    const speed = stride(p.height, p.prone, sprint, !!(forward && side));
    const sin = Math.sin(p.yaw),
        cos = Math.cos(p.yaw);
    move(
        g,
        p,
        (cos * forward - sin * side) * speed,
        (sin * forward + cos * side) * speed,
        STEP,
        p.detached || side ? 0 : approach(g.world, p, forward, c.use),
    );
    if (p.climbing) {
        p.lean = 0;
        p.using = false;
        p.crouched = p.prone = false;
        p.height = 1.75;
        p.reload = 0;
        c.slot = 0;
        c.skill = c.reload = false;
        return;
    }
    if (!p.hp) return;
    if (c.shove && shove(g, p)) {
        c.skill = c.reload = false;
        return;
    }
    const axis = p.prone ? 0 : +!!c.leanRight - !!c.leanLeft;
    const lean = p.lean + clamp(axis * 0.39 - p.lean, -3 * STEP, 3 * STEP);
    p.lean = lean && clear(g.world, p.x - sin * lean, p.z + cos * lean, p.y + p.height * 0.75, 0.18, p.height * 0.25)
        ? lean
        : 0;
    if (p.prone && (forward || side)) {
        p.using = false;
        p.reload = 0;
        c.slot = 0;
        c.reload = c.skill = false;
        return;
    }
    if (p.launcherOnly) {
        c.slot = 0;
        c.reload = c.skill = p.using = false;
        if (c.shoot) fire(g, p);
        return;
    }
    if (p.slot >= 4 && p.slot <= 6 && unavailable(g, p, p.slot)) p.slot = 3;
    if (c.slot) {
        const request = c.slot === 7 && p.role === 2 ? 10 : c.slot === 9 || (c.slot === 5 && p.role === 3) ? 7 : c.slot;
        if (request === 5 && p.role === 1 && p.slot === 5 && rank(p.xp[1]) >= 4) p.slot = 8;
        else if (slots(p.role, p.xp).includes(request)) {
            const missing = unavailable(g, p, request);
            if (missing) {
                event(g, 'empty', p, missing);
                // A simultaneous click must not fire the retained weapon.
                if (c.shoot) p.releaseFire = true;
            } else {
                if (p.slot !== request) p.reload = 0;
                p.slot = request === 7 && p.slot === 7 ? 3 : request;
            }
        }
        c.slot = 0;
    }
    p.using = !!c.use || (p.role === 2 && p.slot === 5 && !!c.shoot && !p.lean && !p.releaseFire);
    if (!c.shoot) p.releaseFire = false;
    if (c.shoot && !p.lean && !p.releaseFire) {
        if (p.slot === 1 || p.slot === 2 || p.slot === 3)
            fire(g, p, (c.zoom ? 0.002 : 0.009) * (p.prone ? 0.45 : p.height < 1.5 ? 0.7 : 1), undefined, c.zoom);
        else if (p.slot === 7) {
            if (p.role === 4) ability(g, p);
            if (p.role === 3) activate(g, p, 'support');
        } else if (
            p.slot === 4 ||
            (p.slot === 5 && [0, 4].includes(p.role)) ||
            (p.slot === 6 && [0, 2, 4].includes(p.role)) ||
            p.slot === 10
        )
            activate(g, p);
        else if (p.slot === 6) dropPack(g, p);
        else if (p.slot === 8) boostMedic(g, p);
        else if (p.role === 1) revive(g, p);
        else if (p.role !== 2) ability(g, p);
    }
    if (c.reload && (p.slot === 2 || p.slot === 3)) reload(p);
    if (c.skill && !p.lean) {
        if (p.role === 1 || p.role === 3) p.slot = 6;
        else ability(g, p);
    }
    c.reload = c.skill = false;
}
function objectiveTick(g, dt) {
    const o = g.objective, flagY = flagHeight(g.world);
    let allies = 0,
        enemies = 0,
        flagForce = 0,
        work = 0;
    for (const a of g.actors) {
        if (!a.hp || (a.y < -0.3 && !onStreet(g.world, a))) continue;
        if (atFlag(g.world.site, a, flagY)) flagForce += a.team === g.attack ? 1 : -1;
        if ((a.x - o.x) ** 2 + (a.z - o.z) ** 2 > 4.5 ** 2 || a.y > 2.6) continue;
        if (o.path && !o.tank && vehicleAccess(g.world, o, a) === 'blocked') continue;
        if (a.team !== g.attack) {
            enemies++;
            continue;
        }
        allies++;
        if (a.using || o.kind === 'escort' || o.kind === 'claim') {
            if (o.kind === 'build' && a.role !== 2) continue;
            work += a.boost > g.time ? 1.8 : 1;
            if (g.tick % 120 === 0) {
                if (g.tick % 600 === 0) points(g, a, 1, a.role === 2 ? 2 : SENSE);
                g.actions++;
            }
        }
    }
    const before = g.flag;
    g.flagForce = flagForce;
    if (flagForce) g.flagTime = clamp(g.flagTime + dt * Math.sign(flagForce), -4, 4);
    if (Math.abs(g.flagTime) >= 4) g.flag = g.flagTime > 0 ? g.attack : 1 - g.attack;
    if (g.flag !== before) event(g, 'radio', g.actors[g.player], g.flag === g.team ? 'done' : 'lost');
    o.contested = enemies > 0 && allies > 0;
    o.working = work > 0;
    const power = clamp((work > 0 ? Math.sqrt(work) : 0) / (1 + enemies * 0.8), 0, 1.8);
    // Each site's objective clock accounts for travel time and contested work.
    const pacing = [4.65, 4.75, 4.0, 4.5, 4.05, 5.95][g.index];
    if (g.world.pass) {
        if (!(o.tank ? escortStep(g, dt, blast) : depotStep(g, dt, activate, blast))) return;
        g.progress = 1;
    } else if (o.path) {
        o.moving = false;
        if (serviceVehicle(g, o, dt)) return;
        const [tx, tz] = o.path[o.part];
        const dx = tx - o.x,
            dz = tz - o.z,
            d = Math.hypot(dx, dz);
        const delta = Math.min(d, (power * dt * 1.05) / pacing);
        o.moving = delta > 0;
        if (d > 0) {
            o.x += (dx / d) * delta;
            o.z += (dz / d) * delta;
        }
        if (d <= delta + 0.001) o.part++;
        const [bx, bz] = o.path[Math.min(o.part - 1, o.path.length - 1)];
        const next = o.path[o.part];
        g.progress = next
            ? (o.part - 1 + Math.hypot(o.x - bx, o.z - bz) / Math.hypot(next[0] - bx, next[1] - bz)) /
              (o.path.length - 1)
            : 1;
    } else {
        // Transmission and evacuation require active work inside the
        // ring. Allow time to recover and return after a pressure wave.
        const seconds = { claim: 22, build: 26, transmit: 29, evacuate: 24 }[o.kind];
        g.progress = clamp(
            g.progress + (dt * (power || (!allies && enemies ? -0.28 : 0))) / (pacing * seconds),
            g.checkpoint,
            1,
        );
        g.checkpoint = Math.floor(g.progress * 4) / 4;
    }
    if (g.progress < 1) return;
    for (const a of g.actors)
        if (a.team === g.attack && a.hp && (a.y >= -0.3 || onStreet(g.world, a)) && dist(a, o) < 6)
            points(g, a, 10, a.role === 2 ? 2 : SENSE);
    if (g.stage === 2) finish(g, g.attack);
    else {
        event(g, 'radio', g.actors[g.player], g.team === g.attack ? 'done' : 'lost');
        changeStage(g, g.stage + 1);
    }
}
export function step(g, local = {}) {
    if (g.winner !== -1) return;
    if (g.world.serverTick != null) prepareDamage(g.world, g.tick);
    g.tick++;
    g.time = g.tick * STEP;
    if (g.world.pass) shutterTick(g);
    gunTick(g);
    // A stopwatch target can be a fractional second. Compare integer ticks
    // and let both factions hear HQ, even while watching a teammate.
    const left = Math.round(g.duration / STEP) - g.tick;
    if (left === 60 * 120) event(g, 'radio', g.actors[g.player], 'last');
    if (left === 30 * 120) missionRadio(g, 'thirty', 'thirty');
    if (g.time >= g.duration) {
        if (g.mode === 'panzerfaust') {
            const [blue, red] = g.score;
            finish(g, blue === red ? 2 : +(red > blue));
        } else if (g.mode === 'survival') {
            const alive = [0, 0];
            for (const a of g.actors) if (a.hp) alive[a.team]++;
            finish(g, alive[0] === alive[1] ? 2 : +(alive[1] > alive[0]));
        } else if (g.objective.detonated) finish(g, g.attack);
        else finish(g, 1 - g.attack);
        return;
    }
    if (g.online) {
        for (const [team, order] of g.online.orders.entries()) {
            if (order && order.until < g.time) g.online.orders[team] = null;
        }
    } else if (g.order && g.order.until < g.time) {
        event(g, 'radio', g.actors[g.order.ids[0]], 'no');
        g.order = null;
    }
    for (const a of g.actors) {
        if (a.vacant) continue;
        const c = g.online && a.human ? g.online.inputs[a.id] : local;
        if (g.online) g.order = g.online.orders[a.team];
        if (!a.hp && a.down && a.crawlAt && g.time >= a.crawlAt) crawlTick(g, a);
        // Even a small impulse displaces the actor without taking over
        // control. Resolve it here, before the next stride is measured.
        if (a.bullet) bulletStep(g, a);
        const pushed = !!a.shock;
        const tipping = a.fall?.ledge && ledgeStep(g, a);
        const knocked = tipping || (pushed && pressureStep(g, a));
        if (pushed && g.world.convoy) separateConvoy(g.world, a, clear);
        if (!a.hp || knocked) {
            leaveGun(g, a);
            if (a.human) {
                c.usePressed = false;
                if (c.jump && a.down && g.mode !== 'survival') joinWave(g, a);
                c.jump = c.reload = c.skill = c.toggleDuck = c.prone = c.shove = false;
                c.lookX = c.lookY = c.slot = 0;
                c.shoot = c.zoom = c.use = false;
            }
            if (a.down && g.time + 1e-8 >= a.down) joinWave(g, a);
            else if (a.down) painTick(g, a);
            if (a.respawn && g.time + 1e-8 >= a.respawn) {
                if (g.online && !a.human && g.online.handoff(a)) continue;
                const role = a.nextRole ?? g.role;
                if (a.human && !a.launcherOnly && a.role !== role) {
                    a.role = role;
                    for (const b of g.actors) if (b.team === a.team) health(g, b);
                }
                spawn(g, a);
            }
            continue;
        }
        if (!a.human && g.tick % 4 !== a.id % 4) continue;
        const dt = STEP * (a.human ? 1 : 4);
        if (g.tick % 120 === (a.human ? 0 : a.id % 4)) refresh(g, a);
        a.charge = Math.min(1, a.charge + (dt * (g.post.owner === a.team ? 1.35 : 1)) / chargeTimes[a.role]);
        if (a.reload > 0) {
            a.reload = Math.max(0, a.reload - dt);
            if (a.reload === 0) finishReload(a);
        }
        if (a.human) {
            control(g, a, c);
            c.shove = false;
            if (a.task && (a.task.target === g.objective ? !a.using : a.task.last !== g.time)) a.task = null;
            if (a.role === 2 && (!a.using || a.slot !== 5)) { a.scan = 0; a.focusMine = null; }
        }
        else {
            if (g.tick % 24 === a.id % 24) think(g, a);
            steer(g, a, dt);
        }
        if (a.role === 4) changeUniform(g, a, dt, a.using && (a.human ? c.use && !c.shoot : a.job === 'uniform'));
        if (g.online) g.online.orders[a.team] = g.order;
    }
    if (g.online) g.order = null;
    if (g.tick % 4 === 0) equipmentTick(g, 4 * STEP);
    else if (g.shells.length) projectileTick(g);
    if (g.tick % 10 === 0) heatTick(g);
    if (g.tick % 6 === 0) {
        collect(g);
        if (g.mode === 'survival') {
            const alive = [0, 0];
            for (const a of g.actors) if (a.hp) alive[a.team]++;
            if (!alive[0] || !alive[1]) finish(g, alive[0] ? 0 : alive[1] ? 1 : 2);
        } else if (g.mode !== 'panzerfaust') {
            postTick(g, 0.05);
            const before = g.progress, objective = g.objective;
            objectiveTick(g, 0.05);
            if (objective === g.objective) objective.rate = (g.progress - before) * 20;
            syncConvoy(g);
        }
    }
}
function observerGroups(g) {
    const groups = [];
    for (const a of g.actors) {
        const group = a.pair;
        if (!a.hp || group?.lead !== a.id || group.stage !== g.stage) continue;
        const peers = group.ids.filter(id => id !== a.id && g.actors[id].hp && g.actors[id].pair === group);
        if (peers.length) groups.push([a.id, ...peers]);
    }
    return groups;
}
export function actorViews(g) {
    return g.actors.map((a) => ({
        id: a.id, name: a.name, appearance: a.appearance,
        team: a.team, role: a.role,
        x: a.x, y: a.y, z: a.z,
        yaw: a.climbing && !a.human ? a.ladderYaw : a.yaw,
        // The head starts orienting just before the shoulders. Send only the
        // original sound bearing, never the source actor or its new position.
        listenYaw: a.listen && g.time >= a.listen.from - 0.07 && g.time < a.listen.until && !a.target
            ? a.listen.yaw : undefined,
        pitch: a.pitch,
        hp: a.hp, max: a.max, base: a.base,
        mounted: !!a.mounted,
        slot: !a.human && a.hp && a.showUntil > g.time ? a.showSlot : a.slot,
        pistol: a.pistol, spare: a.spare, grenades: a.grenades,
        rockets: hasFlame(a) ? 0 : a.rockets,
        flame: hasFlame(a),
        fuel: hasFlame(a) ? a.fuel : undefined,
        jet: a.hp && a.slot === 5 && a.jet?.until > g.time ? a.jet : undefined,
        charred: !!a.charred,
        shells: a.shells,
        swing: a.swing, shovedAt: a.shovedAt,
        loft: a.loft,
        scan: g.online || a.id === g.player ? a.scan : 0,
        climbing: a.climbing,
        // A shove or blast transfers the descent to pressureStep. Include
        // moving casualties, but never a dead body or a frozen hit velocity.
        // A full storey is 3.2 m. Short hops and controlled climbs stay quiet.
        plunge: !!(a.vy < -2.6 && !a.climbing && (a.hp || (a.down > g.time && a.shock?.topple)) &&
            a.apex - floorAt(g.world, a.x, a.z, a.y, false, 0.34) >= 3),
        ladderYaw: a.ladderYaw,
        ladder: a.climbing && a.rungs ? ladderLayout(a.rungs) : undefined,
        lean: a.lean,
        usedAt: a.skillAt - 0.85,
        helmet: a.helmet, syringes: a.syringes, received: a.received,
        heads: a.heads, headshot: a.headshot, assists: a.assists,
        disguise: a.disguise, coverRole: a.coverRole, coverName: a.coverName,
        exposedUntil: a.exposedUntil, disguiseTime: a.disguiseTime,
        uniformTaken: a.uniformTaken,
        capacity: a.capacity,
        height: a.height,
        crouched: a.human && g.online ? a.crouched : undefined,
        ammo: a.ammo, reserve: a.reserve,
        charge: a.launcherOnly ? clamp(1 - (a.next - g.time) / LAUNCH_INTERVAL, 0, 1) : a.charge,
        energy: a.energy, shield: a.shield,
        pace: a.walking, speed: a.speed,
        shot: a.lastShot, hit: a.hitAt,
        bullet: a.hp && !a.shock?.topple ? a.bullet : null,
        fall: a.hp && !a.shock?.topple ? null : a.fall,
        down: a.down,
        painAt: a.pain?.at || 0,
        respawn: a.respawn,
        kills: a.kills, deaths: a.deaths, revives: a.revives, points: a.points,
        ranks: [rank(a.xp[a.role]), rank(a.xp[SENSE]), rank(a.xp[ACCURACY])],
        human: a.human, job: a.job,
        fighting: a.job === 'defendTunnel' && a.defense?.until > g.time &&
            (a.target != null || g.time - a.defense.last?.at < 1.5),
        reload: a.reload,
        reloadTotal: a.reload ? a.reloadTotal : 0,
        reloadSidearm: !!(a.reload && a.second),
        braced: a.braced, mark: a.mark, using: a.using,
        work: workView(g, a),
        life: a.life,
    }));
}
export function snapshot(g, cutOffset = 0, actors = actorViews(g), shared) {
    const player = g.actors[g.player];
    const kit = equipmentView(g, player, shared);
    return Object.assign({
        tick: g.tick,
        gun: gunView(g, player),
        wasm: !!kernel,
        debris: shared?.debris ?? g.world.debris.map((f) => ({ ...f })),
        botsOnly: g.botsOnly,
        teamSize: g.teamSize,
        mode: g.mode,
        respawnDelay: g.respawnDelay,
        leg: g.leg,
        first: g.first,
        cuts: g.world.cuts.slice(cutOffset),
        lostFrames: shared?.lostFrames ?? g.world.frames.filter(f => f.gone).map(f => f.index),
        gateGone: g.world.gate.frame.gone === true,
        shutter: g.world.pass?.door.y,
        lostLadders: shared?.lostLadders ?? g.world.rungSets.filter(l => l.gaps).map(l => l.tag),
        baseSpawn: g.baseSpawn,
        post: { ...g.post },
        packs: shared?.packs ?? g.packs.map((p) => ({ ...p })),
        time: g.time,
        remaining: g.duration - g.time,
        index: g.index,
        stage: g.stage,
        progress: g.progress,
        team: g.team,
        attack: g.attack,
        player: g.player,
        actors,
        contacts: mapContacts(g),
        // Spectators can follow a handoff without exposing group data in play.
        groups: g.botsOnly ? observerGroups(g) : undefined,
        events: g.events.splice(0),
        objective: { ...g.objective },
        access: g.objective.path && !g.botsOnly ? vehicleAccess(g.world, g.objective, player) : null,
        winner: g.winner,
        decision: g.winner === -1 ? undefined : g.winner === 2
            ? g.lastLoss?.filter(Boolean).sort((a, b) => b.at - a.at)[0]
            : g.lastLoss?.[1 - g.winner],
        order: g.order,
        score: shared?.score ?? g.score.slice(),
        xp: g.xp.slice(),
        role: g.role,
        flag: g.flag,
        flagY: shared?.flagY ?? flagHeight(g.world),
        hitYaw: player.hitYaw,
        directional: player.directional,
        flagTime: g.flagTime, flagForce: g.flagForce,
    }, kit);
}
