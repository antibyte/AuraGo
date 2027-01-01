import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { clamp, wrap } from './maps.js';
import { dt } from './dynamics.js';
import { ease } from './motion.js';
import { orientBoot, plantLeg } from './footwork.js';
import { limitPose, reachShoulder } from './joint-limits.js';

const plane = new Matrix4(), normal = new Vector3(), lateral = new Vector3(), neutral = new Quaternion();
const mix = (x, y, t) => x + (y - x) * t;
const pulse = (t, a, b, c, d) => ease(t, a, b) * (1 - ease(t, c, d));
const up = new Vector3(0, 1, 0), down = new Vector3(0, -1, 0);
const euler = new Euler(), rotation = new Quaternion(), inverse = new Quaternion(), twist = new Quaternion();
const axis = new Vector3(), along = new Vector3(), pole = new Vector3(), shoulder = new Vector3();
const wrist = new Vector3(), propPoint = new Vector3(), propTurn = new Quaternion();
const variant = a => ((a.id ?? 0) + (a.life ?? 0) * 2 + (a.deaths ?? 0)) & 3;

// Rebase loose equipment around torso motion so a help gesture leaves it
// where the body solver put it. Only the displayed joints are changed.
function itemInRoot({ body, prop }) {
    propPoint.copy(prop.position).applyQuaternion(body.quaternion).add(body.position);
    propTurn.multiplyQuaternions(body.quaternion, prop.quaternion);
}
function attachItem({ body, prop }) {
    inverse.copy(body.quaternion).invert();
    prop.position.subVectors(propPoint, body.position).applyQuaternion(inverse);
    prop.quaternion.multiplyQuaternions(inverse, propTurn);
}

// Solve to the centre of the glove, with the elbow outside the ribcage.
// All targets are in the figure root's coordinates.
function reach(body, limb, goal, weight, tilt = body.quaternion) {
    const { upper, arm, sign } = limb;
    shoulder.copy(upper.position).applyQuaternion(tilt).add(body.position);
    along.subVectors(goal, shoulder);
    const d = clamp(along.length(), 0.19, 0.596);
    along.normalize();
    pole.set(sign * 0.94, -0.37, 0.68);
    pole.addScaledVector(along, -pole.dot(along)).normalize();
    const l = (0.28 ** 2 - 0.32 ** 2 + d * d) / (2 * d);
    pole.multiplyScalar(Math.sqrt(Math.max(0, 0.28 ** 2 - l * l))).addScaledVector(along, l);
    // Set the upper arm's roll from the bend plane. This keeps the
    // forearm folding about the elbow even for a hand above the shoulder.
    lateral.crossVectors(pole, along);
    if (lateral.lengthSq() < 1e-10) return;
    lateral.normalize();
    axis.copy(pole).normalize().negate();
    normal.crossVectors(lateral, axis);
    rotation.setFromRotationMatrix(plane.makeBasis(lateral, axis, normal)).premultiply(inverse.copy(tilt).invert());
    if (tilt === body.quaternion) upper.quaternion.slerp(rotation, weight);
    else reachShoulder(upper.quaternion, rotation, sign, weight);
    const bend = Math.acos(clamp((d * d - 0.28 ** 2 - 0.32 ** 2) / (2 * 0.28 * 0.32), -1, 1));
    arm.quaternion.slerp(rotation.setFromAxisAngle(axis.set(1, 0, 0), bend), weight);
}

const vertical = new Vector3(), spine = new Vector3(), side = new Vector3();
const forward = new Vector3(), lift = new Quaternion();

