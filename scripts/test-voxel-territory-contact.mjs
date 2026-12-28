import { completeRevive } from './test-voxel-territory-fieldwork.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Matrix4, MeshBasicMaterial, MeshLambertMaterial, Scene, Vector3 } from 'three';
import { createMatch, move, snapshot, step } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { sites } from '../ui/js/desktop/apps/voxel-territory/maps.js';
import { armory } from '../ui/js/desktop/apps/voxel-territory/units.js';
import { machinery } from '../ui/js/desktop/apps/voxel-territory/scenery.js';
import { placeConvoy, insideConvoy, separateConvoy } from '../ui/js/desktop/apps/voxel-territory/convoy.js';
import { retireFrame } from '../ui/js/desktop/apps/voxel-territory/stability.js';
import { predict } from '../ui/js/desktop/apps/voxel-territory/online-state.js';
import { sample } from '../ui/js/desktop/apps/voxel-territory/online-wire.js';
import { cell, clear, floorAt, sweep, trace, visible, withinReach } from '../ui/js/desktop/apps/voxel-territory/world.js';
import { steer } from '../ui/js/desktop/apps/voxel-territory/squad.js';
import { bed } from '../ui/js/desktop/apps/voxel-territory/passages.js';

function trackTravel() {
    const g = createMatch({ index: 6 }), scene = new Scene();
    const draw = machinery(g.world, scene, new MeshLambertMaterial(), new MeshBasicMaterial());
    const links = scene.getObjectByName('Track links');
    const m = new Matrix4();
    const position = i => {
        links.getMatrixAt(i, m);
        return new Vector3().setFromMatrixPosition(m);
    };
    const frame = (distance, yaw = 0, reduced = false) => {
        const objective = { ...g.objective, x: -40 + distance, yaw, odometer: distance };
        draw({ ...snapshot(g), objective }, 1, reduced);
        return Array.from({ length: links.count / 2 }, (_, i) => position(i * 2));
    };
    const start = frame(0), after = frame(0.12);
    for (const side of [-1, 1]) {
        for (const upper of [false, true]) {
            const j = start.findIndex(p => side * p.z > 0 && Math.abs(p.x) < 1 && (p.y > 0.5) === upper);
            assert.ok(j >= 0);
            const worldTravel = after[j].x + 0.12 - start[j].x;
            assert.ok(Math.abs(worldTravel - (upper ? 0.24 : 0)) < 1e-5, 'contact track slipped on the ground');
        }
    }
    assert.deepEqual(frame(0.12), after, 'stationary belt moved');
    assert.deepEqual(frame(12, 0.42, true), start, 'reduced motion kept animating');
    const turn = frame(0, 0.06);
    for (const [j, p] of start.entries()) {
        if (p.y < 0.15 && Math.abs(p.x) < 1)
            assert.ok(Math.abs(turn[j].x - p.x - p.z * 0.06) < 1e-5, 'incorrect turn direction');
    }
    scene.traverse(node => {
        node.geometry?.dispose();
        node.material?.dispose();
        if (node.isInstancedMesh) node.dispose();
    });
}

