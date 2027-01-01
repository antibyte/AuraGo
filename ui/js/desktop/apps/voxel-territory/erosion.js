import { retireFrame } from './stability.js';
import { clamp } from './maps.js';
import { damagedFront } from './ruins.js';

// Fit complete storeys between the balcony slab and the eaves. Frame, shutters,
// lintel and sill share one opening even on the shorter, irregular town blocks.
export function windowRows(height) {
    const rows = [{ y: 1.84, half: 0.85 }];
    const base = 3.39,
        room = height - 0.32 - base;
    const count = Math.floor(room / 2.1);
    for (let i = 0; i < count; i++) {
        rows.push({ y: base + ((i + 0.5) * room) / count, half: Math.min(0.85, room / (2 * count) - 0.48) });
    }
    return rows;
}

// [minX,minY,minZ,maxX,maxY,maxZ] is shared by the ray solver and the mesh cutter.
// Split only intersected boxes. Each slice has a real back and four return faces.
export function overlaps(a, b) {
    return a[0] < b[3] && a[3] > b[0] && a[1] < b[4] && a[4] > b[1] && a[2] < b[5] && a[5] > b[2];
}
export function subtract(pieces, hole) {
    let next;
    for (let p = 0; p < pieces.length; p++) {
        const piece = pieces[p];
        if (piece[2] >= hole[5] || piece[5] <= hole[2] || piece[4] <= hole[1] ||
            piece[0] >= hole[3] || piece[3] <= hole[0] || piece[1] >= hole[4]) {
            if (next) next.push(piece);
            continue;
        }
        next ??= pieces.slice(0, p);
        const core = piece.slice();
        for (const i of [1, 0, 2]) {
            if (core[i] < hole[i] - 0.00001) {
                const edge = core.slice();
                edge[i + 3] = core[i] = hole[i];
                next.push(edge);
            }
            if (core[i + 3] > hole[i + 3] + 0.00001) {
                const edge = core.slice();
                edge[i] = core[i + 3] = hole[i + 3];
                next.push(edge);
            }
        }
    }
    return next ?? pieces;
}
export const bounds = (a) => [a.x0, a.y, a.z0, a.x1, a.y + a.h, a.z1];
// Remove planks and hanging fittings only with the slab face that carries them.
export function visibleCut(w, cut) {
    if (!w || cut[7] !== 2) return cut;
    const a = w.walls[cut[6]];
    if (a?.kind !== 'landing' && !(a?.kind === 'loft' && !a.assembly && a.y < 4)) return cut;
    const surface = cut.slice();
    if (cut[1] <= a.y + 1e-5) surface[1] = Math.min(cut[1], a.y - (a.kind === 'loft' ? 0.78 : 0.51));
    if (a.kind === 'landing' && cut[4] >= a.y + a.h - 1e-5) surface[4] = Math.max(cut[4], a.y + a.h + 0.02);
    return surface;
}

export const FRAME = 9, TREE = 10, DECOR = 11, CROWN = 12, HILL = 13;
export const FALL = 4, RUBBLE = 5, PAVING = 6, LADDER = 7, FRACTURE = 8;
const brick = new Set(['pillar', 'support', 'rail', 'trim', 'wall', 'arch', 'sill', 'upperWall', 'lowerWall', 'panel', 'plank', 'furniture', 'rubble']);
const structure = new Set(['wall', 'arch', 'sill', 'upperWall', 'lowerWall', 'furniture', 'landing', 'loft', 'roof', 'rail', 'pillar']);
const chip = new Set([
    ...brick,
    'crate',
    'prop',
    'vehicle',
    'pillar',
    'rail',
    'base',
    'landing',
    'roof',
    'loft',
    'spire',
    'stairs',
    'hill',
    'support',
]);
const key = (x, y, z) => Math.floor(x * 2) + Math.floor(z * 2) * 512 + Math.floor(y * 2) * 262144;

function indexHole(a, c) {
    // Slopes are sliced in horizontal strips across X. Index just the Z rows
    // and let solidEntry check the exact bounds and rewind time as usual.
    const cells = (a.holes ??= new Map());
    const row = a.kind === 'hill';
    const x0 = row ? 0 : Math.floor(2 * Math.max(c[0], a.x0)), x1 = row ? 0 : 2 * Math.min(c[3], a.x1);
    const y0 = row ? 0 : Math.floor(2 * Math.max(c[1], a.y)), y1 = row ? 0 : 2 * Math.min(c[4], a.y + a.h);
    const z0 = Math.floor(2 * Math.max(c[2], a.z0)), z1 = 2 * Math.min(c[5], a.z1);
    for (let i = x0; i <= x1; i++)
        for (let j = y0; j <= y1; j++)
            for (let k = z0; k <= z1; k++) {
                const id = i + 512 * k + 262144 * j;
                const entries = cells.get(id);
                if (entries) entries.push(c);
                else cells.set(id, [c]);
            }
}

