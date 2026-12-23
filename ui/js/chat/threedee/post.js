// Picture finishing of the ThreeDee stage: HDR target, bloom chain and the composite with tone curve,
// calm middle for the chat text, vignette and dither.

import * as THREE from 'three';
import { LADDER } from './quality.js';

const VERTEX = /* glsl */`
out vec2 vUv;
void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

// The first step shrinks the picture to a half or a quarter with four taps weighted by their brightness (Karis
// average), so that a single hot pixel cannot make the whole glow flicker, and keeps what lies above 1.0.
const BRIGHT = /* glsl */`
uniform sampler2D uMap;
uniform vec2 uTexel;
uniform float uSpread;
in vec2 vUv;
out vec4 outColor;
vec3 sum = vec3(0.0);
float total = 0.0;
void tap(float x, float y) {
    vec3 c = clamp(texture(uMap, vUv + uTexel * vec2(x, y) * uSpread).rgb, 0.0, 24.0);
    float w = 1.0 / (1.0 + max(c.r, max(c.g, c.b)));
    sum += c * w;
    total += w;
}
void main() {
    tap(-1.0, -1.0); tap(1.0, -1.0); tap(-1.0, 1.0); tap(1.0, 1.0);
    vec3 color = sum / total;
    float peak = max(color.r, max(color.g, color.b));
    float knee = clamp(peak - 0.82, 0.0, 0.36);
    color *= max(knee * knee / 0.72, peak - 1.0) / max(peak, 1e-4);
    outColor = vec4(color, 1.0);
}
`;

// 13 taps in five overlapping boxes
const DOWN = /* glsl */`
uniform sampler2D uMap;
uniform vec2 uTexel;
in vec2 vUv;
out vec4 outColor;

vec3 tap(float x, float y) { return texture(uMap, vUv + uTexel * vec2(x, y)).rgb; }

void main() {
    vec3 a = tap(-2.0, 2.0), b = tap(0.0, 2.0), c = tap(2.0, 2.0);
    vec3 d = tap(-2.0, 0.0), e = tap(0.0, 0.0), f = tap(2.0, 0.0);
    vec3 g = tap(-2.0, -2.0), h = tap(0.0, -2.0), i = tap(2.0, -2.0);
    vec3 j = tap(-1.0, 1.0), k = tap(1.0, 1.0), l = tap(-1.0, -1.0), m = tap(1.0, -1.0);
    vec3 color = (j + k + l + m) * 0.125;
    color += ((a + b + d + e) + (b + c + e + f) + (d + e + g + h) + (e + f + h + i)) * 0.03125;
    outColor = vec4(color, 1.0);
}
`;

const UP = /* glsl */`
uniform sampler2D uMap;
uniform vec2 uTexel;
in vec2 vUv;
out vec4 outColor;
vec3 tap(float x, float y) { return texture(uMap, vUv + uTexel * vec2(x, y)).rgb; }
void main() {
    vec3 c = tap(0.0, 0.0) * 4.0;
    c += (tap(1.0, 0.0) + tap(-1.0, 0.0) + tap(0.0, 1.0) + tap(0.0, -1.0)) * 2.0;
    c += tap(1.0, 1.0) + tap(-1.0, 1.0) + tap(1.0, -1.0) + tap(-1.0, -1.0);
    outColor = vec4(c / 16.0 * 0.86, 1.0);
}
`;

const COMPOSITE = /* glsl */`
uniform sampler2D uScene, uBloom;
uniform float uStrength;
in vec2 vUv;
out vec4 outColor;

// Linear up to the shoulder, so dark and mid colours stay as authored; above it the brightest channel is
// compressed and the hue is kept. Only far above 1.0 a colour drifts towards white.
vec3 shoulder(vec3 c) {
    const float START = 0.74;
    float peak = max(c.r, max(c.g, c.b));
    if (peak <= START) return c;
    float d = 1.0 - START;
    float mapped = 1.0 - d * d / (peak + d - START);
    c *= mapped / peak;
    float white = 1.0 - 1.0 / (0.16 * (peak - mapped) + 1.0);
    return mix(c, vec3(mapped), white);
}
vec3 toSrgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}

