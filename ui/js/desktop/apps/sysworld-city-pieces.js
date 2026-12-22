// The kit designs of the city ground (balustrades, piers, urns, pergolas, lanterns, footbridge faces), instanced
// with a level of detail per piece: the kit's own levels near the eye and, for the many balustrades, a plain
// stand-in far away. Placements are plan space: [x, y, z, yaw, stretch, rise]. Each piece is set rigidly into the
// world: bent vertex by vertex, those beside a terrace step would be torn up by a storey.
import * as THREE from 'three';
import { mapPoint, toWorld, landScale } from './sysworld-land.js';
import { tessellate } from './sysworld-land-view.js';
import { createBuilder } from './sysworld-city-mesh.js';
import { archHeight, ARCH, LINES } from './sysworld-city-plan.js';

// metres up to which the kit's level 0 and level 1 are drawn
const REACH = { low: [0, 0], medium: [0, 22], high: [9, 28], ultra: [22, 55] };
// every level of every design is a draw call: the few big pieces keep one level, the small ones skip the finest
const BIG = ['bench', 'arcade', 'kinetic-fountain', 'canal-arch'], SMALL = ['balustrade-pier', 'balustrade-urn', 'quay-lantern'];

export function kitAttributes(geometry) {
  const count = geometry.attributes.position.count;
  geometry.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(count * 4).fill(255), 4, true));
  geometry.setAttribute('swInfo', new THREE.BufferAttribute(new Float32Array(count * 4), 4));
  geometry.userData.swReady = true;
  return geometry;
}

// plinth, five turned balusters as four-sided waists, and the rail: about 100 triangles for two metres
function farBalustrade(lean) {
  const builder = createBuilder({ tags: 0, sectors: false });
  const box = (x0, x1, y0, y1, z) => {
    const q = (a, b, c, d) => builder.quad('stone', a, b, c, d);
    q([x0, y0, z, x0, y0], [x1, y0, z, x1, y0], [x1, y1, z, x1, y1], [x0, y1, z, x0, y1]);
    q([x1, y0, -z, x0, y0], [x0, y0, -z, x1, y0], [x0, y1, -z, x1, y1], [x1, y1, -z, x0, y1]);
    q([x0, y1, z, x0, z], [x1, y1, z, x1, z], [x1, y1, -z, x1, -z], [x0, y1, -z, x0, -z]);
  };
  box(-1, 1, 0, .12, .17);
  box(-1, 1, .72, .85, .12);
  for (let i = 0; i < 6; i++) {
    const x = -1 + (i + .5) / 3;
    if (lean) {
      // a waisted flat on each face
      for (const z of [.06, -.06]) {
        const s = Math.sign(z), corner = (dx, y) => [x + dx * s, y, z, x + dx, y];
        builder.quad('stone', corner(-.085, .12), corner(.085, .12), corner(.04, .72), corner(-.04, .72));
      }
      continue;
    }
    const ring = (r, y) => Array.from({ length: 5 }, (_, k) => { const a = k * Math.PI / 2 + Math.PI / 4; return [x + Math.sin(a) * r, y, Math.cos(a) * r, k * r * 1.5, y]; });
    builder.grid('stone', [ring(.075, .12), ring(.092, .32), ring(.042, .6), ring(.078, .72)]);
  }
  return kitAttributes(builder.geometries()[0].geometry);
}

