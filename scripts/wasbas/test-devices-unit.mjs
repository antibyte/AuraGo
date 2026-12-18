// Unit tests for the WasBas device runtimes (plan S1-T10: microphone; camera: S1-T11).
// Run: node scripts/wasbas/test-devices-unit.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { loadRuntime, RUNTIME_DIR, REPO_ROOT } from './node-host.mjs';

const R = loadRuntime();
const file = path.join(RUNTIME_DIR, 'mic.js');
vm.runInThisContext(readFileSync(file, 'utf8'), { filename: file });
const camFile = path.join(RUNTIME_DIR, 'cam.js');
vm.runInThisContext(readFileSync(camFile, 'utf8'), { filename: camFile });

const runnerFile = path.join(RUNTIME_DIR, 'runner.js');
vm.runInThisContext(readFileSync(runnerFile, 'utf8'), { filename: runnerFile });

const checks = [];
function check(name, fn) {
  checks.push({ name, fn });
}

function newMic() {
  const sent = [];
  const host = R.createHost({ device: (msg) => sent.push(msg) });
  host.memory = new WebAssembly.Memory({ initial: 1 });
  host.micDev.state('on');
  const imp = host.imports.wb_mic;
  const push = (arr) => {
    for (let i = 0; i < arr.length; i += 1600) host.micDev.push(arr.subarray(i, Math.min(arr.length, i + 1600)));
  };
  return { host, imp, push, sent };
}

