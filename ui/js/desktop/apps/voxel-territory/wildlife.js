import * as T from 'three';
import { random, clamp } from './maps.js';
import { clear, floorAt } from './world.js';
import { Batch } from './scenery.js';
import { groundMap } from './verges.js';
import { wingspan } from './birds.js';

// Small animals that react to the match but never take part in it. They read
// the snapshot of this window only, so nobody learns more from them than from
// the picture itself. Off under reduced motion and below ground.
const birds = [
    { body: 0xe9edf0, wing: 0xb9c3cb, tip: 0x2a2f33, neck: 0xe9edf0, size: 1.35, groups: 4 }, // gulls
    { body: 0x9a7350, wing: 0x7a5638, tip: 0x463325, neck: 0xb99a74, size: 0.85, groups: 4 }, // sparrows
    { body: 0x8a8f9b, wing: 0xa4a9b3, tip: 0x3c404a, neck: 0x4d6b66, size: 1.1, groups: 5 },  // pigeons
    { body: 0x8f8a86, wing: 0x77726f, tip: 0x34302f, neck: 0x5b6b5c, size: 1.1, groups: 4 },
    { body: 0x1f1d24, wing: 0x1b1a20, tip: 0x131217, neck: 0x24222a, size: 1.4, groups: 4 },  // crows
    { body: 0x8a8f9b, wing: 0xa4a9b3, tip: 0x3c404a, neck: 0x4f6a72, size: 1.1, groups: 4 },
    { body: 0x1f2026, wing: 0x1b1c22, tip: 0x131418, neck: 0x26272e, size: 1.4, groups: 3, rise: 8 },  // choughs
];
const smooth = k => k * k * (3 - 2 * k), mix = (a, b, k) => a + (b - a) * k;
const hash = n => {
    const v = Math.sin(n * 127.1) * 43758.5453;
    return v - Math.floor(v);
};

function standing({ body, wing, tip, neck }) {
    const sample = new T.Group(), batch = new Batch(), middle = 10;
    const box = (x, y, z, ...rest) => batch.box(x + middle, y, z + middle, ...rest);
    box(0, 0.118, 0.005, 0.1, 0.092, 0.2, body);
    box(0, 0.152, -0.085, 0.078, 0.095, 0.07, neck);
    box(0, 0.208, -0.112, 0.066, 0.066, 0.075, neck, 1.06);
    box(0, 0.203, -0.168, 0.022, 0.02, 0.045, 0xc8923c);
    box(0, 0.13, 0.15, 0.07, 0.026, 0.13, tip);
    for (const s of [-1, 1]) {
        box(s * 0.055, 0.13, 0.025, 0.02, 0.07, 0.19, wing);
        box(s * 0.055, 0.128, 0.128, 0.018, 0.04, 0.05, tip);
        box(s * 0.027, 0.036, 0, 0.014, 0.075, 0.014, 0xa8553c);
    }
    batch.finish(sample, new T.MeshLambertMaterial({ vertexColors: true }));
    sample.children[0].geometry.translate(-middle, 0, -middle);
    return sample.children[0];
}

