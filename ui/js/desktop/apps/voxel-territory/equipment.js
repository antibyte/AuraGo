import * as T from 'three';
import { gear } from './loadout.js';
import { Finish, Gunmetal } from './surface-materials.js';
import { applyFinish } from './surface-light.js';
import { Batch } from './scenery.js';
import { provisions } from './supplies.js';
import { clamp, arena } from './maps.js';
import { floorAt } from './world.js';

const olive = 0x5d6243,
    edge = 0x252f2c,
    webbing = 0xb5a076,
    enamel = 0xfff8d7,
    gold = 0xffbb4a,
    teal = 0x19b591;

function pouch(box, health) {
    const cloth = health ? 0xd4c59b : olive;
    box(0, 0.122, 0, 0.49, 0.224, 0.267, cloth);
    box(0, 0.239, 0, 0.45, 0.041, 0.253, cloth);
    box(0, 0.044, 0, 0.5, 0.044, 0.276, health ? 0x927453 : edge);
    for (const k of [-1, 1]) {
        box(k * 0.174, 0.157, 0, 0.035, 0.231, 0.285, health ? 0x806244 : webbing);
        box(0, 0.154, k * 0.139, 0.4, 0.084, 0.013, cloth);
        for (const j of [-1, 1]) box(k * 0.174, 0.121, j * 0.147, 0.045, 0.044, 0.02, gold);
        if (health) {
            box(0, 0.145, k * 0.148, 0.145, 0.05, 0.016, teal, 1.8);
            box(0, 0.145, k * 0.148, 0.05, 0.145, 0.017, teal, 1.8);
        } else {
            for (let j = -1; j <= 1; j++) box(j * 0.062, 0.151, k * 0.142, 0.033, 0.112, 0.02, gold);
        }
    }
    const ink = health ? teal : gold;
    box(0, 0.264, 0, 0.16, 0.012, 0.05, ink, 1.8);
    if (health) box(0, 0.264, 0, 0.05, 0.013, 0.16, ink, 1.8);
    else box(0, 0.264, 0.07, 0.16, 0.01, 0.025, ink);
}

function aidTool(box, role, stim) {
    if (role === 1) {
        box(0, 0, 0, 0.064, 0.305, 0.064, enamel);
        box(0, 0.06, 0, 0.066, 0.136, 0.066, stim ? gold : teal);
        box(0, -0.139, 0, 0.122, 0.034, 0.075, edge);
        box(0, -0.207, 0, 0.032, 0.119, 0.032, 0x959694);
        box(0, -0.26, 0, 0.072, 0.022, 0.063, edge);
        box(0, 0.174, 0, 0.041, 0.058, 0.041, edge);
        box(0, 0.27, 0, 0.009, 0.146, 0.009, 0xc0caca);
        for (let i = 0; i < 5; i++) box(0.021, 0.017 + i * 0.023, 0.034, 0.022, 0.005, 0.006, edge);
    } else {
        for (const k of [-1, 1]) {
            box(k * 0.049, -0.092, 0, 0.043, 0.31, 0.06, role === 2 ? 0xa65229 : olive);
            box(k * 0.04, 0.085, 0, 0.046, 0.09, 0.06, 0x979e99);
            box(k * 0.055, 0.146, 0, 0.03, 0.067, 0.06, 0x68706e);
        }
        box(0, 0.032, 0, 0.138, 0.078, 0.073, edge);
        box(0, 0.032, 0.04, 0.031, 0.031, 0.01, webbing);
    }
}

// One mesh per item design. Keep all faces in one Batch cell, then centre it.
function model(build, painted = false) {
    const b = new Batch(),
        root = new T.Group();
    build((x, y, z, w, h, d, color, shade) => {
        // Olive is also the fabric swatch on pouches and satchels.
        const finish = painted && color === olive ? Finish.enamel : undefined;
        b.box(x + 2, y, z + 2, w, h, d, color, shade, undefined, undefined, finish);
    });
    const material = new T.MeshLambertMaterial({ vertexColors: true, emissive: 0x151613 });
    material.onBeforeCompile = applyFinish;
    b.finish(root, material, false);
    const mesh = root.children[0];
    mesh.geometry.translate(-2, 0, -2);
    return mesh;
}

