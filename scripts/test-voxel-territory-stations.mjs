import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Scene, Box3, BoxGeometry, InstancedMesh, MeshLambertMaterial } from 'three';
import { Batch } from '../ui/js/desktop/apps/voxel-territory/scenery.js';
import { excavation } from '../ui/js/desktop/apps/voxel-territory/excavation.js';
import { FRAME } from '../ui/js/desktop/apps/voxel-territory/erosion.js';
import { fallingMasonry } from '../ui/js/desktop/apps/voxel-territory/collapse-view.js';
import { captions, speechKey } from '../ui/js/desktop/apps/voxel-territory/captions.js';
import { programme, filmCaption, filmShot } from '../ui/js/desktop/apps/voxel-territory/briefing.js';
import { sites } from '../ui/js/desktop/apps/voxel-territory/maps.js';
import { mapTitle } from '../ui/js/desktop/apps/voxel-territory/panels.js';
import { steer } from '../ui/js/desktop/apps/voxel-territory/squad.js';
import { createMatch, snapshot, step } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { activate, blast } from '../ui/js/desktop/apps/voxel-territory/devices.js';
import { fallingBlocks, landingPatches } from '../ui/js/desktop/apps/voxel-territory/falling-blocks.js';
import { mountedWeapon } from '../ui/js/desktop/apps/voxel-territory/heavy-mg-view.js';
import { muzzleEffects } from '../ui/js/desktop/apps/voxel-territory/muzzle.js';
import { clear, trace } from '../ui/js/desktop/apps/voxel-territory/world.js';
import { fell, logPieces } from '../ui/js/desktop/apps/voxel-territory/timber.js';
import { stepCue } from '../ui/js/desktop/apps/voxel-territory/footsteps.js';
import { gear, profile, resupply } from '../ui/js/desktop/apps/voxel-territory/loadout.js';

