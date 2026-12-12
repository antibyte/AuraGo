import * as T from 'three';
import { Batch } from './scenery.js';
import { random } from './maps.js';
import { storey, syncBreaks } from './landscape.js';

const dark = 0x343b3c,
    beam = 0x67452e,
    brass = 0xe6a13e,
    cream = 0xf4dab3;
export function highGround(w, scene, mat, light, lamps) {
    const land = new Batch(),
        lit = new Batch(),
        rand = random(746 + w.index);
    const B = (...v) => land.box(...v);
    const L = (...v) => lit.box(...v);
    const snow = w.index === 5,
        sand = w.index < 3;
    const coping = snow ? 0xe3ecf1 : sand ? 0xd4b288 : 0x9c9081;
    const greens = [0x72804c, 0xd5a66d, 0xbd954e, 0x69763f, 0x78764c, 0xe3ecf1];
    const grass = greens[w.index];
    const plaster = sand ? 0xd5a37b : w.index === 4 ? 0x9d6451 : 0xb8aa98;
    const shutters = sand ? 0x355d6a : 0x445848;
    const solid = (a, color) => B(a.x, a.y + a.h / 2, a.z, a.w, a.h, a.d, color);
    for (const a of w.walls) {
        if (a.kind === 'landing') {
            solid(a, beam);
            const n = Math.ceil(a.w / 0.36);
            for (let j = 0; j < n; j++)
                B(
                    a.x0 + ((j + 0.5) * a.w) / n,
                    a.y + a.h + 0.008,
                    a.z,
                    a.w / n - 0.012,
                    0.019,
                    a.d,
                    0xa27d59,
                    0.84 + 0.22 * rand(),
                );
        }
        if (a.kind !== 'hill') continue;
        B(a.x, a.h - 0.154, a.z, a.w, 0.238, a.d, sand ? 0x9f754d : 0x786653);
        B(a.x, a.h - 0.044, a.z, a.w + 0.017, 0.087, a.d + 0.017, grass, 0.88 + rand() * 0.16);
        // Keep the tread clear. Fine tufts and stone chips break up long terrace edges.
        for (const sign of [-1, 1])
            for (const axis of [0, 1]) {
                for (let j = 0; j < a.w * 2; j++) {
                    const v = rand() - 0.5;
                    const x = a.x + (axis ? sign * (a.w / 2 - 0.09 - rand() * 0.13) : v * a.w);
                    const z = a.z + (axis ? v * a.d : sign * (a.d / 2 - 0.09 - rand() * 0.13));
                    const h = 0.025 + rand() * 0.125;
                    B(
                        x,
                        a.h + h / 2,
                        z,
                        0.05 + rand() * 0.18,
                        h,
                        0.06 + rand() * 0.18,
                        rand() < 0.25 ? coping : grass,
                        0.6 + 0.65 * rand(),
                    );
                }
            }
    }
    for (const s of w.structures) {
        const { x, z, w: width, d: depth, tower, lift, levels } = s;
        const top = levels.at(-1),
            roof = top + storey;
        for (const b of s.parts) {
            if (b.kind === 'panel') continue;
            solid(b, b.kind === 'pillar' ? beam : b.kind === 'rail' ? 0x826145 : plaster);
        }
        // Brass rungs, an amber header at each landing and continuous handrails.
        for (const k of [-1, 1]) {
            B(lift.x + 0.48, (top + 0.86) / 2, lift.z + k * 0.48, 0.105, top + 0.86, 0.106, dark);
            for (let h = 0.3; h < top + 0.6; h += 1.24) B(lift.x + 0.56, h, lift.z + k * 0.48, 0.23, 0.09, 0.13, brass);
        }
        for (let h = 0.26; h <= top + 0.63; h += 0.28) B(lift.x + 0.48, h, lift.z, 0.105, 0.072, 1, brass);
        for (const h of [0, ...levels]) {
            L(lift.x + 0.464, h + 0.83, lift.z, 0.12, 0.064, 0.75, 0xffcb71);
            if (!tower) {
                B(x, h + 2.94, z, 0.75, 0.115, 0.48, dark);
                L(x, h + 2.855, z, 0.54, 0.106, 0.29, 0xffcf81);
                lamps.push([x, h + 2.58, z]);
                // A stripe per storey, visible on the inside return.
                for (let i = 0; i < Math.round(h / storey); i++)
                    B(lift.x + 0.83, h + 0.28 + i * 0.15, lift.z, 0.16, 0.089, 0.51, brass);
            }
        }
        for (const axis of [0, 1])
            for (const side of [-1, 1]) {
                const length = axis ? depth : width;
                function face(u, h, v, a, b, c, color, glow = false) {
                    const off = side * ((axis ? width : depth) / 2 + v);
                    (glow ? L : B)(x + (axis ? off : u), h, z + (axis ? u : off), axis ? c : a, b, axis ? a : c, color);
                }
                if (tower) {
                    face(0, top - 0.24, -0.1, length + 0.2, 0.18, 0.33, dark);
                    face(0, top + 0.7, 0, length + 0.18, 0.083, 0.29, brass);
                    for (const k of [-1, 1]) {
                        face(k * 1.94, 0.34, -0.16, 0.52, 0.67, 0.5, coping);
                        face(k * 1.94, top + 0.31, -0.16, 0.29, 0.88, 0.29, beam);
                        for (let i = 1; i <= 3; i++) face(k * 1.94, i * 2.08, -0.16, 0.35, 0.17, 0.35, dark);
                    }
                    for (let j = 0; j < 12; j++) face(-1.925 + j * 0.35, top + 0.35, 0.1, 0.036, 0.65, 0.025, beam);
                    // Stepped X braces in the upper frame leave headroom underneath.
                    for (let j = 0; j < 19; j++)
                        for (const k of [-1, 1])
                            face((j - 9) * 0.198, 5.51 + k * (j - 9) * 0.266, -0.15, 0.235, 0.414, 0.16, 0x785039);
                    continue;
                }
                face(0, roof, 0.055, length + 0.77, 0.24, 0.68, coping);
                face(0, roof - 0.23, 0.07, length + 0.65, 0.18, 0.51, beam);
                face(0, roof + 0.27, -0.015, length + 0.49, 0.36, 0.48, plaster);
                face(0, roof + 0.49, 0.035, length + 0.72, 0.108, 0.62, coping);
                face(0, 2.7, 0.18, 3.54, 0.18, 0.31, beam);
                for (const k of [-1, 1]) {
                    face(k * 1.55, 1.3, 0.15, 0.159, 2.6, 0.24, beam);
                    face(k * (length / 2 - 0.16), roof / 2, 0.12, 0.42, roof, 0.256, beam);
                    for (let j = 0; j < roof; j++)
                        face(k * (length / 2 - 0.16), j + 0.24, 0.192, 0.51, 0.28, 0.16, coping);
                }
                face(0, 2.55, 0.29, 0.42, 0.13, 0.245, 0xffcf84, true);
                for (const h of levels) {
                    face(0, h - 0.065, 0.08, length + 0.55, 0.145, 0.49, beam);
                    face(0, h + 0.075, 0.126, length + 0.54, 0.077, 0.32, coping);
                    face(0, h + 0.16, -0.218, length, 0.18, 0.06, beam);
                    for (const sign of [-1, 1]) {
                        const u = sign * length * 0.22,
                            open = length * 0.32;
                        face(u, h + 0.878, 0.12, open + 0.47, 0.125, 0.55, coping);
                        face(u, h + 2.53, 0.1, open + 0.32, 0.114, 0.4, beam);
                        for (const k of [-1, 1]) {
                            face(u + k * (open / 2 + 0.027), h + 1.69, 0, 0.086, 1.65, 0.495, beam);
                            const sw = Math.min(0.415, 0.053 * length);
                            const loc = u + k * (open / 2 + 0.056 + sw / 2);
                            face(loc, h + 1.713, 0.253, sw, 1.47, 0.112, shutters);
                            for (let n = 0; n < 6; n++)
                                face(loc, h + 1.1 + n * 0.24, 0.31, sw + 0.01, 0.065, 0.044, 0x293d3d);
                        }
                    }
                }
            }
        if (tower) {
            B(x - 1.94, top + 1.2, z - 1.94, 0.09, 2.45, 0.09, dark);
            B(x - 1.94, top + 2.45, z - 1.94, 0.29, 0.084, 0.29, dark);
            L(x - 1.94, top + 2.59, z - 1.94, 0.19, 0.215, 0.19, 0xffb755);
            B(x - 1.94, top + 2.72, z - 1.94, 0.26, 0.061, 0.26, dark);
            lamps.push([x - 1.94, top + 2.58, z - 1.94]);
        } else {
            B(x - width * 0.28, roof + 0.65, z + depth * 0.29, 0.83, 1.3, 0.72, 0x945440);
            B(x - width * 0.28, roof + 1.32, z + depth * 0.29, 0.98, 0.17, 0.82, dark);
            B(x, roof + 0.04, z, width, 0.09, depth, coping);
        }
    }
    land.finish(scene, mat);
    lit.finish(scene, light, false);
    const barriers = w.fragile.map((a) => {
        const intact = new T.Group(),
            rubble = new T.Group();
        scene.add(intact, rubble);
        if (a.kind === 'crate') {
            for (const sign of [-1, 1]) {
                const x = a.x + sign * 0.6;
                B(x, 0.73, a.z, 1.18, 1.46, 1.5, 0x805136);
                for (const k of [-1, 1]) {
                    B(x + k * 0.46, 0.75, a.z, 0.115, 1.5, 1.61, brass);
                    B(x, 0.75, a.z + k * 0.74, 1.16, 0.13, 0.12, 0xb58654);
                }
                for (let j = 1; j < 6; j++) B(x, j * 0.24, a.z, 1.185, 0.018, 1.52, 0x482f23);
            }
        } else {
            solid(a, 0x8c5141);
            const n = Math.ceil(a.d / 0.49);
            for (let j = 0; j < 10; j++)
                for (let k = 0; k < n; k++) {
                    const v = ((j % 2 ? 0.28 : 0.0) * a.d) / n;
                    B(
                        a.x,
                        0.131 + j * 0.263,
                        a.z0 + ((k + 0.5) * a.d) / n + v * 0.5,
                        a.w + 0.025,
                        0.239,
                        (a.d - 0.12) / n - v * 0.16,
                        0xb5684a,
                        0.76 + 0.45 * rand(),
                    );
                }
            for (const k of [-1, 1])
                for (let j = 0; j < 3; j++)
                    B(a.x + k * 0.232, 0.48 + j * 0.19, a.z + j * 0.12, 0.063, 0.17, 0.158, cream);
        }
        land.finish(intact, mat);
        B(a.x, 0.014, a.z, a.w + 0.44, 0.03, a.d + 0.33, 0x443832);
        for (let i = 0; i < 32; i++) {
            const h = 0.035 + 0.17 * rand();
            B(
                a.x + (rand() - 0.5) * (a.w + 0.6),
                h / 2,
                a.z + (rand() - 0.5) * (a.d + 0.37),
                rand() * 0.32 + 0.06,
                h,
                rand() * 0.31 + 0.07,
                a.kind === 'panel' ? 0xaa614b : 0x805136,
                0.6 + rand() * 0.58,
            );
        }
        land.finish(rubble, mat, false);
        return { intact, rubble, a };
    });
    const fx = effects(scene);
    return (s, t, events, menu) => {
        syncBreaks(w, menu ? [] : s.broken);
        for (const { intact, rubble, a } of barriers) {
            intact.visible = !a.gone;
            rubble.visible = a.gone;
        }
        fx(s, t, events, menu);
    };
}

