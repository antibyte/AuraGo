// ThreeDee robots: the face on the visor glass. The glass stays a glossy dielectric (its reflections are the
// renderer's), the eyes are signed distance shapes added as light from a plane slightly behind the glass.

import * as THREE from 'three';

export const FACES = ['neutral', 'blink', 'happy', 'angry', 'surprised', 'hurt', 'thinking', 'sleepy', 'lock', 'laugh', 'sad'];

// per face: width, height, lift, slant (+ lowers the inner corner), top lid, lower cheek, arc, cross, dots, reticle, spacing
const SHAPE = 11;
const FACE_SHAPES = {
    white: {
        neutral: [0.120, 0.185, 0.000, 0.00, 0.00, 0.00, 0, 0, 0, 0, 1.00],
        blink: [0.135, 0.016, -0.010, 0.00, 0.00, 0.00, 0, 0, 0, 0, 1.00],
        happy: [0.150, 0.130, 0.010, 0.00, 0.00, 0.00, 1, 0, 0, 0, 1.00],
        angry: [0.140, 0.140, -0.010, 0.42, 0.34, 0.00, 0, 0, 0, 0, 0.96],
        surprised: [0.155, 0.215, 0.010, 0.00, 0.00, 0.00, 0, 0, 0, 0, 1.06],
        hurt: [0.140, 0.140, 0.000, 0.00, 0.00, 0.00, 0, 1, 0, 0, 1.00],
        thinking: [0.110, 0.110, 0.020, 0.00, 0.00, 0.00, 0, 0, 1, 0, 1.00],
        sleepy: [0.130, 0.170, -0.045, -0.10, 0.62, 0.00, 0, 0, 0, 0, 1.00],
        lock: [0.105, 0.105, 0.000, 0.14, 0.16, 0.12, 0, 0, 0, 1, 1.00],
        laugh: [0.198, 0.175, 0.000, 0.00, 0.00, 0.00, 1, 0, 0, 0, 1.02],
        sad: [0.125, 0.160, -0.040, -0.34, 0.32, 0.00, 0, 0, 0, 0, 1.00]
    },
    red: {
        neutral: [0.170, 0.135, 0.000, 0.44, 0.34, 0.00, 0, 0, 0, 0, 1.00],
        blink: [0.170, 0.016, -0.020, 0.30, 0.00, 0.00, 0, 0, 0, 0, 1.00],
        happy: [0.160, 0.120, 0.010, 0.22, 0.00, 0.00, 1, 0, 0, 0, 1.00],
        angry: [0.180, 0.135, -0.010, 0.66, 0.46, 0.00, 0, 0, 0, 0, 0.94],
        surprised: [0.160, 0.170, 0.010, 0.12, 0.06, 0.00, 0, 0, 0, 0, 1.04],
        hurt: [0.145, 0.145, 0.000, 0.00, 0.00, 0.00, 0, 1, 0, 0, 1.00],
        thinking: [0.110, 0.110, 0.020, 0.00, 0.00, 0.00, 0, 0, 1, 0, 1.00],
        sleepy: [0.165, 0.150, -0.045, 0.08, 0.66, 0.00, 0, 0, 0, 0, 1.00],
        lock: [0.140, 0.095, 0.000, 0.52, 0.34, 0.14, 0, 0, 0, 1, 1.00],
        laugh: [0.205, 0.165, 0.000, 0.20, 0.00, 0.00, 1, 0, 0, 0, 1.02],
        sad: [0.160, 0.140, -0.040, -0.30, 0.36, 0.00, 0, 0, 0, 0, 1.00]
    }
};

