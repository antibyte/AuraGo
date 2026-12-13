import * as T from 'three';
import { clamp } from './maps.js';
import { fallMotion, poseFall } from './fall.js';

function partGeometry(data, palette) {
    const positions = [],
        colors = [],
        indices = [];
    for (let i = 0; i < data.length; i += 8) {
        const axis = data[i],
            sign = data[i + 1],
            plane = data[i + 2],
            x = data[i + 3],
            y = data[i + 4],
            w = data[i + 5],
            h = data[i + 6];
        const c = palette[data[i + 7]];
        const first = positions.length / 3,
            brightness = (axis === 1 && sign === -1 ? 0.67 : 1) * (0.965 + 0.07 * Math.sin(i * 12));
        for (const [u, v] of [
            [0, 0],
            [w, 0],
            [w, h],
            [0, h],
        ]) {
            const p = [];
            p[axis] = plane;
            p[(axis + 1) % 3] = x + u;
            p[(axis + 2) % 3] = y + v;
            positions.push(p[0] / 100, p[1] / 100, p[2] / 100);
            colors.push(c.r * brightness, c.g * brightness, c.b * brightness);
        }
        for (const n of sign === 1 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) indices.push(first + n);
    }
    const geo = new T.BufferGeometry();
    geo.setIndex(indices);
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
}
// Resolve the elbow in torso space. Keep the glove on its moving grip
// throughout the walking, leaning, aiming and reload poses.
const downAxis = new T.Vector3(0, -1, 0),
    link = new T.Vector3(),
    elbow = new T.Vector3(),
    wrist = new T.Vector3(),
    bendDir = new T.Vector3();
const parentInverse = new T.Quaternion();
function poseArm(upper, arm, sign, prop) {
    wrist
        .set(sign * 0.022, -0.042, sign < 0 ? -0.275 : -0.055)
        .applyQuaternion(prop.quaternion)
        .add(prop.position);
    link.subVectors(wrist, upper.position);
    const d = clamp(link.length(), 0.04, 0.579);
    link.normalize();
    bendDir
        .set(sign * 0.8, -1, 0.3)
        .addScaledVector(link, -bendDir.dot(link))
        .normalize();
    const along = (0.28 ** 2 - 0.3 ** 2 + d * d) / (2 * d);
    elbow
        .copy(link)
        .multiplyScalar(along)
        .addScaledVector(bendDir, Math.sqrt(Math.max(0, 0.28 ** 2 - along ** 2)));
    upper.quaternion.setFromUnitVectors(downAxis, bendDir.copy(elbow).normalize());
    parentInverse.copy(upper.quaternion).invert();
    link.multiplyScalar(d).sub(elbow).applyQuaternion(parentInverse).normalize();
    arm.quaternion.setFromUnitVectors(downAxis, link);
}
// Sample a fixed rung while the limb is supporting the body. The second
// half of each cycle lifts it clear and transfers it two rungs higher.
// Height drives the whole pose, so reversing or pausing is continuous.
export function grip(a, sign, hand) {
    const deck = a.ladderYaw !== 0;
    const pitch = deck ? 0.29 : 0.28;
    const offset = (deck ? 0.29 : 0.26) + (sign > 0 ? pitch : 0);
    const stride = 2 * pitch;
    const t = (a.y + (hand ? 1.54 : 0.216) - offset) / stride + 0.25;
    const k = Math.floor(t),
        u = clamp(2 * (t - k) - 1, 0, 1);
    const s = u * u * (3 - 2 * u);
    return {
        y: offset + (k + s) * stride - a.y,
        reach: (deck ? 0.31 : 0.416) - Math.sin(u * Math.PI) * (hand ? 0.103 : 0.146),
    };
}

