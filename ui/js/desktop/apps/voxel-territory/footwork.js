import * as T from 'three';
import { clamp, wrap } from './maps.js';
import { ease } from './motion.js';

const mix = (a, b, t) => a + (b - a) * t;
const axis = new T.Vector3(),
    along = new T.Vector3(),
    normal = new T.Vector3(),
    knee = new T.Vector3();
const basis = new T.Matrix4(),
    angles = new T.Euler();
const joint = new T.Vector3(),
    shin = 0.38,
    reachLimit = 0.4 + shin - 0.0005;

// Solve in pelvis space. The bend plane passes through the ankle and a
// forward, slightly outward knee pole. Undo both joints at the boot so a
// planted sole retains its own world heading, even in a turn.
export function plantLeg({ sign, thigh, leg }, f, outward, lift) {
    along.set(f.rx, f.ry, f.rz).sub(thigh.position);
    const d = clamp(along.length(), 0.075, reachLimit);
    along.normalize();
    normal.set(sign * outward, lift, -1);
    axis.crossVectors(along, normal).normalize();
    normal.crossVectors(axis, along).normalize();
    const span = (0.4 ** 2 - shin ** 2 + d * d) / (2 * d);
    knee.copy(along)
        .multiplyScalar(span)
        .addScaledVector(normal, Math.sqrt(Math.max(0, 0.16 - span * span)));
    knee.normalize().negate();
    normal.crossVectors(axis, knee);
    thigh.quaternion.setFromRotationMatrix(basis.makeBasis(axis, knee, normal));
    leg.rotation.set(-Math.acos(clamp((d * d - 0.4 ** 2 - shin ** 2) / (2 * 0.4 * shin), -1, 1)), 0, 0);
}

export function orientBoot({ thigh, leg, boot }, sole) {
    boot.quaternion.multiplyQuaternions(thigh.quaternion, leg.quaternion).invert().multiply(sole);
    boot.position.set(0, -0.079, 0).applyQuaternion(boot.quaternion);
    boot.position.y -= shin;
}

