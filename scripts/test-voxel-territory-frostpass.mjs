import assert from 'node:assert/strict';
import { createMatch, snapshot, step, move, fire } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { inView } from '../ui/js/desktop/apps/voxel-territory/perception.js';
import { west, east, crosscut, gateX, spur, vessels, treadHeight } from '../ui/js/desktop/apps/voxel-territory/frostpass.js';
import { ridgePost } from '../ui/js/desktop/apps/voxel-territory/teamplay.js';
import { routesFor } from '../ui/js/desktop/apps/voxel-territory/depot.js';
import { actionAudio } from '../ui/js/desktop/apps/voxel-territory/action-audio.js';
import { mechanicalBuffer, armourBuffer, armourTakes } from '../ui/js/desktop/apps/voxel-territory/mechanical.js';
import { sites, spawns, chapterStart, missions, nextMission } from '../ui/js/desktop/apps/voxel-territory/maps.js';
import { clear, trace, field, nearest, floorAt, point, cell, nextStep, rebuild } from '../ui/js/desktop/apps/voxel-territory/world.js';
import { approach } from '../ui/js/desktop/apps/voxel-territory/landscape.js';
import { deckStep } from '../ui/js/desktop/apps/voxel-territory/vantage.js';
import { damageLadders } from '../ui/js/desktop/apps/voxel-territory/ladder-damage.js';
import { activate, blast, equipmentTick, impactCover } from '../ui/js/desktop/apps/voxel-territory/devices.js';
import { escortRadius, repairRadius } from '../ui/js/desktop/apps/voxel-territory/escort.js';
import { useEquipment } from '../ui/js/desktop/apps/voxel-territory/tactics.js';
import { incapacitate, joinWave } from '../ui/js/desktop/apps/voxel-territory/rules.js';
import { track, placeConvoy } from '../ui/js/desktop/apps/voxel-territory/convoy.js';

const index = sites.findIndex(s => s.depot);
const advance = (g, n, input = {}) => {
    for (let i = 0; i < n; i++) step(g, input);
};
function setup(extra = {}) {
    const g = createMatch({ index, role: 2, ...extra });
    for (const a of g.actors) if (!a.human) a.hp = a.down = a.respawn = 0;
    return [g, g.actors[g.player]];
}
function escort(g, p, stop) {
    for (let n = 0; n < 6500 && !stop(); n++) {
        const o = g.objective;
        Object.assign(p, { x: o.x, z: o.z + 2.45, y: o.y });
        advance(g, 6);
    }
    assert.ok(stop(), 'escort stalled at ' + g.objective.x);
}

function passGeometry() {
    const [g] = setup(), w = g.world;
    assert.deepEqual(missions(index), [0, 6, 2]);
    assert.deepEqual(missions(1), [3, 4, 5, 1]);
    for (const first of [0, 3]) for (const [slot, id] of missions(first).entries()) {
        assert.equal(chapterStart(id), first);
        assert.equal(nextMission(id), missions(first)[slot + 1]);
    }
    assert.equal(index, 6);
    for (const z of [-4, 13]) {
        assert.equal(trace(w, west - 2, 2.85, z, 1, 0, 0, 24), 24);
        assert.ok(trace(w, crosscut, treadHeight(crosscut) + 1, z, 0, 1, 0, 12) < 5);
    }
    assert.equal(trace(w, crosscut, 2.85, -4, 0, 0, 1, 17), 17);
    assert.ok(!clear(w, -12, 6));
    assert.ok(!clear(w, ...w.site.gate));
    for (const z of [-30, -10, 4, 17, 33]) assert.ok(!clear(w, -9, z));
    const costs = field(w, g.objective);
    assert.ok(!costs[nearest(w, w.site.route[2][0], 4)], 'bypass into closed depot');
    for (const a of g.actors) for (const p of spawns(g, a.team))
        assert.ok(field(routesFor(g, a), g.objective)[nearest(w, p.x, p.z)], 'spawn isolated before breach');
    for (const mode of ['survival', 'panzerfaust']) {
        const [arena] = setup({ mode });
        assert.ok(clear(arena.world, ...w.site.gate));
        assert.ok(!arena.world.convoy && !arena.objective.tank);
    }
}