// Solve each two-link chain in its sagittal plane. Elbows and knees bend
// in opposite directions and the soles stay horizontal on the rungs.
function bend(first, second, drop, reach, l1, l2, direction) {
    const d = clamp(Math.hypot(drop, reach), 0.056, l1 + l2 - 0.001);
    const phi = Math.atan2(reach, drop);
    first.rotation.set(phi + direction * Math.acos(clamp((d * d + l1 * l1 - l2 * l2) / (2 * d * l1), -1, 1)), 0, 0);
    second.rotation.set(-direction * Math.acos(clamp((d * d - l1 * l1 - l2 * l2) / (2 * l1 * l2), -1, 1)), 0, 0);
}
function climbPose(rig, a) {
    const { root, body, head, limbs, prop } = rig;
    prop.visible = false;
    const sway = 0.03 * Math.sin((a.y * Math.PI) / (a.ladderYaw ? 0.29 : 0.28));
    root.position.set(a.x, a.y, a.z);
    root.rotation.set(0, -a.ladderYaw - Math.PI / 2, 0, 'YXZ');
    body.position.set(sway, 0.893, 0);
    body.rotation.set(-0.08, 0, -sway * 0.65);
    head.rotation.set(0.19, sway, 0);
    for (const { sign, thigh, leg, boot, upper, arm } of limbs) {
        const foot = grip(a, -sign, false),
            wrist = grip(a, sign, true);
        thigh.position.set(sign * 0.125 + sway, 0.87, 0);
        bend(thigh, leg, 0.87 - foot.y - 0.063, foot.reach - 0.122, 0.4, 0.43, 1);
        boot.rotation.set(-thigh.rotation.x - leg.rotation.x, 0, 0);
        bend(upper, arm, 1.36 - wrist.y, wrist.reach - 0.04, 0.28, 0.26, -1);
        upper.rotation.x += 0.08;
    }
}
function climbingHands(arms, a) {
    for (const { sign, hand, cuff } of arms) {
        const g = grip(a, sign, true);
        const x = sign * 0.172,
            y = (g.y - 1.551) * 0.6 - 0.046,
            z = -0.477 - g.reach * 0.354;
        hand.position.set(x, y, z);
        hand.rotation.set(1.23, 0, sign * 0.15);
        cuff.position.set(x + sign * 0.07, y - 0.266, z + 0.113);
        cuff.rotation.set(2.71, 0, -sign * 0.251);
    }
}

// Grain follows the articulated parts even when they rotate.
function unitGrain(shader) {
    shader.vertexShader =
        'varying vec3 localPos;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nlocalPos=position;');
    shader.fragmentShader =
        'varying vec3 localPos;\n' +
        shader.fragmentShader.replace(
            '#include <color_fragment>',
            `#include <color_fragment>
        vec3 cell=floor(localPos*52.);
        float wear=fract(sin(dot(cell,vec3(14.31,7.991,69.17)))*131.5);
        diffuseColor.rgb*=.87+.23*wear;`,
        );
}

