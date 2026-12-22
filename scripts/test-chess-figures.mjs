import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
function loadValidator() {
  try {
    return require('gltf-validator');
  } catch (error) {
    if (error?.code !== 'MODULE_NOT_FOUND' || !process.env.AURAGO_NODE_MODULES) throw error;
    return require(path.join(process.env.AURAGO_NODE_MODULES, 'gltf-validator'));
  }
}
const validator = loadValidator();

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const assetRoot = path.join(root, 'ui/3d/chess/figures-v1');
const readJSON = async file => JSON.parse((await readFile(file)).toString('utf8'));
const manifest = await readJSON(path.join(assetRoot, 'manifest.json'));
const classic = await readJSON(path.join(root, 'ui/3d/chess/v1/manifest.json'));

// 1. Manifest header
assert.equal(manifest.units, 'metres', 'figures must be authored in metres');
assert.equal(manifest.up_axis, 'Y', 'figures must be exported Y-up');
assert.equal(manifest.forward_axis, '+Z', 'figures must face +Z');
assert.equal(manifest.square_size, classic.square_size, 'figures must share the classic pack square size');
assert.ok(manifest.budget_bytes > 0, 'manifest must declare a byte budget');

const sides = ['white', 'black'];
const pieces = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
const withAttack = new Set(['pawn', 'rook', 'knight', 'king']);
const figureNames = sides.flatMap(side => pieces.map(piece => `${side}-${piece}`));
assert.deepEqual(Object.keys(manifest.figures).sort(), figureNames.slice().sort(), 'manifest must list exactly the 12 figures');
const notice = await readFile(path.join(assetRoot, 'NOTICE.txt'));
assert.ok(notice.length > 0, 'NOTICE.txt must not be empty');

function parseGLB(bytes) {
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
  assert.equal(bytes.readUInt32LE(4), 2);
  assert.equal(bytes.readUInt32LE(8), bytes.length);
  let offset = 12;
  let json = null;
  let binary = null;
  while (offset < bytes.length) {
    const length = bytes.readUInt32LE(offset);
    const type = bytes.readUInt32LE(offset + 4);
    offset += 8;
    const chunk = bytes.subarray(offset, offset + length);
    if (type === 0x4e4f534a) json = JSON.parse(chunk.toString('utf8').replace(/[\u0000 ]+$/, ''));
    if (type === 0x004e4942) binary = chunk;
    offset += length;
  }
  assert.ok(json && binary, 'GLB must contain embedded JSON and binary chunks');
  assert.ok(json.buffers.every(buffer => !buffer.uri), 'GLB buffers must stay embedded');
  assert.ok((json.images ?? []).every(image => !image.uri), 'GLB images must stay embedded');
  return { json, binary };
}

// Column-major 4x4 helpers (glTF convention).
function multiply(a, b) {
  const out = new Array(16).fill(0);
  for (let col = 0; col < 4; col += 1) {
    for (let row = 0; row < 4; row += 1) {
      let sum = 0;
      for (let k = 0; k < 4; k += 1) sum += a[k * 4 + row] * b[col * 4 + k];
      out[col * 4 + row] = sum;
    }
  }
  return out;
}

