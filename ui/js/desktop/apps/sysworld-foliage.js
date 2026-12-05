import * as THREE from 'three';

// Runtime foliage for the System World street trees and planted beds.
//
// The kit v3 trees are authored as a few smooth blobs on a lathe trunk
// (assets/system-world/furniture_assets3.py). At street level that reads as green spheres on
// sticks: every crown has the same silhouette, the individual blobs read as separate balls and
// the canopy has no depth. This module rebuilds the soft parts in the renderer and leaves the kit
// files exactly as authored, so the kit manifest, its hashes and the asset pipeline are untouched.
//
// A crown is a cloud of lobes. Every lobe has a dark heart of smooth blobs that carries the mass
// and blocks the view through the crown, and leaf cards on its skin: quads that show a cluster of
// leaves drawn once into a small atlas and are cut out by their alpha. The cards take their
// normals from the lobe and the crown instead of from the quad, so the canopy is lit as one soft
// volume; a sun-above gradient in COLOR_0 gives it depth. Far away (LOD 2) the cards would only
// shimmer, so the lobes draw as solid lumpy blobs there, each with its own patches of leaves.
//
// The planted beds get the same treatment on the ground: leafy shrubs, grass tufts and a stem
// under every blossom. The blossoms themselves are rebuilt as cups in the kit's own materials,
// so they keep glowing at night. A tree's trunk and limbs are rebuilt too: a root flare, a real
// taper and limbs that lead into the lobes instead of sticking out of the crown.
//
// Two plants of the older kit v2 are rebuilt the same way (PLANTS): the conifers of the gardens,
// which the kit authored as three stacked cones, grow as skirts of needles, and the big-leaved
// plants of the glass garden as folded leaves. They are drawn by sysworld-experience.js, so the
// module is handed their model there as well.
//
// The foliage is one merged geometry per design and level of detail, so a street of trees stays
// one draw call per material. Every tree of a design shares that geometry; the per-tree variation
// comes from the instance colour and the placement scale, not from new geometry.

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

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
const hash = (x, y, z) => {
  const h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return Math.floor((h - Math.floor(h)) * 4294967296) >>> 0;
};

// ---------------------------------------------------------------------------------------------
// The leaf atlas: four leaf clusters, two grass tufts, two masses of needles and one broad leaf,
// 256 px each, drawn once from a fixed seed. RGB is a multiplier on the vertex colour (not a
// colour of its own), alpha cuts the card.
// ---------------------------------------------------------------------------------------------
const TILE = 256, COLS = 3, ROWS = 3, ATLAS_W = TILE * COLS, ATLAS_H = TILE * ROWS, UV_PAD = 3;
// The tiles by index: 0-3 leaf clusters, 4-5 grass tufts, 6-7 the needles of a bough, 8 the broad leaf.
const LEAF_TILES = 4, GRASS_TILE = 4, NEEDLE_TILE = 6, BROAD_TILE = 8;
const byte = v => clamp(Math.round(v * 255), 0, 255);

// A drawing surface: the atlas, or the opaque tile of the far leaves (which repeats).
const plot = (s, x, y) => {
  if (s.wrap) { x = ((x % s.w) + s.w) % s.w; y = ((y % s.h) + s.h) % s.h; }
  return x < 0 || y < 0 || x >= s.w || y >= s.h ? -1 : (y * s.w + x) * 4;
};
function put(s, x, y, r, g, b) {
  const i = plot(s, x, y);
  if (i < 0) return;
  s.data[i] = r; s.data[i + 1] = g; s.data[i + 2] = b; s.data[i + 3] = 255;
}
function darken(s, x, y, k) {
  const i = plot(s, x, y);
  if (i < 0 || s.data[i + 3] === 0) return;
  s.data[i] *= k; s.data[i + 1] *= k; s.data[i + 2] *= k;
}

// One leaf: a lens with a midrib, a fold and a contact shadow on the leaves below it.
function leaf(s, l) {
  const c = Math.cos(l.dir), s2 = Math.sin(l.dir), hl = l.len / 2, hw = l.wid / 2, n = Math.ceil(hl) + 3;
  for (let pass = 0; pass < 2; pass++) {
    const ox = pass ? 0 : 2, oy = pass ? 0 : 3;
    for (let y = -n; y <= n; y++) for (let x = -n; x <= n; x++) {
      const u = (x * c + y * s2) / hl, v = (-x * s2 + y * c) / hw, w = 1 - u * u;
      if (w <= 0 || Math.abs(v) > w) continue;
      const px = Math.round(l.x + x) + ox, py = Math.round(l.y + y) + oy;
      if (!pass) { darken(s, px, py, 0.7); continue; }
      const fold = v > 0 ? 1 : 0.84, rib = Math.abs(v) < 0.14 ? 1.16 : 1;
      const k = clamp(l.tone * (0.86 + 0.2 * (u * 0.5 + 0.5)) * fold * rib * (1 - 0.16 * Math.abs(v) / w), 0, 1);
      put(s, px, py, byte(k * (0.9 + 0.18 * l.hue)), byte(k), byte(k * (0.74 + 0.16 * (1 - l.hue))));
    }
  }
}

function leafCluster(s, ox, oy, rand) {
  const cx = ox + TILE / 2, cy = oy + TILE / 2, reach = TILE * 0.415, heart = Math.round(TILE * 0.12);
  // The heart of a cluster is always opaque: stems and solid parts map their whole surface here.
  for (let y = -heart; y <= heart; y++) for (let x = -heart; x <= heart; x++) {
    if (x * x + y * y <= heart * heart) put(s, Math.round(cx) + x, Math.round(cy) + y, 104, 128, 84);
  }
  const leaves = [];
  for (let i = 0; i < 250; i++) {
    const a = rand() * TAU, r = reach * (0.12 + 0.88 * Math.pow(rand(), 0.7)), len = TILE * (0.066 + 0.046 * rand());
    leaves.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, dir: a + (rand() - 0.5) * 1.8, len, wid: len * (0.38 + 0.14 * rand()), tone: 0.56 + 0.44 * rand(), hue: rand() });
  }
  leaves.sort((p, q) => p.tone - q.tone);   // the lit leaves lie on top
  for (const l of leaves) leaf(s, l);
}

function grassTuft(s, ox, oy, rand) {
  const root = oy + TILE - 5, mid = ox + TILE / 2, blades = [];
  for (let i = 0; i < 40; i++) {
    const lean = rand() * 2 - 1;
    blades.push({ x: mid + lean * TILE * 0.06 + (rand() - 0.5) * TILE * 0.06, lean: lean * TILE * 0.34, h: TILE * (0.42 + 0.46 * rand()), w: TILE * (0.011 + 0.012 * rand()), tone: 0.5 + 0.5 * rand(), hue: rand() });
  }
  blades.sort((p, q) => p.tone - q.tone);
  for (const b of blades) for (let i = 0; i <= 120; i++) {
    const t = i / 120, x = b.x + b.lean * t * t, y = root - b.h * t, w = b.w * Math.pow(1 - t, 0.6) + 0.7;
    const k = clamp(b.tone * (0.55 + 0.6 * t), 0, 1);
    for (let dx = -Math.ceil(w); dx <= Math.ceil(w); dx++) {
      if (Math.abs(dx) > w) continue;
      put(s, Math.round(x) + dx, Math.round(y), byte(k * (0.84 + 0.22 * b.hue)), byte(k), byte(k * (0.66 + 0.18 * (1 - b.hue))));
    }
  }
}

// A tapered stroke of needles: wide where it leaves its twig, thin at its end.
function needle(s, k) {
  const dx = k.x1 - k.x0, dy = k.y1 - k.y0, n = Math.max(1, Math.ceil(Math.hypot(dx, dy)));
  for (let i = 0; i <= n; i++) {
    const t = i / n, v = clamp(k.tone * (0.9 + 0.2 * t), 0, 1), r = k.w * (1 - 0.65 * t);
    for (let a = -Math.ceil(r); a <= Math.ceil(r); a++) for (let b = -Math.ceil(r); b <= Math.ceil(r); b++) {
      if (a * a + b * b > r * r) continue;
      put(s, Math.round(k.x0 + dx * t) + a, Math.round(k.y0 + dy * t) + b, byte(v * (0.72 + 0.14 * k.hue)), byte(v * 0.97), byte(v * (0.88 + 0.1 * (1 - k.hue))));
    }
  }
}

// The needles of a bough, seen from outside: a dense mass that fills the tile from the top down
// and frays into single needles at its lower edge. A card of it is one skirt of a conifer tier:
// the top of the tile is the inner end of the boughs, the lower edge is the rim of the tier.
function needleMass(s, ox, oy, rand) {
  const top = oy + 3, span = TILE - 8, strokes = [];
  // The mass itself is opaque nearly to the rim, so nothing shows through a tier.
  for (let y = 0; y < span * 0.76; y++) for (let x = 0; x < TILE; x++) put(s, ox + x, top + y, 118, 146, 114);
  for (let i = 0; i < 900; i++) {
    // Fewer needles start low in the tile, so the mass thins out towards its rim.
    const x = ox + rand() * TILE, y = top + span * 0.92 * Math.pow(rand(), 1.5), len = span * (0.05 + 0.06 * rand());
    strokes.push({ x0: x, y0: y, x1: x + (rand() - 0.5) * len * 1.4, y1: Math.min(top + span, y + len), w: 1.5 + 1.1 * rand(), tone: 0.68 + 0.32 * rand(), hue: rand() });
  }
  strokes.sort((p, q) => p.tone - q.tone);   // the lit needles lie on top
  for (const k of strokes) needle(s, k);
}

