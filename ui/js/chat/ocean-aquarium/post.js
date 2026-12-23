// Ocean aquarium: the frame targets, the light shafts, bloom, the glass pane and the final tone curve.
import * as THREE from 'three';
import { WATER_GLSL } from './water-common.js';
import { passMaterial, fullscreenTriangle } from './water.js';

// where the shafts seem to come from, in image coordinates: just above the top edge of the window
const SOURCE = [0.06, 1.42];
const SOURCE_HEIGHT = 24;

const SHAFT_FRAGMENT = /* glsl */`
uniform sampler2D uDepth;
uniform vec3 uCamRight, uCamUp, uCamForward, uCamPos, uSource;
uniform float uTan, uAspect, uDepthA, uDepthB, uFrame;
uniform int uSteps;
in vec2 vUv;
out vec4 outColor;
${WATER_GLSL}

float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float noise1(float x) {
    float i = floor(x), q = fract(x);
    q = q * q * (3.0 - 2.0 * q);
    return mix(hash(i), hash(i + 1.0), q);
}

void main() {
    vec2 ndc = vUv * 2.0 - 1.0;
    vec3 ray = uCamForward + uCamRight * (ndc.x * uAspect * uTan) + uCamUp * (ndc.y * uTan);
    float scale = length(ray);
    vec3 dir = ray / scale;
    float d = texture(uDepth, vUv).r * 2.0 - 1.0;
    float viewZ = uDepthB / (d + uDepthA);           // positive distance along the camera axis
    float limit = min(viewZ * scale, 30.0);
    if (dir.y > 0.02) limit = min(limit, (uSurfaceY - uCamPos.y) / dir.y);

    // surface point under the source as seen from the camera: all shafts radiate from it
    vec3 toSource = uSource - uCamPos;
    vec2 centre = uCamPos.xz + toSource.xz * ((uSurfaceY - uCamPos.y) / toSource.y);

    float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uFrame * 0.618034);
    float sum = 0.0;
    float angle = 0.0;
    float weightSum = 0.0;
    for (int i = 0; i < uSteps; i++) {
        float s = (float(i) + jitter) / float(uSteps);
        float t = limit * s * s * 0.55 + limit * s * 0.45;
        float step = limit * (1.1 * s + 0.45) / float(uSteps);
        vec3 p = uCamPos + dir * t;
        vec3 l = normalize(uSource - p);
        vec2 q = p.xz + l.xz * ((uSurfaceY - p.y) / max(l.y, 0.2));
        float depth = max(uSurfaceY - p.y, 0.0);
        float weight = exp(-depth * 0.30) * exp(-t * 0.075) * smoothstep(0.4, 3.0, t) * step;
        // the waves above, strongly blurred, make the beams flicker along their length
        float c = textureLod(uCaustics, q / 11.0, 3.2).g;
        float c2 = textureLod(uCaustics, q.yx / 29.0 + 0.37, 2.6).g;
        sum += weight * clamp(c * c2, 0.0, 2.5);
        vec2 r = q - centre;
        angle += weight * atan(r.x, r.y + 0.0001);
        weightSum += weight;
    }
    float a = angle / max(weightSum, 1e-5);
    float t = uTime;
    // beams of different width that drift past each other
    float beam = noise1(a * 17.0 + t * 0.085) * 0.36 + noise1(a * 47.0 - t * 0.13 + 11.0) * 0.36
        + noise1(a * 121.0 + t * 0.19 + 37.0) * 0.28;
    beam = smoothstep(0.26, 0.86, beam);
    beam *= beam;
    // no beam is even over its whole length, and none reaches the sand at full strength
    float along = noise1(a * 9.0 + dir.y * 5.0 + t * 0.07 + 21.0);
    beam *= 0.45 + 0.85 * along;
    float low = smoothstep(-0.20, 0.34, dir.y);
    float broad = noise1(a * 3.3 - t * 0.047 + 5.0);
    vec3 centreDir = normalize(uSource - uCamPos);
    float phase = 0.22 + 1.6 * pow(max(dot(dir, centreDir), 0.0), 5.0);
    // strongest below the sun, fading out to the sides
    float spread = 0.22 + 0.78 * exp(-a * a / 0.55) + 0.35 * exp(-a * a / 0.09);
    float light = sum * phase * spread * (0.34 + 1.75 * beam * (0.40 + 0.95 * broad * broad)) * (0.22 + 0.78 * low) * 0.118 * (1.0 + 0.3 * uEnergy);
    outColor = vec4(light, min(viewZ, 60.0), 0.0, 1.0);
}
`;

