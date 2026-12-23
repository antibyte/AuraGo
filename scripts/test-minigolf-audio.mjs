import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const audioDir = path.join(root, 'ui/3d/minigolf/audio');
const appsDir = path.join(root, 'ui/js/desktop/apps');
const load = name => import(pathToFileURL(path.join(appsDir, name)).href);

// The committed pack must verify before anything else is trusted.
const check = spawnSync(process.execPath, [path.join(root, 'scripts/build-minigolf-audio.mjs'), '--check'], { cwd: root, encoding: 'utf8' });
assert.equal(check.status, 0, check.stderr || check.stdout);
const manifest = JSON.parse(fs.readFileSync(path.join(audioDir, 'manifest.json'), 'utf8'));
// Beds are loaded per world, everything else at unlock.
const sampleCount = Object.entries(manifest.sfx).filter(([group]) => !group.startsWith('ambience.')).flatMap(([, paths]) => paths).length;
const fileBySha = new Map(manifest.files.map(file => [file.sha256, file]));

const { AUDIO_CREDITS, AUDIO_MANIFEST_PATH, REQUIRED_GROUPS, createAudio } = await load('minigolf-audio.js');
const { REVERB_PRESETS, createImpulse, mulberry32 } = await load('minigolf-audio-synth.js');
assert.equal(AUDIO_MANIFEST_PATH, '/3d/minigolf/audio/manifest.json');
const OPTIONAL_GROUPS = ['strike.soft', 'strike.firm', 'crowd.cheer', 'crowd.applause', 'crowd.aww', 'crowd.gasp', 'firework', 'rocket', 'whoosh',
  'slowmo', 'slowmo.sub', 'flag', 'ice', 'lava', 'win.ace', ...['pirate', 'temple', 'volcano', 'frost', 'mars'].map(world => `ambience.${world}`)];
assert.deepEqual([...REQUIRED_GROUPS, ...OPTIONAL_GROUPS].sort(), Object.keys(manifest.sfx).sort(), 'every manifest group is required or optional');
assert.ok(REQUIRED_GROUPS.includes('cup.drop'));
for (const group of Object.keys(manifest.sfx)) assert.ok(manifest.sfx[group].length > 0, `${group} has samples`);
assert.deepEqual(manifest.music.map(track => track.id), ['menu', 'pirate', 'temple', 'moon', 'volcano', 'frost', 'mars']);
assert.deepEqual(new Set(AUDIO_CREDITS.map(credit => credit.author)), new Set(manifest.sources.map(source => source.author)));
for (const source of manifest.sources) {
  const credit = AUDIO_CREDITS.find(item => item.author === source.author && item.title.includes(source.title));
  assert.ok(credit, `${source.id} is credited`);
  assert.equal(credit.license, source.license, `${source.id} shows its licence`);
}
assert.ok(AUDIO_CREDITS.every(credit => credit.license === (credit.author === 'ElevenLabs' ? 'elevenlabs-plan' : 'CC0-1.0')), 'only the ElevenLabs takes are under the plan licence');
for (const file of manifest.files) {
  assert.equal(file.license, manifest.sources.find(source => source.id === file.source).license, `${file.path} carries the licence of its source`);
  assert.ok(['CC0-1.0', 'elevenlabs-plan'].includes(file.license), `${file.path} has a known licence`);
}
for (const file of ['minigolf-audio.js', 'minigolf-audio-engine.js', 'minigolf-audio-music.js', 'minigolf-audio-synth.js', 'minigolf-audio-beds.js']) {
  assert.doesNotMatch(fs.readFileSync(path.join(appsDir, file), 'utf8'), /synth-?studio/i, `${file} does not depend on Synth Studio`);
}

// ---- Fake Web Audio ----
class Param {
  constructor(value = 0) { this.value = value; this.events = []; }
  setValueAtTime(value, time) { this.value = value; this.events.push(['set', value, time]); return this; }
  setTargetAtTime(value, time, constant) { this.value = value; this.events.push(['target', value, time, constant]); return this; }
  linearRampToValueAtTime(value, time) { this.value = value; this.events.push(['ramp', value, time]); return this; }
  cancelScheduledValues(time) { this.events.push(['cancel', time]); return this; }
  last(kind) { return this.events.filter(event => event[0] === kind).at(-1); }
}

class Node {
  constructor(ctx, kind, params = {}) {
    this.ctx = ctx; this.kind = kind; this.out = []; this.disconnects = 0;
    for (const [name, value] of Object.entries(params)) this[name] = new Param(value);
    ctx.nodes.push(this);
  }
  connect(target) { this.out.push(target); return target; }
  disconnect() { this.disconnects++; }
}

class Source extends Node {
  constructor(ctx, kind, params) { super(ctx, kind, params); this.starts = []; this.stops = []; this.onended = null; }
  start(when = 0) { this.starts.push(when); }
  stop(when = 0) { this.stops.push(when); }
}

class FakeContext {
  static instances = [];
  static refuse = false;
  constructor(options) {
    this.options = options; this.state = 'suspended'; this.currentTime = 0; this.sampleRate = 44100; this.nodes = [];
    this.calls = { resume: 0, suspend: 0, close: 0 };
    this.destination = new Node(this, 'destination');
    FakeContext.instances.push(this);
  }
  get sources() { return this.nodes.filter(node => node.kind === 'buffer'); }
  createGain() { return new Node(this, 'gain', { gain: 1 }); }
  createStereoPanner() { return new Node(this, 'pan', { pan: 0 }); }
  createBiquadFilter() { return new Node(this, 'filter', { frequency: 350, Q: 1 }); }
  createConvolver() { return new Node(this, 'convolver'); }
  createDynamicsCompressor() { return new Node(this, 'limiter', { threshold: 0, knee: 0, ratio: 0, attack: 0, release: 0 }); }
  createBufferSource() { return new Source(this, 'buffer', { playbackRate: 1 }); }
  createOscillator() { return new Source(this, 'osc', { frequency: 440 }); }
  createBuffer(channels, length, sampleRate) {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return { numberOfChannels: channels, length, sampleRate, duration: length / sampleRate, getChannelData: index => data[index] };
  }
  async decodeAudioData(bytes) {
    const file = fileBySha.get(createHash('sha256').update(Buffer.from(bytes)).digest('hex'));
    if (!file) throw new Error('unknown audio bytes');
    return { path: file.path, duration: file.seconds, numberOfChannels: 1, length: Math.round(file.seconds * 44100), sampleRate: 44100, getChannelData: () => new Float32Array(1) };
  }
  async resume() { this.calls.resume++; if (!FakeContext.refuse) this.state = 'running'; }
  async suspend() { this.calls.suspend++; this.state = 'suspended'; }
  async close() { this.calls.close++; this.state = 'closed'; }
}
globalThis.AudioContext = FakeContext;