// Walk across adjacent missing cells until the ray re-enters solid matter.
export function solidEntry(a, lo, hi, x, y, z, dx, dy, dz, impact, at = Infinity) {
    while (lo <= hi) {
        const t = lo + 1e-6,
            px = x + t * dx,
            py = y + t * dy,
            pz = z + t * dz;
        const holes = a.holes.get(a.kind === 'hill' ? key(0, 0, pz) : key(px, py, pz));
        if (!holes) break;
        let far = lo,
            axis = 0;
        for (const c of holes) {
            if (c.openedAt > at) continue;
            if (px < c[0] || px >= c[3] || py < c[1] || py >= c[4] || pz < c[2] || pz >= c[5]) continue;
            const tx = dx ? (c[dx > 0 ? 3 : 0] - x) / dx : Infinity;
            const ty = dy ? (c[dy > 0 ? 4 : 1] - y) / dy : Infinity;
            const tz = dz ? (c[dz > 0 ? 5 : 2] - z) / dz : Infinity;
            const end = Math.min(tx, ty, tz);
            if (end > far) {
                far = end;
                axis = tx === end ? 0 : ty === end ? 1 : 2;
            }
        }
        if (far <= lo) break;
        if (impact) impact.innerAxis = axis;
        if (far >= hi - 1e-7) return Infinity;
        lo = far;
    }
    return lo;
}

// The street skin has the same extent as the paving mesh. Ordinary
// impacts remove at most two courses. Air strikes cut a stepped bowl.
function pavement() {
    return {
        x0: -61, x1: 61, z0: -40, z1: 40, y: -1.8, h: 1.8, serial: -1,
        lining: { axis: 1, sign: 1, depth: 0.25, trim: 0.2 },
    };
}

export function streetHeight(w, x, z) {
    const courses = w.paving?.holes.get(key(x, -0.01, z));
    let y = 0;
    if (courses) for (const c of courses)
        if (x >= c[0] && x < c[3] && z >= c[2] && z < c[5]) y = Math.min(y, c[1]);
    return y;
}

// A narrow cut between two sample points can still undercut a rack.
// Query all half-metre cells touched by its base, then the actual cut edges.
export function intactPaving(w, x, z, rx, rz) {
    if (!w.paving) return true;
    for (let i = Math.floor((x - rx) * 2); i <= (x + rx) * 2; i++)
        for (let j = Math.floor((z - rz) * 2); j <= (z + rz) * 2; j++) {
            const cuts = w.paving.holes.get(key(i / 2, -0.01, j / 2));
            if (cuts) for (const c of cuts)
                if (c[0] < x + rx && c[3] > x - rx && c[2] < z + rz && c[5] > z - rz) return false;
        }
    return true;
}

// A landed solid can straddle two steps. Keep it as long as it touches
// the rim, but never let the old street plane serve as a hidden footing.
export function rubbleSeat(w, x, z, rx, rz) {
    if (!w.paving) return 0;
    let y = streetHeight(w, x, z);
    if (y === 0) return 0;
    for (const i of [-1, 1]) for (const j of [-1, 1])
        y = Math.max(y, streetHeight(w, x + i * rx * 0.92, z + j * rz * 0.92));
    return y;
}

export function intersectsPart(a, c) {
    return a.x0 < c[3] && a.x1 > c[0] && a.z0 < c[5] && a.z1 > c[2] && a.y < c[4] && a.y + a.h > c[1];
}

// All strips and window reveals of one facade share a broad phase. Preserve
// wall order, including neighbours, so mass and replay stay deterministic.
export function fallParts(w, cuts, start, end) {
    if (start >= end) return [];
    const box = cuts[start].slice(0, 6);
    for (let i = start + 1; i < end; i++) {
        const c = cuts[i];
        for (let d = 0; d < 3; d++) {
            box[d] = Math.min(box[d], c[d]);
            box[d + 3] = Math.max(box[d + 3], c[d + 3]);
        }
    }
    return w.walls.filter(a => !a.gone && intersectsPart(a, box) && structure.has(a.kind));
}

// Windows may cross the seam between wall volumes. Index the append-only
// wall list once per world rather than scanning the town for each pane.
function blockParts(w, block) {
    const index = w.windowParts ??= { byBlock: new Map(), next: 0 };
    while (index.next < w.walls.length) {
        const part = w.walls[index.next++];
        if (part.block === undefined) continue;
        if (!index.byBlock.has(part.block)) index.byBlock.set(part.block, []);
        index.byBlock.get(part.block).push(part);
    }
    return index.byBlock.get(block);
}

