// Lamplight indoors, worked out per pixel from the pendant pearls, light rings and coves of a room: quay pavilions,
// the halls behind the landmarks and the small roofed places. No scene lights: those would cost every other material of
// the island a term. The lamps are uniforms, so all rooms share one shader.
// `at` is where the design stands in its room; lamps are x, y, z, strength in metres from the room's origin on the ground
// (assets/system-world/island/models: pavilion.py, interiors.py, works.py, rooms.py); `box` is centre and half size of
// the space that throws light back; `day` is the lamps' share by day and `shade` what is left of the sky's light in there.
// A landmark takes the lamps of the hall inside it, but only within that hall. The residents walk in and out: they look
// up which room they stand in and get its glow without single lamps.
import { interiors } from './sysworld-layout.js';
import { LOBBIES, lobbyBounds } from './sysworld-lobbies.js';

const PAVILION = {
  lamps: [[-.6, 5.0, -2.6, 2.6], [-2.3, 5.9, -1.7, 1.3], [1.1, 6.2, -3.7, 1.5], [1.5, 5.5, -1.6, 1.1], [-2.2, 5.4, -4.0, 1.2],
    [-2.6, 3.7, 2.6, 1.2], [1.4, 3.7, 3.0, .9], [-1.8, 6.6, 3.0, 1.3]],
  box: [[0, 4.4, 0], [5.86, 4.6, 5.86]], day: .55, shade: [1.14, 1.08, .78],
};
const both = (...lamps) => lamps.flatMap(([x, y, z, s]) => [[-x, y, z, s], [x, y, z, s]]);
const ROOMS = {
  'quay-pavilion': PAVILION,
  'pavilion-door': { ...PAVILION, at: [0, .16, -5.6] },
  'pavilion-lift': { ...PAVILION, at: [4, .16, 3] },
  'lobby-agent': { lamps: [[0, 4.0, 0, 3.4], ...both([4.9, 4.2, 4.6, 1.9], [4.9, 4.2, -4.6, 1.9])], box: [[0, 3, 0], [7.6, 2.3, 7.6]] },
  'lobby-memory': { lamps: [[0, 4.9, -1, 4.2], ...both([6.6, 3.8, 3.4, 2.6], [8.3, 4.4, -3.4, 1.9], [4.2, 4.4, -7.4, 1.9])], box: [[0, 3.5, -1], [11.1, 2.8, 9.1]] },
  'lobby-integrations': { lamps: both([8, 3.2, .9, 2.2], [8, 3.7, -3.0, 1.4], [8, 3.7, 3.4, 1.2]), box: [[0, 2.6, 0], [11.1, 1.9, 4.6]] },
  'lobby-missions': { lamps: [[0, 4.3, 2.9, 3.6], ...both([7.9, 4.4, 1.9, 2.8], [10.4, 4.8, -5.0, 2.2], [3.7, 4.8, -5.0, 2.4])], box: [[0, 3.5, -1], [13.1, 2.8, 7.6]] },
  'lobby-infra': { lamps: [[0, 3.5, .3, 2.6], [0, 3.8, -5.6, 1.6], ...both([6.8, 3.8, 1.0, 1.7], [6.2, 3.8, -5.6, 1.6])], box: [[0, 2.7, -3], [10.1, 2.0, 6.1]] },
  'lobby-graph': { lamps: [[0, 3.7, 0, 4.2], ...both([5.6, 1.7, 3.6, .9], [5.6, 1.7, -3.6, .9])], box: [[0, 3, 0], [9.5, 2.3, 9.5]] },
  'meeting-charge': { lamps: both([1.41, 1.95, -1.1, .55], [2.2, 4.0, .9, .8]), box: [[0, 2.4, 0], [3.3, 2.4, 2.1]] },
  'repair-bay': { lamps: [[-.9, 2.3, -.9, .9], [.9, 2.3, -.9, .9]], box: [[0, 1.6, -.7], [2.5, 1.6, 1.2]] },
  'service-cart': { lamps: [[-.7, 2.2, .5, .32], [0, 2.2, .5, .32], [.7, 2.2, .5, .32]], box: [[0, 1.9, 0], [1.3, .8, .8]] },
};
const HALL = { day: .55, shade: [.94, .82, .68] };
// A part that moves about its own pivot, a door leaf for example, sees its hall as an even glow from both sides.
const PART = { ...HALL, lamps: [[0, 2.4, 2.6, 2.4], [0, 2.4, -2.6, 2.4]], box: [[0, 0, 0], [4, 4, 4]] };
// Loose pieces that stand in a quay pavilion as well as out of doors: they find the pavilion they are in by their place.
const LOOSE = new Set(['console', 'archive-shelf', 'cargo', 'hologram', 'telescope', 'bench']);
const HOMES = {
  'agent-spire': 'lobby-agent', 'memory-archive': 'lobby-memory', 'integration-gate': 'lobby-integrations',
  'mission-terminal': 'lobby-missions', 'compute-foundry': 'lobby-infra', 'knowledge-atrium': 'lobby-graph',
};
for (const [home, hall] of Object.entries(HOMES)) {
  Object.assign(ROOMS[hall], HALL);
  ROOMS[home] = { ...ROOMS[hall], only: 1 };
}
// centre and half size in plan space of every room a resident can enter
const INDOORS = [
  ...LOBBIES.map(l => { const [x0, z0, x1, z1] = lobbyBounds(l); return [(x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2]; }),
  ...interiors.map(room => [room.x, room.z, 5.8, 5.8]),
];
const COUNT = 8;
for (const [id, room] of Object.entries(ROOMS)) if (room.lamps.length > COUNT) throw Error('sysworld room: too many lamps in ' + id);

export const roomOf = (id, part) => id.startsWith('robot-') ? 'resident' : LOOSE.has(id) ? 'loose' : !ROOMS[id] ? '' : part && id.startsWith('lobby-') ? 'part' : id;

const VERTEX_PARS = `
varying vec3 vSwRoom, vSwRoomN;`;
const FRAGMENT_PARS = VERTEX_PARS + `
uniform vec4 swLamps[${COUNT}];
uniform vec3 swRoomMid, swRoomHalf, swRoomShade;
uniform vec2 swRoomDay;   // the lamps' share by day, 1 = only within the box`;
const LIGHT = /* glsl */`
  {
    vec3 q = abs(vSwRoom - swRoomMid) - swRoomHalf;
    float box = 1.0 - smoothstep(0.0, 0.5, max(q.x, max(q.y, q.z)));
    float inside = max(box, 1.0 - swRoomDay.y);
    if (inside > 0.0) {
      vec3 n = normalize(vSwRoomN);
      #ifdef DOUBLE_SIDED
        n *= faceDirection;
      #endif
      float e = 0.16 * box;   // light thrown back and forth between floor, walls and roof
      float glint = 0.10 * box;
      vec3 mirror = reflect(normalize(swPos - cameraPosition), n);
      for (int i = 0; i < ${COUNT}; i++) {
        vec3 d = swLamps[i].xyz - vSwRoom;
        float r2 = dot(d, d);
        float fall = swLamps[i].w / (r2 + 0.4);
        e += fall * max(dot(n, d) * inversesqrt(r2) * 0.88 + 0.12, 0.0);
        glint += fall * pow(max(dot(mirror, d) * inversesqrt(r2), 0.0), 5.0);
      }
      vec3 lamp = vec3(1.0, 0.66, 0.37) * (inside * (swRoomDay.x + 2.3 * swSky.x) * mix(0.35, 1.0, swAO));
      reflectedLight.indirectDiffuse *= mix(vec3(1.0), swRoomShade, inside);
      totalEmissiveRadiance *= 1.0 + inside * (1.0 - swSky.x) * 1.7;   // lights read as lights in the shade of a room
      reflectedLight.directDiffuse += diffuseColor.rgb * (1.0 - metalnessFactor) * lamp * e;
      reflectedLight.directSpecular += diffuseColor.rgb * metalnessFactor * lamp * glint;
    }
  }`;
const LOOSE_VERTEX = /* glsl */`
  {
    vec4 p = vec4(transformed, 1.0);
    mat3 turn = mat3(modelMatrix);
    #ifdef USE_BATCHING
      p = batchingMatrix * p; turn = turn * mat3(batchingMatrix);
    #endif
    #ifdef USE_INSTANCING
      p = instanceMatrix * p; turn = turn * mat3(instanceMatrix);
    #endif
    p = modelMatrix * p;
    vec2 home = swPavilions[0];
    for (int i = 1; i < ${interiors.length}; i++) if (distance(p.xz, swPavilions[i]) < distance(p.xz, home)) home = swPavilions[i];
    vSwRoom = p.xyz - vec3(home.x, 0.0, home.y); vSwRoomN = turn * normal;
  }
#include <project_vertex>`;
const RESIDENT_VERTEX = /* glsl */`
  {
    vec4 q4 = vec4(transformed, 1.0);
    #ifdef USE_BATCHING
      q4 = vec4((batchingMatrix * q4).xyz, 1.0);
    #endif
    vec3 p = (modelMatrix * q4).xyz;
    vSwIndoors = 0.0;
    for (int i = 0; i < ${INDOORS.length}; i++) {
      vec2 q = abs(p.xz - swIndoors[i].xy) - swIndoors[i].zw;
      vSwIndoors = max(vSwIndoors, smoothstep(0.5, -0.7, max(q.x, q.y)));
    }
  }
#include <project_vertex>`;
const RESIDENT_LIGHT = /* glsl */`
  if (vSwIndoors > 0.0) {
    float above = inverseTransformDirection(normal, viewMatrix).y;
    vec3 lamp = vec3(1.0, 0.66, 0.37) * (vSwIndoors * (0.30 + 0.16 * above) * (${HALL.day} + 2.3 * swSky.x) * mix(0.35, 1.0, swAO));
    reflectedLight.indirectDiffuse *= mix(vec3(1.0), vec3(${HALL.shade}), vSwIndoors);
    reflectedLight.directDiffuse += diffuseColor.rgb * (1.0 - metalnessFactor) * lamp;
    reflectedLight.directSpecular += diffuseColor.rgb * metalnessFactor * lamp * 0.55;
  }`;

// Adds the lamplight to a shader that already carries the surface code of sysworld-materials-shaders.js.
export function addRoomLight(shader, id, anchor) {
  if (id === 'resident') {
    shader.uniforms.swIndoors = { value: INDOORS.flat() };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform vec4 swIndoors[${INDOORS.length}];\nvarying float vSwIndoors;`)
      .replace('#include <project_vertex>', RESIDENT_VERTEX);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vSwIndoors;')
      .replace(anchor, anchor + RESIDENT_LIGHT);
    return;
  }
  const { lamps, box: [mid, half], at = [0, 0, 0], day = .16, shade = [1, 1, 1], only = 0 } = id === 'loose' ? { ...PAVILION, only: 1 } : ROOMS[id] || PART;
  Object.assign(shader.uniforms, {
    swLamps: { value: Array.from({ length: COUNT }, (_, i) => lamps[i] || [0, 0, 0, 0]).flat() },
    swRoomAt: { value: at }, swRoomMid: { value: mid }, swRoomHalf: { value: half },
    swRoomShade: { value: shade }, swRoomDay: { value: [day, only] },
  });
  if (id === 'loose') {
    shader.uniforms.swPavilions = { value: interiors.flatMap(r => [r.x, r.z]) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform vec2 swPavilions[${interiors.length}];` + VERTEX_PARS)
      .replace('#include <project_vertex>', LOOSE_VERTEX);
  } else shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 swRoomAt;' + VERTEX_PARS)
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vSwRoom = position + swRoomAt; vSwRoomN = normal;');
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>' + FRAGMENT_PARS)
    .replace(anchor, anchor + LIGHT);
}
