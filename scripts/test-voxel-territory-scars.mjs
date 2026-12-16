import assert from 'node:assert/strict';
import { Color, Matrix4, MeshBasicMaterial, Scene, Vector3 } from 'three';
import { impactCover } from '../ui/js/desktop/apps/voxel-territory/devices.js';
import { FRAME, FALL } from '../ui/js/desktop/apps/voxel-territory/erosion.js';
import { excavation } from '../ui/js/desktop/apps/voxel-territory/excavation.js';
import { highGround } from '../ui/js/desktop/apps/voxel-territory/landview.js';
import { createMatch, snapshot } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { Batch, machinery } from '../ui/js/desktop/apps/voxel-territory/scenery.js';
import { makeWorld } from '../ui/js/desktop/apps/voxel-territory/world.js';

function setup(index, history = {}) {
    const view = makeWorld(index);
    const scene = new Scene(), material = new MeshBasicMaterial();
    const cut = view.carving = excavation(view, Batch);
    const render = highGround(view, scene, material, material, [], null, history);
    const update = machinery(view, scene, material, material);
    return {
        scene, history, view,
        geometry(b) {
            const batch = new Batch(null, cut);
            batch.box(b.x, b.y + b.h / 2, b.z, b.w, b.h, b.d, 0x888888, 1, b.serial);
            batch.finish(scene, material);
        },
        draw(s, events = []) {
            cut.sync(s.cuts);
            view.open = s.stage === 2;
            render(s, 2, events, false, true);
            update(s, 2, true);
            scene.updateMatrixWorld(true);
        },
        dispose() {
            scene.traverse(m => {
                m.geometry?.dispose();
                if (m.isInstancedMesh) {
                    m.material.dispose();
                    m.dispose();
                }
            });
            material.dispose();
        },
    };
}

function mark(g, box, tx, ty, tz, axis = 0) {
    const hit = { box, distance: 2, range: 2, axis };
    const contact = { type: 'shot', tx, ty, tz };
    return impactCover(g, hit, contact, +(axis === 0), 0, +(axis === 2), 20, g.actors[0]);
}

function gateScars(index) {
    const g = createMatch({ index }), w = g.world;
    const r = setup(index);
    const { leaf, raised, beam } = w.gate;
    // The depot has a real seam between the two door halves.
    const e = mark(g, leaf, leaf.x0, 2.2, leaf.z + (w.pass ? 0.17 : 0));
    assert.equal(e.part, leaf.serial);
    const s = snapshot(g);
    r.draw(s, w.pass ? [e, mark(g, leaf, leaf.x0, 2.2, leaf.z)] : [e]);
    assert.equal(r.history.marks.length, 1, 'a mark needs an actual supporting slat');
    const mesh = r.scene.getObjectByName('Gate scars');
    assert.ok(mesh?.count && mesh.parent === r.view.gate.node, 'mark detached from the moving leaf');
    const position = () => {
        const m = new Matrix4();
        mesh.getMatrixAt(0, m);
        return new Vector3().setFromMatrixPosition(m).applyMatrix4(mesh.matrixWorld);
    };
    const closed = position();
    assert.ok(Math.abs(closed.y - e.ty) < 0.06);
    s.stage = 2;
    r.draw(s);
    if (w.pass) {
        assert.equal(mesh.count, 0, 'depot gate removed with marks still visible');
    } else {
        const open = position();
        assert.ok(Math.abs(open.y - closed.y - 4) < 0.001);
        const turn = w.site.landmark[2] === 'light';
        if (turn) assert.ok(Math.abs(open.x - leaf.x) < 0.01 && open.z > leaf.z);
        const e2 = turn ? mark(g, raised, raised.x, 6, raised.z0, 2) : mark(g, raised, raised.x0, 6, raised.z);
        r.draw(s, [e2]);
        assert.equal(r.history.marks.length, 2);
        // Replay the actual frame cut before the broken-cover array changes.
        s.cuts.push([0, 0, 0, 0, 0, 0, beam.serial, FRAME]);
        r.draw(s, [e2]);
        assert.equal(mesh.count, 0);
        assert.equal(r.history.marks.length, 0);
    }
    r.dispose();
}

function wallScars() {
    const g = createMatch({ index: 1 });
    const add = w => w.box(58, 25, 1, 8, 4, 'wall');
    const wall = add(g.world);
    const before = setup(1);
    before.geometry(add(before.view));
    const hits = Array.from({ length: 10 }, (_, i) => mark(g, wall, wall.x0, 1.56, 22.05 + i * 0.625));
    const s = snapshot(g);
    assert.ok(hits.every((e, i) => e.cut === 'chip' && e.cutIndex === i));
    before.draw(s, hits);
    const mesh = before.scene.getObjectByName('Surface scars');
    assert.equal(before.history.marks.length, hits.length);
    assert.ok(mesh.count >= hits.length * 3);
    const forms = new Set(), matrix = new Matrix4(), color = new Color();
    for (let i = 0; i < mesh.count; i++) {
        mesh.getColorAt(i, color);
        assert.ok(Math.max(color.r, color.g, color.b) < 0.09, 'bright impact rim');
        mesh.getMatrixAt(i, matrix);
        forms.add(matrix.elements.slice(0, 11).join(','));
    }
    assert.ok(forms.size >= 8, 'identical scars on every face');
    const replay = setup(1, before.history);
    replay.geometry(add(replay.view));
    replay.draw(s);
    const restored = replay.scene.getObjectByName('Surface scars');
    assert.equal(restored.count, mesh.count);
    assert.deepEqual(restored.instanceMatrix.array, mesh.instanceMatrix.array);
    before.dispose();
    // A partial collapse cuts across the row. Preserve all supported marks.
    s.cuts.push([57, 0, 20, 59, 4, 25, wall.serial, FALL]);
    replay.draw(s);
    assert.equal(replay.history.marks.length, 5);
    assert.ok(replay.history.marks.every(e => e.tz > 25));
    s.cuts.push([57, 0, 25, 59, 4, 30, wall.serial, FALL]);
    replay.draw(s);
    assert.equal(restored.count, 0);
    replay.dispose();
}

export function checkScars() {
    wallScars();
    for (const index of [0, 1, 6]) gateScars(index);
    console.log('Dark irregular scars, cut replay, moving leaves and frame loss passed');
}
