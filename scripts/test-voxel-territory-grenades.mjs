import assert from 'node:assert/strict';
import { createMatch, step } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { activate, projectileTick } from '../ui/js/desktop/apps/voxel-territory/devices.js';
import { resupply } from '../ui/js/desktop/apps/voxel-territory/loadout.js';
import { wants } from '../ui/js/desktop/apps/voxel-territory/supplies.js';
import { grenadeAlert } from '../ui/js/desktop/apps/voxel-territory/evacuation.js';
import { watchForThrow, useEquipment } from '../ui/js/desktop/apps/voxel-territory/tactics.js';
import { steer } from '../ui/js/desktop/apps/voxel-territory/squad.js';
import { placeConvoy } from '../ui/js/desktop/apps/voxel-territory/convoy.js';
import { serviceVehicle } from '../ui/js/desktop/apps/voxel-territory/escort.js';
import { completeRevive } from './test-voxel-territory-fieldwork.mjs';

function stock() {
    const g = createMatch({ index: 0, role: 2, mode: 'stopwatch', teamSize: 16 });
    const [p, medic] = g.actors;
    assert.ok(g.actors.every(a => a.grenades === 2));
    assert.ok(activate(g, p, 'grenade'));
    assert.equal(p.grenades, 1);
    assert.ok(!activate(g, p, 'grenade'), 'cooldown');
    p.reserve = 0;
    for (const amount of [36, 72, 72]) resupply(p, { amount });
    assert.equal(p.grenades, 1);
    assert.equal(wants(p, 'ammo'), false);
    Object.assign(medic, { role: 1, x: -55, y: 0, z: 0, syringes: 3, skillAt: 0 });
    Object.assign(p, { x: -56, y: 0, z: 0, hp: 0, down: 30 });
    assert.ok(completeRevive(g, medic));
    assert.equal(p.grenades, 1);
    g.role = 4;
    Object.assign(p, { hp: 0, down: 0, respawn: g.time });
    step(g);
    assert.equal(p.role, 4);
    assert.equal(p.grenades, 1);
    assert.ok(activate(g, p, 'grenade'));
    p.next = 0;
    assert.ok(!activate(g, p, 'grenade'));
    medic.grenades = 1;
    g.tick = g.duration * 120 - 1;
    step(g);
    assert.equal(g.leg, 1);
    assert.deepEqual(g.actors.slice(0, 3).map(a => a.grenades), [0, 1, 2]);
    assert.ok(createMatch({ index: 1 }).actors.every(a => a.grenades === 2));
    assert.ok(createMatch({ mode: 'panzerfaust' }).actors.every(a => a.grenades === 0));
}

function lane(size = 8) {
    const g = createMatch({ index: 0, role: 2, teamSize: size });
    const a = g.actors[0], b = g.actors[size], c = g.actors.at(-1);
    for (const p of g.actors) Object.assign(p, { x: 52, z: 0, y: 0, shield: 0 });
    Object.assign(a, { human: false, x: -56, yaw: 0, target: b, ready: 0 });
    Object.assign(b, { x: -44, yaw: 0 });
    return { g, a, b, c };
}

function judgment() {
    const { g, a, b, c } = lane();
    // A lone runner never justifies a throw. A pause in contact resets
    // the decision even when the target's ID didn't change.
    for (let i = 0; i < 32; i++) {
        g.time = i / 5;
        watchForThrow(g, a, b);
        assert.equal(useEquipment(g, a), false);
    }
    a.grenades = 1;
    g.time += 2;
    Object.assign(c, { x: b.x, z: 1.55 });
    watchForThrow(g, a, b);
    assert.equal(useEquipment(g, a), false);
    for (let i = 0; i < 10; i++) {
        g.time += 0.2;
        watchForThrow(g, a, b);
        if (i < 8) assert.equal(useEquipment(g, a), false);
    }
    const ally = g.actors[2];
    ally.x = b.x;
    assert.equal(useEquipment(g, a), false, 'unsafe for a nearby ally');
    ally.x = 52;
    for (let i = 0; i < 8; i++) {
        g.time += 0.2;
        watchForThrow(g, a, b);
    }
    assert.ok(useEquipment(g, a));
    assert.equal(a.grenades, 0);
}

