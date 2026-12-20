import { Matrix4, Quaternion, Vector3 } from 'three';
import { atRest, bodyFrom, contactsChanged, dt, simulate, sampleBody } from './dynamics.js';
import { clamp } from './maps.js';
import { pivot } from './edge-pose.js';
import { FRAME, TREE } from './erosion.js';
import { solveLimbs, limitPose, settleLimbs } from './joint-limits.js';
import { trace } from './world.js';

// World-space articulated body. The shoulders and pelvis form a rigid
// cage with the neck and pack. The hands, head, knees and ankles can
// slide, catch against a wall or hang over the edge of a broken floor.
const radii = [0.174, 0.174, 0.176, 0.176, 0.177, 0.14, 0.226,
    0.117, 0.155, 0.104, 0.115, 0.117, 0.155, 0.104, 0.115, 0.098, 0.098, 0.072];
// Keep the torso constraints intact but remove the padding of the helmet,
// boots and pack when the uniform is taken.
const bareRadii = [0.124, 0.124, 0.12, 0.12, 0.115, 0, 0.12,
    0.094, 0.085, 0.071, 0.06, 0.094, 0.085, 0.071, 0.06, 0, 0, 0.072];
const weights = [6, 6, 5, 5, 4, 7, 4.5, 4, 2.4, 2.3, 1.4, 4, 2.4, 2.3, 1.4, 1.65, 1.65, 1];
// For each limb, specify the root, hinge, extremity, oriented torso axis
// and minimum cosine of the bend. The elbows bend opposite the knees.
const hinges = Float64Array.of(
    0, 7, 8, 0, 1, 0.46, 1, 11, 12, 0, 1, 0.46,
    2, 9, 10, 3, 2, 0.09, 3, 13, 14, 3, 2, 0.09,
);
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
    const launch = a.fall?.launch;
    const origin = launch || a.fall?.slide;
    if (origin) a = { ...a, x: origin.x, y: origin.y, z: origin.z, height: launch?.height ?? a.height };
    pose(rig, a, stamp - dt, floor, world.clear);
    const previous = capture(rig), previousY = rig.root.position.y;
    pose(rig, a, stamp, floor, world.clear);
    const points = capture(rig);
    const vertical = clamp((rig.root.position.y - previousY) / dt, -24, 0);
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
        bind(side, k + 1, 0.305, 0.828);
        bind(1 - side, k, 0.393, 0.581);
        bind(1 - side, k + 1, 0.35, 0.99);
        bind(side + 2, k, 0.54, 0.895);
        bind(side + 2, k + 2, 0.28);
        bind(k + 2, k + 3, 0.332);
        bind(side + 2, k + 3, 0.19, 0.607);
        bind(5, k + 2, 0.275, 0.69);
        bind(6, k + 3, 0.29, 1.03);
        bind(6, side + 2, 0.257, 0.373);
        bind(side, 6, 0.626, 0.717);
        bind(5, k + 3, 0.255, 0.91);
    }
    // Repel hands and forearms from the chest, hips, thighs and pack.
    // These are one-sided contacts. Adjacent joints may share a socket.
    for (const i of [9, 10, 13, 14]) {
        for (const j of [0, 1, 4, 7, 11, 15, 16])
            bind(i, j, (radii[i] + radii[j]) * 0.86, Infinity, 0.62);
    }
    for (const i of [9, 10]) for (const j of [13, 14])
        bind(i, j, (radii[i] + radii[j]) * 0.88, Infinity, 0.65);
    for (const i of [8, 12]) {
        bind(i, 5, 0.3, Infinity);
        bind(i, 6, 0.39, Infinity);
        bind(i, i === 8 ? 11 : 7, 0.23, Infinity);
    }
    body.joints = points.length - 1;
    body.frames = rig.limbs.flatMap(({ thigh, leg, upper, arm }) => [[thigh, leg], [upper, arm]].map(([node, child]) => {
        const q = node.getWorldQuaternion(new Quaternion());
        const bend = child.quaternion.angleTo(new Quaternion());
        return { q, last: q.clone(), local: null, bend, lastBend: bend };
    }));
    body.hinges = hinges;
    bind(7, 11, 0.226, 0.79);
    bind(8, 12, 0.24, 1.25);
    body.bonds = Float64Array.from(body.bonds);
    body.bind = null;
    const dir = a.fall?.from ?? a.yaw, run = a.fall?.speed || 0;
    const wound = !launch && !a.fall?.crawl && a.fall?.wound;
    for (let i = 0; i < points.length; i++) {
        const v = points[i].sub(previous[i]).multiplyScalar(1 / dt);
        // Cap animated joint speeds separately from a fall through a floor.
        v.y -= vertical;
        v.clampLength(0, 3.8);
        v.y += vertical;
        if (wound?.kind === 'loose') {
            // Release the limbs at once. Vary the angular impulse around
            // the hips once per injury, never per frame or per observer.
            const arm = body.p[i * 10 + 1] - a.y;
            const spin = arm * (1.46 + 0.24 * wound.spin);
            const kick = i === 7 || i === 11 ? 1.55 : i === 8 || i === 12 ? 0.65 : 0;
            const twist = (i === 2 || i === 9 || i === 10 ? -1 : i === 3 || i === 13 || i === 14 ? 1 : 0)
                * wound.side * 0.42;
            v.set(spin * Math.cos(wound.angle) + (kick + twist) * Math.cos(a.yaw) - 0.24 * Math.cos(dir),
                vertical - (i < 2 ? 1.06 : 0.58) + twist,
                spin * Math.sin(wound.angle) + (kick + twist) * Math.sin(a.yaw) - 0.24 * Math.sin(dir));
        } else if (wound) {
            // Keep the momentum of the sampled pose and tip the shoulders
            // forward over the knees, independent of the incoming shot.
            const forward = i >= 2 && i <= 6 ? 0.58 : 0;
            v.x += forward * Math.cos(a.yaw);
            v.z += forward * Math.sin(a.yaw);
        } else if (launch) {
            // Differential shoulder and boot velocities rotate the torso
            // while its centre travels with the simulated actor.
            const arm = body.p[i * 10 + 1] - launch.y - 0.87;
            const spin = arm * (launch.height < 1 ? 0.45 : 3.25);
            // The hips fall farther than the feet. Account for the extra
            // airtime and the horizontal momentum already carried by spin.
            const drift = clamp(0.11 + 0.165 * launch.vy, 0.25, 0.82);
            v.set(launch.vx * drift - spin * Math.cos(dir), launch.vy + (i >= 7 ? 0.22 : 0),
                launch.vz * drift - spin * Math.sin(dir));
            // An off-centre hit releases the two sides at different speeds.
            // Swing hands out, flex one knee and let the other leg trail.
            if (i >= 7 && i < 15) {
                const side = i < 11 ? -1 : 1, joint = (i - 7) % 4;
                const wave = clamp(launch.vy / 4.5, 0, 1);
                const lead = (Math.sin(dir - a.yaw) < 0 ? -1 : 1) === side;
                const spread = side * wave * (joint === 3 ? 2.45 : joint === 2 ? 1.15 : 0.63);
                const bend = wave * (joint === 0 ? (lead ? 1.62 : 0.52) : joint === 1 ? -0.85 : -0.32);
                v.x += bend * Math.cos(a.yaw) - spread * Math.sin(a.yaw);
                v.z += bend * Math.sin(a.yaw) + spread * Math.cos(a.yaw);
                v.y += wave * (joint === 3 ? (lead ? 1.8 : -0.68) : joint === 1 && lead ? 1.06 : 0);
            }
        } else {
            const push = a.fall?.crawl ? 0 : (i >= 7 ? 0.23 : 0.64) * (a.height < 1 ? 0.3 : 1);
            v.x += 0.12 * run * Math.cos(a.yaw) - push * Math.cos(dir);
            v.z += 0.12 * run * Math.sin(a.yaw) - push * Math.sin(dir);
        }
        v.toArray(body.velocity, i * 10);
    }
    if (a.fall?.ledge) body.pivot = { edge: a.fall.ledge, initial: body.p.slice(0, 40) };
    body.wound = !!wound;
    body.hit = a.hit;
    body.life = a.life;
    body.direction = dir;
    body.start = body.release = stamp;
    body.woke = 0;
    body.cuts = world.map?.cuts.length;
    body.broken = world.map?.broken?.length;
    body.open = world.map?.open;
    return body;
}

