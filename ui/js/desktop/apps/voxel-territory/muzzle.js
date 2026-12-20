import * as T from 'three';
import { clamp } from './maps.js';

// Derive an attachment from the forward face of each displayed voxel mesh.
// This also covers scaled tool meshes and alternative character kits.
const tips = new WeakMap();
function tip(geometry) {
    if (tips.has(geometry)) return tips.get(geometry);
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const p = geometry.attributes.position;
    const end = geometry.boundingBox.min.z;
    const bounds = new T.Box3(),
        point = new T.Vector3();
    for (let i = 0; i < p.count; i++) {
        point.fromBufferAttribute(p, i);
        if (point.z < end + 0.0001) bounds.expandByPoint(point);
    }
    const center = bounds.getCenter(point);
    tips.set(geometry, center);
    return center;
}

// A solid, stepped incandescent core reads from every angle. The outer
// glow and fading wisps use soft depth-tested quads in the same pass.
function emitters(root, limit, extraHaze = 0) {
    const cells = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial({ toneMapped: false }), limit * 18);
    const halo = new T.InstancedMesh(
        new T.PlaneGeometry(),
        new T.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            vertexShader: `
                varying vec2 coord;
                varying float strength;
                void main() {
                    coord = position.xy * 2.;
                    strength = instanceMatrix[1][1];
                    vec4 p = modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.);
                    p.xy += instanceMatrix[0][0] * position.xy;
                    gl_Position = projectionMatrix * p;
                }`,
            fragmentShader: `
                varying vec2 coord;
                varying float strength;
                void main() {
                    float d = dot(coord,coord);
                    float v = max(0.,1.-d);
                    if (strength > 0.) {
                        gl_FragColor = vec4(1.,.34+.31*v,.036+.12*v,v*v*v*strength);
                    } else {
                        float curl = .78 + .22*sin(coord.x*8.+sin(coord.y*5.));
                        gl_FragColor = vec4(.49,.46,.41,-strength*curl*v*v);
                    }
                    #include <colorspace_fragment>
                }`,
        }),
        limit * 4 + extraHaze,
    );
    cells.frustumCulled = halo.frustumCulled = false;
    cells.count = halo.count = 0;
    cells.name = 'vt-flash-core';
    halo.name = 'vt-flash-haze';
    root.add(cells, halo);
    const matrix = new T.Matrix4(),
        tint = new T.Color(),
        pos = new T.Vector3();
    function cell(x, y, z, w, h, d, r, g, b, pose) {
        matrix.makeScale(w, h, d).setPosition(x, y, -z).premultiply(pose);
        cells.setMatrixAt(cells.count, matrix);
        cells.setColorAt(cells.count++, tint.setRGB(r, g, b));
    }
    function puff(pose, x, y, z, size, strength) {
        pos.set(x, y, -z).applyMatrix4(pose);
        matrix.makeScale(size, strength, 1).setPosition(pos);
        halo.setMatrixAt(halo.count++, matrix);
    }
    function burst(pose, age, seed, size, duration) {
        if (halo.count + 4 > halo.instanceMatrix.count || cells.count + 17 > cells.instanceMatrix.count) return;
        const f = age / duration;
        if (f < 1) {
            const scale = size * (1 - 0.62 * f * f);
            const reach = 0.23 * scale * (1.05 + Math.sin(seed * 4) * 0.17);
            const w = 0.061 * scale;
            cell(0, 0, reach * 0.32, w, w, reach * 0.69, 4, 2.8, 1, pose);
            cell(0, 0, reach * 0.82, w * 0.55, w * 0.55, reach * 0.55, 3.8, 1.16, 0.084, pose);
            for (let k = 0; k < 5; k++) {
                const a = seed + k * 1.257;
                const r = scale * (0.082 + 0.037 * Math.sin(seed + k * 4.12));
                const dx = Math.cos(a) * r,
                    dy = Math.sin(a) * r;
                cell(dx * 0.45, dy * 0.45, reach * 0.34, w * 0.63, w * 0.63, reach * 0.47, 3.5, 1.53, 0.21, pose);
                cell(dx * 0.74, dy * 0.74, reach * 0.57, w * 0.47, w * 0.47, reach * 0.33, 2.9, 0.55, 0.019, pose);
                cell(
                    dx,
                    dy,
                    reach * (0.76 + 0.18 * Math.sin(a)),
                    w * 0.26,
                    w * 0.26,
                    reach * 0.22,
                    1.65,
                    0.2,
                    0.015,
                    pose,
                );
            }
            puff(pose, 0, 0, 0.038, 0.64 * scale, 0.53 * (1 - f));
        }
        // Detached wisps rise as the core recedes. Their origin stays at
        // the last illuminated pose when the character moves on.
        const fade = 1 - age / 0.245;
        for (let i = 0; i < 3; i++)
            puff(
                pose,
                0.046 * Math.sin(seed + i) * (1 - fade),
                age * (0.53 + 0.24 * i),
                0.08 + age * (0.41 + 0.52 * i),
                (0.114 + age * 1.27) * size,
                -0.164 * fade,
            );
    }
    return {
        cells,
        halo,
        burst,
        wisp(origin, age, phase, strength) {
            const x = age * (0.13 + 0.10 * Math.sin(phase + age * 6));
            const y = age * (0.68 + 0.09 * Math.cos(phase));
            const z = age * 0.11 * Math.sin(phase - age * 5);
            matrix.makeScale(0.104 + age * 0.42, -strength * (1 - age / 0.84) ** 2, 1)
                .setPosition(origin.x + x, origin.y + y, origin.z + z);
            halo.setMatrixAt(halo.count++, matrix);
        },
        clear() {
            cells.count = halo.count = 0;
        },
        finish() {
            cells.visible = cells.count > 0;
            halo.visible = halo.count > 0;
            if (cells.visible) cells.instanceMatrix.needsUpdate = cells.instanceColor.needsUpdate = true;
            if (halo.visible) halo.instanceMatrix.needsUpdate = true;
        },
    };
}

