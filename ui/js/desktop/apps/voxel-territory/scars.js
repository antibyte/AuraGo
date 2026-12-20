import { bounds } from './erosion.js';

// Width, height, then two irregular edge fragments in face coordinates.
// The fragment positions pick intact neighbours around a 0.125 m cut.
const patterns = [
    [0.092, 0.082, -0.084, 0.023, 0.038, 0.094],
    [0.073, 0.107, 0.014, -0.087, -0.027, -0.119],
    [0.109, 0.064, 0.086, 0.014, -0.094, -0.021],
    [0.087, 0.093, 0.086, 0.053, 0.051, 0.099],
    [0.072, 0.076, -0.088, 0.03, 0.017, -0.081],
    [0.103, 0.096, 0.015, 0.089, -0.098, -0.046],
];

function contains(b, p, u, v) {
    return p[u] >= b[u] && p[u] <= b[u + 3] && p[v] >= b[v] && p[v] <= b[v + 3];
}

// A changed batch can still contain the original plane. Never project an
// old mark onto newly exposed material behind the missing face.
function supported(patch) {
    const { entry, n, p, u, v } = patch;
    if (!entry) return true;
    if (!entry.group.mesh.parent?.visible) return false;
    const pieces = entry.group.changed.get(entry);
    if (patch.pieces === pieces) return true;
    const next = pieces?.find(b => b[n] === patch.b[n] && contains(b, p, u, v));
    if (!next) return false;
    patch.b = next;
    patch.pieces = pieces;
    return true;
}

function bind(world, e, solid, moving) {
    let { axis, facing } = e;
    const point = [e.tx, e.ty, e.tz];
    if (moving) {
        const gate = world.gate.leaf;
        point[0] -= gate.x;
        point[2] -= gate.z;
        if (e.surface === 'raisedGate') {
            point[1] -= 4;
            if (world.site.landmark[2] === 'light') {
                [point[0], point[2]] = [-point[2], point[0]];
                if (axis === 2) facing *= -1;
                axis = 2 - axis;
            }
        }
    }
    const u = (axis + 1) % 3, v = (axis + 2) % 3, n = axis + (facing > 0 ? 3 : 0);
    const chip = world.cuts[e.cutIndex];
    const seed = Math.round(point[u] * 127 + point[v] * 269 + point[axis] * 53);
    const hash = Math.imul(seed ^ (seed >>> 13), 0x45d9f3b) >>> 0;
    const [w, h, x, y, i, j] = patterns[(hash >>> 5) % patterns.length];
    const flip = hash & 1 ? 1 : -1;
    const wood = ['crate', 'prop', 'landing', 'tree'].includes(e.surface);
    const metal = moving || ['vehicle', 'trim', 'perimeter'].includes(e.surface);
    const edge = wood ? 0x493122 : metal ? 0x303536 : 0x453d36;
    const owner = solid?.assembly?.owner ?? solid?.serial;
    const patches = [];
    function attach(du, dv, width, height, colour, back = false) {
        const p = point.slice();
        if (chip) {
            for (const k of [u, v]) p[k] = (chip[k] + chip[k + 3]) * 0.5;
            if (back) p[axis] = chip[axis + (facing < 0 ? 3 : 0)];
        }
        p[u] += du * flip;
        p[v] += dv;
        let face;
        if (moving) {
            for (const b of world.gate.slats || []) {
                if (contains(b, p, u, v) && (!face || b[n] * facing > face.b[n] * facing)) face = { b };
            }
        } else if (world.carving) {
            face = world.carving.face(p, axis, facing, owner, chip && back ? 0.002 : 0.17);
        } else if (solid && !chip) {
            const b = bounds(solid);
            if (contains(b, p, u, v)) face = { b };
        }
        if (face) patches.push({ ...face, axis, facing, p, u, v, n, width, height, colour });
    }
    const scale = chip ? 1 : 1 + (e.wear || 0) * 0.5;
    attach(0, 0, w * scale, h * scale, edge, true);
    if (patches.length) {
        attach(0, 0, w * scale * 0.65, h * scale * 0.68, 0x181615, true);
        attach(x, y, 0.039, 0.041, edge);
        attach(i, j, 0.026, 0.033, wood ? 0x362519 : 0x302c28);
    }
    return patches;
}