// One broad leaf: its stalk at the top of the tile, its tip at the bottom (as the needles' base).
function broadLeaf(s, ox, oy, rand) {
  const cx = ox + TILE / 2, top = oy + 5, span = TILE - 10, hue = rand();
  for (let y = 0; y < span * 0.16; y++) for (let x = -2; x <= 2; x++) put(s, Math.round(cx) + x, Math.round(top + y), 118, 138, 96);
  for (let y = Math.floor(span * 0.1); y <= span; y++) {
    const u = (y / span - 0.1) / 0.9, half = TILE * 0.31 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.72)), 0.85);
    for (let x = -Math.ceil(half); x <= Math.ceil(half); x++) {
      const v = x / Math.max(1, half), a = Math.abs(v);
      if (a > 1) continue;
      const rib = a < 0.04 ? 1.2 : 1, fold = v > 0 ? 1 : 0.84, vein = Math.abs(((u * 7.5 - a * 2.4) % 1 + 1) % 1 - 0.5) < 0.07 ? 1.1 : 1;
      const k = clamp((0.54 + 0.34 * u) * fold * rib * vein * (1 - 0.16 * a * a * a), 0, 1);
      put(s, Math.round(cx) + x, Math.round(top + y), byte(k * (0.8 + 0.16 * hue)), byte(k), byte(k * (0.7 + 0.14 * (1 - hue))));
    }
  }
}
const TILES = [leafCluster, leafCluster, leafCluster, leafCluster, grassTuft, grassTuft, needleMass, needleMass, broadLeaf];

let atlas = null;
// The share of texels that pass the cut at full size: every smaller level keeps it.
const passing = (data, scale = 1) => {
  let n = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] * scale > 127.5) n++;
  return n / (data.length / 4);
};
// The mip chain of the atlas, by hand. A plain box filter thins a cut-out with distance: the
// average of leaves and gaps sinks below the cut and the crown loses its leaves. So every level
// scales its alpha until as much of it passes the cut as at full size.
function mipChain(data, width, height) {
  const levels = [{ data, width, height }], wanted = passing(data);
  let source = data, w = width, h = height;
  while (w > 1 || h > 1) {
    const nw = Math.max(1, w >> 1), nh = Math.max(1, h >> 1), next = new Uint8Array(nw * nh * 4);
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
        const i = (Math.min(h - 1, y * 2 + dy) * w + Math.min(w - 1, x * 2 + dx)) * 4;
        r += source[i]; g += source[i + 1]; b += source[i + 2]; a += source[i + 3];
      }
      const o = (y * nw + x) * 4;
      next[o] = r / 4; next[o + 1] = g / 4; next[o + 2] = b / 4; next[o + 3] = a / 4;
    }
    let lo = 0, hi = 8;
    for (let k = 0; k < 16; k++) { const mid = (lo + hi) / 2; if (passing(next, mid) < wanted) lo = mid; else hi = mid; }
    for (let i = 3; i < next.length; i += 4) next[i] = Math.min(255, next[i] * hi);
    levels.push({ data: next, width: nw, height: nh });
    source = next; w = nw; h = nh;
  }
  return levels;
}
function leafAtlas() {
  if (atlas) return atlas;
  const data = new Uint8Array(ATLAS_W * ATLAS_H * 4), s = { data, w: ATLAS_W, h: ATLAS_H, wrap: false };
  // Transparent texels carry the mean leaf tone, so filtered edges never darken.
  for (let i = 0; i < data.length; i += 4) { data[i] = 128; data[i + 1] = 150; data[i + 2] = 96; data[i + 3] = 0; }
  const rand = random(0x1eaf5);
  for (let t = 0; t < COLS * ROWS; t++) TILES[t](s, (t % COLS) * TILE, Math.floor(t / COLS) * TILE, rand);
  atlas = new THREE.DataTexture(data, ATLAS_W, ATLAS_H, THREE.RGBAFormat);
  atlas.mipmaps = mipChain(data, ATLAS_W, ATLAS_H); atlas.generateMipmaps = false;
  atlas.colorSpace = THREE.NoColorSpace; atlas.wrapS = atlas.wrapT = THREE.ClampToEdgeWrapping;
  atlas.magFilter = THREE.LinearFilter; atlas.minFilter = THREE.LinearMipmapLinearFilter;
  atlas.anisotropy = 4; atlas.needsUpdate = true;
  return atlas;
}
// The tile of the far leaves: an opaque patch of overlapping leaves for the solid lobes of the far
// level of detail. Opaque, so the renderer's own mip chain is enough. Up close it shows leaves;
// far away it averages out to one tone, which is what a mass of leaves looks like from there.
const FAR_SIZE = 256;
// The far tile repeats, so its uv starts at u = 1: that tells a far patch from a tile of the atlas.
const FAR_UV = [1, 0, 2, 1];
let far = null;
function farTile() {
  if (far) return far;
  const s = { data: new Uint8Array(FAR_SIZE * FAR_SIZE * 4), w: FAR_SIZE, h: FAR_SIZE, wrap: true }, rand = random(0xfa71e), leaves = [];
  for (let i = 0; i < s.data.length; i += 4) { s.data[i] = 66; s.data[i + 1] = 82; s.data[i + 2] = 52; s.data[i + 3] = 255; }
  for (let i = 0; i < 520; i++) {
    const len = FAR_SIZE * (0.085 + 0.05 * rand());
    leaves.push({ x: rand() * FAR_SIZE, y: rand() * FAR_SIZE, dir: rand() * TAU, len, wid: len * (0.4 + 0.14 * rand()), tone: 0.52 + 0.48 * rand(), hue: rand() });
  }
  leaves.sort((p, q) => p.tone - q.tone);
  for (const l of leaves) leaf(s, l);
  far = new THREE.DataTexture(s.data, FAR_SIZE, FAR_SIZE, THREE.RGBAFormat);
  far.colorSpace = THREE.NoColorSpace; far.wrapS = far.wrapT = THREE.RepeatWrapping;
  far.generateMipmaps = true; far.minFilter = THREE.LinearMipmapLinearFilter; far.magFilter = THREE.LinearFilter;
  far.anisotropy = 4; far.needsUpdate = true;
  return far;
}
// The uv rectangle of one tile: [u0, v0, u1, v1]; v grows with the row, so v1 is the tile's lower edge.
const tileUV = t => [((t % COLS) * TILE + UV_PAD) / ATLAS_W, (Math.floor(t / COLS) * TILE + UV_PAD) / ATLAS_H, ((t % COLS + 1) * TILE - UV_PAD) / ATLAS_W, (Math.floor(t / COLS + 1) * TILE - UV_PAD) / ATLAS_H];
const SOLID_UV = [0.5 / COLS, 0.5 / ROWS];   // the opaque heart of the first cluster

