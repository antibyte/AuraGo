/* AuraGo chess - camera and light of the capture duels.
 *
 * Takes the player's camera for the length of a shot and gives it back to the
 * exact same pose: camera path between the keys of the duel, the choice of the
 * side with the clearer view, shake, the dimming of the room with one spot on
 * the pair, and the fading of figures that stand in the way. The classic set
 * uses the small nudge of the same rig.
 *
 * Everything positional is in the space of `space` (the piece group); duel
 * coordinates are [f, u, s]: along attacker -> victim, up, sideways.
 */
(function () {
  'use strict';

  const BLEND_S = 0.9;
  const RETURN_S = 0.9;
  const NEAR = 0.008;
  const FLOOR_U = 0.006;
  const RIM_CLEAR = 0.024;
  const MIN_ASPECT = 1.2;
  const BLOCK_R = 0.022;
  const FIGURE_TOP = 0.095;
  const FADED = 0.1;
  const LENS_R = 0.05;
  const FADE_RATE = 4;
  const SHAKE_MAX = 0.012;
  const SPOT_POWER = 0.2;
  const START_DIM = 0.5;
  const NUDGE = 0.12;

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const smooth = (k) => k * k * (3 - 2 * k);
  const noise = (x) => Math.sin(x) * 0.62 + Math.sin(x * 2.31 + 1.7) * 0.38;

  /* Distance on the board plane between point p and the segment a-b. */
  function segDist(px, pz, ax, az, bx, bz) {
    const lx = bx - ax;
    const lz = bz - az;
    const len2 = lx * lx + lz * lz;
    const k = len2 < 1e-12 ? 0 : clamp(((px - ax) * lx + (pz - az) * lz) / len2, 0, 1);
    return Math.hypot(px - ax - lx * k, pz - az - lz * k);
  }

  /* 1 or -1: the side of the duel axis from which fewer figures hide the fight.
     figures: [{x, z}] without the pair, victimPos {x, z}, dir unit {x, z},
     keys: the camera keys of the duel; prefer decides a tie. */
  function chooseSide(figures, victimPos, dir, keys, prefer) {
    const count = (side) => {
      let sum = 0;
      (keys || []).forEach((key) => {
        const at = (v) => ({
          x: victimPos.x + dir.x * v[0] - dir.z * v[2] * side,
          z: victimPos.z + dir.z * v[0] + dir.x * v[2] * side
        });
        const from = at(key.pos);
        const to = at(key.look);
        (figures || []).forEach((f) => { if (segDist(f.x, f.z, from.x, from.z, to.x, to.z) < BLOCK_R) sum += 1; });
      });
      return sum;
    };
    const plus = count(1);
    const minus = count(-1);
    if (plus < minus) return 1;
    if (minus < plus) return -1;
    return prefer === -1 ? -1 : 1;
  }

  function create(opts) {
    const THREE = opts.THREE;
    const scene = opts.scene;
    const camera = opts.camera;
    const controls = opts.controls;
    const space = opts.space;
    const square = opts.square;
    const lift = opts.lift;
    const lights = opts.lights || {};
    const backdrop = opts.backdrop;
    const V = () => new THREE.Vector3();

    /* Made once, at start-up, and dark: a light added later recompiles every material. */
    const spot = new THREE.SpotLight(0xffdcb4, 0, 1.2, 0.46, 0.85, 2);
    spot.position.set(0, 0.3, 0);
    spot.castShadow = false;
    scene.add(spot);
    scene.add(spot.target);

    const home = { pos: V(), target: V(), quat: new THREE.Quaternion(), fov: 31, near: 0.05 };
    const from = { pos: V(), target: V(), fov: 31 };
    const pos = V();
    const look = V();
    const pathPos = V();
    const pathLook = V();
    const pair = V();
    const local = V();
    const offset = V();
    const world = V();
    const origin = V();
    const dir = V();
    const rimHome = V();
    const rimShot = V();
    const base = { hemi: 0, key: 0, rim: 0, env: 1, backdrop: new THREE.Color() };
    let mode = 'idle'; /* idle | shot | return | nudge */
    let keys = [];
    let side = 1;
    let fov = 31;
    let weight = 0;
    let dim = 0;
    let dimTo = 0;
    let dimRate = 1;
    let shakeAmp = 0;
    let shakeDur = 0;
    let shakeAge = 0;
    let time = 0;
    let pathFov = 31;
    let actors = null;
    let others = [];
    let nudgeAge = 0;
    let lit = false;

    /* ---- the player's pose ---- */

    function remember() {
      if (controls) {
        /* apply what is left of the damping now, or the camera drifts on after the shot */
        const damping = controls.enableDamping;
        controls.enableDamping = false;
        controls.update();
        controls.enableDamping = damping;
      }
      home.pos.copy(camera.position);
      home.target.copy(controls ? controls.target : offset.set(0, 0.02, 0));
      home.quat.copy(camera.quaternion);
      home.fov = camera.fov;
      home.near = camera.near;
    }

    function putHome() {
      camera.position.copy(home.pos);
      camera.quaternion.copy(home.quat);
      if (controls) controls.target.copy(home.target);
      camera.fov = home.fov;
      camera.near = home.near;
      camera.updateProjectionMatrix();
    }

    function take() {
      if (mode !== 'idle') restore();
      remember();
      if (controls) controls.enabled = false;
      camera.near = NEAR;
      shakeAmp = 0;
      shakeAge = shakeDur = 0;
      time = 0;
    }

    function give() {
      putHome();
      if (controls) controls.enabled = true;
      mode = 'idle';
    }

    /* ---- room light ---- */

    function takeLight() {
      if (lit) return;
      lit = true;
      if (lights.hemi) base.hemi = lights.hemi.intensity;
      if (lights.key) base.key = lights.key.intensity;
      if (lights.rim) { base.rim = lights.rim.intensity; rimHome.copy(lights.rim.position); }
      if (scene.environmentIntensity !== undefined) base.env = scene.environmentIntensity;
      if (backdrop) base.backdrop.copy(backdrop.color);
    }

    function applyLight() {
      if (!lit) return;
      if (lights.hemi) lights.hemi.intensity = base.hemi * (1 - 0.74 * dim);
      if (lights.key) lights.key.intensity = base.key * (1 - 0.9 * dim);
      if (scene.environmentIntensity !== undefined) scene.environmentIntensity = base.env * (1 - 0.7 * dim);
      if (backdrop) backdrop.color.copy(base.backdrop).multiplyScalar(1 - 0.7 * dim);
      const k = clamp(dim / START_DIM, 0, 1);
      spot.intensity = SPOT_POWER * k;
      if (lights.rim) {
        /* the cool rim moves behind the pair, as seen from the shot */
        offset.copy(camera.position).sub(world.copy(pair).applyMatrix4(space.matrixWorld)).setY(0).normalize();
        rimShot.set(-offset.x * 0.44, 0.1, -offset.z * 0.44);
        lights.rim.position.copy(rimHome).lerp(rimShot, k);
        lights.rim.intensity = base.rim * (1 + 0.45 * k);
      }
    }

    function restoreLight() {
      if (!lit) return;
      lit = false;
      dim = dimTo = 0;
      if (lights.hemi) lights.hemi.intensity = base.hemi;
      if (lights.key) lights.key.intensity = base.key;
      if (lights.rim) { lights.rim.intensity = base.rim; lights.rim.position.copy(rimHome); }
      if (scene.environmentIntensity !== undefined) scene.environmentIntensity = base.env;
      if (backdrop) backdrop.color.copy(base.backdrop);
      spot.intensity = 0;
    }

    function setDim(to, seconds) {
      if (mode !== 'shot') return;
      dimTo = clamp(to, 0, 1);
      dimRate = Math.abs(dimTo - dim) / Math.max(0.02, seconds || 0.3);
    }

    /* ---- figures in the way ---- */

    function collect(figures) {
      others = (figures || []).map((figure) => {
        const mats = [];
        const meshes = [];
        figure.model.traverse((node) => {
          if (!node.isMesh) return;
          meshes.push({ mesh: node, shadow: node.castShadow });
          (Array.isArray(node.material) ? node.material : [node.material]).forEach((m) => {
            mats.push({ m: m, transparent: m.transparent, opacity: m.opacity, depthWrite: m.depthWrite });
          });
        });
        return { holder: figure.holder, mats: mats, meshes: meshes, cur: 1, goal: 1 };
      });
    }

    function applyFade(o) {
      const full = o.cur >= 0.999;
      for (let i = 0; i < o.mats.length; i += 1) {
        const r = o.mats[i];
        const transparent = full ? r.transparent : true;
        if (r.m.transparent !== transparent) { r.m.transparent = transparent; r.m.needsUpdate = true; }
        r.m.opacity = full ? r.opacity : r.opacity * o.cur;
        r.m.depthWrite = o.cur > 0.6 ? r.depthWrite : false;
      }
      for (let i = 0; i < o.meshes.length; i += 1) o.meshes[i].mesh.castShadow = o.cur >= 0.5 && o.meshes[i].shadow;
    }

    function blocks(x, z, to) {
      return segDist(x, z, local.x, local.z, to.x, to.z) < BLOCK_R && local.y - (local.y - lift) * 0.8 < FIGURE_TOP;
    }

    function fadeOthers(dt) {
      if (!others.length) return;
      const shot = mode === 'shot';
      local.copy(camera.position).applyMatrix4(world2space);
      world.copy(look).applyMatrix4(world2space);
      for (let i = 0; i < others.length; i += 1) {
        const o = others[i];
        const p = o.holder.position;
        /* nobody stands in the lens, on the way back either */
        let goal = local.y < FIGURE_TOP + 0.02 && Math.hypot(p.x - local.x, p.z - local.z) < LENS_R ? FADED : 1;
        if (shot && actors) {
          const dx = p.x - origin.x;
          const dz = p.z - origin.z;
          const f = dx * dir.x + dz * dir.z;
          const s = dz * dir.x - dx * dir.z;
          const covered = Math.abs(f) <= 1.5 * square && Math.abs(s) <= 0.55 * square;
          if (covered || blocks(p.x, p.z, world) || blocks(p.x, p.z, actors.victim.holder.position) || blocks(p.x, p.z, actors.attacker.holder.position)) goal = FADED;
        }
        const cur = goal < o.cur ? Math.max(goal, o.cur - FADE_RATE * dt) : Math.min(goal, o.cur + FADE_RATE * dt);
        if (cur !== o.cur) { o.cur = cur; applyFade(o); }
      }
    }

    function releaseOthers() {
      others.forEach((o) => { if (o.cur !== 1) { o.cur = 1; applyFade(o); } });
      others = [];
    }

    /* ---- path ---- */

    const world2space = new THREE.Matrix4();

    function toSpace(f, u, s, out) {
      return out.set(origin.x + dir.x * f - dir.z * s * side, origin.y + u, origin.z + dir.z * f + dir.x * s * side);
    }

    /* Hermite through the keys with tangents from the neighbours: no stop at a key. */
    function hermite(i, k, field, axis) {
      const a = keys[i];
      const b = keys[i + 1];
      const span = b.t - a.t;
      const slope = (j) => {
        if (j <= 0 || j >= keys.length - 1) return 0;
        const d = keys[j + 1].t - keys[j - 1].t;
        return d > 0 ? (keys[j + 1][field][axis] - keys[j - 1][field][axis]) / d : 0;
      };
      const k2 = k * k;
      const k3 = k2 * k;
      return (2 * k3 - 3 * k2 + 1) * a[field][axis] + (k3 - 2 * k2 + k) * span * slope(i)
        + (-2 * k3 + 3 * k2) * b[field][axis] + (k3 - k2) * span * slope(i + 1);
    }

    function samplePath(t) {
      let i = 0;
      while (i < keys.length - 2 && t > keys[i + 1].t) i += 1;
      if (keys.length === 1) {
        const k = keys[0];
        toSpace(k.pos[0], k.pos[1], k.pos[2], pathPos);
        toSpace(k.look[0], k.look[1], k.look[2], pathLook);
        pathFov = k.fov || home.fov;
        return;
      }
      const a = keys[i];
      const b = keys[i + 1];
      const k = clamp((t - a.t) / Math.max(1e-6, b.t - a.t), 0, 1);
      toSpace(hermite(i, k, 'pos', 0), hermite(i, k, 'pos', 1), hermite(i, k, 'pos', 2), pathPos);
      toSpace(hermite(i, k, 'look', 0), hermite(i, k, 'look', 1), hermite(i, k, 'look', 2), pathLook);
      pathFov = (a.fov || home.fov) + ((b.fov || home.fov) - (a.fov || home.fov)) * smooth(k);
    }

    /* Above the figures' feet everywhere, and above the raised frame when the camera is over it. */
    function clampHeight(p) {
      const edge = 4 * square - 0.006;
      const k = clamp((Math.max(Math.abs(p.x), Math.abs(p.z)) - edge + 0.012) / 0.012, 0, 1);
      const min = lift + FLOOR_U + (RIM_CLEAR - lift - FLOOR_U) * k;
      if (p.y < min) p.y = min;
    }

    function shakeInto(dt) {
      if (shakeAge >= shakeDur) return;
      shakeAge += dt;
      const k = Math.max(0, 1 - shakeAge / shakeDur);
      const a = shakeAmp * k * k;
      offset.set(noise(time * 47), noise(time * 59 + 4), noise(time * 41 + 9)).multiplyScalar(a);
      camera.position.add(offset);
    }

    function lookFrom(dt) {
      camera.position.copy(pos);
      shakeInto(dt);
      camera.fov = fov;
      camera.lookAt(look);
      camera.updateProjectionMatrix();
    }

    /* ---- shot ---- */

    /* shot: { origin, dir (unit, space), keys, side, figures (all but the pair), attacker, victim (holders) } */
    function begin(shot) {
      take();
      mode = 'shot';
      origin.copy(shot.origin);
      dir.copy(shot.dir);
      keys = shot.keys && shot.keys.length ? shot.keys : [{ t: 0, pos: [-0.04, 0.09, 0.2], look: [-0.02, 0.04, 0], fov: 31 }];
      side = shot.side === -1 ? -1 : 1;
      const fighter = (holder) => ({ holder: holder, hips: holder.getObjectByName('Hips') || null });
      actors = { attacker: fighter(shot.attacker), victim: fighter(shot.victim) };
      collect(shot.figures);
      space.updateWorldMatrix(true, false);
      world2space.copy(space.matrixWorld).invert();
      weight = 0;
      pair.copy(origin);
      takeLight();
      setDim(START_DIM, 0.6);
    }

    /* Where a fighter's body is on the board (piece-group coordinates). */
    function hipsOf(fighter, out) {
      if (!fighter.hips) return out.copy(fighter.holder.position);
      return out.setFromMatrixPosition(fighter.hips.matrixWorld).applyMatrix4(world2space).setY(origin.y);
    }

    function release() {
      if (mode !== 'shot') return;
      from.pos.copy(pos);
      from.target.copy(look);
      from.fov = fov;
      dimTo = 0;
      dimRate = dim / RETURN_S;
      mode = 'return';
      weight = 0;
      shakeDur = 0;
    }

    function updateShot(dt, t) {
      if (keys.length) samplePath(t);
      weight = Math.min(1, weight + dt / BLEND_S);
      const s = smooth(weight);
      world.copy(pathLook).applyMatrix4(space.matrixWorld);
      offset.copy(pathPos).applyMatrix4(space.matrixWorld);
      /* a narrow window keeps the framing width by stepping back */
      if (camera.aspect < MIN_ASPECT) offset.sub(world).multiplyScalar(MIN_ASPECT / Math.max(0.3, camera.aspect)).add(world);
      pos.copy(home.pos).lerp(offset, s);
      look.copy(home.target).lerp(world, s);
      fov = home.fov + (pathFov - home.fov) * s;
      local.copy(pos).applyMatrix4(world2space);
      clampHeight(local);
      pos.copy(local).applyMatrix4(space.matrixWorld);
      /* warm key on the pair, from the camera's side and above; it follows a body that is thrown */
      hipsOf(actors.attacker, pair);
      hipsOf(actors.victim, world);
      pair.lerp(world, 0.6);
      world.copy(pair).applyMatrix4(space.matrixWorld);
      spot.target.position.copy(world).setY(world.y + 0.032);
      spot.target.updateMatrixWorld();
      offset.copy(pos).sub(world).setY(0).normalize();
      spot.position.set(world.x + offset.x * 0.18 - offset.z * 0.1, world.y + 0.23, world.z + offset.z * 0.18 + offset.x * 0.1);
    }

    function updateNudge(dt) {
      nudgeAge += dt;
      const t = nudgeAge;
      /* in while the piece hangs and drops, a short hold, then back */
      const k = t < 0.8 ? smooth(clamp((t - 0.25) / 0.55, 0, 1)) : 1 - smooth(clamp((t - 1.25) / 0.6, 0, 1));
      pos.copy(home.pos).lerp(pathPos, NUDGE * k);
      look.copy(home.target).lerp(pathPos, NUDGE * 0.5 * k);
      camera.position.copy(pos);
      shakeInto(dt);
      camera.lookAt(look);
      if (nudgeAge >= 1.85) give();
    }

    function update(dt, t) {
      if (mode === 'idle') return;
      time += dt;
      if (mode === 'nudge') { updateNudge(dt); return; }
      if (dim !== dimTo) dim = dim < dimTo ? Math.min(dimTo, dim + dimRate * dt) : Math.max(dimTo, dim - dimRate * dt);
      if (mode === 'shot') {
        updateShot(dt, t);
        lookFrom(dt);
      } else {
        weight = Math.min(1, weight + dt / RETURN_S);
        const s = smooth(weight);
        pos.copy(from.pos).lerp(home.pos, s);
        look.copy(from.target).lerp(home.target, s);
        fov = from.fov + (home.fov - from.fov) * s;
        lookFrom(dt);
      }
      fadeOthers(dt);
      applyLight();
      if (mode === 'return' && weight >= 1) restore();
    }

    /* Classic set: move 12 % closer to a square (space coordinates) and back. */
    function nudge(point) {
      take();
      camera.near = home.near;
      mode = 'nudge';
      nudgeAge = 0;
      space.updateWorldMatrix(true, false);
      pathPos.copy(point).applyMatrix4(space.matrixWorld);
    }

    function shake(amp, seconds) {
      if (mode === 'idle' || mode === 'return') return;
      shakeAmp = Math.min(SHAKE_MAX, Math.abs(amp || 0));
      shakeDur = seconds > 0 ? seconds : 0.3;
      shakeAge = 0;
    }

    /* The exact state from before the shot, at once. */
    function restore() {
      releaseOthers();
      restoreLight();
      actors = null;
      if (mode !== 'idle') give();
    }

    /* The window changed size: `fit` moves the player's camera; do that on the remembered pose. */
    function refit(fit) {
      if (mode === 'idle') { fit(); return; }
      putHome();
      fit();
      remember();
      camera.near = mode === 'nudge' ? home.near : NEAR;
      camera.updateProjectionMatrix();
    }

    /* Which side of the axis the player's camera is on. */
    function preferredSide(victim, axis) {
      space.updateWorldMatrix(true, false);
      world2space.copy(space.matrixWorld).invert();
      local.copy(camera.position).applyMatrix4(world2space);
      return (local.z - victim.z) * axis.x - (local.x - victim.x) * axis.z < 0 ? -1 : 1;
    }

    function dispose() {
      restore();
      scene.remove(spot);
      scene.remove(spot.target);
      spot.dispose();
    }

    return {
      begin: begin, release: release, update: update, restore: restore, nudge: nudge, shake: shake, dim: setDim,
      refit: refit, preferredSide: preferredSide, dispose: dispose,
      busy: () => mode !== 'idle'
    };
  }

  window.ChessDuelCamera = { create: create, chooseSide: chooseSide };
})();
