import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BoxGeometry, InstancedMesh, Matrix4, MeshBasicMaterial, Scene, Vector3 } from 'three';
import { createMatch, resetRanks, snapshot, step } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { rankName } from '../ui/js/desktop/apps/voxel-territory/promotions.js';
import { sites } from '../ui/js/desktop/apps/voxel-territory/maps.js';
import { points, serviceGrade, suffer } from '../ui/js/desktop/apps/voxel-territory/rules.js';
import { blast, equipmentTick, previewLanding } from '../ui/js/desktop/apps/voxel-territory/devices.js';
import { applyCut, intactPaving, PAVING } from '../ui/js/desktop/apps/voxel-territory/erosion.js';
import { placeConvoy } from '../ui/js/desktop/apps/voxel-territory/convoy.js';
import { fieldStores } from '../ui/js/desktop/apps/voxel-territory/equipment.js';
import { dropPack, provisions, settleSupplies, reachablePack } from '../ui/js/desktop/apps/voxel-territory/supplies.js';
import { armory } from '../ui/js/desktop/apps/voxel-territory/units.js';
import { drawLists } from '../ui/js/desktop/apps/voxel-territory/gpu-batches.js';
import { uniformInstances } from '../ui/js/desktop/apps/voxel-territory/webgl-units.js';
import { AUTO, graphicsControl, ULTRA } from '../ui/js/desktop/apps/voxel-territory/graphics.js';
import { bindings } from '../ui/js/desktop/apps/voxel-territory/store.js';
import { aidHint, ammoReadout, chargeHint, combatCues, objectiveHint, progressLine, repairMarkers } from '../ui/js/desktop/apps/voxel-territory/signals.js';

const tr = name => name === 'holdKey' ? 'Hold {key}' : name;
function fixture(role, index = 0) {
    const g = createMatch({ role, index });
    const p = g.actors[0];
    for (const other of g.actors.slice(1)) other.hp = other.down = other.respawn = 0;
    Object.assign(p, { x: -56, y: 0, z: 0, yaw: 0, pitch: 0, shield: 0 });
    const advance = (n, input = {}) => { for (let i = 0; i < n; i++) step(g, input); };
    return { g, p, advance };
}

function triggerAndPromotions() {
    for (const slot of [2, 3]) {
        const { g, p, advance } = fixture(2);
        Object.assign(p, { slot, ammo: 0, pistol: 0, reserve: 0, spare: 0, next: 0, reload: 0 });
        const clicks = () => g.events.filter(e => e.type === 'action' && e.code === 'dry-fire').length;
        advance(4, { shoot: true });
        assert.equal(clicks(), 1);
        advance(1);
        advance(1, { shoot: true });
        assert.equal(clicks(), 2, 'second trigger pull throttled');
        advance(100, { shoot: true });
        assert.equal(clicks(), 2, 'holding the trigger repeated a click');
        assert.ok(!g.events.some(e => e.type === 'shot'));
        advance(1);
        p.reserve = p.spare = 8;
        advance(1, { shoot: true });
        assert.ok(p.reload > 0 && clicks() === 2, 'dry click instead of normal reload');
    }
    for (const team of [0, 1]) {
        const g = createMatch({ team, index: 0, xp: [19, 0, 0, 0, 0, 0, 0] });
        const p = g.actors[g.player], titles = new Set([rankName(team, 0)]);
        points(g, g.actors.find(a => !a.human), 20);
        assert.ok(!g.events.some(e => e.type === 'promotion'));
        let grade = 0;
        for (let skill = 0; skill < 7; skill++) {
            let stars = 0;
            for (const target of [20, 50, 90, 140]) {
                points(g, p, target - p.xp[skill], skill);
                const e = g.events.at(-1);
                assert.equal(e.type, 'promotion');
                assert.deepEqual([e.id, e.team, e.code, e.stars, e.grade], [p.id, team, skill, ++stars, ++grade]);
                assert.equal(serviceGrade(g.xp), grade);
                titles.add(rankName(team, grade));
                points(g, p, 1, skill);
                assert.equal(g.events.at(-1), e, 'announced XP below the next threshold');
            }
        }
        assert.equal(titles.size, 29);
        const resume = createMatch({ team, role: 1, index: 1, xp: g.xp });
        assert.ok(!resume.events.some(e => e.type === 'promotion'), 'replayed a saved promotion');
        assert.equal(serviceGrade(resume.xp), 28);
        const medic = resume.actors[resume.player], bot = resume.actors.find(a => !a.human);
        const max = medic.max;
        Object.assign(medic, { slot: 8, braced: 42, grenades: 0, kills: 4, reserve: 3, dealt: true });
        points(resume, bot, 20);
        resetRanks(resume);
        assert.equal(serviceGrade(resume.xp), 0);
        assert.equal(serviceGrade(medic.xp), 0);
        assert.equal(serviceGrade(bot.xp), 1);
        assert.ok(medic.max < max && medic.hp <= medic.max && !medic.dealt);
        assert.deepEqual([medic.slot, medic.braced, medic.limit, medic.syringes], [3, 0, 10, 10]);
        assert.deepEqual([medic.grenades, medic.kills, medic.reserve], [0, 4, 3]);
        resetRanks(g);
        assert.equal(g.events.some(e => e.type === 'promotion'), false);
        assert.equal(p.points, 0);
        points(g, p, 20);
        assert.equal(g.events.at(-1).grade, 1);
    }
    assert.equal(rankName(0, 28), 'General of the Army');
    assert.equal(rankName(1, 28), 'Generalfeldmarschall');
}

