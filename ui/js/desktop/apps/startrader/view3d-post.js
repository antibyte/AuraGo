/* StarTrader view3d-post: composer pipeline with two scene passes, bloom, grade, output and AA, plus the direct low path. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    const parts = ST.view3dParts = ST.view3dParts || {};

    function T3() { return root.AuraDriftThree || null; }

    const GRADE_VERT = 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    const GRADE_FRAG = [
        'uniform sampler2D tDiffuse; uniform vec3 uLift; uniform float uFlash; uniform vec3 uFlashColor;',
        'uniform float uWarp; uniform float uDamage; uniform float uGrain; uniform float uSeed; uniform float uAspect; uniform vec2 uRes;',
        'varying vec2 vUv;',
        'float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }',
        'void main() {',
        '  vec3 c;',
        '  if (uWarp > 0.001) {',
        '    vec2 dir = (vec2(0.5) - vUv) * uWarp * 0.06;',
        '    c = vec3(0.0);',
        '    for (int i = 0; i < 8; i++) c += texture2D(tDiffuse, vUv + dir * (float(i) / 7.0)).rgb;',
        '    c /= 8.0;',
        '  } else c = texture2D(tDiffuse, vUv).rgb;',
        '  c = max(c, vec3(0.0));',
        '  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));',
        '  c = mix(vec3(luma), c, 1.08);',
        '  c = max((c - 0.18) * 1.04 + 0.18, vec3(0.0));',
        '  c += uLift * 0.004 * (1.0 - smoothstep(0.0, 0.5, luma));',
        '  float mean = (c.r + c.g + c.b) / 3.0;',
        '  c *= mix(vec3(1.0), 1.0 + 0.06 * (c - vec3(mean)), smoothstep(0.4, 1.5, luma));',
        '  vec2 ar = vec2(uAspect, 1.0);',
        '  float v = length((vUv - 0.5) * ar) / (0.5 * length(ar));',
        '  c *= 1.0 - 0.32 * smoothstep(0.45, 1.0, v);',
        '  c = mix(c, vec3(c.r * 1.2 + 0.08, c.g * 0.6, c.b * 0.6), clamp(uDamage, 0.0, 1.0) * smoothstep(0.55, 1.0, v));',
        '  c = mix(c, uFlashColor * 1.5, clamp(uFlash, 0.0, 1.0));',
        '  c += (hash(vUv * uRes + uSeed) - 0.5) * uGrain * (0.35 + luma);',
        '  gl_FragColor = vec4(max(c, vec3(0.0)), 1.0);',
        '}'
    ].join('\n');

    /* A loop-free edge-directed blur (the classic FXAA recipe) for the medium tier: no texture reads inside loops. */
    const AA_FRAG = [
        'uniform sampler2D tDiffuse; uniform vec2 uInv; varying vec2 vUv;',
        'float lm(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }',
        'void main() {',
        '  vec3 nw = texture2D(tDiffuse, vUv + vec2(-1.0, -1.0) * uInv).rgb;',
        '  vec3 ne = texture2D(tDiffuse, vUv + vec2(1.0, -1.0) * uInv).rgb;',
        '  vec3 sw = texture2D(tDiffuse, vUv + vec2(-1.0, 1.0) * uInv).rgb;',
        '  vec3 se = texture2D(tDiffuse, vUv + vec2(1.0, 1.0) * uInv).rgb;',
        '  vec4 mm = texture2D(tDiffuse, vUv);',
        '  float lNW = lm(nw), lNE = lm(ne), lSW = lm(sw), lSE = lm(se), lM = lm(mm.rgb);',
        '  float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));',
        '  float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));',
        '  vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));',
        '  float red = max((lNW + lNE + lSW + lSE) * 0.03125, 0.0078125);',
        '  dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + red), vec2(-8.0), vec2(8.0)) * uInv;',
        '  vec3 a = 0.5 * (texture2D(tDiffuse, vUv + dir * (1.0 / 3.0 - 0.5)).rgb + texture2D(tDiffuse, vUv + dir * (2.0 / 3.0 - 0.5)).rgb);',
        '  vec3 b = a * 0.5 + 0.25 * (texture2D(tDiffuse, vUv + dir * -0.5).rgb + texture2D(tDiffuse, vUv + dir * 0.5).rgb);',
        '  float lB = lm(b);',
        '  gl_FragColor = vec4((lB < lMin || lB > lMax) ? a : b, mm.a);',
        '}'
    ].join('\n');

    function create(K) {
        let q = K.q;
        let disposed = false;
        let composer = null;
        let rt = null;
        let enabled = false;
        let nearPass = null, farPass = null, gradePass = null, bloom = null, aaPass = null, outPass = null;
        let swapped = false;
        let opts = { grain: !!(K.opts && K.opts.grain), reducedMotion: !!(K.opts && K.opts.reducedMotion) };
        let sceneCalls = 0, sceneTris = 0;
        let passNames = [];
        let aaName = 'none';
        let uni = null;
        let gradeLift = [0.02, 0.02, 0.03];
        let swapScene = null, swapCamera = null;
        let aaMat = null;

        function T() { return K.T || T3(); }

        function ensureUniforms() {
            if (uni) return uni;
            const t3 = T();
            uni = {
                uFlash: { value: 0 }, uFlashColor: { value: t3 ? new t3.Vector3(1, 1, 1) : { x: 1, y: 1, z: 1, set: function () {} } },
                uWarp: { value: 0 }, uDamage: { value: 0 }
            };
            return uni;
        }

        function lin(hex) {
            const t3 = T();
            if (!t3) return [0.02, 0.02, 0.03];
            const c = new t3.Color(hex);
            return [c.r, c.g, c.b];
        }

        function drop() {
            if (composer) {
                try {
                    composer.passes.forEach(function (p) { if (p && p.dispose) p.dispose(); });
                    if (composer.renderTarget1) composer.renderTarget1.dispose();
                    if (composer.renderTarget2) composer.renderTarget2.dispose();
                    composer.dispose();
                } catch (e) { /* partially built */ }
            }
            if (rt) { try { rt.dispose(); } catch (e) { /* ignore */ } }
            composer = null; rt = null; nearPass = null; farPass = null; gradePass = null; bloom = null; aaPass = null; aaMat = null; outPass = null;
            enabled = false;
            passNames = [];
            aaName = 'none';
        }

        function build() {
            drop();
            const t3 = T();
            if (!t3 || !q || !q.post) return;
            if (!(t3.EffectComposer && t3.RenderPass && t3.ShaderPass && t3.OutputPass)) return;
            ensureUniforms();
            const w = Math.max(1, K.size.w | 0), h = Math.max(1, K.size.h | 0), dpr = K.size.dpr || 1;
            try {
                rt = new t3.WebGLRenderTarget(4, 4, { type: t3.HalfFloatType, samples: q.msaa | 0 });
                composer = new t3.EffectComposer(K.renderer, rt);
                composer.setPixelRatio(dpr);
                composer.setSize(w, h);
                farPass = new t3.RenderPass(K.far.scene, K.far.camera);
                nearPass = new t3.RenderPass(K.near.scene, K.near.camera);
                nearPass.clear = false;
                nearPass.clearDepth = true;
                const baseRender = nearPass.render.bind(nearPass);
                nearPass.render = function (r, wb, rb, d, m) {
                    baseRender(r, wb, rb, d, m);
                    sceneCalls = r.info.render.calls;
                    sceneTris = r.info.render.triangles;
                };
                const baseFar = farPass.render.bind(farPass);
                farPass.render = function (r, wb, rb, d, m) {
                    baseFar(r, wb, rb, d, m);
                    if (!nearPass.enabled) { sceneCalls = r.info.render.calls; sceneTris = r.info.render.triangles; }
                };
                composer.addPass(farPass);
                composer.addPass(nearPass);
                passNames = ['far', 'near'];
                if (q.bloom !== 'off' && t3.UnrealBloomPass) {
                    const half = q.bloom === 'half';
                    bloom = new t3.UnrealBloomPass(new t3.Vector2(w, h), half ? 0.7 : 0.6, 0.45, 1.0);
                    if (half) {
                        const base = bloom.setSize.bind(bloom);
                        bloom.setSize = function (bw, bh) { base(Math.max(2, bw >> 1), Math.max(2, bh >> 1)); };
                        bloom.setSize(w, h);
                    }
                    composer.addPass(bloom);
                    passNames.push('bloom');
                }
                const mat = new t3.ShaderMaterial({
                    uniforms: {
                        tDiffuse: { value: null }, uLift: { value: new t3.Vector3(gradeLift[0], gradeLift[1], gradeLift[2]) },
                        uFlash: uni.uFlash, uFlashColor: uni.uFlashColor, uWarp: uni.uWarp, uDamage: uni.uDamage,
                        uGrain: { value: opts.grain ? 0.04 : 0 }, uSeed: { value: 0 }, uAspect: { value: w / h },
                        uRes: { value: new t3.Vector2(w * dpr, h * dpr) }
                    },
                    vertexShader: GRADE_VERT, fragmentShader: GRADE_FRAG, depthTest: false, depthWrite: false
                });
                gradePass = new t3.ShaderPass(mat);
                composer.addPass(gradePass);
                passNames.push('grade');
                outPass = new t3.OutputPass();
                composer.addPass(outPass);
                passNames.push('output');
                if (q.aa === 'smaa' && t3.SMAAPass) { aaPass = new t3.SMAAPass(); aaName = 'smaa'; }
                else if (q.aa !== 'none' && t3.ShaderPass) {
                    aaMat = new t3.ShaderMaterial({
                        uniforms: { tDiffuse: { value: null }, uInv: { value: new t3.Vector2(1 / (w * dpr), 1 / (h * dpr)) } },
                        vertexShader: GRADE_VERT, fragmentShader: AA_FRAG, depthTest: false, depthWrite: false
                    });
                    aaPass = new t3.ShaderPass(aaMat);
                    aaName = 'fxaa';
                }
                if (aaPass) { composer.addPass(aaPass); passNames.push(aaName); }
                composer.setSize(w, h);
                applySwap();
                enabled = true;
            } catch (e) {
                drop();
                if (root.console && root.console.warn) root.console.warn('view3d-post: composer unavailable, using direct render', e);
            }
        }

        function applySwap() {
            if (!farPass || !nearPass) return;
            if (swapped && swapScene) {
                farPass.scene = swapScene; farPass.camera = swapCamera;
                nearPass.enabled = false;
            } else {
                farPass.scene = K.far.scene; farPass.camera = K.far.camera;
                nearPass.enabled = true;
            }
        }

        function setGrade(palette, o) {
            if (palette && palette.a) {
                gradeLift = lin(palette.a);
                if (gradePass) gradePass.uniforms.uLift.value.set(gradeLift[0], gradeLift[1], gradeLift[2]);
            }
            if (o) {
                if (o.grain !== undefined) opts.grain = !!o.grain;
                if (o.reducedMotion !== undefined) opts.reducedMotion = !!o.reducedMotion;
                if (gradePass) gradePass.uniforms.uGrain.value = opts.grain ? 0.04 : 0;
            }
        }

        function renderDirect() {
            const r = K.renderer;
            const auto = r.autoClear;
            r.autoClear = false;
            r.setRenderTarget(null);
            r.clear();
            if (swapped && swapScene) {
                r.render(swapScene, swapCamera);
                sceneCalls = r.info.render.calls; sceneTris = r.info.render.triangles;
            } else {
                r.render(K.far.scene, K.far.camera);
                r.clearDepth();
                r.render(K.near.scene, K.near.camera);
                sceneCalls = r.info.render.calls; sceneTris = r.info.render.triangles;
            }
            r.autoClear = auto;
        }

        function render() {
            if (disposed || !K.renderer) return;
            if (enabled && composer) {
                if (gradePass) {
                    gradePass.uniforms.uSeed.value = opts.reducedMotion ? 0 : (K.time * 61.7) % 97;
                }
                try {
                    composer.render(K.dt || 0);
                    return;
                } catch (e) {
                    enabled = false;
                    if (root.console && root.console.warn) root.console.warn('view3d-post: composer failed, using direct render', e);
                }
            }
            renderDirect();
        }

        /* Links the programs of the composer's passes one pass per call (the others switched off for that call), so the first
           real picture does not link them all in one stretch. Returns true while passes remain. */
        function warmPass(i) {
            if (disposed || !enabled || !composer || !composer.passes) return false;
            const list = composer.passes;
            if (i >= list.length) return false;
            const was = list.map(function (p) { return p.enabled; });
            try {
                list.forEach(function (p, k) { p.enabled = k === i && was[k]; });
                if (list[i].enabled) composer.render(0);
            } catch (e) { /* the real render reports it */ } finally {
                list.forEach(function (p, k) { p.enabled = was[k]; });
            }
            return i + 1 < list.length;
        }

        function resize(w, h, dpr) {
            if (!composer) return;
            composer.setPixelRatio(dpr);
            composer.setSize(w, h);
            if (aaMat) aaMat.uniforms.uInv.value.set(1 / Math.max(1, w * dpr), 1 / Math.max(1, h * dpr));
            if (gradePass) {
                gradePass.uniforms.uAspect.value = w / Math.max(1, h);
                gradePass.uniforms.uRes.value.set(w * dpr, h * dpr);
            }
        }

        function setTier(nq) {
            q = nq || q;
            if (disposed) return;
            build();
        }

        function dispose() {
            if (disposed) return;
            disposed = true;
            drop();
            swapScene = null; swapCamera = null; swapped = false;
        }

        ensureUniforms();
        if (T() && K.renderer) build();
        if (K.palette) setGrade(K.palette, opts);

        const api = {
            get enabled() { return enabled && !disposed; },
            render: render,
            warmPass: warmPass,
            /* the render target the composer draws the scenes to (null without a composer): shader programs are keyed by it */
            target: function () { return enabled && !disposed ? rt : null; },
            setSystem: function () {},
            update: function () {},
            resize: resize,
            setTier: setTier,
            setGrade: setGrade,
            uniforms: function () { return ensureUniforms(); },
            swapScene: function (scene, camera) {
                swapped = !!scene;
                swapScene = scene || null;
                swapCamera = camera || null;
                applySwap();
            },
            restore: function () { if (!disposed) build(); },
            dispose: dispose,
            stats: function () { return { passes: passNames.slice(), bloom: enabled && bloom ? q.bloom : 'off', aa: enabled ? aaName : 'none', sceneCalls: sceneCalls, sceneTriangles: sceneTris }; }
        };
        return api;
    }

    parts.post = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
