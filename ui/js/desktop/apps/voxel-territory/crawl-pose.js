import { Euler, Quaternion, Vector3 } from 'three';
import { clamp, wrap } from './maps.js';
import { ease } from './motion.js';
import { crawls, crawlCycle } from './crawl-pace.js';

const v = () => new Vector3(), q = () => new Quaternion();
const down = new Vector3(0, -1, 0), euler = new Euler();
const base = q(), inverse = q(), turn = q(), aim = q(), parent = q(), torso = q(), identity = q();
const dir = v(), pole = v(), pivot = v(), target = v(), palm = v(), tmp = v(), pelvis = v();
const pi = Math.PI;
// Radii at the load-bearing voxel faces of the glove and bent shin.
const grip = 0.075, pad = 0.082;
const mix = (a, b, t) => a + (b - a) * t;

// Express the resting joints in the level frame of the intended crawl.
// The captured rotations of the long bones are absolute within that frame,
// so rolling onto the stomach cannot swing a planted arm under the ground.
function gather(rig, a, c) {
    const { root, body, limbs, prop } = rig;
    inverse.setFromAxisAngle(new Vector3(0, 1, 0), c.yaw + pi / 2);
    base.multiplyQuaternions(inverse, root.quaternion);
    const shift = root.position.clone().sub(tmp.set(c.x, c.y, c.z)).applyQuaternion(inverse);
    const start = {
        start: c.start, life: a.life, hit: a.hit,
        hip: body.position.clone().applyQuaternion(base).add(shift),
        spine: base.clone().multiply(body.quaternion),
        head: rig.head.quaternion.clone(), item: prop.visible,
    };
    start.slot = prop.position.clone().applyQuaternion(start.spine).add(start.hip);
    start.spin = start.spine.clone().multiply(prop.quaternion);
    start.limbs = limbs.map(l => {
        const thigh = base.clone().multiply(l.thigh.quaternion);
        const leg = thigh.clone().multiply(l.leg.quaternion);
        const upper = start.spine.clone().multiply(l.upper.quaternion);
        return {
            hip: l.thigh.position.clone().applyQuaternion(base).add(shift),
            thigh, leg, boot: leg.clone().multiply(l.boot.quaternion),
            upper, arm: upper.clone().multiply(l.arm.quaternion),
            ankle: l.boot.position.clone(), shoulder: l.upper.position.clone(),
            knee: v(), socket: v(),
        };
    });
    return start;
}

// A support stays at the same world location until its transfer starts.
// The opposite hand or knee is already carrying weight before lift-off.
function stepAt(cycle, offset, duty, stride) {
    const t = cycle + offset - Math.floor(cycle + offset);
    const carry = ease(t, duty, 1);
    return { travel: (0.5 * duty - t + carry) * stride, lift: Math.sin(pi * carry) };
}

// Sweep a folded limb around the floor. A direct quaternion blend can
// pass through vertical and flip a floor-constrained knee by 180 degrees.
// Interpolate the bearing, elevation and axial twist independently.
function bone(node, saved, weight, delta, length, low, previous) {
    dir.copy(delta).normalize();
    if (weight < 1 || dir.y * length < low) {
        tmp.copy(down).applyQuaternion(saved);
        const from = Math.atan2(tmp.x, tmp.z);
        const yaw = from + weight * wrap(Math.atan2(dir.x, dir.z) - from);
        const angle = mix(Math.asin(clamp(tmp.y, -1, 1)), Math.asin(clamp(dir.y, -1, 1)), weight);
        const y = Math.max(Math.sin(angle), Math.min(1, low / length));
        const h = Math.sqrt(1 - y * y);
        dir.set(Math.sin(yaw) * h, y, Math.cos(yaw) * h);
        turn.setFromUnitVectors(down, tmp).invert().multiply(saved).slerp(identity, weight);
        aim.setFromUnitVectors(down, dir).multiply(turn);
    } else {
        aim.setFromUnitVectors(down, dir);
    }
    if (previous) node.quaternion.copy(previous).invert().multiply(aim);
    else node.quaternion.copy(aim);
    return dir.y * length;
}

function arms(body, l, saved, blend, x, y, z) {
    const { upper, arm, sign } = l;
    // Solve the fixed first grip in the destination frame while the torso
    // rolls over. Only the ground constraint uses the current shoulder.
    upper.position.set(sign * 0.23, 0.47, 0);
    pivot.copy(upper.position).applyQuaternion(torso).add(pelvis);
    palm.set(x, y, z).sub(pivot);
    upper.position.lerp(saved.shoulder, 1 - blend);
    pivot.copy(upper.position).applyQuaternion(body.quaternion).add(body.position);
    const d = clamp(palm.length(), 0.085, 0.5899);
    palm.normalize();
    pole.set(sign * 0.57, 0, 1);
    pole.addScaledVector(palm, -pole.dot(palm)).normalize();
    const along = (0.28 ** 2 - 0.31 ** 2 + d * d) / (2 * d);
    pole.multiplyScalar(Math.sqrt(Math.max(0, 0.28 ** 2 - along ** 2))).addScaledVector(palm, along);
    target.copy(palm).multiplyScalar(d).sub(pole);
    const elbow = pivot.y + bone(upper, saved.upper, blend, pole, 0.28, 0.09 - pivot.y, body.quaternion);
    parent.copy(aim);
    bone(arm, saved.arm, blend, target, 0.31, grip - elbow, parent);
}