const basis = new Matrix4(), right = vector(), up = vector(), forward = vector(), hips = vector();
const axis = vector(), goal = vector(), current = vector(), propPoint = vector();
const inverse = new Quaternion(), desired = new Quaternion(), twist = new Quaternion(), propRotation = new Quaternion();

const localY = new Vector3(0, 1, 0), localX = new Vector3(1, 0, 0);
function aim(node, child, parent, frame, alpha, weight) {
    desired.slerpQuaternions(frame.last, frame.q, alpha).premultiply(twist);
    if (parent) desired.premultiply(inverse.copy(parent).invert());
    node.quaternion.slerp(desired, weight);
    const bend = frame.lastBend + alpha * (frame.bend - frame.lastBend);
    desired.setFromAxisAngle(localX, parent ? bend : -bend);
    child.quaternion.slerp(desired, weight);
}

function fit({ root, body, head, limbs, prop, fall }, weight, alpha) {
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
    goal.subVectors(sample[6], sample[4]).normalize().applyQuaternion(inverse);
    axis.copy(localY).applyQuaternion(head.quaternion);
    desired.setFromUnitVectors(axis, goal).multiply(head.quaternion);
    head.quaternion.slerp(desired, weight * 0.72);
    for (let s = 0; s < 2; s++) {
        const { thigh, leg, arm, upper, boot } = limbs[s];
        thigh.position.lerp(sample[s], weight);
        twist.copy(root.quaternion).invert();
        aim(thigh, leg, null, fall.frames[s * 2], alpha, weight);
        aim(upper, arm, body.quaternion, fall.frames[s * 2 + 1], alpha, weight);
        // Keep the foot in the plane of its shin while it relaxes.
        twist.multiplyQuaternions(thigh.quaternion, leg.quaternion).premultiply(root.quaternion);
        current.copy(localY).applyQuaternion(twist.invert());
        const pitch = clamp(-0.23 - current.z * clamp(1.05 - 1.65 * current.y, -0.55, 0.69), -0.73, 0.4);
        boot.quaternion.slerp(desired.setFromAxisAngle(axis.set(1, 0, 0), pitch), weight);
    }
}

