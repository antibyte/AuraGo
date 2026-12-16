import * as T from 'three';
import { clear } from './world.js';

// Only the selected branch is copied. Geometry and materials stay owned
// by the kit. The pose solver can continue updating its original skeleton.
export function detachedPart({ root, head, limbs }) {
    const joints = [head, limbs[0].upper, limbs[1].upper, limbs[0].thigh, limbs[1].thigh];
    const rotation = new T.Quaternion(), angles = new T.Euler(0, 0, 0, 'YXZ');
    let node, part, state;
    return (a, time, ground, reduced, world) => {
        const id = !reduced && !a.hp && !a.down && a.fall?.fragment;
        const launch = id && a.fall.launch;
        if (part && (!launch || state.life !== a.life || state.at !== launch.at || time < state.time - 0.02)) {
            root.remove(part);
            node.visible = true;
            node = part = state = null;
        }
        if (!launch) return;
        if (!part) {
            node = joints[id - 1];
            part = node.clone(true);
            part.name = 'Detached voxel part';
            node.visible = false;
            const side = id % 2 ? 1 : -1;
            const yaw = Math.atan2(launch.vz, launch.vx) + side * (0.62 + id * 0.092);
            const speed = Math.min(7, 1.65 + Math.hypot(launch.vx, launch.vz) * 0.72);
            // Straighten the copied chain so its resting shape does not
            // depend on which frame the spectator first saw.
            if (id !== 1) for (const child of part.children) child.rotation.set(0, 0, 0);
            part.rotation.set(Math.PI / 2, -yaw, 0, 'YXZ');
            const rest = -new T.Box3().setFromObject(part).min.y + part.position.y;
            root.add(part);
            state = { at: launch.at, time: launch.at, life: a.life, yaw, side, rest,
                x: launch.x, y: launch.y + launch.height * (id === 1 ? 0.86 : id < 4 ? 0.75 : 0.45),
                z: launch.z, vx: speed * Math.cos(yaw), vz: speed * Math.sin(yaw),
                vy: 1.9 + launch.vy * 0.58, spin: 0 };
        }
        const b = state, dt = 1 / 90;
        // Fixed steps keep fast pieces outside thin walls, including on a
        // late observer frame. Recheck the floor when its support is cut.
        while (b.time + dt <= time + 1e-8) {
            const x = b.x + b.vx * dt, z = b.z + b.vz * dt;
            if (!world || clear(world, x, z, b.y - 0.09, 0.105, 0.18)) {
                b.x = x;
                b.z = z;
            } else {
                b.vx *= -0.23;
                b.vz *= -0.23;
            }
            const base = ground(b.x, b.z, b.y) + b.rest;
            b.vy -= 18 * dt;
            b.y += b.vy * dt;
            b.time += dt;
            b.spin += dt * 10 * b.side;
            if (b.y <= base) {
                b.y = base;
                b.vy = b.vy < -1.6 ? -b.vy * 0.23 : 0;
                b.vx *= 0.54;
                b.vz *= 0.54;
                if (!b.vy && Math.abs(b.vx) + Math.abs(b.vz) < 0.03) {
                    b.vx = b.vz = b.spin = 0;
                    b.time = time;
                }
            }
        }
        root.worldToLocal(part.position.set(b.x, b.y, b.z));
        const tumble = Math.min(1, Math.max(0, (b.y - ground(b.x, b.z, b.y) - b.rest) * 2));
        angles.set(Math.PI / 2 + Math.sin(b.spin) * 1.5 * tumble, -b.yaw,
            Math.sin(b.spin * 0.57) * tumble, 'YXZ');
        part.quaternion.copy(root.quaternion).invert().multiply(rotation.setFromEuler(angles));
    };
}