// Plant in absolute coordinates. Only move a supporting foot if a sharp
// correction takes the hip out of reach, or the actor takes a pivot step.
function place(m, limb, floor, busy, c, s) {
    const { sign, foot: f } = limb;
    const phase = (m.phase + (sign < 0 ? 0.5 : 0)) % 1;
    const t = clamp((phase - m.contact) / (1 - m.contact), 0, 1);
    const swing = Math.sin(Math.PI * t);
    const reach = 0.5 * m.stride * m.contact;
    const walking = m.move > 0.045 && m.prone < 0.8;
    const track = 0.128 + 0.034 * m.crouch + 0.105 * Math.abs(m.side) + 0.031 * m.prone;
    const width = sign * (track + 0.025 * swing * m.move);
    const rest = -sign * (0.055 + 0.034 * m.seed);
    const moving =
        t > 0
            ? reach * (2 * ease(t, 0, 1) - 1) -
              Math.min(1.42, m.stride * (1 - m.contact)) * (1 - 0.77 * Math.abs(m.side)) * t * (1 - t) * (1 - 2 * t)
            : reach - m.stride * phase;
    const stride = (moving * m.move) / Math.max(0.7, m.speed);
    const x = m.x - width * s + rest * c * (1 - m.move) + m.vx * stride;
    const z = m.z + width * c + rest * s * (1 - m.move) + m.vz * stride;
    const yaw = m.pelvis + sign * (0.085 + 0.13 * m.crouch);
    let lift = m.move * (0.105 + 0.235 * m.run) * swing ** 1.55 * (1.16 - 0.44 * t);
    let roll = m.move * swing * (-0.38 - m.run * 0.85 + (0.71 + 0.97 * m.run) * ease(t, 0.26, 0.88));
    const reset = m.reset || f.x === undefined;
    if (reset) {
        f.x = x;
        f.z = z;
        f.angle = yaw;
        f.stance = false;
        f.pivot = 0;
        f.sole ??= new T.Quaternion();
    }
    if (!walking && m.air < 0.1 && m.prone < 0.8) {
        // Turn in place by lifting one foot, then moving the other. Allow a
        // small natural split stance rather than swivelling about both heels.
        const adjust = Math.hypot(f.x - x, f.z - z) > 0.088 || Math.abs(wrap(yaw - f.angle)) > 0.38;
        if (!busy && !f.pivot && adjust) {
            f.pivot = 0.001;
            f.fromX = f.x;
            f.fromZ = f.z;
            f.fromAngle = f.angle;
        }
        if (f.pivot) {
            f.pivot = Math.min(1, f.pivot + m.dt * 5.8);
            const u = ease(f.pivot, 0, 1);
            f.x = mix(f.fromX, x, u);
            f.z = mix(f.fromZ, z, u);
            f.angle = f.fromAngle + wrap(yaw - f.fromAngle) * u;
            lift = 0.062 * Math.sin(f.pivot * Math.PI);
            if (f.pivot === 1) f.pivot = 0;
        }
        f.stance = false;
    } else {
        f.pivot = 0;
        const contact = walking && !t && m.air < 0.1;
        if (!contact || !f.stance || Math.hypot(f.x - m.x, f.z - m.z) > 0.54) {
            // A reversal changes both stride length and the stance interval.
            // Retarget from this shoe, never from an earlier step's toe-off.
            const distance = Math.hypot(x - f.x, z - f.z);
            const reach = m.dt * (2.8 + 1.63 * m.speed);
            const u = distance > reach ? reach / distance : 1;
            f.x = mix(f.x, x, u);
            f.z = mix(f.z, z, u);
            f.angle += wrap(yaw - f.angle) * (contact ? 1 : 1 - Math.exp(-22 * m.dt));
        }
        f.stance = contact;
    }
    const radius = Math.hypot(f.x - m.x, f.z - m.z);
    if (radius > 0.515) {
        f.x = mix(m.x, f.x, 0.515 / radius);
        f.z = mix(m.z, f.z, 0.515 / radius);
    }
    const dx = f.x - m.x,
        dz = f.z - m.z;
    // A lateral shuffle has a leading and trailing foot. Leave space
    // for the opposite shin rather than crossing legs at the midline.
    f.rx = sign * Math.max(0.092, sign * (-s * dx + c * dz));
    f.rz = -c * dx - s * dz;
    let ground = floor ? floor(f.x, f.z, m.y) : m.y;
    // A recovering actor can stand just inside a crater, with the
    // preferred heel position inside a taller riser. Keep that foot on
    // the near tread instead of treating the solid lip as a drop.
    if (!walking && m.air < 0.1 && m.y < 0 && ground > m.y + 0.34) {
        for (const step of [0.14, -0.14, 0.24, -0.24]) {
            const h = floor(m.x - s * f.rx - c * step, m.z + c * f.rx - s * step, m.y);
            if (Math.abs(h - m.y) > 0.26) continue;
            f.rz = step;
            ground = h;
            break;
        }
    }
    // A boot crossing the edge of a ramp can sample two unrelated levels
    // on adjacent frames. Follow the tread, but release support over a drop.
    const delta = ground - m.y;
    const support = m.y + delta * (1 - ease(Math.abs(delta), 0.24, 0.4));
    const travel = Math.abs(m.slope) + m.dt * (2.8 + 7 * m.air);
    f.ground = reset ? support : clamp(support, f.ground - travel, f.ground + travel);
    const base = (f.ground - m.y) * (1 - m.air);
    let grade = 0,
        bank = 0;
    if (floor && m.air < 0.1) {
        const co = Math.cos(f.angle),
            si = Math.sin(f.angle);
        const toe = floor(f.x + co * 0.16, f.z + si * 0.16, m.y) - ground;
        const edge = floor(f.x - si * 0.08, f.z + co * 0.08, m.y) - ground;
        if (Math.abs(toe) < 0.12) grade = Math.atan2(toe, 0.16);
        if (Math.abs(edge) < 0.062) bank = Math.atan2(edge, 0.08);
    }
    const air = m.air;
    f.rx = mix(f.rx, sign * 0.148, air);
    // Carry the trailing leg through takeoff instead of switching legs
    // mid-flight whenever a run happens to leave the opposite foot behind.
    const trail = sign * (1 - m.move + m.step * m.forward);
    f.rz = mix(f.rz, 0.18 + 0.29 * trail, air);
    lift = mix(lift, 0.21 + 0.065 * trail, air);
    roll = mix(roll, -0.43 - 0.24 * trail, air);
    f.pitch = mix(grade * (1 - swing) + roll, -1.2, m.prone);
    f.bank = bank * (1 - swing) * (1 - m.prone);
    const rise = 0.02 + Math.abs(Math.sin(roll)) * (roll < 0 ? 0.2 : 0.1);
    f.ry = mix(base + lift + rise, 0.223 + 0.026 * m.step * sign, m.prone);
    f.rx = mix(f.rx, sign * (0.2 + 0.105 * (1 + sign * m.step)), m.prone);
    f.rz = mix(f.rz, 0.53 - 0.1 * m.step * sign, m.prone);
    // The kit origin is at the sole. Aim the lower leg at the ankle
    // inside the boot, not at a point on the pavement under the heel.
    f.sole.setFromEuler(angles.set(f.pitch, wrap(m.pelvis - f.angle), f.bank, 'YXZ'));
    joint.set(0, 0.079, 0).applyQuaternion(f.sole);
    f.rx += joint.x;
    f.ry += joint.y;
    f.rz += joint.z;
}

