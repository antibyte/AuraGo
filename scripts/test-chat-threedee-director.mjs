// Checks of the ThreeDee chat director (ui/js/chat/threedee/director.js).
//   node scripts/test-chat-threedee-director.mjs
import assert from 'node:assert/strict';
import { createDirector, GESTURE_TABLE, TIMING } from '../ui/js/chat/threedee/director.js';

function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), a | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// director plus a clock that records what a scene would see
function rig({ fps = 60, seed = 1 } = {}) {
    const director = createDirector({ random: mulberry32(seed) });
    const dt = 1 / fps;
    const log = { gestures: [], rounds: [], rings: [], holds: [], first: null };
    let time = 0, holdSince = null, command = null;
    const step = (safe = true) => {
        time += dt;
        command = director.update(dt, { safe });
        log.first ??= command;
        assert.equal(command, log.first, 'the command object is reused');
        if (command.gestures) log.gestures.push({ t: time, blue: command.gestures.blue, red: command.gestures.red, truce: command.truce });
        if (command.newRound) log.rounds.push(time);
        if (command.waveRing) log.rings.push(time);
        if (command.hold && holdSince === null) holdSince = time;
        if (!command.hold && holdSince !== null) { log.holds.push({ from: holdSince, length: time - holdSince }); holdSince = null; }
        return command;
    };
    const run = (seconds, safe = true, each) => {
        for (let i = Math.round(seconds * fps); i > 0; i--) { step(safe); each?.(command, time); }
        return command;
    };
    return { director, log, step, run, get time() { return time; }, get command() { return command; } };
}

const momentOf = (g) => Object.keys(GESTURE_TABLE).filter((m) => GESTURE_TABLE[m].some((e) => e.blue === g.blue && e.red === g.red));
const is = (g, moment) => assert.ok(momentOf(g).includes(moment), `${g.blue}/${g.red} is not a ${moment} pair`);

// the table itself
for (const [moment, entries] of Object.entries(GESTURE_TABLE)) {
    const names = new Set(['salute', 'wave', 'cheer', 'nod', 'crossArms', 'crackFists', 'laugh', 'facepalm', 'shrug', 'lookAround', 'rest', 'dance', 'taunt']);
    assert.ok(entries.length >= 3, moment);
    assert.equal(new Set(entries.map((e) => e.blue)).size, entries.length, moment + ' blue');
    assert.equal(new Set(entries.map((e) => e.red)).size, entries.length, moment + ' red');
    for (const e of entries) {
        assert.ok(names.has(e.blue) && names.has(e.red), moment + ' uses a gesture of the contract');
        assert.ok(e.seconds >= TIMING.minGesture && e.seconds <= TIMING.holdCap);
    }
}

// a gesture waits for a safe moment, is delivered once and then releases the fight
{
    const r = rig();
    r.run(1);
    assert.equal(r.command.hold, false);
    r.director.activity('sent');
    r.run(1.5, false);
    assert.equal(r.command.hold, true, 'no new attacks while waiting');
    assert.equal(r.log.gestures.length, 0, 'never during an attack');
    r.run(10);
    assert.equal(r.log.gestures.length, 1, 'exactly once');
    is(r.log.gestures[0], 'sent');
    assert.equal(r.command.hold, false);
}

// a safe moment just before the deadline: the gesture still plays its full length
{
    const r = rig();
    r.director.activity('received');
    r.run(TIMING.safeWait - 0.1, false);
    r.step(true);
    assert.equal(r.log.gestures.length, 1);
    const started = r.time;
    const { blue, red } = r.log.gestures[0];
    const { seconds } = GESTURE_TABLE.received.find((e) => e.blue === blue && e.red === red);
    r.run(5);
    const [hold] = r.log.holds;
    assert.ok(Math.abs(hold.from + hold.length - started - seconds) < 0.05, 'played ' + (hold.from + hold.length - started));
    assert.ok(hold.length <= TIMING.safeWait + TIMING.holdCap, 'calm ' + hold.length);
}

