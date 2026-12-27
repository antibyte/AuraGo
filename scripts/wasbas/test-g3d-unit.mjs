// Unit checks of the WasBas P6 loading path (P6 Part 0 §13): the import-section reader and the load table of core.js
// (A2), the runner's on-demand loading (A3) and the Node vendor loader (A4); later parts add the real 3D runtime (C3,
// C4) and positional voices (D2). Everything runs in Node. Run: node scripts/wasbas/test-g3d-unit.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { loadRuntime, loadVendorNode, RUNTIME_DIR } from './node-host.mjs';

const R = loadRuntime();

const checks = [];
function check(name, fn) {
  checks.push({ name, fn });
}

// wasmImporting builds a valid wasm module with one type () -> () and one function import per [module, field] pair,
// in order. Names and the section stay below 128 bytes, so every length is a one-byte LEB128.
function wasmImporting(pairs) {
  const body = [pairs.length];
  for (const [module, field] of pairs) {
    for (const text of [module, field]) body.push(text.length, ...Buffer.from(text, 'ascii'));
    body.push(0, 0);
  }
  return Uint8Array.from([0x00, 0x61, 0x73, 0x6d, 1, 0, 0, 0, 1, 4, 1, 0x60, 0, 0, 2, body.length, ...body]);
}

const scriptKey = (s) => s.dir + '/' + s.file;

// --- core.js: import modules and the load table (A2) ---

check('importModules gives the sorted distinct import modules and null for bytes it cannot parse (A2)', () => {
  const bytes = wasmImporting([['wb_g3d', 'render_world'], ['wb', 'print_str'], ['wb', 'sleep']]);
  assert.equal(WebAssembly.validate(bytes), true, 'the hand-built module is valid wasm');
  assert.deepEqual(R.importModules(bytes), ['wb', 'wb_g3d']);
  assert.deepEqual(R.importModules(bytes.buffer), ['wb', 'wb_g3d']);
  assert.equal(R.importModules(bytes.subarray(0, 20)), null, 'a cut import section');
  assert.equal(R.importModules(Uint8Array.of(0, 1, 2, 3, 4, 5, 6, 7, 8)), null, 'no wasm header');
  assert.equal(R.importModules('wasm'), null);
});

check('scriptsFor puts vendor before runtime files, adds required modules once and drops real-only files in model mode (A2)', () => {
  const phys = [
    'vendor/three-core.iife.js', 'vendor/three-loaders.iife.js', 'vendor/rapier.iife.js',
    'runtime/gfx3d-scene.js', 'runtime/gfx3d.js', 'runtime/gfx3d-render.js', 'runtime/gfx3d-assets.js', 'runtime/gfx3d-fx.js',
    'runtime/physics-tools.js', 'runtime/physics.js',
  ];
  assert.deepEqual(R.scriptsFor(['wb_phys'], true).map(scriptKey), phys);
  assert.deepEqual(R.scriptsFor(['wb', 'wb_g3d', 'wb_phys', 'wb_g3d', 'wb_phys'], true).map(scriptKey), phys);
  assert.deepEqual(R.scriptsFor(['wb_g3d'], false).map(scriptKey), ['vendor/three-core.iife.js', 'runtime/gfx3d-scene.js', 'runtime/gfx3d.js']);
  assert.deepEqual(R.scriptsFor(['wb', 'wb_gfx', 'wb_snd', 'constructor', '__proto__'], true), []);
  R.loadedScripts.add('vendor/three-core.iife.js');
  try {
    assert.deepEqual(R.scriptsFor(['wb_g3d'], false).map(scriptKey), ['runtime/gfx3d-scene.js', 'runtime/gfx3d.js']);
  } finally {
    R.loadedScripts.delete('vendor/three-core.iife.js');
  }
});

// --- runner.js: on-demand loading (A3) ---

vm.runInThisContext(readFileSync(path.join(RUNTIME_DIR, 'runner.js'), 'utf8'), { filename: path.join(RUNTIME_DIR, 'runner.js') });

