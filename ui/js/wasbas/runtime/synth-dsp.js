// Web Audio signal graph shared by the live synth and MIDI players.
// Each rack keeps a single input. Replacing an insert leaves other tails intact.
(function (R) {
  'use strict';
  function gain(ctx, value) {
    const node = ctx.createGain();
    node.gain.value = value;
    return node;
  }

  const impulses = new WeakMap();
  function impulse(ctx) {
    if (!impulses.has(ctx)) {
      const room = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 2.4), ctx.sampleRate);
      for (let side = 0; side < 2; side++) {
        const samples = room.getChannelData(side);
        for (let i = 0; i < samples.length; i++) {
          samples[i] = (2 * Math.random() - 1) * Math.pow(1 - i / samples.length, 3.2);
        }
      }
      impulses.set(ctx, room);
    }
    return impulses.get(ctx);
  }

  function insert(ctx, kind, amount, rate) {
    const input = ctx.createGain(), output = ctx.createGain();
    const nodes = [input, output], sources = [];
    function track(node) {
      nodes.push(node);
      return node;
    }
    function modulate(param, hz, depth) {
      const osc = track(ctx.createOscillator());
      osc.frequency.value = hz;
      osc.connect(track(gain(ctx, depth))).connect(param);
      osc.start();
      sources.push(osc);
    }
    function mix(node, wet) {
      input.connect(track(gain(ctx, 1 - wet * 0.55))).connect(output);
      node.connect(track(gain(ctx, wet))).connect(output);
    }
    switch (kind) {
      case 'reverb': {
        const verb = track(ctx.createConvolver());
        verb.buffer = impulse(ctx);
        const pre = track(ctx.createDelay(1));
        pre.delayTime.value = Math.min(1, (rate || 18) / 1000);
        input.connect(pre).connect(verb);
        mix(verb, amount);
        break;
      }
      case 'delay':
      case 'chorus':
      case 'flanger': {
        const echo = track(ctx.createDelay(2));
        if (kind === 'delay') echo.delayTime.value = Math.max(0.005, Math.min(2, (rate || 320) / 1000));
        else {
          const chorus = kind === 'chorus';
          echo.delayTime.value = chorus ? 0.021 : 0.004;
          modulate(echo.delayTime, Math.min(20, rate || (chorus ? 0.85 : 0.24)), chorus ? 0.005 : 0.003);
        }
        input.connect(echo);
        if (kind !== 'chorus') echo.connect(track(gain(ctx, kind === 'delay' ? 0.43 : 0.57))).connect(echo);
        mix(echo, amount);
        break;
      }
      case 'phaser': {
        let last = input;
        for (const hz of [350, 690, 1250, 2370]) {
          const stage = track(ctx.createBiquadFilter());
          stage.type = 'allpass';
          stage.frequency.value = hz;
          modulate(stage.frequency, Math.min(20, rate || 0.32), hz * 0.86);
          last = last.connect(stage);
        }
        mix(last, amount);
        break;
      }
      case 'autopan': {
        const p = track(ctx.createStereoPanner());
        input.connect(p).connect(output);
        modulate(p.pan, Math.min(50, rate || 0.5), amount);
        break;
      }
      case 'tremolo':
      case 'ring': {
        const ring = kind === 'ring';
        const amp = track(gain(ctx, 1 - amount * (ring ? 1 : 0.5)));
        modulate(amp.gain, rate || (ring ? 82 : 5), amount * (ring ? 1 : 0.5));
        input.connect(amp).connect(output);
        break;
      }
      case 'drive':
      case 'crush': {
        const shape = track(ctx.createWaveShaper());
        const steps = 2 ** (12 - Math.round(10 * amount));
        const curve = new Float32Array(4097);
        for (let i = 0; i < curve.length; i++) {
          const x = i / 2048 - 1;
          curve[i] = kind === 'crush' ? Math.round(x * steps) / steps :
            Math.tanh(x * (1 + 20 * amount)) / (1 + 4 * amount);
        }
        shape.curve = curve;
        input.connect(shape).connect(output);
        break;
      }
      default: {
        const f = track(ctx.createBiquadFilter());
        f.type = kind;
        f.frequency.value = rate || 30 * 600 ** (kind === 'highpass' ? amount : 1 - amount);
        input.connect(f).connect(output);
      }
    }
    return { input, output, dispose() {
      for (const s of sources) s.stop();
      for (const n of nodes) n.disconnect();
    } };
  }

  function rack(ctx, input, output) {
    const fx = new Map();
    function route() {
      let last = input;
      for (const stage of fx.values()) {
        last.disconnect();
        last.connect(stage.input);
        last = stage.output;
      }
      last.disconnect();
      last.connect(output);
    }
    return {
      set(name, amount, rate) {
        const old = fx.get(name);
        if (old && old.amount === amount && old.rate === rate) return;
        old?.dispose();
        if (amount) fx.set(name, { ...insert(ctx, name, amount, rate), amount, rate });
        else fx.delete(name);
        route();
      },
      reset() {
        for (const stage of fx.values()) stage.dispose();
        fx.clear();
        route();
      },
    };
  }

  // Oscillator stacks: type, frequency ratio, relative amplitude, detune in cents.
  const stacks = {
    sine: [['sine', 1, 1]], triangle: [['triangle', 1, 1]],
    square: [['square', 1, 0.62]], saw: [['sawtooth', 1, 0.86]], noise: [['noise', 1, 0.72]],
    piano: [['triangle', 1, 0.84], ['sine', 2, 0.36, 2], ['sine', 3, 0.15, 5]],
    epiano: [['sine', 1, 0.95], ['sine', 2, 0.23], ['sine', 3.99, 0.1]],
    organ: [['sine', 1, 0.72], ['sine', 2, 0.38], ['sine', 3, 0.24], ['sine', 4, 0.12]],
    pluck: [['triangle', 1, 0.83], ['sawtooth', 2, 0.23], ['sine', 3, 0.22]],
    bell: [['sine', 1, 0.83], ['sine', 2.007, 0.35], ['sine', 3.51, 0.18], ['sine', 5.43, 0.1]],
    mallet: [['sine', 1, 1], ['sine', 4, 0.24], ['triangle', 2, 0.14]],
    bass: [['triangle', 0.5, 0.76], ['sawtooth', 1, 0.62], ['square', 1, 0.26, 5]],
    lead: [['square', 1, 0.47, -5], ['sawtooth', 1, 0.52, 5], ['triangle', 0.5, 0.45]],
    brass: [['sawtooth', 1, 0.55, -6], ['sawtooth', 1, 0.55, 6], ['sawtooth', 2, 0.23]],
    strings: [['sawtooth', 1, 0.49, -10], ['sawtooth', 1, 0.46, 9], ['sawtooth', 2, 0.29, 4]],
    pad: [['triangle', 1, 0.55, -7], ['sawtooth', 1, 0.38, 6], ['sine', 2, 0.34, 3], ['sine', 0.5, 0.38]],
    choir: [['triangle', 1, 0.65], ['sine', 2, 0.3, -7], ['sine', 3, 0.28, 8], ['sine', 5, 0.12]],
    flute: [['sine', 1, 0.92], ['triangle', 2, 0.12], ['noise', 1, 0.04]],
    glass: [['sine', 1, 0.7, -3], ['sine', 1, 0.51, 3], ['sine', 2.77, 0.2], ['sine', 4.13, 0.1]],
    kick: [['sine', 1, 2], ['triangle', 1.01, 0.4]], tom: [['sine', 1, 1.3], ['sine', 1.51, 0.5]],
    snare: [['noise', 1, 1.3], ['triangle', 1, 0.7]], clap: [['noise', 1, 1.4]],
    hat: [['noise', 1, 0.87]], cymbal: [['noise', 1, 0.85], ['square', 5.41, 0.08]],
  };
  // Attack/decay/sustain/release, cutoff and optional filter type.
  const contours = {
    piano: [4, 1200, 0.12, 340, 4800], epiano: [7, 780, 0.24, 420, 3500],
    organ: [9, 170, 0.81, 100, 5500], pluck: [2, 350, 0.02, 210, 3900],
    bell: [3, 1800, 0, 820, 8700], mallet: [2, 280, 0, 220, 5500],
    bass: [5, 210, 0.57, 110, 640], lead: [8, 200, 0.63, 180, 3700],
    brass: [46, 320, 0.6, 160, 2400], strings: [105, 350, 0.72, 540, 3000],
    pad: [210, 650, 0.75, 1200, 1700], choir: [140, 400, 0.74, 780, 1600],
    flute: [48, 180, 0.76, 230, 2800], glass: [8, 950, 0.18, 780, 7700],
    kick: [2, 330, 0, 75, 1900], tom: [2, 410, 0, 130, 1800],
    snare: [2, 210, 0, 80, 6500], clap: [3, 175, 0, 90, 1500, 'bandpass'],
    hat: [1, 78, 0, 40, 7500, 'highpass'], cymbal: [2, 770, 0, 250, 5000, 'highpass'],
  };
  const noises = new WeakMap();
  function source(ctx, type) {
    if (type !== 'noise') {
      const osc = ctx.createOscillator();
      osc.type = type;
      return osc;
    }
    if (!noises.has(ctx)) {
      const b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = b.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      noises.set(ctx, b);
    }
    const node = ctx.createBufferSource();
    node.buffer = noises.get(ctx);
    node.loop = true;
    return node;
  }

  function instrument(ctx, target, patch, key, velocity, pan, when, done) {
    const { name, envelope, filter } = patch;
    const [attack, decay, sustain, release] = envelope;
    const amp = gain(ctx, 0), balance = ctx.createStereoPanner(), mix = ctx.createGain();
    balance.pan.value = pan;
    const nodes = [mix, amp, balance], oscillators = [];
    if (filter[0] !== 'off') {
      const f = ctx.createBiquadFilter();
      f.type = filter[0];
      f.frequency.value = filter[1];
      f.Q.value = filter[2];
      mix.connect(f).connect(amp);
      nodes.push(f);
    } else mix.connect(amp);
    amp.connect(balance).connect(target);
    const peak = velocity * 0.23;
    const rise = when + Math.max(0.001, attack / 1000);
    const fall = rise + Math.max(0.001, decay / 1000);
    const level = amp.gain;
    level.setValueAtTime(0, when);
    level.linearRampToValueAtTime(peak, rise);
    level.linearRampToValueAtTime(peak * sustain, fall);
    const drum = ['kick', 'snare', 'tom', 'clap', 'hat', 'cymbal'].includes(name);
    const hz = 440 * 2 ** ((key - 69) / 12);
    for (const [type, ratio, amplitude, cents = 0] of stacks[name]) {
      const osc = source(ctx, type), part = gain(ctx, amplitude);
      if (osc.frequency) {
        const f = hz * ratio;
        const drop = name === 'kick' ? 3.6 : name === 'tom' ? 1.65 : name === 'snare' ? 1.35 : 1;
        osc.frequency.setValueAtTime(f * drop, when);
        if (drop > 1) osc.frequency.exponentialRampToValueAtTime(f, when + 0.053);
        osc.detune.value = cents;
      }
      if (!drum && ratio >= 2 && sustain < 0.4) {
        part.gain.setValueAtTime(amplitude, when);
        part.gain.exponentialRampToValueAtTime(0.001, when + 0.12 + decay / 2300);
      }
      osc.connect(part).connect(mix);
      osc.start(when);
      oscillators.push([osc, cents]);
      nodes.push(part, osc);
    }
    let dead = false;
    function cleanup() {
      if (dead) return;
      dead = true;
      for (const n of nodes) n.disconnect();
      done();
    }
    oscillators[0][0].onended = cleanup;
    return {
      drum,
      when,
      bend(cents, time) {
        for (const [osc, offset] of oscillators) if (osc.detune) osc.detune.setValueAtTime(cents + offset, time);
      },
      release(time) {
        if (dead) return;
        const t = Math.max(when, time);
        const value = t < rise ? (t - when) / (rise - when) :
          t < fall ? 1 - (1 - sustain) * (t - rise) / (fall - rise) : sustain;
        level.cancelScheduledValues(t);
        level.linearRampToValueAtTime(value * peak, t);
        const end = t + Math.max(0.005, release / 1000);
        level.linearRampToValueAtTime(0, end);
        for (const [osc] of oscillators) osc.stop(end + 0.002);
      },
      stop() {
        if (dead) return;
        for (const [osc] of oscillators) osc.stop();
        cleanup();
      },
    };
  }

  function patch(name) {
    const values = contours[name] || [5, 130, 0.7, 120, 12000];
    return { name, envelope: values.slice(0, 4), filter: [values[5] || 'lowpass', values[4], 0.7] };
  }
  R.synthDSP = { rack, instrument, patch };
})(globalThis.WasBasRuntime);