function depotEntrance() {
    for (const [team, role, disguise, allowed, side] of [
        [0, 0, 0, false, -1], [0, 4, 0, false, -1], [0, 2, 20, false, -1],
        [0, 4, 20, true, -1], [1, 0, 0, true, 1], [1, 2, 0, true, -1],
    ]) {
        const [g, p] = setup({ team, role }), w = g.world, d = w.pass.door;
        const across = () => trace(w, d.x - 2, 1.5, d.z, 1, 0, 0, 4);
        const reachable = () => field(routesFor(g, p), g.objective)[cell(d.x + 1, d.z)] > 0;
        assert.ok(across() < 2 && !clear(w, d.x, d.z));
        Object.assign(p, { x: d.x + 1.7 * side, y: 0, z: d.z, disguise });
        advance(g, 54);
        assert.equal(reachable(), allowed);
        const opening = snapshot(g);
        assert.equal(opening.shutter, allowed ? d.h : 0);
        assert.equal(clear(w, d.x, d.z), allowed);
        if (!allowed) {
            assert.ok(across() < 2 && !opening.events.some(e => e.code === 'shutter-up'));
            continue;
        }
        assert.equal(across(), 4);
        rebuild(w);
        assert.equal(w.open, false);
        assert.equal(field(w, g.objective)[cell(d.x + 1, d.z)], 0, 'door leaked into public route graph');
        assert.ok(reachable());
        if (team === g.attack) {
            p.disguise = 0;
            assert.ok(!reachable());
        }
        advance(g, 239);
        assert.equal(d.y, d.h);
        step(g);
        assert.ok(d.y < d.h, 'door must start closing after two seconds');
        advance(g, 54);
        assert.equal(d.y, 0);
        assert.ok(across() < 2 && !clear(w, d.x, d.z));
        const actions = opening.events.concat(snapshot(g).events).filter(e => e.code.startsWith('shutter-'));
        assert.deepEqual(actions.map(e => e.code), ['shutter-up', 'shutter-down']);
        const cues = actionAudio(), heard = [];
        for (const e of actions) {
            const s = { time: e.time, actors: [] };
            const hear = path => heard.push(path);
            cues.update(s, { ...p, x: d.x + 20 }, w, [e], false, hear);
            cues.update(s, p, w, [e], false, hear);
        }
        assert.deepEqual(heard, ['mechanical/shutter-up', 'mechanical/shutter-down']);
    }
    for (const sign of [-1, 1]) {
        const [g, p] = setup({ team: 1 }), d = g.world.pass.door;
        Object.assign(p, { x: d.x - sign * 2.35, y: 0, z: d.z, yaw: sign === 1 ? 0 : Math.PI });
        advance(g, 120, { up: true, sprint: true });
        assert.ok(!p.climbing && sign * (p.x - d.x) > 5, 'door route obstructed by a wall or tower');
    }
    const [g, p] = setup({ attack: 1 }), d = g.world.pass.door;
    Object.assign(p, { x: d.x - 1.4, y: 0, z: d.z });
    advance(g, 60);
    assert.equal(d.y, d.h, 'defending team must switch with stopwatch sides');
    p.x = d.x;
    advance(g, 360);
    assert.equal(d.y, d.h, 'closing onto a player');
    p.x += 3;
    advance(g, 55);
    assert.equal(d.y, 0);
    const ctx = { createBuffer(_, length) {
        const out = new Float32Array(length);
        return { getChannelData: () => out };
    } };
    for (const name of ['shutter-up', 'shutter-down']) {
        const samples = mechanicalBuffer(ctx, name).getChannelData(0);
        assert.ok(samples.every(x => Math.abs(x) <= 0.85));
        assert.ok(samples.subarray(4000, 20000).some(x => Math.abs(x) > 0.12));
        assert.ok(samples.subarray(21500).some(x => Math.abs(x) > 0.12));
    }
}

