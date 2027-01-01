(function () {
    'use strict';

    // Live space scene behind the desktop shell (z-index -1): one WebGL2 canvas over the poster of the wallpaper.
    // Planet and rings move slowly, so they are painted in thin strips into a backdrop and two finished backdrops are
    // cross-faded; a display frame only copies that picture and adds the few things that move fast (ring grains, ice, station,
    // ship, lights). That keeps the cost of a frame small and even. Everything is a function of the clock.
    // The scene never touches styles or layout of the page.

    const S = window.AuraOrbitShaders, Stage = window.AuraOrbitStage, Models = window.AuraOrbitModels;
    const BASE = '/img/themes/orbit/';
    const QUALITY = [{ scale: 1, fps: 60, ms: 260, grains: 14000 }, { scale: .8, fps: 60, ms: 320, grains: 10000 }, { scale: .66, fps: 30, ms: 420, grains: 6500 }, { scale: .5, fps: 30, ms: 600, grains: 3500 }];
    const MAX_DPR = 2, MAX_SIDE = 3840, RESIZE_SETTLE_MS = 180, STILL_T = 87, SPIN = .052, LAT = [-.99, 1.27], MAX_SPRITES = 96;
    const TURN = [1 / 5400, 1 / 46];                                    // turns of the half-globe map and flow cycles per second
    const SOFTWARE_GPU = /swiftshader|llvmpipe|lavapipe|softpipe|software|basic render/i;
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

    function create({ motion, noteError, readState, onReady, onQuality }) {
        const host = document.createElement('div');
        host.className = 'vd-fx-orbit-scene';
        host.setAttribute('aria-hidden', 'true');
        host.style.cssText = 'position:fixed;inset:0;z-index:-1;pointer-events:none;overflow:hidden;contain:strict;opacity:0;transition:opacity 700ms ease;';
        const canvas = document.createElement('canvas');
        canvas.style.cssText = 'width:100%;height:100%;display:block;';
        host.appendChild(canvas);
        const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
        if (!gl) throw new Error('WebGL2 is not available');
        const names = gl.getExtension('WEBGL_debug_renderer_info'), gpu = String(gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
        const drop = () => { const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); };
        // Software WebGL would load the processor for a background: the poster stays. A test can ask for the scene anyway.
        if (SOFTWARE_GPU.test(gpu) && window.__auraOrbitSoftwareGL !== true) { drop(); return null; }
        document.body.insertBefore(host, document.body.firstChild);

        let disposed = false, paused = false, ready = false, lost = false, raf = 0, settle = 0, res = null, models = null, files = null;
        let started = 0, idle = 0, hiddenAt = 0, last = 0, frames = 0, cost = 0, freeze = null, quality = 0, qualityLock = null, covered = false;
        let v = null, W = 1, H = 1, ratio = 1, back = null, wave = null, calls = [], flashes = [], alert = -99;
        let slow = 0, quick = 0, rest = 16.7, gaps = [], spent = 0, sprites = 0;
        const light = new Float32Array(MAX_SPRITES * 10), twinkles = [];

        function program(vs, fs) {
            const compile = (type, source) => { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); return s; };
            const p = gl.createProgram(), a = compile(gl.VERTEX_SHADER, vs), b = compile(gl.FRAGMENT_SHADER, fs);
            gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p);
            if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error('shader: ' + String(gl.getShaderInfoLog(a) || gl.getShaderInfoLog(b) || gl.getProgramInfoLog(p)).slice(0, 300));
            gl.deleteShader(a); gl.deleteShader(b);
            const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
            for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name; u[name] = gl.getUniformLocation(p, name); }
            return { p, u };
        }
        const address = name => BASE + name + '?v=' + encodeURIComponent(window.BUILD_VERSION || 'dev');
        async function get(name, kind) {
            const response = await fetch(address(name), { credentials: 'same-origin' });
            if (!response.ok) throw new Error(name + ' ' + response.status);
            return kind === 'picture' ? createImageBitmap(await response.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }) : response[kind]();
        }
        function texture(fill, { mips = false, x = gl.REPEAT, y = gl.REPEAT, sharp = 0 } = {}) {
            const t = gl.createTexture(), wide = sharp && gl.getExtension('EXT_texture_filter_anisotropic');
            gl.bindTexture(gl.TEXTURE_2D, t); fill();
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, x); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, y);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
            if (mips) gl.generateMipmap(gl.TEXTURE_2D);
            if (wide) gl.texParameterf(gl.TEXTURE_2D, wide.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(sharp, gl.getParameter(wide.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
            return t;
        }
        const image = (bitmap, options) => { const t = texture(() => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap), options); bitmap.close(); return t; };
        function layer(old) {                                           // a picture of canvas size that can be painted into
            if (old) { gl.deleteFramebuffer(old.fb); gl.deleteTexture(old.map); }
            const map = gl.createTexture(), fb = gl.createFramebuffer();
            gl.bindTexture(gl.TEXTURE_2D, map); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, W, H); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
            gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, map, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            return { map, fb };
        }
        function bind(prog, name, unit, map) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, map); gl.uniform1i(prog.u[name], unit); }
        function points(data, stride, slots, usage, each) {
            const vao = gl.createVertexArray(), buffer = gl.createBuffer(); let at = 0;
            gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, data, usage || gl.STATIC_DRAW);
            slots.forEach((n, slot) => { gl.enableVertexAttribArray(slot); gl.vertexAttribPointer(slot, n, gl.FLOAT, false, stride * 4, at * 4); if (each) gl.vertexAttribDivisor(slot, 1); at += n; });
            gl.bindVertexArray(null);
            return { vao, buffer };
        }

        async function build() {
            const [planet, flow, speck, info, meshes] = await Promise.all([get('planet.webp', 'picture'), get('flow.webp', 'picture'), get('speck.webp', 'picture'), files ? files[0] : get('models.json', 'json'), files ? files[1] : get('models.bin', 'arrayBuffer')]);
            if (disposed || lost) { planet.close(); flow.close(); speck.close(); return; }
            files = [info, meshes];
            const parts = { sky: program(S.FULL, S.SKY), star: program(S.STAR_VS, S.STAR), back: program(S.FULL, S.BACK), blit: program(S.FULL, S.BLIT), grain: program(S.GRAIN_VS, S.GRAIN), sprite: program(S.SPRITE_VS, S.SPRITE), empty: gl.createVertexArray() };
            parts.planet = image(planet, { mips: true, y: gl.CLAMP_TO_EDGE, sharp: 8 }); parts.flow = image(flow, { y: gl.CLAMP_TO_EDGE }); parts.speck = image(speck, { mips: true, sharp: 4 });
            parts.rings = texture(() => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 4096, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, Stage.rings(4096)), { mips: true });
            const catalogue = Stage.stars(4200), sky = new Float32Array(catalogue.length * 8); twinkles.length = 0;
            catalogue.forEach((s, i) => { sky.set([s.x, s.y, s.size, 0, ...s.colour, s.power], i * 8); if (s.power > .42 && twinkles.length < 26) twinkles.push(s); });
            parts.stars = points(sky, 8, [4, 4]); parts.starCount = catalogue.length;
            parts.grains = points(Stage.grains(QUALITY[0].grains), 5, [4, 1], gl.STATIC_DRAW, true); parts.lights = points(light.byteLength, 10, [4, 4, 2], gl.DYNAMIC_DRAW, true);
            models = Models.create({ gl, program, S }); models.load(info, meshes);
            res = parts; v = null; layout(); parts.ice = models.atlas(v.sunView, SHINE); ready = true; started = performance.now(); idle = 0; last = 0;
            host.style.opacity = '1'; host.dataset.ready = 'true';
            if (onReady) onReady();
            schedule(true);
        }

        const level = () => QUALITY[qualityLock === null ? quality : qualityLock];
        const clock = now => freeze !== null ? freeze : motion ? 60 + (now - started - idle) / 1000 : STILL_T;

        function layout() {
            const state = readState(), width = Math.max(1, state.width), height = Math.max(1, state.height);
            ratio = Math.min(Math.min(window.devicePixelRatio || 1, MAX_DPR) * level().scale, MAX_SIDE / Math.max(width, height));
            const w = Math.max(2, Math.round(width * ratio)), h = Math.max(2, Math.round(height * ratio));
            if (v && w === W && h === H) return;
            W = canvas.width = w; H = canvas.height = h; v = Stage.view(W, H);
            if (!res) return;
            const old = back; back = { sky: layer(old && old.sky), maps: [0, 1, 2].map(i => layer(old && old.maps[i])), row: 0, from: 0, due: 0, stamp: 0 };
            paintSky(); const now = performance.now(); for (const k of [0, 1]) paintBack(back.maps[k], 0, H, clock(now) + k * level().ms / 1000);
            back.from = now; back.row = 0;
        }
        function paintSky() {
            const p = res.sky, moon = [v.k > .5 ? W * .565 : W * .80, H * (v.k > .5 ? .185 : .13), H * .017, 2.4];
            gl.bindFramebuffer(gl.FRAMEBUFFER, back.sky.fb); gl.viewport(0, 0, W, H); gl.disable(gl.BLEND); gl.useProgram(p.p); gl.bindVertexArray(res.empty);
            gl.uniform2f(p.u.uSize, W, H); gl.uniform4fv(p.u.uMoon, moon); gl.uniform3fv(p.u.uSunView, v.sunView); gl.drawArrays(gl.TRIANGLES, 0, 3);
            const s = res.star, count = Math.round(res.starCount * clamp(W * H / (2560 * 1440), .25, 1));
            gl.useProgram(s.p); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.uniform2f(s.u.uSize, W, H); gl.uniform1f(s.u.uScale, H / 1000); gl.bindVertexArray(res.stars.vao); gl.drawArrays(gl.POINTS, 0, count);
            gl.disable(gl.BLEND); gl.bindVertexArray(null);
        }
        function camera(p) {
            const u = p.u; gl.uniform2f(u.uSize, W, H); gl.uniform2f(u.uCentre, v.cx, H - v.cy); gl.uniform1f(u.uFocal, v.focal);
            gl.uniform3fv(u.uEye, v.eye); gl.uniform3fv(u.uRight, v.right); gl.uniform3fv(u.uUp, v.up); gl.uniform3fv(u.uForward, v.forward); gl.uniform3fv(u.uSun, v.sun);
            const c = Stage.constants; gl.uniform1f(u.uIn, c.RING_IN); gl.uniform1f(u.uOut, c.RING_OUT); gl.uniform2f(u.uPace, c.PACE, Math.pow(c.HOME, -1.5));
        }
        const waveAt = t => (wave && t > wave.t && t < wave.t + 3 ? [wave.x, wave.z, (t - wave.t) * .60] : [0, 0, 0]);
        function paintBack(target, y0, y1, t) {                          // rows y0..y1 of the slow picture at clock value t
            const p = res.back;
            gl.bindFramebuffer(gl.FRAMEBUFFER, target.fb); gl.viewport(0, 0, W, H); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, y0, W, y1 - y0); gl.disable(gl.BLEND);
            gl.useProgram(p.p); camera(p); gl.uniform1f(p.u.uTime, t); gl.uniform2fv(p.u.uLat, LAT); gl.uniform2fv(p.u.uTurn, TURN);
            bind(p, 'uSky', 0, back.sky.map); bind(p, 'uPlanet', 1, res.planet); bind(p, 'uFlow', 2, res.flow); bind(p, 'uRings', 3, res.rings); bind(p, 'uSpeck', 4, res.speck);
            gl.bindVertexArray(res.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null); gl.disable(gl.SCISSOR_TEST);
        }
        // The third picture grows by a strip per frame. When it is complete the pictures move up by one.
        function advance(now) {
            const ms = level().ms; let share = (now - back.from) / ms;
            if (share > 3) { const t = clock(now); paintBack(back.maps[0], 0, H, t); paintBack(back.maps[1], 0, H, t + ms / 1000); back.from = now; back.row = 0; return 0; }
            const goal = share >= 1 ? H : Math.min(H, Math.ceil(H * share));
            if (goal > back.row) { if (!back.row) back.stamp = clock(back.from) + 2 * ms / 1000; paintBack(back.maps[2], back.row, goal, back.stamp); back.row = goal; }
            if (share >= 1) { back.maps.push(back.maps.shift()); back.from += ms; back.row = 0; share = Math.min(1, (now - back.from) / ms); }
            return clamp(share, 0, 1);
        }

        function sprite(x, y, rx, ry, colour, power, kind = 0, turn = 0) {
            if (sprites >= MAX_SPRITES || power <= .002) return;
            light.set([x, y, rx, ry, colour[0] * power, colour[1] * power, colour[2] * power, 0, turn, kind], sprites++ * 10);
        }
        let ringAxes = [1, 0, 0, 1], ringWave = [0, 0, 0];
        function drawSprites() {
            if (!sprites) return;
            const p = res.sprite; gl.useProgram(p.p); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
            gl.bindVertexArray(res.lights.vao); gl.bindBuffer(gl.ARRAY_BUFFER, res.lights.buffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, light, 0, sprites * 10);
            gl.uniform2f(p.u.uSize, W, H); gl.uniform4fv(p.u.uAxes, ringAxes); gl.uniform3fv(p.u.uWave, ringWave); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, sprites); gl.bindVertexArray(null); sprites = 0;
        }

        // The station stands in its own camera: nine units away, spine leaning towards the viewer.
        const SPINE = Models.normal([.40, .80, .46]), BEAM = Models.normal(Models.cross(SPINE, Models.normal([-.30, -.10, 1]))), AWAY = 9;
        const FACE = Models.cross(BEAM, SPINE), SHINE = Models.normal([.80, -.42, -.10]);
        function station(t) {
            const s = v.station, bob = [Math.sin(t * .11) * .010, Math.sin(t * .083 + 1) * .012, 0], model = Models.matrix(BEAM, SPINE, FACE, [bob[0], bob[1], -AWAY]), focal = s.size / 3.5 * AWAY;
            const place = p => { const q = Models.apply(model, p); return { x: s.x - focal * q[0] / q[2], y: s.y + focal * q[1] / q[2], z: q[2] }; };
            const blink = Math.pow(Math.max(0, Math.sin(t * 2.1)), 24), call = clamp(1 - (t - alert) / 1.6, 0, 1) * (Math.sin((t - alert) * 26) > 0 ? 1 : .25);
            return { s, model, focal, place, unit: s.size / 3.5, blink: Math.max(blink, t >= alert ? call : 0) };
        }
        function drawStation(t) {
            const a = station(t), { s, focal, unit } = a, P = models.points(), size = [W, H], common = { focal, axis: [s.x, s.y], near: 2, far: 30, sun: v.sunView, shine: SHINE, size };
            const trip = Stage.courier(t), hangar = Models.apply(a.model, P.hangar), at = [0, 1, 2].map(i => hangar[i] + trip.at[i]), x = trip.heading, y = Models.normal(Models.cross(Models.cross(x, [.25, 1, 0]), x)), z = Models.cross(x, y);
            const craft = Models.matrix(x, y, z, at, .26), sx = s.x - focal * at[0] / at[2], sy = s.y + focal * at[1] / at[2], reach = Math.max(12, .26 * 1.2 * focal / -at[2]), near = at[2] > -AWAY;
            const ship = () => {
                models.group([{ part: 'ship', model: craft, power: trip.power, blink: a.blink }], { ...common, near: .5, box: [sx - reach, sy - reach, reach * 2, reach * 2] });
                for (const e of P.engines) { const q = Models.apply(craft, e), k = focal / -q[2], ex = s.x + k * q[0], ey = s.y - k * q[1], tail = [ex - (x[0] * k), ey + (x[1] * k)], length = Math.hypot(tail[0] - ex, tail[1] - ey), show = trip.power * (.75 + .25 * Math.sin(t * 31 + e[2] * 9)); sprite(ex, ey, .055 * k, .055 * k, [.45, .75, 1.2], show * .8); if (length > 1) sprite(ex + (tail[0] - ex) * .22 * trip.power, ey + (tail[1] - ey) * .22 * trip.power, length * .24 * trip.power + 1, .022 * k, [.40, .72, 1.2], show * .7, 2, Math.atan2(ey - tail[1], ex - tail[0])); }
            };
            if (!trip.docked && !near) { ship(); drawSprites(); }
            const spin = t * SPIN, w = unit * 1.86, h = unit * 1.45;
            models.group([{ part: 'body', model: a.model, blink: a.blink }, { part: 'rotor', model: a.model, spin, copies: 6 }], { ...common, box: [s.x - w, s.y - h, w * 2, h * 2], shade: 1.75, centre: [0, 0, -AWAY] });
            if (!trip.docked && near) ship();
            for (const [name, colour, size1, power] of [['wingRed', [1, .16, .10], .10, a.blink], ['wingGreen', [.15, 1, .45], .08, .35 + .5 * a.blink], ['mast', [1, .16, .10], .09, a.blink], ['keel', [1, .16, .10], .09, a.blink]]) { const q = a.place(P[name]); sprite(q.x, q.y, size1 * unit, size1 * unit, colour, power); }
            const bay = a.place(P.hangar), open = clamp(-Models.dot([FACE[2], 0, 0], [0, 0, 0]) + .8, 0, 1); sprite(bay.x, bay.y, .20 * unit, .20 * unit, [1, .58, .26], .20 * open);
            const sunny = a.place([-.95, .06, 0]); sprite(sunny.x, sunny.y, .30 * unit, .30 * unit, [1, .95, .86], .055, 0);
        }
        function draw(now) {
            const begin = performance.now(), t = clock(now), still = freeze !== null || !motion;
            let share = 0;
            if (still) { if (back.stamp !== t) { paintBack(back.maps[0], 0, H, t); back.stamp = t; back.from = -1e9; } } else share = advance(now);
            gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.disable(gl.BLEND);
            const b = res.blit; gl.useProgram(b.p); bind(b, 'uA', 0, back.maps[0].map); bind(b, 'uB', 1, back.maps[still ? 0 : 1].map); gl.uniform1f(b.u.uMix, share);
            gl.bindVertexArray(res.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null);

            const unit = H / 1000;
            for (const s of twinkles) { const x = s.x * W, y = s.y * H; if (Math.hypot(x - v.cx, y - v.cy) < v.radius * 1.02 || Stage.pick(v, x, y).kind !== 'sky') continue; const k = Math.pow(.5 + .5 * Math.sin(t * s.rate + s.phase), 3); sprite(x, y, 7 * s.size * unit, 7 * s.size * unit, s.colour, .34 * k * s.power, 1); }
            for (const c of calls) { const age = (t - c.t) / 1.5; if (age < 0 || age > 1) continue; const r = (10 + 250 * (1 - Math.pow(1 - age, 2.4))) * unit; sprite(c.x, c.y, r, r, [.50, .80, 1], .55 * Math.pow(1 - age, 1.7), 3); sprite(c.x, c.y, 26 * unit, 26 * unit, [.7, .9, 1], .9 * Math.pow(1 - age, 5), 1); }
            for (const f of flashes) for (let i = 0; i < f.bolts.length; i++) { const bolt = f.bolts[i], age = t - f.t - bolt.wait; if (age < 0 || age > .7) continue; const k = Math.exp(-age * 7) * (.55 + .45 * Math.sin(age * 71 + i)); sprite(bolt.x, bolt.y, bolt.r * unit, bolt.r * .62 * unit, [.78, .86, 1.1], .85 * k, 0, bolt.turn); }
            calls = calls.filter(c => t - c.t < 1.5); flashes = flashes.filter(f => t - f.t < 1.8);
            if (wave && t > wave.t && t < wave.t + 2.4) {                    // an ellipse in the plane of the rings
                const R = (t - wave.t) * .60, at = Stage.project(v, [wave.x, 0, wave.z]), rx = R * v.focal / at.z, flat = v.eye[1] / Math.hypot(wave.x - v.eye[0], v.eye[1], wave.z - v.eye[2]);
                const a = Math.hypot(v.right[0], v.right[2]), b = Math.hypot(v.forward[0], v.forward[2]); ringAxes = [v.right[0] / a, v.right[2] / a, v.forward[0] / b, v.forward[2] / b]; ringWave = [wave.x, wave.z, R * 1.25];
                sprite(at.x, at.y, rx * 1.25, rx * 1.25 * flat, [.62, .82, 1], .62 * Math.exp(-R * 2.6) * smooth(.95, .45, R), 4, -Stage.constants.ROLL);
            }
            drawSprites();

            const g = res.grain, c = Stage.constants; gl.useProgram(g.p); camera(g); gl.uniform1f(g.u.uTime, t); gl.uniform1f(g.u.uWedge, c.WEDGE); gl.uniform1f(g.u.uMid, c.MID); bind(g, 'uIce', 1, res.ice); gl.uniform3fv(g.u.uWave, waveAt(t)); bind(g, 'uRings', 0, res.rings);
            gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(res.grains.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, level().grains); gl.bindVertexArray(null);
            drawStation(t); drawSprites(); gl.disable(gl.BLEND);
            frames++; cost = cost * .9 + (performance.now() - begin) * .1;
        }

        // ---- Pace ----------------------------------------------------------------------------------
        // `rest` is the natural interval of the display, taken from the quickest quarter of the recent frames. The quality only
        // falls when frames take clearly longer than both that interval and the wanted pace, so a slow remote screen is no reason.
        // A window is 90 frames, or five seconds where 90 frames would take longer: the slowest machines need relief soonest.
        function adjust(gap) {
            if (qualityLock !== null || document.hidden || gap > 900) return;
            gaps.push(gap); spent += gap; if (gaps.length < 90 && (spent < 5000 || gaps.length < 8)) return;
            const sorted = gaps.slice().sort((a, b) => a - b), want = 1000 / level().fps, typical = sorted[Math.floor(sorted.length * .6)]; gaps = []; spent = 0;
            const limit = Math.max(want, rest) * 1.45;
            if (typical > limit) { slow++; quick = 0; } else { slow = 0; quick++; }
            if (slow >= 2 && quality < QUALITY.length - 1) setLevel(quality + 1); else if (quick > 60 && quality > 0) setLevel(quality - 1);
        }
        function setLevel(value) { quality = value; slow = quick = 0; layout(); if (onQuality) onQuality(value); }
        // Before the first picture the page is idle: that is when the display shows its natural pace.
        function measureDisplay() {
            return new Promise(resolve => { const list = []; let previous = 0; const step = now => { if (previous) list.push(now - previous); previous = now; if (disposed || list.length >= 14) { list.sort((a, b) => a - b); rest = clamp(list[4] || 16.7, 4, 70); resolve(); } else requestAnimationFrame(step); }; requestAnimationFrame(step); window.setTimeout(resolve, 900); });
        }
        function tick(now) {
            raf = 0;
            if (disposed || paused || !ready || lost) return;
            covered = readState().coverage > .985;
            if (covered) { last = 0; window.setTimeout(() => schedule(), 400); return; }
            if (now - last >= 1000 / level().fps - 4) {
                if (last) adjust(now - last);
                last = now;
                try { draw(now); } catch (error) { noteError('orbit frame', error); ready = false; host.style.opacity = '0'; return; }
            }
            schedule();
        }
        function schedule(force) {
            if (disposed || paused || !ready || lost) return;
            if (!motion || freeze !== null) { if (force && !raf) raf = requestAnimationFrame(now => { raf = 0; if (!disposed && ready && !lost) { try { draw(now); } catch (error) { noteError('orbit frame', error); } } }); return; }
            if (!raf) raf = requestAnimationFrame(tick);
        }
        function halt() { if (raf) cancelAnimationFrame(raf); raf = 0; }

        // ---- Answers -------------------------------------------------------------------------------
        // A click sends a signal. The sky shows it as a circle and the station answers, the rings carry it as a wave, the
        // clouds of the planet light up from inside.
        function ping(x, y) {
            if (!ready || !motion) return null;
            const t = clock(performance.now()), px = x * ratio, py = y * ratio, hit = Stage.pick(v, px, py), r = Stage.rng(frames + 1);
            if (hit.kind === 'planet') flashes.push({ t, bolts: Array.from({ length: 7 }, (_, i) => ({ wait: i * .11 + r() * .14, x: px + (r() - .5) * 150 * H / 1000 * (i ? 1 : 0), y: py + (r() - .5) * 60 * H / 1000 * (i ? 1 : 0), r: 34 + 62 * r(), turn: -.12 + (r() - .5) * .5 })) });
            else if (hit.kind === 'sky') calls.push({ t, x: px, y: py });
            else wave = { t, x: hit.point[0], z: hit.point[2] };
            alert = t + clamp(Math.hypot(px - v.station.x, py - v.station.y) / (900 * H / 1000), .15, 1.2);
            schedule();
            return hit.kind;
        }

        function resize() { if (settle) clearTimeout(settle); settle = window.setTimeout(() => { settle = 0; if (disposed || !ready || lost) return; layout(); back.stamp = NaN; schedule(true); }, RESIZE_SETTLE_MS); }
        function pause() { if (paused) return; paused = true; hiddenAt = performance.now(); halt(); }
        function resume() { if (!paused) return; paused = false; idle += performance.now() - hiddenAt; last = 0; gaps = []; spent = 0; schedule(true); }
        canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); lost = true; ready = false; halt(); host.style.opacity = '0'; });
        canvas.addEventListener('webglcontextrestored', () => { lost = false; back = null; build().catch(error => noteError('orbit restore', error)); });
        Promise.all([motion ? measureDisplay() : null]).then(() => build()).catch(error => { noteError('orbit scene', error); host.remove(); });

        return {
            pause, resume, resize, ping,
            setFreeze(t) { freeze = t; last = 0; if (back) { back.stamp = NaN; back.from = -1e9; } schedule(true); },
            setQuality(value) { qualityLock = value === null ? null : clamp(Math.round(value), 0, QUALITY.length - 1); if (ready) { layout(); back.stamp = NaN; } if (onQuality) onQuality(qualityLock === null ? quality : qualityLock); schedule(true); },
            capture(type, amount) { if (!ready || lost) return ''; draw(performance.now()); return canvas.toDataURL(type || 'image/png', amount); },
            finish() { if (ready && !lost) { draw(performance.now()); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); } },
            inspect() {
                return { backend: lost ? 'lost' : 'webgl2', gpu, ready, lost, frames, t: v ? Math.round(clock(performance.now()) * 100) / 100 : 0, quality: qualityLock === null ? quality : qualityLock, covered, frozen: freeze !== null, canvas: [W, H], displayMs: Math.round(rest * 10) / 10,
                    costMs: Math.round(cost * 100) / 100, courier: v ? Stage.courier(clock(performance.now())).docked ? 'docked' : 'flying' : '', signals: calls.length + flashes.length, wave: !!wave && clock(performance.now()) < wave.t + 3, running: !!raf, view: v ? { cx: v.cx / W, cy: v.cy / H, radius: v.radius / H, station: [v.station.x / W, v.station.y / H] } : null };
            },
            dispose() { disposed = true; halt(); if (settle) clearTimeout(settle); host.remove(); drop(); }
        };
    }

    window.AuraOrbitScene = { create, QUALITY };
}());
