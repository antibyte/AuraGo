// Ocean aquarium: the one wave field and everything that is computed directly from it:
// the slope map, the caustic net and the view into open water with the surface seen from below.
import * as THREE from 'three';
import { WATER_GLSL, CAUSTIC_TILE } from './water-common.js';

const TAU = Math.PI * 2;

function mulberry(seed) {
    let a = seed >>> 0;
    return function () {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Capillary-gravity dispersion, slowed down: a big tank seen from below moves calmly. */
function omega(k) {
    return 0.19 * Math.sqrt(9.81 * k * Math.tanh(k * 8) + 7.4e-5 * k * k * k);
}

// Wave numbers in cycles per caustic tile. Integer pairs keep the field periodic over the tile.
// [n, m, weight]; weight is the share of surface curvature this component carries.
const BANDS = [
    [4, 1, 0.55], [-1, 4, 0.55], [3, -4, 0.6], [5, 3, 0.8],
    [-5, 4, 0.9], [1, 7, 0.9], [7, -3, 1.0], [-4, -6, 1.0],
    [8, 1, 1.0], [3, 8, 1.0], [-8, 5, 0.95], [5, -8, 0.95],
    [9, 5, 0.85], [-3, 11, 0.85], [11, -4, 0.8], [-9, -7, 0.75],
    [12, 3, 0.55], [4, -13, 0.5], [-13, 5, 0.48], [9, 12, 0.45],
    [-12, -12, 0.34], [17, 4, 0.3], [-7, 17, 0.28], [15, -15, 0.24],
    [21, -8, 0.16], [-11, -23, 0.14]
];

/** The wave field: { kx, kz (rad/m), a (m), w (rad/s), p (rad) }. The same numbers go into the GLSL. */
export function buildWaves() {
    const rand = mulberry(0x5ea11);
    const unit = TAU / CAUSTIC_TILE;
    return BANDS.map(function (b) {
        const kx = b[0] * unit, kz = b[1] * unit;
        const k = Math.hypot(kx, kz);
        // equal curvature (a k^2) per unit weight: every scale focuses light, none dominates
        const a = 0.155 * b[2] * (0.75 + rand() * 0.5) / (k * k);
        return { kx, kz, a, w: omega(k) * (0.92 + rand() * 0.16), p: rand() * TAU };
    });
}

// Long swell of the surface only; deliberately not periodic in the tile.
function buildSwell() {
    const rand = mulberry(0x51e11);
    return [[9.7, .35], [7.1, 1.9], [5.3, -0.8], [3.9, 2.9], [3.1, 0.9], [2.3, -2.2]].map(function (s) {
        const k = TAU / s[0];
        const dir = s[1];
        return { kx: k * Math.cos(dir), kz: k * Math.sin(dir), a: 0.045 / (k * k) * 1.4, w: omega(k), p: rand() * TAU };
    });
}

const f = (x) => Number(x).toFixed(6);

function glslWaves(name, waves) {
    return `const int ${name}_N = ${waves.length};
const vec4 ${name}_K[${waves.length}] = vec4[](${waves.map(w => `vec4(${f(w.kx)},${f(w.kz)},${f(w.a)},${f(w.w)})`).join(',')});
const float ${name}_P[${waves.length}] = float[](${waves.map(w => f(w.p)).join(',')});
vec2 ${name}_slope(vec2 x, float t) {
    vec2 s = vec2(0.0);
    for (int i = 0; i < ${name}_N; i++) {
        vec4 k = ${name}_K[i];
        s += k.xy * (k.z * cos(dot(k.xy, x) - k.w * t + ${name}_P[i]));
    }
    return s;
}
`;
}

export const FULLSCREEN_VERTEX = /* glsl */`
out vec2 vUv;
void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export function fullscreenTriangle() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    return g;
}

function passMaterial(fragment, uniforms, extra) {
    return new THREE.ShaderMaterial(Object.assign({
        glslVersion: THREE.GLSL3,
        uniforms,
        vertexShader: FULLSCREEN_VERTEX,
        fragmentShader: fragment,
        depthTest: false,
        depthWrite: false
    }, extra));
}

export { passMaterial };

function target(size, options) {
    const rt = new THREE.WebGLRenderTarget(size, size, Object.assign({
        type: THREE.HalfFloatType,
        format: THREE.RGBAFormat,
        depthBuffer: false,
        wrapS: THREE.RepeatWrapping,
        wrapT: THREE.RepeatWrapping,
        magFilter: THREE.LinearFilter,
        minFilter: THREE.LinearMipmapLinearFilter,
        generateMipmaps: true
    }, options));
    return rt;
}

/** Slope map and caustic net of the wave field. */
export function createWaveMaps(renderer, water, tier) {
    const waves = buildWaves();
    const aniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    const slopeRT = target(512, { anisotropy: aniso });
    const rawRT = target(512, { generateMipmaps: false, minFilter: THREE.LinearFilter, samples: 4 });
    const causticRT = target(512, { anisotropy: aniso });
    const triangle = fullscreenTriangle();
    const camera = new THREE.Camera();
    const shared = { uTime: water.uTime, uEnergy: water.uEnergy };

    // RG = surface slope, BA = slope squared (mip levels then give the variance below the pixel footprint)
    const slopeMaterial = passMaterial(/* glsl */`
uniform float uTime, uEnergy;
in vec2 vUv;
out vec4 outColor;
${glslWaves('W', waves)}
void main() {
    vec2 s = W_slope(vUv * ${f(CAUSTIC_TILE)}, uTime) * (1.0 + 0.3 * uEnergy);
    outColor = vec4(s, s * s);
}`, shared);

    // A sheet of parallel sun rays is refracted at the surface and caught on a plane below. Each triangle of
    // the sheet carries its own energy: brightness = area before / area after. The sheet overlaps the tile by
    // a margin, which is the same as drawing wrap-around copies because the wave field is periodic.
    const grid = 256, margin = 28;
    const cells = grid + margin * 2;
    const positions = new Float32Array((cells + 1) * (cells + 1) * 3);
    for (let y = 0, i = 0; y <= cells; y++) {
        for (let x = 0; x <= cells; x++, i += 3) {
            positions[i] = (x - margin) / grid;
            positions[i + 1] = (y - margin) / grid;
        }
    }
    const index = new Uint32Array(cells * cells * 6);
    for (let y = 0, i = 0; y < cells; y++) {
        for (let x = 0; x < cells; x++) {
            const a = y * (cells + 1) + x, b = a + 1, c = a + cells + 1, d = c + 1;
            index.set((x + y) & 1 ? [a, b, c, b, d, c] : [a, b, d, a, d, c], i);
            i += 6;
        }
    }
    const sheet = new THREE.BufferGeometry();
    sheet.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    sheet.setIndex(new THREE.BufferAttribute(index, 1));
    const causticMaterial = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        uniforms: Object.assign({ uFocus: { value: 5.9 } }, shared),
        side: THREE.DoubleSide,
        depthTest: false,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        vertexShader: /* glsl */`
uniform float uTime, uEnergy, uFocus;
out vec2 vOld;
out vec2 vNew;
${glslWaves('W', waves)}
void main() {
    vec2 x = position.xy * ${f(CAUSTIC_TILE)};
    vec2 s = W_slope(x, uTime) * (1.0 + 0.18 * uEnergy);
    vec3 n = normalize(vec3(-s.x, 1.0, -s.y));
    vec3 r = refract(vec3(0.0, -1.0, 0.0), n, 0.750188);
    vec2 landed = position.xy + r.xz / -r.y * uFocus / ${f(CAUSTIC_TILE)};
    vOld = position.xy;
    vNew = landed;
    gl_Position = vec4(landed * 2.0 - 1.0, 0.0, 1.0);
}`,
        fragmentShader: /* glsl */`
in vec2 vOld;
in vec2 vNew;
out vec4 outColor;
void main() {
    vec2 ax = dFdx(vOld), ay = dFdy(vOld), bx = dFdx(vNew), by = dFdy(vNew);
    float before = abs(ax.x * ay.y - ax.y * ay.x);
    float after = abs(bx.x * by.y - bx.y * by.x);
    float v = min(before / max(after, before / 22.0), 22.0);
    outColor = vec4(v, v, v, 1.0);
}`
    });

    // Red and blue come from slightly shifted lookups: the faint colour fringe of real caustics.
    const fringeMaterial = passMaterial(/* glsl */`
uniform sampler2D uMap;
in vec2 vUv;
out vec4 outColor;
float tap(vec2 q) {
    const float t = 0.75 / 512.0;
    float c = texture(uMap, q).r * 2.0;
    c += texture(uMap, q + vec2(t, t * 0.4)).r + texture(uMap, q - vec2(t, t * 0.4)).r;
    c += texture(uMap, q + vec2(-t * 0.4, t)).r + texture(uMap, q - vec2(-t * 0.4, t)).r;
    return c / 6.0;
}
void main() {
    vec2 off = vec2(1.7, 1.1) / 512.0;
    outColor = vec4(tap(vUv + off), tap(vUv), tap(vUv - off), 1.0);
}`, { uMap: { value: rawRT.texture } });

    const sheetMesh = new THREE.Mesh(sheet, causticMaterial);
    const quad = new THREE.Mesh(triangle, slopeMaterial);
    sheetMesh.frustumCulled = false;
    quad.frustumCulled = false;
    let frameIndex = 0;
    let level = tier;
    water.uCaustics.value = causticRT.texture;

    function draw(mesh, rt) {
        renderer.setRenderTarget(rt);
        renderer.render(mesh, camera);
    }

    return {
        slope: slopeRT.texture,
        waves,
        setTier(next) { level = next; },
        /** Both maps; on tier low the two take turns. */
        update(force) {
            const odd = (frameIndex++ & 1) === 1;
            const all = force || level !== 'low';
            if (all || !odd) {
                quad.material = slopeMaterial;
                draw(quad, slopeRT);
            }
            if (all || odd) {
                renderer.setClearColor(0x000000, 1);
                renderer.setRenderTarget(rawRT);
                renderer.clear();
                draw(sheetMesh, rawRT);
                quad.material = fringeMaterial;
                draw(quad, causticRT);
            }
        },
        /** Debug: the green channel as a picture, three tiles wide, 1.0 shown as mid grey. */
        picture(focus) {
            if (focus) causticMaterial.uniforms.uFocus.value = focus;
            this.update(true);
            const size = 512;
            const data = new Uint16Array(size * size * 4);
            renderer.readRenderTargetPixels(causticRT, 0, 0, size, size, data);
            const c = document.createElement('canvas');
            c.width = c.height = size;
            const ctx = c.getContext('2d');
            const image = ctx.createImageData(size, size);
            for (let i = 0; i < size * size; i++) {
                for (let k = 0; k < 3; k++) image.data[i * 4 + k] = Math.min(255, Math.sqrt(THREE.DataUtils.fromHalfFloat(data[i * 4 + k]) / 4) * 255);
                image.data[i * 4 + 3] = 255;
            }
            ctx.putImageData(image, 0, 0);
            return c.toDataURL('image/png');
        },
        /** Debug: statistics of the green channel of the live caustic map (mean should be 1). */
        statistics() {
            const size = 512;
            const data = new Uint16Array(size * size * 4);
            renderer.readRenderTargetPixels(causticRT, 0, 0, size, size, data);
            const values = new Float32Array(size * size);
            let sum = 0;
            for (let i = 0; i < values.length; i++) {
                values[i] = THREE.DataUtils.fromHalfFloat(data[i * 4 + 1]);
                sum += values[i];
            }
            values.sort();
            const q = (p) => values[Math.min(values.length - 1, Math.floor(p * values.length))];
            return { mean: sum / values.length, p10: q(0.1), p50: q(0.5), p90: q(0.9), p99: q(0.99), p999: q(0.999), max: values[values.length - 1] };
        },
        dispose() {
            slopeRT.dispose();
            rawRT.dispose();
            causticRT.dispose();
            sheet.dispose();
            triangle.dispose();
            slopeMaterial.dispose();
            causticMaterial.dispose();
            fringeMaterial.dispose();
        }
    };
}

/**
 * The far view: endless water with soft density variation and the surface from below (Snell window, total
 * reflection, sun glitter). Drawn first, behind everything, without depth write.
 */
export function createBackdrop(water, maps, view) {
    const swell = buildSwell();
    const uniforms = Object.assign({
        uSlope: { value: maps.slope },
        uCamRight: view.uniforms.uCamRight,
        uCamUp: view.uniforms.uCamUp,
        uCamForward: view.uniforms.uCamForward,
        uCamPos: view.uniforms.uCamPos,
        uTan: view.uniforms.uTan,
        uAspect: view.uniforms.uAspect
    }, water);
    const material = passMaterial(/* glsl */`
uniform sampler2D uSlope;
uniform vec3 uCamRight, uCamUp, uCamForward, uCamPos;
uniform float uTan, uAspect;
in vec2 vUv;
out vec4 outColor;
${WATER_GLSL}
${glslWaves('S', swell)}

float hash13(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y) * p.z);
}
float noise(vec3 p) {
    vec3 i = floor(p), q = fract(p);
    q = q * q * (3.0 - 2.0 * q);
    return mix(mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), q.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), q.x), q.y),
        mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), q.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), q.x), q.y), q.z);
}

