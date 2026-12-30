import * as T from 'three';
import { Gunmetal, kitFinish } from './surface-materials.js';
import { scopeGlass } from './rifle-optics.js';
import { applyFinish } from './surface-light.js';
import { facePart, uniformColors } from './field-portrait.js';
import { gunGrip } from './heavy-mg-view.js';
import { clamp } from './maps.js';
import { detachedPart } from './fragment.js';
import { ragdoll } from './ragdoll.js';
import { limitPose } from './joint-limits.js';
import { fallMotion, poseFall } from './fall.js';
import { movement, ease } from './motion.js';
import { bodyHit } from './hit-reaction.js';
import { heldItem, swingPose, shovePose } from './equipment.js';
import { footwork } from './footwork.js';
import { startRise, woundedHit, woundedMotion } from './recovery.js';
import { crawlPose } from './crawl-pose.js';

function partGeometry(data, palette, name, scorched = false) {
    const raw = scorched && new T.Color(0xb53829), ash = scorched && new T.Color(0x302725);
    if (name.startsWith('prop')) {
        // These slots are shared with uniforms. Override only the weapon.
        palette = palette.slice();
        palette[2] = new T.Color(Gunmetal.edge);
        palette[8] = new T.Color(Gunmetal.barrel);
        palette[14] = new T.Color(Gunmetal.receiver);
    }
    const tags = new Uint8Array(data.length / 2);
    const positions = [],
        colors = [],
        indices = [];
    for (let i = 0; i < data.length; i += 8) {
        const axis = data[i],
            sign = data[i + 1],
            plane = data[i + 2],
            x = data[i + 3],
            y = data[i + 4],
            w = data[i + 5],
            h = data[i + 6];
        let c = palette[data[i + 7]];
        if (scorched) {
            const patch = Math.sin((x + plane) * 0.48) + Math.cos(y * 0.45 + axis);
            if (data[i + 7] === 6 || (patch > 1 && !name.startsWith('face') && name !== 'boot')) c = raw;
            else if (patch > -0.44 && !name.startsWith('face')) c = ash;
        }
        tags.fill(kitFinish(name, data[i + 7]), i / 2, i / 2 + 4);
        const first = positions.length / 3,
            brightness = (axis === 1 && sign === -1 ? 0.67 : 1) * (0.965 + 0.07 * Math.sin(i * 12));
        for (const [u, v] of [
            [0, 0],
            [w, 0],
            [w, h],
            [0, h],
        ]) {
            const p = [];
            p[axis] = plane;
            p[(axis + 1) % 3] = x + u;
            p[(axis + 2) % 3] = y + v;
            positions.push(p[0] / 100, p[1] / 100, p[2] / 100);
            colors.push(c.r * brightness, c.g * brightness, c.b * brightness);
        }
        for (const n of sign === 1 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) indices.push(first + n);
    }
    const geo = new T.BufferGeometry();
    geo.setIndex(indices);
    geo.setAttribute('vtSurface', new T.BufferAttribute(tags, 1));
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
}
// Resolve the elbow in torso space. Keep the glove on its moving grip
// throughout the walking, leaning, aiming and reload poses.
const downAxis = new T.Vector3(0, -1, 0),
    link = new T.Vector3(),
    elbow = new T.Vector3(),
    wrist = new T.Vector3(),
    bendDir = new T.Vector3();