export function armory(kit) {
    const cache = new Map(),
        material = new T.MeshLambertMaterial({ vertexColors: true });
    const group = (parent, x = 0, y = 0, z = 0) => {
        const node = new T.Group();
        node.position.set(x, y, z);
        parent.add(node);
        return node;
    };
    function soldier(team, role, variation, first = false) {
        const root = new T.Group(),
            body = group(root, 0, 0.9, 0);
        const palette = [
            team ? 0x667984 : 0xaa9965,
            team ? 0x354249 : 0x5e6449,
            0x353931,
            0x815938,
            0xd3a34b,
            0x503329,
            [0xd09b77, 0x935e46, 0xe0b28a][variation],
            [0x453123, 0x372520, 0x805034][variation],
            0x171d1e,
            team ? 0x43535c : 0x636e46,
            team ? 0x859e9f : 0xc2aa74,
            0x898061,
            0xf5ebca,
            [0xe3ab4f, 0xb9342a, 0xe4873d, 0x8dd3be, 0xaab282][role],
            0x384043,
            0x91512f,
        ].map((v) => new T.Color(v));
        const add = (parent, name, x = 0, y = 0, z = 0) => {
            const key = [name, team, role, variation].join('/');
            let geo = cache.get(key);
            if (!geo) {
                geo = partGeometry(kit.parts[name], palette);
                cache.set(key, geo);
            }
            const node = new T.Mesh(geo, material);
            node.castShadow = !first;
            node.receiveShadow = true;
            node.position.set(x, y, z);
            parent.add(node);
            return node;
        };
        const limbs = [],
            sleeves = [];
        let head, prop, helmet;
        if (!first) {
            add(body, 'torso');
            add(body, 'pack' + role);
            head = group(body, 0, 0.52, -0.035);
            add(head, 'face' + variation);
            helmet = add(head, 'helmet' + team);
            for (const sign of [-1, 1]) {
                const thigh = add(root, 'thigh', sign * 0.108, 0.89, 0);
                const leg = add(thigh, 'leg', 0, -0.4, 0);
                const boot = add(leg, 'boot', 0, -0.43, 0);
                const upper = add(body, 'upper', sign * 0.23, 0.47, 0);
                const arm = add(upper, 'arm', 0, -0.28, 0);
                add(arm, 'hand', 0, -0.26, 0);
                limbs.push({ thigh, leg, boot, upper, arm, sign });
            }
            prop = add(body, 'prop' + role, 0.074, 0.36, -0.21);
        } else {
            body.position.set(0, 0, 0);
            prop = add(body, 'prop' + role);
            for (const sign of [-1, 1]) {
                const cuff = add(body, 'arm', sign * 0.065, -0.09, sign < 0 ? -0.18 : -0.02);
                cuff.rotation.x = -1.05;
                cuff.rotation.z = sign * 0.25;
                const hand = add(body, 'hand', sign * 0.042, -0.028, sign < 0 ? -0.26 : -0.06);
                hand.rotation.x = 1.08;
                sleeves.push({ sign, hand, cuff });
            }
        }
        const rig = { root, body, limbs, head, prop };
        const update = (a, time, aim, ground, clear) => {
            const down = a.hp === 0;
            const speed = down ? a.fall?.speed || 0 : a.speed;
            const using = down ? a.fall?.using : a.using;
            const phase = a.pace * 2.35,
                weight = clamp(speed / 4, 0, 1),
                cycle = Math.sin(phase) * weight;
            const kick = Math.max(0, 1 - (time - a.shot) * 7),
                loading = Math.sin((a.reload / 1.45) * Math.PI);
            if (first) {
                prop.visible = !a.climbing;
                if (a.climbing) {
                    body.position.set(0, 0, 0);
                    body.rotation.set(0, 0, 0);
                    climbingHands(sleeves, a);
                    return;
                }
                for (const { sign, hand, cuff } of sleeves) {
                    cuff.position.set(sign * 0.065, -0.09, sign < 0 ? -0.18 : -0.02);
                    cuff.rotation.set(-1.05, 0, sign * 0.25);
                    hand.position.set(sign * 0.042, -0.028, sign < 0 ? -0.26 : -0.06);
                    hand.rotation.set(1.08, 0, 0);
                }
                const walk = aim ? 0 : weight;
                body.position.set(
                    (aim ? 0.005 : 0.195) + Math.sin(phase) * walk * 0.014,
                    (aim ? -0.085 : -0.194) - Math.abs(cycle) * 0.017 - loading * 0.145 - (a.using ? 0.09 : 0),
                    -0.39 + kick * 0.05 + loading * 0.04,
                );
                body.rotation.set(kick * 0.07 - loading * 0.29, aim ? 0 : 0.05, -loading * 0.55 - cycle * 0.018);
                return;
            }
            helmet.visible = a.helmet !== false;
            if (!down && a.climbing) {
                climbPose(rig, a);
                return;
            }
            root.position.set(a.x, a.y, a.z);
            root.rotation.order = 'YXZ';
            root.rotation.y = -a.yaw - Math.PI / 2;
            const flat = a.height < 1,
                duck = !flat && a.height < 1.6;
            root.rotation.x = flat ? -Math.PI / 2 : 0;
            if (flat) root.position.y += 0.24;
            const bend = duck ? 0.42 : 0;
            body.position.set(0, 0.9 - bend + Math.abs(cycle) * 0.037, 0);
            body.rotation.set(-0.05 - weight * 0.085 - (using ? 0.19 : 0), cycle * 0.055, 0, 'XYZ');
            head.rotation.set(a.pitch + 0.04, -cycle * 0.055, 0);
            prop.rotation.set(clamp(a.pitch, -0.68, 0.64) + kick * 0.09 - loading * 0.2, 0.27, loading * 0.5, 'YXZ');
            prop.position.set(0.074, 0.36 - loading * 0.085, -0.21 + kick * 0.055);
            if (flat) {
                prop.rotation.set(Math.PI / 2 + clamp(a.pitch, -0.08, 0.5), 0.08, -0.1, 'YXZ');
                prop.position.set(0.22, 0.52, 0.035);
            }
            prop.visible = !using;
            for (const { thigh, leg, boot, upper, arm, sign } of limbs) {
                const stride = cycle * sign;
                thigh.position.set(sign * 0.108, body.position.y - 0.015, 0);
                thigh.rotation.set(flat ? 0.03 : stride * 0.53 + 0.21 * weight + bend * 2.5, 0, 0);
                leg.rotation.x = flat ? -0.08 : -bend * 4.89 - (0.23 + Math.max(0, -stride) * 0.52) * weight;
                if (!flat && ground) {
                    const f = ground(a.x + sign * Math.sin(a.yaw) * 0.11, a.z - sign * Math.cos(a.yaw) * 0.11, a.y);
                    if (f > a.y && f < a.y + 0.35) leg.rotation.x -= Math.sqrt(f - a.y);
                }
                boot.rotation.set(-thigh.rotation.x - leg.rotation.x, 0, 0);
                if (prop.visible) poseArm(upper, arm, sign, prop);
                else {
                    upper.rotation.set(0.48 + sign * Math.sin((down ? a.hit : time) * 6) * 0.24, 0, -sign * 0.24);
                    arm.rotation.set(0.96, 0, sign * 0.31);
                }
            }
            if (down) poseFall(rig, a, fallMotion(a, time, ground), ground, clear);
        };
        return { root, update, team, role };
    }
    return {
        soldier,
        detail(enabled) {
            const shader = enabled ? unitGrain : T.Material.prototype.onBeforeCompile;
            if (material.onBeforeCompile === shader) return;
            material.onBeforeCompile = shader;
            material.needsUpdate = true;
        },
        dispose: () => {
            cache.forEach((g) => g.dispose());
            cache.clear();
            material.dispose();
        },
    };
}
