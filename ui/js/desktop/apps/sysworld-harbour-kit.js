import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createStudios, CREW } from './sysworld-studios.js';
import { landActive, markUpright, tessellate, worldSpace } from './sysworld-land-view.js';

// The quays, bridge and civic ornament are static. Colour carries baked occlusion;
// UV.x selects masonry, inlaid light strips or the skyline's curtain walls.
function civicMaterial(daylight) {
  const material = new THREE.MeshStandardMaterial({ name: 'harbour.enamel', color: 0xffffff,
    vertexColors: true, metalness: .32, roughness: .38, side: THREE.DoubleSide });
  material.onBeforeCompile = shader => {
    shader.uniforms.coastDay = daylight;
    const varyings = 'varying float vFinish; varying vec3 vHarbour;\n';
    shader.vertexShader = varyings + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vFinish=uv.x;vHarbour=(modelMatrix*vec4(transformed,1.)).xyz;`);
    shader.fragmentShader = varyings + 'uniform float coastDay;\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      if(vFinish>3.5){
        // Distant green slopes and exposed rock share the same atmospheric tint.
        float rock=smoothstep(.15,.55,1.-abs(inverseTransformDirection(normal,viewMatrix).y));
        float layer=smoothstep(0.,74.,vHarbour.y);
        diffuseColor.rgb*=.16;
        totalEmissiveRadiance+=mix(vec3(.026,.079,.084),vec3(.11,.145,.19),rock)
          *(.12+.88*coastDay)*(.68+.32*layer);
      }else if(vFinish>1.5){
        vec2 face=vec2(vHarbour.x*.49+vHarbour.z*.47,vHarbour.y*.33);
        vec2 cell=floor(face);
        float seed=fract(sin(dot(cell,vec2(37.19,59.31)))*1713.22);
        vec2 tile=fract(face);
        float glass=step(.16,tile.x)*step(.21,tile.y)*step(tile.y,.91);
        float floorTone=fract(sin(dot(vec2(floor(face.x*.12),cell.y),vec2(17.25,4.76)))*782.8);
        vec3 lamps=mix(vec3(.25,.79,.98),vec3(1.,.57,.22),smoothstep(.41,.69,floorTone));
        float shade=mix(.56,1.,smoothstep(.1,.77,tile.y));
        totalEmissiveRadiance+=glass*lamps*step(.48,seed)*(.88-.82*coastDay)*shade;
        diffuseColor.rgb*=.4+glass*(.29+seed*.54);
      }else if(vFinish>.5){
        totalEmissiveRadiance+=diffuseColor.rgb*(1.04-.37*coastDay);
      }else{
        totalEmissiveRadiance+=diffuseColor.rgb*(1.-coastDay)*.085;
      }`);
  };
  return material;
}

// Two lanes on the distant cable-stayed bridge, in the coordinates of crossing()
// in harbour_skyline.py. Fixed phase offsets keep each lane in order. The clock
// is shared with the airship, so pausing freezes all the pairs of lights.
function crossingLights(clock, daylight) {
  const lamps = [];
  for (const lane of [-1, 1]) for (let i = 0; i < 13; i++) {
    const phase = (i + .31*Math.sin(i*1.72 + lane)) / 13;
    for (const end of [-1, 1]) for (const side of [-1, 1]) lamps.push(phase, lane, end, side);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(lamps.length/4*3), 3));
  geometry.setAttribute('lamp', new THREE.Float32BufferAttribute(lamps, 4));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(-286.56, 12.62, -92.05), 167);
  const material = new THREE.ShaderMaterial({
    uniforms: { clock, daylight }, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    vertexShader: `
      attribute vec4 lamp;
      uniform float clock, daylight;
      varying vec3 colour;
      void main(){
        float lane=lamp.y, at=fract(lamp.x+clock*lane*(.038+lane*.004));
        float x=3.+at*318.+lane*lamp.z*2.08;
        float y=lane*2.16+lamp.w*.83;
        vec3 p=vec3(-144.-x*.88-y*.475,12.64,-169.+x*.475-y*.88);
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(1950./max(1.,-mv.z),2.,10.);
        float f=smoothstep(.0,.046,min(at,1.-at));
        colour=mix(vec3(1.,.045,.012),vec3(.61,.85,1.),step(.0,lamp.z))*f*(1.-daylight);
      }`,
    fragmentShader: `
      varying vec3 colour;
      void main(){
        vec2 p=gl_PointCoord-.5;
        float r=dot(p,p);
        gl_FragColor=vec4(colour*(exp(-r*22.)*.64+exp(-r*125.)*2.9),1.);
      }`,
  });
  const points = new THREE.Points(geometry, material);
  points.name = 'bridge-running-lights';
  points.visible = false;
  return points;
}

