// The three.js side of the island mapping (math in sysworld-land.js): shader chunk patch, culling, world-space
// objects, lights, picking and long-edge tessellation. The patch is global to the isolated renderer bundle; node
// tests never install it, so landActive() keeps their plan-space culling untouched.
import * as THREE from 'three';
import { LAND_GLSL, landHeight, landScale, mapPoint, unmapPoint, XS, OUTER, STREET_IN, STREET_OUT, WALL_SM, WALL_MN, RAMP_SM, RAMP_MN } from './sysworld-land.js';

let active = false;
export const landActive = () => active;

// material.defines.SW_WORLD exempts world-space materials. The surface shader uses the same macro for its own
// world-space texture projection, so it marks its plan-space materials with SW_PLAN.
const EXEMPT = '#if defined( SW_WORLD ) && ! defined( SW_PLAN )';
// Geometries marked with the attribute swUpright (markUpright) are placed by their instance origin. An attribute,
// not a define: the shadow pass renders with three's own depth materials and sees attributes only.
const PROJECT = `${EXEMPT}
mvPosition = modelViewMatrix * mvPosition;
#else
#define SW_PLACED
#ifdef USE_BATCHING
  // merged draws (sysworld-draws.js) keep an anchor in the bottom row of the matrix, which left w wrong
  mvPosition.w = 1.0;
#endif
vec3 swPlan = ( modelMatrix * mvPosition ).xyz;
vec3 swGround = vec3( 0.0 );
float swStands = 0.0;
#ifdef SW_HAS_UPRIGHT
if ( swUpright.x > 0.5 ) {
  mat4 swM = modelMatrix;
  #ifdef USE_BATCHING
    swM = swM * batchingMatrix;
  #endif
  #ifdef USE_INSTANCING
    swM = swM * instanceMatrix;
  #endif
  vec2 swAnchor = ( swM * vec4( swUpright.yzw, 1.0 ) ).xz;
  #ifdef USE_BATCHING
    // flag 2: a rigid part of a walking model stands where the model does
    if ( swUpright.x > 1.5 ) swAnchor = vec2( batchingMatrix[ 0 ].w, batchingMatrix[ 2 ].w );
  #endif
  swGround = landStand( swPlan.xz, swAnchor );
  swStands = 1.0;
}
#endif
if ( swStands < 0.5 ) swGround = landGround( swPlan.xz );
vec3 swAt = landBend( swPlan, swGround.x );
mvPosition = viewMatrix * vec4( swAt, 1.0 );
#ifdef SW_HAS_NORMAL
  // Normals were prepared before the position was known: take them back to plan space, map them, return to view.
  // An upright thing keeps its shape, so only the rotation applies to it (no ground gradient).
  transformedNormal = mat3( viewMatrix ) * landNormalG( transformedNormal * mat3( viewMatrix ), swPlan, swStands > 0.5 ? vec2( 0.0 ) : swGround.yz );
  #ifdef USE_TANGENT
    transformedTangent = mat3( viewMatrix ) * landTangent( transformedTangent * mat3( viewMatrix ), swPlan, swGround.yz );
  #endif
  #if defined( SW_HAS_VNORMAL ) && ! defined( FLAT_SHADED )
    vNormal = normalize( transformedNormal );
    #ifdef USE_TANGENT
      vTangent = normalize( transformedTangent );
      vBitangent = normalize( cross( vNormal, vTangent ) * tangent.w );
      #ifdef FLIP_SIDED
        vBitangent = - vBitangent;
      #endif
    #endif
  #endif
#endif
#endif`;
// Shadow and environment lookups reuse the point found above; every shader with this chunk has the other before it.
const WORLDPOS = `#ifdef USE_BATCHING
  worldPosition.w = 1.0;
#endif
worldPosition = modelMatrix * worldPosition;
#ifdef SW_PLACED
  worldPosition.xyz = swAt;
#endif`;
const SPRITE = `${EXEMPT}
vec4 mvPosition = modelViewMatrix[ 3 ];
float swSize = 1.0;
#else
vec4 mvPosition = viewMatrix * vec4( landPoint( modelMatrix[ 3 ].xyz ), 1.0 );
float swSize = length( landDerivative( modelMatrix[ 3 ].xz ) );
#endif`;