let seed = 12345;
const rnd = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296 * 2 - 1;
};
const noise = (n, amp) => Float32Array.from({ length: n }, () => rnd() * amp);
const tone = (n, amp) => Float32Array.from({ length: n }, (_, i) => amp * Math.sin(2 * Math.PI * 440 * i / 16000));
const cat = (...parts) => {
  const out = new Float32Array(parts.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};

check('one utterance between noise', () => {
  const { host, imp, push } = newMic();
  push(cat(noise(16000, 0.001), tone(9600, 0.3), noise(16000, 0.001)));
  const h = imp.utterance();
  assert.ok(h > 0);
  const dur = host.imports.wb_snd.sound_duration(h);
  assert.ok(dur >= 0.6 && dur <= 1.1, 'duration ' + dur);
  assert.equal(imp.utterance(), 0);
});

check('MicStart then MicStop gives the span', () => {
  const { host, imp, push } = newMic();
  push(noise(3200, 0.001));
  imp.start();
  push(noise(8000, 0.001));
  const h = imp.stop();
  assert.ok(h > 0);
  assert.equal(host.imports.wb_snd.sound_duration(h), 0.5);
  assert.equal(imp.stop(), 0);
});

check('MicSamples gives the last samples, zero-padded in front', () => {
  const { host, imp, push } = newMic();
  push(Float32Array.from({ length: 5 }, (_, i) => i + 1));
  const len = imp.samples(10, 0);
  const units = new Uint16Array(host.memory.buffer, R.SCRATCH_BASE, len);
  const px = String.fromCharCode(...units);
  const bits = new Float32Array(10);
  for (let i = 0; i < 10; i++) {
    const u = px.charCodeAt(6 + 2 * i) | (px.charCodeAt(7 + 2 * i) << 16);
    new Int32Array(bits.buffer)[i] = u;
  }
  assert.deepEqual(Array.from(bits), [0, 0, 0, 0, 0, 1, 2, 3, 4, 5]);
  assert.throws(() => imp.samples(0, 0), (e) => e.number === 5);
  assert.throws(() => imp.samples(16001, 0), (e) => e.number === 5);
});

check('the ring keeps the last 30 s', () => {
  // a mark older than the ring is clamped to the last 30 s
  const m = newMic();
  m.imp.start();
  m.push(noise(31 * 16000, 0.001));
  assert.equal(m.host.imports.wb_snd.sound_duration(m.imp.stop()), 30);
});

check('request, record and denial follow the parent state', () => {
  const m = newMic();
  m.host.micDev.state('off');
  const got = [];
  m.imp.request();
  assert.equal(m.host.pending.op, 'request');
  m.host.awaiters.mic(m.host.pending, (v) => got.push(v));
  assert.deepEqual(m.sent, [{ type: 'wb:device-request', kind: 'mic' }]);
  m.host.micDev.state('on');
  assert.deepEqual(got, [-1]);
  assert.equal(m.imp.state(), -1);
  m.imp.record(0.2, 1);
  assert.equal(m.host.pending.count, 3200);
  m.host.awaiters.mic(m.host.pending, (v) => got.push(v));
  m.push(noise(3200, 0.001));
  assert.ok(got[1] > 0);
  assert.equal(m.host.imports.wb_snd.sound_duration(got[1]), 0.2);
  assert.throws(() => m.imp.record(0.05, 1), (e) => e.number === 5);
  assert.throws(() => m.imp.record(31, 1), (e) => e.number === 5);
  assert.throws(() => m.imp.record(NaN, 1), (e) => e.number === 5);
  m.imp.record(1, 1);
  m.host.awaiters.mic(m.host.pending, (v) => got.push(v));
  m.push(noise(1600, 0.001));
  m.imp.off();
  assert.equal(m.sent.at(-1).type, 'wb:device-release');
  assert.ok(got[2] > 0);
  assert.equal(m.host.imports.wb_snd.sound_duration(got[2]), 0.1);
  m.host.awaiters.mic({ kind: 'mic', op: 'record', count: 1600 }, (v) => got.push(v));
  assert.equal(got[3], 0);
  m.host.micDev.state('denied');
  m.host.awaiters.mic({ kind: 'mic', op: 'request' }, (v) => got.push(v));
  assert.equal(got[4], 0);
  m.host.performers.mic();
  assert.equal(m.host.result.i32, 0);
});

function newCam() {
  const sent = [];
  const host = R.createHost({ device: (msg) => sent.push(msg) });
  host.memory = new WebAssembly.Memory({ initial: 1 });
  return { host, imp: host.imports.wb_cam, gfx: host.imports.wb_gfx, sent };
}
const bitmap = (w, h) => ({ width: w, height: h, closed: false, close() { this.closed = true; } });

check('CamImage is stable and snapshot gives a new handle', () => {
  const { host, imp } = newCam();
  const live = imp.image(1);
  assert.ok(live > 0);
  assert.equal(imp.image(1), live);
  assert.equal(imp.width(), 640);
  assert.equal(imp.height(), 480);
  const snap = imp.snapshot(1);
  assert.ok(snap > 0 && snap !== live);
  assert.equal(host.gfx.images.get(snap).w, 640);
});

check('frames close the old bitmap and the size follows', () => {
  const { host, imp, sent } = newCam();
  host.camDev.frame(bitmap(1, 1), 1, 1, 7); // no live image yet: closed and acknowledged with its sequence number
  assert.deepEqual(sent, [{ type: 'wb:cam-ack', seq: 7 }]);
  imp.image(1);
  const a = bitmap(320, 240);
  const b = bitmap(160, 120);
  host.camDev.frame(a, 320, 240, 8);
  assert.equal(a.closed, false);
  host.camDev.frame(b, 160, 120, 9);
  assert.equal(a.closed, true);
  assert.equal(imp.frame(), 2);
  assert.equal(imp.width(), 160);
  assert.equal(imp.height(), 120);
  const im = host.gfx.images.get(imp.image(1));
  assert.ok(im.stale && im.dirty && im.pixels.length === 160 * 120);
  assert.deepEqual(sent.filter((m) => m.type === 'wb:cam-ack').map((m) => m.seq), [7, 8, 9]);
});

check('a camera size change resets the whole frame grid and keeps the WebGL token on the new frame', () => {
  const { host, imp } = newCam();
  const live = imp.image(1);
  assert.equal(host.imports.wb_gfx.set_frames(live, 160, 120), 0);
  const im = host.gfx.images.get(live);
  assert.ok(im.cols === 4 && im.count === 16);
  const first = bitmap(640, 480);
  im.token = { bitmap: first }; // a texture that holds the previous frame
  host.camDev.frame(first, 640, 480, 1);
  const next = bitmap(320, 240);
  host.camDev.frame(next, 320, 240, 2);
  assert.ok(first.closed);
  assert.equal(im.token.bitmap, next, 'the token follows the new frame');
  assert.deepEqual([im.cols, im.count, im.fw, im.fh], [1, 1, 320, 240]);
});

check('the live image cannot be freed', () => {
  const { host, imp } = newCam();
  const live = imp.image(1);
  assert.equal(host.imports.wb_gfx.free_image(live), 5);
});

check('request checks the box, asks once and follows the parent', () => {
  const { host, imp, sent } = newCam();
  assert.throws(() => imp.request(8, 480, 1), (e) => e.number === 5);
  assert.throws(() => imp.request(640, 961, 1), (e) => e.number === 5);
  const got = [];
  imp.request(320, 240, 1);
  assert.equal(host.pending.width, 320);
  host.awaiters.cam(host.pending, (v) => got.push(v));
  assert.deepEqual(sent, [{ type: 'wb:device-request', kind: 'cam', width: 320, height: 240 }]);
  host.camDev.state('on');
  assert.deepEqual(got, [-1]);
  assert.equal(imp.state(), -1);
  host.awaiters.cam({ kind: 'cam', op: 'request', width: 320, height: 240 }, (v) => got.push(v));
  assert.equal(got[1], -1);
  assert.equal(sent.length, 1);
  imp.off();
  assert.equal(sent.at(-1).type, 'wb:device-release');
  assert.equal(imp.state(), 0);
  host.camDev.state('denied');
  host.awaiters.cam({ kind: 'cam', op: 'request', width: 320, height: 240 }, (v) => got.push(v));
  assert.equal(got[2], 0);
});

check('headless CamRequest is 0', () => {
  const { host } = newCam();
  host.performers.cam();
  assert.equal(host.result.i32, 0);
});

// ---- The parent shell (wasbas-devices.js) against fake browser objects ----------------------------------------------
class FakeEl {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.attributes = {};
    this.dataset = {};
    this.listeners = {};
    this.hidden = false;
    this.isConnected = true;
    this.className = '';
    this.textContent = '';
  }
  setAttribute(k, v) { this.attributes[k] = String(v); }
  append(...kids) { this.children.push(...kids); }
  appendChild(kid) { this.children.push(kid); return kid; }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  removeEventListener() {}
  remove() { this.removed = true; }
  focus() { focusLog.push(this); }
  click() { for (const fn of this.listeners.click || []) fn({ isTrusted: true, target: this }); }
  play() { return Promise.resolve(); }
}
const focusLog = [];
let fakeNow = 0;
const timers = new Set();

