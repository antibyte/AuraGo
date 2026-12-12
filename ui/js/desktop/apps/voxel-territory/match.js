import { roles, STEP, rank, random, clamp, dist, wrap } from './maps.js';
import { makeWorld, rebuild, nearest, point, floorAt, sweep, clear, trace, visible } from './world.js';
import { think, steer } from './squad.js';

const names = [
    'Rook',
    'Moss',
    'Pierce',
    'Hollis',
    'Cass',
    'Ward',
    'Ash',
    'Byrd',
    'Hahn',
    'Linde',
    'Bauer',
    'Berg',
    'Kraus',
    'Fuchs',
    'Winter',
    'Eck',
];
const roster = [0, 1, 2, 3, 4, 0, 1, 2];
const wave = 16;
export function createMatch({
    index = 0,
    team = 0,
    role = 0,
    difficulty = 1,
    friendly = true,
    seed = 713,
    botsOnly = false,
    xp = [0, 0, 0, 0, 0],
} = {}) {
    const world = makeWorld(index),
        site = world.site;
    const g = {
        index,
        world,
        tick: 0,
        time: 0,
        duration: site.time * 60,
        random: random(seed),
        team,
        difficulty,
        friendly,
        attack: index % 2,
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
        player: team * 8,
        xp: xp.slice(),
        role,
        revived: 0,
        actions: 0,
        score: [0, 0],
        stats: { downs: 0, revives: 0, work: 0 },
        commands: 0,
    };
    for (let id = 0; id < 16; id++) {
        const player = id === g.player && !botsOnly;
        const a = {
            id,
            name: names[id],
            team: id >> 3,
            role: player ? role : roster[id % 8],
            human: player,
            kills: 0,
            deaths: 0,
            points: 0,
            assists: 0,
            revives: 0,
            life: 0,
            trail: 0,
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
        spawn(g, a);
    }
    changeStage(g, 0);
    event(g, 'radio', g.actors[g.player], 'start');
    return g;
}
function event(g, type, a, code = '', extra = {}) {
    if (g.events.length < 120)
        g.events.push({ type, code, id: a.id, x: a.x, y: a.y, z: a.z, team: a.team, time: g.time, ...extra });
}
function spawn(g, a) {
    const forward = a.team === g.attack,
        sign = forward ? 1 : -1;
    let x = forward ? -54 : 51;
    let z = 0;
    if (forward && g.stage > 0) {
        const prev = g.world.site.route[g.stage - 1];
        x = prev[0] - 5;
        z = prev[1];
    }
    if (!forward && g.stage < 2) {
        const next = g.world.site.route[g.stage + 1];
        x = next[0] + 7;
        z = next[1];
    }
    if (forward && g.stage < 2 && g.flag === a.team) {
        [x, z] = g.world.site.flag;
    }
    const pos = point(nearest(g.world, x + sign * (g.random() * 4 - 2), z + ((a.id % 8) - 3.5) * 1.5));
    const max = a.role === 0 ? 135 : a.role === 1 ? 110 : 100;
    Object.assign(a, pos, {
        y: floorAt(g.world, pos.x, pos.z, 3.2),
        vy: 0,
        height: 1.75,
        yaw: forward ? 0 : Math.PI,
        pitch: 0,
        hp: max,
        max,
        ammo: 36,
        reserve: 108,
        charge: 1,
        energy: 1,
        reload: 0,
        next: 0,
        down: 0,
        respawn: 0,
        shield: g.time + 2,
        target: null,
        goal: null,
        job: 'run',
        memory: null,
        lookUntil: 0,
        using: false,
        pace: 0,
        speed: 0,
        firing: false,
        mark: 0,
        stuck: 0,
        lastX: pos.x,
        lastZ: pos.z,
        way: null,
        recover: null,
        timeCheck: 0,
        braced: 0,
        prone: false,
        walking: 0,
        alert: 0,
        trail: 0,
        skillAt: 0,
        boost: 0,
        reserved: 0,
        remember: null,
        hitAt: -5,
        lastShot: -5,
    });
    // Pick a clear first view from the deployment cell even in a doorway.
    if (a.human) {
        const [tx, tz] = g.world.site.route[g.stage];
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
    a.life++;
}
function changeStage(g, n) {
    g.stage = n;
    g.progress = 0;
    g.checkpoint = 0;
    const [x, z, kind, path] = g.world.site.route[n];
    g.objective = { x, z, kind, path, part: 1, origin: { x, z } };
    if (n === 2) {
        g.world.open = true;
        rebuild(g.world);
    }
    for (const a of g.actors) {
        a.goal = null;
        a.way = null;
    }
    g.order = null;
}
function points(g, a, amount) {
    a.points += amount;
    if (a.human) g.xp[a.role] += amount;
}
export function giveOrder(g, code, x, z) {
    const p = g.actors[g.player];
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
    g.order = ids.length ? { code, x: target.x, z: target.z, until: g.time + 22, ids } : null;
    const responder = choices[0] || g.actors.find((a) => !a.human && a.team === p.team);
    event(g, 'radio', responder, ids.length ? 'yes' : 'no', { delay: 0.95 });
}
function finish(g, team) {
    g.winner = team;
    event(g, 'radio', g.actors[g.player], team === g.team ? 'win' : 'defeat');
}
export function fire(g, a, spread = 0) {
    if (a.next > g.time || a.reload > 0 || a.hp <= 0) return;
    if (!a.ammo) {
        reload(a);
        return;
    }
    a.ammo--;
    a.lastShot = g.time;
    a.next = g.time + (a.role === 0 ? 0.125 : 0.16);
    a.shield = 0;
    const yaw = a.yaw + (g.random() - 0.5) * spread,
        pitch = a.pitch + (g.random() - 0.5) * spread;
    const dx = Math.cos(yaw) * Math.cos(pitch),
        dz = Math.sin(yaw) * Math.cos(pitch),
        dy = Math.sin(pitch),
        ey = a.y + a.height * 0.9;
    let range = trace(g.world, a.x, ey, a.z, dx, dy, dz, 85),
        victim;
    for (const b of g.actors) {
        if (b === a || b.hp <= 0 || b.shield > g.time) continue;
        const x = b.x - a.x,
            z = b.z - a.z,
            along = (x * dx + z * dz) / (dx * dx + dz * dz || 1);
        if (along < 0 || along >= range) continue;
        const side = (x - dx * along) ** 2 + (z - dz * along) ** 2,
            h = ey + dy * along - b.y;
        if (side < 0.41 ** 2 && h > 0 && h < b.height + 0.06) {
            range = along;
            victim = b;
        }
    }
    const contact = { tx: a.x + range * dx, ty: ey + range * dy, tz: a.z + range * dz };
    const canHit = victim && (g.friendly || victim.team !== a.team);
    event(g, 'shot', a, '', { ...contact, hit: !!canHit });
    if (!canHit) return;
    victim.hp = Math.max(0, victim.hp - (a.role === 4 ? 30 : 24) * (victim.braced > g.time ? 0.65 : 1));
    victim.hitAt = g.time;
    victim.hitYaw = Math.atan2(a.z - victim.z, a.x - victim.x);
    victim.alert = g.time + 2;
    if (victim.hp === 0) {
        // Preserve the last active pose before clearing movement for the rules.
        // The visual motion uses the simulation clock and never consumes match RNG.
        victim.fall = { from: victim.hitYaw, speed: victim.speed, vy: victim.vy, using: victim.using };
        victim.down = g.time + 10;
        victim.respawn = Math.ceil((victim.down + 0.01) / wave) * wave;
        victim.deaths++;
        victim.speed = 0;
        victim.using = false;
        if (victim.team !== a.team) {
            a.kills++;
            g.score[a.team]++;
            points(g, a, 4);
        } else points(g, a, -6);
        event(g, 'down', victim, '', { by: a.id });
    }
}
function reload(a) {
    if (a.ammo < 36 && a.reserve > 0 && !a.reload) a.reload = 1.45;
}
function allyFor(g, a, role) {
    let best = null,
        score = 0;
    for (const b of g.actors) {
        if (b.team !== a.team || dist(a, b) > 3.6 || Math.abs(b.y - a.y) > 2) continue;
        const need = role === 1 ? (b.hp ? b.max - b.hp : b.down > g.time ? 200 : 0) : b.hp ? 108 - b.reserve : 0;
        if (need > score && visible(g.world, a, b)) {
            best = b;
            score = need;
        }
    }
    return best;
}
export function ability(g, a) {
    const r = a.role;
    if (a.charge < 0.48 || a.skillAt > g.time || a.hp <= 0) return false;
    if (r === 1 || r === 3) {
        const b = allyFor(g, a, r);
        if (!b) return false;
        if (r === 1) {
            if (!b.hp) {
                b.down = 0;
                b.respawn = 0;
                b.shield = g.time + 1.6;
                a.revives++;
                g.revived++;
                b.height = 1.75;
                b.way = null;
                event(g, 'radio', a, 'revived');
                points(g, a, 12);
            }
            b.hp = Math.min(b.max, b.hp + 55);
        } else {
            b.reserve = 108;
            if (b.ammo === 0) reload(b);
        }
        if (b !== a) {
            points(g, a, 5);
            a.assists++;
        }
        if (g.order?.ids.includes(a.id) && b.human) {
            g.order = null;
            event(g, 'radio', b, 'thanks');
        }
    } else if (r === 0) a.braced = g.time + 5;
    else if (r === 2) {
        if (dist(a, g.objective) > 5) return false;
        a.boost = g.time + 5;
        points(g, a, 2);
    } else {
        let any = false;
        for (const b of g.actors)
            if (b.team !== a.team && b.hp > 0 && dist(a, b) < 35 && visible(g.world, a, b)) {
                b.mark = g.time + 4;
                any = true;
            }
        if (!any) return false;
        points(g, a, 3);
        event(g, 'radio', a, 'contact');
    }
    a.charge -= 0.48;
    a.skillAt = g.time + 1.4;
    event(g, 'skill', a, roles[r]);
    return true;
}
export function move(g, a, dx, dz, dt, climb = 0) {
    const x = a.x,
        z = a.z;
    // Resolve ladder motion before ground snapping. Otherwise the first few
    // centimetres of every step would be pulled back to the bottom rung.
    const ladder =
        climb && (climb < 0 || a.y < 3.19) && g.world.ladders.find((l) => Math.hypot(a.x - l.x, a.z - l.z) < 1.25);
    if (ladder) {
        a.y = clamp(a.y + climb * dt * 3.6, 0, 3.2);
        a.vy = 0;
        if (a.y < 3.2) {
            a.x = ladder.x;
            a.z = ladder.z;
        } else if (climb > 0) {
            a.x = ladder.x - 0.91;
            a.z = ladder.z;
        }
    } else {
        sweep(g.world, a, dx * dt, dz * dt);
        const floor = floorAt(g.world, a.x, a.z, a.y);
        a.vy -= 19 * dt;
        a.y += a.vy * dt;
        if (a.y < floor) {
            a.y = floor;
            a.vy = 0;
        }
        if (a.vy > 0 && !clear(g.world, a.x, a.z, a.y, 0.32, a.height)) {
            a.y -= a.vy * dt;
            a.vy = 0;
        }
    }
    const step = Math.hypot(a.x - x, a.z - z);
    a.speed = step / dt;
    a.walking += step;
    a.trail += step;
    if (a.trail > 1.75) {
        a.trail -= 1.75;
        if (a.y < floorAt(g.world, a.x, a.z, a.y) + 0.08) event(g, 'foot', a);
    }
}
function control(g, p, c) {
    p.yaw = wrap(p.yaw + (c.lookX || 0));
    p.pitch = clamp(p.pitch + (c.lookY || 0), -1.42, 1.42);
    c.lookX = c.lookY = 0;
    if (c.prone) {
        p.prone = !p.prone;
        c.prone = false;
    }
    const height = p.prone ? 0.68 : c.duck ? 1.18 : 1.75;
    if (height < p.height || clear(g.world, p.x, p.z, p.y, 0.34, height)) p.height = height;
    if (c.jump && p.vy === 0 && p.y <= floorAt(g.world, p.x, p.z, p.y) + 0.05) {
        p.vy = 5.8;
        p.prone = false;
    }
    c.jump = false;
    const forward = +!!c.up - !!c.down,
        side = +!!c.right - !!c.left;
    const sprint = c.sprint && p.energy > 0.03 && p.height > 1.5 && forward > 0;
    p.energy = clamp(p.energy + STEP * (sprint ? -0.19 : 0.115), 0, 1);
    const speed = (p.prone ? 1.85 : c.duck ? 3 : sprint ? 8.6 : 5.8) / (Math.hypot(forward, side) || 1);
    const sin = Math.sin(p.yaw),
        cos = Math.cos(p.yaw);
    move(g, p, (cos * forward - sin * side) * speed, (sin * forward + cos * side) * speed, STEP, c.use ? forward : 0);
    p.using = !!c.use;
    if (c.shoot) fire(g, p, c.zoom ? 0.002 : 0.009);
    if (c.reload) reload(p);
    if (c.skill) ability(g, p);
    c.reload = c.skill = false;
}
function objectiveTick(g, dt) {
    const o = g.objective,
        flag = g.world.site.flag;
    let allies = 0,
        enemies = 0,
        flagForce = 0,
        work = 0;
    for (const a of g.actors) {
        if (!a.hp) continue;
        if ((a.x - flag[0]) ** 2 + (a.z - flag[1]) ** 2 < 16) flagForce += a.team === g.attack ? 1 : -1;
        if ((a.x - o.x) ** 2 + (a.z - o.z) ** 2 > 4.5 ** 2 || a.y > 2.6) continue;
        if (a.team !== g.attack) {
            enemies++;
            continue;
        }
        allies++;
        if (a.using || o.kind === 'escort' || o.kind === 'claim') {
            if (o.kind === 'build' && a.role !== 2) continue;
            work += a.boost > g.time ? 1.8 : 1;
            if (g.tick % 120 === 0) {
                points(g, a, 2);
                g.actions++;
            }
        }
    }
    const before = g.flag;
    if (flagForce) g.flagTime = clamp(g.flagTime + dt * Math.sign(flagForce), -4, 4);
    if (Math.abs(g.flagTime) >= 4) g.flag = g.flagTime > 0 ? g.attack : 1 - g.attack;
    if (g.flag !== before) event(g, 'radio', g.actors[g.player], g.flag === g.team ? 'done' : 'lost');
    o.contested = enemies > 0 && allies > 0;
    o.working = work > 0;
    const power = clamp((work > 0 ? Math.sqrt(work) : 0) / (1 + enemies * 0.8), 0, 1.8);
    const pacing = [8.25, 7.28, 10.4, 9.25, 8.2, 2.52][g.index];
    if (o.path) {
        const [tx, tz] = o.path[o.part];
        const dx = tx - o.x,
            dz = tz - o.z,
            d = Math.hypot(dx, dz);
        const delta = Math.min(d, (power * dt * 1.05) / pacing);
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
        const seconds = { claim: 22, build: 26, transmit: 34, evacuate: 38 }[o.kind];
        g.progress = clamp(
            g.progress + (dt * (power || (!allies && enemies ? -0.28 : 0))) / (pacing * seconds),
            g.checkpoint,
            1,
        );
        g.checkpoint = Math.floor(g.progress * 4) / 4;
    }
    if (g.progress < 1) return;
    for (const a of g.actors) if (a.team === g.attack && a.hp && dist(a, o) < 6) points(g, a, 32);
    if (g.stage === 2) finish(g, g.attack);
    else {
        event(g, 'radio', g.actors[g.player], g.team === g.attack ? 'done' : 'lost');
        changeStage(g, g.stage + 1);
    }
}
export function step(g, c = {}) {
    if (g.winner !== -1) return;
    g.tick++;
    g.time = g.tick * STEP;
    if (g.tick === (g.duration - 60) * 120) event(g, 'radio', g.actors[g.player], 'last');
    if (g.time >= g.duration) {
        finish(g, 1 - g.attack);
        return;
    }
    if (g.order && g.order.until < g.time) {
        event(g, 'radio', g.actors[g.order.ids[0]], 'no');
        g.order = null;
    }
    for (const a of g.actors) {
        if (!a.hp) {
            if (g.time >= a.respawn) {
                if (a.human) a.role = g.role;
                spawn(g, a);
            }
            continue;
        }
        if (!a.human && g.tick % 4 !== a.id % 4) continue;
        const dt = STEP * (a.human ? 1 : 4);
        const level = rank(a.human ? g.xp[a.role] : a.points);
        a.charge = Math.min(1, a.charge + dt * (0.05 + level * 0.009));
        if (a.reload > 0) {
            a.reload = Math.max(0, a.reload - dt);
            if (a.reload === 0) {
                const amount = Math.min(36 - a.ammo, a.reserve);
                a.ammo += amount;
                a.reserve -= amount;
            }
        }
        if (a.human) control(g, a, c);
        else {
            if (g.tick % 24 === a.id) think(g, a);
            steer(g, a, dt);
            if (a.ammo < 6 && !a.target) reload(a);
        }
    }
    if (g.tick % 6 === 0) objectiveTick(g, 0.05);
}
export function snapshot(g) {
    const player = g.actors[g.player];
    const actors = g.actors.map((a) => ({
        id: a.id,
        name: a.name,
        team: a.team,
        role: a.role,
        x: a.x,
        y: a.y,
        z: a.z,
        yaw: a.yaw,
        pitch: a.pitch,
        hp: a.hp,
        max: a.max,
        height: a.height,
        ammo: a.ammo,
        reserve: a.reserve,
        charge: a.charge,
        energy: a.energy,
        shield: a.shield,
        pace: a.walking,
        speed: a.speed,
        shot: a.lastShot,
        hit: a.hitAt,
        fall: a.hp ? null : a.fall,
        down: a.down,
        respawn: a.respawn,
        kills: a.kills,
        deaths: a.deaths,
        revives: a.revives,
        points: a.points,
        job: a.job,
        reload: a.reload,
        braced: a.braced,
        mark: a.mark,
        using: a.using,
        life: a.life,
    }));
    return {
        tick: g.tick,
        time: g.time,
        remaining: g.duration - g.time,
        index: g.index,
        stage: g.stage,
        progress: g.progress,
        team: g.team,
        attack: g.attack,
        player: g.player,
        actors,
        events: g.events.splice(0),
        objective: { ...g.objective },
        winner: g.winner,
        order: g.order,
        score: g.score.slice(),
        xp: g.xp.slice(),
        role: g.role,
        flag: g.flag,
        hitYaw: player.hitYaw,
    };
}
