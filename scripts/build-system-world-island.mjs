/* Pack step for the System World island model kit.
 *
 * The island makers export uncompressed GLBs (<id>-lod0|1|2.glb, <id>-plants.json) from
 * assets/system-world/island/ into a scratch directory. This script compresses them with the pinned gltfpack
 * (meshopt, no simplification), compares every packed file against its source and writes
 * ui/3d/system-world/island/kit/ with manifest.json.
 *
 * -vtf keeps UVs as floats: they are metres, and the runtime materials lay stone joints and rooms along them.
 *
 * Run: node scripts/build-system-world-island.mjs [--raw <dir>] [--check]
 * --check never writes; it verifies the committed kit (and compares against the raw directory when present).
 */
import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const args = process.argv.slice(2);
const check = args.includes('--check');
const option = name => { const i = args.indexOf('--' + name); return i < 0 ? null : args[i + 1]; };
const rawDir = option('raw') || 'disposable/system-world/island-raw';
const outDir = 'ui/3d/system-world/island/kit';
const PACK_VERSION = 'gltfpack@1.3.0';
const PACK_FLAGS = ['-cc', '-kn', '-km', '-ke', '-kv', '-vtf', '-vp', '16', '-vn', '10', '-vc', '8'];
const BUDGET = JSON.parse(await fs.readFile(new URL('./system-world-budget.json', import.meta.url), 'utf8')).disk.groupsMiB['ui/3d/system-world/island/kit'] * 1024 * 1024;
const SLIVER = 2e-6;                 // m2: below two square millimetres a triangle shows nothing
const SOURCE_RE = /^([a-z0-9-]+)-lod([0-2])\.glb$/;
const MATERIALS = new Set(['stone', 'plaster', 'ashlar', 'paving', 'bronze', 'copper', 'dark', 'wood', 'glass', 'dome', 'warm', 'aqua',
  'white', 'steel', 'soil', 'leaf', 'water', 'fabric', 'linen', 'lime', 'red', 'rope', 'rubber', 'terracotta', 'leather', 'visor',
  'lacquer', 'satin', 'flask', 'mahogany', 'hide', 'maple', 'print', 'carpet', 'screen']);
// Designs whose walkable top is what matters: their bounds become a surface instead of a solid.
const WALKABLE = new Set(['jetty', 'canal-arch']);

const sha = data => createHash('sha256').update(data).digest('hex');
const exists = p => fs.stat(p).then(() => true, () => false);
const fail = message => { throw new Error(message); };
const round = v => Math.round(v * 1000) / 1000;

await MeshoptDecoder.ready;
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const load = bytes => loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');

function glbJson(bytes, label) {
  if (bytes.length < 20 || bytes.readUInt32LE(0) !== 0x46546c67) fail(label + ': not a GLB');
  return JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8'));
}

/* Everything that has to survive packing, measured in the model's own space. A "part" is a named node with the
   meshes it owns directly (gltfpack hangs quantised meshes on unnamed children of the named node). */
