// Night sky of the ThreeDee stage: dome with haze and nebula, stars, the ringed gas giant and aurora curtains.
// Everything is drawn as directions around the camera at the far plane, so the water mirror sees it correctly.

import * as THREE from 'three';

const SKY_GLSL = /* glsl */`
vec4 skyPosition(vec3 dir) {
    vec4 p = projectionMatrix * viewMatrix * vec4(cameraPosition + dir * 100.0, 1.0);
    p.z = p.w * 0.999999;     // behind everything, also past the oblique clip plane of the mirror
    return p;
}
`;

// white text stands in the middle column of the picture: bright things of the sky hold back there
const CALM_GLSL = /* glsl */`
// Inside the column the brightness is held under a ceiling; dim structures stay as they are.
vec3 calm(vec3 light, float x, float ceiling) {
    float inside = 1.0 - smoothstep(0.43, 0.49, abs(x));
    float lum = dot(light, vec3(0.2126, 0.7152, 0.0722));
    return light * mix(1.0, 1.0 / (1.0 + lum / ceiling), inside);
}
`;

const DOME_VERTEX = /* glsl */`
${SKY_GLSL}
varying vec3 vDir;
void main() {
    vDir = position;
    gl_Position = skyPosition(position);
}
`;

const DOME_FRAGMENT = /* glsl */`
uniform sampler2D uNoise;
varying vec3 vDir;

void main() {
    vec3 d = normalize(vDir);
    float h = max(d.y, 0.0);
    vec2 sky = vec2(atan(d.x, -d.z), asin(clamp(d.y, -1.0, 1.0)));

    vec3 zenith = vec3(0.0013, 0.0032, 0.0125);
    vec3 middle = vec3(0.0021, 0.0105, 0.0380);
    vec3 haze = vec3(0.0058, 0.0290, 0.0640);
    vec3 color = mix(middle, zenith, smoothstep(0.08, 0.55, h));
    color = mix(color, haze, exp(-h * 17.0));
    // a breath of teal to the left and violet to the right above the horizon
    float low = exp(-h * 9.0);
    color += low * (vec3(0.000, 0.010, 0.010) * smoothstep(0.1, -0.7, sky.x) + vec3(0.007, 0.001, 0.015) * smoothstep(0.0, 0.7, sky.x));

    // nebula: two domain-warped layers, and a dusty band that runs up to the right
    vec2 warp = texture2D(uNoise, sky * vec2(0.29, 0.53) + 0.11).rg - 0.5;
    float wide = texture2D(uNoise, sky * vec2(0.47, 0.81) + warp * 0.34).r;
    float fine = texture2D(uNoise, sky * vec2(2.3, 3.1) + warp * 0.55).g;
    float lift = smoothstep(0.015, 0.14, h);
    float cloud = smoothstep(0.46, 0.82, wide) * (0.35 + 1.3 * fine * fine);
    color += lift * cloud * mix(vec3(0.0016, 0.0105, 0.0190), vec3(0.0130, 0.0040, 0.0260), smoothstep(0.38, 0.66, warp.x + 0.5));

    float soft = texture2D(uNoise, sky * vec2(0.83, 1.55) - warp * 0.6 + 0.37).r;
    color += lift * smoothstep(0.40, 0.95, soft) * (0.5 + fine) * vec3(0.0010, 0.0066, 0.0240);

    float across = (sky.y - 0.075 - (sky.x - 0.04) * 0.36) + warp.y * 0.09;
    float band = exp(-across * across * 520.0) * smoothstep(-0.16, 0.06, sky.x) * smoothstep(0.62, 0.28, sky.x);
    float grain = texture2D(uNoise, sky * vec2(6.1, 6.1) + warp).b;
    float lanes = smoothstep(0.30, 0.62, texture2D(uNoise, sky * vec2(3.7, 5.3) - warp * 0.8).g);
    color += lift * band * lanes * (0.25 + 1.9 * grain * grain) * vec3(0.0075, 0.0170, 0.0370);
    color += lift * band * band * smoothstep(0.55, 0.8, fine) * vec3(0.030, 0.008, 0.036);

    gl_FragColor = vec4(color, 1.0);
}
`;

const STAR_VERTEX = /* glsl */`
${SKY_GLSL}
uniform float uTime, uScale;
attribute vec3 color;
attribute vec3 shape;       // size in pixels of a 1080p picture, twinkle depth, twinkle phase
varying vec3 vColor;
varying float vHalo;
void main() {
    float wanted = shape.x * uScale;
    float size = max(wanted, 2.0);
    float twinkle = 1.0 + shape.y * sin(uTime * (1.1 + fract(shape.z * 7.3) * 1.7) + shape.z * 40.0);
    vColor = color * twinkle * min(1.0, wanted * wanted / 4.0 + 0.25);
    vHalo = step(4.5, shape.x);
    gl_PointSize = mix(size, 13.0 * uScale + 3.0, vHalo);
    gl_Position = skyPosition(position);
    // the few big stars stay small points behind the chat text
    vColor *= 1.0 - 0.6 * vHalo * (1.0 - smoothstep(0.43, 0.49, abs(gl_Position.x / gl_Position.w)));
}
`;

