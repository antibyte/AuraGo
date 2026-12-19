import * as T from 'three';
import { clamp } from './maps.js';
import { fallDirection, heading } from './fallen-contact.js';
import { woundPose } from './wound-fall.js';

export { heading };

const mix = (a, b, t) => a + (b - a) * t;
function ease(t, start, end) {
    const x = clamp((t - start) / (end - start), 0, 1);
    return x * x * (3 - 2 * x);
}

// Sample from the hit timestamp so pauses, skipped frames and a late first
// snapshot all produce the same pose. The feet leave the ground after the knees
// buckle, the shoulders arrive after the pelvis, then the head and hands settle.
export function fallMotion(a, time, ground, physical = true) {
    const launch = a.fall?.launch;
    const age = Math.max(0, time - (launch?.at ?? a.hit));
    const { prone, run, variation, side, back } = fallDirection(a);
    const floor = ground ? ground(a.x, a.z, a.y) : a.y;
    const y = launch ? a.y : Math.max(floor, a.y + Math.min(0, a.fall?.vy || 0) * age - 9.5 * age * age);
    const wound = physical && a.fall?.wound;
    if (wound && !launch && !a.fall.crawl) {
        const loose = wound.kind === 'loose';
        const t = age - wound.release;
        const land = ease(t, loose ? 0.1 : -0.02, loose ? 0.65 : 0.37);
        const buckle = ease(age, 0.04, wound.kind === 'steps' ? 0.79 : 0.49);
        return { t: age, y, floor, side: wound.side, prone, back: loose && back, run, variation,
            buckle, drop: land, land, settle: ease(t, 0.27, 0.64), bounce: 0, wound };
    }
    const t = age * (a.height < 1.6 ? 1.22 : 1 + run * 0.16) * (0.94 + variation * 0.012);
    const buckle = ease(t, 0.045, 0.45);
    const drop = ease(t, 0.32, 0.68);
    const land = ease(t, 0.29, 0.74);
    const settle = ease(t, 0.73, 1.12);
    const bounce = ease(t, 0.74, 0.82) * (1 - ease(t, 0.82, 0.99));
    return { t, y, floor, side, prone, back, run, variation, buckle, drop, land, settle, bounce };
}

const down = new T.Vector3(0, -1, 0);
const vector = new T.Vector3(), target = new T.Quaternion(), parent = new T.Quaternion();
const inverse = new T.Quaternion(), spin = new T.Euler();

// Rotate one link toward a direction in actor space, limiting its vertical
// reach at the ground. Return the actual joint height for the next link.
function reach(node, x, y, z, length, height, blend) {
    const dy = clamp(y, Math.min(0, (0.095 - height) / length), 0.98);
    const scale = Math.sqrt(1 - dy * dy) / Math.hypot(x, z);
    vector.set(x * scale, dy, z * scale);
    target.setFromUnitVectors(down, vector).premultiply(inverse.copy(parent).invert());
    node.quaternion.slerp(target, blend);
    parent.multiply(node.quaternion);
    return height + length * vector.copy(down).applyQuaternion(parent).y;
}

function releaseArm(body, limb, m) {
    const { upper, arm, sign } = limb;
    const { t, side, back, prone } = m;
    const lead = sign === side;
    const phase = t + (lead ? 0 : -0.065);
    const spread = prone ? 1 : ease(phase, 0.03, 0.38);
    const brace = ease(phase, 0.23, 0.59);
    const rest = ease(phase, 0.57, 0.99);
    const shoulder = body.position.y + vector.copy(upper.position).applyQuaternion(body.quaternion).y;
    parent.copy(body.quaternion);
    const elbow = reach(upper, sign * (0.5 + 0.47 * brace), mix(-0.82, -0.54, brace),
        back ? mix(-0.46, -0.89, rest) : mix(-0.64, lead ? -0.36 : 0.52, rest), 0.28, shoulder, spread);
    reach(arm, sign * mix(0.72, lead ? -0.45 : 0.33, rest),
        mix(back ? 0.32 : -0.26, -0.88, brace), back ? -1 : mix(-1, prone || lead ? -0.93 : 0.8, rest),
        0.34, elbow, spread);
}

// In a forward fall the knees make contact first. Pivot over them before
// extending the legs, keeping the kneecaps above the floor throughout.
const pivot = (t) => mix(0.86, -1.46, ease(t, 0.15, 0.57));

