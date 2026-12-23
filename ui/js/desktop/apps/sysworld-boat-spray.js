// Spray from the chines and the stern.
//
// createBoatSpray({uniforms, sky}) -> {mesh, step(dt, state|null), dispose()}
//   uniforms: the sea light (nature.seaLight); sky: the sky of the current tier (nature.sky). The scene adds `mesh`
//   once, in world space.
import * as THREE from 'three';

export function createBoatSpray() {
  const mesh = new THREE.Group();
  mesh.name = 'boat-spray'; mesh.visible = false; mesh.userData.world = true;
  return { mesh, step() {}, dispose() { mesh.removeFromParent(); } };
}
