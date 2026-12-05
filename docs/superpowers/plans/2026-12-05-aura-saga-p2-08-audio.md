### Task 8: Audio: `audio-synth`, `audio-music`, `audio-ambience`, `audio`

All sound of this phase is made in the browser; no audio file is requested. `audio-synth` holds noise buffers, voices and the short interface sounds. `audio-music` plays quiet generative music from a preset and a mood, seeded so a scene sounds the same each time. `audio-ambience` plays beds (water, wind, room) with timed events and crossfades. `audio` is the only module that creates the audio context: it stays silent until the first user gesture, owns the bus graph and the volumes, and suspends when the window is inactive. Music made with YuE2 for key scenes arrives in phase 4; `kind: 'file'` is reserved for it. Contract: sections 7 and 18.

**Files:**
- Modify: `ui/js/desktop/apps/aura-saga/audio-synth.js` (replaces the stub)
- Modify: `ui/js/desktop/apps/aura-saga/audio-music.js` (replaces the stub)
- Modify: `ui/js/desktop/apps/aura-saga/audio-ambience.js` (replaces the stub)
- Modify: `ui/js/desktop/apps/aura-saga/audio.js` (replaces the stub)
- Test: `scripts/test-aura-saga-audio.mjs`

- [ ] **Step 1: Write the failing suite**

The suite replaces the stub of Task 1. Its checks are the complete test list of this task.

File: `scripts/test-aura-saga-audio.mjs`