// Queue only the small impulse records, never the temporary debris meshes.
// Events may arrive before the display clock reaches their simulation tick.
function reactions(rig, a, time, events) {
    let q = rig.reaction;
    const rest = a.fall?.crawl?.end;
    if (!q || q.hit !== a.hit || q.life !== a.life || time < q.time || rest !== q.rest) {
        q = rig.reaction = { hit: a.hit, life: a.life, pending: [], rest,
            start: rest ?? a.fall?.launch?.at ?? a.hit + (a.fall?.wound?.release ??
                (a.height < 1 ? 0.12 : a.height < 1.6 ? 0.32 : 0.41)) };
    }
    q.time = time;
    const slide = a.fall?.slide;
    if (slide && q.slide !== slide.at && (!rest || slide.at >= rest)) {
        if (!rest && a.fall.wound) q.start = Math.min(q.start, slide.at);
        q.slide = slide.at;
        q.pending.push({ at: slide.at, slide });
    }
    if (events) for (const e of events) {
        const shock = e.type === 'blast';
        if ((!shock && e.type !== 'settle') || e.time < (rest ?? a.hit - 0.02)) continue;
        // The worker has already accounted for this pressure front.
        if (shock && (e.strikes || (a.fall?.launch && e.time <= a.fall.launch.at + 1e-6))) continue;
        const radius = shock ? e.radius : e.whole ? 4.8 : 2.4;
        if (!(radius > 0) || Math.hypot(a.x - e.x, a.z - e.z) > radius + 9) continue;
        if (shock && e.time <= a.hit + 0.06 && Math.hypot(a.x - e.x, a.y + 0.6 - e.y, a.z - e.z) < radius)
            q.start = Math.min(q.start, a.hit + 0.105);
        q.pending.push({ x: e.x, y: e.y, z: e.z, at: e.time, radius, strength: shock ? 8.2 : 2.2 });
    }
    return q;
}