const STAR_FRAGMENT = /* glsl */`
varying vec3 vColor;
varying float vHalo;
void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float r = dot(p, p);
    float core = exp(-r * mix(3.2, 30.0, vHalo));
    float light = core + vHalo * (0.030 * exp(-r * 7.0) + 0.012 * exp(-r * 2.2));
    gl_FragColor = vec4(vColor * light * (1.0 - smoothstep(0.7, 1.0, r)), 0.0);
}
`;

const PLANET_VERTEX = /* glsl */`
${SKY_GLSL}
uniform vec3 uCentre, uRight, uUp;
uniform float uRadius;
varying vec3 vDir, vClip;
void main() {
    vDir = uCentre + (uRight * position.x * 2.18 + uUp * position.y * 1.25) * uRadius;
    gl_Position = skyPosition(vDir);
    vClip = gl_Position.xyw;
}
`;

const PLANET_FRAGMENT = /* glsl */`
uniform sampler2D uNoise, uBands, uRing;
uniform vec3 uCentre, uAxis, uEast, uSouth, uLight, uRingNormal;
uniform float uRadius, uTime, uLod;
varying vec3 vDir, vClip;
${CALM_GLSL}
const float INNER = 1.28;
const float OUTER = 2.12;

vec4 noiseAt(vec2 uv, float detail, float bias) { return textureLod(uNoise, uv, max(uLod + detail + bias, 0.0)); }

vec3 surfaceAt(vec3 n, vec3 d) {
    float mu = clamp(dot(n, -d), 0.0, 1.0);
    float ndl = dot(n, uLight);
    float blur = -0.5 * log2(max(mu, 0.06));
    float lat = asin(clamp(dot(n, uAxis), -1.0, 1.0));
    float lon = atan(dot(n, uEast), dot(n, uSouth)) + uTime * 0.0035;
    vec2 flow = vec2(lon * 0.318309886, lat * 1.1);
    vec2 w1 = noiseAt(flow * vec2(1.0, 1.7), 0.8, blur).rg - 0.5;
    vec2 w2 = noiseAt(flow * vec2(3.0, 5.0) + w1 * 0.45, 2.3, blur).rg - 0.5;
    float streak = noiseAt(flow * vec2(2.0, 11.0) + w2 * 0.35, 3.0, blur).g;
    float thread = noiseAt(flow * vec2(6.0, 23.0) + w2 * 0.7 + w1, 4.0, blur).b;
    vec2 w3 = noiseAt(flow * vec2(9.0, 17.0) + w2 * 0.9, 3.8, blur).rg - 0.5;
    float lace = noiseAt(flow * vec2(13.0, 41.0) + w3 * 0.8 + w2, 4.8, blur).b;
    float v = lat * 0.318309886 + 0.5 + w1.y * 0.055 + w2.y * 0.042 + (streak - 0.5) * 0.028 + (thread - 0.5) * 0.012
        + w3.x * 0.016 + (lace - 0.5) * 0.010;
    vec3 albedo = textureLod(uBands, vec2(v, 0.5), 0.0).rgb;
    albedo *= albedo;
    albedo *= 0.46 + 0.82 * streak + 0.50 * (thread - 0.5) + 0.34 * (lace - 0.5);
    float eddy = smoothstep(0.64, 0.82, noiseAt(flow * vec2(4.0, 7.0) + w2 * 1.6, 2.5, blur).r);
    albedo = mix(albedo, vec3(0.62, 0.50, 0.66), eddy * 0.34);

    float day = smoothstep(-0.34, 0.95, ndl);
    vec3 surface = albedo * (pow(day, 1.25) * 0.98 + 0.011);
    surface += albedo * vec3(0.004, 0.040, 0.055) * pow(1.0 - day, 3.0) * smoothstep(0.2, -0.6, ndl);  // aurora light on the night side
    surface += vec3(0.055, 0.014, 0.085) * exp(-pow((ndl - 0.02) * 4.5, 2.0));                        // violet terminator
    surface *= 0.30 + 0.70 * pow(mu, 0.55);
    float limb = pow(1.0 - mu, 2.6);
    float sunny = smoothstep(-0.25, 0.75, ndl);
    surface += vec3(0.20, 0.52, 0.95) * limb * sunny * 1.05 + vec3(0.9, 1.1, 1.35) * pow(1.0 - mu, 8.0) * sunny * sunny * 1.5;
    surface += vec3(0.003, 0.016, 0.034) * limb;

    // shadow of the ring on the surface
    float s = -dot(n, uRingNormal) / dot(uLight, uRingNormal);
    float u = (length(n + uLight * s) - INNER) / (OUTER - INNER);
    float shade = textureLod(uRing, vec2(u, 0.5), 2.0).a * step(0.0, s) * step(0.0, u) * step(u, 1.0);
    return surface * (1.0 - 0.72 * shade);
}

void main() {
    vec3 d = normalize(vDir);
    float r = uRadius;
    float b = dot(d, uCentre);
    float off = length(d - uCentre * b) / r;          // 1.0 at the edge of the disc
    float aa = max(fwidth(off), 1e-4);
    float cover = clamp((1.0 - off) / aa + 0.5, 0.0, 1.0);

    // where the view ray meets the ring plane
    float t = dot(uCentre, uRingNormal) / dot(d, uRingNormal);
    vec3 p = (d * t - uCentre) / r;
    float ru = (length(p) - INNER) / (OUTER - INNER);
    vec4 ring = texture2D(uRing, vec2(ru, 0.5));
    ring.a *= step(0.0, ru) * step(ru, 1.0) * step(0.0, t);

    // surface point (planet radius = 1)
    float tHit = b - sqrt(max(b * b - 1.0 + r * r, 0.0));
    vec3 surface = vec3(0.0);
    if (cover > 0.0) surface = surfaceAt(normalize(d * tHit - uCentre), d);

    float along = dot(p, uLight);
    float eclipse = (1.0 - smoothstep(0.93, 1.06, length(p - uLight * along))) * step(along, 0.0);
    vec3 ringColor = ring.rgb * ring.rgb * (0.86 - 0.80 * eclipse);
    ringColor *= 0.8 + 0.55 * smoothstep(-0.2, 1.0, dot(normalize(p), uLight));
    float front = off > 1.0 ? 1.0 : step(t, tHit);

    // atmosphere glow outside the disc
    vec3 edge = normalize(d - uCentre * b);
    float halo = exp(-max(off - 1.0, 0.0) * 24.0) * smoothstep(-0.35, 0.8, dot(edge, uLight)) * (1.0 - cover);

    // premultiplied: ring behind, planet, ring in front
    float behind = ring.a * (1.0 - front);
    vec3 color = vec3(0.10, 0.34, 0.75) * halo * 0.55 * (1.0 - behind) + ringColor * behind;
    color = surface * cover + color * (1.0 - cover);
    float alpha = cover + behind * (1.0 - cover);
    float near = ring.a * front;
    color = ringColor * near + color * (1.0 - near);
    alpha = near + alpha * (1.0 - near);

    // the lower part sinks into the haze above the horizon
    float air = 0.10 + 0.90 * smoothstep(0.004, 0.125, d.y);
    gl_FragColor = vec4(calm(color, vClip.x / vClip.z, 0.14), alpha) * air;
}
`;