// sessionEnv is a minimal runner env: it records the posts, never fires a wait, tick or frame, and instantiates any
// module as a program whose wb_main returns 0 at once. overrides adds fields such as loadScripts.
function sessionEnv(overrides) {
  const env = { posted: [] };
  const never = () => () => {};
  env.post = (msg) => env.posted.push(msg);
  env.now = () => 0;
  env.localSeconds = () => 0;
  env.wait = never;
  env.tick = never;
  env.frame = never;
  env.instantiate = async () => ({ exports: { memory: new WebAssembly.Memory({ initial: 1 }), wb_set_fuel() {}, wb_main: () => 0, wb_resume: () => 0 } });
  return Object.assign(env, overrides || {});
}

// runMessage is a wb:run message for module bytes (a Uint8Array that owns its whole buffer).
function runMessage(runId, bytes) {
  return { type: 'wb:run', runId, wasm: bytes.buffer, debugMap: {}, profile: 'ide', fuel: 1000 };
}

// withCreateHost awaits fn while every R.createHost call also pushes 'createHost' to calls.
async function withCreateHost(calls, fn) {
  const createHost = R.createHost;
  R.createHost = (opts) => {
    calls.push('createHost');
    return createHost(opts);
  };
  try {
    await fn();
  } finally {
    R.createHost = createHost;
  }
}

check('runner: a wb_g3d module loads its scripts in state loading, then creates the host (A3)', async () => {
  const order = [];
  const env = sessionEnv({
    loadScripts: async (list) => {
      order.push('load ' + list.map(scriptKey).join(' '));
    },
  });
  await withCreateHost(order, () => R.createRunnerSession(env).handle(runMessage('g1', wasmImporting([['wb', 'print_str'], ['wb_g3d', 'render_world']]))));
  assert.deepEqual(order, ['load ' + R.scriptsFor(['wb_g3d'], true).map(scriptKey).join(' '), 'createHost']);
  assert.deepEqual(env.posted.map((m) => m.type + (m.state ? ' ' + m.state : '')), ['wb:started', 'wb:status loading', 'wb:status running', 'wb:exit']);
  assert.equal(env.posted.at(-1).status, 'done');
});

check('runner: a console or 2D module never calls loadScripts (A3)', async () => {
  let loads = 0;
  const env = sessionEnv({
    loadScripts: async () => {
      loads++;
    },
  });
  await R.createRunnerSession(env).handle(runMessage('c1', wasmImporting([['wb', 'print_str'], ['wb_gfx', 'flip']])));
  assert.equal(loads, 0);
  assert.deepEqual(env.posted.map((m) => m.type), ['wb:started', 'wb:exit']);
});

check('runner: a failed load ends the run as trap "load: <file>" before any host exists (A3)', async () => {
  const calls = [];
  const env = sessionEnv({
    loadScripts: async (list) => {
      throw new Error(list[0].file);
    },
  });
  await withCreateHost(calls, () => R.createRunnerSession(env).handle(runMessage('f1', wasmImporting([['wb_phys', 'step']]))));
  assert.deepEqual(calls, []);
  assert.deepEqual(env.posted.at(-1), { type: 'wb:exit', runId: 'f1', status: 'trap', exitCode: 0, error: null, detail: 'load: three-core.iife.js' });
});

// --- node-host.mjs: vendor loading (A4) ---

check('loadVendorNode runs three-core.iife.js in this context and defines WasBasThree (A4)', () => {
  loadVendorNode(['three-core.iife.js']);
  assert.equal(typeof globalThis.WasBasThree.Object3D, 'function');
  assert.ok(R.loadedScripts.has('vendor/three-core.iife.js'));
  // gfx3d-render.js rewrites this line of the Sky shader and replaces this pass's high-pass shader (CR-C7).
  const T = globalThis.WasBasThree;
  assert.ok(new T.Sky().material.fragmentShader.includes('gl_FragColor = vec4( texColor, 1.0 );'), 'Sky anchor');
  const pass = new T.UnrealBloomPass(new T.Vector2(64, 64), 1, 0, 1);
  assert.ok(pass.materialHighPassFilter.uniforms.luminosityThreshold, 'bloom high pass uniforms');
});

