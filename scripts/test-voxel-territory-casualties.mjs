import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { createMatch, snapshot } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { armory } from '../ui/js/desktop/apps/voxel-territory/units.js';
import { paintHead } from '../ui/js/desktop/apps/voxel-territory/field-portrait.js';
import { personnel } from '../ui/js/desktop/apps/voxel-territory/personnel.js';
import { sites } from '../ui/js/desktop/apps/voxel-territory/maps.js';
import { bodyContacts } from '../ui/js/desktop/apps/voxel-territory/body-contact.js';
import { changeUniform } from '../ui/js/desktop/apps/voxel-territory/scouting.js';
import { damage } from '../ui/js/desktop/apps/voxel-territory/rules.js';
import { fallenContact } from '../ui/js/desktop/apps/voxel-territory/fallen-contact.js';
import { woundFall } from '../ui/js/desktop/apps/voxel-territory/wound-fall.js';

const flat = () => 0;
const room = () => true;
const chest = model => model.body.localToWorld(new Vector3(0, 0.27, 0));

function casting(kit, data) {
    const portraits = new Map(), models = new Map();
    for (const index of sites.keys()) {
        const axis = personnel(index, 1);
        assert.equal(new Set(axis.map(member => member.name)).size, 16);
        assert.deepEqual(axis.filter(m => !personnel(6, 1).includes(m)).map(m => m.name),
            index < 3 ? ['Rossi', 'Idris', 'Salim', 'Faraj'] : index === 4 ? ['Weber'] : []);
        for (const { appearance } of axis) {
            if (portraits.has(appearance)) continue;
            const ink = { colors: [], fillRect() { this.colors.push(this.fillStyle); } };
            paintHead(ink, data, { id: 8, team: 1, role: 0, helmet: false, appearance }, 0);
            portraits.set(appearance, ink.colors.join('/'));
            const face = team => kit.soldier(team, 0, appearance).body.children[2].children[0].geometry;
            models.set(appearance, face(1));
            assert.equal(face(0), face(1), 'disguise changed the face');
        }
    }
    assert.equal(new Set(portraits.values()).size, portraits.size, 'HUD ignored a different face at the same ID');
    assert.equal(new Set(models.values()).size, portraits.size, 'uniform cache conflated faces');
    for (const teamSize of [8, 16]) {
        const s = snapshot(createMatch({ index: 1, teamSize, botsOnly: true }));
        for (const a of s.actors) {
            const { name, appearance } = personnel(s.index, a.team)[a.id % teamSize];
            assert.equal(a.name, name);
            assert.equal(a.appearance, appearance);
        }
    }
}

function outfit(kit, team, role) {
    const g = createMatch({ index: 0, role: 4, team: 1 - team });
    const scout = Object.assign(g.actors[g.player], { x: -56, y: 0, z: 0 });
    const source = Object.assign(g.actors[team * g.teamSize + 5], {
        x: -55, y: 0, z: 0, role, hp: 0, hitAt: 0, down: 30, fall: { from: 0, speed: 0 },
    });
    const model = kit.soldier(team, role, source.appearance);
    const original = scout.appearance;
    const { body, skin, prop } = model;
    const [, pack, head] = body.children;
    const helmet = head.children[1];
    const uniform = skin.map(m => m.geometry);
    function show(time) {
        g.time = time;
        model.update(snapshot(g).actors[source.id], time, false, flat, room);
    }
    changeUniform(g, scout, 1.79, true);
    show(2);
    assert.ok(pack.visible && helmet.visible);
    const before = chest(model);
    changeUniform(g, scout, 0.01, true);
    show(2);
    assert.equal(scout.coverName, source.name);
    assert.equal(snapshot(g).actors[scout.id].appearance, original);
    assert.ok(!pack.visible && !helmet.visible && !prop.visible);
    assert.ok(before.distanceTo(chest(model)) < 0.001, 'theft reset the pose');
    for (let i = 0; i < skin.length; i++) {
        assert.equal(skin[i].geometry === uniform[i], skin[i].parent === head, 'only the face stays unchanged');
    }
    source.down = 0;
    source.respawn = 14;
    show(3);
    assert.ok(!pack.visible && !helmet.visible && !prop.visible);
    Object.assign(source, { hp: 65, fall: null, respawn: 0 });
    show(3.1);
    assert.ok(pack.visible && helmet.visible);
    skin.forEach((m, i) => assert.equal(m.geometry, uniform[i]));
}

