import * as T from 'three';
import { random } from './maps.js';
import { floorAt, clear } from './world.js';

// A gust is planted on open ground once. After launch it continues in
// world space, even if the viewer turns around or changes soldiers.
export function windDrift(w, scene) {
    const mood = w.site.mood, snow = mood === 'snow', wet = mood === 'rain';
    const dry = mood === 'heat' || mood === 'dusk';
    const rng = random(892 + w.index);
    const count = 168, seeds = new Float32Array(count * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = rng();
    const geometry = new T.BufferGeometry();
    const positions = new T.BufferAttribute(new Float32Array(count * 3), 3).setUsage(T.DynamicDrawUsage);
    geometry.setAttribute('position', positions);
    const material = new T.PointsMaterial({
        color: snow ? 0xf1f9ff : wet ? 0xb9cddd : dry ? 0xf6c783 : 0xbcb7a8,
        size: snow ? 0.091 : 0.078, transparent: true, opacity: 0, depthWrite: false,
    });
    const dust = new T.Points(geometry, material);
    dust.name = 'Wind drift';
    dust.frustumCulled = false;
    dust.visible = false;
    scene.add(dust);
    const ahead = new T.Vector3();
    let next = 3 + rng() * 6, last = 0, gust;

    function surface(x, z) {
        if (w.site.water && z >= w.site.water) return null;
        const y = floorAt(w, x, z, 0, true);
        if (w.exposure.ceiling(x, z) > y + 0.34 || !clear(w, x, z, y, 0.13, 0.55)) return null;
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
        const u = (time - gust.time) / gust.duration;
        if (u >= 1) {
            gust = null;
            return;
        }
        const swell = Math.sin(Math.PI * u);
        const dx = Math.cos(gust.angle), dz = Math.sin(gust.angle);
        const speed = 9 * (u - 0.5) + 0.38 * Math.sin(u * 5.2);
        let used = 0;
        for (let i = 0; i < seeds.length; i += 4) {
            const run = speed + (seeds[i] - 0.5) * (4 + 3 * u) + u * seeds[i + 3];
            const side = (seeds[i + 1] - 0.5) * 1.65 + 0.29 * Math.sin(run * 1.1 + u * 3);
            const x = gust.x + dx * run - dz * side, z = gust.z + dz * run + dx * side;
            const y = surface(x, z);
            if (y == null || Math.abs(y - gust.y) > 0.6) continue;
            const arc = 0.5 + 0.5 * Math.sin(6 * seeds[i + 3] + 8 * u + 0.72 * run);
            positions.setXYZ(used++, x, y + 0.026 + seeds[i + 2] ** 2 * (0.08 + 0.38 * swell * arc), z);
        }
        material.opacity = swell * swell * (snow ? 0.42 : wet ? 0.19 : 0.33);
        geometry.setDrawRange(0, used);
        positions.needsUpdate = true;
        dust.visible = !!used;
    };
}