function fakeBrowser() {
  const tracks = () => [{ stop() {}, addEventListener() {} }];
  const procs = [];
  globalThis.window = { isSecureContext: true, addEventListener() {}, removeEventListener() {} };
  globalThis.document = { hidden: false, createElement: (tag) => { const el = new FakeEl(tag); if (tag === 'video') Object.assign(el, { readyState: 4, videoWidth: 640, videoHeight: 480, requestVideoFrameCallback(fn) { this.cb = fn; } }); return el; }, addEventListener() {}, removeEventListener() {} };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { mediaDevices: { getUserMedia: async () => ({ getTracks: tracks }) } } });
  globalThis.Element = FakeEl;
  globalThis.AudioContext = class {
    constructor() { this.sampleRate = 16000; this.destination = {}; }
    resume() { return Promise.resolve(); }
    close() { return Promise.resolve(); }
    createAnalyser() { return { connect() {}, disconnect() {}, frequencyBinCount: 512, getFloatTimeDomainData() {}, getByteFrequencyData() {} }; }
    createMediaStreamSource() { return { channelCount: 1, connect() {}, disconnect() {} }; }
    createGain() { return { gain: {}, connect() {}, disconnect() {} }; }
    createScriptProcessor() { const p = { connect() {}, disconnect() {}, onaudioprocess: null }; procs.push(p); return p; }
  };
  globalThis.setInterval = (fn, ms) => { const id = { fn, ms }; timers.add(id); return id; };
  globalThis.clearInterval = (id) => { timers.delete(id); };
  globalThis.performance = { now: () => fakeNow };
  const file2 = path.join(REPO_ROOT, 'ui', 'js', 'desktop', 'apps', 'wasbas', 'wasbas-devices.js');
  vm.runInThisContext(readFileSync(file2, 'utf8'), { filename: file2 });
  return { IDE: globalThis.window.WasBasIDE, procs };
}

