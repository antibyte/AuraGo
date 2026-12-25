// The games hall: the overlay lies on the glass, Escape and the button leave, and nothing stays behind.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createArcadeHall, cabinetPlaces, placePoint } from '../ui/js/desktop/apps/sysworld-arcade-hall.js';
import { screenPose, screenRect, createStops } from '../ui/js/desktop/apps/sysworld-stops.js';
import { standPoint } from '../ui/js/desktop/apps/sysworld-land.js';

// --- a DOM with just enough in it, counting what is still attached ------------------------------------------------
const listeners = new Set(), timers = new Set();
let images = [];
const ink = () => new Proxy({ canvas: null }, { get: (o, k) => k in o ? o[k] : (o[k] = () => ({ addColorStop() {} })), set: (o, k, v) => (o[k] = v, true) });
function target(node) {
  node.handlers = [];
  node.addEventListener = (type, fn) => { const row = { node, type, fn }; node.handlers.push(row); listeners.add(row); };
  node.removeEventListener = (type, fn) => {
    const row = node.handlers.find(r => r.type === type && r.fn === fn);
    if (row) { node.handlers.splice(node.handlers.indexOf(row), 1); listeners.delete(row); }
  };
  node.fire = (type, event = {}) => { for (const row of [...node.handlers]) if (row.type === type) row.fn(event); };
  return node;
}
function element(tag) {
  const classes = new Set();
  const node = target({
    tag, children: [], parent: null, style: {}, dataset: {}, attributes: {}, width: 300, height: 150, offsetWidth: 96, offsetHeight: 44,
    classList: { add: n => classes.add(n), remove: n => classes.delete(n), contains: n => classes.has(n), toggle: (n, on) => on ? classes.add(n) : classes.delete(n) },
    setAttribute(k, v) { this.attributes[k] = v; },
    appendChild(child) { child.parent = this; this.children.push(child); return child; },
    replaceChildren() { this.children.length = 0; },
    remove() { if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; },
    contains(other) { return other === this || this.children.some(c => c.contains(other)); },
    querySelector() { return null; }, closest() { return null; },
    focus() { document.activeElement = this; },
  });
  const context = ink();
  node.getContext = () => context;
  return node;
}
const body = element('body');
const document = { createElement: element, body, activeElement: body, hidden: false, documentElement: { lang: 'en' } };
const storage = new Map();
const window = target({
  localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) },
  Image: class { constructor() { images.push(this); this.width = 1080; this.height = 1440; } },
});
window.window = window;
window.document = document;
const audio = [];
window.AudioContext = class {
  constructor() { this.closed = false; this.destination = {}; audio.push(this); }
  createGain() { return { gain: { value: 1 }, connect() {} }; }
  resume() { return Promise.resolve(); }
  close() { this.closed = true; return Promise.resolve(); }
};
const running = new Set();
const fakeGame = id => ({ render(host, wid) { running.add(id + wid); }, dispose(wid) { running.delete(id + wid); }, attract() {} });
let binding = false;
window.SysWorldGames = { regatta: fakeGame('regatta'), corallo: fakeGame('corallo') };
window.SysWorldGameSynth = { create: () => ({ stop() {} }) };
window.GalaxaDeluxe = fakeGame('galaxa');
window.PinballApp = { ...fakeGame('pinball'), inspect: wid => running.has('pinball' + wid) ? { panel: binding ? 'binding' : 'lobby' } : undefined };
window.AuraDesktopModules = { loadAppScript: () => Promise.resolve() };
const source = readFileSync(new URL('../ui/js/desktop/apps/sysworld-arcade.js', import.meta.url), 'utf8');
new Function('window', 'document', 'setTimeout', 'clearTimeout', source)(window, document,
  fn => { const id = { fn }; timers.add(id); return id; }, id => timers.delete(id));
const NS = window.SysWorld;

