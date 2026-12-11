// WasBas 3D asset generator (P6 Part 0 P6-16, P6 Part C contract C-C1). Own code on node: built-ins only: a GLB
// writer with glTF animation channels, a PNG encoder (node:zlib), a WAV writer with a small synthesizer, and the
// modes that write the test fixtures (--fixtures) and, from Part F2 on, the demo assets. The output is byte-identical
// on every run with the same Node build. The files it writes are MIT licensed, like WasBas.
// Run: node scripts/wasbas/make-g3d-assets.mjs --fixtures | --demos [--out <dir>]
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// FILE_CAP is the size cap of one generated file (P6 Part 0 §10.2).
export const FILE_CAP = 512 * 1024;

// GL holds the glTF enum numbers this generator writes.
export const GL = {
  TRIANGLES: 4,
  UNSIGNED_SHORT: 5123,
  UNSIGNED_INT: 5125,
  FLOAT: 5126,
  NEAREST: 9728,
  LINEAR: 9729,
  LINEAR_MIPMAP_LINEAR: 9987,
  REPEAT: 10497,
  CLAMP_TO_EDGE: 33071,
  ARRAY_BUFFER: 34962,
  ELEMENT_ARRAY_BUFFER: 34963,
};

const PNG_SIGNATURE = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);
const GLB_MAGIC = 0x46546c67;
const GLB_JSON = 0x4e4f534a;
const GLB_BIN = 0x004e4942;
const TYPE_SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