export function footwork(rig, m, floor, hit) {
    const { limbs } = rig;
    const c = Math.cos(m.pelvis),
        s = Math.sin(m.pelvis);
    const sway = (0.032 - 0.014 * m.run) * m.support + 0.012 * m.curve + 0.016 * m.prone * m.step;
    // A medic shifts forward over planted boots as the knees bend. Keep
    // the weight back when the casualty is already directly underneath.
    const brace = m.aid * (1 - m.prone);
    const reach = brace ? ease(Math.hypot(m.px - m.x, m.pz - m.z), 0.39, 0.94) : 0;
    const depth = 0.105 * m.crouch + 0.009 * m.move - 0.245 * m.prone - 0.19 * brace * reach;
    let height =
        0.836 - 0.31 * m.crouch - 0.08 * brace - 0.04 * m.move + (0.024 + 0.035 * m.run) * m.bob - 0.147 * m.land - 0.035 * m.flinch;
    let limit = Infinity;
    for (const limb of limbs) {
        const f = limb.foot;
        place(m, limb, floor, limbs[limb.sign < 0 ? 1 : 0].foot.pivot, c, s);
        if (hit?.part === 'legs' && hit.side === limb.sign) {
            // Pull just this boot off its plant. Solve hip height and both
            // joints against the new target rather than bending a fixed knee.
            f.rx += hit.right * 0.049;
            f.rz -= hit.forward * 0.049;
            f.ry += hit.weight * 0.018;
        }
        const x = f.rx - sway - limb.sign * 0.111,
            z = f.rz - depth;
        limit = Math.min(limit, f.ry + Math.sqrt(Math.max(0.15, reachLimit ** 2 - x * x - z * z)));
    }
    height = mix(Math.min(height, limit), 0.218, m.prone);
    // Follow continuous ramps at travel speed. Absorb the remaining height
    // of sudden risers through the knees, without accumulating a vertical lag.
    if (!m.reset && m.hipY !== undefined) {
        const rise = m.dt * (1.55 + 2 * m.crouch + 8 * m.air * ease(m.flight, 0, 0.1));
        const previous = m.hipY - m.y + m.slope;
        height = Math.min(limit, Math.max(height - 0.26, clamp(height, previous - 1.6 * rise, previous + rise)));
    }
    m.hipY = m.y + height;
    m.hip = height;
    m.sway = sway;
    m.depth = depth;
    for (const limb of limbs) {
        limb.thigh.position.set(limb.sign * 0.111 + sway, height, depth);
        plantLeg(limb, limb.foot, 0.13 + 0.25 * m.crouch + 1.5 * m.prone, -0.15 * m.prone);
        orientBoot(limb, limb.foot.sole);
    }
}
