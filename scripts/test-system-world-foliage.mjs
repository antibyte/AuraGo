// Runtime foliage: the generated crowns stay inside the kit's envelope and triangle budget, keep a
// sun-above gradient, give the trunk bark, roots and limbs, grow the bed's grass and stems, rebuild
// the blossoms as cups and leave the metalwork alone. The plants of kit v2 (the garden conifers and
// the glass garden's big-leaved plants) are rebuilt from the pieces of the kit's own leaf mesh.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { canopyGeometry, createFoliage, DESIGNS, PLANTS, isFoliage, isPlant, plantLayout, treeScale, foliageTint } from '../ui/js/desktop/apps/sysworld-foliage.js';

// The generator is pure: the same design and level of detail always grow the same tree.
const box = new THREE.Box3(new THREE.Vector3(0, 8021, 0), new THREE.Vector3(12822, 16383, 13074));
const a = canopyGeometry('tree-round', 0, box), b = canopyGeometry('tree-round', 0, box);
assert.deepEqual(Array.from(a.getAttribute('position').array), Array.from(b.getAttribute('position').array), 'the canopy is not deterministic');
assert.deepEqual(Array.from(a.getAttribute('color').array), Array.from(b.getAttribute('color').array), 'the canopy colours are not deterministic');
assert.deepEqual(Array.from(a.getAttribute('uv').array), Array.from(b.getAttribute('uv').array), 'the canopy uv is not deterministic');
assert.notDeepEqual(Array.from(a.getAttribute('position').array), Array.from(canopyGeometry('tree-column', 0, box).getAttribute('position').array), 'two designs grow the same tree');

// Every design grows a crown inside the envelope it was given, at every level of detail.
const extent = geometry => { geometry.computeBoundingBox(); return geometry.boundingBox; };
for (const [id, spec] of Object.entries(DESIGNS)) {
  assert.ok(isFoliage(id), id + ' is not a foliage design');
  assert.ok(spec.part, id + ' has no soft part');
  assert.equal(spec.tris.length, 3, id + ' has no triangle budget per level of detail');
  for (const lod of [0, 1, 2]) {
    const geometry = canopyGeometry(id, lod, box), count = geometry.getAttribute('position').count;
    assert.ok(geometry.index.count / 3 > 0, id + ' has no triangles at LOD ' + lod);
    for (const name of ['position', 'normal', 'color', 'uv']) assert.equal(geometry.getAttribute(name).count, count, id + ' misses ' + name + ' at LOD ' + lod);
    assert.ok(box.clone().expandByScalar(1).containsBox(extent(geometry)), id + ' leaves the envelope at LOD ' + lod);
  }
}
assert.ok(extent(a).getSize(new THREE.Vector3()).x > (box.max.x - box.min.x) * .5, 'the crown collapsed to nothing');

// The gradient: the lit top is brighter than the shaded underside, and no vertex is black.
const crown = a.getAttribute('position'), colour = a.getAttribute('color');
let lowest = Infinity, highest = -Infinity, top = 0, topCount = 0, bottom = 0, bottomCount = 0;
for (let i = 0; i < colour.count; i++) {
  const value = colour.getX(i), h = (crown.getY(i) - box.min.y) / (box.max.y - box.min.y);
  lowest = Math.min(lowest, value); highest = Math.max(highest, value);
  if (h > .8) { top += value; topCount++; } else if (h < .2) { bottom += value; bottomCount++; }
}
// The colours multiply the leaf's own albedo: they stay inside a sane range around one.
assert.ok(lowest > .2 && highest <= 1.35, 'the canopy colours leave their range: ' + lowest + '..' + highest);
assert.ok(topCount && bottomCount && top / topCount > bottom / bottomCount, 'the canopy is darker on top than below');