function walkAround() {
    const g = createMatch({ index: 6, botsOnly: true, teamSize: 16 });
    const w = g.world, a = g.actors[0], links = w.links;
    for (const b of g.actors.slice(1)) b.hp = b.down = 0;
    const x = -39, z = 1, path = [[x, z], [x + 5, z]], goal = { x: x + 6, z, y: 0 };
    for (const tank of [true, false]) for (const yaw of [0, 0.71, Math.PI / 2, -0.46]) {
        const t = placeConvoy(w, { tank, x, z, yaw, path, broken: !tank && yaw < 0 });
        const body = { x: x - 6, z, y: 0, height: 1.75, vy: 0 };
        sweep(w, body, 12, 0);
        assert.ok(!insideConvoy(t, body.x, body.z, body.y), 'long move ended inside the load');
        if (!yaw) assert.ok(body.x < x - t.halfLength, 'swept straight through the load');
        const pushed = { ...body, x, z };
        assert.ok(separateConvoy(w, pushed, clear) && !insideConvoy(t, pushed.x, pushed.z, pushed.y));
        assert.ok(!insideConvoy(t, x, z, bed) && !insideConvoy(t, x, z, 3.2));
        Object.assign(a, { x: x - 6, z, y: 0, yaw: 0, target: null, goal, job: 'work', way: null,
            perch: null, plan: null, recover: null, convoyPath: null, strideX: 0, strideZ: 0 });
        for (let i = 0; i < 180 && Math.hypot(a.x - goal.x, a.z - goal.z) > 0.55; i++) {
            const ox = a.x, oz = a.z;
            g.time += 1 / 30;
            steer(g, a, 1 / 30);
            assert.ok(!insideConvoy(t, a.x, a.z, a.y, a.height), 'bot overlapped load');
            assert.ok(Math.hypot(a.x - ox, a.z - oz) < 0.3, 'bot jumped through a corner');
        }
        assert.ok(Math.hypot(a.x - goal.x, a.z - goal.z) <= 0.55, 'detour stalled');
        assert.equal(links, w.links);
        placeConvoy(w, null);
        assert.ok(!insideConvoy(w.convoy, x, z, 0));
    }
}

function sightAndHitOrder() {
    const near = { x0: 0.6, x1: 0.8, z0: -1, z1: 1, y: 0, h: 2 };
    const far = { ...near, x0: 1.99, x1: 2.2 };
    const bins = [], walls = [far];
    for (let x = 0; x <= 3; x++) bins[cell(x, 0)] = walls;
    const w = { bins, smoke: [], blasts: [] };
    const a = { x: 0, z: 0, y: 1, height: 0 }, b = { ...a, x: 2 };
    assert.ok(visible(w, a, b), 'retain two centimetres of endpoint tolerance');
    walls.push(near);
    assert.ok(!visible(w, a, b) && !withinReach(w, a, b));
    const hit = {};
    assert.equal(trace(w, 0, 1, 0, 1, 0, 0, 2, hit), near.x0);
    assert.equal(hit.box, near);
}

function millContact() {
    for (const index of [3, 6]) {
        const g = createMatch({ index, botsOnly: true }), w = g.world;
        const { x, z, hub } = w.wheel;
        assert.ok(!w.walk[cell(x + 2, z)] && !clear(w, x + 2, z - 0.49));
        const hit = {};
        assert.ok(Math.abs(trace(w, x, hub, z - 2, 0, 0, 1, 2, hit) - 1.26) < 0.001);
        assert.equal(hit.box, w.wheel);
        for (const sign of [-1, 1]) for (const steps of [1, 80]) {
            const p = { x: x + sign * 4.2, z: z - 0.49, y: 0, height: 1.75, vy: 0 };
            assert.ok(clear(w, p.x, p.z));
            for (let i = 0; i < steps; i++) sweep(w, p, -sign * 8.4 / steps, 0);
            assert.ok((p.x - x) * sign > 2.8 && (p.x - x) * sign < 4, 'walked through the wheel');
        }
        // Two bots heading to one position on the far side must both
        // navigate around the paddles, without stacking at the destination.
        const pair = g.actors.slice(0, 2);
        for (const b of g.actors.slice(2)) b.hp = b.down = 0;
        for (const sign of [-1, 1]) {
            const goal = { x: x + sign * 5, z: z - 0.55, y: 0 };
            for (const a of pair) Object.assign(a, { x: x - sign * 5, z: goal.z - a.id, y: 0, vy: 0,
                goal, job: 'work', way: null, target: null, plan: null, strideX: 0, strideZ: 0 });
            for (let tick = 0; tick < 270; tick++) {
                g.time += 1 / 30;
                for (const a of pair) {
                    steer(g, a, 1 / 30);
                    assert.ok(clear(w, a.x, a.z, a.y, 0.34, a.height), 'bot entered mill geometry');
                }
                assert.ok(Math.hypot(pair[0].x - pair[1].x, pair[0].z - pair[1].z) > 0.67);
            }
            for (const a of pair) assert.ok(Math.hypot(goal.x - a.x, goal.z - a.z) < 1, 'mill detour stalled');
        }
        const scene = new Scene();
        const draw = machinery(w, scene, new MeshLambertMaterial(), new MeshBasicMaterial());
        retireFrame(w, w.landmark);
        draw(snapshot(g), 1, false);
        assert.ok(!scene.getObjectByName('Mill wheel').visible);
        assert.ok(clear(w, x + 2, z - 0.49));
        assert.equal(trace(w, x, hub, z - 2, 0, 0, 1, 2), 2);
    }
}

