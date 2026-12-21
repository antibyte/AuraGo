// Unit tests for the WasBas narrator (speech P2b): tts.js with fake Workers and a fake audio device. They cover the
// worker protocol of spec 4.5 and the playback of spec 4.6: boot order, queue order, SpeechSound priority, stop, lead
// and underrun pause, level timing, restart and error 95 after three aborts. No engine and no model file is needed.
// Run: node scripts/wasbas/test-tts-unit.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { loadRuntime, RUNTIME_DIR } from './node-host.mjs';

const R = loadRuntime();
const ttsFile = path.join(RUNTIME_DIR, 'tts.js');
vm.runInThisContext(readFileSync(ttsFile, 'utf8'), { filename: ttsFile });
R.loadedScripts.add('runtime/tts.js');

const checks = [];
function check(name, fn) {
  checks.push({ name, fn });
}

// A fake Worker records what tts.js posts and lets the test answer as tts-worker.js would.
class FakeWorker {
  constructor(url) {
    this.url = url;
    this.posted = [];
    this.terminated = false;
    FakeWorker.all.push(this);
  }
  postMessage(msg) {
    this.posted.push(msg);
  }
  terminate() {
    this.terminated = true;
  }
  emit(data) {
    this.onmessage({ data });
  }
}
FakeWorker.all = [];
globalThis.Worker = FakeWorker;
globalThis.MessageChannel = class {
  constructor() {
    this.port1 = { name: 'port1' };
    this.port2 = { name: 'port2' };
  }
};
const blobs = [];
URL.createObjectURL = (blob) => {
  blobs.push(blob);
  return 'blob:fake/' + blobs.length;
};
URL.revokeObjectURL = () => {};

// moduleBytes builds a wasm module that imports wb_tts functions, enough for WebAssembly.Module.imports.
function moduleBytes(names) {
  const enc = new TextEncoder();
  const str = (s) => [s.length, ...enc.encode(s)];
  const entries = names.flatMap((n) => [...str('wb_tts'), ...str(n), 0, 0]);
  const imports = [names.length, ...entries];
  return Uint8Array.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, 1, 4, 1, 0x60, 0, 0, 2, imports.length, ...imports]);
}
const SPEECH_MODULE = new WebAssembly.Module(moduleBytes(['narrate']));
const SCRIPT_BASE = 'https://host.example/js/wasbas/runtime/';
const VOICES = [{ name: 'Zoey', language: 'en' }, { name: 'Lea', language: 'de' }];

const near = (got, want, what) => assert.ok(Math.abs(got - want) < 1e-6, (what || 'value') + ' ' + got + ', want ' + want);
const ev = (e) => e[0] + ' ' + e.slice(1).map((x) => +x.toFixed(6)).join(' ');
const frames = (n, level = 0.5) => ({ pcm: new Float32Array(n * 1920), levels: new Float32Array(n * 4).fill(level) });

function fakeParam() {
  const p = { value: 0, events: [] };
  for (const name of ['setValueAtTime', 'linearRampToValueAtTime', 'cancelScheduledValues']) {
    p[name] = (...args) => p.events.push([name, ...args]);
  }
  return p;
}
// fakeAudio is the audio device of audio.js as tts.js uses it: graph(), session() and start() for host.snd.wake.
function fakeAudio() {
  const ctx = {
    currentTime: 0,
    outputLatency: 0,
    sources: [],
    gains: [],
    createGain() {
      const g = { gain: fakeParam(), connect() {}, disconnect() {} };
      ctx.gains.push(g);
      return g;
    },
    createBufferSource() {
      const s = { buffer: null, at: -1, stopAt: -1, connect() {}, disconnect() {}, start(t) { s.at = t; }, stop(t) { s.stopAt = t === undefined ? 0 : t; } };
      ctx.sources.push(s);
      return s;
    },
    createBuffer(channels, length, rate) {
      return { length, sampleRate: rate, duration: length / rate, data: null, copyToChannel(a) { this.data = a; } };
    },
  };
  const dev = { ctx, owners: [], started: 0, graph: () => ({ ctx, bus: {}, master: {} }), session(o) { dev.owners.push(o); }, start() { dev.started++; } };
  return dev;
}

