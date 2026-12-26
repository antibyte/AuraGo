/* The coast of the Dark Sun chat theme: rendered basalt that is lit anew in every picture, the lava sea that mirrors it,
   lava falls, fire bowls, smoke, ravens, embers and ash. Axes: +Y up, the camera looks along -Z from (0, eye, 0). */
(() => {
    'use strict';

    const ORDER = { sky: 0, sea: 1, far: 2, smoke: 3, coast: 4, falls: 5, shelf: 6, sphere: 8, flames: 20, beam: 22, birds: 23, embers: 24 };
    const RELIEF = ['coast', 'shelf'];
    const additive = { depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
    const over = { depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };

    /* Colour of glowing rock: 0 black, 1 bright orange, 2 nearly white. */
    const EMBER = `
        vec3 ember(float h) { h = max(h, 0.0); return vec3(1.9, 0.20, 0.012) * h * h + vec3(1.6, 0.62, 0.10) * h * h * h * h + vec3(0.6, 0.5, 0.26) * pow(h, 7.0) * 0.6; }`;

    const PLATE_VERTEX = 'out vec2 vUv; out vec3 vAt; void main() { vUv = uv; vAt = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    /* a..d hold up to sixteen grey pictures, one for every light. uLight: colour of that light, uScale: its range. */
    const PLATE_FRAGMENT = (count, seam, far) => `
        in vec2 vUv; in vec3 vAt; out vec4 color;
        uniform sampler2D uA, uB, uC, uD, uTint; uniform vec3 uLight[${count}]; uniform float uScale[${count}]; uniform float uMirror, uHeat, uTime;
        ${window.AuraDarkSunSky.NOISE}${window.AuraDarkSunSky.SKY}${EMBER}
        void main() {
            if (uMirror > 0.5 && vAt.y < -0.02) discard;
            vec4 a = texture(uA, vUv); if (a.r < 0.004) discard;
            vec4 b = texture(uB, vUv);${count > 8 ? ' vec4 c = texture(uC, vUv);' : ''}${count > 12 ? ' vec4 d = texture(uD, vUv);' : ''}
            float v[${count}] = float[${count}](${Array.from({ length: count }, (_, i) => 'abcd'[i >> 2] + '.' + 'rgba'[i % 4]).join(', ')});
            vec3 sum = vec3(0.0); float hot = 0.0;
            for (int i = 1; i < ${count}; i++) {
                float x = pow(v[i], 2.2) * uScale[i];
                if (i == ${seam}) hot = x; else sum += x * uLight[i];
            }
            vec3 tint = texture(uTint, vUv).rgb; tint *= tint * 2.0;
            sum *= tint;
            // Magma between the pillars: the light is baked, its flow and pulse are not.
            vec2 flow = vec2(vAt.x * 1.3 + vAt.z * 0.9, vAt.y * 0.75 + uTime * 0.13); flow.x += (noise(flow * 0.9) - 0.5) * 1.1;
            float melt = noise(flow * vec2(2.2, 1.0)) * 0.6 + noise(flow * vec2(5.4, 2.6) + 3.0) * 0.4, pulse = 0.80 + 0.40 * noise(vAt.xz * 0.9 + uTime * 0.11);
            sum += ${far ? 'ember(min(1.12, sqrt(hot) * 0.88)) * 0.62' : 'ember(clamp(sqrt(hot) * 0.70, 0.0, 1.0) * pulse * (0.30 + 1.05 * smoothstep(0.24, 0.80, melt)))'} * uHeat;
            float away = -vAt.z, haze = ${far ? '0.26 + 0.40 * exp(-max(vAt.y, 0.0) * 0.050)' : '1.0 - exp(-max(0.0, away - 12.0) * 0.0024)'};
            vec3 way = normalize(vAt - vec3(0.0, abs(cameraPosition.y), 0.0));
            vec3 air = dome(vec3(way.x, 0.035, way.z)) * 0.80 + vec3(0.040, 0.0075, 0.0018) * uHeat;
            sum = mix(sum, air * a.r, haze);
            color = vec4(sum, a.r);
        }`;

    const SCREEN_VERTEX = 'out vec2 vP; void main() { vP = position.xy; gl_Position = vec4(position.xy, 1.0, 1.0); }';
    const SKY_FRAGMENT = `
        in vec2 vP; out vec4 color; uniform mat4 uInverse; uniform vec3 uEye; uniform float uPixel, uFine;
        ${window.AuraDarkSunSky.NOISE}${window.AuraDarkSunSky.SKY}${window.AuraDarkSunSky.HEAVEN}
        void main() {
            vec4 a = uInverse * vec4(vP, 1.0, 1.0); vec3 d = normalize(a.xyz / a.w - uEye);
            color = vec4(heaven(d, uFine, uPixel), 1.0);
        }`;

    /* Sea of cooling lava. uPools: where the falls come down (x, z, size, heat). */
    const SEA_FRAGMENT = `
        in vec2 vP; out vec4 color;
        uniform mat4 uInverse; uniform vec3 uEye; uniform sampler2D uCrust, uRelief, uMirrorMap; uniform vec4 uPools[2], uWave[3]; uniform float uTime, uHeat, uHorizon, uPixel; uniform vec3 uFires[7], uFireLight[7];
        ${window.AuraDarkSunSky.NOISE}${window.AuraDarkSunSky.SKY}${EMBER}
        // One layer of crust: x wide cracks, y fine cracks in texels, z mottling, and the slope of the surface.
        void crust(vec2 at, float size, out vec3 map, out vec3 slope) {
            vec2 uv = at / size; map = texture(uCrust, uv).rgb; map.xy *= map.xy * vec2(64.0, 32.0); slope = texture(uRelief, uv).rgb * 2.0 - 1.0;
        }
        void main() {
            if (vP.y > uHorizon) discard;
            vec4 a = uInverse * vec4(vP, 1.0, 1.0); vec3 d = normalize(a.xyz / a.w - uEye);
            float t = uEye.y / max(-d.y, 1e-5); vec2 at = uEye.xz + d.xz * t; float away = min(t, 4000.0);
            // Slow currents push the plates.
            vec2 drift = vec2(uTime * 0.045, uTime * 0.012) + 1.4 * vec2(noise(at * 0.021 + uTime * 0.006), noise(at.yx * 0.019 - uTime * 0.005 + 7.0));
            vec3 m1, s1, m2, s2, m3, s3; crust(at + drift, 38.0, m1, s1); crust(mat2(0.80, 0.60, -0.60, 0.80) * (at + drift * 1.8) + 31.0, 118.0, m2, s2); crust(mat2(0.28, -0.96, 0.96, 0.28) * (at + drift * 3.0) + 90.0, 430.0, m3, s3);
            float far = smoothstep(30.0, 66.0, away), rim = smoothstep(120.0, 260.0, away), beyond = smoothstep(420.0, 1500.0, away);
            float beat = noise(at * 0.13 + vec2(uTime * 0.16, -uTime * 0.09)), slow = noise(at * 0.035 - uTime * 0.021), region = noise(at * vec2(0.012, 0.018) + 5.0);
            beat = mix(beat, region, far * 0.6); slow = mix(slow, region, far * 0.5);
            // A picture point far out covers metres of sea: the cracks grow with it, or they would drown in the average.
            float cover = away * away / uEye.y * uPixel, w = (2.0 + 5.5 * slow * beat) * (0.8 + 0.4 * uHeat);
            float w1 = w + cover * 5.4, w2 = w * 0.62 + cover * 1.9, w3 = w * 0.42 + cover * 0.62;
            float near1 = exp(-pow(m1.x / w1, 1.25)) * sqrt(w / w1), fine1 = exp(-pow(m1.y / 2.3, 1.3)) * smoothstep(0.30, 0.75, slow + beat * 0.3);
            float near2 = exp(-pow(m2.x / w2, 1.25)) * pow(w * 0.62 / w2, 0.28) + 0.30 * exp(-pow(m2.y / 2.0, 1.3)) * smoothstep(0.35, 0.8, slow) * (1.0 - rim), near3 = exp(-pow(m3.x / w3, 1.25)) * pow(w * 0.42 / w3, 0.22);
            near2 = mix(near2, near3, rim);
            float hot = mix(near1 * 1.20 + fine1 * 0.62, near2 * 1.36, far) * (0.80 + 0.46 * beat);
            float halo = mix(mix(exp(-m1.x / 13.0), exp(-m2.x / 5.5), far), exp(-m3.x / 2.4), rim) * (0.35 + 0.65 * beat);
            m2 = mix(m2, m3, rim); vec3 slope = mix(s1, mix(s2, s3, rim) * 0.8, far);
            // Where the falls land the crust stays molten and flows away in rings.
            float pool = 0.0;
            for (int i = 0; i < 2; i++) {
                vec2 q = (at - uPools[i].xy) * vec2(0.72, 1.0); float r = length(q) / uPools[i].z, w = atan(q.y, q.x);
                float flow = noise(vec2(w * 2.6 + r * 1.2, r * 3.1 - uTime * 0.36)) * 0.6 + noise(vec2(w * 6.0, r * 6.5 - uTime * 0.60)) * 0.4;
                float melt = smoothstep(1.35, 0.10, r + (flow - 0.5) * 0.95);
                pool = max(pool, melt); hot = max(hot, melt * (0.55 + 0.95 * flow) * uPools[i].w);
                slope.xy += vec2(flow - 0.5) * melt * 0.5;
            }
            vec3 n = normalize(vec3(-slope.x * 0.30, 1.0, -slope.y * 0.30) * vec3(1.0 - beyond, 1.0, 1.0 - beyond));
            // Rough skin: even at the horizon it never becomes a perfect mirror.
            vec3 v = -d; float nv = max(dot(n, v), 0.012), fresnel = 0.040 + 0.50 * pow(1.0 - nv, 5.0);
            // The picture standing on its head, moved by the slope of the crust.
            vec2 uv = vP * vec2(0.5, -0.5) + 0.5, push = vec2(n.x * 0.20, abs(n.z) * 0.34 + n.z * 0.10) * mix(1.0, 0.30, far) * smoothstep(0.0, 0.12, uHorizon - vP.y);
            vec3 mirror = vec3(0.0); float rough = 0.0035 + 0.012 * (1.0 - far);
            for (int i = 0; i < 4; i++) { float k = float(i) - 1.5; mirror += textureLod(uMirrorMap, clamp(uv + push * (1.0 + k * 0.22) + vec2(0.0, k * rough), 0.002, 0.998), 0.0).rgb; }
            mirror *= 0.25;
            float glassy = mix(0.45, 1.0, smoothstep(0.32, 0.66, mix(m1.z, m2.z, far))) * (1.0 - 0.8 * pool);
            vec3 c = mirror * fresnel * glassy * 1.25;
            // The path of the sun, broken by the folds of the crust: near by its real slopes, far out long flat dashes that keep their size in the picture.
            vec3 flat1 = reflect(d, vec3(0.0, 1.0, 0.0)); float side = dot(normalize(vec2(flat1.x, flat1.z)), vec2(-uSun.z, uSun.x) / length(uSun.xz)), row = log(away);
            vec2 cell = vec2(side * 64.0, row * 62.0); cell.x += 3.0 * noise(vec2(floor(row * 62.0), 4.0));
            float grain = noise(cell + vec2(uTime * 0.13, uTime * 0.42)) * 0.58 + noise(cell * vec2(2.6, 1.9) + vec2(-uTime * 0.21, uTime * 0.70)) * 0.42;
            float wander = (noise(vec2(row * 13.0 - uTime * 0.10, 3.0)) - 0.5) * 0.034, q0 = (side + wander) / uSun.w;
            float road = exp(-q0 * q0 * 2.1), wide = exp(-q0 * q0 * 0.20), spark = smoothstep(0.50, 0.80, grain + 0.13 * road);
            vec3 r1 = reflect(d, normalize(vec3(n.x * 1.5, n.y, n.z * 1.5))); float face = pow(max(0.0, 1.0 - length(vec2(dot(r1, uSunX), dot(r1, uSunY) * 0.42)) * 1.5), 5.0);
            vec3 shine = mix(uRim, vec3(1.3, 0.3, 0.14), uAlarm * 0.7) * glassy * (1.0 + 4.0 * uFlash);
            c += (shine * (road * (0.05 + 0.95 * spark) + wide * (0.008 + 0.07 * spark * spark)) * mix(0.34, 1.0, far) + shine * face * (road * 0.75 + wide * 0.10) * (0.25 + 1.1 * grain) * (1.0 - far)) * (1.0 - 0.75 * smoothstep(0.25, 0.7, hot));
            // Rough basalt in the light of the sky and the fires.
            float lit = 0.6 + 0.7 * max(0.0, dot(n, normalize(uSun.xyz + vec3(0.0, 0.3, 0.0))));
            vec3 rock = vec3(0.030, 0.027, 0.028) * (0.55 + 0.9 * mix(m1.z, m2.z, far)); vec3 light = dome(vec3(0.0, 0.5, -0.86)) * 1.6 + uRim * 0.06 * lit;
            for (int i = 0; i < 7; i++) { vec3 q = uFires[i] - vec3(at.x, 0.0, at.y); float e = dot(q, q); light += uFireLight[i] * max(0.15, dot(n, normalize(q))) * 9.0 / (e + 3.0); }
            c += rock * light;
            hot = mix(hot, 0.34 + 0.20 * near2, beyond);
            c = mix(c, vec3(0.0), smoothstep(0.35, 0.8, hot) * 0.8);
            c += ember(min(hot, 1.55)) * uHeat * mix(1.0, 0.80, far) + vec3(0.115, 0.0125, 0.0010) * halo * uHeat * (1.6 - beyond);
            for (int i = 0; i < 3; i++) if (uWave[i].w > 0.0) {      // a ring of brighter cracks that runs out over the sea
                float r = length(at - uWave[i].xy) - uWave[i].z; float band = exp(-r * r * 0.030);
                c += ember(min(1.6, (mix(near1 + fine1 * 0.8, near2, far)) * 1.3)) * band * uWave[i].w * 1.6 + vec3(0.10, 0.020, 0.004) * band * uWave[i].w;
            }
            float haze = 1.0 - exp(-max(0.0, away - 20.0) * 0.0019); vec3 way = normalize(vec3(d.x, 0.035, d.z));
            c = mix(c, dome(way) * 0.80 + vec3(0.040, 0.0075, 0.0018) * uHeat + sunLight(way, 30.0) * 0.03, haze * 0.90);
            color = vec4(c, 1.0);
        }`;

    /* Falls. The mask of the rendering says where pillars stand in front. */
    const FALL_VERTEX = 'in vec3 flow; out vec3 vFlow, vAt; void main() { vFlow = flow; vAt = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    const FALL_FRAGMENT = `
        in vec3 vFlow, vAt; out vec4 color; uniform sampler2D uMask; uniform vec4 uWindow; uniform vec4 uView; uniform float uTime, uHeat, uMirror;
        ${window.AuraDarkSunSky.NOISE}${EMBER}
        float ropes(vec2 p) {
            float x = p.x + (noise(vec2(p.x * 1.1, p.y * 0.40 - uTime * 0.20)) - 0.5) * 0.55;
            return noise(vec2(x * 3.4, p.y * 0.42 - uTime * 0.46)) * 0.46 + noise(vec2(x * 8.6, p.y * 0.95 - uTime * 0.80)) * 0.32 + noise(vec2(x * 19.0, p.y * 2.1 - uTime * 1.15)) * 0.22;
        }
        void main() {
            if (uMirror > 0.5 && vAt.y < 0.0) discard;
            float d = -vAt.z; vec2 p = vec2(vAt.x / (uView.x * d) / uView.y + 0.5, (vAt.y - uView.z) / (uView.x * d) + uView.w), uv = (p - uWindow.xy) / (uWindow.zw - uWindow.xy);
            float mask = smoothstep(0.35, 0.85, texture(uMask, uv).b); if (mask < 0.01) discard;
            vec2 q = vec2(vFlow.y * vFlow.z * 3.4, vFlow.x * 7.0); float h = ropes(q), e = 0.03;
            float ridge = ropes(q + vec2(e, 0.0)) - h, edge = abs(vFlow.y);
            // The melt runs hot in the middle, flakes of cooled skin ride on it and the edges are nearly black.
            float hot = 0.16 + 1.18 * smoothstep(0.22, 0.86, h) - 0.40 * pow(edge, 4.0), skin = smoothstep(0.47, 0.34, h + 0.06 * noise(vec2(q.x * 0.8, q.y - uTime * 0.46))) * (0.70 + 0.30 * edge);
            hot = mix(hot, 0.16 + 0.24 * h, skin) * (1.08 - 0.16 * vFlow.x) + clamp(ridge * 1.3, -0.10, 0.12);
            color = vec4(ember(clamp(hot, 0.0, 1.22)) * uHeat * mask, mask);
        }`;

    /* One quad for every fire: spot = place, size; look = strength, seed. */
    const FLAME_VERTEX = `
        in vec4 spot; in vec2 look; out vec2 vP, vLook; uniform float uGust;
        void main() {
            vP = vec2(position.x * 2.0, position.y + 0.5); vLook = look; float high = spot.w * (1.35 + 1.15 * look.x);
            vec3 p = spot.xyz + vec3(position.x * spot.w * 2.7, vP.y * high * 1.30 - spot.w * 0.30, 0.0); p.x += uGust * vP.y * vP.y * high * 0.8;
            gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`;
    const FLAME_FRAGMENT = `
        in vec2 vP, vLook; out vec4 color; uniform float uTime, uMirror; ${window.AuraDarkSunSky.NOISE}
        void main() {
            if (vLook.x < 0.004) discard;
            // Several tongues: rising noise eats into a wide body, more and more towards the top, where pieces tear off.
            float s = vLook.y * 37.0, t = uTime * 1.7; vec2 p = vP; float y = max(p.y, 0.0);
            p.x += (noise(vec2(y * 1.7 - t * 0.9, s)) - 0.5) * 0.62 * y + (noise(vec2(y * 4.6 - t * 1.9, s + 9.0)) - 0.5) * 0.24 * smoothstep(0.0, 0.5, y);
            vec2 q = vec2(p.x * 3.3 + s, y * 2.1 - t * 1.25); q.x += (noise(q * 1.4 + 5.0) - 0.5) * 0.9;
            float n = noise(q) * 0.52 + noise(q * vec2(2.3, 2.0) - vec2(0.0, t * 0.9)) * 0.31 + noise(q * vec2(5.1, 4.2) - vec2(0.0, t * 1.7)) * 0.17;
            float wide = 0.60 * smoothstep(-0.10, 0.10, y) * (1.0 - 0.62 * smoothstep(0.05, 1.0, y)), body = 1.0 - pow(abs(p.x) / max(wide, 0.02), 1.7);
            float h = body * 0.92 + (n - 0.56) * (0.55 + 2.7 * y) - y * 0.62 + 0.06; h = clamp(h, 0.0, 1.0) * smoothstep(0.0, 0.04, vP.y) * smoothstep(1.0, 0.78, vP.y);
            float base = smoothstep(0.30, 0.0, y) * smoothstep(0.7, 0.2, abs(p.x));
            vec3 c = vec3(1.0, 0.17, 0.012) * smoothstep(0.0, 0.30, h) * 1.35 + vec3(1.3, 0.62, 0.09) * smoothstep(0.16, 0.56, h) * 1.7 + vec3(1.0, 0.86, 0.42) * smoothstep(0.46, 0.92, h) * 2.0;
            c *= mix(1.0, 0.80, base * 0.5); c *= 0.55 + 0.75 * vLook.x;
            // Soft shine around the fire.
            vec2 g = vec2(vP.x, (vP.y - 0.30) * 1.25); c += vec3(1.0, 0.36, 0.08) * max(0.0, exp(-dot(g, g) * 5.0) - 0.0075) * 0.26 * vLook.x;
            color = vec4(c, 1.0);
        }`;

    const SMOKE_FRAGMENT = `
        in vec2 vUv; out vec4 color; uniform float uTime, uHeat; ${window.AuraDarkSunSky.NOISE}${window.AuraDarkSunSky.SKY}
        void main() {
            vec2 p = vec2(vUv.x, vUv.y); float y = p.y, t = uTime * 0.030;
            float lean = 0.30 + 0.42 * pow(y, 0.72), x = (p.x - lean) / (0.030 + 0.20 * pow(y, 0.85));
            vec2 q = vec2(p.x * 5.0, y * 4.0 - t * 3.2); q += (vec2(noise(q * 1.3 + t), noise(q.yx * 1.4 - t + 5.0)) - 0.5) * 1.3;
            float n = noise(q * 1.5) * 0.50 + noise(q * 3.4) * 0.28 + noise(q * 7.6) * 0.15 + noise(q * 16.0) * 0.07;
            float body = smoothstep(1.05, 0.10, abs(x + (n - 0.5) * 1.7)) * smoothstep(0.0, 0.03, y) * smoothstep(1.0, 0.30, y) * smoothstep(0.24, 0.62, n + 0.16);
            float under = smoothstep(0.25, 0.75, noise(q * 1.5 + vec2(0.0, 0.35)) - n + 0.55);
            vec3 c = uMiddle * 0.50 + uGlow * 0.14 * under + uRim * 0.014 * smoothstep(-0.5, 1.0, x) + vec3(1.0, 0.20, 0.03) * exp(-y * 16.0) * 0.55 * uHeat;
            c = mix(c, vec3(dot(c, vec3(0.4))) * vec3(2.2, 0.35, 0.14), uAlarm * 0.6);
            body *= 0.80; color = vec4(c * body, body);
        }`;

    /* Ravens: a body and two wings of three joints. */
    const BIRD_VERTEX = `
        in vec4 spot, turn; in vec2 wing; out float vLight; uniform vec4 uSun;      // spot: place, size. turn: heading, bank, phase of the wing beat, glide
        void main() {
            vec3 p = position; float beat = sin(turn.z), lag = sin(turn.z - 0.9), lift = mix(beat * 0.62 + 0.12, 0.16, turn.w), tip = mix(lag * 0.55, 0.10, turn.w), s = sign(p.x);
            float inner = min(abs(p.x), 0.42), outer = max(abs(p.x) - 0.42, 0.0);
            p.y += sin(lift) * inner + sin(lift + tip) * outer; p.x = s * (cos(lift) * inner + cos(lift + tip) * outer);
            float cb = cos(turn.y), sb = sin(turn.y); p.xy = vec2(cb * p.x - sb * p.y, sb * p.x + cb * p.y);
            float c = cos(turn.x), k = sin(turn.x); p.xz = vec2(c * p.x + k * p.z, -k * p.x + c * p.z);
            vLight = wing.x; gl_Position = projectionMatrix * viewMatrix * vec4(p * spot.w + spot.xyz, 1.0);
        }`;
    const BIRD_FRAGMENT = 'in float vLight; out vec4 color; uniform vec3 uMiddle, uRim; void main() { color = vec4(uMiddle * 0.16 + uRim * 0.010 * vLight, 1.0); }';

    /* seed.w decides what a grain is: up to 0.36 embers over the falls and bowls, the rest ash that only an eruption brings. */
    const EMBER_VERTEX = `
        in vec4 seed; in vec3 from; out vec2 vLook; uniform float uTime, uPixels, uGust, uAsh, uJoy; uniform vec4 uField;
        void main() {
            float ash = step(0.36, seed.w), life = mix(2.6 + seed.x * 2.8, 9.0 + seed.x * 6.0, ash), k = fract(uTime / life + seed.y); vec3 p;
            if (ash < 0.5) {
                p = from + vec3((seed.x - 0.5) * 0.5, 0.0, (seed.z - 0.5) * 0.4); float up = k * (0.7 + seed.z * seed.z * 3.0) * (1.0 + uJoy * 1.2);
                p += vec3(sin(uTime * 1.3 + seed.y * 40.0) * 0.16 * k + k * k * (0.5 + uGust * 3.5) + sin(up * 2.3 + seed.x * 20.0) * 0.18, up, 0.0);
                vLook = vec2((1.0 - k) * smoothstep(0.0, 0.06, k) * (0.55 + 0.45 * sin(uTime * 9.0 + seed.x * 80.0)) * (0.8 + uJoy), 0.0);
            } else {
                float d = 3.0 + seed.z * 15.0; p = vec3((fract(seed.x + k * (0.10 + 0.25 * uGust) + seed.y) * 2.6 - 1.3) * uField.x * d + uField.y * d, uField.z + (1.15 - 2.0 * k) * uField.w * d, -d);
                p.x += sin(uTime * (0.6 + seed.y) + seed.x * 30.0) * 0.10 * d * 0.2;
                vLook = vec2(uAsh * smoothstep(0.0, 0.08, k) * smoothstep(1.0, 0.85, k), 0.25 + 0.75 * step(0.72, fract(seed.x * 13.0)));
            }
            vec4 q = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * q;
            gl_PointSize = vLook.x < 0.003 ? 0.0 : clamp(mix(0.022 + seed.x * 0.020, 0.030 + seed.x * 0.045, ash) * uPixels / -q.z, 1.4, 26.0);
        }`;
    const EMBER_FRAGMENT = `
        in vec2 vLook; out vec4 color; uniform vec3 uGlow;
        void main() {
            float r = length(gl_PointCoord - 0.5) * 2.0, soft = smoothstep(1.0, 0.15, r);
            if (vLook.y < 0.1) color = vec4((vec3(1.0, 0.30, 0.04) * soft * soft * 2.2 + vec3(1.0, 0.8, 0.4) * pow(soft, 6.0) * 2.0) * vLook.x, 0.0);
            else if (vLook.y < 0.5) color = vec4(vec3(0.030, 0.012, 0.010) + uGlow * 0.05, 1.0) * soft * vLook.x * 0.85;
            else color = vec4(vec3(1.0, 0.24, 0.03) * soft * 1.5 * vLook.x, soft * 0.5 * vLook.x);
        }`;

    const BEAM_VERTEX = `
        out vec2 vUv; uniform vec3 uFrom, uTo;
        void main() {
            vec4 a = projectionMatrix * viewMatrix * vec4(uFrom, 1.0), b = projectionMatrix * viewMatrix * vec4(uTo, 1.0); vec2 p = a.xy / a.w, q = b.xy / b.w; float ratio = projectionMatrix[1][1] / projectionMatrix[0][0];
            vec2 way = normalize((q - p) * vec2(ratio, 1.0)), side = vec2(-way.y / ratio, way.x); vUv = vec2(position.x + 0.5, position.y * 2.0);
            gl_Position = vec4(mix(p, q, vUv.x) + side * position.y * 0.075, 0.0, 1.0);
        }`;
    const BEAM_FRAGMENT = `
        in vec2 vUv; out vec4 color; uniform float uAge, uTime; uniform vec3 uRim; ${window.AuraDarkSunSky.NOISE}
        void main() {
            float x = vUv.x, y = abs(vUv.y), head = uAge * 1.7, body = smoothstep(head, head - 0.10, x) * smoothstep(head - 1.05, head - 0.35, x);
            float grain = 0.55 + 0.9 * noise(vec2(x * 26.0 - uTime * 7.0, vUv.y * 2.0)), pulse = exp(-pow((x - head) * 22.0, 2.0));
            float line = exp(-y * y * 260.0) * 1.5 + exp(-y * 9.0) * 0.16;
            color = vec4((vec3(1.0, 0.74, 0.40) * line * body * grain + vec3(1.0, 0.90, 0.72) * pulse * (exp(-y * y * 60.0) * 3.0 + exp(-y * 5.0) * 0.3)) * smoothstep(1.0, 0.95, x) * smoothstep(0.0, 0.01, x), 1.0);
        }`;
    const SPARK_VERTEX = 'in vec4 spot; out float vHeat; uniform float uPixels; void main() { vec4 q = viewMatrix * vec4(spot.xyz, 1.0); gl_Position = projectionMatrix * q; vHeat = spot.w; gl_PointSize = spot.w <= 0.0 ? 0.0 : clamp(0.42 * uPixels * sqrt(spot.w) / -q.z, 2.0, 60.0); }';
    const SPARK_FRAGMENT = 'in float vHeat; out vec4 color; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; color = vec4(vec3(1.0, 0.42, 0.09) * max(0.0, exp(-r * r * 6.0) - 0.0025) * 1.3 * vHeat + vec3(1.0, 0.86, 0.55) * exp(-r * r * 60.0) * 5.0 * vHeat, 1.0); }';

    function shader(vertexShader, fragmentShader, uniforms, extra) {
        return new THREE.ShaderMaterial(Object.assign({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms, transparent: true, toneMapped: false }, extra));
    }

    /* The relief: every corner of the grid pushed back to its measured distance. */
    function relief(book, layer, data) {
        const [w, h] = layer.cells, [x0, y0, x1, y1] = layer.window, span = 2 * book.half, position = new Float32Array(w * h * 3), uv = new Float32Array(w * h * 2), index = [];
        const inverse = (i, j) => data[layer.at + j * w + i];
        for (let j = 0, n = 0; j < h; j++) for (let i = 0; i < w; i++, n++) {
            const s = i / (w - 1), t = j / (h - 1), raw = inverse(i, j), d = raw ? 65535 / raw / 0.5 : 0;
            position[n * 3] = (x0 + (x1 - x0) * s - 0.5) * book.aspect * span * d;
            position[n * 3 + 1] = book.eye + (y0 + (y1 - y0) * t - book.horizon) * span * d;
            position[n * 3 + 2] = -d;
            uv[n * 2] = s; uv[n * 2 + 1] = t;
            if (i && j && raw && inverse(i - 1, j) && inverse(i, j - 1) && inverse(i - 1, j - 1)) index.push(n - w - 1, n - w, n, n - w - 1, n, n - 1);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(position, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(index), 1));
        return g;
    }
    /* Things on the horizon need no relief. */
    function board(book, layer, d) {
        const [x0, y0, x1, y1] = layer.window, span = 2 * book.half * d, g = new THREE.BufferGeometry(), x = u => (u - 0.5) * book.aspect * span, y = v => book.eye + (v - book.horizon) * span;
        g.setAttribute('position', new THREE.Float32BufferAttribute([x(x0), y(y0), -d, x(x1), y(y0), -d, x(x1), y(y1), -d, x(x0), y(y1), -d], 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
        return g;
    }
    function falls(book) {
        const position = [], flow = [], index = []; let base = 0;
        for (const rows of book.falls) {
            const across = rows[0].length - 1, half = rows.map(row => Math.hypot(row[0][0] - row[across][0], row[0][1] - row[across][1], row[0][2] - row[across][2]) / 2);
            rows.forEach((row, j) => row.forEach(([x, y, z], i) => {
                position.push(x, z, -y); flow.push(j / (rows.length - 1), i / across * 2 - 1, half[j]);
                if (i && j) { const n = base + j * (across + 1) + i; index.push(n - across - 2, n - across - 1, n, n - across - 2, n, n - 1); }
            }));
            base += rows.length * (across + 1);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 3)); g.setIndex(index);
        return g;
    }
    function raven() {
        const p = [], w = [], index = [], add = (x, y, z, light) => { p.push(x, y, z); w.push(light, 0); return p.length / 3 - 1; };
        const face = (...n) => { for (let i = 2; i < n.length; i++) index.push(n[0], n[i - 1], n[i]); };
        // Seen from above, beak along -Z.
        const spine = [[0, -0.40, 0.006], [0, -0.31, 0.030], [0, -0.24, 0.050], [0, -0.10, 0.075], [0, 0.10, 0.060], [0, 0.22, 0.030]].map(([, z, r]) => [add(-r, 0, z, 0.2), add(0, r * 0.8, z, 1), add(r, 0, z, 0.2), add(0, -r * 0.9, z, 0)]);
        for (let i = 1; i < spine.length; i++) for (let k = 0; k < 4; k++) face(spine[i - 1][k], spine[i][k], spine[i][(k + 1) % 4], spine[i - 1][(k + 1) % 4]);
        const tail = [add(-0.03, 0, 0.18, 0.5), add(-0.095, 0, 0.44, 0.3), add(0, 0, 0.50, 0.3), add(0.095, 0, 0.44, 0.3), add(0.03, 0, 0.18, 0.5)]; face(...tail);
        for (const s of [-1, 1]) {
            const front = [[0.04, -0.17], [0.22, -0.25], [0.42, -0.24], [0.62, -0.18]], back = [[0.04, 0.12], [0.20, 0.13], [0.40, 0.10], [0.56, 0.08]];
            const a = front.map(([x, z]) => add(s * x, 0.02, z, 0.9)), b = back.map(([x, z]) => add(s * x, 0, z, 0.3));
            for (let i = 1; i < 4; i++) face(a[i - 1], a[i], b[i], b[i - 1]);
            // Five spread feathers at the tip.
            const root = add(s * 0.52, 0.01, -0.06, 0.5);
            [[0.96, -0.23, 0.030], [1.00, -0.13, 0.032], [0.98, -0.03, 0.032], [0.90, 0.07, 0.032], [0.76, 0.14, 0.036]].forEach(([x, z, r]) => { face(root, add(s * (x - 0.05), 0, z - r, 0.6), add(s * x, 0, z, 0.4), add(s * (x - 0.05), 0, z + r, 0.3)); });
        }
        const g = new THREE.InstancedBufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('wing', new THREE.Float32BufferAttribute(w, 2)); g.setIndex(index);
        return g;
    }

    /* files: { book, relief, lights: {layer: {channel: texture}}, maps: {corona, lines, clouds, crust, crustRelief} } */
    function create(renderer, files) {
        const { book } = files, scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(35, 1, 0.5, 3000), mirrorCamera = new THREE.PerspectiveCamera(35, 1, 0.5, 3000);
        const trash = [], time = { value: 0 }, mirrorOn = { value: 0 }, heat = { value: 1 }, gust = { value: 0 }, pixels = { value: 1000 }, SPAN = 2 * book.half;
        const sky = {
            uSun: { value: new THREE.Vector4(0.4, 0.4, -0.8, 0.07) }, uSunX: { value: new THREE.Vector3() }, uSunY: { value: new THREE.Vector3() }, uZenith: { value: new THREE.Vector3() }, uMiddle: { value: new THREE.Vector3() }, uGlow: { value: new THREE.Vector3() },
            uRim: { value: new THREE.Vector3() }, uSkyTime: time, uAlarm: { value: 0 }, uBurst: { value: 1 }, uFlash: { value: 0 }, uStars: { value: 0 }, uAurora: { value: 0 }, uPulse: { value: 0 },
            uCorona: { value: files.maps.corona }, uLines: { value: files.maps.lines }, uClouds: { value: files.maps.clouds }
        };
        const mirror = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: true });
        mirror.texture.generateMipmaps = false;
        const add = (mesh, order) => { mesh.renderOrder = order; mesh.frustumCulled = false; scene.add(mesh); trash.push(mesh.geometry, mesh.material); return mesh; };
        const triangle = new THREE.BufferGeometry();
        triangle.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
        const inverse = { value: new THREE.Matrix4() }, eye = { value: new THREE.Vector3() }, horizon = { value: 0 }, flat = { depthTest: false, depthWrite: false, transparent: false };
        add(new THREE.Mesh(triangle, shader(SCREEN_VERTEX, SKY_FRAGMENT, { ...sky, uInverse: inverse, uEye: eye, uPixel: { value: 0.0006 }, uFine: { value: 1 }, uComet: { value: new THREE.Vector4(0, 0, 0, 0) } }, flat)), ORDER.sky);
        const skyUniforms = scene.children[0].material.uniforms;

        /* Four grey pictures into one, with all smaller sizes. */
        const packed = [];
        function gather(layer) {
            const pictures = layer.channels.map(name => files.lights[layer.name][name]), out = [], [w, h] = [pictures[0].image.width, pictures[0].image.height];
            const place = new THREE.Scene(), lens = new THREE.Camera(), unit = { value: new THREE.Vector4() }, map = { value: null };
            const paint = shader('out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }', 'in vec2 vUv; out vec4 color; uniform sampler2D uMap; uniform vec4 uUnit; void main() { color = uUnit * texture(uMap, vUv).r; }',
                { uMap: map, uUnit: unit }, { depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
            const quad = new THREE.Mesh(triangle, paint); quad.frustumCulled = false; place.add(quad);
            for (let i = 0; i < pictures.length; i += 4) {
                const target = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 });
                renderer.setRenderTarget(target); renderer.setClearColor(0x000000, 0); renderer.clear(true, false, false);
                for (let k = 0; k < 4 && i + k < pictures.length; k++) {
                    map.value = pictures[i + k]; unit.value.set(+(k === 0), +(k === 1), +(k === 2), +(k === 3));
                    target.texture.generateMipmaps = k === 3 || i + k === pictures.length - 1;
                    renderer.render(place, lens);
                    pictures[i + k].dispose();
                }
                out.push(target); packed.push(target);
            }
            renderer.setRenderTarget(null); paint.dispose();
            return out;
        }

        const data = new Uint16Array(files.relief), lamps = {}, plates = {};
        const wasAuto = renderer.autoClear; renderer.autoClear = false;
        for (const layer of book.layers) {
            const maps = gather(layer), count = layer.channels.length, far = !RELIEF.includes(layer.name), lights = layer.channels.map(() => new THREE.Vector3());
            const at = i => ({ value: maps[i] ? maps[i].texture : maps[0].texture });
            const mesh = add(new THREE.Mesh(far ? board(book, layer, 420) : relief(book, layer, data), shader(PLATE_VERTEX, PLATE_FRAGMENT(count, layer.channels.indexOf('seam'), far), {
                ...sky, uA: at(0), uB: at(1), uC: at(2), uD: at(3), uTint: { value: files.lights[layer.name].tint }, uLight: { value: lights }, uScale: { value: layer.scale }, uMirror: mirrorOn, uHeat: heat, uTime: time
            }, { ...over, side: THREE.DoubleSide })), ORDER[layer.name]);
            lamps[layer.name] = Object.fromEntries(layer.channels.map((name, i) => [name, lights[i]])); plates[layer.name] = { mesh, maps, layer };
        }
        renderer.autoClear = wasAuto;

        const pools = { value: book.falls.map((rows, i) => { const row = rows[rows.length - 1], p = row[row.length >> 1]; return new THREE.Vector4(p[0] + 0.1, -p[1] + 0.35, i ? 1.35 : 1.75, 1); }) };
        const fires = book.bowls.map((b, i) => ({ at: new THREE.Vector3(b.x, b.z, -b.y), size: b.size, layer: b.layer, lit: 0, goal: 0, seed: (i * 0.618) % 1, light: new THREE.Vector3() }));
        const wave = { value: [0, 1, 2].map(() => new THREE.Vector4(0, 0, 0, 0)) };
        const sea = add(new THREE.Mesh(triangle, shader(SCREEN_VERTEX, SEA_FRAGMENT, { ...sky, uInverse: inverse, uEye: eye, uHorizon: horizon, uPixel: skyUniforms.uPixel, uCrust: { value: files.maps.crust }, uRelief: { value: files.maps.crustRelief }, uMirrorMap: { value: mirror.texture },
            uPools: pools, uWave: wave, uTime: time, uHeat: heat, uFires: { value: fires.map(f => f.at.clone().setY(f.at.y + 0.5)) }, uFireLight: { value: fires.map(f => f.light) } }, flat)), ORDER.sea);
        const coast = plates.coast, maskAt = coast.layer.channels.indexOf('fall');
        const maskChannel = 'rgba'[maskAt % 4];
        const fall = add(new THREE.Mesh(falls(book), shader(FALL_VERTEX, FALL_FRAGMENT.replace('uv).b', 'uv).' + maskChannel), { uMask: { value: coast.maps[maskAt >> 2].texture }, uWindow: { value: new THREE.Vector4(...coast.layer.window) },
            uView: { value: new THREE.Vector4(SPAN, book.aspect, book.eye, book.horizon) }, uTime: time, uHeat: heat, uMirror: mirrorOn }, { ...over, side: THREE.DoubleSide })), ORDER.falls);

        const quad = new THREE.PlaneGeometry(1, 1); trash.push(quad);
        const flameGeometry = new THREE.InstancedBufferGeometry(); flameGeometry.index = quad.index; flameGeometry.setAttribute('position', quad.attributes.position);
        const flameSpot = new THREE.InstancedBufferAttribute(new Float32Array(fires.length * 4), 4), flameLook = new THREE.InstancedBufferAttribute(new Float32Array(fires.length * 2), 2).setUsage(THREE.DynamicDrawUsage);
        fires.forEach((f, i) => flameSpot.setXYZW(i, f.at.x, f.at.y, f.at.z, f.size));
        flameGeometry.setAttribute('spot', flameSpot); flameGeometry.setAttribute('look', flameLook); flameGeometry.instanceCount = fires.length;
        add(new THREE.Mesh(flameGeometry, shader(FLAME_VERTEX, FLAME_FRAGMENT, { uTime: time, uGust: gust, uMirror: mirrorOn }, additive)), ORDER.flames);

        // Smoke over the crater, painted at the distance of the volcano.
        const crater = new THREE.Vector3(150, 41, -900), plume = new THREE.PlaneGeometry(210, 150); plume.translate(150 + 210 * 0.20, 41 + 75, -900); void crater;
        add(new THREE.Mesh(plume, shader(PLATE_VERTEX, SMOKE_FRAGMENT, { ...sky, uTime: time, uHeat: heat }, over)), ORDER.smoke);

        // Ravens. They circle far out and come home to the sphere.
        const FLOCK = 9, birdGeometry = raven(), birdSpot = new THREE.InstancedBufferAttribute(new Float32Array(FLOCK * 4), 4).setUsage(THREE.DynamicDrawUsage), birdTurn = new THREE.InstancedBufferAttribute(new Float32Array(FLOCK * 4), 4).setUsage(THREE.DynamicDrawUsage);
        birdGeometry.setAttribute('spot', birdSpot); birdGeometry.setAttribute('turn', birdTurn); birdGeometry.instanceCount = 0;
        const birds = Array.from({ length: FLOCK }, (_, i) => ({ on: false, i, p: new THREE.Vector3(), v: new THREE.Vector3(), beat: i * 1.7, glide: 0, bank: 0, age: 0, side: i % 2 ? 1 : -1 }));
        const flock = add(new THREE.Mesh(birdGeometry, shader(BIRD_VERTEX, BIRD_FRAGMENT, { ...sky }, { side: THREE.DoubleSide, depthTest: false, depthWrite: false, transparent: true })), ORDER.birds);

        // Embers and ash.
        const GRAINS = 330, dust = new THREE.BufferGeometry(), seed = new Float32Array(GRAINS * 4).map(() => Math.random()), from = new Float32Array(GRAINS * 3), feet = book.falls.map(rows => rows[rows.length - 3][4]), lips = book.falls.map(rows => rows[12][4]);
        for (let i = 0; i < GRAINS; i++) {
            const pick = i % 11, q = pick < 7 ? [book.bowls[pick].x, book.bowls[pick].y, book.bowls[pick].z + 0.3] : pick < 9 ? feet[pick - 7] : lips[pick - 9];
            from.set([q[0], q[2], -q[1]], i * 3);
        }
        dust.setAttribute('position', new THREE.BufferAttribute(new Float32Array(GRAINS * 3), 3)); dust.setAttribute('seed', new THREE.BufferAttribute(seed, 4)); dust.setAttribute('from', new THREE.BufferAttribute(from, 3));
        const ash = { value: 0 }, joy = { value: 0 }, field = { value: new THREE.Vector4(1, 0, book.eye, book.half) };
        const grains = add(new THREE.Points(dust, shader(EMBER_VERTEX, EMBER_FRAGMENT, { uTime: time, uPixels: pixels, uGust: gust, uAsh: ash, uJoy: joy, uField: field, uGlow: sky.uGlow }, over)), ORDER.embers);

        // Message to the sun, and sparks that fly to the bowls.
        const beamAge = { value: 2 }, beamFrom = { value: new THREE.Vector3() }, beamTo = { value: new THREE.Vector3() };
        const beam = add(new THREE.Mesh(quad, shader(BEAM_VERTEX, BEAM_FRAGMENT, { uFrom: beamFrom, uTo: beamTo, uAge: beamAge, uTime: time, uRim: sky.uRim }, additive)), ORDER.beam);
        const SPARKS = 48, sparkSpot = new THREE.BufferAttribute(new Float32Array(SPARKS * 4), 4).setUsage(THREE.DynamicDrawUsage), sparkGeometry = new THREE.BufferGeometry();
        sparkGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3)); sparkGeometry.setAttribute('spot', sparkSpot);
        const sparks = add(new THREE.Points(sparkGeometry, shader(SPARK_VERTEX, SPARK_FRAGMENT, { uPixels: pixels }, additive)), ORDER.beam), flights = [];

        const v = new THREE.Vector3(), w = new THREE.Vector3(), view = { focal: 1 / SPAN, shift: 0, sun: [0.3, 0.3], radius: 0.118 };
        let wide = 1, high = 1, mirrorBox = null, ball = null;

        /* The sun stands where the window has room for it, at the height of the hour. */
        function sunAt(up) {
            const s = sky.uSun.value, x = (view.sun[0] + view.shift) * SPAN, y = (up - book.horizon) * SPAN;
            w.set(x, y, -1).normalize(); s.set(w.x, w.y, w.z, view.radius * SPAN * -w.z);
            sky.uSunX.value.set(-w.z, 0, w.x).normalize(); sky.uSunY.value.crossVectors(sky.uSunX.value, w).normalize().multiplyScalar(-1);
            if (sky.uSunY.value.y < 0) sky.uSunY.value.negate();
        }
        function look(offsetX, offsetY) {
            for (const [c, up] of [[camera, 1], [mirrorCamera, -1]]) {
                c.position.set(offsetX, (book.eye + offsetY) * up, 0); c.rotation.set(0, 0, 0);
                // The picture turns around a point 22 steps away, so that near and far move against each other.
                const n = c.near, h = n / (2 * view.focal), k = n / 22, middle = (0.5 - book.horizon) * n * SPAN;
                const cx = view.shift * n * SPAN - offsetX * k, cy = (middle - offsetY * k) * up;
                c.projectionMatrix.makePerspective(cx - h * wide / high, cx + h * wide / high, cy + h, cy - h, n, c.far);
                c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); c.updateMatrixWorld();
            }
            v.set(0, camera.position.y, -1).project(camera); horizon.value = v.y;
        }
        function resize(w1, h1, layout, share) {
            wide = w1; high = h1; Object.assign(view, { shift: layout.shift, focal: layout.zoom / SPAN, sun: layout.sun, radius: layout.radius });
            pixels.value = h1 * view.focal; skyUniforms.uPixel.value = 1 / (h1 * view.focal);
            mirror.setSize(Math.max(2, Math.round(w1 * share)), Math.max(2, Math.round(h1 * share)));
            look(0, 0);
            field.value.set(book.half * wide / high / layout.zoom, view.shift * SPAN, book.eye, book.half);
            mirrorBox = [0, Math.max(0, (1 - horizon.value) / 2 - 0.01), 1, 1];
        }
        function project(point) { v.copy(point).project(camera); return { x: v.x * wide / high / 2, y: v.y / 2 }; }

        function fly(i, start, delay) {
            flights.push({ fire: i, age: -(delay || 0), long: 1.05 + start.distanceTo(fires[i].at) * 0.035, a: start.clone(), b: fires[i].at.clone().setY(fires[i].at.y + 0.25) });
        }
        function rouse(count, home) {
            let n = 0;
            for (const b of birds) {
                if (b.on || n >= count) continue;
                b.on = true; b.age = -n * 0.16 - Math.random() * 0.12; n++;
                b.p.set(home.x + (Math.random() - 0.5) * 3.6, home.y + (Math.random() - 0.2) * 1.2, home.z + 0.8 + Math.random()); b.v.set(1.2 + Math.random() * 1.6, 1.4 + Math.random() * 1.3, -0.6 - Math.random() * 1.6); b.goal = null;
            }
        }
        /* A few ravens cross the sky far out. */
        function pass(count) {
            const side = Math.random() < 0.5 ? -1 : 1; let n = 0;
            for (const b of birds) {
                if (b.on || n >= count) continue;
                const d = 26 + n * 2.2; b.on = true; b.age = 5; n++;
                b.p.set((view.shift * SPAN - side * (field.value.x * 1.15 + n * 0.05)) * d, book.eye + (0.16 + 0.10 * Math.random()) * d, -d); b.v.set(side * 2.3, 0.1, -0.3);
            }
        }
        function ripple(x, z, power) { const free = wave.value.reduce((a, b) => a.w <= b.w ? a : b); free.set(x, z, 0, power); }

        const lampColour = new THREE.Vector3();
        /* light: the hour of AuraDarkSunSky. state: alarm, flash, joy, gust, sphere (heat of the core). */
        function update(dt, now, light, state) {
            time.value = now % 7200;
            sunAt(light.high);
            for (const [name, key] of [['uZenith', 'zenith'], ['uMiddle', 'middle'], ['uGlow', 'glow'], ['uRim', 'rim']]) sky[name].value.fromArray(light[key]);
            sky.uStars.value = light.stars; sky.uAurora.value = light.aurora; sky.uAlarm.value = state.alarm; sky.uFlash.value = state.flash; sky.uBurst.value = state.burst; sky.uPulse.value = state.pulse;
            gust.value = state.gust; ash.value = state.ash; joy.value = state.joy;
            heat.value = 1 + state.alarm * 0.55 + state.joy * 0.25 + 0.06 * Math.sin(now * 0.6);
            const flicker = (s, i) => 0.86 + 0.16 * Math.sin(now * 9.1 + s * 40) * Math.sin(now * 5.3 + s * 17) + 0.10 * Math.sin(now * 13.7 + s * 71);
            fires.forEach((f, i) => {
                f.lit += (f.goal - f.lit) * Math.min(1, dt * (f.goal > f.lit ? 3.2 : 0.9));
                const on = f.lit < 0.004 ? 0 : f.lit * (1 + state.joy * 0.5);
                flameLook.setXY(i, on, f.seed + 0.01); f.light.set(1.0, 0.40, 0.115).multiplyScalar(on * flicker(f.seed) * 1.15);
            });
            flameLook.needsUpdate = true;
            const strength = (1 + state.flash * 6) * (1 - state.alarm * 0.35), red = state.alarm * 0.75;
            for (const name in lamps) {
                const l = lamps[name], far = name === 'far';
                lampColour.fromArray(light.key).lerp(v.set(1.2, 0.20, 0.07), red).multiplyScalar(strength * (far ? 1.1 : 1.5));
                l.low.copy(lampColour).multiplyScalar(light.low); l.high.copy(lampColour).multiplyScalar(1 - light.low);
                l.zenith.fromArray(light.air).lerp(v.set(0.30, 0.05, 0.03), red).multiplyScalar((far ? 1.75 : 2.5) * (1 + state.flash * 0.8));
                l.horizon.fromArray(light.glow).lerp(v.set(1.1, 0.14, 0.04), red).multiplyScalar(2.6);
                if (l.lava) l.lava.set(1.0, 0.27, 0.050).multiplyScalar(0.24 * heat.value);
                if (l.core) l.core.set(1.0, 0.44, 0.13).multiplyScalar(0.05 + state.sphere * 0.75);
                fires.forEach((f, i) => { if (l['bowl' + i]) l['bowl' + i].copy(f.light).multiplyScalar(1.45); });
            }
            wave.value.forEach(q => { if (q.w > 0) { q.z += dt * 15; q.w = Math.max(0, q.w - dt * 0.26); } });
            beamAge.value += dt / 1.15; beam.visible = beamAge.value < 1.65;
            // It ends at the limb that looks towards the sphere.
            if (beam.visible) beamTo.value.copy(sky.uSun.value).addScaledVector(sky.uSunX.value, -0.97 * sky.uSun.value.w).addScaledVector(sky.uSunY.value, 0.12 * sky.uSun.value.w).multiplyScalar(600);
            // Sparks with their tails.
            let n = 0;
            for (let i = flights.length - 1; i >= 0; i--) {
                const f = flights[i]; f.age += dt;
                if (f.age >= f.long) { fires[f.fire].goal = 1; fires[f.fire].lit = Math.max(fires[f.fire].lit, 0.5); if (state.onLit) state.onLit(f.fire); flights.splice(i, 1); continue; }
                if (f.age < 0) continue;
                for (let k = 0; k < 9 && n < SPARKS; k++) {
                    const s = (f.age - k * 0.028) / f.long; if (s < 0) break;
                    const e = s * s * (3 - 2 * s); v.lerpVectors(f.a, f.b, e); v.y += Math.sin(Math.PI * e) * (1.3 + f.long * 0.7);
                    sparkSpot.setXYZW(n++, v.x, v.y, v.z, Math.pow(1 - k / 9, 2));
                }
            }
            for (let i = n; i < SPARKS; i++) sparkSpot.setW(i, 0);
            sparkSpot.needsUpdate = true; sparks.visible = n > 0;
            // Ravens fly in loose circles and drift off behind the light.
            n = 0;
            for (const b of birds) {
                if (!b.on) continue;
                b.age += dt; if (b.age < 0) continue;
                if (b.age < 5) { b.v.y += (0.5 - b.v.y) * dt * 0.7; b.v.x += dt * (0.5 + b.i * 0.05); b.v.z -= dt * (0.5 + 0.12 * b.i); }
                const climb = Math.max(0, 1 - b.age / 4), wind = Math.sin(now * 0.5 + b.i * 2.1); b.v.y += wind * dt * 0.25; b.v.x += Math.cos(now * 0.37 + b.i) * dt * 0.35;
                const fast = b.v.length(); if (fast > 3.6) b.v.multiplyScalar(3.6 / fast);
                b.p.addScaledVector(b.v, dt);
                b.glide += ((climb > 0.05 || Math.sin(now * 0.45 + b.i * 1.3) < 0.25 ? 0 : 1) - b.glide) * Math.min(1, dt * 2);
                b.beat += dt * (8.5 + climb * 8 + (b.i % 3)) * (1 - b.glide * 0.85); b.bank += (Math.max(-0.5, Math.min(0.5, -Math.cos(now * 0.37 + b.i) * 0.45)) - b.bank) * dt;
                v.copy(b.p).project(camera);
                if ((Math.abs(v.x) > 1.25 && b.v.x * v.x > 0) || v.y > 1.2 || b.age > 60) { b.on = false; continue; }
                birdSpot.setXYZW(n, b.p.x, b.p.y, b.p.z, 0.62); birdTurn.setXYZW(n++, Math.atan2(-b.v.x, -b.v.z), b.bank, b.beat, b.glide);
            }
            birdGeometry.instanceCount = n; flock.visible = n > 0; birdSpot.needsUpdate = birdTurn.needsUpdate = true;
        }

        function host(sphere) { ball = sphere; scene.add(sphere.root); sphere.root.traverse(o => { o.renderOrder = ORDER.sphere; }); }

        function draw(target) {
            const hidden = [sea, grains, beam, sparks], was = hidden.map(o => o.visible);
            hidden.forEach(o => { o.visible = false; }); mirrorOn.value = 1; skyUniforms.uFine.value = 0.6;
            mirror.scissorTest = true; mirror.scissor.set(0, Math.floor(mirrorBox[1] * mirror.height), mirror.width, mirror.height);
            inverse.value.multiplyMatrices(mirrorCamera.matrixWorld, mirrorCamera.projectionMatrixInverse); eye.value.copy(mirrorCamera.position);
            renderer.setRenderTarget(mirror); renderer.clear(true, true, false); renderer.render(scene, mirrorCamera);
            mirrorOn.value = 0; skyUniforms.uFine.value = 1; hidden.forEach((o, i) => { o.visible = was[i]; });
            inverse.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse); eye.value.copy(camera.position);
            renderer.setRenderTarget(target); renderer.clear(true, true, false); renderer.render(scene, camera);
        }

        /* What the bronze sees: the sky with its sun above, glowing crust below. Painted anew as the hours pass. */
        const place = new THREE.Scene(), dome = new THREE.SphereGeometry(10, 64, 32);
        place.add(new THREE.Mesh(dome, shader('out vec3 vWay; void main() { vWay = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
            `in vec3 vWay; out vec4 color; uniform float uHeat; ${window.AuraDarkSunSky.NOISE}${window.AuraDarkSunSky.SKY}
             void main() {
                vec3 d = normalize(vWay), c = dome(vec3(d.x, max(d.y, 0.0), d.z)) * 2.2 + sunLight(d, 26.0) * 1.7 + sunLight(d, 240.0) * 7.0;
                float under = smoothstep(0.02, -0.10, d.y), crack = pow(noise(d.xz / max(0.15, -d.y) * 2.4), 4.0);
                c = mix(c, vec3(0.42, 0.090, 0.018) * uHeat * (0.18 + 1.1 * crack), under);
                // The polished rings need something bright to show their edges: the open sky behind the viewer.
                c += (uRim * 0.55 + vec3(0.75, 0.60, 0.42)) * (pow(max(dot(d, normalize(vec3(0.35, 0.62, 0.70))), 0.0), 7.0) * 1.5 + smoothstep(0.06, 0.0, abs(d.x + 0.45)) * smoothstep(-0.1, 0.3, d.z) * smoothstep(-0.15, 0.2, d.y) * 1.6);
                // Fire bowls at the foot of the sphere.
                c += vec3(1.0, 0.38, 0.10) * (pow(max(dot(d, normalize(vec3(-0.55, -0.75, 0.35))), 0.0), 30.0) + pow(max(dot(d, normalize(vec3(0.50, -0.80, 0.30))), 0.0), 30.0) + pow(max(dot(d, normalize(vec3(-0.10, -0.62, 0.78))), 0.0), 40.0)) * 2.2;
                color = vec4(c, 1.0);
             }`, { ...sky, uHeat: heat }, { side: THREE.BackSide, transparent: false, depthWrite: false })));
        trash.push(dome, place.children[0].material);
        function environment() { const filter = new THREE.PMREMGenerator(renderer), result = filter.fromScene(place, 0, 0.1, 100); filter.dispose(); return result; }

        async function compile(target) {
            birdGeometry.instanceCount = 1; flock.visible = beam.visible = sparks.visible = true;
            const jobs = [];
            renderer.setRenderTarget(target); jobs.push(renderer.compileAsync(scene, camera));
            renderer.setRenderTarget(mirror); jobs.push(renderer.compileAsync(scene, mirrorCamera));
            renderer.setRenderTarget(null);
            await Promise.all(jobs);
            birdGeometry.instanceCount = 0;
        }

        return {
            scene, camera, book, sky, time, fires, view, look, resize, project, update, draw, environment, compile, host, fly, rouse, pass, ripple, flights,
            beam(point) { beamFrom.value.copy(point); beamAge.value = 0; },
            comet: skyUniforms.uComet.value, sun: () => v.copy(sky.uSun.value), bead: () => v.copy(sky.uSun.value).addScaledVector(sky.uSunX.value, 0.738 * sky.uSun.value.w).addScaledVector(sky.uSunY.value, 0.690 * sky.uSun.value.w), birds: () => birds.filter(b => b.on).length,
            dispose() { new Set(trash).forEach(one => one.dispose()); packed.forEach(one => one.dispose()); mirror.dispose(); if (ball) ball.dispose(); }
        };
    }

    window.AuraDarkSunWorld = { create };
})();