function newShell(imports, extra = {}) {
  const env = fakeBrowser();
  const sent = [], levels = [];
  const micButton = new FakeEl('button'), camButton = new FakeEl('button');
  const host = new FakeEl('div');
  const devices = env.IDE.createDevices(Object.assign({
    host, t: (k) => k, micButton, camButton, native: false, now: () => fakeNow,
    send: (msg, transfer) => sent.push(msg),
    levels: (l, seq) => levels.push({ l, seq }),
  }, extra));
  devices.enable(imports);
  return { devices, sent, levels, micButton, camButton, host, procs: env.procs };
}
const tick = () => new Promise((r) => setImmediate(r));
const pcmBlock = (proc, blocks) => {
  const n = 1600 * blocks;
  proc.onaudioprocess({ inputBuffer: { length: n, numberOfChannels: 1, getChannelData: () => new Float32Array(n).fill(0.1) } });
};

check('the consent bar focuses the declining button, not Allow', async () => {
  focusLog.length = 0;
  const { devices, host } = newShell(['wb_mic.request']);
  devices.request({ kind: 'mic' });
  const bar = host.children.find((c) => c.className === 'wb-consent');
  assert.ok(bar);
  const act = (name) => bar.children.find((c) => c.dataset && c.dataset.act === name);
  assert.equal(focusLog.at(-1), act('deny'));
  assert.notEqual(focusLog.at(-1), act('allow'));
  devices.dispose();
});

check('the consent bar carries the send line for wb_net, reachable wb_host rows and server speech only', async () => {
  const has = (imports, extra, speechRemote) => {
    const { devices, host } = newShell(imports, extra);
    if (speechRemote !== undefined) devices.enable(imports, speechRemote);
    devices.request({ kind: 'mic' });
    const bar = host.children.find((c) => c.className === 'wb-consent');
    assert.ok(bar);
    const found = bar.children.some((c) => c.className === 'wb-consent-send' && c.textContent === 'wasbas.consent.send');
    devices.dispose();
    return found;
  };
  // Only local rows: no line.
  assert.equal(has(['wb_mic.request']), false);
  assert.equal(has(['wb_mic.request', 'wb_ai.complete', 'wb_io.save', 'wb_data.get', 'wb_speech.speak']), false);
  assert.equal(has(['wb_mic.request', 'wb_speech.speak'], {}, false), false, 'the browser voices stay in the tab');
  // Rule 1: any wb_net row.
  assert.equal(has(['wb_mic.request', 'wb_net.http_get']), true);
  assert.equal(has(['wb_mic.request', 'wb_net.socket_send'], { hostReach: false }), true);
  // Rule 2: any wb_host row, also a read only one, while a host can be reached.
  assert.equal(has(['wb_mic.request', 'wb_host.agent_ask']), true);
  assert.equal(has(['wb_mic.request', 'wb_host.file_read']), true);
  assert.equal(has(['wb_mic.request', 'wb_host.service_socket_open']), true);
  assert.equal(has(['wb_mic.request', 'wb_host.file_read'], { hostReach: false }), false);
  assert.equal(has(['wb_mic.request', 'wb_host.agent_ask'], { hostReach: false }), false);
  // Rule 3: wb_speech.speak when the run's speech goes to the server.
  assert.equal(has(['wb_mic.request', 'wb_speech.speak'], {}, true), true);
  assert.equal(has(['wb_mic.request', 'wb_speech.speaking'], {}, true), false);
});