function balconyGuard() {
    for (const teamSize of [8, 16]) {
        const g = createMatch({ index, teamSize }), p = g.actors[g.player], m = g.gun;
        const defenders = g.actors.filter(a => a.team !== g.attack);
        assert.equal(defenders.filter(a => a.x > gateX).length, teamSize / 4);
        const guard = defenders[5];
        for (const a of g.actors) if (a !== p && a !== guard) a.hp = a.down = a.respawn = 0;
        for (let i = 0; i < 15 * 120 && m.user < 0; i++) step(g);
        assert.equal(m.user, guard.id, 'guard did not climb the stairs and mount the gun');
        assert.equal(guard.y, 6);
        const lane = teamSize === 8 ? -4 : 13;
        const atExit = distance => {
            const x = east + distance;
            Object.assign(p, { x, z: lane, y: treadHeight(x), shield: 0 });
            g.events.length = 0;
            advance(g, 150);
            return g.events.filter(e => e.id === guard.id && e.type === 'shot');
        };
        assert.equal(atExit(-2).length, 0);
        assert.equal(atExit(3).length, 0);
        assert.ok(!guard.target && !g.contacts?.[guard.team]?.[p.id]);
        assert.ok(inView(g.world, { ...guard, human: true }, p));
        assert.ok(!inView(g.world, { ...guard, mounted: false, job: 'gunner' }, p));
        assert.ok(inView(g.world, { ...guard, mounted: false, job: 'assist' }, p));
        assert.ok(inView(g.world, guard, { ...p, y: 8 }));
        assert.ok(atExit(5).length, 'did not engage a clear target beyond the tunnel mouth');
        const lastReport = g.contacts[guard.team][p.id];
        assert.equal(atExit(1).length, 0, 'tracked a retreating target back into the tunnel');
        assert.ok(!guard.target);
        assert.equal(g.contacts[guard.team][p.id], lastReport);
        Object.assign(p, { x: 20, z: 0, y: 0, apex: 0, shield: 0, hp: p.max, vy: 0 });
        const hp = p.hp;
        g.events.length = 0;
        advance(g, 600);
        assert.ok(guard.mounted && p.hp < hp && g.events.some(e => e.type === 'shot' && e.id === guard.id),
            'no fire from the balcony onto the approach');
    }
    const g = createMatch({ index, team: 1 }), p = g.actors[g.player], m = g.gun;
    const guard = g.actors[g.teamSize + 5];
    for (const a of g.actors) if (a !== p && a !== guard) a.hp = a.down = a.respawn = 0;
    assert.ok(p.x > gateX && g.baseSpawn);
    advance(g, 1200);
    assert.equal(m.user, guard.id);
    Object.assign(p, { x: m.x + 0.82, y: m.y, z: m.z - 1.42 });
    advance(g, 180);
    assert.equal(m.user, -1, 'bot did not yield to a nearby defender');
    step(g, { use: true });
    assert.equal(m.user, p.id);
    blast(g, { kind: 'launcher', x: m.x, y: m.y + 1.2, z: m.z, owner: 0, team: 0 });
    assert.ok(m.broken && !p.mounted && m.y === 6);
}

function ricochets() {
    const [g, p] = setup(), o = g.objective;
    Object.assign(p, { x: o.x - 5, y: 0, z: o.z, yaw: 0, pitch: -0.1, slot: 3 });
    g.time = 10;
    fire(g, p);
    const hit = g.events.find(e => e.type === 'shot');
    assert.ok(hit.armour && hit.metal && !hit.hit);
    assert.equal(o.integrity, 100);
    const cues = actionAudio(), heard = [];
    const hear = (clip, gain) => {
        const path = clip.path ?? clip;
        if (path.startsWith('mechanical/armour-') || path === 'foley/strike-metal') {
            assert.ok(gain > 0 && gain <= 0.28);
            heard.push(path);
        }
    };
    const send = (ear, event, time) => cues.update({ time, actors: [] }, ear, g.world, [{ ...event, time }], false, hear);
    send({ ...p, x: hit.tx - 19 }, hit, 10);
    assert.equal(heard.length, 0);
    for (let i = 0; i < 10; i++) send(p, hit, 10 + i * 0.1);
    assert.equal(heard.length, 10);
    assert.deepEqual(new Set(heard.slice(0, 5)), new Set(armourTakes));
    assert.deepEqual(new Set(heard.slice(5)), new Set(armourTakes));
    assert.notEqual(heard[4], heard[5]);
    send(p, { ...hit, armour: false }, 12);
    assert.equal(heard.at(-1), 'foley/strike-metal');
    const ctx = { sampleRate: 44100, createBuffer(_, length) {
        const data = new Float32Array(length);
        return { sampleRate: this.sampleRate, getChannelData: () => data };
    } };
    const clip = ctx.createBuffer(1, 20000);
    clip.getChannelData().forEach((_, i, arr) => arr[i] = Math.sin(i * 0.23));
    const lengths = armourTakes.map(name => {
        const samples = armourBuffer(ctx, name, clip, clip).getChannelData(0);
        assert.ok(samples.every(x => Math.abs(x) < 0.79) && samples.some(x => x > 0.5));
        return samples.length;
    });
    assert.equal(new Set(lengths).size, 5);
}