// The top of a crown is not a lid: cards that all lie flat on top of a tree or a shrub read as a
// sheet of streaks when the crown is seen from below, so the cards up there tip outwards.
for (const id of Object.keys(DESIGNS)) {
  const cards = [];
  canopyGeometry(id, 0, box, { cards });
  const high = cards.filter(c => (c.c.y - box.min.y) / (box.max.y - box.min.y) > .8);
  const flat = high.filter(c => Math.abs(c.n.y) > .9).length;
  assert.ok(high.length > 10 && flat <= high.length * .1, id + ' has ' + flat + ' of ' + high.length + ' cards lying flat on top of its crown');
}

// The bed grows its ornamental grass: cards that reach into the grass tiles of the atlas (the middle
// row, right of the last leaf cluster). No other design has them, and the far bed is solid:
// the far lobes map the far tile, whose uv starts at u = 1.
const grassCards = geometry => {
  const uv = geometry.getAttribute('uv');
  let count = 0;
  for (let i = 0; i < uv.count; i++) if (uv.getY(i) > 1 / 3 && uv.getY(i) < 2 / 3 && uv.getX(i) > 1 / 3) count++;
  return count;
};
assert.ok(grassCards(canopyGeometry('flower-bed', 0, box)) > 0 && grassCards(canopyGeometry('flower-bed', 1, box)) > 0, 'the bed lost its grass');
for (const [id, lod] of [['flower-bed', 2], ['planter', 0], ['planter', 2], ['tree-round', 0], ['tree-column', 0]]) {
  assert.equal(grassCards(canopyGeometry(id, lod, box)), 0, id + ' has grass cards at LOD ' + lod);
}

// A blossom that stands clear of the foliage gets a stem: feet on the soil for every one of them.
// The planter is the bare design here; a bed's grass tufts stand on the soil as well. A stem maps
// an opaque texel, so its feet are told apart from the tufts by their uv.
const ground = box.min.y + (box.max.y - box.min.y) * DESIGNS.planter.floorAt;
const stems = [0.2, 0.5, 0.8].map(t => new THREE.Vector3(box.min.x + (box.max.x - box.min.x) * t, ground + 1500, box.min.z + (box.max.z - box.min.z) * .5));
const feet = (geometry, level = ground) => {
  const position = geometry.getAttribute('position'), uv = geometry.getAttribute('uv');
  let count = 0;
  for (let i = 0; i < position.count; i++) if (Math.abs(position.getY(i) - level) < 1e-3 && uv.getX(i) < .17 && uv.getY(i) < .26) count++;
  return count;
};
assert.equal(feet(canopyGeometry('planter', 0, box)), 0, 'the bare planter has stems');
assert.equal(feet(canopyGeometry('planter', 0, box, { stems })), stems.length * 3, 'the planter grew no stems near the eye');
assert.equal(feet(canopyGeometry('planter', 1, box, { stems })), stems.length * 2, 'the planter grew no stems further away');
assert.equal(feet(canopyGeometry('planter', 0, box, { stems: [new THREE.Vector3(stems[0].x, ground + 20, stems[0].z)] })), 0, 'a blossom in the leaves got a stem');