const AURORA_VERTEX = /* glsl */`
${SKY_GLSL}
uniform vec2 uTan;
uniform mat3 uBasis;
attribute vec4 curtain;     // row in the curve texture, lean of the rays, seed, strength
attribute vec3 low;
attribute vec3 high;
varying vec2 vPic;
varying vec4 vCurtain;
varying vec3 vLow, vHigh;
void main() {
    vPic = position.xy;
    vCurtain = curtain;
    vLow = low;
    vHigh = high;
    gl_Position = skyPosition(uBasis * vec3(position.xy * uTan, -1.0));
}
`;

// Soft hanging veils: everything along a curtain comes from domain-warped noise, so no ray repeats another.
const AURORA_FRAGMENT = /* glsl */`
uniform sampler2D uNoise, uCurve;
uniform float uTime;
varying vec2 vPic;
varying vec4 vCurtain;
varying vec3 vLow, vHigh;
${CALM_GLSL}
void main() {
    float t = uTime, seed = vCurtain.z;
    float u = vPic.x - vCurtain.y * (vPic.y - 0.75);    // constant along a ray
    u += (texture2D(uNoise, vec2(u * 0.7 + seed * 3.0, vPic.y * 0.35 - t * 0.0021)).g - 0.5) * 0.055;
    vec4 curve = texture2D(uCurve, vec2(u / 3.0 + 0.5, vCurtain.x));
    vec2 warp = texture2D(uNoise, vec2(u * 0.55 + seed * 5.0 + t * 0.0011, 0.17 + seed + t * 0.0021)).rg - 0.5;
    float wave = texture2D(uNoise, vec2(u * 0.9 + seed * 2.0 - t * 0.0016, 0.61 + t * 0.0018)).r - 0.5;
    float e = vPic.y - curve.r - wave * 0.085;
    if (e < -0.06 || curve.a <= 0.0) discard;

    float s = u + warp.x * 0.24 + warp.y * 0.09;
    float fold = smoothstep(0.30, 0.74, texture2D(uNoise, vec2(s * 1.55 + seed * 3.0, 0.31 + seed + t * 0.0039)).r);
    float reach = smoothstep(0.30, 0.72, texture2D(uNoise, vec2(s * 1.9 + seed * 7.0, 0.83 - t * 0.0029)).g);
    float fine = smoothstep(0.28, 0.72, texture2D(uNoise, vec2(s * 1.25 + seed, 0.47 + t * 0.0031)).b);

    float tall = curve.g * (0.52 + 1.12 * reach);
    float up = max(e, 0.0) / tall;
    float body = smoothstep(-0.018, 0.055, e) * exp(-up * (0.85 + 0.40 * up));
    float bright = (0.22 + 1.02 * fold * fold + 0.12 * fold) * (0.86 + 0.26 * fine);
    float hem = exp(-pow((e - 0.038) / 0.040, 2.0)) * (0.10 + 0.55 * fold);
    float glow = exp(-pow((e - 0.08) / 0.17, 2.0)) * smoothstep(-0.06, 0.08, e);

    vec3 color = mix(vLow, vHigh, smoothstep(0.10, 1.25, up + 0.16 * (1.0 - fold)));
    vec3 light = color * body * bright + (vLow * 0.9 + vec3(0.010, 0.05, 0.06)) * hem * body + vLow * glow * 0.07;
    float power = vCurtain.w * curve.a * smoothstep(1.55, 0.85, vPic.y);
    gl_FragColor = vec4(calm(light * power, vPic.x, 0.035), 0.0);     // low: veils overlap and add up
}
`;

