// Draw merging for the island: meshes stay where they are in the scene graph (animation, levels of detail, show and
// hide keep working on them), but are drawn from multi-draw batches that mirror their world matrices.
//   - one batch per material for the island's opaque model materials and the soft contact decals;
//   - one depth-only batch per shadow side for every plain caster, whatever its material.
// It also spares three work it would repeat every frame: the shadow pass walks a list of casters instead of the
// whole scene once per cascade, and no material is shared in a way that makes three look up its program again.
// Each pass submits only the instances inside its frustum and at least a pixel (or shadow texel) large.
// Bounds are mapped onto the island like three's own culling (sysworld-land-view.js). Writes the draw lists of
// three r187's BatchedMesh directly.
import * as THREE from 'three';
import { isWorld, landActive, mapSphere } from './sysworld-land-view.js';
import { compileObjects, isCompiled } from './sysworld-compile.js';

export const SHADOW_LAYER = 1;   // the sun's shadow camera sees it, the view camera does not
const HIDDEN_LAYER = 31;         // no camera; raycasters that should still hit enable all layers
const SCAN = 30;                 // frames between looks for changed meshes; new ones are taken before they are drawn
const MIN_PIXELS = 1.2, MIN_TEXELS = 1, MAP_SIZE = 2048;
const BEFORE_RENDER = THREE.Object3D.prototype.onBeforeRender, PLAIN_COMPILE = THREE.Material.prototype.onBeforeCompile;

// Counts what joins any scene graph: a mesh drawn by itself for only one frame would need a shader of its own.
let joined = 0, watching = false;
function watchJoins() {
  if (watching) return;
  watching = true;
  const add = THREE.Object3D.prototype.add;
  THREE.Object3D.prototype.add = function (...objects) { joined++; return add.apply(this, objects); };
}

const world = new THREE.Matrix4(), local = new THREE.Matrix4(), clip = new THREE.Matrix4();
const sphere = new THREE.Sphere(), frustum = new THREE.Frustum(), eye = new THREE.Vector3();

const islandShader = m => m.customProgramCacheKey().startsWith('sysworld-model') || m.onBeforeCompile === PLAIN_COMPILE;

// What both kinds of batch ask of a mesh.
function rigid(mesh) {
  const g = mesh.geometry, m = mesh.material;
  return mesh.isMesh && !mesh.isSkinnedMesh && !mesh.isBatchedMesh && !Array.isArray(m) && m.visible && !m.isShaderMaterial &&
    !g.isInstancedBufferGeometry && !Object.keys(g.morphAttributes).length && g.drawRange.start === 0 && g.drawRange.count === Infinity &&
    !(m.alphaTest > 0) && !m.alphaToCoverage && !mesh.instanceColor && mesh.onBeforeRender === BEFORE_RENDER;
}

function drawsInBatch(mesh) {
  const m = mesh.material;
  if (!rigid(mesh) || mesh.renderOrder !== 0 || !mesh.frustumCulled || m.userData.fadeKey !== undefined || !islandShader(m)) return false;
  if (!Object.values(mesh.geometry.attributes).every(a => !a.isInterleavedBufferAttribute)) return false;
  if (mesh.name === 'contact') return !m.depthWrite;
  if (m.alphaMap || m.transparent || !m.depthWrite || !m.colorWrite) return false;
  return m.defines?.SW_CLOTH === undefined || !!mesh.isInstancedMesh;   // cloth takes its phase from the instance
}

const castsPlainly = mesh => mesh.castShadow && !mesh.customDepthMaterial && rigid(mesh) && !mesh.material.alphaMap &&
  !mesh.material.displacementMap;

/* The same material under another object, so that three keeps a program of its own for it: a material that changes
   between instanced, batched and plain meshes has its program looked up at every change. Values stay live. */