function tankMines() {
    const [g, p] = setup({ team: 1 }), o = g.objective;
    Object.assign(p, { x: 24, y: 0, z: 4, yaw: 0 });
    assert.ok(activate(g, p, 'mine'), 'cannot mine the actual approach');
    const mine = g.devices[0];
    p.x = 29;
    Object.assign(o, { x: mine.x, z: mine.z, yaw: Math.PI / 2 });
    placeConvoy(g.world, o);
    const inspect = () => equipmentTick(g, 1 / 30);
    inspect();
    assert.equal(o.integrity, 100, 'unarmed mine');
    g.time = mine.live;
    const beside = { ...mine, x: mine.x + 1.6 }, above = { ...mine, y: 2 };
    const friendly = { ...mine, owner: 2, team: g.attack };
    g.devices.push(beside, above, friendly);
    for (let n = 1; n <= 5; n++) {
        if (n > 1) g.devices.push({ ...mine, z: mine.z + 1.7 });
        inspect();
        inspect();
        assert.equal(o.integrity, 100 - n * 20);
        assert.deepEqual(g.devices, [beside, above, friendly]);
        assert.equal(!!o.broken, n === 5);
    }
    assert.deepEqual(g.events.filter(e => e.command).map(e => e.code), ['tank-repair', 'tank-stop']);
}

function damageAndRepair() {
    const [g, p] = setup(), o = g.objective;
    const initial = o.x;
    advance(g, 60);
    assert.equal(o.x, initial);
    Object.assign(p, { x: o.x, z: o.z + escortRadius + 0.1 });
    advance(g, 60);
    assert.equal(o.x, initial);
    p.z = o.z + escortRadius - 0.1;
    advance(g, 6);
    assert.ok(o.x > initial);
    const stop = o.x;
    p.x = -54;
    advance(g, 60);
    assert.equal(o.x, stop);
    assert.ok(trace(g.world, stop - 5, 1.15, o.z, 1, 0, 0, 10) < 3);
    const hit = (kind, owner = 8, y = 1.15) =>
        blast(g, { kind, owner, team: owner >> 3, x: o.x, y, z: o.z - 1.48 });
    hit('launcher', 0);
    hit('grenade');
    hit('mortar', 8, 9);
    assert.equal(o.integrity, 100);
    hit('mortar');
    const damaged = o.integrity;
    assert.ok(damaged > 0 && damaged < 100);
    const reports = () => g.events.filter(e => e.command).map(e => [e.team, e.code]);
    assert.deepEqual(reports(), [], 'still mobile');
    hit('launcher');
    assert.ok(o.integrity < damaged);
    hit('launcher');
    assert.equal(o.integrity, 0);
    assert.deepEqual(reports(), [[0, 'tank-repair'], [1, 'tank-stop']]);
    assert.ok(o.broken);
    Object.assign(p, { x: o.x, z: o.z + repairRadius + 0.12, y: 0, shield: 999 });
    advance(g, 60, { use: true });
    assert.equal(o.service, 0);
    p.z = o.z + 2.6;
    p.role = 1;
    advance(g, 60, { use: true });
    assert.equal(o.service, 0);
    p.role = 2;
    advance(g, 190, { use: true });
    assert.equal(snapshot(g).actors[p.id].work?.kind, 'repair');
    const done = o.service;
    assert.ok(done > 0 && done < 1 && o.broken);
    advance(g, 60);
    assert.equal(snapshot(g).actors[p.id].work, null);
    assert.equal(o.service, done);
    assert.equal(o.x, stop);
    advance(g, 760, { slot: 5, shoot: true });
    assert.ok(o.broken);
    advance(g, 30, { shoot: true });
    assert.equal(o.integrity, 100);
    assert.ok(!o.broken && o.x > stop);
    assert.equal(reports().length, 0, 'repair or idle ticks repeated the alarm');
}