function legs(l, saved, blend, lift, release) {
    const { thigh, leg, boot, sign } = l;
    thigh.position.copy(saved.socket).lerp(saved.hip, 1 - blend);
    target.subVectors(saved.knee, saved.socket);
    const knee = thigh.position.y + bone(thigh, saved.thigh, blend, target, 0.4, pad - thigh.position.y);
    parent.copy(aim);
    const rise = 0.113 + 0.025 * lift - 0.04 * release;
    target.set(sign * (0.033 + 0.04 * lift), rise, Math.sqrt(0.43 ** 2 - rise ** 2));
    bone(leg, saved.leg, blend, target, 0.43, 0.153 - knee, parent);
    boot.position.set(0, -0.43, 0).lerp(saved.ankle, 1 - blend);
    turn.setFromEuler(euler.set(-2.16 - 0.34 * lift - 0.48 * release, sign * 0.18, 0, 'YXZ'));
    boot.quaternion.copy(aim).invert().multiply(turn.slerp(saved.boot, 1 - blend));
}

// Four efforts: an even diagonal gait, a guarded short side, two low
// hurried steps with a catch of breath, and a long reach with a head check.
export function crawlPose(rig, a, time, quiet = false) {
    const { root, body, head, limbs, prop } = rig;
    const c = a.fall.crawl, p = crawls[c.style];
    let b = rig.crawl;
    if (!b || b.life !== a.life || b.hit !== a.hit || b.start !== c.start)
        b = rig.crawl = gather(rig, a, c);
    const cycle = crawlCycle(c, time), distance = cycle * p.stride;
    // Cancel a half-finished roll by easing back to the captured pose.
    // Changing the destination grip mid-roll can reverse the shortest arc.
    const interrupted = c.stop < c.start + p.brace;
    const settle = ease(time, c.stop, Math.max(c.stop + 0.01, c.end));
    const entry = ease(Math.min(time, c.stop) - c.start, 0, p.brace) * (interrupted ? 1 - settle : 1);
    const release = interrupted ? 0 : settle;
    const phase = quiet ? 0 : cycle * 2 * pi;
    const beat = Math.sin(phase), side = p.lead * beat;
    const guard = c.style === 1, low = c.style === 2, reach = c.style === 3;
    const strain = quiet ? 0 : low ? ease(Math.cos(phase / 2), 0.42, 0.98)
        : reach ? ease(cycle, 0.6, 1) * (1 - ease(cycle, 1.16, 1.55)) : 0;
    const shift = (1 - release) * (side * (guard ? 0.075 : 0.043) + (guard ? -0.037 : 0));
    const sway = (1 - release) * (guard ? -0.13 : reach ? 0.15 * beat : 0.07 * side);
    const depth = 0.12 + (low ? 0.06 : 0) + 0.016 * Math.cos(2 * phase) + 0.1 * release;
    root.rotation.set(0, -c.yaw - pi / 2, 0, 'YXZ');
    root.position.set(c.x + Math.cos(c.yaw) * distance, c.y, c.z + Math.sin(c.yaw) * distance);
    if (quiet && time >= c.end && a.fall.slide?.at >= c.end) root.position.set(a.x, a.y, a.z);

    let hips = 0;
    for (const [i, l] of limbs.entries()) {
        const s = b.limbs[i], lead = p.lead === l.sign;
        const knee = stepAt(quiet ? 0 : cycle, (lead ? 0.5 : 0) + (reach ? 0.14 : 0.055), 0.64, p.stride);
        s.lift = knee.lift * (1 - release);
        s.knee.set(l.sign * (0.158 + 0.039 * s.lift), pad + 0.052 * s.lift,
            mix(0.067 - knee.travel, 0.565, release));
        const x = l.sign * 0.11 + shift, z = depth + l.sign * sway * 0.09;
        const h = Math.sqrt(Math.max(0.018, 0.4 ** 2 - (x - s.knee.x) ** 2 - (z - s.knee.z) ** 2));
        s.socket.set(x, s.knee.y + h, z);
        hips += s.socket.y * 0.5;
    }
    const roll = p.lead * 0.17 * Math.sin(pi * entry);
    pelvis.set(shift, hips + 0.009, depth);
    body.position.copy(pelvis).lerp(b.hip, 1 - entry);
    torso.setFromEuler(euler.set(-1.51 + (low ? -0.095 : 0.015) - 0.18 * strain - 0.14 * release,
        sway, -0.078 * side, 'YXZ'));
    body.quaternion.copy(torso).slerp(b.spine, 1 - entry);
    if (roll) body.rotateZ(-roll);
    head.rotation.set(0.79 + 0.105 * Math.cos(2 * phase) - 0.42 * strain - 0.52 * release,
        reach ? 0.55 * strain - 0.12 * beat : 0.14 * side, guard ? -0.18 : -0.057 * side);
    head.quaternion.slerp(b.head, 1 - entry);
    for (const [i, l] of limbs.entries()) {
        const s = b.limbs[i], lead = p.lead === l.sign;
        const hand = stepAt(quiet ? 0 : cycle, lead ? 0 : 0.5, guard && !lead ? 0.72 : 0.59, p.stride);
        const lift = hand.lift * (1 - release);
        const span = guard && !lead ? 0.22 : low ? 0.34 : 0.285;
        const extension = guard && !lead ? 0.28 : reach && lead ? 0.51 : 0.408;
        arms(body, l, s, entry, l.sign * (span + 0.048 * lift + 0.084 * release),
            grip + lift * (guard && !lead ? 0.038 : 0.095),
            mix(-extension - hand.travel, lead ? -0.52 : -0.23, release));
        legs(l, s, entry, s.lift, release);
    }
    // The equipment stays on the ground where it was dropped.
    prop.visible = b.item;
    inverse.copy(body.quaternion).invert();
    prop.position.copy(b.slot).add(tmp.set(0, 0, distance)).sub(body.position).applyQuaternion(inverse);
    prop.quaternion.multiplyQuaternions(inverse, b.spin);
}
