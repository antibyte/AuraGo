import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Quaternion, Vector3 } from 'three';
import { breach } from '../ui/js/desktop/apps/voxel-territory/erosion.js';
import { createMatch, snapshot } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { armory } from '../ui/js/desktop/apps/voxel-territory/units.js';
import { clear, floorAt } from '../ui/js/desktop/apps/voxel-territory/world.js';

// Use the actual stepped street cuts and rendered joints. Isolate the road
// from scenery so a random wall cannot support the limb under test.
function street(index, kind) {
    const w = createMatch({ index }).world;
    w.bins = w.bins.map(() => []);
    w.walls = [];
    w.decks = [];
    w.structures = [];
    w.slopes = [];
    if (kind) breach(w, { kind, x: 0, y: 0.05, z: 0 });
    return w;
}

function casualty(base, w, kind, seed) {
    const angle = seed * 2.39996323;
    const r = kind === 'launcher' ? 1.06 + (seed % 11) * 0.047 : 0.63 + (seed % 17) * 0.205;
    const x = r * Math.cos(angle), z = r * Math.sin(angle), y = floorAt(w, x, z);
    const yaw = angle + 0.1 + Math.PI * (seed % 5) / 4;
    const height = [1.75, 1.18, 0.56][seed % 3];
    const fall = { speed: seed % 4 === 0 ? 4 : 0, from: yaw + (seed % 2) * Math.PI };
    if (seed % 7 === 0) fall.launch = {
        x: x - 0.45 * Math.cos(yaw), y: y + 0.25, z: z - 0.45 * Math.sin(yaw),
        vx: 1.55 * Math.cos(yaw), vy: 2.5, vz: 1.55 * Math.sin(yaw), height, at: 0,
    };
    return { ...base, id: seed % 4, life: 8, deaths: 1, hit: 0, hp: 0, down: 30,
        x, y, z, yaw, pitch: Math.cos(seed) * 0.82, height, speed: 0, pace: seed * 0.9, fall };
}

function observe(kit, w) {
    const { root, update } = kit.soldier(0, 1, 1);
    const [body, ...thighs] = root.children;
    const limbs = [...thighs, ...body.children.slice(3, 5)];
    const nodes = [body, body.children[2], ...limbs.flatMap(n => [n, n.children[0], n.children[0].children[0]])];
    const floor = (x, z, y) => floorAt(w, x, z, y);
    const room = (x, z, y) => clear(w, x, z, y, 0.28, 0.55);
    return (actor, t) => {
        update(actor, t, false, floor, room, false, w, []);
        root.updateMatrixWorld(true);
        return nodes.map(n => ({
            point: new Vector3().setFromMatrixPosition(n.matrixWorld),
            turn: n.getWorldQuaternion(new Quaternion()),
            // Swing of the bone relative to its parent, excluding twist.
            bend: Math.acos(Math.max(-1, 1 - 2 * (n.quaternion.x ** 2 + n.quaternion.z ** 2))),
        }));
    };
}

export function checkWoundedJoints() {
    const kit = armory(JSON.parse(readFileSync('ui/3d/voxel-territory/kit.json')));
    const base = snapshot(createMatch({ index: 1 })).actors[1];
    // Reproducible cases from a sweep across steps, including the side
    // of a deep crater, overlapping knees on flat ground and a low throw.
    for (const [index, kind, seeds] of [
        [1, null, [4, 40, 49]], [1, 'launcher', [7, 72, 113]],
        [1, 'support', [22, 42, 43, 44, 45, 61, 63, 79, 95, 113, 130]], [0, 'support', [33, 64, 80]],
    ]) {
        const w = street(index, kind);
        for (const seed of seeds) {
            const down = casualty(base, w, kind, seed), draw = observe(kit, w);
            const up = { ...down, hp: 50, down: 0, fall: null, height: 1.75 };
            let last = draw(down, 0), roll = 0;
            for (let frame = 1; frame <= 480; frame++) {
                const rising = frame >= 360;
                const next = draw(rising ? up : down, frame / 60);
                for (const [j, joint] of next.entries()) {
                    const d = joint.point.distanceTo(last[j].point);
                    const turn = joint.turn.angleTo(last[j].turn);
                    const label = [index, kind, seed, frame, j].join('/');
                    assert.ok(Number.isFinite(d + turn), 'invalid pose ' + label);
                    if (frame > 78 && !rising) {
                        if (!j) roll += turn;
                        assert.ok(d < (j ? 0.14 : 0.06), 'joint jumped ' + label);
                        assert.ok(turn < 0.85, 'axial flip ' + label);
                    }
                    if (j === 1) assert.ok(joint.bend < 1.18, 'neck overextended ' + label);
                    if (j === 3 || j === 6) assert.ok(joint.bend < 2.56, 'knee folded through thigh ' + label);
                    if (j === 9 || j === 12) assert.ok(joint.bend < 2.61, 'elbow folded through arm ' + label);
                    if (frame === 360) assert.ok(d < 1e-5, 'revival reset ' + label);
                    if (rising) assert.ok(d < 0.18 && turn < 0.85, 'rise jumped ' + label);
                }
                last = next;
            }
            assert.ok(roll < 4, 'continued to spin ' + seed);
            // The stance may straddle a lower tread. Compare with a fresh
            // upright character on exactly that pair of footholds.
            const standing = observe(kit, w)(up, 8);
            assert.ok(last[1].point.distanceTo(standing[1].point) < 0.06, 'failed to stand ' + seed);
        }
    }

    const w = street(1, 'support'), down = casualty(base, w, 'support', 95);
    const late = observe(kit, w)(down, 3.5);
    for (const hz of [30, 60, 144]) {
        const draw = observe(kit, w);
        for (let frame = 0; frame < hz * 3.5; frame++) draw(down, frame / hz);
        for (const [j, joint] of draw(down, 3.5).entries()) {
            assert.ok(joint.point.distanceTo(late[j].point) < 1e-6);
            assert.ok(joint.turn.angleTo(late[j].turn) < 1e-6);
        }
    }
    // Remove support in the middle of a raised-hand gesture. The hand
    // must not snap back to the sleeping pose before the drop starts.
    const road = street(1), draw = observe(kit, road);
    const casualtyAtRest = { ...base, id: 0, life: 8, deaths: 1, hit: 0, hp: 0, down: 30,
        x: 0, y: 0, z: 0, yaw: -Math.PI / 2, pitch: 0, height: 1.75, speed: 0, pace: 0,
        fall: { speed: 0, from: -Math.PI / 2 } };
    const waving = draw(casualtyAtRest, 3.03);
    assert.ok(Math.max(waving[10].point.y, waving[13].point.y) > 0.45);
    breach(road, { kind: 'support', x: 0, y: 0.05, z: 0 });
    const waking = draw(casualtyAtRest, 3.04);
    assert.ok(waking.every((n, i) => n.point.distanceTo(waving[i].point) < 0.04), 'lost the active gesture');
    const landed = draw(casualtyAtRest, 6);
    assert.ok(landed[0].point.y < -0.8, 'body did not follow removed support');
    assert.ok(draw(casualtyAtRest, 7)[0].point.distanceTo(landed[0].point) < 0.01, 'hips kept moving after landing');
    kit.dispose();
}
