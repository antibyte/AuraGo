// Crystal ranges on the horizon: faceted prisms with light inside, a snowy rock foot and drifting mist.
// Every vertex knows the picture position it hangs on (`anchor`), so three meshes cover all ranges at any width.

import * as THREE from 'three';
import { createNoiseTexture, seededRandom } from './sky.js';

const DISTANCE = 92;                    // from the camera
const CAMERA_Z = 2.5;
const REFERENCE = 0.718 * DISTANCE;     // half picture width of a 16:9 window out there

const PLACE_GLSL = /* glsl */`
uniform float uHalf, uScale, uWater;
attribute vec2 anchor;      // share of the half picture width, depth offset
vec3 place(vec3 p) {
    return vec3(anchor.x * uHalf + p.x * uScale, uWater + p.y * uScale, ${(CAMERA_Z - DISTANCE).toFixed(1)} + anchor.y + p.z * uScale);
}
`;

const CRYSTAL_VERTEX = /* glsl */`
${PLACE_GLSL}
attribute vec4 data;        // facet random, height 0..1, violet, prism random
attribute vec3 bary;
attribute float haze;       // how far back the crystal stands
attribute float grade;
varying vec3 vNormal, vWorld, vLocal, vBary;
varying vec4 vData;
varying float vHaze, vGrade, vCalm;
void main() {
    vec3 world = place(position);
    vNormal = normal;
    vWorld = world;
    vLocal = position;
    vBary = bary;
    vData = data;
    vHaze = haze;
    vGrade = grade;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
    // the inner tips reach into the column where the chat text stands
    vCalm = 1.0 - 0.34 * (1.0 - smoothstep(0.38, 0.50, abs(gl_Position.x / gl_Position.w)));
}
`;

