/* Painter of the Papyrus chat theme: flat mineral paint on one real papyrus sheet.
   All figures go into a picture of their own first. It is then laid on the sheet, so fibres, cracks and worn
   spots stay where they are while the paint moves beneath them, and gold leaf catches the light of the pointer.
   What happens in the picture: papyrus-scene.js. */
(function () {
    'use strict';

    const FLOATS = 14, MOST = 9000;

    const rgb = hex => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255);
    const mix = (a, b, t) => Array.isArray(a) ? a.map((v, i) => mix(v, b[i], t)) : a + (b - a) * t;

    /* ── Light: one row per hour, everything in between is mixed ─────────────── */
    // sky: painted band, top and bottom · light: what falls on the sheet above and below · edge: lower end of the band, soft: how far it fades
    const DAY = [
        [0.0, '#0e1a57 #1b2b78', '#8685bd #b98a68', 1, 1, 1, 330, 120],
        [5.0, '#122062 #2a3180', '#8f8bbf #c0906c', 1, 1, 1, 330, 120],
        [6.4, '#3a4aa2 #e08a5c', '#ecbca6 #f6cba0', 0.45, 0.45, 0, 274, 46],
        [8.4, '#2c5fb2 #5d97cc', '#fff1dc #fff3dd', 0.55, 0, 0, 238, 16],
        [13.0, '#2459b4 #3f80c6', '#fffbf2 #fffaf0', 0.55, 0, 0, 232, 14],
        [16.6, '#2f5cae #7fa3bd', '#fff0d2 #ffebc8', 0.55, 0, 0, 236, 16],
        [18.7, '#4c4394 #e2703e', '#fbcb9c #f8bd8a', 0.5, 0.45, 0, 268, 40],
        [20.1, '#27307f #8a4c80', '#b59aad #d8a57c', 0.9, 1, 0.6, 300, 90],
        [21.2, '#101c5a #1f2d7a', '#8886be #bb8c69', 1, 1, 1, 330, 120],
        [24.0, '#0e1a57 #1b2b78', '#8685bd #b98a68', 1, 1, 1, 330, 120]
    ].map(([hour, sky, light, stars, lamps, nut, edge, soft]) => ({ hour, sky: sky.split(' ').map(rgb), light: light.split(' ').map(rgb), stars, lamps, nut, edge, soft }));

    function lightAt(hour) {
        const next = Math.max(1, DAY.findIndex(row => row.hour >= hour)), a = DAY[next - 1], b = DAY[next], t = (hour - a.hour) / (b.hour - a.hour), soft = t * t * (3 - 2 * t);
        const light = {};
        for (const key of Object.keys(a)) light[key] = mix(a[key], b[key], soft);
        return light;
    }

    /* ── Shaders ─────────────────────────────────────────────────────────────── */
    const HEAD = `#version 300 es
precision highp float;
uniform vec2 uView; uniform float uPixel, uTime;
float hash(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float slope(vec2 i, vec2 f) { float a = hash(i) * 6.28318; return dot(vec2(cos(a), sin(a)), f); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); return 0.5 + 0.82 * mix(mix(slope(i, f), slope(i + vec2(1, 0), f - vec2(1, 0)), u.x), mix(slope(i + vec2(0, 1), f - vec2(0, 1)), slope(i + vec2(1, 1), f - vec2(1, 1)), u.x), u.y); }
float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
`;
    // Two pictures at once. paint: colour · nature: gold leaf, wet ink, own light.
    const OUT = `layout(location = 0) out vec4 paint; layout(location = 1) out vec4 nature;
void lay(vec3 colour, vec3 kind, float a) { paint = vec4(colour * a, a); nature = vec4(kind * a, a); }
`;
    // A band of the picture: x over the whole width, y from uBand.x to uBand.y, in units from the top left corner.
    const BAND = `#version 300 es
precision highp float;
uniform vec2 uView, uBand; out vec2 vAt;
void main() { vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1); vAt = vec2(c.x * uView.x, mix(uBand.x, uBand.y, c.y)); gl_Position = vec4(vAt.x / uView.x * 2.0 - 1.0, 1.0 - vAt.y / uView.y * 2.0, 0.0, 1.0); }`;

    // The painted sky: long strokes of one brush, ragged where the brush ran dry.
    const SKY = HEAD + OUT + `
uniform vec3 uSky[2]; uniform float uEdge, uSoft; in vec2 vAt;
void main() {
    float stroke = noise(vec2(vAt.x * 0.0035, vAt.y * 0.11)), hair = noise(vec2(vAt.x * 0.012 + 9.0, vAt.y * 0.62));
    float edge = uEdge + (noise(vec2(vAt.x * 0.006, 2.0)) - 0.5) * 34.0 + (stroke - 0.5) * 30.0;
    float a = smoothstep(edge + 5.0 + uSoft * 0.7, edge - 5.0 - uSoft * 0.7, vAt.y + (hair - 0.5) * (10.0 + uSoft * 0.75));
    float left = smoothstep(-0.3, 0.5, hair + (vAt.y - uEdge * 0.4) / uEdge);
    vec3 c = mix(uSky[0], uSky[1], smoothstep(0.30, 1.0, vAt.y / (uEdge + uSoft * 0.5) + (stroke - 0.5) * 0.28));
    c *= 0.93 + 0.14 * stroke + 0.07 * (hair - 0.5);
    lay(c, vec3(0), a * (0.95 + 0.05 * left));
}`;

    // The ground line and the Nile below it: a blue ground with rows of black waves drawn by hand.
    const RIVER = HEAD + OUT + `
uniform float uGround, uTop, uFlow, uSwell, uGlint; uniform vec4 uDip[4]; uniform float uGlow; in vec2 vAt;
float wave(vec2 p, float row, float way) {
    float wide = 30.0 + 5.0 * hash(vec2(row, 3.0)), x = (p.x + way + noise(vec2(p.x * 0.02, row * 7.0)) * 10.0) / wide;
    return (abs(fract(x) - 0.5) * 2.0 - 0.5) * (6.4 + 3.4 * uSwell) + (noise(vec2(p.x * 0.011, row * 3.0 + uTime * 0.10)) - 0.5) * 7.0;
}
void main() {
    float wob = noise(vec2(vAt.x * 0.02, 1.0)) - 0.5, y = vAt.y - uGround - wob * 2.4;
    // Two lines of red ochre with yellow between them.
    float wide = 0.75 + 0.5 * noise(vec2(vAt.x * 0.05, 5.0));
    float red = max(smoothstep(2.0 * wide + 0.8, 2.0 * wide - 0.8, abs(y)), smoothstep(1.5 * wide + 0.8, 1.5 * wide - 0.8, abs(y - 11.0)));
    float yellow = smoothstep(0.0, 1.5, y) * smoothstep(11.0, 9.5, y) * (0.78 + 0.22 * noise(vAt * vec2(0.03, 0.4)));
    float top = uTop + (noise(vec2(vAt.x * 0.013, 4.0)) - 0.5) * 9.0 + sin(vAt.x * 0.021 + uTime * 0.8) * (1.5 + 2.0 * uSwell);
    float deep = vAt.y - top, water = smoothstep(-1.2, 1.2, deep);
    if (water <= 0.0) { lay(mix(vec3(0.80, 0.55, 0.20), vec3(0.50, 0.14, 0.09), red), vec3(0), max(red, yellow)); return; }
    float stroke = noise(vec2(vAt.x * 0.006 + 3.0, vAt.y * 0.09));
    vec3 c = mix(vec3(0.20, 0.44, 0.74), vec3(0.11, 0.27, 0.60), smoothstep(0.0, 150.0, deep)) * (0.90 + 0.20 * stroke);
    float row = floor(deep / 15.0), ink = 0.0, light = 0.0;
    for (float k = -1.0; k < 2.0; k += 1.0) {
        float r = row + k; if (r < 0.0) continue;
        float way = (mod(r, 2.0) < 0.5 ? 1.0 : -0.6) * uFlow * (0.8 + 0.35 * hash(vec2(r, 8.0))) + r * 13.0;
        float d = abs(deep - (r + 0.5) * 15.0 - wave(vAt, r, way));
        float pen = 1.25 + 0.75 * noise(vec2(vAt.x * 0.04 + r * 9.0, 2.0));
        ink = max(ink, smoothstep(pen + 0.8, pen - 0.6, d));
    }
    for (int i = 0; i < 4; i++) {        // rings around everything that dips into the water
        vec4 q = uDip[i]; if (q.w <= 0.0) continue;
        float far = length((vAt - q.xy) * vec2(1.0, 3.2)), ring = abs(far - q.z);
        light = max(light, smoothstep(2.8, 1.2, ring) * q.w);
    }
    light = max(light, smoothstep(3.4, 1.8, abs(deep - 1.5)) * 0.8);
    c = mix(c, vec3(0.05, 0.07, 0.20), ink * 0.82);
    c = mix(c, vec3(0.93, 0.90, 0.80), light * 0.85);
    float gold = ink * uGlow * smoothstep(150.0, 20.0, abs(vAt.x - uGlint) + (noise(vAt * 0.03 + uTime * 0.3) - 0.5) * 160.0);
    c = mix(c, vec3(0.94, 0.72, 0.24), gold);
    lay(c, vec3(gold, 0.0, gold * 0.5), water * 0.97);
}`;

    const FIGURE_V = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aAt; layout(location = 1) in vec2 aUv; layout(location = 2) in vec2 aIn; layout(location = 3) in vec4 aColor; layout(location = 4) in vec4 aHow;
uniform vec2 uView; out vec2 vUv, vIn; out vec4 vColor, vHow;
void main() { vUv = aUv; vIn = aIn; vColor = aColor; vHow = aHow; gl_Position = vec4(aAt.x / uView.x * 2.0 - 1.0, 1.0 - aAt.y / uView.y * 2.0, 0.0, 1.0); }`;
    // aHow: gold (1) or silver (2) leaf, wet ink, own light, how much of it is already drawn.
    const FIGURE = HEAD + OUT + `
uniform sampler2D uPicture; in vec2 vUv, vIn; in vec4 vColor, vHow;
void main() {
    vec4 p = texture(uPicture, vUv, -0.6);
    float a = p.a * vColor.a;
    if (vHow.w < 0.999) {
        float order = vIn.y * 0.62 + vIn.x * 0.30 + noise(vIn * 7.0 + vColor.xy * 40.0) * 0.10;
        a *= smoothstep(order - 0.02, order + 0.05, vHow.w * 1.08);
    }
    if (a < 0.004) discard;
    vec3 c = p.rgb / p.a * vColor.rgb;
    float leaf = vHow.x > 1.5 ? smoothstep(0.16, 0.05, max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b))) * smoothstep(0.40, 0.62, lum(c)) * 0.8
        : smoothstep(0.28, 0.44, c.r - c.b) * smoothstep(0.38, 0.32, c.r - c.g) * smoothstep(0.50, 0.70, c.r) * vHow.x;
    lay(c, vec3(leaf, vHow.y, vHow.z), a);
}`;

    // The sheet and everything painted on it, seen in the light of the hour.
    const SHEET = HEAD + `
