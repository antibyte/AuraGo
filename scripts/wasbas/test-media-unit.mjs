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

check('readers bound the size before allocating', () => {
  const px = R.blob.pixels(2, 3, new Int32Array(6));
  assert.equal(R.blob.readPixels(px, 2, 3).data.length, 6);
  assert.equal(R.blob.readPixels(px, 3, 2), null);
  assert.equal(R.blob.count(px), 6);
  const pts = fromUnits([1, 0, 0, 0, 5, 0].concat(new Array(40).fill(0)));
  assert.equal(R.blob.readPoints(pts, 5).length, 10);
  assert.equal(R.blob.readPoints(pts, 4), null);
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
  R.modules.gfx2d(host, {});
  host.imports.wb_gfx.set_image_pixels(99, 16, text.length);
  const last = host.commands.last[host.commands.last.length - 1];
  assert.equal(last.name, 'wb_gfx.set_image_pixels');
  assert.deepEqual(last.args, [99, 6]);
  host.imports.wb_mic = {};
  R.defineImport(host, 'wb_mic', 'state', '', () => 0);
  host.imports.wb_mic.state();
  assert.equal(host.commands.counts['wb_mic.state'], undefined);
});

check('the headless image performer checks the header and the side limit before it allocates', () => {
  const png = (w, h, sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], tag = 'IHDR') => {
    const b = new Uint8Array(33);
    b.set(sig, 0);
    b.set([0, 0, 0, 13], 8);
    b.set([...tag].map((c) => c.charCodeAt(0)), 12);
    b.set([w >>> 24, (w >>> 16) & 255, (w >>> 8) & 255, w & 255, h >>> 24, (h >>> 16) & 255, (h >>> 8) & 255, h & 255], 16);
    return b;
  };
  const files = { 'assets/ok.png': png(3, 2), 'assets/huge.png': png(65535, 65535), 'assets/wide.png': png(2049, 1), 'assets/sig.png': png(3, 2, [0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]), 'assets/tag.png': png(3, 2, undefined, 'IDAT') };
  const host = R.createHost({ assets: (p) => files[p] || null });
  host.bind({ memory: new WebAssembly.Memory({ initial: 1, maximum: 16 }) });
  R.modules.gfx2d(host, {});
  const load = (path) => {
    host.result.error = null;
    host.result.i32 = 0;
    host.performers.asset({ kind: 'asset', type: 'image', path, stmt: 1 });
  };
  load('assets/ok.png');
  assert.ok(host.result.i32 > 0 && !host.result.error);
  assert.equal(host.imports.wb_gfx.image_width(host.result.i32, 0), 3);
  for (const bad of ['huge', 'wide', 'sig', 'tag']) {
    load(`assets/${bad}.png`);
    assert.equal(host.result.error && host.result.error.number, 53, bad);
  }
  assert.deepEqual(host.assetsMissing.sort(), ['assets/huge.png', 'assets/sig.png', 'assets/tag.png', 'assets/wide.png']);
});

check('headless pixels, polygon and scaled image rows', () => {
  const host = R.createHost({});
  host.bind({ memory: new WebAssembly.Memory({ initial: 1, maximum: 16 }) });
  R.modules.gfx2d(host, {});
  const gfx = host.imports.wb_gfx;
  const put = (text) => {
    host.ensureMemory(16 + 2 * text.length);
    new Uint16Array(host.memory.buffer, 16, text.length).set(toUnits(text));
    return text.length;
  };
  const img = gfx.create_image(2, 2, 0);
  const data = Int32Array.from([0x112233, -1, 0x01000005, 7]);
  const blob = R.blob.pixels(2, 2, data);
  assert.equal(gfx.set_image_pixels(img, 16, put(blob)), 0);
  const len = gfx.image_pixels(img, 0);
  assert.equal(len, 10 + 2 * 4);
  assert.equal(gfx.get_pixel(img, 0, 0, 0), 0x112233);
  assert.equal(gfx.get_pixel(img, 1, 0, 0), -1);
  assert.equal(gfx.get_pixel(img, 0, 1, 0), 5);
  assert.equal(gfx.get_pixel(img, 1, 1, 0), 7);
  assert.equal(gfx.set_image_pixels(img, 16, put(R.blob.pixels(3, 1, new Int32Array(3)))), 5);
  assert.equal(gfx.set_image_pixels(999, 16, put(blob)), 5);
  assert.equal(gfx.set_image_pixels(img, 16, put('xx')), 5);
  assert.throws(() => gfx.image_pixels(999, 0), (err) => err.number === 5);
  const tri = new Float64Array([0, 0, 10, 0, 0, 10]);
  const pts = (arr) => {
    const u = new Uint16Array(6 + 4 * arr.length);
    u[0] = 1;
    u[4] = arr.length / 2;
    new Uint8Array(u.buffer).set(new Uint8Array(arr.buffer), 12);
    return String.fromCharCode(...u);
  };
  assert.equal(gfx.polygon(16, put(pts(tri)), 0xff0000, -1), 0);
  assert.equal(gfx.polygon(16, put(pts(tri.slice(0, 2))), 0, 0), 0);
  assert.equal(gfx.polygon(16, put(pts(new Float64Array(2 * 4097))), 0, 0), 5);
  assert.equal(gfx.polygon(16, put('bad'), 0, 0), 5);
  assert.equal(gfx.draw_image_rect(img, 1, 2, 30, 40), 0);
  assert.equal(gfx.draw_image_rect(img, 1, 2, -1, 40), 0);
  assert.equal(gfx.draw_image_rect(999, 1, 2, 30, 40), 5);
  const live = host.gfx.addLiveImage(0);
  assert.equal(gfx.image_width(live, 0), 640);
  assert.equal(gfx.get_pixel(live, 5, 5, 0), 0);
  assert.equal(host.gfx.addLiveImage(0), live);
  assert.equal(gfx.free_image(live), 5);
});