function replaceIn(holder, key, find, replacement) {
  const text = holder[key];
  if (!text.includes(find)) throw Error('System World land patch: chunk ' + key + ' changed in three.js');
  holder[key] = text.replace(find, () => replacement);
}

const sphere = new THREE.Sphere();

// Boxes around the eye that hold an environment: three captures and filters scene.environment inside one (r187).
// Mapped to the island the box would leave its camera, and every material would lose the light of the sky.
const SURROUNDINGS = ['cube', 'backgroundCube', 'equirect'];

// Shaders that stand outside plan space: the boxes above, and helpers that write clip space themselves.
const outside = new WeakMap();
function standsOutside(material) {
  if (!material?.isShaderMaterial) return false;
  let known = outside.get(material);
  if (known === undefined) {
    known = /#define SW_WORLD\b/.test(material.vertexShader) || !/project_vertex|\bland[A-Z]/.test(material.vertexShader);
    outside.set(material, known);
  }
  return known;
}

export function installLand(three = THREE) {
  if (active) return;
  const chunk = three.ShaderChunk;
  chunk.common = chunk.common + LAND_GLSL;
  chunk.skinning_pars_vertex = '#define SW_HAS_UPRIGHT\nattribute vec4 swUpright;\n' + chunk.skinning_pars_vertex;
  chunk.normal_vertex = '#define SW_HAS_VNORMAL\n' + chunk.normal_vertex;
  chunk.defaultnormal_vertex = '#define SW_HAS_NORMAL\n' + chunk.defaultnormal_vertex;
  replaceIn(chunk, 'project_vertex', 'mvPosition = modelViewMatrix * mvPosition;', PROJECT);
  replaceIn(chunk, 'worldpos_vertex', 'worldPosition = modelMatrix * worldPosition;', WORLDPOS);
  for (const name of SURROUNDINGS) {
    chunk[name + '_vert'] = '#define SW_WORLD\n' + chunk[name + '_vert'];
    three.ShaderLib[name].vertexShader = chunk[name + '_vert'];
  }
  const sprite = three.ShaderLib.sprite;
  replaceIn(sprite, 'vertexShader', 'vec4 mvPosition = modelViewMatrix[ 3 ];', SPRITE);
  replaceIn(sprite, 'vertexShader', 'vec2 alignedPosition = ( position.xy - ( center - vec2( 0.5 ) ) ) * scale;',
    'vec2 alignedPosition = ( position.xy - ( center - vec2( 0.5 ) ) ) * scale * swSize;');
  const base = three.Frustum.prototype.intersectsObject, baseSprite = three.Frustum.prototype.intersectsSprite;
  three.Frustum.prototype.intersectsObject = function (object) {
    if (isWorld(object) || standsOutside(object.material)) return base.call(this, object);
    if (object.boundingSphere !== undefined) {
      if (object.boundingSphere === null) object.computeBoundingSphere();
      sphere.copy(object.boundingSphere);
    } else {
      const geometry = object.geometry;
      if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
      sphere.copy(geometry.boundingSphere);
    }
    return this.intersectsSphere(mapSphere(sphere.applyMatrix4(object.matrixWorld)));
  };
  three.Frustum.prototype.intersectsSprite = function (sprite) {
    if (isWorld(sprite)) return baseSprite.call(this, sprite);
    sphere.center.set(0, 0, 0);
    sphere.radius = .7071067811865476 + sphere.center.distanceTo(sprite.center) * 1.42;
    return this.intersectsSphere(mapSphere(sphere.applyMatrix4(sprite.matrixWorld)));
  };
  active = true;
}

export function isWorld(object) {
  if (object.userData.world) return true;
  const m = object.material;
  return !!(m && (Array.isArray(m) ? m[0]?.defines : m.defines)?.SW_WORLD !== undefined);
}

// A plan-space bounding sphere (in place) as a conservative world-space one: the margin covers the terrace steps
// inside the sphere and the change of scale across it.
export function mapSphere(s) {
  const r = s.radius;
  if (r < 0) return s;
  const scale = landScale(s.center.x, s.center.z);
  mapPoint(s.center);
  s.radius = r * (scale + .0035 * r) + Math.min(14.5, 2.4 * r) + .25;
  return s;
}

