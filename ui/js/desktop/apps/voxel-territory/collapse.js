import { wakeVoxels, fractureTick, prepareFracture } from './voxel-failure.js';
import { failedCourse, punchedFloor } from './storeys.js';
import { detached, stability } from './stability.js';
import { startFall, fallingContacts, landingPatches, resolvePaths } from './falling-blocks.js';
import { prepareTree } from './fallen-foliage.js';
import { logPieces } from './timber.js';
import { ignite } from './heat.js';
import { applyCut, bounds, fallParts, intersectsPart, FALL, FRAME, FRACTURE, TREE, LADDER, PAVING, RUBBLE,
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

const masonry = new Set(['wall', 'lowerWall', 'upperWall', 'sill', 'arch']);

// Inspect the edit log only on aircraft impacts. Measure to the damaged
// masonry itself, excluding cuts through glazing and the outer render skin.
export function airstrikePressure(g, p) {
    const w = g.world, weak = new Map();
    for (const c of w.cuts) {
        if (c[7] !== 2 && !(c[7] === 0 && !c[8])) continue;
        const a = w.walls[c[6]];
        if (!a || a.failed || a.gone || !a.solids?.length || !masonry.has(a.kind)) continue;
        const frame = w.frames[a.member];
        if (frame?.kind !== 'building' || frame.gone || frame.failing) continue;
        const x0 = Math.max(a.x0, c[0]), x1 = Math.min(a.x1, c[3]);
        const y0 = Math.max(a.y, c[1]), y1 = Math.min(a.y + a.h, c[4]);
        const z0 = Math.max(a.z0, c[2]), z1 = Math.min(a.z1, c[5]);
        if (x1 <= x0 || y1 <= y0 || z1 <= z0) continue;
        const distance = Math.hypot(Math.max(0, x0 - p.x, p.x - x1),
            Math.max(0, y0 - p.y, p.y - y1), Math.max(0, z0 - p.z, p.z - z1));
        if (distance > 30) continue;
        // Prefer a broad breach over a chip. A closer wave takes more of
        // the adjacent wall with it, but never the entire undamaged block.
        const n = a.w < a.d ? 0 : 2, u = 2 - n;
        const low = n ? x0 : z0, high = n ? x1 : z1;
        const span = high - low, strength = 1 - distance / 30;
        const score = span + strength;
        if (weak.has(a) && weak.get(a).score >= score) continue;
        const mid = (low + high) / 2, half = 1.15 + strength + span / 2;
        const center = n ? frame.x : frame.z, extent = (n ? frame.width : frame.depth) / 2;
        const start = Math.max(center - extent, mid - half), end = Math.min(center + extent, mid + half);
        const y = Math.max(a.y, Math.min(y0 - 0.35, a.y + a.h - 1.25));
        if (a.solids.some(b => b[u] < end && b[u + 3] > start && b[4] > y))
            weak.set(a, { n, u, start, end, y, score, delay: distance / 343 });
    }
    // Let lower failures take overlapping upper courses with them.
    for (const [a, gap] of [...weak].sort((a, b) => a[1].y - b[1].y)) schedule(g, a, gap);
}

function schedule(g, a, gap) {
    const w = g.world;
    const block = a.bearing ?? w.frames[a.member].block;
    const [cx, cz, , , h] = w.site.blocks[block];
    const { n, u } = gap;
    const wall = n ? a.z : a.x, side = Math.sign(wall - (n ? cz : cx));
    const house = w.structures[w.homes.indexOf(block)];
    const church = block === w.site.cathedral;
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
    if (hi - lo < 1.35 || gap.y >= roof || (!house && !church && gap.y > h - 1.15)) return;
    const mid = (lo + hi) / 2;
    const x = n ? mid : wall, z = n ? wall : mid;
    // Several courses of one facade can lose support in the same update.
    if (w.falling.some((f) => f.n === n && f.wall === wall && f.lo < hi && f.hi > lo)) return;
    const release = g.time + 0.16 + (gap.delay || 0);
    const height = house ? 12.8 : church ? w.cathedral.eaves : h;
    const duration = Math.sqrt((height + 0.6) / 5.6);
    a.failed = true;
    w.falling.push({ id: -1, team: -1, serial: a.serial, block, n, u, x, z, y: Math.max(0.35, gap.y),
        side, wall, lo, hi, roof, release, duration, land: release + duration });
}

// A torn jamb releases the whole pane, including the part just outside
// the fracture. Cut shutters on the outer skin without widening the hole.
function breakWindows(g, f, cuts) {
    const w = g.world, { n, u, side, wall, serial } = f;
    const i = f.block;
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
        cuts.push(c);
        if (trim) {
            const skin = c.slice();
            skin[n] = wall + (side < 0 ? -0.79 : 0.19);
            skin[n + 3] = wall + (side < 0 ? -0.19 : 0.79);
            skin[u] -= trim;
            skin[u + 3] += trim;
            cuts.push(skin);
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
    const lost = [], cuts = [];
    const panes = breakWindows(g, f, cuts);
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
        cuts.push(c);
        y = c[4];
    }
    const parts = fallParts(w, cuts, 0, cuts.length);
    for (const cut of cuts) applyCut(w, cut, lost, parts);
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
    if (frame.block !== undefined)
        w.falling = w.falling.filter(f => f.released || f.block !== frame.block);
    const n = Math.abs(state.x) > Math.abs(state.z) ? 0 : 2;
    const side = Math.sign(n ? state.z : state.x) || (frame.serial % 2 ? 1 : -1);
    const moment = Math.hypot(state.x, state.z);
    const ux = moment ? state.x / moment : n ? 0 : side;
    const uz = moment ? state.z / moment : n ? side : 0;
    const lean = moment ? Math.min(1, 0.22 + state.capacity * 1.65 + moment / (frame.width * frame.depth)) : 0;
    const release = g.time + 0.18 + Math.min(0.26, state.capacity * 0.5);
    const duration = Math.sqrt((frame.height - 0.3) / 5.6) + 0.12;
    const f = { id: -1, team: -1, serial: frame.serial, x: frame.x, y: 0.15, z: frame.z,
        n, side, ux, uz, lean, frame, release, duration, land: release + duration };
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
        height, width, depth, ux: f.ux, uz: f.uz, lean: f.lean,
        masonry: { first, end: w.cuts.length, raised: kind === 'gate' && w.open } });
}