export function fieldStores(scene, index, history = {}, world) {
    const { packs, post } = provisions(index);
    const healthRack = new T.Group(), ammoRack = new T.Group();
    scene.add(healthRack, ammoRack);
    const casing = model(box => {
        box(0, 0.33, 0, 0.48, 0.65, 0.71, edge);
        box(0, 0.35, 0, 0.51, 0.51, 0.65, olive);
        box(0, 0.642, 0, 0.55, 0.055, 0.73, webbing);
        for (const k of [-1, 1]) box(k * 0.253, 0.32, 0, 0.025, 0.36, 0.38, enamel);
    });
    casing.material.emissive.setHex(0);
    const racks = new T.InstancedMesh(casing.geometry, casing.material, packs.length);
    racks.name = 'Supply cabinets';
    racks.frustumCulled = false;
    racks.castShadow = racks.receiveShadow = true;
    scene.add(racks);
    const signs = {};
    for (const [kind, stand] of [['health', healthRack], ['ammo', ammoRack]]) {
        // Keep the cabinet, but display its symbol only while it has stock.
        const mark = model(box => {
            const ink = kind === 'health' ? teal : gold;
            for (const k of [-1, 1]) {
                box(k * 0.27, 0.32, 0, 0.015, 0.076, 0.24, ink);
                if (kind === 'health') box(k * 0.27, 0.32, 0, 0.016, 0.24, 0.076, ink);
                else for (const s of [-1, 1]) box(k * 0.27, 0.32 + s * 0.092, 0, 0.015, 0.038, 0.24, ink);
            }
        });
        mark.material.dispose();
        const signsForKind = new T.InstancedMesh(mark.geometry, new T.MeshBasicMaterial({ vertexColors: true }), packs.length);
        signsForKind.frustumCulled = false;
        signsForKind.name = 'stock-' + kind;
        stand.add(signsForKind);
        signs[kind] = signsForKind;
    }
    const radio = model((box) => {
        box(0, 0.37, 0, 0.92, 0.73, 0.6, 0x68513c);
        box(0, 0.76, 0, 1, 0.08, 0.68, webbing);
        box(0, 1.05, 0, 0.76, 0.53, 0.42, edge);
        for (const k of [-1, 1]) {
            box(k * 0.28, 1.8, 0, 0.022, 1.29, 0.022, edge);
            box(-0.12, 1.11, k * 0.217, 0.32, 0.151, 0.02, 0xc5c495);
            for (let i = 0; i < 4; i++) box(0.09 + i * 0.067, 1.05, k * 0.218, 0.029, 0.19, 0.02, olive);
            for (let i = 0; i < 3; i++) box(-0.23 + i * 0.11, 0.93, k * 0.226, 0.048, 0.048, 0.037, gold);
        }
        for (let i = 0; i < 3; i++) box(0, 2.1 + i * 0.16, 0, 1.15 - i * 0.12, 0.028, 0.028, webbing);
    });
    const signal = new T.Mesh(new T.BoxGeometry(0.78, 0.05, 0.44), new T.MeshBasicMaterial());
    radio.position.set(post.x, 0, post.z);
    signal.position.set(post.x, 1.339, post.z);
    scene.add(radio, signal);
    const groups = {};
    for (const name of ['health', 'ammo']) {
        const sample = model((box) => pouch(box, name === 'health'));
        // Even a full medic and supply roster cannot exhaust this many slots in 30 s.
        const items = new T.InstancedMesh(sample.geometry, sample.material, 192);
        items.frustumCulled = false;
        items.instanceMatrix.setUsage(T.DynamicDrawUsage);
        scene.add(items);
        groups[name] = items;
    }
    // Timed-out supply bags leave only flattened, unmarked canvas. Real
    // pickups are immediate and the worker still owns stock and expiry.
    const empty = model(box => pouch((...v) => {
        if (v[6] !== teal && v[6] !== gold) box(...v);
    }, false));
    const canvas = new T.InstancedMesh(empty.geometry, empty.material, 384);
    canvas.name = 'Empty pouches';
    canvas.frustumCulled = false;
    scene.add(canvas);
    const bags = history.bags ??= [];
    const dummy = new T.Object3D();
    return (s, t) => {
        if (!s.packs || t < history.bagTime) bags.length = 0;
        const previous = history.lastPacks;
        if (s.packs && previous && t >= history.bagTime && s.packs !== previous && history.inView) {
            for (const p of previous) {
                if (p.owner < 0 || p.expires > t || bags.length >= canvas.instanceMatrix.count ||
                    !history.inView(p.x, p.y + 0.15, p.z, 0.39) ||
                    s.packs.some(b => b.owner === p.owner && b.born === p.born)) continue;
                bags.push({ x: p.x, y: p.y, z: p.z, at: t });
            }
        }
        history.lastPacks = s.packs;
        history.bagTime = t;
        canvas.count = 0;
        for (let i = bags.length - 1; i >= 0; i--) {
            const { x, y, z, at } = bags[i];
            if (!history.inView(x, y + 0.15, z, 0.39) || Math.abs(floorAt(world, x, z, y) - y) > 0.08) {
                bags.splice(i, 1);
                continue;
            }
            dummy.position.set(x, y + 0.018, z);
            dummy.rotation.set(0, x * 2.7, 0);
            dummy.scale.y = 1 - 0.74 * clamp((t - at) / 0.65, 0, 1);
            dummy.updateMatrix();
            canvas.setMatrixAt(canvas.count++, dummy.matrix);
        }
        if (canvas.count) canvas.instanceMatrix.needsUpdate = true;
        dummy.scale.y = 1;
        const owner = s.post?.owner;
        signal.material.color.set(owner === 0 ? 0xffbd63 : owner === 1 ? 0x68b4ff : 0x988d79);
        radio.visible = signal.visible = !arena(s.mode);
        ammoRack.visible = s.mode !== 'panzerfaust';
        racks.count = signs.health.count = signs.ammo.count = groups.ammo.count = groups.health.count = 0;
        for (const p of s.packs || packs) {
            if (!ammoRack.visible && p.kind === 'ammo') continue;
            if (p.rack) racks.setMatrixAt(racks.count++, dummy.matrix.makeTranslation(p.x, p.y, p.z));
            if (p.owner === -1 && t < p.ready) continue;
            if (p.rack) {
                const mark = signs[p.kind];
                mark.setMatrixAt(mark.count++, dummy.matrix.makeTranslation(p.x, p.y, p.z));
            }
            const group = groups[p.kind];
            const f = p.origin ? clamp((t - p.born) / (p.ready - p.born), 0, 1) : 1;
            const y = p.y + (p.rack ? 0.677 : 0.018);
            dummy.position.set(p.x, y, p.z);
            if (f < 1) {
                dummy.position.lerp(p.origin, 1 - f);
                dummy.position.y += 1.3 * f * (1 - f);
            }
            dummy.rotation.set(0, p.rack ? Math.PI / 2 : p.x * 2.7, (1 - f) * 1.25);
            dummy.updateMatrix();
            group.setMatrixAt(group.count++, dummy.matrix);
        }
        racks.instanceMatrix.needsUpdate = true;
        signs.health.instanceMatrix.needsUpdate = signs.ammo.instanceMatrix.needsUpdate = true;
        groups.health.instanceMatrix.needsUpdate = groups.ammo.instanceMatrix.needsUpdate = true;
    };
}

