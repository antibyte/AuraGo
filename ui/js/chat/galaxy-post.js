/* Finishing of a chat scene: HDR target, glow and the composite. The composite of the Galaxy theme brings tone curve,
   calm chat lane and the ripples that a gravitational wave draws through the whole picture; other scenes hand in their own. */
(() => {
    'use strict';

    const VERTEX = 'out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
    const HEAD = 'precision highp float; in vec2 vUv; out vec4 color; uniform sampler2D uMap; uniform vec2 uTexel;';

    const BLIT = HEAD + 'void main() { color = vec4(texture(uMap, vUv).rgb, 1.0); }';

    // Taps weighted by brightness, so that one hot star cannot make the glow flicker.
    const BRIGHT = HEAD + `
        uniform float uSpread; uniform vec2 uKnee;
        vec3 sum = vec3(0.0); float total = 0.0;
        void tap(float x, float y) {
            vec3 c = min(texture(uMap, vUv + uTexel * vec2(x, y) * uSpread).rgb, vec3(24.0));
            float w = 1.0 / (1.0 + max(c.r, max(c.g, c.b))); sum += c * w; total += w;
        }
        void main() {
            tap(-1.0, -1.0); tap(1.0, -1.0); tap(-1.0, 1.0); tap(1.0, 1.0);
            vec3 c = sum / total; float peak = max(c.r, max(c.g, c.b));
            color = vec4(c * smoothstep(uKnee.x, uKnee.y, peak), 1.0);
        }`;

    const DOWN = HEAD + `
        vec3 t(float x, float y) { return texture(uMap, vUv + uTexel * vec2(x, y)).rgb; }
        void main() {
            vec3 a = t(-2.0, 2.0), b = t(0.0, 2.0), c = t(2.0, 2.0), d = t(-2.0, 0.0), e = t(0.0, 0.0), f = t(2.0, 0.0);
            vec3 g = t(-2.0, -2.0), h = t(0.0, -2.0), i = t(2.0, -2.0);
            vec3 s = (t(-1.0, 1.0) + t(1.0, 1.0) + t(-1.0, -1.0) + t(1.0, -1.0)) * 0.125;
            s += (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + e * 0.125;
            color = vec4(s, 1.0);
        }`;

    const UP = HEAD + `
        vec3 t(float x, float y) { return texture(uMap, vUv + uTexel * vec2(x, y)).rgb; }
        void main() {
            vec3 s = t(0.0, 0.0) * 4.0 + (t(1.0, 0.0) + t(-1.0, 0.0) + t(0.0, 1.0) + t(0.0, -1.0)) * 2.0;
            s += t(1.0, 1.0) + t(-1.0, 1.0) + t(1.0, -1.0) + t(-1.0, -1.0);
            color = vec4(s / 16.0 * 0.9, 1.0);
        }`;

    const COMPOSITE = HEAD + `
        uniform sampler2D uBloom;
        uniform vec2 uCenter, uWave[3];     // wave: radius in window heights, strength
        uniform vec3 uLane;                 // left and right edge of the chat, darkness
        uniform float uAspect, uStrength, uExposure;
        float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float curve(float x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
        vec3 tone(vec3 c) {
            float peak = max(c.r, max(c.g, c.b));
            // Per channel gives film-like highlights, by peak keeps the hue of the gas: a mix of both.
            vec3 film = vec3(curve(c.r), curve(c.g), curve(c.b));
            vec3 hue = c / max(peak, 1e-5) * curve(peak);
            return mix(film, mix(hue, vec3(curve(peak)), smoothstep(1.0, 9.0, peak) * 0.75), 0.6);
        }
        vec3 srgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
        void main() {
            vec2 p = (vUv - uCenter) * vec2(uAspect, 1.0); float r = length(p), bend = 0.0;
            for (int i = 0; i < 3; i++) {
                if (uWave[i].y <= 0.0) continue;
                float x = (r - uWave[i].x) / 0.075;
                bend += exp(-x * x * 0.55) * sin(x * 2.6) * uWave[i].y;
            }
            vec3 c;
            if (abs(bend) > 1e-5) {
                vec2 way = p / max(r, 1e-4) / vec2(uAspect, 1.0) * bend;
                // Explicit level: inside a branch the implicit one is undefined and leaves black dots.
                c = vec3(textureLod(uMap, vUv + way, 0.0).r, textureLod(uMap, vUv + way * 1.12, 0.0).g, textureLod(uMap, vUv + way * 1.24, 0.0).b);
                c *= 1.0 + clamp(bend * 16.0, -0.35, 0.55);
                c += vec3(0.16, 0.22, 0.34) * max(bend, 0.0) * 1.6;
            } else c = textureLod(uMap, vUv, 0.0).rgb;
            c = (c + texture(uBloom, vUv).rgb * uStrength) * uExposure;
            // The text lane is calmer. The brightest parts give way most, or they would shine through the glass.
            float lane = smoothstep(uLane.x - 0.09, uLane.x + 0.07, vUv.x) * (1.0 - smoothstep(uLane.y - 0.07, uLane.y + 0.09, vUv.x));
            float peak = max(c.r, max(c.g, c.b));
            c *= 1.0 - uLane.z * lane * mix(0.75, 1.0, smoothstep(0.1, 1.2, peak));
            vec2 v = (vUv - 0.5) * vec2(0.9, 1.0);
            c *= 1.0 - 0.24 * smoothstep(0.38, 0.80, length(v));
            c = srgb(tone(max(c, 0.0)));
            color = vec4(c + (hash(gl_FragCoord.xy) + hash(gl_FragCoord.yx + 71.7) - 1.0) / 255.0, 1.0);
        }`;

    /* options: composite (fragment body behind HEAD), uniforms for it, knee (light at which the glow starts and is full), glow. */
    function create(renderer, options = {}) {
        const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthBuffer: true, resolveDepthBuffer: false });
        const mips = Array.from({ length: 6 }, () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }));
        const triangle = new THREE.BufferGeometry();
        triangle.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
        const pass = (fragmentShader, more, extra) => new THREE.ShaderMaterial(Object.assign({
            glslVersion: THREE.GLSL3, vertexShader: VERTEX, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false,
            uniforms: Object.assign({ uMap: { value: null }, uTexel: { value: new THREE.Vector2() } }, more)
        }, extra));
        const blit = pass(BLIT), bright = pass(BRIGHT, { uSpread: { value: 1 }, uKnee: { value: new THREE.Vector2(...(options.knee || [0.25, 1.5])) } }), down = pass(DOWN);
        const up = pass(UP, {}, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
        const composite = pass(options.composite ? HEAD + options.composite : COMPOSITE, {
            uBloom: { value: mips[0].texture }, uCenter: { value: new THREE.Vector2(0.5, 0.5) },
            uWave: { value: [0, 1, 2].map(() => new THREE.Vector2()) }, uLane: { value: new THREE.Vector3(0.25, 0.75, 0) },
            uAspect: { value: 1 }, uStrength: { value: 0.1 }, uExposure: { value: 1 }, ...options.uniforms
        });
        const quad = new THREE.Mesh(triangle, blit), camera = new THREE.Camera();
        quad.frustumCulled = false;
        let width = 1, height = 1, step = 2, levels = 5;

        function draw(material, map, w, h, to) {
            material.uniforms.uMap.value = map;
            material.uniforms.uTexel.value.set(1 / w, 1 / h);
            quad.material = material;
            renderer.setRenderTarget(to);
            renderer.render(quad, camera);
        }
        function resize(w, h, quality) {
            step = quality.bloomStep; levels = quality.bloom;
            if (target.samples !== quality.msaa) { target.samples = quality.msaa; target.dispose(); }
            width = w; height = h;
            target.setSize(w, h);
            mips.forEach((mip, i) => mip.setSize(Math.max(1, Math.floor(w / step / 2 ** i)), Math.max(1, Math.floor(h / step / 2 ** i))));
            composite.uniforms.uAspect.value = w / h;
        }
        function compile() {
            const jobs = [[blit, target], [bright, mips[0]], [down, mips[0]], [up, mips[0]], [composite, null]].map(([material, to]) => {
                const mesh = new THREE.Mesh(triangle, material);
                mesh.frustumCulled = false;
                renderer.setRenderTarget(to);
                return renderer.compileAsync(mesh, camera);
            });
            renderer.setRenderTarget(null);
            return Promise.all(jobs);
        }
        return {
            target, uniforms: composite.uniforms, resize, compile,
            background(map) { draw(blit, map, 1, 1, target); },
            render(to) {
                bright.uniforms.uSpread.value = step === 2 ? 0.75 : 1;
                draw(bright, target.texture, width, height, mips[0]);
                for (let i = 1; i < levels; i++) draw(down, mips[i - 1].texture, mips[i - 1].width, mips[i - 1].height, mips[i]);
                for (let i = levels - 1; i > 0; i--) draw(up, mips[i].texture, mips[i].width, mips[i].height, mips[i - 1]);
                composite.uniforms.uStrength.value = (options.glow || 0.26) / levels;
                draw(composite, target.texture, width, height, to || null);
            },
            dispose() {
                target.dispose(); mips.forEach(mip => mip.dispose()); triangle.dispose();
                [blit, bright, down, up, composite].forEach(material => material.dispose());
            }
        };
    }

    window.AuraGalaxyPost = { create };
})();
