// The visitor's view while he sits on the keeper's bench, lies on a lounger or looks through the ruin's telescope:
// the eye glides from where he stands to the seat, he may look around within limits, and moving stands him up again.
// Pure maths, no three, no DOM. Whoever owns the camera (the world visit) drives it: step() each frame with the
// standing pose, look() with the mouse, stand() on E or Escape. Yaw as in the street view: forward = (-sin, -cos).
//
// createIsleView() -> {attach(), listen(fn), attached(), sit(spec) -> bool, active(), seated(), id(), step(dt, keys, standing,
//   reduced) -> pose|null, look(dx, dy), zoom(delta) -> bool, stand(), drop(), fov(), angles()}
// spec: {id, eye: [x, y, z], yaw, pitch, yawRange, pitchMin, pitchMax, fov?, fovMin?, fovMax?, ended?()}
// standing: {position: {x, y, z}, quaternion: [x, y, z, w]}; pose: the same shape plus fov (0 = the walking lens).

export const SIT_SECONDS = 1.1;
const MOVES = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// yaw about +Y, then pitch about the turned +X.
export function yawPitchQuaternion(yaw, pitch, out = [0, 0, 0, 1]) {
  const sy = Math.sin(yaw / 2), cy = Math.cos(yaw / 2), sp = Math.sin(pitch / 2), cp = Math.cos(pitch / 2);
  out[0] = cy * sp; out[1] = sy * cp; out[2] = -sy * sp; out[3] = cy * cp;
  return out;
}

export function createIsleView() {
  let spec = null, leaving = false, t = 0, yaw = 0, pitch = 0, fov = 0, held = false, onAttach = null, driven = false;
  const pose = { position: { x: 0, y: 0, z: 0 }, quaternion: [0, 0, 0, 1], fov: 0 }, goal = [0, 0, 0, 1], from = [0, 0, 0, 1];
  function finish() {
    const done = spec;
    spec = null; leaving = false; t = 0;
    done?.ended?.();
  }
  const api = {
    // The camera's owner says it will drive the view; only then are there seats to use.
    attach() { if (driven) return; driven = true; onAttach?.(); },
    listen(fn) { onAttach = fn; if (driven) fn(); },
    attached: () => driven,
    sit(next) {
      if (spec && !leaving) return false;
      spec = next; leaving = false; t = 0; yaw = next.yaw; pitch = next.pitch; fov = next.fov || 0;
      // keys still down from walking must be let go before they can stand him up
      held = true;
      return true;
    },
    active: () => !!spec,
    seated: () => !!spec && !leaving,
    id: () => spec?.id ?? null,
    stand() { if (!spec || leaving) return false; leaving = true; return true; },
    // Gone at once: the visit ends, a teleport, dispose.
    drop() { if (spec) finish(); },
    look(dx, dy) {
      if (!spec || leaving) return;
      const k = .0025 * (fov || 43) / 43;
      yaw = clamp(yaw - dx * k, spec.yaw - spec.yawRange, spec.yaw + spec.yawRange);
      pitch = clamp(pitch - dy * k, spec.pitchMin, spec.pitchMax);
    },
    zoom(delta) {
      if (!spec?.fov || leaving) return false;
      fov = clamp(fov * Math.exp(delta * .0012), spec.fovMin, spec.fovMax);
      return true;
    },
    fov: () => spec && !leaving ? fov : 0,
    angles: () => ({ yaw, pitch }),
    step(dt, keys, standing, reduced = false) {
      if (!spec) return null;
      let moving = false;
      if (keys) for (let i = 0; i < MOVES.length; i++) if (keys.has(MOVES[i])) { moving = true; break; }
      if (!moving) held = false;
      else if (!held && !leaving) leaving = true;
      t = reduced ? (leaving ? 0 : 1) : clamp(t + (leaving ? -dt : dt) / SIT_SECONDS, 0, 1);
      if (leaving && t <= 0) { finish(); return null; }
      const e = t * t * (3 - 2 * t), at = standing.position, eye = spec.eye;
      pose.position.x = at.x + (eye[0] - at.x) * e;
      pose.position.z = at.z + (eye[2] - at.z) * e;
      // sitting down sinks late, standing up rises early: the knees bend
      pose.position.y = at.y + (eye[1] - at.y) * e * e;
      const q = standing.quaternion;
      from[0] = q[0] ?? q.x; from[1] = q[1] ?? q.y; from[2] = q[2] ?? q.z; from[3] = q[3] ?? q.w;
      yawPitchQuaternion(yaw, pitch, goal);
      const sign = from[0] * goal[0] + from[1] * goal[1] + from[2] * goal[2] + from[3] * goal[3] < 0 ? -1 : 1;
      let n = 0;
      for (let i = 0; i < 4; i++) { const v = from[i] * sign * (1 - e) + goal[i] * e; pose.quaternion[i] = v; n += v * v; }
      n = Math.sqrt(n) || 1;
      for (let i = 0; i < 4; i++) pose.quaternion[i] /= n;
      // the telescope's lens comes in at the eyepiece, not on the way there
      pose.fov = fov && !leaving && t > .7 ? fov : 0;
      return pose;
    },
  };
  return api;
}