const requests = [];
const toBytes = file => {
  const bytes = fs.readFileSync(file);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
};
function fakeFetch(url, init) {
  requests.push({ url: String(url), init });
  const prefix = '/versioned/3d/minigolf/audio/';
  const file = String(url).startsWith(prefix) ? path.join(audioDir, String(url).slice(prefix.length)) : '';
  if (!file || !fs.existsSync(file)) return Promise.resolve({ ok: false, status: 404 });
  return Promise.resolve({ ok: true, status: 200, text: async () => fs.readFileSync(file, 'utf8'), arrayBuffer: async () => toBytes(file) });
}
globalThis.fetch = fakeFetch;

const settle = (ms = 25) => new Promise(resolve => setTimeout(resolve, ms));
async function until(condition, label) {
  for (let i = 0; i < 2000; i++) {
    if (condition()) return;
    await settle(1);
  }
  assert.fail(`timed out waiting for ${label}`);
}

function make(seed = 1) {
  const errors = [];
  const tracks = [];
  const audio = createAudio({ assetURL: value => `/versioned${value}`, onTrack: track => tracks.push(track), onError: error => errors.push(error), random: mulberry32(seed) });
  return { audio, errors, tracks };
}

// ---- Impulse responses are deterministic and decay ----
const impulseContext = new FakeContext();
const energy = (data, from, to) => { let sum = 0; for (let i = from; i < to; i++) sum += data[i] * data[i]; return sum; };
const impulses = {};
for (const id of ['menu', 'pirate', 'temple', 'moon', 'volcano', 'frost', 'mars']) {
  const first = createImpulse(impulseContext, id);
  const second = createImpulse(impulseContext, id);
  impulses[id] = first;
  assert.equal(first.numberOfChannels, 2);
  assert.equal(first.length, Math.round(REVERB_PRESETS[id].seconds * 44100));
  for (const channel of [0, 1]) {
    const data = first.getChannelData(channel);
    assert.deepEqual(data, second.getChannelData(channel), `${id} impulse is deterministic`);
    const tenth = Math.floor(data.length / 10);
    assert.ok(energy(data, data.length - tenth, data.length) < 0.01 * energy(data, 0, tenth), `${id} impulse decays`);
  }
}
assert.notDeepEqual(impulses.menu.getChannelData(0).slice(0, 2000), impulses.temple.getChannelData(0).slice(0, 2000));
FakeContext.instances.length = 0;

// ---- Lifecycle ----
const main = make();
const { audio } = main;
assert.equal(FakeContext.instances.length, 0, 'no AudioContext before a user gesture');
assert.equal(requests.length, 0, 'no request before a user gesture');
assert.equal(await audio.resume(), false, 'resume cannot unlock audio');
for (const result of [audio.ui('click'), audio.rolling(5, 'grass')]) assert.equal(result, false);
assert.equal(FakeContext.instances.length, 0);
assert.equal(requests.length, 0);

FakeContext.refuse = true;
assert.equal(await audio.unlock(), false, 'a context that stays suspended is not unlocked');
assert.equal(requests.length, 0, 'a failed unlock fetches nothing');
assert.equal(main.errors.length, 1);
assert.equal(audio.getState().unlocked, false);
const resumesAfterFailure = FakeContext.instances[0].calls.resume;
for (let i = 0; i < 10; i++) assert.equal(audio.effect('strike', { speed: 5 }), false, 'an effect cannot wait for an unlock that is not running');
assert.equal(FakeContext.instances.length, 1);
assert.equal(FakeContext.instances[0].calls.resume, resumesAfterFailure, 'effects never retry the context');
assert.equal(requests.length, 0);
assert.equal(main.errors.length, 1, 'the failure streak is reported once');
assert.equal(await audio.unlock(), false, 'a refused gesture can try again');
assert.equal(FakeContext.instances[0].calls.resume, resumesAfterFailure + 1);
assert.equal(main.errors.length, 1, 'repeated failures of a streak are not reported again');
FakeContext.refuse = false;
assert.equal(await audio.unlock(), true, 'the next gesture can retry');
assert.equal(FakeContext.instances.length, 1);
const ctx = FakeContext.instances[0];
assert.deepEqual(ctx.options, { latencyHint: 'balanced' });
assert.equal(requests[0].url, '/versioned/3d/minigolf/audio/manifest.json');
assert.equal(requests[0].init.cache, 'force-cache');
const limiter = ctx.nodes.find(node => node.kind === 'limiter');
assert.deepEqual(['threshold', 'knee', 'ratio', 'attack', 'release'].map(name => limiter[name].last('set')[1]), [-3, 0, 20, 0.003, 0.12]);

const pathOf = source => source.buffer?.path ?? '';
const musicSources = () => ctx.sources.filter(source => source.loop && pathOf(source).startsWith('music/'));
const rollLoops = name => ctx.sources.filter(source => source.loop && pathOf(source) === `sfx/roll-${name}-1.ogg`);
const voices = () => ctx.sources.filter(source => !source.loop && pathOf(source).startsWith('sfx/'));
const liveVoices = () => voices().filter(source => !source.disconnects);
const endAll = () => liveVoices().forEach(source => source.onended());
const oscillators = hz => ctx.nodes.filter(node => node.kind === 'osc' && node.frequency.events.some(event => event[1] === hz));
const down = (node, kind) => { let next = node.out[0]; while (next && next.kind !== kind) next = next.out[0]; return next; };
const rateOf = source => source.playbackRate.last('set')[1];
const gainOf = source => down(source, 'gain').gain.last('set')[1];
const fired = action => { const before = voices().length; const result = action(); return { result, made: voices().slice(before) }; };

