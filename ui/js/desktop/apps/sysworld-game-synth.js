// The small sound chip of the two island games: two-operator FM, pulse and triangle waves and filtered
// noise on a soft limiter. window.SysWorldGameSynth.create(context, out) -> GameSynth.
//
// tone({type, from, to, time, gain, attack, release, vibrato, delay, ratio, index})
//   type: 'fm' | 'bell' | 'brass' | 'pulse' | 'thin' | 'square' | 'triangle' | 'sine'
//   from/to in Hz (to glides over the note), time = length in seconds, release = tail after time,
//   vibrato = depth as a part of the pitch (at 6 Hz) or {rate, depth}
// noise({from, to, q, time, gain, attack, release, delay}): band-passed noise, centre sweeps from -> to
// engine() -> {set({revs 0..1, load 0..1, gain}), stop()}
// loop(buffer, {gain}) -> {fade(to, seconds), stop(seconds)}
// duck(amount 0..1, seconds): holds the loops down and lets them come back
// stop(): silences and releases everything; the synth can be used again afterwards
(function (root) {
  'use strict';
  const VOICES = 14, ENGINE_VOICES = 3, FLOOR = 0.0001;
  const FM = { fm: [2, 1.4, 0.3], bell: [3.5, 2.2, 0.08], brass: [1, 2.4, 0.9] };

  function num(v, fallback) { return Number.isFinite(v) ? v : fallback; }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

  function create(context, out) {
    let chain = null, noiseBuffer = null, waves = null;
    const voices = [], engines = [], loops = [];

    function output() {
      if (chain) return chain;
      const master = context.createGain(), shaper = context.createWaveShaper(), tone = context.createBiquadFilter();
      const sfx = context.createGain(), music = context.createGain();
      // Linear up to .6, then a knee that never passes .95: many bricks at once stay round, not harsh.
      const curve = new Float32Array(2049);
      for (let i = 0; i < curve.length; i++) {
        const x = i / 1024 - 1, a = Math.abs(x);
        curve[i] = Math.sign(x) * (a <= 0.6 ? a : 0.6 + 0.35 * Math.tanh((a - 0.6) / 0.35));
      }
      shaper.curve = curve; shaper.oversample = '2x';
      tone.type = 'lowpass'; tone.frequency.value = 8200; tone.Q.value = 0.5;
      sfx.gain.value = 0.9; music.gain.value = 1; master.gain.value = 1;
      sfx.connect(tone); tone.connect(shaper); music.connect(shaper); shaper.connect(master); master.connect(out);
      chain = { master, shaper, tone, sfx, music };
      return chain;
    }

    function pulseWave(duty) {
      const n = 48, real = new Float32Array(n), imag = new Float32Array(n);
      for (let k = 1; k < n; k++) {
        real[k] = 2 * Math.sin(2 * Math.PI * k * duty) / (Math.PI * k);
        imag[k] = 2 * (1 - Math.cos(2 * Math.PI * k * duty)) / (Math.PI * k);
      }
      return context.createPeriodicWave(real, imag);
    }

    function setWave(osc, type) {
      if (type === 'pulse' || type === 'thin') {
        if (!waves) waves = { pulse: pulseWave(0.25), thin: pulseWave(0.125) };
        osc.setPeriodicWave(waves[type]);
      } else osc.type = type === 'square' || type === 'triangle' || type === 'sawtooth' ? type : 'sine';
    }

    function noiseSource() {
      if (!noiseBuffer) {
        noiseBuffer = context.createBuffer(1, Math.ceil(context.sampleRate * 1.5), context.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        let seed = 0x2f6e2b1;
        for (let i = 0; i < data.length; i++) {
          seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
          data[i] = (seed >>> 0) / 0x80000000 - 1;
        }
      }
      const source = context.createBufferSource();
      source.buffer = noiseBuffer; source.loop = true;
      return source;
    }

    function release(voice) {
      if (voice.done) return;
      voice.done = true;
      for (const node of voice.nodes) node.disconnect();
      const i = voices.indexOf(voice);
      if (i >= 0) voices.splice(i, 1);
    }

    // Ramp down from wherever the gain stands, so a cut note never clicks.
    function hush(param, now, seconds) {
      const value = param.value;
      if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(now);
      else { param.cancelScheduledValues(now); param.setValueAtTime(value, now); }
      param.linearRampToValueAtTime(0, now + seconds);
    }

    // The kind that holds most voices gives up its oldest one, so a burst of noise cannot silence the tunes.
    // Frees voices until fewer than `room` sound.
    function steal(room) {
      if (room === undefined) room = VOICES - (engines.length ? ENGINE_VOICES : 0);
      while (live() >= room) {
        let tones = 0, noises = 0;
        for (const v of voices) if (!v.stolen) { if (v.kind === 'noise') noises++; else tones++; }
        const kind = noises > tones ? 'noise' : 'tone';
        const victim = voices.find(v => !v.stolen && v.kind === kind);
        if (!victim) return;
        victim.stolen = true;
        const now = context.currentTime;
        hush(victim.amp.gain, now, 0.012);
        for (const s of victim.sources) s.stop(now + 0.016);
      }
    }

    function live() { let n = 0; for (const v of voices) if (!v.stolen) n++; return n; }

    function envelope(param, start, time, attack, tail, peak) {
      param.setValueAtTime(0, start);
      param.linearRampToValueAtTime(peak, start + attack);
      // A little decay inside the note keeps it from sounding like a test tone.
      param.linearRampToValueAtTime(peak * 0.7, start + time);
      param.linearRampToValueAtTime(0, start + time + tail);
    }

    function launch(voice, start, end) {
      let pending = voice.sources.length;
      for (const s of voice.sources) {
        s.onended = () => { if (--pending === 0) release(voice); };
        s.start(start); s.stop(end);
      }
      voices.push(voice);
    }

    function tone(o) {
      o = o || {};
      steal();
      const c = output(), now = context.currentTime;
      const start = now + Math.max(0, num(o.delay, 0)) + 0.002;
      const time = Math.max(0.012, num(o.time, 0.12));
      const attack = clamp(num(o.attack, 0.004), 0.002, time);
      const tail = Math.max(0.008, num(o.release, 0.06));
      const from = clamp(num(o.from, 440), 16, 9000), to = clamp(num(o.to, from), 16, 9000);
      const peak = clamp(num(o.gain, 0.2), 0, 1);
      const end = start + time + tail;
      const type = o.type || 'pulse', fm = FM[type];
      const carrier = context.createOscillator(), amp = context.createGain();
      const voice = { kind: 'tone', amp, sources: [carrier], nodes: [carrier, amp], stolen: false, done: false };
      setWave(carrier, fm ? 'sine' : type);
      carrier.frequency.setValueAtTime(from, start);
      if (to !== from) carrier.frequency.exponentialRampToValueAtTime(to, start + time);
      if (fm) {
        const ratio = num(o.ratio, fm[0]), index = num(o.index, fm[1]);
        const mod = context.createOscillator(), depth = context.createGain();
        mod.frequency.setValueAtTime(from * ratio, start);
        if (to !== from) mod.frequency.exponentialRampToValueAtTime(to * ratio, start + time);
        depth.gain.setValueAtTime(from * index, start);
        depth.gain.exponentialRampToValueAtTime(Math.max(FLOOR, from * index * fm[2]), start + time);
        mod.connect(depth); depth.connect(carrier.frequency);
        voice.sources.push(mod); voice.nodes.push(mod, depth);
      }
      if (o.vibrato) {
        const v = typeof o.vibrato === 'number' ? { rate: 6, depth: o.vibrato } : o.vibrato;
        const lfo = context.createOscillator(), depth = context.createGain();
        lfo.frequency.value = num(v.rate, 6);
        depth.gain.value = from * num(v.depth, 0.02);
        lfo.connect(depth); depth.connect(carrier.frequency);
        voice.sources.push(lfo); voice.nodes.push(lfo, depth);
      }
      envelope(amp.gain, start, time, attack, tail, peak);
      carrier.connect(amp); amp.connect(c.sfx);
      launch(voice, start, end + 0.005);
    }

    function noise(o) {
      o = o || {};
      steal();
      const c = output(), now = context.currentTime;
      const start = now + Math.max(0, num(o.delay, 0)) + 0.002;
      const time = Math.max(0.012, num(o.time, 0.12));
      const attack = clamp(num(o.attack, 0.003), 0.002, time);
      const tail = Math.max(0.008, num(o.release, 0.06));
      const from = clamp(num(o.from, 1200), 30, 9000), to = clamp(num(o.to, from), 30, 9000);
      const source = noiseSource(), filter = context.createBiquadFilter(), amp = context.createGain();
      filter.type = 'bandpass';
      filter.Q.value = clamp(num(o.q, 1), 0.1, 20);
      filter.frequency.setValueAtTime(from, start);
      if (to !== from) filter.frequency.exponentialRampToValueAtTime(to, start + time);
      envelope(amp.gain, start, time, attack, tail, clamp(num(o.gain, 0.2), 0, 2));
      source.connect(filter); filter.connect(amp); amp.connect(c.sfx);
      launch({ kind: 'noise', amp, sources: [source], nodes: [source, filter, amp], stolen: false, done: false },
        start, start + time + tail + 0.005);
    }

    // A powerboat on a 1988 board: two detuned FM voices whose subharmonic gives the firing beat,
    // and wash noise that is chopped at the same rate and grows with load.
    function engine() {
      const c = output(), now = context.currentTime;
      if (!engines.length) steal(VOICES - ENGINE_VOICES + 1);
      const sources = [], nodes = [];
      const osc = (freq) => { const n = context.createOscillator(); n.frequency.value = freq; sources.push(n); nodes.push(n); return n; };
      const gain = (value) => { const n = context.createGain(); n.gain.value = value; nodes.push(n); return n; };
      const amp = gain(0), low = context.createBiquadFilter(), band = context.createBiquadFilter();
      nodes.push(low, band);
      low.type = 'lowpass'; low.frequency.value = 600; low.Q.value = 2.2;
      band.type = 'bandpass'; band.frequency.value = 300; band.Q.value = 0.9;
      const a = osc(34), aMod = osc(17), aDepth = gain(60), b = osc(68.5), bMod = osc(34.2), bDepth = gain(50);
      setWave(a, 'sine'); setWave(b, 'triangle');
      aMod.connect(aDepth); aDepth.connect(a.frequency);
      bMod.connect(bDepth); bDepth.connect(b.frequency);
      const aMix = gain(0.62), bMix = gain(0.34);
      a.connect(aMix); aMix.connect(low); b.connect(bMix); bMix.connect(low); low.connect(amp);
      const wash = noiseSource(), chop = gain(0.5), chopOsc = osc(34), chopDepth = gain(0.45), washMix = gain(0.1);
      sources.push(wash); nodes.push(wash);
      chopOsc.type = 'square';
      chopOsc.connect(chopDepth); chopDepth.connect(chop.gain);
      wash.connect(band); band.connect(chop); chop.connect(washMix); washMix.connect(amp);
      amp.connect(c.sfx);
      let stopped = false, pending = sources.length;
      for (const s of sources) {
        s.onended = () => { if (--pending === 0) for (const n of nodes) n.disconnect(); };
        s.start(now);
      }
      const handle = {
        set(p) {
          if (stopped || !p) return;
          const t = context.currentTime, revs = clamp(num(p.revs, 0), 0, 1.2), load = clamp(num(p.load, 0), 0, 1);
          const fire = 27 + revs * 118;
          const glide = (param, value, tau) => param.setTargetAtTime(value, t, tau);
          glide(a.frequency, fire, 0.06); glide(aMod.frequency, fire * 0.5, 0.06);
          glide(b.frequency, fire * 2.016, 0.06); glide(bMod.frequency, fire * 1.006, 0.06);
          glide(aDepth.gain, fire * (1.5 + load * 1.6), 0.08); glide(bDepth.gain, fire * (0.6 + load), 0.08);
          glide(low.frequency, 380 + revs * 1900 + load * 700, 0.09);
          glide(band.frequency, 220 + revs * 1300, 0.09);
          glide(chopOsc.frequency, fire, 0.06);
          glide(washMix.gain, 0.06 + load * 0.34, 0.1);
          glide(amp.gain, clamp(num(p.gain, 0.22), 0, 1), 0.05);
        },
        stop() {
          if (stopped) return;
          stopped = true;
          const t = context.currentTime;
          hush(amp.gain, t, 0.08);
          for (const s of sources) s.stop(t + 0.09);
          engines.splice(engines.indexOf(handle), 1);
        }
      };
      engines.push(handle);
      return handle;
    }

    function loop(buffer, o) {
      const c = output(), now = context.currentTime;
      const source = context.createBufferSource(), amp = context.createGain();
      source.buffer = buffer; source.loop = true;
      amp.gain.setValueAtTime(0, now);
      amp.gain.linearRampToValueAtTime(clamp(num(o && o.gain, 0.8), 0, 1.5), now + 0.04);
      source.connect(amp); amp.connect(c.music);
      source.onended = () => { source.disconnect(); amp.disconnect(); };
      source.start(now);
      let stopped = false;
      const handle = {
        fade(to, seconds) {
          if (stopped) return;
          const t = context.currentTime, value = amp.gain.value;
          amp.gain.cancelScheduledValues(t);
          amp.gain.setValueAtTime(value, t);
          amp.gain.linearRampToValueAtTime(clamp(num(to, 0), 0, 1.5), t + Math.max(0.01, num(seconds, 0.2)));
        },
        stop(seconds) {
          if (stopped) return;
          stopped = true;
          const t = context.currentTime, s = Math.max(0.02, num(seconds, 0.05));
          hush(amp.gain, t, s);
          source.stop(t + s + 0.01);
          loops.splice(loops.indexOf(handle), 1);
        }
      };
      loops.push(handle);
      return handle;
    }

    function duck(amount, seconds) {
      if (!chain) return;
      const g = chain.music.gain, t = context.currentTime, low = 1 - clamp(num(amount, 0.5), 0, 1);
      const value = g.value, hold = Math.max(0.05, num(seconds, 0.4));
      g.cancelScheduledValues(t);
      g.setValueAtTime(value, t);
      g.linearRampToValueAtTime(low, t + 0.04);
      g.setValueAtTime(low, t + hold);
      g.linearRampToValueAtTime(1, t + hold + 0.45);
    }

    function stop() {
      if (!chain) return;
      const now = context.currentTime, c = chain;
      chain = null;
      hush(c.master.gain, now, 0.025);
      const dying = [];
      for (const v of voices.splice(0)) { v.stolen = true; for (const s of v.sources) s.stop(now + 0.03); dying.push(v); }
      for (const e of engines.slice()) e.stop();
      for (const l of loops.slice()) l.stop(0.02);
      // The chain goes once the fade is over; a silent one-sample source tells us when, without timers.
      const last = context.createBufferSource();
      last.buffer = context.createBuffer(1, Math.ceil(context.sampleRate * 0.1), context.sampleRate);
      last.connect(c.master);
      last.onended = () => {
        for (const v of dying) release(v);
        last.disconnect();
        for (const key of Object.keys(c)) c[key].disconnect();
      };
      last.start(now);
    }

    return Object.freeze({ tone, noise, engine, loop, duck, stop, voices: () => live() + (engines.length ? ENGINE_VOICES : 0) });
  }

  root.SysWorldGameSynth = Object.freeze({ create, VOICES });
})(typeof window !== 'undefined' ? window : globalThis);
