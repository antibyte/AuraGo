// Corallo, the cabinet game: picture, input and sound on top of sysworld-coral-sim.js.
// window.SysWorldGames.corallo = {width, height, render, dispose, attract}
(function (root) {
  'use strict';
  const P = root.SysWorldCoralParts;

  const doc = P.doc, W = P.W, H = P.H, Sim = P.Sim, TEXT = P.TEXT, createType = P.createType, hold = P.hold, forget = P.forget;
  const release = P.release, demoFor = P.demoFor, loadPictures = P.loadPictures, createStage = P.createStage, createEffects = P.createEffects, react = P.react;
  const drawScene = P.drawScene, drawMoments = P.drawMoments, drawTitle = P.drawTitle, drawPause = P.drawPause, drawOver = P.drawOver;

  // ---------------------------------------------------------------- sound
  // A major pentatonic, so every effect agrees with the music.
  const SCALE = [0, 2, 4, 7, 9];
  const note = step => 440 * Math.pow(2, (SCALE[((step % 5) + 5) % 5] + 12 * Math.floor(step / 5)) / 12);

  function createSounds(synth) {
    let lastBrick = -1, lastWall = -1, clock = 0, ringing = 0;
    function arpeggio(steps, gap, type, gain, length) {
      steps.forEach((s, i) => synth.tone({ type, from: note(s), time: length, release: length, gain, delay: i * gap }));
    }
    return {
      tick(dt) { clock += dt; ringing = Math.max(0, ringing - dt); },
      events(state) {
        const ev = state.events;
        for (let i = 0; i < ev.n; i++) {
          const e = ev.list[i];
          if (e.type === 'break') {
            // Many at once become one sparkle, not a wall of noise.
            if (ringing > 0 || clock - lastBrick < 0.045) continue;
            lastBrick = clock;
            const c = state.combo - 1, step = c < 10 ? c : 5 + (c - 10) % 5;
            synth.tone({ type: 'bell', from: note(step), time: 0.07, release: 0.18, gain: 0.17 });
            synth.noise({ from: 2600, to: 900, q: 1.4, time: 0.04, release: 0.05, gain: 0.09 });
          } else if (e.type === 'crack') {
            synth.tone({ type: 'fm', from: note(1), time: 0.04, release: 0.07, gain: 0.14 });
            synth.noise({ from: 1800, to: 700, q: 2, time: 0.05, release: 0.04, gain: 0.14 });
          } else if (e.type === 'stone') {
            synth.tone({ type: 'triangle', from: 165, to: 110, time: 0.07, release: 0.08, gain: 0.26 });
            synth.noise({ from: 700, to: 250, q: 1, time: 0.07, release: 0.08, gain: 0.2 });
          } else if (e.type === 'urchin') {
            synth.tone({ type: 'thin', from: note(6), to: note(2), time: 0.09, release: 0.06, gain: 0.1, vibrato: { rate: 30, depth: 0.05 } });
          } else if (e.type === 'wall') {
            if (clock - lastWall < 0.05) continue;
            lastWall = clock;
            synth.tone({ type: 'triangle', from: note(-3), to: note(-5), time: 0.035, release: 0.04, gain: 0.11 });
          } else if (e.type === 'paddle') {
            const step = Math.round(Math.abs(e.a) * 3) - 5;
            synth.tone({ type: 'fm', from: note(step), time: 0.06, release: 0.09, gain: 0.24, ratio: 1, index: 1.1 });
            synth.noise({ from: 500, to: 250, q: 0.8, time: 0.04, release: 0.04, gain: 0.12 });
          } else if (e.type === 'stick') {
            synth.tone({ type: 'brass', from: note(-5), to: note(-3), time: 0.1, release: 0.08, gain: 0.17 });
          } else if (e.type === 'launch') {
            synth.tone({ type: 'pulse', from: note(0), to: note(5), time: 0.09, release: 0.05, gain: 0.14 });
            synth.noise({ from: 400, to: 2200, q: 1, time: 0.12, release: 0.05, gain: 0.1 });
          } else if (e.type === 'electric') {
            ringing = 0.35;
            synth.noise({ from: 5200, to: 500, q: 1.6, time: 0.3, release: 0.16, gain: 0.28 });
            synth.tone({ type: 'brass', from: note(-10), to: note(0), time: 0.24, release: 0.1, gain: 0.2 });
            arpeggio([5, 7, 9, 10, 12], 0.035, 'pulse', 0.09, 0.05);
            synth.duck(0.4, 0.4);
          } else if (e.type === 'fire') {
            synth.noise({ from: 300, to: 3200, q: 0.8, time: 0.34, release: 0.2, gain: 0.24 });
            arpeggio([0, 2, 4, 5, 7, 10], 0.045, 'bell', 0.12, 0.1);
          } else if (e.type === 'drop') {
            synth.tone({ type: 'sine', from: note(7), to: note(10), time: 0.08, release: 0.06, gain: 0.08 });
          } else if (e.type === 'pearl') {
            arpeggio([4, 9], 0.08, 'bell', 0.16, 0.12);
          } else if (e.type === 'treasure') {
            arpeggio([5, 7, 9, 12, 10, 14], 0.06, 'bell', 0.11, 0.08);
          } else if (e.type === 'coin') {
            synth.tone({ type: 'pulse', from: note(9), time: 0.035, release: 0.02, gain: 0.075 });
            synth.tone({ type: 'pulse', from: note(12), time: 0.06, release: 0.08, gain: 0.075, delay: 0.04 });
          } else if (e.type === 'catch') {
            arpeggio(e.a === 'heart' ? [0, 4, 5, 9, 10] : [2, 4, 7, 9], 0.055, 'pulse', 0.12, 0.07);
          } else if (e.type === 'life') {
            arpeggio([5, 7, 9, 10, 12, 15], 0.085, 'brass', 0.15, 0.1);
          } else if (e.type === 'lose') {
            [4, 2, 0, -3].forEach((s, n) => synth.tone({ type: 'brass', from: note(s), to: note(s) * 0.94, time: 0.13, release: 0.08, gain: 0.18, delay: n * 0.12 }));
            synth.noise({ from: 900, to: 120, q: 0.7, time: 0.6, release: 0.3, gain: 0.2 });
            synth.duck(0.6, 0.8);
          } else if (e.type === 'clear') {
            ringing = 0.6;
            arpeggio([0, 2, 4, 5, 4, 5, 7], 0.11, 'brass', 0.17, 0.1);
            arpeggio([-5, -3, -1, 0], 0.22, 'triangle', 0.2, 0.18);
            synth.tone({ type: 'bell', from: note(10), time: 0.5, release: 0.5, gain: 0.14, delay: 0.78 });
            synth.noise({ from: 200, to: 1800, q: 0.6, time: 1.1, attack: 0.6, release: 0.7, gain: 0.22, delay: 1.7 });
            synth.duck(0.55, 1.6);
          } else if (e.type === 'level') {
            arpeggio([0, 4, 5], 0.09, 'pulse', 0.1, 0.08);
          } else if (e.type === 'over') {
            [2, 1, 0, -2, -5].forEach((s, n) => synth.tone({ type: 'brass', from: note(s - 5), time: n === 4 ? 0.7 : 0.2, release: 0.2, gain: 0.19, delay: 0.55 + n * 0.22, vibrato: n === 4 ? 0.012 : 0 }));
            synth.duck(0.85, 2.6);
          }
        }
      },
      select() { arpeggio([0, 4, 5, 9], 0.06, 'pulse', 0.13, 0.07); },
      pause() { arpeggio([5, 2], 0.07, 'triangle', 0.16, 0.08); },
      count(n) { synth.tone({ type: 'pulse', from: note(n ? 5 : 10), time: 0.07, release: 0.08, gain: 0.13 }); }
    };
  }

  // ---------------------------------------------------------------- the running game
  const instances = new Map();
  function words(ctx) {
    const known = new Map();
    return key => {
      let text = known.get(key);
      if (text === undefined) { text = ctx.t('sysworld.corallo.' + key, TEXT[key]); known.set(key, text); }
      return text;
    };
  }
  const KEYS = { ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right' };

  function render(host, windowId, ctx) {
    dispose(windowId);
    const wrap = doc().createElement('div');
    wrap.style.cssText = 'width:100%;height:100%;display:flex;align-items:center;justify-content:center;overflow:hidden;';
    const canvas = doc().createElement('canvas');
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', 'Corallo');
    canvas.style.cssText = 'display:block;outline:none;touch-action:none;user-select:none;';
    wrap.appendChild(canvas);
    host.appendChild(wrap);

    hold();
    const art = loadPictures(ctx), label = words(ctx);
    const inst = {
      host, wrap, canvas, ctx, g: canvas.getContext('2d'), art, stage: null, fx: createEffects(), sounds: ctx.synth ? createSounds(ctx.synth) : null,
      mode: 'title', sim: null, bot: null, demo: null, paused: false, count: 0, record: false, overAt: 0, time: 0,
      keys: { left: false, right: false }, pointer: null, launch: false, raf: 0, last: 0, cssW: 0, cssH: 0, k: 0,
      music: null, musicLevel: -1, pad: { a: false, start: false }, dead: false, label, seed: ctx.seed || ((Math.random() * 1e9) | 0) + 1,
      games: 0, listeners: [], observer: null, input: { x: null, left: false, right: false, launch: false }
    };
    instances.set(windowId, inst);
    startDemo(inst);

    const on = (target, type, fn, options) => { target.addEventListener(type, fn, options); inst.listeners.push([target, type, fn, options]); };
    on(host, 'keydown', e => keyDown(inst, e));
    on(host, 'keyup', e => { const k = KEYS[e.key]; if (k) { inst.keys[k] = false; e.preventDefault(); e.stopPropagation(); } });
    on(host, 'focusout', e => { if (!e.relatedTarget || !host.contains(e.relatedTarget)) inst.keys.left = inst.keys.right = false; });
    const aim = e => {
      const box = canvas.getBoundingClientRect();
      if (box.width) inst.pointer = (e.clientX - box.left) / box.width * W;
    };
    on(host, 'pointermove', aim);
    on(host, 'pointerdown', e => {
      if (e.button > 0) return;
      aim(e);
      canvas.focus({ preventScroll: true });
      if (e.pointerId !== undefined && canvas.setPointerCapture) { try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* synthetic pointers have no capture */ } }
      press(inst);
      e.preventDefault();
    });
    if (root.ResizeObserver) { inst.observer = new root.ResizeObserver(() => fit(inst)); inst.observer.observe(host); }

    if (ctx.audio && ctx.synth) {
      ctx.audio.load('music-corallo').then(buffer => {
        if (inst.dead || !buffer) return;
        inst.music = ctx.synth.loop(buffer, { gain: 0.42 });
        inst.musicLevel = 0.42;
      }).catch(error => console.warn('corallo music', error));
    }
    canvas.focus({ preventScroll: true });
    fit(inst);
    const frame = now => {
      if (inst.dead) return;
      const dt = inst.last ? Math.min(0.05, (now - inst.last) / 1000) : 1 / 60;
      inst.last = now;
      advance(windowId, dt);
      inst.raf = root.requestAnimationFrame(frame);
    };
    inst.raf = root.requestAnimationFrame(frame);
  }

  function startDemo(inst) {
    const S = Sim();
    inst.games++;
    inst.demo = { sim: S.create(inst.seed + inst.games * 31, { level: 1 + (inst.seed + inst.games) % 5 }), bot: S.bot(inst.seed + inst.games, 'demo') };
  }

  function start(inst) {
    const S = Sim();
    inst.games++;
    inst.sim = S.create(inst.seed + inst.games * 977);
    inst.mode = 'game'; inst.paused = false; inst.count = 0; inst.record = false; inst.overAt = 0;
    inst.fx.clear(); inst.launch = false;
    if (inst.sounds) inst.sounds.select();
  }

  function press(inst) {
    if (inst.art.failed) {
      forget(inst.art);
      inst.art = loadPictures(inst.ctx);
    }
    if (!inst.art.ready) return;
    if (inst.mode === 'title') start(inst);
    else if (inst.paused) resume(inst);
    else if (inst.sim.state.phase === 'over') { if (inst.sim.state.t > 1.2) start(inst); }
    else inst.launch = true;
  }

  function pause(inst) {
    if (inst.mode !== 'game' || inst.paused && !inst.count || inst.sim.state.phase === 'over') return;
    inst.paused = true; inst.count = 0;
    inst.keys.left = inst.keys.right = false;
    if (inst.sounds) inst.sounds.pause();
  }

  function resume(inst) {
    if (!inst.paused || inst.count > 0) return;
    inst.count = 1.5;
    if (inst.sounds) inst.sounds.count(1);
  }

  function keyDown(inst, e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = KEYS[e.key];
    if (k) { inst.keys[k] = true; inst.pointer = null; }
    else if (e.key === ' ' || e.key === 'Enter') { if (!e.repeat) press(inst); }
    else if (e.key === 'p' || e.key === 'P') { if (!e.repeat) { if (inst.paused) resume(inst); else pause(inst); } }
    else if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    e.stopPropagation();
  }

  function gamepad(inst) {
    const list = root.navigator && root.navigator.getGamepads ? root.navigator.getGamepads() : null;
    let dir = 0, a = false, start = false;
    if (list) for (const pad of list) {
      if (!pad) continue;
      const axis = pad.axes[0] || 0;
      if (axis < -0.25 || (pad.buttons[14] && pad.buttons[14].pressed)) dir = -1;
      if (axis > 0.25 || (pad.buttons[15] && pad.buttons[15].pressed)) dir = 1;
      a = a || !!(pad.buttons[0] && pad.buttons[0].pressed);
      start = start || !!(pad.buttons[9] && pad.buttons[9].pressed);
    }
    if (dir) inst.pointer = null;
    if (a && !inst.pad.a) press(inst);
    if (start && !inst.pad.start) { if (inst.mode !== 'game') press(inst); else if (inst.paused) resume(inst); else pause(inst); }
    inst.pad.a = a; inst.pad.start = start;
    return dir;
  }

  // Fill the host in 3:4 and paint at the screen's own pixels (never more than twice).
  function fit(inst) {
    const bw = inst.host.clientWidth, bh = inst.host.clientHeight;
    if (!bw || !bh) return;
    const width = Math.floor(Math.min(bw, bh * W / H)), height = Math.floor(width * H / W);
    const dpr = Math.min(2, root.devicePixelRatio || 1);
    const pw = Math.max(1, Math.round(width * dpr));
    if (width === inst.cssW && height === inst.cssH && pw === inst.canvas.width) return;
    inst.cssW = width; inst.cssH = height;
    inst.canvas.style.width = width + 'px'; inst.canvas.style.height = height + 'px';
    inst.canvas.width = pw; inst.canvas.height = Math.max(1, Math.round(height * dpr));
    inst.k = pw / W;
    inst.stage = null;
    inst.rested = false;
  }

  function advance(windowId, dt) {
    const inst = instances.get(windowId);
    if (!inst) return;
    if (!inst.observer) fit(inst);
    const ctx = inst.ctx, active = ctx.isActive() && !(doc().hidden);
    if (!active) {
      pause(inst);
      if (inst.rested) return;
    } else inst.rested = false;
    const dir = gamepad(inst);
    inst.time += dt;
    if (inst.sounds) inst.sounds.tick(dt);

    if (inst.music) {
      const level = !active ? 0 : inst.paused ? 0.14 : inst.mode === 'title' ? 0.42 : 0.6;
      if (level !== inst.musicLevel) { inst.musicLevel = level; inst.music.fade(level, 0.35); }
    }
    if (!inst.art.ready) { drawLoading(inst); return; }
    if (!inst.stage) { if (!inst.k) return; inst.stage = createStage(inst.art.ready, inst.k); }

    const fx = inst.fx, reduced = !!ctx.reduced;
    if (inst.mode === 'title') {
      if (active) {
        const demo = inst.demo;
        demo.sim.step(dt, demo.bot.next(demo.sim.state, dt));
        react(fx, inst.stage, demo.sim.state, reduced, inst.label);
        fx.update(dt);
        if (demo.sim.state.phase === 'over') startDemo(inst);
      }
    } else if (inst.paused) {
      if (inst.count > 0) {
        const before = Math.ceil(inst.count / 0.5);
        inst.count -= dt;
        if (inst.count <= 0) { inst.count = 0; inst.paused = false; if (inst.sounds) inst.sounds.count(0); }
        else if (Math.ceil(inst.count / 0.5) !== before && inst.sounds) inst.sounds.count(1);
      }
    } else {
      const state = inst.sim.state;
      if (fx.stop > 0) fx.stop -= dt;
      else {
        const input = inst.input;
        input.left = inst.keys.left || dir < 0;
        input.right = inst.keys.right || dir > 0;
        input.x = input.left || input.right ? null : inst.pointer;
        input.launch = inst.launch;
        inst.launch = false;
        inst.sim.step(dt, input);
        react(fx, inst.stage, state, reduced, inst.label);
        if (inst.sounds) inst.sounds.events(state);
        for (let i = 0; i < state.events.n; i++) if (state.events.list[i].type === 'over') {
          inst.record = state.score > ctx.best.get();
          if (inst.record) ctx.best.set(state.score);
        }
        fx.update(dt);
      }
    }
    draw(inst, reduced);
    if (!active) inst.rested = true;
  }

  function drawLoading(inst) {
    const g = inst.g;
    if (!inst.k) return;
    g.setTransform(inst.k, 0, 0, inst.k, 0, 0);
    g.fillStyle = '#062338'; g.fillRect(0, 0, W, H);
    if (!inst.loadingType || inst.loadingType.k !== inst.k) inst.loadingType = Object.assign(createType(inst.k), { k: inst.k });
    inst.loadingType.draw(g, inst.label(inst.art.failed ? 'failed' : 'loading'), W / 2, 310, 3, 'white', 0.5, 400);
  }

  function draw(inst, reduced) {
    const g = inst.g, stage = inst.stage, ctx = inst.ctx;
    g.setTransform(inst.k, 0, 0, inst.k, 0, 0);
    const best = ctx.best.get();
    if (inst.mode === 'title') {
      drawScene(g, stage, inst.demo.sim.state, inst.fx, { reduced, calm: false, label: inst.label, words: null, best, title: true });
      drawTitle(g, stage, inst.label, best, inst.time, reduced);
      inst.canvas.style.cursor = 'pointer';
      return;
    }
    const state = inst.sim.state, view = { reduced, calm: false, label: inst.label, words: inst.label, best };
    drawScene(g, stage, state, inst.fx, view);
    drawMoments(g, stage, state, view);
    if (state.phase === 'over') drawOver(g, stage, state, inst.label, best, inst.record, state.t);
    else if (inst.paused) drawPause(g, stage, inst.label, inst.count);
    inst.canvas.style.cursor = state.phase === 'over' || inst.paused ? 'pointer' : 'none';
  }

  function dispose(windowId) {
    const inst = instances.get(windowId);
    if (!inst) return;
    instances.delete(windowId);
    inst.dead = true;
    if (inst.raf) root.cancelAnimationFrame(inst.raf);
    for (const [target, type, fn, options] of inst.listeners) target.removeEventListener(type, fn, options);
    inst.listeners.length = 0;
    if (inst.observer) inst.observer.disconnect();
    if (inst.music) inst.music.stop(0.08);
    if (inst.ctx.synth) inst.ctx.synth.stop();
    inst.wrap.remove();
    inst.stage = null; inst.music = null;
    release();
  }

  // The idle cabinet: a computer player really plays. No sound, and no light effects that cost much.
  function attract(canvas, dt, ctx) {
    const S = Sim();
    const demo = demoFor(canvas, () => ({ sim: null, bot: null, fx: createEffects(), stage: null, games: 0, time: 0, label: words(ctx), g: canvas.getContext('2d') }));
    if (canvas.width !== 384 || canvas.height !== 512) { canvas.width = 384; canvas.height = 512; demo.stage = null; }
    const art = loadPictures(ctx), g = demo.g, k = 384 / W;
    g.setTransform(k, 0, 0, k, 0, 0);
    if (!art.ready) { g.fillStyle = '#062338'; g.fillRect(0, 0, W, H); return; }
    if (!demo.stage) demo.stage = createStage(art.ready, k);
    const step = Math.min(0.05, dt || 0);
    demo.time += step;
    if (!demo.sim || demo.sim.state.phase === 'over' || demo.time > 75) {
      demo.games++;
      demo.time = 0;
      demo.sim = S.create(1987 + demo.games * 53, { level: 1 + (demo.games * 3) % 9 });
      demo.bot = S.bot(demo.games * 17 + 3, 'demo');
      demo.fx.clear();
    }
    const state = demo.sim.state;
    demo.sim.step(step, demo.bot.next(state, step));
    react(demo.fx, demo.stage, state, false, demo.label);
    demo.fx.update(step);
    const view = { reduced: !!ctx.reduced, calm: true, label: demo.label, words: null, best: ctx.best.get() };
    drawScene(g, demo.stage, state, demo.fx, view);
    drawMoments(g, demo.stage, state, view);
    if ((demo.fx.time % 1.4) < 0.9) {
      demo.stage.type.draw(g, 'CORALLO', W / 2, 462, 5, 'coral', 0.5);
      demo.stage.type.draw(g, demo.label('demo'), W / 2, 506, 2, 'white', 0.5, 300);
    }
  }

  function inspect(windowId) { return instances.get(windowId) || null; }

  root.SysWorldGames = root.SysWorldGames || {};
  root.SysWorldGames.corallo = Object.freeze({ width: W, height: H, render, dispose, attract, advance, inspect, TEXT: Object.freeze(TEXT) });
})(typeof window !== 'undefined' ? window : globalThis);
