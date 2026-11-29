/* StarTrader view3d-fx-particles: CPU particle pool drawn as an alpha batch and an additive batch of atlas points. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    const parts = ST.view3dParts = ST.view3dParts || {};

    function T3() { return root.AuraDriftThree || null; }

    const CELL = 192;                 // px of one atlas cell in the composite atlas
    const COLS = 3;
    const ROWS = 6;                   // rows 0-2 fx-particles, rows 3-5 fx-debris
    const DEBRIS_BASE = 9;            // atlas frame of the first debris fragment
    const FX_DEFAULT = { spark: 0, streak: 1, glow: 2, shieldArc: 3, impact: 4, smokeA: 5, smokeB: 6, warp: 7, flare: 8 };

    function fxIds() {
        return (ST.art && ST.art.FX) || Object.assign({ particles: 'fx-particles', debris: 'fx-debris' }, FX_DEFAULT);
    }

    const linCache = new Map();
    function lin(hex) {
        let v = linCache.get(hex);
        if (v) return v;
        const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
        const n = m ? parseInt(m[1], 16) : 0xffffff;
        v = [Math.pow(((n >> 16) & 255) / 255, 2.2), Math.pow(((n >> 8) & 255) / 255, 2.2), Math.pow((n & 255) / 255, 2.2)];
        if (linCache.size > 200) linCache.clear();
        linCache.set(hex, v);
        return v;
    }

    function readyImage(id) {
        try {
            if (!ST.art || typeof ST.art.image !== 'function') return null;
            const img = ST.art.image(id);
            if (img && (img.complete !== false) && (img.naturalWidth || img.width)) return img;
        } catch (e) { /* art not ready */ }
        return null;
    }

    function drawShards(g, y0) {
        let s = 7;
        const rnd = function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
        for (let i = 0; i < 9; i++) {
            const cx = (i % 3) * CELL + CELL / 2;
            const cy = y0 + Math.floor(i / 3) * CELL + CELL / 2;
            const n = 5 + Math.floor(rnd() * 3);
            const v = 90 + Math.floor(rnd() * 80);
            g.fillStyle = 'rgb(' + v + ',' + Math.round(v * 0.96) + ',' + Math.round(v * 0.9) + ')';
            g.beginPath();
            for (let k = 0; k < n; k++) {
                const a = (k / n) * Math.PI * 2 + rnd() * 0.5;
                const r = CELL * (0.18 + rnd() * 0.22);
                if (k === 0) g.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
                else g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
            }
            g.closePath();
            g.fill();
            g.strokeStyle = 'rgba(255,240,220,0.55)';
            g.lineWidth = 3;
            g.stroke();
        }
    }

    function buildAtlas(particleSrc) {
        const doc = root.document;
        if (!doc || typeof doc.createElement !== 'function') return null;
        const cv = doc.createElement('canvas');
        cv.width = COLS * CELL;
        cv.height = ROWS * CELL;
        const g = cv.getContext('2d');
        if (!g) return null;
        const fx = fxIds();
        let p = particleSrc || readyImage(fx.particles);
        if (!p) p = parts.fxShaders && parts.fxShaders.fallbackParticles ? parts.fxShaders.fallbackParticles() : null;
        if (p) g.drawImage(p, 0, 0, p.naturalWidth || p.width, p.naturalHeight || p.height, 0, 0, COLS * CELL, 3 * CELL);
        const d = readyImage(fx.debris);
        if (d) g.drawImage(d, 0, 0, d.naturalWidth || d.width, d.naturalHeight || d.height, 0, 3 * CELL, COLS * CELL, 3 * CELL);
        else drawShards(g, 3 * CELL);
        return cv;
    }

    function create(K) {
        const state = { disposed: false, tex: null, particleSrc: null, forced: false, unsub: null };
        let q = K.q;
        let alphaB = null;
        let addB = null;
        const mine = new Set();

        function T() { return K.T || T3(); }
        function own(x) {
            if (x) mine.add(x);
            return x;
        }
        function disown(x) {
            if (!x) return;
            mine.delete(x);
            if (typeof x.dispose === 'function') x.dispose();
        }
        function rnd() { return Math.random(); }
        function rr(a, b) { return a + (b - a) * rnd(); }

        /* 1 while the picture is drawn without the composer (tier without post, or the composer failed): the shaders encode sRGB themselves */
        function srgbFlag() { return typeof K.srgb === 'function' ? K.srgb() : (q && q.post === false ? 1 : 0); }

        function makeBatch(cap, additive) {
            const t3 = T();
            const geo = new t3.BufferGeometry();
            const pos = new t3.BufferAttribute(new Float32Array(cap * 3), 3);
            const size = new t3.BufferAttribute(new Float32Array(cap), 1);
            const col = new t3.BufferAttribute(new Float32Array(cap * 4), 4);
            const frm = new t3.BufferAttribute(new Float32Array(cap), 1);
            [pos, size, col, frm].forEach(function (a) { a.setUsage(t3.DynamicDrawUsage); });
            geo.setAttribute('position', pos);
            geo.setAttribute('aSize', size);
            geo.setAttribute('aCol', col);
            geo.setAttribute('aFrame', frm);
            geo.setDrawRange(0, 0);
            const S = parts.fxShaders;
            const mat = new t3.ShaderMaterial({
                uniforms: {
                    map: { value: state.tex }, uScale: { value: 1 }, uDpr: { value: 1 },
                    uGrid: { value: new t3.Vector2(COLS, ROWS) }, uSrgb: { value: srgbFlag() }
                },
                vertexShader: S.points.vertex, fragmentShader: S.points.fragment,
                transparent: true, depthWrite: false, depthTest: true,
                blending: additive ? t3.AdditiveBlending : t3.NormalBlending
            });
            const pts = new t3.Points(geo, mat);
            pts.frustumCulled = false;
            pts.renderOrder = additive ? 20 : 19;
            pts.visible = !!state.tex;
            K.near.scene.add(pts);
            own(geo);
            own(mat);
            return {
                cap: cap, add: additive, head: 0, used: 0, geo: geo, mat: mat, pts: pts,
                pos: pos, size: size, col: col, frm: frm,
                x: new Float32Array(cap), y: new Float32Array(cap), h: new Float32Array(cap),
                vx: new Float32Array(cap), vy: new Float32Array(cap), vh: new Float32Array(cap),
                life: new Float32Array(cap), age: new Float32Array(cap), sz: new Float32Array(cap),
                grow: new Float32Array(cap), drag: new Float32Array(cap),
                r: new Float32Array(cap), g: new Float32Array(cap), b: new Float32Array(cap), f: new Float32Array(cap)
            };
        }

        function freeBatch(b) {
            if (!b) return;
            if (b.pts.parent) b.pts.parent.remove(b.pts);
            disown(b.geo);
            disown(b.mat);
            ['position', 'aSize', 'aCol', 'aFrame'].forEach(function (n) { b.geo.deleteAttribute(n); });
        }

        function buildBatches() {
            freeBatch(alphaB);
            freeBatch(addB);
            const cap = Math.max(10, q.particles | 0);
            alphaB = makeBatch(Math.max(4, Math.floor(cap * 0.4)), false);
            addB = makeBatch(Math.max(6, cap - Math.floor(cap * 0.4)), true);
        }

        function rebuildTexture() {
            const T3x = T();
            if (!T3x) return;
            const cv = buildAtlas(state.particleSrc);
            if (!cv) return;
            if (!state.tex) {
                const tex = new T3x.CanvasTexture(cv);
                tex.colorSpace = T3x.SRGBColorSpace;
                tex.generateMipmaps = false;
                tex.minFilter = T3x.LinearFilter;
                tex.magFilter = T3x.LinearFilter;
                state.tex = own(tex);
                [alphaB, addB].forEach(function (b) {
                    if (b) { b.mat.uniforms.map.value = tex; b.pts.visible = true; }
                });
            } else {
                state.tex.image = cv;
                state.tex.needsUpdate = true;
            }
        }

        function emit(p) {
            if (state.disposed || !p || !alphaB) return;
            const b = p.add ? addB : alphaB;
            const i = b.head;
            b.head = (i + 1) % b.cap;
            if (i + 1 > b.used) b.used = i + 1;
            const c = lin(p.color);
            const k = p.bright !== undefined ? p.bright : (p.add ? 2 : 1);
            b.x[i] = p.x; b.y[i] = p.y; b.h[i] = p.h || 0;
            b.vx[i] = p.vx || 0; b.vy[i] = p.vy || 0; b.vh[i] = p.vh || 0;
            b.life[i] = Math.max(0.01, p.life); b.age[i] = 0;
            b.sz[i] = p.size; b.grow[i] = p.grow || 0;
            b.drag[i] = p.drag === undefined ? 0.8 : p.drag;
            b.r[i] = c[0] * k; b.g[i] = c[1] * k; b.b[i] = c[2] * k;
            b.f[i] = p.frame || 0;
        }

        function burst(kind, x, y, count, opts) {
            const o = opts || {};
            const fx = fxIds();
            const n = Math.max(0, Math.round(count));
            const spread = o.r || 0;
            const h = o.h || 0;
            for (let i = 0; i < n; i++) {
                const px = x + (rnd() - 0.5) * 2 * spread;
                const py = y + (rnd() - 0.5) * 2 * spread;
                const a = o.dir !== undefined ? o.dir + (rnd() - 0.5) * (o.arc === undefined ? 1.2 : o.arc) : rnd() * Math.PI * 2;
                if (kind === 'sparks') {
                    const sp = (o.speed || 140) * rr(0.35, 1);
                    emit({ x: px, y: py, h: h, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vh: rr(-20, 30),
                        life: rr(0.35, 0.85), size: rr(1.0, 2.0) * (o.size || 1), grow: -0.4,
                        color: o.color || '#ffb860', frame: fx.spark, add: true, drag: 1.2 });
                } else if (kind === 'smoke') {
                    const sp = rr(6, 26);
                    emit({ x: px, y: py, h: h, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vh: rr(2, 10),
                        life: rr(1.0, 1.6), size: rr(3, 5) * (o.size || 1), grow: o.grow === undefined ? 5 : o.grow,
                        color: o.color || '#8d8a86', frame: rnd() < 0.5 ? fx.smokeA : fx.smokeB, add: false, drag: 1.5 });
                } else if (kind === 'debris') {
                    const sp = (o.speed || 110) * rr(0.3, 1);
                    emit({ x: px, y: py, h: h, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vh: rr(-30, 30),
                        life: rr(1.0, 2.0), size: rr(2, 4) * (o.size || 1), grow: 0,
                        color: o.color || '#cfc8bc', frame: DEBRIS_BASE + Math.floor(rnd() * 9), add: false, drag: 0.6 });
                } else {
                    emit({ x: px, y: py, h: h, vx: o.vx || 0, vy: o.vy || 0, life: o.life || 0.3, size: o.size || 12,
                        grow: o.grow || 0, color: o.color || '#ffd9a0', frame: o.frame === undefined ? fx.glow : o.frame,
                        add: true, drag: 0.5 });
                }
            }
        }

        function stepBatch(b, dt, ox, oy) {
            const P = b.pos.array, S = b.size.array, C = b.col.array, F = b.frm.array;
            for (let i = 0; i < b.used; i++) {
                const j4 = i * 4;
                if (b.life[i] <= 0) { C[j4 + 3] = 0; continue; }
                b.age[i] += dt;
                const t = b.age[i] / b.life[i];
                if (t >= 1) { b.life[i] = 0; C[j4 + 3] = 0; continue; }
                if (dt > 0) {
                    const damp = Math.exp(-b.drag[i] * dt);
                    b.vx[i] *= damp; b.vy[i] *= damp; b.vh[i] *= damp;
                    b.x[i] += b.vx[i] * dt; b.y[i] += b.vy[i] * dt; b.h[i] += b.vh[i] * dt;
                    b.sz[i] = Math.max(0.01, b.sz[i] + b.grow[i] * dt);
                }
                const j3 = i * 3;
                P[j3] = b.x[i] - ox; P[j3 + 1] = b.h[i]; P[j3 + 2] = -(b.y[i] - oy);
                S[i] = b.sz[i];
                C[j4] = b.r[i]; C[j4 + 1] = b.g[i]; C[j4 + 2] = b.b[i];
                C[j4 + 3] = b.add ? (1 - t) * (1 - t) : Math.sin(Math.PI * t) * 0.85;
                F[i] = b.f[i];
            }
            b.pos.needsUpdate = true; b.size.needsUpdate = true; b.col.needsUpdate = true; b.frm.needsUpdate = true;
            b.geo.setDrawRange(0, b.used);
        }

        function update() {
            if (state.disposed || !alphaB) return;
            const dt = K.dt || 0;
            const ox = K.origin.x, oy = K.origin.y;
            const cam = K.near.camera;
            const fov = (cam.fov || 55) * Math.PI / 180;
            const scale = Math.max(1, K.size.h) / (2 * Math.tan(fov / 2));
            let dpr = K.size.dpr || 1;
            if (K.renderer && typeof K.renderer.getPixelRatio === 'function') dpr = K.renderer.getPixelRatio() || dpr;
            const sf = srgbFlag();
            for (let k = 0; k < 2; k++) {
                const b = k === 0 ? alphaB : addB;
                b.mat.uniforms.uScale.value = scale;
                b.mat.uniforms.uDpr.value = dpr;
                b.mat.uniforms.uSrgb.value = sf;
                stepBatch(b, dt, ox, oy);
            }
        }

        function liveCount(b) {
            let n = 0;
            for (let i = 0; i < b.used; i++) if (b.life[i] > 0) n++;
            return n;
        }

        function pull() {
            if (state.disposed) return;
            rebuildTexture();
        }

        function setAtlas(src) {
            state.forced = !src;
            state.particleSrc = src && src.img ? src.img : (src && (src.naturalWidth || src.width) ? src : null);
            if (state.tex) { disown(state.tex); state.tex = null; }
            rebuildTexture();
        }

        function setTier(nq) {
            q = nq || q;
            if (state.disposed || !T()) return;
            buildBatches();
        }

        function restore() {
            if (state.disposed) return;
            if (state.tex) state.tex.needsUpdate = true;
            [alphaB, addB].forEach(function (b) {
                if (!b) return;
                b.mat.needsUpdate = true;
                b.pos.needsUpdate = true; b.size.needsUpdate = true; b.col.needsUpdate = true; b.frm.needsUpdate = true;
            });
        }

        function dispose() {
            if (state.disposed) return;
            state.disposed = true;
            if (state.unsub) { try { state.unsub(); } catch (e) { /* ignore */ } state.unsub = null; }
            freeBatch(alphaB);
            freeBatch(addB);
            alphaB = null; addB = null;
            if (state.tex) { disown(state.tex); state.tex = null; }
            mine.forEach(function (o) { if (o && typeof o.dispose === 'function') o.dispose(); });
            mine.clear();
        }

        if (T()) {
            rebuildTexture();
            buildBatches();
            if (ST.art && typeof ST.art.onChange === 'function') {
                try {
                    state.unsub = ST.art.onChange(function (id) {
                        if (id === 'fx-particles' || id === 'fx-debris' || id === '*atlas') pull();
                    });
                } catch (e) { state.unsub = null; }
            }
        }

        return {
            emit: emit, burst: burst, setAtlas: setAtlas, setSystem: function () {}, update: update, setTier: setTier, restore: restore,
            dispose: dispose,
            stats: function () { return { live: alphaB ? liveCount(alphaB) + liveCount(addB) : 0, cap: alphaB ? alphaB.cap + addB.cap : 0 }; }
        };
    }

    parts.particles = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