void main() {
    vec3 color = texture(uScene, vUv).rgb + texture(uBloom, vUv).rgb * uStrength;

    // the middle, where the chat text stands, is calmer and darker; bright things keep more of their light
    float across = 1.0 - smoothstep(0.21, 0.40, abs(vUv.x - 0.5));
    float upright = smoothstep(0.02, 0.22, vUv.y) * (1.0 - smoothstep(0.84, 1.0, vUv.y));
    float peak = max(color.r, max(color.g, color.b));
    color *= 1.0 - 0.30 * across * upright * (1.0 - 0.6 * smoothstep(0.5, 1.6, peak));
    vec2 v = (vUv - 0.5) * vec2(0.92, 1.0);
    color *= 1.0 - 0.26 * smoothstep(0.38, 0.78, length(v));

    color = toSrgb(clamp(shoulder(max(color, 0.0)), 0.0, 1.0));
    // triangular dither of one output step against banding in the dark gradients
    float noise = hash(gl_FragCoord.xy) + hash(gl_FragCoord.yx + 71.7) - 1.0;
    outColor = vec4(color + noise / 255.0, 1.0);
}
`;

const BLOOM_STRENGTH = 0.20;

export function createPost(renderer, tier) {
    let settings = LADDER[tier] || LADDER[0];
    const size = new THREE.Vector2();

    const sceneTarget = new THREE.WebGLRenderTarget(1, 1, {
        type: THREE.HalfFloatType, samples: settings.msaa, depthBuffer: true, stencilBuffer: false, resolveDepthBuffer: false
    });
    const mips = [];
    for (let i = 0; i < 6; i++) {
        mips.push(new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }));
    }

    const triangle = new THREE.BufferGeometry();
    triangle.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    function pass(fragmentShader, uniforms, extra) {
        return new THREE.ShaderMaterial(Object.assign({
            glslVersion: THREE.GLSL3, vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false
        }, extra));
    }
    const bright = pass(BRIGHT, { uMap: { value: null }, uTexel: { value: new THREE.Vector2() }, uSpread: { value: 1 } });
    const down = pass(DOWN, { uMap: { value: null }, uTexel: { value: new THREE.Vector2() } });
    const up = pass(UP, { uMap: { value: null }, uTexel: { value: new THREE.Vector2() } }, {
        transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor
    });
    const composite = pass(COMPOSITE, { uScene: { value: sceneTarget.texture }, uBloom: { value: mips[0].texture }, uStrength: { value: BLOOM_STRENGTH } });
    const quad = new THREE.Mesh(triangle, composite);
    quad.frustumCulled = false;
    const camera = new THREE.Camera();

    let width = 0;
    let height = 0;
    let disposed = false;

    // the target follows the drawing buffer of the renderer
    function resize() {
        if (disposed) return;
        renderer.getDrawingBufferSize(size);
        const w = Math.max(1, size.x), h = Math.max(1, size.y);
        if (w === width && h === height) return;
        width = w;
        height = h;
        sceneTarget.setSize(w, h);
        sizeMips();
    }

    // the first level is a half or a quarter of the picture, every further one half of the one before
    function sizeMips() {
        let w = width / settings.bloomStep, h = height / settings.bloomStep;
        for (let i = 0; i < mips.length; i++) {
            mips[i].setSize(Math.max(1, Math.floor(w)), Math.max(1, Math.floor(h)));
            w /= 2;
            h /= 2;
        }
    }

    function draw(material, target) {
        quad.material = material;
        renderer.setRenderTarget(target);
        renderer.render(quad, camera);
    }

    function setTier(next) {
        const wanted = LADDER[next] || LADDER[0];
        if (disposed || wanted === settings) return;
        if (wanted.msaa !== settings.msaa) {
            sceneTarget.samples = wanted.msaa;
            sceneTarget.dispose();      // three builds it again on the next use
        }
        for (let i = wanted.bloom; i < mips.length; i++) mips[i].dispose();
        settings = wanted;
        sizeMips();
    }

    // Starts to build the pass shaders in the background, one promise for each.
    function compile() {
        const previous = renderer.getRenderTarget();
        const jobs = [bright, down, up, composite].map(function (material) {
            quad.material = material;
            renderer.setRenderTarget(material === composite ? null : mips[0]);  // the colour space belongs to the shader
            return renderer.compileAsync(quad, camera);
        });
        renderer.setRenderTarget(previous);
        return jobs;
    }

    // Draws the finished picture from `target` to the canvas and leaves the renderer state as it was.
    function render() {
        if (disposed) return;
        const autoClear = renderer.autoClear;
        const previous = renderer.getRenderTarget();
        const levels = settings.bloom;
        renderer.autoClear = false;

        bright.uniforms.uMap.value = sceneTarget.texture;
        bright.uniforms.uTexel.value.set(1 / width, 1 / height);
        bright.uniforms.uSpread.value = settings.bloomStep === 2 ? 0.75 : 1;
        draw(bright, mips[0]);
        for (let i = 1; i < levels; i++) {
            down.uniforms.uMap.value = mips[i - 1].texture;
            down.uniforms.uTexel.value.set(1 / mips[i - 1].width, 1 / mips[i - 1].height);
            draw(down, mips[i]);
        }
        for (let i = levels - 1; i > 0; i--) {
            up.uniforms.uMap.value = mips[i].texture;
            up.uniforms.uTexel.value.set(1 / mips[i].width, 1 / mips[i].height);
            draw(up, mips[i - 1]);
        }
        // the glow is a sum over the levels: the same strength for every tier
        composite.uniforms.uStrength.value = BLOOM_STRENGTH * 4 / (levels + 0.5);
        draw(composite, null);

        renderer.setRenderTarget(previous);
        renderer.autoClear = autoClear;
    }

    function dispose() {
        if (disposed) return;
        disposed = true;
        sceneTarget.dispose();
        for (const mip of mips) mip.dispose();
        triangle.dispose();
        bright.dispose();
        down.dispose();
        up.dispose();
        composite.dispose();
    }

    resize();

    return { target: sceneTarget, setSize: resize, setTier, compile, render, dispose };
}
