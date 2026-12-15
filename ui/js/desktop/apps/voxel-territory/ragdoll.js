import { Matrix4, Quaternion, Vector3 } from 'three';
import { atRest, bodyFrom, contactsChanged, dt, simulate, sampleBody } from './dynamics.js';
import { clamp } from './maps.js';

// World-space articulated body. The shoulders and pelvis form a rigid
// cage with the neck and pack. The hands, head, knees and ankles can
// slide, catch against a wall or hang over the edge of a broken floor.
const radii = [0.174, 0.174, 0.176, 0.176, 0.177, 0.14, 0.226,
    0.117, 0.155, 0.104, 0.115, 0.117, 0.155, 0.104, 0.115, 0.098, 0.098, 0.072];
const weights = [6, 6, 5, 5, 4, 7, 4.5, 4, 2.4, 2.3, 1.4, 4, 2.4, 2.3, 1.4, 1.65, 1.65, 1];
const sample = radii.map(() => new Vector3());
const vector = () => new Vector3();
const at = (node, x = 0, y = 0, z = 0) => new Vector3(x, y, z).applyMatrix4(node.matrixWorld);

function capture({ root, body, limbs, head, pack, prop }) {
    root.updateMatrixWorld(true);
    const back = pack.geometry;
    if (!back.boundingBox) back.computeBoundingBox();
    const depth = back.boundingBox.max.z - 0.074, width = back.boundingBox.max.x * 0.76;
    return [
        at(body, -0.108, -0.015), at(body, 0.108, -0.015),
        at(limbs[0].upper), at(limbs[1].upper), at(head), at(body, 0, 0.26, 0.136), at(head, 0, 0.168),
        ...limbs.flatMap(l => [at(l.leg), at(l.boot), at(l.arm), at(l.arm, 0, -0.332)]),
        at(body, -width, 0.407, depth), at(body, width, 0.407, depth),
        at(prop), // Loose equipment can drop through a different opening.
    ];
}

function release(rig, a, stamp, pose, floor, world) {
    // Sample exactly two authored poses. Initial velocity does not depend
    // on whether the first frame arrived at 30, 60 or 144 Hz.
    pose(rig, a, stamp - dt, floor, world.clear);
    const previous = capture(rig);
    pose(rig, a, stamp, floor, world.clear);
    const points = capture(rig);
    const body = bodyFrom(points, radii, weights);
    const { bind } = body;
    for (let i = 0; i < 6; i++) for (let j = 0; j < i; j++) bind(i, j);
    for (const i of [15, 16]) for (let j = 0; j < 6; j++) bind(i, j);
    bind(4, 6, 0.168);
    bind(5, 6, 0.34, 0.54);
    for (let side = 0; side < 2; side++) {
        const k = 7 + side * 4;
        bind(side, k, 0.4);
        bind(k, k + 1, 0.43);
        bind(side, k + 1, 0.255, 0.828);
        bind(side + 2, k, 0.54, 0.895);
        bind(side + 2, k + 2, 0.28);
        bind(k + 2, k + 3, 0.332);
        bind(side + 2, k + 3, 0.17, 0.607);
        bind(5, k + 2, 0.275, 0.69);
        bind(6, k + 3, 0.29, 1.03);
        bind(6, side + 2, 0.25, 0.39);
        bind(5, k + 3, 0.255, 0.91);
    }
    bind(7, 11, 0.226, 0.79);
    bind(8, 12, 0.24, 1.25);
    body.bonds = Float64Array.from(body.bonds);
    body.bind = null;
    const dir = a.fall?.from ?? a.yaw, run = a.fall?.speed || 0;
    for (let i = 0; i < points.length; i++) {
        const v = points[i].sub(previous[i]).multiplyScalar(1 / dt).clampLength(0, 3.8);
        const push = (i >= 7 ? 0.23 : 0.64) * (a.height < 1 ? 0.3 : 1);
        v.x += 0.12 * run * Math.cos(a.yaw) - push * Math.cos(dir);
        v.z += 0.12 * run * Math.sin(a.yaw) - push * Math.sin(dir);
        v.toArray(body.velocity, i * 10);
    }
    body.hit = a.hit;
    body.life = a.life;
    body.direction = dir;
    body.start = body.release = stamp;
    body.woke = 0;
    body.cuts = world.map?.cuts.length;
    return body;
}

const basis = new Matrix4(), right = vector(), up = vector(), forward = vector(), hips = vector();
const axis = vector(), goal = vector(), current = vector(), propPoint = vector();
const inverse = new Quaternion(), desired = new Quaternion(), twist = new Quaternion(), propRotation = new Quaternion();