function gadget(box, key) {
    const dark = key === 'pistol' || key === 'mortar' ? Gunmetal.barrel : 0x323837,
        leather = 0x784934;
    if (key === 'knife') {
        // Stepped silhouette and a bright bevel that catches the rim light.
        box(0, 0, 0.026, 0.067, 0.088, 0.238, leather);
        for (let i = 0; i < 8; i++) box(0, 0, 0.123 - i * 0.028, 0.075, 0.092, 0.008, i % 3 === 0 ? webbing : 0x432d24);
        box(0, 0, 0.154, 0.087, 0.094, 0.032, edge);
        box(0, 0, -0.106, 0.084, 0.162, 0.026, 0xb38a51);
        box(0, 0.01, -0.27, 0.032, 0.072, 0.3, 0x899899);
        box(0, -0.026, -0.27, 0.026, 0.014, 0.3, 0xe4eeed);
        for (const sign of [-1, 1]) box(sign * 0.016, 0.021, -0.258, 0.003, 0.012, 0.23, 0x526266);
        for (let i = 0; i < 7; i++) {
            const h = 0.07 - i * 0.01;
            box(0, -0.003 + i * 0.004, -0.428 - i * 0.017, 0.028, h, 0.018, 0xaab8b8);
            box(0, -0.003 + i * 0.004 - h / 2, -0.428 - i * 0.017, 0.022, 0.009, 0.018, 0xf6f7ed);
        }
    } else if (key === 'mortar') {
        const barrel = Gunmetal.receiver;
        for (let i = -3; i <= 3; i++) {
            const width = [0.22, 0.21, 0.177, 0.118][Math.abs(i)];
            box(0, 0.029 * i, -0.232, width, 0.03, 0.87, i > 1 ? Gunmetal.edge : barrel);
            for (const z of [0.11, -0.16, -0.601])
                box(0, i * 0.033, z, width + 0.027, 0.034, 0.058, z === -0.16 ? 0x9a7848 : dark);
        }
        for (const sign of [-1, 1]) {
            box(sign * 0.123, -0.058, -0.21, 0.041, 0.092, 0.45, edge);
            box(sign * 0.144, -0.058, -0.241, 0.007, 0.063, 0.071, gold);
            for (let i = 0; i < 5; i++) box(sign * 0.046, 0.106, -0.326 + 0.026 * i, 0.018, 0.009, 0.012, enamel);
        }
        box(0, -0.094, 0.04, 0.131, 0.15, 0.119, leather);
        box(0, 0.12, -0.06, 0.105, 0.067, 0.117, 0x303934);
        for (let i = 0; i < 5; i++)
            box((i - 2) * 0.016, 0.134 - 0.005 * (i - 2) ** 2, 0.001, 0.012, 0.012, 0.007, gold);
        box(0, 0.089, -0.48, 0.121, 0.023, 0.026, webbing);
    } else if (key === 'flame') {
        box(0, 0, -0.07, 0.11, 0.113, 0.48, Gunmetal.receiver);
        box(0, -0.075, 0.031, 0.068, 0.22, 0.085, leather);
        box(0, 0.018, -0.44, 0.059, 0.065, 0.52, Gunmetal.barrel);
        box(0.043, -0.024, -0.46, 0.021, 0.019, 0.43, 0x985e35);
        for (const z of [-0.22, -0.32, -0.56, -0.65])
            box(0, 0.012, z, 0.124, 0.126, 0.034, z === -0.32 ? 0xc07e38 : dark);
        box(0, 0.02, -0.698, 0.087, 0.092, 0.073, 0x251e19);
        box(0, 0.082, -0.13, 0.075, 0.065, 0.045, 0xad814b);
        box(0, 0.082, -0.104, 0.055, 0.045, 0.009, enamel);
        box(-0.006, 0.092, -0.096, 0.009, 0.023, 0.008, 0xbc2817);
        for (let i = 0; i < 10; i++)
            box(0.042 + 0.022 * i, -0.055 - 0.13 * Math.sin(i * 0.25), 0.08 + 0.04 * i, 0.048, 0.057, 0.054, edge);
    } else if (key === 'launcher') {
        for (let i = 0; i < 5; i++) {
            const size = 0.165 - 0.017 * Math.abs(i - 2);
            box(0, 0.01, -0.19, size, 0.038, 0.97, olive);
            box(0, 0.01 + (i - 2) * 0.031, -0.19, size, 0.035, 0.97, i === 4 ? 0x85805b : olive);
        }
        for (const z of [0.2, -0.33, -0.59]) {
            box(0, 0.014, z, 0.179, 0.137, 0.039, dark);
            box(0, 0.014, z, 0.139, 0.176, 0.039, dark);
        }
        box(0, 0.02, -0.754, 0.215, 0.213, 0.217, 0x897d48);
        box(0, 0.02, -0.893, 0.171, 0.172, 0.12, 0xb6a066);
        box(0, 0.02, -0.948, 0.132, 0.132, 0.076, 0xba9e66);
        box(0, 0.02, 0.307, 0.14, 0.133, 0.04, edge);
        for (let i = 0; i < 4; i++) box(0.003, 0.088, 0.08 - i * 0.038, i === 1 ? 0.06 : 0.082, 0.005, 0.01, enamel);
    } else if (key === 'pistol') {
        box(0, 0.03, 0, 0.082, 0.08, 0.356, dark);
        box(0, 0.064, -0.01, 0.079, 0.047, 0.336, Gunmetal.receiver);
        box(0, -0.076, 0.071, 0.074, 0.183, 0.105, leather);
        for (let i = 0; i < 6; i++) box(0, 0.065, 0.09 + i * 0.009, 0.083, 0.045, 0.004, Gunmetal.edge);
        for (const k of [-1, 1]) box(k * 0.025, 0.095, 0.113, 0.021, 0.022, 0.03, Gunmetal.edge);
        box(0, 0.099, -0.145, 0.015, 0.022, 0.02, Gunmetal.edge);
    } else if (key === 'mine') {
        for (let i = 0; i < 3; i++) box(0, 0.059, 0, 0.313 - i * 0.05, 0.101, 0.21 + i * 0.05, olive);
        box(0, 0.122, 0, 0.206, 0.032, 0.205, 0x787955);
        box(0, 0.143, 0, 0.1, 0.016, 0.105, edge);
        for (const k of [-1, 1]) for (const j of [-1, 1]) box(k * 0.122, 0.113, j * 0.086, 0.027, 0.014, 0.028, gold);
    } else if (key === 'bomb' || key === 'satchel') {
        box(0, 0.091, 0, 0.387, 0.18, 0.222, key === 'bomb' ? 0xb35035 : olive);
        for (const k of [-1, 1]) box(k * 0.13, 0.09, 0, 0.044, 0.189, 0.236, webbing);
        box(0, 0.12, 0.12, 0.132, 0.109, 0.032, dark);
        box(0, 0.133, 0.138, 0.101, 0.045, 0.009, 0x53af98);
        for (let i = -1; i <= 1; i++) box(i * 0.028, 0.094, 0.14, 0.016, 0.014, 0.012, i === 1 ? enamel : gold);
    } else {
        const tint = key === 'smoke' ? 0xbac1c4 : key === 'support' ? 0xc46337 : olive;
        box(0, 0.041, 0, 0.128, 0.187, 0.119, tint);
        box(0, 0.137, 0, 0.09, 0.045, 0.087, dark);
        box(0, 0.158, 0.016, 0.061, 0.022, 0.124, webbing);
        box(0, 0.091, 0, 0.13, 0.024, 0.122, key === 'smoke' ? teal : gold);
        for (let i = 0; i < 4; i++) box(0, 0.062 - i * 0.032, 0, 0.131, 0.006, 0.121, edge);
    }
}

