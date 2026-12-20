import { Vector3 } from 'three';

// Older casualties carry newer ones. Never push the supporting skeleton
// back up into its own load. This also fixes the order for simultaneous hits.
const stamp = a => a.fall?.launch?.at ?? a.hit;
const byFall = (a, b) => stamp(a) - stamp(b) || a.id - b.id;
const fallen = a => !a.hp || a.fall?.launch;
const point = new Vector3();

// Reuse a short chain of rounded contacts per body. A loose weapon or a
// raised hand must not hold up the next soldier. All dimensions are metres.
function sample(shape, rig) {
    const { root, body, head, limbs } = rig;
    root.updateMatrixWorld(true);
    shape.count = 0;
    function pad(node, y, radius, depth, z = 0) {
        point.set(0, y, z).applyMatrix4(node.matrixWorld);
        const pad = shape.pads[shape.count++] ??= {};
        pad.x = point.x;
        pad.y = point.y;
        pad.z = point.z;
        pad.radius = radius;
        pad.depth = depth;
    }
    const coat = rig.pack.visible ? 0.035 : 0;
    pad(body, 0.04, 0.26, 0.14 + coat);
    pad(body, 0.23, 0.28, 0.15 + coat);
    pad(body, 0.42, 0.29, 0.16 + coat);
    if (rig.pack.visible) pad(body, 0.32, 0.23, 0.105, 0.15);
    if (head.visible) pad(head, 0.15, 0.21, 0.155);
    for (const { thigh, leg, boot, upper, arm } of limbs) {
        if (thigh.visible) {
            pad(thigh, -0.17, 0.18, 0.115);
            pad(thigh, -0.36, 0.165, 0.11);
            pad(leg, -0.12, 0.14, 0.088);
            pad(leg, -0.3, 0.125, 0.083);
            pad(boot, 0, 0.16, 0.09, -0.045);
        }
        if (upper.visible) {
            pad(upper, -0.14, 0.145, 0.09);
            pad(arm, -0.06, 0.13, 0.08);
            pad(arm, -0.22, 0.11, 0.076);
        }
    }
}

// A broad-phase neighbour can be several metres away. Only actual contact
// between the rounded surfaces pins the two soldiers. Include a small
// clothing allowance so a resting joint does not alternate between states.
function touching(a, b) {
    if (Math.abs(a.x - b.x) > a.reach + b.reach || Math.abs(a.z - b.z) > a.reach + b.reach) return false;
    for (let i = 0; i < a.count; i++) {
        const p = a.pads[i];
        for (let j = 0; j < b.count; j++) {
            const q = b.pads[j];
            const h = p.depth + q.depth + 0.036, dy = p.y - q.y;
            if (Math.abs(dy) > h) continue;
            const r = p.radius + q.radius;
            if ((p.x - q.x) ** 2 + (p.z - q.z) ** 2 <= r * r * (1 - dy * dy / (h * h))) return true;
        }
    }
    return false;
}

