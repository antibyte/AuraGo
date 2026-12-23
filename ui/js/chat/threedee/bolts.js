// Lightning of the ThreeDee duel: camera-facing ribbons with a white core and a coloured halo, a fractal path
// with branches, two re-strikes, then a fade. All bolts share one buffer and one draw call. Paths are built when
// a bolt strikes, not per frame.

import * as THREE from 'three';
import { NOISE_GLSL, lightMaterial, trackViewport } from './effect-noise.js';

const BRANCHES = 3;
const DEFAULT_WIDTH = 0.085;    // half width of the halo in world units

const VERTEX = /* glsl */`
uniform float uViewH;
attribute vec3 aAlong;          // direction of the path at this point
attribute vec4 aShape;          // side -1..1, half width, taper, intensity
attribute vec3 aColor;
varying float vSide, vCoreShare, vIntensity, vTaper;
varying vec3 vColor;
void main() {
    float dist = max(distance(cameraPosition, position), 0.1);
    float pixel = 2.0 * dist / (projectionMatrix[1][1] * max(uViewH, 1.0));
    float halo = max(aShape.y * aShape.z, pixel * 2.5);
    // the white core is 2 to 4 pixels wide at the robots
    float core = clamp(aShape.y * 0.085, pixel * 0.75, pixel * 2.0) * (0.35 + 0.65 * aShape.z);
    vec3 side = cross(aAlong, cameraPosition - position);
    side = length(side) > 1e-6 ? normalize(side) : vec3(0.0, 1.0, 0.0);
    vSide = aShape.x;
    vCoreShare = core / halo;
    vIntensity = aShape.w;
    vTaper = aShape.z;
    vColor = aColor;
    gl_Position = projectionMatrix * viewMatrix * vec4(position + side * aShape.x * halo, 1.0);
}
`;

const FRAGMENT = /* glsl */`
varying float vSide, vCoreShare, vIntensity, vTaper;
varying vec3 vColor;
${NOISE_GLSL}
void main() {
    float r = abs(vSide);
    float core = exp(-fxSq(r / max(vCoreShare, 0.02)));
    float glow = exp(-fxSq(r / max(vCoreShare * 3.2, 0.06)));
    float halo = fxSq(1.0 - r);
    vec3 color = vColor * (glow * 1.6 + halo * 0.34) + mix(vColor, vec3(1.0), 0.85) * core * 5.0;
    gl_FragColor = vec4(color * vIntensity * smoothstep(0.0, 0.2, vTaper), 1.0);
}
`;

