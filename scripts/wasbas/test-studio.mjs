// Offline format fixtures and a controlled SpeechSynthesis implementation.
// Real Web Audio and the sandboxed HTML exports run in TestWasBasMusicBrowser.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const asset = path => new Uint8Array(readFileSync(new URL('../../internal/wasbas/examples/' + path, import.meta.url)));
const bytes = s => new TextEncoder().encode(s);
const R = globalThis.WasBasRuntime = {
  modules: {},
  defineImport(host, mod, name, sig, fn) { host.imports[mod][name] = fn; },
};
await import('../../ui/js/vendor/wasbas/bfxr.iife.js');
await import('../../ui/js/vendor/wasbas/openmpt.iife.js');
for (const name of ['synth-dsp', 'synth', 'midi', 'mod', 'bfxr', 'speech']) {
  await import('../../ui/js/wasbas/runtime/' + name + '.js');
}

// One quarter note at 120 BPM. The second message reuses note-on with velocity zero.
const smf = Uint8Array.of(...bytes('MThd'), 0, 0, 0, 6, 0, 0, 0, 1, 0, 96,
  ...bytes('MTrk'), 0, 0, 0, 11, 0, 144, 60, 110, 96, 60, 0, 0, 255, 47, 0);
const first = R.parseMidi(smf);
assert.equal(first.duration, 0.5);
assert.deepEqual(first.events.map(e => [e.time, e.status, e.a, e.b]), [[0, 144, 60, 110], [0.5, 144, 60, 0]]);
assert.equal(R.parseMidi(smf.with(12, 231).with(13, 4)).duration, 0.96);
for (const broken of [smf.subarray(0, -1), smf.with(9, 2), smf.with(23, 60), smf.with(24, 255),
  smf.with(13, 0), smf.with(12, 255), smf.with(21, 100)]) assert.throws(() => R.parseMidi(broken));
const score = R.parseMidi(asset('nighttrain/assets/night-train.mid'));
assert.ok(Math.abs(score.duration - (32 * 0.6 + 32 * 60 / 110)) < 0.001);
assert.ok(score.events.some(e => e.status === 153));
const song = await R.decodeMod(asset('coppertide/assets/copper-bars.mod'));
assert.ok(Math.abs(song.duration - 61.44) < 0.01);
const periapsis = await R.decodeMod(asset('phaserift/assets/periapsis.mod'));
// Twelve patterns of four 4/4 bars at 120 BPM. Allow tracker sample rounding.
assert.ok(Math.abs(periapsis.duration - 96) < 0.01);
await assert.rejects(() => R.decodeMod(smf));
await assert.rejects(() => R.decodeMod(new Uint8Array(4096)));

const { parse, samples, presets } = R.bfxr;
const patch = parse(asset('arcadefx/assets/comet.bfxr'));
const compact = 'Bfxr~Comet~' + Object.keys(patch).sort().map(k => patch[k]).join('~');
for (const input of [compact, 'https://www.bfxr.net/?sfx=' + encodeURIComponent(compact)]) {
  assert.deepEqual(parse(bytes(input)), patch);
}
assert.equal(Object.keys(presets).length, 12);
for (const settings of [...Object.values(presets), ...Array.from({ length: 12 }, (_, waveType) => ({ ...patch, waveType }))]) {
  const pcm = samples(settings);
  assert.ok(pcm.every(Number.isFinite) && pcm.some(v => Math.abs(v) > 0.01));
}
for (const input of ['{}', 'Bfxr~partial', '{"params":{"masterVolume":2}}', '{"waveType":-1}', '{"waveType":1.5}',
  '{"synth_type":"Other","params":{"waveType":1}}', '{"attackTime":"1"}', ' '.repeat(65537)]) {
  assert.throws(() => samples(parse(bytes(input))));
}

const host = { imports: {}, writeStr: s => s };
const lines = [];
let local = [], cancelled = 0, session;
const speech = globalThis.speechSynthesis = Object.assign(new EventTarget(), {
  getVoices: () => [{ name: 'Cloud', lang: 'de-DE', localService: false, default: true }, ...local],
  speak: line => lines.push(line),
  cancel() { cancelled++; },
});
globalThis.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
R.modules.speech(host, { audioDevice: { session(owner) { session = owner; } } });
const api = host.imports.wb_speech;
assert.equal(api.speech_voice(0), '');
assert.equal(api.speak('Hello', 'de-DE', 1.2, 0.8, 0.6), 0);
assert.equal(api.speaking(), -1);
assert.equal(lines.length, 0);
local = [
  { name: 'Guide', lang: 'en-US', localService: true, default: true },
  { name: 'Test_DE', lang: 'de-AT', localService: true },
];
speech.dispatchEvent(new Event('voiceschanged'));
assert.equal(lines[0].voice, local[1]);
assert.deepEqual([lines[0].rate, lines[0].pitch, lines[0].volume], [1.2, 0.8, 0.6]);
assert.equal(api.speech_voice(1), 'Test_DE');
assert.equal(api.speech_voice(2), '');
api.speak('Second', 'Test_DE', 1, 1, 1);
assert.equal(lines.length, 1);
lines[0].onend();
assert.equal(lines[1].voice, local[1]);
lines[1].onerror();
assert.equal(api.speaking(), 0);
assert.equal(api.speak('x'.repeat(2049), '', 1, 1, 1), 5);
for (let i = 0; i < 30; i++) api.speak(String(i), '', 1, 1, 1);
for (let i = 2; i < 19; i++) lines[i].onend();
assert.equal(lines.length, 19);
assert.equal(api.speaking(), 0);
api.speak('Stop', '', 1, 1, 1);
api.stop_speech();
assert.equal(cancelled, 1);
api.speak('Restart', '', 1, 1, 1);
lines[19].onend();
assert.equal(api.speaking(), -1);
session.dispose();
assert.equal(cancelled, 2);
assert.equal(api.speaking(), 0);
console.log('wasbas studio: MIDI timing, MOD, Bfxr DSP and local speech OK');