function controls() {
    assert.equal(bindings.toggleDuck, 'KeyC');
    assert.equal(bindings.prone, 'KeyZ');
    assert.equal(new Set(Object.values(bindings)).size, Object.keys(bindings).length);
    const { p, advance } = fixture(2);
    advance(1, { toggleDuck: true });
    advance(20, { up: true });
    assert.ok(p.x > -56 && p.height === 1.18);
    advance(1, { toggleDuck: true });
    assert.equal(p.height, 1.75);
    advance(1, { duck: true });
    assert.equal(p.height, 1.18);
    advance(1);
    assert.equal(p.height, 1.75);
    advance(1, { prone: true });
    advance(1, { toggleDuck: true });
    assert.ok(!p.prone && p.crouched && p.height === 1.18);
    advance(1, { jump: true });
    assert.ok(!p.crouched);
    const burst = (stance, zoom) => {
        const { g, p, advance } = fixture(0);
        advance(1, stance);
        advance(100, { shoot: true, zoom });
        const shots = g.events.filter(e => e.type === 'shot');
        assert.ok(shots.length > 5);
        const peak = p.pitch;
        assert.ok(p.yaw !== 0 && peak > 0);
        advance(130, { lookX: 0.13, lookY: -0.07 });
        assert.ok(Math.abs(p.yaw - 0.13) < 0.0001 && Math.abs(p.pitch + 0.07) < 0.0001);
        return peak;
    };
    // The engineer's carbine must still displace the sight in zoom, even
    // when the user has not moved the mouse. Measure the actual view snapshot.
    const carbine = (zoom, stance = {}) => {
        const { g, p, advance } = fixture(2);
        advance(1, stance);
        advance(7, { shoot: true, zoom });
        const first = snapshot(g).actors[0].pitch;
        advance(60, { shoot: true, zoom });
        const third = snapshot(g).actors[0].pitch;
        assert.equal(p.ammo, 17);
        assert.ok(third > first * 1.5 && third < first * 2.6);
        advance(145, { lookX: 0.1, lookY: -0.045 });
        assert.ok(Math.abs(p.yaw - 0.1) < 0.0001 && Math.abs(p.pitch + 0.045) < 0.0001);
        return first;
    };
    const aimed = carbine(true);
    assert.ok(aimed > Math.PI / 180 && aimed < carbine(false));
    const kneeling = carbine(true, { toggleDuck: true });
    assert.ok(kneeling < aimed && carbine(true, { prone: true }) < kneeling);
    for (const [stance, degrees] of [[{}, 3.02], [{ toggleDuck: true }, 2.29], [{ prone: true }, 1.65]]) {
        const { g, p, advance } = fixture(4);
        advance(1, stance);
        advance(1, { shoot: true, zoom: true });
        assert.equal(p.pitch, 0, 'rifle lifted before the shot left');
        advance(8, { zoom: true });
        const view = snapshot(g).actors[0];
        assert.ok(Math.abs(view.pitch * 180 / Math.PI - degrees) < 0.06, 'scoped rifle rise');
        assert.ok(Math.abs(view.yaw) < 0.002, 'excessive horizontal recoil');
        advance(1, { zoom: true, lookX: 0.07, lookY: -0.035 });
        advance(54, { zoom: true });
        assert.ok(Math.abs(p.pitch + 0.035) < 0.0016, 'unsettled at the next shot');
        advance(85);
        assert.ok(Math.abs(p.yaw - 0.07) < 0.0001 && Math.abs(p.pitch + 0.035) < 0.0001);
    }
    const standing = burst({}, false);
    assert.equal(standing, burst({}, false), 'spray is not repeatable');
    assert.ok(burst({ toggleDuck: true }, false) < standing);
    assert.ok(burst({ prone: true }, true) < standing / 3);
}

