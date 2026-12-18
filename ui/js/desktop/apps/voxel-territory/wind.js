import * as T from 'three';
import { random } from './maps.js';
import { floorAt, clear } from './world.js';
import { volumeMaterial } from './plumes.js';

// A gust is planted on open ground once. After launch it continues in
// world space, even if the viewer turns around or changes soldiers.
export function windDrift(w, scene, field, ultra) {
    const mood = w.site.mood, snow = mood === 'snow', wet = mood === 'rain';
    const dry = mood === 'heat' || mood === 'dusk';
    const rng = random(892 + w.index);
    const count = 6, layers = ultra ? 4 : 3, seeds = new Float32Array(count * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = rng();
    const material = volumeMaterial(scene, field, ultra, new T.Color(w.site.fog), {
        DRIFT: 1, INTERVALS: layers, SAMPLES: ultra ? 3 : 2,
    });
    const u = material.uniforms, matrix = new T.Matrix4();
    u.tint = { value: new T.Color(snow ? 0xe9f5ff : wet ? 0xb9cddd : dry ? 0xf6c783 : 0xbcb7a8) };
    if (mood === 'night') u.tint.value.multiplyScalar(0.52);
    // The box only bounds the ray integration. No solid or point sprites
    // are drawn, including when the spectator crosses the drifting bank.
    const dust = new T.InstancedMesh(new T.BoxGeometry(2, 2, 2), material, count * layers);
    dust.instanceMatrix.setUsage(T.DynamicDrawUsage);
    dust.renderOrder = 4;
    dust.count = 0;
    dust.name = 'Wind drift';
    dust.frustumCulled = false;
    dust.visible = false;
    scene.add(dust);
    const ahead = new T.Vector3();
    let next = 3 + rng() * 6, last = 0, gust;

    function surface(x, z) {
        if (w.site.water && z >= w.site.water) return null;
        const y = floorAt(w, x, z);
        if (y < -0.5 || w.exposure.ceiling(x, z) > y + 0.34 || !clear(w, x, z, y, 0.24, 0.55)) return null;
        return y;
    }
    function start(time, camera) {
        next = time + 10 + rng() * (snow || dry ? 12 : 19);
        camera.getWorldDirection(ahead);
        ahead.y = 0;
        ahead.normalize();
        for (let i = 0; i < 5; i++) {
            const d = 7 + rng() * 10, offset = (rng() - 0.5) * 9;
            const x = camera.position.x + ahead.x * d - ahead.z * offset;
            const z = camera.position.z + ahead.z * d + ahead.x * offset;
            const y = surface(x, z);
            if (y == null) continue;
            return { x, z, y, time, duration: 2.8 + rng() * 1.65, angle: (rng() - 0.5) * 0.9 };
        }
    }
    return (time, camera, reduced) => {
        dust.visible = false;
        dust.count = 0;
        if (time < last) {
            gust = null;
            next = time + 4 + rng() * 4;
        }
        last = time;
        if (reduced || camera.position.y < 0) {
            gust = null;
            return;
        }
        if (time >= next) gust = start(time, camera);
        if (!gust) return;
        const age = time - gust.time;
        const phase = age / gust.duration;
        if (phase >= 1) {
            gust = null;
            return;
        }
        const swell = Math.sin(Math.PI * phase);
        const dx = Math.cos(gust.angle), dz = Math.sin(gust.angle);
        const speed = 9 * (phase - 0.5) + 0.38 * Math.sin(phase * 5.2);
        u.opacity.value = swell * swell * (snow ? 0.29 : wet ? 0.11 : dry ? 0.24 : 0.18);
        if (u.opacity.value < 0.006) return;
        u.seed.value.set(gust.x * 0.17, gust.time % 13, gust.z * 0.23);
        u.axis.value.set(dx, dz);
        u.clock.value = age;
        for (let i = 0; i < seeds.length; i += 4) {
            const run = speed + ((i / 4 + seeds[i]) / count - 0.5) * (4 + 2.6 * phase);
            const side = (seeds[i + 1] - 0.5) * 1.32 + 0.31 * Math.sin(run * 0.93 + phase * 3);
            const x = gust.x + dx * run - dz * side, z = gust.z + dz * run + dx * side;
            const y = surface(x, z);
            if (y == null || Math.abs(y - gust.y) > 0.6) continue;
            const arc = 0.5 + 0.5 * Math.sin(6 * seeds[i + 3] + 8 * phase + 0.72 * run);
            const height = 0.14 + (snow ? 0.34 : 0.28) * swell * (0.23 + 0.77 * arc);
            const width = 1.08 + 0.55 * seeds[i + 2] + phase * 0.4;
            matrix.makeScale(width, height, 0.58 + 0.37 * seeds[i + 1] + phase * 0.24);
            matrix.setPosition(x, y + height * 0.61, z);
            for (let n = 0; n < layers; n++) dust.setMatrixAt(dust.count++, matrix);
        }
        dust.visible = dust.count > 0;
        if (dust.visible) dust.instanceMatrix.needsUpdate = true;
    };
}
