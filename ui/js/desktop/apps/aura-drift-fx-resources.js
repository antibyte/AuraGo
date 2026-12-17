/* Aura Drift - FX atlas and shader resources. Each FX instance owns its returned texture. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const rnd = Math.random, TAU = Math.PI * 2;
    /* Frames 0-15 are cells of the canvas atlas. Frames 16+ are procedural: the particle shader builds
       them from the noise texture (billowing smoke, grainy dust, powder, spray mist, eroding fire, spark streaks). */
    const F = { PUFF: 0, SPARK: 1, FLAME: 2, FEATHER: 3, CONFETTI: 4, RING: 5, SHARD: 6, DROP: 7, STAR: 8, BOLT: 9, HEX: 10, LEAF: 11, PUFF2: 12, GLOW: 13, STREAK: 14, DOT: 15,
        SMOKE: 16, DUST: 17, POWDER: 18, MIST: 19, FIRE: 20, STRK: 21 };

    /* Each texture faces right, with one trail on either side of the car. */
    AD.surfacePrintCanvas = function (kind) {
        const canvas = document.createElement('canvas');
        canvas.width = 256; canvas.height = 128;
        const c = canvas.getContext('2d');
        c.translate(0, 64);
        for (const side of [-1, 1]) {
            c.save(); c.scale(1, side);
            if (kind === 'wake') {
                const foam = c.createLinearGradient(8, 0, 242, 0);
                foam.addColorStop(0, '#82cddd00'); foam.addColorStop(.38, '#b8e8f29c');
                foam.addColorStop(.75, '#f1ffffe8'); foam.addColorStop(1, '#daf7ff00');
                c.fillStyle = foam; c.beginPath(); c.moveTo(8, 60);
                c.bezierCurveTo(83, 55, 150, 49, 242, 23);
                c.bezierCurveTo(174, 51, 100, 59, 8, 60); c.fill();
                c.strokeStyle = foam; c.lineWidth = 1.6; c.beginPath();
                c.moveTo(25, 48); c.bezierCurveTo(78, 48, 142, 42, 196, 29); c.stroke();
                for (let i = 0; i < 9; i++) {
                    c.beginPath(); c.ellipse(40 + i * 16, 60 - i * 2.6 + Math.sin(i * 3) * 3, 3.5, 1.2, -.24, 0, TAU); c.fill();
                }
            } else {
                const gold = kind === 'amber', rgb = gold ? '255,154,38' : '44,199,255';
                c.translate(0, 13);
                c.save(); c.translate(167, 18); c.scale(105, 21);
                const halo = c.createRadialGradient(0, 0, 0, 0, 0, 1);
                halo.addColorStop(0, 'rgba(' + rgb + ',.72)'); halo.addColorStop(.45, 'rgba(' + rgb + ',.26)');
                halo.addColorStop(1, 'rgba(' + rgb + ',0)'); c.fillStyle = halo; c.fillRect(-1,-1,2,2); c.restore();
                const core = c.createLinearGradient(8, 0, 250, 0);
                core.addColorStop(0, 'rgba(' + rgb + ',0)'); core.addColorStop(.5, 'rgba(' + rgb + ',.66)');
                core.addColorStop(.85, gold ? '#fff1bd' : '#c9faff'); core.addColorStop(1, 'rgba(' + rgb + ',0)');
                c.fillStyle = core; c.beginPath(); c.moveTo(7, 23);
                c.quadraticCurveTo(133, 19, 243, 11); c.quadraticCurveTo(218, 29, 7, 23); c.fill();
            }
            c.restore();
        }
        return canvas;
    };

    /* One attached pool of exhaust light and four world-anchored crests, shared by both views. */
    AD.createSurfacePrints = function () {
        const marks = Array.from({length: 5}, (_, i) => ({kind: i ? 'wake' : 'cyan', alpha: 0, born: -Infinity}));
        let previousRace, previousTime = 0, nextWake = 1, lastWake = -Infinity;
        return { marks, update(race, reduced) {
            const t = race.time, dt = Math.min(.1, Math.max(0, t - previousTime));
            const v = race.cars[0].v, lamp = marks[0];
            if (race !== previousRace || t < previousTime || reduced || race.state !== 'running' || v.out) {
                for (const m of marks) { m.alpha = 0; m.born = -Infinity; }
                lastWake = -Infinity;
            }
            previousRace = race; previousTime = t;
            if (reduced || race.state !== 'running' || v.out) return;
            const speed = Math.max(0, v.vx), cp = Math.cos(v.psi), sp = Math.sin(v.psi);
            const tail = v.car.radius, wet = race.conditions?.state.wetness || 0;
            const boost = speed > 6 && (v.boost || v.overdrive > 0 || (v.burst > 0 && v.burstPower > 1));
            const light = boost ? .50 + .23 * wet + .12 * Math.min(1, speed / 45) : 0;
            lamp.alpha += (light - lamp.alpha) * (1 - Math.exp(-dt * (boost ? 32 : 15)));
            if (v.airborne || lamp.alpha < .008) lamp.alpha = 0;
            if (lamp.alpha) {
                if (boost) lamp.kind = v.overdrive > 0 ? 'amber' : 'cyan';
                lamp.length = 3.2 + Math.min(6.8, speed * .12);
                lamp.width = tail * 1.8;
                const offset = tail + lamp.length * .45;
                lamp.x = v.x - cp * offset; lamp.y = v.y - sp * offset; lamp.angle = v.psi;
            }
            if (!v.airborne && v.planing > .10 && speed > 15 && t - lastWake >= .115) {
                const axle = {x: v.x - cp * tail, y: v.y - sp * tail};
                const sample = AD.sampleTrack(race.track, axle.x, axle.y);
                lastWake = t;
                if (AD.drivingSurface(race.track, sample, axle, race.conditions?.state).puddle > .025) {
                    const m = marks[nextWake]; nextWake = nextWake % 4 + 1;
                    m.x = axle.x; m.y = axle.y; m.angle = v.psi;
                    m.strength = Math.min(1, v.planing); m.born = t;
                }
            }
            for (let i = 1; i < marks.length; i++) {
                const m = marks[i], age = (t - m.born) / .46;
                if (age >= 1) { m.alpha = 0; continue; }
                m.alpha = (.38 + .57 * m.strength) * (1 - age) ** 1.3;
                m.width = tail * 1.4 + age * (3.2 + 3.8 * m.strength);
                m.length = 3.2 + age * 4;
            }
        } };
    };

    function buildAtlas(T) {
        const S = 512, C = 128;
        const cv = document.createElement('canvas');
        cv.width = cv.height = S;
        const g = cv.getContext('2d');
        const cell = (i, fn) => {
            g.save();
            g.translate((i % 4) * C + C / 2, Math.floor(i / 4) * C + C / 2);
            g.beginPath(); g.rect(-C / 2, -C / 2, C, C); g.clip();
            fn();
            g.restore();
        };
        const blob = (x, y, r, a, shade) => {
            const c = shade | 0, gr = g.createRadialGradient(x, y, 0, x, y, r);
            gr.addColorStop(0, 'rgba(' + c + ',' + c + ',' + c + ',' + a + ')');
            gr.addColorStop(1, 'rgba(' + c + ',' + c + ',' + c + ',0)');
            g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
        };
        /* Radial mask: the soft-particle alpha falloff that keeps every sprite edge invisible. */
        const mask = (r0, r1) => {
            g.globalCompositeOperation = 'destination-in';
            const gr = g.createRadialGradient(0, 0, r0, 0, 0, r1);
            gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
            g.fillStyle = gr; g.fillRect(-C / 2, -C / 2, C, C);
            g.globalCompositeOperation = 'source-over';
        };
        const poly = (pts, open) => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); if (!open) g.closePath(); };
        const puff = (n, spread, rmin, rmax, a) => {
            for (let k = 0; k < n; k++) { const an = rnd() * TAU, d = Math.sqrt(rnd()) * spread; blob(Math.cos(an) * d, Math.sin(an) * d * 0.9, rmin + rnd() * (rmax - rmin), a, 95 + rnd() * 160); }
        };
        cell(F.PUFF, () => { puff(22, 26, 18, 34, 0.5); mask(22, 60); });
        cell(F.PUFF2, () => { puff(26, 30, 14, 28, 0.45); g.save(); g.scale(1.25, 0.8); puff(8, 18, 16, 26, 0.4); g.restore(); mask(20, 61); });
        cell(F.SPARK, () => { g.save(); g.scale(1, 0.2); blob(0, 0, 60, 1, 255); blob(0, 0, 30, 1, 255); g.restore(); blob(0, 0, 11, 1, 255); });
        cell(F.FLAME, () => { blob(0, 0, 56, 0.5, 255); blob(0, 0, 34, 0.75, 255); blob(0, 0, 16, 1, 255); puff(7, 20, 12, 22, 0.55); mask(26, 60); });
        cell(F.FEATHER, () => {
            g.fillStyle = '#fff'; g.beginPath(); g.moveTo(-52, 0); g.quadraticCurveTo(-8, -28, 52, -4); g.quadraticCurveTo(12, 24, -52, 0); g.fill();
            g.strokeStyle = 'rgb(150,150,150)'; g.lineWidth = 3; g.beginPath(); g.moveTo(-54, 1); g.lineTo(50, -3); g.stroke();
            g.lineWidth = 2; g.strokeStyle = 'rgb(205,205,205)';
            for (let k = -3; k <= 4; k++) { g.beginPath(); g.moveTo(k * 11, -1); g.lineTo(k * 11 + 14, -13 + Math.abs(k)); g.moveTo(k * 11, 0); g.lineTo(k * 11 + 14, 11 - Math.abs(k)); g.stroke(); }
        });
        cell(F.CONFETTI, () => { g.fillStyle = '#fff'; g.fillRect(-26, -15, 52, 15); g.fillStyle = 'rgb(205,205,205)'; g.fillRect(-26, 0, 52, 15); });
        const radial = (r, stops) => {
            const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
            for (const st of stops) gr.addColorStop(st[0], 'rgba(255,255,255,' + st[1] + ')');
            g.fillStyle = gr; g.fillRect(-64, -64, 128, 128);
        };
        cell(F.RING, () => radial(62, [[0, 0.03], [0.66, 0.08], [0.8, 1], [0.9, 0.45], [1, 0]]));
        cell(F.SHARD, () => {
            const lg = g.createLinearGradient(-40, -40, 40, 40);
            lg.addColorStop(0, '#fff'); lg.addColorStop(1, 'rgb(120,120,120)'); g.fillStyle = lg; poly([[-42, 8], [-10, -40], [36, -20], [46, 16], [6, 42]]); g.fill();
            g.fillStyle = 'rgba(255,255,255,0.8)'; poly([[-10, -40], [36, -20], [4, 0]]); g.fill();
        });
        cell(F.DROP, () => { radial(44, [[0, 1], [0.7, 0.9], [1, 0]]); blob(-12, -12, 14, 1, 255); });
        cell(F.STAR, () => {
            blob(0, 0, 62, 0.5, 255);
            const pts = [];
            for (let k = 0; k < 10; k++) { const r = k % 2 ? 22 : 52, a = -Math.PI / 2 + k * Math.PI / 5; pts.push([Math.cos(a) * r, Math.sin(a) * r]); }
            g.fillStyle = '#fff'; poly(pts); g.fill();
        });
        cell(F.BOLT, () => {
            const pts = [[-56, -6], [-30, 10], [-14, -12], [6, 12], [24, -10], [56, 8]];
            g.lineJoin = 'round';
            g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 16; poly(pts, true); g.stroke();
            g.strokeStyle = '#fff'; g.lineWidth = 6; poly(pts, true); g.stroke();
        });
        cell(F.HEX, () => {
            const pts = []; for (let k = 0; k < 6; k++) pts.push([Math.cos(k * Math.PI / 3) * 52, Math.sin(k * Math.PI / 3) * 52]);
            g.fillStyle = 'rgba(255,255,255,0.16)'; poly(pts); g.fill();
            g.strokeStyle = '#fff'; g.lineWidth = 8; poly(pts); g.stroke();
        });
        cell(F.LEAF, () => {
            g.fillStyle = '#fff'; g.beginPath(); g.moveTo(-50, 0); g.quadraticCurveTo(0, -34, 50, 0); g.quadraticCurveTo(0, 34, -50, 0); g.fill();
            g.strokeStyle = 'rgb(160,160,160)'; g.lineWidth = 3; poly([[-50, 0], [46, 0]], true); g.stroke();
        });
        cell(F.GLOW, () => radial(62, [[0, 1], [0.2, 0.6], [0.5, 0.16], [1, 0]]));
        cell(F.STREAK, () => { g.save(); g.scale(1, 0.09); blob(0, 0, 62, 1, 255); blob(0, 0, 40, 1, 255); g.restore(); });
        cell(F.DOT, () => radial(42, [[0, 1], [0.8, 1], [1, 0]]));
        const tex = new T.CanvasTexture(cv);
        tex.generateMipmaps = false;
        tex.minFilter = T.LinearFilter; tex.magFilter = T.LinearFilter;
        tex.needsUpdate = true;
        return tex;
    }

    /* Tileable noise for every procedural effect: R = billow height, G/B = its gradient (a free bump normal),
       A = cellular billow. Built once per FX instance; the smoke, dust, fire, nitro and skid shaders all sample it. */
    function buildNoise(T) {
        const N = 256, data = new Uint8Array(N * N * 4), h = new Float32Array(N * N);
        const hash = (x, y, s) => {
            let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) | 0;
            n = Math.imul(n ^ (n >>> 13), 1274126177); n ^= n >>> 16;
            return (n >>> 0) / 4294967296;
        };
        const quint = t => t * t * t * (t * (t * 6 - 15) + 10);
        const vnoise = (x, y, per, s) => {
            const xi = Math.floor(x), yi = Math.floor(y), fx = quint(x - xi), fy = quint(y - yi);
            const x0 = ((xi % per) + per) % per, x1 = (x0 + 1) % per, y0 = ((yi % per) + per) % per, y1 = (y0 + 1) % per;
            const a = hash(x0, y0, s), b = hash(x1, y0, s), c = hash(x0, y1, s), d = hash(x1, y1, s);
            return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
        };
        let lo = 1e9, hi = -1e9;
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
            let sum = 0, amp = 0.5, per = 4;
            for (let o = 0; o < 5; o++, amp *= 0.5, per *= 2) sum += amp * vnoise(i / N * per, j / N * per, per, 11 + o);
            h[j * N + i] = sum; if (sum < lo) lo = sum; if (sum > hi) hi = sum;
        }
        const span = 1 / (hi - lo);
        for (let k = 0; k < h.length; k++) h[k] = (h[k] - lo) * span;
        const worley = (u, v, per, s) => {
            const xi = Math.floor(u), yi = Math.floor(v);
            let best = 9;
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
                const cx = xi + dx, cy = yi + dy, wx = ((cx % per) + per) % per, wy = ((cy % per) + per) % per;
                const px = cx + hash(wx, wy, s), py = cy + hash(wx, wy, s + 5);
                const d = (px - u) * (px - u) + (py - v) * (py - v);
                if (d < best) best = d;
            }
            return Math.sqrt(best);
        };
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
            const k = j * N + i, o = k * 4;
            const l = h[j * N + ((i + N - 1) % N)], r = h[j * N + ((i + 1) % N)], d = h[((j + N - 1) % N) * N + i], u = h[((j + 1) % N) * N + i];
            const bil = 1 - Math.min(1, worley(i / N * 7, j / N * 7, 7, 3) * 1.15), bil2 = 1 - Math.min(1, worley(i / N * 15, j / N * 15, 15, 9) * 1.1);
            data[o] = Math.round(h[k] * 255);
            data[o + 1] = Math.max(0, Math.min(255, Math.round(128 + (r - l) * 8 * 127)));
            data[o + 2] = Math.max(0, Math.min(255, Math.round(128 + (u - d) * 8 * 127)));
            data[o + 3] = Math.round((bil * 0.62 + bil2 * 0.38) * 255);
        }
        const tex = new T.DataTexture(data, N, N, T.RGBAFormat, T.UnsignedByteType);
        tex.wrapS = tex.wrapT = T.RepeatWrapping;
        tex.minFilter = T.LinearMipmapLinearFilter; tex.magFilter = T.LinearFilter;
        tex.generateMipmaps = true; tex.needsUpdate = true;
        return tex;
    }

    /* One particle shader serves the old atlas cells (frames 0-15) and the procedural classes (16+):
       1 smoke, 2 dust, 3 powder, 4 spray mist, 5 fire, 6 spark streak. Every texture read happens before any
       branch or discard, so no gradient instruction ends up in divergent flow. */
    const PARTICLE_VS = [
        'attribute vec4 aPos; attribute vec4 aColor; attribute vec4 aMisc; attribute vec3 aVel; attribute vec4 aExtra;',
        'uniform vec3 uSunDir; uniform vec4 uPlayer;',
        'varying vec2 vUv; varying vec2 vQ; varying vec4 vCol; varying float vLit; varying vec3 vL; varying float vDepth; varying float vSz;',
        'varying vec4 vX; varying float vCls;',
        'void main() {',
        '  float fr = aMisc.y; float cls = fr < 15.5 ? 0.0 : fr - 15.0;',
        '  vec4 mv = viewMatrix * vec4(aPos.xyz, 1.0);',
        '  float hs = aPos.w * 0.5; vec2 q = position.xy; vec2 off;',
        '  float c = cos(aMisc.x), s = sin(aMisc.x);',
        '  if (aMisc.z > 0.0) {',
        '    vec3 vv = (viewMatrix * vec4(aVel, 0.0)).xyz; float l = length(vv.xy);',
        '    vec2 d = l > 0.001 ? vv.xy / l : vec2(1.0, 0.0);',
        '    float sk = (cls > 5.5 && cls < 6.5) ? 1.15 : 1.0;',
        '    off = (d * q.x * (1.0 + aMisc.z * min(l * 0.09 * sk, 5.0 * sk)) + vec2(-d.y, d.x) * q.y) * hs;',
        '  } else off = vec2(c * q.x - s * q.y, s * q.x + c * q.y) * hs;',
        '  mv.xy += off;',
        '  float wy = aPos.y + dot(viewMatrix[1].xyz, vec3(off, 0.0));',
        '  float fade = 1.0;',
        '  if (cls > 0.5 && cls < 4.5) {',
        /* Smoke thins out near the camera and behind the player car, so it never hides the road. */
        '    float dc = distance(cameraPosition, aPos.xyz);',
        '    float bh = dot(aPos.xz - uPlayer.xy, uPlayer.zw);',
        '    fade = smoothstep(1.5, 5.5 + aPos.w, dc);',
        '    fade *= 1.0 - 0.45 * smoothstep(0.5, 3.5, -bh) * (1.0 - smoothstep(9.0, 20.0, dc));',
        '  }',
        '  vec3 L = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);',
        '  vL = vec3(c * L.x + s * L.y, -s * L.x + c * L.y, L.z);',
        '  vQ = q; vCol = aColor; vLit = aMisc.w; vDepth = -mv.z; vSz = aPos.w; vCls = cls;',
        '  vX = vec4(aExtra.x, aExtra.y, wy - aExtra.z, fade);',
        '  float af = cls > 0.5 ? 13.0 : fr;',
        '  vUv = (vec2(mod(af, 4.0), 3.0 - floor(af / 4.0)) + q * 0.5 + 0.5) / 4.0; gl_Position = projectionMatrix * mv;',
        '}'
    ].join('\n');
    const PARTICLE_FS = [
        'uniform sampler2D uMap; uniform sampler2D uNoise; uniform vec3 uSunCol; uniform vec3 uAmb; uniform vec3 uFog; uniform vec2 uFogR; uniform float uAdd; uniform float uTime;',
        'varying vec2 vUv; varying vec2 vQ; varying vec4 vCol; varying float vLit; varying vec3 vL; varying float vDepth; varying float vSz;',
        'varying vec4 vX; varying float vCls;',
        'void main() {',
        '  vec4 tx = texture2D(uMap, vUv);',
        '  float tt = vX.x; float cls = vCls;',
        '  vec2 so = vec2(vX.y * 13.37, fract(vX.y * 7.77) * 11.0);',
        '  vec2 dr = vec2(uTime * 0.03, -tt * 0.25);',
        '  vec4 n0 = texture2D(uNoise, vQ * 0.3 + so + dr);',
        '  vec2 wp = (n0.gb - 0.5) * 0.8;',
        '  vec4 n1 = texture2D(uNoise, vQ * 0.55 + wp * 0.6 + so.yx + dr * 1.7);',
        '  vec4 n2 = texture2D(uNoise, vQ * 1.35 + wp * 1.2 + so * 1.7 - dr * 2.3);',
        '  float r2 = dot(vQ, vQ); float r = sqrt(r2);',
        '  float depthFade = smoothstep(vSz * 0.35, vSz * 1.3 + 1.0, vDepth);',
        '  float a = 0.0; vec3 col = vCol.rgb;',
        '  if (cls < 0.5) {',
        '    a = tx.a * vCol.a * depthFade;',
        '    if (vLit > 0.5) {',
        '      vec3 n = normalize(vec3(vQ, sqrt(max(0.0, 1.0 - r2)) * 0.9 + 0.1));',
        '      float d = clamp(dot(n, normalize(vL)) * 0.5 + 0.5, 0.0, 1.0);',
        '      col *= (uAmb + uSunCol * d * d) * (0.62 + 0.45 * tx.r);',
        '    } else if (uAdd < 0.5) col *= 0.7 + 0.3 * tx.r;',
        '  } else if (cls < 4.5) {',
        /* Smoke / dust / powder / mist: a soft disc eroded by warped noise, lit with the bump normal baked into the noise. */
        '    float sm = smoothstep(vSz * 0.5 + 0.8, vSz * 1.4 + 3.0, vDepth);',
        '    float base = 1.0 - smoothstep(0.18, 1.0, r);',
        '    float n = n1.r * 0.6 + n2.r * 0.4;',
        '    float kk = cls < 1.5 ? 1.25 : (cls < 2.5 ? 1.5 : (cls < 3.5 ? 0.9 : 0.6));',
        '    float field = base * 1.3 + (n - 0.5) * kk - 0.15 - tt * 0.45;',
        '    float dens = smoothstep(0.0, cls < 2.5 ? 0.42 : 0.6, field);',
        '    if (cls > 1.5 && cls < 2.5) dens *= 0.55 + 0.9 * n2.a;',
        '    if (cls > 2.5 && cls < 3.5) dens *= 0.75 + 0.5 * n1.a;',
        '    float hf = smoothstep(0.0, vSz * 0.28 + 0.05, vX.z);',
        '    a = dens * vCol.a * sm * vX.w * hf;',
        '    vec2 gq = ((n1.gb - 0.5) * 0.65 + (n2.gb - 0.5) * 0.35) * 2.0;',
        '    vec3 nr = normalize(vec3(vQ * 0.85 + gq * 1.6, sqrt(max(0.0, 1.0 - r2)) * 0.8 + 0.25));',
        '    vec3 ld = normalize(vL);',
        '    float dl = clamp(dot(nr, ld) * 0.5 + 0.5, 0.0, 1.0);',
        '    float back = clamp(-ld.z, 0.0, 1.0);',
        '    float rim = pow(1.0 - clamp(nr.z, 0.0, 1.0), 2.0) * back;',
        '    vec3 lit = uAmb * (1.1 + 0.4 * n) + uSunCol * dl * dl * 1.05 + uSunCol * rim * 0.7;',
        '    lit *= 1.0 - 0.22 * clamp(dens * (1.0 - r), 0.0, 1.0) * (1.0 - dl);',
        '    col = vLit > 0.5 ? vCol.rgb * lit * (0.82 + 0.3 * n) : vCol.rgb * (0.78 + 0.35 * n);',
        '  } else if (cls < 5.5) {',
        /* Fire: the field erodes as the particle ages; the thick middle burns hot, the eroded rim turns dark. */
        '    float base = 1.0 - smoothstep(0.1, 1.0, r);',
        '    float n = n1.r * 0.55 + n2.r * 0.45;',
        '    float field = base * 1.35 + (n - 0.5) * 1.15 - 0.08 - tt * 0.35;',
        '    float dens = smoothstep(0.0, 0.5, field);',
        '    float heat = clamp(field * 0.9 + (n2.a - 0.5) * 0.4, 0.0, 1.0);',
        '    col = vCol.rgb * (0.45 + 1.05 * heat) + vec3(1.0, 0.7, 0.32) * pow(heat, 3.0) * 0.55 * (1.0 - tt);',
        '    a = dens * vCol.a * (0.4 + 0.6 * depthFade);',
        '  } else {',
        /* Spark streak: a tapered line whose head burns white-hot and whose tail takes the cooler colour. */
        '    float along = vQ.x * 0.5 + 0.5;',
        '    float wdt = abs(vQ.y) / (0.05 + 0.14 * along);',
        '    float line = (1.0 - smoothstep(0.0, 1.0, wdt)) * pow(along, 1.3);',
        '    float head = exp(-pow((vQ.x - 0.82) * 4.5, 2.0)) * (1.0 - smoothstep(0.0, 1.0, abs(vQ.y) * 5.0));',
        '    col = mix(vCol.rgb, vec3(2.4, 2.1, 1.7), smoothstep(0.45, 1.0, along) * 0.85);',
        '    a = clamp(line + head, 0.0, 1.0) * vCol.a * depthFade;',
        '  }',
        '  float f = smoothstep(uFogR.x, uFogR.y, vDepth);',
        '  if (a < 0.003) discard;',
        '  if (uAdd > 0.5) a *= 1.0 - f; else col = mix(col, uFog, f);',
        '  gl_FragColor = vec4(col, a);',
        '#include <tonemapping_fragment>',
        '#include <colorspace_fragment>',
        '}'
    ].join('\n');
    /* Nitro jet: one ribbon per exhaust. Blue core, shock diamonds, orange turbulence streaming off the tip. */
    const JET_VS = [
        'attribute float aKind; uniform vec3 uA; uniform vec3 uB; uniform float uW; varying vec2 vUv;',
        'void main() {',
        '  float t = position.x * 0.5 + 0.5; vec3 p = mix(uA, uB, t); vec3 ax = uB - uA;',
        '  vec3 side = aKind < 0.5 ? cross(ax, cameraPosition - p) : cross(ax, vec3(0.0, 1.0, 0.0));',
        '  side = normalize(side + vec3(0.000001, 0.0, 0.0));',
        '  p += side * position.y * uW; vUv = vec2(t, position.y);',
        '  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);',
        '}'
    ].join('\n');
    const JET_FS = [
        'uniform sampler2D uNoise; uniform vec3 uCore; uniform vec3 uOuter; uniform vec3 uEnd; uniform float uAlpha; uniform float uTime; uniform float uSeed; uniform float uShock;',
        'varying vec2 vUv;',
        'void main() {',
        '  float t = clamp(vUv.x, 0.0, 1.0); float y = clamp(vUv.y, -1.0, 1.0);',
        '  vec2 nu = vec2(t * 1.3 - uTime * 2.6 + uSeed, y * 0.35 + uSeed * 0.37);',
        '  float n1 = texture2D(uNoise, nu).r;',
        '  float n2 = texture2D(uNoise, nu * vec2(2.3, 2.1) + vec2(-uTime * 4.9, 0.37)).r;',
        '  float turb = n1 * 0.6 + n2 * 0.4;',
        '  float env = pow(max(1.0 - t, 0.0), 0.75) * (0.55 + 0.45 * smoothstep(0.0, 0.12, t));',
        '  float d = abs(y) / max(env, 0.02);',
        '  float tip = 1.0 - smoothstep(0.55, 1.0, t + (turb - 0.5) * 0.35);',
        '  float outer = (1.0 - smoothstep(0.55, 1.0, d + (turb - 0.5) * 0.8 * (0.3 + t))) * tip;',
        '  float inner = (1.0 - smoothstep(0.0, 0.66, d + (turb - 0.5) * 0.25)) * (1.0 - smoothstep(0.2, 0.78, t + (turb - 0.5) * 0.2));',
        '  float dia = pow(max(0.0, sin(t * 21.0 - 0.6)), 4.0) * (1.0 - smoothstep(0.0, 0.8, d * 1.4)) * (1.0 - smoothstep(0.1, 0.75, t)) * uShock;',
        '  vec3 col = mix(uOuter, uEnd, smoothstep(0.1, 0.9, t)) * outer * (0.7 + 0.6 * turb);',
        '  col = mix(col, uCore * 1.5, inner * 0.9) + mix(uCore, vec3(1.8), 0.6) * dia * 1.3;',
        '  float a = clamp(outer * 0.9 * (1.0 - 0.45 * t) + inner + dia, 0.0, 1.0) * uAlpha * smoothstep(0.0, 0.03, t);',
        '  if (a < 0.003) discard;',
        '  gl_FragColor = vec4(col, a);',
        '#include <tonemapping_fragment>',
        '#include <colorspace_fragment>',
        '}'
    ].join('\n');
    /* Skid marks: u across the print, running distance along it. */
    const SKID_VS = [
        'attribute vec4 color; attribute vec2 aSk; varying vec4 vColor; varying vec2 vSk; varying float vDepth;',
        'void main() {',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  vColor = color; vSk = aSk; vDepth = -mv.z; gl_Position = projectionMatrix * mv;',
        '}'
    ].join('\n');
    const SKID_FS = [
        'uniform sampler2D uNoise; uniform vec3 uFog; uniform vec2 uFogR; varying vec4 vColor; varying vec2 vSk; varying float vDepth;',
        'void main() {',
        '  float u = vSk.x;',
        '  vec4 n = texture2D(uNoise, vec2(u * 0.7 + 0.13, vSk.y * 0.045));',
        '  vec4 m = texture2D(uNoise, vec2(u * 2.3, vSk.y * 0.31 + 0.5));',
        '  float rag = n.r - 0.5;',
        '  float edge = smoothstep(0.0, 0.22, u + rag * 0.18) * smoothstep(0.0, 0.22, 1.0 - u + rag * 0.18);',
        '  float groove = 0.8 + 0.2 * sin(u * 25.0 + n.r * 4.0);',
        '  float pat = clamp(0.66 + 1.1 * (m.r * 0.55 + n.a * 0.45 - 0.35), 0.0, 1.0);',
        '  float a = clamp(vColor.a * edge * groove * pat * 1.2, 0.0, 1.0);',
        '  if (a < 0.004) discard;',
        '  float f = smoothstep(uFogR.x, uFogR.y, vDepth);',
        '  gl_FragColor = vec4(mix(vColor.rgb * (0.8 + 0.4 * m.r), uFog, f), a);',
        '#include <tonemapping_fragment>',
        '#include <colorspace_fragment>',
        '}'
    ].join('\n');
    const RING_VS = 'varying vec2 vP;\nvoid main() { vP = position.xz * 2.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    const RING_FS = [
        'uniform vec3 uColor; uniform float uAlpha; uniform float uIn; uniform float uW; varying vec2 vP;',
        'void main() {',
        '  float d = length(vP); float w = uW;',
        '  float a = (smoothstep(uIn - w, uIn, d) * (1.0 - smoothstep(uIn, uIn + w * 0.3, d)) + (1.0 - smoothstep(0.0, uIn, d)) * 0.1) * uAlpha;',
        '  if (a < 0.003) discard; gl_FragColor = vec4(uColor, a);',
        '#include <tonemapping_fragment>',
        '#include <colorspace_fragment>',
        '}'
    ].join('\n');
    const BEAM_VS = [
        'uniform vec3 uA; uniform vec3 uB; uniform float uW0; uniform float uW1; uniform float uFlat; varying vec2 vUv;',
        'void main() {',
        '  float t = position.x * 0.5 + 0.5; vec3 p = mix(uA, uB, t); vec3 ax = uB - uA;',
        '  vec3 side = uFlat < 0.5 ? cross(ax, cameraPosition - p) : (uFlat < 1.5 ? cross(ax, vec3(0.0, 1.0, 0.0)) : vec3(0.0, 1.0, 0.0));',
        '  side = normalize(side + vec3(0.000001, 0.0, 0.0));',
        '  p += side * position.y * mix(uW0, uW1, t); vUv = vec2(t, position.y);',
        '  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);',
        '}'
    ].join('\n');
    const BEAM_FS = [
        'uniform vec3 uColor; uniform float uAlpha; uniform float uKind; uniform float uTime; uniform float uLen; varying vec2 vUv;',
        'void main() {',
        // MSAA can extrapolate past the sides and tip. Keep pow bases non-negative for HDR bloom.
        '  float ay = min(abs(vUv.y), 1.0); float t = clamp(vUv.x, 0.0, 1.0);',
        '  float a; vec3 col = uColor;',
        '  if (uKind < 0.5) {',
        '    float core = pow(1.0 - ay, 3.0);',
        '    a = core + pow(1.0 - ay, 1.6) * 0.4; col = mix(uColor, vec3(2.0), core * 0.7);',
        '    a *= smoothstep(0.0, 0.04, t) * (1.0 - smoothstep(0.92, 1.0, t));',
        '  } else if (uKind < 1.5) {',
        '    float line = 1.0 - smoothstep(0.35, 1.0, ay);',
        '    a = line * (0.65 + 0.35 * sin(t * uLen * 4.0 - uTime * 18.0 + vUv.y * 2.0)); col = mix(uColor, vec3(1.6), line * 0.5);',
        '  } else if (uKind < 2.5) {',
        '    float edge = pow(1.0 - ay, 1.4);',
        '    a = edge * (0.65 + 0.35 * sin(t * uLen * 0.9 + uTime * 5.0) * sin(vUv.y * 6.0 + uTime * 2.0)) * (0.25 + 0.75 * t);',
        '    col = mix(uColor, vec3(1.0), edge * 0.5);',
        '  } else {',
        '    a = pow(1.0 - ay, 2.0) * pow(1.0 - t, 1.1) * (0.75 + 0.25 * sin(t * 22.0 - uTime * 46.0 + vUv.y * 4.0));',
        '    col = mix(vec3(2.2, 1.7, 0.8), vec3(1.6, 0.35, 0.05), t);',
        '  }',
        '  gl_FragColor = vec4(col, a * uAlpha);',
        '#include <tonemapping_fragment>',
        '#include <colorspace_fragment>',
        '}'
    ].join('\n');
    /* Drift aura: a flat sigil on the road under the player's car. It is pure geometry with a
       closed-form shader - no textures, no extra draw state per frame. */
    const AURA_G_VS = 'varying vec2 vP;\nvoid main() { vP = position.xz * 2.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    const AURA_G_FS = [
        'uniform vec3 uColor; uniform vec3 uColor2; uniform float uAlpha; uniform float uSpin; varying vec2 vP;',
        'void main() {',
        '  float r = length(vP);',
        '  if (r > 1.0) discard;',
        '  float ang = atan(vP.y, vP.x);',
        '  float core = exp(-r * r * 7.0) * 0.5;',
        '  float edge = exp(-pow((r - 0.9) / 0.035, 2.0)) * 0.8;',
        '  float dash = pow(max(0.0, sin(ang * 9.0 - uSpin * 2.0)), 3.0);',
        '  float sweep = exp(-pow((r - 0.66) / 0.05, 2.0)) * (0.25 + 0.75 * dash);',
        '  float inner = exp(-pow((r - 0.42) / 0.07, 2.0)) * 0.3;',
        '  float a = (core + edge + sweep + inner) * uAlpha * smoothstep(1.0, 0.9, r);',
        '  if (a < 0.004) discard;',
        '  vec3 col = mix(uColor2, uColor, clamp(r * 1.15, 0.0, 1.0));',
        '  gl_FragColor = vec4(col, a);',
        '#include <tonemapping_fragment>',
        '#include <colorspace_fragment>',
        '}'
    ].join('\n');

    /* Surface dust profiles. Colours are hex here; each FX instance converts them with its own colour space. */
    const SURFACES = {
        asphalt: { c0: '#f4f6fa', c1: '#a9b2c0', s0: 0.95, s1: 3.1, life: 1.05, a: 0.38, rate: 52, up: 0.9, sp: 2.0 },
        salt: { c0: '#ffffff', c1: '#e4e4dc', s0: 1.0, s1: 3.3, life: 1.1, a: 0.36, rate: 50, up: 0.9, sp: 2.0 },
        oil: { c0: '#555a60', c1: '#2c2f33', s0: 0.95, s1: 3.0, life: 1.05, a: 0.42, rate: 48, up: 0.9, sp: 2.0 },
        wet: { c0: '#dfeaf5', c1: '#a9c2d8', s0: 1.05, s1: 3.3, life: 0.95, a: 0.36, rate: 56, up: 1.1, sp: 2.5, spray: true },
        sand: { c0: '#f0cf98', c1: '#cfa468', s0: 1.2, s1: 4.3, life: 1.35, a: 0.44, rate: 58, up: 1.3, sp: 3.0 },
        gravel: { c0: '#d2c6b2', c1: '#9c917f', s0: 1.0, s1: 3.5, life: 1.15, a: 0.42, rate: 48, up: 1.1, sp: 2.6, stones: true },
        snow: { c0: '#ffffff', c1: '#dcebff', s0: 1.25, s1: 4.4, life: 1.35, a: 0.48, rate: 58, up: 1.4, sp: 3.0, powder: true },
        mud: { c0: '#7a6048', c1: '#4e3d2d', s0: 0.9, s1: 2.8, life: 1.0, a: 0.42, rate: 36, up: 0.85, sp: 2.0, clods: true },
        ice: { c0: '#e8f6ff', c1: '#bfe0f5', s0: 0.85, s1: 2.6, life: 0.95, a: 0.34, rate: 40, up: 0.8, sp: 1.6, powder: true }
    };
    /* Which procedural sprite each surface throws: tyre smoke, grainy dust, fluffy powder or spray mist. */
    const SURFACE_FRAME = { asphalt: F.SMOKE, salt: F.DUST, oil: F.SMOKE, wet: F.MIST, sand: F.DUST, gravel: F.DUST, snow: F.POWDER, mud: F.DUST, ice: F.POWDER };
    for (const k in SURFACES) SURFACES[k].fr = SURFACE_FRAME[k];
    const SKID_TINTS = { asphalt: [0.008, 0.008, 0.011, 0.9], salt: [0.3, 0.3, 0.29, 0.4], oil: [0.006, 0.006, 0.008, 0.8], wet: [0.01, 0.01, 0.014, 0.5], sand: [0.28, 0.19, 0.09, 0.5], gravel: [0.14, 0.115, 0.09, 0.6], snow: [0.3, 0.37, 0.5, 0.55], mud: [0.035, 0.024, 0.014, 0.8], ice: [0.4, 0.55, 0.72, 0.3] };
    /* Ambient biome motes: [sprite, colour, fade colour, rate/s, rise, drift, size, life, additive].
       Quiet, camera-relative dressing: fireflies in the forest, sand in the desert, neon bokeh in the city. */
    const MOTES = {
        alpine: [F.DOT, '#ffe9a8', '#fff6dc', 7, 0.5, 1.4, 0.16, 3.2, 1],
        desert: [F.DOT, '#e8b878', '#f7dcaa', 9, 0.15, 3.2, 0.13, 2.6, 0],
        harbour: [F.GLOW, '#8ce9ff', '#ff8fd0', 6, 0.7, 1.0, 0.3, 2.2, 1],
        salt: [F.DOT, '#ffffff', '#dfeaf5', 8, 0.35, 1.1, 0.12, 3.0, 1],
        forest: [F.GLOW, '#d6ff7a', '#ffe27a', 8, 0.6, 0.8, 0.22, 3.4, 1],
        industry: [F.DOT, '#ff9a3c', '#ffd27a', 7, 1.6, 0.7, 0.1, 2.0, 1],
        glacier: [F.STAR, '#e8f6ff', '#a8d4ff', 9, -0.45, 1.6, 0.15, 4.0, 1],
        metro: [F.GLOW, '#ff6fd0', '#5ff4ff', 7, 0.25, 0.9, 0.34, 2.8, 1]
    };

    /* [half wheelbase, half length, half track] from ui/3d/aura-drift/cars-v2/manifest.json (track = 0.85 of the width). */
    const CAR_GEO = { vektor: [1.31, 2.30, 0.94], kobalt: [1.44, 2.44, 1.03], lumen: [1.34, 2.45, 1.01], tundra: [1.31, 2.05, 0.84], softeis: [1.55, 2.61, 1.15], maehkoenig: [1.14, 1.56, 0.78], couch: [1.15, 1.80, 1.31], bertha: [1.93, 2.92, 1.71] };
    const FEATHER_SETS = { cow: ['#ffffff', '#262626'], sheep: ['#fbfbf6', '#e9e6dc'], penguin: ['#16181c', '#f5f7fa'], llama: ['#e7d2b0', '#c9a97a'], crab: ['#ff7a45', '#ffd2b0'], spider: ['#6b4a3a', '#2b1d1b'], zombie: ['#7f9f5a', '#4a3a2a'] };

    function makeStore(cap) {
        const f = () => new Float32Array(cap);
        return {
            cap: cap, cur: 0, live: 0, x: f(), y: f(), z: f(), vx: f(), vy: f(), vz: f(), floor: f(), seed: f(), age: f(), life: f(), s0: f(), s1: f(), rot: f(), spin: f(),
            c0: new Float32Array(cap * 3), c1: new Float32Array(cap * 3), a: f(), drag: f(), grav: f(), str: f(), lit: f(),
            fr: new Uint8Array(cap), fl: new Uint8Array(cap)
        };
    }
    function makePool(T, root, uniforms, cap, additive) {
        const geo = new T.InstancedBufferGeometry();
        geo.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
        geo.setIndex([0, 1, 2, 0, 2, 3]);
        const mk = (name, n) => {
            const at = new T.InstancedBufferAttribute(new Float32Array(cap * n), n);
            at.setUsage(T.DynamicDrawUsage); geo.setAttribute(name, at);
            return at;
        };
        const pos = mk('aPos', 4), color = mk('aColor', 4), misc = mk('aMisc', 4), vel = mk('aVel', 3), extra = mk('aExtra', 4);
        geo.instanceCount = 0;
        const mat = new T.ShaderMaterial({
            uniforms: Object.assign({ uAdd: { value: additive ? 1 : 0 } }, uniforms), vertexShader: PARTICLE_VS, fragmentShader: PARTICLE_FS,
            transparent: true, depthWrite: false, fog: false, blending: additive ? T.AdditiveBlending : T.NormalBlending
        });
        const mesh = new T.Mesh(geo, mat);
        /* Visible with zero instances: the first compile pass of the scene builds the program, not the first smoke puff. */
        mesh.frustumCulled = false; mesh.renderOrder = additive ? 6 : 5; mesh.visible = true; mesh.name = additive ? 'fx-add' : 'fx-alpha';
        root.add(mesh);
        return { geo: geo, mat: mat, mesh: mesh, pos: pos, color: color, misc: misc, vel: vel, extra: extra, n: 0 };
    }
    function buildPalettes(col) {
        return {
            white: col('#ffffff'), hot: col('#fff3d0', 2), fire: col('#ff9a2a', 1.7), ember: col('#d8280c', 1.1), black: col('#050505'),
            fb0: col('#ff9a3a', 1.15), fb1: col('#2a0904', 0.7), fbHot: col('#ffe2a0', 1.6), fbDark: col('#c04a14', 0.9),
            smoke0: col('#f4f6fa'), smoke1: col('#a9b2c0'), soot0: col('#3a3a3e'), soot1: col('#17171a'), rock: col('#6c6258'),
            turbo: [col('#4fc3ff', 2.4), col('#ff9a3c', 2.4), col('#ff5ec4', 2.4)],
            turboSoft: [col('#4fc3ff', 1.1), col('#ff9a3c', 1.1), col('#ff5ec4', 1.1)],
            nitroCore: col('#9fdcff', 3), nitroOut: col('#ffa23a', 2.6), nitroEnd: col('#ff4a10', 1.4),
            railAim: col('#ff3040', 2), rope: col('#d8e2ee', 1.4), ufo0: col('#8dffb0', 1.3), ufo1: col('#b8ffd0', 1.6),
            overOut: col('#ff4a12', 2.6), overCore: col('#ffd27a', 3),
            party: ['#ff4d6d', '#ffd166', '#06d6a0', '#4cc9f0', '#b388ff', '#ff9f1c', '#ffffff'].map(h => col(h, 1.1)),
            gold: col('#ffd23c', 2.2), ice0: col('#d8f2ff', 1.4), ice1: col('#8cc8f0'), purple: col('#b34cff', 2.4), pink: col('#ff5ec4', 2.4),
            teal: col('#5eead4', 2.2), elec: col('#9ad8ff', 3), straw0: col('#e8c85c'), straw1: col('#b58a2c'), wood: col('#a8743a'),
            stink0: col('#d9f99d', 1.1), stink1: col('#65a30d'), siphon: col('#22d3ee', 2.2), sticky: col('#fb7185', 2), webSilk: col('#f1f5f9', 1.6)
        };
    }

    const K_BOUNCE = 1, K_FLUTTER = 2, K_DIE = 3;
    /* `warm` keeps both pools drawn (with zero instances) for the frames in which the scene is compiled. */
    function stepParticles(S, pools, dt, warm) {
        const cap = S.cap, pa = pools[0], pb = pools[1];
        pa.n = 0; pb.n = 0;
        let live = 0;
        for (let k = 0; k < cap; k++) {
            const i = (S.cur - 1 - k + cap) % cap;
            const life = S.life[i];
            if (life <= 0) continue;
            const age = S.age[i] + dt;
            if (age >= life) { S.life[i] = 0; continue; }
            S.age[i] = age;
            const fl = S.fl[i], kind = fl >> 1, fy = S.floor[i], ground = fy + 0.03;
            let x = S.x[i], y = S.y[i], z = S.z[i], vx = S.vx[i], vy = S.vy[i], vz = S.vz[i];
            if (dt > 0) {
                const dr = Math.exp(-S.drag[i] * dt);
                vx *= dr; vy = vy * dr - S.grav[i] * dt; vz *= dr;
                if (kind === K_FLUTTER) { vx += Math.sin(age * 6 + i) * 5 * dt; vz += Math.cos(age * 5.3 + i * 1.7) * 5 * dt; }
                x += vx * dt; y += vy * dt; z += vz * dt;
                if (y < ground) {
                    if (kind === K_DIE) { S.life[i] = 0; continue; }
                    if (kind === K_BOUNCE && vy < 0) { y = ground; vy *= -0.4; vx *= 0.72; vz *= 0.72; } else if (vy < 0) { y = ground; vy = 0; vx *= 0.92; vz *= 0.92; }
                }
                S.x[i] = x; S.y[i] = y; S.z[i] = z; S.vx[i] = vx; S.vy[i] = vy; S.vz[i] = vz;
                S.rot[i] += S.spin[i] * dt;
            }
            live++;
            const t = age / life, lit = S.lit[i], fr = S.fr[i];
            const size = S.s0[i] + (S.s1[i] - S.s0[i]) * (1 - (1 - t) * (1 - t));
            const pool = fl & 1 ? pb : pa, j = pool.n++, o4 = j * 4, o3 = j * 3, c3 = i * 3;
            /* Smoke classes sit just above the road and fade out below it in the shader (soft ground contact). */
            const soft = fr >= F.SMOKE && fr <= F.MIST;
            const yy = soft ? (y < fy + size * 0.22 ? fy + size * 0.22 : y) : (lit > 0 && y < size * 0.3 ? size * 0.3 : y);
            const al = S.a[i] * Math.min(1, t * (soft ? 5 : 9)) * (lit > 0 ? Math.pow(1 - t, soft ? 1.25 : 1.5) : (1 - t));
            const pa4 = pool.pos.array, pc = pool.color.array, pm = pool.misc.array, pv = pool.vel.array, pe = pool.extra.array;
            pa4[o4] = x; pa4[o4 + 1] = yy; pa4[o4 + 2] = z; pa4[o4 + 3] = size;
            pc[o4] = S.c0[c3] + (S.c1[c3] - S.c0[c3]) * t; pc[o4 + 1] = S.c0[c3 + 1] + (S.c1[c3 + 1] - S.c0[c3 + 1]) * t; pc[o4 + 2] = S.c0[c3 + 2] + (S.c1[c3 + 2] - S.c0[c3 + 2]) * t; pc[o4 + 3] = al;
            pm[o4] = S.rot[i]; pm[o4 + 1] = fr; pm[o4 + 2] = S.str[i]; pm[o4 + 3] = lit;
            pv[o3] = vx; pv[o3 + 1] = vy; pv[o3 + 2] = vz;
            pe[o4] = t; pe[o4 + 1] = S.seed[i]; pe[o4 + 2] = fy; pe[o4 + 3] = 0;
        }
        S.live = live;
        for (const p of pools) {
            p.geo.instanceCount = p.n;
            p.mesh.visible = p.n > 0 || !!warm;
            if (p.n > 0) for (const at of [p.pos, p.color, p.misc, p.vel, p.extra]) { at.clearUpdateRanges(); at.addUpdateRange(0, p.n * at.itemSize); at.needsUpdate = true; }
        }
    }
    function createSkidRibbon(T, root, capVal, uniforms) {
        const cap = Math.max(100, capVal | 0);
        const geo = new T.BufferGeometry();
        const pos = new T.BufferAttribute(new Float32Array(cap * 12), 3), clr = new T.BufferAttribute(new Float32Array(cap * 16), 4);
        const sk = new T.BufferAttribute(new Float32Array(cap * 8), 2);
        pos.setUsage(T.DynamicDrawUsage); clr.setUsage(T.DynamicDrawUsage); sk.setUsage(T.DynamicDrawUsage);
        const idx = new Uint32Array(cap * 6);
        for (let i = 0; i < cap; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2], i * 6);
        geo.setAttribute('position', pos); geo.setAttribute('color', clr); geo.setAttribute('aSk', sk); geo.setIndex(new T.BufferAttribute(idx, 1));
        geo.setDrawRange(0, 0);
        const mat = new T.ShaderMaterial({
            uniforms: uniforms, vertexShader: SKID_VS, fragmentShader: SKID_FS, transparent: true, depthWrite: false, fog: false, side: T.DoubleSide,
            polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4
        });
        const mesh = new T.Mesh(geo, mat);
        /* Drawn from the first compile pass on (an empty draw range costs nothing). */
        mesh.frustumCulled = false; mesh.renderOrder = 2;
        root.add(mesh);
        return { cap: cap, cur: 0, filled: 0, lo: 1e9, hi: -1, full: false, geo: geo, mat: mat, mesh: mesh, pos: pos, clr: clr, sk: sk };
    }
    /* Nitro jet ribbons: one mesh (a camera-facing and a flat ribbon) per exhaust. */
    function createJet(T, root, uniforms) {
        const geo = new T.BufferGeometry();
        geo.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0, -1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
        geo.setAttribute('aKind', new T.BufferAttribute(new Float32Array([0, 0, 0, 0, 1, 1, 1, 1]), 1));
        geo.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
        const mat = new T.ShaderMaterial({
            uniforms: Object.assign({
                uA: { value: new T.Vector3() }, uB: { value: new T.Vector3() }, uW: { value: 0.5 }, uCore: { value: new T.Color() }, uOuter: { value: new T.Color() },
                uEnd: { value: new T.Color() }, uAlpha: { value: 1 }, uSeed: { value: 0 }, uShock: { value: 1 }
            }, uniforms),
            vertexShader: JET_VS, fragmentShader: JET_FS, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, fog: false
        });
        const mesh = new T.Mesh(geo, mat);
        mesh.frustumCulled = false; mesh.visible = true; mesh.renderOrder = 7; mesh.name = 'fx-jet';
        root.add(mesh);
        return { mesh: mesh, mat: mat, geo: geo };
    }

    /* The noise texture alone, so tests can check it without a canvas. */
    /* A fixed set of nitro jets (limit by quality tier) with the per-frame bookkeeping. */
    function createJetPool(T, root, uniforms, gl) {
        const jets = [], max = gl.particles <= 300 ? 4 : gl.particles <= 900 ? 6 : gl.particles <= 2000 ? 10 : 14;
        for (let i = 0; i < 14; i++) { const j = createJet(T, root, uniforms); j.mesh.visible = false; jets.push(j); }
        let n = 0;
        return {
            reset() { n = 0; },
            add(ax, ay, az, bx, by, bz, w, core, outer, end, alpha, seed, shock) {
                if (n >= jets.length || n >= max) return;
                const j = jets[n++], u = j.mat.uniforms;
                u.uA.value.set(ax, ay, az); u.uB.value.set(bx, by, bz); u.uW.value = w;
                u.uCore.value.setRGB(core[0] * 0.4, core[1] * 0.4, core[2] * 0.4);
                u.uOuter.value.setRGB(outer[0] * 0.42, outer[1] * 0.42, outer[2] * 0.42); u.uEnd.value.setRGB(end[0] * 0.4, end[1] * 0.4, end[2] * 0.4);
                u.uAlpha.value = alpha; u.uSeed.value = seed; u.uShock.value = shock;
                j.mesh.visible = true;
            },
            hide(keep) { for (let i = n; i < jets.length; i++) jets[i].mesh.visible = keep; },
            show(on) { for (const j of jets) j.mesh.visible = on; },
            dispose() { for (const j of jets) { j.geo.dispose(); j.mat.dispose(); } }
        };
    }
    /* Exhaust pipe k (0 left, 1 right) of car i into out: world position and unit direction the gas leaves along. The measured
       anchors come from AD.fxExhausts(slot) (set by the renderer, backed by actors.carExhausts); without them the size table decides. */
    function exhaustAnchor(out, i, v, g, k, cy) {
        const X = typeof AD.fxExhausts === 'function' ? AD.fxExhausts(i) : null;
        if (X && X.pos && X.pos[k] && X.dir && X.dir[k]) {
            const p = X.pos[k], d = X.dir[k];
            out.x = p.x; out.y = p.y; out.z = p.z; out.dx = d.x; out.dy = d.y; out.dz = d.z;
            return;
        }
        const cp = Math.cos(v.psi), sp = Math.sin(v.psi), side = k - 0.5;
        out.x = v.x - cp * g[1] - sp * g[2] * side; out.z = v.y - sp * g[1] + cp * g[2] * side; out.y = cy + 0.5;
        out.dx = -cp; out.dy = 0; out.dz = -sp;
    }
    /* Writing wheel trails into the skid ribbon buffers. */
    const skidOps = (function () {
        /* One wheel trail: the previous end edge becomes the next start edge, so curves stay closed. */
        function skidAdd(skid, w, x, y, z, width, c) {
            if (!w.has) { w.has = true; w.x = x; w.y = y; w.z = z; w.lx = w.rx = w.lz = w.rz = NaN; w.d = 0; w.n = 0; w.a = 0; w.q = -1; return; }
            const dx = x - w.x, dz = z - w.z, len = Math.hypot(dx, dz);
            if (len < 0.55) return;
            const nx = -dz / len * width * 0.5, nz = dx / len * width * 0.5;
            const lx = x + nx, lz = z + nz, rx = x - nx, rz = z - nz;
            if (w.lx !== w.lx) { w.lx = w.x + nx; w.lz = w.z + nz; w.rx = w.x - nx; w.rz = w.z - nz; }
            const i = skid.cur, p = skid.pos.array, k = skid.clr.array, sk = skid.sk.array, o = i * 12, ko = i * 16, so = i * 8, y0 = w.y, y1 = y;
            p[o] = w.lx; p[o + 1] = y0; p[o + 2] = w.lz; p[o + 3] = w.rx; p[o + 4] = y0; p[o + 5] = w.rz;
            p[o + 6] = lx; p[o + 7] = y1; p[o + 8] = lz; p[o + 9] = rx; p[o + 10] = y1; p[o + 11] = rz;
            /* The print fades in over its first segments and continues the previous segment's alpha, so there is no step between quads. */
            const a1 = c[3] * Math.min(1, (w.n + 1) / 4), a0 = w.a, d0 = w.d, d1 = w.d + len;
            for (let v = 0; v < 4; v++) { k[ko + v * 4] = c[0]; k[ko + v * 4 + 1] = c[1]; k[ko + v * 4 + 2] = c[2]; k[ko + v * 4 + 3] = v < 2 ? a0 : a1; }
            sk[so] = 0; sk[so + 1] = d0; sk[so + 2] = 1; sk[so + 3] = d0; sk[so + 4] = 0; sk[so + 5] = d1; sk[so + 6] = 1; sk[so + 7] = d1;
            w.d = d1; w.n++; w.a = a1; w.q = i;
            skid.lo = Math.min(skid.lo, i); skid.hi = Math.max(skid.hi, i);
            skid.cur = (i + 1) % skid.cap;
            if (skid.cur === 0) skid.full = true;
            if (skid.filled < skid.cap) skid.filled++;
            w.x = x; w.y = y; w.z = z; w.lx = lx; w.lz = lz; w.rx = rx; w.rz = rz;
        }
        /* A trail that ends tapers off over its last segment. */
        function skidEnd(skid, w) {
            if (!w.has) return;
            w.has = false;
            if (w.q < 0 || w.n < 1) return;
            const ko = w.q * 16;
            skid.clr.array[ko + 11] = 0; skid.clr.array[ko + 15] = 0;
            skid.lo = Math.min(skid.lo, w.q); skid.hi = Math.max(skid.hi, w.q);
            w.q = -1;
        }
        function flushSkid(skid) {
            if (skid.hi < 0) return;
            const lo = skid.lo, hi = skid.hi;
            skid.pos.clearUpdateRanges(); skid.clr.clearUpdateRanges(); skid.sk.clearUpdateRanges();
            skid.pos.addUpdateRange(lo * 12, (hi - lo + 1) * 12); skid.clr.addUpdateRange(lo * 16, (hi - lo + 1) * 16); skid.sk.addUpdateRange(lo * 8, (hi - lo + 1) * 8);
            skid.pos.needsUpdate = true; skid.clr.needsUpdate = true; skid.sk.needsUpdate = true;
            skid.geo.setDrawRange(0, (skid.full ? skid.cap : skid.filled) * 6);
            skid.lo = 1e9; skid.hi = -1;
        }
        return { add: skidAdd, end: skidEnd, flush: flushSkid };
    })();
    AD.createFxNoise = buildNoise;
    AD.createFxResources = function (T) {
        return { atlas: buildAtlas(T), noise: buildNoise(T), frames: F, surfaces: SURFACES, skidTints: SKID_TINTS, motes: MOTES,
            carGeo: CAR_GEO, featherSets: FEATHER_SETS, makeStore: makeStore, makePool: makePool, buildPalettes: buildPalettes,
            stepParticles: stepParticles, createSkidRibbon: createSkidRibbon, createJet: createJet, createJetPool: createJetPool, exhaustAnchor: exhaustAnchor, skidOps: skidOps,
            PARTICLE_VS, PARTICLE_FS, RING_VS, RING_FS, BEAM_VS, BEAM_FS, AURA_G_VS, AURA_G_FS };
    };
})();