function explosives() {
    for (const [role, slot, kind] of [[0, 4, 'grenade'], [2, 6, 'bomb'], [4, 5, 'smoke'], [4, 6, 'satchel']]) {
        const { g, p, advance } = fixture(role);
        p.charge = p.grenades = 0;
        const ammo = p.ammo;
        advance(4, { slot, shoot: true });
        const state = snapshot(g);
        assert.equal(state.actors[0].slot, 3, 'empty ' + kind + ' equipped');
        assert.equal(p.ammo, ammo, 'accidental shot from the retained weapon');
        assert.equal(state.events.filter(e => e.type === 'empty' && e.code === kind && e.id === p.id).length, 1);
        assert.equal(g.devices.length + g.shells.length, 0);
        p.reload = 1;
        advance(1, { slot });
        assert.ok(p.reload > 0, 'denied selection interrupted reload');
        p.charge = p.grenades = 1;
        advance(1, { slot });
        assert.equal(p.slot, slot);
    }
    const { g, p, advance } = fixture(4);
    advance(1, { slot: 5, shoot: true });
    advance(1, { slot: 6 });
    const hint = () => chargeHint(snapshot(g), p, 'satchel', tr);
    assert.equal(p.slot, 3);
    assert.equal(g.events.find(e => e.type === 'empty').code, 'satchel');
    advance(910);
    advance(1, { slot: 6 });
    assert.ok(snapshot(g).placement.ready);
    assert.match(hint(), /placeCharge/);
    advance(1, { shoot: true });
    assert.match(hint(), /releaseKey/);
    advance(90);
    assert.equal(snapshot(g).placement, null);
    assert.match(hint(), /detonate/);
    assert.equal(g.devices.length, 1);
    advance(1, { slot: 2 });
    advance(1, { slot: 6 });
    assert.equal(p.slot, 6, 'empty charge blocked remote');
    advance(6, { shoot: true });
    assert.equal(g.devices.length, 0);
    assert.equal(p.slot, 3);
    const f = fixture(2);
    f.advance(1, { slot: 6 });
    assert.match(chargeHint(snapshot(f.g), f.p, 'bomb', tr), /Hold leftClick.*7 s/);
    f.advance(240, { shoot: true });
    assert.equal(snapshot(f.g).actors[0].work.kind, 'bomb');
    f.advance(1);
    assert.ok(!f.p.task);
    f.p.vy = 1;
    assert.equal(chargeHint(snapshot(f.g), f.p, 'bomb', tr), 'noGround');
}