export function createBolts(options = {}) {
    const max = options.max || 8;
    const segments = Math.max(8, options.segments || 32);
    const random = options.random || Math.random;
    const branchSegments = Math.max(4, segments >> 2);
    const mainPoints = segments + 1;
    const branchPoints = branchSegments + 1;
    const points = mainPoints + BRANCHES * branchPoints;    // per bolt
    const total = max * points * 2;

    const position = new Float32Array(total * 3);
    const along = new Float32Array(total * 3);
    const shape = new Float32Array(total * 4);
    const color = new Float32Array(total * 3);
    const index = [];
    for (let b = 0; b < max; b++) {
        let first = b * points * 2;
        const strip = (count) => {
            for (let i = 0; i < count - 1; i++) {
                const p = first + i * 2;
                index.push(p, p + 1, p + 3, p, p + 3, p + 2);
            }
            first += count * 2;
        };
        strip(mainPoints);
        for (let k = 0; k < BRANCHES; k++) strip(branchPoints);
    }
    const geometry = new THREE.BufferGeometry();
    const attribute = (array, size, name) => {
        const a = new THREE.BufferAttribute(array, size);
        a.setUsage(THREE.DynamicDrawUsage);
        geometry.setAttribute(name, a);
        return a;
    };
    const attributes = [
        attribute(position, 3, 'position'), attribute(along, 3, 'aAlong'), attribute(shape, 4, 'aShape'), attribute(color, 3, 'aColor')
    ];
    geometry.setIndex(index);

    const uniforms = { uViewH: { value: 1080 } };
    const material = lightMaterial(VERTEX, FRAGMENT, uniforms);
    const object = new THREE.Mesh(geometry, material);
    object.name = 'threedee-bolts';
    object.frustumCulled = false;
    object.renderOrder = 19;
    object.visible = false;
    trackViewport(object, uniforms.uViewH);

    const bolts = [];
    for (let i = 0; i < max; i++) {
        bolts.push({
            active: false, age: 0, life: 0.3, width: DEFAULT_WIDTH, branches: 2, strikes: 0, seed: 0,
            from: new THREE.Vector3(), to: new THREE.Vector3(), color: new THREE.Color()
        });
    }
    const path = new Float32Array(mainPoints * 3);
    const side = new Float32Array(branchPoints * 3);
    const dir = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3();
    const start = new THREE.Vector3(), end = new THREE.Vector3(), tmp = new THREE.Vector3();
    let clock = 0;
    let disposed = false;

    // fractal path between a and b into out: octaves of jitter that halve in size, zero at both ends
    function fractal(a, b, out, count, amount) {
        dir.subVectors(b, a);
        const length = dir.length() || 1;
        dir.divideScalar(length);
        u.set(0, 1, 0).cross(dir);
        if (u.lengthSq() < 1e-6) u.set(1, 0, 0);
        u.normalize();
        v.crossVectors(dir, u);
        const last = count - 1;
        for (let i = 0; i < count; i++) {
            const t = i / last;
            out[i * 3] = a.x + (b.x - a.x) * t;
            out[i * 3 + 1] = a.y + (b.y - a.y) * t;
            out[i * 3 + 2] = a.z + (b.z - a.z) * t;
        }
        let size = amount * length;
        for (let knots = 3; knots <= last * 2; knots *= 2) {
            const k = Math.min(knots, last);
            let au = 0, av = 0, bu = 0, bv = 0, previous = -1;
            for (let i = 1; i < last; i++) {
                const x = i / last * k;
                const cell = Math.floor(x);
                if (cell !== previous) {
                    au = cell === previous + 1 ? bu : (cell ? random() - 0.5 : 0);
                    av = cell === previous + 1 ? bv : (cell ? random() - 0.5 : 0);
                    bu = cell + 1 < k ? random() - 0.5 : 0;
                    bv = cell + 1 < k ? random() - 0.5 : 0;
                    previous = cell;
                }
                const f = x - cell;
                const ou = (au + (bu - au) * f) * size, ov = (av + (bv - av) * f) * size;
                out[i * 3] += u.x * ou + v.x * ov;
                out[i * 3 + 1] += u.y * ou + v.y * ov;
                out[i * 3 + 2] += u.z * ou + v.z * ov;
            }
            size *= 0.60;
            if (k === last) break;
        }
    }

    // writes one ribbon; taper(t) narrows both ends (main) or only the far end (branch)
    function ribbon(vertex, source, count, width, intensity, branch, tint) {
        const last = count - 1;
        for (let i = 0; i < count; i++) {
            const t = i / last;
            const a = Math.max(0, i - 1) * 3, b = Math.min(last, i + 1) * 3;
            const taper = branch
                ? Math.pow(1 - t, 0.7)
                : Math.min(1, Math.min(t * 7 + 0.3, (1 - t) * 7 + 0.3));
            for (let s = 0; s < 2; s++) {
                const o = (vertex + i * 2 + s) * 3, q = (vertex + i * 2 + s) * 4;
                position[o] = source[i * 3];
                position[o + 1] = source[i * 3 + 1];
                position[o + 2] = source[i * 3 + 2];
                along[o] = source[b] - source[a];
                along[o + 1] = source[b + 1] - source[a + 1];
                along[o + 2] = source[b + 2] - source[a + 2];
                shape[q] = s ? 1 : -1;
                shape[q + 1] = width;
                shape[q + 2] = taper;
                shape[q + 3] = intensity;
                color[o] = tint.r;
                color[o + 1] = tint.g;
                color[o + 2] = tint.b;
            }
        }
    }

    function strike(slot) {
        const bolt = bolts[slot];
        const base = slot * points * 2;
        const length = bolt.from.distanceTo(bolt.to);
        fractal(bolt.from, bolt.to, path, mainPoints, 0.11 * Math.min(1, 2 / Math.max(length, 0.01)) + 0.02);
        ribbon(base, path, mainPoints, bolt.width, 1, false, bolt.color);
        for (let k = 0; k < BRANCHES; k++) {
            const vertex = base + (mainPoints + k * branchPoints) * 2;
            if (k >= bolt.branches) {
                side.fill(0);
                ribbon(vertex, side, branchPoints, 0, 0, true, bolt.color);
                continue;
            }
            const at = Math.floor((0.18 + 0.6 * (k + random()) / BRANCHES) * segments);
            start.set(path[at * 3], path[at * 3 + 1], path[at * 3 + 2]);
            dir.subVectors(bolt.to, bolt.from);
            tmp.set(random() - 0.5, random() - 0.5, random() - 0.5).normalize();
            end.copy(dir).multiplyScalar(0.16 + random() * 0.14).addScaledVector(tmp, length * (0.08 + random() * 0.12));
            end.add(start);
            fractal(start, end, side, branchPoints, 0.2);
            ribbon(vertex, side, branchPoints, bolt.width * 0.62, 0.55, true, bolt.color);
        }
        for (let i = 0; i < attributes.length; i++) attributes[i].needsUpdate = true;
    }

    function level(slot, value) {
        const base = slot * points * 2;
        const main = mainPoints * 2;
        for (let i = 0; i < points * 2; i++) shape[(base + i) * 4 + 3] = i < main ? value : (shape[(base + i) * 4 + 1] > 0 ? value * 0.55 : 0);
        attributes[2].needsUpdate = true;
    }

    // from, to: world points; color: sRGB hex
    function spawn(from, to, hex, settings) {
        if (disposed) return;
        let slot = -1;
        for (let i = 0; i < max; i++) if (!bolts[i].active) { slot = i; break; }
        if (slot < 0) {
            let oldest = -1;
            for (let i = 0; i < max; i++) {
                const share = bolts[i].age / bolts[i].life;
                if (share > oldest) { oldest = share; slot = i; }
            }
        }
        const bolt = bolts[slot];
        const o = settings || {};
        bolt.active = true;
        bolt.age = 0;
        bolt.life = Math.max(0.05, o.life || 0.32);
        bolt.width = o.width || DEFAULT_WIDTH;
        bolt.branches = Math.max(0, Math.min(BRANCHES, o.branches === undefined ? 2 : o.branches));
        bolt.strikes = 0;
        bolt.seed = random() * 100;
        bolt.from.copy(from);
        bolt.to.copy(to);
        bolt.color.set(hex === undefined ? 0x22d3ee : hex);
        strike(slot);
        level(slot, 1);
        object.visible = true;
    }

    function update(dt) {
        if (disposed) return;
        const step = dt > 0 ? Math.min(dt, 0.1) : 0;
        clock += step;
        let alive = 0;
        for (let i = 0; i < max; i++) {
            const bolt = bolts[i];
            if (!bolt.active) continue;
            bolt.age += step;
            const share = bolt.age / bolt.life;
            if (share >= 1) {
                bolt.active = false;
                level(i, 0);
                continue;
            }
            alive++;
            // two re-strikes, then the channel cools
            if ((bolt.strikes === 0 && share > 0.22) || (bolt.strikes === 1 && share > 0.46)) {
                bolt.strikes++;
                strike(i);
            }
            const since = share < 0.22 ? share : share < 0.46 ? share - 0.22 : share - 0.46;
            let value = share < 0.62 ? 1 - Math.min(0.55, since * 3) : 0.55 * Math.pow(1 - (share - 0.62) / 0.38, 1.5);
            value *= 0.88 + 0.12 * Math.sin(clock * 83 + bolt.seed);
            level(i, value);
        }
        object.visible = alive > 0;
    }

    function clear() {
        if (disposed) return;
        for (let i = 0; i < max; i++) {
            bolts[i].active = false;
            level(i, 0);
        }
        object.visible = false;
    }

    function dispose() {
        if (disposed) return;
        disposed = true;
        if (object.parent) object.parent.remove(object);
        geometry.dispose();
        material.dispose();
    }

    clear();
    return { object, spawn, update, clear, dispose };
}