function tracks() {
    const [g, p] = setup(), tank = g.world.convoy;
    const casualties = g.actors.slice(1, 6);
    for (const [i, a] of casualties.entries()) {
        const cross = [track.gauge, -track.gauge, 0, 2.2, track.gauge][i];
        Object.assign(a, {
            x: tank.x + tank.c * 2.32 - tank.s * cross, z: tank.z + tank.s * 2.32 + tank.c * cross,
            y: i === 4 ? 3.2 : 0, hitAt: 0,
        });
        incapacitate(g, a, null, false);
        if (i === 1) joinWave(g, a);
    }
    const [revivable, dead, centre, side, above] = casualties;
    const deadline = dead.respawn;
    advance(g, 60);
    assert.ok(!casualties.some(a => a.fall.overrun), 'stationary tank');
    Object.assign(p, { x: tank.x, z: tank.z + 2.45, y: 0 });
    advance(g, 150);
    const events = g.events.filter(e => e.type === 'overrun');
    assert.deepEqual(events.map(e => [e.id, e.alive]), [[revivable.id, true], [dead.id, false]]);
    assert.equal(revivable.down, 0);
    assert.equal(revivable.respawn, revivable.fall.overrun.at + 10);
    assert.equal(dead.respawn, deadline);
    assert.ok([centre, side, above].every(a => a.down && !a.fall.overrun));
    assert.ok(casualties.every(a => a.deaths === 1));
}

function interception() {
    for (const id of [8, 13]) {
        const [g, p] = setup(), a = g.actors[id], o = g.objective;
        p.hp = 0;
        Object.assign(o, { x: -51, z: 0, yaw: 0 });
        placeConvoy(g.world, o);
        Object.assign(a, { x: -32, z: 0, y: 0, yaw: Math.PI, pitch: 0, hp: 100, charge: 1,
            ready: 0, shield: 0, deviceAt: 0, tryAt: 0, next: 0, using: false, target: null });
        g.time = 3;
        g.world.smoke.push({ x: -42, z: 0, y: 1, radius: 3 });
        assert.equal(useEquipment(g, a), false);
        g.world.smoke.length = 0;
        assert.ok(useEquipment(g, a));
        assert.equal(g.shells[0].kind, id === 8 ? 'launcher' : 'mortar');
        for (let i = 0; i < 60 && g.shells.length; i++) {
            g.time += 1 / 30;
            equipmentTick(g, 1 / 30);
        }
        assert.ok(o.integrity < 100, 'direct hit passed through the escort');
    }
}

function fullMission() {
    const [g, p] = setup();
    p.shield = 999;
    escort(g, p, () => g.objective.x >= crosscut);
    const o = g.objective;
    blast(g, { kind: 'mortar', owner: 8, team: 1, x: o.x, y: 8, z: o.z });
    assert.equal(o.integrity, 100, 'mountain shield failed');
    escort(g, p, () => g.stage === 1);
    assert.equal(g.objective.x, g.world.site.route[1][0]);
    assert.ok(!g.world.open && g.objective.y > 2);
    escort(g, p, () => g.objective.fired !== undefined);
    assert.ok(!g.world.open);
    advance(g, 36);
    assert.equal(g.stage, 2);
    assert.ok(clear(g.world, ...g.world.site.gate));
    assert.ok(g.world.convoy.tank);
    assert.equal(snapshot(g).events.filter(e => e.code === 'tank').length, 1);
    Object.assign(p, { x: g.objective.x - 1, z: 4, charge: 1 });
    p.role = 0;
    advance(g, 480, { use: true });
    assert.equal(g.devices.length, 0);
    p.role = 2;
    advance(g, 840, { use: true });
    assert.equal(g.devices.length, 0);
    const reports = () => g.events.filter(e => e.command).map(e => [e.team, e.code]);
    const armed = [[0, 'depot-guard'], [1, 'depot-defuse']];
    assert.deepEqual(reports(), []);
    advance(g, 6, { use: true });
    assert.ok(g.devices[0].depot && g.objective.fuse > g.time);
    assert.deepEqual(reports(), armed);
    assert.equal(g.winner, -1);
    const defender = g.actors[10];
    Object.assign(defender, { x: g.objective.x, z: 4, hp: 100, y: 0, target: null });
    for (let i = 0; i < 209; i++) equipmentTick(g, 1 / 30);
    assert.equal(g.devices.length, 1);
    equipmentTick(g, 1 / 30);
    assert.equal(g.devices.length, 0);
    defender.hp = 0;
    advance(g, 90);
    assert.ok(!g.objective.fuse && !g.objective.detonated);
    p.charge = 1;
    p.yaw = 0;
    advance(g, 841, { slot: 6, shoot: true });
    assert.ok(g.devices[0].depot);
    assert.deepEqual(reports(), [...armed, ...armed], 'new charge after a defusal');
    advance(g, 1452);
    assert.ok(g.objective.blown);
    assert.equal(g.winner, -1);
    advance(g, 360);
    assert.equal(g.winner, g.attack);
    assert.equal(g.objective.explosions, 2);
    for (const [x, z] of vessels) assert.ok(clear(g.world, x, z));
}

