// Shield of a ThreeDee robot: a shallow plate of clear glass held just in front of the blocking forearm and
// turned to the attacker. Almost nothing in the middle, a thin cool rim, uneven honeycomb veins towards the rim
// and around hits; the robot colour only tints it. One draw call. `object` belongs into the robot group, the
// caller puts it at the middle of the robot; the plate keeps its own distance inside it.

import * as THREE from 'three';
import { NOISE_GLSL, lightMaterial } from './effect-noise.js';

const HALF_ANGLE = 55 * Math.PI / 180;      // span of the cell pattern and of the hit mapping
const HALF_HEIGHT = 0.44;                    // the rest in shares of `radius`
const HALF_WIDTH = 0.38;
const DEPTH = 0.18;                         // about a fifth of the height: a plate, not a bowl
const DISTANCE = 0.54;                      // apex from the middle of the robot
const MAX_HITS = 3;
const HIT_LIFE = 0.6;

const VERTEX = /* glsl */`
attribute vec3 aDir;
attribute float aRim;
varying vec3 vDir, vNormal, vWorld;
varying float vRim;
void main() {
    vDir = aDir;
    vRim = aRim;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vNormal = mat3(modelMatrix) * normal;
    gl_Position = projectionMatrix * viewMatrix * world;
    // not in the water mirror: its eye is below the surface, the picture's never is
    if (cameraPosition.y < -2.55) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

const FRAGMENT = /* glsl */`
uniform vec3 uColor, uCore;
uniform float uTime, uOpen, uDissolve, uPower;
uniform vec3 uAnchor;                   // where the plate unfolds from, on the cap
uniform vec4 uHits[${MAX_HITS}];        // direction on the cap, age
uniform float uStrength[${MAX_HITS}];
varying vec3 vDir, vNormal, vWorld;
varying float vRim;
${NOISE_GLSL}

// irregular honeycomb: distance to the cell border and a number per cell
vec2 cells(vec2 p) {
    vec2 size = vec2(1.0, 1.7320508);
    vec2 half_ = size * 0.5;
    float best = 9.0, second = 9.0, id = 0.0;
    for (int lattice = 0; lattice < 2; lattice++) {
        vec2 shift = float(lattice) * half_;
        vec2 base = floor((p - shift) / size);
        for (int i = 0; i < 4; i++) {
            vec2 cell = base + vec2(float(i & 1), float(i >> 1));
            float key = fxHash(cell + float(lattice) * 37.0 + 3.0);
            vec2 centre = cell * size + shift + (vec2(key, fract(key * 57.31)) - 0.5) * 0.42;
            float d = distance(p, centre);
            if (d < best) { second = best; best = d; id = key; } else if (d < second) second = d;
        }
    }
    return vec2(second - best, id);
}

