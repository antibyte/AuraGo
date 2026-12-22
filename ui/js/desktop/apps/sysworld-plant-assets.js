// Loading of the vegetation files (ui/3d/system-world/island/plants) and the runtime bake of the far impostors.
import * as THREE from 'three';
import { bakeMaterial, VARIANT_SLOTS } from './sysworld-plant-material.js';
import { compileMaterials, uploadTextures } from './sysworld-compile.js';

export const PLANT_KINDS = Object.freeze({
  pine: 'tree', jacaranda: 'tree', palm: 'tree', fanpalm: 'tree', cypress: 'tree', carob: 'tree', banana: 'tree', olive: 'tree',
  shrub: 'shrub', hibiscus: 'shrub', bougain: 'shrub', bougainhang: 'shrub', vine: 'shrub',
  fern: 'ground', monstera: 'ground', lavender: 'ground', agapanthus: 'ground', daisy: 'ground', grass: 'ground', reed: 'ground', lily: 'ground',
});
const HANGING = new Set(['bougainhang', 'vine']);
const BITMAP = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
const TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array };
const ITEMS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

// The files are written by plants.py with one fixed layout, so this reads exactly that.
function parseModels(buffer) {
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== 0x46546C67) throw Error('sysworld-plants: not a GLB');
  const jsonLength = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLength)));
  const bin = 28 + jsonLength;
  const read = index => {
    const accessor = json.accessors[index], bufferView = json.bufferViews[accessor.bufferView], Type = TYPES[accessor.componentType];
    const items = ITEMS[accessor.type], stride = (bufferView.byteStride || items * Type.BYTES_PER_ELEMENT) / Type.BYTES_PER_ELEMENT;
    const source = new Type(buffer, bin + (bufferView.byteOffset || 0), accessor.count * stride);
    if (stride === items) return { array: source.slice(), items, normalized: !!accessor.normalized };
    const array = new Type(accessor.count * items);
    for (let i = 0; i < accessor.count; i++) for (let k = 0; k < items; k++) array[i * items + k] = source[i * stride + k];
    return { array, items, normalized: !!accessor.normalized };
  };
  const models = {};
  for (const node of json.nodes) {
    const primitive = json.meshes[node.mesh].primitives[0], a = primitive.attributes, scale = node.scale?.[0] ?? 1;
    const raw = read(a.POSITION).array, position = new Float32Array(raw.length);
    for (let i = 0; i < raw.length; i++) position[i] = raw[i] / 32767 * scale;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    for (const [name, key] of [['normal', 'NORMAL'], ['uv', 'TEXCOORD_0'], ['aColor', 'COLOR_0'], ['aData', '_DATA']]) {
      const data = read(a[key]);
      geometry.setAttribute(name, new THREE.BufferAttribute(data.array, data.items, data.normalized));
    }
    geometry.setIndex(new THREE.BufferAttribute(read(primitive.indices).array, 1));
    geometry.computeBoundingBox();
    models[node.name] = geometry;
  }
  return models;
}

async function blobOf(load, file) {
  const result = await load(file);
  if (result instanceof Blob) return result;
  if (result instanceof ArrayBuffer) return new Blob([result]);
  if (result?.ok === false) throw Error('sysworld-plants: cannot load ' + file);
  return result.blob();
}

