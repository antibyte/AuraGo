// The two views of the race boat, pure: `chase` behind the stern and `helm` in the driver's seat. Takes the voyage
// state, hands out a world pose {position, quaternion [x,y,z,w], fov}; the camera looks along its -Z as in three.
// env: {ground(x,z), sea(x,z,t)?, t?, reduced?}.
export const boatCameraLimits = Object.freeze({
  back: 9.5, deck: .92, above: 3.1, aimAhead: 5, aimUp: 1.05, follow: 3.2, damping: .85, inertia: 1.6, swing: 3,
  horizon: .2, fov: 50, fovFast: 60, helmFov: 62, helmFovFast: 66, floor: .6, rest: 2.5, blend: .6,
  // The driver's eye in the model's frame (assets/system-world/island/models/boat.py: wheel at .42/.79/.36, the seat
  // cushion tops out at .36, the windscreen's frame at about 1.29).
  eyeX: -.28, eyeY: 1.38, eyeZ: .38, helmDip: -.22, helmTake: .45, intoTurn: .11,
});

const L = boatCameraLimits, TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const smooth = t => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
const wrap = a => a - TAU * Math.floor((a + Math.PI) / TAU);

export function createBoatCamera() {
  const pose = { position: { x: 0, y: 0, z: 0 }, quaternion: [0, 0, 0, 1], fov: L.fov, view: 'chase' };
  const chase = new Float64Array(4), helm = new Float64Array(4);
  let view = 'chase', weight = 0, fresh = true;
  let lookYaw = 0, lookPitch = 0, idle = 0;
  let yaw = 0, height = 0, lagX = 0, lagZ = 0, lagVX = 0, lagVZ = 0, oldVX = 0, oldVZ = 0, accX = 0, accZ = 0;
  let dip = 0, dipV = 0, raise = 0, wide = 0, turn = 0, lastX = 0, lastZ = 0;
  let cx = 0, cy = 0, cz = 0, hx = 0, hy = 0, hz = 0;

  // ---- step: everything down to the end marker allocates nothing ----
  // Ry(yaw)·Rx(pitch)·Rz(roll)
  function turned(out, ya, pi, ro) {
    const sy = Math.sin(ya / 2), cyaw = Math.cos(ya / 2), sp = Math.sin(pi / 2), cp = Math.cos(pi / 2), sr = Math.sin(ro / 2), cr = Math.cos(ro / 2);
    out[0] = cyaw * sp * cr + sy * cp * sr; out[1] = sy * cp * cr - cyaw * sp * sr;
    out[2] = cyaw * cp * sr - sy * sp * cr; out[3] = cyaw * cp * cr + sy * sp * sr;
  }
  const waterAt = (env, x, z) => env.sea ? env.sea(x, z, env.t || 0) : 0;

  function follow(dt, state, env, calm) {
    const k = 1 - Math.exp(-4.5 * dt);
    yaw += wrap(state.heading - yaw) * k;
    height += (state.y - height) * (1 - Math.exp(-2.6 * dt));
    // the camera has weight: speeding up leaves it behind, a turn swings it outwards
    const ax = dt > 0 ? clamp((state.vx - oldVX) / dt, -18, 18) : 0, az = dt > 0 ? clamp((state.vz - oldVZ) / dt, -18, 18) : 0;
    oldVX = state.vx; oldVZ = state.vz;
    const soft = 1 - Math.exp(-10 * dt), w = L.follow;
    accX += (ax - accX) * soft; accZ += (az - accZ) * soft;
    lagVX += (-w * w * lagX - 2 * L.damping * w * lagVX - L.inertia * accX) * dt; lagVZ += (-w * w * lagZ - 2 * L.damping * w * lagVZ - L.inertia * accZ) * dt;
    lagX += lagVX * dt; lagZ += lagVZ * dt;
    const far = Math.hypot(lagX, lagZ);
    if (far > L.swing) { lagX *= L.swing / far; lagZ *= L.swing / far; }
    // behind the stern, turned round the boat by the mouse
    const a = yaw + lookYaw, fx = Math.cos(a), fz = -Math.sin(a);
    const reach = Math.hypot(L.back, L.above - L.aimUp + L.deck), tilt = Math.atan2(L.above + L.deck - L.aimUp, L.back) + lookPitch;
    const back = reach * Math.cos(tilt), aimY = height + L.aimUp;
    const x = state.x - fx * back + lagX, z = state.z - fz * back + lagZ;
    let y = aimY + reach * Math.sin(tilt) + dip * .35;
    const aimX = state.x + Math.cos(yaw) * L.aimAhead * Math.cos(lookYaw), aimZ = state.z - Math.sin(yaw) * L.aimAhead * Math.cos(lookYaw);
    // never under the sea, never in the ground, and the boat stays in sight over a rise
    let need = Math.max(waterAt(env, x, z), env.ground ? env.ground(x, z) : -Infinity) + L.floor - y;
    if (env.ground) for (let i = 1; i < 8; i++) {
      const f = i / 8, gx = state.x + (x - state.x) * f, gz = state.z + (z - state.z) * f;
      need = Math.max(need, (env.ground(gx, gz) + .35 - (height + L.aimUp)) / f + height + L.aimUp - y);
    }
    need = Math.max(0, need);
    // up at once, down gently
    raise = need > raise ? need : raise + (need - raise) * (1 - Math.exp(-2 * dt));
    y += raise;
    cx = x; cy = y; cz = z;
    const dx = aimX - x, dz = aimZ - z;
    turned(chase, Math.atan2(-dx, -dz), Math.atan2(aimY - y, Math.hypot(dx, dz)), calm ? 0 : -L.horizon * state.roll);
  }

  function seat(state, env, calm) {
    const h = state.heading, c = Math.cos(h), s = Math.sin(h), cp = Math.cos(state.pitch), sp = Math.sin(state.pitch), cr = Math.cos(state.roll), sr = Math.sin(state.roll);
    // the seat moves with the hull (roll about the keel line, then pitch), the head only takes part of the angles
    const ey = L.eyeY * cr - L.eyeZ * sr, ez = L.eyeZ * cr + L.eyeY * sr, ex = L.eyeX * cp - ey * sp, up = L.eyeX * sp + ey * cp;
    hx = state.x + c * ex + s * ez; hz = state.z - s * ex + c * ez; hy = state.y + up + dip * .5;
    hy = Math.max(hy, waterAt(env, hx, hz) + L.floor);
    turned(helm, h - Math.PI / 2 - turn * L.intoTurn + lookYaw, L.helmDip + L.helmTake * state.pitch + lookPitch, calm ? 0 : -L.helmTake * state.roll);
  }

  function step(dt, state, env) {
    dt = dt > 0 ? Math.min(dt, .1) : 0;
    const calm = typeof env.reduced === 'function' ? env.reduced() : !!env.reduced;
    // a boat put somewhere else takes the camera with it
    if (fresh || Math.hypot(state.x - lastX, state.z - lastZ) > 15) {
      fresh = false;
      yaw = state.heading; height = state.y; oldVX = state.vx; oldVZ = state.vz; turn = state.rudder;
      lagX = lagZ = lagVX = lagVZ = accX = accZ = dip = dipV = raise = 0;
    }
    lastX = state.x; lastZ = state.z;
    // the look comes home by itself while driving
    idle += dt;
    if (idle > L.rest && Math.abs(state.speed) > 1) {
      const back = Math.exp(-2.2 * dt);
      lookYaw *= back; lookPitch *= back;
    }
    if (calm) dip = dipV = 0;
    else {
      if (state.slam) dipV -= state.slam * 1.3;
      dipV += (-120 * dip - 14 * dipV) * dt; dip += dipV * dt;
    }
    turn += (state.rudder - turn) * (1 - Math.exp(-3 * dt));
    const fast = calm ? 0 : smooth(Math.abs(state.speed) / 31);
    wide += (fast - wide) * (1 - Math.exp(-2.5 * dt));
    if (calm) wide = 0;
    follow(dt, state, env, calm);
    seat(state, env, calm);
    const goal = view === 'helm' ? 1 : 0;
    weight += clamp(goal - weight, -dt / L.blend, dt / L.blend);
    const m = smooth(weight);
    pose.position.x = cx + (hx - cx) * m; pose.position.y = cy + (hy - cy) * m; pose.position.z = cz + (hz - cz) * m;
    const sign = chase[0] * helm[0] + chase[1] * helm[1] + chase[2] * helm[2] + chase[3] * helm[3] < 0 ? -1 : 1;
    let l = 0;
    for (let i = 0; i < 4; i++) { const v = chase[i] * (1 - m) + helm[i] * sign * m; pose.quaternion[i] = v; l += v * v; }
    l = Math.sqrt(l);
    for (let i = 0; i < 4; i++) pose.quaternion[i] /= l;
    const near = L.fov + (L.fovFast - L.fov) * wide, inside = L.helmFov + (L.helmFovFast - L.helmFov) * wide;
    pose.fov = near + (inside - near) * m;
    pose.view = view;
    return pose;
  }
  // ---- end of step ----

  return {
    step,
    toggle() { view = view === 'chase' ? 'helm' : 'chase'; lookYaw = lookPitch = 0; return view; },
    view: () => view,
    // dx, dy in pixels of mouse or finger travel.
    look(dx, dy) {
      idle = 0;
      const inside = view === 'helm';
      lookYaw = inside ? clamp(lookYaw - dx * .0032, -2.4, 2.4) : wrap(lookYaw - dx * .0042);
      lookPitch = inside ? clamp(lookPitch - dy * .0028, -.7, .6) : clamp(lookPitch + dy * .0032, -.24, .75);
    },
    reset() { fresh = true; lookYaw = lookPitch = 0; idle = 0; weight = view === 'helm' ? 1 : 0; },
  };
}
