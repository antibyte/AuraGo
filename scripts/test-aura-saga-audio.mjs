// AuraSaga audio suite: audio-synth, audio, audio-music and audio-ambience against the fake AudioContext.
import assert from 'node:assert/strict';
import { check, summary } from './aura-saga-test-kit.mjs';
import { loadApp } from './aura-saga-dom-kit.mjs';

const NEED = ['kit', 'net', 'audio-synth', 'audio-music', 'audio-ambience', 'audio'];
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
    audio.setVolumes({ music: 0.4, ambience: 1, sfx: 0.5, voice: 1, muted: false });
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

// ---- songs ----------------------------------------------------------------------------------

const OGG = [0x4f, 0x67, 0x67, 0x53, 0, 2, 0, 0];
const songPath = (story, name) => '/3d/aura-saga/v1/' + story + '/audio/' + (name || 'thema') + '.ogg';
const song = (file, fallback) => ({ kind: 'song', id: 'thema', file: file || 'audio/thema.ogg', fallback: fallback || { kind: 'synth', preset: 'calm', mood: 'tense' } });

function songSetup(opts) {
    const s = setup(Object.assign({ buildVersion: 'v1' }, opts));
    s.NEED = null;
    s.audio.music.setStory(pack());
    s.env.route(songPath('probe'), { bytes: OGG });
    s.env.route(songPath('probe', 'zwei'), { bytes: OGG });
    s.env.route(songPath('probe', 'drei'), { bytes: OGG });
    s.env.route(songPath('other'), { bytes: OGG });
    s.music = s.audio.music;
    s.count = (path) => s.env.requests(path).length;
    s.sources = () => s.env.audio.last().nodesOf('bufferSource').filter((n) => n.loop && n.started && !n.stopped);
    return s;
}

await check('song: a looped buffer plays at SONG_LEVEL; the same URL keeps it; synth layers stay out of its way', async () => {
    const { env, audio, music, count, sources } = songSetup();
    audio.unlock();
    assert.deepEqual(j(music.state()), { kind: 'none', id: null, status: 'idle' });
    music.play(song());
    assert.deepEqual(j(music.state()), { kind: 'song', id: 'thema', status: 'loading' });
    await env.elapse(100);
    assert.deepEqual(j(music.state()), { kind: 'song', id: 'thema', status: 'playing' });
    const ctx = env.audio.last();
    const [src] = sources();
    assert.ok(src && src.loop === true && src.started, 'one looped source');
    assert.ok(ctx.reaches(src, audio.bus('music')));
    const gain = ctx.nodes.find((n) => n.kind === 'gain' && ctx.isConnected(src, n));
    assert.equal(gain.gain.events[0].value, 0);
    assert.equal(gain.gain.final(), 0.4, 'SONG_LEVEL');
    const t = gain.gain.last();
    assert.equal(t.type, 'target');
    assert.equal(count(songPath('probe')), 1);
    assert.equal(env.fetches[0].url, songPath('probe') + '?v=v1');

    const nodes = ctx.nodes.length;
    music.play(song());
    music.play(song('audio/thema.ogg', { kind: 'synth', preset: 'calm', mood: 'end' }));
    await env.elapse(20000);
    assert.equal(count(songPath('probe')), 1, 'same key: no second request');
    assert.equal(sources().length, 1);
    assert.ok(ctx.nodes.length === nodes, 'the scheduler makes no notes for a song: ' + (ctx.nodes.length - nodes) + ' new nodes');
    assert.equal(ctx.nodesOf('oscillator').length, 0);
    audio.setActive(false);
    assert.equal(sources().length, 1, 'setActive(false) leaves the song to the suspended context');
    audio.setActive(true);

    music.stop(500);
    assert.deepEqual(j(music.state()), { kind: 'none', id: null, status: 'idle' });
    await env.elapse(2000);
    assert.equal(sources().length, 0, 'stop stops the source');
    music.play(song());
    await env.elapse(100);
    assert.equal(count(songPath('probe')), 1, 'the decoded buffer is cached');
    assert.equal(sources().length, 1);
    audio.dispose();
    assert.equal(sources().length, 0, 'dispose stops the source');
});

await check('song: a wish before the unlock starts on ready; a synth cue crossfades into a song', async () => {
    const { env, audio, music, sources } = songSetup();
    music.play(song());
    assert.equal(env.fetches.length, 0, 'nothing before the unlock');
    assert.equal(music.state().status, 'idle');
    audio.unlock();
    await env.elapse(100);
    assert.equal(music.state().status, 'playing');
    assert.equal(sources().length, 1);
    music.play(calmCue);
    await env.elapse(4000);
    assert.deepEqual(j(music.state()), { kind: 'synth', id: 'calm', status: 'playing' });
    assert.equal(sources().length, 0, 'the song retired');
    assert.ok(env.audio.last().nodesOf('oscillator').length > 0, 'the scheduler runs for the synth layer again');
    // the song replaces a playing synth layer only once it is decoded
    env.audio.decode.delay = 3000;
    music.play(song('audio/zwei.ogg'));
    assert.equal(music.state().status, 'loading');
    await env.elapse(1000);
    assert.equal(env.audio.last().liveSources().filter((s) => s.kind === 'oscillator').length > 0, true, 'the previous layer keeps playing while loading');
    await env.elapse(3000);
    assert.equal(music.state().status, 'playing');
    assert.equal(sources().length, 1);
});