export async function loadPlantAssets({ load, quality, renderer }) {
  const anisotropy = Math.min(quality === 'low' ? 2 : 8, renderer.capabilities.getMaxAnisotropy());
  const textures = [];
  const texture = (image, { srgb = false, repeat = false, mipmaps = null } = {}) => {
    const t = new THREE.Texture(image);
    t.flipY = false;
    t.anisotropy = anisotropy;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (mipmaps) { t.mipmaps = mipmaps; t.generateMipmaps = false; }
    t.needsUpdate = true;
    textures.push(t);
    return t;
  };
  const meta = JSON.parse(await (await blobOf(load, 'atlas.json')).text());
  const bitmap = async (file, ...rect) => createImageBitmap(await blobOf(load, file), ...rect, BITMAP);
  const [full, sheetBlob] = await Promise.all([blobOf(load, 'atlas.webp'), blobOf(load, 'atlas-mips.webp')]);
  const levels = await Promise.all([createImageBitmap(full, BITMAP), ...meta.mips.map(([x, y, s]) => createImageBitmap(sheetBlob, x, y, s, s, BITMAP))]);
  // the low tier starts one level down: a quarter of the memory
  if (quality === 'low') levels.shift().close();
  const uniforms = { uAtlas: { value: texture(levels[0], { srgb: true, mipmaps: levels }) } };
  const names = { uData: 'atlas-data', uBark: 'bark', uBarkNormal: 'bark-n', uPalm: 'palmbark', uPalmNormal: 'palmbark-n' };
  await Promise.all(Object.entries(names).map(async ([uniform, file]) => {
    uniforms[uniform] = { value: texture(await bitmap(file + '.webp'), { srgb: file === 'bark' || file === 'palmbark', repeat: uniform !== 'uData' }) };
  }));

  const variants = [];
  const kinds = {};
  await Promise.all(Object.keys(PLANT_KINDS).map(async kind => {
    kinds[kind] = parseModels(await (await blobOf(load, kind + '.glb')).arrayBuffer());
  }));
  for (const [kind, klass] of Object.entries(PLANT_KINDS)) {
    for (let v = 0; kinds[kind][v + '_0']; v++) {
      const geometries = [0, 1, 2].map(level => kinds[kind][`${v}_${level}`]);
      const box = geometries[0].boundingBox;
      const position = geometries[0].attributes.position.array;
      let radius = 0;
      for (let i = 0; i < position.length; i += 3) radius = Math.max(radius, position[i] * position[i] + position[i + 2] * position[i + 2]);
      variants.push({
        kind, klass, index: variants.length, geometries, radius: Math.sqrt(radius),
        low: box.min.y, high: box.max.y, hanging: HANGING.has(kind), impostor: klass !== 'ground',
      });
    }
  }
  if (variants.length > VARIANT_SLOTS) throw Error('sysworld-plants: more variants than uniform slots');

  const bytes = () => {
    let geometry = 0;
    for (const v of variants) for (const g of v.geometries) {
      for (const a of Object.values(g.attributes)) geometry += a.array.byteLength;
      geometry += g.index.array.byteLength;
    }
    const base = levels[0].width;
    const texel = base * base * 4 * 4 / 3 + 2048 * 2048 * 4 * 4 / 3 + 2 * 1024 * 1024 * 4 * 4 / 3 + 2 * 512 * 512 * 4 * 4 / 3;
    return { geometry, texture: Math.round(texel) };
  };
  return {
    uniforms, variants, bytes,
    dispose() {
      for (const t of textures) t.dispose();
      for (const level of levels) level.close();
      for (const v of variants) for (const g of v.geometries) g.dispose();
    },
  };
}

const ELEVATIONS = [.1, .66, 1.22];
const FRAMES = { low: [64, 32], medium: [96, 48], high: [128, 64], ultra: [160, 80] };

// Share of the direct sun a far card passes to its leaves, matched against the self-shadowed mesh levels.
const SUNLIT = { pine: .37, jacaranda: .46, carob: .4, olive: .24, cypress: .49, palm: .76, fanpalm: .7, banana: .75 };

const SLICE = 5;   // ms of drawing before the page gets its turn

