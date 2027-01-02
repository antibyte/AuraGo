(function () {
    'use strict';

    // Live dock behind the desktop shell (z-index -1): one WebGL2 canvas over the poster of the wallpaper.
    // The hall comes as pictures with one exposure per light (ui/img/themes/giger-dock), the craft as a mesh, the hoses as
    // curves. Everything that moves is a function of the clock plus two springs, so a frozen frame is reproducible.

    const S = window.AuraGigerDockShaders;
    const BASE = '/img/themes/giger-dock/';
    const LIGHTS = ['sunL', 'sunR', 'key', 'fill', 'amber'];
    // Share of the screen's pixels, steps through the air, frames per second at rest and while the pointer plays.
    const QUALITY = [{ scale: 1, steps: 22, fps: 30, live: 60, samples: 4 }, { scale: .8, steps: 16, fps: 30, live: 45, samples: 4 }, { scale: .62, steps: 11, fps: 24, live: 30, samples: 2 }];
    const MAX_SIDE = 2880, RINGS = 6, POINTS = 64;
    const SOFTWARE_GPU = /swiftshader|llvmpipe|lavapipe|softpipe|software|basic render/i;

    // Linear light of the day: sun through the left windows, through the right ones, the skylight over the craft, the far end of
    // the hall, amber lamps, exposure.
    const NIGHT = { l: [.20, .30, .42], r: [0, 0, 0], key: [.15, .20, .27], fill: [.07, .12, .17], amber: 1.35, exposure: 1.18 };
    const KEYS = [
        [0, NIGHT], [5, NIGHT],
        [7, { l: [1.35, .92, .66], r: [0, 0, 0], key: [.36, .39, .45], fill: [.42, .42, .46], amber: .95, exposure: 1.02 }],
        [9.5, { l: [1.9, 1.72, 1.42], r: [0, 0, 0], key: [.62, .68, .72], fill: [.42, .54, .60], amber: .72, exposure: 1 }],
        [13, { l: [.30, .33, .36], r: [.75, .80, .84], key: [1, 1.05, 1.06], fill: [.55, .66, .70], amber: .66, exposure: 1 }],
        [16, { l: [0, 0, 0], r: [1.9, 1.62, 1.22], key: [.72, .74, .74], fill: [.50, .54, .54], amber: .74, exposure: 1 }],
        [18.5, { l: [0, 0, 0], r: [2.3, 1.15, .48], key: [.36, .38, .42], fill: [.42, .33, .28], amber: 1, exposure: 1 }],
        [20.3, { l: [0, 0, 0], r: [.55, .24, .16], key: [.22, .26, .33], fill: [.20, .20, .25], amber: 1.25, exposure: 1.1 }],
        [22, NIGHT], [24, NIGHT]
    ];

    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const mix = (a, b, k) => a + (b - a) * k;
    const frac = v => v - Math.floor(v);
    const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
    const unit = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

    function moodAt(hour) {
        let i = 1;
        while (i < KEYS.length - 1 && KEYS[i][0] < hour) i++;
        const [h0, a] = KEYS[i - 1], [h1, b] = KEYS[i];
        let k = clamp((hour - h0) / Math.max(h1 - h0, .001), 0, 1);
        k = k * k * (3 - 2 * k);
        const out = {};
        for (const key of Object.keys(a)) out[key] = Array.isArray(a[key]) ? a[key].map((v, j) => mix(v, b[key][j], k)) : mix(a[key], b[key], k);
        return out;
    }

    // 4x4 matrices in column order, only what the craft needs: turn about the three world axes, then place.
    function turn(x, y, z) {
        const [a, b, c, d, e, f] = [Math.cos(x), Math.sin(x), Math.cos(y), Math.sin(y), Math.cos(z), Math.sin(z)];
        return [e * c, f * c, -d, e * d * b - f * a, f * d * b + e * a, c * b, e * d * a + f * b, f * d * a - e * b, c * a];
    }
    function pose(rest, lift, spin) {
        const r = turn(...spin), m = new Float32Array(16);
        for (let c = 0; c < 3; c++) for (let i = 0; i < 3; i++) m[c * 4 + i] = r[i] * rest[c * 4] + r[3 + i] * rest[c * 4 + 1] + r[6 + i] * rest[c * 4 + 2];
        for (let i = 0; i < 3; i++) m[12 + i] = rest[12 + i] + lift[i];
        m[15] = 1;
        return m;
    }
    function inverse(m) {
        const o = new Float32Array(16);
        for (let c = 0; c < 3; c++) for (let i = 0; i < 3; i++) o[c * 4 + i] = m[i * 4 + c];
        for (let i = 0; i < 3; i++) o[12 + i] = -(o[i] * m[12] + o[4 + i] * m[13] + o[8 + i] * m[14]);
        o[15] = 1;
        return o;
    }
    const apply = (m, p) => [0, 1, 2].map(i => m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2] + m[12 + i]);

    // Sockets under the belly, the places where the hoses leave bank and floor, and how far they hang through.
    const HOSES = [
        { socket: [1.05, 1.3], base: [8.9, 3.4, .9] }, { socket: [1.5, -1.1], base: [6.9, -3.3, -1.7], sag: .12 },
        { socket: [-1.05, 1.3], base: [-.6, 9.5, .2] }, { socket: [-1.5, -1.1], base: [-3.3, 5.4, 1] }
    ];
    function hoseCurve(model, hose, sway, out, row) {
        const a = apply(model, [...hose.socket, -.62]), b = apply(model, [...hose.socket, -1.35]), e = hose.base;
        const sag = hose.sag || 1, along = k => [0, 1, 2].map(i => mix(b[i], e[i], k));
        const P = [a, b, add(along(.35), [sway[0], sway[1], -1.5 * sag + sway[2]]), add(along(.72), [sway[0] * .6, sway[1] * .6, -1.25 * sag + sway[2] * .5]), e];
        const Q = [add([0, 0, 0], a, 2).map((v, i) => v - b[i]), ...P, add([0, 0, 0], e, 2).map((v, i) => v - P[3][i])], dense = [], at = [0];
        for (let s = 1; s < Q.length - 2; s++) for (let j = 0; j < 20 + (s === Q.length - 3 ? 1 : 0); j++) {
            const t = j / 20, [p0, p1, p2, p3] = Q.slice(s - 1, s + 3);
            dense.push([0, 1, 2].map(i => .5 * (2 * p1[i] + (p2[i] - p0[i]) * t + (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * t * t + (3 * p1[i] - p0[i] - 3 * p2[i] + p3[i]) * t ** 3)));
            const n = dense.length; if (n > 1) at.push(at[n - 2] + Math.hypot(...[0, 1, 2].map(i => dense[n - 1][i] - dense[n - 2][i])));
        }
        const total = at[at.length - 1], C = [];
        for (let i = 0, j = 0; i < POINTS; i++) {
            const want = total * i / (POINTS - 1);
            while (j < at.length - 2 && at[j + 1] < want) j++;
            const k = clamp((want - at[j]) / Math.max(at[j + 1] - at[j], 1e-6), 0, 1); C.push([0, 1, 2].map(c => mix(dense[j][c], dense[j + 1][c], k)));
        }
        let u = [0, 1, 0];
        for (let i = 0; i < POINTS; i++) {
            const t = unit(add(C[Math.min(i + 1, POINTS - 1)], C[Math.max(i - 1, 0)], -1)), d = u[0] * t[0] + u[1] * t[1] + u[2] * t[2];
            u = unit(add(u, t, -d));
            [C[i], u, t].forEach((v, k) => out.set(v, ((row * 3 + k) * POINTS + i) * 4));
        }
        return total;
    }

    function create({ motion, noteError, readState, onReady }) {
        const host = document.createElement('div');
        host.className = 'vd-fx-giger-scene';
        host.setAttribute('aria-hidden', 'true');
        host.style.cssText = 'position:fixed;inset:0;z-index:-1;pointer-events:none;overflow:hidden;opacity:0;transition:opacity 900ms ease;';
        const canvas = document.createElement('canvas');
        canvas.style.cssText = 'width:100%;height:100%;display:block;';
        host.appendChild(canvas);
        const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
        if (!gl) throw new Error('WebGL2 is not available');
        // Software WebGL cannot carry the dock: the poster stays. The hook lets a test or a developer draw it anyway.
        const names = gl.getExtension('WEBGL_debug_renderer_info'), gpu = String(gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
        const release = () => { const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); };
        if (SOFTWARE_GPU.test(gpu) && window.__auraGigerSoftwareGL !== true) { release(); return null; }
        document.body.insertBefore(host, document.body.firstChild);

        let disposed = false, paused = false, ready = false, lost = false, raf = 0, timer = 0;
        let last = 0, started = performance.now(), idle = 0, frames = 0, cost = 0, before = 0, airAt = -1;
        let hourOverride = null, freeze = null, quality = 0, qualityLock = null, slow = 0, quick = 0, pace = 0, paces = [];
        let width = 1, height = 1, kind = '', loading = '', litHour = -1, info = null, res = null;
        const pointer = { x: 0, y: 0, at: -1e9, seen: false }, tilt = { x: 0, y: 0, vx: 0, vy: 0 }, eye = [0, 0], lamp = { p: [0, -8, 4], power: 0 };
        const wobble = HOSES.map(() => ({ p: [0, 0, 0], v: [0, 0, 0], last: null }));
        const kick = { dip: 0, v: 0, flare: 0, burst: 0 }, rings = [], curves = new Float32Array(POINTS * 12 * 4);

        // ---- small WebGL helpers
        function shader(type, source) { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); return s; }
        function begin(vs, fs) {
            const p = gl.createProgram(), a = shader(gl.VERTEX_SHADER, vs), b = shader(gl.FRAGMENT_SHADER, fs);
            gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p);
            return { p, a, b };
        }
        function finish({ p, a, b }) {                                  // asked only after every program was handed to the driver
            if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
                throw new Error('shader: ' + String(gl.getShaderInfoLog(a) || gl.getShaderInfoLog(b) || gl.getProgramInfoLog(p)).slice(0, 400));
            }
            gl.deleteShader(a); gl.deleteShader(b);
            const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
            for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name.replace(/\[0\]$/, ''); u[name] = gl.getUniformLocation(p, name); }
            return { p, u };
        }
        const version = () => '?v=' + encodeURIComponent(window.BUILD_VERSION || 'dev');
        async function load(name) {
            const response = await fetch(BASE + name + version(), { credentials: 'same-origin' });
            if (!response.ok) throw new Error(name + ' ' + response.status);
            return response;
        }
        const picture = async name => createImageBitmap(await (await load(name)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
        function setup(target, { mips = false, nearest = false, repeat = false } = {}) {
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, nearest ? gl.NEAREST : gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, nearest ? gl.NEAREST : mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
            return target;
        }
        function texture(bitmap, mips = false) {
            const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
            bitmap.close(); if (mips) gl.generateMipmap(gl.TEXTURE_2D);
            return setup(t, { mips });
        }
        function target(w, h, { mips = false, deep = false, repeat = false, depth = false } = {}) {
            const t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t);
            gl.texStorage2D(gl.TEXTURE_2D, mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, deep && res.deep ? gl.RGBA16F : gl.RGBA8, w, h);
            setup(t, { mips, repeat });
            gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
            const out = { t, f, w, h, mips };
            if (depth) { out.z = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, out.z); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, out.z); }
            return out;
        }
        function smoothTarget(w, h, samples) {                           // multisampled, resolved into a texture with mips
            const out = target(w, h, { mips: true, deep: true }), n = Math.min(samples, gl.getParameter(gl.MAX_SAMPLES)); out.ms = gl.createFramebuffer(); out.c = gl.createRenderbuffer(); out.z = gl.createRenderbuffer();
            gl.bindFramebuffer(gl.FRAMEBUFFER, out.ms);
            gl.bindRenderbuffer(gl.RENDERBUFFER, out.c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, res.deep ? gl.RGBA16F : gl.RGBA8, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, out.c);
            gl.bindRenderbuffer(gl.RENDERBUFFER, out.z); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, out.z);
            return out;
        }
        function drop(t) { if (!t) return; gl.deleteTexture(t.t); [t.f, t.ms].forEach(f => f && gl.deleteFramebuffer(f)); [t.c, t.z].forEach(r => r && gl.deleteRenderbuffer(r)); }
        function use(prog) { gl.useProgram(prog.p); res.unit = 0; res.now = prog; }
        function bind(name, tex) {
            const at = res.now.u[name]; if (!at) return;
            gl.activeTexture(gl.TEXTURE0 + res.unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(at, res.unit++);
        }
        const SET = { 1: 'uniform1f', 2: 'uniform2fv', 3: 'uniform3fv', 4: 'uniform4fv' };
        function set(values) {
            for (const [name, v] of Object.entries(values)) { const at = res.now.u[name]; if (at) { if (typeof v === 'number') gl.uniform1f(at, v); else gl[SET[v.length]](at, v); } }
        }

        // ---- loading
        function wantedKind() { return width / height < .8 ? 'tall' : 'wide'; }
        async function loadPlates(want) {
            if (loading === want) return;
            loading = want;
            const list = [...LIGHTS.map(l => 'hall-' + l), ...LIGHTS.map(l => 'mirror-' + l), 'data', 'normal'], bitmaps = await Promise.all(list.map(n => picture(want + '-' + n + '.webp')));
            if (disposed || lost || loading !== want) { bitmaps.forEach(b => b.close()); return; }
            const old = res.plate, plate = { tex: {} }, size = i => [bitmaps[i].width, bitmaps[i].height], [hw, hh] = size(0), [mw, mh] = size(5);
            list.forEach((n, i) => { plate.tex[n] = texture(bitmaps[i], n === 'data'); });
            plate.lit = target(hw, hh, { mips: true, deep: true }); plate.mirror = target(mw, mh, { mips: true, deep: true });
            res.plate = plate; kind = want; loading = ''; litHour = -1;
            if (old) { Object.values(old.tex).forEach(t => gl.deleteTexture(t)); drop(old.lit); drop(old.mirror); }
        }
        function buildCraft(buffer) {
            const c = info.craft, vertices = gl.createBuffer(), index = gl.createBuffer(), data = new Uint8Array(buffer);
            gl.bindVertexArray(null);
            gl.bindBuffer(gl.ARRAY_BUFFER, vertices); gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, c.vertexBytes), gl.STATIC_DRAW);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.subarray(c.vertexBytes), gl.STATIC_DRAW);
            res.parts = {};
            for (const part of c.parts) {
                const vao = gl.createVertexArray(), at = part.base * c.stride; gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vertices); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index);
                [[0, 4, gl.UNSIGNED_SHORT, 0], [1, 2, gl.SHORT, 8], [2, 4, gl.UNSIGNED_BYTE, 12], [3, 4, gl.UNSIGNED_BYTE, 16]].forEach(([slot, n, type, offset]) => { gl.enableVertexAttribArray(slot); gl.vertexAttribPointer(slot, n, type, true, c.stride, at + offset); });
                res.parts[part.name] = { vao, count: part.count, offset: part.first * 2 };
            }
            const rows = 900, around = 18, grid = new Float32Array((rows + 1) * (around + 1) * 2), strip = new Uint16Array(rows * around * 6);
            for (let i = 0, k = 0; i <= rows; i++) for (let j = 0; j <= around; j++) { grid[k++] = i / rows; grid[k++] = j / around; }
            for (let i = 0, k = 0; i < rows; i++) for (let j = 0; j < around; j++) { const a = i * (around + 1) + j, b = a + around + 1; strip.set([a, b, a + 1, a + 1, b, b + 1], k); k += 6; }
            const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
            gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, grid, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, strip, gl.STATIC_DRAW);
            res.hose = { vao, count: strip.length };
            gl.bindVertexArray(null);
            const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, POINTS, 12); res.curve = setup(t, { nearest: true });
        }
        async function build() {
            const deep = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
            const linked = { light: begin(S.FULL, S.LIGHT), craft: begin(S.CRAFT_VS, S.CRAFT), glass: begin(S.CRAFT_VS, S.GLASS), hoseProgram: begin(S.HOSE_VS, S.HOSE), air: begin(S.FULL, S.AIR), calm: begin(S.FULL, S.CALM), view: begin(S.FULL, S.VIEW), mote: begin(S.MOTE_VS, S.MOTE) };
            res = { deep, empty: gl.createVertexArray(), unit: 0 };
            measure();
            const want = wantedKind();
            const [scene, mesh, ...env] = await Promise.all([load('scene.json').then(r => r.json()), load('craft.bin').then(r => r.arrayBuffer()), ...LIGHTS.map(l => picture('env-' + l + '.webp'))]);
            if (disposed || lost) { env.forEach(b => b.close()); return; }
            info = scene; res.envTex = {}; const size = [env[0].width, env[0].height];
            LIGHTS.forEach((l, i) => { res.envTex[l] = texture(env[i]); });
            res.env = target(...size, { mips: true, deep: true, repeat: true });
            buildCraft(mesh);
            await loadPlates(want);
            if (disposed || lost) return;
            for (const [name, p] of Object.entries(linked)) res[name] = finish(p);
            resizeTargets();
            ready = true; litHour = -1;
            schedule(true);
            requestAnimationFrame(() => { if (disposed || !ready) return; host.style.opacity = '1'; host.dataset.ready = 'true'; if (onReady) onReady(); });
        }

        // ---- size and part of the plate on the screen
        const level = () => QUALITY[qualityLock === null ? quality : qualityLock];
        function measure() {
            const state = readState(); width = Math.max(1, state.width); height = Math.max(1, state.height);
            const k = Math.min(Math.min(window.devicePixelRatio || 1, 2) * level().scale, MAX_SIDE / Math.max(width, height));
            const w = Math.max(2, Math.round(width * k)), h = Math.max(2, Math.round(height * k));
            if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; if (ready) resizeTargets(); }
        }
        function resizeTargets() {
            const w = canvas.width, h = canvas.height;
            [res.craftPic, res.craftMirror, res.airRaw, res.airPic].forEach(drop);
            res.craftPic = smoothTarget(w, h, level().samples); res.craftMirror = target(Math.ceil(w / 2), Math.ceil(h / 2), { deep: true, depth: true });
            res.airRaw = target(Math.ceil(w / 4), Math.ceil(h / 4)); res.airPic = target(Math.ceil(w / 4), Math.ceil(h / 4)); airAt = -1;
        }
        function crop() {                                               // a small margin stays for the movement of the camera
            const v = info.views[kind], a = width / height, m = .018, full = 1 - 2 * m;
            if (a >= v.aspect) { const h = full * v.aspect / a; return [m, clamp((kind === 'tall' ? .56 : .50) - h / 2, m, 1 - m - h), full, h]; }
            const w = full * a / v.aspect; return [clamp((kind === 'tall' ? .52 : .665) - w / 2, m, 1 - m - w), m, w, full];
        }
        const hourNow = () => { if (hourOverride !== null) return hourOverride; const d = new Date(); return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600; };
        const clockNow = now => freeze !== null ? freeze : motion ? 40 + (now - started - idle) / 1000 : 42;

        function relight(m) {
            use(res.light); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(res.empty);
            for (const [get, out] of [[l => res.plate.tex['hall-' + l], res.plate.lit], [l => res.plate.tex['mirror-' + l], res.plate.mirror], [l => res.envTex[l], res.env]]) {
                res.unit = 0;
                LIGHTS.forEach(l => bind('u' + l[0].toUpperCase() + l.slice(1), get(l)));
                set({ cSunL: m.l, cSunR: m.r, cKey: m.key, cFill: m.fill, uGamma: info.gamma }); gl.uniform1fv(res.light.u.uTop, LIGHTS.map(l => info.top[l]));
                gl.bindFramebuffer(gl.FRAMEBUFFER, out.f); gl.viewport(0, 0, out.w, out.h); gl.drawArrays(gl.TRIANGLES, 0, 3);
                gl.bindTexture(gl.TEXTURE_2D, out.t); gl.generateMipmap(gl.TEXTURE_2D);
            }
        }

        // ---- movement
        function toWorld(x, y, dist) {                                   // screen position (0..1) to a point at the given distance into the hall
            const c = crop(), v = info.views[kind], p = [c[0] + x * c[2], c[1] + y * c[3]], ty = v.tan / v.aspect;
            return [v.eye[0] + (p[0] * 2 - 1) * v.tan * dist, v.eye[1] + dist, v.eye[2] + (v.horizon - p[1]) * 2 * ty * dist];
        }
        function move(t, now) {
            const dt = freeze !== null || !before ? 0 : clamp((now - before) / 1000, 0, .05); before = now;
            const active = motion && freeze === null && pointer.seen, goal = active ? [pointer.x * 2 - 1, pointer.y * 2 - 1] : [0, 0];
            for (const [axis, v] of [['x', 'vx'], ['y', 'vy']]) { tilt[v] += ((goal[axis === 'x' ? 0 : 1] - tilt[axis]) * 7 - tilt[v] * 3.6) * dt; tilt[axis] += tilt[v] * dt; }
            eye[0] += (goal[0] * .42 - eye[0]) * Math.min(1, dt * 2.2); eye[1] += (-goal[1] * .18 - eye[1]) * Math.min(1, dt * 2.2);
            kick.v += (-kick.dip * 16 - kick.v * 3.2) * dt; kick.dip += kick.v * dt; kick.flare *= Math.exp(-dt * 1.5); kick.burst = Math.max(0, kick.burst - dt * .45);
            if (freeze !== null) { tilt.x = tilt.y = tilt.vx = tilt.vy = eye[0] = eye[1] = kick.dip = kick.v = kick.flare = kick.burst = 0; }
            const lift = [Math.sin(t * .31) * .10 + tilt.x * .16, Math.sin(t * .23 + 1) * .08, Math.sin(t * .47) * .13 + Math.sin(t * .29 + 2) * .07 - tilt.y * .12 + kick.dip];
            const spin = [Math.sin(t * .37 + .6) * .016 + tilt.y * .085 + kick.dip * .12, Math.sin(t * .29) * .020 + tilt.x * .060, Math.sin(t * .19 + 2) * .022 - tilt.x * .115];
            const model = pose(info.craft.rest, lift, spin), lengths = [];
            HOSES.forEach((hose, i) => {
                const w = wobble[i], tip = apply(model, [...hose.socket, -1.35]);
                if (w.last && dt > 0) for (let k = 0; k < 3; k++) {     // the slack follows the craft late
                    w.v[k] += (-w.p[k] * 9 - w.v[k] * 1.9) * dt - (tip[k] - w.last[k]) * 1.4; w.p[k] = clamp(w.p[k] + w.v[k] * dt, -.8, .8);
                }
                if (freeze !== null) { w.p.fill(0); w.v.fill(0); }
                w.last = tip;
                lengths.push(hoseCurve(model, hose, [w.p[0] + Math.sin(t * .6 + i * 2) * .05, w.p[1] + Math.cos(t * .5 + i) * .05, w.p[2] * .7], curves, i));
            });
            const on = active && now - pointer.at < 6000 ? 1 : 0, aim = active ? toWorld(pointer.x, pointer.y, kind === 'tall' ? 21 : 15) : lamp.p;
            aim[2] = Math.max(aim[2], .7);
            for (let k = 0; k < 3; k++) lamp.p[k] += (aim[k] - lamp.p[k]) * Math.min(1, dt * 5);
            lamp.power += (on * 2.6 - lamp.power) * Math.min(1, dt * 1.6); if (freeze !== null) lamp.power = 0;
            return { model, lengths };
        }
        // Drops fall from the vault at fixed times; the last ones and the clicks leave rings on the floor.
        function water(t) {
            const out = new Float32Array(RINGS * 4), falling = new Float32Array(12), v = info.views[kind], ty = v.tan / v.aspect; let n = 0;
            for (let i = 0; i < 3; i++) {
                const every = 5.3 + i * 2.1, k = Math.floor(t / every), s = t - k * every, x = mix(-6.5, 7.2, frac(Math.sin(k * 12.9 + i * 7.7) * 4375.85)), y = mix(-9, 9, frac(Math.sin(k * 78.2 + i * 3.1) * 2718.28)), fall = .62;
                if (s < fall) {
                    const z = 9 * (1 - (s / fall) ** 2), d = y - v.eye[1]; falling.set([(x - v.eye[0]) / d / v.tan * .5 + .5, v.horizon - (z - v.eye[2]) / d / ty * .5, (30 + s * 90) / 1, .55], i * 4);
                } else if (s < fall + 3.4) out.set([x, y, s - fall, .8 * Math.exp(-(s - fall) * 1.25)], n++ * 4);
            }
            for (const r of rings) { const age = t - r.t; if (age >= 0 && age < 3.6 && n < RINGS) out.set([r.x, r.y, age, 1.5 * Math.exp(-age * 1.1)], n++ * 4); }
            return { rings: out, falling };
        }

        // ---- one frame
        function geometry(common, state, mirrored) {
            gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            const c = info.craft, flag = mirrored ? 1 : 0;
            const shared = { ...common, uMirror: flag, uHome: [c.rest[12], c.rest[13] - .6, c.rest[14] + .1] };
            use(res.hoseProgram); bind('uData', res.plate.tex.data); bind('uEnv', res.env.t); bind('uCurve', res.curve); set(shared);
            set({ uPulse: state.pulse }); gl.bindVertexArray(res.hose.vao);
            state.lengths.forEach((l, i) => { gl.uniform1i(res.now.u.uHose, i); set({ uLength: l }); gl.drawElements(gl.TRIANGLES, res.hose.count, gl.UNSIGNED_SHORT, 0); });
            const mesh = (name, id) => { const p = res.parts[name]; if (res.now.u.uPart) gl.uniform1i(res.now.u.uPart, id); gl.bindVertexArray(p.vao); gl.drawElements(gl.TRIANGLES, p.count, gl.UNSIGNED_SHORT, p.offset); };
            const size = c.hi.map((v, i) => v - c.lo[i]);
            for (const prog of [res.craft, res.glass]) {
                use(prog); bind('uData', res.plate.tex.data); bind('uEnv', res.env.t); set(shared); set({ uLo: c.lo, uSize: size });
                gl.uniformMatrix4fv(prog.u.uModel, false, state.model); gl.uniform1fv(prog.u.uPeak, LIGHTS.map(l => c.peak[l]));
                if (prog === res.craft) {
                    mesh('shell', 0); mesh('belly', 2); mesh('light', 3); mesh('cabin', 4);
                    gl.enable(gl.CULL_FACE); gl.cullFace(mirrored ? gl.BACK : gl.FRONT); mesh('lens', 5); gl.disable(gl.CULL_FACE);
                } else {
                    gl.enable(gl.CULL_FACE); gl.cullFace(mirrored ? gl.FRONT : gl.BACK); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.SRC_ALPHA, gl.ZERO, gl.ONE); gl.depthMask(false);
                    mesh('lens', 1);
                    gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
                }
            }
            gl.disable(gl.DEPTH_TEST);
        }
        function draw(now) {
            const from = performance.now(), t = clockNow(now), hour = hourNow(), m = moodAt(hour), v = info.views[kind], c = crop(), w = canvas.width, h = canvas.height;
            if (Math.abs(hour - litHour) > .02 || litHour < 0) { relight(m); litHour = hour; airAt = -1; }
            const body = move(t, now), wet = water(t), amber = [1, .42, .10], breath = 1 + .06 * Math.sin(t * .8), glow = m.amber * breath;
            gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, res.curve); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, POINTS, 12, gl.RGBA, gl.FLOAT, curves);
            const common = {
                uCrop: c, uLens: [v.tan, v.tan / v.aspect, v.horizon, Math.log(info.far / info.near)], uEye: v.eye, uShift: eye, uNear: info.near,
                cSunL: m.l, cSunR: m.r, cKey: m.key, cFill: m.fill, cKeyLight: m.key, cAmber: amber, uGlow: glow, uTime: t % 4096, uFlare: kick.flare
            };
            const state = { ...body, pulse: HOSES.map((_, i) => frac(t * .11 + i * .29)) };
            gl.bindFramebuffer(gl.FRAMEBUFFER, res.craftMirror.f); gl.viewport(0, 0, res.craftMirror.w, res.craftMirror.h); geometry({ ...common, uScreen: [res.craftMirror.w, res.craftMirror.h] }, state, true);
            const pic = res.craftPic;
            gl.bindFramebuffer(gl.FRAMEBUFFER, pic.ms); gl.viewport(0, 0, w, h); geometry({ ...common, uScreen: [w, h] }, state, false);
            gl.bindFramebuffer(gl.READ_FRAMEBUFFER, pic.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, pic.f); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
            gl.bindTexture(gl.TEXTURE_2D, pic.t); gl.generateMipmap(gl.TEXTURE_2D);

            gl.bindVertexArray(res.empty);
            if (airAt < 0 || frames % 2 === 0 || freeze !== null) {     // the air moves slowly: every second frame is enough
                use(res.air); bind('uData', res.plate.tex.data); set(common); set({ uSteps: level().steps }); gl.uniformMatrix4fv(res.air.u.uInverse, false, inverse(body.model));
                gl.bindFramebuffer(gl.FRAMEBUFFER, res.airRaw.f); gl.viewport(0, 0, res.airPic.w, res.airPic.h); gl.drawArrays(gl.TRIANGLES, 0, 3);
                use(res.calm); bind('uAir', res.airRaw.t); gl.bindFramebuffer(gl.FRAMEBUFFER, res.airPic.f); gl.drawArrays(gl.TRIANGLES, 0, 3); airAt = t;
            }
            gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h);
            use(res.view);
            bind('uData', res.plate.tex.data); bind('uLit', res.plate.lit.t); bind('uNormal', res.plate.tex.normal); bind('uMirrorHall', res.plate.mirror.t); bind('uMirrorCraft', res.craftMirror.t); bind('uCraft', pic.t); bind('uAir', res.airPic.t);
            const lampColor = [1, .62, .30];
            set(common); set({ cPulse: [1.5 * glow, .46 * glow, .07 * glow], uBurst: kick.burst, uExposure: m.exposure, uCanvas: [w, h], uLamp: [...lamp.p, lamp.power], uLampColor: lampColor });
            gl.uniform4fv(res.view.u.uRing, wet.rings); gl.uniform4fv(res.view.u.uDrop, wet.falling);
            gl.drawArrays(gl.TRIANGLES, 0, 3);

            use(res.mote); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); set(common);
            set({ uPixel: w / c[2] / 2, uLamp: [...lamp.p, lamp.power], uLampColor: lampColor, uMote: [0, 1, 2].map(i => .25 * m.key[i] + .5 * (m.l[i] + m.r[i]) + .2 * m.fill[i] + .04 * amber[i] * glow) });
            gl.drawArrays(gl.POINTS, motion ? 0 : 1, motion ? 90 : 89); gl.disable(gl.BLEND);
            frames++; cost = cost * .9 + (performance.now() - from) * .1;
        }

        // ---- pace: the natural rhythm of the display is measured first, then gaps against the own budget show a busy GPU
        function adjust(delta, budget) {
            if (qualityLock !== null || document.hidden || delta > 900) return;
            if (paces.length < 40) { paces.push(delta); if (paces.length === 40) { pace = paces.slice().sort((a, b) => a - b)[8]; } return; }
            const fair = Math.max(budget, pace * .9);
            if (delta > fair * 1.55) { slow++; quick = 0; } else { slow = Math.max(0, slow - .5); quick++; }
            if (slow > 20 && quality < QUALITY.length - 1) { quality++; slow = 0; measure(); }
            else if (quick > 2400 && quality > 0) { quality--; quick = 0; slow = -60; measure(); }
        }
        function tick(now) {
            raf = 0;
            if (disposed || paused || !ready || lost) return;
            const state = readState(), covered = state.coverage > .985, playing = now - pointer.at < 1600 || kick.flare > .05, budget = covered ? 1000 : 1000 / (state.busy ? 30 : playing ? level().live : level().fps);
            if (now - last >= budget - 4) {
                if (last && !covered) adjust(now - last, budget);
                last = now;
                try { draw(now); } catch (error) { noteError('dock frame', error); ready = false; return; }
            }
            schedule();
        }
        function schedule(force) {
            if (disposed || paused || !ready || lost) return;
            if (!motion || freeze !== null) {                            // still picture: draw on demand and once a minute
                if (force && !raf) raf = requestAnimationFrame(now => { raf = 0; if (!disposed && ready && !lost) draw(now); });
                if (!timer && hourOverride === null) timer = window.setTimeout(() => { timer = 0; schedule(true); }, 60000);
                return;
            }
            if (!raf) raf = requestAnimationFrame(tick);
        }
        function halt() { if (raf) cancelAnimationFrame(raf); raf = 0; if (timer) clearTimeout(timer); timer = 0; }
        function resize() {
            measure();
            if (ready && !lost && wantedKind() !== kind) loadPlates(wantedKind()).then(() => schedule(true)).catch(error => { loading = ''; noteError('dock pictures', error); });
            schedule(true);
        }
        let hiddenAt = 0;
        function pause() { if (paused) return; paused = true; hiddenAt = performance.now(); halt(); }
        function resume() { if (!paused) return; paused = false; idle += performance.now() - hiddenAt; last = before = 0; schedule(true); }

        // A click: what lies under it answers. Returns 'craft', 'floor' or 'wall'.
        function poke(x, y) {
            if (!ready || lost) return null;
            const t = clockNow(performance.now()), v = info.views[kind], at = toWorld(x, y, 1), dir = add(at, v.eye, -1), home = info.craft.rest.slice(12, 15);
            const d = home[1] - v.eye[1], hit = add(v.eye, dir, d), dx = (hit[0] - home[0]) / 5.2, dz = (hit[2] - home[2]) / 1.7;
            if (dx * dx + dz * dz < 1) { kick.v -= 1.5; kick.flare = 1; kick.burst = 1; return 'craft'; }
            if (dir[2] < -.02) {
                const k = -v.eye[2] / dir[2], p = add(v.eye, dir, k);
                if (Math.abs(p[0]) < 8.2 && p[1] < 40) { rings.push({ x: p[0], y: p[1], t }); if (rings.length > 4) rings.shift(); return 'floor'; }
            }
            kick.burst = 1;
            return 'wall';
        }

        canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); lost = true; ready = false; halt(); host.style.opacity = '0'; });
        canvas.addEventListener('webglcontextrestored', () => { lost = false; build().catch(error => noteError('dock restore', error)); });
        build().catch(error => { noteError('dock scene', error); host.remove(); });

        return {
            pause, resume, resize, poke,
            look(x, y) { pointer.x = clamp(x, 0, 1); pointer.y = clamp(y, 0, 1); pointer.at = performance.now(); pointer.seen = true; },
            setHour(h) { hourOverride = h === null ? null : ((h % 24) + 24) % 24; litHour = -1; schedule(true); },
            setFreeze(t) { freeze = t; if (t === null) last = before = 0; schedule(true); },
            setQuality(value) { qualityLock = value === null ? null : clamp(Math.round(value), 0, QUALITY.length - 1); measure(); schedule(true); },
            capture(type, q) { if (!ready || lost) return null; draw(performance.now()); return canvas.toDataURL(type || 'image/png', q); },
            finish() { gl.finish(); const px = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); },
            inspect() {
                const hour = hourNow();
                return {
                    backend: 'webgl2', gpu, ready, lost, frames, view: kind, hour: Math.round(hour * 100) / 100, amber: Math.round(moodAt(hour).amber * 100) / 100, quality: qualityLock === null ? quality : qualityLock, pace: Math.round(pace * 10) / 10,
                    frozen: freeze !== null, canvas: [canvas.width, canvas.height], costMs: Math.round(cost * 10) / 10, tilt: [tilt.x, tilt.y].map(n => Math.round(n * 1000) / 1000), lamp: Math.round(lamp.power * 100) / 100, flare: Math.round(kick.flare * 100) / 100, running: !!raf
                };
            },
            dispose() { disposed = true; halt(); host.remove(); release(); }
        };
    }

    window.AuraGigerDock = { create, moodAt, pose, hoseCurve, hoses: HOSES, points: POINTS };
})();