function describe(gltf, label) {
  const scene = gltf.scene;
  scene.updateMatrixWorld(true);
  const parts = new Map(), bounds = new THREE.Box3(), v = new THREE.Vector3();
  const names = new Set(gltf.parser.json.nodes.map(n => n.name).filter(Boolean));
  let triangles = 0;
  const part = object => {
    let node = object;
    while (node.parent && !(node.userData.name && names.has(node.userData.name))) node = node.parent;
    return node.userData.name || '';
  };
  const entry = name => {
    if (!parts.has(name)) parts.set(name, { triangles: 0, materials: new Map(), area: new Map(), slivers: new Map(), box: new THREE.Box3(), uvArea: 0, colour: 0, colours: 0, pivot: null, extras: null });
    return parts.get(name);
  };
  scene.traverse(node => {
    const name = node.userData.name;
    if (name && names.has(name)) {
      const e = entry(name);
      e.pivot = node.getWorldPosition(new THREE.Vector3()).toArray().map(round);
      const extras = { ...node.userData };
      delete extras.name;
      e.extras = JSON.stringify(extras);
    }
    if (!node.isMesh) return;
    const e = entry(part(node)), g = node.geometry, p = g.attributes.position, uv = g.attributes.uv, c = g.attributes.color;
    const material = node.material.name;
    if (!MATERIALS.has(material)) fail(label + ': unknown material "' + material + '"');
    const count = (g.index ? g.index.count : p.count) / 3;
    triangles += count;
    e.triangles += count;
    e.materials.set(material, (e.materials.get(material) || 0) + count);
    const one = new THREE.Triangle();
    for (let t = 0; t < count; t++) {
      [one.a, one.b, one.c].forEach((corner, k) => corner.fromBufferAttribute(p, g.index ? g.index.getX(t * 3 + k) : t * 3 + k).applyMatrix4(node.matrixWorld));
      const area = one.getArea();
      e.area.set(material, (e.area.get(material) || 0) + area);
      if (area < SLIVER) e.slivers.set(material, (e.slivers.get(material) || 0) + 1);
    }
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(node.matrixWorld); e.box.expandByPoint(v); bounds.expandByPoint(v); }
    if (!uv) fail(label + ': mesh without TEXCOORD_0 in ' + material);
    for (let t = 0; t < count; t++) {
      const [a, b, d] = [0, 1, 2].map(k => g.index ? g.index.getX(t * 3 + k) : t * 3 + k);
      e.uvArea += Math.abs((uv.getX(b) - uv.getX(a)) * (uv.getY(d) - uv.getY(a)) - (uv.getX(d) - uv.getX(a)) * (uv.getY(b) - uv.getY(a))) / 2;
      if (c) { e.colour += c.getX(a) + c.getX(b) + c.getX(d); e.colours += 3; }
    }
  });
  const clips = gltf.animations.map(clip => ({ name: clip.name, duration: clip.duration,
    targets: [...new Set(clip.tracks.map(t => t.name))].sort() }));
  return { parts, bounds, triangles, clips, scene };
}

function compare(source, packed, label) {
  const issues = [];
  let removed = 0;
  // positions sit on a 16 bit grid over the model's height: thin rods of a 77 m lift lose a little more
  const thin = 2e-3 + source.bounds.getSize(new THREE.Vector3()).length() * 4e-5;
  for (const [name, a] of source.parts) {
    const b = packed.parts.get(name);
    if (!b) { issues.push('node missing: ' + name); continue; }
    // gltfpack removes triangles without area (poles, closed tips). That is allowed, losing surface is not.
    for (const [m, n] of a.materials) {
      const lost = n - (b.materials.get(m) || 0);
      if (lost < 0 || lost > (a.slivers.get(m) || 0)) issues.push(`${name}: material ${m} triangles ${n} -> ${b.materials.get(m)}`);
      else removed += lost;
      const before = a.area.get(m), after = b.area.get(m) || 0;
      if (Math.abs(before - after) > thin * before + 1e-4) issues.push(`${name}: material ${m} area ${before.toFixed(4)} -> ${after.toFixed(4)}`);
    }
    if (a.triangles) {
      const slack = 3e-3;
      if (a.box.min.distanceTo(b.box.min) > slack || a.box.max.distanceTo(b.box.max) > slack) issues.push(name + ': bounds moved ' + Math.max(a.box.min.distanceTo(b.box.min), a.box.max.distanceTo(b.box.max)).toFixed(4));
      if (Math.abs(a.uvArea - b.uvArea) > 3e-3 * a.uvArea + 1e-3) issues.push(`${name}: uv area ${a.uvArea.toFixed(3)} -> ${b.uvArea.toFixed(3)}`);
      const ca = a.colours ? a.colour / a.colours : -1, cb = b.colours ? b.colour / b.colours : -1;
      if (Math.abs(ca - cb) > .006) issues.push(`${name}: COLOR_0 mean ${ca.toFixed(3)} -> ${cb.toFixed(3)}`);
    }
    if (a.pivot && b.pivot && Math.hypot(...a.pivot.map((x, i) => x - b.pivot[i])) > 3e-3) issues.push(`${name}: pivot ${a.pivot} -> ${b.pivot}`);
    if (a.extras !== b.extras) issues.push(`${name}: extras ${a.extras} -> ${b.extras}`);
  }
  for (const clip of source.clips) {
    const other = packed.clips.find(c => c.name === clip.name);
    if (!other) { issues.push('clip missing: ' + clip.name); continue; }
    if (Math.abs(other.duration - clip.duration) > .05) issues.push(`clip ${clip.name}: duration ${clip.duration.toFixed(3)} -> ${other.duration.toFixed(3)}`);
    const lost = clip.targets.filter(t => !other.targets.includes(t));
    if (lost.length) issues.push(`clip ${clip.name}: constant tracks dropped ${lost.join(' ')}`);
  }
  if (removed) issues.push(`zero-area triangles removed: ${removed}`);
  return issues.map(i => label + ': ' + i);
}