// curtains in picture units (x, y in -1..1, horizon at y 0.3): knots of the lower edge [x, y, ray height], x rising.
// A fold is a second, shorter sheet that lies over its veil.
const TEAL = [0.012, 0.66, 0.47], TEAL_TOP = [0.075, 0.050, 0.42];
const VIOLET = [0.34, 0.085, 0.74], VIOLET_TOP = [0.095, 0.022, 0.40];
const CURTAINS = [
    {   // left, over the night side of the planet
        low: TEAL, high: TEAL_TOP, strength: 0.80, seed: 0.13, lean: -0.09,
        path: [[-1.34, 1.14, 0.24], [-1.13, 1.02, 0.26], [-1.00, 0.86, 0.27], [-0.90, 0.74, 0.27], [-0.80, 0.69, 0.25], [-0.70, 0.71, 0.23], [-0.58, 0.81, 0.21]]
    },
    {
        low: TEAL, high: TEAL_TOP, strength: 0.50, seed: 0.57, lean: -0.05,
        path: [[-1.14, 0.90, 0.18], [-1.00, 0.95, 0.21], [-0.90, 0.88, 0.22], [-0.82, 0.80, 0.20], [-0.73, 0.77, 0.18], [-0.62, 0.82, 0.16]]
    },
    {   // long and thin through the middle, low
        low: [0.030, 0.30, 0.40], high: [0.10, 0.030, 0.34], strength: 0.50, seed: 0.91, lean: 0.07,
        path: [[-0.50, 0.55, 0.09], [-0.30, 0.53, 0.11], [-0.12, 0.57, 0.12], [0.05, 0.65, 0.11], [0.20, 0.64, 0.10], [0.36, 0.56, 0.09], [0.50, 0.54, 0.08]]
    },
    {   // violet, centre right
        low: VIOLET, high: VIOLET_TOP, strength: 0.88, seed: 0.71, lean: 0.09,
        path: [[0.24, 0.66, 0.20], [0.36, 0.71, 0.25], [0.45, 0.65, 0.27], [0.53, 0.66, 0.28], [0.62, 0.74, 0.27], [0.72, 0.83, 0.25], [0.87, 0.80, 0.22]]
    },
    {
        low: VIOLET, high: VIOLET_TOP, strength: 0.46, seed: 0.35, lean: 0.11,
        path: [[0.34, 0.82, 0.18], [0.46, 0.77, 0.22], [0.54, 0.83, 0.23], [0.63, 0.98, 0.22], [0.76, 1.08, 0.20]]
    },
    {   // small teal one, far right
        low: TEAL, high: TEAL_TOP, strength: 0.76, seed: 0.29, lean: 0.10,
        path: [[0.58, 0.55, 0.15], [0.70, 0.54, 0.19], [0.80, 0.62, 0.22], [0.90, 0.71, 0.22], [1.01, 0.70, 0.20], [1.14, 0.64, 0.18], [1.28, 0.70, 0.16]]
    }
];