// ---------------------------------------------------------------------------------------------
// Geometry sheets
// ---------------------------------------------------------------------------------------------
const sheet = () => ({ positions: [], normals: [], colors: [], uvs: [], indices: [] });
function finish(out) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(out.positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(out.normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(out.colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(out.uvs, 2));
  geometry.setIndex(out.indices);
  geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  return geometry;
}
function vertex(out, x, y, z, nx, ny, nz, c) {
  out.positions.push(x, y, z); out.normals.push(nx, ny, nz); out.colors.push(c[0], c[1], c[2]); out.uvs.push(SOLID_UV[0], SOLID_UV[1]);
  return out.positions.length / 3 - 1;
}

// Smooth normals for the vertices from `base` on, from the faces they belong to.
function smooth(out, base) {
  const { positions, normals, indices } = out, count = positions.length / 3 - base;
  for (let v = 0; v < count; v++) { normals[(base + v) * 3] = 0; normals[(base + v) * 3 + 1] = 0; normals[(base + v) * 3 + 2] = 0; }
  for (let t = 0; t < indices.length; t += 3) {
    const ia = indices[t] * 3, ib = indices[t + 1] * 3, ic = indices[t + 2] * 3;
    const ax = positions[ia], ay = positions[ia + 1], az = positions[ia + 2];
    const e1x = positions[ib] - ax, e1y = positions[ib + 1] - ay, e1z = positions[ib + 2] - az;
    const e2x = positions[ic] - ax, e2y = positions[ic + 1] - ay, e2z = positions[ic + 2] - az;
    const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    for (const i of [ia, ib, ic]) { normals[i] += nx; normals[i + 1] += ny; normals[i + 2] += nz; }
  }
  for (let v = 0; v < count; v++) {
    const i = (base + v) * 3, x = normals[i], y = normals[i + 1], z = normals[i + 2], len = Math.hypot(x, y, z) || 1;
    normals[i] = x / len; normals[i + 1] = y / len; normals[i + 2] = z / len;
  }
}
// The canopy gradient in COLOR_0 for the vertices from `base` on.
function tint(out, base, shade) {
  const { positions, colors } = out;
  for (let i = base * 3; i < positions.length; i += 3) {
    const c = shade(positions[i], positions[i + 1], positions[i + 2]);
    colors[i] = c[0]; colors[i + 1] = c[1]; colors[i + 2] = c[2];
  }
}

// One wobbled ellipsoid. The wobble is per blob and deterministic, so no two lobes share an outline.
function blob(out, lobe, scale, rings, segs, lump, rand, shade) {
  const base = out.positions.length / 3, rows = [], phase = rand() * TAU;
  const rx = lobe.r.x * scale, ry = lobe.r.y * scale, rz = lobe.r.z * scale, zero = [0, 0, 0];
  for (let i = 0; i <= rings; i++) {
    const phi = Math.PI * i / rings, sp = Math.sin(phi), cp = Math.cos(phi);
    if (i === 0 || i === rings) { rows.push([vertex(out, lobe.c.x, lobe.c.y - cp * ry, lobe.c.z, 0, -cp, 0, zero)]); continue; }
    const row = [], twist = (i % 2) * Math.PI / segs;
    for (let j = 0; j < segs; j++) {
      const a = TAU * j / segs + twist;
      const bump = 1 + lump * (Math.sin(a * 3 + phase) * 0.6 + Math.sin(a * 5 - phase * 1.7) * 0.4) * (0.8 + 0.4 * Math.sin(phi * 4 + phase));
      row.push(vertex(out, lobe.c.x + rx * bump * sp * Math.cos(a), lobe.c.y - ry * cp * bump, lobe.c.z + rz * bump * sp * Math.sin(a), 0, 0, 0, zero));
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
  smooth(out, base); tint(out, base, shade);
}

// A far quad: four corners of its own, with a patch of the far tile (turned and mirrored at
// random) and either one normal or one per corner. The corners of a row that meet at a pole
// collapse into one, so that quad is a triangle.
function farQuad(out, corners, normal, shade, rand) {
  const [u0, v0, u1, v1] = FAR_UV, turn = Math.floor(rand() * 4), mirror = rand() < .5, ids = [];
  corners.forEach((p, i) => {
    let s = i > 1 ? 1 : -1, t = i === 1 || i === 2 ? 1 : -1;
    for (let k = 0; k < turn; k++) { const swap = s; s = -t; t = swap; }
    if (mirror) s = -s;
    const n = Array.isArray(normal) ? normal[i] : normal;
    ids.push(vertex(out, p.x, p.y, p.z, n.x, n.y, n.z, shade(p.x, p.y, p.z)));
    out.uvs[ids[ids.length - 1] * 2] = s > 0 ? u1 : u0; out.uvs[ids[ids.length - 1] * 2 + 1] = t > 0 ? v1 : v0;
  });
  if (corners[0].distanceToSquared(corners[3]) < 1e-10) out.indices.push(ids[0], ids[1], ids[2]);
  else if (corners[1].distanceToSquared(corners[2]) < 1e-10) out.indices.push(ids[0], ids[1], ids[3]);
  else out.indices.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
}

// One quad of a conifer skirt: the corners run lower left, upper left, upper right, lower right,
// so the tile's top edge lies on the upper side and its frayed lower edge on the rim. A row that
// meets at a point collapses into a triangle.
function skirtQuad(out, corners, normal, tile, mirror, shade) {
  const [u0, v0, u1, v1] = tileUV(tile), ids = [];
  corners.forEach((p, i) => {
    const right = i > 1, upper = i === 1 || i === 2;
    ids.push(vertex(out, p.x, p.y, p.z, normal.x, normal.y, normal.z, shade(p.x, p.y, p.z)));
    out.uvs[ids[ids.length - 1] * 2] = right !== mirror ? u1 : u0; out.uvs[ids[ids.length - 1] * 2 + 1] = upper ? v0 : v1;
  });
  if (corners[0].distanceToSquared(corners[3]) < 1e-10) out.indices.push(ids[0], ids[1], ids[2]);
  else if (corners[1].distanceToSquared(corners[2]) < 1e-10) out.indices.push(ids[0], ids[1], ids[3]);
  else out.indices.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
}

// A far lobe: the wobbled ellipsoid of `blob`, drawn as quads of its own so that every one can
// carry its own patch of leaves. The normals come from the ellipsoid itself, so the lobe is still
// lit as one soft volume and the patches do not show.
function leafyBlob(out, lobe, rings, segs, lump, rand, shade) {
  const phase = rand() * TAU;
  const at = (i, j) => {
    const phi = Math.PI * i / rings, sp = Math.sin(phi), cp = Math.cos(phi), a = TAU * j / segs + (i % 2) * Math.PI / segs;
    const pole = i === 0 || i === rings;
    const bump = pole ? 1 : 1 + lump * (Math.sin(a * 3 + phase) * 0.6 + Math.sin(a * 5 - phase * 1.7) * 0.4) * (0.8 + 0.4 * Math.sin(phi * 4 + phase));
    const d = V(sp * Math.cos(a), -cp, sp * Math.sin(a));
    return { p: V(lobe.c.x + lobe.r.x * bump * d.x, lobe.c.y + lobe.r.y * bump * d.y, lobe.c.z + lobe.r.z * bump * d.z), n: V(d.x / lobe.r.x, d.y / lobe.r.y, d.z / lobe.r.z).normalize() };
  };
  for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) {
    const q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
    farQuad(out, q.map(v => v.p), q.map(v => v.n), shade, rand);
  }
}

// One leaf card: a quad centred on p, spanned by the unit vectors r and u. The front face looks
// along r x u; `turn` rotates the atlas tile in quarter steps and `mirror` flips it, so no two
// cards show the same cluster.
function card(out, p, r, u, half, tile, turn, mirror, normal, shade) {
  const [u0, v0, u1, v1] = tileUV(tile), ids = [];
  for (const [a0, b0] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    let a = a0, b = b0;
    for (let k = 0; k < turn; k++) { const t = a; a = -b; b = t; }
    if (mirror) a = -a;
    const x = p.x + (r.x * a0 + u.x * b0) * half, y = p.y + (r.y * a0 + u.y * b0) * half, z = p.z + (r.z * a0 + u.z * b0) * half;
    const c = shade(x, y, z);
    ids.push(vertex(out, x, y, z, normal.x, normal.y, normal.z, c));
    out.uvs[ids[ids.length - 1] * 2] = a > 0 ? u1 : u0; out.uvs[ids[ids.length - 1] * 2 + 1] = b > 0 ? v1 : v0;
  }
  out.indices.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
}

// A vertical card standing on the ground (grass tufts): its bottom edge lies on `foot`, its width
// axis is r. The leaf material is double sided and turns the normal of a back face around, which
// would leave the far side of a blade in the dark. So the blade is drawn as two skins a hair
// apart, each facing its own side: whichever side the eye is on, the nearer skin is the front one
// and is lit from above.
function blade(out, foot, r, half, height, tile, normal, shade, both = true, solid = false) {
  const [u0, v0, u1, v1] = tileUV(tile), gap = (half + height) * .012, fx = -r.z * gap, fz = r.x * gap;
  for (const side of both ? [1, -1] : [1]) {
    const ids = [];
    for (const [a, b] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
      const w = half * (b ? 0.86 : 1), x = foot.x + r.x * a * w + fx * side, y = foot.y + height * b, z = foot.z + r.z * a * w + fz * side;
      ids.push(vertex(out, x, y, z, normal.x, normal.y, normal.z, shade(x, y, z, b)));
      if (solid) continue;   // a stem is one opaque texel from root to tip
      out.uvs[ids[ids.length - 1] * 2] = a > 0 ? u1 : u0; out.uvs[ids[ids.length - 1] * 2 + 1] = b ? v0 : v1;
    }
    if (side > 0) out.indices.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
    else out.indices.push(ids[0], ids[2], ids[1], ids[0], ids[3], ids[2]);
  }
}

// A flower stem: a thin three-sided prism from the soil up to the blossom, lit as a round stalk.
function stalk(out, foot, rise, width, angle, shade) {
  const rows = [[], []];
  for (let j = 0; j < 3; j++) {
    const a = angle + j * TAU / 3, nx = Math.cos(a), nz = Math.sin(a);
    for (const b of [0, 1]) {
      const k = b ? .34 : .5, x = foot.x + nx * width * k, y = foot.y + rise * b, z = foot.z + nz * width * k;
      rows[b].push(vertex(out, x, y, z, nx * .8, .6, nz * .8, shade(x, y, z, b - .5)));
    }
  }
  for (let j = 0; j < 3; j++) {
    const k = (j + 1) % 3;
    out.indices.push(rows[0][j], rows[1][k], rows[0][k], rows[0][j], rows[1][j], rows[1][k]);
  }
}

// ---------------------------------------------------------------------------------------------
// Designs
// ---------------------------------------------------------------------------------------------
// Lobes in the crown's own frame: the centre as a share of the envelope's half extents, then the
// radii as a share of the same half extents. Centre plus radius never exceeds one, so every lobe
// stays inside the envelope the kit authored.
const ROUND = [
  [0.04, 0.40, -0.02, 0.50, 0.50, 0.50],
  [0.46, 0.06, 0.10, 0.46, 0.52, 0.46],
  [-0.44, 0.02, 0.20, 0.48, 0.54, 0.46],
  [-0.08, 0.08, -0.46, 0.48, 0.50, 0.46],
  [0.12, -0.04, 0.48, 0.44, 0.52, 0.44],
  [0.30, -0.44, -0.20, 0.40, 0.38, 0.40],
  [-0.32, -0.42, -0.06, 0.40, 0.40, 0.42],
  [0.00, -0.46, 0.30, 0.42, 0.36, 0.40],
];
const COLUMN = [
  [0.00, -0.62, 0.02, 0.70, 0.30, 0.70],
  [0.12, -0.24, -0.08, 0.80, 0.30, 0.80],
  [-0.10, 0.12, 0.10, 0.82, 0.30, 0.82],
  [0.08, 0.46, -0.06, 0.72, 0.28, 0.72],
  [0.00, 0.76, 0.02, 0.50, 0.22, 0.50],
];
// Planted beds: [x, z, rx, ry, rz]. The mounds stand on the soil, so their height follows the ground.
const BED = [
  [-0.70, 0.20, 0.26, 0.86, 0.56],
  [-0.22, -0.24, 0.28, 0.88, 0.60],
  [0.26, 0.26, 0.26, 0.82, 0.54],
  [0.72, -0.16, 0.26, 0.86, 0.58],
];
const PLANTER = [
  [-0.62, 0.10, 0.34, 0.84, 0.66],
  [0.02, -0.12, 0.36, 0.86, 0.70],
  [0.64, 0.14, 0.34, 0.80, 0.64],
];

// One entry per design with a soft part.
//   part      the kit's node name that carries the leaves
//   seed      a fixed seed: the same design grows the same tree on every machine and every reload
//   tris      the triangles the kit spends on its leaf mesh at each level of detail: the budget
//   fill      the share of what is left after hearts, grass and stems that goes into leaf cards
//   lobes     the lobe table; far: the lobes LOD 2 keeps (as solid blobs)
//   limbs     the lobes a limb leads into; reach: how far out and how far below the lobe's centre
//   card      the card half-size relative to the narrower half extent of the envelope
//   tilt      how far a card may lean away from the lobe's surface
//   lum       the canopy gradient: heart, rise with height, rim towards the skin
//   lift      the brightness difference between a card's upper and lower edge
//   floor     the foliage sits on the ground inside the envelope (a bed, a planter) instead of
//             filling its height (a tree crown); floorAt: the soil's share of the envelope's height
//   grass     the ornamental tufts along the long edges of a bed
//   blossoms  the kit's blossoms are rebuilt as cups; petal: their reach relative to the kit's,
//             jitter: how far a blossom may stray from its place, both relative to the kit's blossom;
//             rise: how high a blossom's foot stands above the soil, in petal radii (default: it
//             sits on the soil)
//   stem      the stem width relative to the narrower half extent
export const DESIGNS = Object.freeze({
  'tree-round': { part: 'crown', seed: 0x2f19a7, tree: true, tris: [1212, 384, 120], fill: .94, lobes: ROUND, far: [0, 1, 2, 3, 4], limbs: [5, 6, 7, 4], reach: [0, .3], from: .56,
    card: .215, tilt: .9, lum: [.34, .4, .3], lift: .12 },
  'tree-column': { part: 'crown', seed: 0x6c53d1, tree: true, tris: [888, 288, 72], fill: .94, lobes: COLUMN, far: [0, 2, 4], limbs: [0, 1, 2], reach: [.5, .25], from: .7,
    card: .26, tilt: .9, lum: [.34, .4, .3], lift: .12 },
  'flower-bed': { part: 'foliage', seed: 0x1b7d33, tris: [696, 316, 96], fill: .94, lobes: BED, far: [0, 1, 2, 3], floor: true, floorAt: .16, grass: [12, 8, 0], blossoms: true, petal: 1.5, jitter: .4, stem: .022,
    card: .5, tilt: .8, lum: [.42, .46, .16], lift: .1 },
  'planter': { part: 'foliage', seed: 0x4c2e91, tris: [704, 288, 96], fill: .94, lobes: PLANTER, far: [0, 1, 2], floor: true, floorAt: .16, blossoms: true, petal: .9, rise: 1.2, jitter: 1, stem: .02,
    card: .4, tilt: .8, lum: [.42, .46, .16], lift: .1 },
});
export const FOLIAGE = Object.freeze(Object.keys(DESIGNS));
export const isFoliage = id => Object.prototype.hasOwnProperty.call(DESIGNS, id);

// The heart of a lobe at each level of detail: [rings, segs, scale, wobble]. At LOD 2 the hearts
// are the crown: no cards are drawn and every kept lobe is one lumpy blob.
const HEART = [{ rings: 3, segs: 6, scale: .62, lump: .05 }, { rings: 2, segs: 5, scale: .66, lump: .05 }, { rings: 3, segs: 6, scale: 1, lump: .11 }];
const HEART_TRIS = [24, 10, 24];
// Fewer cards at a lower level of detail, so they grow to keep the crown's shape.
const CARD_GROWTH = [1, 1.3, 1];
// How far the cards on top of a tree's lobe tip outwards, in radians at the very top: a crown whose
// top cards all lie flat reads as a lid when it is seen from below. At about fifty degrees a card
// still shows its leaves from above and from below.
const TOP_TIP = .45;
// At LOD 2 the lobes are solid and carry patches of leaves instead of the atlas: this tone stands
// in for the leaf cards' own, so a tree does not change colour when the far set takes over.
const FAR_TONE = 1.1;
const BLOSSOM = new Set(['city.warm', 'city.cyan', 'city.jade', 'city.ivory']);

function layout(spec, centre, half, ground) {
  return spec.lobes.map(l => {
    if (!spec.floor) return { c: V(centre.x + l[0] * half.x, centre.y + l[1] * half.y, centre.z + l[2] * half.z), r: V(l[3] * half.x, l[4] * half.y, l[5] * half.z) };
    const y0 = (ground - centre.y) / half.y, ry = Math.min(l[3], (1 - y0) / 2);
    return { c: V(centre.x + l[0] * half.x, ground + ry * half.y, centre.z + l[1] * half.z), r: V(l[2] * half.x, ry * half.y, l[4] * half.z) };
  });
}
const surface = r => r.x * r.y + r.y * r.z + r.z * r.x;

// How many leaf cards the budget allows once hearts, grass and stems are paid for.
function cardBudget(spec, level, hearts, stalks) {
  if (level > 1) return 0;
  const grass = (spec.grass?.[level] || 0) * 8, stemTris = stalks * (level === 0 ? 6 : 2);
  return Math.max(0, Math.floor((spec.tris[level] - hearts * HEART_TRIS[level] - grass - stemTris) / 2 * spec.fill));
}

// A point on the skin of a lobe is buried when it lies deep inside another lobe or deep inside
// the crown: a card there would never be seen.
function buried(p, lobes, own, spec, centre, half) {
  for (let j = 0; j < lobes.length; j++) {
    if (j === own) continue;
    const l = lobes[j];
    if (Math.hypot((p.x - l.c.x) / l.r.x, (p.y - l.c.y) / l.r.y, (p.z - l.c.z) / l.r.z) < 0.8) return true;
  }
  return !spec.floor && Math.hypot((p.x - centre.x) / half.x, (p.y - centre.y) / half.y, (p.z - centre.z) / half.z) < 0.5;
}
function fits(p, r, u, half, box, floor) {
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    const x = p.x + (r.x * a + u.x * b) * half, y = p.y + (r.y * a + u.y * b) * half, z = p.z + (r.z * a + u.z * b) * half;
    if (x < box.min.x || x > box.max.x || y < box.min.y || y > box.max.y || z < box.min.z || z > box.max.z || y < floor) return false;
  }
  return true;
}

// Ornamental grass: crossed cards with a tuft of blades along the long edges of a flower bed. The
// kit's bed carries the blades in the same leaf mesh as the shrubs, so a rebuilt bed grows them again.
function grass(out, rand, box, ground, count, shade) {
  const size = box.getSize(V()), long = size.x >= size.z ? 'x' : 'z', short = long === 'x' ? 'z' : 'x';
  const longMin = box.min[long], longMax = box.max[long], shortMin = box.min[short], shortMax = box.max[short];
  const margin = (longMax - longMin) * .06, row = (shortMax - shortMin) * .2, tall = box.max.y - ground;
  // The room a blade has: the distance to the nearest edge of the envelope and how much of the
  // blade's width points at it. Both skins of a blade count, so a hair of their gap is kept too.
  const reach = (foot, r) => {
    let near = Infinity, wide = 0;
    for (const axis of ['x', 'z']) {
      near = Math.min(near, box.max[axis] - foot[axis], foot[axis] - box.min[axis]);
      wide = Math.max(wide, Math.abs(r[axis]));
    }
    return { near, wide };
  };
  for (let i = 0; i < count; i++) {
    const along = longMin + margin + (longMax - longMin - 2 * margin) * ((i + .5) / count) + (rand() - .5) * (longMax - longMin) * .03;
    const across = (i % 2 ? shortMax - row : shortMin + row) + (rand() - .5) * (shortMax - shortMin) * .1;
    const foot = V(), turn = rand() * Math.PI, tone = .86 + .24 * rand();
    foot[long] = along; foot[short] = across; foot.y = ground;
    for (let k = 0; k < 2; k++) {
      const angle = turn + k * Math.PI / 2 + (rand() - .5) * .5, r = V(Math.cos(angle), 0, Math.sin(angle));
      const normal = V(r.z * .25, 1, -r.x * .25).normalize();
      const height = tall * (.62 + .3 * rand()), { near, wide } = reach(foot, r);
      const half = Math.min(tall * .42 * (.8 + .4 * rand()), (near - height * .012) / (wide + .012));
      if (half < tall * .12) continue;   // no room left for a tuft here
      blade(out, foot, r, half, height, LEAF_TILES + (rand() < .5 ? 0 : 1), normal, (x, y, z) => shade(x, y, z, 0, tone));
    }
  }
}

// The canopy of one design at one level of detail, filling the envelope of the authored crown.
//
// Every lobe gets a dark heart and leaf cards on its skin. The cards hang inside the envelope the
// kit gave the crown and are shrunk until they fit, so a rebuilt crown never grows past the crown
// it replaces: the tree keeps the size the asset pipeline gave it.
export function canopyGeometry(design, lod, box, extra = {}) {
  const spec = DESIGNS[design];
  if (!spec) throw Error('Unknown foliage design: ' + design);
  const level = clamp(lod | 0, 0, 2), heart = HEART[level];
  const rand = random((spec.seed + level * 0x9e37) >>> 0);
  const centre = box.getCenter(V()), size = box.getSize(V()), half = V(size.x / 2, size.y / 2, size.z / 2);
  const ground = spec.floor ? (extra.ground ?? box.min.y + size.y * spec.floorAt) : box.min.y;
  const lobes = layout(spec, centre, half, ground), out = sheet();
  const bottom = spec.floor ? ground : box.min.y, height = Math.max(1e-6, box.max.y - bottom);
  const shade = (x, y, z, lift = 0, tone = 1) => {
    const h = clamp((y - bottom) / height, 0, 1);
    const rad = clamp(Math.hypot((x - centre.x) / half.x, (y - centre.y) / half.y, (z - centre.z) / half.z), 0, 1.15);
    const lum = clamp((spec.lum[0] + spec.lum[1] * h + spec.lum[2] * rad * rad) * tone * (1 + spec.lift * lift), 0.2, 1.3);
    // The lit crown is a touch warmer than the shaded heart; leaves are not one flat green.
    const warm = 0.16 * h * (1 - 0.5 * rad);
    return [clamp(lum * (0.94 + warm), 0.22, 1.3), clamp(lum * 1.02, 0.22, 1.3), clamp(lum * (0.86 - warm * 0.8), 0.22, 1.3)];
  };

  // The hearts: the mass of the crown. At LOD 2 they are the whole crown and show leaves.
  const kept = level > 1 ? spec.far.map(i => lobes[i]) : lobes;
  for (const lobe of kept) {
    if (level > 1) leafyBlob(out, lobe, heart.rings, heart.segs, heart.lump, rand, (x, y, z) => shade(x, y, z, 0, FAR_TONE));
    else blob(out, lobe, heart.scale, heart.rings, heart.segs, heart.lump, rand, (x, y, z) => shade(x, y, z, 0, .62));
  }

  // A stem under every blossom that stands clear of the foliage; a blossom that already sits in
  // the leaves needs none. Near the eye a stem is a thin prism, further away one flat card.
  const width = spec.stem ? spec.stem * Math.min(half.x, half.z) : 0;
  const stalks = (extra.stems || []).filter(s => s.y - ground > width * 4);
  for (const s of stalks) {
    const foot = V(s.x, ground, s.z), rise = s.y - ground, angle = random(hash(s.x, s.y, s.z))() * TAU;
    if (level === 0) stalk(out, foot, rise, width, angle, (x, y, z, b) => shade(x, y, z, b, .9));
    else {
      const r = V(Math.cos(angle), 0, Math.sin(angle));
      blade(out, foot, r, width * .5, rise, 0, V(-r.z, 0, r.x), (x, y, z, b) => shade(x, y, z, b - .5, .9), false, true);
    }
  }
  if (spec.grass?.[level]) grass(out, rand, box, ground, spec.grass[level], shade);

  const cards = cardBudget(spec, level, kept.length, stalks.length);
  const cardSize = spec.card * Math.min(half.x, half.z) * CARD_GROWTH[level];
  const areas = lobes.map(l => surface(l.r)), total = areas.reduce((a, b) => a + b, 0);
  const margin = V(size.x * .004, size.y * .004, size.z * .004), inner = box.clone().expandByVector(margin.negate());
  for (let made = 0, attempt = 0; made < cards && attempt < cards * 24; attempt++) {
    let pick = rand() * total, li = 0;
    while (li < lobes.length - 1 && pick > areas[li]) pick -= areas[li++];
    const lobe = lobes[li];
    const u = rand() * 2 - 1, a = rand() * TAU, s = Math.sqrt(Math.max(0, 1 - u * u)), dir = V(s * Math.cos(a), u, s * Math.sin(a));
    // The underside of a crown and the foot of a shrub carry fewer leaves.
    if (spec.floor ? dir.y < -0.15 : dir.y < -0.5 && rand() < .55) continue;
    const depth = rand() < .8 ? 1 : .68 + .26 * rand();
    const p = V(lobe.c.x + dir.x * lobe.r.x * depth, lobe.c.y + dir.y * lobe.r.y * depth, lobe.c.z + dir.z * lobe.r.z * depth);
    if (buried(p, lobes, li, spec, centre, half)) continue;
    // The card leans away from the lobe's surface; its own axes are spun at random. On top of a
    // lobe it tips outwards as well: cards that all lie flat up there read as a lid of streaks
    // when the crown is seen from below, which is how a street tree is mostly seen.
    const outward = V(dir.x / lobe.r.x, dir.y / lobe.r.y, dir.z / lobe.r.z).normalize();
    const around = V(rand() - .5, rand() - .5, rand() - .5);
    around.addScaledVector(outward, -around.dot(outward)).normalize();
    const top = Math.max(0, outward.y);
    if (top > 0) {
      // The way out of the crown, in the lobe's surface: the card tips towards it.
      const side = V(outward.x, 0, outward.z);
      side.addScaledVector(outward, -side.dot(outward));
      if (side.lengthSq() > 1e-6) around.lerp(side.normalize(), Math.min(1, top * 1.5)).normalize();
    }
    const lean = spec.tilt * rand() + top * TOP_TIP;
    const face = outward.clone().multiplyScalar(Math.cos(lean)).addScaledVector(around, Math.sin(lean)).add(V(0, .12, 0)).normalize();
    const ref = Math.abs(face.y) > .92 ? V(1, 0, 0) : V(0, 1, 0);
    const r0 = V().crossVectors(ref, face).normalize(), u0 = V().crossVectors(face, r0);
    const spin = rand() * TAU, cs = Math.cos(spin), sn = Math.sin(spin);
    const r = r0.clone().multiplyScalar(cs).addScaledVector(u0, sn), up = u0.clone().multiplyScalar(cs).addScaledVector(r0, -sn);
    const tone = .84 + .3 * rand(), turn = Math.floor(rand() * 4), mirror = rand() < .5, tile = Math.floor(rand() * LEAF_TILES);
    let h = cardSize * (.78 + .5 * rand()), ok = false;
    for (let step = 0; step < 7 && !ok; step++) { ok = fits(p, r, up, h, inner, spec.floor ? ground : -Infinity); if (!ok) { h *= .86; p.lerp(lobe.c, .07); } }
    if (!ok || h < cardSize * .3) continue;
    // The card is lit as part of the lobe and the crown, not as a quad of its own.
    const crown = spec.floor ? V((p.x - centre.x) / half.x, .8, (p.z - centre.z) / half.z).normalize()
      : V((p.x - centre.x) / (half.x * half.x), (p.y - centre.y) / (half.y * half.y), (p.z - centre.z) / (half.z * half.z)).normalize();
    const normal = outward.clone().multiplyScalar(.6).addScaledVector(crown, .3).addScaledVector(face, .1).add(V(0, .12, 0)).normalize();
    card(out, p, r, up, h, tile, turn, mirror, normal, (x, y, z) => shade(x, y, z, clamp(((x - p.x) * up.x + (y - p.y) * up.y + (z - p.z) * up.z) / h, -1, 1), tone));
    // For the tools that check the shape of a crown: where the card sits, how large it is and
    // which way it faces. Nothing in the app asks for this.
    if (extra.cards) extra.cards.push({ c: p.clone(), n: face.clone(), h });
    made++;
  }
  return finish(out);
}

// ---------------------------------------------------------------------------------------------
// Trunks
// ---------------------------------------------------------------------------------------------
// A tree's trunk and limbs in the trunk mesh's own space: a lathe with a root flare and a real
// taper, and one limb per lobe, bent upward and ending in the lobe's heart.
//   axis     the foot of the trunk (x, z) and its base y, all in the mesh's space
//   unit     the mesh's units per metre
//   top      the height the trunk reaches (the heart of the crown)
//   r0       the trunk's radius at breast height
//   limbs    [{ to: Vector3, at: fraction of the clear trunk }]
function trunkGeometry(level, axis, unit, top, r0, limbs) {
  const out = sheet(), base = axis.y, [segs, heights] = [[8, [0, .1, .34, 1.1, 2.4]], [6, [0, .12, .5, 2.2]], [4, [0, .3]]][level];
  const span = top - base, rings = heights.map(h => Math.min(h, span / unit - .05)).concat(span / unit);
  const radius = h => r0 * (h < .4 ? 1 + .42 * Math.exp(-h / .11) : h < 2.4 ? 1.06 - .15 * h : .7 - .4 * (h - 2.4) / Math.max(.1, span / unit - 2.4));
  const grey = v => [v, v, v], rows = [];
  for (let i = 0; i < rings.length; i++) {
    const h = rings[i], y = base + h * unit, row = [], shade = .22 + .16 * clamp(h / 2.5, 0, 1) - (h < .15 ? .05 : 0);
    for (let j = 0; j < segs; j++) {
      const a = TAU * j / segs + (i % 2) * Math.PI / segs;
      row.push(vertex(out, axis.x + Math.cos(a) * radius(h) * unit, y, axis.z + Math.sin(a) * radius(h) * unit, 0, 0, 0, grey(shade)));
    }
    rows.push(row);
  }
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < segs; j++) {
    const k = (j + 1) % segs;
    out.indices.push(rows[i][j], rows[i + 1][j], rows[i + 1][k], rows[i][j], rows[i + 1][k], rows[i][k]);
  }
  smooth(out, 0);
  // The limbs: a three-sided tube along a quadratic curve that leaves the trunk upward.
  const bands = [3, 2, 0][level];
  for (const limb of limbs) {
    if (!bands) continue;
    const start = V(axis.x, base + limb.at * span, axis.z), to = limb.to, first = out.positions.length / 3;
    const reach = V(to.x - start.x, 0, to.z - start.z), control = start.clone().addScaledVector(reach, .22).add(V(0, (to.y - start.y) * .62, 0));
    const rows2 = [];
    for (let i = 0; i <= bands; i++) {
      const t = i / bands, a = start.clone().lerp(control, t), b = control.clone().lerp(to, t), p = a.clone().lerp(b, t);
      const tangent = b.clone().sub(a).normalize(), side = V().crossVectors(tangent, Math.abs(tangent.y) > .95 ? V(1, 0, 0) : V(0, 1, 0)).normalize(), up = V().crossVectors(side, tangent);
      const r = r0 * unit * (.34 - .22 * t), row = [];
      for (let j = 0; j < 3; j++) {
        const ang = TAU * j / 3 + i * .5;
        row.push(vertex(out, p.x + (side.x * Math.cos(ang) + up.x * Math.sin(ang)) * r, p.y + (side.y * Math.cos(ang) + up.y * Math.sin(ang)) * r, p.z + (side.z * Math.cos(ang) + up.z * Math.sin(ang)) * r, 0, 0, 0, grey(.3)));
      }
      rows2.push(row);
    }
    for (let i = 0; i < bands; i++) for (let j = 0; j < 3; j++) {
      const k = (j + 1) % 3;
      out.indices.push(rows2[i][j], rows2[i + 1][j], rows2[i + 1][k], rows2[i][j], rows2[i + 1][k], rows2[i][k]);
    }
    smooth(out, first);
  }
  return finish(out);
}