// The real kit: every crown stays inside the envelope and the triangle budget the kit spent on it.
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const foliage = createFoliage();
const names = n => (Array.isArray(n.material) ? n.material : [n.material]).map(m => m.name);
const BLOSSOM = new Set(['city.warm', 'city.cyan', 'city.jade', 'city.ivory']);
assert.ok(foliage.leaf.alphaToCoverage && foliage.leaf.alphaTest === .5 && foliage.leaf.side === THREE.DoubleSide, 'the leaf material does not cut its cards by coverage');
assert.equal(foliage.leaf.map.image.width, 768, 'the leaf atlas has an unexpected width');
// The far leaf carries no cut-out: an opaque patch of leaves, so nothing shimmers at a distance.
assert.equal(foliage.leafFar.map.image.width, 256, 'the far leaf tile has an unexpected size');
assert.ok(foliage.leafFar.map.image.data.every((v, i) => i % 4 !== 3 || v === 255), 'the far leaf tile is not opaque');
assert.ok(!foliage.leafFar.alphaTest && foliage.leafFar.side !== THREE.DoubleSide, 'the far leaf material cuts or doubles faces it does not have');
{
  const data = foliage.leaf.map.image.data;
  let clear = 0, solid = 0;
  for (let i = 3; i < data.length; i += 4) { if (data[i] === 0) clear++; else if (data[i] === 255) solid++; }
  assert.ok(clear > 10000 && solid > 10000, 'the leaf atlas is not cut out: ' + clear + ' clear, ' + solid + ' solid texels');
}
for (const id of Object.keys(DESIGNS)) {
  const spec = DESIGNS[id];
  for (const lod of [0, 1, 2]) {
    const bytes = await fs.readFile(`ui/3d/system-world/v3/${id}.lod${lod}.glb`);
    const gltf = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
    gltf.scene.updateMatrixWorld(true);
    const meshes = [];
    gltf.scene.traverse(n => { if (n.isMesh) meshes.push(n); });
    const leafMesh = meshes.find(n => names(n).length === 1 && names(n)[0] === 'city.leaf');
    assert.ok(leafMesh, id + ' has no leaf mesh at LOD ' + lod);
    const tris = n => n.geometry.index.count / 3;
    const before = meshes.reduce((sum, n) => sum + tris(n), 0), leafBefore = tris(leafMesh);
    assert.equal(leafBefore, spec.tris[lod], id + ' LOD ' + lod + ': the budget in DESIGNS does not match the kit');
    const envelope = extent(leafMesh.geometry).clone();
    const model = new THREE.Box3().setFromObject(gltf.scene).expandByScalar(1);
    const trunk = meshes.find(n => names(n).includes('city.bronze')), soil = meshes.find(n => names(n).includes('city.road'));
    const blossoms = meshes.filter(n => names(n).length === 1 && BLOSSOM.has(names(n)[0]));
    const blossomBefore = blossoms.reduce((sum, n) => sum + tris(n), 0);
    assert.ok(foliage.upgrade(gltf.scene, id, lod), id + ' was not upgraded');

    // The leaves: inside the authored envelope, inside the kit's budget, with the material of their level.
    const leafAfter = tris(leafMesh);
    assert.ok(leafAfter > 0, id + ' lost its leaves at LOD ' + lod);
    assert.ok(leafAfter <= leafBefore, id + ' LOD ' + lod + ' spends ' + leafAfter + ' triangles, the kit spends ' + leafBefore);
    assert.ok(envelope.clone().expandByScalar(1).containsBox(extent(leafMesh.geometry)), id + ' LOD ' + lod + ' leaves the authored envelope');
    assert.equal(leafMesh.material, lod < 2 ? foliage.leaf : foliage.leafFar, id + ' LOD ' + lod + ' has the wrong leaf material');
    const after = meshes.reduce((sum, n) => sum + tris(n), 0);
    assert.ok(after <= before, id + ' LOD ' + lod + ' grew the model from ' + before + ' to ' + after + ' triangles');

    // The structure: a tree gets bark, a root flare and limbs that reach into the crown; the
    // metalwork keeps its own material. A bed gets earth instead of asphalt.
    if (trunk) {
      assert.ok(names(trunk).includes('city.bark'), id + ' has no bark at LOD ' + lod);
      if (spec.tree) {
        const trunkBox = extent(trunk.geometry);
        // The limbs end inside the lobes, so the trunk never reaches past the crown sideways or upwards.
        assert.ok(trunkBox.min.x >= envelope.min.x && trunkBox.max.x <= envelope.max.x && trunkBox.min.z >= envelope.min.z && trunkBox.max.z <= envelope.max.z
          && trunkBox.max.y <= envelope.max.y, id + ' LOD ' + lod + ' has a trunk outside its crown');
        assert.ok(trunkBox.max.y - trunkBox.min.y > (envelope.max.y - envelope.min.y) * .5, id + ' LOD ' + lod + ' lost its trunk height');
        assert.ok(trunkBox.min.y < (envelope.max.y - envelope.min.y) * .02, id + ' LOD ' + lod + ' has no root flare');
      } else {
        assert.equal(trunk.geometry, meshes.find(n => n === trunk).geometry, 'a bed trunk was rebuilt');
      }
    }
    if (soil) {
      assert.ok(names(soil).includes('city.soil'), id + ' LOD ' + lod + ' has no soil');
      assert.equal(spec.floor, true, id + ' paints its soil with asphalt');
    }

    // The blossoms: cups in the kit's own materials, lit as fixtures at night, inside the model the
    // kit authored.
    if (blossoms.length && lod < 2) {
      const blossomAfter = blossoms.reduce((sum, n) => sum + tris(n), 0);
      assert.ok(blossomAfter > 0 && blossomAfter <= blossomBefore, id + ' LOD ' + lod + ' spends ' + blossomAfter + ' triangles on blossoms, the kit spends ' + blossomBefore);
      for (const n of blossoms) {
        const seed = n.geometry.getAttribute('swSeed');
        assert.ok(seed && seed.count === n.geometry.getAttribute('position').count && seed.array.every(v => v === 2), id + ' LOD ' + lod + ' has a blossom that is not a fixture');
        assert.ok(model.containsBox(new THREE.Box3().setFromObject(n)), id + ' LOD ' + lod + ' has a blossom outside the model');
      }
    }

    // The stems: every blossom that stands clear of the leaves gets one. The bed's flowers stand on
    // long stems, the planter's on short ones: three feet each near the eye, two further away.
    if (spec.floor && spec.blossoms) {
      const top = soil ? (new THREE.Box3().setFromObject(soil).max.y - leafMesh.matrixWorld.elements[13]) / leafMesh.matrixWorld.getMaxScaleOnAxis() : ground;
      const stalks = feet(leafMesh.geometry, top);
      if (id === 'flower-bed' && lod === 0) assert.ok(stalks >= 60, 'the bed grew no stems under its blossoms: ' + stalks);
      if (id === 'planter' && lod === 0) assert.equal(stalks, 54, 'the planter grew no stems under its 18 flowers: ' + stalks);
      if (id === 'planter' && lod === 1) assert.equal(stalks, 36, 'the planter lost its stems further away: ' + stalks);
    }
  }
}