export function seededRandom(seed) {
    let a = seed >>> 0;
    return function () {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function dataTexture(data, width, height, wrap) {
    const texture = new THREE.DataTexture(data, width, height);
    texture.wrapS = texture.wrapT = wrap;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    return texture;
}

// Tileable 256x256 noise: r, g soft fbm, b fine fbm, a one random value per Voronoi cell.
export function createNoiseTexture(random) {
    const SIZE = 256;
    const data = new Uint8Array(SIZE * SIZE * 4);
    const lattice = new Float32Array(SIZE * SIZE);
    const fbm = new Float32Array(SIZE * SIZE);

    function channel(offset, period, octaves) {
        for (let i = 0; i < lattice.length; i++) lattice[i] = random();
        fbm.fill(0);
        let amplitude = 1;
        for (let o = 0; o < octaves; o++) {
            const cells = period << o;
            for (let y = 0; y < SIZE; y++) {
                const gy = y * cells / SIZE;
                const y0 = gy | 0;
                let fy = gy - y0;
                fy = fy * fy * (3 - 2 * fy);
                const a = ((y0 + o * 37) % cells) * SIZE;
                const b = ((y0 + 1 + o * 37) % cells) * SIZE;
                for (let x = 0; x < SIZE; x++) {
                    const gx = x * cells / SIZE;
                    const x0 = gx | 0;
                    let fx = gx - x0;
                    fx = fx * fx * (3 - 2 * fx);
                    const x1 = (x0 + 1) % cells;
                    const top = lattice[a + x0] + (lattice[a + x1] - lattice[a + x0]) * fx;
                    const bottom = lattice[b + x0] + (lattice[b + x1] - lattice[b + x0]) * fx;
                    fbm[y * SIZE + x] += (top + (bottom - top) * fy) * amplitude;
                }
            }
            amplitude *= 0.55;
        }
        let min = Infinity, max = -Infinity;
        for (let i = 0; i < fbm.length; i++) {
            if (fbm[i] < min) min = fbm[i];
            if (fbm[i] > max) max = fbm[i];
        }
        for (let i = 0; i < fbm.length; i++) data[i * 4 + offset] = Math.round((fbm[i] - min) / (max - min) * 255);
    }

    channel(0, 4, 5);
    channel(1, 6, 5);
    channel(2, 24, 3);

    const CELLS = 12;
    const sites = [];
    for (let i = 0; i < CELLS * CELLS; i++) sites.push(random(), random(), random());
    for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
            const gx = x * CELLS / SIZE, gy = y * CELLS / SIZE;
            const cx = gx | 0, cy = gy | 0;
            let best = 9, value = 0;
            for (let j = -1; j <= 1; j++) {
                for (let i = -1; i <= 1; i++) {
                    const k = (((cy + j + CELLS) % CELLS) * CELLS + ((cx + i + CELLS) % CELLS)) * 3;
                    const dx = cx + i + sites[k] - gx, dy = cy + j + sites[k + 1] - gy;
                    const dist = dx * dx + dy * dy;
                    if (dist < best) { best = dist; value = sites[k + 2]; }
                }
            }
            data[(y * SIZE + x) * 4 + 3] = Math.round(value * 255);
        }
    }
    return dataTexture(data, SIZE, SIZE, THREE.RepeatWrapping);
}

// Colour of the gas giant from south to north pole; stored as square roots of linear values.
function bandTexture(random) {
    const WIDTH = 512;
    const palette = [
        [0.012, 0.018, 0.075], [0.060, 0.032, 0.165], [0.245, 0.085, 0.230], [0.020, 0.170, 0.245],
        [0.520, 0.300, 0.430], [0.075, 0.075, 0.270], [0.006, 0.085, 0.135], [0.370, 0.130, 0.270],
        [0.110, 0.340, 0.430], [0.560, 0.430, 0.610]
    ];
    const order = [0, 1, 5, 6, 3, 1, 2, 7, 5, 8, 3, 6, 1, 7, 4, 2, 5, 9, 4, 1, 3, 8, 6, 5, 2, 4, 7, 1, 5, 0];
    const data = new Uint8Array(WIDTH * 4 * 4);
    const stops = [];
    let at = 0;
    for (let i = 0; i < order.length; i++) {
        stops.push({ at, color: palette[order[i]], soft: 0.15 + random() * 0.85 });
        at += 0.4 + random() * 1.2;
    }
    let k = 0;
    for (let x = 0; x < WIDTH; x++) {
        const p = x / (WIDTH - 1) * at;
        while (k + 1 < stops.length && stops[k + 1].at <= p) k++;
        const a = stops[k], b = stops[Math.min(k + 1, stops.length - 1)];
        const span = Math.max(0.001, b.at - a.at);
        const f = THREE.MathUtils.smoothstep((p - a.at) / span, 1 - a.soft, 1);
        const stripe = 1 + (random() - 0.5) * 0.14;
        for (let c = 0; c < 3; c++) {
            data[x * 4 + c] = Math.round(Math.sqrt(Math.min(1, (a.color[c] + (b.color[c] - a.color[c]) * f) * stripe)) * 255);
        }
        data[x * 4 + 3] = 255;
    }
    for (let row = 1; row < 4; row++) data.copyWithin(row * WIDTH * 4, 0, WIDTH * 4);
    return dataTexture(data, WIDTH, 4, THREE.ClampToEdgeWrapping);
}

