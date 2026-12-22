/* AuraGo chess - sounds of the living figures.
 *
 * Footsteps, sword swings, hits and falls for chess-3d-figures.js. The samples
 * and their timings come from figures-v1/manifest.json:
 *   sounds:      { "step-armor": ["sounds/step-armor-1.ogg", ...], "swing": [...], ... }
 *   sound_gain:  { "<same keys>": 0..1 }
 *   figures[key]: { step, body, events: { steps: [s], attack_hit: s, fall_impact: s } }
 * Everything degrades to silence: no manifest section, no decode or a failed
 * file only drops that variant. Playback goes through the audio engine of the
 * app (chess-fx.js, state.audio.output()) so the chess mute switch and the
 * master bus apply; nothing here owns an AudioContext. The capture duels
 * (chess-3d-duel.js) use a second instance on their own manifest.
 */
(function () {
  'use strict';

  const SWING_LEAD_S = 0.12;
  const CHEER_LEAD_S = 0.5;
  const WALK_WEIGHT_MIN = 0.35;
  const DEFAULT_GAIN = 0.5;
  const RATE_MIN = 0.94;
  const RATE_SPAN = 0.12;
  const PAN_RANGE = 0.5;
  const FRESH = -1;

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  function create(opts) {
    const base = opts.base || '';
    const getAudio = opts.getAudio || (() => null);
    const isMuted = opts.isMuted || (() => false);
    const panOf = opts.panOf || (() => 0);
    const buffers = {};
    const gains = {};
    const live = new Set();
    let raw = {};
    let decoder = null;
    let disposed = false;

    function output() {
      const audio = getAudio();
      return audio && typeof audio.output === 'function' ? audio.output() : null;
    }

    /* Fetches the files at once; decoding waits for the audio context. */
    function load(sounds, gain) {
      if (disposed || !sounds || typeof sounds !== 'object' || !window.fetch) return Promise.resolve();
      Object.keys(gain || {}).forEach((key) => { const v = Number(gain[key]); if (v >= 0) gains[key] = clamp(v, 0, 1); });
      const jobs = [];
      Object.keys(sounds).forEach((key) => {
        const urls = Array.isArray(sounds[key]) ? sounds[key] : [];
        urls.forEach((url) => {
          jobs.push(window.fetch(base + url)
            .then((r) => (r.ok ? r.arrayBuffer() : null))
            .then((bytes) => { if (bytes && !disposed) (raw[key] = raw[key] || []).push(bytes); })
            .catch(() => {}));
        });
      });
      return Promise.all(jobs).then(decode);
    }

    /* Decoding runs on an offline context, so nothing starts the audible one
       before the first sound is played; decoded buffers play in any context. */
    function decode() {
      if (disposed || !Object.keys(raw).length) return;
      const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      if (!decoder) { try { decoder = Offline ? new Offline(1, 1, 48000) : null; } catch (e) { decoder = null; } }
      const out = decoder ? { ctx: decoder } : output();
      if (!out) return;
      const pending = raw;
      raw = {};
      Object.keys(pending).forEach((key) => {
        pending[key].forEach((bytes) => {
          let job = null;
          try { job = out.ctx.decodeAudioData(bytes); } catch (e) { job = null; }
          if (!job || !job.then) return;
          job.then((buffer) => {
            if (!disposed && buffer) (buffers[key] = buffers[key] || []).push(buffer);
          }).catch(() => {});
        });
      });
    }

    /* True once footsteps can be heard: the wooden placement sounds then step aside. */
    function active() {
      if (disposed) return false;
      return Object.keys(buffers).some((key) => key.indexOf('step-') === 0 && buffers[key].length > 0);
    }

    /* Stops every sound that is playing or scheduled (mute, view change). */
    function silence() {
      live.forEach((entry) => {
        try { entry.src.onended = null; entry.src.stop(); } catch (e) {}
        entry.nodes.forEach((node) => { try { node.disconnect(); } catch (e) {} });
      });
      live.clear();
    }

    /* Fades everything that plays or waits to play, then stops it (a skipped duel). */
    function fadeOut(seconds) {
      const out = output();
      if (!out) { silence(); return; }
      const now = out.ctx.currentTime;
      live.forEach((entry) => {
        try {
          const level = entry.nodes[1].gain;
          level.setValueAtTime(level.value, now);
          level.linearRampToValueAtTime(0, now + seconds);
          entry.src.stop(now + seconds);
        } catch (e) {}
      });
    }

    /* Stops only the cheering crowd (the celebration ends early). */
    function stopCheer() {
      Array.from(live).forEach((entry) => {
        if (entry.key !== 'cheer') return;
        try { entry.src.onended = null; entry.src.stop(); } catch (e) {}
        entry.nodes.forEach((node) => { try { node.disconnect(); } catch (e) {} });
        live.delete(entry);
      });
    }

    /* One hit of `key`, `delay` seconds from now, panned by the figure's place on the board.
       mix.gain scales the level of the kind, mix.rate its pitch, mix.pan replaces the place on the board. */
    function play(key, holder, delay, mix) {
      if (disposed || isMuted()) return false;
      decode();
      const list = buffers[key];
      if (!list || !list.length) return false;
      const out = output();
      if (!out) return false;
      const ctx = out.ctx;
      const src = ctx.createBufferSource();
      src.buffer = list[Math.floor(Math.random() * list.length)];
      src.playbackRate.value = (RATE_MIN + Math.random() * RATE_SPAN) * (mix && mix.rate > 0 ? mix.rate : 1);
      const gain = ctx.createGain();
      const scale = mix && mix.gain >= 0 ? mix.gain : 1;
      gain.gain.value = clamp((key in gains ? gains[key] : DEFAULT_GAIN) * scale, 0, 1);
      const nodes = [src, gain];
      src.connect(gain);
      let tail = gain;
      if (typeof ctx.createStereoPanner === 'function') {
        const panner = ctx.createStereoPanner();
        const pan = mix && Number.isFinite(mix.pan) ? mix.pan : (holder ? Number(panOf(holder)) || 0 : 0);
        panner.pan.value = clamp(pan, -PAN_RANGE, PAN_RANGE);
        tail.connect(panner);
        nodes.push(panner);
        tail = panner;
      }
      tail.connect(out.bus || ctx.destination);
      const entry = { src: src, nodes: nodes, key: key };
      live.add(entry);
      src.onended = () => {
        live.delete(entry);
        nodes.forEach((node) => { try { node.disconnect(); } catch (e) {} });
      };
      try { src.start(ctx.currentTime + Math.max(0, delay || 0)); } catch (e) { src.onended(); return false; }
      return true;
    }

    /* Called every frame: fires "step-<kind>" when the walk clip passes a foot-down time. */
    function tickWalk(f) {
      const info = f.info;
      const steps = info && info.events && info.events.steps;
      const walk = f.actions.walk;
      if (!Array.isArray(steps) || !steps.length || !walk || walk === f.actions.idle) return;
      if (!walk.isRunning()) { f.stepPrev = FRESH; return; }
      const t = walk.time;
      const prev = f.stepPrev === FRESH ? -1e-4 : f.stepPrev;
      f.stepPrev = t;
      if (walk.getEffectiveWeight() < WALK_WEIGHT_MIN) return;
      const wrapped = t < prev;
      for (let i = 0; i < steps.length; i += 1) {
        const e = Number(steps[i]);
        if (wrapped ? (e > prev || e <= t) : (e > prev && e <= t)) { play('step-' + (info.step || 'boots'), f.holder, 0); }
      }
    }

    const bodyOf = (f) => (f && f.info && f.info.body === 'armor' ? 'armor' : 'cloth');

    /* The attacker starts its attack clip now; the blow lands `hitAt` seconds later. */
    function attack(f, victim, hitAt) {
      if (f.instant || !(hitAt >= 0)) return;
      play('swing', f.holder, Math.max(0, hitAt - SWING_LEAD_S));
      play('hit-' + bodyOf(victim), victim.holder, hitAt);
    }

    /* The victim starts its fall clip now. */
    function fall(v) {
      const at = v.info && v.info.events ? Number(v.info.events.fall_impact) : NaN;
      if (v.instant || !(at >= 0)) return;
      play('fall-' + bodyOf(v), v.holder, at);
    }

    /* A group cheer of the winning side, centred, when the arms go up. True when it was scheduled. */
    function cheer() {
      return play('cheer', null, CHEER_LEAD_S);
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      silence();
      Object.keys(buffers).forEach((key) => { delete buffers[key]; });
      raw = {};
    }

    return { load: load, active: active, play: play, tickWalk: tickWalk, attack: attack, fall: fall, cheer: cheer, stopCheer: stopCheer, fadeOut: fadeOut, silence: silence, dispose: dispose };
  }

  window.ChessFigureSound = { create: create };
})();