uniform sampler2D uPaint, uNature, uSheet; uniform vec3 uLight[2]; uniform vec4 uLamp[5], uBlot[3]; uniform vec3 uPointer; uniform float uSweep, uShown, uShine, uNight; in vec2 vAt; out vec4 color;
void main() {
    vec2 p = vAt, uv = p / 1000.0;
    // The same tile twice, shifted and mirrored, so that nobody finds its repetition.
    float other = smoothstep(0.42, 0.60, noise(p * 0.0024 + 3.0));
    vec2 uv2 = vec2(0.37 - uv.x, uv.y + 0.53);
    vec3 sheet = mix(texture(uSheet, uv, -0.4).rgb, texture(uSheet, uv2, -0.4).rgb, other);
    sheet = mix(vec3(lum(sheet)), sheet, 0.84) * vec3(1.03, 1.045, 1.05);
    float calm = lum(mix(textureLod(uSheet, uv, 5.0).rgb, textureLod(uSheet, uv2, 5.0).rgb, other)), fibre = lum(sheet) - calm;
    float age = noise(p * 0.0016 + 11.0) * 0.6 + noise(p * 0.0051 + 5.0) * 0.4;
    sheet *= mix(vec3(0.90, 0.84, 0.74), vec3(1.06, 1.05, 1.03), smoothstep(0.30, 0.68, age));
    // Rubbed spots, thread by thread, and fine cracks in the paint.
    float rub = noise(p * 0.0068 + 21.0) * 0.55 + noise(p * 0.027 + 2.0) * 0.45;
    float crack = abs(noise(p * vec2(0.012, 0.017) + noise(p * 0.03) * 0.7) - 0.5), split = smoothstep(0.0075, 0.0020, crack) * smoothstep(0.46, 0.60, rub);
    float gone = clamp(smoothstep(0.055, 0.19, -fibre * 1.15 + (rub - 0.52) * 0.40) * 0.72 + split * 0.55, 0.0, 0.88);

    vec4 paint = texture(uPaint, p / uView * vec2(1.0, -1.0) + vec2(0.0, 1.0)), nature = texture(uNature, p / uView * vec2(1.0, -1.0) + vec2(0.0, 1.0));
    float a = paint.a; vec3 c = a > 0.003 ? paint.rgb / a : vec3(0); vec3 kind = a > 0.003 ? nature.rgb / a : vec3(0);
    float wet = clamp(kind.y, 0.0, 1.0), own = clamp(kind.z, 0.0, 1.0), leaf = clamp(kind.x, 0.0, 1.0);
    // When the sheet is opened, the colours come out of the fibres.
    float show = smoothstep(0.0, 0.22, uShown * 1.25 - (noise(p * vec2(0.004, 0.012)) * 0.55 + noise(p * vec2(0.05, 0.016)) * 0.2 + 0.25 * length(p / uView - 0.5)));
    a *= (1.0 - gone * (1.0 - 0.8 * wet) * (1.0 - 0.4 * leaf)) * show;
    c *= 1.0 + fibre * (0.95 - 0.6 * wet);

    vec3 light = mix(uLight[0], uLight[1], smoothstep(0.05, 0.80, p.y / uView.y));
    vec2 rim = min(p, uView - p); float border = min(rim.x, rim.y);
    light *= 1.0 - (0.16 + 0.16 * uNight) * exp(-border / 90.0);
    float warm = 0.0;
    for (int i = 0; i < 5; i++) { vec4 l = uLamp[i]; if (l.w > 0.0) { float d = length(p - l.xy) / l.z; warm += l.w * (0.62 * exp(-d * d * 3.2) + 0.38 * exp(-d * 2.1)); } }
    light += vec3(0.80, 0.50, 0.21) * warm * (0.34 + 0.66 * uNight);
    light = min(light, vec3(1.14, 1.04, 0.94));

    // Ink spreads along the fibres and dries.
    vec3 shineOf = vec3(0);
    for (int i = 0; i < 3; i++) {
        vec4 b = uBlot[i]; if (b.w <= 0.0) continue;
        vec2 q = p - b.xy; float far = length(q), turn = atan(q.y, q.x);
        vec2 round = vec2(cos(turn), sin(turn));
        float finger = noise(round * 1.7 + b.xy * 0.01) * 0.52 + noise(round * 4.6 + b.yx * 0.01) * 0.30;
        float along = (noise(vec2(p.x * 0.010, p.y * 0.42)) - 0.5) * 0.40 * exp(-abs(q.y) / b.z) + (noise(vec2(p.x * 0.42, p.y * 0.010)) - 0.5) * 0.30 * exp(-abs(q.x) / b.z);
        float reach = b.z * (0.34 + finger + along), inside = smoothstep(reach + 1.6, reach - 1.6, far), halo = smoothstep(reach * 1.28 + 14.0, reach, far);
        float dry = 1.0 - b.w;
        vec3 inkc = mix(vec3(0.035, 0.045, 0.13), vec3(0.30, 0.22, 0.22), dry * 0.7);
        float cover = max(inside * (0.97 - 0.12 * smoothstep(0.0, 0.10, -fibre)), halo * 0.35) * smoothstep(0.0, 0.35, b.w);
        c = mix(c * a, inkc, cover) / max(mix(a, 1.0, cover), 0.001); a = mix(a, 1.0, cover); leaf *= 1.0 - cover; own *= 1.0 - cover; wet *= 1.0 - cover;
        // Wet ink is a flat puddle: one soft reflection of the light, and a rim.
        float body = b.z * (0.34 + finger), gloss = smoothstep(0.50, 0.80, noise(p * vec2(0.010, 0.021) + b.xy)) * smoothstep(body, body * 0.55, far);
        shineOf += (vec3(0.20, 0.23, 0.33) * gloss + vec3(0.20, 0.23, 0.33) * smoothstep(9.0, 0.0, abs(far - body * 0.90)) * smoothstep(0.35, 0.95, dot(round, vec2(-0.55, -0.83)))) * b.w * b.w * cover;
    }

    vec3 col = mix(sheet, c, a) * light;
    // Gold and silver leaf: creased, brighter towards the pointer, and now and then a slow gleam crosses the sheet.
    if (leaf > 0.01) {
        float crease = noise(p * 0.043) * 0.45 + noise(p * 0.12 + 4.0) * 0.33 + noise(p * 0.33 + 8.0) * 0.22;
        float sweep = exp(-pow((p.x * 0.86 + p.y * 0.5 - uSweep + (crease - 0.5) * 300.0) / 86.0, 2.0)), near = uPointer.z * exp(-dot(p - uPointer.xy, p - uPointer.xy) / 78000.0);
        vec3 shine = mix(vec3(1.0), c / max(max(c.r, c.g), max(c.b, 0.01)), 0.55);
        vec3 metal = c * light * (0.80 + 0.46 * crease) + shine * light * (pow(crease, 3.0) * 0.34 + (sweep * 0.46 + near * smoothstep(0.38, 0.72, crease) * 0.85 + uShine * 0.45 * smoothstep(0.35, 0.7, crease)) * (0.55 + 0.45 * lum(light)));
        col = mix(col, metal, leaf * a);
    }
    col = mix(col, c * (0.96 + 0.10 * fibre), own * a);
    col += shineOf * light + vec3(0.55, 0.60, 0.75) * wet * a * smoothstep(0.55, 0.85, noise(p * 0.05)) * 0.16 * light;
    // Loose light of the lamps in the air above the sheet.
    col += vec3(1.0, 0.55, 0.18) * warm * warm * 0.05 * uNight;
    color = vec4(col, 1.0);
}`;

    /* ── Painter ─────────────────────────────────────────────────────────────── */
    function create(gl, data, pictures) {
        const parallel = gl.getExtension('KHR_parallel_shader_compile'), programs = {}, textures = {};
        const white = gl.createVertexArray(), vao = gl.createVertexArray(), buffer = gl.createBuffer(), canvas = gl.createFramebuffer();
        const store = new Float32Array(MOST * FLOATS);
        const view = { w: 1, h: 1, unit: 1, wide: 1, high: 1 };
        let used = 0, count = 0, env = null;

        function shader(kind, source) { const item = gl.createShader(kind); gl.shaderSource(item, source); gl.compileShader(item); return item; }
        for (const [name, vertex, fragment] of [['sky', BAND, SKY], ['river', BAND, RIVER], ['figure', FIGURE_V, FIGURE], ['sheet', BAND, SHEET]]) {
            const program = gl.createProgram(), parts = [shader(gl.VERTEX_SHADER, vertex), shader(gl.FRAGMENT_SHADER, fragment)];
            parts.forEach(part => gl.attachShader(program, part));
            gl.linkProgram(program);
            programs[name] = { program, parts, at: {} };
        }
        async function compile() {
            for (const [name, entry] of Object.entries(programs)) {
                while (parallel && !gl.isContextLost() && !gl.getProgramParameter(entry.program, parallel.COMPLETION_STATUS_KHR)) await new Promise(done => setTimeout(done, 16));
                if (!gl.getProgramParameter(entry.program, gl.LINK_STATUS)) throw new Error('papyrus ' + name + ': ' + (gl.getProgramInfoLog(entry.program) || '') + entry.parts.map(part => gl.getShaderInfoLog(part) || '').join(' '));
                const many = gl.getProgramParameter(entry.program, gl.ACTIVE_UNIFORMS);
                for (let i = 0; i < many; i++) { const info = gl.getActiveUniform(entry.program, i); entry.at[info.name.replace('[0]', '')] = [gl.getUniformLocation(entry.program, info.name), info.type]; }
                entry.parts.forEach(part => gl.deleteShader(part));
            }
        }

        function texture(name, image, wrap) {
            const item = textures[name] || (textures[name] = gl.createTexture());
            gl.bindTexture(gl.TEXTURE_2D, item);
            if (image.data === null) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, image.width, image.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
            else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, image.data === null ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR);
            if (image.data !== null) gl.generateMipmap(gl.TEXTURE_2D);
            return item;
        }
        texture('sheet', pictures.sheet, gl.REPEAT);
        texture('atlas', pictures.atlas, gl.CLAMP_TO_EDGE);
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, store.byteLength, gl.DYNAMIC_DRAW);
        [[0, 2, 0], [1, 2, 2], [2, 2, 4], [3, 4, 6], [4, 4, 10]].forEach(([at, size, from]) => { gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, size, gl.FLOAT, false, FLOATS * 4, from * 4); });
        gl.bindVertexArray(null);
        gl.disable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

        const SETTERS = { [gl.FLOAT_VEC2]: 'uniform2fv', [gl.FLOAT_VEC3]: 'uniform3fv', [gl.FLOAT_VEC4]: 'uniform4fv' };
        function use(name, values, images) {
            const entry = programs[name];
            gl.useProgram(entry.program);
            const all = { uView: [view.w, view.h], uPixel: 1 / view.unit, uTime: env.time, ...values };
            for (const [key, value] of Object.entries(all)) {
                const at = entry.at[key];
                if (!at) continue;
                if (at[1] === gl.FLOAT && !Array.isArray(value)) gl.uniform1f(at[0], value);
                else gl[SETTERS[at[1]]](at[0], Array.isArray(value[0]) ? value.flat() : value);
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
            use('figure', {}, { uPicture: 'atlas' });
            gl.bindVertexArray(vao);
            gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, store.subarray(0, used));
            gl.drawArrays(gl.TRIANGLES, 0, count);
            used = count = 0;
        }
        const INNER = [[0, 0], [1, 0], [0, 1], [1, 1]];
        /* Two triangles. Each corner: x, y, u, v in the atlas (pixels). */
        function quad(corners, look) {
            if (count + 6 > MOST) flush();
            const { color = [1, 1, 1], alpha = 1, gold = 0, wet = 0, glow = 0, drawn = 1 } = look || {}, [aw, ah] = data.atlas;
            for (const i of [0, 1, 2, 2, 1, 3]) {
                const c = corners[i];
                store[used++] = c[0]; store[used++] = c[1]; store[used++] = c[2] / aw; store[used++] = c[3] / ah;
                store[used++] = INNER[i][0]; store[used++] = INNER[i][1];
                store[used++] = color[0]; store[used++] = color[1]; store[used++] = color[2]; store[used++] = alpha;
                store[used++] = gold; store[used++] = wet; store[used++] = glow; store[used++] = drawn;
            }
            count += 6;
        }
        /* A picture of the atlas. (x, y) is its pivot, given as a share of the picture: by default the middle of its lower edge.
           `scale`: units per pixel of the atlas. `sink`: share of its height that is hidden below the water. */
        function sprite(name, x, y, scale, look = {}) {
            const box = data.sprites[name];
            if (!box) return;
            const [sx, sy, sw, sh] = box, w = sw * scale * (look.stretch || 1), h = sh * scale, px = look.px === undefined ? 0.5 : look.px, py = look.py === undefined ? 1 : look.py;
            const turn = look.turn || 0, c = Math.cos(turn), s = Math.sin(turn), end = 1 - (look.sink || 0), corners = [];
            for (let i = 0; i < 4; i++) {
                const right = i & 1, down = (i >> 1) * end, dx = (right - px) * w * (look.flip ? -1 : 1) + (look.lean || 0) * (py - down) * h, dy = (down - py) * h;
                corners.push([x + dx * c - dy * s, y + dx * s + dy * c, sx + (right ? sw - 0.5 : 0.5), sy + (i >> 1 ? sh * end - 0.5 : 0.5)]);
            }
            quad(corners, look);
        }
        /* A picture that bends: like a stalk in the wind it stands firm at its foot and leans more towards the tip. */
        function stalk(name, x, y, scale, lean, look = {}) {
            const box = data.sprites[name];
            if (!box) return;
            const [sx, sy, sw, sh] = box, rows = 6, w = sw * scale, h = sh * scale;
            let above = null;
            for (let r = 0; r <= rows; r++) {
                const t = r / rows, up = 1 - t, shift = lean * h * up * up, row = [0, 1].map(side => [x + (side - 0.5) * w * (look.flip ? -1 : 1) + shift, y - up * h * (1 - lean * lean * up * 0.4), sx + side * sw, sy + t * sh]);
                if (above) quad([above[0], above[1], row[0], row[1]], look);
                above = row;
            }
        }
        function line(x1, y1, x2, y2, width, look) {
            const box = data.sprites.line, dx = x2 - x1, dy = y2 - y1, size = Math.hypot(dx, dy) || 1, nx = -dy / size * width / 2, ny = dx / size * width / 2;
            const u0 = box[0] + 2, u1 = box[0] + box[2] - 2, v0 = box[1] + 0.5, v1 = box[1] + box[3] - 0.5;
            quad([[x1 + nx, y1 + ny, u0, v0], [x2 + nx, y2 + ny, u1, v0], [x1 - nx, y1 - ny, u0, v1], [x2 - nx, y2 - ny, u1, v1]], look);
        }
        const fill = (list, many) => Array.from({ length: many }, (_, i) => list[i] || [0, 0, 1, 0]);

        return {
            compile, data, view, sprite, stalk, line, quad, flush,
            size: name => data.sprites[name] || [0, 0, 0, 0],
            resize(width, height, unit) {
                view.unit = unit; view.wide = width; view.high = height; view.w = width / unit; view.h = height / unit;
                gl.bindFramebuffer(gl.FRAMEBUFFER, canvas);
                ['paint', 'nature'].forEach((name, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, texture(name, { width, height, data: null }, gl.CLAMP_TO_EDGE), 0));
                gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
                gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            },
            begin(next) {
                env = next; used = count = 0;
                gl.bindFramebuffer(gl.FRAMEBUFFER, canvas);
                gl.viewport(0, 0, view.wide, view.high);
                gl.clearColor(0, 0, 0, 0);
                gl.clear(gl.COLOR_BUFFER_BIT);
            },
            sky(from) { const { light } = env; band('sky', from, light.edge + light.soft * 1.7 + 70, { uSky: light.sky, uEdge: light.edge, uSoft: light.soft }); },
            river(ground, more) { band('river', ground - 8, view.h, { uGround: ground, uTop: ground + 26, ...more, uDip: fill(more.uDip, 4) }); },
            /* Lays the paint on the sheet. */
            finish(more) {
                flush();
                gl.bindFramebuffer(gl.FRAMEBUFFER, null);
                gl.viewport(0, 0, view.wide, view.high);
                gl.disable(gl.BLEND);
                band('sheet', 0, view.h, { uLight: env.light.light, ...more, uLamp: fill(more.uLamp, 5), uBlot: fill(more.uBlot, 3) }, { uPaint: 'paint', uNature: 'nature', uSheet: 'sheet' });
                gl.enable(gl.BLEND);
            },
            dispose() { gl.deleteVertexArray(white); gl.deleteVertexArray(vao); gl.deleteBuffer(buffer); gl.deleteFramebuffer(canvas); Object.values(textures).forEach(item => gl.deleteTexture(item)); Object.values(programs).forEach(entry => gl.deleteProgram(entry.program)); }
        };
    }

    window.AuraPapyrusWorld = { create, lightAt };
})();
