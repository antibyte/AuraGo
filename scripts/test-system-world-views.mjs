// The plan map and arrival pictures: projection copy against sysworld-land.js, buttons inside the board, the
// heading of the viewer marker, and the committed pictures against their cameras. node scripts/test-system-world-views.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import { landHeight, toWorld, landScale } from '../ui/js/desktop/apps/sysworld-land.js';
import { districts as layout } from '../ui/js/desktop/apps/sysworld-island-city-layout.js';
import { INTRO } from '../ui/js/desktop/apps/sysworld-shots.js';

const nodes = [];
function node() {
  const attributes = {}, classes = new Set();
  const made = {
    style: { setProperty() {} }, dataset: {}, clientWidth: 600, attributes,
    classList: { add: c => classes.add(c), toggle: (c, on) => on ? classes.add(c) : classes.delete(c), contains: c => classes.has(c) },
    setAttribute: (k, v) => { attributes[k] = String(v); }, getAttribute: k => attributes[k] ?? null, hasAttribute: k => k in attributes,
    append() {}, addEventListener() {},
  };
  nodes.push(made);
  return made;
}
const context = { window: {}, document: { createElement: node, createElementNS: node } };
for (const file of ['kit', 'views', 'map', '']) {
  vm.runInNewContext(await fs.readFile('ui/js/desktop/apps/sysworld-hud' + (file && '-' + file) + '.js', 'utf8'), context);
}
const NS = context.window.SysWorld, V = NS.views;

for (let x = -200; x <= 200; x += 3.7) for (let z = -200; z <= 200; z += 3.7) {
  const a = V.toWorld(x, z), b = toWorld(x, z);
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < .001 && Math.abs(a.scale - landScale(x, z)) < 1e-9, 'bend differs at ' + x + ',' + z);
  assert.ok(Math.abs(V.landHeight(x, z) - landHeight(x, z)) < .001, 'terrace height differs at ' + x + ',' + z);
}
assert.deepEqual({ ...V.roofs }, Object.fromEntries(layout.map(d => [d.id, d.height])), 'roof heights');
const centre = V.projectWorld(...V.map.target);
assert.ok(Math.abs(centre[0] - V.map.width / 2) < 1e-6 && Math.abs(centre[1] - V.map.height / 2) < 1e-6, 'camera target is the picture centre');

const root = node(), buttons = {};
const map = NS.createPlanMap({ L: key => key, root, select() {} }, node(), id => (buttons[id] = node()));
assert.equal(Object.keys(map.blocks).length, 7);
for (const block of Object.values(map.blocks)) assert.match(block.attributes.d, /^M[\d.]+ [\d.]+(L[\d.]+ [\d.]+)+Z$/);
const frames = V.frames(NS.districts, NS.map.island);
for (const [width, height, frame] of [[1600, 775, frames.wide], [1100, 575, frames.close], [700, 775, frames.close], [390, 655, frames.close]]) {
  root.clientWidth = width; root.clientHeight = height; map.fit(width);
  for (const [id, , , x, z] of NS.districts) {
    const left = parseFloat(buttons[id].style.left), top = parseFloat(buttons[id].style.top);
    assert.ok(left > 8 && left < 92 && top > 8 && top < 96, width + 'x' + height + ' ' + id + ' button outside the board: ' + left + ' ' + top);
    const roof = V.project(x, z, V.roofs[id]);
    assert.ok(Math.abs(left - (roof[0] - frame[0]) / frame[2] * 100) < .01, width + ' ' + id + ' uses the wrong frame');
  }
}

// The marker stands on the projected plan position and points where the viewer looks on the oblique picture.
const viewer = nodes.find(n => n.attributes.class === 'sw-map-camera');
const picture = nodes.find(n => n.attributes.class === 'sw-map-picture');
assert.equal(picture.attributes.href, undefined, 'the picture must not load before the map is shown');
map.show(true);
assert.equal(picture.attributes.href, '/3d/system-world/island/views/map.webp');
root.clientWidth = 1600; root.clientHeight = 775;
const screen = (x, z) => { const at = toWorld(x, z); return V.projectWorld(at.x, landHeight(x, z), at.z); };
for (const [x, z, fx, fz] of [[0, 66, 0, -1], [-30, 0, 1, 0], [43, 20, 0, 1], [20, 36, -.7, -.7]]) {
  map.see(x, z, fx, fz); map.show(true);
  const match = /^translate\(([-\d.]+) ([-\d.]+)\) rotate\(([-\d.]+)\)$/.exec(viewer.attributes.transform);
  assert.ok(match, 'marker transform ' + viewer.attributes.transform);
  const here = screen(x, z), ahead = screen(x + fx, z + fz), turn = Number(match[3]) * Math.PI / 180;
  assert.ok(Math.hypot(match[1] - here[0], match[2] - here[1]) < .2, 'marker position');
  const along = [ahead[0] - here[0], ahead[1] - here[1]], length = Math.hypot(...along);
  assert.ok((Math.sin(turn) * along[0] - Math.cos(turn) * along[1]) / length > .995, 'marker heading for ' + [fx, fz]);
}

const list = JSON.parse(await fs.readFile('ui/3d/system-world/island/views/views.json', 'utf8'));
const cameras = { map: [V.map.position, V.map.target, V.map.fov] };
for (const time of ['day', 'evening', 'night']) cameras['arrival-' + time] = [INTRO.positions[0], INTRO.targets[0], 45];
for (const [name, [position, target, fov]] of Object.entries(cameras)) {
  const bytes = await fs.readFile('ui/3d/system-world/island/views/' + name + '.webp'), entry = list[name];
  assert.equal(createHash('sha256').update(bytes).digest('hex'), entry.sha256, name + ' differs from views.json');
  assert.ok(bytes.length <= (name === 'map' ? 700_000 : 450_000), name + ' is too large');
  assert.deepEqual(entry.camera.position, Array.from(position, n => +n.toFixed(2)), name + ' was rendered from another camera; run scripts/render-system-world-views.mjs');
  assert.deepEqual([entry.camera.target, entry.camera.fov], [[...target], fov], name + ' camera');
}
console.log('system-world views ok');