const DOWN_FRAGMENT = /* glsl */`
uniform sampler2D uMap;
uniform vec2 uTexel;
uniform float uThreshold;
in vec2 vUv;
out vec4 outColor;
vec3 tap(float x, float y) {
    vec3 c = texture(uMap, vUv + uTexel * vec2(x, y)).rgb;
    if (uThreshold > 0.0) {
        float l = max(c.r, max(c.g, c.b));
        float k = clamp(l - uThreshold + 0.25, 0.0, 0.5);
        c *= max(l - uThreshold, k * k) / max(l, 1e-4);
        c = min(c, vec3(12.0));
    }
    return c;
}
void main() {
    vec3 c = tap(0.0, 0.0) * 4.0;
    c += tap(-1.0, -1.0) + tap(1.0, -1.0) + tap(-1.0, 1.0) + tap(1.0, 1.0);
    c += (tap(-2.0, 0.0) + tap(2.0, 0.0) + tap(0.0, -2.0) + tap(0.0, 2.0)) * 0.5;
    outColor = vec4(c / 10.0, 1.0);
}
`;

const UP_FRAGMENT = /* glsl */`
uniform sampler2D uMap;
uniform vec2 uTexel;
in vec2 vUv;
out vec4 outColor;
void main() {
    vec3 c = texture(uMap, vUv).rgb * 4.0;
    c += (texture(uMap, vUv + vec2(uTexel.x, 0.0)).rgb + texture(uMap, vUv - vec2(uTexel.x, 0.0)).rgb
        + texture(uMap, vUv + vec2(0.0, uTexel.y)).rgb + texture(uMap, vUv - vec2(0.0, uTexel.y)).rgb) * 2.0;
    c += texture(uMap, vUv + uTexel).rgb + texture(uMap, vUv - uTexel).rgb
        + texture(uMap, vUv + vec2(uTexel.x, -uTexel.y)).rgb + texture(uMap, vUv - vec2(uTexel.x, -uTexel.y)).rgb;
    outColor = vec4(c / 16.0 * 0.85, 1.0);
}
`;

