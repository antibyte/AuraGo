import * as T from 'three';
import { random, clamp } from './maps.js';
import { clear, floorAt } from './world.js';

// Breath in the cold, snow blown off the summits, drops bursting on the
// ground and the beam of the lighthouse. Soft sprites that only draw: the
// match never reads them. Reduced motion leaves only the beam, standing still.

// A point cloud has one size and one opacity, so a puff grows and fades by
// moving through a few clouds. Both renderers keep a single small draw each.
function puffs(scene, color, steps, limit) {
    const side = 32, pixels = new Uint8Array(side * side * 4);
    for (let i = 0; i < side * side; i++) {
        const u = (i % side + 0.5) / side * 2 - 1, v = (Math.floor(i / side) + 0.5) / side * 2 - 1;
        const soft = Math.max(0, 1 - u * u - v * v);
        pixels.set([255, 255, 255, 255 * soft * soft], i * 4);
    }
    // WebGPU has round sprites of its own. Only WebGL reads this disc.
    const disc = new T.DataTexture(pixels, side, side);
    disc.needsUpdate = true;
    const clouds = steps.map(([size, opacity]) => {
        const geometry = new T.BufferGeometry(), points = new Float32Array(limit * 3);
        geometry.setAttribute('position', new T.BufferAttribute(points, 3).setUsage(T.DynamicDrawUsage));
        geometry.setDrawRange(0, 0);
        const cloud = new T.Points(geometry, new T.PointsMaterial({ color, size, opacity, map: disc, transparent: true, depthWrite: false }));
        cloud.frustumCulled = false;
        scene.add(cloud);
        return { cloud, geometry, points, opacity, count: 0 };
    });
    return {
        add(age, x, y, z) {
            const c = clouds[Math.min(steps.length - 1, Math.floor(age * steps.length))];
            if (c.count < limit) c.points.set([x, y, z], 3 * c.count++);
        },
        flush(strength = 1) {
            for (const c of clouds) {
                c.cloud.material.opacity = c.opacity * strength;
                c.geometry.setDrawRange(0, c.count);
                c.cloud.visible = c.count > 0;
                if (c.count) c.geometry.attributes.position.needsUpdate = true;
                c.count = 0;
            }
        },
    };
}

// One cloud of breath stays where it left the mouth and drifts off.
function breath(scene, inView) {
    const steps = [[0.09, 0.08], [0.15, 0.085], [0.22, 0.065], [0.3, 0.045], [0.39, 0.026], [0.47, 0.012]];
    const cloud = puffs(scene, 0xe4eef8, steps, 64);
    // Breath right before the eyes, the own included, has to stay a hint.
    const near = puffs(scene, 0xe4eef8, steps.map(([size, opacity]) => [size * 1.15, opacity * 0.4]), 24);
    const last = new Map();
    return (s, time, eye, active) => {
        for (const a of active && s?.actors || []) {
            if (!(a.hp > 0) || a.hidden || (a.x - eye.x) ** 2 + (a.z - eye.z) ** 2 > 26 ** 2) continue;
            let b = last.get(a.id);
            if (!b) last.set(a.id, b = { at: -9, next: 0, x: a.x, z: a.z });
            if (time < b.at) b.next = 0;
            if (time >= b.next) {
                const own = a.id === s.player && Math.hypot(eye.x - a.x, eye.z - a.z) < 0.6;
                const pace = Math.hypot(a.x - b.x, a.z - b.z) / Math.max(0.1, time - b.at);
                const reach = own ? 0.5 : 0.24, drop = own ? 0.42 : 0.2, top = a.y + a.height;
                Object.assign(b, {
                    at: time, x: a.x, z: a.z, own,
                    // Running and wounds make a soldier pant.
                    next: time + (pace > 2.4 ? 1.35 : 2.6) * (a.hp < a.max * 0.45 ? 0.72 : 1) + (a.id * 0.37) % 0.6,
                    px: a.x + Math.cos(a.yaw) * reach, py: top - drop, pz: a.z + Math.sin(a.yaw) * reach,
                    dx: Math.cos(a.yaw), dz: Math.sin(a.yaw),
                });
            }
            const age = (time - b.at) / 1.15;
            if (age >= 1 || !inView(b.px, b.py, b.pz, 0.6)) continue;
            const close = (b.px - eye.x) ** 2 + (b.pz - eye.z) ** 2 < 2.4 ** 2;
            for (let i = 0; i < 5; i++) {
                const k = clamp(age * (1.15 - i * 0.1), 0, 0.999), far = (1 - (1 - k) ** 2) * (0.42 - i * 0.07);
                const side = Math.sin(i * 2.4 + a.id) * 0.1 * k;
                (close ? near : cloud).add(k, b.px + b.dx * far - b.dz * side,
                    b.py + (b.own ? 0.04 : 0.2) * k * k + Math.cos(i * 1.7 + a.id) * 0.06 * k, b.pz + b.dz * far + b.dx * side);
            }
        }
        cloud.flush();
        near.flush();
    };
}