function grenadeContacts() {
    const { g, p } = fixture(0);
    const initial = g.events.length;
    previewLanding(g, p, 'grenade', -1);
    assert.equal(g.events.length, initial, 'AI preview emitted a sound');
    function land(kind, y, vy, until) {
        const before = g.events.length;
        g.shells.push({ x: -56, y, z: 0, owner: 0, team: p.team, vx: 0, vy, vz: 0, kind, until });
        equipmentTick(g, 1 / 30);
        equipmentTick(g, 1 / 30);
        return g.events.slice(before).filter(e => e.groundImpact);
    }
    assert.equal(land('smoke', 2, 1, 0).length, 0, 'airborne fuse played a landing');
    const smoke = land('smoke', 0.1, -6, 3);
    assert.equal(smoke.length, 1);
    assert.equal(smoke[0].code, 'vent');
    // Release on each of the four possible phases of the 30 Hz equipment tick.
    for (const [phase, index] of [0, 1, 5, 4].entries()) {
        const { g, p, advance } = fixture(0, index);
        advance(phase);
        p.pitch = -0.8;
        const expected = previewLanding(g, p, 'grenade', p.pitch);
        advance(1, { slot: 4, shoot: true });
        const release = g.time;
        advance(359);
        const contacts = g.events.filter(e => e.groundImpact);
        assert.equal(contacts.length, 1, 'landing played again on a bounce');
        const [hit] = contacts;
        assert.equal(hit.code, 'grenade-land');
        assert.equal(hit.soft, index === 1 || index === 5);
        assert.ok(hit.time > release && hit.time < release + 0.5);
        assert.equal(g.shells.length, 1);
        assert.ok(!g.events.some(e => e.type === 'blast'));
        advance(4);
        const reports = g.events.filter(e => e.type === 'blast' && e.code === 'grenade');
        assert.equal(reports.length, 1);
        const [report] = reports;
        assert.ok(Math.abs(report.time - release - 3) < 1e-8);
        assert.ok(!report.groundImpact && !g.shells.length);
        assert.equal(report.x, expected.x);
        assert.equal(report.y, expected.y);
        assert.ok(hit.soft ? report.x - hit.x < 0.1 : report.x - hit.x > 0.4);
    }

    // A wall hit cannot trigger a ground sound or detonate the grenade.
    const wall = fixture(0);
    wall.g.world.box(-54, 0, 0.25, 4, 4, 'wall');
    wall.advance(1, { slot: 4, shoot: true });
    wall.advance(20);
    assert.ok(wall.g.shells[0].vx < 0);
    assert.ok(!wall.g.events.some(e => e.groundImpact || e.type === 'blast'));
    wall.advance(340);
    assert.equal(wall.g.events.filter(e => e.groundImpact).length, 1);
    assert.equal(wall.g.events.filter(e => e.type === 'blast').length, 1);

    // Keep an elevated solid hard on snow, then remove it under the resting grenade.
    const roof = fixture(0, 5);
    const slab = roof.g.world.box(-53, 0, 5, 3, 0.2, 'loft', 0.4);
    roof.p.pitch = -0.8;
    roof.advance(1, { slot: 4, shoot: true });
    roof.advance(160);
    assert.equal(roof.g.events.find(e => e.groundImpact)?.soft, false);
    assert.ok(roof.g.shells[0].y > 0.6);
    slab.gone = true;
    roof.advance(200);
    assert.ok(roof.g.events.find(e => e.type === 'blast').y < 0.1);
    assert.equal(roof.g.events.filter(e => e.groundImpact).length, 1);

    const feet = fixture(0);
    feet.p.pitch = -1.42;
    feet.advance(1, { slot: 4, shoot: true });
    feet.advance(359);
    assert.ok(feet.p.hp > 0);
    feet.advance(1);
    assert.ok(!feet.p.hp && !feet.p.down && feet.p.respawn > feet.g.time, 'own grenade at feet left a revive window');

    const air = fixture(0);
    air.advance(1, { slot: 4, shoot: true });
    Object.assign(air.g.shells[0], { y: 30, vy: 19, vx: 0 });
    air.advance(360);
    assert.ok(air.g.events.find(e => e.type === 'blast').y > 1);
    assert.ok(!air.g.events.some(e => e.groundImpact));
}

