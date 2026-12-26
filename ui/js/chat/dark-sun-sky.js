/* Sky of the Dark Sun chat theme: the eclipsed sun with its corona, colours of the hour, clouds, stars and aurora.
   Everything that mirrors or carries light asks the same functions. Axes: +Y up, the view goes along -Z. */
(() => {
    'use strict';

    /* The day under a sun that never comes out. Colours are linear light.
       at: hour. high: height of the sun in the picture. zenith, middle, glow: sky from top to horizon. rim: colour of the corona.
       key: light that falls on the rock, low: how flat it comes in. air: light of the whole sky. stars, aurora: 0 to 1. */
    const DAY = [
        { at: 0, high: 0.770, zenith: [0.0030, 0.0050, 0.0160], middle: [0.0065, 0.0130, 0.0360], glow: [0.030, 0.050, 0.095], rim: [0.74, 0.88, 1.22], key: [0.42, 0.56, 0.95], low: 0.10, air: [0.085, 0.13, 0.30], stars: 1, aurora: 1 },
        { at: 4, high: 0.720, zenith: [0.0032, 0.0050, 0.0165], middle: [0.0080, 0.0130, 0.0380], glow: [0.055, 0.052, 0.090], rim: [0.80, 0.88, 1.16], key: [0.46, 0.55, 0.88], low: 0.25, air: [0.090, 0.12, 0.29], stars: 1, aurora: 0.7 },
        { at: 6, high: 0.625, zenith: [0.0075, 0.0085, 0.0300], middle: [0.038, 0.026, 0.060], glow: [0.62, 0.20, 0.085], rim: [1.10, 0.76, 0.54], key: [1.05, 0.56, 0.30], low: 0.95, air: [0.16, 0.13, 0.27], stars: 0.55, aurora: 0.1 },
        { at: 8.5, high: 0.690, zenith: [0.0120, 0.0140, 0.0430], middle: [0.062, 0.042, 0.080], glow: [0.78, 0.32, 0.130], rim: [1.12, 0.88, 0.68], key: [1.12, 0.76, 0.50], low: 0.60, air: [0.20, 0.18, 0.33], stars: 0.30, aurora: 0 },
        { at: 12.5, high: 0.790, zenith: [0.0150, 0.0180, 0.0520], middle: [0.060, 0.050, 0.100], glow: [0.70, 0.36, 0.180], rim: [1.10, 0.98, 0.84], key: [1.15, 0.98, 0.78], low: 0.10, air: [0.23, 0.23, 0.42], stars: 0.24, aurora: 0 },
        { at: 16.5, high: 0.725, zenith: [0.0130, 0.0140, 0.0460], middle: [0.066, 0.040, 0.088], glow: [0.84, 0.31, 0.110], rim: [1.14, 0.88, 0.66], key: [1.14, 0.78, 0.50], low: 0.45, air: [0.21, 0.18, 0.35], stars: 0.28, aurora: 0 },
        { at: 19, high: 0.630, zenith: [0.0085, 0.0075, 0.0300], middle: [0.062, 0.022, 0.050], glow: [0.95, 0.170, 0.045], rim: [1.20, 0.64, 0.42], key: [1.18, 0.46, 0.22], low: 1.0, air: [0.19, 0.12, 0.25], stars: 0.45, aurora: 0 },
        { at: 21, high: 0.665, zenith: [0.0042, 0.0050, 0.0190], middle: [0.018, 0.014, 0.040], glow: [0.24, 0.070, 0.070], rim: [0.98, 0.80, 0.86], key: [0.72, 0.52, 0.62], low: 0.6, air: [0.11, 0.11, 0.26], stars: 0.85, aurora: 0.4 }
    ];
    const KEYS = Object.keys(DAY[0]).filter(key => key !== 'at');

    function hour(at) {
        at = ((at % 24) + 24) % 24;
        let i = DAY.length - 1;
        while (i && DAY[i].at > at) i--;
        const a = DAY[i], b = DAY[(i + 1) % DAY.length], span = ((b.at - a.at) + 24) % 24 || 24, s = (at - a.at) / span, k = s * s * (3 - 2 * s), out = { at };
        for (const key of KEYS) out[key] = Array.isArray(a[key]) ? a[key].map((v, n) => v + (b[key][n] - v) * k) : a[key] + (b[key] - a[key]) * k;
        return out;
    }

    const NOISE = `
        float hash1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        vec2 hash2(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
        float noise(vec2 p) {
            vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
            return mix(mix(hash1(i), hash1(i + vec2(1, 0)), f.x), mix(hash1(i + vec2(0, 1)), hash1(i + vec2(1, 1)), f.x), f.y);
        }`;

    /* uSun: direction, w = angular radius. uSunX, uSunY: axes of its disc. uAlarm: eruption, uBurst: age of the eruption, uFlash: diamond ring. */
    const SKY = `
        uniform vec4 uSun; uniform vec3 uSunX, uSunY, uZenith, uMiddle, uGlow, uRim;
        uniform float uSkyTime, uAlarm, uBurst, uFlash, uStars, uAurora, uPulse;
        uniform sampler2D uCorona, uLines, uClouds;
        // Colour of the open sky without the sun.
        vec3 dome(vec3 d) {
            float h = max(d.y, 0.0);
            vec3 c = mix(uMiddle, uZenith, smoothstep(0.02, 0.42, h));
            float side = 0.72 + 0.28 * dot(normalize(vec2(d.x, d.z) + 1e-5), normalize(uSun.xz));
            // Around the shadow of the moon evening glows on every side.
            c += uGlow * (exp(-h * 17.0) * 0.50 + exp(-h * 60.0) * 0.55) * side;
            float s = max(dot(d, uSun.xyz), 0.0);
            c += uRim * (pow(s, 14.0) * 0.016 + pow(s, 90.0) * 0.030);
            vec3 red = vec3(dot(c, vec3(0.3, 0.5, 0.2))) * vec3(2.1, 0.36, 0.16) + vec3(0.040, 0.004, 0.002) * (1.0 + 3.0 * exp(-h * 7.0));
            c = mix(c, red, uAlarm * 0.62);
            return c * (1.0 + uFlash * 0.55) + uRim * uFlash * (0.020 + 0.09 * pow(s, 6.0));
        }
        // What the sun adds to rough and shiny things: a wide soft light, no picture.
        vec3 sunLight(vec3 d, float power) {
            float s = max(dot(d, uSun.xyz), 0.0);
            return mix(uRim, vec3(1.3, 0.30, 0.14), uAlarm * 0.7) * pow(s, power) * (1.0 + uFlash * 5.0);
        }
        vec4 polar(sampler2D map, float a, float l) {      // seam-free: the slope of the angle comes from its smooth twin
            vec2 uv = vec2(a / 6.2831853, 1.0 - l), other = vec2(fract(uv.x), uv.y);
            vec2 gx = dFdx(uv), gy = dFdy(uv), hx = dFdx(other), hy = dFdy(other);
            if (abs(hx.x) + abs(hy.x) < abs(gx.x) + abs(gy.x)) { gx = hx; gy = hy; }
            return textureGrad(map, uv, gx, gy);
        }
        vec3 sunFace(vec3 d, float fine) {
            float front = dot(d, uSun.xyz);
            vec2 p = vec2(dot(d, uSunX), dot(d, uSunY)) / max(front, 0.05) / uSun.w;
            float r = length(p), a = atan(p.y, p.x), l = log(max(r, 1.0)) / 1.7917595;
            vec4 map = polar(uCorona, a, l), feet = polar(uLines, a, l);
            if (front < 0.2) return vec3(0.0);
            float edge = max(fwidth(r), 1e-4), out1 = smoothstep(-edge, edge, r - 1.0);
            float strand = (map.r - 0.5) / 0.17, dense = map.g * 1.45;
            // Plasma climbs along the lines of force: the pattern moves with the way from the foot of the line.
            float way = feet.b * 7.0; vec2 foot = feet.rg * 2.0 - 1.0;
            float climb = noise(foot * 9.0 + vec2(way * 1.1 - uSkyTime * 0.105, way * 0.5)) * 0.62 + noise(foot * 23.0 + vec2(way * 2.4 - uSkyTime * 0.19, 7.0)) * 0.38;
            float breath = 1.0 + 0.05 * sin(uSkyTime * 0.31) + 0.22 * uPulse;
            float reach = 1.0 + 0.10 * uPulse + 0.22 * uAlarm;
            float q = 1.0 + (r - 1.0) / reach;
            float fall = 3.6 * exp(-(q - 1.0) * 6.2) + 0.80 * pow(q, -2.7) + 0.135 * pow(q, -1.25);
            float light = fall * pow(max(dense, 0.02), 1.55) * exp(strand * mix(0.10, 0.25, smoothstep(1.05, 2.1, r)) * smoothstep(5.0, 2.4, r) * fine) * mix(0.62, 1.42, climb) * mix(1.0, 0.10, smoothstep(1.7, 5.2, r)) * smoothstep(6.0, 4.2, r) * breath;
            vec3 warm = mix(uRim * vec3(1.05, 0.92, 0.80), uRim, smoothstep(1.0, 2.4, r));
            vec3 c = mix(warm, vec3(1.45, 0.34, 0.16), uAlarm * smoothstep(1.0, 2.0, r) * 0.75) * light * (1.0 + uAlarm * 0.7);
            // Prominences and the thin pink skin of the sun.
            float flicker = 0.75 + 0.5 * noise(vec2(a * 14.0, l * 60.0 - uSkyTime * 0.22));
            c += vec3(3.6, 0.36, 0.52) * pow(max(map.b - 0.045, 0.0), 1.15) * smoothstep(1.8, 1.35, r) * flicker * (1.0 + uAlarm * 1.6);
            // Eruption: an arch of plasma that swells and tears off.
            if (uBurst < 1.0) {
                float grow = uBurst * uBurst * 0.4 + uBurst * 0.75, at = 2.55; vec2 dir = vec2(cos(at), sin(at));
                vec2 s = vec2(dot(p, dir) - 1.0 - grow * 1.15, dot(p, vec2(-dir.y, dir.x))) / (0.10 + grow * 1.05);
                // Strands of plasma side by side, each bent a little differently, held by both feet until they tear.
                vec2 w = vec2(noise(p * 2.3 + uBurst * 1.6), noise(p.yx * 2.3 - uBurst * 1.3 + 4.0)) - 0.5; s += w * (0.10 + 0.34 * uBurst);
                float ring = length(s * vec2(0.80, 1.0)), turn = atan(s.y, s.x), wide = 0.10 + 0.20 * uBurst, u = (ring - 0.90) / wide, legs = smoothstep(0.0, 0.10, dot(p, dir) - 0.99);
                float thread = noise(vec2(turn * 1.6 + 7.0, u * 5.5 + noise(vec2(turn * 3.0, uBurst * 4.0)) * 2.2)) * 0.6 + noise(vec2(turn * 3.4 - uBurst * 3.0, u * 13.0)) * 0.4;
                float knots = 0.45 + 1.1 * noise(vec2(turn * 5.0 - uBurst * 7.0, u * 1.4)), arch = exp(-u * u) * smoothstep(0.30, 0.78, thread) * knots, veil = exp(-u * u * 0.30) * 0.16;
                float core = exp(-pow(ring / 0.55, 2.0)) * smoothstep(0.35, 0.8, noise(vec2(s.y * 6.0, s.x * 2.2 - uBurst * 6.0))) * (1.0 - uBurst);
                c += (vec3(5.2, 1.15, 0.34) * arch + vec3(2.2, 0.30, 0.16) * veil + vec3(3.4, 0.42, 0.24) * core * 0.7) * legs * smoothstep(1.0, 0.50, uBurst) * smoothstep(0.0, 0.05, uBurst);
            }
            // The moon: nearly black, only the light of the earth shows its seas.
            float seas = noise(p * 2.1 + 3.0) * 0.6 + noise(p * 5.3) * 0.3 + noise(p * 13.0) * 0.1, round1 = sqrt(max(0.0, 1.0 - r * r));
            vec3 moon = (uRim * 0.006 + uZenith * 0.35) * (0.45 + 0.75 * seas) * (0.55 + 0.45 * round1);
            c = mix(moon, c, out1);
            // Diamond ring: the first ray through a valley of the moon.
            if (uFlash > 0.001) {
                vec2 g = p - vec2(0.738, 0.690); float m = length(g);
                float star = pow(max(0.0, 1.0 - abs(g.x + g.y) * 0.55), 60.0) + pow(max(0.0, 1.0 - abs(g.x - g.y) * 0.55), 60.0);
                float bead = exp(-m * m * 110.0) * 120.0 + exp(-m * 7.5) * 11.0 + star * exp(-m * 2.3) * 2.4 + exp(-m * 1.7) * 0.60;
                float rim = exp(-abs(r - 1.0) * 26.0) * pow(max(0.0, dot(p / max(r, 1e-4), normalize(vec2(0.738, 0.690)))), 9.0) * 14.0;
                c += (vec3(1.0, 0.95, 0.88) * bead + uRim * rim) * uFlash;
            }
            return c;
        }`;

    /* Only the sky itself needs these: clouds, stars, aurora, comet. */
    const HEAVEN = `
        uniform vec4 uComet;       // place in the picture of the sky, age, strength
        vec3 stars(vec3 d, float pixel) {
            vec3 sum = vec3(0.0); vec2 p = vec2(atan(d.x, -d.z), d.y);
            for (int i = 0; i < 3; i++) {
                float n = i == 0 ? 15.0 : i == 1 ? 34.0 : 78.0; vec2 q = p * n, id = floor(q), f = fract(q) - 0.5, h = hash2(id + float(i) * 17.0);
                float pick = hash1(id + float(i) * 31.7); if (pick < 0.42) continue;
                vec2 g = f - (h - 0.5) * 0.8; float size = max(pixel * n * 0.85, 0.010), bright = pow(fract(pick * 57.0), 5.0) * (i == 0 ? 1.7 : i == 1 ? 0.85 : 0.42) + (i == 2 ? 0.05 : 0.03);
                float blink = 0.72 + 0.28 * sin(uSkyTime * (0.8 + h.x * 2.2) + h.y * 60.0);
                vec3 tint = mix(vec3(0.72, 0.84, 1.25), vec3(1.25, 0.88, 0.62), fract(pick * 91.0));
                sum += tint * bright * blink * exp(-dot(g, g) / (size * size));
            }
            // A band of far suns.
            float band = dot(d, normalize(vec3(0.62, 0.55, 0.56))), dust = noise(p * 7.0) * 0.6 + noise(p * 19.0) * 0.4;
            sum += vec3(0.60, 0.66, 1.0) * exp(-band * band * 26.0) * (0.25 + dust * dust * 1.3) * 0.020;
            return sum;
        }
        vec3 aurora(vec3 d) {
            vec3 sum = vec3(0.0); float h = d.y; if (h < 0.02) return sum;
            for (int i = 0; i < 3; i++) {
                float f = float(i), x = d.x / max(-d.z, 0.2), t = uSkyTime * (0.020 + f * 0.007);
                // The curtain hangs on a slowly waving line; its folds are vertical rays.
                float line = 0.115 + f * 0.075 + 0.055 * sin(x * (2.1 + f) + t * 6.0 + f * 2.0) + 0.035 * noise(vec2(x * 3.0 + t * 5.0, f * 9.0));
                float up = h - line; if (up < -0.02) continue;
                float bend = x + 0.10 * noise(vec2(x * 2.2 - t * 3.0, f * 4.0)) + up * 0.12;
                float rays = noise(vec2(bend * 34.0 + t * 9.0, f * 5.0 + t * 2.0)) * 0.6 + noise(vec2(bend * 90.0 - t * 14.0, f * 3.0)) * 0.4;
                float veil = smoothstep(-0.012, 0.012, up) * exp(-up * (9.0 + f * 2.0)) * (0.30 + 1.35 * rays * rays) * smoothstep(0.25, 0.7, noise(vec2(x * 1.3 - t * 2.0, f * 8.0 + t)));
                sum += mix(vec3(0.10, 0.95, 0.50), vec3(0.48, 0.20, 0.98), smoothstep(0.02, 0.20, up)) * veil * (1.0 - f * 0.22);
            }
            return sum * 0.115;
        }
        vec3 heaven(vec3 d, float fine, float pixel) {
            vec3 c = dome(d), face = sunFace(d, fine);
            float near = length(vec2(dot(d, uSunX), dot(d, uSunY))) / uSun.w * step(0.0, dot(d, uSun.xyz)) + 99.0 * step(dot(d, uSun.xyz), 0.0);
            float open = smoothstep(1.0, 1.03, near), h = max(d.y, 0.0);
            c *= mix(0.12, 1.0, open);
            c += stars(d, pixel) * uStars * open * smoothstep(0.0, 0.16, h) * (1.0 - uAlarm * 0.6) * smoothstep(1.2, 3.5, near);
            if (uAurora > 0.01) c += aurora(d) * uAurora * open * (1.0 - uAlarm);
            c += face;
            // Clouds near the horizon: dark against the glow, lit from below.
            float x = d.x / max(-d.z, 0.15); vec2 uv = vec2(x * 0.42 + uSkyTime * 0.00035, h * 2.4);
            vec4 veil = texture(uClouds, uv), low = texture(uClouds, vec2(uv.x + uSkyTime * 0.0002, uv.y - 0.012));
            float body = veil.r * 0.75 * smoothstep(0.46, 0.10, h) * smoothstep(-0.004, 0.02, h) + veil.g * 0.95 * smoothstep(0.24, 0.05, h) * smoothstep(0.0, 0.03, h);
            body = clamp(body, 0.0, 1.0);
            float below = clamp((veil.r + veil.g - low.r - low.g) * 3.2 + 0.32, 0.0, 1.0);
            vec3 cloud = mix(uMiddle * 0.55 + uZenith * 0.5, uGlow * 0.62 + uMiddle * 0.4, below * smoothstep(0.34, 0.0, h)) + sunLight(d, 60.0) * 0.10 * (0.3 + below);
            cloud = mix(cloud, vec3(dot(cloud, vec3(0.4))) * vec3(2.2, 0.35, 0.14), uAlarm * 0.65);
            c = mix(c, cloud, body * 0.72 * mix(0.07, 1.0, smoothstep(1.0, 4.5, near)));
            if (uComet.w > 0.0) {
                vec2 q = vec2(d.x / max(-d.z, 0.1), d.y / max(-d.z, 0.1)) - uComet.xy, way = normalize(vec2(-0.83, -0.36));
                float along = -dot(q, way), off = abs(dot(q, vec2(-way.y, way.x)));
                float tail = step(0.0, along) * exp(-along * 7.0) * exp(-off * off / (0.0000045 + along * along * 0.0016)), head = exp(-dot(q, q) * 52000.0) * 6.0;
                c += (vec3(0.55, 0.78, 1.15) * tail * 0.65 + vec3(1.0, 0.95, 0.88) * head) * uComet.w;
            }
            return c;
        }`;

    window.AuraDarkSunSky = { hour, NOISE, SKY, HEAVEN };
})();
