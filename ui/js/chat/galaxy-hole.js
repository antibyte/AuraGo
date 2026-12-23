/* The black hole of the Galaxy theme: bent light, gas disk and sky in one full-screen pass.
   The light paths of a non-rotating hole depend only on the angle between a ray and the hole, so they are
   integrated once on the CPU into a table. A pixel then needs a few table reads instead of a ray march.
   Unit of length: Schwarzschild radius. The disk lies in the plane y = 0. */
(() => {
    'use strict';

    const DISTANCE = 24;            // camera to hole
    const ORBIT_W = 1024;           // samples along the path
    const ORBIT_H = 768;            // viewing angles
    const PHI_MAX = 3.2 * Math.PI;  // rays that go round the hole once more still find their way out
    const DISK_IN = 2.35, DISK_OUT = 17;
    // Half angle of the shadow as a resting observer sees it.
    const PSI_C = Math.asin(1.5 * Math.sqrt(3) * Math.sqrt(1 - 1 / DISTANCE) / DISTANCE);

    /* u = 1/r along the path (r), its slope (g) and per row the angle at which the ray has left (b, 99 = swallowed). */
    function orbitTable() {
        const data = new Float32Array(ORBIT_W * ORBIT_H * 2);
        const exit = new Float32Array(ORBIT_H);
        const h = PHI_MAX / (ORBIT_W - 1);
        for (let row = 0; row < ORBIT_H; row++) {
            const s = (row + 0.5) / ORBIT_H * 2 - 1, a = Math.abs(s) ** 3;
            const psi = Math.min(Math.PI - 1e-4, Math.max(1e-4, s < 0 ? PSI_C * (1 - a) : PSI_C + (Math.PI - PSI_C) * a));
            let u = 1 / DISTANCE, w = u * Math.sqrt(1 - 1 / DISTANCE) / Math.tan(psi), left = 99, done = false;
            for (let i = 0; i < ORBIT_W; i++) {
                const o = (row * ORBIT_W + i) * 2;
                data[o] = u; data[o + 1] = w;
                if (done) continue;
                if (w > 0 && u + h * w > 1.4) { u = 1.4; w = 0; done = true; continue; }
                const before = u;
                const l1 = 1.5 * u * u - u, k2 = w + h / 2 * l1, u2 = u + h / 2 * w;
                const l2 = 1.5 * u2 * u2 - u2, k3 = w + h / 2 * l2, u3 = u + h / 2 * k2;
                const l3 = 1.5 * u3 * u3 - u3, k4 = w + h * l3, u4 = u + h * k3;
                const l4 = 1.5 * u4 * u4 - u4;
                u += h / 6 * (w + 2 * k2 + 2 * k3 + k4);
                w += h / 6 * (l1 + 2 * l2 + 2 * l3 + l4);
                if (before > 0 && u <= 0 && left === 99) left = (i + before / (before - u)) * h;
                if (u > 1.4) { u = 1.4; w = 0; done = true; }
                if (u < -0.4) { u = -0.4; w = 0; done = true; }
            }
            exit[row] = left;
        }
        return { data, exit };
    }

    const COMMON = `
        precision highp float;
        precision highp int;
        const float PI = 3.14159265358979;
        float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float hash3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
    `;

    /* Gas of the disk, baked once: angle runs along x (periodic), log radius along y. */
    const GAS = COMMON + `
        in vec2 vUv; out vec4 color;
        float lattice(vec2 p, float period, float seed) {
            vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
            float x0 = mod(i.x, period), x1 = mod(i.x + 1.0, period);
            return mix(mix(hash(vec2(x0, i.y + seed)), hash(vec2(x1, i.y + seed)), f.x),
                       mix(hash(vec2(x0, i.y + 1.0 + seed)), hash(vec2(x1, i.y + 1.0 + seed)), f.x), f.y);
        }
        float fbm(vec2 uv, vec2 freq, float seed, float gain) {
            float sum = 0.0, amp = 1.0, total = 0.0;
            for (int i = 0; i < 6; i++) {
                sum += amp * lattice(uv * freq, freq.x, seed); total += amp;
                freq = vec2(freq.x * 2.0, freq.y * 1.9); amp *= gain; seed += 71.0;
            }
            return sum / total;
        }
        float ridge(vec2 uv, vec2 freq, float seed) {
            float sum = 0.0, amp = 1.0, total = 0.0, carry = 1.0;
            for (int i = 0; i < 6; i++) {
                float n = 1.0 - abs(lattice(uv * freq, freq.x, seed) * 2.0 - 1.0); n *= n;
                sum += amp * n * carry; total += amp; carry = clamp(n * 1.6, 0.0, 1.0);
                freq = vec2(freq.x * 2.0, freq.y * 1.85); amp *= 0.62; seed += 53.0;
            }
            return sum / total;
        }
        void main() {
            vec2 warp = vec2(fbm(vUv, vec2(5.0, 6.0), 11.0, 0.5), fbm(vUv, vec2(7.0, 5.0), 37.0, 0.5)) - 0.5;
            vec2 p = vUv + warp * vec2(0.10, 0.085);
            float threads = ridge(p, vec2(4.0, 26.0), 3.0);
            float body = fbm(p, vec2(3.0, 9.0), 19.0, 0.58);
            float fine = fbm(p + warp.yx * 0.03, vec2(9.0, 78.0), 91.0, 0.72);
            float clumps = fbm(vUv + warp * 0.2, vec2(4.0, 4.0), 143.0, 0.5);
            color = vec4(threads, body, fine, clumps);
        }
    `;

    /* Faint dust and light of the surrounding galaxy on a sphere, baked once as an equirectangular HDR picture. */
    const DUST = COMMON + `
        in vec2 vUv; out vec4 color;
        float noise(vec3 p) {
            vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
                       mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
        }
        float fbm(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 17.1; a *= 0.52; } return s; }
        uniform vec3 uBand;
        void main() {
            float phi = (vUv.x * 2.0 - 1.0) * PI, th = vUv.y * PI;
            vec3 d = vec3(sin(th) * cos(phi), cos(th), sin(th) * sin(phi));
            vec3 q = vec3(fbm(d * 2.1 + 3.0), fbm(d * 2.1 + 31.0), fbm(d * 2.1 + 67.0)) - 0.5;
            float b = dot(d, uBand) + q.x * 0.34;
            float band = exp(-b * b * 9.0);
            float gas = fbm(d * 3.2 + q * 1.9 + 9.0);
            float dark = smoothstep(0.42, 0.66, fbm(d * 5.5 + q * 2.6 + 41.0)) * exp(-b * b * 26.0);
            float veil = pow(smoothstep(0.30, 0.78, gas), 1.7);
            vec3 cold = mix(vec3(0.010, 0.022, 0.055), vec3(0.020, 0.075, 0.115), smoothstep(-0.2, 0.25, q.y));
            vec3 warm = vec3(0.120, 0.066, 0.040);
            vec3 c = cold * veil * (0.35 + 1.5 * band);
            c += warm * band * band * pow(gas, 1.5) * 1.35;
            c += vec3(0.10, 0.016, 0.030) * pow(smoothstep(0.52, 0.85, fbm(d * 6.3 + q * 3.1 + 77.0)), 2.0) * band * 1.6;
            c *= 1.0 - 0.86 * dark;
            color = vec4(c * 0.12 + vec3(0.0005, 0.0008, 0.0018), 1.0);
        }
    `;

    const VERTEX = 'out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';

    const HOLE = COMMON + `
        in vec2 vUv; out vec4 color;
        uniform sampler2D uOrbit, uExit, uGas, uDust, uGalaxy, uClouds;
        uniform vec2 uResolution, uShift, uGalaxySize, uCloudSize;
        uniform vec3 uEye, uRight, uUp, uForward, uGalaxyC, uGalaxyU, uGalaxyV, uCloudC, uCloudU, uCloudV;
        uniform float uFocal, uTime, uFlow, uHeat, uEmber, uJet, uStars, uSky;
        uniform vec4 uSpot[4];      // radius, angle, brightness, age in seconds
        uniform vec3 uRing;         // radius, width, brightness of a glowing ring that runs outwards
        const float D = ${DISTANCE.toFixed(1)}, PSI_C = ${PSI_C.toFixed(8)}, PHI_MAX = ${PHI_MAX.toFixed(7)};
        const float R_IN = ${DISK_IN.toFixed(3)}, R_OUT = ${DISK_OUT.toFixed(3)};
        const vec2 ORBIT = vec2(${ORBIT_W}.0, ${ORBIT_H}.0);

        float rowOf(float psi) {
            float x = psi - PSI_C;
            return 0.5 + 0.5 * (x < 0.0 ? -pow(-x / PSI_C, 1.0 / 3.0) : pow(x / (PI - PSI_C), 1.0 / 3.0));
        }
        // Read by hand: float textures cannot be filtered everywhere and half floats are too coarse for this angle.
        float exitAngle(float row) {
            float y = clamp(row * ORBIT.y - 0.5, 0.0, ORBIT.y - 1.001); int i = int(y);
            float a = texelFetch(uExit, ivec2(i, 0), 0).r, b = texelFetch(uExit, ivec2(i + 1, 0), 0).r;
            return a > 90.0 ? (b > 90.0 ? 99.0 : b) : b > 90.0 ? a : mix(a, b, y - float(i));
        }

        vec3 starTint(float h) { return h < 0.16 ? vec3(1.0, 0.56, 0.32) : h < 0.42 ? vec3(1.0, 0.84, 0.66) : h < 0.74 ? vec3(0.94, 0.96, 1.0) : vec3(0.58, 0.74, 1.0); }
        // Stars stay points however far the light is bent; only their number and brightness change.
        vec3 stars(vec3 d) {
            vec3 a = abs(d); vec2 uv; float face;
            if (a.x > a.y && a.x > a.z) { uv = d.yz / d.x; face = d.x > 0.0 ? 1.0 : 2.0; }
            else if (a.y > a.z) { uv = d.xz / d.y; face = d.y > 0.0 ? 3.0 : 4.0; }
            else { uv = d.xy / d.z; face = d.z > 0.0 ? 5.0 : 6.0; }
            // Differences of the direction are continuous where the cube face changes.
            vec3 dx = dFdx(d), dy = dFdy(d); vec2 jx, jy;
            if (face < 2.5) { jx = (dx.yz - uv * dx.x) / d.x; jy = (dy.yz - uv * dy.x) / d.x; }
            else if (face < 4.5) { jx = (dx.xz - uv * dx.y) / d.y; jy = (dy.xz - uv * dy.y) / d.y; }
            else { jx = (dx.xy - uv * dx.z) / d.z; jy = (dy.xy - uv * dy.z) / d.z; }
            vec3 sum = vec3(0.0); float scale = 15.0;
            for (int k = 0; k < 4; k++) {
                vec2 g = uv * scale, cell = floor(g), f = fract(g) - 0.5;
                vec2 ax = jx * scale, ay = jy * scale;
                float det = ax.x * ay.y - ax.y * ay.x, size = max(length(ax), length(ay));
                float visible = 1.0 - smoothstep(0.10, 0.26, size);
                float seed = face * 37.0 + float(k) * 113.0;
                float pick = hash(cell + seed);
                if (pick > 0.58 && visible > 0.0) {
                    vec2 off = f - (vec2(hash(cell + seed + 7.7), hash(cell + seed + 15.3)) - 0.5) * 0.62;
                    vec2 px = vec2(off.x * ay.y - off.y * ay.x, off.y * ax.x - off.x * ax.y) / (abs(det) + 1e-12);
                    float mag = pow(hash(cell + seed + 23.1), 26.0);
                    float radius = 0.58 + 0.55 * sqrt(mag);
                    float r2 = dot(px, px);
                    float glow = exp(-r2 / (radius * radius)) * (0.045 + 0.20 * pow(hash(cell + seed + 41.7), 5.0) + 5.0 * mag);
                    float gain = clamp(uStars / (abs(det) * 9.0e4 / (scale * scale) + 1e-6), 0.25, 2.4);
                    sum += starTint(hash(cell + seed + 31.9)) * glow * gain * visible;
                }
                scale *= 2.05;
            }
            return sum;
        }
        // A picture fixed to a place of the sky, faded out towards its border.
        vec3 plate(sampler2D map, vec3 d, vec3 c, vec3 u, vec3 v, vec2 size, vec2 soft) {
            float front = dot(d, c);
            vec2 g = vec2(dot(d, u), dot(d, v)) / max(front, 0.05) / size;
            vec2 edge = smoothstep(vec2(0.5), vec2(0.5) - soft, abs(g));
            vec3 t = textureGrad(map, g + 0.5, dFdx(g), dFdy(g)).rgb;
            return t * t * (edge.x * edge.y * smoothstep(0.1, 0.4, front));
        }
        vec3 sky(vec3 d, float open) {
            float foot = max(length(dFdx(d)), length(dFdy(d)));
            float lod = log2(max(foot * 1024.0 / (2.0 * PI), 1.0));
            vec2 e = vec2(atan(d.z, d.x) / (2.0 * PI) + 0.5, acos(clamp(d.y, -1.0, 1.0)) / PI);
            vec3 c = textureLod(uDust, e, lod).rgb;
            c += plate(uClouds, d, uCloudC, uCloudU, uCloudV, uCloudSize, vec2(0.22)) * vec3(6.0, 6.6, 7.6);
            vec3 gal = plate(uGalaxy, d, uGalaxyC, uGalaxyU, uGalaxyV, uGalaxySize, vec2(0.08));
            c += gal * vec3(1.02, 0.98, 1.0) * 1.1;
            return (c * open + stars(d) * open * open * open * (1.0 - 0.7 * smoothstep(0.01, 0.12, gal.g))) * uSky;
        }

        // Colour of glowing gas, t = 1 at the hottest place of the calm disk.
        vec3 glow(float t) {
            vec3 c = mix(vec3(0.50, 0.050, 0.006), vec3(1.0, 0.190, 0.028), smoothstep(0.16, 0.44, t));
            c = mix(c, vec3(1.0, 0.400, 0.110), smoothstep(0.40, 0.72, t));
            c = mix(c, vec3(1.0, 0.740, 0.470), smoothstep(0.68, 1.05, t));
            return mix(c, vec3(0.86, 0.93, 1.10), smoothstep(1.05, 1.75, t));
        }

        vec3 E1, E2; float gRow;
        // One crossing of the disk plane at path angle f. lift shifts it to a layer above or below the plane.
        void crossing(float f, float amp, float lift, float weight, inout vec3 light, inout float through) {
            vec2 q0 = texture(uOrbit, vec2(f / PHI_MAX * (1.0 - 1.0 / ORBIT.x) + 0.5 / ORBIT.x, gRow)).rg;
            f += clamp(lift * max(q0.x, 0.0) / amp, -0.25, 0.25);
            vec2 q = texture(uOrbit, vec2(f / PHI_MAX * (1.0 - 1.0 / ORBIT.x) + 0.5 / ORBIT.x, gRow)).rg;
            float r = 1.0 / max(q.x, 0.02);
            vec3 er = cos(f) * E1 + sin(f) * E2, ef = -sin(f) * E1 + cos(f) * E2, p = er * r;
            float r2 = max(dot(p.xz, p.xz), 0.01), rr = sqrt(r2);
            vec3 px = dFdx(p), py = dFdy(p);
            float v = log(rr / R_IN) / log(R_OUT / R_IN), kv = 1.0 / log(R_OUT / R_IN) / r2, ka = 1.0 / (2.0 * PI) / r2;
            vec2 gx = vec2((p.x * px.z - p.z * px.x) * ka, dot(p.xz, px.xz) * kv);
            vec2 gy = vec2((p.x * py.z - p.z * py.x) * ka, dot(p.xz, py.xz) * kv);
            // Where one pixel covers a whole stretch of the disk the picture would only flicker.
            float spread = max(length(px), length(py)), calm = (1.0 - smoothstep(1.5, 6.0, spread)) / (1.0 + 0.2 * spread);
            float inner = smoothstep(2.55, 3.35, rr), outer = 1.0 - smoothstep(8.5, 16.5, rr);
            float on = step(0.02, q.x) * step(f, PHI_MAX) * step(q.x, 0.9) * step(q0.x, 0.9) * inner * outer;
            if (on <= 0.0) return;

            float ang = atan(p.z, p.x) / (2.0 * PI), omega = 0.72 * pow(rr, -1.5) / (2.0 * PI) * 3.0;
            // Gas near the hole laps the gas outside. Two copies that take turns keep the threads from winding up.
            const float SPAN = 24.0;
            float a1 = fract(uFlow / SPAN), a2 = fract(uFlow / SPAN + 0.5), mixing = abs(a1 * 2.0 - 1.0);
            float turn = uFlow * 0.72 * 0.0385 / (2.0 * PI) * 3.0;
            vec2 u1 = vec2(ang - turn - (omega - 0.0131) * (a1 - 0.5) * SPAN + lift * 0.7, v);
            vec2 u2 = vec2(ang - turn - (omega - 0.0131) * (a2 - 0.5) * SPAN + 0.37 + lift * 0.7, v);
            vec4 n = mix(textureGrad(uGas, u1, gx, gy), textureGrad(uGas, u2, gx, gy), mixing);
            // Blending two pictures lowers the contrast half way through; give it back.
            float even = 1.0 + 0.35 * (1.0 - abs(mixing * 2.0 - 1.0));
            n = clamp((n - 0.42) * even + 0.42, 0.0, 1.0);

            float threads = smoothstep(0.12, 0.66, n.r), body = smoothstep(0.26, 0.74, n.g), fine = smoothstep(0.30, 0.72, n.b);
            float gas = (0.16 + 0.84 * body) * (0.30 + 0.95 * threads) * (0.62 + 0.55 * fine) * (0.62 + 0.76 * n.a);
            // The rim frays into single threads.
            float fray = smoothstep(0.0, 0.55, outer * 1.35 - (1.0 - gas) * 0.75);

            // Orbital speed and gravity shift colour and brightness: the side that comes towards us is brighter.
            vec3 flow = normalize(cross(vec3(0.0, 1.0, 0.0), vec3(p.x, 0.0, p.z)));
            vec3 ray = normalize(-q.y / max(q.x * q.x, 1e-4) * er + r * ef);
            float beta = sqrt(0.5 / max(rr - 1.0, 0.6));
            float shift = sqrt(1.0 - beta * beta) / (1.0 + beta * dot(flow, ray)) * sqrt(1.0 - 1.0 / max(rr, 1.2));
            float boost = pow(shift / 0.80, 2.3);

            float temp = pow(3.1 / rr, 0.62) * mix(1.0, shift / 0.80, 0.55) * (0.72 + 0.36 * gas) * (1.0 + 0.30 * uHeat);
            float power = pow(3.1 / rr, 2.7) * 7.0 * gas * (0.35 + 1.05 * threads) * boost * (1.0 + 1.25 * uHeat);
            // Falling probes and hot clumps: a bright head that draws a trail behind it.
            for (int i = 0; i < 4; i++) {
                if (uSpot[i].z <= 0.0) continue;
                float da = atan(p.z, p.x) - uSpot[i].y; da -= 2.0 * PI * floor(da / (2.0 * PI) + 0.5);
                float dr = rr - uSpot[i].x, behind = -da;                    // the gas turns towards larger angles
                behind = behind < 0.0 ? behind + 2.0 * PI : behind;
                float len = min(0.4 + uSpot[i].w * 0.55, 4.6);
                float trail = exp(-behind / len * 2.6) * exp(-pow((dr - behind * 0.10) / (0.20 + 0.05 * behind), 2.0));
                float head = exp(-(dr * dr + da * da * rr * rr) / 0.16);
                power += uSpot[i].z * (head * 26.0 + trail * 5.5 * (0.5 + fine)) * boost;
                temp += uSpot[i].z * (head * 1.1 + trail * 0.45);
            }
            float ring = exp(-pow((rr - uRing.x) / uRing.y, 2.0)) * uRing.z;
            power += ring * (0.4 + 1.6 * gas) * boost; temp += ring * 0.35;

            vec3 c = glow(temp) * power;
            c = mix(c, vec3(1.0, 0.045, 0.012) * power * 0.30, uEmber);
            float slant = max(abs(ray.y), 0.05);
            float depth = weight * inner * fray * (0.10 + 1.30 * gas) * mix(1.5, 0.7, smoothstep(3.0, 11.0, rr)) / slant * 0.30;
            float cover = (1.0 - exp(-depth)) * calm;
            light += through * c * cover * inner;
            through *= 1.0 - cover * 0.94;
        }

        // Thin beams of gas along the axis, only while the agent works.
        vec3 jets(vec3 d, float through) {
            vec3 o = uEye * D; float b = d.y, det = 1.0 - b * b;
            float s = (b * o.y - dot(o, d)) / max(det, 1e-4), h = o.y + s * b;      // closest points of ray and axis
            float dist = length(o + s * d - vec3(0.0, h, 0.0)), away = abs(h);
            float width = 0.07 + away * 0.030;
            float knots = 0.55 + 0.45 * sin(away * 1.15 - uFlow * 2.6 + sin(away * 0.43 - uFlow * 0.9) * 1.7);
            float beam = exp(-pow(dist / width, 2.0)) * 0.75 + exp(-pow(dist / (width * 3.4), 2.0)) * 0.13;
            beam *= smoothstep(1.2, 3.4, away) * exp(-away * 0.13) * (0.20 + 0.95 * knots);
            return vec3(0.34, 0.62, 1.15) * beam * uJet * (h > 0.0 ? 1.0 : through);
        }

        void main() {
            vec2 uv = (gl_FragCoord.xy - 0.5 * uResolution) / uResolution.y - uShift;
            vec3 d = normalize(uRight * uv.x + uUp * uv.y + uForward * uFocal);
            E1 = uEye;
            vec3 side = d - E1 * dot(d, E1);
            float sine = length(side); E2 = side / max(sine, 1e-6);
            float psi = atan(sine, -dot(d, E1));
            gRow = rowOf(psi);
            // Angle along the path at which it meets the disk plane for the first time.
            float amp = max(length(vec2(E1.y, E2.y)), 0.03), first = atan(-E1.y, E2.y);
            if (first < 0.0) first += PI;
            vec3 light = vec3(0.0); float through = 1.0;
            // Three layers give the first, large view of the disk its thickness.
            float up = E1.y > 0.0 ? 1.0 : -1.0;
            crossing(first, amp, 0.10 * up, 0.55, light, through);
            crossing(first, amp, 0.0, 0.9, light, through);
            crossing(first, amp, -0.10 * up, 0.55, light, through);
            crossing(first + PI, amp, 0.0, 1.5, light, through);

            // All further images of the disk crowd into one fine line round the shadow, drawn at least a pixel wide.
            float fine = max(fwidth(psi), 1e-6) * 0.75, wide = max(fine, 0.00034);
            float line = exp(-pow((psi - PSI_C - 0.00045) / wide, 2.0)) * 0.00034 / wide;
            light += through * mix(vec3(1.0, 0.62, 0.32), vec3(1.0, 0.05, 0.015), uEmber) * line * (1.5 + 1.3 * uHeat);

            float left = exitAngle(gRow);
            vec3 away = cos(left) * E1 + sin(left) * E2;
            vec3 back = sky(away, through);
            float open = smoothstep(-0.5, 0.75, (psi - PSI_C) / max(fwidth(psi), 1e-6));
            float blur = max(length(dFdx(away)), length(dFdy(away)));
            if (left < 90.0) light += back * open * (1.0 - smoothstep(0.15, 0.7, blur));
            light += jets(d, through);
            color = vec4(max(light, vec3(0.0)), 1.0);
        }
    `;

    async function create(renderer, options) {
        const mobile = !!options.mobile;
        const triangle = new THREE.BufferGeometry();
        triangle.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
        const mesh = new THREE.Mesh(triangle), scene = new THREE.Scene(), camera = new THREE.Camera();
        mesh.frustumCulled = false; scene.add(mesh);
        const material = (fragmentShader, uniforms) => new THREE.ShaderMaterial({
            glslVersion: THREE.GLSL3, vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false
        });
        const pass = (mat, target, face) => {
            mesh.material = mat;
            renderer.setRenderTarget(target, face || 0);
            renderer.render(scene, camera);
        };

        const table = orbitTable();
        const halves = new Uint16Array(table.data.length);
        for (let i = 0; i < halves.length; i++) halves[i] = THREE.DataUtils.toHalfFloat(table.data[i]);
        const orbit = new THREE.DataTexture(halves, ORBIT_W, ORBIT_H, THREE.RGFormat, THREE.HalfFloatType);
        orbit.minFilter = orbit.magFilter = THREE.LinearFilter; orbit.needsUpdate = true;
        const exit = new THREE.DataTexture(table.exit, ORBIT_H, 1, THREE.RedFormat, THREE.FloatType);
        exit.needsUpdate = true;

        // The band of dust runs from the lower left behind the hole to the upper right.
        const band = new THREE.Vector3(0.36, 0.86, -0.36).normalize();
        const baked = (width, height, type, mat, wrap) => {
            const target = new THREE.WebGLRenderTarget(width, height, {
                type, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
                wrapS: THREE.RepeatWrapping, wrapT: wrap || THREE.ClampToEdgeWrapping, anisotropy: mobile ? 4 : 8
            });
            pass(mat, target); mat.dispose();
            return target;
        };
        const uniforms = {
            uOrbit: { value: orbit }, uExit: { value: exit }, uGas: { value: null }, uDust: { value: null },
            uGalaxy: { value: options.galaxy }, uGalaxySize: { value: new THREE.Vector2(1, 1) },
            uGalaxyC: { value: new THREE.Vector3() }, uGalaxyU: { value: new THREE.Vector3() }, uGalaxyV: { value: new THREE.Vector3() },
            uClouds: { value: options.clouds }, uCloudSize: { value: new THREE.Vector2(1, 1) },
            uCloudC: { value: new THREE.Vector3() }, uCloudU: { value: new THREE.Vector3() }, uCloudV: { value: new THREE.Vector3() },
            uResolution: { value: new THREE.Vector2(1, 1) }, uShift: { value: new THREE.Vector2() },
            uEye: { value: new THREE.Vector3(1, 0, 0) }, uRight: { value: new THREE.Vector3() }, uUp: { value: new THREE.Vector3() }, uForward: { value: new THREE.Vector3() },
            uFocal: { value: 1.5 }, uTime: { value: 0 }, uFlow: { value: 0 }, uHeat: { value: 0 }, uEmber: { value: 0 }, uJet: { value: 0 },
            uStars: { value: 1 }, uSky: { value: 1 },
            uSpot: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(5, 0, 0, 0)) }, uRing: { value: new THREE.Vector3(3, 1, 0) }
        };
        const hole = material(HOLE, uniforms), gasMaterial = material(GAS, {}), dustMaterial = material(DUST, { uBand: { value: band } });
        // The driver compiles side by side in the background; the page stays responsive meanwhile.
        await Promise.all([hole, gasMaterial, dustMaterial].map(mat => {
            const probe = new THREE.Scene(), body = new THREE.Mesh(triangle, mat);
            body.frustumCulled = false; probe.add(body);
            return renderer.compileAsync(probe, camera);
        }));
        const gas = baked(mobile ? 1024 : 2048, 1024, THREE.UnsignedByteType, gasMaterial);
        const dust = baked(1024, 512, THREE.HalfFloatType, dustMaterial);
        uniforms.uGas.value = gas.texture; uniforms.uDust.value = dust.texture;

        const forward = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
        /* Camera on a sphere round the hole. Angles in radians. */
        function look(azimuth, height, roll) {
            uniforms.uEye.value.set(Math.cos(height) * Math.cos(azimuth), Math.sin(height), Math.cos(height) * Math.sin(azimuth));
            forward.copy(uniforms.uEye.value).negate();
            right.crossVectors(forward, Y).normalize(); up.crossVectors(right, forward);
            const c = Math.cos(roll), s = Math.sin(roll);
            uniforms.uForward.value.copy(forward);
            uniforms.uRight.value.copy(right).multiplyScalar(c).addScaledVector(up, s);
            uniforms.uUp.value.copy(up).multiplyScalar(c).addScaledVector(right, -s);
        }
        /* Fixes a picture to a place of the sky, given as seen from the present view: centre in window heights from the hole,
           width in window heights at the present focal length. name is Galaxy or Cloud. */
        function place(name, x, y, width, turn) {
            const u = uniforms, map = (name === 'Galaxy' ? u.uGalaxy : u.uClouds).value.image, c = u['u' + name + 'C'].value;
            c.copy(u.uForward.value).multiplyScalar(u.uFocal.value).addScaledVector(u.uRight.value, x).addScaledVector(u.uUp.value, y).normalize();
            const a = u.uRight.value.clone().multiplyScalar(Math.cos(turn)).addScaledVector(u.uUp.value, Math.sin(turn));
            u['u' + name + 'U'].value.copy(a).addScaledVector(c, -a.dot(c)).normalize();
            u['u' + name + 'V'].value.crossVectors(u['u' + name + 'U'].value, c);
            if (u['u' + name + 'V'].value.dot(u.uUp.value) < 0) u['u' + name + 'V'].value.negate();
            const w = width / u.uFocal.value;
            u['u' + name + 'Size'].value.set(w, w * map.height / map.width);
        }
        /* Where a point of space appears: the ray that is bent onto it. Picture position in window heights from the centre. */
        const point = new THREE.Vector3(), side = new THREE.Vector3();
        function project(x, y, z, out) {
            const u = uniforms, eye = u.uEye.value;
            point.set(x, y, z);
            const want = 1 / point.length();
            point.multiplyScalar(want);
            const cos = point.dot(eye), column = Math.min(ORBIT_W - 1, Math.round(Math.acos(Math.max(-1, Math.min(1, cos))) / PHI_MAX * (ORBIT_W - 1)));
            let row = ORBIT_H - 1;
            while (row > 0 && table.data[(row * ORBIT_W + column) * 2] < want) row--;
            const s = (row + 0.5) / ORBIT_H * 2 - 1, a = Math.abs(s) ** 3, psi = s < 0 ? PSI_C * (1 - a) : PSI_C + (Math.PI - PSI_C) * a;
            side.copy(point).addScaledVector(eye, -cos).normalize().multiplyScalar(Math.sin(psi)).addScaledVector(eye, -Math.cos(psi));
            const depth = Math.max(0.05, side.dot(u.uForward.value));
            return out.set(side.dot(u.uRight.value) / depth * u.uFocal.value + u.uShift.value.x, side.dot(u.uUp.value) / depth * u.uFocal.value + u.uShift.value.y);
        }
        /* The scene as a cube picture, for reflections on the ship. */
        function environment(size) {
            const cube = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: false });
            const keep = ['uRight', 'uUp', 'uForward', 'uShift', 'uResolution'].map(n => [n, uniforms[n].value.clone()]), focal = uniforms.uFocal.value, starsBefore = uniforms.uStars.value;
            const faces = [[0, 0, -1, 0, -1, 0, 1, 0, 0], [0, 0, 1, 0, -1, 0, -1, 0, 0], [1, 0, 0, 0, 0, 1, 0, 1, 0], [1, 0, 0, 0, 0, -1, 0, -1, 0], [1, 0, 0, 0, -1, 0, 0, 0, 1], [-1, 0, 0, 0, -1, 0, 0, 0, -1]];
            uniforms.uShift.value.set(0, 0); uniforms.uResolution.value.set(size, size); uniforms.uFocal.value = 0.5; uniforms.uStars.value = 0.2;
            faces.forEach((f, i) => {
                uniforms.uRight.value.set(f[0], f[1], f[2]); uniforms.uUp.value.set(f[3], f[4], f[5]); uniforms.uForward.value.set(f[6], f[7], f[8]);
                pass(hole, cube, i);
            });
            keep.forEach(([n, v]) => uniforms[n].value.copy(v)); uniforms.uFocal.value = focal; uniforms.uStars.value = starsBefore;
            return cube;
        }

        return {
            uniforms, look, place, project, environment, material: hole, triangle, pass, makeMaterial: material,
            render(target) { pass(hole, target); },
            dispose() { orbit.dispose(); exit.dispose(); gas.dispose(); dust.dispose(); hole.dispose(); triangle.dispose(); }
        };
    }

    window.AuraGalaxyHole = { create, orbitTable, DISTANCE, PSI_C };
})();
