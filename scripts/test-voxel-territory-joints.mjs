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
    return (actor, t, events = []) => {
        update(actor, t, false, floor, room, false, w, events);
        root.updateMatrixWorld(true);
        return nodes.map(n => ({
            point: new Vector3().setFromMatrixPosition(n.matrixWorld),
            turn: n.getWorldQuaternion(new Quaternion()),
            local: n.quaternion.clone(),
            // Swing of the bone relative to its parent, excluding twist.
            bend: Math.acos(Math.max(-1, 1 - 2 * (n.quaternion.x ** 2 + n.quaternion.z ** 2))),
        }));
    };
}

// Measure the mesh after the handoff and any help gesture. A bound on
// the unsigned angle alone would also allow a backwards or sideways bend.
function anatomy(pose, label) {
    const neck = pose[1].local;
    assert.ok(2 * Math.acos(Math.min(1, Math.abs(neck.w))) <= 1.02001, 'neck twist ' + label);
    for (const i of [2, 5, 8, 11]) {
        const arm = i >= 8;
        const q = pose[i + 1].local;
        assert.ok(Math.hypot(q.y, q.z) < 1e-6, 'lateral hinge ' + label);
        assert.ok((arm ? 1 : -1) * q.x * q.w >= -1e-6, 'reversed hinge ' + label);
        assert.ok(pose[i + 1].bend <= (arm ? 2.51001 : 2.43001), 'folded hinge ' + label);
        const r = pose[0].turn.clone().invert().multiply(pose[i].turn);
        // The pelvis stays planted when the chest rises to call for help.
        assert.ok(2 * Math.atan2(Math.abs(r.y), Math.abs(r.w)) < (arm ? 1.65001 : 0.86), 'axial twist ' + label);
        if (!arm) {
            const foot = pose[i + 2].local;
            const pitch = 2 * Math.atan2(foot.x, foot.w);
            assert.ok(Math.hypot(foot.y, foot.z) < 1e-6 && pitch >= -0.75001 && pitch <= 0.42001, 'ankle ' + label);
        }
    }
}

export function checkWoundedJoints() {
    const kit = armory(JSON.parse(readFileSync('ui/3d/voxel-territory/kit.json')));
    const base = snapshot(createMatch({ index: 1 })).actors[1];
    // Reproducible cases from a sweep across steps, including the side
    // of a deep crater, overlapping knees on flat ground and a low throw.
    for (const [index, kind, seeds] of [
        [1, null, [4, 28, 38, 40, 49, 112]], [1, 'launcher', [7, 72, 103, 113]],
        [1, 'support', [22, 42, 43, 44, 45, 61, 62, 63, 66, 79, 95, 102, 113, 130]], [0, 'support', [33, 64, 80, 99]],
    ]) {
        const w = street(index, kind);
        for (const seed of seeds) {
            const down = casualty(base, w, kind, seed), draw = observe(kit, w);
            const up = { ...down, hp: 50, down: 0, fall: null, height: 1.75 };
            const release = down.fall.launch?.at ?? (down.height < 1 ? 0.12 : down.height < 1.6 ? 0.32 : 0.41);
            let last = draw(down, 0), roll = 0;
            for (let frame = 1; frame <= 480; frame++) {
                const rising = frame >= 360;
                const next = draw(rising ? up : down, frame / 60);
                if (!rising && frame / 60 > release) anatomy(next, [index, kind, seed, frame].join('/'));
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

    // Blend a live running pose directly into a heavy throw. Reapply
    // pressure from the opposite side while airborne and once at rest.
    const level = street(1);
    for (const hz of [30, 60, 144]) {
        const draw = observe(kit, level);
        const actor = casualty(base, level, null, 0);
        Object.assign(actor.fall.launch, { vx: 9.5, vy: 7.8, vz: -1.7 });
        draw({ ...actor, hp: 100, down: 0, speed: 4, fall: null }, -1 / hz);
        let last = draw(actor, 0);
        for (let i = 1; i <= 5 * hz; i++) {
            const t = i / hz, { x, y, z } = last[0].point;
            const impacts = i === hz / 2 || i === 3 * hz
                ? [{ type: 'blast', time: t - 0.001, x: x + 0.62, y: y - 0.3, z, radius: 5.6 }] : [];
            last = draw(actor, t, impacts);
            anatomy(last, 'throw/' + hz + '/' + i);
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
    anatomy(landed, 'lost support');
    assert.ok(landed[0].point.y < -0.8, 'body did not follow removed support');
    assert.ok(draw(casualtyAtRest, 7)[0].point.distanceTo(landed[0].point) < 0.01, 'hips kept moving after landing');
    kit.dispose();
}