// Marks a whole object tree as world space: its materials get SW_WORLD and its shadow passes too. Materials that
// are shared with plan-space meshes must be cloned by the caller first.
export function worldSpace(object) {
  object.traverse(n => {
    n.userData.world = true;
    if (!n.material) return;
    for (const m of Array.isArray(n.material) ? n.material : [n.material]) {
      if (m.defines?.SW_WORLD !== undefined) continue;
      m.defines = { ...m.defines, SW_WORLD: '' }; m.needsUpdate = true;
    }
    if (!n.isMesh || n.customDepthMaterial) return;
    const first = Array.isArray(n.material) ? n.material[0] : n.material;
    const own = { defines: { SW_WORLD: '' }, map: first.map || null, alphaTest: first.alphaTest || 0 };
    n.customDepthMaterial = new THREE.MeshDepthMaterial(own);
    n.customDistanceMaterial = new THREE.MeshDistanceMaterial(own);
    first.addEventListener('dispose', () => { n.customDepthMaterial.dispose(); n.customDistanceMaterial.dispose(); });
  });
  return object;
}

// A light placed in plan space: its world matrix carries the mapped position (and the scaled range).
export function landLight(light) {
  const update = light.updateMatrixWorld, at = new THREE.Vector3();
  const range = light.distance;
  light.updateMatrixWorld = function (force) {
    this.matrixWorldNeedsUpdate = true;
    update.call(this, force);
    if (!active) return;
    at.setFromMatrixPosition(this.matrixWorld);
    if (range) this.distance = range * landScale(at.x, at.z);
    mapPoint(at);
    this.matrixWorld.setPosition(at);
  };
  return light;
}

// Picking that agrees with the picture: the straight world ray is a curve in plan space, so it is walked in short
// chords through each object's world bounds and intersected with the plan-space meshes.
const planRay = new THREE.Raycaster(), box = new THREE.Box3(), bounds = new THREE.Sphere(), hits = [];
const a = new THREE.Vector3(), b = new THREE.Vector3(), STEP = 3;
export function landRaycast(raycaster, objects) {
  if (!active) return raycaster.intersectObjects(objects, true)[0] || null;
  const ray = raycaster.ray;
  let best = null;
  planRay.layers.mask = raycaster.layers.mask;
  for (const object of objects) {
    mapSphere(box.setFromObject(object).getBoundingSphere(bounds));
    const along = a.subVectors(bounds.center, ray.origin).dot(ray.direction);
    const off = a.lengthSq() - along * along, r2 = bounds.radius * bounds.radius;
    if (off > r2) continue;
    const half = Math.sqrt(r2 - off), end = along + half;
    let t = Math.max(0, along - half);
    unmapPoint(ray.at(t, a));
    for (; t < end && (!best || t < best.distance); t += STEP) {
      unmapPoint(ray.at(t + STEP, b));
      const length = a.distanceTo(b);
      if (length > 1e-6) {
        planRay.set(a, planRay.ray.direction.subVectors(b, a).divideScalar(length));
        planRay.far = length;
        hits.length = 0;
        planRay.intersectObject(object, true, hits);
        if (hits.length) {
          const distance = t + STEP * hits[0].distance / length;
          if (!best || distance < best.distance) best = { object: hits[0].object, distance };
          break;
        }
      }
      a.copy(b);
    }
  }
  return best;
}