// --- the real 3D runtime in Node (C3, C4; P6 Part C contract C-C5) ---

const G3D_FIXTURES = path.join(RUNTIME_DIR, '..', '..', '..', '..', 'internal', 'wasbas', 'testdata', 'g3d');

// loadReal3d loads both vendor bundles and then the named runtime files into this context, each once per process
// (R.loadedScripts), as the runner does for a real-mode wb_g3d module.
function loadReal3d(files) {
  loadVendorNode(['three-core.iife.js', 'three-loaders.iife.js']);
  for (const file of files) {
    const key = 'runtime/' + file;
    if (R.loadedScripts.has(key)) continue;
    const filename = path.join(RUNTIME_DIR, file);
    vm.runInThisContext(readFileSync(filename, 'utf8'), { filename });
    R.loadedScripts.add(key);
  }
}

// quietly awaits fn with console.error silenced: in Node, GLTFLoader cannot decode images and logs each one, and
// the textures stay null (P6 Part 0 §7.4).
async function quietly(fn) {
  const error = console.error;
  console.error = () => {};
  try {
    return await fn();
  } finally {
    console.error = error;
  }
}

check('real 3D: parseMesh gives lit-cube.glb as one MeshStandardMaterial mesh and rejects draco-required.glb with 73 (C3)', async () => {
  loadReal3d(['gfx3d-render.js', 'gfx3d-assets.js']);
  const fixture = (name) => readFileSync(path.join(G3D_FIXTURES, name));
  const decoded = await quietly(() => R.g3dAssets.parseMesh(fixture('lit-cube.glb'), 'glb'));
  const meshes = [];
  decoded.root.traverse((o) => {
    if (o.isMesh) meshes.push(o);
  });
  assert.equal(meshes.length, 1, 'one mesh');
  assert.equal(meshes[0].material.isMeshStandardMaterial, true, 'a MeshStandardMaterial');
  assert.deepEqual(decoded.clips, [], 'no clips');
  await assert.rejects(R.g3dAssets.parseMesh(fixture('draco-required.glb'), 'glb'), (err) => err.number === 73 && /KHR_draco_mesh_compression/.test(err.detail));
});

check('real 3D: CameraPick through the screen centre hits a cube 5 m ahead; PickedZ is its front face (C4)', () => {
  loadReal3d(['gfx3d-scene.js', 'gfx3d.js', 'gfx3d-render.js', 'gfx3d-assets.js', 'gfx3d-fx.js']);
  const host = R.createHost({ g3dModel: false });
  const g3d = host.imports.wb_g3d;
  const cam = g3d.create_camera(60, 0);
  const cube = g3d.create_cube(0);
  g3d.position_entity(cube, 0, 0, -5, 0, 0);
  assert.equal(g3d.camera_pick(cam, host.gfx.width / 2, host.gfx.height / 2, 0), cube, 'the cube handle');
  assert.equal(g3d.picked_entity(), cube);
  assert.ok(Math.abs(g3d.picked_z() + 4.5) < 0.01, 'PickedZ ' + g3d.picked_z());
});

