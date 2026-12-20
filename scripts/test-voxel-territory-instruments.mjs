import assert from 'node:assert/strict';
import { faceFrame } from '../ui/js/desktop/apps/voxel-territory/instruments.js';
import { compassAngle, raidMask } from '../ui/js/desktop/apps/voxel-territory/compass.js';
import { createMatch, step } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { incapacitate } from '../ui/js/desktop/apps/voxel-territory/rules.js';
import { reportContact, mapContacts } from '../ui/js/desktop/apps/voxel-territory/perception.js';
import { passages } from '../ui/js/desktop/apps/voxel-territory/passages.js';
import { radioChatter } from '../ui/js/desktop/apps/voxel-territory/radio-chatter.js';
import { tunnelVoices } from '../ui/js/desktop/apps/voxel-territory/tunnel-voices.js';

function instruments() {
    const player = { hp: 100, base: 100, id: 0, hit: -5, helmet: true };
    const seen = new Set();
    for (const hp of [100, 72, 39, 12]) for (const helmet of [true, false]) {
        const a = { ...player, hp, helmet };
        const frame = faceFrame(a, 1);
        assert.equal(faceFrame(a, 2.85), frame + 4);
        assert.equal(faceFrame(a, 2.85, true), frame);
        assert.equal(faceFrame({ ...a, hit: 0.95 }, 1), frame + 4);
        seen.add(frame);
        seen.add(frame + 4);
    }
    assert.equal(seen.size, 16);
    assert.equal(faceFrame(player, 1), 0);
    assert.equal(faceFrame({ ...player, hp: 0, helmet: false }, 1, true), 15);
    for (const yaw of [0, -Math.PI / 2, Math.PI, 1.3])
        assert.ok(Math.abs(Math.sin(compassAngle(yaw) + yaw) + 1) < 1e-6);
    const g = createMatch({ index: 0, team: 0, mode: 'stopwatch' });
    const ally = g.actors.find(a => !a.human && a.team === 0);
    const enemy = g.actors.find(a => a.team === 1), x = enemy.x;
    reportContact(g, ally, enemy);
    reportContact(g, enemy, ally);
    enemy.x += 8;
    g.time += 29.99;
    assert.equal(mapContacts(g)[0][0].x, x);
    assert.deepEqual(mapContacts(g)[1], []);
    g.time += 0.01;
    assert.deepEqual(mapContacts(g)[0], []);
    reportContact(g, ally, enemy);
    enemy.life++;
    assert.deepEqual(mapContacts(g)[0], []);
    Object.assign(ally, { rungs: {}, climbing: true, crossing: {}, landingDelay: 3 });
    incapacitate(g, ally, null, false);
    assert.ok(!ally.rungs && !ally.climbing && !ally.crossing && !ally.landingDelay);
    reportContact(g, ally, enemy);
    g.tick = g.duration * 120 - 1;
    step(g);
    assert.equal(g.leg, 1);
    assert.deepEqual(g.contacts, [[], []], 'old reports survived a stopwatch team switch');
}

function fieldRadio(team) {
    const radio = radioChatter(() => 0);
    const bot = { id: 1, hp: 95, team, y: 0, hit: -5, disguise: 0 };
    const ear = { ...bot, id: 0, human: true };
    const s = { actors: [ear, bot, { ...bot, id: 2 }], winner: -1, remaining: 100, time: 54.99 };
    radio.reset();
    assert.equal(radio.update(s, ear), undefined);
    s.time = 55;
    assert.equal(radio.update(s, ear, true), undefined);
    s.time = 64;
    assert.equal(radio.update(s, { ...ear, y: -4 }), undefined);
    s.time = 73;
    const clips = new Set();
    let last = 0;
    for (let i = 0; i < 20; i++) {
        const a = radio.update(s, ear);
        assert.ok(a && a.id !== last && !s.actors[a.id].human);
        assert.ok(a.clip.startsWith(team ? 'de-aside-' : 'en-aside-'));
        last = a.id;
        clips.add(a.clip);
        s.time += 84;
        assert.equal(radio.update(s, ear), undefined);
        s.time++;
    }
    assert.equal(clips.size, 20);
    s.remaining = 12;
    assert.equal(radio.update(s, ear), undefined);
}