// The passenger ship flies offshore, outside the hover flight box. The ship is
// authored bow +Z. Its bearing follows the tangent of an ellipse, including turns.
export function airshipPose(seconds, target) {
  const a = -1.87 - seconds * .027, z = -6 + 240 * Math.cos(a);
  const ramp = THREE.MathUtils.clamp((-z - 46) / 179, 0, 1);
  const climb = ramp * ramp * (3 - 2 * ramp);
  const dx = -246 * Math.cos(a), dz = 240 * Math.sin(a);
  const dy = -8 * Math.cos(2 * a) - 65 * 6 * ramp * (1 - ramp) * dz / 179;
  target.position.set(246 * Math.sin(a), 71 + 65 * climb + 4 * Math.sin(2 * a), z);
  target.rotation.set(-Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(dx, dz), .042 + .024 * Math.sin(a), 'YXZ');
}

// gltfpack quantizes POSITION relative to the mesh node. Apply that transform
// exactly once, in floating point, before instancing or rotating about a joint.
export function unpackHarbourMesh(root) {
  root.updateMatrixWorld(true);
  const mesh = root.getObjectByProperty('isMesh', true);
  if (!mesh) throw Error('Empty harbour model');
  const { geometry, material } = mesh;
  for (const attr of ['position', 'normal']) {
    const source = geometry.getAttribute(attr);
    const floats = new THREE.BufferAttribute(new Float32Array(source.count * 3), 3);
    for (let i = 0; i < source.count; i++) floats.setXYZ(i, source.getX(i), source.getY(i), source.getZ(i));
    geometry.setAttribute(attr, floats);
  }
  geometry.applyMatrix4(mesh.matrixWorld);
  const map = material.map;
  material.dispose();
  return { geometry, map };
}

function release(asset) {
  asset.geometry.dispose();
  asset.map?.dispose();
  asset.map?.image?.close?.();
}

