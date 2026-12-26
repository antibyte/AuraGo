/* Painter of the Black Matrix chat theme. First the painted city with real light from its windows, then the same city written in
   signs, then the wet street that mirrors both. Signs and words: black-matrix-code.js. What happens: black-matrix-scene.js. */
(function () {
    'use strict';

    const FLOATS = 12, MOST = 6000, HOLES = 9;                                 // floats of a corner, corners per batch, openings in the code
    const SHEETS = ['houses', 'strips', 'atlas'];

    const HEAD = `#version 300 es
precision highp float; precision highp sampler2D;
uniform vec2 uView, uSize; uniform float uPixel, uTime;
float hash(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y); }
float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
`;
    const FULL = `#version 300 es
precision highp float;
uniform vec2 uView; out vec2 vUv, vAt;
void main() { vUv = vec2(gl_VertexID & 1, gl_VertexID >> 1); vAt = vec2(vUv.x, 1.0 - vUv.y) * uView; gl_Position = vec4(vUv * 2.0 - 1.0, 0.0, 1.0); }`;
    const QUAD = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aAt; layout(location = 1) in vec2 aUv; layout(location = 2) in vec4 aColor; layout(location = 3) in vec4 aHow;
uniform vec2 uView; out vec2 vUv; out vec4 vColor, vHow;
void main() { vUv = aUv; vColor = aColor; vHow = aHow; gl_Position = vec4(aAt.x / uView.x * 2.0 - 1.0, 1.0 - aAt.y / uView.y * 2.0, 0.0, 1.0); }`;

    /* Two pictures at once: the colour of things and the light that they send out. */
    const TWO = 'layout(location = 0) out vec4 oBody; layout(location = 1) out vec4 oLight;\n';
    const SKY = HEAD + TWO + `
uniform sampler2D uPicture; uniform vec3 uSky[2], uHaze; uniform vec4 uFlash; uniform float uGround, uDrift; in vec2 vUv, vAt;
void main() {
    float h = clamp(vAt.y / uGround, 0.0, 1.0), wide = uGround * 3.0;
    vec3 a = texture(uPicture, vec2((vAt.x + uDrift) / wide, h * 0.80 + 0.02)).rgb, b = texture(uPicture, vec2((vAt.x + uDrift * 1.9) / wide * 0.7 + 0.43, h * 0.55 + 0.30)).rgb;
    float tone = smoothstep(0.10, 0.62, lum(a) * 0.72 + lum(b) * 0.36), edge = smoothstep(0.02, 0.12, a.r - a.b + 0.06);
    vec3 sky = mix(uSky[0], uSky[1], tone) * (0.80 + 0.42 * h);
    sky += uHaze * smoothstep(0.35, 1.0, h) * 0.55 + vec3(0.16, 0.10, 0.03) * edge * tone * smoothstep(0.3, 0.9, h);
    float d = length((vAt - uFlash.xy) * vec2(1.0, 1.35));
    sky += vec3(0.62, 0.92, 0.84) * uFlash.z * (0.10 + 0.9 * tone) * (0.16 + exp(-d * d / (uFlash.w * uFlash.w)));
    oBody = vec4(0.0, 0.0, 0.0, 1.0); oLight = vec4(sky * (1.0 - 0.8 * smoothstep(uGround, uGround + 70.0, vAt.y)), 1.0);
}`;
    // aHow: haze, power of its lamps, own light, additive.
    const PAINT = HEAD + TWO + `
uniform sampler2D uPicture, uMask, uIds, uLit; uniform float uRow; uniform vec3 uHaze; in vec2 vUv; in vec4 vColor, vHow;
void main() {
    vec4 p = texture(uPicture, vUv, -0.6);
    if (p.a < 0.004) discard;
    vec3 c = p.rgb / p.a, tone = vec3(1.0); float mask = texture(uMask, vUv).r, power = vHow.y;
    int id = int(texture(uIds, vUv).g * 255.0 + 0.5);
    if (id > 0) { vec4 lit = texelFetch(uLit, ivec2(id, int(uRow)), 0); power *= lit.a * 1.25; tone = lit.rgb; }
    vec3 dark = vec3(0.13, 0.21, 0.19) * (0.25 + 1.0 * lum(c));
    vec3 body = mix(c * vColor.rgb, dark, mask) * (1.0 - vHow.x) * (1.0 - vHow.z);
    vec3 light = c * tone * mask * power * (1.0 - 0.35 * vHow.x) + uHaze * vHow.x * (1.0 - vHow.z) + c * vColor.rgb * vHow.z;
    float a = p.a * vColor.a;
    oBody = vec4(body * a, a * (1.0 - vHow.w)); oLight = vec4(light * a, a * (1.0 - vHow.w));
}`;
    const GLOW = HEAD + `in vec2 vUv; in vec4 vColor, vHow; out vec4 color;
void main() { vec2 q = max(abs(vUv) - vHow.xy, 0.0) / (1.0 - vHow.xy); float d = clamp(1.0 - dot(q, q), 0.0, 1.0); color = vec4(vColor.rgb * vColor.a * d * d * 0.25, 1.0); }`;
    const TRUTH = HEAD + `uniform sampler2D uBody, uSelf, uGlow; uniform vec3 uAmbient; in vec2 vUv, vAt; out vec4 color;
void main() {
    vec3 a = texture(uBody, vUv).rgb, e = texture(uSelf, vUv).rgb, light = texture(uGlow, vUv).rgb * 4.0;
    vec3 c = a * a * (uAmbient * (0.75 + 0.5 * vAt.y / uView.y) + light) + e * e * 1.25;
    c /= 1.0 + max(max(c.r, c.g), c.b) * 0.20;
    color = vec4(sqrt(c), 1.0);
}`;
    const DOWN = HEAD + `uniform sampler2D uFrom, uSelf; uniform vec2 uStep; uniform float uFirst; in vec2 vUv; out vec4 color;
vec3 take(vec2 at) { vec3 c = texture(uFrom, at).rgb; if (uFirst < 0.5) return c; vec3 e = texture(uSelf, at).rgb; c *= c; return (e * e * 0.55 + c * smoothstep(0.10, 0.75, lum(c))) * 0.5; }
void main() { color = vec4(take(vUv) * 0.5 + (take(vUv + uStep) + take(vUv - uStep) + take(vUv + uStep * vec2(1, -1)) + take(vUv - uStep * vec2(1, -1))) * 0.125, 1.0); }`;
    const UP = HEAD + `uniform sampler2D uFrom; uniform vec2 uStep; uniform float uGain; in vec2 vUv; out vec4 color;
void main() {
    vec3 c = texture(uFrom, vUv + uStep * vec2(2, 0)).rgb + texture(uFrom, vUv - uStep * vec2(2, 0)).rgb + texture(uFrom, vUv + uStep * vec2(0, 2)).rgb + texture(uFrom, vUv - uStep * vec2(0, 2)).rgb;
    c += 2.0 * (texture(uFrom, vUv + uStep).rgb + texture(uFrom, vUv - uStep).rgb + texture(uFrom, vUv + uStep * vec2(1, -1)).rgb + texture(uFrom, vUv - uStep * vec2(1, -1)).rgb);
    color = vec4(c / 12.0 * uGain, 1.0);
}`;
    /* The city written in signs. Every cell shows the sign whose ink fits its light; rain runs down the columns and lights them. */
    const CODE = HEAD + `
uniform sampler2D uTruth, uSigns, uRamp, uWords; uniform vec2 uCell; uniform float uLod, uRainTime, uRain, uHold, uUnder; uniform vec4 uHole[${HOLES}], uDry; out vec4 color;
float ink(float slot, vec2 in_) { return texelFetch(uSigns, ivec2(vec2(mod(slot, 16.0), floor(slot / 16.0)) * uCell + in_), 0).a; }
void main() {
    vec2 px = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y), cell = floor(px / uCell), in_ = floor(px - cell * uCell), mid = (cell + 0.5) * uCell, unit = mid * uPixel;
    vec2 at = vec2(mid.x, uSize.y - mid.y) / uSize;
    vec3 fine = texelFetch(uTruth, ivec2(gl_FragCoord.xy), 0).rgb, mean = textureLod(uTruth, at, uLod).rgb;
    float h = hash(cell * 0.713), h2 = hash(cell.yx * 0.391 + 17.0);
    // Where is the code open?
    float open = 0.0, rim = 0.0;
    for (int i = 0; i < ${HOLES}; i++) {
        vec4 hole = uHole[i];
        if (hole.z <= 0.0) continue;
        float d = (length((unit - hole.xy) * vec2(1.0, 0.94)) - hole.z) / hole.w + (h - 0.5) * 1.3;
        if (i == 0) { float back = noise(cell * vec2(0.055, 0.09) + 3.0) * 0.72 + h2 * 0.28; d = max(d, (back - uHold) * 9.0); }
        open = max(open, step(d, 0.0)); rim = max(rim, smoothstep(1.1, 0.0, abs(d + 0.15)));
    }
    // Rain
    float rows = uSize.y / uCell.y, rain = 0.0, head = 0.0;
    for (int i = 0; i < 3; i++) {
        vec2 seed = vec2(cell.x * 0.317 + 5.0, float(i) * 7.3 + 1.0); float a = hash(seed), b = hash(seed + 3.1), len = 7.0 + 24.0 * b, span = rows + len + 26.0 * a;
        float run = uRainTime * (7.0 + 15.0 * a) + hash(seed + 9.7) * span, d = floor(mod(run, span)) - cell.y;
        if (d < 0.0 || d >= len || hash(vec2(floor(run / span) * 0.37, seed.x + seed.y)) > uRain) continue;
        rain = max(rain, pow(1.0 - d / len, 1.5)); head = max(head, step(d, 0.5));
    }
    if (unit.x > uDry.x && unit.x < uDry.y && unit.y > uDry.z) { float under = smoothstep(uDry.x, uDry.x + 30.0, unit.x) * smoothstep(uDry.y, uDry.y - 30.0, unit.x); rain *= 1.0 - under; head *= 1.0 - under; }
    // The sign of this cell changes now and then, in the rain faster.
    float light = lum(mean), beat = floor(uTime * (0.16 + 0.9 * h * h) + h2 * 40.0);
    float level = clamp(pow(light, 0.62) * 8.0 + (hash(cell * 0.37 + beat * 0.61) - 0.5) * 1.1, 0.0, 7.0);
    float slot = floor(texelFetch(uRamp, ivec2(int(hash(cell * 0.53 + beat * 0.29) * 16.0), int(level)), 0).r * 255.0 + 0.5);
    float word = floor(texelFetch(uWords, ivec2(mod(cell, vec2(256.0, 128.0))), 0).r * 255.0 + 0.5);
    if (rain > 0.10) slot = word > 0.0 ? word : floor(1.0 + hash(cell * 0.77 + floor(uTime * 5.0 + h * 9.0) * 0.13) * ${'SIGNS'}.0);
    // Dark silhouettes stay nearly empty, so that roofs stand out from the sky.
    float sign = ink(slot, in_) * mix(0.22, 1.0, max(smoothstep(0.03, 0.17, light), rain)), sharp = lum(fine);
    vec3 tone = clamp(fine + (fine - mean) * 0.45, 0.0, 1.0); float most = max(max(tone.r, tone.g), max(tone.b, 0.004));
    vec3 written = tone / most * pow(most, 0.66) * 1.24;
    // Cold things turn a little greener than they were painted, warm light stays warm.
    float warm = smoothstep(0.02, 0.22, tone.r - tone.b);
    written = mix(written * vec3(0.72, 1.10, 0.90) + vec3(0.0, 0.035, 0.018), written, warm);
    float wet = rain * (0.20 + 0.80 * smoothstep(0.0, 0.5, 1.0 - sharp * 0.5));
    vec3 col = fine * (uUnder + 0.30 * wet) + sign * (written * (1.0 + 0.9 * wet) + vec3(0.20, 0.86, 0.50) * wet * 0.55 + vec3(0.62, 1.0, 0.80) * head * 0.75);
    vec3 real = fine * 1.06 + vec3(0.30, 0.95, 0.62) * rain * sign * 0.07;
    col = mix(col, real, open);
    col += vec3(0.42, 1.0, 0.68) * rim * (0.10 + 0.75 * ink(floor(1.0 + hash(cell + beat * 0.7) * ${'SIGNS'}.0), in_)) * (0.35 + 0.65 * light);
    color = vec4(min(col, 1.0), 1.0);
}`;
    /* Real things in front of the code: lit by the lamps of the city. In the sheet of signs only the ink counts. */
    const REAL = HEAD + `
uniform sampler2D uPicture, uMask, uGlow; uniform vec3 uAmbient; uniform float uGlyph; in vec2 vUv; in vec4 vColor, vHow; out vec4 color;
void main() {
    if (uGlyph > 0.5) { float a = texture(uPicture, vUv).a * vColor.a; color = vec4(vColor.rgb * a, a * (1.0 - vHow.w)); return; }
    vec4 p = texture(uPicture, vUv, -0.6);
    if (p.a < 0.004) discard;
    vec3 c = p.rgb / p.a, light = texture(uGlow, gl_FragCoord.xy / uSize).rgb * 4.0; float mask = texture(uMask, vUv).r * vHow.y;
    vec3 lit = c * c * vColor.rgb * (uAmbient * 1.35 + 0.20 + light * 0.95) * (1.0 - vHow.z);
    lit = mix(lit, c * c * 1.5, clamp(mask, 0.0, 1.0)) + c * vColor.rgb * vHow.z;
    lit /= 1.0 + max(max(lit.r, lit.g), lit.b) * 0.20;
    float a = p.a * vColor.a;
    color = vec4(sqrt(lit) * a, a * (1.0 - vHow.w));
}`;
    const LAST = HEAD + `
uniform sampler2D uCode, uBloom; uniform float uStreet, uRainTime, uWet, uVeil, uAlarm; uniform vec4 uLane; uniform vec3 uHaze; in vec2 vUv, vAt; out vec4 color;
vec2 uvOf(vec2 at) { return vec2(at.x / uView.x, 1.0 - at.y / uView.y); }
vec3 lin(vec2 at) { vec3 c = texture(uCode, uvOf(at)).rgb; return c * c; }
// Rings of falling drops: gives the slope of the water.
vec3 ring(vec2 at, float size, float speed) {
    vec2 p = at / vec2(size, size * 0.34), cell = floor(p); vec3 sum = vec3(0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        vec2 c = cell + vec2(x, y); float t = uRainTime * speed + hash(c * 0.71) * 9.0, turn = floor(t), age = fract(t);
        vec2 to = p - c - 0.2 - 0.6 * vec2(hash(c + turn * 1.7), hash(c + turn * 2.9)); float d = length(to), r = age * 0.85;
        float wave = sin((d - r) * 34.0) * smoothstep(0.13, 0.0, abs(d - r)) * (1.0 - age) * (1.0 - age);
        sum += vec3(to / max(d, 0.02) * wave, max(wave, 0.0));
    }
    return sum;
}
float streak(vec2 at, float wide, float tall, float speed, float seed) {
    at.x += at.y * 0.055; vec2 p = vec2(at.x / wide, (at.y - uRainTime * speed) / tall); float col = floor(p.x); p.y += hash(vec2(col, seed)) * 17.0;
    float h = hash(vec2(col * 0.37 + seed, floor(p.y) * 0.71)), y = fract(p.y), x = fract(p.x) - 0.2 - 0.6 * hash(vec2(col, seed + 4.0));
    return step(h, 0.34) * smoothstep(0.0, 0.10, y) * smoothstep(0.52, 0.10, y) * smoothstep(0.9, 0.0, abs(x) * wide / max(uPixel, 0.7));
}
void main() {
    vec3 col, bloom; float deep = vAt.y - uStreet;
    if (deep < 0.0) { bloom = texture(uBloom, vUv).rgb * 2.0; col = lin(vAt) + bloom * 0.42; }
    else {
        // The wet street: puddles mirror sharply, the asphalt between them only smears the lamps.
        float grain = noise(vAt * vec2(0.55, 1.3)), stones = noise(vAt * vec2(0.020, 0.062) + 4.0), pool = smoothstep(0.34, 0.60, stones * 0.8 + 0.2 * noise(vAt * vec2(0.09, 0.22)));
        vec3 r1 = ring(vAt, 120.0, 0.62), r2 = ring(vAt + 57.0, 76.0, 0.9); vec2 slope = (r1.xy + r2.xy) * uWet;
        slope += 0.10 * vec2(sin(vAt.y * 0.50 + uTime * 1.1 + 4.0 * noise(vAt * 0.03)), cos(vAt.y * 0.33 - uTime * 0.8));
        float reach = 2.3, blur = mix(20.0 + deep * 0.42, 2.0 + deep * 0.05, pool);
        vec2 from = vec2(vAt.x + slope.x * (5.0 + deep * 0.16), uStreet - 4.0 - deep * reach - slope.y * (4.0 + deep * 0.10));
        col = vec3(0);
        for (int i = 0; i < 6; i++) { float k = (float(i) - 2.5) / 2.5; col += lin(vec2(from.x + k * (grain - 0.5) * 7.0, min(from.y + k * blur, uStreet - 2.0))); }
        bloom = (texture(uBloom, uvOf(from)).rgb + texture(uBloom, uvOf(from - vec2(0.0, 60.0 + deep * 0.5))).rgb + texture(uBloom, uvOf(from - vec2(0.0, 150.0 + deep))).rgb) * 0.667;
        float fade = 1.0 - 0.45 * smoothstep(0.0, uView.y - uStreet, deep);
        col = col / 6.0 * mix(0.55, 1.10, pool) * fade + bloom * mix(0.62, 0.36, pool) * fade;
        col += uHaze * uHaze * (0.10 + 0.18 * grain) + (r1.z + r2.z) * uWet * (0.012 + bloom * 0.9);
        col *= 0.55 + 0.45 * smoothstep(0.0, 9.0, deep);
    }
    float fall = streak(vAt, 7.0, 210.0, 1150.0, 1.0) * 0.55 + streak(vAt, 13.0, 330.0, 1500.0, 7.0);
    col += fall * uWet * (uHaze * uHaze * 0.55 + bloom * 0.55 + 0.004);
    col += vec3(0.30, 0.02, 0.01) * uAlarm * (0.10 + 0.9 * lum(sqrt(col)));
    vec3 seen = sqrt(col / (1.0 + max(max(col.r, col.g), col.b) * 0.12));
    vec2 side = vAt / uView - 0.5; seen *= 1.0 - 0.42 * smoothstep(0.30, 0.95, dot(side, side) * 2.4);
    // A calm, dark lane behind the words of the chat.
    float lane = smoothstep(uLane.x - uLane.z, uLane.x + uLane.z * 0.6, vAt.x) * smoothstep(uLane.y + uLane.z, uLane.y - uLane.z * 0.6, vAt.x);
    seen = mix(seen, seen * (0.50 + 0.34 * smoothstep(0.55, 0.92, lum(seen))) + vec3(0.004, 0.016, 0.013), lane * uVeil);
    color = vec4(seen + (hash(gl_FragCoord.xy * 0.37) - 0.5) / 255.0, 1.0);
}`;

    function create(gl, data, pictures, code) {
        const deep = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'), parallel = gl.getExtension('KHR_parallel_shader_compile');
        const programs = {}, textures = {}, targets = {}, samplers = {};
        const none = gl.createVertexArray(), vao = gl.createVertexArray(), buffer = gl.createBuffer(), store = new Float32Array(MOST * FLOATS);
        const view = { w: 1, h: 1, unit: 1, px: [1, 1], cell: [9, 15] }, lit = new Uint8Array(256 * SHEETS.length * 4);
        let used = 0, count = 0, sheet = null, mode = 'paint', env = null, glows = [], signs = null;

        const shader = (kind, source) => { const item = gl.createShader(kind); gl.shaderSource(item, source); gl.compileShader(item); return item; };
        const SOURCES = { sky: [FULL, SKY], paint: [QUAD, PAINT], glow: [QUAD, GLOW], truth: [FULL, TRUTH], down: [FULL, DOWN], up: [FULL, UP], code: [FULL, CODE.replace(/SIGNS/g, String(code.SIGNS - 1))], real: [QUAD, REAL], last: [FULL, LAST] };
        for (const [name, [vertex, fragment]] of Object.entries(SOURCES)) {
            const program = gl.createProgram(), parts = [shader(gl.VERTEX_SHADER, vertex), shader(gl.FRAGMENT_SHADER, fragment)];
            parts.forEach(part => gl.attachShader(program, part));
            gl.linkProgram(program);
            programs[name] = { program, parts, at: {} };
        }
        async function compile() {
            for (const [name, entry] of Object.entries(programs)) {
                while (parallel && !gl.isContextLost() && !gl.getProgramParameter(entry.program, parallel.COMPLETION_STATUS_KHR)) await new Promise(done => setTimeout(done, 16));
                if (!gl.getProgramParameter(entry.program, gl.LINK_STATUS)) throw new Error('black matrix ' + name + ': ' + (gl.getProgramInfoLog(entry.program) || '') + entry.parts.map(part => gl.getShaderInfoLog(part) || '').join(' '));
                const many = gl.getProgramParameter(entry.program, gl.ACTIVE_UNIFORMS);
                for (let i = 0; i < many; i++) { const info = gl.getActiveUniform(entry.program, i); entry.at[info.name.replace('[0]', '')] = [gl.getUniformLocation(entry.program, info.name), info.type]; }
                entry.parts.forEach(part => gl.deleteShader(part));
            }
        }

        function texture(name, options = {}) {
            const item = textures[name] || (textures[name] = gl.createTexture()), filter = options.near ? gl.NEAREST : gl.LINEAR;
            gl.bindTexture(gl.TEXTURE_2D, item);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, options.wrap ? gl.REPEAT : gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, options.small ? gl.LINEAR_MIPMAP_LINEAR : filter);
            return item;
        }
        /* One picture per call: a decoded bitmap is large and the page shall stay responsive. */
        function picture(name, image) {
            const mask = name.endsWith('-light');
            texture(name, { wrap: name === 'sky', small: !mask });
            gl.texImage2D(gl.TEXTURE_2D, 0, mask ? gl.RGB8 : gl.RGBA8, mask ? gl.RGB : gl.RGBA, gl.UNSIGNED_BYTE, image);
            if (!mask) gl.generateMipmap(gl.TEXTURE_2D);
        }
        function table(name, format, wide, high, values, kind) {
            texture(name, { near: true });
            gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
            gl.texImage2D(gl.TEXTURE_2D, 0, format, wide, high, 0, kind, gl.UNSIGNED_BYTE, values);
            gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
        }
        table('lit', gl.RGBA8, 256, SHEETS.length, lit, gl.RGBA);
        samplers.near = gl.createSampler();
        gl.samplerParameteri(samplers.near, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.samplerParameteri(samplers.near, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

        function target(name, wide, high, kinds, small) {
            const old = targets[name], entry = targets[name] = old || { frame: gl.createFramebuffer() };
            entry.size = [wide, high];
            entry.names = kinds.map((kind, i) => name + (i || ''));
            gl.bindFramebuffer(gl.FRAMEBUFFER, entry.frame);
            kinds.forEach((kind, i) => {
                const item = texture(entry.names[i], { small }), half = kind === 'half' && deep;
                gl.texImage2D(gl.TEXTURE_2D, 0, half ? gl.RGBA16F : gl.RGBA8, wide, high, 0, gl.RGBA, half ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
                gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, item, 0);
            });
            gl.drawBuffers(kinds.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
        }

        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, store.byteLength, gl.DYNAMIC_DRAW);
        [[0, 2, 0], [1, 2, 2], [2, 4, 4], [3, 4, 8]].forEach(([at, size, from]) => { gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, size, gl.FLOAT, false, FLOATS * 4, from * 4); });
        gl.bindVertexArray(null);
        gl.disable(gl.DEPTH_TEST);

        function use(name, values, images) {
            const entry = programs[name];
            gl.useProgram(entry.program);
            const all = { uView: [view.w, view.h], uSize: view.px, uPixel: 1 / view.unit, uTime: env.time, uHaze: env.haze, uAmbient: env.ambient, uRainTime: env.rainTime, ...values };
            for (const [key, value] of Object.entries(all)) {
                const at = entry.at[key];
                if (!at) continue;
                if (at[1] === gl.FLOAT) gl.uniform1f(at[0], value);
                else gl[at[1] === gl.FLOAT_VEC2 ? 'uniform2fv' : at[1] === gl.FLOAT_VEC3 ? 'uniform3fv' : 'uniform4fv'](at[0], Array.isArray(value[0]) ? value.flat() : value);
            }
            Object.entries(images || {}).forEach(([key, item], unit) => {
                gl.activeTexture(gl.TEXTURE0 + unit);
                gl.bindTexture(gl.TEXTURE_2D, textures[item]);
                gl.bindSampler(unit, key === 'uIds' ? samplers.near : null);
                if (entry.at[key]) gl.uniform1i(entry.at[key][0], unit);
            });
        }
        function into(name, blend) {
            const entry = name && targets[name], size = entry ? entry.size : view.px;
            gl.bindFramebuffer(gl.FRAMEBUFFER, entry ? entry.frame : null);
            gl.viewport(0, 0, size[0], size[1]);
            if (blend) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, blend === 'add' ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA); } else gl.disable(gl.BLEND);
            return size;
        }
        function full(name, values, images) { use(name, values, images); gl.bindVertexArray(none); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }

        function flush() {
            if (!count) return;
            if (mode === 'glow') use('glow', {});
            else if (sheet === 'signs') use('real', { uGlyph: 1 }, { uPicture: 'signs' });
            else use(mode, { uGlyph: 0, uRow: SHEETS.indexOf(sheet) }, mode === 'paint' ? { uPicture: sheet, uMask: sheet + '-light', uIds: sheet + '-light', uLit: 'lit' } : { uPicture: sheet, uMask: sheet + '-light', uGlow: 'glow' });
            gl.bindVertexArray(vao);
            gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, store.subarray(0, used));
            gl.drawArrays(gl.TRIANGLES, 0, count);
            used = count = 0;
        }
        /* Two triangles. Each corner: x, y, u, v. */
        const PLAIN = { color: [1, 1, 1], alpha: 1, haze: 0, power: 1, glow: 0, add: 0 };
        function quad(name, corners, look) {
            if (sheet !== name || count + 6 > MOST) { flush(); sheet = name; }
            const { color, alpha, haze, power, glow, add } = look ? { ...PLAIN, ...look } : PLAIN;
            for (const i of [0, 1, 2, 2, 1, 3]) {
                const c = corners[i];
                store[used++] = c[0]; store[used++] = c[1]; store[used++] = c[2]; store[used++] = c[3];
                store[used++] = color[0]; store[used++] = color[1]; store[used++] = color[2]; store[used++] = alpha;
                store[used++] = haze; store[used++] = power; store[used++] = glow; store[used++] = add;
            }
            count += 6;
        }
        /* A cut-out of a sheet. (x, y) is its pivot: by default the middle of its lower edge. `height` in units. */
        function cut(name, size, [sx, sy, sw, sh], x, y, height, look = {}) {
            const w = (look.width || sw * height / sh) * (look.stretch || 1), px = look.pivotX === undefined ? 0.5 : look.pivotX, py = look.pivotY === undefined ? 1 : look.pivotY;
            const turn = look.turn || 0, c = Math.cos(turn), s = Math.sin(turn), inset = look.inset === undefined ? 0.5 : look.inset, corners = [];
            for (let i = 0; i < 4; i++) {
                const right = i & 1, down = i >> 1, dx = (right - px) * w * (look.flip ? -1 : 1) + (look.lean || 0) * (1 - down) * height, dy = (down - py) * height;
                corners.push([x + dx * c - dy * s, y + dx * s + dy * c, (sx + (right ? sw - inset : inset)) / size[0], (sy + (down ? sh - inset : inset)) / size[1]]);
            }
            quad(name, corners, look);
        }
        const sprite = (name, x, y, height, look) => { if (data.sprites[name]) cut('atlas', data.atlas, data.sprites[name], x, y, height, look); };
        /* A light without a body: additive and coloured by itself. */
        const spark = (x, y, size, color, alpha) => sprite('glow', x, y, size, { pivotY: 0.5, color, alpha, glow: 1, add: 1, power: 0 });
        function line(x1, y1, x2, y2, width, look) {
            const box = data.sprites.line, [aw, ah] = data.atlas, dx = x2 - x1, dy = y2 - y1, size = Math.hypot(dx, dy) || 1, nx = -dy / size * width / 2, ny = dx / size * width / 2;
            const u0 = (box[0] + 2) / aw, u1 = (box[0] + box[2] - 2) / aw, v0 = (box[1] + 0.5) / ah, v1 = (box[1] + box[3] - 0.5) / ah;
            quad('atlas', [[x1 + nx, y1 + ny, u0, v0], [x2 + nx, y2 + ny, u1, v0], [x1 - nx, y1 - ny, u0, v1], [x2 - nx, y2 - ny, u1, v1]], { glow: 1, add: 1, power: 0, ...look });
        }

        return {
            compile, picture, data, view, sprite, spark, line, lit, SHEETS,
            /* `cell` = size of a sign in device pixels; the signs are drawn anew for it. */
            resize(width, height, unit, cell, font) {
                Object.assign(view, { unit, w: width / unit, h: height / unit, px: [width, height] });
                target('body', width, height, ['plain', 'plain']);
                target('glow', Math.ceil(width / 4), Math.ceil(height / 4), ['half']);
                target('truth', width, height, ['plain'], true);
                target('code', width, height, ['plain']);
                for (let i = 0; i < 5; i++) target('bloom' + 'abcde'[i], Math.max(2, width >> (i + 2)), Math.max(2, height >> (i + 2)), ['half']);
                if (!signs || cell.join() !== view.cell.join()) {
                    view.cell = cell;
                    signs = code.atlas(cell[0], cell[1], font);
                    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
                    texture('signs', { near: true });
                    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, signs.canvas);
                    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
                    table('ramp', gl.R8, code.VARIANTS, code.LEVELS, signs.ramp, gl.RED);
                }
            },
            words(sheet) { table('words', gl.R8, sheet.wide, sheet.high, sheet.signs, gl.RED); },
            begin(next) {
                env = next; used = count = 0; glows = []; mode = 'paint'; sheet = null;
                gl.activeTexture(gl.TEXTURE0); gl.bindSampler(0, null);
                gl.bindTexture(gl.TEXTURE_2D, textures.lit);
                gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, SHEETS.length, gl.RGBA, gl.UNSIGNED_BYTE, lit);
                into('body', 'over');
            },
            sky(values) { full('sky', values, { uPicture: 'sky' }); },
            house(name, x, y, height, look) { cut('houses', data.houses, data.house[name].box, x, y, height, look); },
            /* A strip repeats over the whole width. */
            strip(name, scroll, y, height, look) {
                const box = data.strip[name].box, wide = box[2] * height / box[3];
                for (let x = -((scroll % wide) + wide) % wide; x < view.w; x += wide) cut('strips', data.strips, box, x, y, height, { ...look, pivotX: 0, inset: 0 });
            },
            /* The ropes swing: the picture is drawn in upright pieces. `bend(t)` moves each cut sideways and down. */
            swing(name, x, y, wide, pieces, bend, look) {
                const [sx, sy, sw, sh] = data.sprites[name], [aw, ah] = data.atlas, high = wide * sh / sw;
                let before = null;
                for (let i = 0; i <= pieces; i++) {
                    const t = i / pieces, [side, down] = bend(t), u = (sx + 0.5 + (sw - 1) * t) / aw, now = [[x + wide * t, y + down, u, (sy + 0.5) / ah], [x + wide * t + side, y + high + down, u, (sy + sh - 0.5) / ah]];
                    if (before) quad('atlas', [before[0], now[0], before[1], now[1]], look);
                    before = now;
                }
                return high;
            },
            /* A lamp for the walls around it: middle, reach and the half size of the bright pane inside. */
            light(x, y, reachX, reachY, color, power, paneX = 0, paneY = 0) { if (power > 0.01 && x + reachX > 0 && x - reachX < view.w) glows.push([x, y, reachX, reachY, color, power, paneX, paneY]); },
            /* The painted city is complete: light it, write it in signs. Afterwards sprites are real things in front of the code. */
            write(values) {
                flush();
                into('glow', 'add'); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
                mode = 'glow';
                for (const [x, y, rx, ry, color, power, px, py] of glows) quad('', [[x - rx, y - ry, -1, -1], [x + rx, y - ry, 1, -1], [x - rx, y + ry, -1, 1], [x + rx, y + ry, 1, 1]], { color, alpha: power, haze: Math.min(0.9, px / rx), power: Math.min(0.9, py / ry) });
                flush();
                into('truth'); full('truth', {}, { uBody: 'body', uSelf: 'body1', uGlow: 'glow' });
                gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, textures.truth); gl.generateMipmap(gl.TEXTURE_2D);
                for (let i = 0; i < 5; i++) { const from = i ? targets['bloom' + 'abcde'[i - 1]].size : view.px; into('bloom' + 'abcde'[i]); full('down', { uFirst: i ? 0 : 1, uStep: [1 / from[0], 1 / from[1]].map(v => v * (i ? 1 : 2)) }, { uFrom: i ? 'bloom' + 'abcde'[i - 1] : 'truth', uSelf: 'body1' }); }
                for (let i = 3; i >= 0; i--) { const from = targets['bloom' + 'abcde'[i + 1]].size; into('bloom' + 'abcde'[i], 'add'); full('up', { uGain: 0.82, uStep: [0.5 / from[0], 0.5 / from[1]] }, { uFrom: 'bloom' + 'abcde'[i + 1] }); }
                into('code');
                full('code', { uCell: view.cell, uLod: Math.log2(Math.sqrt(view.cell[0] * view.cell[1])) - 0.35, ...values }, { uTruth: 'truth', uSigns: 'signs', uRamp: 'ramp', uWords: 'words' });
                into('code', 'over');
                mode = 'real'; sheet = null;
            },
            /* One sign as a thing of its own, exactly as large as a cell. */
            glyph(slot, x, y, color, alpha, scale = 1) {
                const [cw, ch] = view.cell, w = cw / view.unit * scale, h = ch / view.unit * scale, sw = cw * code.COLUMNS, sh = ch * code.ROWS, u = slot % code.COLUMNS * cw, v = Math.floor(slot / code.COLUMNS) * ch;
                quad('signs', [[x - w / 2, y - h / 2, u / sw, v / sh], [x + w / 2, y - h / 2, (u + cw) / sw, v / sh], [x - w / 2, y + h / 2, u / sw, (v + ch) / sh], [x + w / 2, y + h / 2, (u + cw) / sw, (v + ch) / sh]], { color, alpha, add: 0.8 });
            },
            finish(values) { flush(); into(null); full('last', values, { uCode: 'code', uBloom: 'blooma' }); },
            dispose() {
                [none, vao].forEach(item => gl.deleteVertexArray(item)); gl.deleteBuffer(buffer);
                Object.values(targets).forEach(entry => gl.deleteFramebuffer(entry.frame));
                Object.values(samplers).forEach(item => gl.deleteSampler(item));
                Object.values(textures).forEach(item => gl.deleteTexture(item));
                Object.values(programs).forEach(entry => gl.deleteProgram(entry.program));
            }
        };
    }

    window.AuraMatrixWorld = { create, HOLES };
})();
