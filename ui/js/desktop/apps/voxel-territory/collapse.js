import { applyCut, bounds, FALL, RUBBLE, solidEntry, windowBay, windowRows } from './erosion.js';
import { damagedFront } from './ruins.js';
import { damageLadders } from './ladder-damage.js';
import { event } from './rules.js';
import { clear, floorAt, rebuild } from './world.js';

// Probe only courses touched since the previous tick. Missing plaster, a
// cracked window or two separated gaps do not count as a severed span.
function unsupported(a, rows) {
    const b = bounds(a), n = a.w < a.d ? 0 : 2, u = 2 - n;
    const thickness = b[n + 3] - b[n];
    const width = b[u + 3] - b[u];
    const threshold = Math.max(2.1, Math.min(3.35, width * 0.68));
    let best;
    for (const y of rows) {
        let start = b[u];
        for (let v = start; v < b[u + 3]; v += 0.125) {
            const middle = Math.min(v + 0.0625, b[u + 3] - 0.001);
            const hit = solidEntry(a, 0, thickness, n ? middle : b[0], y, n ? b[2] : middle, n ? 0 : 1, 0, n ? 1 : 0);
            const end = Math.min(v + 0.125, b[u + 3]);
            if (hit !== Infinity) start = end;
            else if (end - start >= threshold && (!best || end - start > best.width))
                best = { start, end, width: end - start, y, n, u };
        }
    }
    return best;
}

function schedule(g, a, gap) {
    const w = g.world;
    const [cx, cz, , , h] = w.site.blocks[a.bearing];
    const { n, u } = gap;
    const wall = n ? a.z : a.x, side = Math.sign(wall - (n ? cz : cx));
    const house = w.structures[w.homes.indexOf(a.bearing)];
    const church = a.bearing === w.site.cathedral;
    const roof = house ? 14.8 : church ? w.cathedral.eaves + 2.8 : h + 4.2;
    let lo = gap.start, hi = gap.end;
    // The internal shaft has independent piers. Exterior ladders rely on the facade.
    for (const l of w.access) {
        if (l.side) continue;
        const x = l.x;
        if (Math.abs((n ? l.z : x) - wall) > 2.8) continue;
        const v = n ? x : l.z;
        const exit = n ? x - 1.29 : v;
        if (v < (lo + hi) / 2) lo = Math.max(lo, v + 1.14);
        else hi = Math.min(hi, v - 1.14, exit - 0.58);
    }
    if (hi - lo < 1.35 || (!house && !church && gap.y > h - 1.15)) return;
    const mid = (lo + hi) / 2;
    const x = n ? mid : wall, z = n ? wall : mid;
    // Several courses of one facade can lose support in the same update.
    if (w.falling.some((f) => f.n === n && f.wall === wall && f.lo < hi && f.hi > lo)) return;
    const release = g.time + 0.16;
    const height = house ? 12.8 : church ? w.cathedral.eaves : h;
    const duration = Math.sqrt((height + 0.6) / 5.6);
    a.failed = true;
    w.falling.push({ id: -1, team: -1, serial: a.serial, n, u, x, z, y: Math.max(0.35, gap.y),
        side, wall, lo, hi, roof, release, duration, land: release + duration });
}

// A torn jamb releases the whole pane, including the part just outside
// the fracture. Cut shutters on the outer skin without widening the hole.
function breakWindows(g, f) {
    const w = g.world, { n, u, side, wall, serial } = f;
    const i = w.walls[serial].bearing;
    const [x, z, width, depth, h] = w.site.blocks[i];
    const center = n ? x : z, length = n ? width : depth;
    const shards = [];
    function bay(v, y, half, rise, trim, glass, key) {
        if (v - half > f.hi + 0.39 || v + half < f.lo - 0.39 || y + rise < f.y - 0.18) return;
        const c = [0, y - rise, 0, 0, y + rise, 0, serial, FALL];
        c[n] = wall - 0.56;
        c[n + 3] = wall + 0.56;
        // Join the opening to every step of the fracture. A thin strip
        // between two box cuts would otherwise hang in mid-air.
        c[u] = Math.min(v - half, f.hi - 0.4);
        c[u + 3] = Math.max(v + half, f.lo + 0.52);
        applyCut(w, c);
        if (trim) {
            const skin = c.slice();
            skin[n] = wall + (side < 0 ? -0.79 : 0.19);
            skin[n + 3] = wall + (side < 0 ? -0.19 : 0.79);
            skin[u] -= trim;
            skin[u + 3] += trim;
            applyCut(w, skin);
        }
        if (!glass || w.glass.get(key) >= 2) return;
        w.glass.set(key, 2);
        shards.push({ tx: n ? v : wall, ty: y, tz: n ? wall : v, time: g.time,
            axis: n, facing: side, cut: 'shattered', width: half * 2, height: rise * 2 });
    }
    const house = w.structures[w.homes.indexOf(i)];
    if (house) {
        // These are open lookouts, with timber frames but no glass.
        for (const level of house.levels)
            for (const k of [-1, 1])
                bay(center + k * length * 0.22, level + 1.7, length * 0.16 + 0.09, 0.9, 0.42, false);
    } else if (i === w.site.cathedral) {
        for (const p of w.cathedral.windows) {
            if (p.axis !== (n ? 0 : 1) || Math.abs((n ? p.z : p.x) - wall) > 0.01) continue;
            bay(n ? p.x : p.z, p.y, p.w / 2 + 0.22, p.h / 2 + 0.22, 0, true, 'glass/' + p.x + '/' + p.z);
        }
    } else {
        const rows = windowRows(h), damage = damagedFront(w, i, rows);
        for (const row of rows)
            for (let j = 0; j < Math.floor(length / 3.15); j++) {
                const b = windowBay(w, i, n ? 0 : 1, side, row, j, damage);
                if (b && !b.poster) bay(center + b.u, row.y, 0.69, row.half + 0.15, 0.52, !b.hit, b.id);
            }
    }
    return shards;
}