// Local pressure reaches the exposed points independently. A solid slab
// can shield the torso while an arm hanging over its edge still moves.
function impulse(b, e, map) {
    const { p, velocity: v } = b;
    if (e.slide) {
        const { vx, vy, vz } = e.slide;
        if (b.sleeping) v.fill(0);
        for (let i = 0; i < p.length; i += 10) {
            // Differential drag rolls the shoulders and lets the hands trail.
            const scale = clamp(0.75 + (p[i + 1] - e.slide.y) * 0.48 - (i >= 70 ? 0.15 : 0), 0.45, 1.2);
            v[i] += vx * scale;
            v[i + 1] += vy * scale;
            v[i + 2] += vz * scale;
        }
        return true;
    }
    let moved = false;
    for (let i = 0; i < p.length; i += 10) {
        const x = p[i] - e.x, y = p[i + 1] - e.y, z = p[i + 2] - e.z;
        const d = Math.sqrt(x * x + y * y + z * z);
        if (d >= e.radius) continue;
        if (d > 0.06 && map?.bins.length && trace(map, p[i], p[i + 1], p[i + 2],
            -x / d, -y / d, -z / d, d) < d - 0.05) continue;
        const strength = e.strength * (1 - d / e.radius) ** 2 * (0.62 + 0.64 * Math.sqrt(p[i + 3]));
        if (strength < 0.1) continue;
        if (!moved && b.sleeping) v.fill(0);
        const scale = strength / Math.max(0.35, d);
        v[i] += x * scale;
        v[i + 1] += y * scale + strength * 0.39;
        v[i + 2] += z * scale;
        moved = true;
    }
    return moved;
}

function wake(b, time) {
    if (b.sleeping) {
        b.lastRest = b.start + b.tick * dt;
        b.wakeTime = time;
        b.start = time - b.tick * dt;
    }
    b.sleeping = false;
    b.settling = 0;
    b.woke = b.tick;
    b.still = 0;
}

// A hand resting against a step cannot sweep sideways through the lip.
// Check the available room once on settling, including after a new cut.
function armRoom(p, i, floor) {
    for (let j = i; j <= i + 10; j += 10) {
        const x = p[j], y = p[j + 1], z = p[j + 2];
        for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++)
            if (floor(x + 0.31 * u, z + 0.31 * v, y) > y - 0.05) return false;
    }
    return true;
}

// If the pelvis lands high on another body, a folded leg can keep both
// proxy feet planted under the hips while the limited knees point up.
// Let the unsupported weight roll the pelvis off this unstable balance.
// Apply a bounded positional correction before the joint/contact solve,
// not a launch velocity. Sill pivots and airborne bodies remain free.
function settleBridge(b) {
    const p = b.p;
    const rise = (p[1] + p[11] - p[21] - p[31]) * 0.5;
    if (rise < 0.16 || b.pivot || b.tick < 18) return false;
    const left = p[81] <= p[84] + 0.02, right = p[121] <= p[124] + 0.02;
    if (!left && !right && p[61] > p[64] + 0.03) return false;
    const dx = p[0] + p[10] - p[20] - p[30], dz = p[2] + p[12] - p[22] - p[32];
    const step = Math.min(0.012, (rise - 0.16) * 0.14);
    const scale = step / Math.max(0.05, Math.hypot(dx, dz));
    for (const i of [0, 10, 70, 80, 110, 120]) {
        p[i] += dx * scale;
        p[i + 2] += dz * scale;
        if (i < 20) p[i + 1] -= step;
    }
    return step > 0.002;
}

// Bleed off relative limb motion, never the translation of the body.
// This keeps a rocket's throw intact and suppresses alternating impulses
// from neighbouring contact planes in a crater.
function dampJoints(b) {
    if (b.pivot) return;
    const v = b.velocity;
    for (let axis = 0; axis < 3; axis++) {
        const centre = (v[axis] + v[axis + 10] + v[axis + 20] + v[axis + 30]) * 0.25;
        for (let i = axis; i < b.joints * 10; i += 10) {
            if (!b.p[i - axis + 3]) continue;
            v[i] += (centre - v[i]) * (i < 70 ? 0.018 : 0.038);
        }
    }
}