const align4 = (n) => (n + 3) & ~3;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// chunk is one PNG chunk: length, type, data and the CRC of type and data.
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'latin1');
  out.set(data, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

// filtered is byte x of row y after PNG filter type f (0 None, 1 Sub, 2 Up, 3 Average, 4 Paeth).
function filtered(f, px, y, x, stride, bpp) {
  const at = y * stride + x;
  const a = x >= bpp ? px[at - bpp] : 0;
  const b = y > 0 ? px[at - stride] : 0;
  const c = x >= bpp && y > 0 ? px[at - stride - bpp] : 0;
  if (f === 0) return px[at];
  if (f === 1) return (px[at] - a) & 255;
  if (f === 2) return (px[at] - b) & 255;
  if (f === 3) return (px[at] - ((a + b) >> 1)) & 255;
  return (px[at] - paeth(a, b, c)) & 255;
}

// png encodes 8-bit RGBA (channels 4) or RGB (channels 3) pixels, row 0 on top. Each row takes the filter with the
// smallest sum of its bytes read as signed (the PNG specification's heuristic); deflate runs at level 9.
export function png(w, h, pixels, channels = 4) {
  if (channels !== 3 && channels !== 4) throw new Error('png: channels must be 3 or 4');
  const stride = w * channels;
  if (!(w >= 1 && h >= 1) || pixels.length !== stride * h) {
    throw new Error(`png: ${w} x ${h} x ${channels} needs ${stride * h} bytes, got ${pixels.length}`);
  }
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    let best = 0;
    let bestSum = Infinity;
    for (let f = 0; f < 5; f++) {
      let sum = 0;
      for (let x = 0; x < stride; x++) {
        const v = filtered(f, pixels, y, x, stride, channels);
        sum += v < 128 ? v : 256 - v;
      }
      if (sum < bestSum) {
        bestSum = sum;
        best = f;
      }
    }
    const row = y * (stride + 1);
    raw[row] = best;
    for (let x = 0; x < stride; x++) raw[row + 1 + x] = filtered(best, pixels, y, x, stride, channels);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = channels === 4 ? 6 : 2;
  return Buffer.concat([PNG_SIGNATURE, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// synth renders voice(t, i) for t = i / sampleRate over seconds into float samples for wav (P6-16).
export function synth(seconds, sampleRate, voice) {
  const n = Math.max(0, Math.round(seconds * sampleRate));
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = voice(i / sampleRate, i);
  return out;
}

// wav is a mono 16-bit PCM WAV file of float samples, clamped to -1..1 (NaN gives 0).
export function wav(samples, sampleRate) {
  const n = samples.length;
  const out = Buffer.alloc(44 + 2 * n);
  out.write('RIFF', 0, 'latin1');
  out.writeUInt32LE(36 + 2 * n, 4);
  out.write('WAVE', 8, 'latin1');
  out.write('fmt ', 12, 'latin1');
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22);
  out.writeUInt32LE(sampleRate, 24);
  out.writeUInt32LE(sampleRate * 2, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write('data', 36, 'latin1');
  out.writeUInt32LE(2 * n, 40);
  for (let i = 0; i < n; i++) {
    const s = Math.max(-1, Math.min(1, samples[i] || 0));
    out.writeInt16LE(Math.round(s * 32767), 44 + 2 * i);
  }
  return out;
}

// glb packs glTF JSON and a binary buffer into a GLB 2.0 file: the JSON chunk padded with spaces, the BIN chunk with
// zeros.
export function glb(json, bin) {
  const text = Buffer.from(JSON.stringify(json), 'utf8');
  const jsonLen = align4(text.length);
  const binLen = bin && bin.length > 0 ? align4(bin.length) : 0;
  const total = 20 + jsonLen + (binLen > 0 ? 8 + binLen : 0);
  const out = Buffer.alloc(total);
  out.writeUInt32LE(GLB_MAGIC, 0);
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(total, 8);
  out.writeUInt32LE(jsonLen, 12);
  out.writeUInt32LE(GLB_JSON, 16);
  out.set(text, 20);
  out.fill(0x20, 20 + text.length, 20 + jsonLen);
  if (binLen > 0) {
    const at = 20 + jsonLen;
    out.writeUInt32LE(binLen, at);
    out.writeUInt32LE(GLB_BIN, at + 4);
    out.set(bin, at + 8);
  }
  return out;
}

function componentType(array) {
  if (array instanceof Float32Array) return GL.FLOAT;
  if (array instanceof Uint16Array) return GL.UNSIGNED_SHORT;
  if (array instanceof Uint32Array) return GL.UNSIGNED_INT;
  throw new Error('GlbBuilder: accessors take a Float32Array, Uint16Array or Uint32Array');
}

function range(array, size) {
  const min = new Array(size).fill(Infinity);
  const max = new Array(size).fill(-Infinity);
  for (let i = 0; i < array.length; i++) {
    const k = i % size;
    if (array[i] < min[k]) min[k] = array[i];
    if (array[i] > max[k]) max[k] = array[i];
  }
  return { min, max };
}

// GlbBuilder collects glTF objects and one binary buffer. Every add method returns the index of what it added;
// primitive returns the primitive object itself, so a caller may add attributes such as COLOR_0.
export class GlbBuilder {
  constructor() {
    this.json = {
      asset: { version: '2.0', generator: 'WasBas make-g3d-assets' },
      scene: 0,
      scenes: [{ nodes: [] }],
      nodes: [],
      meshes: [],
      materials: [],
      textures: [],
      images: [],
      samplers: [],
      accessors: [],
      bufferViews: [],
      animations: [],
    };
    this.parts = [];
    this.length = 0;
  }

  push(list, def) {
    this.json[list].push(def);
    return this.json[list].length - 1;
  }

  // view appends the bytes of a typed array (or Buffer) at a 4-byte boundary as a buffer view.
  view(array, target) {
    const pad = align4(this.length) - this.length;
    if (pad > 0) {
      this.parts.push(new Uint8Array(pad));
      this.length += pad;
    }
    const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength).slice();
    const def = { buffer: 0, byteOffset: this.length, byteLength: bytes.length };
    if (target) def.target = target;
    this.parts.push(bytes);
    this.length += bytes.length;
    return this.push('bufferViews', def);
  }

  // accessor adds array as items of type ('SCALAR', 'VEC2', 'VEC3', 'VEC4'); bounds adds min and max, which glTF
  // requires for POSITION and for animation times.
  accessor(array, type, target, bounds) {
    const size = TYPE_SIZE[type];
    if (!size || array.length % size !== 0) throw new Error(`GlbBuilder: ${array.length} values do not make ${type} items`);
    const def = { bufferView: this.view(array, target), componentType: componentType(array), count: array.length / size, type: type };
    if (bounds) Object.assign(def, range(array, size));
    return this.push('accessors', def);
  }

  // primitive is a triangle primitive of geo {positions, normals?, uvs?, indices?} with material.
  primitive(geo, material) {
    const attributes = { POSITION: this.accessor(geo.positions, 'VEC3', GL.ARRAY_BUFFER, true) };
    if (geo.normals) attributes.NORMAL = this.accessor(geo.normals, 'VEC3', GL.ARRAY_BUFFER, false);
    if (geo.uvs) attributes.TEXCOORD_0 = this.accessor(geo.uvs, 'VEC2', GL.ARRAY_BUFFER, false);
    const def = { attributes: attributes, mode: GL.TRIANGLES };
    if (geo.indices) def.indices = this.accessor(geo.indices, 'SCALAR', GL.ELEMENT_ARRAY_BUFFER, false);
    if (material !== undefined) def.material = material;
    return def;
  }

  mesh(name, primitives) {
    return this.push('meshes', { name: name, primitives: primitives });
  }

  material(def) {
    return this.push('materials', def);
  }

  image(pngBytes) {
    return this.push('images', { bufferView: this.view(pngBytes), mimeType: 'image/png' });
  }

  sampler(def) {
    return this.push('samplers', def);
  }

  texture(image, sampler) {
    const def = { source: image };
    if (sampler !== undefined) def.sampler = sampler;
    return this.push('textures', def);
  }

  // node adds a node; root puts it into the default scene.
  node(def, root) {
    const index = this.push('nodes', def);
    if (root) this.json.scenes[0].nodes.push(index);
    return index;
  }

  // animation adds a clip; a channel is {node, path: 'translation' | 'rotation' | 'scale', times, values,
  // interpolation = 'LINEAR'} with Float32Array times (seconds) and values (VEC4 quaternions for rotation).
  animation(name, channels) {
    const samplers = [];
    const targets = [];
    for (const ch of channels) {
      samplers.push({
        input: this.accessor(ch.times, 'SCALAR', undefined, true),
        output: this.accessor(ch.values, ch.path === 'rotation' ? 'VEC4' : 'VEC3', undefined, false),
        interpolation: ch.interpolation || 'LINEAR',
      });
      targets.push({ sampler: samplers.length - 1, target: { node: ch.node, path: ch.path } });
    }
    return this.push('animations', { name: name, channels: targets, samplers: samplers });
  }

  // toGLB drops the empty top-level lists and returns the GLB bytes.
  toGLB() {
    const json = {};
    for (const [key, value] of Object.entries(this.json)) {
      if (!Array.isArray(value) || value.length > 0) json[key] = value;
    }
    const bin = new Uint8Array(align4(this.length));
    let at = 0;
    for (const part of this.parts) {
      bin.set(part, at);
      at += part.length;
    }
    if (bin.length > 0) json.buffers = [{ byteLength: bin.length }];
    return glb(json, bin);
  }
}

// Each box face is [normal, u axis, v axis] with u x v = normal, so the corners below run counter-clockwise seen from
// outside. A corner is [u sign, v sign, texture u, texture v]; glTF texture v runs down from the image top.
const BOX_FACES = [
  [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
  [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
  [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
  [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
  [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
];
const BOX_CORNERS = [[-1, -1, 0, 1], [1, -1, 1, 1], [1, 1, 1, 0], [-1, 1, 0, 0]];

// box is an sx x sy x sz box around the origin: 24 vertices with normals and a full texture per face.
export function box(sx, sy, sz) {
  const half = [sx / 2, sy / 2, sz / 2];
  const positions = new Float32Array(72);
  const normals = new Float32Array(72);
  const uvs = new Float32Array(48);
  const indices = new Uint16Array(36);
  let p = 0;
  let t = 0;
  let i = 0;
  BOX_FACES.forEach(([n, u, v], face) => {
    for (const [su, sv, tu, tv] of BOX_CORNERS) {
      for (let k = 0; k < 3; k++) {
        positions[p + k] = (n[k] + su * u[k] + sv * v[k]) * half[k];
        normals[p + k] = n[k];
      }
      p += 3;
      uvs[t++] = tu;
      uvs[t++] = tv;
    }
    for (const o of [0, 1, 2, 0, 2, 3]) indices[i++] = 4 * face + o;
  });
  return { positions, normals, uvs, indices };
}

// checker is size x size opaque RGBA pixels of cell-pixel squares in the colours a and b (0xRRGGBB), a at the
// top left.
export function checker(size, cell, a, b) {
  const px = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const c = ((Math.floor(x / cell) + Math.floor(y / cell)) & 1) === 0 ? a : b;
      const j = 4 * (y * size + x);
      px[j] = (c >> 16) & 255;
      px[j + 1] = (c >> 8) & 255;
      px[j + 2] = c & 255;
      px[j + 3] = 255;
    }
  }
  return px;
}

// writeAsset writes one file below the cap and prints its repo-relative path, size and SHA-256.
export function writeAsset(dir, name, bytes) {
  if (bytes.length > FILE_CAP) throw new Error(`${name}: ${bytes.length} bytes is above the cap of ${FILE_CAP}`);
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  writeFileSync(file, bytes);
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  console.log(`make-g3d-assets: ${rel} ${bytes.length} bytes sha256 ${createHash('sha256').update(bytes).digest('hex')}`);
  return file;
}

// cubeGlb is the 1 m fixture cube: with a texture, material Checker (8-pixel red and yellow squares, metallic 0,
// roughness 0.6); without one, material Plain. required names an extension the file then uses and requires.
function cubeGlb(textured, required) {
  const b = new GlbBuilder();
  let material;
  if (textured) {
    const image = b.image(png(64, 64, checker(64, 8, 0xe02020, 0xf0d020)));
    const sampler = b.sampler({ magFilter: GL.LINEAR, minFilter: GL.LINEAR_MIPMAP_LINEAR, wrapS: GL.REPEAT, wrapT: GL.REPEAT });
    const texture = b.texture(image, sampler);
    material = b.material({ name: 'Checker', pbrMetallicRoughness: { baseColorTexture: { index: texture }, metallicFactor: 0, roughnessFactor: 0.6 } });
  } else {
    material = b.material({ name: 'Plain', pbrMetallicRoughness: { baseColorFactor: [0.8, 0.8, 0.8, 1], metallicFactor: 0, roughnessFactor: 0.6 } });
  }
  const mesh = b.mesh('Cube', [b.primitive(box(1, 1, 1), material)]);
  b.node({ name: 'Cube', mesh: mesh }, true);
  if (required) {
    b.json.extensionsUsed = [required];
    b.json.extensionsRequired = [required];
  }
  return b.toGLB();
}

// writeFixtures writes the GLB fixtures of the unit and browser tests (P6 Part 0 §11, §13 C3).
function writeFixtures(dir) {
  writeAsset(dir, 'lit-cube.glb', cubeGlb(true, ''));
  writeAsset(dir, 'draco-required.glb', cubeGlb(false, 'KHR_draco_mesh_compression'));
}

// MODES maps a command-line flag to its default directory and writer.
export const MODES = new Map([
  ['--fixtures', { dir: path.join(ROOT, 'internal', 'wasbas', 'testdata', 'g3d'), write: writeFixtures }],
]);
// F2 adds its demo mode below this line (P6 Part C contract).
MODES.set('--demos', { dir: path.join(ROOT, 'internal', 'wasbas', 'examples'), write: writeDemos });

// ---- P6 Part F2: the assets of the 3D demos (P6 Part 0 §10.2, P6-15, P6-16; Part F contract F.3, F.4) ----
// Every sound is mono 16-bit at RATE and original synthesis. A loop is seamless (tones with whole periods, noise
// folded over its end); a one-shot fades out over its last 5 ms. Seeds are fixed, so each run writes the same bytes.

// DEMO_CAP is the cap of all assets of one demo (P6-15); CLIP is the length of the orrery clip "Orbit" in seconds.
const DEMO_CAP = 1024 * 1024;
const RATE = 22050;
const TAU = 2 * Math.PI;
const CLIP = 120;

// writeDemos builds the files of each demo, checks the demo cap, then writes <dir>/<demo>/assets/<name>.
function writeDemos(dir) {
  for (const [id, make] of [['cascade', cascadeAssets], ['orrery', orreryAssets], ['neoncity', neoncityAssets]]) {
    const files = make();
    const total = files.reduce((sum, [, bytes]) => sum + bytes.length, 0);
    if (total > DEMO_CAP) throw new Error(`${id}: ${total} bytes of assets is above the demo cap of ${DEMO_CAP}`);
    for (const [name, bytes] of files) writeAsset(path.join(dir, id, 'assets'), name, bytes);
  }
}

function cascadeAssets() {
  return [
    ['clack1.wav', wav(finish(clack(1850, 420, 1)), RATE)],
    ['clack2.wav', wav(finish(clack(2250, 520, 2)), RATE)],
    ['clack3.wav', wav(finish(clack(2700, 600, 3)), RATE)],
    ['knock.wav', wav(finish(knock()), RATE)],
    ['roll.wav', wav(roll(), RATE)],
  ];
}

function orreryAssets() {
  return [['orrery.glb', orreryGlb()], ['tick.wav', wav(tick(), RATE)], ['chime.wav', wav(finish(chime()), RATE)]];
}

function neoncityAssets() {
  return [['hum.wav', wav(hum(), RATE)], ['rain.wav', wav(rain(), RATE)], ['siren.wav', wav(siren(), RATE)], ['whoosh.wav', wav(whoosh(), RATE)]];
}

// rng is mulberry32: a seeded generator of numbers in [0, 1).
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const white = (rnd) => () => rnd() * 2 - 1;

// lowpass and highpass are one-pole filters that work in place; hz is the cutoff.
function lowpass(x, hz) {
  const a = 1 - Math.exp((-TAU * hz) / RATE);
  let y = 0;
  for (let i = 0; i < x.length; i++) {
    y += a * (x[i] - y);
    x[i] = y;
  }
  return x;
}

function highpass(x, hz) {
  const a = 1 - Math.exp((-TAU * hz) / RATE);
  let y = 0;
  for (let i = 0; i < x.length; i++) {
    y += a * (x[i] - y);
    x[i] -= y;
  }
  return x;
}

// bandpass is a Chamberlin state-variable filter in place; hz(i) is the centre at sample i (below RATE / 6).
function bandpass(x, hz, damp) {
  let low = 0;
  let band = 0;
  for (let i = 0; i < x.length; i++) {
    const f = 2 * Math.sin((Math.PI * hz(i)) / RATE);
    low += f * band;
    band += f * (x[i] - low - damp * band);
    x[i] = band;
  }
  return x;
}

// finish scales x to the peak level; fade also ramps the last 5 ms to silence (not for loops).
function finish(x, level = 0.9, fade = true) {
  const n = fade ? Math.min(x.length, Math.round(0.005 * RATE)) : 0;
  for (let i = 0; i < n; i++) x[x.length - 1 - i] *= i / n;
  let peak = 0;
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  if (peak > 0) for (let i = 0; i < x.length; i++) x[i] *= level / peak;
  return x;
}

// seamless folds the part of x after seconds back over its start with an equal-power crossfade of fade seconds, so
// noise loops without a click.
function seamless(x, seconds, fade) {
  const n = Math.round(seconds * RATE);
  const f = Math.min(Math.round(fade * RATE), x.length - n);
  const out = x.slice(0, n);
  for (let i = 0; i < f; i++) {
    const g = (i / f) * (Math.PI / 2);
    out[i] = x[i] * Math.sin(g) + x[n + i] * Math.cos(g);
  }
  return out;
}

// clack is a domino striking the next: a click, four plastic modes from f0 and the knock of the body at body Hz.
function clack(f0, body, seed) {
  const rnd = rng(seed);
  return synth(0.12, RATE, (t) => {
    let s = 0.9 * Math.sin(TAU * body * t) * Math.exp(-t * 70) + (rnd() * 2 - 1) * Math.exp(-t * 900);
    [1, 1.58, 2.31, 3.37].forEach((r, k) => {
      s += (Math.sin(TAU * f0 * r * t) * Math.exp(-t * (60 + 35 * k))) / (k + 1);
    });
    return s;
  });
}

// knock is a glass marble striking stone: a bright tink over a short low knock.
function knock() {
  const rnd = rng(4);
  return synth(0.3, RATE, (t) =>
    Math.sin(TAU * 2400 * t) * Math.exp(-t * 22) + 0.5 * Math.sin(TAU * 6624 * t) * Math.exp(-t * 40) +
    0.8 * Math.sin(TAU * 260 * t) * Math.exp(-t * 60) + 0.6 * (rnd() * 2 - 1) * Math.exp(-t * 1200));
}

// roll is a marble rolling over tiles, a 2 s loop: a deep rumble with a faint joint click every 0.25 s.
function roll() {
  const rnd = rng(7);
  const x = seamless(lowpass(lowpass(synth(2.1, RATE, white(rnd)), 380), 380), 2, 0.1);
  for (let i = 0; i < x.length; i++) {
    const t = (i / RATE) % 0.25;
    x[i] = x[i] * (0.8 + 0.2 * Math.sin((TAU * 3 * i) / RATE)) + 0.025 * Math.sin(TAU * 1700 * t) * Math.exp(-t * 300);
  }
  return finish(x, 0.7, false);
}

// tick is the clockwork of the orrery, a 1 s loop: a tick at 0 s, a lower tock at 0.5 s and a soft whirr under both.
function tick() {
  const rnd = rng(11);
  const x = seamless(lowpass(synth(1.05, RATE, white(rnd)), 900), 1, 0.05);
  for (let i = 0; i < x.length; i++) {
    const s = i / RATE;
    const t = s % 0.5;
    const [a, b] = s < 0.5 ? [3100, 4300] : [2500, 3600];
    const click = Math.exp(-t * 130) * (Math.sin(TAU * a * t) + 0.6 * Math.sin(TAU * b * t)) + 0.4 * (rnd() * 2 - 1) * Math.exp(-t * 600);
    x[i] = 0.25 * x[i] * (1 + 0.5 * Math.sin(TAU * 4 * s)) + 0.03 * Math.sin(TAU * 120 * s) + click;
  }
  return finish(x, 0.8, false);
}

// chime is a struck brass bell bar, 3 s: partials 1, 3.93 and 9.61 of G5 (784 Hz), a detuned twin and a soft fifth.
function chime() {
  const partials = [[784, 1, 1.6], [787.1, 0.5, 1.9], [3081, 0.35, 4], [7534, 0.12, 9], [1176, 0.25, 2.2]];
  return synth(3, RATE, (t) => Math.min(1, t / 0.003) * partials.reduce((s, [f, a, d]) => s + a * Math.sin(TAU * f * t) * Math.exp(-t * d), 0));
}

// hum is the city at night, a 4 s loop: a deep rumble, mains hum and a drone whose two top tones beat every 2 s.
function hum() {
  const rnd = rng(21);
  const x = seamless(lowpass(lowpass(synth(4.3, RATE, white(rnd)), 140), 140), 4, 0.3);
  const tones = [[50, 0.1], [100, 0.05], [150, 0.03], [110, 0.06], [165, 0.035], [220, 0.03], [220.5, 0.03]];
  for (let i = 0; i < x.length; i++) {
    const t = i / RATE;
    x[i] *= 6;
    for (const [f, a] of tones) x[i] += a * Math.sin(TAU * f * t);
  }
  return finish(x, 0.7, false);
}

// rain is steady rain on streets and roofs, a 4 s loop: a band of hiss and about 60 small drops a second.
function rain() {
  const rnd = rng(31);
  const x = highpass(lowpass(synth(4.3, RATE, white(rnd)), 6000), 1200);
  for (let k = 0; k < 260; k++) {
    const start = Math.floor(rnd() * (x.length - 2000));
    const f = 1400 + 2600 * rnd();
    const a = 0.15 + 0.35 * rnd();
    for (let i = 0; i < 2000; i++) x[start + i] += a * Math.sin((TAU * f * i) / RATE) * Math.exp(-i / 90);
  }
  return finish(seamless(x, 4, 0.3), 0.6, false);
}

// siren is a far-away siren, 4 s: a wail from 650 to 1350 Hz and back, twice, dulled by distance, with three echoes.
function siren() {
  let phase = 0;
  const x = lowpass(lowpass(synth(4, RATE, (t) => {
    phase += (TAU * (1000 - 350 * Math.cos(Math.PI * t))) / RATE;
    return Math.min(1, t / 0.6) * Math.min(1, (4 - t) / 0.9) * (Math.sin(phase) + 0.3 * Math.sin(3 * phase));
  }), 1800), 2400);
  const out = x.slice();
  for (const [delay, gain] of [[0.11, 0.5], [0.23, 0.35], [0.37, 0.25]]) {
    const d = Math.round(delay * RATE);
    for (let i = d; i < out.length; i++) out[i] += gain * x[i - d];
  }
  return finish(out);
}

// whoosh is a flying car passing, 1.4 s: air through a band sweeping 400, 2500 and 600 Hz and a falling engine tone.
function whoosh() {
  const rnd = rng(41);
  const peak = 0.55;
  const centre = (i) => {
    const t = i / RATE;
    return t < peak ? 400 + 2100 * (t / peak) ** 2 : 600 + 1900 * Math.exp(-(t - peak) * 5);
  };
  const x = bandpass(synth(1.4, RATE, white(rnd)), centre, 0.5);
  let phase = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / RATE;
    phase += (TAU * (t < peak ? 180 : 120 + 60 * Math.exp(-(t - peak) * 8))) / RATE;
    const env = t < peak ? Math.sin((Math.PI / 2) * (t / peak)) ** 2 : Math.exp(-(t - peak) * 4.5);
    x[i] = env * (x[i] + 0.3 * Math.sin(phase));
  }
  return finish(x);
}

// noise2 is tileable 2D value noise over a period x period grid, smoothly interpolated, values 0..1.
function noise2(period, rnd) {
  const grid = Float32Array.from({ length: period * period }, rnd);
  const at = (i, j) => grid[(((j % period) + period) % period) * period + (((i % period) + period) % period)];
  const s = (f) => f * f * (3 - 2 * f);
  return (x, y) => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const fx = s(x - i);
    const fy = s(y - j);
    const top = at(i, j) + (at(i + 1, j) - at(i, j)) * fx;
    const bottom = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * fx;
    return top + (bottom - top) * fy;
  };
}

// fbm2 sums octaves of noise2; octave k has period period * 2^k, so the sum tiles over period.
function fbm2(period, octaves, rnd) {
  const layers = Array.from({ length: octaves }, (_, k) => noise2(period << k, rnd));
  return (x, y) => {
    let sum = 0;
    let weight = 0.5;
    let total = 0;
    layers.forEach((n, k) => {
      sum += weight * n(x * (1 << k), y * (1 << k));
      total += weight;
      weight /= 2;
    });
    return sum / total;
  };
}

// paint fills an RGB image of size x size from colour(x, y) -> [r, g, b] (sRGB 0..255) and encodes it as PNG.
function paint(size, colour) {
  const px = new Uint8Array(size * size * 3);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const c = colour(x, y);
      for (let k = 0; k < 3; k++) px[3 * (y * size + x) + k] = Math.max(0, Math.min(255, Math.round(c[k])));
    }
  }
  return png(size, size, px, 3);
}

// brassTexture is brushed brass that tiles: fine streaks along u over soft darker patches.
function brassTexture() {
  const rnd = rng(51);
  const rows = Float32Array.from({ length: 256 }, rnd);
  const patch = fbm2(4, 4, rnd);
  return paint(256, (x, y) => {
    const streak = 0.5 * rows[y] + 0.25 * rows[(y + 1) & 255] + 0.25 * rows[(y + 255) & 255];
    const shade = 0.8 + 0.14 * streak + 0.1 * patch(x / 64, y / 64);
    return [226 * shade, 184 * shade, 104 * shade];
  });
}

// woodTexture is dark walnut that tiles: growth rings across u, bent by noise, with fine fibres along v.
function woodTexture() {
  const rnd = rng(61);
  const warp = fbm2(4, 3, rnd);
  const fibre = noise2(16, rnd);
  return paint(256, (x, y) => {
    const ring = ((x / 256) * 14 + 1.6 * warp(x / 64, y / 64)) % 1;
    const late = Math.abs(ring * 2 - 1) ** 4;
    const f = 0.92 + 0.08 * fibre(x / 2, y / 16);
    return [(96 + 52 * (1 - late)) * f, (56 + 34 * (1 - late)) * f, (32 + 20 * (1 - late)) * f];
  });
}

// dialTexture is the star dial, UV 0..1 across the disc: night-blue enamel with stars, a gold zodiac band of 72 ticks
// (longer every 30 degrees), 12 diamonds and three gold rings.
function dialTexture() {
  const rnd = rng(71);
  const stars = new Float32Array(256 * 256);
  for (let k = 0; k < 170; k++) {
    const r = 0.12 + 0.64 * Math.sqrt(rnd());
    const a = TAU * rnd();
    const cx = 128 + 128 * r * Math.cos(a);
    const cy = 128 + 128 * r * Math.sin(a);
    const b = 0.35 + 0.65 * rnd() ** 3;
    for (let y = Math.floor(cy) - 3; y <= Math.floor(cy) + 3; y++) {
      for (let x = Math.floor(cx) - 3; x <= Math.floor(cx) + 3; x++) {
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        const flare = b > 0.75 ? 0.6 * Math.exp(-4 * Math.min(dx * dx, dy * dy) - Math.hypot(dx, dy)) : 0;
        stars[y * 256 + x] += b * (Math.exp(-(dx * dx + dy * dy) / 0.7) + flare);
      }
    }
  }
  const cover = (d) => Math.max(0, Math.min(1, d + 0.5));
  const gold = [232, 186, 96];
  return paint(256, (x, y) => {
    const dx = x + 0.5 - 128;
    const dy = y + 0.5 - 128;
    const r = Math.hypot(dx, dy) / 128;
    const turn = (Math.atan2(dy, dx) / TAU + 1) % 1;
    const band = (r0, r1) => cover(Math.min(r - r0, r1 - r) * 128);
    const tick = (n) => (Math.abs(((turn * n + 0.5) % 1) - 0.5) / n) * TAU * r * 128;
    const gap = (n) => (Math.abs(((turn * n) % 1) - 0.5) / n) * TAU * r * 128;
    let g = Math.max(band(0.955, 0.985), band(0.8, 0.808), band(0.862, 0.866));
    g = Math.max(g, band(0.9, 0.95) * cover(0.6 - tick(72)), band(0.866, 0.95) * cover(1.1 - tick(12)));
    g = Math.max(g, cover(3 * (1 - Math.abs(r - 0.833) * 42 - gap(12) / 4.5)));
    const s = Math.min(1, stars[y * 256 + x]);
    const base = [12 + 14 * (1 - r), 20 + 18 * (1 - r), 48 + 34 * (1 - r)];
    return base.map((v, k) => v + (gold[k] - v) * g + (255 - v) * s * (k === 2 ? 1 : 0.88));
  });
}

// geo packs vertex lists into the typed arrays GlbBuilder.primitive takes.
function geo(positions, normals, uvs, indices) {
  const Index = positions.length / 3 > 65535 ? Uint32Array : Uint16Array;
  return { positions: Float32Array.from(positions), normals: Float32Array.from(normals), uvs: Float32Array.from(uvs), indices: Index.from(indices) };
}

// lathe turns profile points [r, y] or [r, y, nr, ny] around the Y axis in seg segments (x = r cos a, z = -r sin a).
// The profile runs with the solid on its left (outward along the bottom, up the outside, inward along the top), so
// faces point out. u runs around, v along the profile. A point given twice makes a hard edge; nr, ny set the normal.
function lathe(profile, seg) {
  const same = (p, q) => p[0] === q[0] && p[1] === q[1];
  const lengths = [0];
  for (let k = 1; k < profile.length; k++) lengths.push(lengths[k - 1] + Math.hypot(profile[k][0] - profile[k - 1][0], profile[k][1] - profile[k - 1][1]));
  const total = lengths[lengths.length - 1] || 1;
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  profile.forEach((p, k) => {
    let nr = p[2];
    let ny = p[3];
    if (nr === undefined) {
      const a = k > 0 && !same(profile[k - 1], p) ? profile[k - 1] : p;
      const b = k < profile.length - 1 && !same(p, profile[k + 1]) ? profile[k + 1] : p;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      nr = (b[1] - a[1]) / len;
      ny = -(b[0] - a[0]) / len;
    }
    for (let j = 0; j <= seg; j++) {
      const th = (TAU * j) / seg;
      positions.push(p[0] * Math.cos(th), p[1], -p[0] * Math.sin(th));
      normals.push(nr * Math.cos(th), ny, -nr * Math.sin(th));
      uvs.push(j / seg, lengths[k] / total);
    }
  });
  for (let k = 0; k < profile.length - 1; k++) {
    if (same(profile[k], profile[k + 1])) continue;
    for (let j = 0; j < seg; j++) {
      const a = k * (seg + 1) + j;
      const d = a + seg + 1;
      if (profile[k][0] > 0) indices.push(a, a + 1, d + 1);
      if (profile[k + 1][0] > 0) indices.push(a, d + 1, d);
    }
  }
  return geo(positions, normals, uvs, indices);
}

// sphere is a unit sphere of seg segments and rings latitude rows with exact normals.
function sphere(seg, rings) {
  const profile = [];
  for (let k = 0; k <= rings; k++) {
    const phi = Math.PI * (k / rings - 0.5);
    const r = k === 0 || k === rings ? 0 : Math.cos(phi);
    profile.push([r, Math.sin(phi), r, Math.sin(phi)]);
  }
  return lathe(profile, seg);
}

// cylinder is the unit cylinder: radius 1 from y 0 to 1 with both caps.
function cylinder(seg) {
  return lathe([[0, 0, 0, -1], [1, 0, 0, -1], [1, 0, 1, 0], [1, 1, 1, 0], [1, 1, 0, 1], [0, 1, 0, 1]], seg);
}

// disc is a flat disc of radius r facing +Y with planar UVs across it.
function disc(r, seg) {
  const positions = [0, 0, 0];
  const normals = [0, 1, 0];
  const uvs = [0.5, 0.5];
  const indices = [];
  for (let j = 0; j <= seg; j++) {
    const th = (TAU * j) / seg;
    positions.push(r * Math.cos(th), 0, -r * Math.sin(th));
    normals.push(0, 1, 0);
    uvs.push(0.5 + 0.5 * Math.cos(th), 0.5 - 0.5 * Math.sin(th));
    if (j < seg) indices.push(0, j + 1, j + 2);
  }
  return geo(positions, normals, uvs, indices);
}

// gear is a spur gear of n trapezoid teeth around pitch radius r, from y 0 to h, depth the tooth height: flat top and
// bottom with planar UVs, side walls with flat normals. Tooth centres sit at (k + 0.3) / n turns, gaps at (k + 0.8) / n.
function gear(n, r, h, depth) {
  const outline = [];
  for (let k = 0; k < n; k++) {
    for (const [f, rr] of [[0, r - depth / 2], [0.15, r + depth / 2], [0.45, r + depth / 2], [0.6, r - depth / 2]]) {
      const th = (TAU * (k + f)) / n;
      outline.push([rr * Math.cos(th), -rr * Math.sin(th)]);
    }
  }
  const m = outline.length;
  const outer = 2 * (r + depth / 2);
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  for (const [y, ny] of [[h, 1], [0, -1]]) {
    const c = positions.length / 3;
    positions.push(0, y, 0);
    normals.push(0, ny, 0);
    uvs.push(0.5, 0.5);
    outline.forEach(([x, z], i) => {
      positions.push(x, y, z);
      normals.push(0, ny, 0);
      uvs.push(0.5 + x / outer, 0.5 + z / outer);
      const next = c + 1 + ((i + 1) % m);
      if (ny > 0) indices.push(c, c + 1 + i, next);
      else indices.push(c, next, c + 1 + i);
    });
  }
  outline.forEach(([x0, z0], i) => {
    const [x1, z1] = outline[(i + 1) % m];
    const len = Math.hypot(x1 - x0, z1 - z0);
    const v = positions.length / 3;
    for (const [x, y, z, u] of [[x0, 0, z0, i / m], [x1, 0, z1, (i + 1) / m], [x1, h, z1, (i + 1) / m], [x0, h, z0, i / m]]) {
      positions.push(x, y, z);
      normals.push(-(z1 - z0) / len, 0, (x1 - x0) / len);
      uvs.push(u * 8, y / h);
    }
    indices.push(v, v + 1, v + 2, v, v + 2, v + 3);
  });
  return geo(positions, normals, uvs, indices);
}

// spin is a rotation channel about Y for node: turns whole turns over CLIP seconds (negative turns run clockwise seen
// from above) from start degrees, four keys per turn, so the clip loops without a jump.
function spin(node, turns, start = 0) {
  const keys = 4 * Math.abs(turns);
  const times = new Float32Array(keys + 1);
  const values = new Float32Array(4 * (keys + 1));
  for (let k = 0; k <= keys; k++) {
    const half = ((start * Math.PI) / 180 + (Math.sign(turns) * k * Math.PI) / 2) / 2;
    times[k] = (CLIP * k) / keys;
    values.set([0, Math.sin(half), 0, Math.cos(half)], 4 * k);
  }
  return { node, path: 'rotation', times, values };
}

// PLANETS: name, orbit radius, ball radius, turns per clip, arm height (the top of its sleeve), sleeve radius and
// self-spin turns per clip. Metres; the balls ride at PLANE.
const PLANETS = [
  ['Mercury', 0.11, 0.016, 40, 0.36, 0.012, 0],
  ['Venus', 0.17, 0.024, 16, 0.33, 0.017, 0],
  ['Earth', 0.27, 0.028, 10, 0.3, 0.022, 30],
  ['Mars', 0.375, 0.022, 5, 0.27, 0.028, 30],
  ['Jupiter', 0.46, 0.05, 2, 0.24, 0.034, 48],
  ['Saturn', 0.61, 0.042, 1, 0.21, 0.04, 40],
];
const PLANE = 0.44;

// orreryGlb is the brass orrery of the orrery demo (Part F contract F.4): a walnut base, a star dial, six planets and
// a moon on arms, meshing gears, and clip 0 "Orbit". It checks the contract before it returns the bytes.
function orreryGlb() {
  const b = new GlbBuilder();
  const rnd = rng(81);
  const node = (def, parent) => {
    const index = b.node(def, parent === undefined);
    if (parent !== undefined) (b.json.nodes[parent].children ||= []).push(index);
    return index;
  };
  const at = (name, mesh, translation, scale, parent, extra) => node({ name, mesh, translation, scale, ...extra }, parent);
  const mesh = (name, prim) => b.mesh(name, [prim]);
  const yq = (deg) => [0, Math.sin((deg * Math.PI) / 360), 0, Math.cos((deg * Math.PI) / 360)];
  const zq = (deg) => [0, 0, Math.sin((deg * Math.PI) / 360), Math.cos((deg * Math.PI) / 360)];
  const sampler = b.sampler({ magFilter: GL.LINEAR, minFilter: GL.LINEAR_MIPMAP_LINEAR, wrapS: GL.REPEAT, wrapT: GL.REPEAT });
  const texture = (bytes) => ({ index: b.texture(b.image(bytes), sampler) });
  const plain = (name, rgb, metal, rough, extra) => b.material({ name, pbrMetallicRoughness: { baseColorFactor: [...rgb, 1], metallicFactor: metal, roughnessFactor: rough }, ...extra });
  const brass = b.material({ name: 'Brass', pbrMetallicRoughness: { baseColorTexture: texture(brassTexture()), metallicFactor: 1, roughnessFactor: 0.34 } });
  const wood = b.material({ name: 'Wood', pbrMetallicRoughness: { baseColorTexture: texture(woodTexture()), metallicFactor: 0, roughnessFactor: 0.5 } });
  const dialMap = texture(dialTexture());
  const dial = b.material({ name: 'Dial', pbrMetallicRoughness: { baseColorTexture: dialMap, metallicFactor: 0.2, roughnessFactor: 0.4 }, emissiveTexture: dialMap, emissiveFactor: [0.35, 0.35, 0.35] });
  const steel = plain('Steel', [0.62, 0.64, 0.66], 1, 0.28);
  const sunMat = plain('Sun', [1, 0.8, 0.4], 0, 0.6, { emissiveFactor: [1, 0.62, 0.18] });
  const painted = plain('Painted', [1, 1, 1], 0, 0.55);
  const solid = { Mercury: plain('Mercury', [0.32, 0.3, 0.28], 0, 0.8), Venus: plain('Venus', [0.85, 0.68, 0.4], 0, 0.6), Mars: plain('Mars', [0.55, 0.16, 0.06], 0, 0.8), Moon: plain('Moon', [0.55, 0.55, 0.52], 0, 0.9) };

  // One sphere geometry for every ball; a copy of its primitive changes the material or adds linear COLOR_0.
  const sph = sphere(40, 20);
  const ball = b.primitive(sph, painted);
  const tinted = (fn) => {
    const colour = new Float32Array(sph.positions.length);
    for (let i = 0; i < colour.length; i += 3) colour.set(fn(sph.positions[i], sph.positions[i + 1], sph.positions[i + 2]), i);
    return { ...ball, attributes: { ...ball.attributes, COLOR_0: b.accessor(colour, 'VEC3', GL.ARRAY_BUFFER, false) } };
  };
  const land = fbm2(8, 4, rnd);
  const lon = (x, z) => (Math.atan2(-z, x) / TAU + 1) % 1;
  const balls = {
    Earth: tinted((x, y, z) => {
      if (Math.abs(y) > 0.86) return [0.85, 0.88, 0.92];
      const n = land(lon(x, z) * 8, (y + 1) * 4);
      return n > 0.53 ? [0.06 + 0.5 * (n - 0.53), 0.16, 0.04] : [0.02, 0.07, 0.2 + 0.15 * n];
    }),
    Jupiter: tinted((x, y, z) => {
      const band = 0.5 + 0.5 * Math.sin(y * 13 + 2.2 * (land(lon(x, z) * 8, y * 2 + 9) - 0.5));
      const spot = Math.max(0, 1 - Math.hypot((lon(x, z) - 0.3) * 9, (y + 0.36) * 14));
      return [0.62 + 0.25 * band, 0.42 + 0.2 * band, 0.24 + 0.18 * band].map((c, k) => c + ([0.55, 0.12, 0.05][k] - c) * spot);
    }),
    Saturn: tinted((x, y) => [0.7, 0.58, 0.34].map((c) => c * (0.9 + 0.12 * Math.sin(y * 9)))),
    Mercury: { ...ball, material: solid.Mercury },
    Venus: { ...ball, material: solid.Venus },
    Mars: { ...ball, material: solid.Mars },
  };
  const ringGeo = lathe([0.092, 0.088, 0.084, 0.08, 0.0765, 0.0755, 0.0725, 0.0715, 0.068, 0.064, 0.06, 0.056, 0.052].map((r) => [r, 0, 0, 1]), 64);
  const ringColour = new Float32Array(ringGeo.positions.length);
  for (let i = 0; i < ringColour.length; i += 3) {
    const r = Math.hypot(ringGeo.positions[i], ringGeo.positions[i + 2]);
    const c = r > 0.072 && r < 0.076 ? 0.06 : 0.62 + 0.25 * Math.sin(r * 700);
    ringColour.set([c, 0.86 * c, 0.64 * c], i);
  }
  const ringPrim = b.primitive(ringGeo, plain('Rings', [1, 1, 1], 0, 0.7, { doubleSided: true }));
  ringPrim.attributes.COLOR_0 = b.accessor(ringColour, 'VEC3', GL.ARRAY_BUFFER, false);
  const tube = b.primitive(cylinder(32), brass);
  const tubeMesh = mesh('Tube', tube);
  const steelMesh = mesh('SteelTube', { ...tube, material: steel });
  const barMesh = mesh('Bar', b.primitive(box(1, 1, 1), brass));

  const base = [[0, 0], [0.6, 0], [0.6, 0], [0.62, 0.015], [0.62, 0.015], [0.62, 0.085], [0.62, 0.085], [0.59, 0.1], [0.59, 0.1], [0, 0.1]];
  at('Base', mesh('Base', b.primitive(lathe(base, 64), wood)));
  const plate = [[0.56, 0.1], [0.56, 0.112], [0.56, 0.112], [0.545, 0.118], [0.545, 0.118], [0.5, 0.118], [0.5, 0.118], [0.5, 0.116]];
  at('Plate', mesh('Plate', b.primitive(lathe(plate, 64), brass)));
  at('Dial', mesh('Dial', b.primitive(disc(0.5, 96), dial)), [0, 0.116, 0]);
  at('SunPost', steelMesh, [0, 0.116, 0], [0.007, 0.264, 0.007]);
  const sun = node({ name: 'Sun', translation: [0, PLANE, 0] });
  at('SunBall', mesh('SunBall', { ...ball, material: sunMat }), undefined, [0.065, 0.065, 0.065], sun);

  const channels = [];
  for (const [name, orbit, radius, turns, top, sleeve, selfTurns] of PLANETS) {
    at('Sleeve' + name, tubeMesh, [0, 0.116, 0], [sleeve, top - 0.116, sleeve]);
    const pivot = node({ name });
    channels.push(spin(pivot, turns));
    at('Collar' + name, tubeMesh, [0, top - 0.012, 0], [sleeve + 0.006, 0.016, sleeve + 0.006], pivot);
    at('Arm' + name, barMesh, [(orbit + sleeve) / 2, top - 0.004, 0], [orbit - sleeve, 0.007, 0.009], pivot);
    at('Post' + name, tubeMesh, [orbit, top - 0.004, 0], [0.0035, PLANE - top + 0.004, 0.0035], pivot);
    const tilt = { Earth: 23.4, Saturn: 26.7 }[name];
    const holder = tilt ? node({ name: name + 'Tilt', translation: [orbit, PLANE, 0], rotation: zq(tilt) }, pivot) : pivot;
    const ballNode = at(name + 'Ball', mesh(name + 'Ball', balls[name]), tilt ? undefined : [orbit, PLANE, 0], [radius, radius, radius], holder);
    if (selfTurns) channels.push(spin(ballNode, selfTurns));
    if (name === 'Saturn') at('SaturnRings', mesh('SaturnRings', ringPrim), undefined, undefined, holder);
    if (name === 'Earth') {
      const moonArm = node({ name: 'MoonArm', translation: [orbit, PLANE, 0] }, pivot);
      channels.push(spin(moonArm, 60));
      at('MoonRod', barMesh, [0.03, 0, 0], [0.06, 0.003, 0.003], moonArm);
      const moon = node({ name: 'Moon', translation: [0.06, 0, 0] }, moonArm);
      at('MoonBall', mesh('MoonBall', { ...ball, material: solid.Moon }), undefined, [0.01, 0.01, 0.01], moon);
    }
  }

  // GearMain (48 teeth, Earth's sleeve) drives four 16-tooth pinions at radius 0.2: a main tooth faces each pinion
  // (start 5.25 degrees) and a pinion gap faces the main gear (start 4.5 degrees), so they mesh at every key.
  const gearNode = (name, meshIndex, translation, start) => at(name, meshIndex, translation, undefined, undefined, { rotation: yq(start) });
  channels.push(spin(gearNode('GearMain', mesh('GearMain', b.primitive(gear(48, 0.15, 0.012, 0.014), brass)), [0, 0.122, 0], 5.25), 10, 5.25));
  const pinion = mesh('Pinion', b.primitive(gear(16, 0.05, 0.012, 0.014), brass));
  [45, 135, 225, 315].forEach((deg, k) => {
    const x = 0.2 * Math.cos((deg * Math.PI) / 180);
    const z = -0.2 * Math.sin((deg * Math.PI) / 180);
    channels.push(spin(gearNode('Pinion' + (k + 1), pinion, [x, 0.122, z], 4.5), -30, 4.5));
    at('Axle' + (k + 1), steelMesh, [x, 0.116, z], [0.006, 0.026, 0.006]);
  });
  channels.push(spin(gearNode('GearTop', mesh('GearTop', b.primitive(gear(32, 0.064, 0.01, 0.009), brass)), [0, 0.14, 0], 0), 16));
  b.animation('Orbit', channels);

  const names = b.json.nodes.map((n) => n.name);
  const tris = b.json.nodes.reduce((sum, n) => sum + (n.mesh === undefined ? 0 : b.json.accessors[b.json.meshes[n.mesh].primitives[0].indices].count / 3), 0);
  const need = ['Sun', 'SunBall', 'Mercury', 'Venus', 'Earth', 'Moon', 'Mars', 'Jupiter', 'Saturn', 'SaturnRings', 'GearMain', 'Dial'];
  if (new Set(names).size !== names.length || !names.every((n) => /^[A-Za-z0-9_]+$/.test(n)) || !need.every((n) => names.includes(n)) || tris < 5000 || b.json.materials.length < 3) {
    throw new Error('orrery.glb breaks the Part F contract (unique node names, 5000 triangles, 3 materials)');
  }
  console.log(`make-g3d-assets: orrery.glb has ${names.length} nodes, ${tris} triangles, ${b.json.materials.length} materials, ${channels.length} channels`);
  return b.toGLB();
}

// main runs one mode: argv is [flag] or [flag, '--out', dir]. It returns the exit code (2 for bad arguments).
export function main(argv) {
  const mode = MODES.get(argv[0]);
  const rest = argv.slice(1);
  const out = rest.length === 2 && rest[0] === '--out' ? path.resolve(rest[1]) : '';
  if (!mode || (rest.length !== 0 && !out)) {
    console.error('usage: node scripts/wasbas/make-g3d-assets.mjs ' + Array.from(MODES.keys()).join(' | ') + ' [--out <dir>]');
    return 2;
  }
  mode.write(out || mode.dir);
  return 0;
}

const entry = process.argv[1] ? path.resolve(process.argv[1]).toLowerCase() : '';
if (entry === fileURLToPath(import.meta.url).toLowerCase()) process.exitCode = main(process.argv.slice(2));
