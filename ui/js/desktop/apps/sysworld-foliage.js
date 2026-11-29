import * as THREE from 'three';

// Runtime foliage for the System World street trees and planted beds.
//
// The kit v3 trees are authored as a few smooth blobs on a lathe trunk
// (assets/system-world/furniture_assets3.py). At street level that reads as green spheres on
// sticks: every crown has the same silhouette, the individual blobs read as separate balls and
// the canopy has no depth. This module rebuilds the soft parts in the renderer as a cluster of
// small, irregular leaf clumps with a sun-above/shade-below gradient baked into COLOR_0, and puts
// a matte bark material on the trunk and limbs. The kit files stay exactly as authored; only the
// loaded model changes, so the kit manifest, its hashes and the asset pipeline are untouched.
//
// The foliage is one merged geometry per design and level of detail, so a street of trees stays
// one draw call per material. Every tree of a design shares that geometry; the per-tree variation
// comes from the instance colour and the placement scale, not from new geometry.

const TAU = Math.PI * 2;

// One entry per design with a soft part: the part holds the leaf geometry.
//   part    the kit's node name that carries the leaves
//   seed    a fixed seed: the same design grows the same tree on every machine and every reload
//   count   leaf clumps per level of detail
//   wide    how much of the authored envelope the leaf mass uses sideways
//   tall    how much of it the leaf mass uses upwards
//   radius  the clump size relative to the crown's narrow radius
//   body    the share of clumps that fills the heart of the crown
//   floor   the foliage sits on the ground inside the envelope (a bed, a planter) instead of
//           filling its height (a tree crown)
//   grass   the ornamental blades the kit's bed carries in the same leaf mesh
// The clump counts keep every crown inside the triangle budget the kit spent on it: the round crown
// is authored with 1212 triangles at level 0 and this spends 864.
export const DESIGNS = Object.freeze({
  'tree-round': { part: 'crown', seed: 0x2f19a7, count: [31, 12, 8], wide: 1, tall: 1, radius: .42, body: .16 },
  'tree-column': { part: 'crown', seed: 0x6c53d1, count: [26, 11, 7], wide: 1, tall: 1, radius: .44, body: .16 },
  'flower-bed': { part: 'foliage', seed: 0x1b7d33, count: [13, 8, 5], wide: .96, tall: .52, radius: .5, body: 0, grass: [12, 8, 0], detail: 'fine', mounds: 4, floor: true },
  'planter': { part: 'foliage', seed: 0x4c2e91, count: [16, 10, 5], wide: .96, tall: .95, radius: .46, body: 0, detail: 'fine', mounds: 4, floor: true },
});
export const FOLIAGE = Object.freeze(Object.keys(DESIGNS));
export const isFoliage = id => Object.prototype.hasOwnProperty.call(DESIGNS, id);

// Clump resolution per level of detail: the heart clumps and the leaf clumps may differ.
const BODY_SHAPE = [{ rings: 4, segs: 8 }, { rings: 3, segs: 6 }, { rings: 2, segs: 5 }];
const LEAF_SHAPE = [{ rings: 3, segs: 6 }, { rings: 3, segs: 6 }, { rings: 2, segs: 5 }];
// Small clumps close to the eye need one more ring to stay round.
const LEAF_SHAPE_FINE = [{ rings: 4, segs: 7 }, { rings: 3, segs: 6 }, { rings: 2, segs: 5 }];
// Fewer clumps at a lower level of detail, so they grow to keep the crown's shape.
const CLUMP_GROWTH = [1, 1.2, 1.55];
// The wobble around a clump can push it past its own radius: every fit reserves that much room.
const BUMP_MAX = 1 + 0.17 * 1.2;

// Small deterministic generator (mulberry32): the canopy must be identical on every machine.
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;

