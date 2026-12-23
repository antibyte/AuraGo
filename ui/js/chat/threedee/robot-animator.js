// ThreeDee robots: layered animation controller.
//
//   channels: base pose blend, gesture, stun or fire, tuck and blink  ->  one damped spring per channel
//   additive: impulse springs (hits, anticipation, twitches), recoil springs
//   solved in model space from the posed skeleton: reach targets, aim, collision, head look-at, antenna
//
// Fixed sub steps of at most 1/120 s with exact spring integration, so the motion does not depend on the
// frame rate. Nothing is allocated in update().

import * as THREE from 'three';
import { ARM_CHANNELS, LEG_CHANNELS, BODY_CHANNELS, LIMITS, BONE_LIMITS, POSES, GESTURES } from './poses.js';
import { createVisor } from './visor.js';

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
const STEP = 1 / 120;
const AIM_IN = 0.26;
const AIM_OUT = 0.40;
const AIM_HOLD = 0.30;
const ELBOW_AIM = 22;
const AIM_TWIST = 80;
const AIM_SWING = 75;

export const CHANNELS = BODY_CHANNELS.slice();
for (const side of ['l', 'r']) {
    for (const name of ARM_CHANNELS) CHANNELS.push(side + name);
    for (const name of LEG_CHANNELS) CHANNELS.push(side + name);
    for (const name of ['ReachW', 'ReachX', 'ReachY', 'ReachZ']) CHANNELS.push(side + name);
}
const COUNT = CHANNELS.length;
const C = {};
CHANNELS.forEach((name, i) => { C[name] = i; });
const SIDE = ['l', 'r'];
const ARM = SIDE.map((s) => ({
    Raise: C[s + 'Raise'], Spread: C[s + 'Spread'], Twist: C[s + 'Twist'], Elbow: C[s + 'Elbow'], Hand: C[s + 'Hand'],
    Shrug: C[s + 'Shrug'], Prot: C[s + 'Prot'], Hip: C[s + 'Hip'], HipOut: C[s + 'HipOut'], Knee: C[s + 'Knee'],
    Foot: C[s + 'Foot'], W: C[s + 'ReachW'], X: C[s + 'ReachX'], Y: C[s + 'ReachY'], Z: C[s + 'ReachZ']
}));

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function num(v, d) { return typeof v === 'number' && Number.isFinite(v) ? v : d; }
function smooth(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
function ease(t) { return t * t * t * (t * (t * 6 - 15) + 10); }
function approach(value, target, rateUp, rateDown, dt) {
    return value + (target - value) * (1 - Math.exp(-(target > value ? rateUp : rateDown) * dt));
}
// never passes a limit, and never stops dead in front of it
function soft(v, min, max, margin) {
    const m = margin !== undefined ? margin : Math.min(7, (max - min) * 0.12);
    if (v > max - m) return max - m * Math.exp(-(v - (max - m)) / m);
    if (v < min + m) return min + m * Math.exp((v - (min + m)) / m);
    return v;
}

// pose object -> sparse channel values
function compile(pose) {
    const v = new Float64Array(COUNT).fill(NaN);
    for (const key in pose) {
        if (key === 't' || key === 'face' || key === 'osc' || key === 'L' || key === 'R') continue;
        if (key in C) {
            v[C[key]] = pose[key];
            continue;
        }
        const name = key.charAt(0).toUpperCase() + key.slice(1);
        if (!(('l' + name) in C)) throw new Error('[ThreeDee robots] unknown pose channel ' + key);
        v[C['l' + name]] = pose[key];
        v[C['r' + name]] = pose[key];
    }
    return v;
}

function compileKey(key) {
    const osc = [];
    for (const name in (key.osc || {})) {
        const values = compile({ [name]: 1 });
        for (let i = 0; i < COUNT; i++) if (values[i] === 1) osc.push(i, key.osc[name][0], key.osc[name][1]);
    }
    return { t: key.t || 0, v: compile(key), reach: [key.L || null, key.R || null], osc, face: key.face || null };
}

export function createAnimator(rig, id, options = {}) {
    const random = options.random || Math.random;
    const kind = (id || rig.id) === 'red' ? 'red' : 'white';
    const red = kind === 'red';
    const sk = rig.skeleton;
    const records = sk.records;
    const R = (name) => { const record = sk.byName.get(name); return record ? record.index : -1; };
    const visor = createVisor(rig.visor, { id: kind, random });

    const poses = {};
    for (const name in POSES) poses[name] = compile(POSES[name][kind]);
    const gestures = {};
    for (const name in GESTURES) {
        const keys = GESTURES[name][kind].map(compileKey);
        keys.unshift(compileKey({ t: 0 }));
        gestures[name] = { length: GESTURES[name].length, keys };
    }

    // ---- skeleton measurements --------------------------------------------------------------------------
    const index = {
        root: R('root'), pelvis: R('pelvis'), torso: R('torso'), head: R('head'), ant1: R('antenna1'), ant2: R('antenna2'),
        shoulder: [R('shoulder_l'), R('shoulder_r')], upper: [R('upper_arm_l'), R('upper_arm_r')],
        fore: [R('forearm_l'), R('forearm_r')], hand: [R('hand_l'), R('hand_r')],
        thigh: [R('thigh_l'), R('thigh_r')], shin: [R('shin_l'), R('shin_r')], foot: [R('foot_l'), R('foot_r')]
    };
    const A = records.map(() => new THREE.Quaternion());     // pose rotation in the parent's carried frame
    const M = records.map(() => new THREE.Quaternion());     // accumulated rotation in model space
    const P = records.map((r) => r.rest.clone());            // joint position in model space

    const arms = [0, 1].map((s) => {
        const side = s === 0 ? 1 : -1;
        const upper = records[index.upper[s]];
        const fore = records[index.fore[s]];
        const name = SIDE[s];
        const E = fore.rest.clone().sub(upper.rest);
        const F = sk.muzzleRest[name].clone().sub(fore.rest);
        const D = sk.muzzleDirRest[name].clone().normalize();
        // bend of the arm in the rest pose, about the hinge (+ forward)
        const restBend = clamp((Math.atan2(F.z, -F.y) - Math.atan2(E.z, -E.y)) / DEG, -20, 45);
        return {
            s, side, E, F, D, restBend,
            upDir: E.clone().normalize(),
            length: E.length() + F.length(),
            radius: Math.max(0.02, Math.min(0.09, smallHalf(records[index.hand[s]].modelBox))),
            fk: new THREE.Quaternion(), q: new THREE.Quaternion(), ik: new THREE.Quaternion(),
            elbow: 20, hand: 0, aim: 0, recoil: 0, recoilV: 0, coneYaw: 0,
            clear: new Float64Array(6).fill(1)
        };
    });
    function smallHalf(box) {
        if (box.isEmpty()) return 0.04;
        const x = box.max.x - box.min.x;
        const y = box.max.y - box.min.y;
        const z = box.max.z - box.min.z;
        return (x + y + z - Math.max(x, y, z)) * 0.25;
    }
    function shape(recordIndex, shrink) {
        const record = records[recordIndex];
        const box = record.modelBox.isEmpty() ? new THREE.Box3(record.rest.clone().addScalar(-0.08), record.rest.clone().addScalar(0.08)) : record.modelBox;
        const center = box.getCenter(new THREE.Vector3());
        const half = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
        return { record: recordIndex, local: center.clone().sub(record.rest), half, axes: half.clone().multiplyScalar(shrink), center: new THREE.Vector3() };
    }
    const headShape = shape(index.head, 0.93);
    const torsoShape = shape(index.torso, 0.88);
    const obstacles = [headShape, torsoShape];
    const legs = index.thigh[0] >= 0 ? [0, 1].map((s) => {
        const foot = records[index.foot[s]];
        const center = foot.modelBox.isEmpty() ? foot.rest.clone() : foot.modelBox.getCenter(new THREE.Vector3());
        return {
            foot: center.sub(foot.rest), radius: Math.max(0.03, smallHalf(records[index.shin[s]].modelBox) * 0.9),
            point: [new THREE.Vector3(), new THREE.Vector3()], push: 0
        };
    }) : null;

    // ---- spring state -----------------------------------------------------------------------------------
    const target = new Float64Array(COUNT);
    const x = new Float64Array(COUNT);
    const v = new Float64Array(COUNT);
    const kx = new Float64Array(COUNT);
    const kv = new Float64Array(COUNT);
    const out = new Float64Array(COUNT);
    // spring classes: omega, damping ratio
    const heavy = red ? 0.84 : 1.06;
    const firm = red ? 0.04 : -0.03;
    const CLASSES = [[9, 0.82], [11, 0.72], [10.5, 0.66], [14, 0.60], [15, 0.66], [17, 0.52], [19, 0.66], [4.2, 0.85]]
        .map(([w, z]) => [w * heavy, Math.min(0.95, z + firm)]);
    const classOf = new Uint8Array(COUNT);
    CHANNELS.forEach((name, i) => {
        if (name === 'look') classOf[i] = 0;
        else if (name.includes('Reach')) classOf[i] = 6;
        else if (name.startsWith('head')) classOf[i] = 2;
        else if (name.startsWith('torso') || name.startsWith('pelvis')) classOf[i] = 1;
        else if (/(Raise|Spread|Twist|Elbow|Shrug|Prot)$/.test(name)) classOf[i] = 3;
        else if (/(Hip|HipOut|Knee|Foot)$/.test(name)) classOf[i] = 4;
        else if (name === 'y') classOf[i] = 3;
        else if (/Hand$/.test(name)) classOf[i] = 5;
        else classOf[i] = 0;
    });
    const coef = CLASSES.map(() => new Float64Array(6));
    const kickCoef = new Float64Array(6);
    const recoilCoef = new Float64Array(6);
    const antennaCoef = [new Float64Array(6), new Float64Array(6)];
    function coefficients(out6, w, z, h) {
        const wd = w * Math.sqrt(1 - z * z);
        const e = Math.exp(-z * w * h);
        out6[0] = w; out6[1] = z; out6[2] = wd; out6[3] = e; out6[4] = Math.cos(wd * h); out6[5] = Math.sin(wd * h);
    }
    // typed arrays, not variables: a double written to a closure variable is a new heap object each time
    const sprung = new Float64Array(2);
    function spring(px, pv, goal, c) {
        const w = c[0];
        const zw = c[1] * w;
        const d = px - goal;
        sprung[0] = goal + c[3] * (d * c[4] + (pv + zw * d) / c[2] * c[5]);
        sprung[1] = c[3] * (pv * c[4] - (zw * pv + w * w * d) / c[2] * c[5]);
    }
    const antenna = new Float64Array(8);                      // pitch, roll of bone 1 and 2 with velocities
    const kicked = [];                                       // channels with a running impulse
    function kick(channel, speed) {
        kv[channel] += speed;
        if (!kicked.includes(channel)) kicked.push(channel);
    }

    // ---- controller state -------------------------------------------------------------------------------
    let T = 0;
    let started = false;
    let disposed = false;
    const w = { cruise: 0, back: 0, stunned: 0, burning: 0, truce: 0, hold: 0, think: 0, shield: 0, heavy: 0, dash: 0 };
    const input = {
        phase: 'float', phaseT: 0, height: 0, aiming: false, kind: null, beam: false, shield: 0, dash: 0,
        roll: 0, rollDir: 1, rolling: false, blink: 0, stunned: false, burning: false, damage: 0,
        hasLook: false, hasOpponent: false, hold: false, truce: false, thinking: false, tempo: 1
    };
    const velocity = new THREE.Vector3();
    const accel = new THREE.Vector3();
    const previousVelocity = new THREE.Vector3();
    const targetModel = new THREE.Vector3(0, 0, 4);
    const lookModel = new THREE.Vector3(0, 0, 4);
    const modelQ = new THREE.Quaternion();
    const scratchPos = new THREE.Vector3();
    const scratchScale = new THREE.Vector3();
    let active = red ? 'r' : 'l';
    let alternate = 0;
    let aimWanted = false;
    let lastShot = -10;
    let heavyUntil = -10;
    let dashArm = 0;
    let dashes = 0;
    let dashing = false;
    let shieldArm = 0;
    let wasShield = false;
    let rollAngle = 0;
    let hurtUntil = -10;
    let flash = 0;
    let gesture = null;
    let gestureName = '';
    let gestureT = 0;
    let gestureW = 0;
    let gestureStop = false;
    let gestureFace = null;
    let nextFidget = 2 + random() * 3;
    let fidgetRoll = 0;
    let fidgetYaw = 0;
    let nextTwitch = 0;
    const reachPoint = new THREE.Vector3();
    const reachPointB = new THREE.Vector3();
    const gaze = { x: 0, y: 0 };
    const lookAngles = { yaw: 0, pitch: 0 };

    // ---- reach anchors ----------------------------------------------------------------------------------
    const tmpV = new THREE.Vector3();
    const tmpV2 = new THREE.Vector3();
    const tmpV3 = new THREE.Vector3();
    const tmpQ = new THREE.Quaternion();
    const tmpQ2 = new THREE.Quaternion();

    // reach spec -> shoulder relative, in the carried frame of the upper arm's parent
    function resolveReach(spec, s, outPoint) {
        const arm = arms[s];
        const carrier = records[index.upper[s]].parent;
        const side = arm.side;
        if (spec[0] === 'arm') {
            return outPoint.set(spec[1] * side, spec[2], spec[3]).multiplyScalar(arm.length);
        }
        const base = spec[0] === 'head' ? headShape : torsoShape;
        // a hand stops with its surface on the target
        outPoint.set(spec[1] * side * base.half.x, spec[2] * base.half.y, spec[3] * base.half.z).add(base.local);
        outPoint.applyQuaternion(M[base.record]).add(P[base.record]).sub(P[index.upper[s]]);
        return outPoint.applyQuaternion(tmpQ.copy(M[carrier]).invert());
    }

    // ---- targets ----------------------------------------------------------------------------------------
    function blend(pose, amount) {
        if (amount <= 0.0005) return;
        const k = amount > 1 ? 1 : amount;
        for (let i = 0; i < COUNT; i++) {
            const value = pose[i];
            if (value === value) target[i] += (value - target[i]) * k;
        }
    }
    function blendArm(pose, s, amount) {
        if (amount <= 0.0005) return;
        const a = ARM[s];
        for (let i = a.Raise; i <= a.Prot; i++) {
            const value = pose[i];
            if (value === value) target[i] += (value - target[i]) * Math.min(1, amount);
        }
    }
    function add(channel, value) { target[channel] += value; }
    function addBoth(name, value, mirrored) {
        target[ARM[0][name]] += value;
        target[ARM[1][name]] += mirrored ? -value : value;
    }

    // hand under the chin while the model is at work
    const CHIN = ['head', 0.5, -0.82, 1.05];

    function idle() {
        const life = (1 - w.stunned) * (1 - w.burning) * (1 - input.blink);
        if (life <= 0) return;
        const t = T;
        const k = life * (red ? 0.8 : 1.15);
        add(C.y, Math.sin(t * (red ? 1.5 : 2.15)) * (red ? 0.008 : 0.016) * life);
        add(C.torsoPitch, Math.sin(t * 2.1 + 0.6) * 1.7 * k);
        add(C.torsoRoll, Math.sin(t * 0.83) * 1.6 * k);
        add(C.headPitch, Math.sin(t * 1.55 + 2.0) * 2.2 * k);
        add(ARM[0].Spread, Math.sin(t * 1.7) * 3.2 * k);
        add(ARM[1].Spread, Math.sin(t * 1.7 + 0.9) * 3.2 * k);
        add(ARM[0].Raise, Math.sin(t * 1.13 + 0.4) * 4.5 * k);
        add(ARM[1].Raise, Math.sin(t * 1.13 + 2.9) * 4.5 * k);
        add(ARM[0].Elbow, Math.sin(t * 1.36) * 6 * k);
        add(ARM[1].Elbow, Math.sin(t * 1.36 + 2.2) * 6 * k);
        add(ARM[0].Hand, Math.sin(t * 2.3) * 5 * k);
        add(ARM[1].Hand, Math.sin(t * 2.3 + 1.7) * 5 * k);
        add(ARM[0].Hip, Math.sin(t * 1.25) * 5 * k);
        add(ARM[1].Hip, Math.sin(t * 1.25 + 2.5) * 5 * k);
        add(ARM[0].Knee, Math.sin(t * 1.25 - 0.9) * 7 * k);
        add(ARM[1].Knee, Math.sin(t * 1.25 + 1.6) * 7 * k);
        add(ARM[0].Foot, Math.sin(t * 1.9) * 6 * k);
        add(ARM[1].Foot, Math.sin(t * 1.9 + 1.3) * 6 * k);
        add(C.headRoll, fidgetRoll * life);
        add(C.headYaw, fidgetYaw * life);
    }

    function targets(h) {
        const ip = input;
        target.fill(0);
        target[C.look] = 1;
        blend(poses.hover, 1);

        // flight: lean into it, limbs trail
        const forward = clamp(velocity.z / 1.15, -1, 1);
        const lateral = clamp(velocity.x / 1.15, -1.2, 1.2);
        w.cruise = approach(w.cruise, smooth(0.08, 1, forward), 4, 3, h);
        w.back = approach(w.back, smooth(0.15, 1, -forward), 4, 3, h);
        blend(poses.cruise, w.cruise);
        blend(poses.descend, w.back * 0.55);
        add(C.roll, -lateral * (red ? 13 : 19));
        add(C.torsoRoll, -lateral * 5);
        add(C.headRoll, lateral * 11);
        add(C.torsoYaw, lateral * 8);
        add(ARM[0].Spread, lateral > 0 ? -lateral * 6 : -lateral * 30);
        add(ARM[1].Spread, lateral > 0 ? lateral * 30 : lateral * 6);
        add(ARM[0].Elbow, Math.abs(lateral) * (lateral > 0 ? 24 : 6));
        add(ARM[1].Elbow, Math.abs(lateral) * (lateral < 0 ? 24 : 6));
        add(ARM[0].Hip, lateral > 0 ? lateral * 18 : 0);
        add(ARM[1].Hip, lateral < 0 ? -lateral * 18 : 0);
        add(ARM[0].Knee, Math.abs(lateral) * (lateral > 0 ? 26 : 6));
        add(ARM[1].Knee, Math.abs(lateral) * (lateral < 0 ? 26 : 6));
        add(ARM[0].HipOut, Math.max(0, -lateral) * 12);
        add(ARM[1].HipOut, Math.max(0, lateral) * 12);

        const phase = ip.phase;
        const pt = ip.phaseT;
        if (phase === 'takeoff') {
            blend(poses.takeoffCrouch, smooth(0, 0.08, pt) * (1 - smooth(0.4, 0.58, pt)));
            blend(poses.takeoffBurst, smooth(0.44, 0.6, pt) * (1 - 0.6 * smooth(0.84, 1, pt)));
        } else if (phase === 'flight') {
            blend(poses.takeoffBurst, 0.3 * (1 - w.cruise));
        } else if (phase === 'landing') {
            blend(poses.takeoffBurst, 0.3 * (1 - smooth(0, 0.15, pt)));
            blend(poses.descend, smooth(0, 0.2, pt) * (1 - smooth(0.52, 0.68, pt)));
            blend(poses.absorb, smooth(0.55, 0.7, pt) * (1 - smooth(0.78, 1, pt)));
        }

        w.truce = approach(w.truce, ip.truce ? 1 : 0, 1.6, 4, h);
        blend(poses.rest, w.truce);
        if (w.truce > 0) {
            // looking around while nothing happens
            add(C.headYaw, (Math.sin(T * 0.62) + Math.sin(T * 0.23 + 1.7) * 0.6) * (red ? -18 : 22) * w.truce);
            add(C.headPitch, Math.sin(T * 0.41 + 0.8) * 7 * w.truce);
            add(ARM[0].Knee, Math.sin(T * 0.9) * 12 * w.truce);
            add(ARM[1].Knee, Math.sin(T * 0.9 + 2.1) * 12 * w.truce);
            add(C.roll, Math.sin(T * 0.37) * 5 * w.truce);
        }
        w.hold = approach(w.hold, ip.hold ? 1 : 0, 3, 5, h);
        if (w.hold > 0) {
            add(C.torsoPitch, -2 * w.hold);
            add(C.headRoll, (red ? -5 : 9) * w.hold);
            add(ARM[0].Elbow, 6 * w.hold);
            add(ARM[1].Elbow, 6 * w.hold);
        }
        w.think = approach(w.think, ip.thinking ? 1 : 0, 3, 4, h);
        const think = w.think * (1 - w.cruise) * (1 - w.stunned) * (1 - w.burning) * (1 - ip.blink);
        if (think > 0.001) {
            add(C.headPitch, (-9 + Math.sin(T * 1.1) * 4) * think);
            add(C.headRoll, (red ? -10 : 13) * think);
            add(C.headYaw, Math.sin(T * 0.75) * (red ? 14 : 18) * think);
            add(C.torsoRoll, (red ? 3 : -4) * think);
            add(C.torsoYaw, Math.sin(T * 0.75 - 0.5) * 6 * think);
            resolveReach(CHIN, 1, reachPoint);
            // the finger taps the chin now and then
            reachPoint.y += Math.max(0, Math.sin(T * 9)) * Math.max(0, Math.sin(T * 1.3)) * 0.022;
            reach(1, reachPoint, think);
        }
        add(C.torsoPitch, ip.damage * 7);
        add(C.headPitch, ip.damage * 5);
        add(C.torsoRoll, ip.damage * (red ? -3 : 4));

        idle();

        w.dash = ip.dash;
        if (w.dash > 0) {
            blend(poses.dash, w.dash);
            blendArm(poses.punch, dashArm, w.dash);
            add(C.torsoYaw, (dashArm === 0 ? -16 : 16) * w.dash);
        }

        const heavyNow = (ip.aiming && (ip.kind === 'heavy' || ip.kind === 'rocket' || ip.kind === 'grenade')) || T < heavyUntil;
        w.heavy = approach(w.heavy, heavyNow ? 1 : 0, 12, 5, h);
        blend(poses.heavy, w.heavy);

        w.shield = approach(w.shield, ip.shield, 16, 8, h);
        blend(poses.shield, w.shield);
        blendArm(poses.block, shieldArm, w.shield);
        // the blocking shoulder comes forward
        add(C.torsoYaw, (shieldArm === 0 ? -14 : 14) * w.shield);

        // turn the body towards what the robot shoots at
        const aimW = Math.max(arms[0].aim, arms[1].aim);
        if (aimW > 0 && w.shield < 0.5) {
            const yaw = Math.atan2(targetModel.x, targetModel.z) / DEG;
            const lead = w.heavy > 0.5 ? 0 : (active === 'l' ? -9 : 9);
            add(C.torsoYaw, (clamp(yaw * 0.5, -28, 28) + lead) * aimW);
            const other = active === 'l' ? 1 : 0;
            // the free arm counters backwards
            const counter = aimW * (1 - w.heavy) * (1 - w.shield);
            target[ARM[other].Raise] += (-22 - target[ARM[other].Raise]) * counter * 0.8;
            target[ARM[other].Spread] += ((red ? 24 : 28) - target[ARM[other].Spread]) * counter * 0.8;
            target[ARM[other].Elbow] += ((red ? 62 : 46) - target[ARM[other].Elbow]) * counter * 0.8;
        }
        if (w.hold > 0.01 && ip.hasLook) add(C.torsoYaw, clamp(Math.atan2(lookModel.x, lookModel.z) / DEG * 0.35, -20, 20) * w.hold);

        applyGesture(h);

        w.stunned = approach(w.stunned, ip.stunned ? 1 : 0, 13, 3.5, h);
        if (w.stunned > 0.001) {
            blend(poses.stunned, w.stunned);
            add(C.torsoRoll, Math.sin(T * 2.9) * 5 * w.stunned);
            add(C.headRoll, Math.sin(T * 2.1 + 1) * 7 * w.stunned);
            add(C.roll, Math.sin(T * 1.7) * 5 * w.stunned);
        }
        w.burning = approach(w.burning, ip.burning ? 1 : 0, 12, 4, h);
        if (w.burning > 0.001) {
            const k = w.burning;
            blend(poses.burning, k);
            const f = red ? 0.85 : 1.1;
            add(ARM[0].Raise, Math.sin(T * 13 * f) * 36 * k);
            add(ARM[1].Raise, Math.sin(T * 13 * f + Math.PI) * 36 * k);
            add(ARM[0].Spread, Math.sin(T * 10.5 * f + 1) * 16 * k);
            add(ARM[1].Spread, Math.sin(T * 10.5 * f + 3.4) * 16 * k);
            add(ARM[0].Elbow, Math.sin(T * 16 * f) * 26 * k);
            add(ARM[1].Elbow, Math.sin(T * 16 * f + 2) * 26 * k);
            add(ARM[0].Hip, Math.sin(T * 11 * f) * 32 * k);
            add(ARM[1].Hip, -Math.sin(T * 11 * f) * 32 * k);
            add(ARM[0].Knee, Math.sin(T * 12 * f + 1) * 30 * k);
            add(ARM[1].Knee, Math.sin(T * 12 * f + 4) * 30 * k);
            add(C.headYaw, Math.sin(T * 9 * f) * 26 * k);
            add(C.torsoYaw, Math.sin(T * 7.5 * f) * 12 * k);
            add(C.roll, Math.sin(T * 8 * f + 2) * 8 * k);
            add(C.x, Math.sin(T * 17) * 0.018 * k);
        }

        if (ip.rolling) blend(poses.tuck, Math.sin(clamp(ip.roll * 1.15, 0, 1) * Math.PI) * 0.95);
        if (ip.blink > 0) blend(poses.blink, smooth(0, 0.7, ip.blink));
    }

    function reach(s, point, weight) {
        const a = ARM[s];
        const k = clamp(weight, 0, 1);
        const before = target[a.W];
        const total = before + (1 - before) * k;
        if (total <= 0) return;
        const mix = before > 0 ? k / total : 1;
        if (before <= 0) {
            target[a.X] = point.x; target[a.Y] = point.y; target[a.Z] = point.z;
        } else {
            target[a.X] += (point.x - target[a.X]) * mix;
            target[a.Y] += (point.y - target[a.Y]) * mix;
            target[a.Z] += (point.z - target[a.Z]) * mix;
        }
        target[a.W] = total;
    }

    function applyGesture(h) {
        if (!gesture) return;
        gestureT += h;
        if (gestureStop) gestureW = Math.max(0, gestureW - h / 0.22);
        if (gestureT >= gesture.length || (gestureStop && gestureW <= 0)) {
            gesture = null;
            gestureName = '';
            gestureFace = null;
            return;
        }
        const keys = gesture.keys;
        let i = 0;
        while (i < keys.length - 2 && keys[i + 1].t <= gestureT) i++;
        const a = keys[i];
        const b = keys[i + 1];
        const u = ease(clamp((gestureT - a.t) / Math.max(0.001, b.t - a.t), 0, 1));
        const weight = gestureW;
        for (let c = 0; c < COUNT; c++) {
            const va = a.v[c];
            const vb = b.v[c];
            if (va !== va && vb !== vb) continue;
            const from = va === va ? va : target[c];
            const to = vb === vb ? vb : target[c];
            target[c] += (from + (to - from) * u - target[c]) * weight;
        }
        for (let p = 0; p < 2; p++) {
            const key = p === 0 ? a : b;
            const amp = (p === 0 ? 1 - u : u) * weight;
            const osc = key.osc;
            for (let n = 0; n < osc.length; n += 3) target[osc[n]] += osc[n + 1] * amp * Math.sin(TAU * osc[n + 2] * gestureT);
        }
        for (let s = 0; s < 2; s++) {
            const from = a.reach[s];
            const to = b.reach[s];
            if (!from && !to) continue;
            let amount = 1;
            if (from && to) {
                resolveReach(from, s, reachPoint);
                resolveReach(to, s, reachPointB);
                reachPoint.lerp(reachPointB, u);
            } else if (to) {
                resolveReach(to, s, reachPoint);
                amount = u;
            } else {
                resolveReach(from, s, reachPoint);
                amount = 1 - u;
            }
            reach(s, reachPoint, amount * weight);
        }
        const face = u > 0.3 ? b.face : a.face;
        gestureFace = gestureStop ? null : face;
    }

    function schedules() {
        if (T >= nextFidget) {
            fidgetRoll = (random() - 0.5) * (red ? 7 : 22);
            fidgetYaw = (random() - 0.5) * (red ? 16 : 24);
            if (random() < 0.35) kick(ARM[random() < 0.5 ? 0 : 1].Hand, 220);
            nextFidget += 2.2 + random() * 3.6;
        }
        if (input.stunned) {
            if (T >= nextTwitch) {
                const s = random() < 0.5 ? 0 : 1;
                const pick = random();
                if (pick < 0.3) kick(ARM[s].Elbow, 620);
                else if (pick < 0.5) kick(ARM[s].Raise, 480);
                else if (pick < 0.7) kick(C.headRoll, (s ? 1 : -1) * 420);
                else if (pick < 0.85) kick(C.torsoYaw, (s ? 1 : -1) * 300);
                else kick(ARM[s].Knee, 520);
                nextTwitch = T + 0.16 + random() * 0.5;
            }
        } else {
            nextTwitch = T + 0.15;
        }
    }

    // ---- one sub step -------------------------------------------------------------------------------------
    function substep(h) {
        T += h;
        schedules();
        // aim weights
        const wantAim = input.aiming || input.beam || T - lastShot < AIM_HOLD;
        const both = (input.kind === 'heavy' || input.kind === 'rocket' || input.kind === 'grenade') && wantAim || T < heavyUntil;
        for (let s = 0; s < 2; s++) {
            const arm = arms[s];
            const on = wantAim && (SIDE[s] === active || both) && w.stunned < 0.3 && w.burning < 0.3;
            arm.aim = clamp(arm.aim + (on ? h / AIM_IN : -h / AIM_OUT), 0, 1);
            spring(arm.recoil, arm.recoilV, 0, recoilCoef);
            arm.recoil = sprung[0];
            arm.recoilV = sprung[1];
        }
        targets(h);
        applyLook();
        for (let i = 0; i < COUNT; i++) {
            spring(x[i], v[i], target[i], coef[classOf[i]]);
            x[i] = sprung[0];
            v[i] = sprung[1];
        }
        for (let n = 0; n < kicked.length; n++) {
            const i = kicked[n];
            spring(kx[i], kv[i], 0, kickCoef);
            kx[i] = sprung[0];
            kv[i] = sprung[1];
        }
        // antenna: driven by the angular speed of everything below it and by the body's acceleration
        const pitchSpeed = v[C.headPitch] + v[C.torsoPitch] + v[C.pitch] + kv[C.headPitch] * 0.6;
        const rollSpeed = v[C.headRoll] + v[C.torsoRoll] + v[C.roll] + v[C.headYaw] * 0.35 + kv[C.headRoll] * 0.6;
        const goalPitch = clamp(-pitchSpeed * 0.16 - accel.z * 5 - v[C.y] * 80 + Math.sin(T * 2.6) * 2, -30, 30);
        const goalRoll = clamp(-rollSpeed * 0.16 + accel.x * 5 + Math.sin(T * 1.9 + 1) * 2.4, -30, 30);
        spring(antenna[0], antenna[1], goalPitch, antennaCoef[0]);
        antenna[0] = sprung[0]; antenna[1] = sprung[1];
        spring(antenna[2], antenna[3], goalRoll, antennaCoef[0]);
        antenna[2] = sprung[0]; antenna[3] = sprung[1];
        spring(antenna[4], antenna[5], antenna[0], antennaCoef[1]);
        antenna[4] = sprung[0]; antenna[5] = sprung[1];
        spring(antenna[6], antenna[7], antenna[2], antennaCoef[1]);
        antenna[6] = sprung[0]; antenna[7] = sprung[1];
        flash *= Math.exp(-h * 5);
    }

    // head towards what matters, in the frame of the torso
    function applyLook() {
        const amount = target[C.look] * (1 - w.stunned) * (1 - w.burning) * (1 - input.blink);
        if (amount <= 0.001 || !(input.hasLook || input.hasOpponent || lookAngles.yaw || lookAngles.pitch)) return;
        const limit = 45;
        target[C.headYaw] += clamp(lookAngles.yaw, -limit, limit) * amount;
        target[C.headPitch] += clamp(lookAngles.pitch, -28, 34) * amount;
    }

    function measureLook() {
        const has = input.hasLook || input.hasOpponent;
        const point = input.hasLook ? lookModel : targetModel;
        if (!has) {
            lookAngles.yaw = 0;
            lookAngles.pitch = 0;
            return;
        }
        headShapeCenter(tmpV);
        tmpV2.subVectors(point, tmpV).applyQuaternion(tmpQ.copy(M[index.torso]).invert());
        const yaw = Math.atan2(tmpV2.x, tmpV2.z) / DEG;
        const pitch = -Math.atan2(tmpV2.y, Math.sqrt(tmpV2.x * tmpV2.x + tmpV2.z * tmpV2.z)) / DEG;
        // something behind the back is not worth a broken neck
        const behind = smooth(110, 160, Math.abs(yaw));
        lookAngles.yaw = yaw * (1 - behind);
        lookAngles.pitch = pitch * (1 - behind);
    }
    function headShapeCenter(outPoint) {
        return outPoint.copy(headShape.local).applyQuaternion(M[index.head]).add(P[index.head]);
    }

    // ---- skeleton -----------------------------------------------------------------------------------------
    const AXIS_X = new THREE.Vector3(1, 0, 0);
    const AXIS_Y = new THREE.Vector3(0, 1, 0);
    const AXIS_Z = new THREE.Vector3(0, 0, 1);
    function euler(q, pitch, yaw, roll) {
        q.setFromAxisAngle(AXIS_Y, yaw * DEG);
        q.multiply(tmpQ2.setFromAxisAngle(AXIS_X, pitch * DEG));
        return q.multiply(tmpQ2.setFromAxisAngle(AXIS_Z, roll * DEG));
    }
    // limits per record, null for the free ones (root)
    const boneLimits = records.map((record) => {
        const name = record.name;
        if (name.startsWith('antenna')) return BONE_LIMITS.antenna[kind];
        return BONE_LIMITS[name] || BONE_LIMITS[name.replace(/_[lr]$/, '')] || null;
    });
    const invRestQ = records.map((record) => record.restQ.clone().invert());
    const boneQ = new THREE.Quaternion();
    const boneTwist = new THREE.Quaternion();
    const boneSwing = new THREE.Quaternion();
    // eases into a limit; a limit at (or close to) the rest pose stays a plain stop
    function bound(v, min, max) {
        const low = Math.min(3, Math.abs(min) * 0.4);
        const high = Math.min(3, Math.abs(max) * 0.4);
        if (v > max - high) return high > 0.01 ? max - high * Math.exp(-(v - (max - high)) / high) : max;
        if (v < min + low) return low > 0.01 ? min + low * Math.exp((v - (min + low)) / low) : min;
        return v;
    }
    // swing about the bone's x and z, twist about its own axis (y), all in degrees
    const splitAngles = new THREE.Vector3();
    function splitBone(i, q) {
        boneQ.copy(invRestQ[i]).multiply(q).multiply(records[i].restQ);
        if (boneQ.w < 0) boneQ.set(-boneQ.x, -boneQ.y, -boneQ.z, -boneQ.w);
        const n = Math.sqrt(boneQ.y * boneQ.y + boneQ.w * boneQ.w);
        if (n < 1e-6) boneTwist.set(0, 0, 0, 1); else boneTwist.set(0, boneQ.y / n, 0, boneQ.w / n);
        boneSwing.copy(boneTwist).invert().premultiply(boneQ);
        if (boneSwing.w < 0) boneSwing.set(-boneSwing.x, -boneSwing.y, -boneSwing.z, -boneSwing.w);
        const sin = Math.sqrt(boneSwing.x * boneSwing.x + boneSwing.z * boneSwing.z);
        const toAxis = sin > 1e-9 ? 2 * Math.atan2(sin, boneSwing.w) / sin / DEG : 0;
        splitAngles.set(boneSwing.x * toAxis, 2 * Math.atan2(boneTwist.y, boneTwist.w) / DEG, boneSwing.z * toAxis);
    }
    // no pose, blend, spring or solver gets a bone past what the model allows
    function limitBone(i, q) {
        const limits = boneLimits[i];
        if (!limits) return;
        splitBone(i, q);
        const x = splitAngles.x;
        const y = splitAngles.y;
        const z = splitAngles.z;
        const bx = bound(x, limits[0], limits[1]);
        const by = bound(y, limits[2], limits[3]);
        const bz = bound(z, limits[4], limits[5]);
        if (Math.abs(bx - x) < 1e-4 && Math.abs(by - y) < 1e-4 && Math.abs(bz - z) < 1e-4) return;
        const angle = Math.sqrt(bx * bx + bz * bz) * DEG;
        const k = angle > 1e-9 ? Math.sin(angle / 2) / angle * DEG : 0;
        boneSwing.set(bx * k, 0, bz * k, Math.cos(angle / 2));
        boneTwist.set(0, Math.sin(by * DEG / 2), 0, Math.cos(by * DEG / 2));
        q.copy(records[i].restQ).multiply(boneSwing).multiply(boneTwist).multiply(invRestQ[i]);
    }

    function place(i) {
        const record = records[i];
        const parent = record.parent;
        if (parent < 0) return;
        limitBone(i, A[i]);
        M[i].copy(M[parent]).multiply(A[i]);
        P[i].subVectors(record.rest, records[parent].rest).applyQuaternion(M[parent]).add(P[parent]);
    }
    function limit(i, min, max) {
        out[i] = soft(x[i] + kx[i], min, max);
    }
    function channels() {
        for (let i = 0; i < COUNT; i++) out[i] = x[i] + kx[i];
        for (let c = 0; c < BODY_CHANNELS.length; c++) {
            const name = BODY_CHANNELS[c];
            if (name !== 'look') limit(c, LIMITS[name][0], LIMITS[name][1]);
        }
        for (let s = 0; s < 2; s++) {
            const a = ARM[s];
            for (let i = a.Raise; i <= a.Foot; i++) out[i] = x[i] + kx[i];
            limit(a.Hand, LIMITS.Hand[0], LIMITS.Hand[1]);
            limit(a.Shrug, LIMITS.Shrug[0], LIMITS.Shrug[1]);
            limit(a.Prot, LIMITS.Prot[0], LIMITS.Prot[1]);
            limit(a.Elbow, LIMITS.Elbow[0], LIMITS.Elbow[1]);
            limit(a.Hip, LIMITS.Hip[0], LIMITS.Hip[1]);
            limit(a.HipOut, LIMITS.HipOut[0], LIMITS.HipOut[1]);
            limit(a.Knee, LIMITS.Knee[0], LIMITS.Knee[1]);
            limit(a.Foot, LIMITS.Foot[0], LIMITS.Foot[1]);
        }
    }

    // shoulder swing and twist limits on any arm rotation
    function clampArm(arm, q) {
        const axis = arm.upDir;
        let d = q.x * axis.x + q.y * axis.y + q.z * axis.z;
        let qw = q.w;
        const n = Math.sqrt(d * d + qw * qw);
        if (n < 1e-6) { d = 0; qw = 1; } else { d /= n; qw /= n; }
        if (qw < 0) { d = -d; qw = -qw; }
        tmpQ.set(axis.x * d, axis.y * d, axis.z * d, qw);               // twist
        tmpQ2.copy(tmpQ).invert();
        q.multiply(tmpQ2);                                              // swing
        if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
        const swing = 2 * Math.acos(clamp(q.w, -1, 1)) / DEG;
        const allowed = soft(swing, -20, LIMITS.armSwing[1], 6);
        if (swing > 0.001 && allowed < swing) {
            const s = Math.sin(swing * DEG / 2);
            const k = Math.sin(allowed * DEG / 2) / s;
            q.set(q.x * k, q.y * k, q.z * k, Math.cos(allowed * DEG / 2));
        }
        const twist = 2 * Math.atan2(d, qw) / DEG;
        const twisted = soft(twist, LIMITS.armTwist[0], LIMITS.armTwist[1], 8) * DEG / 2;
        const sin = Math.sin(twisted);
        tmpQ.set(axis.x * sin, axis.y * sin, axis.z * sin, Math.cos(twisted));
        return q.multiply(tmpQ).normalize();
    }

    const bendP = new THREE.Vector3();
    const bendD = new THREE.Vector3();
    const chainElbow = new THREE.Vector3();
    function chain(arm, elbow) {
        tmpQ.setFromAxisAngle(AXIS_X, -(elbow - arm.restBend) * DEG);
        bendP.copy(arm.F).applyQuaternion(tmpQ).add(arm.E);
        bendD.copy(arm.D).applyQuaternion(tmpQ);
    }

    // rotation that takes `from` to `to` and keeps the elbow down and out
    const fromDir = new THREE.Vector3();
    const toDir = new THREE.Vector3();
    const pole = new THREE.Vector3();
    function orient(arm, from, to, outQ) {
        fromDir.copy(from).normalize();
        toDir.copy(to).normalize();
        outQ.setFromUnitVectors(fromDir, toDir);
        pole.set(arm.side * 0.62, -1, -0.12).normalize();
        const along = smooth(0.7, 0.96, Math.abs(pole.dot(toDir)));
        if (along > 0) pole.lerp(tmpV3.set(arm.side, 0.1, -0.45).normalize(), along).normalize();
        chainElbow.copy(arm.E).applyQuaternion(outQ);
        chainElbow.addScaledVector(toDir, -chainElbow.dot(toDir));
        pole.addScaledVector(toDir, -pole.dot(toDir));
        const sin = tmpV3.crossVectors(chainElbow, pole).dot(toDir);
        const cos = chainElbow.dot(pole);
        if (sin * sin + cos * cos > 1e-12) outQ.premultiply(tmpQ.setFromAxisAngle(toDir, Math.atan2(sin, cos)));
        return outQ;
    }

    const goal = new THREE.Vector3();
    const muzzleLine = new THREE.Vector3();
    // shoulder rotation and elbow that put the muzzle on `point` (shoulder relative). Returns the elbow.
    function solveReach(arm, point, outQ) {
        const distance = point.length();
        let low = 4;
        let high = 90;
        for (let i = 0; i < 12; i++) {
            const mid = (low + high) * 0.5;
            chain(arm, mid);
            if (bendP.length() > distance) low = mid; else high = mid;
        }
        const elbow = (low + high) * 0.5;
        chain(arm, elbow);
        orient(arm, bendP, point, outQ);
        return elbow;
    }
    // same for the line of fire: the muzzle axis goes through the point
    function solveAim(arm, point, outQ, elbow) {
        chain(arm, elbow);
        const along = bendP.dot(bendD);
        const under = along * along - bendP.lengthSq() + point.lengthSq();
        const k = Math.max(0.02, -along + Math.sqrt(Math.max(0, under)));
        muzzleLine.copy(bendP).addScaledVector(bendD, k);
        return orient(arm, muzzleLine, point, outQ);
    }
    function swingOf(arm, q) {
        tmpV.copy(arm.upDir).applyQuaternion(q);
        return Math.acos(clamp(tmpV.dot(arm.upDir), -1, 1)) / DEG;
    }

    function twistOf(arm, q) {
        const a = arm.upDir;
        let d = q.x * a.x + q.y * a.y + q.z * a.z;
        let qw = q.w;
        if (qw < 0) { d = -d; qw = -qw; }
        return 2 * Math.atan2(d, qw) / DEG;
    }
    // how far a shoulder rotation is outside what the arm can do, in degrees
    function beyond(arm, q) {
        const i = index.upper[arm.s];
        const limits = boneLimits[i];
        let sum = Math.max(0, Math.abs(twistOf(arm, q)) - AIM_TWIST) + Math.max(0, swingOf(arm, q) - AIM_SWING);
        if (limits) {
            splitBone(i, q);
            const x = splitAngles.x;
            const z = splitAngles.z;
            sum += Math.max(0, limits[0] + 2.4 - x) + Math.max(0, x - limits[1] + 2.4);
            sum += Math.max(0, limits[4] + 2.4 - z) + Math.max(0, z - limits[5] + 2.4);
        }
        return sum;
    }
    // The elbow may swivel about the line from the shoulder to the target without leaving it: use that
    // to stay inside the limits, otherwise they would bend the line of fire off the target.
    const swivelAxis = new THREE.Vector3();
    const swivelQ = new THREE.Quaternion();
    const probeQ = new THREE.Quaternion();
    function swivel(arm, to, q) {
        swivelAxis.copy(to).normalize();
        let value = beyond(arm, q);
        for (let i = 0; i < 6 && value > 0.05; i++) {
            probeQ.setFromAxisAngle(swivelAxis, 3 * DEG).multiply(q);
            let slope = (beyond(arm, probeQ) - value) / 3;
            if (Math.abs(slope) < 0.03) {
                probeQ.setFromAxisAngle(swivelAxis, -3 * DEG).multiply(q);
                slope = (value - beyond(arm, probeQ)) / 3;
                if (Math.abs(slope) < 0.03) break;
            }
            let angle = clamp(-value / slope, -35, 35);
            let next = 0;
            for (let half = 0; half < 3; half++) {
                probeQ.setFromAxisAngle(swivelAxis, angle * DEG).multiply(q);
                next = beyond(arm, probeQ);
                if (next < value) break;
                angle *= 0.4;
            }
            if (next >= value) break;
            q.copy(probeQ);
            value = next;
        }
        return value;
    }
    function solveWithin(arm, point, elbow) {
        solveAim(arm, point, arm.ik, elbow);
        return swivel(arm, point, arm.ik);
    }

    function aimArm(arm) {
        const s = arm.s;
        const carrier = records[index.upper[s]].parent;
        goal.copy(targetModel);
        const both = w.heavy > 0.5 && SIDE[s] !== active;
        if (both) {
            // the second hand braces: it aims at a point just ahead on the line of the firing arm
            tmpV.copy(P[index.torso]);
            tmpV.y += torsoShape.local.y;
            goal.sub(tmpV).setLength(Math.min(goal.length(), arm.length * 3.2)).add(tmpV);
        }
        goal.sub(P[index.upper[s]]).applyQuaternion(tmpQ.copy(M[carrier]).invert());
        const distance = Math.max(arm.length * 1.25, goal.length());
        let yaw = Math.atan2(goal.x, goal.z) / DEG * arm.side;
        const pitch = clamp(Math.atan2(goal.y, Math.sqrt(goal.x * goal.x + goal.z * goal.z)) / DEG, -55, 62);
        // behind the back the clamp would jump from one side to the other: keep the last one
        if (Math.abs(yaw) > 150) yaw = arm.coneYaw;
        yaw = clamp(yaw, -34, 74);
        arm.coneYaw = yaw;
        yaw *= arm.side * DEG;
        const cp = Math.cos(pitch * DEG);
        goal.set(Math.sin(yaw) * cp, Math.sin(pitch * DEG), Math.cos(yaw) * cp).multiplyScalar(distance);
        // the straightest elbow that keeps the whole arm inside its limits
        const preferred = ELBOW_AIM + (both ? 10 : 0);
        let elbow = preferred;
        if (solveWithin(arm, goal, elbow) > 0.3) {
            let best = elbow;
            let bestValue = 1e9;
            let low = preferred;
            let high = -1;
            for (let n = 1; n <= 4 && high < 0; n++) {
                const next = preferred + (90 - preferred) * n / 4;
                const value = solveWithin(arm, goal, next);
                if (value <= 0.3) high = next;
                else {
                    low = next;
                    if (value < bestValue) { bestValue = value; best = next; }
                }
            }
            if (high < 0) {
                elbow = best;
            } else {
                for (let i = 0; i < 7; i++) {
                    const mid = (low + high) * 0.5;
                    if (solveWithin(arm, goal, mid) > 0.3) low = mid; else high = mid;
                }
                elbow = high;
            }
            solveWithin(arm, goal, elbow);
        }
        return elbow;
    }

    // elbow, forearm middle and hand of the current arm rotation in model space
    const points = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    function armPoints(arm, q, elbow) {
        const s = arm.s;
        const carrier = records[index.upper[s]].parent;
        chain(arm, elbow);
        tmpQ.copy(M[carrier]).multiply(q);
        points[0].copy(arm.E).applyQuaternion(tmpQ).add(P[index.upper[s]]);
        points[2].copy(bendP).applyQuaternion(tmpQ).add(P[index.upper[s]]);
        points[1].lerpVectors(points[0], points[2], 0.55);
    }
    const local = new THREE.Vector3();
    const normal = new THREE.Vector3();
    // distance of a point to the obstacle's ellipsoid, 1 = on the surface
    function insideness(obstacle, point, radius) {
        obstacle.center.copy(obstacle.local).applyQuaternion(M[obstacle.record]).add(P[obstacle.record]);
        local.subVectors(point, obstacle.center).applyQuaternion(tmpQ2.copy(M[obstacle.record]).invert());
        const a = obstacle.axes.x + radius;
        const b = obstacle.axes.y + radius;
        const c = obstacle.axes.z + radius;
        normal.set(local.x / (a * a), local.y / (b * b), local.z / (c * c));
        return Math.sqrt(normal.x * local.x + normal.y * local.y + normal.z * local.z);
    }
    function collide(arm, q, elbow, weight) {
        if (weight <= 0.001) return;
        const s = arm.s;
        const carrier = records[index.upper[s]].parent;
        for (let pass = 0; pass < 4; pass++) {
            let moved = false;
            for (let o = 0; o < obstacles.length; o++) {
                for (let n = 1; n < 3; n++) {
                    armPoints(arm, q, elbow);
                    const obstacle = obstacles[o];
                    const radius = arm.radius * 0.75 * arm.clear[o * 2 + n - 1];
                    const k = insideness(obstacle, points[n], radius);
                    if (k >= 1) continue;
                    const depth = (1 - Math.max(k, 0.3)) * Math.min(obstacle.axes.x, obstacle.axes.y, obstacle.axes.z);
                    normal.normalize().applyQuaternion(M[obstacle.record]);
                    tmpV.subVectors(points[n], P[index.upper[s]]);
                    const reachLength = Math.max(0.05, tmpV.length());
                    tmpV2.crossVectors(tmpV, normal);
                    if (tmpV2.lengthSq() < 1e-8) tmpV2.set(0, 0, arm.side);
                    tmpV2.normalize().applyQuaternion(tmpQ2.copy(M[carrier]).invert());
                    q.premultiply(tmpQ2.setFromAxisAngle(tmpV2, Math.min(0.7, depth / reachLength) * weight));
                    moved = true;
                }
            }
            if (!moved) break;
            clampArm(arm, q);
        }
    }

    function poseArm(s) {
        const arm = arms[s];
        const a = ARM[s];
        const side = arm.side;
        const q = arm.q;
        q.setFromAxisAngle(AXIS_Z, side * out[a.Spread] * DEG);
        q.multiply(tmpQ.setFromAxisAngle(AXIS_X, -out[a.Raise] * DEG));
        q.multiply(tmpQ.setFromAxisAngle(arm.upDir, side * clamp(out[a.Twist], -90, 90) * DEG));
        clampArm(arm, q);
        let elbow = out[a.Elbow];
        let hand = out[a.Hand];
        const reachW = clamp(out[a.W], 0, 1);
        if (reachW > 0.001) {
            goal.set(out[a.X], out[a.Y], out[a.Z]);
            if (goal.lengthSq() > 1e-6) {
                const e = solveReach(arm, goal, arm.ik);
                clampArm(arm, arm.ik);
                q.slerp(arm.ik, reachW);
                elbow += (e - elbow) * reachW;
            }
        }
        const aim = ease(arm.aim);
        if (aim > 0) {
            const e = aimArm(arm);
            clampArm(arm, arm.ik);
            q.slerp(arm.ik, aim);
            elbow += (e - elbow) * aim;
            hand *= 1 - aim;
        }
        if (arm.recoil !== 0) {
            q.premultiply(tmpQ.setFromAxisAngle(AXIS_X, -arm.recoil * 0.55 * DEG));
            elbow = soft(elbow + arm.recoil, 0, 90, 5);
        }
        clampArm(arm, q);
        elbow = clamp(elbow, 0, 90);
        // last, so that aim and recoil cannot push a hand into the head either; it only acts on a real overlap
        collide(arm, q, elbow, 1);
        arm.elbow = elbow;
        arm.hand = hand;
        A[index.upper[s]].copy(q);
        place(index.upper[s]);
        A[index.fore[s]].setFromAxisAngle(AXIS_X, -(elbow - arm.restBend) * DEG);
        place(index.fore[s]);
        A[index.hand[s]].setFromAxisAngle(AXIS_X, -hand * DEG);
        place(index.hand[s]);
    }

    function poseLegs() {
        for (let s = 0; s < 2; s++) {
            const a = ARM[s];
            const side = s === 0 ? 1 : -1;
            const thigh = index.thigh[s];
            A[thigh].setFromAxisAngle(AXIS_Z, side * (out[a.HipOut] + legs[s].push) * DEG);
            A[thigh].multiply(tmpQ.setFromAxisAngle(AXIS_X, -out[a.Hip] * DEG));
            place(thigh);
            A[index.shin[s]].setFromAxisAngle(AXIS_X, out[a.Knee] * DEG);
            place(index.shin[s]);
            A[index.foot[s]].setFromAxisAngle(AXIS_X, out[a.Foot] * DEG);
            place(index.foot[s]);
            legs[s].point[0].lerpVectors(P[index.shin[s]], P[index.foot[s]], 0.5);
            legs[s].point[1].copy(legs[s].foot).applyQuaternion(M[index.foot[s]]).add(P[index.foot[s]]);
        }
    }
    function separateLegs() {
        if (!legs) return;
        legs[0].push = 0;
        legs[1].push = 0;
        poseLegs();
        let depth = 0;
        const min = legs[0].radius + legs[1].radius;
        for (let i = 0; i < 2; i++) {
            for (let j = 0; j < 2; j++) {
                // sideways gap only: one leg in front of the other is fine
                const dz = legs[0].point[i].z - legs[1].point[j].z;
                const dy = legs[0].point[i].y - legs[1].point[j].y;
                if (dz * dz + dy * dy > min * min) continue;
                depth = Math.max(depth, min - (legs[0].point[i].x - legs[1].point[j].x));
            }
        }
        if (depth > 0) {
            const push = Math.min(14, depth / 0.25 / DEG * 0.6);
            legs[0].push = push;
            legs[1].push = push;
            poseLegs();
        }
    }

    const rootQ = new THREE.Quaternion();
    function pose() {
        const root = records[index.root];
        euler(rootQ, out[C.pitch], out[C.yaw], out[C.roll]);
        if (rollAngle !== 0) rootQ.premultiply(tmpQ.setFromAxisAngle(AXIS_Z, rollAngle));
        A[index.root].copy(rootQ);
        M[index.root].copy(rootQ);
        // turn about the middle of the robot
        P[index.root].copy(root.rest).applyQuaternion(rootQ);
        P[index.root].x += out[C.x];
        P[index.root].y += out[C.y];
        P[index.root].z += out[C.z];
        if (index.pelvis >= 0) {
            euler(A[index.pelvis], out[C.pelvisPitch], out[C.pelvisYaw], out[C.pelvisRoll]);
            place(index.pelvis);
        }
        euler(A[index.torso], out[C.torsoPitch], out[C.torsoYaw], out[C.torsoRoll]);
        place(index.torso);
        euler(A[index.head], out[C.headPitch], out[C.headYaw], out[C.headRoll]);
        // the neck turns 45 degrees at most, however the three add up
        const head = A[index.head];
        const angle = 2 * Math.acos(clamp(Math.abs(head.w), 0, 1)) / DEG;
        const allowed = soft(angle, -20, LIMITS.headTotal[1], 5);
        if (angle > 0.001 && allowed < angle) {
            tmpQ.copy(head);
            head.identity().slerp(tmpQ, allowed / angle);
        }
        place(index.head);
        if (legs) separateLegs();
        for (let s = 0; s < 2; s++) {
            const shoulder = index.shoulder[s];
            if (shoulder < 0) continue;
            const side = s === 0 ? 1 : -1;
            A[shoulder].setFromAxisAngle(AXIS_Z, side * out[ARM[s].Shrug] * DEG);
            A[shoulder].multiply(tmpQ.setFromAxisAngle(AXIS_Y, -side * out[ARM[s].Prot] * DEG));
            place(shoulder);
        }
        poseArm(0);
        poseArm(1);
        for (let n = 0; n < 2; n++) {
            const bone = n === 0 ? index.ant1 : index.ant2;
            if (bone < 0) continue;
            const pitch = n === 0 ? antenna[0] : antenna[4] - antenna[0] * 0.3;
            const roll = n === 0 ? antenna[2] : antenna[6] - antenna[2] * 0.3;
            euler(A[bone], soft(pitch, -35, 35, 8), 0, soft(roll, -35, 35, 8));
            place(bone);
        }
    }

    function write() {
        for (let i = 0; i < records.length; i++) {
            const record = records[i];
            record.bone.quaternion.copy(record.invParentRest).multiply(A[i]).multiply(record.restQ);
        }
        records[index.root].bone.position.copy(P[index.root]).applyMatrix4(sk.rootParentInverse);
    }

    function face() {
        const ip = input;
        const aimW = Math.max(arms[0].aim, arms[1].aim);
        if (ip.stunned || T < hurtUntil) return 'hurt';
        if (ip.burning) return (T * 3 | 0) % 2 ? 'hurt' : 'surprised';
        if (ip.blink > 0.05) return 'blink';
        if (ip.rolling) return 'surprised';
        if (gesture && gestureFace) return gestureFace;
        if (w.shield > 0.4) return red ? 'angry' : 'lock';
        if (w.dash > 0.3) return 'angry';
        if (aimW > 0.2) return (w.heavy > 0.5 || ip.beam || ip.kind === 'beam') ? 'angry' : 'lock';
        if (ip.thinking) return 'thinking';
        if (ip.truce && w.truce > 0.6 && (T % 9) > 6.2) return red ? 'sleepy' : 'happy';
        if (ip.hold) return red ? 'neutral' : 'surprised';
        if (ip.damage > 0.75 && (T % 7) > 5.4) return 'sad';
        return 'neutral';
    }

    // ---- view ---------------------------------------------------------------------------------------------
    const EMPTY = {};
    function read(view, dt) {
        const ip = input;
        ip.phase = view.phase || 'float';
        ip.phaseT = clamp(num(view.phaseT, 0), 0, 1);
        ip.height = num(view.height, 0);
        ip.aiming = !!view.aiming;
        ip.kind = view.aimKind || null;
        ip.beam = !!view.beam;
        ip.shield = clamp(num(view.shield === true ? 1 : view.shield, 0), 0, 1);
        const dash = clamp(num(view.dash, 0), 0, 1);
        if (dash > 0.05 && !dashing) {
            dashArm = dashes++ % 2;
            dashing = true;
        } else if (dash <= 0.01) dashing = false;
        ip.dash = dash;
        ip.rolling = !!view.roll;
        ip.roll = view.roll ? clamp(num(view.roll.t, 0), 0, 1) : 0;
        ip.rollDir = view.roll && view.roll.direction < 0 ? -1 : 1;
        ip.blink = clamp(num(view.blink, 0), 0, 1);
        ip.stunned = !!view.stunned;
        ip.burning = !!view.burning;
        ip.damage = clamp(num(view.damage, 0), 0, 1);
        ip.hold = !!view.hold;
        ip.truce = !!view.truce;
        ip.thinking = !!view.thinking;
        ip.tempo = clamp(num(view.tempo, 1), 0.5, 2);

        rig.model.updateWorldMatrix(true, false);
        rig.model.matrixWorld.decompose(scratchPos, modelQ, scratchScale);
        modelQ.invert();
        const vel = view.velocity;
        if (vel && Number.isFinite(vel.x + vel.y + vel.z)) velocity.copy(vel).applyQuaternion(modelQ);
        else velocity.set(0, 0, 0);
        if (dt > 1e-4) {
            tmpV.subVectors(velocity, previousVelocity).divideScalar(dt).clampLength(0, 7);
            accel.lerp(tmpV, 1 - Math.exp(-dt * 9));
        }
        previousVelocity.copy(velocity);
        const opponent = view.opponent;
        ip.hasOpponent = !!(opponent && Number.isFinite(opponent.x + opponent.y + opponent.z));
        if (ip.hasOpponent) rig.model.worldToLocal(targetModel.copy(opponent));
        const look = view.look;
        ip.hasLook = !!(look && Number.isFinite(look.x + look.y + look.z));
        if (ip.hasLook) rig.model.worldToLocal(lookModel.copy(look));
        else if (!ip.hasOpponent) lookModel.set(0, headShape.local.y, 4);
    }

    function chooseArm() {
        const wanted = input.aiming || input.beam;
        if (wanted && !aimWanted && T - lastShot > 0.25) {
            const yaw = Math.atan2(targetModel.x, targetModel.z) / DEG;
            if (input.hasOpponent && Math.abs(yaw) > 14) active = yaw > 0 ? 'l' : 'r';
            else active = (alternate++ % 3 === 2) !== red ? 'r' : 'l';
        }
        aimWanted = wanted;
    }

    function endGesture() {
        if (gesture) gestureStop = true;
    }

    function update(view) {
        if (disposed) return;
        const data = view || EMPTY;
        let dt = clamp(num(data.dt, 0), 0, 0.25);
        if (!started) {
            started = true;
            T = num(data.time, 0) % 600;
            nextFidget += T;
            // start in the pose, not on the way to it
            read(data, 0);
            pose0();
        }
        read(data, dt);
        chooseArm();
        if (input.stunned || input.burning || input.dash > 0.2 || input.aiming || input.beam || input.rolling || input.blink > 0.2 || input.shield > 0.3) endGesture();
        if (input.shield > 0.05 && !wasShield) shieldArm = (arms[0].aim > 0.3 || (input.aiming && active === 'l')) ? 1 : 0;
        wasShield = input.shield > 0.05;

        measureLook();
        // barrel roll of the whole body
        if (input.rolling) {
            rollAngle = input.rollDir * ease(input.roll) * TAU;
        } else if (rollAngle !== 0) {
            const nearest = Math.round(rollAngle / TAU) * TAU;
            rollAngle += (nearest - rollAngle) * (1 - Math.exp(-dt * 10));
            if (Math.abs(nearest - rollAngle) < 0.002) rollAngle = 0;
        }

        if (dt > 0) {
            const steps = Math.max(1, Math.ceil(dt / STEP - 1e-6));
            const h = dt / steps;
            for (let c = 0; c < CLASSES.length; c++) coefficients(coef[c], CLASSES[c][0], CLASSES[c][1], h);
            coefficients(kickCoef, 17, 0.34, h);
            coefficients(recoilCoef, 19, 0.48, h);
            coefficients(antennaCoef[0], 17, 0.13, h);
            coefficients(antennaCoef[1], 24, 0.1, h);
            for (let i = 0; i < steps; i++) substep(h);
            for (let n = kicked.length - 1; n >= 0; n--) {
                const i = kicked[n];
                if (Math.abs(kx[i]) < 0.02 && Math.abs(kv[i]) < 0.5) {
                    kx[i] = 0;
                    kv[i] = 0;
                    kicked[n] = kicked[kicked.length - 1];
                    kicked.pop();
                }
            }
        }
        channels();
        pose();
        write();

        visor.set(face());
        headShapeCenter(tmpV);
        const point = input.hasLook ? lookModel : targetModel;
        if (input.hasLook || input.hasOpponent) {
            tmpV2.subVectors(point, tmpV).applyQuaternion(tmpQ.copy(M[index.head]).invert());
            gaze.x = clamp(Math.atan2(tmpV2.x, tmpV2.z) / 0.5, -1, 1);
            gaze.y = clamp(Math.atan2(tmpV2.y, Math.sqrt(tmpV2.x * tmpV2.x + tmpV2.z * tmpV2.z)) / 0.4, -1, 1);
        } else {
            gaze.x = Math.sin(T * 0.47) * 0.35;
            gaze.y = Math.sin(T * 0.31) * 0.2;
        }
        visor.update(dt, gaze);

        let lamp = 1 + Math.sin(T * 2.2 * input.tempo) * 0.11;
        const aimW = Math.max(arms[0].aim, arms[1].aim);
        if (w.heavy > 0.01 || input.beam || input.kind === 'beam') lamp += aimW * (0.8 + Math.sin(T * 26) * 0.18);
        lamp += flash * 1.7;
        if (w.stunned > 0.01) lamp += (0.25 + Math.abs(Math.sin(T * 23) * Math.sin(T * 7.3)) - lamp) * w.stunned;
        if (w.burning > 0.01) lamp += (0.8 + Math.sin(T * 31) * 0.55 - lamp) * w.burning;
        rig.setLamp(Math.max(0.1, lamp * (1 - input.blink * 0.7)));
        rig.setDissolve(input.blink);
    }

    // first frame: set the channels to their targets
    function pose0() {
        for (let c = 0; c < CLASSES.length; c++) coefficients(coef[c], CLASSES[c][0], CLASSES[c][1], 0);
        M[index.torso].identity();
        targets(0);
        for (let i = 0; i < COUNT; i++) { x[i] = target[i]; v[i] = 0; }
    }

    // ---- events -------------------------------------------------------------------------------------------
    function hit(direction, strength, bone) {
        const power = clamp(num(strength, 1), 0.15, 2) * (red ? 0.8 : 1.1);
        const d = tmpV3.set(0, 0, -1);
        if (direction && Number.isFinite(direction.x + direction.y + direction.z) && direction.lengthSq() > 1e-8) {
            rig.model.updateWorldMatrix(true, false);
            rig.model.matrixWorld.decompose(scratchPos, modelQ, scratchScale);
            d.copy(direction).applyQuaternion(modelQ.invert()).normalize();
        }
        const name = typeof bone === 'string' ? bone : (bone && bone.name) || '';
        const s = name.endsWith('_r') ? 1 : 0;
        const side = s === 0 ? 1 : -1;
        const head = name.startsWith('head') || name.startsWith('antenna') ? 1.7 : 1;
        kick(C.torsoPitch, d.z * 330 * power);
        kick(C.torsoRoll, -d.x * 300 * power);
        kick(C.pitch, d.z * 220 * power);
        kick(C.roll, -d.x * 260 * power);
        kick(C.z, d.z * 1.5 * power);
        kick(C.x, d.x * 1.5 * power);
        kick(C.headPitch, d.z * 420 * power * head);
        kick(C.headRoll, -d.x * 360 * power * head);
        kick(ARM[0].Spread, 420 * power);
        kick(ARM[1].Spread, 420 * power);
        kick(ARM[0].Raise, -d.z * 260 * power);
        kick(ARM[1].Raise, -d.z * 260 * power);
        kick(ARM[0].Elbow, 360 * power);
        kick(ARM[1].Elbow, 300 * power);
        kick(ARM[0].Knee, 420 * power);
        kick(ARM[1].Knee, 300 * power);
        if (/arm|hand|shoulder/.test(name)) {
            kick(C.torsoYaw, -side * d.z * 480 * power);
            kick(ARM[s].Raise, -d.z * 520 * power);
            kick(ARM[s].Spread, 420 * power);
        } else if (/thigh|shin|foot/.test(name)) {
            kick(ARM[s].Hip, d.z * 700 * power);
            kick(ARM[s].Knee, 600 * power);
        }
        hurtUntil = T + 0.35 + 0.3 * Math.min(1.5, power);
        flash = Math.min(1.5, flash + 0.7 * power);
        endGesture();
    }

    function fire(side, kindName) {
        const kindOf = kindName || input.kind || 'light';
        const big = kindOf === 'heavy' || kindOf === 'rocket' || kindOf === 'grenade';
        if (side === 'l' || side === 'r') active = side;
        lastShot = T;
        const beam = kindOf === 'beam';
        const power = big ? 1 : (beam ? 0.25 : 0.55);
        if (big || side === 'both') heavyUntil = T + AIM_HOLD;
        for (let s = 0; s < 2; s++) {
            if (!(big || side === 'both' || SIDE[s] === active)) continue;
            // the elbow gives way and the fist jumps up
            arms[s].recoilV += 720 * power;
        }
        const s = active === 'l' ? 1 : -1;
        kick(C.torsoPitch, -230 * power);
        kick(C.torsoYaw, (big ? 0 : s) * 160 * power);
        kick(C.headPitch, -150 * power);
        kick(C.z, -1.3 * power);
        kick(C.pitch, -110 * power);
        if (big) {
            kick(ARM[0].Knee, 420);
            kick(ARM[1].Knee, 320);
            kick(C.y, -0.9);
        }
        flash = Math.min(1.5, flash + 0.5 * power);
        endGesture();
    }

    function playGesture(name) {
        const next = Object.prototype.hasOwnProperty.call(gestures, name) ? gestures[name] : null;
        if (!next || disposed) return 0;
        const ip = input;
        if (ip.stunned || ip.burning || ip.aiming || ip.beam || ip.rolling || ip.dash > 0.2 || ip.blink > 0.1 || ip.shield > 0.3 || T < hurtUntil) return 0;
        gesture = next;
        gestureName = name;
        gestureT = 0;
        gestureW = 1;
        gestureStop = false;
        gestureFace = null;
        return next.length;
    }

    // arms that hang in the rest pose must not count as a collision
    function calibrate() {
        for (let i = 0; i < records.length; i++) { A[i].identity(); M[i].identity(); P[i].copy(records[i].rest); }
        for (const arm of arms) {
            armPoints(arm, tmpQ2.identity().clone(), arm.restBend);
            for (let o = 0; o < obstacles.length; o++) {
                for (let n = 1; n < 3; n++) {
                    let factor = 1;
                    while (factor > 0 && insideness(obstacles[o], points[n], arm.radius * 0.75 * factor) < 1) factor -= 0.1;
                    if (factor <= 0) {
                        // the joint itself sits inside the box of the body: shrink the body for good
                        factor = 0;
                        const k = insideness(obstacles[o], points[n], 0);
                        if (k < 1) obstacles[o].axes.multiplyScalar(Math.max(0.7, k * 0.97));
                    }
                    arm.clear[o * 2 + n - 1] = Math.max(0, factor);
                }
            }
        }
    }
    calibrate();

    return {
        update,
        hit,
        fire,
        gesture: playGesture,
        activeArm() { return active; },
        dispose() {
            if (disposed) return;
            disposed = true;
            visor.dispose();
        },
        // read only, for tests
        debug: {
            channels: CHANNELS, pose: out, arms, shapes: { head: headShape, torso: torsoShape },
            get time() { return T; },
            get gesture() { return gestureName; },
            get face() { return visor.face; }
        }
    };
}