// The plants of kit v2: the garden's conifers and the glass garden's big-leaved plants grow from
// the pieces of the kit's own leaf mesh, inside its envelope and its triangle budget.
{
  // The convex hull of a kit crown around its own axis, as a polygon in (radius, height): the
  // kit's vertices near the axis plus the axis itself from the foot of the crown to its tip.
  const cross = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const crownHull = (position, tree) => {
    const points = [[0, tree.y0], [0, tree.y1]];
    for (let i = 0; i < position.count; i++) {
      const r = Math.hypot(position.getX(i) - tree.x, position.getZ(i) - tree.z);
      if (r < tree.r * 1.05) points.push([r, position.getY(i)]);
    }
    points.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    const chain = list => { const out = []; for (const p of list) { while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop(); out.push(p); } return out; };
    const lower = chain(points), upper = chain([...points].reverse());
    return lower.slice(0, -1).concat(upper.slice(0, -1));
  };
  const inside = (polygon, p, tolerance = 1e-3) => polygon.every((a, i) => cross(a, polygon[(i + 1) % polygon.length], p) >= -tolerance);
  const v2 = new GLTFLoader();
  for (const id of Object.keys(PLANTS)) {
    const spec = PLANTS[id];
    assert.ok(isPlant(id) && !isFoliage(id), id + ' is not a plant of kit v2');
    for (const lod of [0, 1, 2]) {
      const bytes = await fs.readFile(`ui/3d/system-world/v2/${id}.lod${lod}.glb`);
      const gltf = await v2.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
      gltf.scene.updateMatrixWorld(true);
      const meshes = [];
      gltf.scene.traverse(n => { if (n.isMesh) meshes.push(n); });
      const leafMesh = meshes.find(n => names(n).length === 1 && names(n)[0] === 'city.leaf');
      assert.ok(leafMesh, id + ' has no leaf mesh at LOD ' + lod);
      const tris = n => n.geometry.index.count / 3;
      const before = meshes.reduce((sum, n) => sum + tris(n), 0), leafBefore = tris(leafMesh);
      assert.equal(leafBefore, spec.tris[lod], id + ' LOD ' + lod + ': the budget in PLANTS does not match the kit');
      const envelope = extent(leafMesh.geometry).clone(), kit = leafMesh.geometry;
      // What the kit authored, by its pieces: three conifers on round footprints, six stalks.
      const grown = plantLayout(spec.kind, kit);
      assert.ok(grown && grown.length === (spec.kind === 'conifer' ? 3 : 6), id + ' LOD ' + lod + ' does not grow its plants: ' + (grown && grown.length));
      if (spec.kind === 'conifer') {
        assert.ok(grown.every(t => Math.abs(t.r - 0.65) < 0.01 && t.y1 - t.y0 > t.r * 2), id + ' LOD ' + lod + ' has a conifer of the wrong size');
      } else {
        assert.ok(grown.every(p => p.leaves.length === (lod > 1 ? 3 : 6) && p.leaves.every(l => l.reach > 0.6 && l.rise > 0)), id + ' LOD ' + lod + ' has a stalk with the wrong leaves');
      }
      assert.ok(foliage.upgrade(gltf.scene, id, lod), id + ' was not upgraded');
      assert.notEqual(leafMesh.geometry, kit, id + ' LOD ' + lod + ' kept the kit leaves');
      const leafAfter = tris(leafMesh);
      assert.ok(leafAfter > 0 && leafAfter <= leafBefore, id + ' LOD ' + lod + ' spends ' + leafAfter + ' triangles, the kit spends ' + leafBefore);
      assert.ok(envelope.clone().expandByScalar(1e-3).containsBox(extent(leafMesh.geometry)), id + ' LOD ' + lod + ' leaves the authored envelope');
      // A conifer stays inside the convex hull of the crown the kit authored around its own axis.
      if (spec.kind === 'conifer') {
        const hulls = grown.map(tree => crownHull(kit.getAttribute('position'), tree)), pos = leafMesh.geometry.getAttribute('position');
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
          let own = 0, near = Infinity;
          for (let k = 0; k < grown.length; k++) { const d = Math.hypot(x - grown[k].x, z - grown[k].z); if (d < near) { near = d; own = k; } }
          assert.ok(inside(hulls[own], [near, y]), id + ' LOD ' + lod + ' grows outside the hull of its kit at ' + [x, y, z].map(v => v.toFixed(3)).join(','));
        }
        // The lid closes the crown above its lowest tier: the triangles that reach the axis lie on
        // that tier's upper ring, never on a rim, where a lid pokes out of the tree as a sliver or
        // turns the fringe of the lowest tier into a dark hem.
        const uvs = leafMesh.geometry.getAttribute('uv'), idx = leafMesh.geometry.index, at = i => {
          let own = 0, near = Infinity;
          for (let k = 0; k < grown.length; k++) { const d = Math.hypot(pos.getX(i) - grown[k].x, pos.getZ(i) - grown[k].z); if (d < near) { near = d; own = k; } }
          return { reach: near / grown[own].r, t: (pos.getY(i) - grown[own].y0) / (grown[own].y1 - grown[own].y0) };
        };
        let lids = 0;
        for (let f = 0; f < idx.count / 3; f++) {
          const tri = [idx.getX(f * 3), idx.getX(f * 3 + 1), idx.getX(f * 3 + 2)];
          if (!tri.every(i => Math.abs(uvs.getX(i) - uvs.getX(tri[0])) < 1e-6 && Math.abs(uvs.getY(i) - uvs.getY(tri[0])) < 1e-6)) continue;
          const corner = tri.map(at);
          if (!corner.some(v => v.reach < 0.05)) continue;   // the column around the trunk, not the lid
          lids++;
          assert.ok(corner.every(v => v.t > 0.1 && v.t < 0.4), id + ' LOD ' + lod + ' closes the crown at t=' + corner.map(v => v.t.toFixed(3)).join(',') + ' instead of above its lowest tier');
        }
        if (lod < 2) assert.equal(lids, grown.length * 6, id + ' LOD ' + lod + ' has ' + lids + ' lid triangles, every tree wants six');
      }
      assert.equal(leafMesh.material, spec.far && lod > 1 ? foliage.leafFar : foliage.leaf, id + ' LOD ' + lod + ' has the wrong leaf material');
      const after = meshes.reduce((sum, n) => sum + tris(n), 0);
      assert.ok(after <= before, id + ' LOD ' + lod + ' grew the model from ' + before + ' to ' + after + ' triangles');
      // The stone and the metalwork are not foliage.
      for (const n of meshes) if (n !== leafMesh) assert.notEqual(n.material, foliage.leaf, id + ' LOD ' + lod + ' turned a metal part into leaves');
    }
  }
  // A kit that does not look as expected is left exactly as authored.
  const slab = new THREE.MeshStandardMaterial({ name: 'city.leaf' });
  for (const id of Object.keys(PLANTS)) {
    const root = new THREE.Group(); root.name = id;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 0.1, 1), slab); root.add(mesh);
    assert.equal(foliage.upgrade(root, id, 0), false, id + ' grew a plant out of a slab');
    assert.equal(mesh.geometry.type, 'BoxGeometry', id + ' rebuilt a mesh that is not a plant');
    assert.equal(mesh.material, slab, id + ' repainted a mesh that is not a plant');
  }
}

