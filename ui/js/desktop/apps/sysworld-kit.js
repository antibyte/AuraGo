// The island's model kit (ui/3d/system-world/island/kit, written by scripts/build-system-world-island.mjs): cached
// loading per design and level, instanced props with a level per 48 m chunk, and landmarks that show their coarse
// level at once and cross-fade to finer ones as the camera comes near. Distances in metres.
//
// Packed meshes are quantised; they are baked to metres here, because the materials, the cloth and the splitting
// of glass work in metres. Matrices passed in are plan space, or world space with {world: true}.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { landActive, tessellate, markUpright } from './sysworld-land-view.js';
import { mapPoint } from './sysworld-land.js';
import { createContactShadows } from './sysworld-kit-contact.js';
import { districts } from './sysworld-island-city-layout.js';

const TIERS = {
  low: { finest: 1, landmark: [0, 110], prop: 0 },
  medium: { finest: 0, landmark: [45, 130], prop: .65 },
  high: { finest: 0, landmark: [75, 210], prop: 1 },
  ultra: { finest: 0, landmark: [120, 320], prop: 1.6 },
};
const CHUNK = 48, FADE = .7, HYSTERESIS = 1.12;
// Lit materials are one per design only so that a district's lights can follow its activity. Everything else shares
// one (all robots another: theirs carry a signal), so that the draw batches can merge them.
const LIT = new Set(['warm', 'aqua', 'glass']), ACTIVE = new Set(districts.map(d => d.asset));
export function shareLights(root, materials, id, world = false) {
  if (ACTIVE.has(id)) return;
  const as = id.startsWith('robot-') ? 'robot-runner' : '';
  root.traverse(n => { if (n.isMesh && LIT.has(n.userData.swName)) n.material = materials.get(n.userData.swName, { world, id: as }); });
}

// Object3D.clone leaves out the depth materials: world-space casters would be mapped by the land a second time,
// and cloth shadows would not move.
function copyModel(source) {
  const root = source.clone(true), from = [], to = [];
  source.traverse(n => from.push(n));
  root.traverse(n => to.push(n));
  from.forEach((n, i) => {
    if (n.customDepthMaterial) to[i].customDepthMaterial = n.customDepthMaterial;
    if (n.customDistanceMaterial) to[i].customDistanceMaterial = n.customDistanceMaterial;
  });
  return root;
}

function floats(attribute, size = attribute.itemSize) {
  const out = new Float32Array(attribute.count * size);
  for (let i = 0; i < attribute.count; i++) for (let k = 0; k < size; k++) out[i * size + k] = attribute.getComponent(i, k);
  return out;
}

