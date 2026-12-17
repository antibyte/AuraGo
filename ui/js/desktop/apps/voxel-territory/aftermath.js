import * as T from 'three';
import { impactMarks } from './scars.js';
import { impactEffects } from './impact.js';
import { blastVolumes } from './plumes.js';
import { fallingMasonry } from './collapse-view.js';
import { fallingPlaster } from './concussion.js';
import { clamp } from './maps.js';
import { floorAt } from './world.js';

// One bounded set of instances per material. Marks are separate from the
// transient effects so quiet scenes do not upload every old scar every frame.
export function aftermath(scene, world, pool, voxel, solid, lights, ultra, history, field) {
    const volume = blastVolumes(scene, world, field, ultra);
    const collapse = fallingMasonry(pool, history, world);
    const plaster = fallingPlaster(world, history, voxel, solid, ultra);
    const marks = impactMarks(world, pool, voxel, history);
    const impacts = impactEffects(world, pool, voxel, history);
    const glow = ultra ? new T.PointLight(0xffad52, 0, 17, 1.53) : new T.PointLight(0xff9f4b, 0, 13, 1.64);
    scene.add(glow);
    // Retain visual events across a quality switch. Geometry is rebuilt on first draw.
    let { bursts = [], shards = [], last = 0 } = history;
    let splinters = [];
    function burst(e, t, reduced) {
        const age = Math.max(0, t - e.time);
        const scale = e.radius / 5.6;
        const fuel = e.code === 'fuel';
        const heat = Math.max(0, 1 - age / (fuel ? 1.37 : 0.91));
        const strength = scale * heat ** 3 * (reduced ? 15 : ultra ? 142 : 79);
        const ceiling = e.ceiling ?? Infinity;
        if (strength > glow.intensity) {
            glow.position.set(e.x, Math.min(ceiling, e.y + 0.64 + age), e.z);
            glow.intensity = strength;
        }
        if (reduced || age > 2.45) return;
        // Ejecta travel in solid angle, with a different arc and cooling
        // time for each fragment. Short ember trails follow the same arc.
        const seed = e.x * 4 + e.z * 7;
        const ground = e.y < 0 ? floorAt(world, e.x, e.z, e.y) : 0;
        for (let i = 0; i < (ultra ? 102 : 59); i++) {
            const angle = i * 2.39996 + seed;
            const variation = ((i * 17) % 43) / 43;
            const spark = i % 3 !== 0;
            const speed = scale * (4.9 + 12.8 * variation) * (spark ? 1 : 0.79);
            const up = 0.14 + (0.84 * ((i * 7) % 31)) / 31;
            const horizontal = speed * Math.sqrt(1 - up * up);
            const vy = speed * up * 0.65 + 1.68;
            const time = age - 0.08 * variation;
            const life = 1.17 + variation * 1.23;
            if (time < 0 || time >= life) continue;
            const size = (spark ? 0.048 : 0.096 + (i % 5) * 0.033) * scale * (1 - time / life);
            const metal = fuel && !spark;
            for (let j = 0; j < (spark && ultra ? 3 : 1); j++) {
                const f = time - j * 0.008;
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
        plaster(s, t, events, t < last || menu || reduced);
        if (t < last || menu) {
            bursts = [];
            shards = [];
            splinters = [];
        }
        last = t;
        glow.intensity = 0;

        if (menu) {
            Object.assign(history, { bursts, shards, last });
            volume([], [], t, reduced);
            return;
        }
        for (const e of events) {
            if (e.type === 'blast') bursts.push(e);
            if (e.type === 'splinter' && !reduced) shards.push(e);
            if (e.type === 'collapse' && !reduced) splinters.push(...e.panes);
            if (e.type === 'glass' && !reduced) {
                // A whole district can lose its windows at once. Spend the
                // particle budget on the closest panes to the active camera.
                const eye = s.camera ?? s.actors[s.player];
                const distance = b => (b.tx - eye.x) ** 2 + (b.tz - eye.z) ** 2;
                splinters.push(...e.panes.slice().sort((a, b) => distance(b) - distance(a)).slice(-8));
            }
            if (e.cut === 'shattered' || e.cut === 'cracked') splinters.push(e);
        }
        splinters = splinters.filter((e) => t - e.time < 1.38).slice(-8);
        if (!reduced)
            for (const e of splinters) {
                const age = Math.max(0, t - e.time);
                for (let j = 0; j < (e.cut === 'shattered' ? 35 : 6); j++) {
                    const angle = j * 2.39996;
                    const depth = e.facing * (0.18 + age * (0.55 + (j % 8) * 0.21));
                    const lateral = Math.cos(angle) * (0.06 + age * 1.95 + (e.width || 0) * 0.41);
                    const y = e.ty + Math.sin(angle * 2) * (e.height || 0) * 0.42 +
                        age * (1.9 + Math.sin(angle) * 2.1) - 5.9 * age * age;
                    if (y < 0.03) continue;
                    const size = (e.width ? 0.044 : 0.025) + (j % 4) * 0.009;
                    voxel(
                        j % 3 ? solid : lights,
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
        volume(bursts, s.debris ?? [], t, reduced, dust);
        if (!reduced) for (const e of shards) splinter(e, t);
        for (const e of bursts) burst(e, t, reduced);
    };
}