// one scale of the wave map: rotated, scaled lookup; returns slope (rotated back) and adds its variance
vec2 layer(vec2 x, vec2 dx, vec2 dy, float angle, float scale, float gain, vec2 drift, inout float variance) {
    float c = cos(angle), s = sin(angle);
    // crests lie across the view: slopes change slower sideways, which draws the facets out
    mat2 r = mat2(c, s, -s, c);
    vec2 stretch = vec2(0.62, 1.0);
    x *= stretch;
    dx *= stretch;
    dy *= stretch;
    vec2 q = r * x * (scale / uCausticTile) + drift * uTime;
    vec4 m = textureGrad(uSlope, q, r * dx * (scale / uCausticTile), r * dy * (scale / uCausticTile));
    vec2 v = max(m.ba - m.rg * m.rg, 0.0);
    variance += (v.x + v.y) * 0.5 * gain * gain;
    return transpose(r) * m.rg * gain;
}

vec3 openWater(vec3 dir) {
    // large, slowly drifting differences of the water density
    float n = noise(dir * vec3(3.1, 6.0, 3.1) + vec3(uTime * 0.011, -uTime * 0.007, 0.0))
        + 0.5 * noise(dir * vec3(7.0, 13.0, 7.0) - vec3(uTime * 0.019, 0.0, uTime * 0.008));
    return openBody(dir) * (1.0 + (n - 0.75) * 0.11);
}