// newTts creates a host with tts.js in worker mode. Strings cross the import boundary as table indexes.
function newTts() {
  const sent = [];
  const table = [''];
  const dev = fakeAudio();
  const host = R.createHost({ wasmModule: SPEECH_MODULE, device: (msg) => sent.push(msg), scriptBase: SCRIPT_BASE, audioDevice: dev });
  host.readStr = (p) => table[p];
  host.writeStr = (v) => String(v).length;
  const imp = host.imports.wb_tts;
  const S = (text) => {
    table.push(text);
    return table.length - 1;
  };
  const suspend = () => {
    const request = host.pending;
    host.pending = null;
    const got = [];
    host.awaiters.tts(request, (v) => got.push({ v, i32: host.result.i32, error: host.result.error }));
    return got;
  };
  return {
    host,
    imp,
    sent,
    ctx: dev.ctx,
    narrate: (text, voice = '', lang = '') => imp.narrate(S(text), 1, S(voice), 1, S(lang), 1),
    sound(text, voice = '', lang = '') {
      assert.equal(imp.sound(S(text), 1, S(voice), 1, S(lang), 1, 7), 1);
      return suspend();
    },
    waitReady() {
      assert.equal(imp.ready_wait(), 1);
      return suspend();
    },
    message: (m) => host.ttsDev.message(m),
    a: () => FakeWorker.all.at(-2),
    b: () => FakeWorker.all.at(-1),
    status: () => sent.filter((m) => m.type === 'wb:tts-status').map((m) => m.state + (m.busy ? '!' : '') + (m.reason ? ':' + m.reason : '')),
  };
}

// boot sends what the parent sends (voices, engine, model) and answers as both workers do after loading.
function boot(t) {
  t.message({ type: 'wb:tts-voices', voices: VOICES, files: [new ArrayBuffer(8), new ArrayBuffer(8)] });
  t.message({ type: 'wb:tts-engine', wasm: new ArrayBuffer(16), variant: 'relaxed' });
  t.message({ type: 'wb:tts-model', weights: new ArrayBuffer(32), tokenizer: new ArrayBuffer(4), config: new ArrayBuffer(4) });
  const a = t.a();
  const b = t.b();
  for (const w of [a, b]) {
    w.emit({ type: 'ready', rate: 24000, frame: 1920 });
    w.emit({ type: 'loaded' });
  }
  return { a, b };
}

check('the engine is none without wb_tts; voices go before the model; both workers load before ready', async () => {
  const quiet = [];
  const before = FakeWorker.all.length;
  R.createHost({ device: (m) => quiet.push(m), scriptBase: SCRIPT_BASE });
  assert.equal(quiet.filter((m) => m.type === 'wb:tts-status').length, 0, 'no status without wb_tts');
  const t = newTts();
  assert.deepEqual(t.status(), ['loading']);
  const wait = t.waitReady();
  t.message({ type: 'wb:tts-progress', loaded: 50, total: 200 });
  near(t.imp.progress(), 0.25, 'progress');
  assert.equal(FakeWorker.all.length, before, 'no worker before the engine bytes');
  const { a, b } = boot(t);
  assert.equal(await blobs.at(-1).text(), 'importScripts("' + SCRIPT_BASE + 'tts-worker.js");\n');
  assert.deepEqual(a.posted.map((m) => m.type), ['init', 'port', 'voice', 'voice', 'model']);
  assert.deepEqual(b.posted.map((m) => m.type), ['init', 'port', 'model']);
  assert.deepEqual([a.posted[0].part, b.posted[0].part, a.posted[2].index, a.posted[3].index], [0, 1, 0, 1]);
  assert.deepEqual(wait.map((g) => g.v), [-1]);
  assert.deepEqual(t.status(), ['loading', 'ready']);
  assert.deepEqual([t.imp.ready(), t.imp.voices(), t.imp.progress()], [-1, 2, 1]);
});