// Radial profile of the ring: colour as square root, density in alpha, with gaps and fine ringlets.
function ringTexture(random) {
    const WIDTH = 1024;
    const data = new Uint8Array(WIDTH * 4 * 4);
    const wave = [];
    for (let i = 0; i < 9; i++) wave.push(9 + random() * 190, random() * 6.283, 0.3 + random() * 0.7);
    const step = THREE.MathUtils.smoothstep;
    for (let x = 0; x < WIDTH; x++) {
        const u = x / (WIDTH - 1);
        let ripple = 0;
        for (let i = 0; i < wave.length; i += 3) ripple += Math.sin(u * wave[i] + wave[i + 1]) * wave[i + 2];
        ripple = THREE.MathUtils.clamp(0.5 + ripple * 0.22, 0, 1);
        // inner faint sheet, bright main ring, division, outer ring with a narrow gap, one thin outlier
        let density = 0.16 * step(u, 0.0, 0.10) * (1 - step(u, 0.22, 0.26))
            + 0.95 * step(u, 0.21, 0.27) * (1 - step(u, 0.57, 0.60))
            + 0.70 * step(u, 0.66, 0.68) * (1 - step(u, 0.88, 0.91))
            + 0.55 * step(u, 0.955, 0.965) * (1 - step(u, 0.975, 0.99));
        density *= 1 - 0.9 * step(u, 0.775, 0.785) * (1 - step(u, 0.80, 0.81));
        density *= 0.30 + 0.95 * ripple;
        const bright = 0.55 + 0.55 * ripple;
        const warm = step(u, 0.3, 0.5) * (1 - step(u, 0.55, 0.75));
        const color = [0.27 + 0.16 * warm, 0.40 + 0.02 * warm, 0.70];
        for (let c = 0; c < 3; c++) data[x * 4 + c] = Math.round(Math.sqrt(Math.min(1, color[c] * bright)) * 255);
        data[x * 4 + 3] = Math.round(Math.min(1, density) * 235);
    }
    for (let row = 1; row < 4; row++) data.copyWithin(row * WIDTH * 4, 0, WIDTH * 4);
    return dataTexture(data, WIDTH, 4, THREE.ClampToEdgeWrapping);
}

function starGeometry(random, count) {
    const position = new Float32Array(count * 3);
    const color = new Float32Array(count * 3);
    const shape = new Float32Array(count * 3);
    const tints = [[0.62, 0.74, 1.0], [0.82, 0.90, 1.0], [1.0, 0.98, 0.95], [1.0, 0.86, 0.66], [1.0, 0.70, 0.55], [0.66, 1.0, 0.96]];
    const bright = Math.round(count * 0.004);
    for (let i = 0; i < count; i++) {
        let az = (random() - 0.5) * 3.9;
        let el = Math.pow(random(), 1.35) * 0.82 + 0.004;
        if (i % 4 === 0) {   // dust of the band
            az = -0.1 + random() * 0.66;
            el = Math.max(0.01, 0.075 + (az - 0.04) * 0.36 + (random() + random() + random() - 1.5) * 0.04);
        }
        position[i * 3] = Math.sin(az) * Math.cos(el);
        position[i * 3 + 1] = Math.sin(el);
        position[i * 3 + 2] = -Math.cos(az) * Math.cos(el);

        const pick = random();
        const tint = tints[pick < 0.3 ? 0 : pick < 0.55 ? 1 : pick < 0.72 ? 2 : pick < 0.85 ? 3 : pick < 0.91 ? 4 : 5];
        const m = Math.pow(random(), 6);
        let size = 1.3 + m * 2.2;
        let power = 0.035 + 0.11 * Math.pow(random(), 3) + m * 0.75;
        if (i < bright) {
            size = 4.6 + random() * 2.4;
            power = 2.6 + random() * 3.0;
        }
        const clear = THREE.MathUtils.smoothstep(el, 0.0, 0.09);   // haze swallows the low stars
        for (let c = 0; c < 3; c++) color[i * 3 + c] = tint[c] * power * clear;
        shape[i * 3] = size;
        shape[i * 3 + 1] = random() < 0.07 ? 0.25 + random() * 0.35 : 0;
        shape[i * 3 + 2] = random();
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
    geometry.setAttribute('shape', new THREE.BufferAttribute(shape, 3));
    return geometry;
}

function spline(points, s, k) {
    const n = points.length - 1;
    const i = Math.min(n - 1, Math.floor(s * n));
    const f = s * n - i;
    const p0 = points[Math.max(0, i - 1)][k], p1 = points[i][k], p2 = points[i + 1][k], p3 = points[Math.min(n, i + 2)][k];
    return 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f * f * f);
}

