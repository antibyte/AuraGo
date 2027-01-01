(function () {
    'use strict';

    // Living paper theatre behind the desktop shell (z-index -1): one WebGL2 canvas over the poster of the wallpaper. A frame is
    // one printed backdrop and one list of cut-outs from a single atlas. The figures are functions of the clock, so a frozen
    // frame is reproducible; only the winged eyes, which avoid the pointer, keep a memory.

    const S = window.AuraPaperTheatreShaders, P = window.AuraPaperTheatrePlan, Cast = window.AuraPaperTheatreCast, Band = window.AuraPaperTheatreBand, Gags = window.AuraPaperTheatreGags;
    const BASE = '/img/themes/paper-theatre/', NEVER = -999;
    const QUALITY = [{ scale: 1, fps: 60 }, { scale: .8, fps: 60 }, { scale: .62, fps: 40 }];
    const MAX_SIDE = 2880, RESIZE_SETTLE_MS = 160, OPENING = 3.4, BACKDROPS = 4, BACKDROP_EVERY = 95, SWEEP = 1.15;
    const SOFTWARE_GPU = /swiftshader|llvmpipe|lavapipe|softpipe|software|basic render/i;
    const DAY = [[1, .10, .54], [1, .885, 0], [.06, .775, .775], [1, .29, .15]], NIGHT = [[.42, .10, .74], [1, .62, .06], [.05, .43, .70], [.90, .10, .42]];
    // Night at 0 and 1: the colours change with the hour, the engravings stay readable.
    const HOURS = [[0, 1], [5.2, 1], [7, .25], [8.5, 0], [17.5, 0], [19.5, .4], [21.5, 1], [24, 1]];

    function nightAt(hour) {
        let i = 1; while (i < HOURS.length - 1 && HOURS[i][0] < hour) i++;
        const a = HOURS[i - 1], b = HOURS[i]; return P.mix(a[1], b[1], P.clamp((hour - a[0]) / (b[0] - a[0]), 0, 1));
    }

    function create({ motion, noteError, readState, onThump }) {
        const host = document.createElement('div');
        host.className = 'vd-fx-crazy-scene';
        host.setAttribute('aria-hidden', 'true');
        host.style.cssText = 'position:fixed;inset:0;z-index:-1;pointer-events:none;overflow:hidden;opacity:0;transition:opacity 420ms ease;';
        const canvas = document.createElement('canvas');
        canvas.style.cssText = 'width:100%;height:100%;display:block;';
        host.appendChild(canvas);
        const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'default', preserveDrawingBuffer: false });
        if (!gl) throw new Error('WebGL2 is not available');
        // Software WebGL would load the processor for a background: the poster stays. A test can ask for the drawing anyway.
        const names = gl.getExtension('WEBGL_debug_renderer_info'), gpu = String(gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
        if (SOFTWARE_GPU.test(gpu) && window.__auraCrazySoftwareGL !== true) {
            const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
            return null;
        }
        document.body.insertBefore(host, document.body.firstChild);

        let disposed = false, paused = false, ready = false, lost = false, raf = 0, timer = 0, settle = 0;
        let last = 0, drawn = 0, started = 0, idle = 0, frames = 0, cost = 0, reveal = motion ? 0 : 1;
        let hourOverride = null, freeze = null, quality = 0, qualityLock = null, slow = 0, quick = 0, gaps = [], spent = 0, rest = 1000 / 60;
        let width = 1, height = 1, plan = null, brush = null, atlas = null, res = null, signature = '';
        let mode = 0, next = 0, sweepAt = NEVER, lap = 0, light = [1, 1, 1];
        const s = { at: { professor: NEVER, sky: NEVER, foot: NEVER, cow: NEVER, octopus: NEVER, moustache: NEVER, thump: NEVER, lent: NEVER }, count: { professor: 0 }, troupe: [], scared: {}, eyes: [], boxes: {}, walkers: [], look: [0, 0], pointer: null, unread: 0, online: true, windows: 0, sun: true, dt: 0, still: !motion, gag: null };

        function program(vs, fs) {
            const compile = (type, source) => { const sh = gl.createShader(type); gl.shaderSource(sh, source); gl.compileShader(sh); return sh; };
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
        function texture(source, repeat) {
            const t = gl.createTexture(), wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
            gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
            gl.generateMipmap(gl.TEXTURE_2D); if (source.close) source.close();
            return t;
        }
        async function build() {
            const parts = { back: program(S.FULL, S.BACKDROP), sprite: program(S.SPRITE_VS, S.SPRITE), empty: gl.createVertexArray(), vao: gl.createVertexArray(), buffer: gl.createBuffer(), index: gl.createBuffer() };
            const { FLOATS, QUADS } = window.AuraPaperTheatreBrush, stride = FLOATS * 4, order = new Uint16Array(QUADS * 6);
            for (let i = 0; i < QUADS; i++) order.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
            gl.bindVertexArray(parts.vao); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, parts.index); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, order, gl.STATIC_DRAW);
            gl.bindBuffer(gl.ARRAY_BUFFER, parts.buffer); gl.bufferData(gl.ARRAY_BUFFER, QUADS * 4 * stride, gl.DYNAMIC_DRAW);
            [[0, 2, 0], [1, 2, 8], [2, 4, 16], [3, 3, 32]].forEach(([slot, size, offset]) => { gl.enableVertexAttribArray(slot); gl.vertexAttribPointer(slot, size, gl.FLOAT, false, stride, offset); });
            gl.bindVertexArray(null);
            const [sheet, grain, map] = await Promise.all([picture('atlas.webp'), picture('grain.webp'), atlas || fetch(address('atlas.json'), { credentials: 'same-origin' }).then(r => { if (!r.ok) throw new Error('atlas.json ' + r.status); return r.json(); })]);
            if (disposed || lost) { sheet.close(); grain.close(); return; }
            atlas = map; brush = window.AuraPaperTheatreBrush.create(atlas);
            parts.atlas = texture(sheet, false); parts.grain = texture(grain, true);
            res = parts; signature = ''; layout();
            ready = true; started = performance.now(); idle = 0;
            host.style.opacity = '1'; host.dataset.ready = 'true';
            schedule(true);
        }

        const level = () => QUALITY[qualityLock === null ? quality : qualityLock];
        function hourNow() { if (hourOverride !== null) return hourOverride; const d = new Date(); return d.getHours() + d.getMinutes() / 60; }
        const clockNow = now => freeze !== null ? freeze : motion ? 2 + (now - started - idle) / 1000 : 12;

        function layout() {
            const state = readState();
            width = Math.max(1, state.width); height = Math.max(1, state.height);
            const k = Math.min(Math.min(window.devicePixelRatio || 1, 2) * level().scale, MAX_SIDE / Math.max(width, height)), w = Math.max(2, Math.round(width * k)), h = Math.max(2, Math.round(height * k));
            const key = [w, h, width, height, Math.round(state.floor), Math.round(state.left)].join('/');
            if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
            if (key === signature) return;
            signature = key; plan = P.create(width, height, state.floor, state.left); s.eyes = []; s.boxes = {};
        }

        // Which backdrop hangs now; the next one is torn across the stage after a while or when somebody spins the sun.
        function backdrop(t) {
            if (motion && freeze === null) {
                const n = Math.floor(t / BACKDROP_EVERY);
                if (n > lap) { lap = n; change(t); }
                if (t - sweepAt >= SWEEP) { mode = next; }
            }
            const k = freeze === null ? (t - sweepAt) / SWEEP : 1;
            return k > 0 && k < 1 && mode !== next ? P.smooth(k) : 0;
        }
        function change(t) { mode = next; next = (next + 1) % BACKDROPS; sweepAt = t; }

        // The figures are pushed onto the stage one after the other.
        function enter(order, dx, dy, paint) { const k = P.spring((reveal * OPENING - order * .16) / 1.1); if (k <= 0) return; brush.shift(dx * (1 - k), dy * (1 - k)); paint(); brush.shift(0, 0); }

        function draw(now) {
            const begin = performance.now(), t = clockNow(now), hour = hourNow(), night = nightAt(hour), dt = drawn ? Math.min((now - drawn) / 1000, .1) : .016, state = readState();
            drawn = now; if (reveal < 1) reveal = freeze !== null ? 1 : Math.min(1, reveal + dt / OPENING);
            s.dt = dt; s.sun = hour >= 6 && hour < 20; s.windows = state.windows; s.still = freeze !== null || !motion;
            const wander = [plan.L + (plan.W - plan.L) * (.5 + .42 * Math.sin(t * .37)), plan.F * (.5 + .38 * Math.sin(t * .23 + 1))], goal = s.pointer || wander, follow = s.still ? 1 : 1 - Math.exp(-dt * (s.pointer ? 14 : 3));
            s.look = [P.mix(s.look[0], goal[0], follow), P.mix(s.look[1], goal[1], follow)];

            const b = brush, sweep = backdrop(t); b.begin(); s.landed = false;
            const gag = Gags.draw(b, plan, s, t);
            if (gag) { gag(); b.begin(); }                              // first run: what the others react to (lifted cow, poked nose); painted later
            enter(0, 0, -260, () => { for (const c of plan.clouds) b.sprite('cloud', ((c.x + t * c.speed) % (plan.W + 460)) - 230, c.y + 5 * Math.sin(t * .3 + c.x), { scale: c.scale, depth: .8 }); });
            enter(1, 0, -420, () => Cast.drawSky(b, plan, s, t));
            enter(2, 0, plan.F, () => Cast.ropeAct(b, plan, s, t));
            enter(0, 0, 160, () => Band.drawHills(b, plan));
            enter(5, 0, -700, () => Cast.drawFoot(b, plan, s, t));
            enter(4, 0, 560, () => Cast.drawProfessor(b, plan, s, t));
            enter(6, 620, 0, () => Band.drawBand(b, plan, s, t));
            enter(8, 0, -500, () => Cast.drawEyes(b, plan, s, t, dt, s.still));
            const behind = s.playing === 'ufo'; if (gag && behind) gag();
            enter(9, -300, 0, () => Band.drawParade(b, plan, s, t));
            if (gag && !behind) gag();
            enter(3, 0, 120, () => Band.drawMoustache(b, plan, s, t));
            if (s.landed && motion && freeze === null && onThump) onThump(plan.foot.x * plan.u, plan.F * plan.u);

            const tint = DAY.map((c, i) => c.map((v, j) => P.mix(v, NIGHT[i][j], night))); light = [P.mix(1, .88, night), P.mix(1, .89, night), P.mix(1, 1, night)];
            gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height);
            const u = res.back.u, unit = canvas.width / plan.W;
            gl.useProgram(res.back.p); gl.disable(gl.BLEND); gl.bindVertexArray(res.empty);
            gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, res.grain); gl.uniform1i(u.uGrain, 0);
            gl.uniform2f(u.uRes, canvas.width, canvas.height); gl.uniform1f(u.uUnit, unit); gl.uniform1f(u.uTime, t); gl.uniform1f(u.uSweep, sweep); gl.uniform1f(u.uFloor, plan.F); gl.uniform1f(u.uSeed, 3.7);
            gl.uniform2f(u.uCentre, plan.centre[0], plan.centre[1]); gl.uniform4f(u.uMode, mode, next, lap, 0);
            gl.uniform3fv(u.uPink, tint[0]); gl.uniform3fv(u.uYellow, tint[1]); gl.uniform3fv(u.uBlue, tint[2]); gl.uniform3fv(u.uRed, tint[3]);
            gl.drawArrays(gl.TRIANGLES, 0, 3);

            const n = b.quads(), v = res.sprite.u;
            gl.useProgram(res.sprite.p); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            gl.bindVertexArray(res.vao); gl.bindBuffer(gl.ARRAY_BUFFER, res.buffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, b.data, 0, n * 4 * window.AuraPaperTheatreBrush.FLOATS);
            gl.bindTexture(gl.TEXTURE_2D, res.atlas); gl.uniform1i(v.uAtlas, 0); gl.uniform2f(v.uSize, plan.W, plan.H); gl.uniform3fv(v.uLight, light); gl.uniform1f(v.uTime, t);
            gl.drawElements(gl.TRIANGLES, n * 6, gl.UNSIGNED_SHORT, 0);
            gl.bindVertexArray(null);
            frames++; cost = cost * .9 + (performance.now() - begin) * .1;
        }

        // `rest` is the natural interval of the display, measured before the first picture. The quality only falls when frames take
        // clearly longer than both that interval and the wanted pace: a slow remote screen is no reason for a coarse picture.
        // A window is 90 frames, or five seconds where 90 frames would take longer: the slowest machines need relief soonest.
        function adjust(gap) {
            if (qualityLock !== null || document.hidden || gap > 900) return;
            gaps.push(gap); spent += gap; if (gaps.length < 90 && (spent < 5000 || gaps.length < 8)) return;
            const typical = gaps.sort((a, b) => a - b)[Math.floor(gaps.length * .6)]; gaps = []; spent = 0;
            if (typical > Math.max(1000 / level().fps, rest) * 1.45) { slow++; quick = 0; } else { slow = 0; quick++; }
            if (slow >= 2 && quality < QUALITY.length - 1) setLevel(quality + 1); else if (quick > 60 && quality > 0) setLevel(quality - 1);
        }
        function setLevel(value) { quality = value; slow = quick = 0; layout(); }
        function measureDisplay() {
            return new Promise(resolve => { const list = []; let previous = 0; const step = now => { if (previous) list.push(now - previous); previous = now; if (disposed || list.length >= 14) { list.sort((a, b) => a - b); rest = P.clamp(list[4] || rest, 4, 70); resolve(); } else requestAnimationFrame(step); }; requestAnimationFrame(step); window.setTimeout(resolve, 900); });
        }
        function tick(now) {
            raf = 0;
            if (disposed || paused || !ready || lost) return;
            const covered = readState().coverage > .985, gap = covered ? 1000 : 1000 / level().fps;
            if (now - last >= gap - 3) {
                if (last && !covered) adjust(now - last);
                last = now;
                try { draw(now); } catch (error) { noteError('paper theatre frame', error); ready = false; return; }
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
        function resize() {                                             // the canvas stretches at once, the plan follows when the size rests
            if (settle) clearTimeout(settle);
            settle = window.setTimeout(() => { settle = 0; if (disposed || !ready || lost) return; layout(); schedule(true); }, RESIZE_SETTLE_MS);
        }
        let hiddenAt = 0;
        function pause() { if (paused) return; paused = true; hiddenAt = performance.now(); halt(); }
        function resume() { if (!paused) return; paused = false; idle += performance.now() - hiddenAt; last = drawn = 0; schedule(true); }

        const inside = (box, x, y) => !!box && x >= box[0] && y >= box[1] && x <= box[0] + box[2] && y <= box[1] + box[3];
        function hit(x, y) {                                            // what lies on top is asked first
            for (const w of s.walkers) if (inside(w, x, y)) return 'walker' + w[4];
            for (const id of ['moustache', 'eye0', 'eye1', 'eye2', 'octopus', 'cow', 'foot', 'professor', 'giraffe', 'sky']) if (inside(s.boxes[id], x, y)) return id;
            return '';
        }
        function touch(px, py) {
            if (!ready) return '';
            const x = px / plan.u, y = py / plan.u, id = hit(x, y), t = clockNow(performance.now());
            if (!id) return '';
            if (id.startsWith('walker')) s.scared[id.slice(6)] = t;
            else if (id.startsWith('eye')) { const e = s.eyes[id.slice(3)]; if (e) { e.vx += (e.x - x) * 34 + 300; e.vy -= 760; } }
            else if (id === 'giraffe') s.at.cow = t;
            else { if (id === 'professor') { if (t - s.at.professor < 7.4) return id; s.count.professor++; } if (id === 'foot' && t - s.at.foot < 4) return id; s.at[id] = t; if (id === 'sky' && t - sweepAt > SWEEP) change(t); }
            return id;
        }

        canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); lost = true; ready = false; halt(); host.style.opacity = '0'; });
        canvas.addEventListener('webglcontextrestored', () => { lost = false; build().catch(error => noteError('paper theatre restore', error)); });
        (motion ? measureDisplay() : Promise.resolve()).then(build).catch(error => { noteError('paper theatre', error); host.remove(); });

        return {
            pause, resume, resize, touch,
            look(x, y) { if (plan) s.pointer = [x / plan.u, y / plan.u]; },
            leave() { s.pointer = null; },
            lendFoot() { if (ready) s.at.lent = clockNow(performance.now()); },
            thump() { if (ready) s.at.thump = clockNow(performance.now()); },
            setStatus(status) { s.unread = status.unread; s.online = status.online; schedule(true); },
            setHour(h) { hourOverride = h === null ? null : ((h % 24) + 24) % 24; schedule(true); },
            setFreeze(t) { freeze = t; reveal = 1; if (t === null) last = 0; schedule(true); },
            setOpening(k) { reveal = P.clamp(k, 0, 1); schedule(true); },
            setBackdrop(n) { mode = next = ((Math.round(n) % BACKDROPS) + BACKDROPS) % BACKDROPS; schedule(true); },
            setGag(name) { const index = Gags.names.indexOf(name); s.gag = index < 0 ? null : { index, at: clockNow(performance.now()) }; },
            setQuality(value) { qualityLock = value === null ? null : P.clamp(Math.round(value), 0, QUALITY.length - 1); if (ready) layout(); schedule(true); },
            inspect() {
                const hour = hourNow();
                return {
                    backend: 'webgl2', ready, lost, frames, hour: Math.round(hour * 100) / 100, night: Math.round(nightAt(hour) * 100) / 100, reveal: Math.round(reveal * 100) / 100, unread: s.unread, online: s.online, sky: s.sun ? 'sun' : 'moon',
                    backdrop: next, gag: s.playing || '', walkers: s.walkers.length, quality: qualityLock === null ? quality : qualityLock, frozen: freeze !== null, canvas: [canvas.width, canvas.height], costMs: Math.round(cost * 10) / 10, quads: brush ? brush.quads() : 0,
                    unit: plan ? Math.round(plan.u * 1000) / 1000 : 0, boxes: s.boxes, running: !!raf
                };
            },
            dispose() {
                disposed = true; halt(); if (settle) clearTimeout(settle); host.remove();
                const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
            }
        };
    }

    window.AuraPaperTheatre = Object.freeze({ create, nightAt, gags: Gags.names });
})();
