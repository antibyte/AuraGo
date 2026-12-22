// Ocean aquarium: air bubbles and marine snow. Both are pure functions of time, so a frozen time gives the
// same picture and nothing has to be simulated on the CPU.
import * as THREE from 'three';
import { WATER_GLSL } from './water-common.js';

const PER_VENT = 46;
const VENTS = 3;
const BURST = 60;
const BURSTS = 3;
const SNOW_MAX = 760;

function quads(count) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.instanceCount = count;
    return g;
}

const BUBBLE_VERTEX = /* glsl */`
uniform vec3 uVent[${VENTS}];
uniform vec4 uBurst[${BURSTS}];        // origin xyz, start time (negative: unused)
uniform float uTime, uEnergy, uPixel, uSurfaceY;
in vec4 aSeed;                         // four random numbers
in vec2 aWho;                          // source index, number within the source
out vec2 vDisc;
out vec3 vWorld;
out float vFade;
out float vSoft;

void main() {
    int source = int(aWho.x + 0.5);
    float n = aWho.y;
    vec3 origin;
    float age, life, radius;
    vec3 rnd = aSeed.xyz;
    if (source < ${VENTS}) {
        // irregular little clusters: each vent emits every few seconds a handful in quick succession
        float period = 9.0 + float(source) * 2.3;
        float cluster = floor(n / 11.0);
        float k = n - cluster * 11.0;
        float offset = cluster * period / ${(PER_VENT / 11).toFixed(3)} + sin(cluster * 7.1 + float(source) * 3.0) * 0.9;
        age = mod(uTime + float(source) * 3.7 - offset - k * (0.075 + 0.05 * aSeed.w), period);
        life = period;
        origin = uVent[source] + vec3(rnd.x - 0.5, 0.0, rnd.z - 0.5) * 0.09;
        radius = 0.0045 + 0.019 * pow(aSeed.w, 3.0);
        // more bubbles while the agent works
        if (aSeed.y > 0.62 + 0.38 * uEnergy) radius = 0.0;
    } else {
        vec4 burst = uBurst[source - ${VENTS}];
        age = burst.w < 0.0 ? -1.0 : uTime - burst.w - aSeed.w * 0.45;
        life = 9.0;
        origin = burst.xyz + (rnd - 0.5) * vec3(0.40, 0.16, 0.30);
        radius = 0.005 + 0.030 * pow(fract(aSeed.w * 7.3), 3.0);
    }
    // terminal velocity grows with size; a short acceleration at the start
    float speed = 0.24 + 7.0 * radius + 0.05 * aSeed.z;
    float rise = speed * (age - 0.18 * (1.0 - exp(-age / 0.18)));
    float wob = age * (6.0 + 5.0 * aSeed.y) + aSeed.x * 6.28;
    vec3 world = origin + vec3(
        sin(wob * 0.55) * (0.012 + radius * 1.4) + sin(age * 0.9 + aSeed.z * 9.0) * 0.05 * min(age, 3.0),
        rise,
        cos(wob * 0.47) * 0.014);
    radius *= 1.0 + rise * 0.045;
    float alive = step(0.0, age) * step(age, life);
    vFade = alive * smoothstep(0.0, 0.12, age) * (1.0 - smoothstep(life - 1.5, life, age))
        * (1.0 - smoothstep(uSurfaceY - 1.2, uSurfaceY - 0.2, world.y));
    vec4 view = viewMatrix * vec4(world, 1.0);
    // never thinner than a bit more than a pixel: fade instead of flicker
    float minimum = -view.z * uPixel * 1.3;
    float drawn = max(radius, minimum);
    vFade *= clamp(radius / drawn, 0.0, 1.0);
    vSoft = minimum / max(drawn, 1e-5);
    float squash = 1.0 + 0.11 * sin(wob) * smoothstep(0.006, 0.016, radius);
    vec2 corner = position.xy * drawn * vec2(squash, 1.0 / squash);
    view.xy += corner;
    vDisc = position.xy;
    vWorld = world;
    gl_Position = radius > 0.0 && alive > 0.0 ? projectionMatrix * view : vec4(2.0, 2.0, 2.0, 1.0);
}
`;