/* gltfpack drops tracks that only hold the rest pose. That is the same motion as long as the player resets the
   pose between clips, which AnimationMixer does when an action stops. Verify that: every dropped track of the
   source must be constant and equal to the node's rest value. */
function harmlessDrops(source, packed, gltf) {
  const bad = [];
  for (const clip of gltf.animations) {
    const kept = new Set(packed.clips.find(c => c.name === clip.name)?.targets || []);
    for (const track of clip.tracks) {
      if (kept.has(track.name)) continue;
      const [nodeName, property] = track.name.split('.');
      const node = gltf.scene.getObjectByName(nodeName);
      const rest = node?.[property]?.toArray().slice(0, track.getValueSize());
      if (!rest || track.values.some((value, i) => Math.abs(value - rest[i % rest.length]) > 2e-3)) bad.push(clip.name + ' ' + track.name);
    }
  }
  return bad;
}

// The CLI is run with node directly when npx has it cached: starting npx a hundred times is slow and fragile.
async function cachedCli() {
  const cache = process.env.npm_config_cache
    || (process.platform === 'win32' ? path.join(process.env.LOCALAPPDATA || '', 'npm-cache') : path.join(os.homedir(), '.npm'));
  for (const hash of await fs.readdir(path.join(cache, '_npx')).catch(() => [])) {
    const dir = path.join(cache, '_npx', hash, 'node_modules', 'gltfpack');
    const pkg = await fs.readFile(path.join(dir, 'package.json'), 'utf8').then(JSON.parse, () => null);
    if (pkg && 'gltfpack@' + pkg.version === PACK_VERSION) return path.join(dir, 'cli.js');
  }
  return null;
}
const cli = await cachedCli();

let counter = 0;
function gltfpack(source) {
  const temp = path.join(os.tmpdir(), 'aurago-island-' + process.pid + '-' + (counter++) + '.glb');
  const win = process.platform === 'win32';
  const io = p => win && !cli ? '"' + p + '"' : p;
  const rest = ['-i', io(source), '-o', io(temp), ...PACK_FLAGS];
  return new Promise((resolve, reject) => {
    let log = '';
    const child = cli ? spawn(process.execPath, [cli, ...rest])
      : spawn(win ? 'npx.cmd' : 'npx', ['--yes', PACK_VERSION, ...rest], { shell: win });
    child.stdout.on('data', d => log += d);
    child.stderr.on('data', d => log += d);
    child.on('close', status => {
      // The wasm CLI can abort inside libuv at exit on Windows after writing the whole file; it is validated below.
      if (status !== 0 && !/UV_HANDLE_CLOSING/.test(log)) return reject(Error('gltfpack failed for ' + source + ' (' + status + '): ' + log));
      fs.readFile(temp).then(resolve, reject).finally(() => fs.unlink(temp).catch(() => {}));
    });
  });
}