// ---------------------------------------------------------------------------------------------
// Blossoms
// ---------------------------------------------------------------------------------------------
// The connected components of an indexed geometry, as lists of vertex indices.
function components(geometry) {
  const index = geometry.getIndex(), count = geometry.getAttribute('position').count, parent = new Int32Array(count);
  for (let i = 0; i < count; i++) parent[i] = i;
  const find = i => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  for (let i = 0; i < index.count; i += 3) { const a = find(index.getX(i)); parent[find(index.getX(i + 1))] = a; parent[find(index.getX(i + 2))] = a; }
  const groups = new Map();
  for (let i = 0; i < count; i++) { const root = find(i); if (!groups.has(root)) groups.set(root, []); groups.get(root).push(i); }
  return [...groups.values()];
}
function centroid(geometry, group) {
  const pos = geometry.getAttribute('position'), col = geometry.getAttribute('color'), c = V();
  let tone = 0;
  for (const i of group) { c.x += pos.getX(i); c.y += pos.getY(i); c.z += pos.getZ(i); tone += col ? col.getX(i) : 1; }
  c.multiplyScalar(1 / group.length);
  let reach = 0;
  for (const i of group) reach = Math.max(reach, Math.hypot(pos.getX(i) - c.x, pos.getY(i) - c.y, pos.getZ(i) - c.z));
  return { c, reach, tone: tone / group.length };
}

