import * as T from 'three';
import { impactEffects } from './impact.js';
import { blastVolumes } from './plumes.js';
import { fallingMasonry } from './collapse-view.js';
import { clamp } from './maps.js';
import { floorAt } from './world.js';

// One bounded set of instances per material. Marks are separate from the
// transient effects so quiet scenes do not upload every old scar every frame.
export function aftermath(scene, world, pool, voxel, solid, lights, ultra, history, field) {
    const volume = blastVolumes(scene, world, field, ultra);
    const collapse = fallingMasonry(pool, history, world);
    const cuts = pool(1536);
    const impacts = impactEffects(world, pool, voxel, history);
    const glow = ultra ? new T.PointLight(0xffad52, 0, 17, 1.53) : new T.PointLight(0xff9f4b, 0, 13, 1.64);
    scene.add(glow);
    // Retain visual events across a quality switch. Geometry is rebuilt on first draw.
    let { marks = [], bursts = [], shards = [], last = 0 } = history;
    let broken = -1,
        splinters = [];
    function scar(e) {
        const { tx: x, ty: y, tz: z, surface, axis, facing } = e;
        const wood = surface === 'crate' || surface === 'prop' || surface === 'landing';
        const metal = surface === 'vehicle' || surface === 'gate';
        const size = 0.092 + (e.wear || 0) * 0.087;
        const lift =
            surface === 'panel'
                ? 0.02
                : surface === 'crate'
                  ? 0.027
                  : surface === 'landing'
                    ? 0.022
                    : surface === 'vehicle'
                      ? 0.038
                      : 0.009;
        const plate = (u, v, r, h, c) => {
            const q = lift + h;
            const thick = lift + 0.009;
            if (axis === 0) voxel(cuts, x + q * facing, y + u, z + v, thick, r, r, c);
            if (axis === 1) voxel(cuts, x + u, y + q * facing, z + v, r, thick, r, c);
            if (axis === 2) voxel(cuts, x + u, y + v, z + q * facing, r, r, thick, c);
        };
        plate(0, 0, size, 0, wood ? 0xd4a15f : metal ? 0xa9aea2 : 0xc9ae91);
        plate(0.004, -0.003, size * 0.68, 0.003, 0x302a27);
        plate(Math.sin(x * 5 + z) * size * 0.57, size * 0.42, size * 0.39, 0.002, wood ? 0x724728 : 0x665848);
    }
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
        let dirty = false;
        impacts(menu ? null : s, t, events, t < last || menu, reduced);
        const dust = collapse(events, t, t < last || menu || reduced);
        if (t < last || menu) {
            bursts = [];
            shards = [];
            splinters = [];
            marks = [];
            cuts.count = 0;
            broken = -1;
        }
        last = t;
        glow.intensity = 0;

        if (menu) {
            Object.assign(history, { marks, bursts, shards, last });
            volume([], [], t, reduced);
            return;
        }
        if (broken !== world.broken.length) {
            broken = world.broken.length;
            marks = marks.filter((e) => e.cover === undefined || !world.fragile[e.cover].gone);
            dirty = true;
        }
        for (const e of events) {
            if (e.type === 'blast') bursts.push(e);
            if (e.type === 'splinter' && !reduced) shards.push(e);
            if (e.type === 'collapse' && !reduced) splinters.push(...e.panes);
            if (e.cut === 'shattered' || e.cut === 'cracked') splinters.push(e);
            if (e.type === 'shot' && !e.cut && e.surface && (e.cover === undefined || !world.fragile[e.cover].gone)) {
                marks.push(e);
                dirty = true;
            }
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
        if (dirty) {
            if (marks.length > 512) marks = marks.slice(-512);
            cuts.count = 0;
            for (const e of marks) scar(e);
            cuts.instanceMatrix.needsUpdate = true;
            if (cuts.instanceColor) cuts.instanceColor.needsUpdate = true;
        }
        bursts = bursts.filter((e) => t - e.time < 3.65).slice(-12);
        shards = shards.filter((e) => t - e.time < 2.1).slice(-9);
        Object.assign(history, { marks, bursts, shards, last });
        volume(bursts, s.debris ?? [], t, reduced, dust);
        if (!reduced) for (const e of shards) splinter(e, t);
        for (const e of bursts) burst(e, t, reduced);
    };
}
