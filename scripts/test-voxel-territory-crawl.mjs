import { completeRevive } from './test-voxel-territory-fieldwork.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { createMatch, snapshot, step } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { incapacitate, joinWave } from '../ui/js/desktop/apps/voxel-territory/rules.js';
import { placeConvoy } from '../ui/js/desktop/apps/voxel-territory/convoy.js';
import { slideBody } from '../ui/js/desktop/apps/voxel-territory/pressure.js';
import { armory } from '../ui/js/desktop/apps/voxel-territory/units.js';
import { crawls, crawlCycle, crawlDelay } from '../ui/js/desktop/apps/voxel-territory/crawl-pace.js';
import { crawlTick } from '../ui/js/desktop/apps/voxel-territory/crawl.js';

function travel() {
    const g = createMatch({ index: 6, botsOnly: true, seed: 1234 }), a = g.actors[0];
    const medic = g.actors.find(b => b !== a && b.team === a.team && b.role === 1);
    for (const b of g.actors.slice(1)) b.hp = b.down = b.respawn = 0;
    Object.assign(a, { x: 14, y: 0, z: -4, tempo: 0.5, seed: 0.2, deaths: 0, hitYaw: Math.PI, hitAt: 0 });
    incapacitate(g, a, null, false);
    const original = a.fall;
    const attempts = Array.from({ length: 64 }, (_, deaths) => crawlDelay({ ...a, deaths }));
    assert.ok(attempts.includes(0) && attempts.some(t => t > 0));
    assert.ok(a.crawlAt > 4 && a.crawlAt < 10);
    while (g.time < a.crawlAt - 0.02) step(g);
    assert.equal(a.fall, original);
    assert.equal(a.x, 14);
    while (g.time < 11) step(g);
    const view = snapshot(g).actors[0], c = view.fall.crawl;
    assert.ok(c && !original.crawl && c.start < g.time && g.time < c.stop);
    assert.equal(view.down, 30);
    assert.ok(a.x > 14 && Math.abs(a.z + 4) < 1e-6);
    assert.equal(view.x, c.x + crawls[c.style].stride * crawlCycle(c, g.time));

    // Interruptions must not rewrite a previously sent snapshot.
    const giveUp = { ...a }, displaced = { ...a };
    joinWave(g, giveUp);
    assert.equal(giveUp.crawlAt, 0);
    assert.equal(giveUp.fall.crawl.stop, g.time);
    assert.equal(giveUp.respawn, g.time + 10);
    slideBody(g, displaced, { kind: 'fuel', x: a.x - 1, z: a.z }, 1);
    assert.equal(displaced.crawlAt, 0);
    assert.equal(displaced.fall.crawl.end, displaced.fall.slide.at);
    assert.equal(displaced.down, a.down);
    const blocked = { ...a };
    const convoy = g.world.convoy;
    placeConvoy(g.world, { tank: true, x: a.x, z: a.z, yaw: 0, path: [[a.x, a.z], [a.x + 5, a.z]] });
    crawlTick(g, blocked);
    assert.equal(blocked.crawlAt, 0);
    assert.equal(blocked.x, a.x);
    g.world.convoy = convoy;
    const start = { ...a, x: c.x, fall: original };
    const escort = { ...start, x: -39, z: 1 };
    crawlTick(g, escort);
    assert.ok(!escort.fall.crawl && !escort.crawlAt);
    const after = { ...start, x: -39, z: 1 };
    crawlTick({ ...g, objective: { parked: g.objective } }, after);
    assert.ok(after.fall.crawl, 'parked vehicle suppressed a clear route');
    const ledge = { ...start, y: 2 };
    crawlTick(g, ledge);
    assert.ok(!ledge.fall.crawl && !ledge.crawlAt);
    const unsafe = { ...start };
    g.world.debris.push({ x: c.x + 0.35, y: c.y, z: c.z, size: 0.7 });
    crawlTick(g, unsafe);
    assert.ok(!unsafe.fall.crawl && !unsafe.crawlAt);
    g.world.debris.pop();
    const styles = new Set();
    for (let deaths = 1; deaths <= 4; deaths++) {
        const wounded = { ...start, deaths };
        crawlTick(g, wounded);
        const plan = wounded.fall.crawl;
        styles.add(plan.style);
        crawlTick({ ...g, time: plan.end }, wounded);
        assert.equal(wounded.crawlAt, 0);
        assert.ok(wounded.x - c.x > 1 && wounded.x - c.x < 1.5);
    }
    assert.equal(styles.size, 4);
    Object.assign(medic, { hp: 100, syringes: 4, skillAt: 0, x: a.x + 0.6, y: a.y, z: a.z });
    const check = { ...g, tick: 0 };
    crawlTick(check, start);
    assert.ok(!start.fall.crawl && !start.crawlAt);
    crawlTick(check, a);
    assert.ok(!a.crawlAt && a.fall.crawl.stop < c.stop);
    const beforeAid = g.time;
    assert.ok(completeRevive(g, medic));
    assert.ok(a.hp && !a.fall && !a.down && !a.crawlAt);
    assert.ok(c.stop > beforeAid && c.end > c.stop);
}

