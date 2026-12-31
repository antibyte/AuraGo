(function () {
    'use strict';

    // Live drawing board behind the desktop shell (z-index -1): one WebGL2 canvas over the poster of the wallpaper.
    // The ink picture is painted once per size, language and day; everything that moves is one small vertex list per frame
    // and a function of the clock, so a frozen frame is reproducible.

    const S = window.AuraNightSketchbookShaders, Ink = window.AuraNightSketchbookInk;
    const BASE = '/img/themes/night-sketchbook/';
    const QUALITY = [{ scale: 1, fps: 30 }, { scale: .8, fps: 30 }, { scale: .62, fps: 24 }];
    const OPENING = 4.8, MAX_SIDE = 2880, RESIZE_SETTLE_MS = 160, FONT_WAIT_MS = 2500;
    const SOFTWARE_GPU = /swiftshader|llvmpipe|lavapipe|softpipe|software|basic render/i;
    // Hour, colour of the paper, tint of the drawings, 0..1 night
    const HOURS = [
        [0, [.026, .118, .305], [.93, .95, 1], 1], [5, [.026, .118, .305], [.93, .95, 1], 1], [7, [.060, .150, .372], [1, .975, .95], .45], [9.5, [.052, .182, .405], [1, 1, 1], .08], [15.5, [.048, .176, .398], [1, 1, 1], .08],
        [18.5, [.058, .142, .372], [1, .97, .93], .48], [21, [.030, .130, .335], [.95, .96, 1], .95], [24, [.026, .118, .305], [.93, .95, 1], 1]
    ];
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), mix = (a, b, k) => a + (b - a) * k;

    function moodAt(hour) {
        let i = 1;
        while (i < HOURS.length - 1 && HOURS[i][0] < hour) i++;
        const a = HOURS[i - 1], b = HOURS[i], k = clamp((hour - a[0]) / (b[0] - a[0]), 0, 1);
        return { paper: a[1].map((v, j) => mix(v, b[1][j], k)), light: a[2].map((v, j) => mix(v, b[2][j], k)), night: mix(a[3], b[3], k) };
    }

    function create({ motion, noteError, readState, readWords, onReady }) {
        const host = document.createElement('div');
        host.className = 'vd-fx-dreams-scene';
        host.setAttribute('aria-hidden', 'true');
        host.style.cssText = 'position:fixed;inset:0;z-index:-1;pointer-events:none;overflow:hidden;opacity:0;transition:opacity 700ms ease;';
        const canvas = document.createElement('canvas');
        canvas.style.cssText = 'width:100%;height:100%;display:block;';
        host.appendChild(canvas);
        const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'default', preserveDrawingBuffer: false });
        if (!gl) throw new Error('WebGL2 is not available');
        // Software WebGL would load the processor for a background: the poster stays. A test can ask for the drawing anyway.
        const names = gl.getExtension('WEBGL_debug_renderer_info'), gpu = String(gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
        if (SOFTWARE_GPU.test(gpu) && window.__auraDreamsSoftwareGL !== true) {
            const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
            return null;
        }
        document.body.insertBefore(host, document.body.firstChild);

        let disposed = false, paused = false, ready = false, lost = false, raf = 0, timer = 0, settle = 0;
        let last = 0, drawn = 0, started = 0, idle = 0, frames = 0, cost = 0;
        let hourOverride = null, freeze = null, quality = 0, qualityLock = null, slow = 0, quick = 0;
        let width = 1, height = 1, plan = null, machine = null, brush = null, atlas = null, res = null, signature = '', dateKey = '';
        let pointer = null, desk = [0, 0, 0], reveal = motion ? 0 : 1, unread = 0, online = true;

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
        async function picture(name) {
            const response = await fetch(address(name), { credentials: 'same-origin' });
            if (!response.ok) throw new Error(name + ' ' + response.status);
            return createImageBitmap(await response.blob(), { premultiplyAlpha: 'premultiply', colorSpaceConversion: 'none' });
        }
        function texture(source, old, { mips = false, repeat = false } = {}) {
            const t = old || gl.createTexture(), wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
            gl.bindTexture(gl.TEXTURE_2D, t);
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
            if (mips) gl.generateMipmap(gl.TEXTURE_2D);
            if (source.close) source.close();
            return t;
        }
        function bind(prog, name, unit, tex) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(prog.u[name], unit); }

        async function letters() {                                      // the hand must be there before the ink is painted
            const faces = ['20px "Shadows Into Light Two"'].map(font => document.fonts && document.fonts.load ? document.fonts.load(font, 'Aäęőř') : null);
            await Promise.race([Promise.all(faces).catch(() => null), new Promise(resolve => window.setTimeout(resolve, FONT_WAIT_MS))]);
        }
        async function build() {
            const parts = { paper: program(S.FULL, S.PAPER), sprite: program(S.SPRITE_VS, S.SPRITE), empty: gl.createVertexArray(), vao: gl.createVertexArray(), buffer: gl.createBuffer() };
            const stride = window.AuraNightSketchbookBrush.FLOATS * 4;
            gl.bindVertexArray(parts.vao); gl.bindBuffer(gl.ARRAY_BUFFER, parts.buffer); gl.bufferData(gl.ARRAY_BUFFER, window.AuraNightSketchbookBrush.MAX * stride, gl.DYNAMIC_DRAW);
            [[0, 2, 0], [1, 2, 8], [2, 4, 16], [3, 1, 32]].forEach(([slot, size, offset]) => { gl.enableVertexAttribArray(slot); gl.vertexAttribPointer(slot, size, gl.FLOAT, false, stride, offset); });
            gl.bindVertexArray(null);
            const [sheet, grain, map] = await Promise.all([picture('atlas.webp'), picture('grain.webp'), atlas || fetch(address('atlas.json'), { credentials: 'same-origin' }).then(r => { if (!r.ok) throw new Error('atlas.json ' + r.status); return r.json(); }), letters()]);
            if (disposed || lost) { sheet.close(); grain.close(); return; }
            atlas = map; brush = window.AuraNightSketchbookBrush.create(atlas, Ink.TAGS);
            parts.atlas = texture(sheet, null, { mips: true }); parts.grain = texture(grain, null, { mips: true, repeat: true });
            res = parts; signature = dateKey = '';
            layout();
            ready = true; started = performance.now(); idle = 0;
            host.style.opacity = '1'; host.dataset.ready = 'true';
            if (onReady) onReady();
            schedule(true);
        }

        const level = () => QUALITY[qualityLock === null ? quality : qualityLock];
        const today = () => new Date();
        function hourNow() { if (hourOverride !== null) return hourOverride; const d = today(); return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600 + d.getMilliseconds() / 3600000; }
        const clockNow = now => freeze !== null ? freeze : motion ? 60 + (now - started - idle) / 1000 : 66;

        // Plan, canvas size and ink belong together; the ink is painted again only when one of its inputs changed.
        function layout() {
            const state = readState();
            width = Math.max(1, state.width); height = Math.max(1, state.height);
            const k = Math.min(Math.min(window.devicePixelRatio || 1, 2) * level().scale, MAX_SIDE / Math.max(width, height));
            const w = Math.max(2, Math.round(width * k)), h = Math.max(2, Math.round(height * k)), next = [w, h, width, height, Math.round(state.floor), Math.round(state.left), document.documentElement.lang].join('/');
            if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
            if (!res || next === signature) return;
            signature = next;
            plan = window.AuraNightSketchbookPlan.create(width, height, state.floor, state.left);
            const old = machine; machine = window.AuraNightSketchbookMachine.create(plan); machine.adopt(old);
            const sheet = document.createElement('canvas');
            res.ink = texture(Ink.paint(sheet, plan, k, readWords()), res.ink);
            res.moments = texture(reveal < 1 ? Ink.moments(sheet, plan, k * .5) : new ImageData(1, 1), res.moments);
            sheet.width = sheet.height = 1;
            stamp(true);
        }
        function stamp(force) {                                         // calendar sheet and name plate
            const d = today(), key = d.toDateString();
            if (!force && key === dateKey) return;
            dateKey = key;
            res.tags = texture(Ink.tags(document.createElement('canvas'), readWords(), d, document.documentElement.lang), res.tags, { mips: true });
        }

        function draw(now) {
            const begin = performance.now(), t = clockNow(now), hour = hourNow(), m = moodAt(hour), dt = drawn ? Math.min((now - drawn) / 1000, 1.2) : .03;
            drawn = now;
            if (reveal < 1) { reveal = freeze !== null ? 1 : Math.min(1, reveal + Math.min(dt, .1) / OPENING); }
            stamp(false);
            brush.begin(plan, reveal);
            const seconds = hourOverride !== null ? hourOverride * 3600 + (t % 3600) : hour * 3600;
            const out = machine.draw(brush, { t, dt, day: seconds % 86400, date: today(), night: m.night, reveal, unread, online, frozen: freeze !== null || !motion });
            const goal = pointer ? [pointer[0] / plan.u, pointer[1] / plan.u, 1] : [desk[0], desk[1], 0], follow = 1 - Math.exp(-dt * 5);
            desk = desk[2] < .02 && pointer ? [goal[0], goal[1], .03] : desk.map((v, i) => v + (goal[i] - v) * follow);

            gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height);
            const p = res.paper.u, unit = canvas.width / plan.W;
            gl.useProgram(res.paper.p); gl.disable(gl.BLEND); gl.bindVertexArray(res.empty);
            bind(res.paper, 'uGrain', 0, res.grain); bind(res.paper, 'uInk', 1, res.ink); bind(res.paper, 'uMoments', 2, res.moments);
            gl.uniform2f(p.uRes, canvas.width, canvas.height); gl.uniform1f(p.uUnit, unit); gl.uniform1f(p.uDpr, canvas.width / width); gl.uniform1f(p.uReveal, reveal); gl.uniform1f(p.uGrid, 1);
            gl.uniform2f(p.uFold, plan.W / 3, plan.F * .52); gl.uniform3fv(p.uBase, m.paper); gl.uniform3fv(p.uPointer, desk);
            gl.uniform4f(p.uBulb, out.light.x, out.light.y, out.light.power, out.light.radius);
            gl.drawArrays(gl.TRIANGLES, 0, 3);

            const n = brush.count(), s = res.sprite.u, lit = atlas.sprites.moon, dark = atlas.sprites['moon-night'];
            gl.useProgram(res.sprite.p); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            gl.bindVertexArray(res.vao); gl.bindBuffer(gl.ARRAY_BUFFER, res.buffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, brush.data, 0, n * window.AuraNightSketchbookBrush.FLOATS);
            bind(res.sprite, 'uAtlas', 0, res.atlas); bind(res.sprite, 'uTags', 1, res.tags);
            gl.uniform2f(s.uSize, plan.W, plan.H); gl.uniform2f(s.uNight, (dark[0] - lit[0]) / atlas.size[0], (dark[1] - lit[1]) / atlas.size[1]); gl.uniform3fv(s.uLight, m.light);
            gl.drawArrays(gl.TRIANGLES, 0, n);
            gl.bindVertexArray(null);
            frames++; cost = cost * .9 + (performance.now() - begin) * .1;
        }

        function adjust(delta) {                                        // long gaps between frames show a busy graphics card
            if (qualityLock !== null || document.hidden) return;
            const budget = 1000 / QUALITY[quality].fps;
            if (delta > budget * 1.7 && delta < 900) { slow++; quick = 0; } else { slow = Math.max(0, slow - .5); quick++; }
            if (slow > 24 && quality < QUALITY.length - 1) { quality++; slow = 0; layout(); }
            else if (quick > 2400 && quality > 0) { quality--; quick = 0; slow = -60; layout(); }
        }
        function tick(now) {
            raf = 0;
            if (disposed || paused || !ready || lost) return;
            const covered = readState().coverage > .985, gap = covered ? 1000 : 1000 / level().fps;
            if (now - last >= gap - 3) {
                if (last && !covered) adjust(now - last);
                last = now;
                try { draw(now); } catch (error) { noteError('sketchbook frame', error); ready = false; return; }
            }
            schedule();
        }
        function schedule(force) {
            if (disposed || paused || !ready || lost) return;
            if (!motion || freeze !== null) {                           // still picture: draw on demand and once a minute
                if (force && !raf) raf = requestAnimationFrame(now => { raf = 0; if (!disposed && ready && !lost) draw(now); });
                if (!timer && hourOverride === null) timer = window.setTimeout(() => { timer = 0; schedule(true); }, 60000);
                return;
            }
            if (!raf) raf = requestAnimationFrame(tick);
        }
        function halt() { if (raf) cancelAnimationFrame(raf); raf = 0; if (timer) clearTimeout(timer); timer = 0; }

        function resize() {                                             // the canvas stretches at once, the ink follows when the size rests
            if (settle) clearTimeout(settle);
            settle = window.setTimeout(() => { settle = 0; if (disposed || !ready || lost) return; layout(); schedule(true); }, RESIZE_SETTLE_MS);
        }
        let hiddenAt = 0;
        function pause() { if (paused) return; paused = true; hiddenAt = performance.now(); halt(); }
        function resume() { if (!paused) return; paused = false; idle += performance.now() - hiddenAt; last = drawn = 0; schedule(true); }
        const units = (x, y) => [x / plan.u, y / plan.u];

        canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); lost = true; ready = false; halt(); host.style.opacity = '0'; });
        canvas.addEventListener('webglcontextrestored', () => { lost = false; build().catch(error => noteError('sketchbook restore', error)); });
        build().catch(error => { noteError('sketchbook scene', error); host.remove(); });

        return {
            pause, resume, resize, moodAt,
            refresh() { signature = ''; if (ready && !lost) { layout(); schedule(true); } },
            look(x, y) { pointer = [x, y]; if (ready) machine.setHover(machine.hit(...units(x, y))); },
            leave() { pointer = null; if (ready) machine.setHover(''); },
            touch(x, y) { if (!ready) return null; const id = machine.hit(...units(x, y)); return id ? machine.poke(id, clockNow(performance.now())) : null; },
            ring() { if (ready) machine.ring(clockNow(performance.now())); },
            setStatus(status) { unread = status.unread; online = status.online; },
            setHour(h) { hourOverride = h === null ? null : ((h % 24) + 24) % 24; schedule(true); },
            setFreeze(t) { freeze = t; reveal = 1; if (t === null) last = 0; schedule(true); },
            setOpening(k) { reveal = clamp(k, 0, 1); signature = ''; if (ready) { layout(); schedule(true); } },
            setQuality(value) { qualityLock = value === null ? null : clamp(Math.round(value), 0, QUALITY.length - 1); if (ready) layout(); schedule(true); },
            inspect() {
                const hour = hourNow(), m = moodAt(hour);
                return {
                    backend: 'webgl2', ready, lost, frames, hour: Math.round(hour * 100) / 100, night: Math.round(m.night * 100) / 100, reveal: Math.round(reveal * 100) / 100, unread, online,
                    quality: qualityLock === null ? quality : qualityLock, frozen: freeze !== null, canvas: [canvas.width, canvas.height], costMs: Math.round(cost * 10) / 10, vertices: brush ? brush.count() : 0,
                    unit: plan ? Math.round(plan.u * 1000) / 1000 : 0, left: plan ? Math.round(plan.L) : 0, machine: machine ? machine.inspect() : null, running: !!raf
                };
            },
            dispose() {
                disposed = true; halt(); if (settle) clearTimeout(settle); host.remove();
                const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
            }
        };
    }

    window.AuraNightSketchbook = { create, moodAt };
})();
