// Vegetation of the island: instanced levels of detail per species and variant, far impostors, wind, meadow.
// World space, metres. createPlants() loads ui/3d/system-world/island/plants through `load(file)`.
import * as THREE from 'three';
import { loadPlantAssets, bakeImpostors, PLANT_KINDS } from './sysworld-plant-assets.js';
import { plantMaterials, impostorMaterials } from './sysworld-plant-material.js';
import { createGrass } from './sysworld-plant-grass.js';
import { SHADOW_LAYER } from './sysworld-draws.js';

export { scatterIsland } from './sysworld-plant-scatter.js';
export { PLANT_KINDS };

const CELL = 32;
const FLOATS = 8;   // x, y, z, size, yaw, tilt, fade, hue
// distance (m, for a plant of nominal size) at which level 0, 1 and the last mesh level end
const RANGES = { tree: [22, 48, 90], shrub: [13, 27, 48], ground: [9, 20, 44] };
const DETAIL = { low: .55, medium: .75, high: 1, ultra: 1.35 };
const BAND = .08;   // half width of a cross-fade as a share of the switch distance
const FAR_SHRUB = 620;

export async function createPlants({ renderer, load, quality = 'high', reduced = false, alive = () => true }) {
  const assets = await loadPlantAssets({ load, quality, renderer });
  const impostors = await bakeImpostors(renderer, assets, quality, alive);
  const group = new THREE.Group();
  group.name = 'sysworld-plants';
  group.userData.world = true;
  const detail = DETAIL[quality] ?? 1;
  const shared = {
    ...assets.uniforms, ...impostors.uniforms,
    uTime: { value: 0 }, uWind: { value: new THREE.Vector4(.86, .5, 1, 0) }, uTrans: { value: 1 }, uCover: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  };

  // alpha-to-coverage only means something on a multisampled target
  function coverage(r, scene, camera, geometry, material) {
    const target = r.getRenderTarget();
    const on = target ? target.samples > 1 : r.getContextAttributes().antialias;
    shared.uCover.value = on ? 1 : 0;
    material.alphaToCoverage = on;
  }

  // The model's own height, the same for every instance: the divisor is larger than any instance count.
  const tall = assets.variants.map(v => new THREE.InstancedBufferAttribute(new Float32Array([v.hanging ? -(v.high - v.low) : v.high]), 1, false, 1 << 24));

  function bucket(base, material, depth, capacity, extra, cast, variant) {
    const geometry = new THREE.InstancedBufferGeometry();
    for (const [name, attribute] of Object.entries(base.attributes)) geometry.setAttribute(name, attribute);
    geometry.setIndex(base.index);
    const data = new THREE.InstancedInterleavedBuffer(new Float32Array(Math.max(1, capacity) * (FLOATS + extra)), FLOATS + extra);
    data.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('iPos', new THREE.InterleavedBufferAttribute(data, 4, 0));
    geometry.setAttribute('iRot', new THREE.InterleavedBufferAttribute(data, 4, 4));
    if (extra) geometry.setAttribute('iVariant', new THREE.InterleavedBufferAttribute(data, 1, FLOATS));
    if (variant) geometry.setAttribute('iHeight', tall[variant.index]);
    geometry.instanceCount = 0;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.customDepthMaterial = depth;
    mesh.frustumCulled = false;
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    mesh.visible = false;
    mesh.userData.world = true;
    mesh.onBeforeRender = coverage;
    material.userData.coverage = true;   // compileObjects() has to know before the first draw
    group.add(mesh);
    return { mesh, data, stride: FLOATS + extra, capacity: Math.max(1, capacity), count: 0, triangles: base.index.count / 3 };
  }

  // A caster is a twin mesh that draws only in the shadow pass, with the next coarser geometry and the same
  // instances; cascades wider than `reach` metres skip it (near plants never decide a far shadow).
  function caster(of, base, material, depth, reach) {
    const geometry = new THREE.InstancedBufferGeometry();
    for (const [name, attribute] of Object.entries(base.attributes)) geometry.setAttribute(name, attribute);
    geometry.setIndex(base.index);
    geometry.setAttribute('iPos', of.mesh.geometry.getAttribute('iPos'));
    geometry.setAttribute('iRot', of.mesh.geometry.getAttribute('iRot'));
    geometry.setAttribute('iHeight', of.mesh.geometry.getAttribute('iHeight'));
    geometry.instanceCount = 0;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.customDepthMaterial = depth;
    mesh.castShadow = true;
    mesh.visible = false;
    mesh.userData.world = true;
    mesh.userData.caster = true;
    mesh.layers.set(SHADOW_LAYER);   // the view camera does not even set the program up
    // a cascade's frustum is a box: opposite planes give its width
    // (a cascade that is not redrawn asks with an empty frustum of negative width)
    mesh.intersectsFrustum = frustum => {
      const width = frustum.planes[0].constant + frustum.planes[1].constant;
      return width > 0 && width <= reach;
    };
    mesh.onBeforeShadow = () => { geometry.instanceCount = of.count; };
    group.add(mesh);
    of.shadow = mesh;
  }

  function flush(b) {
    if (b.shadow) b.shadow.visible = b.count > 0;
    b.mesh.geometry.instanceCount = b.count;
    b.mesh.visible = b.count > 0;
    if (!b.count) return;
    b.data.clearUpdateRanges();
    b.data.addUpdateRange(0, b.count * b.stride);
    b.data.needsUpdate = true;
  }

  const { material, depth } = plantMaterials(shared);
  const farMaterials = impostorMaterials(shared);
  const card = new THREE.BufferGeometry();
  card.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  card.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  card.setIndex([0, 1, 2, 0, 2, 3]);

  let buckets = [], far = null, grass = null, flowerBuckets = [];
  let items = new Float32Array(0), kindOf = new Int16Array(0), cells = [], total = 0, dirty = true;
  const visible = { levels: [0, 0, 0, 0], cells: 0 };
  const byKind = {};
  for (const v of assets.variants) (byKind[v.kind] ||= []).push(v);

  function clearBuckets() {
    for (const set of buckets) for (const b of set || []) {
      b.mesh.removeFromParent(); b.mesh.geometry.dispose();
      b.shadow?.removeFromParent(); b.shadow?.geometry.dispose();
    }
    buckets = [];
    if (far) { far.mesh.removeFromParent(); far.mesh.geometry.dispose(); far = null; }
  }

  /** list: [{ kind, x, y, z, size = 1, yaw = 0, tilt = 0 }]; unknown kinds are skipped. */
  function set(list) {
    clearBuckets();
    const grid = new Map(), accepted = [];
    for (const e of list) {
      const variants = byKind[e.kind];
      if (!variants) continue;
      const hash = Math.abs(Math.sin(e.x * 12.9898 + e.z * 78.233) * 43758.5453) % 1;
      // neighbours along a row step through the variants
      const n = Math.abs(Math.floor(e.x / 4.1) + 2 * Math.floor(e.z / 4.1) + (hash > .7 ? 1 : 0));
      const v = variants[n % variants.length];
      const key = Math.floor(e.x / CELL) + ',' + Math.floor(e.z / CELL);
      let cell = grid.get(key);
      if (!cell) grid.set(key, cell = []);
      cell.push([e, v, hash]);
      accepted.push(v);
    }
    total = accepted.length;
    items = new Float32Array(total * FLOATS);
    kindOf = new Int16Array(total);
    cells = [];
    let i = 0;
    for (const entries of grid.values()) {
      const cell = { start: i, end: 0, box: new THREE.Box3(), top: 0 };
      const point = new THREE.Vector3();
      for (const [e, v, hash] of entries) {
        const size = e.size ?? 1;
        // a little own measure for every plant, so no two look the same
        const wobble = .93 + ((hash * 913) % 1) * .14;
        items.set([e.x, e.y, e.z, size * wobble, e.yaw ?? hash * 6.283, e.tilt ?? 0, 1, (hash * 531) % 1], i * FLOATS);
        kindOf[i] = v.index;
        const r = v.radius * size * 1.1;
        cell.box.expandByPoint(point.set(e.x - r, e.y + v.low * size, e.z - r));
        cell.box.expandByPoint(point.set(e.x + r, e.y + v.high * size * 1.1, e.z + r));
        cell.top = Math.max(cell.top, (v.high - v.low) * size);
        i++;
      }
      cell.end = i;
      cells.push(cell);
    }
    const per = new Array(assets.variants.length).fill(0);
    for (const v of accepted) per[v.index]++;
    buckets = assets.variants.map(v => {
      if (!per[v.index]) return null;
      // only the far mesh level casts with its own geometry
      const levels = [0, 1, 2].map(level => bucket(v.geometries[level], material, depth, per[v.index], 0, v.klass === 'tree' && level === 2, v));
      // nearest first: the depth test then rejects hidden leaves before they are shaded
      levels.forEach((b, level) => { b.mesh.renderOrder = level; });
      if (v.klass === 'tree') { caster(levels[0], v.geometries[1], material, depth, 150); caster(levels[1], v.geometries[2], material, depth, 420); }
      if (v.klass === 'shrub') caster(levels[0], v.geometries[1], material, depth, 70);
      return levels;
    });
    const farCount = accepted.filter(v => v.impostor).length;
    far = bucket(card, farMaterials.material, farMaterials.depth, farCount, 1, true);
    far.mesh.name = 'sysworld-plant-impostors';
    far.mesh.renderOrder = 4;
    dirty = true;
  }

  const eye = new THREE.Vector3(), look = new THREE.Vector3(), sun = new THREE.Vector3(0, 1, 0);
  const lastEye = new THREE.Vector3(1e9, 0, 0), lastLook = new THREE.Vector3(), lastSun = new THREE.Vector3();
  const frustum = new THREE.Frustum(), matrix = new THREE.Matrix4(), swept = new THREE.Box3(), shift = new THREE.Vector3();
  let lastLens = 0;

  function put(b, o, fade, variant) {
    if (b.count >= b.capacity) return;
    const to = b.data.array, at = b.count++ * b.stride;
    to[at] = items[o]; to[at + 1] = items[o + 1]; to[at + 2] = items[o + 2]; to[at + 3] = items[o + 3];
    to[at + 4] = items[o + 4]; to[at + 5] = items[o + 5]; to[at + 6] = fade; to[at + 7] = items[o + 7];
    if (variant !== undefined) to[at + FLOATS] = variant;
  }

  function cull(camera, lens) {
    matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(matrix);
    for (const set_ of buckets) if (set_) { set_[0].count = 0; set_[1].count = 0; set_[2].count = 0; }
    far.count = 0;
    visible.levels.fill(0);
    visible.cells = 0;
    for (const cell of cells) {
      // a cell also counts when only its shadow reaches the view
      swept.copy(cell.box);
      const stretch = Math.min(70, cell.top / Math.max(.12, sun.y));
      shift.copy(sun).multiplyScalar(-stretch);
      shift.y = 0;
      swept.min.x += Math.min(0, shift.x); swept.max.x += Math.max(0, shift.x);
      swept.min.z += Math.min(0, shift.z); swept.max.z += Math.max(0, shift.z);
      if (!frustum.intersectsBox(swept) && cell.box.distanceToPoint(eye) > 24) continue;
      visible.cells++;
      for (let i = cell.start; i < cell.end; i++) {
        const o = i * FLOATS, v = assets.variants[kindOf[i]], size = items[o + 3];
        const dx = items[o] - eye.x, dy = items[o + 1] + (v.low + v.high) * .5 * size - eye.y, dz = items[o + 2] - eye.z;
        const distance = Math.sqrt(dx * dx + dy * dy + dz * dz) * lens;
        const measure = v.klass === 'ground' ? Math.max(.7, size) : Math.min(1.5, Math.max(.6, Math.sqrt((v.high - v.low) * size / (v.klass === 'tree' ? 9 : 1.4))));
        const scale = detail * measure, ranges = RANGES[v.klass], set_ = buckets[v.index];
        let level = 0;
        while (level < 3 && distance > ranges[level] * scale * (1 + BAND)) level++;
        const edge = level < 3 ? ranges[level] * scale : Infinity;
        const fade = distance > edge * (1 - BAND) ? (edge * (1 + BAND) - distance) / (2 * BAND * edge) : 1;
        // this level, and the next one in the pixels this one gave up
        if (level < 3) { put(set_[level], o, Math.max(.001, fade)); visible.levels[level]++; }
        else if (v.impostor && (v.klass === 'tree' || distance < FAR_SHRUB)) { put(far, o, 1, v.index); visible.levels[3]++; }
        if (fade < 1) {
          if (level < 2) put(set_[level + 1], o, -Math.max(.001, fade));
          else if (level === 2 && v.impostor) put(far, o, -Math.max(.001, fade), v.index);
        }
      }
    }
    for (const set_ of buckets) if (set_) { flush(set_[0]); flush(set_[1]); flush(set_[2]); }
    flush(far);
  }

  /** elapsed seconds, the view camera in world space, the direction towards the sun (THREE.Vector3 or [x, y, z]). */
  function update(elapsed, camera, sunDirection) {
    shared.uTime.value = reduced ? 0 : elapsed;
    if (sunDirection) {
      if (Array.isArray(sunDirection)) sun.fromArray(sunDirection).normalize();
      else sun.copy(sunDirection).normalize();
      shared.uSunDir.value.copy(sun);
    }
    camera.updateMatrixWorld();
    if (grass) grass.update(camera);
    if (!far) return;
    eye.setFromMatrixPosition(camera.matrixWorld);
    camera.getWorldDirection(look);
    const lens = Math.tan(camera.fov * Math.PI / 360) / camera.zoom / .42;
    if (!dirty && eye.distanceToSquared(lastEye) < .09 && look.dot(lastLook) > .99995 && sun.dot(lastSun) > .999 && lens === lastLens) return;
    dirty = false;
    lastEye.copy(eye); lastLook.copy(look); lastSun.copy(sun); lastLens = lens;
    cull(camera, lens);
  }

  /** Streams meadow grass and wildflowers around the camera: { heightAt, maskAt, normalAt, bounds, density }. */
  function addGrass(field) {
    removeGrass();
    const flowers = ['daisy', 'lavender', 'grass'].map((kind, n) => {
      const v = byKind[kind][n === 0 ? 1 : 0];
      const near = bucket(v.geometries[1], material, depth, 1400, 0, false, v);
      const distant = bucket(v.geometries[2], material, depth, 2400, 0, false, v);
      flowerBuckets.push(near, distant);
      const one = new Float32Array(FLOATS);
      const emit = (b, fade) => {
        if (b.count >= b.capacity) return;
        const at = b.count++ * b.stride;
        b.data.array.set(one, at);
        b.data.array[at + 6] = fade;
      };
      return {
        begin() { near.count = distant.count = 0; },
        push(x, y, z, size, yaw, hue, away, limit) {
          if (away > limit) return;
          one[0] = x; one[1] = y; one[2] = z; one[3] = size; one[4] = yaw; one[7] = hue;
          emit(away < 17 ? near : distant, Math.min(1, Math.max(.001, (limit - away) / (limit * .25))));
        },
        end() { flush(near); flush(distant); },
      };
    });
    grass = createGrass({ shared, quality, field, flowers });
    for (const mesh of grass.meshes) { mesh.onBeforeRender = coverage; mesh.material.userData.coverage = true; mesh.renderOrder = 3; group.add(mesh); }
    return grass;
  }

  function removeGrass() {
    grass?.dispose();
    grass = null;
    for (const b of flowerBuckets) { b.mesh.removeFromParent(); b.mesh.geometry.dispose(); }
    flowerBuckets = [];
  }

  function setPhase(phase) {
    // less light comes through the leaves by moonlight; the evening sun sets the crowns glowing
    shared.uTrans.value = phase.stars > .5 ? .35 : phase.sun[1] < .4 ? 1.15 : .9;
  }

  function stats() {
    let draws = 0, triangles = 0, instances = 0;
    for (const mesh of group.children) {
      if (!mesh.visible || mesh.userData.caster) continue;
      const n = mesh.geometry.instanceCount;
      draws++;
      instances += n;
      triangles += n * mesh.geometry.index.count / 3;
    }
    const bytes = assets.bytes();
    return {
      planted: total, cells: visible.cells, levels: visible.levels.slice(), draws, triangles, instances,
      grass: grass?.stats() ?? null, geometryBytes: bytes.geometry, textureBytes: bytes.texture, impostorBytes: impostors.bytes,
      impostorSize: [impostors.width, impostors.height],
    };
  }

  function dispose() {
    removeGrass();
    clearBuckets();
    for (const m of [material, depth, farMaterials.material, farMaterials.depth]) m.dispose();
    card.dispose();
    impostors.dispose();
    assets.dispose();
    group.removeFromParent();
  }

  return {
    group, kinds: Object.keys(PLANT_KINDS), set, addGrass, setPhase, update, stats, dispose,
    setWind(x, z, strength = 1) { const n = Math.hypot(x, z) || 1; shared.uWind.value.set(x / n, z / n, strength, 0); },
  };
}
