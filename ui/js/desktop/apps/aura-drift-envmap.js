/* Aura Drift - image-based light: the gradient sky shader with its per-biome accents and the
 * PMREM environment map built from it. The renderer and the garage share both; the fallback
 * dome of the renderer uses the same sky material. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const SKY_VERT = 'varying vec3 vDir;\nvoid main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    const SKY_FRAG = [
        'uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uGround; uniform vec3 uFog; uniform vec3 uSun; uniform vec3 uSunDir; uniform float uBoost;',
        'uniform vec3 uAccentA; uniform vec3 uAccentB; uniform float uNeonStr; uniform float uAuroraStr; uniform float uBandStr;',
        'varying vec3 vDir;',
        'void main() {',
        '  vec3 d = normalize(vDir);',
        '  float h = d.y;',
        '  float az = atan(d.z, d.x);',
        '  vec3 col = h >= 0.0 ? mix(uHorizon, uTop, pow(clamp(h, 0.0, 1.0), 0.55)) : mix(uHorizon, uGround, smoothstep(0.0, 0.3, -h));',
        '  col = mix(col, uFog, exp(-abs(h) * 16.0) * 0.8);',
        '  col += uAccentA * (0.5 + 0.5 * sin(az * 3.0)) * smoothstep(0.04, 0.55, h) * (1.0 - smoothstep(0.55, 0.95, h)) * uBandStr;',
        '  if (uNeonStr > 0.0) {',
        '    float bandY = clamp((h - 0.11) / 0.11, -3.0, 3.0);',
        '    float nBand = exp(-bandY * bandY);',
        '    col += mix(uAccentA, uAccentB, 0.5 + 0.5 * cos(az * 5.0 + 1.1)) * nBand * (0.35 + 0.65 * pow(clamp(0.5 + 0.5 * sin(az * 4.0), 0.0, 1.0), 2.0)) * uNeonStr;',
        '  }',
        '  if (uAuroraStr > 0.0) {',
        '    float aBand = smoothstep(0.12, 0.32, h) * (1.0 - smoothstep(0.45, 0.85, h));',
        '    col += mix(vec3(0.15, 0.95, 0.65), vec3(0.35, 0.65, 1.0), 0.5 + 0.5 * sin(az * 3.0)) * aBand * (0.4 + 0.6 * pow(clamp(0.5 + 0.5 * cos(az * 6.0), 0.0, 1.0), 2.0)) * uAuroraStr;',
        '  }',
        /* Long highlights give the curves of the car body a readable reflection. */
        '  float strip = smoothstep(0.90, 0.98, cos(az * 5.0 + 0.8)) * smoothstep(0.03, 0.13, h) * (1.0 - smoothstep(0.5, 0.72, h));',
        '  col += mix(uAccentA, vec3(1.0), 0.72) * strip * 2.1;',
        '  float s = max(dot(d, uSunDir), 0.0);',
        '  col += uSun * (pow(clamp(s, 0.0, 1.0), 1400.0) * 40.0 * uBoost + pow(clamp(s, 0.0, 1.0), 40.0) * 0.55 + pow(clamp(s, 0.0, 1.0), 7.0) * 0.2);',
        '  gl_FragColor = vec4(col, 1.0);',
        '#include <tonemapping_fragment>',
        '#include <colorspace_fragment>',
        '}'
    ].join('\n');

    const ENV_ACCENT = {
        harbour: ['#2de2ff', '#ff4fa3', 0.7, 0, 0.14],
        metro: ['#ff3ec8', '#31f5ff', 0.5, 0, 0.1],
        industry: ['#ff9238', '#ff5518', 0.65, 0, 0.12],
        glacier: ['#46e8a0', '#60a8ff', 0, 0.72, 0.18]
    };
    AD.skyMaterial = function (T, look, boost, biomeKey) {
        const c = hex => new T.Color(hex);
        const sd = AD.sunDirection(look, 0);
        const ea = ENV_ACCENT[biomeKey] || [look.sun, look.hemiSky, 0, 0, 0.12];
        return new T.ShaderMaterial({
            uniforms: {
                uTop: { value: c(look.skyTop) }, uHorizon: { value: c(look.skyHorizon) },
                uGround: { value: c(look.ground).multiplyScalar(0.6) }, uFog: { value: c(look.fog) },
                uSun: { value: c(look.sun) }, uSunDir: { value: new T.Vector3(sd[0], sd[1], sd[2]) }, uBoost: { value: boost },
                uAccentA: { value: c(ea[0]) }, uAccentB: { value: c(ea[1]) },
                uNeonStr: { value: ea[2] }, uAuroraStr: { value: ea[3] }, uBandStr: { value: ea[4] }
            },
            vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: T.BackSide, depthWrite: false, fog: false
        });
    };

    /* Returns the PMREM render target; the caller owns and disposes it. */
    AD.buildEnvMap = function (T, pmrem, look, envSize, biomeKey) {
        const skyScene = new T.Scene();
        const geo = new T.SphereGeometry(10, 32, 16);
        const mat = AD.skyMaterial(T, look, 0.3, biomeKey);
        skyScene.add(new T.Mesh(geo, mat));
        const rt = pmrem.fromScene(skyScene, 0.03, 0.1, 100, { size: envSize });
        geo.dispose(); mat.dispose();
        return rt;
    };
})();