function objectives() {
    const { g, p, advance } = fixture(2);
    const o = g.objective = { x: -53, z: 0, kind: 'escort', part: 1, path: [[-53, 0], [-43, 0]], broken: true, service: 0 };
    placeConvoy(g.world, o);
    const el = () => ({ style: { setProperty() {} }, setAttribute() {}, append(...nodes) { this.lastChild = nodes.at(-1); } });
    const tags = [];
    const marks = repairMarkers({ append: n => tags.push(n) }, el, tr);
    const view = { world: () => g.world, project: () => [0.43, 0.4] };
    const update = () => marks.update(snapshot(g), view, p);
    assert.ok(update() && !tags[0].hidden);
    assert.ok(tags[1].hidden);
    const hint = () => objectiveHint(snapshot(g), p, Math.hypot(p.x - o.x, p.z - o.z), tr, 'F', 'escort');
    p.x = -56.5;
    advance(6, { use: true });
    assert.match(hint(), /moveCloser/);
    assert.equal(o.service, 0);
    Object.assign(p, { x: -53, z: 2, role: 1 });
    advance(6, { use: true });
    assert.match(hint(), /engineer/);
    assert.equal(o.service, 0);
    p.role = 2;
    assert.match(hint(), /Hold F/);
    advance(180, { use: true });
    assert.ok(o.broken && o.service > 0 && o.service < 1);
    assert.equal(snapshot(g).actors[0].work?.kind, 'repair');
    assert.ok(update() && tags[0].lastChild.textContent === '25%');
    const saved = o.service;
    advance(60);
    assert.equal(o.service, saved);
    assert.equal(snapshot(g).actors[0].work, null);
    advance(546, { use: true });
    assert.ok(!o.broken && o.x > -53 && o.rate > 0);
    assert.ok(!update() && tags[0].hidden, 'vehicle marker remained after repair');
    g.gun = { x: -53, z: 3, y: 0, broken: true, user: -1, heat: 0, unlock: 0 };
    update();
    assert.ok(!tags[1].hidden);
    g.gun.broken = false;
    update();
    assert.ok(tags[1].hidden, 'gun marker remained after repair');
    g.gun = null;
    p.z = 6;
    advance(6);
    assert.match(progressLine(snapshot(g), tr, 'F'), /waitEscort/);
    assert.equal(o.rate, 0);
    p.z = 2;
    advance(12);
    assert.match(progressLine(snapshot(g), tr, 'F'), /▲ .*%\/s.*≈/);
    g.objective = { x: -53, z: 2, kind: 'claim' };
    g.world.convoy = null;
    g.progress = 0.4;
    advance(12);
    assert.ok(g.progress > 0.4 && g.objective.rate > 0);
    p.team = 1;
    advance(12);
    assert.match(progressLine(snapshot(g), tr, 'F'), /▼/);
    const s = snapshot(g), [x, z] = sites[s.index].flag;
    const flag = () => objectiveHint(s, { ...p, x, z }, 20, tr, 'F', '');
    Object.assign(s, { flag: -1, flagTime: 1, flagForce: 1 });
    assert.match(flag(), /25%.*3 s/);
    Object.assign(s, { flag: s.attack, flagTime: 2, flagForce: -1 });
    assert.match(flag(), /25%.*6 s/);
    s.flagForce = 0;
    assert.match(flag(), /contested/);
}

function resupplyFeedback() {
    for (const [role, slot, clip, extra] of [
        [0, 3, 60, false], [1, 3, 36, false], [2, 3, 20, true],
        [3, 3, 36, true], [4, 3, 10, false], [4, 2, 8, false], [0, 2, 8, true],
    ]) {
        const { g, p, advance } = fixture(role);
        const read = () => ammoReadout(snapshot(g).actors[0]);
        Object.assign(p, { slot, ammo: 0, reserve: 0, pistol: 0, spare: 0 });
        assert.equal(read(), '0/' + clip + '  +0');
        const supplier = g.actors[1];
        Object.assign(supplier, { x: p.x - 1, y: p.y, z: p.z, hp: 100, role: 3, charge: 1, skillAt: 0 });
        supplier.xp[3] = extra ? 20 : 0;
        g.packs = [];
        assert.ok(dropPack(g, supplier, p));
        supplier.hp = 0;
        advance(60);
        assert.ok(p.reload > 0);
        assert.equal(p.received.ammo, clip * (extra ? 2 : 1));
        advance(250);
        const reserve = extra ? clip : 0;
        assert.equal(read(), clip + '/' + clip + '  +' + reserve);
        advance(1, { shoot: true });
        assert.equal(read(), (clip - 1) + '/' + clip + '  +' + reserve);
        if (extra) {
            advance(1, { reload: true });
            advance(250);
            assert.equal(read(), clip + '/' + clip + '  +' + (reserve - 1));
        }
    }
    assert.equal(ammoReadout({ mounted: true }), '∞');
}