const BUBBLE_FRAGMENT = /* glsl */`
uniform vec3 uCamRight, uCamUp, uCamForward;
in vec2 vDisc;
in vec3 vWorld;
in float vFade;
in float vSoft;
out vec4 outColor;
${WATER_GLSL}

void main() {
    float r2 = dot(vDisc, vDisc);
    if (r2 > 1.0) discard;
    float r = sqrt(r2);
    float nz = sqrt(1.0 - r2);
    vec3 toCam = normalize(-vWorld);
    vec3 N = normalize(uCamRight * vDisc.x + uCamUp * vDisc.y + toCam * nz);
    // air in water reflects almost everything near the rim (total internal reflection)
    float fresnel = smoothstep(0.50, 0.93, r);
    vec3 refl = reflect(-toCam, N);
    vec3 env = waterBody(refl) * 1.5;
    env += vec3(0.55, 1.05, 1.30) * pow(max(refl.y, 0.0), 1.5) * 1.1;
    // the sand and reef below show up bright in the lower rim
    env += vec3(0.16, 0.40, 0.42) * pow(max(-refl.y, 0.0), 2.0);
    // the refracted view through the bubble is flipped and a little darker towards the rim
    vec3 through = waterBody(normalize(-toCam - N * 0.75)) * 1.12;
    float edge = fresnel * (1.0 - smoothstep(0.94, 1.0, r) * 0.45);
    vec3 color = mix(through, env, edge);
    color *= 1.0 - 0.45 * exp(-pow((r - 0.66) / 0.11, 2.0));
    float alpha = 0.16 + 0.80 * edge + 0.14 * exp(-pow((r - 0.66) / 0.11, 2.0));
    // sun glint up, its weak image at the opposite wall below
    vec2 g1 = vDisc - vec2(-0.30, 0.52);
    vec2 g2 = vDisc - vec2(0.24, -0.62);
    float glint = exp(-dot(g1, g1) * 34.0) * 3.4 + exp(-dot(g2 * vec2(1.0, 2.0), g2 * vec2(1.0, 2.0)) * 20.0) * 0.9;
    color += vec3(1.0, 1.08, 1.1) * glint;
    alpha = clamp(alpha + glint * 0.6, 0.0, 1.0);
    alpha *= vFade * (1.0 - smoothstep(1.0 - max(vSoft, 0.06), 1.0, r));
    float dist = length(vWorld);
    color = color * exp(-uAbsorb * max(dist - 1.5, 0.0) * 0.4);
    color = mix(color, waterBody(-toCam), 1.0 - exp(-uFogDensity * dist * 0.45));
    outColor = vec4(color, alpha);
}
`;

const SNOW_VERTEX = /* glsl */`
uniform float uTime, uPixel, uAspect, uTan, uEnergy;
uniform vec3 uCamRight, uCamUp, uCamForward;
in vec4 aSeed;
out vec2 vDisc;
out float vAlpha;
out float vBlur;
out vec3 vWorld;

void main() {
    // depth: many far and small, a few very near and out of focus
    float z = 0.7 + 8.5 * pow(aSeed.z, 0.8);
    float drift = uTime * (0.006 + 0.010 * aSeed.w);
    // positions wrap inside the view cone, so there is never an empty edge
    float u = fract(aSeed.x + drift * 1.6 / z + 0.012 * sin(uTime * 0.13 + aSeed.y * 20.0)) * 2.0 - 1.0;
    float v = fract(aSeed.y - drift * 0.7 / z + 0.010 * sin(uTime * 0.17 + aSeed.x * 31.0)) * 2.0 - 1.0;
    vec3 world = z * (uCamForward + uCamRight * (u * uAspect * uTan * 1.05) + uCamUp * (v * uTan * 1.05));
    float size = 0.0016 + 0.0038 * pow(fract(aSeed.w * 13.7), 3.0);
    // circle of confusion around a focus distance of 4 m
    float coc = abs(1.0 / z - 1.0 / 4.0) * 0.0105 * max(z, 0.0);
    float minimum = z * uPixel * 0.9;
    float drawn = max(size + coc, minimum);
    vBlur = clamp(coc / drawn, 0.0, 1.0);
    vec4 view = viewMatrix * vec4(world, 1.0);
    view.xy += position.xy * drawn;
    vDisc = position.xy;
    vWorld = world;
    // the same light spread over a bigger disc
    float energy = clamp((size * size) / (drawn * drawn) * 2.2, 0.035, 1.0);
    float flicker = 0.75 + 0.25 * sin(uTime * (0.5 + aSeed.w) + aSeed.x * 40.0);
    vAlpha = energy * flicker * smoothstep(0.7, 1.1, z) * (1.0 + 0.3 * uEnergy);
    gl_Position = projectionMatrix * view;
}
`;

