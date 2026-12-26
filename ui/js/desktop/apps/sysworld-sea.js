import * as THREE from 'three';
import { PHASES } from './sysworld-phases.js';
import { createSeaField } from './sysworld-sea-field.js';
import { createSeaTextures, createSunShadow } from './sysworld-sea-textures.js';
import { createSeaHeight } from './sysworld-sea-waves.js';
import { SHORE_GLSL, MESH_WAVES, idleWake, seaVertexShader, seaFragmentShader } from './sysworld-sea-shaders.js';
// The sea of the island: a camera-centred polar grid out to 6 km, world space. It draws after the opaque scene and
// reads that scene's colour and depth (grab) for refraction and reflections. World metres, sea level y = 0.

const REACH = 6000, FROZEN_TIME = 12;
const TIERS = {
  low: { rings: 170, segments: 220, waves: 4, ssr: 0, layers: 2, plainWake: true },
  medium: { rings: 220, segments: 300, waves: 6, ssr: 0, layers: 2 },
  high: { rings: 300, segments: 384, waves: 8, ssr: 18, layers: 3 },
  ultra: { rings: 400, segments: 512, waves: 8, ssr: 30, layers: 3 },
};

// Indices run sector by sector, so a draw range covers one wedge of the circle.
function polarGeometry(rings, segments) {
  const columns = segments + 1;
  const position = new Float32Array(columns * (rings + 1) * 3);
  for (let j = 0, p = 0; j < columns; j++) for (let i = 0; i <= rings; i++, p += 3) { position[p] = i; position[p + 1] = j - segments / 2; }
  const index = new Uint32Array((columns - 1) * rings * 6);
  for (let j = 0, k = 0; j < columns - 1; j++) for (let i = 0; i < rings; i++) {
    const a = j * (rings + 1) + i, b = a + rings + 1;
    index[k++] = a; index[k++] = b; index[k++] = a + 1; index[k++] = a + 1; index[k++] = b; index[k++] = b + 1;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  return { geometry, perColumn: rings * 6, bytes: position.byteLength + index.byteLength };
}

const uniformOf = (value, fallback) => value && typeof value === 'object' && 'value' in value ? value : { value: value ?? fallback };

export function createSea({ renderer, island, quality = 'high', reduced = false, sky, grabUniforms = {}, wake = null }) {
  const tier = TIERS[quality] || TIERS.high;
  const field = createSeaField(island);
  const textures = createSeaTextures(renderer, quality);
  const shadow = createSunShadow(renderer, field);
  const grid = polarGeometry(tier.rings, tier.segments);
  const step = Math.PI * 2 / tier.segments;

  const clock = { value: FROZEN_TIME };
  const shore = {
    swSeaField: { value: field.texture },
    swSeaFieldXf: { value: new THREE.Vector4(field.centre[0], field.centre[1], 1 / field.size, field.size) },
    swSeaClock: clock,
  };
  const grab = {
    swSeaColor: { value: null }, swSeaDepth: { value: null }, swSeaResolution: { value: new THREE.Vector2(1, 1) },
  };
  function setGrab(source = {}) {
    if (source.colorTexture !== undefined) uniforms.swSeaColor.value = uniformOf(source.colorTexture).value;
    if (source.depthTexture !== undefined) uniforms.swSeaDepth.value = uniformOf(source.depthTexture).value;
    if (source.resolution !== undefined) uniforms.swSeaResolution.value.copy(uniformOf(source.resolution).value);
  }
  const uniforms = {
    ...(sky?.uniforms || {}), ...shore, ...(wake?.uniforms || idleWake()),
    // Uniform objects handed in by the pipeline are shared, so a resize needs no call.
    swSeaColor: grabUniforms.colorTexture?.value !== undefined ? grabUniforms.colorTexture : grab.swSeaColor,
    swSeaDepth: grabUniforms.depthTexture?.value !== undefined ? grabUniforms.depthTexture : grab.swSeaDepth,
    swSeaResolution: grabUniforms.resolution?.value !== undefined ? grabUniforms.resolution : grab.swSeaResolution,
    swSeaSlopesA: { value: textures.slopesA }, swSeaSlopesB: { value: textures.slopesB }, swSeaPattern: { value: textures.pattern },
    swSeaShadow: { value: shadow.texture },
    swSeaViewProj: { value: new THREE.Matrix4() }, swSeaInvViewProj: { value: new THREE.Matrix4() }, swSeaProj: { value: new THREE.Vector2(-1, -1) },
    swSeaGrid: { value: new THREE.Vector4(0, 0, 18, .02) }, swSeaPolar: { value: new THREE.Vector2(0, step) },
    swSeaSun: { value: new THREE.Vector3(0, 1, 0) }, swSeaSunLight: { value: new THREE.Color() },
    swSeaDeepColor: { value: new THREE.Color() }, swSeaShallowColor: { value: new THREE.Color() }, swSeaScatterColor: { value: new THREE.Color() },
    swSeaDebug: { value: 0 },
  };
  // Plain values (not uniform objects) are copied now and again through setGrab().
  if (grabUniforms.colorTexture  && grabUniforms.colorTexture.value === undefined) setGrab(grabUniforms);

  const material = new THREE.ShaderMaterial({
    name: 'sysworld-sea', uniforms, defines: { SW_WORLD: '' },
    vertexShader: seaVertexShader(tier.waves, tier.plainWake),
    fragmentShader: seaFragmentShader({
      waves: tier.waves, ssr: tier.ssr, layers: tier.layers, plainWake: tier.plainWake,
      skyGlsl: sky?.glsl || 'vec3 skyRadiance(vec3 dir){return mix(vec3(0.42,0.62,0.86),vec3(0.045,0.15,0.42),pow(clamp(dir.y,0.0,1.0),0.5));}vec3 skyRadianceCone(vec3 dir,vec3 up,vec3 low){return skyRadiance(dir);}',
    }),
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(grid.geometry, material);
  mesh.name = 'sysworld-sea';
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  mesh.matrixAutoUpdate = false;
  mesh.userData.world = material.userData.world = true;

  function setPhase(phase) {
    const p = typeof phase === 'string' ? PHASES[phase] : phase;
    const sun = uniforms.swSeaSun.value.fromArray(p.sun).normalize();
    uniforms.swSeaSunLight.value.fromArray(p.sunColor).multiplyScalar(p.sunPower);
    uniforms.swSeaDeepColor.value.fromArray(p.seaDeep);
    uniforms.swSeaShallowColor.value.fromArray(p.seaShallow);
    uniforms.swSeaScatterColor.value.fromArray(p.seaScatter);
    shadow.set(sun);
  }
  setPhase('day');

  const eye = new THREE.Vector3(), forward = new THREE.Vector3(), corner = new THREE.Vector3();
  const frustum = [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1]];
  let drawn = tier.segments, elapsedNow = FROZEN_TIME;

  // The wedge of the circle that the view can reach (all of it when looking steeply down).
  function cull(camera) {
    camera.getWorldDirection(forward);
    const flat = Math.hypot(forward.x, forward.z), heading = Math.atan2(forward.z, forward.x);
    let spread = 0;
    if (flat < .25) spread = Math.PI;
    else for (const [x, y] of frustum) {
      corner.set(x, y, .5).unproject(camera).sub(eye);
      const length = Math.hypot(corner.x, corner.z);
      if (length < .2 * Math.abs(corner.y)) { spread = Math.PI; break; }
      let a = Math.atan2(corner.z, corner.x) - heading;
      a = Math.atan2(Math.sin(a), Math.cos(a));
      spread = Math.max(spread, Math.abs(a));
    }
    const half = Math.min(tier.segments / 2, Math.ceil((spread + .14) / step));
    drawn = half * 2;
    // Snapping the wedge to whole sectors keeps every vertex in place while the camera turns.
    const turn = Math.round(heading / step);
    uniforms.swSeaPolar.value.x = turn * step;
    grid.geometry.setDrawRange((tier.segments / 2 - half) * grid.perColumn, drawn * grid.perColumn);
  }

  function update(dt, elapsed, camera) {
    elapsedNow = reduced ? FROZEN_TIME : elapsed;
    clock.value = elapsedNow;
    camera.updateMatrixWorld();
    eye.setFromMatrixPosition(camera.matrixWorld);
    const height = Math.max(16, Math.abs(eye.y) * .9);
    uniforms.swSeaGrid.value.set(eye.x, eye.z, height, Math.asinh(REACH / height) / tier.rings);
    uniforms.swSeaViewProj.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    uniforms.swSeaInvViewProj.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    uniforms.swSeaProj.value.set(camera.projectionMatrix.elements[10], camera.projectionMatrix.elements[14]);
    cull(camera);
  }

  const height = createSeaHeight(field, Math.min(tier.waves, MESH_WAVES));
  return {
    mesh, update, setPhase, setGrab,
    // Surface height (m) above world (x, z) at time t (s), for hulls and floats.
    seaHeight: (x, z, t) => height(x, z, reduced ? FROZEN_TIME : t),
    wetnessGLSL: SHORE_GLSL,
    wetnessUniforms: shore,
    shoreDistance: field.distanceAt,
    stats: () => ({
      triangles: drawn * tier.rings * 2, vertices: (drawn + 1) * (tier.rings + 1), drawCalls: 1,
      textureBytes: field.bytes + textures.bytes + shadow.bytes, bufferBytes: grid.bytes, fieldBuildMs: field.buildMs, quality, time: elapsedNow,
    }),
    dispose() { grid.geometry.dispose(); material.dispose(); field.dispose(); textures.dispose(); shadow.dispose(); },
  };
}
