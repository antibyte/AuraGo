/* The folk of the candy valley: gummy bears made of jelly that move on springs, and the biscuit train with its steam.
   Bears face +Z in their own space; one unit is the height of a bear, or the length of the locomotive. */
(() => {
    'use strict';

    const DEG = Math.PI / 180, TAU = Math.PI * 2;
    const JOINTS = ['hips', 'chest', 'head', 'ear_l', 'ear_r', 'arm_l', 'paw_l', 'arm_r', 'paw_r', 'leg_l', 'foot_l', 'leg_r', 'foot_r'];
    const EXTRA = ['x', 'y', 'z', 'turn', 'tip', 'roll', 'squash'];
    const SLOT = {};
    JOINTS.forEach((name, i) => { SLOT[name] = i * 3; });
    EXTRA.forEach((name, i) => { SLOT[name] = JOINTS.length * 3 + i; });
    const SLOTS = JOINTS.length * 3 + EXTRA.length;
    const FACES = {
        open: ['eyes_open', 'mouth_smile'], happy: ['eyes_happy', 'mouth_open'], sleep: ['eyes_sleep', 'mouth_smile'],
        oh: ['eyes_open', 'mouth_oh'], yawn: ['eyes_sleep', 'mouth_open'], laugh: ['eyes_open', 'mouth_open']
    };
    const FLAVOUR = { red: [0.60, 0.010, 0.036], green: [0.20, 0.62, 0.030], yellow: [0.95, 0.66, 0.016], orange: [0.93, 0.285, 0.008], blue: [0.045, 0.30, 0.78] };
    // Place in the valley (x, height, z), size, turn towards the viewer, and how it likes to dance.
    const BEARS = [
        { name: 'red', at: [-2.72, 1.62, -6.22], size: 1.0, turn: 20, style: 0 },
        { name: 'green', at: [-1.36, 0.205, -7.3], size: 0.86, turn: 14, style: 1 },
        { name: 'yellow', at: [4.05, 0.325, -8.15], size: 1.02, turn: -24, style: 2 },
        { name: 'orange', at: [-2.75, 0.52, -12.6], size: 0.95, turn: 10, style: 3 },
        { name: 'blue', at: [0, 0, 0], size: 0.36, turn: 0, style: 1, rides: true }
    ];
    const POOL = [2.75, -7.9];      // where the yellow bear falls into the chocolate
    const CRANK = 0.034;

    const JELLY_VERTEX = `
        #include <common>
        #include <skinning_pars_vertex>
        attribute vec4 color;
        out vec3 vN, vAt, vInfo, vBody;
        void main() {
            #include <beginnormal_vertex>
            #include <skinbase_vertex>
            #include <skinnormal_vertex>
            #include <begin_vertex>
            #include <skinning_vertex>
            vec4 w = modelMatrix * vec4(transformed, 1.0);
            vAt = w.xyz; vN = normalize(mat3(modelMatrix) * objectNormal); vInfo = color.rgb; vBody = position;
            gl_Position = projectionMatrix * viewMatrix * w;
        }`;

    function jellyFragment(sky, noise) {
        return `
        in vec3 vN, vAt, vInfo, vBody; out vec4 color;
        uniform vec3 uTrans; uniform float uCoat, uMirror, uTime;
        ${noise}${sky}
        void main() {
            if (uMirror > 0.5 && vAt.y < 0.0) discard;
            vec3 n = normalize(vN), v = normalize(cameraPosition - vAt);
            float nv = max(dot(n, v), 0.0), thick = vInfo.r, ao = mix(0.55, 1.0, vInfo.g), pad = vInfo.b;
            vec3 sigma = -log(uTrans);
            // What stands behind the jelly, seen through it and coloured on the way.
            float way = 0.16 + thick * (0.30 + 0.75 * nv);
            vec3 r = refract(-v, n, 0.73);
            vec3 behind = mix(vec3(1.05, 0.74, 0.78), skyLight(normalize(r + vec3(0.0, 0.06, 0.0)), 0.0), smoothstep(-0.18, 0.10, r.y));
            vec3 c = behind * exp(-sigma * way * 2.1) * (0.50 - 0.26 * thick);
            // The sun stands behind: a jelly body gathers its light on the side that is turned away from it.
            float gather = dot(n, -uSun) * 0.5 + 0.5, rim = pow(1.0 - nv, 2.5);
            vec3 sunlight = vec3(2.35, 1.85, 1.30) * (1.0 - uGloom * 0.65);
            c += sunlight * exp(-sigma * (0.42 + 0.95 * thick)) * (pow(gather, 3.0) * 1.05 + pow(max(dot(-v, uSun), 0.0), 2.0) * (1.0 - thick * 0.75) * 0.42);
            // Milky skin.
            c += uTrans * (0.02 + 0.07 * (n.y * 0.5 + 0.5) + 0.20 * max(dot(n, uSun), 0.0)) * (1.0 + pad * 0.8);
            c += uTrans * rim * 0.34 * (0.6 + 0.6 * max(dot(n, uSun), 0.0));
            c *= ao;
            // Little bubbles deep inside.
            vec3 q = (vBody + refract(-v, n, 0.73) * 0.05) * 21.0; vec2 cell = floor(q.xy); vec2 f = fract(q.xy) - 0.5 - (hash2(cell) - 0.5) * 0.6;
            float bubble = step(0.86, hash1(cell + 3.1)) * smoothstep(0.17, 0.05, length(f)) * smoothstep(0.35, 0.8, nv);
            c += sunlight * uTrans * bubble * 0.16;
            float gloss = 1.0;
            if (uCoat > 0.001) {
                float drip = noise(vec2(atan(vBody.x, vBody.z) * 3.2, 1.7)) * 0.22 + noise(vec2(atan(vBody.x, vBody.z) * 9.0, 4.0)) * 0.07;
                float edge = uCoat * 1.32 - 0.14, k = smoothstep(0.012, -0.012, vBody.y - edge - drip * step(0.02, uCoat) + 0.12);
                vec3 choc = vec3(0.330, 0.112, 0.040) * (0.66 + 0.38 * n.y + 0.95 * max(dot(n, uSun), 0.0) + 0.55 * pow(gather, 2.0) + 0.50 * rim);
                c = mix(c, choc, k); gloss = mix(1.0, 1.35, k);
            }
            // Wet skin: sky, a large soft light in front and a hard glint of the sun.
            vec3 m = reflect(-v, n);
            float fresnel = 0.040 + 0.96 * pow(1.0 - nv, 5.0);
            c = mix(c, skyLight(m, 1.0), fresnel * 0.85 * ao);
            vec3 soft = normalize(vec3(-0.42, 0.66, 0.62));
            float s = max(dot(m, soft), 0.0);
            c += vec3(1.0, 0.97, 0.95) * (smoothstep(0.945, 0.985, s) * 0.62 + pow(s, 14.0) * 0.055) * gloss;
            vec3 low = normalize(vec3(0.62, 0.20, 0.75));
            c += vec3(1.0, 0.80, 0.82) * smoothstep(0.955, 0.995, dot(m, low)) * 0.20 * gloss;
            c += vec3(1.0, 0.85, 0.65) * pow(max(dot(m, uSun), 0.0), 90.0) * 1.8 * (1.0 - uGloom);
            c = mix(c, vec3(dot(c, vec3(0.3, 0.55, 0.15))) * vec3(0.9, 0.84, 0.98), uGloom * 0.22);
            color = vec4(c, 1.0);
        }`;
    }
    const CAST_FRAGMENT = 'in vec3 vN, vAt, vInfo, vBody; out vec4 color; uniform vec3 uTrans; uniform float uCoat; void main() { color = vec4(mix(pow(uTrans, vec3(0.55)), vec3(0.12, 0.05, 0.03), step(0.05, uCoat)), 1.0); }';

    const GLOSS_VERTEX = 'out vec3 vN, vAt; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vAt = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }';
    const glossFragment = sky => `
        in vec3 vN, vAt; out vec4 color; uniform vec3 uTint; uniform float uMirror, uShine; ${sky}
        void main() {
            if (uMirror > 0.5 && vAt.y < 0.0) discard;
            vec3 n = normalize(vN), v = normalize(cameraPosition - vAt), m = reflect(-v, n);
            vec3 c = uTint * (0.55 + 0.45 * n.y + 0.6 * max(dot(n, uSun), 0.0));
            c = mix(c, skyLight(m, 0.0), (0.04 + 0.96 * pow(1.0 - max(dot(n, v), 0.0), 5.0)) * uShine);
            float s = max(dot(m, normalize(vec3(-0.42, 0.66, 0.62))), 0.0);
            c += (smoothstep(0.93, 0.98, s) * 1.6 + pow(s, 10.0) * 0.12) * uShine;
            color = vec4(c, 1.0);
        }`;
    const PAINT = { eye: [[0.012, 0.007, 0.008], 1], nose: [[0.030, 0.012, 0.012], 0.9], mouth: [[0.115, 0.010, 0.016], 0.25], tongue: [[0.80, 0.13, 0.19], 0.3] };

    const ease = t => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

    /* world: from AuraLollipopWorld; models: { bear, train } as loaded glTF. */
    function create(world, models, environment) {
        const root = new THREE.Group(), trash = [], materials = {};
        const { SKY, NOISE } = window.AuraLollipopWorld;
        const shared = { ...world.lamp, uMirror: world.mirrorOn, uTime: world.time };
        const faceFragment = glossFragment(SKY), jelly = jellyFragment(SKY, NOISE);
        for (const [name, [tint, shine]] of Object.entries(PAINT)) {
            materials[name] = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: GLOSS_VERTEX, fragmentShader: faceFragment, toneMapped: false, transparent: true,
                uniforms: { uTint: { value: new THREE.Vector3(...tint) }, uShine: { value: shine }, ...shared } });
            trash.push(materials[name]);
        }
        world.scene.add(root);

        const point = new THREE.Vector3(), other = new THREE.Vector3(), tangent = new THREE.Vector3();

        /* One bear of the shared model with its own skeleton, colour and temper. */
        function hatch(spec, index) {
            const body = models.bear.scene.clone(true), bones = {}, face = {}, base = {};
            let skin = null;
            body.traverse(node => { if (node.isSkinnedMesh) skin = node; if (node.isBone) bones[node.name] = node; });
            let source = null;
            models.bear.scene.traverse(node => { if (node.isSkinnedMesh) source = node; });
            skin.bind(new THREE.Skeleton(source.skeleton.bones.map(b => bones[b.name]), source.skeleton.boneInverses), source.bindMatrix);
            skin.frustumCulled = false;
            const trans = { value: new THREE.Vector3(...FLAVOUR[spec.name]) }, coat = { value: 0 };
            const make = fragmentShader => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: JELLY_VERTEX, fragmentShader, toneMapped: false, transparent: true, uniforms: { uTrans: trans, uCoat: coat, ...shared } });
            const skins = [make(jelly), make(CAST_FRAGMENT)];
            skin.material = skins[0];
            trash.push(...skins);
            body.traverse(node => {
                node.renderOrder = world.ORDER.folk;
                const part = Object.values(FACES).flat().concat('nose').find(name => name === node.name);
                if (part) face[part] = node;
                if (node.isMesh && node !== skin) { node.material = materials[node.material.name] || materials.mouth; node.frustumCulled = false; }
            });
            JOINTS.forEach(name => { bones[name].rotation.order = 'YXZ'; base[name] = bones[name].position.clone(); });
            const holder = new THREE.Group();
            holder.rotation.order = 'YXZ';
            holder.add(body); root.add(holder);
            const bear = {
                spec, index, holder, body, skin, skins, bones, face, base, coat, phase: index * 1.7,
                now: new Float32Array(SLOTS), speed: new Float32Array(SLOTS), goal: new Float32Array(SLOTS), low: { stand: 0, sit: 0 },
                mood: '', blink: 1 + index, act: null, until: 0, next: 6 + index * 5, look: new THREE.Vector3(0, 1.4, 0), glance: 0, plunge: -1
            };
            // How deep the body sinks when it sits: measured once on the skin itself.
            for (const pose of ['sit', 'stand']) {
                bear.goal.fill(0);
                if (pose === 'sit') sit(bear, 0, 0);
                bear.now.set(bear.goal); apply(bear, true);
                skin.skeleton.update();
                let low = 9;
                const count = skin.geometry.attributes.position.count;
                for (let i = 0; i < count; i += 5) { skin.getVertexPosition(i, point); low = Math.min(low, point.y); }
                bear.low[pose] = low;
            }
            show(bear, 'open');
            return bear;
        }

        const put = (b, joint, x, y, z) => { const i = SLOT[joint]; b.goal[i] += x; b.goal[i + 1] += y; b.goal[i + 2] += z; };
        const both = (b, joint, x, y, z) => { put(b, joint + '_l', x, y, z); put(b, joint + '_r', x, -y, -z); };
        const extra = (b, name, value) => { b.goal[SLOT[name]] += value; };

        function show(b, mood) {
            if (b.mood === mood) return;
            b.mood = mood;
            const on = FACES[mood];
            for (const [name, node] of Object.entries(b.face)) node.visible = name === 'nose' || on.includes(name);
        }

        /* Poses. Each one adds to the goals of the springs. */
        function sit(b, t, kick) {
            const breath = Math.sin(t * 1.7 + b.phase);
            both(b, 'leg', -93, 9, 0); both(b, 'arm', -34, 0, -6);
            put(b, 'leg_l', kick * 9 * Math.sin(t * 3.1 + b.phase), 0, 0); put(b, 'leg_r', kick * 9 * Math.sin(t * 3.1 + b.phase + 2.4), 0, 0);
            put(b, 'chest', -2 + breath * 1.6, 0, Math.sin(t * 0.53 + b.phase) * 2.5); both(b, 'arm', breath * 2, 0, 0);
            extra(b, 'squash', breath * 0.012); extra(b, 'y', -b.low.sit);
        }
        function stand(b, t) {
            const breath = Math.sin(t * 1.9 + b.phase);
            put(b, 'chest', breath * 1.5, 0, 0); both(b, 'arm', breath * 2, 0, 4); extra(b, 'squash', breath * 0.01); extra(b, 'y', -b.low.stand);
        }
        function dance(b, t) {
            const beat = t * 1.47 * Math.PI + (b.index % 2) * Math.PI * 0.5, swing = Math.sin(beat), hop = Math.abs(Math.sin(beat));
            extra(b, 'y', -b.low.stand + hop * 0.055); extra(b, 'squash', (hop - 0.5) * 0.075); extra(b, 'roll', swing * 3);
            put(b, 'hips', 0, swing * 9, swing * 7); put(b, 'chest', -3, -swing * 8, -swing * 12); put(b, 'head', -6, swing * 6, swing * 10);
            put(b, 'leg_l', -24 * Math.max(0, swing), 0, 4); put(b, 'leg_r', -24 * Math.max(0, -swing), 0, -4);
            if (b.spec.style === 0) { both(b, 'arm', -14, 0, 74); put(b, 'arm_l', 0, 0, swing * 20); put(b, 'arm_r', 0, 0, swing * 20); both(b, 'paw', 0, 0, 14); }
            else if (b.spec.style === 1) { put(b, 'arm_l', -70 - swing * 42, 0, 16); put(b, 'arm_r', -70 + swing * 42, 0, -16); }
            else if (b.spec.style === 2) { extra(b, 'turn', Math.sin(beat * 0.5) * 24); both(b, 'arm', -8, 0, 40 + hop * 34); }
            else { extra(b, 'turn', ((t * 90) % 360 > 300 ? ((t * 90) % 360 - 300) * 6 : 0)); both(b, 'arm', -20, 0, 58 + swing * 22); }
        }
        function cheer(b, t) {
            const beat = t * 7.4 + b.index * 0.9, hop = Math.abs(Math.sin(beat * 0.5));
            extra(b, 'y', -b.low.stand + hop * 0.24); extra(b, 'squash', (hop - 0.45) * 0.17);
            both(b, 'arm', -18, 0, 98 + Math.sin(beat) * 12); both(b, 'leg', -8 - hop * 14, 0, 9 + hop * 10); put(b, 'head', -12, 0, Math.sin(beat * 0.5) * 6);
        }
        const wave = (b, t) => { put(b, 'arm_l', 22, 0, 98 + Math.sin(t * 9.5) * 13); put(b, 'paw_l', 0, 0, 26 + Math.sin(t * 9.5 - 0.7) * 16); put(b, 'head', -4, 0, 8); put(b, 'chest', 0, 0, 5); };
        const yawn = (b, t, k) => { const a = ease(k * 4) * ease((1 - k) * 4); both(b, 'arm', 12 * a, 0, 88 * a); put(b, 'head', -24 * a, 0, 8 * a); put(b, 'chest', -9 * a, 0, 0); extra(b, 'squash', 0.07 * a); };
        const nap = (b, t) => { put(b, 'head', 21 + Math.sin(t * 1.25) * 3.5, 0, 13); put(b, 'chest', 8 + Math.sin(t * 1.25) * 2.4, 0, 5); both(b, 'arm', 10, 0, -8); extra(b, 'squash', Math.sin(t * 1.25) * 0.028); };
        const laugh = (b, t) => { put(b, 'chest', Math.sin(t * 21) * 4, 0, 0); put(b, 'head', -9 + Math.sin(t * 21 + 1) * 3, 0, 6); both(b, 'arm', -18, 0, 5 + Math.sin(t * 21) * 5); };
        const ACTS = { wave: [2.6, 'happy'], yawn: [2.6, 'yawn'], nap: [16, 'sleep'], laugh: [1.7, 'happy'], hop: [0.8, 'happy'] };

        /* The yellow bear slips, falls into the chocolate, dives up again and jumps back. */
        function plunge(b, t, state) {
            const home = b.spec.at, wait = 0.85, down = 1.32, up = 2.35, leap = 5.3, back = 6.1;
            let x = 0, y = 0, z = 0;
            const dx = POOL[0] - home[0], dz = POOL[1] - home[2];
            if (t < wait) { const w = Math.sin(t * 17); stand(b, t); both(b, 'arm', 0, 0, 72); put(b, 'arm_l', w * 34, 0, 0); put(b, 'arm_r', -w * 34, 0, 0); extra(b, 'roll', w * 9 + t * 14); extra(b, 'tip', w * 5); show(b, 'oh'); }
            else if (t < down) {
                const k = (t - wait) / (down - wait);
                x = dx * k; z = dz * k; y = Math.sin(k * Math.PI) * 0.42 - home[1] * k * k - 0.25 * k;
                both(b, 'arm', -30, 0, 104); both(b, 'leg', -46, 0, 16); extra(b, 'roll', 26 + k * 74); show(b, 'oh');
            } else {
                if (!b.wet) { b.wet = true; world.spray(POOL[0], POOL[1], 1); state.sound('plop', b); }
                const bob = Math.sin(t * 2.6) * 0.035, rise = ease((t - up) / 0.5);
                x = dx; z = dz; y = -home[1] - 1.25 + rise * 0.72 + bob * rise;
                b.coat.value = t < leap + 1.2 ? 1 : Math.max(0, 1 - (t - leap - 1.2) / 3.2);
                if (t < leap) { both(b, 'arm', -58 + Math.sin(t * 5.2) * 16, 0, 62); put(b, 'head', -8, Math.sin(t * 1.9) * 16, 0); show(b, t < up + 1.1 ? 'oh' : 'happy'); }
                else {
                    const k = Math.min(1, (t - leap) / (back - leap));
                    if (!b.out) { b.out = true; world.spray(POOL[0], POOL[1], 0.5); state.sound('boing', b); }
                    x = dx * (1 - k); z = dz * (1 - k); y = (-home[1] - 0.53) * (1 - k) + Math.sin(k * Math.PI) * 0.95;
                    stand(b, t);
                    if (k < 1) { both(b, 'arm', -20, 0, 96); both(b, 'leg', -38, 0, 10); }
                    else if (t < back + 1.5) { const s = Math.sin(t * 34) * Math.max(0, 1 - (t - back - 0.3) / 1.2); extra(b, 'turn', s * 17); put(b, 'head', 0, -s * 24, 0); both(b, 'arm', 0, 0, 34); }
                    if (k >= 1 && !b.told) { b.told = true; state.sound('giggle', b); }
                    show(b, 'happy');
                }
            }
            b.shift = [x, y, z];
            if (t > leap + 4.6) { b.plunge = -1; b.coat.value = 0; b.shift = null; b.wet = b.out = b.told = false; b.next = 8; }
        }

        function direct(b, dt, now, state) {
            const g = b.goal;
            g.fill(0);
            const riding = b.spec.rides;
            let mood = 'open', free = true, kick = b.index === 0 || riding ? 1 : 0;
            if (b.act && now > b.until) { b.act = null; b.next = now + 7 + Math.random() * 16; }
            if (b.plunge >= 0) { b.plunge += dt; plunge(b, b.plunge, state); mood = b.mood; free = false; }
            else if (state.cheer > 0) { if (riding) { sit(b, now, 2); both(b, 'arm', 14, 0, 92 + Math.sin(now * 8) * 14); } else cheer(b, now); mood = 'happy'; b.act = null; }
            else if (state.busy) { if (riding) sit(b, now, 1); else dance(b, now); mood = (now * 0.23 + b.index * 0.31) % 1 < 0.55 ? 'happy' : 'open'; b.act = null; }
            else if (state.shock > 0) { sit(b, now, 0); both(b, 'arm', -46, 0, 22); put(b, 'head', -5, 0, 0); mood = 'oh'; b.act = null; }
            else {
                sit(b, now, kick);
                if (!b.act && now > b.next && !state.typing) {
                    const sleepy = state.quiet > 45, pick = Math.random();
                    b.act = sleepy ? (pick < 0.30 ? 'yawn' : pick < 0.75 ? 'nap' : 'wave') : pick < 0.34 ? 'wave' : pick < 0.62 ? 'laugh' : pick < 0.86 ? 'hop' : 'yawn';
                    b.began = now; b.until = now + ACTS[b.act][0];
                    const noise = { yawn: 'yawn', laugh: 'giggle', hop: 'boing' }[b.act];
                    if (noise && !riding) state.sound(noise, b);
                }
                if (b.act === 'nap' && (state.typing || state.touched)) { b.act = null; b.next = now + 6; }
                if (b.act) {
                    const t = now - b.began;
                    mood = ACTS[b.act][1];
                    if (b.act === 'wave') wave(b, t);
                    else if (b.act === 'yawn') yawn(b, t, t / 2.6);
                    else if (b.act === 'nap') { nap(b, t); free = false; }
                    else if (b.act === 'laugh') laugh(b, t);
                    else { const k = ease(t / 0.2) * (t < 0.2 ? -1 : 0), up = Math.max(0, Math.sin((t - 0.2) / 0.5 * Math.PI)); extra(b, 'y', k * 0.05 + (t < 0.7 ? up * 0.36 : 0)); extra(b, 'squash', k * 0.16 + up * 0.10); both(b, 'arm', 0, 0, up * 74); }
                }
            }
            // The head follows what the bear looks at: the viewer's pointer, the input while someone types, or a friend.
            if (now > b.glance) { b.glance = now + 1.8 + Math.random() * 4; b.friend = Math.random() < 0.25 ? BEARS[(b.index + 1 + Math.floor(Math.random() * 3)) % 4] : null; }
            const aim = state.typing ? state.input : b.friend && !state.busy ? other.set(b.friend.at[0], b.friend.at[1] + 0.6, b.friend.at[2]) : state.look;
            b.look.lerp(aim, Math.min(1, dt * 3.5));
            if (free) {
                b.holder.updateWorldMatrix(true, false);
                point.copy(b.look); b.holder.worldToLocal(point);
                const dy = point.y - 0.72, flat = Math.hypot(point.x, point.z);
                put(b, 'head', Math.max(-24, Math.min(26, -Math.atan2(dy, flat) / DEG)) * 0.8, Math.max(-48, Math.min(48, Math.atan2(point.x, point.z) / DEG)) * 0.8, 0);
                put(b, 'chest', 0, Math.max(-48, Math.min(48, Math.atan2(point.x, point.z) / DEG)) * 0.16, 0);
            }
            show(b, mood);
            // Ears trail behind the head, and a blink now and then.
            const swing = b.speed[SLOT.head + 2] * 0.05, nod = b.speed[SLOT.head] * 0.06, fall = b.speed[SLOT.y] * 7;
            put(b, 'ear_l', nod + fall, 0, swing); put(b, 'ear_r', nod + fall, 0, swing);
            b.blink -= dt;
            if (b.blink < -0.16) b.blink = 1.6 + Math.random() * 4.4;
            b.face.eyes_open.scale.y = b.blink < 0 ? Math.max(0.08, Math.abs(b.blink + 0.08) / 0.08) : 1;
        }

        /* Springs: soft enough that the jelly swings on for a moment. */
        function settle(b, dt) {
            const steps = dt > 0.02 ? 2 : 1, h = dt / steps, { now, speed, goal } = b;
            for (let s = 0; s < steps; s++) for (let i = 0; i < SLOTS; i++) {
                const ear = i >= SLOT.ear_l && i < SLOT.arm_l, loose = i === SLOT.squash;
                const k = ear ? 260 : loose ? 340 : 190, c = ear ? 9 : loose ? 11 : 17;
                speed[i] += ((goal[i] - now[i]) * k - speed[i] * c) * h; now[i] += speed[i] * h;
            }
        }
        function apply(b, still) {
            const p = b.now;
            for (const name of JOINTS) { const i = SLOT[name]; b.bones[name].rotation.set(p[i] * DEG, p[i + 1] * DEG, p[i + 2] * DEG); }
            const squash = p[SLOT.squash], wide = 1 / Math.sqrt(1 + squash);
            b.body.scale.set(wide, 1 + squash, wide);
            b.body.position.set(p[SLOT.x], p[SLOT.y] * (still ? 0 : 1), p[SLOT.z]);
            if (still) { b.body.updateMatrixWorld(true); return; }
            const at = b.spec.at, shift = b.shift;
            b.holder.scale.setScalar(b.spec.size);
            if (!b.spec.rides) b.holder.position.set(at[0] + (shift ? shift[0] : 0), at[1] + (shift ? shift[1] : 0), at[2] + (shift ? shift[2] : 0));
            b.holder.rotation.set(p[SLOT.tip] * DEG, (b.spec.turn + p[SLOT.turn]) * DEG, p[SLOT.roll] * DEG);
        }

        const bears = BEARS.map(hatch);
        bears.forEach(b => { b.goal.fill(0); sit(b, 0, 0); b.now.set(b.goal); b.speed.fill(0); apply(b); });

        // ---- Train --------------------------------------------------------------------------------------------------
        const track = world.book.track.map(([x, y, z]) => new THREE.Vector3(x, z, -y)), length = [0];
        for (let i = 1; i < track.length; i++) length.push(length[i - 1] + track[i].distanceTo(track[i - 1]));
        const end = length[length.length - 1], SIZE = 1.6;
        const at = (s, out) => {
            if (s <= 0 || s >= end) {     // straight on beyond both ends
                const [a, b, from] = s <= 0 ? [track[0], track[1], 0] : [track[track.length - 2], track[track.length - 1], end];
                tangent.subVectors(b, a).normalize();
                return out.copy(s <= 0 ? a : b).addScaledVector(tangent, s - from);
            }
            let i = 1; while (length[i] < s) i++;
            return out.lerpVectors(track[i - 1], track[i], (s - length[i - 1]) / (length[i] - length[i - 1]));
        };
        const where = x => { for (let i = 1; i < track.length; i++) if (track[i].x <= x) return length[i]; return end; };
        const parked = where(4.75), gone = where(2.4) + 2.6 * SIZE, coming = where(12.4);
        const vehicles = [], wheels = [], rods = [];
        const names = ['loco', 'wagon_a', 'wagon_b', 'wagon_c'];
        const engine = new THREE.Group();
        world.scene.add(engine);
        for (const name of names) {
            const node = models.train.scene.getObjectByName(name), offset = -node.position.z * SIZE;
            node.position.set(0, 0, 0); node.scale.setScalar(SIZE); node.rotation.order = 'YXZ';
            engine.add(node); vehicles.push({ node, offset });
        }
        engine.traverse(node => {
            node.renderOrder = world.ORDER.train; node.frustumCulled = false;
            if (node.name.startsWith('wheel')) wheels.push({ node, radius: node.position.y });
            if (node.name.startsWith('rod')) rods.push({ node, y: node.position.y, z: node.position.z });
            if (node.isMesh) { node.material.envMap = environment; node.material.envMapIntensity = 1.05; node.material.transparent = true; }
        });
        const lamp = new THREE.DirectionalLight(0xffe0b8, 3.0), fill = new THREE.DirectionalLight(0xffd9dc, 1.15);
        lamp.position.copy(world.sun).multiplyScalar(30); fill.position.set(-6, 9, 14);
        world.scene.add(lamp, fill, lamp.target, fill.target);
        const funnel = engine.getObjectByName('funnel_top'), smoke = Array.from({ length: 150 }, () => ({ age: 9, life: 1 }));
        const train = { s: parked, v: 0, mode: 'parked', due: false, puff: 0, turned: 0 };
        const rider = bears.find(b => b.spec.rides), seat = vehicles[1].node;

        function drive(dt, now, state) {
            if (train.mode === 'leave') {
                train.v = Math.min(3.6, train.v + dt * 1.25); train.s += train.v * dt;
                if (train.s > gone) { train.mode = 'away'; train.v = 0; train.rest = now + 1.2; }
            } else if (train.mode === 'away') {
                if (train.due && now > train.rest) { train.due = false; train.mode = 'arrive'; train.s = coming; state.sound('arrive', null, 1); }
            } else if (train.mode === 'arrive') {
                const left = parked - train.s;
                train.v = Math.min(3.4, Math.sqrt(Math.max(0, 2 * 1.15 * left)) + 0.03); train.s += train.v * dt;
                if (left < 0.01) { train.mode = 'parked'; train.v = 0; train.s = parked; }
            }
            engine.visible = train.mode !== 'away';
            if (engine.visible) for (const { node, offset } of vehicles) {
                const s = train.s - offset;
                at(s + 0.27 * SIZE, point); at(s - 0.27 * SIZE, other);
                node.position.addVectors(point, other).multiplyScalar(0.5);
                other.subVectors(point, other).normalize();
                node.rotation.set(-Math.asin(other.y), Math.atan2(other.x, other.z), 0);
                node.position.y += Math.sin(now * 23 + offset * 5) * 0.0035 * Math.min(1, train.v);
            }
            const way = (train.s - parked) / SIZE;
            wheels.forEach(w => { w.node.rotation.x = way / w.radius; });
            rods.forEach((r, i) => { const a = way / r.y + (i ? Math.PI / 2 : 0); r.node.position.y = r.y + CRANK * (1 - Math.cos(a)); r.node.position.z = r.z - CRANK * Math.sin(a); });
            // Steam: single puffs at rest, a thick plume under way.
            train.puff -= dt * (engine.visible ? 5.0 + train.v * 9.0 : 0);
            if (train.puff < 0 && engine.visible) {
                train.puff = 1;
                const one = smoke.find(p => p.age > p.life);
                if (one) {
                    funnel.getWorldPosition(point);
                    const go = Math.min(1, train.v / 2);
                    Object.assign(one, { age: 0, life: 5.0 + Math.random() * 1.6, x: point.x, y: point.y, z: point.z, vx: 0.40 + Math.random() * 0.12 - go * 0.25, vy: 0.30 + Math.random() * 0.08 + go * 0.40,
                        size: 0.46 + go * 0.12, grow: 0.42 + Math.random() * 0.16, turn: Math.random() * TAU, spin: (Math.random() - 0.5) * 0.5, cell: Math.floor(Math.random() * 4) });
                }
            }
            world.steam.begin();
            smoke.filter(p => p.age <= p.life).sort((a, b) => b.age - a.age).forEach(p => {
                p.age += dt; const k = p.age / p.life;
                p.x += (p.vx + 0.30 * k) * dt; p.y += p.vy * (1 - k * 0.62) * dt; p.turn += p.spin * dt;
                world.steam.add(p.x, p.y, p.z, p.size + p.grow * p.age * (1 - k * 0.35), p.turn, p.cell, 0.97 * ease(p.age * 6) * (1 - ease((k - 0.55) / 0.45)));
            });
            world.steam.end();
            // The passenger rides on the load of the first wagon.
            rider.holder.visible = engine.visible;
            seat.updateMatrixWorld(true);
            point.set(0, rider.lift || 0.30, 0).applyMatrix4(seat.matrixWorld);
            rider.holder.position.copy(point);
            rider.spec.turn = seat.rotation.y / DEG + 62;
        }

        function update(dt, now, state) {
            bears.forEach(b => { direct(b, dt, now, state); settle(b, dt); });
            drive(dt, now, state);
            bears.forEach((b, i) => {
                apply(b);
                const h = b.holder.position, high = b.now[SLOT.y] + (b.now[SLOT.y] < 0 ? b.low.sit : b.low.stand), off = b.spec.rides || (b.shift && Math.abs(b.shift[0]) > 0.3);
                world.blobs[i].set(h.x, off ? -9 : h.y, h.z, 0.44 * b.spec.size * Math.max(0.2, 1 - Math.max(0, high) * 1.5));
            });
        }

        return {
            root, bears, train, update,
            depart() { if (train.mode === 'parked') { train.mode = 'leave'; train.v = 0.1; return true; } return false; },
            /* The answer comes with the train; when it is still leaving, it turns round first. */
            call() { if (train.mode === 'parked' || train.mode === 'arrive') return false; train.due = true; return true; },
            slip() { const b = bears.find(one => one.spec.name === 'yellow'); if (b.plunge < 0) { b.plunge = 0; b.act = null; return true; } return false; },
            /* For the shadow picture: only skins, in the colour that the light keeps on its way through. */
            cast(on) { bears.forEach(b => { b.skin.material = b.skins[on ? 1 : 0]; for (const node of Object.values(b.face)) node.visible = !on && (node.name === 'nose' || FACES[b.mood].includes(node.name)); }); },
            place: b => world.project(b.holder.position).x,
            engineAt: () => world.project(vehicles[0].node.position).x,
            dispose() {
                [models.bear.scene, models.train.scene, engine].forEach(one => one.traverse(node => {
                    if (node.geometry) node.geometry.dispose();
                    if (node.material && node.material.map) ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap'].forEach(key => { if (node.material[key]) node.material[key].dispose(); });
                    if (node.material) node.material.dispose();
                }));
                bears.forEach(b => b.skin.skeleton.dispose());
                trash.forEach(one => one.dispose());
            }
        };
    }

    window.AuraLollipopFolk = { create, BEARS };
})();