const EYE_GLSL = `
uniform float uShape[11];
uniform vec3 uEyeColor;
uniform vec3 uCoreColor;
uniform float uAspect;
uniform vec2 uFlip;
uniform vec2 uGaze;
uniform float uTime;
uniform float uGlow;
uniform float uLid;
uniform float uDissolve;
varying vec2 vVisorUv;

float tdBox(vec2 p, vec2 b) {
    vec2 d = abs(p) - b;
    return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}
// Iterative distance: stays correct for the very flat ellipses of closed eyes, where the usual estimate
// collapses and would smear the glow across the whole visor.
float tdEllipse(vec2 p, vec2 ab) {
    vec2 q = abs(p);
    vec2 t = vec2(0.7071);
    for (int i = 0; i < 3; i++) {
        vec2 e = vec2((ab.x * ab.x - ab.y * ab.y) * t.x * t.x * t.x / ab.x, (ab.y * ab.y - ab.x * ab.x) * t.y * t.y * t.y / ab.y);
        vec2 w = q - e;
        t = clamp((w * (length(ab * t - e) / max(length(w), 1e-6)) + e) / ab, 0.0, 1.0);
        t /= max(length(t), 1e-6);
    }
    float d = length(q - ab * t);
    return length(p / ab) > 1.0 ? d : -d;
}
// intersection of two shapes with a distance that stays true at the corners, so that the glow has no wedges
float tdCut(float a, float b) {
    return length(max(vec2(a, b), 0.0)) + min(max(a, b), 0.0);
}
// one eye, p in visor heights around the eye centre, side +1 right of the picture
float tdEye(vec2 p, float side) {
    float w = uShape[0];
    float h = max(uShape[1] * uLid, 0.012);
    float d = tdEllipse(p, vec2(w, h));
    // top lid: a slanted cut, lower at the inner corner for positive slant
    float slant = uShape[3];
    vec2 n = normalize(vec2(side * -slant, 1.0));
    float lid = dot(p, n) - h * (1.0 - 2.0 * uShape[4]);
    if (uShape[4] > 0.001 || abs(slant) > 0.001) d = tdCut(d, lid);
    if (uShape[5] > 0.001) d = tdCut(d, -(p.y + h * (1.0 - 2.0 * uShape[5])));
    // happy arc with round ends
    if (uShape[6] > 0.001) {
        float r = w * 0.76;
        vec2 q = vec2(abs(p.x), p.y / max(uLid, 0.3) + r * 0.55);
        vec2 sc = vec2(0.978, 0.208);
        float arc = (sc.y * q.x > sc.x * q.y ? length(q - sc * r) : abs(length(q) - r)) - 0.033;
        d = mix(d, arc, uShape[6]);
    }
    if (uShape[7] > 0.001) {
        vec2 q = abs(mat2(0.7071, -0.7071, 0.7071, 0.7071) * p);
        float cross1 = min(tdBox(q, vec2(w * 1.05, 0.022)), tdBox(q, vec2(0.022, w * 1.05))) - 0.008;
        d = mix(d, cross1, uShape[7]);
    }
    return d;
}
vec3 tdFace(vec2 uv) {
    vec2 p = (uv - 0.5) * vec2(uAspect, 1.0);
    vec2 gaze = uGaze * vec2(0.09, 0.07);
    float spacing = 0.245 * min(uAspect, 1.75) * 0.78 * uShape[10];
    vec2 c = vec2(0.0, uShape[2]) + gaze;
    float side = p.x - c.x < 0.0 ? -1.0 : 1.0;
    vec2 e = p - c - vec2(side * spacing, 0.0);
    float d = tdEye(e, side);
    float dots = uShape[8];
    if (dots > 0.001) {
        float dd = 1e3;
        float amp = 0.0;
        for (int i = 0; i < 3; i++) {
            float k = float(i);
            float wave = pow(0.5 + 0.5 * sin(uTime * 6.5 - k * 1.25), 2.0);
            float di = length(p - vec2((k - 1.0) * 0.27, -0.01 + wave * 0.11)) - (0.052 + wave * 0.022);
            dd = min(dd, di);
            amp = max(amp, wave);
        }
        d = mix(d, dd, dots);
    }
    float reticle = uShape[9];
    float extra = 0.0;
    if (reticle > 0.001) {
        vec2 q = p - c - vec2(side * spacing, 0.0);
        float rr = max(uShape[0], uShape[1]) * 1.42 + 0.022;
        float ang = atan(q.y, q.x) + uTime * 1.8 * side;
        float ring = abs(length(q) - rr) - 0.008;
        ring = max(ring, -(abs(sin(ang * 2.0)) - 0.35) * 0.1);
        float tick = min(tdBox(vec2(abs(q.x) - rr - 0.018, q.y), vec2(0.018, 0.007)),
            tdBox(vec2(q.x, abs(q.y) - rr - 0.028), vec2(0.007, 0.028)));
        extra = min(ring, tick);
    }
    float aa = max(fwidth(p.y), 1e-4);
    float core = 1.0 - smoothstep(-aa, aa, d);
    float inner = smoothstep(0.0, -0.075, d);
    float halo = exp(-max(d, 0.0) * 24.0) * 0.20 + exp(-max(d, 0.0) * 7.0) * 0.045;
    vec3 col = mix(uEyeColor, uCoreColor, inner * 0.6) * core * 1.0 + uEyeColor * halo * (1.0 - core * 0.9);
    if (reticle > 0.001) {
        float line = 1.0 - smoothstep(-aa, aa, extra);
        col += uEyeColor * (line * 0.8 + exp(-max(extra, 0.0) * 55.0) * 0.12) * reticle * (1.0 - core);
    }
    // scan lines fade out before they could alias on a small visor
    float lines = 46.0;
    float fade = 1.0 - smoothstep(0.18, 0.42, aa * lines);
    col *= 1.0 - fade * 0.20 * (0.5 + 0.5 * cos((uv.y + uTime * 0.012) * lines * 6.2831853));
    // dim screen glow and the pixel rows of the display behind the glass
    col += uEyeColor * 0.006 * (1.0 + fade * 0.6 * cos(uv.y * lines * 6.2831853)) * exp(-dot(p, p) * 2.2);
    return col * uGlow;
}
`;