const CRYSTAL_FRAGMENT = /* glsl */`
uniform sampler2D uNoise;
uniform float uTime, uWater;
varying vec3 vNormal, vWorld, vLocal, vBary;
varying vec4 vData;
varying float vHaze, vGrade, vCalm;

// A plane of the crystal's inside: three families of cuts give irregular polygons, each with one flat tone.
// x is the tone, y the fall of light across the plane.
vec2 plane(vec2 g, float key) {
    vec3 cut = vec3(dot(g, vec2(1.0, 0.31)) + key, dot(g, vec2(-0.45, 0.89)) * 0.83, dot(g, vec2(0.62, -0.78)) * 0.71 + key * 0.5);
    vec3 cell = floor(cut);
    return vec2(fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719)) + key) * 43758.5453), fract(cut.x));
}

void main() {
    vec3 n = normalize(vNormal);
    vec3 v = normalize(cameraPosition - vWorld);
    float facet = vData.x, violet = step(0.5, vData.z), seed = vData.w;
    float height = max(vWorld.y - uWater, 0.0);

    vec3 deep = mix(vec3(0.0008, 0.0110, 0.0290), vec3(0.0075, 0.0024, 0.0340), violet);
    vec3 mid = mix(vec3(0.004, 0.135, 0.215), vec3(0.082, 0.024, 0.295), violet);
    vec3 bright = mix(vec3(0.018, 0.72, 0.70), vec3(0.50, 0.17, 1.15), violet);
    vec3 glint = mix(vec3(0.42, 0.92, 0.95), vec3(0.78, 0.56, 1.08), violet);

    // flat planes inside, two depths: they shift against the outline when seen from elsewhere
    vec3 p = vLocal + refract(-v, n, 0.72) * 2.4;
    vec3 q = vLocal + refract(-v, n, 0.55) * 5.5;
    float turn = seed * 6.283;
    mat2 spin = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
    vec2 first = plane(spin * vec2(p.x + p.z * 0.5, p.y * 0.62) * 0.27, seed * 17.0);
    vec2 second = plane(mat2(0.47, 0.88, -0.88, 0.47) * (spin * vec2(q.x - q.z * 0.4, q.y * 0.55)) * 0.40, seed * 31.0);
    float a = first.x, b = second.x;
    float planes = smoothstep(0.08, 0.95, a * 0.64 + b * 0.36) * (0.82 + 0.36 * first.y);

    // facets catch light from above and from the middle of the picture
    float side = vWorld.x < 0.0 ? 1.0 : -1.0;
    float key = dot(n, normalize(vec3(0.66 * side, 0.55, 0.50)));
    float lit = smoothstep(-0.30, 0.95, key);
    float slant = vGrade;
    float facing = clamp(dot(n, v), 0.0, 1.0);
    float tone = clamp(facet * 0.80 + lit * 0.34 - 0.08, 0.0, 1.0);
    vec3 color = mix(deep, mid, tone * tone * 1.4) * (0.55 + 0.90 * planes) * (0.55 + 0.90 * slant);

    // light from deep inside, strongest just above the rock
    float breathe = 0.90 + 0.10 * sin(uTime * (0.35 + seed * 0.4) + seed * 30.0);
    float glow = exp(-max(height - 3.0, 0.0) * (0.15 + 0.18 * seed)) * (0.55 + 0.85 * smoothstep(0.15, 0.85, seed)) * breathe;
    color += bright * glow * (0.14 + 0.82 * planes * planes) * (0.35 + 0.65 * facing) * (0.50 + 0.80 * facet);
    color += mix(bright, glint, 0.55) * glow * glow * smoothstep(0.42, 0.95, a * 0.4 + b * 0.3 + slant * 0.4) * 0.75;
    color += bright * smoothstep(0.80, 0.82, b) * 0.13 * facet * (0.4 + second.y);

    // one facet of each crystal mirrors the sky: coloured, never white
    float hot = smoothstep(0.90, 0.95, facet);
    color = mix(color, mix(bright, glint, 0.55) * (0.20 + 0.75 * slant * slant) * (0.55 + 0.65 * planes), hot * (0.35 + 0.60 * lit));

    // thin edges, bright only where a facet catches light
    float edge = min(min(vBary.x, vBary.y), vBary.z);
    float line = 1.0 - smoothstep(0.0, fwidth(edge) * 0.9 + 1e-4, edge);
    float along = smoothstep(0.52, 0.86, texture2D(uNoise, vLocal.xy * 0.055 + seed * 5.0).g);
    color += mix(bright, glint, 0.6) * line * along * (0.02 + 0.55 * lit * lit * slant + 0.20 * glow);
    color += mix(vec3(0.028, 0.17, 0.38), vec3(0.16, 0.075, 0.48), violet) * pow(1.0 - facing, 3.0) * (0.25 + 0.75 * smoothstep(0.0, 0.6, n.y));

    color *= 0.45 + 0.55 * smoothstep(0.2, 3.0, height);
    // air in between
    color = mix(color, vec3(0.006, 0.025, 0.060), clamp(0.03 + 0.30 * exp(-height * 0.55) + vHaze, 0.0, 0.85));
    gl_FragColor = vec4(color * vCalm, 1.0);
}
`;

