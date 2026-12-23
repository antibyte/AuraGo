// Jet flames of a ThreeDee robot: per nozzle an axial billboard with white-hot core, coloured mantle, ragged edge
// and shock diamonds, a small nozzle glow and, where the exhaust reaches the water, a flat glow, a splash crown
// and fine spray. Everything of one robot is one instanced draw call, animated in the shaders.
// Exhaust axis: the local +Z of the jet_* empties (see RIG.md; checked on the v1 GLBs).

import * as THREE from 'three';
import { NOISE_GLSL, lightMaterial, trackViewport } from './effect-noise.js';
import { WATER_HEIGHT_GLSL } from './water-field.js';

// the water mesh: its calm level and the depth of its middle (water-material.js)
const WATER_Y = -2.55;
const GRID_CENTRE_Z = -5.3;

const NOZZLES = 2;
const SPRAY = 320;          // droplets per nozzle
const MIST = 3;             // soft puffs per nozzle
const EMBERS = 18;          // glowing scraps torn off the end of each flame
const ARCS = 3;             // pieces of one ring of the water crown, each a curved wall of the strip

const KINDS = {
    red: { core: [1.0, 0.56, 0.085], mantle: [1.0, 0.17, 0.0], outer: [0.55, 0.022, 0.0], length: 0.48, width: 0.145, splash: 1.45, crown: [0.34, 0.46], cover: 1 },
    white: { core: [0.66, 1.0, 1.0], mantle: [0.008, 0.52, 0.76], outer: [0.002, 0.13, 0.42], length: 0.28, width: 0.080, splash: 0.95, crown: [0.125, 0.155], cover: 0.25 }
};

