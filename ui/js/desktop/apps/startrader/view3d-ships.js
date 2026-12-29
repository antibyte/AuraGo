/* StarTrader view3d-ships: pooled livery-tinted ship models with interpolation, banking, plumes, trails, nav lights and dots. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    ST.view3dParts = ST.view3dParts || {};

    const STEP = 1 / 60;
    const SNAP_DIST = 3000;
    const MAX_RANGE = 12000;
    const POOL_MAX = 6;
    const MAX_PLUMES = 160;
    const MAX_DOTS = 128;
    const MAX_LIGHTS = 256;
    const MAX_TRAIL_POINTS = 32;
    const MAX_TRAIL_SHIPS = 40;
    const WRECK_KEY = '*wreck';
    const LIGHT_COLORS = { red: [1, 0.19, 0.19], green: [0.19, 1, 0.38], white: [1, 1, 1], amber: [1, 0.69, 0.25] };

    function T3() { return root.AuraDriftThree || null; }

    const SPRITE_VERT = [
        'attribute vec3 aColor;', 'attribute float aSize;', 'uniform float uDpr;', 'varying vec3 vC;',
        'void main() {', '    vC = aColor;', '    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '    gl_PointSize = aSize * uDpr;', '}'
    ].join('\n');
    const SPRITE_FRAG = [
        'varying vec3 vC;',
        'void main() {', '    float d = length(gl_PointCoord - 0.5) * 2.0;', '    float a = clamp(1.0 - d, 0.0, 1.0);',
        '    a = a * a * (3.0 - 2.0 * a);', '    if (a < 0.01) discard;', '    gl_FragColor = vec4(vC, a);',
        '    #include <tonemapping_fragment>', '    #include <colorspace_fragment>', '}'
    ].join('\n');
    /* A flame is a cone along the engine axis (nozzle at z = 0, tip at z = -1 before the instance scale). Its edges fade out where the
       surface turns away from the eye (no polygon outline) and, the more the eye looks along the axis, the shorter the visible
       cone gets: seen from behind or from the front the nozzle glow carries the picture, never a bar running to the camera. */
    const PLUME_VERT = [
        'uniform float uTime;', 'varying vec3 vC;', 'varying float vT;', 'varying vec3 vN;', 'varying vec3 vP;', 'varying float vA;',
        'void main() {', '    vA = 1.0;', '    vT = clamp(-position.z, 0.0, 1.0);', '    #ifdef USE_INSTANCING_COLOR', '    vC = instanceColor;', '    #else', '    vC = vec3(1.0);', '    #endif',
        '    vec4 p = vec4(position, 1.0);', '    vec3 n = normal;',
        '    #ifdef USE_INSTANCING', '    vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), max(1e-4, length(instanceMatrix[2].xyz)));',
        '    mat4 mv = modelViewMatrix * instanceMatrix;', '    vec3 nozzle = (mv * vec4(0.0, 0.0, 0.0, 1.0)).xyz;',
        '    vec3 flame = normalize(mat3(modelViewMatrix) * (-instanceMatrix[2].xyz / sc.z));',
        '    float along = abs(dot(flame, normalize(-nozzle)));',
        '    p.z *= 1.0 - 0.9 * smoothstep(0.55, 0.96, along);', '    vA = 1.0 - smoothstep(0.52, 0.96, along);',
        '    n = n / (sc * sc);', '    p = instanceMatrix * p;', '    vN = normalize(mat3(modelViewMatrix) * (mat3(instanceMatrix) * n));',
        '    #else', '    vN = normalize(normalMatrix * n);', '    #endif',
        '    vec4 mvp = modelViewMatrix * p;', '    vP = mvp.xyz;', '    gl_Position = projectionMatrix * mvp;', '}'
    ].join('\n');
    const PLUME_FRAG = [
        'varying vec3 vC;', 'varying float vT;', 'varying vec3 vN;', 'varying vec3 vP;', 'varying float vA;',
        'void main() {', '    float face = abs(dot(normalize(vN), normalize(-vP)));', '    float soft = pow(smoothstep(0.0, 0.85, face), 1.5);',
        '    float root = mix(0.25, 1.0, smoothstep(0.0, 0.14, vT));',
        '    float fade = pow(1.0 - vT, 1.5) * soft * root * vA;', '    float core = pow(1.0 - vT, 4.0);',
        '    float shock = pow(0.5 + 0.5 * cos(vT * 30.0), 3.0) * (1.0 - vT);',
        '    vec3 c = vC * (0.66 + (1.0 - vT) * 1.25) + vec3(0.8, 0.88, 1.0) * (core + 0.56 * shock) * soft;',
        '    gl_FragColor = vec4(c * fade, fade);', '    #include <tonemapping_fragment>', '    #include <colorspace_fragment>', '}'
    ].join('\n');
    const TRAIL_VERT = [
        'attribute vec4 aCol;', 'varying vec4 vCol;',
        'void main() {', '    vCol = aCol;', '    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);', '}'
    ].join('\n');
    const TRAIL_FRAG = [
        'varying vec4 vCol;',
        'void main() {', '    gl_FragColor = vec4(vCol.rgb * vCol.a, vCol.a);', '    #include <tonemapping_fragment>', '    #include <colorspace_fragment>', '}'
    ].join('\n');
    const SHIMMER_VERT = [
        'varying vec3 vN;', 'varying vec3 vV;',
        'void main() {', '    vN = normalize(normalMatrix * normal);', '    vec4 mv = modelViewMatrix * vec4(position, 1.0);', '    vV = normalize(-mv.xyz);',
        '    gl_Position = projectionMatrix * mv;', '}'
    ].join('\n');
    const SHIMMER_FRAG = [
        'uniform vec3 uColor;', 'varying vec3 vN;', 'varying vec3 vV;',
        'void main() {', '    float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);', '    float a = 0.25 + 0.5 * f;',
        '    gl_FragColor = vec4(uColor * (0.6 + f), a);', '    #include <tonemapping_fragment>', '    #include <colorspace_fragment>', '}'
    ].join('\n');

    function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
    function smooth(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
    function wrap(a) {
        while (a > Math.PI) a -= Math.PI * 2;
        while (a <= -Math.PI) a += Math.PI * 2;
        return a;
    }
    function hullRadius(id) {
        let h = null;
        try { h = ST.hulls && ST.hulls.get ? ST.hulls.get(id) : null; } catch (_) { h = null; }
        return h && h.radius > 0 ? h.radius : 12;
    }
    /* G7: both views draw the same thing; the helpers live in ship-art.js, the numbers below are the fallback of the decision. */
    const STANCE_FALLBACK = { hostile: '#ff5b45', neutral: '#ffcf6e', friendly: '#64e0a0' };
    function stanceColor(stance) {
        try {
            const c = ST.shipArt && typeof ST.shipArt.stanceColor === 'function' ? ST.shipArt.stanceColor(stance) : null;
            if (typeof c === 'string' && c) return c;
        } catch (_) { /* table below */ }
        return STANCE_FALLBACK[stance] || STANCE_FALLBACK.neutral;
    }
    function damageLimits() {
        const d = ST.shipArt && ST.shipArt.DAMAGE;
        return { smoke: d && d.smoke > 0 ? d.smoke : 0.5, heavy: d && d.heavy > 0 ? d.heavy : 0.25 };
    }
    function wreckSpin(ent, t) {
        try {
            if (ST.shipArt && typeof ST.shipArt.wreckSpin === 'function') {
                const v = ST.shipArt.wreckSpin(ent, t);
                if (Number.isFinite(v)) return v;
            }
        } catch (_) { /* formula below */ }
        return t * 0.12 + ((ent.id * 2.399963) % 6.283185);
    }
    function defaultLivery(id) {
        try { return ST.ships && ST.ships.defaultLivery ? ST.ships.defaultLivery(id) : null; } catch (_) { return null; }
    }

    function create(K) {
        const T = K.T || T3();
        const near = K.near.scene;
        const recs = new Map();
        const pool = {};
        const anims = new Map();
        const pending = [];
        const dirty = new Set();
        let q = K.q;
        let frameNo = 0;
        let flick = 1;
        let flickT = 0;
        let sim = null;
        let disposed = false;
        let drawnList = [];
        const scratchCands = [], scratchTrail = [], scratchDrawn = [];
        const counts = { ships: 0, full: 0, dots: 0, trails: 0 };

        const tmpM = new T.Matrix4();
        const tmpL = new T.Matrix4();
        const tmpV = new T.Vector3();
        const tmpV2 = new T.Vector3();
        const tmpQ = new T.Quaternion();
        const tmpS = new T.Vector3();
        const tmpC = new T.Color();
        const ONE_Q = new T.Quaternion();
        const WHITE = new T.Color(3, 3, 3);

        /* ---- shared draw objects ---- */
        const dprUniform = { value: K.size.dpr || 1 };
        function makePoints(max) {
            const g = new T.BufferGeometry();
            const pos = new T.BufferAttribute(new Float32Array(max * 3), 3);
            const col = new T.BufferAttribute(new Float32Array(max * 3), 3);
            const size = new T.BufferAttribute(new Float32Array(max), 1);
            [pos, col, size].forEach((a) => a.setUsage(T.DynamicDrawUsage));
            g.setAttribute('position', pos);
            g.setAttribute('aColor', col);
            g.setAttribute('aSize', size);
            g.setDrawRange(0, 0);
            const m = new T.ShaderMaterial({
                uniforms: { uDpr: dprUniform }, vertexShader: SPRITE_VERT, fragmentShader: SPRITE_FRAG,
                transparent: true, depthWrite: false, blending: T.AdditiveBlending
            });
            const pts = new T.Points(g, m);
            pts.frustumCulled = false;
            pts.renderOrder = 3;
            near.add(pts);
            K.own(g); K.own(m);
            return { pts, g, pos, col, size, n: 0, max };
        }
        const dots = makePoints(MAX_DOTS);
        const lights = makePoints(MAX_LIGHTS);

        const coneG = new T.ConeGeometry(1, 1, 14, 1, true);
        coneG.translate(0, 0.5, 0);
        coneG.rotateX(-Math.PI / 2);
        const plumeM = new T.ShaderMaterial({
            uniforms: { uTime: { value: 0 } }, vertexShader: PLUME_VERT, fragmentShader: PLUME_FRAG,
            transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide
        });
        const plumes = new T.InstancedMesh(coneG, plumeM, MAX_PLUMES);
        plumes.instanceMatrix.setUsage(T.DynamicDrawUsage);
        plumes.instanceColor = new T.InstancedBufferAttribute(new Float32Array(MAX_PLUMES * 3), 3);
        plumes.instanceColor.setUsage(T.DynamicDrawUsage);
        plumes.count = 0;
        plumes.frustumCulled = false;
        plumes.renderOrder = 2;
        near.add(plumes);
        K.own(coneG); K.own(plumeM);

        const trailCap = MAX_TRAIL_SHIPS * MAX_TRAIL_POINTS;
        const trailG = new T.BufferGeometry();
        /* a ribbon of three vertices per point: the left and right rows are clear, so the edges fade out instead of ending in a hard line */
        const trailPos = new T.BufferAttribute(new Float32Array(trailCap * 3 * 3), 3);
        const trailCol = new T.BufferAttribute(new Float32Array(trailCap * 3 * 4), 4);
        const trailIdx = new T.BufferAttribute(new Uint16Array(trailCap * 12), 1);
        [trailPos, trailCol, trailIdx].forEach((a) => a.setUsage(T.DynamicDrawUsage));
        trailG.setAttribute('position', trailPos);
        trailG.setAttribute('aCol', trailCol);
        trailG.setIndex(trailIdx);
        trailG.setDrawRange(0, 0);
        const trailM = new T.ShaderMaterial({
            vertexShader: TRAIL_VERT, fragmentShader: TRAIL_FRAG, transparent: true, depthWrite: false,
            blending: T.AdditiveBlending, side: T.DoubleSide
        });
        const trails = new T.Mesh(trailG, trailM);
        trails.frustumCulled = false;
        trails.renderOrder = 1;
        near.add(trails);
        K.own(trailG); K.own(trailM);

        const shimmerM = new T.ShaderMaterial({
            uniforms: { uColor: { value: new T.Color('#9fdcff') } }, vertexShader: SHIMMER_VERT, fragmentShader: SHIMMER_FRAG,
            transparent: true, depthWrite: false, blending: T.AdditiveBlending
        });
        K.own(shimmerM);

        const unsub = ST.models && ST.models.onChange ? ST.models.onChange((name) => {
            if (typeof name === 'string' && name.indexOf('ship:') === 0) dirty.add(name.slice(5));
            else if (name === 'derelict') dirty.add(WRECK_KEY);
        }) : null;

        /* ---- instances ---- */
        function liveryFor(ent) { return ent.livery || defaultLivery(ent.hull) || null; }

        function isWreck(ent) { return !!(ent && ent.flags && ent.flags.derelict); }
        /* A wreck (ent.flags.derelict) is the "derelict" prop scaled to the hull's length: no engines, lights or livery. */
        function acquireWreck(ent) {
            const radius = hullRadius(ent.hull);
            /* wrecks are pooled like ships (one list for all hulls): a model that comes back only gets its length again */
            const spare = pool[WRECK_KEY];
            if (spare && spare.length) {
                const w = spare.pop();
                w.scale = radius / (w.unit > 0 ? w.unit : 30);
                w.radius = radius;
                w.model.scale.setScalar(w.scale);
                return w;
            }
            const pi = ST.models && ST.models.propInstance ? ST.models.propInstance('derelict') : null;
            if (!pi || !pi.root) return null;
            const unit = pi.radius > 0 ? pi.radius : 30;
            const s = radius / unit;
            pi.root.scale.setScalar(s);
            const group = new T.Group();
            group.add(pi.root);
            near.add(group);
            return {
                wreck: true, real: pi.real, gen: ST.models.gen(), root: group, pivot: group, model: pi.root, scale: s, unit, radius,
                engines: [], lights: [], glow: null, glowColor: null, setLivery() {}, refresh() {},
                dispose() { pi.dispose(); if (group.parent) group.parent.remove(group); }
            };
        }

        function acquireInst(ent) {
            if (isWreck(ent)) {
                const w = acquireWreck(ent);
                if (w) w.root.visible = true;
                return w;
            }
            const list = pool[ent.hull];
            let inst = list && list.length ? list.pop() : null;
            if (inst) {
                inst.setLivery(liveryFor(ent));
            } else if (ST.models && ST.models.instance) {
                inst = ST.models.instance(ent.hull, liveryFor(ent));
                if (inst) near.add(inst.root);
            }
            if (inst) inst.root.visible = true;
            return inst;
        }
        function setCloakLook(inst, on) {
            inst.model.traverse((o) => {
                if (!o.isMesh) return;
                if (on) { if (!o.userData.stOrig) o.userData.stOrig = o.material; o.material = shimmerM; }
                else if (o.userData.stOrig) { o.material = o.userData.stOrig; o.userData.stOrig = null; }
            });
        }
        function parkInst(rec) {
            const inst = rec.inst;
            if (!inst) return;
            rec.inst = null;
            if (rec.cloakLook) { setCloakLook(inst, false); rec.cloakLook = false; }
            inst.root.visible = false;
            inst.model.scale.setScalar(inst.scale);
            const key = inst.wreck ? WRECK_KEY : rec.hull;
            const list = pool[key] || (pool[key] = []);
            if (list.length < POOL_MAX && !dirty.has(key) && inst.gen === ST.models.gen()) list.push(inst);
            else inst.dispose();
        }
        function applyDirty() {
            if (!dirty.size) return;
            dirty.forEach((hull) => {
                if (hull === WRECK_KEY) {
                    recs.forEach((rec) => { if (rec.inst && rec.inst.wreck) { rec.inst.dispose(); rec.inst = null; } });
                    if (pool[WRECK_KEY]) { pool[WRECK_KEY].forEach((i) => i.dispose()); pool[WRECK_KEY] = []; }
                    return;
                }
                const list = pool[hull];
                if (list) { list.forEach((i) => i.dispose()); pool[hull] = []; }
                recs.forEach((rec) => {
                    if (rec.hull !== hull || !rec.inst) return;
                    if (rec.cloakLook) setCloakLook(rec.inst, false);
                    rec.inst.dispose();
                    rec.inst = null;
                    rec.cloakLook = false;
                });
            });
            dirty.clear();
        }

        function newRec(ent) {
            return {
                id: ent.id, hull: ent.hull, r: hullRadius(ent.hull), inst: null, seen: 0, tick: -9, curH: ent.heading, prevH: ent.heading,
                x: ent.x, y: ent.y, h: ent.heading, om: 0, bank: 0, thr: 0, speed: Math.hypot(ent.vx || 0, ent.vy || 0), dead: false,
                cloakLook: false, trail: new Float32Array(MAX_TRAIL_POINTS * 2), tn: 0, tt: 0, phase: Math.random() * 4,
                smoke: 0, sparks: 0, ion: 0, hidden: false, full: false, dot: false, ex: 0, ey: 0, eThr: 0
            };
        }

        /* ---- events ---- */
        function onEvent(ev) {
            if (!ev || !ev.type) return;
            if (ev.type === 'explode' || ev.type === 'jumpin' || ev.type === 'jumpout') pending.push(ev);
        }
        function runEvents() {
            for (const ev of pending) {
                if (ev.type === 'explode') {
                    const rec = recs.get(ev.id);
                    if (rec) { rec.dead = true; parkInst(rec); }
                    /* unseen ent: nothing to hide, no entry to leak */
                } else {
                    const hullR = recs.has(ev.id) ? recs.get(ev.id).r : (sim && sim.ents ? entRadius(ev.id) : 12);
                    anims.set(ev.id, { kind: ev.type === 'jumpout' ? 'out' : 'in', t: 0 });
                    K.spawn('warp', { x: ev.x, y: ev.y, r: hullR });
                }
            }
            pending.length = 0;
        }
        function entRadius(id) {
            if (sim && sim.ents) for (const e of sim.ents) if (e.id === id) return hullRadius(e.hull);
            return 12;
        }

        /* ---- per-frame ---- */
        function rebuildTrail(rec, ex, ey, cruise) {
            const every = cruise ? 0.1 : 0.05;
            rec.tt += K.dt;
            if (rec.tn === 0 || rec.tt >= every) {
                rec.tt = 0;
                if (rec.tn < Math.min(q.trailPoints, MAX_TRAIL_POINTS)) rec.tn++;
                for (let i = rec.tn - 1; i > 0; i--) { rec.trail[i * 2] = rec.trail[(i - 1) * 2]; rec.trail[i * 2 + 1] = rec.trail[(i - 1) * 2 + 1]; }
            }
            rec.trail[0] = ex; rec.trail[1] = ey;
        }
        function writeTrails(list) {
            let v = 0, ix = 0, ships = 0;
            const ox = K.origin.x, oy = K.origin.y;
            const cam = K.near.camera.position;
            const arr = trailPos.array, car = trailCol.array, idx = trailIdx.array;
            for (const rec of list) {
                const n = Math.min(rec.tn, q.trailPoints, MAX_TRAIL_POINTS);
                if (n < 2 || ships >= MAX_TRAIL_SHIPS || !rec.inst) continue;
                ships++;
                const glow = rec.inst.glowColor || null;
                const cr = glow ? glow.r : 1, cg = glow ? glow.g : 0.7, cb = glow ? glow.b : 0.4;
                let sumRe = 0;
                for (const e of rec.inst.engines) sumRe += e.r;
                const half = 0.45 * sumRe * Math.max(0.35, rec.thr);
                const base = v;
                /* the distance of the head to the eye: the part of the trail that has come close to the camera fades out */
                const hx = rec.trail[0] - ox, hz = -(rec.trail[1] - oy);
                const headD = Math.max(1, Math.hypot(hx - cam.x, cam.y, hz - cam.z));
                for (let i = 0; i < n; i++) {
                    const px = rec.trail[i * 2] - ox, pz = -(rec.trail[i * 2 + 1] - oy);
                    const j0 = Math.max(0, i - 1), j1 = Math.min(n - 1, i + 1);
                    const dx = (rec.trail[j0 * 2] - rec.trail[j1 * 2]), dz = -(rec.trail[j0 * 2 + 1] - rec.trail[j1 * 2 + 1]);
                    tmpV.set(dx, 0, dz);
                    tmpV2.set(px - cam.x, -cam.y, pz - cam.z);
                    const eyeD = tmpV2.length();
                    const axisLen = tmpV.length() * eyeD + 1e-6;
                    tmpV.cross(tmpV2);
                    let l = tmpV.length();
                    /* seen along its axis (the chase camera right behind the ship) a ribbon is a bar running to the camera: it fades out with the
                       angle between the eye ray and the trail, and where it comes close to the camera */
                    const sin = l / axisLen;
                    if (sin < 0.06) { tmpV.set(-dz, 0, dx); l = tmpV.length(); }
                    l = l || 1;
                    const w = half * (1 - i / n * 0.6);
                    tmpV.multiplyScalar(w / l);
                    const fall = 1 - i / (n - 1);
                    /* the visible tail is a few hull lengths long, however fast the ship is: a streak that runs off the screen is a bar */
                    const reach = 1 - smooth(0.8 * rec.r, 2.5 * rec.r, Math.hypot(px - hx, pz - hz));
                    const view = smooth(0.45, 0.95, sin) * smooth(0.7, 0.97, eyeD / headD);
                    const a = fall * fall * 0.6 * view * reach;
                    for (let s = -1; s <= 1; s++) {
                        arr[v * 3] = px + tmpV.x * s; arr[v * 3 + 1] = tmpV.y * s; arr[v * 3 + 2] = pz + tmpV.z * s;
                        car[v * 4] = cr * 0.6; car[v * 4 + 1] = cg * 0.6; car[v * 4 + 2] = cb * 0.6; car[v * 4 + 3] = s === 0 ? a : 0;
                        v++;
                    }
                }
                for (let i = 0; i < n - 1; i++) {
                    const a0 = base + i * 3;
                    idx[ix++] = a0; idx[ix++] = a0 + 1; idx[ix++] = a0 + 3;
                    idx[ix++] = a0 + 1; idx[ix++] = a0 + 4; idx[ix++] = a0 + 3;
                    idx[ix++] = a0 + 1; idx[ix++] = a0 + 2; idx[ix++] = a0 + 4;
                    idx[ix++] = a0 + 2; idx[ix++] = a0 + 5; idx[ix++] = a0 + 4;
                }
            }
            trailG.setDrawRange(0, ix);
            trailPos.needsUpdate = true; trailCol.needsUpdate = true; trailIdx.needsUpdate = true;
            counts.trails = ships;
        }

        function update(frame) {
            if (disposed) return;
            frameNo++;
            sim = frame.sim || null;
            dprUniform.value = K.size.dpr || 1;
            plumeM.uniforms.uTime.value = K.time;
            runEvents();
            applyDirty();
            flickT += K.dt;
            if (flickT >= 1 / 30) { flickT = 0; flick = 1 + (Math.random() - 0.5) * 0.12; }
            const alpha = clamp(frame.alpha || 0, 0, 0.9999);
            const dt = K.dt;
            const ox = K.origin.x, oy = K.origin.y;
            const cam = K.near.camera;
            const focal = 0.5 * Math.max(1, K.size.h) / Math.tan(cam.fov * Math.PI / 360);
            const ents = sim && sim.ents ? sim.ents : [];
            const cands = scratchCands; cands.length = 0;
            for (const ent of ents) {
                let rec = recs.get(ent.id);
                if (!rec) {
                    rec = newRec(ent);
                    recs.set(ent.id, rec);
                    const an = anims.get(ent.id);
                    if (an && an.kind === 'dead') { rec.dead = true; anims.delete(ent.id); }
                }
                rec.seen = frameNo;
                if (rec.hull !== ent.hull) { parkInst(rec); rec.hull = ent.hull; rec.r = hullRadius(ent.hull); }
                const wreck = isWreck(ent);
                if (rec.inst && !!rec.inst.wreck !== wreck) parkInst(rec);
                const vx = ent.vx || 0, vy = ent.vy || 0;
                const dx = ent.x - vx * STEP * (1 - alpha), dy = ent.y - vy * STEP * (1 - alpha);
                if (sim.tick !== rec.tick) {
                    rec.prevH = rec.curH;
                    rec.curH = ent.heading;
                    rec.consecutive = rec.tick === sim.tick - 1;
                    rec.tick = sim.tick;
                }
                let h = ent.heading;
                if (rec.consecutive) h = rec.prevH + wrap(rec.curH - rec.prevH) * alpha;
                const snap = Math.hypot(dx - rec.x, dy - rec.y) > SNAP_DIST;
                if (snap) { rec.om = 0; rec.bank = 0; rec.tn = 0; }
                if (dt > 0 && !snap) {
                    const raw = wrap(h - rec.h) / dt;
                    rec.om += (clamp(raw, -8, 8) - rec.om) * (1 - Math.exp(-dt / 0.2));
                }
                rec.x = dx; rec.y = dy; rec.h = h;
                rec.bank = -clamp(0.5 * rec.om, -0.7, 0.7);
                const sp = Math.hypot(vx, vy);
                /* the burn is the control input, as in the 2D view; a ship whose position a script holds (no thrust input) does not burn */
                let thrRaw = ent.ctl && Number.isFinite(ent.ctl.thrust) ? Math.max(0, ent.ctl.thrust) : 0;
                rec.speed = sp;
                const isPlayer = sim.playerId === ent.id;
                rec.cruise = isPlayer ? !!sim.cruise : !!(ent.flags && ent.flags.cruiseT > 0.5);
                rec.boost = !!(ent.ctl && ent.ctl.boost);
                if (rec.cruise) thrRaw = Math.max(thrRaw, 0.8);
                if (dt > 0) rec.thr += (thrRaw - rec.thr) * (1 - Math.exp(-dt / 0.15));
                rec.disabled = ent.disabled > 0;
                rec.cloaked = !!ent.cloaked;
                rec.isPlayer = isPlayer;
                rec.hp = ent.maxHp > 0 ? ent.hp / ent.maxHp : 1;
                rec.role = ent.role;
                rec.ent = ent;
                if (rec.dead) { rec.hidden = true; if (rec.inst) parkInst(rec); continue; }
                rec.hidden = false;
                const sx = rec.x - ox, sz = -(rec.y - oy);
                tmpV.set(sx - cam.position.x, -cam.position.y, sz - cam.position.z);
                rec.dist = Math.max(1, tmpV.length());
                if (rec.dist > MAX_RANGE && !isPlayer) { rec.hidden = true; if (rec.inst) parkInst(rec); continue; }
                if (rec.cloaked && !isPlayer) { rec.hidden = true; if (rec.inst) parkInst(rec); continue; }
                rec.pxLen = (2 * rec.r * focal) / rec.dist;
                cands.push(rec);
            }
            /* sweep ents that left the sim */
            recs.forEach((rec, id) => {
                if (rec.seen === frameNo) return;
                parkInst(rec);
                recs.delete(id);
                anims.delete(id);
            });
            cands.sort((a, b) => a.dist - b.dist);
            let full = 0, nd = 0, nl = 0, np = 0;
            const trailList = scratchTrail; trailList.length = 0;
            drawnList = scratchDrawn; drawnList.length = 0;
            const fullCap = q.shipsFull;
            for (const rec of cands) {
                const wantFull = rec.isPlayer || (full < fullCap && rec.pxLen >= 6);
                if (wantFull) full++;
                rec.full = wantFull;
                if (!wantFull) {
                    if (rec.inst) parkInst(rec);
                    if (nd < MAX_DOTS) {
                        /* a far ship is a dot in its stance colour, as in the 2D view */
                        const gl = tmpC.set(stanceColor(rec.ent.stance));
                        dots.pos.array[nd * 3] = rec.x - ox; dots.pos.array[nd * 3 + 1] = 0; dots.pos.array[nd * 3 + 2] = -(rec.y - oy);
                        dots.col.array[nd * 3] = gl.r; dots.col.array[nd * 3 + 1] = gl.g; dots.col.array[nd * 3 + 2] = gl.b;
                        dots.size.array[nd] = 3;
                        nd++;
                    }
                    drawnList.push(rec);
                    continue;
                }
                if (!rec.inst) {
                    rec.inst = acquireInst(rec.ent);
                    rec.tn = 0;
                }
                const inst = rec.inst;
                if (!inst) { drawnList.push(rec); continue; }
                const an = anims.get(rec.id);
                let zf = 1;
                if (an && (an.kind === 'in' || an.kind === 'out')) {
                    an.t += dt;
                    const k = clamp(an.t / 0.25, 0, 1);
                    zf = an.kind === 'in' ? k : 1 - k;
                    if (k >= 1) {
                        anims.delete(rec.id);
                        if (an.kind === 'out') { rec.dead = true; parkInst(rec); continue; }
                    }
                }
                inst.model.scale.set(inst.scale, inst.scale, inst.scale * Math.max(0.001, zf));
                const wantCloak = rec.cloaked && rec.isPlayer;
                if (wantCloak !== rec.cloakLook) { setCloakLook(inst, wantCloak); rec.cloakLook = wantCloak; }
                inst.root.position.set(rec.x - ox, 0, -(rec.y - oy));
                if (inst.wreck) {
                    /* the same extra turn around the drawn heading as the 2D view, from the simulation time (G7): the 2D view draws the
                       angle PI/2 - heading - turn (clockwise on the screen), which is the heading + turn here (a yaw about +y turns
                       counter-clockwise seen from above); only a slight rock besides */
                    const spin = wreckSpin(rec.ent, sim && Number.isFinite(sim.t) ? sim.t : K.time);
                    const rock = K.time * 0.12 + rec.phase;
                    inst.root.rotation.set(0.1 * Math.sin(rock * 1.3), rec.h + Math.PI / 2 + spin, 0.12 * Math.sin(rock * 0.9 + 1));
                } else {
                    inst.root.rotation.y = rec.h + Math.PI / 2;
                    inst.pivot.rotation.z = rec.bank;
                }
                inst.root.updateMatrixWorld(true);
                const thr = rec.thr;
                const g = inst.glow;
                if (g) g.emissiveIntensity = rec.disabled ? 0.2 : 1.2 + 2.0 * thr;
                inst.root.visible = true;
                drawnList.push(rec);
                /* engines: plumes + trail centroid */
                let cx = 0, cz = 0, ne = 0;
                const glow = inst.glowColor || tmpC.set('#ffb060');
                for (const eng of inst.engines) {
                    tmpL.compose(eng.pos, ONE_Q, tmpS.set(1, 1, 1));
                    tmpM.multiplyMatrices(inst.pivot.matrixWorld, tmpL);
                    tmpV.setFromMatrixPosition(tmpM);
                    cx += tmpV.x; cz += tmpV.z; ne++;
                    if (rec.disabled || np >= MAX_PLUMES) continue;
                    const re = eng.r;
                    /* the 2D rule of view2d-ships drawGlows: glow = nozzle radius x 3 x (0.6 + 0.8 x thrust + boost), flame length =
                       glow x (0.6 + 2.2 x burn) (x 1.8 in cruise), flame width = 0.6 x glow; rec.thr is ctl.thrust (at least 0.8 in cruise) */
                    const size = 3 * re * (0.6 + 0.8 * thr + (rec.boost ? 0.4 : 0));
                    const burn = Math.max(thr, rec.boost ? 0.9 : 0);
                    /* a soft round glow at the nozzle: seen from behind the cone alone shows as a hard polygon */
                    if (nl < MAX_LIGHTS) {
                        const gs = clamp(size * focal / rec.dist, 3, 110);
                        const gb = (0.75 + 0.92 * thr) * (rec.cruise || rec.boost ? 1.45 : 1) * flick;
                        lights.pos.array[nl * 3] = tmpV.x; lights.pos.array[nl * 3 + 1] = tmpV.y; lights.pos.array[nl * 3 + 2] = tmpV.z;
                        lights.col.array[nl * 3] = glow.r * gb; lights.col.array[nl * 3 + 1] = glow.g * gb; lights.col.array[nl * 3 + 2] = glow.b * gb;
                        lights.size.array[nl] = gs;
                        nl++;
                    }
                    if (burn <= 0.05) continue;
                    const len = 0.5 * size * (0.6 + 2.2 * burn) * (rec.cruise ? 1.8 : 1) * flick * zf;
                    const wid = 0.3 * size * flick;
                    tmpL.compose(eng.pos, ONE_Q, tmpS.set(wid, wid, len));
                    tmpM.multiplyMatrices(inst.pivot.matrixWorld, tmpL);
                    plumes.setMatrixAt(np, tmpM);
                    const bright = (0.3 + 1.0 * thr) * (rec.cruise || rec.boost ? 1.4 : 1);
                    tmpC.copy(glow).multiplyScalar(bright);
                    if (rec.boost) tmpC.lerp(WHITE, 0.4);
                    plumes.setColorAt(np, tmpC);
                    np++;
                }
                if (ne && q.trailPoints > 0 && !rec.disabled) {
                    rebuildTrail(rec, cx / ne + ox, -(cz / ne) + oy, rec.cruise);
                    trailList.push(rec);
                } else rec.tn = 0;
                /* nav lights */
                if (!rec.disabled) {
                    for (const lt of inst.lights) {
                        if (nl >= MAX_LIGHTS) break;
                        let on = true;
                        if (lt.color === 'white') on = ((K.time + rec.phase) % 1.0) < 0.08;
                        else if (lt.color === 'amber') on = ((K.time + rec.phase) % 2.0) < 0.5;
                        if (!on) continue;
                        tmpL.compose(lt.pos, ONE_Q, tmpS.set(1, 1, 1));
                        tmpM.multiplyMatrices(inst.pivot.matrixWorld, tmpL);
                        tmpV.setFromMatrixPosition(tmpM);
                        const c = LIGHT_COLORS[lt.color] || LIGHT_COLORS.white;
                        lights.pos.array[nl * 3] = tmpV.x; lights.pos.array[nl * 3 + 1] = tmpV.y; lights.pos.array[nl * 3 + 2] = tmpV.z;
                        lights.col.array[nl * 3] = c[0] * 2.4; lights.col.array[nl * 3 + 1] = c[1] * 2.4; lights.col.array[nl * 3 + 2] = c[2] * 2.4;
                        lights.size.array[nl] = Math.max(1.5, Math.min(9, 0.04 * rec.pxLen));
                        nl++;
                    }
                }
                /* damage smoke and sparks */
                if (dt > 0 && rec.dist < 6000 && !inst.wreck) damageFx(rec, dt);
            }
            plumes.count = np;
            plumes.instanceMatrix.needsUpdate = true;
            if (plumes.instanceColor) plumes.instanceColor.needsUpdate = true;
            dots.g.setDrawRange(0, nd);
            lights.g.setDrawRange(0, nl);
            [dots, lights].forEach((p) => { p.pos.needsUpdate = true; p.col.needsUpdate = true; p.size.needsUpdate = true; });
            writeTrails(trailList);
            counts.ships = recs.size; counts.full = full; counts.dots = nd;
        }

        function spot(rec) {
            const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * 0.4 * rec.r;
            return { x: rec.x + Math.cos(a) * d, y: rec.y + Math.sin(a) * d, r: rec.r };
        }
        function damageFx(rec, dt) {
            const frac = rec.hp;
            let smoke = 0, sparks = 0, ion = 0;
            const lim = damageLimits();
            if (rec.disabled) { sparks = 8; ion = 6; }
            else if (frac < lim.heavy) { smoke = 14; sparks = 4; }
            else if (frac < lim.smoke) smoke = 6;
            if (!smoke && !sparks && !ion) return;
            rec.smoke += smoke * dt; rec.sparks += sparks * dt; rec.ion += ion * dt;
            while (rec.smoke >= 1) { rec.smoke -= 1; K.spawn('smoke', spot(rec)); }
            while (rec.sparks >= 1) { rec.sparks -= 1; K.spawn('sparks', spot(rec)); }
            while (rec.ion >= 1) { rec.ion -= 1; const p = spot(rec); p.color = '#7fd0ff'; K.spawn('sparks', p); }
        }

        function entPos(id) {
            const rec = recs.get(id);
            if (!rec || rec.dead) return null;
            return { x: rec.x, y: rec.y, heading: rec.h, r: rec.r, bank: rec.bank, thr: rec.thr };
        }
        function listDrawn() {
            return drawnList.filter((rec) => !rec.hidden).map((rec) => ({ id: rec.id, x: rec.x, y: rec.y, r: rec.r, role: rec.role }));
        }

        function setSystem() {
            recs.forEach((rec) => parkInst(rec));
            recs.clear();
            anims.clear();
            pending.length = 0;
            drawnList = [];
            plumes.count = 0;
            dots.g.setDrawRange(0, 0);
            lights.g.setDrawRange(0, 0);
            trailG.setDrawRange(0, 0);
            sim = null;
        }
        function setTier(next) { q = next; if (q.trailPoints <= 0) trailG.setDrawRange(0, 0); }
        function restore() {
            [dots, lights].forEach((p) => { p.pos.needsUpdate = true; p.col.needsUpdate = true; p.size.needsUpdate = true; });
            plumes.instanceMatrix.needsUpdate = true;
            if (plumes.instanceColor) plumes.instanceColor.needsUpdate = true;
            trailPos.needsUpdate = true; trailCol.needsUpdate = true; trailIdx.needsUpdate = true;
        }
        function stats() {
            let pooled = 0;
            for (const k of Object.keys(pool)) pooled += pool[k].length;
            let stand = 0;
            recs.forEach((rec) => { if (rec.inst && !rec.inst.real) stand++; });
            return { ships: counts.ships, full: counts.full, dots: counts.dots, pooled, standIns: stand, trails: counts.trails };
        }
        function dispose() {
            if (disposed) return;
            disposed = true;
            if (unsub) unsub();
            recs.forEach((rec) => {
                if (rec.inst) {
                    if (rec.cloakLook) setCloakLook(rec.inst, false);
                    rec.inst.dispose();
                    rec.inst = null;
                }
            });
            recs.clear();
            for (const k of Object.keys(pool)) { pool[k].forEach((i) => i.dispose()); pool[k] = []; }
            [dots.pts, lights.pts, plumes, trails].forEach((o) => { if (o.parent) o.parent.remove(o); });
            plumes.dispose();
        }

        return { setSystem, update, onEvent, setTier, restore, dispose, stats, entPos, list: listDrawn };
    }

    ST.view3dParts.ships = { create };
})(typeof window !== 'undefined' ? window : globalThis);
