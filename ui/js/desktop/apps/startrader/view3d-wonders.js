/* StarTrader view3d-wonders: mining rocks, the space whale and lairs in the 3D view. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const TAU = Math.PI * 2;
    const FUSE = 1.6;               // seconds from the warning to the blast (ST.simMining)
    const REACH = 170;              // radius of the blast, when the event names none
    const SEE = 9000;               // farther away nothing of this is drawn (the near camera ends at 12 000)
    const PIECES = 10;              // a rock is made of ten pieces: its cracks run between them, and it falls apart along the cracks
    const MAX_GLOW = 320;
    const VEINS = ['vein-ore', 'vein-crystal', 'vein-gems', 'vein-ice', 'volatile'];
    const HOT = '#ff3a1c';
    // modes of the zone shader: what lies on the flight plane
    const Z = Object.freeze({ WARN: 0, SHOCK: 1, LANE: 2, STORM: 3, HALO: 4, MIST: 5, BROOD: 6, WALL: 7, PILLAR: 8 });

    function T3() { return root.AuraDriftThree || null; }
    function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
    function smooth(a, b, v) { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

    // The middles of the ten pieces in units of the rock's radius, spread evenly over the ball.
    const SEEDS = (function () {
        const out = [];
        for (let i = 0; i < PIECES; i++) {
            const y = 1 - 2 * (i + 0.5) / PIECES;
            const q = Math.sqrt(1 - y * y);
            const a = i * 2.39996 + 0.7;
            const k = 0.6 + 0.16 * Math.sin(i * 4.1);
            out.push([Math.cos(a) * q * k, y * k, Math.sin(a) * q * k]);
        }
        return out;
    }());

    // ---- shaders -----------------------------------------------------------------------------------------------------------

    const LOCAL_NOISE = [
        'float h31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return abs(2.0 * fract((p.x + p.y) * p.z) - 1.0); }',
        'float vn(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);',
        '  return mix(mix(mix(h31(i), h31(i + vec3(1.0, 0.0, 0.0)), f.x), mix(h31(i + vec3(0.0, 1.0, 0.0)), h31(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),',
        '    mix(mix(h31(i + vec3(0.0, 0.0, 1.0)), h31(i + vec3(1.0, 0.0, 1.0)), f.x), mix(h31(i + vec3(0.0, 1.0, 1.0)), h31(i + vec3(1.0)), f.x), f.y), f.z); }'
    ].join('\n');

    // Added to the standard material of a rock: a fine grain, dull stone beside glossy crystal, cracks that open from the vein outwards with a glow
    // in their depth, heat, and the dark inside of a piece (its texture coordinates lie four to the left).
    const ROCK_HEAD = [
        'uniform float uDmg; uniform float uGlow; uniform float uHeat; uniform float uFlash; uniform float uGrain; uniform vec3 uVein; uniform vec3 uSeeds[' + PIECES + '];',
        'varying vec3 vRk;'
    ].join('\n');
    const ROCK_COLOR = [
        'float rkCut = 0.0;', 'float rkLit = 0.0;', 'float rkLine = 0.0;', 'float rkCore = 0.0;',
        '#ifdef USE_MAP', '  rkCut = step(vMapUv.x, -1.5);', '#endif',
        '#ifdef USE_EMISSIVEMAP', '  rkLit = clamp(dot(texture2D(emissiveMap, vEmissiveMapUv).rgb, vec3(0.5)) * 1.6, 0.0, 1.0);', '#endif',
        'float rkN = vn(vRk * 7.0) * 0.5 + vn(vRk * 19.0) * 0.32 + vn(vRk * 47.0) * 0.18;',
        'diffuseColor.rgb *= mix(1.0, 0.66 + 0.68 * rkN, uGrain * (1.0 - 0.8 * rkLit));',
        'diffuseColor.rgb *= 1.0 - 0.34 * smoothstep(0.35, 0.85, max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)));',
        'if (uDmg > 0.01) {',
        '  vec3 q = vRk + (vec3(vn(vRk * 4.0), vn(vRk * 4.0 + 17.0), vn(vRk * 4.0 + 41.0)) - 0.5) * 0.16 + (vec3(vn(vRk * 15.0 + 5.0), vn(vRk * 15.0 + 27.0), vn(vRk * 15.0 + 51.0)) - 0.5) * 0.085;',
        '  float a = 9.0, b = 9.0; vec3 sa = vec3(0.0), sb = vec3(0.0);',
        '  for (int i = 0; i < ' + PIECES + '; i++) { vec3 s = uSeeds[i]; float d = dot(q - s, q - s); if (d < a) { b = a; sb = sa; a = d; sa = s; } else if (d < b) { b = d; sb = s; } }',
        '  float gap = (b - a) / max(0.2, 2.0 * distance(sa, sb));',
        '  float open = clamp((uDmg * 1.3 - distance(vRk, vec3(0.0, 0.56, 0.83)) * 0.42) / 0.32, 0.0, 1.0);',
        '  float w = open * (0.010 + 0.026 * uDmg);',
        '  rkLine = (1.0 - smoothstep(w * 0.55, w + 0.004, gap)) * step(0.001, w);',
        '  rkCore = (1.0 - smoothstep(w * 0.1, w * 0.5 + 0.002, gap)) * step(0.001, w) * open;',
        '  diffuseColor.rgb *= 1.0 - 0.93 * rkLine;',
        '}',
        'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.115, 0.085, 0.075) * (0.45 + 1.1 * rkN), rkCut);'
    ].join('\n');
    const ROCK_LIGHT = [
        'totalEmissiveRadiance *= uGlow * (1.0 - rkCut) * (1.0 - 0.9 * rkLine);',
        'totalEmissiveRadiance += uVein * (rkCore * (0.15 + 0.85 * uDmg) + rkCut * uHeat * smoothstep(0.52, 0.8, rkN) * 0.4);',
        'totalEmissiveRadiance += vec3(1.0, 0.13, 0.04) * uHeat * (0.07 + 0.55 * rkLit + 0.7 * rkCore) * (1.0 - rkCut);',
        'totalEmissiveRadiance += vec3(1.0, 0.86, 0.66) * uFlash * 0.4;'
    ].join('\n');

    // The whale bends: the tail beats up and down and sways, the fins row. The normals follow the bend of the back.
    const WHALE_BEND = [
        'uniform float uT;', 'varying vec3 vWh;',
        'float whK(float z) { return 1.0 - smoothstep(-0.5, 0.15, z); }',
        'float whY(float z) { float k = whK(z); return 0.10 * k * k * sin(1.1 * uT + 3.5 * z); }',
        'float whX(float z) { float k = whK(z); return 0.02 * k * k * sin(0.55 * uT + 2.2 * z); }'
    ].join('\n');
    const WHALE_NORMAL = [
        'float whZ = position.z / LEN;',
        'float whS = (whY(whZ + 0.02) - whY(whZ - 0.02)) / 0.04;',
        'objectNormal = normalize(vec3(objectNormal.x, objectNormal.y - whS * objectNormal.z, objectNormal.z + whS * objectNormal.y));'
    ].join('\n');
    const WHALE_POS = [
        'vWh = position / LEN;',
        'float whF = max(0.0, abs(vWh.x) - 0.12) / 0.37;',
        'transformed.y += LEN * (whY(vWh.z) + 0.085 * pow(whF, 1.5) * sin(1.1 * uT - 0.7 - whF * 0.9));',
        'transformed.z += LEN * 0.045 * pow(whF, 1.5) * sin(1.1 * uT + 0.5 - whF * 0.9);',
        'transformed.x += LEN * whX(vWh.z);'
    ].join('\n');
    const WHALE_LIGHT = [
        'float whRim = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 3.0);',
        'vec3 whC = floor(vWh * 95.0); float whR = h31(whC + 3.0);',
        'float whStar = step(0.955, whR) * (1.0 - smoothstep(0.12, 0.42, length(fract(vWh * 95.0) - 0.5))) * (0.45 + 0.55 * sin(uT * (0.7 + 2.0 * h31(whC + 9.0)) + whR * 400.0));',
        'totalEmissiveRadiance *= uGlow;',
        'totalEmissiveRadiance += mix(vec3(0.30, 0.16, 0.95), vec3(0.10, 0.75, 1.0), 0.5 + 0.5 * vWh.z) * whRim * (0.32 + 0.34 * uGlow) + vec3(0.75, 0.88, 1.0) * max(0.0, whStar) * 0.9;'
    ].join('\n');

    const ZONE_VERT = 'varying vec3 vP; varying float vD; void main() { vP = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); vD = -mv.z; gl_Position = projectionMatrix * mv; }';
    // uK: progress 0..1, uA: strength, uB: a second number of the mode (length of a lane in units of its width, radius of the ship in a halo).
    const ZONE_FRAG = [
        'uniform int uMode; uniform float uK; uniform float uA; uniform float uB; uniform float uTime; uniform vec3 uColor;', 'varying vec3 vP;', 'varying float vD;',
        '/*NOISE*/',
        'float band(float d, float w) { return exp(-d * d / (w * w)); }',
        'float ridge(vec2 p) { return 1.0 - abs(2.0 * fbm3(p) / 0.875 - 1.0); }',
        'void main() {',
        '  vec2 p = vP.xz; float r = length(p), a = atan(p.y, p.x), k = uK, e = 0.0, white = 0.0;',
        '  float aa = fwidth(r) * 1.3 + 0.0001;',
        '  if (uMode == ' + Z.WARN + ') {',
        '    e = (0.05 + 0.14 * k * r * r) * step(r, 1.0) + band(r - 0.985, 0.009 + aa) * 1.1;',
        '    e += band(r - (1.0 - 0.94 * k), 0.006 + aa) * 0.9 * step(r, 1.0);',
        '    e += step(1.0, r) * step(r, 1.05) * step(0.5, fract(a * 5.7296 + uTime * 0.7)) * 0.7;',
        '    white = 0.35 * band(r - 0.985, 0.008 + aa);',
        '  } else if (uMode == ' + Z.SHOCK + ') {',
        '    float w = mix(0.035, 0.009, k) + aa; float d = r - k * 0.94;',
        '    e = (band(d, w) * 1.7 + step(d, 0.0) * exp(d * 15.0) * 0.13) * (1.0 - k) * (0.75 + 0.5 * noise2(vec2(a * 9.0, k * 3.0)));',
        '    white = band(d, w * 0.5) * (1.0 - k);',
        '  } else if (uMode == ' + Z.LANE + ') {',
        '    float x = p.x * 0.5 + 0.5, y = abs(p.y), l = x * uB; float full = step(x, k);',
        '    float fl = fwidth(l) * 1.5; float c = fract((l - y * 0.62) * 0.8 - uTime * 2.6);',
        '    float arrow = smoothstep(0.5 - fl, 0.5, c) * (1.0 - smoothstep(0.86, 0.86 + fl, c)) * (1.0 - smoothstep(0.55, 0.7, y));',
        '    e = arrow * mix(0.3, 1.25, full) + 0.2 * full + 0.05 + band(y - 0.94, 0.03 + fwidth(y)) * 1.5 + band(x - k, 0.006 + fwidth(x)) * 1.2;',
        '    e *= smoothstep(0.0, 0.05, x) * (1.0 - smoothstep(0.9, 1.0, x)); white = 0.3 * band(y - 0.94, 0.02);',
        '  } else if (uMode == ' + Z.STORM + ') {',
        '    float s = a + 2.6 * r - uTime * 0.7; vec2 q = vec2(cos(s), sin(s)) * r * 3.2;',
        '    float cloud = fbm3(q + uTime * 0.12);',
        '    float arc = pow(ridge(p * 4.2 + vec2(0.0, floor(uTime * 9.0) * 3.7)), 26.0) * step(0.35, hash12(vec2(floor(uTime * 9.0), floor(a * 1.6))));',
        '    e = step(r, 1.0) * (0.02 + 0.26 * cloud * cloud * smoothstep(0.1, 0.95, r) + 1.3 * arc) * k + band(r - 0.985, 0.006 + aa) * 1.2 + band(r - 0.985, 0.04) * 0.14;',
        '    e += (1.0 - k) * (0.04 * step(r, 1.0) + step(r, uB) * 0.07 + band(r - uB, 0.008 + aa));',
        '    white = arc * k * 0.8;',
        '  } else if (uMode == ' + Z.HALO + ') {',
        '    float q = r * 2.4; float petal = abs(sin(a * 6.0 + uTime * 0.5));',
        '    e = band(q - 1.75, 0.035 + aa) * 1.4 + band(q - 2.05 - 0.12 * petal, 0.05 + aa) * 0.7 + band(q - 1.5, 0.02 + aa) * step(0.5, fract(a * 3.8197 - uTime * 0.4)) * 0.9;',
        '    e += (1.0 - smoothstep(0.6, 2.4, q)) * 0.14;',
        '  } else if (uMode == ' + Z.MIST + ') {',
        '    float m = 1.0 - smoothstep(0.0, 1.0, r); e = m * m * (0.4 + 0.9 * fbm3(p * 3.0 + uTime * 0.03 + uB));',
        '  } else if (uMode == ' + Z.BROOD + ') {',
        '    float dash = mix(step(0.5, fract(a * 3.8197 + uTime * 0.3)), 1.0, step(0.999, k));',
        '    e = band(r - 0.97, 0.02 + aa) * dash * 1.3 + step(r, 0.97) * (0.025 + 0.07 * k * (1.0 - r));',
        '  } else if (uMode == ' + Z.WALL + ') {',
        '    float y = vP.y; float an = atan(vP.z, vP.x);',
        '    float n = fbm3(vec2(an * 14.0, y * 2.0 - uTime * 1.1)); e = pow(1.0 - y, 2.2) * (0.35 + 0.9 * n) + pow(1.0 - y, 14.0) * 0.8;',
        '  } else {',
        '    float y = abs(vP.y - 0.5) * 2.0; e = pow(1.0 - y, 1.6) * (0.6 + 0.5 * noise2(vec2(atan(vP.z, vP.x) * 5.0, vP.y * 7.0 - uTime * 4.0))); white = 0.4 * e;',
        '  }',
        '  if (uMode == ' + Z.SHOCK + ' || uMode == ' + Z.STORM + ') { float n = mix(0.12, 1.0, smoothstep(40.0, 260.0, vD)); e *= n; white *= n; }',      // a ring that runs through the camera does not blind it
        '  vec3 c = uColor * e + vec3(white); gl_FragColor = vec4(stOut(c * uA), 1.0);',
        '}'
    ].join('\n');

    const GLOW_VERT = [
        'attribute float aSize; attribute vec4 aCol; uniform float uScale; varying vec4 vCol;',
        'void main() { vCol = aCol; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;',
        '  float px = aSize * uScale / max(1.0, -mv.z); vCol.a *= min(1.0, px / 5.0); gl_PointSize = clamp(px, 5.0, 900.0); }'
    ].join('\n');
    const GLOW_FRAG = [
        'varying vec4 vCol;', '/*NOISE*/',
        'void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float d = dot(q, q); if (d > 1.0) discard; float f = 1.0 - d;',
        '  gl_FragColor = vec4(stOut(vCol.rgb * vCol.a * (f * f * f * 0.42 + exp(-d * 26.0))), 1.0); }'
    ].join('\n');

    // ---- the pieces of a rock ------------------------------------------------------------------------------------------------

    // Cuts a rock model into its ten pieces. Each one keeps its share of the surface and gets inner faces towards its own core. Coordinates of a piece
    // are relative to its middle (c); the texture coordinates of inner faces lie four to the left, where the shader paints broken stone.
    function cutGeometry(T, geo, scale) {
        const pos = geo.attributes.position;
        const nor = geo.attributes.normal;
        const uv = geo.attributes.uv;
        const idx = geo.index;
        const n = (idx ? idx.count : pos.count) / 3;
        const at = (i) => (idx ? idx.getX(i) : i);
        const weld = new Map();
        const id = new Int32Array(pos.count);
        for (let i = 0; i < pos.count; i++) {
            const key = Math.round(pos.getX(i) * scale * 700) + ',' + Math.round(pos.getY(i) * scale * 700) + ',' + Math.round(pos.getZ(i) * scale * 700);
            if (!weld.has(key)) weld.set(key, weld.size);
            id[i] = weld.get(key);
        }
        const lists = SEEDS.map(() => []);
        for (let t = 0; t < n; t++) {
            const v = [at(3 * t), at(3 * t + 1), at(3 * t + 2)];
            const c = [0, 0, 0];
            v.forEach((i) => { c[0] += pos.getX(i) * scale / 3; c[1] += pos.getY(i) * scale / 3; c[2] += pos.getZ(i) * scale / 3; });
            let best = 0;
            let bd = 1e9;
            SEEDS.forEach((s, k) => {
                const d = (c[0] - s[0]) * (c[0] - s[0]) + (c[1] - s[1]) * (c[1] - s[1]) + (c[2] - s[2]) * (c[2] - s[2]);
                if (d < bd) { bd = d; best = k; }
            });
            lists[best].push(v);
        }
        return lists.map((list, k) => {
            const P = [];
            const N = [];
            const U = [];
            const edges = new Map();
            const mid = SEEDS[k].map((q) => q / scale);
            const push = (x, y, z, nx, ny, nz, u, w) => { P.push(x - mid[0], y - mid[1], z - mid[2]); N.push(nx, ny, nz); U.push(u, w); };
            list.forEach((v) => {
                v.forEach((i, j) => {
                    push(pos.getX(i), pos.getY(i), pos.getZ(i), nor ? nor.getX(i) : 0, nor ? nor.getY(i) : 1, nor ? nor.getZ(i) : 0, uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
                    const o = v[(j + 1) % 3];
                    const key = Math.min(id[i], id[o]) * 100000 + Math.max(id[i], id[o]);
                    if (edges.has(key)) edges.set(key, null);
                    else edges.set(key, [i, o]);
                });
            });
            edges.forEach((e) => {
                if (!e) return;
                const p = e.map((i) => [pos.getX(i), pos.getY(i), pos.getZ(i)]);
                const c = [mid[0] * 0.35, mid[1] * 0.35, mid[2] * 0.35];
                const u = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]];
                const w = [c[0] - p[0][0], c[1] - p[0][1], c[2] - p[0][2]];
                let m = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
                const l = Math.hypot(m[0], m[1], m[2]) || 1;
                m = m.map((q) => q / l);
                [p[1], p[0], c].forEach((q, j) => push(q[0], q[1], q[2], m[0], m[1], m[2], -4 + j * 0.1, 0.5));
            });
            const g = new T.BufferGeometry();
            g.setAttribute('position', new T.Float32BufferAttribute(P, 3));
            g.setAttribute('normal', new T.Float32BufferAttribute(N, 3));
            g.setAttribute('uv', new T.Float32BufferAttribute(U, 2));
            const M = new Float32Array(P.length);       // the shader finds the cracks by the place in the whole rock
            for (let i = 0; i < M.length; i++) M[i] = SEEDS[k][i % 3];
            g.setAttribute('aMid', new T.BufferAttribute(M, 3));
            g.computeBoundingSphere();
            return { geo: g, c: SEEDS[k] };
        });
    }

    // ---- the part --------------------------------------------------------------------------------------------------------------

    function create(K) {
        const T = K.T || T3();
        const S = ST.view3dParts && ST.view3dParts.fxShaders;
        if (!T || !S) return null;
        const NOISE = ((ST.view3dPlanetShaders && ST.view3dPlanetShaders.NOISE) || LOCAL_NOISE);
        const scene = K.near.scene;
        const lins = new Map();
        const rocks = new Map();        // rock id -> what stands for it in the scene
        const cuts = new Map();         // model id -> its ten pieces
        const shards = [];
        const rings = [];               // shock rings and pillars on their way
        const queue = [];               // explosions that come a little later: { at, x, y, r }
        const flashes = [];
        const zones = { flat: [], wall: [], nf: 0, nw: 0 };
        const mats = new Set();
        const seeds = SEEDS.map((s) => new T.Vector3(s[0], s[1], s[2]));
        const count = { rocks: 0, whale: 0, lair: 0, standIns: 0 };
        let q = K.q;
        let sim = null;
        let gone = false;
        let whale = null;
        let nest = null;
        let wispAt = 0;
        let fireAt = 0;
        let alpha = 1;

        function lin(hex) {
            let c = lins.get(hex);
            if (!c) { c = new T.Color(hex); lins.set(hex, c); }
            return c;
        }
        function calm() { return !!K.opts.reducedMotion; }
        function few() { return q && q.fxScale ? Math.min(1, q.fxScale) : 1; }
        function clock() { return sim && Number.isFinite(sim.t) ? sim.t : 0; }
        function wave(hz, shift) { return calm() ? 0.5 : 0.5 + 0.5 * Math.sin(clock() * hz * TAU + (shift || 0)); }
        function far(x, y) { return Math.hypot(x - K.origin.x, y - K.origin.y); }
        function drop(o) { if (o && o.parent) o.parent.remove(o); }
        function burst(kind, x, y, n, o) { const p = K.parts.particles; if (p) p.burst(kind, x, y, Math.max(1, n * few()), o); }
        function emit(p) { const pt = K.parts.particles; if (pt) pt.emit(p); }

        // ---- glows: one batch of soft points for veins, lamps, motes and mines -----------------------------------------------
        const glowGeo = new T.BufferGeometry();
        const gPos = new T.BufferAttribute(new Float32Array(MAX_GLOW * 3), 3);
        const gSize = new T.BufferAttribute(new Float32Array(MAX_GLOW), 1);
        const gCol = new T.BufferAttribute(new Float32Array(MAX_GLOW * 4), 4);
        [gPos, gSize, gCol].forEach((a) => a.setUsage(T.DynamicDrawUsage));
        glowGeo.setAttribute('position', gPos);
        glowGeo.setAttribute('aSize', gSize);
        glowGeo.setAttribute('aCol', gCol);
        const glowMat = new T.ShaderMaterial({
            uniforms: { uScale: { value: 1 }, uSrgb: { value: K.srgb() } }, vertexShader: GLOW_VERT, fragmentShader: GLOW_FRAG.replace('/*NOISE*/', S.NOISE),
            transparent: true, depthWrite: false, blending: T.AdditiveBlending
        });
        const glowPts = new T.Points(glowGeo, glowMat);
        glowPts.frustumCulled = false;
        glowPts.renderOrder = 9;
        scene.add(glowPts);
        let nGlow = 0;
        function glow(x, y, h, size, color, a) {
            if (nGlow >= MAX_GLOW || !(a > 0.01)) return;
            const c = lin(color);
            gPos.setXYZ(nGlow, x - K.origin.x, h, -(y - K.origin.y));
            gSize.setX(nGlow, size);
            gCol.setXYZW(nGlow, c.r, c.g, c.b, a);
            nGlow++;
        }

        // ---- zones: rings, lanes, storms and mist on the flight plane; one program for all ----------------------------------------
        const flatGeo = new T.PlaneGeometry(2.12, 2.12);
        flatGeo.rotateX(-Math.PI / 2);
        const wallGeo = new T.CylinderGeometry(1, 1, 1, 72, 1, true);
        wallGeo.translate(0, 0.5, 0);
        const zoneMat = new T.ShaderMaterial({
            uniforms: {
                uMode: { value: 0 }, uK: { value: 0 }, uA: { value: 1 }, uB: { value: 0 }, uTime: { value: 0 }, uColor: { value: new T.Color('#ffffff') }, uSrgb: { value: K.srgb() }
            },
            vertexShader: ZONE_VERT, fragmentShader: ZONE_FRAG.replace('/*NOISE*/', S.NOISE), transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide
        });
        function zoneMesh(list, geo) {
            const m = new T.Mesh(geo, zoneMat.clone());
            m.visible = false;
            m.renderOrder = 4;
            scene.add(m);
            list.push(m);
            return m;
        }
        zoneMesh(zones.flat, flatGeo);      // in the scene from the start: its program is linked with all the others
        zoneMesh(zones.wall, wallGeo);
        // o: { h, turn, k, a, b, sy, tall }: r is the radius, or half the length of a lane with half its width in sy
        function zone(mode, x, y, r, color, o) {
            const wall = mode === Z.WALL || mode === Z.PILLAR;
            const list = wall ? zones.wall : zones.flat;
            const i = wall ? zones.nw++ : zones.nf++;
            if (i >= 28) return;
            const m = list[i] || zoneMesh(list, wall ? wallGeo : flatGeo);
            const u = m.material.uniforms;
            K.toScene(x, y, m.position, o.h || 0);
            m.rotation.y = o.turn || 0;
            m.scale.set(r, wall ? o.tall : 1, o.sy || r);
            u.uMode.value = mode;
            u.uK.value = o.k === undefined ? 1 : o.k;
            u.uA.value = o.a === undefined ? 1 : o.a;
            u.uB.value = o.b || 0;
            u.uTime.value = calm() ? 0.4 : K.time % 1000;
            u.uSrgb.value = K.srgb();
            u.uColor.value.copy(lin(color));
            m.visible = true;
        }

        // Borrows one of the two flash lights of the sky for a moment (the same agreement as in view3d-fx).
        function flash(x, y, peak, dur) {
            const lights = K.parts.sky && K.parts.sky.flashLights ? K.parts.sky.flashLights() : [];
            for (let i = 0; i < lights.length; i++) {
                if (lights[i].intensity >= 0.05 || lights[i].userData.stFlash) continue;
                lights[i].userData.stFlash = true;
                flashes.push({ light: lights[i], x: x, y: y, peak: peak, dur: dur, age: 0 });
                return;
            }
        }
        function freeFlash(f) { f.light.intensity = 0; f.light.userData.stFlash = false; }
        function ring(mode, x, y, r, dur, color, wait, a, tall) { rings.push({ mode: mode, x: x, y: y, r: r, dur: dur, color: color, age: -(wait || 0), a: a || 1, tall: tall || 0 }); }

        // ---- rocks ---------------------------------------------------------------------------------------------------------------
        function rockMaterial(base, glowColor) {
            const m = base.clone();
            m.metalness = 0;
            m.userData.u = {
                uDmg: { value: 0 }, uGlow: { value: 1 }, uHeat: { value: 0 }, uFlash: { value: 0 }, uGrain: { value: K.tier === 'low' ? 0.5 : 1 },
                uVein: { value: lin(glowColor).clone() }, uSeeds: { value: seeds }, uUnit: { value: 1 }, uPiece: { value: 0 }
            };
            m.onBeforeCompile = (s) => {
                Object.assign(s.uniforms, m.userData.u);
                s.vertexShader = 'varying vec3 vRk;\nattribute vec3 aMid;\nuniform float uPiece;\nuniform float uUnit;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRk = position * uUnit + aMid * uPiece;');
                s.fragmentShader = ROCK_HEAD + '\n' + NOISE + '\n' + s.fragmentShader
                    .replace('#include <map_fragment>', '#include <map_fragment>\n' + ROCK_COLOR)
                    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(0.94, 0.3, rkLit), 1.0, rkCut);')
                    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + ROCK_LIGHT);
            };
            m.customProgramCacheKey = () => 'stt-wonder-rock';
            mats.add(m);
            return m;
        }
        function freeMat(m) { if (m) { mats.delete(m); m.dispose(); } }

        // Programs and pictures of a model go to the graphics card before it is shown, one step per turn of the event loop: the first rock or the
        // whale would otherwise stop the picture for most of a second. True once the model may be drawn without a hitch. make(material) gives the
        // keeper a material of its own: it is never drawn, but as long as it lives the program outlasts the last rock of a system.
        const primed = new Map();
        const keepers = [];
        function prime(id, o, make) {
            if (primed.has(id)) return primed.get(id);
            primed.set(id, false);
            let keeper = null;
            o.traverse((m) => { if (m.isMesh && !keeper) { keeper = new T.Mesh(m.geometry, make(m.material)); keepers.push(keeper); } });
            const maps = [];
            o.traverse((m) => {
                if (m.isMesh) ['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap'].forEach((k) => { if (m.material[k] && maps.indexOf(m.material[k]) < 0) maps.push(m.material[k]); });
            });
            const R3 = K.renderer;
            const steps = [() => {
                if (typeof R3.compileAsync !== 'function' || typeof R3.getRenderTarget !== 'function') return null;
                const target = K.parts.post && K.parts.post.target ? K.parts.post.target() : null;
                const prev = R3.getRenderTarget();
                if (target) R3.setRenderTarget(target);
                try { return keeper ? R3.compileAsync(keeper, K.near.camera, scene) : null; } finally { R3.setRenderTarget(prev); }
            }].concat(maps.map((t) => () => { if (typeof R3.initTexture === 'function') R3.initTexture(t); }));
            const next = () => {
                if (gone || !steps.length) { primed.set(id, true); return null; }
                return Promise.resolve().then(steps.shift()).catch(() => null).then(() => (K.yieldNow ? K.yieldNow() : null)).then(next);
            };
            next();
            return primed.get(id);
        }

        // The model of a rock with a material of its own; a stone of the belt stands in while the real one loads.
        function dress(rec, look) {
            undress(rec);
            const M = ST.models;
            let inst = M.propInstance(look.prop);
            if (!inst || !inst.real) {
                if (inst) inst.dispose();
                inst = M.propInstance('asteroids', ST.propArt.rockNode(rec.n));
                rec.real = false;
            } else rec.real = true;
            if (!inst) return;
            rec.inst = inst;
            rec.unit = 1 / (inst.radius || 1);
            inst.root.traverse((o) => {
                if (!o.isMesh) return;
                const base = Array.isArray(o.material) ? o.material[0] : o.material;
                if (!rec.mat) { rec.mat = rockMaterial(base, look.glow); rec.mat.userData.u.uUnit.value = rec.unit; }
                o.material = rec.mat;
                if (!rec.geo) rec.geo = o.geometry;
            });
            rec.prop = rec.real ? look.prop : 'stand-in-' + rec.n % 3;
            scene.add(inst.root);
        }
        function undress(rec) {
            if (rec.inst) { drop(rec.inst.root); rec.inst.dispose(); }
            freeMat(rec.mat);
            rec.inst = rec.mat = rec.geo = null;
        }
        function piecesOf(rec) {
            if (!cuts.has(rec.prop) && rec.geo) cuts.set(rec.prop, cutGeometry(T, rec.geo, rec.unit));
            return cuts.get(rec.prop) || null;
        }

        function updateRocks(dt) {
            const list = sim && sim.field ? sim.field.rocks : [];
            const P = ST.propArt;
            count.rocks = 0;
            let cut = false;
            list.forEach((k, i) => {
                const d = far(k.x, k.y);
                let rec = rocks.get(k.id);
                if (rec && (rec.x !== k.x || rec.y !== k.y)) { undress(rec); rocks.delete(k.id); rec = null; }
                if (!rec) {
                    if (d > SEE) return;
                    rec = { n: i, x: k.x, y: k.y, inst: null, mat: null, geo: null, real: false, flash: 0, lit: 0, tick: 0 };
                    rocks.set(k.id, rec);
                }
                rec.alive = K.time;
                rec.rock = k;
                const look = P.rockLook(k);
                if (!rec.inst || (!rec.real && ST.models.prop(look.prop).real)) dress(rec, look);
                if (!rec.inst) return;
                const root3 = rec.inst.root;
                const there = prime(rec.prop, root3, (m) => rockMaterial(m, look.glow));
                root3.visible = d <= SEE && there;
                if (d > SEE) return;
                count.rocks++;
                if (!rec.real || !there) count.standIns++;
                const dir = k.rot + k.vein;
                const dmg = clamp(1 - k.hp / k.maxHp, 0, 1);
                const fuse = k.state === 'fuse';
                const burnt = fuse ? 1 - clamp(k.fuse / FUSE, 0, 1) : 0;
                const beat = fuse ? (calm() ? 0.8 : 0.5 + 0.5 * Math.sin(burnt * burnt * 46)) : k.volatile ? wave(0.55, k.rot) : 0;
                K.toScene(k.x, k.y, root3.position);
                if (fuse && !calm()) {
                    root3.position.x += Math.sin(K.time * 71) * k.r * 0.03 * burnt;
                    root3.position.z += Math.cos(K.time * 93) * k.r * 0.03 * burnt;
                }
                root3.rotation.y = dir + Math.PI / 2;       // the vein of the model looks along +z
                root3.scale.setScalar(k.r * rec.unit * (fuse ? 1 + 0.04 * beat * burnt : 1));
                rec.flash = Math.max(0, rec.flash - dt / 0.13);
                rec.lit = Math.max(0, rec.lit - dt / 0.3);
                const u = rec.mat.userData.u;
                u.uDmg.value = dmg;
                u.uGlow.value = (0.5 + 0.55 * dmg + 1.1 * rec.lit + 0.1 * wave(0.22, k.vein) + (k.volatile ? 0.3 * beat - 0.12 : 0)) * (K.srgb() ? 0.66 : 1);
                u.uHeat.value = fuse ? 0.25 + 0.75 * beat : k.volatile ? 0.16 * beat : 0;
                u.uFlash.value = rec.flash;
                // the light of the vein: a soft glow near by, and from far away the colour that tells what is inside
                const nearBy = smooth(2600, 500, d);
                glow(k.x + Math.cos(dir) * k.r * 0.86, k.y + Math.sin(dir) * k.r * 0.86, k.r * 0.6, k.r * (2.3 + 1.2 * rec.lit) * (2 - nearBy), look.glow, 0.06 + 0.1 * dmg + 0.7 * rec.lit + 0.4 * (1 - nearBy));
                if (k.volatile) glow(k.x, k.y, 0, k.r * (fuse ? 5 + 2 * burnt : 4.2), HOT, fuse ? 0.14 + 0.36 * beat : 0.05 + 0.08 * beat);
                if (fuse) {
                    zone(Z.WARN, k.x, k.y, REACH, HOT, { h: -3, k: burnt, a: 0.65 + 0.45 * beat });
                    zone(Z.WALL, k.x, k.y, REACH, HOT, { h: -3, tall: 26, a: 0.12 + 0.2 * beat });
                    if (K.time > rec.tick) {
                        rec.tick = K.time + 0.05;
                        burst('sparks', k.x, k.y, 2 + 4 * burnt, { r: k.r * 0.6, speed: 150, color: '#ff9a4a', h: k.r * 0.4 });
                    }
                }
                if (!cut && (dmg > 0.35 || fuse) && !cuts.has(rec.prop)) { cut = true; piecesOf(rec); }
            });
            rocks.forEach((rec, id) => { if (rec.alive !== K.time && !list.some((k) => k.id === id)) { undress(rec); rocks.delete(id); } });
        }

        // A rock falls apart: its ten pieces fly off along their own direction and tumble, with dust, chips and sparks between them.
        function shatter(ev, blast) {
            const rec = rocks.get(ev.id);
            const look = ST.propArt.rockLook(rec && rec.rock ? rec.rock : { kind: ev.kind, volatile: blast });
            const pieces = rec && rec.geo ? piecesOf(rec) : null;
            if (pieces) {
                const k = rec.rock;
                const mat = rec.mat;
                const yaw = k.rot + k.vein + Math.PI / 2;
                const holder = new T.Group();
                K.toScene(k.x, k.y, holder.position);
                holder.rotation.y = yaw;
                holder.scale.setScalar(k.r);
                const list = [];
                pieces.forEach((p, i) => {
                    if (few() < 0.5 && i % 2) return;
                    const m = new T.Mesh(p.geo, mat);
                    m.scale.setScalar(rec.unit);
                    m.position.set(p.c[0], p.c[1], p.c[2]);
                    holder.add(m);
                    const v = (blast ? 3.3 : 1.25) * (0.75 + Math.random() * 0.6);
                    list.push({
                        m: m, c: p.c, vx: p.c[0] * v * 1.5, vy: p.c[1] * v * 0.9, vz: p.c[2] * v * 1.5,
                        ax: new T.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(), w: (0.6 + Math.random() * 1.6) * (blast ? 2.4 : 1)
                    });
                });
                mat.userData.u.uDmg.value = 0.55;
                mat.userData.u.uPiece.value = 1;
                scene.add(holder);
                shards.push({ holder: holder, list: list, mat: mat, x: k.x, y: k.y, age: 0, dur: blast ? 1.7 : 2.1, blast: blast });
                rec.mat = null;
                drop(rec.inst.root);
                rec.inst.dispose();
                rec.inst = null;
                rocks.delete(ev.id);
            }
            const r = ev.r;
            burst('smoke', ev.x, ev.y, blast ? 26 : 18, { r: r * 0.7, size: r * 0.16, grow: r * 0.34, color: blast ? '#4c3830' : '#7d7166' });
            burst('debris', ev.x, ev.y, blast ? 34 : 24, { r: r * 0.5, speed: blast ? 260 : 100, size: r * 0.035, color: '#8d8074' });
            burst('sparks', ev.x, ev.y, blast ? 90 : 42, { r: r * 0.5, speed: blast ? 420 : 190, size: 1.5, color: look.glow });
            emit({ x: ev.x, y: ev.y, life: blast ? 0.5 : 0.32, size: r * (blast ? 8 : 4.2), color: blast ? '#ffa050' : look.glow, frame: 2, add: true, bright: calm() ? 0.8 : 2, drag: 0 });
            if (blast) {
                const reach = Number(ev.reach) || REACH;
                ring(Z.SHOCK, ev.x, ev.y, reach / 0.94, 0.55, '#ffb070', 0, 1.6);
                ring(Z.SHOCK, ev.x, ev.y, reach / 0.94, 0.85, HOT, 0.08, 1);
                boom(ev.x, ev.y, r * 2.4);
                for (let i = 0; i < 3; i++) queue.push({ at: K.time + 0.09 + i * 0.08, x: ev.x + Math.cos(i * 2.1 + r) * r * 1.6, y: ev.y + Math.sin(i * 2.1 + r) * r * 1.6, r: r * 1.5 });
                flash(ev.x, ev.y, 90, 0.45);
                K.shake(clamp(900 / Math.max(60, far(ev.x, ev.y)), 0, 5));
            } else {
                ring(Z.SHOCK, ev.x, ev.y, r * 2.5, 0.45, look.glow, 0, 0.8);
                flash(ev.x, ev.y, 26, 0.25);
            }
        }
        function boom(x, y, r) { const fx = K.parts.fx; if (fx && fx.onEvent) fx.onEvent({ type: 'blast', x: x, y: y, r: r }); }

        function updateShards(dt) {
            for (let i = shards.length - 1; i >= 0; i--) {
                const s = shards[i];
                s.age += dt;
                if (s.age >= s.dur) { drop(s.holder); freeMat(s.mat); shards.splice(i, 1); continue; }
                K.toScene(s.x, s.y, s.holder.position);
                const slow = (1 - Math.exp(-1.1 * s.age)) / 1.1;
                const size = 1 - smooth(0.6, 1, s.age / s.dur);
                s.mat.userData.u.uHeat.value = Math.max(0, 1 - s.age / 0.8) * (s.blast ? 0.9 : 0.4);
                s.mat.userData.u.uGlow.value = 0.6 + 0.8 * Math.max(0, 1 - s.age / 0.7);
                s.mat.userData.u.uFlash.value = 0;
                s.list.forEach((p) => {
                    p.m.position.set(p.c[0] + p.vx * slow, p.c[1] + p.vy * slow, p.c[2] + p.vz * slow);
                    p.m.quaternion.setFromAxisAngle(p.ax, p.w * s.age);
                    p.m.scale.setScalar(Math.max(0.001, size) * s.mat.userData.u.uUnit.value);
                });
            }
        }

        function onRock(ev) {
            const rec = rocks.get(ev.id);
            if (ev.state === 'break' || ev.state === 'blast') { shatter(ev, ev.state === 'blast'); return; }
            if (ev.state !== 'hit' || !rec || !rec.rock) return;
            const k = rec.rock;
            const look = ST.propArt.rockLook(k);
            const a = Math.atan2(ev.y - k.y, ev.x - k.x);
            const h = ev.vein ? k.r * 0.3 : 2;
            rec.flash = 1;
            if (ev.vein) rec.lit = 1;
            burst('sparks', ev.x, ev.y, ev.vein ? 16 : 7, { dir: a, arc: 2.1, r: 2, h: h, speed: ev.vein ? 210 : 130, size: ev.vein ? 1.5 : 1, color: ev.vein ? look.glow : '#ffd9a4' });
            burst('debris', ev.x, ev.y, ev.vein ? 3 : 2, { dir: a, arc: 1.8, r: 2, h: h, speed: 55, size: 0.45, color: '#9a8c7e' });
            burst('smoke', ev.x, ev.y, 1, { dir: a, arc: 1.2, r: 2, h: h, size: 0.9, grow: 9, color: '#8b7d70' });
            emit({ x: ev.x, y: ev.y, h: h, life: ev.vein ? 0.2 : 0.11, size: ev.vein ? 30 : 14, color: ev.vein ? look.glow : '#ffe2b4', frame: 2, add: true, bright: 2, drag: 0 });
        }

        // ---- the whale ---------------------------------------------------------------------------------------------------------------
        function dropWhale() {
            if (!whale) return;
            if (whale.inst) { drop(whale.inst.root); whale.inst.dispose(); }
            if (whale.mat) freeMat(whale.mat);
            whale = null;
        }
        let whaleLen = '1.0';
        function whaleMaterial(base) {
            const m = base.clone();
            m.roughness = 0.62;
            m.userData.u = { uT: { value: 0 }, uGlow: { value: 1 } };
            m.onBeforeCompile = (s) => {
                Object.assign(s.uniforms, m.userData.u);
                s.vertexShader = '#define LEN ' + whaleLen + '\n' + WHALE_BEND + '\n' + s.vertexShader
                    .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + WHALE_NORMAL).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + WHALE_POS);
                s.fragmentShader = 'uniform float uT;\nuniform float uGlow;\nvarying vec3 vWh;\n' + NOISE + '\n' + s.fragmentShader
                    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + WHALE_LIGHT);
            };
            m.customProgramCacheKey = () => 'stt-wonder-whale';
            mats.add(m);
            return m;
        }
        function dressWhale() {
            const inst = ST.models.propInstance('whale');
            if (!inst) return;
            if (!inst.real) { inst.dispose(); return; }
            whale.inst = inst;
            whaleLen = (2 * inst.radius).toFixed(2);
            inst.root.traverse((o) => {
                if (!o.isMesh) return;
                if (!whale.mat) whale.mat = whaleMaterial(Array.isArray(o.material) ? o.material[0] : o.material);
                o.material = whale.mat;
                o.frustumCulled = false;
            });
            scene.add(inst.root);
        }
        function updateWhale(world) {
            const P = ST.propArt;
            const w = P.whale ? P.whale(sim, world) : null;
            count.whale = 0;
            if (!w || far(w.x, w.y) > SEE) { dropWhale(); return; }
            if (!whale) whale = { inst: null, mat: null };
            if (!whale.inst) dressWhale();
            const back = (1 - alpha) / 60 * P.WHALE.SPEED;
            const x = w.x - Math.cos(w.heading) * back;
            const y = w.y - Math.sin(w.heading) * back;
            const t = calm() ? 0 : w.t;
            const L = P.WHALE.LENGTH;
            const h = -P.WHALE.DEPTH + (calm() ? 0 : 14 * Math.sin(t * 0.13));
            const breath = calm() ? 0.5 : 0.5 + 0.5 * Math.sin(w.t * 0.75);
            const come = clamp(w.t / 2.5, 0.02, 1);
            zone(Z.MIST, x, y, L * 1.5, '#4638c8', { h: h - 46, a: (0.2 + 0.1 * breath) * come, b: 3 });
            const there = !!whale.inst && prime('whale', whale.inst.root, whaleMaterial);
            if (whale.inst) whale.inst.root.visible = there;
            if (!there) { count.standIns++; return; }
            count.whale = 1;
            const o = whale.inst.root;
            K.toScene(x, y, o.position, h);
            o.rotation.set(calm() ? 0 : -0.05 * Math.cos(t * 0.13), w.heading + Math.PI / 2, calm() ? 0.1 : 0.1 + 0.16 * Math.sin(t * 0.21), 'YXZ');
            o.scale.setScalar(L / (2 * whale.inst.radius) * (0.4 + 0.6 * smooth(0, 1, come)));
            whale.mat.userData.u.uT.value = t;
            whale.mat.userData.u.uGlow.value = 0.85 + 1.15 * breath;
            const n = Math.round(34 * few());
            const ux = Math.cos(w.heading);
            const uy = Math.sin(w.heading);
            for (let i = 0; i < n; i++) {
                const ph = calm() ? (i * 0.618) % 1 : (w.t * 0.055 + i * 0.618) % 1;
                const b = L * (0.36 + 0.95 * ph);
                const side = L * (0.05 + 0.24 * ph) * Math.sin(i * 1.7 + ph * 3);
                glow(x - ux * b - uy * side, y - uy * b + ux * side, h + 26 * Math.sin(i * 1.1 + ph * 4), 7 + 11 * ((i * 0.37) % 1), i % 3 ? '#7fe6ff' : '#c79bff', 0.9 * Math.sin(Math.PI * ph) * come);
            }
        }

        // ---- lairs ----------------------------------------------------------------------------------------------------------------------
        function dropNest() {
            if (nest) nest.items.forEach((it) => { if (it.inst) { drop(it.inst.root); it.inst.dispose(); } });
            nest = null;
        }
        function updateNest() {
            const L = sim && sim.lair;
            count.lair = 0;
            const plan = L && far(L.x, L.y) < SEE && ST.propArt.lairNest ? ST.propArt.lairNest(sim) : null;
            if (!plan) { dropNest(); return; }
            if (!nest || nest.key !== plan.key) { dropNest(); nest = { key: plan.key, items: plan.pieces.map((p) => ({ p: p, inst: null })) }; }
            const dead = L.state === 'dead';
            const t = calm() ? 0 : clock();
            nest.items.forEach((it) => {
                const p = it.p;
                if (!it.inst || (!it.inst.real && ST.models.prop(p.prop).real)) {
                    if (it.inst) { drop(it.inst.root); it.inst.dispose(); }
                    it.inst = ST.models.propInstance(p.prop, p.node || undefined);
                    if (!it.inst) return;
                    scene.add(it.inst.root);
                }
                count.lair++;
                if (!it.inst.real) count.standIns++;
                const o = it.inst.root;
                K.toScene(p.x, p.y, o.position, p.h);
                o.rotation.set(p.tilt, p.rot + p.spin * t, 0, 'YXZ');
                o.scale.setScalar(p.r / (it.inst.radius || 1));
            });
            zone(Z.MIST, L.x, L.y, L.r * 1.5, plan.glow, { h: -120, a: dead ? 0.07 : 0.2 + 0.04 * wave(0.12), b: 1 });
            if (dead) return;
            const quick = L.state === 'awake' ? 1.1 : 0.32;
            plan.lamps.forEach((l) => glow(l.x, l.y, l.h, l.size * 2.6, plan.glow, 0.35 + 0.8 * Math.pow(wave(quick, l.phase * TAU), 2)));
        }

        // ---- the tricks of the legends --------------------------------------------------------------------------------------------------
        function legendGlow() { const n = ST.propArt.lairNest ? ST.propArt.lairNest(sim) : null; return n ? n.glow : '#ffb050'; }

        function updateTricks() {
            const L = sim && sim.lair;
            if (!L || L.state !== 'awake') return;
            const k = L.trick;
            const color = legendGlow();
            const e = L.ent ? sim.ents.find((o) => o.id === L.ent) : null;
            const at = e && e.hp > 0 ? K.entPos(L.ent) || { x: e.x, y: e.y, r: 24, heading: e.heading } : null;
            if (L.legend === 'sszil') brood(L, k, color);
            if (!k || !at) return;
            const left = k.until - clock();
            if (L.legend === 'rustjaw') {
                const wide = at.r + 12;
                const warn = k.phase === 'warn';
                const half = k.r / 2;
                zone(Z.LANE, k.x + Math.cos(k.a) * half, k.y + Math.sin(k.a) * half, half, color, {
                    h: -4, turn: k.a, sy: wide, k: warn ? 1 - clamp(left, 0, 1) : 1, b: k.r / wide, a: warn ? 1 + 0.5 * wave(4) : 0.9 * clamp(left / 1.6, 0, 1)
                });
                if (!warn && K.time > fireAt) {
                    fireAt = K.time + 0.022;
                    const b = at.r * 0.9;
                    emit({ x: at.x - Math.cos(at.heading) * b, y: at.y - Math.sin(at.heading) * b, vx: -e.vx * 0.1, vy: -e.vy * 0.1, life: 0.7, size: at.r * 1.5, grow: -at.r, color: Math.random() < 0.4 ? '#ffd27a' : color, frame: 2, add: true, bright: 1.6 });
                    burst('sparks', at.x, at.y, 3, { r: at.r * 0.5, dir: at.heading + Math.PI, arc: 0.9, speed: 260, color: '#ffb060' });
                }
            } else if (L.legend === 'iikra') {
                const warn = k.phase === 'warn';
                const f = warn ? 1 - clamp(left / 1.8, 0, 1) : 1;
                const a = warn ? 0.75 + 0.45 * wave(3) : clamp(left / 0.5, 0, 1) * 1.1;
                zone(Z.STORM, k.x, k.y, k.r / 0.985, color, { h: -6, k: warn ? 0 : 1, b: f, a: a });
                zone(Z.WALL, k.x, k.y, k.r, color, { h: -6, tall: warn ? 30 + 50 * f : 120, a: (warn ? 0.22 : 0.34) * a });
                if (!warn && !calm()) {
                    for (let i = 0; i < 3; i++) {
                        const p = Math.random() * TAU;
                        const d = k.r * Math.sqrt(Math.random());
                        emit({ x: k.x + Math.cos(p) * d, y: k.y + Math.sin(p) * d, h: Math.random() * 40, vx: -Math.sin(p) * 160, vy: Math.cos(p) * 160, vh: -14, life: 0.8, size: 2.6, color: '#dff3ff', frame: 1, add: true, bright: 1.4 });
                    }
                }
            } else if (L.legend === 'vesper') {
                const r = at.r;
                const t = calm() ? 0 : clock();
                zone(Z.HALO, at.x, at.y, r * 2.4, color, { h: 1, a: 0.62 + 0.25 * wave(0.8) });
                for (let i = 0; i < 3; i++) {
                    const a = t * 1.3 + i * TAU / 3;
                    const x = at.x + Math.cos(a) * r * 1.75;
                    const y = at.y + Math.sin(a) * r * 1.75;
                    const p = a * 0.4 + i * 2 + Math.floor(t * 3) * 0.7;
                    glow(x, y, 6, r * 0.9, color, 0.7);
                    for (let j = 1; j < 7; j++) glow(x + (at.x + Math.cos(p) * r * 0.5 - x) * j / 7, y + (at.y + Math.sin(p) * r * 0.5 - y) * j / 7, 6, r * 0.2, '#fff3cf', 0.8);
                }
                for (let i = 0; i < 16; i++) {
                    const ph = (t * 0.6 + i * 0.618) % 1;
                    const a = i * 2.4 + t * 0.3;
                    glow(at.x + Math.cos(a) * r * (3.6 - 3 * ph), at.y + Math.sin(a) * r * (3.6 - 3 * ph), 30 * (1 - ph), r * 0.26, color, 0.9 * Math.sin(Math.PI * ph));
                }
            } else if (L.legend === 'kettle') {
                sim.ents.forEach((o) => {
                    if (!o.flags.legendMate || !(o.hp > 0) || o.flags.fleeing) return;
                    const b = K.entPos(o.id) || o;
                    const n = 12;
                    for (let j = 0; j < n; j++) {
                        const f = (j + (calm() ? 0 : (clock() * 1.4) % 1)) / n;
                        glow(at.x + (b.x - at.x) * f, at.y + (b.y - at.y) * f, 3, 8, color, 0.75);
                    }
                    glow(b.x, b.y, 0, 70, color, 0.35);
                });
            } else if (L.legend === 'abbot') {
                if (K.time > wispAt) {
                    wispAt = K.time + 0.24;
                    emit({ x: e.x, y: e.y, h: 4, vh: 9, life: 1.6, size: 20, grow: 10, color: color, frame: 2, add: true, bright: 0.55, drag: 0 });
                }
                if (left < 1.4) glow(e.x, e.y, 6, 40 + 150 * (1.4 - left), color, 0.9 * (1 - left / 1.4) * (0.6 + 0.4 * wave(5)));
            }
        }
        function brood(L, k, color) {
            if (k) {
                zone(Z.BROOD, k.x, k.y, k.r / 0.97, color, { h: -4, k: 0.6, a: 1.4 });
                zone(Z.BROOD, k.x, k.y, k.r * (0.15 + 0.85 * clamp((k.until - clock()) / 1.5, 0, 1)), '#f3d9ff', { h: -4, k: 1, a: 0.7 });
                zone(Z.WALL, k.x, k.y, k.r, color, { h: -4, tall: 26, a: 0.6 });
            }
            const r = ST.legends.TRICKS.sszil.TRIGGER;
            sim.shots.forEach((m) => {
                if (m.kind !== 'mine' || m.owner !== L.ent || !(m.hp > 0)) return;
                zone(Z.BROOD, m.x, m.y, r / 0.97, color, { h: -4, k: m.armed ? 1 : 0.4, a: m.armed ? 0.9 + 0.5 * wave(1.4, m.id) : 0.6 });
                glow(m.x, m.y, 0, 30, color, 0.8 + 0.4 * wave(1.4, m.id));
            });
        }

        function onLegend(ev) {
            const color = legendGlow();
            const x = ev.x;
            const y = ev.y;
            const soft = calm() ? 0.45 : 1;
            const shake = clamp(1500 / Math.max(200, far(x, y)), 0, 4);
            if (ev.state === 'spawn') {
                // the entrance: space tears open in a pillar of light, three rings run over the plane
                ring(Z.PILLAR, x, y, 26, 1.5, color, 0, 1.1 * soft, 620);
                ring(Z.SHOCK, x, y, 460, 0.95, color, 0, 1.5);
                ring(Z.SHOCK, x, y, 340, 1, '#ffffff', 0.18, 0.8);
                ring(Z.SHOCK, x, y, 540, 1.4, color, 0.42, 0.9);
                emit({ x: x, y: y, life: 1.6, size: 330, grow: 60, color: color, frame: 2, add: true, bright: 1.6 * soft, drag: 0 });
                emit({ x: x, y: y, life: 1.1, size: 420, color: '#ffffff', frame: 8, add: true, bright: 0.9 * soft, drag: 0 });
                burst('sparks', x, y, 90, { r: 20, speed: 420, size: 1.6, color: color });
                K.spawn('warp', { x: x, y: y, r: 40 });
                flash(x, y, 80 * soft, 1.2);
                K.shake(shake);
            } else if (ev.state === 'down') {
                ring(Z.SHOCK, x, y, 400, 0.9, '#ffffff', 0, 1.4);
                ring(Z.SHOCK, x, y, 560, 1.3, color, 0.26, 1.5);
                ring(Z.SHOCK, x, y, 740, 1.8, color, 0.72, 1);
                ring(Z.PILLAR, x, y, 16, 2.4, color, 0.2, 0.75 * soft, 900);
                emit({ x: x, y: y, life: 3, size: 340, grow: 40, color: color, frame: 2, add: true, bright: 0.9 * soft, drag: 0 });
                emit({ x: x, y: y, life: 0.9, size: 520, color: '#ffffff', frame: 8, add: true, bright: 0.8 * soft, drag: 0 });
                burst('sparks', x, y, 160, { r: 24, speed: 460, size: 2, color: color });
                burst('debris', x, y, 60, { r: 24, speed: 190, size: 1.5 });
                [[0.12, 24, 40], [0.33, -36, 20], [0.56, 14, -38], [0.86, -10, -8]].forEach((b) => queue.push({ at: K.time + b[0], x: x + b[1], y: y + b[2], r: 62 }));
                flash(x, y, 130 * soft, 1.4);
                K.shake(shake * 1.4);
            } else if (ev.state === 'warn') {
                ring(Z.SHOCK, x, y, 130, 0.42, color, 0, 1.2);
                ring(Z.SHOCK, x, y, 130, 0.42, color, 0.22, 1);
            } else if (ev.state === 'trick' && ev.trick === 'kettle' && ev.on) {
                [0, 0.24, 0.48].forEach((w) => ring(Z.SHOCK, x, y, 760, 1.15, color, w, 1.2 - w));
                emit({ x: x, y: y, life: 0.9, size: 200, color: color, frame: 2, add: true, bright: 1.4 * soft, drag: 0 });
            } else if (ev.state === 'trick' && ev.trick === 'abbot') {
                if (!ev.on) {
                    ring(Z.SHOCK, x, y, 260, 0.7, color, 0, 1.6);
                    ring(Z.PILLAR, x, y, 16, 0.8, color, 0, 1.2 * soft, 260);
                    burst('sparks', x, y, 50, { r: 14, speed: 260, color: color });
                }
                emit({ x: x, y: y, life: 0.8, size: 170, grow: ev.on ? -180 : 30, color: color, frame: 2, add: true, bright: 1.7 * soft, drag: 0 });
            }
        }

        function updateRings(dt) {
            for (let i = rings.length - 1; i >= 0; i--) {
                const g = rings[i];
                g.age += dt;
                if (g.age < 0) continue;
                if (g.age >= g.dur) { rings.splice(i, 1); continue; }
                const f = g.age / g.dur;
                if (g.mode === Z.PILLAR) zone(g.mode, g.x, g.y, g.r * (1 - 0.75 * f), g.color, { h: -g.tall / 2, tall: g.tall, a: g.a * Math.pow(1 - f, 1.5) });
                else zone(g.mode, g.x, g.y, g.r, g.color, { h: -2, k: 1 - Math.pow(1 - f, 2.4), a: g.a });
            }
            for (let i = queue.length - 1; i >= 0; i--) if (K.time >= queue[i].at) { const b = queue.splice(i, 1)[0]; boom(b.x, b.y, b.r); }
            for (let i = flashes.length - 1; i >= 0; i--) {
                const f = flashes[i];
                f.age += dt;
                if (f.age >= f.dur) { freeFlash(f); flashes.splice(i, 1); continue; }
                f.light.intensity = f.peak * Math.pow(1 - f.age / f.dur, 1.6);
                K.toScene(f.x, f.y, f.light.position, 24);
            }
        }

        function clear() {
            rocks.forEach(undress);
            rocks.clear();
            shards.forEach((s) => { drop(s.holder); freeMat(s.mat); });
            flashes.forEach(freeFlash);
            shards.length = rings.length = queue.length = flashes.length = 0;
            dropWhale();
            dropNest();
        }

        function update(fr) {
            if (gone) return;
            if (fr.sim !== sim) { clear(); sim = fr.sim; }
            nGlow = 0;
            zones.nf = zones.nw = 0;
            count.standIns = 0;
            alpha = fr.alpha;
            if (sim && ST.propArt && ST.propArt.rockLook && ST.models) {
                (fr.events || []).forEach((ev) => {
                    if (!ev || !Number.isFinite(ev.x) || !Number.isFinite(ev.y)) return;
                    if (ev.type === 'rock') onRock(ev);
                    else if (ev.type === 'legend') onLegend(ev);
                });
                updateRocks(fr.dt);
                updateWhale(fr.world);
                updateNest();
                updateTricks();
                updateShards(fr.dt);
                updateRings(fr.dt);
            }
            for (let i = zones.nf; i < zones.flat.length; i++) zones.flat[i].visible = false;
            for (let i = zones.nw; i < zones.wall.length; i++) zones.wall[i].visible = false;
            glowPts.visible = nGlow > 0;
            glowGeo.setDrawRange(0, nGlow);
            if (nGlow) [gPos, gSize, gCol].forEach((a) => { a.clearUpdateRanges(); a.addUpdateRange(0, nGlow * a.itemSize); a.needsUpdate = true; });
            glowMat.uniforms.uSrgb.value = K.srgb();
            glowMat.uniforms.uScale.value = K.size.h * (K.size.dpr || 1) / (2 * Math.tan(K.near.camera.fov * Math.PI / 360));
        }

        return {
            setSystem(spec) {
                clear();
                sim = spec && spec.sim ? spec.sim : null;
                const ids = sim && (sim.field || (sim.info && sim.info.belt)) ? VEINS.slice() : [];
                if (ST.propArt && ST.propArt.whale && sim && ST.propArt.whale(sim, spec.world)) ids.push('whale');
                const plan = sim && ST.propArt && ST.propArt.lairNest ? ST.propArt.lairNest(sim) : null;
                if (plan) plan.pieces.forEach((p) => { if (ids.indexOf(p.prop) < 0) ids.push(p.prop); });
                if (ids.length && ST.models && ST.models.preload) ST.models.preload(ids);
            },
            update: update,
            setTier(next) {
                q = next;
                rocks.forEach((rec) => { if (rec.mat) rec.mat.userData.u.uGrain.value = K.tier === 'low' ? 0.5 : 1; });
            },
            restore() {
                mats.forEach((m) => { m.needsUpdate = true; });
                glowMat.needsUpdate = true;
                zones.flat.concat(zones.wall).forEach((m) => { m.material.needsUpdate = true; });
            },
            stats: () => ({ shown: count.rocks + count.whale + count.lair, standIns: count.standIns, rocks: count.rocks, whale: count.whale, lair: count.lair, glows: nGlow, zones: zones.nf + zones.nw }),
            dispose() {
                if (gone) return;
                clear();
                gone = true;
                cuts.forEach((list) => list.forEach((p) => p.geo.dispose()));
                cuts.clear();
                keepers.forEach((m) => freeMat(m.material));
                keepers.length = 0;
                primed.clear();
                zones.flat.concat(zones.wall).forEach((m) => { drop(m); m.material.dispose(); });
                drop(glowPts);
                [glowGeo, glowMat, flatGeo, wallGeo, zoneMat].forEach((o) => o.dispose());
            }
        };
    }

    ST.view3dWonders = { create };
}(typeof window !== 'undefined' ? window : globalThis));