// Splits long edges so straight geometry can follow the bend and the ramps. The rule looks only at an edge's two
// plan positions (longer than maxEdge, or, with `tolerance`, a chord that misses the terrace by more than that),
// so two triangles sharing an edge split it identically and no cracks open. `matrix` takes the geometry into the
// metres used for measuring. Returns the input when nothing needs splitting.
export function tessellate(geometry, maxEdge = 2.5, { matrix = null } = {}) {
  const position = geometry.getAttribute('position');
  if (!position || Object.keys(geometry.morphAttributes).length) return geometry;
  const names = Object.keys(geometry.attributes), sizes = names.map(n => geometry.attributes[n].itemSize);
  const values = names.map(n => {
    const attribute = geometry.attributes[n], out = [];
    for (let i = 0; i < attribute.count; i++) for (let k = 0; k < attribute.itemSize; k++) out.push(attribute.getComponent(i, k));
    return out;
  });
  const plan = [], v = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i); if (matrix) v.applyMatrix4(matrix);
    plan.push(v.x, v.z);
  }
  // Whether an edge is split depends on its two ends alone, so both triangles sharing it agree (no T-junctions).
  const want = (i, j) => {
    const ax = plan[2 * i], az = plan[2 * i + 1], bx = plan[2 * j], bz = plan[2 * j + 1];
    const length = (bx - ax) * (bx - ax) + (bz - az) * (bz - az);
    return length > maxEdge * maxEdge * 1.0001;
  };
  const span = (i, j) => (plan[2 * i] - plan[2 * j]) ** 2 + (plan[2 * i + 1] - plan[2 * j + 1]) ** 2;
  const cache = new Map();
  const middle = (i, j) => {
    const key = i < j ? i * 1e7 + j : j * 1e7 + i;
    let m = cache.get(key);
    if (m === undefined) {
      m = plan.length / 2;
      plan.push((plan[2 * i] + plan[2 * j]) / 2, (plan[2 * i + 1] + plan[2 * j + 1]) / 2);
      values.forEach((list, n) => { for (let k = 0; k < sizes[n]; k++) list.push((list[i * sizes[n] + k] + list[j * sizes[n] + k]) / 2); });
      cache.set(key, m);
    }
    return m;
  };
  const index = geometry.getIndex(), count = index ? index.count : position.count;
  const groups = geometry.groups.length ? geometry.groups : [{ start: 0, count, materialIndex: 0 }];
  const out = [], made = [], stack = [];
  let split = false;
  for (const group of groups) {
    const start = out.length;
    for (let t = group.start; t + 2 < Math.min(count, group.start + group.count); t += 3) {
      stack.push(index ? [index.getX(t), index.getX(t + 1), index.getX(t + 2)] : [t, t + 1, t + 2]);
      while (stack.length) {
        const tri = stack.pop(), cut = [0, 1, 2].map(e => want(tri[e], tri[(e + 1) % 3])), n = cut[0] + cut[1] + cut[2];
        if (!n) { out.push(tri[0], tri[1], tri[2]); continue; }
        split = true;
        // Rotate so the pattern starts at the split edge (one) or right after the whole edge (two).
        const turn = n === 1 ? cut.indexOf(true) : n === 2 ? (cut.indexOf(false) + 1) % 3 : 0;
        const i = tri[turn], j = tri[(turn + 1) % 3], k = tri[(turn + 2) % 3], m = middle(i, j);
        if (n === 1) stack.push([i, m, k], [m, j, k]);
        else if (n === 2) {
          const q = middle(j, k);
          stack.push([m, j, q]);
          if (span(i, q) < span(m, k)) stack.push([i, m, q], [i, q, k]); else stack.push([i, m, k], [m, q, k]);
        } else {
          const q = middle(j, k), r = middle(k, i);
          stack.push([i, m, r], [m, j, q], [r, q, k], [m, q, r]);
        }
      }
    }
    made.push({ start, count: out.length - start, materialIndex: group.materialIndex });
  }
  if (!split) return geometry;
  const result = new THREE.BufferGeometry();
  names.forEach((name, n) => {
    const source = geometry.attributes[name];
    const Type = source.isInterleavedBufferAttribute || source.normalized ? Float32Array : source.array.constructor;
    result.setAttribute(name, new THREE.BufferAttribute(new Type(values[n]), sizes[n]));
  });
  const vertices = plan.length / 2;
  result.setIndex(new THREE.BufferAttribute(new (vertices > 65535 ? Uint32Array : Uint16Array)(out), 1));
  if (geometry.groups.length) for (const g of made) result.addGroup(g.start, g.count, g.materialIndex);
  result.name = geometry.name;
  result.userData = geometry.userData;
  return result;
}

export const triangleCount = g => (g.getIndex() ? g.getIndex().count : g.getAttribute('position').count) / 3;

// Splits the long edges of a loaded model's rigid meshes so walls, decks and kerbs follow the bend and the ramps.
// `owned` is the caller's set of geometries to dispose; `counts` collects the triangle cost.
export function shapeModel(root, owned, counts = null, maxEdge = 2.5) {
  root.updateMatrixWorld(true);
  const done = new Map();
  root.traverse(n => {
    if (!n.isMesh || n.isSkinnedMesh || n.isInstancedMesh) return;
    let shaped = done.get(n.geometry);
    if (!shaped) {
      shaped = tessellate(n.geometry, maxEdge, { matrix: n.matrixWorld });
      done.set(n.geometry, shaped);
      if (counts) { counts.before += triangleCount(n.geometry); counts.after += triangleCount(shaped); }
      if (shaped !== n.geometry) {
        const mine = owned.delete(n.geometry);
        if (mine) { n.geometry.dispose(); owned.add(shaped); }
      }
    }
    n.geometry = shaped;
  });
}