// Only confirmed hits on an already wounded actor carry the "down" zone.
// The last one can end the revive window before the renderer sees it.
export function woundedHit(rig, a, time, events, reduced) {
    let hits = rig.flinches;
    if (hits && (hits.life !== a.life || hits.hit !== a.hit || time < hits.time || a.hp || reduced))
        hits = rig.flinches = null;
    if (a.hp || reduced || !a.fall || a.fall.overrun) return;
    const duration = 0.25;
    if (events) for (const e of events) {
        if (e.type !== 'shot' || e.code !== 'down' || !e.hit || e.victim !== a.id ||
            e.time < a.hit || time - e.time >= duration) continue;
        hits ??= rig.flinches = { life: a.life, hit: a.hit, shots: [] };
        if (hits.shots.some(s => s.at === e.time && s.id === e.id)) continue;
        const x = e.tx - e.x, z = e.tz - e.z;
        const length = Math.max(0.01, Math.hypot(x, z));
        hits.shots.push({ at: e.time, id: e.id, x: x / length, z: z / length });
    }
    if (!hits) return;
    hits.time = time;
    // Sample on the match clock, including events queued ahead of the
    // interpolated frame. A burst can overlap without building up velocity.
    along.set(0, 0, 0);
    for (let i = hits.shots.length - 1; i >= 0; i--) {
        const shot = hits.shots[i], age = time - shot.at;
        if (age >= duration) {
            hits.shots.splice(i, 1);
            continue;
        }
        const w = pulse(age, 0, 0.045, 0.062, duration);
        along.x += shot.x * w;
        along.y += w;
        along.z += shot.z * w;
    }
    if (!hits.shots.length) rig.flinches = null;
    if (!along.y) return;
    const { body, root } = rig;
    const weight = Math.min(1.2, along.y);
    // Lift away from the floor even when the shot travels along the spine.
    // The shot selects the direction, not how much of the twitch is visible.
    along.y *= 1.6;
    along.applyQuaternion(inverse.copy(root.quaternion).invert());
    spine.copy(up).applyQuaternion(body.quaternion);
    axis.crossVectors(spine, along);
    if (axis.lengthSq() < 1e-12) return;
    // Pivot at the hips after solving contacts. Leave held supports, joint
    // velocities and the dropped weapon unchanged, including during bursts.
    const angle = weight * (rig.fall?.sleeping ? 0.145 : 0.106);
    itemInRoot(rig);
    body.quaternion.premultiply(lift.setFromAxisAngle(axis.normalize(), angle));
    attachItem(rig);
}

