/* The situation map of the Cyberwar chat theme: a flat world of dots and hairlines, drawn with WebGL2 in real screen pixels.
   Knows how things look and where a place lies on the screen. What happens when is up to cyberwar-scene.js. */
(function () {
    'use strict';

    const TAU = Math.PI * 2, HITS = 4, WAVES = 4, STEPS = 72, ARCS = 48, SPRITES = 640, ARC_SIZE = 13, SPRITE_SIZE = 13;
    const KIND = { node: 0, packet: 1, burst: 2, brackets: 3, ring: 4, label: 5, home: 6 };
    const LABEL = { width: 30, height: 14, columns: 16 };

    /* Patterson's cylindrical latitude: calm shapes without Mercator's blown-up north. */
    function latitude(degrees) {
        const p = degrees * Math.PI / 180, q = p * p;
        return p * (1.0148 + q * q * (0.23185 + q * (-0.14499 + q * 0.02406)));
    }

    const FULL = `#version 300 es
        void main() { gl_Position = vec4(vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0), 0.0, 1.0); }`;
    const HEAD = `#version 300 es
        precision highp float;
        out vec4 color;
        float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }`;

    /* Hairlines as quads around each piece, coverage worked out per pixel. Drawn once per size of the window. */
    const LINE_VERTEX = `#version 300 es
        layout(location = 0) in vec2 aFrom; layout(location = 1) in vec2 aTo;
        uniform vec3 uView; uniform vec2 uSize; uniform float uShift, uHalf;
        out vec2 vAt; flat out vec2 vFrom; flat out vec2 vTo;
        vec2 screen(vec2 m) { return vec2((m.x + uShift - uView.y) * uView.x, (uView.z - m.y) * uView.x); }
        void main() {
            vFrom = screen(aFrom); vTo = screen(aTo);
            vec2 along = vTo - vFrom; float size = length(along);
            along = size > 0.0001 ? along / size : vec2(1.0, 0.0);
            vec2 aside = vec2(-along.y, along.x), corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
            vAt = (corner.x < 0.0 ? vFrom : vTo) + (along * corner.x + aside * corner.y) * (uHalf + 1.0);
            gl_Position = vec4(vAt / uSize * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
        }`;
    const LINE_FRAGMENT = HEAD + `
        uniform vec4 uChannel; uniform float uHalf;
        in vec2 vAt; flat in vec2 vFrom; flat in vec2 vTo;
        void main() {
            vec2 a = vAt - vFrom, b = vTo - vFrom;
            float d = length(a - b * clamp(dot(a, b) / max(dot(b, b), 1e-6), 0.0, 1.0));
            color = uChannel * clamp(uHalf + 0.5 - d, 0.0, 1.0);
        }`;

    const MAP_FRAGMENT = HEAD + `
        #define HITS ${HITS}
        #define WAVES ${WAVES}
        const float TAU = 6.28318530718;
        const vec3 ICE = vec3(0.50, 0.93, 0.97), DEEP = vec3(0.10, 0.44, 0.47), RED = vec3(1.0, 0.24, 0.27);
        uniform sampler2D uLand, uLines;
        uniform vec2 uSize, uHome, uSun, uEdge;
        uniform vec3 uView;
        uniform float uDpr, uTime, uSweep, uPower, uShield, uAlarm, uReveal, uRange, uTurn;
        uniform vec4 uHit[HITS], uWave[WAVES];
        uniform vec3 uHitColor[HITS], uWaveColor[WAVES];

        float latitudeOf(float y) {
            float p = y * 0.9;
            for (int i = 0; i < 3; i++) {
                float q = p * p, q2 = q * q;
                p -= (p * (1.0148 + q2 * (0.23185 + q * (-0.14499 + q * 0.02406))) - y) / (1.0148 + q2 * (1.15925 + q * (-1.01493 + q * 0.21654)));
            }
            return p;
        }
        vec2 place(vec2 p) { return vec2(uView.y + p.x / uView.x, uView.z - p.y / uView.x); }
        vec4 land(vec2 m) { return textureLod(uLand, vec2(m.x / TAU + 0.5, (uEdge.x - m.y) / (uEdge.x - uEdge.y)), 0.0); }
        float daylight(vec2 m) {
            float lat = latitudeOf(m.y);
            return sin(lat) * sin(uSun.x) + cos(lat) * cos(uSun.x) * cos(m.x - uSun.y);
        }
        float hair(float d, float width) { return clamp(width * 0.5 + 0.5 - abs(d), 0.0, 1.0); }

        void main() {
            vec2 p = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y), m = place(p), q = p - uHome;
            float r = length(q), css = r / uDpr;
            float shown = 1.0 - smoothstep(uReveal - 260.0, uReveal, css);
            vec4 here = land(m), lines = texelFetch(uLines, ivec2(gl_FragCoord.xy), 0);
            float coast = (here.r * 2.0 - 1.0) * uRange, ground = smoothstep(-0.35, 0.35, coast);
            float sun = daylight(m), day = smoothstep(-0.16, 0.16, sun);

            // The radar: a sharp front edge, a wide fan of light behind it and an afterglow in the dots.
            float behind = mod(uSweep - atan(q.y, q.x), TAU), reach = exp(-css / 1400.0);
            float fan = exp(-behind * 2.6) * reach * uPower, glow = exp(-behind * 0.95) * reach * uPower;
            float front = behind < 1.6 || behind > TAU - 0.1 ? hair(r * sin(behind), 1.2 * uDpr) * smoothstep(uShield * 0.5, uShield * 1.6, css) * exp(-css / 900.0) : 0.0;

            // Rings of light that run over the whole map.
            vec3 wash = vec3(0.0);
            for (int i = 0; i < WAVES; i++) {
                if (uWave[i].w <= 0.0) continue;
                float d = uWave[i].z - distance(p, uWave[i].xy) / uDpr;
                wash += uWaveColor[i] * uWave[i].w * (step(0.0, d) * exp(-d / 70.0) + 0.6 * exp(-abs(d) / 2.0));
            }
            float washed = dot(wash, vec3(0.333));

            vec2 middle = p / uSize - 0.5;
            vec3 c = mix(vec3(0.014, 0.092, 0.102), vec3(0.006, 0.034, 0.040), smoothstep(0.05, 0.80, length(middle * vec2(0.95, 1.05))));
            c += vec3(0.0, 0.040, 0.044) * exp(-css / 240.0);
            c += DEEP * (0.075 + 0.075 * day) * ground;
            c += DEEP * exp(-abs(coast) / 1.5) * (0.10 + 0.10 * day);
            c += ICE * vec3(0.42, 1.0, 1.0) * fan * (0.27 + 0.13 * ground);
            c += wash * (0.05 + 0.05 * ground);

            // Dots: one lattice of whole pixels, so that every dot looks the same.
            float pitch = floor(6.0 * uDpr + 0.5);
            vec2 cell = floor(p / pitch), centre = (cell + 0.5) * pitch;
            vec4 spot = land(place(centre));
            float seed = hash(cell), other = hash(cell.yx + 41.3);
            float lit = smoothstep(0.10, 0.80, spot.g * (0.40 + 1.05 * seed)) * step(0.30, other + spot.g * 0.5);
            lit *= mix(1.0, 0.55, day) * (0.86 + 0.14 * sin(uTime * (0.4 + other * 1.3) + seed * TAU));
            float base = mix(0.34, 0.62, day) * (0.5 + 0.5 * other);
            float dot_ = step(0.512, spot.r) * (base + lit * 1.35 + glow * (0.85 + 0.6 * other) + washed * 1.3);
            float size = (0.95 + 0.62 * min(1.0, lit + glow * 0.5)) * uDpr;
            float cover = clamp(size + 0.5 - distance(p, centre), 0.0, 1.0);
            vec3 tint = mix(mix(DEEP * 1.5, ICE, clamp(lit * 1.3 + glow, 0.0, 1.0)), vec3(0.86, 1.0, 1.0), smoothstep(0.55, 1.1, lit));
            c += mix(tint, RED * 1.1, uAlarm * 0.45) * dot_ * cover;
            c += (wash * 0.5) * step(0.512, spot.r) * cover;

            // Hairlines.
            vec3 shore = mix(mix(DEEP * 1.25, ICE, 0.42 + 0.3 * day), RED, uAlarm * 0.45);
            c += shore * lines.r * (0.62 + 0.10 * day + glow * 0.8 + washed);
            c += DEEP * lines.g * (0.34 + glow * 0.7 + washed * 0.7);
            c += DEEP * lines.b * (0.27 + glow * 0.25);
            c += ICE * front * 0.55 * uPower;

            // Range rings and the scale around home.
            float ring = css - uShield, every = 118.0;
            float step_ = abs(mod(ring + every * 0.5, every) - every * 0.5);
            c += DEEP * clamp(0.5 + 0.5 / uDpr - step_, 0.0, 1.0) * step(every * 0.5, ring) * exp(-ring / 520.0) * 0.85;
            float turn = atan(q.y, q.x) / TAU;
            float mark = abs(fract(turn * 72.0 + 0.5) - 0.5) / 72.0 * TAU * r, tens = step(abs(fract(turn * 12.0 + 0.5) - 0.5), 0.02);
            c += ICE * hair(mark, uDpr) * step(7.0, ring) * step(ring, 11.0 + 5.0 * tens) * (0.30 + 0.35 * tens + glow * 0.5);

            // The shield: a flat honeycomb with a facetted rim. Strikes light up the cells next to them.
            if (ring < 14.0) {
                const vec2 grid = vec2(1.0, 1.7320508);
                float side = TAU / 14.0, around = atan(q.y, q.x) + uTurn;
                float rim = cos(mod(around, side) - side * 0.5) * css - uShield * cos(side * 0.5);
                float inside = clamp(0.5 - rim * uDpr, 0.0, 1.0);
                vec2 h = q / uDpr / 17.0, a = mod(h, grid) - grid * 0.5, b = mod(h - grid * 0.5, grid) - grid * 0.5;
                vec2 g = dot(a, a) < dot(b, b) ? a : b, id = h - g, n = abs(g);
                float edge = (0.5 - max(dot(n, vec2(0.5, 0.8660254)), n.x)) * 17.0;
                float web = clamp(0.5 + 0.55 - edge * uDpr, 0.0, 1.0), depth = smoothstep(0.25, 1.0, css / uShield);
                float breathe = 0.5 + 0.5 * sin(uTime * 0.7 - length(id) * 0.8);
                const vec3 WATER = vec3(0.14, 0.80, 0.88);
                vec3 body = WATER * (0.05 + 0.20 * depth * depth + 0.05 * breathe), net = mix(WATER, ICE, 0.35 * depth) * (0.18 + 0.40 * depth + 0.12 * breathe);
                float front2 = 0.0; vec3 heat = vec3(0.0);
                for (int i = 0; i < HITS; i++) {
                    if (uHit[i].w <= 0.0) continue;
                    float far = distance(id * 17.0, uHit[i].xy), age = uHit[i].z;
                    float flash = uHit[i].w * (exp(-far / 34.0) * exp(-age * 2.1) + 0.8 * exp(-pow((far - age * 210.0) / 15.0, 2.0)) * exp(-age * 1.5));
                    heat += uHitColor[i] * flash; front2 = max(front2, flash);
                }
                float struck = clamp(front2 * 1.3, 0.0, 1.0);
                body = mix(body, heat * 0.55, struck); net = mix(net, heat * 1.2, struck);
                c = mix(c, c * mix(0.40, 0.15, struck) + body, inside * shown);
                c += net * web * inside;
                c += mix(ICE, heat * 1.3, struck * 0.85) * (hair(rim * uDpr, 1.5 * uDpr) * 0.95 + exp(-abs(rim) / 4.5) * 0.22);
            }
            c = mix(vec3(0.006, 0.030, 0.036) + (c - vec3(0.006, 0.030, 0.036)) * 0.10, c, shown);
            c += ICE * exp(-abs(css - uReveal + 130.0) / 26.0) * 0.10 * (1.0 - smoothstep(1500.0, 2300.0, uReveal));
            // Alarm: the edges of the room turn red.
            float hot = uAlarm * smoothstep(0.20, 0.74, length(middle));
            c = c * (1.0 - vec3(0.0, 0.62, 0.58) * hot) + vec3(0.20, 0.012, 0.016) * hot;
            color = vec4(c + (hash(gl_FragCoord.xy) + hash(gl_FragCoord.yx + 71.7) - 1.0) / 255.0, 1.0);
        }`;

    const ARC_VERTEX = `#version 300 es
        layout(location = 0) in vec4 aEnds; layout(location = 1) in vec2 aBend; layout(location = 2) in vec3 aColor; layout(location = 3) in vec4 aInfo;
        uniform vec2 uSize; uniform float uDpr;
        out float vT; out float vSide; flat out vec3 vColor; flat out vec4 vInfo;
        void main() {
            float t = float(gl_VertexID >> 1) / ${STEPS}.0, s = 1.0 - t;
            vSide = float(gl_VertexID & 1) * 2.0 - 1.0; vT = t; vColor = aColor; vInfo = aInfo;
            vec2 at = aEnds.xy * s * s + aBend * 2.0 * s * t + aEnds.zw * t * t;
            vec2 along = normalize((aBend - aEnds.xy) * s + (aEnds.zw - aBend) * t + 1e-5);
            at += vec2(-along.y, along.x) * vSide * 11.0 * uDpr;
            gl_Position = vec4(at / uSize * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
        }`;
    const ARC_FRAGMENT = HEAD + `
        uniform float uDpr;
        in float vT; in float vSide; flat in vec3 vColor; flat in vec4 vInfo;
        void main() {
            float head = vInfo.x, tail = vInfo.y;
            if (vT > head || vT < tail) discard;
            float d = abs(vSide) * 11.0, line = clamp((vInfo.w * 0.5 - d) * uDpr + 0.5, 0.0, 1.0);
            float fresh = exp(-(head - vT) * 7.0), ends = smoothstep(tail, tail + 0.05, vT);
            float light = (0.52 + 0.75 * fresh) * ends * vInfo.z;
            vec3 c = mix(vColor, vec3(1.0), 0.18 + 0.5 * fresh) * line + vColor * exp(-d * d / 13.0) * (0.24 + 0.5 * fresh);
            color = vec4(c * light, 1.0);
        }`;

    const SPRITE_VERTEX = `#version 300 es
        layout(location = 0) in vec4 aPlace; layout(location = 1) in vec4 aColor; layout(location = 2) in vec4 aInfo; layout(location = 3) in float aKind;
        uniform vec2 uSize; uniform float uDpr;
        out vec2 vAt; flat out vec4 vColor; flat out vec4 vInfo; flat out int vKind;
        void main() {
            vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
            vAt = corner * aPlace.zw; vColor = aColor; vInfo = aInfo; vKind = int(aKind + 0.5);
            gl_Position = vec4((aPlace.xy + vAt * uDpr) / uSize * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
        }`;
    const SPRITE_FRAGMENT = HEAD + `
        uniform float uDpr; uniform sampler2D uLabels;
        in vec2 vAt; flat in vec4 vColor; flat in vec4 vInfo; flat in int vKind;
        float disc(float d, float r) { return clamp((r - d) * uDpr + 0.5, 0.0, 1.0); }
        float ring(float d, float r, float w) { return clamp((w * 0.5 - abs(d - r)) * uDpr + 0.5, 0.0, 1.0); }
        void main() {
            float d = length(vAt); vec3 c = vec3(0.0);
            if (vKind == 0) {           // a node: info = core radius, ring radius, ring strength
                c = mix(vColor.rgb, vec3(1.0), 0.45) * disc(d, vInfo.x) + vColor.rgb * exp(-d * d / (vInfo.x * vInfo.x * 6.0)) * 0.55;
                c += vColor.rgb * ring(d, vInfo.y, 1.0) * vInfo.z;
            } else if (vKind == 1) {    // the head of a transmission
                c = vec3(1.0) * disc(d, 2.1) + vColor.rgb * (exp(-d * d / 14.0) * 0.9 + exp(-d / 6.0) * 0.35);
            } else if (vKind == 2) {    // a strike breaks up: info = age 0..1, seed, half circle it flies into
                float age = vInfo.x, turn = atan(vAt.y, vAt.x), spokes = 46.0, k = floor((turn / 6.2831853 + 0.5) * spokes);
                float a = hash(vec2(k, vInfo.y)), b = hash(vec2(k + 9.0, vInfo.y + 3.0));
                float at = (k + 0.5) / spokes * 6.2831853 - 3.14159265, off = sin(turn - at) * d;
                float reach = (12.0 + 78.0 * a * a) * (1.0 - pow(1.0 - age, 2.6)), size = (3.0 + 13.0 * b) * (1.0 - age);
                float away = 0.35 + 0.65 * smoothstep(-0.2, 0.7, cos(turn - vInfo.z));
                c = mix(vColor.rgb, vec3(1.0, 0.86, 0.72), 0.35) * clamp((0.75 - abs(off)) * uDpr + 0.5, 0.0, 1.0) * step(reach - size, d) * step(d, reach) * away * (1.0 - age);
                c += vColor.rgb * exp(-d * d / (40.0 + 500.0 * age)) * pow(1.0 - age, 3.0) * 1.5 + vec3(1.0, 0.9, 0.85) * disc(d, 4.5 * (1.0 - age * 2.2));
                c += vColor.rgb * ring(d, 6.0 + 62.0 * sqrt(age), 1.2) * pow(1.0 - age, 1.6) * 0.8;
            } else if (vKind == 3) {    // corners that close in on a target: info = half size
                vec2 n = abs(vAt); float edge = max(n.x, n.y), low = min(n.x, n.y);
                c = vColor.rgb * clamp((0.6 - abs(edge - vInfo.x)) * uDpr + 0.5, 0.0, 1.0) * step(vInfo.x - 4.5, low) * step(edge, vInfo.x + 0.8);
            } else if (vKind == 4) {    // a ring that opens: info = radius, line width
                c = vColor.rgb * ring(d, vInfo.x, vInfo.y);
            } else if (vKind == 5) {    // three letters: info = corner in the sheet
                vec2 half_ = vec2(${LABEL.width / 2}.0, ${LABEL.height / 2}.0);
                c = vColor.rgb * texelFetch(uLabels, ivec2((vInfo.xy + vAt + half_) * uDpr), 0).r;
            } else {                    // home
                vec2 n = abs(vAt); float cross_ = clamp((0.5 - min(n.x, n.y)) * uDpr + 0.5, 0.0, 1.0) * step(10.0, d) * step(d, 14.5);
                c = vec3(1.0) * disc(d, 3.4) + vColor.rgb * (ring(d, 7.0, 1.4) + cross_ * 0.9 + exp(-d * d / 60.0) * 0.6);
            }
            color = vec4(c * vColor.a, 1.0);
        }`;

    const VEIL_FRAGMENT = HEAD + `
        uniform vec2 uSize, uAcross; uniform float uStrength, uSoft;
        void main() {
            float x = gl_FragCoord.x / uSize.x;
            float lane = smoothstep(uAcross.x - uSoft, uAcross.x + uSoft * 0.35, x) * (1.0 - smoothstep(uAcross.y - uSoft * 0.35, uAcross.y + uSoft, x));
            float a = clamp(lane * uStrength + (hash(gl_FragCoord.xy + 3.0) - 0.5) / 255.0, 0.0, 1.0);
            color = vec4(vec3(0.008, 0.038, 0.044) * a, a);
        }`;

    function program(gl, vertex, fragment) {
        const made = gl.createProgram();
        for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
            const shader = gl.createShader(type);
            gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(made, shader); gl.deleteShader(shader);
        }
        gl.linkProgram(made);
        return made;
    }
    /* Asking for the state waits for the compiler, so this comes after all programs are on their way. */
    function reveal(gl, made) {
        if (!gl.getProgramParameter(made, gl.LINK_STATUS)) {
            const notes = gl.getAttachedShaders(made).map(shader => gl.getShaderInfoLog(shader)).join('\n');
            throw new Error('Cyberwar map shader: ' + (gl.getProgramInfoLog(made) || '') + notes);
        }
        const uniforms = {};
        for (let i = gl.getProgramParameter(made, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
            const name = gl.getActiveUniform(made, i).name;
            uniforms[name.replace('[0]', '')] = gl.getUniformLocation(made, name);
        }
        return { made, at: uniforms };
    }

    /* Lines arrive as first point plus steps; the graphics card gets one pair of points per piece. */
    function pieces(lines, unit) {
        let count = 0;
        for (const line of lines) count += line.length / 2 - 1;
        const out = new Float32Array(count * 4);
        let o = 0;
        for (const line of lines) {
            let x = line[0], y = line[1];
            for (let i = 2; i < line.length; i += 2) {
                out[o++] = x / unit; out[o++] = y / unit;
                x += line[i]; y += line[i + 1];
                out[o++] = x / unit; out[o++] = y / unit;
            }
        }
        return out;
    }
    function graticule(top, bottom) {
        const out = [], step = Math.PI / 12;
        for (let i = -12; i < 12; i++) out.push(i * step, top, i * step, bottom);
        for (let lat = -45; lat <= 75; lat += 15) { const y = latitude(lat); for (let i = -4; i < 4; i++) out.push(i * Math.PI / 4, y, (i + 1) * Math.PI / 4, y); }
        return new Float32Array(out);
    }

    function create(gl, world, land) {
        const parts = [program(gl, LINE_VERTEX, LINE_FRAGMENT), program(gl, FULL, MAP_FRAGMENT), program(gl, ARC_VERTEX, ARC_FRAGMENT), program(gl, SPRITE_VERTEX, SPRITE_FRAGMENT), program(gl, FULL, VEIL_FRAGMENT)];
        const parallel = gl.getExtension('KHR_parallel_shader_compile');
        const empty = gl.createVertexArray(), buffers = [], textures = [];
        let line, map, arc, sprite, veil, size = [1, 1], dpr = 1, view = [1, 0, 0], sheet = 0;

        function attributes(widths, data, usage, divisor) {
            const array = gl.createVertexArray(), buffer = gl.createBuffer(), stride = widths.reduce((a, b) => a + b) * 4;
            gl.bindVertexArray(array); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, data, usage);
            let offset = 0;
            widths.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride, offset); gl.vertexAttribDivisor(i, divisor); offset += n * 4; });
            gl.bindVertexArray(null);
            buffers.push([array, buffer]);
            return { array, buffer };
        }
        function texture(filter, wrap) {
            const made = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, made);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            textures.push(made);
            return made;
        }

        const strokes = [
            { channel: [1, 0, 0, 0], width: 1.15, data: pieces(world.coast, world.unit) },
            { channel: [0, 1, 0, 0], width: 1, data: pieces(world.depths[0], world.unit) },
            { channel: [0, 0.62, 0, 0], width: 1, data: pieces(world.depths[1], world.unit) },
            { channel: [0, 0.34, 0, 0], width: 1, data: pieces(world.depths[2], world.unit) },
            { channel: [0, 0, 1, 0], width: 1, data: graticule(world.top + 2, world.bottom - 2) }
        ].map(one => ({ ...one, count: one.data.length / 4, ...attributes([2, 2], one.data, gl.STATIC_DRAW, 1) }));
        const arcs = { data: new Float32Array(ARCS * ARC_SIZE), count: 0 }, sprites = { data: new Float32Array(SPRITES * SPRITE_SIZE), count: 0 };
        Object.assign(arcs, attributes([4, 2, 3, 4], arcs.data.byteLength, gl.DYNAMIC_DRAW, 1));
        Object.assign(sprites, attributes([4, 4, 4, 1], sprites.data.byteLength, gl.DYNAMIC_DRAW, 1));
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        const landMap = texture(gl.LINEAR, gl.REPEAT);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, land);
        const linesMap = texture(gl.NEAREST, gl.CLAMP_TO_EDGE), labelMap = texture(gl.NEAREST, gl.CLAMP_TO_EDGE), frame = gl.createFramebuffer();

        /* The city codes on one sheet, in the pixels they are shown in. */
        function letters() {
            if (sheet === dpr) return;
            sheet = dpr;
            const canvas = document.createElement('canvas'), pen = canvas.getContext('2d', { willReadFrequently: true });
            canvas.width = Math.ceil(LABEL.columns * LABEL.width * dpr); canvas.height = Math.ceil(Math.ceil(world.nodes.length / LABEL.columns) * LABEL.height * dpr);
            pen.fillStyle = '#000'; pen.fillRect(0, 0, canvas.width, canvas.height);
            pen.setTransform(dpr, 0, 0, dpr, 0, 0);
            pen.font = '500 10px "Geist Mono", monospace'; pen.textBaseline = 'middle'; pen.textAlign = 'center'; pen.fillStyle = '#fff';
            world.nodes.forEach((node, i) => pen.fillText(node[0], (i % LABEL.columns + 0.5) * LABEL.width, (Math.floor(i / LABEL.columns) + 0.5) * LABEL.height + 0.5));
            gl.bindTexture(gl.TEXTURE_2D, labelMap);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
        }

        function resize(width, height, ratio, look) {
            size = [width, height]; dpr = ratio; view = look;
            gl.bindTexture(gl.TEXTURE_2D, linesMap);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
            gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, linesMap, 0);
            gl.viewport(0, 0, width, height);
            gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
            gl.useProgram(line.made);
            gl.enable(gl.BLEND); gl.blendEquation(gl.MAX);
            gl.uniform3fv(line.at.uView, view); gl.uniform2fv(line.at.uSize, size);
            for (const one of strokes) {
                gl.uniform4fv(line.at.uChannel, one.channel); gl.uniform1f(line.at.uHalf, one.width * dpr / 2);
                gl.bindVertexArray(one.array);
                // The world repeats sideways: every copy that touches the window.
                for (let k = Math.floor((view[1] + Math.PI) / TAU); k * TAU - Math.PI < view[1] + width / view[0]; k++) {
                    gl.uniform1f(line.at.uShift, k * TAU);
                    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, one.count);
                }
            }
            gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND);
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            // The texture was drawn with its first row at the bottom of the window, as texelFetch in the map expects.
            letters();
        }

        function batch(store, floats) {
            gl.bindVertexArray(store.array); gl.bindBuffer(gl.ARRAY_BUFFER, store.buffer);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, store.data, 0, store.count * floats);
        }

        /* One picture. s carries the state of the radar, the shield, the waves and the lane behind the chat. */
        function draw(s) {
            const at = map.at;
            gl.viewport(0, 0, size[0], size[1]);
            gl.disable(gl.BLEND);
            gl.useProgram(map.made); gl.bindVertexArray(empty);
            gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, linesMap); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, landMap);
            gl.uniform1i(at.uLand, 0); gl.uniform1i(at.uLines, 1);
            gl.uniform2fv(at.uSize, size); gl.uniform3fv(at.uView, view); gl.uniform2f(at.uEdge, world.top, world.bottom); gl.uniform1f(at.uRange, world.range);
            gl.uniform2f(at.uHome, s.home[0] * dpr, s.home[1] * dpr); gl.uniform2fv(at.uSun, s.sun);
            gl.uniform1f(at.uDpr, dpr); gl.uniform1f(at.uTime, s.time % 3600); gl.uniform1f(at.uSweep, s.sweep); gl.uniform1f(at.uPower, s.power); gl.uniform1f(at.uTurn, s.turn);
            gl.uniform1f(at.uShield, s.shield); gl.uniform1f(at.uAlarm, s.alarm); gl.uniform1f(at.uReveal, s.reveal);
            const hit = new Float32Array(HITS * 4), hitColor = new Float32Array(HITS * 3), wave = new Float32Array(WAVES * 4), waveColor = new Float32Array(WAVES * 3);
            s.hits.slice(-HITS).forEach((one, i) => { hit.set([one.x, one.y, one.age, one.power], i * 4); hitColor.set(one.color, i * 3); });
            s.waves.slice(-WAVES).forEach((one, i) => { wave.set([one.x * dpr, one.y * dpr, one.radius, one.power], i * 4); waveColor.set(one.color, i * 3); });
            gl.uniform4fv(at.uHit, hit); gl.uniform3fv(at.uHitColor, hitColor); gl.uniform4fv(at.uWave, wave); gl.uniform3fv(at.uWaveColor, waveColor);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
            if (arcs.count) {
                gl.useProgram(arc.made); gl.uniform2fv(arc.at.uSize, size); gl.uniform1f(arc.at.uDpr, dpr);
                batch(arcs, ARC_SIZE); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, STEPS * 2 + 2, arcs.count);
            }
            if (sprites.count) {
                gl.useProgram(sprite.made); gl.uniform2fv(sprite.at.uSize, size); gl.uniform1f(sprite.at.uDpr, dpr); gl.uniform1i(sprite.at.uLabels, 0);
                gl.bindTexture(gl.TEXTURE_2D, labelMap);
                batch(sprites, SPRITE_SIZE); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, sprites.count);
            }
            gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            gl.useProgram(veil.made); gl.bindVertexArray(empty);
            gl.uniform2fv(veil.at.uSize, size); gl.uniform2f(veil.at.uAcross, s.lane[0], s.lane[1]); gl.uniform1f(veil.at.uStrength, s.lane[2]); gl.uniform1f(veil.at.uSoft, 90 * dpr / size[0]);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            gl.bindVertexArray(null);
        }

        return {
            KIND, resize, draw,
            clear() { arcs.count = 0; sprites.count = 0; },
            /* All places in CSS pixels. */
            arc(from, bend, to, color, head, tail, light, width) {
                if (arcs.count < ARCS) arcs.data.set([from[0] * dpr, from[1] * dpr, to[0] * dpr, to[1] * dpr, bend[0] * dpr, bend[1] * dpr, ...color, head, tail, light, width], arcs.count++ * ARC_SIZE);
            },
            sprite(kind, x, y, half, color, light, a, b, c) {
                if (sprites.count < SPRITES) sprites.data.set([x * dpr, y * dpr, half, half, ...color, light, a || 0, b || 0, c || 0, 0, kind], sprites.count++ * SPRITE_SIZE);
            },
            label(index, x, y, color, light) {
                if (sprites.count >= SPRITES) return;
                const column = index % LABEL.columns, row = Math.floor(index / LABEL.columns), snap = v => Math.round(v * dpr);
                // On whole pixels, otherwise the letters blur.
                const w = Math.floor(LABEL.width * dpr / 2), h = Math.floor(LABEL.height * dpr / 2);
                sprites.data.set([snap(x - LABEL.width / 2) + w, snap(y - LABEL.height / 2) + h, w / dpr, h / dpr, ...color, light, column * LABEL.width + w / dpr - LABEL.width / 2, row * LABEL.height + h / dpr - LABEL.height / 2, 0, 0, KIND.label], sprites.count++ * SPRITE_SIZE);
            },
            /* Resolves when the programs can be used without waiting for them. */
            async compile() {
                while (parallel && !gl.isContextLost() && !parts.every(one => gl.getProgramParameter(one, parallel.COMPLETION_STATUS_KHR))) await new Promise(done => setTimeout(done, 16));
                [line, map, arc, sprite, veil] = parts.map(one => reveal(gl, one));
            },
            dispose() {
                buffers.forEach(([array, buffer]) => { gl.deleteVertexArray(array); gl.deleteBuffer(buffer); });
                textures.forEach(one => gl.deleteTexture(one)); parts.forEach(one => gl.deleteProgram(one));
                gl.deleteVertexArray(empty); gl.deleteFramebuffer(frame);
            }
        };
    }

    window.AuraCyberwarMap = { create, latitude, LABEL };
})();