// One geometry in metres with the same attribute layout for every mesh, so that any two can be merged.
function bake(source, matrix) {
  const geometry = new THREE.BufferGeometry(), count = source.attributes.position.count;
  geometry.setAttribute('position', new THREE.BufferAttribute(floats(source.attributes.position), 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(floats(source.attributes.normal), 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(source.attributes.uv ? floats(source.attributes.uv) : new Float32Array(count * 2), 2));
  const colour = new Uint8Array(count * 4).fill(255), c = source.attributes.color;
  if (c) for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) colour[i * 4 + k] = Math.round(c.getComponent(i, k) * 255);
  geometry.setAttribute('color', new THREE.BufferAttribute(colour, 4, true));
  geometry.setIndex(new THREE.BufferAttribute(source.index ? new Uint32Array(source.index.array) : Uint32Array.from({ length: count }, (_, i) => i), 1));
  if (matrix) geometry.applyMatrix4(matrix);
  return geometry;
}

export function createKit({ base = '', materials, quality = 'high', load = null }) {
  const tier = TIERS[quality] || TIERS.high;
  const fetchFile = load || (async (url, type) => {
    const response = await fetch(base + '3d/system-world/' + url);
    if (!response.ok) throw Error('sysworld kit: ' + response.status + ' ' + url);
    return response[type === 'json' ? 'json' : 'arrayBuffer']();
  });
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const contact = createContactShadows();
  const owned = new Set(), templates = new Map(), live = new Set();
  let manifest = null, byId = new Map(), bytes = 0, disposed = false;

  const ready = fetchFile('island/kit/manifest.json', 'json').then(data => {
    manifest = data;
    byId = new Map(data.assets.map(a => [a.id, a]));
    return data;
  });

  const asset = id => {
    const found = byId.get(id);
    if (!found) throw Error('sysworld kit: unknown design ' + id);
    return found;
  };

  /* A design at one level: a Group holding one group per part ('structure' for everything that stands still, one
     per moving part with its pivot) with one mesh per material. Robots and the tram keep their node tree for
     their clips. */
  async function parse(id, level, world) {
    await ready;
    await MeshoptDecoder.ready;
    const lod = asset(id).lods[level];
    const data = await fetchFile('island/kit/' + lod.file, 'arrayBuffer');
    const gltf = await loader.parseAsync(data, '');
    if (disposed) throw Error('sysworld kit: disposed');
    bytes += data.byteLength;
    const names = new Set(gltf.parser.json.nodes.map(n => n.name).filter(Boolean));
    const scene = gltf.scene;
    scene.updateMatrixWorld(true);
    const meshes = [];
    scene.traverse(n => { if (n.isMesh) meshes.push(n); });
    const isNode = n => names.has(n.userData.name);
    let root;
    if (gltf.animations.length) {
      for (const mesh of meshes) {
        const name = mesh.material.name;
        if (isNode(mesh)) mesh.geometry = bake(mesh.geometry, null);
        else {
          mesh.updateMatrix();
          mesh.geometry = bake(mesh.geometry, mesh.matrix);
          mesh.position.set(0, 0, 0); mesh.quaternion.identity(); mesh.scale.set(1, 1, 1);
        }
        mesh.userData.swName = name;
      }
      root = scene;
    } else {
      root = new THREE.Group();
      const parts = new Map();
      const still = name => name === 'structure' || name === '' || /_(glass_)?[0-2]$/.test(name);
      for (const mesh of meshes) {
        let node = mesh;
        while (node.parent && !isNode(node)) node = node.parent;
        const nodeName = node.userData.name || '', key = still(nodeName) ? 'structure' : nodeName;
        if (!parts.has(key)) parts.set(key, { pivot: key === 'structure' ? new THREE.Vector3() : node.getWorldPosition(new THREE.Vector3()), list: new Map() });
        const part = parts.get(key);
        const matrix = mesh.matrixWorld.clone().premultiply(new THREE.Matrix4().makeTranslation(-part.pivot.x, -part.pivot.y, -part.pivot.z));
        const name = mesh.material.name;
        if (!part.list.has(name)) part.list.set(name, []);
        part.list.get(name).push(bake(mesh.geometry, matrix));
      }
      for (const [key, part] of parts) {
        const group = new THREE.Group();
        group.name = key;
        group.position.copy(part.pivot);
        for (const [name, list] of part.list) {
          let geometry = list.length === 1 ? list[0] : mergeGeometries(list);
          if (list.length > 1) for (const g of list) g.dispose();
          if (!world && landActive()) geometry = tessellate(geometry, 2.5);
          const mesh = new THREE.Mesh(geometry);
          mesh.name = key + '.' + name;
          mesh.userData.swName = name;
          mesh.material = materials.get(name, { world, id });
          group.add(mesh);
        }
        root.add(group);
      }
    }
    for (const mesh of meshes) mesh.material.dispose?.();
    materials.apply(root, { id, world });
    shareLights(root, materials, id, world);
    root.traverse(n => { if (n.isMesh) owned.add(n.geometry); });
    return { root, animations: gltf.animations, level, triangles: lod.triangles };
  }

  function template(id, level, world) {
    const key = id + '|' + level + '|' + (world ? 1 : 0);
    if (!templates.has(key)) templates.set(key, parse(id, level, world));
    return templates.get(key);
  }

  // A copy that shares geometry and materials.
  async function loadModel(id, level = 0, { world = false } = {}) {
    const source = await template(id, level, world);
    if (!world && gltfAnimated(source)) markUpright(source.root);
    const root = copyModel(source.root);
    // residents and the tram carry their shadow with them
    const shadow = gltfAnimated(source) && contact.decal(id, source.root, world);
    if (shadow) {
      const mesh = new THREE.Mesh(shadow.geometry, shadow.material);
      mesh.name = 'contact';
      root.add(mesh);
    }
    return { root, animations: source.animations, level, triangles: source.triangles };
  }

  const gltfAnimated = source => source.animations.length > 0;

  const radiusOf = a => {
    const { min, max } = a.lods[0].bounds;
    return Math.hypot(Math.max(-min[0], max[0]), Math.max(-min[1], max[1]), Math.max(-min[2], max[2]));
  };
  // World position of a point given in the space of the matrices.
  const toWorldPoint = (point, world) => (!world && landActive() ? mapPoint(point) : point);

  /* Static props: one InstancedMesh per level, part and material; each chunk of instances picks its level. */
  function instances(id, matrices, { world = false } = {}) {
    const group = new THREE.Group();
    group.name = 'kit-' + id;
    const chunks = new Map(), at = new THREE.Vector3(), eye = new THREE.Vector3(), m = new THREE.Matrix4(), local = new THREE.Matrix4();
    matrices.forEach((matrix, i) => {
      at.setFromMatrixPosition(matrix);
      const key = Math.floor(at.x / CHUNK) + ',' + Math.floor(at.z / CHUNK);
      if (!chunks.has(key)) chunks.set(key, { list: [], box: new THREE.Box3(), centre: new THREE.Vector3(), radius: 0, level: -1 });
      const chunk = chunks.get(key);
      chunk.list.push(i);
      chunk.box.expandByPoint(at);
    });
    const list = [...chunks.values()];
    const levels = [null, null, null], pending = [false, false, false], local_ = new Map();
    let reach = 1, near = 20, size = 0, dirty = true, gone = false, shade = null;
    const sphere = new THREE.Sphere();
    const loaded = ready.then(() => {
      reach = radiusOf(asset(id));
      size = Math.max(1, ...matrices.map(x => x.getMaxScaleOnAxis()));
      near = Math.max(22, reach * 12) * tier.prop;
      const all = new THREE.Box3();
      for (const chunk of list) {
        chunk.box.getCenter(chunk.centre);
        chunk.radius = chunk.box.getSize(at).length() / 2;
        toWorldPoint(chunk.centre, world);
        all.union(chunk.box);
      }
      all.getBoundingSphere(sphere);
      sphere.radius += reach * size;
      return want(2);
    });

    async function want(level) {
      if (levels[level] || pending[level] || gone) return;
      pending[level] = true;
      const source = await template(id, level, world);
      if (gone || disposed) return;
      // buildings and furniture stand on the ground of their own anchor, or walls and ramps would shear them
      if (!world) markUpright(source.root);
      source.root.updateMatrixWorld(true);
      const meshes = [];
      source.root.traverse(n => {
        if (!n.isMesh) return;
        const mesh = new THREE.InstancedMesh(n.geometry, n.material, matrices.length);
        mesh.count = 0;
        mesh.name = n.name;
        mesh.castShadow = n.castShadow;
        mesh.receiveShadow = n.receiveShadow;
        mesh.customDepthMaterial = n.customDepthMaterial;
        mesh.userData = { ...n.userData, part: n.parent === source.root ? '' : n.parent.name };
        // the sphere covers every instance, whichever of them are in the buffer
        mesh.boundingSphere = sphere;
        group.add(mesh);
        meshes.push({ mesh, base: n.matrixWorld.clone(), part: n.parent.name, pivot: n.parent.position.clone() });
      });
      levels[level] = meshes;
      dirty = true;
      const shadow = !shade && contact.decal(id, source.root, world);
      if (shadow) {
        shade = new THREE.InstancedMesh(shadow.geometry, shadow.material, matrices.length);
        shade.name = 'contact';
        matrices.forEach((matrix, i) => shade.setMatrixAt(i, matrix));
        shade.boundingSphere = sphere;
        group.add(shade);
      }
    }

    const shown = wanted => {
      for (let d = 0; d < 3; d++) {
        if (levels[wanted + d]) return wanted + d;
        if (levels[wanted - d]) return wanted - d;
      }
      return -1;
    };

    function fill() {
      for (let level = 0; level < 3; level++) {
        const meshes = levels[level];
        if (!meshes) continue;
        let count = 0;
        for (const entry of meshes) {
          count = 0;
          const move = local_.get(entry.part);
          local.copy(entry.base);
          // a moving part turns about its own pivot
          if (move) local.makeTranslation(entry.pivot).multiply(move);
          for (const chunk of list) {
            if (shown(chunk.level) !== level) continue;
            for (const i of chunk.list) entry.mesh.setMatrixAt(count++, m.multiplyMatrices(matrices[i], local));
          }
          entry.mesh.count = count;
          entry.mesh.visible = count > 0;
          entry.mesh.instanceMatrix.needsUpdate = true;
        }
      }
      dirty = false;
    }

    const handle = {
      id, group, ready: loaded,
      update(camera) {
        if (!manifest || gone) return;
        eye.setFromMatrixPosition(camera.matrixWorld);
        for (const chunk of list) {
          const d = Math.max(0, eye.distanceTo(chunk.centre) - chunk.radius);
          const slack = chunk.level < 0 ? 1 : HYSTERESIS;
          let level = d < near * (chunk.level === 0 ? slack : 1) ? 0 : d < near * 3.2 * (chunk.level === 1 ? slack : 1) ? 1 : 2;
          level = Math.max(level, tier.finest);
          if (level !== chunk.level) { chunk.level = level; dirty = true; want(level); }
        }
        if (dirty) fill();
      },
      // local transform of a moving part (lamp beam, fountain sculpture), applied to every instance
      pose(part, matrix) {
        if (!local_.has(part)) local_.set(part, new THREE.Matrix4());
        local_.get(part).copy(matrix);
        dirty = true;
      },
      dispose() {
        gone = true;
        live.delete(handle);
        for (const mesh of group.children) mesh.dispose();
        group.clear();
        group.removeFromParent();
      },
    };
    live.add(handle);
    return handle;
  }

  /* A landmark: level 2 at once, finer ones by the distance from the camera to its bounds, dithered into each
     other over 0.7 s so that nothing pops. */
  let serial = 0;
  function landmark(id, matrix, { world = false } = {}) {
    const group = new THREE.Group();
    group.name = 'kit-' + id;
    group.matrixAutoUpdate = false;
    group.matrix.copy(matrix);
    group.matrixWorldNeedsUpdate = true;
    const fades = [0, 1].map(() => ({ key: 'fade' + (serial++), value: new THREE.Vector2() }));
    const views = [null, null, null], pending = [false, false, false];
    const eye = new THREE.Vector3(), box = new THREE.Box3(), inverse = new THREE.Matrix4(), near = new THREE.Vector3();
    let current = null, previous = null, t = 1, slot = 0, wanted = 2, forced = null, gone = false;

    async function want(level) {
      if (views[level] || pending[level] || gone) return;
      pending[level] = true;
      const source = await template(id, level, world);
      if (gone || disposed) return;
      if (!world) markUpright(source.root);
      views[level] = source;
    }
    const loaded = ready.then(() => {
      const { min, max } = asset(id).lods[0].bounds;
      box.min.fromArray(min); box.max.fromArray(max);
      return want(2);
    }).then(() => { if (!current && !gone) show(2, false); });

    // Materials with a fade of their own only while two levels overlap; at rest the shared ones, which the draw
    // batches can merge (sysworld-draws.js).
    const dress = (root, fade) => root.traverse(n => {
      if (n.isMesh) n.material = materials.get(n.userData.swName, { world, id, fade });
    });
    function show(level, fade) {
      const root = copyModel(views[level].root);
      slot = 1 - slot;
      const own = fades[slot];
      dress(root, fade && current ? own : null);
      root.userData.level = level;
      group.add(root);
      if (fade && current) {
        previous = current;
        dress(previous, fades[1 - slot]);
        previous.traverse(n => { if (n.isMesh) n.castShadow = false; });
        t = 0;
        own.value.set(0, 1);
        fades[1 - slot].value.set(0, -1);
      } else {
        if (current) group.remove(current);
        own.value.set(0, 0);
      }
      current = root;
    }

    const handle = {
      id, group, ready: loaded,
      get level() { return current?.userData.level ?? -1; },
      // loads and shows one level without a fade (still pictures, tests)
      async force(level) {
        forced = level;
        await loaded;
        pending[level] = !!views[level];
        if (!views[level]) views[level] = await template(id, level, world);
        if (!world) markUpright(views[level].root);
        if (previous) { group.remove(previous); previous = null; t = 1; }
        show(level, false);
      },
      update(camera, dt = 1 / 60) {
        if (!current || gone) return;
        if (previous) {
          t = Math.min(1, t + dt / FADE);
          fades[slot].value.x = t;
          fades[1 - slot].value.x = t;
          if (t >= 1) { group.remove(previous); previous = null; fades[slot].value.set(0, 0); dress(current, null); }
          return;
        }
        if (forced !== null) return;
        // distance to the bounding box, measured where the picture is made
        if (!world && landActive()) {
          near.setFromMatrixPosition(group.matrixWorld);
          const centre = box.getCenter(eye).applyMatrix4(group.matrixWorld);
          const reach = box.getSize(near).length() * .4;
          mapPoint(centre);
          eye.setFromMatrixPosition(camera.matrixWorld);
          var distance = Math.max(0, eye.distanceTo(centre) - reach);
        } else {
          eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inverse.copy(group.matrixWorld).invert());
          var distance = box.distanceToPoint(eye);
        }
        const [a, b] = tier.landmark, level = current.userData.level;
        wanted = Math.max(tier.finest, distance < a * (level === 0 ? HYSTERESIS : 1) ? 0 : distance < b * (level <= 1 ? HYSTERESIS : 1) ? 1 : 2);
        if (wanted === level) return;
        if (views[wanted]) show(wanted, true); else want(wanted);
      },
      dispose() {
        gone = true;
        live.delete(handle);
        for (const fade of fades) materials.release(fade);
        group.clear();
        group.removeFromParent();
      },
    };
    live.add(handle);
    return handle;
  }

  return {
    ready,
    get manifest() { return manifest; },
    load: loadModel,
    instances,
    landmark,
    // planting spots [kind, x, y, z, size, yaw] in the design's local axes; after `ready`
    spots: id => asset(id).plants,
    navigation: id => asset(id).navigation,
    stats() {
      let buffers = 0;
      for (const geometry of owned) {
        for (const key in geometry.attributes) buffers += geometry.attributes[key].array.byteLength;
        buffers += geometry.index?.array.byteLength || 0;
      }
      return { templates: templates.size, fileBytes: bytes, bufferBytes: buffers, objects: live.size };
    },
    dispose() {
      disposed = true;
      for (const handle of [...live]) handle.dispose();
      for (const geometry of owned) geometry.dispose();
      owned.clear();
      contact.dispose();
      templates.clear();
    },
  };
}