check('a run that is stopping gets no bar and answers denied', async () => {
  let stopping = true;
  const { devices, host, sent } = newShell(['wb_cam.request'], { stopping: () => stopping });
  devices.request({ kind: 'cam', width: 320, height: 240 });
  assert.equal(host.children.some((c) => c.className === 'wb-consent'), false);
  assert.deepEqual(sent, [{ type: 'wb:device', kind: 'cam', state: 'denied' }]);
  stopping = false;
  devices.request({ kind: 'cam', width: 320, height: 240 });
  assert.equal(host.children.some((c) => c.className === 'wb-consent'), true);
  devices.dispose();
});

check('a runner that never acks bounds the microphone queue; five seconds without acks stop the capture', async () => {
  fakeNow = 1000;
  const { devices, sent, micButton, procs } = newShell(['wb_mic.request', 'wb_snd.mic_level']);
  micButton.click();
  await tick(); await tick();
  assert.equal(sent.at(-1).state, 'on');
  const proc = procs[0];
  for (let i = 0; i < 200; i++) pcmBlock(proc, 1);
  const blocks = sent.filter((m) => m.type === 'wb:mic');
  assert.equal(blocks.length, 80, 'blocks in flight are capped');
  assert.deepEqual(blocks.slice(0, 3).map((m) => m.seq), [1, 2, 3]);
  // two seconds of silence from the runner lose no device
  fakeNow += 2000;
  devices.watchdog();
  assert.equal(micButton.dataset.mic, 'on');
  // an ack frees the window again
  devices.ackStream(blocks[39].seq);
  pcmBlock(proc, 1);
  assert.equal(sent.filter((m) => m.type === 'wb:mic').length, 81);
  devices.ackStream(1); // an old ack changes nothing
  devices.ackStream(99999); // an ack from the future neither
  fakeNow += 5001; // no ack for more than 5 s: stalled
  devices.watchdog();
  assert.equal(micButton.dataset.mic, 'off');
  assert.deepEqual(sent.at(-1), { type: 'wb:device', kind: 'mic', state: 'off' });
  devices.dispose();
});

check('levels are dropped before the PCM blocks and a live runner is never stopped', async () => {
  fakeNow = 1000;
  const { devices, sent, levels, micButton, procs } = newShell(['wb_mic.request']);
  micButton.click();
  await tick(); await tick();
  const meter = [...timers].filter((t) => t.ms === 40).at(-1);
  for (let i = 0; i < 100; i++) meter.fn();
  assert.equal(levels.filter((x) => x.l !== null).length, 32, 'levels stop at the window');
  const proc = procs[0];
  for (let i = 0; i < 10; i++) pcmBlock(proc, 1);
  assert.equal(sent.filter((m) => m.type === 'wb:mic').length, 10);
  // a runner that keeps acking never trips the watchdog
  for (let i = 0; i < 30; i++) {
    fakeNow += 1000;
    pcmBlock(proc, 1);
    const last = sent.filter((m) => m.type === 'wb:mic').at(-1).seq;
    devices.ackStream(Math.max(last, 1));
    devices.watchdog();
  }
  assert.equal(micButton.dataset.mic, 'on');
  devices.dispose();
});

