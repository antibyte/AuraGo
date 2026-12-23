// The wake map the sea samples: a world-anchored square around the boat, red = foam (0..1), green = height in metres.
//
// createWake(renderer) -> {uniforms, setTier(tier), step(dt, state|null), clear(), dispose()}
//   uniforms (shared with the sea material, sysworld-sea-shaders.js):
//     swWakeMap       the map (RG float)
//     swWakeFrame     vec4: centre x, centre z (world), 1/size, on (0 = idle, the sea ignores the map)
//     swWakeHull      vec4: hull centre x, z, forward unit vector x, z
//     swWakeHullSize  vec2: half length, half beam of the water the hull displaces (0 = none)
import * as THREE from 'three';

export function createWake() {
  const uniforms = {
    swWakeMap: { value: null }, swWakeFrame: { value: new THREE.Vector4(0, 0, 1 / 320, 0) },
    swWakeHull: { value: new THREE.Vector4(0, 0, 1, 0) }, swWakeHullSize: { value: new THREE.Vector2() },
  };
  return { uniforms, setTier() {}, step() {}, clear() {}, dispose() {} };
}
