/* StarTrader view3d-sky: baked nebula cube, star field, belt dust, the painted clouds in it, lights and flare. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    const parts = ST.view3dParts = ST.view3dParts || {};

    function T3() { return root.AuraDriftThree || null; }

    const TEMPS = [
        { c: '#8fb0ff', w: 2 }, { c: '#b9ccff', w: 2.5 }, { c: '#e4ecff', w: 2.5 }, { c: '#fff4ea', w: 4 },
        { c: '#ffe0b0', w: 3 }, { c: '#ffc48a', w: 2.2 }, { c: '#ff9c6a', w: 1.1 }
    ];
    const STAR_R = 90000;
    /* Decision H4: the 2D picture of a hull is the reference for its colours. The faces that look away from the star get the baked
       environment, a sky/ground hemisphere and a cool fill; together they are sized so that a hull's base colours read about as light
       in 3D as in its sprite in every system, while the star still shades it. */
    const SHIP_ENV = 0.4;
    const SHIP_HEMI = 2.5;
    const SHIP_FILL = 2.6;
    const FLARE_T = [0.4, 0.7, 1.1, 1.5];
    const FLARE_S = [0.12, 0.06, 0.2, 0.09];
    const FLARE_D = 100;
    const HALO = 0.5;           // the wide glow around a star that is far away

    const NEB_VERT = 'varying vec3 vDir;\nvoid main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    /* Hash without sine and without large products (no lattice blocks), quintic blending. Three layers of different scale:
       big warped clouds, ridged filaments inside them and fine wisps; dark dust lanes cut through the bright parts; the
       cool sky-palette colour carries the emission, the warm one shows only in small hot cores; the shader scales these colours
       and never changes them. The last three lines of main undo the black-point offset of the renderer's neutral tone mapping
       (it removes the smallest channel of a dark colour, which would turn a dim nebula into a pure and shifted hue).
       The painted clouds (four pictures and the band of the galaxy) are part of the same shader, so they bend with the same noise,
       share its dust lanes and its brightness cap, and cost nothing per frame. The pictures carry form only: a wide soft alpha
       melts their outline, light above the local mean becomes the glowing rims, and every colour is still a sky-palette colour. */
    const NEB_FRAG = [
        'uniform vec3 uBase; uniform vec3 uCool; uniform vec3 uThird; uniform vec3 uWarm; uniform vec3 uOff; uniform vec3 uBand; uniform float uFine;',
        'uniform sampler2D uP0; uniform sampler2D uP1; uniform sampler2D uP2; uniform sampler2D uP3; uniform sampler2D uPB;',
        'uniform vec4 uPR[4]; uniform vec4 uPU[4]; uniform vec4 uPK[4]; uniform vec3 uBX; uniform vec3 uBZ; uniform vec3 uBK;',
        'varying vec3 vDir;',
        'float h3(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return abs(2.0 * fract((p.x + p.y) * p.z) - 1.0); }',
        'float n3(vec3 x) {',
        '  vec3 i = floor(x); vec3 f = fract(x); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);',
        '  return mix(mix(mix(h3(i), h3(i + vec3(1.0, 0.0, 0.0)), f.x), mix(h3(i + vec3(0.0, 1.0, 0.0)), h3(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),',
        '             mix(mix(h3(i + vec3(0.0, 0.0, 1.0)), h3(i + vec3(1.0, 0.0, 1.0)), f.x), mix(h3(i + vec3(0.0, 1.0, 1.0)), h3(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);',
        '}',
        'mat3 rot = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);',
        'float fbm(vec3 p) {',
        '  float v = 0.0; float a = 0.5;',
        '  for (int i = 0; i < 5; i++) { v += a * n3(p); p = rot * p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; }',
        '  return v / 0.96875;',
        '}',
        'float ridge(vec3 p) {',
        '  float v = 0.0; float a = 0.5;',
        '  for (int i = 0; i < 4; i++) { float n = 1.0 - abs(2.0 * n3(p) - 1.0); v += a * n * n; p = rot * p * 2.11 + vec3(4.3, 2.2, 8.1); a *= 0.5; }',
        '  return v / 0.9375;',
        '}',
        'vec4 pic(int i, vec2 uv, float l) {',
        '  vec4 c = vec4(0.0);',
        '  if (i == 0) c = textureLod(uP0, uv, l); else if (i == 1) c = textureLod(uP1, uv, l);',
        '  else if (i == 2) c = textureLod(uP2, uv, l); else c = textureLod(uP3, uv, l);',
        '  return c;',
        '}',
        'float tone(vec4 c) { return dot(c.rgb, vec3(0.2126, 0.7152, 0.0722)) / max(c.a, 0.02); }',
        '/* x: body light, y: light of the rims, z: how much the cloud hides, w: warm share of its light */',
        'vec4 painted(vec3 e, float tear) {',
        '  vec4 acc = vec4(0.0);',
        '  for (int i = 0; i < 4; i++) {',
        '    vec4 k = uPK[i];',
        '    vec3 ri = uPR[i].xyz; vec3 up = uPU[i].xyz; float f = dot(e, cross(up, ri));',
        '    if (k.x <= 0.0 || f < 0.25) continue;',
        '    vec2 q = vec2(dot(e, ri) / uPR[i].w, dot(e, up) / uPU[i].w) / f;',
        '    if (abs(q.x) > 1.0 || abs(q.y) > 1.0) continue;',
        '    vec2 uv = vec2(0.5 + 0.5 * q.x * k.z, 0.5 - 0.5 * q.y);',
        '    vec4 a = pic(i, uv, k.w); vec4 m = pic(i, uv, k.w + 2.5); vec4 b = pic(i, uv, 5.0);',
        '    float soft = smoothstep(0.10, 0.95, 0.45 * m.a + 0.55 * b.a);',
        '    vec2 ed = 1.0 - smoothstep(vec2(0.80), vec2(1.0), abs(q));',
        '    float cover = a.a * soft * ed.x * ed.y * tear * k.x;',
        '    float l = tone(a); float hp = l - tone(m);',
        '    float form = clamp((l - 0.50) / 0.48, 0.0, 1.0);',
        '    float rim = smoothstep(0.02, 0.22, hp) * 0.7 + pow(form, 5.0) * 0.8;',
        '    acc.x += cover * (0.18 + 0.82 * form * form); acc.y += cover * rim; acc.z = max(acc.z, cover); acc.w += cover * k.y;',
        '    acc.x += 0.10 * b.a * ed.x * ed.y * k.x;',
        '  }',
        '  acc.w /= max(acc.z, 0.001);',
        '  return acc;',
        '}',
        '/* the painted band runs around the sky in two staggered rows of three pictures; one picture is the bright middle of the galaxy */',
        'vec2 bandPic(vec3 e) {',
        '  float t = atan(dot(e, uBX), dot(e, uBZ)) / 2.0943951; float v = asin(clamp(dot(e, uBand), -1.0, 1.0)) / 1.3962634;',
        '  if (abs(v) > 0.5 || uBK.x <= 0.0) return vec2(0.0);',
        '  vec4 a = textureLod(uPB, vec2(fract(t + 0.5), 0.5 - v), uBK.y); vec4 b = textureLod(uPB, vec2(fract(t), 0.5 + v), uBK.y);',
        '  float mid = exp(-t * t * 5.0);',
        '  float la = tone(a); float lb = tone(b);',
        '  return uBK.x * vec2(a.a * (0.25 + 0.75 * la) * mix(0.50, 1.0, mid) + b.a * (0.25 + 0.75 * lb) * 0.50, a.a * smoothstep(0.55, 1.0, la) * mid);',
        '}',
        'void main() {',
        '  vec3 d = normalize(vDir);',
        '  vec3 p = d * 1.25 + uOff;',
        '  vec3 w = vec3(fbm(p * 0.8), fbm(p * 0.8 + vec3(5.2, 1.3, 2.8)), fbm(p * 0.8 + vec3(9.1, 3.7, 7.3)));',
        '  float bd = dot(d, uBand) / 0.42;',
        '  float band = exp(-bd * bd);',
        '  float big = fbm(p + 2.2 * (w - 0.5));',
        '  float cloud = smoothstep(0.46, 0.84, big) * mix(0.45, 1.0, band);',
        '  float fil = ridge(p * 2.4 + 1.7 * (w - 0.5) + vec3(3.0, 1.0, 7.0));',
        '  fil = smoothstep(0.34, 0.80, fil);',
        '  float wis = uFine * ridge(p * 6.5 + 2.4 * (w - 0.5) + vec3(8.0, 2.0, 1.0));',
        '  wis = smoothstep(0.35, 0.9, wis);',
        '  float lane = smoothstep(0.0, 0.17, abs(fbm(p * 3.1 + 1.5 * (w - 0.5) + vec3(2.0, 6.0, 4.0)) - 0.5));',
        '  float lane2 = smoothstep(0.0, 0.09, abs(fbm(p * 7.0 + w + vec3(1.0, 3.0, 5.0)) - 0.5));',
        '  float dust = mix(0.30, 1.0, lane) * mix(0.75, 1.0, lane2);',
        '  float dens = cloud * (0.30 + 0.70 * fil) + 0.30 * wis * cloud * (0.4 + fil) + 0.10 * fil * band * (1.0 - cloud);',
        '  dens = clamp(dens, 0.0, 1.0) * dust;',
        '  float hot = fbm(p * 2.0 + vec3(6.0, 4.0, 2.0));',
        '  float core = pow(dens, 2.5) * smoothstep(0.52, 0.78, hot);',
        '  vec3 cool = mix(uCool, uThird, 0.5 * smoothstep(0.45, 0.8, hot));',
        '  vec3 e = normalize(d + 0.26 * (w - 0.5) + 0.018 * (vec3(fil, wis, lane) - 0.5));',
        '  vec4 pt = painted(e, mix(0.30, 1.0, smoothstep(0.36, 0.60, big)));',
        '  vec2 bp = bandPic(e);',
        '  vec3 col = uBase * (0.8 + 0.4 * big) + uBase * band * 1.8;',
        '  col += cool * dens * 0.16;',
        '  col += cool * 0.08 * dens * dens * fil;',
        '  col += uWarm * 0.26 * core;',
        '  col *= 1.0 - 0.55 * pt.z;',
        '  float wm = clamp(pt.w * (0.35 + 1.1 * smoothstep(0.38, 0.66, hot)), 0.0, 1.0);',
        '  col += mix(cool, uWarm, 0.30 * wm) * pt.x * 0.20 * mix(0.6, 1.0, lane);',
        '  col += mix(cool, uWarm, wm) * pt.y * 0.52 * mix(0.7, 1.0, lane2);',
        '  col += mix(cool, uWarm, 0.28 + 0.40 * bp.y) * (bp.x * 0.17 + bp.y * 0.30) * mix(0.55, 1.0, lane);',
        '  col += (h3(d * 913.0) - 0.5) * 0.0007;',
        '  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));',
        '  col *= min(1.0, (0.15 * (1.0 - exp(-l / 0.15))) / max(l, 0.0001));',
        '  col *= min(1.0, 0.15 / max(l, 0.0001));',
        '  float x = min(col.r, min(col.g, col.b));',
        '  float xs = x < 0.04 ? 0.4 * sqrt(x) : x + 0.04;',
        '  col += xs < 0.08 ? xs - 6.25 * xs * xs : 0.04;',
        '  gl_FragColor = vec4(col, 1.0);',
        '}'
    ].join('\n');

    const STAR_VERT = [
        'attribute vec3 aColor; attribute float aSize; attribute float aPhase;',
        'uniform float uDpr; uniform float uTime; uniform float uTwink;',
        'varying vec3 vC; varying float vS;',
        'void main() {',
        '  float tw = uTwink > 0.5 ? 0.78 + 0.22 * sin(uTime * (1.3 + aPhase * 2.1) + aPhase * 6.28) : 1.0;',
        '  vC = aColor * tw;',
        '  vS = aSize;',
        '  gl_PointSize = aSize * uDpr;',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '}'
    ].join('\x0a');
    /* a crisp core of about one pixel; the few big ones add a soft glow around it */
    const STAR_FRAG = [
        'uniform float uSrgb; varying vec3 vC; varying float vS;',
        'void main() {',
        '  float d = length(gl_PointCoord - 0.5) * 2.0;',
        '  float core = 1.0 - smoothstep(0.0, min(1.0, 2.6 / vS), d);',
        '  float glow = pow(max(0.0, 1.0 - d), 3.2) * clamp((vS - 3.5) / 7.0, 0.0, 1.0) * 0.85;',
        '  float a = clamp(core + glow, 0.0, 1.0);',
        '  vec3 c = uSrgb > 0.5 ? pow(max(vC, vec3(0.0)), vec3(0.4545)) : vC;',
        '  gl_FragColor = vec4(c, a);',
        '}'
    ].join('\x0a');

    function stream(seed, a, b, c) {
        if (ST.rng && typeof ST.rng.stream === 'function') return ST.rng.stream(seed, a, b, c);
        let s = 1;
        const str = String(seed) + a + b + c;
        for (let i = 0; i < str.length; i++) s = (Math.imul(s, 31) + str.charCodeAt(i)) >>> 0;
        const next = function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
        return {
            next: next, range: function (lo, hi) { return lo + (hi - lo) * next(); },
            weighted: function (arr, fn) {
                let tot = 0;
                arr.forEach(function (x) { tot += fn(x); });
                let r = next() * tot;
                for (let i = 0; i < arr.length; i++) { r -= fn(arr[i]); if (r <= 0) return arr[i]; }
                return arr[arr.length - 1];
            }
        };
    }

    function glowCanvas(size) {
        const doc = root.document;
        if (!doc || typeof doc.createElement !== 'function') return null;
        const cv = doc.createElement('canvas');
        cv.width = size;
        cv.height = size;
        const g = cv.getContext('2d');
        if (!g) return null;
        const h = size / 2;
        const gr = g.createRadialGradient(h, h, 0, h, h, h);
        gr.addColorStop(0, 'rgba(255,255,255,1)');
        gr.addColorStop(0.12, 'rgba(255,248,235,0.75)');
        gr.addColorStop(0.35, 'rgba(255,230,200,0.25)');
        gr.addColorStop(1, 'rgba(255,220,180,0)');
        g.fillStyle = gr;
        g.fillRect(0, 0, size, size);
        return cv;
    }

    /* the wide glow of a distant star: a steep, even fall-off without a visible edge */
    function haloCanvas(size) {
        const cv = glowCanvas(size);
        if (!cv) return null;
        const g = cv.getContext('2d'), h = size / 2;
        const gr = g.createRadialGradient(h, h, 0, h, h, h);
        for (let i = 0; i <= 16; i++) gr.addColorStop(i / 16, 'rgba(255,255,255,' + (0.85 * Math.pow(1 - i / 16, 3.4)).toFixed(4) + ')');
        g.clearRect(0, 0, size, size);
        g.fillStyle = gr;
        g.fillRect(0, 0, size, size);
        return cv;
    }

    function ringCanvas(size) {
        const doc = root.document;
        if (!doc || typeof doc.createElement !== 'function') return null;
        const cv = doc.createElement('canvas');
        cv.width = size;
        cv.height = size;
        const g = cv.getContext('2d');
        if (!g) return null;
        const h = size / 2;
        const gr = g.createRadialGradient(h, h, h * 0.55, h, h, h);
        gr.addColorStop(0, 'rgba(255,230,200,0)');
        gr.addColorStop(0.7, 'rgba(255,230,200,0.5)');
        gr.addColorStop(1, 'rgba(255,230,200,0)');
        g.fillStyle = gr;
        g.fillRect(0, 0, size, size);
        return cv;
    }

    function create(K) {
        const mine = new Set();
        let q = K.q;
        let disposed = false;
        let spec = null;
        let cubeRT = null, nebScene = null, nebMesh = null, pmrem = null, envRT = null;
        let skyKey = '';                 // what the cube shows: system, face size, environment, clouds
        let paintOf = null;              // { sys, on }: whether the painted clouds are in this system's sky (decided once, so they never pop in)
        let starPts = null, starKey = '';
        let dust = null, dustMats = null;
        const faces = [];                // the two star meshes, kept from system to system
        let star = null;                 // { mesh, corona, comp, compCorona, lights: [{near, far}], hemi: [near, far], R, sx, sy, color }
        let flash = [];
        let flare = [];
        let flareTex = null;
        let screen = null;
        let baked = false;

        function T() { return K.T || T3(); }
        function own(x) {
            if (x) mine.add(x);
            return x;
        }
        function disown(x) {
            if (!x) return;
            mine.delete(x);
            if (typeof x.dispose === 'function') x.dispose();
        }
        /* 1 while the picture is drawn without the composer (tier without post, or the composer failed): the shaders encode sRGB themselves */
        function srgbFlag() { return typeof K.srgb === 'function' ? K.srgb() : (q && q.post === false ? 1 : 0); }
        function mixHex(a, b, t) { return ST.util && ST.util.mixHex ? ST.util.mixHex(a, b, t) : a; }
        function shadeHex(h, a) { return ST.util && ST.util.shadeHex ? ST.util.shadeHex(h, a) : h; }
        function starColor(cls, fallback) {
            try {
                const c = ST.planetArt && ST.planetArt.starColor ? ST.planetArt.starColor(cls) : null;
                if (c) return c;
            } catch (e) { /* use the system colour */ }
            return fallback || '#fff4ea';
        }
        function lin(hex) {
            const c = new (T().Color)(hex);
            return [c.r, c.g, c.b];
        }
        function freeGeo(g) {
            if (!g) return;
            mine.delete(g);
            g.dispose();
            Object.keys(g.attributes).forEach(function (n) { g.deleteAttribute(n); });
        }
        function removeObj(o) {
            if (o && o.parent) o.parent.remove(o);
        }

        /* The sky of a galaxy has one dense band; it is the same for the nebula and for the star field. */
        function bandOf(t3) {
            const gal = K.galaxy || (spec && spec.galaxy) || {};
            const rng = stream(K.seed, 'sky-band', gal.g === undefined ? 0 : gal.g);
            const tilt = rng.range(-0.55, 0.55);
            const az = rng.range(0, Math.PI * 2);
            return new t3.Vector3(Math.sin(tilt) * Math.cos(az), Math.cos(tilt), Math.sin(tilt) * Math.sin(az)).normalize();
        }
        /* Brightness only: the colour is scaled as a whole (never per channel), so its hue is the one of the sky palette. */
        function unit(c) {
            const m = Math.min(0.30 / Math.max(0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], 1e-4), 1 / Math.max(c[0], c[1], c[2], 1e-4));
            return [c[0] * m, c[1] * m, c[2] * m];
        }
        /* The galaxy palette becomes the sky colours in ST.skyPalette, the same function the 2D sky draws with. */
        function skyColours(pal) {
            const sp = ST.skyPalette ? ST.skyPalette.of(pal) : { base: [8, 10, 22], cool: [58, 95, 255], warm: [255, 150, 60], third: [110, 70, 255] };
            const hex = function (c) {
                return '#' + c.map(function (v) { return (v < 16 ? '0' : '') + Math.round(v).toString(16); }).join('');
            };
            return { base: lin(hex(sp.base)), cool: unit(lin(hex(sp.cool))), warm: unit(lin(hex(sp.warm))), third: unit(lin(hex(sp.third))) };
        }

        // ---- nebula bake ------------------------------------------------------------------------------------
        const PIC_WAIT_MS = [2500, 1200, 250];   // how long a bake waits for the cloud pictures: first system (behind the card), in the tunnel, in the open
        const PIC_W = 1024;              // width of a cloud picture in the bake
        const ENV_FACE = 256;            // the ships' reflections are blurred anyway: their cube stays small

        function vec(a) { return new (T().Vector3)(a[0], a[1], a[2]); }
        function uni3() { return { value: new (T().Vector3)() }; }

        /* The nebula scene, built once: a sphere around the cube cameras. */
        function nebula() {
            const t3 = T();
            if (nebMesh) return nebMesh.material.uniforms;
            nebScene = new t3.Scene();
            const v4 = function () { return { value: [0, 1, 2, 3].map(function () { return new t3.Vector4(); }) }; };
            const mat = own(new t3.ShaderMaterial({
                uniforms: {
                    uBase: uni3(), uCool: uni3(), uThird: uni3(), uWarm: uni3(), uOff: uni3(), uBand: uni3(), uFine: { value: 1 },
                    uP0: { value: null }, uP1: { value: null }, uP2: { value: null }, uP3: { value: null }, uPB: { value: null },
                    uPR: v4(), uPU: v4(), uPK: v4(), uBX: uni3(), uBZ: uni3(), uBK: uni3()
                },
                vertexShader: NEB_VERT, fragmentShader: NEB_FRAG, side: t3.BackSide, depthWrite: false, depthTest: false
            }));
            nebMesh = new t3.Mesh(own(new t3.SphereGeometry(5, 48, 32)), mat);
            nebMesh.frustumCulled = false;
            nebScene.add(nebMesh);
            return mat.uniforms;
        }
        function faceSize() {
            const cap = K.renderer.capabilities && K.renderer.capabilities.maxCubemapSize ? K.renderer.capabilities.maxCubemapSize : 1024;
            return Math.max(64, Math.min(q.skyFace | 0 || 512, cap));
        }
        function sysId() { return (K.system || (spec && spec.system) || {}).id || 'sys'; }

        /* Everything the bake needs, built without drawing: the cube target, the nebula scene and its uniforms. Null when it cannot be baked. */
        function bakeSetup() {
            const t3 = T();
            if (!t3 || !K.renderer || !spec) return null;
            const rng = stream(K.seed, 'sky', sysId());
            const pal = K.palette || { a: '#4a6fa5', b: '#c9783a', c: '#f4e3b8', sky: '#05060a' };
            const off = [rng.range(-9, 9), rng.range(-9, 9), rng.range(-9, 9)];
            const band = bandOf(t3);
            const face = faceSize();
            const target = new t3.WebGLCubeRenderTarget(face, { type: t3.HalfFloatType });
            const u = nebula();
            const sc = skyColours(pal);
            const base = sc.base, cool = sc.cool, warm = sc.warm, third = sc.third;
            u.uBase.value.set(base[0] * 0.8, base[1] * 0.8, base[2] * 0.8);
            u.uCool.value.set(cool[0], cool[1], cool[2]);
            u.uThird.value.set(third[0], third[1], third[2]);
            u.uWarm.value.set(warm[0], warm[1], warm[2]);
            u.uOff.value.set(off[0], off[1], off[2]);
            u.uBand.value.copy(band);
            u.uFine.value = face >= 512 ? 1 : 0.5;
            u.uPK.value.forEach(function (k) { k.set(0, 0, 1, 0); });
            u.uBK.value.set(0, 0, 0);
            return { t3: t3, pal: pal, u: u, face: face, band: band, target: target, tex: [] };
        }
        function bakeFail(b) {
            baked = false;
            skyKey = '';
            K.far.scene.background = new b.t3.Color(b.pal.sky);
        }

        /* Which pictures this tier paints: two clouds on low, three and the band on medium, all four and the band above. */
        function paintPlan(face) {
            const V2 = ST.view2dSky;
            if (!V2 || typeof V2.paint !== 'function' || !ST.art || typeof ST.art.image !== 'function') return null;
            const gal = K.galaxy || (spec && spec.galaxy) || {};
            const all = V2.paint(K.seed, gal.g === undefined ? 0 : gal.g);
            const spots = all.spots.slice(0, face >= 1024 ? 4 : face >= 512 ? 3 : 2);
            const ids = spots.map(function (p) { return p.pic; });
            if (face >= 512) ids.push(all.band.pic);
            return { ids: ids, spots: spots, band: face >= 512 ? all.band : null };
        }
        /* The pictures of the plan once all of them are decoded; null when they do not arrive in time (they go on loading and are
           there for the next system). A picture that is not in the atlas is not waited for. */
        function picturesOf(plan, alive) {
            if (!plan || (paintOf && paintOf.sys === sysId() && !paintOf.on)) return Promise.resolve(null);
            const tunnel = !!(K.parts && K.parts.hyper && K.parts.hyper.active);
            const until = Date.now() + PIC_WAIT_MS[!baked ? 0 : tunnel ? 1 : 2];
            const look = function () {
                if (!alive()) return null;
                const imgs = plan.ids.map(function (id) { return ST.art.image(id); });
                if (imgs.every(Boolean)) return imgs;
                const lost = typeof ST.art.ready === 'function' && ST.art.ready() && plan.ids.some(function (id) {
                    const sh = ST.art.sheet(id);
                    return !sh || sh.state === 'error';
                });
                if (lost || Date.now() > until || !K.yieldNow) return null;
                return K.yieldNow().then(look);
            };
            return Promise.resolve(look());
        }
        /* One picture as a texture (raw values, premultiplied, so its mip levels blend correctly at the rim of a cloud). It goes
           through a canvas of the size the cube can show: the upload of an image element is decoded again and holds the page for 30 ms. */
        function pictureTexture(b, img) {
            const cv = root.document.createElement('canvas');
            cv.width = PIC_W;
            cv.height = Math.round(PIC_W / 1.5);
            const g = cv.getContext('2d');
            g.imageSmoothingQuality = 'high';
            g.drawImage(img, 0, 0, cv.width, cv.height);
            const tex = new b.t3.CanvasTexture(cv);
            tex.flipY = false;
            tex.premultiplyAlpha = true;
            tex.generateMipmaps = true;
            tex.minFilter = b.t3.LinearMipmapLinearFilter;
            tex.magFilter = b.t3.LinearFilter;
            tex.needsUpdate = true;
            b.tex.push(tex);
            return tex;
        }
        /* Places the clouds: a tangent plane on the sky for each, turned by its roll. */
        function placeClouds(b, plan) {
            const names = ['uP0', 'uP1', 'uP2', 'uP3'];
            plan.spots.forEach(function (p, i) {
                const f = vec([Math.cos(p.el) * Math.sin(p.az), Math.sin(p.el), Math.cos(p.el) * Math.cos(p.az)]);
                const up0 = vec([0, 1, 0]).addScaledVector(f, -f.y).normalize();
                const ri0 = f.clone().cross(up0);
                const up = up0.clone().multiplyScalar(Math.cos(p.roll)).addScaledVector(ri0, Math.sin(p.roll));
                const ri = ri0.clone().multiplyScalar(Math.cos(p.roll)).addScaledVector(up0, -Math.sin(p.roll));
                const w = Math.tan(p.width / 2);
                b.u[names[i]].value = b.tex[i];
                b.u.uPR.value[i].set(ri.x, ri.y, ri.z, w);
                b.u.uPU.value[i].set(up.x, up.y, up.z, w / 1.5);
                b.u.uPK.value[i].set(p.gain, p.warm, p.flip ? -1 : 1, Math.max(0, Math.log2(PIC_W / (w * b.face))));
            });
            if (plan.band) {
                const bz = vec([Math.sin(plan.band.az), 0, Math.cos(plan.band.az)]);
                bz.addScaledVector(b.band, -bz.dot(b.band)).normalize();
                b.u.uBZ.value.copy(bz);
                b.u.uBX.value.copy(b.band).cross(bz);
                b.u.uBK.value.set(plan.band.gain, Math.max(0, Math.log2(1024 / b.face)), 0);
                b.u.uPB.value = b.tex[b.tex.length - 1];
            }
        }

        /* The bake in slices: the shader is linked in parallel (compileAsync), the pictures, the six faces and the environment
           follow in separate turns, so no frame waits for the whole sky. It draws into a new cube and swaps it in when it is
           complete; the old sky stays in the picture until then. busy counts the bakes that are still running; a newer call or
           dispose stops the older one. */
        let bakeTok = 0;
        let bakeBusy = 0;
        function bakeSliced() {
            const face = T() && K.renderer && spec ? faceSize() : 0;
            const key = [K.seed, sysId(), face, q.env ? 1 : 0].join('|');
            if (baked && key === skyKey) return;
            const my = ++bakeTok;
            const alive = function () { return my === bakeTok && !disposed && !!spec; };
            const b = bakeSetup();
            if (!b) return;
            if (!baked) K.far.scene.background = new b.t3.Color(b.pal.sky);
            bakeBusy++;
            const turn = function () { return K.yieldNow ? K.yieldNow() : Promise.resolve(); };
            const gone = {};
            const step = function (fn) { return function (v) { if (!alive()) throw gone; return fn(v); }; };
            /* the faces are heavy for the graphics chip: wait for it without holding the page (a fence polled between turns) */
            const gpuDone = function () {
                const gl = K.renderer && K.renderer.getContext ? K.renderer.getContext() : null;
                if (!gl || typeof gl.fenceSync !== 'function' || typeof gl.clientWaitSync !== 'function') return turn();
                const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
                gl.flush();
                const t0 = Date.now();
                const poll = function () {
                    const st = alive() ? gl.clientWaitSync(fence, 0, 0) : gl.WAIT_FAILED;
                    if (st === gl.ALREADY_SIGNALED || st === gl.CONDITION_SATISFIED || st === gl.WAIT_FAILED || Date.now() - t0 > 4000) {
                        try { gl.deleteSync(fence); } catch (e) { /* gone */ }
                        return Promise.resolve();
                    }
                    return turn().then(poll);
                };
                return turn().then(poll);
            };
            const link = function () {
                /* programs are keyed by the target they draw to: link them for the cube target, not for the canvas */
                const rd = K.renderer;
                if (typeof rd.compileAsync !== 'function' || typeof rd.getRenderTarget !== 'function') return null;
                const prev = rd.getRenderTarget();
                rd.setRenderTarget(b.target);
                try { return Promise.resolve(rd.compileAsync(nebScene, K.far.camera)).catch(function () { return null; }); } finally { rd.setRenderTarget(prev); }
            };
            const draw = function (target, cams, i) {
                const rd = K.renderer, prev = rd.getRenderTarget();
                rd.setRenderTarget(target, i);
                try { rd.render(nebScene, cams.children[i]); } finally { rd.setRenderTarget(prev); }
            };
            const cubeCams = function (target) {
                const c = new b.t3.CubeCamera(1, 10, target);
                c.coordinateSystem = K.renderer.coordinateSystem;
                c.updateCoordinateSystem();
                return c;
            };
            let plan = null, cams = null, small = null;
            let p = Promise.resolve().then(step(function () { plan = paintPlan(b.face); return picturesOf(plan, alive); })).then(step(function (imgs) {
                paintOf = { sys: sysId(), on: !!imgs };
                if (!imgs) return null;
                return imgs.reduce(function (chain, img) {
                    return chain.then(step(function () {
                        const tex = pictureTexture(b, img);
                        if (typeof K.renderer.initTexture === 'function') K.renderer.initTexture(tex);
                        return gpuDone();
                    }));
                }, Promise.resolve()).then(step(function () { placeClouds(b, plan); }));
            })).then(step(link)).then(step(function () { cams = cubeCams(b.target); }));
            for (let i = 0; i < 6; i++) p = p.then(step(function () { draw(b.target, cams, i); return gpuDone(); }));
            p.then(step(function () {
                if (!q.env) return null;
                small = new b.t3.WebGLCubeRenderTarget(ENV_FACE, { type: b.t3.HalfFloatType });
                const c = cubeCams(small);
                for (let i = 0; i < 6; i++) draw(small, c, i);
                return gpuDone();
            })).then(step(function () {
                if (!q.env || pmrem) return null;
                pmrem = new b.t3.PMREMGenerator(K.renderer);
                if (typeof pmrem.compileCubemapShader === 'function') pmrem.compileCubemapShader();
                return turn();
            })).then(step(function () {
                const old = envRT;
                envRT = small ? pmrem.fromCubemap(small.texture) : null;
                K.near.scene.environment = envRT ? envRT.texture : null;
                if (envRT && 'environmentIntensity' in K.near.scene) K.near.scene.environmentIntensity = SHIP_ENV;
                if (old) old.dispose();
                const was = cubeRT;
                cubeRT = b.target;
                b.target = null;
                K.far.scene.background = cubeRT.texture;
                if (was) was.dispose();
                baked = true;
                skyKey = key;
                return gpuDone();
            })).catch(function (e) {
                if (e === gone || !alive()) return;
                bakeFail(b);
                if (root.console && root.console.warn) root.console.warn('view3d-sky: bake failed', e);
            }).then(function () {
                b.tex.forEach(function (x) { x.dispose(); });
                if (alive()) ['uP0', 'uP1', 'uP2', 'uP3', 'uPB'].forEach(function (n) { b.u[n].value = null; });
                if (small) small.dispose();
                if (b.target) b.target.dispose();
                bakeBusy = Math.max(0, bakeBusy - 1);
            });
        }

        // ---- stars ------------------------------------------------------------------------------------------
        function buildStars() {
            const t3 = T();
            const gal = K.galaxy || (spec && spec.galaxy) || {};
            const key = String(gal.g === undefined ? 0 : gal.g) + ':' + (q.stars | 0);
            if (starPts && starKey === key) {
                starPts.material.uniforms.uTwink.value = q.twinkle ? 1 : 0;
                return;
            }
            if (starPts) { removeObj(starPts); freeGeo(starPts.geometry); disown(starPts.material); starPts = null; }
            const n = Math.max(100, q.stars | 0);
            const rng = stream(K.seed, 'stars', gal.g === undefined ? 0 : gal.g);
            const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), ph = new Float32Array(n);
            const cache = TEMPS.map(function (t) { return lin(t.c); });
            /* a share of the stars crowds into the galaxy's dense band (a plane through the sky with a soft falloff) */
            const bn = bandOf(t3);
            const ref = Math.abs(bn.y) < 0.9 ? [0, 1, 0] : [1, 0, 0];
            let ux = bn.y * ref[2] - bn.z * ref[1], uy = bn.z * ref[0] - bn.x * ref[2], uz = bn.x * ref[1] - bn.y * ref[0];
            const ul = Math.hypot(ux, uy, uz) || 1;
            ux /= ul; uy /= ul; uz /= ul;
            const vx = bn.y * uz - bn.z * uy, vy = bn.z * ux - bn.x * uz, vz = bn.x * uy - bn.y * ux;
            for (let i = 0; i < n; i++) {
                let dx, dy, dz;
                const inBand = i % 100 < 38;
                if (inBand) {
                    const a = rng.range(0, Math.PI * 2);
                    const off = (rng.next() + rng.next() + rng.next() - 1.5) * 0.30;
                    const rr = Math.sqrt(Math.max(0.01, 1 - off * off));
                    dx = (Math.cos(a) * ux + Math.sin(a) * vx) * rr + bn.x * off;
                    dy = (Math.cos(a) * uy + Math.sin(a) * vy) * rr + bn.y * off;
                    dz = (Math.cos(a) * uz + Math.sin(a) * vz) * rr + bn.z * off;
                } else {
                    const z = rng.range(-1, 1);
                    const a = rng.range(0, Math.PI * 2);
                    const r = Math.sqrt(1 - z * z);
                    dx = Math.cos(a) * r; dy = z; dz = Math.sin(a) * r;
                }
                pos[i * 3] = dx * STAR_R; pos[i * 3 + 1] = dy * STAR_R; pos[i * 3 + 2] = dz * STAR_R;
                const tc = cache[TEMPS.indexOf(rng.weighted(TEMPS, function (t) { return t.w; }))];
                const k = rng.next();
                /* many faint stars, a thin tail of bright ones, and a handful of big ones with a glow */
                const big = !inBand && k > 0.986;
                const bright = big ? 2.2 : inBand ? 0.42 + 0.9 * k * k * k : 0.5 + 1.9 * Math.pow(k, 4);
                col[i * 3] = tc[0] * bright; col[i * 3 + 1] = tc[1] * bright; col[i * 3 + 2] = tc[2] * bright;
                size[i] = big ? 12 + 9 * rng.next() : inBand ? 1.1 + 0.9 * k : 1.2 + 1.6 * Math.pow(k, 3) + (k > 0.97 ? 1.2 : 0);
                ph[i] = rng.next();
            }
            const geo = new t3.BufferGeometry();
            geo.setAttribute('position', new t3.BufferAttribute(pos, 3));
            geo.setAttribute('aColor', new t3.BufferAttribute(col, 3));
            geo.setAttribute('aSize', new t3.BufferAttribute(size, 1));
            geo.setAttribute('aPhase', new t3.BufferAttribute(ph, 1));
            const mat = new t3.ShaderMaterial({
                uniforms: { uDpr: { value: 1 }, uTime: { value: 0 }, uTwink: { value: q.twinkle ? 1 : 0 }, uSrgb: { value: srgbFlag() } },
                vertexShader: STAR_VERT, fragmentShader: STAR_FRAG, transparent: true, depthWrite: false,
                blending: t3.AdditiveBlending
            });
            starPts = new t3.Points(own(geo), own(mat));
            starPts.frustumCulled = false;
            starPts.renderOrder = -10;
            starKey = key;
            K.far.scene.add(starPts);
        }

        function dropDust() {
            if (!dust) return;
            [dust.sheets, dust.grains].forEach(function (o) { removeObj(o); freeGeo(o.geometry); });
            dust = null;
        }
        function buildDust() {
            dropDust();
            const sys = K.system || (spec && spec.system);
            if (!sys || !sys.belt || !(q.beltDust > 0)) return;
            const light = star ? star.color : '#ffffff';
            if (!dustMats) dustMats = ST.view3dStar.beltMats(own);
            dust = ST.view3dStar.belt(own, dustMats, {
                r0: sys.belt.r0, r1: sys.belt.r1, sheets: q.beltSheets | 0, grains: Math.round(q.beltDust / 3), oct: q.starOct | 0, light: light,
                dust: mixHex(mixHex('#8a7a6a', (K.palette || { a: '#8a7a6a' }).a, 0.25), light, 0.12), sunY: star ? -(star.R + 150) : -900,
                rng: stream(K.seed, 'belt-dust', sys.id)
            });
            K.far.scene.add(dust.sheets, dust.grains);
        }

        // ---- star body, lights ------------------------------------------------------------------------------
        function disposeStar() {
            if (!star) return;
            [star.mesh, star.comp].forEach(removeObj);
            [star.corona, star.compCorona].forEach(function (o) {
                if (!o) return;
                removeObj(o);
                disown(o.material);
            });
            star.lights.forEach(function (l) { removeObj(l.near); removeObj(l.far); });
            star.hemi.forEach(removeObj);
            if (star.fill) { removeObj(star.fill); removeObj(star.fill.target); }
            if (star.coronaTex) disown(star.coronaTex);
            star = null;
        }

        function buildStar() {
            const t3 = T();
            disposeStar();
            const sys = K.system || (spec && spec.system);
            if (!sys || !sys.star) return;
            const info = sys.star;
            const R = Math.max(50, info.radius || 600);
            let sx = 0, sy = 0;
            const bodies = spec && spec.sim && spec.sim.bodies;
            if (bodies) {
                for (let i = 0; i < bodies.length; i++) {
                    if (bodies[i].kind === 'star') { sx = bodies[i].x; sy = bodies[i].y; break; }
                }
            }
            const colHex = starColor(info.cls, info.color);
            const pal = K.palette || { sky: '#05060a' };
            const cv = haloCanvas(256);
            const coronaTex = cv ? own(new t3.CanvasTexture(cv)) : null;
            if (coronaTex) coronaTex.colorSpace = t3.SRGBColorSpace;
            const sr = stream(K.seed, 'star-face', sys.id || 'sys');
            function body(i, rad, hex) {
                const m = faces[i] || (faces[i] = ST.view3dStar.body(own));
                ST.view3dStar.dress(m, { radius: rad, color: hex, cls: info.cls, seed: [sr.range(0, 40), sr.range(0, 40), sr.range(0, 40)], turn: i ? -1 : 1 });
                K.far.scene.add(m);
                return m;
            }
            function halo(rad, hex, op) {
                if (!coronaTex) return null;
                const sp = new t3.Sprite(own(new t3.SpriteMaterial({
                    map: coronaTex, color: new t3.Color(hex), blending: t3.AdditiveBlending, transparent: true,
                    depthWrite: false, opacity: op
                })));
                sp.scale.setScalar(rad * 11);
                sp.frustumCulled = false;
                K.far.scene.add(sp);
                return sp;
            }
            star = { R: R, sx: sx, sy: sy, color: colHex, coronaTex: coronaTex, lights: [], hemi: [], comp: null, compCorona: null };
            star.mesh = body(0, R, colHex);
            star.corona = halo(R, colHex, HALO);
            const lightHex = mixHex(colHex, '#ffffff', 0.7);
            function addLight(intensity) {
                const pair = { near: new t3.PointLight(new t3.Color(lightHex), intensity, 0, 0), far: new t3.PointLight(new t3.Color(lightHex), intensity, 0, 0) };
                K.near.scene.add(pair.near);
                K.far.scene.add(pair.far);
                star.lights.push(pair);
            }
            addLight(3.2);
            if (info.binary) {
                const cr = R * 0.6;
                /* G8: system.star.binary is a boolean; the companion is the star's colour darkened by a fifth, in every view */
                const cc = shadeHex(colHex, -0.2);
                star.comp = body(1, cr, cc);
                star.compCorona = halo(cr, cc, HALO);
                star.compR = cr;
                addLight(1.6);
            }
            const ground = shadeHex((K.palette || { a: '#444444' }).a, -0.7);
            [K.near.scene, K.far.scene].forEach(function (sc) {
                const near = sc === K.near.scene;
                /* the ships sit in a blue-sky, warm-ground fill so the side away from the star stays readable */
                const hl = new t3.HemisphereLight(new t3.Color(near ? '#e8e4ec' : pal.sky), new t3.Color(near ? '#6a5a52' : ground), near ? SHIP_HEMI : 0.25);
                sc.add(hl);
                star.hemi.push(hl);
            });
            /* a soft cool light from over the camera's left shoulder (placed every frame): shape and detail on the shadow side */
            star.fill = new t3.DirectionalLight(new t3.Color('#e6e9fa'), SHIP_FILL);
            K.near.scene.add(star.fill);
            K.near.scene.add(star.fill.target);
        }

        function buildFlash() {
            const t3 = T();
            flash.forEach(function (l) { removeObj(l); if (l.dispose) l.dispose(); });
            flash = [];
            const n = q.flashLights | 0;
            for (let i = 0; i < n; i++) {
                const l = new t3.PointLight(new t3.Color('#ffd8a0'), 0, 900, 2);
                K.near.scene.add(l);
                flash.push(l);
            }
        }

        function buildFlare() {
            const t3 = T();
            flare.forEach(function (s) { removeObj(s); s.material.dispose(); });
            flare = [];
            if (!q.flare) return;
            if (!flareTex) {
                const a = glowCanvas(128), b = ringCanvas(128);
                if (!a || !b) return;
                flareTex = { glow: own(new t3.CanvasTexture(a)), ring: own(new t3.CanvasTexture(b)) };
                flareTex.glow.colorSpace = t3.SRGBColorSpace;
                flareTex.ring.colorSpace = t3.SRGBColorSpace;
            }
            for (let i = 0; i < 4; i++) {
                const sp = new t3.Sprite(new t3.SpriteMaterial({
                    map: i % 2 ? flareTex.ring : flareTex.glow, blending: t3.AdditiveBlending, transparent: true,
                    depthTest: false, depthWrite: false, opacity: 0
                }));
                sp.renderOrder = 900;
                sp.visible = false;
                sp.frustumCulled = false;
                K.near.scene.add(sp);
                flare.push(sp);
            }
        }

        function setSystem(nspec) {
            spec = nspec || spec;
            q = K.q || q;
            if (disposed || !T()) return Promise.resolve();
            try {
                buildStar();
                bakeSliced();
                buildStars();
                buildDust();
                buildFlash();
                buildFlare();
            } catch (e) {
                if (root.console && root.console.warn) root.console.warn('view3d-sky: setSystem failed', e);
            }
            return Promise.resolve();
        }

        // ---- per frame --------------------------------------------------------------------------------------
        function starPos(out, x, y, h) {
            out.set(x - K.origin.x, h, -(y - K.origin.y));
            return out;
        }

        const posA = { v: null }, posB = { v: null };
        let qInv = null;

        /* true while a planet, moon or rock stands between the camera and the star (the flare must not shine through it) */
        function blocked() {
            const bodies = spec && spec.sim && spec.sim.bodies;
            if (!bodies || !star) return false;
            const cx = K.near.camera.position.x + K.origin.x, cy = -K.near.camera.position.z + K.origin.y;
            const dx = star.sx - cx, dy = star.sy - cy;
            const len2 = dx * dx + dy * dy;
            if (len2 < 1) return false;
            for (let i = 0; i < bodies.length; i++) {
                const b = bodies[i];
                if (b.kind === 'star' || b.kind === 'gate' || !(b.r > 0)) continue;
                const t = ((b.x - cx) * dx + (b.y - cy) * dy) / len2;
                if (t <= 0 || t >= 1) continue;
                const px = cx + dx * t - b.x, py = cy + dy * t - b.y;
                if (px * px + py * py < b.r * b.r) return true;
            }
            return false;
        }

        function updateFlare(sx, sy, sz, fade) {
            const cam = K.near.camera;
            const w = Math.max(1, K.size.w), h = Math.max(1, K.size.h);
            const t = Math.tan((cam.fov || 55) * Math.PI / 360);
            const aspect = w / h;
            const rel = posA.v.set(sx, sy, sz).sub(cam.position);
            const qi = qInv.copy(cam.quaternion).invert();
            rel.applyQuaternion(qi);
            if (rel.z >= -0.01) { screen = { x: 0, y: 0, visible: false }; flare.forEach(function (s) { s.visible = false; }); return; }
            const nx = rel.x / (-rel.z) / (t * aspect);
            const ny = rel.y / (-rel.z) / t;
            screen = { x: (nx * 0.5 + 0.5) * w, y: (0.5 - ny * 0.5) * h, visible: true };
            const dist = Math.hypot(nx, ny);
            const show = flare.length && dist < 1.2;
            const strength = 0.4 * (1 - Math.min(1, dist / 0.8)) * (blocked() ? 0 : 1) * Math.max(0, (fade - 0.15) / 0.85);
            const worldH = 2 * FLARE_D * t;
            for (let i = 0; i < flare.length; i++) {
                const sp = flare[i];
                sp.visible = !!show && strength > 0.01;
                if (!sp.visible) continue;
                const px = nx * (1 - FLARE_T[i]), py = ny * (1 - FLARE_T[i]);
                const dir = posB.v.set(px * t * aspect, py * t, -1).normalize().applyQuaternion(cam.quaternion);
                sp.position.copy(cam.position).addScaledVector(dir, FLARE_D);
                sp.scale.setScalar(FLARE_S[i] * worldH);
                sp.material.opacity = strength;
                sp.material.color.set(star ? star.color : '#ffffff');
            }
        }

        function update(frame) {
            if (disposed || !star || !T()) return;
            if (!posA.v) { posA.v = new (T().Vector3)(); posB.v = new (T().Vector3)(); qInv = new (T().Quaternion)(); }
            const cam = K.far.camera;
            const R = star.R;
            starPos(star.mesh.position, star.sx, star.sy, -(R + 150));
            /* close to the star the halo would wash the whole picture out: fade it with the apparent size */
            const sd = Math.max(1, star.mesh.position.distanceTo(cam.position));
            const fadeRaw = Math.min(1, 0.09 / (R / sd));
            const fade = Math.max(0.15, fadeRaw);
            const oct = q.starOct | 0, still = !!(K.opts && K.opts.reducedMotion);
            ST.view3dStar.tick(star.mesh, cam, K.time, oct, still);
            if (star.corona) {
                star.corona.position.copy(star.mesh.position);
                star.corona.material.opacity = HALO * Math.max(0.03, fadeRaw * fadeRaw);
            }
            if (star.comp) {
                const cr = star.compR;
                starPos(star.comp.position, star.sx + 2.5 * R, star.sy, -(R + 150));
                ST.view3dStar.tick(star.comp, cam, K.time, oct, still);
                if (star.compCorona) {
                    const cf = Math.min(1, 0.09 / (cr / Math.max(1, star.comp.position.distanceTo(cam.position))));
                    star.compCorona.position.copy(star.comp.position);
                    star.compCorona.material.opacity = HALO * Math.max(0.03, cf * cf);
                }
            }
            if (star.fill) {
                const nc = K.near.camera;
                const qf = qInv.copy(nc.quaternion);
                posB.v.set(-0.55, 0.75, 0).applyQuaternion(qf).multiplyScalar(100).add(nc.position);
                star.fill.position.copy(posB.v);
                posA.v.set(0, 0, -1).applyQuaternion(qf).multiplyScalar(100).add(nc.position);
                star.fill.target.position.copy(posA.v);
                star.fill.target.updateMatrixWorld();
            }
            star.lights[0].near.position.copy(star.mesh.position);
            star.lights[0].far.position.copy(star.mesh.position);
            if (star.comp && star.lights[1]) {
                star.lights[1].near.position.copy(star.comp.position);
                star.lights[1].far.position.copy(star.comp.position);
            }
            let dpr = K.size.dpr || 1;
            if (K.renderer && typeof K.renderer.getPixelRatio === 'function') dpr = K.renderer.getPixelRatio() || dpr;
            if (starPts) {
                starPts.position.copy(cam.position);
                const u = starPts.material.uniforms;
                u.uTime.value = K.time;
                u.uSrgb.value = srgbFlag();
                u.uDpr.value = dpr;
            }
            if (dust) {
                starPos(dust.sheets.position, star.sx, star.sy, 0);
                ST.view3dStar.beltTick(dust, cam, dpr);
            }
            updateFlare(star.mesh.position.x, star.mesh.position.y, star.mesh.position.z, fade);
        }

        function setTier(nq) {
            const prev = q;
            q = nq || q;
            if (disposed || !T() || !spec) return;
            if (prev && (prev.flashLights !== q.flashLights)) buildFlash();
            if (prev && prev.flare !== q.flare) buildFlare();
            if (prev && prev.stars !== q.stars) buildStars();
            else if (starPts) starPts.material.uniforms.uTwink.value = q.twinkle ? 1 : 0;
            if (prev && (prev.beltDust !== q.beltDust || prev.beltSheets !== q.beltSheets)) buildDust();
        }

        function restore() {
            if (disposed || !T() || !spec) return;
            baked = false;               // the targets are empty after a lost context
            bakeSliced();
            if (star && star.coronaTex) star.coronaTex.needsUpdate = true;
            if (flareTex) { flareTex.glow.needsUpdate = true; flareTex.ring.needsUpdate = true; }
        }

        function dispose() {
            if (disposed) return;
            disposed = true;
            disposeStar();
            if (starPts) { removeObj(starPts); freeGeo(starPts.geometry); disown(starPts.material); starPts = null; }
            dropDust();
            flash.forEach(removeObj);
            flash = [];
            flare.forEach(function (s) { removeObj(s); s.material.dispose(); });
            flare = [];
            bakeTok++;
            if (K.far.scene.background === (cubeRT && cubeRT.texture)) K.far.scene.background = null;
            if (K.near.scene.environment === (envRT && envRT.texture)) K.near.scene.environment = null;
            if (envRT) envRT.dispose();
            if (pmrem) pmrem.dispose();
            if (cubeRT) cubeRT.dispose();
            mine.forEach(function (o) { if (o && typeof o.dispose === 'function') o.dispose(); });
            mine.clear();
            cubeRT = null; envRT = null; pmrem = null; nebMesh = null; nebScene = null; flareTex = null; dustMats = null; faces.length = 0; baked = false; skyKey = '';
        }

        return {
            setSystem: setSystem, update: update, setTier: setTier, restore: restore, dispose: dispose,
            busy: function () { return bakeBusy; },
            stats: function () { return { baked: baked, face: cubeRT ? cubeRT.width : 0, stars: starPts ? starPts.geometry.getAttribute('position').count : 0 }; },
            starScreen: function () { return screen ? { x: screen.x, y: screen.y, visible: screen.visible } : null; },
            flashLights: function () { return flash.slice(); }
        };
    }

    parts.sky = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
