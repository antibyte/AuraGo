import * as T from 'three';
import { applyFinish } from './surface-light.js';
import { Gunmetal } from './surface-materials.js';
import { Batch } from './scenery.js';

// Match both arm poses to the moving butterfly grips. Aim pivots about
// the shooter's line of sight, with the pintle sliding below the receiver.
function gunPose(a, time, reduced) {
    const recoil = reduced || !Number.isFinite(a?.shot) ? 0 : Math.max(0, 1 - Math.abs(time - a.shot) * 14) * 0.032;
    const elevation = 0.84 * Math.tan(a?.pitch || 0);
    return { recoil, elevation };
}

export function gunGrip(v, a, sign, time, reduced) {
    const { recoil, elevation } = gunPose(a, time, reduced);
    const c = Math.cos(a.pitch), s = Math.sin(a.pitch);
    return v.set(0.19 * sign, 1.342 + elevation - 0.055 * c - 0.371 * s,
        -0.84 + recoil + 0.371 * c - 0.055 * s);
}

// A shared pivot for the sights, barrel, ammunition feed and world muzzle.
export function mountedWeapon(scene, world) {
    if (!world.pedestal) return () => null;
    const root = new T.Group(), pivot = new T.Group();
    root.name = 'Heavy MG';
    scene.add(root);
    root.add(pivot);
    const { receiver: steel, edge, barrel: black } = Gunmetal;
    const olive = 0x626044;
    function build(group, draw) {
        const batch = new Batch();
        draw((x, y, z, ...p) => batch.box(x + 4, y, z + 4, ...p));
        const material = new T.MeshLambertMaterial({ vertexColors: true, emissive: 0x101212 });
        material.onBeforeCompile = applyFinish;
        batch.finish(group, material);
        const mesh = group.children.at(-1);
        mesh.geometry.translate(-4, 0, -4);
        return mesh;
    }
    build(root, box => {
        box(0, 0.1, 0, 0.42, 0.2, 0.42, black);
        box(0, 0.53, 0, 0.21, 0.91, 0.21, steel);
        for (const y of [0.26, 0.74, 0.92]) box(0, y, 0, 0.285, 0.09, 0.285, olive);
        for (const x of [-1, 1]) for (const z of [-1, 1]) {
            for (let i = 0; i < 9; i++) {
                const u = 0.085 + i * 0.038;
                box(x * u, 0.68 - i * 0.071, z * u, 0.094, 0.104, 0.094, i < 2 ? edge : steel);
            }
            box(x * 0.39, 0.05, z * 0.39, 0.17, 0.1, 0.17, black);
        }
    });
    const mount = build(root, box => box(0, 1.21, 0, 0.15, 0.56, 0.15, edge));
    const weapon = build(pivot, box => {
        box(0, -0.02, 0, 0.225, 0.208, 0.78, steel);
        box(0, 0.093, 0, 0.203, 0.044, 0.58, black);
        box(0, 0.119, 0, 0.175, 0.014, 0.42, edge);
        box(0, 0, -0.84, 0.074, 0.074, 1.06, black);
        for (let i = 0; i < 11; i++) {
            box(0, 0, -0.406 - i * 0.063, 0.104, 0.104, 0.034, i % 5 ? steel : edge);
        }
        box(0, 0, -1.32, 0.108, 0.108, 0.151, steel);
        box(0, 0, -1.405, 0.072, 0.072, 0.029, black);
        // Paired butterfly grips, iron sights and cheek shields.
        for (const side of [-1, 1]) {
            box(side * 0.147, -0.019, 0.343, 0.116, 0.064, 0.06, edge);
            box(side * 0.19, -0.054, 0.371, 0.057, 0.172, 0.061, 0x563925);
            box(side * 0.058, 0.146, 0.145, 0.023, 0.076, 0.038, steel);
            box(side * 0.253, -0.126, -0.32, 0.304, 0.41, 0.047, olive);
            box(side * 0.289, 0.121, -0.32, 0.235, 0.106, 0.047, olive);
            for (const y of [-0.29, 0.12]) box(side * 0.366, y, -0.29, 0.028, 0.028, 0.02, edge);
        }
        box(0, 0.108, -0.98, 0.019, 0.136, 0.02, black);
        box(-0.334, -0.16, 0, 0.24, 0.28, 0.33, olive);
        box(-0.334, -0.013, 0, 0.256, 0.033, 0.347, steel);
        for (let i = 0; i < 8; i++) {
            const y = 0.048 + Math.sin(i / 7 * Math.PI) * 0.047;
            box(-0.114 - i * 0.033, y, 0, 0.027, 0.027, 0.16, 0xd1a34b);
            box(-0.114 - i * 0.033, y, -0.086, 0.018, 0.018, 0.033, 0x955121);
            box(-0.114 - i * 0.033, y, 0.009, 0.033, 0.032, 0.043, black);
        }
    });
    const jacket = build(pivot, box => box(0, 0, -0.72, 0.082, 0.082, 0.67, black));
    const [x, z, yaw, y = 0] = world.site.emplacement;
    return (s, menu, reduced) => {
        const m = s.gun ?? { x, z, yaw, y, pitch: 0, heat: 0 };
        const pedestal = world.pedestal;
        root.visible = menu || !!s.gun;
        pedestal.gone = !root.visible;
        pedestal.h = m.broken ? Math.min(1.02, pedestal.intact) : pedestal.intact;
        pedestal.y = m.y;
        root.position.set(x, m.y, z);
        const actor = s.actors?.[m.user];
        // Playback interpolates bot poses between worker ticks. Drive the
        // barrel from the very same pose as the hands and spectator camera.
        const sight = actor?.mounted && !actor.human ? actor : m;
        const { recoil, elevation } = gunPose(actor, s.time, reduced);
        const dy = m.broken ? 0 : actor ? actor.y - m.y + elevation : 0.84 * Math.tan(m.pitch);
        mount.visible = !m.broken;
        mount.scale.y = 0.94 + dy * 1.65;
        mount.position.y = 0.93 * (1 - mount.scale.y);
        pivot.position.set(-Math.cos(sight.yaw) * recoil, m.broken ? 0.927 : 1.342 + dy,
            -Math.sin(sight.yaw) * recoil);
        pivot.rotation.set(m.broken ? -0.62 : sight.pitch, -sight.yaw - Math.PI / 2, m.broken ? 0.83 : 0, 'YXZ');
        jacket.material.emissive.setRGB(0.01 + m.heat ** 3 * 1.75, 0.011 + m.heat ** 4 * 0.095, 0.012);
        weapon.material.color.setHex(m.broken ? 0x524944 : 0xffffff);
        return weapon;
    };
}