// One leaf clump: a wobbled, slightly flattened sphere. The wobble is per clump and
// deterministic, so no two clumps share an outline and the crown never reads as a pile of
// identical balls.
function clump(out, cx, cy, cz, radius, rings, segs, rand) {
  const base = out.positions.length / 3;
  const rows = [];
  const phase = rand() * TAU;
  const squash = 0.78 + 0.18 * rand();
  for (let i = 0; i <= rings; i++) {
    const phi = Math.PI * i / rings, sp = Math.sin(phi), cp = Math.cos(phi);
    if (i === 0 || i === rings) {
      rows.push([out.positions.length / 3]);
      out.positions.push(cx, cy - radius * cp * squash, cz);
      continue;
    }
    const row = [], twist = (i % 2) * Math.PI / segs;
    for (let j = 0; j < segs; j++) {
      const a = TAU * j / segs + twist;
      const bump = 1 + 0.17 * (Math.sin(a * 3 + phase) * 0.6 + Math.sin(a * 5 - phase * 1.7) * 0.4)
        * (0.8 + 0.4 * Math.sin(phi * 4 + phase));
      const r = radius * bump;
      row.push(out.positions.length / 3);
      // The rings run from the bottom pole (phi 0) to the top pole (phi PI), so the height falls
      // with cos(phi) the same way the poles do.
      out.positions.push(cx + r * sp * Math.cos(a), cy - r * cp * squash, cz + r * sp * Math.sin(a));
    }
    rows.push(row);
  }
  for (let i = 0; i < rows.length - 1; i++) {
    const a = rows[i], b = rows[i + 1];
    for (let j = 0; j < segs; j++) {
      const k = (j + 1) % segs;
      if (a.length === 1) out.indices.push(a[0], b[j], b[k]);
      else if (b.length === 1) out.indices.push(a[j], b[0], a[k]);
      else out.indices.push(a[j], b[j], b[k], a[j], b[k], a[k]);
    }
  }
  return base;
}

// Smooth normals inside one clump and the canopy gradient in COLOR_0.
//
// The gradient is continuous over the whole crown (height and distance from the axis), never per
// clump. That is what turns a pile of balls into one mass of leaves: the lit top and the shaded
// heart read as depth instead of as a seam between two spheres.
function shadeClump(out, base, shade) {
  const { positions, indices } = out;
  const count = positions.length / 3 - base;
  for (let v = 0; v < count; v++) out.normals.push(0, 0, 0);
  for (let t = 0; t < indices.length; t += 3) {
    const ia = indices[t] * 3, ib = indices[t + 1] * 3, ic = indices[t + 2] * 3;
    const ax = positions[ia], ay = positions[ia + 1], az = positions[ia + 2];
    const e1x = positions[ib] - ax, e1y = positions[ib + 1] - ay, e1z = positions[ib + 2] - az;
    const e2x = positions[ic] - ax, e2y = positions[ic + 1] - ay, e2z = positions[ic + 2] - az;
    const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    for (const i of [ia, ib, ic]) { out.normals[i] += nx; out.normals[i + 1] += ny; out.normals[i + 2] += nz; }
  }
  for (let v = 0; v < count; v++) {
    const i = (base + v) * 3;
    const x = out.normals[i], y = out.normals[i + 1], z = out.normals[i + 2];
    const len = Math.hypot(x, y, z) || 1;
    out.normals[i] = x / len; out.normals[i + 1] = y / len; out.normals[i + 2] = z / len;
    const c = shade(positions[i], positions[i + 1], positions[i + 2]);
    out.colors.push(c[0], c[1], c[2]);
  }
}

