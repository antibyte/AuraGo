import * as T from 'three';
import { clamp } from './maps.js';

// One world-space mesh for every view. Only the owner's first few metres
// have parallax. Simulation, impact and the far end of the trail are shared.
export function projectileView(pool) {
    const hull = pool(224), flare = pool(448, true);
    hull.name = 'Launcher projectiles';
    flare.name = 'Launcher trails';
    const body = new T.Object3D(), tint = new T.Color();
    const along = new T.Vector3(), right = new T.Vector3(), up = new T.Vector3();
    const basis = new T.Matrix4(), at = new T.Vector3(), back = new T.Vector3();
    const tails = [];
    function part(mesh, offset, side, height, w, h, d, ink) {
        if (mesh.count === mesh.instanceMatrix.count) return;
        body.position.copy(at).addScaledVector(along, offset).addScaledVector(right, side).addScaledVector(up, height);
        body.scale.set(w, h, d);
        body.updateMatrix();
        mesh.setMatrixAt(mesh.count, body.matrix);
        mesh.setColorAt(mesh.count++, tint.set(ink));
    }
    function flight(m, s, t, reduced, fade = 1, ended = false) {
        along.set(m.vx, m.vy, m.vz);
        const speed = along.length();
        if (!speed) return;
        along.normalize();
        right.set(-along.z, 0, along.x).normalize();
        up.crossVectors(right, along);
        // Local +Z points backwards, so the exhaust faces the shooter.
        basis.makeBasis(right, up, back.copy(along).negate());
        body.quaternion.setFromRotationMatrix(basis);
        const local = !s.camera && m.owner === s.player;
        const distance = Math.max(0, speed * ((ended ? m.time : t) - m.born));
        function centre(back) {
            const travel = distance - back;
            const shift = local ? clamp(1 - travel / 11, 0, 1) ** 2 : 0;
            const rise = clamp((travel - 0.6) / 1.65, 0, 1);
            at.set(m.x, m.y, m.z).addScaledVector(along, -back)
                .addScaledVector(right, shift * (0.117 - 0.081 * rise)).addScaledVector(up, shift * (0.152 * rise - 0.036));
        }
        if (!ended && (!local || distance > 0.52)) {
            centre(0);
            part(hull, 0, 0, 0, 0.19, 0.19, 0.54, 0x414436);
            part(hull, 0.19, 0, 0, 0.208, 0.208, 0.19, 0x868664);
            part(hull, 0.31, 0, 0, 0.105, 0.105, 0.075, 0x423930);
            part(hull, -0.21, 0, 0, 0.325, 0.050, 0.19, 0x383c34);
            part(hull, -0.21, 0, 0, 0.050, 0.325, 0.19, 0x383c34);
            part(flare, -0.294, 0, 0, 0.145, 0.145, 0.056, 0xff5221);
            const pulse = reduced ? 0.15 : 0.21 + 0.055 * Math.sin(55 * t);
            part(flare, -0.36, 0, 0, 0.096, 0.096, pulse, 0xffec94);
            part(flare, -0.41 - pulse / 2, 0, 0, 0.053, 0.053, pulse * 0.76, 0xfffaf0);
        }
        if (reduced) return;
        // Anchor puffs to the flight path so they linger in the world.
        const first = Math.max(0, Math.floor((distance - 8) / 0.39));
        for (let i = first; i * 0.39 < distance - (ended ? 0 : 0.58); i++) {
            if (local && i < 3) continue;
            const back = distance - i * 0.39;
            const size = (0.044 + back * 0.012) * (1 - back / 9) * fade *
                (local ? Math.min(1, i / 10) : 1);
            centre(back);
            const jitter = local ? 0.003 : 0.011;
            part(flare, 0, Math.sin(i * 5) * back * jitter, (Math.cos(i * 3) + 1) * back * jitter,
                size, size, size * 2.45, back < 1.65 && !ended ? 0xff9239 : i % 2 ? 0xc3b9a7 : 0x968e81);
        }
    }
    return (s, t, events, menu, reduced) => {
        hull.count = flare.count = 0;
        if (menu) {
            tails.length = 0;
            return;
        }
        for (const m of s.shells) if (m.kind === 'launcher') flight(m, s, t, reduced);
        for (const e of events) if (e.flight) tails.push({ ...e.flight, x: e.x, y: e.y, z: e.z, time: e.time });
        for (let i = tails.length - 1; i >= 0; i--) {
            const m = tails[i], age = t - m.time;
            if (age >= 0.18 || age < -0.05) tails.splice(i, 1);
            else flight(m, s, t, reduced, 1 - Math.max(0, age) / 0.18, true);
        }
        for (const mesh of [hull, flare]) if (mesh.count) {
            mesh.instanceMatrix.needsUpdate = true;
            mesh.instanceColor.needsUpdate = true;
        }
    };
}