// backdrop: false leaves out the far coasts, the strait bridge and its lights (the island replaces them).
export function createHarbourKit(scene, windows, { resourceURL, signal, onReady, backdrop = true }) {
  const studios = createStudios(scene, windows), cache = new Map(), models = new Map();
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const daylight = { value: 1 }, civic = civicMaterial(daylight);
  const livery = new THREE.MeshStandardMaterial({ name: 'harbour.meridian', roughness: .39, metalness: .23 });
  let generation = 0, bytes = 0, failures = 0, disposed = false, ship = null;
  const container = new THREE.Group();
  container.name = 'harbour-architecture';
  const traffic = crossingLights(windows.uniforms.winTime, daylight);
  if (backdrop) container.add(traffic);
  scene.add(container);
  function load(id, lod) {
    const key = id + '.lod' + lod + '.glb';
    if (!cache.has(key)) cache.set(key, (async () => {
      const response = await fetch(resourceURL('/3d/system-world/v4/' + key), { signal });
      if (!response.ok) throw Error('Harbour kit unavailable');
      const buf = await response.arrayBuffer();
      await MeshoptDecoder.ready;
      if (disposed) return null;
      const gltf = await loader.parseAsync(buf, '');
      const asset = unpackHarbourMesh(gltf.scene);
      // Quay pieces and district overlays have long edges; split them so they follow the ground.
      if (landActive() && id !== 'meridian') { const shaped = tessellate(asset.geometry, 2.5); if (shaped !== asset.geometry) { asset.geometry.dispose(); asset.geometry = shaped; } }
      if (disposed) { release(asset); return null; }
      bytes += buf.byteLength;
      return asset;
    })().catch(() => {
      cache.delete(key);
      if (!disposed) failures++;
      return null;
    }));
    return cache.get(key);
  }
  // Over the island the airship keeps clear of the massif.
  function fly() { airshipPose(windows.uniforms.winTime.value, ship); if (!backdrop) ship.position.y += 30; }
  function place(id, asset, x, z) {
    const flying = id === 'meridian';
    const old = models.get(id);
    if (old?.geometry === asset.geometry) return;
    if (old) container.remove(old);
    const mesh = new THREE.Mesh(asset.geometry, flying ? livery : civic);
    mesh.name = 'harbour-' + id;
    mesh.position.set(x, 0, z);
    mesh.castShadow = mesh.receiveShadow = !flying && id !== 'estuary' && id !== 'strait';
    if (!backdrop && !flying && id !== 'pavilions') markUpright(mesh);   // on the ground of their building
    if (flying) {
      ship = mesh;
      // The airship flies far out, where plan space is not defined: it is a world-space object.
      if (!backdrop) worldSpace(ship);
      livery.map = livery.emissiveMap = asset.map;
      livery.needsUpdate = true;
      ship.scale.setScalar(44);
      fly();
    }
    models.set(id, mesh);
    container.add(mesh);
  }
  function setTier(tier, districts) {
    const token = ++generation, lod = tier === 'low' ? 2 : tier === 'medium' ? 1 : 0;
    traffic.userData.enabled = lod < 2;
    studios.setTier(tier);
    if (ship) ship.visible = lod !== 2;
    const entries = [...districts, { id: 'pavilions', x: 0, z: 0 }];
    if (backdrop) entries.push({ id: 'estuary', x: 0, z: 0 }, { id: 'strait', x: 0, z: 0 });
    // the airship belongs to the old skyline; the island has its own sky
    if (lod !== 2 && backdrop) entries.push({ id: 'meridian', x: 0, z: 0 });
    Promise.all(entries.map(({ id }) => load(id, id === 'meridian' && tier !== 'ultra' ? lod + 1 : lod)))
      .then(assets => {
        if (disposed || generation !== token) return;
        assets.forEach((asset, i) => { if (asset) place(entries[i].id, asset, entries[i].x, entries[i].z); });
        onReady();
      });
    if (lod === 2) return;
    const enamel = CREW.map(id => load(id, 2));
    for (let i = 2; i >= lod; i--) {
      const figures = CREW.map(async (id, index) => {
        const [asset, base] = await Promise.all([load(id, i), enamel[index]]);
        return asset && base?.map ? { geometry: asset.geometry, map: base.map } : null;
      });
      Promise.all([load('studio', i), ...figures]).then(([room, ...crew]) => {
        if (!disposed && generation === token) studios.install(i, room, crew);
      });
    }
  }
  return {
    setTier,
    invalidate: studios.invalidate,
    update(camera, day, view = camera) {
      daylight.value = day;
      traffic.visible = day < .89 && traffic.userData.enabled && models.has('strait');
      if (ship?.visible) {
        fly();
        livery.emissive.setRGB(1., .68, .39).multiplyScalar(1.24 - 1.18 * day);
      }
      studios.update(camera, day, view);
    },
    bytes: () => bytes,
    stats: () => ({ assets: models.size, bytes, failures, studios: studios.stats() }),
    dispose() {
      disposed = true;
      studios.dispose();
      container.removeFromParent();
      container.clear();
      models.clear();
      traffic.geometry.dispose();
      traffic.material.dispose();
      civic.dispose();
      livery.dispose();
      for (const pending of cache.values()) pending.then(asset => { if (asset) release(asset); });
      cache.clear();
    },
  };
}
