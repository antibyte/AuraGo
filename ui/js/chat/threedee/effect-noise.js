// Shared parts of the ThreeDee duel effects: GLSL noise, the additive light material and the instanced quad
// batch that tracers and sparks write into (capsule streaks, glows, star flashes, plasma balls).

import * as THREE from 'three';

export const NOISE_GLSL = /* glsl */`
float fxHash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}
float fxNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(fxHash(i), fxHash(i + vec2(1.0, 0.0)), f.x), mix(fxHash(i + vec2(0.0, 1.0)), fxHash(i + 1.0), f.x), f.y);
}
float fxFbm(vec2 p) {
    return fxNoise(p) * 0.62 + fxNoise(p * 2.17 + 19.1) * 0.38;
}
float fxSq(float v) { return v * v; }
`;

// Light only adds: no sorting problems, no depth writes, one pass also for both faces.
export function lightMaterial(vertexShader, fragmentShader, uniforms) {
    return new THREE.ShaderMaterial({
        vertexShader, fragmentShader, uniforms,
        transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide, forceSinglePass: true
    });
}

// Lets a shader know the height of the buffer it draws into (main picture and reflection differ).
export function trackViewport(mesh, uniform) {
    const viewport = new THREE.Vector4();
    mesh.onBeforeRender = function (renderer) {
        renderer.getCurrentViewport(viewport);
        if (uniform.value !== viewport.w) {
            uniform.value = viewport.w;
            mesh.material.uniformsNeedUpdate = true;
        }
    };
}

// TRAIL is one piece of a longer line: no caps, `seed` is the share of the light at its tail end, so that the
// pieces join without beads.
export const SHAPE = Object.freeze({ STREAK: 0, GLOW: 1, STAR: 2, PLASMA: 3, TRAIL: 4 });

const BATCH_VERTEX = /* glsl */`
uniform float uViewH;
attribute vec4 iA;          // tail (or centre), width at the tail (or radius)
attribute vec4 iB;          // head, width at the head
attribute vec4 iC;          // rgb, intensity
attribute vec4 iD;          // shape, seed (trail: light at the tail), unused, white core share
varying vec2 vQ;
varying vec4 vC, vD;
varying vec2 vSeg;          // position along the segment and its length, both in head widths
void main() {
    vC = iC;
    vD = iD;
    vec3 P;
    float dist = max(distance(cameraPosition, iB.xyz), 0.1);
    float pixel = 2.0 * dist / (projectionMatrix[1][1] * max(uViewH, 1.0));
    if (iD.x < 0.5 || iD.x > 3.5) {
        float cap = iD.x < 0.5 ? 1.0 : 0.0;
        float w0 = max(iA.w, pixel * 0.9), w1 = max(iB.w, pixel * 1.4);
        vec3 axis = iB.xyz - iA.xyz;
        float len = length(axis);
        axis = len > 1e-5 ? axis / len : vec3(1.0, 0.0, 0.0);
        float t = position.y * 0.5 + 0.5;
        float w = mix(w0, w1, t);
        P = mix(iA.xyz - axis * w0 * cap, iB.xyz + axis * w1 * cap, t);
        vec3 side = cross(axis, cameraPosition - P);
        side = length(side) > 1e-6 ? normalize(side) : vec3(0.0, 1.0, 0.0);
        P += side * position.x * w;
        vQ = vec2(position.x, t);
        vSeg = vec2(mix(-w0 * cap, len + w1 * cap, t), len);
        vSeg /= w1;
        // a streak thinner than its pixel floor keeps its light, not its size
        vC.a *= clamp((iB.w + 1e-6) / w1, 0.45, 1.0);
    } else {
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        float r = max(iA.w, pixel * 2.0);
        // flashes are light in the air: drawn a little towards the eye, so that hands and plates do not cut them
        vec3 centre = iD.x > 1.5 && iD.x < 2.5 ? iA.xyz + normalize(cameraPosition - iA.xyz) * min(r * 0.6, 0.22) : iA.xyz;
        P = centre + (right * position.x + up * position.y) * r;
        vQ = position.xy;
        vSeg = vec2(0.0);
    }
    gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.0);
}
`;