export function bodyContacts(ground) {
    const ordered = [], placed = [], nearby = [];
    let revision = 0;

    function order(actors) {
        placed.length = ordered.length = 0;
        for (const a of actors) if (fallen(a)) ordered.push(a);
        ordered.sort(byFall);
        for (const a of actors) if (!fallen(a)) ordered.push(a);
        return ordered;
    }

    // Called synchronously by the current body's fixed-step solver only.
    // Preserve the actual terrain for footsteps, craters and getting up.
    function surface(x, z, y, radius = 0, slip) {
        let height = ground(x, z, y);
        if (slip) slip.x = slip.z = 0;
        for (const shape of nearby) {
            if (Math.abs(x - shape.x) > shape.reach + radius || Math.abs(z - shape.z) > shape.reach + radius) continue;
            // Each older body can add a layer. Never climb a vertical chain
            // of pads on one moving skeleton or reach through another storey.
            const ceiling = Math.max(y, height) + 0.49;
            for (let i = 0; i < shape.count; i++) {
                const p = shape.pads[i];
                if (p.y + p.depth <= height || p.y > ceiling) continue;
                // Dilate the support by the contacting joint. A bent knee or
                // shoulder may overlap even if its centre misses the pad.
                const dx = x - p.x, dz = z - p.z;
                const width = p.radius + radius, depth = p.depth + radius;
                const d = (dx * dx + dz * dz) / (width * width);
                if (d >= 1) continue;
                const rise = depth * Math.sqrt(1 - d);
                const top = p.y + rise - radius;
                if (top <= height) continue;
                height = top;
                if (!slip) continue;
                const slope = depth * depth / (width * width * Math.max(0.01, rise));
                const gradient = Math.sqrt(d) * width * slope;
                // Cloth grips near the crown. Along the steep flanks project
                // part of gravity downhill instead of pinning a limb in air.
                const slide = Math.max(0, gradient - 0.55) / (1 + gradient * gradient);
                const scale = slide / Math.max(0.001, Math.sqrt(d) * width);
                slip.x = dx * scale;
                slip.z = dz * scale;
            }
        }
        return height;
    }

    function below(a) {
        nearby.length = 0;
        if (!fallen(a) || a.fall?.overrun || (a.fall?.ledge && !a.fall.ledge.released)) return;
        let key = '';
        for (const shape of placed) {
            if (Math.abs(shape.y - a.y) > 0.95 || (shape.x - a.x) ** 2 + (shape.z - a.z) ** 2 > 3.2 ** 2) continue;
            nearby.push(shape);
            key += '/' + shape.revision;
        }
        if (!nearby.length) return;
        surface.revision = key;
        return surface;
    }

    function place(rig, a, time) {
        if (!fallen(a) || time - stamp(a) < 0.23 || a.fall?.overrun || (a.fall?.ledge && !a.fall.ledge.released)) return;
        const shape = rig.contactShape ??= { pads: [], contacts: [] };
        // Freeze the load surface at rest so breathing and calls for help
        // cannot repeatedly wake a second ragdoll lying across the chest.
        const rest = rig.fall?.sleeping ? rig.fall : null;
        if (!rest || shape.rest !== rest || shape.taken !== a.uniformTaken) {
            sample(shape, rig);
            const hip = shape.pads[0];
            if (hip.y > a.y + 0.63 && !rest && !rig.support) return;
            // Crawling and reduced motion use authored poses without a solver.
            if (rig.support && !rig.fall) {
                let lift = 0;
                for (let i = 0; i < shape.count; i++) {
                    const p = shape.pads[i], y = surface(p.x, p.z, p.y, p.depth);
                    if (y > ground(p.x, p.z, p.y)) lift = Math.max(lift, y + p.depth - p.y);
                }
                rig.root.position.y += lift;
                for (let i = 0; i < shape.count; i++) shape.pads[i].y += lift;
            }
            shape.x = hip.x;
            shape.y = a.y;
            shape.z = hip.z;
            shape.reach = 0;
            for (let i = 0; i < shape.count; i++) {
                const p = shape.pads[i];
                shape.reach = Math.max(shape.reach, Math.abs(p.x - hip.x) + p.radius, Math.abs(p.z - hip.z) + p.radius);
            }
            shape.taken = a.uniformTaken;
            shape.rest = rest;
            // A static authored pose can be sampled every frame. Wake its
            // neighbours only when the contact surface actually changes.
            let moved = shape.previousCount !== shape.count;
            for (let i = 0; i < shape.count; i++) {
                const p = shape.pads[i];
                if (moved || Math.abs(p.x - p.px) + Math.abs(p.y - p.py) + Math.abs(p.z - p.pz) > 0.003 ||
                    p.depth !== p.oldDepth) {
                    moved = true;
                    p.px = p.x;
                    p.py = p.y;
                    p.pz = p.z;
                    p.oldDepth = p.depth;
                }
            }
            shape.previousCount = shape.count;
            if (moved) shape.revision = ++revision;
        }
        // Cache resting pairs, including the empty set. When a lower body
        // moves or disappears its revision changes even for a sleeping load.
        const key = nearby.length ? surface.revision : '';
        if (shape.key !== key || shape.checked !== shape.revision) {
            shape.contacts.length = 0;
            for (const lower of nearby) if (touching(shape, lower)) shape.contacts.push(lower);
            shape.key = key;
            shape.checked = shape.revision;
        }
        shape.fall = rig.fall;
        for (const lower of shape.contacts) {
            if (lower.fall) lower.fall.pinnedAt = time;
            if (rig.fall) rig.fall.pinnedAt = time;
        }
        placed.push(shape);
    }

    return { order, below, place };
}