const parentInverse = new T.Quaternion();
const treatment = new T.Vector3();
const deflection = new T.Vector3();
function poseArm(upper, arm, sign, prop, release = 0, compact = false, aid = 0, press = 0) {
    wrist
        .set(sign * 0.022, compact ? -0.099 : -0.042, compact ? (sign < 0 ? -0.066 : 0) : sign < 0 ? -0.275 : -0.055)
        .applyQuaternion(prop.quaternion)
        .add(prop.position);
    wrist.x -= 0.045 * release;
    wrist.y -= 0.146 * release;
    wrist.z += 0.168 * release;
    if (aid) {
        // Brace with one palm and work with the other, within normal arm reach.
        link.copy(treatment);
        link.x += sign * 0.115;
        link.y -= sign < 0 ? 0.04 : 0.025;
        link.z += sign < 0 ? 0.086 : 0.076 + press;
        wrist.lerp(link, aid);
    }
    reachArm(upper, arm, sign, 0.3);
}
function reachArm(upper, arm, sign, forearm) {
    link.subVectors(wrist, upper.position);
    const d = clamp(link.length(), 0.04, 0.28 + forearm - 0.001);
    link.normalize();
    bendDir
        .set(sign * 0.8, -1, 0.3)
        .addScaledVector(link, -bendDir.dot(link))
        .normalize();
    const along = (0.28 ** 2 - forearm ** 2 + d * d) / (2 * d);
    elbow
        .copy(link)
        .multiplyScalar(along)
        .addScaledVector(bendDir, Math.sqrt(Math.max(0, 0.28 ** 2 - along ** 2)));
    upper.quaternion.setFromUnitVectors(downAxis, bendDir.copy(elbow).normalize());
    parentInverse.copy(upper.quaternion).invert();
    link.multiplyScalar(d).sub(elbow).applyQuaternion(parentInverse).normalize();
    arm.quaternion.setFromUnitVectors(downAxis, link);
}
// Sample a fixed rung while the limb is supporting the body. The second
// half of each cycle lifts it clear and transfers it two rungs higher.
// Height drives the whole pose, so reversing or pausing is continuous.
export function grip(a, sign, hand) {
    const l = a.ladder, deck = a.ladderYaw !== 0;
    const pitch = l?.pitch ?? (deck ? 0.29 : 0.28);
    const offset = (l?.first ?? (deck ? 0.29 : 0.26)) + (sign > 0 ? pitch : 0);
    const stride = 2 * pitch;
    const t = (a.y + (hand ? 1.54 : 0.216) - offset) / stride + 0.25;
    const k = Math.floor(t),
        u = clamp(2 * (t - k) - 1, 0, 1);
    const s = u * u * (3 - 2 * u);
    const start = offset + k * stride;
    // At the last real rung transfer the glove to the side rail during its
    // normal swing. Keep the opposite palm planted until its own turn.
    const rail = !hand || !l || start + stride <= l.last + 1e-6 ? 0 : start > l.last + 1e-6 ? 1 : s;
    const rung = l ? clamp(start + s * stride, l.first, l.last) : start + s * stride;
    const height = rail ? rung + (Math.min(a.y + 1.49, l.top + 0.93) - rung) * rail : rung;
    const distance = l ? (l.x - a.x) * l.facing : deck ? 0.27 : 0.48;
    let reach = distance - (rail === 1 ? 0 : Math.sin(u * Math.PI) * (hand ? 0.103 : 0.146));
    if (l?.returnLength && a.y >= l.top - 0.04) {
        // Slide along the horizontal grip as the hips move over the lip.
        // Transfer one boot at a time from the last rung to the landing.
        if (hand) reach += clamp(0.27 - distance, 0, l.returnLength);
        else {
            const step = ease(-distance + sign * 0.13, -0.15, 0.36);
            reach += (0.13 - reach) * step;
            const y = height - a.y + (l.top - height) * step + Math.sin(step * Math.PI) * 0.13;
            return { y, x: sign * 0.226, reach };
        }
    }
    return {
        y: height - a.y,
        x: sign * (rail ? 0.226 + (l.rail - 0.226) * rail : 0.226),
        reach,
    };
}

// Solve the legs in the sagittal plane and keep the soles horizontal.
function bend(first, second, drop, reach, l1, l2, direction) {
    const d = clamp(Math.hypot(drop, reach), 0.056, l1 + l2 - 0.001);
    const phi = Math.atan2(reach, drop);
    first.rotation.set(phi + direction * Math.acos(clamp((d * d + l1 * l1 - l2 * l2) / (2 * d * l1), -1, 1)), 0, 0);
    second.rotation.set(-direction * Math.acos(clamp((d * d - l1 * l1 - l2 * l2) / (2 * l1 * l2), -1, 1)), 0, 0);
}
function ladderTorso(body, a) {
    const l = a.ladder;
    const sway = 0.03 * Math.sin((a.y * Math.PI) / (l?.pitch ?? (a.ladderYaw ? 0.29 : 0.28)));
    const lip = l ? ease(a.y - l.top, -0.5, 0) : 0;
    body.position.set(sway, 0.893 - lip * 0.15, -0.035);
    body.rotation.set(-0.13 - lip * 0.18, 0, -sway * 0.65);
    return sway;
}
function climbPose(rig, a) {
    const { root, body, head, limbs, prop } = rig;
    prop.visible = false;
    const l = a.ladder, sway = ladderTorso(body, a);
    root.position.set(a.x, a.y, a.z);
    root.rotation.set(0, l ? -l.facing * Math.PI / 2 : -a.ladderYaw - Math.PI / 2, 0, 'YXZ');
    head.rotation.set(0.19, sway, 0);
    for (const { sign, thigh, leg, boot, upper, arm } of limbs) {
        boot.position.set(0, -0.43, 0);
        const foot = grip(a, -sign, false),
            palm = grip(a, sign, true);
        thigh.position.set(sign * 0.125 + sway, body.position.y - 0.023, 0);
        bend(thigh, leg, thigh.position.y - foot.y - 0.063, foot.reach - 0.122, 0.4, 0.43, 1);
        boot.rotation.set(-thigh.rotation.x - leg.rotation.x, 0, 0);
        // Solve in torso space *after* lean and weight transfer. The glove
        // centre is 5 cm beyond the 26 cm forearm, not at its joint.
        wrist.set(palm.x, palm.y, -palm.reach).sub(body.position)
            .applyQuaternion(parentInverse.copy(body.quaternion).invert());
        reachArm(upper, arm, sign, 0.31);
    }
}
const climbingChest = new T.Object3D();
function climbingHands(arms, a) {
    ladderTorso(climbingChest, a);
    const chest = climbingChest.quaternion;
    for (const { sign, hand, cuff, upper } of arms) {
        const g = grip(a, sign, true);
        upper.position.set(sign * 0.23, 0.47, 0);
        wrist.set(g.x, g.y, -g.reach).sub(climbingChest.position)
            .applyQuaternion(parentInverse.copy(chest).invert());
        reachArm(upper, cuff, sign, 0.31);
        // The view model keeps the three meshes as siblings for weapon
        // poses. Flatten the articulated arm into eye space for climbing.
        upper.position.applyQuaternion(chest).add(climbingChest.position);
        upper.position.y -= a.height * 0.9;
        upper.quaternion.premultiply(chest);
        cuff.position.set(0, -0.28, 0).applyQuaternion(upper.quaternion).add(upper.position);
        cuff.quaternion.premultiply(upper.quaternion);
        hand.position.set(0, -0.26, 0).applyQuaternion(cuff.quaternion).add(cuff.position);
        hand.quaternion.copy(cuff.quaternion);
    }
}

