import * as T from 'three';
import { Batch } from './scenery.js';
import { aircraft } from './airstrike.js';

// Keep each moving part in one batch cell. The local nose points along +X.
function part(material, build) {
    const b = new Batch(), root = new T.Group();
    build((x, y, z, w, h, d, color) => b.box(x + 10, y + 3, z + 10, w, h, d, color));
    b.finish(root, material);
    for (const mesh of root.children) mesh.position.set(-10, -3, -10);
    return root;
}

function bomber(scene, distant = false) {
    const paint = new T.MeshLambertMaterial({ vertexColors: true });
    // Match the high-altitude haze in gpu-compose.js on the WebGL path.
    // Use world height so the payload fades into the local mist as it falls.
    paint.onBeforeCompile = shader => {
        shader.vertexShader = shader.vertexShader.replace('#include <fog_vertex>', `
            #include <fog_vertex>
            #ifdef USE_FOG
                vFogDepth *= 1.0 - 0.55 * smoothstep(21.0, 34.0, (modelMatrix * vec4(transformed, 1.0)).y);
            #endif
        `);
    };
    const dark = 0x303935, olive = 0x646e50, belly = 0xb5bcb4, stripe = 0xe9dfbd, glass = 0x678e9b;
    const body = part(paint, box => {
        box(0.65, 0, 0, 8.6, 1.26, 1.56, olive);
        box(0.9, -0.65, 0, 7.9, 0.24, 1.36, belly);
        box(0.2, -0.8, 0, 3.5, 0.1, 0.82, dark);
        box(5.36, 0, 0, 0.85, 0.96, 1.22, dark);
        box(5.92, 0, 0, 0.3, 0.6, 0.78, glass);
        box(3.2, 0.86, 0, 2.4, 0.48, 1.31, glass);
        box(3.2, 1.15, 0, 2.2, 0.14, 1.2, olive);
        for (const x of [2.4, 3.58, 4.26]) box(x, 0.86, 0, 0.11, 0.5, 1.36, dark);
        box(-4.81, 0.11, 0, 2.34, 0.92, 1.09, olive);
        box(-6.48, 0.23, 0, 1.17, 0.61, 0.72, dark);
        box(-6.03, 0.38, 0, 1.52, 0.24, 6.12, olive);
        for (const s of [-1, 1]) {
            box(-6.15, 0.86, s * 2.72, 1.32, 1.81, 0.2, dark);
            box(-6.37, 1.96, s * 2.72, 0.89, 0.44, 0.2, olive);
            box(-6.17, 1.34, s * 2.72, 1.35, 0.22, 0.23, stripe);
            for (let i = 0; i < 9; i++) {
                const width = 3.55 - i * 0.21, x = 0.49 - i * 0.12, z = (i + 1.13) * s;
                const color = i === 4 || i === 6 ? stripe : i === 5 ? dark : olive;
                box(x, 0.07 + i * 0.047, z, width, 0.36, 1, color);
                box(x, -0.14 + i * 0.047, z, width - 0.06, 0.1, 1, i < 4 || i > 6 ? belly : color);
            }
            box(1.11, -0.09, s * 3, 3.6, 0.98, 1.04, dark);
            box(1.24, -0.06, s * 3, 3.1, 1.24, 0.8, olive);
            box(2.84, -0.09, s * 3, 0.44, 1.17, 1.17, 0x222925);
            box(3.29, -0.09, s * 3, 0.48, 0.44, 0.44, 0xd69432);
            for (let i = 0; i < 5; i++) box(-i * 0.63, 0.24, s * 0.796, 0.31, 0.33, 0.052, glass);
        }
    });
    const prop = part(paint, box => {
        box(0, 0, 0, 0.1, 3, 0.18, 0x1e2728);
        box(0, 0, 0, 0.1, 0.18, 3, 0x1e2728);
        for (const sign of [-1, 1]) {
            box(0, sign * 1.48, 0, 0.12, 0.21, 0.2, 0xe8a537);
            box(0, 0, sign * 1.48, 0.12, 0.2, 0.21, 0xe8a537);
        }
    });
    const props = [prop, prop.clone()];
    props.forEach((v, i) => { v.position.set(3.16, -0.09, i ? 3 : -3); body.add(v); });
    body.add(part(new T.MeshBasicMaterial({ vertexColors: true }), box => {
        box(-0.45, 0.44, 9.67, 0.24, 0.24, 0.16, 0xff3926);
        box(-0.45, 0.44, -9.67, 0.24, 0.24, 0.16, 0x46ffe0);
    }));
    scene.add(body);
    if (distant) return { body, props };
    const shell = part(paint, box => {
        box(0, 0, 0, 0.41, 1.08, 0.41, dark);
        box(0, -0.61, 0, 0.28, 0.19, 0.28, olive);
        box(0, -0.31, 0, 0.43, 0.1, 0.43, 0xefab3c);
        box(0, 0.54, 0, 0.73, 0.38, 0.11, olive);
        box(0, 0.54, 0, 0.11, 0.38, 0.73, olive);
    });
    const payload = Array.from({ length: 6 }, (_, i) => i ? shell.clone() : shell);
    scene.add(...payload);
    return (f, t, reduced) => {
        body.visible = !!f;
        if (f) {
            const at = aircraft(f, t);
            body.position.set(at.x, at.y, at.z);
            body.rotation.set(0, -Math.atan2(f.dz, f.dx), 0);
            if (!reduced) props.forEach((v, i) => v.rotation.x = t * (i ? -27 : 27));
        }
        for (const [j, obj] of payload.entries()) {
            const b = f?.bombs[j];
            obj.visible = !!b;
            if (!b) continue;
            obj.position.set(b.x, b.y, b.z);
            obj.rotation.set(0, -Math.atan2(b.tz - b.z, b.tx - b.x), Math.max(0, 1.12 - (t - b.drop) * 2.45), 'YXZ');
        }
    };
}