async function mapLimited(items, limit, fn) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const i = next++; await fn(items[i], i); }
  }));
}

async function navigationSources() {
  const found = new Map();
  // v3 wins per id, as in the runtime.
  for (const version of ['v2', 'v3']) {
    const manifest = JSON.parse(await fs.readFile(`ui/3d/system-world/${version}/manifest.json`, 'utf8'));
    for (const asset of manifest.assets) if (asset.navigation && Object.keys(asset.navigation).length) found.set(asset.id, { version, navigation: asset.navigation });
  }
  return found;
}

function navigationFor(id, bounds, inherited) {
  const empty = { colliders: [], surfaces: [], interaction: [], workpoints: [], emitters: [] };
  const known = inherited.get(id);
  if (known) {
    const { emitter, ...rest } = known.navigation;
    return { source: known.version, ...empty, ...rest, ...(emitter ? { emitters: emitter } : {}) };
  }
  if (id.startsWith('robot-') || LANDMARKS.has(id)) return { source: 'none', ...empty };
  const [x0, y0, z0] = bounds.min.toArray().map(round), [x1, y1, z1] = bounds.max.toArray().map(round);
  if (WALKABLE.has(id)) return { source: 'bounds', ...empty, surfaces: [{ rect: [x0, z0, x1, z1], height: round(Math.max(0, y1)) }] };
  return { source: 'bounds', ...empty, colliders: [[x0, Math.max(0, y0), z0, x1, y1, z1]] };
}

const LANDMARKS = new Set(['agent-spire', 'knowledge-atrium', 'operations-beacon', 'compute-foundry', 'integration-gate', 'mission-terminal', 'memory-archive',
  'quay-pavilion', 'pavilion-door', 'pavilion-lift',
  // Placed by their own modules, which also own their obstacles and decks (sysworld-isles.js, sysworld-boat.js, ...).
  'race-boat', 'games-hall', 'phone-booth', 'isle-light', 'isle-palms', 'isle-bank', 'isle-ruin']);