function effects(scene) {
    const geometry = new T.BoxGeometry();
    function pool(limit, lit = false) {
        const mesh = new T.InstancedMesh(
            geometry,
            lit ? new T.MeshBasicMaterial() : new T.MeshLambertMaterial(),
            limit,
        );
        mesh.frustumCulled = false;
        mesh.count = 0;
        scene.add(mesh);
        return mesh;
    }
    const solid = pool(1200),
        lights = pool(1024, true),
        mist = pool(360);
    mist.material.transparent = true;
    mist.material.opacity = 0.66;
    mist.material.depthWrite = false;
    const dummy = new T.Object3D(),
        color = new T.Color(),
        groups = [solid, lights, mist];
    function voxel(group, x, y, z, w, h, d, c, rotation = 0) {
        if (group.count >= group.instanceMatrix.count) return;
        dummy.position.set(x, y, z);
        dummy.scale.set(w, h, d);
        dummy.rotation.set(rotation, rotation * 2, rotation * 0.32);
        dummy.updateMatrix();
        group.setMatrixAt(group.count, dummy.matrix);
        group.setColorAt(group.count++, color.set(c));
    }
    let flashes = [],
        last = 0;
    return (s, t, events, menu) => {
        if (t < last || menu) flashes = [];
        last = t;
        for (const g of groups) g.count = 0;
        if (!menu) {
            for (const m of s.devices) {
                const { x, y, z } = m;
                const c = m.team === s.team ? 0x71e0c2 : 0xff744e;
                if (m.kind === 'mine') {
                    if (!m.local) {
                        voxel(solid, x, y - 0.051, z, 0.38, 0.1, 0.38, 0x505038);
                        voxel(solid, x, y + 0.012, z, 0.28, 0.05, 0.28, 0x837754);
                    }
                    for (const k of [-1, 1]) {
                        voxel(lights, x + k * 0.193, y, z, 0.022, 0.03, 0.398, c);
                        voxel(lights, x, y, z + k * 0.193, 0.398, 0.03, 0.022, c);
                    }
                    if (!m.local) {
                        voxel(solid, x + 0.13, y + 0.27, z, 0.019, 0.54, 0.019, dark);
                        voxel(lights, x + 0.215, y + 0.48, z, 0.18, 0.12, 0.067, c);
                    }
                } else if (m.kind === 'support') {
                    for (let i = 0; i < 7; i++)
                        voxel(lights, x + 0.2 * Math.sin(i + t * 2), y + i * 0.34, z, 0.15, 0.29, 0.15, 0xf38847);
                } else {
                    voxel(solid, x, y, z, 0.49, 0.21, 0.33, beam);
                    for (const k of [-1, 1]) voxel(solid, x + 0.15 * k, y, z, 0.045, 0.23, 0.36, dark);
                    voxel(lights, x, y + 0.129, z, 0.091, 0.042, 0.087, Math.sin(t * 12) > 0 ? c : 0xffbf57);
                }
            }
            for (const m of s.shells)
                voxel(lights, m.x, m.y, m.z, 0.175, 0.175, 0.175, m.kind === 'launcher' ? 0xffd69c : 0x87845f);
            for (const p of s.smoke) {
                for (let i = 0; i < 55; i++) {
                    const angle = i * 2.39 + t * 0.19,
                        r = p.radius * Math.sqrt((i + 0.5) / 55);
                    const h = p.radius * (0.43 + 0.58 * (1 - r / p.radius));
                    voxel(
                        mist,
                        p.x + Math.sin(angle) * r,
                        p.y + p.radius * 0.48 * Math.sin(i * 53 + t * 0.67),
                        p.z + Math.cos(angle) * r,
                        h,
                        h,
                        h,
                        i % 2 ? 0xa4a69e : 0x737875,
                    );
                }
            }
            for (const e of events) if (e.type === 'blast') flashes.push(e);
            flashes = flashes.filter((e) => t - e.time < 1.17).slice(-12);
            for (const e of flashes) {
                const age = Math.max(0, t - e.time);
                for (let i = 0; i < 55; i++) {
                    const r = e.radius * (0.19 + (0.65 * (i % 9)) / 9) * Math.sqrt(age);
                    const x = e.x + r * Math.cos(i * 13.72),
                        z = e.z + r * Math.sin(i * 13.72);
                    const y = e.y + (2 + (i % 8)) * age - 8.3 * age ** 2;
                    if (y < 0) continue;
                    const size = (0.07 + (i % 6) * 0.035) * (1.2 - age);
                    voxel(
                        i % 3 ? solid : lights,
                        x,
                        y,
                        z,
                        size,
                        size * 0.8,
                        size * 0.9,
                        i % 3 ? 0x654e3b : 0xffab47,
                        age * i,
                    );
                    if (age < 0.39) {
                        const v = (0.39 - age) * (1 + (i % 4)) * 0.68;
                        voxel(lights, x, e.y + age * (i % 8), z, v, v, v, i % 3 === 0 ? 0xffdb82 : 0xf48139);
                    } else if (i < 14) {
                        const v = (1.17 - age) * 1.32;
                        voxel(mist, x, e.y + age * (1 + (i % 3)), z, v, v, v, 0x65594b);
                    }
                }
            }
        }
        for (const g of groups) {
            g.instanceMatrix.needsUpdate = true;
            if (g.instanceColor) g.instanceColor.needsUpdate = true;
        }
    };
}
