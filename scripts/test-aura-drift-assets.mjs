// Verifies the Aura Drift Blender model pack shipped in ui/3d/aura-drift/v1 (contract: plan section 3) and the
// Tripo car pack ui/3d/aura-drift/cars-v2 (contract: ui/3d/aura-drift/cars-v2/AGENTS.md).
// No dependencies: parses the GLB containers directly. Adapted from test-desktop-theme-orbit-assets.mjs.
//
// AURAGO_AURA_DRIFT_ASSETS_PARTIAL=1  skips the exact-file-set check (parallel authors, partial packs).
// AURAGO_AURA_DRIFT_PACK_DIR=<abs>    checks another folder (scratch builds) instead of the shipped pack.
// AURAGO_AURA_DRIFT_CARS_DIR=<abs>    the same for the car pack.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const packDir = process.env.AURAGO_AURA_DRIFT_PACK_DIR || path.join(root, 'ui', '3d', 'aura-drift', 'v1');
const PARTIAL = process.env.AURAGO_AURA_DRIFT_ASSETS_PARTIAL === '1';
const KB = 1024;
const MIB = 1048576;
const PACK_BUDGET_BYTES = 18 * MIB;
const carsDir = process.env.AURAGO_AURA_DRIFT_CARS_DIR || path.join(root, 'ui', '3d', 'aura-drift', 'cars-v2');
const CAR_PACK_BUDGET_BYTES = 14 * MIB;
const CAR_MAX_BYTES = 1.75 * MIB;
const CAR_MAX_TRIANGLES = 36000;

const CAR_IDS = ['vektor', 'kobalt', 'lumen', 'tundra', 'softeis', 'maehkoenig', 'couch', 'bertha'];
const CAR_NODES = ['body', 'wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'];
const CAR_ANCHORS = [
  'anchor_exhaust_l', 'anchor_exhaust_r', 'anchor_head_l', 'anchor_head_r', 'anchor_tail_l', 'anchor_tail_r', 'anchor_weapon',
];
const CAR_MATERIALS = ['paint', 'tyre', 'trim', 'head_light', 'brake_light', 'well'];
const CAR_BODY_MATERIALS = ['paint', 'head_light', 'brake_light', 'well'];
const CAR_PARTS = { softeis: ['cone'], maehkoenig: ['gnome'], couch: ['lamp'] };
const CAR_IMAGE_SIZES = [2048, 1024, 512];
const LEGS = ['leg_fl', 'leg_fr', 'leg_rl', 'leg_rr'];