// Measure the voxel surface. A rotated bounding box extends beyond the
// bevels on the gloves and knees and would report false ground contact.
function floorGap(node) {
    const e = node.matrixWorld.elements, p = node.geometry.attributes.position;
    let low = Infinity;
    for (let i = 0; i < p.count; i++)
        low = Math.min(low, e[1] * p.getX(i) + e[5] * p.getY(i) + e[9] * p.getZ(i) + e[13]);
    return low;
}

function gait(kit, actor, style, angle) {
    const rig = kit.soldier(0, 0, 1);
    const [body, left, right] = rig.root.children;
    const nodes = [body, body.children[2], left.children[0], right.children[0],
        ...[left, right].map(n => n.children[0].children[0]),
        ...body.children.slice(3, 5).map(n => n.children[0].children[0]), rig.prop];
    const from = angle - Math.PI / 2;
    const p = crawls[style], stop = 5 + p.brace + p.cycles * p.seconds;
    const c = { style, x: 0, y: 0, z: 0, start: 5, stop, end: stop + p.rest, yaw: from + Math.PI + 0.13 };
    const plane = () => 0;
    function frame(t, live = false, reduced = false) {
        const d = p.stride * crawlCycle(c, t);
        const a = { ...actor, x: Math.cos(c.yaw) * d, y: 0, z: Math.sin(c.yaw) * d, hit: 0,
            speed: 0, pace: 0, yaw: -Math.PI / 2, pitch: 0, hp: live ? 100 : 0, down: live ? 0 : 30,
            fall: live ? null : { from, speed: 0, crawl: t < c.start ? null : c } };
        rig.update(a, t, false, plane, undefined, reduced);
        rig.root.updateMatrixWorld(true);
        return nodes.map((n, i) => new Vector3(0, i === 6 || i === 7 ? -0.05 : 0, 0).applyMatrix4(n.matrixWorld));
    }
    let last = frame(299 / 60);
    const lifted = new Set(), item = last[8];
    let fingerprint;
    for (let f = 300; f <= 60 * (c.end + 1.2); f++) {
        const t = f / 60, points = frame(t);
        for (const [i, v] of points.entries()) {
            assert.ok(v.y > -0.001 && v.distanceTo(last[i]) < 0.125, 'joint jumped or crossed the floor');
        }
        if (t < c.end) assert.ok(points[8].distanceTo(item) < 0.0001, 'loose item followed a crawling actor');
        if (t > c.start + p.brace + 0.01 && t < stop) {
            for (const [j, y] of [[2, 0.082], [6, 0.075]]) {
                let planted = false;
                for (const i of [j, j + 1]) {
                    if (points[i].y > y + 0.03) lifted.add(i);
                    if (Math.abs(points[i].y - y) > 0.00001) continue;
                    planted = true;
                    if (Math.abs(last[i].y - y) < 0.00001)
                        assert.ok(points[i].distanceTo(last[i]) < 0.0005, 'support slid on the ground');
                }
                assert.ok(planted, 'no support');
                if (f % 5 === 0) {
                    const gap = Math.min(floorGap(nodes[j]), floorGap(nodes[j + 1]));
                    assert.ok(gap > -0.006 && gap < 0.016, 'voxel surface lost ground contact: ' + gap);
                }
            }
            if (!fingerprint && crawlCycle(c, t) >= 0.75)
                fingerprint = [2, 3, 6, 7].map(i => points[i].distanceTo(points[0]).toFixed(2)).join('/');
        }
        last = points;
    }
    assert.equal(lifted.size, 4);
    assert.ok(last[0].y < 0.32, 'remained up on hands and knees');
    const mid = c.start + p.brace + p.seconds * 1.15;
    const before = frame(mid), after = frame(mid + 1 / 60, true);
    for (const [i, v] of after.entries()) assert.ok(v.distanceTo(before[i]) < 0.002, 'revival snapped');
    for (const rate of [30, 144]) {
        for (let i = 0; i < rate; i++) frame(mid - 1 + i / rate);
        const replay = frame(mid);
        for (const [i, v] of replay.entries()) assert.ok(v.distanceTo(before[i]) < 0.0001, 'frame-dependent pose');
    }
    const calm = frame(mid, false, true), later = frame(mid + 0.45, false, true);
    for (const i of [2, 3, 6, 7]) assert.equal(calm[i].y, later[i].y);
    // A medic can arrive while a face-up casualty is still rolling over.
    c.stop = c.start + 0.45 * p.brace;
    c.end = c.stop + p.rest;
    last = frame(c.start - 1 / 60);
    for (let t = c.start; t < c.end + 0.4; t += 1 / 60) {
        const points = frame(t);
        for (const [i, v] of points.entries()) assert.ok(v.distanceTo(last[i]) < 0.125, 'interrupted roll snapped');
        last = points;
    }
    return fingerprint;
}