check('named model clips run on independent copied bones and hold a one-shot pose', () => {
  loadReal3d(['gfx3d-scene.js', 'gfx3d.js', 'gfx3d-render.js', 'gfx3d-assets.js', 'gfx3d-fx.js']);
  const host = R.createHost({ g3dModel: false });
  const g = host.g3dScene(), api = host.imports.wb_g3d;
  const T = globalThis.WasBasThree, root = new T.Group(), bone = new T.Bone();
  bone.name = 'elbow';
  const skin = new T.SkinnedMesh(new T.BufferGeometry(), new T.MeshBasicMaterial());
  root.add(bone, skin);
  skin.bind(new T.Skeleton([bone]));
  const original = g.register('model', root, g.scene);
  original.clips = [new T.AnimationClip('Raise', 1, [new T.NumberKeyframeTrack('elbow.position[y]', [0, 1], [0, 4])])];
  const h = original.h, copy = api.copy_entity(h, 1);
  const twin = g.entities.get(copy).obj;
  const cloneBone = twin.getObjectByName('elbow');
  const cloneSkin = twin.children[1];
  assert.notEqual(cloneBone, bone);
  assert.equal(cloneSkin.skeleton.bones[0], cloneBone);
  host.writeStr = text => text;
  host.readStr = id => id === 1 ? 'rAIse' : 'missing';
  assert.equal(api.animation_name(copy, 0, 1), 'Raise');
  assert.equal(api.animation_name(copy, 9, 1), '');
  api.play_animation(h, 1, 5, 1, -1, 1);
  api.play_animation(copy, 1, 5, -2, 0, 1);
  R.g3dAssets.advance(g, 0.25);
  assert.equal(bone.position.y, 1);
  assert.equal(cloneBone.position.y, 2);
  api.play_animation(h, 2, 7, 1, 0, 1);
  R.g3dAssets.advance(g, 0.5);
  assert.equal(bone.position.y, 3);
  assert.equal(cloneBone.position.y, 0);
  assert.equal(api.animation_playing(copy, 1), 0);
  assert.equal(api.animation_playing(h, 1), -1);
  api.play_animation(copy, 1, 5, 1, 0, 1);
  R.g3dAssets.advance(g, 1.25);
  assert.equal(cloneBone.position.y, 4);
  assert.equal(api.animation_playing(copy, 1), 0);
  api.animate(h, 0, 0, 1);
  assert.equal(api.animation_playing(h, 1), 0);
  api.free_entity(copy, 1);
  assert.equal(g.owned.has(cloneSkin.skeleton), false);
  assert.throws(() => api.animation_playing(copy, 1), err => err.number === 5);
  assert.throws(() => api.play_animation(h, 1, 5, Infinity, -1, 1), err => err.number === 5);
});

// --- audio.js: positional voices (D2) ---

