(function () {
    'use strict';

    // Live harbour behind the desktop shell (z-index -1): one WebGL2 canvas over the poster of the wallpaper.
    // The city comes as rendered light pictures (ui/img/themes/voxel-world), see voxel-harbour-shaders.js.
    // Everything that moves is a function of `clock`, so a frozen frame is reproducible.

    const S = window.AuraVoxelHarbourShaders;
    const BASE = '/img/themes/voxel-world/';
    const ASPECT = 16 / 9;
    const EYE = [-12, -620, 150], FWD = [0, .998407, -.056432], LENS = [.363970, .204733];
    const LIGHTS = ['sky', 'sunA', 'sunB', 'sunC', 'lamp'];
    const QUALITY = [{ scale: 1, fps: 40 }, { scale: .78, fps: 30 }, { scale: .58, fps: 24 }];
    const MAX_LIFE = 180;
    const SOFTWARE_GPU = /swiftshader|llvmpipe|lavapipe|softpipe|software|basic render/i;

    // Light of the day in linear colour: sky fill, three sun positions (A left and moon, B high, C right), zenith, horizon,
    // glow around the low sun, glitter, exposure, lamps, stars, mist, rays.
    const NIGHT = { sky: [.034, .058, .125], a: [.10, .15, .27], b: [0, 0, 0], c: [0, 0, 0], zenith: [.010, .022, .065], horizon: [.052, .088, .175], glow: [0, 0, 0], glint: [.30, .42, .62], exposure: 1.38, dusk: 1, stars: 1, mist: .34, rays: 0 };
    const KEYS = [
        [0, NIGHT], [4.8, NIGHT],
        [6.4, { sky: [.42, .43, .60], a: [1.75, .92, .66], b: [0, 0, 0], c: [0, 0, 0], zenith: [.30, .40, .70], horizon: [1.04, .72, .60], glow: [.10, .05, .04], glint: [1.5, .85, .60], exposure: 1, dusk: .42, stars: .10, mist: .95, rays: 0 }],
        [8.6, { sky: [.48, .60, .80], a: [1.95, 1.60, 1.20], b: [.45, .40, .32], c: [0, 0, 0], zenith: [.18, .41, .78], horizon: [.80, .86, .93], glow: [0, 0, 0], glint: [1.8, 1.6, 1.3], exposure: .92, dusk: 0, stars: 0, mist: .55, rays: 0 }],
        [12.5, { sky: [.50, .64, .85], a: [.15, .13, .10], b: [2.35, 2.12, 1.75], c: [.1, .09, .07], zenith: [.13, .38, .78], horizon: [.70, .85, .95], glow: [0, 0, 0], glint: [2, 1.9, 1.6], exposure: .88, dusk: 0, stars: 0, mist: .25, rays: 0 }],
        [15.8, { sky: [.48, .58, .76], a: [0, 0, 0], b: [1.15, 1.02, .80], c: [1.75, 1.30, .84], zenith: [.17, .39, .74], horizon: [.92, .87, .82], glow: [.22, .14, .06], glint: [2.4, 1.9, 1.2], exposure: .90, dusk: 0, stars: 0, mist: .25, rays: .25 }],
        [18, { sky: [.44, .45, .60], a: [0, 0, 0], b: [.10, .06, .03], c: [3.25, 1.78, .82], zenith: [.24, .38, .70], horizon: [1.18, .76, .46], glow: [1.35, .66, .24], glint: [7.5, 4.0, 1.45], exposure: .93, dusk: .30, stars: 0, mist: .45, rays: 1 }],
        [19.6, { sky: [.24, .24, .42], a: [0, 0, 0], b: [0, 0, 0], c: [.85, .32, .20], zenith: [.075, .11, .33], horizon: [.72, .34, .32], glow: [.80, .26, .14], glint: [2.0, .8, .5], exposure: 1.12, dusk: .92, stars: .22, mist: .5, rays: .2 }],
        [21.2, NIGHT], [24, NIGHT]
    ];

    // x and y on the sea; every trip starts and ends out of sight. A ship sails back mirrored.
    const LANES = [
        { sheet: 'ship', from: [-520, 590], to: [70, 455], seconds: 210, rest: 20, phase: .36, half: 75.2, mid: 42, water: .779 },
        { sheet: 'sloop', from: [-330, 44], to: [330, 26], seconds: 190, rest: 26, phase: .10, half: 43, mid: 28, water: .826 },
        { sheet: 'sloop', from: [160, 1010], to: [-720, 1180], seconds: 260, rest: 5, phase: .55, half: 43, mid: 28, water: .826 },
        { sheet: 'sloop', from: [-430, 330], to: [20, 372], seconds: 230, rest: 30, phase: .84, half: 43, mid: 28, water: .826 }
    ];
    const CHIMNEYS = [[.470, .492], [.588, .452], [.372, .600], [.652, .560], [.930, .455]];

    const mix = (a, b, k) => a + (b - a) * k;
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const scaled = (c, k) => c.map(v => v * k);
    const frac = v => v - Math.floor(v);
    const seeded = n => frac(Math.sin(n * 127.1 + 311.7) * 43758.5453);

    function moodAt(hour) {
        let i = 1;
        while (i < KEYS.length - 1 && KEYS[i][0] < hour) i++;
        const [h0, a] = KEYS[i - 1], [h1, b] = KEYS[i];
        let k = clamp((hour - h0) / Math.max(h1 - h0, .001), 0, 1);
        k = k * k * (3 - 2 * k);
        const out = {};
        for (const key of Object.keys(a)) out[key] = Array.isArray(a[key]) ? a[key].map((v, j) => mix(v, b[key][j], k)) : mix(a[key], b[key], k);
        out.air = out.horizon.map((v, j) => v * .75 + out.zenith[j] * .40);
        out.lamp = [1.55, 1.42, 1.25].map(v => v * (.25 + .75 * out.dusk));
        return out;
    }

    function project(x, y, z) {
        const q = [x - EYE[0], y - EYE[1], z - EYE[2]];
        const depth = q[1] * FWD[1] + q[2] * FWD[2], up = q[1] * -FWD[2] + q[2] * FWD[1];
        return [q[0] / depth / LENS[0] * .5 + .5, .5 - up / depth / LENS[1] * .5, depth];
    }

    function create({ motion, noteError, readState, onReady }) {
        const host = document.createElement('div');
        host.className = 'vd-fx-voxel-scene';
        host.setAttribute('aria-hidden', 'true');
        host.style.cssText = 'position:fixed;inset:0;z-index:-1;pointer-events:none;overflow:hidden;opacity:0;transition:opacity 900ms ease;';
        const canvas = document.createElement('canvas');
        canvas.style.cssText = 'width:100%;height:100%;display:block;';
        host.appendChild(canvas);
        const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'default', preserveDrawingBuffer: false });
        if (!gl) throw new Error('WebGL2 is not available');
        // Software WebGL cannot carry the harbour: the poster stays. The hook lets a test or a developer draw it anyway.
        const names = gl.getExtension('WEBGL_debug_renderer_info'), gpu = String(gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
        if (SOFTWARE_GPU.test(gpu) && window.__auraVoxelSoftwareGL !== true) {
            const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
            return null;
        }
        document.body.insertBefore(host, document.body.firstChild);

        let disposed = false, paused = false, ready = false, lost = false, raf = 0, timer = 0;
        let last = 0, started = performance.now(), idle = 0, frames = 0, cost = 0;
        let hourOverride = null, freeze = null, quality = 0, qualityLock = null, slow = 0, quick = 0;
        let width = 1, height = 1, tier = '', litHour = -1, info = null, res = null;
        let pointerX = 0, pointerY = 0, eyeX = 0, eyeY = 0;
        const life = new Float32Array(MAX_LIFE * 11);

        function shader(type, source) {
            const s = gl.createShader(type);
            gl.shaderSource(s, source); gl.compileShader(s);
            return s;
        }
        function program(vs, fs) {
            const p = gl.createProgram(), a = shader(gl.VERTEX_SHADER, vs), b = shader(gl.FRAGMENT_SHADER, fs);
            gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p);
            if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
                throw new Error('shader: ' + String(gl.getShaderInfoLog(a) || gl.getShaderInfoLog(b) || gl.getProgramInfoLog(p)).slice(0, 300));
            }
            gl.deleteShader(a); gl.deleteShader(b);
            const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
            for (let i = 0; i < n; i++) {
                const name = gl.getActiveUniform(p, i).name.replace(/\[0\]$/, '');
                u[name] = gl.getUniformLocation(p, name);
            }
            return { p, u };
        }

        async function picture(name) {
            const response = await fetch(BASE + name + '?v=' + encodeURIComponent(window.BUILD_VERSION || 'dev'), { credentials: 'same-origin' });
            if (!response.ok) throw new Error(name + ' ' + response.status);
            return createImageBitmap(await response.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
        }
        function texture(bitmap, { mips = false, nearest = false, repeat = false } = {}) {
            const t = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, t);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, nearest ? gl.NEAREST : gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, nearest ? gl.NEAREST : mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
            if (mips) gl.generateMipmap(gl.TEXTURE_2D);
            if (bitmap.close) bitmap.close();
            return t;
        }
        function target(w, h, deep) {
            const t = gl.createTexture(), f = gl.createFramebuffer();
            gl.bindTexture(gl.TEXTURE_2D, t);
            if (deep) gl.texStorage2D(gl.TEXTURE_2D, 7, gl.RGBA16F, w, h); else gl.texStorage2D(gl.TEXTURE_2D, 7, gl.RGBA8, w, h);
            for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.bindFramebuffer(gl.FRAMEBUFFER, f);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
            return { t, f, w, h };
        }
        function bind(prog, name, unit, tex) {
            if (!prog.u[name]) return;
            gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(prog.u[name], unit);
        }

        function wantedTier() {
            const memory = Number(navigator.deviceMemory || 8);
            return width * ASPECT > 0 && Math.max(width, height * ASPECT) * Math.min(window.devicePixelRatio || 1, 2) > 2150 && memory >= 4 ? '' : '-m';
        }

        async function loadPlates(want) {
            const names = [...LIGHTS, 'data'];
            const bitmaps = await Promise.all(names.map(n => picture('city' + want + '-' + n + '.webp')));
            if (disposed || lost) { bitmaps.forEach(b => b.close()); return; }
            const w = bitmaps[0].width, h = bitmaps[0].height, old = res.city;
            const city = { tex: {} };
            names.forEach((n, i) => { city.tex[n] = texture(bitmaps[i], n === 'data' ? { nearest: true } : { mips: n === 'lamp' }); });
            city.lit = target(w, h, res.deep);
            gl.bindTexture(gl.TEXTURE_2D, city.lit.t);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
            res.city = city; tier = want; litHour = -1;
            if (old) { Object.values(old.tex).forEach(t => gl.deleteTexture(t)); gl.deleteTexture(old.lit.t); gl.deleteFramebuffer(old.lit.f); }
        }

        async function build() {
            const deep = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
            res = {
                deep, light: program(S.FULL, S.LIGHT), view: program(S.FULL, S.VIEW), sprite: program(S.SPRITE_VS, S.SPRITE), life: program(S.LIFE_VS, S.LIFE),
                empty: gl.createVertexArray(), vao: gl.createVertexArray(), buffer: gl.createBuffer(), city: null
            };
            gl.bindVertexArray(res.vao); gl.bindBuffer(gl.ARRAY_BUFFER, res.buffer); gl.bufferData(gl.ARRAY_BUFFER, life.byteLength, gl.DYNAMIC_DRAW);
            [[0, 4, 0], [1, 4, 16], [2, 3, 32]].forEach(([slot, size, offset]) => {
                gl.enableVertexAttribArray(slot); gl.vertexAttribPointer(slot, size, gl.FLOAT, false, 44, offset); gl.vertexAttribDivisor(slot, 1);
            });
            gl.bindVertexArray(null);
            if (!info) info = await (await fetch(BASE + 'scene.json?v=' + encodeURIComponent(window.BUILD_VERSION || 'dev'), { credentials: 'same-origin' })).json();
            const names = [...LIGHTS.map(n => 'mirror-' + n), 'mirror-data', 'city-mask', 'clouds', 'shore', 'ship', 'sloop', 'fore'];
            const rest = Promise.all(names.map(n => picture(n + '.webp')));
            measure();
            await loadPlates(wantedTier());
            const bitmaps = await rest;
            if (disposed || lost) { bitmaps.forEach(b => b.close()); return; }
            const t = {}, w = bitmaps[0].width, h = bitmaps[0].height;
            names.forEach((n, i) => { t[n] = texture(bitmaps[i], { mips: n === 'mirror-lamp', nearest: n === 'mirror-data', repeat: n === 'clouds' }); });
            res.t = t; res.mirror = target(w, h, deep);
            ready = true; litHour = -1;
            host.style.opacity = '1'; host.dataset.ready = 'true';
            if (onReady) onReady();
            schedule(true);
        }

        function measure() {
            const state = readState();
            width = Math.max(1, state.width); height = Math.max(1, state.height);
            const level = QUALITY[qualityLock === null ? quality : qualityLock], ratio = Math.min(window.devicePixelRatio || 1, 2) * level.scale;
            const k = Math.min(ratio, 2880 / Math.max(width, height * ASPECT));
            const w = Math.max(2, Math.round(width * k)), h = Math.max(2, Math.round(height * k));
            if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        }
        // Part of the 16:9 plate that the screen shows; narrow screens keep the city, wide screens keep skyline and sea.
        function crop() {
            const a = width / height;
            if (a >= ASPECT) { const h = ASPECT / a; return [0, (1 - h) * .52, 1, h]; }
            const w = a / ASPECT; return [clamp(.545 - w / 2, 0, 1 - w), 0, w, 1];
        }
        const hourNow = () => { if (hourOverride !== null) return hourOverride; const d = new Date(); return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600; };
        const clockNow = now => freeze !== null ? freeze : motion ? 40 + (now - started - idle) / 1000 : 42;

        function relight(m) {
            const u = res.light.u, d = res.t;
            gl.useProgram(res.light.p); gl.disable(gl.BLEND); gl.bindVertexArray(res.empty);
            gl.uniform3fv(u.cSky, m.sky); gl.uniform3fv(u.cA, m.a); gl.uniform3fv(u.cB, m.b); gl.uniform3fv(u.cC, m.c); gl.uniform3fv(u.cAir, m.air); gl.uniform1f(u.uFar, 1);
            for (const [key, set, out] of [['city', n => res.city.tex[n], res.city.lit], ['mirror', n => d['mirror-' + n], res.mirror]]) {
                const s = info[key].scale;
                gl.uniform4f(u.uScale, s.sky, s.sunA, s.sunB, s.sunC);
                ['Sky', 'SunA', 'SunB', 'SunC', 'Data'].forEach((n, i) => bind(res.light, 'u' + n, i, set(n[0].toLowerCase() + n.slice(1))));
                gl.bindFramebuffer(gl.FRAMEBUFFER, out.f); gl.viewport(0, 0, out.w, out.h); gl.drawArrays(gl.TRIANGLES, 0, 3);
            }
            gl.bindTexture(gl.TEXTURE_2D, res.city.lit.t); gl.generateMipmap(gl.TEXTURE_2D);
        }

        function boats(t) {
            return LANES.map((lane, i) => {
                const leg = lane.seconds + lane.rest, k = t / leg + lane.phase * 2, back = Math.floor(k) % 2 === 1;
                const s = clamp(frac(k) * leg / lane.seconds, 0, 1), at = back ? 1 - s : s;
                const x = mix(lane.from[0], lane.to[0], at), y = mix(lane.from[1], lane.to[1], at) + Math.sin(at * 9 + i) * 6;
                const dir = Math.sign(lane.to[0] - lane.from[0]) * (back ? -1 : 1);
                return { lane, x, y, dir, seen: s > 0 && s < 1, roll: Math.sin(t * .9 + i * 2) * .016 + Math.sin(t * .53 + i) * .010, lift: Math.sin(t * .75 + i * 1.3) * .8 };
            }).sort((a, b) => b.y - a.y);
        }

        function drawSprite(m, sheet, tex, opt) {
            const u = res.sprite.u, s = info[sheet].scale, swap = !!opt.swap;
            const shine = [m.sky, swap ? m.c : m.a, m.b, swap ? m.a : m.c, scaled(m.lamp, m.dusk)];
            bind(res.sprite, 'uSheet', 0, tex);
            gl.uniform1fv(u.uScale, LIGHTS.map(n => s[n])); gl.uniform3fv(u.uLight, shine.flat());
            gl.uniform4fv(u.uBox, opt.box); gl.uniform2f(u.uTurn, Math.cos(opt.roll || 0), Math.sin(opt.roll || 0));
            gl.uniform1f(u.uPivot, opt.pivot || 0); gl.uniform1f(u.uFlip, opt.flip ? 1 : 0); gl.uniform1f(u.uSwap, swap ? 1 : 0);
            gl.uniform1f(u.uZ, opt.z); gl.uniform1f(u.uWater, opt.water || 0); gl.uniform1f(u.uFade, opt.fade === undefined ? 1 : opt.fade); gl.uniform1f(u.uDepth, opt.depth ? 1 : 0);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }

        function fillLife(t, m) {
            let n = 0;
            const put = (x, y, size, turn, kind, alpha, seed, z, c) => { if (n < MAX_LIFE && alpha > .01) { life.set([x, y, size, turn, kind, alpha, seed, z, c[0], c[1], c[2]], n * 11); n++; } };
            const shine = m.sky.map((v, i) => v * .95 + (m.a[i] + m.b[i] + m.c[i]) * .34);
            for (let i = 0; i < 28; i++) {                                    // lanterns on the water, carried by a slow current
                const s = seeded(i + 40), s2 = seeded(i + 90), on = clamp(m.dusk * 1.9 - .75 - s * .2, 0, 1);
                if (on <= 0) continue;
                const front = i % 3 === 0, y = front ? 6 + s2 * 70 : 130 + s2 * s2 * 760, span = (y + 620) * .40;
                const x = -span + frac(s + t * .0011 * (.6 + s2)) * (front ? span * 2 : Math.max(span - 90, 60)), p = project(x, y, 3.2 + Math.sin(t * 1.1 + i * 2.1) * .5);
                const r = project(x, y, -8);
                put(r[0], r[1], 13 / r[2] / LENS[1], 0, 4, on * .9, s, r[2], [1.1, .38, .10]);
                put(p[0], p[1], 15 / p[2] / LENS[1], 0, 3, on * (.86 + .14 * Math.sin(t * 3 + i * 7)), s, p[2], [1.35, .50, .13]);
            }
            for (let i = 0; i < CHIMNEYS.length; i++) for (let k = 0; k < 6; k++) {
                const age = frac(t * .052 + k / 6 + seeded(i) * .7), [x, y] = CHIMNEYS[i];
                put(x - age * age * .030 + Math.sin(t * .4 + k) * .0012, y - age * .072, .004 + age * .011, age * .7, 2, Math.sin(age * Math.PI) * .30, seeded(k + i * 9), 0, scaled(shine, .82));
            }
            for (let i = 0; i < 9; i++) {
                const s = seeded(i + 7), a = t * (.030 + s * .024) * (i % 2 ? 1 : -1) + s * 6.28, r = .10 + s * .16;
                const day = clamp(1.3 - m.dusk * 1.5, 0, 1);
                put(.40 + s * .22 + Math.cos(a) * r * 1.35, .20 + Math.sin(a) * r * .34 + s * .10, .0085 + .006 * (.5 + .5 * Math.sin(a)), Math.cos(a) * -.16 * (i % 2 ? 1 : -1), 1, day, s, 900, scaled(shine, 1.05));
            }
            for (let i = 0; i < 74; i++) {
                const s = seeded(i + 200), s2 = seeded(i + 300), near = i % 6 === 0, life01 = frac(t * (.018 + s * .014) * (near ? 1.7 : 1) + s2), sway = Math.sin(t * (1.1 + s) + i) * .010;
                const x = 1.06 - life01 * 1.24 + s * .16 - .08 + sway, y = .08 + s2 * .56 + life01 * (.20 + s * .30) + Math.sin(t * .8 + i * 1.7) * .012;
                put(x, y, near ? .0058 + s * .004 : .0020 + s * .0022, t * (1.2 + s * 2) + i, 0, Math.sin(clamp(life01, 0, 1) * Math.PI) * (near ? .85 : .95), s, 0, [shine[0] * 1.02, shine[1] * (.44 + s2 * .16), shine[2] * (.60 + s2 * .14)]);
            }
            return n;
        }

        function draw(now) {
            const begin = performance.now(), t = clockNow(now), hour = hourNow(), m = moodAt(hour), u = res.view.u, c = crop();
            if (Math.abs(hour - litHour) > .012 || litHour < 0) { relight(m); litHour = hour; }
            eyeX += (pointerX - eyeX) * .06; eyeY += (pointerY - eyeY) * .06;
            const fleet = boats(t), plateW = canvas.width / c[2], plateH = canvas.height / c[3];
            gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height);
            gl.useProgram(res.view.p); gl.disable(gl.BLEND); gl.bindVertexArray(res.empty);
            bind(res.view, 'uLit', 0, res.city.lit.t); bind(res.view, 'uData', 1, res.city.tex.data); bind(res.view, 'uMask', 2, res.t['city-mask']); bind(res.view, 'uLamp', 3, res.city.tex.lamp);
            bind(res.view, 'uMirror', 4, res.mirror.t); bind(res.view, 'uMirrorLamp', 5, res.t['mirror-lamp']); bind(res.view, 'uClouds', 6, res.t.clouds); bind(res.view, 'uShore', 7, res.t.shore);
            const cs = info.clouds.scale, so = info.shore;
            gl.uniform4fv(u.uCrop, c); gl.uniform4f(u.uPlate, canvas.width, canvas.height, plateW, plateH); gl.uniform4f(u.uCloudScale, cs.sky, cs.sunA, cs.sunB, cs.sunC);
            gl.uniform4f(u.uShoreBox, so.origin[0], so.origin[1], so.size[0], so.size[1]); gl.uniform4f(u.uBeam, 255, 196, 175, t * .38);
            gl.uniform3fv(u.cSky, m.sky); gl.uniform3fv(u.cA, m.a); gl.uniform3fv(u.cB, m.b); gl.uniform3fv(u.cC, m.c); gl.uniform3fv(u.cLamp, m.lamp); gl.uniform3fv(u.cAir, m.air);
            gl.uniform3fv(u.uZenith, m.zenith); gl.uniform3fv(u.uHorizon, m.horizon); gl.uniform3fv(u.cGlow, m.glow); gl.uniform3fv(u.cGlint, m.glint);
            const g = m.stars > .5 ? [-.34, .905, .25] : hour < 12 ? [-.20, .92, .33] : [.30, .905, .30]; gl.uniform3fv(u.uGlint, g);
            gl.uniform1f(u.uTime, t % 4096); gl.uniform1f(u.uExposure, m.exposure); gl.uniform1f(u.uDusk, m.dusk); gl.uniform1f(u.uStars, m.stars); gl.uniform1f(u.uMist, m.mist); gl.uniform1f(u.uRays, m.rays);
            gl.uniform1f(u.uLampScale, info.city.scale.lamp); gl.uniform1f(u.uMirrorLampScale, info.mirror.scale.lamp);
            gl.uniform4fv(u.uWake, new Float32Array(fleet.flatMap(b => [b.x, b.y, b.dir, b.seen ? 1 : 0])));
            gl.drawArrays(gl.TRIANGLES, 0, 3);

            gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            const sp = res.sprite.u;
            gl.useProgram(res.sprite.p); bind(res.sprite, 'uData', 1, res.city.tex.data);
            gl.uniform4fv(sp.uCrop, c); gl.uniform3fv(sp.cAir, m.air); gl.uniform1f(sp.uTime, t % 4096); gl.uniform1f(sp.uExposure, m.exposure);
            for (const b of fleet) {
                if (!b.seen) continue;
                const L = b.lane, foot = project(b.x, b.y, 0), hw = L.half / foot[2] / LENS[0] * .5, hh = L.half / foot[2] / LENS[1] * .5;
                const common = { swap: b.dir < 0, z: foot[2], water: L.water, depth: true, pivot: L.water * 2 - 1 };
                drawSprite(m, L.sheet, res.t[L.sheet], { ...common, box: [foot[0], foot[1] - (1 - L.water) * 2 * hh + hh, hw, hh], flip: true, pivot: 0 });
                drawSprite(m, L.sheet, res.t[L.sheet], { ...common, box: [foot[0], foot[1] - (L.water * 2 - 1) * hh + b.lift * .0009, hw, hh], roll: b.roll });
            }
            const count = fillLife(t, m);
            gl.useProgram(res.life.p); gl.bindVertexArray(res.vao); gl.bindBuffer(gl.ARRAY_BUFFER, res.buffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, life.subarray(0, count * 11));
            bind(res.life, 'uData', 1, res.city.tex.data);
            gl.uniform4fv(res.life.u.uCrop, c); gl.uniform1f(res.life.u.uTime, t % 4096); gl.uniform1f(res.life.u.uExposure, m.exposure);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);

            const f = info.fore, box = f.crop, fw = (box[2] - box[0]) / 1920, fh = (box[3] - box[1]) / 1080, k = .80;
            const px = c[0] + fw * k / 2 - .030 - eyeX * .006, py = c[1] + c[3] - fh * k / 2 + .060 - eyeY * .004;
            gl.useProgram(res.sprite.p); gl.bindVertexArray(res.empty);
            if (c[2] > .55) drawSprite(m, 'fore', res.t.fore, { box: [px, py, fw * k / 2, fh * k / 2], z: 1 });
            frames++; cost = cost * .9 + (performance.now() - begin) * .1;
        }

        function adjust(delta) {                                         // long gaps between frames, not slow JavaScript, show a busy GPU
            if (qualityLock !== null || document.hidden) return;
            const budget = 1000 / QUALITY[quality].fps;
            if (delta > budget * 1.7 && delta < 900) { slow++; quick = 0; } else { slow = Math.max(0, slow - .5); quick++; }
            if (slow > 24 && quality < QUALITY.length - 1) { quality++; slow = 0; measure(); }
            else if (quick > 2400 && quality > 0) { quality--; quick = 0; slow = -60; measure(); }
        }

        function tick(now) {
            raf = 0;
            if (disposed || paused || !ready || lost) return;
            const covered = readState().coverage > .985, gap = covered ? 1000 : 1000 / QUALITY[qualityLock === null ? quality : qualityLock].fps;
            if (now - last >= gap - 3) {
                if (last && !covered) adjust(now - last);
                last = now;
                try { draw(now); } catch (error) { noteError('harbour frame', error); ready = false; return; }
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
            if (ready && !lost && wantedTier() === '' && tier === '-m') loadPlates('').then(() => schedule(true)).catch(error => noteError('harbour pictures', error));
            schedule(true);
        }
        let hiddenAt = 0;
        function pause() { if (paused) return; paused = true; hiddenAt = performance.now(); halt(); }
        function resume() { if (!paused) return; paused = false; idle += performance.now() - hiddenAt; last = 0; schedule(true); }

        canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); lost = true; ready = false; halt(); host.style.opacity = '0'; });
        canvas.addEventListener('webglcontextrestored', () => { lost = false; build().catch(error => noteError('harbour restore', error)); });
        build().catch(error => { noteError('harbour scene', error); host.remove(); });

        return {
            pause, resume, resize,
            look(x, y) { pointerX = clamp(x * 2 - 1, -1, 1); pointerY = clamp(y * 2 - 1, -1, 1); },
            setHour(h) { hourOverride = h === null ? null : ((h % 24) + 24) % 24; litHour = -1; schedule(true); },
            setFreeze(t) { freeze = t; if (t === null) last = 0; schedule(true); },
            setQuality(level) { qualityLock = level === null ? null : clamp(Math.round(level), 0, QUALITY.length - 1); measure(); schedule(true); },
            inspect() {
                const hour = hourNow(), m = moodAt(hour);
                return {
                    backend: 'webgl2', ready, lost, frames, tier: tier || 'full', hour: Math.round(hour * 100) / 100, dusk: Math.round(m.dusk * 100) / 100, stars: Math.round(m.stars * 100) / 100,
                    quality: qualityLock === null ? quality : qualityLock, frozen: freeze !== null, canvas: [canvas.width, canvas.height], costMs: Math.round(cost * 10) / 10,
                    boats: boats(clockNow(performance.now())).filter(b => b.seen).length, running: !!raf
                };
            },
            dispose() {
                disposed = true; halt(); host.remove();
                const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
            }
        };
    }

    window.AuraVoxelHarbour = { create, moodAt, project, lanes: LANES };
})();
