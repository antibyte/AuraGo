import { clear, floorAt, withinReach, visible, nearest, onStreet, point, WIDTH, HEIGHT } from './world.js';
import { event } from './rules.js';
import { endpoint, pressureRadius } from './pressure.js';
import { inView } from './perception.js';
import { payloadPending, warningRange } from './airstrike.js';

// The radio gives the aim point, never the individual bomb coordinates.
// Clear the 15 m scatter and 10 m direct blast, then allow room to brake.
const refugeRange = warningRange + 5;
const exits = new WeakMap();

function clearance(p, flights) {
    let d = Infinity;
    for (const f of flights) d = Math.min(d, (p.x - f.x) ** 2 + (p.z - f.z) ** 2);
    return d;
}

// Flood inward from the safe perimeter once per team and street graph.
// Each threatened cell inherits a reachable exit, even at a map edge or
// behind a wall. Do not send a surface squad down a tunnel to escape.
function raidExits(w, flights) {
    const first = flights[0], saved = exits.get(first);
    if (saved?.links === w.links && saved.other === flights[1]) return saved.goals;
    const goals = new Int32Array(WIDTH * HEIGHT).fill(-1);
    const queue = new Int32Array(goals.length);
    let end = 0;
    for (let i = 0; i < goals.length; i++) {
        if (!w.walk[i]) continue;
        const d = clearance(point(i), flights);
        if (d < refugeRange ** 2) continue;
        goals[i] = i;
        if (d <= (refugeRange + 2) ** 2) queue[end++] = i;
    }
    for (let j = 0; j < end; j++) {
        const i = queue[j];
        for (const k of w.links[i]) {
            if (k >= goals.length || goals[k] !== -1) continue;
            goals[k] = goals[i];
            queue[end++] = k;
        }
    }
    exits.set(first, { links: w.links, other: flights[1], goals });
    return goals;
}

export function strikeRefuge(g, a) {
    const w = g.world;
    if (a.human || !a.hp || a.crossing || a.climbing || (a.y < 0 && !onStreet(w, a))) return;
    const flights = g.flights.filter(f => f.team === a.team && payloadPending(f));
    if (!flights.length) return;
    const continuing = a.job === 'airCover';
    const range = clearance(a, flights);
    // Intercept inbound walkers during the warning, and keep the chosen
    // exit until the last impact even though the aircraft lingers.
    if (range > (refugeRange + 3) ** 2 || (!continuing && range > warningRange ** 2 &&
        clearance({ x: a.x + a.strideX * 0.4, z: a.z + a.strideZ * 0.4 }, flights) > warningRange ** 2)) return;
    const goals = raidExits(w, flights);
    if (continuing && a.goal?.exits === goals) return a.goal;
    const i = goals[nearest(w, a.x, a.z)];
    if (i < 0) return;
    return { ...point(i), y: w.level[i], exits: goals };
}

// A soft landing is harder to hear. Anyone who hears the warning can
// react outside their own hearing range, but never through a solid floor.
export function grenadeAlert(g, p, contact) {
    if (p.listenAt > g.time || p.until <= g.time) return;
    p.listenAt = g.time + 0.12;
    const callers = [null, null], nearest = [Infinity, Infinity];
    let exposed = 0;
    for (const a of g.actors) {
        if (a.human || !a.hp || a.shock?.topple || (!g.friendly && a.team === p.team && a.id !== p.owner)) continue;
        const d = Math.hypot(a.x - p.x, a.z - p.z, a.y - p.y);
        if (d >= pressureRadius || !endpoint(g.world, p, a.x, a.y + a.height * 0.48, a.z)) continue;
        exposed |= 1 << a.id;
        // The impact can be behind the listener. A late arrival has to see it.
        const heard = contact && d < (contact.soft ? 5 : 7);
        if (d >= 8 || (!heard && !(p.listeners & (1 << a.id)) && d > 1.5 &&
            (!inView(g.world, a, p) || !visible(g.world, a, p)))) continue;
        p.listeners |= 1 << a.id;
        a.grenadeUntil = Math.max(a.grenadeUntil || 0, p.until);
        if (d < nearest[a.team]) {
            nearest[a.team] = d;
            callers[a.team] = a;
        }
    }
    for (const caller of callers) {
        if (!caller) continue;
        const side = 1 << caller.team;
        if (!(p.warned & side)) {
            p.warned |= side;
            const cooldown = g.grenadeCall ??= [0, 0];
            if (g.time >= cooldown[caller.team] && p.until - g.time >= 0.3) {
                event(g, 'shout', caller, 'grenade');
                cooldown[caller.team] = g.time + 2.5;
            }
        }
        for (const a of g.actors) {
            const bit = 1 << a.id;
            if (!(exposed & bit) || (p.listeners & bit) || a.team !== caller.team) continue;
            if (Math.hypot(caller.x - a.x, caller.z - a.z, caller.y - a.y) > 13 ||
                !withinReach(g.world, caller, a)) continue;
            p.listeners |= bit;
            a.grenadeUntil = Math.max(a.grenadeUntil || 0, p.until);
        }
    }
}