function measureVisor(mesh) {
    const g = mesh.geometry;
    const pos = g.attributes.position;
    const uv = g.attributes.uv;
    const result = { aspect: 1.7, flipU: 0, flipV: 0 };
    if (!uv) return result;
    const index = g.index;
    const count = index ? index.count : pos.count;
    const q = mesh.userData.toModel || new THREE.Quaternion();
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    const du = new THREE.Vector3();
    const dv = new THREE.Vector3();
    let lengthU = 0;
    let lengthV = 0;
    let signU = 0;
    let signV = 0;
    let total = 0;
    for (let i = 0; i + 2 < count; i += 3) {
        const i0 = index ? index.getX(i) : i;
        const i1 = index ? index.getX(i + 1) : i + 1;
        const i2 = index ? index.getX(i + 2) : i + 2;
        a.fromBufferAttribute(pos, i0);
        b.fromBufferAttribute(pos, i1);
        c.fromBufferAttribute(pos, i2);
        e1.subVectors(b, a);
        e2.subVectors(c, a);
        const u1 = uv.getX(i1) - uv.getX(i0);
        const v1 = uv.getY(i1) - uv.getY(i0);
        const u2 = uv.getX(i2) - uv.getX(i0);
        const v2 = uv.getY(i2) - uv.getY(i0);
        const det = u1 * v2 - u2 * v1;
        if (Math.abs(det) < 1e-10) continue;
        const area = du.crossVectors(e1, e2).length();
        du.set((e1.x * v2 - e2.x * v1) / det, (e1.y * v2 - e2.y * v1) / det, (e1.z * v2 - e2.z * v1) / det).applyQuaternion(q);
        dv.set((e2.x * u1 - e1.x * u2) / det, (e2.y * u1 - e1.y * u2) / det, (e2.z * u1 - e1.z * u2) / det).applyQuaternion(q);
        lengthU += du.length() * area;
        lengthV += dv.length() * area;
        signU += Math.sign(du.x) * area;
        signV += Math.sign(dv.y) * area;
        total += area;
    }
    if (total > 0 && lengthV > 0) {
        result.aspect = lengthU / lengthV;
        result.flipU = signU < 0 ? 1 : 0;
        result.flipV = signV < 0 ? 1 : 0;
    }
    return result;
}

