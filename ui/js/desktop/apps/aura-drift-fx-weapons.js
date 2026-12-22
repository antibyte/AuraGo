/* Aura Drift - weapon and hazard looks that need more than particles: frost on the road and ice shards,
 * the iridescent oil slick, the disco light cones, real popcorn, and the hot rim of an overdriven car.
 * AD.createWeaponFx(T, root, U) is owned by aura-drift-fx.js; AD.carRim is called by the actors.
 * Fixed pools, nothing is allocated per frame. Presentation only: it reads the race, never writes it. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    AD.weaponFxReady = true;
    const TAU = Math.PI * 2;
    const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
    const rnd = Math.random;
    const END = ['#include <tonemapping_fragment>', '#include <colorspace_fragment>', '}'];
    const glsl = lines => lines.concat(END).join('\n');
    const NOISE = [
        'float h21(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 17431.7); }',
        'float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
        '  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + 1.0), f.x), f.y); }'
    ].join('\n');

    /* ---- ground decals (frost, oil) ------------------------------------------ */
    const DECAL_VS = [
        'varying vec2 vP; varying vec3 vW;',
        'void main() {',
        '  vP = position.xz; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;',
        '  gl_Position = projectionMatrix * viewMatrix * w;',
        '}'
    ].join('\n');
    const FROST_FS = glsl([
        'uniform vec3 uSunDir; uniform vec3 uSunCol; uniform vec3 uAmb; uniform float uFade; uniform float uGrow; uniform float uSeed;',
        'varying vec2 vP; varying vec3 vW;', NOISE,
        'void main() {',
        '  float d = length(vP); float an = atan(vP.y, vP.x);',
        '  float n = vn(vP * 4.0 + uSeed) * 0.6 + vn(vP * 11.0 - uSeed) * 0.4;',
        /* Dendrites: sharp fingers of uneven length make the edge feathery instead of round. */
        '  float finger = pow(abs(sin(an * 17.0 + vn(vec2(an * 6.0, uSeed)) * 7.0)), 6.0) * vn(vec2(an * 9.0, uSeed + 3.0));',
        '  float edge = (0.66 + (n - 0.5) * 0.34 + finger * 0.34) * uGrow;',
        '  float m = smoothstep(edge, edge - 0.14, d);',
        '  if (m < 0.01) discard;',
        /* Crystal cells: F2 - F1 draws the grain boundaries, each grain gets its own tilt. */
        '  vec2 q = vW.xz * 1.5; vec2 i = floor(q), f = fract(q); float f1 = 8.0, f2 = 8.0, id = 0.0;',
        '  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {',
        '    vec2 g = vec2(float(x), float(y)); vec2 o = vec2(h21(i + g), h21(i + g + 17.0)); float dd = length(g + o - f);',
        '    if (dd < f1) { f2 = f1; f1 = dd; id = h21(i + g + 5.0); } else if (dd < f2) f2 = dd;',
        '  }',
        '  float line = 1.0 - smoothstep(0.02, 0.11, f2 - f1);',
        '  vec3 nr = normalize(vec3((id - 0.5) * 0.7, 1.0, (h21(vec2(id, 3.0)) - 0.5) * 0.7));',
        '  vec3 V = normalize(cameraPosition - vW);',
        '  float spec = pow(max(dot(reflect(-V, nr), normalize(uSunDir)), 0.0), 26.0) + pow(max(dot(reflect(-V, nr), normalize(vec3(-0.4, 0.5, 0.6))), 0.0), 40.0);',
        '  float rim = smoothstep(edge - 0.34, edge - 0.04, d);',
        '  float fres = pow(1.0 - clamp(V.y, 0.0, 1.0), 3.0);',
        '  vec3 col = mix(vec3(0.07, 0.2, 0.36), vec3(0.5, 0.74, 0.9), clamp(rim * 0.8 + id * 0.35 + fres * 0.5, 0.0, 1.0));',
        '  col = mix(col, vec3(0.85, 0.96, 1.0), line * 0.65);',
        '  col = col * (uAmb * 0.9 + uSunCol * 0.45 + 0.25) + vec3(0.8, 0.93, 1.0) * spec * 1.6;',
        '  float a = m * (0.3 + 0.28 * line + 0.3 * rim + id * 0.12 + fres * 0.2 + spec);',
        '  gl_FragColor = vec4(col, clamp(a, 0.0, 0.92) * uFade);'
    ]);
    const OIL_FS = glsl([
        'uniform vec3 uSunDir; uniform vec3 uSunCol; uniform vec3 uAmb; uniform vec3 uFog; uniform float uFade; uniform float uGrow; uniform float uSeed; uniform float uTime;',
        'varying vec2 vP; varying vec3 vW;', NOISE,
        'void main() {',
        /* Irregular soft outline from two octaves of lobes, plus small satellite drops flung off around it. */
        '  float d = length(vP); float an = atan(vP.y, vP.x); vec2 ring = vec2(cos(an), sin(an));',
        '  float edge = (0.6 + (vn(ring * 1.7 + uSeed) - 0.5) * 0.5 + (vn(ring * 4.5 - uSeed) - 0.5) * 0.24 + (vn(ring * 11.0) - 0.5) * 0.07) * uGrow;',
        '  float m = smoothstep(edge + 0.025, edge - 0.04, d); float inner = clamp((edge - d) / max(edge, 0.01), 0.0, 1.0);',
        '  for (int k = 0; k < 9; k++) {',
        '    float fk = float(k) + uSeed; float a = h21(vec2(fk, 1.0)) * 6.2832; float rr = (0.72 + 0.22 * h21(vec2(fk, 2.0))) * uGrow;',
        '    float size = 0.035 + 0.07 * h21(vec2(fk, 3.0)) * h21(vec2(fk, 4.0));',
        '    float dot1 = smoothstep(size, size * 0.6, length(vP - vec2(cos(a), sin(a)) * rr));',
        '    if (dot1 > m) { m = dot1; inner = 0.12; }',
        '  }',
        '  if (m < 0.01) discard;',
        '  vec3 V = normalize(cameraPosition - vW); float graze = pow(1.0 - clamp(V.y, 0.0, 1.0), 3.0);',
        '  vec2 w = vW.xz * 0.55; w += vec2(vn(w + uTime * 0.05), vn(w - uTime * 0.04 + 9.0)) * 1.6;',
        '  vec3 nr = normalize(vec3((vn(w * 1.6) - 0.5) * 0.09, 1.0, (vn(w * 1.6 + 5.0) - 0.5) * 0.09));',
        '  vec3 R = reflect(-V, nr);',
        /* A clear coat: black underneath, the sky mirrored on top by Fresnel. */
        '  float F = 0.04 + 0.96 * pow(1.0 - clamp(dot(nr, V), 0.0, 1.0), 4.0);',
        '  vec3 sky = mix(uFog, uAmb * 1.4, clamp(R.y * 1.5, 0.0, 1.0)) * (0.75 + 0.5 * vn(R.xz * 4.0 + 2.0));',
        '  vec3 col = vec3(0.0025, 0.003, 0.004) + sky * F * (0.55 + 0.45 * smoothstep(0.45, 0.75, vn(R.xz * 2.6 + vec2(R.y * 3.0, 7.0))));',
        /* Thin film only where the film runs out at the rim, and faintly where it is seen at a grazing angle. */
        '  float thick = vn(w * 1.2) * 0.7 + inner * 4.0 + graze;',
        '  vec3 film = mix(vec3(0.5), 0.5 + 0.5 * cos(6.2832 * (thick + vec3(0.0, 0.33, 0.67))), 0.75);',
        '  float band = smoothstep(0.3, 0.04, inner) * smoothstep(0.0, 0.03, inner) * (0.3 + 0.7 * smoothstep(0.35, 0.75, vn(w * 1.1 + 3.0)));',
        '  col += film * (band * 0.16 + graze * 0.07 * smoothstep(0.4, 0.8, vn(w * 0.8))) * (uAmb * 0.7 + uSunCol * 0.4 + 0.2);',
        '  float spec = pow(max(dot(R, normalize(uSunDir)), 0.0), 220.0) * 2.2 + pow(max(dot(R, normalize(vec3(0.3, 0.45, -0.7))), 0.0), 120.0) * 0.8;',
        '  col += uSunCol * spec;',
        '  gl_FragColor = vec4(col, m * uFade * 0.95);'
    ]);

    /* ---- ice shards ------------------------------------------------------------ */
    const ICE_VS = [
        'attribute vec3 aBary; attribute vec2 iFx;',
        'varying vec3 vW; varying vec3 vO; varying vec3 vB; varying vec2 vFx;',
        'void main() {',
        '  vO = position; vB = aBary; vFx = iFx;',
        '  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = w.xyz;',
        '  gl_Position = projectionMatrix * viewMatrix * w;',
        '}'
    ].join('\n');
    const ICE_FS = glsl([
        'uniform vec3 uSunDir; uniform vec3 uSunCol; uniform vec3 uAmb;',
        'varying vec3 vW; varying vec3 vO; varying vec3 vB; varying vec2 vFx;', NOISE,
        'void main() {',
        '  vec3 N = normalize(cross(dFdx(vW), dFdy(vW))); vec3 V = normalize(cameraPosition - vW);',
        '  float ndv = min(abs(dot(N, V)), 1.0); float fres = pow(1.0 - ndv, 1.8);',
        '  vec3 R = reflect(-V, N);',
        '  float spec = pow(max(dot(R, normalize(uSunDir)), 0.0), 34.0) + pow(max(dot(R, normalize(vec3(-0.5, 0.55, 0.45))), 0.0), 50.0);',
        /* Refraction look: the view through the facet picks up a shifted noise, so the core is uneven and deep. */
        '  float depth = vn(vec2(vO.x * 9.0 + N.x * 2.0, vO.y * 4.0 + N.y * 2.0 + vFx.x));',
        '  float crack = 1.0 - smoothstep(0.0, 0.035, abs(vn(vec2(vO.x * 13.0 + vO.z * 7.0 + vFx.x, vO.y * 6.0)) - 0.5));',
        '  float edge = 1.0 - smoothstep(0.0, 0.055, min(vB.x, min(vB.y, vB.z)));',
        '  vec3 col = mix(vec3(0.012, 0.085, 0.24), vec3(0.22, 0.55, 0.82), depth * 0.7 + vO.y * 0.35);',
        '  col = mix(col, vec3(0.75, 0.93, 1.0), fres * 0.85);',
        '  col = col * (uAmb * 0.8 + uSunCol * (0.2 + 0.4 * max(dot(N, normalize(uSunDir)), 0.0)) + 0.35);',
        '  col += vec3(0.7, 0.9, 1.0) * (crack * 0.22 + edge * 0.55) + vec3(1.6, 1.75, 1.9) * spec;',
        '  float a = clamp(0.52 + fres * 0.4 + edge * 0.35 + spec, 0.0, 0.97);',
        '  gl_FragColor = vec4(col, a * vFx.y);'
    ]);

    /* ---- disco cones and their spots on the road ------------------------------- */
    const CONE_VS = [
        'attribute vec4 iCol;',
        'varying vec4 vCol; varying vec3 vW; varying vec3 vN; varying float vT; varying float vD;',
        'void main() {',
        '  vT = -position.y; vCol = iCol;',
        '  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = w.xyz;',
        '  vec3 apex = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;',
        '  vec3 dir = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * vec3(0.0, -1.0, 0.0));',
        '  vec3 rad = w.xyz - apex - dir * dot(w.xyz - apex, dir);',
        '  vN = rad / max(length(rad), 0.0001);',
        '  vec4 mv = viewMatrix * w; vD = -mv.z; gl_Position = projectionMatrix * mv;',
        '}'
    ].join('\n');
    const CONE_FS = glsl([
        'varying vec4 vCol; varying vec3 vW; varying vec3 vN; varying float vT; varying float vD;',
        'void main() {',
        /* The silhouette fades with the grazing angle, both ends fade out: no edge of the mesh is ever visible. */
        '  float facing = abs(dot(normalize(vN), normalize(cameraPosition - vW)));',
        '  float a = pow(facing, 2.6) * smoothstep(0.0, 0.1, vT) * (1.0 - smoothstep(0.35, 0.96, vT)) * (1.0 - 0.45 * vT);',
        '  a *= smoothstep(3.0, 16.0, vD) * smoothstep(0.05, 1.6, vW.y - cameraPosition.y + 5.0);',
        '  gl_FragColor = vec4(vCol.rgb * (1.0 + 0.8 * (1.0 - vT)), a * vCol.a);'
    ]);
    const SPOT_FS = glsl([
        'varying vec2 vP; varying vec4 vCol;',
        'void main() {',
        '  float d = length(vP); float a = exp(-d * d * 4.5) * (1.0 - smoothstep(0.7, 1.0, d));',
        '  gl_FragColor = vec4(vCol.rgb, a * vCol.a);'
    ]);
    const SPOT_VS = [
        'attribute vec4 iCol; varying vec2 vP; varying vec4 vCol;',
        'void main() { vP = position.xz; vCol = iCol; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0); }'
    ].join('\n');

    /* A lumpy low-poly kernel: four balls, warm white with butter-yellow caps. */
    function kernelGeo(T) {
        const pos = [], nrm = [], col = [];
        const lumps = [[0, 0, 0, 0.55, 1, 0.93, 0.72], [0.42, 0.18, 0.08, 0.4, 1, 0.97, 0.85], [-0.3, 0.3, -0.18, 0.42, 1, 0.8, 0.26], [-0.08, -0.12, 0.4, 0.36, 1, 0.95, 0.8], [0.1, 0.42, 0.1, 0.3, 1, 0.74, 0.18]];
        for (const l of lumps) {
            const g = new T.IcosahedronGeometry(l[3], 0), p = g.attributes.position, n = g.attributes.normal;
            for (let i = 0; i < p.count; i++) { pos.push(p.getX(i) + l[0], p.getY(i) + l[1], p.getZ(i) + l[2]); nrm.push(n.getX(i), n.getY(i), n.getZ(i)); col.push(l[4], l[5], l[6]); }
            g.dispose();
        }
        const out = new T.BufferGeometry();
        out.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
        out.setAttribute('normal', new T.Float32BufferAttribute(nrm, 3));
        out.setAttribute('color', new T.Float32BufferAttribute(col, 3));
        return out;
    }
    /* A leaning, irregular crystal: two uneven rings and an off-centre tip, with barycentrics for bright edges. */
    function shardGeo(T) {
        const ring = (y, r, seed) => [0, 1, 2, 3, 4].map(k => { const a = k / 5 * TAU + seed, rr = r * (0.7 + ((k * 37 + seed * 10) % 5) / 8); return [Math.cos(a) * rr, y + ((k % 2) ? 0.05 : -0.03), Math.sin(a) * rr]; });
        const low = ring(0, 0.17, 0), mid = ring(0.56, 0.2, 0.4), tip = [0.06, 1, -0.04], pos = [], bary = [];
        const tri = (a, b, c) => { pos.push(...a, ...b, ...c); bary.push(1, 0, 0, 0, 1, 0, 0, 0, 1); };
        for (let k = 0; k < 5; k++) { const n = (k + 1) % 5; tri(low[k], mid[k], low[n]); tri(low[n], mid[k], mid[n]); tri(mid[k], tip, mid[n]); }
        const out = new T.BufferGeometry();
        out.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
        out.setAttribute('aBary', new T.Float32BufferAttribute(bary, 3));
        return out;
    }

    AD.createWeaponFx = function (T, root, U, IMP) {
        const owned = [], keep = o => { owned.push(o); return o; };
        const obj = new T.Object3D(), up = new T.Vector3(0, -1, 0), dir = new T.Vector3(), colour = new T.Color();
        const lit = { uSunDir: U.uSunDir, uSunCol: U.uSunCol, uAmb: U.uAmb, uFog: U.uFog };
        const inst = (geo, mat, count, name) => {
            const m = new T.InstancedMesh(geo, mat, count);
            m.frustumCulled = false; m.name = name; m.count = 0; m.visible = false;
            obj.position.set(0, -999, 0); obj.scale.setScalar(0); obj.updateMatrix();
            for (let i = 0; i < count; i++) m.setMatrixAt(i, obj.matrix);
            root.add(m); return m;
        };
        /* decals: a handful of each, one material per slot so each keeps its own fade */
        const plane = keep(new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2));
        const decals = (fs, order) => {
            const list = [];
            for (let i = 0; i < 6; i++) {
                const mat = keep(new T.ShaderMaterial({ uniforms: Object.assign({ uFade: { value: 1 }, uGrow: { value: 1 }, uSeed: { value: i * 2.7 }, uTime: U.uTime }, lit),
                    vertexShader: DECAL_VS, fragmentShader: fs, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
                const mesh = new T.Mesh(plane, mat);
                mesh.visible = false; mesh.renderOrder = order; mesh.rotation.order = 'YZX'; root.add(mesh);
                list.push(mesh);
            }
            return list;
        };
        const frost = decals(FROST_FS, 1), oil = decals(OIL_FS, 1);

        /* ice: slots 0..BURST-1 are thrown by impacts, the rest stand on the frozen patches */
        const BURST = 72, STAND = 48, ICE = BURST + STAND, iceGeo = keep(shardGeo(T));
        const iceFx = new T.InstancedBufferAttribute(new Float32Array(ICE * 2), 2);
        iceGeo.setAttribute('iFx', iceFx);
        const iceMat = keep(new T.ShaderMaterial({ uniforms: lit, vertexShader: ICE_VS, fragmentShader: ICE_FS, transparent: true, depthWrite: true }));
        const iceMesh = inst(iceGeo, iceMat, ICE, 'fx-ice');
        const shards = [];
        for (let i = 0; i < BURST; i++) shards.push({ on: false, fly: false, age: 0, life: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, floor: 0, h: 1, w: 1, rx: 0, ry: 0, rz: 0 });
        let shardCur = 0, burstLive = 0;
        function shard(x, y, z, h, w, rx, ry, rz, life, delay) {
            const s = shards[shardCur]; shardCur = (shardCur + 1) % BURST;
            s.on = true; s.fly = false; s.age = -delay; s.life = life; s.x = x; s.y = y; s.z = z; s.h = h; s.w = w; s.rx = rx; s.ry = ry; s.rz = rz;
            return s;
        }
        /* A crown of standing crystals of very different sizes plus splinters that fly and bounce. */
        function burst(x, y, z, r, n, life) {
            for (let k = 0; k < n; k++) {
                const an = rnd() * TAU, big = k < 5, d = big ? rnd() * r * 0.2 : r * (0.25 + 0.75 * rnd()), lean = 0.2 + 0.75 * (d / r);
                const h = big ? 1.7 + rnd() * 1.3 : 0.35 + rnd() * rnd() * 1.5;
                shard(x + Math.cos(an) * d, y - 0.08, z + Math.sin(an) * d, h, h * (0.55 + rnd() * 0.4) + 0.2, Math.sin(an) * lean, rnd() * TAU, -Math.cos(an) * lean, life * (0.7 + rnd() * 0.5), (d / r) * 0.09);
            }
            for (let k = 0; k < (n >> 1); k++) {
                const an = rnd() * TAU, sp = 3 + rnd() * 10, h = 0.18 + rnd() * 0.3;
                const s = shard(x, y + 0.5, z, h, h * 0.8, rnd() * 3, rnd() * 3, rnd() * 3, 0.9 + rnd() * 0.6, 0);
                s.fly = true; s.vx = Math.cos(an) * sp; s.vy = 4 + rnd() * 7; s.vz = Math.sin(an) * sp; s.floor = y;
            }
        }
        function setIce(i, x, y, z, rx, ry, rz, w, h, seed, alpha) {
            obj.position.set(x, y, z); obj.rotation.set(rx, ry, rz); obj.scale.set(w, h, w); obj.updateMatrix();
            iceMesh.setMatrixAt(i, obj.matrix); iceFx.setXY(i, seed, alpha);
        }
        function stepBurst(dt) {
            burstLive = 0;
            for (let i = 0; i < BURST; i++) {
                const s = shards[i];
                if (!s.on) { setIce(i, 0, -999, 0, 0, 0, 0, 0, 0, 0, 0); continue; }
                s.age += dt;
                if (s.age >= s.life) s.on = false; else burstLive++;
                if (s.fly) {
                    s.vy -= 20 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
                    if (s.y < s.floor + 0.08 && s.vy < 0) { s.y = s.floor + 0.08; s.vy *= -0.35; s.vx *= 0.6; s.vz *= 0.6; }
                    s.rx += dt * 9; s.rz += dt * 7;
                }
                const grow = clamp(s.age / 0.12, 0, 1), pop = grow < 1 ? grow * (2 - grow) * 1.15 : 1, sink = clamp((s.age / s.life - 0.7) / 0.3, 0, 1);
                setIce(i, s.x, s.y - (s.fly ? 0 : sink * s.h * 0.4), s.z, s.rx, s.ry, s.rz, s.w * pop, s.on ? s.h * pop * (1 - sink * 0.4) : 0, i * 1.37, 1 - sink);
            }
        }

        /* popcorn */
        const CORN = 90, cornGeo = keep(kernelGeo(T));
        const cornMat = keep(new T.MeshLambertMaterial({ vertexColors: true, emissive: 0x5a4a28 }));
        const cornMesh = inst(cornGeo, cornMat, CORN, 'fx-popcorn');
        const corn = [];
        for (let i = 0; i < CORN; i++) corn.push({ on: false, age: 0, life: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, floor: 0, s: 0.3, rx: 0, ry: 0, spin: 0 });
        let cornCur = 0, cornLive = 0;
        function popcorn(x, y, z, floor, n) {
            for (let k = 0; k < n; k++) {
                const c = corn[cornCur]; cornCur = (cornCur + 1) % CORN;
                const an = rnd() * TAU, sp = 1.5 + rnd() * 6.5;
                c.on = true; c.age = 0; c.life = 1.1 + rnd() * 0.8; c.x = x; c.y = y; c.z = z; c.floor = floor;
                c.vx = Math.cos(an) * sp; c.vy = 3.5 + rnd() * 7; c.vz = Math.sin(an) * sp;
                c.s = 0.2 + rnd() * 0.17; c.rx = rnd() * TAU; c.ry = rnd() * TAU; c.spin = (rnd() - 0.5) * 16;
            }
        }
        function stepCorn(dt) {
            const was = cornLive;
            cornLive = 0;
            for (let i = 0; i < CORN; i++) {
                const c = corn[i];
                if (c.on) {
                    c.age += dt;
                    if (c.age >= c.life) c.on = false;
                    else {
                        cornLive++;
                        c.vy -= 19 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
                        if (c.y < c.floor + c.s * 0.6 && c.vy < 0) { c.y = c.floor + c.s * 0.6; c.vy *= -0.5; c.vx *= 0.7; c.vz *= 0.7; c.spin *= 0.6; }
                        c.rx += c.spin * dt; c.ry += c.spin * 0.6 * dt;
                    }
                }
                if (c.on) { obj.position.set(c.x, c.y, c.z); obj.rotation.set(c.rx, c.ry, 0); obj.scale.setScalar(c.s * clamp((c.life - c.age) / 0.25, 0, 1)); }
                else { obj.position.set(0, -999, 0); obj.scale.setScalar(0); }
                obj.updateMatrix(); cornMesh.setMatrixAt(i, obj.matrix);
            }
            cornMesh.count = cornLive || was ? CORN : 0; cornMesh.visible = cornMesh.count > 0;
            if (cornMesh.visible) cornMesh.instanceMatrix.needsUpdate = true;
        }

        /* disco */
        const ballTone = [];
        const BEAMS = 8, MAXD = 2, coneGeo = keep(new T.CylinderGeometry(0.07, 1, 1, 28, 10, true).translate(0, -0.5, 0));
        const spotGeo = keep(plane.clone());
        const coneCol = new T.InstancedBufferAttribute(new Float32Array(BEAMS * MAXD * 4), 4), spotCol = new T.InstancedBufferAttribute(new Float32Array(BEAMS * MAXD * 4), 4);
        coneGeo.setAttribute('iCol', coneCol); spotGeo.setAttribute('iCol', spotCol);
        const add = o => Object.assign({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide }, o);
        const coneMesh = inst(coneGeo, keep(new T.ShaderMaterial(add({ vertexShader: CONE_VS, fragmentShader: CONE_FS }))), BEAMS * MAXD, 'fx-disco-cones');
        const spotMesh = inst(spotGeo, keep(new T.ShaderMaterial(add({ vertexShader: SPOT_VS, fragmentShader: SPOT_FS, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }))), BEAMS * MAXD, 'fx-disco-spots');
        let beamsPer = BEAMS;
        /* The mirror ball: 24 x 14 silver facets, each tipped a little differently, so single ones flash as it turns.
           The metal takes the scene environment; all colour comes from three coloured lamps that wander. */
        const ballGeo = keep(new T.SphereGeometry(1, 24, 14).toNonIndexed());
        {
            const p = ballGeo.attributes.position, n = ballGeo.attributes.normal, mid = new T.Vector3(), v = new T.Vector3();
            for (let i = 0, f = 0; i < p.count;) {
                /* The pole rows are single triangles, every other facet is a quad of two. */
                const row = f < 24 || f >= 24 * 13, size = row ? 3 : 6;
                mid.set(0, 0, 0);
                for (let k = 0; k < size; k++) mid.add(v.fromBufferAttribute(p, i + k));
                mid.normalize();
                mid.x += (rnd() - 0.5) * 0.3; mid.y += (rnd() - 0.5) * 0.3; mid.z += (rnd() - 0.5) * 0.3; mid.normalize();
                const tone = 0.62 + rnd() * 0.38;
                for (let k = 0; k < size; k++) { n.setXYZ(i + k, mid.x, mid.y, mid.z); v.fromBufferAttribute(p, i + k); p.setXYZ(i + k, v.x, v.y, v.z); ballTone.push(tone, tone, tone); }
                i += size; f++;
            }
        }
        ballGeo.setAttribute('color', new T.Float32BufferAttribute(ballTone, 3));
        const ballMat = keep(new T.MeshStandardMaterial({ color: 0xf2f4f8, metalness: 1, roughness: 0.08, envMapIntensity: 3.2, vertexColors: true }));
        ballMat.onBeforeCompile = shader => {
            shader.uniforms.uTime = U.uTime;
            shader.fragmentShader = 'uniform float uTime;\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>', [
                '#include <emissivemap_fragment>',
                '{ vec3 R = reflect(-normalize(vViewPosition), normal);',
                /* A silver studio in the reflection, so that the mirror reads as silver at night too. */
                '  float up = dot(R, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));',
                '  totalEmissiveRadiance += vColor.rgb * vec3(0.8, 0.86, 1.0) * (0.04 + 0.3 * pow(max(up, 0.0), 1.5) + 0.5 * step(0.92, fract(dot(R, vec3(7.1, 3.3, 5.7)))));',
                '  for (int k = 0; k < 3; k++) {',
                '    float a = uTime * (0.7 + 0.35 * float(k)) + float(k) * 2.1;',
                '    vec3 L = normalize(vec3(sin(a) * 0.8, 0.35 + 0.45 * cos(a * 0.7), 0.55));',
                '    vec3 c = clamp(abs(fract(uTime * 0.16 + float(k) * 0.333 + vec3(0.0, 0.667, 0.333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);',
                '    float s = max(dot(R, L), 0.0);',
                '    totalEmissiveRadiance += c * (pow(s, 90.0) * 5.0 + pow(s, 12.0) * 0.1);',
                '  }',
                '}'
            ].join('\n'));
        };
        const balls = [0, 1].map(() => { const b = new T.Mesh(ballGeo, ballMat); b.visible = false; root.add(b); return b; });
        function disco(slot, h, floor, time, still) {
            const g = clamp((h.age || 0) / 0.3, 0, 1) * clamp(h.ttl / 0.5, 0, 1), top = floor + (h.z || 6);
            /* In daylight and its haze a light beam hardly shows. */
            const day = clamp((U.uSunCol.value.r + U.uSunCol.value.g - 1.4) / 1.2, 0, 1), beam = 0.3 - 0.2 * day;
            balls[slot].visible = true; balls[slot].position.set(h.x, top, h.y); balls[slot].scale.setScalar(1.45 * Math.max(g, 0.01)); balls[slot].rotation.y = still ? 0 : time * 1.6;
            for (let k = 0; k < BEAMS; k++) {
                const i = slot * BEAMS + k, t = still ? 0 : time;
                /* all BEAMS instances are drawn: those above the tier's number (dropped mid-hazard) go dark */
                if (k >= beamsPer) { coneCol.setXYZW(i, 0, 0, 0, 0); spotCol.setXYZW(i, 0, 0, 0, 0); continue; }
                const ang = k / beamsPer * TAU + t * (k % 2 ? 0.55 : -0.4), d = 5 + (k % 3) * 2.6 + 1.6 * Math.sin(t * 1.3 + k * 2);
                const gx = h.x + Math.cos(ang) * d, gz = h.y + Math.sin(ang) * d;
                dir.set(gx - h.x, floor - top, gz - h.y);
                const len = dir.length();
                obj.position.set(h.x, top, h.y); obj.quaternion.setFromUnitVectors(up, dir.divideScalar(len)); obj.scale.set(1.7, len * 1.04, 1.7); obj.updateMatrix();
                coneMesh.setMatrixAt(i, obj.matrix);
                colour.setHSL((k / beamsPer + t * 0.16) % 1, 1, 0.56);
                coneCol.setXYZW(i, colour.r, colour.g, colour.b, beam * g);
                obj.quaternion.identity(); obj.position.set(gx, floor + 0.1, gz); obj.scale.set(2.7, 1, 2.7); obj.updateMatrix();
                spotMesh.setMatrixAt(i, obj.matrix);
                spotCol.setXYZW(i, colour.r, colour.g, colour.b, (0.6 - 0.35 * day) * g);
            }
        }

        function place(mesh, x, y, z, r, yaw, slope, fade, grow) {
            mesh.visible = true; mesh.position.set(x, y, z); mesh.rotation.set(0, yaw, slope); mesh.scale.set(r, 1, r);
            mesh.material.uniforms.uFade.value = fade; mesh.material.uniforms.uGrow.value = grow;
        }
        function hazards(race, time, still) {
            let nf = 0, no = 0, nd = 0, stand = 0;
            const tr = race.track, hills = tr.maxZ;
            for (const h of race.hazards) {
                if (h.type !== 'ice' && h.type !== 'oil' && h.type !== 'disco') continue;
                const sm = hills ? AD.sampleTrack(tr, h.x, h.y) : null, floor = sm ? (sm.z || 0) : 0;
                const g = clamp((h.age || 0) / 0.3, 0, 1), grow = g * (2 - g), fade = clamp(h.ttl / 0.5, 0, 1);
                if (h.type === 'ice' && nf < frost.length) {
                    place(frost[nf++], h.x, floor + 0.07, h.y, h.r * 1.2, 0, sm ? Math.atan((sm.slope || 0) * sm.tx) : 0, fade, grow);
                    for (let k = 0; k < 16 && stand < STAND; k++, stand++) {
                        const a = k * 2.4 + 0.5 + h.x, d = (0.15 + 0.62 * ((k * 37 % 16) / 16)) * h.r, tall = (0.3 + 1.4 * ((k * 53 % 7) / 7) * ((k * 53 % 7) / 7)) * grow * fade;
                        setIce(BURST + stand, h.x + Math.cos(a) * d, floor - 0.05, h.y + Math.sin(a) * d, Math.sin(a) * 0.4, k * 1.9, -Math.cos(a) * 0.4, tall * 0.7 + 0.15, tall, k * 2.1, fade);
                    }
                } else if (h.type === 'oil' && no < oil.length) {
                    const yaw = h.x * 0.37, sl = sm ? Math.atan((sm.slope || 0) * (Math.cos(yaw) * sm.tx + Math.sin(yaw) * sm.ty)) : 0;
                    place(oil[no++], h.x, floor + 0.065, h.y, h.r * 1.25, -yaw, sl, fade, grow);
                } else if (h.type === 'disco' && nd < MAXD) disco(nd++, h, floor, time, still);
            }
            for (let i = nf; i < frost.length; i++) frost[i].visible = false;
            for (let i = no; i < oil.length; i++) oil[i].visible = false;
            for (let i = stand; i < STAND; i++) setIce(BURST + i, 0, -999, 0, 0, 0, 0, 0, 0, 0, 0);
            for (let i = nd; i < balls.length; i++) balls[i].visible = false;
            coneMesh.count = spotMesh.count = nd * BEAMS; coneMesh.visible = spotMesh.visible = nd > 0;
            if (nd) { coneMesh.instanceMatrix.needsUpdate = spotMesh.instanceMatrix.needsUpdate = coneCol.needsUpdate = spotCol.needsUpdate = true; }
            return stand;
        }

        /* A stunned car: short arcs crawl over its body and spit from its lamps for as long as the stun lasts. */
        const ARC = [0.35, 0.9, 2.6];
        function arcs(race, dt, still) {
            for (let i = 0; i < race.cars.length; i++) {
                const v = race.cars[i].v;
                if (!(v.disabled > 0) || v.out || !IMP) continue;
                const cp = Math.cos(v.psi), sp = Math.sin(v.psi), y = (v.roadZ || 0) + (v.z || 0);
                /* From the flank up over roof and deck: both ends stay outside the body, so the arc is seen crawling on it. */
                for (let k = 0; k < 2; k++) {
                    if (rnd() >= dt * (still ? 3 : 24)) continue;
                    const f = (rnd() - 0.5) * 3.8, l = rnd() < 0.5 ? -1.15 : 1.15, f2 = f + (rnd() - 0.5) * 2.2, l2 = (rnd() - 0.5) * 1.5;
                    IMP.bolt(v.x + cp * f - sp * l, y + 0.3 + rnd() * 0.5, v.y + sp * f + cp * l,
                        v.x + cp * f2 - sp * l2, y + 1.25 + rnd() * 0.45, v.y + sp * f2 + cp * l2, ARC, 0.16, 0.2, 1);
                }
                const lamps = !still && rnd() < dt * 7 && AD.fxLamps ? AD.fxLamps(i) : null;
                if (lamps) {
                    const list = rnd() < 0.5 ? lamps.tail : lamps.head, q = list && list[rnd() < 0.5 ? 0 : 1];
                    if (q) for (let k = 0; k < 3; k++) IMP.bolt(q.x, q.y, q.z, q.x + (rnd() - 0.5) * 0.9, q.y + (rnd() - 0.4) * 0.7, q.z + (rnd() - 0.5) * 0.9, ARC, 0.1, 0.14, 0);
                }
            }
        }

        return {
            burst: burst, popcorn: popcorn,
            setTier(low) { beamsPer = low ? 4 : BEAMS; },
            update(race, dt, time, still) {
                const stand = hazards(race, time, still);
                if (dt > 0) arcs(race, dt, still);
                stepBurst(dt);
                stepCorn(dt);
                iceMesh.count = burstLive || stand ? ICE : 0;
                iceMesh.visible = iceMesh.count > 0;
                if (iceMesh.visible) { iceMesh.instanceMatrix.needsUpdate = true; iceFx.needsUpdate = true; }
            },
            /* shader warm-up: everything visible once, off screen */
            show(on) {
                for (const m of [frost[0], oil[0], iceMesh, cornMesh, coneMesh, spotMesh, balls[0]]) m.visible = on;
                iceMesh.count = on ? 1 : 0; cornMesh.count = on ? 1 : 0; coneMesh.count = spotMesh.count = on ? 1 : 0;
            },
            clear() { for (const s of shards) s.on = false; for (const c of corn) c.on = false; },
            stats() { return { ice: burstLive, popcorn: cornLive }; },
            dispose() {
                for (const m of [iceMesh, cornMesh, coneMesh, spotMesh]) { root.remove(m); m.dispose(); }
                for (const m of frost.concat(oil, balls)) root.remove(m);
                for (const o of owned) o.dispose();
            }
        };
    };

    /* ---- the block of ice around a frozen car: clear in the middle so the car reads, bright facets at the rim ---- */
    AD.iceShellMat = function (T) {
        const mat = new T.ShaderMaterial({
            uniforms: { uA: { value: 0 } }, transparent: true, depthWrite: false,
            vertexShader: 'varying vec3 vW; varying vec3 vO; void main() { vO = position; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
            fragmentShader: glsl([
                'uniform float uA; varying vec3 vW; varying vec3 vO;', NOISE,
                'void main() {',
                '  vec3 N = normalize(cross(dFdx(vW), dFdy(vW))); vec3 V = normalize(cameraPosition - vW);',
                '  float fres = pow(1.0 - min(abs(dot(N, V)), 1.0), 2.0);',
                '  float spec = pow(max(dot(reflect(-V, N), normalize(vec3(0.3, 0.8, 0.45))), 0.0), 30.0);',
                '  float crack = 1.0 - smoothstep(0.0, 0.02, abs(vn(vec2(vO.x * 3.5 + vO.z * 2.0, vO.y * 4.0 - vO.z * 3.0)) - 0.5));',
                '  vec3 col = mix(vec3(0.05, 0.25, 0.5), vec3(0.75, 0.94, 1.0), fres) + crack * 0.4 + spec * 1.6;',
                '  gl_FragColor = vec4(col, clamp(0.07 + fres * 0.62 + crack * 0.28 + spec, 0.0, 0.9) * uA);'
            ])
        });
        mat.onBeforeRender = () => { mat.uniforms.uA.value = Math.min(1, mat.opacity * 1.35); };
        return mat;
    };

    /* ---- overdrive: a hot fresnel rim around the body; the paint keeps its own colour ---- */
    let rimMat = null;
    /* The material is shared, the strength belongs to the car: each of its rim meshes sets it for its own draw. */
    function rimStrength() { rimMat.uniforms.uK.value = this.userData.k; rimMat.uniformsNeedUpdate = true; }
    AD.carRim = function (T, rig, strength, time) {
        const on = strength > 0.02 && !(rig.fade < 0.98) && !rig.ghost;
        if (!rig.rim) {
            if (!on) return;
            if (!rimMat) rimMat = new T.ShaderMaterial({
                uniforms: { uK: { value: 0 }, uTime: { value: 0 } }, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
                polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
                vertexShader: [
                    'varying vec3 vN; varying vec3 vV; varying vec3 vW;',
                    'void main() {',
                    '  vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;',
                    '  vec4 mv = viewMatrix * w; vV = -mv.xyz; vN = normalMatrix * normal; gl_Position = projectionMatrix * mv;',
                    '}'
                ].join('\n'),
                fragmentShader: glsl([
                    'uniform float uK; uniform float uTime; varying vec3 vN; varying vec3 vV; varying vec3 vW;',
                    'void main() {',
                    '  float f = pow(1.0 - clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 3.5);',
                    '  float flow = 0.72 + 0.28 * sin(vW.y * 11.0 + (vW.x + vW.z) * 2.3 - uTime * 16.0);',
                    '  vec3 col = mix(vec3(1.5, 0.22, 0.01), vec3(2.6, 1.35, 0.2), f * f);',
                    '  gl_FragColor = vec4(col, f * flow * uK);'
                ])
            });
            const meshes = [];
            rig.group.children[0].traverse(o => {
                const m = o.material, name = o.userData.srcName;
                if (o.isMesh && !o.isInstancedMesh && m && !Array.isArray(m) && !m.transparent && m.colorWrite !== false && o.geometry.attributes.normal
                    && name !== 'glass' && name !== 'head_light' && name !== 'brake_light') meshes.push(o);
            });
            rig.rim = meshes.map(mesh => { const r = new T.Mesh(mesh.geometry, rimMat); r.name = 'fx-rim'; r.renderOrder = 4; r.onBeforeRender = rimStrength; mesh.add(r); return r; });
        }
        const k = Math.min(1, strength);
        for (const r of rig.rim) { r.visible = on; r.userData.k = k; r.castShadow = r.receiveShadow = false; }
        if (on) rimMat.uniforms.uTime.value = time;
    };
})();