// name -> {kind, nodes: required top-level nodes, children: {node: [children]}, maxTriangles, maxBytes}
const FILES = {};
FILES['items.glb'] = {
  kind: 'items',
  nodes: ['crate', 'gnome_mine', 'rubber_duck', 'rocket', 'bratwurst', 'boxing_glove', 'disco_ball', 'harpoon', 'air_horn', 'frost_grenade'].map(n => `item-${n}`),
  maxTriangles: 12000,
  maxBytes: 450 * KB,
};
FILES['track.glb'] = {
  kind: 'track',
  nodes: ['ramp', 'boost_pad', 'cone', 'hay_bale', 'barrel', 'tyre_stack', 'barrier_segment', 'gantry', 'rumble_bars'].map(n => `track-${n}`),
  children: { 'track-gantry': ['light_1', 'light_2', 'light_3', 'light_4', 'light_5'] },
  maxTriangles: 12000,
  maxBytes: 450 * KB,
};
FILES['animals.glb'] = {
  kind: 'animals',
  nodes: ['cow', 'sheep', 'penguin', 'crab', 'llama'].map(n => `animal-${n}`),
  maxNodeTriangles: 1800,
  maxTriangles: Infinity,
  maxBytes: 320 * KB,
};
FILES['shared.glb'] = {
  kind: 'shared',
  nodes: ['grandstand', 'fan_camp', 'hoarding', 'marshal_post', 'gnome_statue', 'hotdog_stand', 'camper_van', 'inflatable_arch', 'road_sign', 'balloon_bunch', 'photo_tower', 'windsock', 'rain_shelter'].map(n => `prop-${n}`),
  children: {
    'prop-hoarding': ['face'],
    'prop-road_sign': ['face'],
    'prop-grandstand': ['frame', 'crowd', 'crowd_arms'],
    'prop-fan_camp': ['frame', 'crowd', 'crowd_arms'],
    'prop-marshal_post': ['frame', 'crowd', 'crowd_arms'],
    'prop-hotdog_stand': ['frame', 'crowd', 'crowd_arms'],
    'prop-camper_van': ['frame', 'crowd', 'crowd_arms'],
  },
  maxTriangles: 36000,
  maxBytes: Math.floor(1.75 * MIB),
};
const SCENERY = {
  alpine: ['pine_a', 'pine_b', 'rock_a', 'rock_b', 'chalet', 'cablecar_pylon', 'flower_meadow', 'hay_barn', 'trail_marker', 'snow_gauge', 'alpine_bridge', 'summit_cross', 'alpine_campfire', 'alpine_signpost', 'alpine_meadow_clump', 'alpine_dwarf_pine'],
  desert: ['cactus_a', 'cactus_b', 'boulder', 'mesa_rock', 'water_tower', 'windmill_pump', 'rock_arch', 'palm_oasis', 'sunshade', 'anemometer', 'aqueduct', 'adobe_house', 'desert_noria', 'desert_market_stall', 'desert_grass_tussock', 'desert_sagebrush'],
  harbour: ['container_stack', 'crane', 'lighthouse', 'fishing_boat', 'neon_sign', 'tugboat', 'buoy_cluster', 'signal_mast', 'storm_lantern', 'harbour_bridge', 'harbour_tower', 'harbour_cargo_ship', 'harbour_crate_pile', 'harbour_reed_clump', 'harbour_planter_palm'],
  salt: ['salt_crystal', 'ufo', 'rover', 'flag', 'radar_dome', 'geyser_pool', 'salt_conveyor', 'wind_turbine', 'salt_windpump', 'salt_bag_stack', 'salt_dry_tuft', 'salt_samphire'],
  forest: ['oak', 'birch', 'mushroom_cluster', 'log_pile', 'hunting_hide', 'fern_glade', 'watermill', 'forest_bridge', 'lookout_tower', 'forest_sawmill', 'forest_woodcart', 'forest_berry_bush', 'forest_sapling'],
  industry: ['silo', 'smokestack', 'pipes', 'forklift', 'pylon', 'cooling_tower', 'chem_tank', 'pipe_bridge', 'gasometer', 'industry_mixer', 'industry_barrel_stack', 'industry_weed_patch', 'industry_shrub'],
  glacier: ['ice_block', 'ice_arch', 'snow_pine', 'igloo', 'research_station', 'ice_spire', 'snow_cat', 'snow_fence', 'glacier_bridge', 'radio_mast', 'glacier_hot_spring', 'flag_markers', 'glacier_snow_grass', 'glacier_arctic_willow'],
  metro: ['skyscraper_a', 'skyscraper_b', 'skyscraper_c', 'billboard', 'street_lamp', 'food_truck', 'taxi', 'metro_entrance', 'arcade_kiosk', 'holo_arrow', 'metro_viaduct', 'ferris_wheel', 'metro_steam_vent', 'metro_bus_stop', 'metro_planter_grass', 'metro_hedge'],
};
const SCENERY_CHILDREN = {
  desert: { 'prop-windmill_pump': ['rotor'], 'prop-desert_noria': ['rotor'] },
  salt: { 'prop-wind_turbine': ['rotor'], 'prop-salt_windpump': ['rotor'] },
  forest: { 'prop-forest_sawmill': ['rotor'] },
  industry: { 'prop-industry_mixer': ['rotor'] },
  metro: { 'prop-billboard': ['face'] },
};
for (const [biome, props] of Object.entries(SCENERY)) {
  FILES[`scenery-${biome}.glb`] = {
    kind: 'scenery',
    biome,
    nodes: props.map(n => `prop-${n}`),
    children: SCENERY_CHILDREN[biome] || {},
    maxTriangles: 30000,
    maxBytes: Math.floor(1.1 * MIB),
  };
}
const PROP_BUDGET = { scatter: 450, default: 1200, hero: 4500, crowd: 14000 };

const failures = [];
function fail(message) {
  failures.push(message);
}