// a late safe moment drops the reaction and frees the fight
{
    const r = rig();
    r.director.activity('error');
    r.run(TIMING.safeWait + 0.2, false);
    assert.equal(r.command.hold, false);
    r.run(5);
    assert.equal(r.log.gestures.length, 0);
}

// a burst is one gesture and one ring, also when everything lands in one frame
{
    const r = rig();
    r.run(1);
    for (let i = 0; i < 5; i++) {
        for (const type of ['sent', 'busy', 'start', 'received', 'done', 'idle']) r.director.activity(type);
        r.run(0.4);
    }
    r.run(12);
    assert.deepEqual(r.log.gestures.map((g) => momentOf(g).includes('sent')), [true, false], 'one salute, then one answer');
    is(r.log.gestures[1], 'received');
    assert.ok(r.log.gestures[1].t - r.log.gestures[0].t >= TIMING.minGesture);
    assert.equal(r.log.holds.length, 1, 'no stutter between the two');

    const s = rig();
    s.director.activity('received');
    s.director.activity('received');
    s.step();
    assert.equal(s.log.rings.length, 1);
    s.run(8);
    assert.equal(s.log.gestures.length, 1);
}

// priority: the more important moment wins, but never cuts a gesture early
{
    const r = rig();
    r.director.activity('received');
    r.director.activity('error');
    r.director.activity('sent');
    r.run(8);
    assert.equal(r.log.gestures.length, 1);
    is(r.log.gestures[0], 'error');

    const s = rig();
    s.director.activity('sent');
    s.run(0.2);
    s.director.activity('error');
    s.run(8);
    assert.equal(s.log.gestures.length, 2);
    is(s.log.gestures[1], 'error');
    const gap = s.log.gestures[1].t - s.log.gestures[0].t;
    assert.ok(gap >= TIMING.minGesture - 0.02 && gap < TIMING.minGesture + 0.05, 'cut after ' + gap);

    const q = rig();
    q.director.activity('error');
    q.run(1.5);
    q.director.activity('sent');
    q.run(0.2);
    assert.equal(q.log.gestures.length, 1, 'a lesser moment does not cut');
    q.run(8);
    is(q.log.gestures[1], 'sent');
    assert.ok(q.log.gestures[1].t - q.log.gestures[0].t > 2.5);
}

// a nonstop storm of events still leaves time to fight
{
    const r = rig();
    let fighting = 0;
    for (let i = 0; i < 600; i++) {
        r.director.activity(['error', 'sent', 'received'][i % 3]);
        r.run(0.1, true, (c) => { if (!c.hold) fighting++; });
    }
    assert.ok(fighting / 60 > 8, 'seconds of fight in 60 s of storm: ' + fighting / 60);
}

// typing: hold, short tail, cap with glances, new spell only after a real rest
{
    const r = rig();
    const type = (seconds, gap, each) => {
        for (let t = 0; t < seconds; t += gap) { r.director.typing(); r.run(gap, true, each); }
    };
    type(3, 0.25);
    assert.equal(r.command.hold, true);
    assert.equal(r.command.lookAtChat, true);
    r.run(1);
    assert.equal(r.command.hold, true, 'still within the pause');
    r.run(0.5);
    assert.equal(r.command.hold, false);
    assert.equal(r.command.lookAtChat, false);

    r.run(6);
    let held = 0, glances = 0, away = 0;
    type(40, 0.25, (c) => {
        if (c.hold) held++;
        else if (c.lookAtChat) glances++;
        else away++;
        assert.equal(c.tempo, 1);
    });
    assert.ok(Math.abs(held / 60 - TIMING.typingCap) < 0.1, 'typing hold ' + held / 60);
    assert.ok(glances > 0 && away > glances, 'the duel goes on, with glances');

    r.run(2);
    r.director.typing();
    r.step();
    assert.equal(r.command.hold, false, 'a short pause does not buy a new cap');
    r.run(TIMING.typingRearm + 1);
    r.director.typing();
    r.step();
    assert.equal(r.command.hold, true);
}

