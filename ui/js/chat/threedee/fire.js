// Fire of the ThreeDee duel: licking tongues (slicks, burning robots), explosions whose fireballs roll into dark
// smoke, lit smoke puffs, embers and the warm light that fire throws on the water. Everything is one instanced
// draw call with premultiplied blending (as in jets.js): smoke covers, fire adds, sorted far to near.

import * as THREE from 'three';
import { NOISE_GLSL } from './effect-noise.js';

// colours as sRGB hex: `color` the body of the flame, `core` its heart, `rim` an optional tint of the torn edge
export const FIRE = Object.freeze({
    red: Object.freeze({ color: 0xff6000, core: 0xffc648 }),
    white: Object.freeze({ color: 0xff6000, core: 0xffc648, rim: 0x17c8e6 }),
    nova: Object.freeze({ color: 0x8a46ff, core: 0xe6d6ff, rim: 0x3f6bff })
});

const TYPE = Object.freeze({ FLAME: 0, BALL: 1, SMOKE: 2, FLASH: 3, POOL: 4, EMBER: 5 });
const STRIDE = 28;      // x y z, vx vy vz, age, life, size, type, seed, lean x z, floor, body, core, rim, rim amount, drag, buoyancy, heat, aspect
const FLOATS = 24;      // per instance in the buffer
const POOLS = 8;
const SMOKE_COLOR = 0x2a262b;

const VERTEX = /* glsl */`
uniform float uViewH;
attribute vec4 iPos;        // spawn point or centre, type
attribute vec4 iShape;      // half width or radius, height, age 0..1, seed
attribute vec4 iAxis;       // lean x z, soft floor, age in seconds
attribute vec4 iBody;       // rgb, alpha
attribute vec4 iCore;       // rgb, heat
attribute vec4 iRim;        // rgb, amount
varying vec2 vQ;
varying vec3 vWorld;
varying vec4 vShape, vBody, vCore, vRim;
varying vec3 vInfo;         // type, floor, age in seconds
void main() {
    float type = iPos.w;
    float x = position.x, y = position.y;       // x -1..1, y 0..1
    vShape = iShape;
    vBody = iBody;
    vCore = iCore;
    vRim = iRim;
    vInfo = vec3(type, iAxis.z, iAxis.w);
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec3 centre = iPos.xyz;
    vec3 P;
    float pull = 0.0;       // depth only: how far towards the eye the fragment counts
    if (type < 0.5) {
        vec3 axis = normalize(vec3(iAxis.x, 1.0, iAxis.y));
        vec3 side = cross(axis, cameraPosition - centre);
        side = length(side) > 1e-5 ? normalize(side) : right;
        float v = y * 1.2 - 0.1;
        P = centre + axis * (iShape.y * v) + side * x * iShape.x;
        vQ = vec2(x, v);
        pull = iShape.x * 0.5;
    } else if (type > 3.5 && type < 4.5) {
        float r = iShape.x;
        P = centre + vec3(x * r, 0.02, (y * 2.0 - 1.0) * r * 0.8);
        vQ = vec2(x, y * 2.0 - 1.0);
        // waves must not cut the light lying on them
        pull = 0.32;
        if (cameraPosition.y < centre.y + 0.05) P = centre;
    } else if (type > 4.5) {
        float pixel = 2.0 * max(distance(cameraPosition, centre), 0.1) / (projectionMatrix[1][1] * max(uViewH, 1.0));
        float r = max(iShape.x, pixel * 1.3);
        P = centre + right * x * r + up * (y * 2.0 - 1.0) * r * 2.4;
        vQ = vec2(x, y * 2.0 - 1.0);
    } else {
        vec2 q = vec2(x, y * 2.0 - 1.0);
        P = centre + (right * q.x + up * q.y) * iShape.x;
        vQ = q;
        pull = iShape.x * (type > 2.5 ? 0.6 : 0.35);
    }
    vWorld = P;
    gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.0);
    if (pull > 0.0) {
        vec3 to = cameraPosition - P;
        float d = length(to);
        vec4 near_ = projectionMatrix * viewMatrix * vec4(P + to * (min(pull, d * 0.5) / max(d, 1e-4)), 1.0);
        gl_Position.z = near_.z / near_.w * gl_Position.w;
    }
}
`;