export function woundedMotion(rig, a, time) {
    const { fall, root, body, head, limbs } = rig;
    if (a.hp || !(a.down > time) || !fall) return;
    // Keep an unfinished help gesture continuous on a secondary impact
    // or a support cut. Fade the overlay without feeding it into physics.
    const blend = fall.sleeping ? 1 : fall.wakeTime === undefined ? 0 : 1 - ease(time - fall.wakeTime, 0, 0.19);
    if (!blend) return;
    // Use the physical rest tick, including after a second impact. No render
    // history, random calls or audio callbacks are needed to reproduce a pose.
    const rest = fall.sleeping ? fall.start + fall.tick * dt : fall.lastRest;
    const age = time - rest;
    if (age <= 0) return;
    const seed = variant(a);
    // Sample a fixed rhythm per injury so a late observer sees the same effort.
    const phase = ((a.id ?? 0) * 0.618 + rest * 0.73 + seed * 0.17) % 1;
    const period = 5.1 + 1.65 * phase;
    const cycle = Math.floor(age / period);
    const style = (seed + cycle) & 3;
    const strain = (phase + cycle * 0.382) % 1;
    const tired = strain > 0.55;
    const t = (age - cycle * period - 0.38 - 0.66 * strain) / (0.97 + style * 0.065 + 0.16 * strain);
    // The lower body is drawn first. Keep its idle motion quiet through
    // the next sample and ease it back in once the weight has gone.
    const unloaded = fall.pinnedAt === undefined ? 1 : ease(time - fall.pinnedAt, 0.12, 0.55);
    if (!unloaded) return;
    const fade = unloaded * blend * ease(age, 0, 0.64) * ease(a.down - time, 0, 0.6);
    const breath = (0.53 - 0.47 * Math.cos((2.8 + phase) * age + 0.46 * Math.sin(age))) * fade;
    // The hand loses strength first. The braced shoulder and head follow.
    const brace = pulse(t, 0.04, 0.79, 1.33, tired ? 2.04 : 2.55) * fade;
    const look = pulse(t, 0, 0.52, tired ? 1.27 : 1.58, tired ? 1.92 : 2.41) * fade;
    const release = tired ? 1.14 : 1.36 + strain * 0.4;
    const wave = pulse(t, 0.37, 1.04, release, release + (tired ? 0.48 : 0.78)) * fade;
    vertical.copy(up).applyQuaternion(inverse.copy(root.quaternion).invert());
    spine.copy(up).applyQuaternion(body.quaternion);
    if (Math.abs(spine.dot(vertical)) > 0.82) return;
    side.set(1, 0, 0).applyQuaternion(body.quaternion);
    const bank = side.dot(vertical);
    // Favour the free arm when resting on a shoulder.
    const hand = Math.abs(bank) > 0.36 ? Math.sign(bank) :
        fall.room[0] !== fall.room[1] ? (fall.room[1] ? 1 : -1) : style & 1 ? 1 : -1;
    const effort = style === 0 ? ease(forward.crossVectors(side, spine).dot(vertical), 0.68, 0.93) : 0;
    const angle = style === 2 ? 0.155 : 0.245 + 0.08 * effort;
    const hinge = spine.cross(vertical).normalize();
    if (brace > 0) {
        const free = limbs[hand > 0 ? 1 : 0], support = limbs[hand > 0 ? 0 : 1];
        // Solve the arms at full extension. Blending towards this fixed pose
        // avoids switching arcs when the torso rolls past a half-turn.
        const raised = lift.setFromAxisAngle(hinge, angle).multiply(body.quaternion);
        wrist.set(0, -0.32, 0).applyQuaternion(support.arm.quaternion).add(support.arm.position)
            .applyQuaternion(support.upper.quaternion).add(support.upper.position)
            .applyQuaternion(body.quaternion).add(body.position);
        if (fall.room[hand > 0 ? 0 : 1]) reach(body, support, wrist, brace, raised);
        if (wave > 0 && fall.room[hand > 0 ? 1 : 0]) {
            const second = !tired && strain < 0.3 ? pulse(t, 1, 1.2, 1.24, 1.47) : 0;
            const amount = wave * (1 - 0.22 * second - 0.025 * strain * (1 + Math.sin(17 * t)));
            if (forward.copy(vertical).applyQuaternion(inverse.copy(raised).invert()).z > 0.52) {
                // Face down, sweep outside the shoulder. Turn the elbow towards
                // the head on a long reach and let the forearm unfold last.
                const ahead = style === 0 || style === 3;
                if (ahead) axis.set(style === 0 ? -0.41 : -0.56, 0, hand * (style === 0 ? 2.48 : 2.24));
                else axis.set(-0.82, 0, hand * (1.39 + 0.075 * style));
                const swing = axis.length();
                rotation.setFromAxisAngle(axis.normalize(), swing)
                    .multiply(twist.setFromAxisAngle(up, hand * (ahead ? -1.59 : 1.59)));
                reachShoulder(free.upper.quaternion, rotation, hand, amount);
                // Keep the glove clear while the bent-arm signal rolls through palm down.
                const bend = ahead ? 0.84 - (style === 0 ? 0.47 : 0.28) * pulse(t, 0.76, 1.23, 1.33, 1.89)
                    : (1.05 + style * 0.14) * amount * amount;
                free.arm.quaternion.slerp(rotation.setFromAxisAngle(axis.set(1, 0, 0), bend), amount);
            } else {
                forward.crossVectors(side, vertical).normalize();
                wrist.copy(free.upper.position).applyQuaternion(raised).add(body.position)
                    .addScaledVector(vertical, style === 2 ? 0.245 : style === 3 ? 0.32 : 0.39)
                    .addScaledVector(side, hand * (style === 3 ? 0.27 : 0.105))
                    .addScaledVector(forward, style === 2 ? -0.35 : -0.21);
                reach(body, free, wrist, amount, raised);
            }
        }
    }
    itemInRoot(rig);
    body.quaternion.premultiply(lift.setFromAxisAngle(hinge, angle * brace + 0.015 * breath));
    // The chin leads the effort. Keep nod direction correct face up or down.
    hinge.applyQuaternion(inverse.copy(body.quaternion).invert());
    head.quaternion.premultiply(rotation.setFromAxisAngle(hinge, (0.24 + 0.12 * effort) * look + 0.011 * breath));
    head.rotateY(-hand * look * (style === 3 ? 0.39 : 0.18));
    const angleToRest = head.quaternion.angleTo(neutral);
    if (angleToRest > 1.16) head.quaternion.slerp(neutral, 1 - 1.16 / angleToRest);
    attachItem(rig);
    limitPose(rig, fade);
}

