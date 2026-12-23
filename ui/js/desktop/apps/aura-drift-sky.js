/* Aura Drift - 3D sky: gradient dome with sun or moon and lit clouds, stars, aurora, neon haze, a far
 * horizon silhouette ring, harbour water, the salt mirror and GPU weather streaks.
 *
 * AD.createSky(T, scene, look, q, track) -> { update(dt, pose, conditions), setDisco(on), setReduced(on),
 *   setQuality(q), emitters(list), dispose() }. Three space is [x, up, y_sim]. All noise comes from one
 * tileable texture (texture lookups only, no integer hashing in GLSL). When the terrain or road module is
 * missing a plain ground and ribbon stand in so the scene is never empty. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const clamp = AD.clamp;

    /* Per biome sky settings. lit/dark colour the cloud sunlit and shaded side, neon* tint the horizon haze. */
    const SKY = {
        alpine: { cover: 0.50, lit: '#fff1d6', dark: '#7f84b0', stars: 0, sun: 0.034, haze: 0 },
        desert: { cover: 0.60, lit: '#ffd9a8', dark: '#a0627a', stars: 0, sun: 0.036, haze: 0.0 },
        harbour: { cover: 0.43, lit: '#ff9fb4', dark: '#262c5a', stars: 700, sun: 0.04, haze: 0.62, na: '#ff4fa3', nb: '#2de2ff', nc: '#ffb347' },
        salt: { cover: 0.60, lit: '#fff6ec', dark: '#b6a6c8', stars: 0, sun: 0.034, haze: 0 },
        forest: { cover: 0.40, lit: '#fff0c4', dark: '#7e9486', stars: 0, sun: 0.04, haze: 0 },
        industry: { cover: 0.49, lit: '#ffaf79', dark: '#302749', stars: 380, sun: 0.04, haze: 0.24, na: '#ff763d', nb: '#ffba6f', nc: '#eb5552' },
        glacier: { cover: 0.70, lit: '#7f9cc4', dark: '#14213c', stars: 1300, sun: 0.045, haze: 0, aurora: 1 },
        metro: { cover: 0.46, lit: '#8a6aa8', dark: '#1a1830', stars: 380, sun: 0.04, haze: 0.6, na: '#ff3ec8', nb: '#5a7bff', nc: '#31f5ff' }
    };

    function seeded(seed) {
        let s = (seed >>> 0) || 1;
        return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    }

    /* ---- tileable value noise (CPU, cached across skies) ----------------- */
    let noiseCache = null;
    function lattice(rnd, p) { const a = new Float32Array(p * p); for (let i = 0; i < a.length; i++) a[i] = rnd(); return a; }
    function fbm(n, periods, seed, ridged) {
        const rnd = seeded(seed);
        const lats = periods.map(p => lattice(rnd, p));
        const out = new Float32Array(n * n);
        let lo = 1e9, hi = -1e9;
        for (let y = 0; y < n; y++) {
            for (let x = 0; x < n; x++) {
                let v = 0, amp = 1, tot = 0;
                for (let o = 0; o < periods.length; o++) {
                    const p = periods[o], l = lats[o];
                    const fx = x / n * p, fy = y / n * p;
                    const x0 = Math.floor(fx), y0 = Math.floor(fy);
                    let tx = fx - x0, ty = fy - y0;
                    tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
                    const x1 = (x0 + 1) % p, y1 = (y0 + 1) % p, xa = x0 % p, ya = y0 % p;
                    let s = (l[ya * p + xa] * (1 - tx) + l[ya * p + x1] * tx) * (1 - ty) + (l[y1 * p + xa] * (1 - tx) + l[y1 * p + x1] * tx) * ty;
                    if (ridged) s = 1 - Math.abs(2 * s - 1);
                    v += s * amp; tot += amp; amp *= 0.5;
                }
                v /= tot;
                out[y * n + x] = v;
                if (v < lo) lo = v;
                if (v > hi) hi = v;
            }
        }
        const k = 1 / Math.max(1e-6, hi - lo);
        for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) * k;
        return out;
    }
    function noiseData() {
        if (noiseCache) return noiseCache;
        const N = 512, M = 256;
        const r = fbm(N, [3, 6, 12, 24, 48, 96], 1101, false), g = fbm(N, [4, 8, 16, 32, 64], 2202, false);
        const b = fbm(N, [4, 8, 16, 32], 3303, true), a = fbm(N, [16, 64, 128], 4404, false);
        const rgba = new Uint8Array(N * N * 4);
        for (let i = 0; i < N * N; i++) {
            rgba[i * 4] = r[i] * 255; rgba[i * 4 + 1] = g[i] * 255; rgba[i * 4 + 2] = b[i] * 255; rgba[i * 4 + 3] = a[i] * 255;
        }
        const h = fbm(M, [4, 8, 16, 32, 64], 5505, false);
        const nrm = new Uint8Array(M * M * 4);
        for (let y = 0; y < M; y++) {
            for (let x = 0; x < M; x++) {
                const dx = h[y * M + (x + 1) % M] - h[y * M + (x + M - 1) % M], dy = h[((y + 1) % M) * M + x] - h[((y + M - 1) % M) * M + x];
                const i = (y * M + x) * 4;
                nrm[i] = clamp(128 + dx * 900, 0, 255); nrm[i + 1] = clamp(128 + dy * 900, 0, 255); nrm[i + 2] = h[y * M + x] * 255; nrm[i + 3] = 255;
            }
        }
        noiseCache = { N: N, rgba: rgba, M: M, nrm: nrm };
        return noiseCache;
    }

    /* ---- shared atmosphere --------------------------------------------------------
       Cloud shadows that drift over the ground and the gust waves that run through the
       plants. Terrain, trees and ambient life read the same uniforms and the same GLSL,
       so they agree. A material takes part with AD.atmos.shadow(shader) in its
       onBeforeCompile, after its own replacements (it needs a world position varying).
       createSky drives the clock and the strength; the textures are the sky noise. */
    const ATMOS_GLSL = [
        'uniform sampler2D uAtNoise;',
        'uniform float uAtT, uAtCloud;',
        'float adCloudShade(vec3 w) {',
        '  if (uAtCloud <= 0.0) return 1.0;',
        '  vec2 uv = (w.xz + w.y * 0.6) * 0.00125 + vec2(uAtT * 0.0105, uAtT * 0.0042);',
        '  float d = texture2D(uAtNoise, uv).r * 0.72 + texture2D(uAtNoise, uv * 2.9 + 0.37).g * 0.28;',
        '  return 1.0 - uAtCloud * smoothstep(0.47, 0.66, d);',
        '}'
    ].join('\n');
    /* Gust front: broad waves that travel with the wind, 0..1. Cheap enough for a vertex shader. */
    const GUST_GLSL = [
        'float adGust(vec2 p, float t) {',
        '  float a = dot(p, vec2(0.83, 0.56)), b = dot(p, vec2(-0.56, 0.83));',
        '  float w = sin(a * 0.075 - t * 2.1 + sin(b * 0.043) * 2.2) * 0.65 + sin(a * 0.031 - t * 0.9 + b * 0.012) * 0.35;',
        '  return smoothstep(0.05, 0.95, w);',
        '}'
    ].join('\n');
    const atU = { uAtNoise: { value: null }, uAtT: { value: 0 }, uAtCloud: { value: 0 } };
    let atNoise = null, atNormal = null;
    function dataTex(T, data, n) {
        const tex = new T.DataTexture(data, n, n, T.RGBAFormat);
        tex.wrapS = tex.wrapT = T.RepeatWrapping;
        tex.magFilter = T.LinearFilter; tex.minFilter = T.LinearMipmapLinearFilter;
        tex.generateMipmaps = true;
        tex.needsUpdate = true;
        return tex;
    }
    AD.atmos = {
        uniforms: atU, glsl: ATMOS_GLSL, gustGlsl: GUST_GLSL,
        /* tileable noise (r, g smooth, b ridged, a fine) and a normal map of it; cached for the page */
        noise(T) { if (!atNoise) atNoise = dataTex(T, noiseData().rgba, noiseData().N); atU.uAtNoise.value = atNoise; return atNoise; },
        normals(T) { if (!atNormal) atNormal = dataTex(T, noiseData().nrm, noiseData().M); return atNormal; },
        /* Dims the direct sun light of a lit material. `worldVar` is a vec3 varying of the fragment shader. */
        shadow(T, shader, worldVar) {
            AD.atmos.noise(T);
            Object.assign(shader.uniforms, atU);
            shader.fragmentShader = shader.fragmentShader
                .replace('#include <common>', '#include <common>\n' + ATMOS_GLSL)
                .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n{ float adCs = adCloudShade(' + worldVar + '); reflectedLight.directDiffuse *= adCs; reflectedLight.directSpecular *= adCs; }');
        }
    };
    /* How strong the cloud shadows are per biome (day only). */
    const CLOUD_SHADE = { alpine: 0.5, desert: 0.42, salt: 0.3, forest: 0.45 };

    /* ---- GLSL ----------------------------------------------------------------- */
    const COMMON = [
        'uniform sampler2D uNoise;',
        'uniform float uTime, uCover, uNight, uAurora, uHaze, uSunBoost, uSunSize, uFogMix, uFlash, uRich;',
        'uniform vec3 uTop, uMid, uHorizon, uFog, uGround, uSun, uSunDir, uCloudLit, uCloudDark, uNeonA, uNeonB, uNeonC;',
        'vec3 skyGradient(vec3 d) {',
        '  float h = d.y; float up = clamp(h, 0.0, 1.0);',
        '  vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.24, up));',
        '  col = mix(col, uTop, smoothstep(0.08, 0.5, up));',
        '  col = mix(col, uGround, smoothstep(0.0, 0.35, -h));',
        '  vec2 az = normalize(d.xz + vec2(1e-5)); vec2 sz = normalize(uSunDir.xz + vec2(1e-5));',
        '  float facing = max(dot(az, sz), 0.0); float hp = max(h, 0.0);',
        '  col += uSun * (pow(facing, 3.0) * exp(-hp * 5.0) * 0.5 + pow(facing, 16.0) * exp(-hp * 9.0) * 0.7) * uSunBoost;',
        '  return col;',
        '}',
        'vec3 sunLight(vec3 d) {',
        '  float sd = clamp(dot(d, uSunDir), -1.0, 1.0); if (sd < 0.0) return vec3(0.0);',
        '  float ang = acos(sd);',
        '  float disc = 1.0 - smoothstep(uSunSize * 0.93, uSunSize, ang);',
        '  if (uNight > 0.5) {',
        /* a moon: maria from the noise, a soft terminator, a thin cold corona and a faint 22 degree ring */
        '    float body = 0.0;',
        '    if (disc > 0.0) {',
        '      vec3 t = normalize(cross(uSunDir, vec3(0.0, 1.0, 0.0))); vec3 b = cross(t, uSunDir);',
        '      vec2 loc = vec2(dot(d, t), dot(d, b)) / uSunSize;',
        '      float maria = smoothstep(0.35, 0.68, texture2D(uNoise, loc * 0.2 + 0.5).r);',
        '      float craters = texture2D(uNoise, loc * 0.55 + 0.13).b;',
        '      vec3 n = vec3(loc, sqrt(max(1.0 - dot(loc, loc), 0.0)));',
        '      float lit = smoothstep(-0.12, 0.45, dot(n, vec3(0.55, 0.28, 0.79)));',
        '      body = disc * (1.0 - 0.38 * maria) * (0.82 + 0.3 * craters) * (0.12 + 0.95 * lit) * (0.75 + 0.25 * n.z) * 2.6;',
        '    }',
        '    float halo = exp(-ang * 9.0) * 0.28 + exp(-ang * 30.0) * 0.55 + exp(-abs(ang - 0.21) * 90.0) * 0.05;',
        '    return (uSun * body + mix(uSun, vec3(0.55, 0.7, 1.0), 0.5) * halo * (1.0 - disc)) * uSunBoost;',
        '  }',
        /* the sun: limb darkening, a tight blinding aureole and a wide warm glow */
        '  float r = clamp(ang / uSunSize, 0.0, 1.0);',
        '  float limb = 0.55 + 0.45 * sqrt(1.0 - r * r);',
        '  float halo = exp(-ang * 5.0) * 0.22 + exp(-ang * 16.0) * 0.45 + exp(-ang * 55.0) * 1.6;',
        '  return (mix(uSun, vec3(1.0), 0.55) * disc * limb * 11.0 + uSun * halo) * uSunBoost;',
        '}',
        /* Curtains: each has a sharp folded lower hem, long vertical rays that fade upwards, dark
           gaps between the folds and a slow shimmer running along it. */
        'vec3 auroraBands(vec3 d) {',
        '  float h = d.y; if (h < 0.015) return vec3(0.0);',
        '  float u = atan(d.z, d.x) * 0.15915494; vec3 acc = vec3(0.0);',
        '  for (int i = 0; i < 3; i++) {',
        '    float fi = float(i); float drift = uTime * (0.003 + fi * 0.0017);',
        '    float bn = textureLod(uNoise, vec2(u * (2.0 + fi) + drift + fi * 0.37, 0.13 + fi * 0.31), 0.0).r;',
        '    float fold = textureLod(uNoise, vec2(u * (9.0 + fi * 3.0) - drift * 2.0 + fi * 0.11, 0.77), 0.0).g;',
        '    float yc = 0.11 + fi * 0.1 + 0.2 * (bn - 0.4) + 0.07 * (fold - 0.5); float dy = h - yc;',
        '    float lower = smoothstep(-0.006, 0.012, dy); float upper = exp(-max(dy, 0.0) * (7.5 + fi * 2.0 - 4.0 * fold));',
        /* rays lean with height so they converge towards the zenith like the real thing */
        '    float ru = u + (fold - 0.5) * 0.02 + h * h * 0.03 * sin(u * 25.13 + fi);',
        '    float r1 = textureLod(uNoise, vec2(ru * (31.0 + fi * 9.0) + drift * 5.0, fi * 0.21 + 0.03), 0.0).a;',
        '    float r2 = textureLod(uNoise, vec2(ru * (13.0 + fi * 4.0) - drift * 3.0, fi * 0.43 + 0.5), 0.0).a;',
        '    float rays = smoothstep(0.34, 0.82, r1 * 0.62 + r2 * 0.55);',
        '    float gap = smoothstep(0.36, 0.7, textureLod(uNoise, vec2(u * (3.0 + fi) - drift * 2.0, 0.55 + fi * 0.2), 0.0).b);',
        '    float shimmer = 0.82 + 0.18 * sin(uTime * 0.9 + u * 80.0 + fi * 2.1);',
        '    float inten = lower * upper * (0.1 + 1.25 * rays * rays) * gap * shimmer;',
        '    vec3 c = mix(vec3(0.45, 1.0, 0.42), vec3(0.05, 0.85, 0.5), smoothstep(0.0, 0.06, dy));',
        '    c = mix(c, vec3(0.08, 0.45, 0.85), smoothstep(0.07, 0.2, dy));',
        '    c = mix(c, vec3(0.6, 0.18, 0.85), smoothstep(0.17, 0.38, dy));',
        '    float hem = exp(-abs(dy - 0.006) * 130.0) * (0.45 + 0.9 * rays) * gap * lower;',
        '    acc += (c * inten + vec3(0.55, 1.0, 0.72) * hem * 0.45) * (1.0 - 0.22 * fi);',
        '  }',
        /* faint green airglow that ties the curtains to the horizon */
        '  return acc * 0.84 * smoothstep(0.015, 0.09, h) + vec3(0.02, 0.11, 0.09) * exp(-h * 9.0);',
        '}',
        'vec3 neonHaze(vec3 d) {',
        '  float h = max(d.y, 0.0); float az = atan(d.z, d.x) * 0.15915494;',
        '  float n1 = texture2D(uNoise, vec2(az * 4.0 + uTime * 0.003, 0.2)).r;',
        '  float n2 = texture2D(uNoise, vec2(az * 6.0 - uTime * 0.002, 0.7)).g;',
        '  vec3 c = mix(uNeonA, uNeonB, smoothstep(0.2, 0.8, n2));',
        '  c = mix(c, uNeonC, smoothstep(0.45, 0.95, n1) * 0.7);',
        '  float k = exp(-h * 11.0); c = mix((uNeonA + uNeonB) * 0.5, c, k);', /* only the glow at the horizon varies by direction, higher up it would read as columns */
        '  return c * (exp(-h * 7.0) * 0.8 + exp(-h * 2.4) * 0.22) * mix(0.95, 0.55 + 0.9 * n1, k) * uHaze;',
        '}',
        'vec4 cloudLayer(vec3 d) {',
        '  if (d.y < 0.004) return vec4(0.0);',
        '  vec2 uv = d.xz / (d.y + 0.16) * 0.5 + vec2(uTime * 0.0035, uTime * 0.0014);',
        '  float dens = texture2D(uNoise, uv * 0.33).r * 0.62 + texture2D(uNoise, uv * 0.93 + 0.31).g * 0.38;',
        '  vec2 sdir = normalize(uSunDir.xz + vec2(1e-5)) * 0.045;',
        '  float densS = texture2D(uNoise, (uv + sdir) * 0.33).r * 0.62 + texture2D(uNoise, (uv + sdir) * 0.93 + 0.31).g * 0.38;',
        '  float wisps = texture2D(uNoise, uv * 2.8 + 0.16).b;',
        '  dens += (wisps - 0.5) * 0.067;',
        '  float cov = smoothstep(uCover, uCover + 0.145, dens);',
        '  float shade = clamp(0.62 + (dens - densS) * 4.5, 0.0, 1.0);',
        '  float sd = max(dot(d, uSunDir), 0.0);',
        '  vec2 cuv = d.xz / (d.y + 0.36) * 0.21 + vec2(uTime * 0.0018, -uTime * 0.0009);',
        '  float cirrusN = texture2D(uNoise, cuv * vec2(0.9, 2.2)).g * 0.6 + texture2D(uNoise, cuv * vec2(1.8, 3.6) + 0.42).a * 0.4;',
        '  float cirrus = smoothstep(0.56, 0.84, cirrusN) * 0.28 * (1.0 - cov * 0.75);',
        /* small puffs high up, grouped by the big field, with lit edges against the sun */
        '  float puff = 0.0, puffRim = 0.0;',
        '  if (uRich > 0.5) {',
        '  vec2 puv = d.xz / (d.y + 0.24) * 0.62 + vec2(uTime * 0.0024, uTime * 0.0006);',
        '  float pn = texture2D(uNoise, puv * 1.7).g * 0.55 + texture2D(uNoise, puv * 4.1 + 0.6).r * 0.45;',
        '  float patchy = smoothstep(0.42, 0.66, texture2D(uNoise, puv * 0.37 + 0.71).r);',
        '  puff = smoothstep(0.55, 0.72, pn) * patchy * (1.0 - cov) * smoothstep(0.05, 0.22, d.y);',
        '  puffRim = puff * (1.0 - smoothstep(0.6, 0.76, pn));',
        '  }',
        '  vec3 col = mix(uCloudDark, uCloudLit, clamp(shade + 0.23 * (wisps - dens) - 0.12 * cov, 0.0, 1.0));',
        '  float rim = (1.0 - cov) * smoothstep(uCover - 0.04, uCover + 0.05, dens);',
        /* silver lining: the thin rim of a cloud between the eye and the sun burns */
        '  float lining = cov * (1.0 - smoothstep(uCover + 0.05, uCover + 0.2, dens)) * pow(clamp(sd, 0.0, 1.0), 7.0);',
        '  col += uSun * (rim * (0.45 + pow(clamp(sd, 0.0, 1.0), 5.0) * 2.2) + lining * 1.6 + cirrus * pow(clamp(sd, 0.0, 1.0), 9.0) * 1.5) * uSunBoost;',
        '  float fade = smoothstep(0.0, 0.14, d.y) * (0.92 - 0.25 * smoothstep(0.5, 1.0, d.y));',
        '  vec3 base = mix(uCloudLit, col, smoothstep(0.0, 0.35, cov + cirrus * 0.5));',
        '  float a = clamp(max(cov, cirrus) * fade, 0.0, 1.0);',
        '  float pa = puff * 0.72 * (1.0 - a);',
        '  vec3 pc = mix(uCloudDark, uCloudLit, 0.72) + uSun * puffRim * (0.12 + pow(clamp(sd, 0.0, 1.0), 4.0) * 0.9) * uSunBoost;',
        '  return vec4((base * a + pc * pa) / max(a + pa, 0.001), a + pa);',
        '}',
        'vec3 skyColor(vec3 d) {',
        '  vec3 col = skyGradient(d);',
        '  if (uAurora > 0.0) col += auroraBands(d) * uAurora;',
        '  if (uHaze > 0.0) col += neonHaze(d);',
        '  vec4 cl = cloudLayer(d);',
        '  col = mix(col, cl.rgb, cl.a * (uAurora > 0.0 ? 0.55 : 1.0));',
        '  col += sunLight(d) * (1.0 - cl.a * 0.55);',
        '  col = mix(col, uFog, exp(-abs(d.y) * 15.0) * uFogMix);',
        '  col += vec3(0.62, 0.75, 1.0) * uFlash * (0.3 + 0.7 * clamp(1.0 - abs(d.y) * 2.0, 0.0, 1.0));',
        '  return col;',
        '}'
    ].join('\n');
    const FINISH = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
    const DOME_V = 'varying vec3 vDir;\nvoid main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    const DOME_F = COMMON + '\nvarying vec3 vDir;\nvoid main() {\n  gl_FragColor = vec4(skyColor(normalize(vDir)), 1.0);' + FINISH + '}';

    /* Water (harbour) and salt mirror share one shader: wave normals from two scrolling lookups, the sky
       reflected, fresnel, sun glitter and vertical streaks for up to 12 glowing emitters. */
    const MIRROR_V = 'varying vec3 vWorld;\nvoid main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
    const MIRROR_F = COMMON + '\n' + [
        'uniform sampler2D uWave, uShore; uniform vec3 uDeep, uShallow; uniform float uWaveAmp, uBase, uFogNear, uFogFar, uCrack, uGloss, uWaterY;',
        'uniform vec2 uRing; uniform float uShoreOpacity;',
        'uniform vec4 uEmit[12]; uniform vec3 uEmitCol[12];',
        'varying vec3 vWorld;',
        'void main() {',
        '  vec2 p = vWorld.xz;',
        '  vec4 w1 = texture2D(uWave, p * 0.05 + vec2(uTime * 0.021, uTime * 0.013));',
        '  vec4 w2 = texture2D(uWave, p * 0.13 + vec2(-uTime * 0.03, uTime * 0.019));',
        '  vec2 g = (w1.xy + w2.xy - 1.0) * uWaveAmp;',
        '  vec3 n = normalize(vec3(g.x, 1.0, g.y));',
        '  vec3 V = cameraPosition - vWorld; float dist = length(V); V /= dist;',
        '  float ndv = clamp(dot(n, V), 0.0, 1.0);',
        '  float F = uBase + (1.0 - uBase) * pow(1.0 - ndv, 4.0);',
        '  vec3 R = reflect(-V, n); R.y = abs(R.y) + 0.002;',
        '  vec3 refl = skyColor(normalize(R));',
        '  vec2 shoreUv = vec2(atan(R.x, R.z) / 3.14159265, (R.y / max(length(R.xz), 0.001) + uRing.x) * uRing.y);',
        '  vec4 shore = texture2D(uShore, shoreUv);',
        '  refl = mix(refl, shore.rgb, shore.a * uShoreOpacity * 0.78);',
        '  float sd = max(dot(normalize(R), uSunDir), 0.0);',
        '  float sparkle = smoothstep(0.55, 0.95, texture2D(uNoise, p * 0.31 + uTime * 0.02).a);',
        '  refl += uSun * (pow(sd, 380.0) * 20.0 * (0.4 + sparkle) + pow(sd, 36.0) * 0.55) * uSunBoost;',
        '  vec3 col = mix(mix(uDeep, uShallow, w1.z * 0.55), refl, F);',
        '  float foam = smoothstep(0.76, 0.94, w1.z * 0.6 + w2.z * 0.4) * (1.0 - step(0.5, uCrack));',
        '  col += vec3(0.75, 0.88, 0.96) * foam * 0.22;',
        '  vec2 toP = vWorld.xz - cameraPosition.xz; float dP = length(toP);',
        '  for (int i = 0; i < 12; i++) {',
        '    vec4 e = uEmit[i]; if (e.w <= 0.0) continue;',
        '    vec2 toE = e.xz - cameraPosition.xz; float dE = length(toE);',
        '    float cs = dot(toP, toE) / max(dP * dE, 1e-3);',
        '    float lat = sqrt(max(1.0 - cs * cs, 0.0)) * dP;',
        '    float spread = 1.05 + dE * 0.015 + abs(g.x + g.y) * 1.5 + e.w * 0.12;',
        '    float cam = max(cameraPosition.y - uWaterY, 1.0);',
        '    float near = dE * cam / (cam + e.y);',
        '    float along = smoothstep(near - 10.0, near + 8.0, dP) * (1.0 - smoothstep(dE - 4.0, dE + 14.0, dP));',
        '    float ripple = 0.48 + 0.52 * texture2D(uNoise, vec2(p.x * 0.025 + p.y * 0.14, uTime * 0.045 + float(i))).r;',
        '    col += uEmitCol[i] * exp(-lat * lat / (spread * spread + 0.0001)) * along * ripple * step(0.0, cs) * 1.05;',
        '  }',
        '  float fogK = smoothstep(uFogNear, uFogFar, dist);',
        '  float alpha = 1.0;',
        '  float alpha0 = 0.0;', '  if (uCrack > 0.0) {',
        '    float cell = texture2D(uNoise, p * 0.012).b; float cr = smoothstep(0.78, 0.9, cell);',
        '    col += uSun * pow(sd, 180.0) * sparkle * 0.55;',
        '    col = mix(col, col * 0.78 + uShallow * 0.3, cr * 0.5 * (1.0 - fogK));',
        /* the flat is not one white sheet: brine pools that mirror, rose and grey-blue fields of crust, pressure ridges */
        '    if (uRich > 0.5) {',
        '    float pool = smoothstep(0.55, 0.66, texture2D(uNoise, p * 0.0031 + 0.3).r * 0.7 + texture2D(uNoise, p * 0.014).g * 0.3);',
        '    float field = texture2D(uNoise, p * 0.0017 + 0.71).g;',
        '    col *= mix(vec3(1.06, 0.86, 0.82), vec3(0.84, 0.9, 1.02), smoothstep(0.3, 0.7, field)) * (0.86 + 0.24 * texture2D(uNoise, p * 0.037).a);',
        '    float ridge = smoothstep(0.84, 0.97, texture2D(uNoise, p * vec2(0.021, 0.017) + field * 0.6).b) * (1.0 - pool);',
        '    col = mix(col, col * 1.35 + uSun * 0.08, ridge * (1.0 - fogK));',
        '    col = mix(col, refl * 0.82, pool * 0.7);',
        '    alpha = clamp(F * 1.1 + 0.28 + uGloss + pool * 0.35 + ridge * 0.3, 0.0, 0.96);',
        /* polygons of crust with raised pale rims and a shaded groove, clear beside the road */
        '    float hexFade = 1.0 - smoothstep(45.0, 170.0, dist);',
        '    if (hexFade > 0.0) {',
        '      vec2 h = p / 3.6 + (texture2D(uNoise, p * 0.017).rg - 0.5) * 0.9;',
        '      vec2 a = mod(h, vec2(1.0, 1.732)) - vec2(0.5, 0.866), b = mod(h - vec2(0.5, 0.866), vec2(1.0, 1.732)) - vec2(0.5, 0.866);',
        '      vec2 c = abs(dot(a, a) < dot(b, b) ? a : b);',
        '      float edge = 0.5 - max(c.x, dot(c, vec2(0.5, 0.866))), aa = fwidth(edge) + 1e-4;',
        '      float rim = (1.0 - smoothstep(0.022 - aa, 0.034 + aa, edge)) * min(1.0, 0.05 / aa);',
        '      float groove = (1.0 - smoothstep(0.04, 0.14 + aa, edge)) * (1.0 - rim);',
        '      col *= 1.0 - groove * 0.24 * hexFade;',
        '      col = mix(col, vec3(1.08, 1.02, 0.97), rim * 0.8 * hexFade);',
        '      alpha0 = max(rim, groove * 0.7) * hexFade * 0.85;',
        '    }',
        '    } else alpha = clamp(F * 1.1 + 0.28 + uGloss, 0.0, 0.96);',
        '    alpha = max(alpha, alpha0);',
        '  }',
        '  col = mix(col, uFog, fogK);',
        /* the mirage: far out the hot flat turns into a shivering mirror of the ranges and the sky */
        '  if (uCrack > 0.0) {',
        '    float mir = smoothstep(150.0, 420.0, dist) * (1.0 - smoothstep(1500.0, 3200.0, dist));',
        '    float az = atan(R.x, R.z);',
        '    vec2 muv = vec2(shoreUv.x + sin(az * 260.0 + uTime * 2.3) * 0.0006, shoreUv.y + sin(az * 170.0 - uTime * 3.1 + dist * 0.05) * 0.0035);',
        '    vec4 far = texture2D(uShore, muv);',
        '    vec3 image = mix(skyColor(normalize(vec3(R.x, R.y + 0.012, R.z))), far.rgb, far.a * uShoreOpacity);',
        '    float band = 0.82 + 0.18 * sin(dist * 0.075 + sin(az * 40.0) * 2.0 + uTime * 0.6);',
        '    col = mix(col, image * 0.97, mir * band);',
        '    alpha = max(alpha, mir * band);',
        '  }',
        '  gl_FragColor = vec4(col, alpha);'
    ].join('\n') + FINISH + '}';

    /* GPU weather: every particle is a camera facing quad stretched along its apparent velocity. */
    const WX_V = [
        'uniform float uTime, uFlutter, uLenK, uRound, uNear; uniform vec3 uFall, uBox, uCamVel; uniform vec2 uSize;',
        'uniform vec4 uEmit[12]; uniform vec3 uEmitCol[12];',
        'attribute vec4 aSeed; varying vec2 vUv; varying float vFade; varying float vSoft; varying vec3 vLamp;',
        'void main() {',
        '  vec3 vel = uFall * (0.8 + 0.4 * aSeed.w);',
        /* depth layers: a quarter of the particles live in a small box right around the eye */
        '  float close = step(aSeed.w, 0.25) * uNear;',
        '  vec3 box = uBox * mix(1.0, 0.42, close);',
        '  vec3 origin = cameraPosition - box * 0.5;',
        '  vec3 p = origin + mod(aSeed.xyz * box - vel * uTime - origin, box);',
        '  p.x += sin(uTime * 1.3 + aSeed.w * 40.0) * uFlutter; p.z += cos(uTime * 1.1 + aSeed.w * 31.0) * uFlutter;',
        '  vec3 rel = vel - uCamVel; float sp = length(rel); vec3 ax = rel / max(sp, 0.001);',
        '  vec3 toCam = cameraPosition - p; float d = length(toCam);',
        '  vec3 side = normalize(cross(ax, toCam / max(d, 0.001)) + vec3(1e-5));',
        '  float len = clamp(sp * uLenK, 0.05, 5.0);',
        /* big and small flakes; what passes close to the lens turns into a soft, faint blur */
        '  float grain = fract(aSeed.w * 17.31);',
        '  vSoft = 1.0 - smoothstep(1.5, 8.0, d);',
        '  float wide = uSize.x * (uRound > 0.5 ? 0.45 + 1.25 * grain * grain : 0.6 + 0.8 * grain) * (1.0 + vSoft * uRound * 1.6);',
        '  if (uRound > 0.5) len *= wide / max(uSize.x, 0.001) * 0.9;',
        '  vec3 world = p + ax * position.y * max(len, uRound > 0.5 ? wide : 0.0) + side * position.x * wide;',
        '  vUv = position.xy + 0.5;',
        '  vFade = smoothstep(box.x * 0.5, box.x * 0.28, d) * smoothstep(0.6, 3.0, d) * (1.0 - 0.45 * vSoft);',
        /* street lamps and signs light up the drops that fall past them */
        '  vLamp = vec3(0.0);',
        '  for (int i = 0; i < 12; i++) { vec4 e = uEmit[i]; if (e.w <= 0.0) continue;',
        '    vec3 dp = p - vec3(e.x, e.y * 0.6, e.z); vLamp += uEmitCol[i] * (26.0 / (26.0 + dot(dp, dp))); }',
        '  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);',
        '}'
    ].join('\n');
    const WX_F = [
        'uniform vec3 uColor; uniform float uAlpha, uRound;',
        'varying vec2 vUv; varying float vFade; varying float vSoft; varying vec3 vLamp;',
        'void main() {',
        '  vec2 c = vUv * 2.0 - 1.0;',
        '  float a = uRound > 0.5 ? 1.0 - smoothstep(0.35 * (1.0 - vSoft), 1.0, length(c)) : (1.0 - smoothstep(0.2, 1.0, abs(c.x))) * (1.0 - 0.6 * abs(c.y));',
        '  float lamp = min(dot(vLamp, vec3(0.6)), 1.0);',
        '  gl_FragColor = vec4(uColor + vLamp * 1.8, a * uAlpha * vFade * (1.0 + lamp * 0.8));',
        '}'
    ].join('\n');
    const WEATHER = {
        rain: { max: 1500, fall: [-1.2, -17, 0.6], box: [36, 24, 36], size: [0.05, 0], lenK: 0.06, flutter: 0, color: null, alpha: 0.6, round: 0, additive: false },
        snow: { max: 1000, fall: [1.1, -1.7, 0.6], box: [30, 18, 30], size: [0.22, 0], lenK: 0.012, flutter: 0.7, color: '#ffffff', alpha: 0.95, round: 1, additive: false },
        sand: { max: 400, fall: [-11, -0.6, 3], box: [40, 12, 40], size: [0.06, 0], lenK: 0.05, flutter: 0.2, color: null, alpha: 0.5, round: 0, additive: false },
        sparks: { max: 400, fall: [0.5, 3.2, 0.4], box: [60, 26, 60], size: [0.12, 0], lenK: 0.02, flutter: 1.1, color: '#ff9a3a', alpha: 1.0, round: 1, additive: true },
        motes: { max: 400, fall: [0.4, -0.15, 0.2], box: [50, 16, 50], size: [0.09, 0], lenK: 0.006, flutter: 1.4, color: '#fff6e0', alpha: 0.9, round: 1, additive: true }
    };

    /* Splashes: small rings that open where rain hits the road and its verge, fixed in the world. */
    const SPLASH_V = [
        'uniform float uTime, uLevel;',
        'attribute vec4 aAt;',
        'varying vec2 vUv; varying float vA; varying float vU;',
        'void main() {',
        '  float t = uTime * 2.3 + aAt.w * 7.0; float u = fract(t);',
        '  vec3 p = aAt.xyz;',
        '  p.x += fract(floor(t) * 0.371 + aAt.w * 3.1) * 2.4 - 1.2; p.z += fract(floor(t) * 0.593 + aAt.w * 5.3) * 2.4 - 1.2;',
        '  float d = length(cameraPosition - p);',
        '  vA = (1.0 - u) * (1.0 - smoothstep(22.0, 46.0, d)) * step(fract(aAt.w * 9.7), uLevel);',
        '  vU = u; vUv = position.xz;',
        '  vec3 world = p + position * (0.03 + u * 0.13);',
        '  gl_Position = vA > 0.01 ? projectionMatrix * viewMatrix * vec4(world, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);',
        '}'
    ].join('\n');
    const SPLASH_F = [
        'uniform vec3 uColor;',
        'varying vec2 vUv; varying float vA; varying float vU;',
        'void main() {',
        '  float r = length(vUv);',
        '  float ring = smoothstep(0.62, 0.82, r) * (1.0 - smoothstep(0.84, 1.0, r));',
        '  float crown = (1.0 - smoothstep(0.0, 0.26, r)) * (1.0 - smoothstep(0.0, 0.2, vU)) * 0.55;',
        '  gl_FragColor = vec4(uColor, (ring + crown) * vA * 0.36);'
    ].join('\n') + FINISH + '}';

    /* ---- helpers ----------------------------------------------------------- */
    function rgb(hex) { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
    function mixHex(a, b, t) { const A = rgb(a), B = rgb(b); return 'rgb(' + A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',') + ')'; }
    function shade(hex, k) { const A = rgb(hex); return 'rgb(' + A.map(v => Math.round(clamp(v * k, 0, 255))).join(',') + ')'; }

    /* Periodic 1D noise so the silhouette closes around the ring. */
    function ridge1D(rnd, W, periods, ridged) {
        const lats = periods.map(p => { const a = new Float32Array(p); for (let i = 0; i < p; i++) a[i] = rnd(); return a; });
        return x => {
            let v = 0, amp = 1, tot = 0;
            for (let o = 0; o < periods.length; o++) {
                const p = periods[o], f = x / W * p, i0 = Math.floor(f), t0 = f - i0, t = t0 * t0 * (3 - 2 * t0);
                let s = lats[o][i0 % p] * (1 - t) + lats[o][(i0 + 1) % p] * t;
                if (ridged) s = 1 - Math.abs(2 * s - 1);
                v += s * amp; tot += amp; amp *= 0.5;
            }
            return v / tot;
        };
    }
    /* Bake an obliquely viewed height field into the panorama once. The sun catches
       the spurs facing it, and exposed cliffs stay darker than snow-filled gullies. */
    function massif(g, rnd, width, base, relief, colours, capped) {
        const height = 384, canvas = document.createElement('canvas');
        canvas.width = width; canvas.height = height;
        const ctx = canvas.getContext('2d'), pixels = ctx.createImageData(width, height);
        const [shadow, light, snow, ice, mist] = colours.map(c => rgb(c || '#ffffff'));
        const noise = lattice(rnd, 256);
        function sample(x, z) {
            const i = Math.floor(x), j = Math.floor(z);
            const a = i & 255, b = (i + 1) & 255, c = (j & 255) * 256, d = ((j + 1) & 255) * 256;
            const tx = x - i, tz = z - j;
            return (noise[c + a] * (1 - tx) + noise[c + b] * tx) * (1 - tz)
                + (noise[d + a] * (1 - tx) + noise[d + b] * tx) * tz;
        }
        // The large and small ridges wrap at the same longitude.
        const ridge = new Float32Array(width);
        for (let n = 0; n < 23; n++) {
            const centre = rnd() * width, peak = .43 + rnd() * .49, slope = .003 + rnd() * .0035;
            for (let x = 0; x < width; x++) {
                const d = Math.abs(x - centre);
                ridge[x] = Math.max(ridge[x], peak - Math.min(d, width - d) * slope);
            }
        }
        let row = new Float32Array(width), prev = new Float32Array(width);
        const cut = new Float32Array(width).fill(base);
        for (let z = 0; z < 168; z++) {
            const t = z / 167;
            for (let x = 0; x < width; x++) {
                const drift = (sample(x / 8, 41 + z * .041) - .5) * 6
                    + (sample(x / 32, 3 + z * .015) - .5) * 25
                    + (sample(x / 128, 28 + z * .006) - .5) * 143 * t;
                const f = x + drift + width, k = Math.floor(f), blend = f - k;
                const crest = ridge[k % width] * (1 - blend) + ridge[(k + 1) % width] * blend;
                const folds = Math.abs(sample(f / 32, 9 + z / 41) - .5) * .17
                    + Math.abs(sample(f / 8, 2 + z / 14) - .5) * .075
                    + sample(f / 2, z / 4) * .019;
                row[x] = base - relief * ((crest - folds) * (1 - t * .64) - t * .4);
            }
            if (z) for (let x = 0; x < width; x++) {
                const y = Math.floor(row[x]), top = Math.floor(prev[x]);
                if (y < top || top >= base) continue;
                const slope = (row[(x + 1) % width] - row[(x + width - 1) % width]) * .5;
                const depth = row[x] - prev[x], len = Math.hypot(slope, depth, 1);
                const lit = clamp(.43 - slope / len * 1.15 + depth / len * .14, 0, 1);
                const h = (base - y) / relief;
                const cap = capped ? clamp((h + .18 * depth / len - .48 + .07 * sample(x / 4, z / 5)) * 14, 0, 1) : 0;
                const haze = clamp(.15 + t * .27 + (.51 - h) * 1.22, .09, 1);
                for (let j = Math.max(0, top); j <= Math.min(height - 1, y); j++) {
                    const p = (j * width + x) * 4;
                    for (let c = 0; c < 3; c++) {
                        const rock = shadow[c] + lit * (light[c] - shadow[c]);
                        const tint = ice[c] + lit * (snow[c] - ice[c]);
                        pixels.data[p + c] = ((1 - cap) * rock + cap * tint) * (1 - haze) + mist[c] * haze;
                    }
                    pixels.data[p + 3] = 255;
                }
                cut[x] = y;
            }
            const swap = prev; prev = row; row = swap;
        }
        ctx.putImageData(pixels, 0, 0);
        ctx.fillStyle = 'rgb(' + mist.join(',') + ')';
        for (let x = 0; x < width; x++) ctx.fillRect(x, cut[x], 1, height);
        g.drawImage(canvas, 0, 0);
    }
    function drawRing(biomeId, look) {
        const W = 2048, H = 384;
        const c = document.createElement('canvas');
        c.width = W * 2; c.height = H * 2;
        const g = c.getContext('2d');
        g.scale(2, 2);
        const rnd = seeded(AD.hashString('ring/' + biomeId));
        const night = !!look.night;
        /* Aerial perspective layers melt cleanly into the fog/horizon instead of a harsh dark strip. */
        const mistC = mixHex(look.fog, look.skyHorizon, 0.48);
        const farC = night ? mixHex(look.fog, look.skyTop, 0.35) : mixHex(look.fog, look.skyTop, 0.26);
        const midC = night ? mixHex(look.fog, '#0d1526', 0.42) : mixHex(look.fog, '#35404f', 0.16);
        const nearC = night ? mixHex(look.fog, '#070b18', 0.55) : mixHex(look.fog, '#222830', 0.30);
        const baseY = H - 34;
        const poly = (fn, color, snow) => {
            g.beginPath(); g.moveTo(0, H);
            for (let x = 0; x <= W; x += 4) g.lineTo(x, fn(x));
            g.lineTo(W, H); g.closePath();
            g.fillStyle = color; g.fill();
            if (snow) {
                g.save(); g.globalCompositeOperation = 'source-atop';
                const gr = g.createLinearGradient(0, 40, 0, H);
                gr.addColorStop(0, snow); gr.addColorStop(0.55, 'rgba(255,255,255,0)');
                g.fillStyle = gr; g.fillRect(0, 0, W, H); g.restore();
            }
        };
        const mountains = (color, amp, base, periods, ridged, snow) => {
            const f = ridge1D(rnd, W, periods, ridged);
            poly(x => base - amp * Math.pow(f(x), 1.2), color, snow);
        };
        const skyline = (color, minH, maxH, wMin, wMax, lights, density) => {
            let x = 0;
            while (x < W) {
                const w = wMin + rnd() * (wMax - wMin);
                const h = minH + Math.pow(rnd(), 1.55) * (maxH - minH);
                const setback = rnd(), spire = rnd(), hue = win[Math.floor(rnd() * win.length)];
                for (const ox of [0, -W]) {
                    if (ox && x + w < W) continue;
                    g.fillStyle = color; g.fillRect(x + ox, baseY - h, w, h + 40);
                    if (setback < 0.46) {
                        g.fillRect(x + ox + w * 0.25, baseY - h - 12, w * 0.5, 14);
                        if (spire < 0.56) {
                            g.fillRect(x + ox + w * .46, baseY - h - 26, 1, 24);
                            g.fillStyle = '#ff5648'; g.fillRect(x + ox + w * .46, baseY - h - 26, 1.5, 2);
                        }
                    }
                    g.fillStyle = '#060e1e70'; g.fillRect(x + ox, baseY - h, w * .29, h);
                    if (h > 58 && spire > .65) {
                        g.fillStyle = hue;
                        g.fillRect(x + ox + w * .3, baseY - h, .9, h * .71);
                        g.fillRect(x + ox + w * .3, baseY - h, w * .68, 1.5);
                    }
                    if (lights && w > 6) {
                        for (let yy = baseY - h + 6; yy < baseY - 12; yy += 6) {
                            for (let xx = x + 3; xx < x + w - 3; xx += 5) {
                                if (rnd() > density) continue;
                                g.fillStyle = spire < .7 ? hue : lights[Math.floor(rnd() * lights.length)];
                                g.fillRect(xx + ox, yy, 2.5, 1.4);
                            }
                        }
                    }
                }
                x += w + 1 + rnd() * 3;
            }
        };
        const win = ['#ffd9a0', '#ffc070', '#8fe8ff', '#ff7ad0', '#fff2cc'];
        if (biomeId === 'alpine') {
            massif(g, rnd, W, 310, 307, ['#8295b0', '#e3b496', '#fff6db', '#bccde2', '#ffdfbe'], true);
            massif(g, rnd, W, 323, 229, ['#415e80', '#a79583', '#ffebd4', '#91b2d8', '#b9cddd'], true);
            mountains('#6e8793', 112, baseY - 10, [5, 11, 22, 41], true, null);
            mountains(nearC, 56, baseY + 8, [7, 15, 31], false, null);
        } else if (biomeId === 'glacier') {
            massif(g, rnd, W, 322, 281, ['#21396d', '#5270b1', '#a6f1ff', '#6495e2', '#557fa1'], true);
            massif(g, rnd, W, 350, 217, ['#142c51', '#306491', '#85dada', '#4b8aa9', '#457596'], true);
            mountains(midC, 125, baseY + 2, [6, 13, 25], true, 'rgba(130,195,245,0.48)');
            mountains(nearC, 58, baseY + 10, [8, 17, 33], true, null);
        } else if (biomeId === 'desert') {
            const mesa = (color, amp, base, n, q) => {
                const f = ridge1D(rnd, W, [n, n * 2, n * 5], false);
                poly(x => base - Math.round(amp * Math.pow(f(x), 1.18) / q) * q, color, 'rgba(255,200,138,0.35)');
            };
            massif(g, rnd, W, 335, 219, ['#9a697f', '#df9081', null, null, '#ffc197'], false);
            for (let x = 35; x < W - 65; x += 145 + rnd() * 145) {
                const y = 114 + 117 * rnd(), w = 12 + rnd() * 32;
                g.beginPath(); g.moveTo(x - w * 2, baseY); g.lineTo(x - w * .64, y + 51);
                g.lineTo(x - w * .48, y + 4); g.lineTo(x - w * .3, y); g.lineTo(x + w * .63, y);
                g.lineTo(x + w * .67, y + 9); g.lineTo(x + w * .5, y + 12);
                g.lineTo(x + w * .67, y + 66); g.lineTo(x + w * 2.4, baseY);
                g.closePath(); g.fillStyle = '#b76959'; g.fill();
                g.save(); g.clip();
                g.fillStyle = '#ffa767'; g.fillRect(x + w * .26, y, w * 2, 196);
                g.fillStyle = '#84365450';
                for (let j = 0; j < 11; j++) g.fillRect(x - w, y + j * 9, 2 * w, 1 + rnd() * 3);
                g.restore();
            }
            mesa('#ba7970', 118, baseY - 10, 4, 22);
            mesa('#975863', 88, baseY + 2, 6, 16);
            mesa(nearC, 42, baseY + 12, 9, 10);
        } else if (biomeId === 'salt') {
            massif(g, rnd, W, 318, 262, ['#8f9ccc', '#e9bcc0', '#fff6f4', '#c3cdef', '#dcc4d3'], true);
            massif(g, rnd, W, 338, 196, ['#514c80', '#e0937c', '#fff1ea', '#9c9bd0', '#b8a2bd'], true);
            mountains('#6c5d85', 66, baseY + 1, [7, 15, 31], true, 'rgba(255,190,170,0.35)');
            mountains(mixHex(look.fog, '#6a5a86', 0.4), 30, baseY + 7, [9, 21, 47], true, null);
        } else if (biomeId === 'forest') {
            mountains('#95b4ad', 182, baseY - 45, [3, 7, 15], false, null);
            for (const [layer, colour] of ['#6b9999', '#407778', '#234d57'].entries()) {
                const f = ridge1D(rnd, W, [4, 9, 19, 40], false);
                const hill = x => baseY - 47 + layer * 24 - (135 - layer * 39) * f(x);
                poly(hill, colour, null);
                for (let x = 0; x < W; x += 3) {
                    const h = (9 + rnd() * 16) * (1 + layer * .42), y = hill(x) + 3;
                    g.beginPath(); g.moveTo(x, y - h); g.lineTo(x - h * .19, y);
                    g.lineTo(x + h * .18, y); g.closePath(); g.fill();
                }
            }
        } else if (biomeId === 'harbour') {
            mountains(mistC, 96, baseY - 14, [3, 8, 17], false, null);
            skyline(farC, 46, 151, 14, 35, win, 0.25);
            skyline(midC, 22, 66, 9, 24, win, 0.38);
            skyline(nearC, 12, 36, 7, 18, win, 0.48);
            g.fillStyle = nearC;
            for (let x = 80; x < W; x += 280 + rnd() * 340) { g.fillRect(x, baseY - 92, 4, 92); g.fillRect(x - 18, baseY - 92, 38, 4); g.fillRect(x + 18, baseY - 92, 2, 30); }
        } else if (biomeId === 'metro') {
            skyline(mistC, 80, 225, 14, 34, win, 0.18);
            skyline(farC, 54, 175, 12, 28, win, 0.3);
            skyline(midC, 34, 125, 12, 30, win, 0.42);
            skyline(nearC, 16, 70, 14, 34, win, 0.52);
        } else if (biomeId === 'industry') {
            skyline(farC, 24, 99, 16, 44, ['#ffb060', '#ffd9a0'], 0.18);
            for (let x = 105; x < W - 60; x += 420) {
                const y = 169 + rnd() * 81;
                g.fillStyle = '#453349'; g.beginPath(); g.moveTo(x - 47, baseY);
                g.quadraticCurveTo(x - 14, y + 52, x - 30, y); g.lineTo(x + 30, y);
                g.quadraticCurveTo(x + 14, y + 52, x + 47, baseY); g.closePath(); g.fill();
                g.fillStyle = '#f69962'; g.fillRect(x - 30, y + 3, 60, 2);
            }
            const smoke = (x, h, w) => {
                g.fillStyle = midC; g.fillRect(x, baseY - h, w, h + 30);
                g.fillStyle = nearC; g.fillRect(x, baseY - h, w, 6);
            };
            for (let x = 80; x < W; x += 140 + rnd() * 240) smoke(x, 105 + rnd() * 115, 9 + rnd() * 8);
            skyline(nearC, 12, 40, 20, 50, ['#ffb060'], 0.08);
            for (let k = 0; k < 6; k++) {
                const x = 160 + k * 340 + rnd() * 100, y = baseY - 135 - rnd() * 45;
                const gr = g.createRadialGradient(x, y, 2, x, y, 52);
                gr.addColorStop(0, 'rgba(255,205,110,0.92)'); gr.addColorStop(0.32, 'rgba(255,110,30,0.45)'); gr.addColorStop(1, 'rgba(255,60,0,0)');
                g.fillStyle = gr; g.fillRect(x - 52, y - 52, 104, 104);
                g.fillStyle = nearC; g.fillRect(x - 2, y + 6, 4, baseY - y);
            }
        }
        /* Aerial haze pools in front of the foot of the far ranges, so they stand in the air and not on the picture. */
        g.save(); g.globalCompositeOperation = 'source-atop';
        const hazeTint = rgb(look.fog), haze = g.createLinearGradient(0, H - 190, 0, H - 60);
        haze.addColorStop(0, 'rgba(' + hazeTint + ',0)'); haze.addColorStop(1, 'rgba(' + hazeTint + ',' + (night ? 0.3 : 0.55) + ')');
        g.fillStyle = haze; g.fillRect(0, H - 190, W, 190);
        g.restore();
        /* The foot dissolves seamlessly into horizon mist so no black seam appears against water or ground. */
        g.save(); g.globalCompositeOperation = 'destination-out';
        const fade = g.createLinearGradient(0, H - 108, 0, H);
        fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(0.6, 'rgba(0,0,0,0.55)'); fade.addColorStop(1, 'rgba(0,0,0,1)');
        g.fillStyle = fade; g.fillRect(0, H - 108, W, 108);
        g.restore();
        return c;
    }

    /* ---- the sky ------------------------------------------------------------------ */
    AD.createSky = function (T, scene, look, q, track) {
        const biomeId = track && track.biomeId ? track.biomeId : 'alpine';
        const cfg = SKY[biomeId] || SKY.alpine;
        const night = !!look.night;
        let reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
        let glq = q;
        const col = hex => new T.Color(hex);
        const disposables = [];
        const own = o => { disposables.push(o); return o; };
        const root = new T.Group();
        root.name = 'sky';
        scene.add(root);

        AD.atmos.noise(T);
        atU.uAtCloud.value = CLOUD_SHADE[biomeId] || 0;
        const nd = noiseData();
        const noiseTex = own(dataTex(T, nd.rgba, nd.N)), waveTex = own(dataTex(T, nd.nrm, nd.M));

        const sd = AD.sunDirection(look, 0);
        const top = col(look.skyTop), horizon = col(look.skyHorizon);
        const U = {
            uNoise: { value: noiseTex }, uTime: { value: 0 }, uCover: { value: cfg.cover }, uNight: { value: night ? 1 : 0 },
            uAurora: { value: cfg.aurora ? 1 : 0 }, uHaze: { value: cfg.haze }, uSunBoost: { value: 1 }, uSunSize: { value: cfg.sun }, uFogMix: { value: 0.55 },
            uFlash: { value: 0 }, uRich: { value: q && q.casters >= 2 ? 1 : 0 },
            uTop: { value: top }, uMid: { value: top.clone().lerp(horizon, 0.28) }, uHorizon: { value: horizon }, uFog: { value: col(look.fog) },
            uGround: { value: col(look.ground).multiplyScalar(0.7) }, uSun: { value: col(look.sun) },
            uSunDir: { value: new T.Vector3(sd[0], sd[1], sd[2]) },
            uCloudLit: { value: col(cfg.lit) }, uCloudDark: { value: col(cfg.dark) },
            uNeonA: { value: col(cfg.na || '#ffffff') }, uNeonB: { value: col(cfg.nb || '#ffffff') }, uNeonC: { value: col(cfg.nc || '#ffffff') }
        };
        const baseCover = cfg.cover, baseFog = U.uFog.value.clone();

        /* Dome. */
        const domeMat = own(new T.ShaderMaterial({ uniforms: Object.assign({}, U), vertexShader: DOME_V, fragmentShader: DOME_F, side: T.BackSide, depthWrite: false, depthTest: false, fog: false }));
        const dome = new T.Mesh(own(new T.SphereGeometry(3000, 48, 24)), domeMat);
        dome.frustumCulled = false; dome.renderOrder = -10; dome.name = 'sky-dome';
        root.add(dome);

        /* The lower rim extends below the horizon. Use the same projection in the mirror. */
        const ringRadius = 2300, ringHeight = { alpine: 880, glacier: 850, forest: 830, desert: 870,
            harbour: 890, metro: 1170, salt: 930, industry: 960 }[biomeId] || 900;
        const ringBase = ringHeight * .125;
        let ring = null;
        if (['alpine', 'glacier', 'desert', 'salt', 'forest', 'harbour', 'metro', 'industry'].indexOf(biomeId) >= 0) {
            const tex = own(new T.CanvasTexture(drawRing(biomeId, look)));
            tex.colorSpace = T.SRGBColorSpace; tex.wrapS = T.RepeatWrapping; tex.repeat.set(2, 1); tex.anisotropy = 4;
            ring = new T.Mesh(own(new T.CylinderGeometry(ringRadius, ringRadius, ringHeight, 128, 1, true)),
                own(new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: T.BackSide, fog: false })));
            ring.position.y = ringHeight / 2 - ringBase; ring.frustumCulled = false; ring.renderOrder = -9; ring.name = 'sky-ring';
            if (biomeId === 'desert' || biomeId === 'salt') {
                /* Heat haze: the foot of the far ranges swims in the hot air over the flats. */
                ring.material.onBeforeCompile = shader => {
                    shader.uniforms.uTime = U.uTime;
                    shader.fragmentShader = 'uniform float uTime;\n' + shader.fragmentShader.replace('#include <map_fragment>',
                        'float hz = 1.0 - smoothstep(0.12, 0.26, vMapUv.y);\n' +
                        'vec2 huv = vMapUv + vec2(sin(vMapUv.y * 330.0 - uTime * 5.0 + vMapUv.x * 90.0) * 0.00065, sin(vMapUv.x * 420.0 + uTime * 3.3 + vMapUv.y * 150.0) * 0.0042) * hz;\n' +
                        'diffuseColor *= texture2D(map, huv);');
                };
                ring.material.customProgramCacheKey = () => 'agdrift-ring-heat';
            }
            root.add(ring);
        }

        /* Stars. */
        let stars = null;
        const starCount = Math.round(cfg.stars * (glq && glq.weather ? clamp(0.5 + glq.weather * 0.5, 0.6, 1.2) : 1));
        if (starCount > 0) {
            const rnd = seeded(AD.hashString('stars/' + biomeId)), pos = new Float32Array(starCount * 3), dat = new Float32Array(starCount * 3);
            for (let i = 0; i < starCount; i++) {
                const y = Math.pow(rnd(), 0.8) * 0.97 + 0.03, a = rnd() * Math.PI * 2, r = Math.sqrt(1 - y * y);
                pos[i * 3] = Math.cos(a) * r * 2900; pos[i * 3 + 1] = y * 2900; pos[i * 3 + 2] = Math.sin(a) * r * 2900;
                dat[i * 3] = 1.3 + Math.pow(rnd(), 3) * 2.4; dat[i * 3 + 1] = rnd() * 6.28; dat[i * 3 + 2] = rnd();
            }
            const geo = own(new T.BufferGeometry());
            geo.setAttribute('position', new T.BufferAttribute(pos, 3));
            geo.setAttribute('aStar', new T.BufferAttribute(dat, 3));
            const starMat = own(new T.ShaderMaterial({
                uniforms: { uTime: U.uTime, uDpr: { value: glq && glq.dpr ? glq.dpr : 1 }, uDim: { value: cfg.haze > 0.8 ? 0.45 : 1 } },
                vertexShader: 'uniform float uTime, uDpr; attribute vec3 aStar; varying float vA; varying float vH; varying float vTint;\nvoid main() { vec3 p = normalize(position); vH = p.y; vTint = aStar.z; float tw = 0.65 + 0.35 * sin(uTime * (1.8 + aStar.z * 2.4) + aStar.y * 5.0); vA = tw * (0.74 + 0.26 * sin(uTime * (5.0 + aStar.z * 6.0) + aStar.y * 11.0)); gl_PointSize = aStar.x * uDpr; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
                fragmentShader: 'uniform float uDim; varying float vA; varying float vH; varying float vTint;\nvoid main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = (1.0 - smoothstep(0.2, 1.0, d)) * vA * uDim * smoothstep(0.03, 0.3, vH); vec3 tint = mix(vec3(0.74, 0.86, 1.0), mix(vec3(1.0), vec3(1.0, 0.85, 0.64), smoothstep(0.55, 0.95, vTint)), smoothstep(0.1, 0.6, vTint)); gl_FragColor = vec4(tint * 1.4, a); }',
                transparent: true, depthWrite: false, depthTest: false, blending: T.AdditiveBlending, fog: false
            }));
            stars = new T.Points(geo, starMat);
            stars.frustumCulled = false; stars.renderOrder = -9.5;
            root.add(stars);
        }

        // The wet road and both mirror planes borrow the sky's texture and fog fade.
        const panorama = ring && {
            uShore: { value: ring.material.map }, uShoreOpacity: { value: 1 },
            uRing: { value: new T.Vector2(ringBase / ringRadius, ringRadius / ringHeight) }
        };
        /* Mirror planes: harbour water, salt flat. */
        let mirror = null;
        const emitU = [], emitC = [];
        for (let i = 0; i < 12; i++) { emitU.push(new T.Vector4(0, 0, 0, 0)); emitC.push(new T.Color(0, 0, 0)); }
        if (biomeId === 'harbour' || biomeId === 'salt') {
            const water = biomeId === 'harbour';
            const mu = Object.assign({}, U, {
                ...panorama,
                uWave: { value: waveTex }, uDeep: { value: water ? col('#050c1c') : col(look.ground) }, uShallow: { value: water ? col('#0d3a52') : col('#e9e2d8') },
                uWaveAmp: { value: water ? 1.9 : 0.12 }, uBase: { value: water ? 0.05 : 0.2 }, uFogNear: { value: look.fogFar * look.fogNear }, uFogFar: { value: look.fogFar },
                uCrack: { value: water ? 0 : 1 }, uGloss: { value: water ? 0 : 0.18 }, uWaterY: { value: water ? AD.HARBOUR_WATER_Y : -0.25 }, uEmit: { value: emitU }, uEmitCol: { value: emitC }
            });
            const mat = own(new T.ShaderMaterial({ uniforms: mu, vertexShader: MIRROR_V, fragmentShader: MIRROR_F, transparent: !water, depthWrite: water, fog: false }));
            mirror = new T.Mesh(own(new T.PlaneGeometry(7000, 7000).rotateX(-Math.PI / 2)), mat);
            mirror.position.y = water ? AD.HARBOUR_WATER_Y : -0.25; mirror.frustumCulled = false; mirror.name = water ? 'sky-water' : 'sky-salt-mirror';
            mirror.renderOrder = water ? -5 : 2;
            root.add(mirror);
        }

        /* The disco weapon tints the ambient light; its cones and mirror ball are drawn by the weapon effects. */
        const disco = { on: false, level: 0 };
        const hemi = scene.children.find(o => o.isHemisphereLight) || null;
        const hemiBase = hemi ? hemi.color.clone() : null, hemiIntensity0 = hemi ? hemi.intensity : 0, auroraTint = col('#46e8a0'), discoTint = col('#ffffff');

        /* Weather streaks. */
        const wx = {};
        const mkWeather = (kind) => {
            const w = WEATHER[kind];
            const plane = new T.PlaneGeometry(1, 1), geo = own(new T.InstancedBufferGeometry());
            geo.index = plane.index;
            geo.setAttribute('position', plane.attributes.position);
            const n = w.max, seeds = new Float32Array(n * 4), rnd = seeded(AD.hashString('wx/' + kind));
            for (let i = 0; i < seeds.length; i++) seeds[i] = rnd();
            geo.setAttribute('aSeed', new T.InstancedBufferAttribute(seeds, 4));
            geo.instanceCount = 0;
            const tint = kind === 'rain' ? col(look.skyHorizon).lerp(col('#ffffff'), night ? 0.5 : 0.65) : kind === 'sand' ? col(look.terrain.mid) : col(w.color);
            const mat = own(new T.ShaderMaterial({
                uniforms: {
                    uTime: U.uTime, uFlutter: { value: w.flutter }, uLenK: { value: w.lenK }, uFall: { value: new T.Vector3(w.fall[0], w.fall[1], w.fall[2]) },
                    uBox: { value: new T.Vector3(w.box[0], w.box[1], w.box[2]) }, uCamVel: { value: new T.Vector3() }, uSize: { value: new T.Vector2(w.size[0], w.size[1]) },
                    uColor: { value: tint }, uAlpha: { value: w.alpha }, uRound: { value: w.round },
                    uNear: { value: kind === 'rain' || kind === 'snow' ? 1 : 0 }, uEmit: { value: emitU }, uEmitCol: { value: emitC }
                },
                vertexShader: WX_V, fragmentShader: WX_F, transparent: true, depthWrite: false, fog: false,
                blending: w.additive ? T.AdditiveBlending : T.NormalBlending, side: T.DoubleSide
            }));
            const mesh = new T.Mesh(geo, mat);
            mesh.frustumCulled = false; mesh.renderOrder = 30; mesh.visible = false;
            root.add(mesh);
            wx[kind] = { mesh: mesh, geo: geo, level: 0, fall: w.fall };
        };
        const kindsHere = ['rain', 'snow'];
        if (biomeId === 'desert') kindsHere.push('sand');
        if (biomeId === 'industry') kindsHere.push('sparks');
        if (biomeId === 'salt') kindsHere.push('motes');
        for (const k of kindsHere) mkWeather(k);

        let splash = null;
        if (track && track.length && glq && glq.casters >= 2) {
            const n = Math.min(9000, Math.round(track.length * 2.4)), at = new Float32Array(n * 4), rnd = seeded(AD.hashString('splash/' + biomeId));
            for (let i = 0; i < n; i++) {
                const p = AD.pointAt(track, track.length * rnd()), off = (rnd() * 2 - 1) * (p.halfWidth + 3);
                at[i * 4] = p.x + p.nx * off; at[i * 4 + 1] = (p.z || 0) + 0.06; at[i * 4 + 2] = p.y + p.ny * off; at[i * 4 + 3] = rnd();
            }
            const quad = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), geo = own(new T.InstancedBufferGeometry());
            geo.index = quad.index;
            geo.setAttribute('position', quad.attributes.position);
            geo.setAttribute('aAt', new T.InstancedBufferAttribute(at, 4));
            geo.instanceCount = n;
            splash = new T.Mesh(geo, own(new T.ShaderMaterial({
                uniforms: { uTime: U.uTime, uLevel: { value: 0 }, uColor: { value: col(look.skyHorizon).lerp(col('#ffffff'), 0.55) } },
                vertexShader: SPLASH_V, fragmentShader: SPLASH_F, transparent: true, depthWrite: false, fog: false
            })));
            splash.frustumCulled = false; splash.renderOrder = 12; splash.visible = false; splash.name = 'sky-splashes';
            root.add(splash);
        }
        const ambient = { sand: biomeId === 'desert' ? 0.15 : 0, sparks: biomeId === 'industry' ? 0.4 : 0, motes: biomeId === 'salt' ? 0.55 : 0, snow: biomeId === 'glacier' ? 0.1 : 0 };

        /* Stand-in ground and road when those modules are missing. */
        let standIn = null;
        if (track && track.samples && (typeof AD.createTerrain !== 'function' || typeof AD.createRoad !== 'function')) {
            standIn = new T.Group();
            standIn.name = 'sky-standin';
            if (typeof AD.createTerrain !== 'function') {
                const gm = own(new T.MeshStandardMaterial({ color: col(look.ground).multiplyScalar(night ? 1.6 : 1.1), roughness: 0.95 }));
                if (biomeId === 'harbour') {
                    let cx = 0, cy = 0;
                    for (const s of track.samples) { cx += s.x; cy += s.y; }
                    cx /= track.samples.length; cy /= track.samples.length;
                    const pos = [], idx = [];
                    track.samples.forEach((s, i) => {
                        const side = Math.sign((cx - s.x) * s.nx + (cy - s.y) * s.ny) || 1;
                        for (const off of [side * (s.halfWidth + 1), side * (s.halfWidth + 420)]) pos.push(s.x + s.nx * off, -0.4, s.y + s.ny * off);
                        const n = track.samples.length, a = i * 2, b = ((i + 1) % n) * 2;
                        idx.push(a, a + 1, b, b, a + 1, b + 1, a, b, a + 1, b, b + 1, a + 1);
                    });
                    const geo = own(new T.BufferGeometry());
                    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
                    const m = new T.Mesh(geo, gm); m.receiveShadow = true; standIn.add(m);
                } else {
                    const m = new T.Mesh(own(new T.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2)), gm);
                    m.position.set(0, biomeId === 'salt' ? -0.3 : -0.15, 0); m.receiveShadow = true; standIn.add(m);
                }
            }
            if (typeof AD.createRoad !== 'function') {
                const pos = [], idx = [], n = track.samples.length;
                track.samples.forEach((s, i) => {
                    pos.push(s.x + s.nx * s.halfWidth, 0.02, s.y + s.ny * s.halfWidth, s.x - s.nx * s.halfWidth, 0.02, s.y - s.ny * s.halfWidth);
                    const a = i * 2, b = ((i + 1) % n) * 2;
                    idx.push(a, b, a + 1, b, b + 1, a + 1);
                });
                const geo = own(new T.BufferGeometry());
                geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
                const m = new T.Mesh(geo, own(new T.MeshStandardMaterial({ color: col(track.biome.road).multiplyScalar(1.3), roughness: 0.85, side: T.DoubleSide })));
                m.receiveShadow = true; standIn.add(m);
            }
            root.add(standIn);
        }

        /* ---- per frame --------------------------------------------------------------------- */
        let time = 0, discoTime = 0, prevEye = null, camVel = new T.Vector3(), fogLevel = 0;
        const fog = scene.fog || null, fogNear0 = fog ? fog.near : 0, fogFar0 = fog ? fog.far : 0;

        function updateWeather(dt, cond, eye) {
            if (prevEye && dt > 1e-4) {
                const k = Math.min(1, dt * 8);
                camVel.x += ((eye[0] - prevEye[0]) / dt - camVel.x) * k; camVel.y += ((eye[1] - prevEye[1]) / dt - camVel.y) * k; camVel.z += ((eye[2] - prevEye[2]) / dt - camVel.z) * k;
            }
            prevEye = [eye[0], eye[1], eye[2]];
            const kind = cond ? cond.kind : 'clear', inten = cond ? clamp(cond.intensity, 0, 1) : 0;
            /* Conditions crossfade between the outgoing and incoming kind. */
            const prev = cond ? cond.prevKind : null, fade = cond && cond.blend !== undefined ? clamp(cond.blend, 0, 1) : 1;
            const gust = cond ? clamp(cond.gust, 0, 1) : 0.5;
            const flash = cond ? clamp(cond.flash || 0, 0, 1.1) : 0;
            const of = (k) => ({
                rain: k === 'rain' ? inten : 0, snow: k === 'snow' ? inten : 0, sand: k === 'heat' ? inten : 0,
                sparks: k === 'haze' ? inten * 0.6 : 0, motes: k === 'glare' ? inten * 0.6 : 0,
                fogWant: (k === 'fog' || k === 'mist' || k === 'haze') ? inten : (k === 'heat' ? inten * 0.25 : 0),
                bad: (k === 'rain' || k === 'snow' || k === 'fog') ? inten : 0,
                glare: k === 'glare' ? 1 + inten * 0.8 : 1, rainDim: k === 'rain' ? inten : 0
            });
            const a = of(kind), b = prev && fade < 1 ? of(prev) : a;
            const lerpWx = (key) => a[key] * fade + b[key] * (1 - fade);
            const want = { rain: lerpWx('rain'), snow: lerpWx('snow'), sand: lerpWx('sand'), sparks: lerpWx('sparks'), motes: lerpWx('motes') };
            let fogWant = lerpWx('fogWant');
            const rate = Math.min(1, dt * 0.9);
            let veil = 0;
            for (const k of Object.keys(wx)) {
                const w = wx[k], target = clamp(Math.max(want[k] || 0, ambient[k] || 0), 0, 1);
                w.level += (target - w.level) * rate;
                const n = reduced ? 0 : Math.floor(WEATHER[k].max * clamp(glq.weather || 0.7, 0.2, 1.3) * Math.min(1, w.level * 1.15));
                w.geo.instanceCount = Math.min(n, WEATHER[k].max);
                w.mesh.visible = n > 4;
                if (k === 'rain' || k === 'snow') veil = Math.max(veil, w.level * (reduced ? 0.4 : 0.15));
                /* Gusts lean the falling particles without touching simulation state. */
                const lean = 1 + (gust - 0.5) * 1.6;
                w.mesh.material.uniforms.uFall.value.set(w.fall[0] * lean, w.fall[1], w.fall[2] * lean);
                w.mesh.material.uniforms.uCamVel.value.copy(camVel);
            }
            if (splash) {
                const level = !reduced && wx.rain ? clamp(wx.rain.level, 0, 1) : 0;
                splash.material.uniforms.uLevel.value = level;
                splash.visible = level > 0.03 && glq.casters >= 2;
            }
            fogWant = clamp(fogWant + veil, 0, 1);
            fogLevel += (fogWant - fogLevel) * rate;
            if (ring) ring.material.opacity = 1 - .72 * fogLevel;
            if (panorama) panorama.uShoreOpacity.value = ring.material.opacity;
            if (fog) {
                fog.far = fogFar0 * (1 - (night ? 0.36 : 0.50) * fogLevel);
                fog.near = fogNear0 * (1 - (night ? 0.45 : 0.65) * fogLevel);
                fog.color.copy(baseFog).lerp(U.uHorizon.value, fogLevel * (night ? 0.08 : 0.22));
                U.uFog.value.copy(fog.color);
            }
            U.uCover.value = clamp(baseCover - 0.2 * lerpWx('bad'), 0.2, 0.9);
            /* Under a closed sky the single cloud shadows melt into one. */
            atU.uAtCloud.value = (CLOUD_SHADE[biomeId] || 0) * (1 - 0.8 * lerpWx('bad'));
            U.uSunBoost.value = lerpWx('glare') * (1 - 0.7 * lerpWx('rainDim'));
            /* A strike lights the dome, the water and the whole diorama for a few frames. */
            U.uFlash.value = reduced ? flash * 0.35 : flash;
            if (hemi) hemi.intensity = hemiIntensity0 * (1 + (reduced ? flash * 0.35 : flash) * 1.4);
        }

        const api = {
            horizon: panorama,
            update(dt, pose, cond) {
                dt = clamp(dt || 0, 0, 0.1);
                if (!reduced) time += dt;
                U.uTime.value = time;
                atU.uAtT.value = time;
                const e = pose && pose.eye ? pose.eye : [0, 2, 0];
                dome.position.set(e[0], e[1], e[2]);
                if (ring) ring.position.set(e[0], e[1] + ringHeight / 2 - ringBase, e[2]);
                if (stars) stars.position.set(e[0], e[1], e[2]);
                if (mirror) mirror.position.set(e[0], mirror.position.y, e[2]);
                updateWeather(dt, cond, e);
                if (hemi && cfg.aurora && !disco.on) {
                    const pulse = 0.5 + 0.5 * Math.sin(time * 0.35);
                    hemi.color.copy(hemiBase).lerp(auroraTint, 0.04 + 0.04 * pulse);
                }
                discoTime += dt;
                disco.level += ((disco.on ? 1 : 0) - disco.level) * Math.min(1, dt * 4);
                if (hemi && disco.level > 0.02) hemi.color.copy(hemiBase).lerp(discoTint.setHSL((discoTime * 0.25) % 1, 1, 0.55), 0.55 * disco.level);
                else if (hemi && !cfg.aurora) hemi.color.copy(hemiBase);
            },
            setDisco(on) { disco.on = !!on; },
            setReduced(on) { reduced = !!on; },
            setQuality(next) { glq = next || glq; U.uRich.value = glq && glq.casters >= 2 ? 1 : 0; },
            /* list: [{ x, y, z, h, color }] in three space; the nearest twelve glow in the water or salt mirror. */
            emitters(list) {
                for (let i = 0; i < 12; i++) {
                    const e = list && list[i];
                    if (e) { emitU[i].set(e.x, e.h || 8, e.z, 1); emitC[i].set(e.color || '#ffffff'); } else emitU[i].set(0, 0, 0, 0);
                }
            },
            dispose() {
                root.removeFromParent();
                if (scene.userData.agdriftSky === api) delete scene.userData.agdriftSky;
                if (fog) { fog.far = fogFar0; fog.near = fogNear0; fog.color.copy(baseFog); }
                if (hemi && hemiBase) hemi.color.copy(hemiBase);
                if (hemi) hemi.intensity = hemiIntensity0;
                for (const o of disposables) if (o && o.dispose) o.dispose();
                disposables.length = 0;
            }
        };
        api.update(0, { eye: [0, 2, 0] }, null);
        scene.userData.agdriftSky = api;
        return api;
    };
})();