function crowdContact() {
    for (const teamSize of [8, 16]) {
        const g = createMatch({ index: 0, botsOnly: true, teamSize });
        const group = g.actors.slice(0, 4);
        for (const b of g.actors.slice(4)) b.hp = b.down = 0;
        for (const a of group) Object.assign(a, { x: -40, z: -34, y: 0, vy: 0, height: 1.75 });
        for (let tick = 0; tick < 180; tick++) {
            for (const a of group) {
                const dx = -40 - a.x, dz = -34 - a.z;
                const f = tick < 30 ? 0 : 3 / Math.max(0.1, Math.hypot(dx, dz));
                move(g, a, dx * f, dz * f, 1 / 30);
            }
            if (tick >= 29) for (const a of group) for (const b of group)
                if (b.id > a.id) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.67, 'stacked actors');
        }
    }
}

function parkedLandings() {
    for (const index of sites.keys()) {
        const g = createMatch({ index, team: 0, seed: 713 }), w = g.world;
        const p = g.actors[g.player];
        for (const a of g.actors) if (a !== p) a.hp = a.down = 0;
        for (const t of w.street.filter(t => ['car', 'lorry', 'tank'].includes(t.model))) {
            const parts = t.sections.map(i => w.walls[i]);
            const roof = parts[1].y + parts[1].h;
            const key = index + ' / ' + t.model + ' / ' + t.x;
            Object.assign(p, { x: t.x, z: t.z, y: 4, apex: 4, vy: 0, height: 1.75, hp: 100, pace: 0 });
            const landing = predict(w, p, Array.from({ length: 60 }, (_, i) => sample(i + 1, {})));
            for (let i = 0; i < 120; i++) move(g, p, 0, 0, 1 / 120);
            assert.equal(p.y, roof, key);
            assert.equal(landing.y, p.y, key);
            assert.ok(clear(w, p.x, p.z, p.y, 0.34, p.height));
            assert.equal(floorAt(w, t.x, t.z, 4, true), 0);
            for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
                Object.assign(p, { x: t.x, z: t.z, y: roof, vy: 0, apex: roof, hp: 100 });
                for (let i = 0; i < 180; i++) move(g, p, dx * 3, dz * 3, 1 / 120);
                assert.ok(clear(w, p.x, p.z, p.y, 0.34, p.height), key);
                // The Frostpass depot wall blocks one bonnet exit. Step off sideways there.
                if (index === 6 && t.x === 39 && dx === -1) {
                    assert.ok(p.x < t.x - 1.7);
                    for (let i = 0; i < 180; i++) move(g, p, 0, -3, 1 / 120);
                }
                assert.ok(!parts.some(b => p.x > b.x0 - 0.34 && p.x < b.x1 + 0.34 &&
                    p.z > b.z0 - 0.34 && p.z < b.z1 + 0.34), key);
            }
            parts[1].solids = [];
            assert.equal(floorAt(w, t.x, t.z, 4, false, 0.34), parts[0].h);
            for (const b of parts) b.gone = true;
            assert.equal(floorAt(w, t.x, t.z, 4, false, 0.34), 0);
        }
    }
}

