import { wakeVoxels, fractureTick } from './voxel-failure.js';
import { failedCourse, punchedFloor } from './storeys.js';
import { detached, stability } from './stability.js';
import { startFall, fallingContacts } from './falling-blocks.js';
import { logPieces } from './timber.js';
import { ignite } from './heat.js';
import { applyCut, bounds, FALL, FRAME, FRACTURE, TREE, LADDER, PAVING, RUBBLE,
    rubbleSeat, solidEntry, windowBay, windowRows } from './erosion.js';
import { damagedFront } from './ruins.js';
import { damageLadders, removeLadder } from './ladder-damage.js';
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
function breakWindows(g, f, lost) {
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
        applyCut(w, c, lost);
        if (trim) {
            const skin = c.slice();
            skin[n] = wall + (side < 0 ? -0.79 : 0.19);
            skin[n + 3] = wall + (side < 0 ? -0.19 : 0.79);
            skin[u] -= trim;
            skin[u + 3] += trim;
            applyCut(w, skin, lost);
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
    const lost = [];
    const panes = breakWindows(g, f, lost);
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
        applyCut(w, c, lost);
        y = c[4];
    }
    damageLadders(g, first);
    f.released = true;
    startFall(g, f, lost);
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
    let pile;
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
        pile = g.world.rubble.at(-1);
        piece(across + bias * 1.37, out - 0.21, 1.01, 1.13, 0.94);
        piece(across - bias * 1.21, out + 0.63, 0.68, 0.82, 0.57);
        piece(across + bias * 0.27, out + 1.02, 1.52, 0.73, 0.46);
        break;
    }
    if (pile && (f.serial % 3 === 0 || f.hi - f.lo > 4.1)) ignite(g.world, pile, g.time);
    event(g, 'settle', f, '', { x: x + (n ? 0 : side), z: z + (n ? side : 0), y: 0.1 });
}

// A supported arch can bridge a small breach. Only collapse the whole
// frame after the surviving ground supports can no longer carry its load.
function failFrame(g, frame) {
    if (frame.gone || frame.failing) return;
    const state = stability(frame, frame.deck && (p =>
        rubbleSeat(g.world, p.x, p.z, p.w / 2, p.d / 2) === 0));
    if (!state.failed) return;
    frame.failing = true;
    const w = g.world;
    // Unreleased facade pieces now belong to this larger failure.
    w.falling = w.falling.filter(f => f.released || f.frame || w.walls[f.serial]?.bearing !== frame.block ||
        frame.block === undefined);
    const n = Math.abs(state.x) > Math.abs(state.z) ? 0 : 2;
    const side = Math.sign(n ? state.z : state.x) || (frame.serial % 2 ? 1 : -1);
    const release = g.time + 0.18 + Math.min(0.26, state.capacity * 0.5);
    const duration = Math.sqrt((frame.height - 0.3) / 5.6) + 0.12;
    const f = { id: -1, team: -1, serial: frame.serial, x: frame.x, y: 0.15, z: frame.z,
        n, side, frame, release, duration, land: release + duration };
    w.falling.push(f);
    event(g, 'strain', f, frame.kind);
}

function dropFrame(g, f) {
    const w = g.world;
    const { frame, n, side, duration } = f;
    const { x, z, width, depth, height, kind, access } = frame;
    const first = w.cuts.length;
    const lost = [];
    for (const a of frame.parts) {
        if (a.gone || (a.kind === 'gate' && w.open) || (a.kind === 'raisedGate' && !w.open)) continue;
        if (a.solids) lost.push(...a.solids);
        else lost.push(bounds(a));
    }
    const pad = kind === 'building' ? 1.22 : kind === 'bridge' ? 0.77 : 0.34;
    // Release the shaft, parapet and upper storeys as one assembly. Keep
    // adjacent vehicles, already settled rubble and the street underneath.
    applyCut(w, [x - width / 2 - pad, 0.001, z - depth / 2 - pad,
        x + width / 2 + pad, height, z + depth / 2 + pad, f.serial, FRAME]);
    for (const a of g.actors) {
        if (access.includes(a.perch?.lift)) a.perch = null;
        if (access.includes(a.landingAt) || access.includes(a.topOut)) {
            a.landingAt = a.topOut = null;
            a.landingDelay = 0;
        }
        if (access.includes(a.rungs) || access.includes(a.crossing?.ladder)) {
            a.rungs = a.crossing = null;
            a.climbing = false;
            a.apex = a.y;
            a.vy = 0;
        }
    }
    f.released = true;
    Object.assign(f, { whole: true, height, width, depth });
    startFall(g, f, lost);
    event(g, 'collapse', f, kind, { n, side, duration, panes: [], whole: true,
        height, width, depth, masonry: { first, end: w.cuts.length, raised: kind === 'gate' && w.open } });
}

