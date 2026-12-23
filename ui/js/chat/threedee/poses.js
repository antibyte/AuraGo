// ThreeDee robots: pose and gesture data only.
//
// All angles in degrees, relative to the rest pose of the model, in the frame carried by the parent bone.
//   pitch + leans forward, yaw + turns to the robot's left, roll + tilts to the robot's right
//   arm: raise + forward, spread + away from the body, twist + inward, elbow + bends, hand + wrist forward,
//        shrug + shoulder up, prot + shoulder forward (shoulder channels only move on the red robot)
//   leg: hip + thigh forward, hipOut + away from the other leg, knee + bends, foot + toes down
// Root offsets x, y, z are model units (robot height 1).
// A channel name without l or r in front sets both sides. Reach targets `L` and `R` bring a hand to a place:
//   ['arm', out, up, forward]    from the shoulder, in arm lengths
//   ['head', out, up, forward]   from the middle of the head, in half sizes of the head, carried by the head
//   ['chest', out, up, forward]  from the middle of the torso, in half sizes of the torso
// `out` is measured towards the side of that hand. `osc` adds a sine per channel: [amplitude, Hz].

export const ARM_CHANNELS = ['Raise', 'Spread', 'Twist', 'Elbow', 'Hand', 'Shrug', 'Prot'];
export const LEG_CHANNELS = ['Hip', 'HipOut', 'Knee', 'Foot'];
export const BODY_CHANNELS = ['x', 'y', 'z', 'pitch', 'yaw', 'roll', 'pelvisPitch', 'pelvisYaw', 'pelvisRoll',
    'torsoPitch', 'torsoYaw', 'torsoRoll', 'headPitch', 'headYaw', 'headRoll', 'look'];

// soft limits in degrees, [min, max]; elbow and knee count from the straight limb
export const LIMITS = {
    x: [-0.3, 0.3], y: [-0.3, 0.35], z: [-0.3, 0.3], pitch: [-45, 55], yaw: [-180, 180], roll: [-45, 45], look: [0, 1],
    pelvisPitch: [-15, 15], pelvisYaw: [-15, 15], pelvisRoll: [-14, 14],
    torsoPitch: [-10, 20], torsoYaw: [-30, 30], torsoRoll: [-10, 10],
    headPitch: [-15, 25], headYaw: [-45, 45], headRoll: [-12, 12], headTotal: [0, 45],
    Raise: [-35, 85], Spread: [-8, 80], Twist: [-90, 90], Elbow: [0, 90], Hand: [-35, 35], Shrug: [0, 20], Prot: [-10, 20],
    armSwing: [0, 80], armTwist: [-90, 90],
    Hip: [-25, 70], HipOut: [-4, 15], Knee: [0, 90], Foot: [-30, 25],
    antenna: [-35, 35]
};

// Hard limits of the bones as the models allow them (RIG.md), about each bone's own axes: x and z are the swing
// of the bone, y its twist. [min x, max x, min y, max y, min z, max z]. Lift outwards is +z on the left and
// -z on the right. The head tips back 15 degrees at most so that the neck gap stays closed.
export const BONE_LIMITS = {
    torso: [-10, 20, -30, 30, -10, 10],
    head: [-15, 25, -45, 45, -12, 12],
    antenna: { white: [-20, 20, -5, 5, -20, 20], red: [-30, 30, -5, 5, -30, 30] },
    shoulder_l: [-10, 20, -28, 28, 0, 30],
    shoulder_r: [-10, 20, -28, 28, -30, 0],
    upper_arm_l: [-35, 85, -180, 180, -8, 80],
    upper_arm_r: [-35, 85, -180, 180, -80, 8],
    forearm: [-15, 95, -30, 30, -10, 10],
    hand: [-35, 45, -60, 60, -20, 20],
    pelvis: [-15, 15, -15, 15, -15, 15],
    thigh_l: [-25, 70, -20, 20, -5, 15],
    thigh_r: [-25, 70, -20, 20, -15, 5],
    shin: [0, 95, -10, 10, -10, 10],
    foot: [-25, 30, -10, 10, -12, 12]
};

