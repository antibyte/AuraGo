/* The device of the Retro CRT chat theme: housing, glossy lip and a tube with real phosphor, drawn with WebGL2 on one canvas.
   A beam writes lines of light into a buffer, the phosphor keeps them for a while, bloom and glass follow, and the lip mirrors
   the picture. Knows how things look; what happens when is up to crt-scene.js. All sizes given to it are CSS pixels. */
(function () {
    'use strict';

    const COLS = 185, ROWS = 112, CELL = 0.5, WAVES = 4, LINES = 2600, LINE_SIZE = 8, LEVELS = 5;
    const NEAR = 0.45;

    const FULL = `#version 300 es
        void main() { gl_Position = vec4(vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0), 0.0, 1.0); }`;
    const HEAD = `#version 300 es
        precision highp float; precision highp int; precision highp sampler2D;
        `;
    const NOISE = `
        float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float noise(vec2 p) {
            vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
        }`;

    /* A line is a quad around its two ends; the pixel shader gives it the soft round profile of a beam. */
    const BEAM = `
        uniform vec2 uSize; uniform float uWide;
        out vec2 vAt; flat out vec2 vFrom; flat out vec2 vTo; flat out vec2 vLight;
        void beam(vec2 a, vec2 b, float la, float lb, float za, float zb) {
            vec2 along = b - a; float size = length(along);
            along = size > 0.001 ? along / size : vec2(1.0, 0.0);
            vec2 aside = vec2(-along.y, along.x), corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
            vFrom = a; vTo = b; vLight = vec2(la, lb);
            vAt = (corner.x < 0.0 ? a : b) + (along * corner.x + aside * corner.y) * (uWide * 3.0);
            gl_Position = la + lb < 0.004 ? vec4(2.0, 2.0, 0.0, 1.0) : vec4(vAt / uSize * vec2(2.0, -2.0) + vec2(-1.0, 1.0), corner.x < 0.0 ? za : zb, 1.0);
        }`;
    const BEAM_FRAGMENT = HEAD + `
        uniform float uWide;
        in vec2 vAt; flat in vec2 vFrom; flat in vec2 vTo; flat in vec2 vLight; out vec4 color;
        void main() {
            vec2 a = vAt - vFrom, b = vTo - vFrom;
            float t = clamp(dot(a, b) / max(dot(b, b), 1e-6), 0.0, 1.0), d = length(a - b * t) / uWide;
            color = vec4(mix(vLight.x, vLight.y, t) * exp(-d * d * 0.5));
        }`;

    /* The land: one height per crossing in a ring of rows. The camera stands above a valley and looks along it. */
    const LAND = `
        uniform highp sampler2D uHeight; uniform vec4 uCam; uniform vec2 uCenter; uniform int uRow; uniform vec4 uWave[${WAVES}];
        const int COLS = ${COLS}, ROWS = ${ROWS}; const float CELL = ${CELL.toFixed(2)};
        float swell(vec3 p, out float light) {
            float lift = 0.0; light = 0.0;
            for (int i = 0; i < ${WAVES}; i++) {
                vec4 w = uWave[i];
                if (w.z <= 0.0) continue;
                float away = (w.x < 0.5 ? p.z : length(p.xz - vec2(0.0, 9.0)) ) - w.y, g = exp(-away * away / (w.w * w.w)) * w.z;
                light += g; lift += g * 0.22;
            }
            return lift;
        }
        vec4 node(int column, int row) {
            float h = texelFetch(uHeight, ivec2(column, (uRow + row) % ROWS), 0).r, light;
            vec3 p = vec3(float(column - COLS / 2) * CELL, h, float(row) * CELL - uCam.w);
            p.y += swell(p, light);
            return vec4(p, light);
        }
        float high(int column, int row) { return texelFetch(uHeight, ivec2(clamp(column, 0, COLS - 1), (uRow + clamp(row, 0, ROWS - 1)) % ROWS), 0).r; }
        float relief(int column, int row) {
            float h = high(column, row), side = high(column + 1, row) - high(column - 1, row), away = high(column, row + 1) - high(column, row - 1);
            float crest = h - 0.25 * (high(column + 2, row) + high(column - 2, row) + high(column, row + 2) + high(column, row - 2));
            vec3 n = normalize(vec3(-side, 2.0 * CELL, -away));
            return 0.16 + 1.25 * pow(max(0.0, dot(n, normalize(vec3(-0.72, 0.50, -0.48)))), 1.5) + 1.5 * smoothstep(0.10, 0.75, crest);
        }
        vec2 project(vec3 p) { return uCenter + uCam.x * vec2(p.x, uCam.y - p.y) / p.z; }
        float depth(float z) { return 1.0 - 2.0 * ${NEAR.toFixed(2)} / z; }`;
    const FILL_VERTEX = HEAD + `
        uniform vec2 uSize;` + LAND + `
        void main() {
            int cell = gl_VertexID / 6, k = gl_VertexID % 6, column = cell % (COLS - 1), row = cell / (COLS - 1);
            ivec2 o = k == 0 ? ivec2(0) : k == 1 || k == 3 ? ivec2(1, 0) : k == 2 || k == 5 ? ivec2(0, 1) : ivec2(1);
            vec3 p = node(column + o.x, row + o.y).xyz;
            float z = max(p.z, 0.02);
            vec2 px = uCenter * z + uCam.x * vec2(p.x, uCam.y - p.y);
            gl_Position = vec4(px / uSize * vec2(2.0, -2.0) + vec2(-z, z), z - 2.0 * ${NEAR.toFixed(2)}, z);
        }`;
    const DARK_FRAGMENT = HEAD + `out vec4 color; void main() { color = vec4(0.0); }`;
    const LAND_VERTEX = HEAD + LAND + BEAM + `
        uniform float uScale;
        void main() {
            int cells = (COLS - 1) * (ROWS - 1), cell = gl_InstanceID % cells, kind = gl_InstanceID / cells, column = cell % (COLS - 1), row = cell / (COLS - 1);
            vec4 a = node(column + (kind == 2 ? 1 : 0), row), b = kind == 0 ? node(column + 1, row) : node(column, row + 1);
            float high = max(a.y, b.y), hill = smoothstep(0.05, 0.8, high);
            // The plain has wide meshes, only the hills are woven finely. ROWS is even, so the ring keeps odd and even apart.
            float weave = kind == 2 || (((kind == 0 ? uRow + row : column) & 1) == 1) ? hill : 1.0;
            if (max(a.z, b.z) < ${NEAR.toFixed(2)} + 0.02 || weave <= 0.0) { gl_Position = vec4(2.0, 2.0, 0.0, 1.0); vLight = vec2(0.0); return; }
            if (a.z < ${NEAR.toFixed(2)}) a = mix(a, b, (${NEAR.toFixed(2)} - a.z) / (b.z - a.z));
            if (b.z < ${NEAR.toFixed(2)}) b = mix(b, a, (${NEAR.toFixed(2)} - b.z) / (a.z - b.z));
            // Lines that run together on the glass fade before they flicker.
            vec2 here = project(a.xyz), next = project(node(column + (kind == 0 ? 0 : 1), row + (kind == 0 ? 1 : 0)).xyz), way = project(b.xyz) - here;
            float gap = abs(way.x * (next.y - here.y) - way.y * (next.x - here.x)) / max(length(way), 0.5) / uScale;
            float calm = mix(smoothstep(1.2, 6.0, gap), smoothstep(-2.0, 9.0, gap), smoothstep(0.5, 2.6, high));
            vec2 far = 1.0 - smoothstep(vec2(float(ROWS) * CELL * 0.80), vec2(float(ROWS) * CELL - 1.4), vec2(a.z, b.z));
            vec2 close = smoothstep(vec2(0.4), vec2(3.0), vec2(a.z, b.z));
            vec2 rise = (0.10 + vec2(a.y, b.y) * 0.050) * vec2(relief(column + (kind == 2 ? 1 : 0), row), kind == 0 ? relief(column + 1, row) : relief(column, row + 1));
            vec2 light = (mix(vec2(0.34), rise, hill) * calm * far * close * (kind == 2 ? 0.45 : 1.0) + vec2(a.w, b.w) * 0.8 * far) * weave;
            beam(project(a.xyz), project(b.xyz), light.x, light.y, depth(a.z) - 0.0006, depth(b.z) - 0.0006);
        }`;

    /* Planet: circles of a unit sphere, turned and lit from the upper left. */
    const PLANET_VERTEX = HEAD + `
        layout(location = 0) in vec3 aFrom; layout(location = 1) in vec3 aTo; layout(location = 2) in float aLight;
        uniform mat3 uTurn; uniform vec3 uPlace; uniform vec3 uGlow;` + BEAM + `
        float lit(vec3 n) {
            float day = max(0.0, dot(n, normalize(vec3(-0.62, 0.62, 0.30)))), scan = exp(-pow((n.y - uGlow.y) * 5.0, 2.0)) * uGlow.z;
            return smoothstep(-0.02, 0.22, n.z) * (0.007 + 0.80 * pow(day, 2.1) + scan * 1.2 + uGlow.x * 0.30);
        }
        void main() {
            vec3 a = uTurn * aFrom, b = uTurn * aTo;
            beam(uPlace.xy + a.xy * vec2(1.0, -1.0) * uPlace.z, uPlace.xy + b.xy * vec2(1.0, -1.0) * uPlace.z, lit(a) * aLight, lit(b) * aLight, 0.0, 0.0);
        }`;
    const DISC_VERTEX = HEAD + `
        uniform vec3 uPlace; uniform vec2 uSize; out vec2 vDisc;
        void main() { vDisc = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0; gl_Position = vec4((uPlace.xy + vDisc * uPlace.z) / uSize * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0); }`;
    const DISC_FRAGMENT = HEAD + `in vec2 vDisc; out vec4 color; void main() { if (dot(vDisc, vDisc) > 1.0) discard; color = vec4(0.0); }`;

    /* Everything else: lines on the glass in pixels, or things standing in the valley. */
    const FREE_VERTEX = HEAD + `
        layout(location = 0) in vec3 aFrom; layout(location = 1) in vec3 aTo; layout(location = 2) in vec2 aLight;
        uniform vec4 uCam; uniform vec2 uCenter; uniform bool uWorld; uniform float uScale;` + BEAM + `
        vec2 place(vec3 p) { return uWorld ? uCenter + uCam.x * vec2(p.x, uCam.y - p.y) / p.z : p.xy * uScale; }
        void main() {
            float za = uWorld ? 1.0 - 2.0 * ${NEAR.toFixed(2)} / aFrom.z : -0.9, zb = uWorld ? 1.0 - 2.0 * ${NEAR.toFixed(2)} / aTo.z : -0.9;
            beam(place(aFrom), place(aTo), aLight.x, aLight.y, za, zb);
        }`;

    /* A soft shadow behind a figure, so that it stands out from the lines of the land. */
    const SHADE_VERTEX = HEAD + `
        uniform vec4 uPlace; uniform vec2 uSize; out vec2 vDisc;
        void main() { vDisc = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0; gl_Position = vec4((uPlace.xy + vDisc * uPlace.zw) / uSize * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0); }`;
    const SHADE_FRAGMENT = HEAD + `in vec2 vDisc; uniform float uPower; out vec4 color; void main() { color = vec4(1.0 - uPower * smoothstep(1.0, 0.45, 1.0 - max(0.0, 1.0 - length(vDisc)))); }`;

    /* Phosphor: red holds the fast light, green the long faint tail. */
    const STORE_FRAGMENT = HEAD + `
        uniform sampler2D uBeam, uLast; uniform vec2 uDecay; out vec4 color;
        void main() {
            ivec2 at = ivec2(gl_FragCoord.xy); float now = texelFetch(uBeam, at, 0).r; vec2 was = texelFetch(uLast, at, 0).rg * uDecay;
            color = vec4(max(now, was.r - 0.002), max(min(now, 1.6), was.g - 0.0015), 0.0, 1.0);
        }`;
    const DOWN_FRAGMENT = HEAD + `
        uniform sampler2D uFrom; uniform vec2 uStep; uniform bool uFirst; out vec4 color;
        float tap(vec2 uv) { vec2 v = texture(uFrom, uv).rg; return uFirst ? v.r + v.g * 0.22 : v.r; }
        void main() {
            vec2 uv = gl_FragCoord.xy * 2.0 * uStep;
            float s = tap(uv) * 4.0 + tap(uv + uStep) + tap(uv - uStep) + tap(uv + vec2(uStep.x, -uStep.y)) + tap(uv + vec2(-uStep.x, uStep.y));
            color = vec4(s / 8.0);
        }`;
    const UP_FRAGMENT = HEAD + `
        uniform sampler2D uFrom; uniform vec2 uStep; uniform float uGain; out vec4 color;
        void main() {
            vec2 uv = gl_FragCoord.xy * 0.5 * uStep, h = uStep * 0.5;
            float s = texture(uFrom, uv + vec2(-h.x * 2.0, 0)).r + texture(uFrom, uv + vec2(h.x * 2.0, 0)).r + texture(uFrom, uv + vec2(0, h.y * 2.0)).r + texture(uFrom, uv - vec2(0, h.y * 2.0)).r
                + 2.0 * (texture(uFrom, uv + h).r + texture(uFrom, uv - h).r + texture(uFrom, uv + vec2(h.x, -h.y)).r + texture(uFrom, uv + vec2(-h.x, h.y)).r);
            color = vec4(s / 12.0 * uGain);
        }`;

    /* The outline of the glass: a round box whose sides bulge a little, as on every real tube. */
    const SHAPE = `
        uniform vec4 uGlass; uniform vec4 uForm; uniform vec2 uWindow; uniform float uDpr;
        float box(vec2 p, vec2 half_, float r) { vec2 q = abs(p) - half_ + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
        float glassEdge(vec2 at) {
            vec2 h = uGlass.zw * 0.5, p = at - uGlass.xy - h, q = p / h;
            h -= uForm.z * min(q.yx * q.yx, 1.3);
            return box(p, h, uForm.x);
        }
        vec2 slope(vec2 at) { vec2 e = vec2(1.0, 0.0); return normalize(vec2(glassEdge(at + e.xy) - glassEdge(at - e.xy), glassEdge(at + e.yx) - glassEdge(at - e.yx)) + 1e-5); }`;

    /* The moulded plastic. Its light never changes, so it is worked out once per size of the window. */
    const PLATE_FRAGMENT = HEAD + NOISE + SHAPE + `
        uniform vec4 uInlay[2]; out vec4 color;
        float grainAt(vec2 p) { return noise(p * 0.52) * 0.6 + noise(p * 1.13 + 40.0) * 0.4 + noise(p * 0.13) * 0.3; }
        void groove(inout vec2 n, inout float shade, float d, vec2 g) {
            float cut = smoothstep(1.7, 0.6, abs(d)); shade *= 1.0 - 0.80 * cut;
            n += g * (smoothstep(1.0, 2.0, d) * smoothstep(4.2, 2.0, d) - smoothstep(-1.0, -2.0, d) * smoothstep(-4.2, -2.0, d)) * 0.55;
        }
        void main() {
            vec2 at = vec2(gl_FragCoord.x, uWindow.y * uDpr - gl_FragCoord.y) / uDpr;
            float d = glassEdge(at) - uForm.y, shade = 1.0; vec2 g = slope(at), n = vec2(0.0);
            // The frame around the lip: a rounded shoulder that falls towards the glass.
            float shoulder = uForm.w;
            n -= g * 0.95 * (1.0 - smoothstep(0.0, shoulder, d)) * smoothstep(-1.0, 1.0, d);
            n += g * 0.34 * smoothstep(shoulder, shoulder + 2.0, d) * smoothstep(shoulder + 7.0, shoulder + 2.0, d);
            shade *= mix(0.62, 1.0, smoothstep(-2.0, shoulder * 1.3, d));
            for (int i = 0; i < 2; i++) {
                vec4 r = uInlay[i];
                if (r.z <= 0.0) continue;
                vec2 half_ = r.zw * 0.5, p = at - r.xy - half_, e = vec2(1.0, 0.0);
                float s = box(p, half_, 9.0);
                if (abs(s) < 6.0) groove(n, shade, s, normalize(vec2(box(p + e.xy, half_, 9.0) - box(p - e.xy, half_, 9.0), box(p + e.yx, half_, 9.0) - box(p - e.yx, half_, 9.0)) + 1e-5));
            }
            // Outer edge of the device.
            vec2 half_ = uWindow * 0.5, p = at - half_; float outer = uWindow.x < 768.0 ? 26.0 : 15.0, o = box(p, half_, outer);
            vec2 og = normalize(vec2(box(p + vec2(1, 0), half_, outer) - box(p - vec2(1, 0), half_, outer), box(p + vec2(0, 1), half_, outer) - box(p - vec2(0, 1), half_, outer)) + 1e-5);
            n += og * 0.9 * smoothstep(-6.0, 0.0, o);
            float e = 0.55 / 1.0, grain = grainAt(at);
            n += vec2(grainAt(at + vec2(e, 0.0)) - grain, grainAt(at + vec2(0.0, e)) - grain) * -0.62;
            vec3 normal = normalize(vec3(n, 1.0)), sun = normalize(vec3(-0.46, -0.62, 0.78));
            float reach = 1.0 - 0.52 * smoothstep(0.0, 1.0, length(at / uWindow * vec2(0.85, 0.75)));
            float key = max(0.0, dot(normal, sun)), shine = pow(max(0.0, dot(normal, normalize(sun + vec3(0.0, 0.0, 1.0)))), 26.0);
            vec3 base = vec3(0.064, 0.047, 0.035) * (0.93 + 0.14 * grain), light = vec3(1.0, 0.86, 0.70) * key * 1.02 * reach + vec3(0.23, 0.20, 0.18);
            vec3 c = (base * light + vec3(1.0, 0.86, 0.68) * shine * 0.030 * reach) * shade;
            c = mix(c, vec3(0.0), smoothstep(-0.7, 0.7, o));
            color = vec4(pow(c, vec3(1.0 / 2.2)), 1.0);
        }`;

    /* Glass, lip and housing come together. */
    const FINAL_FRAGMENT = HEAD + NOISE + SHAPE + `
        uniform sampler2D uStore, uPlate, uSoft, uWideGlow; uniform vec3 uInk, uHot, uDeep, uRoom;
        uniform vec4 uLane; uniform vec4 uPower; uniform vec4 uShake; uniform float uTime, uEffect; out vec4 color;
        vec2 bent(vec2 at) {                       // the picture bends with the tube
            vec2 q = (at - uGlass.xy) / uGlass.zw * 2.0 - 1.0;
            q *= 1.0 + vec2(0.020, 0.028) * dot(q, q) - 0.018;
            float turn = uShake.y * exp(-dot(q, q) * 0.4) * sin(uTime * 21.0 - length(q) * 9.0);
            q = mat2(cos(turn * 0.09), -sin(turn * 0.09), sin(turn * 0.09), cos(turn * 0.09)) * q * (1.0 + turn * 0.045);
            float band = floor(at.y / 7.0), slip = (hash(vec2(band, floor(uTime * 24.0))) - 0.5) * uShake.x;
            q.x += slip * 0.16 * step(0.35, hash(vec2(floor(at.y / 38.0), floor(uTime * 9.0) + 3.0))) + uShake.x * 0.05 * sin(at.y * 0.02 + uTime * 30.0);
            q.y += uShake.x * 0.035 * sin(uTime * 17.0);
            // Switching on: first a line, then the full height.
            q /= max(vec2(uPower.x, uPower.y), 0.001);
            return q * 0.5 + 0.5;
        }
        vec2 inside(vec2 uv) { return vec2(uv.x, 1.0 - uv.y); }
        vec3 phosphor(float light, float tail) {
            vec3 c = uInk * (1.0 - exp(-light * 1.55)) + uHot * (1.0 - exp(-max(0.0, light - 0.55) * 0.9)) * 0.62;
            return c + uInk * vec3(0.55, 0.75, 0.50) * tail;
        }
        /* The bright window of the room on the curved glass: panes, bars and something green outside. */
        float windowLight(vec2 q, out float leaf) {
            vec2 p = (q - vec2(-0.82, -0.67)) / vec2(0.22, 0.37);
            p.x += p.y * p.y * 0.26 + p.y * 0.10 - 0.06; p.y += p.x * p.x * 0.20 + p.x * 0.16;
            p.x *= 1.0 + 0.12 * p.y;
            vec2 e = 1.0 - smoothstep(vec2(0.42), vec2(0.53), abs(p));
            vec2 pane = abs(fract(p * vec2(3.0, 4.0) + 0.5 * vec2(1.0, 0.0)) - 0.5);
            float bars = (1.0 - smoothstep(0.36, 0.48, pane.x)) * (1.0 - smoothstep(0.38, 0.48, pane.y));
            // Branches move a little in front of the evening sky.
            vec2 wind = vec2(sin(uTime * 0.31) * 0.05, sin(uTime * 0.23 + 1.0) * 0.03);
            vec2 t = mat2(0.80, 0.60, -0.60, 0.80) * (p + wind);
            leaf = noise(t * 3.1 + 3.0) * 0.55 + noise(mat2(0.6, -0.8, 0.8, 0.6) * (t + wind) * 7.3) * 0.33 + noise(t * 15.0) * 0.12 + p.y * 0.50 + p.x * 0.22;
            return e.x * e.y * bars * mix(0.55, 1.0, smoothstep(-0.6, 0.5, p.y));
        }
        void main() {
            vec2 at = vec2(gl_FragCoord.x, uWindow.y * uDpr - gl_FragCoord.y) / uDpr;
            float edge = glassEdge(at), lip = uForm.y, aa = 0.75 / uDpr;
            vec3 c = vec3(0.0);
            if (edge < aa) {
                vec2 uv = bent(at), q = (at - uGlass.xy) / uGlass.zw * 2.0 - 1.0, s = inside(uv);
                float on = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
                vec2 store = texture(uStore, s).rg * on;
                float past = max(max(-uv.x, uv.x - 1.0), max(-uv.y, uv.y - 1.0));
                float near_ = texture(uSoft, s).r, wide_ = texture(uWideGlow, s).r, glow = (near_ * near_ / (near_ + 0.45) * 0.42 + wide_ * wide_ / (wide_ + 0.40) * 0.20) * exp(-max(past, 0.0) * 14.0);
                // Behind the chat the picture steps back.
                float lane = smoothstep(uLane.x - uLane.w, uLane.x + uLane.w * 0.4, at.x) * (1.0 - smoothstep(uLane.y - uLane.w * 0.4, uLane.y + uLane.w, at.x)), keep = 1.0 - uLane.z * lane;
                float lines = 0.5 + 0.5 * cos((at.y - uGlass.y) * 2.0943951), depth = uEffect * mix(0.42, 0.16, clamp(store.r, 0.0, 1.0));
                float bright = uPower.z * keep * (1.0 - depth * lines);
                c = phosphor(store.r * bright + glow * 0.55 * uPower.z * keep, store.g * 0.06 * bright + glow * 0.30 * uPower.z * keep);
                c += uDeep * (1.25 - 0.55 * dot(q, q)) * mix(1.0, 0.72, uEffect * lines) * (0.4 + 0.6 * uPower.z);
                c += uInk * uPower.w * exp(-abs(at.y - uGlass.y - uGlass.w * 0.5) * mix(0.9, 0.02, uPower.y)) * smoothstep(1.02, 0.7, abs(q.x) / max(uPower.x, 0.01));
                c *= 1.0 + (hash(gl_FragCoord.xy + fract(uTime) * 91.0) - 0.5) * 0.10 * uEffect;
                c *= mix(0.30, 1.0, smoothstep(0.0, -46.0, edge)) * (1.0 - 0.34 * smoothstep(0.7, 2.0, dot(q, q)));
                float leaf, w = windowLight(q, leaf);
                c += uRoom * w * mix(vec3(1.0), vec3(0.10, 0.09, 0.06), smoothstep(0.42, 0.74, leaf)) * mix(vec3(0.92, 0.98, 1.12), vec3(1.10, 0.95, 0.78), smoothstep(-0.95, -0.35, q.y)) * 1.15 * keep;
                c += uRoom * 0.03 * exp(-pow(length(q - vec2(0.86, -0.90)) * 5.5, 2.0));          // a lamp far behind
                c += vec3(0.9, 0.95, 1.0) * 0.014 * smoothstep(-7.0, -1.0, edge) * smoothstep(0.4, -0.9, q.y + q.x * 0.4);
                c = pow(c, vec3(1.0 / 2.2));
            }
            if (edge > -aa) {
                vec3 plate = texelFetch(uPlate, ivec2(gl_FragCoord.xy), 0).rgb; vec2 g = slope(at);
                vec2 mirror = at - g * (edge * 2.6 + 5.0), near = at - g * (edge + 14.0);
                float t = clamp(edge / lip, 0.0, 1.0);
                float shine = texture(uSoft, inside(bent(mirror))).r * 1.0 + texture(uWideGlow, inside(bent(near))).r * 0.9;
                float spill = texture(uWideGlow, inside(bent(near))).r;
                // The lip: a rounded band of black gloss. It mirrors the picture near the glass and the room near the housing.
                float roll = cos(t * 3.14159);
                vec3 n = normalize(vec3(-g * roll * 0.9, 1.0)), sun = normalize(vec3(-0.46, -0.62, 0.78));
                float gloss = pow(max(0.0, dot(n, normalize(sun + vec3(0.0, 0.0, 1.0)))), 70.0), rim = pow(max(0.0, dot(n, sun)), 5.0);
                vec3 band = vec3(0.0026, 0.0024, 0.0023) + vec3(1.0, 0.88, 0.72) * (gloss * 0.075 + rim * 0.0045);
                band += uInk * shine * uPower.z * (0.62 * (1.0 - t) * (1.0 - t) + 0.05);
                band *= smoothstep(0.0, 0.10, t) * mix(1.0, 0.30, smoothstep(0.86, 1.0, t));
                vec3 lin = pow(plate, vec3(2.2));
                lin += (lin * 5.0 + 0.004) * uInk * spill * uPower.z * 0.85 * exp(-max(0.0, edge - lip) / 26.0);
                vec3 outside = mix(band, lin, smoothstep(lip - aa, lip + aa, edge));
                c = mix(c, pow(outside, vec3(1.0 / 2.2)), smoothstep(-aa, aa, edge));
            }
            color = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
        }`;

    /* ── Setup ───────────────────────────────────────────────────────────────── */
    function sphere() {
        const list = [], at = (lat, lon) => [Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)];
        const run = (count, light, point) => { for (let i = 0; i < count; i++) list.push(...point(i / count), ...point((i + 1) / count), light); };
        for (let k = -8; k <= 8; k++) run(96, k ? 0.72 : 1.1, t => at(k * Math.PI / 18, t * Math.PI * 2));
        for (let k = 0; k < 36; k++) run(40, k % 9 ? 0.66 : 0.9, t => at((t - 0.5) * Math.PI * (k % 9 ? 0.889 : 1), k * Math.PI / 18));
        return new Float32Array(list);
    }

    function create(gl) {
        if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('no float targets');
        const parallel = gl.getExtension('KHR_parallel_shader_compile');
        const programs = {}, pending = [];
        const add = (name, vertex, fragment) => {
            const program = gl.createProgram(), parts = [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]].map(([type, source]) => {
                const shader = gl.createShader(type);
                gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader);
                return shader;
            });
            gl.linkProgram(program);
            pending.push({ name, program, parts });
        };
        add('fill', FILL_VERTEX, DARK_FRAGMENT); add('land', LAND_VERTEX, BEAM_FRAGMENT); add('planet', PLANET_VERTEX, BEAM_FRAGMENT);
        add('disc', DISC_VERTEX, DISC_FRAGMENT); add('free', FREE_VERTEX, BEAM_FRAGMENT); add('store', FULL, STORE_FRAGMENT);
        add('shade', SHADE_VERTEX, SHADE_FRAGMENT); add('down', FULL, DOWN_FRAGMENT); add('up', FULL, UP_FRAGMENT); add('plate', FULL, PLATE_FRAGMENT); add('final', FULL, FINAL_FRAGMENT);

        async function compile() {
            const until = performance.now() + 20000;
            if (parallel) while (pending.some(one => !gl.isContextLost() && !gl.getProgramParameter(one.program, parallel.COMPLETION_STATUS_KHR))) {
                if (performance.now() > until) throw new Error('shader timeout');
                await new Promise(done => setTimeout(done, 16));
            }
            for (const { name, program, parts } of pending) {
                if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(name + ': ' + (parts.map(part => gl.getShaderInfoLog(part)).join(' ') || gl.getProgramInfoLog(program)));
                parts.forEach(part => gl.deleteShader(part));
                const uniforms = {};
                for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
                    const info = gl.getActiveUniform(program, i), key = info.name.replace('[0]', '');
                    uniforms[key] = gl.getUniformLocation(program, info.name);
                }
                programs[name] = { program, uniforms };
            }
        }

        const empty = gl.createVertexArray(), ball = sphere();
        function lineArray(data, stride, count, usage) {
            const array = gl.createVertexArray(), buffer = gl.createBuffer();
            gl.bindVertexArray(array); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, data, usage);
            [[0, 3, 0], [1, 3, 12], [2, stride - 6, 24]].forEach(([slot, size, offset]) => {
                gl.enableVertexAttribArray(slot); gl.vertexAttribPointer(slot, size, gl.FLOAT, false, stride * 4, offset); gl.vertexAttribDivisor(slot, 1);
            });
            gl.bindVertexArray(null);
            return { array, buffer, count };
        }
        const globe = lineArray(ball, 7, ball.length / 7, gl.STATIC_DRAW);
        const free = lineArray(LINES * LINE_SIZE * 4, LINE_SIZE, 0, gl.DYNAMIC_DRAW);
        const glassLines = new Float32Array(LINES * LINE_SIZE), landLines = new Float32Array(LINES * LINE_SIZE);
        let glassCount = 0, landCount = 0;

        function texture(internal, width, height, format, type, filter, data) {
            const made = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, made);
            gl.texImage2D(gl.TEXTURE_2D, 0, internal, width, height, 0, format, type, data || null);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            return made;
        }
        const heights = texture(gl.R32F, COLS, ROWS, gl.RED, gl.FLOAT, gl.NEAREST);
        function target(internal, format, type, width, height, filter, deep) {
            const made = { width, height, texture: texture(internal, width, height, format, type, filter), frame: gl.createFramebuffer(), depth: null };
            gl.bindFramebuffer(gl.FRAMEBUFFER, made.frame);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, made.texture, 0);
            if (deep) {
                made.depth = gl.createRenderbuffer();
                gl.bindRenderbuffer(gl.RENDERBUFFER, made.depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height);
                gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, made.depth);
            }
            if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('incomplete target');
            gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
            return made;
        }
        const drop = one => { if (!one) return; gl.deleteFramebuffer(one.frame); gl.deleteTexture(one.texture); if (one.depth) gl.deleteRenderbuffer(one.depth); };

        let size = null, beam = null, stores = [], mips = [], plate = null;
        function release() { [beam, plate, ...stores, ...mips].forEach(drop); beam = plate = null; stores = []; mips = []; }

        const use = name => { const one = programs[name]; gl.useProgram(one.program); return one.uniforms; };
        const bind = (unit, made, where) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, made); gl.uniform1i(where, unit); };
        const into = made => { gl.bindFramebuffer(gl.FRAMEBUFFER, made ? made.frame : null); gl.viewport(0, 0, made ? made.width : size.width, made ? made.height : size.height); };
        const full = () => { gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); };
        function shape(u) {
            const { glass } = size;
            gl.uniform4f(u.uGlass, glass.x, glass.y, glass.w, glass.h); gl.uniform4f(u.uForm, size.radius, size.lip, size.bulge, size.shoulder);
            gl.uniform2f(u.uWindow, size.w, size.h); gl.uniform1f(u.uDpr, size.dpr);
        }

        /* layout: w, h, dpr, glass {x, y, w, h}, radius, lip, bulge, shoulder, inlays [[x, y, w, h], ...] */
        function resize(layout) {
            size = { ...layout, width: Math.max(1, Math.round(layout.w * layout.dpr)), height: Math.max(1, Math.round(layout.h * layout.dpr)) };
            release();
            const width = Math.max(16, Math.round(layout.glass.w * layout.dpr)), height = Math.max(16, Math.round(layout.glass.h * layout.dpr));
            beam = target(gl.R16F, gl.RED, gl.HALF_FLOAT, width, height, gl.NEAREST, true);
            stores = [0, 1].map(() => target(gl.RG16F, gl.RG, gl.HALF_FLOAT, width, height, gl.LINEAR));
            for (let i = 1; i <= LEVELS; i++) mips.push(target(gl.R16F, gl.RED, gl.HALF_FLOAT, Math.max(2, width >> i), Math.max(2, height >> i), gl.LINEAR));
            plate = target(gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, size.width, size.height, gl.NEAREST);
            gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
            into(plate);
            const u = use('plate');
            shape(u);
            [0, 1].forEach(i => gl.uniform4fv(gl.getUniformLocation(programs.plate.program, `uInlay[${i}]`), layout.inlays[i] || [0, 0, 0, 0]));
            full();
        }

        function row(index, values) {
            gl.bindTexture(gl.TEXTURE_2D, heights);
            gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, index % ROWS, COLS, 1, gl.RED, gl.FLOAT, values);
        }

        function push(list, count, a, b, la, lb) {
            if (count >= LINES || !(la + lb > 0.004)) return count;
            list.set([a[0], a[1], a[2] || 0, b[0], b[1], b[2] || 0, la, lb], count * LINE_SIZE);
            return count + 1;
        }
        const shades = [];
        const clear = () => { glassCount = 0; landCount = 0; shades.length = 0; };
        const shade = (x, y, width, height, power) => { if (power > 0.01) shades.push([x, y, width, height, power]); };
        /* A line on the glass, in CSS pixels from its upper left corner. */
        const line = (a, b, light, end) => { glassCount = push(glassLines, glassCount, a, b, light, end === undefined ? light : end); };
        /* A line in the valley: x to the right, y up, z away from the viewer. */
        const world = (a, b, light, end) => { if (a[2] > NEAR && b[2] > NEAR) landCount = push(landLines, landCount, a, b, light, end === undefined ? light : end); };

        function freeLines(list, count, isWorld, view) {
            if (!count) return;
            const u = use('free');
            gl.uniform2f(u.uSize, beam.width, beam.height); gl.uniform1f(u.uWide, view.wide); gl.uniform1i(u.uWorld, isWorld ? 1 : 0); gl.uniform1f(u.uScale, size.dpr);
            gl.uniform4f(u.uCam, view.focus, view.height, 0, view.part); gl.uniform2f(u.uCenter, view.x, view.y);
            gl.bindVertexArray(free.array); gl.bindBuffer(gl.ARRAY_BUFFER, free.buffer);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, list, 0, count * LINE_SIZE);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
        }

        /* s: time, dt, row, part, focus, eye, center [x, y], waves, planet {x, y, r, turn, glow, scan, power}, stars (count of the first glass lines),
           lane [left, right, strength, soft], power [x, y, light, flash], tear, wobble, effect, ink, hot, deep, room */
        function draw(s) {
            const dpr = size.dpr, view = { focus: s.focus * dpr, height: s.eye, part: s.part, x: s.center[0] * dpr, y: s.center[1] * dpr, wide: Math.max(0.62, 0.60 * dpr) };
            into(beam);
            gl.depthMask(true); gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.disable(gl.DEPTH_TEST);
            freeLines(glassLines, Math.min(s.stars, glassCount), false, view);
            const { planet } = s, place = [planet.x * dpr, planet.y * dpr, planet.r * dpr];
            let u = use('disc');
            gl.blendFunc(gl.ZERO, gl.ZERO);
            gl.uniform3fv(u.uPlace, place); gl.uniform2f(u.uSize, beam.width, beam.height);
            gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            gl.blendFunc(gl.ONE, gl.ONE);
            u = use('planet');
            gl.uniform3fv(u.uPlace, place); gl.uniform2f(u.uSize, beam.width, beam.height); gl.uniform1f(u.uWide, view.wide * 0.92);
            gl.uniformMatrix3fv(u.uTurn, false, planet.turn); gl.uniform3f(u.uGlow, planet.glow, planet.scan, planet.power);
            gl.bindVertexArray(globe.array); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, globe.count);

            const land = one => {
                bind(0, heights, one.uHeight);
                gl.uniform4f(one.uCam, view.focus, view.height, 0, view.part); gl.uniform2f(one.uCenter, view.x, view.y); gl.uniform2f(one.uSize, beam.width, beam.height); gl.uniform1i(one.uRow, s.row % ROWS);
                const waves = new Float32Array(WAVES * 4);
                s.waves.slice(-WAVES).forEach((w, i) => waves.set([w.kind, w.at, w.power, w.width], i * 4));
                gl.uniform4fv(one.uWave, waves);
            };
            gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
            gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2); gl.blendFunc(gl.ZERO, gl.ZERO);
            land(use('fill'));
            gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, (COLS - 1) * (ROWS - 1) * 6);
            gl.disable(gl.POLYGON_OFFSET_FILL); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
            u = use('land');
            land(u); gl.uniform1f(u.uWide, view.wide); gl.uniform1f(u.uScale, dpr);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, (COLS - 1) * (ROWS - 1) * 3);
            gl.disable(gl.DEPTH_TEST);        // figures always stand in front
            if (shades.length) {
                gl.blendFunc(gl.ZERO, gl.SRC_COLOR);
                u = use('shade');
                gl.uniform2f(u.uSize, beam.width, beam.height); gl.bindVertexArray(empty);
                for (const [x, y, w, h, power] of shades) { gl.uniform4f(u.uPlace, x * dpr, y * dpr, w * dpr, h * dpr); gl.uniform1f(u.uPower, power); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
                gl.blendFunc(gl.ONE, gl.ONE);
            }
            freeLines(landLines, landCount, true, view);
            freeLines(glassLines.subarray(s.stars * LINE_SIZE), glassCount - s.stars, false, view);
            gl.disable(gl.BLEND);

            // Phosphor
            stores.reverse();
            into(stores[0]);
            u = use('store');
            bind(0, beam.texture, u.uBeam); bind(1, stores[1].texture, u.uLast);
            gl.uniform2f(u.uDecay, Math.exp(-s.dt / 0.045), Math.exp(-s.dt / 0.42));
            full();
            // Bloom
            u = use('down');
            mips.forEach((mip, i) => {
                const source = i ? mips[i - 1] : stores[0];
                into(mip); bind(0, source.texture, u.uFrom); gl.uniform2f(u.uStep, 1 / source.width, 1 / source.height); gl.uniform1i(u.uFirst, i ? 0 : 1);
                full();
            });
            u = use('up');
            gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
            for (let i = LEVELS - 1; i > 0; i--) {
                into(mips[i - 1]); bind(0, mips[i].texture, u.uFrom); gl.uniform2f(u.uStep, 1 / mips[i].width, 1 / mips[i].height); gl.uniform1f(u.uGain, i > 2 ? 1.05 : 0.85);
                full();
            }
            gl.disable(gl.BLEND);

            into(null);
            u = use('final');
            shape(u);
            bind(0, stores[0].texture, u.uStore); bind(1, plate.texture, u.uPlate); bind(2, mips[0].texture, u.uSoft); bind(3, mips[3].texture, u.uWideGlow);
            gl.uniform3fv(u.uInk, s.ink); gl.uniform3fv(u.uHot, s.hot); gl.uniform3fv(u.uDeep, s.deep); gl.uniform3fv(u.uRoom, s.room);
            gl.uniform4fv(u.uLane, s.lane); gl.uniform4fv(u.uPower, s.power); gl.uniform4f(u.uShake, s.tear, s.wobble, 0, 0);
            gl.uniform1f(u.uTime, s.time % 1000); gl.uniform1f(u.uEffect, s.effect);
            full();
        }

        function dispose() {
            release();
            gl.deleteTexture(heights);
            [globe, free].forEach(one => { gl.deleteVertexArray(one.array); gl.deleteBuffer(one.buffer); });
            gl.deleteVertexArray(empty);
            pending.forEach(one => gl.deleteProgram(one.program));
        }
        return { compile, resize, row, clear, line, world, shade, draw, dispose, glassLines: () => glassCount };
    }

    window.AuraCrtTube = { create, COLS, ROWS, CELL };
})();
