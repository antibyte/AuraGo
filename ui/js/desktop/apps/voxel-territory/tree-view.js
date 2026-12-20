import { Group, Vector3 } from 'three';
import { clamp } from './maps.js';
import { hinge } from './timber.js';
import { fallenBranches } from './fallen-foliage.js';
export { settleBranches } from './fallen-foliage.js';

// The landing cut already owns the wood and its collision. Move its actual
// meshes about the snapped end so later cuts also remove moving branches.
function rebound(tree, time, reduced) {
    const { crown, origin, axis, contact, speed, span } = tree.landing;
    const age = Math.max(0, time - contact);
    const done = reduced || age >= 0.72;
    // The crown compresses on contact. Its first rebound and a much smaller
    // second one follow gravity, with most of the lift at the free end.
    let t = Math.max(0, age - 0.055), v = speed;
    if (t > 2 * v / 9.81) {
        t -= 2 * v / 9.81;
        v *= 0.39;
    }
    const height = done ? 0 : Math.max(0, t * (v - 4.905 * t));
    const flex = done ? 0 : Math.sin(age * 28) * Math.exp(-7 * age) * Math.min(1, (0.72 - age) * 7);
    const angle = Math.atan2(0.78 * height, span);
    crown.scale.y = 1 - 0.18 * flex;
    for (const part of [tree.logs, crown]) {
        if (!part) continue;
        part.quaternion.setFromAxisAngle(axis, angle);
        part.position.copy(origin).applyQuaternion(part.quaternion).negate().add(origin);
        part.position.y += 0.22 * height;
    }
    if (done) tree.landing = null;
}

// Retain each authored bough, frond and snow cap. Only the trunk is replaced
// by collision-backed short log sections when it reaches the street.
export function grove(world, root, material, Batch, ground) {
    const trees = new Map(), axis = new Vector3();
    let active, layer;
    function select(i) {
        const a = world.trees[i], node = new Group();
        node.name = 'Falling tree ' + i;
        node.position.set(a.x, 0, a.z);
        root.add(node);
        active = { node, a, i, stem: [], crown: [] };
        trees.set(a, active);
        layer = active.stem;
    }
    function section(name) {
        layer = active?.[name];
    }
    function plant(x, y, z, ...shape) {
        if (!layer) ground(x, y, z, ...shape);
        else layer.push([x - active.a.x, y, z - active.a.z, ...shape]);
    }
    function release(tree) {
        for (const mesh of tree.node.children) mesh.geometry.dispose();
        tree.node.clear();
    }
    function build(tree, pivot) {
        const batch = new Batch();
        release(tree);
        // Keep local coordinates in a single batch tile.
        for (const part of [tree.stem, tree.crown]) {
            for (const [x, y, z, w, h, d, tone, shade] of part) {
                const cut = part === tree.stem ? Math.max(0, pivot - (y - h / 2)) : 0;
                if (cut < h) batch.box(x + 8, y + cut / 2 - pivot, z + 8, w, h - cut, d, tone, shade);
            }
        }
        batch.finish(tree.node, material);
        for (const mesh of tree.node.children) mesh.geometry.translate(-8, 0, -8);
    }

    world.logRoot = a => {
        const tree = trees.get(a);
        if (!tree) return;
        if (!tree.logs) {
            tree.logs = new Group();
            tree.logs.name = 'Fallen trunk ' + tree.i;
            root.add(tree.logs);
        }
        return tree.logs;
    };

    world.landCrown = a => {
        const tree = trees.get(a);
        if (!tree || !tree.crown) return;
        const [start, ux, uz, extent, pivot] = a.fall;
        const length = a.h - pivot;
        const batch = new Batch(null, world.carving);
        batch.decor = true;
        batch.branches = [];
        const boxes = fallenBranches(world, a, tree.crown);
        for (const [x, y, z, right, top, far, tone, shade] of boxes) {
            batch.box((x + right) / 2, (y + top) / 2, (z + far) / 2,
                right - x, top - y, far - z, tone, shade);
        }
        const resting = new Group();
        resting.name = 'Fallen crown ' + tree.i;
        root.add(resting);
        batch.finish(resting, material);
        // The last angle is clamped at the ground. Use the preceding full
        // step for tip speed. Soft snow absorbs more of the impact.
        const arc = tree.arc ?? hinge(length);
        const span = Math.max(0.6, extent - 0.56);
        const speed = 60 * (arc.at(-2) - arc.at(-3)) * span;
        tree.landing = {
            crown: resting, span, contact: start + (arc.length - 1) / 60,
            speed: Math.min(1.82, speed * (world.site.mood === 'snow' ? 0.105 : 0.14)),
            origin: new Vector3(a.x + ux * 0.56, 0, a.z + uz * 0.56),
            axis: new Vector3(-uz, 0, ux),
        };
        release(tree);
        tree.node.visible = false;
        tree.crown = tree.stem = tree.arc = null;
    };

    function finish() {
        for (const tree of trees.values()) build(tree, 0);
        world.animateTrees = (time, reduced = false) => {
            for (const tree of trees.values()) {
                const { a, node } = tree;
                if (tree.landing) rebound(tree, time, reduced);
                if (!a.fall || !tree.crown) continue;
                if (a.settled) {
                    world.landCrown(a);
                    rebound(tree, time, reduced);
                    continue;
                }
                const [start, ux, uz, extent, pivot] = a.fall;
                const length = a.h - pivot;
                if (!tree.arc) {
                    tree.arc = hinge(length);
                    build(tree, pivot);
                }
                const arc = tree.arc, tick = clamp((time - start) * 60, 0, arc.length - 1);
                const i = Math.min(arc.length - 2, Math.floor(tick));
                const tilt = arc[i] + (arc[i + 1] - arc[i]) * (tick - i);
                node.quaternion.setFromAxisAngle(axis.set(uz, 0, -ux), tilt);
                // Fibres give way late. The broken end slides clear of its
                // stump and drops under gravity while the crown brushes down.
                const left = (arc.length - 1 - tick) / 60;
                const slide = clamp(1 - left / 0.53, 0, 1);
                const detach = Math.max(0, Math.sqrt(Math.max(0, pivot - 0.24) / 4.905) - left);
                const y = pivot - 4.905 * detach * detach;
                const drift = 0.56 * slide * slide * (3 - 2 * slide);
                node.position.set(a.x + ux * drift, y, a.z + uz * drift);
                node.scale.y = 1 + (Math.max(0.08, extent - 0.56) / length - 1) * Math.sin(tilt) ** 6;
            }
        };
    }
    return { select, plant, section, finish };
}
