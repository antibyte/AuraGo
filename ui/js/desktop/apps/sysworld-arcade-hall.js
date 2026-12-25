// The games hall at the quay (sysworld-furnishing.js HALL_PLACE) and the four cabinets in it.
//
// createArcadeHall({group, load, addStop, traffic, onSound, reduced}) -> {start(), setTier(tier),
//   setAttract(id, canvas), quad(id), update(dt, view, night), dispose()}
//   load(id, lod) resolves an upright plan-space kit copy. Stops have kind 'cabinet', ids 'galaxa', 'corallo',
//   'regatta', 'pinball', with `screen` {exitKey:false, quad} (E is a game key there). quad(id) are the glass corners
//   in world metres. setAttract(id, canvas) puts a picture on the screen of cabinet `id` and ignores other ids. The
//   canvas may carry swFrame(seconds) -> true when it repainted (called at 20 fps while the cabinet is near and in
//   view, never under reduced motion) and swStill() (paint the resting picture). The id 'pinball-score' is the little
//   score window above the playfield.
import * as THREE from 'three';
import { standPoint } from './sysworld-land.js';
import { planQuad } from './sysworld-stops.js';
import { HALL_PLACE } from './sysworld-furnishing.js';
import { groundHeight } from './sysworld-exploration.js';

const FLOOR = .022;            // top of the carpet slab above the ground
const GROWN = 1.25;            // the cabinets stand this much larger than built: a visitor's eye is 2.4 m up
const NEAR = 28, FAR = 32;     // hysteresis of the detail switch, metres from the middle of the hall
const WATCH = 14, FRAME = 1 / 20;
const ART = '/3d/system-world/arcade/', PINBALL_ART = '/3d/pinball/v1/';
const ATLAS = 2048, BLEED = 4;
// Cells of the one art picture: x, y, width, height, source and how much of it glows by itself.
const CELLS = {
  'galaxa-side': [4, 4, 504, 760, ART + 'galaxa-side.webp', .1],
  'corallo-side': [516, 4, 504, 760, ART + 'corallo-side.webp', .1],
  'regatta-side': [1028, 4, 1016, 1016, ART + 'regatta-panel.webp', .1],
  'galaxa-marquee': [4, 772, 504, 168, ART + 'galaxa-marquee.webp', 1],
  'corallo-marquee': [516, 772, 504, 168, ART + 'corallo-marquee.webp', 1],
  'regatta-marquee': [914, 1540, 504, 168, ART + 'regatta-marquee.webp', 1],
  'pinball-side': [4, 1028, 1524, 500, PINBALL_ART + 'leviathan-side.webp', .1],
  'pinball-playfield': [1540, 1028, 430, 894, PINBALL_ART + 'leviathan-playfield.webp', .25],
  'pinball-backglass': [4, 1540, 898, 504, PINBALL_ART + 'leviathan-backglass.webp', 1],
  'pinball-score': [914, 1720, 504, 112, '', 1],
};
// Where the cabinets stand, in the hall's own metres (entrance at +z), and the colour each throws into the night.
// `stand` is in the cabinet's metres, before GROWN.
export const CABINETS = Object.freeze([
  { id: 'regatta', design: 'cabinet-racer', art: 'regatta', x: -3.2, z: -1.28, angle: .22, stand: 1.55, lods: [1, 1], glow: 0xff8a4a, name: 'Regatta 88', screen: [384, 288] },
  { id: 'galaxa', design: 'cabinet-upright', art: 'galaxa', x: -1.3, z: -2.2, angle: 0, stand: 1.05, lods: [0, 1], glow: 0x8a6bff, name: 'Galaxa', screen: [360, 480] },
  { id: 'corallo', design: 'cabinet-upright', art: 'corallo', x: .3, z: -2.2, angle: 0, stand: 1.05, lods: [0, 1], glow: 0x2fd8c8, name: 'Corallo', screen: [384, 512] },
  { id: 'pinball', design: 'cabinet-pinball', art: 'pinball', x: 2.35, z: -1.58, angle: -.2, stand: 1.3, lods: [0, 1], glow: 0x37b8ff, name: 'AuraPinball', screen: [336, 640] },
]);
// Solid parts of the hall itself [x0, y0, z0, x1, y1, z1]: the back wall and the eight posts.
const WALLS = [[-4.8, 0, -3.2, 4.8, 3, -2.86],
  ...[-4.6, -1.55, 1.55, 4.6].flatMap(x => [-3.1, 3.1].map(z => [x - .17, 0, z - .17, x + .17, 3, z + .17]))];
