import { Vector3 } from 'three';

// Older casualties carry newer ones. Never push the supporting skeleton
// back up into its own load. This also fixes the order for simultaneous hits.
const byFall = (a, b) => a.hit - b.hit || a.id - b.id;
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
    pad(body, 0.04, 0.29, 0.15);
    pad(body, 0.23, 0.31, 0.16);
    pad(body, 0.42, 0.32, 0.17);
    if (rig.pack.visible) pad(body, 0.32, 0.23, 0.105, 0.15);
    if (head.visible) pad(head, 0.15, 0.21, 0.155);
    for (const { thigh, leg, boot, upper, arm } of limbs) {
        if (thigh.visible) {
            pad(thigh, -0.17, 0.18, 0.115);
            pad(thigh, -0.36, 0.165, 0.11);
            pad(leg, -0.17, 0.15, 0.085);
            pad(boot, 0, 0.16, 0.09, -0.045);
        }
        if (upper.visible) {
            pad(upper, -0.14, 0.145, 0.09);
            pad(arm, -0.04, 0.135, 0.08);
        }
    }
}

export function bodyContacts(ground) {
    const ordered = [], placed = [], nearby = [];
    let revision = 0;

    function order(actors) {
        placed.length = ordered.length = 0;
        for (const a of actors) if (!a.hp) ordered.push(a);
        ordered.sort(byFall);
        for (const a of actors) if (a.hp) ordered.push(a);
        return ordered;
    }

    // Called synchronously by the current body's fixed-step solver only.
    // Preserve the actual terrain for footsteps, craters and getting up.
    function surface(x, z, y) {
        let height = ground(x, z, y);
        for (const shape of nearby) {
            for (let i = 0; i < shape.count; i++) {
                const p = shape.pads[i];
                if (p.y + p.depth <= height || p.y > y + 0.5) continue;
                const d = ((x - p.x) ** 2 + (z - p.z) ** 2) / (p.radius * p.radius);
                if (d < 1) height = Math.max(height, p.y + p.depth * Math.sqrt(1 - d));
            }
        }
        return height;
    }

    function below(a) {
        nearby.length = 0;
        if (a.hp || a.fall?.overrun || (a.fall?.ledge && !a.fall.ledge.released)) return;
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
        if (a.hp || time - a.hit < 0.52 || a.fall?.overrun || (a.fall?.ledge && !a.fall.ledge.released)) return;
        const shape = rig.contactShape ??= { pads: [] };
        // Freeze the load surface at rest so breathing and calls for help
        // cannot repeatedly wake a second ragdoll lying across the chest.
        const rest = rig.fall?.sleeping ? rig.fall : null;
        if (!rest || shape.rest !== rest || shape.taken !== a.uniformTaken) {
            sample(shape, rig);
            const hip = shape.pads[0];
            if (hip.y > a.y + 0.63 && !rest) return;
            // Crawling and reduced motion use authored poses without a solver.
            if (rig.support && !rig.fall) {
                let lift = 0;
                for (let i = 0; i < shape.count; i++) {
                    const p = shape.pads[i], y = surface(p.x, p.z, p.y);
                    if (y > ground(p.x, p.z, p.y)) lift = Math.max(lift, y + p.depth - p.y);
                }
                rig.root.position.y += lift;
                for (let i = 0; i < shape.count; i++) shape.pads[i].y += lift;
            }
            shape.x = hip.x;
            shape.y = a.y;
            shape.z = hip.z;
            shape.taken = a.uniformTaken;
            shape.rest = rest;
            shape.revision = ++revision;
        }
        placed.push(shape);
    }

    return { order, below, place };
}