void main() {
    float angle = acos(clamp(vDir.z, -1.0, 1.0));
    float plane = length(vDir.xy);
    vec2 flatPos = plane > 1e-4 ? vDir.xy * (angle / plane) : vec2(0.0);
    float rim = vRim;

    vec3 n = normalize(vNormal);
    vec3 v = normalize(cameraPosition - vWorld);
    float facing = abs(dot(n, v));
    float fresnel = pow(1.0 - facing, 3.0);

    float spot = 0.0, ring = 0.0, near = 0.0;
    for (int i = 0; i < ${MAX_HITS}; i++) {
        float age = uHits[i].w, strength = uStrength[i];
        if (strength <= 0.0) continue;
        float d = acos(clamp(dot(vDir, uHits[i].xyz), -1.0, 1.0));
        float fade = clamp(1.0 - age / ${HIT_LIFE.toFixed(2)}, 0.0, 1.0);
        float wave = d - 0.05 - age * 2.4;
        ring += exp(-fxSq(wave / 0.085)) * fade * fade * strength;
        float die = exp(-age / 0.11) * (1.0 - smoothstep(0.35, 0.5, age));
        spot += (exp(-fxSq(d / 0.045)) * 2.0 + exp(-fxSq(d / 0.12)) * 0.45) * die * strength;
        near += exp(-fxSq(d / 0.29)) * fade * strength;
    }

    // most of the glass is clear: the honeycomb is only worked out where it can be seen
    float nearRim = smoothstep(0.64, 1.0, rim);
    // taken outside the branch: a derivative inside it would make the compiler run both sides for every pixel
    float aa = length(fwidth(flatPos)) / 0.145 + 1e-4;
    bool changing = uOpen < 0.999 || uDissolve > 0.001;
    bool veined = changing || nearRim > 0.0 || near > 0.004 || ring > 0.004;
    // the clear middle adds nothing that could be seen: do not blend it
    if (!veined && spot < 0.004 && rim < 0.5) discard;
    vec2 cell = veined ? cells(flatPos / 0.145) : vec2(1.0, 0.0);
    float shimmer = 0.75 + 0.25 * sin(uTime * 3.0 + cell.y * 40.0);

    // unfold from the forearm, cell by cell at the front; dissolve cell by cell
    float reach = acos(clamp(dot(vDir, uAnchor), -1.0, 1.0)) / (${(HALF_ANGLE * 1.9).toFixed(4)});
    float front = uOpen * 1.22 - reach - (cell.y - 0.5) * 0.12;
    if (front < 0.0) discard;
    float order = cell.y * 0.72 + (1.0 - rim) * 0.28;
    float left = order - uDissolve * 1.06 + 0.02;
    if (left < 0.0) discard;
    float breaking = uDissolve > 0.001 ? (1.0 - smoothstep(0.0, 0.14, left)) : 0.0;
    float edgeOfFront = (1.0 - smoothstep(0.0, 0.11, front)) * step(uOpen, 0.999);

    // glass and metal of the light are cool white; the robot only tints
    vec3 cool = vec3(0.60, 0.80, 1.0);
    vec3 glass = mix(cool, uColor, 0.10);
    vec3 line = mix(cool, uColor, 0.20);

    // veins of uneven width and strength, gone in the middle
    float vein = 0.0, veinSoft = 0.0, uneven = 0.0, strength = 0.0;
    if (veined) {
        float thick = fxNoise(flatPos * 7.3 + 3.1);
        float wide = 0.008 + 0.062 * thick * thick;
        vein = 1.0 - smoothstep(wide * 0.3, wide + aa * 1.2, cell.x);
        veinSoft = exp(-fxSq(cell.x / 0.2));
        float patches = smoothstep(0.28, 0.76, fxNoise(flatPos * 4.6 + vec2(uTime * 0.11, -uTime * 0.07)));
        uneven = fxNoise(flatPos * 11.0 - vec2(uTime * 0.23, 5.0));
        strength = (0.12 + 1.25 * patches) * (0.35 + 1.15 * uneven * uneven);
    }

    vec3 color = glass * (0.030 * pow(rim, 9.0) + fresnel * 0.030);

    // two soft reflections sliding over the curve
    vec3 r = reflect(-v, n);
    float glint = pow(max(dot(r, normalize(vec3(-0.45, 0.72, 0.52))), 0.0), 40.0) * 0.20
        + pow(max(dot(r, normalize(vec3(0.62, 0.22, 0.75))), 0.0), 220.0) * 0.40;
    color += glass * glint * (0.25 + 0.75 * rim);

    // the rim: one thin bright edge, a faint second line for the thickness of the glass, a breath of colour
    float w = fwidth(rim) + 1e-4;
    float edge = smoothstep(1.0 - 0.007 - w, 1.0 - 0.007 + w * 0.3, rim);
    float inner = exp(-fxSq((rim - 0.945) / max(0.0035, w * 0.7)));
    float flow = fxNoise(vec2(atan(vDir.y, vDir.x) * 3.0, uTime * 0.7));
    color += mix(line, vec3(1.0), 0.45) * edge * (0.55 + 2.2 * flow * flow);
    color += line * inner * (0.07 + 0.22 * (1.0 - flow));
    color += mix(uColor, cool, 0.25) * exp(-fxSq((rim - 1.0) / 0.055)) * 0.17;
    float crescent = exp(-fxSq((rim - 0.90) / 0.035)) * pow(max(dot(vDir.xy / max(plane, 1e-4), vec2(-0.45, 0.89)), 0.0), 6.0);
    color += mix(line, vec3(1.0), 0.5) * crescent * 0.42;

    color += line * (vein * (0.34 * nearRim * strength * shimmer + 0.85 * near * (0.5 + uneven)) + veinSoft * 0.022 * nearRim);
    color += line * ring * (vein * 2.8 + veinSoft * 0.3 + 0.07);
    color += glass * near * 0.045;
    color += mix(vec3(1.0, 0.95, 0.88), uCore, 0.3) * spot * 5.0;

    color += line * (edgeOfFront * (0.22 + 2.4 * vein) + breaking * (0.07 + 1.8 * vein));
    gl_FragColor = vec4(color * uPower, 1.0);
}
`;

// A shallow oval dish with its apex at the origin, open towards -z.
function plateGeometry(halfWidth, halfHeight, depth) {
    const rings = 20, segments = 64;
    const position = [], normal = [], direction = [], rim = [], index = [];
    for (let i = 0; i <= rings; i++) {
        const a = i / rings * HALF_ANGLE;
        const s = Math.sin(a) / Math.sin(HALF_ANGLE);
        const sink = (1 - Math.cos(a)) / (1 - Math.cos(HALF_ANGLE));
        for (let j = 0; j <= segments; j++) {
            const phi = j / segments * Math.PI * 2;
            const c = Math.cos(phi), n = Math.sin(phi);
            position.push(s * c * halfWidth, s * n * halfHeight, -depth * sink);
            const nx = 2 * depth * s * c / halfWidth, ny = 2 * depth * s * n / halfHeight;
            const length = Math.hypot(nx, ny, 1);
            normal.push(nx / length, ny / length, 1 / length);
            direction.push(Math.sin(a) * c, Math.sin(a) * n, Math.cos(a));
            rim.push(i / rings);
        }
    }
    const row = segments + 1;
    for (let i = 0; i < rings; i++) {
        for (let j = 0; j < segments; j++) {
            const p = i * row + j;
            index.push(p, p + row, p + row + 1, p, p + row + 1, p + 1);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    geometry.setAttribute('aDir', new THREE.Float32BufferAttribute(direction, 3));
    geometry.setAttribute('aRim', new THREE.Float32BufferAttribute(rim, 1));
    geometry.setIndex(index);
    geometry.computeBoundingSphere();
    return geometry;
}

export function createShield(options = {}) {
    const radius = options.radius || 1.2;
    const random = options.random || Math.random;
    const anchorRest = new THREE.Vector3(0.2, -0.45, 0.87).normalize();
    const hits = [];
    for (let i = 0; i < MAX_HITS; i++) hits.push(new THREE.Vector4(0, 0, 1, 9));
    const strength = new Float32Array(MAX_HITS);
    const uniforms = {
        uColor: { value: new THREE.Color(options.color === undefined ? 0x22d3ee : options.color) },
        uCore: { value: new THREE.Color(options.core === undefined ? 0xffffff : options.core) },
        uTime: { value: random() * 20 },
        uOpen: { value: 0 },
        uDissolve: { value: 0 },
        uPower: { value: 1 },
        uAnchor: { value: anchorRest.clone() },
        uHits: { value: hits },
        uStrength: { value: strength }
    };
    const halfWidth = radius * HALF_WIDTH, halfHeight = radius * HALF_HEIGHT, depth = radius * DEPTH;
    const geometry = plateGeometry(halfWidth, halfHeight, depth);
    const material = lightMaterial(VERTEX, FRAGMENT, uniforms);
    const plate = new THREE.Mesh(geometry, material);
    plate.renderOrder = 18;
    plate.position.z = radius * DISTANCE;
    const object = new THREE.Group();
    object.name = 'threedee-shield';
    object.add(plate);
    object.visible = false;

    const aimTarget = new THREE.Quaternion();
    const basis = new THREE.Matrix4();
    const bx = new THREE.Vector3(), by = new THREE.Vector3(), bz = new THREE.Vector3();
    const local = new THREE.Vector3();
    const arm = new THREE.Vector3();
    const place = new THREE.Vector3(0, 0, radius * DISTANCE);
    const touched = new THREE.Vector3();
    let aimed = false;
    let last = 0;
    let clock = 0;
    let next = 0;
    let disposed = false;

    // directionLocal: towards the attacker, in the frame of the parent
    function aim(directionLocal) {
        if (disposed || !directionLocal) return;
        bz.copy(directionLocal);
        if (bz.lengthSq() < 1e-8) return;
        bz.normalize();
        bx.set(0, 1, 0).cross(bz);
        if (bx.lengthSq() < 1e-6) bx.set(1, 0, 0);
        bx.normalize();
        by.crossVectors(bz, bx);
        aimTarget.setFromRotationMatrix(basis.makeBasis(bx, by, bz));
        if (!aimed || !object.visible) object.quaternion.copy(aimTarget);
        aimed = true;
    }

    // direction on the cell pattern for a point in plate space, inside the rim
    function toPattern(point, out) {
        const x = point.x / halfWidth, y = point.y / halfHeight;
        const length = Math.sqrt(x * x + y * y);
        const a = Math.asin(Math.min(length, 0.84) * Math.sin(HALF_ANGLE));
        const k = length > 1e-5 ? Math.sin(a) / length : 0;
        return out.set(x * k, y * k, Math.cos(a));
    }

    // a hit at a world point. Returns the point on the glass under it (reused), for sparks and the end of a shot.
    function hit(pointWorld, power) {
        if (disposed || !pointWorld) return null;
        plate.updateWorldMatrix(true, false);
        local.copy(pointWorld);
        plate.worldToLocal(local);
        toPattern(local, touched);
        hits[next].set(touched.x, touched.y, touched.z, 0);
        strength[next] = Math.max(0.2, Math.min(1.5, power === undefined ? 1 : power));
        next = (next + 1) % MAX_HITS;
        const s = 1 / Math.sin(HALF_ANGLE);
        const sink = (1 - touched.z) / (1 - Math.cos(HALF_ANGLE));
        return plate.localToWorld(touched.set(touched.x * s * halfWidth, touched.y * s * halfHeight, -depth * sink));
    }

    // view: { intensity: 0..1 as S fades the shield, time, anchor?: world position of the shield forearm }
    function update(dt, view) {
        if (disposed) return;
        const data = view || {};
        const intensity = Math.max(0, Math.min(1, data.intensity || 0));
        const step = dt > 0 ? Math.min(dt, 0.1) : 0;
        clock += step;
        uniforms.uTime.value = data.time === undefined ? clock : data.time % 600;
        for (let i = 0; i < MAX_HITS; i++) {
            hits[i].w += step;
            if (hits[i].w > HIT_LIFE) strength[i] = 0;
        }
        if (aimed) object.quaternion.slerp(aimTarget, 1 - Math.exp(-step * 14));
        // rising: the plate unfolds; falling: it breaks up cell by cell
        if (intensity >= last - 1e-5) {
            uniforms.uOpen.value = intensity;
            uniforms.uDissolve.value = 0;
        } else {
            uniforms.uDissolve.value = 1 - intensity;
        }
        last = intensity;
        object.visible = intensity > 0.004;
        if (object.visible && data.anchor) {
            // hold the glass just beyond the forearm, shifted part of the way towards it
            object.updateWorldMatrix(true, false);
            arm.copy(data.anchor);
            object.worldToLocal(arm);
            // the forearm lies behind the middle of the plate (the anchor is its elbow, hence not all the way)
            place.set(Math.max(-0.36, Math.min(0.36, arm.x / radius * 0.8)) * radius,
                Math.max(-0.36, Math.min(0.36, arm.y / radius * 0.9)) * radius,
                Math.max(DISTANCE - 0.08, Math.min(DISTANCE + 0.2, arm.z / radius + 0.2)) * radius);
            if (intensity < 0.3) plate.position.copy(place);
            else plate.position.lerp(place, 1 - Math.exp(-step * 10));
            local.copy(arm).sub(plate.position);
            toPattern(local, uniforms.uAnchor.value);
        }
        if (!object.visible) {
            uniforms.uOpen.value = 0;
            uniforms.uAnchor.value.copy(anchorRest);
        }
    }

    function dispose() {
        if (disposed) return;
        disposed = true;
        if (object.parent) object.parent.remove(object);
        geometry.dispose();
        material.dispose();
    }

    return {
        object, update, aim, hit, dispose,
        // how far in front of the middle of the robot the glass stands
        get reach() { return plate.position.z; }
    };
}