// Solve the two rigid leg lengths from the moving hip to the sliding ankle.
// One foot loses purchase earlier. The other supports the weight for longer.
function foldLeg(body, limb, m) {
    const { thigh, leg, boot, sign } = limb;
    const { t, side, back, buckle, drop } = m;
    const lead = sign === side;
    if (m.wound?.kind === 'loose') {
        // Start the solver with unlocked knees and the ankles already
        // inside their contact limits, avoiding a kick from the floor.
        const f = ease(t, 0, m.wound.release);
        thigh.position.set(body.position.x + sign * 0.108, body.position.y - 0.015, body.position.z);
        thigh.rotation.set(mix(thigh.rotation.x, lead ? 0.56 : 0.30, f), 0, sign * 0.045 * f);
        leg.rotation.set(mix(leg.rotation.x, -0.91, f), 0, 0);
        boot.rotation.set(-thigh.rotation.x - leg.rotation.x, 0, 0);
        return;
    }
    const release = ease(t, lead ? 0.32 : 0.4, lead ? 0.74 : 0.91);
    const blend = ease(t, 0, 0.23);
    const height = body.position.y - 0.015;
    let hip, knee;
    if (back) {
        const slide = mix(-0.07, body.position.z - (lead ? 0.81 : 0.73), release);
        const dz = body.position.z - slide * buckle;
        const dy = height - (0.055 + release * 0.065);
        const distance = clamp(Math.hypot(dy, dz), 0.04, 0.8299);
        hip = Math.atan2(dz, dy) + Math.acos((0.4 ** 2 + distance ** 2 - 0.43 ** 2) / (0.8 * distance));
        knee = Math.acos((0.4 ** 2 + 0.43 ** 2 - distance ** 2) / (2 * 0.4 * 0.43)) - Math.PI;
    } else {
        hip = pivot(t);
        const ankle = 0.065 + 0.07 * buckle + Math.sin(release * Math.PI) * (lead ? 0.21 : 0.12);
        const lower = -Math.acos(clamp((height - 0.4 * Math.cos(hip) - ankle) / 0.43, -1, 1));
        knee = Math.min(0, lower - hip);
    }
    const sway = sign * ((lead ? 0.25 : 0.11) + 0.012 * m.variation);
    thigh.position.set(body.position.x + sign * 0.108, body.position.y - 0.015, body.position.z);
    thigh.rotation.set(mix(thigh.rotation.x, hip, blend), (back ? -1 : 1) * sway * drop, sway * (buckle - drop), 'YXZ');
    leg.rotation.x = Math.max(-2.51, mix(leg.rotation.x, knee, blend));
    const foot = -thigh.rotation.x - leg.rotation.x + (back ? 1.36 : -0.46) * release;
    boot.rotation.set(clamp(foot, -0.84, 0.59), sway * release, 0);
}

function releaseProp({ body, prop }, { t, prone, side, back }) {
    if (!prop.visible) return;
    const spinTime = ease(t, 0.055, prone ? 0.29 : 0.51);
    const slide = ease(t, 0.07, 0.73);
    const drop = Math.max(0, t - 0.065);
    const bounce = 0.035 * Math.sin(Math.PI * ease(t, 0.57, 0.74));
    vector.copy(prop.position).applyQuaternion(body.quaternion).add(body.position);
    vector.x = mix(vector.x, side * 0.59, slide);
    vector.z = mix(vector.z, prone ? -1.2 : back ? -0.1 : -0.49, slide);
    vector.y = Math.max(0.068 + 0.14 * (1 - spinTime) + bounce, vector.y - 4.9 * drop * drop);
    inverse.copy(body.quaternion).invert();
    prop.position.copy(vector.sub(body.position)).applyQuaternion(inverse);
    target.setFromEuler(spin.set(0, -side * 0.28, side * Math.PI / 2, 'YXZ')).premultiply(inverse);
    prop.quaternion.slerp(target, spinTime);
}

// Solve each leg to its own planted boot. The second knee lags slightly
// and the trailing foot only lifts after the leading heel has landed.
function stumble({ body, head, limbs }, m) {
    const { t, side, wound } = m;
    const age = Math.min(t, wound.release);
    const { steps, first, second, sink, tip, wave, advance, height, lean } = woundPose(wound, age);
    const weight = ease(t, 0, 0.145);
    body.position.set(-side * wave * 0.045, mix(body.position.y, height, weight), -advance);
    body.rotation.set(mix(body.rotation.x, -lean, weight), side * wave * 0.12, side * (wave * 0.09 + tip * 0.075));
    head.rotation.set(mix(head.rotation.x, -0.31 + tip * 0.41, weight), -side * wave * 0.17, side * weight * 0.09);
    for (const { thigh, leg, boot, sign, upper, arm } of limbs) {
        const lead = sign === side;
        const stride = lead ? first : second;
        const lift = steps ? Math.sin(Math.PI * stride) : 0;
        const foot = steps ? (lead ? 0.28 : 0.52) * stride : -(lead ? 0.14 : 0.22) * sink;
        const ankle = 0.065 + 0.092 * lift + (steps ? 0 : 0.071 * sink);
        const dy = height - 0.015 - ankle, dz = foot - advance;
        const d = clamp(Math.hypot(dy, dz), 0.27, 0.8299);
        const hip = Math.atan2(dz, dy) + Math.acos((0.4 ** 2 + d * d - 0.43 ** 2) / (0.8 * d));
        const knee = Math.acos((0.4 ** 2 + 0.43 ** 2 - d * d) / (2 * 0.4 * 0.43)) - Math.PI;
        thigh.position.set(body.position.x + sign * 0.108, body.position.y - 0.015, body.position.z);
        thigh.rotation.set(mix(thigh.rotation.x, hip, weight), 0, sign * 0.05 * weight);
        leg.rotation.set(mix(leg.rotation.x, knee, weight), 0, 0);
        boot.rotation.set(clamp(-thigh.rotation.x - leg.rotation.x - lift * 0.38, -0.82, 0.57), 0, 0);
        // One arm folds in as the other reaches out for balance.
        const open = lead ? 0.34 + 0.56 * tip : 0.14 + 0.25 * tip;
        const shoulder = body.position.y + vector.copy(upper.position).applyQuaternion(body.quaternion).y;
        parent.copy(body.quaternion);
        const elbow = reach(upper, sign * open, -0.82 + 0.24 * tip, -0.31 + sign * wave * 0.26,
            0.28, shoulder, weight);
        reach(arm, sign * (lead ? 0.24 : -0.8), lead ? -0.29 : 0.38 - tip, -0.78, 0.332, elbow, weight);
    }
}