function stationaryContact() {
    for (const index of sites.keys()) {
        const g = createMatch({ index, botsOnly: true }), w = g.world;
        const parked = w.street.filter(t => t.model === 'tank');
        assert.ok(parked.length);
        for (const t of parked) {
            let approaches = 0;
            for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
                const p = { x: t.x - dx * 3.4, z: t.z - dz * 3.4, y: 0, vy: 0, height: 1.75 };
                if (!clear(w, p.x, p.z, p.y, 0.34, p.height)) continue;
                approaches++;
                sweep(w, p, dx * 6.8, dz * 6.8);
                assert.ok((p.x - t.x) * dx + (p.z - t.z) * dz < -1.38, 'walked through a parked tank');
            }
            assert.ok(approaches > 0);
        }
    }

    // A weak pulse can push a prone actor against the wagon between two
    // staggered steering updates. Resolving that contact is not a footstep.
    const g = createMatch({ index: 6, botsOnly: true }), a = g.actors[0];
    const t = placeConvoy(g.world, { x: -39, z: 1, yaw: 0, path: [[-39, 1], [-33, 1]] });
    const x = t.x + t.halfLength + 0.34;
    Object.assign(a, { x, z: t.z, y: 0, prone: true, height: 0.68, speed: 0,
        shock: { vx: -0.04, vz: 0, until: 1, topple: false }, job: 'work',
        plan: { kind: 'sentry', spot: { x, z: t.z } }, goal: { x, z: t.z } });
    for (let i = 0; i < 4; i++) {
        step(g);
        assert.ok(a.prone && !insideConvoy(t, a.x, a.z, a.y));
        assert.equal(a.speed, 0);
    }
    const medic = g.actors.find(b => b !== a && b.team === a.team && b.role === 1);
    Object.assign(medic, { x: x + 1, z: t.z, y: 0, skillAt: 0 });
    Object.assign(a, { x: x - 0.21, hp: 0, down: 30, shock: null });
    assert.ok(insideConvoy(t, a.x, a.z, a.y));
    assert.ok(completeRevive(g, medic));
    assert.ok(!insideConvoy(t, a.x, a.z, a.y), 'revived actor stood up inside the wagon');
}

// The menu uses the same rigid glove-to-cuff transform as the world rig.
function cuffSeams() {
    const kit = armory(JSON.parse(readFileSync('ui/3d/voxel-territory/kit.json')));
    function faces(mesh, translation = new Vector3()) {
        const pos = mesh.geometry.attributes.position, faces = [];
        for (let i = 0; i < pos.count; i += 4) {
            const a = new Vector3().fromBufferAttribute(pos, i).add(translation);
            const b = new Vector3().fromBufferAttribute(pos, i + 2).add(translation);
            const axis = ['x', 'y', 'z'].find(k => a[k] === b[k]);
            faces.push({ a, b, axis });
        }
        return faces;
    }
    for (const team of [0, 1]) for (let role = 0; role < 5; role++) {
        const rig = kit.soldier(team, role, role % 3);
        for (const upper of rig.root.children[0].children.slice(3, 5)) {
            const arm = upper.children[0], hand = arm.children[0];
            const glove = faces(hand, hand.position);
            for (const a of faces(arm)) for (const b of glove) {
                if (a.axis !== b.axis || Math.abs(a.a[a.axis] - b.a[b.axis]) >= 0.001) continue;
                assert.ok(['x', 'y', 'z'].some(k => k !== a.axis &&
                    Math.min(a.b[k], b.b[k]) - Math.max(a.a[k], b.a[k]) < 0.00001), 'coplanar wrist faces');
            }
        }
    }
    kit.dispose();
}