// typing waits for the safe moment too, and sending ends it
{
    const r = rig();
    r.director.typing();
    r.step(false);
    assert.equal(r.director.snapshot().state, 'holdRequested');
    r.step(true);
    assert.equal(r.director.snapshot().state, 'attend');
    r.director.activity('sent');
    r.run(5);
    assert.equal(r.command.hold, false);
    assert.equal(r.command.lookAtChat, false);
}

// busy: faster, thinking between attacks, quiet end, ceiling for a lost end
{
    const r = rig();
    r.director.activity('busy');
    r.run(1);
    assert.equal(r.command.tempo, 1.35);
    assert.equal(r.command.thinking, true);
    assert.equal(r.command.hold, false);
    r.run(0.5, false);
    assert.equal(r.command.thinking, false, 'not while attacking');
    r.director.activity('idle');
    r.run(1);
    assert.equal(r.command.tempo, 1);
    assert.equal(r.command.thinking, false);
    assert.equal(r.log.gestures.length, 0, 'a cancelled answer ends without a reaction');

    const s = rig({ fps: 4 });
    s.director.activity('busy');
    s.run(TIMING.busyCeiling - 5);
    assert.equal(s.command.tempo, 1.35, 'a long agent run stays busy');
    assert.equal(s.log.gestures.length, 0, 'no truce while busy');
    s.run(10);
    assert.equal(s.command.tempo, 1);
    assert.equal(s.command.truce, false);
}

// error flickers the grid and fades; scene sound events are not chat activity
{
    const r = rig();
    r.director.activity('error');
    r.step();
    const first = r.command.gridFlicker;
    assert.ok(first > 0.9);
    r.run(0.5);
    assert.ok(r.command.gridFlicker > 0 && r.command.gridFlicker < first);
    r.run(1);
    assert.equal(r.command.gridFlicker, 0);
    r.run(50);
    r.director.activity('scene:laser');
    r.run(15);
    assert.equal(r.command.truce, true, 'the scene cannot keep itself awake');
}

// truce after 60 s, calm gestures at irregular distances, a new round exactly once
{
    for (let seed = 1; seed <= 5; seed++) {
        const r = rig({ fps: 20, seed });
        r.run(TIMING.truceAfter - 0.1);
        assert.equal(r.command.truce, false);
        r.run(0.2);
        assert.equal(r.command.truce, true);
        assert.equal(r.command.hold, true);
        let length = 0.2;
        while (r.command.truce) { r.step(); length += 0.05; assert.ok(length < 92); }
        assert.ok(length >= TIMING.truceMin - 0.2 && length <= TIMING.truceMax + 0.2, 'rest ' + length);
        assert.equal(r.command.newRound, true);
        assert.equal(r.command.hold, false);
        r.run(30);
        assert.equal(r.log.rounds.length, 1);
        const gaps = r.log.gestures.slice(1).map((g, i) => g.t - r.log.gestures[i].t);
        assert.ok(gaps.length >= 3 && Math.min(...gaps) >= TIMING.truceGapMin - 0.1 && Math.max(...gaps) <= TIMING.truceGapMax + 0.1);
        assert.ok(Math.max(...gaps) - Math.min(...gaps) > 0.5, 'irregular');
        r.log.gestures.forEach((g) => is(g, 'truce'));
    }
    for (const wake of [(d) => d.typing(), (d) => d.activity('sent'), (d) => d.activity('busy')]) {
        const r = rig({ fps: 20 });
        r.run(70);
        assert.equal(r.command.truce, true);
        wake(r.director);
        r.run(1);
        assert.equal(r.command.truce, false);
        assert.equal(r.log.rounds.length, 1);
    }
}