// The wind tears snow off the highest ledges of the skyline and blows around
// the valley: seen from along the wind a plume would shrink to a white ball.
function spindrift(w, scene, inView) {
    const peaks = [], rnd = random(6044 + w.index);
    // Near summits count more: in the distance a plume melts into the haze.
    const rank = ([x, y, z]) => y - 0.16 * Math.hypot(x, z);
    for (const [x, y, z] of [...w.summits].sort((a, b) => rank(b) - rank(a))) {
        if (peaks.length === 9) break;
        if (peaks.every(p => Math.hypot(p.x - x, p.z - z) > 11)) {
            const d = Math.hypot(x, z);
            peaks.push({ x, y, z, dx: -z / d, dz: x / d, seed: rnd() * 40, pace: 0.09 + rnd() * 0.05 });
        }
    }
    const veil = puffs(scene, 0xcbd8e6, [[3, 0.05], [4.4, 0.09], [6, 0.1], [8, 0.085], [10.5, 0.06], [13, 0.03]], 48);
    return (s, time, eye, active, camera, rays) => {
        for (const p of active ? peaks : []) {
            // Gusts come and go on every summit at a different time.
            const gust = 0.5 + 0.5 * Math.sin(time * 0.23 + p.seed);
            if (!inView(p.x + p.dx * 7, p.y, p.z + p.dz * 7, 14)) continue;
            // Close enough together that no single puff can be made out.
            for (let i = 0; i < 20; i++) {
                const k = (time * p.pace + i / 20 + p.seed) % 1, reach = 7 + 9 * gust;
                // Spread along the crest from the start, or the source glares.
                const crest = Math.sin(i * 2.4 + p.seed) * 1.9;
                veil.add(k, p.x + p.dx * (k * reach + crest), p.y - 0.15 + Math.sin(i * 1.9 + p.seed) * 0.5 * k - k * k * 2.4,
                    p.z + p.dz * (k * reach + crest));
            }
        }
        // Ray-traced frames are exposed for a darker sky.
        veil.flush(rays ? 0.35 : 1);
    };
}

