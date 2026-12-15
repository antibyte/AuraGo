import { clear, floorAt } from './world.js';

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
function depth(w, x, y, z) {
    let worst = -Infinity;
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

function exit(g, a) {
    const w = g.world;
    let best = Infinity, goal;
    // Sample short, walkable runs on the actual storey. The street route
    // grid alone cannot see a hole in a roof or a way out of an upper room.
    for (let i = 0; i < 16; i++) {
        const angle = i * Math.PI / 8;
        const dx = Math.cos(angle), dz = Math.sin(angle);
        const braking = Math.max(0, -a.strideX * dx - a.strideZ * dz) * 0.1;
        let y = a.y;
        for (let step = 1; step <= 40; step++) {
            const d = step * 0.24, x = a.x + dx * d, z = a.z + dz * d;
            const h = floorAt(w, x, z, y);
            if (Math.abs(h - y) > 0.3 || !clear(w, x, z, h, 0.34, a.height)) break;
            if (a.avoidFire && (x - a.avoidFire.x) ** 2 + (z - a.avoidFire.z) ** 2 <
                (a.x - a.avoidFire.x) ** 2 + (a.z - a.avoidFire.z) ** 2) break;
            y = h;
            const risk = depth(w, x, y, z);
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
    if (a.crossing || a.climbing || a.y < -0.3 || !w.falling.length) {
        a.escape = null;
        return false;
    }
    const old = a.escape;
    if (old && old.cuts === w.cuts.length && old.count === w.falling.length && old.check > g.time) return true;
    const risk = depth(w, a.x, a.y, a.z);
    if (risk <= 0 && depth(w, a.x + a.strideX * 0.25, a.y, a.z + a.strideZ * 0.25) <= 0) {
        // Brake just outside the drop until it settles. A normal order must
        // not immediately send the bot back under the same falling roof.
        if (!old || risk < -1.6) {
            a.escape = null;
            return false;
        }
    }
    a.target = a.listen = a.plan = a.pair = a.recover = a.way = null;
    a.using = a.prone = false;
    a.height = clear(w, a.x, a.z, a.y, 0.34, 1.75) ? 1.75 : 1.15;
    a.job = 'withdraw';
    const safe = old && depth(w, old.x, a.y, old.z) < -0.25;
    const continuing = safe && old.cuts === w.cuts.length && a.speed > 0.55;
    a.goal = continuing ? old : old && risk <= 0 ? { x: a.x, z: a.z } : exit(g, a);
    a.escape = { ...a.goal, check: g.time + 0.16, cuts: w.cuts.length, count: w.falling.length };
    a.timeCheck = g.time + 1.4;
    return true;
}
