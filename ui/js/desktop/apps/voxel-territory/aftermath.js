import * as T from 'three';
import { impactEffects } from './impact.js';
import { wisps } from './plumes.js';
import { clamp } from './maps.js';

// One bounded set of instances per material. Marks are separate from the
// transient effects so quiet scenes do not upload every old scar every frame.
export function aftermath(scene, world, pool, voxel, solid, lights, ultra, history) {
    const clock = { value: 0 };
    const cuts = pool(1536);
    const impacts = impactEffects(world, pool, voxel, history);
    const smoke = pool(1160),
        dust = pool(768),
        amber = pool(860, true),
        core = pool(624, true);
    const glow = ultra ? new T.PointLight(0xffad52, 0, 17, 1.53) : new T.PointLight(0xff9f4b, 0, 13, 1.64);
    scene.add(glow);
    for (const [mesh, opacity, layer] of [
        [dust, 0.23, 1],
        [smoke, 0.39, 2],
        [amber, 0.41, 3],
        [core, 0.85, 4],
    ]) {
        Object.assign(mesh.material, { transparent: true, opacity, depthWrite: false });
        if (ultra) wisps(mesh, layer, clock);
        mesh.renderOrder = layer;
    }
    const transient = [dust, smoke, amber, core];
    // Retain visual events across a quality switch. Geometry is rebuilt on first draw.
    let { marks = [], bursts = [], last = 0 } = history;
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
        const fade = clamp(1 - age / 3.65, 0, 1);
        const phase = age * 1.1;
        const heat = Math.max(0, 1 - phase);
        const seed = e.x * 4 + e.z * 7;
        if (heat > 0) {
            const strength = scale * heat ** 3 * (reduced ? 18 : ultra ? 159 : 86);
            if (strength > glow.intensity) {
                glow.position.set(e.x, e.y + 0.84, e.z);
                glow.intensity = strength;
            }
        }
        // Expanding irregular skirt of ground dust.
        if (age < 1.38) {
            for (let i = 0; i < 34; i++) {
                const theta = i * 2.39996 + seed;
                const r = (0.6 + (i % 7) * 0.06) * Math.sqrt(age) * e.radius;
                const s = (1.38 - age) * (0.75 + (i % 5) * 0.11) * scale;
                voxel(
                    dust,
                    e.x + Math.cos(theta) * r,
                    e.y + 0.17 + age * 0.47,
                    e.z + Math.sin(theta) * r,
                    s,
                    0.36 * s,
                    s,
                    0xae9174,
                );
            }
        }
        for (let i = 0; i < 84; i++) {
            const angle = i * 2.39996 + seed;
            const dx = Math.cos(angle),
                dz = Math.sin(angle);
            const variation = ((i * 17) % 43) / 43;
            if (heat > 0) {
                const growth = Math.min(1, 0.26 + age * 7);
                const radius = growth * scale * (0.44 + variation * 1.68) * heat ** 0.38;
                const h = scale * (0.3 + (i % 11) * 0.19 + age * (1.9 + (i % 3) * 1.23)) * growth;
                const size = scale * (0.34 + (i % 6) * 0.161) * heat ** 0.52;
                const x = e.x + radius * dx,
                    z = e.z + radius * dz;
                voxel(amber, x, e.y + h, z, size, size * (1.1 + age), size, i % 3 === 0 ? 0xff721d : 0xef4813);
                if (i % 2 === 0)
                    voxel(
                        core,
                        e.x + 0.74 * radius * dx,
                        e.y + 0.82 * h,
                        e.z + 0.74 * radius * dz,
                        size * 0.83,
                        size,
                        size * 0.83,
                        age < 0.13 ? 0xfff8d3 : i % 8 === 0 ? 0xffea99 : i % 6 === 0 ? 0xff8a29 : 0xffbf42,
                    );
            }
            if (age > 0.12 + variation * 0.35) {
                const drift = age * age * 0.25 * scale;
                const r = scale * (0.3 + variation * 1.47 + 0.21 * age);
                const s = scale * (0.61 + (i % 4) * 0.26) * Math.min(1, age * 2.48) * Math.sqrt(fade);
                const y = e.y + scale * (0.46 + (i % 9) * 0.3 + age * (1.1 + variation));
                voxel(
                    smoke,
                    e.x + r * dx + drift,
                    y,
                    e.z + r * dz + age * 0.19,
                    s,
                    s * 1.27,
                    s,
                    i % 3 === 0 ? 0x624f41 : 0x414044,
                );
            }
            if (reduced || age > 1.55) continue;
            const spark = i % 3 === 0;
            const r =
                scale *
                age *
                (ultra ? 1.6 + variation * 7.5 + (spark ? 5.15 : 0) : 1.2 + variation * 5.3 + (spark ? 4.2 : 0));
            const y = e.y + 0.1 + age * (2.5 + (i % 9) * 1.03 + (spark ? 2.4 : 0)) - 8.6 * age * age;
            if (y < 0) continue;
            const size = (spark ? 0.041 : 0.064 + (i % 6) * 0.033) * scale * (1 - age * 0.49);
            voxel(
                spark ? lights : solid,
                e.x + r * dx,
                y,
                e.z + r * dz,
                size,
                size * (spark ? 3.2 : 0.77),
                size,
                spark ? 0xffc763 : i % 2 ? 0x614431 : 0x92725c,
                age * (1 + (i % 8)),
            );
        }
    }
    return (s, t, events, menu, reduced) => {
        let dirty = false;
        impacts(menu ? null : s, t, events, t < last || menu, reduced);
        if (t < last || menu) {
            bursts = [];
            splinters = [];
            marks = [];
            cuts.count = 0;
            broken = -1;
        }
        clock.value = last = t;
        glow.intensity = 0;
        for (const m of transient) m.count = 0;
        if (menu) {
            Object.assign(history, { marks, bursts, last });
            return;
        }
        if (broken !== world.broken.length) {
            broken = world.broken.length;
            marks = marks.filter((e) => e.cover === undefined || !world.fragile[e.cover].gone);
            dirty = true;
        }
        for (const e of events) {
            if (e.type === 'blast') bursts.push(e);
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
                    const lateral = Math.cos(angle) * (0.06 + age * 1.95);
                    const y = e.ty + age * (1.9 + Math.sin(angle) * 2.1) - 5.9 * age * age;
                    if (y < 0.03) continue;
                    const size = 0.025 + (j % 4) * 0.009;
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
        Object.assign(history, { marks, bursts, last });
        for (const e of bursts) burst(e, t, reduced);
        for (const m of transient)
            if (m.count) {
                m.instanceMatrix.needsUpdate = true;
                m.instanceColor.needsUpdate = true;
            }
    };
}
