import { bearingPads, bearingPressure, deadLoad } from './bearing-load.js';
import { connections } from './physics.js';

// Frames refer only to map-authored solids. Replayed cuts use the same
// support IDs even if other structures have already shed hundreds of pieces.
export function frames(w) {
    w.frames = [];
    function add(kind, x, z, width, depth, height, supports, parts, access = []) {
        const f = { kind, x, z, width, depth, height, supports, parts, access,
            serial: supports[0].serial, index: w.frames.length };
        for (const b of parts) b.member = f.index;
        for (const b of supports) b.frame = f.index;
        w.frames.push(f);
        return f;
    }
    const inside = (b, x, z, width, depth) =>
        Math.abs(b.x - x) <= width / 2 + 0.1 && Math.abs(b.z - z) <= depth / 2 + 0.1;
    const masonry = new Set(['wall', 'arch', 'sill', 'upperWall', 'lowerWall', 'panel', 'rail',
        'landing', 'pillar', 'loft', 'roof', 'furniture']);
    for (const [i, [x, z, width, depth, h]] of w.site.blocks.entries()) {
        const house = w.structures[w.homes.indexOf(i)];
        const church = w.site.cathedral === i ? w.cathedral : null;
        const s = house || church?.tower;
        const parts = w.walls.filter(b => masonry.has(b.kind) && !b.lining && inside(b, x, z, width, depth));
        const supports = parts.filter(b => b.bearing === i && b.y === 0);
        const roof = house ? 15 : church ? church.top + 6 : h + 4.2;
        const frame = add('building', x, z, width, depth, roof, supports, parts,
            s ? [s.lift, s.roof].filter(Boolean) : []);
        frame.block = i;
        if (s) s.frame = frame.index;
    }
    for (const s of w.structures) {
        if (!s.tower || s === w.cathedral?.tower) continue;
        const parts = [...s.parts, ...w.walls.filter(b => b.kind === 'landing' && inside(b, s.x, s.z, s.w, s.d))];
        s.frame = add('tower', s.x, s.z, s.w, s.d, s.levels[0] + 3,
            parts.filter(b => b.kind === 'pillar'), parts, [s.lift]).index;
    }
    for (const d of w.decks) {
        const frame = add('bridge', d.x, d.z, d.length, 2.8, 4.4, d.supports,
            [...d.supports, d.stairs, d.walkway, ...d.rails], [d.lift]);
        d.frame = frame.index;
        frame.deck = d;
    }
    const [x, z, type] = w.site.landmark;
    const base = w.walls.find(b => b.kind === 'base');
    const parts = [base];
    const upper = (u, start, end, size) => parts.push(w.box(x + u, z, size, size, end - start, 'spire', start));
    if (type === 'forge') for (const n of [-1, 0, 1]) upper(n * 2.3, 7, 22.75, 1.37);
    else if (type === 'light') {
        upper(0, 7, 13, 3.64);
        upper(0, 13, 18.75, 2.87);
        upper(0, 18.75, 22.1, 3.64);
    } else if (type === 'dome') {
        upper(0, 7, 12, 6);
        upper(0, 12, 15, 7.8);
        upper(0, 15, 16.7, 4.7);
    } else if (type === 'mill') upper(0, 7, 10.1, 5);
    else if (type === 'pump') upper(0, 7, 14, 6.65);
    else for (const n of [-2, 2]) upper(n, 7, 16, 0.6);
    w.landmark = add('landmark', x, z, 10, 10, 25, [base], parts);
    const { leaf, raised, posts, beam } = w.gate;
    // Both positions of the moving leaf belong to the same gantry. Neither
    // is a support, including when the closed leaf touches the street.
    w.gate.frame = add('gate', leaf.x, leaf.z, 1.5, 10.6, 7.8, posts, [...posts, beam, leaf, raised]);
    w.gate.frame.beam = beam;
    beam.frame = w.gate.frame.index;
}

// Evaluate the weakest continuous cross-section of each support. Measure
// both lost area and how far the remaining reaction force is off centre.
export function stability(f, seated) {
    const pads = f.kind === 'building' || f.kind === 'landmark' ? [] : null;
    let area = 0, initial = 0, x = 0, z = 0, intact = 0;
    for (const b of f.supports) {
        const full = b.w * b.d;
        let weight = full, cx = b.x, cz = b.z, section = b.y;
        if (b.gone || b.solids?.length === 0 || (seated && !seated(b))) weight = 0;
        else if (b.solids) {
            // The section is constant between consecutive horizontal faces.
            const rows = new Set([b.y]);
            for (const s of b.solids) if (s[4] < b.y + b.h - 1e-6) rows.add(s[4]);
            for (const y of rows) {
                let left = 0, mx = 0, mz = 0;
                for (const s of b.solids) {
                    if (s[1] > y || s[4] <= y) continue;
                    const a = (s[3] - s[0]) * (s[5] - s[2]);
                    left += a;
                    mx += (s[0] + s[3]) * a / 2;
                    mz += (s[2] + s[5]) * a / 2;
                }
                if (left >= weight) continue;
                weight = left;
                section = y;
                if (!left) break;
                cx = mx / left;
                cz = mz / left;
            }
        }
        if (weight && pads) {
            if (!b.solids) bearingPads(pads, b.x0, b.z0, b.x1, b.z1);
            else for (const s of b.solids)
                if (s[1] <= section && s[4] > section) bearingPads(pads, s[0], s[2], s[3], s[5]);
        }
        if (weight > full * 0.22) intact++;
        initial += full;
        area += weight;
        x += weight * (cx - f.x);
        z += weight * (cz - f.z);
    }
    const offset = Math.hypot(x / f.width, z / f.depth) / (area || 1);
    const load = pads && deadLoad(f);
    const pressure = load ? bearingPressure(load, pads, initial) : 0;
    // Keep the existing minimum section check. Overturning or excess
    // compression can also fail an otherwise wide but one-sided footing.
    const capacity = Math.min(area / initial / (1 + 1.6 * offset), pressure ? 1.8 / pressure : 1);
    if (load) {
        x -= (load.x - f.x) * area;
        z -= (load.z - f.z) * area;
    }
    const failed = f.kind === 'gate' ? intact < 2 || severedBeam(f.beam) :
        f.kind === 'tower' ? intact < 3 : f.kind === 'bridge' ? intact < 2 || !spansBearings(f.deck) :
        capacity < (f.kind === 'landmark' ? 0.51 : 0.43);
    return { failed, x: -x, z: -z, capacity, pressure };
}