// Grain follows the articulated parts even when they rotate.
function unitGrain(shader, renderer) {
    applyFinish(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 cell=floor(vtLocal*52.);
        float wear=fract(sin(dot(cell,vec3(14.31,7.991,69.17)))*131.5);
        diffuseColor.rgb*=.87+.23*wear;`,
    );
}

// The gaze leads a turn, the shoulders follow, and the pelvis can keep
// travelling across the line of sight. Stabilize the head against chest roll.
function alive(rig, a, m, ground, reduced, clear) {
    const { root, body, pack, head, prop, limbs } = rig;
    root.position.set(a.x, a.y, a.z);
    root.rotation.set(0, -m.pelvis - Math.PI / 2, 0, 'YXZ');
    // The patient can roll towards the medic after the approach ends.
    // Set the knees back from the posed chest on a clear, level patch.
    if (m.aid && !a.prone) {
        const distance = Math.hypot(m.px - a.x, m.pz - a.z);
        const step = clamp(0.73 - distance, 0, 0.52) * m.aid;
        const x = a.x - step * Math.cos(m.facing), z = a.z - step * Math.sin(m.facing);
        if (step && (!clear || clear(x, z, a.y)) && Math.abs(ground(x, z, a.y) - a.y) < 0.15)
            root.position.set(x, a.y, z);
    }
    const hit = reduced ? null : bodyHit(a, m.time, m.pelvis);
    footwork(rig, m, ground, hit);
    const { move, run, prone, crouch, turn, inhale, loading, work, step, support, air, land, kick, flinch } = m;
    const free = 1 - prone;
    const quiet = reduced ? 0 : (1 - move) * (1 - work) * (1 - m.aid) * (1 - air) * ease(m.time - (a.shot ?? -8), 0.45, 1.3);
    const still = m.time * (0.78 + 0.21 * m.seed) + m.seed * 41;
    const shift = quiet * (0.017 * Math.sin(still) + 0.01 * Math.sin(still * 1.77));
    // Short, asynchronous glances with a hold and a slower return.
    const beat = (m.time + 5.3 * m.seed) % 6.7;
    const glance =
        ease(beat, 0.8, 1.04) * (1 - ease(beat, 1.72, 2.4)) -
        0.63 * ease(beat, 4.35, 4.58) * (1 - ease(beat, 5.08, 5.77));
    const scanning = quiet * (1 - m.attention) * (1 - ease(Math.abs(turn), 0.15, 1.7));
    const look = scanning * (0.28 * glance + 0.021 * Math.sin(still * 1.26)) * (1 - loading);
    const gaze = m.gaze * (1 - 0.68 * prone) * (1 - m.aid) * (1 - 0.65 * m.aim);
    const lean = clamp((a.lean || 0) * 0.75, -0.28, 0.28);
    const pitch = clamp(a.pitch, -1.05, 1.05);
    const forward = m.forward * move;
    const dip = 0.065 + 0.099 * forward + 0.14 * run + 0.35 * crouch + 0.11 * m.brake + 0.17 * land + 0.22 * work;
    const roll =
        free * (-lean - 0.037 * support - 0.105 * m.curve - 0.07 * m.side * move - 0.014 * turn * move + shift);
    const twist = m.twist * 0.76 + 0.021 * turn + (0.084 + 0.08 * run) * step + 0.31 * look - 0.11 * loading;
    const { aid } = m;
    const press = aid && !reduced ? 0.045 * (1 + Math.cos(still * 5.2)) : 0;
    const bend = a.bullet ? 0 : flinch;
    const stance = -dip + 0.31 * pitch + 0.011 * inhale + 0.045 * kick - 0.11 * bend;
    const high = aid ? clamp(m.py - a.y - 0.3, 0, 0.54) : 0;
    const bow = free * T.MathUtils.lerp(stance, -1.08 + press * 0.32 + high * 0.75, aid) - prone * 1.46;
    body.position.set(m.sway + shift + 0.4 * lean, m.hip + 0.036 * free + 0.006 * inhale, m.depth);
    body.rotation.set(bow, twist, roll + 0.09 * prone * step, 'YXZ');
    if (hit) {
        const yieldAngle = (hit.part === 'body' ? 0.092 : 0.038) * (1 - 0.6 * aid);
        body.rotation.x += yieldAngle * (prone * hit.up - free * hit.forward);
        body.rotation.z -= yieldAngle * free * hit.right;
        body.rotation.y -= yieldAngle * (prone * hit.right - 0.5 * hit.side * hit.forward);
    }
    // The straps constrain the pack but it has a little inertia at contact.
    pack.position.set(-0.005 * support, 0.006 * m.bob + 0.01 * land, 0.006 * move);
    pack.rotation.set(0.026 * m.brake + 0.034 * land, -0.036 * step, 0.03 * m.curve);
    head.rotation.set(
        clamp(
            pitch - bow * 0.83 - 0.042 * work - 0.23 * loading - 0.05 * bend + 0.016 * quiet * Math.sin(still * 2),
            -0.86,
            1.52,
        ),
        clamp(m.twist - twist + look + gaze, -0.88, 0.88),
        -0.75 * roll + 0.012 * inhale + 0.065 * gaze,
        'YXZ',
    );
    if (aid) {
        // Aim from the neck in the bowed torso's frame to keep the gaze
        // on the patient, even directly below the medic.
        treatment.set(m.px, m.py, m.pz).sub(root.position)
            .applyQuaternion(parentInverse.copy(root.quaternion).invert()).sub(body.position)
            .applyQuaternion(parentInverse.copy(body.quaternion).invert());
        link.subVectors(treatment, head.position);
        target.setFromEuler(angle.set(
            clamp(Math.atan2(link.y, Math.hypot(link.x, link.z)), -0.86, 0.94),
            clamp(Math.atan2(-link.x, -link.z), -0.8, 0.8), 0, 'YXZ'));
        head.quaternion.slerp(target, aid);
    }
    // Apply the extra deflection in the chest frame, including when prone.
    // Re-solve both arms below so the weapon stays in the hands.
    if (hit && (hit.part === 'arm' || hit.part === 'head')) {
        deflection.set(hit.right, hit.up, -hit.forward).applyQuaternion(parentInverse.copy(body.quaternion).invert());
        if (hit.part === 'head') {
            head.rotation.x = clamp(head.rotation.x + deflection.z * 0.14, -0.86, 1.52);
            head.rotation.z -= deflection.x * 0.14;
        }
    }
    prop.visible = work < 0.56 && aid < 0.2;
    prop.position.set(
        0.074 + 0.039 * run + 0.115 * prone,
        0.36 + 0.16 * prone - 0.085 * loading - 0.028 * run + 0.009 * m.bob,
        -0.21 + 0.048 * kick + 0.032 * loading + 0.233 * prone,
    );
    prop.rotation.set(
        clamp(pitch - bow, -0.73, 0.85 + 0.92 * prone) + kick * 0.078 - 0.32 * run - 0.31 * loading,
        0.165 + 0.13 * run - 0.18 * prone + 0.54 * (m.twist - twist),
        loading * 0.54 - roll * 0.65 - 0.1 * prone,
        'YXZ',
    );
    const push = shovePose(a, m.time, reduced);
    prop.position.z -= 0.135 * push;
    prop.rotation.z += 0.31 * push;
    if (a.slot === 1) {
        const f = swingPose(a, m.time) * (reduced ? 0.22 : 1);
        prop.position.x += 0.093 - 0.195 * f;
        prop.position.z -= 0.082 + 0.118 * f;
        prop.rotation.x += 0.52 - 0.58 * f;
        prop.rotation.y += 0.17 + 0.93 * f;
        prop.rotation.z -= 0.19 + f;
    } else if (a.slot === 2) {
        prop.position.z -= 0.142;
    } else if (a.role === 0 && a.slot === 6) {
        prop.rotation.x += 0.61;
        prop.position.y -= 0.038;
    }
    for (const { upper, arm, sign } of limbs) {
        upper.position.set(sign * 0.23, 0.47 + sign * support * 0.009, sign * 0.018 * step);
        if (hit?.part === 'arm' && hit.side === sign) upper.position.addScaledVector(deflection, 0.033);
        if (a.mounted) {
            gunGrip(wrist, a, sign, m.time, reduced).applyAxisAngle(upAxis, m.pelvis - a.yaw)
                .sub(body.position).applyQuaternion(parentInverse.copy(body.quaternion).invert());
            reachArm(upper, arm, sign, 0.3);
            continue;
        }
        poseArm(upper, arm, sign, prop, sign < 0 ? (a.slot === 1 ? 1 : loading) : 0, a.slot === 2, aid, press);
        const reach = (work + prone * (1 - work) * move) * (1 - aid);
        if (reach > 0.001) {
            const action = sign * (work * Math.sin(m.time * 7.7) + prone * step);
            target.setFromEuler(angle.set(0.54 + action * 0.24 - 0.97 * prone, 0, -sign * (0.24 + 0.21 * prone)));
            upper.quaternion.slerp(target, reach);
            target.setFromEuler(angle.set(0.96 - 0.35 * action, 0, sign * 0.31));
            arm.quaternion.slerp(target, reach);
        }
    }
}

const upAxis = new T.Vector3(0, 1, 0), pitchAxis = new T.Vector3(1, 0, 0);
const target = new T.Quaternion(),
    angle = new T.Euler();
function hands(rig, a, m, reduced) {
    const { body, prop, sleeves } = rig;
    prop.visible = !a.climbing && !a.mounted;
    for (const sleeve of sleeves) sleeve.upper.visible = !!a.climbing && !a.mounted;
    if (a.mounted) {
        body.position.set(0, 0, 0);
        body.rotation.set(0, 0, 0);
        for (const { sign, hand, cuff } of sleeves) {
            gunGrip(wrist, a, sign, m.time, reduced);
            wrist.y -= a.height * 0.9;
            wrist.applyAxisAngle(pitchAxis, -a.pitch);
            hand.position.copy(wrist);
            hand.rotation.set(1.13, 0, -sign * 0.11);
            cuff.position.set(wrist.x + sign * 0.028, wrist.y - 0.032, wrist.z + 0.036);
            cuff.rotation.set(-1.04, 0, sign * 0.24);
        }
        return;
    }
    if (a.climbing) {
        body.position.set(0, 0, 0);
        // Undo the view's yaw and pitch in reverse order so a glance
        // along or away from the ladder leaves the grips on the rungs.
        body.rotation.set(-a.pitch, a.yaw - a.ladderYaw, 0, 'XYZ');
        climbingHands(sleeves, a);
        return;
    }
    const { kick, loading, aim, work, turn, step, land, inhale, run } = m;
    // A longer stock movement keeps the carbine kick visible between frames.
    const punch = a.role === 2 && a.slot === 3
        ? Math.pow(kick, 0.72) * (1.14 - 0.25 * aim)
        : kick * (a.role === 0 || a.role === 4 ? 1.15 : 0.94) * (1 - 0.45 * aim);
    const push = shovePose(a, m.time, reduced);
    const sway = reduced ? 0 : 1 - aim * 0.86;
    const walk = reduced ? 0 : 1 - aim;
    for (const { sign, hand, cuff } of sleeves) {
        const release = sign < 0 ? loading : 0;
        cuff.position.set(
            sign * 0.065 - 0.04 * release,
            -0.09 - 0.106 * release,
            sign < 0 ? -0.18 + 0.117 * release : -0.02,
        );
        cuff.rotation.set(-1.05 + 0.48 * release, 0, sign * 0.25);
        hand.position.set(
            sign * 0.042 - 0.04 * release,
            -0.028 - 0.106 * release,
            sign < 0 ? -0.26 + 0.117 * release : -0.06,
        );
        hand.rotation.set(1.08 + 0.48 * release, 0, 0);
    }
    body.position.set(
        0.195 - 0.19 * aim + walk * (step * 0.015 - 0.019 * m.side) - sway * turn * 0.006,
        -0.194 +
            0.109 * aim +
            walk * (m.bob * 0.012 - 0.018 * run) +
            sway * (0.003 * inhale - 0.047 * land - 0.004 * m.nod) -
            loading * 0.125 -
            work * 0.09,
        -0.39 + punch * 0.094 + loading * 0.04 + sway * (m.brake * 0.014 + land * 0.019) - 0.19 * push,
    );
    body.rotation.set(
        punch * 0.158 - loading * 0.29 - walk * run * 0.1 - sway * (m.nod * 0.013 + land * 0.075),
        0.05 * (1 - aim) + sway * turn * 0.009,
        0.32 * push - punch * 0.05 - loading * 0.55 - walk * (step * 0.022 + 0.04 * m.side) - sway * 0.011 * turn,
    );
}

// Keep the authored fall independent of render history, including when
// the first received snapshot is of someone already on the ground.
function casualty(rig, a, time, ground, clear) {
    const { root, body, limbs, head, prop, pack } = rig;
    const weight = clamp((a.fall?.speed || 0) / 4, 0, 1);
    const cycle = Math.sin(a.pace * 2.35) * weight;
    const bend = a.height < 1 ? 0 : 0.42 * clamp((1.75 - a.height) / 0.57, 0, 1);
    root.position.set(a.x, a.y, a.z);
    root.rotation.set(0, -a.yaw - Math.PI / 2, 0, 'YXZ');
    body.position.set(0, 0.9 - bend + Math.abs(cycle) * 0.037, 0);
    body.rotation.set(-0.05 - weight * 0.085 - (a.fall?.using ? 0.19 : 0), cycle * 0.055, 0, 'XYZ');
    head.rotation.set(a.pitch + 0.04, -cycle * 0.055, 0, 'XYZ');
    pack.position.set(0, 0, 0);
    pack.rotation.set(0, 0, 0);
    prop.visible = !a.fall?.using;
    prop.rotation.set(clamp(a.pitch, -0.68, 0.64), 0.27, 0, 'YXZ');
    prop.position.set(0.074, 0.36, -0.21);
    if (a.height < 1) {
        prop.rotation.set(Math.PI / 2 + clamp(a.pitch, -0.08, 0.5), 0.08, -0.1, 'YXZ');
        prop.position.set(0.22, 0.52, 0.035);
    }
    for (const { thigh, leg, boot, upper, arm, sign } of limbs) {
        const stride = cycle * sign;
        upper.position.set(sign * 0.23, 0.47, 0);
        boot.position.set(0, -0.43, 0);
        thigh.rotation.set(stride * 0.53 + 0.21 * weight + bend * 2.5, 0, 0, 'XYZ');
        leg.rotation.set(-bend * 4.89 - (0.23 + Math.max(0, -stride) * 0.52) * weight, 0, 0);
        boot.rotation.set(-thigh.rotation.x - leg.rotation.x, 0, 0);
        poseArm(upper, arm, sign, prop);
    }
    // Without a physics handoff the reduced-motion pose must settle on its own.
    poseFall(rig, a, fallMotion(a, time, ground, !!rig.reaction), ground, clear);
}

function afterCrawl(rig, a, time) {
    crawlPose(rig, a, Math.min(time, a.fall.crawl.end));
}

// Sample the exact resting pose once at the start, even for a spectator
// arriving mid-crawl. At the end release the bent knees and arms into the
// solver at the new location without replaying the initial fall.
function crawling(rig, a, time, ground, clear, reduced, world, events) {
    const c = a.fall.crawl;
    const saved = rig.crawl;
    if (!saved || saved.start !== c.start || saved.hit !== a.hit || saved.life !== a.life || saved.quiet !== reduced) {
        const source = { ...a, x: c.x, y: c.y, z: c.z, fall: { ...a.fall, crawl: null } };
        if (source.fall.slide?.at >= c.start) source.fall.slide = null;
        if (reduced) casualty(rig, source, c.start, ground, clear);
        else {
            ragdoll(rig, source, c.start, ground, clear, world, casualty);
            woundedMotion(rig, source, c.start);
        }
        rig.crawl = null;
        crawlPose(rig, a, c.start, reduced);
        rig.crawl.quiet = reduced;
        rig.fall = rig.reaction = null;
    }
    if (reduced || time < c.end) return crawlPose(rig, a, Math.min(time, c.end), reduced);
    const resting = { ...a, fall: { from: c.yaw, crawl: c, slide: a.fall.slide } };
    ragdoll(rig, resting, time, ground, clear, world, afterCrawl, events);
}

// Interpolate between two different joint solutions only at a change of
// support. Use the outgoing pose for positions and ordinary transitions.
function transitions(rig) {
    const sole = new T.Vector3();
    const joints = [
        rig.root,
        rig.body,
        rig.head,
        rig.pack,
        rig.prop,
        ...rig.limbs.flatMap((l) => [l.thigh, l.leg, l.boot, l.upper, l.arm]),
    ].map((node) => ({ node, p: new T.Vector3(), q: new T.Quaternion() }));
    let state,
        life,
        previous,
        start,
        dismount,
        rising,
        rise,
        wounded,
        duration = 0;
    return (a, time, reduced, launch) => {
        const mode = a.hp === 0 || a.fall?.launch ? 'down' : a.climbing ? 'ladder' : 'ground';
        if (life !== a.life || time < previous - 1e-6 || (!launch && time - previous > 0.18)) {
            duration = 0;
            rise = null;
        } else if (mode !== state && state) {
            dismount = state === 'ladder' && mode === 'ground';
            rising = state === 'down' && mode === 'ground';
            rise = rising && (wounded || launch) && !reduced && a.height >= 1 ? startRise(rig, a, time, launch) : null;
            duration = rise ? 0 : mode === 'down' ? 0.105 : rising ? launch?.riseTime ?? 0.38 : dismount ? 0.275 : 0.075;
            start = launch?.riseAt ?? time;
            for (const { node, p, q } of joints) {
                p.copy(node.position);
                q.copy(node.quaternion);
            }
        }
        const last = previous;
        state = mode;
        life = a.life;
        previous = time;
        wounded = !a.hp && a.down > time;
        if (reduced) rise = null;
        if (rise) return () => {
            if (!rise(a, time)) rise = null;
        };
        if (!duration || time - start >= duration) return null;
        return () => {
            const previousT = (last - start) / duration;
            const t = (time - start) / duration;
            const amount = 1 - ease(t, 0, 1);
            for (const { node, p, q } of joints) {
                node.position.lerp(p, amount);
                if (rising) {
                    // A turning, recovering leg can pass 180 degrees from the
                    // fallen pose. Advance from the last rendered orientation
                    // by the fraction of the remaining blend due this frame.
                    const delay = node === rig.head || node === rig.body ? 0.18 : 0;
                    const remaining = Math.max(1e-8, 1 - ease(previousT, delay, 1));
                    node.quaternion.slerp(q, Math.min(1, (1 - ease(t, delay, 1)) / remaining));
                    q.copy(node.quaternion);
                } else node.quaternion.slerp(q, amount);
            }
            if (rising) {
                // Let the lower boot support the body as the knees fold
                // underneath it. Hand back to terrain contact before toe-off.
                let lowest = rig.root.position.y;
                for (const { boot } of rig.limbs) lowest = Math.min(lowest, boot.getWorldPosition(sole).y);
                rig.root.position.y += (rig.root.position.y - lowest) * (1 - ease(t, 0.72, 1));
            }
            if (dismount) rig.root.position.y += 0.079 * Math.sin(Math.PI * t);
        };
    };
}

export function armory(kit) {
    const glass = scopeGlass();
    // A boot, sleeve or shared helmet needs one GPU mesh for all soldiers
    // using the same actual colours, regardless of class and skin variant.
    const used = new Map();
    function partKey(name, palette) {
        let slots = used.get(name);
        if (!slots) {
            const ids = new Set(), data = kit.parts[name];
            for (let i = 7; i < data.length; i += 8) ids.add(data[i]);
            used.set(name, slots = [...ids]);
        }
        let key = name;
        for (const i of slots) key += '/' + palette[i];
        return key;
    }
    const cache = new Map(),
        material = new T.MeshLambertMaterial({ vertexColors: true });
    material.onBeforeCompile = applyFinish;
    const group = (parent, x = 0, y = 0, z = 0) => {
        const node = new T.Group();
        node.position.set(x, y, z);
        parent.add(node);
        return node;
    };
    function soldier(team, role, variation, first = false) {
        const root = new T.Group(),
            body = group(root, 0, 0.9, 0);
        const colors = uniformColors(team, role, variation), palette = colors.map(v => new T.Color(v));
        const outfit = [];
        const add = (parent, name, x = 0, y = 0, z = 0) => {
            const key = partKey(name, colors);
            let geo = cache.get(key);
            if (!geo) {
                geo = partGeometry(kit.parts[name], palette, name);
                // The 1 cm glove and 2 cm sleeve grids share several wrist
                // planes. Inset the leather and stagger the end caps without
                // moving the joint used for grips or the climbing solver.
                if (name === 'hand') geo.scale(0.94, 1, 0.94).translate(0, -0.002, 0);
                cache.set(key, geo);
            }
            const node = new T.Mesh(geo, material);
            node.userData.uniformPart = !first;
            node.castShadow = !first;
            node.receiveShadow = true;
            node.position.set(x, y, z);
            parent.add(node);
            if (!first && !/^(prop|pack|helmet)/.test(name)) {
                skin.push(node);
                outfit.push({ node, name, uniform: geo });
            }
            return node;
        };
        // Swap only the surfaces. The same bones continue the existing
        // fall, breathing, crawl, wounds and eventual recovery.
        let stripped = false, charred = false;
        function changeOutfit(taken, burnt) {
            charred = burnt;
            stripped = taken;
            pack.visible = !taken;
            const bare = palette.slice();
            bare[5] = palette[6];
            bare[10] = new T.Color(0xc3c6b8);
            bare[11] = new T.Color(0x697f82);
            bare[12] = new T.Color(0xf3ecd6);
            for (const { node, name, uniform } of outfit) {
                const barePart = taken && !name.startsWith('face');
                if (!barePart && !burnt) {
                    node.geometry = uniform;
                    continue;
                }
                const part = !barePart || name === 'hand' ? name : 'bare-' + name;
                const key = burnt ? 'char/' + partKey(part, colors) : 'bare/' + variation + '/' + name;
                if (!cache.has(key)) cache.set(key, partGeometry(kit.parts[part], barePart ? bare : palette, part, burnt));
                node.geometry = cache.get(key);
            }
        }
        const limbs = [],
            sleeves = [],
            skin = [];
        let head, prop, helmet, pack;
        if (!first) {
            add(body, 'torso');
            pack = add(body, 'pack' + role);
            head = group(body, 0, 0.52, -0.035);
            add(head, facePart(variation));
            helmet = add(head, 'helmet' + team);
            for (const sign of [-1, 1]) {
                const thigh = add(root, 'thigh', sign * 0.108, 0.89, 0);
                const leg = add(thigh, 'leg', 0, -0.4, 0);
                const boot = add(leg, 'boot', 0, -0.43, 0);
                const upper = add(body, 'upper', sign * 0.23, 0.47, 0);
                const arm = add(upper, 'arm', 0, -0.28, 0);
                add(arm, 'hand', 0, -0.26, 0);
                limbs.push({ thigh, leg, boot, upper, arm, sign, foot: {} });
            }
            prop = add(body, 'prop' + role, 0.074, 0.36, -0.21);
        } else {
            body.position.set(0, 0, 0);
            prop = add(body, 'prop' + role);
            for (const sign of [-1, 1]) {
                const cuff = add(body, 'arm', sign * 0.065, -0.09, sign < 0 ? -0.18 : -0.02);
                cuff.rotation.x = -1.05;
                cuff.rotation.z = sign * 0.25;
                const hand = add(body, 'hand', sign * 0.042, -0.028, sign < 0 ? -0.26 : -0.06);
                hand.rotation.x = 1.08;
                sleeves.push({ sign, hand, cuff });
            }
            for (const sleeve of sleeves) {
                sleeve.upper = add(body, 'upper');
                sleeve.upper.visible = false;
            }
        }
        const receiver = prop, regular = receiver.geometry;
        let lens;
        if (role === 4) {
            // WebGL hides the source mesh when instancing opaque parts.
            // Attach the glass alongside it under the same animation pivot.
            prop = group(body);
            prop.position.copy(receiver.position);
            receiver.position.set(0, 0, 0);
            lens = glass.clone();
            prop.add(receiver, lens);
        }
        const rig = { root, body, limbs, head, prop, pack, sleeves };
        const sample = movement();
        const transition = first ? null : transitions(rig);
        const fragment = first ? null : detachedPart(rig);
        const update = (a, time, aim, ground, clear, reduced = false, world = null, events, patient, bodies) => {
            if (first) {
                const m = sample(a, time, ground, reduced, aim, patient);
                hands(rig, a, m, reduced);
                return m;
            }
            root.scale.y = 1;
            rig.support = bodies?.below(a);
            const item =
                a.slot === 1
                    ? 'knife'
                    : a.slot === 2
                      ? 'pistol'
                      : a.role === 0 && a.slot === 5
                        ? a.flame ? 'flame' : 'launcher'
                        : a.role === 0 && a.slot === 6
                          ? 'mortar'
                          : null;
            if (item && !cache.has(item)) {
                const mesh = heldItem(item);
                mesh.material.dispose();
                cache.set(item, mesh.geometry.scale(0.8, 0.8, 0.8).translate(0, -0.04, -0.055));
            }
            receiver.geometry = item ? cache.get(item) : regular;
            if (lens) lens.visible = !item;
            const launch = a.hp && a.fall?.launch;
            const recovery = launch && time >= launch.riseAt && launch.stance ? launch : undefined;
            if (recovery) {
                // Capture a settled pose even when switching perspectives or
                // rebuilding the renderer in the middle of the rise.
                if (rig.risingFrom !== recovery.at) {
                    const down = { ...a, height: recovery.height };
                    transition(down, recovery.riseAt - 0.001, reduced);
                    if (reduced) casualty(rig, down, recovery.riseAt, ground, clear);
                    else ragdoll(rig, down, recovery.riseAt, ground, clear, world, casualty);
                    rig.risingFrom = recovery.at;
                }
                a = { ...a, height: recovery.stance, fall: null };
            } else rig.risingFrom = undefined;
            const finish = transition(a, time, reduced, recovery);
            const taken = !a.hp && !!a.uniformTaken;
            const burnt = !a.hp && !!a.charred;
            if (taken !== stripped || burnt !== charred) changeOutfit(taken, burnt);
            helmet.visible = !taken && a.helmet !== false;
            let m;
            const fallen = !a.hp || a.fall?.launch;
            if (!a.fall?.crawl) rig.crawl = null;
            if (!fallen || reduced || !a.fall) rig.reaction = null;
            if (fallen) {
                if (a.fall?.crawl && time >= a.fall.crawl.start) {
                    crawling(rig, a, time, ground, clear, reduced, world, events);
                } else if (!a.fall || (reduced && !rig.support && !rig.fall)) {
                    rig.fall = null;
                    casualty(rig, a.fall?.launch ? { ...a, height: a.fall.launch.height } : a, time, ground, clear);
                } else {
                    ragdoll(rig, a, time, ground, clear, world, casualty, events);
                }
            } else {
                rig.fall = null;
                m = sample(a, time, ground, reduced, aim, patient);
                if (a.climbing) {
                    pack.position.set(0, 0, 0);
                    pack.rotation.set(0, 0, 0);
                    for (const { upper, sign } of limbs) upper.position.set(sign * 0.23, 0.47, 0);
                    climbPose(rig, a);
                } else alive(rig, a, m, ground, reduced, clear);
            }
            finish?.();
            if (finish && fallen && rig.fall) limitPose(rig);
            if (taken) prop.visible = false;
            fragment(a, time, ground, reduced, world);
            if (fallen) bodies?.place(rig, a, time);
            // Only the passive skeleton carries weight. A call for help must
            // never lift another soldier or penetrate the body above it.
            if (fallen && !reduced && rig.fall && !a.fall?.overrun && (!a.fall?.ledge || a.fall.ledge.released))
                woundedMotion(rig, a, time);
            if (rig.flinches || (fallen && events?.length)) woundedHit(rig, a, time, events, reduced);
            if (a.fall?.overrun) {
                const t = reduced ? 1 : clamp((time - a.fall.overrun.at) / 0.34, 0, 1);
                root.scale.y = 1 - 0.78 * t * t * (3 - 2 * t);
                prop.visible = false;
            }
            return finish ? null : m;
        };
        return { root, body, prop, skin, update, team, role, variation };
    }
    return {
        soldier,
        detail(enabled) {
            const shader = enabled ? unitGrain : applyFinish;
            if (material.onBeforeCompile === shader) return;
            material.onBeforeCompile = shader;
            material.needsUpdate = true;
        },
        dispose: () => {
            cache.forEach((g) => g.dispose());
            cache.clear();
            glass.geometry.dispose();
            glass.material.dispose();
            material.dispose();
        },
    };
}