function subtitles() {
    const read = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url), 'utf8'));
    const takes = read('assets/voxel-territory/soundtrack.json');
    const trainingGround = createMatch({ index: 1 }).world;
    for (const locale of 'cs da de el en es fr hi it ja nl no pl pt sv zh'.split(' ')) {
        const dict = read('ui/lang/desktop/' + locale + '.json');
        const text = id => dict['voxel_territory.' + id];
        const titles = sites.map((site, index) => {
            const title = mapTitle(index, text);
            assert.ok(title?.trim(), locale + ' title for ' + site.name);
            if (locale === 'de') assert.equal(title, site.name);
            return title;
        });
        assert.equal(new Set(titles).size, sites.length, locale + ' map titles');
        for (const key of ['campaignSandstorm', 'campaignWinterLine']) assert.ok(text(key)?.trim(), locale + ' ' + key);
        for (const [path, take] of Object.entries(takes)) {
            const [group, id] = path.split('/');
            if (!['radio', 'tunnel'].includes(group)) continue;
            const key = id.includes('-aside-') ? 'call_aside_' + id.split('-aside-')[1] :
                speechKey(group === 'radio' ? id : path);
            assert.ok(text(key)?.trim(), locale + ' ' + path);
            if (id.startsWith(locale + '-'))
                assert.equal(text(key), (take.text || take.prompt).replace(/\[[^\]]+\] */g, '').trim(), path);
        }
        for (let id = 0; id < 10; id++) {
            const mode = id === 9 ? 'training' : id === 8 ? 'panzerfaust' : id === 7 ? 'survival' : 'objective';
            const reel = programme(id % 7, mode, locale + '-XX');
            if (id === 9) {
                assert.equal(reel.bit, 0);
                assert.ok(text('filmLine9_7') && reel.training);
                assert.equal(reel.voice, 'briefing/' + (locale === 'de' ? 'de' : 'en') + '-9');
                const end = reel.lead + takes[reel.voice].duration_seconds / reel.rate;
                assert.ok(Math.abs(end - reel.speechEnd) < 0.01 && end < reel.duration - 1);
                assert.ok(Math.abs(takes['music/training'].duration_seconds - reel.duration) < 0.1);
                if (!reel.subtitles) {
                    const cuts = [...reel.edits, ...reel.pick].sort((a, b) => a - b);
                    assert.equal(cuts.length, 13);
                    for (let i = 1; i < cuts.length; i++) {
                        const start = cuts[i - 1], span = cuts[i] - start;
                        assert.ok(span > 1.3);
                        const still = filmShot({ index: 6 }, reel, start, true);
                        assert.deepEqual(filmShot({}, reel, start + span - 0.01, true).camera, still.camera);
                        for (let j = 0; j < 24; j++) {
                            const frame = filmShot({ index: 6 }, reel, start + j * span / 24, false);
                            assert.equal(frame.index, trainingGround.index);
                            const { x, y, z, tx, ty, tz } = frame.camera;
                            const d = Math.hypot(tx - x, ty - y, tz - z);
                            const hit = trace(trainingGround, x, y, z, (tx - x) / d, (ty - y) / d, (tz - z) / d, d);
                            assert.ok(clear(trainingGround, x, z, y - 0.14, 0.13, 0.28) && hit > 0.7 * d,
                                'obstructed training shot ' + i + '/' + j);
                        }
                    }
                }
            }
            const cues = new Set();
            assert.equal(filmCaption(reel, 0), '');
            for (let t = 0; t < (reel.duration ?? 20); t += 0.1) {
                const key = filmCaption(reel, t);
                if (key) {
                    assert.ok(text(key), locale + ' ' + key);
                    cues.add(key);
                }
            }
            const count = id === 9 ? 7 : [2, 3, 4, 5, 8].includes(id) ? 6 : 5;
            assert.equal(cues.size, ['de', 'en'].includes(locale) ? 0 : count);
            assert.equal(filmCaption(reel, reel.speechEnd), '');
        }
        for (const k of ['heavyMG', 'mgMount', 'mgLeave', 'mgRepair', 'mgBroken', 'mgCool', 'mgHeat']) assert.ok(text(k));
    }
    const original = globalThis.document;
    try {
        globalThis.document = { createTextNode: s => s };
        const el = (tag, cls, textContent) => ({ dataset: {}, textContent, setAttribute() {},
            replaceChildren(...rows) { this.rows = rows; }, append(...rows) { this.rows = rows; } });
        const log = el(), dialog = el();
        const c = captions(log, dialog, el, key => key);
        const s = { time: 1, player: 0, actors: [{ team: 0 }, { team: 1 }] };
        const call = { id: 0, team: 0, code: 'contact', clip: 'en-contact-3', time: 1 };
        c.add(call, 1);
        c.draw(s, 0);
        assert.equal(log.rows?.length || 0, 0);
        s.time = 2;
        c.draw(s, 0);
        assert.equal(log.rows[0].rows[1].trim(), 'speech_en_contact_3');
        for (let i = 0; i < 4; i++) c.add(call);
        c.draw(s, 0);
        assert.equal(log.rows.length, 3);
        c.draw(s, 1);
        assert.equal(log.rows.length, 0);
        c.add({ id: 1, team: 1, code: 'aside_bier', time: 1, duration: 5 });
        c.add({ ...call, team: 1, time: 1.5 });
        c.add({ ...call, team: 1, time: 1.5 }, 2);
        c.add({ ...call, id: -1, team: 1, code: 'tank-stop', command: true, clip: 'de-tank-stop-4', time: 2 });
        c.add({ type: 'shout', code: 'grenade', time: 2, duration: 1.15 });
        c.draw(s, 1);
        assert.equal(dialog.textContent, 'grenade!');
        assert.deepEqual(c.transmissions.map(m => m.code), ['aside_bier', 'contact', 'tank-stop']);
        assert.equal(log.rows[0].rows[1].trim(), 'call_aside_bier');
        assert.equal(log.rows[2].rows[1].trim(), 'call_tank_stop');
        const cancel = c.add({ path: 'tunnel/de-lost', time: 2, duration: 2 });
        c.draw(s, 1);
        assert.equal(dialog.textContent, 'speech_tunnel_de_lost');
        cancel();
        c.draw(s, 1);
        assert.equal(dialog.textContent, '');
        c.add({ path: 'tunnel/en-fight-1', time: 2, duration: 1 });
        s.time = 3;
        c.draw(s, 1);
        assert.equal(dialog.textContent, '');
    } finally {
        if (original) globalThis.document = original;
        else delete globalThis.document;
    }
}

function atPost(index, role = 0) {
    const g = createMatch({ index, role, teamSize: 8 });
    const m = g.gun, a = g.actors[g.player];
    for (const b of g.actors) if (b !== a) Object.assign(b, { hp: 0, down: 0, respawn: 0 });
    Object.assign(a, { x: m.x - Math.cos(m.yaw), z: m.z - Math.sin(m.yaw), y: 0, yaw: m.yaw, pitch: 0 });
    assert.ok(snapshot(g).gun.near);
    assert.ok(!clear(g.world, m.x, m.z));
    assert.ok(trace(g.world, a.x, 1.575, a.z, Math.cos(m.yaw), 0, Math.sin(m.yaw), 8) > 7);
    return { g, a, m };
}

