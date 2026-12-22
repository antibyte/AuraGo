import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';

// Half resolution contact shading from the depth of the scene render: rails, props and
// the ball sit on the ground. Only what writes depth takes part, so glows, sprites,
// particles and the aim line neither cast nor change it; the sky (no depth) and the
// open water (below uFloor) are left alone.
const RADIUS = .55, STRENGTH = 2.6;

const VERTEX = `varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// r: open (1) to hidden (0), g: distance along the view axis for the edge-aware filters.
const OCCLUDE = `uniform sampler2D tDepth; uniform vec2 uTexel; uniform vec2 uView; uniform float uNear; uniform float uFar; uniform float uFloor; uniform mat4 uWorld;
varying vec2 vUv;
float viewDepth(vec2 uv) {
    // An explicit level: implicit gradients inside the sample loop are undefined (X3595).
    float d = textureLod(tDepth, uv, 0.0).x;
    return d >= 1.0 ? uFar : (uNear * uFar) / (uFar - d * (uFar - uNear));
}
vec3 viewPoint(vec2 uv) {
    float z = viewDepth(uv);
    return vec3((uv * 2.0 - 1.0) * uView * z, -z);
}
void main() {
    vec3 p = viewPoint(vUv);
    float z = -p.z;
    if (z >= uFar * .98 || (uWorld * vec4(p, 1.0)).y < uFloor) { gl_FragColor = vec4(1.0, z, 0.0, 1.0); return; }
    vec3 right = viewPoint(vUv + vec2(uTexel.x, 0.0)) - p, left = p - viewPoint(vUv - vec2(uTexel.x, 0.0));
    vec3 up = viewPoint(vUv + vec2(0.0, uTexel.y)) - p, down = p - viewPoint(vUv - vec2(0.0, uTexel.y));
    vec3 n = normalize(cross(abs(right.z) < abs(left.z) ? right : left, abs(up.z) < abs(down.z) ? up : down));
    // A fixed 4x4 pattern of turns, which the filter below averages out exactly; nothing changes over time.
    vec2 cell = mod(floor(gl_FragCoord.xy), 4.0);
    float turn = mod(cell.x * 4.0 + cell.y * 5.0, 16.0) / 16.0;
    float jitter = mod(cell.x * 7.0 + cell.y * 3.0, 4.0) / 4.0;
    float reach = min(.11, float(${RADIUS}) / (uView.y * z) * .5);
    vec2 aspect = vec2(uView.y / uView.x, 1.0);
    float sum = 0.0;
    for (int i = 0; i < 11; i++) {
        float a = float(i) * 2.39996 + turn * 6.28318;
        float r = sqrt((float(i) + .35 + .6 * jitter) / 11.0);
        vec3 v = viewPoint(vUv + vec2(cos(a), sin(a)) * aspect * r * reach) - p;
        float len2 = dot(v, v);
        float rise = dot(v, n) - .012 - z * .0006;
        sum += max(0.0, rise / (sqrt(len2) + 1e-4)) * max(0.0, 1.0 - len2 / float(${RADIUS * RADIUS * 1.6}));
    }
    gl_FragColor = vec4(clamp(1.0 - sum / 11.0 * float(${STRENGTH}), 0.0, 1.0), z, 0.0, 1.0);
}`;

const FILTER = `uniform sampler2D tOcclusion; uniform vec2 uStep;
varying vec2 vUv;
void main() {
    float z = texture2D(tOcclusion, vUv).g, sum = 0.0, weight = 0.0;
    for (int i = -2; i < 2; i++) {
        vec2 s = texture2D(tOcclusion, vUv + uStep * (float(i) + .5)).rg;
        float w = max(.001, 1.0 - abs(s.g - z) / (.04 + z * .025));
        sum += s.r * w; weight += w;
    }
    gl_FragColor = vec4(sum / weight, z, 0.0, 1.0);
}`;

// Occlusion darkens towards a cool tint instead of black; bright, glowing surfaces keep their light.
const APPLY = `uniform sampler2D tDiffuse; uniform sampler2D tOcclusion; uniform sampler2D tDepth; uniform vec2 uHalf; uniform float uNear; uniform float uFar; uniform vec3 uTint;
varying vec2 vUv;
void main() {
    vec4 source = texture2D(tDiffuse, vUv);
    float d = texture2D(tDepth, vUv).x;
    float z = d >= 1.0 ? uFar : (uNear * uFar) / (uFar - d * (uFar - uNear));
    // Edge-aware upsampling, so the shading does not bleed over silhouettes.
    vec2 base = (floor(vUv / uHalf - .5) + .5) * uHalf, f = fract(vUv / uHalf - .5);
    float sum = 0.0, weight = 0.0;
    for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) {
        vec2 s = texture2D(tOcclusion, base + vec2(x, y) * uHalf).rg;
        float w = (x == 0 ? 1.0 - f.x : f.x) * (y == 0 ? 1.0 - f.y : f.y);
        w *= max(.002, 1.0 - abs(s.g - z) / (.05 + z * .03));
        sum += s.r * w; weight += w;
    }
    float open = weight > 0.0 ? sum / weight : 1.0;
    float glow = smoothstep(.75, 1.5, max(source.r, max(source.g, source.b)));
    gl_FragColor = vec4(source.rgb * mix(uTint, vec3(1.0), mix(open, 1.0, glow)), source.a);
}`;

export class OcclusionPass extends Pass {
    constructor(camera) {
        super();
        this.camera = camera;
        const options = { type: THREE.HalfFloatType, depthBuffer: false };
        this.raw = new THREE.WebGLRenderTarget(1, 1, options);
        this.smooth = new THREE.WebGLRenderTarget(1, 1, options);
        const material = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader, depthTest: false, depthWrite: false });
        const lens = { uNear: { value: .1 }, uFar: { value: 100 } };
        this.occlude = material(OCCLUDE, { ...lens, tDepth: { value: null }, uTexel: { value: new THREE.Vector2() }, uView: { value: new THREE.Vector2(1, 1) }, uFloor: { value: -1000 }, uWorld: { value: new THREE.Matrix4() } });
        this.filter = material(FILTER, { tOcclusion: { value: null }, uStep: { value: new THREE.Vector2() } });
        this.apply = material(APPLY, { ...lens, tDiffuse: { value: null }, tOcclusion: { value: null }, tDepth: { value: null }, uHalf: { value: new THREE.Vector2() }, uTint: { value: new THREE.Color(.2, .2, .3) } });
        this.quad = new FullScreenQuad(this.occlude);
    }
    // World height under which nothing is shaded (the water surface).
    setFloor(value) { this.occlude.uniforms.uFloor.value = value; }
    setSize(width, height) {
        const w = Math.max(1, Math.round(width / 2)), h = Math.max(1, Math.round(height / 2));
        this.raw.setSize(w, h); this.smooth.setSize(w, h);
        this.occlude.uniforms.uTexel.value.set(1 / width, 1 / height);
        this.apply.uniforms.uHalf.value.set(1 / w, 1 / h);
    }
    render(renderer, writeBuffer, readBuffer) {
        const camera = this.camera, depth = readBuffer.depthTexture, tan = Math.tan(camera.fov * Math.PI / 360);
        const u = this.occlude.uniforms;
        u.tDepth.value = depth; u.uNear.value = camera.near; u.uFar.value = camera.far;
        u.uView.value.set(tan * camera.aspect, tan); u.uWorld.value.copy(camera.matrixWorld);
        this.pass(renderer, this.occlude, this.raw);
        const half = this.apply.uniforms.uHalf.value;
        this.filter.uniforms.tOcclusion.value = this.raw.texture; this.filter.uniforms.uStep.value.set(half.x, 0);
        this.pass(renderer, this.filter, this.smooth);
        this.filter.uniforms.tOcclusion.value = this.smooth.texture; this.filter.uniforms.uStep.value.set(0, half.y);
        this.pass(renderer, this.filter, this.raw);
        const a = this.apply.uniforms;
        a.tDiffuse.value = readBuffer.texture; a.tOcclusion.value = this.raw.texture; a.tDepth.value = depth;
        this.pass(renderer, this.apply, this.renderToScreen ? null : writeBuffer);
    }
    pass(renderer, material, target) {
        this.quad.material = material;
        renderer.setRenderTarget(target);
        this.quad.render(renderer);
    }
    // Frees the render targets while the pass is off; Three creates them again on the next use.
    release() { this.raw.dispose(); this.smooth.dispose(); }
    dispose() {
        this.release();
        this.occlude.dispose(); this.filter.dispose(); this.apply.dispose(); this.quad.dispose();
    }
}
