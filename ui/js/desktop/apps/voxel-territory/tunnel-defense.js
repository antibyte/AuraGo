import { dist } from './maps.js';
import { bores, crosscut, east, west } from './frostpass.js';
import { clear, nearest, point, visible, withinReach } from './world.js';
import { inView } from './perception.js';
import { crossesConvoy, insideConvoy } from './convoy.js';
import { escortRadius, hullContact } from './escort.js';

// Keep the two underground galleries separate from deep craters, and only
// include the bores and crosscut under the ridge on Frostpass.
export function inTunnel(w, p) {
    if (w.pass) return p.x > west && p.x < east && p.y < 5.3 &&
        (bores.some(b => Math.abs(p.z - b.z) <= b.width / 2) ||
            (Math.abs(p.x - crosscut) <= 2 && p.z >= 1 && p.z <= 11));
    return !!w.tunnel && p.y < -2.6;
}

// Search a few connected steps, never paths through the ceiling or across
// the opposing line. Pair a screened position with a firing step. Smoke
// can break contact, but does not count as hard cover.
function shelter(g, a, enemy) {
    const w = g.world;
    const root = nearest(w, a.x, a.z, a.y);
    const tank = w.convoy?.tank ? w.convoy : null;
    const escort = tank && a.team === g.attack && dist(a, tank) <= escortRadius &&
        hullContact(w, a, a.y + a.height * 0.6) !== false;
    const range = dist(a, enemy) || 1;
    const ux = (enemy.x - a.x) / range, uz = (enemy.z - a.z) / range;
    const queue = [{ ...point(root), cell: root, y: w.level[root], height: 1.75, depth: 0 }];
    const seen = new Set([root]);
    let best, score = Infinity;
    for (const p of queue) {
        const x = p.x - a.x, z = p.z - a.z;
        const lateral = z * ux - x * uz;
        const advance = x * ux + z * uz;
        if (p.depth && (advance > 0.65 || !inTunnel(w, p) || !clear(w, p.x, p.z, p.y))) continue;
        if (p.depth && tank && (insideConvoy(tank, p.x, p.z, p.y) || crossesConvoy(tank, p.from, p))) continue;
        // A crouched guard at a track can keep the vehicle moving. Allow
        // room for the hull to travel while waiting for the next firing step.
        if (p.depth && escort && (dist(p, tank) > escortRadius - 0.45 || Math.abs(p.y - tank.y) > 0.65 ||
            hullContact(w, p, p.y + 0.69) === false)) continue;
        const blocked = !withinReach(w, enemy, { ...p, height: 1.15 });
        const occupied = g.actors.some(b => b !== a && b.hp && b.team === a.team &&
            Math.abs(b.y - p.y) < 1 && (b.defense?.hide.cell === p.cell || dist(b, p) < 0.9));
        if (!occupied && (!blocked || p.from || withinReach(w, p, enemy))) {
            const price = blocked ? p.depth :
                10 + Math.abs(advance + (range < 4 ? 1.8 : 0.7)) + Math.abs(Math.abs(lateral) - 1.1) +
                (lateral * (a.id % 2 ? 1 : -1) < 0 ? 0.25 : 0);
            if (price < score) {
                best = p;
                score = price;
            }
        }
        if (blocked || p.depth >= 5 || p.depth >= score) continue;
        for (const cell of w.links[p.cell]) {
            if (seen.has(cell)) continue;
            seen.add(cell);
            queue.push({ ...point(cell), cell, y: w.level[cell], height: 1.75, depth: p.depth + 1, from: p });
        }
    }
    const hide = best ?? queue[0];
    const peek = score < 10 && !withinReach(w, hide, enemy) ? hide.from || hide : hide;
    const path = [];
    for (let p = hide; p?.from; p = p.from) path.push(p);
    return { hide, peek, path, screened: score < 10, links: w.links, escort };
}

// The route (including the next tunnel waypoint) remains owned by the
// original mission. Never shift it or feed a moving, unseen target to aim.
export function defendTunnel(g, a) {
    const w = g.world;
    let d = a.defense;
    const contact = a.target && inTunnel(w, a.target);
    const previous = d && !contact && g.actors[d.focus.id];
    if (previous && !previous.hp && previous.life === d.focus.life && inView(w, a, previous) &&
        visible(w, a, { ...previous, height: 0.42 })) d.until = Math.min(d.until, g.time + 0.45);
    if (!inTunnel(w, a) || a.crossing || a.climbing || a.avoidFire ||
        (!contact && (!d || d.until <= g.time || a.target))) {
        if (d) {
            a.defense = a.way = null;
            a.timeCheck = g.time + 1.4;
            a.lastX = a.x;
            a.lastZ = a.z;
        }
        return false;
    }
    const exposed = d && w.convoy?.tank && (insideConvoy(w.convoy, d.hide.x, d.hide.z, d.hide.y) ||
        (d.escort && dist(d.hide, w.convoy) > escortRadius - 0.2));
    if (!d || d.links !== w.links || exposed || (contact && (a.target.id !== d.focus.id ||
        dist(a.memory, d.focus) > 3 || g.time > d.recheck))) {
        const focus = contact ? a.memory : d.focus;
        d = a.defense = { ...shelter(g, a, focus), focus, until: d?.until, last: d?.last,
            recheck: g.time + 5.5, phase: 'retire', change: g.time + 2.1 };
        a.way = a.recover = a.plan = a.pair = a.crateStop = a.response = a.convoyPath = null;
        a.prone = a.using = false;
        a.stanceUntil = 0;
    }
    if (contact) {
        d.until = g.time + 4.2;
        d.last = a.memory;
    }
    a.job = 'defendTunnel';
    a.memory = d.last || d.focus;
    a.lookUntil = d.until;
    while (d.path.length && dist(a, d.path.at(-1)) < 0.48) d.path.pop();
    if (d.phase === 'retire' && (!d.path.length || g.time >= d.change)) {
        d.path.length = 0;
        d.phase = 'hide';
        d.change = g.time + 0.46 + (a.id % 5) * 0.107;
    } else if (d.phase === 'hide' && g.time >= d.change && !a.reload) {
        d.phase = 'peek';
        d.change = g.time + 1.55 + (a.id % 4) * 0.185;
    } else if (d.phase === 'peek' && (a.reload || (d.screened && g.time >= d.change && contact))) {
        d.phase = 'hide';
        d.change = g.time + 0.95 + (a.id % 5) * 0.13;
    }
    a.goal = d.path.at(-1) || (d.phase === 'peek' ? d.peek : d.hide);
    return true;
}