function localMatrix(node) {
  if (node.matrix) return node.matrix.slice();
  const [x, y, z, w] = node.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = node.scale ?? [1, 1, 1];
  const [tx, ty, tz] = node.translation ?? [0, 0, 0];
  return [
    (1 - 2 * (y * y + z * z)) * sx, (2 * (x * y + z * w)) * sx, (2 * (x * z - y * w)) * sx, 0,
    (2 * (x * y - z * w)) * sy, (1 - 2 * (x * x + z * z)) * sy, (2 * (y * z + x * w)) * sy, 0,
    (2 * (x * z + y * w)) * sz, (2 * (y * z - x * w)) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

function transformPoint(m, p) {
  return [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
  ];
}

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function worldMatrix(json, nodeIndex) {
  const parent = new Map();
  json.nodes.forEach((node, index) => (node.children ?? []).forEach(child => parent.set(child, index)));
  const chain = [nodeIndex];
  for (let at = parent.get(nodeIndex); at !== undefined; at = parent.get(at)) chain.unshift(at);
  let world = IDENTITY;
  for (const index of chain) world = multiply(world, localMatrix(json.nodes[index]));
  return world;
}

function accessorData(json, binary, accessor, components) {
  const view = json.bufferViews[accessor.bufferView];
  const sizes = { 5121: 1, 5123: 2, 5126: 4 };
  const size = sizes[accessor.componentType];
  assert.ok(size, 'unsupported accessor component type ' + accessor.componentType);
  const stride = view.byteStride ?? size * components;
  const start = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const out = [];
  for (let i = 0; i < accessor.count; i += 1) {
    const row = [];
    for (let c = 0; c < components; c += 1) {
      const at = start + i * stride + c * size;
      if (accessor.componentType === 5126) row.push(binary.readFloatLE(at));
      else {
        const raw = size === 1 ? binary.readUInt8(at) : binary.readUInt16LE(at);
        row.push(accessor.normalized ? raw / (size === 1 ? 255 : 65535) : raw);
      }
    }
    out.push(row);
  }
  return out;
}

// Bind-pose vertices in scene space. Skinned meshes ignore their own node transform, so
// position = sum(weight * jointWorld * inverseBind * vertex), which also folds in the
// armature node's uniform scale and translation.
function skinnedWorldPoints(json, binary) {
  const nodeIndex = json.nodes.findIndex(node => node.mesh !== undefined && node.skin !== undefined);
  assert.ok(nodeIndex >= 0, 'figure needs a skinned mesh node');
  const skin = json.skins[json.nodes[nodeIndex].skin];
  const ibms = accessorData(json, binary, json.accessors[skin.inverseBindMatrices], 16);
  const skinMatrices = skin.joints.map((joint, i) => multiply(worldMatrix(json, joint), ibms[i]));
  const points = [];
  for (const primitive of json.meshes[json.nodes[nodeIndex].mesh].primitives) {
    const attrs = primitive.attributes;
    assert.ok(attrs.POSITION !== undefined && attrs.JOINTS_0 !== undefined && attrs.WEIGHTS_0 !== undefined, 'skinned primitive needs POSITION, JOINTS_0 and WEIGHTS_0');
    const positions = accessorData(json, binary, json.accessors[attrs.POSITION], 3);
    const joints = accessorData(json, binary, json.accessors[attrs.JOINTS_0], 4);
    const weights = accessorData(json, binary, json.accessors[attrs.WEIGHTS_0], 4);
    positions.forEach((position, i) => {
      const sum = [0, 0, 0];
      let weightSum = 0;
      for (let k = 0; k < 4; k += 1) {
        if (!weights[i][k]) continue;
        const moved = transformPoint(skinMatrices[joints[i][k]], position);
        for (let axis = 0; axis < 3; axis += 1) sum[axis] += moved[axis] * weights[i][k];
        weightSum += weights[i][k];
      }
      assert.ok(Math.abs(weightSum - 1) < 0.01, 'vertex weights must sum to 1');
      points.push(sum.map(v => v / weightSum));
    });
  }
  assert.ok(points.length, 'figure must carry vertex positions');
  return points;
}

function triangleCount(json) {
  let total = 0;
  for (const mesh of json.meshes ?? []) {
    for (const primitive of mesh.primitives) {
      assert.ok(primitive.indices !== undefined, 'primitives must be indexed');
      total += json.accessors[primitive.indices].count / 3;
    }
  }
  return total;
}

function animationDuration(json, animation) {
  let max = 0;
  for (const sampler of animation.samplers) {
    const accessor = json.accessors[sampler.input];
    assert.ok(accessor.max, 'animation inputs must carry max bounds');
    max = Math.max(max, accessor.max[0]);
  }
  return max;
}

let total = 0;
let clipCount = 0;
const heights = {};
for (const name of figureNames) {
  const piece = name.split('-')[1];
  const entry = manifest.figures[name];
  assert.equal(entry.file, `${name}.glb`, `${name}: unexpected file name`);
  const bytes = await readFile(path.join(assetRoot, entry.file));
  assert.equal(bytes.length, entry.bytes, `${name}: manifest byte count mismatch`);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), entry.sha256, `${name}: manifest hash mismatch`);

  const { json, binary } = parseGLB(bytes);

  assert.equal((json.skins ?? []).length, 1, `${name}: exactly one skin expected`);
  const joints = json.skins[0].joints.length;
  assert.equal(joints, entry.joints, `${name}: manifest joints ${entry.joints} != ${joints}`);
  assert.ok(joints <= 71, `${name}: ${joints} joints exceed the 71 joint limit`);

  const triangles = triangleCount(json);
  assert.equal(triangles, entry.triangles, `${name}: manifest triangles ${entry.triangles} != ${triangles}`);
  /* the kings' capes and hair need the finer mesh in the close-ups of the capture duels */
  const triangleLimit = piece === 'king' ? 12000 : 8000;
  assert.ok(triangles <= triangleLimit, `${name}: ${triangles} triangles exceed ${triangleLimit}`);

  const clipKeys = Object.keys(entry.clips);
  const animations = json.animations ?? [];
  assert.deepEqual(animations.map(a => a.name).sort(), clipKeys.slice().sort(), `${name}: animation names must match manifest clips`);
  for (const required of ['idle', 'walk', 'fall']) assert.ok(clipKeys.includes(required), `${name}: missing ${required} clip`);
  for (const required of ['cheer', 'cheer_loop']) assert.ok(entry.clips[required] > 0, `${name}: missing or empty ${required} clip`);
  assert.ok(entry.clips.cheer_loop < entry.clips.cheer, `${name}: cheer_loop must be shorter than cheer`);
  assert.equal(clipKeys.includes('attack'), withAttack.has(piece), `${name}: attack clip presence wrong for ${piece}`);
  for (const animation of animations) {
    const duration = animationDuration(json, animation);
    assert.ok(Math.abs(duration - entry.clips[animation.name]) <= 0.05, `${name}: clip ${animation.name} lasts ${duration}s, manifest says ${entry.clips[animation.name]}s`);
    clipCount += 1;
  }

  assert.ok(entry.walk_speed > 0.01 && entry.walk_speed < 0.08, `${name}: walk_speed ${entry.walk_speed} out of range`);
  assert.ok(entry.height > 0.05 && entry.height < 0.11, `${name}: height ${entry.height} out of range`);
  heights[name] = entry.height;

  // Bind-pose geometry in metres.
  const points = skinnedWorldPoints(json, binary);
  const ys = points.map(p => p[1]);
  const lowest = Math.min(...ys);
  const highest = Math.max(...ys);
  assert.ok(Math.abs(lowest) <= 0.002, `${name}: lowest point ${lowest} m is not on the ground plane`);
  assert.ok(Math.abs(highest - entry.height) <= 0.003, `${name}: highest point ${highest} m != manifest height ${entry.height}`);
  const cut = lowest + (highest - lowest) * 0.05;
  const feet = points.filter(p => p[1] <= cut);
  assert.ok(feet.length > 0, `${name}: no foot vertices found`);
  const cx = feet.reduce((s, p) => s + p[0], 0) / feet.length;
  const cz = feet.reduce((s, p) => s + p[2], 0) / feet.length;
  assert.ok(Math.hypot(cx, cz) <= 0.008, `${name}: feet centre (${cx}, ${cz}) is more than 8 mm from the origin`);

  const report = await validator.validateBytes(new Uint8Array(bytes), { uri: entry.file });
  assert.equal(report.issues.numErrors, 0, `${name}: ${JSON.stringify(report.issues.messages)}`);
  total += bytes.length;
}