await until(() => musicSources().length === 1, 'menu music');
assert.equal(musicSources()[0].buffer.path, 'music/menu.ogg');
assert.deepEqual(main.tracks.at(-1), { id: 'menu', title: 'Sunny Fairway', author: 'ElevenLabs' });
await until(() => audio.getState().samples.loaded + audio.getState().samples.failed === sampleCount, 'samples');
assert.deepEqual(audio.getState().samples, { loaded: sampleCount, failed: 0 });
assert.equal(main.errors.length, 1, 'only the refused unlock was reported');

// Music crossfade and manual override
ctx.currentTime = 10;
audio.setMusic('pirate');
await until(() => musicSources().length === 2, 'pirate crossfade');
const [menuSource, pirateSource] = musicSources();
assert.equal(pirateSource.buffer.path, 'music/pirate.ogg');
assert.ok(Math.abs(menuSource.stops.at(-1) - 11.9) < 1e-9, 'old track stops 1.9 s later');
const fadeIn = down(pirateSource, 'gain').gain.last('ramp');
assert.ok(fadeIn[1] === 1 && Math.abs(fadeIn[2] - 11.8) < 1e-9, 'new track fades in over 1.8 s');
assert.equal(main.tracks.at(-1).title, 'Anchor Cove Shanty');
assert.equal(ctx.nodes.filter(node => node.kind === 'convolver').length, 2, 'reverb swaps to a new convolver');
assert.equal(ctx.nodes.filter(node => node.kind === 'convolver')[1].buffer.getChannelData(0).length, Math.round(REVERB_PRESETS.pirate.seconds * 44100));
audio.setMusic('pirate');
await settle();
assert.equal(musicSources().length, 2, 'the same context does not restart music');
ctx.currentTime = 15;
assert.deepEqual([audio.getState().trackId, audio.getState().music, audio.getState().track, audio.getState().trackIndex], ['pirate', 'pirate', 'Anchor Cove Shanty', 1]);
assert.ok(Math.abs(audio.getState().position - 5) < 1e-9);
assert.equal(audio.nextTrack(), true);
await until(() => musicSources().length === 3, 'next track');
assert.equal(musicSources()[2].buffer.path, 'music/temple.ogg');
audio.setMusic('pirate');
await settle();
assert.equal(musicSources().length, 3, 'a repeated context keeps the manual choice');
audio.setMusic('moon');
await until(() => musicSources().length === 4, 'moon');
assert.equal(musicSources()[3].buffer.path, 'music/moon.ogg');
audio.setMusic('nowhere');
assert.equal(audio.getState().music, 'menu', 'unknown contexts select the menu');
audio.setMusic('coast');
assert.equal(audio.getState().music, 'menu', 'a P1/P2 world id is no longer an alias');
audio.setMusic('moon');
await settle();
assert.equal(musicSources().length, 4, 'returning to the playing track cancels the pending switch');

// Impacts: material, tier, jitter bounds and variant rotation
ctx.currentTime = 20;
const impact = fired(() => audio.effect('impact', { speed: 8, surface: 'wood' }));
assert.equal(impact.result, true);
assert.equal(impact.made.length, 1);
assert.match(impact.made[0].buffer.path, /^sfx\/impact-wood-heavy-\d\.ogg$/);
assert.ok(Math.abs(rateOf(impact.made[0]) - 1) <= 0.06 + 1e-9, 'rate stays within 6 %');
assert.ok(Math.abs(gainOf(impact.made[0]) - 1) <= 0.15 + 1e-9, 'gain stays within 15 %');
assert.equal(fired(() => audio.effect('impact', { speed: 8, surface: 'wood' })).result, false, 'the per-group cooldown skips a doubled hit');
for (const [options, expected] of [
  [{ speed: 3, surface: 'grass' }, 'impact-soft-light'], [{ speed: 7, surface: 'sand' }, 'impact-soft-heavy'],
  [{ speed: 4, surface: 'metal' }, 'impact-metal-medium'], [{ speed: 8, surface: 'stone' }, 'impact-stone'], [{ speed: 1, surface: 'mystery' }, 'impact-wood-light']
]) {
  ctx.currentTime += 0.1;
  assert.match(fired(() => audio.effect('impact', options)).made[0].buffer.path, new RegExp(`^sfx/${expected}-\\d\\.ogg$`), `${options.surface} ${options.speed}`);
}
ctx.currentTime += 0.1;
const stone = fired(() => audio.effect('impact', { speed: 8, surface: 'stone' })).made[0];
assert.ok(Math.abs(rateOf(stone) - 0.86) <= 0.86 * 0.06 + 1e-9, 'heavy stone is pitched down');
assert.equal(fired(() => audio.effect('impact', { speed: 0.5, surface: 'grass' })).result, false, 'tiny soft landings are silent');
endAll();
const order = [];
for (let i = 0; i < 40; i++) {
  ctx.currentTime += 0.05;
  const [voice] = fired(() => audio.effect('impact', { speed: 3, surface: 'wood' })).made;
  order.push(voice.buffer.path);
  voice.onended();
}
order.forEach((name, i) => { if (i) assert.notEqual(name, order[i - 1], 'no immediate variant repeat'); });
assert.equal(audio.getState().activeEffects, 0, 'ended voices are released');

