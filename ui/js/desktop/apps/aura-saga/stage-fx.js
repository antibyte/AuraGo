/* AuraSaga stage-fx: procedural stage effects: rain, snow, dust, embers, fog, smoke, leaves, waterline, glitch and candle. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const TAU = Math.PI * 2;
    const FOG_W = 512;
    const FOG_H = 128;

    function own(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    function wobble(t) {
        return Math.sin(t * 0.013) * 0.5 + Math.sin(t * 0.031 + 1.3) * 0.3 + Math.sin(t * 0.07 + 2.1) * 0.2;
    }

    function rgbaOf(hex, a) {
        const r = parseInt(hex.slice(1, 3), 16);
        const g = parseInt(hex.slice(3, 5), 16);
        const b = parseInt(hex.slice(5, 7), 16);
        return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
    }

    // The particle count never exceeds params.maxParticles; `share` is the fraction of the budget this type uses.
    function countOf(p, share) {
        const cap = Math.max(0, Math.min(400, Math.floor(p.maxParticles)));
        if (!(p.density > 0)) return 0;
        return Math.max(1, Math.min(cap, Math.round(p.density * cap * share)));
    }

    function circles(ctx, xs, ys, rs, n, w, h, scale) {
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
            const x = xs[i] * w;
            const r = rs[i] * scale;
            ctx.moveTo(x + r, ys[i] * h);
            ctx.arc(x, ys[i] * h, r, 0, TAU);
        }
        ctx.fill();
    }

    // ---- falling things ---------------------------------------------------------------------

    function makeRain(p, rg) {
        const n = countOf(p, 1);
        const x = new Float32Array(n);
        const y = new Float32Array(n);
        const v = new Float32Array(n);
        const l = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            x[i] = rg.next();
            y[i] = rg.next();
            v[i] = 0.7 + 0.6 * rg.next();
            l[i] = 0.6 + 0.8 * rg.next();
        }
        const sin = Math.sin(p.angle * Math.PI / 180);
        const cos = Math.cos(p.angle * Math.PI / 180);
        return {
            moving: n > 0,
            update: function (dt) {
                for (let i = 0; i < n; i++) {
                    y[i] += v[i] * p.speed * dt * 1.4 * cos;
                    x[i] += v[i] * p.speed * dt * 1.4 * sin * 0.56;
                    if (y[i] > 1.05) { y[i] -= 1.1; x[i] = rg.next(); }
                    if (x[i] > 1.05) x[i] -= 1.1;
                    else if (x[i] < -0.05) x[i] += 1.1;
                }
            },
            draw: function (ctx, w, h, fc) {
                if (fc.reduced || n === 0) return;
                ctx.save();
                ctx.strokeStyle = p.color;
                ctx.globalAlpha = p.alpha * fc.alpha;
                ctx.lineWidth = Math.max(1, h / 520);
                ctx.beginPath();
                for (let i = 0; i < n; i++) {
                    const len = l[i] * p.length * 0.05 * h;
                    const x1 = x[i] * w;
                    const y1 = y[i] * h;
                    ctx.moveTo(x1 - sin * len, y1 - cos * len);
                    ctx.lineTo(x1, y1);
                }
                ctx.stroke();
                ctx.restore();
            }
        };
    }

    function makeSnow(p, rg) {
        const n = countOf(p, 0.8);
        const x = new Float32Array(n);
        const y = new Float32Array(n);
        const r = new Float32Array(n);
        const ph = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            x[i] = rg.next();
            y[i] = rg.next();
            r[i] = 0.5 + rg.next();
            ph[i] = rg.next() * TAU;
        }
        let clock = 0;
        return {
            moving: n > 0,
            update: function (dt) {
                clock += dt;
                for (let i = 0; i < n; i++) {
                    y[i] += (0.04 + 0.05 * r[i]) * p.speed * dt * 3;
                    x[i] += Math.sin(clock * 0.8 + ph[i]) * p.drift * dt * 0.05;
                    if (y[i] > 1.03) { y[i] = -0.03; x[i] = rg.next(); }
                    if (x[i] > 1.03) x[i] -= 1.06;
                    else if (x[i] < -0.03) x[i] += 1.06;
                }
            },
            draw: function (ctx, w, h, fc) {
                if (fc.reduced || n === 0) return;
                ctx.save();
                ctx.fillStyle = p.color;
                ctx.globalAlpha = p.alpha * fc.alpha;
                circles(ctx, x, y, r, n, w, h, h * 0.0035 * p.size * 2);
                ctx.restore();
            }
        };
    }

    function makeDust(p, rg) {
        const n = countOf(p, 0.5);
        const b = p.beam;
        const x = new Float32Array(n);
        const y = new Float32Array(n);
        const r = new Float32Array(n);
        const ph = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            const inside = b && rg.next() < 0.7;
            x[i] = inside ? b[0] + b[2] * rg.next() : rg.next();
            y[i] = inside ? b[1] + b[3] * rg.next() : rg.next();
            r[i] = 0.5 + rg.next();
            ph[i] = rg.next() * TAU;
        }
        let clock = 0;
        return {
            moving: n > 0 && p.speed > 0,
            update: function (dt) {
                clock += dt;
                for (let i = 0; i < n; i++) {
                    x[i] += Math.cos(clock * 0.35 + ph[i]) * p.speed * dt * 0.05;
                    y[i] += Math.sin(clock * 0.27 + ph[i]) * p.speed * dt * 0.035 - p.speed * dt * 0.006;
                    if (y[i] < -0.02) y[i] = 1.02;
                    else if (y[i] > 1.02) y[i] = -0.02;
                    if (x[i] < -0.02) x[i] = 1.02;
                    else if (x[i] > 1.02) x[i] = -0.02;
                }
            },
            draw: function (ctx, w, h, fc) {
                if (fc.reduced) return;
                ctx.save();
                ctx.fillStyle = p.color;
                if (b) {
                    // a faint cone of light under the beam rectangle, two nested shapes for a soft edge
                    for (let k = 0; k < 2; k++) {
                        const inset = k * b[2] * 0.22;
                        ctx.globalAlpha = 0.05 * p.alpha * fc.alpha / 0.35;
                        ctx.beginPath();
                        ctx.moveTo((b[0] + b[2] * 0.3 + inset) * w, b[1] * h);
                        ctx.lineTo((b[0] + b[2] * 0.7 - inset) * w, b[1] * h);
                        ctx.lineTo((b[0] + b[2] + inset * 0.2) * w, (b[1] + b[3]) * h);
                        ctx.lineTo((b[0] - inset * 0.2) * w, (b[1] + b[3]) * h);
                        ctx.closePath();
                        ctx.fill();
                    }
                }
                ctx.globalAlpha = Math.min(1, p.alpha * 1.6) * fc.alpha;
                circles(ctx, x, y, r, n, w, h, h * 0.0022 * p.size * 2);
                ctx.restore();
            }
        };
    }

    function makeEmbers(p, rg) {
        const n = countOf(p, 0.4);
        const x = new Float32Array(n);
        const y = new Float32Array(n);
        const r = new Float32Array(n);
        const v = new Float32Array(n);
        const ph = new Float32Array(n);
        const reach = 0.25 + 0.5 * p.rise;
        for (let i = 0; i < n; i++) {
            x[i] = 0.1 + 0.8 * rg.next();
            y[i] = p.originY - reach * rg.next();
            r[i] = 0.5 + rg.next();
            v[i] = 0.6 + 0.8 * rg.next();
            ph[i] = rg.next() * TAU;
        }
        let clock = 0;
        return {
            moving: n > 0,
            update: function (dt) {
                clock += dt;
                for (let i = 0; i < n; i++) {
                    y[i] -= v[i] * p.rise * dt * 0.18;
                    x[i] += Math.sin(clock * 1.3 + ph[i]) * dt * 0.012;
                    if (y[i] < p.originY - reach) { y[i] = p.originY; x[i] = 0.1 + 0.8 * rg.next(); }
                }
            },
            draw: function (ctx, w, h, fc) {
                if (fc.reduced || n === 0) return;
                ctx.save();
                ctx.fillStyle = p.color;
                ctx.globalAlpha = p.glow * 0.22 * fc.alpha;
                circles(ctx, x, y, r, n, w, h, h * 0.011);
                ctx.globalAlpha = Math.min(1, 0.4 + p.glow * 0.6) * fc.alpha;
                circles(ctx, x, y, r, n, w, h, h * 0.0034);
                ctx.restore();
            }
        };
    }

    function makeLeaves(p, rg) {
        const n = countOf(p, 0.3);
        const x = new Float32Array(n);
        const y = new Float32Array(n);
        const rot = new Float32Array(n);
        const vr = new Float32Array(n);
        const sz = new Float32Array(n);
        const ph = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            x[i] = rg.next();
            y[i] = rg.next();
            rot[i] = rg.next() * TAU;
            vr[i] = (rg.next() - 0.5) * 3;
            sz[i] = 0.6 + 0.8 * rg.next();
            ph[i] = rg.next() * TAU;
        }
        let clock = 0;
        return {
            moving: n > 0,
            update: function (dt) {
                clock += dt;
                for (let i = 0; i < n; i++) {
                    y[i] += (0.05 + 0.04 * sz[i]) * dt;
                    x[i] += (p.wind * 0.12 + Math.sin(clock * 1.1 + ph[i]) * 0.03) * dt;
                    rot[i] += vr[i] * dt;
                    if (y[i] > 1.05) { y[i] = -0.05; x[i] = rg.next(); }
                    if (x[i] > 1.05) x[i] -= 1.1;
                    else if (x[i] < -0.05) x[i] += 1.1;
                }
            },
            draw: function (ctx, w, h, fc) {
                if (fc.reduced || n === 0) return;
                ctx.save();
                ctx.globalAlpha = 0.9 * fc.alpha;
                for (let i = 0; i < n; i++) {
                    ctx.fillStyle = p.colors[i % p.colors.length];
                    ctx.save();
                    ctx.translate(x[i] * w, y[i] * h);
                    ctx.rotate(rot[i]);
                    ctx.beginPath();
                    ctx.ellipse(0, 0, h * 0.011 * sz[i], h * 0.0055 * sz[i], 0, 0, TAU);
                    ctx.fill();
                    ctx.restore();
                }
                ctx.restore();
            }
        };
    }

    // ---- atmosphere -------------------------------------------------------------------------

    // Soft blobs on a small tiling strip, painted once; a frame then costs two drawImage calls per layer.
    function fogStrip(p, rg) {
        const strip = SG.kit.canvas(FOG_W, FOG_H);
        const c = strip.getContext('2d');
        if (!c) return strip;
        for (let i = 0; i < 16; i++) {
            const bx = rg.next() * FOG_W;
            const by = FOG_H * (0.45 + 0.5 * rg.next());
            const br = FOG_H * (0.35 + 0.5 * rg.next());
            for (let k = -1; k <= 1; k++) {
                const g = c.createRadialGradient(bx + k * FOG_W, by, 0, bx + k * FOG_W, by, br);
                g.addColorStop(0, rgbaOf(p.color, 0.5));
                g.addColorStop(1, rgbaOf(p.color, 0));
                c.fillStyle = g;
                c.fillRect(bx + k * FOG_W - br, by - br, br * 2, br * 2);
            }
        }
        return strip;
    }

    function makeFog(p, rg) {
        let strip = null;
        let clock = 0;
        const layers = Math.max(1, Math.min(5, Math.round(p.layers)));
        const phase = new Float32Array(layers);
        for (let j = 0; j < layers; j++) phase[j] = rg.next();
        return {
            moving: p.speed > 0,
            update: function (dt) { clock += dt; },
            draw: function (ctx, w, h, fc) {
                if (!strip) strip = fogStrip(p, rg);
                ctx.save();
                ctx.globalAlpha = Math.min(1, p.density * 0.9 / Math.sqrt(layers)) * fc.alpha;
                for (let j = 0; j < layers; j++) {
                    const lh = h * p.height * (0.55 + 0.45 * (j + 1) / layers);
                    const off = fc.reduced ? phase[j] : (phase[j] + clock * p.speed * (0.5 + 0.35 * j) * 0.2) % 1;
                    const dx = -off * w;
                    ctx.drawImage(strip, 0, 0, FOG_W, FOG_H, dx, h - lh, w, lh);
                    ctx.drawImage(strip, 0, 0, FOG_W, FOG_H, dx + w, h - lh, w, lh);
                }
                ctx.restore();
            }
        };
    }

    function makeSmoke(p, rg) {
        const n = Math.min(Math.floor(p.maxParticles), 6 + Math.round(p.rate * 18));
        const age = new Float32Array(n);
        const life = new Float32Array(n);
        const dx = new Float32Array(n);
        const ph = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            life[i] = 3 + 3 * rg.next();
            age[i] = life[i] * rg.next();
            dx[i] = (rg.next() - 0.5) * 0.01;
            ph[i] = rg.next() * TAU;
        }
        return {
            moving: p.rate > 0,
            update: function (dt) {
                for (let i = 0; i < n; i++) {
                    age[i] += dt;
                    if (age[i] > life[i]) { age[i] -= life[i]; dx[i] = (rg.next() - 0.5) * 0.01; }
                }
            },
            draw: function (ctx, w, h, fc) {
                if (fc.reduced || p.rate <= 0) return;
                ctx.save();
                ctx.fillStyle = p.color;
                for (let i = 0; i < n; i++) {
                    const u = age[i] / life[i];
                    ctx.globalAlpha = p.alpha * (1 - u) * Math.min(1, u * 6) * fc.alpha;
                    const x = (p.x + dx[i] + Math.sin(age[i] * 0.9 + ph[i]) * 0.012 * u * 4) * w;
                    const y = (p.y - p.rise * u * 0.4) * h;
                    ctx.beginPath();
                    ctx.arc(x, y, p.width * w * (0.5 + 2.2 * u), 0, TAU);
                    ctx.fill();
                }
                ctx.restore();
            }
        };
    }

    function makeWaterline(p, rg) {
        const shimmer = new Float32Array(6);
        for (let i = 0; i < shimmer.length; i++) shimmer[i] = rg.next();
        let cur = -1;
        let want = p.y;
        let clock = 0;
        const levelFor = function (fc) {
            if (p.levels && p.meter && own(fc.meters, p.meter)) {
                const idx = Math.max(0, Math.min(p.levels.length - 1, Math.round(fc.meters[p.meter])));
                if (typeof p.levels[idx] === 'number') return p.levels[idx];
            }
            return p.y;
        };
        return {
            moving: p.wave > 0 || !!p.levels,
            update: function (dt) {
                clock += dt;
                if (cur >= 0) cur += (want - cur) * Math.min(1, dt * 2);
            },
            draw: function (ctx, w, h, fc) {
                want = levelFor(fc);
                if (cur < 0 || fc.reduced) cur = want;
                const y = cur * h;
                const amp = fc.reduced ? 0 : p.wave * h;
                const t = fc.reduced ? 0 : clock;
                ctx.save();
                ctx.fillStyle = p.color;
                ctx.globalAlpha = Math.min(1, p.alpha * 0.85) * fc.alpha;
                ctx.beginPath();
                ctx.moveTo(0, h);
                const steps = 40;
                for (let i = 0; i <= steps; i++) {
                    const x = i / steps * w;
                    ctx.lineTo(x, y + amp * Math.sin(i * 0.9 + t * 1.6));
                }
                ctx.lineTo(w, h);
                ctx.closePath();
                ctx.fill();
                ctx.fillStyle = '#ffffff';
                for (let i = 0; i < shimmer.length; i++) {
                    const u = (i + 1) / (shimmer.length + 1);
                    const ry = y + (h - y) * u * u + amp * 0.5 * Math.sin(t * 1.3 + i);
                    const rw = w * (0.06 + 0.1 * shimmer[i]);
                    ctx.globalAlpha = p.reflect * 0.22 * (1 - u * 0.6) * fc.alpha;
                    ctx.fillRect(w * shimmer[i] * 0.9 + amp * 3 * Math.sin(t * 0.7 + i), ry, rw, Math.max(1, h / 450));
                }
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = Math.max(1, h / 450);
                ctx.globalAlpha = p.alpha * 0.4 * fc.alpha;
                ctx.beginPath();
                for (let i = 0; i <= steps; i++) {
                    const x = i / steps * w;
                    if (i === 0) ctx.moveTo(x, y + amp * Math.sin(t * 1.6));
                    else ctx.lineTo(x, y + amp * Math.sin(i * 0.9 + t * 1.6));
                }
                ctx.stroke();
                ctx.restore();
            }
        };
    }

    // ---- post effects -----------------------------------------------------------------------

    // Bursts come from a timer, not from a roll on every frame: between bursts the effect does not move, so the
    // stage can stop drawing. The timer calls hooks.wake() when a burst starts; update() only runs the burst down.
    function makeGlitch(p, rg, hooks) {
        const bands = Math.max(1, Math.round(p.bands));
        const by = new Float32Array(bands);
        const bh = new Float32Array(bands);
        const bx = new Float32Array(bands);
        let left = 0;
        let cancel = null;
        let gone = false;

        function arm() {
            if (gone || !(p.rate > 0)) return;
            const gap = Math.max(0.25, Math.min(60, -Math.log(1 - rg.next()) / p.rate));
            cancel = SG.kit.clock.after(gap * 1000, function () {
                cancel = null;
                if (gone) return;
                if (hooks.reduced()) { arm(); return; }
                left = 0.08 + 0.2 * rg.next();
                for (let i = 0; i < bands; i++) {
                    by[i] = rg.next();
                    bh[i] = 0.01 + 0.05 * rg.next();
                    bx[i] = (rg.next() - 0.5) * 0.12 * p.strength;
                }
                hooks.wake();
            });
        }
        arm();

        return {
            get moving() { return left > 0; },
            update: function (dt) {
                if (left <= 0) return;
                left -= dt;
                if (left <= 0) { left = 0; arm(); }
            },
            dispose: function () {
                gone = true;
                if (cancel) cancel();
                cancel = null;
            },
            draw: function (ctx, w, h, fc) {
                if (fc.reduced || left <= 0) return;
                ctx.save();
                ctx.globalAlpha = fc.alpha;
                for (let i = 0; i < bands; i++) {
                    const y = Math.floor(by[i] * (h - 2));
                    const hh = Math.max(1, Math.floor(bh[i] * h));
                    if (ctx.canvas) ctx.drawImage(ctx.canvas, 0, y, w, hh, bx[i] * w, y, w, hh);
                    ctx.fillStyle = i % 2 ? 'rgba(0,255,255,0.5)' : 'rgba(255,0,200,0.5)';
                    ctx.globalAlpha = 0.2 * p.strength * fc.alpha;
                    ctx.fillRect(0, y, w, Math.max(1, hh * 0.25));
                    ctx.globalAlpha = fc.alpha;
                }
                ctx.restore();
            }
        };
    }

    function makeCandle(p) {
        let grad = null;
        let gw = 0;
        let gh = 0;
        return {
            moving: p.flicker > 0,
            update: function () {},
            draw: function (ctx, w, h, fc) {
                if (!grad || gw !== w || gh !== h) {
                    const r = p.radius * Math.max(w, h);
                    grad = ctx.createRadialGradient(p.x * w, p.y * h, 0, p.x * w, p.y * h, r);
                    grad.addColorStop(0, rgbaOf(p.warmth, 0.6));
                    grad.addColorStop(0.45, rgbaOf(p.warmth, 0.22));
                    grad.addColorStop(1, rgbaOf(p.warmth, 0));
                    gw = w;
                    gh = h;
                }
                const k = fc.reduced ? 1 : 1 + p.flicker * 0.3 * wobble(fc.t);
                ctx.save();
                ctx.globalCompositeOperation = 'screen';
                ctx.globalAlpha = Math.max(0, Math.min(1, k * 0.9)) * fc.alpha;
                ctx.fillStyle = grad;
                ctx.fillRect(0, 0, w, h);
                ctx.restore();
            }
        };
    }

    const MAKERS = Object.freeze({
        rain: makeRain, snow: makeSnow, dust: makeDust, embers: makeEmbers, fog: makeFog, smoke: makeSmoke,
        leaves: makeLeaves, waterline: makeWaterline, glitch: makeGlitch, candle: makeCandle
    });

    // `def` is one entry of scene.fx ({ id, type, pass, params }); the params are already cleaned.
    // `frameCtx` of draw: { t (ms), reduced, alpha (0..1 fade of the effect), meters: { id: value } }.
    // `hooks` is { wake(), reduced() }: effects with their own timers call wake() when they start to move.
    function create(def, seed, hooks) {
        const d = def !== null && typeof def === 'object' ? def : {};
        if (!own(MAKERS, d.type) || d.params === null || typeof d.params !== 'object') return null;
        const rg = SG.rng.fromSeed(String(seed), String(d.id || d.type), d.type);
        const h = {
            wake: hooks && typeof hooks.wake === 'function' ? hooks.wake : function () {},
            reduced: hooks && typeof hooks.reduced === 'function' ? hooks.reduced : function () { return false; }
        };
        const inner = MAKERS[d.type](d.params, rg, h);
        return {
            type: d.type,
            pass: d.pass === 'front' || d.pass === 'post' ? d.pass : 'back',
            get moving() { return inner.moving; },
            update: function (dt) { inner.update(dt); },
            dispose: function () { if (typeof inner.dispose === 'function') inner.dispose(); },
            draw: function (ctx, w, h, frameCtx) { inner.draw(ctx, w, h, frameCtx); }
        };
    }

    SG.stageFx = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