const FINAL_FRAGMENT = /* glsl */`
uniform sampler2D uScene, uDepth, uShaft, uBloom;
uniform vec2 uShaftTexel, uSize;        // uSize in CSS pixels
uniform float uDepthA, uDepthB, uFrame, uBloomStrength;
uniform vec2 uSweep;
uniform float uAspect;
in vec2 vUv;
out vec4 outColor;

float hash(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
}
vec3 aces(vec3 x) { return clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
vec3 toSrgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }

float shafts(vec2 uv, float viewZ) {
    float sum = 0.0, total = 0.0;
    vec2 p = uv / uShaftTexel - 0.5;
    vec2 base = (floor(p) + 0.5) * uShaftTexel;
    vec2 f = fract(p);
    for (int y = -1; y <= 2; y++) {
        for (int x = -1; x <= 2; x++) {
            vec2 s = texture(uShaft, base + vec2(x, y) * uShaftTexel).rg;
            vec2 d = vec2(x, y) - f;
            float w = max(0.0, 1.0 - dot(d, d) * 0.22);
            w *= 1.0 / (0.02 + abs(s.g - viewZ) / viewZ);
            sum += s.r * w;
            total += w;
        }
    }
    return sum / max(total, 1e-5);
}

void main() {
    vec2 px = vUv * uSize;
    // glass pane: the outermost pixels bend the view inward and take a little light
    vec2 edge = min(px, uSize - px);
    vec2 rim = 1.0 - clamp(edge / 14.0, 0.0, 1.0);
    vec2 bend = rim * rim * sign(uSize * 0.5 - px) * 3.0;
    vec2 uv = vUv + bend / uSize;

    vec3 color = texture(uScene, uv).rgb;
    float d = texture(uDepth, uv).r * 2.0 - 1.0;
    float viewZ = min(uDepthB / (d + uDepthA), 60.0);
    float beam = shafts(uv, viewZ);
    color += vec3(0.20, 0.62, 0.86) * beam * (1.0 + 0.45 * uSweep.y);
    color += texture(uBloom, uv).rgb * uBloomStrength;

    float sweepX = (uv.x * 2.0 - 1.0) * uAspect;
    color += vec3(0.020, 0.075, 0.095) * uSweep.y * exp(-pow((sweepX - uSweep.x) * 2.2, 2.0)) * smoothstep(0.0, 1.0, uv.y + 0.2);

    float r = max(rim.x, rim.y);
    color *= 1.0 - 0.16 * r * r;
    // two very faint upright reflections of the room on the pane, at most 3 % luminance
    float x = vUv.x;
    float left = exp(-pow((x - 0.030 - 0.006 * vUv.y) / 0.011, 2.0)) + 0.5 * exp(-pow((x - 0.052 - 0.006 * vUv.y) / 0.0035, 2.0));
    float right = exp(-pow((x - 0.972 + 0.005 * vUv.y) / 0.009, 2.0));
    color += vec3(0.55, 0.72, 0.85) * (left * 0.016 + right * 0.013) * smoothstep(0.02, 0.45, vUv.y) * (1.0 - smoothstep(0.62, 1.0, vUv.y));
    vec2 v = (vUv - 0.5) * vec2(1.0, 1.05);
    color *= 1.0 - 0.34 * smoothstep(0.34, 0.76, length(v));

    // a little more colour before the curve takes some away
    color = max(mix(vec3(dot(color, vec3(0.2126, 0.7152, 0.0722))), color, 1.07), 0.0);
    color = toSrgb(aces(color * 0.97));
    // triangular dither of one step
    float n = hash(vec3(gl_FragCoord.xy, uFrame)) + hash(vec3(gl_FragCoord.yx + 71.0, uFrame + 13.0)) - 1.0;
    outColor = vec4(color + n / 255.0, 1.0);
}
`;

function colourTarget(width, height, extra) {
    return new THREE.WebGLRenderTarget(width, height, Object.assign({
        type: THREE.HalfFloatType,
        format: THREE.RGBAFormat,
        depthBuffer: false,
        magFilter: THREE.LinearFilter,
        minFilter: THREE.LinearFilter,
        generateMipmaps: false
    }, extra));
}

const SETTINGS = {
    high: { samples: 4, steps: 20, bloom: 5 },
    medium: { samples: 4, steps: 12, bloom: 4 },
    low: { samples: 0, steps: 8, bloom: 3 }
};