async function sources() {
  const ids = new Map();
  for (const name of await fs.readdir(rawDir)) {
    const match = SOURCE_RE.exec(name);
    if (!match) continue;
    if (!ids.has(match[1])) ids.set(match[1], []);
    ids.get(match[1])[+match[2]] = path.join(rawDir, name);
  }
  for (const [id, files] of ids) if (files.length !== 3 || files.includes(undefined)) fail(id + ': needs LOD 0, 1 and 2');
  return [...ids.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}

async function verify(packedBytes, sourceFile, label) {
  const sourceBytes = await fs.readFile(sourceFile);
  const sourceGltf = await load(sourceBytes);
  const source = describe(sourceGltf, label + ' (source)');
  const packed = describe(await load(packedBytes), label);
  const issues = compare(source, packed, label);
  const harmless = i => i.includes('constant tracks dropped') || i.includes('zero-area triangles removed');
  const real = issues.filter(i => !harmless(i));
  const moved = harmlessDrops(source, packed, sourceGltf);
  if (moved.length) real.push(label + ': animation tracks lost: ' + moved.join(', '));
  return { issues: real, notes: issues.filter(harmless), packed };
}

async function build() {
  const list = await sources();
  if (!list.length) fail('No exports in ' + rawDir);
  const inherited = await navigationSources();
  await fs.mkdir(outDir, { recursive: true });
  const assets = list.map(([id]) => ({ id }));
  const issues = [], notes = [], files = new Set(['manifest.json']);
  let total = 0, sourceTotal = 0;
  await mapLimited(list, 4, async ([id, raw], index) => {
    const lods = [];
    let detail = null;
    for (let level = 0; level < 3; level++) {
      const file = `${id}.lod${level}.glb`;
      const bytes = await gltfpack(raw[level]);
      const result = await verify(bytes, raw[level], file);
      issues.push(...result.issues);
      notes.push(...result.notes);
      const doc = glbJson(bytes, file);
      if (!doc.extensionsRequired?.includes('EXT_meshopt_compression')) fail(file + ': not meshopt compressed');
      const { packed } = result;
      lods.push({ level, file, bytes: bytes.length, sha256: sha(bytes), triangles: packed.triangles,
        materials: [...new Set([...packed.parts.values()].flatMap(p => [...p.materials.keys()]))].sort(),
        bounds: { min: packed.bounds.min.toArray().map(round), max: packed.bounds.max.toArray().map(round) } });
      if (level === 0) detail = packed;
      await fs.writeFile(path.join(outDir, file), bytes);
      files.add(file);
      total += bytes.length;
      sourceTotal += (await fs.stat(raw[level])).size;
    }
    const plantFile = path.join(rawDir, id + '-plants.json');
    Object.assign(assets[index], {
      lods,
      nodes: [...detail.parts.keys()].filter(Boolean).sort(),
      animations: detail.clips.map(c => c.name),
      plants: await exists(plantFile) ? JSON.parse(await fs.readFile(plantFile, 'utf8')) : [],
      navigation: navigationFor(id, detail.bounds, inherited),
    });
  });
  for (const name of await fs.readdir(outDir)) if (name.endsWith('.glb') && !files.has(name)) await fs.unlink(path.join(outDir, name));
  const manifest = { schema_version: 1, license: 'MIT', units: 'metres', up_axis: 'Y', front_axis: 'Z',
    compression: 'EXT_meshopt_compression', pack: PACK_VERSION + ' ' + PACK_FLAGS.join(' '), total_model_bytes: total, assets };
  await fs.writeFile(path.join(outDir, 'manifest.json'), JSON.stringify(manifest) + '\n');
  console.log(`Island kit: ${assets.length} designs, ${assets.length * 3} files, ${total} bytes (sources ${sourceTotal}), budget ${BUDGET}`);
  console.log(notes.filter(n => n.includes('tracks dropped')).length + ' clips had rest-pose tracks dropped (verified equal to the rest pose)');
  console.log(notes.filter(n => n.includes('zero-area')).length + ' files had zero-area triangles removed (surface area per material unchanged)');
  for (const issue of issues.sort()) console.log('DIFFERENCE ' + issue);
  console.log(issues.length ? issues.length + ' differences' : 'All packed files match their sources');
  if (total > BUDGET) fail('Kit exceeds the budget');
  if (issues.length) process.exitCode = 1;
}

async function verifyCommitted() {
  const manifest = JSON.parse(await fs.readFile(path.join(outDir, 'manifest.json'), 'utf8'));
  const raw = await exists(rawDir);
  let total = 0, differences = 0;
  const listed = new Set();
  for (const asset of manifest.assets) for (const lod of asset.lods) {
    const bytes = await fs.readFile(path.join(outDir, lod.file));
    listed.add(lod.file);
    total += bytes.length;
    if (bytes.length !== lod.bytes || sha(bytes) !== lod.sha256) fail(lod.file + ': differs from the manifest');
    const packed = describe(await load(bytes), lod.file);
    if (packed.triangles !== lod.triangles) fail(lod.file + ': triangle count differs from the manifest');
    if (raw) {
      const source = path.join(rawDir, `${asset.id}-lod${lod.level}.glb`);
      const result = await verify(bytes, source, lod.file);
      differences += result.issues.length;
      for (const issue of result.issues) console.log('DIFFERENCE ' + issue);
    }
  }
  for (const name of await fs.readdir(outDir)) if (name.endsWith('.glb') && !listed.has(name)) fail('Unlisted GLB: ' + name);
  if (total !== manifest.total_model_bytes) fail('total_model_bytes differs from the files');
  if (differences) process.exitCode = 1;
  console.log(`Island kit verified: ${listed.size} files, ${total} bytes, sources ${raw ? differences + ' differences' : 'not present'}`);
}

await (check ? verifyCommitted() : build());