function settleFrame(g, f) {
    const { width, depth, height, kind } = f.frame;
    const w = g.world, first = w.rubble.length;
    // Large heavy sections pile up near their former footprint. Lighter
    // fragments scatter on the side that lost support first.
    const nx = Math.min(8, Math.max(3, Math.round(width / 1.76)));
    const nz = Math.min(8, Math.max(2, Math.round(depth / 1.76)));
    const cores = [];
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const r = (i * 13 + j * 7 + f.serial * 17) % 11;
        if (r === 0 || r === 6 || (i === nx >> 1 && kind === 'building')) continue;
        const u = (i + 0.5) / nx - 0.5, v = (j + 0.5) / nz - 0.5;
        const bias = f.side * (0.25 + r * 0.073);
        const x = f.x + u * width + (f.n ? 0 : bias);
        const z = f.z + v * depth + (f.n ? bias : 0);
        const h = Math.min(1.84, (0.3 + height * 0.083) * (0.47 + r * 0.077));
        const rx = Math.min(0.86, width / nx * 0.45), rz = Math.min(0.81, depth / nz * 0.44);
        if (!vacant(g, x, z, rx, rz, h)) continue;
        cores.push([x - rx, 0, z - rz, x + rx, h, z + rz, f.serial, RUBBLE]);
    }
    for (const c of cores) applyCut(w, c);
    if (kind === 'building' || kind === 'landmark') {
        // The hottest pocket is at the top of a real, surviving pile.
        const piles = w.rubble.slice(first).sort((a, b) => b.h - a.h);
        if (piles.length) ignite(w, piles[0], g.time);
        if (piles.length > 12) {
            const far = piles.find(b => Math.hypot(b.x - piles[0].x, b.z - piles[0].z) > 4);
            if (far) ignite(w, far, g.time);
        }
    }
    event(g, 'settle', f, kind, { whole: true, y: 0.12 });
}

// Detached sections share a single fall event. Use the actual remaining
// boxes, so a second blast in an opening cannot create more debris.
function shed(g, frame) {
    const course = failedCourse(frame);
    if (!course) return releaseSections(g, frame, detached(frame));
    // A single scoped cut also releases projecting roof trim, hanging
    // fixtures, posters and cables. Only real solids add mass to the fall.
    const { x, z, width, depth, height, serial, index } = frame;
    const rx = width / 2 + 1.22, rz = depth / 2 + 1.22;
    const lost = [], first = g.world.cuts.length;
    applyCut(g.world, [x - rx, course.y, z - rz, x + rx, height, z + rz, serial, FALL, 0, index], lost);
    const changed = releaseSections(g, frame, lost.map(b => ({ b })), course, first);
    // Trim newly disconnected fragments just below the fracture as well.
    return releaseSections(g, frame, detached(frame)) || changed;
}

function releaseSections(g, frame, loose, course, first = g.world.cuts.length) {
    const w = g.world;
    if (!loose.length) return false;
    const voxel = !!loose[0].voxel;
    let mass = 0, x = 0, z = 0, top = 0;
    for (const { a, b } of loose) {
        const volume = (b[3] - b[0]) * (b[4] - b[1]) * (b[5] - b[2]);
        mass += volume;
        x += (b[0] + b[3]) * 0.5 * volume;
        z += (b[2] + b[5]) * 0.5 * volume;
        if (course) {
            top = Math.max(top, b[4]);
            continue;
        }
        const c = b.slice();
        if (!voxel && a.kind === 'roof') c[4] = frame.height;
        if (!voxel && (a.kind === 'landing' || a.kind === 'loft')) {
            c[1] -= 0.02;
            c[4] += 0.16;
        }
        top = Math.max(top, c[4]);
        applyCut(w, [...c, a.serial, a.assembly ? FRACTURE : 2]);
    }
    damageLadders(g, first);
    if (mass > (voxel ? 0.00006 : 0.03)) {
        const duration = Math.sqrt(top / 5.6);
        const f = { id: -1, team: -1, released: true, x: x / mass, y: top, z: z / mass,
            serial: frame.serial, n: course?.n ?? 0, side: course?.side ?? (x > mass * frame.x ? 1 : -1),
            fragment: mass, pitch: voxel ? (mass < 0.52 ? 0.125 : mass < 4 ? 0.25 : 0.5) : 0, land: g.time + duration };
        startFall(g, f, loose.map(p => p.b));
        event(g, mass > 0.03 ? 'collapse' : 'spall', f, '', { n: f.n, side: f.side, duration, pitch: f.pitch, panes: [],
            masonry: { first, end: w.cuts.length } });
        w.falling.push(f);
    }
    return true;
}