// One row per curtain over x = -1.5..1.5: edge height, ray height and the fade at both ends.
function curveTexture() {
    const WIDTH = 256, FINE = 400;
    const data = new Uint16Array(WIDTH * CURTAINS.length * 4);
    const xs = new Float32Array(FINE + 1), ys = new Float32Array(FINE + 1), hs = new Float32Array(FINE + 1);
    CURTAINS.forEach(({ path }, row) => {
        for (let i = 0; i <= FINE; i++) {
            xs[i] = spline(path, i / FINE, 0);
            ys[i] = spline(path, i / FINE, 1);
            hs[i] = spline(path, i / FINE, 2);
        }
        const first = xs[0], last = xs[FINE];
        let k = 0;
        for (let i = 0; i < WIDTH; i++) {
            const x = (i + 0.5) / WIDTH * 3 - 1.5;
            const clamped = Math.min(last, Math.max(first, x));
            while (k < FINE - 1 && xs[k + 1] < clamped) k++;
            const f = (clamped - xs[k]) / Math.max(1e-5, xs[k + 1] - xs[k]);
            const fade = THREE.MathUtils.smoothstep(x, first, first + (last - first) * 0.30)
                * (1 - THREE.MathUtils.smoothstep(x, last - (last - first) * 0.34, last));
            const values = [ys[k] + (ys[k + 1] - ys[k]) * f, hs[k] + (hs[k + 1] - hs[k]) * f, 0, fade];
            for (let c = 0; c < 4; c++) data[(row * WIDTH + i) * 4 + c] = THREE.DataUtils.toHalfFloat(values[c]);
        }
    });
    const texture = new THREE.DataTexture(data, WIDTH, CURTAINS.length, THREE.RGBAFormat, THREE.HalfFloatType);
    texture.magFilter = texture.minFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return texture;
}