// Ornamental grass: tufts of short blades along the long edges of a flower bed. The kit's bed
// carries the blades in the same leaf mesh as the shrubs, so a rebuilt bed has to grow them again.
//
// The blades are a part of the bed, not a fence: they stay well below the flowers and inside the
// envelope the kit gave the bed. They face the sky, because a blade that only faces sideways
// catches no light and reads as a dark spike.
function grass(out, rand, box, count) {
  const size = box.getSize(new THREE.Vector3());
  const long = size.x >= size.z ? 'x' : 'z', short = long === 'x' ? 'z' : 'x';
  const longMin = box.min[long], longMax = box.max[long];
  const shortMin = box.min[short], shortMax = box.max[short];
  const margin = (longMax - longMin) * .07, row = (shortMax - shortMin) * .13;
  const tall = box.max.y - box.min.y;
  const blade = tall * .3, radius = blade * .07;
  const base = box.min.y + tall * .18;
  for (let i = 0; i < count; i++) {
    const along = longMin + margin + (longMax - longMin - 2 * margin) * ((i + .5) / count);
    const across = i % 2 ? shortMax - row : shortMin + row;
    const cx = long === 'x' ? along : across, cz = long === 'x' ? across : along;
    const shade = 2.2 + 0.5 * rand();
    // Three blades fan out of one root.
    for (let b = 0; b < 3; b++) {
      const dir = b * TAU / 3 + rand() * .7;
      const lean = (.3 + .3 * rand()) * blade, height = blade * (.78 + .34 * rand());
      const first = out.positions.length / 3, sides = 4;
      for (let j = 0; j < sides; j++) {
        const a = TAU * j / sides;
        const n = new THREE.Vector3(Math.cos(a) * .3, 1, Math.sin(a) * .3).normalize();
        out.positions.push(cx + Math.cos(a) * radius, base, cz + Math.sin(a) * radius);
        out.normals.push(n.x, n.y, n.z);
        out.colors.push(shade, shade * 1.04, shade * .8);
      }
      out.positions.push(cx + Math.cos(dir) * lean, base + height, cz + Math.sin(dir) * lean);
      out.normals.push(Math.cos(dir) * .5, 1, Math.sin(dir) * .5);
      out.colors.push(shade * 1.08, shade * 1.12, shade * .84);
      for (let j = 0; j < sides; j++) out.indices.push(first + j, first + (j + 1) % sides, first + sides);
    }
  }
}

