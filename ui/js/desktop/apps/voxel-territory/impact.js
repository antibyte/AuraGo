import { random, clamp, maxActors } from './maps.js';
import { floorAt, clear, trace } from './world.js';
import { fallMotion, heading } from './fall.js';
import { forwardLanding } from './wound-fall.js';
import { applyFinish, bloodGeometry } from './surface-light.js';

// All randomness is cosmetic. Derive trajectories once from world coordinates,
// then sample on the match clock so pauses and graphics switches preserve motion.
function spray(world, target, time, x, y, z, fromX, fromZ, fragment = 0, blade = false) {
    const rnd = random(Math.floor(x * 307 + z * 557 + time * 120));
    const direction = Math.atan2(fromZ - z, fromX - x);
    // A melee trace ends inside the torso. Start at the near surface
    // and let a few fine drops break sideways across the silhouette.
    if (blade) {
        const reach = Math.min(0.27, Math.hypot(fromX - x, fromZ - z) * 0.53);
        x += Math.cos(direction) * reach;
        z += Math.sin(direction) * reach;
    }
    const floor = floorAt(world, x, z, y);
    const drops = [];
    for (let i = 0; i < (fragment ? 76 : blade ? 9 : 15); i++) {
        const angle = direction + (blade ? (i % 2 ? 0.72 : -0.72) : 0) + (rnd() - 0.5) * (fragment ? 6.28 : 3.3);
        const speed = (blade ? 0.86 : 0.45) + rnd() * (fragment ? 4.8 : 2.2);
        drops.push({
            vx: Math.cos(angle) * speed,
            vz: Math.sin(angle) * speed,
            vy: rnd() * (fragment ? 5.2 : 2.6) - 0.42,
            size: blade ? 0.016 + rnd() * 0.016 : 0.022 + rnd() * (fragment ? 0.05 : 0.029),
            color: [0x8a090f, 0xcb171b, 0x990711, 0xed3630][i % 4],
        });
    }
    return { time, target, x, y, z, floor, drops };
}

// Use fixed chords and store the bounce keyframes in view history. Advance
// each path just ahead of display time instead of tracing 2.1 s on impact.
// Width, height, depth, normal restitution and retained tangential speed.
const fragments = {
    stone: [1, 0.78, 0.93, 0.22, 0.54],
    wood: [1.84, 0.38, 0.48, 0.31, 0.61],
    metal: [1.29, 0.31, 0.9, 0.38, 0.69],
    soil: [0.83, 0.57, 0.76, 0.09, 0.31],
};

function trajectory(world, rock, age) {
    const { path, cursor } = rock;
    // Stagger the next chord across the shower. Every fragment still has
    // all its contacts up to the sampled instant, including on a late frame.
    const until = Math.min(2.1, age + rock.lead);
    if (!cursor || cursor.t >= until) return;
    const [, height, , rebound, friction] = fragments[rock.material];
    const radius = rock.size * height * 0.5;
    let { x, y, z, vx, vy, vz, t } = cursor;
    let { at, angle, spin } = path.at(-1);
    const hit = {};
    while (t < until) {
        const dt = 0.12;
        const dy = vy - 6 * dt;
        const speed = Math.hypot(vx, dy, vz) || 0.001;
        hit.distance = undefined;
        const distance = trace(world, x, y, z, vx / speed, dy / speed, vz / speed, speed * dt, hit);
        const contact = distance < speed * dt;
        const step = contact ? distance / speed : dt;
        x += vx * step;
        y += dy * step;
        z += vz * step;
        vy -= 12 * step;
        t += step;
        if (!contact) continue;
        // The street and crater floor clip the ray without a wall ID.
        const axis = hit.distance === distance ? hit.axis : 1;
        const resting = axis === 1 && vy < 0 && (-vy * rebound < 0.85 || path.length === 3);
        if (axis === 0) x -= Math.sign(vx) * radius;
        if (axis === 1) y -= Math.sign(dy) * radius;
        if (axis === 2) z -= Math.sign(vz) * radius;
        angle += spin * (t - at);
        at = t;
        vx *= axis === 0 ? -rebound : friction;
        vy *= axis === 1 ? -rebound : friction;
        vz *= axis === 2 ? -rebound : friction;
        spin *= -friction;
        path.push({ x, y, z, vx, vy, vz, at, angle, spin, resting });
        if (resting || path.length === 4) {
            rock.cursor = null;
            return;
        }
    }
    cursor.x = x; cursor.y = y; cursor.z = z;
    cursor.vx = vx; cursor.vy = vy; cursor.vz = vz;
    cursor.t = t;
}