// --- the glass and what lies on it ----------------------------------------------------------------------------------
// The glass of each cabinet in its own metres, as the models have it: top left, top right, bottom right, bottom left.
const glass = (w, top, zTop, bottom, zBottom) => [[-w, top, zTop], [w, top, zTop], [w, bottom, zBottom], [-w, bottom, zBottom]];
const GLASS = {
  galaxa: glass(.21, 1.5815, -.0756, 1.0535, .1107), corallo: glass(.21, 1.5815, -.0756, 1.0535, .1107),
  regatta: glass(.4, 1.5472, -.5909, .962, -.4585), pinball: glass(.311, 1.044, -.5949, .9041, .5807),
};
const VIEWS = [[1366, 768], [1915, 742], [390, 844], [844, 390], [1024, 600], [320, 640]];
const BUTTON = { width: 96, height: 44 };
const apart = (a, b) => a.left + a.width <= b.left + 1e-6 || b.left + b.width <= a.left + 1e-6
  || a.top + a.height <= b.top + 1e-6 || b.top + b.height <= a.top + 1e-6;
for (const cabinet of cabinetPlaces()) {
  const quad = GLASS[cabinet.id].map(([x, y, z]) => placePoint(cabinet.place, x, y, z));
  for (const [width, height] of VIEWS) {
    const camera = new THREE.PerspectiveCamera(50, width / height, .1, 500);
    const pose = screenPose(quad, camera.fov, camera.aspect);
    camera.position.set(pose.position.x, pose.position.y, pose.position.z);
    camera.quaternion.fromArray(pose.quaternion);
    camera.updateMatrixWorld();
    const rect = screenRect(quad, camera, width, height);
    // The camera stands square to the glass, so its picture is a rectangle: every corner lies on the measured one.
    quad.forEach((corner, i) => {
      const p = new THREE.Vector3(corner.x, corner.y, corner.z).project(camera);
      assert.ok(Math.abs((p.x + 1) * width / 2 - (rect.left + (i === 1 || i === 2 ? rect.width : 0))) < .01, cabinet.id + ' x');
      assert.ok(Math.abs((1 - p.y) * height / 2 - (rect.top + (i > 1 ? rect.height : 0))) < .01, cabinet.id + ' y');
    });
    const plan = NS.arcadeLayout(cabinet.id, rect, { width, height }, BUTTON), where = `${cabinet.id} ${width}x${height}`;
    const box = plan.box, button = { ...plan.button, ...BUTTON };
    if (Math.min(width, height) >= 500) {
      assert.ok(!plan.grown, where + ' stays on the glass');
      for (const [mine, theirs] of [[box.left, rect.left - 1], [box.top, rect.top - 1], [box.width, rect.width + 2], [box.height, rect.height + 2]])
        assert.ok(Math.abs(mine - theirs) < 1e-9, where + ' offset');
    } else if (cabinet.id === 'pinball' && height < 500 && width > height) {
      assert.ok(plan.grown && box.height === height - 12 && box.height > rect.height && box.width >= 420 && plan.game.scale === 1, where + ' takes the short wide picture');
    } else if (plan.grown) {
      assert.ok(box.width >= rect.width, where + ' grows');
      assert.ok(Math.abs(box.width / box.height - (rect.width + 2) / (rect.height + 2)) < 1e-6, where + ' keeps its shape');
    }
    assert.ok(box.left >= -1 && box.top >= -1 && box.left + box.width <= width + 1 && box.top + box.height <= height + 1, where + ' inside');
    assert.ok(apart(box, button), where + ' button covers the game');
    assert.ok(button.left >= 0 && button.top >= 0 && button.left + button.width <= width && button.top + button.height <= height, where + ' button outside');
    const game = plan.game;
    assert.ok(game.width * game.scale <= box.width + 1e-6 && game.height * game.scale <= box.height + 1e-6, where + ' game fits');
    assert.ok(Math.abs(game.left * 2 + game.width * game.scale - box.width) < 1e-6, where + ' game centred');
    if (cabinet.id === 'pinball') assert.ok(game.width >= 420 - 1e-9, where + ' pinball keeps its width');
  }
}
// a sheet of glass that fills the whole view still leaves the button its own strip
{
  const plan = NS.arcadeLayout('corallo', { left: 2, top: 2, width: 596, height: 596 }, { width: 600, height: 600 }, BUTTON);
  assert.ok(apart(plan.box, { ...plan.button, ...BUTTON }));
}

