import { dist, wrap, clamp } from './maps.js';
import { visible, nearest, point, nextStep, floorAt } from './world.js';
import { ability, move, fire } from './match.js';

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
        if (ds > 38 * 38) continue;
        const bearing = wrap(Math.atan2(dz, dx) - a.yaw);
        const heard = ds < 18 ** 2 && g.time - b.lastShot < 0.5;
        if (Math.abs(bearing) > 1.35 && ds > 16 && !heard && a.alert < g.time) continue;
        const score = -Math.sqrt(ds) + (b === a.target ? 6 : 0) + (b.using ? 5 : 0);
        if (score > weight && visible(g.world, a, b)) {
            best = b;
            weight = score;
        }
    }
    if (best !== a.target) a.ready = g.time + 0.22 + 0.33 * (1 - a.focus) + 0.13 * (1 - g.difficulty);
    a.target = best;
    if (best) {
        a.memory = { x: best.x, z: best.z };
        a.lookUntil = g.time + 1.6;
    } else if (g.time > a.lookUntil) {
        // A scout's report changes facing only. Firing still requires a new sighting.
        const marked = g.actors.find((b) => b.team !== a.team && b.hp && b.mark > g.time && dist(a, b) < 24);
        if (marked) {
            a.memory = { x: marked.x, z: marked.z };
            a.lookUntil = g.time + 0.8;
        }
    }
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
                    ? b.down > g.time
                        ? 119
                        : b.hp && b.hp < b.max * 0.6
                          ? 75
                          : 0
                    : b.hp && b.reserve < 42
                      ? 77
                      : 0;
            const d = dist(a, b);
            if (need && d < 18 && a.charge >= 0.45) propose(need - d * 1.8, 'assist', b);
        }
    }
    if (job === 'assist') {
        goal.owner = a.id;
        goal.reserved = g.time + 0.6;
    }
    if (g.flag !== a.team && slot === 4 && g.stage < 2) {
        const [x, z] = g.world.site.flag;
        propose(63, 'flag', { x, z });
    }
    if (attack) {
        const angle = slot * 2.4 + a.prefer * 0.6;
        const radius = a.role === 2 ? 1.25 : slot === 0 || slot === 5 ? 3.7 : 2.5;
        propose(a.role === 2 && o.kind === 'build' ? 91 : 55, 'work', {
            x: o.x + Math.cos(angle) * radius,
            z: o.z + Math.sin(angle) * radius,
        });
    } else {
        const angle = slot * 2.399 + a.prefer + Math.floor(g.time / 18) * 0.7;
        const r = slot % 3 === 0 ? 3 : 6 + slot * 0.67;
        propose(52, 'guard', { x: o.x + Math.cos(angle) * r, z: o.z + Math.sin(angle) * r });
    }
    if (a.target && (a.hp < a.max * 0.5 || a.reload) && value < 70) {
        // When under pressure choose a nearby screened position on the objective side.
        let best = Infinity,
            cover = null;
        for (const [x, z] of g.world.site.cover) {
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
    const pos = point(nearest(g.world, goal.x, goal.z));
    if (a.job !== job || !a.goal || dist(pos, a.goal) > 0.9) a.way = null;
    a.job = job;
    a.goal = pos;
    if (a.role === 1 || a.role === 3 || (a.role === 2 && attack) || a.target) ability(g, a);
    if (a.timeCheck === undefined || a.timeCheck <= g.time) {
        if (Math.hypot(a.x - a.lastX, a.z - a.lastZ) < 0.5 && dist(a, pos) > 2) {
            a.stuck++;
            a.way = null;
            // Re-centre on a reachable cell before requesting a fresh path.
            if (a.stuck > 0)
                a.recover = point(nearest(g.world, a.x + (g.random() - 0.5) * 3, a.z + (g.random() - 0.5) * 3));
        } else a.stuck = 0;
        a.timeCheck = g.time + 1.4;
        a.lastX = a.x;
        a.lastZ = a.z;
    }
}
export function steer(g, a, dt) {
    if (!a.goal) return;
    const goal = a.recover || a.goal;
    a.height = a.job === 'cover' && dist(a, goal) < 1.25 ? 1.15 : 1.75;
    if (a.recover && dist(a, goal) < 0.55) {
        a.recover = null;
        a.way = null;
    }
    a.using =
        dist(a, g.objective) < 4.4 &&
        a.team === g.attack &&
        (g.objective.kind === 'build' ? a.role === 2 : ['evacuate', 'transmit'].includes(g.objective.kind));
    let dx = 0,
        dz = 0,
        climb = 0;
    if (dist(a, goal) > 0.52) {
        if (!a.way || dist(a, a.way) < 0.25) a.way = nextStep(g.world, a, goal);
        const k = a.way;
        if (k.y > a.y + 1) climb = 1;
        const speed = (a.target ? 3.65 : 5.7) + a.tempo * 0.9;
        const m = Math.min(speed / (dist(a, k) || 0.01), 1 / dt);
        dx = (k.x - a.x) * m;
        dz = (k.z - a.z) * m;
        if (climb && a.y < 3.12) {
            dx = 0;
            dz = 0;
        }
    }
    if (!a.target || !a.target.hp) {
        a.target = null;
        const m =
            a.memory && g.time < a.lookUntil
                ? a.memory
                : Math.abs(dx) + Math.abs(dz) > 0.1
                  ? { x: a.x + dx, z: a.z + dz }
                  : g.objective;
        a.yaw = wrap(a.yaw + clamp(wrap(Math.atan2(m.z - a.z, m.x - a.x) - a.yaw), -dt * 5, dt * 5));
        a.pitch *= 0.8;
    } else {
        const b = a.target;
        const delta = wrap(Math.atan2(b.z - a.z, b.x - a.x) - a.yaw);
        a.yaw = wrap(a.yaw + clamp(delta, -dt * 5.8, dt * 5.8));
        a.pitch = Math.atan2(b.y + b.height * 0.65 - a.y - a.height * 0.9, dist(a, b));
        if (Math.abs(delta) < 0.11 && g.time >= a.ready && g.time >= a.next) {
            if (visible(g.world, a, b)) {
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
                if (!blocked) fire(g, a, (0.17 - a.focus * 0.055) * (1.2 - g.difficulty * 0.22));
                a.next = g.time + 0.21 + g.random() * 0.16;
            } else a.target = null;
        }
    }
    // Neighbours yield within doorways; no actor can permanently block a path.
    for (const b of g.actors) {
        if (b === a || !b.hp || Math.abs(b.x - a.x) > 1 || Math.abs(b.z - a.z) > 1) continue;
        const d = dist(a, b);
        if (d < 0.82 && d > 0.001) {
            dx += ((a.x - b.x) * (0.82 - d) * 4) / d;
            dz += ((a.z - b.z) * (0.82 - d) * 4) / d;
        }
    }
    move(g, a, dx, dz, dt, climb);
}