function stackedCasualties() {
    const g = createMatch({ index: 6, botsOnly: true, seed: 1234 });
    const a = g.actors[0], b = g.actors.find(v => v.team !== a.team);
    g.actors = [a, b];
    g.time = 7;
    for (const actor of g.actors) Object.assign(actor, {
        x: 14, z: -4, y: 0, hp: 0, down: 30, fall: { from: Math.PI }, crawlAt: 7,
        yaw: 0, hitAt: 0, height: 0.6, tempo: 0.5,
    });
    // Perpendicular bodies cross well away from both rescue points.
    Object.assign(b, { x: 15, z: -4.85, yaw: Math.PI / 2 });
    for (const actor of g.actors) {
        crawlTick(g, actor);
        assert.ok(!actor.fall.crawl && actor.crawlAt > g.time, 'started crawling in a pile');
        assert.equal(actor.down, 30);
    }
    b.down = 0;
    b.respawn = 15;
    b.x = a.x;
    b.z = a.z;
    g.time = a.crawlAt;
    crawlTick(g, a);
    assert.ok(!a.fall.crawl, 'a dead body must also block the roll');
    for (const shift of [{ y: 3.2 }, { z: -5.1, yaw: 0 }, { hp: 100, fall: null }]) {
        const free = { ...a };
        crawlTick({ ...g, time: a.crawlAt, actors: [free, { ...b, ...shift }] }, free);
        assert.ok(free.fall.crawl, 'separate floor, adjacent lane or standing actor blocked crawling');
    }
    // The top actor respawns, then another falls on the moving casualty.
    g.time = a.crawlAt;
    g.actors = [a];
    crawlTick(g, a);
    const plan = a.fall.crawl;
    assert.equal(plan.start, g.time);
    g.time += crawls[plan.style].brace + 0.4;
    crawlTick(g, a);
    assert.ok(a.x > 14);
    const x = a.x;
    g.actors.push({ ...b, x, hp: 75, fall: { launch: { at: g.time } } });
    g.time += 1 / 120;
    g.tick = 8;
    crawlTick(g, a);
    assert.ok(!a.crawlAt && a.fall.crawl.stop < g.time && a.fall.crawl.end < plan.end);
    assert.equal(a.x, x, 'continued moving underneath a fallen soldier');
    assert.equal(a.down, 30);
}

export function checkCrawling() {
    stackedCasualties();
    travel();
    const kit = armory(JSON.parse(readFileSync('ui/3d/voxel-territory/kit.json')));
    const actor = snapshot(createMatch({ index: 1 })).actors[1];
    for (const angle of [0, Math.PI * 0.25, Math.PI]) {
        const poses = crawls.map((_, style) => gait(kit, actor, style, angle));
        assert.equal(new Set(poses).size, 4, 'expected four distinct poses at the same gait phase');
    }
}