// Distinct effort curves: a lateral elbow roll, a quick step through, a
// two-handed squat and a slower rise with a second push off the front knee.
const rises = [
    { seconds: 1.48, lead: -1, bank: 0.41, gather: 0.42, push: 0.54, step: 0.65 },
    { seconds: 1.23, lead: 1, bank: 0.16, gather: 0.32, push: 0.44, step: 0.56 },
    { seconds: 1.39, lead: -1, bank: 0.07, gather: 0.39, push: 0.51, step: 0.60, squat: true },
    { seconds: 1.68, lead: 1, bank: 0.33, gather: 0.38, push: 0.61, step: 0.70, heave: true },
];
const ankle = { sole: new Quaternion() }, sole = new Quaternion();
const hip = new Vector3(), goal = new Vector3();

// The moving target can pass the antipode of the lying pose. Use the
// remaining arc from the last sample, including when a frame is held.
function approach(joint, last, amount, previous) {
    if (amount < 1) joint.slerp(last, (1 - amount) / (1 - previous));
    last.copy(joint);
}
const position = new Vector3(), pelvis = new Vector3();

// Prevent the knee or ankle from swinging through the floor while changing
// from an arbitrary ragdoll bend plane to the kneeling solution.
function aboveFloor(node, parent, length, minRise, track, delta) {
    along.copy(down).applyQuaternion(node.quaternion);
    if (parent) along.applyQuaternion(parent);
    if (!track && along.y * length >= minRise) return;
    const y = Math.max(along.y, Math.min(0.99, minRise / length));
    const radius = Math.sqrt(Math.max(0, 1 - y * y));
    let heading = Math.atan2(along.x, along.z);
    if (track) {
        // A near-vertical shin can cross the pole between frames. Follow the
        // floor in a bounded arc instead of snapping to the opposite side.
        const last = track.heading ?? heading;
        const turn = 5.25 * delta / Math.max(0.01, length * radius);
        heading = last + clamp(wrap(heading - last), -turn, turn);
        track.heading = heading;
    }
    axis.set(Math.sin(heading) * radius, y, Math.cos(heading) * radius);
    if (parent) {
        inverse.copy(parent).invert();
        along.applyQuaternion(inverse);
        axis.applyQuaternion(inverse);
    }
    node.quaternion.premultiply(rotation.setFromUnitVectors(along, axis));
}

// Interpolating two valid world orientations independently can still
// close the joint too far. Limit flexion without counting axial roll.
function limitBend(q, max, last, delta) {
    // Approach the edge of the cone from the previous bend. Otherwise
    // a fully folded solution could jump across the pole in one frame.
    q.copy(last.rotateTowards(q, delta * 16));
    axis.copy(down).applyQuaternion(q);
    const bend = Math.acos(clamp(-axis.y, -1, 1));
    if (bend <= max) return;
    axis.cross(down);
    if (axis.lengthSq() < 1e-10) axis.set(1, 0, 0);
    q.premultiply(rotation.setFromAxisAngle(axis.normalize(), bend - max)).normalize();
    last.copy(q);
}