// Other effects
for (const [type, options, expected] of [
  ['strike', { speed: 12 }, ['strike-firm']], ['splash', { speed: 3 }, ['splash']], ['cannon', {}, ['cannon', 'cannon-boom']],
  ['boost', { speed: 10 }, ['boost']], ['teleport', {}, ['teleport']]
]) {
  ctx.currentTime += 1;
  const { made } = fired(() => audio.effect(type, options));
  assert.equal(made.length, expected.length, type);
  expected.forEach(name => assert.ok(made.some(source => new RegExp(`^sfx/${name}-\\d+\\.ogg$`).test(source.buffer.path)), `${type} plays ${name}`));
  for (const source of made) source.onended();
}
ctx.currentTime += 1;
const cup = fired(() => audio.effect('cup')).made;
const rattles = cup.filter(source => source.buffer.path.startsWith('sfx/cup-rattle'));
assert.ok(cup.some(source => source.buffer.path.startsWith('sfx/cup-rim')) && cup.some(source => source.buffer.path.startsWith('sfx/cup-drop')), 'rim, then the recorded drop');
assert.ok(rattles.length >= 2 && rattles.length <= 4);
rattles.forEach((source, i) => { if (i) assert.ok(source.starts[0] - rattles[i - 1].starts[0] >= 0.07 - 1e-9, 'rattles are spaced'); });
assert.ok(cup.some(source => source.buffer.path.startsWith('sfx/impact-soft-light') && source.starts[0] > rattles.at(-1).starts[0]), 'settles after the last rattle');
const duckTargets = level => ctx.nodes.some(node => node.kind === 'gain' && node.gain.events.some(event => event[0] === 'target' && event[1] === level));
assert.ok(duckTargets(0.35), 'cup ducks the music');
for (const source of cup) source.onended();
const rattleHits = options => {
  ctx.currentTime += 1;
  const made = fired(() => audio.effect('cup', options)).made;
  made.forEach(source => source.onended());
  return made.filter(source => source.buffer.path.startsWith('sfx/cup-rattle')).length;
};
assert.ok(rattleHits({ speed: 0.2 }) <= 2, 'a slow ball rattles at most twice');
assert.ok(rattleHits({ speed: 4 }) >= 3, 'a fast ball rattles at least three times');

// Synthesized cues
for (const type of ['bumper', 'capture', 'lip', 'poof', 'fanfare', 'chime', 'low', 'best', 'turn']) {
  ctx.currentTime += 1;
  const from = ctx.nodes.length;
  assert.equal(audio.effect(type, { speed: 6, pan: -0.5, delay: 0.3 }), true, `${type} plays`);
  const made = ctx.nodes.slice(from).filter(node => (node.kind === 'osc' || node.kind === 'buffer') && node.starts[0] >= ctx.currentTime + 0.3);
  assert.ok(made.length > 0, `${type} creates delayed sources`);
}
assert.equal(audio.effect('nonsense'), false);

// Voice cap
endAll();
for (let i = 0; i < 30; i++) { ctx.currentTime += 0.05; audio.effect('impact', { speed: 3, surface: 'wood' }); }
assert.equal(audio.getState().activeEffects, 20, 'at most 20 simultaneous voices');
assert.ok(voices().filter(source => source.stops.length).length >= 10, 'the oldest voices were stolen');

// Rolling
assert.equal(audio.rolling(0.05, 'grass'), false);
assert.equal(rollLoops('soft').length, 0);
assert.equal(audio.rolling(3, 'grass'), true);
const soft = rollLoops('soft').at(-1);
const hard = rollLoops('hard').at(-1);
const target = (source, kind) => (kind === 'gain' ? down(source, 'gain').gain : kind === 'cutoff' ? down(source, 'filter').frequency : source.playbackRate).last('target')[1];
assert.ok(target(soft, 'gain') > 0 && target(hard, 'gain') === 0, 'grass uses the soft loop');
const slow = [target(soft, 'rate'), target(soft, 'gain'), target(soft, 'cutoff')];
assert.equal(audio.rolling(12, 'grass'), true);
assert.ok(target(soft, 'rate') > slow[0] && target(soft, 'gain') > slow[1] && target(soft, 'cutoff') > slow[2], 'speed raises rate, gain and cutoff');
assert.equal(audio.rolling(12, 'wood'), true);
assert.ok(target(hard, 'gain') > 0 && target(soft, 'gain') === 0, 'wood switches to the hard loop');
assert.equal(rollLoops('soft').length, 1, 'loops are reused while rolling');
assert.equal(audio.rolling(0, 'wood'), false);
assert.ok(soft.stops.length && hard.stops.length, 'rolling stops both loops');
assert.equal(audio.getState().rollingSpeed, 0);
assert.equal(audio.rolling(6, 'sand'), true);
assert.equal(rollLoops('soft').length, 2, 'rolling restarts with fresh loops');

// Ambience, UI sounds, win jingle
audio.setAmbient('moon');
assert.equal(audio.getState().ambient, 'moon');
assert.equal(oscillators(55).length, 1);
assert.equal(oscillators(55)[0].starts.length, 1);
ctx.currentTime += 1;
const oscillatorsBefore = ctx.nodes.filter(node => node.kind === 'osc').length;
assert.equal(audio.ui('start'), true);
const blips = ctx.nodes.filter(node => node.kind === 'osc').slice(oscillatorsBefore);
assert.deepEqual(blips.map(node => node.frequency.events[0][1]), [660, 990]);
assert.ok(blips.every(node => node.starts.length === 1));
assert.equal(audio.ui('click'), false, 'UI sounds are throttled');
ctx.currentTime += 1;
const win = fired(() => audio.effect('win')).made;
assert.equal(win[0].buffer.path, 'sfx/win-moon-1.ogg');
assert.ok(duckTargets(0.25), 'win ducks the music');
audio.setMusic('menu');
await until(() => musicSources().length === 5, 'menu music');
ctx.currentTime += 5;
assert.equal(fired(() => audio.effect('win')).made[0].buffer.path, 'sfx/win-moon-1.ogg', 'the win jingle keeps the last world');

// Pause and resume
ctx.currentTime = 100;
const resumesBeforePause = ctx.calls.resume;
const heldPosition = audio.getState().position;
const master = ctx.nodes.find(node => node.kind === 'gain' && node.out.includes(limiter));
let masterEventsAtSuspend = null;
const realSuspend = ctx.suspend.bind(ctx);
ctx.suspend = () => { masterEventsAtSuspend = [...master.gain.events]; return realSuspend(); };
assert.equal(audio.pause(), heldPosition);
await until(() => ctx.calls.suspend === 1, 'suspend');
assert.deepEqual(masterEventsAtSuspend.at(-1).slice(0, 2), ['target', 0], 'the master is faded to silence before the context suspends');
assert.ok(liveVoices().every(source => source.stops.length), 'pause stops every voice');
assert.ok(rollLoops('soft').every(source => source.stops.length) && rollLoops('hard').every(source => source.stops.length), 'pause stops the rolling loops');
assert.ok(oscillators(55)[0].stops.length && oscillators(55)[0].disconnects > 0, 'pause tears the ambience down');
assert.equal(audio.effect('strike', { speed: 5 }), false);
assert.equal(audio.rolling(5, 'grass'), false);
assert.equal(audio.ui('click'), false);
ctx.currentTime = 130;
assert.equal(audio.getState().position, heldPosition, 'position is frozen while paused');
assert.equal(audio.getState().playing, false);
assert.equal(await audio.resume(), true);
assert.equal(ctx.calls.resume, resumesBeforePause + 1, 'resume wakes the context');
assert.equal(audio.getState().paused, false);
assert.equal(oscillators(55).length, 2, 'ambience restarts after resume');
assert.equal(audio.setEffectsVolume(0), 0);
await until(() => oscillators(55)[1].stops.length, 'ambience fade-out');
assert.equal(audio.effect('strike'), false);
audio.setEffectsVolume(0.5);
assert.equal(oscillators(55).length, 3);
assert.equal(audio.setMusicVolume(2), 1);
audio.setMusicVolume(0.2);