function readFile(name, dir = packDir) {
  try {
    return readFileSync(path.join(dir, name));
  } catch (error) {
    fail(`${name}: cannot read (${error.code || error.message}); run the Blender generator`);
    return null;
  }
}

function parseGLB(name, bytes) {
  if (bytes.length < 20) return fail(`${name}: file is too short to be a GLB`), null;
  if (bytes.toString('ascii', 0, 4) !== 'glTF') return fail(`${name}: missing glTF magic`), null;
  if (bytes.readUInt32LE(4) !== 2) return fail(`${name}: GLB version ${bytes.readUInt32LE(4)} is not 2`), null;
  if (bytes.readUInt32LE(8) !== bytes.length) {
    return fail(`${name}: GLB header length ${bytes.readUInt32LE(8)} != file size ${bytes.length}`), null;
  }
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const length = bytes.readUInt32LE(offset);
    const type = bytes.readUInt32LE(offset + 4);
    offset += 8;
    if (type === 0x4e4f534a) {
      try {
        return JSON.parse(bytes.toString('utf8', offset, offset + length).replace(/[\u0000 ]+$/, ''));
      } catch (error) {
        return fail(`${name}: JSON chunk does not parse (${error.message})`), null;
      }
    }
    offset += length;
  }
  return fail(`${name}: no JSON chunk`), null;
}

function primitiveTriangles(json, primitive) {
  if (primitive.mode !== undefined && primitive.mode !== 4) return 0;
  if (primitive.indices !== undefined) return json.accessors[primitive.indices].count / 3;
  return json.accessors[primitive.attributes.POSITION].count / 3;
}
const meshTriangles = (json, mesh) => (mesh.primitives || []).reduce((sum, p) => sum + primitiveTriangles(json, p), 0);

// Triangles of a node and all its descendants (a shared mesh counts per placement).
function nodeTriangles(json, index) {
  const node = json.nodes[index];
  let total = node.mesh !== undefined ? meshTriangles(json, json.meshes[node.mesh]) : 0;
  for (const child of node.children || []) total += nodeTriangles(json, child);
  return total;
}

function topLevel(json) {
  const scene = (json.scenes || [])[json.scene || 0] || { nodes: [] };
  const map = new Map();
  for (const index of scene.nodes || []) map.set(json.nodes[index].name, index);
  return map;
}

function childNames(json, index) {
  return new Set((json.nodes[index].children || []).map(child => json.nodes[child].name));
}

function materialNames(json, index) {
  const node = json.nodes[index];
  const names = new Set();
  if (node.mesh === undefined) return names;
  for (const primitive of json.meshes[node.mesh].primitives || []) {
    const material = (json.materials || [])[primitive.material];
    names.add(material ? material.name : '(none)');
  }
  return names;
}

function checkPieces(name, rule, json, top) {
  for (const required of rule.nodes || []) {
    if (!top.has(required)) {
      fail(`${name}: required node "${required}" is missing`);
      continue;
    }
    const index = top.get(required);
    const wanted = (rule.children || {})[required] || [];
    const have = childNames(json, index);
    for (const child of wanted) if (!have.has(child)) fail(`${name}: "${required}" lacks the child "${child}"`);
    if (required === 'track-gantry') {
      let prev = -Infinity;
      for (const id of wanted) {
        const lens = json.nodes[index].children?.find(i => json.nodes[i].name === id);
        if (lens === undefined) continue;
        const [, y, z] = json.nodes[lens].translation || [];
        if (!(y > 5 && z > prev && materialNames(json, lens).has('light'))) {
          fail(`${name}: ${id} must be a separate overhead light, ordered along +Z`);
        }
        prev = z;
      }
    }
    if (rule.kind === 'animals') {
      for (const part of ['body', 'head', 'tail', ...LEGS]) {
        if (!have.has(part)) fail(`${name}: "${required}" lacks the child "${part}"`);
      }
    }
    const count = nodeTriangles(json, index);
    if (rule.maxNodeTriangles && count > rule.maxNodeTriangles) fail(`${name}: "${required}" has ${count} triangles, over ${rule.maxNodeTriangles}`);
  }
}