const ROCK_VERTEX = /* glsl */`
${PLACE_GLSL}
attribute vec2 data;        // violet, 1 on the ridge
varying vec3 vNormal, vWorld;
varying vec2 vData;
void main() {
    vec3 world = place(position);
    vNormal = normal;
    vWorld = world;
    vData = data;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;

const ROCK_FRAGMENT = /* glsl */`
uniform sampler2D uNoise;
varying vec3 vNormal, vWorld;
varying vec2 vData;
void main() {
    vec3 n = normalize(vNormal);
    float violet = vData.x, ridge = vData.y;
    vec2 uv = vec2(vWorld.x + vWorld.z * 0.6, vWorld.y * 1.9);
    float grain = texture2D(uNoise, uv * 0.045).g;
    float fine = texture2D(uNoise, uv * 0.19).b;
    // gullies running down from the ridge
    float gully = texture2D(uNoise, vec2(vWorld.x * 0.11 + vWorld.y * 0.035, vWorld.y * 0.018 + grain * 0.2)).b;
    float snow = smoothstep(0.74, 1.04, ridge * 0.60 + gully * 0.62 + fine * 0.22 + n.y * 0.10 - 0.12);
    float lit = smoothstep(-0.1, 0.9, dot(n, normalize(vec3(vWorld.x < 0.0 ? 0.7 : -0.7, 0.6, 0.35))));
    vec3 rock = vec3(0.0018, 0.0042, 0.0125) * (0.55 + 0.9 * fine) * (0.7 + 0.9 * lit);
    vec3 white = mix(vec3(0.030, 0.105, 0.195), vec3(0.072, 0.068, 0.200), violet) * (0.30 + 0.90 * lit) * (0.5 + 0.9 * grain);
    vec3 color = mix(rock, white, snow);
    // light of the crystals on the crest
    color += mix(vec3(0.0, 0.030, 0.034), vec3(0.026, 0.006, 0.050), violet) * pow(ridge, 4.0) * (0.3 + grain);
    float height = max(vWorld.y + 2.55, 0.0);
    color = mix(color, vec3(0.006, 0.024, 0.056), 0.04 + 0.34 * exp(-height * 1.6));
    gl_FragColor = vec4(color, 1.0);
}
`;

const MIST_VERTEX = /* glsl */`
${PLACE_GLSL}
attribute vec4 data;        // u along the bank, v from the water up, violet, strength
varying vec4 vData;
varying vec2 vPos;
void main() {
    vec3 world = place(position);
    vData = data;
    vPos = world.xy;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;

const MIST_FRAGMENT = /* glsl */`
uniform sampler2D uNoise;
uniform float uTime;
varying vec4 vData;
varying vec2 vPos;
void main() {
    float u = vData.x, v = vData.y;
    float drift = uTime * 0.0022 * (vData.z > 0.5 ? -1.0 : 1.0);
    float a = texture2D(uNoise, vec2(vPos.x * 0.011 + drift, v * 0.22 + vData.w)).r;
    float b = texture2D(uNoise, vec2(vPos.x * 0.034 - drift * 1.7, v * 0.55 + a * 0.3)).g;
    float top = 0.26 + 0.64 * smoothstep(0.3, 0.8, a * 0.6 + b * 0.55);
    float body = smoothstep(top + 0.26, top - 0.30, v) * smoothstep(0.0, 0.10, v);
    float ends = smoothstep(0.0, 0.22, u) * smoothstep(1.0, 0.78, u);
    float alpha = body * ends * (0.35 + 0.75 * b) * vData.w;
    vec3 color = mix(vec3(0.014, 0.058, 0.108), vec3(0.042, 0.048, 0.128), step(0.5, vData.z));
    color *= 0.75 + 0.8 * smoothstep(0.35, 0.8, b) * smoothstep(0.1, 0.5, v);
    gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.92));
}
`;

// The ranges: anchor, colour and the leading crystals [x, height, radius, depth], x in units at 16:9.
// Negative depth is farther away.
const RANGES = [
    {   // teal, left edge
        anchor: -1, violet: 0, depth: 0, satellites: 12,
        peaks: [[-12, 10, 4.0, -3], [-5, 13.5, 4.2, -1], [1.5, 17, 4.3, -2], [6, 12, 3.4, 1.5], [10.5, 15, 4.0, -3],
            [15, 9.5, 3.2, 1], [19.5, 8.5, 2.9, -1], [23, 5.5, 2.3, 1], [27, 3.4, 1.7, 0]],
        rock: [-18, 38, 3.4], mist: [-20, 46]
    },
    {   // violet group behind the teal one
        anchor: -0.67, violet: 1, depth: -12, satellites: 9,
        peaks: [[-10, 7, 3.0, 0], [-4, 11.5, 3.8, -1], [1, 8, 2.9, 1.5], [5.5, 8.5, 2.8, -1], [9.5, 5.2, 2.2, 1], [13.5, 3.6, 1.8, 0]],
        rock: [-16, 23, 2.3], mist: [-18, 32]
    },
    {   // violet, right edge
        anchor: 1, violet: 1, depth: 0, satellites: 12,
        peaks: [[12, 12, 4.8, -3], [4.5, 14, 4.4, 0], [-3, 20.5, 5.2, -3], [-8, 13, 3.6, 2], [-12.5, 15, 4.2, -1], [-15.5, 10.5, 3.2, 1],
            [-17, 9, 3.0, 2], [-21, 6.2, 2.5, -1], [-24.5, 3.6, 1.8, 2]],
        rock: [-32, 18, 4.3], mist: [-40, 20]
    }
];

function geometryOf(lists) {
    const geometry = new THREE.BufferGeometry();
    for (const name in lists) {
        const [array, size] = lists[name];
        geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(array), size));
    }
    return geometry;
}