// Flocks that peck in quiet corners, scatter when anybody walks or shoots
// close by, circle above the roofs and settle again where it is calm.
function streetBirds(w, scene, inView) {
    const kind = birds[w.index], rnd = random(8123 + w.index * 37), places = [];
    for (let i = 0; i < 900 && places.length < kind.groups + 5; i++) {
        const x = rnd() * 106 - 53, z = rnd() * 70 - 35;
        if (z > (w.site.water ?? 40) - 2.5 || floorAt(w, x, z) !== 0 || !clear(w, x, z, 0, 1.3, 1.2) ||
            w.exposure.ceiling(x, z) > 0.3 ||
            places.some(p => Math.hypot(p.x - x, p.z - z) < 13)) continue;
        places.push({ x, z });
    }
    const perched = standing(kind), { shape, material } = wingspan(kind), capacity = kind.groups * 8;
    const ground = new T.InstancedMesh(perched.geometry, perched.material, capacity);
    const air = new T.InstancedMesh(shape, material, capacity);
    ground.name = 'Street birds';
    air.name = 'Flushed birds';
    ground.castShadow = true;
    for (const m of [ground, air]) {
        m.frustumCulled = false;
        m.instanceMatrix.setUsage(T.DynamicDrawUsage);
        m.count = 0;
        scene.add(m);
    }
    const groups = places.slice(0, kind.groups).map((place, n) => ({
        place, from: place, up: 0, down: -9, glide: 2.9, away: [1, 0],
        birds: Array.from({ length: 4 + Math.floor(rnd() * 5) }, (_, i) => ({
            seed: n * 31 + i * 7.3 + 1, x: (rnd() - 0.5) * 2.3, z: (rnd() - 0.5) * 2.3, late: rnd() * 0.3,
            pace: 1.5 + rnd() * 1.6,
        })),
    }));
    const pose = new T.Object3D(), at = [0, 0, 0], was = [0, 0, 0];
    pose.rotation.order = 'YXZ';
    // A hop every few seconds between places around the middle of the flock.
    function walk(b, place, time, out) {
        const step = time / b.pace + b.seed, n = Math.floor(step), k = smooth(clamp((step - n) * b.pace / 0.34, 0, 1));
        const x0 = b.x + hash(n * 1.7 + b.seed) * 0.9, z0 = b.z + hash(n * 2.9 + b.seed) * 0.9;
        const x1 = b.x + hash((n + 1) * 1.7 + b.seed) * 0.9, z1 = b.z + hash((n + 1) * 2.9 + b.seed) * 0.9;
        out[0] = place.x + mix(x0, x1, k) - 0.45;
        out[1] = Math.sin(k * Math.PI) * 0.05;
        out[2] = place.z + mix(z0, z1, k) - 0.45;
        b.yaw = Math.atan2(x0 - x1, z0 - z1);
        // Two or three quick pecks after the hop, then a look around.
        const rest = (step - n) * b.pace - 0.5;
        b.peck = hash(n + b.seed * 3) < 0.62 && rest > 0 && rest < 1.1 ? Math.max(0, Math.sin(rest * 11.4)) : 0;
    }
    function circle(b, g, time, out) {
        const a = b.seed + time * (0.72 + 0.1 * (b.seed % 3)) * (g.birds[0].seed % 2 > 1 ? 1 : -1);
        const r = 6.5 + (b.seed * 1.9) % 5;
        out[0] = g.from.x + g.away[0] * 9 + Math.cos(a) * r;
        out[1] = 14.5 + (kind.rise ?? 0) + (b.seed * 2.3) % 4 + Math.sin(time * 0.8 + b.seed);
        out[2] = g.from.z + g.away[1] * 9 + Math.sin(a) * r;
    }
    const low = [0, 0, 0], high = [0, 0, 0];
    function position(b, g, time, out) {
        const settled = time - g.down - b.late;
        if (!g.up) {
            walk(b, g.place, time, out);
            if (settled >= g.glide) return false;
            circle(b, g, time, high);
            const k = clamp(settled / g.glide, 0, 1), level = smooth(k);
            for (const i of [0, 2]) out[i] = mix(high[i], out[i], level);
            out[1] = mix(high[1], out[1], k * k * (1.7 - 0.7 * k));
            return true;
        }
        const k = clamp((time - g.up - b.late) / 2.3, 0, 1);
        walk(b, g.from, g.up, low);
        circle(b, g, time, high);
        for (const i of [0, 2]) out[i] = mix(low[i], high[i], smooth(k));
        out[1] = mix(low[1], high[1], 1 - (1 - k) ** 2);
        return k > 0;
    }
    const calm = (s, place, r) => !s?.actors.some(a => a.hp > 0 && !a.hidden && a.y < 2.6 && a.y > -0.5 &&
        (a.x - place.x) ** 2 + (a.z - place.z) ** 2 < r * r);
    // Away from the trouble, but along a street rather than into a wall.
    function escape({ x, z }, heading) {
        for (const turn of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, 3.1]) {
            const dx = Math.cos(heading + turn), dz = Math.sin(heading + turn);
            if ([0.15, 0.3, 0.45, 0.6, 0.8].every(k => clear(w, x + dx * 9 * smooth(k), z + dz * 9 * smooth(k), 14 * (1 - (1 - k) ** 2), 1.1, 1)))
                return [dx, dz];
        }
        return [Math.cos(heading), Math.sin(heading)];
    }
    function flush(g, time, x, z) {
        g.from = g.place;
        g.away = escape(g.place, Math.atan2(g.place.z - z, g.place.x - x));
        g.up = time;
        g.back = time + 15 + hash(time + g.place.x) * 12;
    }
    let last = 0;
    return (s, time, events, reduced, visible) => {
        ground.visible = air.visible = visible && !reduced;
        ground.count = air.count = 0;
        if (time < last) for (const g of groups) Object.assign(g, { up: 0, down: -9 });
        last = time;
        if (!ground.visible) return;
        for (const g of groups) {
            if (!g.up && time - g.down > g.glide + 0.4) {
                const { x, z } = g.place;
                for (const a of s?.actors ?? [])
                    if (!g.up && a.hp > 0 && !a.hidden && a.y < 2.6 && a.y > -0.5 && (a.x - x) ** 2 + (a.z - z) ** 2 < 4.4 ** 2) flush(g, time, a.x, a.z);
                for (const e of events) {
                    if (g.up) break;
                    const reach = e.type === 'blast' || e.type === 'collapse' ? 34 : e.type === 'shot' ? 9 : 0;
                    if (reach && Math.hypot(e.x - x, e.z - z) < reach) flush(g, time, e.x, e.z);
                    else if (e.type === 'shot' && Math.hypot(e.tx - x, e.tz - z) < 5) flush(g, time, e.tx, e.tz);
                }
            } else if (g.up && time > g.back) {
                const next = places[Math.floor(hash(time) * places.length)];
                if (groups.some(o => o !== g && o.place === next) || !calm(s, next, 9) ||
                    floorAt(w, next.x, next.z) !== 0 || !clear(w, next.x, next.z, 0, 1.3, 1.2)) g.back = time + 2;
                else Object.assign(g, { place: next, up: 0, down: time,
                    glide: clamp(Math.hypot(next.x - g.from.x, next.z - g.from.z) / 9, 2.9, 7) });
            }
            for (const b of g.birds) {
                const flying = position(b, g, time, at);
                if (!inView(at[0], at[1], at[2], 0.5)) continue;
                pose.position.fromArray(at);
                if (flying) {
                    position(b, g, time - 0.06, was);
                    const dx = at[0] - was[0], dy = at[1] - was[1], dz = at[2] - was[2];
                    const effort = clamp(dy / 0.06 / 4, 0, 1), beat = time * mix(13, 31, effort) + b.seed * 5;
                    pose.rotation.set(clamp(Math.atan2(dy, Math.hypot(dx, dz)), -0.5, 0.7), Math.atan2(-dx, -dz), 0);
                    const lift = 0.3 + 1.1 * Math.sin(beat);
                    pose.scale.set(0.37, 0.37 * (Math.abs(lift) < 0.12 ? 0.12 : lift), 0.37).multiplyScalar(kind.size);
                    pose.updateMatrix();
                    air.setMatrixAt(air.count++, pose.matrix);
                } else {
                    pose.rotation.set(-0.62 * b.peck, b.yaw, 0);
                    pose.scale.setScalar(kind.size);
                    pose.updateMatrix();
                    ground.setMatrixAt(ground.count++, pose.matrix);
                }
            }
        }
        ground.instanceMatrix.needsUpdate = air.instanceMatrix.needsUpdate = true;
    };
}