function checkUVs(name, json) {
  const faceMeshes = new Set();
  for (const node of json.nodes || []) if (node.name === 'face' && node.mesh !== undefined) faceMeshes.add(node.mesh);
  (json.meshes || []).forEach((mesh, index) => {
    for (const primitive of mesh.primitives || []) {
      const has = primitive.attributes.TEXCOORD_0 !== undefined;
      const textured = json.materials?.[primitive.material]?.pbrMetallicRoughness?.baseColorTexture !== undefined;
      if (has && !faceMeshes.has(index) && !json.images?.length) fail(`${name}: mesh "${mesh.name}" has UVs without retained artwork`);
      if (textured && !has) fail(`${name}: textured mesh "${mesh.name}" lacks UVs`);
    }
  });
  for (const node of json.nodes || []) {
    if (node.name === 'face' && node.mesh !== undefined) {
      const ok = (json.meshes[node.mesh].primitives || []).every(p => p.attributes.TEXCOORD_0 !== undefined);
      if (!ok) fail(`${name}: "face" mesh needs UVs (0 to 1)`);
    }
  }
}

let manifest = null;
const manifestBytes = readFile('manifest.json');
if (manifestBytes) {
  try {
    manifest = JSON.parse(manifestBytes.toString('utf8'));
  } catch (error) {
    fail(`manifest.json: does not parse (${error.message})`);
  }
}
readFile('LICENSE.txt');

const present = readdirSync(packDir).filter(name => name.endsWith('.glb')).sort();
for (const name of present) if (!FILES[name]) fail(`${name}: not part of the pack contract`);
if (!PARTIAL) {
  for (const name of Object.keys(FILES)) if (!present.includes(name)) fail(`${name}: missing (set AURAGO_AURA_DRIFT_ASSETS_PARTIAL=1 for partial packs)`);
}
if (manifest) {
  if (manifest.version !== 1) fail(`manifest.json: version ${manifest.version} is not 1`);
  if (manifest.cars) fail('manifest.json: the cars live in cars-v2 and must not be listed here');
  const listed = (manifest.files || []).map(entry => entry.name).sort();
  if (JSON.stringify(listed) !== JSON.stringify(present)) {
    fail(`manifest.json: lists [${listed.join(', ')}] but the folder holds [${present.join(', ')}]; run generate.py --only manifest`);
  }
}

let total = 0;
for (const name of present) {
  const rule = FILES[name];
  if (!rule) continue;
  const bytes = readFile(name);
  if (!bytes) continue;
  total += bytes.length;
  if (bytes.length > rule.maxBytes) fail(`${name}: ${bytes.length} bytes exceed the ${rule.maxBytes} byte budget`);

  const json = parseGLB(name, bytes);
  if (!json) continue;
  for (const key of ['animations', 'skins', 'images', 'textures', 'samplers']) {
    if (json[key] && json[key].length) fail(`${name}: must not contain ${key}`);
  }

  const nodes = json.nodes || [];
  const meshes = json.meshes || [];
  const unique = meshes.reduce((sum, mesh) => sum + meshTriangles(json, mesh), 0);
  let placed = 0;
  for (const node of nodes) if (node.mesh !== undefined) placed += meshTriangles(json, meshes[node.mesh]);
  const counted = Math.max(unique, placed);
  if (counted > rule.maxTriangles) fail(`${name}: ${counted} triangles exceed the ${rule.maxTriangles} budget`);

  const entry = manifest && (manifest.files || []).find(file => file.name === name);
  if (manifest && !entry) {
    fail(`${name}: not listed in manifest.json`);
  } else if (entry) {
    if (entry.bytes !== bytes.length) fail(`${name}: manifest bytes ${entry.bytes} != actual ${bytes.length}`);
    if (entry.sha256 !== createHash('sha256').update(bytes).digest('hex')) fail(`${name}: manifest sha256 does not match the file`);
    if (entry.triangles !== counted) fail(`${name}: manifest triangles ${entry.triangles} != counted ${counted}`);
    if (entry.kind !== rule.kind) fail(`${name}: manifest kind "${entry.kind}" != "${rule.kind}"`);
  }

  const top = topLevel(json);
  checkPieces(name, rule, json, top);
  checkUVs(name, json);

  if (rule.kind === 'scenery' || rule.kind === 'shared') {
    const group = rule.kind === 'shared' ? 'shared' : rule.biome;
    const props = (manifest && manifest.props && manifest.props[group]) || {};
    for (const required of rule.nodes) {
      const key = required.slice('prop-'.length);
      const prop = props[key];
      if (manifest && !prop) {
        fail(`${name}: manifest.props.${group}.${key} is missing`);
        continue;
      }
      if (!top.has(required) || !prop) continue;
      const tags = prop.tags || [];
      const budget = tags.includes('crowd') ? PROP_BUDGET.crowd : tags.includes('hero') ? PROP_BUDGET.hero : tags.includes('scatter') ? PROP_BUDGET.scatter : PROP_BUDGET.default;
      const count = nodeTriangles(json, top.get(required));
      if (count > budget) fail(`${name}: "${required}" has ${count} triangles, over the ${budget} budget for tags [${tags.join(', ')}]`);
      if (prop.triangles !== count) fail(`${name}: manifest triangles for ${required} (${prop.triangles}) != counted ${count}`);
    }
  }
}