```js
// AuraSaga audio suite: audio-synth, audio, audio-music and audio-ambience against the fake AudioContext.
import assert from 'node:assert/strict';
import { check, summary } from './aura-saga-test-kit.mjs';
import { loadApp } from './aura-saga-dom-kit.mjs';

const NEED = ['kit', 'audio-synth', 'audio-music', 'audio-ambience', 'audio'];
const j = (v) => JSON.parse(JSON.stringify(v));
const pack = (extra) => ({
    story: Object.assign({
        id: 'probe', synth: 'calm',
        ambiences: {
            wasser: 'water', wind: 'wind', haus: 'room', soft: { base: 'wind', level: 0.2 },
            mine: { level: 0.3, layers: [{ noise: 'pink', filter: { type: 'lowpass', hz: 300, q: 1 }, gain: 0.4 }] }
        }
    }, extra || {})
});
const calmCue = { kind: 'synth', preset: 'calm', mood: 'calm' };

function setup(opts) {
    const app = loadApp(NEED, opts);
    const audio = app.SG.audio.create({});
    return { app, env: app.env, SG: app.SG, audio };
}

function oscillatorHz(env) {
    return env.audio.last().nodesOf('oscillator').map((o) => Math.round(o.frequency.value * 100) / 100);
}

await check('silent before unlock; unlock builds bus graph', async () => {
    const { env, audio } = setup();
    audio.music.setStory(pack());
    audio.music.play(calmCue);
    audio.ambience.set('wasser', pack());
    assert.equal(audio.sfx('step'), null);
    await env.elapse(2000);
    assert.equal(env.audio.contexts.length, 0, 'no context before unlock');
    assert.equal(audio.state(), 'locked');
    assert.equal(audio.ctx(), null);
    assert.equal(audio.bus('music'), null);

    audio.unlock();
    audio.unlock();
    assert.equal(env.audio.contexts.length, 1);
    const ctx = env.audio.last();
    assert.equal(audio.state(), 'running');
    const comp = ctx.nodesOf('dynamicscompressor')[0];
    assert.deepEqual([comp.threshold.value, comp.ratio.value, comp.knee.value], [-18, 3, 12]);
    const master = audio.bus('master');
    assert.ok(ctx.isConnected(master, comp) && ctx.isConnected(comp, ctx.destination));
    for (const name of ['music', 'ambience', 'sfx', 'voice']) {
        assert.ok(ctx.isConnected(audio.bus(name), master), name);
        assert.ok(ctx.reaches(audio.bus(name), ctx.destination), name);
    }
    // the recorded wishes start now: a bed at once, music after a few pump ticks
    assert.ok(ctx.liveSources().some((s) => s.kind === 'bufferSource' && ctx.reaches(s, audio.bus('ambience'))));
    await env.elapse(4000);
    assert.ok(ctx.nodesOf('oscillator').some((o) => ctx.reaches(o, audio.bus('music'))), 'music sounds after unlock');
    assert.ok(audio.sfx('step'));
});

await check('square-law volumes and mute', async () => {
    const { env, audio } = setup();
    audio.setVolumes({ music: 0.4, ambience: 1, sfx: 0.5, muted: false });
    audio.unlock();
    const fin = (n) => audio.bus(n).gain.final();
    const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' vs ' + b);
    near(fin('music'), 0.5 * 0.16);
    near(fin('ambience'), 0.6);
    near(fin('sfx'), 0.8 * 0.25);
    near(fin('voice'), 1);
    audio.setVolumes({ music: 7 });
    near(fin('music'), 0.5);
    const last = audio.bus('music').gain.last();
    assert.equal(last.type, 'target');
    assert.equal(last.timeConstant, 0.05);
    audio.setVolumes({ muted: true });
    for (const n of ['music', 'ambience', 'sfx', 'voice']) assert.equal(fin(n), 0, n);
    assert.equal(audio.sfx('step'), null, 'muted: no new voices');
    audio.setVolumes({ muted: false });
    near(fin('music'), 0.5);
    near(fin('sfx'), 0.8 * 0.25);
    await env.elapse(10);
});

await check('inactive suspends, active resumes', async () => {
    const { env, audio } = setup();
    audio.unlock();
    audio.music.play(calmCue);
    await env.elapse(1000);
    const ctx = env.audio.last();
    const master = audio.bus('master');
    audio.setActive(false);
    assert.equal(master.gain.final(), 0);
    assert.equal(master.gain.last().type, 'target');
    await env.elapse(100);
    assert.ok(!ctx.calls.includes('suspend'), 'fade first');
    await env.elapse(150);
    assert.ok(ctx.calls.includes('suspend'));
    assert.equal(ctx.state, 'suspended');
    assert.equal(audio.state(), 'suspended');
    const count = ctx.nodes.length;
    await env.elapse(3000);
    assert.equal(ctx.nodes.length, count, 'no scheduling while inactive');
    audio.setActive(true);
    assert.equal(ctx.calls[ctx.calls.length - 1], 'resume');
    assert.equal(audio.state(), 'running');
    assert.equal(master.gain.final(), 1);
    await env.elapse(2000);
    assert.ok(ctx.nodes.length > count, 'scheduling resumes');
    // inactive before the unlock: recorded, then the context starts suspended
    const b = setup();
    b.audio.setActive(false);
    b.audio.unlock();
    assert.equal(b.env.audio.last().state, 'suspended');
    assert.equal(b.audio.bus('master').gain.final(), 0);
    b.audio.dispose();
    assert.equal(b.audio.state(), 'off');
    assert.ok(b.env.audio.last().calls.includes('close'));
});

await check('preset from story.synth, unknown calm', () => {
    const { SG, audio } = setup();
    const M = SG.audioMusic;
    const calm = j(M.PRESETS.calm);
    assert.deepEqual(j(M.resolve('nope')), calm);
    assert.deepEqual(j(M.resolve(undefined)), calm);
    assert.deepEqual(j(M.resolve('calm')), calm);
    const merged = M.resolve({ bpm: 44, root: 200, scale: 'nowhere', voices: { pad: { level: 5 }, bell: { octave: 1 } },
        moods: { tense: { density: 0.1 }, hush: { density: 0.2, voices: ['pad', 'zzz'] } } });
    assert.equal(merged.bpm, 44);
    assert.equal(merged.root, 84, 'clamped');
    assert.equal(merged.scale, calm.scale, 'bad scale keeps the base');
    assert.ok(merged.voices.pad.level <= 0.12, 'level cap');
    assert.equal(merged.voices.pad.attack, calm.voices.pad.attack, 'merged field by field');
    assert.equal(merged.voices.bell.octave, 1);
    assert.equal(merged.moods.tense.density, 0.1);
    assert.deepEqual(j(merged.moods.tense.voices), calm.moods.tense.voices);
    assert.deepEqual(j(merged.moods.hush.voices), ['pad']);
    for (const m of ['calm', 'tense', 'end']) assert.ok(merged.moods[m], m);
    assert.ok(Object.keys(M.SCALES).length === 7);

    audio.music.setStory(pack({ synth: 'nope' }));
    assert.deepEqual(j(audio.music.preset()), calm);
    audio.music.setStory(pack({ synth: { bpm: 70 } }));
    assert.equal(audio.music.preset().bpm, 70);
    // the scene hands the story preset id and the mood on; an unknown cue id gives the calm mood
    assert.deepEqual(j(SG.scene.musicOf(pack({ synth: 'nope' }), { music: 'zzz' })), { kind: 'synth', preset: 'nope', mood: 'calm' });
});

await check('music cue plays a synth mood without a request', async () => {
    const { env, audio } = setup();
    audio.unlock();
    audio.music.setStory(pack());
    audio.music.play({ kind: 'synth', preset: 'calm', mood: 'tense' });
    await env.elapse(12000);
    const ctx = env.audio.last();
    const bus = audio.bus('music');
    const oscs = ctx.nodesOf('oscillator');
    assert.ok(oscs.length >= 4, 'notes were scheduled');
    assert.ok(oscs.filter((o) => !o.ended).every((o) => ctx.reaches(o, bus)), 'running notes reach the music bus');
    assert.equal(env.fetches.length, 0, 'no request');
    // soft: every envelope peaks low and starts from silence with a ramp
    for (const g of ctx.nodesOf('gain')) {
        const ev = g.gain.events;
        if (!ev.some((e) => e.type === 'linear')) continue;
        assert.equal(ev[0].value, 0, 'starts at 0');
        assert.ok(Math.max(...ev.map((e) => e.value)) <= 0.12, 'peak');
    }
    // the cue fades in over 2.5 s
    const layerGain = ctx.nodes.find((n) => n.kind === 'gain' && ctx.isConnected(n, bus));
    assert.equal(layerGain.gain.last().type, 'target');
    assert.equal(layerGain.gain.final(), 1);
    assert.equal(layerGain.gain.last().timeConstant, 0.625);
    // a second mood crosses over: the old layer falls, a new one rises
    audio.music.play({ kind: 'synth', preset: 'calm', mood: 'end' });
    const layers = ctx.nodes.filter((n) => n.kind === 'gain' && ctx.isConnected(n, bus));
    assert.equal(layers.length, 2);
    assert.equal(layers[0].gain.final(), 0);
    assert.equal(layers[1].gain.final(), 1);
    // the same mood again changes nothing
    audio.music.play({ kind: 'synth', preset: 'calm', mood: 'end' });
    assert.equal(ctx.nodes.filter((n) => n.kind === 'gain' && ctx.isConnected(n, bus)).length, 2);
    // none fades to silence over 2 s and the notes end
    audio.music.play({ kind: 'none' });
    assert.equal(layers[1].gain.final(), 0);
    assert.equal(layers[1].gain.last().timeConstant, 0.5);
    await env.elapse(6000);
    assert.equal(ctx.liveSources().filter((s) => ctx.reaches(s, bus)).length, 0, 'silent');
    const before = ctx.nodes.length;
    await env.elapse(3000);
    assert.equal(ctx.nodes.length, before, 'scheduler idle after none');

    // seeded by the story id: the same story plays the same notes, another one does not
    const run = async (id) => {
        const s = setup();
        s.audio.unlock();
        s.audio.music.setStory(pack({ id }));
        s.audio.music.play(calmCue);
        await s.env.elapse(20000);
        return oscillatorHz(s.env);
    };
    const a = await run('probe');
    assert.ok(a.length > 6);
    assert.deepEqual(await run('probe'), a);
    assert.notDeepEqual(await run('other'), a);

    // a pump that runs 600 ms late never schedules a note in the past
    const late = setup();
    const orig = late.SG.kit.clock.after;
    late.SG.kit.clock.after = (ms, fn) => orig(ms === 100 ? 700 : ms, fn);
    late.audio.unlock();
    const lctx = late.env.audio.last();
    const realNote = late.SG.audioSynth.note;
    let made = 0;
    const past = [];
    late.SG.audioSynth.note = function (c, out, t, p) {
        made += 1;
        if (t < c.currentTime + 0.01 - 1e-9) past.push(t);
        return realNote.call(this, c, out, t, p);
    };
    late.audio.music.setStory(pack());
    late.audio.music.play(calmCue);
    await late.env.elapse(20000);
    assert.ok(made > 6 && lctx, 'notes were made: ' + made);
    assert.deepEqual(past, [], 'no note starts before now + 0.01 s');
});

await check('ambience crossfade starts new before old stops', async () => {
    const { SG, env, audio } = setup();
    const A = SG.audioAmbience;
    const p = pack();
    audio.unlock();
    audio.ambience.set('wasser', p);
    assert.equal(audio.ambience.current(), 'wasser');
    await env.elapse(2000);
    const ctx = env.audio.last();
    const bus = audio.bus('ambience');
    const oldSources = ctx.nodes.filter((n) => (n.kind === 'bufferSource' || n.kind === 'oscillator') && ctx.reaches(n, bus));
    const oldGain = ctx.nodes.find((n) => n.kind === 'gain' && ctx.isConnected(n, bus));
    assert.equal(oldGain.gain.events[0].value, 0);
    assert.equal(oldGain.gain.final(), 0.5);
    const t = ctx.currentTime;
    const same = ctx.nodes.length;
    audio.ambience.set('wasser', p);
    assert.equal(ctx.nodes.length, same, 'same id: nothing new');
    const nodesBefore = ctx.nodes.length;
    audio.ambience.set('wind', p);
    const fresh = ctx.nodes.slice(nodesBefore).filter((n) => (n.kind === 'bufferSource' || n.kind === 'oscillator'));
    assert.ok(fresh.length >= 2);
    const newGain = ctx.nodes.slice(nodesBefore).find((n) => n.kind === 'gain' && ctx.isConnected(n, bus));
    const ramp = newGain.gain.events.find((e) => e.type === 'linear');
    assert.equal(newGain.gain.events[0].value, 0);
    assert.ok(Math.abs(ramp.time - (t + 1.5)) < 0.01 && ramp.value === 0.45, 'new bed rises over 1.5 s');
    assert.equal(oldGain.gain.last().type, 'target');
    assert.equal(oldGain.gain.final(), 0);
    for (const s of oldSources) {
        assert.ok(s.stopTime >= t + 1.5, 'old bed stops after the crossfade');
        assert.ok(fresh.every((f) => f.startTime <= s.stopTime), 'new bed started before the old one stops');
    }
    assert.ok(fresh.every((f) => f.stopTime === null), 'new bed runs on');
    await env.elapse(4000);
    assert.ok(oldSources.every((s) => s.ended));
    // a bed replaced early in its fade-in falls from where it is: the gain is held first, not left at the old event
    const early = setup();
    early.audio.unlock();
    early.audio.ambience.set('wasser', p);
    await early.env.elapse(500);
    const ectx = early.env.audio.last();
    const ebus = early.audio.bus('ambience');
    const eGain = ectx.nodes.find((n) => n.kind === 'gain' && ectx.isConnected(n, ebus));
    early.audio.ambience.set('wind', p);
    const types = eGain.gain.events.map((e) => e.type);
    const hold = eGain.gain.events.find((e) => e.type === 'set' && e.time > 0);
    assert.ok(hold && Math.abs(hold.time - ectx.currentTime) < 1e-6, 'the value is held at the switch time');
    assert.ok(types.indexOf('set') >= 0 && types.lastIndexOf('target') > types.lastIndexOf('set'), 'the fall starts after the hold');

    // unknown ids give silence; null fades out
    audio.ambience.set('nirgends', p);
    assert.equal(audio.ambience.current(), null);
    await env.elapse(4000);
    assert.equal(ctx.liveSources().filter((s) => ctx.reaches(s, bus)).length, 0);
    // aliases: built-in id, { base, level }, a whole bed; and clamped values
    assert.equal(A.resolve('soft', p).level, 0.2);
    assert.equal(A.resolve('soft', p).layers.length, A.BEDS.wind.layers.length);
    assert.equal(A.resolve('mine', p).layers[0].filter.hz, 300);
    assert.equal(A.resolve('room', p).events.kind, 'creak');
    assert.equal(A.resolve('nope', p), null);
    assert.equal(A.resolve(null, p), null);
    const c = A.clean({ level: 5, layers: [{ noise: 'x', gain: 9, filter: { type: 'evil', hz: 1e9, q: 1000 }, lfo: { hz: 99, depth: 9 } }], events: { kind: 'drip', gap: [0.01, 0.02] } });
    assert.equal(c.level, 1);
    assert.deepEqual([c.layers[0].gain, c.layers[0].filter.hz, c.layers[0].filter.type, c.layers[0].noise], [1, 12000, 'lowpass', 'pink']);
    assert.ok(c.layers[0].filter.q <= 12 && c.layers[0].lfo.hz <= 4 && c.layers[0].lfo.depth <= 1);
    assert.ok(c.events.gap[0] >= 0.5 && c.events.gap[1] >= c.events.gap[0], 'at most 2 events per second');
    assert.equal(A.clean({ layers: [] }), null);
    assert.equal(A.clean({ layers: [{}], events: { kind: 'boom', gap: [1, 2] } }).events, null);
    // timed events fire: a minute of water adds drip oscillators to the two filter sweeps
    audio.ambience.set('wasser', p);
    const lfoCount = ctx.nodesOf('oscillator').length;
    await env.elapse(60000);
    assert.ok(ctx.nodesOf('oscillator').length > lfoCount + 2, 'drips');
});

await check('every SFX id renders; at most 16 voices', async () => {
    const { SG, env, audio } = setup();
    const S = SG.audioSynth;
    const contract = ['step', 'take', 'drop', 'learn', 'slot_put', 'slot_remove', 'quill', 'pen', 'meter_down', 'meter_up', 'phase', 'page',
        'pick', 'talk_on', 'talk_off', 'window', 'refuse', 'unknown', 'ending', 'menu_open', 'menu_close', 'save', 'cue'];
    assert.deepEqual(Object.keys(S.SFX).sort(), contract.slice().sort());
    audio.unlock();
    const ctx = env.audio.last();
    const bus = audio.bus('sfx');
    for (const id of contract) {
        const before = ctx.nodes.length;
        const h = audio.sfx(id);
        assert.ok(h, id);
        const made = ctx.nodes.slice(before);
        const sources = made.filter((n) => n.kind === 'oscillator' || n.kind === 'bufferSource');
        assert.ok(sources.length >= 1, id);
        for (const s of sources) {
            assert.ok(s.started && Number.isFinite(s.stopTime) && s.stopTime > s.startTime, id + ' ends');
            assert.ok(ctx.reaches(s, bus), id + ' reaches the bus');
        }
        for (const g of made.filter((n) => n.kind === 'gain')) {
            const ev = g.gain.events;
            if (!ev.some((e) => e.type === 'exp')) continue;
            assert.equal(ev[0].value, 0, id + ' starts at 0');
            assert.equal(ev[ev.length - 1].value, 0, id + ' ends at 0');
            assert.ok(Math.max(...ev.map((e) => e.value)) <= 0.6, id + ' soft');
        }
        await env.elapse(5000);
    }
    assert.equal(S.voices(ctx), 0, 'all finished');
    assert.equal(audio.sfx('no_such_sound'), null);
    assert.equal(audio.sfx('toString'), null);
    // two plays of one sound differ a little
    const f = () => audio.sfx('step') && ctx.nodesOf('oscillator').slice(-1)[0].frequency.events[0].value;
    const first = f();
    await env.elapse(500);
    assert.notEqual(f(), first);
    await env.elapse(2000);

    // 20 long sounds: 16 sound, the oldest four were stopped
    const handles = [];
    for (let i = 0; i < 20; i++) handles.push(audio.sfx('ending'));
    assert.equal(S.voices(ctx), 16);
    assert.ok(handles.slice(0, 4).every((h) => h.stopped));
    assert.ok(handles.slice(4).every((h) => !h.stopped));
    const now = ctx.currentTime;
    assert.ok(handles[0].sources.every((s) => s.stopTime <= now + 0.1), 'oldest ends at once');
    assert.ok(handles[19].sources.every((s) => s.stopTime > now + 2));
    await env.elapse(8000);
    assert.equal(S.voices(ctx), 0);
});

summary();
```