function scatter(world, e) {
    const boxes = e.masonry.pieces?.slice() || [];
    // Panels disappear as a whole instead of going through the box cutter.
    for (const id of e.masonry.panels) {
        const b = world.fragile[id];
        boxes.push([b.x0, b.y, b.z0, b.x1, b.y + b.h, b.z1, 0xaf6246]);
    }
    if (!boxes.length) return [];
    let volume = 0;
    const limits = boxes.map((b) => (volume += (b[3] - b[0]) * (b[4] - b[1]) * (b[5] - b[2])));
    const count = Math.ceil(clamp(volume * 52, 12, 236));
    const rnd = random(Math.floor(e.x * 351 + e.z * 131 + e.time * 120));
    const stones = [];
    for (let i = 0; i < count; i++) {
        // Sample by volume so that a dozen narrow trim strips do not drown
        // out plaster and brick. The shorter horizontal side is the face normal.
        const pick = rnd() * volume;
        const b = boxes[limits.findIndex((limit) => limit >= pick)];
        const x = b[0] + rnd() * (b[3] - b[0]),
            y = b[1] + rnd() * (b[4] - b[1]),
            z = b[2] + rnd() * (b[5] - b[2]);
        const acrossX = b[3] - b[0] > b[5] - b[2];
        const outward = acrossX ? Math.sign(e.z - (b[2] + b[5]) / 2) : Math.sign(e.x - (b[0] + b[3]) / 2);
        const side = (outward || 1) * (rnd() < 0.78 ? 1 : -1);
        const size = 0.04 + Math.pow(rnd(), 2.1) * 0.19;
        const speed = (0.8 + rnd() * 0.64) * (1.14 - size);
        const normal = side * (1.15 + rnd() * 4.55) * speed;
        const tangent = ((acrossX ? x - e.x : z - e.z) * 1.6 + rnd() * 4 - 2) * speed;
        let vy = (0.7 + (y - e.y) * 1.8 + rnd() * 4.4) * speed;
        if (e.ceiling !== undefined) {
            const space = e.ceiling - y - size;
            vy = space < 0 ? -Math.abs(vy) : Math.min(vy, Math.sqrt(24 * space));
        }
        const rock = {
            x,
            y,
            z,
            vx: acrossX ? tangent : normal,
            vz: acrossX ? normal : tangent,
            vy,
            material: b[7] || 'stone',
            size,
            spin: (rnd() - 0.5) * 18,
            color: b[6],
        };
        rock.lead = ((i % 16) + 1) * (0.12 / 16);
        rock.path = [{ x, y, z, vx: rock.vx, vy, vz: rock.vz, at: 0, angle: 0, spin: rock.spin }];
        rock.cursor = { x, y, z, vx: rock.vx, vy, vz: rock.vz, t: 0 };
        stones.push(rock);
    }
    return stones;
}

