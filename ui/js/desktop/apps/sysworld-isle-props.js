// The islands' models and what can be done there: lamp, fire bowl, chest, chimes, loungers, flag.
//
// createIsleProps({group, load, addStop, discover, onSound, reduced, onStory?, onScope?, sea?})
//   -> {start(), update(dt, t, night), setTier(tier), dispose(), view}
//   load(id, lod) resolves a world-space kit copy. start() is called once, when the camera or the boat first comes
//   within 260 m of an island or 8 s after the first picture. addStop(stop) with world: true (sysworld-stops.js).
//   discover(islandId) counts the island's discovery; night is 0 (day) .. 1.
//   onStory(story|null): the place card of the bottle and the chest: {id, name: {key, fallback}, line: {key, fallback}}.
//   onScope(view|null): the read-out of the telescope, as the city's telescopes report it.
//   sea(x, z): water height, for the bottle.
//   view: the seats and the telescope (sysworld-isle-view.js). Whoever owns the camera calls view.attach() and then
//   drives it; without that there are no seats to use.
import * as THREE from 'three';
import { ISLES } from './sysworld-isles.js';
import { districts } from './sysworld-island-city-layout.js';
import { mapPoint } from './sysworld-land.js';
import {
  createLamp, createFire, createColumns, createChest, createChimes, createBottle, nearestFire, lodFor, messageOfDay, storyFor, smooth,
} from './sysworld-isle-state.js';
import { createIsleView } from './sysworld-isle-view.js';
import { createBowlFire, createFlames } from './sysworld-isle-fire.js';
import { createBeams, createHalos } from './sysworld-isle-glow.js';

const centre = id => ISLES.find(i => i.id === id).centre;
const reach = id => ISLES.find(i => i.id === id).reach;
// Places from the island models (assets/system-world/island/models/isles.py), world metres.
const LIGHTHOUSE = Object.freeze([55, 6.1, 228]), LANTERN = 16.55;
const TELESCOPE = Object.freeze([-188, 9.6, 87.2]), TELESCOPE_EYE = 2.05;
const PALMS_FLAME = Object.freeze([199.4, 2.98, 93.4]), PALMS_GROUND = 2.48;
const ALTAR_FLAME = Object.freeze([-200.8, 11.8, 89.8]), ALTAR_FLOOR = 10.71;
const CHEST = Object.freeze([244.8, .91, 34.8]), CHEST_YAW = -52 * Math.PI / 180;
const CHIMES = Object.freeze([-196.04, 14.4, 86.6]);
// The bottle swims just off the beach, within reach of who stands at its edge.
const BOTTLE = Object.freeze([177.35, .035, 96.7]);
const COLUMN_ANGLE = k => k * Math.PI * 2 / 10 + .31, COLUMN_RING = 5, COLUMN_LAMP = ALTAR_FLOOR + 2.45;
const CITY = Object.freeze([0, -12]);
const FLAG_REACH = 1.15;
const SEAT_ISLE = Object.freeze({ bench: 'light', lounger: 'palms', telescope: 'ruin' });

const yawTo = (fx, fz, tx, tz) => Math.atan2(fx - tx, fz - tz);
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