function release(g, f) {
    const w = g.world, { n, u, wall, side } = f;
    const first = w.cuts.length;
    const panes = breakWindows(g, f);
    // Stagger the fracture line up the wall and take the adjoining edge
    // of each suspended floor with it. The ground and foundations stay put.
    let y = f.y;
    for (let j = 0; y < f.roof; j++) {
        const c = [0, y, 0, 0, Math.min(f.roof, y + 0.48 + ((j + f.serial) % 4) * 0.18), 0, f.serial, FALL];
        const inset = 1.52 + ((j + f.serial) % 3) * 0.23;
        // Include the ends of cantilevered shop signs and awnings.
        c[n] = wall - (side > 0 ? inset : 2.06);
        c[n + 3] = wall + (side > 0 ? 2.06 : inset);
        c[u] = f.lo + ((j * 3 + f.serial) % 5) * 0.122;
        c[u + 3] = f.hi - ((j + f.serial) % 3) * 0.183;
        applyCut(w, c);
        y = c[4];
    }
    damageLadders(g, first);
    f.released = true;
    event(g, 'collapse', f, '', { n, side, panes, duration: f.duration, masonry: { first, end: w.cuts.length } });
}

function vacant(g, x, z, rx, rz, h) {
    const w = g.world;
    const near = (px, pz, pad) => Math.abs(x - px) < rx + pad && Math.abs(z - pz) < rz + pad;
    if (g.actors.some((a) => a.y > -1.8 && a.y < h + 0.6 && near(a.x, a.z, 0.56))) return false;
    if (w.access.concat(w.ladders).some((l) => near(l.x, l.z, 1.05) || (!l.side && near(l.x - 1.29, l.z, 0.63))))
        return false;
    if (w.tunnel?.ports.some((p) => Math.abs(p.x - x) < rx + p.half + 1 && Math.abs(p.z - z) < rz + 2)) return false;
    if (near(...w.site.flag, 1.3) || w.site.route.some(([tx, tz]) => near(tx, tz, 1.4))) return false;
    if (near(g.post.x, g.post.z, 1) || near(g.objective.x, g.objective.z, 1.4)) return false;
    if (g.packs.some((p) => p.rack && near(p.x, p.z, 0.75))) return false;
    for (const dx of [-rx, 0, rx])
        for (const dz of [-rz, 0, rz])
            if (!clear(w, x + dx, z + dz, 0, 0.009, h) || floorAt(w, x + dx, z + dz, 0, true) !== 0)
                return false;
    return true;
}

function settle(g, f) {
    const { n, side, x, z } = f;
    // Seat the dense core first. Use the clear part of the footprint at
    // impact time, even when someone entered the breach during the fall.
    function piece(across, out, width, depth, h) {
        const px = x + (n ? across : out * side), pz = z + (n ? out * side : across);
        const rx = (n ? width : depth) / 2, rz = (n ? depth : width) / 2;
        if (!vacant(g, px, pz, rx, rz, h)) return false;
        applyCut(g.world, [px - rx, 0, pz - rz, px + rx, h, pz + rz, f.serial, RUBBLE]);
        return true;
    }
    const bias = f.serial % 2 ? 1 : -1;
    const height = Math.min(1.59, 1.13 + (f.hi - f.lo) * 0.12);
    for (const [shift, out] of [[0, 1.31], [1, 1.34], [-1, 1.34], [0, 2.27], [0, -1.14]]) {
        const across = (shift + 0.6) * bias;
        if (!piece(across, out, 1.68, 1.24, height)) continue;
        piece(across + bias * 1.37, out - 0.21, 1.01, 1.13, 0.94);
        piece(across - bias * 1.21, out + 0.63, 0.68, 0.82, 0.57);
        piece(across + bias * 0.27, out + 1.02, 1.52, 0.73, 0.46);
        break;
    }
    event(g, 'settle', f, '', { x: x + (n ? 0 : side), z: z + (n ? side : 0), y: 0.1 });
}

export function structureTick(g) {
    const w = g.world;
    if (w.checkedCuts < w.cuts.length) {
        const touched = new Map();
        for (; w.checkedCuts < w.cuts.length; w.checkedCuts++) {
            const c = w.cuts[w.checkedCuts], a = w.walls[c[6]];
            if (c[7] > 2 || a?.bearing === undefined || a.failed) continue;
            if (!touched.has(a)) touched.set(a, new Set());
            touched.get(a).add((c[1] + c[4]) / 2);
        }
        for (const [a, rows] of touched) {
            const gap = unsupported(a, rows);
            if (gap) schedule(g, a, gap);
        }
    }
    let changed = false;
    for (let i = w.falling.length - 1; i >= 0; i--) {
        const f = w.falling[i];
        if (!f.released && g.time >= f.release) {
            release(g, f);
            changed = true;
        }
        if (g.time >= f.land) {
            settle(g, f);
            w.falling.splice(i, 1);
            changed = true;
        }
    }
    if (!changed) return;
    rebuild(w);
    for (const a of g.actors) {
        a.way = a.recover = null;
        const p = a.perch;
        if (p && floorAt(w, p.x, p.z, p.y) < p.y - 0.15) p.returning = true;
    }
}