const SOLIDS = {
  'cabinet-upright': [-.338, 0, -.436, .338, 1.996, .565],
  'cabinet-racer': [-.503, .03, -1.076, .503, 2.071, 1.104],
  'cabinet-pinball': [-.402, 0, -.85, .402, 1.875, .759],
};
const REPLACED = ['screen', 'side-art', 'marquee', 'backglass', 'playfield'];
const WINDOW = [[-.158, 1.212, -.5835], [.158, 1.212, -.5835], [.158, 1.134, -.5815], [-.158, 1.134, -.5815]];

// A design point of a thing standing at `place` (plan position, heading and scale), as plan coordinates.
export function placePoint(place, x, y, z, out = { x: 0, y: 0, z: 0 }) {
  const k = place.scale || 1, c = Math.cos(place.angle) * k, s = Math.sin(place.angle) * k;
  out.x = place.x + x * c + z * s; out.y = place.y + y * k; out.z = place.z - x * s + z * c;
  return out;
}

/** Plan places and stops of the four cabinets on a hall floor whose ground is at `floor`. */
export function cabinetPlaces(floor = 0) {
  const hall = { x: HALL_PLACE.x, y: floor + FLOOR, z: HALL_PLACE.z, angle: HALL_PLACE.angle };
  return CABINETS.map(cabinet => {
    const place = { ...placePoint(hall, cabinet.x, 0, cabinet.z), angle: HALL_PLACE.angle + cabinet.angle, scale: GROWN };
    const stop = placePoint(place, 0, 0, cabinet.stand);
    return { ...cabinet, place, stop: { x: stop.x, z: stop.z, range: 1.5 } };
  });
}

// The part a mesh belongs to: the named group right under the root.
const partOf = (mesh, root) => { let node = mesh; while (node.parent && node.parent !== root) node = node.parent; return node.name; };

const bag = () => ({ position: [], normal: [], uv: [], color: [], upright: [], index: [] });
// Copies the triangles of `mesh` into `into`, moved to `place`, with the uv squeezed into `cell` and one colour.
function gather(into, mesh, place, cell, colour) {
  const geometry = mesh.geometry, position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal'), uv = geometry.getAttribute('uv');
  const base = into.position.length / 3, at = new THREE.Vector3(), out = { x: 0, y: 0, z: 0 };
  const facing = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld), c = Math.cos(place.angle), s = Math.sin(place.angle);
  for (let i = 0; i < position.count; i++) {
    at.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
    placePoint(place, at.x, at.y, at.z, out);
    into.position.push(out.x, out.y, out.z);
    at.fromBufferAttribute(normal, i).applyMatrix3(facing).normalize();
    into.normal.push(at.x * c + at.z * s, at.y, -at.x * s + at.z * c);
    if (cell) into.uv.push((cell[0] + uv.getX(i) * cell[2]) / ATLAS, (cell[1] + uv.getY(i) * cell[3]) / ATLAS);
    else if (uv && !colour) into.uv.push(uv.getX(i), uv.getY(i));
    if (colour) into.color.push(colour.r, colour.g, colour.b);
    into.upright.push(1, place.x, place.y, place.z);
  }
  const index = geometry.index;
  for (let i = 0, n = index ? index.count : position.count; i < n; i++) into.index.push(base + (index ? index.getX(i) : i));
}
// A flat four-cornered sheet in a place's own metres; corners run top left, top right, bottom right, bottom left.
function sheet(into, place, corners, uv, colour) {
  const base = into.position.length / 3, out = { x: 0, y: 0, z: 0 };
  corners.forEach(([x, y, z], i) => {
    placePoint(place, x, y, z, out);
    into.position.push(out.x, out.y, out.z);
    into.normal.push(Math.sin(place.angle), 0, Math.cos(place.angle));
    into.uv.push(i === 1 || i === 2 ? uv[2] : uv[0], i > 1 ? uv[3] : uv[1]);
    if (colour) into.color.push(colour.r, colour.g, colour.b);
    into.upright.push(1, place.x, place.y, place.z);
  });
  into.index.push(base, base + 2, base + 1, base, base + 3, base + 2);
}
function solidify(data) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(data.position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(data.normal, 3));
  if (data.uv.length) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(data.uv, 2));
  if (data.color.length) geometry.setAttribute('color', new THREE.Float32BufferAttribute(data.color, 3));
  geometry.setAttribute('swUpright', new THREE.Float32BufferAttribute(data.upright, 4));
  geometry.setIndex(data.index);
  geometry.computeBoundingSphere();
  return geometry;
}

