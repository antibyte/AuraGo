import { checkGrenades } from './test-voxel-territory-grenades.mjs';
import { completeRevive } from './test-voxel-territory-fieldwork.mjs';
import assert from 'node:assert/strict';
import { createMatch, step, move, snapshot, fire, ability } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { clear, floorAt, trace, field, nearest, visible } from '../ui/js/desktop/apps/voxel-territory/world.js';
import { terrainFor, syncBreaks } from '../ui/js/desktop/apps/voxel-territory/landscape.js';
import { softGround } from '../ui/js/desktop/apps/voxel-territory/verges.js';
import { avoid, station } from '../ui/js/desktop/apps/voxel-territory/vantage.js';
import { activate, blast, equipmentTick, equipmentView, mineLimit, known } from '../ui/js/desktop/apps/voxel-territory/devices.js';
import { profile, gear, slots, resupply } from '../ui/js/desktop/apps/voxel-territory/loadout.js';
import { heatTick, sidestepFire } from '../ui/js/desktop/apps/voxel-territory/heat.js';
import { useEquipment, chooseWeapon, watchForThrow } from '../ui/js/desktop/apps/voxel-territory/tactics.js';
import { placeConvoy } from '../ui/js/desktop/apps/voxel-territory/convoy.js';
import { think, steer } from '../ui/js/desktop/apps/voxel-territory/squad.js';
import { collect } from '../ui/js/desktop/apps/voxel-territory/supplies.js';

function setup(role = 0, index = 0) {
    const g = createMatch({ role, index });
    const p = g.actors[0];
    for (const a of g.actors) Object.assign(a, { x: 52, z: 0, y: 0, shield: 0 });
    Object.assign(p, { x: -56, z: 0, yaw: 0 });
    return { g, p, w: g.world };
}
function sharedKnife() {
    for (let role = 0; role < 5; role++) {
        const { g, p } = setup(role);
        const b = Object.assign(g.actors[8], { x: -55 });
        const before = b.hp;
        const stock = [p.ammo, p.pistol];
        step(g, { slot: 1, shoot: true });
        assert.equal(gear(p), 'knife');
        assert.equal(b.hp, before - 43);
        assert.equal(snapshot(g).actors[0].swing, g.time);
        step(g, { shoot: true });
        assert.equal(b.hp, before - 43, 'repeated swing before recovery');
        assert.deepEqual([p.ammo, p.pistol], stock);
        Object.assign(p, { slot: 3, human: false, target: b });
        chooseWeapon(g, p);
        assert.equal(p.slot, 1);
        g.time = 1;
        p.yaw = Math.PI;
        fire(g, p);
        assert.equal(b.hp, before - 43, 'hit behind actor');
        p.yaw = 0;
        b.x = -53;
        g.time = 2;
        fire(g, p);
        assert.equal(b.hp, before - 43, 'out of reach');
    }
}

function mortarArc() {
    const { g, p, w } = setup();
    p.pitch = -0.112;
    step(g, { slot: 6 });
    const projected = snapshot(g).arc;
    assert.equal(gear(p), 'mortar');
    assert.ok(projected);
    assert.equal(g.shells.length, 0);
    step(g, { shoot: true });
    assert.equal(p.shells, 2);
    assert.equal(p.slot, 6);
    assert.equal(g.shells[0].kind, 'mortar');
    advanceReactions(g, 6);
    const loading = snapshot(g);
    const loaded = loading.events.find(e => e.type === 'load' && e.code === 'mortar');
    assert.ok(loaded);
    assert.equal(loading.shells.length, 0, 'shell visible during the slide');
    assert.equal(g.shells[0].frame, 0);
    assert.ok(!loading.events.some(e => e.type === 'launch'));
    advanceReactions(g, 1);
    const firing = snapshot(g);
    assert.equal(firing.shells.length, 1);
    const fired = firing.events.filter(e => e.type === 'launch' && e.code === 'mortar');
    assert.equal(fired.length, 1);
    assert.equal(p.loft, fired[0].time);
    assert.ok(p.loft - loaded.time >= 0.22 && p.loft - loaded.time < 0.254);
    advanceReactions(g, 23);
    assert.ok(g.shells[0].y > 6);
    advanceReactions(g, 24);
    const impact = g.events.find((e) => e.type === 'blast' && e.code === 'mortar');
    assert.ok(impact);
    assert.deepEqual({ x: impact.x, y: impact.y, z: impact.z }, projected);
    assert.equal(floorAt(w, impact.x, impact.z), -0.25);
    assert.equal(trace(w, impact.x, 1, impact.z, 0, -1, 0, 3), 1.25);
    assert.equal(g.shells.length, 0);
    assert.equal(activate(g, p), false, 'charge gate');
    resupply(p, { amount: 1 });
    assert.equal(p.shells, 3);
    Object.assign(p, { charge: 1, vy: 1 });
    assert.equal(snapshot(g).arc, null);
    assert.equal(activate(g, p), false);
    assert.equal(p.shells, 3);
    Object.assign(p, { vy: 0, role: 2 });
    assert.equal(activate(g, p, 'mortar'), false);
    const bot = setup();
    const target = Object.assign(bot.g.actors[8], { x: -36, z: -2 });
    Object.assign(bot.p, { human: false, z: -2, target, ready: 0 });
    assert.ok(useEquipment(bot.g, bot.p));
    assert.equal(bot.g.shells[0].kind, 'mortar');
    assert.equal(gear(snapshot(bot.g).actors[0]), 'mortar');
    const blocked = setup();
    const other = Object.assign(blocked.g.actors[8], { x: -36, z: -2 });
    Object.assign(blocked.p, { human: false, z: -2, target: other, ready: 0 });
    Object.assign(blocked.g.actors[2], { x: -36, z: -2 });
    useEquipment(blocked.g, blocked.p);
    assert.equal(blocked.p.shells, 3, 'ignored teammate at marker');
}

function stolenUniform(bot = false) {
    const { g, p, w } = setup(4);
    for (const a of g.actors.slice(1)) a.hp = 0;
    p.human = !bot;
    const b = Object.assign(g.actors[8], {
        x: bot ? -53 : -55,
        down: 0,
        respawn: 9,
        fall: { speed: 0, vy: 0, from: 0 },
    });
    if (!bot) {
        for (let i = 0; i < 215; i++) step(g, { use: true });
        assert.ok(p.disguiseTime > 1.7 && !p.disguise);
        step(g, {});
        assert.equal(p.disguiseTime, 0);
        g.actors[9].target = p;
    }
    for (let i = 0; i < (bot ? 340 : 216); i++) step(g, { use: !bot });
    assert.ok(p.disguise > g.time);
    assert.equal(g.actors[9].target, null);
    assert.equal(p.coverName, b.name);
    assert.equal(p.coverRole, b.role);
    assert.equal(p.role, 4);
    assert.equal(b.uniformTaken, true);
    const s = snapshot(g);
    assert.equal(s.actors[0].coverName, b.name);
    assert.equal(s.events.filter((e) => e.type === 'uniform' && e.code === 'disguise').length, 1);
    return { g, p, w };
}