- [ ] **Step 2: Run the suite and see it fail**

It fails because the modules of this task are still the empty stubs of Task 1.

Run: `node scripts/test-aura-saga-audio.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL silent before unlock; unlock builds bus graph`

- [ ] **Step 3: Write `audio-synth.js`: noise, voices, interface sounds**

File: `ui/js/desktop/apps/aura-saga/audio-synth.js`

```js
/* AuraSaga audio-synth: noise buffers, voices and sound effect definitions; every sound is soft, dull and ramped. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const MAX_VOICES = 16;
    const FLOOR = 0.0001;       // exponential ramps cannot reach 0
    const MIN_ATTACK = 0.008;   // no start is faster than this: no click
    const NOISE_SECONDS = 2;
    const NOISE_SEED = 7351;

    // ---- one table per sound -----------------------------------------------------------------
    // A sound is { gain, parts }. A part is a tone { wave, hz, to?, at, attack, hold, release, gain, lp? }
    // or a noise { noise: color, at, attack, hold, release, gain, filter: { type, hz, to?, q } }.
    // Times are seconds, gains are linear before the sfx bus, hz are before the pitch jitter. Tune numbers here only.
    const SFX = {
        step:        { gain: 1, parts: [
            { noise: 'brown', at: 0, attack: 0.012, hold: 0.01, release: 0.13, gain: 0.5, filter: { type: 'lowpass', hz: 420, to: 220, q: 0.6 } },
            { wave: 'sine', hz: 96, to: 62, at: 0, attack: 0.01, hold: 0, release: 0.12, gain: 0.26 }] },
        take:        { gain: 1, parts: [
            { wave: 'triangle', hz: 330, to: 440, at: 0, attack: 0.02, hold: 0.02, release: 0.2, gain: 0.2, lp: 1500 },
            { noise: 'pink', at: 0, attack: 0.02, hold: 0, release: 0.12, gain: 0.07, filter: { type: 'bandpass', hz: 1800, q: 0.8 } }] },
        drop:        { gain: 1, parts: [
            { wave: 'triangle', hz: 300, to: 190, at: 0, attack: 0.015, hold: 0, release: 0.2, gain: 0.2, lp: 1000 },
            { noise: 'brown', at: 0.08, attack: 0.01, hold: 0, release: 0.12, gain: 0.3, filter: { type: 'lowpass', hz: 300, q: 0.5 } }] },
        learn:       { gain: 1, parts: [
            { wave: 'sine', hz: 659, at: 0, attack: 0.03, hold: 0.05, release: 0.55, gain: 0.14, lp: 2400 },
            { wave: 'sine', hz: 784, at: 0.11, attack: 0.03, hold: 0.05, release: 0.55, gain: 0.12, lp: 2400 },
            { wave: 'sine', hz: 988, at: 0.22, attack: 0.03, hold: 0.05, release: 0.8, gain: 0.1, lp: 2400 }] },
        slot_put:    { gain: 1, parts: [
            { wave: 'sine', hz: 190, to: 150, at: 0, attack: 0.01, hold: 0, release: 0.16, gain: 0.26 },
            { wave: 'triangle', hz: 420, at: 0.02, attack: 0.01, hold: 0, release: 0.09, gain: 0.1, lp: 900 }] },
        slot_remove: { gain: 1, parts: [
            { wave: 'sine', hz: 150, to: 210, at: 0, attack: 0.012, hold: 0, release: 0.14, gain: 0.22 },
            { wave: 'triangle', hz: 330, at: 0.02, attack: 0.01, hold: 0, release: 0.08, gain: 0.08, lp: 800 }] },
        quill:       { gain: 1, parts: [
            { noise: 'pink', at: 0, attack: 0.03, hold: 0.04, release: 0.1, gain: 0.1, filter: { type: 'bandpass', hz: 2600, to: 1900, q: 1.1 } },
            { noise: 'pink', at: 0.16, attack: 0.03, hold: 0.02, release: 0.1, gain: 0.08, filter: { type: 'bandpass', hz: 2200, to: 2800, q: 1.1 } },
            { noise: 'pink', at: 0.3, attack: 0.03, hold: 0.05, release: 0.14, gain: 0.07, filter: { type: 'bandpass', hz: 2500, to: 1700, q: 1.1 } }] },
        pen:         { gain: 1, parts: [
            { noise: 'pink', at: 0, attack: 0.06, hold: 0.2, release: 0.2, gain: 0.09, filter: { type: 'bandpass', hz: 2200, to: 1500, q: 0.9 } }] },
        meter_down:  { gain: 1, parts: [
            { wave: 'sine', hz: 330, to: 220, at: 0, attack: 0.03, hold: 0.08, release: 0.3, gain: 0.2, lp: 1200 }] },
        meter_up:    { gain: 1, parts: [
            { wave: 'sine', hz: 262, to: 392, at: 0, attack: 0.03, hold: 0.08, release: 0.3, gain: 0.18, lp: 1500 }] },
        phase:       { gain: 1, parts: [
            { wave: 'sine', hz: 196, at: 0, attack: 0.03, hold: 0.1, release: 2.4, gain: 0.26 },
            { wave: 'sine', hz: 541, at: 0, attack: 0.03, hold: 0, release: 1.4, gain: 0.05 },
            { wave: 'sine', hz: 392, at: 0.01, attack: 0.04, hold: 0, release: 1.8, gain: 0.07 }] },
        page:        { gain: 1, parts: [
            { noise: 'pink', at: 0, attack: 0.07, hold: 0.04, release: 0.22, gain: 0.16, filter: { type: 'bandpass', hz: 900, to: 2600, q: 0.7 } },
            { noise: 'brown', at: 0.05, attack: 0.05, hold: 0, release: 0.2, gain: 0.1, filter: { type: 'lowpass', hz: 700, q: 0.5 } }] },
        pick:        { gain: 1, parts: [
            { wave: 'sine', hz: 440, to: 400, at: 0, attack: 0.012, hold: 0, release: 0.11, gain: 0.17, lp: 1200 }] },
        talk_on:     { gain: 1, parts: [
            { wave: 'triangle', hz: 262, at: 0, attack: 0.03, hold: 0.03, release: 0.2, gain: 0.18, lp: 1000 },
            { wave: 'triangle', hz: 330, at: 0.1, attack: 0.03, hold: 0.03, release: 0.3, gain: 0.16, lp: 1000 }] },
        talk_off:    { gain: 1, parts: [
            { wave: 'triangle', hz: 330, at: 0, attack: 0.03, hold: 0.03, release: 0.2, gain: 0.16, lp: 1000 },
            { wave: 'triangle', hz: 247, at: 0.1, attack: 0.03, hold: 0.03, release: 0.3, gain: 0.14, lp: 1000 }] },
        window:      { gain: 1, parts: [
            { wave: 'sine', hz: 523, at: 0, attack: 0.45, hold: 0.1, release: 1.6, gain: 0.09 },
            { wave: 'sine', hz: 527, at: 0.05, attack: 0.5, hold: 0.1, release: 1.6, gain: 0.07 },
            { wave: 'sine', hz: 784, at: 0.15, attack: 0.5, hold: 0, release: 1.4, gain: 0.05 },
            { noise: 'pink', at: 0, attack: 0.5, hold: 0.1, release: 1.2, gain: 0.025, filter: { type: 'bandpass', hz: 3800, q: 1.4 } }] },
        refuse:      { gain: 1, parts: [
            { wave: 'triangle', hz: 150, to: 125, at: 0, attack: 0.012, hold: 0.02, release: 0.14, gain: 0.3, lp: 420 },
            { wave: 'triangle', hz: 140, to: 115, at: 0.15, attack: 0.012, hold: 0.02, release: 0.2, gain: 0.26, lp: 420 }] },
        unknown:     { gain: 1, parts: [
            { wave: 'sine', hz: 230, to: 205, at: 0, attack: 0.02, hold: 0.04, release: 0.2, gain: 0.2, lp: 520 }] },
        ending:      { gain: 1, parts: [
            { wave: 'sine', hz: 196, at: 0, attack: 0.06, hold: 0.3, release: 4.2, gain: 0.2 },
            { wave: 'sine', hz: 294, at: 0.05, attack: 0.08, hold: 0.2, release: 3.8, gain: 0.13 },
            { wave: 'sine', hz: 392, at: 0.1, attack: 0.08, hold: 0.1, release: 3.6, gain: 0.1 },
            { wave: 'sine', hz: 541, at: 0.02, attack: 0.05, hold: 0, release: 2.2, gain: 0.04 }] },
        menu_open:   { gain: 1, parts: [
            { noise: 'pink', at: 0, attack: 0.025, hold: 0, release: 0.12, gain: 0.08, filter: { type: 'bandpass', hz: 1200, to: 1700, q: 0.8 } },
            { wave: 'sine', hz: 330, at: 0.02, attack: 0.02, hold: 0, release: 0.16, gain: 0.09, lp: 1100 }] },
        menu_close:  { gain: 1, parts: [
            { noise: 'pink', at: 0, attack: 0.025, hold: 0, release: 0.12, gain: 0.07, filter: { type: 'bandpass', hz: 1500, to: 1000, q: 0.8 } },
            { wave: 'sine', hz: 262, at: 0.02, attack: 0.02, hold: 0, release: 0.16, gain: 0.08, lp: 1000 }] },
        save:        { gain: 1, parts: [
            { wave: 'sine', hz: 392, at: 0, attack: 0.02, hold: 0.04, release: 0.4, gain: 0.15, lp: 2000 },
            { wave: 'sine', hz: 523, at: 0.12, attack: 0.02, hold: 0.04, release: 0.6, gain: 0.13, lp: 2000 }] },
        cue:         { gain: 1, parts: [
            { wave: 'sine', hz: 587, at: 0, attack: 0.1, hold: 0.05, release: 1, gain: 0.09 },
            { wave: 'sine', hz: 880, at: 0.04, attack: 0.12, hold: 0, release: 0.8, gain: 0.04 }] }
    };

    // ---- small helpers ---------------------------------------------------------------------

    function num(v, lo, hi, def) {
        const n = typeof v === 'number' && Number.isFinite(v) ? v : def;
        return Math.max(lo, Math.min(hi, n));
    }

    function rand() {
        return SG.kit && typeof SG.kit.random === 'function' ? SG.kit.random() : 0.5;
    }

    // Value in [1 - spread, 1 + spread]; used for pitch and level, so a repeated sound is never identical.
    function jitter(spread) {
        return 1 + (rand() * 2 - 1) * spread;
    }

    // Noise buffers are cached per context. The loop seam is a cross-fade, so a looped bed does not click.
    const noiseCache = new WeakMap();

    function noise(ctx, seconds, color, seed) {
        const sec = num(seconds, 0.05, 20, NOISE_SECONDS);
        const kind = color === 'white' || color === 'brown' ? color : 'pink';
        const sd = Number.isFinite(seed) ? seed : NOISE_SEED;
        let map = noiseCache.get(ctx);
        if (!map) { map = Object.create(null); noiseCache.set(ctx, map); }
        const key = kind + '|' + sec + '|' + sd;
        if (map[key]) return map[key];
        const rate = ctx.sampleRate || 44100;
        const len = Math.max(2, Math.floor(sec * rate));
        const xf = Math.min(Math.floor(len / 4), Math.floor(rate * 0.25));
        const stream = SG.rng.fromSeed('noise:' + kind + ':' + sd);
        const raw = new Float32Array(len + xf);
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, brown = 0;
        for (let i = 0; i < raw.length; i++) {
            const w = stream.next() * 2 - 1;
            if (kind === 'white') raw[i] = w;
            else if (kind === 'brown') {
                brown = (brown + 0.02 * w) / 1.02;
                raw[i] = brown * 3.5;
            } else {
                b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759;
                b2 = 0.96900 * b2 + w * 0.1538520; b3 = 0.86650 * b3 + w * 0.3104856;
                b4 = 0.55000 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.0168980;
                raw[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
                b6 = w * 0.115926;
            }
        }
        const buf = ctx.createBuffer(1, len, rate);
        const out = buf.getChannelData(0);
        let peak = 0.0001;
        for (let i = 0; i < len; i++) {
            const k = i < xf ? i / xf : 1;
            out[i] = k < 1 ? raw[i] * k + raw[len + i] * (1 - k) : raw[i];
            if (Math.abs(out[i]) > peak) peak = Math.abs(out[i]);
        }
        const scale = 0.9 / peak;
        for (let i = 0; i < len; i++) out[i] *= scale;
        map[key] = buf;
        return buf;
    }

    // Envelope: ramp up from 0, hold, exponential fall. Never a jump, and the last event leaves the gain at 0.
    function envelope(param, t, peak, attack, hold, release) {
        const a = Math.max(MIN_ATTACK, attack);
        const p = Math.max(FLOOR * 10, peak);
        const end = t + a + hold + Math.max(0.03, release);
        param.setValueAtTime(0, t);
        param.linearRampToValueAtTime(p, t + a);
        if (hold > 0) param.setValueAtTime(p, t + a + hold);
        param.exponentialRampToValueAtTime(FLOOR, end);
        param.setValueAtTime(0, end);
        return end;
    }

    function sweep(param, t, from, to, dur) {
        param.setValueAtTime(from, t);
        if (to && to !== from) param.exponentialRampToValueAtTime(Math.max(1, to), t + dur);
    }

    // A handle over a list of sources: stop(when) ramps the group to silence and stops every source.
    function group(ctx, sources, gainNode, end) {
        const h = { end: end, sources: sources, stopped: false };
        h.stop = function (when) {
            if (h.stopped) return;
            h.stopped = true;
            const t = Math.max(ctx.currentTime, Number(when) || 0);
            gainNode.gain.cancelScheduledValues(t);
            gainNode.gain.setValueAtTime(gainNode.gain.value, t);
            gainNode.gain.linearRampToValueAtTime(0, t + 0.05);
            sources.forEach(function (s) {
                try { s.stop(t + 0.06); } catch (err) { /* already stopped */ }
            });
            h.end = Math.min(h.end, t + 0.06);
        };
        let left = sources.length;
        sources.forEach(function (s) {
            s.onended = function () {
                left -= 1;
                if (left <= 0) try { gainNode.disconnect(); } catch (err) { /* gone */ }
            };
        });
        return h;
    }

    // Builds one part into `dest` starting at absolute time t0. Returns { sources, end }.
    function buildPart(ctx, dest, p, t0, opts) {
        const rate = opts.rate;
        const at = t0 + num(p.at, 0, 30, 0);
        const level = num(p.gain, 0, 1, 0.1) * opts.gain;
        const attack = num(p.attack, 0, 20, 0.02);
        const hold = num(p.hold, 0, 60, 0);
        const release = num(p.release, 0.03, 30, 0.2);
        const dur = Math.max(MIN_ATTACK, attack) + hold + release;
        const env = ctx.createGain();
        const end = envelope(env.gain, at, level, attack, hold, release);
        env.connect(dest);
        const src = p.noise ? ctx.createBufferSource() : ctx.createOscillator();
        if (p.noise) {
            src.buffer = noise(ctx, NOISE_SECONDS, p.noise, NOISE_SEED);
            src.loop = true;
            const f = p.filter || {};
            const bq = ctx.createBiquadFilter();
            bq.type = f.type === 'bandpass' || f.type === 'highpass' ? f.type : 'lowpass';
            bq.Q.value = num(f.q, 0.1, 12, 0.7);
            sweep(bq.frequency, at, num(f.hz, 20, 12000, 800) * rate, f.to ? num(f.to, 20, 12000, 800) * rate : 0, dur);
            src.connect(bq);
            bq.connect(env);
        } else {
            src.type = p.wave === 'triangle' ? 'triangle' : 'sine';
            sweep(src.frequency, at, num(p.hz, 20, 12000, 220) * rate, p.to ? num(p.to, 20, 12000, 220) * rate : 0, Math.max(0.05, dur * 0.6));
            if (p.lp) {
                const lp = ctx.createBiquadFilter();
                lp.type = 'lowpass';
                lp.frequency.value = num(p.lp, 20, 12000, 2000);
                lp.Q.value = 0.5;
                src.connect(lp);
                lp.connect(env);
            } else src.connect(env);
        }
        // Noise starts at a random offset, so two plays differ.
        if (p.noise) src.start(at, rand() * 0.6); else src.start(at);
        src.stop(end + 0.03);
        return { source: src, end: end + 0.03 };
    }

    // voice(ctx, out, spec, opts): builds a whole sound. opts: { gain, rate, at } (all optional).
    function voice(ctx, out, spec, opts) {
        const o = opts || {};
        const o2 = { gain: num(o.gain, 0, 2, 1) * jitter(0.08), rate: num(o.rate, 0.25, 4, 1) * jitter(0.03) };
        const t0 = ctx.currentTime + 0.01 + num(o.at, 0, 30, 0);
        const vg = ctx.createGain();
        vg.gain.value = num(spec && spec.gain, 0, 2, 1);
        vg.connect(out);
        const sources = [];
        let end = t0;
        (spec && Array.isArray(spec.parts) ? spec.parts : []).slice(0, 8).forEach(function (p) {
            const built = buildPart(ctx, vg, p, t0, o2);
            sources.push(built.source);
            end = Math.max(end, built.end);
        });
        return group(ctx, sources, vg, end);
    }

    // One sustained or plucked note for music and ambience events.
    // p: { wave, hz, level, attack, hold, release, lp, detune }
    function note(ctx, out, t, p) {
        const env = ctx.createGain();
        const end = envelope(env.gain, t, num(p.level, 0, 1, 0.05), num(p.attack, 0, 20, 0.5), num(p.hold, 0, 60, 0), num(p.release, 0.05, 30, 1));
        env.connect(out);
        const o = ctx.createOscillator();
        o.type = p.wave === 'triangle' ? 'triangle' : 'sine';
        if (p.to) sweep(o.frequency, t, num(p.hz, 20, 12000, 220), num(p.to, 20, 12000, 220), Math.max(0.05, end - t));
        else o.frequency.value = num(p.hz, 20, 12000, 220);
        if (p.detune) o.detune.value = num(p.detune, -100, 100, 0);
        if (p.lp) {
            const lp = ctx.createBiquadFilter();
            lp.type = 'lowpass';
            lp.frequency.value = num(p.lp, 20, 12000, 1200);
            lp.Q.value = 0.4;
            o.connect(lp);
            lp.connect(env);
        } else o.connect(env);
        o.start(t);
        o.stop(end + 0.03);
        return group(ctx, [o], env, end + 0.03);
    }

    // ---- action sounds: at most 16 at once, the oldest stops first --------------------------------

    const active = new WeakMap();

    function live(ctx) {
        const now = ctx.currentTime;
        const kept = (active.get(ctx) || []).filter(function (h) { return !h.stopped && h.end > now; });
        active.set(ctx, kept);
        return kept;
    }

    function play(ctx, out, id, opts) {
        if (!ctx || !out || typeof id !== 'string' || !Object.prototype.hasOwnProperty.call(SFX, id)) return null;
        const list = live(ctx);
        while (list.length >= MAX_VOICES) list.shift().stop(ctx.currentTime);
        const h = voice(ctx, out, SFX[id], opts);
        list.push(h);
        return h;
    }

    function voices(ctx) {
        return ctx ? live(ctx).length : 0;
    }

    SG.audioSynth = {
        SFX: SFX, MAX_VOICES: MAX_VOICES, noise: noise, voice: voice, note: note, play: play, voices: voices,
        envelope: envelope, jitter: jitter, num: num
    };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 4: Write `audio-music.js`: generative music by preset and mood**

File: `ui/js/desktop/apps/aura-saga/audio-music.js`

```js
/* AuraSaga audio-music: procedural music presets and their moods; sparse, soft and seeded by the story. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const LOOK_AHEAD = 0.25;     // seconds scheduled ahead of the context clock
    const PUMP_MS = 100;
    const CROSSFADE_MS = 2500;
    const SILENCE_MS = 2000;
    const SCALES = {
        dorian: [0, 2, 3, 5, 7, 9, 10], aeolian: [0, 2, 3, 5, 7, 8, 10], lydian: [0, 2, 4, 6, 7, 9, 11],
        phrygian: [0, 1, 3, 5, 7, 8, 10], minorPent: [0, 3, 5, 7, 10], majorPent: [0, 2, 4, 7, 9],
        harmonicMinor: [0, 2, 3, 5, 7, 8, 11]
    };
    const VOICE_NAMES = ['pad', 'pluck', 'bell', 'bass', 'pulse'];
    const MOOD_NAMES = ['calm', 'tense', 'end'];
    const LEVEL_CAP = 0.12;      // no voice is ever louder than this, whatever a story asks for

    // The built-in preset. Numbers live here, the scheduler below has none of its own.
    const CALM = {
        id: 'calm', root: 50, scale: 'dorian', bpm: 50, density: 0.5,
        prog: [[0, 2, 4], [3, 5, 7], [0, 2, 4], [6, 8, 10], [0, 2, 4], [3, 5, 7], [6, 8, 10], [4, 6, 8]],
        voices: {
            pad:   { wave: 'sine', level: 0.045, attack: 2.4, release: 3.2, octave: 0, lp: 900 },
            pluck: { wave: 'triangle', level: 0.05, attack: 0.02, release: 2.6, octave: 1, lp: 1400 },
            bell:  { wave: 'sine', level: 0.035, attack: 0.015, release: 4.6, octave: 2 },
            bass:  { wave: 'sine', level: 0.07, attack: 1.4, release: 2.8, octave: -1 },
            pulse: { wave: 'sine', level: 0.03, attack: 0.25, release: 1, octave: -1 }
        },
        moods: {
            calm:  { density: 0.5, bpmScale: 1, voices: ['pad', 'pluck', 'bell'] },
            tense: { density: 0.4, bpmScale: 1.2, voices: ['pad', 'bass', 'pulse', 'bell'], scale: 'phrygian' },
            end:   { density: 0.25, bpmScale: 0.8, voices: ['pad', 'bell', 'bass'] }
        }
    };
    const PRESETS = { calm: CALM };

    // Event odds per beat, scaled by the mood density. Tuning only changes this table.
    const ODDS = { pluck: 0.45, pluckRun: 0.25, bell: 0.14, bass: 0.8, pulse: 0.8, restBar: 0.25, padSkip: 0.15, swing: 0.45 };

    function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
    function obj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
    function num(v, lo, hi, def) { return SG.audioSynth.num(v, lo, hi, def); }

    function cleanVoice(v, base) {
        const s = obj(v);
        const b = obj(base);
        const out = {
            wave: s.wave === 'triangle' || s.wave === 'sine' ? s.wave : (b.wave || 'sine'),
            level: num(s.level, 0, LEVEL_CAP, b.level === undefined ? 0.04 : b.level),
            attack: num(s.attack, 0.01, 8, b.attack === undefined ? 0.5 : b.attack),
            release: num(s.release, 0.1, 8, b.release === undefined ? 1.5 : b.release),
            octave: Math.round(num(s.octave, -2, 3, b.octave === undefined ? 0 : b.octave))
        };
        const lp = s.lp !== undefined ? s.lp : b.lp;
        if (lp !== undefined) out.lp = num(lp, 100, 4000, 1200);
        return out;
    }

    function cleanProg(p, base) {
        if (!Array.isArray(p)) return base;
        const out = p.slice(0, 16).map(function (chord) {
            return Array.isArray(chord) ? chord.slice(0, 6).filter(Number.isFinite).map(function (d) { return Math.round(num(d, -7, 21, 0)); }) : [];
        }).filter(function (c) { return c.length > 0; });
        return out.length ? out : base;
    }

    function cleanMood(m, base) {
        const s = obj(m);
        const b = obj(base);
        const names = Array.isArray(s.voices) ? s.voices.filter(function (n) { return VOICE_NAMES.indexOf(n) >= 0; }).slice(0, 5) : null;
        const out = {
            density: num(s.density, 0, 1, b.density === undefined ? 0.4 : b.density),
            bpmScale: num(s.bpmScale, 0.5, 1.5, b.bpmScale === undefined ? 1 : b.bpmScale),
            voices: names && names.length ? names : (b.voices || ['pad'])
        };
        const scale = s.scale !== undefined ? s.scale : b.scale;
        if (typeof scale === 'string' && own(SCALES, scale)) out.scale = scale;
        if (s.prog !== undefined || b.prog) out.prog = cleanProg(s.prog, b.prog);
        return out;
    }

    // Merges `src` field by field over `base` and clamps everything. Returns a complete preset.
    function build(base, src, id) {
        const s = obj(src);
        const out = {
            id: id, root: Math.round(num(s.root, 24, 84, base.root)), scale: typeof s.scale === 'string' && own(SCALES, s.scale) ? s.scale : base.scale,
            bpm: num(s.bpm, 30, 120, base.bpm), density: num(s.density, 0, 1, base.density),
            prog: cleanProg(s.prog, base.prog), voices: {}, moods: {}
        };
        VOICE_NAMES.forEach(function (n) {
            const sv = obj(s.voices)[n];
            if (own(base.voices, n) || sv) out.voices[n] = cleanVoice(sv, base.voices[n]);
        });
        const sm = obj(s.moods);
        const names = MOOD_NAMES.concat(Object.keys(sm).filter(function (k) { return MOOD_NAMES.indexOf(k) < 0 && SG.util.isId(k); }).slice(0, 8));
        names.forEach(function (n) {
            const bm = own(base.moods, n) ? base.moods[n] : base.moods.calm;
            out.moods[n] = cleanMood(own(sm, n) ? sm[n] : null, bm);
        });
        Object.keys(out.moods).forEach(function (n) {
            out.moods[n].voices = out.moods[n].voices.filter(function (v) { return own(out.voices, v); });
            if (!out.moods[n].voices.length) out.moods[n].voices = ['pad'];
        });
        return out;
    }

    // story.synth: a built-in id, or an object merged over a built-in (`preset`, default calm). Unknown ids give calm.
    function resolve(synth) {
        if (typeof synth === 'string') return own(PRESETS, synth) ? PRESETS[synth] : CALM;
        if (!synth || typeof synth !== 'object' || Array.isArray(synth)) return CALM;
        const id = typeof synth.preset === 'string' && own(PRESETS, synth.preset) ? synth.preset : 'calm';
        return build(PRESETS[id], synth, id);
    }

    function moodOf(cfg, mood) {
        return own(cfg.moods, mood) ? cfg.moods[mood] : cfg.moods.calm;
    }

    // ---- pitch ---------------------------------------------------------------------------------

    function midiOf(cfg, scale, degree, octave) {
        const iv = SCALES[scale] || SCALES.dorian;
        const d = Math.round(degree);
        return cfg.root + iv[((d % iv.length) + iv.length) % iv.length] + 12 * (Math.floor(d / iv.length) + octave);
    }

    function hzOf(midi) {
        return 440 * Math.pow(2, (midi - 69) / 12);
    }

    // ---- the scheduler ---------------------------------------------------------------------------

    function create(audio) {
        let story = { id: '', cfg: null };
        let wanted = null;        // the last musicDesc asked for, kept for the unlock
        let layer = null;
        let canRun = true;
        let pumpOff = null;
        let disposed = false;
        let layerCount = 0;
        const timers = [];

        function ctx() { return audio.ctx(); }
        function ready() { return !disposed && !!ctx() && !!audio.bus('music'); }

        function later(ms, fn) {
            const cancel = SG.kit.clock.after(ms, function () {
                const i = timers.indexOf(cancel);
                if (i >= 0) timers.splice(i, 1);
                fn();
            });
            timers.push(cancel);
        }

        function fade(l, to, ms) {
            const c = ctx();
            if (!c || !l) return;
            l.gain.gain.setTargetAtTime(to, c.currentTime, Math.max(0.05, ms / 4000));
        }

        function kill(l) {
            l.handles.forEach(function (h) { h.stop(0); });
            l.handles = [];
            try { l.gain.disconnect(); } catch (err) { /* gone */ }
        }

        function retire(l, ms) {
            fade(l, 0, ms);
            l.dead = true;
            later(ms + 600, function () { kill(l); });
        }

        function configOf(desc) {
            const cfg = story.cfg || (own(PRESETS, desc.preset) ? PRESETS[desc.preset] : CALM);
            return cfg;
        }

        function keyOf(desc) { return (story.cfg ? story.id : String(desc.preset)) + '|' + desc.mood; }

        function startLayer(desc, ms) {
            const c = ctx();
            const cfg = configOf(desc);
            const mood = moodOf(cfg, desc.mood);
            const g = c.createGain();
            g.gain.value = 0;
            g.connect(audio.bus('music'));
            layerCount += 1;
            const l = {
                key: keyOf(desc), gain: g, cfg: cfg, mood: mood, handles: [], dead: false, beat: 0,
                scale: mood.scale || cfg.scale, prog: mood.prog || cfg.prog,
                beatDur: 60 / (cfg.bpm * mood.bpmScale), nextT: c.currentTime + 0.3, rest: false,
                rnd: SG.rng.fromSeed(story.id || 'story', 'music', desc.mood)
            };
            fade(l, 1, ms);
            return l;
        }

        function put(l, name, t, hz, extra) {
            const v = l.cfg.voices[name];
            const o = Object.assign({ wave: v.wave, level: v.level, attack: v.attack, release: v.release, lp: v.lp, hz: hz }, extra || {});
            // Never in the past: a note with a fast attack would start with its attack already over.
            const c = ctx();
            l.handles.push(SG.audioSynth.note(c, l.gain, Math.max(t, c.currentTime + 0.01), o));
        }

        function chordTone(l, chord, octave) {
            const d = chord[l.rnd.int(chord.length)];
            return midiOf(l.cfg, l.scale, d, octave);
        }

        function beatEvents(l, t) {
            const rnd = l.rnd;
            const has = function (n) { return l.mood.voices.indexOf(n) >= 0; };
            const chord = l.prog[Math.floor(l.beat / 4) % l.prog.length];
            const beatInBar = l.beat % 4;
            const dens = l.mood.density;
            if (beatInBar === 0) {
                l.rest = rnd.next() < ODDS.restBar;
                if (has('pad')) {
                    const v = l.cfg.voices.pad;
                    const total = l.beatDur * 4;
                    chord.forEach(function (d) {
                        if (chord.length > 2 && rnd.next() < ODDS.padSkip) return;
                        const hz = hzOf(midiOf(l.cfg, l.scale, d, v.octave));
                        const hold = Math.max(0.2, total - v.attack);
                        put(l, 'pad', t, hz, { hold: hold, detune: -4 });
                        put(l, 'pad', t, hz, { hold: hold, detune: 5, wave: 'triangle', level: v.level * 0.35, lp: 700 });
                    });
                }
                if (has('bass') && rnd.next() < ODDS.bass) {
                    put(l, 'bass', t, hzOf(midiOf(l.cfg, l.scale, chord[0], l.cfg.voices.bass.octave)), { hold: l.beatDur * 2 });
                }
            }
            if (has('pulse') && rnd.next() < ODDS.pulse) {
                put(l, 'pulse', t, hzOf(midiOf(l.cfg, l.scale, chord[0], l.cfg.voices.pulse.octave)), { hold: 0.05 });
            }
            const swing = (rnd.next() - 0.5) * 2 * ODDS.swing * l.beatDur;
            if (!l.rest && has('pluck') && rnd.next() < dens * ODDS.pluck) {
                const oct = l.cfg.voices.pluck.octave + (rnd.next() < 0.3 ? 1 : 0);
                const at = t + Math.max(0, swing);
                put(l, 'pluck', at, hzOf(chordTone(l, chord, oct)), { detune: (rnd.next() - 0.5) * 8 });
                if (rnd.next() < ODDS.pluckRun) {
                    put(l, 'pluck', at + l.beatDur * 0.5, hzOf(chordTone(l, chord, oct)), { level: l.cfg.voices.pluck.level * 0.7 });
                }
            }
            if (!l.rest && has('bell') && (beatInBar === 0 || beatInBar === 2) && rnd.next() < dens * ODDS.bell) {
                const hz = hzOf(chordTone(l, chord, l.cfg.voices.bell.octave));
                const at = t + Math.max(0, swing);
                put(l, 'bell', at, hz, { detune: (rnd.next() - 0.5) * 6 });
                put(l, 'bell', at, hz * 2.76, { level: l.cfg.voices.bell.level * 0.22, release: l.cfg.voices.bell.release * 0.4 });
            }
        }

        function schedule(l) {
            const c = ctx();
            const now = c.currentTime;
            if (l.nextT < now) {
                const skip = Math.ceil((now - l.nextT) / l.beatDur);
                l.beat += skip;
                l.nextT += skip * l.beatDur;
            }
            let guard = 0;
            while (l.nextT < now + LOOK_AHEAD && guard < 16) {
                beatEvents(l, l.nextT);
                l.beat += 1;
                l.nextT += l.beatDur;
                guard += 1;
            }
            l.handles = l.handles.filter(function (h) { return !h.stopped && h.end > now; });
        }

        function pump() {
            pumpOff = null;
            if (!layer || layer.dead || !canRun || !ready()) return;
            schedule(layer);
            pumpOff = SG.kit.clock.after(PUMP_MS, pump);
        }

        function arm() {
            if (pumpOff || !layer || layer.dead || !canRun || !ready()) return;
            pumpOff = SG.kit.clock.after(PUMP_MS, pump);
        }

        function disarm() {
            if (pumpOff) { pumpOff(); pumpOff = null; }
        }

        function apply() {
            if (!ready()) return;
            if (!wanted || wanted.kind !== 'synth') {
                if (layer) { retire(layer, SILENCE_MS); layer = null; }
                disarm();
                return;
            }
            const key = keyOf(wanted);
            if (layer && !layer.dead && layer.key === key) { arm(); return; }
            if (layer) retire(layer, CROSSFADE_MS);
            layer = startLayer(wanted, CROSSFADE_MS);
            disarm();
            arm();
        }

        return {
            setStory: function (pack) {
                const s = pack && pack.story ? pack.story : {};
                story = { id: typeof s.id === 'string' ? s.id : '', cfg: s.synth === undefined ? null : resolve(s.synth) };
            },
            play: function (desc) {
                wanted = desc && desc.kind === 'synth' ? { kind: 'synth', preset: String(desc.preset || 'calm'), mood: String(desc.mood || 'calm') } : null;
                apply();
            },
            stop: function (fadeMs) {
                wanted = null;
                if (!ready() || !layer) return;
                retire(layer, num(fadeMs, 0, 20000, SILENCE_MS));
                layer = null;
                disarm();
            },
            setActive: function (b) {
                canRun = !!b;
                if (canRun) arm(); else disarm();
            },
            // Called by audio after the context exists: starts what was asked for before the unlock.
            ready: apply,
            preset: function () { return story.cfg || CALM; },
            dispose: function () {
                disposed = true;
                disarm();
                timers.splice(0).forEach(function (cancel) { cancel(); });
                if (layer) { try { kill(layer); } catch (err) { /* context closed */ } }
                layer = null;
                wanted = null;
            }
        };
    }

    SG.audioMusic = { PRESETS: PRESETS, SCALES: SCALES, ODDS: ODDS, resolve: resolve, create: create };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 5: Write `audio-ambience.js`: beds, timed events, crossfades**