// flat triangle, wound so that its normal points away from `inside`
function addTriangle(position, normal, a, b, c, inside) {
    const n = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2])
        .cross(new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2])).normalize();
    const out = n.x * ((a[0] + b[0] + c[0]) / 3 - inside[0]) + n.y * ((a[1] + b[1] + c[1]) / 3 - inside[1])
        + n.z * ((a[2] + b[2] + c[2]) / 3 - inside[2]);
    const corners = out < 0 ? [a, c, b] : [a, b, c];
    if (out < 0) n.negate();
    for (const p of corners) {
        position.push(p[0], p[1], p[2]);
        normal.push(n.x, n.y, n.z);
    }
    return out < 0;
}

function crystalGeometry(random) {
    const position = [], normal = [], anchor = [], data = [], bary = [], haze = [], grade = [];
    const specs = [];

    for (const range of RANGES) {
        const inward = range.anchor < 0 ? 1 : -1;
        for (const [x, height, radius, z] of range.peaks) {
            specs.push({ range, x, height, radius: radius * 0.98, z, lean: (random() - 0.5) * 0.30, tilt: (random() - 0.5) * 0.12 });
            // the cluster around it: many small ones, leaning away from the leader
            for (let i = 0; i < range.satellites; i++) {
                const side = i % 2 ? 1 : -1;
                const out = 0.15 + random() * 0.85;
                const behind = i % 5 === 4;
                const small = behind ? 0.42 + random() * 0.34 : 0.12 + Math.pow(random(), 1.8) * 0.55 * (1.15 - 0.45 * out);
                specs.push({
                    range, x: x + side * out * radius * 1.7, height: height * small, radius: radius * (0.12 + small * 0.46),
                    z: z + (behind ? -1.5 - random() * 2 : 0.8 + random() * 4.2),
                    lean: side * out * (0.20 + random() * 0.50), tilt: (random() - 0.35) * 0.30
                });
            }
        }
        // splinters along the shore, between the clusters
        const first = range.peaks[0][0], last = range.peaks[range.peaks.length - 1][0];
        const from = Math.min(first, last) - 2, to = Math.max(first, last) + 3;
        for (let x = from; x < to; x += 1.6) {
            const inner = range.anchor < 0 ? (x - from) / (to - from) : (to - x) / (to - from);
            const height = (3.2 + random() * 4.2) * (1 - 0.6 * THREE.MathUtils.smoothstep(inner, 0.5, 1));
            specs.push({
                range, x: x + random() * inward, height, radius: 0.45 + random() * 0.75, z: 3.5 + random() * 3,
                lean: (random() - 0.5) * 0.9, tilt: random() * 0.2
            });
        }
    }
    // near ones first, so that hidden crystals cost no shading
    specs.sort((a, b) => (b.z + b.range.depth) - (a.z + a.range.depth));

    function prism({ range, x, height, radius, z, lean, tilt }) {
        const sides = random() < 0.7 ? 6 : 5;
        const turn = random() * 6.283;
        const seed = random();
        // farther back, smaller and nearer to the tip of the range: more air in front
        const inner = range.anchor < 0 ? x : -x;
        const air = THREE.MathUtils.clamp(-(z + range.depth) * 0.028, 0, 0.36)
            + 0.45 * THREE.MathUtils.smoothstep(inner, 8, 28) * (1 - THREE.MathUtils.smoothstep(height, 6, 12));
        // foot, (belly,) shoulder, point. The shoulder is uneven, so that every tip is cut differently.
        // A corner is [x, y, z, shade]; the shade runs smoothly over the facets that share it.
        const big = height > 7.5;
        const shoulder = 0.56 + random() * 0.20;
        const levels = big ? [-0.12, shoulder * 0.55, shoulder] : [-0.12, shoulder];
        const widths = big ? [1.0, 0.86 + random() * 0.16, 0.60 + random() * 0.22] : [1.0, 0.62 + random() * 0.26];
        const angles = [];
        for (let i = 0; i < sides; i++) angles.push(turn + (i + (random() - 0.5) * 0.55) / sides * 6.283);
        const rings = levels.map((level, k) => angles.map((angle) => {
            const r = radius * widths[k] * (0.80 + random() * 0.38);
            const y = height * (level + (random() - 0.5) * (k === levels.length - 1 ? 0.24 : k ? 0.10 : 0));
            const a = angle + (random() - 0.5) * 0.16;
            return [x + Math.cos(a) * r + lean * y, y, z + Math.sin(a) * r * 0.8 + tilt * y, random()];
        }));
        const tip = [x + lean * height + (random() - 0.5) * radius * 0.9, height,
            z + tilt * height + (random() - 0.5) * radius * 0.6, 0.4 + random() * 0.6];
        const axis = [x + lean * height * 0.4, height * 0.4, z + tilt * height * 0.4];

        // neighbouring facets alternate between deep and middle tones, one of them mirrors the sky
        const mirror = Math.floor(random() * sides);
        const tones = angles.map((angle, i) => (i % 2 ? 0.05 + random() * 0.28 : 0.46 + random() * 0.34));
        // the bright one looks towards the camera, or it would be wasted
        for (let i = 0; i < sides; i++) {
            const facing = Math.sin((angles[(mirror + i) % sides] + angles[(mirror + i + 1) % sides]) / 2);
            if (facing > 0.35) { tones[(mirror + i) % sides] = 0.98; break; }
        }

        // `hidden`: the corner opposite an edge that is only a cut through a flat flank
        function triangle(a, b, c, facet, hidden) {
            const start = position.length;
            const swapped = addTriangle(position, normal, a, b, c, axis);
            const corners = swapped ? [a, c, b] : [a, b, c];
            const skip = swapped && hidden > 0 ? 3 - hidden : hidden;
            for (let k = 0; k < 3; k++) {
                anchor.push(range.anchor, range.depth);
                haze.push(air);
                data.push(facet, THREE.MathUtils.clamp(position[start + k * 3 + 1] / height, 0, 1), range.violet, seed);
                grade.push(corners[k][3]);
                bary.push(k === 0 || skip === 0 ? 1 : 0, k === 1 || skip === 1 ? 1 : 0, k === 2 || skip === 2 ? 1 : 0);
            }
        }
        for (let k = 0; k < rings.length - 1; k++) {
            for (let i = 0; i < sides; i++) {
                const j = (i + 1) % sides;
                const facet = k && tones[i] > 0.9 ? 0.6 : tones[i];
                triangle(rings[k][i], rings[k][j], rings[k + 1][i], facet, 0);
                triangle(rings[k][j], rings[k + 1][j], rings[k + 1][i], facet, 1);
            }
        }
        const last = rings[rings.length - 1];
        for (let i = 0; i < sides; i++) {
            const facet = tones[i] > 0.9 ? (random() < 0.5 ? 0.96 : 0.6) : random() * 0.82;
            triangle(last[i], last[(i + 1) % sides], tip, facet, -1);
        }
    }

    specs.forEach(prism);
    return geometryOf({
        position: [position, 3], normal: [normal, 3], anchor: [anchor, 2], data: [data, 4], bary: [bary, 3], haze: [haze, 1], grade: [grade, 1]
    });
}