// A picture tube: bulged glass, scan lines that fade out before they would shimmer, dim corners, a reflex of light,
// and colours that come out of the island's exposure and filmic shoulder as they went in (sysworld-post-shaders.js).
function screenMaterial(map, lines, gain) {
  const material = new THREE.MeshBasicMaterial({ map });
  material.onBeforeCompile = shader => {
    shader.uniforms.swGain = gain;
    shader.uniforms.swLines = { value: lines };
    shader.fragmentShader = 'uniform float swGain;\nuniform float swLines;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
      vec2 tube = vMapUv - .5;
      vec2 bent = vMapUv + tube * dot( tube, tube ) * .09;
      vec2 edge = smoothstep( vec2( 0.0 ), vec2( .012 ), bent ) * smoothstep( vec2( 0.0 ), vec2( .012 ), 1.0 - bent );
      vec3 picture = texture2D( map, clamp( bent, 0.0, 1.0 ) ).rgb * edge.x * edge.y;
      float row = bent.y * swLines;
      float fine = 1.0 - smoothstep( .3, .7, fwidth( row ) );
      picture *= 1.0 - fine * .26 * ( .5 + .5 * cos( row * 6.2831853 ) );
      picture *= 1.0 - .42 * smoothstep( .14, .5, dot( tube, tube ) );
      picture += picture * picture * .08;
      float top = max( picture.r, max( picture.g, picture.b ) );
      if ( top > .56 ) {
        float over = min( top, .95 ) - .56;
        picture *= ( .56 + .44 * over / ( .44 - over ) ) / top;
      }
      picture += vec3( .014, .022, .03 ) * smoothstep( .45, 0.0, abs( vMapUv.y - .16 - vMapUv.x * .12 ) );
      diffuseColor.rgb = picture * swGain;
    `);
  };
  material.customProgramCacheKey = () => 'sysworld-arcade-screen';
  return material;
}

function canvasTexture(width, height, fill) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const g = canvas.getContext('2d');
  g.fillStyle = fill; g.fillRect(0, 0, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return { canvas, g, texture };
}
function spotTexture() {
  const spot = canvasTexture(64, 64, 'rgba(0,0,0,0)');
  const fade = spot.g.createRadialGradient(32, 32, 1, 32, 32, 32);
  fade.addColorStop(0, 'rgba(255,255,255,1)'); fade.addColorStop(.5, 'rgba(255,255,255,.4)'); fade.addColorStop(1, 'rgba(255,255,255,0)');
  spot.g.fillStyle = fade; spot.g.fillRect(0, 0, 64, 64);
  return spot.texture;
}

export function createArcadeHall({ group, load, addStop, traffic, onSound, reduced }) {
  let tier = 'high', disposed = false, loading = null, built = null, art = null, far = false;
  let clock = 0, flicker = 9, dusk = -1;
  const floor = groundHeight(HALL_PLACE.x, HALL_PLACE.z);
  const hall = { x: HALL_PLACE.x, y: floor, z: HALL_PLACE.z, angle: HALL_PLACE.angle };
  const places = cabinetPlaces(floor);
  const heart = standPoint(hall.x, hall.y + 1.5, hall.z, hall.x, hall.z);
  const sources = new Map();            // id -> canvas given to setAttract
  const images = [], stops = [];
  const gain = { value: 1 };
  const frustum = new THREE.Frustum(), projection = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), .8);
  const sound = (kind, at, level) => onSound?.(kind, at.x, at.y, at.z, level);
  const screenOf = id => built?.screens.find(screen => screen.id === id) || null;

  // --- the art picture --------------------------------------------------------------------------------------------
  function paintCell(name, image) {
    const [x, y, w, h, , shine] = CELLS[name];
    for (const layer of [art.colour, art.glow]) {
      layer.g.drawImage(image, x - BLEED, y - BLEED, w + BLEED * 2, h + BLEED * 2);
      if (layer === art.glow && shine < 1) {
        layer.g.fillStyle = `rgba(0,0,0,${1 - shine})`;
        layer.g.fillRect(x - BLEED, y - BLEED, w + BLEED * 2, h + BLEED * 2);
      }
      layer.texture.needsUpdate = true;
    }
  }
  function createArt() {
    const colour = canvasTexture(ATLAS, ATLAS, '#141a2a'), glow = canvasTexture(ATLAS, ATLAS, '#000');
    for (const layer of [colour, glow]) { layer.texture.flipY = false; layer.texture.anisotropy = 4; }
    const material = new THREE.MeshStandardMaterial({ map: colour.texture, emissiveMap: glow.texture, emissive: 0xffffff,
      emissiveIntensity: .32, roughness: .42, metalness: 0 });
    return { colour, glow, material };
  }
  function fetchPicture(url, done) {
    const image = new Image();
    images.push(image);
    image.onload = () => { if (!disposed) done(image); };
    image.onerror = () => console.warn('sysworld arcade: picture missing', url);
    image.src = globalThis.window?.AuraLazyAssets?.versionedURL?.(url) || url;
  }

  // --- screens ----------------------------------------------------------------------------------------------------
  function show(screen) {
    const canvas = sources.get(screen.id) || screen.still;
    if (screen.canvas === canvas) return;
    screen.canvas = canvas;
    screen.texture?.dispose();
    screen.texture = new THREE.CanvasTexture(canvas);
    screen.texture.flipY = false; screen.texture.colorSpace = THREE.SRGBColorSpace;
    screen.texture.generateMipmaps = false; screen.texture.minFilter = THREE.LinearFilter;
    if (screen.mesh) screen.mesh.material.map = screen.texture;
  }
  function makeScreen(place, data) {
    const still = canvasTexture(place.screen[0], place.screen[1], '#071019');
    still.texture.dispose();
    still.g.fillStyle = '#8fe8ff'; still.g.textAlign = 'center'; still.g.textBaseline = 'middle';
    still.g.font = `700 ${Math.round(place.screen[0] / 8)}px ui-monospace, Consolas, monospace`;
    still.g.fillText(place.name, place.screen[0] / 2, place.screen[1] / 2, place.screen[0] * .86);
    const screen = { id: place.id, still: still.canvas, canvas: null, texture: null, mesh: null, since: 0, centre: new THREE.Vector3(), quad: null };
    show(screen);
    screen.mesh = new THREE.Mesh(solidify(data), screenMaterial(screen.texture, place.screen[1] / 2, gain));
    screen.mesh.name = 'sysworld-arcade-screen-' + place.id;
    // A held view wants top left, top right, bottom right, bottom left. The corners are told by their uv (v runs down the
    // glass), not by the order the model lists its vertices in: the kit starts at the bottom, which would turn the glass
    // round and put the camera inside the cabinet.
    const corners = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => {
      let at = 0, best = Infinity;
      for (let i = 0; i < data.uv.length / 2; i++) {
        const off = Math.abs(data.uv[i * 2] - u) + Math.abs(data.uv[i * 2 + 1] - v);
        if (off < best) { best = off; at = i * 3; }
      }
      return { x: data.position[at], y: data.position[at + 1], z: data.position[at + 2] };
    });
    screen.quad = planQuad(corners, place.place.x, place.place.z);
    for (const corner of screen.quad) { screen.centre.x += corner.x / 4; screen.centre.y += corner.y / 4; screen.centre.z += corner.z / 4; }
    return screen;
  }

  // --- the light the machines throw at night ----------------------------------------------------------------------
  function makeGlow() {
    const data = bag(), tint = new THREE.Color();
    for (const cabinet of places) {
      const front = cabinet.stand;
      // a pool on the carpet, and a haze at chest height that tints whoever stands in front of the machine
      sheet(data, cabinet.place, [[-1, .006, front - 1.1], [1, .006, front - 1.1], [1, .006, front + .7], [-1, .006, front + .7]],
        [0, 1, 1, 0], tint.set(cabinet.glow).multiplyScalar(.9));
      sheet(data, cabinet.place, [[-.6, 1.9, front - .25], [.6, 1.9, front - .25], [.6, .5, front - .05], [-.6, .5, front - .05]],
        [0, 1, 1, 0], tint.set(cabinet.glow).multiplyScalar(.2));
    }
    const map = spotTexture();
    const mesh = new THREE.Mesh(solidify(data), new THREE.MeshBasicMaterial({ map, vertexColors: true, transparent: true, opacity: 0,
      depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
    mesh.name = 'sysworld-arcade-glow';
    mesh.renderOrder = 3; mesh.visible = false;
    return { mesh, map };
  }

  // --- building ---------------------------------------------------------------------------------------------------
  // Takes out of a kit copy what this file draws itself and hands those meshes to `take`.
  function strip(root, names, take) {
    root.updateMatrixWorld(true);
    const gone = [];
    root.traverse(node => {
      if (!node.isMesh) return;
      const part = partOf(node, root), carpet = node.userData.swName === 'carpet';
      if (names.includes(part) || carpet) gone.push([node, carpet ? 'carpet' : part]);
    });
    for (const [mesh, part] of gone) { if (part !== 'carpet') take?.(mesh, part); mesh.removeFromParent(); }
  }

  async function build() {
    const hallLods = await Promise.all([1, 2].map(lod => load('games-hall', lod)));
    const cabinetLods = await Promise.all(places.map(cabinet =>
      Promise.all([...new Set([...cabinet.lods, 2])].map(async lod => ({ lod, root: await load(cabinet.design, lod) })))));
    if (disposed) return;

    art = createArt();
    const artData = bag(), neonData = bag(), colour = new THREE.Color();
    const screens = [], meshes = [], roots = [];

    hallLods.forEach((root, index) => strip(root, ['neon', 'sign'], mesh => {
      if (index) return;
      gather(neonData, mesh, hall, null, colour.set(mesh.userData.swName === 'aqua' ? 0x46e8ff : 0xffb45e));
    }));

    cabinetLods.forEach((lods, index) => {
      const cabinet = places[index], screenData = bag();
      // the finest copy lends its artwork and glass; the others only lose theirs
      lods.forEach(({ root }, at) => strip(root, REPLACED, (mesh, part) => {
        if (at) return;
        if (part === 'screen') { gather(screenData, mesh, cabinet.place, null, null); return; }
        const cell = CELLS[cabinet.art + '-' + (part === 'side-art' ? 'side' : part)];
        if (cell) gather(artData, mesh, cabinet.place, cell, null);
      }));
      if (cabinet.id === 'pinball') {
        const [x, y, w, h] = CELLS['pinball-score'];
        sheet(artData, cabinet.place, WINDOW, [x / ATLAS, y / ATLAS, (x + w) / ATLAS, (y + h) / ATLAS], null);
      }
      screens.push(makeScreen(cabinet, screenData));
    });

    const own = (geometry, material, name) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = name;
      meshes.push(mesh);
      return mesh;
    };
    own(solidify(artData), art.material, 'sysworld-arcade-art').receiveShadow = true;
    const neon = own(solidify(neonData), new THREE.MeshBasicMaterial({ vertexColors: true }), 'sysworld-arcade-neon');

    // the carpet, its pattern repeating every 2.4 metres
    const weave = canvasTexture(1024, 1024, '#1c1838');
    weave.texture.wrapS = weave.texture.wrapT = THREE.RepeatWrapping; weave.texture.anisotropy = 4;
    const plane = new THREE.PlaneGeometry(10.1, 5.9, 10, 6);
    plane.rotateX(-Math.PI / 2);
    const uv = plane.getAttribute('uv'), position = plane.getAttribute('position'), upright = [];
    for (let i = 0; i < position.count; i++) {
      uv.setXY(i, position.getX(i) / 2.4, position.getZ(i) / 2.4);
      position.setXYZ(i, position.getX(i) + hall.x, floor + FLOOR + .001, position.getZ(i) + hall.z);
      upright.push(1, hall.x, floor, hall.z);
    }
    plane.setAttribute('swUpright', new THREE.Float32BufferAttribute(upright, 4));
    plane.computeBoundingSphere();
    own(plane, new THREE.MeshStandardMaterial({ map: weave.texture, roughness: .96 }), 'sysworld-arcade-carpet').receiveShadow = true;

    for (const root of hallLods) { root.position.set(hall.x, floor, hall.z); root.rotation.y = hall.angle; roots.push(root); }
    cabinetLods.forEach((lods, index) => {
      const { place } = places[index];
      for (const { root } of lods) { root.position.set(place.x, place.y, place.z); root.rotation.y = place.angle; root.scale.setScalar(place.scale); roots.push(root); }
    });

    built = { hallLods, cabinetLods, meshes, screens, neon, glow: makeGlow(), roots, weave };
    detail();
    for (const node of [...roots, ...meshes, built.glow.mesh, ...screens.map(screen => screen.mesh)]) group.add(node);

    for (const [name, cell] of Object.entries(CELLS)) if (cell[4]) fetchPicture(cell[4], image => paintCell(name, image));
    fetchPicture(ART + 'carpet.webp', image => { weave.g.drawImage(image, 0, 0, 1024, 1024); weave.texture.needsUpdate = true; });
    for (const [id, canvas] of sources) adopt(id, canvas);

    WALLS.forEach((b, i) => traffic?.solid?.('games-hall:wall' + i, { owner: 'games-hall', x: hall.x, z: hall.z, heading: hall.angle,
      min: [b[0], floor + b[1], b[2]], max: [b[3], floor + b[4], b[5]] }));
    places.forEach((cabinet, index) => {
      const b = SOLIDS[cabinet.design].map(edge => edge * GROWN), { place, stop, id } = cabinet, screen = screens[index];
      traffic?.solid?.('games-hall:' + id, { owner: 'games-hall', x: place.x, z: place.z, heading: place.angle,
        min: [b[0], place.y + b[1], b[2]], max: [b[3], place.y + b[4], b[5]] });
      const off = addStop?.({ kind: 'cabinet', id, x: stop.x, z: stop.z, range: stop.range, world: false,
        label: 'sysworld.arcade.play_' + id, fallback: 'Play ' + cabinet.name,
        start: () => sound('coin', screen.centre),
        screen: { exitKey: false, quad: () => screen.quad } });
      if (off) stops.push(off);
    });
    sound('arcade-room-loop', heart, 1);
  }

  // Which copies show, by tier and distance.
  function detail() {
    const plain = tier === 'low' || tier === 'medium';
    built.hallLods[0].visible = !far; built.hallLods[1].visible = far;
    built.cabinetLods.forEach((lods, index) => {
      const want = far ? 2 : places[index].lods[plain ? 1 : 0];
      for (const entry of lods) entry.root.visible = entry.lod === want;
    });
    for (const screen of built.screens) screen.mesh.visible = !far;
  }

  function adopt(id, canvas) {
    if (!built) return;
    if (id === 'pinball-score') { paintCell(id, canvas); return; }
    const screen = screenOf(id);
    canvas.swStill?.();
    show(screen);
    screen.texture.needsUpdate = true;
  }

  function update(dt, view, night) {
    if (!built || disposed) return;
    const at = view.position, away = Math.hypot(at.x - heart.x, at.y - heart.y, at.z - heart.z);
    if (far ? away < NEAR : away > FAR) { far = !far; detail(); }

    const level = Math.round(Math.min(1, Math.max(0, night)) * 50) / 50;
    if (level !== dusk) {
      dusk = level;
      art.material.emissiveIntensity = .32 + .28 * level;
      // the day's exposure is low and the night's high: the tubes keep their colours through both
      gain.value = 1 / (.86 + .94 * level);
      built.glow.mesh.material.opacity = .42 * level;
    }
    built.glow.mesh.visible = !far && level > .04;

    // neon: steady, with a short stutter now and then
    let dim = 1;
    if (dt > 0) {
      clock += dt; flicker -= dt;
      if (flicker < -.42) flicker = 7 + 8 * Math.abs(Math.sin(clock * 12.9898));
      else if (flicker < 0 && Math.sin(flicker * 61) > .2) dim = .34;
    }
    built.neon.material.color.setScalar(dim * (1.05 - .3 * level));

    if (far || !(dt > 0)) return;
    let watching = false;
    for (let i = 0; i < built.screens.length; i++) {
      const screen = built.screens[i], source = screen.canvas;
      if (!source.swFrame) continue;
      screen.since = Math.min(screen.since + dt, .25);
      if (screen.since < FRAME - 1e-6 || screen.centre.distanceTo(at) > WATCH) continue;
      if (!watching) {
        watching = true;
        view.updateMatrixWorld();
        frustum.setFromProjectionMatrix(projection.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse));
      }
      ball.center.copy(screen.centre);
      if (!frustum.intersectsSphere(ball)) continue;
      if (source.swFrame(screen.since)) screen.texture.needsUpdate = true;
      screen.since = 0;
    }
  }

  return {
    // Loads the models; the hall appears when they are there.
    start() {
      if (disposed) return Promise.resolve();
      loading ||= build().catch(error => { console.warn('sysworld arcade hall', error); });
      return loading;
    },
    setTier(next) { tier = next; if (built) detail(); },
    setAttract(id, canvas) {
      if (disposed || (id !== 'pinball-score' && !places.some(cabinet => cabinet.id === id))) return;
      if (canvas) { sources.set(id, canvas); adopt(id, canvas); return; }
      sources.delete(id);
      const screen = screenOf(id);
      if (screen) show(screen);
    },
    quad(id) { return screenOf(id)?.quad || null; },
    update,
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const off of stops.splice(0)) off();
      for (const image of images.splice(0)) image.onload = image.onerror = null;
      sources.clear();
      if (!built) return;
      sound('arcade-room-loop', heart, 0);
      traffic?.removeOwner?.('games-hall');
      for (const root of built.roots) root.removeFromParent();
      for (const mesh of built.meshes) {
        mesh.removeFromParent(); mesh.geometry.dispose();
        if (mesh.material !== art.material) { mesh.material.map?.dispose(); mesh.material.dispose(); }
      }
      for (const screen of built.screens) { screen.mesh.removeFromParent(); screen.mesh.geometry.dispose(); screen.mesh.material.dispose(); screen.texture.dispose(); }
      built.glow.mesh.removeFromParent(); built.glow.mesh.geometry.dispose(); built.glow.mesh.material.dispose(); built.glow.map.dispose();
      art.colour.texture.dispose(); art.glow.texture.dispose(); art.material.dispose();
      built = null;
    },
  };
}
