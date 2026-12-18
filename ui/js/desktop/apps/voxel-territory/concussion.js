import { clamp, random } from './maps.js';
import { trace } from './world.js';

// Visual transmission through the structure is independent of damage and line
// of sight. Small charges keep their short, local kick without shaking a room.
const yieldFactor = { launcher: 1, mortar: 0.91, bomb: 1.15, support: 1.38, satchel: 0.93, fuel: 0.86 };
const reach = e => (yieldFactor[e.code] || 0) * 18;

// Recompute offsets from the original view every frame. Never integrate these
// angles into mouse input or carry a pulse across an observer switch.
export function cameraPulse() {
    let pulse, id, leg, last = 0;
    return (s, events, disabled) => {
        const t = s.time;
        if (disabled || id !== s.player || leg !== s.leg || t < last) pulse = null;
        id = s.player;
        leg = s.leg;
        last = t;
        if (disabled) return null;
        const p = s.actors[id];
        const decay = (at, rapid) => Math.max(0, 1 - Math.max(0, t - at) / (rapid ? 0.38 : 0.54)) ** 2;
        for (const e of events) {
            if (e.type !== 'blast' || !reach(e)) continue;
            const dx = e.x - p.x, dz = e.z - p.z;
            const distance = Math.hypot(dx, e.y - p.y, dz);
            const level = Math.min(1.25, yieldFactor[e.code]) * (1 - distance / (reach(e) * 1.32));
            const rapid = e.code === 'support' || e.code === 'mortar';
            const current = level * decay(e.time, rapid);
            if (current <= 0 || (pulse && pulse.level * decay(pulse.at, pulse.rapid) > current)) continue;
            pulse = { at: e.time, level, rapid, side: dz * Math.cos(p.yaw) < dx * Math.sin(p.yaw) ? -1 : 1 };
        }
        if (!pulse) return null;
        const age = Math.max(0, t - pulse.at);
        const strength = pulse.level * decay(pulse.at, pulse.rapid);
        if (!strength) {
            pulse = null;
            return null;
        }
        // A short lateral jolt for incoming shells, independent of render FPS.
        // Never stack the individual bombs in a strike into a larger rotation.
        if (pulse.rapid) return {
            pitch: strength * (0.032 * Math.cos(age * 75) + 0.008 * Math.sin(age * 55)),
            yaw: pulse.side * strength * 0.039 * Math.cos(age * 70),
            roll: pulse.side * strength * 0.018 * Math.sin(age * 62),
        };
        return {
            pitch: strength * (0.037 * Math.cos(age * 56) + 0.009 * Math.sin(age * 87)),
            yaw: pulse.side * strength * 0.019 * Math.sin(age * 43 + 0.6),
            roll: pulse.side * strength * 0.024 * Math.cos(age * 34),
        };
    };
}

const shades = [0xe3dbc6, 0xc3b9a2, 0xaaa18d, 0xe9e3d3];
const intact = (b, x, z) => b && !b.gone && !b.parent?.gone && (!b.solids ||
    b.solids.some(v => x >= v[0] && z >= v[2] && x <= v[3] && z <= v[5] && v[1] <= b.y + 0.01));

export function fallingPlaster(world, history, voxel, solid, ultra) {
    const rooms = world.rooms.map(({ block, y }) => {
        const [x, z, width, depth] = world.site.blocks[block];
        return { x, z, y, w: width / 2 - 0.58, d: depth / 2 - 0.58 };
    });
    if (world.cathedral) {
        const [x, z, width, depth] = world.site.blocks[world.site.cathedral];
        rooms.push({ x, z, w: width / 2 - 1, d: depth / 2 - 1, y: 0, vaulted: true });
    }
    const limit = ultra ? 180 : 90;
    const chips = history.plaster ??= [];
    function loosen(e, eye) {
        const radius = reach(e);
        if (!radius || e.ceiling !== undefined) return;
        const rnd = random((e.time * 120) ^ Math.imul(e.x * 17, 137) ^ Math.imul(e.z * 41, 1019));
        for (const room of rooms) {
            const { x, y, z, w, d } = room;
            const nearX = clamp(e.x, x - w, x + w), nearZ = clamp(e.z, z - d, z + d);
            const distance = Math.hypot(nearX - e.x, nearZ - e.z, y + 3 - e.y);
            if (distance >= radius || Math.hypot(x - eye.x, z - eye.z) > 40) continue;
            const count = Math.ceil((ultra ? 64 : 34) * (1 - distance / radius));
            for (let i = 0; i < count; i++) {
                const u = x + w * (rnd() * 2 - 1), v = z + d * (rnd() * 2 - 1);
                if (Math.hypot(u - e.x, v - e.z, y + 3 - e.y) > radius) continue;
                // Cast once per chip against the already excavated world. A
                // ladder opening or destroyed slab must not emit anything.
                const hit = {};
                const top = y + 1.85 + trace(world, u, y + 1.85, v, 0, 1, 0, room.vaulted ? 24 : 1.65, hit);
                const b = hit.box;
                if (!b || (b.kind !== 'loft' && b.kind !== 'landing') || !intact(b, u, v)) continue;
                const drop = trace(world, u, top - 0.05, v, 0, -1, 0, top - y);
                if (drop < 0.45) continue;
                const size = 0.022 + rnd() ** 2 * 0.051;
                // The renderer passes these same events to the mixer. A single
                // position represents the closest audible shower, never each chip.
                const range = Math.hypot(u - eye.x, top - drop - eye.y, v - eye.z);
                if (range < (e.plaster?.range ?? 9)) e.plaster = { x: u, y: top - drop, z: v, range, drop };
                chips.push({ x: u, z: v, y: top - 0.05, slab: b.serial, drop, size,
                    start: e.time + 0.04 + distance / 105 + rnd() ** 2 * 0.53,
                    angle: rnd() * 6.28, spin: rnd() * 11 + 3, color: shades[i % shades.length] });
            }
        }
        if (chips.length > limit) chips.splice(0, chips.length - limit);
    }
    return (s, t, events, reset) => {
        if (reset) chips.length = 0;
        else for (const e of events) if (e.type === 'blast') loosen(e, s.camera ?? s.actors[s.player]);
        let kept = 0;
        for (const b of chips) {
            const age = t - b.start;
            if (!b.falling && !intact(world.walls[b.slab], b.x, b.z)) continue;
            if (age >= 0) {
                b.falling = true;
                const dy = 0.19 * age + 4.905 * age * age;
                if (dy + b.size >= b.drop) continue;
                const shift = age * 0.16;
                voxel(solid, b.x + Math.cos(b.angle) * shift, b.y - dy, b.z + Math.sin(b.angle) * shift,
                    b.size, b.size * 0.55, b.size * 0.83, b.color, b.angle + b.spin * age);
            }
            chips[kept++] = b;
        }
        chips.length = kept;
    };
}