export function heldItem(key) {
    if (key === 'ammo' || key === 'health') return model(box => pouch(box, key === 'health'));
    return model((box) => gadget(box, key), key !== 'satchel');
}

// The first-person overlay and the character rig sample a single action clock.
export function swingPose(a, time) {
    const t = clamp((time - (a.swing ?? -5)) / 0.47, 0, 1);
    return Math.sin(Math.PI * Math.pow(t, 0.68));
}

export function shovePose(a, time, reduced) {
    const t = (time - a.shovedAt) / 0.42;
    if (!(t > 0 && t < 1)) return 0;
    // A quick two-handed extension, then ease the weight back to the shoulder.
    const reach = t < 0.3 ? t / 0.3 : (1 - t) / 0.7;
    return reach * reach * (3 - 2 * reach) * (reduced ? 0.2 : 1);
}

export function handTools(overlay) {
    const hand = new T.Group();
    const items = {
        health: model((box) => pouch(box, true)),
        ammo: model((box) => pouch(box, false)),
        syringe: model((box) => aidTool(box, 1, false)),
        adrenaline: model((box) => aidTool(box, 1, true)),
        tool: model((box) => aidTool(box, 2, false)),
    };
    for (const key of [
        'knife',
        'grenade',
        'pistol',
        'mine',
        'smoke',
        'satchel',
        'bomb',
        'support',
        'launcher',
        'flame',
        'mortar',
    ])
        items[key] = heldItem(key);
    for (const item of Object.values(items)) hand.add(item);
    const glove = model((box) => {
        box(0.04, -0.127, 0.075, 0.15, 0.235, 0.17, olive);
        box(0.04, -0.022, 0.046, 0.14, 0.123, 0.16, 0x613d2a);
        for (let i = 0; i < 4; i++) box(0.002, 0.028 - i * 0.027, 0.06, 0.085, 0.023, 0.093, 0x835738);
        box(0.088, 0.032, 0.091, 0.054, 0.084, 0.064, 0x835738);
    });
    hand.add(glove);
    overlay.add(hand);
    return (p, time, bob, reduced = false) => {
        const key = p?.hp ? gear(p) : null;
        const name = items[key] ? key : null;
        hand.visible = !!name;
        if (!name) return false;
        for (const key in items) items[key].visible = key === name;
        const pack = (p.slot === 6 && name !== 'mortar') || name === 'mine';
        glove.position.set(pack ? 0.079 : 0, pack ? 0 : -0.08, pack ? 0.083 : 0);
        const swing = clamp(1 - (time - p.usedAt) / 0.39, 0, 1);
        hand.position.set(
            0.182,
            (pack ? -0.255 : -0.174) + bob - 0.09 * Math.sin(Math.PI * swing),
            -0.66 - swing * 0.14,
        );
        hand.rotation.set(pack ? 0.16 : -0.51, -0.39, pack ? -0.12 : 0.34, 'XYZ');
        hand.scale.setScalar(pack ? 0.59 : 0.72);
        if (name === 'knife') {
            const f = swingPose(p, time) * (reduced ? 0.22 : 1);
            hand.position.set(0.209 - 0.2 * f, -0.144 + bob + 0.064 * f, -0.457 - 0.129 * f);
            hand.rotation.set(0.72 - 0.64 * f, 0.53 + 0.76 * f, -0.41 - 1.08 * f, 'YXZ');
            glove.position.set(-0.011, -0.01, -0.021);
            hand.scale.setScalar(0.78);
        } else if (name === 'mortar') {
            const kick = reduced ? 0 : clamp(1 - (time - (p.loft ?? -5)) * 3.8, 0, 1);
            hand.position.set(0.246, -0.222 + bob - 0.057 * kick, -0.579 + 0.042 * kick);
            hand.rotation.set(0.49 + 0.072 * kick, 0.025, -0.073, 'YXZ');
            glove.position.set(0.028, -0.132, -0.001);
            hand.scale.setScalar(0.82);
        } else if (name === 'launcher' || name === 'flame' || name === 'pistol') {
            const kick = clamp(1 - (time - p.shot) * 7, 0, 1);
            // The broad shoulder prop recoils away from the sight line.
            // Keep the emerging projectile clear of the foreground overlay.
            const heavy = name !== 'pistol';
            const motion = heavy && reduced ? 0 : kick;
            hand.rotation.set(0.072 + motion * (heavy ? 0.044 : 0.17), heavy ? 0.153 : 0.19, 0.015);
            hand.position.set(heavy ? 0.236 + motion * 0.057 : 0.184,
                (heavy ? -0.187 - motion * 0.062 : -0.146) + bob - 0.13 * Math.sin(p.reload * 2.15),
                -0.55 + motion * 0.052);
            glove.position.set(0.015, -0.09, 0.042);
        }
        const push = shovePose(p, time, reduced);
        hand.position.z -= 0.17 * push;
        hand.position.x -= 0.06 * push;
        hand.rotation.z += 0.26 * push;
        return items[name];
    };
}