// --- playing and leaving ---------------------------------------------------------------------------------------------
const root = element('div'), host = element('div'), cityCanvas = element('canvas');
root.appendChild(host);
host.appendChild(cityCanvas);
Object.assign(host, { clientWidth: 1366, clientHeight: 768, offsetLeft: 0, offsetTop: 0, querySelector: () => cityCanvas });
const city = { paced: 0, duck: 0, left: 0, screens: new Map() };
let arcade = null;
const inst = {
  windowId: 'w1', root, canvasHost: host, ctx: { t: key => key, api: () => Promise.resolve([{ name: 'A', score: 7000, stage: 3 }]) },
  reducedMotion: () => false, hud: { error() {} },
  city: {
    pace: v => { city.paced = v; }, setDuck: v => { city.duck = v; },
    setScreenCanvas: (id, canvas) => { if (canvas) { city.screens.set(id, canvas); canvas.swStill?.(); } else city.screens.delete(id); },
    leaveScreen: () => { city.left++; arcade.stop(); },
  },
};
arcade = NS.createArcade(inst);
assert.deepEqual([...city.screens.keys()].sort(), ['corallo', 'galaxa', 'pinball', 'pinball-score', 'regatta']);
assert.equal(listeners.size, 0);

const rect = { left: 500, top: 60, width: 360, height: 480 };
const press = key => {
  const event = { key, stopped: false, prevented: false, preventDefault() { this.prevented = true; }, stopImmediatePropagation() { this.stopped = true; } };
  window.fire('keydown', event);
  return event;
};
for (const id of ['galaxa', 'corallo', 'regatta', 'pinball']) {
  await arcade.start(id, rect);
  assert.ok(running.has(id + 'w1:arcade'), id + ' runs');
  assert.ok(city.paced > 0 && city.duck > 0, id + ' slows and quiets the city');
  assert.equal(root.children.length, 3, id + ' stage and button');
  arcade.resize({ ...rect, width: 300, height: 400 });
  for (const key of ['e', 'E', ' ', 'ArrowLeft', 'p']) assert.ok(!press(key).stopped, `${key} belongs to the game`);
  if (id === 'pinball') {
    binding = true;
    assert.ok(!press('Escape').stopped, 'Escape cancels a key binding');
    assert.ok(running.has('pinballw1:arcade'));
    binding = false;
  }
  const before = city.left;
  const event = press('Escape');
  assert.ok(event.stopped && event.prevented, id + ' swallows the leaving Escape');
  assert.equal(city.left, before + 1);
  assert.equal(running.size, 0, id + ' is gone');
  assert.deepEqual([city.paced, city.duck, listeners.size, timers.size, root.children.length], [0, 0, 0, 0, 1], id + ' leaves nothing');
  assert.equal(document.activeElement, cityCanvas, 'the city has the keys again');
}
// the button leaves as well, and so does the city taking the view away
await arcade.start('corallo', rect);
root.children.find(n => n.className === 'sw-arcade-leave').fire('click');
assert.equal(running.size, 0);
// leaving while the game is still loading starts nothing
const pending = arcade.start('regatta', rect);
arcade.stop();
await pending;
assert.equal(running.size, 0);
assert.ok(audio.every(context => context.closed), 'every game closed its sound');
// a failed load says so and returns to the walk
let said = '';
inst.hud.error = key => { said = key; };
window.AuraDesktopModules.loadAppScript = () => Promise.reject(new Error('offline'));
const warn = console.warn;
console.warn = () => {};
await arcade.start('galaxa', rect);
console.warn = warn;
assert.equal(said, 'sysworld.arcade.failed');
assert.deepEqual([root.children.length, listeners.size, city.paced], [1, 0, 0]);
window.AuraDesktopModules.loadAppScript = () => Promise.resolve();
await arcade.start('corallo', rect);
arcade.dispose();
assert.deepEqual([running.size, listeners.size, timers.size, root.children.length, city.screens.size], [0, 0, 0, 1, 0]);
assert.ok(images.every(image => image.onload === null), 'no picture calls back after dispose');