check('EmitSound plays an HRTF voice at its entity; RenderWorld moves it and the listener (D2)', () => {
  loadVendorNode(['three-core.iife.js']);
  for (const file of ['gfx3d-scene.js', 'gfx3d.js']) {
    const key = 'runtime/' + file;
    if (R.loadedScripts.has(key)) continue;
    const filename = path.join(RUNTIME_DIR, file);
    vm.runInThisContext(readFileSync(filename, 'utf8'), { filename });
    R.loadedScripts.add(key);
  }
  // A fake Web Audio context: every AudioParam is {value: 0}; the contexts, sources and panners stay readable.
  const made = { contexts: [], sources: [], panners: [] };
  const param = () => ({ value: 0 });
  const node = (fields) => Object.assign({ connect() {} }, fields);
  class FakeAudioContext {
    constructor() {
      made.contexts.push(this);
      this.state = 'running';
      this.currentTime = 0;
      this.destination = node({});
      this.listener = {};
      for (const name of ['position', 'forward', 'up']) for (const axis of 'XYZ') this.listener[name + axis] = param();
    }
    resume() {
      return Promise.resolve();
    }
    createGain() {
      return node({ gain: param() });
    }
    createStereoPanner() {
      return node({ pan: param() });
    }
    createPanner() {
      const panner = node({ positionX: param(), positionY: param(), positionZ: param() });
      made.panners.push(panner);
      return panner;
    }
    createBufferSource() {
      const src = node({ playbackRate: param(), loop: false, started: false, stopped: false });
      src.start = () => {
        src.started = true;
      };
      src.stop = () => {
        src.stopped = true;
      };
      made.sources.push(src);
      return src;
    }
  }
  const saved = globalThis.AudioContext;
  globalThis.AudioContext = FakeAudioContext;
  let device;
  try {
    device = R.createAudioDevice();
  } finally {
    if (saved === undefined) delete globalThis.AudioContext;
    else globalThis.AudioContext = saved;
  }
  const host = R.createHost({ g3dModel: true, audioDevice: device });
  const g3d = host.imports.wb_g3d;
  const STMT = 1;
  const xyz = (o, name) => ['X', 'Y', 'Z'].map((axis) => o[name + axis].value);
  const near = (got, want, what) => assert.ok(got.every((v, i) => Math.abs(v - want[i]) < 1e-9), `${what}: want ${want}, got ${got}`);
  const cam = g3d.create_camera(60, STMT);
  const box = g3d.create_cube(STMT);
  g3d.position_entity(box, 1, 2, -3, 0, STMT);
  host.imports.wb_snd.emit_sound(host.snd.addSound({}), box, 0.5, 1, -1, STMT);
  assert.equal(made.sources.length, 1, 'one voice');
  assert.equal(made.sources[0].loop, true, 'a looped EmitSound loops');
  assert.equal(made.panners.length, 1, 'one PannerNode');
  const pan = made.panners[0];
  assert.deepEqual([pan.panningModel, pan.distanceModel, pan.refDistance, pan.rolloffFactor, pan.maxDistance], ['HRTF', 'inverse', 3, 1, 200]);
  near(xyz(pan, 'position'), [1, 2, -3], 'voice at EmitSound');
  g3d.position_entity(box, 4, 0.5, 0, 0, STMT);
  g3d.position_entity(cam, 0, 1, 5, 0, STMT);
  g3d.rotate_entity(cam, 0, 90, 0, STMT);
  g3d.render_world(cam, STMT);
  near(xyz(pan, 'position'), [4, 0.5, 0], 'voice after RenderWorld');
  const listener = made.contexts[0].listener;
  near(xyz(listener, 'position'), [0, 1, 5], 'listener position');
  near(xyz(listener, 'forward'), [-1, 0, 0], 'listener forward (camera yaw 90)');
  near(xyz(listener, 'up'), [0, 1, 0], 'listener up');
  g3d.free_entity(box, STMT);
  assert.equal(made.sources[0].stopped, true, 'FreeEntity stops the looping voice');
});

// --- review 1: CopyEntity materials, looped voices at a normal end ---

check('real 3D: a copy keeps its colour when its source is painted later (review 1)', () => {
  loadReal3d(['gfx3d-scene.js', 'gfx3d.js']);
  const host = R.createHost({ g3dModel: false });
  const g3d = host.imports.wb_g3d;
  // hex is the colour of the entity's first mesh material as six hex digits.
  const hex = (h) => {
    let mesh = null;
    host.g3d.entities.get(h).obj.traverse((o) => {
      if (!mesh && o.isMesh) mesh = o;
    });
    return mesh.material.color.getHexString();
  };
  const source = g3d.create_cube(0);
  g3d.entity_color(source, 0xff0000, 0);
  const copy = g3d.copy_entity(source, 0);
  g3d.entity_color(source, 0x0000ff, 0);
  assert.equal(hex(source), '0000ff', 'the source turns blue');
  assert.equal(hex(copy), 'ff0000', 'the copy stays red, got ' + hex(copy));
});