if (total > PACK_BUDGET_BYTES) fail(`pack is ${total} bytes, over the ${PACK_BUDGET_BYTES} byte budget`);
if (manifest && manifest.totalBytes !== total) fail(`manifest.json: totalBytes ${manifest.totalBytes} != ${total}`);

// ---- the Tripo car pack (cars-v2) ----------------------------------------------------------------------------------------------

// Size of a WebP image and whether it carries an alpha channel, read from the RIFF header.
function webpInfo(bytes) {
  if (bytes.length < 30 || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WEBP') return null;
  const kind = bytes.toString('ascii', 12, 16);
  if (kind === 'VP8X') {
    return { width: 1 + bytes.readUIntLE(24, 3), height: 1 + bytes.readUIntLE(27, 3), alpha: (bytes[20] & 0x10) !== 0 };
  }
  if (kind === 'VP8L') {
    const bits = bytes.readUInt32LE(21);
    return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >> 14) & 0x3fff), alpha: ((bits >> 28) & 1) === 1 };
  }
  if (kind === 'VP8 ') return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff, alpha: false };
  return null;
}

function glbChunks(bytes) {
  let offset = 12, json = null, bin = null;
  while (offset + 8 <= bytes.length) {
    const length = bytes.readUInt32LE(offset), type = bytes.readUInt32LE(offset + 4);
    offset += 8;
    if (type === 0x4e4f534a) json = bytes.subarray(offset, offset + length);
    if (type === 0x004e4942) bin = bytes.subarray(offset, offset + length);
    offset += length;
  }
  return { bin };
}