function foldedLeg(limb, saved, profile, back, t, weight, ground, delta) {
    const { sign, thigh, leg, boot, foot } = limb;
    const lead = sign === profile.lead;
    const gather = profile.gather + (lead ? 0 : 0.1);
    const fold = ease(t, lead ? 0.035 : 0.125, gather);
    const pass = ease(t, lead ? 0.74 : profile.step, lead ? 0.97 : 0.9);
    const toe = !lead && !profile.squat;
    const pitch = toe ? -1.02 : 0;
    const x = sign * (lead ? 0.196 : profile.squat ? 0.25 : 0.18);
    const z = lead ? (profile.squat ? -0.185 : -0.29) : toe ? (back ? 0.37 : 0.49) : -0.03;
    const step = Math.sin(pass * Math.PI) * (lead ? 0.053 : 0.12);
    ankle.sole.setFromEuler(euler.set(pitch, -sign * 0.17, 0, 'YXZ')).slerp(foot.sole, pass);
    position.set(0, 0.079, 0).applyQuaternion(ankle.sole);
    const arc = Math.sin(fold * Math.PI);
    ankle.rx = mix(x + position.x, foot.rx, pass);
    ankle.ry = mix(ground + 0.02 - 0.2 * Math.sin(pitch) + position.y, foot.ry, pass) + step;
    ankle.rz = mix(z + position.z, foot.rz, pass);
    // Bring the heel under the hip in an outward arc before the push.
    hip.set(sign * 0.111 + pelvis.x, pelvis.y, pelvis.z).lerp(saved.hip, 1 - ease(t, 0, 0.31));
    goal.set(ankle.rx, ankle.ry, ankle.rz).lerp(saved.ankle, 1 - fold);
    ankle.rx = goal.x + sign * arc * (back ? 0.11 : 0.21);
    ankle.ry = goal.y + arc * 0.055;
    ankle.rz = goal.z;
    if (saved.tread && weight > 0) {
        // The turning heel can pass several cut columns during one
        // stride. Step onto each tread without snapping the whole chain.
        const target = Math.max(0, saved.tread(ankle.rx, ankle.rz) - ground);
        saved.step = clamp(target, saved.step - 2.4 * delta, saved.step + 3.2 * delta);
        ground += saved.step * weight;
        ankle.ry = Math.max(ankle.ry, ground + 0.099);
    }
    thigh.position.lerp(hip, weight);
    plantLeg(limb, ankle, 0.13 + 0.25 * weight + arc, (1 - fold) * 0.91);
    twist.multiplyQuaternions(thigh.quaternion, leg.quaternion);
    approach(thigh.quaternion, saved.thigh, fold, saved.fold);
    approach(twist, saved.leg, fold, saved.fold);
    leg.quaternion.copy(thigh.quaternion).invert().multiply(twist);
    saved.fold = fold;
    sole.copy(saved.sole).slerp(ankle.sole, fold);
    const margin = weight * ease(t, 0, 0.19);
    aboveFloor(thigh, null, 0.4, ground + 0.112 * margin - thigh.position.y,
        saved.kneeTrack, delta * (1 + 4 * ease(t, 0.44, 0.8)));
    // A hanging foot travels the combined arc of thigh and shin as the
    // hips rise. Ease both segments into the gather before taking a step.
    const follow = delta * (9 + 1.4 * ease(t, 0.15, 0.42) + 9.6 * ease(t, 0.46, 0.94));
    saved.femur.rotateTowards(thigh.quaternion, follow);
    thigh.quaternion.copy(saved.femur);
    const kneeY = thigh.position.y + 0.4 * axis.copy(down).applyQuaternion(thigh.quaternion).y;
    const localUp = axis.copy(up).applyQuaternion(inverse.copy(sole).invert());
    const clearance = 0.08 * Math.abs(localUp.x) + Math.max(0.099 * localUp.y, -0.021 * localUp.y)
        + Math.max(0.20 * localUp.z, -0.10 * localUp.z);
    // Release the turn limit as the regular stride takes over.
    const stride = delta * (1 + 2 * ease(t, 0.5, 0.9));
    aboveFloor(leg, thigh.quaternion, 0.38, ground + clearance * margin - kneeY, saved, stride);
    twist.multiplyQuaternions(thigh.quaternion, leg.quaternion);
    saved.shin.rotateTowards(twist, follow);
    leg.quaternion.copy(thigh.quaternion).invert().multiply(saved.shin);
    limitBend(leg.quaternion, 2.53, saved.knee, stride);
    orientBoot(limb, sole);
    const turn = boot.quaternion.angleTo(neutral);
    if (turn > 0.93) boot.quaternion.slerp(neutral, weight * (1 - 0.93 / turn));
    saved.heel.rotateTowards(boot.quaternion, delta * (9 + 45 * (1 - weight)));
    boot.quaternion.copy(saved.heel);
    boot.position.lerp(saved.boot, 1 - fold);
}

