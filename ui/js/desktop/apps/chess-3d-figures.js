/* AuraGo chess - living figures piece set.
 *
 * Optional second 3D piece set: rigged human figures that stand idle, walk
 * across the board, fight when they capture and fall when they are taken.
 * chess-3d.js stays the owner of the board; it asks this module for entries
 * that look like its own ({ mesh, code, ... }) plus a `figure` record, and
 * calls walk / capture / retire / spawn / update / finishAll at the places
 * where the classic set tweens or removes a piece. A capture is played as a
 * duel (chess-3d-duel.js, ctx.duel) when its pack is there; the walk-up slash
 * and fall below remain the fallback.
 *
 * Assets: /3d/chess/figures-v1/<side>-<piece>.glb with the clips "idle",
 * "walk", "fall" and optionally "attack", plus manifest.json. Every clip but
 * idle may be missing; the code degrades instead of failing.
 */
(function () {
  'use strict';

  const BASE = '/3d/chess/figures-v1/';
  const STORE_KEY = 'aurago.desktop.chess.pieceSet';
  const PIECES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
  const DEFAULT_SPEED = 0.05;
  const MAX_MOVE_S = 2.6;
  const MAX_SCALE = 3;
  const TURN_S = 0.18;
  const BLEND_S = 0.2;
  const STANDOFF = 0.45;
  const NO_ATTACK_PAUSE_S = 0.15;
  const EXIT_FADE_S = 0.4;
  const EXIT_SINK = 0.01;
  const SPAWN_S = 0.3;
  const EPS = 1e-5;
  const CHEER_FADE_S = 0.25;
  const CHEER_LOOP_LEAD_S = 0.3;
  const CHEER_TOTAL_S = 9;
  const CHEER_BACK_S = 0.4;
  const CHEER_STAGGER_S = 0.35;

  /* ---- setting ---------------------------------------------------------- */

  /* The living figures are the default; only a stored "classic" keeps the Staunton set. */
  function normalizePieceSet(value) {
    return String(value) === 'classic' ? 'classic' : 'figures';
  }

  function loadPieceSet() {
    try {
      return normalizePieceSet(window.localStorage.getItem(STORE_KEY));
    } catch (e) {
      return 'figures';
    }
  }

  function savePieceSet(value) {
    try {
      window.localStorage.setItem(STORE_KEY, normalizePieceSet(value));
    } catch (e) {}
  }

  window.ChessPieceSet = { normalize: normalizePieceSet, load: loadPieceSet, save: savePieceSet };

  /* ---- helpers ---------------------------------------------------------- */

  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

  function angleDiff(from, to) {
    const turn = Math.PI * 2;
    let d = (to - from) % turn;
    if (d > Math.PI) d -= turn;
    if (d < -Math.PI) d += turn;
    return d;
  }

  const yawOf = (a, b) => Math.atan2(b[0] - a[0], b[1] - a[1]);
  const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

  function pathLength(pts) {
    let sum = 0;
    for (let i = 1; i < pts.length; i += 1) sum += dist(pts[i - 1], pts[i]);
    return sum;
  }

  /* Splits a polyline `d` metres before its end; the tail starts at the cut. */
  function splitFromEnd(pts, d) {
    let remain = d;
    for (let i = pts.length - 1; i > 0; i -= 1) {
      const a = pts[i - 1];
      const b = pts[i];
      const len = dist(a, b);
      if (len >= remain && len > EPS) {
        const k = (len - remain) / len;
        const cut = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
        return { head: pts.slice(0, i).concat([cut]), tail: [cut].concat(pts.slice(i)) };
      }
      remain -= len;
    }
    return { head: [pts[0]], tail: pts.slice() };
  }

  /* Splits a polyline at the point nearest to `v`. */
  function splitNearest(pts, v) {
    let best = { d: Infinity, i: 1, p: pts[0] };
    for (let i = 1; i < pts.length; i += 1) {
      const a = pts[i - 1];
      const b = pts[i];
      const lx = b[0] - a[0];
      const lz = b[1] - a[1];
      const len2 = lx * lx + lz * lz;
      const k = len2 < EPS ? 0 : Math.max(0, Math.min(1, ((v[0] - a[0]) * lx + (v[1] - a[1]) * lz) / len2));
      const p = [a[0] + lx * k, a[1] + lz * k];
      const d = dist(p, v);
      if (d < best.d) best = { d: d, i: i, p: p };
    }
    return { head: pts.slice(0, best.i).concat([best.p]), tail: [best.p].concat(pts.slice(best.i)) };
  }

  /* A skinned model cannot be copied with clone(true) alone: the copy would
     keep deforming the bones of the original. Rebind every SkinnedMesh to the
     cloned bones by name and rebuild its skeleton from the original inverses. */
  function cloneSkinned(THREE, source) {
    const clone = source.clone(true);
    const from = [];
    const to = [];
    source.traverse((node) => { if (node.isSkinnedMesh) from.push(node); });
    clone.traverse((node) => { if (node.isSkinnedMesh) to.push(node); });
    const bones = new Map();
    clone.traverse((node) => { if (node.isBone) bones.set(node.name, node); });
    to.forEach((mesh, index) => {
      const src = from[index];
      if (!src || !src.skeleton) return;
      const list = src.skeleton.bones.map((bone) => bones.get(bone.name) || bone);
      mesh.skeleton = new THREE.Skeleton(list, src.skeleton.boneInverses.map((m) => m.clone()));
      mesh.bind(mesh.skeleton, mesh.bindMatrix);
    });
    return clone;
  }

  function disposeTree(root) {
    if (!root) return;
    root.traverse((node) => {
      if (node.geometry) node.geometry.dispose();
      const list = Array.isArray(node.material) ? node.material : (node.material ? [node.material] : []);
      list.forEach((material) => {
        Object.keys(material).forEach((key) => {
          const value = material[key];
          if (value && value.isTexture) value.dispose();
        });
        material.dispose();
      });
    });
  }

  /* ---- sequence steps --------------------------------------------------- */
  /* A step has optional start(f), tick(f, dt) -> done and end(f). A step with
     no tick finishes at once. end() sets the final state, so finishing a
     sequence instantly is just start + end of every remaining step. */

  const act = (fn) => ({ start: fn });
  const until = (test) => ({ tick: () => test() });

  function wait(seconds) {
    let t = 0;
    return { start() { t = 0; }, tick(f, dt) { t += dt; return t >= seconds; } };
  }

  function anim(seconds, apply) {
    let t = 0;
    return {
      start() { t = 0; },
      tick(f, dt) { t += dt; const k = Math.min(1, t / seconds); apply(f, k); return k >= 1; },
      end(f) { apply(f, 1); }
    };
  }

  function turn(yaw) {
    let from = 0;
    let delta = 0;
    return {
      start(f) { from = f.holder.rotation.y; delta = angleDiff(from, yaw); this.t = Math.abs(delta) < 1e-3 ? TURN_S : 0; },
      tick(f, dt) { this.t += dt; const k = Math.min(1, this.t / TURN_S); f.holder.rotation.y = from + delta * ease(k); return k >= 1; },
      end(f) { f.holder.rotation.y = from + delta; }
    };
  }

  function move(px, pz) {
    return {
      tick(f, dt) {
        const h = f.holder.position;
        const dx = px - h.x;
        const dz = pz - h.z;
        const d = Math.hypot(dx, dz);
        const step = f.speed * dt;
        if (d <= step) { h.x = px; h.z = pz; return true; }
        h.x += (dx / d) * step;
        h.z += (dz / d) * step;
        return false;
      },
      end(f) { f.holder.position.x = px; f.holder.position.z = pz; }
    };
  }

  /* ---- the set ---------------------------------------------------------- */

  function createFigureSet(ctx) {
    const THREE = ctx.THREE;
    const protos = new Map();
    const figs = new Set();
    const running = new Set();
    const celebrants = new Set();
    let cheerHeard = false;
    const promos = new Map();
    let manifest = {};
    let pending = null;
    let position = null;
    let disposed = false;
    let warned = false;
    const sound = window.ChessFigureSound
      ? window.ChessFigureSound.create({ base: BASE, getAudio: ctx.getAudio, isMuted: ctx.isMuted, panOf: ctx.panOf })
      : { load() {}, active: () => false, tickWalk() {}, attack() {}, fall() {}, cheer: () => false, stopCheer() {}, silence() {}, dispose() {} };

    function warnOnce(error) {
      if (warned) return;
      warned = true;
      if (window.console && console.warn) console.warn('chess: living figures unavailable, using the classic set', error);
    }

    function load() {
      const loader = new THREE.GLTFLoader();
      const manifestLoad = window.fetch
        ? window.fetch(BASE + 'manifest.json').then((r) => (r.ok ? r.json() : null)).catch(() => null)
        : Promise.resolve(null);
      const loads = [];
      let failure = null;
      ['white', 'black'].forEach((side) => {
        Object.keys(PIECES).forEach((code) => {
          const key = side + '-' + PIECES[code];
          loads.push(new Promise((resolve) => {
            loader.load(BASE + key + '.glb', (gltf) => {
              if (disposed) disposeTree(gltf.scene);
              else protos.set(key, { scene: gltf.scene, clips: gltf.animations || [] });
              resolve();
            }, undefined, (error) => { failure = failure || error || new Error(key); resolve(); });
          }));
        });
      });
      return Promise.all([manifestLoad, Promise.all(loads)]).then((result) => {
        if (failure) throw failure;
        manifest = (result[0] && result[0].figures) || {};
        /* The sounds load after the board is ready and never block it. */
        sound.load(result[0] && result[0].sounds, result[0] && result[0].sound_gain);
        return true;
      }).catch((error) => {
        warnOnce(error);
        protos.forEach((proto) => disposeTree(proto.scene));
        protos.clear();
        return false;
      });
    }

    /* ---- figures ---- */

    function findClip(clips, name) {
      return clips.find((clip) => clip.name === name)
        || clips.find((clip) => String(clip.name).toLowerCase() === name) || null;
    }

    function create(code, name) {
      const side = code === code.toUpperCase() ? 'white' : 'black';
      const key = side + '-' + PIECES[code.toLowerCase()];
      const proto = protos.get(key);
      if (!proto) return null;
      const holder = new THREE.Group();
      const model = cloneSkinned(THREE, proto.scene);
      const mats = [];
      const skeletons = [];
      const own = (material) => { const copy = material.clone(); mats.push(copy); return copy; };
      model.traverse((node) => {
        if (!node.isMesh) return;
        node.castShadow = true;
        node.receiveShadow = true;
        node.material = Array.isArray(node.material) ? node.material.map(own) : own(node.material);
        if (node.isSkinnedMesh) { node.frustumCulled = false; skeletons.push(node.skeleton); }
      });
      holder.add(model);
      holder.position.copy(ctx.squarePosition(name));
      const mixer = new THREE.AnimationMixer(model);
      const actions = {};
      ['idle', 'walk', 'fall', 'attack'].forEach((clipName) => {
        const clip = findClip(proto.clips, clipName);
        if (clip) actions[clipName] = mixer.clipAction(clip);
      });
      if (!actions.idle) {
        if (actions.walk) actions.idle = actions.walk;
      }
      ['cheer', 'cheer_loop'].forEach((clipName) => {
        const clip = findClip(proto.clips, clipName);
        if (clip) actions[clipName] = mixer.clipAction(clip);
      });
      if (actions.cheer) {
        actions.cheer.setLoop(THREE.LoopOnce, 1);
        actions.cheer.clampWhenFinished = true;
      }
      if (actions.cheer_loop) actions.cheer_loop.setLoop(THREE.LoopRepeat, Infinity);
      ['fall', 'attack'].forEach((once) => {
        if (!actions[once]) return;
        actions[once].setLoop(THREE.LoopOnce, 1);
        actions[once].clampWhenFinished = true;
      });
      const info = manifest[key] || {};
      const f = {
        key: key,
        holder: holder,
        model: model,
        mixer: mixer,
        actions: actions,
        mats: mats,
        skeletons: skeletons,
        current: null,
        walkSpeed: Number(info.walk_speed) > 0 ? Number(info.walk_speed) : DEFAULT_SPEED,
        speed: DEFAULT_SPEED,
        info: info,
        stepPrev: -1,
        walkScale: 1,
        idleScale: 0.9 + Math.random() * 0.2,
        yaw: side === 'white' ? 0 : Math.PI,
        instant: false,
        keep: false,
        hold: false,
        trigger: false,
        seq: null
      };
      holder.rotation.y = f.yaw;
      if (actions.idle) {
        const idle = actions.idle;
        idle.setEffectiveTimeScale(f.idleScale);
        idle.time = Math.random() * idle.getClip().duration;
        idle.play();
        f.current = idle;
      }
      mixer.update(0);
      const hold = promos.get(name);
      if (hold) { f.hold = true; holder.visible = false; hold.push(f); }
      ctx.pieceGroup.add(holder);
      figs.add(f);
      return { mesh: holder, code: code, material: null, padMaterial: null, figure: f };
    }

    function removeFig(f) {
      if (!f || !figs.has(f)) return;
      figs.delete(f);
      running.delete(f);
      celebrants.delete(f);
      f.seq = null;
      if (f.holder.parent) f.holder.parent.remove(f.holder);
      f.mixer.stopAllAction();
      f.mixer.uncacheRoot(f.model);
      f.skeletons.forEach((skeleton) => skeleton.dispose());
      f.mats.forEach((material) => material.dispose());
      f.mats.length = 0;
    }

    function remove(entry) {
      if (entry && entry.figure) removeFig(entry.figure);
    }

    /* ---- animation actions ---- */

    function play(f, name, fade, scale) {
      let next = f.actions[name];
      if (!next && name === 'attack') return null;
      if (!next) next = f.actions.idle;
      if (!next) return null;
      const blend = f.instant ? 0 : fade;
      if (name === 'walk') { next.setEffectiveTimeScale(f.walkScale); f.stepPrev = -1; }
      else if (name === 'idle') next.setEffectiveTimeScale(f.idleScale);
      else next.setEffectiveTimeScale(scale || 1);
      const prev = f.current;
      if (prev === next && name !== 'fall' && name !== 'attack') return next;
      next.reset();
      next.enabled = true;
      next.setEffectiveWeight(1);
      if (prev && prev !== next && blend > 0) prev.crossFadeTo(next, blend, false);
      else if (prev && prev !== next) prev.stop();
      next.play();
      f.current = next;
      return next;
    }

    const clipSeconds = (f, name) => (f.actions[name] ? f.actions[name].getClip().duration : 0);

    /* ---- sequences ---- */

    function runSeq(f, steps) {
      f.seq = { steps: steps, i: 0, started: false };
      running.add(f);
    }

    function tickFig(f, dt) {
      const q = f.seq;
      if (!q) return;
      let guard = 24;
      while (q.i < q.steps.length && guard > 0) {
        guard -= 1;
        const s = q.steps[q.i];
        if (!q.started) { if (s.start) s.start(f); q.started = true; }
        if (s.tick && !s.tick(f, dt)) return;
        if (s.end) s.end(f);
        q.i += 1;
        q.started = false;
        dt = 0;
      }
      if (f.seq === q && q.i >= q.steps.length) { f.seq = null; running.delete(f); }
    }

    function finishFig(f) {
      const q = f.seq;
      if (!q) return;
      f.seq = null;
      f.instant = true;
      for (let i = q.i; i < q.steps.length; i += 1) {
        const s = q.steps[i];
        if (!(i === q.i && q.started) && s.start) s.start(f);
        if (s.end) s.end(f);
      }
      f.instant = false;
      running.delete(f);
    }

    /* ---- celebration ---- */

    /* Every living figure of the winning side cheers: arms up, waving, then
       back to idle. The figures are tracked apart from `running`, so the move
       queue (busy) never waits for them. Returns how many figures cheer. */
    function celebrate(side) {
      stopCelebration();
      if (disposed || ctx.reduced) return 0;
      figs.forEach((f) => {
        if (f.key.indexOf(side + '-') !== 0 || !f.actions.cheer) return;
        if (f.keep || f.hold || f.faded || f.seq || !f.holder.visible || f === pending) return;
        celebrants.add(f);
        f.celeb = {
          t: -Math.random() * CHEER_STAGGER_S,
          rate: 0.94 + Math.random() * 0.12,
          phase: 'wait',
          since: 0
        };
      });
      cheerHeard = celebrants.size ? !!sound.cheer() : false;
      return celebrants.size;
    }

    function tickCelebrant(f, dt) {
      const c = f.celeb;
      if (!c) { celebrants.delete(f); return; }
      c.t += dt;
      if (c.t < 0) return;
      if (c.phase === 'wait') {
        play(f, 'cheer', CHEER_FADE_S, c.rate);
        c.phase = 'cheer';
        c.since = 0;
      }
      c.since += dt;
      if (c.t >= CHEER_TOTAL_S) {
        endCelebrant(f, CHEER_BACK_S);
        return;
      }
      if (c.phase === 'cheer' && f.actions.cheer_loop
        && c.since >= clipSeconds(f, 'cheer') / c.rate - CHEER_LOOP_LEAD_S) {
        play(f, 'cheer_loop', CHEER_FADE_S, c.rate);
        c.phase = 'loop';
      }
    }

    function endCelebrant(f, fade) {
      celebrants.delete(f);
      f.celeb = null;
      if (!figs.has(f)) return;
      play(f, 'idle', fade);
    }

    function stopCelebration() {
      if (!celebrants.size) return;
      sound.stopCheer();
      Array.from(celebrants).forEach((f) => endCelebrant(f, 0));
    }

    function finishAll() {
      stopCelebration();
      Array.from(running).forEach(finishFig);
      if (pending) { removeFig(pending); pending = null; }
      promos.clear();
    }

    function update(dt) {
      if (disposed || ctx.reduced) return;
      Array.from(running).forEach((f) => tickFig(f, dt));
      Array.from(celebrants).forEach((f) => tickCelebrant(f, dt));
      /* a duel drives the mixers of its pair on its own clock */
      Array.from(figs).forEach((f) => { if (!f.duel) f.mixer.update(dt); sound.tickWalk(f); });
    }

    /* True while any figure is still walking, fighting, falling or appearing. */
    const busy = () => running.size > 0;

    /* ---- victims ---- */

    function startVictim(v) {
      v.keep = true;
      v.trigger = false;
      const steps = [until(() => v.trigger)];
      if (v.actions.fall) {
        steps.push(act((f) => { play(f, 'fall', BLEND_S); sound.fall(f); }));
        steps.push(wait(clipSeconds(v, 'fall')));
      }
      steps.push(fadeOut(EXIT_FADE_S, EXIT_SINK));
      steps.push(act(removeFig));
      runSeq(v, steps);
    }

    function fadeOut(seconds, sink) {
      let baseY = 0;
      return anim(seconds, (f, k) => {
        if (k === 0 || !f.faded) {
          f.faded = true;
          baseY = f.holder.position.y + (f.sunk || 0);
          f.mats.forEach((material) => { material.transparent = true; material.needsUpdate = true; });
        }
        f.sunk = sink * k;
        f.holder.position.y = baseY - f.sunk;
        f.mats.forEach((material) => { material.opacity = 1 - k; });
      });
    }

    /* Called for the piece that is taken; walk() / retire() then attach the
       attacker's sequence to it. Returns false when nothing should be staged. */
    function capture(entry) {
      if (ctx.reduced || !entry || !entry.figure) return false;
      if (pending) removeFig(pending);
      pending = entry.figure;
      pending.keep = true;
      return true;
    }

    const FILES = 'abcdefgh';
    const coordsOf = (v) => ({ file: Math.round(3.5 - v.x / ctx.square), rank: Math.round(v.z / ctx.square + 3.5) });
    const nameOf = (file, rank) => FILES[file] + (rank + 1);

    /* A pawn that changes file onto an empty square took en passant; the
       victim stands beside the start square and is gone from the new position. */
    function enPassantVictim(entry, to) {
      const code = entry.code;
      if (!position || (code !== 'P' && code !== 'p')) return null;
      const from = coordsOf(entry.mesh.position);
      const target = { file: FILES.indexOf(to.charAt(0)), rank: Number(to.charAt(1)) - 1 };
      if (from.file === target.file || ctx.getPieces().has(to)) return null;
      const name = nameOf(target.file, from.rank);
      const victim = ctx.getPieces().get(name);
      if (!victim || victim.code !== (code === 'P' ? 'p' : 'P') || position.has(name)) return null;
      return victim;
    }

    /* ---- duels ---- */

    function duelStep(f, victim, target) {
      return ctx.duel.step({
        kind: f.key.slice(6),
        attacker: f,
        victim: victim,
        target: target.clone(),
        others: () => Array.from(figs).filter((o) => o !== f && o !== victim && !o.hold && o.holder.visible),
        rest: (key) => (protos.has(key) ? protos.get(key).scene : null),
        play: play,
        alive: () => figs.has(f),
        remove: () => removeFig(victim)
      });
    }

    /* The loaded figure models, for compiling their shader variants ahead of a duel. */
    const scenes = () => Array.from(protos.values(), (proto) => proto.scene);

    /* ---- movement ---- */

    function route(entry, start, target, castle) {
      const a = [start.x, start.z];
      const b = [target.x, target.z];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      if (castle) {
        const edge = a[1] + (entry.code === entry.code.toUpperCase() ? -1 : 1) * ctx.square * 0.5;
        return [a, [a[0], edge], [b[0], edge], b];
      }
      if (entry.code.toLowerCase() === 'n') {
        const sx = Math.abs(dx) / ctx.square;
        const sz = Math.abs(dz) / ctx.square;
        if (Math.abs(sx - 1) < 0.2 && Math.abs(sz - 2) < 0.2) {
          const p1 = [a[0] + dx / 2, a[1]];
          return [a, p1, [p1[0], a[1] + dz], b];
        }
        if (Math.abs(sx - 2) < 0.2 && Math.abs(sz - 1) < 0.2) {
          const p1 = [a[0], a[1] + dz / 2];
          return [a, p1, [a[0] + dx, p1[1]], b];
        }
      }
      return [a, b];
    }

    function pushLegs(steps, pts, startWalk) {
      let walking = !startWalk;
      for (let i = 1; i < pts.length; i += 1) {
        if (dist(pts[i - 1], pts[i]) < EPS) continue;
        steps.push(turn(yawOf(pts[i - 1], pts[i])));
        if (!walking) { steps.push(act((f) => play(f, 'walk', BLEND_S))); walking = true; }
        steps.push(move(pts[i][0], pts[i][1]));
      }
    }

    function plan(entry, to, opts) {
      const f = entry.figure;
      if (!f) return false;
      const target = ctx.squarePosition(to);
      const start = f.holder.position;
      const pts = route(entry, start, target, !!(opts && opts.castle));
      let victim = pending;
      pending = null;
      if (!victim && !(opts && opts.castle)) {
        const passant = enPassantVictim(entry, to);
        if (passant && capture(passant)) { victim = pending; pending = null; victim.passant = true; }
      }
      const total = pathLength(pts);
      const scale = Math.min(MAX_SCALE, Math.max(1, total / (f.walkSpeed * MAX_MOVE_S)));
      f.walkScale = scale;
      f.speed = f.walkSpeed * scale;
      const steps = [];
      const duel = !!(victim && ctx.duel && !(opts && opts.castle) && ctx.duel.ready(f.key.slice(6), f.key, victim.key));
      if (victim && !duel) startVictim(victim);
      if (duel) {
        steps.push(duelStep(f, victim, target));
      } else if (victim && total > ctx.square * STANDOFF + EPS) {
        const vpos = victim.holder.position;
        /* En passant: the victim stands beside the start, so stop where the
           route comes closest to it instead of short of the empty target. */
        const parts = victim.passant ? splitNearest(pts, [vpos.x, vpos.z]) : splitFromEnd(pts, ctx.square * STANDOFF);
        pushLegs(steps, parts.head, true);
        const last = parts.head[parts.head.length - 1];
        const vp = victim.holder.position;
        steps.push(turn(yawOf(last, [vp.x, vp.z])));
        if (f.actions.attack) {
          const dur = clipSeconds(f, 'attack');
          const mark = f.info && f.info.events ? Number(f.info.events.attack_hit) : NaN;
          const timed = mark >= 0 && mark <= dur;
          const hitT = timed ? mark : dur * 0.4;
          steps.push(act((self) => { play(self, 'attack', 0.15); if (timed) sound.attack(self, victim, hitT); }));
          steps.push(wait(hitT));
          steps.push(act(() => { victim.trigger = true; }));
          steps.push(wait(dur - hitT));
        } else {
          steps.push(act((self) => play(self, 'idle', BLEND_S)));
          steps.push(wait(NO_ATTACK_PAUSE_S));
          steps.push(act(() => { victim.trigger = true; }));
        }
        steps.push(act((self) => play(self, 'walk', BLEND_S)));
        pushLegs(steps, parts.tail, false);
      } else {
        pushLegs(steps, pts, true);
        if (victim) steps.push(act(() => { victim.trigger = true; }));
      }
      if (opts && opts.retire) {
        f.keep = true;
        steps.push(act((self) => play(self, 'idle', BLEND_S)));
        steps.push(act(() => { (promos.get(to) || []).forEach((w) => { w.hold = false; }); promos.delete(to); }));
        steps.push(fadeOut(EXIT_FADE_S, 0));
        steps.push(act(removeFig));
      } else {
        steps.push(act((self) => play(self, 'idle', BLEND_S)));
        steps.push(turn(f.yaw));
      }
      runSeq(f, steps);
      return true;
    }

    function walk(entry, to, castle) {
      if (ctx.reduced || !entry.figure) {
        entry.mesh.position.copy(ctx.squarePosition(to));
        return;
      }
      plan(entry, to, { castle: !!castle });
    }

    /* The pawn walks to the last rank and fades out; the promoted figure is
       created hidden on that square and appears when the pawn has arrived. */
    function retire(entry, to) {
      if (ctx.reduced || !entry.figure) return false;
      promos.set(to, []);
      plan(entry, to, { retire: true });
      return true;
    }

    function spawn(entry) {
      const f = entry.figure;
      if (ctx.reduced || !f) { if (f) { f.hold = false; f.holder.visible = true; } return; }
      const base = f.holder.position.y;
      f.holder.scale.setScalar(0.001);
      runSeq(f, [
        until(() => !f.hold),
        act(() => { f.holder.visible = true; }),
        anim(SPAWN_S, (self, k) => {
          const e = ease(k);
          self.holder.scale.setScalar(0.001 + e * 0.999);
          self.holder.position.y = base + (1 - e) * 0.03;
        })
      ]);
    }

    function begin(positionMap) {
      position = positionMap;
    }

    function dispose() {
      if (disposed) return;
      stopCelebration();
      disposed = true;
      Array.from(figs).forEach(removeFig);
      sound.dispose();
      protos.forEach((proto) => disposeTree(proto.scene));
      protos.clear();
      promos.clear();
      pending = null;
    }

    return {
      load: load,
      create: create,
      remove: remove,
      walk: walk,
      capture: capture,
      retire: retire,
      spawn: spawn,
      begin: begin,
      update: update,
      finishAll: finishAll,
      busy: busy,
      scenes: scenes,
      celebrate: celebrate,
      stopCelebration: stopCelebration,
      celebrating: () => celebrants.size,
      cheerAudible: () => cheerHeard,
      soundActive: () => !ctx.reduced && sound.active(),
      silence: () => sound.silence(),
      dispose: dispose
    };
  }

  window.ChessFigures = { create: createFigureSet, disposeTree: disposeTree };
})();