void main() {
    vec2 ndc = vUv * 2.0 - 1.0;
    vec3 dir = normalize(uCamForward + uCamRight * (ndc.x * uAspect * uTan) + uCamUp * (ndc.y * uTan));
    vec3 color = openWater(dir);

    float rise = max(dir.y, 0.045);
    float t = (uSurfaceY - uCamPos.y) / rise;
    vec2 x = uCamPos.xz + dir.xz * t;
    vec2 dx = dFdx(x), dy = dFdy(x);
    float amount = smoothstep(0.125, 0.25, dir.y);
    if (amount > 0.0) {
        float variance = 0.0;
        // long waves stay weak, so that the light breaks into many small facets instead of large patches
        vec2 slope = S_slope(x, uTime) * 0.55;
        slope += layer(x, dx, dy, 0.0, 0.75, 1.28, vec2(0.0), variance);
        slope += layer(x, dx, dy, 0.21, 0.32, 0.40, vec2(0.006, 0.004), variance);
        vec2 fine = layer(x, dx, dy, -0.17, 1.97, 1.30, vec2(-0.019, 0.011), variance);
        fine += layer(x, dx, dy, 0.34, 4.57, 0.76, vec2(0.031, -0.027), variance);
        slope += fine;
        vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
        float cosI = clamp(dot(dir, N), 0.0, 1.0);
        // probability that light from above gets through here (critical angle 48.6 degrees), filtered
        float sigma = sqrt(variance) * 0.75 + 0.006 + fwidth(cosI) * 0.35;
        float through = smoothstep(-1.3, 1.6, (cosI - 0.648) / sigma);
        float az = atan(dir.x, -dir.z) - 0.035;
        float near = exp(-az * az / 0.20);
        float wide = exp(-az * az / 0.90);

        // total internal reflection: a mirror of the deep water below, darker and lighter with the slope
        vec3 mirrorDir = reflect(dir, -N);
        vec3 mirror = waterBody(vec3(mirrorDir.x, abs(mirrorDir.y) * 0.9, mirrorDir.z));
        mirror *= mix(0.80, 1.18, clamp(0.5 + (cosI - 0.5) * 3.2, 0.0, 1.0));
        mirror += vec3(0.004, 0.05, 0.085) * near * smoothstep(0.34, 0.62, cosI);

        // the sky through the window
        vec3 air = refract(dir, -N, 1.333);
        if (dot(air, air) < 0.5) air = normalize(vec3(dir.x, 0.02, dir.z));
        vec3 sky = mix(vec3(0.62, 1.10, 1.32), vec3(0.20, 0.58, 1.02), clamp(air.y * 1.7, 0.0, 1.0));
        sky *= 0.62 + 1.45 * near + 0.65 * wide;
        vec3 glintDir = normalize(vec3(0.05, 0.50, -0.86));
        float g = max(dot(air, glintDir), 0.0);
        sky += vec3(1.0, 1.08, 1.05) * (pow(g, 40.0) * 3.6 + pow(g, 6.0) * 0.55) * (0.25 + near);

        vec3 surface = mix(mirror, sky, through);
        // bright rims where a facet turns through the critical angle
        float rim = exp(-pow((cosI - 0.655) / (sigma * 1.4 + 0.012), 2.0));
        surface += vec3(0.20, 0.62, 0.80) * rim * (0.30 + 1.9 * near + 0.6 * wide);
        surface *= exp(-uAbsorb * (t * 0.22));
        float clarity = exp(-max(t - 11.0, 0.0) * 0.12);
        // sparkle: the small waves tip single facets far enough to flash; most of them high up near the sun
        float crest = fine.y * 0.66 + slope.y * 0.62 + fine.x * fine.y * 0.9;
        float high = smoothstep(0.19, 0.53, dir.y);
        float edge = mix(0.262, 0.074, high * sqrt(high) * (0.55 + 0.45 * near));
        float soft = 0.014 + sqrt(variance) * 0.28 + fwidth(crest) * 0.5;
        // a hot core inside a wider, dimmer sheen: the light thins out along the crest instead of ending
        float spark = pow(smoothstep(edge - soft, edge + soft * 5.0, crest), 1.35) * 2.2
            + 0.13 * smoothstep(edge * 0.30 - soft, edge + soft, crest);
        surface += vec3(1.15, 1.75, 1.95) * (0.45 + 1.1 * smoothstep(-0.06, 0.16, fine.x + slope.x * 0.5)) * spark * (0.22 + 1.0 * near + 0.60 * wide);
        color = mix(color, surface, amount * clarity);
        // glare of the sun spot itself
        float spot = exp(-(az * az) / 0.045) * smoothstep(0.30, 0.56, dir.y);
        color += vec3(0.11, 0.30, 0.40) * spot;
    }
    outColor = vec4(color, 1.0);
}`, uniforms);
    const geometry = fullscreenTriangle();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = -100;
    return {
        mesh,
        dispose() {
            geometry.dispose();
            material.dispose();
        }
    };
}