// palette: { id: 'white' | 'red', color, core, random }; all optional
export function createVisor(mesh, palette = {}) {
    if (mesh.userData.visorController) return mesh.userData.visorController;
    const kind = palette.id === 'red' ? 'red' : 'white';
    const random = palette.random || Math.random;
    const shapes = FACE_SHAPES[kind];
    const measured = measureVisor(mesh);
    const dissolve = mesh.userData.dissolve;
    const current = new Float64Array(shapes.neutral);
    const uniforms = {
        uShape: { value: new Float32Array(shapes.neutral) },
        uEyeColor: { value: new THREE.Color(palette.color !== undefined ? palette.color : (kind === 'red' ? 0xff2a1c : 0x23e2ff)) },
        uCoreColor: { value: new THREE.Color(palette.core !== undefined ? palette.core : (kind === 'red' ? 0xffb070 : 0xd8fdff)) },
        uAspect: { value: measured.aspect },
        uFlip: { value: new THREE.Vector2(measured.flipU, measured.flipV) },
        uGaze: { value: new THREE.Vector2() },
        uTime: { value: 0 },
        uGlow: { value: 1.9 },
        uLid: { value: 1 },
        uDissolve: dissolve ? dissolve.uDissolve : { value: 0 }
    };
    const material = new THREE.MeshPhysicalMaterial({
        color: 0x020305, roughness: 0.07, metalness: 0.0, clearcoat: 1.0, clearcoatRoughness: 0.03,
        envMapIntensity: 1.25
    });
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec2 vVisorUv;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvVisorUv = uv;');
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\n' + EYE_GLSL)
            .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
    vec2 tdUv = mix(vVisorUv, 1.0 - vVisorUv, uFlip);
    // parallax: the display sits a little behind the glass
    vec3 tdQ0 = dFdx(vViewPosition), tdQ1 = dFdy(vViewPosition);
    vec2 tdS0 = dFdx(tdUv), tdS1 = dFdy(tdUv);
    float tdDet = tdS0.x * tdS1.y - tdS1.x * tdS0.y;
    if (abs(tdDet) > 1e-12) {
        vec3 tdT = normalize((-tdQ0 * tdS1.y + tdQ1 * tdS0.y) * sign(tdDet));
        vec3 tdB = normalize((-tdQ1 * tdS0.x + tdQ0 * tdS1.x) * sign(tdDet));
        vec3 tdV = normalize(vViewPosition);
        float tdFacing = max(abs(dot(tdV, normal)), 0.45);
        tdUv -= vec2(dot(tdV, tdT) / uAspect, dot(tdV, tdB)) * (0.035 / tdFacing);
    }
    float tdOn = 1.0 - smoothstep(0.2, 0.55, uDissolve);
    if (uDissolve > 0.55) discard;
    totalEmissiveRadiance += tdFace(tdUv) * tdOn;
}`);
    };
    material.customProgramCacheKey = () => 'tdVisor2';
    const original = mesh.material;
    mesh.material = material;

    let face = 'neutral';
    let target = shapes.neutral;
    let time = 0;
    let switchAt = -10;
    let nextBlink = 1.2 + random() * 3;
    let blinkAt = -10;
    let gazeX = 0;
    let gazeY = 0;
    let disposed = false;

    const controller = {
        material,
        get face() { return face; },
        set(name) {
            if (name === face || !shapes[name]) return;
            // eyes close briefly when the kind of drawing changes
            const next = shapes[name];
            if (next[6] !== target[6] || next[7] !== target[7] || next[8] !== target[8]) switchAt = time;
            face = name;
            target = next;
        },
        // look: { x, y } in -1..1, x positive towards the robot's left
        update(dt, look) {
            const step = Math.min(Math.max(dt, 0), 0.25);
            time += step;
            uniforms.uTime.value = time % 3600;
            const k = 1 - Math.exp(-step * 18);
            for (let i = 0; i < SHAPE; i++) {
                current[i] += (target[i] - current[i]) * k;
                uniforms.uShape.value[i] = current[i];
            }
            const g = 1 - Math.exp(-step * 12);
            gazeX += ((look ? look.x : 0) - gazeX) * g;
            gazeY += ((look ? look.y : 0) - gazeY) * g;
            uniforms.uGaze.value.set(gazeX, gazeY);
            if (time >= nextBlink) {
                blinkAt = nextBlink;
                // sometimes a double blink
                nextBlink += random() < 0.18 ? 0.28 : 2.0 + random() * 4.2;
            }
            let lid = 1;
            const sinceBlink = time - blinkAt;
            if (sinceBlink < 0.15 && face !== 'hurt' && face !== 'thinking' && face !== 'blink') {
                lid = Math.min(1, Math.abs(sinceBlink - 0.07) / 0.07);
            }
            const sinceSwitch = time - switchAt;
            if (sinceSwitch < 0.16) lid = Math.min(lid, Math.abs(sinceSwitch - 0.05) / 0.11);
            uniforms.uLid.value = Math.max(0.05, lid);
        },
        dispose() {
            if (disposed) return;
            disposed = true;
            material.dispose();
            mesh.material = original;
            delete mesh.userData.visorController;
        }
    };
    mesh.userData.visorController = controller;
    return controller;
}