const VERTEX = /* glsl */`
uniform vec4 uPos[${NOZZLES}];          // nozzle, flame length
uniform vec4 uDir[${NOZZLES}];          // exhaust axis, flame half width
uniform vec4 uHit[${NOZZLES}];          // point on the water, strength
uniform vec3 uBend;
uniform float uTime, uViewH, uSplash;
uniform vec2 uCrown;                    // radius and height of the water crown
attribute vec4 iData;                   // type, nozzle, seed, seed
varying vec2 vQ;
varying float vType, vSeed, vLife, vStrength;
${NOISE_GLSL}
#ifdef WAVES
${WATER_HEIGHT_GLSL}
#endif
// height of the drawn water under a world point, so that nothing of the splash floats or drowns
float surfaceAt(vec3 p, float level) {
#ifdef WAVES
    return ${WATER_Y.toFixed(2)} + waterFieldHeight(p.xz - vec2(0.0, ${GRID_CENTRE_Z.toFixed(2)}));
#else
    return level;
#endif
}
void main() {
    float type = iData.x;
    int n = int(iData.y);
    float seed = iData.z, seed2 = iData.w;
    vec3 nozzle = uPos[n].xyz, axis = uDir[n].xyz, hit = uHit[n].xyz;
    float len = uPos[n].w, width = uDir[n].w, strength = uHit[n].w;
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec3 P = nozzle;
    float x = position.x, y = position.y;           // x -1..1, y 0..1
    vType = type;
    vSeed = seed;
    vLife = 0.0;
    vStrength = strength;
    vQ = vec2(x, y);
    bool mirrored = cameraPosition.y < hit.y;       // the water mirror looks from below the surface
    if (type > 5.5) {
        // embers: torn off the last part of the flame, carried on and cooling
        float rate = 1.7 + seed2 * 1.6;
        float phase = fract(uTime * rate + seed * 9.0);
        float turn = floor(uTime * rate + seed * 9.0);
        float a = fract(seed * 57.3 + turn * 0.618) * 6.283;
        vec3 one = normalize(cross(axis, vec3(0.0, 0.0, 1.0)));
        vec3 spread = one * cos(a) + cross(axis, one) * sin(a);
        float from = 0.45 + 0.35 * fract(seed2 * 13.1 + turn * 0.31);
        vec3 p = nozzle + axis * (len * (from + phase * (0.8 + 0.7 * seed2)))
            + uBend * (len * from) + spread * width * (0.35 + 1.9 * phase) + vec3(0.0, 0.12 * phase * phase, 0.0);
        float dist = max(distance(cameraPosition, p), 0.1);
        float pixel = 2.0 * dist / (projectionMatrix[1][1] * max(uViewH, 1.0));
        float radius = max(0.0035 + 0.006 * fract(seed * 13.7), pixel * 1.2);
        vec3 side = cross(axis, cameraPosition - p);
        side = length(side) > 1e-6 ? normalize(side) : right;
        P = p + axis * (y - 0.5) * radius * 5.0 + side * x * radius;
        vLife = phase;
        vQ = vec2(x, y * 2.0 - 1.0);
        if (p.y < hit.y && strength > 0.0) P = nozzle;
    } else if (type > 4.5) {
        // the water crown: two torn rings of sheets that rise, flare and collapse; h is up, y runs round
        float ring = seed2;
        float phase = fract(uTime * 1.35 + ring * 0.5 + float(n) * 0.27);
        float h = x * 0.5 + 0.5;
        float a = (seed + y / ${ARCS}.0) * 6.28318 + ring * 1.9 + float(n);
        vec2 c = vec2(cos(a), sin(a));
        float tongue = fxNoise(c * 3.6 + vec2(ring * 7.0 + uTime * 0.9, float(n) * 5.0 - uTime * 0.7));
        float fine = fxNoise(c * 9.0 - vec2(uTime * 2.1, ring * 3.0));
        float swell = pow(max(sin(3.14159 * (0.08 + 0.86 * phase)), 0.0), 0.7);
        float tall = uCrown.y * swell * (0.42 + 1.25 * tongue * tongue + 0.16 * fine) * (0.45 + 0.55 * sqrt(strength));
        float wide = uCrown.x * (ring > 0.5 ? 1.0 : 0.68) * (0.68 + 0.55 * phase) * (1.0 + 0.55 * h * h);
        P = hit + vec3(c.x * wide, 0.0, c.y * wide);
        P.y = surfaceAt(P, hit.y) + h * tall - 0.004;
        vQ = vec2(h, a);
        vLife = phase;
        vSeed = ring;
        if (strength <= 0.001 || mirrored) P = nozzle;
    } else if (type < 0.5) {
        vec3 centre = nozzle + axis * (len * y) + uBend * (len * y * y);
        vec3 ahead = axis + uBend * (2.0 * y);
        vec3 side = cross(ahead, cameraPosition - centre);
        side = length(side) > 1e-6 ? normalize(side) : right;
        P = centre + side * x * width * 1.85;
    } else if (type < 1.5) {
        vec2 q = vec2(x, y * 2.0 - 1.0);
        vec3 toCamera = normalize(cameraPosition - nozzle);
        P = nozzle + axis * width * 0.45 + toCamera * width * 1.1 + (right * q.x + up * q.y) * width * 2.1;
        vQ = q;
    } else if (type < 2.5) {
        vec2 q = vec2(x, y * 2.0 - 1.0);
        float r = 0.27 + 0.38 * strength;
        P = hit + vec3(q.x * r, 0.035, q.y * r);
        vQ = q;
        if (strength <= 0.001) P = nozzle;
    } else if (type < 3.5) {
        // a droplet. seed2 below 0.7: the crown, thrown up and out from the rim of the pressed hollow;
        // above: single drops that fly higher and farther
        bool crown = seed2 < 0.7;
        float pick = fract(seed2 * 31.7);
        float rate = crown ? 1.9 + pick * 1.2 : 1.2 + pick;
        float phase = fract(uTime * rate + seed * 17.0);
        float age = phase / rate;
        float turn = floor(uTime * rate + seed * 17.0);
        float angle = fract(seed * 91.7 + turn * 0.618) * 6.283;
        // the crown breaks into fingers: its drops gather around a few directions
        if (crown) angle = (floor(angle * 2.55) + 0.5 + (fract(seed * 77.1) - 0.5) * (0.3 + 0.9 * phase)) / 2.55;
        // torn: some stretches of the ring throw high, others hardly at all
        float torn = fract(sin(floor(angle * 2.1 + float(n) * 3.0) * 78.233 + floor(uTime * 5.0) * 0.37) * 43758.5453);
        float outward = crown ? 0.28 + 0.65 * fract(seed2 * 7.3 + turn * 0.37)
            : 0.35 + 0.90 * fract(seed2 * 7.3 + turn * 0.37);
        float rise = crown ? (0.55 + 1.35 * torn) * (0.35 + 0.65 * fract(seed * 3.9 + turn * 0.21))
            : 0.6 + 1.5 * fract(seed * 3.9 + turn * 0.21) * fract(seed2 * 5.1);
        rise *= (0.45 + 0.55 * strength) * sqrt(uSplash);
        outward *= (0.55 + 0.45 * strength) * uSplash;
        vec3 flat_ = vec3(cos(angle), 0.0, sin(angle));
        // drops of the crown leave from its torn upper edge
        vec3 start = hit + (crown ? flat_ * uCrown.x * (0.85 + 0.45 * fract(seed * 53.0))
            + vec3(0.0, uCrown.y * (0.25 + 0.6 * torn) * strength, 0.0) : flat_ * (0.04 + 0.1 * pick));
        start.y += surfaceAt(start, hit.y) - hit.y;
        vec3 p = start + flat_ * outward * age + vec3(0.0, rise * age - 2.6 * age * age, 0.0);
        vec3 velocity = flat_ * outward + vec3(0.0, rise - 5.2 * age, 0.0);
        float speed = length(velocity);
        vec3 along = velocity / max(speed, 1e-4);
        float dist = max(distance(cameraPosition, p), 0.1);
        float pixel = 2.0 * dist / (projectionMatrix[1][1] * max(uViewH, 1.0));
        float size = fract(seed * 13.7);
        float radius = max(0.005 + 0.011 * size * size * size, pixel * 1.15);
        vec3 side = cross(along, cameraPosition - p);
        side = length(side) > 1e-6 ? normalize(side) : right;
        P = p + along * (y - 0.5) * (radius * 2.0 + speed * 0.020) + side * x * radius;
        vLife = phase;
        vQ = vec2(x, y * 2.0 - 1.0);
        if (strength <= 0.001 || p.y < surfaceAt(p, hit.y) - 0.02) P = nozzle;
    } else {
        // mist at the foot: soft round puffs that drift outwards
        float phase = fract(uTime * (0.8 + seed2 * 0.6) + seed * 11.0);
        float angle = seed * 6.283 * 3.0;
        vec3 flat_ = vec3(cos(angle), 0.0, sin(angle));
        float r = (0.09 + 0.10 * phase + 0.04 * seed2) * (0.7 + 0.5 * strength) * uSplash;
        vec3 centre = hit + flat_ * (0.07 + 0.22 * phase) * uSplash + vec3(0.0, r * 0.45 + 0.05 * phase, 0.0);
        vec2 q = vec2(x, y * 2.0 - 1.0);
        P = centre + (right * q.x * 1.25 + up * q.y * 0.8) * r;
        vQ = q;
        vLife = phase;
        if (strength <= 0.001 || mirrored) P = nozzle;
    }
    gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.0);
}
`;

