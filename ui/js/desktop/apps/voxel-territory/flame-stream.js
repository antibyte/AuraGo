import * as T from 'three';

// One draw for all streams. The same clipped centre ray feeds the player,
// following camera and free flight. Keep a hot inner jet inside the rolling tips.
export function flameStreams(scene) {
    const mesh = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial({
        transparent: true, depthWrite: false, opacity: 0.8, toneMapped: false,
    }), 32 * 60);
    mesh.name = 'Flame jets';
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.visible = false;
    scene.add(mesh);
    const pose = new T.Object3D(), tint = new T.Color();
    const jet = new T.Color(0xfff0a3), fire = new T.Color(0xff8c16), ember = new T.Color(0xc23208);
    const nozzle = new T.Vector3(), end = new T.Vector3();
    return (s, reduced, camera, hud, held, units) => {
        let n = 0;
        if (s) for (const a of s.actors) {
            if (!a.jet || !a.hp || a.jet.until < s.time) continue;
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
            const count = reduced ? 32 : 60;
            for (let i = 0; i < count && n < mesh.instanceMatrix.count; i++) {
                const u = (i / count + s.time * 1.94) % 1;
                const f = u * (0.32 + 0.68 * u);
                const d = length * f;
                const core = i % 2, seed = a.id * 83 + i * 2.39;
                const phase = seed + d * 1.53 + 6 * s.time;
                const wobble = (core ? 0.012 : 0.039) * d;
                const side = Math.cos(phase) * wobble;
                const lift = Math.sin(phase) * wobble + 0.16 * f * f;
                const r = Math.min(0.55 * length, 0.075 + d * (core ? 0.038 : 0.063));
                pose.position.lerpVectors(nozzle, end, f);
                pose.position.x -= dz * side;
                pose.position.z += dx * side;
                pose.position.y += lift;
                pose.rotation.set(phase * 0.7, phase, d * 1.4);
                pose.scale.set(r, r * (0.9 + 0.55 * f), r);
                pose.updateMatrix();
                mesh.setMatrixAt(n, pose.matrix);
                tint.copy(core ? jet : fire).lerp(core ? fire : ember, Math.min(1, f * (0.9 + 0.25 * Math.cos(seed))));
                mesh.setColorAt(n++, tint.multiplyScalar(1.7 - 0.58 * f));
            }
        }
        mesh.visible = n > 0;
        mesh.count = n;
        if (n) {
            mesh.instanceMatrix.needsUpdate = true;
            mesh.instanceColor.needsUpdate = true;
        }
    };
}