for (const side of sides) {
  const h = piece => heights[`${side}-${piece}`];
  for (const piece of pieces) {
    if (piece !== 'pawn') assert.ok(h('pawn') < h(piece), `${side}: pawn must be the shortest`);
    if (piece !== 'king') assert.ok(h('king') > h(piece), `${side}: king must be the tallest`);
  }
}

// Sounds: footsteps, swings, hits, falls and the victory cheer (Ogg Vorbis), and the per-figure timings that drive them.
const soundKinds = ['step-armor', 'step-boots', 'step-soft', 'swing', 'hit-armor', 'hit-cloth', 'fall-armor', 'fall-cloth', 'cheer'];
assert.deepEqual(Object.keys(manifest.sounds ?? {}).sort(), soundKinds.slice().sort(), 'manifest must list all 9 sound kinds');
assert.deepEqual(Object.keys(manifest.sound_gain ?? {}).sort(), soundKinds.slice().sort(), 'sound_gain must cover all 9 sound kinds');
const listedSounds = new Set();
let soundBytes = 0;
for (const kind of soundKinds) {
  const files = manifest.sounds[kind];
  assert.ok(Array.isArray(files) && files.length >= 2, `${kind}: at least 2 variants expected`);
  const gain = manifest.sound_gain[kind];
  assert.ok(gain > 0 && gain <= 1, `${kind}: sound_gain ${gain} must be in (0, 1]`);
  for (const file of files) {
    assert.ok(!listedSounds.has(file), `${file} is listed twice`);
    listedSounds.add(file);
    const bytes = await readFile(path.join(assetRoot, file));
    assert.equal(bytes.toString('ascii', 0, 4), 'OggS', `${file}: not an Ogg file`);
    soundBytes += bytes.length;
  }
}
const onDisk = (await readdir(path.join(assetRoot, 'sounds'))).filter(name => name.endsWith('.ogg')).map(name => `sounds/${name}`);
assert.deepEqual(onDisk.sort(), [...listedSounds].sort(), 'sounds/ must hold exactly the listed .ogg files');
const traits = { pawn: ['boots', 'cloth'], rook: ['armor', 'armor'], knight: ['armor', 'armor'], bishop: ['soft', 'cloth'], queen: ['soft', 'cloth'], king: ['boots', 'cloth'] };
for (const name of figureNames) {
  const piece = name.split('-')[1];
  const entry = manifest.figures[name];
  assert.ok(['armor', 'boots', 'soft'].includes(entry.step), `${name}: step must be armor, boots or soft`);
  assert.ok(['armor', 'cloth'].includes(entry.body), `${name}: body must be armor or cloth`);
  assert.deepEqual([entry.step, entry.body], traits[piece], `${name}: unexpected step/body`);
  const events = entry.events ?? {};
  const steps = events.steps ?? [];
  assert.ok(steps.length >= 4, `${name}: at least 4 footsteps expected`);
  assert.deepEqual(steps, steps.slice().sort((a, b) => a - b), `${name}: footsteps must be sorted`);
  assert.ok(steps.every(s => s >= 0 && s <= entry.clips.walk), `${name}: a footstep lies outside the walk clip`);
  assert.equal(events.attack_hit !== undefined, entry.clips.attack !== undefined, `${name}: attack_hit must exist exactly when there is an attack clip`);
  if (events.attack_hit !== undefined) assert.ok(events.attack_hit >= 0 && events.attack_hit <= entry.clips.attack, `${name}: attack_hit outside the attack clip`);
  assert.ok(events.fall_impact >= 0 && events.fall_impact <= entry.clips.fall, `${name}: fall_impact outside the fall clip`);
}
total += soundBytes;

assert.ok(total <= manifest.budget_bytes, `figure pack is ${total} bytes, over the ${manifest.budget_bytes} byte budget`);

console.log(`chess figures ok: ${figureNames.length} figures, ${clipCount} clips, ${total} bytes (${soundBytes} of sounds), budget ${manifest.budget_bytes}`);
