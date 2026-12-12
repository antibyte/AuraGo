import assert from 'node:assert/strict';
import { createMatch, step, move, snapshot } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { clear, floorAt, trace, field, nearest } from '../ui/js/desktop/apps/voxel-territory/world.js';
import { terrainFor, syncBreaks } from '../ui/js/desktop/apps/voxel-territory/landscape.js';
import { activate, blast, equipmentTick, mineLimit, known } from '../ui/js/desktop/apps/voxel-territory/devices.js';
import { profile, gear, slots } from '../ui/js/desktop/apps/voxel-territory/loadout.js';
import { collect } from '../ui/js/desktop/apps/voxel-territory/supplies.js';

function setup(role = 0, index = 0) {
    const g = createMatch({ role, index });
    const p = g.actors[0];
    for (const a of g.actors) Object.assign(a, { x: 52, z: 0, y: 0, shield: 0 });
    Object.assign(p, { x: -56, z: 0, yaw: 0 });
    return { g, p, w: g.world };
}
function kits() {
    for (let i = 0; i < 5; i++) {
        const { g, p } = setup(i);
        const clip = profile(p).clip;
        assert.equal(gear(p), ['heavy', 'compact', 'carbine', 'compact', 'scope'][i]);
        assert.equal(p.ammo, clip);
        step(g, { slot: 2, shoot: true });
        assert.equal(p.pistol, 7);
        assert.equal(p.ammo, clip);
        step(g, { reload: true });
        assert.ok(p.reload);
        step(g, { slot: 3 });
        assert.equal(p.pistol, 7);
        assert.equal(p.reload, 0);
        step(g, { slot: 2, reload: true });
        for (let n = 0; n < 122; n++) step(g, {});
        assert.equal(p.pistol, 8);
        assert.equal(p.spare, 23);
        p.next = 0;
        step(g, { slot: 4, shoot: true });
        assert.equal(g.shells[0].kind, 'grenade');
        assert.equal(p.slot, 3);
        assert.equal(slots(i, p.xp).includes(10), i === 2);
        step(g, { slot: 5 });
        assert.equal(gear(p), ['launcher', 'syringe', 'tool', 'support', 'smoke'][i]);
        p.next = 0;
        if (i === 3 || i === 4) {
            step(g, { shoot: true });
            for (let j = 0; j < 35; j++) equipmentTick(g, 1 / 30);
            if (i === 4) assert.equal(g.world.smoke.length, 1);
            else assert.equal(g.devices.filter((m) => m.kind === 'support').length, 3);
        }
    }
    const { g, p } = setup(2);
    step(g, { slot: 7 });
    assert.equal(gear(p), 'mine');
    p.xp[6] = 200;
    step(g, { slot: 9 });
    assert.equal(gear(p), 'binoculars');
    step(g, { slot: 7, shoot: true });
    assert.equal(g.devices.length, 1);
    step(g, { slot: 3, shoot: true });
    assert.equal(p.ammo, profile(p).clip);
    p.reserve = 0;
    p.grenades = 0;
    g.packs.push({ kind: 'ammo', ready: 0, owner: -1, x: p.x, y: 0, z: p.z, height: 0.35 });
    collect(g);
    assert.equal(p.reserve, profile(p).clip);
    assert.equal(p.grenades, 1);
}