export function createIsleProps({ group, load, addStop, discover, onSound, reduced, onStory = null, onScope = null, sea = null }) {
  const holder = new THREE.Group();
  holder.name = 'sysworld-isles';
  holder.userData.world = true;
  group.add(holder);
  // The one warm light of the islands: in the scene from the start, so that no material is rebuilt when a fire is lit.
  const glow = new THREE.PointLight(0xff8a30, 0, 17, 2);
  glow.name = 'sysworld-isle-light';
  glow.userData.world = true;
  holder.add(glow);
  // Where the picture is made from: only a drawn object learns the camera.
  const eye = new THREE.Vector3(), gaze = new THREE.Vector3(0, 0, -1);
  let seen = false;
  const probeGeometry = new THREE.BufferGeometry();
  probeGeometry.setAttribute('position', new THREE.Float32BufferAttribute([0, -90, 0, 0, -90, 0, 0, -90, 0], 3));
  const probeMaterial = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const probe = new THREE.Mesh(probeGeometry, probeMaterial);
  probe.name = 'sysworld-isle-probe';
  probe.userData.world = true;
  probe.frustumCulled = false;
  probe.onBeforeRender = (renderer, scene, camera) => {
    if (!camera.isPerspectiveCamera) return;
    eye.setFromMatrixPosition(camera.matrixWorld);
    camera.getWorldDirection(gaze);
    seen = true;
  };
  holder.add(probe);

  let tier = 'high', started = false, disposed = false, last = 0, clock = 0;
  const view = createIsleView();
  const lamp = createLamp(), chest = createChest(), chimes = createChimes(), bottle = createBottle(), columns = createColumns(6);
  const fires = [createFire(), createFire()], fireAt = [PALMS_FLAME, ALTAR_FLAME], fireLevels = [0, 0];
  const loop = { index: -1, level: 0 };
  const removers = [];
  const sound = (kind, x, y, z, level) => onSound?.(kind, x, y, z, level);
  const found = island => discover?.(island);
  const calm = () => !!reduced?.();

  // ---- models ----
  const nodes = {}, flags = [], owned = [];
  const piece = (asset, island, at, angle, apply) => ({ asset, island, at, angle, apply, root: null, level: -1, pending: false, failed: -1 });
  const spot = id => { const [x, z] = centre(id); return [x, 0, z]; };
  const scope = piece('telescope', 'ruin', TELESCOPE, Math.atan2(CITY[0] - TELESCOPE[0], CITY[1] - TELESCOPE[2]),
    root => { nodes.telescope = root; nodes.tube = root.getObjectByName('tube'); });
  const pieces = [
    piece('isle-light', 'light', spot('light'), 0, dressLight),
    piece('isle-palms', 'palms', spot('palms'), 0, dressPalms),
    piece('isle-bank', 'bank', spot('bank'), 0, dressBank),
    piece('isle-ruin', 'ruin', spot('ruin'), 0, dressRuin),
    piece('lighthouse', 'light', LIGHTHOUSE, 0, root => { nodes.beam = root.getObjectByName('beam'); }),
    scope,
  ];

  async function fetch(p, level) {
    p.pending = true;
    try {
      const root = await load(p.asset, level);
      if (disposed) return;
      const old = p.root;
      root.position.set(p.at[0], p.at[1], p.at[2]);
      root.rotation.y = p.angle;
      // the far silhouettes are beyond every shadow cascade that would show them
      if (level === 2) root.traverse(n => { if (n.isMesh) n.castShadow = false; });
      p.root = root; p.level = level;
      p.apply(root);
      holder.add(root);
      if (old) holder.remove(old);
    } catch (error) {
      p.failed = level;
      if (!disposed) console.warn('sysworld: island model ' + p.asset + ' failed to load', error);
    } finally { p.pending = false; }
  }
  function levels() {
    for (const p of pieces) {
      const [x, z] = centre(p.island);
      const level = seen ? lodFor(tier, Math.hypot(eye.x - x, eye.z - z), p.level) : 2;
      if (level !== p.level && level !== p.failed && !p.pending) void fetch(p, level);
    }
  }

  // ---- lanterns: one halo per lamp of the model, found from its vertices ----
  const lanterns = {};
  const point = new THREE.Vector3();
  function lantern(island, root) {
    const node = root.getObjectByName('lamp');
    if (!node || lanterns[island]) return;
    const clusters = [];
    root.updateMatrixWorld(true);
    node.traverse(n => {
      if (!n.isMesh) return;
      const position = n.geometry.attributes.position;
      for (let i = 0; i < position.count; i++) {
        point.fromBufferAttribute(position, i).applyMatrix4(n.matrixWorld);
        let c = clusters.find(c => Math.hypot(point.x - c.x / c.n, point.y - c.y / c.n, point.z - c.z / c.n) < .7);
        if (!c) clusters.push(c = { x: 0, y: 0, z: 0, n: 0 });
        c.x += point.x; c.y += point.y; c.z += point.z; c.n++;
      }
    });
    const halos = createHalos(clusters.map(c => ({ x: c.x / c.n, y: c.y / c.n, z: c.z / c.n, size: .55, tint: [1.5, .72, .26] })));
    halos.count = clusters.length;
    holder.add(halos.mesh);
    lanterns[island] = halos;
  }

  // ---- the flag: its cloth gets a geometry of its own that the wind runs through ----
  function dressLight(root) {
    lantern('light', root);
    for (const flag of flags.splice(0)) flag.geometry.dispose();
    root.getObjectByName('flag')?.traverse(n => {
      if (!n.isMesh) return;
      const geometry = n.geometry.clone();
      n.geometry = geometry;
      geometry.computeBoundingSphere();
      geometry.boundingSphere.radius += .3;
      geometry.attributes.position.setUsage(THREE.DynamicDrawUsage);
      flags.push({ geometry, rest: Float32Array.from(geometry.attributes.position.array) });
    });
  }
  function wave(t) {
    for (let f = 0; f < flags.length; f++) {
      const { geometry, rest } = flags[f], position = geometry.attributes.position, out = position.array;
      for (let i = 0; i < out.length; i += 3) {
        const x = rest[i], y = rest[i + 1], u = Math.min(1, Math.max(0, x / FLAG_REACH));
        out[i + 1] = y - u * u * (.05 + .025 * Math.sin(t * 1.3));
        out[i + 2] = rest[i + 2] + u * (.12 * Math.sin(x * 6.2 - t * 7.4 + y * 2.1) + .05 * Math.sin(x * 11.5 - t * 12.1 - y * 3));
      }
      position.needsUpdate = true;
      geometry.computeVertexNormals();
    }
  }
  function dressPalms(root) {
    lantern('palms', root);
    // the model's warm disc only marks the place: the coals and flames are drawn here
    const flame = root.getObjectByName('flame-0');
    if (flame) flame.visible = false;
    nodes.bottle = root.getObjectByName('bottle');
    poseBottle(0);
  }
  function dressBank(root) {
    lantern('bank', root);
    nodes.lid = root.getObjectByName('lid');
    poseLid();
  }
  function dressRuin(root) {
    lantern('ruin', root);
    const flame = root.getObjectByName('flame-0');
    if (flame) flame.visible = false;
    nodes.chimes = [0, 1, 2, 3, 4, 5].map(i => root.getObjectByName('chime-' + i));
    hang(root);
  }

  // ---- the six column lamps: bronze dishes on brackets (the island's own bronze), a small flame and a halo each ----
  let columnLamps = null, columnFlames = null, columnHalos = null;
  const columnTime = { value: 3 }, columnGain = { value: 1 };
  const columnPlaces = [0, 1, 2, 3, 4, 5].map(k => {
    const a = COLUMN_ANGLE(k), r = COLUMN_RING - .6;
    return { a, x: ALTAR_FLAME[0] + r * Math.sin(a), y: COLUMN_LAMP, z: ALTAR_FLAME[2] + r * Math.cos(a) };
  });
  function hang(root) {
    if (columnLamps) return;
    let like = null;
    root.traverse(n => { if (n.isMesh && n.userData.swName === 'bronze') like ||= n; });
    if (!like) return;
    const parts = [], dish = [[0, -.085], [.022, -.07], [.04, -.05], [.1, -.02], [.128, .022], [.118, .032], [.096, .012], [0, .004]].map(p => new THREE.Vector2(p[0], p[1]));
    for (const at of columnPlaces) {
      // outwards from the dish to the column it hangs on
      const ox = Math.sin(at.a), oz = Math.cos(at.a);
      const bowl = new THREE.LatheGeometry(dish, 20);
      bowl.translate(at.x, at.y, at.z);
      const bracket = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
        new THREE.Vector3(at.x + ox * .3, at.y - .34, at.z + oz * .3), new THREE.Vector3(at.x + ox * .22, at.y - .16, at.z + oz * .22),
        new THREE.Vector3(at.x + ox * .08, at.y - .1, at.z + oz * .08), new THREE.Vector3(at.x, at.y - .075, at.z),
      ]), 14, .017, 7);
      const plate = new THREE.CylinderGeometry(.06, .06, .025, 14);
      plate.rotateZ(Math.PI / 2);
      plate.rotateY(at.a - Math.PI / 2);
      plate.translate(at.x + ox * .295, at.y - .34, at.z + oz * .295);
      parts.push(bowl, bracket, plate);
    }
    const geometry = merge(parts);
    for (const part of parts) part.dispose();
    columnLamps = new THREE.Mesh(geometry, like.material);
    columnLamps.name = 'sysworld-isle-column-lamps';
    columnLamps.userData.world = true;
    columnLamps.userData.swName = 'bronze';
    columnLamps.customDepthMaterial = like.customDepthMaterial;
    columnLamps.castShadow = true;
    columnLamps.receiveShadow = true;
    owned.push(geometry);
    holder.add(columnLamps);
    columnFlames = createFlames(columnPlaces.map((at, i) => ({ x: at.x, y: at.y + .015, z: at.z, w: .062, h: .24, seed: .37 + .17 * i })), { time: columnTime, gain: columnGain, name: 'sysworld-isle-column-flames' });
    columnHalos = createHalos(columnPlaces.map(at => ({ x: at.x, y: at.y + .1, z: at.z, size: .48, tint: [1.2, .55, .17] })), { name: 'sysworld-isle-column-halos' });
    holder.add(columnFlames.mesh, columnHalos.mesh);
  }
  // Kit materials expect the kit's attributes: position, normal, uv in metres, white baked occlusion and swInfo.
  function merge(parts) {
    const count = parts.reduce((n, g) => n + g.attributes.position.count, 0), indices = parts.reduce((n, g) => n + g.index.count, 0);
    const position = new Float32Array(count * 3), normal = new Float32Array(count * 3), uv = new Float32Array(count * 2), index = new Uint32Array(indices);
    let v = 0, i = 0;
    for (const g of parts) {
      position.set(g.attributes.position.array, v * 3);
      normal.set(g.attributes.normal.array, v * 3);
      for (let k = 0; k < g.attributes.uv.count; k++) { uv[(v + k) * 2] = g.attributes.uv.getX(k) * .6; uv[(v + k) * 2 + 1] = g.attributes.uv.getY(k) * .25; }
      for (let k = 0; k < g.index.count; k++) index[i + k] = g.index.getX(k) + v;
      v += g.attributes.position.count; i += g.index.count;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(position, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    out.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(count * 4).fill(255), 4, true));
    out.setAttribute('swInfo', new THREE.BufferAttribute(new Float32Array(count * 4), 4));
    out.setIndex(new THREE.BufferAttribute(index, 1));
    out.userData.swReady = true;
    return out;
  }

  // ---- effects ----
  let bowls = null, beams = null, lanternFlash = null, gold = null, goldGlow = null, gleam = null;
  const sparkleTime = { value: 0 };
  function effects() {
    bowls = [
      createBowlFire({ x: PALMS_FLAME[0], y: PALMS_FLAME[1] - .02, z: PALMS_FLAME[2], size: .42, ground: PALMS_GROUND, seed: 1 }),
      createBowlFire({ x: ALTAR_FLAME[0], y: ALTAR_FLAME[1], z: ALTAR_FLAME[2], size: .36, ground: ALTAR_FLOOR, seed: 2 }),
    ];
    beams = createBeams({ x: LIGHTHOUSE[0], y: LIGHTHOUSE[1] + LANTERN, z: LIGHTHOUSE[2] });
    lanternFlash = createHalos([{ x: LIGHTHOUSE[0], y: LIGHTHOUSE[1] + LANTERN, z: LIGHTHOUSE[2], size: 1.7, tint: [2.6, 1.7, .8] }], { pull: 1.45, grow: .0042, name: 'sysworld-isle-lantern' });
    const cos = Math.cos(CHEST_YAW), sin = Math.sin(CHEST_YAW);
    const inChest = (a, y, b) => ({ x: CHEST[0] + a * cos + b * sin, y: CHEST[1] + y, z: CHEST[2] - a * sin + b * cos });
    const glints = [];
    for (let i = 0; i < 18; i++) {
      const a = ((i * .618) % 1 - .5) * .76, b = ((i * .383 + .2) % 1 - .5) * .42;
      glints.push({ ...inChest(a, .375 + .05 * (1 - (a / .42) ** 2) * (1 - (b / .25) ** 2), b), size: .045 + .028 * ((i * .771) % 1), tint: [4.2, 3.1, 1.3] });
    }
    gold = createHalos(glints, { time: sparkleTime, pull: .03, grow: .0009, star: true, order: 20, name: 'sysworld-isle-gold-glints' });
    goldGlow = createHalos([{ ...inChest(0, .43, 0), size: .62, tint: [.55, .34, .09] }], { pull: .12, grow: 0, name: 'sysworld-isle-gold-glow' });
    // now and then the bottle catches the light, so that it is found
    gleam = createHalos([{ x: BOTTLE[0], y: BOTTLE[1] + .09, z: BOTTLE[2], size: .09, tint: [2.2, 2.1, 1.8] }], { pull: .15, grow: .0016, star: true, order: 20, name: 'sysworld-isle-bottle-gleam' });
    holder.add(bowls[0].group, bowls[1].group, beams.group, lanternFlash.mesh, gold.mesh, goldGlow.mesh, gleam.mesh);
  }

  // ---- what E does ----
  function stop(kind, id, x, z, range, label, start) {
    const entry = { kind, id, x, z, range, world: true, label: 'sysworld.isles.' + label[0], fallback: label[1], start };
    removers.push(addStop(entry));
    return entry;
  }
  const name = (entry, key, fallback) => { entry.label = key; entry.fallback = fallback; };
  const story = (id, title, line) => onStory?.({ id, name: title, line });
  let lampStop, palmStop, altarStop, chestStop, bottleStop, cardOf = '', stories = 0;
  function hideStory() { if (cardOf) { cardOf = ''; onStory?.(null); } }

  function register() {
    lampStop = stop('isle-lamp', 'lighthouse', 56, 223.9, 2.2, ['use_lamp_on', 'Switch the lamp on'], () => {
      sound(lamp.toggle() ? 'phone-lift' : 'phone-hang', 55.4, 7.9, 224.9);
      found('light');
    });
    palmStop = stop('isle-fire', 'fire', 200.6, 93.6, 2.2, ['use_fire_light', 'Light the fire'], () => { fires[0].toggle(); found('palms'); });
    bottleStop = stop('isle-bottle', 'bottle', 178.8, 96.6, 1.8, ['use_bottle', 'Read the message in the bottle'], () => {
      if (bottle.toggle()) {
        sound('message', BOTTLE[0], .5, BOTTLE[2]);
        cardOf = 'bottle';
        story('isle-bottle-' + (++stories), { key: 'sysworld.isles.bottle_title', fallback: 'Message in a bottle' }, messageOfDay(new Date()));
      } else hideStory();
      found('palms');
    });
    chestStop = stop('isle-chest', 'chest', 244.2, 35.3, 2, ['use_chest_open', 'Open the chest'], () => {
      const open = chest.toggle();
      sound('chest', CHEST[0], CHEST[1] + .5, CHEST[2]);
      if (open) {
        cardOf = 'chest';
        story('isle-chest-' + (++stories), { key: 'sysworld.isles.chest_title', fallback: 'The old chest' }, storyFor(new Date(), chest.state.openings - 1));
      } else hideStory();
      found('bank');
    });
    altarStop = stop('isle-altar', 'altar', -199.6, 90.8, 2.2, ['use_altar_light', 'Light the altar fire'], () => { fires[1].toggle(); found('ruin'); });
    stop('isle-chimes', 'chimes', -197.09, 88.61, 1.9, ['use_chimes', 'Ring the chimes'], () => {
      chimes.strike();
      sound('windchimes', CHIMES[0], CHIMES[1], CHIMES[2]);
      found('ruin');
    });
    view.listen(seats);
  }

  function seats() {
    if (disposed) return;
    stop('isle-bench', 'bench', 64.4, 235.6, 1.8, ['use_sit', 'Sit down'], () => {
      // forward on the bench, so that its back rail stays behind the eye
      if (view.sit({ id: 'bench', eye: [63.86, 6.76, 234.7], yaw: yawTo(64, 235.2, CITY[0], CITY[1]), pitch: .02, yawRange: 2.3, pitchMin: -.6, pitchMax: .7 })) found('light');
    });
    stop('isle-lounger', 'lounger', 183.6, 92.7, 1.7, ['use_lie', 'Lie down'], () => {
      if (view.sit({ id: 'lounger', eye: [183.05, 1.93, 92.62], yaw: 1.69, pitch: .17, yawRange: 1.5, pitchMin: -.2, pitchMax: 1.35 })) found('palms');
    });
    stop('isle-telescope', 'telescope', TELESCOPE[0], TELESCOPE[2], 1.7, ['use_scope', 'Look through the telescope'], () => {
      const home = yawTo(TELESCOPE[0], TELESCOPE[2], CITY[0], CITY[1]);
      if (view.sit({ id: 'telescope', eye: [TELESCOPE[0], TELESCOPE[1] + TELESCOPE_EYE, TELESCOPE[2]], yaw: home, pitch: .04, yawRange: 1.1, pitchMin: -.22, pitchMax: .3,
        fov: 14, fovMin: 5, fovMax: 26, ended: leaveScope })) found('ruin');
    });
  }

  // ---- the telescope's read-out ----
  const marks = districts.map(d => ({ id: d.id, radius: d.radius, height: d.height, ...mapPoint({ x: d.x, y: 0, z: d.z }, { x: 0, y: 0, z: 0 }) }));
  let scoped = '';
  function reportScope() {
    const { yaw, pitch } = view.angles(), fov = view.fov(), fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    let target = null, distance = 0, best = Infinity;
    for (let i = 0; i < marks.length; i++) {
      const d = marks[i], dx = d.x - TELESCOPE[0], dz = d.z - TELESCOPE[2], far = Math.hypot(dx, dz), off = Math.abs(wrap(Math.atan2(-dx, -dz) - yaw));
      const y = TELESCOPE[1] + TELESCOPE_EYE + Math.tan(pitch) * far;
      if (off < Math.atan(d.radius * .6 / far) && off < best && y > d.y - 4 && y < d.y + d.height + 4) { best = off; target = d.id; distance = Math.round(far); }
    }
    const zoom = +(43 / fov).toFixed(1), bearing = Math.round((Math.atan2(fx, -fz) * 180 / Math.PI + 360) % 360) % 360;
    const key = target + ' ' + distance + ' ' + zoom + ' ' + bearing;
    if (key === scoped) return;
    scoped = key;
    onScope?.({ id: 'isle-telescope', target, distance: target ? distance : null, zoom, bearing });
  }
  function leaveScope() {
    // the tube keeps the aim
    const { yaw, pitch } = view.angles();
    nodes.tube?.rotation.set(-pitch, wrap(yaw + Math.PI - scope.angle), 0, 'YXZ');
    if (nodes.telescope) nodes.telescope.visible = true;
    if (scoped) { scoped = ''; onScope?.(null); }
  }

  // ---- moving parts ----
  const axis = new THREE.Vector3(Math.sin(.7), 0, Math.cos(.7)), lean = new THREE.Quaternion(), spin = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  function poseBottle(t) {
    const node = nodes.bottle;
    if (!node) return;
    const lift = bottle.state.lift, rest = 1 - lift, at = centre('palms'), still = calm() ? 0 : 1;
    const water = sea ? sea(BOTTLE[0], BOTTLE[2]) : 0;
    let x = BOTTLE[0] + still * rest * .07 * Math.sin(t * .53), y = BOTTLE[1] + rest * (water + still * .028 * Math.sin(t * 1.7)),
      z = BOTTLE[2] + still * rest * .05 * Math.sin(t * .71 + 2);
    if (lift > 0) {
      // picked up: held at arm's length, a little below the eye, wherever the visitor looks
      const flat = Math.hypot(gaze.x, gaze.z) || 1;
      const hx = seen ? eye.x + gaze.x / flat * .9 : BOTTLE[0], hz = seen ? eye.z + gaze.z / flat * .9 : BOTTLE[2];
      const hy = seen ? eye.y - .14 + Math.max(-.4, Math.min(.4, gaze.y * .9)) : BOTTLE[1] + 1.1;
      x += (hx - x) * lift; y += (hy - y) * lift + .18 * Math.sin(Math.PI * lift); z += (hz - z) * lift;
    }
    node.position.set(x - at[0], y, z - at[1]);
    // the model lies baked on its side: the same axis turns it upright in the hand
    lean.setFromAxisAngle(axis, -1.25 * lift + still * rest * .13 * Math.sin(t * 1.25 + 1));
    spin.setFromAxisAngle(up, still * (rest * .22 * Math.sin(t * .37) + lift * .5 * Math.sin(bottle.state.since * .9)));
    node.quaternion.copy(spin).multiply(lean);
  }
  const hinge = new THREE.Vector3(Math.cos(CHEST_YAW), 0, -Math.sin(CHEST_YAW));
  function poseLid() { nodes.lid?.quaternion.setFromAxisAngle(hinge, -chest.state.angle); }
  function poseChimes() {
    for (let i = 0; i < 6; i++) {
      const node = nodes.chimes?.[i];
      if (!node) continue;
      const e = i * Math.PI / 3, s = Math.sin(e), c = Math.cos(e), out = chimes.swing[i], side = chimes.cross[i];
      // swing towards and away from the ring's middle, a little sideways
      node.rotation.set(-out * c + side * s, 0, out * s + side * c);
    }
  }

  function flicker(t, seed) {
    return 1 + .085 * Math.sin(t * 11.3 + seed) + .065 * Math.sin(t * 17.9 + seed * 2.1) + .06 * Math.sin(t * 31.7) * Math.sin(t * 2.3 + seed) + .05 * Math.sin(t * 4.1 + seed);
  }
  // One crackling loop: it goes to whichever burning fire is nearer.
  function crackle() {
    const index = nearestFire(fireAt, fireLevels, seen ? eye.x : PALMS_FLAME[0], seen ? eye.z : PALMS_FLAME[2]);
    if (index < 0) { quiet(); return; }
    const level = fireLevels[index];
    if (index === loop.index && (level === loop.level || (level < 1 && Math.abs(level - loop.level) < .12))) return;
    loop.index = index; loop.level = level;
    const at = fireAt[index];
    sound('fire-loop', at[0], at[1], at[2], level);
  }
  function quiet() {
    if (loop.index < 0) return;
    const at = fireAt[loop.index];
    loop.index = -1; loop.level = 0;
    sound('fire-loop', at[0], at[1], at[2], 0);
  }

  const away = (x, z) => seen ? Math.hypot(eye.x - x, eye.z - z) : Infinity;
  const offIsle = id => { const at = centre(id); return seen && away(at[0], at[1]) > reach(id) + 14; };

  // Allocates nothing while nothing changes.
  function step(dt, t, night) {
    const still = calm(), real = clock;
    levels();

    // lamp and beams
    const on = lamp.step(night);
    if (nodes.beam) nodes.beam.visible = on;
    const dim = .16 + .84 * smooth((night - .15) / .6), far = away(LIGHTHOUSE[0], LIGHTHOUSE[2]);
    beams.update(t, on && far < 900 ? dim : 0, still ? 0 : dt, !still);
    let flash = 0;
    if (on && !still && seen) {
      const x = eye.x - LIGHTHOUSE[0], z = eye.z - LIGHTHOUSE[2], n = Math.hypot(x, z) || 1;
      for (let i = 0; i < 2; i++) { const a = beams.axis(i), c = (a.x * x + a.z * z) / n; if (c > 0) flash += Math.pow(c, 90); }
    }
    lanternFlash.set(0, on ? (.3 + .7 * dim) * (.6 + 1.5 * flash) : 0);
    if (on) name(lampStop, 'sysworld.isles.use_lamp_off', 'Switch the lamp off');
    else name(lampStop, 'sysworld.isles.use_lamp_on', 'Switch the lamp on');
    // lanterns glow from dusk on; the keeper's burns a little brighter
    const dusk = smooth((night - .2) / .45);
    for (const island in lanterns) {
      const halos = lanterns[island], at = centre(island), shown = away(at[0], at[1]) < 700;
      for (let i = 0; i < halos.count; i++) halos.set(i, shown ? dusk * (island === 'light' ? .95 : .7) * (still ? 1 : .94 + .06 * flicker(real * .6, i)) : 0);
    }
    if (!still && flags.length && away(56, 226) < 140) wave(t);

    // fires
    let lightAt = null, lightNear = Infinity, lightPower = 0, lightRange = 17;
    for (let i = 0; i < 2; i++) {
      const fire = fires[i], at = fireAt[i];
      fireLevels[i] = fire.step(dt, offIsle(i ? 'ruin' : 'palms'));
      const distance = away(at[0], at[2]), wobble = still ? 1 : flicker(real, i * 3.7);
      if (fireLevels[i] > 0) bowls[i].update(dt, fireLevels[i], night, distance, { embers: tier !== 'low', shimmer: tier === 'ultra', pool: tier === 'low', calm: still }, wobble);
      else if (bowls[i].group.visible) bowls[i].off();
      if (fireLevels[i] > 0 && distance < lightNear) {
        lightNear = distance; lightRange = i ? 16 : 18;
        lightPower = fireLevels[i] * wobble * (i ? 10 - 4 * night : 14 - 6 * night);
        lightAt = at;
        glow.color.setRGB(1, .46 + .04 * (wobble - 1), .13);
      }
    }
    if (fires[0].state.lit) name(palmStop, 'sysworld.isles.use_fire_out', 'Put the fire out');
    else name(palmStop, 'sysworld.isles.use_fire_light', 'Light the fire');
    if (fires[1].state.lit) name(altarStop, 'sysworld.isles.use_altar_out', 'Put the altar fire out');
    else name(altarStop, 'sysworld.isles.use_altar_light', 'Light the altar fire');
    crackle();

    // the column lamps follow the altar
    columns.step(dt, fires[1].state.lit, still);
    if (columnFlames) {
      columnTime.value = (columnTime.value + dt * (still ? .3 : 1)) % 3600;
      columnGain.value = 1.2 - .45 * night;
      const distance = away(ALTAR_FLAME[0], ALTAR_FLAME[2]), shown = distance < 400;
      for (let i = 0; i < 6; i++) {
        const level = columns.levels[i];
        columnFlames.setLevel(i, level);
        columnHalos.set(i, shown ? level * (.35 + .65 * night) * (still ? 1 : flicker(real, i * 2.3)) : 0);
      }
      columnFlames.mesh.visible = shown && columnFlames.lit;
      columnLamps.visible = distance < 180;
    }

    // chest
    chest.step(dt, offIsle('bank'), still);
    poseLid();
    if (chest.state.open) name(chestStop, 'sysworld.isles.use_chest_close', 'Close the chest');
    else name(chestStop, 'sysworld.isles.use_chest_open', 'Open the chest');
    const open = smooth(chest.state.t * 1.4 - .3), chestFar = away(CHEST[0], CHEST[2]);
    sparkleTime.value = still ? 1.3 : (sparkleTime.value + dt) % 3600;
    for (let i = 0; i < 18; i++) gold.set(i, chestFar < 60 ? open * (still ? .7 : 1) : 0);
    goldGlow.set(0, chestFar < 200 ? open * (.45 + .55 * night) : 0);
    if (open > 0 && chestFar < lightNear) {
      lightNear = chestFar; lightAt = CHEST; lightRange = 4.5; lightPower = open * (3.2 - 1.2 * night);
      glow.color.setRGB(1, .68, .27);
    }
    if (lightAt) {
      const jitter = still || lightAt === CHEST ? 0 : .045;
      glow.position.set(lightAt[0] + jitter * Math.sin(real * 9.1), lightAt[1] + (lightAt === CHEST ? .5 : lightAt === PALMS_FLAME ? 1.1 : .85) + jitter * Math.sin(real * 13.3), lightAt[2] + jitter * Math.cos(real * 7.7));
      glow.distance = lightRange;
    }
    glow.intensity = lightNear < 260 ? lightPower : 0;

    // bottle
    if (bottle.state.held && away(BOTTLE[0], BOTTLE[2]) > 25 && seen) bottle.drop();
    bottle.step(dt, still);
    if (cardOf === 'bottle' && !bottle.state.held) hideStory();
    if (cardOf === 'chest' && !chest.state.open) hideStory();
    if (bottle.state.held) name(bottleStop, 'sysworld.isles.use_bottle_back', 'Put the bottle back');
    else name(bottleStop, 'sysworld.isles.use_bottle', 'Read the message in the bottle');
    if (away(BOTTLE[0], BOTTLE[2]) < 90) poseBottle(t);
    const twinkle = still || away(BOTTLE[0], BOTTLE[2]) > 45 ? 0 : Math.max(0, Math.sin(real * 1.1)) ** 24;
    gleam.set(0, twinkle > .02 ? twinkle * (1 - bottle.state.lift) : 0);

    // chimes
    chimes.step(dt, t, still);
    if (away(CHIMES[0], CHIMES[2]) < 90) poseChimes();

    // seats: a teleport leaves them
    if (view.active() && offIsle(SEAT_ISLE[view.id()])) view.drop();
    if (view.id() === 'telescope' && view.fov()) {
      if (nodes.telescope) nodes.telescope.visible = false;
      reportScope();
    } else if (scoped) leaveScope();
  }

  return {
    view,
    start() {
      if (started || disposed) return;
      started = true;
      effects();
      register();
      levels();
    },
    // dt is 0 under reduced motion: what the visitor asked for must still happen, so the own clock runs then.
    update(dt, t, night) {
      if (!started || disposed) return;
      const now = performance.now(), passed = calm() ? Math.min(.1, last ? (now - last) / 1000 : 0) : Math.min(.1, Math.max(0, dt));
      last = now;
      clock = (clock + passed) % 3600;
      step(passed, t, night);
    },
    // the lighthouse's beams on the waves
    onWater(uniforms) { beams?.onWater(uniforms); },
    setTier(value) {
      tier = value;
      glow.visible = value !== 'low';
      for (const p of pieces) p.failed = -1;
    },
    dispose() {
      if (disposed) return;
      view.drop();
      disposed = true;
      hideStory();
      quiet();
      for (const remove of removers.splice(0)) remove?.();
      for (const bowl of bowls || []) bowl.dispose();
      beams?.dispose(); lanternFlash?.dispose(); gold?.dispose(); goldGlow?.dispose(); gleam?.dispose(); columnFlames?.dispose(); columnHalos?.dispose();
      for (const island in lanterns) lanterns[island].dispose();
      for (const flag of flags.splice(0)) flag.geometry.dispose();
      for (const geometry of owned.splice(0)) geometry.dispose();
      probeGeometry.dispose(); probeMaterial.dispose(); glow.dispose();
      holder.clear();
      holder.removeFromParent();
    },
  };
}