// Effects never start an unlock; while a gesture's unlock is in flight only the latest one waits
const late = make(3);
const contextsBefore = FakeContext.instances.length;
assert.equal(late.audio.effect('strike', { speed: 6 }), false, 'an effect before any unlock starts nothing');
assert.equal(FakeContext.instances.length, contextsBefore);
const lateUnlock = late.audio.unlock();
for (const [type, options] of [['splash', { speed: 3 }], ['boost', { speed: 5 }], ['teleport', {}]]) assert.equal(late.audio.effect(type, options), true);
assert.equal(await lateUnlock, true);
const lateContext = FakeContext.instances.at(-1);
const lateVoices = () => lateContext.sources.filter(source => !source.loop && pathOf(source).startsWith('sfx/'));
await until(() => lateVoices().length > 0, 'waiting effect');
await settle();
assert.deepEqual(lateVoices().map(source => pathOf(source).replace(/-\d\.ogg$/, '')), ['sfx/teleport'], 'only the latest waiting effect plays');
late.audio.dispose();

// Failing samples are reported once per kind
const originalFetch = globalThis.fetch;
globalThis.fetch = (url, init) => {
  if (String(url).endsWith('/sfx/strike-1.ogg')) return Promise.resolve({ ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(600 * 1024) });
  if (String(url).endsWith('/sfx/cup-rim-1.ogg')) return Promise.resolve({ ok: false, status: 404 });
  return originalFetch(url, init);
};
const flaky = make(4);
assert.equal(await flaky.audio.unlock(), true);
await until(() => flaky.audio.getState().samples.loaded + flaky.audio.getState().samples.failed === sampleCount, 'flaky samples');
assert.deepEqual(flaky.audio.getState().samples, { loaded: sampleCount - 2, failed: 2 });
assert.equal(flaky.errors.length, 1, 'sample failures are reported once');
flaky.audio.dispose();
const manifestResponse = await fakeFetch('/versioned/3d/minigolf/audio/manifest.json');
let finishManifest;
const holdManifest = () => {
  finishManifest = undefined;
  globalThis.fetch = (url, init) => String(url).endsWith('manifest.json') ? new Promise(resolve => { finishManifest = () => resolve(manifestResponse); }) : originalFetch(url, init);
};
globalThis.fetch = originalFetch;

// A waiting effect is dropped when the unlock takes longer than a second
holdManifest();
const stale = make(7);
const staleUnlock = stale.audio.unlock();
await until(() => finishManifest, 'stale manifest request');
assert.equal(stale.audio.effect('teleport'), true);
const realNow = Date.now;
Date.now = () => realNow() + 1500;
finishManifest();
assert.equal(await staleUnlock, true);
await until(() => stale.audio.getState().samples.loaded === sampleCount, 'stale samples');
await settle();
Date.now = realNow;
assert.equal(FakeContext.instances.at(-1).sources.filter(source => !source.loop && pathOf(source).startsWith('sfx/')).length, 0, 'a stale waiting effect is not played');
stale.audio.dispose();
globalThis.fetch = originalFetch;

// Reverb swaps fade the old tail out; rapid music switches keep one playing and one fading track
const rapid = make(8);
assert.equal(await rapid.audio.unlock(), true);
const rapidContext = FakeContext.instances.at(-1);
const rapidMusic = () => rapidContext.sources.filter(source => source.loop && pathOf(source).startsWith('music/'));
const rapidVerbs = () => rapidContext.nodes.filter(node => node.kind === 'convolver');
await until(() => rapidMusic().length === 1, 'rapid menu');
const [firstVerb] = rapidVerbs();
const firstOut = firstVerb.out[0];
let outAtDisconnect;
const realDisconnect = firstVerb.disconnect.bind(firstVerb);
firstVerb.disconnect = () => { outAtDisconnect = firstOut.gain.last('target'); realDisconnect(); };
rapidContext.currentTime = 10;
rapid.audio.setMusic('pirate');
await until(() => rapidMusic().length === 2, 'rapid pirate');
await until(() => outAtDisconnect, 'old reverb disconnect');
assert.deepEqual(outAtDisconnect, ['target', 0, 10, 0.05], 'the old reverb output is faded to silence before it is disconnected');
assert.ok(firstOut.disconnects > 0);
for (const [i, world] of ['temple', 'moon'].entries()) {
  rapidContext.currentTime = 10.5 + i * 0.5;
  rapid.audio.setMusic(world);
  await until(() => rapidMusic().length === i + 3, `rapid ${world}`);
}
assert.equal(rapidVerbs().length, 4);
assert.ok(rapidVerbs().filter(node => !node.disconnects).length <= 2, 'at most the current and one retiring convolver stay connected');
const audible = rapidMusic().filter(source => source.stops.length === 0 || source.stops.at(-1) > rapidContext.currentTime + 0.06);
assert.equal(audible.length, 2, 'only the playing and one fading track stay alive');
assert.ok(new Set(audible.map(source => source.buffer)).size <= 2);
const cutOff = rapidMusic()[1];
assert.ok(cutOff.stops.at(-1) <= rapidContext.currentTime + 0.05 + 1e-9, 'a track already fading is cut off quickly');
assert.deepEqual(down(cutOff, 'gain').gain.last('target'), ['target', 0, 11, 0.01]);
rapid.audio.dispose();