function heavyGun() {
    assert.equal(createMatch({ index: 0, mode: 'panzerfaust' }).gun, null);
    assert.equal(createMatch({ index: 2 }).gun, null);
    for (const [index, kind] of [[0, 'launcher'], [1, 'mortar'], [3, 'support']]) {
        const { g, a, m } = atPost(index, 2);
        const scene = new Scene(), render = mountedWeapon(scene, g.world);
        step(g, { use: true });
        assert.ok(a.mounted);
        assert.equal(profile(a).power, 48);
        const barrel = render(snapshot(g), false, false);
        scene.updateMatrixWorld(true);
        assert.ok(new Box3().setFromObject(barrel).max.y > 1);
        const p = { x: m.x, z: m.z, y: 1.1, owner: 1, team: 1 };
        a.shield = 100;
        blast(g, { ...p, kind: 'grenade' });
        assert.ok(!m.broken);
        blast(g, { ...p, kind });
        assert.ok(m.broken && !a.mounted);
        render(snapshot(g), false, false);
        Object.assign(a, { x: m.x - Math.cos(m.home), z: m.z - Math.sin(m.home), y: m.y, hp: 100, shock: null });
        for (let i = 0; i < 55; i++) step(g, { use: true });
        assert.equal(a.task?.kind, 'repair');
        step(g, {});
        assert.equal(a.task, null);
        a.role = 1;
        step(g, { use: true });
        assert.ok(!a.task && m.broken);
        a.role = 2;
        for (let i = 0; i < 1440; i++) step(g, { use: true });
        assert.ok(m.broken);
        step(g, { use: true });
        assert.ok(!m.broken && !a.mounted);
    }
    const { g, a, m } = atPost(0);
    a.slot = 2;
    const ammo = a.ammo;
    step(g, { usePressed: true });
    assert.ok(a.mounted);
    for (let i = 0; i < 599; i++) step(g, { shoot: true, up: true, reload: true });
    assert.equal(m.unlock, 0);
    step(g, { shoot: true });
    const state = snapshot(g);
    assert.equal(state.gun.cool, 5);
    const fx = muzzleEffects(new Scene()), render = mountedWeapon(new Scene(), g.world);
    const haze = fx.world.getObjectByName('vt-flash-haze');
    const vent = (elapsed, reduced = false, broken = false) => {
        const view = { ...state, time: state.time + elapsed, gun: { ...state.gun, cool: 5 - elapsed, user: -1, broken } };
        fx.begin(view, [], reduced, render(view, false, reduced));
        fx.finish();
        return haze.count;
    };
    assert.equal(vent(0), 1);
    const first = haze.instanceMatrix.array[13];
    assert.ok(haze.instanceMatrix.array[5] < 0, 'vent should emit smoke without a flash');
    assert.equal(vent(0.13), 2);
    assert.ok(haze.instanceMatrix.array[13] > first, 'smoke did not rise');
    assert.equal(vent(0.2, true), 0);
    assert.equal(vent(0.25, false, true), 0);
    assert.equal(vent(5), 0);
    assert.equal(state.events.filter(e => e.code === 'overheat').length, 1);
    assert.equal(state.events.filter(e => e.mounted).length, 60);
    assert.equal(a.ammo, ammo);
    step(g, { use: true });
    assert.equal(a.slot, 2);
    step(g, {});
    step(g, { use: true });
    assert.ok(a.mounted);
    for (let i = 0; i < 596; i++) step(g, { shoot: true });
    assert.ok(!snapshot(g).events.some(e => e.mounted));
    step(g, { shoot: true });
    assert.ok(snapshot(g).events.some(e => e.mounted));
    a.hp = 0;
    step(g);
    assert.equal(m.user, -1);
}