check('headless draw_particle validates image, frame and blend and opens the screen', () => {
  const host = R.createHost({});
  host.bind({ memory: new WebAssembly.Memory({ initial: 1, maximum: 16 }) });
  R.modules.gfx2d(host, {});
  const gfx = host.imports.wb_gfx;
  const img = gfx.create_image(4, 2, 0);
  assert.equal(gfx.set_frames(img, 2, 2), 0);
  assert.equal(host.gfx.open, false);
  assert.equal(gfx.draw_particle(0, 10, 20, 0, 8, 0, 0xffffff, 1, 1), 0);
  assert.equal(host.gfx.open, true);
  assert.equal(gfx.draw_particle(-1, 10, 20, 45, 16, 0, 0xff8000, 0.5, 0), 0);
  assert.equal(gfx.draw_particle(img, 10, 20, 0, 4, 1, 0x00ff00, 2, 2), 0);
  assert.equal(gfx.draw_particle(-1, 10, 20, 0, 8, 1, 0xffffff, 1, 1), 5);
  assert.equal(gfx.draw_particle(0, 10, 20, 0, 8, 0, 0xffffff, 1, 3), 5);
  assert.equal(gfx.draw_particle(img, 10, 20, 0, 8, 2, 0xffffff, 1, 1), 5);
  assert.equal(gfx.draw_particle(999, 10, 20, 0, 8, 0, 0xffffff, 1, 1), 5);
});

check('earClip triangulates convex, concave and degenerate polygons', () => {
  const area = (c) => {
    let sum = 0;
    for (let i = 0; i < c.tris.length; i += 3) {
      const [a, b, d] = [c.tris[i], c.tris[i + 1], c.tris[i + 2]];
      sum += Math.abs((c.xs[b] - c.xs[a]) * (c.ys[d] - c.ys[a]) - (c.ys[b] - c.ys[a]) * (c.xs[d] - c.xs[a])) / 2;
    }
    return sum;
  };
  const sq = R.earClip([0, 4, 4, 0, 0], [0, 0, 4, 4, 0]);
  assert.equal(sq.tris.length, 6);
  assert.equal(area(sq), 16);
  const cw = R.earClip([0, 0, 4, 4], [0, 4, 4, 0]);
  assert.equal(area(cw), 16);
  const ell = R.earClip([0, 6, 6, 3, 3, 0], [0, 0, 3, 3, 6, 6]);
  assert.equal(ell.tris.length, 12);
  assert.equal(area(ell), 27);
  const col = R.earClip([0, 2, 4, 4, 2, 0], [0, 0, 0, 4, 4, 4]); // collinear points on two edges
  assert.equal(area(col), 16);
  assert.equal(R.earClip([0, 1, 2], [0, 0, 0]).tris.length, 3);
  assert.equal(R.earClip([0, 0], [0, 0]).tris.length, 0);
});

for (const [i, v] of vectors.downscale.entries()) {
  check('downscale vector ' + i, () => {
    const got = R.downscaleRGB(v.w, v.h, Int32Array.from(v.pix), v.max);
    assert.equal(got.w, v.want.w);
    assert.equal(got.h, v.want.h);
    assert.deepEqual(Array.from(got.rgb), v.want.rgb);
  });
}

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