function snowman() {
    for (const direct of [true, false]) {
        const [g, p] = setup(), w = g.world;
        const b = w.fragile.find(part => part.decor?.model === 'snowman');
        const { x, z } = b;
        const hit = {};
        const range = trace(w, x, 1.1, z - 2, 0, 0, 1, 3, hit);
        assert.equal(hit.box, b);
        assert.ok(!clear(w, x, z));
        if (direct) {
            for (let i = 0; i < 2; i++)
                impactCover(g, { ...hit, range }, { tx: x, ty: 1.1, tz: z - 2 + range }, 0, 0, 1, 18, p);
        } else blast(g, { kind: 'bomb', owner: 0, x, y: 1, z: z - 1 });
        assert.ok(clear(w, x, z) && snapshot(g).broken.includes(b.id));
        assert.ok(!w.debris.some(f => Math.hypot(f.x - x, f.z - z) < 1));
    }
}

function valley() {
    const [g, p] = setup(), w = g.world;
    const ground = (x, z) => floorAt(w, x, z, 0, true);
    assert.ok(gateX - east >= 40 && ground(east, -4) - ground(gateX, 4) > 2);
    // Both flanks must connect the same two points without crossing the crest
    // or doubling back through the tunnel. A single shared field cannot prove it.
    for (const rear of [false, true]) {
        const reachable = new Set([nearest(w, east + 3, 12)]);
        const goal = nearest(w, gateX - 7, 16);
        for (const cell of reachable) {
            if (reachable.has(goal)) break;
            for (const next of w.links[cell]) {
                if (reachable.has(next) || !w.walk[next] || w.level[next] > 2.5) continue;
                const { x, z } = point(next);
                if (x < east + 2 || x > gateX - 4 || z < -4 || z > 36) continue;
                if (Math.abs(x - spur.x) <= 13 && (rear ? z < spur.z + 13 : z > spur.z - 13)) continue;
                reachable.add(next);
            }
        }
        assert.ok(reachable.has(goal), rear ? 'no route behind the hill' : 'no roadside route');
    }
    for (const axis of ['x', 'z']) for (const sign of [-1, 1]) {
        const dx = axis === 'x' ? sign : 0, dz = axis === 'z' ? sign : 0;
        const x = spur.x - dx * 14, z = spur.z - dz * 14 - Math.abs(dx);
        Object.assign(p, { x, z, y: ground(x, z), vy: 0, apex: ground(x, z) });
        for (let i = 0; i < 420; i++) move(g, p, dx * 4, dz * 4, 1 / 120);
        assert.ok(Math.hypot(p.x - spur.x, p.z - spur.z) < 1.1 && p.y > 4.8, 'walk onto crest');
        for (let i = 0; i < 420; i++) move(g, p, dx * 4, dz * 4, 1 / 120);
        assert.ok(Math.hypot(p.x - x, p.z - z) > 27.8 && p.y < 2.2, 'walk down from crest');
    }
    g.objective.x = east;
    for (const team of [0, 1]) {
        const scout = g.actors.find(a => a.team === team && a.role === 4);
        scout.hp = 100;
        const plan = ridgePost(g, scout, 'guard');
        assert.ok(plan?.ridge && plan.spot.y > 4.8);
        const costs = field(w, plan.spot);
        for (const z of [-4, 32]) assert.ok(costs[nearest(w, spur.x, z)], 'flank isolated');
    }
}