function undercover() {
    const { g, p, w } = stolenUniform();
    const guard = Object.assign(g.actors[9], { x: -54, yaw: Math.PI, hp: 100, role: 0 });
    think(g, guard);
    assert.equal(guard.target, null, 'ordinary opponent recognised a disguise');
    guard.target = p;
    steer(g, guard, 1 / 30);
    assert.equal(guard.target, null, 'retained old target');
    guard.role = 4;
    guard.yaw = 0;
    think(g, guard);
    assert.ok(p.disguise > g.time, 'spotted from behind');
    guard.yaw = Math.PI;
    w.smoke.push({ x: -55, z: 0, y: 1.2, radius: 3 });
    think(g, guard);
    assert.ok(p.disguise > g.time, 'spotted through smoke');
    w.smoke.length = 0;
    guard.x = p.x + 2.51;
    think(g, guard);
    assert.ok(p.disguise > g.time && !guard.target, 'remote scout revealed the uniform');
    Object.assign(guard, { x: p.x + 2.4, y: 1 });
    think(g, guard);
    assert.ok(p.disguise > g.time, 'reveal distance ignored elevation');
    Object.assign(guard, { x: p.x + 2.5, y: 0 });
    think(g, guard);
    assert.equal(p.disguise, 0);
    assert.equal(guard.target, p);
    assert.equal(p.mark, g.time + 4);
    const revealed = snapshot(g);
    assert.equal(revealed.actors[p.id].exposedUntil, p.mark);
    assert.equal(revealed.events.filter((e) => e.type === 'uniform' && e.code === 'exposed').length, 1);
    const other = stolenUniform(true);
    other.p.slot = 1;
    fire(other.g, other.p);
    assert.ok(other.p.disguise > other.g.time);
    other.g.time += 1;
    other.p.slot = 3;
    fire(other.g, other.p);
    assert.equal(other.p.disguise, 0, 'shot kept disguise');
    const player = setup(4);
    const masked = Object.assign(player.g.actors[8], { x: -46, disguise: 100 });
    const regular = Object.assign(player.g.actors[9], { x: -47 });
    assert.ok(ability(player.g, player.p));
    assert.ok(regular.mark > player.g.time, 'normal spotting lost range');
    assert.equal(masked.disguise, 100, 'long-range scan broke the disguise');
    assert.equal(masked.mark, 0);
    player.g.time += 2;
    player.p.charge = 1;
    masked.x = player.p.x + 2.5;
    assert.ok(ability(player.g, player.p));
    assert.equal(masked.disguise, 0);
    for (const mounted of [false, true]) uniformInLine(mounted);
}

function uniformInLine(mounted) {
    const { g, p } = stolenUniform();
    const guard = Object.assign(g.actors[9], {
        x: -51.8, yaw: Math.PI, hp: 100, role: 0, slot: 3, ammo: 30, deviceAt: 200,
    });
    const target = Object.assign(g.actors[1], { x: -58.1, hp: 100 });
    g.random = () => 0.5;
    think(g, guard);
    assert.equal(guard.target, target);
    g.time = guard.ready + 0.01;
    Object.assign(guard, { job: 'guard', goal: { x: guard.x, z: 0 }, pitch: -0.07, mounted });
    if (mounted) g.gun = {
        x: guard.x - 0.84, y: 0, z: 0, home: Math.PI, yaw: Math.PI, pitch: guard.pitch,
        user: guard.id, heat: 0, unlock: 0, contact: g.time,
        // Already settled on the target, so only the scout's disguise vetoes the shot.
        track: target.id, turn: 0, lift: 0, settle: g.time - 1, react: 0,
    };
    const hp = p.hp;
    const shot = () => g.events.find(e => e.type === 'shot' && e.id === guard.id);
    steer(g, guard, 1 / 30);
    assert.ok(!shot(), 'bot fired through an apparent teammate');
    // A human pulling the trigger can still hit the scout, just as a
    // bullet aimed at somebody else can hit a crossing actor.
    guard.human = true;
    guard.next = 0;
    fire(g, guard);
    assert.equal(shot()?.victim, p.id);
    assert.ok(p.hp < hp && p.disguise > g.time);
}

function kits() {
    for (let i = 0; i < 5; i++) {
        const { g, p } = setup(i);
        // Keep this solo kit test independent of the other fifteen actors
        // sharing the dummy spawn and reacting to contact during the wait.
        for (const other of g.actors.slice(1)) other.hp = 0;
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
        assert.equal(gear(p), ['launcher', 'syringe', 'tool', 'binoculars', 'smoke'][i]);
        p.next = 0;
        if (i === 3 || i === 4) {
            if (i === 3) p.pitch = -0.15;
            step(g, { shoot: true });
            for (let j = 0; j < 35; j++) equipmentTick(g, 1 / 30);
            if (i === 4) {
                assert.equal(g.world.smoke.length, 1);
                const cloud = g.world.smoke[0];
                const from = { x: cloud.x, y: 0, z: cloud.z - 1.35, height: 1.75 };
                const to = { ...from, z: cloud.z + 1.35 };
                assert.equal(visible(g.world, from, to), false, 'smoke failed to obscure distant actors');
                assert.equal(snapshot(g).smoke.length, 1);
                assert.equal(cloud.born, g.time);
                assert.equal(cloud.until, g.time + 10);
                g.time += 2;
                equipmentTick(g, 1 / 30);
                assert.equal(cloud.radius, 3.8);
                assert.equal(cloud.density, 1);
                let radius = cloud.radius, strength = 1;
                for (let tick = 166; tick < 300; tick++) {
                    g.time = cloud.born + tick / 30;
                    equipmentTick(g, 1 / 30);
                    assert.ok(cloud.radius >= radius && cloud.density < strength && cloud.density > 0);
                    radius = cloud.radius;
                    strength = cloud.density;
                    if (tick === 195) assert.equal(visible(g.world, from, to), false);
                }
                assert.equal(snapshot(g).smoke.length, 1);
                assert.ok(strength < 0.001 && visible(g.world, from, to), 'vision did not follow thinning smoke');
                g.time = cloud.until;
                equipmentTick(g, 1 / 30);
                assert.equal(visible(g.world, from, to), true, 'vision did not return');
                assert.equal(snapshot(g).smoke.length, 0);
            } else assert.equal(g.flights.length, 1);
        }
    }
    const { g, p } = setup(2);
    step(g, { slot: 7 });
    assert.equal(gear(p), 'mine');
    p.xp[6] = 200;
    step(g, { slot: 9 });
    assert.equal(gear(p), 'binoculars');
    step(g, { slot: 7, shoot: true });
    assert.equal(g.devices.length, 0, 'hard paving accepted a mine');
    assert.equal(snapshot(g).placement.soil, false);
    assert.equal(p.charge, 1);
    assert.equal(p.next, 0);
    p.z = -5;
    step(g, { slot: 7, shoot: true });
    assert.equal(g.devices.length, 1);
    step(g, { slot: 3, shoot: true });
    assert.equal(p.ammo, profile(p).clip);
    p.reserve = 0;
    p.grenades = 0;
    g.packs.push({ kind: 'ammo', ready: 0, owner: -1, x: p.x, y: 0, z: p.z, height: 0.35 });
    collect(g);
    assert.equal(p.reserve, profile(p).clip);
    assert.equal(p.grenades, 0, 'ammo pack replenished mission grenades');
}

