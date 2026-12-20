import * as T from 'three';
import { heldItem } from './equipment.js';
import { clamp } from './maps.js';
import { personnel } from './personnel.js';
import { burst } from './training.js';

// Reuse the kit and the animated limbs from the match. Props belong to this
// view only. Keep them out of world collision, unit replication and saves.
export function trainingCast(rig, floor, room) {
    const roster = personnel(1, 0), props = new T.Group();
    const item = name => {
        const part = heldItem(name);
        props.add(part);
        return part;
    };
    const medkit = item('health'), ammo = item('ammo'), mine = item('mine'), charge = item('bomb');
    const cube = new T.BoxGeometry();
    function cubePart(parent, w, h, d, x, y, z, color) {
        const mesh = new T.Mesh(cube, new T.MeshBasicMaterial({ color }));
        mesh.scale.set(w, h, d);
        mesh.position.set(x, y, z);
        parent.add(mesh);
        return mesh;
    }
    const flag = new T.Group(), flash = new T.Group();
    props.add(flag, flash);
    cubePart(flag, 0.016, 0.5, 0.016, 0, 0.25, 0, 0x261d15);
    cubePart(flag, 0.026, 0.125, 0.19, 0, 0.42, 0.097, 0x932012);
    cubePart(flag, 0.03, 0.106, 0.026, 0, 0.42, 0.095, 0xffffe2);
    cubePart(flag, 0.03, 0.026, 0.098, 0, 0.42, 0.095, 0xffffe2);
    const spark = cubePart(flash, 0.19, 0.16, 0.27, 0, 0, 0, 0xfff8d7);
    for (let i = 0; i < 7; i++) {
        const angle = i * 2.4;
        const ray = new T.Mesh(cube, spark.material);
        ray.scale.set(0.048, 0.048, 0.32);
        ray.position.set(0.15 * Math.sin(angle), 0.15 * Math.cos(angle), -0.07);
        ray.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), ray.position.clone().normalize());
        flash.add(ray);
    }
    const tracer = cubePart(props, 0.04, 0.04, 0.67, 0, 0, 0, 0xffe198);
    const muzzle = new T.Vector3(), target = new T.Vector3(-2.51, 1.4, 6.71);
    const fragments = Array.from({ length: 17 }, (_, i) =>
        cubePart(props, 1, 1, 1, 0, 0, 0, i % 3 ? 0x33281c : 0xffda73));
    let actors;
    function enter(group, shot) {
        group.add(props);
        actors = [];
        function actor(role, team = 0, variation = actors.length) {
            const id = actors.length;
            const model = rig.soldier(team, role, roster[variation].appearance);
            const a = { id, life: shot, role, team, hp: 100, helmet: true, height: 1.76, lean: 0,
                pitch: 0, using: false, reload: 0, slot: 3, climbing: false, hit: -3, deaths: 0, pace: 0, shot: -8 };
            actors.push({ model, a });
            group.add(model.root);
        }
        if (shot === 0 || shot === 6) [0, 1, 2, 3, 4].forEach(role => actor(role));
        if (shot === 1) actor(0);
        if (shot === 2) { actor(1); actor(0); }
        if (shot === 3) actor(2);
        if (shot === 4) { actor(3); actor(2); }
        if (shot === 5) { actor(4); actor(4, 1, 0); actor(0, 1); }
    }

    function draw(s, world, t, reduced) {
        const { age, elapsed, progress, u, second, shot } = s;
        // Even a stationary camera needs a running clock for the patient's rise.
        for (const { model } of actors) model.root.visible = false;
        for (const mesh of props.children) mesh.visible = false;
        function play(id, x, z, yaw, pose, patient) {
            const { a, model } = actors[id];
            Object.assign(a, { x, y: floor(x, z, 0), z, yaw }, pose);
            model.root.visible = true;
            model.update(a, t, false, floor, room, reduced, world, [], patient);
            return model;
        }
        function show(mesh, x, y, z) {
            mesh.visible = true;
            mesh.position.set(x, y, z);
        }
        if (shot === 0 || shot === 6) {
            for (let i = 0; i < 5; i++) {
                const lane = [0, -1, 1, -2, 2][i];
                play(i, (shot ? -33 : -35) + progress * 3.4 - Math.abs(lane) * 0.64, 7.07 + 0.8 * lane, 0);
            }
        } else if (shot === 1) {
            let fired = -1;
            if (second) fired = elapsed - 1.06;
            else for (const at of burst) if (age >= at) fired = age - at;
            const gunner = play(0, -5.7, 4, 0.71, { height: second ? 1.76 : 1.45, slot: second ? 5 : 3,
                pitch: second ? 0 : 0.07, shot: fired >= 0 ? t - fired : -8 });
            if (!reduced && fired >= 0 && fired < (second ? 0.59 : 0.078)) {
                gunner.prop.localToWorld(muzzle.set(0, 0.02, second ? -0.8 : -0.83));
                flash.visible = fired < 0.075 || second && fired >= 0.23;
                flash.position.copy(fired < 0.23 ? muzzle : target);
                flash.rotation.z = age * 18;
                flash.scale.setScalar(fired < 0.23 ? 1 : 5 * Math.sin((fired - 0.23) * Math.PI / 0.36));
                tracer.visible = fired < 0.23;
                tracer.position.lerpVectors(muzzle, target, clamp(fired / (second ? 0.23 : 0.078), 0, 1));
                tracer.lookAt(target);
            }
            if (second && !reduced && fired > 0.23) {
                const dt = fired - 0.23;
                for (const [i, chip] of fragments.entries()) {
                    const speed = 1.1 + (i % 5) * 0.59;
                    const y = target.y + dt * (speed - 6.9 * dt);
                    if (y <= 0) continue;
                    show(chip, target.x - dt * (1.7 + Math.sin(i * 3.1)), y, target.z + dt * Math.cos(i * 2.4) * 2.1);
                    chip.rotation.set(i + dt * 13, i - dt * 9, 0);
                    chip.scale.setScalar(0.038 + (i % 4) * 0.03);
                }
            }
        } else if (shot === 2) {
            const aiding = age < 3.48;
            const patient = { x: -30.49, y: 0.29, z: 5.63 };
            play(1, -30.23, 5.63, 0, { hp: aiding ? 0 : 55, down: aiding ? 60 : 0 });
            play(0, -30.7, 4.92, 1.33, { height: aiding ? 1.21 : 1.52, using: aiding },
                aiding ? patient : undefined);
            show(medkit, -30.14, 0, 4.98);
        } else if (shot === 3) {
            if (second) {
                play(0, -34.39, 6.13, -2.03 + u * 0.94, { using: true, height: 1.21, pitch: -0.67 });
                show(mine, -34.69, 0, 5.55);
                show(charge, -34.02, 0, 5.55);
                charge.rotation.y = Math.PI;
            } else play(0, -37.27, 5.25, -2.96, { using: true, height: 1.55, pitch: -0.19 });
        } else if (shot === 4 && !second) {
            const flight = clamp((age - 0.87) / 0.6, 0, 1);
            const sender = play(0, -26.44, 6.8, 0, { using: age < 1.16, pitch: -0.27 });
            sender.prop.visible = false;
            play(1, -24.35, 6.83, Math.PI, { height: 1.35, pitch: -0.46 });
            show(ammo, -25.97 + flight * 1.22, (1 - flight) * (1.01 + 1.18 * flight), 6.73);
            ammo.rotation.z = -flight * Math.PI * 2;
        } else if (shot === 5 && !second) {
            show(mine, -34.69, 0, 5.55);
            if (age >= 1.32) show(flag, -34.73, 0, 5.7);
        } else if (shot === 5) {
            // Match cut on the same face and gait in a borrowed coat.
            const masked = u >= 0.32;
            play(masked ? 1 : 0, -35.6 + u * 3.04, 6.65, 0);
            play(2, -32.1 - u * 3.6, 7.82, Math.PI);
        }
    }
    return { enter, draw, props };
}