// Inspect the rendered palm centres, not just the intended hand targets.
function climbingContact() {
    const kit = armory(JSON.parse(readFileSync('ui/3d/voxel-territory/kit.json')));
    const rig = kit.soldier(0, 0, 0), palm = new Vector3();
    const gloves = rig.root.children[0].children.slice(3, 5).map(node => node.children[0].children[0]);
    const first = kit.soldier(0, 0, 0, true), check = new Vector3();
    const [, foreLeft, handLeft, foreRight, handRight, upperLeft, upperRight] = first.body.children;
    const arms = [[upperLeft, foreLeft, handLeft], [upperRight, foreRight, handRight]];
    function checkGrips(pose, time) {
        const rail = pose.ladder;
        rig.update(pose, time, false);
        rig.root.updateMatrixWorld(true);
        first.update(pose, time, false);
        first.root.position.set(pose.x, pose.y + pose.height * 0.9, pose.z);
        first.root.rotation.set(pose.pitch, -pose.yaw - Math.PI / 2, 0, 'YXZ');
        first.root.updateMatrixWorld(true);
        for (const [j, [upper, fore, hand]] of arms.entries()) {
            assert.ok(upper.visible && fore.visible && hand.visible);
            check.set(0, -0.28, 0).applyMatrix4(upper.matrixWorld);
            assert.ok(check.distanceTo(palm.setFromMatrixPosition(fore.matrixWorld)) < 1e-5, 'elbow gap');
            check.set(0, -0.26, 0).applyMatrix4(fore.matrixWorld);
            assert.ok(check.distanceTo(palm.setFromMatrixPosition(hand.matrixWorld)) < 1e-5, 'wrist gap');
            check.set(0, -0.05, 0).applyMatrix4(hand.matrixWorld);
            palm.set(0, -0.05, 0).applyMatrix4(gloves[j].matrixWorld);
            assert.ok(check.distanceTo(palm) < 1e-5, 'view and world grips disagree');
        }
        const touching = gloves.some(glove => {
            palm.set(0, -0.05, 0).applyMatrix4(glove.matrixWorld);
            const across = Math.abs(palm.z - rail.z);
            const along = (palm.x - rail.x) * rail.facing;
            if (along > 0.002 && along <= rail.returnLength + 0.002)
                return Math.abs(across - rail.rail) < 0.002 && Math.abs(palm.y - rail.top - 0.94) < 0.02;
            if (Math.abs(along) > 0.002) return false;
            if (Math.abs(across - rail.rail) < 0.002 && palm.y <= rail.top + 1) return true;
            const rung = Math.round((palm.y - rail.first) / rail.pitch);
            return across <= rail.rail && rung >= 0 && rung < rail.count &&
                Math.abs(palm.y - rail.first - rung * rail.pitch) < 0.002;
        });
        assert.ok(touching, 'both hands free at height ' + pose.y);
    }
    const sides = new Set();
    for (const index of [0, 1, 3]) {
        const g = createMatch({ index, botsOnly: true }), w = g.world, a = g.actors[0];
        const wells = w.tunnel?.ports.filter(l => l.well) || [];
        for (const l of [...w.access, ...w.ladders, ...wells]) {
            if (l.side && !l.well) sides.add(l.side);
            const start = l.well ? bed : 0, top = l.well ? 0 : l.levels.at(-1);
            const x = l.well ? l.x + l.side * 0.9 : l.x;
            for (const dir of [-1, 1]) {
                const rim = l.well ? l.x + 2 * l.side : l.exitX;
                Object.assign(a, { x: dir < 0 ? rim ?? x : x, z: l.z, y: dir > 0 ? start : top - (rim ? 0 : 0.12),
                    crossing: { ladder: l, level: dir > 0 ? top : start } });
                let samples = 0;
                for (let i = 0; i < 30 * (1 + (top - start) / 1.5); i++) {
                    move(g, a, 0, 0, 1 / 30, dir);
                    if (!a.climbing) break;
                    const pose = snapshot(g).actors[0];
                    assert.equal(Math.sign(Math.cos(pose.yaw)), Math.sign(pose.ladder.x - x));
                    checkGrips(pose, ++g.tick / 30);
                    samples++;
                }
                assert.ok(samples > 15 && !a.climbing);
                first.update(snapshot(g).actors[0], ++g.tick / 30, false);
                assert.ok(first.prop.visible && !upperLeft.visible && !upperRight.visible);
                // The descent can start 12 cm below the rim. The last step releases the gloves.
                const speed = dir > 0 ? 1.55 : 1.8;
                assert.ok((samples + 1) * speed / 30 + 0.121 >= top - start);
            }
        }
    }
    assert.equal(sides.size, 2);
    // Human controls attach from the opposite heading to the one used
    // by bots. Compare actual palms in both views, including the rim.
    const g = createMatch({ index: 0 }), player = g.actors[g.player];
    for (const other of g.actors) if (other !== player) Object.assign(other, { hp: 0, respawn: 999 });
    for (const port of g.world.tunnel.ports) {
        const yaw = port.side < 0 ? 0 : Math.PI;
        Object.assign(player, { x: port.x + 2.02 * port.side, z: port.z, y: 0, yaw, pitch: 0.1 });
        let looked = false, facing = 0;
        for (let i = 0; i < 510 && player.y > bed; i++) {
            const before = player.yaw;
            step(g, { up: true });
            assert.ok(Math.cos(player.yaw - before) > 0.995, 'abrupt turn at the well');
            if (!player.climbing) continue;
            const pose = snapshot(g).actors[g.player];
            checkGrips(pose, g.time);
            if (player.y < -0.1 && player.y > bed + 0.85) {
                assert.ok(Math.cos(pose.yaw - (looked ? 0.23 : 0)) * port.side > 0.99999, 'back to the ladder');
                facing++;
            }
            if (!looked && player.y < -1) {
                const y = player.y;
                step(g, { lookX: 0.23 });
                assert.equal(player.y, y);
                checkGrips(snapshot(g).actors[g.player], g.time);
                looked = true;
            }
        }
        assert.ok(facing > 200 && !player.climbing && player.y === bed);
        assert.ok(Math.cos(player.yaw - yaw - 0.23) > 0.99999, 'lost mouse input on exit');
    }
    kit.dispose();
}