const twins = new WeakMap();
function twin(material, key, own = {}) {
  if (Object.hasOwn(material, 'swTwinOf')) material = material.swTwinOf;
  let found = twins.get(material);
  if (!found) twins.set(material, found = {});
  return found[key] ||= Object.create(material, Object.fromEntries(Object.entries({ ...own, swTwinOf: material })
    .map(([k, value]) => [k, { value, writable: true, enumerable: true }])));
}

/* three draws transparent double-sided glass in two passes and recompiles its program key twice per object and frame.
   Two one-sided twins of the material over the same triangles give the same picture without that. */
function twoPasses(mesh) {
  const m = mesh.material, g = mesh.geometry;
  if (Array.isArray(m) || !m.transparent || m.side !== THREE.DoubleSide || m.forceSinglePass || (m.name !== 'dome' && m.name !== 'city.pane')) return;
  if (g.groups.length > 0 && !g.userData.swTwoPasses) return;
  if (!g.userData.swTwoPasses) {
    const count = g.index ? g.index.count : g.attributes.position.count;
    g.addGroup(0, count, 0); g.addGroup(0, count, 1);
    g.userData.swTwoPasses = true;
  }
  const kind = mesh.isInstancedMesh ? '-instanced' : '';
  const back = twin(m, 'back' + kind, { side: THREE.BackSide }), front = twin(m, 'front' + kind, { side: THREE.FrontSide });
  mesh.material = [back, front];
}

/* A mesh that only carries the geometry of its joint shares the joint's world matrix instead of working out its own. */
const UNIT = new THREE.Matrix4(), riding = new WeakSet(), offstaged = new WeakSet();
function rideAlong(mesh) {
  if (riding.has(mesh) || !mesh.parent || mesh.children.length || !mesh.matrixAutoUpdate) return;
  mesh.updateMatrix();
  if (!mesh.matrix.equals(UNIT)) return;
  riding.add(mesh);
  mesh.matrixAutoUpdate = mesh.matrixWorldAutoUpdate = false;
  mesh.matrixWorld = mesh.parent.matrixWorld;
}
function walkAlone(mesh) {
  if (!riding.delete(mesh)) return;
  mesh.matrixAutoUpdate = mesh.matrixWorldAutoUpdate = true;
  mesh.matrixWorld = mesh.matrixWorld.clone();
}

// The attributes a batch is made of; geometries of one batch must agree.
const signature = g => Object.keys(g.attributes).sort()
  .map(k => { const a = g.attributes[k]; return k + ':' + a.itemSize + (a.normalized ? 'n' : '') + a.array.constructor.name; }).join();

const sequence = count => new THREE.BufferAttribute(Uint32Array.from({ length: count }, (_, i) => i), 1);

function indexed(g) {
  if (g.index) return g;
  const out = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(g.attributes)) out.setAttribute(k, a);
  out.setIndex(sequence(g.attributes.position.count));
  return out;
}

// Positions and the standing flag only: what a depth pass reads.
function depthGeometry(g) {
  const p = g.attributes.position, upright = g.attributes.swUpright, count = p.count;
  const position = new Float32Array(count * 3), stand = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 3; k++) position[i * 3 + k] = p.getComponent(i, k);
    if (upright) for (let k = 0; k < 4; k++) stand[i * 4 + k] = upright.getComponent(i, k);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(position, 3));
  out.setAttribute('swUpright', new THREE.BufferAttribute(stand, 4));
  out.setIndex(g.index ? new THREE.BufferAttribute(Uint32Array.from(g.index.array.subarray(0, g.index.count)), 1) : sequence(count));
  return out;
}