// The canopy of one design at one level of detail, filling the envelope of the authored crown.
//
// Two scales of clump: a few large ones fill the heart of the crown, many small ones sit on its
// skin and break the outline. One scale alone either leaves the crown solid and smooth or turns
// it into a handful of balloons.
//
// Every clump is fitted into the envelope the kit gave the crown, so a rebuilt crown never grows
// past the crown it replaces: the tree keeps the size the asset pipeline gave it.
export function canopyGeometry(design, lod, box) {
  const spec = DESIGNS[design];
  const level = clamp(lod | 0, 0, 2);
  const count = spec.count[level];
  const rand = random((spec.seed + level * 0x9e37) >>> 0);
  const centre = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
  // The authored envelope carries a few thin outer tufts, so the leaf mass uses a narrower one.
  const radii = new THREE.Vector3(size.x * .5 * spec.wide, size.y * .5 * spec.tall, size.z * .5 * spec.wide);
  // A tree's crown fills the envelope; a bed's foliage sits on the ground inside it.
  const base = new THREE.Vector3(centre.x, spec.floor ? box.min.y + radii.y : centre.y, centre.z);
  const bottom = base.y - radii.y, height = Math.max(0.01, radii.y * 2);
  const out = { positions: [], normals: [], colors: [], indices: [] };
  const shade = (x, y, z) => {
    const h = clamp((y - bottom) / height, 0, 1);
    const rad = clamp(Math.hypot((x - base.x) / radii.x, (z - base.z) / radii.z), 0, 1.4);
    const lum = clamp(0.5 + 0.62 * h - 0.14 * rad, 0.34, 1.12);
    // The lit crown is a touch warmer than the shaded heart; leaves are not one flat green.
    const warm = 0.16 * h * (1 - 0.5 * rad);
    return [lum * (0.95 + warm), lum * 1.02, lum * (0.88 - warm * 0.8)];
  };
  const clusters = spec.mounds || 1;
  const bodyCount = spec.body ? Math.max(2, Math.round(count * spec.body)) : 0;
  const long = size.x >= size.z ? 'x' : 'z';
  const alongSpan = long === 'x' ? size.x : size.z, alongMin = long === 'x' ? box.min.x : box.min.z;
  const shortSpan = long === 'x' ? size.z : size.x, shortMin = long === 'x' ? box.min.z : box.min.x;
  // A bed's shrubs stay in the lower part of the envelope; the grass blades take the upper half.
  const shrubTop = spec.grass ? box.min.y + (box.max.y - box.min.y) * .55 : box.max.y;
  const spread = Math.min(radii.x, radii.z) * .6;
  const clumpSize = clusters > 1 ? spread * .95 : spec.radius * Math.min(radii.x, radii.y, radii.z) * CLUMP_GROWTH[level];
  for (let made = 0; made < count; made++) {
    // The clumps are shared out evenly over the patches, so the last patch is as full as the
    // first one.
    const c = clusters > 1 ? Math.floor(made * clusters / count) : 0;
    // A bed grows separate shrubs along its length; a tree grows one crown.
    const clusterAlong = alongMin + alongSpan * ((c + .5) / clusters) + (rand() - .5) * alongSpan * .05;
    const clusterAcross = shortMin + shortSpan * (.5 + (rand() - .5) * .25);
          const body = made < bodyCount;      const u = rand() * 2 - 1, a = rand() * TAU, s = Math.sqrt(Math.max(0, 1 - u * u));
      let radius = clumpSize * (body ? 1.15 : 1) * (0.62 + 0.86 * rand());
      // Every clump gets its own tone: a crown is not one green.
      const tone = 0.93 + 0.14 * rand();
      let cx, cy, cz;
      // The placement of a clump on the crown's ellipsoid: the direction, the ellipsoid's own
      // axes and the outward normal at that point.
      let ux = 0, uy = 0, uz = 0, ax = 0, ay = 0, az = 0, nx = 0, ny = 0, nz = 0;
      if (clusters > 1) {
        // The bed grows a row of shrubs along its length: they overlap into one hedge, with the
        // clusters only breaking the row into patches.
        const share = alongSpan / clusters;
        const along = clamp(clusterAlong + (rand() - .5) * share * 1.1, alongMin + alongSpan * .02, alongMin + alongSpan * .98);
        const across = clusterAcross + (rand() - .5) * shortSpan * .38;
        cx = long === 'x' ? along : across;
        cz = long === 'x' ? across : along;
        cy = base.y + (rand() - .5) * radii.y * .45;
      } else {
        // The clump hangs inside the crown's ellipsoid and touches its skin from within, so the
        // outside of the clump is the outside of the crown.
        const len = Math.hypot(s * Math.cos(a), u, s * Math.sin(a)) || 1;
        ux = s * Math.cos(a) / len; uy = u / len; uz = s * Math.sin(a) / len;
        // A body clump fills the heart of the crown: it sits on a smaller ellipsoid.
        const depth = body ? .45 : 1;
        ax = radii.x * depth; ay = radii.y * depth; az = radii.z * depth;
        nx = ux / ax; ny = uy / ay; nz = uz / az;
        const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
        const off = radius * BUMP_MAX;
        cx = base.x + ax * ux - off * nx;
        cy = base.y + ay * uy - off * ny;
        cz = base.z + az * uz - off * nz;
      }
      // The fit: the clump is shrunk until it stays inside the envelope, in every axis.
      for (let step = 0; step < 4; step++) {
        const room = Math.min(cx - box.min.x, box.max.x - cx, cy - box.min.y, shrubTop - cy, cz - box.min.z, box.max.z - cz);
        const fit = room / BUMP_MAX;
        if (fit >= radius) break;
        radius = Math.max(0, fit);
        if (!radius) break;
        if (clusters > 1) continue;
        // The clump moves back towards the heart of the crown with its smaller size.
        const off = radius * BUMP_MAX;
        cx = base.x + ax * ux - off * nx;
        cy = base.y + ay * uy - off * ny;
        cz = base.z + az * uz - off * nz;
      }
      if (radius <= 0) continue;
      const shape = body ? BODY_SHAPE[level] : (spec.detail === 'fine' ? LEAF_SHAPE_FINE : LEAF_SHAPE)[level];
      const first = clump(out, cx, cy, cz, radius, shape.rings, shape.segs, rand);
      shadeClump(out, first, (x, y, z) => {
        const c = shade(x, y, z);
        return [c[0] * tone, c[1] * tone, c[2] * tone];
        });
  }
  const blades = Array.isArray(spec.grass) ? spec.grass[level] : spec.grass;
  if (blades) grass(out, rand, box, blades);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(out.positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(out.normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(out.colors, 3));
  geometry.setIndex(out.indices);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

// Per-tree colour: a grove is not one green. The instance colour multiplies the crown's own
// gradient, so a tree stays a tree and only its tone shifts.
const tintColor = new THREE.Color();
export function treeTint(x, z, out = tintColor) {
  const h = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  const f = h - Math.floor(h);
  const warm = Math.sin(x * 4.1 - z * 2.7) * 0.5 + 0.5;
  return out.setRGB(0.86 + 0.26 * f, 0.95 + 0.1 * f, 0.82 + 0.3 * warm * f);
}

// The instance colour of one piece, or null when the piece must keep its own colour (a tree pit's
// cast-iron grate is not a leaf and must not turn green).
export function foliageTint(asset, materialName, x, z) {
  if (materialName !== 'city.leaf') return null;
  const tint = treeTint(x, z);
  return [tint.r, tint.g, tint.b];
}

// Per-tree size: a row of trees is never a row of clones. The scale is part of the placement, so
// the crown, the trunk and the shadow grow together.
export function treeScale(x, z) {
  const h = Math.sin(x * 7.13 + z * 3.71) * 24634.6345;
  const f = h - Math.floor(h);
  const s = 0.9 + 0.2 * f;
  return [s, s * (0.97 + 0.08 * f), s];
}

// The foliage kit: the bark material, the canopy geometries and the model upgrade.
export function createFoliage({ surfaces } = {}) {
  const bark = new THREE.MeshStandardMaterial({ name: 'city.bark', color: 0x9a7b5a, metalness: 0, roughness: .93, vertexColors: true });
  // The soil in a bed: the kit paints it with the street's asphalt, which reads as a black hole
  // under the plants. The soil gets its own material and its own earth colour.
  const soil = new THREE.MeshStandardMaterial({ name: 'city.soil', color: 0x6b5236, metalness: 0, roughness: .95 });
  if (surfaces) { surfaces.apply(bark, 'world', 'city.bark'); surfaces.apply(soil, 'world', 'city.soil'); }
  const canopies = new Map(), owned = [];
  function canopy(design, lod, box) {
    const key = design + ':' + lod;
    if (!canopies.has(key)) {
      const geometry = canopyGeometry(design, lod, box);
      canopies.set(key, geometry); owned.push(geometry);
    }
    return canopies.get(key);
  }
  return {
    bark,
    // Rebuild the soft part and give the trunk its bark material. Returns true when the model changed.
    upgrade(root, id, lod) {
      const spec = DESIGNS[id];
      if (!spec) return false;
      let changed = false;
      const part = root.getObjectByName(spec.part);
      if (part) part.traverse(node => {
        if (!node.isMesh) return;
        const materials = Array.isArray(node.material) ? node.material : [node.material];
        // Only the leaf mesh: a bed's blossoms and a planter's flowers are their own meshes.
        if (materials.length !== 1 || materials[0]?.name !== 'city.leaf') return;
        node.geometry.computeBoundingBox();
        const box = node.geometry.boundingBox;
        if (!box) return;
        // The new leaves are built in the mesh's own space, so the node keeps the kit's transform
        // (the meshopt-quantised mesh is scaled by the node) and the crown keeps the kit's size.
        node.geometry = canopy(id, lod, box); changed = true;
      });
      // The structure: the trunk and limbs share city.bronze with the city's metalwork. The tree
      // gets its own bark, the metal parts keep theirs.
      const structure = root.getObjectByName('structure');
      if (structure) structure.traverse(node => {
        if (!node.isMesh) return;
        const materials = Array.isArray(node.material) ? node.material : [node.material];
        const bronze = materials.findIndex(m => m?.name === 'city.bronze');
        // A bed's soil is painted with the street's asphalt; it gets the earth instead.
        const road = spec.floor ? materials.findIndex(m => m?.name === 'city.road') : -1;
        if (bronze < 0 && road < 0) return;
        const next = materials.slice();
        if (bronze >= 0) next[bronze] = bark;
        if (road >= 0) next[road] = soil;
        node.material = Array.isArray(node.material) ? next : next[0];
        changed = true;
      });
      return changed;
    },
    stats: () => ({ designs: FOLIAGE.length, canopies: canopies.size, bark: bark.name, soil: soil.name }),
    dispose() {
      for (const geometry of owned) geometry.dispose();
      owned.length = 0; canopies.clear(); bark.dispose(); soil.dispose();
    },
  };
}