// One blossom of the kit becomes a cup of six petals around a bright heart, in the mesh's own
// space, at the place and in the colour of the blossom it replaces. A cup reads as a flower from
// the side as well as from above; a flat rosette only reads from above. `floor` is the soil in the
// mesh's own units: a blossom that hovers just above it sits down on it, or stands on a stem where
// the design gives its flowers a rise. Returns the geometry and the place of every blossom, which
// is where its stem grows.
function blossomGeometry(kit, spec, floor) {
  const out = sheet(), places = [], groups = components(kit);
  // As much detail as the kit spent on one blossom: 24 triangles near the eye, 18 further away.
  const fine = kit.index.count / 3 / groups.length >= 24;
  for (const group of groups) {
    const { c, reach, tone } = centroid(kit, group), rand = random(hash(c.x, c.y, c.z)), R = reach * spec.petal;
    // The kit plants its blossoms on a grid; a flower bed is not one.
    c.x += (rand() - .5) * 2 * spec.jitter * reach; c.z += (rand() - .5) * 2 * spec.jitter * reach;
    // A blossom that hovers just above the soil sits down on it; where the design gives its flowers
    // a rise, they stand on a stem at least that high.
    if (floor !== undefined) c.y = spec.rise ? Math.max(c.y, floor + R * spec.rise) : (c.y - floor < R * 1.2 ? floor + R * .02 : c.y);
    places.push(c.clone());
    const axis = V((rand() - .5) * .5, 1, (rand() - .5) * .5).normalize();
    const e1 = V().crossVectors(axis, V(1, 0, 0)).normalize(), e2 = V().crossVectors(axis, e1), spin = rand() * TAU;
    // A point of the cup: `along` and `across` in the petal's own frame, `up` along the axis.
    const at = (d, s, along, across, up) => V(c.x + (d.x * along + s.x * across + axis.x * up) * R, c.y + (d.y * along + s.y * across + axis.y * up) * R, c.z + (d.z * along + s.z * across + axis.z * up) * R);
    const shade = k => { const v = Math.min(1, tone * k); return [v, v, v]; };
    for (let k = 0; k < 6; k++) {
      const a = spin + k * TAU / 6, d = e1.clone().multiplyScalar(Math.cos(a)).addScaledVector(e2, Math.sin(a)), s = V().crossVectors(axis, d);
      // The petals face outwards and a little down at the foot, outwards at the shoulder and
      // upwards at the tip, where they curve back in.
      const nb = d.clone().multiplyScalar(.75).addScaledVector(axis, -.66).normalize(), ns = d.clone().multiplyScalar(.98).addScaledVector(axis, .2).normalize();
      const nt = d.clone().multiplyScalar(.9).addScaledVector(axis, .44).normalize();
      const bl = at(d, s, .16, -.13, 0), br = at(d, s, .16, .13, 0), sl = at(d, s, .6, -.34, .46), sr = at(d, s, .6, .34, .46), tip = at(d, s, .46, 0, .9);
      const ibl = vertex(out, bl.x, bl.y, bl.z, nb.x, nb.y, nb.z, shade(.55)), ibr = vertex(out, br.x, br.y, br.z, nb.x, nb.y, nb.z, shade(.55));
      const isl = vertex(out, sl.x, sl.y, sl.z, ns.x, ns.y, ns.z, shade(.95)), isr = vertex(out, sr.x, sr.y, sr.z, ns.x, ns.y, ns.z, shade(.95));
      out.indices.push(ibl, ibr, isr, ibl, isr, isl);
      if (!fine) continue;
      const it = vertex(out, tip.x, tip.y, tip.z, nt.x, nt.y, nt.z, shade(1.3));
      out.indices.push(isl, isr, it);
    }
    const top = c.clone().addScaledVector(axis, R * .06), heart = vertex(out, top.x, top.y, top.z, axis.x, axis.y, axis.z, [1, 1, 1]), ring = [];
    for (let k = 0; k < 6; k++) {
      const a = spin + k * TAU / 6, p = top.clone().addScaledVector(e1, Math.cos(a) * R * .2).addScaledVector(e2, Math.sin(a) * R * .2);
      ring.push(vertex(out, p.x, p.y, p.z, axis.x, axis.y, axis.z, [1, 1, 1]));
    }
    for (let k = 0; k < 6; k++) out.indices.push(heart, ring[k], ring[(k + 1) % 6]);
  }
  const geometry = finish(out);
  // The kit's blossoms are light fixtures (seed 2): they follow the day and night as a whole.
  geometry.setAttribute('swSeed', new THREE.BufferAttribute(new Float32Array(out.positions.length / 3).fill(2), 1));
  return { geometry, places };
}