function terrainAndFlags() {
    for (let index = 0; index < 6; index++) {
        const { g, p } = setup(2, index);
        for (const actor of g.actors.slice(1)) actor.hp = 0;
        Object.assign(p, { human: false, x: g.objective.x - 4, z: g.objective.z + 3 });
        let detour = false;
        for (let i = 0; i < 420 && !g.devices.length; i++) {
            step(g);
            detour ||= p.job === 'verge';
        }
        const m = g.devices[0];
        assert.equal(m?.kind, 'mine', 'bot failed on site ' + index);
        assert.ok(softGround(index, m.x, 0, m.z));
        if (index === 1) assert.ok(detour, 'bot did not walk to the soft tile');
        assert.equal(softGround(index, m.x, 3.2, m.z), false, 'upper storey');
        for (const [x, z] of g.world.site.blocks) assert.equal(softGround(index, x, 0, z), false, 'indoor floor');
    }
    const { g, p, w } = setup(2);
    p.slot = 10;
    assert.equal(snapshot(g).placement.ready, false);
    assert.equal(activate(g, p), false);
    Object.assign(p, { z: -5, vy: 1 });
    assert.equal(activate(g, p), false);
    p.vy = 0;
    assert.ok(activate(g, p));
    const m = g.devices[0];
    const mate = g.actors[3],
        scout = g.actors[12],
        foe = g.actors[8];
    Object.assign(mate, { x: m.x - 1.6, z: m.z, goal: { x: m.x + 4, z: m.z } });
    Object.assign(foe, { x: mate.x, z: mate.z, goal: mate.goal });
    assert.ok(Math.abs(avoid(g, mate, 5, 0)[1]) > 0, 'own flag ignored');
    assert.deepEqual(avoid(g, foe, 5, 0), [5, 0], 'enemy knew a hidden location');
    assert.equal(equipmentView(g, mate).devices[0].local, false);
    assert.deepEqual(equipmentView(g, foe).devices, []);
    Object.assign(scout, { x: m.x + 6, z: m.z, yaw: Math.PI, pitch: Math.atan2(m.y - 1.575, 6), human: true, slot: 7 });
    advanceReactions(g, 12);
    assert.ok(scout.scan > 0 && scout.scan < 1);
    assert.ok(equipmentView(g, scout).devices[0].local);
    w.smoke.push({ x: m.x + 3, z: m.z, y: 0.9, radius: 2, born: g.time - 1, until: g.time + 10 });
    advanceReactions(g, 32);
    assert.equal(scout.scan, 0, 'smoke did not interrupt scan');
    assert.equal(m.marked, false);
    assert.deepEqual(equipmentView(g, foe).devices, []);
    w.smoke.length = 0;
    scout.human = false;
    scout.slot = 3;
    advanceReactions(g, 2);
    assert.equal(snapshot(g).actors[scout.id].slot, 7, 'bot did not use binoculars');
    advanceReactions(g, 36);
    assert.equal(m.marked, true);
    assert.equal(equipmentView(g, foe).devices[0].local, false);
    assert.ok(Math.abs(avoid(g, foe, 5, 0)[1]) > 0, 'marked contact ignored');
    assert.ok(equipmentView(g, scout).spotted);
    // Check an entire crossing, including the approach and rejoining the route.
    for (const walker of [mate, foe]) {
        Object.assign(walker, { x: m.x - 2.65, z: m.z, way: null, detour: null, job: 'guard' });
        let closest = Infinity;
        for (let i = 0; i < 125; i++) {
            g.time += 1 / 30;
            steer(g, walker, 1 / 30);
            closest = Math.min(closest, Math.hypot(walker.x - m.x, walker.z - m.z));
        }
        assert.ok(closest > (walker === mate ? 0.55 : 1.07), 'walked across a flagged cell');
        assert.ok(Math.hypot(walker.x - walker.goal.x, walker.z - walker.goal.z) < 0.55, 'failed to rejoin route');
        walker.z = 0;
    }
    const rack = setup(2, 4);
    Object.assign(rack.p, { x: -32.94, z: -1, slot: 10 });
    assert.ok(snapshot(rack.g).placement.soil);
    assert.equal(activate(rack.g, rack.p), false, 'inside supply rack');
}

function mines() {
    const { g, p } = setup(2);
    const foe = g.actors[8],
        scout = g.actors[12],
        engineer = g.actors[10];
    p.z = -5;
    step(g, { slot: 7 });
    const target = snapshot(g).placement;
    assert.ok(target.valid && target.soil);
    step(g, { shoot: true });
    const m = g.devices[0];
    assert.equal(target.x, m.x);
    assert.equal(target.z, m.z);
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
    for (let i = 0; i < 73; i++) equipmentTick(g, 1 / 30);
    assert.equal(g.devices.length, 1);
    equipmentTick(g, 1 / 30);
    assert.equal(g.devices.length, 0);
    assert.equal(engineer.xp[2], 4);
    // Leave just one contact in the test area when the next batch goes live.
    scout.z = engineer.z = 0;
    for (let j = 0; j < mineLimit; j++) {
        Object.assign(p, { x: -56 + (j % 5) * 1.48, z: j < 5 ? -6 : -4.8, next: 0, charge: 1 });
        assert.ok(activate(g, p, 'mine'));
    }
    Object.assign(p, { x: -48.6, z: -6, next: 0, charge: 1 });
    assert.ok(equipmentView(g, p).placement.valid, 'test needs an otherwise free spot');
    assert.equal(activate(g, p, 'mine'), false);
    g.time = 4;
    Object.assign(foe, { x: g.devices[0].x, z: g.devices[0].z, shield: 0 });
    equipmentTick(g, 1 / 30);
    foe.yaw += 1;
    advanceReactions(g, 300);
    assert.equal(g.events.filter(e => e.code === 'mine-pressure').length, 1);
    assert.equal(foe.hp, foe.max);
    assert.equal(g.devices.length, mineLimit);
    foe.x += 0.24;
    equipmentTick(g, 1 / 30);
    assert.ok(foe.hp < foe.max);
    assert.equal(g.devices.length, mineLimit - 1);
}
function advanceReactions(g, ticks = 18) {
    for (let n = 0; n < ticks; n++) {
        g.time += 1 / 30;
        equipmentTick(g, 1 / 30);
    }
}

function cargoDamage() {
    const { g, p, w } = setup();
    const c = w.fragile.find((b) => b.kind === 'crate');
    const sight = (x) => trace(w, x, 1.3, c.z - 3, 0, 0, 1, 6);
    assert.ok(sight(c.x - 0.6) < 3);
    const stages = new Set();
    Object.assign(p, { x: c.x0 - 3, yaw: 0, pitch: Math.atan2(0.22 - 1.575, 3) });
    for (let i = 0; i < 14 && !c.gone; i++) {
        p.z = c.z - 0.65 + i * 0.11;
        fire(g, p);
        advanceReactions(g, 6);
        if (!c.gone) {
            assert.equal(w.debris.length, 0, 'fire before collapse');
            assert.ok(!clear(w, c.x, c.z), 'lost the base of a damaged crate');
            if (c.stage) stages.add(c.stage);
            if (c.stage === 1) {
                assert.equal(sight(c.x - 0.6), 6);
                assert.ok(sight(c.x + 0.6) < 3, 'both lids removed at once');
            }
        }
    }
    assert.deepEqual([...stages], [1, 2, 3]);
    assert.ok(c.gone && clear(w, c.x, c.z) && w.debris.length === 1);
    assert.deepEqual(
        g.events.filter((e) => e.type === 'splinter').map((e) => e.stage),
        [1, 2, 3, 4],
    );

    const drums = w.fragile.filter((b) => b.fuel);
    const b = drums[0];
    Object.assign(p, { x: b.x + 7, z: b.z, yaw: Math.PI, pitch: Math.atan2(0.47 - 1.575, 7) });
    const target = g.actors[12];
    Object.assign(target, { x: b.x + 1.6, z: b.z - 0.86, team: 1 - p.team, hp: 100 });
    const offset = w.cuts.length;
    fire(g, p);
    const fuel = () => g.events.filter((e) => e.type === 'blast' && e.code === 'fuel');
    assert.ok(b.gone && target.hp < 100 && clear(w, b.x, b.z));
    assert.equal(fuel()[0].id, p.id);
    assert.ok(
        snapshot(g, offset).cuts.some((c) => c[7] === 2),
        'no masonry loss near a drum',
    );
    const adjacent = w.fragile.find((b) => b.kind === 'crate' && b.x === -23);
    assert.ok(adjacent.stage && !adjacent.gone);
    advanceReactions(g);
    assert.ok(adjacent.gone);
    const d = drums[2];
    Object.assign(p, { x: d.x - 7, z: d.z, yaw: 0 });
    fire(g, p);
    assert.equal(fuel().length, 1, 'the prior snapshot already drained the first blast');
    assert.ok(d.gone && !drums[3].gone && !drums[4].gone);
    advanceReactions(g, 40);
    assert.equal(fuel().length, 3, 'one event per drum in this group');
    assert.equal(new Set(w.broken).size, w.broken.length);
    assert.ok(drums.slice(2, 5).every((d) => d.gone));
    assert.equal(w.reactions.length, 0);
    assert.equal(w.debris.length, 5);
}

