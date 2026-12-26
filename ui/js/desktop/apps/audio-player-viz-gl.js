(function () {
    'use strict';

    // WebGL2 core of the music visualizer: programs, HDR targets, the shared
    // frame block, audio textures and the film finish (bloom, tone curve,
    // lens fringe, grain). Scenes live in audio-player-viz-*.js and only draw
    // into the linear HDR target they are handed.

    const BINS = 256;
    const HISTORY = 256;
    const NOISE = 256;
    const BLOOM_LEVELS = 6;
    const FRAME_FLOATS = 4 * 11;
    const scenes = new Map();

    const HEADER = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
layout(std140) uniform Frame {
    vec4 uRes;   // width, height, aspect, detail 0..1
    vec4 uTime;  // seconds, delta, music clock, seed
    vec4 uBand;  // bass, mid, high, energy
    vec4 uHit;   // kick, snare, hat, drop
    vec4 uPtr;   // orbit x, orbit y, press, zoom
    vec4 uMix;   // intensity, idle, beat count, history head
    vec4 uPal[5];
};
uniform sampler2D uAudio;
uniform sampler2D uHist;
uniform sampler2D uNoise;
#define PI 3.14159265359
#define TAU 6.28318530718
#define KICK (uHit.x * uMix.x)
#define DROP (uHit.w * uMix.x)
float sat(float x) { return clamp(x, 0., 1.); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float spec(float x) { return textureLod(uAudio, vec2(clamp(x, 0., 1.) * .992 + .004, .125), 0.).r; }
float wave(float x) { return textureLod(uAudio, vec2(clamp(x, 0., 1.) * .992 + .004, .375), 0.).r; }
float peak(float x) { return textureLod(uAudio, vec2(clamp(x, 0., 1.) * .992 + .004, .625), 0.).r; }
float slow(float x) { return textureLod(uAudio, vec2(clamp(x, 0., 1.) * .992 + .004, .875), 0.).r; }
// Spectrum as it was "age" rows ago (60 rows are one second).
float hist(float x, float age) {
    return textureLod(uHist, vec2(clamp(x, 0., 1.) * .97 + .004, uMix.w - (clamp(age, 0., 250.) + .5) / 256.), 0.).r;
}
float kickHist(float age) { return textureLod(uHist, vec2(.998, uMix.w - (clamp(age, 0., 250.) + .5) / 256.), 0.).r; }
vec3 pal(float t) {
    t = fract(t) * 5.;
    int i = int(t);
    return mix(uPal[i % 5].rgb, uPal[(i + 1) % 5].rgb, smoothstep(0., 1., fract(t)));
}
float hash1(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 hash2(vec2 p) { float n = hash1(p); return vec2(n, hash1(p + n + 7.1)); }
float noise2(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return textureLod(uNoise, (i + f + .5) / 256., 0.).r;
}
float noise3(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    vec2 uv = i.xy + vec2(37., 239.) * i.z + f.xy;
    vec2 rg = textureLod(uNoise, (uv + .5) / 256., 0.).yx;
    return mix(rg.x, rg.y, f.z);
}
float fbm2(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * noise2(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1; a *= .5; } return s; }
float fbm3(vec3 p) { float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * noise3(p); p = p * 2.03 + vec3(1.7, 9.2, 3.3); a *= .5; } return s; }
float lum(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
// Sharp stars on a direction, a few layers deep, that stay put while the camera turns.
vec3 stars(vec3 rd, float density) {
    vec3 sum = vec3(0.);
    vec3 a = abs(rd);
    vec2 uv; float face;
    if (a.x > a.y && a.x > a.z) { uv = rd.yz / a.x; face = rd.x > 0. ? 1. : 2.; }
    else if (a.y > a.z) { uv = rd.xz / a.y; face = rd.y > 0. ? 3. : 4.; }
    else { uv = rd.xy / a.z; face = rd.z > 0. ? 5. : 6.; }
    for (int i = 0; i < 3; i++) {
        float scale = 26. + float(i) * 34.;
        vec2 g = uv * scale, id = floor(g) + face * 131. + float(i) * 57.;
        vec2 h = hash2(id);
        float mag = pow(hash1(id + 3.7), 11. / max(density, .05));
        vec2 d = fract(g) - .5 - (h - .5) * .7;
        float px = scale / uRes.y;
        float core = smoothstep(px + .035 * mag, 0., length(d));
        float twinkle = .75 + .25 * sin(uTime.x * (1. + h.x * 4.) + h.y * TAU) + uHit.z * .6 * step(.7, h.x);
        sum += core * mag * mag * twinkle * mix(vec3(1.), pal(h.x), .45) * 5.;
    }
    return sum;
}
`;

    const FULLSCREEN = `#version 300 es
out vec2 vUv;
void main() {
    vUv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    gl_Position = vec4(vUv * 2. - 1., 0., 1.);
}`;

    const DOWN = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uSrc; uniform vec2 uTexel; uniform float uFirst; uniform float uThreshold;
vec3 tap(vec2 d) { return min(textureLod(uSrc, vUv + d * uTexel, 0.).rgb, vec3(24.)); }
float weight(vec3 c) { return 1. / (1. + max(c.r, max(c.g, c.b)) * uFirst); }
void main() {
    vec3 a = tap(vec2(-1., -1.)), b = tap(vec2(1., -1.)), c = tap(vec2(-1., 1.)), d = tap(vec2(1., 1.)), e = tap(vec2(0.));
    vec3 l = tap(vec2(-2., 0.)), r = tap(vec2(2., 0.)), t = tap(vec2(0., 2.)), u = tap(vec2(0., -2.));
    float wa = weight(a), wb = weight(b), wc = weight(c), wd = weight(d), we = weight(e);
    vec3 inner = (a * wa + b * wb + c * wc + d * wd + e * we) / (wa + wb + wc + wd + we);
    vec3 col = mix((l + r + t + u + e) / 5., inner, .6);
    if (uFirst > .5) {
        float m = max(col.r, max(col.g, col.b));
        float knee = clamp(m - uThreshold + .3, 0., .6);
        col *= max(knee * knee / 1.2, m - uThreshold) / max(m, 1e-4);
    }
    o = vec4(col, 1.);
}`;

    const UP = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uSrc; uniform vec2 uTexel; uniform float uGain;
void main() {
    vec2 d = uTexel;
    vec3 s = textureLod(uSrc, vUv, 0.).rgb * 4.;
    s += (textureLod(uSrc, vUv + vec2(d.x, 0.), 0.).rgb + textureLod(uSrc, vUv - vec2(d.x, 0.), 0.).rgb
        + textureLod(uSrc, vUv + vec2(0., d.y), 0.).rgb + textureLod(uSrc, vUv - vec2(0., d.y), 0.).rgb) * 2.;
    s += textureLod(uSrc, vUv + d, 0.).rgb + textureLod(uSrc, vUv - d, 0.).rgb
        + textureLod(uSrc, vUv + vec2(d.x, -d.y), 0.).rgb + textureLod(uSrc, vUv + vec2(-d.x, d.y), 0.).rgb;
    o = vec4(s / 16. * uGain, 1.);
}`;

    const FINISH = HEADER + `
in vec2 vUv; out vec4 o;
uniform sampler2D uScene; uniform sampler2D uBloom; uniform sampler2D uPrev;
uniform vec4 uLook;  // bloom, exposure, fringe, vignette
uniform float uFade; // 0 shows the previous scene, 1 the current one
vec3 filmic(vec3 v) {
    v = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777) * v;
    v = (v * (v + .0245786) - .000090537) / (v * (.983729 * v + .4329510) + .238081);
    return clamp(mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602) * v, 0., 1.);
}
void main() {
    vec2 c = vUv - .5;
    float r2 = dot(c * vec2(uRes.z, 1.), c * vec2(uRes.z, 1.));
    vec2 split = c * r2 * uLook.z * (.0042 + KICK * .0050);
    vec3 col = vec3(textureLod(uScene, vUv + split, 0.).r, textureLod(uScene, vUv, 0.).g, textureLod(uScene, vUv - split, 0.).b);
    vec3 glow = textureLod(uBloom, vUv, 0.).rgb;
    col = max(col, 0.) + glow * uLook.x;
    col *= uLook.y * (1. - uLook.w * smoothstep(.12, 1.05, r2));
    col = filmic(col);
    col = mix(col * 12.92, 1.055 * pow(max(col, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, col));
    if (uFade < 1.) {
        float n = fbm2(vUv * vec2(uRes.z, 1.) * 5. + 9.) * .7 + length(c) * .6;
        float edge = smoothstep(uFade * 1.35 - .22, uFade * 1.35, n);
        vec2 pull = c * uFade * .12;
        vec3 old = textureLod(uPrev, vUv - pull, 0.).rgb;
        col = mix(col, old, edge) + pal(.1) * edge * (1. - edge) * 1.1;
    }
    float grain = hash1(gl_FragCoord.xy + fract(uTime.x * 7.13) * 91.7) - .5;
    o = vec4(col + grain * .022, 1.);
}`;

    function perspective(fov, aspect, near, far) {
        const f = 1 / Math.tan(fov / 2);
        return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]);
    }

    function lookAt(eye, at, roll) {
        const norm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
        const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
        const z = norm([eye[0] - at[0], eye[1] - at[1], eye[2] - at[2]]);
        const x = norm(cross([Math.sin(roll || 0), Math.cos(roll || 0), 0], z));
        const y = cross(z, x);
        const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
        return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]);
    }

    function multiply(a, b) {
        const out = new Float32Array(16);
        for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
            out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
        }
        return out;
    }

    // Repeatable noise, so a scene looks the same after a context loss.
    function randomSource(seed) {
        let s = seed >>> 0;
        return () => {
            s = (s + 0x6D2B79F5) >>> 0;
            let t = Math.imul(s ^ (s >>> 15), 1 | s);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    // failIfMajorPerformanceCaveat alone is not enough: without a graphics card
    // Chrome still returns a SwiftShader context. Ask a spare canvas for the
    // renderer name, because the real one must stay free for the 2D stage.
    let softwareGL;
    function softwareRenderer() {
        if (softwareGL !== undefined) return softwareGL;
        const probe = document.createElement('canvas');
        probe.width = probe.height = 1;
        const gl = probe.getContext('webgl2');
        if (!gl) return (softwareGL = false);
        const info = gl.getExtension('WEBGL_debug_renderer_info');
        const name = (info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER);
        softwareGL = /swiftshader|llvmpipe|lavapipe|softpipe|software|basic render/i.test(name);
        const lose = gl.getExtension('WEBGL_lose_context');
        if (lose) lose.loseContext();
        return softwareGL;
    }

    function createKit(canvas, allowSoftware) {
        if (!allowSoftware && softwareRenderer()) return null;
        const gl = canvas.getContext('webgl2', {
            alpha: false, antialias: false, depth: false, stencil: false,
            powerPreference: 'high-performance',
            failIfMajorPerformanceCaveat: !allowSoftware
        });
        if (!gl || !gl.getExtension('EXT_color_buffer_float')) return null;
        const parallel = gl.getExtension('KHR_parallel_shader_compile');
        const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
        const emptyArray = gl.createVertexArray();
        const programs = new Set();
        const targets = new Set();
        const frameData = new Float32Array(FRAME_FLOATS);
        const frameBuffer = gl.createBuffer();
        gl.bindBuffer(gl.UNIFORM_BUFFER, frameBuffer);
        gl.bufferData(gl.UNIFORM_BUFFER, frameData.byteLength, gl.DYNAMIC_DRAW);
        gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, frameBuffer);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

        function texture(width, height, internal, format, type, filter, wrap, data) {
            const tex = gl.createTexture();
            // A spare unit: units 0-2 hold the audio and noise textures.
            gl.activeTexture(gl.TEXTURE9);
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.texImage2D(gl.TEXTURE_2D, 0, internal, width, height, 0, format, type, data || null);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
            return tex;
        }

        const audioRows = new Float32Array(BINS * 4);
        const historyRow = new Float32Array(BINS);
        const audioTex = texture(BINS, 4, gl.R16F, gl.RED, gl.FLOAT, gl.LINEAR, gl.CLAMP_TO_EDGE);
        const historyTex = texture(BINS, HISTORY, gl.R16F, gl.RED, gl.FLOAT, gl.LINEAR, gl.REPEAT, new Float32Array(BINS * HISTORY));
        const noiseTex = (() => {
            const rnd = randomSource(20261222);
            const data = new Float32Array(NOISE * NOISE * 4);
            const base = Float32Array.from({ length: NOISE * NOISE }, rnd);
            const extra = Float32Array.from({ length: NOISE * NOISE }, rnd);
            for (let y = 0; y < NOISE; y++) for (let x = 0; x < NOISE; x++) {
                const i = y * NOISE + x;
                const shifted = ((y + 239) % NOISE) * NOISE + ((x + 37) % NOISE);
                data[i * 4] = base[shifted];
                data[i * 4 + 1] = base[i];
                data[i * 4 + 2] = extra[shifted];
                data[i * 4 + 3] = extra[i];
            }
            return texture(NOISE, NOISE, gl.RGBA16F, gl.RGBA, gl.FLOAT, gl.LINEAR, gl.REPEAT, data);
        })();

        function shader(type, source) {
            const item = gl.createShader(type);
            gl.shaderSource(item, source);
            gl.compileShader(item);
            return item;
        }

        // Compiles without waiting. ready() finishes the link once the driver
        // is done, so a heavy scene never freezes the desktop.
        function program(name, vertex, fragment) {
            const handle = gl.createProgram();
            const vs = shader(gl.VERTEX_SHADER, vertex || FULLSCREEN);
            const fs = shader(gl.FRAGMENT_SHADER, fragment);
            gl.attachShader(handle, vs);
            gl.attachShader(handle, fs);
            gl.linkProgram(handle);
            const item = { name, handle, uniforms: null, failed: false };
            item.ready = wait => {
                if (item.uniforms) return true;
                if (item.failed) return false;
                if (!wait && parallel && !gl.getProgramParameter(handle, parallel.COMPLETION_STATUS_KHR)) return false;
                if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) {
                    item.failed = true;
                    item.error = [gl.getProgramInfoLog(handle), gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs)].filter(Boolean).join('\n');
                    if (!gl.isContextLost()) console.error('[music visualizer] ' + name + ': ' + item.error);
                    return false;
                }
                gl.deleteShader(vs);
                gl.deleteShader(fs);
                item.uniforms = new Map();
                const count = gl.getProgramParameter(handle, gl.ACTIVE_UNIFORMS);
                gl.useProgram(handle);
                let unit = 3;
                for (let i = 0; i < count; i++) {
                    const info = gl.getActiveUniform(handle, i);
                    const at = gl.getUniformLocation(handle, info.name);
                    if (!at) continue;
                    const key = info.name.replace(/\[0\]$/, '');
                    const entry = { at, type: info.type, unit: -1 };
                    if (info.type === gl.SAMPLER_2D) {
                        entry.unit = key === 'uAudio' ? 0 : key === 'uHist' ? 1 : key === 'uNoise' ? 2 : unit++;
                        gl.uniform1i(at, entry.unit);
                    }
                    item.uniforms.set(key, entry);
                }
                const block = gl.getUniformBlockIndex(handle, 'Frame');
                if (block !== gl.INVALID_INDEX) gl.uniformBlockBinding(handle, block, 0);
                return true;
            };
            programs.add(item);
            return item;
        }

        function use(item, values) {
            gl.useProgram(item.handle);
            for (const key in values || {}) {
                const entry = item.uniforms.get(key);
                if (!entry) continue;
                const value = values[key];
                if (entry.type === gl.SAMPLER_2D) {
                    gl.activeTexture(gl.TEXTURE0 + entry.unit);
                    gl.bindTexture(gl.TEXTURE_2D, value && value.tex ? value.tex : value);
                } else if (entry.type === gl.FLOAT_MAT4) gl.uniformMatrix4fv(entry.at, false, value);
                else if (entry.type === gl.FLOAT_VEC2) gl.uniform2fv(entry.at, value);
                else if (entry.type === gl.FLOAT_VEC3) gl.uniform3fv(entry.at, value);
                else if (entry.type === gl.FLOAT_VEC4) gl.uniform4fv(entry.at, value);
                else if (entry.type === gl.INT) gl.uniform1i(entry.at, value);
                else if (typeof value === 'number') gl.uniform1f(entry.at, value);
                else gl.uniform1fv(entry.at, value);
            }
        }

        function target(width, height, options) {
            const o = Object.assign({ internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR, wrap: gl.CLAMP_TO_EDGE, count: 1 }, options);
            const w = Math.max(1, Math.round(width));
            const h = Math.max(1, Math.round(height));
            const textures = [];
            const fbo = gl.createFramebuffer();
            gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
            for (let i = 0; i < o.count; i++) {
                const tex = texture(w, h, o.internal, o.format, o.type, o.filter, o.wrap, o.data && o.data[i]);
                textures.push(tex);
                gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, tex, 0);
            }
            if (o.count > 1) gl.drawBuffers(textures.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
            if (!o.data) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
            const item = { fbo, textures, tex: textures[0], width: w, height: h, free() { textures.forEach(tex => gl.deleteTexture(tex)); gl.deleteFramebuffer(fbo); targets.delete(item); } };
            targets.add(item);
            return item;
        }

        function pair(width, height, options) {
            let read = target(width, height, options);
            let write = target(width, height, options);
            return {
                get read() { return read; },
                get write() { return write; },
                swap() { const held = read; read = write; write = held; },
                free() { read.free(); write.free(); }
            };
        }

        function bind(destination) {
            if (destination) {
                gl.bindFramebuffer(gl.FRAMEBUFFER, destination.fbo);
                gl.viewport(0, 0, destination.width, destination.height);
            } else {
                gl.bindFramebuffer(gl.FRAMEBUFFER, null);
                gl.viewport(0, 0, canvas.width, canvas.height);
            }
        }

        function pass(item, destination, values) {
            bind(destination);
            use(item, values);
            gl.bindVertexArray(emptyArray);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        }

        // Geometry with depth and 4x anti-aliasing, resolved into an HDR target.
        let msaa = null;
        function geometry(destination, draw) {
            if (!msaa || msaa.width !== destination.width || msaa.height !== destination.height) {
                freeGeometry();
                const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
                const fbo = gl.createFramebuffer();
                const color = gl.createRenderbuffer();
                const depth = gl.createRenderbuffer();
                gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
                gl.bindRenderbuffer(gl.RENDERBUFFER, color);
                gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA16F, destination.width, destination.height);
                gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, color);
                gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
                gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, destination.width, destination.height);
                gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
                msaa = { fbo, color, depth, width: destination.width, height: destination.height };
            }
            bind(msaa);
            gl.clearColor(0, 0, 0, 1);
            gl.clearDepth(1);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            gl.enable(gl.DEPTH_TEST);
            draw(msaa);
            gl.disable(gl.DEPTH_TEST);
            gl.disable(gl.BLEND);
            gl.depthMask(true);
            gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msaa.fbo);
            gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, destination.fbo);
            gl.blitFramebuffer(0, 0, msaa.width, msaa.height, 0, 0, msaa.width, msaa.height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        }

        function freeGeometry() {
            if (!msaa) return;
            gl.deleteFramebuffer(msaa.fbo);
            gl.deleteRenderbuffer(msaa.color);
            gl.deleteRenderbuffer(msaa.depth);
            msaa = null;
        }

        function mesh(attributes, indices) {
            const vao = gl.createVertexArray();
            const buffers = [];
            gl.bindVertexArray(vao);
            attributes.forEach((attribute, slot) => {
                const buffer = gl.createBuffer();
                buffers.push(buffer);
                gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
                gl.bufferData(gl.ARRAY_BUFFER, attribute.data, gl.STATIC_DRAW);
                gl.enableVertexAttribArray(slot);
                gl.vertexAttribPointer(slot, attribute.size, gl.FLOAT, false, 0, 0);
            });
            let count = 0;
            if (indices) {
                const buffer = gl.createBuffer();
                buffers.push(buffer);
                gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffer);
                gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
                count = indices.length;
            }
            gl.bindVertexArray(null);
            return {
                draw(instances) {
                    gl.bindVertexArray(vao);
                    if (instances) gl.drawElementsInstanced(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0, instances);
                    else gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0);
                },
                free() { gl.deleteVertexArray(vao); buffers.forEach(buffer => gl.deleteBuffer(buffer)); }
            };
        }

        const down = program('bloom down', null, DOWN);
        const up = program('bloom up', null, UP);
        const finish = program('finish', null, FINISH);
        const black = target(1, 1);
        let bloom = [];

        function resizeBloom(width, height) {
            bloom.forEach(item => item.free());
            bloom = [];
            let w = width;
            let h = height;
            for (let i = 0; i < BLOOM_LEVELS && Math.min(w, h) > 8; i++) {
                w = Math.ceil(w / 2);
                h = Math.ceil(h / 2);
                bloom.push(target(w, h));
            }
        }

        function present(scene, look, fade, previous) {
            gl.disable(gl.BLEND);
            if (look.bloom > 0 && bloom.length) {
                let source = scene;
                bloom.forEach((level, i) => {
                    pass(down, level, { uSrc: source, uTexel: [1 / source.width, 1 / source.height], uFirst: i ? 0 : 1, uThreshold: look.threshold });
                    source = level;
                });
                gl.enable(gl.BLEND);
                gl.blendFunc(gl.ONE, gl.ONE);
                for (let i = bloom.length - 1; i > 0; i--) {
                    pass(up, bloom[i - 1], { uSrc: bloom[i], uTexel: [1 / bloom[i].width, 1 / bloom[i].height], uGain: 0.85 });
                }
                gl.disable(gl.BLEND);
            }
            pass(finish, null, {
                uScene: scene, uBloom: look.bloom > 0 && bloom.length ? bloom[0] : black, uPrev: previous || black,
                uLook: [look.bloom * 0.34, look.exposure, look.fringe, look.vignette], uFade: previous ? fade : 1
            });
        }

        function upload(frame, view) {
            audioRows.set(frame.spectrum, 0);
            audioRows.set(frame.wave, BINS);
            audioRows.set(frame.peaks, BINS * 2);
            audioRows.set(frame.slow, BINS * 3);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, audioTex);
            gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, BINS, 4, gl.RED, gl.FLOAT, audioRows);
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D, historyTex);
            historyRow.set(frame.spectrum);
            historyRow[BINS - 1] = historyRow[BINS - 2] = historyRow[BINS - 3] = frame.kick;
            for (let i = 0; i < frame.newRows; i++) {
                const row = ((frame.rows - frame.newRows + i) % HISTORY + HISTORY) % HISTORY;
                gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, row, BINS, 1, gl.RED, gl.FLOAT, historyRow);
            }
            gl.activeTexture(gl.TEXTURE2);
            gl.bindTexture(gl.TEXTURE_2D, noiseTex);

            const head = ((frame.rows - 1 + frame.rowPhase) % HISTORY) / HISTORY;
            frameData.set([
                view.width, view.height, view.width / view.height, view.detail,
                frame.time, frame.dt, frame.flow, view.seed,
                frame.bass, frame.mid, frame.high, frame.energy,
                frame.kick, frame.snare, frame.hat, frame.drop,
                view.orbitX, view.orbitY, view.press, view.zoom,
                view.intensity, frame.idle, frame.beats, head
            ], 0);
            for (let i = 0; i < 5; i++) frameData.set([view.palette[i][0], view.palette[i][1], view.palette[i][2], 1], 24 + i * 4);
            gl.bindBuffer(gl.UNIFORM_BUFFER, frameBuffer);
            gl.bufferSubData(gl.UNIFORM_BUFFER, 0, frameData);
        }

        // GPU milliseconds of a finished frame, or 0 while none is known.
        const queries = [];
        let querying = null;
        function beginTimer() {
            if (!timer || querying || queries.length > 3) return;
            querying = gl.createQuery();
            gl.beginQuery(timer.TIME_ELAPSED_EXT, querying);
        }
        function endTimer() {
            if (querying) { gl.endQuery(timer.TIME_ELAPSED_EXT); queries.push(querying); querying = null; }
            let result = 0;
            while (queries.length && gl.getQueryParameter(queries[0], gl.QUERY_RESULT_AVAILABLE)) {
                const query = queries.shift();
                if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) result = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
                gl.deleteQuery(query);
            }
            return result;
        }

        function dispose() {
            queries.forEach(query => gl.deleteQuery(query));
            freeGeometry();
            [...targets].forEach(item => item.free());
            programs.forEach(item => gl.deleteProgram(item.handle));
            [audioTex, historyTex, noiseTex].forEach(item => gl.deleteTexture(item));
            gl.deleteBuffer(frameBuffer);
            gl.deleteVertexArray(emptyArray);
            const lose = gl.getExtension('WEBGL_lose_context');
            if (lose) lose.loseContext();
        }

        return {
            gl, HEADER, FULLSCREEN, hasTimer: !!timer,
            program, use, pass, bind, target, pair, texture, mesh, geometry, freeGeometry,
            present, resizeBloom, upload, beginTimer, endTimer, dispose,
            ready: () => [down, up, finish].map(item => item.ready()).every(Boolean),
            failed: () => [down, up, finish].some(item => item.failed),
            freeProgram(item) { gl.deleteProgram(item.handle); programs.delete(item); },
            math: { perspective, lookAt, multiply }, randomSource
        };
    }

    window.AudioPlayerGL = Object.freeze({
        createKit,
        scenes,
        // factory(kit) returns { programs, look, scale, render(target, frame, view), resize?, pointer?, cover?, dispose? }
        scene(id, factory) { scenes.set(id, factory); }
    });
})();