// One BatchedMesh with its own bookkeeping: geometries by source, instance slots, bounds for culling.
function createBatch(material, convert) {
  let mesh = null, vertices = 0, indices = 0, used = 0, capacity = 0;
  const geometries = new Map(), free = [];
  let bounds = new Float32Array(0), radius = new Float32Array(0), active = new Uint8Array(0);
  let starts = new Int32Array(0), counts = new Int32Array(0), listed = null;

  function geometryOf(source) {
    let found = geometries.get(source.id);
    if (found) return found;
    const g = convert(source);
    const v = g.attributes.position.count, i = g.index.count;
    if (!mesh) {
      mesh = new THREE.BatchedMesh(64, v, i, material);
      capacity = 64;
      resize();
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
    }
    if (vertices + v > mesh._maxVertexCount || indices + i > mesh._maxIndexCount) {
      mesh.setGeometrySize(Math.ceil((vertices + v) * 1.5), Math.ceil((indices + i) * 1.5));
    }
    const id = mesh.addGeometry(g);
    vertices += v; indices += i;
    const range = mesh.getGeometryRangeAt(id);
    if (!source.boundingSphere) source.computeBoundingSphere();
    found = { id, start: range.start, count: range.count, centre: source.boundingSphere.center.clone(), radius: source.boundingSphere.radius };
    geometries.set(source.id, found);
    if (g !== source) g.dispose();
    return found;
  }

  function resize() {
    const keep = (old, Type, n) => { const out = new Type(n); out.set(old); return out; };
    bounds = keep(bounds, Float32Array, capacity * 4); radius = keep(radius, Float32Array, capacity);
    active = keep(active, Uint8Array, capacity); starts = keep(starts, Int32Array, capacity); counts = keep(counts, Int32Array, capacity);
  }

  return {
    get mesh() { return mesh; },
    add(source) {
      const g = geometryOf(source);
      let id = free.pop();
      if (id === undefined) {
        id = used++;
        if (id >= capacity) { capacity *= 2; mesh.setInstanceCount(capacity); resize(); }
        mesh.addInstance(g.id);
      } else mesh.setGeometryIdAt(id, g.id);
      starts[id] = g.start;
      counts[id] = g.count;
      active[id] = 0;
      return { id, geometry: g };
    },
    remove(slot) { active[slot.id] = 0; free.push(slot.id); },
    hide(slot) { active[slot.id] = 0; },
    // matrix: where it is drawn; bound: its sphere on the island; size: the unmapped radius
    set(slot, matrix, bound, size) {
      mesh.setMatrixAt(slot.id, matrix);
      bounds[slot.id * 4] = bound.center.x; bounds[slot.id * 4 + 1] = bound.center.y; bounds[slot.id * 4 + 2] = bound.center.z;
      bounds[slot.id * 4 + 3] = bound.radius;
      radius[slot.id] = size;
      active[slot.id] = 1;
    },
    // The draw list of one pass. `least`: smallest radius worth drawing, per metre of distance from `from`
    // (perspective view) or in metres (from = null: a shadow cascade).
    list(planes, from, least) {
      const out = mesh._multiDrawStarts, lengths = mesh._multiDrawCounts, ids = mesh._indirectTexture.image.data;
      const bytes = mesh.geometry.index.array.BYTES_PER_ELEMENT;   // 16 bit until the batch outgrows it
      // a list texture that was never uploaded reads as the wrong type, and the driver drops the whole draw
      let n = 0, changed = listed !== mesh._indirectTexture;
      listed = mesh._indirectTexture;
      next: for (let i = 0; i < used; i++) {
        if (!active[i]) continue;
        const x = bounds[i * 4], y = bounds[i * 4 + 1], z = bounds[i * 4 + 2], r = bounds[i * 4 + 3];
        for (let k = 0; k < 6; k++) {
          const p = planes[k];
          if (p.normal.x * x + p.normal.y * y + p.normal.z * z + p.constant < -r) continue next;
        }
        if (from) {
          const dx = x - from.x, dy = y - from.y, dz = z - from.z;
          if (radius[i] * radius[i] < least * least * (dx * dx + dy * dy + dz * dz)) continue;
        } else if (radius[i] < least) continue;
        out[n] = starts[i] * bytes; lengths[n] = counts[i];
        if (ids[n] !== i) { ids[n] = i; changed = true; }
        n++;
      }
      mesh._multiDrawCount = n;
      if (changed) mesh._indirectTexture.needsUpdate = true;
      return n;
    },
    dispose() { mesh?.removeFromParent(); mesh?.dispose(); },
  };
}

