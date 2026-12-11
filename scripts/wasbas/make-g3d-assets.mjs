// WasBas 3D asset generator (P6 Part 0 P6-16, P6 Part C contract C-C1). Own code on node: built-ins only: a GLB
// writer with glTF animation channels, a PNG encoder (node:zlib), a WAV writer with a small synthesizer, and the
// modes that write the test fixtures (--fixtures) and, from Part F2 on, the demo assets. The output is byte-identical
// on every run with the same Node build. The files it writes are MIT licensed, like WasBas.
// Run: node scripts/wasbas/make-g3d-assets.mjs --fixtures [--out <dir>]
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