function craterSupplies() {
    for (const mode of ['campaign', 'panzerfaust']) {
        const g = createMatch({ index: 0, mode });
        const scene = new Scene(), render = fieldStores(scene, 0);
        const pack = g.packs[0], ammo = g.packs.find(p => p.station === pack.station && p.kind === 'ammo');
        const n = g.packs.filter(p => p.rack).length, slots = ammo ? 2 : 1;
        const hit = { x: pack.x, y: 0, z: pack.z, owner: 0, team: 0, kind: 'support' };
        pack.ready = 7;
        blast(g, hit);
        assert.ok(Math.hypot(pack.x - hit.x, pack.z - hit.z) > 3);
        assert.ok(!reachablePack(g.world, hit, pack));
        assert.ok(reachablePack(g.world, { x: pack.x + 0.6, y: 0, z: pack.z, height: 1.75 }, pack));
        assert.equal(pack.ready, 7);
        if (ammo) {
            assert.equal(ammo.x, pack.x);
            assert.ok(Math.abs(ammo.z - pack.z - 0.74) < 1e-6);
            assert.equal(ammo.ready, 0);
        }
        assert.ok(intactPaving(g.world, pack.x, pack.z, 0.275, 0.365));
        render(snapshot(g), 1);
        const racks = scene.getObjectByName('Supply cabinets'), mat = new Matrix4();
        const mark = scene.getObjectByName('stock-health');
        assert.equal(racks.count, n);
        assert.equal(mark.count, 4);
        racks.getMatrixAt(0, mat);
        assert.ok(new Vector3().setFromMatrixPosition(mat).distanceTo(pack) < 1e-5);
        render(snapshot(g), 8);
        assert.equal(mark.count, 5);
        mark.getMatrixAt(0, mat);
        assert.ok(new Vector3().setFromMatrixPosition(mat).distanceTo(pack) < 1e-5);
        // A thin notch under the edge can miss every sample on the centre line.
        const { x, z } = pack, w = g.world;
        const start = w.cuts.length;
        applyCut(w, [x + 0.24, -0.25, z, x + 0.26, 0.2, z + 0.04, -1, PAVING]);
        settleSupplies(g, hit, start);
        assert.ok(Math.hypot(pack.x - x, pack.z - z) > 2);
        // No dry footprint in range. The empty shells and supply icons vanish together.
        const next = w.cuts.length;
        applyCut(w, [pack.x - 7, -0.5, pack.z - 7, pack.x + 7, 0.2, pack.z + 7, -1, PAVING]);
        settleSupplies(g, hit, next);
        assert.ok(!g.packs.includes(pack) && !g.packs.includes(ammo));
        render(snapshot(g), 9);
        assert.equal(racks.count, n - slots);
        assert.equal(mark.count, 4);
    }
}

function packsAndFeedback() {
    const { g, p, advance } = fixture(0);
    const bag = { ...g.packs[0], x: -54.25, z: 0 };
    g.packs = [bag];
    const hint = () => aidHint(snapshot(g), p, g.world, tr, 'F');
    assert.equal(hint(), 'fullHealth');
    p.hp -= 20;
    advance(12);
    assert.match(hint(), /F .*takePack/);
    advance(1, { usePressed: true });
    advance(5);
    assert.equal(p.hp, p.max);
    assert.match(hint(), /readyIn/);
    bag.y = 3;
    assert.equal(hint(), '');
    const room = new Scene(), render = fieldStores(room, 0);
    const stock = provisions(0);
    render(stock, 0);
    const cross = room.getObjectByName('stock-health');
    assert.equal(cross.count, 5);
    stock.packs[0].ready = 7;
    render(stock, 1);
    assert.equal(cross.count, 4);
    render(stock, 8);
    assert.equal(cross.count, 5);

    const element = () => ({ style: { setProperty(k, v) { this[k] = v; } }, classList: { toggle() {} } });
    const labels = { bearing: element(), impact: element(), deployCue: element() };
    const cues = combatCues(labels, tr);
    suffer(g, p, null, 10, false, { x: p.x, z: p.z + 2 });
    const confirm = (hit, code, victim = 8, reduced = false) => {
        const s = snapshot(g);
        cues.update(s, s.actors[0], [{ type: 'shot', id: 0, victim, time: g.time, hit, code }], reduced);
    };
    confirm(false);
    assert.ok(labels.impact.hidden && !labels.bearing.hidden);
    assert.ok(labels.bearing.style.transform.includes('rotate(1.570'));
    confirm(true, 'body');
    assert.equal(labels.impact.textContent, 'bodyHit');
    assert.ok(labels.impact.style['--punch'] > 1);
    advance(15);
    confirm(false);
    assert.equal(labels.impact.style['--punch'], 1);
    confirm(true, 'head');
    assert.equal(labels.impact.textContent, 'headshot');
    assert.ok(labels.impact.style['--punch'] > 1, 'a burst retriggers the marker');
    confirm(true, 'head', 1, true);
    assert.equal(labels.impact.textContent, 'friendly');
    assert.equal(labels.impact.style['--punch'], 1, 'reduced motion');
    cues.reset();
    confirm(true, 'down');
    assert.ok(labels.impact.hidden, 'no fresh body hit for an already wounded victim');
    advance(180);
    confirm(false);
    assert.ok(labels.impact.hidden && labels.bearing.hidden);
    Object.assign(p, { hp: 0, respawn: g.time });
    advance(12);
    const s = snapshot(g);
    assert.equal(s.events.filter(e => e.code === 'deploy').length, 1);
    cues.update(s, s.actors[0], s.events);
    assert.equal(labels.deployCue.hidden, false);
    assert.ok(!s.directional && !p.crouched && !p.recoil);
}