// The upgrade leaves a design it does not own alone, and routes the bark to the trunk only.
{
  const leaf = new THREE.MeshStandardMaterial({ name: 'city.leaf', vertexColors: true });
  const bronze = new THREE.MeshStandardMaterial({ name: 'city.bronze' });
  const iron = new THREE.MeshStandardMaterial({ name: 'city.iron' });
  const root = new THREE.Group(); root.name = 'tree-round';
  const crown = new THREE.Group(); crown.name = 'crown';
  crown.add(new THREE.Mesh(new THREE.BoxGeometry(), leaf));
  const structure = new THREE.Group(); structure.name = 'structure';
  structure.add(new THREE.Mesh(new THREE.BoxGeometry(), bronze), new THREE.Mesh(new THREE.BoxGeometry(), iron));
  root.add(crown, structure);
  assert.ok(foliage.upgrade(root, 'tree-round', 0), 'the tree was not upgraded');
  assert.equal(crown.children[0].material, foliage.leaf, 'the crown kept a foreign material');
  assert.ok(structure.children[0].material.name === 'city.bark', 'the trunk has no bark');
  assert.equal(structure.children[1].material, iron, 'the grate lost its iron');
  const other = new THREE.Group(); other.name = 'street-lamp';
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(), bronze); other.add(lamp);
  assert.equal(foliage.upgrade(other, 'street-lamp', 0), false, 'a lamp was treated as foliage');
  assert.equal(lamp.material, bronze, 'the lamp lost its bronze');
}
// The atlas keeps its cut-out at every size: every level passes about as much of its alpha as the
// full one, so a crown does not thin out with distance (the tiniest levels cannot, and are skipped).
{
  const map = foliage.leaf.map, share = data => { let n = 0; for (let i = 3; i < data.length; i += 4) if (data[i] > 127.5) n++; return n / (data.length / 4); };
  assert.equal(map.mipmaps.length, 10, 'the leaf atlas has ' + map.mipmaps.length + ' levels, expected 10');
  assert.equal(map.mipmaps[0].data, map.image.data, 'the atlas does not start at its full size');
  const full = share(map.image.data);
  assert.ok(full > .1 && full < .6, 'the leaf atlas covers an unexpected share of its tiles: ' + full);
  for (const level of map.mipmaps.slice(1, 6)) assert.ok(Math.abs(share(level.data) - full) < .02, 'a level of the atlas thinned the leaves: ' + share(level.data) + ' against ' + full);
}