// Only accepted match events start an effect. Keep presentation state outside
// snapshots so a spectator switch cannot issue a shot or affect the worker.
export function muzzleEffects(overlay) {
    const world = new T.Group();
    const steam = Array.from({ length: 8 }, () => ({ origin: new T.Vector3(), birth: -1 }));
    const field = emitters(world, 16, steam.length),
        hud = emitters(overlay, 1);
    const spill = new T.PointLight(0xffa143, 0, 3.2, 1.5);
    world.add(spill);
    const live = new Map(),
        pos = new T.Vector3(),
        rotation = new T.Quaternion();
    const unit = new T.Vector3(1, 1, 1);
    let time = -1,
        index,
        leg,
        closest = Infinity;
    function begin(s, events, disabled, barrel) {
        field.clear();
        hud.clear();
        spill.intensity = 0;
        closest = Infinity;
        const reset = disabled || s.index !== index || s.leg !== leg || s.time < time;
        if (reset) live.clear();
        index = s.index;
        leg = s.leg;
        time = s.time;
        // Cooling belongs to the gun, even when the shooter lets go. Detach
        // each wisp in world space so turning the barrel leaves a rising trail.
        const vent = !disabled && barrel && !s.gun?.broken && s.gun?.cool > 0;
        if (reset || !vent) for (const w of steam) w.birth = -1;
        if (disabled) return;
        if (vent) {
            const elapsed = 5 - s.gun.cool;
            const tick = Math.floor(elapsed / 0.11);
            const current = steam[tick % steam.length];
            if (current.birth !== tick) {
                barrel.updateWorldMatrix(true, false);
                current.origin.copy(tip(barrel.geometry)).applyMatrix4(barrel.matrixWorld);
                current.birth = tick;
            }
            for (const w of steam) {
                const age = elapsed - w.birth * 0.11;
                if (w.birth >= 0 && age >= 0 && age < 0.84)
                    field.wisp(w.origin, age, w.birth * 2.4, 0.34 * (s.gun.cool / 5) ** 0.8);
            }
        }
        for (const [id, entry] of live) if (time - entry.start >= 0.245) live.delete(id);
        for (const e of events) {
            let slot;
            if (e.type === 'shot' && (e.slot === 2 || e.slot === 3)) slot = e.slot;
            if (e.type === 'launch') slot = e.code === 'launcher' ? 5 : e.code === 'mortar' ? 6 : 0;
            if (!slot || time - e.time > 0.23) continue;
            const prev = live.get(e.id);
            if (prev && prev.when >= e.time) continue;
            live.set(e.id, {
                slot,
                when: e.time,
                start: time - clamp(time - e.time, 0, 0.018),
                seed: (e.id + e.time * 17.1) * 2.71,
                duration: slot >= 5 ? 0.094 : 0.067,
                pose: prev?.pose ?? new T.Matrix4(),
                local: null,
            });
        }
    }
    function present(a) {
        const e = live.get(a.id);
        // The worker immediately switches back to the primary after a launch.
        // Keep the outgoing model on screen for the visual follow-through.
        return e?.slot === 5 && a.slot === 3 && a.role === 0 && time - e.start < 0.16
            ? { ...a, slot: 5, shot: e.when }
            : a;
    }
    function draw(a, node, camera, handLight, scoped = false) {
        const e = live.get(a.id);
        if (!e) return;
        if (!node || !a.hp || a.climbing || a.slot !== e.slot) {
            live.delete(a.id);
            return;
        }
        const local = !!handLight,
            age = time - e.start;
        const size = e.slot >= 5 ? 1.49 : e.slot === 2 ? 0.69 : a.role === 0 ? 1.07 : a.role === 4 ? 0.87 : 0.94;
        if (age < e.duration || local !== e.local) {
            // Scoped weapons animate an opaque receiver and translucent glass
            // on one pivot. The receiver can also swap to a pistol mid-pose.
            const barrel = node.isMesh ? node : node.children.find(part => part.isMesh && !part.material.transparent);
            if (!barrel?.geometry?.attributes?.position?.count) {
                live.delete(a.id);
                return;
            }
            barrel.updateWorldMatrix(true, false);
            pos.copy(tip(barrel.geometry)).applyMatrix4(barrel.matrixWorld);
            barrel.getWorldQuaternion(rotation);
            e.pose.compose(pos, rotation, unit);
            e.local = local;
        }
        if (age < e.duration) {
            const power = size * (1 - age / e.duration);
            if (local) {
                handLight.position.copy(pos);
                handLight.intensity += 0.91 * power;
                // The hands are rendered by their own camera. Only the light
                // reaches into the room from that first-person layer.
                pos.set(0.13, -0.12, -0.49).applyQuaternion(camera.quaternion).add(camera.position);
            }
            const distance = pos.distanceToSquared(camera.position);
            if (distance < closest && distance < 625) {
                closest = distance;
                spill.position.copy(pos);
                spill.intensity = power * (e.slot === 2 ? 1.43 : 3.12);
            }
        }
        if (!scoped && node.visible) (local ? hud : field).burst(e.pose, age, e.seed, size, e.duration);
    }
    return {
        world,
        begin,
        draw,
        present,
        finish() {
            field.finish();
            hud.finish();
        },
    };
}