function contact(kit, base, reduced, late, hz) {
    const stack = bodyContacts(flat);
    const models = [kit.soldier(0, 1, 1), kit.soldier(0, 1, 1)];
    const pair = [1, 0].map(id => ({
        ...base, id, x: 0, y: 0, z: id * (reduced ? 0 : -0.5), yaw: 0, hp: 0,
        hit: id * 0.125, down: 30, fall: { from: 0, speed: 0 },
    }));
    function draw(time, actors) {
        for (const a of stack.order(actors)) {
            if (time >= a.hit)
                models[a.id].update(a, time, false, flat, room, reduced, null, [], undefined, stack);
        }
    }
    for (let i = late ? hz * 5 : 0; i <= hz * 5; i++) draw(i / hz, pair);
    const lower = chest(models[0]), upper = chest(models[1]);
    assert.ok(upper.y > lower.y + 0.23 && upper.y < 0.96, 'missing body contact at ' + hz + ' Hz');
    assert.equal(pair[0].y, 0, 'rendering must not move simulation actors');
    assert.equal(pair[0].id, 1, 'render ordering changed actor indices');
    for (let i = 1; i <= hz * 3; i++) draw(5 + i / hz, [pair[0]]);
    assert.ok(chest(models[1]).y < 0.4, 'floating after support loss');
}

function heap(kit, base, reduced) {
    const stack = bodyContacts((x, z, y) => y < -1 ? -4 : 0);
    const actors = [2, 0, 1].map(id => ({
        ...base, id, x: 0, y: 0, z: 0, hp: 0, hit: id * 0.125, yaw: id * Math.PI / 2,
        down: 30, fall: { from: id * Math.PI / 2, speed: 0 },
    }));
    const models = actors.map(() => kit.soldier(0, 1, 1));
    let last;
    for (let i = 0; i <= 420; i++) {
        const time = i / 60;
        for (const a of stack.order(actors)) if (time >= a.hit)
            models[a.id].update(a, time, false, flat, room, reduced, null, [], undefined, stack);
        const centres = models.map(chest);
        if (time >= 6) {
            for (let k = 0; k < centres.length; k++) {
                assert.ok(centres[k].distanceTo(last[k]) < 0.015, 'pile jitter');
                for (let j = 0; j < k; j++)
                    assert.ok(centres[j].distanceTo(centres[k]) > 0.37, 'overlapping chests');
            }
            assert.ok(centres.some(v => v.y > 0.46), 'all three bodies flat');
        }
        last = centres;
    }
    const live = { ...base, x: 0, y: 0, z: 0, hp: 60, hit: 4, fall: { launch: { at: 4 } } };
    assert.equal(stack.order([live, ...actors]).at(-1), live);
    const b = actors[1];
    models[b.id].update(b, 7, false, flat, room, reduced, null, [], undefined, stack);
    const support = stack.below(live);
    assert.ok(support, 'temporary knockdown bypassed body contacts');
    assert.equal(support(0, 0, -4, 0.17), -4, 'street support reached a basement');
}

// A third fall across two shoulders used to sleep balanced on the head.
function crossedBodies(kit, base) {
    const stack = bodyContacts(flat);
    const actors = [0, 1, 2].map(i => {
        const yaw = i === 1 ? Math.PI / 2 : 0;
        return { ...base, id: i + 1, x: -55, y: 0, z: -i * 0.11, pitch: 0, yaw,
            height: 1.75, hp: 0, hit: i * 0.125, life: 1, down: 30, fall: { from: yaw, speed: 0 } };
    });
    const models = actors.map(a => kit.soldier(0, a.id, a.id % 3));
    const place = stack.place;
    const rigs = [];
    stack.place = (rig, actor, time) => {
        place(rig, actor, time);
        rigs[actor.id - 1] = rig;
    };
    for (let frame = 0; frame <= 300; frame++) {
        const t = frame / 60;
        for (const a of stack.order(actors)) if (t >= a.hit)
            models[a.id - 1].update(a, t, false, flat, room, false, null, [], undefined, stack);
    }
    const height = node => node.getWorldPosition(new Vector3()).y;
    const top = rigs[2];
    assert.ok(top.fall.sleeping && height(top.body) > 0.6, 'third casualty lost its support');
    assert.ok(top.limbs.every(l => height(l.boot) < height(top.head) + 0.32), 'inverted resting pose');
    const palm = l => l.arm.localToWorld(new Vector3(0, -0.332, 0));
    for (const [i, l] of top.limbs.entries()) {
        const glove = palm(l), boot = l.boot.getWorldPosition(new Vector3());
        assert.ok(height(l.upper) - glove.y > 0.21, 'unsupported hand stayed raised');
        assert.ok(height(l.thigh) - boot.y > 0.36, 'unsupported boot stayed raised');
        const tip = new Vector3();
        assert.ok(boot.distanceTo(tip.fromArray(top.fall.p, 80 + 40 * i)) < 0.02, 'ankle contact detached');
        assert.ok(glove.distanceTo(tip.fromArray(top.fall.p, 100 + 40 * i)) < 0.02, 'hand contact detached');
    }

    // Cover a full help cycle, both the load and the shoulders underneath.
    const still = rigs.map(r => r.limbs.map(palm));
    let reach = 0;
    for (let frame = 301; frame <= 1260; frame++) {
        const t = frame / 60, loaded = t < 13;
        for (const a of stack.order(loaded ? actors : [actors[0]])) {
            const i = a.id - 1;
            models[i].update(a, t, false, flat, room, false, null, [], undefined, stack);
            for (const [side, limb] of rigs[i].limbs.entries()) {
                const hand = palm(limb);
                if (loaded) assert.ok(hand.distanceTo(still[i][side]) < 0.001, 'help gesture through a pile');
                else reach = Math.max(reach, hand.y);
            }
        }
    }
    assert.ok(reach > 0.45, 'clearing a pinned soldier did not restore help gestures');
}