// ---------------------------------------------------------------------------------------------
// The plants of kit v2
// ---------------------------------------------------------------------------------------------
// Two designs of the older kit are plants too, and they are drawn by sysworld-experience.js
// instead of the instanced sets of sysworld-scene.js: the conifers of the five gardens and the
// big-leaved plants of the glass garden. They are rebuilt in place from the kit's own leaf mesh.
// The connected components of that mesh are the pieces of the plants, so the renderer grows what
// the kit authored, wherever the kit put it; a kit that does not look as expected is left exactly
// as it is.
//   kind   conifer | stalk
//   seed   a fixed seed: the same design grows the same plants on every machine and every reload
//   tris   the triangles the kit spends on its leaf mesh at each level of detail: the budget
//   far    the far level is solid and takes the far leaf instead of the atlas
export const PLANTS = Object.freeze({
  garden: { kind: 'conifer', seed: 0x51c0de, tris: [252, 252, 252], far: true },
  'glass-garden': { kind: 'stalk', seed: 0x9a17b3, tris: [72, 72, 36] },
});
export const isPlant = id => Object.prototype.hasOwnProperty.call(PLANTS, id);

// The pieces of a kit's leaf mesh: one connected component each, with the box it fills.
function pieces(kit) {
  if (!kit.getIndex()) return null;
  const pos = kit.getAttribute('position'), v = V();
  return components(kit).map(members => {
    const box = new THREE.Box3();
    for (const i of members) box.expandByPoint(v.fromBufferAttribute(pos, i));
    return { members, box };
  });
}

// The conifers of a garden: pieces whose footprints (x, z) overlap are the tiers of one tree.
function conifers(kit) {
  const parts = pieces(kit);
  if (!parts) return null;
  const owner = parts.map((_, i) => i), find = i => { while (owner[i] !== i) { owner[i] = owner[owner[i]]; i = owner[i]; } return i; };
  for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
    const a = parts[i].box, b = parts[j].box;
    if (a.min.x <= b.max.x && b.min.x <= a.max.x && a.min.z <= b.max.z && b.min.z <= a.max.z) owner[find(j)] = find(i);
  }
  const trees = new Map();
  for (let i = 0; i < parts.length; i++) {
    const root = find(i);
    if (!trees.has(root)) trees.set(root, new THREE.Box3());
    trees.get(root).union(parts[i].box);
  }
  const out = [];
  for (const box of trees.values()) {
    const size = box.getSize(V());
    // A conifer stands on a round footprint and is taller than it is wide; anything else is not one.
    if (Math.abs(size.x - size.z) > size.x * .25 || size.y < size.x * .8) return null;
    out.push({ x: (box.min.x + box.max.x) / 2, z: (box.min.z + box.max.z) / 2, r: (size.x + size.z) / 4, y0: box.min.y, y1: box.max.y });
  }
  return out.length ? out : null;
}

// The big-leaved plants of the glass garden: every piece is a leaf whose root edge stands on the
// stalk (the two vertices that share a place), and the leaves of one stalk grow from the same place.
function stalks(kit) {
  const parts = pieces(kit);
  if (!parts) return null;
  const pos = kit.getAttribute('position'), plants = new Map(), mid = (a, b, get) => (get(a) + get(b)) / 2;
  for (const { members } of parts) {
    let root = null;
    for (const i of members) for (const j of members) {
      if (i < j && Math.abs(pos.getX(i) - pos.getX(j)) < 1e-4 && Math.abs(pos.getZ(i) - pos.getZ(j)) < 1e-4) root = [i, j];
    }
    const tip = root && members.filter(i => !root.includes(i));
    if (!tip || tip.length !== 2) return null;
    const x = mid(root[0], root[1], i => pos.getX(i)), y = mid(root[0], root[1], i => pos.getY(i)), z = mid(root[0], root[1], i => pos.getZ(i));
    const fx = mid(tip[0], tip[1], i => pos.getX(i)), fy = mid(tip[0], tip[1], i => pos.getY(i)), fz = mid(tip[0], tip[1], i => pos.getZ(i));
    const key = Math.round(x * 100) + ':' + Math.round(z * 100);
    if (!plants.has(key)) plants.set(key, { x, z, leaves: [] });
    plants.get(key).leaves.push({ y, angle: Math.atan2(fz - z, fx - x), reach: Math.hypot(fx - x, fz - z), rise: fy - y });
  }
  const out = [...plants.values()];
  for (const plant of out) plant.leaves.sort((p, q) => p.y - q.y);
  return out.length ? out : null;
}

// The plants of a kit's leaf mesh, by its pieces: [{x, z, r, y0, y1}] for the conifers,
// [{x, z, leaves: [{y, angle, reach, rise}]}] for the stalks, or null when the mesh is not one.
export const plantLayout = (kind, kit) => (kind === 'conifer' ? conifers : stalks)(kit);

