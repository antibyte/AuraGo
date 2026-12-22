/* Aura Drift - the living world beside the road: birds, fireflies and spores, pollen, dust, ice
 * crystals, embers, drones and lamps, low drifting snow and sand, tumbleweeds, light shafts and
 * searchlights. (Cloud shadows and the gust waves live in aura-drift-sky.js, AD.atmos.)
 *
 * AD.createAmbient(T, scene, track, look, gl) -> { update(dt, camera, time), stats(), dispose() }
 *   gl() returns the current quality object: nothing on low, a thinned set on medium. Everything is
 *   built once with the full amount; a tier change only sets how much of it is drawn.
 *   time is the race renderer's clock in seconds; 0 means reduced motion (the movers are hidden and
 *   the rest stands still).
 * Everything is placed once from the track seed, stays clear of the road (tumbleweeds far out, so
 * nobody takes them for an obstacle) and is animated on the GPU: a frame only writes uniforms. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const WATER_Y = typeof AD.HARBOUR_WATER_Y === 'number' ? AD.HARBOUR_WATER_Y : -2.2;

    /* motes: [mode, per 100 m of track, size m, colour, lateral min, lateral max, height min, height max]
       modes: 0 drifting, 1 firefly, 2 sinking, 3 glittering crystal, 4 rising ember
       birds: [colour, wing span m, flap rate, height]; drift: [colour, opacity, per 100 m] */
    const BIOME = {
        alpine: { motes: [[0, 190, 0.075, '#fff0b8', 2.5, 34, 0.3, 6]], birds: ['#1c2230', 2.3, 7, 24], shafts: ['#ffe2ac', 0.04, 0.8] },
        forest: { motes: [[1, 55, 0.2, '#d6ff5a', 3, 34, 0.3, 3.6], [2, 170, 0.075, '#e8ffd0', 2.5, 30, 0.2, 9]], birds: ['#14241f', 1.6, 9, 22], shafts: ['#fff0bc', 0.14, 3.4] },
        desert: { motes: [[0, 110, 0.085, '#ffc98a', 3, 46, 0.2, 7]], birds: ['#3a2422', 4.2, 2.2, 36], drift: ['#f0bd84', 0.34, 4.5], weeds: 1 },
        salt: { motes: [[3, 70, 0.11, '#fff6ea', 3, 40, 0.06, 0.5]], birds: ['#d98a9a', 2.6, 4.5, 20], drift: ['#fffaf4', 0.3, 3.5] },
        glacier: { motes: [[3, 150, 0.13, '#cfeaff', 2.5, 38, 0.05, 0.7], [2, 80, 0.06, '#e6f4ff', 2.5, 30, 0.5, 8]], drift: ['#dcecff', 0.28, 8] },
        industry: { motes: [[4, 75, 0.11, '#ff8a36', 4, 46, 0.3, 9]], birds: ['#17131c', 1.7, 8, 26] },
        harbour: { motes: [], birds: ['#eef2fa', 2.5, 4.2, 19], lamps: true, search: ['#cfe8ff', 2, 0.42] },
        metro: { motes: [], drones: 26, search: ['#b9a8ff', 7, 0.06] }
    };

    const FOG_VS = '#include <fog_pars_vertex>\n', FOG_FS = '#include <fog_pars_fragment>\n';

    const MOTE_VS = [
        'uniform float uTime, uPx;',
        'attribute vec4 aData; attribute vec3 aColor;', /* x mode, y size, z phase, w speed */
        'varying vec3 vColor; varying float vAlpha; varying float vSharp;',
        FOG_VS,
        'void main() {',
        '  float mode = aData.x, ph = aData.z, sp = aData.w;',
        '  vec3 p = position; float a = 1.0; float t = uTime * sp;',
        '  if (mode < 0.5) {', /* pollen and dust: lazy loops with a common wind */
        '    p += vec3(sin(t * 0.43 + ph) + sin(t * 0.17 + ph * 3.0) * 1.8, sin(t * 0.6 + ph * 2.0) * 0.45, cos(t * 0.37 + ph) + cos(t * 0.13 + ph * 5.0) * 1.8);',
        '    a = 0.45 + 0.4 * sin(t * 1.7 + ph * 7.0);',
        '  } else if (mode < 1.5) {', /* fireflies wander and light up now and then */
        '    p += vec3(sin(t * 0.9 + ph) + sin(t * 2.3 + ph * 2.0) * 0.3, sin(t * 1.3 + ph * 3.0) * 0.5, cos(t * 0.8 + ph * 1.7) + cos(t * 1.9 + ph) * 0.3);',
        '    a = smoothstep(0.1, 0.75, sin(t * 1.6 + ph * 4.0) + 0.35 * sin(t * 4.1 + ph));',
        '  } else if (mode < 2.5) {', /* spores and fine snow sink, then start over high up */
        '    float u = fract(t * 0.035 + ph * 0.159);',
        '    p += vec3(sin(t * 0.5 + ph) * 0.9 + u * 2.0, -u * 4.5 + 2.0, cos(t * 0.41 + ph) * 0.9);',
        '    a = smoothstep(0.0, 0.12, u) * (1.0 - smoothstep(0.8, 1.0, u)) * 0.7;',
        '  } else if (mode < 3.5) {', /* crystals: dark until one facet meets the eye */
        '    float g = sin(t * 2.6 + ph * 9.0 + dot(cameraPosition.xz, vec2(0.37, 0.23)));',
        '    a = 0.06 + pow(max(g, 0.0), 24.0);',
        '  } else {', /* embers rise and die */
        '    float u = fract(t * 0.09 + ph * 0.159);',
        '    p += vec3(sin(t * 1.3 + ph) * 0.8 + u * 3.0, u * 7.0, cos(t * 1.1 + ph) * 0.8);',
        '    a = (1.0 - u) * smoothstep(0.0, 0.08, u) * (0.6 + 0.4 * sin(t * 9.0 + ph * 5.0));',
        '  }',
        '  vec4 mvPosition = viewMatrix * vec4(p, 1.0);',
        '  float d = -mvPosition.z;',
        '  float px = aData.y * uPx * projectionMatrix[1][1] / max(d, 0.1);',
        /* below two pixels the point keeps its size and dims instead, so that nothing sparkles by aliasing */
        '  gl_PointSize = clamp(px, 2.0, 22.0);',
        '  vAlpha = a * clamp(px / 2.0, 0.3, 1.0) * smoothstep(1.5, 6.0, d) * (1.0 - smoothstep(90.0, 170.0, d));',
        '  vColor = aColor; vSharp = mode > 2.5 && mode < 3.5 ? 1.0 : 0.0;',
        '  gl_Position = vAlpha > 0.004 ? projectionMatrix * mvPosition : vec4(2.0, 2.0, 2.0, 1.0);',
        '#include <fog_vertex>',
        '}'
    ].join('\n');
    const MOTE_FS = [
        'varying vec3 vColor; varying float vAlpha; varying float vSharp;',
        FOG_FS,
        'void main() {',
        '  vec2 c = gl_PointCoord * 2.0 - 1.0; float r = length(c);',
        '  float a = 1.0 - smoothstep(0.15, 1.0, r);',
        '  if (vSharp > 0.5) a = max(a * 0.6, (1.0 - smoothstep(0.0, 0.16, min(abs(c.x), abs(c.y)))) * max(1.0 - r, 0.0));',
        '  float f = 1.0;',
        '  #ifdef USE_FOG',
        '  f = 1.0 - smoothstep(fogNear, fogFar, vFogDepth) * 0.85;',
        '  #endif',
        '  gl_FragColor = vec4(vColor * 1.5, a * vAlpha * f);',
        '#include <tonemapping_fragment>',
        '#include <colorspace_fragment>',
        '}'
    ].join('\n');

    /* A flock: every bird circles the centre of its flock, its wings beating in the vertex shader. */
    const BIRD_VS = [
        'uniform float uTime, uFlap, uSpan;',
        'attribute vec3 aCentre; attribute vec4 aBird;', /* radius, phase, height, angular speed */
        FOG_VS,
        'void main() {',
        '  float t = uTime, ph = aBird.y;',
        '  float a = t * aBird.w + ph * 0.21 + sin(t * 0.31 + ph) * 0.16;',
        '  float r = aBird.x + sin(t * 0.47 + ph * 2.0) * 5.0;',
        '  vec3 c = aCentre + vec3(sin(t * 0.043 + aCentre.x) * 22.0, 0.0, cos(t * 0.037 + aCentre.z) * 22.0);',
        '  vec3 o = c + vec3(cos(a) * r, aBird.z + sin(t * 0.8 + ph) * 1.6, sin(a) * r);',
        '  float dir = sign(aBird.w);',
        '  vec3 fw = vec3(-sin(a), 0.0, cos(a)) * dir; vec3 rt = vec3(-fw.z, 0.0, fw.x);',
        /* beat in bursts, glide in between */
        '  float burst = smoothstep(-0.2, 0.45, sin(t * 0.7 + ph * 3.1));',
        '  float beat = sin(t * uFlap + ph * 5.0) * burst;',
        '  float w = abs(position.x);',
        '  float lift = w * (beat * 0.55 + 0.12) + w * w * beat * 0.25;',
        '  float bank = 0.32 * dir;',
        '  vec3 q = vec3(position.x * cos(beat * 0.5 * w), position.y + lift - position.x * bank, position.z);',
        '  vec3 p = o + (rt * q.x + vec3(0.0, q.y, 0.0) - fw * q.z) * uSpan * 0.5;',
        '  vec4 mvPosition = viewMatrix * vec4(p, 1.0);',
        '  gl_Position = projectionMatrix * mvPosition;',
        '#include <fog_vertex>',
        '}'
    ].join('\n');
    const BIRD_FS = 'uniform vec3 uColor;\n' + FOG_FS + 'void main() { gl_FragColor = vec4(uColor, 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n#include <fog_fragment>\n}';
    /* body, two two-part wings and a tail; x = across (half span 1), z = backwards */
    const BIRD_TRIS = [
        0, 0, -0.42, -0.09, 0, 0.02, 0.09, 0, 0.02, -0.09, 0, 0.02, 0, 0.0, 0.34, 0.09, 0, 0.02,
        -0.07, 0, -0.12, -0.55, 0.03, -0.1, -0.07, 0, 0.12, -0.55, 0.03, -0.1, -0.55, 0.01, 0.1, -0.07, 0, 0.12, -0.55, 0.03, -0.1, -1, 0.03, 0.12, -0.55, 0.01, 0.1,
        0.07, 0, -0.12, 0.07, 0, 0.12, 0.55, 0.03, -0.1, 0.55, 0.03, -0.1, 0.07, 0, 0.12, 0.55, 0.01, 0.1, 0.55, 0.03, -0.1, 0.55, 0.01, 0.1, 1, 0.03, 0.12,
        0, 0, 0.26, -0.11, 0, 0.5, 0.11, 0, 0.5
    ];

    /* Low snow or sand that the wind drags over the ground: soft streaks of noise on standing ribbons. */
    const DRIFT_VS = [
        'uniform float uTime;',
        'attribute vec4 aAt; attribute vec2 aSize;', /* xyz base, w phase */
        'varying vec2 vUv; varying vec2 vQ; varying float vA;',
        FOG_VS,
        'void main() {',
        '  float u = fract(uTime * 0.11 + aAt.w);',
        '  vec3 along = vec3(0.83, 0.0, 0.56);',
        '  vec3 base = aAt.xyz + along * (u - 0.5) * 16.0;',
        '  vec3 toCam = cameraPosition - base;',
        /* the ribbon lies along the wind and leans toward the eye, so that it never turns into a thin line */
        '  vec3 up = normalize(vec3(0.0, 1.0, 0.0) + normalize(vec3(toCam.x, 0.001, toCam.z)) * 0.55);',
        '  vec3 p = base + along * position.x * aSize.x + up * (position.y + 0.5) * aSize.y;',
        '  vUv = position.xy + 0.5; vQ = vec2(position.x * aSize.x * 0.055 - uTime * 0.42 + aAt.w * 7.0, position.y * aSize.y * 0.34 + aAt.w * 3.0);',
        '  float d = length(toCam);',
        '  vA = sin(u * 3.14159) * smoothstep(4.0, 14.0, d) * (1.0 - smoothstep(110.0, 200.0, d));',
        '  vec4 mvPosition = viewMatrix * vec4(p, 1.0);',
        '  gl_Position = vA > 0.004 ? projectionMatrix * mvPosition : vec4(2.0, 2.0, 2.0, 1.0);',
        '#include <fog_vertex>',
        '}'
    ].join('\n');
    const DRIFT_FS = [
        'uniform sampler2D uAtNoise; uniform vec3 uColor; uniform float uAlpha;',
        'varying vec2 vUv; varying vec2 vQ; varying float vA;',
        FOG_FS,
        'void main() {',
        '  float n = texture2D(uAtNoise, vQ).r * 0.65 + texture2D(uAtNoise, vQ * vec2(2.7, 3.3)).g * 0.35;',
        '  float a = smoothstep(0.42, 0.78, n) * sin(vUv.x * 3.14159) * (1.0 - smoothstep(0.15, 1.0, vUv.y)) * smoothstep(0.0, 0.12, vUv.y);',
        '  gl_FragColor = vec4(uColor, a * uAlpha * vA);',
        '#include <tonemapping_fragment>',
        '#include <colorspace_fragment>',
        '#include <fog_fragment>',
        '}'
    ].join('\n');

    /* Shafts of sunlight between the trees: ribbons along the sun direction that turn toward the eye. */
    const SHAFT_VS = [
        'uniform vec3 uSunDir; uniform float uTime;',
        'attribute vec4 aAt; attribute vec2 aSize;',
        'varying vec2 vUv; varying float vA; varying float vPh;',
        'void main() {',
        '  vec3 toCam = cameraPosition - aAt.xyz; float d = length(toCam);',
        '  vec3 side = normalize(cross(uSunDir, toCam));',
        '  vec3 p = aAt.xyz + uSunDir * (position.y + 0.42) * aSize.y + side * position.x * aSize.x * (1.0 - 0.45 * (position.y + 0.5));',
        '  vUv = position.xy + 0.5; vPh = aAt.w;',
        /* seen along its own axis a ribbon is a flat card: fade it out there, and close to the eye */
        '  float axis = abs(dot(toCam / max(d, 0.1), uSunDir));',
        '  vA = smoothstep(10.0, 30.0, d) * (1.0 - smoothstep(110.0, 220.0, d)) * (1.0 - smoothstep(0.72, 0.96, axis)) * (0.7 + 0.3 * sin(uTime * 0.37 + aAt.w * 9.0));',
        '  gl_Position = vA > 0.004 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);',
        '}'
    ].join('\n');
    const SHAFT_FS = [
        'uniform sampler2D uAtNoise; uniform vec3 uColor; uniform float uAlpha, uTime;',
        'varying vec2 vUv; varying float vA; varying float vPh;',
        'void main() {',
        '  float x = abs(vUv.x * 2.0 - 1.0);',
        '  float rays = texture2D(uAtNoise, vec2(vUv.x * 0.22 + vPh, uTime * 0.008 + vPh * 2.0)).a;',
        '  float a = (1.0 - smoothstep(0.1, 1.0, x)) * smoothstep(0.0, 0.22, vUv.y) * (1.0 - smoothstep(0.35, 1.0, vUv.y)) * (0.35 + 1.1 * rays);',
        '  gl_FragColor = vec4(uColor, a * uAlpha * vA);',
        '#include <tonemapping_fragment>',
        '#include <colorspace_fragment>',
        '}'
    ].join('\n');

    /* Searchlights (and far harbour beams): long thin cones that sweep the sky. */
    const BEAM_VS = [
        'uniform float uTime;',
        'attribute vec4 aAt;',
        'varying float vY; varying vec3 vN; varying vec3 vV;',
        'void main() {',
        '  float t = uTime * (0.09 + fract(aAt.w * 3.7) * 0.1) + aAt.w * 6.28;',
        '  float tx = sin(t) * 0.55, tz = cos(t * 0.71 + aAt.w) * 0.55;',
        '  mat3 rx = mat3(1.0, 0.0, 0.0, 0.0, cos(tz), sin(tz), 0.0, -sin(tz), cos(tz));',
        '  mat3 rz = mat3(cos(tx), sin(tx), 0.0, -sin(tx), cos(tx), 0.0, 0.0, 0.0, 1.0);',
        '  vec4 mv = viewMatrix * vec4(aAt.xyz + rz * rx * position, 1.0);',
        '  vY = position.y; vN = normalize(mat3(viewMatrix) * (rz * rx * normal)); vV = -mv.xyz;',
        '  gl_Position = projectionMatrix * mv;',
        '}'
    ].join('\n');
    const BEAM_FS = [
        'uniform vec3 uColor; uniform float uAlpha, uTime;',
        'varying float vY; varying vec3 vN; varying vec3 vV;',
        'void main() {',
        /* a soft volume: faint skirt, denser core, and haze that drifts up through the light */
        '  float face = abs(dot(normalize(vN), normalize(vV)));',
        '  float body = pow(face, 1.6) * 0.45 + pow(face, 7.0) * 0.75;',
        '  float dust = 0.82 + 0.18 * sin(vY * 0.085 - uTime * 0.9) * sin(vY * 0.031 - uTime * 0.37);',
        '  float along = smoothstep(0.0, 8.0, vY) * pow(1.0 - clamp(vY / 220.0, 0.0, 1.0), 1.15) * (1.0 + 1.3 * exp(-vY * 0.05));',
        '  gl_FragColor = vec4(uColor, body * dust * along * uAlpha);',
        '#include <tonemapping_fragment>',
        '#include <colorspace_fragment>',
        '}'
    ].join('\n');

    /* Tumbleweeds roll with the wind, far out in the flats. */
    const WEED_VS = [
        'uniform float uTime;',
        'attribute vec4 aAt; attribute float aRise;',
        'varying float vShade;',
        FOG_VS,
        'void main() {',
        '  float u = fract(uTime * 0.025 + aAt.w);',
        '  float roll = u * 40.0 / 1.1;',
        '  vec3 ax = vec3(0.56, 0.0, -0.83);',
        '  vec3 q = position * cos(-roll) + cross(ax, position) * sin(-roll) + ax * dot(ax, position) * (1.0 - cos(-roll));',
        '  vec3 p = aAt.xyz + vec3(0.83, 0.0, 0.56) * (u - 0.5) * 40.0 + q;',
        '  p.y += aRise * (u - 0.5) + 0.85 + abs(sin(roll * 0.5)) * 0.9;',
        '  p = mix(aAt.xyz, p, smoothstep(0.0, 0.04, u) * (1.0 - smoothstep(0.96, 1.0, u)));',
        '  vShade = 0.6 + 0.4 * clamp(q.y + 0.5, 0.0, 1.0);',
        '  vec4 mvPosition = viewMatrix * vec4(p, 1.0);',
        '  gl_Position = projectionMatrix * mvPosition;',
        '#include <fog_vertex>',
        '}'
    ].join('\n');
    const WEED_FS = 'uniform vec3 uColor; varying float vShade;\n' + FOG_FS + 'void main() { gl_FragColor = vec4(uColor * vShade, 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n#include <fog_fragment>\n}';

    AD.createAmbient = function (T, scene, track, look, gl) {
        const biomeId = (track && track.biomeId) || 'alpine';
        const spec = BIOME[biomeId] || BIOME.alpine;
        const root = new T.Group();
        root.name = 'ambient';
        scene.add(root);
        const uTime = { value: 0 }, uPx = { value: 450 };
        const MID = 0.4;               /* the share of each layer that medium draws */
        let owned = [], layers = [], tier = -1, items = 0, draws = 0;
        const own = o => { owned.push(o); return o; };
        const tierOf = q => (!q || !q.casters ? 0 : (q.casters >= 2 ? 2 : 1));

        function material(vs, fs, uniforms, extra) {
            const fog = !extra || extra.fog !== false;
            const u = fog ? Object.assign(T.UniformsUtils.clone(T.UniformsLib.fog), uniforms) : uniforms;
            return own(new T.ShaderMaterial(Object.assign({ uniforms: u, vertexShader: vs, fragmentShader: fs }, extra || {}, { fog: fog })));
        }
        /* A layer is one draw of `full` items. Medium draws the first `mid` of them (null: none of the layer);
           cut(n) sets how many are drawn. */
        function mesh(obj, order, moving, full, mid, cut) {
            obj.frustumCulled = false; obj.matrixAutoUpdate = false; obj.renderOrder = order;
            root.add(obj);
            layers.push({ obj: obj, moving: moving, full: full, mid: mid, cut: cut || (n => { obj.geometry.instanceCount = n; }), on: false });
            return obj;
        }
        /* Puts the items picked for medium first, so that a draw count alone selects them. */
        function pickedFirst(data, size, pick) {
            const out = new data.constructor(data.length), count = data.length / size;
            let j = 0;
            for (const want of [true, false]) {
                for (let i = 0; i < count; i++) if (pick(i) === want) out.set(data.subarray(i * size, (i + 1) * size), size * j++);
            }
            return out;
        }
        /* A spot beside the road, clear of every stretch of the loop. */
        function spot(rnd, min, max, cell) {
            const s = rnd() * track.length, p = AD.pointAt(track, s), side = rnd() < 0.5 ? -1 : 1;
            const off = side * (p.halfWidth + min + (max - min) * Math.pow(rnd(), 1.3));
            const x = p.x + p.nx * off, z = p.y + p.ny * off;
            if (AD.roadClearance && AD.roadClearance(track, x, z, min) < min) return null;
            let y = AD.terrainMeshHeight ? AD.terrainMeshHeight(track, biomeId, x, z, cell) : 0;
            if (biomeId === 'harbour') y = Math.max(y, WATER_Y);
            return { x: x, y: y, z: z };
        }
        function instanced(base, count, attrs) {
            const geo = own(new T.InstancedBufferGeometry());
            geo.index = base.index;
            for (const k of Object.keys(base.attributes)) geo.setAttribute(k, base.attributes[k]);
            for (const [name, data, size] of attrs) geo.setAttribute(name, new T.InstancedBufferAttribute(data, size));
            geo.instanceCount = count;
            return geo;
        }
        /* The pixel size of a point follows the height of whatever target is drawn into. */
        function sizedByTarget(points) {
            points.onBeforeRender = renderer => {
                const rt = renderer.getRenderTarget();
                uPx.value = (rt ? rt.height : renderer.domElement.height) * 0.5;
            };
        }

        function buildMotes(rnd, cell) {
            /* medium's share of every group goes into `head`, the rest behind it */
            const head = { pos: [], data: [], col: [] }, tail = { pos: [], data: [], col: [] }, c = new T.Color();
            const add = (to, at, h, mode, size, speed, hex) => {
                to.pos.push(at.x, at.y + h, at.z); to.data.push(mode, size, rnd() * 6.283, speed);
                c.set(hex); to.col.push(c.r, c.g, c.b);
            };
            for (const [mode, density, size, hex, min, max, h0, h1] of spec.motes) {
                const per = track.length / 100 * density, n = Math.min(12000, Math.round(per)), first = Math.min(12000, Math.round(per * MID));
                for (let i = 0; i < n; i++) {
                    const at = spot(rnd, min, max, cell);
                    if (at) add(i < first ? head : tail, at, h0 + (h1 - h0) * Math.pow(rnd(), 1.4), mode, size * (0.6 + 0.8 * rnd()), 0.7 + 0.6 * rnd(), hex);
                }
            }
            if (spec.lamps) {
                /* riding lights and buoys out on the water */
                const hues = ['#ff4a4a', '#47ff9a', '#ffd28a', '#ffd28a'];
                for (let i = 0; i < 220; i++) {
                    const at = spot(rnd, 45, 170, cell);
                    if (at && at.y <= WATER_Y + 0.2) add(i < Math.round(220 * MID) ? head : tail, at, 0.9 + rnd() * 1.6, 1, 0.9, 0.35 + rnd() * 0.3, hues[i % 4]);
                }
            }
            const pos = head.pos.concat(tail.pos), data = head.data.concat(tail.data), col = head.col.concat(tail.col);
            if (!pos.length) return;
            const geo = own(new T.BufferGeometry());
            geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
            geo.setAttribute('aData', new T.Float32BufferAttribute(data, 4));
            geo.setAttribute('aColor', new T.Float32BufferAttribute(col, 3));
            const mat = material(MOTE_VS, MOTE_FS, { uTime: uTime, uPx: uPx }, { transparent: true, depthWrite: false, blending: T.AdditiveBlending });
            sizedByTarget(mesh(new T.Points(geo, mat), 19, false, pos.length / 3, head.pos.length / 3, n => geo.setDrawRange(0, n)));
        }

        function buildBirds(rnd, cell) {
            if (!spec.birds) return;
            const [colour, span, flap, height] = spec.birds;
            const flocks = 5, each = 12, n = flocks * each;
            const centre = new Float32Array(n * 3), bird = new Float32Array(n * 4);
            let i = 0;
            for (let f = 0; f < flocks; f++) {
                /* the first flock waits ahead of the start line */
                const s = track.length * ((f + 0.3 + 0.1 * rnd()) / flocks), p = AD.pointAt(track, s), side = f % 2 ? 1 : -1;
                const lat = side * (p.halfWidth + 6 + rnd() * 24), x = p.x + p.nx * lat, z = p.y + p.ny * lat;
                const y = Math.max(p.z || 0, AD.terrainMeshHeight ? AD.terrainMeshHeight(track, biomeId, x, z, cell) : 0) + height;
                const turn = (rnd() < 0.5 ? -1 : 1) * (0.2 + rnd() * 0.1) * (flap < 3 ? 0.5 : 1);
                for (let k = 0; k < each; k++, i++) {
                    centre.set([x, y, z], i * 3);
                    bird.set([14 + rnd() * 17, rnd() * 6.283 * (k % 3 ? 0.35 : 1), (rnd() - 0.5) * 9, turn * (0.9 + rnd() * 0.2)], i * 4);
                }
            }
            const base = own(new T.BufferGeometry());
            base.setAttribute('position', new T.Float32BufferAttribute(BIRD_TRIS, 3));
            /* medium: seven birds of each of three flocks */
            const pick = k => k % each < 7 && [0, 2, 3].includes(Math.floor(k / each));
            const geo = instanced(base, n, [['aCentre', pickedFirst(centre, 3, pick), 3], ['aBird', pickedFirst(bird, 4, pick), 4]]);
            const mat = material(BIRD_VS, BIRD_FS, { uTime: uTime, uFlap: { value: flap }, uSpan: { value: span }, uColor: { value: new T.Color(colour) } }, { side: T.DoubleSide });
            mesh(new T.Mesh(geo, mat), 0, true, n, 3 * 7);
        }

        function buildDrift(rnd, cell) {
            if (!spec.drift || !AD.atmos) return;
            const [colour, alpha, density] = spec.drift;
            const per = track.length / 100 * density, want = Math.round(per), first = Math.round(per * MID);
            const at = new Float32Array(want * 4), size = new Float32Array(want * 2);
            let n = 0, mid = 0;
            for (let i = 0; i < want; i++) {
                const q = spot(rnd, 10, 46, cell);
                if (!q) continue;
                at.set([q.x, q.y - 0.1, q.z, rnd()], n * 4);
                size.set([9 + rnd() * 14, 0.7 + rnd() * 1.3], n * 2);
                n++;
                if (i < first) mid = n;
            }
            const geo = instanced(own(new T.PlaneGeometry(1, 1)), n, [['aAt', at, 4], ['aSize', size, 2]]);
            const mat = material(DRIFT_VS, DRIFT_FS, { uTime: uTime, uAtNoise: { value: null }, uColor: { value: new T.Color(colour) }, uAlpha: { value: alpha } },
                { transparent: true, depthWrite: false, side: T.DoubleSide });
            mat.uniforms.uAtNoise.value = AD.atmos.noise(T);
            mesh(new T.Mesh(geo, mat), 13, true, n, mid);
        }

        function buildShafts(rnd, cell) {
            if (!spec.shafts || !AD.atmos) return;
            const [colour, alpha, density] = spec.shafts;
            const want = Math.round(track.length / 100 * density), at = new Float32Array(want * 4), size = new Float32Array(want * 2);
            const sd = AD.sunDirection(look, AD.SUN_MIN_EL);
            let n = 0;
            for (let i = 0; i < want; i++) {
                const q = spot(rnd, 9, 48, cell);
                if (!q) continue;
                at.set([q.x, q.y, q.z, rnd()], n * 4);
                size.set([2 + rnd() * 5, 26 + rnd() * 22], n * 2);
                n++;
            }
            const geo = instanced(own(new T.PlaneGeometry(1, 1)), n, [['aAt', at, 4], ['aSize', size, 2]]);
            const mat = material(SHAFT_VS, SHAFT_FS, { uTime: uTime, uSunDir: { value: new T.Vector3(sd[0], sd[1], sd[2]) }, uAtNoise: { value: AD.atmos.noise(T) }, uColor: { value: new T.Color(colour) }, uAlpha: { value: alpha } },
                { fog: false, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide });
            mesh(new T.Mesh(geo, mat), 14, false, n, null);
        }

        function buildSearch(rnd, cell) {
            if (!spec.search) return;
            const [colour, per, alpha] = spec.search;
            const want = per * 3, at = new Float32Array(want * 4);
            let n = 0;
            for (let i = 0; i < want * 3 && n < want; i++) {
                const q = spot(rnd, 120, 260, cell);
                if (!q) continue;
                at.set([q.x, q.y, q.z, rnd()], n * 4);
                n++;
            }
            const base = own(new T.CylinderGeometry(14, 0.9, 220, 16, 1, true).translate(0, 110, 0));
            const geo = instanced(base, n, [['aAt', at, 4]]);
            const mat = material(BEAM_VS, BEAM_FS, { uTime: uTime, uColor: { value: new T.Color(colour) }, uAlpha: { value: alpha } },
                { fog: false, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide });
            mesh(new T.Mesh(geo, mat), 14, false, n, Math.min(n, per));
        }

        /* Drones: a dark body is invisible at night, so they are their position lights: red, green and a white strobe. */
        function buildDrones(rnd) {
            if (!spec.drones) return;
            const n = spec.drones * 2;
            const centre = new Float32Array(n * 9), bird = new Float32Array(n * 12), part = new Float32Array(n * 3);
            for (let d = 0; d < n; d++) {
                const p = AD.pointAt(track, track.length * ((d + rnd()) / n)), side = d % 2 ? 1 : -1, off = side * (p.halfWidth + 6 + rnd() * 30);
                const c = [p.x + p.nx * off, (p.z || 0) + 9 + rnd() * 17, p.y + p.ny * off];
                const b = [5 + rnd() * 12, rnd() * 6.283, 0, (rnd() < 0.5 ? -1 : 1) * (0.12 + rnd() * 0.2)];
                for (let k = 0; k < 3; k++) { centre.set(c, (d * 3 + k) * 3); bird.set(b, (d * 3 + k) * 4); part[d * 3 + k] = k; }
            }
            /* medium: two drones of every four, one on each side of the road, all the way round the loop */
            const half = d => d % 4 === 0 || d % 4 === 3, pick = v => half(Math.floor(v / 3));
            let mid = 0;
            for (let d = 0; d < n; d++) if (half(d)) mid++;
            const geo = own(new T.BufferGeometry());
            geo.setAttribute('position', new T.BufferAttribute(pickedFirst(centre, 3, pick), 3));
            geo.setAttribute('aBird', new T.BufferAttribute(pickedFirst(bird, 4, pick), 4));
            geo.setAttribute('aPart', new T.BufferAttribute(pickedFirst(part, 1, pick), 1));
            const vs = [
                'uniform float uTime, uPx;', 'attribute vec4 aBird; attribute float aPart;', 'varying vec3 vColor;',
                'void main() {',
                '  float a = uTime * aBird.w + aBird.y;',
                '  vec3 p = position + vec3(cos(a) * aBird.x, sin(uTime * 0.9 + aBird.y * 3.0) * 1.2, sin(a) * aBird.x);',
                '  vec3 side = vec3(cos(a), 0.0, sin(a)) * 0.7;',
                '  p += aPart < 0.5 ? side : (aPart < 1.5 ? -side : vec3(0.0, -0.35, 0.0));',
                '  float strobe = step(0.9, fract(uTime * 0.9 + aBird.y));',
                '  vColor = aPart < 0.5 ? vec3(3.0, 0.15, 0.1) : (aPart < 1.5 ? vec3(0.1, 2.6, 0.6) : vec3(2.5, 2.7, 3.2) * strobe);',
                '  vec4 mv = viewMatrix * vec4(p, 1.0);',
                '  gl_PointSize = clamp((aPart > 1.5 ? 0.9 : 0.45) * uPx * projectionMatrix[1][1] / max(-mv.z, 0.1), 2.0, 18.0);',
                '  gl_Position = projectionMatrix * mv;',
                '}'
            ].join('\n');
            const fs = 'varying vec3 vColor;\nvoid main() { float a = 1.0 - smoothstep(0.2, 1.0, length(gl_PointCoord * 2.0 - 1.0)); gl_FragColor = vec4(vColor, a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}';
            const mat = material(vs, fs, { uTime: uTime, uPx: uPx }, { fog: false, transparent: true, depthWrite: false, blending: T.AdditiveBlending });
            sizedByTarget(mesh(new T.Points(geo, mat), 19, true, n, mid, k => geo.setDrawRange(0, k * 3)));
        }

        function buildWeeds(rnd, cell) {
            if (!spec.weeds) return;
            const want = 34, at = new Float32Array(want * 4), rise = new Float32Array(want);
            let n = 0;
            for (let i = 0; i < want * 3 && n < want; i++) {
                const q = spot(rnd, 48, 110, cell);
                if (!q) continue;
                const h = d => (AD.terrainMeshHeight ? AD.terrainMeshHeight(track, biomeId, q.x + 0.83 * d, q.z + 0.56 * d, cell) : 0);
                if (AD.roadClearance && Math.min(AD.roadClearance(track, q.x + 16.6, q.z + 11.2, 30), AD.roadClearance(track, q.x - 16.6, q.z - 11.2, 30)) < 30) continue;
                const a = h(-20), b = h(20);
                at.set([q.x, (a + b) / 2, q.z, rnd()], n * 4);
                rise[n] = b - a;
                n++;
            }
            /* a ball of crooked twigs: thin slivers between points on a sphere */
            const tw = AD.rng(AD.hashString('ambient/weed')), verts = [];
            const onBall = () => { const y = tw() * 2 - 1, a = tw() * 6.283, r = Math.sqrt(1 - y * y), k = 0.55 + tw() * 0.35; return [Math.cos(a) * r * k, y * k, Math.sin(a) * r * k]; };
            for (let i = 0; i < 70; i++) {
                const a = onBall(), b = onBall();
                verts.push(a[0], a[1], a[2], b[0], b[1], b[2], a[0] + 0.07, a[1] + 0.05, a[2] - 0.05);
            }
            const base = own(new T.BufferGeometry());
            base.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
            const geo = instanced(base, n, [['aAt', at, 4], ['aRise', rise, 1]]);
            const mat = material(WEED_VS, WEED_FS, { uTime: uTime, uColor: { value: new T.Color('#8a6238') } }, { side: T.DoubleSide });
            mesh(new T.Mesh(geo, mat), 0, true, n, Math.min(n, 14));
        }

        function build() {
            if (!track || !track.length || !AD.pointAt) return;
            const cell = (gl() || {}).terrainCell || 8;
            const rnd = AD.rng(AD.hashString(track.id + '/ambient/' + track.seed));
            buildMotes(rnd, cell);
            buildBirds(rnd, cell);
            buildDrift(rnd, cell);
            buildShafts(rnd, cell);
            buildSearch(rnd, cell);
            buildDrones(rnd);
            buildWeeds(rnd, cell);
        }
        function apply(next) {
            tier = next; items = 0; draws = 0;
            for (const l of layers) {
                const n = tier > 1 ? l.full : (tier ? l.mid : null);
                l.on = l.obj.visible = n !== null;
                if (!l.on) continue;
                l.cut(n);
                items += n; draws++;
            }
        }
        build();
        apply(tierOf(gl()));

        return {
            update(dt, camera, time) {
                const next = tierOf(gl());
                if (next !== tier) apply(next);
                const still = !time;
                uTime.value = still ? 0 : time;
                for (let i = 0; i < layers.length; i++) if (layers[i].moving) layers[i].obj.visible = layers[i].on && !still;
            },
            stats() { return { items: items, draws: draws, tier: tier }; },
            dispose() {
                for (const c of root.children.slice()) root.remove(c);
                for (const o of owned) o.dispose();
                owned = []; layers = []; items = 0; draws = 0;
                root.removeFromParent();
            }
        };
    };

    AD.ambientReady = true;
})();