check('lines run one at a time in order, a SpeechSound goes before waiting lines, a failed plan is error 5', () => {
  const t = newTts();
  const { a, b } = boot(t);
  const speaks = () => a.posted.filter((m) => m.type === 'speak');
  assert.equal(t.narrate('one'), 0);
  assert.equal(t.narrate('two', 'lea'), 0);
  const got = t.sound('three', 'de');
  assert.deepEqual(speaks().map((m) => [m.text, m.voice, m.lang, m.kind]), [['one', 0, 'en', 'stream']]);
  b.emit({ type: 'done', id: speaks()[0].id });
  const s = speaks()[1];
  assert.deepEqual([s.text, s.voice, s.lang, s.kind], ['three', 1, 'de', 'sound']);
  const pcm = new Float32Array(2400);
  const pcm16 = new Float32Array(1600);
  b.emit({ type: 'sound', id: s.id, pcm, pcm16 });
  assert.equal(got.length, 1);
  const handle = got[0].i32;
  assert.ok(handle > 0);
  assert.equal(t.host.snd.pcmOf(handle), pcm16);
  assert.equal(t.host.snd.sounds.get(handle).buffer.sampleRate, 24000);
  b.emit({ type: 'done', id: s.id });
  assert.deepEqual(speaks().map((m) => [m.text, m.voice, m.lang]).at(-1), ['two', 1, 'de']);
  b.emit({ type: 'done', id: speaks()[2].id });
  const bad = t.sound('four');
  a.emit({ type: 'error', id: a.posted.at(-1).id, kind: 'text', text: 'sound longer than 120 s', restarted: false });
  assert.equal(bad[0].error.number, 5);
  assert.equal(t.narrate('x', 'DE'), 96, 'a language code is matched exactly');
});

check('StopNarrating stops the line with a 5 ms fade, clears the queue and drops late batches', () => {
  const t = newTts();
  const { a, b } = boot(t);
  t.narrate('one');
  t.narrate('two');
  const id = a.posted.at(-1).id;
  b.emit({ type: 'chunk', id, budget: 1 });
  b.emit({ type: 'pcm', id, ...frames(1), speed: 1 });
  assert.equal(t.imp.narrating(), -1);
  assert.equal(t.ctx.sources.length, 1);
  t.ctx.currentTime = 0.05;
  t.imp.stop();
  assert.deepEqual([a.posted.at(-1).type, b.posted.at(-1).type], ['stop', 'stop']);
  near(t.ctx.sources[0].stopAt, 0.055, 'stop time');
  assert.equal(ev(t.ctx.gains[0].gain.events.at(-1)), 'linearRampToValueAtTime 0 0.055');
  b.emit({ type: 'pcm', id, ...frames(2), speed: 1 });
  assert.equal(t.ctx.sources.length, 1, 'a late batch of the stopped line is dropped');
  assert.equal(t.imp.narrating(), 0);
  assert.equal(t.imp.level(), 0);
  t.narrate('three');
  const speak = a.posted.at(-1);
  assert.deepEqual([speak.type, speak.text], ['speak', 'three']);
  assert.notEqual(speak.id, id);
});

