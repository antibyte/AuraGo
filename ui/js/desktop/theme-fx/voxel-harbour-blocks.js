(function () {
    'use strict';

    // Cubes of the Voxel World window effects on one canvas above the windows: a window is assembled from flying blocks,
    // crumbles onto the taskbar shelf when it closes and sheds crumbs while it is dragged hard. Plain ballistics in
    // pixels; the context is created with the first effect and the loop stops when the last cube has gone.

    const S = window.AuraVoxelHarbourShaders;
    const MAX = 420, STRIDE = 12;
    // Linear-looking sRGB colours; the fourth value is the shine (2 = metal).
    const TONES = {
        ivory: [.945, .895, .800, 1], stone: [.830, .755, .640, 1], brass: [.840, .620, .270, 2], teal: [.085, .375, .365, 1], leaf: [.330, .520, .190, 1], blossom: [.930, .520, .640, 1]
    };
    const FRAME = ['ivory', 'ivory', 'stone', 'ivory', 'stone', 'brass'], BODY = ['ivory', 'ivory', 'ivory', 'stone', 'teal', 'brass'];
    const pick = list => list[Math.floor(Math.random() * list.length)];
    const spread = v => (Math.random() * 2 - 1) * v;
    const ease = k => 1 - Math.pow(1 - k, 3);

    function create({ layer, size, floorAt, onLand, noteError }) {
        const canvas = document.createElement('canvas');
        canvas.className = 'vd-fx-voxel-blocks';
        canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;';
        layer.appendChild(canvas);
        let gl = null, res = null, dead = false, spawned = 0, landed = 0, raf = 0, last = 0, paused = false;
        let cubes = [];
        const data = new Float32Array(MAX * STRIDE);

        function context() {
            if (gl || dead) return !!gl;
            gl = canvas.getContext('webgl2', { alpha: true, antialias: true, depth: true, premultipliedAlpha: true });
            if (!gl) { dead = true; noteError('window blocks', new Error('WebGL2 is not available')); return false; }
            const p = gl.createProgram();
            for (const [type, source] of [[gl.VERTEX_SHADER, S.BLOCK_VS], [gl.FRAGMENT_SHADER, S.BLOCK]]) {
                const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(p, s);
                if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) noteError('window blocks', new Error(String(gl.getShaderInfoLog(s)).slice(0, 300)));
            }
            gl.linkProgram(p);
            if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { dead = true; gl = null; return false; }
            const vao = gl.createVertexArray(), buffer = gl.createBuffer();
            gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
            for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, STRIDE * 4, i * 16); gl.vertexAttribDivisor(i, 1); }
            res = { p, size: gl.getUniformLocation(p, 'uSize'), shade: gl.getUniformLocation(p, 'uShade'), tint: gl.getUniformLocation(p, 'uTint') };
            return true;
        }

        function add(cube) {
            if (cubes.length >= MAX) cubes.shift();
            cube.q = cube.q || [spread(1), spread(1), spread(1), 1];
            cube.w = cube.w || [spread(7), spread(7), spread(5)];
            cube.age = 0; cubes.push(cube); spawned++;
        }

        // Points along the frame, evenly spaced, with the share of the way around as order.
        function rim(rect, step) {
            const out = [], nx = Math.max(2, Math.round(rect.width / step)), ny = Math.max(2, Math.round(rect.height / step));
            for (let i = 0; i <= nx; i++) { out.push([rect.x + rect.width * i / nx, rect.y]); out.push([rect.x + rect.width * i / nx, rect.y + rect.height]); }
            for (let i = 1; i < ny; i++) { out.push([rect.x, rect.y + rect.height * i / ny]); out.push([rect.x + rect.width, rect.y + rect.height * i / ny]); }
            return out;
        }

        function assemble(rect) {
            const step = Math.max(17, (rect.width + rect.height) * 2 / 170), cx = rect.x + rect.width / 2, cy = rect.y + rect.height / 2;
            for (const [x, y] of rim(rect, step)) {
                const order = (x - rect.x) / rect.width * .45 + (1 - (y - rect.y) / rect.height) * .55, a = Math.atan2(y - cy, x - cx) + spread(.5), d = 90 + Math.random() * 190;
                add({
                    mode: 'fly', from: [x + Math.cos(a) * d, y + Math.sin(a) * d + 60, 60 + Math.random() * 220], to: [x, y, 0], delay: order * .26, life: .30 + Math.random() * .10,
                    size: step * (.62 + Math.random() * .22), tone: pick(FRAME)
                });
            }
            run();
        }

        function crumble(rect, velocity, amount) {
            const k = Math.min(1.25, amount || 1), nx = Math.round(Math.min(15, Math.max(6, rect.width / 62)) * k), ny = Math.round(Math.min(10, Math.max(4, rect.height / 58)) * k);
            const vx = Number(velocity && velocity.x) || 0, vy = Number(velocity && velocity.y) || 0, cx = rect.x + rect.width / 2;
            for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
                const x = rect.x + (i + .5 + spread(.3)) / nx * rect.width, y = rect.y + (j + .5 + spread(.3)) / ny * rect.height, edge = i === 0 || j === 0 || i === nx - 1 || j === ny - 1;
                add({
                    mode: 'fall', p: [x, y, spread(20)], v: [(x - cx) * .55 + spread(90) + vx * .2, -60 - Math.random() * 190 - (rect.y + rect.height - y) * .10 + vy * .2, 60 + Math.random() * 200],
                    delay: (1 - j / ny) * .06 + Math.random() * .05, life: 1.15 + Math.random() * .85, size: edge ? 11 + Math.random() * 9 : 14 + Math.random() * 15, tone: pick(edge ? FRAME : BODY)
                });
            }
            run();
        }

        function crumbs(points, velocity, tones) {
            for (const [x, y] of points) add({
                mode: 'fall', p: [x, y, 10], v: [spread(70) + (velocity ? velocity.x * .25 : 0), -40 - Math.random() * 150, 40 + Math.random() * 120],
                delay: 0, life: .75 + Math.random() * .6, size: 5 + Math.random() * 7, tone: pick(tones || FRAME)
            });
            run();
        }

        // A ring of blocks pops out of the frame and snaps back: maximise, snap and restore.
        function pulse(rect) {
            const cx = rect.x + rect.width / 2, cy = rect.y + rect.height / 2;
            for (const [x, y] of rim(rect, Math.max(30, (rect.width + rect.height) / 45))) {
                const l = Math.hypot(x - cx, y - cy) || 1;
                add({ mode: 'pop', to: [x, y, 0], out: [-(x - cx) / l * 26, -(y - cy) / l * 26], delay: Math.random() * .05, life: .34, size: 9 + Math.random() * 6, tone: pick(FRAME) });
            }
            run();
        }

        function step(dt) {
            const { height } = size();
            let hits = 0, hitX = 0, power = 0;
            cubes = cubes.filter(c => {
                c.age += dt;
                const t = c.age - c.delay;
                if (t < 0) { c.a = 0; c.p = c.p || c.from.slice(); return true; }
                if (c.mode === 'fly') {
                    const k = Math.min(1, t / c.life), e = ease(k), left = 1 - e;
                    c.p = [c.from[0] + (c.to[0] - c.from[0]) * e, c.from[1] + (c.to[1] - c.from[1]) * e - Math.sin(k * Math.PI) * 26, c.from[2] * left];
                    c.turn = left * 2.4; c.a = Math.min(1, k * 5) * (1 - Math.max(0, Math.min(1, (t - c.life - .05) / .16)));
                    if (k >= 1 && !c.down) { c.down = true; hits++; hitX += c.p[0]; power = Math.max(power, .35); }
                    return t < c.life + .21;
                }
                if (c.mode === 'pop') {
                    const k = Math.min(1, t / c.life), o = Math.sin(k * Math.PI);
                    c.p = [c.to[0] - c.out[0] * o, c.to[1] - c.out[1] * o, o * 60]; c.turn = o * .9; c.a = Math.min(1, o * 2.5);
                    return k < 1;
                }
                c.v[1] += 1750 * dt; for (let i = 0; i < 3; i++) c.p[i] += c.v[i] * dt;
                const floor = floorAt(c.p[0]) - c.size / 2;
                if (c.p[1] > floor && c.v[1] > 0 && c.p[1] < floor + 90) {
                    if (c.v[1] > 240) { hits++; hitX += c.p[0]; power = Math.max(power, Math.min(1, c.v[1] / 1300)); }
                    c.p[1] = floor; c.v[1] *= -.34; c.v[0] *= .62; c.v[2] *= .5; c.w = c.w.map(v => v * .55); landed++;
                    if (Math.abs(c.v[1]) < 60) { c.v[1] = 0; c.rest = true; }
                }
                c.spin = true; c.a = Math.min(1, Math.max(0, (c.life - t) / .28));
                return t < c.life && c.p[1] < height + 60;
            });
            for (const c of cubes) {
                if (!c.spin) continue;                                      // free fall keeps turning; first order is enough here
                const [x, y, z, w] = c.q, [a, b, d] = c.w, h = dt * .5;
                c.q = [x + h * (a * w + b * z - d * y), y + h * (b * w + d * x - a * z), z + h * (d * w + a * y - b * x), w - h * (a * x + b * y + d * z)];
            }
            if (hits && onLand) onLand(power, hitX / hits, hits);
        }

        function draw() {
            const { width, height } = size(), ratio = Math.min(window.devicePixelRatio || 1, 2), w = Math.max(1, Math.round(width * ratio)), h = Math.max(1, Math.round(height * ratio));
            if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
            let n = 0;
            for (const c of cubes) {
                if (!c.a || !c.p) continue;
                let q = c.q;
                if (!c.spin) { const l = Math.hypot(q[0], q[1], q[2]) || 1, s = Math.sin(c.turn / 2) / l; q = [q[0] * s, q[1] * s, q[2] * s, Math.cos(c.turn / 2)]; }
                const l = Math.hypot(...q) || 1, tone = TONES[c.tone], edge = c.size * (.35 + .65 * c.a);
                data.set([c.p[0], c.p[1], c.p[2], edge, q[0] / l, q[1] / l, q[2] / l, q[3] / l, tone[0], tone[1], tone[2], tone[3] > 1 ? 2 : Math.min(.999, c.a * 1.6)], n * STRIDE); n++;
            }
            gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            if (!n) return;
            gl.useProgram(res.p); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data.subarray(0, n * STRIDE));
            gl.uniform2f(res.size, width, height); gl.uniform3f(res.tint, 1, .985, .95);
            gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            gl.disable(gl.DEPTH_TEST); gl.uniform1f(res.shade, 1); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n);
            gl.enable(gl.DEPTH_TEST); gl.uniform1f(res.shade, 0); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, n);
        }

        function frame(now) {
            raf = 0;
            if (dead || paused) return;
            const dt = Math.min(.034, last ? (now - last) / 1000 : .016); last = now;
            step(dt); draw();
            if (cubes.length) raf = requestAnimationFrame(frame); else last = 0;
        }
        function run() { if (!raf && !paused && context()) raf = requestAnimationFrame(frame); }

        return {
            assemble, crumble, crumbs, pulse,
            pause() { paused = true; if (raf) cancelAnimationFrame(raf); raf = 0; last = 0; },
            resume() { paused = false; if (cubes.length) run(); },
            inspect() {
                return {
                    count: cubes.length, spawned, landed, running: !!raf, ready: !!gl, tones: [...new Set(cubes.map(c => c.tone))].slice(0, 4),
                    samples: cubes.filter(c => c.p).slice(0, 4).map(c => ({ x: Math.round(c.p[0]), y: Math.round(c.p[1]), z: Math.round(c.p[2]), age: Math.round(c.age * 100) / 100 }))
                };
            },
            dispose() {
                dead = true; if (raf) cancelAnimationFrame(raf); raf = 0; cubes = []; canvas.remove();
                const lose = gl && gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
            }
        };
    }

    window.AuraVoxelHarbourBlocks = { create, max: MAX };
})();