export function createPost(renderer, water, view, tier) {
    const triangle = fullscreenTriangle();
    const camera = new THREE.Camera();
    const quad = new THREE.Mesh(triangle);
    quad.frustumCulled = false;
    let settings = SETTINGS[tier] || SETTINGS.high;
    let width = 0, height = 0;
    let sceneRT = null, shaftRT = null, bloom = [];

    const source = new THREE.Vector3();
    const shaftMaterial = passMaterial(SHAFT_FRAGMENT, Object.assign({
        uDepth: { value: null },
        uSource: { value: source },
        uFrame: { value: 0 },
        uSteps: { value: settings.steps }
    }, view.uniforms, water));
    const downMaterial = passMaterial(DOWN_FRAGMENT, { uMap: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 0 } });
    const upMaterial = passMaterial(UP_FRAGMENT, { uMap: { value: null }, uTexel: { value: new THREE.Vector2() } },
        { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
    const finalMaterial = passMaterial(FINAL_FRAGMENT, {
        uScene: { value: null }, uDepth: { value: null }, uShaft: { value: null }, uBloom: { value: null },
        uShaftTexel: { value: new THREE.Vector2() }, uSize: { value: new THREE.Vector2(1, 1) },
        uDepthA: view.uniforms.uDepthA, uDepthB: view.uniforms.uDepthB, uFrame: shaftMaterial.uniforms.uFrame,
        uBloomStrength: { value: 0.3 }, uSweep: water.uSweep, uAspect: view.uniforms.uAspect
    });

    function release() {
        if (sceneRT) {
            sceneRT.depthTexture.dispose();
            sceneRT.dispose();
            shaftRT.dispose();
            bloom.forEach(t => t.dispose());
            sceneRT = shaftRT = null;
            bloom = [];
        }
    }

    function allocate() {
        release();
        sceneRT = colourTarget(width, height, { depthBuffer: true, samples: settings.samples });
        sceneRT.depthTexture = new THREE.DepthTexture(width, height, THREE.UnsignedIntType);
        shaftRT = colourTarget(Math.max(1, width >> 1), Math.max(1, height >> 1),
            { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
        for (let i = 0; i < settings.bloom; i++) {
            bloom.push(colourTarget(Math.max(1, width >> (i + 1)), Math.max(1, height >> (i + 1))));
        }
    }

    function draw(material, target) {
        quad.material = material;
        renderer.setRenderTarget(target);
        renderer.render(quad, camera);
    }

    return {
        setSize(w, h, cssWidth, cssHeight) {
            finalMaterial.uniforms.uSize.value.set(cssWidth, cssHeight);
            view.imageToWorld(SOURCE[0], SOURCE[1], 1, source);
            source.multiplyScalar(SOURCE_HEIGHT / source.y);
            if (w === width && h === height && sceneRT) return;
            width = w;
            height = h;
            allocate();
        },
        setTier(next) {
            const s = SETTINGS[next] || SETTINGS.high;
            if (s === settings) return;
            settings = s;
            shaftMaterial.uniforms.uSteps.value = s.steps;
            if (width) allocate();
        },
        get sceneTarget() { return sceneRT; },
        shafts(frame) {
            shaftMaterial.uniforms.uDepth.value = sceneRT.depthTexture;
            shaftMaterial.uniforms.uFrame.value = frame % 64;
            draw(shaftMaterial, shaftRT);
        },
        bloom() {
            let input = sceneRT.texture, iw = width, ih = height;
            for (let i = 0; i < bloom.length; i++) {
                downMaterial.uniforms.uMap.value = input;
                downMaterial.uniforms.uTexel.value.set(1 / iw, 1 / ih);
                downMaterial.uniforms.uThreshold.value = i === 0 ? 1.0 : 0;
                draw(downMaterial, bloom[i]);
                input = bloom[i].texture;
                iw = bloom[i].width;
                ih = bloom[i].height;
            }
            renderer.autoClear = false;
            for (let i = bloom.length - 1; i > 0; i--) {
                upMaterial.uniforms.uMap.value = bloom[i].texture;
                upMaterial.uniforms.uTexel.value.set(1 / bloom[i].width, 1 / bloom[i].height);
                draw(upMaterial, bloom[i - 1]);
            }
            renderer.autoClear = true;
        },
        composite() {
            const u = finalMaterial.uniforms;
            u.uScene.value = sceneRT.texture;
            u.uDepth.value = sceneRT.depthTexture;
            u.uShaft.value = shaftRT.texture;
            u.uShaftTexel.value.set(1 / shaftRT.width, 1 / shaftRT.height);
            u.uBloom.value = bloom[0].texture;
            draw(finalMaterial, null);
        },
        dispose() {
            release();
            triangle.dispose();
            shaftMaterial.dispose();
            downMaterial.dispose();
            upMaterial.dispose();
            finalMaterial.dispose();
        }
    };
}