// The compact edit log belongs to this match and leg. The worker transfers
// only its new tail. A rebuilt view can replay the full sequence locally.
export function applyCut(w, c, released, candidates) {
    // Extra array properties never enter the compact cut protocol.
    if (w.serverTick != null) c.openedAt = w.serverTick;
    if (c[7] === TREE) {
        const a = w.walls[c[6]];
        a.fall = c[8];
        a.gone = true;
        a.solids = [];
    } else if (c[7] === CROWN) {
        w.walls[c[6]].settled = true;
    } else if (c[7] === HILL) {
        const a = w.walls[c[6]];
        // Physics uses overlapping columns from grade. The mesh contains
        // just the top course. Remove the hidden column with a lost tread
        // so the lower, independently destructible steps become exposed.
        const hole = c.slice(0, 6);
        if (w.serverTick != null) hole.openedAt = w.serverTick;
        if (hole[1] <= a.h - (a.course ?? 0.235)) hole[1] = 0;
        // One snow layer can extend over most of the pass. Track only the
        // area cut since the last navigation update, independent of ray history.
        const patch = a.routeDamage ??= { x0: a.x1, x1: a.x0, z0: a.z1, z1: a.z0 };
        patch.x0 = Math.min(patch.x0, hole[0]);
        patch.x1 = Math.max(patch.x1, hole[3]);
        patch.z0 = Math.min(patch.z0, hole[2]);
        patch.z1 = Math.max(patch.z1, hole[5]);
        indexHole(a, hole);
        a.solids = subtract(a.solids || [bounds(a)], hole);
    } else if (c[7] === FRAME) {
        retireFrame(w, w.frames[w.walls[c[6]].frame]);
    } else if (c[7] === FRACTURE) {
        // A rendered prop can span several boxes with air between them.
        for (const id of w.walls[c[6]].assembly.sections) {
            const part = w.walls[id];
            if (!intersectsPart(part, c)) continue;
            indexHole(part, c);
            part.solids = subtract(part.solids || [bounds(part)], c);
        }
    } else if (c[7] === PAVING) {
        // A held trigger can hit the same crater hundreds of times. Skip
        // strips entirely inside a previous cut before growing the replay log.
        const existing = w.paving?.holes.get(key(c[0], -0.01, c[2]));
        if (existing?.some(b => b[0] <= c[0] && b[1] <= c[1] && b[2] <= c[2] &&
            b[3] >= c[3] && b[4] >= c[4] && b[5] >= c[5])) return;
        indexHole(w.paving ??= pavement(), c);
        for (const a of w.rubble || []) {
            if (a.gone || a.x1 <= c[0] || a.x0 >= c[3] || a.z1 <= c[2] || a.z0 >= c[5] || a.y <= c[1]) continue;
            if (rubbleSeat(w, a.x, a.z, a.w / 2, a.d / 2) >= a.y) continue;
            // Lose the core as the last footing breaks. Its visible pieces
            // enter the same transient debris stream as other detached trim.
            a.gone = true;
            a.solids = [];
        }
        for (const slab of w.tunnel?.slabs || [])
            if (slab.lining.sign < 0 && overlaps(bounds(slab), c)) indexHole(slab, c);
    } else if (c[7] === LADDER) {
        const ladder = w.rungSets.find(l => l.tag === c[6]);
        (ladder.gaps ??= []).push([c[1], c[4]]);
        w.access = w.access.filter(l => l !== ladder);
        if (ladder.deck) w.ladders = w.ladders.filter(l => l !== ladder);
    } else if (c[7] === RUBBLE) {
        // Append in log order so subsequent hits address the same solid after a view rebuild.
        const [x, y, z, right, top, far] = c;
        const px = (x + right) / 2, pz = (z + far) / 2;
        const seat = rubbleSeat(w, px, pz, (right - x) / 2, (far - z) / 2);
        const b = w.box(px, pz, right - x, far - z, top - y, 'rubble', y + seat);
        if (w.serverTick != null) b.bornAt = w.serverTick;
        if (c[8]) b.timber = c[8];
        w.rubble.push(b);
    } else if (c[7] === FALL) {
        const owner = w.frames[c[9]];
        for (const a of owner?.parts || candidates || w.walls) {
            if (a.gone || a.lining || !intersectsPart(a, c) || (!owner && !structure.has(a.kind))) continue;
            const solids = a.solids || [bounds(a)];
            if (a.solids && !solids.some(b => overlaps(b, c))) continue;
            if (released) for (const b of solids) {
                if (!overlaps(b, c)) continue;
                released.push([Math.max(b[0], c[0]), Math.max(b[1], c[1]), Math.max(b[2], c[2]),
                    Math.min(b[3], c[3]), Math.min(b[4], c[4]), Math.min(b[5], c[5])]);
            }
            indexHole(a, c);
            a.solids = subtract(solids, c);
        }
    } else if (c[7] !== DECOR) {
        const a = w.walls[c[6]];
        if (c[7] === 1 && a?.block !== undefined) {
            for (const part of blockParts(w, a.block)) {
                if (intersectsPart(part, c)) indexHole(part, c);
            }
        } else if (a) {
            indexHole(a, c);
            if ((c[7] === 2 || c[7] === 3 || (c[7] === 0 &&
                (a.member !== undefined || a.assembly || a.kind === 'crate' || a.kind === 'rubble'))) && a.lining?.axis !== 1)
                a.solids = subtract(a.solids || [bounds(a)], c);
        }
    }
    if (c[7] === FALL || c[7] === FRAME || c[7] === 2 || c[7] === DECOR) {
        for (const sources of [w.burning, w.openings || []])
            for (let i = sources.length - 1; i >= 0; i--) {
                const { x, y, z } = sources[i];
                if (x >= c[0] && y >= c[1] && z >= c[2] && x <= c[3] && y <= c[4] && z <= c[5])
                    sources.splice(i, 1);
            }
        if (w.lights) for (let i = w.lights.length - 1; i >= 0; i--) {
            const [x, y, z] = w.lights[i];
            if (x >= c[0] && y >= c[1] && z >= c[2] && x <= c[3] && y <= c[4] && z <= c[5])
                w.lights.splice(i, 1);
        }
    }
    w.cuts.push(c);
}