// Preserve axial twist, including boot and cuff orientation, when fitting
// the rigid voxel segments to the simulated joint positions.
function aim(node, a, b, parent, weight, head = false) {
    goal.subVectors(b, a).normalize().applyQuaternion(inverse.copy(parent).invert());
    axis.set(0, head ? 1 : -1, 0).applyQuaternion(node.quaternion);
    desired.setFromUnitVectors(axis, goal).multiply(node.quaternion);
    node.quaternion.slerp(desired, weight);
}

function fit({ root, body, head, limbs, prop }, weight) {
    inverse.copy(root.quaternion).invert();
    for (const p of sample) p.sub(root.position).applyQuaternion(inverse);
    hips.lerpVectors(sample[0], sample[1], 0.5);
    up.lerpVectors(sample[2], sample[3], 0.5).sub(hips).normalize();
    right.subVectors(sample[3], sample[2]).normalize();
    forward.crossVectors(right, up).normalize();
    right.crossVectors(up, forward).normalize();
    desired.setFromRotationMatrix(basis.makeBasis(right, up, forward));
    propPoint.copy(prop.position).applyQuaternion(body.quaternion).add(body.position).lerp(sample[17], weight);
    propRotation.copy(body.quaternion).multiply(prop.quaternion);
    body.position.lerp(hips.addScaledVector(up, 0.015), weight);
    body.quaternion.slerp(desired, weight);
    inverse.copy(body.quaternion).invert();
    prop.position.copy(propPoint).sub(body.position).applyQuaternion(inverse);
    prop.quaternion.copy(inverse).multiply(propRotation);
    aim(head, sample[4], sample[6], body.quaternion, weight * 0.72, true);
    for (let s = 0; s < 2; s++) {
        const { thigh, leg, arm, upper, boot } = limbs[s], k = 7 + 4 * s;
        thigh.position.lerp(sample[s], weight);
        twist.identity();
        aim(thigh, sample[s], sample[k], twist, weight);
        aim(leg, sample[k], sample[k + 1], thigh.quaternion, weight);
        aim(upper, sample[2 + s], sample[k + 2], body.quaternion, weight);
        twist.copy(body.quaternion).multiply(upper.quaternion);
        aim(arm, sample[k + 2], sample[k + 3], twist, weight);
        // Keep the sole from pitching through the ground on a sliding ankle.
        twist.copy(thigh.quaternion).multiply(leg.quaternion).multiply(boot.quaternion);
        current.set(0, 0, -1).applyQuaternion(twist).applyQuaternion(root.quaternion);
        if (current.y < -0.28) boot.rotation.x += weight * 0.45 * (-0.28 - current.y);
    }
}

export function ragdoll(rig, a, time, ground, clear, map, pose) {
    const floor = ground || flat;
    const start = a.hit + (a.height < 1 ? 0.12 : a.height < 1.6 ? 0.32 : 0.41);
    if (time <= start) {
        rig.fall = null;
        return pose(rig, a, time, ground, clear);
    }
    let b = rig.fall;
    if (!b || b.hit !== a.hit || b.life !== a.life || b.direction !== (a.fall?.from ?? a.yaw) ||
        b.release !== start || time < b.time)
        b = rig.fall = release(rig, a, start, pose, floor, { map, clear });
    // Wake a sleeping body when its support disappears. Don't replay
    // several seconds of rest or change gameplay / revival coordinates.
    if (b.cuts !== map?.cuts.length) {
        b.cuts = map?.cuts.length;
        if (b.sleeping && contactsChanged(b, floor, map)) {
            b.start = time - b.tick * dt;
            b.woke = b.tick;
            b.sleeping = false;
            b.velocity.fill(0);
        }
    }
    b.time = time;
    const frame = Math.max(0, (time - b.start) / dt);
    while (!b.sleeping && b.tick < frame) {
        simulate(b, floor, map, 9, 0.13);
        // A slab can give way while a limb is still moving. Let the body
        // finish the second fall. Bound jitter in a narrow crevice.
        const steps = b.tick - b.woke;
        b.sleeping = steps >= 54 && (atRest(b) || steps >= 240);
    }
    sampleBody(b, sample, Math.min(1, 1 + frame - b.tick));
    pose(rig, a, time, ground, clear);
    const t = clamp((time - start) / 0.22, 0, 1);
    fit(rig, t * t * (3 - 2 * t));
}

const flat = () => 0;