function gunCrew() {
    const { g, a, m } = atPost(0);
    const enemy = g.actors.find(b => b.team !== a.team);
    const other = g.actors.find(b => b !== a && b.team === a.team);
    const at = (r, side) => ({
        x: m.x + r * Math.cos(m.home) - side * Math.sin(m.home),
        z: m.z + r * Math.sin(m.home) + side * Math.cos(m.home),
        y: 0, yaw: m.home, hp: 100, shield: 0, height: 1.75, braced: 0,
    });
    Object.assign(enemy, at(6, 0));
    Object.assign(a, { human: false, target: enemy, next: 0, shield: 0 });
    Object.assign(other, at(-0.88, 1.16), { role: 0, target: enemy });
    g.tick = 1200;
    g.time = 10;
    const track = () => {
        const { x, z, yaw, pitch } = a;
        g.tick += 4;
        g.time = g.tick / 120;
        steer(g, a, 1 / 30);
        assert.ok(Math.hypot(a.x - x, a.z - z) < 0.1);
        assert.ok(Math.abs(Math.sin(a.yaw - yaw)) < 0.05 && Math.abs(a.pitch - pitch) < 0.041);
    };
    for (let i = 0; i < 10; i++) track();
    assert.ok(a.mounted);
    assert.equal(m.user, a.id);
    assert.equal(enemy.hp, 100, 'take hold before firing');
    const view = snapshot(g), pose = view.actors[a.id];
    pose.yaw += 0.035;
    pose.pitch -= 0.025;
    const scene = new Scene();
    mountedWeapon(scene, g.world)(view, false, false);
    const pivot = scene.getObjectByName('Heavy MG').children[0];
    assert.equal(pivot.rotation.y, -pose.yaw - Math.PI / 2);
    assert.equal(pivot.rotation.x, pose.pitch);
    for (let i = 0; i < 30 && enemy.hp === 100; i++) track();
    assert.ok(enemy.hp <= 66 && enemy.hp > 0, 'heavy damage at close range');
    const next = g.actors.find(b => b !== enemy && b.team === enemy.team);
    Object.assign(next, at(6, 3));
    a.target = next;
    for (let i = 0; i < 10; i++) track();
    assert.equal(next.hp, 100, 'do not shoot on target switch');
    for (let i = 0; i < 40 && next.hp === 100; i++) track();
    assert.ok(next.hp < 100);
    steer(g, other, 1 / 30);
    assert.ok(!other.mounted && m.user === a.id, 'one gunner at a time');
    a.target = null;
    g.time += 1.2;
    steer(g, a, 1 / 30);
    assert.equal(m.user, -1, 'depart after losing contact');
}

function crowdedFalls() {
    // All the furniture registers before the wall. The wall must survive
    // both capture and rendering limits, even when two buildings fall.
    const { world } = createMatch({ index: 0 });
    const scene = new Scene(), material = new MeshLambertMaterial();
    const carving = excavation(world, Batch, scene, material);
    const batch = new Batch(null, carving);
    const cuts = [], events = [];
    for (const frame of world.frames.slice(0, 2)) {
        const { x, z, width, height, depth, serial } = frame;
        batch.frame = frame;
        for (let i = 0; i < 4100; i++) batch.box(x, 2, z, 0.06, 0.06, 0.06, 0x796149);
        batch.box(x, 3, z, 1, 1, 1, 0x6a6e6f);
        const first = cuts.length;
        cuts.push([x - width, 0, z - depth, x + width, height, z + depth, serial, FRAME]);
        events.push({ type: 'collapse', whole: true, x, y: 1, z, width, height, depth, n: 0, side: 1,
            duration: 2, time: 0, masonry: { first, end: cuts.length } });
    }
    batch.finish(scene, material);
    carving.sync(cuts, events);
    let mesh;
    const draw = fallingMasonry(n => mesh = new InstancedMesh(new BoxGeometry(), material, n), {});
    draw(events, 0, false);
    assert.equal(mesh.count, mesh.instanceMatrix.count);
    for (const e of events) {
        assert.equal(e.masonry.pieces[0][6], 0x6a6e6f);
        assert.ok([0, 1].some(i => mesh.instanceMatrix.array[16 * i] === 1 &&
            Math.abs(mesh.instanceMatrix.array[16 * i + 12] - e.x) < 0.01));
    }
}

function fallingMass() {
    const e = { x: 0, z: 0, n: 0, side: 1, whole: true, width: 10, depth: 8, height: 7, lean: 1 };
    const pieces = [[-5, 6, -4, 5, 7, 4], [-5, 2, -4, 5, 3, 4]];
    const blocks = fallingBlocks(null, e, pieces);
    assert.ok(blocks.find(b => b.x > 4).delay + 0.25 < blocks.find(b => b.x < -4).delay);
    assert.ok(blocks.find(b => b.y > 6).vx > blocks.find(b => b.y < 3).vx);
    const piles = landingPatches(blocks);
    assert.ok(Math.abs(piles.reduce((mass, p) => mass + p.mass, 0) - 160) < 1e-6);
    assert.ok(piles.every(p => p.at > 0 && p.energy > 0));
    assert.deepEqual(landingPatches(blocks.map(b => ({ ...b, floor: 4 }))), []);
}