check('runner: a normal end stops the looped EmitSound voice and lets the one-shot voice play out (review 1)', async () => {
  loadReal3d(['gfx3d-scene.js', 'gfx3d.js']);
  // A fake Web Audio context that keeps its buffer sources; stop() marks a source stopped.
  const sources = [];
  const node = (fields) => Object.assign({ connect() {} }, fields);
  class FakeAudioContext {
    constructor() {
      this.state = 'running';
      this.destination = node({});
    }
    createGain() {
      return node({ gain: { value: 0 } });
    }
    createPanner() {
      return node({ positionX: { value: 0 }, positionY: { value: 0 }, positionZ: { value: 0 } });
    }
    createBufferSource() {
      const src = node({ playbackRate: { value: 0 }, loop: false, stopped: false, start() {} });
      src.stop = () => {
        src.stopped = true;
      };
      sources.push(src);
      return src;
    }
  }
  const saved = globalThis.AudioContext;
  globalThis.AudioContext = FakeAudioContext;
  let audioDevice;
  try {
    audioDevice = R.createAudioDevice();
  } finally {
    if (saved === undefined) delete globalThis.AudioContext;
    else globalThis.AudioContext = saved;
  }
  // The program makes a cube, emits a looped and a one-shot voice from it, and returns 0: a normal end.
  let host = null;
  const env = sessionEnv({
    audioDevice,
    instantiate: async (bytes, imports) => ({
      exports: {
        memory: new WebAssembly.Memory({ initial: 1 }),
        wb_set_fuel() {},
        wb_main() {
          const box = imports.wb_g3d.create_cube(1);
          const snd = host.snd.addSound({});
          imports.wb_snd.emit_sound(snd, box, 1, 1, -1, 1);
          imports.wb_snd.emit_sound(snd, box, 1, 1, 0, 1);
          return 0;
        },
        wb_resume: () => 0,
      },
    }),
  });
  const createHost = R.createHost;
  R.createHost = (opts) => (host = createHost(opts));
  try {
    await R.createRunnerSession(env).handle(runMessage('v1', wasmImporting([['wb', 'print_str']])));
  } finally {
    R.createHost = createHost;
  }
  assert.equal(env.posted.at(-1).status, 'done', 'a normal end');
  assert.deepEqual(sources.map((s) => [s.loop, s.stopped]), [[true, true], [false, false]], 'the looped voice stops at the end; the one-shot voice plays out');
});

// --- review fixes ---

check('real 3D: checkGltf refuses an embedded image over 4096 with 53; Animate needs a finite speed in both modes (review)', async () => {
  loadReal3d(['gfx3d-render.js', 'gfx3d-assets.js']);
  const png = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png);
  png.writeUInt32BE(13, 8);
  png.write('IHDR', 12, 'ascii');
  png.writeUInt32BE(16384, 16);
  png.writeUInt32BE(8, 20);
  const asset = { version: '2.0' };
  const viaUri = Buffer.from(JSON.stringify({ asset, images: [{ uri: 'data:image/png;base64,' + png.toString('base64') }] }));
  await assert.rejects(R.g3dAssets.parseMesh(viaUri, 'gltf'), (err) => err.number === 53 && /16384x8/.test(err.detail));
  const json = Buffer.from(JSON.stringify({ asset, buffers: [{ byteLength: 24 }], bufferViews: [{ buffer: 0, byteLength: 24 }], images: [{ bufferView: 0, mimeType: 'image/png' }] }));
  const pad = Buffer.alloc((4 - (json.length % 4)) % 4, 0x20);
  const jsonChunk = Buffer.concat([json, pad]);
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + jsonChunk.length + 8 + 24, 8);
  head.writeUInt32LE(jsonChunk.length, 12);
  head.writeUInt32LE(0x4e4f534a, 16);
  const binHead = Buffer.alloc(8);
  binHead.writeUInt32LE(24, 0);
  binHead.writeUInt32LE(0x004e4942, 4);
  const glb = Buffer.concat([head, jsonChunk, binHead, png]);
  await assert.rejects(R.g3dAssets.parseMesh(glb, 'glb'), (err) => err.number === 53 && /16384x8/.test(err.detail));
});

check('Animate with a NaN or infinite speed is error 5 in model and real mode (review)', () => {
  loadReal3d(['gfx3d-scene.js', 'gfx3d.js']);
  for (const model of [true, false]) {
    const host = R.createHost({ g3dModel: model });
    const g3d = host.imports.wb_g3d;
    const h = g3d.create_cube(0);
    for (const speed of [NaN, Infinity, -Infinity]) {
      assert.throws(() => g3d.animate(h, 0, speed, 1), (err) => err.number === 5, 'speed ' + speed + (model ? ' (model)' : ' (real)'));
    }
    g3d.animate(h, 0, 1.5, 1);
  }
});

