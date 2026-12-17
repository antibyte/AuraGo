import { Group, InstancedMesh, DynamicDrawUsage } from 'three';
import { maxActors } from './maps.js';

// WebGL shares the rig geometry with WebGPU. Keep the animated bones as
// the source for contacts, fragments and muzzle transforms between draws.
export function uniformInstances(root) {
    const batches = new Group(), pool = new Map(), replaced = [];
    root.add(batches);
    function gather(node) {
        node.updateWorldMatrix(false, false, true);
        if (!node.userData.uniformPart || node.material.transparent) return;
        const geometry = node.geometry;
        let batch = pool.get(geometry);
        if (!batch) {
            batch = new InstancedMesh(geometry, node.material, maxActors * 4);
            batch.instanceMatrix.setUsage(DynamicDrawUsage);
            batch.count = 0;
            batch.castShadow = batch.receiveShadow = true;
            pool.set(geometry, batch);
            batches.add(batch);
        }
        if (batch.count === batch.instanceMatrix.count) return;
        batch.setMatrixAt(batch.count++, node.matrixWorld);
        replaced.push(node);
    }
    function prepare() {
        batches.visible = false;
        for (const batch of pool.values()) batch.count = 0;
        root.traverseVisible(gather);
        for (const batch of pool.values()) {
            batch.visible = batch.count > 0;
            if (!batch.count) continue;
            batch.boundingSphere = null;
            batch.instanceMatrix.clearUpdateRanges();
            batch.instanceMatrix.addUpdateRange(0, batch.count * 16);
            batch.instanceMatrix.needsUpdate = true;
        }
        for (const node of replaced) node.visible = false;
        batches.visible = true;
    }
    function restore() {
        batches.visible = false;
        for (const node of replaced) node.visible = true;
        replaced.length = 0;
    }
    function dispose() {
        root.remove(batches);
        for (const batch of pool.values()) batch.dispose();
        pool.clear();
    }
    return { prepare, restore, dispose };
}