/** compile: make late arrivals wait, unseen, until their shaders are there, instead of the picture waiting for them. */
export function createCityDraws(scene, { compile = false } = {}) {
  watchJoins();
  const group = new THREE.Group();
  group.name = 'sysworld-batches';
  group.matrixAutoUpdate = false;
  scene.add(group);
  const mains = new Map(), shadows = new Map(), records = new Map(), dummies = new Map(), depths = [], casters = [];
  let hooked = null, listed = null;
  const size = new THREE.Vector2();
  let frame = 0, pixels = 1000, looked = -1;

  function view(batch, camera) {
    clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(clip);
    if (camera.isPerspectiveCamera) {
      eye.setFromMatrixPosition(camera.matrixWorld);
      // least radius per metre of distance that still covers MIN_PIXELS across
      return batch.list(frustum.planes, eye, MIN_PIXELS / (camera.projectionMatrix.elements[5] * pixels));
    }
    return batch.list(frustum.planes, null, MIN_TEXELS * (camera.right - camera.left) / MAP_SIZE / 2);
  }

  function ready(batch) {
    const mesh = batch.mesh;
    if (mesh.parent) return;
    mesh.name = batch.label;
    // a cascade that keeps its texels this frame asks with an empty frustum (sysworld-light.js): draw nothing into it
    mesh.frustumCulled = true;
    mesh.intersectsFrustum = passing => passing.planes[0].constant > -1e8;
    if (batch.shadow) {
      mesh.castShadow = true;
      mesh.layers.set(SHADOW_LAYER);
      mesh.customDepthMaterial = batch.depth = new THREE.MeshDepthMaterial({ side: batch.side });
      depths.push(batch.depth);
    }
    else {
      mesh.receiveShadow = batch.receive;
      if (batch.depth) { mesh.castShadow = true; mesh.customDepthMaterial = twin(batch.depth, 'batched'); }
    }
    mesh.onBeforeRender = (r, s, camera) => { if (camera !== listed || batch.depth) view(batch, camera); };
    mesh.onBeforeShadow = (r, object, camera, shadowCamera) => view(batch, shadowCamera);
    group.add(mesh);
    mesh.updateMatrixWorld(true);
  }

  const keyOf = mesh => [mesh.material.uuid, mesh.receiveShadow,
    mesh.castShadow && mesh.customDepthMaterial ? mesh.customDepthMaterial.uuid : '', signature(mesh.geometry)].join('|');

  function mainBatch(mesh, key) {
    const m = mesh.material, depth = mesh.castShadow ? mesh.customDepthMaterial : null;
    let batch = mains.get(key);
    if (!batch) {
      batch = createBatch(twin(m, 'batched'), indexed);
      batch.receive = mesh.receiveShadow;
      batch.depth = depth;
      batch.label = 'batch-' + (m.name || m.type);
      mains.set(key, batch);
    }
    return batch;
  }

  function shadowBatch(mesh) {
    const { side, shadowSide } = mesh.material, key = side + '|' + shadowSide;
    let batch = shadows.get(key);
    if (!batch) {
      // never seen by the view camera: the material only tells the shadow pass which side to draw
      const dummy = new THREE.MeshBasicMaterial({ side, colorWrite: false, depthWrite: false });
      dummy.shadowSide = shadowSide;
      dummies.set(key, dummy);
      batch = createBatch(dummy, depthGeometry);
      batch.label = 'batch-shadow-' + key;
      batch.shadow = true;
      batch.side = shadowSide ?? (side === THREE.FrontSide ? THREE.BackSide : side === THREE.BackSide ? THREE.FrontSide : side);
      shadows.set(key, batch);
    }
    return batch;
  }

  function take(mesh, merges) {
    // a batch of one saves nothing: such a mesh stays as it is until another of its kind turns up
    const key = drawsInBatch(mesh) ? keyOf(mesh) : null, main = !!key && (mesh.isInstancedMesh || mains.has(key) || merges.get(key) > 1);
    const plain = castsPlainly(mesh);
    if ((!main && !plain) || mesh.matrixWorld.determinant() <= 0) return;
    const capacity = mesh.isInstancedMesh ? mesh.instanceMatrix.count : 1;
    const record = { mesh, material: mesh.material, geometry: mesh.geometry, capacity, mask: mesh.layers.mask, cast: mesh.castShadow,
      main: null, shadow: null, slots: [], casters: [], matrix: new Float64Array(16), anchor: null, seen: new Float64Array(2),
      version: -1, count: -1, shown: false, casting: false, world: isWorld(mesh) };
    // rigid parts of a walking model stand on the ground of the model, not of their own joint
    for (let n = mesh.parent; n; n = n.parent) if (n.userData.swRig) { record.anchor = n; rigs.add(n); break; }
    if (record.anchor) rideAlong(mesh);
    if (main) {
      record.main = mainBatch(mesh, key);
      for (let i = 0; i < capacity; i++) record.slots.push(record.main.add(mesh.geometry));
      ready(record.main);
    }
    if (plain) {
      record.shadow = shadowBatch(mesh);
      for (let i = 0; i < capacity; i++) record.casters.push(record.shadow.add(mesh.geometry));
      ready(record.shadow);
      mesh.castShadow = false;
    }
    // drawn elsewhere, or (the invisible caster of a landmark) not drawn at all
    if (main || !mesh.material.colorWrite) mesh.layers.set(HIDDEN_LAYER);
    records.set(mesh, record);
  }

  function release(record) {
    for (const slot of record.slots) record.main.remove(slot);
    for (const slot of record.casters) record.shadow.remove(slot);
    record.mesh.layers.mask = record.mask;
    record.mesh.castShadow = record.cast;
    records.delete(record.mesh);
    walkAlone(record.mesh);
    if (record.anchor) offstage(record.anchor, false);
  }

  // A rig whose every visible part is drawn by a batch need not be walked by three's culling: its inner node is taken
  // off the stage (visible = false) while presence() goes on treating it as shown.
  const rigs = new Set();
  function offstage(rig, on) {
    if (offstaged.has(rig) === on) return;
    if (on) offstaged.add(rig); else offstaged.delete(rig);
    rig.visible = !on;
  }
  function stage() {
    for (const rig of rigs) {
      if (presence(rig) === 0) { rigs.delete(rig); offstage(rig, false); continue; }
      if (offstaged.has(rig) || !rig.visible) continue;
      let all = true;
      rig.traverse(n => { if (all && (n.isMesh || n.isSprite || n.isLine || n.isPoints || n.isLight) && n.layers.mask !== 1 << HIDDEN_LAYER) all = false; });
      if (all) offstage(rig, true);
    }
  }

  const candidates = [];
  function collect(node) {
    if (node === group) return;
    if (node.isMesh && node.layers.mask === 1 && !records.has(node)) candidates.push(node);
    if (node.isMesh && node.castShadow && node.isInstancedMesh && node.customDepthMaterial) {
      node.customDepthMaterial = twin(node.customDepthMaterial, 'instanced');
    }
    for (const child of node.children) collect(child);
  }
  /** Takes over every mesh below `root` that can be batched; new ones are also found while drawing. */
  function adopt(root = scene) {
    root.updateMatrixWorld(true);
    candidates.length = 0;
    collect(root);
    const merges = new Map();
    for (const mesh of candidates) {
      twoPasses(mesh);
      if (!drawsInBatch(mesh)) {
        if (mesh.isInstancedMesh && !Array.isArray(mesh.material) && !mesh.material.isShaderMaterial) mesh.material = twin(mesh.material, 'instanced');
        continue;
      }
      const key = keyOf(mesh);
      merges.set(key, (merges.get(key) || 0) + 1);
    }
    for (const mesh of candidates) take(mesh, merges);
    candidates.length = 0;
    stage();
  }

  // Late arrivals whose shaders are missing stay off every layer until those are compiled beside the running picture.
  const passed = new WeakMap(), waiting = new Map();
  let compiling = false, gone = false;
  function admit(renderer, node, queue) {
    if (node.material && node.layers.mask !== 2 ** HIDDEN_LAYER && passed.get(node) !== node.material && !waiting.has(node) &&
      (node.isMesh || node.isPoints || node.isLine || node.isSprite)) {
      passed.set(node, node.material);
      if (!isCompiled(renderer, node)) queue.push(node);
    }
    for (const child of node.children) admit(renderer, child, queue);
  }
  function gate(renderer) {
    const queue = [];
    admit(renderer, scene, queue);
    for (const node of queue) { waiting.set(node, node.layers.mask); node.layers.mask = 0; }
    if (compiling || !waiting.size) return;
    compiling = true;
    // after this frame: three cannot compile while it draws
    Promise.resolve().then(async () => {
      while (waiting.size && !gone) {
        const batch = [...waiting];
        await compileObjects(renderer, scene, batch.map(([node, mask]) => Object.create(node, { layers: { value: { mask } }, children: { value: [] } })));
        for (const [node, mask] of batch) { waiting.delete(node); if (node.layers.mask === 0) node.layers.mask = mask; }
      }
      compiling = false;
    });
  }

  // One sphere round a whole rig, mapped onto the island once per frame, serves the culling of all its parts.
  const RIG = { height: 1, radius: 1.9 };
  function rigSphere(rig) {
    if (rig.swSphereAt === frame) return rig.swSphere;
    const s = rig.swSphere ||= new THREE.Sphere();
    s.center.set(0, RIG.height, 0).applyMatrix4(rig.matrixWorld);
    s.radius = RIG.radius * rig.matrixWorld.getMaxScaleOnAxis();
    if (landActive()) mapSphere(s);
    rig.swSphereAt = frame;
    return s;
  }

  function write(record) {
    const { mesh, anchor } = record, count = mesh.isInstancedMesh ? Math.min(mesh.count, record.capacity) : 1;
    const cloth = record.material.defines?.SW_CLOTH !== undefined ? .12 : 0;
    for (let i = 0; i < record.capacity; i++) {
      const slot = record.slots[i], caster = record.casters[i];
      if (i >= count || !record.shown) {
        if (slot) record.main.hide(slot);
        if (caster) record.shadow.hide(caster);
        continue;
      }
      if (mesh.isInstancedMesh) { mesh.getMatrixAt(i, local); world.multiplyMatrices(mesh.matrixWorld, local); }
      else world.copy(mesh.matrixWorld);
      const g = (slot || caster).geometry, radius = g.radius * world.getMaxScaleOnAxis() + cloth;
      let bound = sphere;
      if (anchor) bound = rigSphere(anchor);
      else {
        sphere.center.copy(g.centre).applyMatrix4(world);
        sphere.radius = radius;
        if (!record.world && landActive()) mapSphere(sphere);
      }
      // the matrices are affine: the unused bottom row carries the anchor (sysworld-land-view.js)
      if (anchor) { world.elements[3] = record.seen[0]; world.elements[11] = record.seen[1]; }
      if (slot) record.main.set(slot, world, bound, radius);
      if (!caster) continue;
      if (record.casting) record.shadow.set(caster, world, bound, radius);
      else record.shadow.hide(caster);
    }
  }

  // 2: shown, 1: hidden, 0: no longer part of the scene; asked once per node and frame
  function presence(node) {
    if (node === scene) return node.visible ? 2 : 1;
    if (!node) return 0;
    if (node.swAsked === frame) return node.swPresent;
    const above = presence(node.parent);
    node.swAsked = frame;
    return node.swPresent = above === 2 && !node.visible && !offstaged.has(node) ? 1 : above;
  }

  function sync(record) {
    const mesh = record.mesh, state = presence(mesh), shown = state === 2;
    if (!state || mesh.material !== record.material || mesh.geometry !== record.geometry) return release(record);
    const casting = !!record.shadow && !mesh.userData.swNoCast;
    let changed = shown !== record.shown || casting !== record.casting;
    record.shown = shown; record.casting = casting;
    if (!shown) { if (changed) write(record); return; }
    const e = mesh.matrixWorld.elements, seen = record.matrix;
    for (let k = 0; k < 16; k++) if (seen[k] !== e[k]) { seen[k] = e[k]; changed = true; }
    if (record.anchor) {
      const a = record.anchor.matrixWorld.elements;
      if (record.seen[0] !== a[12] || record.seen[1] !== a[14]) { record.seen[0] = a[12]; record.seen[1] = a[14]; changed = true; }
    }
    if (mesh.isInstancedMesh && (mesh.instanceMatrix.version !== record.version || mesh.count !== record.count)) {
      record.version = mesh.instanceMatrix.version; record.count = mesh.count; changed = true;
    }
    if (changed) write(record);
  }

  // Called by three before it culls, with all world matrices up to date (scene.onBeforeRender).
  function prepare(renderer, _, camera) {
    pixels = renderer.getRenderTarget?.()?.height ?? renderer.getDrawingBufferSize?.(size).y ?? pixels;
    if (frame++ % SCAN === 0 || joined !== looked) {
      adopt();
      looked = joined;
      if (compile) gate(renderer);
    }
    for (const record of records.values()) sync(record);
    // a batch with nothing in view would cost a program bind for nothing
    if (camera?.isPerspectiveCamera) {
      listed = camera;
      for (const batch of mains.values()) if (!batch.depth) batch.mesh.visible = view(batch, camera) > 0;
    }
    if (!hooked && renderer.shadowMap?.render) hook(renderer.shadowMap);
  }

  function cast(node, layers) {
    if (!node.visible) return;
    // three walks the children of what it is given by itself
    if (node.castShadow && (node.layers.mask & layers) && (node.isMesh || node.isLine || node.isPoints)) return void casters.push(node);
    for (const child of node.children) cast(child, layers);
  }
  function hook(shadowMap) {
    // (traverse: three walks the whole scene once when the shadow type changes)
    const render = shadowMap.render, root = { visible: true, layers: new THREE.Layers(), children: casters, traverse: fn => scene.traverse(fn) };
    shadowMap.render = function (lights, drawn, camera) {
      if (drawn !== scene || !lights.length) return render.call(this, lights, drawn, camera);
      casters.length = 0;
      cast(scene, camera.layers.mask | 1 << SHADOW_LAYER);
      root.layers.mask = camera.layers.mask;
      render.call(this, lights, root, camera);
    };
    hooked = { shadowMap, render };
  }

  function dispose() {
    gone = true;
    if (hooked) hooked.shadowMap.render = hooked.render;
    for (const material of depths) material.dispose();
    for (const record of [...records.values()]) release(record);
    for (const batch of [...mains.values(), ...shadows.values()]) batch.dispose();
    for (const dummy of dummies.values()) dummy.dispose();
    mains.clear(); shadows.clear(); dummies.clear();
    group.removeFromParent();
  }

  function stats() {
    let bytes = 0, instances = 0;
    for (const batch of [...mains.values(), ...shadows.values()]) {
      const g = batch.mesh.geometry;
      for (const a of Object.values(g.attributes)) bytes += a.array.byteLength;
      bytes += g.index.array.byteLength;
      instances += batch.mesh.instanceCount;
    }
    return { sources: records.size, batches: mains.size, shadowBatches: shadows.size, instances, bytes };
  }
  return { group, adopt, prepare, dispose, stats };
}
