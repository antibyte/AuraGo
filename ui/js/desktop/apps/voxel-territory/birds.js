import * as T from 'three';
import { random } from './maps.js';
import { Batch } from './scenery.js';

// One slow flock above the roofs of each town, in a single instanced draw.
// The birds stay well over every crossing and carry no state of the match.
const kinds = [
    { count: 9, body: 0xe9edf0, wing: 0xc3ccd3, tip: 0x2a2f33, size: 1, glide: 0.72 },     // gulls
    { count: 8, body: 0xf3efe4, wing: 0xd9dcda, tip: 0x33383b, size: 1, glide: 0.75 },
    { count: 13, body: 0x2d2a3a, wing: 0x262433, tip: 0x1d1b28, size: 0.55, glide: 0.35 }, // swifts
    { count: 7, body: 0xe8ebea, wing: 0xe2e4e0, tip: 0x23282a, size: 1.5, glide: 0.85 },   // storks
    { count: 11, body: 0x1d1a20, wing: 0x1a181d, tip: 0x141217, size: 0.9, glide: 0.45 },  // crows
    { count: 8, body: 0x26282e, wing: 0x22252a, tip: 0x17191d, size: 0.9, glide: 0.5 },
    { count: 3, body: 0x4a3526, wing: 0x3e2c20, tip: 0x241a14, size: 1.9, glide: 0.93, rise: 6 }, // eagles
];

// One bird with raised wings, about two metres across. Its head points to -z.
// Squeezing the wings past the body is the whole beat, so they get mirrored
// below it and both faces have to be drawn.
export function wingspan({ body, wing, tip }) {
    const sample = new T.Group(), batch = new Batch();
    // A batch splits its boxes along the 20 m grid. Built around the origin a
    // bird falls into four meshes, and one of them alone is a wing in the sky.
    const middle = 10, box = (x, y, z, ...rest) => batch.box(x + middle, y, z + middle, ...rest);
    box(0, 0, 0, 0.13, 0.13, 0.5, body);
    box(0, 0.03, -0.31, 0.1, 0.1, 0.15, body, 1.1);
    box(0, 0.01, 0.33, 0.17, 0.035, 0.2, tip);
    // Every step reaches down to the one before. Seen from the side a gap
    // would turn the wing into loose slats.
    for (const s of [-1, 1]) for (const [x, y, z, width, height, chord, tint] of [
        [0.15, 0.08, -0.05, 0.2, 0.055, 0.25, wing], [0.32, 0.154, -0.06, 0.17, 0.108, 0.23, wing],
        [0.49, 0.249, -0.04, 0.2, 0.098, 0.2, wing], [0.69, 0.31, 0, 0.22, 0.055, 0.17, wing],
        [0.89, 0.29, 0.06, 0.21, 0.055, 0.12, tip],
    ]) box(s * x, y, z, width, height, chord, tint);
    const material = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
    batch.finish(sample, material, false);
    return { shape: sample.children[0].geometry.translate(-middle, 0, -middle), material };
}

export function flock(w, scene) {
    const kind = kinds[w.index], rnd = random(4211 + w.index), { shape, material } = wingspan(kind);
    const birds = new T.InstancedMesh(shape, material, kind.count);
    birds.name = 'Birds';
    birds.frustumCulled = false;
    birds.castShadow = birds.receiveShadow = false;
    scene.add(birds);
    // Only one thing in a town reaches into the circles: the twin belfries or the landmark.
    const pose = new T.Object3D(), nave = w.cathedral;
    const [towerX, towerZ, berth] = nave ? [nave.x, nave.tower.z, 8] : [...w.site.landmark.slice(0, 2), 5];
    pose.rotation.order = 'YXZ';
    const course = Array.from({ length: kind.count }, () => ({
        radius: 9 + rnd() * 17, height: 19 + (kind.rise ?? 0) + rnd() * 9, phase: rnd() * 6.283, pace: 0.82 + rnd() * 0.3,
        beat: 7 + rnd() * 3, offset: rnd() * 9, dx: rnd() * 14 - 7, dz: rnd() * 12 - 6,
    }));
    return (time, reduced, visible) => {
        birds.visible = visible && !reduced;
        if (!birds.visible) return;
        for (const [i, c] of course.entries()) {
            const speed = 5.4 / Math.sqrt(kind.size) * c.pace / c.radius, a = c.phase + time * speed;
            // The whole flock drifts over the town while each bird keeps circling.
            pose.position.set(Math.sin(time * 0.021 + w.index) * 26 + c.dx + Math.cos(a) * c.radius,
                c.height + Math.sin(time * 0.23 + c.offset) * 1.6,
                Math.cos(time * 0.017) * 15 + c.dz + Math.sin(a) * c.radius);
            const dx = pose.position.x - towerX, dz = pose.position.z - towerZ, near = Math.hypot(dx, dz) || 1;
            const wide = Math.hypot(near, berth) / near;
            pose.position.x = towerX + dx * wide;
            pose.position.z = towerZ + dz * wide;
            pose.rotation.set(0, Math.PI - a, -0.36);
            const resting = Math.sin(time * 0.47 + c.offset * 3) < kind.glide * 2 - 1;
            const beat = resting ? 0.7 : 0.42 + 0.95 * Math.sin(time * c.beat + c.offset);
            pose.scale.set(kind.size, kind.size * (Math.abs(beat) < 0.12 ? 0.12 : beat), kind.size);
            pose.updateMatrix();
            birds.setMatrixAt(i, pose.matrix);
        }
        birds.instanceMatrix.needsUpdate = true;
    };
}