// Capture the bent limbs in a common frame. Their absolute rotations can
// then change independently while the shoulder and hip are moving.
function captureLimb({ thigh, leg, boot, upper, arm }, base, start) {
    const hip = thigh.position.clone().applyQuaternion(base);
    const femur = base.clone().multiply(thigh.quaternion);
    const shin = femur.clone().multiply(leg.quaternion);
    const humerus = start.tilt.clone().multiply(upper.quaternion);
    const forearm = humerus.clone().multiply(arm.quaternion);
    const ankle = new Vector3(0, -0.38, 0).applyQuaternion(shin)
        .add(axis.copy(leg.position).applyQuaternion(femur)).add(hip);
    const elbow = arm.position.clone().applyQuaternion(humerus)
        .add(axis.copy(upper.position).applyQuaternion(start.tilt)).add(start.body);
    const palm = new Vector3(0, -0.32, 0).applyQuaternion(forearm)
        .add(axis.copy(arm.position).applyQuaternion(humerus))
        .add(axis.copy(upper.position).applyQuaternion(start.tilt)).add(start.body);
    return {
        hip, ankle, thigh: femur, leg: shin, fold: 0, step: 0, tread: start.tread,
        boot: boot.position.clone(), sole: shin.clone().multiply(boot.quaternion),
        palm, shoulder: upper.position.clone(), upper: humerus, arm: forearm, plant: 0,
        low: Math.min(-0.25, ankle.y - 0.06, hip.y, elbow.y, palm.y),
        shoulderTrack: {}, kneeTrack: {}, swing: humerus.clone(), brace: 0,
        femur: femur.clone(), shin: shin.clone(), heel: boot.quaternion.clone(),
        knee: leg.quaternion.clone(), elbow: arm.quaternion.clone(),
    };
}

function braceArm(body, limb, saved, start, t, delta, ground, settle) {
    const { upper, arm, sign } = limb;
    const { lead, push, squat } = start.profile;
    const { back, collect } = start;
    const support = sign !== lead || squat;
    upper.position.lerp(saved.shoulder, 1 - ease(t, 0, 0.31));
    const plant = ease(t, 0.01, support ? (back ? 0.20 : 0.235) : 0.31);
    const release = sign === collect ? ease(t, 0.54, 0.78)
        : support ? ease(t, push - 0.1, 0.8) : ease(t, 0.38, 0.69);
    if (support) {
        wrist.set(sign * (squat ? 0.34 : 0.405), ground + 0.079, back ? 0.32 : -0.37);
    } else {
        wrist.set(sign * 0.235, pelvis.y + 0.047 - 0.05 * settle, -0.385);
    }
    if (sign === collect) {
        // Reach towards the loose item before lifting it to the live pose.
        goal.set(0, -0.02, -0.08).applyQuaternion(propTurn).add(propPoint);
        goal.y = Math.max(goal.y, ground + 0.079);
        wrist.lerp(goal, pulse(t, 0.19, 0.36, 0.58, 0.78));
    }
    wrist.lerp(saved.palm, 1 - plant);
    wrist.y += Math.sin(Math.PI * plant) * (back && support ? 0.025 : 0.09);
    if (start.tread && release < 1) {
        const target = Math.max(0, start.tread(wrist.x, wrist.z) - ground);
        saved.brace = clamp(target, saved.brace - 2.4 * delta, saved.brace + 3.2 * delta);
        ground += saved.brace * (1 - release);
        wrist.y = Math.max(wrist.y, ground + 0.08);
    }
    reach(body, limb, wrist, 1 - release);
    rotation.multiplyQuaternions(body.quaternion, upper.quaternion);
    twist.multiplyQuaternions(rotation, arm.quaternion);
    approach(rotation, saved.upper, plant, saved.plant);
    if (plant < 1) twist.slerp(saved.arm, (1 - plant) / (1 - saved.plant));
    upper.quaternion.copy(body.quaternion).invert().multiply(rotation);
    arm.quaternion.copy(rotation).invert().multiply(twist);
    saved.plant = plant;
    const margin = ease(t, 0, 0.1);
    aboveFloor(upper, body.quaternion, 0.28, ground + 0.083 * margin - shoulder.y,
        saved.shoulderTrack, delta * (0.7 + 4 * release));
    twist.multiplyQuaternions(body.quaternion, upper.quaternion);
    saved.swing.rotateTowards(twist, delta * (12 + 48 * release));
    upper.quaternion.copy(body.quaternion).invert().multiply(saved.swing);
    twist.copy(saved.swing);
    const elbowY = shoulder.y + 0.28 * axis.copy(down).applyQuaternion(twist).y;
    aboveFloor(arm, twist, 0.32, ground + 0.075 * margin - elbowY);
    // At a nearly vertical forearm the horizontal correction can
    // reverse in one frame. Follow the shorter arc around the elbow.
    rotation.multiplyQuaternions(twist, arm.quaternion);
    saved.arm.rotateTowards(rotation, delta * (12 + 60 * release));
    arm.quaternion.copy(twist).invert().multiply(saved.arm);
    aboveFloor(arm, twist, 0.32, ground + 0.055 * margin - elbowY);
    limitBend(arm.quaternion, 2.58, saved.elbow, delta * (1 + 4 * release));
}