check('a chunk waits for its lead, and a dry buffer pauses after a fade at the end of the last frame', () => {
  const t = newTts();
  const { a, b } = boot(t);
  t.narrate('a long line');
  const id = a.posted.at(-1).id;
  b.emit({ type: 'chunk', id, budget: 25 }); // 2.0 s of audio
  t.ctx.currentTime = 0.08;
  b.emit({ type: 'pcm', id, ...frames(1), speed: 9 }); // r = 1 so far: the lead is 0.24 s
  assert.equal(t.ctx.sources.length, 0);
  t.ctx.currentTime = 0.24;
  b.emit({ type: 'pcm', id, ...frames(2), speed: 9 });
  assert.deepEqual(t.ctx.sources.map((s) => +s.at.toFixed(6)), [0.26, 0.34]);
  const g = t.ctx.gains[0].gain.events;
  assert.deepEqual(g.slice(-2).map(ev), ['setValueAtTime 1 0.495', 'linearRampToValueAtTime 0 0.5']);
  t.ctx.currentTime = 0.6; // the scheduled audio ended at 0.5
  b.emit({ type: 'pcm', id, ...frames(2), speed: 9 }); // r = 0.4 / 0.6: the lead of the 1.76 s left is 1.04 s
  assert.equal(t.ctx.sources.length, 2, 'paused until the lead is buffered');
  assert.equal(t.imp.narrating(), -1);
  assert.equal(t.imp.level(), 0, 'nothing is heard while paused');
  b.emit({ type: 'done', id }); // the end of the line plays what is buffered, after a fade-in
  assert.equal(t.ctx.sources.length, 3);
  near(t.ctx.sources[2].at, 0.62, 'resume time');
  assert.deepEqual(g.slice(-5, -2).map(ev), ['cancelScheduledValues 0.62', 'setValueAtTime 0 0.62', 'linearRampToValueAtTime 1 0.625']);
});

check('NarrationLevel is the envelope at currentTime - outputLatency, interpolated, and 0 outside', () => {
  const t = newTts();
  const { a, b } = boot(t);
  t.narrate('hi');
  const id = a.posted.at(-1).id;
  b.emit({ type: 'chunk', id, budget: 1 });
  b.emit({ type: 'pcm', id, pcm: new Float32Array(1920), levels: Float32Array.of(0, 0.4, 0.8, 0.4), speed: 1 });
  near(t.ctx.sources[0].at, 0.02, 'start');
  t.ctx.outputLatency = 0.01;
  const at = (time) => {
    t.ctx.currentTime = time;
    return t.imp.level();
  };
  near(at(0.02), 0, 'before the first sample is heard');
  near(at(0.05), 0.4, 'the second value');
  near(at(0.06), 0.6, 'halfway to the third value');
  near(at(0.2), 0, 'after the end');
});

check('a trap restarts both workers with the kept bytes and retries once; the third abort is error 95', () => {
  const t = newTts();
  let { a, b } = boot(t);
  const got = t.sound('hello');
  const first = a.posted.at(-1);
  assert.equal(first.type, 'speak');
  a.emit({ type: 'error', id: first.id, kind: 'engine', text: 'unreachable', restarted: false });
  assert.ok(a.terminated && b.terminated);
  a = t.a();
  b = t.b();
  assert.deepEqual(a.posted.map((m) => m.type), ['init', 'port', 'voice', 'voice', 'model']);
  assert.deepEqual(b.posted.map((m) => m.type), ['init', 'port', 'model']);
  for (const w of [a, b]) w.emit({ type: 'loaded' });
  const retry = a.posted.at(-1);
  assert.deepEqual([retry.type, retry.id, retry.text], ['speak', first.id, 'hello']);
  b.onerror(); // second abort: the retried request fails
  assert.equal(got[0].error.number, 95);
  a = t.a();
  b = t.b();
  for (const w of [a, b]) w.emit({ type: 'loaded' });
  assert.equal(t.imp.ready(), -1);
  a.emit({ type: 'error', id: 0, kind: 'engine', text: 'trap', restarted: false }); // third abort
  assert.equal(t.imp.ready(), 0);
  assert.equal(FakeWorker.all.at(-1), b, 'no fourth pair of workers');
  assert.equal(t.status().at(-1), 'failed:failed');
  assert.equal(t.sound('again')[0].error.number, 95);
  assert.equal(t.narrate('again'), 95);
});

let failed = 0;
for (const c of checks) {
  try {
    await c.fn();
    console.log('ok   ' + c.name);
  } catch (err) {
    failed++;
    console.error('FAIL ' + c.name + ': ' + (err && err.stack ? err.stack : err));
  }
}
if (failed) process.exit(1);
console.log('wasbas tts unit: ' + checks.length + ' checks passed');