File: `ui/js/desktop/apps/aura-saga/audio-ambience.js`

```js
/* AuraSaga audio-ambience: ambience beds with timed events and crossfades; filtered noise, never raw. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const FADE_S = 1.5;
    const NOISE_SECONDS = 4;
    const MIN_GAP = 0.5;        // at most 2 events per second
    const KINDS = ['drip', 'gust', 'creak'];
    const COLORS = ['white', 'pink', 'brown'];
    const FILTERS = ['lowpass', 'highpass', 'bandpass'];

    // The three built-in beds. level scales the whole bed, layer gains are relative to it.
    const BEDS = {
        water: { level: 0.5, layers: [
            { noise: 'brown', filter: { type: 'lowpass', hz: 500, q: 0.5 }, lfo: { hz: 0.11, depth: 0.5 }, gain: 0.5 },
            { noise: 'pink', filter: { type: 'bandpass', hz: 1400, q: 0.6 }, lfo: { hz: 0.19, depth: 0.6 }, gain: 0.1 }],
            events: { gap: [4, 11], kind: 'drip' } },
        wind: { level: 0.45, layers: [
            { noise: 'pink', filter: { type: 'bandpass', hz: 380, q: 0.7 }, lfo: { hz: 0.07, depth: 0.7 }, gain: 0.45 },
            { noise: 'brown', filter: { type: 'lowpass', hz: 250, q: 0.5 }, lfo: { hz: 0.05, depth: 0.4 }, gain: 0.4 }],
            events: { gap: [9, 20], kind: 'gust' } },
        room: { level: 0.3, layers: [
            { noise: 'brown', filter: { type: 'lowpass', hz: 180, q: 0.5 }, lfo: null, gain: 0.5 },
            { noise: 'pink', filter: { type: 'bandpass', hz: 700, q: 0.4 }, lfo: { hz: 0.03, depth: 0.3 }, gain: 0.05 }],
            events: { gap: [14, 34], kind: 'creak' } }
    };

    // Timed events, one table per kind. Levels are relative to the bed.
    const EVENTS = {
        drip:  { hz: [1100, 2200], fall: 0.72, level: 0.22, attack: 0.008, release: 0.16, lp: 2600 },
        gust:  { hz: [300, 520], to: 1.9, level: 0.5, attack: 1.7, hold: 0.5, release: 2.3, q: 0.7 },
        creak: { hz: [85, 125], fall: 0.78, level: 0.16, attack: 0.18, release: 0.55, lp: 280, spread: 6 }
    };

    function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
    function obj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
    function num(v, lo, hi, def) { return SG.audioSynth.num(v, lo, hi, def); }

    // Clamps a bed object that came from data. Gain 0..1, 20..12000 Hz, at most 2 events per second.
    function clean(raw) {
        const b = obj(raw);
        if (!Array.isArray(b.layers)) return null;
        const layers = b.layers.slice(0, 6).map(function (l) {
            const s = obj(l);
            const f = obj(s.filter);
            const lfo = s.lfo && typeof s.lfo === 'object' ? { hz: num(s.lfo.hz, 0.01, 4, 0.1), depth: num(s.lfo.depth, 0, 1, 0.3) } : null;
            return {
                noise: COLORS.indexOf(s.noise) >= 0 ? s.noise : 'pink',
                filter: { type: FILTERS.indexOf(f.type) >= 0 ? f.type : 'lowpass', hz: num(f.hz, 20, 12000, 800), q: num(f.q, 0.1, 12, 0.7) },
                lfo: lfo, gain: num(s.gain, 0, 1, 0.3)
            };
        });
        if (!layers.length) return null;
        const e = obj(b.events);
        let events = null;
        if (KINDS.indexOf(e.kind) >= 0 && Array.isArray(e.gap)) {
            const lo = num(e.gap[0], MIN_GAP, 120, 6);
            events = { gap: [lo, num(e.gap[1], lo, 120, lo * 2)], kind: e.kind };
        }
        return { level: num(b.level, 0, 1, 0.4), layers: layers, events: events };
    }

    // id -> bed or null. A story alias is a built-in id, { base, level } or a whole bed. Unknown ids give null (silence).
    function resolve(id, pack) {
        if (typeof id !== 'string') return null;
        const map = obj(pack && pack.story ? pack.story.ambiences : null);
        if (own(map, id)) {
            const v = map[id];
            if (typeof v === 'string') return own(BEDS, v) ? clean(BEDS[v]) : null;
            if (v && typeof v === 'object' && typeof v.base === 'string') {
                if (!own(BEDS, v.base)) return null;
                const c = clean(BEDS[v.base]);
                if (v.level !== undefined) c.level = num(v.level, 0, 1, c.level);
                return c;
            }
            return clean(v);
        }
        return own(BEDS, id) ? clean(BEDS[id]) : null;
    }

    function create(audio) {
        let wanted = null;       // { id, bed } kept until the context exists
        let current = null;      // { id, gain, sources, timer }
        let canRun = true;
        let disposed = false;
        const timers = [];

        function ctx() { return audio.ctx(); }
        function ready() { return !disposed && !!ctx() && !!audio.bus('ambience'); }
        function r() { return SG.kit.random(); }

        function later(ms, fn) {
            const cancel = SG.kit.clock.after(ms, function () {
                const i = timers.indexOf(cancel);
                if (i >= 0) timers.splice(i, 1);
                fn();
            });
            timers.push(cancel);
            return cancel;
        }

        function fireEvent(cur, kind) {
            const c = ctx();
            const spec = EVENTS[kind];
            if (!c || !spec) return;
            const t = c.currentTime + 0.03;
            const hz = spec.hz[0] + r() * (spec.hz[1] - spec.hz[0]);
            if (kind === 'gust') {
                const src = c.createBufferSource();
                src.buffer = SG.audioSynth.noise(c, NOISE_SECONDS, 'pink', 11);
                src.loop = true;
                const bq = c.createBiquadFilter();
                bq.type = 'bandpass';
                bq.Q.value = spec.q;
                const dur = spec.attack + spec.hold + spec.release;
                bq.frequency.setValueAtTime(hz, t);
                bq.frequency.exponentialRampToValueAtTime(hz * spec.to, t + dur * 0.55);
                bq.frequency.exponentialRampToValueAtTime(hz * 1.1, t + dur);
                const env = c.createGain();
                const end = SG.audioSynth.envelope(env.gain, t, spec.level * (0.7 + r() * 0.5), spec.attack, spec.hold, spec.release);
                src.connect(bq);
                bq.connect(env);
                env.connect(cur.gain);
                src.start(t, r() * 2);
                src.stop(end + 0.05);
                src.onended = function () { try { env.disconnect(); } catch (err) { /* gone */ } };
                return;
            }
            const lvl = spec.level * (0.7 + r() * 0.6);
            SG.audioSynth.note(c, cur.gain, t, { wave: kind === 'creak' ? 'triangle' : 'sine', hz: hz, to: hz * spec.fall, level: lvl,
                attack: spec.attack, release: spec.release * (0.8 + r() * 0.5), lp: spec.lp });
            if (spec.spread) {
                SG.audioSynth.note(c, cur.gain, t + 0.02, { wave: 'triangle', hz: hz * 1.5, to: hz * 1.5 * spec.fall, level: lvl * 0.5,
                    attack: spec.attack, release: spec.release * 0.7, lp: spec.lp });
            }
        }

        function armEvents(cur) {
            const ev = cur.bed.events;
            if (!ev || cur.dead) return;
            const gap = ev.gap[0] + r() * (ev.gap[1] - ev.gap[0]);
            cur.timer = later(gap * 1000, function () {
                cur.timer = null;
                if (cur.dead) return;
                if (canRun && ready() && audio.live()) fireEvent(cur, ev.kind);
                armEvents(cur);
            });
        }

        function build(id, bed) {
            const c = ctx();
            const t = c.currentTime;
            const g = c.createGain();
            g.gain.setValueAtTime(0, t);
            g.gain.linearRampToValueAtTime(bed.level, t + FADE_S);
            g.connect(audio.bus('ambience'));
            const sources = [];
            bed.layers.forEach(function (l, i) {
                const src = c.createBufferSource();
                src.buffer = SG.audioSynth.noise(c, NOISE_SECONDS, l.noise, 31 + i);
                src.loop = true;
                const bq = c.createBiquadFilter();
                bq.type = l.filter.type;
                bq.frequency.value = l.filter.hz;
                bq.Q.value = l.filter.q;
                const lg = c.createGain();
                const depth = l.lfo ? l.lfo.depth : 0;
                lg.gain.value = l.gain * (1 - depth / 2);
                src.connect(bq);
                bq.connect(lg);
                lg.connect(g);
                src.start(t, r() * 2);
                sources.push(src);
                if (l.lfo) {
                    const lfo = c.createOscillator();
                    lfo.type = 'sine';
                    lfo.frequency.value = l.lfo.hz * (0.9 + r() * 0.2);
                    const amt = c.createGain();
                    amt.gain.value = l.gain * depth / 2;
                    lfo.connect(amt);
                    amt.connect(lg.gain);
                    lfo.start(t);
                    sources.push(lfo);
                }
            });
            const cur = { id: id, bed: bed, gain: g, sources: sources, timer: null, dead: false };
            armEvents(cur);
            return cur;
        }

        // Old bed: falls over the crossfade, then its sources stop. The new bed has started before that.
        function retire(cur) {
            const c = ctx();
            cur.dead = true;
            if (cur.timer) { cur.timer(); cur.timer = null; }
            if (!c) return;
            const t = c.currentTime;
            cur.gain.gain.cancelScheduledValues(t);
            // Without the hold the value falls back to the last event left (0 early in the fade-in): a click.
            cur.gain.gain.setValueAtTime(cur.gain.gain.value, t);
            cur.gain.gain.setTargetAtTime(0, t, FADE_S / 5);
            const stopAt = t + FADE_S + 0.9;
            cur.sources.forEach(function (s) { try { s.stop(stopAt); } catch (err) { /* already stopped */ } });
            later((FADE_S + 1.1) * 1000, function () { try { cur.gain.disconnect(); } catch (err) { /* gone */ } });
        }

        function apply() {
            if (!ready()) return;
            if (!wanted || !wanted.bed) {
                if (current) { retire(current); current = null; }
                return;
            }
            if (current && current.id === wanted.id && !current.dead) return;
            const old = current;
            current = build(wanted.id, wanted.bed);
            if (old) retire(old);
        }

        return {
            set: function (id, pack) {
                const bed = id === null || id === undefined ? null : resolve(id, pack);
                wanted = bed ? { id: String(id), bed: bed } : null;
                apply();
            },
            setActive: function (b) { canRun = !!b; },
            // Called by audio after the context exists: starts the bed asked for before the unlock.
            ready: apply,
            current: function () { return current && !current.dead ? current.id : null; },
            dispose: function () {
                disposed = true;
                timers.splice(0).forEach(function (cancel) { cancel(); });
                if (current) {
                    current.dead = true;
                    current.sources.forEach(function (s) { try { s.stop(0); } catch (err) { /* stopped or closed */ } });
                }
                current = null;
                wanted = null;
            }
        };
    }

    SG.audioAmbience = { BEDS: BEDS, EVENTS: EVENTS, clean: clean, resolve: resolve, create: create };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 6: Write `audio.js`: context, unlock, buses, volumes**

File: `ui/js/desktop/apps/aura-saga/audio.js`

```js
/* AuraSaga audio: audio context, unlock, bus graph, volumes and activity; the only file that names the context class. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    // Base level of each bus; the user volume is applied squared on top.
    const BASE = { music: 0.5, ambience: 0.6, sfx: 0.8, voice: 1 };
    const VOLUME_KEYS = ['music', 'ambience', 'sfx'];
    const SETTLE_S = 0.05;       // time constant of every volume change
    const SUSPEND_MS = 220;      // master fades over 200 ms before the context is suspended

    function noop() {}

    function volume(v, def) {
        const n = typeof v === 'number' && Number.isFinite(v) ? v : def;
        return Math.max(0, Math.min(1, n));
    }

    function create(session) {
        const defaults = SG.prefs && SG.prefs.SETTINGS ? SG.prefs.SETTINGS : { music: 0.6, ambience: 0.7, sfx: 0.8, muted: false };
        const settings = { music: defaults.music, ambience: defaults.ambience, sfx: defaults.sfx, muted: !!defaults.muted };
        let ctx = null;
        let master = null;
        let comp = null;
        const buses = Object.create(null);
        let active = true;
        let unavailable = false;
        let disposed = false;
        let suspendOff = null;
        const audio = {};

        function take(s) {
            if (!s || typeof s !== 'object') return;
            VOLUME_KEYS.forEach(function (k) { if (s[k] !== undefined) settings[k] = volume(s[k], settings[k]); });
            if (s.muted !== undefined) settings.muted = !!s.muted;
        }
        take(session && session.settings);

        function live() { return !!ctx && !disposed && active && !settings.muted && ctx.state !== 'closed'; }

        function targetOf(name) {
            if (settings.muted) return 0;
            const v = name === 'voice' ? 1 : settings[name];
            return BASE[name] * v * v;
        }

        function applyVolumes(immediate) {
            if (!ctx) return;
            Object.keys(BASE).forEach(function (name) {
                const g = buses[name].gain;
                const target = targetOf(name);
                if (immediate) g.value = target;
                else g.setTargetAtTime(target, ctx.currentTime, SETTLE_S);
            });
        }

        function tell() {
            audio.music.setActive(live());
            audio.ambience.setActive(live());
        }

        function resume() {
            try {
                const p = ctx.resume();
                if (p && typeof p.catch === 'function') p.catch(noop);
            } catch (err) { /* closed */ }
        }

        function suspend() {
            try {
                const p = ctx.suspend();
                if (p && typeof p.catch === 'function') p.catch(noop);
            } catch (err) { /* closed */ }
        }

        function fadeMaster(to) {
            const t = ctx.currentTime;
            master.gain.cancelScheduledValues(t);
            master.gain.setTargetAtTime(to, t, SETTLE_S);
        }

        // Called from the first pointer or key event inside the app. Before it nothing exists and nothing sounds.
        audio.unlock = function () {
            if (ctx || disposed || unavailable) return;
            const Ctor = root.AudioContext || root.webkitAudioContext;
            try {
                ctx = new Ctor({ latencyHint: 'playback' });
            } catch (err) {
                ctx = null;
                unavailable = true;
                return;
            }
            master = ctx.createGain();
            master.gain.value = active ? 1 : 0;
            comp = ctx.createDynamicsCompressor();
            comp.threshold.value = -18;
            comp.ratio.value = 3;
            comp.knee.value = 12;
            master.connect(comp);
            comp.connect(ctx.destination);
            Object.keys(BASE).forEach(function (name) {
                const g = ctx.createGain();
                g.connect(master);
                buses[name] = g;
            });
            applyVolumes(true);
            if (active) { if (ctx.state === 'suspended') resume(); } else suspend();
            audio.music.ready();
            audio.ambience.ready();
            tell();
        };

        audio.ctx = function () { return ctx; };
        audio.bus = function (name) {
            if (!ctx) return null;
            if (name === 'master') return master;
            return typeof name === 'string' && buses[name] ? buses[name] : null;
        };
        audio.live = live;

        audio.setVolumes = function (s) {
            take(s);
            if (!ctx) return;
            applyVolumes(false);
            tell();
        };

        audio.setActive = function (b) {
            active = !!b;
            if (!ctx || disposed) return;
            if (suspendOff) { suspendOff(); suspendOff = null; }
            if (active) {
                resume();
                fadeMaster(1);
            } else {
                fadeMaster(0);
                suspendOff = SG.kit.clock.after(SUSPEND_MS, function () {
                    suspendOff = null;
                    if (!active && ctx) suspend();
                });
            }
            tell();
        };

        audio.sfx = function (id, opts) {
            if (!live() || settings.sfx <= 0) return null;
            return SG.audioSynth.play(ctx, buses.sfx, id, opts);
        };

        audio.state = function () {
            if (disposed || unavailable) return 'off';
            if (!ctx) return 'locked';
            if (ctx.state === 'running') return 'running';
            return ctx.state === 'closed' ? 'off' : 'suspended';
        };

        audio.dispose = function () {
            if (disposed) return;
            if (suspendOff) { suspendOff(); suspendOff = null; }
            audio.music.dispose();
            audio.ambience.dispose();
            disposed = true;
            if (ctx) {
                try {
                    const p = ctx.close();
                    if (p && typeof p.catch === 'function') p.catch(noop);
                } catch (err) { /* closed already */ }
            }
        };

        audio.music = SG.audioMusic.create(audio);
        audio.ambience = SG.audioAmbience.create(audio);
        return audio;
    }

    SG.audio = { BASE: BASE, create: create };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 7: Run the suite and see it pass**

