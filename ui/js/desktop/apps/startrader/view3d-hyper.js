/* StarTrader view3d-hyper: the jump sequence of spool, flash, palette tunnel, flash and arrival, returned as a Promise. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    const parts = ST.view3dParts = ST.view3dParts || {};

    function T3() { return root.AuraDriftThree || null; }

    const TUNNEL_VERT = 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    const TUNNEL_FRAG = [
        'uniform float uT; uniform vec3 uA; uniform vec3 uB; uniform vec3 uC; uniform float uSrgb;',
        'varying vec2 vUv;',
        'float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }',
        'float nz(vec2 p, float per) {',
        '  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);',
        '  float x0 = mod(i.x, per); float x1 = mod(i.x + 1.0, per);',
        '  return mix(mix(hash(vec2(x0, i.y)), hash(vec2(x1, i.y)), f.x), mix(hash(vec2(x0, i.y + 1.0)), hash(vec2(x1, i.y + 1.0)), f.x), f.y);',
        '}',
        'void main() {',
        '  float s = uT;',
        '  float st1 = pow(nz(vec2(vUv.x * 48.0, vUv.y * 6.0 - s), 48.0), 6.0);',
        '  float st2 = pow(nz(vec2(vUv.x * 96.0, vUv.y * 3.5 - s * 0.7), 96.0), 7.0);',
        '  float streaks = st1 + st2 * 0.7;',
        '  float n2 = nz(vec2(vUv.x * 6.0, vUv.y * 2.0 - s * 0.2), 6.0);',
        '  vec3 col = mix(uA, uB, n2) * 0.6 + uC * streaks * 3.0;',
        '  col += uC * pow(1.0 - vUv.y, 8.0) * 2.0;',
        '  gl_FragColor = vec4(uSrgb > 0.5 ? pow(max(col, vec3(0.0)), vec3(0.4545)) : col, 1.0);',
        '}'
    ].join('\n');
    const QUAD_VERT = 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }';
    const QUAD_FRAG = 'uniform vec3 uColor; uniform float uOpacity;\nvoid main() { gl_FragColor = vec4(uColor, uOpacity); }';

    function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
    function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
    function lerp(a, b, t) { return a + (b - a) * t; }
    function hexRgb(hex) {
        const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
        const n = m ? parseInt(m[1], 16) : 0;
        return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
    }

    function create(K, post) {
        let disposed = false;
        let run = null;
        let phase = 'idle';
        let scene = null, cam = null, tunnel = null, glow = null, glowTex = null, quad = null, tunnelMat = null;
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
        function removeObj(o) { if (o && o.parent) o.parent.remove(o); }
        function direct() { return !(post && post.enabled); }
        function uni() { return post && typeof post.uniforms === 'function' ? post.uniforms() : null; }
        function lin(hex) {
            const c = new (T().Color)(hex);
            return [c.r, c.g, c.b];
        }

        function ensureQuad() {
            if (quad) return;
            const t3 = T();
            const geo = own(new t3.PlaneGeometry(2, 2));
            const mat = own(new t3.ShaderMaterial({
                uniforms: { uColor: { value: new t3.Vector3() }, uOpacity: { value: 0 } },
                vertexShader: QUAD_VERT, fragmentShader: QUAD_FRAG, transparent: true, depthTest: false, depthWrite: false
            }));
            quad = new t3.Mesh(geo, mat);
            quad.renderOrder = 9999;
            quad.frustumCulled = false;
            quad.visible = false;
        }

        function placeQuad(target) {
            ensureQuad();
            if (quad.parent !== target) { removeObj(quad); if (target) target.add(quad); }
        }

        function ensureTunnel() {
            if (scene) return;
            const t3 = T();
            scene = new t3.Scene();
            scene.background = new t3.Color(0x000000);
            cam = new t3.PerspectiveCamera(55, Math.max(0.2, K.size.w / Math.max(1, K.size.h)), 0.1, 4000);
            const geo = own(new t3.CylinderGeometry(30, 30, 1200, 48, 1, true));
            geo.rotateX(Math.PI / 2);
            tunnelMat = own(new t3.ShaderMaterial({
                uniforms: {
                    uT: { value: 0 }, uA: { value: new t3.Vector3() }, uB: { value: new t3.Vector3() }, uC: { value: new t3.Vector3() },
                    uSrgb: { value: 0 }
                },
                vertexShader: TUNNEL_VERT, fragmentShader: TUNNEL_FRAG, side: t3.BackSide, depthWrite: false
            }));
            tunnel = new t3.Mesh(geo, tunnelMat);
            tunnel.position.z = -600;
            tunnel.frustumCulled = false;
            scene.add(tunnel);
            const doc = root.document;
            if (doc && typeof doc.createElement === 'function') {
                const cv = doc.createElement('canvas');
                cv.width = 128;
                cv.height = 128;
                const g = cv.getContext('2d');
                if (g) {
                    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
                    gr.addColorStop(0, 'rgba(255,255,255,1)');
                    gr.addColorStop(0.3, 'rgba(255,255,255,0.45)');
                    gr.addColorStop(1, 'rgba(255,255,255,0)');
                    g.fillStyle = gr;
                    g.fillRect(0, 0, 128, 128);
                    glowTex = own(new t3.CanvasTexture(cv));
                    glowTex.colorSpace = t3.SRGBColorSpace;
                    glow = new t3.Sprite(own(new t3.SpriteMaterial({
                        map: glowTex, blending: t3.AdditiveBlending, transparent: true, depthWrite: false
                    })));
                    glow.position.set(0, 0, -1150);
                    glow.scale.setScalar(700);
                    scene.add(glow);
                }
            }
        }

        function fovSet(c, f) {
            if (c && c.fov !== f) { c.fov = f; c.updateProjectionMatrix(); }
        }

        function setFov(f) {
            fovSet(K.near.camera, f); fovSet(K.far.camera, f); fovSet(cam, f);
        }

        function setFlash(v) {
            /* the jump flash never covers the picture completely: the streaks of the warp stay visible through it */
            if (run && !run.reduced) v *= 0.5;
            const u = uni();
            if (u) u.uFlash.value = v;
            if (quad) {
                quad.material.uniforms.uOpacity.value = v;
                quad.visible = direct() && v > 0.002;
            }
        }

        function swapIn(on) {
            if (!run || run.swapped === on) return;
            run.swapped = on;
            if (post && typeof post.swapScene === 'function') {
                if (on) post.swapScene(scene, cam); else post.swapScene(null, null);
            }
            if (direct()) placeQuad(on ? scene : K.near.scene);
        }

        function callMid() {
            if (!run || run.midDone) return;
            run.midDone = true;
            try { if (run.opts && typeof run.opts.mid === 'function') run.opts.mid(); } catch (e) {
                if (root.console && root.console.warn) root.console.warn('view3d-hyper: mid callback failed', e);
            }
        }

        function finish() {
            if (!run) return;
            const r = run;
            run = null;
            const u = uni();
            if (r.swapped && post && typeof post.swapScene === 'function') post.swapScene(null, null);
            if (u) { u.uFlash.value = 0; u.uWarp.value = 0; }
            if (quad) { quad.visible = false; quad.material.uniforms.uOpacity.value = 0; removeObj(quad); }
            if (!r.reduced && T()) setFov(55);
            phase = 'idle';
            r.resolve();
        }

        function start(opts) {
            if (run) return run.promise;
            const o = opts || {};
            if (disposed || !T()) {
                try { if (typeof o.mid === 'function') o.mid(); } catch (e) { /* ignore */ }
                return Promise.resolve();
            }
            const reduced = !!(K.opts && K.opts.reducedMotion);
            if (o.light && reduced) return Promise.resolve();
            const pal = o.palette || K.palette || { a: '#4a6fa5', b: '#c9783a', c: '#f4e3b8', sky: '#05060a' };
            const D = o.light ? 1.9 : (reduced ? 1.2 : (o.duration > 0 ? o.duration : 3.0));
            let resolve = null;
            const promise = new Promise(function (res) { resolve = res; });
            run = { t: 0, D: D, reduced: reduced, opts: o, pal: pal, midDone: false, swapped: false, resolve: resolve, promise: promise, tz: 0, roll: 0, shakeT: 0, light: !!o.light };
            const u = uni();
            if (!reduced) {
                ensureTunnel();
                const k = o.light ? 0.45 : 1; /* the quick travel variant is dimmer */
                const a = lin(pal.a).map(function (x) { return x * k; }), b = lin(pal.b).map(function (x) { return x * k; }), c = lin(pal.c).map(function (x) { return x * k; });
                tunnelMat.uniforms.uA.value.set(a[0], a[1], a[2]);
                tunnelMat.uniforms.uB.value.set(b[0], b[1], b[2]);
                tunnelMat.uniforms.uC.value.set(c[0], c[1], c[2]);
                tunnelMat.uniforms.uSrgb.value = direct() ? 1 : 0;
                if (glow) glow.material.color.set(pal.c).multiplyScalar(o.light ? 2 : 6);
                tunnelMat.uniforms.uT.value = 0;
                cam.rotation.set(0, 0, 0);
                if (u) u.uFlashColor.value.set(c[0], c[1], c[2]);
            } else {
                const s = lin(pal.sky);
                if (u) u.uFlashColor.value.set(s[0] * 0.5 / 1.5, s[1] * 0.5 / 1.5, s[2] * 0.5 / 1.5);
            }
            if (direct()) {
                ensureQuad();
                const rgb = hexRgb(reduced ? pal.sky : pal.c);
                const k = reduced ? 0.5 : 1;
                quad.material.uniforms.uColor.value.set(rgb[0] * k, rgb[1] * k, rgb[2] * k);
                placeQuad(K.near.scene);
            }
            phase = reduced ? 'fade-out' : 'spool';
            return promise;
        }

        function updateReduced() {
            const t = run.t;
            if (t < 0.4) { phase = 'fade-out'; setFlash(smooth(t / 0.4)); } else if (t < 0.8) {
                phase = 'hold'; setFlash(1);
                if (t >= 0.6) callMid();
            } else { phase = 'fade-in'; setFlash(1 - smooth((t - 0.8) / 0.4)); }
        }

        function warpSet(v) {
            const u = uni();
            if (u && !direct()) u.uWarp.value = v;
        }

        /* The quick travel variant (1.9 s from the 'travel' event; the sim drops the ship out 1.4 s in): a short tunnel, a mild flash. */
        function updateLight(dt) {
            const t = run.t;
            const warp = warpSet;
            if (t < 0.15) {
                phase = 'spool';
                const p = smooth(t / 0.15);
                warp(p); run.fov = lerp(55, 68, p); setFlash(0.6 * p);
                if (t >= 0.1) swapIn(true);
            } else if (t < 1.25) {
                phase = 'tunnel';
                swapIn(true);
                warp(1); run.fov = 68;
                setFlash(0.6 * (1 - clamp((t - 0.15) / 0.2, 0, 1)));
                run.tz += dt * lerp(2, 9, clamp((t - 0.15) / 1.1, 0, 1));
                run.roll += dt * 0.3;
                tunnelMat.uniforms.uT.value = run.tz;
                cam.rotation.z = run.roll;
            } else if (t < 1.45) {
                phase = 'flash2';
                warp(1); run.fov = 68; setFlash(0.6 * clamp((t - 1.25) / 0.15, 0, 1));
                if (t >= 1.38) swapIn(false);
            } else {
                phase = 'arrive';
                swapIn(false);
                const p = clamp((t - 1.45) / 0.45, 0, 1);
                setFlash(0.6 * (1 - p)); warp(1 - p); run.fov = lerp(68, 55, smooth(p));
            }
            if (K.near.camera) setFov(run.fov);
            if (cam) { cam.aspect = Math.max(0.2, K.size.w / Math.max(1, K.size.h)); cam.updateProjectionMatrix(); }
        }

        function updateFull(dt) {
            if (run.light) return updateLight(dt);
            const tn = run.t / (run.D / 3.0);
            const warp = warpSet;
            if (tn < 0.45) {
                phase = 'spool';
                const p = smooth(tn / 0.45);
                warp(p); run.fov = lerp(55, 85, p); setFlash(0);
                run.shakeT -= dt;
                if (run.shakeT <= 0) { run.shakeT = 0.25; if (K.shake) K.shake(1.5); }
            } else if (tn < 0.6) {
                phase = 'flash';
                warp(1); run.fov = 85; setFlash(clamp((tn - 0.45) / 0.15, 0, 1));
                if (tn >= 0.55) swapIn(true);
            } else if (tn < 2.4) {
                phase = 'tunnel';
                swapIn(true);
                warp(1); run.fov = 85;
                setFlash(1 - clamp((tn - 0.6) / 0.2, 0, 1));
                const speed = lerp(2, 14, clamp((tn - 0.6) / 1.8, 0, 1));
                run.tz += dt * speed;
                run.roll += dt * 0.6;
                tunnelMat.uniforms.uT.value = run.tz;
                cam.rotation.z = run.roll;
                if (tn >= 1.5) callMid();
            } else if (tn < 2.6) {
                phase = 'flash2';
                warp(1); run.fov = 85; setFlash(clamp((tn - 2.4) / 0.2, 0, 1));
                if (tn >= 2.5) swapIn(false);
            } else {
                phase = 'arrive';
                swapIn(false);
                const p = clamp((tn - 2.6) / 0.4, 0, 1);
                setFlash(1 - p); warp(1 - p); run.fov = lerp(85, 55, smooth(p));
            }
            if (K.near.camera) setFov(run.fov);
            if (cam) cam.aspect = Math.max(0.2, K.size.w / Math.max(1, K.size.h));
            if (cam) cam.updateProjectionMatrix();
        }

        function update(dtIn) {
            if (!run || disposed) return;
            const dt = clamp(dtIn || 0, 0, 0.1);
            run.t += dt;
            if (run.reduced) updateReduced(); else updateFull(dt);
            if (run && run.t >= run.D) {
                callMid();
                finish();
            }
        }

        function cancel() {
            if (run) finish();
        }

        function restore() {
            if (disposed) return;
            if (run) cancel();
            [tunnelMat, quad && quad.material].forEach(function (m) { if (m) m.needsUpdate = true; });
            if (glowTex) glowTex.needsUpdate = true;
        }

        function dispose() {
            if (disposed) return;
            if (run) finish();
            disposed = true;
            removeObj(quad);
            mine.forEach(function (o) { if (o && typeof o.dispose === 'function') o.dispose(); });
            mine.clear();
            if (glow) glow.material.dispose();
            scene = null; cam = null; tunnel = null; glow = null; quad = null;
        }

        return {
            start: start, setSystem: function () {}, setTier: function () {}, stats: function () { return { active: !!run, phase: phase }; },
            update: update, cancel: cancel, restore: restore, dispose: dispose,
            get active() { return !!run; },
            get phase() { return phase; }
        };
    }

    parts.hyper = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