// The volcano world: generated music track, ambience and its own win jingle
const ember = make(9);
assert.equal(await ember.audio.unlock(), true);
const emberContext = FakeContext.instances.at(-1);
const emberMusic = () => emberContext.sources.filter(source => source.loop && pathOf(source).startsWith('music/'));
await until(() => emberMusic().length === 1, 'ember menu music');
ember.audio.setMusic('volcano');
await until(() => emberMusic().length === 2, 'volcano music');
assert.equal(emberMusic()[1].buffer.path, 'music/volcano.ogg');
assert.deepEqual(ember.tracks.at(-1), { id: 'volcano', title: 'Ember Caldera', author: 'ElevenLabs' });
assert.equal(ember.audio.setAmbient('volcano'), 'volcano');
await until(() => ember.audio.getState().samples.loaded + ember.audio.getState().samples.failed === sampleCount, 'volcano samples');
assert.deepEqual(ember.audio.getState().samples, { loaded: sampleCount, failed: 0 });
emberContext.currentTime += 1;
assert.equal(ember.audio.effect('win'), true);
assert.equal(emberContext.sources.filter(source => !source.loop && pathOf(source).startsWith('sfx/')).at(-1).buffer.path, 'sfx/win-volcano-1.ogg');
assert.equal(ember.errors.length, 0);
ember.audio.dispose();

// The frost world: generated music track, ambience and its own win jingle
const glacier = make(10);
assert.equal(await glacier.audio.unlock(), true);
const glacierContext = FakeContext.instances.at(-1);
const glacierMusic = () => glacierContext.sources.filter(source => source.loop && pathOf(source).startsWith('music/'));
await until(() => glacierMusic().length === 1, 'glacier menu music');
glacier.audio.setMusic('frost');
await until(() => glacierMusic().length === 2, 'frost music');
assert.equal(glacierMusic()[1].buffer.path, 'music/frost.ogg');
assert.deepEqual(glacier.tracks.at(-1), { id: 'frost', title: 'Glacier Crown', author: 'ElevenLabs' });
assert.equal(glacier.audio.setAmbient('frost'), 'frost');
await until(() => glacier.audio.getState().samples.loaded + glacier.audio.getState().samples.failed === sampleCount, 'frost samples');
assert.deepEqual(glacier.audio.getState().samples, { loaded: sampleCount, failed: 0 });
glacierContext.currentTime += 1;
assert.equal(glacier.audio.effect('win'), true);
assert.equal(glacierContext.sources.filter(source => !source.loop && pathOf(source).startsWith('sfx/')).at(-1).buffer.path, 'sfx/win-frost-1.ogg');
assert.equal(glacier.errors.length, 0);
glacier.audio.dispose();

// The mars world: generated music track, ambience and its own win jingle
const tharsis = make(11);
assert.equal(await tharsis.audio.unlock(), true);
const tharsisContext = FakeContext.instances.at(-1);
const tharsisMusic = () => tharsisContext.sources.filter(source => source.loop && pathOf(source).startsWith('music/'));
await until(() => tharsisMusic().length === 1, 'tharsis menu music');
tharsis.audio.setMusic('mars');
await until(() => tharsisMusic().length === 2, 'mars music');
assert.equal(tharsisMusic()[1].buffer.path, 'music/mars.ogg');
assert.deepEqual(tharsis.tracks.at(-1), { id: 'mars', title: 'Tharsis Drive', author: 'ElevenLabs' });
assert.equal(tharsis.audio.setAmbient('mars'), 'mars');
await until(() => tharsis.audio.getState().samples.loaded + tharsis.audio.getState().samples.failed === sampleCount, 'mars samples');
assert.deepEqual(tharsis.audio.getState().samples, { loaded: sampleCount, failed: 0 });
tharsisContext.currentTime += 1;
assert.equal(tharsis.audio.effect('win'), true);
assert.equal(tharsisContext.sources.filter(source => !source.loop && pathOf(source).startsWith('sfx/')).at(-1).buffer.path, 'sfx/win-mars-1.ogg');
assert.equal(tharsis.errors.length, 0);
tharsis.audio.dispose();
// ---- Recorded effects added in the audio pack v2 ----
const fx = make(12);
assert.equal(await fx.audio.unlock(), true);
const fxContext = FakeContext.instances.at(-1);
await until(() => fx.audio.getState().samples.loaded === sampleCount, 'fx samples');
const shots = () => fxContext.sources.filter(source => !source.loop && pathOf(source).startsWith('sfx/'));
const play = (type, options, advance = 10) => {
  fxContext.currentTime += advance;
  const before = shots().length;
  return { result: fx.audio.effect(type, options), made: shots().slice(before) };
};
const groupOf = source => pathOf(source).replace(/^sfx\/|-\d+\.ogg$/g, '');
const stopAll = () => shots().filter(source => !source.disconnects).forEach(source => source.onended());

const strikeGain = [];
for (const [options, expected] of [[{ speed: 1.2 }, 'strike-soft'], [{ speed: 6 }, 'strike'], [{ speed: 12 }, 'strike-firm']]) {
  const { made } = play('strike', options);
  assert.deepEqual(made.map(groupOf), [expected], JSON.stringify(options));
  strikeGain.push(gainOf(made[0]));
}
assert.ok(strikeGain[2] > strikeGain[0], 'speed scales the level');
const delayed = play('strike', { speed: 6, delay: 0.06 }).made[0];
assert.ok(Math.abs(delayed.starts[0] - fxContext.currentTime - 0.06) < 1e-9, 'the strike honours its delay');
stopAll();

// One crowd at a time
const cheer = play('crowd', { mood: 'cheer', level: 1 });
assert.deepEqual(cheer.made.map(groupOf), ['crowd-cheer']);
assert.equal(cheer.made[0].stops.length, 0);
const aww = play('crowd', { mood: 'aww', level: 0.5 }, 0.5);
assert.deepEqual(aww.made.map(groupOf), ['crowd-aww']);
assert.ok(cheer.made[0].stops.at(-1) <= fxContext.currentTime + 0.35 + 1e-9, 'a new crowd fades the old one');
assert.equal(fx.audio.getState().activeEffects, 1);
assert.deepEqual(play('crowd', { mood: 'applause' }).made.map(groupOf), ['crowd-applause']);
assert.deepEqual(play('crowd', { mood: 'gasp' }).made.map(groupOf), ['crowd-gasp']);
for (const options of [{ mood: 'boo' }, { mood: 'constructor' }, { mood: 'cheer', level: 0 }, {}]) assert.equal(play('crowd', options).result, false, JSON.stringify(options));
const lastCrowd = shots().filter(source => groupOf(source) === 'crowd-gasp').at(-1);
fx.audio.setEffectsVolume(0);
assert.ok(lastCrowd.stops.length, 'effects volume 0 stops the crowd');
fx.audio.setEffectsVolume(0.65);
stopAll();