// A billposting bay replaces one complete ground-floor window in both worlds.
export function posterBay(w, i, axis, side) {
    const [x, z, width, depth, h] = w.site.blocks[i];
    const len = axis ? depth : width;
    if (len < 9.5 || side !== ((axis ? x : z) < 0 ? 1 : -1)) return false;
    if (axis && i % 2) return false;
    const fire = damagedFront(w, i, windowRows(h));
    return !(fire && fire.axis === axis && fire.side === side);
}

// The facade builder, direct hits and structural failures must agree on
// which bays have glass, even on a burned facade or a poster wall.
export function windowBay(w, i, axis, side, row, j, damage) {
    const length = w.site.blocks[i][axis ? 3 : 2];
    const count = Math.floor(length / 3.15);
    const u = -length / 2 + ((j + 0.5) * length) / count;
    const hit = damage?.axis === axis && damage.side === side && row.y === damage.y && Math.abs(u - damage.u) < 0.001;
    if (row.y < 3 && Math.abs(u) < 2.35 && !hit) return null;
    const poster = j === 0 && row.y < 3 && posterBay(w, i, axis, side);
    return { u, hit, poster, id: [i, axis ? 0 : 2, side, j, row.y].join('/') };
}

function facadePane(w, a, axis, row, j, damage) {
    const [x, z] = w.site.blocks[a.block];
    const normal = axis ? Math.sign(a.z - z) : Math.sign(a.x - x);
    const bay = windowBay(w, a.block, axis ? 0 : 1, normal, row, j, damage);
    if (!bay || bay.poster || bay.hit) return null;
    const mid = (axis ? x : z) + bay.u;
    const c = bounds(a), across = 2 - axis;
    c[axis] -= 0.27;
    c[axis + 3] += 0.27;
    c[1] = row.y - row.half + 0.11;
    c[4] = row.y + row.half - 0.11;
    c[across] = mid - 0.58;
    c[across + 3] = mid + 0.58;
    return { bounds: c, id: bay.id, mid, normal };
}

// Keep the glass solid for impacts and contact. Only vision can travel
// through an intact light, and both faces must lie inside the same opening.
// Include bays spanning the seam between a wall section and an arch.
export function indexWindows(w, wall) {
    const [, , width, depth, h] = w.site.blocks[wall.block];
    const axis = wall.w < wall.d ? 0 : 2;
    const rows = windowRows(h), damage = damagedFront(w, wall.block, rows);
    const count = Math.floor((axis ? width : depth) / 3.15);
    const low = axis ? wall.x0 : wall.z0, high = axis ? wall.x1 : wall.z1;
    for (const row of rows) {
        if (row.y + row.half <= wall.y) continue;
        for (let j = 0; j < count; j++) {
            const pane = facadePane(w, wall, axis, row, j, damage);
            if (!pane || pane.mid + 0.565 <= low || pane.mid - 0.565 >= high) continue;
            // The same layout drives the two-sided paper and both teams'
            // sight lines. Leave the transom clear on most pasted windows.
            const seed = wall.block * 37 + w.index * 31 + (axis ? 13 : 0) + j * 7 + (pane.normal > 0 ? 17 : 0);
            const paper = row.y < 3 && seed % 5 === 0 ? { id: seed % 4, full: seed % 3 === 0 } : null;
            const opening = { mid: pane.mid, y: row.y, half: row.half - 0.125, paper };
            (wall.windows ??= []).push(opening);
            (w.facadeGlass ??= new Map()).set(pane.id, { ...pane, ...opening, axis, wall });
        }
    }
}

export function throughWindow(a, lo, hi, x, y, z, dx, dy, dz) {
    const u = a.w < a.d ? z : x, du = a.w < a.d ? dz : dx;
    for (const pane of a.windows) {
        const x0 = u + lo * du - pane.mid, x1 = u + hi * du - pane.mid;
        const y0 = y + lo * dy - pane.y, y1 = y + hi * dy - pane.y;
        if (Math.max(Math.abs(x0), Math.abs(x1)) > 0.565 || Math.max(Math.abs(y0), Math.abs(y1)) > pane.half) continue;
        const bar = pane.half * 0.26;
        if (pane.paper && (pane.paper.full || Math.min(y0, y1) < bar)) continue;
        if ((Math.min(x0, x1) > 0.0375 || Math.max(x0, x1) < -0.0375) &&
            (Math.min(y0, y1) > bar + 0.0425 || Math.max(y0, y1) < bar - 0.0425)) return true;
    }
    return false;
}

// A pressure front reaches both faces of a building. Index each opening
// once even when the frame crosses two wall sections. Keep the same keys
// as bullets and structural failures so the glass can only break once.
export function burstGlass(w, p, time) {
    const panes = [];
    function open(id, a, c, axis, facing) {
        if (a.gone || w.glass.get(id) >= 2) return;
        const tx = (c[0] + c[3]) / 2, ty = (c[1] + c[4]) / 2, tz = (c[2] + c[5]) / 2;
        if ((tx - p.x) ** 2 + (ty - p.y) ** 2 + (tz - p.z) ** 2 > 100 ** 2) return;
        w.glass.set(id, 2);
        applyCut(w, [...c, a.serial, 1]);
        panes.push({ tx, ty, tz, axis, facing, time, cut: 'shattered' });
    }
    for (const [id, pane] of w.facadeGlass || [])
        open(id, pane.wall, pane.bounds, pane.axis, pane.normal);
    if (w.cathedral) for (const a of w.walls) {
        if (!a.panes) continue;
        for (const b of a.panes) {
            const axis = b.axis ? 0 : 2, u = 2 - axis;
            const mid = b.axis ? b.z : b.x, c = bounds(a);
            c[u] = mid - b.w / 2;
            c[u + 3] = mid + b.w / 2;
            c[1] = b.y - b.h / 2;
            c[4] = b.y + b.h / 2;
            c[axis] -= 0.12;
            c[axis + 3] += 0.12;
            open('glass/' + b.x + '/' + b.z, a, c, axis, 1);
        }
    }
    return panes;
}

