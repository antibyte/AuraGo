/* The candy valley of the Lollipop chat theme: sky, rendered land on its relief, chocolate river, turning
   lollipops, cotton candy, sprinkles and light. Axes: +Y up, the camera looks along -Z from (0, eye, 0). */
(() => {
    'use strict';

    const PLATES = ['hills', 'bridge', 'ground', 'left', 'right'];
    // Painted back to front. What stands between two layers is drawn between them.
    const ORDER = { sky: 0, clouds: 1, hills: 2, bridge: 3, train: 4, steam: 5, river: 6, ground: 7, mint: 8, left: 9, right: 10, orange: 11, berry: 12, grape: 12, folk: 13, rain: 15, rays: 16, dust: 17 };
    const FLAVOUR = {       // deep band, pale band, how much light the deep band swallows, arms, winding
        berry: ['#d1062f', '#ffaebf', 1.45, 4, 3.3], orange: ['#ff7200', '#ffd98a', 1.35, 4, 3.0],
        mint: ['#17a86a', '#bff0c4', 0.9, 4, -2.9], grape: ['#7a35d8', '#cdb0ff', 1.0, 4, 3.0]
    };
    const CANDY = ['#ff2f62', '#ffb21a', '#2fc48d', '#ff7a1f', '#ff6fae', '#8f56e0', '#38b6e8', '#fff3ea'];

    const NOISE = `
        float hash1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        vec2 hash2(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
        float noise(vec2 p) {
            vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
            return mix(mix(hash1(i), hash1(i + vec2(1, 0)), f.x), mix(hash1(i + vec2(0, 1)), hash1(i + vec2(1, 1)), f.x), f.y);
        }`;
    const SKY = `
        uniform vec3 uSun; uniform float uGloom;
        vec3 skyLight(vec3 d, float glare) {
            float h = d.y;
            vec3 c = mix(vec3(1.02, 0.70, 0.66), vec3(0.86, 0.90, 0.86), smoothstep(-0.03, 0.085, h));
            c = mix(c, vec3(0.36, 0.80, 0.84), smoothstep(0.05, 0.22, h));
            c = mix(c, vec3(0.15, 0.60, 0.72), smoothstep(0.18, 0.62, h));
            c = mix(c, vec3(0.72, 0.58, 0.72), smoothstep(-0.02, -0.4, h));
            float s = max(dot(d, uSun), 0.0);
            c += vec3(1.0, 0.76, 0.46) * (pow(s, 5.0) * 0.42 + pow(s, 28.0) * 0.6 + pow(s, 700.0) * 9.0 * glare);
            return mix(c, vec3(dot(c, vec3(0.3, 0.5, 0.2))) * vec3(0.80, 0.78, 0.92), uGloom * 0.55);
        }`;
    /* The four big lollipops as the sun sees them: colour that falls through the disc onto a place. */
    const CANDY_LIGHT = `
        uniform vec4 uDisc[4]; uniform vec4 uSpin[4]; uniform vec3 uDeep[4], uPale[4];
        float candyBand(vec2 p, vec4 spin) {
            float r = length(p);
            return sin(atan(p.y, p.x) * spin.y + spin.z * 6.2832 * pow(r, 0.72) + spin.x * spin.y);
        }
        vec4 candyLight(vec3 at) {
            vec4 sum = vec4(1.0, 1.0, 1.0, 0.0);
            for (int i = 0; i < 4; i++) {
                vec3 n = vec3(sin(uSpin[i].w), 0.0, cos(uSpin[i].w)), x = vec3(n.z, 0.0, -n.x), o = uDisc[i].xyz - at;
                float t = dot(o, n) / dot(uSun, n);
                if (t < 0.4) continue;
                vec3 q = (uSun * t - o) / uDisc[i].w;
                vec2 p = vec2(dot(q, x), q.y);
                float soft = 0.16 + 0.045 * t, inside = 1.0 - smoothstep(1.0 - soft, 1.0 + soft, length(p));
                if (inside <= 0.0) continue;
                float band = 0.5 + 0.5 * candyBand(p, uSpin[i]) / (1.0 + t * 0.16);
                sum.rgb = mix(sum.rgb, mix(uPale[i], uDeep[i], 0.42 + 0.48 * band) * (1.22 + 0.60 * smoothstep(0.55, 0.95, length(p))), inside);
                sum.a = max(sum.a, inside);
            }
            return sum;
        }`;
    const SHADE = `
        uniform sampler2D uShadeDepth, uShadeTint; uniform mat4 uShadeMatrix; uniform float uShadeOn;
        vec4 shade(vec3 at) {
            if (uShadeOn < 0.5) return vec4(1.0, 1.0, 1.0, 0.0);
            vec4 q = uShadeMatrix * vec4(at, 1.0); vec3 p = q.xyz * 0.5 + 0.5;
            if (p.x < 0.01 || p.x > 0.99 || p.y < 0.01 || p.y > 0.99) return vec4(1.0, 1.0, 1.0, 0.0);
            float turn = hash1(gl_FragCoord.xy) * 6.2832, sum = 0.0; vec3 tint = vec3(0.0);
            for (int i = 0; i < 12; i++) {
                float a = turn + float(i) * 2.399963, r = sqrt((float(i) + 0.5) / 12.0) * 0.0075;
                vec2 uv = p.xy + vec2(cos(a), sin(a)) * r;
                if (textureLod(uShadeDepth, uv, 0.0).r < p.z - 0.004) { sum += 1.0; tint += textureLod(uShadeTint, uv, 0.0).rgb; }
            }
            return vec4(sum > 0.0 ? tint / sum : vec3(1.0), sum / 12.0);
        }`;

    const PLATE_VERTEX = 'out vec2 vUv; out vec3 vAt; void main() { vUv = uv; vAt = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    const PLATE_FRAGMENT = `
        in vec2 vUv; in vec3 vAt; out vec4 color;
        uniform sampler2D uPlate; uniform float uTime, uHaze, uSugar, uMirror; uniform vec2 uSize; uniform vec4 uBlob[5];
        ${NOISE}${SKY}${CANDY_LIGHT}${SHADE}
        void main() {
            if (uMirror > 0.5 && vAt.y < -0.02) discard;
            vec4 t = texture(uPlate, vUv);
            if (t.a < 0.004) discard;
            // The rendering is stored flat; here the candy gets its depth back.
            vec3 c = t.rgb * 2.0;
            c = 0.86 * pow(c / 0.86, vec3(1.34, 1.38, 1.36));
            // The dark is chocolate, never grey, also behind the pale veil of the chat.
            c += vec3(0.115, 0.026, 0.016) * (1.0 - smoothstep(0.0, 0.10, max(c.r, max(c.g, c.b))));
            float least = min(c.r, min(c.g, c.b));      // sugar in the sun is nearly white, only its shade is pink
            c = mix(c, vec3(dot(c, vec3(0.3, 0.55, 0.15))) * vec3(1.07, 1.0, 0.99), 0.42 * smoothstep(0.30, 0.72, least));
            float away = -vAt.z;
            if (uSugar > 0.5) {
                // Light that comes through the lollipops, where the sun really reaches the sugar.
                float lit = smoothstep(0.35, 0.85, max(c.r, max(c.g, c.b)));
                vec4 candy = candyLight(vAt);
                c *= mix(vec3(1.0), candy.rgb, candy.a * (0.15 + 0.60 * lit));
                vec4 s = shade(vAt);
                c *= mix(vec3(1.0), mix(vec3(0.50, 0.39, 0.64), s.rgb, 0.40), s.a * (0.42 + 0.50 * lit));
                // Single crystals flash up when they catch the sun.
                vec2 cell = vUv * uSize / 3.0, id = floor(cell);
                float pick = hash1(id);
                if (pick > 0.988 && uMirror < 0.5) {
                    vec2 q = fract(cell) - 0.5; float k = hash1(id + 7.3);
                    float flash = pow(max(0.0, sin(uTime * (0.35 + k * 0.7) + k * 40.0)), 36.0);
                    c += vec3(1.0, 0.92, 0.86) * flash * exp(-dot(q, q) * 14.0) * lit * smoothstep(17.0, 6.0, away) * 3.2;
                }
            }
            // Warm sugar dust in the air.
            float haze = 1.0 - exp(-max(0.0, away - 16.0) * 0.0065);
            vec3 dir = normalize(vAt - cameraPosition);
            float sun = pow(max(dot(dir, uSun), 0.0), 4.0);
            vec3 air = mix(vec3(0.94, 0.78, 0.80), vec3(1.20, 0.96, 0.78), sun);
            c = mix(c, air, min(0.82, haze) * uHaze);
            c = mix(c, vec3(dot(c, vec3(0.3, 0.55, 0.15))) * vec3(0.86, 0.80, 0.98), uGloom * 0.35);
            for (int i = 0; i < 5; i++) { vec3 q = (vAt - uBlob[i].xyz) * vec3(1.0, 1.6, 1.0); c *= 1.0 - 0.58 * vec3(0.75, 1.0, 0.72) * exp(-dot(q, q) / (uBlob[i].w * uBlob[i].w + 1e-5)); }
            color = vec4(c, t.a);
        }`;
    const SOLID_FRAGMENT = 'in vec2 vUv; in vec3 vAt; out vec4 color; uniform sampler2D uPlate; void main() { if (texture(uPlate, vUv).a < 0.5) discard; color = vec4(0.0); }';

    const SCREEN_VERTEX = 'out vec2 vP; void main() { vP = position.xy; gl_Position = vec4(position.xy, 1.0, 1.0); }';
    const SKY_FRAGMENT = `
        in vec2 vP; out vec4 color; uniform mat4 uInverse; uniform float uTime;
        ${NOISE}${SKY}
        void main() {
            vec4 a = uInverse * vec4(vP, 1.0, 1.0);
            vec3 d = normalize(a.xyz / a.w - cameraPosition), c = skyLight(d, 0.0);
            // Thin veils of spun sugar high up.
            vec2 q = d.xz / max(0.08, d.y + 0.10) * vec2(0.55, 1.5); q.x += uTime * 0.004;
            float v = noise(q * 1.7) * 0.55 + noise(q * 3.9 + 4.1) * 0.3 + noise(q * vec2(6.0, 14.0)) * 0.15;
            c = mix(c, c * 0.7 + vec3(0.55, 0.42, 0.42), smoothstep(0.52, 0.82, v) * 0.42 * smoothstep(0.02, 0.12, d.y));
            color = vec4(c, 1.0);
        }`;
    const RAYS_FRAGMENT = `
        in vec2 vP; out vec4 color; uniform vec2 uFrom; uniform float uAspect, uTime, uGloom;
        ${NOISE}
        void main() {
            vec2 p = (vP - uFrom) * vec2(uAspect, 1.0); float r = length(p), a = atan(p.y, p.x);
            float s = noise(vec2(a * 9.0, uTime * 0.05)) * 0.6 + noise(vec2(a * 23.0 + 5.0, uTime * 0.08)) * 0.4;
            float g = smoothstep(0.38, 0.85, s) * exp(-r * 0.85) * smoothstep(0.15, 0.7, r);
            color = vec4(vec3(1.0, 0.74, 0.46) * (g * 0.022 + exp(-r * 6.0) * 0.30) * (1.0 - uGloom * 0.8), 1.0);
        }`;

    /* Chocolate. The mesh carries the way along the river, so that the picture of the flow follows every bend. */
    const RIVER_VERTEX = `
        in vec3 flow; out vec3 vAt, vFlow; out vec4 vClip;
        void main() { vAt = position; vFlow = flow; vClip = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = vClip; }`;
    const RIVER_FRAGMENT = `
        in vec3 vAt, vFlow; in vec4 vClip; out vec4 color;
        uniform sampler2D uMirrorMap; uniform float uTime; uniform vec4 uSplash; uniform vec2 uFoot;
        ${NOISE}${SKY}
        float folds(vec2 p, float t) {
            vec2 w = vec2(noise(p * vec2(0.8, 1.3) + vec2(3.1, t * 0.10)), noise(p * vec2(0.9, 1.2) + vec2(t * 0.08, 8.2))) - 0.5;
            p += w * vec2(1.7, 0.75);
            float a = noise(p * vec2(0.75, 2.6)), b = noise(p * vec2(1.7, 5.4) + 9.0 + w * 2.0);
            return a * 0.72 + b * 0.28;
        }
        float surface(vec2 p) {
            // Two pictures of the flow take turns, so that the slow edges never tear away from the fast middle.
            float mid = 1.0 - vFlow.y * vFlow.y, speed = mix(0.16, 0.62, mid), a = fract(uTime * 0.11), b = fract(a + 0.5);
            float k = abs(a - 0.5) * 2.0;
            return mix(folds(p - vec2((a - 0.5) * speed * 9.0, 0.0), uTime), folds(p + vec2(31.7 - (b - 0.5) * speed * 9.0, 5.3), uTime), k);
        }
        float ring(vec2 p) {
            if (uSplash.w <= 0.0) return 0.0;
            float r = length(p - uSplash.xy), x = r - uSplash.z * 0.9;
            return sin(x * 11.0) * exp(-x * x * 5.0) * uSplash.w * 0.45;
        }
        void main() {
            vec2 p = vec2(vFlow.x, vFlow.y * vFlow.z); float e = 0.018;
            float h = surface(p), hx = surface(p + vec2(e, 0.0)), hy = surface(p + vec2(0.0, e));
            vec2 g = vec2(hx - h, hy - h) / e * 0.155;
            float r0 = ring(vAt.xz), rx = ring(vAt.xz + vec2(e, 0.0)), rz = ring(vAt.xz + vec2(0.0, e));
            vec3 along = normalize(dFdx(vAt) * dFdy(vFlow.y) - dFdy(vAt) * dFdx(vFlow.y)), side = vec3(-along.z, 0.0, along.x);
            vec3 n = normalize(vec3(0.0, 1.0, 0.0) - along * g.x - side * g.y - vec3(rx - r0, 0.0, rz - r0) / e * 0.05);
            vec3 v = normalize(cameraPosition - vAt); float nv = max(dot(n, v), 0.02);
            float fresnel = 0.045 + 0.955 * pow(1.0 - nv, 5.0);
            // Milk and dark chocolate in ribbons.
            float ribbon = smoothstep(0.42, 0.60, h) * (1.0 - smoothstep(0.62, 0.80, h));
            vec3 body = mix(vec3(0.060, 0.017, 0.007), vec3(0.135, 0.043, 0.016), smoothstep(0.25, 0.75, h));
            body = mix(body, vec3(0.30, 0.115, 0.045), ribbon * 0.20);
            float lit = 0.55 + 0.75 * max(dot(n, uSun), 0.0) + 0.35 * n.y;
            vec3 c = body * lit * vec3(1.22, 1.04, 1.0);
            vec2 uv = vClip.xy / vClip.w * vec2(0.5, -0.5) + 0.5;      // the mirror picture stands on its head
            vec3 mirror = textureLod(uMirrorMap, clamp(uv + vec2(n.x, n.z) * vec2(0.085, 0.16), 0.002, 0.998), 0.0).rgb;
            vec3 r = reflect(-v, n);
            // Chocolate mirrors only softly and tints what it shows.
            c += mix(mirror, skyLight(normalize(r + vec3(0.0, 0.05, 0.0)), 1.0), 0.35) * vec3(0.72, 0.46, 0.34) * min(0.40, fresnel * 0.58);
            vec3 half1 = normalize(v + normalize(uSun + vec3(0.0, 0.12, 0.0)));
            c += vec3(1.0, 0.82, 0.60) * (pow(max(dot(n, half1), 0.0), 170.0) * 2.4 + pow(max(dot(n, half1), 0.0), 22.0) * 0.24) * (1.0 - uGloom * 0.7);
            // The bright sky over the hills draws long lines of light along the folds.
            float gleam = max(dot(r, normalize(vec3(-0.30, 0.34, -0.89))), 0.0), shine = max(dot(r, normalize(vec3(0.30, 0.52, -0.80))), 0.0);
            c += (vec3(1.0, 0.80, 0.62) * (pow(gleam, 60.0) * 0.30 + pow(gleam, 420.0) * 1.3) + vec3(1.0, 0.86, 0.78) * pow(shine, 150.0) * 0.42) * (1.0 - uGloom * 0.6);
            // Froth below the fall, thin rim at the banks.
            float edge = abs(vFlow.y), near = smoothstep(1.6, 0.1, length((vAt.xz - uFoot) * vec2(0.85, 1.0)));
            float bubbles = noise(vAt.xz * 9.0 + vec2(0.0, uTime * 0.7)) * 0.6 + noise(vAt.xz * 21.0 - vec2(uTime * 0.5, uTime)) * 0.4;
            c = mix(c, vec3(0.80, 0.49, 0.33), smoothstep(0.62 - near * 0.42, 0.86 - near * 0.36, bubbles) * near * 0.85);
            c *= 1.0 - 0.45 * smoothstep(0.80, 1.02, edge);
            color = vec4(c, 1.0);
        }`;
    const FALL_FRAGMENT = `
        in vec3 vAt, vFlow; in vec4 vClip; out vec4 color; uniform float uTime;
        ${NOISE}${SKY}
        float rope(vec2 p) {
            float x = p.x * 3.1 + noise(vec2(p.x * 2.0, p.y * 0.7 - uTime * 0.55)) * 0.9;
            return noise(vec2(x * 2.2, p.y * 0.9 - uTime * 1.15)) * 0.62 + noise(vec2(x * 5.6, p.y * 1.7 - uTime * 1.7)) * 0.38;
        }
        void main() {
            vec2 p = vec2(vFlow.y, vFlow.x); float e = 0.012, h = rope(p);
            vec2 g = vec2(rope(p + vec2(e, 0.0)) - h, rope(p + vec2(0.0, e)) - h) / e;
            float lean = smoothstep(0.0, 0.5, vFlow.x);
            vec3 base = normalize(vec3(vFlow.y * 0.35, mix(0.95, 0.12, lean), mix(0.35, 1.0, lean)));
            vec3 n = normalize(base - vec3(g.x * 0.34, 0.0, 0.0) - vec3(0.0, -g.y * 0.10, 0.0));
            vec3 v = normalize(cameraPosition - vAt); float nv = max(dot(n, v), 0.02);
            vec3 body = mix(vec3(0.075, 0.021, 0.008), vec3(0.235, 0.077, 0.028), smoothstep(0.26, 0.74, h));
            vec3 c = body * (0.62 + 0.5 * max(dot(n, uSun), 0.0) + 0.45 * max(n.y, 0.0)) * vec3(1.2, 1.04, 1.0);
            vec3 r = reflect(-v, n);
            c += skyLight(r, 1.0) * (0.04 + 0.45 * pow(1.0 - nv, 5.0)) * vec3(0.60, 0.46, 0.38);
            c += vec3(1.0, 0.90, 0.80) * pow(max(dot(n, normalize(v + vec3(-0.35, 0.75, 0.55))), 0.0), 30.0) * vec3(0.62, 0.46, 0.35);
            float foot = smoothstep(0.80, 1.0, vFlow.x + (h - 0.5) * 0.35);
            c = mix(c, vec3(0.60, 0.31, 0.18), foot * 0.50);
            c *= 1.0 - 0.5 * smoothstep(0.78, 1.0, abs(vFlow.y));
            float side = abs(vFlow.y) + (h - 0.5) * 0.16;
            color = vec4(c, (1.0 - smoothstep(0.90, 0.985, vFlow.x + (h - 0.5) * 0.10)) * (1.0 - smoothstep(0.93, 1.0, side)));
            if (color.a < 0.01) discard;
        }`;

    /* A lollipop of pulled sugar: twisted ribbons, clear and cloudy, with bubbles and cracks inside. */
    const DISC_VERTEX = `
        out vec3 vP, vAt, vN; void main() {
            vP = position; vec4 w = modelMatrix * vec4(position, 1.0); vAt = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * w;
        }`;
    const DISC_FRAGMENT = `
        in vec3 vP, vAt, vN; out vec4 color;
        uniform vec4 uTurn; uniform vec3 uDeepC, uPaleC; uniform float uTime, uSwallow, uMirror;
        ${NOISE}${SKY}
        float band(vec2 p) { return sin(atan(p.y, p.x) * uTurn.y + uTurn.z * 6.2832 * pow(length(p), 0.72) + uTurn.x * uTurn.y); }
        vec2 spun(vec2 p, float by) { float a = uTurn.x + by, c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
        // Distance to the walls of a cell pattern: cracks and bubbles in the sugar.
        vec3 cells(vec2 p) {
            vec2 i = floor(p), f = fract(p); float a = 8.0, b = 8.0, id = 0.0;
            for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
                vec2 o = vec2(x, y), q = o + hash2(i + o) - f; float d = dot(q, q);
                if (d < a) { b = a; a = d; id = hash1(i + o + 5.3); } else if (d < b) b = d;
            }
            return vec3(sqrt(a), sqrt(b) - sqrt(a), id);
        }
        void main() {
            if (uMirror > 0.5 && vAt.y < 0.0) discard;
            vec2 p = vP.xy; float r = length(p), e = 0.006;
            vec3 v = normalize(cameraPosition - vAt), side = normalize(vec3(vN.z, 0.0, -vN.x));
            float w = band(p), ridge = smoothstep(0.02, 0.24, r) * (1.0 - smoothstep(0.93, 1.0, r));
            // Every ribbon is a rounded rope of pulled sugar.
            float h = pow(abs(w) + 0.004, 0.55);
            vec2 g = vec2(pow(abs(band(p + vec2(e, 0.0))) + 0.004, 0.55) - h, pow(abs(band(p + vec2(0.0, e))) + 0.004, 0.55) - h) / e;
            g *= min(1.0, 13.0 / max(length(g), 1e-3));
            vec3 n = normalize(vN - (side * g.x + vec3(0.0, 1.0, 0.0) * g.y) * 0.052 * ridge);
            float nv = max(dot(n, v), 0.02), thick = sqrt(max(0.0, 1.0 - r * r * 0.96));
            float k = smoothstep(-0.16, 0.16, w);
            // Two sheets of flaws at different depth move against each other when the view moves.
            vec2 way = vec2(dot(v, side), v.y) * 0.16, q = spun(p, 0.0);
            vec3 a = cells(spun(p - way * 0.5, 0.0) * 6.0), b = cells(spun(p - way * 1.2, 0.0) * 15.0 + 3.7);
            float turn = atan(q.y, q.x) + uTurn.z * 6.2832 * pow(r, 0.72) / uTurn.y;
            float fibre = noise(vec2(turn * 9.0, r * 3.0)) * 0.55 + noise(vec2(turn * 26.0, r * 5.0 + 7.0)) * 0.45;
            float cloud = noise(q * 4.0 + 2.0) * 0.65 + noise(q * 11.0) * 0.35;
            // Light from behind: a little sky, and the sun, which the sugar carries on.
            vec3 into = refract(-v, n, 0.70);
            float forward = pow(max(dot(normalize(into - n * 0.15), uSun), 0.0), 2.0);
            vec2 sunward = normalize(vec2(dot(uSun, side), uSun.y));
            float sunny = smoothstep(-1.15, 1.05, dot(p, sunward) + (cloud - 0.5) * 0.5);
            vec3 behind = skyLight(normalize(into + vec3(0.0, 0.10, 0.0)), 0.0) * 0.40
                + vec3(1.70, 1.10, 0.60) * (0.07 + 0.50 * sunny * sunny + forward * 0.70) * (1.0 - uGloom * 0.7);
            float dense = uSwallow * (0.55 + 0.95 * thick * (0.35 + 1.1 * cloud));
            vec3 deep = pow(uDeepC, vec3(dense)), pale = pow(uPaleC, vec3(0.55 + 0.75 * dense));
            vec3 c = behind * mix(pale * 0.78, deep * 0.92, k) * (0.70 + 0.54 * fibre) * mix(0.42, 1.06, smoothstep(0.05, 0.80, h));
            // Broken crystals inside catch the sun: some glow, most only break the light a little.
            c *= 1.0 + (a.z - 0.5) * 0.24 * smoothstep(0.0, 0.3, a.y) + (b.z - 0.5) * 0.26 * smoothstep(0.0, 0.3, b.y);
            vec3 gold = mix(uPaleC, vec3(1.0, 0.80, 0.42), 0.55) * vec3(1.9, 1.5, 1.1);
            float blaze = 0.5 + 0.5 * sin(uTime * 0.7 + a.z * 90.0);
            c += gold * (smoothstep(0.86, 1.0, a.z) * smoothstep(0.0, 0.55, a.y) * (0.10 + 0.22 * blaze) + smoothstep(0.88, 1.0, b.z) * smoothstep(0.0, 0.5, b.y) * (0.25 + 0.5 * blaze)) * (0.10 + 0.75 * sunny * sunny + forward * 0.5) * (1.0 - uGloom * 0.8);
            c += gold * (smoothstep(0.07, 0.0, a.y) * a.z * 0.16 + smoothstep(0.10, 0.0, b.x) * step(0.55, b.z) * 0.5) * (0.2 + sunny) * (1.0 - uGloom * 0.6);
            // The edge is thin and lights up.
            c += behind * pow(uDeepC, vec3(0.30)) * smoothstep(0.84, 0.985, r) * 0.60;
            // Smooth shell: sky in front of it and long highlights on the ribbons.
            vec3 r1 = reflect(-v, n); float f = 0.045 + 0.955 * pow(1.0 - nv, 5.0), open = smoothstep(0.16, 0.50, h);   // no light reaches into the grooves
            c = mix(c, skyLight(r1, open), f * 0.62 * open);
            vec3 soft = normalize(vec3(-0.35, 0.72, 0.60));
            float line = pow(max(dot(r1, soft), 0.0), 34.0);
            c += open * vec3(1.0, 0.95, 0.92) * (line * 0.40 + pow(max(dot(r1, soft), 0.0), 260.0) * 2.0);
            c = mix(c, vec3(dot(c, vec3(0.3, 0.55, 0.15))) * vec3(0.86, 0.80, 0.98), uGloom * 0.3);
            float rim = 1.0 - smoothstep(0.985, 1.0, r);
            color = vec4(c, rim);
        }`;

    /* Pictures of cotton candy that face the viewer: clouds in the sky and the steam of the train. */
    const PUFF_VERTEX = `
        in vec4 spot, look; out vec2 vUv, vCorner; out vec4 vLook; uniform vec2 uGrid;
        void main() {
            float c = cos(look.x), s = sin(look.x); vec2 q = position.xy * vec2(look.w, 1.0);
            vec4 p = viewMatrix * vec4(spot.xyz, 1.0); p.xy += vec2(c * q.x - s * q.y, s * q.x + c * q.y) * spot.w;
            float cell = floor(look.y + 0.5), column = mod(cell, uGrid.x), row = floor(cell / uGrid.x);
            vUv = (vec2(column, uGrid.y - 1.0 - row) + (position.xy + 0.5) * 0.985 + 0.0075) / uGrid;
            vCorner = position.xy; vLook = look; gl_Position = projectionMatrix * p;
        }`;
    const PUFF_FRAGMENT = `
        in vec2 vUv, vCorner; in vec4 vLook; out vec4 color; uniform sampler2D uSheet; uniform vec3 uLightA, uLightB; uniform float uGloom, uMilk;
        void main() {
            if (uMilk > 0.5) {
                // Froth at the foot of the fall: glossy bubbles of cocoa in a soft mist.
                float r2 = dot(vCorner, vCorner) * 4.0; if (r2 > 1.0) discard;
                vec3 n = vec3(vCorner * 2.0, sqrt(1.0 - r2)); bool mist = vLook.y > 0.5;
                float lit = 0.5 + 0.5 * dot(n, normalize(vec3(-0.5, 0.75, 0.45)));
                vec3 milk = mix(uLightB, uLightA, lit) + vec3(1.0, 0.86, 0.72) * pow(max(dot(n, normalize(vec3(-0.42, 0.62, 0.66))), 0.0), 38.0) * 0.8;
                float veil = 1.0 - r2;
                color = vec4(mist ? uLightA * 0.86 : milk * (0.74 + 0.34 * vLook.x), mist ? veil * veil * vLook.z : smoothstep(1.0, 0.84, r2) * vLook.z);
                color.rgb = mix(color.rgb, vec3(dot(color.rgb, vec3(0.33))) * vec3(0.86, 0.80, 0.98), uGloom * 0.45);
                return;
            }
            vec4 t = texture(uSheet, vUv); float a = t.a * vLook.z;
            if (a < 0.004) discard;
            float c = cos(vLook.x), s = sin(vLook.x); vec2 up = vec2(c * vCorner.x - s * vCorner.y, s * vCorner.x + c * vCorner.y);
            vec3 col = mix(t.rgb * 2.0, vec3(1.0, 0.86, 0.87), 0.30) * mix(uLightB, uLightA, smoothstep(-0.42, 0.42, dot(up, vec2(-0.55, 0.84))));
            col += vec3(1.0, 0.78, 0.66) * (1.0 - smoothstep(0.25, 0.85, t.a)) * 0.16;
            color = vec4(mix(col, vec3(dot(col, vec3(0.33))) * vec3(0.86, 0.80, 0.98), uGloom * 0.45), a);
        }`;

    const RAIN_VERTEX = `
        in vec4 spot, turn; in vec3 tint; out vec3 vN, vTint, vView;
        vec3 spin(vec3 p, vec4 q) { return p + 2.0 * cross(q.xyz, cross(q.xyz, p) + q.w * p); }
        void main() {
            // Sprinkles are rods; a negative size makes a drop of chocolate with a drawn-out tail.
            vec3 q = position; if (spot.w < 0.0) { q.y *= 0.50; q.xz *= mix(1.20, 0.55, smoothstep(-0.15, 0.55, q.y)); }
            vec3 p = spin(q * abs(spot.w), turn) + spot.xyz; vN = spin(normal, turn); vTint = tint; vView = cameraPosition - p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`;
    const RAIN_FRAGMENT = `
        in vec3 vN, vTint, vView; out vec4 color; ${SKY}
        void main() {
            vec3 n = normalize(vN), v = normalize(vView);
            float back = max(dot(n, uSun), 0.0), wrap = 0.5 + 0.5 * n.y;
            vec3 c = vTint * (0.42 + 0.55 * wrap + back * 1.5 + pow(1.0 - max(dot(n, v), 0.0), 3.0) * 0.8);
            c += pow(max(dot(reflect(-v, n), normalize(vec3(-0.35, 0.72, 0.60))), 0.0), 40.0) * 0.8;
            color = vec4(c, 1.0);
        }`;
    /* The crown that rises where something falls into the chocolate. */
    const CROWN_VERTEX = `
        uniform vec4 uSplash; out vec3 vAt, vN; out float vUp;
        vec3 crown(float a, float h) {
            float k = clamp(uSplash.z / 0.62, 0.0, 1.0), wide = 0.20 + 0.44 * pow(k, 0.55);
            float teeth = 0.55 + 0.45 * pow(0.5 + 0.5 * sin(a * 9.0 + sin(a * 2.0 + 1.0) * 1.4), 1.6);
            float up = sin(3.1416 * pow(k, 0.72)) * (0.30 + 0.34 * teeth) * uSplash.w;
            float r = wide + h * h * 0.24 * (0.4 + k);
            return vec3(uSplash.x + cos(a) * r, -0.02 + up * h, uSplash.y + sin(a) * r);
        }
        void main() {
            float a = uv.x * 6.283185; vec3 p = crown(a, uv.y);
            vN = normalize(cross(crown(a, uv.y + 0.02) - p, crown(a + 0.03, uv.y) - p)); vAt = p; vUp = uv.y;
            gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`;
    const CROWN_FRAGMENT = `
        in vec3 vAt, vN; in float vUp; out vec4 color; ${SKY}
        void main() {
            vec3 v = normalize(cameraPosition - vAt), n = normalize(vN); if (dot(n, v) < 0.0) n = -n;
            vec3 m = reflect(-v, n), c = mix(vec3(0.070, 0.020, 0.008), vec3(0.235, 0.078, 0.028), vUp * vUp) * (0.70 + 0.5 * max(n.y, 0.0) + 0.7 * max(dot(n, uSun), 0.0));
            c += skyLight(m, 1.0) * vec3(0.72, 0.46, 0.34) * (0.06 + 0.7 * pow(1.0 - max(dot(n, v), 0.0), 3.0));
            c += vec3(1.0, 0.88, 0.76) * (pow(max(dot(m, normalize(vec3(-0.35, 0.72, 0.60))), 0.0), 40.0) * 0.9 + pow(max(dot(m, normalize(vec3(-0.70, 0.22, 0.68))), 0.0), 22.0) * 0.30);
            color = vec4(c, 1.0);
        }`;
    const DUST_VERTEX = `
        in vec4 seed; out float vGlow; uniform float uTime, uPixels;
        void main() {
            vec3 p = position; float t = uTime * (0.05 + seed.x * 0.05);
            p += vec3(sin(t * 3.1 + seed.y * 40.0) * 0.4, sin(t * 2.3 + seed.z * 40.0) * 0.25 + mod(t + seed.w, 1.0) * 0.6, cos(t * 2.7 + seed.w * 40.0) * 0.4);
            vec4 q = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * q;
            vGlow = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * (0.6 + seed.y) + seed.z * 50.0), 3.0);
            gl_PointSize = clamp((0.010 + seed.x * 0.022) * uPixels / -q.z, 1.5, 34.0);
        }`;
    const DUST_FRAGMENT = `
        in float vGlow; out vec4 color; uniform float uGloom;
        void main() { float r = length(gl_PointCoord - 0.5) * 2.0; color = vec4(vec3(1.0, 0.86, 0.70) * (exp(-r * r * 5.0) - 0.0067) * vGlow * 0.55 * (1.0 - uGloom), 1.0); }`;

    const linear = hex => new THREE.Color(hex);

    function shader(vertexShader, fragmentShader, uniforms, extra) {
        return new THREE.ShaderMaterial(Object.assign({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms, transparent: true, toneMapped: false }, extra));
    }
    const additive = { depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor };

    /* The relief: every corner of the grid pushed back to its measured distance. */
    function relief(book, layer, data) {
        const [w, h] = layer.cells, [x0, y0, x1, y1] = layer.window, span = 2 * book.half;
        const position = new Float32Array(w * h * 3), uv = new Float32Array(w * h * 2), index = [];
        const inverse = (i, j) => data[layer.at + j * w + i];
        for (let j = 0, n = 0; j < h; j++) for (let i = 0; i < w; i++, n++) {
            const s = i / (w - 1), t = j / (h - 1), raw = inverse(i, j), d = raw ? 65535 / raw / 0.5 : 0;
            position[n * 3] = (x0 + (x1 - x0) * s - 0.5) * book.aspect * span * d;
            position[n * 3 + 1] = book.eye + (y0 + (y1 - y0) * t - 0.5) * span * d;
            position[n * 3 + 2] = -d;
            uv[n * 2] = s; uv[n * 2 + 1] = t;
            if (i && j && raw && inverse(i - 1, j) && inverse(i, j - 1) && inverse(i - 1, j - 1)) index.push(n - w - 1, n - w, n, n - w - 1, n, n - 1);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(position, 3));
        g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        g.setIndex(new THREE.BufferAttribute(new Uint32Array(index), 1));
        return g;
    }

    /* Strip along the river. flow = way from the fall, place between the banks, half width. */
    function riverGeometry(book) {
        const rows = book.river.slice().reverse(), first = rows[0], across = 28, position = [], flow = [], index = [];
        rows.unshift([first[0], first[1] + 1.4, first[2] * 1.15]);      // on below the fall
        let way = 0;
        rows.forEach(([x, y, half], i) => {
            const a = rows[Math.max(0, i - 1)], b = rows[Math.min(rows.length - 1, i + 1)];
            let dx = b[0] - a[0], dz = -(b[1] - a[1]); const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
            if (i) way += Math.hypot(x - rows[i - 1][0], y - rows[i - 1][1]);
            for (let k = 0; k <= across; k++) {
                const t = (k / across * 2 - 1) * 1.32;
                position.push(x - dz * t * half, 0, -y + dx * t * half);
                flow.push(way, t, half);
                if (i && k) { const n = i * (across + 1) + k; index.push(n - across - 2, n - across - 1, n, n - across - 2, n, n - 1); }
            }
        });
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
        g.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 3));
        g.setIndex(index);
        return g;
    }
    function fallGeometry(book) {
        const { x, half, curve } = book.fall, across = 40, position = [], flow = [], index = [];
        curve.forEach(([y, z], i) => {
            const s = i / (curve.length - 1);
            for (let k = 0; k <= across; k++) {
                const t = k / across * 2 - 1;
                position.push(x + t * half * (1.04 + 0.1 * s), z, -y + 0.10 * (1 - t * t)); flow.push(s, t, half);
                if (i && k) { const n = i * (across + 1) + k; index.push(n - across - 2, n - across - 1, n, n - across - 2, n, n - 1); }
            }
        });
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
        g.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 3));
        g.setIndex(index);
        return g;
    }

    /* Many pictures of one sheet in one draw. */
    function puffs(sheet, grid, count, shared, order, depthTest, milk) {
        const g = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(1, 1);
        g.index = quad.index; g.setAttribute('position', quad.attributes.position);
        const spot = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage);
        const look = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage);
        g.setAttribute('spot', spot); g.setAttribute('look', look); g.instanceCount = 0;
        const material = shader(PUFF_VERTEX, PUFF_FRAGMENT, { uSheet: { value: sheet }, uGrid: { value: new THREE.Vector2(...grid) },
            uMilk: { value: milk ? 1 : 0 }, uLightA: { value: milk ? new THREE.Color(0.78, 0.44, 0.26) : new THREE.Color(1.12, 1.02, 0.96) }, uLightB: { value: milk ? new THREE.Color(0.30, 0.125, 0.055) : new THREE.Color(0.82, 0.74, 0.92) }, uGloom: shared.uGloom }, { depthTest, depthWrite: false });
        const mesh = new THREE.Mesh(g, material);
        mesh.frustumCulled = false; mesh.renderOrder = order;
        let n = 0;
        return {
            mesh, begin() { n = 0; },
            add(x, y, z, size, turn, cell, alpha, stretch = 1) { if (n < count) { spot.setXYZW(n, x, y, z, size); look.setXYZW(n++, turn, cell, alpha, stretch); } },
            end() { g.instanceCount = n; spot.needsUpdate = look.needsUpdate = true; },
            dispose() { g.dispose(); quad.dispose(); material.dispose(); }
        };
    }

    // x, y at distance 40, size, cell of the sheet, drift
    const FROTH = 96;
    const CLOUDS = [
        [-6.2, 12.4, 6.6, 3, 0.10], [2.4, 11.6, 4.6, 2, 0.14], [9.0, 13.6, 5.6, 1, 0.09], [15.5, 12.4, 6.0, 0, 0.12], [-14.5, 9.8, 5.0, 5, 0.11],
        [5.4, 7.7, 3.4, 4, 0.16], [-3.2, 7.0, 2.8, 0, 0.15], [23.5, 14.0, 7.4, 3, 0.08], [-22.0, 13.0, 7.0, 1, 0.08], [12.5, 6.4, 2.4, 3, 0.15], [-9.6, 6.2, 2.3, 2, 0.14], [30.0, 9.0, 4.6, 4, 0.12]
    ];

    /* files: { book, relief, plates: {name: texture}, cloud, puff } */
    function create(renderer, files) {
        const { book } = files, sun = new THREE.Vector3(book.sun[0], book.sun[2], -book.sun[1]).normalize();
        const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(35, 1, 0.5, 200), mirrorCamera = new THREE.PerspectiveCamera(35, 1, 0.5, 200);
        const trash = [], time = { value: 0 }, mirrorOn = { value: 0 }, shared = { uGloom: { value: 0 } };
        const mirror = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: true });
        mirror.texture.generateMipmaps = false;
        const shadeSize = 1024;
        const shadeTarget = new THREE.WebGLRenderTarget(shadeSize, shadeSize, { depthTexture: new THREE.DepthTexture(shadeSize, shadeSize) });
        const shadeCamera = new THREE.OrthographicCamera(-6.4, 6.4, 5.2, -5.2, 1, 40);
        const lamp = { uSun: { value: sun }, uGloom: shared.uGloom };
        const discs = book.lollies.map((l, i) => {
            const [deep, pale, swallow, arms, wind] = FLAVOUR[l.name];
            return { name: l.name, at: new THREE.Vector3(l.x, l.z, -l.y), r: l.r, yaw: i === 3 ? -0.22 : 0.20, spin: i * 1.7, arms, wind, swallow, deep: linear(deep), pale: linear(pale) };
        });
        const candy = {
            uDisc: { value: discs.map(d => new THREE.Vector4(d.at.x, d.at.y, d.at.z, d.r)) },
            uSpin: { value: discs.map(d => new THREE.Vector4(d.spin, d.arms, d.wind, d.yaw)) },
            uDeep: { value: discs.map(d => d.deep.clone().lerp(new THREE.Color(1, 1, 1), 0.06)) }, uPale: { value: discs.map(d => d.pale) }
        };
        const shade = { uShadeDepth: { value: shadeTarget.depthTexture }, uShadeTint: { value: shadeTarget.texture }, uShadeMatrix: { value: new THREE.Matrix4() }, uShadeOn: { value: 0 } };
        const add = (mesh, order) => { mesh.renderOrder = order; mesh.frustumCulled = false; scene.add(mesh); trash.push(mesh.geometry, mesh.material); return mesh; };

        const triangle = new THREE.BufferGeometry();
        triangle.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
        const inverse = { value: new THREE.Matrix4() };
        add(new THREE.Mesh(triangle, shader(SCREEN_VERTEX, SKY_FRAGMENT, { uTime: time, uInverse: inverse, ...lamp }, { depthTest: false, depthWrite: false })), ORDER.sky);

        const clouds = puffs(files.cloud, [3, 2], CLOUDS.length, shared, ORDER.clouds, false);
        const steam = puffs(files.puff, [2, 2], 150, shared, ORDER.steam, true);
        const froth = puffs(files.puff, [2, 2], FROTH, shared, ORDER.ground + 0.5, false, true);
        scene.add(clouds.mesh, steam.mesh, froth.mesh);

        const data = new Uint16Array(files.relief);
        const blobs = { value: Array.from({ length: 5 }, () => new THREE.Vector4(0, -9, 0, 0)) };
        const plates = book.layers.filter(l => PLATES.includes(l.name)).map(layer => {
            const map = files.plates[layer.name], near = layer.name !== 'hills';
            const plate = add(new THREE.Mesh(relief(book, layer, data), shader(PLATE_VERTEX, PLATE_FRAGMENT, {
                uPlate: { value: map }, uTime: time, uHaze: { value: near ? 1 : 0.92 }, uSugar: { value: near ? 1 : 0 }, uMirror: mirrorOn,
                uSize: { value: new THREE.Vector2(map.image.width, map.image.height) }, uBlob: blobs, ...lamp, ...candy, ...shade
            }, { side: THREE.DoubleSide, depthTest: false, depthWrite: false })), ORDER[layer.name]);
            add(new THREE.Mesh(plate.geometry, shader(PLATE_VERTEX, SOLID_FRAGMENT, { uPlate: { value: map } },
                { side: THREE.DoubleSide, depthFunc: THREE.AlwaysDepth, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 12 })), ORDER[layer.name] + 0.05);
            return plate;
        });

        const splash = { value: new THREE.Vector4(0, 0, 0, 0) };
        const river = add(new THREE.Mesh(riverGeometry(book), shader(RIVER_VERTEX, RIVER_FRAGMENT,
            { uFoot: { value: new THREE.Vector2(book.fall.x, -book.fall.curve[book.fall.curve.length - 1][0]) }, uMirrorMap: { value: mirror.texture }, uTime: time, uSplash: splash, ...lamp }, { side: THREE.DoubleSide, depthFunc: THREE.AlwaysDepth })), ORDER.river);
        const fall = add(new THREE.Mesh(fallGeometry(book), shader(RIVER_VERTEX, FALL_FRAGMENT, { uTime: time, ...lamp }, { side: THREE.DoubleSide, depthFunc: THREE.AlwaysDepth })), ORDER.river + 0.1);

        const lens = new THREE.SphereGeometry(1, 96, 48);
        lens.rotateX(Math.PI / 2);
        {   // Flat candy: full width almost to the rim, rounded edge.
            const p = lens.attributes.position;
            for (let i = 0; i < p.count; i++) p.setZ(i, Math.sign(p.getZ(i)) * Math.pow(Math.abs(p.getZ(i)), 0.62) * 0.17);
            lens.computeVertexNormals();
        }
        const sweets = discs.map((d, i) => {
            const mesh = add(new THREE.Mesh(lens, shader(DISC_VERTEX, DISC_FRAGMENT, { uTurn: { value: new THREE.Vector4(d.spin, d.arms, d.wind, 0) }, uDeepC: { value: d.deep }, uPaleC: { value: d.pale },
                uSwallow: { value: d.swallow }, uTime: time, uMirror: mirrorOn, ...lamp }, { depthFunc: THREE.AlwaysDepth })), ORDER[d.name]);
            mesh.position.copy(d.at); mesh.scale.setScalar(d.r); mesh.rotation.y = d.yaw;
            d.uniform = mesh.material.uniforms.uTurn.value; d.light = candy.uSpin.value[i];
            return mesh;
        });

        // Rain of sprinkles.
        const DROPS = 260, rod = new THREE.CapsuleGeometry(0.34, 1.5, 4, 10), rainGeometry = new THREE.InstancedBufferGeometry();
        rainGeometry.index = rod.index; rainGeometry.setAttribute('position', rod.attributes.position); rainGeometry.setAttribute('normal', rod.attributes.normal);
        const dropSpot = new THREE.InstancedBufferAttribute(new Float32Array(DROPS * 4), 4).setUsage(THREE.DynamicDrawUsage), dropTurn = new THREE.InstancedBufferAttribute(new Float32Array(DROPS * 4), 4).setUsage(THREE.DynamicDrawUsage);
        const dropTint = new THREE.InstancedBufferAttribute(new Float32Array(DROPS * 3), 3).setUsage(THREE.DynamicDrawUsage), brown = new THREE.Color(0.20, 0.070, 0.027);
        rainGeometry.setAttribute('spot', dropSpot); rainGeometry.setAttribute('turn', dropTurn); rainGeometry.setAttribute('tint', dropTint); rainGeometry.instanceCount = 0;
        const drops = Array.from({ length: DROPS }, (_, i) => { return { on: false, tint: linear(CANDY[i % CANDY.length]), own: linear(CANDY[i % CANDY.length]), p: new THREE.Vector3(), v: new THREE.Vector3(), axis: new THREE.Vector3(), angle: 0, rate: 0, floor: 0, size: 0, rest: 0 }; });
        const crown = add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 108, 10), shader(CROWN_VERTEX, CROWN_FRAGMENT, { uSplash: splash, ...lamp }, { side: THREE.DoubleSide })), ORDER.river + 0.2);
        add(new THREE.Mesh(rainGeometry, shader(RAIN_VERTEX, RAIN_FRAGMENT, { ...lamp })), ORDER.rain);
        trash.push(rod);

        // Dust that glitters in the sun.
        const dust = new THREE.BufferGeometry(), motes = 90, at = new Float32Array(motes * 3), seed = new Float32Array(motes * 4).map(() => Math.random()), pixels = { value: 1000 };
        for (let i = 0; i < motes; i++) { const d = 2.4 + Math.random() * 7; at[i * 3] = (Math.random() - 0.62) * d * 1.3; at[i * 3 + 1] = book.eye + (Math.random() - 0.45) * d * 0.62; at[i * 3 + 2] = -d; }
        dust.setAttribute('position', new THREE.BufferAttribute(at, 3)); dust.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
        const from = { value: new THREE.Vector2(-1.2, 1.5) }, aspect = { value: 1.78 };
        const rays = add(new THREE.Mesh(triangle, shader(SCREEN_VERTEX, RAYS_FRAGMENT, { uFrom: from, uAspect: aspect, uTime: time, uGloom: shared.uGloom }, additive)), ORDER.rays);
        const glitter = add(new THREE.Points(dust, shader(DUST_VERTEX, DUST_FRAGMENT, { uTime: time, uPixels: pixels, uGloom: shared.uGloom }, additive)), ORDER.dust);

        const quaternion = new THREE.Quaternion(), euler = new THREE.Euler(), v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
        const view = { focal: 1 / (2 * book.half), shift: 0, x: 0, y: 0 };
        let mirrorBox = null, wide = 1, high = 1;

        /* shift: middle of the window in the picture, measured in picture heights. zoom: 1 shows its full height. */
        function look(offsetX, offsetY) {
            for (const [c, up] of [[camera, 1], [mirrorCamera, -1]]) {
                c.position.set(offsetX, (book.eye + offsetY) * up, 0);
                c.rotation.set(0, 0, 0);
                // The picture turns around a point nine steps away, so that near and far move against each other.
                const n = c.near, f = 1 / (2 * view.focal), h = n * f, k = n / 9;
                const cx = view.shift * n * 2 * book.half - offsetX * k, cy = -offsetY * k * up;
                c.projectionMatrix.makePerspective(cx - h * wide / high, cx + h * wide / high, cy + h, cy - h, n, c.far);
                c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
                c.updateMatrixWorld();
            }
        }
        function resize(w, h, layout, share) {
            wide = w; high = h; view.shift = layout.shift; view.focal = layout.zoom / (2 * book.half);
            aspect.value = w / h; pixels.value = h * view.focal * 2;
            mirror.setSize(Math.max(2, Math.round(w * share)), Math.max(2, Math.round(h * share)));
            look(0, 0);
            // Part of the window that the river can take.
            let x0 = 1, x1 = -1, y1 = -1;
            const p = river.geometry.attributes.position;
            for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); if (v.z > -2) continue; v.project(camera); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y1 = Math.max(y1, v.y); }
            x0 = Math.max(-1, x0 - 0.12); x1 = Math.min(1, x1 + 0.12); y1 = Math.min(1, y1 + 0.2);
            mirrorBox = x1 > x0 ? [(x0 + 1) / 2, (1 - y1) / 2, (x1 - x0) / 2, (1 + y1) / 2] : null;
            v.copy(sun).multiplyScalar(60).add(camera.position).project(camera);
            from.value.set(Math.max(-1.5, Math.min(1.5, v.x)), Math.max(-1.6, Math.min(1.7, v.y)));
        }
        /* Place of a point in the picture, in window heights from the centre. */
        function project(point) { v.copy(point).project(camera); return { x: v.x * wide / high / 2, y: v.y / 2 }; }

        /* Height of the painted land at a place, for things that stand on it. */
        function heightAt(name, x, z) {
            const mesh = plates.find((m, i) => book.layers[i].name === name), layer = book.layers.find(l => l.name === name), [w, h] = layer.cells, p = mesh.geometry.attributes.position;
            let best = null, far = 1e9;
            for (let i = 0; i < w * h; i++) { if (!p.getZ(i)) continue; const d = (p.getX(i) - x) ** 2 + (p.getZ(i) - z) ** 2; if (d < far) { far = d; best = p.getY(i); } }
            return best;
        }

        function pour(power) {
            const limit = Math.round(DROPS * power);
            let given = 0;
            for (const d of drops) {
                if (d.on || given >= limit) continue;
                given++;
                const away = 3.0 + Math.pow(Math.random(), 0.8) * 10, span = away * book.half * Math.min(2.4, wide / high) * 1.1;
                Object.assign(d, { on: true, tint: d.own, angle: Math.random() * 6.28, rate: (Math.random() - 0.5) * 12, size: 0.020 + Math.random() * 0.012, rest: 0 });
                d.p.set(view.shift * away * 2 * book.half + (Math.random() * 2 - 1) * span, book.eye + away * book.half * (1.1 + Math.random() * 1.7), -away);
                d.v.set((Math.random() - 0.5) * 0.5, -0.6 - Math.random() * 0.8, 0);
                d.axis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
                d.floor = 0.18 + away * 0.012 + Math.random() * 0.12;
            }
        }

        /* Chocolate that flies up where something falls in. */
        function spray(x, z, power) {
            let left = Math.round(64 * power);
            for (const d of drops) {
                if (d.on || !left) continue;
                left--;
                const a = Math.random() * 6.28, out = 0.25 + Math.random() * 0.95;
                Object.assign(d, { on: true, tint: brown, angle: a, rate: 0, size: 0.022 + Math.pow(Math.random(), 2.2) * 0.075, rest: 0, floor: -0.12 });
                d.p.set(x + Math.cos(a) * 0.18, 0.05, z + Math.sin(a) * 0.18); d.v.set(Math.cos(a) * out, 1.5 + Math.random() * 2.1 * power, Math.sin(a) * out);
                d.axis.set(Math.cos(a), 0.4, Math.sin(a)).normalize();
            }
            splash.value.set(x, z, 0, power);
        }

        function update(dt, now, state) {
            time.value = now % 3600; shared.uGloom.value = state.gloom;
            discs.forEach((d, i) => {
                d.spin += dt * (i % 2 ? -1 : 1) * (0.055 + 0.02 * i) * (1 + state.lively * 5);
                d.uniform.x = d.light.x = d.spin;
                sweets[i].rotation.z = Math.sin(now * 0.6 + i * 1.9) * 0.012;
            });
            clouds.begin();
            CLOUDS.forEach(([x, y, size, cell, drift], i) => {
                const range = 34, at = ((x + now * drift * 0.55 + range) % (2 * range) + 2 * range) % (2 * range) - range;
                clouds.add(at, y + Math.sin(now * 0.05 + i) * 0.25, -40, size * 1.25, Math.sin(now * 0.03 + i * 2) * 0.03, cell, 0.96 * Math.min(1, (range - Math.abs(at)) / 3));
            });
            clouds.end();
            froth.begin();
            const { x: fallX, half: fallHalf, curve } = book.fall, foot = curve[curve.length - 1][0];
            for (let i = 0; i < FROTH; i++) {
                const mist = i < 12, seed = (i * 0.618034) % 1, other = (i * 0.754878) % 1, across = seed * 2 - 1;
                const k = (now * (mist ? 0.22 + other * 0.12 : 0.34 + other * 0.5) + i * 0.37) % 1, swell = Math.sin(Math.min(1, k * 1.25) * Math.PI);
                if (mist) froth.add(fallX + across * fallHalf * 1.25, 0.05 + k * 0.16, -foot + 0.30, 0.62 + k * 0.5, 0, 1, swell * 0.34, 1.5);
                else froth.add(fallX + across * fallHalf * 1.18, 0.012 + swell * 0.035 * (1 - other), -foot + 0.06 + other * other * 0.55 + k * 0.10, (0.055 + (i * 0.4142) % 1 * 0.115) * (0.35 + 0.65 * Math.min(1, k * 5)), (i * 0.5698) % 1, 0, k > 0.94 ? (1 - k) / 0.06 : Math.min(1, k * 9), 1);
            }
            froth.end();
            let n = 0;
            for (const d of drops) {
                if (!d.on) continue;
                if (d.rest <= 0) {
                    d.v.y = Math.max(-3.6, d.v.y - dt * 4.6); d.p.addScaledVector(d.v, dt); d.angle += d.rate * dt;
                    if (d.p.y < d.floor && d.v.y < 0) {
                        if (d.tint === brown) { d.on = false; continue; }
                        d.p.y = d.floor; if (d.v.y < -1.2) { d.v.y *= -0.32; d.v.x *= 0.6; } else d.rest = 1e-6; }
                } else if ((d.rest += dt) > 1.6) { d.on = false; continue; }
                if (d.tint === brown) quaternion.setFromUnitVectors(up, v.copy(d.v).normalize().negate());
                else quaternion.setFromAxisAngle(d.axis, d.angle);
                dropSpot.setXYZW(n, d.p.x, d.p.y, d.p.z, (d.tint === brown ? -d.size : d.size) * (d.rest > 0.9 ? Math.max(0, 1 - (d.rest - 0.9) / 0.7) : 1)); dropTurn.setXYZW(n, quaternion.x, quaternion.y, quaternion.z, quaternion.w);
                dropTint.setXYZ(n, d.tint.r, d.tint.g, d.tint.b); n++;
            }
            rainGeometry.instanceCount = n; dropSpot.needsUpdate = dropTurn.needsUpdate = dropTint.needsUpdate = true;
            crown.visible = splash.value.w > 0 && splash.value.z < 0.62;
            if (splash.value.w > 0) { splash.value.z += dt; splash.value.w = Math.max(0, splash.value.w - dt * 0.28); }
        }

        /* Shadow of the folk in the light of the sun, coloured by the jelly it passes. */
        function shadow(folk, paint) {
            v.set(0.6, 0.6, -8.8);
            shadeCamera.position.copy(v).addScaledVector(sun, 20); shadeCamera.up.set(0, 1, 0); shadeCamera.lookAt(v); shadeCamera.updateMatrixWorld();
            shade.uShadeMatrix.value.multiplyMatrices(shadeCamera.projectionMatrix, shadeCamera.matrixWorldInverse);
            shade.uShadeOn.value = 1;
            const old = renderer.getRenderTarget();
            paint(true);
            renderer.setRenderTarget(shadeTarget); renderer.setClearColor(0xffffff, 1); renderer.clear(true, true, false);
            renderer.render(folk, shadeCamera);
            paint(false);
            renderer.setRenderTarget(old);
        }

        function draw(target) {
            // First the valley upside down, for the chocolate.
            if (mirrorBox) {
                river.visible = fall.visible = rays.visible = glitter.visible = false; mirrorOn.value = 1;
                const [x, y, w, h] = mirrorBox;
                mirror.scissorTest = true; mirror.scissor.set(Math.floor(x * mirror.width), Math.floor(y * mirror.height), Math.ceil(w * mirror.width), Math.ceil(h * mirror.height));
                inverse.value.multiplyMatrices(mirrorCamera.matrixWorld, mirrorCamera.projectionMatrixInverse);
                renderer.setRenderTarget(mirror); renderer.clear(true, true, false);
                renderer.render(scene, mirrorCamera);
                mirrorOn.value = 0; river.visible = fall.visible = rays.visible = glitter.visible = true;
            }
            inverse.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
            renderer.setRenderTarget(target); renderer.clear(true, true, false);
            renderer.render(scene, camera);
        }

        /* What shiny things see around them: the sky above, sugar below. */
        function environment() {
            const place = new THREE.Scene(), ball = new THREE.SphereGeometry(10, 48, 24), filter = new THREE.PMREMGenerator(renderer);
            const material = shader('out vec3 vWay; void main() { vWay = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
                `in vec3 vWay; out vec4 color; ${SKY} void main() { vec3 d = normalize(vWay); color = vec4(mix(vec3(0.92, 0.66, 0.70), skyLight(d, 0.12), smoothstep(-0.12, 0.05, d.y)), 1.0); }`,
                { ...lamp }, { side: THREE.BackSide, transparent: false, depthWrite: false });
            place.add(new THREE.Mesh(ball, material));
            const result = filter.fromScene(place, 0, 0.1, 100);
            filter.dispose(); ball.dispose(); material.dispose();
            return result;
        }

        /* All programs before the first picture; the shadow picture needs its own ones. */
        async function compile(target, folk) {
            scene.fog = new THREE.FogExp2(new THREE.Color(1.0, 0.82, 0.80), 0.0085);
            rainGeometry.instanceCount = clouds.mesh.geometry.instanceCount = froth.mesh.geometry.instanceCount = steam.mesh.geometry.instanceCount = 1;
            const jobs = [];
            renderer.setRenderTarget(target); jobs.push(renderer.compileAsync(scene, camera));
            renderer.setRenderTarget(mirror); jobs.push(renderer.compileAsync(scene, mirrorCamera));
            folk.cast(true); renderer.setRenderTarget(shadeTarget); jobs.push(renderer.compileAsync(folk.root, shadeCamera, scene)); folk.cast(false);
            renderer.setRenderTarget(null);
            await Promise.all(jobs);
        }

        return {
            environment, compile, scene, camera, sun, ORDER, steam, lamp, time, mirrorOn, book, discs, look, resize, project, heightAt, pour, update, shadow, draw,
            spray, blobs: blobs.value,
            raining: () => drops.reduce((n, d) => n + d.on, 0),
            dispose() { new Set(trash).forEach(one => one.dispose()); clouds.dispose(); steam.dispose(); froth.dispose(); mirror.dispose(); shadeTarget.depthTexture.dispose(); shadeTarget.dispose(); }
        };
    }

    window.AuraLollipopWorld = { create, PLATES, SKY, NOISE };
})();