// On rounded shoulders a knee can keep swapping contact normals while the
// trunk has stopped. Measure drift over a quarter second, not just between
// adjacent samples. Only hand off after several points actually bear weight.
function loadedRest(b, steps) {
    if (!b.support || b.pivot || steps < 75 || steps % 15) return false;
    const { p } = b;
    const last = b.trunk ??= new Float64Array(12);
    let contacts = 0, drift = 0;
    for (let j = 0; j < b.joints; j++) {
        const i = j * 10;
        if (p[i + 1] <= p[i + 4] + 0.005) contacts++;
        if (j >= 4) continue;
        for (let k = 0; k < 3; k++) {
            drift += (last[j * 3 + k] - p[i + k]) ** 2;
            last[j * 3 + k] = p[i + k];
        }
    }
    const quiet = b.measured === b.tick - 15 && steps > 75 && contacts >= 3 && drift < 4 * 0.048 ** 2;
    b.measured = b.tick;
    return quiet;
}

function advanceBody(b, until, floor, map) {
    const frame = Math.max(0, (until - b.start) / dt);
    while (!b.sleeping && b.tick < frame) {
        if (b.settling) {
            b.tick++;
            if (settleLimbs(b, floor, map) && --b.settling) continue;
            b.settling = 0;
            b.sleeping = true;
            b.room = [armRoom(b.p, 90, floor), armRoom(b.p, 130, floor)];
            break;
        }
        if (b.pivot) pivot(b, b.start + (b.tick + 1) * dt);
        const tipping = b.support && settleBridge(b);
        dampJoints(b);
        simulate(b, floor, map, 9, 0.075);
        solveLimbs(b);
        // Smooth rotations at the fixed 60 Hz solver rate. The render
        // interpolation remains identical at 30 Hz, 144 Hz and late entry.
        for (const frame of b.frames) {
            frame.q.slerp(frame.last, 0.26);
            frame.bend += (frame.lastBend - frame.bend) * 0.26;
        }
        const steps = b.tick - b.woke;
        b.still = steps >= 45 && !tipping && atRest(b) ? b.still + 1 : 0;
        b.sleeping = b.still >= 9 || steps >= 240 || (!tipping && loadedRest(b, steps));
        if (!b.sleeping) continue;
        // A flat floor needs no second solve. A pile, a stair or a torn
        // floor can leave an entire segment hanging beyond its support.
        let low = Infinity, high = -Infinity;
        for (let j = 0; j < b.joints; j++) if (b.radii[j]) {
            const level = b.p[j * 10 + 4] - b.radii[j];
            low = Math.min(low, level);
            high = Math.max(high, level);
        }
        if (!b.pivot && high - low > 0.075) {
            b.settling = 48;
            b.sleeping = false;
            b.velocity.fill(0);
            b.last.set(b.p);
            for (const f of b.frames) {
                f.step = 0.068;
                f.settled = !f.local;
            }
        } else b.room = [armRoom(b.p, 90, floor), armRoom(b.p, 130, floor)];
    }
    return b.sleeping ? 1 : clamp(1 + frame - b.tick, 0, 1);
}

// Most shots change a different street. A local cut can affect the body,
// the loose weapon or a nearby rubble footing. Whole structures and
// unknown edits still get a full support check.
function nearbyCut(b, cuts) {
    if (!cuts || !(b.cuts < cuts.length) || cuts.length - b.cuts > 48) return true;
    const p = b.p;
    let left = Infinity, right = -Infinity, near = Infinity, far = -Infinity;
    for (let i = 0; i < p.length; i += 10) {
        left = Math.min(left, p[i]);
        right = Math.max(right, p[i]);
        near = Math.min(near, p[i + 2]);
        far = Math.max(far, p[i + 2]);
    }
    for (let i = b.cuts; i < cuts.length; i++) {
        const c = cuts[i];
        if (!c || c[7] === FRAME || c[7] === TREE ||
            !(c[3] < left - 2 || c[0] > right + 2 || c[5] < near - 2 || c[2] > far + 2)) return true;
    }
    return false;
}

