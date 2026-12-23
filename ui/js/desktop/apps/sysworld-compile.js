// Shaders compiled ahead of their first draw, off the main thread (KHR_parallel_shader_compile). three waits for a
// program the first time it draws with it, for up to two seconds with these materials; what is awaited here first
// costs the running picture nothing. Programs are shared by source, so stand-ins of a private material work too.
import * as THREE from 'three';

const SHADOW_SIDE = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide };
const lens = new THREE.PerspectiveCamera();
const listOf = value => (Array.isArray(value) ? value : [value]);

// WebGLRenderer.compile() only walks what it is given, so a bare list with the two walks is enough.
async function run(renderer, objects, world, target) {
  if (!objects.length) return;
  const list = { traverse: fn => objects.forEach(fn), traverseVisible() {} };
  const previous = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
  let pending;
  try {
    renderer.setRenderTarget(target);
    pending = renderer.compileAsync(list, lens, world || list);
  } finally { renderer.setRenderTarget(previous, face, mip); }
  await pending;
}

const quad = new THREE.PlaneGeometry(2, 2);

/**
 * Full-screen and offline materials, drawn alone. screen: those that draw straight to the canvas. geometry: what they
 * are drawn with; whether it has normals decides about the program.
 */
export async function compileMaterials(renderer, materials, { screen = [], geometry = quad } = {}) {
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
  const meshes = list => list.filter(Boolean).map(material => new THREE.Mesh(geometry, material));
  try {
    await Promise.all([run(renderer, meshes(materials), null, target), run(renderer, meshes(screen), null, null)]);
  } finally { target.dispose(); }
}

/**
 * Everything below `roots` as it will be drawn in `scene` (which supplies the lights): the materials, and the depth
 * materials of the shadow pass. The roots may still be hidden or not yet part of the scene.
 */
export async function compileObjects(renderer, scene, roots, { samples = 4 } = {}) {
  const objects = [], casters = [], stand = [], seen = new Set();
  for (const root of listOf(roots)) root?.traverse(object => {
    if (!object.material || !(object.isMesh || object.isPoints || object.isLine || object.isSprite)) return;
    if (object.layers.mask === 2 ** 31) return;   // drawn by a merged batch
    // set at draw time otherwise, which is after the program was chosen
    for (const m of listOf(object.material)) if (m.userData.coverage) m.alphaToCoverage = samples > 1;
    objects.push(object);
    if (!object.castShadow || !object.isMesh || !renderer.shadowMap.enabled) return;
    for (const m of listOf(object.material)) {
      const side = m.shadowSide ?? SHADOW_SIDE[m.side], alphaTest = m.alphaToCoverage ? .5 : m.alphaTest;
      let depth = object.customDepthMaterial;
      if (depth) Object.assign(depth, { side, alphaTest, map: m.map ?? null, alphaMap: m.alphaMap ?? null });
      else {
        const key = [side, alphaTest > 0, !!object.isInstancedMesh, !!object.isSkinnedMesh, !!object.isBatchedMesh].join();
        if (seen.has(key)) continue;
        seen.add(key);
        depth = new THREE.MeshDepthMaterial({ side, alphaTest });
        stand.push(depth);
      }
      // the same object, wearing its depth material
      casters.push(Object.create(object, { material: { value: depth } }));
    }
  });
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples });
  try {
    await Promise.all([run(renderer, objects, scene, target), run(renderer, casters, scene, target)]);
  } catch (_) { /* compiling ahead is an optimisation */ } finally {
    target.dispose();
    for (const m of stand) m.dispose();
  }
}

/** Uploads textures one per task, so no single frame carries them all. */
export async function uploadTextures(renderer, textures) {
  for (const texture of textures) {
    if (!texture?.image) continue;
    renderer.initTexture(texture);
    await new Promise(resolve => setTimeout(resolve, 0));
  }
}
