import * as T from 'three';
import { impactMarks } from './scars.js';
import { impactEffects } from './impact.js';
import { blastVolumes } from './plumes.js';
import { fallingMasonry } from './collapse-view.js';
import { fallingPlaster } from './concussion.js';
import { clamp } from './maps.js';
import { floorAt } from './world.js';
import { settledStones } from './retention.js';

// Keep the WebGL light count fixed across a salvo. WebGPU reads these
// same sources, including their colour temperature, from the scene.
function blastLights(scene, ultra) {
    const bounce = new T.AmbientLight(0xffbb78, 0);
    const hot = new T.Color(0xffe6bc), coal = new T.Color(0xff680e);
    const lamps = Array.from({ length: ultra ? 4 : 2 }, () => {
        const lamp = new T.PointLight(0xffae51, 0, 1, 1.8);
        lamp.userData.blast = true;
        return lamp;
    });
    scene.add(bounce, ...lamps);
    return (bursts, t, eye, reduced, actors) => {
        bounce.intensity = 0;
        for (const lamp of lamps) lamp.intensity = lamp.userData.weight = 0;
        for (const e of bursts) {
            const air = e.code === 'support', fuel = e.code === 'fuel';
            const age = Math.max(0, t - e.time), duration = air ? 1.24 : fuel ? 1.4 : 0.83;
            if (age >= duration) continue;
            const scale = e.radius / 5.6;
            const flash = Math.exp(-age * (air ? 8 : 13));
            const ember = (1 - age / duration) ** 2;
            // Hold the local reflection as the fireball rolls upwards. Keep the
            // initial flash and the sky bounce bounded even during a salvo.
            const afterglow = air && !reduced ? 0.22 * (1 - flash) * ember : 0;
            const power = (air ? 2180 : 470 * scale * scale) * (0.62 * flash + 0.38 * ember + afterglow);
            const intensity = reduced ? Math.min(42, power * 0.06) : power;
            const y = Math.min(e.ceiling ?? Infinity, e.y + (air ? 3.8 : 1.03 * scale) + age * scale);
            const d2 = ((eye.x ?? 0) - e.x) ** 2 + ((eye.y ?? 0) - y) ** 2 + ((eye.z ?? 0) - e.z) ** 2;
            // A broad, short reflection off the sky lights the shaded
            // sides of buildings. Overlapping bombs cannot stack it.
            if (air && !reduced && e.ceiling === undefined)
                bounce.intensity = Math.max(bounce.intensity, 1.67 * flash + 0.23 * ember);
            const weight = intensity / (d2 + (air ? 225 : 36));
            let lamp = lamps[0];
            for (const other of lamps) if (other.userData.weight < lamp.userData.weight) lamp = other;
            if (weight <= lamp.userData.weight) continue;
            lamp.userData.weight = weight;
            lamp.position.set(e.x, y, e.z);
            lamp.color.copy(coal).lerp(hot, Math.exp(-age * (air ? 5.1 : 7.8)));
            lamp.intensity = intensity;
            lamp.distance = (reduced ? 12 : air ? 132 : 29 * scale) * (0.63 + 0.37 * ember);
        }
        // A jet can borrow idle lights, but never displaces a blast flash.
        if (actors) for (const a of actors) {
            if (!a.hp || !a.jet || a.jet.until < t || !(a.jet.length > 0)) continue;
            const lamp = lamps.find(l => !l.intensity);
            if (!lamp) break;
            const reach = 0.81 * a.jet.length, flat = reach * Math.cos(a.pitch);
            lamp.position.set(a.x + flat * Math.cos(a.yaw),
                a.y + 0.9 * a.height + reach * Math.sin(a.pitch), a.z + flat * Math.sin(a.yaw));
            lamp.color.setHex(0xff7621);
            lamp.distance = 5.2;
            lamp.intensity = reduced ? 2 : 11 + 1.5 * Math.sin(t * 19 + a.id);
        }
        scene.userData.blastBounce = bounce.intensity;
    };
}

