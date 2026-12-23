// Growing vertex lists with a fixed attribute layout, the island surface under the falls and the sun's visibility.
import * as THREE from 'three';

export function createBuilder(layout) {
  const names = Object.keys(layout), data = Object.fromEntries(names.map(n => [n, []])), index = [];
  let count = 0;
  return {
    get count() { return count; },
    get triangles() { return index.length / 3; },
    data, index,
    vertex(values) {
      for (const n of names) {
        const v = values[n];
        if (layout[n] === 1) data[n].push(v);
        else for (let i = 0; i < layout[n]; i++) data[n].push(v[i]);
      }
      return count++;
    },
    tri(a, b, c) { index.push(a, b, c); },
    // vertices `first` + row*columns + column, rows x columns of them
    grid(first, rows, columns) {
      for (let r = 0; r + 1 < rows; r++) for (let c = 0; c + 1 < columns; c++) {
        const a = first + r * columns + c, b = a + columns;
        index.push(a, b, a + 1, a + 1, b, b + 1);
      }
    },
    geometry() {
      const geometry = new THREE.BufferGeometry();
      for (const n of names) geometry.setAttribute(n, new THREE.Float32BufferAttribute(data[n], layout[n]));
      geometry.setIndex(count > 65535 ? new THREE.Uint32BufferAttribute(index, 1) : new THREE.Uint16BufferAttribute(index, 1));
      return geometry;
    },
  };
}

export function geometryBytes(geometry) {
  let bytes = geometry.index?.array.byteLength || 0;
  for (const key in geometry.attributes) bytes += geometry.attributes[key].array.byteLength;
  return bytes;
}

// The rock under the falls. With the terrain group the rendered triangles themselves are sampled (the cliff forms
// are not in the height field); without it the height field answers.
export function createRock(terrain, box) {
  const [x0, z0, x1, z1] = box, CELL = 2;
  const cols = Math.ceil((x1 - x0) / CELL), rows = Math.ceil((z1 - z0) / CELL);
  const tris = [], normals = [], cells = Array.from({ length: cols * rows }, () => []);
  terrain.group?.updateMatrixWorld(true);
  terrain.group?.traverse(mesh => {
    if (!mesh.isMesh || mesh.isInstancedMesh || mesh.name !== 'sysworld-terrain-chunk') return;
    const g = mesh.geometry, P = g.attributes.position.array, N = g.attributes.normal?.array, ix = g.index.array;
    for (let t = 0; t < ix.length; t += 3) {
      const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
      const lx = Math.min(P[a], P[b], P[c]), hx = Math.max(P[a], P[b], P[c]), lz = Math.min(P[a + 2], P[b + 2], P[c + 2]), hz = Math.max(P[a + 2], P[b + 2], P[c + 2]);
      if (hx < x0 || lx > x1 || hz < z0 || lz > z1) continue;
      const id = tris.length / 9;
      for (const v of [a, b, c]) { tris.push(P[v], P[v + 1], P[v + 2]); normals.push(N ? N[v] : 0, N ? N[v + 1] : 1, N ? N[v + 2] : 0); }
      const i0 = Math.max(0, Math.floor((lx - x0) / CELL)), i1 = Math.min(cols - 1, Math.floor((hx - x0) / CELL));
      const j0 = Math.max(0, Math.floor((lz - z0) / CELL)), j1 = Math.min(rows - 1, Math.floor((hz - z0) / CELL));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) cells[j * cols + i].push(id);
    }
  });

  function height(x, z) {
    const i = Math.floor((x - x0) / CELL), j = Math.floor((z - z0) / CELL);
    let best = -Infinity;
    if (i >= 0 && i < cols && j >= 0 && j < rows) {
      for (const id of cells[j * cols + i]) {
        const o = id * 9, ax = tris[o], az = tris[o + 2], bx = tris[o + 3], bz = tris[o + 5], cx = tris[o + 6], cz = tris[o + 8];
        const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
        if (Math.abs(d) < 1e-9) continue;
        const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
        if (u < -1e-4 || v < -1e-4 || u + v > 1.0002) continue;
        const y = u * tris[o + 1] + v * tris[o + 4] + (1 - u - v) * tris[o + 7];
        if (y > best) best = y;
      }
    }
    return best === -Infinity ? terrain.heightAt(x, z) : best;
  }

  return { height, tris, normals, exact: tris.length > 0 };
}

// 0..1: how much of the sun reaches a point over the height field.
export function sunVisibility(heightAt, x, y, z, sun) {
  let seen = 1;
  for (let t = 1.2; t < 160; t *= 1.22) {
    const h = y + sun[1] * t - heightAt(x + sun[0] * t, z + sun[2] * t);
    seen = Math.min(seen, .5 + h / (t * .08 + .6));
    if (seen <= 0) return 0;
    if (y + sun[1] * t > 140) break;
  }
  return Math.min(1, seen);
}
