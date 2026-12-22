/* Aura Drift - image-based light: the gradient sky shader with its per-biome accents and the
 * PMREM environment map built from it. The renderer and the garage share both; the fallback
 * dome of the renderer uses the same sky material. The cars mirror two maps of their own with
 * a far more structured picture (skyline, studio). */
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

    /* The environment only the cars mirror: what a lacquer needs to read as lacquer is structure - a hard
       horizon, a dark ground, silhouettes, and light sources far brighter than white. uKind picks the skyline:
       0 studio, 1 city, 2 mountains with pines, 3 mesas, 4 ice walls, 5 works, 6 canopy, 7 salt flat. */
    const CAR_FRAG = [
        'uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uGround; uniform vec3 uFar; uniform vec3 uSun; uniform vec3 uSunDir; uniform float uDisc;',
        'uniform vec3 uAccentA; uniform vec3 uAccentB; uniform float uKind; uniform float uNight;',
        'varying vec3 vDir;',
        'float hash(float n) { return fract(sin(n * 91.345) * 47453.31); }',
        'float sq(float x) { return x * x; }',
        'float noise(vec2 p) {',
        '  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
        '  float a = i.x + i.y * 57.0;',
        '  return mix(mix(hash(a), hash(a + 1.0), f.x), mix(hash(a + 57.0), hash(a + 58.0), f.x), f.y);',
        '}',
        /* A soft box of light: azimuth/elevation centre and half sizes in radians. */
        'float box(float az, float el, float ca, float ce, float wa, float we) {',
        '  float da = abs(mod(az - ca + 3.14159, 6.28318) - 3.14159);',
        '  return (1.0 - smoothstep(wa * 0.85, wa, da)) * (1.0 - smoothstep(we * 0.7, we, abs(el - ce)));',
        '}',
        'void main() {',
        '  vec3 d = normalize(vDir);',
        '  float az = atan(d.z, d.x), el = asin(clamp(d.y, -1.0, 1.0));',
        '  vec3 col;',
        '  if (uKind < 0.5) {',
        /* Photo studio: a dim room, a dark floor, long soft boxes overhead and upright strips at the sides. */
        '    col = mix(vec3(0.05, 0.065, 0.09), vec3(0.012, 0.016, 0.028), smoothstep(0.0, 1.2, el));',
        '    col = mix(col, vec3(0.012, 0.015, 0.022) + 0.05 * smoothstep(-0.9, -1.4, el), smoothstep(0.0, -0.05, el));',
        '    col += vec3(0.55, 0.7, 0.9) * exp(-sq((el - 0.03) / 0.022));',
        '    col += vec3(6.0, 6.3, 6.8) * smoothstep(1.28, 1.34, el);',
        '    col += vec3(3.2, 3.4, 3.7) * (box(az, el, 0.0, 0.72, 1.0, 0.085) + box(az, el, 3.14, 0.72, 1.0, 0.085));',
        '    col += vec3(2.2, 2.3, 2.6) * (box(az, el, 1.57, 0.42, 0.75, 0.06) + box(az, el, -1.57, 0.42, 0.75, 0.06));',
        '    col += vec3(2.6) * (box(az, el, -0.75, 0.22, 0.045, 0.3) + box(az, el, 2.3, 0.22, 0.045, 0.3));',
        '    col += uAccentA * 1.8 * (box(az, el, 0.95, 0.2, 0.05, 0.26) + box(az, el, -2.4, 0.2, 0.05, 0.26));',
        '  } else {',
        '    float h = max(el, 0.0);',
        '    col = mix(uHorizon, uTop, pow(clamp(h / 1.2, 0.0, 1.0), 0.55));',
        /* Cloud banks: long, hard-edged enough to show as shapes in the clearcoat. */
        '    float c = noise(vec2(az * 3.0, el * 9.0)) * 0.6 + noise(vec2(az * 9.0, el * 24.0)) * 0.4;',
        '    float cloud = smoothstep(0.52, 0.72, c) * smoothstep(0.12, 0.28, el) * (1.0 - smoothstep(0.8, 1.15, el));',
        '    col = mix(col, uHorizon * 0.5 + uSun * mix(0.85, 0.06, uNight), cloud * mix(0.8, 0.45, uNight));',
        '    col += uHorizon * 0.7 * exp(-sq((el - 0.02) / 0.035));',
        /* Two long highlight strips high up: they draw the shape of roof and bonnet. */
        '    col += mix(vec3(1.0), uAccentB, uNight * 0.35) * (box(az, el, 1.2, 0.9, 1.2, 0.05) + box(az, el, -1.9, 0.62, 0.9, 0.035)) * mix(1.1, 1.7, uNight);',
        '    float sil = 0.0;',
        '    vec3 sc = uFar;',
        '    vec3 glow = vec3(0.0);',
        '    float u = (az + 3.14159) / 6.28318;',
        '    if (uKind < 1.5) {',
        '      float id = floor(u * 46.0), top = 0.06 + 0.3 * hash(id) * hash(id + 7.0) + 0.05 * hash(id + 3.0);',
        '      float fx = fract(u * 46.0);',
        '      sil = step(el, top) * step(0.06, fx) * step(-0.02, el);',
        '      float win = step(0.6, hash(floor(fx * 6.0) + floor(el * 70.0) * 13.0 + id * 31.0)) * step(0.25, fract(fx * 6.0)) * step(0.35, fract(el * 70.0));',
        '      glow = mix(uAccentB * 0.6, vec3(1.0, 0.76, 0.5), step(0.3, hash(id + 11.0))) * win * 2.4 * sil;',
        '      glow += mix(uAccentA, uAccentB, step(0.5, hash(id + 5.0))) * 3.0 * step(0.8, hash(id + 2.0)) * exp(-sq((el - top * 0.55) / 0.012)) * step(0.1, fx);',
        '      glow += uAccentA * 2.5 * step(0.86, hash(id + 9.0)) * sil * step(0.82, fx);',
        '    } else if (uKind < 2.5) {',
        '      float ridge = 0.12 + 0.2 * noise(vec2(u * 14.0, 1.0)) + 0.05 * noise(vec2(u * 60.0, 3.0));',
        '      float peaks = step(el, ridge) * step(-0.02, el);',
        '      col = mix(col, mix(uFar * 1.6, vec3(0.85, 0.92, 1.0), smoothstep(ridge - 0.07, ridge - 0.02, el)), peaks);',
        '      float t = fract(u * 90.0), id = floor(u * 90.0);',
        '      sil = step(el, (0.04 + 0.1 * hash(id)) * (1.0 - abs(t - 0.5) * 1.7)) * step(-0.02, el);',
        '      sc = uFar * 0.35;',
        '    } else if (uKind < 3.5) {',
        '      float n = noise(vec2(u * 18.0, 2.0));',
        '      sil = step(el, 0.02 + 0.2 * smoothstep(0.45, 0.6, n)) * step(-0.02, el);',
        '      sc = uFar * (0.7 + 0.5 * step(0.5, fract(el * 28.0)));',
        '    } else if (uKind < 4.5) {',
        '      float id = floor(u * 70.0), top = 0.06 + 0.16 * noise(vec2(u * 24.0, 5.0)) + 0.04 * hash(id);',
        '      sil = step(el, top) * step(-0.02, el);',
        '      sc = uFar * (0.7 + 1.1 * hash(id + 1.0));',
        '      glow = vec3(0.1, 0.9, 0.6) * 1.1 * smoothstep(0.2, 0.32, el) * (1.0 - smoothstep(0.35, 0.75, el)) * pow(noise(vec2(az * 8.0 + el * 5.0, 2.0)), 2.0);',
        '    } else if (uKind < 5.5) {',
        '      float id = floor(u * 40.0), fx = fract(u * 40.0), stack = step(0.78, hash(id)) * step(abs(fx - 0.5), 0.14);',
        '      float top = 0.04 + 0.08 * hash(id + 4.0) + stack * 0.24;',
        '      sil = step(el, top) * step(-0.02, el);',
        '      glow = uAccentA * 9.0 * box(az, el, (id + 0.3) / 40.0 * 6.28318 - 3.14159, 0.07, 0.014, 0.012) * step(0.4, hash(id + 6.0));',
        '      glow += vec3(1.0, 0.25, 0.1) * 8.0 * stack * exp(-sq((el - top) / 0.008));',
        '    } else if (uKind < 6.5) {',
        '      float top = 0.2 + 0.22 * noise(vec2(u * 26.0, 4.0)) + 0.1 * noise(vec2(u * 90.0, 6.0));',
        '      sil = (1.0 - smoothstep(top - 0.05, top, el)) * step(-0.02, el);',
        '      sc = uFar * (0.3 + 0.5 * noise(vec2(u * 200.0, el * 60.0)));',
        '      glow = uSun * 3.0 * step(0.74, noise(vec2(u * 130.0, el * 45.0))) * sil * smoothstep(0.03, 0.2, el);',
        '    } else {',
        '      sil = step(el, 0.015 + 0.05 * noise(vec2(u * 20.0, 8.0))) * step(-0.02, el);',
        '      sc = uFar * 1.3;',
        '    }',
        '    col = mix(col, sc, sil) + glow;',
        /* Street lamps and posts close by (night): bright points just above the horizon. */
        '    col += mix(vec3(1.0, 0.85, 0.65), mix(uAccentA, uAccentB, step(0.5, fract(u * 6.0))), 0.45) * 6.0 * uNight * box(az, el, floor(u * 12.0) / 12.0 * 6.28318 - 3.0, 0.16, 0.012, 0.055);',
        /* Below the horizon: the dark road with a soft bounce, so the flanks get a crisp dividing line. */
        '    vec3 road = mix(uGround, uGround * 0.35, smoothstep(-0.02, -0.35, el));',
        '    road += uAccentA * 0.22 * uNight * exp(-sq((el + 0.16) / 0.02)) * smoothstep(0.3, 0.9, noise(vec2(az * 7.0, 1.0)));',
        '    col = mix(col, road, smoothstep(0.0, -0.035, el));',
        '    float s = max(dot(d, uSunDir), 0.0);',
        '    col += uSun * (smoothstep(0.9990, 0.9994, s) * uDisc + pow(s, 60.0) * mix(0.9, 0.25, uNight));',
        '  }',
        '  gl_FragColor = vec4(col, 1.0);',
        '}'
    ].join('\n');

    /* skyline kind, two accents, brightness of the map on the car. */
    const CAR_ENV = {
        metro: [1, '#ff3ec8', '#31f5ff', 1.15], harbour: [1, '#2de2ff', '#ff4fa3', 1.05], alpine: [2, '#ffffff', '#ffffff', 0.85],
        desert: [3, '#ffffff', '#ffffff', 0.85], glacier: [4, '#46e8a0', '#60a8ff', 0.9], industry: [5, '#ff9238', '#ff5518', 1.05],
        forest: [6, '#ffffff', '#ffffff', 0.9], salt: [7, '#ffffff', '#ffffff', 0.75]
    };

    function skyBall(T, material) {
        const scene = new T.Scene();
        scene.add(new T.Mesh(new T.SphereGeometry(10, 64, 32), material));
        return scene;
    }

    function bake(T, pmrem, material, envSize) {
        const scene = skyBall(T, material);
        const rt = pmrem.fromScene(scene, 0, 0.1, 100, { size: envSize });
        scene.children[0].geometry.dispose(); material.dispose();
        return rt;
    }

    function carMaterial(T, look, biomeKey, studio) {
        const c = (hex, k) => new T.Color(hex).multiplyScalar(k === undefined ? 1 : k);
        const e = CAR_ENV[biomeKey] || CAR_ENV.alpine, night = !!look.night;
        const sd = AD.sunDirection(look, 14);
        const ground = c(look.ground, night ? 0.25 : 0.2).lerp(c('#10131a'), 0.55);
        return new T.ShaderMaterial({
            uniforms: {
                uTop: { value: c(look.skyTop, night ? 1.0 : 0.85) }, uHorizon: { value: c(look.skyHorizon, night ? 0.85 : 0.95).lerp(c('#8fa4c8'), night ? 0.45 : 0) },
                uGround: { value: ground }, uFar: { value: c(look.fog, night ? 0.22 : 0.3).lerp(c('#0c1826'), 0.4) },
                uSun: { value: c(look.sun) }, uSunDir: { value: new T.Vector3(sd[0], sd[1], sd[2]) }, uDisc: { value: night ? 9 : 40 },
                uAccentA: { value: c(studio ? (AD.BIOMES?.[biomeKey]?.accent || '#ffd166') : e[1]) }, uAccentB: { value: c(e[2]) },
                uKind: { value: studio ? 0 : e[0] }, uNight: { value: night ? 1 : 0 }
            },
            vertexShader: SKY_VERT, fragmentShader: CAR_FRAG, side: T.BackSide, depthWrite: false, fog: false
        });
    }

    /* Returns the PMREM render target; the caller owns and disposes it. Its texture carries the two maps of
       the cars (userData.agEnv, see paint.js); disposing the target frees them as well. */
    AD.buildEnvMap = function (T, pmrem, look, envSize, biomeKey) {
        const world = skyBall(T, AD.skyMaterial(T, look, 0.3, biomeKey));
        const rt = pmrem.fromScene(world, 0.03, 0.1, 100, { size: envSize });
        world.children[0].geometry.dispose(); world.children[0].material.dispose();
        const outdoor = bake(T, pmrem, carMaterial(T, look, biomeKey, false), envSize);
        const studio = bake(T, pmrem, carMaterial(T, look, biomeKey, true), envSize);
        rt.texture.userData.agEnv = { outdoor: outdoor.texture, studio: studio.texture, base: look.env || 1, level: (CAR_ENV[biomeKey] || CAR_ENV.alpine)[3] };
        const free = rt.dispose.bind(rt);
        rt.dispose = () => { outdoor.dispose(); studio.dispose(); free(); };
        return rt;
    };
})();