// Grid lines for the flat ground slabs: 2.5 m, finer where the terraces and street ramps curve (the walls, the
// ramp ends, the edges of the street cuttings). The lines are global, so slabs that touch share their vertices.
const zonesX = [...XS.flatMap(x => [[x - STREET_OUT, x - STREET_IN, .35], [x + STREET_IN, x + STREET_OUT, .35]]),
  [-OUTER, -OUTER + 1.4, .35], [OUTER - 1.4, OUTER, .35]];
const zonesZ = [[...WALL_SM, .3], [...WALL_MN, .3], [RAMP_SM[1] - 4.5, RAMP_SM[1], 1.2], [RAMP_MN[1] - 4.4, RAMP_MN[1], 1.2]];
function gridLines(a, b, zones) {
  const all = [a, b];
  for (let x = Math.ceil(a / 2.5) * 2.5; x < b; x += 2.5) all.push(x);
  for (const [from, to, step] of zones) {
    const n = Math.ceil((to - from) / step);
    for (let i = 0; i <= n; i++) all.push(from + (to - from) * i / n);
  }
  const sorted = all.filter(x => x >= a && x <= b).sort((p, q) => p - q), out = [a];
  for (const x of sorted) if (x - out[out.length - 1] > .08 && b - x > .08) out.push(x);
  out.push(b);
  return out;
}

// A BoxGeometry divided along those lines, without the underside (group order: +x, -x, +y, +z, -z).
export function landBox(x0, x1, y0, y1, z0, z1) {
  const xs = gridLines(x0, x1, zonesX), zs = gridLines(z0, z1, zonesZ), nx = xs.length - 1, nz = zs.length - 1;
  const geometry = new THREE.BoxGeometry(1, 1, 1, nx, 1, nz);
  const position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal'), uv = geometry.getAttribute('uv');
  for (let i = 0; i < position.count; i++) {
    const x = xs[Math.round((position.getX(i) + .5) * nx)], z = zs[Math.round((position.getZ(i) + .5) * nz)];
    const top = position.getY(i) > 0, y = top ? y1 : y0, u = (x - x0) / (x1 - x0), w = (z - z0) / (z1 - z0), h = top ? 1 : 0;
    position.setXYZ(i, x, y, z);
    if (normal.getY(i) > .5) uv.setXY(i, u, 1 - w);
    else if (normal.getX(i) > .5) uv.setXY(i, 1 - w, h);
    else if (normal.getX(i) < -.5) uv.setXY(i, w, h);
    else if (normal.getZ(i) > .5) uv.setXY(i, u, h);
    else if (normal.getZ(i) < -.5) uv.setXY(i, 1 - u, h);
  }
  const under = geometry.groups[3], index = [...geometry.index.array];
  index.splice(under.start, under.count);
  geometry.setIndex(index);
  geometry.groups.splice(3, 1);
  for (const group of geometry.groups) if (group.start > under.start) group.start -= under.count;
  geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  return geometry;
}

// Buildings, trees, lamps and street furniture stand on their own spot of ground (landStand) instead of being
// pressed onto every step below them. The attribute holds a flag and, in the geometry's own coordinates, the origin
// of the whole design, so the parts of one model agree on where it stands (also in the depth passes, which see
// attributes only; a geometry without it reads flag 0).
export function markUpright(root) {
  root.updateMatrixWorld(true);
  const toRoot = root.matrixWorld.clone().invert(), local = new THREE.Matrix4(), at = new THREE.Vector3();
  root.traverse(n => {
    if (!n.isMesh || n.geometry.getAttribute('swUpright')) return;
    at.set(0, 0, 0).applyMatrix4(local.multiplyMatrices(toRoot, n.matrixWorld).invert());
    const count = n.geometry.getAttribute('position').count, data = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) data.set([1, at.x, at.y, at.z], i * 4);
    n.geometry.setAttribute('swUpright', new THREE.BufferAttribute(data, 4));
  });
}