function glassAt(w, a, p) {
    if (a.panes) {
        // Break a single leaded panel at a time, keeping the surrounding stone.
        for (const pane of a.panes) {
            const axis = pane.axis ? 0 : 2;
            const across = 2 - axis;
            const u = pane.axis ? pane.z : pane.x;
            const fx = (p[across] - u) / pane.w + 0.5;
            const fy = (p[1] - pane.y) / pane.h + 0.5;
            const edge = Math.abs(fx - 0.5);
            if (edge >= 0.5 || fy <= 0 || fy >= 1) continue;
            if (pane.id === 0 ? Math.hypot(edge, fy - 0.5) > 0.47 : fy > 0.99 - 0.26 * (2 * edge) ** 2) continue;
            const cols = pane.id === 0 ? 6 : 3;
            const i = Math.floor(fx * cols),
                j = Math.floor(fy * 6);
            const id = [a.serial, u, i, j].join('/');
            const count = w.glass.get(id) || 0;
            w.glass.set(id, count + 1);
            const c = bounds(a);
            c[axis] -= 0.12;
            c[axis + 3] += 0.12;
            c[across] = u + (i / cols - 0.5) * pane.w;
            c[across + 3] = c[across] + pane.w / cols;
            c[1] = pane.y + (j / 6 - 0.5) * pane.h;
            c[4] = c[1] + pane.h / 6;
            return { bounds: c, shatter: count > 0, axis, normal: Math.sign(p[axis] - (axis ? a.z : a.x)) };
        }
        return null;
    }
    if (a.block === undefined) return null;
    const [x, z, width, depth, h] = w.site.blocks[a.block];
    const axis = a.w < a.d ? 0 : 2,
        across = 2 - axis;
    const len = axis ? width : depth;
    const center = axis ? x : z;
    const n = Math.floor(len / 3.15);
    const j = Math.floor(((p[across] - center) / len + 0.5) * n);
    const rows = windowRows(h);
    const row = rows.find((r) => Math.abs(p[1] - r.y) <= r.half - 0.12);
    if (!row || j < 0 || j >= n) return null;
    const pane = facadePane(w, a, axis, row, j, damagedFront(w, a.block, rows));
    if (!pane || Math.abs(p[across] - pane.mid) > 0.573) return null;
    const count = w.glass.get(pane.id) || 0;
    if (count >= 2) return null;
    w.glass.set(pane.id, count + 1);
    return { bounds: pane.bounds, shatter: count > 0, axis, normal: pane.normal };
}

// Test the actual stepped opening, including glancing hits at a pane's edge.
// Only the wall strips participate, never the pane cuts appended by this loop.
function shatterPanes(w, a, axis, first) {
    const end = w.cuts.length;
    const [, , width, depth, h] = w.site.blocks[a.block];
    const count = Math.floor((axis ? width : depth) / 3.15);
    const rows = windowRows(h), damage = damagedFront(w, a.block, rows);
    for (const row of rows) {
        for (let j = 0; j < count; j++) {
            const pane = facadePane(w, a, axis, row, j, damage);
            if (!pane || w.glass.get(pane.id) >= 2) continue;
            const c = pane.bounds;
            for (let k = first; k < end; k++) {
                if (!overlaps(c, w.cuts[k])) continue;
                // There is no masonry behind a pane. A glass cut opens
                // rays through it without widening the walkable breach.
                w.glass.set(pane.id, 2);
                applyCut(w, [...c, a.serial, 1]);
                break;
            }
        }
    }
}