export async function createPieces({ kit, placements, quality = 'high', group }) {
  const [near0, near1] = REACH[quality] || REACH.high;
  const sets = [], owned = [], m = new THREE.Matrix4(), at = new THREE.Vector3();
  const along = new THREE.Vector3(), up = new THREE.Vector3(), across = new THREE.Vector3(), a = { x: 0, z: 0 }, b = { x: 0, z: 0 };
  for (const [id, list] of Object.entries(placements)) {
    const count = list.length, matrices = new Float32Array(count * 16), world = new Float32Array(count * 3), box = new THREE.Box3();
    list.forEach(([x, y, z, yaw, sx, rise = 0], i) => {
      const dx = Math.cos(yaw) * sx, dz = -Math.sin(yaw) * sx, scale = landScale(x, z);
      toWorld(x - dx, z - dz, a); toWorld(x + dx, z + dz, b);
      along.set((b.x - a.x) / 2, 0, (b.z - a.z) / 2);
      across.set(-along.z, 0, along.x).setLength(scale);
      along.y = rise;
      mapPoint(at.set(x, y, z)).toArray(world, i * 3);
      m.makeBasis(along, up.set(0, scale, 0), across).setPosition(at).toArray(matrices, i * 16);
      box.expandByPoint(at);
    });
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    sphere.radius += 8;
    const balustrade = id === 'balustrade', arch = id === 'canal-arch';
    // level 0, level 1, far
    const wanted = arch ? [quality === 'medium' ? 1 : 0, 1, quality === 'low' ? 2 : 1]
      : [quality === 'high' || quality === 'ultra' ? 0 : 1, quality === 'low' ? 2 : 1, 2];
    const levels = [];
    for (let level = 0; level < 3; level++) {
      const used = BIG.includes(id) ? level === (quality === 'low' ? 2 : 1)
        : !((level === 0 && (near0 === 0 || SMALL.includes(id))) || (level === 1 && near1 === 0));
      if (!used) { levels.push(null); continue; }
      const source = await kit.load(id, wanted[level], { world: true });
      source.root.updateMatrixWorld(true);
      const meshes = [];
      source.root.traverse(n => { if (n.isMesh) meshes.push(n); });
      let far = null;
      const made = [];
      for (const n of meshes) {
        let geometry = n.geometry;
        if (balustrade && level === 2) {
          if (far) continue;
          geometry = far = farBalustrade(quality === 'low'); owned.push(far);
        } else if (arch) {
          // bend the face with the walkway of the footbridge
          const sx = list[0][4];
          geometry = tessellate(geometry.clone(), quality === 'low' ? 1.6 : .7);
          const p = geometry.attributes.position;
          for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) - .22 + archHeight(LINES[0] + p.getX(i) * sx, ARCH.z));
          geometry.computeVertexNormals(); geometry.computeBoundingSphere();
          owned.push(geometry);
        } else if (n.matrixWorld.elements.some((v, i) => Math.abs(v - (i % 5 === 0 ? 1 : 0)) > 1e-6)) {
          geometry = geometry.clone().applyMatrix4(n.matrixWorld);
          owned.push(geometry);
        }
        const mesh = new THREE.InstancedMesh(geometry, n.material, count);
        mesh.name = 'sysworld-city-' + id + '-' + level;
        mesh.userData.world = true;
        if (n.customDepthMaterial) mesh.customDepthMaterial = n.customDepthMaterial;
        if (n.customDistanceMaterial) mesh.customDistanceMaterial = n.customDistanceMaterial;
        mesh.count = 0;
        mesh.castShadow = n.castShadow && level < 2 || (balustrade && level === 2);
        mesh.receiveShadow = true;
        mesh.boundingSphere = sphere;
        mesh.matrixAutoUpdate = false;
        group.add(mesh);
        made.push(mesh);
      }
      levels.push(made);
    }
    sets.push({ id, count, matrices, world, levels, level: new Int8Array(count).fill(-1) });
  }

  // the closest level this design has
  const nearest = (set, level) => [level, level + 1, level - 1, level + 2, level - 2].find(l => set.levels[l]);
  function update(eye) {
    for (const set of sets) {
      let changed = false;
      for (let i = 0; i < set.count; i++) {
        const d = Math.hypot(set.world[i * 3] - eye.x, set.world[i * 3 + 1] - eye.y, set.world[i * 3 + 2] - eye.z);
        let level = d < near0 ? 0 : d < near1 ? 1 : 2;
        level = nearest(set, level);
        if (level !== set.level[i]) { set.level[i] = level; changed = true; }
      }
      if (!changed) continue;
      for (let level = 0; level < 3; level++) {
        const meshes = set.levels[level];
        if (!meshes) continue;
        for (const mesh of meshes) {
          const out = mesh.instanceMatrix.array;
          let n = 0;
          for (let i = 0; i < set.count; i++) {
            if (set.level[i] !== level) continue;
            for (let k = 0; k < 16; k++) out[n * 16 + k] = set.matrices[i * 16 + k];
            n++;
          }
          mesh.count = n;
          mesh.visible = n > 0;
          mesh.instanceMatrix.needsUpdate = true;
        }
      }
    }
  }

  return {
    update,
    stats() {
      let triangles = 0, draws = 0, instances = 0;
      for (const set of sets) {
        instances += set.count;
        for (const meshes of set.levels) for (const mesh of meshes || []) {
          if (!mesh.count) continue;
          draws++;
          triangles += mesh.count * (mesh.geometry.index ? mesh.geometry.index.count : mesh.geometry.attributes.position.count) / 3;
        }
      }
      return { triangles, draws, instances };
    },
    dispose() {
      for (const set of sets) for (const meshes of set.levels) for (const mesh of meshes || []) { mesh.removeFromParent(); mesh.dispose(); }
      for (const g of owned) g.dispose();
      sets.length = 0;
    },
  };
}