/** Renders every tree and shrub variant from 8 directions and 3 heights into one albedo and one data atlas. */
export async function bakeImpostors(renderer, assets, quality, alive = () => true) {
  const [treeSize, shrubSize] = FRAMES[quality] || FRAMES.high;
  const width = Math.min(4096, renderer.capabilities.maxTextureSize);
  const list = assets.variants.filter(v => v.impostor);
  const frames = VARIANT_SLOTS;
  const frame = Array.from({ length: frames }, () => new THREE.Vector4(1, 0, 64, 0));
  const slot = Array.from({ length: frames }, () => new THREE.Vector4(0, 0, 1, 0));
  // each variant is a block of 8 x 3 frames; blocks fill shelves, big frames first
  let x = 0, y = 0, shelf = 0;
  for (const v of [...list].sort((a, b) => (b.klass === 'tree') - (a.klass === 'tree'))) {
    const size = v.klass === 'tree' ? treeSize : shrubSize;
    if (x + size * 8 > width) { x = 0; y += shelf; shelf = 0; }
    const centre = (v.low + v.high) / 2, tall = (v.high - v.low) / 2;
    let half = v.radius;
    for (const e of ELEVATIONS) half = Math.max(half, tall * Math.cos(e) + v.radius * Math.sin(e) * .8);
    frame[v.index].set(half * 1.02, centre, size, v.hanging ? 1 : 0);
    slot[v.index].set(x, y, 8, SUNLIT[v.kind] ?? .6);
    x += size * 8;
    shelf = Math.max(shelf, size * 3);
  }
  const height = y + shelf;

  const options = { count: 2, depthBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true };
  const atlas = new THREE.WebGLRenderTarget(width, height, options);
  const scratch = new THREE.WebGLRenderTarget(treeSize, treeSize, { count: 2, samples: 4 });
  const copy = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false,
    uniforms: { a: { value: scratch.textures[0] }, b: { value: scratch.textures[1] }, used: { value: 1 } },
    vertexShader: 'uniform float used; out vec2 vUv; void main(){ vUv = uv * used; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D a, b; in vec2 vUv;
      layout(location = 0) out vec4 c0; layout(location = 1) out vec4 c1;
      void main(){ c0 = texture(a, vUv); c1 = texture(b, vUv); }`,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), copy);
  quad.frustumCulled = false;
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const camera = new THREE.OrthographicCamera();
  const mesh = new THREE.Mesh();
  mesh.frustumCulled = false;
  const material = bakeMaterial(assets.uniforms, 1);
  mesh.material = material;
  await compileMaterials(renderer, [material, copy]);
  await uploadTextures(renderer, [...new Set(Object.values(assets.uniforms).map(u => u.value))]);
  // The running picture is drawn between two slices, so each one leaves the renderer as it found it.
  const previous = { colour: new THREE.Color() };
  const enter = () => {
    Object.assign(previous, { target: renderer.getRenderTarget(), alpha: renderer.getClearAlpha(), autoClear: renderer.autoClear, shadows: renderer.shadowMap.autoUpdate });
    renderer.getClearColor(previous.colour);
    renderer.autoClear = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.setClearColor(0x000000, 0);
  };
  const leave = () => {
    renderer.setRenderTarget(previous.target);
    renderer.setClearColor(previous.colour, previous.alpha);
    renderer.autoClear = previous.autoClear;
    renderer.shadowMap.autoUpdate = previous.shadows;
  };
  enter();
  let since = performance.now();
  renderer.setRenderTarget(atlas);
  renderer.clear();
  for (const texture of atlas.textures) texture.generateMipmaps = false;
  for (const [n, v] of list.entries()) {
    mesh.geometry = v.geometries[0];
    const [half, centre, size] = frame[v.index].toArray();
    camera.left = camera.bottom = -half;
    camera.right = camera.top = half;
    camera.near = .1;
    camera.far = half * 8;
    camera.updateProjectionMatrix();
    for (let row = 0; row < 3; row++) for (let turn = 0; turn < 8; turn++) {
      const a = turn / 8 * Math.PI * 2, e = ELEVATIONS[row], far = half * 4;
      camera.position.set(Math.sin(a) * Math.cos(e) * far, centre + Math.sin(e) * far, Math.cos(a) * Math.cos(e) * far);
      camera.lookAt(0, centre, 0);
      camera.updateMatrixWorld();
      scratch.viewport.set(0, 0, size, size);
      scratch.scissor.set(0, 0, size, size);
      scratch.scissorTest = true;
      renderer.setRenderTarget(scratch);
      renderer.clear();
      renderer.render(mesh, camera);
      const i = row * 8 + turn;
      atlas.viewport.set(slot[v.index].x + (i % 8) * size, slot[v.index].y + Math.floor(i / 8) * size, size, size);
      copy.uniforms.used.value = size / treeSize;
      if (n === list.length - 1 && i === 23) for (const texture of atlas.textures) texture.generateMipmaps = true;
      renderer.setRenderTarget(atlas);
      renderer.render(quad, flat);
      if (performance.now() - since < SLICE) continue;
      leave();
      await new Promise(resolve => setTimeout(resolve, 0));
      if (!alive()) break;
      enter();
      since = performance.now();
    }
    if (!alive()) break;
  }
  atlas.viewport.set(0, 0, width, height);
  if (alive()) leave();
  material.dispose();
  scratch.dispose();
  copy.dispose();
  quad.geometry.dispose();
  return {
    uniforms: {
      uImpostor: { value: atlas.textures[0] }, uImpostorData: { value: atlas.textures[1] }, uFrame: { value: frame }, uSlot: { value: slot },
    },
    frame, width, height, bytes: Math.round(width * height * 4 * 2 * 4 / 3),
    dispose() { atlas.dispose(); },
  };
}