export function startRise(rig, actor, time, launch) {
    const { root, body, head, limbs, prop, pack } = rig;
    // Express the last drawn pose, including any unfinished reach, in a
    // level frame along the fallen spine. Preserve every world joint at t=0.
    const world = twist.multiplyQuaternions(root.quaternion, body.quaternion);
    const back = axis.set(0, 0, -1).applyQuaternion(world).y > 0;
    spine.copy(up).applyQuaternion(world);
    if ((spine.y > 0.8 && body.position.y > 0.62) || Math.abs(root.position.y - actor.y) > 0.65) return null;
    const yaw = Math.atan2(spine.x, spine.z) + (back ? 0 : Math.PI);
    const base = new Quaternion().setFromAxisAngle(up, -yaw).multiply(root.quaternion);
    const terrain = rig.fall?.terrain;
    const start = {
        root: root.position.clone(),
        // Recovery rotates from the fallen heading back to the new stance.
        // Query each moving contact in the same frame as the rendered body.
        tread: terrain && ((x, z) => {
            position.set(x, 0, z).applyQuaternion(root.quaternion).add(root.position);
            return clamp(terrain(position.x, position.z, position.y) - position.y, -0.6, 0.5);
        }),
        body: body.position.clone().applyQuaternion(base),
        tilt: body.quaternion.clone().premultiply(base),
        head: head.quaternion.clone(),
        pack: pack.position.clone(),
        straps: pack.quaternion.clone(),
        point: prop.position.clone(),
        item: prop.quaternion.clone(),
        pickup: 0,
        back,
        profile: rises[variant(actor)],
    };
    start.limbs = limbs.map(limb => captureLimb(limb, base, start));
    start.point.applyQuaternion(start.tilt).add(start.body);
    start.item.premultiply(start.tilt);
    start.collect = start.point.x < 0 ? -1 : 1;
    const { profile, collect } = start;
    const { lead, gather, push, bank, heave, squat } = profile;
    const duration = launch?.riseTime ?? (profile.seconds + (back ? 0.11 : 0));
    const begin = launch?.riseAt ?? actor.poseTime ?? time;
    let previous = 0, travelled = 0, lastX = actor.x, lastZ = actor.z, offset;
    return (a, now) => {
        const distance = Math.hypot(a.x - lastX, a.z - lastZ);
        travelled += distance;
        lastX = a.x;
        lastZ = a.z;
        const age = Math.max(previous, (launch ? now : a.poseTime ?? now) - begin);
        // Keep up with someone who starts to move before the animation ends.
        const t = age / duration + Math.min(age * 0.72, travelled * 0.38, 0.54);
        if (t >= 1 || distance > 1.95 || a.height < 1) return false;
        const returnToGait = ease(t, 0.63, 1);
        const load = pulse(t, 0, gather * 0.7, gather, push + 0.16);
        const effort = pulse(t, gather * 0.46, push, push + 0.03, 0.92);
        const stand = ease(t, push, 0.92);
        const brace = ease(t, 0, gather);
        const settle = heave ? pulse(t, gather, 0.5, 0.51, 0.68) : 0;
        const rock = pulse(t, 0, 0.24, 0.26, 0.54);
        offset ??= wrap(yaw - root.rotation.y);
        root.rotation.y += offset * (1 - ease(t, 0.16, 0.92));
        const anchor = (1 - ease(t, 0, 0.38)) * (1 - ease(travelled, 0, 0.24));
        root.position.lerp(start.root, anchor);
        const b = body.position;
        const y = mix(start.body.y, squat ? 0.393 : 0.468, ease(t, back ? 0.135 : 0.09, gather + 0.1))
            - (back && !heave ? 0.057 : 0) * pulse(t, 0.02, 0.2, 0.28, 0.43)
            - 0.046 * settle + 0.023 * pulse(t, 0.75, 0.89, 0.9, 1);
        const depth = mix(start.body.z, squat ? 0.105 : 0.026, brace) + (back ? 0.075 : -0.07) * rock;
        b.set(
            mix(start.body.x * (1 - brace) + lead * (0.093 * effort - bank * 0.31 * load), b.x, stand),
            mix(y, b.y, stand),
            mix(depth - 0.105 * effort, b.z, stand),
        );
        pelvis.copy(b);
        pelvis.y -= mix(0.015, 0.036, stand);
        const pitch = mix(back ? 0.73 : -0.92, -0.57, ease(t, 0.23, push)) - 0.13 * settle;
        rotation.setFromEuler(euler.set(
            pitch, lead * (0.27 * load - 0.19 * effort), lead * (bank * load - 0.115 * effort), 'YXZ',
        ));
        body.quaternion.slerp(rotation.slerp(start.tilt, 1 - ease(t, 0, 0.29)), 1 - returnToGait);
        rotation.setFromEuler(euler.set((back ? -0.44 : 0.41) * rock + 0.24 * effort,
            -lead * 0.29 * load, -lead * 0.18 * load, 'YXZ'));
        head.quaternion.slerp(rotation.slerp(start.head, 1 - ease(t, 0, 0.18)), 1 - ease(t, 0.55, 0.95));
        pack.position.lerp(start.pack, 1 - brace);
        pack.quaternion.slerp(start.straps, 1 - brace);
        itemInRoot(rig);
        const pickup = ease(t, 0.35, 0.79);
        const scoop = pulse(t, 0.17, 0.4, 0.47, 0.71);
        propPoint.lerp(start.point, 1 - pickup);
        propPoint.x = mix(propPoint.x, collect * 0.405, scoop);
        propPoint.z = mix(propPoint.z, -0.32, scoop);
        propPoint.y += 0.067 * scoop;
        approach(propTurn, start.item, pickup, start.pickup);
        start.pickup = pickup;
        attachItem(rig);
        for (let i = 0; i < 2; i++) {
            const limb = limbs[i], saved = start.limbs[i];
            const support = clamp(limb.foot.ground - a.y, -0.23, 0.23);
            // The new stance can straddle a higher tread than the fallen limb.
            const ground = mix(saved.low, support, ease(t, 0, 0.105 + Math.min(0.165, -0.25 - saved.low)));
            braceArm(body, limb, saved, start, t, age - previous, ground, settle);
            foldedLeg(limb, saved, profile, back, t, 1 - returnToGait, ground, age - previous);
        }
        previous = age;
        return true;
    };
}