// The three shader fixes of the leaf materials, on the shader text the surfaces hand over: the sway
// measures the height in metres above the tree's foot (the kit's meshes are quantised), the far
// side of a leaf is lit by the light that comes through it instead of turning black, and it does
// not flare into a mirror. The surfaces keep their sway inside
// `#if defined(SW_SWAY)&&defined(USE_INSTANCING)`, which stays as it is.
{
  const surfaces = '#if defined(SW_SWAY)&&defined(USE_INSTANCING)\n{float swHgt=max(transformed.y-2.0,0.0),swPh=dot(instanceMatrix[3].xz,vec2(.37,.23));\n'
    + 'vec3 swDir=transpose(mat3(instanceMatrix))*vec3(swWind.x,0.0,swWind.y);\n'
    + 'transformed+=swDir*(swWind.z*SW_SWAY*swHgt*sqrt(swHgt)*(.62+.38*sin(swWind.w*1.9+swPh)+.12*sin(swWind.w*5.3+swPh*2.1)));}\n#endif';
  const shader = { uniforms: {}, vertexShader: '#include <begin_vertex>\n' + surfaces, fragmentShader: '#include <normal_fragment_begin>\n#include <normal_fragment_maps>\n#include <lights_fragment_end>' };
  foliage.leaf.onBeforeCompile(shader, null);
  assert.ok(shader.vertexShader.startsWith('#include <begin_vertex>\n#if defined(SW_SWAY)&&defined(USE_INSTANCING)\n{') && shader.vertexShader.endsWith('}\n#endif'), 'the sway left the guard of the surfaces');
  assert.ok(shader.vertexShader.includes('swAt.y-instanceMatrix[3].y-2.0') && !shader.vertexShader.includes('swDir'), 'the leaves still sway in the units of their mesh');
  assert.ok(shader.fragmentShader.includes('float faceDirection') && !shader.fragmentShader.includes('normal *= faceDirection;') && shader.fragmentShader.includes('if(!gl_FrontFacing)diffuseColor.rgb*=.62;'),
    'the far side of a leaf is not lit');
  assert.ok(shader.fragmentShader.includes('#include <lights_fragment_end>\nif(!gl_FrontFacing){reflectedLight.directSpecular*=.1;reflectedLight.indirectSpecular*=.1;}'),
    'the far side of a leaf still mirrors the sky');
  const far = { uniforms: {}, vertexShader: '#include <begin_vertex>\n' + surfaces, fragmentShader: '#include <normal_fragment_begin>' };
  foliage.leafFar.onBeforeCompile(far, null);
  assert.ok(far.vertexShader.includes('swAt.y-instanceMatrix[3].y-2.0'), 'the far trees do not sway with the near ones');
  assert.equal(far.fragmentShader, '#include <normal_fragment_begin>', 'the far leaf material was patched for cards it does not have');
}
foliage.dispose();
assert.equal(foliage.stats().canopies, 0, 'the canopy geometries were not released');

// A tree's size and tone come from its place: deterministic, and inside the agreed range.
for (const [x, z] of [[-59, -84.6], [79, -88.5], [82.2, -43]]) {
  const scale = treeScale(x, z);
  assert.deepEqual(scale, treeScale(x, z), 'the tree size is not deterministic');
  assert.ok(scale[0] >= .89 && scale[0] <= 1.11, 'the tree size leaves its range: ' + scale[0]);
  const tint = foliageTint('tree-round', 'city.leaf', x, z);
  assert.ok(tint && tint.every(v => v > .5 && v < 1.3), 'the tree tone leaves its range');
  assert.equal(foliageTint('tree-round', 'city.iron', x, z), null, 'the grate was tinted');
}
console.log(`System World foliage: ${Object.keys(DESIGNS).length} designs and ${Object.keys(PLANTS).length} plants of kit v2 rebuilt inside the kit's envelope and triangle budget, bark, limbs, grass, stems, blossoms and per-tree tone verified.`);
