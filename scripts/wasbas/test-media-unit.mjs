// Unit tests for the WasBas JS media blobs, 16 kHz WAV parsing and sound samples (plan S1-T08).
// The vectors are shared with Go (internal/wasbas/testdata/media/vectors.json).
// Run: node scripts/wasbas/test-media-unit.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { loadRuntime, REPO_ROOT } from './node-host.mjs';

const R = loadRuntime();
const vectors = JSON.parse(readFileSync(path.join(REPO_ROOT, 'internal', 'wasbas', 'testdata', 'media', 'vectors.json'), 'utf8'));

const checks = [];
function check(name, fn) {
  checks.push({ name, fn });
}

const toUnits = (s) => Array.from(s, (c) => c.charCodeAt(0));
const fromUnits = (u) => String.fromCharCode(...u);
const hexBytes = (hex) => Uint8Array.from(hex.match(/../g), (h) => parseInt(h, 16));

for (const v of vectors.blobs) {
  check('blob vector ' + v.kind, () => {
    const s = fromUnits(v.units);
    if (v.kind === 'pixels') {
      assert.deepEqual(toUnits(R.blob.pixels(v.w, v.h, Int32Array.from(v.values))), v.units);
      const px = R.blob.readPixels(s);
      assert.equal(px.w, v.w);
      assert.equal(px.h, v.h);
      assert.deepEqual(Array.from(px.data), v.values);
      assert.equal(R.blob.count(s), v.w * v.h);
    } else if (v.kind === 'samples') {
      assert.deepEqual(toUnits(R.blob.samples(Float32Array.from(v.values))), v.units);
      assert.equal(R.blob.count(s), v.values.length);
      assert.equal(R.blob.readPixels(s), null);
    } else {
      const pts = R.blob.readPoints(s);
      assert.deepEqual(Array.from(pts), v.values);
      assert.equal(R.blob.count(s), v.values.length / 2);
    }
  });
}

check('malformed blobs give null and -1', () => {
  const px = fromUnits(vectors.blobs[0].units);
  assert.equal(R.blob.count(''), -1);
  assert.equal(R.blob.count(px.slice(0, -1)), -1);
  assert.equal(R.blob.count(px + '\0'), -1);
  assert.equal(R.blob.readPixels(px.slice(0, 9)), null);
  const lower = px.slice(0, 6) + '\x01' + px.slice(7);
  assert.equal(R.blob.readPixels(lower), null);
  assert.equal(R.blob.readPoints(px), null);
  const neg = fromUnits([1, 0, 0, 0, 0xffff, 0xffff]);
  assert.equal(R.blob.count(neg), -1);
  assert.equal(R.blob.readPoints(neg), null);
  assert.equal(R.blob.count(fromUnits([3, 0, 0, 0])), -1);
});

check('readPixels returns raw values, large blobs survive chunking', () => {
  const data = new Int32Array(300 * 40);
  for (let i = 0; i < data.length; i++) data[i] = i % 7 === 0 ? -1 : (i * 2654435) & 0xffffff;
  const s = R.blob.pixels(300, 40, data);
  assert.equal(s.length, 10 + 2 * data.length);
  const back = R.blob.readPixels(s);
  assert.deepEqual(Array.from(back.data), Array.from(data));
});

for (const v of vectors.wav) {
  check('wav vector ' + v.name, () => {
    const got = R.wav16k(hexBytes(v.hex));
    if (v.pcm === null) {
      assert.equal(got, null);
      return;
    }
    assert.equal(got.length, v.pcm.length);
    for (let i = 0; i < v.pcm.length; i++) assert.equal(got[i], Math.fround(v.pcm[i]), v.name + '[' + i + ']');
  });
}

check('wav clamps a data chunk longer than the file', () => {
  const bytes = hexBytes(vectors.wav[0].hex);
  const long = bytes.slice();
  long[40] = 0xff;
  long[41] = 0xff;
  const got = R.wav16k(long);
  assert.equal(got.length, 3);
});

check('sound_samples, sound_duration and clips', () => {
  const host = R.createHost({});
  host.bind({ memory: new WebAssembly.Memory({ initial: 1, maximum: 16 }) });
  R.modules.audio(host, {});
  const snd = host.snd;
  const imports = host.imports.wb_snd;
  const pcm = Float32Array.from([0, 0.5, -1]);
  const h = snd.clip(pcm);
  assert.equal(imports.sound_duration(h), 3 / 16000);
  const len = imports.sound_samples(h, 0);
  const units = new Uint16Array(host.memory.buffer, 16, len);
  assert.deepEqual(Array.from(units), toUnits(R.blob.samples(pcm)));
  const plain = snd.addSound(null);
  assert.throws(() => imports.sound_samples(plain, 0), (err) => err.number === 5);
  assert.throws(() => imports.sound_samples(999, 0), (err) => err.number === 5);
  assert.equal(imports.sound_duration(plain), 0);
});

check('command log keeps blob arguments as counts and skips wb_mic', () => {
  const host = R.createHost({ recordCommands: true });
  host.bind({ memory: new WebAssembly.Memory({ initial: 1, maximum: 16 }) });
  const text = fromUnits(vectors.blobs[0].units);
  host.ensureMemory(16 + 2 * text.length);
  new Uint16Array(host.memory.buffer, 16, text.length).set(toUnits(text));
  R.defineImport(host, 'wb_gfx', 'set_image_pixels', 'is', () => 0);
  host.imports.wb_gfx.set_image_pixels(99, 16, text.length);
  const last = host.commands.last[host.commands.last.length - 1];
  assert.equal(last.name, 'wb_gfx.set_image_pixels');
  assert.deepEqual(last.args, [99, 6]);
  host.imports.wb_mic = {};
  R.defineImport(host, 'wb_mic', 'state', '', () => 0);
  host.imports.wb_mic.state();
  assert.equal(host.commands.counts['wb_mic.state'], undefined);
});

let failed = 0;
for (const { name, fn } of checks) {
  try {
    fn();
  } catch (err) {
    failed++;
    console.error('FAIL ' + name + ': ' + (err && err.message ? err.message : err));
  }
}
if (failed > 0) {
  console.error('wasbas: media unit tests failed (' + failed + ' of ' + checks.length + ')');
  process.exit(1);
}
console.log('wasbas: media unit tests ok (' + checks.length + ' checks)');