function batching() {
    const scene = new Scene(), overlay = new Scene();
    const kit = armory(JSON.parse(readFileSync('ui/3d/voxel-territory/kit.json')));
    const camera = new Matrix4().makeScale(0.01, 0.01, 0.01);
    const gather = drawLists({ get: g => g });
    const draw = () => gather(scene, overlay, { openings: [] }, null, camera, camera, new Vector3(), 1);
    const actors = Array.from({ length: 32 }, (_, i) => {
        const m = kit.soldier(i % 2, i % 5, i % 3);
        m.root.position.x = i;
        scene.add(m.root);
        return m;
    });
    const n = draw().solid.reduce((sum, item) => sum + item.instances, 0);
    assert.ok(n > 32 * 10 && draw().solid.length < n / 3);
    actors[7].root.visible = false;
    const batch = draw();
    assert.equal(batch.solid.reduce((sum, item) => sum + item.instances, 0), n * 31 / 32);
    assert.equal(batch.shade.length, batch.solid.length);
    const chips = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 2);
    chips.frustumCulled = false;
    chips.setMatrixAt(0, new Matrix4().makeTranslation(3, 2, 1));
    chips.setMatrixAt(1, new Matrix4().makeScale(1, 2, 3));
    scene.add(chips);
    for (const x of [0, 7, 0]) {
        chips.position.x = x;
        const frame = draw();
        const job = frame.solid.find(r => r.record === chips.geometry);
        assert.equal(job.instances, 2);
        for (let j = 0; j < 2; j++) {
            const m = new Matrix4();
            chips.getMatrixAt(j, m);
            const k = (job.start + j) * 28;
            assert.deepEqual(Array.from(frame.data.subarray(k, k + 16)), m.premultiply(chips.matrixWorld).elements);
        }
    }
    scene.remove(chips);
    assert.ok(!draw().solid.some(r => r.record === chips.geometry), 'retired objects survived in a reused list');
    chips.geometry.dispose();
    chips.material.dispose();
    chips.dispose();
    const gl = uniformInstances(scene);
    gl.prepare();
    let instances = 0;
    scene.traverseVisible(node => { if (node.isInstancedMesh) instances += node.count; });
    assert.equal(instances, n * 31 / 32);
    gl.restore();
    gl.dispose();
    assert.equal(actors[7].root.visible, false);
    assert.equal(actors[6].body.children[0].visible, true);
    kit.dispose();
    const quality = graphicsControl(true);
    assert.ok(quality.frame(AUTO, 0, 3840, 2160, 2, false).scale < 1);
    assert.equal(quality.frame(ULTRA, 1, 3840, 2160, 2, false).scale, 1.6);
}

export function checkFeedback() {
    triggerAndPromotions();
    controls();
    explosives();
    grenadeContacts();
    objectives();
    resupplyFeedback();
    packsAndFeedback();
    craterSupplies();
    batching();
    console.log('Crouch, recoil, charges, repair, pickups, respawn, HUD and draw batching passed');
}