const BATCH_FRAGMENT = /* glsl */`
uniform float uTime;
varying vec2 vQ;
varying vec4 vC, vD;
varying vec2 vSeg;
${NOISE_GLSL}
void main() {
    float shape = vD.x, seed = vD.y, white = vD.w;
    vec3 tint = vC.rgb;
    vec3 hot = mix(tint, vec3(1.0), 0.78);
    vec3 color = vec3(0.0);
    if (shape > 3.5) {
        float along = clamp(vSeg.x / max(vSeg.y, 1e-4), 0.0, 1.0);
        float r = abs(vQ.x);
        float core = exp(-fxSq(r / 0.30));
        float halo = exp(-fxSq(r / 0.62)) * (1.0 - r);
        color = (tint * halo * 0.55 + mix(tint, hot, 0.6) * core * white * 4.0) * mix(seed, 1.0, along);
    } else if (shape < 0.5) {
        float along = clamp(vSeg.x / max(vSeg.y, 1e-4), 0.0, 1.0);
        float over = max(vSeg.x - vSeg.y, 0.0) + max(-vSeg.x, 0.0);
        float r = length(vec2(vQ.x, over));
        if (r >= 1.0) discard;
        float tail = along * along * (0.55 + 0.45 * along);
        float core = exp(-fxSq(r / 0.17));
        float halo = exp(-fxSq(r / 0.46)) * (1.0 - r);
        color = tint * halo * 0.62 * (0.12 + 0.88 * tail) + mix(tint, hot, along) * core * white * 4.6 * (0.05 + 0.95 * tail);
    } else {
        float r = length(vQ);
        if (r >= 1.0) discard;
        float edge = 1.0 - r;
        if (shape < 1.5) {
            color = tint * exp(-fxSq(r / 0.42)) * edge * 0.75 + hot * exp(-fxSq(r / 0.13)) * white * 5.0;
        } else if (shape < 2.5) {
            float a = atan(vQ.y, vQ.x) + seed * 6.283;
            float longRay = pow(abs(cos(a * 2.0)), 60.0) * exp(-r * 2.6);
            float shortRay = pow(abs(cos(a * 2.0 + 1.5708)), 90.0) * exp(-r * 5.0);
            float needles = pow(fxNoise(vec2(a * 14.0, seed * 31.0)), 9.0) * exp(-r * 4.0) * 1.6;
            float rays = (longRay + shortRay + needles) * edge;
            color = mix(tint, hot, exp(-r * 4.0)) * rays * 3.2
                + hot * exp(-fxSq(r / 0.11)) * 6.0 * white + tint * exp(-fxSq(r / 0.34)) * edge * 0.9;
        } else {
            float a = atan(vQ.y, vQ.x);
            float swirl = a * 2.0 + r * 9.0 - uTime * 14.0 + seed * 20.0;
            float n = fxFbm(vec2(swirl * 0.8, r * 5.0 - uTime * 6.0));
            float arms = pow(0.5 + 0.5 * sin(swirl + n * 3.0), 3.0);
            float shell = exp(-fxSq((r - 0.42 - (n - 0.5) * 0.22) / 0.17));
            color = tint * (shell * (0.5 + 2.4 * arms) + exp(-fxSq(r / 0.62)) * edge * 0.5)
                + hot * (exp(-fxSq(r / 0.22)) * 4.5 + shell * arms * 1.2) * white;
        }
    }
    gl_FragColor = vec4(color * vC.a, 1.0);
}
`;

// One draw call of up to `capacity` shapes. begin(), then per shape fill `args` and push(), then end().
// args: tail x y z, width at the tail, head x y z, width at the head, intensity, seed, white core share. The numbers
// travel through a typed array, because passing that many of them to a function boxes each one.
export function createBatch(capacity) {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    const attributes = ['iA', 'iB', 'iC', 'iD'].map((name) => {
        const attribute = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
        attribute.setUsage(THREE.DynamicDrawUsage);
        geometry.setAttribute(name, attribute);
        return attribute;
    });
    const [a, b, c, d] = attributes.map((attribute) => attribute.array);
    geometry.instanceCount = 0;
    const uniforms = { uViewH: { value: 1080 }, uTime: { value: 0 } };
    const material = lightMaterial(BATCH_VERTEX, BATCH_FRAGMENT, uniforms);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 20;
    trackViewport(mesh, uniforms.uViewH);
    const args = new Float64Array(11);
    let count = 0;
    let disposed = false;

    return {
        mesh, uniforms, capacity, args,
        get count() { return count; },
        begin() { count = 0; },
        push(shape, color) {
            if (count >= capacity) return;
            const o = count * 4;
            a[o] = args[0]; a[o + 1] = args[1]; a[o + 2] = args[2]; a[o + 3] = args[3];
            b[o] = args[4]; b[o + 1] = args[5]; b[o + 2] = args[6]; b[o + 3] = args[7];
            c[o] = color.r; c[o + 1] = color.g; c[o + 2] = color.b; c[o + 3] = args[8];
            d[o] = shape; d[o + 1] = args[9]; d[o + 2] = 0; d[o + 3] = args[10];
            count++;
        },
        end() {
            geometry.instanceCount = count;
            mesh.visible = count > 0;
            if (!count) return;
            for (let i = 0; i < attributes.length; i++) attributes[i].needsUpdate = true;
        },
        dispose() {
            if (disposed) return;
            disposed = true;
            if (mesh.parent) mesh.parent.remove(mesh);
            geometry.dispose();
            material.dispose();
        }
    };
}