function settleFrame(g, f) {
    const { kind } = f.frame;
    const w = g.world, first = w.rubble.length;
    // Compact the fallen walls into uneven heaps where the material hit.
    // Leave room around survivors and at interaction and access points.
    for (const p of landingPatches(f.blocks).slice(0, 32)) {
        if (p.mass < 0.12) break;
        const r = Math.min(0.93, Math.cbrt(p.mass) * 0.49);
        const rx = r * (f.n ? 0.91 : 1), rz = r * (f.n ? 1 : 0.91);
        const h = Math.min(1.86, 0.37 + 0.68 * Math.sqrt(p.mass / (1 + p.energy / p.mass)));
        const { x, z } = p;
        if (vacant(g, x, z, rx, rz, h))
            applyCut(w, [x - rx, 0, z - rz, x + rx, h, z + rz, f.serial, RUBBLE]);
    }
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
    let bottom = f.y;
    for (const b of f.blocks) bottom = Math.min(bottom, b.floor - b.h / 2);
    for (const { x, z, mass } of landingPatches(f.blocks, 2.4).slice(0, 4)) {
        const r = Math.min(0.94, Math.cbrt(mass) * 0.45);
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

// The server has 120 Hz movement and 30 Hz damage. Use the intervening
// steps for work that cannot affect a collision until a later damage pass.
export function prepareDamage(w, tick) {
    for (const f of w.falling) {
        if (f.paths) resolvePaths(w, f);
        if (f.timber) prepareTree(w, f);
    }
    if ((tick & 3) !== 3) prepareFracture(w);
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
    if (w.checkedCuts < w.cuts.length || w.chipped?.size) {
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
            if (c[7] === FALL && c[9] === undefined) {
                // Unscoped falls cut every intersected structure, even a
                // neighbouring platform with a different owner.
                for (const f of w.frames) if (!f.gone && !frames.has(f) &&
                    f.parts.some(b => !b.gone && intersectsPart(b, c))) frames.add(f);
            } else if (a?.member !== undefined && c[7] !== 1) {
                const frame = w.frames[a.member];
                // A burst can chip the same plaster every few ticks. Collision,
                // severed spans and voxel damage stay immediate. Merge only the
                // expensive whole-frame rechecks of shallow surface chips.
                if (c[7] === 0 && g.time < frame.nextChipCheck &&
                    (c[0] > a.x0 || c[3] < a.x1) && (c[2] > a.z0 || c[5] < a.z1) &&
                    (c[1] > a.y || c[4] < a.y + a.h)) (w.chipped ??= new Set()).add(frame);
                else frames.add(frame);
            }
            if (c[7] === FALL || a?.bearing === undefined || a.failed || a.gone) continue;
            if (!touched.has(a)) touched.set(a, new Set());
            touched.get(a).add((c[1] + c[4]) / 2);
        }
        if (w.chipped) for (const frame of w.chipped) if (g.time >= frame.nextChipCheck) frames.add(frame);
        for (const frame of frames) {
            w.chipped?.delete(frame);
            frame.nextChipCheck = g.time + 0.15;
            failFrame(g, frame);
            if (frame.gone || frame.failing) continue;
            if (shed(g, frame)) {
                changed = true;
                if (frame.kind === 'bridge') failFrame(g, frame);
            }
            checkExits(g, frame);
        }
        // Leave the secondary cuts from shed() in the journal. A widened
        // slab cut can sever a second support below the original fracture.
        for (const [a, rows] of touched) {
            if (w.frames[a.bearing].failing) continue;
            const gap = unsupported(a, rows);
            if (gap) schedule(g, a, gap);
        }
        if (w.cuts.length > begin) wakeVoxels(w, begin);
    }
    if (fractureTick(g, releaseSections)) changed = true;
    // Keep each facade's collision changes, falling mass and event atomic.
    // Spread simultaneous pressure failures across fixed steps, oldest first.
    const due = w.falling.filter(f => !f.frame && !f.released && g.time >= f.release);
    const ready = due.length > 2 && due.sort((a, b) => a.release - b.release).slice(0, 2);
    for (let i = w.falling.length - 1; i >= 0; i--) {
        const f = w.falling[i];
        if (!f.released && g.time >= f.release) {
            if (f.frame) dropFrame(g, f);
            else {
                if (ready && !ready.includes(f)) continue;
                f.land = g.time + f.duration;
                release(g, f);
            }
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
    rebuild(w, true);
    for (const a of g.actors) {
        a.way = a.recover = null;
        const p = a.perch;
        if (p && floorAt(w, p.x, p.z, p.y) < p.y - 0.15) p.returning = true;
    }
}