Run: `node scripts/test-aura-saga-audio.mjs`

Expected: exit code 0 and 7 lines that start with `PASS`.

- [ ] **Step 8: Run the whole AuraSaga chain and the Go guards**

Run: `npm run test:aura-saga`

Expected: exit code 0 and 275 lines that start with `PASS`.

Run: `go test ./ui -run "(?i)(AuraSaga)" -count=1`

Expected: exit code 0. The output ends with a line that starts with `ok` and names `aurago/ui`.

- [ ] **Step 9: Commit**

Run the graph check of section 0 first. `git diff --cached --name-only` must list only files of this task.

```bash
git add ui/js/desktop/apps/aura-saga/audio-synth.js ui/js/desktop/apps/aura-saga/audio-music.js ui/js/desktop/apps/aura-saga/audio-ambience.js ui/js/desktop/apps/aura-saga/audio.js scripts/test-aura-saga-audio.mjs
git diff --cached --name-only
git commit -m "feat(aura-saga): procedural audio" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- ui/js/desktop/apps/aura-saga/audio-synth.js ui/js/desktop/apps/aura-saga/audio-music.js ui/js/desktop/apps/aura-saga/audio-ambience.js ui/js/desktop/apps/aura-saga/audio.js scripts/test-aura-saga-audio.mjs
```