const voxel = 0.125;
export function chipAt(w, a, contact, axis, facing) {
    if (a && !a.lining && !chip.has(a.kind)) return;
    const p = [contact.tx, contact.ty, contact.tz];
    if (!a && Math.abs(p[1]) > 0.001) return;
    const pane = a && glassAt(w, a, p);
    if (pane?.shatter) {
        applyCut(w, [...pane.bounds, a.serial, 1]);
        return 'shattered';
    }
    // Align the depth to the struck face, even on a wall off the world grid.
    const c = p.map((v) => Math.floor((v + 0.000001) / voxel) * voxel);
    c.push(c[0] + voxel, c[1] + voxel, c[2] + voxel);
    c[axis] = p[axis] - (facing > 0 ? voxel : 0.001);
    c[axis + 3] = p[axis] + (facing > 0 ? 0.001 : voxel);
    const side = axis + (facing > 0 ? 3 : 0);
    // Include the outward render skin without consuming another solid cell.
    if (!a || Math.abs(p[axis] - bounds(a)[side]) < 0.003) c[side] += facing * (a?.block !== undefined ? 0.32 : 0.12);
    const back = axis + (facing < 0 ? 3 : 0);
    if (a?.lining) {
        const { axis: n, sign, depth, trim } = a.lining;
        const b = bounds(a);
        // The underside of the street and its paving share a solid core.
        const street = n === 1 && sign < 0 && p[1] > -0.3;
        const normal = street ? 1 : sign;
        const face = b[n + (normal > 0 ? 3 : 0)];
        const stop = face - normal * (street ? voxel : depth);
        if (normal > 0) c[n] = Math.max(c[n], stop);
        else c[n + 3] = Math.min(c[n + 3], stop);
        if (c[n + 3] - c[n] <= 0.0011) return;
        if (axis === n && facing === normal && Math.abs(p[n] - face) < 0.003 && !street)
            c[side] = face + normal * trim;
        for (let i = 0; i < 3; i++) {
            if (i === n) continue;
            c[i] = Math.max(c[i], b[i]);
            c[i + 3] = Math.min(c[i + 3], b[i + 3]);
            if (c[i + 3] <= c[i]) return;
        }
    } else if (a && (c[back] - bounds(a)[back]) * facing <= 0) c[back] -= facing * 0.22;
    const change = [...c, a?.serial ?? -1, 0];
    if (pane) change.push(pane.bounds);
    applyCut(w, change);
    return pane ? 'cracked' : 'chip';
}

// Step inwards in shallow courses. Every course has a smaller footprint,
// leaving exposed returns in the stone and a continuous load-bearing back.
function airCrater(w, p) {
    // Continuous cut columns, including the surface, allow collision and
    // ray queries to use the same sparse index even in overlapping bowls.
    const depth = w.tunnel ? 0.625 : 1.5;
    const x = Math.round(p.x * 4) / 4, z = Math.round(p.z * 4) / 4;
    for (let layer = 1; layer <= depth * 4 + 0.5; layer++) {
        const r = 3.75 - (layer - 1) * 0.52, bottom = -Math.min(depth, layer * 0.25);
        for (let j = -Math.floor(r * 2); j <= Math.floor(r * 2); j++) {
            const span = Math.ceil(Math.sqrt(r ** 2 - (j * 0.5) ** 2) * 4) / 4;
            if (!span) continue;
            applyCut(w, [x - span, bottom, z + j * 0.5 - 0.25, x + span, 0.2, z + j * 0.5 + 0.25, -1, PAVING]);
        }
    }
}

function crater(w, a, centre, radius, kind = 2) {
    const { axis, sign, depth, trim } = a.lining;
    const b = bounds(a);
    const face = b[axis + (sign > 0 ? 3 : 0)];
    const distance = (centre[axis] - face) * sign;
    if (distance > radius || distance < -depth) return;
    const u = axis === 0 ? 2 : 0, v = axis === 1 ? 2 : 1;
    const x = centre[u], y = centre[v];
    if (x + radius <= b[u] || x - radius >= b[u + 3] || y + radius <= b[v] || y - radius >= b[v + 3]) return;
    const pitch = 2 * voxel;
    for (let inset = 0; inset < depth; inset += voxel) {
        const reach = (radius - inset * 1.65) ** 2 - Math.max(0, distance + inset) ** 2;
        if (reach <= 0) break;
        const first = Math.floor(Math.max(y - radius, b[v]) / pitch);
        const end = Math.min(y + radius, b[v + 3]);
        let strip = null;
        for (let j = first; j * pitch < end; j++) {
            const r2 = reach - ((j + 0.5) * pitch - y) ** 2;
            if (r2 <= 0) continue;
            const span = Math.sqrt(r2);
            const c = b.slice();
            c[u] = Math.max(b[u], Math.floor((x - span) / voxel) * voxel);
            c[u + 3] = Math.min(b[u + 3], Math.ceil((x + span) / voxel) * voxel);
            if (c[u] >= c[u + 3]) continue;
            c[v] = Math.max(b[v], j * pitch);
            c[v + 3] = Math.min(b[v + 3], (j + 1) * pitch);
            // Merge identical neighbouring rows before indexing or sending
            // them to the renderer. Most wall segments span several rows.
            if (strip && strip[u] === c[u] && strip[u + 3] === c[u + 3] && strip[v + 3] === c[v]) {
                strip[v + 3] = c[v + 3];
                continue;
            }
            if (strip) applyCut(w, strip);
            c[axis + (sign > 0 ? 3 : 0)] = face + sign * (inset ? -inset : trim);
            c[axis + (sign < 0 ? 3 : 0)] = face - sign * Math.min(depth, inset + voxel);
            strip = [...c, a.serial, kind];
        }
        if (strip) applyCut(w, strip);
    }
}