// At most four fireworks, with an optional whistle before a delayed burst
fxContext.currentTime += 10;
const bursts = [0, 1, 2, 3, 4].map(i => play('firework', { pan: i / 4, delay: i * 0.2 }, 0));
assert.deepEqual(bursts.map(item => item.result), [true, true, true, true, false]);
assert.equal(bursts.flatMap(item => item.made).filter(source => groupOf(source) === 'rocket').length, 0, 'no room for a whistle');
stopAll();
const whistled = play('firework', { delay: 2 }).made;
assert.deepEqual(whistled.map(groupOf), ['firework', 'rocket']);
assert.ok(whistled[0].starts[0] - whistled[1].starts[0] > 0.8, 'the whistle rises before the burst');
assert.deepEqual(play('firework', { delay: 2, whistle: false }).made.map(groupOf), ['firework']);
stopAll();

for (const [type, expected] of [['slowmo', ['slowmo', 'slowmo-sub']], ['whoosh', ['whoosh']], ['flag', ['flag']], ['lava', ['lava']], ['ice', ['ice']]]) {
  const { result, made } = play(type, { level: 0.8, pan: 0.3 });
  assert.equal(result, true, type);
  assert.deepEqual(made.map(groupOf), expected, type);
}
stopAll();

// Hole-in-one: win.ace instead of the world jingle, started once
const ace = play('win', { ace: true });
assert.deepEqual(ace.made.map(groupOf), ['win-ace']);
assert.equal(rateOf(ace.made[0]), 1, 'jingles are not detuned');
assert.deepEqual(play('fanfare', { delay: 0.35 }, 0.1).made, [], 'the fanfare cue does not start it twice');
assert.deepEqual(play('win', {}, 3).made, [], 'the world jingle does not cut the ace jingle off');
assert.equal(ace.made[0].stops.length, 0);
stopAll();
assert.deepEqual(play('fanfare', {}).made.map(groupOf), ['win-ace'], 'the game cues a hole-in-one as fanfare');
stopAll();
assert.deepEqual(play('win', {}).made.map(groupOf), ['win-pirate']);
fx.audio.dispose();

// ---- Every call of minigolf-game.js, with exactly its options, plays a sound ----
const game = make(15);
assert.equal(await game.audio.unlock(), true);
const gameContext = FakeContext.instances.at(-1);
await until(() => game.audio.getState().samples.loaded === sampleCount, 'game samples');
const pan = 0.2;
const calls = [
  ['strike', { speed: 0.6, pan, delay: 0.06 }], ['strike', { speed: 6, pan, delay: 0.06 }], ['strike', { speed: 12, pan, delay: 0 }],
  ['impact', { speed: 5, surface: 'wood', pan }], ['boost', { speed: 8, pan }], ['teleport', { pan }], ['cannon', { pan }], ['capture', { pan }],
  ['bumper', { speed: 6, pan }], ['splash', { speed: 3, pan }], ['lava', { speed: 3, pan }], ['ice', { speed: 3, pan }], ['poof', { pan }],
  ['cup', { speed: 2, pan }], ['crowd', { mood: 'cheer', level: 1 }], ['crowd', { mood: 'cheer', level: 0.7 }], ['crowd', { mood: 'applause', level: 0.5 }],
  ['crowd', { mood: 'aww', level: 0.5 }], ['crowd', { mood: 'gasp', level: 0.6 }], ['flag', { pan }], ['fanfare', { delay: 0.35 }], ['chime', { delay: 0.35 }],
  ['low', { delay: 0.35 }], ['lip', { pan }], ['best', { delay: 0.9 }], ['turn', { delay: 0.25 }], ['whoosh', { delay: 0.8 }], ['whoosh', { delay: 0 }],
  ['firework', { pan, delay: 0 }], ['firework', { pan: undefined, delay: 0 }], ['slowmo', undefined], ['win', { speed: 1 }]
];
for (const [type, options] of calls) {
  // Ten seconds apart: every earlier voice has ended and no cooldown is left.
  gameContext.sources.filter(source => !source.loop && source.onended && !source.disconnects).forEach(source => source.onended());
  gameContext.currentTime += 10;
  const from = gameContext.nodes.length;
  assert.equal(options === undefined ? game.audio.effect(type) : game.audio.effect(type, options), true, `${type} ${JSON.stringify(options)} plays`);
  const started = gameContext.nodes.slice(from).filter(node => node.starts?.length);
  assert.ok(started.length > 0, `${type} starts a source`);
  if (options?.delay && ['strike', 'whoosh', 'firework', 'fanfare'].includes(type)) {
    assert.ok(started.every(node => node.starts[0] >= gameContext.currentTime + options.delay - 1e-9), `${type} honours its delay`);
  }
}
const delayedFirework = (() => {
  gameContext.currentTime += 10;
  const from = gameContext.nodes.length;
  game.audio.effect('firework', { pan, delay: 0.5 });
  return gameContext.nodes.slice(from).filter(node => node.starts?.length);
})();
assert.ok(Math.abs(delayedFirework[0].starts[0] - gameContext.currentTime - 0.5) < 1e-9, 'firework honours its delay');
assert.equal(game.errors.length, 0);
game.audio.dispose();

// Trimmed takes play quieter than their siblings; no trim ever boosts.
assert.ok(Object.values(manifest.trim).every(db => db < 0));