// one strip per curtain that follows its lower edge, so that the empty sky below costs nothing
function auroraGeometry() {
    const COLUMNS = 28;
    const position = [], curtain = [], low = [], high = [], index = [];
    CURTAINS.forEach((c, row) => {
        const xs = c.path.map(p => p[0]);
        const x0 = xs[0] - 0.05, x1 = xs[xs.length - 1] + 0.05;
        const lean = y => c.lean * (y - 0.75);
        // lowest edge near a column, also when the rays lean and wander
        const lowest = x => {
            let y = Infinity;
            for (let i = 0; i <= 120; i++) {
                const px = spline(c.path, i / 120, 0);
                if (Math.abs(px - x) < 0.24) y = Math.min(y, spline(c.path, i / 120, 1));
            }
            return Number.isFinite(y) ? y : c.path[x < 0.5 * (x0 + x1) ? 0 : c.path.length - 1][1];
        };
        for (let i = 0; i <= COLUMNS; i++) {
            const u = x0 + (x1 - x0) * i / COLUMNS;
            const bottom = Math.max(0.30, lowest(u) - 0.14);
            for (const y of [bottom, 1.5]) {
                position.push(u + lean(y), y, 0);
                curtain.push((row + 0.5) / CURTAINS.length, c.lean, c.seed, c.strength);
                low.push(...c.low);
                high.push(...c.high);
            }
            if (i > 0) {
                const v = position.length / 3 - 4;
                index.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
            }
        }
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('curtain', new THREE.Float32BufferAttribute(curtain, 4));
    geometry.setAttribute('low', new THREE.Float32BufferAttribute(low, 3));
    geometry.setAttribute('high', new THREE.Float32BufferAttribute(high, 3));
    geometry.setIndex(index);
    return geometry;
}

export function createSky(tier, random = seededRandom(0x51a7)) {
    const object = new THREE.Group();
    object.name = 'threedee-sky';

    const noise = createNoiseTexture(random);
    const bands = bandTexture(random);
    const ringMap = ringTexture(random);
    const time = { value: 0 };
    const uNoise = { value: noise };

    function material(vertexShader, fragmentShader, uniforms, extra) {
        return new THREE.ShaderMaterial(Object.assign({
            vertexShader, fragmentShader, uniforms, depthWrite: false, side: THREE.DoubleSide
        }, extra));
    }
    const additive = {
        transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor
    };

    const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), material(DOME_VERTEX, DOME_FRAGMENT, { uNoise }));
    dome.renderOrder = 900;     // after the solid things: only the free pixels are shaded

    const starScale = { value: 1 };
    const viewport = new THREE.Vector4();
    const stars = new THREE.Points(starGeometry(random, tier >= 2 ? 3600 : 7000),
        material(STAR_VERTEX, STAR_FRAGMENT, { uTime: time, uScale: starScale }, additive));
    stars.renderOrder = -30;
    stars.onBeforeRender = function (renderer) {
        renderer.getCurrentViewport(viewport);
        starScale.value = viewport.w / 1080;
        stars.material.uniformsNeedUpdate = true;
    };

    const planetUniforms = {
        uNoise, uTime: time, uBands: { value: bands }, uRing: { value: ringMap },
        uCentre: { value: new THREE.Vector3(0, 0, -1) }, uRight: { value: new THREE.Vector3(1, 0, 0) },
        uUp: { value: new THREE.Vector3(0, 1, 0) }, uRadius: { value: 0.1 },
        uAxis: { value: new THREE.Vector3(0, 1, 0) }, uEast: { value: new THREE.Vector3(1, 0, 0) },
        uSouth: { value: new THREE.Vector3(0, 0, 1) }, uLod: { value: 0 }, uLight: { value: new THREE.Vector3(1, 0, 0) },
        uRingNormal: { value: new THREE.Vector3(0, 1, 0) }
    };
    const planet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2, 6, 4), material(PLANET_VERTEX, PLANET_FRAGMENT, planetUniforms, {
        transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor
    }));
    planet.renderOrder = -20;
    // mip level of one noise repetition across the planet's radius on the current target
    let radiusShare = 0.1;
    planet.onBeforeRender = function (renderer) {
        renderer.getCurrentViewport(viewport);
        planetUniforms.uLod.value = Math.log2(256 * 0.318 / Math.max(1, radiusShare * viewport.w));
        planet.material.uniformsNeedUpdate = true;
    };

    const curve = curveTexture();
    const auroraUniforms = { uNoise, uCurve: { value: curve }, uTime: time, uTan: { value: new THREE.Vector2(0.72, 0.4) }, uBasis: { value: new THREE.Matrix3() } };
    const aurora = new THREE.Mesh(auroraGeometry(), material(AURORA_VERTEX, AURORA_FRAGMENT, auroraUniforms, additive));
    aurora.renderOrder = -10;

    const meshes = [dome, stars, planet, aurora];
    for (const mesh of meshes) {
        mesh.frustumCulled = false;
        object.add(mesh);
    }

    const basis = auroraUniforms.uBasis.value;
    let aspect = 0;
    let disposed = false;

    function layout(mood) {
        aspect = mood.aspect;
        basis.setFromMatrix4(mood.camera.matrixWorld);
        auroraUniforms.uTan.value.set(mood.tanH, mood.tanV);

        const u = planetUniforms;
        const radius = 0.345 * mood.tanV * THREE.MathUtils.clamp(mood.aspect / 1.6, 0.62, 1);
        const centre = u.uCentre.value.set(-0.668 * mood.tanH, 0.725 * mood.tanV, -1).applyMatrix3(basis).normalize();
        u.uRadius.value = radius / Math.sqrt(1 + radius * radius);
        radiusShare = radius / (2 * mood.tanV);
        const right = u.uRight.value.set(1, 0, 0).applyMatrix3(basis);
        right.addScaledVector(centre, -right.dot(centre)).normalize();
        u.uUp.value.crossVectors(right, centre).normalize();
        // light and ring are set in the frame of the planet (right, up, towards the camera), so that they look the
        // same wherever it stands: lit from the right and a little from behind, ring seen from above, right end up
        u.uLight.value.copy(u.uRight.value).multiplyScalar(0.90).addScaledVector(u.uUp.value, 0.30).addScaledVector(centre, 0.20).normalize();
        u.uRingNormal.value.copy(u.uRight.value).multiplyScalar(-0.225).addScaledVector(u.uUp.value, 0.950).addScaledVector(centre, -0.215).normalize();
        u.uAxis.value.copy(u.uRingNormal.value);
        u.uSouth.value.copy(centre).negate();
        u.uSouth.value.addScaledVector(u.uAxis.value, -u.uSouth.value.dot(u.uAxis.value)).normalize();
        u.uEast.value.crossVectors(u.uAxis.value, u.uSouth.value).normalize();
    }

    function update(t, mood) {
        if (disposed) return;
        time.value = t;
        if (mood && mood.camera && mood.aspect > 0 && mood.aspect !== aspect) layout(mood);
    }

    function dispose() {
        if (disposed) return;
        disposed = true;
        if (object.parent) object.parent.remove(object);
        for (const mesh of meshes) {
            mesh.geometry.dispose();
            mesh.material.dispose();
        }
        noise.dispose();
        bands.dispose();
        ringMap.dispose();
        curve.dispose();
    }

    return { object, update, dispose };
}