function highRoutes() {
    const [g, p] = setup(), w = g.world, l = w.pass.lift, hp = p.hp;
    function start(x, z) {
        const y = floorAt(w, x, z);
        Object.assign(p, { x, z, y, apex: y, vy: 0, yaw: 0, landingDelay: 0, topOut: null });
    }
    function walk(dx, dz, ticks, forward = 0) {
        for (let i = 0; i < ticks; i++)
            move(g, p, dx, dz, 1 / 120, approach(w, p, forward, false));
        assert.equal(p.hp, hp);
    }
    start(west - 2.5, l.z);
    walk(4, 0, 800, 1);
    assert.ok(!p.rungs && p.y === 8 && p.x > west);
    walk(4, 0, 240, 1);
    assert.ok(p.y > 10 && clear(w, p.x, p.z, p.y));
    walk(8.6, 0, 390, 1);
    assert.ok(p.x > 9 && p.y === 0, 'walk down the valley side');
    start(10, l.z);
    walk(-4, 0, 1080);
    assert.equal(p.y, 8, 'east face blocked the final uphill step');
    walk(-4, 0, 670, -1);
    assert.ok(p.x < west && !p.rungs && p.y === 0, 'back down the ladder');
    start(52, -19);
    walk(-4, 0, 420);
    assert.equal(p.y, 6);
    walk(0, 4, 495);
    assert.ok(p.y === 6 && p.z > -3);
    assert.equal(trace(w, p.x, p.y + 1.55, p.z, -1, -0.22, 0, 18), 18, 'blocked firing lane');
    walk(4, 0, 75);
    assert.ok(p.x > 40.4 && p.y === 6, 'balcony not connected to gallery');
    assert.equal(floorAt(w, p.x, p.z, 0), 0);
    assert.ok(clear(w, p.x, p.z, 0), 'ground route sealed under balcony');
    assert.ok(trace(w, p.x, 1, p.z, 0, 1, 0, 7) < 5, 'projectile passed through deck');
    walk(-4, 0, 75);
    walk(0, -4, 495);
    walk(8.6, 0, 196);
    assert.ok(p.x > 51 && p.y === 0);

    // Follow actual field waypoints at the lower bot update rate, including
    // the transition from the horizontal route to the vertical crossing.
    p.human = false;
    for (const [x, z, tx, tz] of [[-29, l.z, 10, l.z], [10, l.z, -29, l.z],
        [52, -19, 38, -3], [38, -3, 52, -19]]) {
        start(x, z);
        let way;
        const distance = q => Math.hypot(p.x - q.x, p.z - q.z);
        const goal = { x: tx, z: tz };
        for (let i = 0; i < 700 && distance(goal) > 0.21; i++) {
            if (p.crossing) {
                move(g, p, 0, 0, 1 / 30, Math.sign(p.crossing.level - p.y));
                way = null;
                continue;
            }
            if (!way || distance(way) < 0.25) way = nextStep(w, p, goal);
            const crossing = deckStep(w, p, way);
            const scale = 4 / Math.max(distance(way), 0.15);
            if (crossing) move(g, p, 0, 0, 1 / 30, crossing[2]);
            else move(g, p, (way.x - p.x) * scale, (way.z - p.z) * scale, 1 / 30);
        }
        assert.ok(distance(goal) < 0.22 && p.hp === hp && !p.rungs, 'unreachable elevated route');
    }
    const foot = cell(l.x, l.z), top = cell(l.wall, l.z);
    assert.ok(w.links[foot].includes(top));
    damageLadders(g, w.cuts.length, [], { x: l.x + 0.48, z: l.z, y: 4 });
    rebuild(w, true);
    assert.ok(snapshot(g).lostLadders.includes(l.tag));
    assert.ok(!w.access.includes(l) && !w.links[foot].includes(top) && !w.links[top].includes(foot));
    assert.ok(field(w, { x: 10, z: l.z })[top], 'broken ladder trapped a patrol on the mountain');
    start(west + 0.9, l.z);
    for (let i = 0; i < 145 && p.hp; i++) move(g, p, -4, 0, 1 / 120);
    assert.ok(p.hp < hp && p.y === 0, 'leaving the cliff should still cause fall damage');
}

export function checkFrostpass() {
    passGeometry();
    depotEntrance();
    balconyGuard();
    ricochets();
    tankMines();
    highRoutes();
    valley();
    snowman();
    tracks();
    damageAndRepair();
    interception();
    fullMission();
    const [g] = setup({ mode: 'stopwatch' });
    g.tick = g.duration * 120 - 1;
    step(g);
    assert.equal(g.attack, 1);
    assert.ok(g.objective.tank && !g.world.open && g.world.convoy.tank);
    console.log('Frostpass escort, interception, repairs, gate, disarm and demolition passed');
}