// ---- Recorded ambience: on demand, faded, released with the world ----
const air = make(13);
assert.equal(await air.audio.unlock(), true);
const airContext = FakeContext.instances.at(-1);
const bedSources = () => airContext.sources.filter(source => source.loop && pathOf(source).startsWith('sfx/ambience-'));
const bedRequests = world => requests.filter(item => item.url.endsWith(`/sfx/ambience-${world}-1.ogg`)).length;
await until(() => air.audio.getState().samples.loaded === sampleCount, 'ambience samples');
assert.equal(bedSources().length, 0);
const pirateRequests = bedRequests('pirate');
air.audio.setAmbient('pirate');
await until(() => bedSources().length === 1, 'pirate bed');
assert.equal(bedRequests('pirate'), pirateRequests + 1);
assert.equal(bedRequests('temple'), 0, 'other worlds are not loaded');
const pirateBed = bedSources()[0];
const rise = down(pirateBed, 'gain').gain.last('ramp');
assert.ok(rise[1] > 0 && rise[1] < 0.3 && Math.abs(rise[2] - airContext.currentTime - 1.5) < 1e-9, 'fades in over 1.5 s');
const synthBedMuted = () => airContext.nodes.some(node => node.kind === 'gain' && node.gain.events.some(event => event[0] === 'ramp' && event[1] === 0 && Math.abs(event[2] - airContext.currentTime - 1.5) < 1e-9));
assert.ok(synthBedMuted(), 'the synthesized wave noise steps back');
airContext.currentTime = 5;
air.audio.setAmbient('temple');
assert.ok(Math.abs(pirateBed.stops.at(-1) - 5.65) < 1e-9, 'fades out over 0.6 s');
await until(() => bedSources().length === 2, 'temple bed');
air.audio.setEffectsVolume(0);
assert.ok(bedSources()[1].stops.length, 'effects volume 0 stops the bed');
air.audio.setEffectsVolume(0.65);
await until(() => bedSources().length === 3, 'temple bed again');
assert.equal(bedRequests('temple'), 1, 'the decoded bed of the current world is kept');
air.audio.pause();
await until(() => bedSources()[2].stops.length, 'pause stops the bed');
await air.audio.resume();
await until(() => bedSources().length === 4, 'bed after resume');
air.audio.setAmbient('moon');
air.audio.setAmbient('temple');
await until(() => bedSources().length === 5, 'temple bed reloaded');
assert.equal(bedRequests('temple'), 2, 'leaving the world released the bed');
assert.equal(air.errors.length, 0);
air.audio.dispose();
assert.ok(bedSources()[4].stops.length);

// ---- A bed or an optional group that fails to load is silent and unreported ----
globalThis.fetch = (url, init) => /\/sfx\/(ambience-|crowd-|win-ace)/.test(String(url)) ? Promise.resolve({ ok: false, status: 404 }) : originalFetch(url, init);
const bare = make(14);
assert.equal(await bare.audio.unlock(), true);
const bareContext = FakeContext.instances.at(-1);
await until(() => { const { loaded, failed } = bare.audio.getState().samples; return loaded + failed === sampleCount; }, 'bare samples');
bare.audio.setAmbient('mars');
await settle();
assert.equal(bareContext.sources.filter(source => source.loop && pathOf(source).startsWith('sfx/ambience-')).length, 0);
assert.ok(!bareContext.nodes.some(node => node.kind === 'gain' && node.gain.events.some(event => event[0] === 'ramp' && event[1] === 0)), 'the synthesized ambience stays as it was');
assert.equal(bare.audio.effect('crowd', { mood: 'cheer' }), false);
const fallbackFrom = bareContext.sources.length;
bareContext.currentTime += 1;
assert.equal(bare.audio.effect('fanfare'), true, 'the synthesized fanfare covers a missing ace jingle');
assert.ok(bareContext.sources.length === fallbackFrom && bareContext.nodes.some(node => node.kind === 'osc' && node.frequency.events.some(event => event[1] === 1047)));
assert.equal(bare.errors.length, 0, 'optional sounds never report');
bare.audio.dispose();
globalThis.fetch = originalFetch;

// ---- Licence rules of --check, on a scratch copy of the pack ----
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'aurago-minigolf-audio-test-'));
try {
  for (const item of ['scripts/build-minigolf-audio.mjs', 'assets/minigolf/audio', 'ui/3d/minigolf/audio']) fs.cpSync(path.join(root, item), path.join(scratch, item), { recursive: true });
  const recipeFile = path.join(scratch, 'assets/minigolf/audio/sources.json');
  const original = JSON.parse(fs.readFileSync(recipeFile, 'utf8'));
  const run = change => {
    const recipe = structuredClone(original);
    change?.(recipe.sources.find(source => source.license === 'elevenlabs-plan'));
    fs.writeFileSync(recipeFile, JSON.stringify(recipe));
    return spawnSync(process.execPath, [path.join(scratch, 'scripts/build-minigolf-audio.mjs'), '--check'], { encoding: 'utf8' });
  };
  const clean = run();
  assert.equal(clean.status, 0, clean.stderr);
  for (const [change, message] of [
    [source => { source.license = 'unverified'; }, /license must be CC0-1.0 or elevenlabs-plan/],
    [source => { source.license = 'CC-BY-4.0'; }, /license must be CC0-1.0 or elevenlabs-plan/],
    [source => { delete source.origin; }, /needs an origin/],
    [source => { delete source.generation; }, /needs its generation id/],
    [source => { source.download = 'https://example.invalid/x'; }, /no page or download link/],
    [source => { source.sha256 = 'x'; }, /sha256 must be a hex digest/]
  ]) {
    const result = run(change);
    assert.equal(result.status, 1);
    assert.match(result.stderr, message);
  }
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
}

// Disposal
audio.dispose();
assert.equal(ctx.state, 'closed');
assert.equal(ctx.calls.close, 1);
assert.equal(await audio.unlock(), false);
assert.equal(await audio.resume(), false);
assert.equal(audio.nextTrack(), false);
assert.equal(audio.effect('win'), false);
assert.equal(audio.getState().disposed, true);
audio.dispose();
assert.equal(ctx.calls.close, 1, 'dispose is idempotent');

// Disposal while the manifest is still loading starts nothing
holdManifest();
const fenced = make(5);
const pending = fenced.audio.unlock();
await until(() => finishManifest, 'manifest request');
fenced.audio.dispose();
finishManifest();
assert.equal(await pending, false);
const fencedContext = FakeContext.instances.at(-1);
assert.equal(fencedContext.sources.length, 0, 'a late manifest starts no sound');
assert.equal(fencedContext.calls.close, 1);
globalThis.fetch = originalFetch;

console.log('Minigolf audio pack, engine, synthesis, music crossfade, effects, pause and disposal checks passed.');