// --- the hall in the scene -------------------------------------------------------------------------------------------
globalThis.document = document;
globalThis.Image = window.Image;
// The kit lists a glass from the bottom: bottom left, bottom right, top right, top left, v running down.
const quadMesh = ([tl, tr, br, bl]) => {
  const corners = [bl, br, tr, tl];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(corners.flat(), 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(corners.flatMap(() => [0, 0, 1]), 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
};
const design = { 'cabinet-upright': GLASS.galaxa, 'cabinet-racer': GLASS.regatta, 'cabinet-pinball': GLASS.pinball };
const load = async id => {
  const model = new THREE.Group();
  for (const name of id === 'games-hall' ? ['neon', 'sign', 'structure'] : ['screen', 'side-art', 'marquee', 'structure']) {
    const part = new THREE.Group(), mesh = quadMesh(design[id] || GLASS.regatta);
    part.name = name;
    mesh.userData.swName = name === 'neon' ? 'aqua' : 'print';
    part.add(mesh);
    model.add(part);
  }
  return model;
};
const group = new THREE.Group(), stops = createStops(), solids = new Map(), sounds = [];
images = [];
const hall = createArcadeHall({
  group, load, addStop: stops.add, onSound: (kind, x, y, z, level) => sounds.push([kind, level]),
  traffic: { solid: (id, box) => solids.set(id, box), removeOwner: owner => { for (const [id, box] of solids) if (box.owner === owner) solids.delete(id); } },
});
assert.equal(hall.quad('galaxa'), null);
await hall.start();
assert.equal(stops.size(), 4);
assert.equal(hall.quad('pinball').length, 4);
// seen from its stop each glass shows its face, so the held camera stands before the cabinet and not inside it
for (const cabinet of cabinetPlaces()) {
  const quad = hall.quad(cabinet.id), pose = screenPose(quad, 50, 16 / 9).position;
  const stand = standPoint(cabinet.stop.x, 0, cabinet.stop.z, cabinet.place.x, cabinet.place.z);
  const mid = axis => quad.reduce((sum, corner) => sum + corner[axis] / 4, 0);
  const before = (pose.x - mid('x')) * (stand.x - mid('x')) + (pose.z - mid('z')) * (stand.z - mid('z'));
  assert.ok(before > 0 && pose.y > mid('y') && quad[0].y > quad[3].y,
    cabinet.id + ' is watched from the front');
}
assert.ok(solids.size >= 13, 'walls, posts and cabinets are solid');
// the walk reaches every stop without standing inside a cabinet
for (const cabinet of cabinetPlaces()) {
  assert.equal(stops.near(cabinet.stop, false)?.id, cabinet.id);
  for (const [name, box] of solids) {
    const dx = cabinet.stop.x - box.x, dz = cabinet.stop.z - box.z, c = Math.cos(box.heading), s = Math.sin(box.heading);
    const x = dx * c - dz * s, z = dx * s + dz * c;
    const gap = Math.hypot(Math.max(box.min[0] - x, 0, x - box.max[0]), Math.max(box.min[2] - z, 0, z - box.max[2]));
    assert.ok(gap > .38, `${cabinet.id}: the visitor fits beside ${name}`);
  }
}
let frames = 0;
const picture = element('canvas');
picture.swFrame = () => { frames++; return true; };
hall.setAttract('corallo', picture);
hall.setAttract('sea-terminal', picture);
const view = new THREE.PerspectiveCamera(60, 16 / 9, .1, 2000);
const eye = hall.quad('corallo'), front = cabinetPlaces().find(c => c.id === 'corallo').stop;
view.position.set(front.x, eye[0].y, front.z);
view.lookAt(eye[0].x, eye[0].y, eye[0].z);
view.updateMatrixWorld();
for (let i = 0; i < 60; i++) hall.update(1 / 60, view, 0);
assert.ok(frames >= 18 && frames <= 21, 'twenty idle frames a second, got ' + frames);
frames = 0;
for (let i = 0; i < 60; i++) hall.update(0, view, 0);
view.rotateY(Math.PI);
view.updateMatrixWorld();
for (let i = 0; i < 60; i++) hall.update(1 / 60, view, 1);
assert.equal(frames, 0, 'no frames at rest, or with the hall behind the visitor');
view.position.x += 60;
view.updateMatrixWorld();
hall.update(1 / 60, view, 1);
assert.equal(group.getObjectByName('sysworld-arcade-screen-corallo').visible, false, 'screens rest far away');
hall.dispose();
assert.deepEqual([group.children.length, stops.size(), solids.size], [0, 0, 0]);
assert.deepEqual(sounds.filter(s => s[0] === 'arcade-room-loop').map(s => s[1]), [1, 0]);
console.log('system world arcade: ok');