const SNOW_FRAGMENT = /* glsl */`
in vec2 vDisc;
in float vAlpha;
in float vBlur;
in vec3 vWorld;
out vec4 outColor;
${WATER_GLSL}
void main() {
    float r = length(vDisc);
    float disc = 1.0 - smoothstep(mix(0.35, 0.72, vBlur), 1.0, r);
    if (disc <= 0.0) discard;
    float up = smoothstep(-0.2, 0.55, normalize(vWorld).y);
    float az = atan(vWorld.x, -vWorld.z);
    // motes glow where the light shafts come down
    float light = 0.55 + 1.3 * up * exp(-az * az / 0.35);
    vec3 color = vec3(0.36, 0.66, 0.80) * light * exp(-length(vWorld) * 0.07);
    // out of focus motes are only a breath, or they would look like dust on the lens
    outColor = vec4(color, disc * vAlpha * mix(0.55, 0.20, smoothstep(0.35, 0.85, vBlur)));
}
`;

export function createParticles({ water, view, rng, tier }) {
    const bubbleCount = VENTS * PER_VENT + BURSTS * BURST;
    const bubbleGeometry = quads(bubbleCount);
    const seeds = new Float32Array(bubbleCount * 4);
    const who = new Float32Array(bubbleCount * 2);
    for (let i = 0; i < bubbleCount; i++) {
        for (let j = 0; j < 4; j++) seeds[i * 4 + j] = rng();
        const vent = i < VENTS * PER_VENT;
        who[i * 2] = vent ? Math.floor(i / PER_VENT) : VENTS + Math.floor((i - VENTS * PER_VENT) / BURST);
        who[i * 2 + 1] = vent ? i % PER_VENT : (i - VENTS * PER_VENT) % BURST;
    }
    bubbleGeometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
    bubbleGeometry.setAttribute('aWho', new THREE.InstancedBufferAttribute(who, 2));
    const vents = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const bursts = [new THREE.Vector4(0, 0, 0, -1), new THREE.Vector4(0, 0, 0, -1), new THREE.Vector4(0, 0, 0, -1)];
    const bubbleMaterial = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        uniforms: Object.assign({ uVent: { value: vents }, uBurst: { value: bursts } }, view.uniforms, water),
        vertexShader: BUBBLE_VERTEX,
        fragmentShader: BUBBLE_FRAGMENT,
        transparent: true,
        depthWrite: false
    });

    const snowGeometry = quads(SNOW_MAX);
    const snowSeeds = new Float32Array(SNOW_MAX * 4);
    for (let i = 0; i < snowSeeds.length; i++) snowSeeds[i] = rng();
    snowGeometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(snowSeeds, 4));
    const snowMaterial = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        uniforms: Object.assign({}, view.uniforms, water),
        vertexShader: SNOW_VERTEX,
        fragmentShader: SNOW_FRAGMENT,
        transparent: true,
        depthWrite: false
    });

    const group = new THREE.Group();
    const snow = new THREE.Mesh(snowGeometry, snowMaterial);
    const bubbles = new THREE.Mesh(bubbleGeometry, bubbleMaterial);
    snow.frustumCulled = bubbles.frustumCulled = false;
    snow.renderOrder = 30;
    bubbles.renderOrder = 31;
    group.add(snow, bubbles);
    let nextBurst = 0;

    function setTier(next) {
        snowGeometry.instanceCount = next === 'high' ? 700 : next === 'medium' ? 500 : 320;
    }
    setTier(tier);

    return {
        group,
        setTier,
        /** Vents sit in the reef: two left and right of the sand, one in front of the right reef. */
        layout(current) {
            const a = current.aspect;
            const spots = [
                [Math.min(-a + 1.08, -0.30), -0.66, 3.3],
                [Math.max(a - 0.98, 0.34), -0.56, 3.9],
                [Math.max(a - 0.34, 0.45), -0.80, 2.5]
            ];
            spots.forEach(function (s, i) {
                current.imageToWorld(s[0], s[1], s[2], vents[i]);
            });
        },
        burst(time, current) {
            const origin = current.imageToWorld(Math.min(current.aspect * 0.42, 0.75), -1.02, 3.0, new THREE.Vector3());
            bursts[nextBurst].set(origin.x, origin.y, origin.z, time);
            nextBurst = (nextBurst + 1) % BURSTS;
        },
        dispose() {
            bubbleGeometry.dispose();
            bubbleMaterial.dispose();
            snowGeometry.dispose();
            snowMaterial.dispose();
        }
    };
}