function veteranAndCover() {
    const g = createMatch({ index: 3, role: 0, xp: [50] }), a = g.actors[g.player];
    const b = g.actors.find(x => x.team !== a.team);
    Object.assign(a, { slot: 5, x: -48, z: 3, yaw: 0, pitch: -0.078 });
    Object.assign(b, { shield: 0, x: -44, z: 3, y: 0, hp: 100, max: 100, role: 0, braced: 0 });
    assert.equal(gear({ ...a, xp: [49] }), 'launcher');
    assert.equal(gear({ ...a, xp: [90] }), 'flame');
    assert.equal(a.rockets, 0);
    assert.equal(gear({ ...a, launcherOnly: true }), 'launcher');
    assert.equal(gear(snapshot(g).actors[a.id]), 'flame');
    const spray = ticks => {
        for (let i = 0; i < ticks; i++) {
            g.time = ++g.tick / 120;
            activate(g, a);
        }
    };
    spray(120);
    assert.equal(b.hp, 70);
    assert.equal(a.fuel, 210);
    assert.equal(g.events.filter(e => e.id === b.id && e.type === 'burn').length, 1);
    spray(300);
    assert.ok(b.charred && !b.hp && b.respawn);
    const fuel = a.fuel;
    resupply(a, { amount: 36 });
    assert.equal(a.fuel, fuel + 80);

    const w = g.world;
    const foot = { x: -20, z: 0 };
    assert.match(stepCue(a, 3, 0, 0, w, foot).path, /^steps\/mud/);
    const indoor = { exposure: { ceiling: () => 3 } };
    assert.match(stepCue(a, 3, 0, 0, indoor, foot).path, /^steps\/stone/);
    assert.match(stepCue(a, 3, 0, 3.2, w, foot).path, /^steps\/wood/);

    fell(g, w.trees[0], 1, 0);
    logPieces(g, w.falling[0], () => false);
    const crown = w.crowns[0];
    const h = crown.boxes.reduce((p, q) => p[4] > q[4] ? p : q);
    const x = (h[0] + h[3]) / 2, y = (h[1] + h[4]) / 2, z = (h[2] + h[5]) / 2;
    const ray = sight => trace(w, x - 2, y, z, 1, 0, 0, 4, null, sight);
    assert.equal(ray(false), 4, 'leaves are soft cover');
    assert.equal(ray(true), 0, 'a landed crown breaks vision');
    w.cuts.push([...crown.root.b, -1, 2]);
    assert.equal(ray(true), 4, 'removing the crown opens the sightline');
}

function airstrikeFalls() {
    const g = createMatch({ index: 3 }), view = createMatch({ index: 3 }).world;
    const scene = new Scene(), material = new MeshLambertMaterial();
    const carving = excavation(view, Batch, scene, material);
    const batch = new Batch(null, carving);
    const frame = batch.frame = view.frames.find(b => b.kind === 'building');
    const wall = frame.parts.find(b => b.kind === 'wall');
    for (const b of frame.parts) batch.box(b.x, b.y + b.h / 2, b.z, b.w, b.h, b.d, 0xaabbee, 1, b.serial);
    batch.finish(scene, material);
    blast(g, { owner: 0, team: 0, x: wall.x, y: 1, z: wall.z, kind: 'support' });
    carving.sync(g.world.cuts, g.events);
    const hit = g.events.find(e => e.type === 'blast');
    assert.ok(hit.masonry.breach.length > 0);
    const history = {};
    let mesh;
    const draw = fallingMasonry(n => mesh = new InstancedMesh(new BoxGeometry(), material, n), history, view);
    draw(g.events, 0.1, false);
    const first = history.falls[0];
    assert.ok(first.chunks.some(b => b.impact > 0.35 && Number.isFinite(b.floor)));
    const other = Array.from({ length: 8 }, (_, i) => ({
        type: 'collapse', x: i, y: 3, z: 0, time: 0.12, duration: 1, n: 0, side: 1,
        masonry: { pieces: [[i, 3, 0, i + 0.4, 3.5, 0.5, 0x997755]] },
    }));
    draw(other, 0.2, false);
    assert.equal(history.falls.length, 9);
    assert.equal(history.falls[0], first, 'a later failure must not evict falling material');
    assert.ok(mesh.count > 8 && mesh.count <= mesh.instanceMatrix.count);
    draw([], 8, false);
    assert.equal(mesh.count, 0);
    assert.equal(history.falls.length, 0);
}

export function checkStationsAndSpeech() {
    veteranAndCover();
    airstrikeFalls();
    subtitles();
    heavyGun();
    gunCrew();
    fallingMass();
    crowdedFalls();
    console.log('Timed film, radio, dialogue, emplacement and collapse patch checks passed');
}