// The strain and collapse sounds have the same lifetime as the failure
// in the simulation. Listen for both, even behind the listener or off camera.
function zone(f) {
    if (f.warning?.released === !!f.released) return f.warning;
    let x = f.x, z = f.z, rx, rz, low = 0, top, ux = 1, uz = 0;
    if (f.timber) {
        ux = f.ux;
        uz = f.uz;
        x += ux * f.extent / 2;
        z += uz * f.extent / 2;
        rx = f.extent / 2 + 0.75;
        rz = 1.4;
        top = f.extent;
    } else if (f.blocks) {
        // Include lateral drift. A slab caught on an intact floor is only
        // a threat to the people above that floor.
        let left = Infinity, right = -Infinity, near = Infinity, far = -Infinity;
        low = Infinity;
        top = -Infinity;
        for (const b of f.blocks) {
            left = Math.min(left, b.x - b.w / 2 + Math.min(0, b.vx * b.impact));
            right = Math.max(right, b.x + b.w / 2 + Math.max(0, b.vx * b.impact));
            near = Math.min(near, b.z - b.d / 2 + Math.min(0, b.vz * b.impact));
            far = Math.max(far, b.z + b.d / 2 + Math.max(0, b.vz * b.impact));
            low = Math.min(low, b.floor - b.h / 2);
            top = Math.max(top, b.y + b.h / 2);
        }
        x = (left + right) / 2;
        z = (near + far) / 2;
        rx = (right - left) / 2 + 0.58;
        rz = (far - near) / 2 + 0.58;
    } else if (f.frame) {
        rx = f.frame.width / 2 + 1.8;
        rz = f.frame.depth / 2 + 1.8;
        top = f.frame.height;
    } else {
        const along = (f.hi - f.lo) / 2 + 0.85;
        x += f.n ? 0 : f.side * 0.6;
        z += f.n ? f.side * 0.6 : 0;
        rx = f.n ? along : 2.4;
        rz = f.n ? 2.4 : along;
        top = f.roof;
    }
    return f.warning = { x, z, rx, rz, low, top, ux, uz, released: !!f.released };
}

// Positive inside a danger area. Choose an exit from the union of nearby
// falls so that dodging one wall does not lead straight under the next.
function depth(w, x, y, z, threats) {
    let worst = -Infinity;
    if (threats) for (const p of threats) {
        const d = Math.hypot(x - p.x, z - p.z, Math.max(0, y - p.y, p.y - y - 1.75));
        if (d <= pressureRadius + 0.6 && endpoint(w, p, x, y + 0.84, z)) worst = Math.max(worst, pressureRadius - d);
    }
    for (const f of w.falling) {
        if (f.blocks && !f.blocks.length) continue;
        const r = zone(f);
        if (r.low > y + 1.75 || r.top <= y) continue;
        const dx = x - r.x, dz = z - r.z;
        worst = Math.max(worst, Math.min(r.rx - Math.abs(dx * r.ux + dz * r.uz),
            r.rz - Math.abs(dz * r.ux - dx * r.uz)));
    }
    return worst;
}

function exit(g, a, threats) {
    const w = g.world;
    let best = Infinity, goal;
    // Sample short, walkable runs on the actual storey. The street route
    // grid alone cannot see a hole in a roof or a way out of an upper room.
    for (let i = 0; i < 16; i++) {
        const angle = i * Math.PI / 8;
        const dx = Math.cos(angle), dz = Math.sin(angle);
        const braking = Math.max(0, -a.strideX * dx - a.strideZ * dz) * 0.1;
        let y = a.y;
        for (let step = 1; step <= (threats ? 45 : 40); step++) {
            const d = step * 0.24, x = a.x + dx * d, z = a.z + dz * d;
            const h = floorAt(w, x, z, y);
            if (Math.abs(h - y) > 0.3 || !clear(w, x, z, h, 0.34, a.height)) break;
            if (a.avoidFire && (x - a.avoidFire.x) ** 2 + (z - a.avoidFire.z) ** 2 <
                (a.x - a.avoidFire.x) ** 2 + (a.z - a.avoidFire.z) ** 2) break;
            if (threats && g.devices.some(m => m.kind === 'mine' && m.team !== a.team && m.marked &&
                Math.abs(h - m.y) < 1 && (x - m.x) ** 2 + (z - m.z) ** 2 < 1.5)) break;
            y = h;
            const risk = depth(w, x, y, z, threats);
            const score = d + braking + (risk > -0.5 ? 12 + risk * 4 : 0);
            if (score < best) {
                best = score;
                goal = { x, z };
            }
            if (risk <= -0.5 || d >= best) break;
        }
    }
    return goal || { x: a.x, z: a.z };
}

export function evacuate(g, a) {
    const w = g.world;
    const warned = a.grenadeUntil > g.time;
    if (a.climbing || (!warned && (a.crossing || a.y < -0.3 || !w.falling.length))) {
        a.escape = null;
        return false;
    }
    const old = a.escape;
    if (old && old.until === a.grenadeUntil && old.cuts === w.cuts.length &&
        old.count === w.falling.length && old.check > g.time) return true;
    const threats = warned ? g.shells.filter(p => p.kind === 'grenade' && p.until > g.time &&
        (p.listeners & (1 << a.id))) : null;
    const risk = depth(w, a.x, a.y, a.z, threats);
    if (risk <= 0 && depth(w, a.x + a.strideX * 0.25, a.y, a.z + a.strideZ * 0.25, threats) <= 0) {
        // Brake just outside the drop until it settles. A normal order must
        // not immediately send the bot back under the same falling roof.
        if (!old || (!warned && risk < -1.6)) {
            a.escape = null;
            return false;
        }
    }
    a.target = a.listen = a.plan = a.pair = a.recover = a.way = null;
    a.using = a.prone = false;
    a.height = clear(w, a.x, a.z, a.y, 0.34, 1.75) ? 1.75 : 1.15;
    a.job = 'withdraw';
    const safe = old && depth(w, old.x, a.y, old.z, threats) < -0.25;
    const continuing = safe && old.cuts === w.cuts.length && a.speed > 0.55;
    a.goal = continuing ? old : old && risk <= 0 ? { x: a.x, z: a.z } : exit(g, a, threats);
    a.escape = { ...a.goal, until: a.grenadeUntil, check: g.time + 0.16, cuts: w.cuts.length, count: w.falling.length };
    a.timeCheck = g.time + 1.4;
    return true;
}
