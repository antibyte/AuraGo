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
import { blast } from '../ui/js/desktop/apps/voxel-territory/devices.js';
import { fallingBlocks, landingPatches } from '../ui/js/desktop/apps/voxel-territory/falling-blocks.js';
import { mountedWeapon } from '../ui/js/desktop/apps/voxel-territory/heavy-mg-view.js';
import { clear, trace } from '../ui/js/desktop/apps/voxel-territory/world.js';
import { profile } from '../ui/js/desktop/apps/voxel-territory/loadout.js';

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
        c.add({ ...call, id: -1, team: 1, code: 'tank-stop', command: true, clip: 'de-tank-stop-4', time: 2 });
        c.add({ type: 'shout', code: 'grenade', time: 2, duration: 1.15 });
        c.draw(s, 1);
        assert.equal(dialog.textContent, 'grenade!');
        assert.equal(log.rows.length, 1);
        assert.equal(log.rows[0].rows[1].trim(), 'call_tank_stop');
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
    steer(g, a, 1 / 30);
    assert.ok(a.mounted);
    assert.equal(m.user, a.id);
    assert.ok(enemy.hp <= 66 && enemy.hp > 0, 'heavy damage at close range');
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

export function checkStationsAndSpeech() {
    subtitles();
    heavyGun();
    gunCrew();
    fallingMass();
    crowdedFalls();
    console.log('Timed film, radio, dialogue, emplacement and collapse patch checks passed');
}