const FRAGMENT = /* glsl */`
uniform vec3 uCore, uMantle, uOuter;
uniform float uTime, uThrust, uCover;
uniform vec4 uHit[${NOZZLES}];
varying vec2 vQ;
varying float vType, vSeed, vLife, vStrength;
${NOISE_GLSL}
void main() {
    vec3 color = vec3(0.0);
    float cover = 0.0;              // how much of the background the flame hides; everything else only adds
    float flicker = 0.90 + 0.10 * fxNoise(vec2(uTime * 23.0, vSeed * 40.0));
    if (vType < 0.5) {
        float u = vQ.x * 1.85, v = vQ.y;
        // profile of the plume: narrow at the nozzle, swelling, then a long point
        float body = mix(0.72, 1.05, smoothstep(0.0, 0.16, v)) * pow(max(1.0 - v, 0.0), 0.55);
        float n = fxFbm(vec2(u * 2.3 + vSeed * 9.0, v * 6.5 - uTime * 11.0));
        float n2 = fxNoise(vec2(u * 5.0 - vSeed * 4.0, v * 15.0 - uTime * 21.0));
        // tongues: long licks that travel down the flame and reach far outside its body
        float lick = fxNoise(vec2(u * 2.7 + sin(v * 9.0 - uTime * 17.0) * 0.45 + vSeed * 3.0, v * 3.4 - uTime * 7.5));
        float ragged = (n - 0.5) * (0.08 + 0.9 * v) + (n2 - 0.5) * 0.5 * v + (max(0.5 - lick, 0.0) * 1.1 - max(lick - 0.5, 0.0) * 2.6) * smoothstep(0.08, 0.55, v);
        float r = max(abs(u + (n - 0.5) * 0.45 * v) / max(body, 0.04) + ragged, 0.0);
        float tip = 1.0 - smoothstep(0.66, 1.02, v + (n - 0.5) * 0.34 - (lick - 0.5) * 0.45);
        float start = smoothstep(0.0, 0.015, v);
        float side = 1.0 - smoothstep(1.4, 1.85, abs(u));
        float fire = exp(-fxSq(fxSq(r / 0.90))) * tip * side;
        float haze = exp(-fxSq(r / 1.2)) * tip * side;
        float core = exp(-fxSq(fxSq(r / 0.29))) * (1.0 - smoothstep(0.06, 0.34 + 0.3 * uThrust, v + (n - 0.5) * 0.3));
        float diamonds = 0.0;
        for (int i = 0; i < 3; i++) {
            float at = 0.17 + float(i) * 0.165;
            float shape = abs(v - at) / 0.060 + abs(u) / (0.46 * body + 0.02);
            diamonds += exp(-fxSq(shape)) * (1.0 - float(i) * 0.3);
        }
        // white-yellow inside, the mantle colour around it, deep at the torn edge and towards the tail
        float deep = clamp(smoothstep(0.25, 0.82, r) + v * 0.75, 0.0, 1.0);
        vec3 flame = mix(uMantle, uOuter, deep);
        // only the heart goes over white: the edge stays below it, so that it keeps its colour
        color = uOuter * haze * 0.20
            + flame * fire * (1.02 - 0.35 * v) * (0.20 + 1.6 * n * n) * (1.0 - 0.6 * core)
            + uCore * core * 2.3
            + mix(uCore, uMantle, 0.35) * diamonds * 0.8;
        color *= start * flicker;
        // fire, not gas: its body keeps the blue water behind it out of its colour
        cover = clamp(fire * (0.92 - 0.55 * v) * (0.45 + 0.9 * n), 0.0, 0.85) * start * uCover;
    } else if (vType < 1.5) {
        float r = length(vQ);
        if (r >= 1.0) discard;
        color = (uCore * exp(-fxSq(r / 0.19)) * 2.1 + uMantle * exp(-fxSq(r / 0.5)) * (1.0 - r) * 0.55) * flicker;
    } else if (vType < 2.5) {
        float r = length(vQ);
        if (r >= 1.0 || vStrength <= 0.001) discard;
        float n = fxFbm(vec2(atan(vQ.y, vQ.x) * 2.6, r * 5.0 - uTime * 3.2));
        float rings = pow(0.5 + 0.5 * sin(r * 21.0 - uTime * 13.0 + n * 6.0), 6.0);
        float foam = smoothstep(0.50, 0.90, fxNoise(vQ * 8.0 + vec2(uTime * 1.6, -uTime * 1.1))) * exp(-fxSq((r - 0.34) / 0.22));
        color = uMantle * (exp(-fxSq(r / 0.34)) * 0.62 + rings * exp(-r * 2.6) * 0.55) * (0.6 + 0.8 * n)
            + uCore * exp(-fxSq(r / 0.13)) * 1.25
            + mix(vec3(0.30, 0.46, 0.55), uMantle, 0.55) * foam * 0.62;
        color *= vStrength * (1.0 - smoothstep(0.7, 1.0, r)) * flicker;
    } else if (vType < 3.5) {
        float r = length(vQ);
        if (r >= 1.0) discard;
        float young = 1.0 - vLife;
        float sparkle = step(0.84, fxHash(vec2(vSeed * 100.0, floor(uTime * 17.0))));
        float bead = exp(-fxSq(r / 0.70)) * (1.0 - r * r);
        // lit from inside: young drops near the flame take its colour, the outer ones stay pale
        vec3 water = mix(vec3(0.50, 0.70, 0.90), uMantle * 1.2 + uCore * 0.45, young * young * young * 0.75);
        color = water * bead * (1.25 + 0.9 * young + 2.4 * sparkle) * vStrength * (1.0 - smoothstep(0.65, 1.0, vLife));
    } else if (vType > 5.5) {
        float r = length(vQ);
        if (r >= 1.0) discard;
        color = mix(uCore, uMantle, smoothstep(0.0, 0.55, vLife)) * exp(-fxSq(r / 0.6)) * (1.0 - r)
            * 4.2 * fxSq(1.0 - vLife) * smoothstep(0.0, 0.08, vLife);
    } else if (vType > 4.5) {
        float h = vQ.x;
        // fine jets that rise out of a foaming foot and end in drops; no closed sheet anywhere
        float bend = (fxNoise(vec2(vQ.y * 3.0 + vSeed * 9.0, h * 4.0 - uTime * 2.3)) - 0.5) * 0.28 * h;
        vec2 c = vec2(cos(vQ.y + bend), sin(vQ.y + bend));
        float strand = 1.0 - abs(2.0 * fxNoise(c * 24.0 + vec2(h * 1.6 - uTime * 1.9, vSeed * 5.0)) - 1.0);
        strand = fxSq(fxSq(strand)) * strand;
        float reach = 0.25 + 0.75 * fxNoise(c * 8.0 + vec2(uTime * 1.7, vSeed * 9.0));
        float jet = strand * (1.0 - smoothstep(reach * 0.45, reach, h));
        float foam = fxFbm(c * 13.0 + vec2(vSeed * 11.0, h * 7.0 - uTime * 3.6));
        float foot = (1.0 - smoothstep(0.0, 0.26, h)) * smoothstep(0.35, 0.8, foam);
        float bead = smoothstep(0.76, 0.90, fxNoise(c * 38.0 + vec2(h * 20.0 - uTime * 7.0, 3.0)))
            * smoothstep(0.12, 0.35, h) * (1.0 - smoothstep(reach, reach + 0.3, h));
        float heat = fxSq(1.0 - h) * (1.0 - h) * (0.55 + 0.45 * foam);
        // the flame colours the foot alone: half way up, orange and water blue would only add to grey
        vec3 water = mix(vec3(0.38, 0.62, 0.95), uMantle * 1.35 + uCore * 0.22, clamp(fxSq(heat) * 1.3, 0.0, 0.92));
        vec3 pale = mix(water, vec3(0.85, 0.95, 1.0), 0.75);
        color = water * (jet * 0.85 + foot * 0.55) + pale * (jet * jet * 0.55 + bead * 0.9);
        // soft where it leaves the water
        color *= 1.1 * vStrength * smoothstep(0.0, 0.08, h) * smoothstep(0.0, 0.1, vLife)
            * (1.0 - smoothstep(0.66, 1.0, vLife)) * (1.0 - smoothstep(0.86, 1.0, h));
    } else {
        float r = length(vQ);
        if (r >= 1.0) discard;
        float soft = fxSq(1.0 - r * r);
        if (soft < 0.05) discard;
        float n = fxNoise(vQ * 2.8 + vec2(vSeed * 37.0, -uTime * 1.3));
        float fine = fxNoise(vQ * 5.0 + vec2(vSeed * 11.0, -uTime * 4.0));
        float density = soft * (1.0 - r) * smoothstep(0.15, 0.95, n) * (0.55 + 0.9 * fine * fine);
        color = mix(vec3(0.30, 0.46, 0.60), uMantle * 1.1 + uCore * 0.18, 0.88 * (1.0 - 0.6 * vLife))
            * density * 1.45 * vStrength * sin(min(vLife * 1.1 + 0.1, 1.0) * 3.14159);
    }
    gl_FragColor = vec4(color, cover);
}
`;