function positions() {
    for (let i = 0; i < 6; i++) {
        const { g, p, w } = setup(4, i);
        assert.equal(w.structures.length, i === 0 ? 5 : 4);
        assert.equal(w.street.length, 11);
        assert.equal(w.street.filter((b) => b.model === 'tank').length, 2);
        for (const b of w.street) assert.ok(!clear(w, b.x, b.z));
        const routes = field(w, { x: -54, z: 0 });
        const facades = w.access.filter((l) => l.side);
        assert.equal(facades.length, 2);
        for (const l of facades) {
            const y = l.levels[0];
            assert.ok(routes[nearest(w, l.x, l.z)], 'unreachable facade ladder ' + i);
            for (let h = 0; h <= y; h += 0.1) assert.ok(clear(w, l.x, l.z, h, 0.41), 'blocked facade ladder');
            for (let offset = -0.94; offset < 1.04; offset += 0.1)
                assert.ok(clear(w, l.wall + l.side * offset, l.z, y), 'blocked parapet opening');
            assert.ok(!clear(w, l.wall, l.z - l.end * 2, y), 'missing parapet');
            const roof = { x: l.exitX, z: l.z, y };
            const responder = { ...p, x: l.x, z: l.z };
            assert.equal(station(g, responder, 'assist', roof), l);
            assert.equal(responder.perch.y, y);
            const inside = { ...p, x: l.wall - l.side * 0.2, z: l.z, y: 0, vy: 0 };
            move(g, inside, 0, 0, 1 / 60, 1);
            assert.notEqual(inside.rungs, l, 'climbed through the wall');
        }
        for (const s of w.structures) {
            const l = s.lift;
            assert.ok(routes[nearest(w, l.x, l.z)], 'unreachable ladder ' + i);
            Object.assign(p, { x: l.x, z: l.z, y: 0, vy: 0, landingDelay: 0 });
            for (const h of l.levels) {
                const ticks = Math.ceil(120 * ((h - p.y) / 1.5 + 0.6));
                for (let n = 0; n < ticks && p.y < h - 0.001; n++) move(g, p, 0, 0, 1 / 120, 1);
                assert.equal(p.y, h);
                move(g, p, 0, 0, 1 / 120);
                assert.ok(clear(w, p.x, p.z, h), 'invalid landing ' + i);
                assert.ok(Math.abs(floorAt(w, p.x, p.z, h) - h) < 0.01, 'floor missing');
                assert.ok(trace(w, s.x, h + 1.6, s.z, 0, -1, 0, 8) < 1.61);
                const x = s.x - s.w * 0.22;
                assert.ok(trace(w, x, h + 1.5, s.z, 0, 0, -1, s.d + 2) > s.d / 2 + 0.24, 'closed opening');
                assert.ok(trace(w, x, h + 0.52, s.z, 0, 0, -1, s.d + 2) < s.d / 2 + 0.1, 'missing sill');
            }
            for (let n = 0; n < 1300 && p.y > 0.001; n++) move(g, p, 0, 0, 1 / 120, -1);
            assert.equal(p.y, 0);
        }
        for (const [x, z] of terrainFor(i).hills) {
            Object.assign(p, { x: x - 5.8, z, y: 0, vy: 0 });
            for (let k = 0; k < 120; k++) move(g, p, 6, 0, 1 / 120);
            assert.ok(p.y >= 2.3, 'hill ' + i + ' ' + x + ',' + z + ' blocked at ' + p.x);
        }
        assert.equal(w.fragile.filter((b) => b.fuel).length, 8);
        for (const b of w.fragile) assert.equal(clear(w, b.x, b.z), false);
        for (const b of w.fragile) {
            if (b.gone) {
                assert.ok(w.broken.includes(b.id));
                continue;
            }
            const old = w.walk;
            blast(g, { kind: 'bomb', owner: 0, team: 0, x: b.x, y: 1, z: b.z });
            advanceReactions(g);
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
    for (const other of timed.g.actors.slice(1)) other.hp = 0;
    step(timed.g, { slot: 6, shoot: true });
    for (let i = 0; i < 839; i++) step(timed.g, { shoot: true });
    assert.equal(timed.g.devices.length, 0);
    step(timed.g, { shoot: true });
    assert.equal(timed.g.devices.length, 1);
    timed.g.time += 12;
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
function automaticClimbing() {
    for (let i = 0; i < 7; i++) {
        const { g, p, w } = setup(4, i);
        for (const b of g.actors.slice(1)) b.hp = 0;
        for (const l of [...w.access, ...w.ladders]) {
            const yaw = l.deck || l.side > 0 ? Math.PI : 0;
            const start = { x: l.x - Math.cos(yaw) * 0.86, z: l.z, y: 0, vy: 0, apex: 0 };
            Object.assign(p, start, { yaw: yaw + Math.PI });
            step(g, { up: true });
            assert.ok(!p.climbing, 'caught a ladder while moving away');
            Object.assign(p, start, { yaw });
            const onLadder = (input) => {
                const { x, z } = p;
                step(g, input);
                assert.ok(Math.hypot(p.x - x, p.z - z) <= 5.8 / 120 + 1e-8, 'snapped to a rung or landing');
                assert.ok(Math.cos(p.yaw - yaw) > 0.999999, 'turned on the ladder');
            };
            // Include the walk to the first rung on every type of ladder.
            for (let n = 0; n < 86; n++) onLadder({ up: true });
            assert.ok(p.y > 0.7 && snapshot(g).actors[0].climbing, 'forward alone must climb');
            const grip = p.y;
            assert.ok(grip <= 1.13, 'player climbed too fast');
            for (let n = 0; n < 7; n++) step(g, {});
            assert.equal(p.y, grip, 'sliding while idle');
            step(g, { down: true });
            assert.ok(p.y < grip);
            for (let n = 0; n < 1400 && p.y < l.levels.at(-1) - 0.001; n++) onLadder({ up: true });
            assert.equal(p.y, l.levels.at(-1));
            assert.ok(!p.climbing && clear(w, p.x, p.z, p.y));
            assert.ok(Math.abs(floorAt(w, p.x, p.z, p.y) - p.y) < 0.01, 'unsafe dismount');
            if (l.side) {
                for (let n = 0; n < 18; n++) onLadder({ down: true });
                const halfway = p.x;
                onLadder({});
                assert.equal(p.x, halfway);
                onLadder({ up: true });
                assert.ok((halfway - p.x) * l.side > 0);
            }
            for (let n = 0; n < 1280 && p.y > 0.001; n++) onLadder({ down: true });
            assert.equal(p.y, 0);
            assert.ok(!p.climbing);
        }
        assert.equal(g.events.filter((e) => e.type === 'land').length, 0, 'safe ladder descents caused damage');
    }
}
function botClimbing() {
    for (let index = 0; index < 6; index++) {
        const { g, p, w } = setup(4, index);
        for (const a of g.actors.slice(1)) a.hp = 0;
        for (const l of [...w.access, ...w.ladders]) {
            for (const y of l.levels) {
                const s = w.structures.find((s) => s.lift === l || s.roof === l);
                const start = { x: l.deck ? l.foot + 1 : l.x + (l.side || -1) * 1.8, z: l.z };
                const end = l.deck ? { x: l.foot - 3, z: l.z }
                    : l.side ? { x: l.exitX - l.side * 2, z: l.z - l.end * 1.45 }
                    : { x: l.x + 0.1, z: s.z - 0.4 };
                Object.assign(p, start, {
                    human: false,
                    y: 0,
                    vy: 0,
                    apex: 0,
                    way: null,
                    strideX: 0,
                    strideZ: 0,
                    goal: l.deck ? end : l,
                    perch: l.deck ? null : { ...end, lift: l, y },
                });
                for (const up of [true, false]) {
                    if (!up) {
                        if (p.perch) p.perch.returning = true;
                        p.goal = start;
                        p.way = null;
                    }
                    const target = up ? end : l.deck ? start : { x: l.x + (l.side ? l.side * 0.32 : -1.29), z: l.z };
                    let entries = 0,
                        grip = 0;
                    for (let tick = 0; tick < 30 * (3 + y / 1.5); tick++) {
                        const last = p.y,
                            attached = p.climbing;
                        g.time += 1 / 30;
                        steer(g, p, 1 / 30);
                        if (!attached && p.climbing) entries++;
                        if (attached && !p.climbing) {
                            assert.ok(p.timeCheck >= g.time + 1.39, 'walking timer expired on ladder');
                            assert.equal(p.lastX, p.x);
                            assert.equal(p.lastZ, p.z);
                        }
                        if (p.climbing && attached && Math.abs(p.y - last) > 0.005 && Math.abs(p.y - y) > 0.05)
                            assert.ok(Math.abs((p.y - last) * 30 - (up ? 1.55 : -1.8)) < 0.03 || l.side && p.y > y - 0.1);
                        if (p.climbing && ++grip === 9) p.way = null;
                        assert.ok(up ? p.y >= last - 1e-6 : p.y <= last + 1e-6, 'reversed on ladder');
                        if (
                            !p.climbing &&
                            Math.abs(p.y - (up ? y : 0)) < 0.01 &&
                            Math.hypot(target.x - p.x, target.z - p.z) < 0.4
                        )
                            break;
                    }
                    const label = JSON.stringify({ index, l, up, y, target, x: p.x, z: p.z, height: p.y, way: p.way });
                    assert.equal(entries, 1, label);
                    assert.ok(!p.climbing && !p.crossing && clear(w, p.x, p.z, p.y), label);
                    assert.ok(Math.abs(floorAt(w, p.x, p.z, p.y) - (up ? y : 0)) < 0.01, label);
                    assert.ok(Math.hypot(target.x - p.x, target.z - p.z) < 0.4, label);
                }
            }
        }
        assert.equal(g.events.filter((e) => e.type === 'land').length, 0);
    }
}
function crowdedLanding() {
    // The foundry flag is on the outside edge of a walkway. A second
    // bot moving towards it used to push its neighbour over the edge.
    const { g, p, w } = setup(4, 4);
    const [x, z] = w.site.flag;
    const other = g.actors[1];
    Object.assign(p, { human: false, x: x - 0.12, z: z - 0.23, y: 3.2, goal: { x, z }, job: 'flag' });
    Object.assign(other, { x: x - 0.45, z: z - 0.48, y: 3.2 });
    for (let i = 0; i < 90; i++) {
        steer(g, p, 1 / 30);
        assert.equal(p.y, 3.2, 'crowd pushed bot off walkway');
        assert.equal(p.climbing, false);
    }
    p.way = null;
    const ladder = w.ladders[0];
    p.goal = { x: ladder.foot + 1, z: ladder.z };
    other.hp = 0;
    for (let i = 0; i < 90; i++) steer(g, p, 1 / 30);
    assert.ok(!p.climbing && p.y === 0 && p.hp === p.base, 'failed to leave crowded deck safely');
}

function steadySteering() {
    const { g, p } = setup();
    const friend = g.actors[1];
    const goal = { x: -51, z: 0 };
    for (const [i, a] of [p, friend].entries())
        Object.assign(a, { human: false, x: -54 + i, z: 0, goal, job: 'guard' });
    for (let frame = 0; frame < 180; frame++) {
        g.time += 1 / 30;
        for (const a of [p, friend]) {
            const { x, z, yaw } = a;
            steer(g, a, 1 / 30);
            if (frame > 90) {
                assert.ok(Math.hypot(a.x - x, a.z - z) < 0.002, 'crowded goal makes bot shuffle');
                assert.ok(Math.abs(a.yaw - yaw) < 0.002, 'crowded goal makes bot turn');
            }
        }
    }
    assert.ok(Math.hypot(p.x - friend.x, p.z - friend.z) > 0.5);
    for (const a of [p, friend]) assert.ok(Math.hypot(a.x - goal.x, a.z - goal.z) < 0.65);
    friend.hp = 0;
    const m = { kind: 'mine', marked: true, x: -48, y: 0, z: 0, team: 1 - p.team };
    g.devices.push(m);
    p.way = null;
    p.goal = { x: -44, z: 0 };
    let side = 0;
    for (let i = 0; i < 120; i++) {
        g.time += 1 / 30;
        steer(g, p, 1 / 30);
        if (Math.abs(p.x - m.x) < 1.5) {
            side ||= Math.sign(p.z);
            assert.ok(side * p.z > 0.5, 'reversed detour');
        }
    }
    assert.ok(side && Math.hypot(p.x - p.goal.x, p.z) < 0.4, 'failed to pass hazard');
}
function lettingGo() {
    for (const [which, from] of [
        [0, 9.32],
        [2, 8.18],
    ]) {
        const { g, p, w } = setup();
        const l = w.access[which];
        for (const actor of g.actors.slice(1)) actor.hp = 0;
        Object.assign(p, { x: l.x - 0.8, z: l.z, y: 0, yaw: 0 });
        for (let i = 0; i < 960 && p.y < from; i++) step(g, { up: true });
        assert.ok(p.y >= from && p.climbing);
        step(g, { up: true, jump: true });
        for (let i = 0; i < 170 && p.hp; i++) step(g, { up: true });
        assert.ok(!p.climbing && p.hp === 0);
        assert.equal(p.respawn > 0, which === 0);
        assert.equal(p.down > 0, which === 2);
        if (p.down) {
            const medic = g.actors.find((a) => !a.human && a.team === p.team);
            Object.assign(medic, { x: p.x - 0.85, y: 0, z: p.z, hp: 120, role: 1, syringes: 2 });
            assert.ok(completeRevive(g, medic));
            step(g, {});
            assert.ok(p.hp > 0 && p.y === 0 && !p.climbing);
        }
    }
}
function landings() {
    for (const dt of [1 / 120, 1 / 30]) {
        for (const height of [1.65, 3.2, 6.4, 8.4, 9.6]) {
            const { g, p } = setup();
            const health = p.hp;
            p.y = height;
            for (let i = 0; i < 160 && p.y > 0; i++) move(g, p, 0, 0, dt);
            assert.equal(p.y, 0);
            assert.equal(g.events.filter((e) => e.type === 'land').length, +(height > 1.65));
            if (height < 7.6) {
                const damage = height === 1.65 ? 0 : height === 3.2 ? 20 : 84;
                assert.equal(p.hp, health - damage);
            } else {
                assert.equal(p.hp, 0);
                assert.equal(p.down > 0, height < 9.4);
                assert.equal(p.respawn > 0, height >= 9.4);
            }
        }
    }
}
function radio() {
    const { g, p } = setup();
    const [medic, mate] = g.actors.filter((a) => a.team === p.team && !a.human);
    Object.assign(medic, { x: -55, role: 1, syringes: 10 });
    Object.assign(mate, { x: -54, hp: 0, down: 10 });
    assert.ok(completeRevive(g, medic));
    const lines = () => g.events.filter((e) => e.type === 'radio' && e.code === 'revived');
    assert.equal(lines().length, 0);
    for (const time of [5, 10, 35, 40]) {
        g.time = time;
        g.order = { ids: [medic.id], code: 'medic' };
        Object.assign(p, { hp: 0, down: time + 10 });
        assert.ok(completeRevive(g, medic));
        assert.ok(p.hp > 0 && !g.order);
        assert.equal(lines().length, time < 40 ? 1 : 2);
    }
    assert.equal(g.revived, 5);
    assert.ok(!g.events.some((e) => e.code === 'thanks'));
}
function surfaceDamage() {
    const { g, p, w } = setup();
    const wall = w.fragile.find((b) => b.kind === 'panel');
    Object.assign(p, { x: wall.x - 2.7, z: wall.z, yaw: 0, pitch: 0 });
    const old = w.walk;
    const mate = g.actors[1];
    Object.assign(mate, { x: p.x + 1, z: p.z });
    fire(g, p);
    assert.equal(wall.wear, 0, 'damage behind actor');
    mate.x = 52;
    const attempt = () => {
        p.next = 0;
        fire(g, p);
    };
    attempt();
    const hit = g.events.at(-1);
    assert.equal(hit.surface, 'panel');
    assert.equal(hit.cover, wall.id);
    assert.equal(hit.axis, 0);
    assert.equal(hit.facing, -1);
    assert.ok(wall.wear > 0 && !wall.gone);
    assert.equal(old, w.walk);
    const d = trace(w, p.x, 1.575, p.z, 1, 0, 0, 5);
    assert.ok(Math.abs(d - (wall.x0 - p.x + 0.125)) < 1e-5, 'one missing cell');
    for (let i = 0; i < 45 && !wall.gone; i++) {
        // Once a hole is through, only its solid neighbours can take more wear.
        p.pitch = (i % 9 - 4) * 0.059;
        attempt();
    }
    assert.ok(wall.gone && w.broken.includes(wall.id));
    assert.notEqual(w.walk, old);
    assert.ok(clear(w, wall.x, wall.z));
    assert.ok(trace(w, p.x, 1, p.z, 1, 0, 0, 5) > 3.2);
}
function materialLoss() {
    const {g, p, w} = setup();
    Object.assign(p, {x: -42.53, y: 0, z: -9, yaw: -Math.PI / 2, pitch: 0, slot: 2});
    const ray = (x, y) => trace(w, x, y, -9, 0, 0, -1, 5);
    const shoot = () => {
        p.next = 0;
        fire(g, p);
        return g.events.at(-1).cut;
    };
    assert.equal(shoot(), 'cracked');
    assert.equal(w.cuts.length, 1);
    assert.ok(ray(p.x, 1.575) > 2.9 && ray(p.x, 1.575) < 3);
    assert.ok(ray(p.x, 2.1) < 2.8);
    assert.equal(shoot(), 'shattered');
    assert.equal(ray(p.x, 2.1), 5, 'glass still blocked after shattering');
    assert.ok(ray(-41.98, 2.1) < 2.8, 'frame removed with pane');
    assert.equal(snapshot(g, 1).cuts.length, 1, 'duplicated edit log');
    assert.equal(snapshot(g, 2).cuts.length, 0);
    p.x = -53.25;
    assert.equal(shoot(), 'chip', 'poster treated as glass');
    assert.equal(shoot(), 'chip');
    assert.ok(ray(p.x, 1.575) > 3 && ray(p.x, 1.575) < 3.1);
    const before = w.walk;
    assert.equal(clear(w, -51.4, -12), false);
    blast(g, {owner: p.id, team: p.team, x: -51.4, y: 1.15, z: -11.65, kind: 'launcher'});
    const impact = g.events.find(e => e.type === 'blast');
    assert.equal(impact.masonry.first, 4);
    assert.ok(impact.masonry.end > impact.masonry.first);
    assert.equal(impact.masonry.end, w.cuts.length);
    assert.ok(impact.strikes.some(hit => hit.id === p.id));
    assert.ok(clear(w, -51.4, -12), 'breach still blocked');
    assert.ok(!clear(w, -54.4, -12), 'undamaged wall lost');
    assert.notEqual(w.walk, before);
    assert.equal(ray(-51.4, 1.4), 5);
    assert.ok(ray(-51.4, 3.2) < 2.8, 'opening too tall');
}
function heatDamage() {
    const {g,p,w}=setup();
    const f=w.burning.find(f=>f.y<1.6);
    const near=(a,offset)=>Object.assign(a,{x:f.x+offset*f.nx,z:f.z+offset*f.nz,y:0,shield:0});
    const friend=near(g.actors[1],.5);
    near(p,.1);
    const health=p.hp;
    heatTick(g);
    assert.ok(p.hp<health && friend.hp<friend.base && friend.avoidFire);
    assert.equal(p.hitAt,g.time);
    const [dx,dz]=sidestepFire(friend,0,0);
    assert.ok(dx*f.nx+dz*f.nz>0);
    const hit=p.hp;
    heatTick(g);
    assert.equal(p.hp,hit,'heat per frame');
    g.time=1;
    near(p,-1.23);
    heatTick(g);
    assert.equal(p.hp,hit,'damage behind solid wall');
    near(p,2);
    heatTick(g);
    assert.equal(p.hp,hit,'damage at distance');
    near(p,.1);
    p.y=5;
    heatTick(g);
    assert.equal(p.hp,hit,'damage on different floor');
    p.y=0;
    p.shield=1.5;
    heatTick(g);
    assert.equal(p.hp,hit,'spawn protection');
    p.hp=1;
    g.time=2;
    heatTick(g);
    assert.equal(p.down,32);
    assert.equal(p.deaths,1);
    assert.deepEqual(g.score,[0,0]);
    assert.equal(p.points,0);
    assert.equal(g.events.at(-1).by,undefined);
    const crate=w.fragile.find(b=>b.kind==='crate');
    const before=w.debris.length;
    blast(g,{owner:0,team:0,kind:'launcher',x:crate.x-1.25,z:crate.z,y:.4});
    assert.ok(!crate.gone && crate.stage === 1 && w.debris.length === before);
    advanceReactions(g);
    assert.ok(w.debris.length>before);
    const debris=snapshot(g).debris[0];
    const other=g.actors[3];
    Object.assign(other,{x:debris.x,y:0,z:debris.z,hp:100,shield:0});
    g.time+=.25;
    heatTick(g);
    assert.ok(other.hp<100,'burning debris did not cause damage');
    const hp=other.hp;
    g.time+=14;
    heatTick(g);
    assert.equal(w.debris.length,0);
    assert.equal(other.hp,hp,'expired fire');
}

function equipmentDecisions() {
    for(const [role,key] of ['launcher','grenade','grenade','support','smoke'].entries()){
        const {g,p}=setup(role);
        const b=g.actors[8];
        Object.assign(b,{x:-44,z:0});
        Object.assign(p,{human:false,target:b,hp:55,ready:0});
        if (role === 3) { g.time = 35; b.x = -39; }
        if (key === 'grenade') {
            Object.assign(g.actors[9], { x: -44, z: 1.35 });
            for (let i = 0; i <= 8; i++) {
                g.time = i / 5;
                watchForThrow(g, p, b);
                if (i <= 5) assert.equal(useEquipment(g, p), false, 'spent grenade on first contact');
            }
        }
        assert.ok(useEquipment(g,p),key);
        if (role === 3) assert.equal(g.flights.length, 1);
        else assert.equal(g.shells[0]?.kind,key);
        assert.equal(gear(snapshot(g).actors[0]),role === 3 ? 'binoculars' : key);
        assert.equal(useEquipment(g,p),false,'ignored cooldown');
        if (key === 'grenade') {
            assert.equal(p.grenades, 1);
            assert.equal(g.shells[0].vy, Math.sin(p.pitch) * 16 + 3.1, 'bot ignored the preview pitch');
            assert.equal(g.shells[0].until, g.time + 3);
        }
        if(key==='launcher')assert.equal(p.rockets,2);
    }
    const {g,p}=setup(0);
    const target=Object.assign(g.actors[8],{x:-44,z:0});
    Object.assign(p,{human:false,target,ready:0});
    Object.assign(g.actors[2],{x:-45,z:0});
    assert.equal(useEquipment(g,p),false,'friendly beside landing');
    assert.equal(g.shells.length,0);
    assert.equal(p.rockets,3);
    p.ammo=p.reserve=0;
    chooseWeapon(g,p);
    assert.equal(p.slot,2);
    g.time=1;
    fire(g,p);
    assert.equal(p.pistol,7);
    p.target=null;
    p.reserve=12;
    chooseWeapon(g,p);
    assert.ok(p.slot===3 && p.reload>0);
    for(const role of [2,4]){
        const {g,p,w}=setup(role);
        const crate=w.fragile.find(b=>b.kind==='crate');
        Object.assign(p,{human:false,x:crate.x-2,z:crate.z,goal:{x:crate.x+5,z:crate.z}});
        assert.ok(useEquipment(g,p));
        if (role === 2) {
            assert.equal(g.devices.length, 0);
            for (let i = 1; i <= 210; i++) { g.time = i / 30; steer(g, p, 1 / 30); }
        }
        assert.equal(g.devices[0].kind,role===2?'bomb':'satchel');
        assert.ok(p.retreat);
        g.time+=2;
        if(role===4){
            assert.equal(useEquipment(g,p),false);
            p.x-=8;
            assert.equal(useEquipment(g,p),true);
        } else g.time=g.devices[0].until;
        equipmentTick(g,1/30);
        assert.equal(g.devices.length,0);
        advanceReactions(g);
        assert.equal(crate.gone,true);
    }
    const engineer=setup(2);
    Object.assign(engineer.p,{human:false,x:engineer.g.objective.x,z:engineer.g.objective.z});
    assert.ok(useEquipment(engineer.g,engineer.p));
    assert.equal(engineer.g.devices[0].kind,'mine');
    const medic=setup(1);
    Object.assign(medic.p,{human:false,hp:25,target:medic.g.actors[8]});
    medic.p.xp[1]=140;
    assert.ok(useEquipment(medic.g,medic.p));
    assert.equal(medic.p.braced,10);
    const fog=setup();
    Object.assign(fog.g.actors[8],{x:-44,z:0});
    Object.assign(fog.p,{human:false,ready:0});
    fog.w.smoke.push({x:-50,z:0,y:1.2,radius:3});
    think(fog.g,fog.p);
    assert.equal(fog.p.target,null);
    assert.equal(fog.g.shells.length,0);
}

function blockedSight() {
    {
        const { g, w, p } = setup();
        const b = g.actors[12];
        Object.assign(p, { x: -56, z: 0 });
        Object.assign(b, { x: -44, z: 0 });
        assert.ok(visible(w, p, b));
        blast(g, { owner: p.id, team: p.team, x: -50, z: 0, y: 0.24, kind: 'grenade' });
        advanceReactions(g, 9);
        assert.equal(visible(w, p, b), false, 'fresh blast failed to mask a contact');
        assert.equal(visible(w, b, p), false);
        assert.equal(snapshot(g).smoke.length, 0, 'duplicated the explosion as a smoke screen');
        advanceReactions(g, 63);
        assert.ok(visible(w, p, b) && !w.blasts.length);
    }
    // All travelling wagons, including both turns and damaged tilt. Verify
    // the old position is free as soon as the wagon moves on.
    for (let index = 0; index < 6; index++) {
        const { w } = setup(0, index);
        for (const v of w.street.slice(0, 5)) {
            const dx = +v.turn,
                dz = +!v.turn;
            const a = { x: v.x - dx * 1.6, y: 0, z: v.z - dz * 1.6, height: 1.75 };
            const b = { ...a, x: v.x + dx * 1.6, z: v.z + dz * 1.6 };
            assert.equal(visible(w, a, b), false, v.model + ' appears transparent');
        }
        const stall = w.fragile.find((b) => b.decor?.model === 'stall');
        const {
            x,
            z,
            decor: { turn },
        } = stall;
        const through = (y) => trace(w, x - 2 * turn, y, z - 2 * !turn, +turn, 0, +!turn, 3.5);
        assert.ok(through(2.7) < 1.1, 'missing canvas');
        assert.equal(through(1.7), 3.5, 'closed the opening above the stall');
        stall.gone = true;
        assert.equal(through(2.7), 3.5, 'floating canopy after destruction');
        const path = w.site.route[2][3];
        if (!path) continue;
        for (let part = 1; part < path.length; part++) {
            const [sx, sz] = path[part - 1],
                [ex, ez] = path[part];
            const x = (sx + ex) / 2,
                z = (sz + ez) / 2;
            const dx = +(sx === ex),
                dz = +(sz === ez);
            const a = { x: x - 0.96 * dx, y: 0, z: z - 0.96 * dz, height: 1.75 };
            const b = { ...a, x: x + 0.96 * dx, z: z + 0.96 * dz };
            for (const broken of [false, true]) {
                placeConvoy(w, { x, z, path, part, broken });
                assert.equal(visible(w, a, b), false);
                assert.equal(visible(w, b, a), false);
                const hit = {};
                assert.ok(trace(w, a.x, 1.46, a.z, dx, 0, dz, 1.92, hit) < 0.4);
                assert.equal(hit.box.kind, 'convoy', [index, part, broken].join(','));
                placeConvoy(w, { x: ex, z: ez, path, part, broken });
                assert.ok(visible(w, a, b), 'stale wagon at ' + [index, part]);
            }
        }
        placeConvoy(w, {});
        assert.equal(w.convoy, null);
    }

    // Acquire the actor first, then insert moving cover or smoke before the
    // next steering tick. No hidden target update is allowed via a scout mark.
    for (const d of [1.4, 12]) {
        const { g, p, w } = setup();
        const b = g.actors[8];
        for (const other of g.actors) if (other !== p && other !== b) other.hp = 0;
        Object.assign(p, { human: false, deviceAt: 100, ready: 0 });
        Object.assign(b, { x: p.x + d, z: p.z, mark: 40 });
        g.tick = 4;
        g.time = 1;
        think(g, p);
        assert.equal(p.target?.id, b.id);
        const shots = p.ammo;
        const cloud = { x: p.x + d / 2, y: 1.25, z: p.z, radius: 3.8, born: 1, until: 11 };
        if (d > 2) {
            placeConvoy(w, {
                x: cloud.x,
                z: 0,
                path: [
                    [-50, -3],
                    [-50, 3],
                ],
                part: 1,
            });
            Object.assign(p, { ready: 0, deviceAt: 0 });
            assert.equal(useEquipment(g, p), false);
            steer(g, p, 1 / 30);
            assert.equal(p.target, null);
            assert.equal(p.ammo, shots);
            placeConvoy(w, {});
            p.deviceAt = 100;
            think(g, p);
            assert.equal(p.target?.id, b.id);
        }
        w.smoke.push(cloud);
        assert.equal(visible(w, p, b), false);
        if (d < 2) {
            p.hp -= 25;
            const hp = p.hp;
            g.packs.push({ x: p.x, y: 0, z: p.z, height: 0.24, kind: 'health', ready: 0, owner: -1 });
            collect(g);
            assert.ok(p.hp > hp, 'smoke blocked physical contact');
        }
        assert.equal(visible(w, b, p), false);
        const memory = { ...p.memory };
        b.z += 0.08;
        Object.assign(p, { ready: 0, deviceAt: 0 });
        assert.equal(useEquipment(g, p), false);
        steer(g, p, 1 / 30);
        assert.equal(p.target, null);
        assert.equal(p.ammo, shots);
        assert.equal(g.shells.length, 0);
        g.time = 5;
        think(g, p);
        assert.equal(p.target, null);
        assert.deepEqual(p.memory, memory, 'unseen mark exposed a moving actor');
        g.time = 11;
        equipmentTick(g, 1 / 30);
        think(g, p);
        assert.equal(p.target?.id, b.id, 'failed to reacquire after smoke cleared');
    }
}

function tunnelRoutes() {
    for (const index of [0, 4]) {
        for (const direction of [0, 1]) {
            const { g, p, w } = setup(0, index);
            const port = w.tunnel.ports[direction];
            const exit = w.tunnel.ports[1 - direction];
            const via = w.tunnel.via;
            const street = port.x + port.side * (Math.ceil(port.half) + 1);
            // The pavement must separate two overlapping positions, including sight lines.
            assert.equal(floorAt(w, via.x, via.z, 0), 0);
            assert.equal(floorAt(w, via.x, via.z, via.y), via.y);
            assert.ok(trace(w, via.x, via.y + 1.5, via.z, 0, 1, 0, 9) < 3);
            assert.equal(trace(w, via.x, 1, via.z, 0, -1, 0, 9), 1);
            assert.ok(trace(w, port.x, 1, port.z, 0, -1, 0, 9) > 3);
            assert.ok(field(w, via)[nearest(w, street, port.z)]);
            assert.ok(clear(w, street, port.z));
            for (const b of g.actors) if (b !== p) Object.assign(b, { hp: 0, respawn: 999 });
            const hp = p.hp;
            Object.assign(p, { x: street, z: port.z, yaw: port.side < 0 ? 0 : Math.PI });
            for (let i = 0; i < 510 && p.y > via.y; i++) step(g, { up: true });
            assert.equal(p.y, via.y, 'walk down from the street');
            assert.ok(!p.rungs);
            p.yaw += Math.PI;
            for (let i = 0; i < 510 && (p.y < 0 || p.rungs); i++) step(g, { up: true });
            assert.equal(p.y, 0);
            assert.ok((p.x - port.x) * port.side >= port.half);
            assert.equal(p.hp, hp, 'controlled descent should not cause fall damage');

            // Use the ordinary planner and acceleration, including every turn and both lips.
            const sim = createMatch({ index, botsOnly: true });
            const bot = sim.actors[direction * 8 + 5];
            sim.stage = direction ? 0 : 1;
            for (const peer of sim.actors) if (peer !== bot) peer.hp = 0;
            Object.assign(bot, { x: street, z: port.z });
            let middle = false;
            for (let i = 0; i < 900 && !bot.passageAfter; i++) {
                sim.time = i / 30;
                if (i % 5 === 0) think(sim, bot);
                steer(sim, bot, 1 / 30);
                if (bot.y === via.y && Math.hypot(bot.x - via.x, bot.z - via.z) < 1.2) middle = true;
            }
            assert.ok(middle && bot.passageAfter && !bot.crossing && !bot.rungs);
            assert.equal(bot.y, 0);
            assert.ok((bot.x - exit.x) * exit.side >= exit.half && Math.abs(bot.z - exit.z) < 1.2);
        }
    }
}

function edgeLandings() {
    for (let index = 0; index < 6; index++) {
        const { g, p, w } = setup(0, index);
        for (const a of g.actors) if (a !== p) a.hp = 0;
        for (const s of w.structures.filter(s => s.roof)) {
            for (const window of [true, false]) {
                const y = window ? s.levels[0] : s.roof.levels[0];
                const z = s.z - s.d / 2;
                const x = s.x + (window ? s.w * 0.22 : 0);
                Object.assign(p, { x, z: z + 1.25, y, apex: y, vy: 0, yaw: -Math.PI / 2, energy: 1, shield: 60 });
                // Release forward while the footprint still straddles the lip.
                for (let i = 0; i < 110; i++) step(g, { jump: i === 0, up: i < (window ? 38 : 20) });
                assert.ok(Math.abs(p.y - y - (window ? 0.91 : 0.54)) < 0.001);
                assert.ok(clear(w, p.x, p.z, p.y, 0.34, p.height));
                assert.equal(p.height, window ? 1.18 : 1.75);
                assert.equal(p.vy, 0);
                for (let i = 0; i < 65; i++) step(g, { down: i < 26 });
                assert.ok(p.z > z + 0.95 && Math.abs(p.y - y) < 0.001, 'trapped at a lip on ' + index);
                assert.equal(p.height, 1.75);
            }
        }
    }
}

export function checkSpecialists() {
    edgeLandings();
    tunnelRoutes();
    sharedKnife();
    mortarArc();
    undercover();
    cargoDamage();
    blockedSight();
    heatDamage();
    equipmentDecisions();
    materialLoss();
    automaticClimbing();
    botClimbing();
    steadySteering();
    crowdedLanding();
    landings();
    lettingGo();
    radio();
    surfaceDamage();
    kits();
    checkGrenades();
    terrainAndFlags();
    mines();
    positions();
    destruction();
}
