// Unit tests for the WasBas device runtimes (plan S1-T10: microphone; camera: S1-T11).
// Run: node scripts/wasbas/test-devices-unit.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { loadRuntime, RUNTIME_DIR } from './node-host.mjs';

const R = loadRuntime();
const file = path.join(RUNTIME_DIR, 'mic.js');
vm.runInThisContext(readFileSync(file, 'utf8'), { filename: file });
const camFile = path.join(RUNTIME_DIR, 'cam.js');
vm.runInThisContext(readFileSync(camFile, 'utf8'), { filename: camFile });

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
  host.camDev.frame(bitmap(1, 1), 1, 1); // no live image yet: closed and acknowledged
  assert.deepEqual(sent, [{ type: 'wb:cam-ack' }]);
  imp.image(1);
  const a = bitmap(320, 240);
  const b = bitmap(160, 120);
  host.camDev.frame(a, 320, 240);
  assert.equal(a.closed, false);
  host.camDev.frame(b, 160, 120);
  assert.equal(a.closed, true);
  assert.equal(imp.frame(), 2);
  assert.equal(imp.width(), 160);
  assert.equal(imp.height(), 120);
  const im = host.gfx.images.get(imp.image(1));
  assert.ok(im.stale && im.dirty && im.pixels.length === 160 * 120);
  assert.equal(sent.filter((m) => m.type === 'wb:cam-ack').length, 3);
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

let failed = 0;
for (const c of checks) {
  try {
    c.fn();
    console.log('ok   ' + c.name);
  } catch (err) {
    failed++;
    console.error('FAIL ' + c.name + ': ' + (err && err.stack ? err.stack : err));
  }
}
if (failed) process.exit(1);
console.log('wasbas devices unit: ' + checks.length + ' checks passed');