export const POSES = {
    hover: {
        white: { spread: 8, raise: -2, elbow: 14, twist: 4, torsoPitch: 2 },
        red: { spread: 7, raise: 2, elbow: 22, twist: 12, torsoPitch: 5, headPitch: 4, hip: 16, knee: 30, foot: 10, hipOut: 3, shrug: 3 }
    },
    // flying forwards at full speed
    cruise: {
        white: { pitch: 30, torsoPitch: 6, headPitch: -16, raise: -34, spread: 24, elbow: 24, twist: 0, lHand: -12, rHand: -12 },
        red: { pitch: 24, torsoPitch: 8, headPitch: -14, raise: -28, spread: 18, elbow: 34, twist: 8, lHip: -12, rHip: 8, lKnee: 40, rKnee: 64, foot: 26, pelvisPitch: 6 }
    },
    dash: {
        white: { pitch: 34, torsoPitch: -2, headPitch: -22, raise: -52, spread: 26, elbow: 10 },
        red: { pitch: 30, torsoPitch: 0, headPitch: -18, raise: -46, spread: 24, elbow: 34, hip: -20, knee: 56, foot: 34 }
    },
    // the arm that leads a dash punch
    punch: {
        white: { Raise: 84, Spread: 4, Twist: 4, Elbow: 14, Hand: 0 },
        red: { Raise: 84, Spread: 6, Twist: 8, Elbow: 26, Hand: 6, Prot: 26, Shrug: 12 }
    },
    takeoffCrouch: {
        white: { y: -0.085, torsoPitch: 22, headPitch: 10, raise: -42, spread: 38, elbow: 70 },
        red: { y: -0.075, torsoPitch: 22, pelvisPitch: 10, headPitch: -6, raise: -28, spread: 26, elbow: 70, hip: 62, knee: 90, foot: -24, hipOut: 10, shrug: 10 }
    },
    takeoffBurst: {
        white: { y: 0.065, torsoPitch: -11, headPitch: -22, raise: -12, spread: 74, elbow: 4, look: 0.4 },
        red: { y: 0.05, torsoPitch: -10, headPitch: -22, raise: -26, spread: 40, elbow: 24, hip: -4, knee: 6, foot: 36, hipOut: 8, shrug: 2, look: 0.4 }
    },
    descend: {
        white: { pitch: -6, torsoPitch: -4, headPitch: 18, raise: 8, spread: 62, elbow: 30 },
        red: { pitch: -8, torsoPitch: -2, headPitch: 16, raise: 14, spread: 46, elbow: 46, hip: 26, knee: 20, foot: -20, hipOut: 14 }
    },
    absorb: {
        white: { y: -0.065, torsoPitch: 18, headPitch: 14, raise: 12, spread: 34, elbow: 62 },
        red: { y: -0.085, torsoPitch: 24, pelvisPitch: 10, headPitch: 12, raise: 18, spread: 34, elbow: 74, hip: 66, knee: 90, foot: -24, hipOut: 14, shrug: 8 }
    },
    rest: {
        white: { pitch: -18, torsoPitch: -8, torsoRoll: 5, headPitch: 6, headRoll: 16, raise: 36, spread: -2, twist: 34, elbow: 74, y: -0.02, lHand: 14, rHand: 14 },
        red: { pitch: -16, torsoPitch: -4, headPitch: 12, headRoll: -10, raise: 24, spread: 12, twist: 24, elbow: 56, lHip: 78, rHip: 62, lKnee: 88, rKnee: 70, hipOut: 16, foot: 4, y: -0.01 }
    },
    tuck: {
        white: { torsoPitch: 18, headPitch: 22, raise: 34, spread: -4, elbow: 90, twist: 38 },
        red: { torsoPitch: 22, headPitch: 20, pelvisPitch: 8, raise: 38, spread: 0, elbow: 90, twist: 42, hip: 70, knee: 90, hipOut: 4, foot: 20 }
    },
    // lifted out of the water world for a blink: small and curled
    blink: {
        white: { y: 0.03, torsoPitch: 26, headPitch: 34, raise: 40, spread: -2, elbow: 90, twist: 45, look: 0 },
        red: { y: 0.02, torsoPitch: 28, headPitch: 30, raise: 44, spread: 2, elbow: 90, twist: 45, hip: 74, knee: 90, foot: 30, look: 0 }
    },
    shield: {
        white: { torsoPitch: 6, headPitch: 6, spread: 18, elbow: 46, raise: -8 },
        red: { torsoPitch: 10, headPitch: 8, spread: 20, elbow: 60, raise: -6, hip: 34, knee: 46, hipOut: 14 }
    },
    // the forearm that goes up in front of the face
    block: {
        white: { Raise: 74, Spread: 12, Twist: 30, Elbow: 90, Hand: 14 },
        red: { Raise: 76, Spread: 14, Twist: 34, Elbow: 90, Hand: 16, Shrug: 18, Prot: 24 }
    },
    heavy: {
        white: { pitch: -5, torsoPitch: 7, headPitch: 6 },
        red: { pitch: -5, torsoPitch: 11, headPitch: 6, lHip: 46, rHip: 4, lKnee: 58, rKnee: 36, hipOut: 14, pelvisPitch: 6, shrug: 6 }
    },
    stunned: {
        white: { pitch: -10, torsoPitch: 10, torsoRoll: 9, headPitch: 30, headRoll: 16, raise: 4, spread: 4, elbow: 8, lHand: 24, rHand: 24, look: 0, y: -0.045 },
        red: { pitch: -10, torsoPitch: 16, torsoRoll: -8, headPitch: 32, headRoll: -15, raise: 8, spread: 3, elbow: 10, hand: 22, lHip: 24, rHip: 8, lKnee: 32, rKnee: 14, foot: 30, look: 0, y: -0.055 }
    },
    burning: {
        white: { torsoPitch: -8, headPitch: -16, raise: 70, spread: 62, elbow: 62, twist: -55, look: 0 },
        red: { torsoPitch: -10, headPitch: -18, raise: 62, spread: 66, elbow: 66, twist: -55, hip: 30, knee: 50, hipOut: 14, look: 0, shrug: 14 }
    }
};

