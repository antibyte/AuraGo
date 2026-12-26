// The heavy, pure parts of building the island (no DOM, no renderer): run in sysworld-nature-worker.js, or here on
// the main thread where workers are missing (node, a refused worker).
import { createNoiseTexture } from './sysworld-terrain-textures.js';
import { buildCliffs, buildSkirt, drawnGround, heightGrid, boxBlur } from './sysworld-terrain-cliffs.js';
import { computeSeaField } from './sysworld-sea-field.js';
import { scatterIsland, settle } from './sysworld-plant-scatter.js';
import { toPlan, CITY } from './sysworld-land.js';
import { clearOfPaths } from './sysworld-isles.js';

// Shape hints the terrain shader needs: R sharp convex edges, G hollows and feet of faces, B bumps of the sea floor.
export function shapeData(field) {
  const { n, data } = field;
  const near = boxBlur(data, n, 2), wide = boxBlur(boxBlur(data, n, 9), n, 9), reef = boxBlur(data, n, 7);
  const out = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const h = data[i];
    out[i * 4] = Math.min(255, Math.max(0, (h - near[i]) * 330));
    out[i * 4 + 1] = Math.min(255, Math.max(0, (wide[i] - h) * 55));
    out[i * 4 + 2] = h < -.5 ? Math.min(255, Math.max(0, (h - reef[i]) * 300)) : 0;
    out[i * 4 + 3] = 255;
  }
  return out;
}

export function prepareIsland({ meta, bin, heights, quality }) {
  const field = heightGrid(meta, heights);
  const noise = createNoiseTexture();
  const data = noise.image.data;
  noise.dispose();
  const pieces = buildCliffs(meta, bin, field, quality);
  return { noise: data, aux: shapeData(field), skirt: buildSkirt(field), pieces, drawn: drawnGround(field, pieces), sea: computeSeaField(meta, heights) };
}

// The city footprint in world metres, grown by `margin` plan metres.
export function cityPolygon(margin = 0) {
  const plan = { x: 0, z: 0 };
  return (x, z) => {
    if (x * x + z * z > 160 * 160) return false;
    toPlan(x, z, plan);
    return plan.x > CITY[0] - margin && plan.x < CITY[2] + margin && plan.z > CITY[1] - margin && plan.z < CITY[3] + margin;
  };
}

// Planting of the wild island from copies of the terrain fields (heights in metres, masks as RGBA pixels). The height
// field decides what grows where; every plant then stands on the ground as it is drawn.
export function scatterFromFields({ meta, heights, drawn, masks, maskSize, quality, seed = 1 }) {
  const field = heightGrid(meta, heights);
  const heightAt = (x, z) => field.sample(field.data, x, z);
  const normalAt = (x, z) => {
    const e = field.cell, nx = heightAt(x - e, z) - heightAt(x + e, z), nz = heightAt(x, z - e) - heightAt(x, z + e), l = Math.hypot(nx, 2 * e, nz);
    return { x: nx / l, y: 2 * e / l, z: nz / l };
  };
  const maskAt = (x, z) => {
    const u = (x - meta.centre[0]) / meta.size + .5, v = (z - meta.centre[1]) / meta.size + .5;
    const i = Math.min(maskSize - 1, Math.max(0, u * maskSize | 0)), j = Math.min(maskSize - 1, Math.max(0, v * maskSize | 0)), k = (j * maskSize + i) * 4;
    return [masks[k] / 255, masks[k + 1] / 255, masks[k + 2] / 255];
  };
  // nor on the trails, levelled places and jetties of the small islands
  const city = cityPolygon(), exclude = (x, z) => city(x, z) || !clearOfPaths(x, z);
  return settle(scatterIsland({ heightAt, maskAt, normalAt, seed, quality, exclude }), heightAt, (x, z) => field.sample(drawn, x, z));
}