function rockGeometry(random) {
    const position = [], normal = [], anchor = [], data = [];
    const STEP = 1.5;
    for (const range of RANGES) {
        const [from, to, top] = range.rock;
        const columns = Math.ceil((to - from) / STEP);
        const rows = [[], [], [], []];
        let ridge = 0.6, swell = 0.6;
        for (let i = 0; i <= columns; i++) {
            const x = from + i * (to - from) / columns;
            // 0 at the picture edge side, 1 at the inner tip, where the shore runs out into the water
            const inner = range.anchor < 0 ? i / columns : 1 - i / columns;
            const envelope = 1 - THREE.MathUtils.smoothstep(inner, 0.58, 1);
            swell = THREE.MathUtils.clamp(swell + (random() - 0.5) * 0.55, 0, 1);
            ridge += (swell - ridge) * 0.6;
            const h = top * envelope * (0.45 + 0.70 * ridge) * (i % 2 ? 1 : 0.86) - 0.25 * (1 - envelope);
            const jx = () => x + (random() - 0.5) * STEP * 0.7;
            rows[0].push([jx(), -0.6, 12.4 + random(), 0]);
            rows[1].push([jx(), h * (0.30 + random() * 0.30), 10.2 + random() * 1.2, random() * 0.6]);
            rows[2].push([jx(), h, 7.8 + random() * 1.2, 1]);
            rows[3].push([jx(), -0.6, 4 + random(), 0]);
        }
        function triangle(a, b, c) {
            const start = position.length;
            addTriangle(position, normal, a, b, c, [(a[0] + b[0] + c[0]) / 3, -8, 3]);
            for (let k = 0; k < 3; k++) {
                anchor.push(range.anchor, range.depth);
                // addTriangle may have swapped two corners
                const p = [a, b, c].find(q => q[0] === position[start + k * 3] && q[1] === position[start + k * 3 + 1]);
                data.push(range.violet, p ? p[3] : 0);
            }
        }
        for (let k = 0; k < 3; k++) {
            for (let i = 0; i < columns; i++) {
                triangle(rows[k][i], rows[k][i + 1], rows[k + 1][i]);
                triangle(rows[k][i + 1], rows[k + 1][i + 1], rows[k + 1][i]);
            }
        }
    }
    return geometryOf({ position: [position, 3], normal: [normal, 3], anchor: [anchor, 2], data: [data, 2] });
}

