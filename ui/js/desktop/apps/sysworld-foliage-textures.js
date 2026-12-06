import * as THREE from 'three';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;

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

export function disposeFoliageTextures() {
  if (atlas) { atlas.dispose(); atlas = null; }
  if (far) { far.dispose(); far = null; }
}

export {
  BROAD_TILE, FAR_UV, GRASS_TILE, LEAF_TILES, NEEDLE_TILE, SOLID_UV, TAU,
  clamp, farTile, leafAtlas, random, tileUV,
};