// Rings already spread in the puddles. These are the crowns of the drops on
// open ground, never under a roof or an awning.
function splashes(w, scene) {
    const rnd = random(2719), spray = puffs(scene, 0xdbe8f2, [[0.03, 0.5], [0.036, 0.42], [0.034, 0.22]], 140), ahead = new T.Vector3();
    const drops = Array.from({ length: 52 }, () => ({ at: -9 }));
    let last = 0;
    return (s, time, eye, active, camera) => {
        // Each one lasts for a few frames, so only those ahead are worth drawing.
        camera.getWorldDirection(ahead);
        const heading = Math.atan2(ahead.z, ahead.x);
        for (const d of active ? drops : []) {
            if (time < last) d.at = -9;
            if (time - d.at > 0.17) {
                // Most land right in front of the boots where they can be seen.
                const a = heading + (rnd() - 0.5) * 2.3, r = 1 + rnd() ** 1.4 * 11;
                d.x = eye.x + Math.cos(a) * r;
                d.z = eye.z + Math.sin(a) * r;
                d.at = time - rnd() * 0.05;
                d.turn = rnd() * 6.283;
                const ground = floorAt(w, d.x, d.z, eye.y), cover = w.exposure.ceiling(d.x, d.z);
                // The cover map rounds to 40 cm: only open ground is exact.
                d.y = cover > 0.3 || ground < -0.3 || d.z > (w.site.water ?? 40) || !clear(w, d.x, d.z, ground, 0.05, 0.3) ? null : ground;
            }
            if (d.y == null || d.y > eye.y) continue;
            const k = clamp((time - d.at) / 0.17, 0, 0.999);
            for (let i = 0; i < 4; i++) {
                const a = i * 1.571 + d.turn, out = (0.02 + 0.07 * k) * (1 + 0.4 * Math.sin(a * 3));
                spray.add(k, d.x + Math.cos(a) * out, d.y + 0.015 + (0.22 + 0.1 * Math.cos(a * 3)) * k * (1 - k), d.z + Math.sin(a) * out);
            }
        }
        last = time;
        spray.flush();
    };
}

// Nested cones add up to a beam that is dense at the lens and frays out. Each
// one fades to nothing at its far end, and the long ones are narrow: open ends
// and edges at equal angles would show as hard discs and lines in the haze.
// Whoever it sweeps across looks into the lamp for a moment.
function beam(w, scene) {
    const [x, z] = w.site.landmark, lengths = Array.from({ length: 10 }, (_, i) => 9 * 1.3 ** i), transform = new T.Matrix4();
    const cone = new T.ConeGeometry(1, 1, 20, 3, true).translate(0, -0.5, 0), { position } = cone.attributes;
    const fade = Array.from({ length: position.count * 3 }, (_, i) => (1 + position.getY(Math.floor(i / 3))) ** 1.4);
    cone.setAttribute('color', new T.Float32BufferAttribute(fade, 3));
    cone.rotateZ(Math.PI / 2);
    const light = new T.InstancedMesh(cone, new T.MeshBasicMaterial({
        color: 0xffe2a4, vertexColors: true, transparent: true, opacity: 0.0135, blending: T.AdditiveBlending, depthWrite: false, fog: false,
    }), lengths.length);
    light.name = 'Lighthouse beam';
    light.frustumCulled = false;
    light.renderOrder = 3;
    lengths.forEach((length, i) => {
        const width = 0.3 + length * (0.11 - i * 0.008);
        light.setMatrixAt(i, transform.makeScale(length, width, width));
    });
    light.position.set(x, 20.4, z);
    scene.add(light);
    const glare = puffs(scene, 0xffe2a4, [[9, 0.12], [13, 0.24], [18, 0.4]], 1);
    return (time, eye, reduced, visible, rays) => {
        light.material.opacity = rays ? 0.018 : 0.032;
        light.visible = visible && !w.landmark.gone;
        const turn = light.rotation.y = reduced ? 0 : time * 0.64;
        const dx = eye.x - x, dz = eye.z - z, d = Math.hypot(dx, dz) || 1;
        const facing = (dx * Math.cos(turn) - dz * Math.sin(turn)) / d;
        // Ahead of the lamp room, which would cover the middle of the glow.
        if (light.visible && !reduced && facing > 0.96) glare.add(clamp((facing - 0.96) * 25, 0, 0.999), x + dx / d * 3, 20.4, z + dz / d * 3);
        glare.flush(rays ? 0.6 : 1);
    };
}

export function vapour(w, scene, inView) {
    const { mood, landmark } = w.site, lamp = landmark[2] === 'light' ? beam(w, scene) : null;
    const chill = mood === 'snow' ? breath(scene, inView) : null;
    const open = mood === 'snow' ? spindrift(w, scene, inView) : mood === 'rain' ? splashes(w, scene) : null;
    return (s, time, camera, reduced, rays) => {
        const eye = camera.position, above = eye.y >= 0;
        lamp?.(time, eye, reduced, above, rays);
        chill?.(s, time, eye, !reduced);
        open?.(s, time, eye, !reduced && above, camera, rays);
    };
}