function reactions() {
    const { g, a, b, c } = lane(16);
    Object.assign(c, { x: b.x, z: 1.55 });
    for (let i = 0; i <= 10; i++) {
        g.time = i / 5;
        watchForThrow(g, a, b);
        if (useEquipment(g, a)) break;
    }
    const grenade = g.shells[0], released = g.time;
    assert.equal(grenade.kind, 'grenade');
    const warnings = () => g.events.filter(e => e.type === 'shout');
    for (let i = 1; i <= 360; i++) {
        g.time = released + i / 120;
        projectileTick(g);
        if (!grenade.landed) assert.equal(warnings().length, 0);
        if (i % 4 === 0 && grenade.landed) for (const bot of [b, c]) steer(g, bot, 1 / 30);
    }
    assert.equal(g.shells.length, 0);
    assert.equal(warnings().length, 1);
    assert.equal(warnings()[0].code, 'grenade');
    assert.equal(warnings()[0].team, b.team);
    assert.equal(c.id, 31);
    for (const bot of [b, c]) {
        assert.equal(bot.grenadeUntil, released + 3);
        assert.ok(bot.hp === bot.max && bot.x > -39, 'bot did not escape the grenade');
    }
}

function relay() {
    const { g, b, c } = lane();
    g.friendly = false;
    const p = { kind: 'grenade', owner: 0, team: 0, x: -47, z: 0, y: 0.1, until: 3 };
    b.x = -41;
    c.x = -39;
    g.actors[2].x = -46;
    grenadeAlert(g, p, { soft: true });
    assert.ok(!b.grenadeUntil && !c.grenadeUntil, 'soft impact heard too far behind');
    g.time = 0.2;
    grenadeAlert(g, p, {});
    assert.equal(b.grenadeUntil, 3);
    assert.equal(c.grenadeUntil, 3, 'teammate missed the call');
    assert.ok(!g.actors[2].grenadeUntil, 'friendly fire disabled');
    const late = g.actors[10];
    Object.assign(late, { x: -43, yaw: Math.PI });
    g.time = 0.4;
    grenadeAlert(g, p);
    assert.equal(late.grenadeUntil, 3);
    assert.equal(g.events.filter(e => e.type === 'shout').length, 1);
    const [x, z] = g.world.site.blocks[0];
    const other = g.actors[11];
    Object.assign(other, { x, z, y: -4 });
    grenadeAlert(g, { ...p, x, z, y: 0.1, listenAt: 0, listeners: 0 }, {});
    assert.ok(!other.grenadeUntil, 'warning crossed a solid floor');
}

function incidentalBomb() {
    const { g, a } = lane();
    // Even in the demolition stage, loose charges away from the fuel tanks
    // are ordinary devices and must never start the objective alarm.
    g.objective = { x: 43, z: 4, kind: 'demolish' };
    for (let i = 0; i <= 140; i++) {
        g.time = i / 20;
        activate(g, a, 'bomb');
    }
    assert.equal(g.devices.length, 1);
    assert.ok(!g.devices[0].depot && !g.objective.fuse);
    assert.ok(!g.events.some(e => e.command));
}

function wagon() {
    // Reversed sides. A sabotage completion should not announce a capture.
    const g = createMatch({ index: 0, teamSize: 8, role: 2, attack: 1 });
    const o = g.objective = { x: -53, z: 0, kind: 'escort', part: 1, path: [[-53, 0], [-43, 0]], service: 0 };
    placeConvoy(g.world, o);
    Object.assign(g.actors[0], { x: -53, z: 2, y: 0, using: true });
    g.events.length = 0;
    assert.equal(serviceVehicle(g, o, 2), false);
    assert.equal(g.events.length, 0);
    assert.equal(serviceVehicle(g, o, 1), true);
    assert.equal(serviceVehicle(g, o, 1), true);
    assert.deepEqual(g.events.filter(e => e.type === 'radio').map(e => [e.team, e.code]),
        [[0, 'wagon-stop'], [1, 'wagon-repair']]);
}

export function checkGrenades() {
    stock();
    judgment();
    reactions();
    relay();
    incidentalBomb();
    wagon();
    console.log('Mission inventory, grenade tactics, local warnings and objective radio passed');
}