const FRAGMENT = /* glsl */`
uniform float uTime;
varying vec2 vQ;
varying vec3 vWorld;
varying vec4 vShape, vBody, vCore, vRim;
varying vec3 vInfo;
uniform sampler2D uNoise;
${NOISE_GLSL}
// the value noise of effect-noise.js from a table: the same look for one fetch instead of four hashes
float nz(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    return textureLod(uNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 256.0, 0.0).r;
}
float fbm(vec2 p) { return nz(p) * 0.62 + nz(p * 2.17 + 19.1) * 0.38; }
// heat 0 .. 1 to colour: deep red at the torn edge, the body colour, then the heart
vec3 ramp(float t) {
    vec3 deep = vBody.rgb * vec3(0.36, 0.14, 0.45);
    vec3 c = mix(deep, vBody.rgb, smoothstep(0.08, 0.50, t));
    return mix(c, vCore.rgb, smoothstep(0.55, 0.98, t));
}
void main() {
    float type = vInfo.x;
    float age = vShape.z, seed = vShape.w, seconds = vInfo.z;
    vec3 color = vec3(0.0);
    float cover = 0.0;
    float ground = smoothstep(vInfo.y - 0.035, vInfo.y + 0.075, vWorld.y);
    if (type < 0.5) {
        float u = vQ.x, v = vQ.y;
        // most of the quad beside the tongue is empty: leave before the noise
        if (abs(u) > 0.62 * clamp(1.25 - v, 0.0, 1.0) + 0.62 * clamp(v, 0.0, 1.0) + 0.12) discard;
        float t = seconds + seed * 37.0;
        float n1 = nz(vec2(u * 1.6 + seed * 11.0, v * 2.4 - t * 3.1));
        float n2 = nz(vec2(u * 3.9 - seed * 7.0, v * 5.2 - t * 6.4));
        float n3 = nz(vec2(u * 8.0 + seed * 3.0, v * 11.0 - t * 10.0));
        float high = clamp(v, 0.0, 1.0);
        // the tongue whips: the higher, the farther from its foot
        float x = u + ((n1 - 0.5) * 1.15 + sin(v * 5.0 - t * 8.5) * 0.17 + (n2 - 0.5) * 0.42) * high;
        float width = 0.60 * sqrt(clamp((v + 0.08) / 0.26, 0.0, 1.0)) * pow(max(1.0 - high, 0.0), 0.62) + 0.015;
        float d = 1.0 - abs(x) / width;
        float body = d + (n1 * 0.55 + n2 * 0.30 + n3 * 0.15 - 0.5) * (0.30 + 2.3 * high) - max(v - 0.62, 0.0) * 1.3;
        // the end of a tongue: it lets go of its foot and the rest flies up in scraps
        float dying = smoothstep(0.52, 1.0, age);
        body -= dying * (1.0 - smoothstep(dying * 0.5 - 0.25, dying * 0.5 + 0.35, v)) * 1.7 + dying * dying * 0.5;
        float a = smoothstep(0.0, 0.24, body) * (1.0 - smoothstep(0.86, 1.0, abs(u))) * (1.0 - smoothstep(0.9, 1.08, v))
            * smoothstep(-0.10, 0.13, v + (n2 - 0.5) * 0.10) * vBody.a * ground;
        if (a < 0.004) discard;
        float heart = exp(-fxSq(fxSq((x + (n3 - 0.5) * 0.3) / (width * 0.58)))) * (1.0 - smoothstep(0.03, 0.24 + 0.55 * n2 * n2, v)) * (1.0 - dying);
        float heat = clamp(body * 0.55 + (1.0 - high) * 0.56 - 0.20 + (n2 - 0.5) * 0.6 + (n3 - 0.5) * 0.34, 0.0, 0.92);
        a *= 1.0 - high * 0.55 * (1.0 - smoothstep(0.25, 0.7, n2));
        heat = max(heat, heart * (0.62 + 0.55 * n1));
        vec3 flame = ramp(heat) * (0.85 + 0.35 * heat + 1.9 * fxSq(fxSq(heat)));
        float edge = (1.0 - smoothstep(0.05, 0.70, body)) * vRim.a * (0.20 + 0.65 * smoothstep(0.1, 0.7, v));
        flame = mix(flame, vRim.rgb * 1.25, edge);
        color = flame * a * vCore.a;
        // the body hides what is behind, so that orange stays orange over blue water
        cover = a * (0.97 - 0.30 * heat - 0.14 * high) * (1.0 - edge * 0.5);
    } else if (type < 2.5) {
        bool ball = type < 1.5;
        float r = length(vQ);
        if (r >= 1.0) discard;
        float c = cos(seed * 6.283), s = sin(seed * 6.283);
        vec2 turned = vec2(c * vQ.x - s * vQ.y, s * vQ.x + c * vQ.y);
        // noise that rolls outwards from the middle and rises with age
        vec2 flow = vec2(seed * 31.0, seed * 17.0 - seconds * (ball ? 1.5 : 0.55));
        float warp = nz(turned * 1.7 + flow) - 0.5;
        float n = fbm(turned * 2.7 * (1.0 - 0.22 * age) + warp * 1.5 + flow);
        float n2 = fbm(vQ * (ball ? 3.1 : 4.4) + warp * 1.2 - vec2(seed * 13.0, seconds * (ball ? 2.6 : 0.9)));
        float shape = r + (n - 0.5) * 1.15 + (n2 - 0.5) * 0.45;
        // smoke frays while it dies
        float dens = (1.0 - smoothstep(0.50 - 0.20 * age, 0.86, shape + age * age * 0.18)) * (1.0 - smoothstep(0.80, 1.0, r));
        float a = dens * vBody.a * ground;
        if (a < 0.004) discard;
        // smoke: dark, with the cool sky on top and the fire below it
        float top = clamp(vQ.y * 0.7 + 0.45 + (n - 0.5) * 1.4, 0.0, 1.0);
        float under = clamp(0.55 - vQ.y * 0.8 + (n2 - 0.5) * 1.2, 0.0, 1.0);
        float lump = smoothstep(0.34, 0.68, n2);
        vec3 smoke = (ball ? vec3(0.010, 0.009, 0.013) : vRim.rgb * 0.55) * (0.4 + 1.3 * lump)
            + vec3(0.050, 0.085, 0.140) * fxSq(top) * lump * (0.5 + n)
            + vBody.rgb * fxSq(under) * (1.0 - 0.6 * lump) * vCore.a * 0.30 * fxSq(1.0 - age);
        if (ball) {
            float hot = 1.0 - smoothstep(0.04, 0.70, age);
            float cell = hot * 1.05 - r * 0.50 + (n2 - 0.52) * 1.55 + (n - 0.5) * 0.9 - 0.08;
            float burning = smoothstep(-0.06, 0.30, cell) * smoothstep(0.0, 0.16, hot);
            // the folds of a young fireball glow dark red, they are not yet soot
            smoke = mix(smoke, ramp(0.12) * 0.8, smoothstep(0.35, 0.85, hot));
            float heat = clamp(cell * 0.90 + 0.04, 0.0, 1.0);
            vec3 flame = ramp(heat) * (0.62 + 0.50 * heat + 1.7 * fxSq(fxSq(heat)));
            flame = mix(flame, vRim.rgb * 1.1, (1.0 - smoothstep(0.0, 0.45, dens)) * vRim.a * 0.7);
            // embers glow on in the folds of the young smoke
            smoke += vBody.rgb * smoothstep(0.66, 0.80, n2) * (1.0 - smoothstep(0.30, 0.70, age)) * 0.45;
            vec3 both = mix(smoke, flame, burning);
            float hide = mix(0.68, 0.96 - 0.30 * heat, burning);
            a *= mix(0.80, 1.0, burning);
            color = both * a;
            cover = a * hide;
        } else {
            color = smoke * a;
            cover = a;
        }
    } else if (type < 3.5) {
        float r = length(vQ);
        float an = atan(vQ.y, vQ.x);
        vec2 ring = vec2(cos(an), sin(an));
        float torn = nz(ring * 3.2 + seed * 23.0);
        float spikes = nz(ring * 8.0 - seed * 11.0);
        float reach = 0.34 + 0.40 * torn + 0.34 * spikes * spikes * spikes;
        float body = 1.0 - smoothstep(reach * 0.35, reach, r + (nz(vQ * 6.0 + seed * 7.0) - 0.5) * 0.26);
        float edge = 1.0 - smoothstep(0.82, 1.0, r);
        color = (mix(vBody.rgb * 1.3, vCore.rgb * 2.2, body) * body + vec3(1.0, 0.95, 0.86) * exp(-fxSq(r / 0.24)) * 5.0
            + vBody.rgb * fxSq(max(1.0 - r, 0.0)) * 0.55) * edge * vBody.a * ground;
        cover = body * 0.35 * vBody.a * ground;
    } else if (type < 4.5) {
        float r = length(vQ);
        if (r >= 1.0) discard;
        if (r > 0.97) discard;
        // broken into glints that lie flat on the water
        float n = nz(vec2(vWorld.x * 5.5, vWorld.z * 17.0 - uTime * 2.6));
        float n2 = nz(vec2(vWorld.x * 2.1 + uTime * 0.7, vWorld.z * 5.0 + uTime * 0.9));
        float glint = smoothstep(0.48, 0.92, n * 0.65 + n2 * 0.45);
        float flick = 0.82 + 0.36 * nz(vec2(uTime * 9.0, seed * 40.0));
        color = vBody.rgb * vec3(1.0, 1.35, 1.0) * (fxSq(fxSq(1.0 - r * r)) * 0.30 + glint * fxSq(1.0 - r) * (1.0 - r * 0.5) * 2.0) * vBody.a * flick;
    } else {
        float r = length(vQ);
        if (r >= 1.0) discard;
        color = mix(vCore.rgb, vBody.rgb, smoothstep(0.0, 0.5, age)) * fxSq(1.0 - r * r) * 3.4 * vBody.a * ground;
    }
    gl_FragColor = vec4(color, clamp(cover, 0.0, 1.0));
}
`;