export function poseFall(rig, a, motion, ground, clear) {
    const { root, body, limbs, head } = rig;
    const { t, side, prone, back, buckle, drop, land, settle, bounce } = motion;
    const flinch = ease(t, 0, 0.13) * (1 - ease(t, 0.13, 0.43));
    const turn = side * (buckle - settle);
    root.position.y = motion.y;
    if (motion.wound && motion.wound.kind !== 'loose') {
        stumble(rig, motion);
        releaseProp(rig, motion);
        return;
    }
    if (prone) {
        // Keep a prone character on the floor, rotating about the hips.
        // A prone figure already spans several steps before release.
        // Set the initial incline from the shoulders and feet together.
        const support = ground && !a.fall?.launch
            ? ground(a.x + 1.42 * Math.cos(a.yaw), a.z + 1.42 * Math.sin(a.yaw), motion.floor) : motion.floor;
        const grade = support - motion.floor;
        root.rotation.x = Math.abs(grade) <= 1 ? Math.atan2(grade, 1.42) : 0;
        body.position.set(side * flinch * 0.045, 0.24 - 0.028 * buckle, -0.9);
        body.rotation.set(-Math.PI / 2 + 0.08 * flinch, side * 0.16 * buckle, side * 0.18 * flinch, 'YXZ');
        for (const { thigh, leg, boot, sign } of limbs) {
            thigh.position.set(body.position.x + sign * 0.108, 0.21, -0.89);
            thigh.rotation.set(-1.51 + 0.2 * flinch, sign * 0.25 * buckle, 0, 'YXZ');
            leg.rotation.x = -0.12 - 0.64 * flinch;
            boot.rotation.x = -0.82;
        }
    } else {
        const dir = back ? 1 : -1;
        const yaw = heading(a, motion, ground, clear);
        root.rotation.y += yaw * ease(t, 0.06, 0.77);
        if (ground && land) {
            const facing = a.yaw - yaw;
            const dx = Math.cos(facing) * 0.75, dz = Math.sin(facing) * 0.75;
            const grade = ground(a.x + dx, a.z + dz, motion.floor) - ground(a.x - dx, a.z - dz, motion.floor);
            if (Math.abs(grade) < 0.95) root.rotation.x = Math.atan2(grade, 1.5) * land;
        }
        const hip = mix(body.position.y, 0.48, buckle);
        const height = mix(hip, back ? 0.278 : 0.207, drop);
        const clearance = back ? 0 : 0.15 + 0.4 * Math.cos(pivot(t));
        body.position.set(side * (0.09 * buckle - 0.085 * drop), Math.max(clearance, height) + 0.032 * bounce,
            (back ? 0.34 : -0.035) * buckle - (back ? 0.25 : 0.05) * drop);
        const lean = body.rotation.x + dir * (0.26 * flinch + 0.34 * buckle);
        body.rotation.set(mix(lean, dir * 1.56, land) - dir * bounce * 0.085,
            body.rotation.y * (1 - land) + turn * 0.22, -side * 0.28 * (buckle - land) + side * 0.04 * settle, 'YXZ');
        for (const limb of limbs) foldLeg(body, limb, motion);
    }
    head.rotation.set(mix(head.rotation.x, back ? -0.34 : 0.14, ease(t, 0.06, 0.56))
        + (back ? 0.91 : -0.23) * ease(t, 0.57, 0.775) + (back ? -0.08 : 0.04) * bounce,
        mix(head.rotation.y, side * (back ? 0.46 : 0.9), ease(t, 0.2, 0.92)), 0.1 * turn);
    for (const limb of limbs) releaseArm(body, limb, motion);
    releaseProp(rig, motion);
}
