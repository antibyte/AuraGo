// Original Desktop gestures. Build joint tracks once on the selected pet's relaxed pose.
(function () {
    'use strict';

    const cycle = 2 * Math.PI;
    const motions = [
        ['pet-bow', 2.35], ['pet-stretch', 3.6], ['pet-spin', 2.1],
        ['pet-peek', 3.2], ['pet-high-five', 2.25], ['pet-shimmy', 2.4, true],
        ['pet-skip', .96, true]
    ];
    function ease(t, from, to) {
        const u = Math.max(0, Math.min(1, (t - from) / (to - from)));
        return u * u * (3 - 2 * u);
    }
    function pulse(t, start, peak, hold, end) {
        return ease(t, start, peak) * (1 - ease(t, hold, end));
    }

    // Angles are in the neutral model's axes, in radians. A positive reach lifts
    // both arms outwards. Left and right have separate timing for leading gestures.
    function choreography(id, t) {
        const p = t * cycle;
        const sin = Math.sin(p), cos = Math.cos(p);
        const pose = {
            lean: 0, turn: 0, bend: 0, nod: 0, look: 0, tilt: 0, crouch: 0,
            reach: 0, swing: 0, wave: 0, fold: 0, step: 0, lift: 0, spin: 0,
            flourish: 0, phase: p
        };
        switch (id) {
            case 'pet-bow': {
                const bow = pulse(t, .11, .38, .56, .89);
                const open = pulse(t, .01, .22, .58, .98);
                pose.bend = .66 * bow - .08 * pulse(t, .72, .9, .92, 1);
                pose.nod = .26 * pulse(t, .16, .43, .52, .78);
                pose.turn = -.15 * open;
                pose.crouch = .22 * bow;
                pose.fold = open;
                pose.reach = .64 * open;
                pose.flourish = open;
                break;
            }
            case 'pet-stretch': {
                const up = pulse(t, .1, .32, .76, .98);
                const side = pulse(t, .28, .4, .44, .54) - pulse(t, .5, .61, .65, .78);
                pose.crouch = .26 * pulse(t, 0, .1, .12, .26);
                pose.bend = -.15 * up;
                pose.lean = .31 * side;
                pose.nod = -.23 * up;
                pose.tilt = .13 * side;
                pose.reach = 2.3 * up;
                pose.swing = .16 * side;
                pose.flourish = up;
                break;
            }
            case 'pet-spin': {
                const wind = pulse(t, .02, .19, .23, .42);
                const land = pulse(t, .64, .75, .77, .97);
                const air = Math.max(0, Math.min(1, (t - .32) / .34));
                const spread = pulse(t, .17, .33, .71, .98);
                pose.lift = .25 * 4 * air * (1 - air);
                pose.spin = cycle * ease(t, .28, .7) - .36 * wind + .19 * land;
                pose.turn = -.32 * wind + .24 * land;
                pose.crouch = .48 * wind + .42 * land;
                pose.step = .65 * pulse(t, .3, .46, .52, .67);
                pose.reach = 1.28 * spread;
                pose.swing = .42 * (wind - land);
                pose.nod = .18 * (wind + land);
                pose.flourish = spread;
                break;
            }
            case 'pet-peek': {
                const left = pulse(t, .04, .23, .34, .53);
                const right = pulse(t, .43, .62, .76, .96);
                const side = left - right;
                pose.turn = .37 * side;
                pose.lean = -.32 * side;
                pose.look = .32 * side;
                pose.tilt = -.2 * side;
                pose.nod = -.12 * (left + right);
                pose.crouch = .26 * pulse(t, .3, .46, .5, .68);
                pose.reach = .28 * (left + right);
                pose.swing = .36 * side;
                pose.flourish = left + right;
                break;
            }
            case 'pet-high-five': {
                const hand = pulse(t, .08, .3, .69, .96);
                const tap = Math.sin(3 * p) * pulse(t, .26, .36, .65, .74);
                pose.wave = hand;
                pose.bend = .12 * hand;
                pose.lean = .15 * hand;
                pose.tilt = -.28 * hand;
                pose.turn = -.22 * hand;
                pose.reach = .36 * hand;
                pose.swing = .26 * tap;
                pose.nod = -.11 * tap;
                pose.flourish = hand;
                pose.phase = 3 * p;
                break;
            }
            case 'pet-shimmy':
                pose.turn = .33 * Math.sin(2 * p);
                pose.nod = .13 * Math.cos(4 * p);
                pose.lean = .23 * sin;
                pose.tilt = -.22 * sin;
                pose.crouch = .23 - .18 * Math.cos(4 * p);
                pose.step = .68 * sin;
                pose.reach = 1.03 + .23 * Math.cos(2 * p);
                pose.swing = .64 * sin;
                pose.flourish = .8 + .2 * cos;
                pose.phase = 2 * p;
                break;
            case 'pet-skip':
                pose.turn = -.22 * sin;
                pose.lean = .1 * sin;
                pose.bend = .1;
                pose.crouch = .32 * Math.pow(cos, 8);
                pose.lift = .115 * sin * sin;
                pose.step = sin;
                pose.reach = .26 + .18 * sin * sin;
                pose.swing = .72 * sin;
                pose.flourish = .65;
                pose.phase = 2 * p;
                break;
        }
        return pose;
    }

    function poseRig(bones, rotate, root, id, t, legRange) {
        const a = choreography(id, t);
        const human = bones.has('defthumb01l');
        const quadruped = bones.has('defftoel');
        const dinosaur = bones.has('tail04');
        const bird = bones.has('jaw') && !dinosaur;
        const soft = !bones.has('defthighl');
        const skip = id === 'pet-skip';
        const bend = a.bend * (quadruped ? .42 : soft ? .68 : 1);
        const lean = a.lean * (quadruped ? .45 : 1);
        rotate(root, 0, a.spin);
        rotate('defspine001', bend * .42, a.turn * .25, lean * .4);
        rotate('defspine002', bend * .32, a.turn * .4, lean * .38);
        rotate('defspine003', bend * .26, a.turn * .35, lean * .22);
        rotate('defspine004', a.nod * .36, a.look * .35, a.tilt * .3);
        rotate('defspine006', a.nod * .64, a.look * .65, a.tilt * .7);

        for (const [side, sign] of [['l', 1], ['r', -1]]) {
            const leading = side === 'l';
            const reach = a.reach + sign * a.swing;
            const wave = leading ? a.wave : 0;
            const step = sign * a.step;
            const knee = Math.max(0, step);
            if (!soft) {
                const flex = (a.crouch + .62 * knee) * legRange;
                const stride = skip ? .4 * step * legRange : 0;
                rotate('defthigh' + side, -flex - stride);
                rotate('defshin' + side, 1.8 * flex);
                rotate('deffoot' + side, stride - .8 * flex);
            }
            if (bones.has('tentacle01l')) {
                for (let i = 1; i <= 8; i++) {
                    const ripple = Math.sin(a.phase - i * .65) * a.flourish;
                    rotate('tentacle0' + i + side, -.055 * ripple, .075 * sign * ripple,
                        sign * (i === 1 ? .47 * reach + .56 * wave : .095 * ripple));
                }
            } else if (human) {
                const across = leading ? a.fold : 0;
                const pump = skip ? .84 * step : 0;
                rotate('defshoulder' + side, 0, 0, sign * .085 * a.flourish);
                rotate('defupperarm' + side, pump - .77 * across - .46 * wave, 0,
                    sign * ((skip ? a.reach : reach) + .61 * wave - .72 * across));
                rotate('defforearm' + side, -.3 * a.flourish - .62 * across - .34 * wave,
                    -sign * .82 * across, sign * (1.43 * wave + .16 * a.reach - .68 * across));
                rotate('defhand' + side, -.22 * wave, 0, sign * (.37 * wave * Math.sin(a.phase) + .14 * a.swing));
            } else if (quadruped) {
                // Reach from the shoulder and bend the wrist, with the opposite
                // foreleg leading each hind leg during the skipping gait.
                const paw = wave * (1 + .19 * Math.sin(a.phase)) + Math.max(0, -step) * .63;
                const stride = skip ? .42 * step : 0;
                const bow = .62 * a.fold + .22 * a.reach;
                rotate('defupperarm' + side, stride - bow - .85 * paw, 0, sign * .13 * paw);
                rotate('defforearm' + side, -.67 * paw + bow * .76);
                rotate('defhand' + side, .86 * paw - stride, 0, .45 * a.swing);
            } else {
                const flap = bird ? .34 * Math.sin(2 * a.phase) * a.flourish : 0;
                rotate('defupperarm' + side, -.2 * a.flourish, 0, sign * (.55 * reach + .76 * wave + flap));
                rotate('defforearm' + side, -.23 * a.flourish, 0, sign * (.26 * reach + .34 * wave - flap * .5));
            }
        }
        if (soft) {
            // Compress into a shallow S, leaving the foot of the wire or stalk planted.
            rotate('defspine001', 0, 0, a.crouch + .22 * a.swing);
            rotate('defspine002', 0, 0, -1.55 * a.crouch - .4 * a.swing);
            rotate('defspine003', 0, 0, .55 * a.crouch + .18 * a.swing);
            rotate('tentacletip', .15 * a.flourish, 0, .26 * Math.sin(a.phase - .6) * a.flourish);
        }
        if (bird || dinosaur) rotate('jaw', (.08 + .08 * Math.cos(2 * a.phase)) * a.flourish);
        for (let i = 1; i <= 4; i++) {
            const wag = a.flourish * Math.sin(a.phase - .67 * i);
            rotate('tail0' + i, .075 * a.flourish, .18 * wag, quadruped ? .17 * wag : 0);
        }
        if (bones.has('fan01')) {
            for (let i = 1; i <= 7; i++) rotate('fan0' + i, 0, 0, (i - 4) * .21 * a.flourish);
        }
        return a.lift;
    }

    function build(T, model, bones, mesh, neutral, folder) {
        // Keep both feet under the chess robes and Rexi's ankles clear of its
        // broad haunches. Preserve the arm swing, lift and timing of each step.
        const legRange = folder.startsWith('chess-') ? .23 : bones.has('tail04') ? .43 : 1;
        const mixer = new T.AnimationMixer(model);
        mixer.clipAction(neutral).play();
        mixer.update(0);
        model.updateMatrixWorld(true);
        const joints = new Map();
        for (const [name, bone] of bones) {
            // The compact pack rounds its quaternion components to five decimals.
            const world = bone.getWorldQuaternion(new T.Quaternion()).normalize();
            joints.set(name, { bone, home: bone.quaternion.clone().normalize(), world, inverse: world.clone().invert() });
        }
        const root = bones.has('defroot') ? 'defroot' : 'defspine';
        const origin = bones.get(root);
        const base = origin.position.clone();
        const euler = new T.Euler(), delta = new T.Quaternion();
        function rotate(name, x = 0, y = 0, z = 0) {
            const joint = joints.get(name);
            if (!joint || !(x || y || z)) return;
            delta.setFromEuler(euler.set(x, y, z)).premultiply(joint.inverse).multiply(joint.world);
            joint.bone.quaternion.multiply(delta).normalize();
        }

        // Measure the skinned soles instead of assuming a fixed shin length or a
        // human ankle. The same correction works for paws and flexible bases.
        const vertices = mesh.geometry.attributes.position, sole = [];
        for (let i = 0; i < vertices.count; i++) if (vertices.getY(i) < .07) sole.push(i);
        const samples = sole.filter((_, i) => i % Math.ceil(sole.length / 40) === 0);
        const point = new T.Vector3();
        function floor() {
            let min = Infinity;
            for (const i of samples) {
                point.fromBufferAttribute(vertices, i);
                mesh.applyBoneTransform(i, point).applyMatrix4(mesh.matrixWorld);
                min = Math.min(min, point.y);
            }
            return samples.length ? min : 0;
        }
        const ground = floor();
        try {
            return motions.map(([id, duration, loop = false]) => {
                const count = Math.ceil(20 * duration), times = [], positions = [];
                const channels = new Map();
                for (let frame = 0; frame <= count; frame++) {
                    const t = frame / count;
                    times.push(duration * t);
                    for (const { bone, home } of joints.values()) bone.quaternion.copy(home);
                    const lift = poseRig(bones, rotate, root, id, t, legRange);
                    model.updateMatrixWorld(true);
                    positions.push(base.x, base.y + ground - floor() + lift, base.z);
                    for (const { bone, home } of joints.values()) {
                        let values = channels.get(bone);
                        if (!values && !bone.quaternion.equals(home)) {
                            values = [];
                            for (let i = 0; i < frame; i++) values.push(...home.toArray());
                            channels.set(bone, values);
                        }
                        if (values) values.push(...bone.quaternion.toArray());
                    }
                }
                const tracks = [new T.VectorKeyframeTrack(origin.name + '.position', times, positions)];
                for (const { bone, home } of joints.values()) {
                    const values = channels.get(bone);
                    tracks.push(new T.QuaternionKeyframeTrack(bone.name + '.quaternion', values ? times : [0], values || home.toArray()));
                }
                return { id, loop, clip: new T.AnimationClip(id, duration, tracks).optimize() };
            });
        } finally {
            mixer.stopAllAction();
            mixer.uncacheRoot(model);
            model.updateMatrixWorld(true);
        }
    }

    window.AuraPetGestures = { build };
})();
