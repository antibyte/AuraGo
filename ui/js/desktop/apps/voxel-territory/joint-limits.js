import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { clamp } from './maps.js';

// Local -Y runs along a bone. Its swing lives in the XZ tangent plane,
// independently of the twist around the bone. The available sideways
// excursion decreases when the shoulder or hip is already flexed.
const down = new Vector3(0, -1, 0), xAxis = new Vector3(1, 0, 0), yAxis = new Vector3(0, 1, 0);
const swing = new Quaternion(), roll = new Quaternion(), inverse = new Quaternion();
const axis = new Vector3(), delta = new Vector3(), end = new Vector3(), target = new Vector3();
const upper = new Vector3(), lower = new Vector3(), correction = new Quaternion();
const torso = new Quaternion(), basis = new Matrix4(), right = new Vector3(), up = new Vector3(), back = new Vector3();
const knee = 2.43, elbow = 2.51;
const neck = new Euler(0, 0, 0, 'YXZ');
const rollBend = new Quaternion();
const twistLimit = arm => arm ? 1.65 : 0.42;

function swingLimit(q, arm, side) {
    const length = Math.hypot(q.w, q.y), tilt = Math.hypot(q.x, q.z);
    if (tilt < 1e-8) return swing.identity();
    const angle = 2 * Math.atan2(tilt, length);
    const c = length > 1e-8 ? q.w / length : 1, s = length > 1e-8 ? q.y / length : 0;
    const x = (q.x * c + q.z * s) / tilt, z = (q.z * c - q.x * s) / tilt;
    const sagittal = arm ? (x < 0 ? 1.02 : 2.92) : (x < 0 ? 0.53 : 2.23);
    const lateral = arm ? (z * side < 0 ? 0.68 : 2.75) : (z * side < 0 ? 0.30 : 0.98);
    const limit = 1 / Math.hypot(x / sagittal, z / lateral);
    return swing.setFromAxisAngle(axis.set(x, 0, z), Math.min(angle, limit));
}

function axial(q, arm) {
    const sign = q.w < 0 ? -1 : 1;
    const theta = 2 * Math.atan2(sign * q.y, Math.abs(q.w));
    const limit = twistLimit(arm);
    // At a half-turn both signs describe the same pose. Bias toward
    // neutral near that boundary instead of jumping from stop to stop.
    return Math.sign(theta) * Math.min(Math.abs(theta), limit, 2 * (Math.PI - Math.abs(theta)));
}

function constrain(q, arm, side) {
    const angle = axial(q, arm);
    q.copy(swingLimit(q, arm, side)).multiply(roll.setFromAxisAngle(yAxis, angle));
}

// A shortest-path slerp can go straight through the forbidden part of
// the shoulder cone, particularly when reaching from a face-down pose.
function angles(out, q, side, arm) {
    swingLimit(q, arm, side);
    const r = Math.hypot(swing.x, swing.z);
    const scale = r ? 2 * Math.atan2(r, swing.w) / r : 0;
    return out.set(swing.x * scale, axial(q, arm), swing.z * scale);
}

function compose(q, v) {
    axis.set(v.x, 0, v.z);
    const angle = axis.length();
    q.setFromAxisAngle(axis.normalize(), angle).multiply(roll.setFromAxisAngle(yAxis, v.y));
}

export function reachShoulder(q, goal, side, weight) {
    compose(q, angles(upper, q, side, true).lerp(angles(lower, goal, side, true), weight));
}

function hinge(q, low, high) {
    const angle = 2 * Math.atan2(q.x * (q.w < 0 ? -1 : 1), Math.abs(q.w));
    q.setFromAxisAngle(xAxis, clamp(angle, low, high));
}

// Clipping the swing may put the sleeve or boot just below its contact
// plane. Lift the chain as a whole, keeping the hinge in its bend plane.
function supportChain(q, child, vertical, origin, p, k, arm, side, travel = 0.26) {
    const a = arm ? 0.28 : 0.4, b = arm ? 0.332 : 0.43;
    end.copy(down).multiplyScalar(a);
    for (let j = 0; j < 2; j++) {
        if (j) end.addScaledVector(delta.copy(down).applyQuaternion(child), b);
        axis.copy(end).applyQuaternion(q);
        const height = axis.dot(vertical), required = p[k + 10 * j + 4] - origin + (j && !arm ? 0.012 : 0);
        if (height >= required) continue;
        delta.crossVectors(axis, vertical);
        const slope = delta.length();
        if (slope < 1e-5) continue;
        q.premultiply(correction.setFromAxisAngle(delta.normalize(), Math.min(travel, (required - height) / slope)));
        constrain(q, arm, side);
    }
}