function checkCarPack() {
  const manifestBytes = readFile('manifest.json', carsDir);
  let man = null;
  if (manifestBytes) {
    try {
      man = JSON.parse(manifestBytes.toString('utf8'));
    } catch (error) {
      fail(`cars-v2/manifest.json: does not parse (${error.message})`);
    }
  }
  readFile('NOTICE.txt', carsDir);
  const wanted = CAR_IDS.map(id => `car-${id}.glb`);
  const present = readdirSync(carsDir).filter(name => name.endsWith('.glb')).sort();
  for (const name of present) if (!wanted.includes(name)) fail(`cars-v2/${name}: not part of the car pack`);
  if (!PARTIAL) for (const name of wanted) if (!present.includes(name)) fail(`cars-v2/${name}: missing`);
  if (man) {
    if (man.version !== 1) fail(`cars-v2/manifest.json: version ${man.version} is not 1`);
    const listed = Object.values(man.cars || {}).map(entry => entry.file).sort();
    if (JSON.stringify(listed) !== JSON.stringify(present)) fail(`cars-v2/manifest.json: lists [${listed.join(', ')}] but the folder holds [${present.join(', ')}]`);
  }
  let sum = 0;
  for (const id of CAR_IDS) {
    const name = `car-${id}.glb`;
    if (!present.includes(name)) continue;
    const label = `cars-v2/${name}`;
    const bytes = readFile(name, carsDir);
    if (!bytes) continue;
    sum += bytes.length;
    if (bytes.length > CAR_MAX_BYTES) fail(`${label}: ${bytes.length} bytes exceed the ${CAR_MAX_BYTES} byte budget`);
    const json = parseGLB(label, bytes);
    if (!json) continue;
    const bin = glbChunks(bytes).bin;
    for (const key of ['animations', 'skins']) if (json[key] && json[key].length) fail(`${label}: must not contain ${key}`);
    // every mesh once: the four wheels share one mesh
    const triangles = (json.meshes || []).reduce((n, mesh) => n + meshTriangles(json, mesh), 0);
    if (triangles > CAR_MAX_TRIANGLES) fail(`${label}: ${triangles} triangles exceed the ${CAR_MAX_TRIANGLES} budget`);
    // textures: EXT_texture_webp, three embedded images, the base colour carries the livery mask in its alpha
    if (!(json.extensionsUsed || []).includes('EXT_texture_webp')) fail(`${label}: EXT_texture_webp is not declared`);
    if (json.images?.length !== 3 || json.textures?.length !== 3) fail(`${label}: expected three images and three textures`);
    (json.images || []).forEach((image, index) => {
      const view = json.bufferViews?.[image.bufferView];
      if (image.uri || image.mimeType !== 'image/webp' || !view) return fail(`${label}: image ${index} must be an embedded WebP`);
      const info = webpInfo(bin.subarray(view.byteOffset || 0, (view.byteOffset || 0) + view.byteLength));
      if (!info) return fail(`${label}: image ${index} is not a WebP`);
      if (info.width !== CAR_IMAGE_SIZES[index] || info.height !== CAR_IMAGE_SIZES[index]) fail(`${label}: image ${index} is ${info.width}x${info.height}, expected ${CAR_IMAGE_SIZES[index]}`);
      if (index === 0 && !info.alpha) fail(`${label}: the base colour image has no alpha channel (livery mask)`);
    });
    // materials
    const names = new Set((json.materials || []).map(m => m.name));
    for (const material of ['paint', 'tyre', 'head_light', 'brake_light']) if (!names.has(material)) fail(`${label}: material "${material}" is missing`);
    for (const material of names) if (!CAR_MATERIALS.includes(material)) fail(`${label}: unexpected material "${material}"`);
    for (const material of json.materials || []) {
      if (material.alphaMode && material.alphaMode !== 'OPAQUE') fail(`${label}: material "${material.name}" must be opaque (the alpha is a livery mask)`);
      const pbr = material.pbrMetallicRoughness || {};
      if (['paint', 'tyre', 'trim'].includes(material.name)) {
        if (!pbr.baseColorTexture || !pbr.metallicRoughnessTexture || !material.normalTexture) fail(`${label}: "${material.name}" needs base colour, normal and metallic-roughness textures`);
      }
      if (['head_light', 'brake_light'].includes(material.name)) {
        // the couch tail lights are plain red discs: a colour factor instead of a map
        if (material.name === 'head_light' && (!pbr.baseColorTexture || !material.emissiveTexture)) fail(`${label}: "head_light" needs a map and an emissive map`);
        if (material.name === 'brake_light' && id !== 'couch' && (!pbr.baseColorTexture || !material.emissiveTexture)) fail(`${label}: "brake_light" needs a map and an emissive map`);
        if (!(material.emissiveFactor || [0, 0, 0]).some(value => value > 0)) fail(`${label}: "${material.name}" needs a non-zero emissiveFactor`);
      }
      if (material.name === 'well' && (pbr.baseColorTexture || material.normalTexture)) fail(`${label}: "well" must be plain black matte`);
    }
    // nodes
    const top = topLevel(json);
    for (const required of [...CAR_NODES, ...CAR_ANCHORS, ...(CAR_PARTS[id] || [])]) {
      if (!top.has(required)) fail(`${label}: required top-level node "${required}" is missing`);
    }
    for (const gone of ['blade', 'cushion', 'paint_accent']) if (top.has(gone)) fail(`${label}: "${gone}" is not part of the new car contract`);
    for (const anchor of CAR_ANCHORS) if (top.has(anchor) && json.nodes[top.get(anchor)].mesh !== undefined) fail(`${label}: "${anchor}" must be an empty`);
    if (top.has('body')) {
      const used = materialNames(json, top.get('body'));
      for (const material of ['paint', 'head_light', 'brake_light']) if (!used.has(material)) fail(`${label}: body mesh lacks material "${material}"`);
      for (const material of used) if (!CAR_BODY_MATERIALS.includes(material)) fail(`${label}: body mesh has unexpected material "${material}"`);
    }
    const wheelMeshes = new Set();
    for (const wheel of CAR_NODES.slice(1)) {
      if (!top.has(wheel)) continue;
      const node = json.nodes[top.get(wheel)];
      if (node.mesh === undefined) { fail(`${label}: "${wheel}" carries no mesh`); continue; }
      wheelMeshes.add(node.mesh);
      const used = [...materialNames(json, top.get(wheel))];
      if (used.length !== 1 || used[0] !== 'tyre') fail(`${label}: "${wheel}" must use exactly the material "tyre" (has ${used.join(', ')})`);
      const [x, y, z] = node.translation || [0, 0, 0];
      const scale = node.scale || [1, 1, 1];
      if (!(y > 0.2 && y < 1.5)) fail(`${label}: "${wheel}" centre height ${y} looks wrong (wheels rest on y=0)`);
      if (!(scale.every(value => value > 0))) fail(`${label}: "${wheel}" must be scaled, not mirrored`);
      if (!(Math.abs(scale[0] - y) < 0.01)) fail(`${label}: "${wheel}" scale ${scale[0]} is not its rolling radius ${y}`);
      if (wheel.endsWith('l') ? !(z < 0) : !(z > 0)) fail(`${label}: "${wheel}" is on the wrong side (right is +Z)`);
      if (node.rotation && node.rotation.some((value, i) => Math.abs(value - [0, 0, 0, 1][i]) > 1e-6)) fail(`${label}: "${wheel}" must not be rotated`);
    }
    if (wheelMeshes.size > 1) fail(`${label}: the four wheels must share one mesh`);
    // nose on +X: the head anchors must be ahead of the tail anchors, the right ones on +Z
    if (top.has('anchor_head_r') && top.has('anchor_tail_r')) {
      const head = json.nodes[top.get('anchor_head_r')].translation || [0, 0, 0];
      const tail = json.nodes[top.get('anchor_tail_r')].translation || [0, 0, 0];
      if (!(head[0] > tail[0])) fail(`${label}: head anchor is not ahead of the tail anchor (nose must point to +X)`);
      if (!(head[2] > 0)) fail(`${label}: anchor_head_r must sit on the right side (+Z)`);
    }
    // manifest
    const entry = man && man.cars && man.cars[id];
    if (man && !entry) fail(`cars-v2/manifest.json: cars.${id} is missing`);
    else if (entry) {
      if (entry.file !== name) fail(`cars-v2/manifest.json: cars.${id}.file is "${entry.file}"`);
      if (entry.bytes !== bytes.length) fail(`${label}: manifest bytes ${entry.bytes} != actual ${bytes.length}`);
      if (entry.sha256 !== createHash('sha256').update(bytes).digest('hex')) fail(`${label}: manifest sha256 does not match the file`);
      if (entry.triangles !== triangles) fail(`${label}: manifest triangles ${entry.triangles} != counted ${triangles}`);
      for (const key of ['length', 'width', 'height', 'wheelRadius', 'wheelbase']) {
        if (typeof entry[key] !== 'number' || !(entry[key] > 0)) fail(`${label}: manifest cars.${id}.${key} must be a positive number`);
      }
    }
  }
  if (sum > CAR_PACK_BUDGET_BYTES) fail(`cars-v2: pack is ${sum} bytes, over the ${CAR_PACK_BUDGET_BYTES} byte budget`);
  if (man && !PARTIAL && man.totalBytes !== sum) fail(`cars-v2/manifest.json: totalBytes ${man.totalBytes} != ${sum}`);
  return { count: present.length, sum };
}

const carPack = checkCarPack();

if (failures.length) {
  console.error('Aura Drift model pack check failed:');
  for (const message of failures) console.error(`  - ${message}`);
  process.exit(1);
}
console.log(`Verified Aura Drift model pack: ${present.length} GLB files, ${total} bytes; car pack: ${carPack.count} GLB files, ${carPack.sum} bytes${PARTIAL ? ' (partial mode)' : ''}`);
