/* AuraGo chess - the capture duels (director).
 *
 * chess-3d-figures.js hands a capture over as one sequence step: the attacker
 * walks up, both play a duel clip on one clock that can slow down and freeze,
 * events fire effects, sounds, shake and light, the victim burns away and the
 * attacker takes the square. The classic set gets the short "strike": a hop,
 * a slam and a shattered piece. Camera and light: chess-3d-duel-camera.js,
 * effects: chess-3d-duel-fx.js, shards: chess-3d-shatter.js, pack, clips and
 * weapons: chess-3d-duel-pack.js, closed hands: chess-3d-grip.js.
 *
 * Pack /3d/chess/duel-v1/: manifest.json, clips.bin, weapons.glb, sounds.
 * Clips are authored once and retargeted per figure when first needed.
 * Without the pack the figures keep their old slash and fall.
 */
(function () {
  'use strict';

  const BASE = '/3d/chess/duel-v1/';
  const BLEND_S = 0.18;
  const WALK_BLEND_S = 0.2;
  const TURN_S = 0.18;
  const VICTIM_TURN_S = 0.25;
  const GLIDE_S = 0.35;
  const WEAPON_IN_S = 0.25;
  const WEAPON_OUT_S = 0.35;
  const MAX_MOVE_S = 2.6;
  const MAX_SCALE = 3;
  const MIN_SPEED = 0.05;
  const LIMIT_S = 20;
  const TAIL_S = 0.25;
  const FADE_SOUND_S = 0.15;
  /* model scale of the figure the camera heights were authored on */
  const FIGURE_SCALE = 0.068;
  /* classic strike */
  const HOP_S = 0.45;
  const HANG_S = 0.2;
  const SLAM_S = 0.12;
  const HOP_H = 0.085;
  const STRIKE_S = 1.8;
  const STRIKE_MAX_S = 3;

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const smooth = (k) => k * k * (3 - 2 * k);

  function angleDiff(from, to) {
    const turn = Math.PI * 2;
    let d = (to - from) % turn;
    if (d > Math.PI) d -= turn;
    if (d < -Math.PI) d += turn;
    return d;
  }

  const turnTo = (holder, from, to, age, seconds) => {
    holder.rotation.y = from + angleDiff(from, to) * smooth(clamp(age / seconds, 0, 1));
  };

  /* Piecewise linear over [[t, value]]; flat outside. */
  function curve(list, t, fallback) {
    if (!list || !list.length) return fallback;
    if (t <= list[0][0]) return list[0][1];
    for (let i = 1; i < list.length; i += 1) {
      const a = list[i - 1];
      const b = list[i];
      if (t <= b[0]) return a[1] + (b[1] - a[1]) * ((t - a[0]) / Math.max(1e-6, b[0] - a[0]));
    }
    return list[list.length - 1][1];
  }

  /* ---- director --------------------------------------------------------- */

  function create(opts) {
    const THREE = opts.THREE;
    const lib = window.ChessDuelPack;
    const square = opts.square;
    const renderer = opts.renderer;
    const scene = opts.scene;
    const camera = opts.camera;
    const interrupt = opts.onInterrupt || (() => {});
    const V = () => new THREE.Vector3();

    /* The effect groups and their lights exist from the start: later lights would recompile. */
    const group = new THREE.Group();
    group.name = 'chess-duel';
    opts.pieceGroup.add(group);
    const shards = new THREE.Group();
    shards.name = 'chess-shards';
    opts.pieceGroup.add(shards);
    const fx = window.ChessDuelFx ? window.ChessDuelFx.create({ THREE: THREE, group: group, square: square }) : null;
    const shatter = window.ChessShatter ? window.ChessShatter.create({ THREE: THREE, group: shards, square: square }) : null;
    const rig = window.ChessDuelCamera ? window.ChessDuelCamera.create({
      THREE: THREE, scene: scene, camera: camera, controls: opts.controls, space: opts.pieceGroup, square: square,
      lift: opts.lift, lights: opts.lights, backdrop: opts.backdrop
    }) : null;
    const sfx = window.ChessFigureSound
      ? window.ChessFigureSound.create({ base: BASE, getAudio: opts.getAudio, isMuted: opts.isMuted, panOf: opts.panOf })
      : null;

    const store = lib ? lib.create(THREE, {
      base: BASE,
      onSounds: (sounds, gain) => { if (sfx) sfx.load(sounds, gain); }
    }) : null;
    const grips = window.ChessGrip ? window.ChessGrip.create(THREE) : null;

    let session = null;
    let hit = null; /* the running strike of the classic set */
    let warmed = false;
    let disposed = false;
    const kept = [];

    const load = () => (store ? store.load() : Promise.resolve(false));

    /* ---- sounds, events ---- */

    function play(kind, holder, gain, rate) {
      if (sfx) sfx.play(kind, holder, 0, { gain: gain, rate: rate });
    }

    function fire(s, e) {
      if (e.type === 'sound') {
        let kind = e.armor && s.victimRec.armor ? e.armor : e.kind;
        let from = s.victim;
        if (e.voice) {
          /* a cry is the voice of the one who utters it */
          if (e.who === 'attacker') from = s.attacker;
          kind += /-queen$/.test(from.key) ? '-f' : '-m';
        }
        play(kind, from.holder, e.gain, e.rate);
      } else if (e.type === 'grip') {
        const grip = e.who === 'victim' ? s.gripB : s.gripA;
        if (grip) grip.set(e.hands);
      } else if (e.type === 'shake') {
        if (rig) rig.shake(e.amp, e.dur);
      } else if (e.type === 'dim') {
        if (rig) rig.dim(e.to, e.dur);
      } else if (fx) {
        /* the effects mirror sideways values themselves, from ctx.mirror */
        fx.fire(e, s.t);
      }
    }

    /* Camera keys marked "scale" have their heights authored for a figure of FIGURE_SCALE. */
    function cameraKeys(list, victim) {
      const bone = victim.model.getObjectByName('Hips');
      if (bone) bone.updateWorldMatrix(true, false);
      const k = bone ? bone.getWorldScale(V()).y / FIGURE_SCALE : 1;
      return (list || []).map((key) => (key.scale ? Object.assign({}, key, {
        pos: [key.pos[0], key.pos[1] * k, key.pos[2]],
        look: [key.look[0], key.look[1] * k, key.look[2]]
      }) : key));
    }

    /* ---- the figure duel ---- */

    function record(fig) {
      const bones = new Map();
      return {
        holder: fig.holder, model: fig.model, mats: fig.mats, armor: !!(fig.info && fig.info.body === 'armor'),
        bone(name) {
          if (!bones.has(name)) bones.set(name, fig.model.getObjectByName(name) || null);
          return bones.get(name);
        }
      };
    }

    function walkSpeed(fig, distance) {
      fig.walkScale = Math.min(MAX_SCALE, Math.max(1, distance / (fig.walkSpeed * MAX_MOVE_S)));
      return fig.walkSpeed * fig.walkScale;
    }

    function begin(cfg) {
      const A = cfg.attacker;
      const B = cfg.victim;
      const duel = store && store.resolve(cfg.kind, A.key, B.key);
      if (!duel) return null;
      const pack = store.pack();
      const clipA = store.clip(duel.attacker, A.key, cfg.rest);
      const clipB = store.clip(duel.victim, B.key, cfg.rest);
      if (!clipA || !clipB) return null;
      if (hit) endStrike();
      if (opts.beforeShot) opts.beforeShot();
      const stand = -duel.travel[0];
      const origin = B.holder.position.clone();
      const start = A.holder.position.clone();
      const dir = origin.clone().sub(start).setY(0);
      const distance = dir.length();
      if (distance < 1e-5) dir.set(0, 0, 1); else dir.divideScalar(distance);
      const to = origin.clone().addScaledVector(dir, -stand).setY(start.y);
      const glide = distance <= stand + 1e-4;
      const speed = walkSpeed(A, Math.abs(distance - stand));
      const walkS = glide ? GLIDE_S : (distance - stand) / speed;

      const s = {
        cfg: cfg, duel: duel, fps: pack.fps, attacker: A, victim: B, kind: cfg.kind, phase: 'approach',
        t: 0, age: 0, phaseAge: 0, freeze: 0, stop: 0, next: 0, side: 1,
        dir: dir, origin: origin, start: start, to: to, walkS: walkS,
        approachS: Math.max(walkS, GLIDE_S),
        yawFrom: A.holder.rotation.y, yawA: Math.atan2(dir.x, dir.z),
        victimFrom: B.holder.rotation.y, victimYaw: Math.atan2(-dir.x, -dir.z),
        stops: (duel.stops || []).slice().sort((a, b) => a.t - b.t),
        events: (duel.events || []).slice().sort((a, b) => a.t - b.t),
        clipA: clipA, clipB: clipB, actionA: null, actionB: null, weapon: null,
        gripA: null, gripB: null, gone: 0, last: 0, leg: null, settled: false
      };
      const dissolve = s.events.find((e) => e.type === 'dissolve');
      s.gone = dissolve ? dissolve.t + (dissolve.dur || 1) : clipB.duration;
      s.last = s.events.reduce((max, e) => Math.max(max, e.t + (e.dur || 0), e.to > e.t && e.type !== 'dim' ? e.to : 0), s.gone);
      s.stepIn = duel.step_in > 0 ? duel.step_in : clipA.duration;

      group.position.copy(origin);
      group.rotation.set(0, Math.atan2(-dir.z, dir.x), 0);
      group.updateWorldMatrix(true, false);

      const others = cfg.others();
      const keys = cameraKeys(duel.camera, B);
      const side = A.key.indexOf('white') === 0 ? 'white' : 'black';
      if (rig && window.ChessDuelCamera) {
        s.side = window.ChessDuelCamera.chooseSide(
          others.map((f) => ({ x: f.holder.position.x, z: f.holder.position.z })),
          origin, dir, keys, rig.preferredSide(origin, dir));
      }
      /* the node exists whenever the clip has weapon tracks, with or without a model */
      if (duel.weapon || pack.data[duel.attacker].weaponQuat) {
        const accent = pack.manifest.accent;
        s.weapon = lib.attachWeapon(THREE, pack.weapons, pack.manifest.palms, A, duel.weapon,
          pack.data[duel.attacker].ref, accent && accent[side]);
      }
      if (s.weapon) s.weapon.show(0);
      if (grips) {
        s.gripA = grips.attach(A);
        s.gripB = grips.attach(B);
        s.gripA.set(duel.grip || (duel.weapon ? 'both' : 'none'));
      }
      A.duel = true;
      B.duel = true;
      s.attackerRec = record(A);
      s.victimRec = record(B);
      cfg.play(A, glide ? 'idle' : 'walk', WALK_BLEND_S);
      if (rig) {
        rig.begin({
          origin: origin, dir: dir, keys: keys, side: s.side, figures: others,
          attacker: A.holder, victim: B.holder
        });
      }
      if (fx) {
        fx.begin({
          attacker: s.attackerRec, victim: s.victimRec, weapon: s.weapon ? s.weapon.node : null,
          side: side, mirror: s.side
        });
        /* the weapon appears with a glint in the hand */
        if (s.weapon && s.weapon.node) fx.fire({ t: 0, type: 'flash', who: 'attacker', bone: 'RightHand', color: '#ffe7c0', intensity: 0.5, dur: 0.3 }, 0);
      }
      return s;
    }

    /* Advances the duel clock: a stop freezes it, the time curve slows it. Returns the step. */
    function advance(s, dt) {
      if (s.freeze > 0) { s.freeze -= dt; return 0; }
      let step = dt * Math.max(MIN_SPEED, curve(s.duel.time, s.t, 1));
      const stop = s.stops[s.stop];
      if (stop && s.t + step >= stop.t) {
        step = Math.max(0, stop.t - s.t);
        s.freeze = stop.dur || 0;
        s.stop += 1;
      }
      s.t += step;
      return step;
    }

    function startAction(fig, clip) {
      const action = fig.mixer.clipAction(clip);
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.reset();
      action.setEffectiveTimeScale(1);
      action.setEffectiveWeight(1);
      action.play();
      if (fig.current && fig.current !== action) fig.current.crossFadeTo(action, BLEND_S, false);
      fig.current = action;
      return action;
    }

    function approach(s, dt) {
      const A = s.attacker;
      s.phaseAge += dt;
      const t = s.phaseAge;
      turnTo(A.holder, s.yawFrom, s.yawA, t, TURN_S);
      turnTo(s.victim.holder, s.victimFrom, s.victimYaw, t, VICTIM_TURN_S);
      A.holder.position.lerpVectors(s.start, s.to, clamp(t / s.walkS, 0, 1));
      if (s.weapon) s.weapon.show(smooth(clamp(t / WEAPON_IN_S, 0, 1)));
      A.mixer.update(dt);
      s.victim.mixer.update(dt);
      if (t >= s.approachS) {
        s.phase = 'engage';
        s.actionA = startAction(A, s.clipA);
        s.actionB = startAction(s.victim, s.clipB);
      }
      return dt;
    }

    function leave(s) {
      const A = s.attacker;
      s.phase = 'exit';
      s.phaseAge = 0;
      if (rig) rig.release();
      /* the weapon fades from the hand, which opens again */
      if (s.gripA) s.gripA.set('none');
      const target = s.cfg.target;
      const dx = target.x - A.holder.position.x;
      const dz = target.z - A.holder.position.z;
      const distance = Math.hypot(dx, dz);
      const speed = walkSpeed(A, distance);
      const walk = distance > 0.002;
      s.leg = {
        from: A.holder.position.clone(), yawFrom: A.holder.rotation.y,
        yaw: walk ? Math.atan2(dx, dz) : A.holder.rotation.y,
        walkS: walk ? distance / speed : 0, home: null
      };
      s.cfg.play(A, walk ? 'walk' : 'idle', WALK_BLEND_S);
    }

    function walkOff(s, dt) {
      const A = s.attacker;
      const leg = s.leg;
      s.phaseAge += dt;
      const t = s.phaseAge;
      if (s.weapon) s.weapon.fade(1 - clamp(t / WEAPON_OUT_S, 0, 1));
      A.mixer.update(dt);
      if (t < leg.walkS) {
        turnTo(A.holder, leg.yawFrom, leg.yaw, t, TURN_S);
        A.holder.position.lerpVectors(leg.from, s.cfg.target, t / leg.walkS);
        return;
      }
      A.holder.position.copy(s.cfg.target);
      if (leg.home === null) {
        leg.home = t;
        leg.yawFrom = A.holder.rotation.y;
        s.cfg.play(A, 'idle', WALK_BLEND_S);
      }
      turnTo(A.holder, leg.yawFrom, A.yaw, t - leg.home, TURN_S);
      s.settled = t - leg.home >= TURN_S && t >= WEAPON_OUT_S;
    }

    function run(s, dt) {
      let step = dt;
      if (s.gripA) { s.gripA.update(dt); s.gripB.update(dt); }
      if (s.phase === 'approach') step = approach(s, dt);
      else {
        step = advance(s, dt);
        s.victim.mixer.update(step);
        if (s.phase === 'engage') {
          s.attacker.mixer.update(step);
          s.attacker.holder.position.copy(s.origin)
            .addScaledVector(s.dir, sample(s.duel.travel, s.t * s.fps));
          s.attacker.holder.position.y = s.start.y;
        } else walkOff(s, dt);
        s.attacker.holder.updateMatrixWorld(true);
        s.victim.holder.updateMatrixWorld(true);
        while (s.next < s.events.length && s.events[s.next].t <= s.t) { fire(s, s.events[s.next]); s.next += 1; }
        if (s.t >= s.gone) s.victim.holder.visible = false;
        if (s.phase === 'engage' && s.t >= s.stepIn) leave(s);
      }
      if (fx) fx.update(step, dt, s.t);
      if (rig) rig.update(dt, s.t);
      return s.phase === 'exit' && s.settled && s.t >= s.last + TAIL_S && !(rig && rig.busy());
    }

    /* One value per frame, linear in between. */
    function sample(list, frame) {
      const i = Math.max(0, Math.min(list.length - 1, Math.floor(frame)));
      const j = Math.min(list.length - 1, i + 1);
      return list[i] + (list[j] - list[i]) * clamp(frame - i, 0, 1);
    }

    /* The end state, whether the duel ran through or was cut short (or never started). */
    function settle(cfg, s, completed) {
      const A = cfg.attacker;
      if (s) {
        if (s.done) return;
        s.done = true;
        if (fx) fx.end();
        if (rig) rig.restore();
        if (!completed) {
          if (sfx) sfx.fadeOut(FADE_SOUND_S);
          A.mixer.stopAllAction();
          A.current = null;
        }
        [[A, s.clipA], [s.victim, s.clipB]].forEach((pair) => {
          pair[0].mixer.uncacheClip(pair[1]);
          pair[0].duel = false;
        });
        if (s.weapon) s.weapon.remove();
        /* the loaded models get their open hands back */
        if (s.gripA) { s.gripA.remove(); s.gripB.remove(); }
        if (session === s) session = null;
      }
      A.holder.position.copy(cfg.target);
      A.holder.rotation.y = A.yaw;
      if (!completed && cfg.alive()) {
        const instant = A.instant;
        A.instant = true;
        cfg.play(A, 'idle', 0);
        A.instant = instant;
        A.mixer.update(0);
      }
      cfg.remove();
    }

    /* The capture as one step of the attacker's sequence.
       cfg: { kind, attacker, victim (figures), target, others(), rest(key), play(), remove() } */
    function step(cfg) {
      let own = null;
      let completed = false;
      let ended = false;
      return {
        start(f) { if (!f.instant) own = session = begin(cfg); },
        tick(f, dt) {
          if (!own) return true;
          if (session !== own) return true;
          own.age += dt;
          if (own.age > LIMIT_S) return true;
          completed = run(own, dt);
          return completed;
        },
        end() {
          if (ended) return;
          ended = true;
          settle(cfg, own, completed);
          own = null;
        }
      };
    }

    /* ---- classic set ---- */

    /* cfg: { attacker (entry), victim (entry), from, target, remove() the victim, land() } */
    function strike(cfg) {
      if (hit) endStrike();
      if (opts.beforeShot) opts.beforeShot();
      const from = cfg.from.clone();
      const dir = cfg.target.clone().sub(from).setY(0).normalize();
      hit = { cfg: cfg, from: from, dir: [dir.x, 0, dir.z], t: 0, frames: 0, smashed: false, alive: false };
      cfg.attacker.mesh.position.copy(from);
      if (rig) rig.nudge(cfg.target);
    }

    function smash() {
      const cfg = hit.cfg;
      hit.smashed = true;
      cfg.attacker.mesh.position.copy(cfg.target);
      cfg.victim.mesh.updateWorldMatrix(true, true);
      if (shatter) { shatter.smash(cfg.victim, hit.dir); hit.alive = true; }
      cfg.remove();
      play('duel-shatter', cfg.attacker.mesh);
      play('duel-slam', cfg.attacker.mesh);
      if (rig) rig.shake(0.005, 0.32);
      if (cfg.land) cfg.land();
    }

    function updateStrike(dt) {
      const s = hit;
      s.t += dt;
      /* the shards are cut in slices while the hop is in the air */
      if (!s.smashed && shatter && shatter.prepare && s.frames++ > 0) {
        if (s.frames === 2) {
          s.cfg.victim.mesh.updateWorldMatrix(true, true);
          shatter.prepare(s.cfg.victim);
        }
        shatter.update(dt);
      }
      const p = s.cfg.attacker.mesh.position;
      const to = s.cfg.target;
      if (s.t < HOP_S) {
        const k = s.t / HOP_S;
        p.lerpVectors(s.from, to, smooth(k));
        p.y = to.y + HOP_H * Math.sin(k * Math.PI / 2);
      } else if (s.t < HOP_S + HANG_S) {
        p.copy(to);
        p.y = to.y + HOP_H + 0.004 * Math.sin((s.t - HOP_S) / HANG_S * Math.PI);
      } else if (s.t < HOP_S + HANG_S + SLAM_S) {
        const k = (s.t - HOP_S - HANG_S) / SLAM_S;
        p.copy(to);
        p.y = to.y + HOP_H * (1 - k * k * k);
      } else {
        if (!s.smashed) smash();
        else if (s.alive) s.alive = shatter.update(dt);
        if ((s.t >= STRIKE_S && !s.alive) || s.t > STRIKE_MAX_S) endStrike();
      }
    }

    function endStrike() {
      const s = hit;
      if (!s) return;
      hit = null;
      if (!s.smashed) {
        s.cfg.attacker.mesh.position.copy(s.cfg.target);
        s.cfg.remove();
        if (s.cfg.land) s.cfg.land();
      }
      if (shatter) shatter.finish();
    }

    /* ---- frame ---- */

    /* Compiles every program a duel needs before the first hit. */
    function warm() {
      warmed = true;
      if (fx) fx.warm(renderer, scene, camera);
      if (shatter) shatter.warm(renderer, scene, camera);
      const extra = new THREE.Group();
      const add = (source, transparent) => {
        const copy = source.clone(true);
        copy.traverse((n) => {
          if (!n.isMesh || Array.isArray(n.material)) return;
          const material = n.material.clone();
          material.transparent = transparent;
          n.material = material;
          n.frustumCulled = false;
          n.castShadow = true;
          n.receiveShadow = true;
          kept.push(material);
        });
        extra.add(copy);
      };
      /* faded figures use the transparent variant; a weapon appears solid and fades out */
      const weapons = store && store.pack() && store.pack().weapons;
      if (opts.figureScenes) opts.figureScenes().forEach((source) => add(source, true));
      if (weapons) { add(weapons, false); add(weapons, true); }
      if (!extra.children.length) return;
      scene.add(extra);
      /* render, not only compile: the shadow programs are made on first use; the frame is drawn over at once */
      renderer.render(scene, camera);
      scene.remove(extra);
    }

    function update(dt) {
      if (disposed) return;
      if (!warmed && store && store.fetched() && opts.boardReady && opts.boardReady()) warm();
      if (hit) updateStrike(dt);
      /* a figure duel drives the rig from its own step */
      if (rig && !session) rig.update(dt, 0);
    }

    const active = () => !!(session || hit);

    /* Ends whatever runs; figure duels are ended by the figures' finishAll. */
    function finish() {
      if (session) {
        const s = session;
        session = null;
        settle(s.cfg, s, false);
      }
      if (hit) {
        endStrike();
        if (sfx) sfx.fadeOut(FADE_SOUND_S);
      }
      if (rig) rig.restore();
    }

    function info() {
      if (session) return { active: true, kind: session.kind, t: session.t, phase: session.phase, side: session.side };
      if (hit) return { active: true, kind: 'classic', t: hit.t, phase: 'strike', side: 0 };
      return { active: false, kind: '', t: 0, phase: '', side: 0 };
    }

    /* Escape skips (only while something runs), and a hidden tab plays nobody. */
    const doc = renderer.domElement.ownerDocument;
    const onKey = (event) => {
      if (event.key !== 'Escape' || !active()) return;
      event.preventDefault();
      event.stopPropagation();
      interrupt();
    };
    const onHidden = () => { if (doc.hidden && active()) interrupt(); };
    doc.addEventListener('keydown', onKey, true);
    doc.addEventListener('visibilitychange', onHidden);

    function dispose() {
      if (disposed) return;
      finish();
      disposed = true;
      doc.removeEventListener('keydown', onKey, true);
      doc.removeEventListener('visibilitychange', onHidden);
      if (fx) fx.dispose();
      if (shatter) shatter.dispose();
      if (rig) rig.dispose();
      if (sfx) sfx.dispose();
      kept.forEach((m) => m.dispose());
      kept.length = 0;
      if (store) store.dispose();
      if (grips) grips.dispose();
      opts.pieceGroup.remove(group);
      opts.pieceGroup.remove(shards);
    }

    return {
      load: load, step: step, strike: strike, update: update, finish: finish, dispose: dispose,
      ready: (kind, attacker, victim) => !!(store && store.ready(kind, attacker, victim)),
      active: active,
      striking: () => !!hit,
      ownsCamera: () => !!(rig && rig.busy()),
      refit: (fit) => { if (rig) rig.refit(fit); else fit(); },
      /* a new piece set brings new programs */
      cool: () => { warmed = false; },
      silence: () => { if (sfx) sfx.silence(); },
      info: info
    };
  }

  window.ChessDuel = { create: create };
})();