check('freeing a shadow-casting light disposes and nulls its shadow map (review)', () => {
  loadReal3d(['gfx3d-scene.js', 'gfx3d.js']);
  const host = R.createHost({ g3dModel: false });
  const g = host.g3dScene();
  let disposed = 0;
  const make = (kind) => {
    const rec = g.register('light', g.light(kind, 0xffffff, 1), g.scene);
    rec.light = kind;
    rec.obj.shadow.map = { dispose: () => disposed++ };
    return rec;
  };
  const first = make('directional');
  const second = make('spot');
  g.free(first);
  assert.equal(disposed, 1, 'FreeEntity disposes the map');
  assert.equal(first.obj.shadow.map, null, 'and nulls it');
  g.clear();
  assert.equal(disposed, 2, 'ClearWorld disposes the other');
  assert.equal(second.obj.shadow.map, null, 'and nulls it');
});

check('a mesh rebuilt every frame leaves nothing behind, and its material outlives the free until the next frame', () => {
  loadReal3d(['gfx3d-scene.js', 'gfx3d.js']);
  const host = R.createHost({ g3dModel: false });
  const g3d = host.imports.wb_g3d;
  const g = host.g3dScene();
  let disposed = 0;
  const build = () => {
    const h = g3d.create_mesh(0);
    const mesh = g.entities.get(h).obj;
    mesh.material.addEventListener('dispose', () => disposed++);
    return h;
  };
  const before = g.owned.size;
  let old = build();
  for (let i = 0; i < 20; i++) {
    const next = build();
    g3d.free_entity(old, 0);
    old = next;
  }
  assert.equal(g.owned.size, before + 2, 'only the live mesh keeps a geometry and a material');
  assert.equal(disposed, 0, 'freed materials wait for the next frame, so their shader program survives');
  assert.equal(g.retired.length, 20);
  // A copy that shares the material keeps it owned.
  const copy = g3d.copy_entity(old, 0);
  const shared = g.entities.get(copy).obj.material;
  g3d.free_entity(old, 0);
  assert.ok(g.owned.has(shared), 'a shared material stays owned for the copy');
});

check('EntityAlpha blends the transparent pixels of a colour map softly; a solid entity cuts them out', () => {
  loadReal3d(['gfx3d-scene.js', 'gfx3d.js']);
  const host = R.createHost({ g3dModel: false });
  const g3d = host.imports.wb_g3d;
  const g = host.g3dScene();
  const tex = g.addTexture(new globalThis.WasBasThree.Texture(), 2, 2, true);
  const h = g3d.create_cube(0);
  const mat = () => g.entities.get(h).obj.material;
  host.readStr = () => 'color';
  g3d.entity_texture(h, tex, 0, 0, 0);
  assert.deepEqual([mat().alphaTest, mat().transparent, mat().depthWrite], [0.5, false, true]);
  g3d.entity_alpha(h, 0.75, 0);
  assert.deepEqual([mat().alphaTest < 0.1, mat().transparent, mat().depthWrite], [true, true, false]);
  g3d.entity_alpha(h, 1, 0);
  assert.deepEqual([mat().alphaTest, mat().transparent, mat().depthWrite], [0.5, false, true]);
});

// Later tasks add their checks above this line (P6 Part A contract).

let failed = 0;
for (const c of checks) {
  try {
    await c.fn();
  } catch (err) {
    failed++;
    console.error(`FAIL ${c.name}\n  ${err && err.message ? err.message.split('\n').join('\n  ') : err}`);
  }
}
if (failed > 0) {
  console.error(`g3d unit: ${failed} of ${checks.length} checks failed`);
  process.exit(1);
}
console.log(`g3d unit: ${checks.length} checks OK`);
