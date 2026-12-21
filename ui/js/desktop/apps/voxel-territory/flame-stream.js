import * as T from 'three';
import { volumeMaterial } from './plumes.js';
import { jetVertex, jetFragment } from './flame-shader.js';
import { flameRange } from './flamethrower.js';

// Keep wisps in world space when a soldier sweeps the muzzle or stops firing.
// They are cosmetic, separate from the smoke screens used by bot vision.
function exhaust(scene, geometry, field, ultra, haze) {
    const pool = [], next = new Float64Array(32), matrix = new T.Matrix4();
    const layers = 3, limit = ultra ? 16 : 8;
    let last = -1;
    function create() {
        const mat = volumeMaterial(scene, field, ultra, haze, { DRIFT: 1, INTERVALS: layers, SAMPLES: 2 });
        mat.uniforms.tint = { value: new T.Color() };
        mat.uniforms.axis.value.set(0.36, 0.04);
        const mesh = new T.InstancedMesh(geometry, mat, layers);
        mesh.name = 'Flame smoke';
        mesh.renderOrder = 5;
        mesh.frustumCulled = false;
        mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
        scene.add(mesh);
        const puff = { mesh, origin: new T.Vector3(), born: -1 };
        pool.push(puff);
        return puff;
    }
    function update(time) {
        if (time < 0 || time < last) {
            for (const p of pool) p.mesh.visible = false;
            next.fill(0);
        }
        last = time;
        for (const p of pool) {
            const m = p.mesh;
            if (!m.visible) continue;
            const age = time - p.born;
            if (age >= 1.25) {
                m.visible = false;
                continue;
            }
            const u = m.material.uniforms;
            u.age.value = u.clock.value = age;
            const glow = Math.exp(-age * 9);
            u.tint.value.setRGB(0.067 + 1.46 * glow, 0.063 + 0.31 * glow, 0.061 + 0.049 * glow);
            u.opacity.value = 1.56 * Math.min(1, age * 9) * (1 - age / 1.25) ** 1.5;
            m.position.copy(p.origin);
            m.position.y += age * (1.13 + 0.38 * age);
            m.position.x += age * 0.28;
            const r = p.radius + 0.48 * age;
            matrix.makeScale(r, r * (0.82 + age * 0.43), r);
            for (let i = 0; i < layers; i++) m.setMatrixAt(i, matrix);
            m.count = layers;
            m.instanceMatrix.needsUpdate = true;
        }
    }
    function emit(id, time, nozzle, delta, span) {
        if (time < next[id] || span < 0.2) return;
        next[id] = time + (ultra ? 0.26 : 0.39);
        const p = pool.find(p => !p.mesh.visible) ?? (pool.length < limit ? create() : null);
        if (!p) return;
        const seed = id * 3.78 + time * 5.9;
        p.born = time;
        p.radius = 0.36 + 0.096 * span;
        p.origin.copy(nozzle).addScaledVector(delta, 0.75 + 0.125 * Math.sin(seed));
        p.origin.y += p.radius * 0.61;
        p.mesh.material.uniforms.seed.value.set(Math.sin(seed), Math.cos(seed), Math.sin(seed * 2));
        p.mesh.material.uniforms.opacity.value = 0;
        p.mesh.count = 0;
        p.mesh.position.copy(p.origin);
        p.mesh.visible = true;
    }
    return { update, emit };
}

// Back faces of the tapered volume bound the WebGL ray intervals. WebGPU
// consumes the same nozzle frames as one analytic volume per soldier.
export function flameStreams(scene, field, ultra) {
    const haze = scene.fog?.color ?? new T.Color();
    const layers = ultra ? 6 : 4;
    const geometry = new T.BoxGeometry(2, 2, 2);
    const mat = volumeMaterial(scene, field, ultra, haze, { JET: 1, INTERVALS: layers, SAMPLES: ultra ? 5 : 4 });
    mat.vertexShader = jetVertex;
    mat.fragmentShader = jetFragment;
    const mesh = new T.InstancedMesh(geometry, mat, 32 * layers);
    mesh.name = 'Flame jets';
    mesh.renderOrder = 6;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.visible = false;
    scene.add(mesh);
    const smoke = exhaust(scene, geometry, field, ultra, haze);
    const matrix = new T.Matrix4(), state = new T.Color();
    const nozzle = new T.Vector3(), end = new T.Vector3(), aim = new T.Vector3();
    const delta = new T.Vector3(), right = new T.Vector3(), up = new T.Vector3();
    return (s, reduced, camera, hud, held, units) => {
        let n = 0;
        smoke.update(s && !reduced ? s.time : -1);
        if (s) for (const a of s.actors) {
            if (!a.jet || !a.hp || a.jet.until < s.time || !(a.jet.length > 0)) continue;
            if (n >= mesh.instanceMatrix.count) break;
            const own = !s.camera && a.id === s.player;
            const length = a.jet.length;
            const c = Math.cos(a.pitch), dx = Math.cos(a.yaw), dz = Math.sin(a.yaw), dy = Math.sin(a.pitch);
            const eye = a.y + a.height * 0.9;
            end.set(a.x + dx * c * length, eye + dy * length, a.z + dz * c * length);
            if (own && held) {
                // Project the actual animated nozzle from the weapon FOV into
                // the world camera. The far end stays on the clipped shot ray.
                held.localToWorld(nozzle.set(0, 0.02, -0.728));
                const ratio = Math.tan(camera.fov * Math.PI / 360) / Math.tan(hud.fov * Math.PI / 360);
                nozzle.x *= ratio;
                nozzle.y *= ratio;
                camera.localToWorld(nozzle);
            } else if (units[a.id]?.prop.visible) {
                units[a.id].prop.localToWorld(nozzle.set(0, -0.024, -0.637));
            } else {
                nozzle.set(a.x + dx * c * 0.76, eye + dy * 0.76 - 0.14, a.z + dz * c * 0.76);
            }
            aim.set(dx * c, dy, dz * c);
            delta.subVectors(end, nozzle);
            if (delta.dot(aim) < 0.025) continue;
            right.set(delta.z, 0, -delta.x);
            if (right.lengthSq() < 1e-8) right.set(1, 0, 0);
            right.normalize();
            up.crossVectors(delta, right).normalize();
            matrix.makeBasis(right, up, delta).setPosition(nozzle);
            state.setRGB((reduced ? 0 : s.time) + 0.873 * a.id, length < flameRange - 0.01 ? 1 : 0, 1);
            for (let i = 0; i < layers; i++) {
                mesh.setMatrixAt(n, matrix);
                mesh.setColorAt(n++, state);
            }
            if (!reduced) smoke.emit(a.id, s.time, nozzle, delta, delta.length());
        }
        mesh.visible = n > 0;
        mesh.count = n;
        if (n) {
            mesh.instanceMatrix.needsUpdate = true;
            mesh.instanceColor.needsUpdate = true;
        }
    };
}