// Keep the passive pose, before breathing, rescue gestures or hit flinches.
// The same nodes can receive a new overlay every frame without re-running
// the fall animation, wall search and joint projection underneath it.
function restPose(rig, b, restore) {
    const nodes = rig.poseNodes ??= [rig.root, rig.body, rig.head, rig.pack, rig.prop,
        ...rig.limbs.flatMap(l => [l.thigh, l.leg, l.boot, l.upper, l.arm])];
    const values = b.restPose ??= new Float64Array(nodes.length * 7);
    for (let j = 0; j < nodes.length; j++) {
        const node = nodes[j], i = j * 7;
        if (restore) {
            node.position.fromArray(values, i);
            node.quaternion.fromArray(values, i + 3);
        } else {
            node.position.toArray(values, i);
            node.quaternion.toArray(values, i + 3);
        }
    }
    if (restore) rig.prop.visible = b.propVisible;
    else {
        b.propVisible = rig.prop.visible;
        b.poseTick = b.tick;
    }
}

// On a late first snapshot many casualties can each owe hundreds of fixed
// steps. Bring the oldest ones up to date first, in small batches per view.
// The others already have an authored lying pose which bodyContacts seats
// on the lower bodies. Never delay a fresh hit, launch, ledge or crawl.
const replays = new WeakMap();
function deferReplay(map, time) {
    let batch = replays.get(map);
    if (!batch) {
        batch = { time, count: 0 };
        replays.set(map, batch);
    }
    if (batch.time !== time) {
        batch.time = time;
        batch.count = 0;
    }
    return ++batch.count > 2;
}

export function ragdoll(rig, a, time, ground, clear, map, pose, events) {
    const floor = ground || flat;
    const { start, pending } = reactions(rig, a, time, events);
    if (time <= start) {
        rig.fall = null;
        return pose(rig, a, time, ground, clear);
    }
    let b = rig.fall;
    if (!b || b.hit !== a.hit || b.life !== a.life || b.direction !== (a.fall?.from ?? a.yaw) ||
        b.release !== start || time < b.time) {
        if (map && time - start > 1.4 && !a.hp && !a.fall?.launch && !a.fall?.ledge && !a.fall?.crawl &&
            !pending.length && deferReplay(map, time)) {
            rig.fall = null;
            return pose(rig, a, time, ground, clear);
        }
        b = rig.fall = release(rig, a, start, pose, floor, { map, clear });
    }
    if (b.pivot) {
        const edge = b.pivot.edge = a.fall.ledge;
        if (b.sleeping && edge.drop && time >= edge.drop) wake(b, edge.drop);
    }
    b.terrain = map?.paving ? floor : null;
    if (!a.hp && a.uniformTaken && b.radii !== bareRadii) {
        b.radii = bareRadii;
        if (b.sleeping || b.settling) {
            b.velocity.fill(0);
            wake(b, time);
        }
    }
    const contact = rig.support || floor;
    const moved = b.support !== rig.support?.revision || b.broken !== map?.broken?.length || b.open !== map?.open;
    if (moved || b.cuts !== map?.cuts.length) {
        const recheck = (b.sleeping || b.settling) && (moved || nearbyCut(b, map?.cuts));
        b.broken = map?.broken?.length;
        b.open = map?.open;
        b.cuts = map?.cuts.length;
        b.support = rig.support?.revision;
        if (recheck && contactsChanged(b, contact, map)) {
            b.velocity.fill(0);
            wake(b, time);
        }
    }
    while (pending.length && pending[0].at <= time) {
        const e = pending.shift(), at = Math.max(start, e.at, b.time ?? start);
        advanceBody(b, at, contact, map);
        if (impulse(b, e, map)) wake(b, at);
    }
    b.time = time;
    const alpha = advanceBody(b, time, contact, map);
    const rest = b.sleeping && !a.fall?.launch && !b.pivot && time - start >= 1.4;
    if (rest && b.poseTick === b.tick) return restPose(rig, b, true);
    sampleBody(b, sample, alpha);
    pose(rig, a.fall?.launch ? { ...a, height: a.fall.launch.height } : a,
        a.fall?.ledge ? start : time, ground, clear);
    const t = clamp((time - start) / (start < a.hit + 0.12 ? 0.12 : 0.22), 0, 1);
    fit(rig, t * t * (3 - 2 * t), alpha);
    limitPose(rig);
    if (rest) restPose(rig, b, false);
}

const flat = () => 0;