export function createJets(options = {}) {
    const nozzles = (options.nozzles || []).slice(0, NOZZLES);
    const random = options.random || Math.random;
    const look = KINDS[options.kind === 'red' ? 'red' : 'white'];

    // a strip with 10 segments: the flame bends, everything else uses it as a quad
    const segments = 10;
    const base = [], index = [];
    for (let i = 0; i <= segments; i++) base.push(-1, i / segments, 0, 1, i / segments, 0);
    for (let i = 0; i < segments; i++) {
        const p = i * 2;
        index.push(p, p + 1, p + 3, p, p + 3, p + 2);
    }
    const flat = [], flatIndex = [];
    flat.push(...base);
    flatIndex.push(...index);
    const data = [];
    // flames last, so that they stay on top of their own splash
    const add = (type, count) => {
        for (let n = 0; n < nozzles.length; n++) {
            for (let i = 0; i < count; i++) {
                const seed = type === 4 ? (i + random() * 0.7) / count : random();
                data.push(type, n, seed, random());
            }
        }
    };
    add(2, 1);
    add(4, MIST);
    for (let n = 0; n < nozzles.length; n++) {
        // two overlapping rings: type, nozzle, start of the arc, ring
        for (let ring = 0; ring < 2; ring++) for (let k = 0; k < ARCS; k++) data.push(5, n, k / ARCS, ring);
    }
    add(3, SPRAY);
    add(0, 1);
    add(1, 1);
    add(6, EMBERS);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(flat, 3));
    geometry.setIndex(flatIndex);
    geometry.setAttribute('iData', new THREE.InstancedBufferAttribute(new Float32Array(data), 4));
    geometry.instanceCount = data.length / 4;

    const pos = [], dir = [], hit = [];
    for (let i = 0; i < NOZZLES; i++) {
        pos.push(new THREE.Vector4());
        dir.push(new THREE.Vector4(0, -1, 0, 0));
        hit.push(new THREE.Vector4());
    }
    const linear = (rgb) => new THREE.Color(rgb[0], rgb[1], rgb[2]);
    const uniforms = {
        uPos: { value: pos }, uDir: { value: dir }, uHit: { value: hit },
        uBend: { value: new THREE.Vector3() },
        uTime: { value: 0 }, uViewH: { value: 1080 }, uThrust: { value: 0 }, uSplash: { value: look.splash }, uCover: { value: look.cover }, uCrown: { value: new THREE.Vector2(look.crown[0], look.crown[1]) },
        uCore: { value: linear(look.core) }, uMantle: { value: linear(look.mantle) }, uOuter: { value: linear(look.outer) }
    };
    const field = options.field;
    if (field) Object.assign(uniforms, {
        waterFieldMap: field.uniforms.waterFieldMap,
        waterFieldInfo: field.uniforms.waterFieldInfo,
        waterFieldSub: field.uniforms.waterFieldSub
    });
    const material = lightMaterial(VERTEX, FRAGMENT, uniforms);
    if (field) material.defines = { WAVES: '' };
    // premultiplied: with no cover it is plain additive light
    material.blending = THREE.CustomBlending;
    material.blendSrc = THREE.OneFactor;
    material.blendDst = THREE.OneMinusSrcAlphaFactor;
    const object = new THREE.Mesh(geometry, material);
    object.name = 'threedee-jets';
    object.frustumCulled = false;
    object.renderOrder = 16;
    object.visible = false;
    trackViewport(object, uniforms.uViewH);

    const p = new THREE.Vector3();
    const axis = new THREE.Vector3();
    const bend = new THREE.Vector3();
    let shown = 0;          // smoothed thrust, so that take-off stretches the flame instead of snapping
    let started = false;
    let clock = random() * 30;
    let disposed = false;

    // view: { thrust: 0 hover .. 1 take-off (below 0: off), time, waterY: number or [perNozzle], velocity, camera }
    function update(dt, view) {
        if (disposed) return;
        const data_ = view || {};
        const step = dt > 0 ? Math.min(dt, 0.1) : 0;
        clock += step;
        const time = data_.time === undefined ? clock : data_.time % 600;
        const thrust = data_.thrust === undefined ? 0 : data_.thrust;
        object.visible = thrust >= 0 && nozzles.length > 0;
        if (!object.visible) return;
        const wanted = Math.min(1, thrust);
        shown = started ? shown + (wanted - shown) * (1 - Math.exp(-step * (wanted > shown ? 16 : 6))) : wanted;
        started = true;
        uniforms.uTime.value = time;
        uniforms.uThrust.value = shown;
        const velocity = data_.velocity;
        bend.set(0, 0, 0);
        if (velocity) {
            bend.set(-velocity.x, -velocity.y * 0.3, -velocity.z).multiplyScalar(0.3);
            if (bend.lengthSq() > 0.25) bend.setLength(0.5);
        }
        uniforms.uBend.value.copy(bend);
        const waterY = data_.waterY === undefined ? -2.55 : data_.waterY;
        for (let i = 0; i < nozzles.length; i++) {
            const nozzle = nozzles[i];
            nozzle.updateWorldMatrix(true, false);
            const m = nozzle.matrixWorld.elements;
            p.set(m[12], m[13], m[14]);
            axis.set(m[8], m[9], m[10]).normalize();
            const wobble = 1 + 0.07 * Math.sin(time * 47 + i * 2.1) + 0.05 * Math.sin(time * 29 + i * 5.3);
            const length = look.length * (1 + 1.5 * shown) * wobble;
            pos[i].set(p.x, p.y, p.z, length);
            dir[i].set(axis.x, axis.y, axis.z, look.width * (0.92 + 0.22 * shown));
            // where the exhaust meets the water, and how hard
            const level = typeof waterY === 'number' ? waterY : waterY[i];
            const height = p.y - level;
            const down = Math.max(-axis.y, 0.2);
            const reach = length * 2.1 + 0.3;
            let force = 0;
            if (axis.y < -0.25 && height > -0.05) {
                force = 1 - THREE.MathUtils.smoothstep(height / down, length * 0.7, reach);
                force *= 0.75 + 0.25 * shown;
            }
            const travel = Math.min(Math.max(height, 0) / down, reach);
            hit[i].set(p.x + (axis.x + bend.x) * travel, level, p.z + (axis.z + bend.z) * travel, force);
        }
    }

    function dispose() {
        if (disposed) return;
        disposed = true;
        if (object.parent) object.parent.remove(object);
        geometry.dispose();
        material.dispose();
    }

    return { object, update, dispose };
}
