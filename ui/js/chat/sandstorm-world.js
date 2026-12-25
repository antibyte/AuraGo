/* Painter of the Sandstorm chat theme: flat painted layers, coloured anew for every hour of the day.
   Knows light, sky, storm wall, dunes, blowing sand and sprites. What happens in the picture: sandstorm-scene.js. */
(function () {
    'use strict';

    const LAYERS = ['far', 'mid', 'near', 'track', 'front'];
    const FLOATS = 11, MOST = 9000;

    const rgb = hex => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255);
    const mix = (a, b, t) => Array.isArray(a) ? a.map((v, i) => mix(v, b[i], t)) : a + (b - a) * t;

    /* ── Light: one row per hour, everything in between is mixed ─────────────── */
    // sky: zenith, middle, horizon · cloud: underside, lit side · sand: shadow, middle, light, crest · haze · figures in light and in shadow · sun
    const DAY = [
        [0.0, '#0d1338 #243067 #5b4a86', '#1c2350 #55609c', '#17173a #2d2f60 #57568f #a9a0cc', '#454a80', '#9ea8e2 #43477f', '#eef0ff', 1, 1, 0.42],
        [4.7, '#10163f #30326e #75507f', '#22244f #655f96', '#1a183b #35305f #655889 #b6a3c4', '#554c7e', '#a5a6dc #4a487e', '#eef0ff', 0.9, 1, 0.42],
        [6.1, '#34386f #a35d7c #ffa673', '#7d4a74 #ffbf95', '#432247 #94505f #e99069 #ffd8a6', '#dd9584', '#ffc7a3 #7b5b84', '#ffd9a0', 0.12, 0.7, 0.20],
        [8.6, '#3b84ae #92c2c4 #ffe4b8', '#c9ab9d #fff1da', '#834832 #cb8353 #f0b97c #ffeabf', '#efcfa6', '#fff3da #a08f92', '#fff3cc', 0, 0, 0.16],
        [13.0, '#2f7fae #85bcc5 #f9e4ba', '#cdb9a4 #fffaf0', '#94532f #d69254 #f4c886 #fff2cf', '#f2dab2', '#fffaf0 #aea096', '#fffbe6', 0, 0, 0.18],
        [16.8, '#4f7e9b #cfa67d #ffd28c', '#bb8166 #ffe6b8', '#79381f #cb6d36 #f1a558 #ffdc98', '#efbf86', '#ffeccb #9a7c74', '#ffedb0', 0, 0, 0.10],
        [19.0, '#7f3f61 #dc6640 #ffb554', '#ad4a55 #ffb768', '#611f26 #b0451f #ea802c #ffc15e', '#e68e60', '#ffdcb4 #875062', '#ffe28a', 0, 0.45, 0.02],
        [20.3, '#33235c #90416f #f07a55', '#61336a #dd7c6c', '#321a40 #6d3050 #b45a5a #f0a07a', '#a05c74', '#e0a4a0 #5f4676', '#ffb27a', 0.35, 1, 0.18],
        [21.6, '#12183f #353270 #7a4f84', '#27285a #6c639c', '#1b1a3f #373263 #665a90 #b9a7cb', '#565087', '#aaa9de #4c4a82', '#eef0ff', 0.9, 1, 0.40],
        [24.0, '#0d1338 #243067 #5b4a86', '#1c2350 #55609c', '#17173a #2d2f60 #57568f #a9a0cc', '#454a80', '#9ea8e2 #43477f', '#eef0ff', 1, 1, 0.42]
    ].map(([hour, sky, cloud, sand, haze, figure, sun, stars, lamps, blend]) => ({
        hour, sky: sky.split(' ').map(rgb), cloud: cloud.split(' ').map(rgb), sand: sand.split(' ').map(rgb), haze: rgb(haze), figure: figure.split(' ').map(rgb), sun: rgb(sun), stars, lamps, blend
    }));

    function lightAt(hour) {
        const next = Math.max(1, DAY.findIndex(row => row.hour >= hour)), a = DAY[next - 1], b = DAY[next], t = (hour - a.hour) / (b.hour - a.hour), soft = t * t * (3 - 2 * t);
        const light = {};
        for (const key of Object.keys(a)) light[key] = mix(a[key], b[key], soft);
        return light;
    }

    /* ── Shaders ─────────────────────────────────────────────────────────────── */
    const HEAD = `#version 300 es
precision highp float;
uniform vec2 uView; uniform float uPixel, uTime, uGloom; uniform vec3 uHaze, uSunColor; uniform vec4 uSun;
float hash(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float slope(vec2 i, vec2 f) { float a = hash(i) * 6.28318; return dot(vec2(cos(a), sin(a)), f); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); return 0.5 + 0.82 * mix(mix(slope(i, f), slope(i + vec2(1, 0), f - vec2(1, 0)), u.x), mix(slope(i + vec2(0, 1), f - vec2(0, 1)), slope(i + vec2(1, 1), f - vec2(1, 1)), u.x), u.y); }
float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
vec3 ramp(vec3 r[4], float t) { float s = clamp(t, 0.0, 1.0) * 3.0; return s < 1.0 ? mix(r[0], r[1], s) : s < 2.0 ? mix(r[1], r[2], s - 1.0) : mix(r[2], r[3], s - 2.0); }
`;
    // A band of the picture: x over the whole width, y from uBand.x to uBand.y, in units from the top left corner.
    const BAND = `#version 300 es
precision highp float;
uniform vec2 uView, uBand; out vec2 vAt;
void main() { vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1); vAt = vec2(c.x * uView.x, mix(uBand.x, uBand.y, c.y)); gl_Position = vec4(vAt.x / uView.x * 2.0 - 1.0, 1.0 - vAt.y / uView.y * 2.0, 0.0, 1.0); }`;

    const SKY = HEAD + `
uniform sampler2D uPicture; uniform vec3 uSky[3], uCloud[2]; uniform vec2 uSize; uniform float uScroll, uHorizon, uStars, uRays, uMoon, uPhase; in vec2 vAt; out vec4 color;
float star(vec2 p, float size, float many) {
    vec2 cell = floor(p / size), at = (fract(p / size) - 0.5) * size; float h = hash(cell);
    if (h > many) return 0.0;
    vec2 off = (vec2(hash(cell + 7.1), hash(cell + 3.7)) - 0.5) * size * 0.7;
    float big = 0.55 + 1.5 * pow(hash(cell + 1.3), 6.0), blink = 0.72 + 0.28 * sin(uTime * (0.6 + 2.2 * hash(cell + 9.9)) + h * 80.0);
    float d = length(at - off);
    return (smoothstep(big + 0.7, big - 0.4, d) + 0.25 * big * exp(-d * 0.55)) * blink * (0.45 + 0.55 * hash(cell + 5.5));
}
void main() {
    float h = clamp(vAt.y / uHorizon, 0.0, 1.2);
    vec2 uv = vec2((vAt.x + uScroll) / uSize.x, min(h, 1.0) * 0.96);
    vec3 paint = texture(uPicture, uv).rgb, strokes = texture(uPicture, vec2(uv.x * 0.61 + 0.37, h * 0.52 + 0.2)).rgb;
    float band = smoothstep(0.34, 0.56, strokes.r - strokes.b), dry = lum(texture(uPicture, uv * vec2(2.3, 2.9) + 0.13).rgb) - 0.42;
    float g = h + (band - 0.5) * 0.10 + dry * 0.10;
    vec3 col = g < 0.52 ? mix(uSky[0], uSky[1], smoothstep(-0.05, 0.52, g)) : mix(uSky[1], uSky[2], smoothstep(0.52, 1.0, g));
    col *= 1.0 + dry * 0.16;
    float cloud = smoothstep(0.31, 0.60, paint.r - paint.b), tone = smoothstep(0.40, 0.72, lum(paint));
    // Stars and their pale band stand behind the clouds.
    if (uStars > 0.01) {
        float veil = noise(vec2(vAt.x * 0.006 + vAt.y * 0.009, vAt.y * 0.012 - vAt.x * 0.004)), path = exp(-pow((vAt.y - 0.62 * uHorizon + vAt.x * 0.30 - 120.0) / 120.0, 2.0));
        col += vec3(0.42, 0.40, 0.72) * path * (0.10 + 0.30 * veil) * uStars * (1.0 - h * 0.7);
        col += vec3(0.95, 0.96, 1.0) * (star(vAt, 46.0, 0.55) + star(vAt + 311.0, 23.0, 0.16 + 0.34 * path)) * uStars * smoothstep(1.02, 0.55, h);
    }
    vec2 to = vAt - uSun.xy; float d = length(to), r = uSun.z, edge = d + dry * r * 0.022 + (noise(to * 0.03 + 7.0) - 0.5) * r * 0.02;
    float disc = smoothstep(r + 1.4, r - 1.4, edge) * uSun.w;
    if (uMoon < 0.5) {
        vec3 face = mix(uSunColor * vec3(1.0, 1.03, 1.12), uSunColor * vec3(1.0, 0.80, 0.50), smoothstep(-0.9, 1.1, to.y / r + dry * 2.2 + (band - 0.5) * 0.35));
        col = mix(col, face, disc);
        col = 1.0 - (1.0 - min(col, 1.0)) * (1.0 - uSunColor * vec3(0.95, 0.62, 0.30) * (0.46 * exp(-max(d - r, 0.0) / (r * 0.8)) + 0.24 * exp(-max(d - r, 0.0) / (r * 3.4))) * (1.0 - disc) * uSun.w);
    } else {
        vec2 q = to / r; float limb = sqrt(max(0.0, 1.0 - q.y * q.y)), turn = cos(uPhase * 6.28318), side = uPhase < 0.5 ? q.x : -q.x;
        float lit = smoothstep(-0.05, 0.07, side - limb * turn), marks = noise(q * 2.3 + 4.0) * 0.6 + noise(q * 5.0) * 0.4;
        vec3 face = uSunColor * (0.96 - 0.17 * smoothstep(0.42, 0.68, marks) + dry * 0.25);
        col = mix(col, mix(uSky[0] * 1.25 + 0.03, face, lit), disc);
        col += vec3(0.62, 0.68, 1.0) * (0.34 * exp(-max(d - r, 0.0) / (r * 0.8)) + 0.16 * exp(-max(d - r, 0.0) / (r * 3.6))) * (1.0 - disc) * uSun.w * (0.35 + 0.65 * sin(uPhase * 3.14159));
    }
    float near = exp(-d / (r * 3.2)) * uSun.w;
    vec3 lit = mix(uCloud[0], uCloud[1], tone * 0.80 + 0.12 + near * 0.25) + (lum(paint) - 0.58) * 0.20;
    lit = mix(lit, uSunColor * vec3(1.0, 0.88, 0.70), near * 0.42 * (0.4 + tone));
    col = mix(col, lit, cloud * (0.74 - 0.36 * disc) * smoothstep(1.06, 0.74, h));
    // Shafts of light after the storm.
    if (uRays > 0.004) {
        float a = atan(to.y, to.x), beam = noise(vec2(a * 7.0 + uTime * 0.05, 3.0)) * 0.6 + noise(vec2(a * 17.0 - uTime * 0.07, 9.0)) * 0.4;
        col += uSunColor * vec3(1.0, 0.86, 0.6) * uRays * smoothstep(0.38, 0.84, beam) * exp(-d / 800.0) * 0.42 * smoothstep(r * 0.9, r * 1.6, d);
    }
    col = mix(col, uHaze, smoothstep(0.70, 1.04, h) * 0.42);
    col *= mix(vec3(1.0), uHaze * 0.92, uGloom * 0.85);
    color = vec4(col, 1.0);
}`;

    const STORM = HEAD + `
uniform sampler2D uPicture; uniform vec3 uRamp[4]; uniform vec4 uBox, uFlash; uniform float uPower, uFade; in vec2 vAt; out vec4 color;
vec4 look(vec2 uv) { uv.x = uv.x > 1.0 ? 2.0 - uv.x : uv.x; return uv.x < 0.0 ? vec4(0) : texture(uPicture, clamp(uv, vec2(0.0), vec2(1.0))); }
void main() {
    vec2 uv = (vAt - uBox.xy) / uBox.zw;
    if (uv.x < -0.06) { color = vec4(0); return; }
    vec2 n = vec2(noise(uv * vec2(4.0, 3.0) + 1.7), noise(uv * vec2(3.0, 4.0) + 8.3)) - 0.5;
    vec2 way = vec2(-0.55, -0.38) + n * 1.5; float t = uTime * (0.045 + 0.05 * uPower), reach = 0.055 + 0.035 * uPower;
    vec4 a = vec4(0);
    for (int i = 0; i < 2; i++) {
        float f = fract(t + float(i) * 0.5 + 0.15 * n.x), w = 1.0 - abs(f * 2.0 - 1.0);
        a += look(uv - way * (f - 0.5) * reach) * w;
    }
    // The inside streams, the outline only sways: otherwise its curls would be seen twice.
    vec4 calm = look(uv + n * 0.05 * vec2(sin(uTime * 0.23), cos(uTime * 0.19)));
    float body = calm.a;
    if (body < 0.004) { color = vec4(0); return; }
    vec3 c = mix(calm.rgb / body, a.rgb / max(a.a, 0.02), smoothstep(0.15, 0.7, a.a)); float l = lum(c), tone = smoothstep(0.16, 0.66, l);
    vec3 col = ramp(uRamp, tone) * (1.0 + (c - vec3(l)) * 0.35);
    // Lit from inside by lightning.
    float d = length((vAt - uFlash.xy) * vec2(1.0, 0.8));
    col += vec3(0.80, 0.68, 1.0) * uFlash.z * (0.20 + 0.62 * tone) * (exp(-d * d / (uFlash.w * uFlash.w)) + 0.10);
    float foot = smoothstep(0.62, 1.0, uv.y);
    col = mix(col, uHaze * (0.9 - 0.2 * uGloom), foot * 0.62 + 0.10);
    float alpha = body * uFade * smoothstep(0.985, 0.90, uv.y) * (uBox.y > 1.0 ? smoothstep(0.0, 0.22, uv.y + (n.x + n.y) * 0.12) : 1.0);
    color = vec4(col * alpha, alpha);
}`;

    const DUNE = HEAD + `
uniform sampler2D uPicture, uCrest; uniform vec3 uNative[4], uRamp[4]; uniform vec4 uMarks; uniform vec2 uSize; uniform float uRow, uScroll, uScale, uTop, uDepth, uKeep, uRim, uGlitter, uShadow; in vec2 vAt; out vec4 color;
void main() {
    float x = (vAt.x + uScroll) / uScale, u = x / uSize.x, y = (vAt.y - uTop) / uScale - texture(uCrest, vec2(u, uRow)).r;
    float cover = smoothstep(-0.6, 0.6, y * uScale / uPixel);
    if (cover <= 0.0) { color = vec4(0); return; }
    vec3 paint = texture(uPicture, vec2(u, clamp(y / uSize.y, 0.002, 0.995))).rgb;
    float l = lum(paint), t = l < uMarks.y ? (l - uMarks.x) / (uMarks.y - uMarks.x) : l < uMarks.z ? 1.0 + (l - uMarks.y) / (uMarks.z - uMarks.y) : 2.0 + (l - uMarks.z) / (uMarks.w - uMarks.z);
    t = clamp(t / 3.0, -0.12, 1.12);
    vec3 goal = ramp(uRamp, t), was = ramp(uNative, t);
    vec3 col = goal + (paint - was) * uKeep * (0.35 + lum(goal));
    // Slow shadows of clouds, a warm line along the crest, grains that catch the light.
    float cloud = smoothstep(0.35, 0.75, noise(vec2(vAt.x * 0.0021 + uScroll * 0.0021 - uTime * 0.018, uRow * 9.0 + y * 0.002)));
    col *= 1.0 - uShadow * cloud;
    col += uSunColor * exp(-max(y, 0.0) * uScale * 0.42) * uRim * (0.4 + 0.6 * smoothstep(0.2, 0.9, t));
    vec2 cell = floor(vec2(vAt.x + uScroll, vAt.y) / (uPixel * 1.6)); float h = hash(cell * 0.713);
    col += uSunColor * step(0.9972, h) * pow(max(0.0, sin(uTime * (0.7 + 2.0 * fract(h * 991.0)) + h * 6e3)), 12.0) * uGlitter * smoothstep(0.35, 0.95, t);
    col *= 1.0 + (noise(vec2(vAt.x + uScroll, vAt.y * 2.2) / uPixel * 0.42) - 0.5) * 0.045;
    float mist = uDepth + (1.0 - uDepth) * (0.30 * smoothstep(30.0, 230.0, y * uScale) + uGloom * 0.30) * step(0.001, uDepth);
    col = mix(col, uHaze, clamp(mist, 0.0, 0.94));
    col = mix(col, uHaze * vec3(0.66, 0.56, 0.54), uGloom * 0.26);
    color = vec4(col * cover, cover);
}`;

    const WISP = HEAD + `
uniform sampler2D uCrest; uniform vec3 uSand; uniform vec2 uSize; uniform float uRow, uScroll, uScale, uTop, uWind, uSeed; in vec2 vAt; out vec4 color;
float crest(float x) { return texture(uCrest, vec2(x / uSize.x, uRow)).r * uScale; }
void main() {
    float x = vAt.x + uScroll, y = vAt.y - uTop, dens = 0.0, reach = 13.0 + 11.0 * uWind;
    float wob = noise(vec2(x * 0.02 + uTime * 0.9, uSeed)) * 9.0;
    for (int i = 0; i < 7; i++) {
        float back = (float(i) + 0.4) * reach, up = crest((x + back) / uScale) - y - float(i) * 1.5 - wob * float(i) * 0.12;
        dens += smoothstep(-9.0, 1.0, up) * exp(-max(up, 0.0) / (4.0 + float(i) * 2.2)) * (1.0 - float(i) / 7.5);
    }
    float run = x + uTime * (120.0 + 260.0 * uWind), streak = noise(vec2(run * 0.016, y * 0.20 + uSeed)) * 0.6 + noise(vec2(run * 0.043, y * 0.42 - uSeed)) * 0.4;
    float gust = smoothstep(0.30, 0.78, noise(vec2(run * 0.0034, uSeed * 3.1))), own = crest(x / uScale) - y;
    float alpha = clamp(dens * 0.42, 0.0, 1.0) * smoothstep(0.30, 0.80, streak) * (0.18 + 0.82 * gust) * uWind * smoothstep(-34.0, 2.0, own);
    alpha = min(alpha, 0.8);
    color = vec4(mix(uSand, uHaze, 0.25) * alpha, alpha);
}`;

    const VEIL = HEAD + `
uniform vec3 uSand; uniform float uPower; in vec2 vAt; out vec4 color;
void main() {
    float t = uTime, low = smoothstep(0.10, 0.95, vAt.y / uView.y), sway = sin(vAt.x * 0.0032 + t * 0.35) * 26.0;
    float a = noise(vec2(vAt.x * 0.0042 + t * 2.1, (vAt.y + sway) * 0.026)), b = noise(vec2(vAt.x * 0.011 + t * 5.2, (vAt.y - sway) * 0.085)), c = noise(vec2(vAt.x * 0.0016 + t * 0.9, vAt.y * 0.006 + 3.0));
    float sheet = smoothstep(0.30, 0.95, a * 0.65 + b * 0.35) * (0.35 + 0.65 * c);
    float alpha = clamp(uPower * (0.12 * low + sheet * (0.14 + 0.44 * low)), 0.0, 0.6);
    color = vec4(mix(uSand, uHaze, 0.45) * alpha, alpha);
}`;

    const FIGURE_V = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aAt; layout(location = 1) in vec2 aUv; layout(location = 2) in vec4 aColor; layout(location = 3) in vec3 aHow;
uniform vec2 uView; out vec2 vUv; out vec4 vColor; out vec3 vHow;
void main() { vUv = aUv; vColor = aColor; vHow = aHow; gl_Position = vec4(aAt.x / uView.x * 2.0 - 1.0, 1.0 - aAt.y / uView.y * 2.0, 0.0, 1.0); }`;
    // aHow: haze, own light, additive.
    const FIGURE = HEAD + `
uniform sampler2D uPicture; uniform vec3 uFigure[2], uRamp[4]; uniform float uBlend; in vec2 vUv; in vec4 vColor; in vec3 vHow; out vec4 color;
void main() {
    vec4 p = texture(uPicture, vUv, -0.55);
    if (p.a < 0.004) discard;
    vec3 c = p.rgb / p.a; float l = lum(c);
    vec3 lit = c * mix(uFigure[1], uFigure[0], smoothstep(0.10, 0.68, l));
    lit = mix(lit, ramp(uRamp, l * 1.18), uBlend);
    lit = mix(lit, uHaze * vec3(0.66, 0.56, 0.54), uGloom * 0.22);
    lit = mix(lit, uHaze, vHow.x);
    lit = mix(lit, c, vHow.y) * vColor.rgb;
    float a = p.a * vColor.a;
    color = vec4(lit * a, a * (1.0 - vHow.z));
}`;

    /* ── Painter ─────────────────────────────────────────────────────────────── */
    function create(gl, data, pictures) {
        const parallel = gl.getExtension('KHR_parallel_shader_compile'), programs = {}, textures = {}, trash = [];
        const white = gl.createVertexArray(), vao = gl.createVertexArray(), buffer = gl.createBuffer(), index = gl.createBuffer();
        const store = new Float32Array(MOST * FLOATS);
        const view = { w: 1, h: 1, unit: 1 };
        let used = 0, count = 0, sheet = null, env = null;
        trash.push(() => { gl.deleteVertexArray(white); gl.deleteVertexArray(vao); gl.deleteBuffer(buffer); gl.deleteBuffer(index); });

        function shader(kind, source) { const item = gl.createShader(kind); gl.shaderSource(item, source); gl.compileShader(item); return item; }
        for (const [name, vertex, fragment] of [['sky', BAND, SKY], ['storm', BAND, STORM], ['dune', BAND, DUNE], ['wisp', BAND, WISP], ['veil', BAND, VEIL], ['figure', FIGURE_V, FIGURE]]) {
            const program = gl.createProgram(), parts = [shader(gl.VERTEX_SHADER, vertex), shader(gl.FRAGMENT_SHADER, fragment)];
            parts.forEach(part => gl.attachShader(program, part));
            gl.linkProgram(program);
            programs[name] = { program, parts, at: {} };
        }
        async function compile() {
            for (const [name, entry] of Object.entries(programs)) {
                while (parallel && !gl.isContextLost() && !gl.getProgramParameter(entry.program, parallel.COMPLETION_STATUS_KHR)) await new Promise(done => setTimeout(done, 16));
                if (!gl.getProgramParameter(entry.program, gl.LINK_STATUS)) throw new Error('sandstorm ' + name + ': ' + (gl.getProgramInfoLog(entry.program) || '') + entry.parts.map(part => gl.getShaderInfoLog(part) || '').join(' '));
                const many = gl.getProgramParameter(entry.program, gl.ACTIVE_UNIFORMS);
                for (let i = 0; i < many; i++) { const info = gl.getActiveUniform(entry.program, i); entry.at[info.name.replace('[0]', '')] = [gl.getUniformLocation(entry.program, info.name), info.type]; }
                entry.parts.forEach(part => gl.deleteShader(part));
            }
        }

        function picture(name, image, wrap, small) {
            const item = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, item);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap ? gl.REPEAT : gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, name === 'sky' ? gl.MIRRORED_REPEAT : gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, small ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
            if (small) gl.generateMipmap(gl.TEXTURE_2D);
            textures[name] = item;
        }
        for (const name of LAYERS) picture(name, pictures[name], true, false);
        picture('sky', pictures.sky, true, true);
        picture('storm', pictures.storm, false, true);
        picture('ship', pictures.ship, false, true);
        picture('atlas', pictures.atlas, false, true);
        {   // The crest lines of all dunes in one small picture, one row each.
            const wide = data.layers.far.crest.length, heights = new Float32Array(wide * LAYERS.length), item = gl.createTexture();
            LAYERS.forEach((name, row) => heights.set(data.layers[name].crest, row * wide));
            gl.bindTexture(gl.TEXTURE_2D, item);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, wide, LAYERS.length, 0, gl.RED, gl.FLOAT, heights);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            textures.crest = item;
        }
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, store.byteLength, gl.DYNAMIC_DRAW);
        [[0, 2, 0], [1, 2, 2], [2, 4, 4], [3, 3, 8]].forEach(([at, size, from]) => { gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, size, gl.FLOAT, false, FLOATS * 4, from * 4); });
        gl.bindVertexArray(null);
        gl.disable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

        function use(name, values, images) {
            const entry = programs[name];
            gl.useProgram(entry.program);
            const all = { uView: [view.w, view.h], uPixel: 1 / view.unit, uTime: env.time, uGloom: env.gloom, uHaze: env.light.haze, uSunColor: env.light.sun, uSun: env.sun, ...values };
            for (const [key, value] of Object.entries(all)) {
                const at = entry.at[key];
                if (!at) continue;
                if (at[1] === gl.FLOAT) gl.uniform1f(at[0], value);
                else { const list = Array.isArray(value[0]) ? value.flat() : value; gl[at[1] === gl.FLOAT_VEC2 ? 'uniform2fv' : at[1] === gl.FLOAT_VEC3 ? 'uniform3fv' : 'uniform4fv'](at[0], list); }
            }
            Object.entries(images || {}).forEach(([key, item], unit) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, textures[item]); if (entry.at[key]) gl.uniform1i(entry.at[key][0], unit); });
        }
        function band(name, from, to, values, images) {
            flush();
            use(name, { uBand: [Math.max(0, from), Math.min(view.h, to)], ...values }, images);
            gl.bindVertexArray(white);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }

        function flush() {
            if (!count) return;
            use('figure', { uFigure: env.light.figure, uRamp: env.light.sand, uBlend: env.light.blend }, { uPicture: sheet });
            gl.bindVertexArray(vao);
            gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, store.subarray(0, used));
            gl.drawArrays(gl.TRIANGLES, 0, count);
            used = count = 0;
        }
        /* Two triangles. Each corner: x, y, u, v and optionally its own warmth [r, g, b]. */
        function quad(name, corners, look) {
            if (sheet !== name || count + 6 > MOST) { flush(); sheet = name; }
            const { color = [1, 1, 1], alpha = 1, haze = 0, glow = 0, add = 0 } = look || {};
            for (const i of [0, 1, 2, 2, 1, 3]) {
                const c = corners[i], warm = c[4];
                store[used++] = c[0]; store[used++] = c[1]; store[used++] = c[2]; store[used++] = c[3];
                store[used++] = color[0] * (warm ? warm[0] : 1); store[used++] = color[1] * (warm ? warm[1] : 1); store[used++] = color[2] * (warm ? warm[2] : 1); store[used++] = alpha;
                store[used++] = haze; store[used++] = glow; store[used++] = add;
            }
            count += 6;
        }
        /* A picture of the atlas. (x, y) is its pivot: by default the middle of its lower edge. `height` in units. */
        function sprite(name, x, y, height, look = {}) {
            const box = data.sprites[name];
            if (!box) return;
            const [sx, sy, sw, sh] = box, scale = height / sh, w = (look.width || sw * scale) * (look.stretch || 1), px = look.pivotX === undefined ? 0.5 : look.pivotX, py = look.pivotY === undefined ? 1 : look.pivotY;
            const turn = look.turn || 0, c = Math.cos(turn), s = Math.sin(turn), [aw, ah] = data.atlas, inset = 0.5, corners = [];
            for (let i = 0; i < 4; i++) {
                const right = i & 1, down = i >> 1, dx = (right - px) * w * (look.flip ? -1 : 1) + (look.lean || 0) * (1 - down) * height, dy = (down - py) * height;
                corners.push([x + dx * c - dy * s, y + dx * s + dy * c, (sx + (right ? sw - inset : inset)) / aw, (sy + (down ? sh - inset : inset)) / ah, look.warm]);
            }
            quad('atlas', corners, look);
        }
        /* A light: additive and coloured by itself. */
        const light = (x, y, size, color, alpha) => sprite('glow', x, y, size, { pivotY: 0.5, color, alpha, glow: 1, add: 1 });
        function line(x1, y1, x2, y2, width, look) {
            const box = data.sprites[look.sheet || 'line'], [aw, ah] = data.atlas, dx = x2 - x1, dy = y2 - y1, size = Math.hypot(dx, dy) || 1, nx = -dy / size * width / 2, ny = dx / size * width / 2;
            const u0 = (box[0] + 2) / aw, u1 = (box[0] + box[2] - 2) / aw, v0 = (box[1] + 0.5) / ah, v1 = (box[1] + box[3] - 0.5) / ah;
            quad('atlas', [[x1 + nx, y1 + ny, u0, v0], [x2 + nx, y2 + ny, u1, v0], [x1 - nx, y1 - ny, u0, v1], [x2 - nx, y2 - ny, u1, v1]], look);
        }

        return {
            compile, data, view, quad, sprite, light, line, flush,
            resize(width, height, unit) { gl.viewport(0, 0, width, height); view.unit = unit; view.w = width / unit; view.h = height / unit; },
            begin(next) { env = next; used = count = 0; },
            /* Height of a dune under the open sky at a place of the screen. */
            crest(name, layer, x) {
                const { crest, size } = data.layers[name], many = crest.length, at = (((x + layer.scroll) / layer.scale / size[0]) % 1 + 1) % 1 * many, i = Math.floor(at), t = at - i;
                return layer.top + (crest[i % many] * (1 - t) + crest[(i + 1) % many] * t) * layer.scale;
            },
            sky(horizon, scroll, more) { band('sky', 0, horizon * 1.12, { uSky: env.light.sky, uCloud: env.light.cloud, uSize: [2172, 724], uHorizon: horizon, uScroll: scroll, uStars: env.light.stars, ...more }, { uPicture: 'sky' }); },
            storm(box, more) { band('storm', box[1], box[1] + box[3], { uBox: box, ...more }, { uPicture: 'storm' }); },
            dune(name, layer, until, more) {
                const facts = data.layers[name];
                band('dune', layer.top - 2, until, { uRamp: env.light.sand, uNative: facts.native.map(c => c.map(v => v / 255)), uMarks: facts.light, uSize: facts.size, uRow: (LAYERS.indexOf(name) + 0.5) / LAYERS.length, uScroll: layer.scroll, uScale: layer.scale, uTop: layer.top, ...more }, { uPicture: name, uCrest: 'crest' });
            },
            wisp(name, layer, wind, sand) {
                const facts = data.layers[name];
                band('wisp', layer.top - 70, layer.top + Math.max(...facts.crest) * layer.scale + 40, { uSize: facts.size, uRow: (LAYERS.indexOf(name) + 0.5) / LAYERS.length, uScroll: layer.scroll, uScale: layer.scale, uTop: layer.top, uWind: wind, uSand: sand, uSeed: LAYERS.indexOf(name) * 7.3 + 2 }, { uCrest: 'crest' });
            },
            veil(power, sand) { band('veil', 0, view.h, { uPower: power, uSand: sand }); },
            dispose() { trash.forEach(run => run()); Object.values(textures).forEach(item => gl.deleteTexture(item)); Object.values(programs).forEach(entry => gl.deleteProgram(entry.program)); }
        };
    }

    window.AuraSandWorld = { create, lightAt, LAYERS };
})();
