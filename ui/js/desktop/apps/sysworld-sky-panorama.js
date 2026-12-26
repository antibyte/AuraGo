// Builds the noise and shape volumes once, then paints cloud panoramas as a list of small tile jobs.
import * as THREE from 'three';
import { buildShapes, placeClouds, seeded } from './sysworld-sky-field.js';
import { retireMaterials } from './sysworld-compile.js';
import { PANO_FLOOR } from './sysworld-sky-shaders.js';
import { QUAD_VERTEX, NOISE_FRAGMENT, SHAPE_FRAGMENT, CLOUD_VERTEX, CLOUD_FRAGMENT, CIRRUS_FRAGMENT } from './sysworld-sky-paint-shaders.js';

const HALF_PI = Math.PI / 2, TAU = Math.PI * 2;
const SHAPE_VOXELS = [128, 80, 96];
const DRIFT = .00042;            // radians per second the cloud field turns
const BOIL = .0007;              // shape units per second the billows roll

export const TIERS = {
  low: { width: 1536, height: 384, noise: 96, steps: 90, shadow: 5, env: 256, budget: .45 },
  medium: { width: 2048, height: 512, noise: 128, steps: 120, shadow: 6, env: 256, budget: .7 },
  high: { width: 4096, height: 1024, noise: 128, steps: 160, shadow: 6, env: 512, budget: 1 },
  ultra: { width: 4096, height: 1024, noise: 128, steps: 220, shadow: 8, env: 512, budget: 1.5 },
};

export function createScreen(renderer) {
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  mesh.frustumCulled = false;
  return {
    geometry: mesh.geometry,      // compile ahead with this one: its normals are part of the program
    retire: materials => retireMaterials(renderer, materials),
    draw(material, target, layer = 0) {
      mesh.material = material;
      renderer.setRenderTarget(target, layer);
      renderer.render(mesh, camera);
    },
    dispose() { mesh.geometry.dispose(); },
  };
}

export function pass(fragment, uniforms, vertex = QUAD_VERTEX, extra = {}) {
  return new THREE.ShaderMaterial({
    vertexShader: vertex, fragmentShader: fragment, uniforms,
    depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending, ...extra,
  });
}

function volume(width, height, depth, { wrapR, ...options }) {
  const target = new THREE.WebGL3DRenderTarget(width, height, depth, {
    depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, ...options,
  });
  if (wrapR) target.texture.wrapR = wrapR;     // only 3D textures know it
  return target;
}

export function createVolumes(screen, tier, warm) {
  const repeat = { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, wrapR: THREE.RepeatWrapping };
  const noise = volume(tier.noise, tier.noise, tier.noise, repeat), detail = volume(32, 32, 32, repeat);
  const noiseMaterial = pass(NOISE_FRAGMENT, { uSlice: { value: 0 }, uKind: { value: 0 }, uNine: { value: 27 }, uFour: { value: 4 } });
  const shapes = buildShapes(), [vx, vy, vz] = SHAPE_VOXELS;
  const atlas = volume(vx, vy, vz * shapes.length, { format: THREE.RedFormat });
  const puffs = new Float32Array(shapes[0].puffs.length);
  const shapeMaterial = pass(SHAPE_FRAGMENT, {
    uPuffs: { value: puffs }, uCount: { value: 0 }, uMin: { value: new THREE.Vector3() }, uSize: { value: new THREE.Vector3() }, uZ: { value: 0 },
  });
  // the painter's materials join the same batch: with parallel shader compilation they cost almost nothing extra
  const painter = createPainter(screen, { noise, detail, atlas, shapes }, tier);
  warm([noiseMaterial, shapeMaterial, ...painter.materials]);
  for (const [target, size, kind] of [[noise, tier.noise, 0], [detail, 32, 1]]) {
    noiseMaterial.uniforms.uKind.value = kind;
    for (let z = 0; z < size; z++) {
      noiseMaterial.uniforms.uSlice.value = (z + .5) / size;
      screen.draw(noiseMaterial, target, z);
    }
  }

  const u = shapeMaterial.uniforms;
  shapes.forEach((shape, slot) => {
    u.uMin.value.fromArray(shape.min);
    u.uSize.value.set(shape.max[0] - shape.min[0], shape.max[1] - shape.min[1], shape.max[2] - shape.min[2]);
    for (let z = 0; z < vz; z++) {
      u.uZ.value = (z + .5) / vz;
      // only the puffs that can reach this slice
      const pz = shape.min[2] + (shape.max[2] - shape.min[2]) * u.uZ.value;
      let n = 0;
      for (let i = 0; i < shape.count; i++) {
        if (Math.abs(shape.puffs[i * 4 + 2] - pz) > shape.puffs[i * 4 + 3] + .3) continue;
        puffs.set(shape.puffs.subarray(i * 4, i * 4 + 4), n++ * 4);
      }
      u.uCount.value = n;
      screen.draw(shapeMaterial, atlas, slot * vz + z);
    }
  });
  screen.retire([noiseMaterial, shapeMaterial]);
  return {
    noise, detail, atlas, shapes, painter,
    bytes: (tier.noise ** 3 + 32 ** 3) * 4 + vx * vy * vz * shapes.length,
    dispose() { noise.dispose(); detail.dispose(); atlas.dispose(); },
  };
}