function draw(mesh, voxel, patch) {
    const { b, n, p, u, v, axis, facing, width, height, colour } = patch;
    const centre = p.slice(), size = [0.006, 0.006, 0.006];
    // Clip every fragment to its remaining support, including narrow slats.
    for (const k of [u, v]) {
        const radius = (k === u ? width : height) / 2;
        const lo = Math.max(b[k], p[k] - radius), hi = Math.min(b[k + 3], p[k] + radius);
        if (hi - lo < 0.002) return;
        centre[k] = (lo + hi) / 2;
        size[k] = hi - lo;
    }
    centre[axis] = b[n] + facing * (colour === 0x181615 ? 0.005 : 0.001);
    voxel(mesh, ...centre, ...size, colour);
}

const limit = 512;
export function impactMarks(world, pool, voxel, history) {
    const fixed = pool(limit * 4);
    fixed.name = 'Surface scars';
    // No mesh references enter history. A quality switch binds replayed
    // events to the new batches after the complete cut log has been applied.
    const cache = new WeakMap();
    let marks = history.marks || [], moving, count = -1, broken, removed, opened, gone;
    return (s, events, reset) => {
        let dirty = reset || count !== world.cuts.length || broken !== world.broken || removed !== world.broken.length ||
            opened !== world.open || gone !== s?.gateGone;
        if (reset) marks = [];
        else for (const e of events) {
            if (e.type === 'blast' && e.splinters?.length) {
                for (const hit of e.splinters) if (hit.cut === 'chip') marks.push(hit);
                dirty = true;
            }
            if (e.type !== 'shot' || !e.surface || (e.cut && e.cut !== 'chip')) continue;
            marks.push(e);
            dirty = true;
        }
        if (!dirty) return;
        count = world.cuts.length;
        broken = world.broken;
        removed = world.broken.length;
        opened = world.open;
        gone = s?.gateGone;
        let repaint = reset || !history.marks || marks !== history.marks;
        marks = marks.filter(e => {
            const solid = world.walls[e.part] ?? world.fragile[e.cover];
            const leaf = e.surface === 'gate' || e.surface === 'raisedGate';
            if (solid?.gone || solid?.parent?.gone || solid?.solids?.length === 0 ||
                world.fragile[e.cover]?.gone || (leaf && (gone || world.gate.frame.gone || (world.pass && opened)))) {
                repaint = true;
                return false;
            }
            let patches = cache.get(e);
            if (!patches) {
                patches = bind(world, e, solid, leaf);
                cache.set(e, patches);
                repaint = true;
            } else {
                for (let i = patches.length - 1; i >= 0; i--) {
                    const patch = patches[i], previous = patch.b;
                    if (!supported(patch)) {
                        repaint = true;
                        if (!i) return false;
                        patches.splice(i, 1);
                    } else if (previous !== patch.b) repaint = true;
                }
            }
            if (!patches.length) return false;
            if (leaf && !moving) {
                moving = pool(limit * 4);
                moving.name = 'Gate scars';
                world.gate.node.add(moving);
            }
            return true;
        });
        if (marks.length > limit) {
            let excess = marks.length - limit;
            marks = marks.filter(e => {
                if (!excess || history.inView?.(e.tx, e.ty, e.tz, 0.22)) return true;
                excess--;
                return false;
            });
            // If all slots are on screen, omit the newest mark.
            marks.length = limit;
            repaint = true;
        }
        history.marks = marks;
        if (!repaint) return;
        fixed.count = 0;
        if (moving) moving.count = 0;
        for (const e of marks) {
            const mesh = e.surface === 'gate' || e.surface === 'raisedGate' ? moving : fixed;
            for (const patch of cache.get(e)) draw(mesh, voxel, patch);
        }
        for (const mesh of moving ? [fixed, moving] : [fixed]) {
            mesh.instanceMatrix.needsUpdate = true;
            if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        }
    };
}