// A quiet formation on the far side of the valley. Derive the entire pass
// from match time so pauses, spectating and frame rate cannot alter tactics.
function patrol(scene, pair, s, t, reduced) {
    const map = s?.index ?? 0;
    const elapsed = t - 32 - map * 3;
    const round = Math.floor(elapsed / 106);
    const phase = round * 7 + map * 3 + (s?.leg || 0);
    const age = (elapsed % 106 - (phase * 11 % 19)) * (reduced ? 0.62 : 1);
    const active = s && elapsed >= 0 && age > 0 && age < 16;
    const count = active ? 1 + (phase % 3 === 0 ? 1 : 0) : 0;
    for (let i = 0; i < Math.max(count, pair.length); i++) {
        const { body, props } = pair[i] ??= bomber(scene, true);
        body.visible = i < count;
        if (!body.visible) continue;
        const direction = phase % 2 ? -1 : 1;
        const cross = phase % 4 < 2;
        const along = direction * ((age - 8) * 20 - i * 10);
        const offset = (phase % 5 < 3 ? 1 : -1) * (75 + i * 9 + (phase % 4) * 3);
        const bank = reduced ? 0 : Math.sin(age * 0.41 - i * 0.18);
        body.position.set(cross ? along : offset, 48 + 1.8 * bank + i * 2, cross ? offset : along);
        body.rotation.set(0.13 * bank, cross ? (direction > 0 ? 0 : Math.PI) : -direction * Math.PI / 2, 0.025, 'YXZ');
        body.scale.setScalar(0.43 * Math.min(1, age / 2, (16 - age) / 2));
        props[0].rotation.x = reduced ? 0 : t * 32;
        props[1].rotation.x = -props[0].rotation.x;
    }
}

export function flyover(scene) {
    const planes = [], pair = [];
    return (s, t, reduced) => {
        const flights = s?.flights;
        patrol(scene, pair, s, t, reduced);
        for (let i = 0; i < Math.max(planes.length, flights?.length || 0); i++) {
            const f = flights?.[i];
            if (f && t >= f.arrival - 5) (planes[i] ??= bomber(scene))(f, t, reduced);
            else planes[i]?.(null, t, reduced);
        }
    };
}