function tunnelSpeech(team, index) {
    const speech = tunnelVoices(() => 0), t = passages(index);
    const ear = { ...t.via, yaw: 0 };
    const bot = { ...ear, hp: 96, team, id: 1, life: 0 };
    const s = { actors: [bot], time: 1 };
    const lines = new Set();
    if (index === 4) {
        bot.z = -17;
        assert.equal(speech.update(s, bot, t), undefined);
        bot.z = 17;
        ear.z = 17;
    }
    for (let i = 0; i < 6; i++) {
        bot.y = 0;
        assert.equal(speech.update(s, ear, t), undefined);
        bot.y = t.via.y;
        assert.equal(speech.update(s, ear, t, true), undefined);
        const line = speech.update(s, ear, t);
        assert.ok(line.gain > 0 && Math.abs(line.pan) <= 1);
        assert.ok(line.path.startsWith(team ? 'tunnel/de-' : 'tunnel/en-'));
        lines.add(line.path.split('-').at(-1));
        s.time += 3;
        assert.equal(speech.update(s, ear, t), undefined);
    }
    assert.equal(lines.size, 6);
    assert.equal(lines.has('bones'), index === 0);
    assert.equal(lines.has('lost'), index === 4);
    speech.reset();
    assert.equal(speech.update(s, { ...ear, y: 0 }, t), undefined);
    assert.equal(speech.update(s, ear, t), undefined);
    bot.human = true;
    speech.reset();
    assert.equal(speech.update(s, ear, t), undefined);
}

function exchange() {
    const speech = tunnelVoices(() => 0), t = passages(0);
    const ear = { ...t.via, yaw: 0 };
    const actors = [0, 1].map(id => ({ ...ear, z: ear.z + (id ? 1 : -1), id, life: 0, hp: 80, team: id, fighting: true }));
    const s = { actors, time: 0 };
    assert.equal(speech.update(s, { ...ear, y: 0 }, t), undefined);
    const heard = new Set();
    for (let i = 0; i < 12; i++) {
        assert.equal(speech.update(s, ear, t, true), undefined);
        const line = speech.update(s, ear, t);
        assert.equal(line.id, i % 2);
        assert.equal(Math.sign(line.pan), i % 2 ? 1 : -1);
        assert.ok(line.path.includes('-fight-'));
        heard.add(line.path);
        s.time += 2;
        assert.equal(speech.update(s, ear, t), undefined);
        s.time += 2;
    }
    assert.equal(heard.size, 12);
    actors[0].hp = 0;
    actors[1].fighting = false;
    assert.equal(speech.update(s, ear, t), undefined);
    speech.reset();
    Object.assign(actors[1], { x: -18, y: 1, z: 13, fighting: true });
    assert.ok(speech.update(s, actors[1], null, false, true).combat);
}

function airWarnings() {
    const p = { x: 7, z: 2 };
    const flights = [{ x: 7, z: -28, team: 0, warningRadius: 25 }, { x: 9, z: 4, team: 1, warningRadius: 25 }];
    const s = { team: 0, flights };
    assert.equal(raidMask(s, p), 1, 'near edge of an off-centre mark');
    assert.equal(raidMask({ ...s, team: 1 }, p), 2);
    assert.equal(raidMask({ ...s, camera: p }, p), 0);
    assert.equal(raidMask(s, { x: 7, z: 24 }), 0);
    flights[1].team = 0;
    assert.equal(raidMask(s, p), 3);
    flights[0].warningRadius = 0;
    assert.equal(raidMask(s, p), 2);
    flights[1].warningRadius = 0;
    assert.equal(raidMask(s, p), 0);
}

export function checkInstruments() {
    airWarnings();
    exchange();
    instruments();
    for (const team of [0, 1]) {
        fieldRadio(team);
        for (const index of [0, 4]) tunnelSpeech(team, index);
    }
}
