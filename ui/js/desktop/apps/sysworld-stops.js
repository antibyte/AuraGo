// Things the visitor can use with E (a registry), and the ride in front of a glass: the camera pose that shows a screen
// straight on, the pixel rectangle the glass then covers (for the HTML that lies on it), and the held view that the
// screen ride and the phone booth share. Pure maths, no DOM, no clock; scripts/test-system-world-stops.mjs.
//
// Stop: {kind, id, x, z, range, world, label, fallback?, owner?, start?(stop), screen?: {quad(): P3[4]|null, fill?, exitKey?}}
//   world   false: x, z are plan metres (the city); true: world metres (islands, sea)
//   label   translation key of the prompt, `fallback` its English text; without a label the HUD says interact_<kind>
//   screen  E glides in front of this glass; `quad` returns its corners in world metres in the order top left, top
//           right, bottom right, bottom left as the viewer sees them. exitKey false: E does not leave (it is a game key).
import * as THREE from 'three';
import { standPoint } from './sysworld-land.js';

// The share of the picture's height or width (whichever binds) a glass fills.
export const SCREEN_FILL = .86;
// A stop counts when the visitor roughly faces it (cosine), or stands this close to it.
const FACING = .3, TOUCHING = .6;

export function createStops() {
  const stops = new Set();
  // Appends {kind, id, distance, label, fallback, stop} of every stop in reach to `into`; `dir` {x, z} may be null.
  function collect(position, world, dir, into = []) {
    const length = dir ? Math.hypot(dir.x, dir.z) : 0;
    for (const stop of stops) {
      if (!!stop.world !== !!world) continue;
      const dx = stop.x - position.x, dz = stop.z - position.z, distance = Math.hypot(dx, dz);
      if (distance >= stop.range) continue;
      if (length > 1e-6 && distance > TOUCHING && dx * dir.x + dz * dir.z < FACING * distance * length) continue;
      into.push({ kind: stop.kind, id: stop.id, distance, label: stop.label, fallback: stop.fallback, stop });
    }
    return into;
  }
  return {
    // Returns the function that takes the stop away again.
    add(stop) { stops.add(stop); return () => { stops.delete(stop); }; },
    collect,
    near(position, world, dir) {
      let best = null;
      for (const c of collect(position, world, dir)) if (!best || c.distance < best.distance) best = c;
      return best?.stop || null;
    },
    size: () => stops.size,
    clear() { stops.clear(); },
  };
}

// The world corners of a glass on an upright plan-space model standing at (anchorX, anchorZ): the same bend the vertex
// shader gives it (sysworld-land.js standPoint).
export function planQuad(corners, anchorX, anchorZ) {
  return corners.map(c => standPoint(c.x, c.y, c.z, anchorX, anchorZ));
}

const right = new THREE.Vector3(), up = new THREE.Vector3(), normal = new THREE.Vector3(), basis = new THREE.Matrix4();
const turn = new THREE.Quaternion(), point = new THREE.Vector3();

// Where a camera with vertical field `fov` (degrees) and `aspect` stands to see the glass straight on, centred, filling
// `fill` of the picture. Returns {position: {x, y, z}, quaternion: [x, y, z, w]} in the quad's space.
export function screenPose(quad, fov, aspect, fill = SCREEN_FILL, out = { position: { x: 0, y: 0, z: 0 }, quaternion: [0, 0, 0, 1] }) {
  const [tl, tr, br, bl] = quad;
  right.set((tr.x - tl.x + br.x - bl.x) / 2, (tr.y - tl.y + br.y - bl.y) / 2, (tr.z - tl.z + br.z - bl.z) / 2);
  up.set((tl.x - bl.x + tr.x - br.x) / 2, (tl.y - bl.y + tr.y - br.y) / 2, (tl.z - bl.z + tr.z - br.z) / 2);
  const halfWidth = right.length() / 2, halfHeight = up.length() / 2;
  right.normalize();
  normal.crossVectors(right, up).normalize();
  up.crossVectors(normal, right);
  const t = Math.tan(fov * Math.PI / 360) * fill;
  const distance = Math.max(halfHeight / t, halfWidth / (t * aspect));
  turn.setFromRotationMatrix(basis.makeBasis(right, up, normal));
  turn.toArray(out.quaternion);
  out.position.x = (tl.x + tr.x + br.x + bl.x) / 4 + normal.x * distance;
  out.position.y = (tl.y + tr.y + br.y + bl.y) / 4 + normal.y * distance;
  out.position.z = (tl.z + tr.z + br.z + bl.z) / 4 + normal.z * distance;
  return out;
}

