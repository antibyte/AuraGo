import assert from 'node:assert/strict';
import { BoxGeometry, Group, InstancedMesh, Mesh, MeshBasicMaterial, Matrix4, PerspectiveCamera, Color } from 'three';
import { cameraFrame, retiredUnits, settledStones } from '../ui/js/desktop/apps/voxel-territory/retention.js';
import { fieldStores } from '../ui/js/desktop/apps/voxel-territory/equipment.js';
import { teamTags } from '../ui/js/desktop/apps/voxel-territory/team-tags.js';
import { makeWorld } from '../ui/js/desktop/apps/voxel-territory/world.js';

export function checkRetention() {
    const world = makeWorld(0), frame = cameraFrame();
    const camera = new PerspectiveCamera(90, 1, 0.04, 100);
    camera.position.set(-56, 1, 4);
    frame.update(camera);
    assert.ok(frame.contains(-51.8, 1, 0, 0.3), 'edge of model still visible');
    assert.ok(!frame.contains(-56, 1, 6, 0.3));
    const root = new Group(), bodies = retiredUnits(root, frame.contains);
    const node = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
    node.position.set(-56, 0.5, 0);
    root.add(node);
    const model = { root: node, life: 3, corpse: true };
    const units = [model];
    bodies.release(units, { id: 0, life: 3, hp: 100 }, world);
    assert.equal(units[0], model, 'revive duplicated the patient');
    bodies.release(units, { id: 0, life: 4, hp: 100 }, world);
    assert.equal(units[0], null);
    bodies.update(world);
    assert.equal(node.parent, root, 'visible pose removed on respawn');

    const history = { inView: frame.contains };
    const pool = size => {
        const mesh = new InstancedMesh(node.geometry, node.material, size);
        mesh.count = 0;
        return mesh;
    };
    const stone = pool(1), settled = settledStones(world, pool, history);
    stone.setMatrixAt(0, new Matrix4().makeScale(0.2, 0.2, 0.2).setPosition(-56, 0.1, 0));
    stone.setColorAt(0, new Color(0x483831));
    stone.count = 1;
    assert.ok(settled.keep(stone));
    settled.update(false);
    assert.equal(history.stones.length, 1);
    assert.equal(stone.count, 0, 'transferred stone still drawn twice');
    const stores = fieldStores(root, 0, history, world);
    const item = { owner: 2, kind: 'health', born: 0, expires: 30, x: -56, y: 0, z: 0 };
    stores({ packs: [item] }, 21);
    stores({ packs: [] }, 22);
    assert.equal(history.bags.length, 0, 'retained a pickup');
    stores({ packs: [item] }, 29);
    stores({ packs: [] }, 31);
    assert.equal(history.bags.length, 1);
    camera.rotation.y = Math.PI;
    frame.update(camera);
    bodies.update(world);
    stores({ packs: [] }, 32);
    settled.update(false);
    assert.equal(node.parent, null);
    assert.equal(history.stones.length + history.bags.length, 0);
    camera.rotation.y = 0;
    frame.update(camera);
    camera.fov = 15;
    camera.updateProjectionMatrix();
    frame.update(camera);
    assert.ok(!frame.contains(-52, 1, 0, 0.1), 'zoom not applied');

    const tags = [], labels = teamTags({ append(tag) { tags.push(tag); } },
        () => ({ style: {}, classList: { toggle(name, on) { this.mask = on; } }, removeAttribute() {} }), k => k);
    const a = { id: 0, x: -56, y: 0, z: 0, height: 1.75, hp: 100, team: 0 };
    const b = { ...a, id: 1, z: 2, disguise: 9 };
    const s = { actors: [a, b], time: 4, botsOnly: true };
    const view = { world: () => world, project: () => [0.4, 0.4] };
    labels.update(s, view, a);
    assert.ok(!tags[1].hidden && tags[1].classList.mask);
    a.team = 1;
    labels.update(s, view, a);
    assert.ok(tags[1].hidden, 'disguise exposed to opponent');
    labels.update(s, view, null);
    assert.ok(tags.every(tag => tag.hidden), 'free camera leaked team tags');
}