// One conifer inside the envelope of its kit tiers: skirts of needles, each a ring of cards that
// hangs from the tier above it and frays into single needles at its rim. Far away the same skirts
// carry the opaque tile of the far leaves instead.
function conifer(out, tree, level, rand) {
  const H = tree.y1 - tree.y0, R = tree.r;
  // The outline: widest at the foot, a little narrower than a straight cone.
  const profile = t => R * (0.14 + 0.86 * Math.pow(1 - t, 1.15));
  const shade = (x, y, z, tone = 1) => {
    const h = clamp((y - tree.y0) / H, 0, 1), reach = clamp(Math.hypot(x - tree.x, z - tree.z) / R, 0, 1);
    // A conifer is a darker, bluer green than a street tree, and its tips are the lightest part.
    const lum = clamp((0.42 + 0.34 * h + 0.3 * reach) * tone, 0.2, 1.3);
    return [lum * 0.78, lum * 0.98, lum * 0.9];
  };
  const tiers = [6, 4, 4][level], segs = 6, span = 0.9 / tiers, overlap = 0.05, waist = 0.85, spin = rand() * TAU;
  let foot = null, footT = 0;
  for (let k = 0; k < tiers; k++) {
    const t0 = 0.05 + span * k, t1 = Math.min(1, t0 + span + overlap), top = k === tiers - 1;
    // The lower edge of a skirt is a zigzag, turned against the tier below it, so the outline reads
    // as boughs. Every tier shares the tree's six corners, so the shade under a skirt is an even band.
    const ring = (t, r, dip) => {
      const row = [];
      for (let j = 0; j < segs; j++) {
        const a = spin + TAU * j / segs;
        row.push(V(tree.x + Math.cos(a) * r, tree.y0 + H * t - ((j + k) % 2 ? dip : 0), tree.z + Math.sin(a) * r));
      }
      return row;
    };
    const lower = ring(t0, profile(t0), H * 0.04), upper = ring(t1, top ? 0 : profile(t1) * waist, 0);
    // A card leans with its skirt: its normal stands on the slope between the two rings.
    const rise = (t1 - t0) * H, run = profile(t0) - (top ? 0 : profile(t1) * waist), slope = Math.hypot(rise, run) || 1;
    for (let j = 0; j < segs; j++) {
      const n = (j + 1) % segs, a = spin + TAU * (j + 0.5) / segs, tone = 0.92 + 0.2 * rand();
      const normal = V(Math.cos(a) * rise / slope, run / slope, Math.sin(a) * rise / slope), corners = [lower[j], upper[j], upper[n], lower[n]];
      if (level > 1) farQuad(out, corners, normal, (x, y, z) => shade(x, y, z, FAR_TONE), rand);
      else skirtQuad(out, corners, normal, NEEDLE_TILE + (j + k) % 2, rand() < 0.5, (x, y, z) => shade(x, y, z, tone));
    }
    // The ring that closes the crown from below is the top of its lowest tier, not its rim: the
    // loop's last ring belongs to the tier at the tip, and a lid on a rim turns its fringe into a
    // dark hem. Above the rim the needles of that tier still show the sky between them.
    if (k === 0) { foot = upper; footT = t1; }
  }
  if (level < 2) {
    // The kit's own trunk runs up through the crown to three quarters of its height. A column of
    // needles around it keeps it out of sight through the gaps of the skirts: six sides turned
    // with the skirts, so its corners stay well inside them and only its flats face the gaps.
    // The lid closes the crown above its lowest tier, so the tree is never hollow from below; it
    // takes the light of the sky, which leaves it dark green in the shade of the crown instead of
    // a black hole.
    const base = out.positions.length / 3, column = [0.05, 0.76].map(t => [0, 1, 2, 3, 4, 5].map(j => {
      const a = spin + TAU * j / segs, r = R * 0.18;
      return vertex(out, tree.x + Math.cos(a) * r, tree.y0 + H * t, tree.z + Math.sin(a) * r, 0, 0, 0, [0, 0, 0]);
    }));
    for (let j = 0; j < segs; j++) { const n = (j + 1) % segs; out.indices.push(column[0][j], column[1][j], column[1][n], column[0][j], column[1][n], column[0][n]); }
    smooth(out, base); tint(out, base, (x, y, z) => shade(x, y, z, 0.55));
    const y = tree.y0 + H * footT, centre = vertex(out, tree.x, y, tree.z, 0, 1, 0, shade(tree.x, y, tree.z, 0.6));
    const rim = foot.map(p => vertex(out, p.x, p.y, p.z, 0, 1, 0, shade(p.x, p.y, p.z, 0.6)));
    for (let j = 0; j < segs; j++) out.indices.push(centre, rim[j], rim[(j + 1) % segs]);
  }
}

// One big-leaved plant: every leaf of the kit's stalk as a kite of two triangles folded along its
// midrib, so a leaf catches the light on two faces instead of one. The far level keeps every other
// leaf where the kit has more than three there, so the budget of that level is never exceeded.
function stalkPlant(out, plant, level, rand) {
  const [u0, v0, u1, v1] = tileUV(BROAD_TILE), um = (u0 + u1) / 2, vm = (v0 + v1) / 2, count = plant.leaves.length, thin = level > 1 && count > 3;
  plant.leaves.forEach((leaf, k) => {
    if (thin && k % 2) return;
    const t = count > 1 ? k / (count - 1) : 0, a = leaf.angle + (rand() - 0.5) * 0.3;
    const reach = leaf.reach * (level > 1 ? 0.94 : 0.88 - 0.14 * t) * (0.94 + 0.12 * rand()), rise = leaf.rise * (0.9 - 0.25 * t), wide = reach * 0.36;
    const dir = V(Math.cos(a), 0, Math.sin(a)), side = V(-dir.z, 0, dir.x);
    const base = V(plant.x, leaf.y, plant.z), tip = base.clone().addScaledVector(dir, reach).add(V(0, rise, 0));
    // The midrib arches up from the stalk and droops to the tip; the edges of the blade lie below it.
    const mid = base.clone().addScaledVector(dir, reach * 0.48).add(V(0, rise * 0.72 + wide * 0.3, 0));
    const tone = 0.86 + 0.28 * rand();
    const shade = (p, along) => { const lum = clamp((0.62 + 0.26 * t + 0.22 * along) * tone, 0.2, 1.3); return [lum * 0.8, lum, lum * 0.74]; };
    const face = (p, q, r) => V().crossVectors(q.clone().sub(p), r.clone().sub(p)).normalize().multiplyScalar(0.7).add(V(0, 0.45, 0)).normalize();
    // The upper side is the front face: whichever half gives a normal that points up comes first.
    const first = mid.clone().addScaledVector(side, wide), second = mid.clone().addScaledVector(side, -wide);
    const up = V().crossVectors(first.clone().sub(base), tip.clone().sub(base)).y >= 0, l = up ? first : second, r = up ? second : first;
    const n1 = face(base, l, tip), n2 = face(base, tip, r);
    const b = vertex(out, base.x, base.y, base.z, n1.x, n1.y, n1.z, shade(base, 0));
    const f = vertex(out, l.x, l.y, l.z, n1.x, n1.y, n1.z, shade(l, 0.6));
    const e = vertex(out, tip.x, tip.y, tip.z, n1.x, n1.y, n1.z, shade(tip, 1));
    const g = vertex(out, r.x, r.y, r.z, n2.x, n2.y, n2.z, shade(r, 0.6));
    out.uvs[b * 2] = um; out.uvs[b * 2 + 1] = v0;
    out.uvs[f * 2] = up ? u0 : u1; out.uvs[f * 2 + 1] = vm;
    out.uvs[e * 2] = um; out.uvs[e * 2 + 1] = v1;
    out.uvs[g * 2] = up ? u1 : u0; out.uvs[g * 2 + 1] = vm;
    out.indices.push(b, f, e, b, e, g);
  });
}

// ---------------------------------------------------------------------------------------------
// Per-tree variation
// ---------------------------------------------------------------------------------------------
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

