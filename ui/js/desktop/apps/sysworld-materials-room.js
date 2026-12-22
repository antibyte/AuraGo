// Lamplight inside the quay pavilions, worked out per pixel from their pendant pearls and the light strips under the
// gallery. No scene lights: those would cost every other material of the island a term.
// Positions are metres from the pavilion's centre on the floor of the quay (island/models/pavilion.py).
const AT = { 'quay-pavilion': [0, 0, 0], 'pavilion-door': [0, .16, -5.6], 'pavilion-lift': [4, .16, 3] };
// x, y, z, strength
const LAMPS = [[-.6, 5.0, -2.6, 2.6], [-2.3, 5.9, -1.7, 1.3], [1.1, 6.2, -3.7, 1.5], [1.5, 5.5, -1.6, 1.1], [-2.2, 5.4, -4.0, 1.2],
  [-2.6, 3.7, 2.6, 1.2], [1.4, 3.7, 3.0, .9], [-1.8, 6.6, 3.0, 1.3]];
const vec = (list, n) => `vec${n}(${list.map(v => Number(v).toFixed(3)).join(', ')})`;

export const roomOf = id => AT[id] ? id : '';

const VERTEX_PARS = `
varying vec3 vSwRoom, vSwRoomN;`;
const FRAGMENT_PARS = VERTEX_PARS + `
const vec4 SW_LAMPS[${LAMPS.length}] = vec4[${LAMPS.length}](${LAMPS.map(l => vec(l, 4)).join(', ')});`;
const LIGHT = /* glsl */`
  {
    vec3 n = normalize(vSwRoomN);
    #ifdef DOUBLE_SIDED
      n *= faceDirection;
    #endif
    float e = 0.0;
    for (int i = 0; i < ${LAMPS.length}; i++) {
      vec3 d = SW_LAMPS[i].xyz - vSwRoom;
      float r2 = dot(d, d);
      e += SW_LAMPS[i].w * max(dot(n, d) * inversesqrt(r2) * 0.88 + 0.12, 0.0) / (r2 + 0.4);
    }
    // light thrown back and forth between floor, walls and roof
    vec3 q = abs(vSwRoom - vec3(0.0, 4.4, 0.0));
    e += 0.16 * step(q.x, 5.86) * step(q.z, 5.86) * step(q.y, 4.6);
    vec3 lamp = vec3(1.0, 0.66, 0.37) * (e * (0.10 + 2.3 * swSky.x) * mix(0.35, 1.0, swAO));
    reflectedLight.directDiffuse += diffuseColor.rgb * (1.0 - metalnessFactor) * lamp;
    reflectedLight.directSpecular += diffuseColor.rgb * metalnessFactor * lamp * 0.55;
  }`;

// Adds the lamplight to a shader that already carries the surface code of sysworld-materials-shaders.js.
export function addRoomLight(shader, id, anchor) {
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>' + VERTEX_PARS)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\n  vSwRoom = position + ${vec(AT[id], 3)}; vSwRoomN = normal;`);
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>' + FRAGMENT_PARS)
    .replace(anchor, anchor + LIGHT);
}