// Neither the ladder nor a handrail can carry a footbridge. Trace the load
// from the grounded last stair through the planks to both upright sockets.
// The stair collider includes air above the slope, so restrict the search
// to the actual high end of the ramp.
function spansBearings({ stairs, walkway, supports }) {
    const pieces = a => a.gone ? [] : a.solids || [[a.x0, a.y, a.z0, a.x1, a.y + a.h, a.z1]];
    function connected(boxes, seed) {
        const reached = new Set(boxes.filter(seed));
        for (const b of reached)
            for (const c of boxes) if (!reached.has(c) && contact(b, c)) reached.add(c);
        return [...reached];
    }
    const foot = connected(pieces(stairs).filter(b => b[3] > stairs.x1 - 0.3),
        b => b[1] < 0.001);
    const span = connected(pieces(walkway), b => foot.some(c => contact(b, c)));
    if (!span.length) return false;
    return supports.every(p => connected(pieces(p), b => b[1] < 0.001)
        .some(b => span.some(c => contact(b, c))));
}

// Check the actual span between the sockets. Small notches are harmless,
// but two disconnected halves cannot hold up the moving leaf.
function severedBeam(beam) {
    if (!beam.solids) return false;
    const boxes = beam.solids;
    const connected = new Set(boxes.filter(b => b[2] <= beam.z0 + 0.5));
    for (const b of connected) {
        if (b[5] >= beam.z1 - 0.5) return false;
        for (const c of boxes) {
            if (connected.has(c)) continue;
            if (contact(b, c)) connected.add(c);
        }
    }
    return true;
}

function contact(b, c, gap = 0.001) {
    const x = Math.min(b[3], c[3]) - Math.max(b[0], c[0]);
    const y = Math.min(b[4], c[4]) - Math.max(b[1], c[1]);
    const z = Math.min(b[5], c[5]) - Math.max(b[2], c[2]);
    return x >= -0.001 && y >= -gap && z >= -0.001 &&
        (x > 0.008) + (y > 0.008) + (z > 0.008) >= 2;
}

// Reconstruct face contacts only for a building changed since the previous
// tick. Corners touching at a single edge cannot transfer a load. An upward
// search keeps a hanging wall fragment from supporting the floor below it.
export function detached(f, backend) {
    const cells = [];
    for (const a of f.parts) {
        if (a.gone || a.kind === 'gate' || a.kind === 'raisedGate') continue;
        const boxes = a.solids || [[a.x0, a.y, a.z0, a.x1, a.y + a.h, a.z1]];
        for (const b of boxes) cells.push({ a, b, fixed: b[1] < 0.001 });
    }
    cells.sort((p, q) => p.b[1] - q.b[1]);
    const result = connections(cells, backend);
    if (result) return result;
    for (const cell of cells) cell.links = [];
    const queue = [];
    for (let i = 0; i < cells.length; i++) {
        const u = cells[i], b = u.b;
        if (u.fixed) queue.push(u);
        for (let j = i + 1; j < cells.length; j++) {
            const v = cells[j], c = v.b;
            if (c[1] > b[4] + 0.02) break;
            if (u.fixed && v.fixed) continue;
            // Room furnishings stand on 18 mm floorboards. They cannot
            // hold up the building or hang from the wall behind them.
            if (v.a.kind === 'furniture') {
                if (Math.abs(b[4] - c[1]) <= 0.02 && contact(b, c, 0.02)) u.links.push(v);
                continue;
            }
            if (u.a.kind === 'furniture' || !contact(b, c)) continue;
            u.links.push(v);
            if (Math.min(b[4], c[4]) - c[1] > 0.008) v.links.push(u);
        }
    }
    for (const u of queue) for (const v of u.links) {
        if (v.fixed) continue;
        v.fixed = true;
        queue.push(v);
    }
    return cells.filter(c => !c.fixed).map(({ a, b, fixed }) => ({ a, b, fixed }));
}

export function retireFrame(w, f) {
    f.gone = true;
    for (const b of f.parts) {
        b.gone = true;
        b.solids = [];
        if (b.id !== undefined && !w.broken.includes(b.id)) w.broken.push(b.id);
    }
    for (const l of f.access) l.gaps = [[0, f.height]];
    w.access = w.access.filter(l => !f.access.includes(l));
    w.ladders = w.ladders.filter(l => !f.access.includes(l));
}
