// Sun (or moon) of the island: one SunLight whose cascades are fitted and filtered here instead of by three's two
// fixed ones. Cascades sit side by side in one depth atlas; near ones refresh every frame, far ones every few frames.
// Filtering is contact-hardening: blocker search, then bilinear taps with a receiver-plane bias. Metres, world space.
// The renderer must use THREE.BasicShadowMap (the filter reads raw depth): light.attach(renderer), or post.setSun(light).
import * as THREE from 'three';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { PHASES } from './sysworld-phases.js';
import { sunShadowChunk } from './sysworld-light-shadow.js';

const TIERS = {
  low: { size: 1024, period: [1, 4], taps: 6, search: 0 },
  medium: { size: 1536, period: [1, 2, 6], taps: 12, search: 8 },
  high: { size: 2048, period: [1, 1, 3, 6], taps: 20, search: 12 },
  ultra: { size: 3072, period: [1, 1, 2, 4], taps: 32, search: 16 },
};
const CASTER_REACH = 700;       // casters this far towards the light beyond a cascade still shadow it
const PRISTINE = THREE.ShaderChunk.shadowmap_pars_fragment;
const Y = new THREE.Vector3(0, 1, 0);
const nothing = new THREE.Frustum(...Array.from({ length: 6 }, () => new THREE.Plane(new THREE.Vector3(0, 1, 0), -1e9)));

class CascadeShadow extends THREE.LightShadow {
  constructor(tier) {
    super(new THREE.OrthographicCamera(-5, 5, 5, -5, 1, 2000));
    const count = tier.period.length;
    this.isSunLightShadow = true;
    this.mapSize.set(tier.size, tier.size);
    this.autoUpdate = false;
    this.count = count;
    this.refresh = count;
    this._frameExtents.set(count, 1);
    this._viewportCount = count;
    this._cameras = [];
    this._matrices = [];
    this._frustums = [];
    this._cascadeData = [];
    this._viewports = [];
    const inset = 2 / tier.size;
    for (let i = 0; i < count; i++) {
      this._cameras.push(new THREE.OrthographicCamera());
      this._matrices.push(new THREE.Matrix4());
      this._frustums.push(new THREE.Frustum());
      this._cascadeData.push(new THREE.Vector4(1, 1, 0, 0));
      this._viewports.push(new THREE.Vector4(i + inset, inset, 1 - 2 * inset, 1 - 2 * inset));
    }
    this.atlas = null;
  }

  getCamera(i = 0) { return this._cameras[i]; }
  getMatrix(i = 0) { return this._matrices[i]; }
  getViewport(i) { return this._viewports[i]; }
  // Cascades that are not due draw nothing; the scissor below keeps their texels.
  getFrustum(i = 0) { return i < this.refresh ? this._frustums[i] : nothing; }

  // Called by three after it has made `map` and before it binds and clears it.
  updateMatrices() {
    if (this.map !== this.atlas) {
      // three would add an unused RGBA8 colour buffer of the atlas size; a single byte channel is enough
      const width = this.mapSize.x * this.count, height = this.mapSize.y;
      this.map?.depthTexture?.dispose();
      this.map?.dispose();
      const depth = new THREE.DepthTexture(width, height, THREE.UnsignedIntType);
      depth.minFilter = depth.magFilter = THREE.NearestFilter;
      this.atlas = this.map = new THREE.WebGLRenderTarget(width, height, { format: THREE.RedFormat, depthTexture: depth });
      this.refresh = this.count;
    }
    this.map.scissorTest = true;
    this.map.scissor.set(0, 0, this.mapSize.x * this.refresh, this.mapSize.y);
  }

  dispose() {
    this.map?.depthTexture?.dispose();
    super.dispose();
    this.map = this.atlas = null;
  }
}