const GUARD_RED = { hip: 30, knee: 44, hipOut: 12, foot: 6 };

export const GESTURES = {
    salute: {
        length: 2.1,
        white: [
            { t: 0.26, torsoPitch: 8, headPitch: 8, rRaise: -28, rSpread: 26, rElbow: 40, y: -0.025, face: 'neutral' },
            { t: 0.62, torsoPitch: -5, headPitch: -5, headRoll: -9, R: ['head', 1.05, 0.34, 0.85], lSpread: 16, y: 0.02, face: 'happy' },
            { t: 1.34, torsoPitch: -5, headPitch: -5, headRoll: -9, R: ['head', 1.05, 0.34, 0.85], lSpread: 16, y: 0.012, face: 'happy' },
            { t: 1.62, torsoPitch: -2, headRoll: 6, rRaise: 52, rSpread: 66, rElbow: 34, face: 'happy' },
            { t: 2.1 }
        ],
        red: [
            { t: 0.3, torsoPitch: 10, headPitch: 10, rRaise: -26, rSpread: 28, rElbow: 56, face: 'neutral' },
            { t: 0.68, torsoPitch: -8, headPitch: -4, R: ['head', 1.2, 0.2, 0.9], lSpread: 14, lElbow: 34, face: 'neutral' },
            { t: 1.36, torsoPitch: -8, headPitch: -4, R: ['head', 1.2, 0.2, 0.9], lSpread: 14, lElbow: 34, face: 'neutral' },
            { t: 1.64, torsoPitch: 0, rRaise: 24, rSpread: 62, rElbow: 20, face: 'angry' },
            { t: 2.1 }
        ]
    },
    wave: {
        length: 2.5,
        white: [
            { t: 0.28, torsoRoll: 7, headRoll: 6, rRaise: -20, rSpread: 18, rElbow: 45, y: -0.03, face: 'neutral' },
            { t: 0.66, torsoRoll: -10, headRoll: -13, headPitch: -6, rRaise: 14, rSpread: 76, rTwist: -84, rElbow: 74, lSpread: 20, y: 0.035, face: 'happy' },
            { t: 1.9, torsoRoll: -10, headRoll: -13, headPitch: -6, rRaise: 14, rSpread: 76, rTwist: -84, rElbow: 74, lSpread: 20, y: 0.02, face: 'happy', osc: { rElbow: [30, 2.1], rSpread: [8, 2.1], rHand: [16, 2.1], torsoRoll: [3, 2.1], y: [0.014, 2.1] } },
            { t: 2.5 }
        ],
        red: [
            { t: 0.32, torsoRoll: 6, rRaise: -16, rSpread: 16, rElbow: 60, face: 'neutral' },
            { t: 0.74, torsoRoll: -7, headRoll: -8, rRaise: 12, rSpread: 72, rTwist: -84, rElbow: 80, rShrug: 14, lSpread: 14, face: 'neutral' },
            { t: 1.9, torsoRoll: -7, headRoll: -8, rRaise: 12, rSpread: 72, rTwist: -84, rElbow: 80, rShrug: 14, lSpread: 14, face: 'happy', osc: { rElbow: [18, 1.5], rSpread: [6, 1.5], rHand: [12, 1.5] } },
            { t: 2.5 }
        ]
    },
    cheer: {
        length: 2.7,
        white: [
            { t: 0.32, y: -0.07, torsoPitch: 16, headPitch: 14, raise: -26, spread: 20, elbow: 80, face: 'neutral' },
            { t: 0.64, look: 0.3, y: 0.13, torsoPitch: -12, headPitch: -20, raise: 56, spread: 72, twist: -80, elbow: 62, face: 'laugh', roll: -4 },
            { t: 0.96, look: 0.3, y: 0.03, torsoPitch: -2, headPitch: -8, raise: 34, spread: 62, twist: -60, elbow: 90, face: 'laugh' },
            { t: 1.28, look: 0.3, y: 0.12, torsoPitch: -12, headPitch: -18, raise: 58, spread: 73, twist: -80, elbow: 52, face: 'laugh', roll: 6, headRoll: -8 },
            { t: 1.6, look: 0.3, y: 0.03, torsoPitch: -2, headPitch: -6, raise: 34, spread: 62, twist: -60, elbow: 90, face: 'happy', roll: 0 },
            { t: 1.98, look: 0.3, y: 0.11, torsoPitch: -10, headPitch: -16, raise: 56, spread: 72, twist: -80, elbow: 56, face: 'happy', roll: -6, headRoll: 8 },
            { t: 2.7 }
        ],
        red: [
            { t: 0.4, y: -0.07, torsoPitch: 20, headPitch: 14, raise: -10, spread: 24, elbow: 84, hip: 52, knee: 86, face: 'angry' },
            { t: 0.82, y: 0.07, torsoPitch: -14, headPitch: -20, raise: 62, spread: 74, twist: -84, elbow: 76, shrug: 18, hip: 0, knee: 12, foot: 30, face: 'laugh' },
            { t: 1.16, y: 0.0, torsoPitch: -4, headPitch: -6, raise: 26, spread: 54, twist: -64, elbow: 90, shrug: 4, hip: 34, knee: 56, face: 'angry' },
            { t: 1.5, y: 0.075, torsoPitch: -14, headPitch: -20, raise: 64, spread: 76, twist: -84, elbow: 68, shrug: 18, hip: 0, knee: 14, foot: 30, face: 'laugh' },
            { t: 2.0, y: 0.055, torsoPitch: -14, headPitch: -18, raise: 62, spread: 74, twist: -84, elbow: 76, shrug: 16, face: 'laugh', osc: { torsoYaw: [6, 2.0] } },
            { t: 2.7 }
        ]
    },
    nod: {
        length: 1.7,
        white: [
            { t: 0.2, headPitch: -13, torsoPitch: -3, face: 'neutral', look: 0.6 },
            { t: 0.45, headPitch: 27, torsoPitch: 8, y: -0.018, face: 'happy', look: 0.6 },
            { t: 0.72, headPitch: -5, torsoPitch: -1, face: 'happy', look: 0.6 },
            { t: 0.98, headPitch: 20, torsoPitch: 6, y: -0.012, face: 'happy', look: 0.6 },
            { t: 1.7 }
        ],
        red: [
            { t: 0.26, headPitch: -15, torsoPitch: -8, spread: 18, elbow: 40, face: 'neutral', look: 0.6 },
            { t: 0.6, headPitch: 26, torsoPitch: 11, spread: 20, elbow: 52, shrug: 8, y: -0.022, face: 'neutral', look: 0.6 },
            { t: 0.92, headPitch: -3, torsoPitch: -3, spread: 18, elbow: 42, face: 'neutral', look: 0.6 },
            { t: 1.2, headPitch: 15, torsoPitch: 5, spread: 16, elbow: 40, face: 'happy', look: 0.6 },
            { t: 1.7 }
        ]
    },
    crossArms: {
        length: 3.5,
        white: [
            { t: 0.3, spread: 58, raise: 6, elbow: 30, torsoPitch: 6, face: 'neutral' },
            { t: 0.74, L: ['chest', -0.75, 0.5, 1.8], R: ['chest', -0.7, -0.35, 1.55], torsoPitch: -9, headPitch: -12, headYaw: 20, headRoll: 10, look: 0, face: 'happy' },
            { t: 2.7, L: ['chest', -0.75, 0.5, 1.8], R: ['chest', -0.7, -0.35, 1.55], torsoPitch: -9, headPitch: -12, headYaw: 20, headRoll: 10, look: 0, face: 'happy', osc: { headRoll: [3, 0.7] } },
            { t: 3.5 }
        ],
        red: [
            { t: 0.36, spread: 56, raise: 8, elbow: 40, shrug: 12, torsoPitch: 8, hipOut: 8, face: 'neutral' },
            { t: 0.86, L: ['chest', -0.75, 0.55, 1.8], R: ['chest', -0.7, -0.3, 1.55], prot: 22, shrug: 6, torsoPitch: -11, torsoYaw: 14, headPitch: -15, headYaw: 24, headRoll: 9, look: 0, hipOut: 14, hip: 6, knee: 14, face: 'lock' },
            { t: 2.7, L: ['chest', -0.75, 0.55, 1.8], R: ['chest', -0.7, -0.3, 1.55], prot: 22, shrug: 6, torsoPitch: -11, torsoYaw: 14, headPitch: -15, headYaw: 24, headRoll: 9, look: 0, hipOut: 14, hip: 6, knee: 14, face: 'neutral', osc: { headPitch: [2.5, 0.6] } },
            { t: 3.5 }
        ]
    },
    crackFists: {
        length: 2.7,
        white: [
            { t: 0.34, spread: 60, raise: 10, elbow: 70, torsoPitch: -8, headPitch: -8, face: 'angry' },
            { t: 0.62, L: ['chest', -0.55, 0.15, 2.0], R: ['chest', -0.55, -0.05, 2.0], torsoPitch: 12, headPitch: 8, face: 'angry' },
            { t: 1.0, L: ['chest', -0.6, 0.3, 2.0], R: ['chest', -0.6, -0.2, 2.0], torsoPitch: 8, torsoYaw: 12, headRoll: 12, face: 'angry' },
            { t: 1.4, L: ['chest', -0.6, -0.2, 2.0], R: ['chest', -0.6, 0.3, 2.0], torsoPitch: 8, torsoYaw: -12, headRoll: -12, face: 'angry' },
            { t: 1.72, spread: 44, raise: 8, elbow: 60, torsoPitch: -6, face: 'angry' },
            { t: 1.98, L: ['chest', -0.6, 0.05, 2.0], R: ['chest', -0.6, 0.05, 2.0], torsoPitch: 10, headPitch: 6, face: 'lock' },
            { t: 2.7 }
        ],
        red: [
            { t: 0.42, spread: 66, raise: 6, elbow: 76, shrug: 14, torsoPitch: -12, headPitch: -12, hipOut: 16, hip: 24, knee: 36, face: 'angry' },
            { t: 0.7, L: ['chest', -0.62, 0.1, 1.7], R: ['chest', -0.62, -0.05, 1.7], prot: 28, torsoPitch: 15, headPitch: 6, hipOut: 16, hip: 40, knee: 56, y: -0.035, face: 'angry' },
            { t: 1.08, L: ['chest', -0.66, 0.42, 1.7], R: ['chest', -0.66, -0.3, 1.7], prot: 28, torsoPitch: 11, torsoYaw: 14, headRoll: 13, hipOut: 16, hip: 36, knee: 50, y: -0.03, face: 'lock' },
            { t: 1.52, L: ['chest', -0.66, -0.3, 1.7], R: ['chest', -0.66, 0.42, 1.7], prot: 28, torsoPitch: 11, torsoYaw: -14, headRoll: -13, hipOut: 16, hip: 36, knee: 50, y: -0.03, face: 'lock' },
            { t: 1.86, spread: 46, raise: 8, elbow: 70, shrug: 8, torsoPitch: -8, hipOut: 14, hip: 20, knee: 30, face: 'angry' },
            { t: 2.1, L: ['chest', -0.66, 0.05, 1.7], R: ['chest', -0.66, 0.05, 1.7], prot: 28, torsoPitch: 16, headPitch: 4, hipOut: 16, hip: 42, knee: 60, y: -0.045, face: 'lock' },
            { t: 2.7 }
        ]
    },
    laugh: {
        length: 2.9,
        white: [
            { t: 0.26, torsoPitch: 12, headPitch: 14, spread: 14, elbow: 50, face: 'neutral', look: 0.5 },
            { t: 0.6, torsoPitch: -13, headPitch: -22, L: ['chest', -0.25, -0.5, 1.45], rSpread: 50, rRaise: 8, rElbow: 60, face: 'laugh', look: 0.3 },
            { t: 2.2, torsoPitch: -10, headPitch: -18, L: ['chest', -0.25, -0.5, 1.45], rSpread: 44, rRaise: 8, rElbow: 66, face: 'laugh', look: 0.3, osc: { torsoPitch: [6, 3.4], headPitch: [7, 3.4], y: [0.018, 3.4], rElbow: [8, 3.4] } },
            { t: 2.9 }
        ],
        red: [
            { t: 0.3, torsoPitch: 16, headPitch: 16, spread: 20, elbow: 70, face: 'angry', look: 0.5 },
            { t: 0.72, torsoPitch: -18, headPitch: -26, L: ['chest', -0.3, -0.55, 1.4], rSpread: 62, rRaise: 14, rElbow: 74, rShrug: 14, hipOut: 14, hip: 8, knee: 22, face: 'laugh', look: 0.2 },
            { t: 2.2, torsoPitch: -15, headPitch: -22, L: ['chest', -0.3, -0.55, 1.4], rSpread: 58, rRaise: 14, rElbow: 78, rShrug: 14, hipOut: 14, hip: 12, knee: 28, face: 'laugh', look: 0.2, osc: { torsoPitch: [7, 2.6], headPitch: [8, 2.6], y: [0.016, 2.6], shrug: [6, 2.6] } },
            { t: 2.9 }
        ]
    },
    facepalm: {
        length: 3.0,
        // the arms are far too short for this face: it reads through the dropping head, the shake and the sad eyes
        white: [
            { t: 0.3, headPitch: -13, torsoPitch: -8, raise: 8, spread: 36, elbow: 40, y: 0.035, face: 'surprised', look: 0.6 },
            { t: 0.78, headPitch: 19, torsoPitch: 9, pitch: 0, raise: -4, spread: 0, elbow: 12, hand: 20, y: -0.075, face: 'sad', look: 0 },
            { t: 1.15, headPitch: 19, headYaw: -24, torsoPitch: 9, torsoYaw: -6, pitch: 0, raise: -4, spread: 0, elbow: 12, hand: 20, y: -0.08, face: 'sad', look: 0 },
            { t: 1.55, headPitch: 19, headYaw: 24, torsoPitch: 9, torsoYaw: 6, pitch: 0, raise: -4, spread: 0, elbow: 12, hand: 20, y: -0.08, face: 'sad', look: 0 },
            { t: 1.95, headPitch: 19, headYaw: -20, torsoPitch: 9, torsoYaw: -5, pitch: 0, raise: -4, spread: 0, elbow: 12, hand: 20, y: -0.085, face: 'sleepy', look: 0 },
            { t: 2.35, headPitch: 18, headYaw: 8, headRoll: 10, torsoPitch: 8, pitch: 0, raise: -2, spread: 2, elbow: 14, hand: 16, y: -0.085, face: 'sleepy', look: 0 },
            { t: 3.0 }
        ],
        red: [
            { t: 0.34, headPitch: -16, torsoPitch: -9, raise: -4, spread: 20, elbow: 44, face: 'surprised', look: 0.6 },
            { t: 0.9, R: ['head', 0.68, -0.26, 1.16], headPitch: 21, torsoPitch: 10, headRoll: 14, rProt: 26, lSpread: 6, lElbow: 18, y: -0.04, face: 'sad', look: 0 },
            { t: 2.3, R: ['head', 0.68, -0.26, 1.16], headPitch: 21, torsoPitch: 10, headRoll: 14, rProt: 26, lSpread: 6, lElbow: 18, y: -0.05, face: 'sleepy', look: 0, osc: { headYaw: [7, 0.9] } },
            { t: 3.0 }
        ]
    },
    shrug: {
        length: 2.0,
        white: [
            { t: 0.25, torsoPitch: 8, raise: 6, spread: 4, elbow: 30, headPitch: 6, face: 'neutral' },
            { t: 0.62, torsoPitch: -7, headRoll: 16, headPitch: -4, raise: 18, spread: 58, twist: -75, elbow: 72, hand: -20, y: 0.035, face: 'surprised' },
            { t: 1.3, torsoPitch: -6, headRoll: 17, raise: 16, spread: 56, twist: -75, elbow: 74, hand: -20, y: 0.022, face: 'sad' },
            { t: 2.0 }
        ],
        red: [
            { t: 0.3, torsoPitch: 10, raise: 4, spread: 6, elbow: 44, headPitch: 8, face: 'neutral' },
            { t: 0.7, torsoPitch: -9, headRoll: -14, raise: 16, spread: 52, twist: -70, elbow: 78, hand: -22, shrug: 20, face: 'neutral' },
            { t: 1.36, torsoPitch: -8, headRoll: -15, raise: 14, spread: 50, twist: -70, elbow: 80, hand: -22, shrug: 18, face: 'sleepy' },
            { t: 2.0 }
        ]
    },
    lookAround: {
        length: 3.8,
        white: [
            { t: 0.3, headYaw: 12, torsoPitch: 8, headPitch: 8, look: 0, face: 'neutral' },
            { t: 0.82, headYaw: -40, torsoYaw: -24, headPitch: -8, torsoRoll: 5, R: ['head', 0.85, 0.42, 1.0], look: 0, face: 'surprised' },
            { t: 1.6, headYaw: -32, torsoYaw: -28, headPitch: -10, R: ['head', 0.85, 0.42, 1.0], look: 0, face: 'neutral' },
            { t: 2.3, headYaw: 40, torsoYaw: 26, headPitch: -12, torsoRoll: -5, R: ['head', 0.85, 0.42, 1.0], look: 0, face: 'neutral' },
            { t: 3.0, headYaw: 30, torsoYaw: 22, headPitch: -20, headRoll: 12, look: 0, face: 'happy' },
            { t: 3.8 }
        ],
        red: [
            { t: 0.36, headYaw: 14, torsoPitch: 10, headPitch: 8, look: 0, face: 'neutral' },
            { t: 0.96, headYaw: -38, torsoYaw: -28, headPitch: -6, R: ['head', 1.0, 0.36, 1.05], rProt: 16, look: 0, face: 'lock' },
            { t: 1.7, headYaw: -30, torsoYaw: -32, headPitch: -8, R: ['head', 1.0, 0.36, 1.05], rProt: 16, look: 0, face: 'neutral' },
            { t: 2.55, headYaw: 42, torsoYaw: 30, headPitch: -8, L: ['head', 1.0, 0.36, 1.05], lProt: 16, look: 0, face: 'lock' },
            { t: 3.05, headYaw: 40, torsoYaw: 30, headPitch: -8, L: ['head', 1.0, 0.36, 1.05], lProt: 16, look: 0, face: 'neutral' },
            { t: 3.8 }
        ]
    },
    rest: {
        length: 4.0,
        white: [
            { t: 0.35, torsoPitch: 10, headPitch: 10, raise: 20, spread: 12, elbow: 50, face: 'sleepy', look: 0.3 },
            { t: 1.15, pitch: -4, torsoPitch: -9, headPitch: -13, raise: 58, spread: 84, twist: -70, elbow: 60, y: 0.05, face: 'blink', look: 0 },
            { t: 1.9, pitch: -5, torsoPitch: -10, headPitch: -15, raise: 62, spread: 88, twist: -70, elbow: 36, y: 0.065, face: 'sleepy', look: 0, osc: { torsoRoll: [3, 1.3] } },
            { t: 2.7, pitch: -8, torsoPitch: -2, headPitch: 22, headRoll: 16, raise: 6, spread: 10, elbow: 18, y: -0.04, face: 'sleepy', look: 0 },
            { t: 3.3, pitch: -6, torsoPitch: 4, headPitch: 28, headRoll: 18, raise: 6, spread: 10, elbow: 18, y: -0.05, face: 'blink', look: 0 },
            { t: 4.0 }
        ],
        red: [
            { t: 0.45, torsoPitch: 12, headPitch: 10, elbow: 50, face: 'sleepy', look: 0.3 },
            { t: 1.3, pitch: -20, torsoPitch: -10, headPitch: -6, L: ['head', 0.9, 0.0, -0.75], R: ['head', 0.9, 0.0, -0.75], shrug: 18, lHip: 68, rHip: 46, lKnee: 66, rKnee: 90, hipOut: 8, y: 0.02, face: 'sleepy', look: 0 },
            { t: 3.2, pitch: -20, torsoPitch: -10, headPitch: -4, L: ['head', 0.9, 0.0, -0.75], R: ['head', 0.9, 0.0, -0.75], shrug: 18, lHip: 68, rHip: 46, lKnee: 66, rKnee: 90, hipOut: 8, y: 0.02, face: 'blink', look: 0, osc: { rFoot: [14, 1.2], y: [0.012, 0.5] } },
            { t: 4.0 }
        ]
    },
    dance: {
        length: 4.0,
        white: [
            { t: 0.3, y: -0.05, torsoPitch: 8, spread: 24, elbow: 70, face: 'happy', look: 0.2 },
            { t: 0.7, roll: -13, headRoll: 14, torsoYaw: 20, lRaise: 30, lSpread: 80, lTwist: -80, lElbow: 70, rRaise: -10, rSpread: 30, rElbow: 80, y: 0.05, face: 'happy', look: 0 },
            { t: 1.2, roll: 13, headRoll: -14, torsoYaw: -20, rRaise: 30, rSpread: 80, rTwist: -80, rElbow: 70, lRaise: -10, lSpread: 30, lElbow: 80, y: 0.05, face: 'laugh', look: 0 },
            { t: 1.7, roll: -13, headRoll: 14, torsoYaw: 20, lRaise: 30, lSpread: 80, lTwist: -80, lElbow: 70, rRaise: -10, rSpread: 30, rElbow: 80, y: 0.05, face: 'happy', look: 0 },
            { t: 2.15, yaw: -35, roll: 0, raise: 46, spread: 76, twist: -70, elbow: 40, y: 0.09, face: 'happy', look: 0 },
            { t: 2.85, yaw: 35, roll: 0, raise: 46, spread: 76, twist: -70, elbow: 40, y: 0.09, face: 'laugh', look: 0 },
            { t: 3.35, yaw: 0, roll: -8, headRoll: -12, lRaise: 62, lSpread: 80, lTwist: -80, lElbow: 40, rRaise: 0, rSpread: 30, rElbow: 90, y: 0.04, face: 'happy', look: 0 },
            { t: 4.0 }
        ],
        red: [
            { t: 0.36, y: -0.05, torsoPitch: 10, spread: 30, elbow: 80, hip: 40, knee: 60, face: 'neutral', look: 0.2 },
            { t: 0.85, roll: -9, torsoYaw: 22, headRoll: 10, lRaise: 50, lSpread: 30, lElbow: 90, rRaise: -14, rSpread: 30, rElbow: 90, lHip: 62, lKnee: 86, rHip: 4, rKnee: 16, face: 'happy', look: 0 },
            { t: 1.4, roll: 9, torsoYaw: -22, headRoll: -10, rRaise: 50, rSpread: 30, rElbow: 90, lRaise: -14, lSpread: 30, lElbow: 90, rHip: 62, rKnee: 86, lHip: 4, lKnee: 16, face: 'happy', look: 0 },
            { t: 1.95, roll: -9, torsoYaw: 22, headRoll: 10, lRaise: 50, lSpread: 30, lElbow: 90, rRaise: -14, rSpread: 30, rElbow: 90, lHip: 62, lKnee: 86, rHip: 4, rKnee: 16, face: 'happy', look: 0 },
            { t: 2.55, yaw: -28, roll: 0, raise: 44, spread: 70, twist: -75, elbow: 80, shrug: 14, hipOut: 18, hip: 20, knee: 36, y: 0.05, face: 'laugh', look: 0 },
            { t: 3.25, yaw: 28, roll: 0, raise: 44, spread: 70, twist: -75, elbow: 80, shrug: 14, hipOut: 18, hip: 20, knee: 36, y: 0.05, face: 'laugh', look: 0 },
            { t: 4.0 }
        ]
    },
    taunt: {
        length: 2.8,
        white: [
            { t: 0.28, torsoPitch: -6, lRaise: -24, lSpread: 30, lElbow: 70, face: 'happy' },
            { t: 0.66, torsoPitch: 12, headRoll: -15, headPitch: 4, lRaise: 8, lSpread: 80, lTwist: -10, lElbow: 8, lHand: -18, R: ['chest', 1.0, -0.6, 0.7], face: 'happy' },
            { t: 2.15, torsoPitch: 12, headRoll: -15, headPitch: 4, lRaise: 8, lSpread: 74, lTwist: -10, lElbow: 46, lHand: -10, R: ['chest', 1.0, -0.6, 0.7], face: 'laugh', osc: { lElbow: [42, 1.8], lHand: [26, 1.8], lRaise: [12, 1.8], torsoRoll: [7, 0.9], y: [0.016, 1.8] } },
            { t: 2.8 }
        ],
        red: [
            { t: 0.36, torsoPitch: -12, headPitch: -10, spread: 50, raise: 20, elbow: 80, shrug: 12, hipOut: 14, face: 'angry' },
            { t: 0.62, torsoPitch: 4, R: ['chest', -0.1, 0.2, 1.3], L: ['chest', 0.1, -0.1, 1.45], rProt: 22, headPitch: 4, ...GUARD_RED, face: 'angry' },
            { t: 0.86, torsoPitch: -8, R: ['chest', 0.6, 0.5, 2.1], L: ['chest', 0.1, -0.1, 1.45], headPitch: -6, ...GUARD_RED, face: 'angry' },
            { t: 1.1, torsoPitch: 4, R: ['chest', -0.1, 0.2, 1.3], L: ['chest', 0.1, -0.1, 1.45], rProt: 22, ...GUARD_RED, face: 'angry' },
            { t: 1.6, torsoPitch: 12, headPitch: -4, rRaise: 36, rSpread: 76, rElbow: 4, rProt: 24, L: ['chest', 1.1, -0.6, 0.8], ...GUARD_RED, face: 'lock' },
            { t: 2.15, torsoPitch: 12, headPitch: -4, rRaise: 36, rSpread: 76, rElbow: 10, rProt: 24, L: ['chest', 1.1, -0.6, 0.8], ...GUARD_RED, face: 'lock', osc: { rHand: [16, 2.4] } },
            { t: 2.8 }
        ]
    }
};