// Project after interpolation and help gestures, too. Thighs belong to the
// figure root, whereas upper arms and head already use chest coordinates.
export function limitPose({ root, body, head, limbs, fall }, gesture) {
    // The animation can press a sleeve into the floor during the short
    // handoff or a reach. Fade this extra clearance with the animation.
    const clearance = gesture ?? Math.max(0, 1 - (fall.time - fall.release) / 0.22);
    up.copy(yAxis).applyQuaternion(inverse.copy(root.quaternion).invert());
    inverse.copy(body.quaternion).invert();
    back.copy(up).applyQuaternion(inverse);
    const chest = root.position.y + body.position.dot(up);
    for (const { thigh, leg, boot, upper, arm, sign } of limbs) {
        if (gesture === undefined) {
            thigh.quaternion.premultiply(inverse);
            constrain(thigh.quaternion, false, sign);
            hinge(leg.quaternion, -knee, 0);
            hinge(boot.quaternion, -0.75, 0.42);
            thigh.quaternion.premultiply(body.quaternion);
        }
        constrain(upper.quaternion, true, sign);
        hinge(arm.quaternion, 0, elbow);
        if (clearance > 0) supportChain(upper.quaternion, arm.quaternion, back, chest + upper.position.dot(back),
            fall.p, sign < 0 ? 90 : 130, true, sign, 0.08 * clearance);
    }
    const q = head.quaternion;
    neck.setFromQuaternion(q);
    neck.x = clamp(neck.x, -0.65, 0.83);
    neck.z = clamp(neck.z, -0.54, 0.54);
    q.setFromEuler(neck);
    const tilt = q.angleTo(correction.identity());
    if (tilt > 1.02) q.slerp(correction, 1 - 1.02 / tilt);
}

// Recover one bend plane per chain on the fixed physics clock. Keep it
// continuous through extension, where a wrist alone cannot determine roll.
export function solveLimbs({ p, frames, pivot, wound }) {
    right.fromArray(p, 30).sub(delta.fromArray(p, 20)).normalize();
    up.fromArray(p, 30).add(delta.fromArray(p, 20)).sub(delta.fromArray(p, 0)).sub(delta.fromArray(p, 10));
    back.crossVectors(right, up).normalize();
    if (back.lengthSq() < 0.5) return;
    up.crossVectors(back, right);
    torso.setFromRotationMatrix(basis.makeBasis(right, up, back));
    inverse.copy(torso).invert();
    back.copy(yAxis).applyQuaternion(inverse);
    // When the pelvis is caught on a sill, the arm can reach the same
    // hand position by folding against the wall or by hanging freely.
    // Prefer the latter as the shoulders rotate below the pelvis.
    const hang = pivot ? clamp(-up.y * 1.25, 0, 0.9) : 0;
    for (let i = 0; i < frames.length; i++) {
        const side = i >> 1, arm = i & 1, k = (7 + 4 * side + 2 * arm) * 10;
        const frame = frames[i], q = frame.q;
        frame.last.copy(q);
        frame.lastBend = frame.bend;
        target.fromArray(p, (side + 2 * arm) * 10);
        upper.fromArray(p, k).sub(target).normalize().applyQuaternion(inverse);
        lower.fromArray(p, k + 10).sub(delta.fromArray(p, k)).normalize().applyQuaternion(inverse);
        if (!upper.lengthSq() || !lower.lengthSq()) continue;
        if (arm && hang) {
            axis.copy(down).applyQuaternion(inverse);
            upper.lerp(axis, hang).normalize();
            lower.lerp(axis, hang).normalize();
        }
        const bend = Math.acos(clamp(upper.dot(lower), -1, 1));
        const flexSpeed = arm ? 0.16 : 0.115;
        frame.bend = clamp(clamp(bend, frame.lastBend - flexSpeed, frame.lastBend + flexSpeed), 0, arm ? elbow : knee);
        q.premultiply(inverse);
        frame.local ??= angles(new Vector3(), q, side ? 1 : -1, arm);
        axis.copy(down).applyQuaternion(q);
        q.premultiply(correction.setFromUnitVectors(axis, upper)).normalize();
        const previous = axial(q, arm);
        swingLimit(q, arm, side ? 1 : -1);
        axis.copy(lower).applyQuaternion(correction.copy(swing).invert());
        const turn = arm ? Math.atan2(-axis.x, -axis.z) : Math.atan2(axis.x, axis.z);
        const speed = Math.min(arm ? 0.16 : 0.095, 0.61 * Math.sin(bend));
        const limit = twistLimit(arm);
        const angle = clamp(turn, Math.max(-limit, previous - speed), Math.min(limit, previous + speed));
        q.copy(swing).multiply(roll.setFromAxisAngle(yAxis, angle));
        // Re-aim the entire chain toward the contact when the bend plane
        // was clipped. This shares the error between the hinge and the tip.
        const a = arm ? 0.28 : 0.4, b = arm ? 0.332 : 0.43;
        const flex = arm ? frame.bend : -frame.bend;
        end.set(0, -a - b * Math.cos(flex), -b * Math.sin(flex)).applyQuaternion(q);
        delta.copy(upper).multiplyScalar(a).addScaledVector(lower, b).normalize();
        correction.setFromUnitVectors(end.normalize(), delta);
        q.premultiply(correction);
        const child = rollBend.setFromAxisAngle(xAxis, flex);
        const sign = side ? 1 : -1;
        constrain(q, arm, sign);
        for (let pass = 0; pass < 3; pass++) supportChain(q, child, back, target.y, p, k, arm, sign);
        // Bound travel in the moving chest frame. The line between two
        // legal swing vectors stays inside the cone even over the head.
        // Do not feed this correction back into contact velocities.
        angles(delta, q, sign, arm).sub(frame.local).clampLength(0, arm ? 0.153 : 0.112);
        compose(q, frame.local.add(delta));
        // A knee can fold faster than the hip can turn on a free collapse.
        // Recheck the sole against its contact plane after limiting travel.
        // Carry the correction into the next fixed step to avoid alternating poses.
        if (wound && !arm) {
            supportChain(q, child, back, target.y, p, k, false, sign, 0.114);
            angles(frame.local, q, sign, false);
        }
        q.premultiply(torso);
    }
}
