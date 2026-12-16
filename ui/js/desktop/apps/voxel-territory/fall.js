import * as T from 'three';
import { clamp } from './maps.js';

const mix = (a, b, t) => a + (b - a) * t;
function ease(t, start, end) {
    const x = clamp((t - start) / (end - start), 0, 1);
    return x * x * (3 - 2 * x);
}

// Sample from the hit timestamp so pauses, skipped frames and a late first
// snapshot all produce the same pose. The feet leave the ground after the knees
// buckle, the shoulders arrive after the pelvis, then the head and hands settle.
export function fallMotion(a, time, ground) {
    const launch = a.fall?.launch;
    const age = Math.max(0, time - (launch?.at ?? a.hit));
    const prone = a.height < 1;
    const run = clamp((a.fall?.speed || 0) / 5.8, 0, 1);
    const angle = (a.fall?.from ?? a.yaw) - a.yaw;
    const variation = (a.id * 7 + a.deaths * 3) % 11;
    const side = Math.abs(Math.sin(angle)) > 0.18 ? -Math.sign(Math.sin(angle)) : variation % 2 ? 1 : -1;
    const back = !prone && Math.cos(angle) > run * 0.72 - 0.08;
    const floor = ground ? ground(a.x, a.z, a.y) : a.y;
    const y = launch ? a.y : Math.max(floor, a.y + Math.min(0, a.fall?.vy || 0) * age - 9.5 * age * age);
    const t = age * (a.height < 1.6 ? 1.22 : 1 + run * 0.16) * (0.94 + variation * 0.012);
    const buckle = ease(t, 0.045, 0.45);
    const drop = ease(t, 0.32, 0.68);
    const land = ease(t, 0.29, 0.74);
    const settle = ease(t, 0.73, 1.12);
    const bounce = ease(t, 0.74, 0.82) * (1 - ease(t, 0.82, 0.99));
    return { t, y, floor, side, prone, back, run, variation, buckle, drop, land, settle, bounce };
}

// Prefer the direction of impact, but roll along a wall instead of through it.
// Both the head and the boots must fit on the same level of a walkway.
export function heading(a, motion, ground, clear) {
    const { floor, side, back, run } = motion;
    const angle = (a.fall?.from ?? a.yaw) - a.yaw;
    const turn = (back ? 1 : -1) * side * (0.17 + Math.abs(Math.sin(angle)) * 0.74 + run * 0.12);
    if (!clear) return turn;
    for (const offset of [0, 0.36, -0.36, 0.77, -0.77, 1.17, -1.17, 1.55, -1.55]) {
        const yaw = a.yaw - turn - offset;
        const fits = (d) => {
            const x = a.x + Math.cos(yaw) * d, z = a.z + Math.sin(yaw) * d;
            const y = ground(x, z, floor);
            return Math.abs(y - floor) < 0.58 && clear(x, z, y);
        };
        if (fits(0.52) && fits(-0.52) && fits(0.95) && fits(-0.95)) return turn + offset;
    }
    return turn;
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

export function poseFall(rig, a, motion, ground, clear) {
    const { root, body, limbs, head } = rig;
    const { t, side, prone, back, buckle, drop, land, settle, bounce } = motion;
    const flinch = ease(t, 0, 0.13) * (1 - ease(t, 0.13, 0.43));
    const turn = side * (buckle - settle);
    root.position.y = motion.y;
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
