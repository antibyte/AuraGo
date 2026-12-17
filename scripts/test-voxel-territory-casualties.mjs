import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { createMatch, snapshot } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { armory } from '../ui/js/desktop/apps/voxel-territory/units.js';
import { bodyContacts } from '../ui/js/desktop/apps/voxel-territory/body-contact.js';
import { changeUniform } from '../ui/js/desktop/apps/voxel-territory/scouting.js';

const flat = () => 0;
const room = () => true;
const chest = model => model.body.localToWorld(new Vector3(0, 0.27, 0));

function outfit(kit, team, role) {
    const g = createMatch({ index: 0, role: 4, team: 1 - team });
    const scout = Object.assign(g.actors[g.player], { x: -56, y: 0, z: 0 });
    const source = Object.assign(g.actors[team * g.teamSize], {
        x: -55, y: 0, z: 0, role, hp: 0, hitAt: 0, down: 30, fall: { from: 0, speed: 0 },
    });
    const model = kit.soldier(team, role, role % 3);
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

export function checkCasualties() {
    const kit = armory(JSON.parse(readFileSync('ui/3d/voxel-territory/kit.json')));
    const base = snapshot(createMatch({ index: 1 })).actors[1];
    for (const team of [0, 1]) for (let role = 0; role < 5; role++) outfit(kit, team, role);
    for (const hz of [30, 60, 144]) contact(kit, base, false, false, hz);
    contact(kit, base, false, true, 60);
    contact(kit, base, true, false, 60);
    kit.dispose();
}