function stairEdges() {
    const g = createMatch({ index: 4 }), a = g.actors[0];
    for (const other of g.actors.slice(1)) other.hp = 0;
    for (const p of g.world.tunnel.ports) for (const side of [-1, 1]) for (const dir of [-1, 1]) {
        for (const dt of [1 / 120, 1 / 30]) for (const [height, speed] of [[1.75, 4], [1.18, 2.7], [0.68, 1.85]]) {
            const y = dir === 1 ? bed : 0;
            Object.assign(a, { x: p.x - p.side * dir * 4.48, z: p.z + side * 1.04, y, apex: y, vy: 0, height });
            // Hold forward and strafe into the wall for the entire flight.
            for (let i = 0; i < Math.ceil(9.2 / (speed * dt)); i++) {
                move(g, a, dir * p.side * speed, side * 0.5, dt);
                assert.ok(clear(g.world, a.x, a.z, a.y, 0.34, a.height), 'stair edge penetrated the tunnel lining');
            }
            assert.ok((a.x - p.x) * p.side * dir > 4.5, 'blocked on the stair edge');
            assert.equal(a.y, dir === 1 ? 0 : bed);
        }
    }
}

export function checkContact() {
    stairEdges();
    sightAndHitOrder();
    millContact();
    crowdContact();
    trackTravel();
    walkAround();
    stationaryContact();
    parkedLandings();
    cuffSeams();
    climbingContact();
    console.log('Track direction, vehicle and mill detours, shared goals and rendered climbing contacts passed');
}