function deposit(g, f) {
    // Debris caught by an intermediate floor cannot produce cover in the
    // room underneath. Use actual ground impacts, including horizontal drift.
    const patches = new Map();
    let bottom = f.y;
    for (const b of f.blocks) {
        const y = b.floor - b.h / 2;
        bottom = Math.min(bottom, y);
        if (y > 0.01) continue;
        const x = b.x + b.vx * b.impact, z = b.z + b.vz * b.impact;
        const key = Math.floor(x / 2.4) + '/' + Math.floor(z / 2.4);
        const p = patches.get(key) || { x: 0, z: 0, mass: 0 };
        const mass = b.w * b.h * b.d;
        p.x += x * mass;
        p.z += z * mass;
        p.mass += mass;
        patches.set(key, p);
    }
    for (const p of [...patches.values()].sort((a, b) => b.mass - a.mass).slice(0, 4)) {
        const r = Math.min(0.94, Math.cbrt(p.mass) * 0.45);
        const x = p.x / p.mass, z = p.z / p.mass;
        if (r > 0.28 && vacant(g, x, z, r, r, r))
            applyCut(g.world, [x - r, 0, z - r, x + r, r, z + r, f.serial, RUBBLE]);
    }
    if (f.fragment > 0.03) event(g, 'settle', f, '', { y: bottom + 0.1 });
}

function checkExits(g, frame) {
    const w = g.world;
    for (const l of frame.access) {
        if (l.gaps) continue;
        const x = l.exitX ?? l.x - (l.deck ? 0.91 : 1.29);
        const levels = l.levels.filter(y => floorAt(w, x, l.z, y) >= y - 0.1);
        if (levels.length === l.levels.length) continue;
        if (levels.length) l.levels = levels;
        else {
            removeLadder(g, l);
            continue;
        }
        for (const a of g.actors) {
            if (a.perch?.lift === l && !levels.includes(a.perch.y)) a.perch = null;
            if (a.rungs !== l && a.crossing?.ladder !== l) continue;
            a.rungs = a.way = a.crossing = null;
            a.climbing = false;
            a.apex = a.y;
            a.vy = 0;
        }
    }
}

export function structureTick(g) {
    const w = g.world;
    let changed = false;
    // Do this before consuming the edit log so the same tick updates
    // support, access, routing and the visual replay for the lower storey.
    for (const f of w.falling) {
        while (f.impacts?.length && f.started + f.impacts.at(-1).time <= g.time) {
            const hit = f.impacts.pop(), frame = w.frames[hit.a.member];
            if (frame && !frame.gone && !frame.failing && releaseSections(g, frame, punchedFloor(hit)))
                changed = true;
        }
    }
    if (w.checkedCuts < w.cuts.length) {
        const begin = w.checkedCuts;
        const touched = new Map(), frames = new Set();
        for (; w.checkedCuts < w.cuts.length; w.checkedCuts++) {
            const c = w.cuts[w.checkedCuts], a = w.walls[c[6]];
            if (c[7] === PAVING) {
                for (const d of w.decks) if (d.supports.some(p =>
                    c[0] < p.x1 && c[3] > p.x0 && c[2] < p.z1 && c[5] > p.z0)) frames.add(w.frames[d.frame]);
            }
            if (c[7] === TREE || c[7] === LADDER) changed = true;
            if (c[7] > 2 && c[7] !== FALL) continue;
            if (a?.member !== undefined && (c[7] === 2 || c[7] === FALL || a.frame !== undefined ||
                w.frames[a.member].kind === 'bridge'))
                frames.add(w.frames[a.member]);
            if (c[7] === FALL || a?.bearing === undefined || a.failed || a.gone) continue;
            if (!touched.has(a)) touched.set(a, new Set());
            touched.get(a).add((c[1] + c[4]) / 2);
        }
        for (const frame of frames) {
            failFrame(g, frame);
            if (frame.gone || frame.failing) continue;
            if (shed(g, frame)) {
                changed = true;
                if (frame.kind === 'bridge') failFrame(g, frame);
            }
            checkExits(g, frame);
        }
        w.checkedCuts = w.cuts.length;
        for (const [a, rows] of touched) {
            if (w.frames[a.bearing].failing) continue;
            const gap = unsupported(a, rows);
            if (gap) schedule(g, a, gap);
        }
        wakeVoxels(w, begin);
    }
    if (fractureTick(g, releaseSections)) changed = true;
    for (let i = w.falling.length - 1; i >= 0; i--) {
        const f = w.falling[i];
        if (!f.released && g.time >= f.release) {
            if (f.frame) dropFrame(g, f);
            else release(g, f);
            changed = true;
        }
        if (f.blocks?.length) fallingContacts(g, f);
        if (g.time >= f.land) {
            if (f.timber) logPieces(g, f, vacant);
            else if (f.fragment) deposit(g, f);
            else if (f.frame) settleFrame(g, f);
            else settle(g, f);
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