// One bounded set of instances per material. Marks are separate from the
// transient effects so quiet scenes do not upload every old scar every frame.
export function aftermath(scene, world, pool, voxel, solid, lights, ultra, history, field) {
    const volume = blastVolumes(scene, world, field, ultra);
    const stones = history.inView && settledStones(world, pool, history);
    const collapse = fallingMasonry(pool, history, world, stones);
    const plaster = fallingPlaster(world, history, voxel, solid, ultra);
    const marks = impactMarks(world, pool, voxel, history);
    const impacts = impactEffects(world, pool, voxel, history, stones);
    const illuminate = blastLights(scene, ultra);
    // Retain visual events across a quality switch. Geometry is rebuilt on first draw.
    let { bursts = [], shards = [], last = 0 } = history;
    let splinters = [];
    // Draw the hot fleck up to the exact surface, then throw a few cold
    // chips back along its normal. Share the existing bounded effect pools.
    function impactsOnWalls(e, age) {
        for (const hit of e.splinters) {
            const { tx, ty, tz, facing, axis } = hit;
            const flight = 0.045 + Math.hypot(tx - e.x, ty - e.y, tz - e.z) / 28;
            const dt = age - flight;
            if (dt < 0) {
                const u = age / flight;
                voxel(lights, e.x + (tx - e.x) * u, e.y + (ty - e.y) * u, e.z + (tz - e.z) * u,
                    0.032, 0.041, 0.065, 0xffc678, age * 32);
                continue;
            }
            if (dt > 0.46) continue;
            const wood = ['crate', 'prop', 'furniture', 'plank'].includes(hit.surface);
            for (let i = 0; i < 3; i++) {
                const normal = facing * (0.025 + dt * (0.75 + i * 0.43));
                const side = dt * Math.sin(tx * 7 + tz * 13 + i * 2.4) * 1.32;
                const y = ty + dt * (1.66 - i * 0.69 - 8.5 * dt);
                if (y < (e.ceiling === undefined ? 0 : e.y - 0.3)) continue;
                const size = (0.052 + 0.012 * i) * (1 - dt / 0.46);
                voxel(solid, tx + (axis ? side : normal), y, tz + (axis ? normal : side),
                    size, size * 0.68, size * (wood ? 2 : 1.17), wood ? 0x996039 : i ? 0x807567 : 0xb9a997, dt * 13 + i);
            }
        }
    }
    function burst(e, t, reduced) {
        const age = Math.max(0, t - e.time);
        const scale = e.radius / 5.6;
        const fuel = e.code === 'fuel';
        const air = e.code === 'support';
        const ceiling = e.ceiling ?? Infinity;
        if (reduced || age > 2.45) return;
        if (e.splinters?.length && age < 0.71) impactsOnWalls(e, age);
        // Ejecta travel in solid angle, with a different arc and cooling
        // time for each fragment. Short ember trails follow the same arc.
        const seed = e.x * 4 + e.z * 7;
        const ground = e.y < 0 ? floorAt(world, e.x, e.z, e.y) : 0;
        for (let i = 0; i < (ultra ? 102 : 59); i++) {
            // Groups of hot fragments break out along the same jets of
            // soil. Keep the existing instance budget for a full salvo.
            const jet = air && i % 4 !== 0;
            const angle = (jet ? (i % 7) * 2.39996 + 0.12 * Math.sin(i) : i * 2.39996) + seed;
            const variation = ((i * 17) % 43) / 43;
            const spark = i % 3 !== 0;
            const speed = scale * (4.9 + 12.8 * variation) * (spark ? 1 : 0.79) * (jet ? 1.13 : 1);
            const up = jet ? 0.56 + 0.42 * ((i * 7) % 31) / 31 : 0.14 + (0.84 * ((i * 7) % 31)) / 31;
            const horizontal = speed * Math.sqrt(1 - up * up);
            const vy = speed * up * (jet ? 0.82 : 0.65) + 1.68;
            const time = age - 0.08 * variation;
            const life = 1.17 + variation * 1.23;
            if (time < 0 || time >= life) continue;
            const size = (spark ? 0.048 : 0.096 + (i % 5) * 0.033) * scale * (1 - time / life);
            const metal = fuel && !spark;
            for (let j = 0; j < (spark && ultra ? 3 : 1); j++) {
                const f = time - j * (jet ? 0.012 : 0.008);
                const y = e.y + 0.16 + f * (vy - 6.45 * f);
                if (f < 0 || y < ground + 0.02 || y > ceiling) break;
                const r = (horizontal * f) / (1 + 0.58 * f);
                const d = size * (1 - j * 0.28);
                const color = spark
                    ? f + j * 0.22 < 0.46
                        ? 0xffe185
                        : 0xff7518
                    : metal
                      ? i % 2
                          ? 0x932c20
                          : 0x353639
                      : i % 2
                        ? 0x614431
                        : 0x92725c;
                voxel(
                    spark ? lights : solid,
                    e.x + Math.cos(angle) * r,
                    y,
                    e.z + Math.sin(angle) * r,
                    d,
                    d * (metal ? 0.29 : 1.12),
                    d * (metal ? 2 : 1),
                    color,
                    angle + f * (2 + (i % 9)),
                );
            }
        }
    }

    function splinter(e, t) {
        const age = Math.max(0, t - e.time);
        const full = e.stage === 4;
        for (let i = 0; i < (full ? 34 : 19); i++) {
            const angle = e.cover * 2.03 + e.stage + i * 2.39996;
            const vy = 0.75 + ((17 * i) % 13) * 0.25;
            const hit = (vy + Math.sqrt(vy * vy + 16 * e.y)) / 8;
            const after = Math.max(0, age - hit);
            const y = 0.061 + (after ? Math.max(0, after * (vy * 0.43 - 8 * after)) : e.y + age * (vy - 4 * age));
            const travel = Math.min(age, hit) + 0.26 * Math.min(after, 0.24);
            const r = 0.23 + (i % 7) * 0.07 + (0.32 + (i % 5) * 0.38) * travel;
            const size = (0.031 + (i % 3) * 0.01) * Math.min(1, (2.1 - age) * 2.7);
            voxel(
                solid,
                e.x + Math.cos(angle) * r,
                y,
                e.z + Math.sin(angle) * r,
                size,
                size * 1.48,
                size * (2 + (i % 5)),
                i % 3 ? 0xc98e56 : 0x5d3925,
                angle + travel * ((i % 9) + 1),
            );
        }
    }
    return (s, t, events, menu, reduced) => {
        marks(s, events, t < last || menu);
        impacts(menu ? null : s, t, events, t < last || menu, reduced);
        const dust = collapse(events, t, t < last || menu || reduced);
        stones?.update(t < last || menu);
        plaster(s, t, events, t < last || menu || reduced);
        if (t < last || menu) {
            bursts = [];
            shards = [];
            splinters = [];
        }
        last = t;

        if (menu) {
            illuminate([], t, null, reduced);
            Object.assign(history, { bursts, shards, last });
            volume([], [], t, reduced);
            return;
        }
        for (const e of events) {
            if (e.type === 'blast') {
                bursts.push(e);
                if (!reduced && e.splinters) for (const h of e.splinters)
                    if (h.cut !== 'chip') splinters.push({ ...h, time: e.time });
            }
            if (e.type === 'splinter' && !reduced) shards.push(e);
            if (e.type === 'collapse' && !reduced) splinters.push(...e.panes);
            if (e.type === 'glass' && !reduced) {
                // A whole district can lose its windows at once. Spend the
                // particle budget on the closest panes to the active camera.
                const eye = s.camera ?? s.actors[s.player];
                const distance = b => (b.tx - eye.x) ** 2 + (b.tz - eye.z) ** 2;
                splinters.push(...e.panes.slice().sort((a, b) => distance(b) - distance(a)).slice(-8));
            }
            if (e.type === 'bulb' || e.cut === 'shattered' || e.cut === 'cracked') splinters.push(e);
        }
        splinters = splinters.filter((e) => t - e.time < 1.38).slice(-8);
        if (!reduced)
            for (const e of splinters) {
                const age = Math.max(0, t - e.time);
                const bulb = e.type === 'bulb';
                for (let j = 0; j < (bulb ? 12 : e.cut === 'shattered' ? 35 : 6); j++) {
                    const angle = j * 2.39996;
                    const depth = e.facing * (0.18 + age * (0.55 + (j % 8) * 0.21));
                    const lateral = Math.cos(angle) * (0.06 + age * 1.95 + (e.width || 0) * 0.41);
                    const y = e.ty + Math.sin(angle * 2) * (e.height || 0) * 0.42 +
                        age * (1.9 + Math.sin(angle) * 2.1) - 5.9 * age * age;
                    if (y < (bulb && e.ty < 0 ? e.ty - 2.65 : 0.03)) continue;
                    const size = bulb ? 0.016 + (j % 4) * 0.005 : (e.width ? 0.044 : 0.025) + (j % 4) * 0.009;
                    voxel(
                        (bulb ? age > 0.09 || j % 3 : j % 3) ? solid : lights,
                        e.tx + (e.axis ? lateral : depth),
                        y,
                        e.tz + (e.axis ? depth : lateral),
                        size,
                        size * 1.83,
                        0.012,
                        j % 2 ? 0x8db5bf : 0xe6fcff,
                        j + age * 11,
                    );
                }
            }
        bursts = bursts.filter((e) => t - e.time < 3.65).slice(-12);
        shards = shards.filter((e) => t - e.time < 2.1).slice(-9);
        Object.assign(history, { bursts, shards, last });
        illuminate(bursts, t, s.camera ?? s.actors?.[s.player] ?? s, reduced, s.actors);
        volume(bursts, s.debris ?? [], t, reduced, dust);
        if (!reduced) for (const e of shards) splinter(e, t);
        for (const e of bursts) burst(e, t, reduced);
    };
}