export function createFire(options = {}) {
    const max = Math.max(8, Math.min(96, options.max || 96));
    const random = options.random || Math.random;
    const capacity = max + POOLS;

    const data = new Float32Array(max * STRIDE);
    const order = new Int32Array(capacity);         // slots far to near; pools have max + i
    const depth = new Float32Array(capacity);
    const free = new Int32Array(max);
    let freeCount = 0;
    let listed = 0;
    let count = 0;

    const pools = [];
    for (let i = 0; i < POOLS; i++) pools.push({ x: 0, y: 0, z: 0, heat: 0, shown: 0, seed: 0, listed: false, color: new THREE.Color() });

    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    const buffer = new THREE.InstancedInterleavedBuffer(new Float32Array(capacity * FLOATS), FLOATS);
    buffer.setUsage(THREE.DynamicDrawUsage);
    ['iPos', 'iShape', 'iAxis', 'iBody', 'iCore', 'iRim'].forEach((name, i) => {
        geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4));
    });
    geometry.instanceCount = 0;
    const out = buffer.array;

    // 256 x 256 lattice of random values from the injected generator
    const lattice = new Uint8Array(256 * 256);
    for (let i = 0; i < lattice.length; i++) lattice[i] = random() * 256;
    const noise = new THREE.DataTexture(lattice, 256, 256, THREE.RedFormat, THREE.UnsignedByteType);
    noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
    noise.minFilter = noise.magFilter = THREE.LinearFilter;
    noise.generateMipmaps = false;
    noise.unpackAlignment = 1;
    noise.needsUpdate = true;

    const uniforms = { uTime: { value: 0 }, uViewH: { value: 1080 }, uNoise: { value: noise } };
    const material = new THREE.ShaderMaterial({
        vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms,
        transparent: true, depthWrite: false, depthTest: true,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        side: THREE.DoubleSide, forceSinglePass: true
    });
    const object = new THREE.Mesh(geometry, material);
    object.name = 'threedee-fire';
    object.frustumCulled = false;
    object.renderOrder = 17;
    object.visible = false;
    const viewport = new THREE.Vector4();
    object.onBeforeRender = function (renderer) {
        renderer.getCurrentViewport(viewport);
        if (uniforms.uViewH.value !== viewport.w) {
            uniforms.uViewH.value = viewport.w;
            material.uniformsNeedUpdate = true;
        }
    };

    const body = new THREE.Color();
    const core = new THREE.Color();
    const rim = new THREE.Color();
    let waterY = -2.55;
    let clock = 0;
    let disposed = false;

    function reset() {
        listed = 0;
        count = 0;
        freeCount = max;
        for (let i = 0; i < max; i++) free[i] = max - 1 - i;
        for (let i = 0; i < POOLS; i++) {
            pools[i].heat = 0;
            pools[i].shown = 0;
            pools[i].listed = false;
        }
    }
    reset();

    // A free slot, or the particle that is nearest to its end: the one whose loss shows least.
    function take() {
        if (freeCount > 0) {
            const slot = free[--freeCount];
            order[listed++] = slot;
            count++;
            return slot;
        }
        let best = 0, worst = -1e9;
        for (let i = 0; i < max; i++) {
            const o = i * STRIDE;
            const type = data[o + 9];
            const spent = data[o + 6] / data[o + 7] + (type === TYPE.EMBER ? 0.5 : type === TYPE.FLASH ? -0.5 : 0);
            if (spent > worst) { worst = spent; best = i; }
        }
        return best;
    }

    function add(type, x, y, z, life, size) {
        const slot = take();
        const o = slot * STRIDE;
        data.fill(0, o, o + STRIDE);
        data[o] = x; data[o + 1] = y; data[o + 2] = z;
        data[o + 7] = life;
        data[o + 8] = size;
        data[o + 9] = type;
        data[o + 10] = random();
        // near the water fire and smoke end softly at their own foot, in the air they may hang down
        data[o + 13] = y - waterY < 0.45 ? y : waterY;
        data[o + 14] = body.r; data[o + 15] = body.g; data[o + 16] = body.b;
        data[o + 17] = core.r; data[o + 18] = core.g; data[o + 19] = core.b;
        data[o + 20] = rim.r; data[o + 21] = rim.g; data[o + 22] = rim.b;
        data[o + 26] = 1;
        return o;
    }

    function colours(o) {
        body.set(o.color === undefined ? FIRE.red.color : o.color);
        core.set(o.core === undefined ? FIRE.red.core : o.core);
        rim.set(o.rim === undefined ? 0x000000 : o.rim);
    }

    function feed(x, y, z, amount) {
        let best = null, near = 1.5;
        let weakest = pools[0];
        for (let i = 0; i < POOLS; i++) {
            const p = pools[i];
            if (p.heat < weakest.heat) weakest = p;
            if (p.heat <= 0.02) continue;
            const d = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z);
            if (d < near) { near = d; best = p; }
        }
        if (!best) {
            best = weakest;
            best.x = x; best.y = y; best.z = z;
            best.heat = 0;
            best.shown = 0;
            best.seed = random();
        }
        const share = amount / (best.heat + amount + 0.6);
        best.x += (x - best.x) * share;
        best.y += (y - best.y) * share;
        best.z += (z - best.z) * share;
        best.heat = Math.min(2.4, best.heat + amount);
        best.color.copy(body);
    }

    function ember(x, y, z, spread, up) {
        const o = add(TYPE.EMBER, x, y, z, 0.45 + random() * 0.65, 0.004 + random() * 0.005);
        data[o + 3] = (random() - 0.5) * spread;
        data[o + 4] = up * (0.5 + random());
        data[o + 5] = (random() - 0.5) * spread;
        data[o + 24] = 1.2;
        data[o + 25] = 0.25;
    }

    // position: the foot of the tongue. size: its height. lean: number (x) or { x, z }, sideways per unit of height.
    function flame(position, settings) {
        if (disposed || !position) return;
        const s = settings || {};
        colours(s);
        const size = (s.size === undefined ? 0.4 : s.size) * (0.8 + random() * 0.45);
        const life = (s.life === undefined ? 0.7 : s.life) * (0.8 + random() * 0.4);
        const o = add(TYPE.FLAME, position.x, position.y, position.z, life, size);
        const lean = s.lean;
        data[o + 11] = (typeof lean === 'number' ? lean : lean ? lean.x || 0 : 0) + (random() - 0.5) * 0.22;
        data[o + 12] = (lean && typeof lean !== 'number' ? lean.z || 0 : 0) + (random() - 0.5) * 0.15;
        data[o + 20 + 3] = s.rim === undefined ? 0 : 1;
        data[o + 27] = 0.25 + random() * 0.11;      // half width per height
        data[o + 4] = 0.04 + random() * 0.08;
        if (random() < 0.22) ember(position.x, position.y + size * 0.6, position.z, 0.5, 0.7);
        if (position.y - waterY < 0.5) feed(position.x, position.y, position.z, size * 0.24);
    }

    function puff(type, x, y, z, life, size) {
        const o = add(type, x, y, z, life, size);
        data[o + 24] = 3.2;
        return o;
    }

    function smoke(position, settings) {
        if (disposed || !position) return;
        const s = settings || {};
        body.set(FIRE.red.color);
        core.set(FIRE.red.color);
        rim.set(s.color === undefined ? SMOKE_COLOR : s.color);
        const size = (s.size === undefined ? 0.4 : s.size) * (0.85 + random() * 0.3);
        const life = (s.life === undefined ? 1.6 : s.life) * (0.85 + random() * 0.3);
        const o = puff(TYPE.SMOKE, position.x, position.y, position.z, life, size * 0.5);
        data[o + 3] = (random() - 0.5) * 0.12;
        data[o + 4] = (s.rise === undefined ? 0.45 : s.rise) * (0.8 + random() * 0.4);
        data[o + 5] = (random() - 0.5) * 0.12;
        data[o + 24] = 0.25;
        data[o + 26] = 0.30 + random() * 0.20;      // light from the fire below
    }

    // size: about the diameter of the fireball. smoke: amount 0 .. 1.5 of the smoke that is left over.
    function explosion(position, settings) {
        if (disposed || !position) return;
        const s = settings || {};
        colours(s);
        const size = s.size === undefined ? 1.2 : s.size;
        const amount = s.smoke === undefined ? 1 : s.smoke;
        const hasRim = s.rim === undefined ? 0 : 1;
        const x = position.x, y = position.y, z = position.z;
        const low = y - waterY < 0.45;

        let o = add(TYPE.FLASH, x, y + size * (low ? 0.2 : 0), z, 0.11, size * 0.72);

        for (let i = 0; i < 9; i++) {
            const a = i * 2.39996 + random() * 0.8;
            const flat = i === 0 ? 0 : 0.35 + random() * 0.65;
            const upward = i === 0 ? 0.35 : random();
            const dx = Math.cos(a) * flat, dz = Math.sin(a) * flat * 0.7;
            const dy = low ? upward : upward * 2 - 1;
            const radius = size * (i === 0 ? 0.40 : 0.21 + random() * 0.13);
            o = puff(TYPE.BALL, x + dx * size * 0.12, y + size * 0.14 + dy * size * 0.10, z + dz * size * 0.12,
                i === 0 ? 1.15 : 0.9 + random() * 0.5, radius);
            data[o + 3] = dx * size * 1.25;
            data[o + 4] = dy * size * 1.35;
            data[o + 5] = dz * size * 1.25;
            data[o + 25] = (0.7 + random() * 1.1) * (low ? size : 0.35);
            data[o + 23] = hasRim;
            data[o + 26] = 0.5;
            data[o + 27] = amount;
        }
        // tongues thrown out along the water
        for (let i = 0; i < 7; i++) {
            const a = i / 7 * Math.PI * 2 + random() * 0.7;
            const c = Math.cos(a), d = Math.sin(a);
            o = add(TYPE.FLAME, x + c * size * 0.12, y, z + d * size * 0.09, 0.28 + random() * 0.22, size * (0.34 + random() * 0.30));
            data[o + 3] = c * size * 0.9;
            data[o + 5] = d * size * 0.6;
            data[o + 11] = c * 0.6;
            data[o + 12] = d * 0.4;
            data[o + 23] = hasRim;
            data[o + 24] = 3.5;
            data[o + 27] = 0.34 + random() * 0.14;
        }
        for (let i = 0; i < 9; i++) ember(x, y + size * 0.2, z, size * 4.2, size * 1.8);
        // what is left climbs out of the ball once the fire is gone
        const late = Math.round(3 * Math.min(1.5, amount));
        for (let i = 0; i < late; i++) {
            rim.set(SMOKE_COLOR);
            o = puff(TYPE.SMOKE, x + (random() - 0.5) * size * 0.35, y + size * (0.35 + 0.15 * i), z + (random() - 0.5) * size * 0.25,
                0.95 + random() * 0.35, size * 0.2);
            data[o + 6] = -(0.18 + 0.09 * i);       // waits
            data[o + 4] = (low ? 0.45 : 0.15) + random() * 0.3;
            data[o + 24] = 0.3;
            data[o + 26] = 0.7;
        }
        feed(x, low ? y : waterY, z, low ? 2.2 * Math.min(1.2, size) : Math.max(0, 1.6 - (y - waterY)));
    }

    function smooth(a, b, v) {
        const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
        return t * t * (3 - 2 * t);
    }

    function write(n, slot) {
        const at = n * FLOATS;
        if (slot >= max) {
            const p = pools[slot - max];
            out[at] = p.x; out[at + 1] = p.y; out[at + 2] = p.z; out[at + 3] = TYPE.POOL;
            out[at + 4] = 0.8 + 0.55 * Math.min(p.shown, 1.6); out[at + 5] = 0; out[at + 6] = 0; out[at + 7] = p.seed;
            out[at + 8] = 0; out[at + 9] = 0; out[at + 10] = waterY; out[at + 11] = 0;
            out[at + 12] = p.color.r; out[at + 13] = p.color.g; out[at + 14] = p.color.b; out[at + 15] = Math.min(1.15, p.shown) * 1.0;
            out.fill(0, at + 16, at + FLOATS);
            return;
        }
        const o = slot * STRIDE;
        const type = data[o + 9];
        const seconds = data[o + 6];
        const age = Math.max(0, seconds) / data[o + 7];
        let width = data[o + 8], height = 0, alpha = 1, heat = 1;
        if (type === TYPE.FLAME) {
            const grow = 0.45 + 0.55 * smooth(0, 0.28, age);
            height = data[o + 8] * grow * (1 - 0.12 * smooth(0.6, 1, age));
            width = data[o + 8] * data[o + 27] * (0.7 + 0.3 * grow) * 1.5;
            alpha = smooth(0, 0.14, age) * (1 - smooth(0.78, 1, age));
            heat = 1;
        } else if (type === TYPE.BALL) {
            width = data[o + 8] * (0.55 + 1.05 * (1 - (1 - age) * (1 - age) * (1 - age)));
            alpha = smooth(0, 0.05, age) * (1 - smooth(0.40, 1, age))
                * (1 - smooth(0.3, 0.6, age) * (1 - Math.min(1, data[o + 27])));
            heat = data[o + 26];
        } else if (type === TYPE.SMOKE) {
            width = data[o + 8] * (0.8 + 1.5 * age);
            alpha = seconds < 0 ? 0 : 0.72 * smooth(0, 0.22, age) * (1 - smooth(0.4, 1, age));
            heat = data[o + 26] * (1 - age);
        } else if (type === TYPE.FLASH) {
            width = data[o + 8] * (0.55 + 0.45 * smooth(0, 0.5, age));
            alpha = 1 - smooth(0.35, 1, age);
        } else {
            alpha = 1 - smooth(0.55, 1, age);
        }
        out[at] = data[o]; out[at + 1] = data[o + 1]; out[at + 2] = data[o + 2]; out[at + 3] = type;
        out[at + 4] = width; out[at + 5] = height; out[at + 6] = age; out[at + 7] = data[o + 10];
        out[at + 8] = data[o + 11]; out[at + 9] = data[o + 12]; out[at + 10] = data[o + 13]; out[at + 11] = seconds;
        out[at + 12] = data[o + 14]; out[at + 13] = data[o + 15]; out[at + 14] = data[o + 16]; out[at + 15] = alpha;
        out[at + 16] = data[o + 17]; out[at + 17] = data[o + 18]; out[at + 18] = data[o + 19]; out[at + 19] = heat;
        out[at + 20] = data[o + 20]; out[at + 21] = data[o + 21]; out[at + 22] = data[o + 22]; out[at + 23] = data[o + 23];
    }

    function update(dt, view) {
        if (disposed) return;
        const step = dt > 0 ? Math.min(dt, 0.05) : 0;
        if (view && typeof view.waterY === 'number') waterY = view.waterY;
        clock = (clock + step) % 600;
        uniforms.uTime.value = clock;

        let kept = 0;
        for (let i = 0; i < listed; i++) {
            const slot = order[i];
            if (slot >= max) {
                const p = pools[slot - max];
                p.heat *= Math.exp(-2.4 * step);
                p.shown += (p.heat - p.shown) * (1 - Math.exp(-14 * step));
                if (p.heat < 0.02 && p.shown < 0.02) { p.heat = 0; p.listed = false; continue; }
                order[kept++] = slot;
                continue;
            }
            const o = slot * STRIDE;
            data[o + 6] += step;
            if (data[o + 6] >= data[o + 7]) {
                free[freeCount++] = slot;
                count--;
                continue;
            }
            if (data[o + 6] > 0) {
                const k = Math.exp(-data[o + 24] * step);
                data[o + 3] *= k;
                data[o + 4] = data[o + 4] * k + data[o + 25] * step;
                data[o + 5] *= k;
                data[o] += data[o + 3] * step;
                data[o + 1] += data[o + 4] * step;
                data[o + 2] += data[o + 5] * step;
            }
            order[kept++] = slot;
        }
        listed = kept;
        for (let i = 0; i < POOLS; i++) {
            const p = pools[i];
            if (!p.listed && p.heat > 0) {
                p.listed = true;
                order[listed++] = max + i;
            }
        }

        // far to near along the view direction; light on the water lies under everything
        const camera = view && view.camera;
        const m = camera ? camera.matrixWorld.elements : null;
        const fx = m ? -m[8] : 0, fy = m ? -m[9] : 0, fz = m ? -m[10] : -1;
        for (let i = 0; i < listed; i++) {
            const slot = order[i];
            if (slot >= max) { depth[slot] = 1e6; continue; }
            const o = slot * STRIDE;
            depth[slot] = data[o] * fx + data[o + 1] * fy + data[o + 2] * fz;
        }
        for (let i = 1; i < listed; i++) {
            const slot = order[i];
            const d = depth[slot];
            let j = i - 1;
            while (j >= 0 && depth[order[j]] < d) {
                order[j + 1] = order[j];
                j--;
            }
            order[j + 1] = slot;
        }
        for (let i = 0; i < listed; i++) write(i, order[i]);
        geometry.instanceCount = listed;
        object.visible = listed > 0;
        if (listed) buffer.needsUpdate = true;
    }

    function clear() {
        if (disposed) return;
        reset();
        geometry.instanceCount = 0;
        object.visible = false;
    }

    function dispose() {
        if (disposed) return;
        disposed = true;
        if (object.parent) object.parent.remove(object);
        geometry.dispose();
        material.dispose();
        noise.dispose();
    }

    return { object, flame, explosion, smoke, update, clear, dispose, get count() { return count; } };
}