// Flat voxel patches share the fall animation's final facing and floor.
// Test every tile at creation so edges stop at walls and platform drops.
function stain(world, a, motion, ground) {
    const free = (x, z, y) => clear(world, x, z, y, 0.28, 0.55);
    const forward = forwardLanding(a.fall);
    const yaw = a.yaw - (motion.prone || forward ? 0 : heading(a, motion, ground, free));
    const track = a.fall.overrun;
    const offset = track ? 0 : forward ? forward + 0.27 : motion.prone ? 1.12 : motion.back ? -0.32 : 0.36;
    const x = a.x + Math.cos(yaw) * offset,
        z = a.z + Math.sin(yaw) * offset;
    const rnd = random(a.id * 5437 + a.deaths * 83);
    const phase = rnd() * Math.PI * 2;
    const tiles = [];
    const pitch = track ? 0.12 : 0.092, span = track ? 14 : 7;
    for (let i = -span; i <= span; i++)
        for (let j = -span; j <= span; j++) {
            const angle = Math.atan2(j, i);
            const rim = 0.85 + 0.12 * Math.sin(angle * 3 + phase) + 0.08 * Math.sin(angle * 5 - phase);
            // Project the smear onto the travel axis, keeping the tiles
            // aligned with the terrain on curves and diagonal stretches.
            const along = track ? i * track.dx + j * track.dz : i;
            const across = track ? j * track.dx - i * track.dz : j;
            const radial = track
                ? Math.hypot(along / (along < 0 ? 8 : 15), across / (6.2 - Math.max(0, along) * 0.22)) / rim + rnd() * 0.12
                : Math.hypot(i / 6.7, j / 5.45) / rim + rnd() * 0.15;
            if (radial > 1 && (radial > 1.3 || rnd() > 0.064)) continue;
            const px = x + i * pitch,
                pz = z + j * pitch;
            const y = ground(px, pz, motion.floor);
            if (Math.abs(y - motion.floor) > 0.14 || !clear(world, px, pz, y, 0.04, 0.12)) continue;
            const surface = world.carving?.surface(px, pz, y) ?? y;
            const size = radial <= 1 ? pitch : pitch * (0.32 + rnd() * 0.43);
            const color = radial > 0.92 ? 0x9e1114 : rnd() < 0.42 ? 0x6a0710 : 0x83090f;
            tiles.push({ x: px, y: surface + 0.007 + rnd() * 0.002, z: pz, floor: y,
                size, color, step: Math.ceil(radial * 8) });
        }
    return { x, y: motion.floor, z, life: a.life, hit: a.hit, overrun: track?.at, tiles, cuts: world.cuts.length };
}