function mistGeometry() {
    const position = [], anchor = [], data = [];
    // banks per range, far first: a thin one between the crystals, two low ones drifting over the water line
    const LAYERS = [[6.6, -0.3, 5.0, 0.34], [11.4, -0.5, 2.8, 0.62], [14.0, -0.6, 2.0, 0.88]];
    for (const [z, bottom, top, strength] of LAYERS) {
        for (const range of RANGES) {
            const [from, to] = range.mist;
            const tall = range.depth < 0 ? 0.75 : 1;
            // no visible end of a range
            const reach = z > 12 ? 7 : z > 9 ? 3 : 0;      // nearer banks reach farther
            const a = from - reach, b = to + reach;
            const corners = [[a, bottom, 0, 0], [b, bottom, 1, 0], [b, top * tall, 1, 1], [a, top * tall, 0, 1]];
            for (const i of [0, 1, 2, 0, 2, 3]) {
                const [x, y, u, v] = corners[i];
                position.push(x, y, z);
                anchor.push(range.anchor, range.depth);
                data.push(u, v, range.violet, strength);
            }
        }
    }
    return geometryOf({ position: [position, 3], anchor: [anchor, 2], data: [data, 4] });
}

export function createCrystals(tier, random = seededRandom(0x2c7b)) {
    const object = new THREE.Group();
    object.name = 'threedee-crystals';

    const noise = createNoiseTexture(random);
    const uniforms = {
        uNoise: { value: noise }, uTime: { value: 0 }, uHalf: { value: REFERENCE }, uScale: { value: 1 }, uWater: { value: -2.55 }
    };
    function material(vertexShader, fragmentShader, extra) {
        return new THREE.ShaderMaterial(Object.assign({ vertexShader, fragmentShader, uniforms }, extra));
    }

    const crystals = new THREE.Mesh(crystalGeometry(random), material(CRYSTAL_VERTEX, CRYSTAL_FRAGMENT));
    const rock = new THREE.Mesh(rockGeometry(random), material(ROCK_VERTEX, ROCK_FRAGMENT));
    const mist = new THREE.Mesh(mistGeometry(), material(MIST_VERTEX, MIST_FRAGMENT, {
        transparent: true, depthWrite: false, side: THREE.DoubleSide
    }));
    mist.renderOrder = -5;      // after the sky layers, before the water and the effects
    const meshes = [crystals, rock, mist];
    for (const mesh of meshes) {
        mesh.frustumCulled = false;     // placed by the shader
        object.add(mesh);
    }

    let disposed = false;

    function update(t, mood) {
        if (disposed) return;
        uniforms.uTime.value = t;
        if (!mood || !(mood.aspect > 0)) return;
        const half = mood.tanH * DISTANCE;
        uniforms.uHalf.value = half;
        // narrow windows: smaller ranges, so that the middle stays open
        uniforms.uScale.value = THREE.MathUtils.clamp(half / REFERENCE, 0.55, 1.08);
        uniforms.uWater.value = mood.waterY;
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
    }

    return { object, update, dispose };
}
