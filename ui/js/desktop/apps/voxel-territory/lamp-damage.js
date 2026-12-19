import { trace } from './world.js';
import { extinguishBounce } from './radiance.js';

// Link the authored glass, not a second approximate set of hit boxes.
// A projected light may sit outside its lens to clear a hood or wall.
export function bulb(box, source = null, lights = null) {
    // Geometry-only visitors collect dimensions without returning a damage box.
    if (Array.isArray(box)) box.bulb = { source };
    if (lights) lights.push(source);
}

// The worker has already stopped this shot at a wall, terrain or a body.
// Small breakable fittings can be hit anywhere along that segment.
function crosses(b, e) {
    let lo = 0, hi = 1;
    for (let k = 0; k < 3; k++) {
        const a = k === 0 ? e.x : k === 1 ? e.ey : e.z;
        const d = (k === 0 ? e.tx : k === 1 ? e.ty : e.tz) - a;
        if (Math.abs(d) < 1e-8) {
            if (a < b[k] || a > b[k + 3]) return false;
        } else {
            const t0 = (b[k] - a) / d, t1 = (b[k + 3] - a) / d;
            lo = Math.max(lo, Math.min(t0, t1));
            hi = Math.min(hi, Math.max(t0, t1));
            if (lo > hi) return false;
        }
    }
    return hi >= lo;
}

function exposed(world, b, e) {
    const dx = Math.max(b[0], Math.min(e.x, b[3])) - e.x;
    const dy = Math.max(b[1], Math.min(e.y, b[4])) - e.y;
    const dz = Math.max(b[2], Math.min(e.z, b[5])) - e.z;
    const r2 = dx * dx + dy * dy + dz * dz;
    if (r2 > 9) return false;
    const d = Math.sqrt(r2);
    return d < 0.06 || trace(world, e.x, e.y, e.z, dx / d, dy / d, dz / d, d) >= d - 0.04;
}

function lostRadioPart(entry, radio) {
    if (entry.empty) return true;
    const { box, group } = entry, pieces = group.changed.get(entry);
    if (!pieces) return false;
    // Chipping a corner of the cabinet need not take down its receiver.
    return !box.radioStand || !pieces.some(b => b[0] <= radio.x && b[3] >= radio.x &&
        b[2] <= radio.z && b[5] >= radio.z && b[4] >= box[4] - 0.01);
}

// Outages are presentation state, like soot. Keep just stable bounds across
// renderer/quality changes. A replay must not replay the pop or the shards.
export function fixtureDamage(world, history, bounce) {
    const broken = history.brokenBulbs ??= new Set();
    const silent = history.brokenRadios ??= new Set();
    const radios = world.carving.radios;
    const fixtures = world.carving.bulbs;
    let dirty = false;
    function breakRadio(radio, parts) {
        silent.add(radio.key);
        radios.delete(radio);
        for (const entry of parts) {
            if (entry.box.radioStand) continue;
            if (bounce && entry.box.dial) extinguishBounce(bounce, entry.box);
            world.carving.discard(entry);
        }
        dirty = true;
    }
    function breakGlass(entry, hit, events) {
        const b = entry.box, source = b.bulb.source;
        broken.add(entry.key);
        if (Array.isArray(source)) {
            const i = world.lights.indexOf(source);
            if (i !== -1) world.lights.splice(i, 1);
        } else if (source) source.broken = true;
        if (bounce) extinguishBounce(bounce, b);
        if (!entry.empty) {
            world.carving.shatter(entry);
            dirty = true;
        }
        if (!hit) return;
        const x = (b[0] + b[3]) / 2, y = (b[1] + b[4]) / 2, z = (b[2] + b[5]) / 2;
        const axis = b[3] - b[0] > b[5] - b[2];
        events.push({ type: 'bulb', time: hit.time, x, y, z, tx: x, ty: y, tz: z,
            facing: Math.sign(axis ? hit.z - z : hit.x - x) || 1, axis });
    }
    function finish() {
        if (dirty) world.carving.flush();
        dirty = false;
    }
    for (const entry of fixtures) {
        entry.key = entry.box.slice(0, 6).join(',');
        if (broken.has(entry.key)) {
            breakGlass(entry);
            fixtures.delete(entry);
        }
    }
    for (const [radio, parts] of radios) if (silent.has(radio.key)) breakRadio(radio, parts);
    finish();
    return (events, edits, cues) => {
        for (const e of events) {
            const shot = e.type === 'shot' && Number.isFinite(e.ey);
            if (!shot && (e.type !== 'blast' || e.code === 'smoke')) continue;
            for (const [radio, parts] of radios) {
                if (parts.some(({ box }) => !box.radioStand && (shot ? crosses(box, e) : exposed(world, box, e))))
                    breakRadio(radio, parts);
            }
            for (const entry of fixtures) {
                if (shot ? crosses(entry.box, e) : exposed(world, entry.box, e)) {
                    breakGlass(entry, e, cues);
                    fixtures.delete(entry);
                }
            }
        }
        // Also remove light from fittings lost with a wall or a ceiling.
        if (edits) for (const entry of fixtures) {
            if (!entry.empty && !entry.group.changed.has(entry)) continue;
            breakGlass(entry);
            fixtures.delete(entry);
        }
        if (edits) for (const [radio, parts] of radios) {
            if (parts.some(entry => lostRadioPart(entry, radio))) breakRadio(radio, parts);
        }
        finish();
    };
}