// Cut one contour at a time. Merge identical neighbours and skip empty
// rows so a second strike in an existing bowl only logs new damage.
function scoop(w, a, x, z, radius, bottom) {
    const pitch = 0.25, rows = Math.floor(radius / pitch);
    let strip;
    const emit = () => {
        if (a.solids) {
            let i = a.solids.length;
            while (i) {
                const b = a.solids[i - 1];
                if (b[2] < strip[5] && b[5] > strip[2] && b[4] > bottom &&
                    b[0] < strip[3] && b[3] > strip[0]) break;
                i--;
            }
            if (!i) return;
        }
        // The grass cap and wind-blown snow project beyond the solid.
        // Take that overhang with the last row of its own course.
        if (strip[0] <= a.x0) strip[0] = a.x0 - 0.27;
        if (strip[2] <= a.z0) strip[2] = a.z0 - 0.27;
        if (strip[3] >= a.x1) strip[3] = a.x1 + 0.27;
        if (strip[5] >= a.z1) strip[5] = a.z1 + 0.27;
        applyCut(w, strip);
    };
    for (let j = -rows; j <= rows; j++) {
        const near = z + j * pitch - pitch / 2;
        if (near >= a.z1 || near + pitch <= a.z0) continue;
        const span = Math.ceil(Math.sqrt(radius ** 2 - (j * pitch) ** 2) / pitch) * pitch;
        if (!span || x - span >= a.x1 || x + span <= a.x0) continue;
        if (strip && strip[0] === x - span && strip[5] === near) {
            strip[5] += pitch;
            continue;
        }
        if (strip) emit();
        strip = [x - span, bottom, near, x + span, a.h + 0.16, near + pitch, a.serial, HILL];
    }
    if (strip) emit();
}

function hillCrater(w, p, radius) {
    // Sample the remaining ground, including previously stripped turf
    // and the overlapping snow contours at the pass. Allow a side hit.
    let top = 0, crest = 0, grade = 0;
    for (const a of w.slopes) {
        if (p.x < a.x0 - 0.15 || p.x > a.x1 + 0.15 || p.z < a.z0 - 0.15 || p.z > a.z1 + 0.15) continue;
        crest = Math.max(crest, a.h);
        if (a.course < 0.2) grade = Math.max(grade, a.h);
        if (!a.solids) top = Math.max(top, a.h);
        else for (const b of a.solids)
            if (p.x >= b[0] && p.x < b[3] && p.z >= b[2] && p.z < b[5]) top = Math.max(top, b[4]);
    }
    if (!top || Math.abs(top - p.y) > 0.48) return false;
    const first = w.cuts.length;
    const x = Math.round(p.x * 8) / 8, z = Math.round(p.z * 8) / 8;
    const mouth = p.kind === 'support' ? 3.75 : radius + 0.24;
    // Widen a previously excavated lip with every deeper step. Capping
    // that width at the first strike would eventually leave a vertical pit.
    const opened = Math.ceil((crest - top) / 0.235 - 1e-5);
    for (const a of w.slopes) {
        // Keep the tank's graded track shallow enough to bridge on its wheels.
        const road = a.course < 0.2;
        const step = a.course ?? 0.235;
        const level = Math.floor(((road ? Math.max(top, grade) : top) - a.h) / step + 1e-5);
        const r = mouth - Math.max(-1 - opened, level) * 0.55;
        if (r < 0.5 || x + r <= a.x0 || x - r >= a.x1 || z + r <= a.z0 || z - r >= a.z1) continue;
        // Open the centre first. Strip the wider lip down to darker soil
        // or compacted snow, leaving a stair the next footstep can climb.
        if (r >= 1.18 && (!road || level <= 0))
            scoop(w, a, x, z, r - 0.55, a.h - step - 0.04);
        if (!road || level <= 1) scoop(w, a, x, z, r, a.h - step * 0.46);
    }
    return w.cuts.length !== first;
}

// Cut horizontal courses in plan, independently of their longer axis. A
// circular hole in a deck must not erase the entire length of a floorboard.
function punch(w, a, p, radius) {
    const roof = a.kind === 'roof';
    const cap = a.y + a.h;
    const top = roof ? cap + 4.06 : cap;
    const dy = p.y - clamp(p.y, a.y, top);
    const r2 = radius ** 2 - dy ** 2;
    if (r2 <= 0 || p.x + radius <= a.x0 || p.x - radius >= a.x1 ||
        p.z + radius <= a.z0 || p.z - radius >= a.z1) return false;
    const first = w.cuts.length;
    const thick = a.kind === 'base' || a.kind === 'spire';
    const pitch = thick ? 0.48 : 0.24;
    const rows = Math.ceil(radius / pitch);
    const centre = Math.round(p.z / pitch) * pitch;
    const bottom = thick ? Math.max(a.y, Math.floor((p.y - radius) / pitch) * pitch) : a.y - 0.035;
    // The thin boards, flashing and pitched courses all go with the slab.
    for (let y = bottom; y < (thick ? Math.min(cap, p.y + radius) : top); y += thick ? pitch : top - bottom) {
        const rise = thick ? y + pitch / 2 - p.y : dy;
        const high = thick ? Math.min(cap, y + pitch) : top + 0.14;
        for (let j = -rows; j < rows; j++) {
            const z = centre + j * pitch;
            const side = radius ** 2 - rise ** 2 - (z + pitch / 2 - p.z) ** 2;
            if (side <= 0 || z + pitch <= a.z0 || z >= a.z1) continue;
            const extent = Math.ceil(Math.sqrt(side) / pitch) * pitch;
            const c = [Math.max(a.x0, p.x - extent), Math.max(0, y), Math.max(z, a.z0),
                Math.min(a.x1, p.x + extent), high, Math.min(centre + (j + 1) * pitch, a.z1)];
            if (c[3] <= c[0] || c[5] <= c[2] || (a.solids && !a.solids.some(s => overlaps(s, c)))) continue;
            applyCut(w, [...c, a.serial, 2]);
        }
    }
    return w.cuts.length !== first;
}