await check('song: a failed load or decode plays the fallback and is remembered; abort is not', async () => {
    const { SG, env, audio, music, count } = songSetup();
    audio.unlock();
    env.route(songPath('probe'), { status: 404 });
    music.play(song());
    await env.elapse(200);
    assert.deepEqual(j(music.state()), { kind: 'song', id: 'thema', status: 'failed' });
    await env.elapse(4000);
    assert.ok(env.audio.last().nodesOf('oscillator').length > 0, 'the fallback synth mood plays');
    music.play(calmCue);
    music.play(song());
    await env.elapse(200);
    assert.equal(count(songPath('probe')), 1, 'the failure is remembered by URL: no new request');
    assert.equal(music.state().status, 'failed');

    // not an Ogg file, and an undecodable one
    env.route(songPath('probe', 'zwei'), { bytes: [1, 2, 3, 4, 5] });
    music.play(song('audio/zwei.ogg'));
    await env.elapse(200);
    assert.equal(music.state().status, 'failed');
    env.audio.decode.fail = true;
    music.play(song('audio/drei.ogg'));
    await env.elapse(200);
    assert.equal(music.state().status, 'failed');
    env.audio.decode.fail = false;
    music.play(song('audio/drei.ogg'));
    await env.elapse(200);
    assert.equal(count(songPath('probe', 'drei')), 1);
    assert.equal(music.state().status, 'failed', 'a decode failure is remembered too');

    // an empty URL (a file name the path builder refuses) is a failure without a request
    const before = env.fetches.length;
    music.play(song('audio/../x.ogg'));
    assert.equal(music.state().status, 'failed');
    assert.equal(env.fetches.length, before);

    // an abort says nothing about the file
    const real = SG.net.bytes;
    let calls = 0;
    SG.net.bytes = (url, o) => { calls += 1; return Promise.resolve({ ok: false, value: null, status: 0, error: 'abort' }); };
    music.play(song('audio/zwei.ogg').file === '' ? song() : { kind: 'song', id: 'a', file: 'audio/abgebrochen.ogg', fallback: calmCue });
    await env.elapse(200);
    assert.notEqual(music.state().status, 'failed');
    music.play(calmCue);
    music.play({ kind: 'song', id: 'a', file: 'audio/abgebrochen.ogg', fallback: calmCue });
    await env.elapse(200);
    assert.equal(calls, 2, 'asked again');
    SG.net.bytes = real;
});

await check('song: a newer play and a stop during the load win', async () => {
    const { env, audio, music, sources, count } = songSetup();
    audio.unlock();
    env.audio.decode.delay = 2000;
    music.play(song());
    await env.elapse(500);
    music.play(song('audio/zwei.ogg'));
    await env.settle();
    await env.elapse(3000);
    assert.equal(sources().length, 1, 'only the newer song plays');
    assert.deepEqual(j(music.state()), { kind: 'song', id: 'thema', status: 'playing' });
    assert.equal(count(songPath('probe')), 1);
    assert.equal(sources()[0].buffer, env.audio.last().nodesOf('bufferSource').filter((n) => n.loop)[0].buffer);
    assert.equal(env.audio.last().nodesOf('bufferSource').filter((n) => n.loop).length, 1, 'the older load started nothing');

    music.play(song('audio/drei.ogg'));
    await env.settle();
    await env.elapse(500);
    music.stop();
    await env.elapse(5000);
    assert.equal(env.audio.last().nodesOf('bufferSource').filter((n) => n.loop).length, 1, 'a stop during the load starts nothing');
    assert.deepEqual(j(music.state()), { kind: 'none', id: null, status: 'idle' });
    // the load that ended is cached: playing it again needs no request
    music.play(song('audio/drei.ogg'));
    await env.elapse(100);
    assert.equal(count(songPath('probe', 'drei')), 1);

    // dispose during a load: nothing starts afterwards
    const d = songSetup();
    d.audio.unlock();
    d.env.audio.decode.delay = 2000;
    d.music.play(song());
    await d.env.settle();
    await d.env.elapse(500);
    d.audio.dispose();
    await d.env.elapse(3000);
    assert.equal(d.env.audio.last().nodesOf('bufferSource').filter((n) => n.loop).length, 0);
});

await check('song: the cache is keyed by URL and holds two; a buffer over MAX_SONG_S is refused', async () => {
    const { env, audio, music, count } = songSetup();
    audio.unlock();
    // two stories with the same file name are two entries
    music.play(song());
    await env.elapse(100);
    music.setStory(pack({ id: 'other' }));
    music.play(song());
    await env.elapse(100);
    assert.equal(count(songPath('probe')) + count(songPath('other')), 2);
    music.play(song('audio/zwei.ogg'));
    await env.elapse(100);
    // the oldest (probe thema) was dropped: it is fetched again, the newest stay cached
    music.setStory(pack({ id: 'probe' }));
    music.play(song('audio/zwei.ogg'));
    await env.elapse(100);
    assert.equal(count(songPath('probe', 'zwei')), 1, 'a cached entry is not fetched again');
    music.play(song());
    await env.elapse(100);
    assert.equal(count(songPath('probe')), 2, 'the oldest entry was dropped');
    assert.equal(music.state().status, 'playing');

    env.audio.decode.duration = 240;
    music.play(song('audio/drei.ogg'));
    await env.elapse(100);
    assert.equal(music.state().status, 'playing', '240 s is allowed');
    env.audio.decode.duration = 240.5;
    env.route(songPath('probe', 'vier'), { bytes: OGG });
    music.play(song('audio/vier.ogg'));
    await env.elapse(100);
    assert.equal(music.state().status, 'failed', 'over 240 s is refused');
    await env.elapse(4000);
    assert.ok(env.audio.last().nodesOf('oscillator').length > 0, 'the fallback synth mood plays instead');
});

summary();