// ---------------------------------------------------------------------------------------------
// The foliage kit
// ---------------------------------------------------------------------------------------------
// The foliage kit: the leaf and bark materials, the canopy geometries and the model upgrade.
export function createFoliage({ surfaces } = {}) {
  // The leaf material: the kit's `city.leaf` name, so the surface maps, the rain and the wind sway
  // reach it, with the atlas that cuts the cards out. The scene is multisampled, so the cut edge
  // is resolved by coverage instead of a hard alpha test.
  const leaf = new THREE.MeshStandardMaterial({ name: 'city.leaf', color: 0x5f9152, metalness: 0, roughness: .78, vertexColors: true, map: leafAtlas(), alphaTest: .5, alphaToCoverage: true, side: THREE.DoubleSide });
  // The same leaf without the cut-out, for the solid lobes of the far level of detail: an opaque
  // patch of leaves that averages out to one tone with distance, and nothing to shimmer.
  const leafFar = new THREE.MeshStandardMaterial({ name: 'city.leaf', color: 0x5f9152, metalness: 0, roughness: .78, vertexColors: true, map: farTile() });
  const bark = new THREE.MeshStandardMaterial({ name: 'city.bark', color: 0x9a7b5a, metalness: 0, roughness: .93, vertexColors: true });
  // The soil in a bed: the kit paints it with the street's asphalt, which reads as a black hole
  // under the plants. The soil gets its own material and its own earth colour.
  const soil = new THREE.MeshStandardMaterial({ name: 'city.soil', color: 0x6b5236, metalness: 0, roughness: .95 });
  if (surfaces) { surfaces.apply(leaf, 'world', 'city.leaf'); surfaces.apply(leafFar, 'world', 'city.leaf'); surfaces.apply(bark, 'world', 'city.bark'); surfaces.apply(soil, 'world', 'city.soil'); }
  // The wind sway of sysworld-surfaces.js bends with `transformed.y`, the height in the mesh's own
  // units. The kit's meshes are quantised (a crown runs from 8021 to 16383), so a street tree moved
  // by millimetres. The leaf materials measure the height in metres above the tree's foot instead
  // and bend by the same distance in the mesh's own units. The surfaces keep that block inside
  // `#if defined(SW_SWAY)&&defined(USE_INSTANCING)`, so a mesh that is not instanced (the glass
  // garden) simply does not sway. If the surfaces' shader is worded differently one day, the trees
  // keep the old sway.
  const SWAY_OLD = /float swHgt=max\(transformed\.y-2\.0,0\.0\),swPh=([^;]*);\s*vec3 swDir=[^;]*;\s*transformed\+=swDir\*\([^;]*\);/;
  const SWAY_NEW = 'float swPh=$1;vec4 swAt=instanceMatrix*vec4(transformed,1.0);float swHgt=max(swAt.y-instanceMatrix[3].y-2.0,0.0);'
    + 'vec3 swBend=vec3(swWind.x,0.0,swWind.y)*(swWind.z*SW_SWAY*swHgt*sqrt(swHgt)*(.62+.38*sin(swWind.w*1.9+swPh)+.12*sin(swWind.w*5.3+swPh*2.1)));'
    + 'transformed+=transpose(mat3(instanceMatrix))*swBend/dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz);';
  // A leaf is thin: light that falls on its near side comes through to the far one. Three.js turns
  // the normal of a back face around, which leaves every card seen from behind black, so the leaf
  // material keeps its normal on both sides and dims the far side instead. The far side is not a
  // mirror either: with the normal kept, its specular term sees no view angle at all and flares
  // into a white sheen on every skirt seen from below, so that term is cut down to a hint. The
  // chunks are the pinned three.js version's; if a later one words them differently, the cards
  // keep the plain shading.
  const thin = THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', '');
  function tune(material, translucent) {
    const patch = material.onBeforeCompile, key = material.customProgramCacheKey;
    material.onBeforeCompile = (shader, renderer) => {
      patch.call(material, shader, renderer);
      shader.vertexShader = shader.vertexShader.replace(SWAY_OLD, SWAY_NEW);
      if (!translucent) return;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <normal_fragment_begin>', thin)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif(!gl_FrontFacing)diffuseColor.rgb*=.62;')
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nif(!gl_FrontFacing){reflectedLight.directSpecular*=.1;reflectedLight.indirectSpecular*=.1;}');
    };
    material.customProgramCacheKey = () => 'leaf|' + key.call(material);
    material.needsUpdate = true;
  }
  tune(leaf, true); tune(leafFar, false);
  const canopies = new Map(), owned = [], blossoms = new WeakMap();
  function canopy(design, lod, box, extra) {
    const key = design + ':' + lod;
    if (!canopies.has(key)) {
      const geometry = canopyGeometry(design, lod, box, extra);
      canopies.set(key, geometry); owned.push(geometry);
    }
    return canopies.get(key);
  }
  // The trunk mesh's own space, from the kit's trunk: its foot, its axis and its radius.
  function trunkOf(node, spec, level, leafMesh, leafBox) {
    const kit = node.geometry;
    kit.computeBoundingBox();
    const pos = kit.getAttribute('position'), foot = kit.boundingBox.min.y, span = kit.boundingBox.max.y - foot;
    let x = 0, z = 0, n = 0;
    for (let i = 0; i < pos.count; i++) if (pos.getY(i) <= foot + span * .02) { x += pos.getX(i); z += pos.getZ(i); n++; }
    if (!n) return kit;
    x /= n; z /= n;
    let r0 = 0;
    for (let i = 0; i < pos.count; i++) if (pos.getY(i) <= foot + span * .02) r0 = Math.max(r0, Math.hypot(pos.getX(i) - x, pos.getZ(i) - z));
    const unit = 1 / node.matrixWorld.getMaxScaleOnAxis(), toTrunk = new THREE.Matrix4().copy(node.matrixWorld).invert();
    const crown = leafBox.clone().applyMatrix4(leafMesh.matrixWorld), centre = crown.getCenter(V()), half = crown.getSize(V()).multiplyScalar(.5);
    const lobes = layout(spec, centre, half, crown.min.y), axis = V(x, foot, z).applyMatrix4(node.matrixWorld);
    // The model space is metres and Y up, so a limb is described there and taken into the mesh's space.
    const limbs = spec.limbs.map((li, i) => {
      const lobe = lobes[li], out = V(lobe.c.x - axis.x, 0, lobe.c.z - axis.z);
      const az = out.lengthSq() > .01 ? Math.atan2(out.z, out.x) : i * TAU / spec.limbs.length + .6;
      const to = V(lobe.c.x + Math.cos(az) * lobe.r.x * spec.reach[0], lobe.c.y - lobe.r.y * spec.reach[1], lobe.c.z + Math.sin(az) * lobe.r.z * spec.reach[0]);
      return { to: to.applyMatrix4(toTrunk), at: spec.from + .07 * i };
    });
    const top = (centre.y - axis.y) * unit + foot;
    // The kit's radius is in the mesh's own units; the trunk is built in metres and scaled by `unit`.
    return trunkGeometry(level, V(x, foot, z), unit, top, Math.min(r0, .12 * half.x * unit) / unit, limbs);
  }
  // A kit v2 plant: the leaf mesh of the whole model, rebuilt from its own pieces.
  let plantCache = new WeakMap(), plantCount = 0;   // kit leaf geometry -> Map(level -> rebuilt geometry)
  function plant(root, id, level) {
    const spec = PLANTS[id];
    if (!spec) return false;
    root.updateMatrixWorld(true);
    let leafMesh = null;
    root.traverse(node => {
      if (leafMesh || !node.isMesh) return;
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      if (materials.length === 1 && materials[0]?.name === 'city.leaf') leafMesh = node;
    });
    if (!leafMesh) return false;
    const kit = leafMesh.geometry;
    let levels = plantCache.get(kit);
    if (!levels) { levels = new Map(); plantCache.set(kit, levels); }
    if (!levels.has(level)) {
      const grown = plantLayout(spec.kind, kit);
      // A kit that does not look as expected is left exactly as authored.
      if (!grown) return false;
      const out = sheet(), rand = random((spec.seed + level * 0x9e37) >>> 0);
      for (const p of grown) (spec.kind === 'conifer' ? conifer : stalkPlant)(out, p, level, rand);
      const geometry = finish(out);
      levels.set(level, geometry); owned.push(geometry); plantCount++;
    }
    // The new leaves are built in the mesh's own space, so the node keeps the kit's transform.
    leafMesh.geometry = levels.get(level);
    leafMesh.material = spec.far && level > 1 ? leafFar : leaf;
    return true;
  }
  return {
    leaf, leafFar, bark, soil,
    // Rebuild the soft part, the blossoms and the trunk. Returns true when the model changed.
    upgrade(root, id, lod) {
      const spec = DESIGNS[id];
      const level = clamp(lod | 0, 0, 2);
      if (!spec) return plant(root, id, level);
      root.updateMatrixWorld(true);
      let changed = false, leafMesh = null, leafBox = null;
      const part = root.getObjectByName(spec.part);
      if (part) part.traverse(node => {
        if (!node.isMesh || leafMesh) return;
        const materials = Array.isArray(node.material) ? node.material : [node.material];
        // Only the leaf mesh: a bed's blossoms and a planter's flowers are their own meshes.
        if (materials.length !== 1 || materials[0]?.name !== 'city.leaf') return;
        node.geometry.computeBoundingBox();
        if (node.geometry.boundingBox) { leafMesh = node; leafBox = node.geometry.boundingBox; }
      });
      // The soil: the top of the bed's ground, in model space. Every mesh of a design shares the
      // node transform, so the soil is at the same height in each mesh's own space.
      let soilTop = null;
      if (spec.floor) root.traverse(node => {
        if (!node.isMesh || soilTop !== null) return;
        const materials = Array.isArray(node.material) ? node.material : [node.material];
        if (materials.some(m => m?.name === 'city.road')) soilTop = new THREE.Box3().setFromObject(node).max.y;
      });
      const own = node => (soilTop - node.matrixWorld.elements[13]) / node.matrixWorld.getMaxScaleOnAxis();
      // The blossoms: a cup in the kit's own material at the place of every blossom it had. Their
      // places become the stems of the leaf mesh.
      const stems = [];
      if (part && leafMesh && spec.blossoms && level < 2) {
        const toLeaf = new THREE.Matrix4().copy(leafMesh.matrixWorld).invert(), step = new THREE.Matrix4();
        part.traverse(node => {
          if (!node.isMesh || node === leafMesh) return;
          const materials = Array.isArray(node.material) ? node.material : [node.material];
          if (materials.length !== 1 || !BLOSSOM.has(materials[0]?.name)) return;
          const kit = node.geometry;
          if (!blossoms.has(kit)) {
            const cup = blossomGeometry(kit, spec, soilTop === null ? undefined : own(node));
            blossoms.set(kit, cup); owned.push(cup.geometry);
          }
          const cup = blossoms.get(kit);
          for (const place of cup.places) stems.push(place.clone().applyMatrix4(step.multiplyMatrices(toLeaf, node.matrixWorld)));
          node.geometry = cup.geometry;
          changed = true;
        });
      }
      if (leafMesh) {
        const extra = {};
        if (spec.floor) {
          // The soil: the top of the bed's ground quad, in the leaf mesh's own space.
          extra.ground = soilTop === null ? undefined : own(leafMesh);
        }
        if (stems.length) extra.stems = stems;
        // The new leaves are built in the mesh's own space, so the node keeps the kit's transform
        // (the meshopt-quantised mesh is scaled by the node) and the crown keeps the kit's size.
        leafMesh.geometry = canopy(id, level, leafBox, extra);
        // The cards need the atlas; the solid lobes of LOD 2 get the plain leaf.
        leafMesh.material = level < 2 ? leaf : leafFar;
        changed = true;
      }
      // The structure: the trunk and limbs share city.bronze with the city's metalwork. The tree
      // gets its own bark and its own trunk, the metal parts keep theirs.
      const structure = root.getObjectByName('structure');
      if (structure) structure.traverse(node => {
        if (!node.isMesh) return;
        const materials = Array.isArray(node.material) ? node.material : [node.material];
        const bronze = materials.findIndex(m => m?.name === 'city.bronze');
        // A bed's soil is painted with the street's asphalt; it gets the earth instead.
        const road = spec.floor ? materials.findIndex(m => m?.name === 'city.road') : -1;
        if (bronze < 0 && road < 0) return;
        const next = materials.slice();
        if (bronze >= 0) { next[bronze] = bark; if (spec.tree && leafMesh) node.geometry = trunkOf(node, spec, level, leafMesh, leafBox); }
        if (road >= 0) next[road] = soil;
        node.material = Array.isArray(node.material) ? next : next[0];
        changed = true;
      });
      return changed;
    },
    stats: () => ({ designs: FOLIAGE.length, plants: Object.keys(PLANTS).length, canopies: canopies.size + plantCount, bark: bark.name, soil: soil.name, leaf: leaf.name, leafFar: leafFar.name }),
    dispose() {
      for (const geometry of owned) geometry.dispose();
      owned.length = 0; canopies.clear(); plantCache = new WeakMap(); plantCount = 0; leaf.dispose(); leafFar.dispose(); bark.dispose(); soil.dispose();
      if (atlas) { atlas.dispose(); atlas = null; }
      if (far) { far.dispose(); far = null; }
    },
  };
}