function mines() {
    const { g, p } = setup(2);
    const foe = g.actors[8],
        scout = g.actors[12],
        engineer = g.actors[10];
    step(g, { slot: 7, shoot: true });
    const m = g.devices[0];
    assert.equal(snapshot(g).devices.length, 1);
    assert.equal(snapshot(g).mineCount, 1);
    g.player = foe.id;
    assert.equal(snapshot(g).devices.length, 0);
    assert.equal(snapshot(g).mineCount, 0);
    Object.assign(foe, { x: m.x + 2, z: m.z, xp: [0, 0, 0, 0, 0, 0, 200] });
    assert.equal(snapshot(g).devices[0].local, true);
    assert.equal(known(engineer, m), false);
    Object.assign(engineer, { x: m.x + 1.4, z: m.z });
    for (let i = 0; i < 45; i++) equipmentTick(g, 1 / 30);
    assert.equal(g.devices.length, 1, 'no bot gets hidden positions');
    Object.assign(scout, { x: m.x + 6, z: m.z, yaw: Math.PI, pitch: Math.atan2(m.y - 1.575, 6), human: true, slot: 3 });
    g.player = scout.id;
    for (let i = 0; i < 28; i++) equipmentTick(g, 1 / 30);
    assert.equal(snapshot(g).devices.length, 0);
    scout.slot = 7;
    scout.yaw = 0;
    equipmentTick(g, 1 / 30);
    assert.equal(snapshot(g).devices.length, 0);
    scout.yaw = Math.PI;
    equipmentTick(g, 1 / 30);
    assert.equal(snapshot(g).devices[0].local, true);
    assert.equal(m.marked, false);
    g.player = engineer.id;
    assert.equal(snapshot(g).devices.length, 0);
    for (let i = 0; i < 22; i++) equipmentTick(g, 1 / 30);
    assert.equal(m.marked, true);
    assert.equal(snapshot(g).devices[0].local, false);
    assert.equal(scout.xp[4], 3);
    for (let i = 0; i < 36; i++) equipmentTick(g, 1 / 30);
    assert.equal(g.devices.length, 0);
    assert.equal(engineer.xp[2], 4);
    for (let j = 0; j < mineLimit; j++) {
        Object.assign(p, { x: -56, z: -10 + j * 2, next: 0, charge: 1 });
        assert.ok(activate(g, p, 'mine'));
    }
    Object.assign(p, { x: -56, z: 14, next: 0, charge: 1 });
    assert.equal(activate(g, p, 'mine'), false);
    g.time = 4;
    Object.assign(foe, { x: g.devices[0].x, z: g.devices[0].z });
    equipmentTick(g, 1 / 30);
    assert.ok(foe.hp < foe.max);
    assert.equal(g.devices.length, mineLimit - 1);
}
function positions() {
    for (let i = 0; i < 6; i++) {
        const { g, p, w } = setup(4, i);
        assert.equal(w.structures.length, 4);
        const routes = field(w, { x: -54, z: 0 });
        for (const s of w.structures) {
            const l = s.lift;
            assert.ok(routes[nearest(w, l.x, l.z)], 'unreachable ladder ' + i);
            Object.assign(p, { x: l.x, z: l.z, y: 0, vy: 0, landingDelay: 0 });
            for (const h of l.levels) {
                for (let n = 0; n < 340 && p.y < h - 0.001; n++) move(g, p, 0, 0, 1 / 120, 1);
                assert.equal(p.y, h);
                move(g, p, 0, 0, 1 / 120);
                assert.ok(clear(w, p.x, p.z, h), 'invalid landing ' + i);
                assert.ok(Math.abs(floorAt(w, p.x, p.z, h) - h) < 0.01, 'floor missing');
                assert.ok(trace(w, s.x, h + 1.6, s.z, 0, -1, 0, 8) < 1.61);
                const x = s.x - s.w * 0.22;
                assert.ok(trace(w, x, h + 1.5, s.z, 0, 0, -1, s.d + 2) > s.d / 2 + 0.24, 'closed opening');
                assert.ok(trace(w, x, h + 0.52, s.z, 0, 0, -1, s.d + 2) < s.d / 2 + 0.1, 'missing sill');
            }
            for (let n = 0; n < 518 && p.y > 0.001; n++) move(g, p, 0, 0, 1 / 120, -1);
            assert.equal(p.y, 0);
        }
        for (const [x, z] of terrainFor(i).hills) {
            Object.assign(p, { x: x - 5.8, z, y: 0, vy: 0 });
            for (let k = 0; k < 120; k++) move(g, p, 6, 0, 1 / 120);
            assert.ok(p.y >= 2.3, 'hill ' + i + ' ' + x + ',' + z + ' blocked at ' + p.x);
        }
        for (const b of w.fragile) {
            assert.equal(clear(w, b.x, b.z), false);
            const old = w.walk;
            blast(g, { kind: 'bomb', owner: 0, team: 0, x: b.x, y: 1, z: b.z });
            assert.ok(b.gone && w.broken.includes(b.id));
            if (old !== w.walk) assert.equal(w.fields.size, 0);
        }
        const visual = setup(0, i).w;
        syncBreaks(visual, snapshot(g).broken);
        assert.ok(visual.fragile.every((b) => b.gone));
        syncBreaks(visual, []);
        assert.ok(visual.fragile.every((b) => !b.gone));
    }
}
function destruction() {
    const { g, p, w } = setup();
    const b = w.fragile.find((b) => b.kind === 'panel');
    Object.assign(p, { x: b.x - 2.7, z: b.z, yaw: 0 });
    assert.ok(trace(w, p.x, 1, p.z, 1, 0, 0, 5) < 3);
    const before = w.walk;
    step(g, { slot: 5, shoot: true });
    assert.equal(g.shells.length, 1);
    for (let i = 0; i < 5; i++) equipmentTick(g, 1 / 30);
    assert.ok(b.gone);
    assert.ok(g.events.some((e) => e.type === 'blast'));
    assert.notEqual(w.walk, before);
    assert.ok(clear(w, b.x, b.z));
    assert.ok(trace(w, p.x, 1, p.z, 1, 0, 0, 5) > 3.2);
    assert.equal(p.rockets, 2);
    const timed = setup(2);
    step(timed.g, { slot: 6, shoot: true });
    assert.equal(timed.g.devices.length, 1);
    timed.g.time = 5.1;
    equipmentTick(timed.g, 1 / 30);
    assert.equal(timed.g.devices.length, 0);
    const remote = setup(4);
    step(remote.g, { slot: 6, shoot: true });
    assert.equal(snapshot(remote.g).remote, true);
    remote.g.time = 1;
    assert.ok(activate(remote.g, remote.p));
    equipmentTick(remote.g, 1 / 30);
    assert.equal(snapshot(remote.g).remote, false);
}
export function checkSpecialists() {
    kits();
    mines();
    positions();
    destruction();
}