// an event right after a truce gesture began lets it be seen first; no truce gesture outlasts the rest
{
    const r = rig({ fps: 20 });
    r.run(TIMING.truceAfter);
    while (!r.log.gestures.length) r.step();
    r.director.activity('error');
    r.run(2);
    const gap = r.log.gestures[1].t - r.log.gestures[0].t;
    assert.ok(gap >= TIMING.minGesture - 0.01 && gap < TIMING.minGesture + 0.1, 'cut after ' + gap);

    for (let seed = 1; seed <= 40; seed++) {
        const s = rig({ fps: 10, seed });
        let until = 0;
        s.run(TIMING.truceAfter + TIMING.truceMax + 1, true, (c, t) => {
            if (c.gestures) until = t + c.gestures.seconds;
            if (c.newRound) assert.ok(until <= t + 0.11, 'seed ' + seed + ' gesture runs past the rest');
        });
        assert.equal(s.log.rounds.length, 1);
    }
}

// 500 gestures across all moments: neither robot ever does the same thing twice in a row
{
    const r = rig({ fps: 10, seed: 11 });
    const pick = mulberry32(99);
    const seen = new Set();
    while (r.log.gestures.length < 500) {
        const roll = pick();
        if (roll < 0.1) r.run(150);
        else {
            r.director.activity(['sent', 'received', 'error'][Math.floor(pick() * 3)]);
            r.run(TIMING.cooldown * pick() + 2);
        }
    }
    const moments = new Set();
    r.log.gestures.forEach((g, i) => {
        momentOf(g).forEach((m) => moments.add(m));
        seen.add(g.blue + '/' + g.red);
        if (!i) return;
        assert.notEqual(g.blue, r.log.gestures[i - 1].blue, 'white repeats at ' + i);
        assert.notEqual(g.red, r.log.gestures[i - 1].red, 'red repeats at ' + i);
    });
    assert.equal(moments.size, 4);
    const total = new Set(Object.values(GESTURE_TABLE).flat().map((e) => e.blue + '/' + e.red));
    assert.equal(seen.size, total.size, 'every pair gets its turn');
}

// 20 and 144 fps tell the same story
{
    // event times on a 0.25 s raster, which both frame rates hit exactly
    const script = [[2, 'sent'], [2.25, 'busy'], [4, 'received'], [20, 'error'], [21.5, 'sent'], [23, 'idle'], [200, 'sent'], [215, 'received']];
    const play = (fps) => {
        const r = rig({ fps, seed: 5 });
        let next = 0;
        for (let quarter = 0; quarter < 400 * 4; quarter++) {
            while (next < script.length && script[next][0] === quarter / 4) r.director.activity(script[next++][1]);
            for (let i = 0; i < fps / 4; i++) r.step();
        }
        assert.equal(next, script.length);
        return r.log;
    };
    const slow = play(20), fast = play(144);
    const names = (log) => log.gestures.map((g) => g.blue + '/' + g.red);
    assert.ok(slow.gestures.length > 15);
    assert.deepEqual(names(slow), names(fast));
    slow.gestures.forEach((g, i) => assert.ok(Math.abs(g.t - fast.gestures[i].t) < 0.15, 'gesture ' + i + ' drifts'));
    assert.equal(slow.rounds.length, fast.rounds.length);
}

// a whole rest keeps its schedule: no lateness piles up at a low frame rate
for (let seed = 1; seed <= 4; seed++) {
    const slow = rig({ fps: 20, seed }), fast = rig({ fps: 144, seed });
    slow.run(130);
    fast.run(130);
    assert.equal(slow.log.gestures.length, fast.log.gestures.length, 'seed ' + seed);
    slow.log.gestures.forEach((g, i) => assert.ok(Math.abs(g.t - fast.log.gestures[i].t) < 0.06, 'seed ' + seed + ' gesture ' + i));
}

console.log('chat threedee director: all checks passed');