const slabs = new Set(['landing', 'loft', 'roof', 'stairs', 'base', 'spire']);

// Through-cuts have stepped edges. They extend through the trim on both
// faces, and through each adjoining masonry section touched by the opening.
export const breachRadii = { launcher: 1.88, bomb: 2.17, satchel: 1.67, support: 3.1, grenade: 0.69, mortar: 1.09, fuel: 1.56 };
const reach = Math.max(...Object.values(breachRadii));
// Expand the horizontal bounds once. A blast visits one eight metre cell,
// in the same order as the global wall list, including later rubble.
export function indexBreach(zones, a) {
    if (!brick.has(a.kind) && !slabs.has(a.kind)) return;
    for (let x = Math.floor((a.x0 - reach) / 8); x <= (a.x1 + reach) / 8; x++)
        for (let z = Math.floor((a.z0 - reach) / 8); z <= (a.z1 + reach) / 8; z++) {
            const id = x * 64 + z;
            const walls = zones.get(id);
            if (walls) walls.push(a);
            else zones.set(id, [a]);
        }
}
export function breach(w, p) {
    const radius = breachRadii[p.kind];
    if (!radius) return false;
    if (w.tunnel && p.y < 0 && p.y < streetHeight(w, p.x, p.z) - 0.001) {
        const centre = [p.x, p.y, p.z];
        for (const a of w.walls) if (a.lining) crater(w, a, centre, radius);
        return false;
    }
    // Uncollidable street dressing has no entry in walls. Log a compact
    // blast footprint once and let the view select only tagged decorations.
    if (p.y + radius > 0 && p.y < 13) {
        const seen = w.decorCuts ??= new Set();
        const id = [p.x, p.y, p.z, radius].map(v => Math.round(v * 16)).join('/');
        if (!seen.has(id)) {
            seen.add(id);
            const r = radius * 0.85;
            applyCut(w, [p.x - r, Math.max(0, p.y - r), p.z - r, p.x + r, p.y + r, p.z + r, -1, DECOR]);
        }
    }
    let walk = hillCrater(w, p, radius);
    if (!walk && p.y < 0.55 && (p.kind === 'mortar' || p.kind === 'launcher' || p.kind === 'support')) {
        const footprint = p.kind === 'launcher' ? 1.26 : radius;
        const centre = [p.x, p.y, p.z];
        if (p.kind === 'support') airCrater(w, p);
        else crater(w, pavement(), centre, footprint, PAVING);
    }
    const zone = Math.floor(p.x / 8) * 64 + Math.floor(p.z / 8);
    for (const a of w.breachZones ? w.breachZones.get(zone) ?? [] : w.walls) {
        if (a.gone || a.solids?.length === 0 || p.x + radius < a.x0 || p.x - radius > a.x1 ||
            p.z + radius < a.z0 || p.z - radius > a.z1) continue;
        if (slabs.has(a.kind) || (a.kind === 'trim' && a.d === 2.8)) {
            if (punch(w, a, p, radius)) walk = true;
            continue;
        }
        if (!brick.has(a.kind) || a.kind === 'panel') continue;
        const axis = a.w < a.d ? 0 : 2,
            across = 2 - axis;
        const lateral = axis ? p.x : p.z;
        const plane = axis ? p.z : p.x;
        const b = bounds(a);
        const dist = plane - clamp(plane, b[axis], b[axis + 3]);
        if (
            Math.abs(dist) > radius ||
            lateral + radius <= b[across] ||
            lateral - radius >= b[across + 3] ||
            p.y + radius <= b[1] ||
            p.y - radius >= b[4]
        )
            continue;
        const first = w.cuts.length;
        const pitch = 0.2;
        for (let j = Math.floor((p.y - radius) / pitch); j <= (p.y + radius) / pitch; j++) {
            const low = j * pitch,
                high = (j + 1) * pitch;
            if (high <= b[1] || low >= b[4]) continue;
            const r2 = radius ** 2 - dist ** 2 - (low + 0.1 - p.y) ** 2;
            if (r2 <= 0) continue;
            const span = Math.ceil(Math.sqrt(r2) / pitch) * pitch;
            if (lateral + span <= b[across] || lateral - span >= b[across + 3]) continue;
            const c = b.slice();
            c[axis] -= 0.37;
            c[axis + 3] += 0.37;
            c[1] = Math.max(0, low);
            c[4] = high;
            c[across] = lateral - span;
            c[across + 3] = lateral + span;
            if (a.kind === 'rubble')
                for (let k = 0; k < 3; k++) {
                    c[k] = Math.max(c[k], b[k] - 0.12);
                    c[k + 3] = Math.min(c[k + 3], b[k + 3] + 0.12);
                }
            if (a.solids && !a.solids.some((s) => overlaps(s, c))) continue;
            applyCut(w, [...c, a.serial, 2]);
            if (low < 1.8) walk = true;
        }
        if (a.block !== undefined && w.cuts.length > first) shatterPanes(w, a, axis, first);
    }
    return walk;
}