const px = new Float64Array(4), py = new Float64Array(4);
// The pixel rectangle {left, top, width, height} the glass covers in a `width` x `height` picture of `camera` (its
// world matrix must be current). Each side is the mean of its two corners, so a hair of keystone splits evenly.
export function screenRect(quad, camera, width, height, out = { left: 0, top: 0, width: 0, height: 0 }) {
  for (let i = 0; i < 4; i++) {
    point.set(quad[i].x, quad[i].y, quad[i].z).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
    px[i] = (point.x + 1) * width / 2; py[i] = (1 - point.y) * height / 2;
  }
  out.left = (px[0] + px[3]) / 2; out.top = (py[0] + py[1]) / 2;
  out.width = (px[1] + px[2]) / 2 - out.left; out.height = (py[2] + py[3]) / 2 - out.top;
  return out;
}

// The view held in front of something: a screen (spec.screen) or the phone booth (spec.view). One at a time. It only
// keeps the plan camera's pose for the way back and tells the app when the glass is in place; who moves the camera is
// the caller (the scene carries the view camera to `pose()`).
export function createHeldView({ camera, onScreen = null, onStop = null }) {
  const back = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() };
  const pose = { position: { x: 0, y: 0, z: 0 }, quaternion: [0, 0, 0, 1] };
  const rect = { left: 0, top: 0, width: 0, height: 0 }, sent = { left: 0, top: 0, width: 0, height: 0, w: 0, h: 0 };
  let held = null, shown = false;
  return {
    get kind() { return held?.kind || null; },
    get id() { return held?.id ?? null; },
    get exitKey() { return held?.screen?.exitKey !== false; },
    // {kind, id, screen?: {quad, fill?, exitKey?}, view?(): pose|null, release?()}
    open(spec) {
      held = spec; shown = false;
      back.position.copy(camera.position); back.quaternion.copy(camera.quaternion);
    },
    close() {
      if (!held) return false;
      const gone = held, told = shown;
      held = null; shown = false;
      camera.position.copy(back.position); camera.quaternion.copy(back.quaternion);
      gone.release?.();
      if (told) onScreen?.({ id: gone.id, kind: gone.kind, rect: null, open: false });
      if (!gone.screen) onStop?.({ kind: gone.kind, id: gone.id, open: false });
      return true;
    },
    // The world pose to carry the view to, or null to leave the picture where the plan camera has it.
    pose(fov, aspect) {
      if (!held) return null;
      if (!held.screen) return held.view?.() || null;
      const quad = held.screen.quad();
      return quad ? screenPose(quad, fov, aspect, held.screen.fill ?? SCREEN_FILL, pose) : null;
    },
    // Call while the camera rests: announces the glass once, and again whenever its rectangle or the picture changes.
    report(view, width, height) {
      const quad = held?.screen?.quad();
      if (!quad) return;
      screenRect(quad, view, width, height, rect);
      if (shown && sent.w === width && sent.h === height && Math.abs(rect.left - sent.left) < .25 && Math.abs(rect.top - sent.top) < .25
        && Math.abs(rect.width - sent.width) < .25 && Math.abs(rect.height - sent.height) < .25) return;
      shown = true;
      sent.left = rect.left; sent.top = rect.top; sent.width = rect.width; sent.height = rect.height; sent.w = width; sent.h = height;
      onScreen?.({ id: held.id, kind: held.kind, rect: { ...rect }, open: true });
    },
  };
}
