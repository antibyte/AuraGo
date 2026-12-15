import { Matrix4, Vector3 } from 'three';
import { bodyFrom, dt, sampleBody, simulate } from './dynamics.js';
import { floorAt } from './world.js';
import { fallRate } from './falling-blocks.js';

// Retain the authoritative sweep through the first hit. Closely follow
// large chunks afterwards with eight weighted corners and all diagonals.
// Small chips keep the inexpensive analytical bounce.
export function chooseChunks(chunks, budget) {
    if (!budget) return 0;
    const largest = [];
    for (const b of chunks) {
        const volume = b.w * b.h * b.d;
        if (volume < 0.035 || b.impact < 0.18 || Math.min(b.w, b.d, b.h) < 0.095) continue;
        if (largest.length >= budget && largest.at(-1).volume >= volume) continue;
        let i = largest.length;
        while (i && largest[i - 1].volume < volume) i--;
        largest.splice(i, 0, { b, volume });
        if (largest.length > budget) largest.pop();
    }
    for (const { b } of largest) b.rigid = true;
    return largest.length;
}

const corners = Array.from({ length: 8 }, () => new Vector3());
const right = new Vector3(), up = new Vector3(), depth = new Vector3();
const basis = new Matrix4(), velocity = new Vector3(), omega = new Vector3();

function landingBody(b, node, whole) {
    const radius = 0.038;
    const points = corners.map((_, i) => new Vector3(
        (i & 1 ? 1 : -1) * (b.w / 2 - radius),
        (i & 2 ? 1 : -1) * (b.h / 2 - radius),
        (i & 4 ? 1 : -1) * (b.d / 2 - radius),
    ).applyQuaternion(node.quaternion).add(node.position));
    const body = bodyFrom(points, Array(8).fill(radius), Array(8).fill(1));
    body.friction = 0.43;
    omega.set(b.vz, b.spin, -b.vx).multiplyScalar(Math.min(3, b.impact * (whole ? 2.82 : 2)));
    for (let i = 0; i < 8; i++) {
        for (let j = 0; j < i; j++) body.bind(i, j);
        velocity.subVectors(points[i], node.position).crossVectors(omega, velocity);
        velocity.x += b.vx;
        velocity.z += b.vz;
        velocity.y -= 2 * fallRate * b.impact;
        velocity.toArray(body.velocity, i * 10);
    }
    body.bonds = Float64Array.from(body.bonds);
    body.bind = null;
    return body;
}

export function tumble(b, node, age, whole, world) {
    const frame = age / dt;
    if (!b.body || frame + 1 < b.body.tick) {
        const tip = b.impact ** 2 * (whole ? 0.57 : 1);
        node.position.set(b.x + b.impact * b.vx, b.floor, b.z + b.impact * b.vz);
        node.rotation.set(tip * b.vz, tip * b.spin, -tip * b.vx);
        b.body = landingBody(b, node, whole);
    }
    const body = b.body;
    const ground = world ? (x, z, y) => floorAt(world, x, z, y) : () => b.floor - b.h / 2;
    while (body.tick < frame) simulate(body, ground, world, 5, 0.25);
    sampleBody(body, corners, 1 + frame - body.tick);
    node.position.set(0, 0, 0);
    right.set(0, 0, 0);
    up.set(0, 0, 0);
    for (const [i, p] of corners.entries()) {
        node.position.add(p);
        right.addScaledVector(p, i & 1 ? 1 : -1);
        up.addScaledVector(p, i & 2 ? 1 : -1);
    }
    node.position.multiplyScalar(0.125);
    right.normalize();
    depth.crossVectors(right, up).normalize();
    up.crossVectors(depth, right).normalize();
    node.quaternion.setFromRotationMatrix(basis.makeBasis(right, up, depth));
}
