import { Box3, Color, Frustum, Matrix4, Sphere } from 'three';
import { floorAt } from './world.js';

// Use the final camera (including zoom, head movement and flight) shared
// by both renderers. No visibility decision is sent to the simulation.
export function cameraFrame() {
    const frustum = new Frustum(), matrix = new Matrix4(), sphere = new Sphere();
    return {
        update(camera) {
            camera.updateMatrixWorld();
            matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
            frustum.setFromProjectionMatrix(matrix, camera.coordinateSystem, camera.reversedDepth);
        },
        contains(x, y, z, radius) {
            sphere.center.set(x, y, z);
            sphere.radius = radius + 0.06;
            return frustum.intersectsSphere(sphere);
        },
    };
}

// Leave the final pose in the uniform batches when the worker recycles
// a slot. The frozen rig has no actor, hit box, inventory or name tag.
export function retiredUnits(root, inView) {
    const retired = [], box = new Box3(), part = new Box3();
    function clear() {
        for (const body of retired) root.remove(body.node);
        retired.length = 0;
    }
    function update(world) {
        for (let i = retired.length - 1; i >= 0; i--) {
            const b = retired[i];
            const { x, y, z } = b.sphere.center;
            if (inView(x, y, z, b.sphere.radius) && (b.cuts === world.cuts.length ||
                Math.abs(floorAt(world, b.x, b.z, b.floor) - b.floor) < 0.15)) {
                b.cuts = world.cuts.length;
                continue;
            }
            root.remove(b.node);
            retired.splice(i, 1);
        }
    }
    function release(units, a, world) {
        const model = units[a.id];
        if (!model?.corpse || (model.life === a.life && (a.hp || a.fall))) return;
        model.corpse = false;
        const node = model.root;
        if (!node.visible) return;
        node.updateWorldMatrix(true, true);
        box.makeEmpty();
        node.traverseVisible(child => {
            if (!child.isMesh) return;
            if (!child.geometry.boundingBox) child.geometry.computeBoundingBox();
            box.union(part.copy(child.geometry.boundingBox).applyMatrix4(child.matrixWorld));
        });
        if (box.isEmpty()) return;
        const sphere = box.getBoundingSphere(new Sphere());
        const { x, y, z } = sphere.center;
        if (!inView(x, y, z, sphere.radius)) return;
        const floor = floorAt(world, x, z, y);
        // A cut and the next life can arrive together. Do not anchor a
        // still-falling pose to a different storey several metres below it.
        if (box.min.y > floor + 0.18) return;
        retired.push({ node, sphere, cuts: world.cuts.length, x, z, floor });
        units[a.id] = null;
    }
    return { clear, update, release };
}

// Copy settled pieces once. A quality switch rebuilds the instance buffer
// from plain transforms. At capacity new chips use the normal dust fade.
export function settledStones(world, pool, history) {
    const mesh = pool(4096), records = history.stones ??= [];
    mesh.name = 'Settled masonry';
    const matrix = new Matrix4(), color = new Color();
    let dirty = false, cuts = -1;
    function append(b) {
        mesh.setMatrixAt(mesh.count, b.matrix);
        mesh.setColorAt(mesh.count++, b.color);
        dirty = true;
    }
    for (const b of records) append(b);
    function keep(source) {
        if (!history.inView || records.length >= mesh.instanceMatrix.count || !source.count) return false;
        source.getMatrixAt(source.count - 1, matrix);
        const [x, y, z] = matrix.elements.slice(12, 15);
        const radius = matrix.getMaxScaleOnAxis() * 0.87;
        if (!history.inView(x, y, z, radius)) return false;
        const floor = floorAt(world, x, z, y);
        // The visibility sphere of a long horizontal plank reaches far
        // below it. Only the rotated box itself can touch the support.
        const m = matrix.elements;
        const height = 0.5 * (Math.abs(m[1]) + Math.abs(m[5]) + Math.abs(m[9]));
        if (y - height > floor + 0.022 || y + height < floor) return false;
        source.getColorAt(source.count - 1, color);
        const b = { x, y, z, radius, floor, matrix: matrix.clone(), color: color.clone() };
        records.push(b);
        append(b);
        source.count--;
        return true;
    }
    function update(reset) {
        if (reset) records.length = mesh.count = 0;
        for (let i = records.length - 1; i >= 0; i--) {
            const b = records[i];
            if (history.inView(b.x, b.y, b.z, b.radius) && (cuts === world.cuts.length ||
                Math.abs(floorAt(world, b.x, b.z, b.floor) - b.floor) < 0.022)) continue;
            const last = records.pop();
            mesh.count--;
            if (i < records.length) {
                records[i] = last;
                mesh.setMatrixAt(i, last.matrix);
                mesh.setColorAt(i, last.color);
                dirty = true;
            }
        }
        cuts = world.cuts.length;
        if (dirty && mesh.count) mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
        dirty = false;
    }
    return { keep, update };
}
