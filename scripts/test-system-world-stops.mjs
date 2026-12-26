// The registry of things one can use with E and the pose in front of a glass (sysworld-stops.js).
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createStops, createHeldView, planQuad, screenPose, screenRect, SCREEN_FILL } from '../ui/js/desktop/apps/sysworld-stops.js';
import { standPoint } from '../ui/js/desktop/apps/sysworld-land.js';

// A glass of w x h metres at `centre`, turned by yaw and leaned back by tilt: corners TL, TR, BR, BL.
function glass(w, h, centre, yaw, tilt) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-tilt, yaw, 0, 'YXZ'));
  return [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([sx, sy]) => new THREE.Vector3(sx * w / 2, sy * h / 2, 0).applyQuaternion(q).add(centre));
}

function look(quad, fov, width, height) {
  const camera = new THREE.PerspectiveCamera(fov, width / height, .15, 9000);
  const pose = screenPose(quad, fov, width / height);
  camera.position.copy(pose.position); camera.quaternion.fromArray(pose.quaternion); camera.updateMatrixWorld();
  return { camera, pose };
}
const project = (p, camera, width, height) => {
  const v = new THREE.Vector3(p.x, p.y, p.z).project(camera);
  return [(v.x + 1) * width / 2, (1 - v.y) * height / 2];
};

// The four corners lie on a centred rectangle that fills the wanted share of the picture, wider or narrower than the glass.
for (const [width, height] of [[1600, 700], [1280, 800], [600, 900], [360, 780]]) for (const [w, h, yaw, tilt] of [[1.2, .75, .7, 0], [.9, .56, -2.4, .5], [.5, .62, 3.1, .24]]) {
  const quad = glass(w, h, new THREE.Vector3(41, 3.2, 188), yaw, tilt), { camera } = look(quad, 55, width, height);
  const [tl, tr, br, bl] = quad.map(p => project(p, camera, width, height));
  const near = (a, b, what) => assert.ok(Math.abs(a - b) < .5, `${what} ${a} != ${b} at ${width}x${height} glass ${w}x${h}`);
  near(tl[0], bl[0], 'left edge upright'); near(tr[0], br[0], 'right edge upright'); near(tl[1], tr[1], 'top edge level'); near(bl[1], br[1], 'bottom edge level');
  near(tl[0] + tr[0], width, 'centred across'); near(tl[1] + bl[1], height, 'centred down');
  const share = Math.max((tr[0] - tl[0]) / width, (bl[1] - tl[1]) / height);
  assert.ok(Math.abs(share - SCREEN_FILL) < 1e-6, 'fills ' + share);
  near((tr[0] - tl[0]) / (bl[1] - tl[1]), w / h, 'keeps the glass format');
  const rect = screenRect(quad, camera, width, height);
  near(rect.left, tl[0], 'rect left'); near(rect.top, tl[1], 'rect top'); near(rect.left + rect.width, br[0], 'rect right'); near(rect.top + rect.height, br[1], 'rect bottom');
}

// A glass on an upright plan-space stand is met where the shader draws it (planQuad bends like GLSL landStand). The
// bend's scale changes along the glass, so it is a hair of a parallelogram there; the rectangle splits that evenly.
{
  const flat = [{ x: 55.6, y: 1.55, z: 69 }, { x: 56.4, y: 1.55, z: 69 }, { x: 56.4, y: 1.05, z: 69 }, { x: 55.6, y: 1.05, z: 69 }];
  const quad = planQuad(flat, 56, 69);
  assert.deepEqual(quad[1], standPoint(56.4, 1.55, 69, 56, 69));
  const { camera } = look(quad, 55, 1100, 640), rect = screenRect(quad, camera, 1100, 640);
  const want = quad.map(p => project(p, camera, 1100, 640));
  for (const [i, x, y] of [[0, rect.left, rect.top], [1, rect.left + rect.width, rect.top], [2, rect.left + rect.width, rect.top + rect.height], [3, rect.left, rect.top + rect.height]]) {
    assert.ok(Math.hypot(want[i][0] - x, want[i][1] - y) < 2, 'corner ' + i + ' ' + want[i] + ' | ' + [x, y]);
  }
  assert.ok(Math.abs(rect.left + rect.width / 2 - 550) < .5 && Math.abs(rect.top + rect.height / 2 - 320) < .5, 'centred');
}

// Registry: range, facing, plan against world, removal.
{
  const stops = createStops(), remove = stops.add({ kind: 'cabinet', id: 'a', x: 0, z: -2, range: 3 });
  stops.add({ kind: 'bench', id: 'w', x: 0, z: -2, range: 3, world: true });
  const at = { x: 0, z: 0 };
  assert.equal(stops.near(at, false, { x: 0, z: -1 }).id, 'a');
  assert.equal(stops.near(at, true, { x: 0, z: -1 }).id, 'w');
  assert.equal(stops.near(at, false, { x: 0, z: 1 }), null, 'behind the back');
  assert.equal(stops.near({ x: 0, z: -1.6 }, false, { x: 0, z: 1 }).id, 'a', 'touching counts whichever way one looks');
  assert.equal(stops.near({ x: 0, z: 2 }, false, null), null, 'out of range');
  assert.deepEqual(stops.collect(at, false, null).map(c => [c.kind, c.id, c.distance]), [['cabinet', 'a', 2]]);
  remove(); assert.equal(stops.near(at, false, null), null); assert.equal(stops.size(), 1);
}

// Held view: the pose comes back on close, the glass is told once and after a resize, the booth reports its end.
{
  const camera = new THREE.PerspectiveCamera(55, 1.6), events = [];
  camera.position.set(1, 2.4, 3);
  const held = createHeldView({ camera, onScreen: v => events.push(['screen', v.open, v.id]), onStop: v => events.push(['stop', v.open, v.id]) });
  const quad = glass(1, .6, new THREE.Vector3(0, 2, -4), 0, 0);
  held.open({ kind: 'sea-terminal', id: 't', screen: { quad: () => quad } });
  const { camera: view } = look(quad, 55, 800, 500);
  held.report(view, 800, 500); held.report(view, 800, 500);
  assert.equal(events.length, 1, 'told once while nothing changes');
  held.report(view, 900, 500); assert.equal(events.length, 2);
  camera.position.set(9, 9, 9);
  assert.ok(held.close()); assert.equal(held.close(), false);
  assert.deepEqual(camera.position.toArray(), [1, 2.4, 3]);
  assert.deepEqual(events.at(-1), ['screen', false, 't']);
  let released = 0;
  held.open({ kind: 'booth', id: 'booth', view: () => null, release: () => released++ });
  assert.equal(held.pose(55, 1.6), null);
  held.close();
  assert.equal(released, 1); assert.deepEqual(events.at(-1), ['stop', false, 'booth']);
}
console.log('system world stops: ok');
