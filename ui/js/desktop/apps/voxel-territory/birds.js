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
    { count: 3, body: 0x4a3526, wing: 0x3e2c20, tip: 0x241a14, size: 1.9, glide: 0.93 },   // eagles
];

export function flock(w, scene) {
    const kind = kinds[w.index], rnd = random(4211 + w.index), sample = new T.Group(), parts = new Batch();
    parts.box(0, 0, 0, 0.13, 0.13, 0.5, kind.body);
    parts.box(0, 0.03, -0.31, 0.1, 0.1, 0.15, kind.body, 1.1);
    parts.box(0, 0.01, 0.33, 0.17, 0.035, 0.2, kind.tip);
    // The wings are raised. Squeezing them past the body is the whole beat.
    for (const s of [-1, 1]) for (const [x, y, z, width, chord, tint] of [
        [0.15, 0.08, -0.05, 0.2, 0.25, kind.wing], [0.32, 0.18, -0.06, 0.17, 0.23, kind.wing],
        [0.49, 0.27, -0.04, 0.2, 0.2, kind.wing], [0.69, 0.31, 0, 0.22, 0.17, kind.wing],
        [0.89, 0.29, 0.06, 0.21, 0.12, kind.tip],
    ]) parts.box(s * x, y, z, width, 0.055, chord, tint);
    // Below the body the wings are mirrored, so both faces have to be drawn.
    const material = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
    parts.finish(sample, material, false);
    const birds = new T.InstancedMesh(sample.children[0].geometry, material, kind.count);
    birds.name = 'Birds';
    birds.frustumCulled = false;
    birds.castShadow = birds.receiveShadow = false;
    scene.add(birds);
    const pose = new T.Object3D();
    pose.rotation.order = 'YXZ';
    const course = Array.from({ length: kind.count }, () => ({
        radius: 9 + rnd() * 17, height: 19 + rnd() * 9, phase: rnd() * 6.283, pace: 0.82 + rnd() * 0.3,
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