export function createLight({ quality = 'high' } = {}) {
  const tier = TIERS[quality] || TIERS.high;
  const count = tier.period.length;
  THREE.ShaderChunk.shadowmap_pars_fragment = sunShadowChunk(PRISTINE, { count, taps: tier.taps, search: tier.search });

  const sun = new SunLight(0xffffff, 1);
  sun.shadow = new CascadeShadow(tier);
  sun.castShadow = true;
  sun.name = 'sysworld-sun';
  // What the sky's environment map lacks: sunlight thrown back up by pale paving and terraces.
  const bounce = new THREE.HemisphereLight(0x000000, 0xffffff, 1);
  bounce.name = 'sysworld-bounce';
  // Cool sky fill from opposite the golden sun: faces turned towards the sun receive none of it, so they stay
  // warm. A tilted hemisphere light is diffuse only (no blue glints on gold) and stays in the scene, black by
  // day, so no material recompiles between phases.
  const fill = new THREE.HemisphereLight(0x000000, 0x000000, 1);
  fill.name = 'sysworld-sky-fill';
  const group = new THREE.Group();
  group.name = 'sysworld-light';
  group.add(sun, bounce, fill);

  const shadow = sun.shadow;
  const direction = new THREE.Vector3(0, 1, 0), right = new THREE.Vector3(), up = new THREE.Vector3();
  const rotation = new THREE.Matrix4(), forward = new THREE.Vector3(), eye = new THREE.Vector3(), zero = new THREE.Vector3();
  const centre = new THREE.Vector3(), snapped = new THREE.Vector3();
  const fitted = Array.from({ length: count }, () => ({ centre: new THREE.Vector3(), radius: 0, age: Infinity }));
  const wanted = Array.from({ length: count }, () => ({ centre: new THREE.Vector3(), radius: 0 }));
  const splits = new Array(count + 1).fill(0);
  let nearRef = 0, farRef = 0, frames = 0, softness = .012, dirty = true;
  const drawn = new Array(count).fill(0);

  function setPhase(phase) {
    const p = typeof phase === 'string' ? PHASES[phase] : phase;
    const next = centre.fromArray(p.sun).normalize();
    if (next.distanceToSquared(direction) > 1e-8) { direction.copy(next); dirty = true; }
    sun.position.copy(direction).multiplyScalar(1000);
    sun.updateMatrixWorld();
    sun.color.setRGB(p.sunColor[0], p.sunColor[1], p.sunColor[2]);
    sun.intensity = p.sunPower;
    rotation.lookAt(direction, zero, Math.abs(direction.y) > .99 ? right.set(0, 0, 1) : Y);
    right.setFromMatrixColumn(rotation, 0);
    up.setFromMatrixColumn(rotation, 1);
    // tangent of the sun's apparent radius: wider than nature so long shadows melt visibly
    const low = 1 - Math.min(1, Math.max(0, direction.y / .7));
    softness = .010 + .010 * low + .012 * (p.stars > .5 ? 1 : 0);
    const reach = p.sunPower * Math.max(.16, direction.y) * .11;
    bounce.groundColor.setRGB(p.ground[0] * p.sunColor[0] * reach, p.ground[1] * p.sunColor[1] * reach, p.ground[2] * p.sunColor[2] * reach);
    // the sky's blue already comes with the environment map; only the night needs a lift from above
    const lift = p.stars > .5 ? 1.6 : 0;
    bounce.color.setRGB(p.zenith[0] * lift, p.zenith[1] * lift, p.zenith[2] * lift);
    const cool = p.stars > .5 ? 0 : Math.max(0, p.warmth - .1) * 13;
    fill.color.setRGB(p.zenith[0] * cool, p.zenith[1] * cool, p.zenith[2] * cool);
    fill.position.set(-direction.x, .25 * Math.hypot(direction.x, direction.z), -direction.z).normalize();
    fill.updateMatrixWorld();
  }

  // Sphere around the view slice [n, f]: its radius does not change when the camera turns, so texels stay put.
  function fit(camera, n, f, out) {
    const ty = Math.tan(camera.fov * Math.PI / 360) / camera.zoom, k2 = ty * ty * (1 + camera.aspect * camera.aspect);
    const d = Math.min(f, .5 * (n + f) * (1 + k2));
    out.radius = Math.ceil(Math.sqrt((f - d) * (f - d) + f * f * k2) * 8) / 8;
    out.centre.copy(eye).addScaledVector(forward, d);
  }

  function place(i, radius) {
    const size = shadow.mapSize.x, texel = 2 * radius / (size - 4);
    const c = wanted[i].centre;
    const x = Math.round(c.dot(right) / texel) * texel, y = Math.round(c.dot(up) / texel) * texel;
    const z = Math.round(c.dot(direction) / 8) * 8;
    snapped.set(0, 0, 0).addScaledVector(right, x).addScaledVector(up, y).addScaledVector(direction, z);
    const camera = shadow._cameras[i], half = texel * size / 2;
    camera.position.copy(snapped).addScaledVector(direction, radius + CASTER_REACH);
    camera.quaternion.setFromRotationMatrix(rotation);
    camera.left = camera.bottom = -radius;
    camera.right = camera.top = radius;
    camera.near = 1;
    camera.far = 2 * radius + CASTER_REACH + 8;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    // the viewport is the whole tile minus two texels on each side, which `radius` spans
    shadow._updateMatrix(camera, shadow._matrices[i], shadow._frustums[i], shadow._viewports[i]);
    shadow._cascadeData[i].set(texel, camera.far - camera.near, half, softness);
    fitted[i].centre.copy(snapped);
    fitted[i].radius = radius;
    fitted[i].age = 0;
    drawn[i]++;
  }

  // Steps of a quarter octave with hysteresis, so a flying camera does not resize the texels every frame.
  const stepped = (value, old) => old && value > old * .82 && value < old * 1.22 ? old : Math.pow(1.25, Math.round(Math.log(value) / Math.log(1.25)));

  function update(camera) {
    camera.updateMatrixWorld();
    eye.setFromMatrixPosition(camera.matrixWorld);
    camera.getWorldDirection(forward);
    const height = Math.max(0, eye.y - 22);
    const nextNear = stepped(Math.max(3.4, height * .9), nearRef), nextFar = stepped(Math.min(1400, 640 + height * 2.4), farRef);
    if (nextNear !== nearRef || nextFar !== farRef) { nearRef = nextNear; farRef = nextFar; dirty = true; }
    splits[0] = camera.near;
    for (let i = 1; i <= count; i++) {
      const t = i / count;
      splits[i] = nearRef * Math.pow(farRef / nearRef, t) * .96 + (nearRef + (farRef - nearRef) * t) * .04;
    }
    let due = 0;
    for (let i = 0; i < count; i++) {
      fit(camera, i ? splits[i] * .85 : splits[0], splits[i + 1], wanted[i]);
      const have = fitted[i];
      have.age++;
      const lost = have.centre.distanceTo(wanted[i].centre) + wanted[i].radius > have.radius * 1.02;
      if (dirty || !shadow.atlas || have.age >= tier.period[i] || lost) due = i + 1;
    }
    // the refreshed cascades form a prefix of the atlas
    for (let i = 0; i < due; i++) place(i, tier.period[i] > 1 ? Math.ceil(wanted[i].radius * 1.12 * 8) / 8 : wanted[i].radius);
    shadow.refresh = due;
    shadow.needsUpdate = due > 0;
    dirty = false;
    frames++;
  }

  setPhase('day');

  return {
    group, sun, bounce, fill, setPhase, update,
    shadowType: THREE.BasicShadowMap,
    attach(renderer) {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.BasicShadowMap;
      renderer.shadowMap.autoUpdate = true;
    },
    /** For volumetrics: the raw depth atlas and the cascade matrices (atlas uv + depth). */
    volume: { count, matrices: shadow._matrices, direction, get map() { return shadow.atlas?.depthTexture || null; } },
    /** Forces every cascade on the next update (after the static city changed). */
    invalidate() { dirty = true; },
    stats: () => ({
      quality, cascades: count, mapSize: shadow.mapSize.x, atlas: [shadow.mapSize.x * count, shadow.mapSize.y],
      atlasBytes: shadow.mapSize.x * count * shadow.mapSize.y * 5, splits: splits.map(v => +v.toFixed(1)),
      texel: shadow._cascadeData.map(v => +v.x.toFixed(4)), refreshed: shadow.refresh, renders: drawn.slice(), frames,
    }),
    dispose() { sun.dispose(); bounce.dispose(); fill.dispose(); group.clear(); THREE.ShaderChunk.shadowmap_pars_fragment = PRISTINE; },
  };
}