check('one camera frame in flight, never resent; only the matching ack releases it; five seconds stop the camera', async () => {
  fakeNow = 1000;
  globalThis.createImageBitmap = async (v, o) => ({ width: o.resizeWidth, height: o.resizeHeight, close() { this.closed = true; } });
  const { devices, sent, camButton, host } = newShell(['wb_cam.request']);
  camButton.click();
  await tick(); await tick();
  assert.equal(sent.at(-1).state, 'on');
  const video = host.children.find((c) => c.tag === 'video');
  const frames = () => sent.filter((m) => m.type === 'wb:cam');
  video.cb();
  await tick();
  assert.equal(frames().length, 1);
  assert.equal(frames()[0].seq, 1);
  fakeNow += 100;
  video.cb();
  await tick();
  fakeNow += 3000; // past the old two second resend timeout, short of the stall limit
  video.cb();
  await tick();
  assert.equal(frames().length, 1, 'a missing ack never causes a resend');
  devices.ack(99); // a forged or stale ack does not release the frame
  devices.ack(undefined);
  fakeNow += 100;
  video.cb();
  await tick();
  assert.equal(frames().length, 1);
  devices.ack(1);
  video.cb();
  await tick();
  assert.equal(frames().length, 2);
  assert.equal(frames()[1].seq, 2);
  fakeNow += 5001; // frame 2 is still unacked
  devices.watchdog();
  assert.equal(camButton.dataset.cam, 'off');
  assert.deepEqual(sent.at(-1), { type: 'wb:device', kind: 'cam', state: 'off' });
  devices.dispose();
});

check('checkRunnerMessage validates the device messages: sequence numbers, frame size, sample blocks', () => {
  const C = R.checkRunnerMessage;
  const samples = new Float32Array(1600);
  assert.deepEqual(C({ type: 'wb:mic', runId: 'a', samples, seq: 3, extra: 1 }), { type: 'wb:mic', runId: 'a', samples, seq: 3 });
  assert.equal(C({ type: 'wb:mic', runId: 'a', samples }), null, 'no seq');
  assert.equal(C({ type: 'wb:mic', runId: 'a', samples, seq: 0 }), null);
  assert.equal(C({ type: 'wb:mic', runId: 'a', samples, seq: 1.5 }), null);
  assert.equal(C({ type: 'wb:mic', runId: 'a', samples: new Float32Array(4801), seq: 1 }), null);
  const frame = (w, h) => ({ width: w, height: h, closed: false, close() { this.closed = true; } });
  const ok = frame(320, 240);
  assert.deepEqual(C({ type: 'wb:cam', runId: 'a', frame: ok, width: 320, height: 240, seq: 5 }), { type: 'wb:cam', runId: 'a', frame: ok, width: 320, height: 240, seq: 5 });
  assert.equal(ok.closed, false);
  for (const bad of [
    { frame: frame(320, 240), width: 320, height: 240 }, // no seq
    { frame: frame(320, 240), width: 320, height: 240, seq: -1 },
    { frame: frame(320, 240), width: 640, height: 240, seq: 1 }, // the frame is not the announced size
    { frame: frame(320, 241), width: 320, height: 240, seq: 1 },
    { frame: frame(4096, 240), width: 4096, height: 240, seq: 1 },
  ]) {
    assert.equal(C(Object.assign({ type: 'wb:cam', runId: 'a' }, bad)), null);
    assert.equal(bad.frame.closed, true, 'a rejected frame is closed');
  }
  assert.deepEqual(C({ type: 'wb:levels', runId: 'a', levels: null, seq: 9 }), { type: 'wb:levels', runId: 'a', levels: null, seq: 9 });
  assert.equal(C({ type: 'wb:levels', runId: 'a', levels: [0, 0, 0, 0] }), null);
  assert.equal(C({ type: 'wb:levels', runId: 'a', levels: [0, 0, 0, 2], seq: 1 }), null);
  // wb:run keeps a real MessagePort (the private device port) and drops anything else in that field
  const channel = new MessageChannel();
  const wasm = new ArrayBuffer(8);
  assert.equal(C({ type: 'wb:run', runId: 'a', wasm, devicePort: channel.port2 }).devicePort, channel.port2);
  assert.equal('devicePort' in C({ type: 'wb:run', runId: 'a', wasm, devicePort: { postMessage() {} } }), false);
  channel.port1.close();
  channel.port2.close();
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
console.log('wasbas devices unit: ' + checks.length + ' checks passed');