function overhang(kit, base, hz) {
    const floor = (x, z) => z > 0 ? 0 : -1;
    const stack = bodyContacts(floor);
    const model = kit.soldier(0, 1, 1);
    const actor = { ...base, id: 1, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, height: 1.75,
        hp: 0, hit: 0, life: 1, down: 0, fall: { from: 0, speed: 0 } };
    const actors = [actor];
    for (let frame = 0; frame <= hz * 5; frame++) {
        stack.order(actors);
        model.update(actor, frame / hz, false, floor, room, false, null, [], undefined, stack);
    }
    const hands = model.body.children.slice(3, 5).map(upper =>
        upper.children[0].localToWorld(new Vector3(0, -0.332, 0)).y);
    const feet = model.root.children.slice(1, 3).map(thigh =>
        thigh.children[0].children[0].getWorldPosition(new Vector3()).y);
    assert.ok(chest(model).y > 0.18, 'trunk slipped through the edge');
    assert.ok(hands[0] < -0.23 && feet[0] < -0.4, 'free limbs did not hang over the edge at ' + hz);
    assert.ok(hands[1] > 0.045 && feet[1] > 0.1, 'supported side sank into the ledge');
}

function checkWoundFalls(kit) {
    const g = createMatch({ index: 6, botsOnly: true, seed: 1234 });
    const [a, enemy] = g.actors;
    Object.assign(a, { x: 14, y: 0, z: -4, yaw: 0, pitch: 0, height: 1.75, vy: 0 });
    Object.assign(enemy, { x: 20, y: 0, z: -4, team: 1 - a.team });
    g.actors = [a, enemy];
    const rolls = new Map();
    for (let tick = 0; tick < 96; tick++) {
        g.tick = tick;
        const plan = woundFall(g, a);
        assert.deepEqual(woundFall(g, a), plan, 'fall depends on observer timing');
        const kind = plan?.kind ?? 'original';
        if (!rolls.has(kind)) rolls.set(kind, tick);
    }
    assert.deepEqual([...rolls.keys()].sort(), ['knees', 'loose', 'original', 'steps']);
    const pos = n => n.getWorldPosition(new Vector3());
    for (const [kind, tick] of rolls) {
        g.tick = tick;
        const victim = { ...a, hp: 1 };
        g.actors[0] = victim;
        damage(g, victim, enemy, 'body', 6);
        assert.equal(victim.down, g.time + 30);
        assert.equal(victim.fall.wound?.kind ?? 'original', kind);
        if (kind === 'original') continue;
        const b = snapshot(g).actors[0];
        const render = (m, time, quiet = false) => m.update(b, time, false, flat, room, quiet, null, []);
        const model = kit.soldier(0, 0, 1);
        const [body, left, right] = model.root.children;
        if (kind !== 'loose') {
            enemy.x = a.x + 0.9;
            assert.equal(woundFall(g, victim), undefined, 'stepped through a nearby soldier');
            enemy.x = 20;
            assert.equal(woundFall(g, { ...victim, y: 2 }), undefined, 'stepped off a ledge');
            if (kind === 'knees') {
                render(model, 0.58);
                for (const leg of [left, right]) assert.ok(pos(leg.children[0]).y < 0.17);
                assert.ok(pos(body).y > 0.49 && pos(body).y < 0.56);
            } else {
                const boots = [left, right].map(n => n.children[0].children[0]);
                if (b.fall.wound.side === 1) boots.reverse();
                render(model, 0.38);
                const first = pos(boots[0]);
                assert.ok(first.x > a.x + 0.25 && pos(boots[1]).x < a.x + 0.02);
                assert.ok(pos(body.children[2]).x > pos(body).x + 0.23);
                render(model, 0.73);
                assert.ok(Math.abs(pos(boots[0]).x - first.x) < 0.01 && pos(boots[1]).x > a.x + 0.5);
            }
            const c = chest(model);
            const shooter = { x: c.x, y: 0, z: a.z - 3, height: c.y / 0.9 };
            const probe = time => fallenContact({ ...g, time }, shooter, victim, 0, 0, 1, 5);
            assert.ok(probe(kind === 'steps' ? 0.73 : 0.58), 'missed raised torso');
            assert.ok(!probe(2), 'high hit volume remained after landing');
        }
        render(model, 2.5);
        const rest = chest(model);
        assert.ok(rest.y < 0.57 && (kind === 'loose' || rest.x > a.x + 0.78), kind + ' did not land');
        for (const hz of [30, 144]) {
            const replay = kit.soldier(0, 0, 1);
            for (let i = 0; i <= 2.5 * hz; i++) render(replay, i / hz);
            assert.ok(chest(replay).distanceTo(rest) < 0.01, kind + ' changed with frame rate');
        }
        const quiet = kit.soldier(0, 0, 1);
        render(quiet, 2.5, true);
        assert.ok(chest(quiet).y < 0.5, 'reduced motion left a soldier kneeling');
    }
    g.tick = rolls.get('steps');
    for (const change of [{ height: 0.58 }, { vy: -5 }, { climbing: true }]) {
        const victim = { ...a, hp: 1, ...change };
        damage(g, victim, enemy, 'body', 6);
        assert.ok(!victim.fall.wound);
    }
}