export function impactEffects(world, pool, voxel, history, stones) {
    const drops = pool(16 * 76),
        stains = pool(maxActors * 450),
        rubble = pool(4 * 236);
    drops.name = 'Blood droplets';
    stains.name = 'Blood pools';
    // The effect pool shares its default box with debris, steam and sparks.
    // Give just the two liquid draws their own shared surface.
    drops.geometry = stains.geometry = bloodGeometry();
    drops.material.onBeforeCompile = stains.material.onBeforeCompile = applyFinish;
    rubble.name = 'Masonry fragments';
    const ground = (x, z, y) => floorAt(world, x, z, y);
    const patches = history.patches ??= new Map(), old = history.oldPatches ??= [];
    let restored = patches.size + old.length > 0;
    let { sprays = [], showers = [] } = history;
    function pools(actors, t, reduced) {
        let dirty = restored;
        restored = false;
        for (let i = old.length - 1; i >= 0; i--) {
            const p = old[i];
            if (!history.inView?.(p.x, p.y, p.z, p.overrun ? 2.5 : 1.05)) {
                old.splice(i, 1);
                dirty = true;
            } else if (p.cuts !== world.cuts.length) {
                p.cuts = world.cuts.length;
                p.tiles = p.tiles.filter(tile => Math.abs(ground(tile.x, tile.z, tile.floor) - tile.floor) < 0.01);
                dirty = true;
            }
        }
        for (const a of actors) {
            let patch = patches.get(a.id);
            const track = a.fall?.overrun, edge = a.fall?.ledge;
            if (patch && (patch.life !== a.life || (!a.hp && (!a.fall || t - (track?.at ?? a.hit) > 40))) &&
                history.inView?.(patch.x, patch.y, patch.z, patch.overrun ? 2.5 : 1.05)) old.push(patch);
            if (a.hp || !a.fall || t - (track?.at ?? a.hit) > 40 || (edge && !edge.released)) {
                if (patches.delete(a.id)) dirty = true;
                continue;
            }
            if (!patch || patch.life !== a.life || patch.hit !== a.hit || patch.overrun !== track?.at) {
                if (patches.delete(a.id)) dirty = true;
                const m = fallMotion(a, t, ground);
                if (m.land < 0.97 || m.y > m.floor + 0.015) continue;
                patch = stain(world, a, m, ground);
                patches.set(a.id, patch);
            } else if (patch.cuts !== world.cuts.length) {
                // A stain belongs to the surface it landed on. Keep the
                // surviving rim but never project it through a new opening.
                patch.cuts = world.cuts.length;
                const count = patch.tiles.length;
                patch.tiles = patch.tiles.filter(p => Math.abs(ground(p.x, p.z, p.floor) - p.floor) < 0.01);
                if (patch.tiles.length !== count) dirty = true;
            }
            const progress = track ? (t - track.at) * 10 : (t - a.hit - 0.55) * 4;
            const step = reduced ? 11 : clamp(Math.floor(progress), 2, 11);
            if (patch.step !== step) {
                patch.step = step;
                dirty = true;
            }
        }
        if (!dirty) return;
        stains.count = 0;
        for (const { tiles, step } of [...patches.values(), ...old])
            for (const cell of tiles) {
                if (cell.step <= step) voxel(stains, cell.x, cell.y, cell.z, cell.size, 0.012, cell.size, cell.color);
            }
        upload(stains);
    }
    function upload(mesh) {
        if (!mesh.count) return;
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor.needsUpdate = true;
    }
    return (s, t, events, reset, reduced) => {
        if (reset) {
            patches.clear();
            old.length = 0;
            stains.count = 0;
            sprays = [];
            showers = [];
        }
        drops.count = rubble.count = 0;
        if (!s) {
            Object.assign(history, { sprays, showers });
            return;
        }
        pools(s.actors, t, reduced);
        if (reduced) {
            sprays = [];
            showers = [];
        } else
            for (const e of events) {
                if ((e.type === 'shot' || e.type === 'swing') && e.hit)
                    sprays.push(spray(world, e.victim, e.time, e.tx, e.ty, e.tz, e.x, e.z, 0, e.type === 'swing'));
                if (e.type === 'crush') sprays.push(spray(world, e.id, e.time, e.tx, e.ty, e.tz, e.x, e.z));
                if (e.type === 'overrun') {
                    const x = e.x - e.side * e.dz * 0.24, z = e.z + e.side * e.dx * 0.24;
                    sprays.push(spray(world, e.id, e.time, x, e.y + 0.23, z, e.x, e.z, true),
                        spray(world, e.id, e.time + 0.11, x + e.dx * 0.34, e.y + 0.16, z + e.dz * 0.34, e.x, e.z, true));
                }
                if (e.type !== 'blast') continue;
                for (const b of e.strikes || []) sprays.push(spray(world, b.id, e.time, b.x, b.y, b.z, e.x, e.z, b.fragment));
                if (e.masonry) {
                    const stones = scatter(world, e);
                    if (stones.length) showers.push({ time: e.time, stones });
                }
            }
        sprays = sprays.filter((p) => t - p.time < 0.44).slice(-16);
        showers = showers.filter((p) => t - p.time < 2.1).slice(0, 4);
        Object.assign(history, { sprays, showers });
        for (const p of sprays) {
            if (s.player === p.target || t < p.time) continue;
            const age = Math.max(0, t - p.time);
            for (const b of p.drops) {
                const y = p.y + age * (b.vy - 6.8 * age);
                if (y <= p.floor) continue;
                const r = b.size * (1 - age / 0.44);
                voxel(drops, p.x + age * b.vx, y, p.z + age * b.vz, r, r, r, b.color, age * 9);
            }
        }
        for (const p of showers) {
            const age = Math.max(0, t - p.time);
            for (const b of p.stones) {
                if (b.retained) continue;
                trajectory(world, b, age);
                let i = b.path.length - 1;
                while (i && b.path[i].at > age) i--;
                const leg = b.path[i];
                const dt = leg.resting ? 0 : age - leg.at;
                const [w, h, d] = fragments[b.material];
                const size = b.size * Math.min(1, (2.1 - age) / 0.43, i === 3 ? 1 - dt / 0.14 : 1);
                if (size <= 0) continue;
                voxel(
                    rubble,
                    leg.x + leg.vx * dt,
                    leg.y + dt * (leg.vy - 6 * dt),
                    leg.z + leg.vz * dt,
                    size * w,
                    size * h,
                    size * d,
                    b.color,
                    leg.angle + leg.spin * dt,
                );
                if (stones && leg.resting && !b.checked) {
                    b.checked = true;
                    b.retained = stones.keep(rubble);
                }
            }
        }
        upload(drops);
        upload(rubble);
    };
}