function cloudOf(scene, count, options) {
    const geometry = new T.BufferGeometry(), points = new Float32Array(count * 3);
    geometry.setAttribute('position', new T.BufferAttribute(points, 3).setUsage(T.DynamicDrawUsage));
    const cloud = new T.Points(geometry, new T.PointsMaterial({ transparent: true, depthWrite: false, ...options }));
    cloud.frustumCulled = false;
    scene.add(cloud);
    return { cloud, points, show(n) {
        geometry.setDrawRange(0, n);
        geometry.attributes.position.needsUpdate = true;
    } };
}

// Moths around burning lamps, fireflies over the beds, butterflies by day.
function insects(w, scene, inView) {
    const rnd = random(3307 + w.index), parts = [], dusk = w.index === 2, night = w.index === 0 || w.index === 4;
    const tufts = groundMap(w.index).details.filter(d => d.tuft);
    const beds = count => Array.from({ length: tufts.length ? count : 0 }, () => {
        const d = tufts[Math.floor(rnd() * tufts.length)];
        return { x: d.x, z: d.z, seed: rnd() * 60 };
    });
    if (night || dusk) {
        const limit = 48, moths = cloudOf(scene, limit, { color: 0xffe6bd, size: 0.06, opacity: 0.85 });
        parts.push(moths.cloud);
        moths.update = (time, eye) => {
            let n = 0;
            for (const [i, [x, y, z]] of w.lights.entries()) {
                if (y < 0 || n > limit - 3 || (x - eye.x) ** 2 + (z - eye.z) ** 2 > 24 ** 2 || !inView(x, y, z, 0.8)) continue;
                for (let j = 0; j < 3; j++) {
                    const a = i * 4.1 + j * 2.1, r = 0.3 + 0.16 * Math.sin(time * 1.9 + a * 3);
                    moths.points.set([x + Math.cos(time * (3.1 + j * 0.7) + a) * r + 0.05 * Math.sin(time * 23 + a),
                        y + 0.02 + Math.sin(time * (2.3 + j) + a * 2) * 0.24,
                        z + Math.sin(time * (2.7 + j * 0.9) + a) * r], n++ * 3);
                }
            }
            moths.show(n);
        };
        moths.cloud.userData.update = moths.update;
    }
    if (w.index === 0 || dusk) {
        const flies = beds(34), glow = cloudOf(scene, flies.length || 1, { color: new T.Color(1.5, 2.1, 0.45), size: 0.12, opacity: 0.8 });
        parts.push(glow.cloud);
        glow.cloud.userData.update = time => {
            let n = 0;
            for (const f of flies) {
                // Each one glows for a second and goes dark for two.
                if (Math.sin(time * 1.9 + f.seed * 7) < 0.35) continue;
                glow.points.set([f.x + Math.sin(time * 0.31 + f.seed) * 1.7, 0.55 + 0.4 * Math.sin(time * 0.47 + f.seed * 2),
                    f.z + Math.cos(time * 0.27 + f.seed * 1.3) * 1.7], n++ * 3);
            }
            glow.show(n);
        };
    }
    if (w.index === 1 || dusk) {
        const sample = new T.Group(), batch = new Batch();
        for (const s of [-1, 1]) {
            batch.box(10 + s * 0.026, 0.014, 9.99, 0.042, 0.008, 0.07, 0xffffff);
            batch.box(10 + s * 0.06, 0.036, 9.985, 0.032, 0.008, 0.055, 0xffffff, 0.72);
            batch.box(10 + s * 0.03, 0.016, 10.045, 0.04, 0.008, 0.045, 0xffffff, 0.86);
        }
        batch.box(10, 0, 10, 0.012, 0.014, 0.1, 0x2c221c);
        batch.finish(sample, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }), false);
        const list = beds(16), wings = new T.InstancedMesh(sample.children[0].geometry.translate(-10, 0, -10), sample.children[0].material, 16);
        const tints = [0xf1d34b, 0xf6efe0, 0xe2812f, 0x6fa7d8].map(c => new T.Color(c)), pose = new T.Object3D();
        wings.frustumCulled = false;
        list.forEach((_, i) => wings.setColorAt(i, tints[i % 4]));
        wings.count = list.length;
        scene.add(wings);
        parts.push(wings);
        wings.userData.update = time => {
            for (const [i, b] of list.entries()) {
                const t = time * 0.42 + b.seed, x = b.x + Math.sin(t) * 2.1 + 0.4 * Math.sin(t * 3.1), z = b.z + Math.cos(t * 0.83) * 2.1;
                pose.position.set(x, 0.75 + 0.35 * Math.sin(t * 2.3) + 0.07 * Math.sin(time * 9 + b.seed), z);
                pose.rotation.y = Math.atan2(-(2.1 * Math.cos(t) + 1.24 * Math.cos(t * 3.1)), 1.74 * Math.sin(t * 0.83));
                const beat = 0.7 + 1.5 * Math.sin(time * 15 + b.seed * 9);
                pose.scale.set(1.25, Math.abs(beat) < 0.1 ? 0.1 : beat * 1.25, 1.25);
                pose.updateMatrix();
                wings.setMatrixAt(i, pose.matrix);
            }
            wings.instanceMatrix.needsUpdate = true;
        };
    }
    return (time, eye, reduced, visible) => {
        for (const part of parts) {
            part.visible = visible && !reduced;
            if (part.visible) part.userData.update(time, eye);
        }
    };
}

export function wildlife(w, scene, inView) {
    const flocks = streetBirds(w, scene, inView), swarms = insects(w, scene, inView);
    return (s, time, camera, events, reduced) => {
        const visible = camera.position.y >= 0;
        flocks(s, time, events, reduced, visible);
        swarms(time, camera.position, reduced, visible);
    };
}