// A late view must not simulate an entire squad's fall histories in one
// frame. Count work directly rather than timing the machine running CI.
function replayLoad(kit, base) {
    const map = { cuts: [], bins: [] };
    let floor = 3.2, probes = 0;
    const ground = () => { probes++; return floor; };
    const stack = bodyContacts(ground), place = stack.place, rigs = [];
    stack.place = (rig, actor, time) => {
        rigs[actor.id] = rig;
        place(rig, actor, time);
    };
    const actors = Array.from({ length: 8 }, (_, id) => ({
        ...base, id, x: id * 4, y: floor, z: 0, yaw: 0, pitch: 0, height: 1.75,
        hp: 0, hit: 0, life: 1, down: 0, fall: { from: 0, speed: 0 },
    }));
    const models = actors.map(() => kit.soldier(0, 1, 1));
    function draw(time, list = actors) {
        for (const a of stack.order(list))
            models[a.id].update(a, time, false, ground, room, false, map, [], undefined, stack);
    }
    for (let frame = 0; frame < 4; frame++) {
        draw(6 + frame / 60);
        assert.equal(rigs.filter(r => r.fall?.sleeping).length, 2 * (frame + 1), 'unbounded or stalled replay');
        assert.ok(models.every(m => chest(m).y < floor + 0.6), 'late casualty appeared upright');
    }
    const a = actors[0];
    const resting = chest(models[0]);
    probes = 0;
    map.cuts.push([48, -1, 0, 49, 1, 1, -1, 6]);
    draw(6.1);
    assert.equal(probes, 0, 'distant hit woke the resting squad');
    assert.ok(resting.distanceTo(chest(models[0])) < 1e-6);
    floor = 0;
    map.cuts.push([-2, 3, -2, 2, 3.3, 2, 0, 4]);
    draw(6.2, [a]);
    draw(7.7, [a]);
    assert.ok(chest(models[0]).y < 0.65, 'cached pose floated above a broken floor');
    assert.equal(a.y, 3.2);
}

export function checkCasualties() {
    const data = JSON.parse(readFileSync('ui/3d/voxel-territory/kit.json'));
    const kit = armory(data);
    casting(kit, data);
    checkWoundFalls(kit);
    const base = snapshot(createMatch({ index: 1 })).actors[1];
    for (const team of [0, 1]) for (let role = 0; role < 5; role++) outfit(kit, team, role);
    for (const hz of [30, 60, 144]) {
        contact(kit, base, false, false, hz);
        overhang(kit, base, hz);
    }
    contact(kit, base, false, true, 60);
    contact(kit, base, true, false, 60);
    for (const reduced of [true, false]) heap(kit, base, reduced);
    crossedBodies(kit, base);
    replayLoad(kit, base);
    kit.dispose();
}