function createPainter(screen, volumes, tier) {
  const { width, height } = tier;
  const clouds = placeClouds(), rnd = seeded(99);
  const premultiplied = {
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, transparent: true,
  };
  const shared = {
    uNoise: { value: volumes.noise.texture }, uDetail: { value: volumes.detail.texture }, uSun: { value: new THREE.Vector3(0, 1, 0) },
    uAir: { value: 80 }, uSwallow: { value: .85 },
  };
  const rect = { value: new THREE.Vector4(0, 0, 1, 1) };
  const cloudMaterial = pass(CLOUD_FRAGMENT, {
    ...shared, uShapes: { value: volumes.atlas.texture }, uRect: rect,
    uCentre: { value: new THREE.Vector3() }, uScale: { value: new THREE.Vector3() }, uYaw: { value: new THREE.Vector2(1, 0) },
    uMin: { value: new THREE.Vector3() }, uMax: { value: new THREE.Vector3() }, uSlot: { value: 0 }, uSlots: { value: volumes.shapes.length },
    uArtSun: { value: new THREE.Vector3() }, uSeed: { value: new THREE.Vector3() }, uTexel: { value: TAU / width },
    uSteps: { value: tier.steps }, uShadowSteps: { value: tier.shadow }, uRagged: { value: 0 },
  }, CLOUD_VERTEX, premultiplied);
  const cirrusMaterial = pass(CIRRUS_FRAGMENT, { ...shared, uRect: rect, uTime: { value: 0 }, uAmount: { value: .5 } }, CLOUD_VERTEX, premultiplied);

  const sun = new THREE.Vector3(), artSun = new THREE.Vector3(), flat = new THREE.Vector3(), point = new THREE.Vector3();
  const vOf = el => Math.sqrt(Math.min(1, Math.max(0, (el - PANO_FLOOR) / (HALF_PI - PANO_FLOOR))));

  // Where a cloud is at a given time, and the panorama rectangle it covers.
  function prepare(cloud, turn, boil) {
    const shape = volumes.shapes[cloud.shape];
    const az = cloud.az + turn, yaw = -az + cloud.yaw;
    const scale = [cloud.size * cloud.mirror * cloud.wide, cloud.size * cloud.tall, cloud.size];
    // the earth falls away under distant clouds
    const centre = [Math.sin(az) * cloud.dist, cloud.base - cloud.dist * cloud.dist / 12742, -Math.cos(az) * cloud.dist];
    const c = Math.cos(yaw), s = Math.sin(yaw);
    let a0 = Math.PI, a1 = -Math.PI, e0 = HALF_PI, e1 = -HALF_PI, overhead = false;
    for (let n = 0; n < 125; n++) {
      // a 5 x 5 x 5 lattice through the box
      const x = (shape.min[0] + (shape.max[0] - shape.min[0]) * (n % 5) / 4) * scale[0];
      const y = (shape.min[1] + (shape.max[1] - shape.min[1]) * (Math.floor(n / 5) % 5) / 4) * scale[1];
      const z = (shape.min[2] + (shape.max[2] - shape.min[2]) * Math.floor(n / 25) / 4) * scale[2];
      point.set(centre[0] + c * x + s * z, centre[1] + y, centre[2] - s * x + c * z);
      let rel = Math.atan2(point.x, -point.z) - az;
      rel = Math.atan2(Math.sin(rel), Math.cos(rel));
      a0 = Math.min(a0, rel); a1 = Math.max(a1, rel);
      const el = Math.atan2(point.y, Math.hypot(point.x, point.z));
      e0 = Math.min(e0, el); e1 = Math.max(e1, el);
    }
    if (cloud.dist < cloud.size * 1.8) { overhead = true; e1 = HALF_PI; }
    if (overhead) { a0 = -Math.PI; a1 = Math.PI; }
    const margin = .012;
    const u0 = (az + a0 - margin) / TAU + .5, u1 = (az + a1 + margin) / TAU + .5;
    const shift = Math.floor(u0);
    return {
      cloud, shape, centre, scale, c, s, u0: u0 - shift, u1: overhead ? u0 - shift + 1 : u1 - shift,
      v0: vOf(e0 - margin), v1: vOf(e1 + margin),
      seed: [cloud.noise[0] + boil, cloud.noise[1], cloud.noise[2] + boil * .4],
    };
  }

  function uniformsFor(item) {
    const u = cloudMaterial.uniforms, { shape, cloud } = item;
    u.uCentre.value.fromArray(item.centre);
    u.uScale.value.fromArray(item.scale);
    u.uYaw.value.set(item.c, item.s);
    u.uMin.value.fromArray(shape.min); u.uMax.value.fromArray(shape.max);
    u.uSlot.value = cloud.shape;
    u.uRagged.value = 1 - THREE.MathUtils.smoothstep(cloud.size, .2, .95);
    u.uSeed.value.fromArray(item.seed);
    // Art direction: swing the light towards the viewer's side so faces turned to us still model, except near the
    // sun where the backlit rim is wanted, and lift a grazing sun so the crowns catch it.
    flat.set(item.centre[0], 0, item.centre[2]).normalize();
    const near = THREE.MathUtils.smoothstep(flat.x * sun.x + flat.z * sun.z, .35, .9);
    artSun.copy(sun).addScaledVector(flat, -.55 * (1 - near));
    artSun.y += .16;
    u.uArtSun.value.copy(artSun).normalize();
  }

  // A plan is everything needed to paint one panorama: the frozen sun and every tile job.
  function plan(phase, time) {
    const turn = DRIFT * time, boil = BOIL * time;
    const frozen = { sun: new THREE.Vector3().fromArray(phase.sun).normalize(), cover: phase.cloudCover, veil: .38 - .18 * phase.stars };
    sun.copy(frozen.sun);
    const jobs = [{ kind: 'clear' }];
    const tileW = width / 16, tileH = height / 8;
    for (let j = 0; j < 8; j++) for (let i = 0; i < 16; i++) {
      // cirrus costs less than half of what a cumulus texel does
      jobs.push({ kind: 'cirrus', rect: [i / 16, j / 8, (i + 1) / 16, (j + 1) / 8], cost: tileW * tileH * .45 });
    }
    const visible = clouds.filter(cloud => cloud.rank < frozen.cover * 1.55).sort((a, b) => b.dist - a.dist);
    visible.forEach(cloud => {
      const item = prepare(cloud, turn, boil);
      const spans = item.u1 > 1 ? [[item.u0, 1], [0, item.u1 - 1]] : [[item.u0, item.u1]];
      for (const [a, b] of spans) {
        const nx = Math.max(1, Math.ceil((b - a) * width / 128)), ny = Math.max(1, Math.ceil((item.v1 - item.v0) * height / 80));
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
          const r = [a + (b - a) * i / nx, item.v0 + (item.v1 - item.v0) * j / ny, a + (b - a) * (i + 1) / nx, item.v0 + (item.v1 - item.v0) * (j + 1) / ny];
          // near clouds fill their rectangle and march further, so their texels weigh more
          jobs.push({ kind: 'cloud', item, rect: r, cost: (r[2] - r[0]) * width * (r[3] - r[1]) * height * (cloud.dist < 9 ? 1.8 : 1) });
        }
      }
    });
    frozen.jobs = jobs;
    frozen.next = 0;
    frozen.time = time;
    frozen.cirrus = rnd() * .001 + time * .006;
    return frozen;
  }

  // Runs jobs until the budget (in weighted texels) is spent; returns true when the panorama is complete.
  function paint(work, target, budget) {
    sun.copy(work.sun);
    shared.uSun.value.copy(work.sun);
    let spent = 0;
    while (work.next < work.jobs.length && spent < budget) {
      const job = work.jobs[work.next++];
      if (job.kind === 'clear') {
        screen.clear(target);
        continue;
      }
      rect.value.fromArray(job.rect);
      if (job.kind === 'cirrus') {
        cirrusMaterial.uniforms.uTime.value = work.cirrus;
        cirrusMaterial.uniforms.uAmount.value = work.veil;
        screen.draw(cirrusMaterial, target);
      } else {
        uniformsFor(job.item);
        screen.draw(cloudMaterial, target);
      }
      spent += job.cost;
    }
    return work.next >= work.jobs.length;
  }

  return {
    plan, paint, drift: DRIFT, count: clouds.length, materials: [cloudMaterial, cirrusMaterial],
    setAir(km, swallow) { shared.uAir.value = km; shared.uSwallow.value = swallow; },
    dispose() { cloudMaterial.dispose(); cirrusMaterial.dispose(); },
  };
}
