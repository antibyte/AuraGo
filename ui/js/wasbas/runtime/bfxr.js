// Current bfxr.net single-sound JSON and compact Bfxr links. Read only the
// numeric controls of the selected synth, never arbitrary object properties.
(function (R) {
  'use strict';
  const schema = {
    attackTime: [0, 0, 1],
    bitCrush: [0, 0, 1],
    bitCrushSweep: [0, -1, 1],
    compressionAmount: [0, 0, 1],
    decayTime: [0.4, 0.03, 1],
    dutySweep: [0, -1, 1],
    flangerOffset: [0, -1, 1],
    flangerSweep: [0, -1, 1],
    frequency_acceleration: [0, -1, 1],
    frequency_slide: [0, -0.5, 0.5],
    frequency_start: [0.3, 0, 1],
    hpFilterCutoff: [0, 0, 1],
    hpFilterCutoffSweep: [0, -1, 1],
    lpFilterCutoff: [1, 0.01, 1],
    lpFilterCutoffSweep: [0, -1, 1],
    lpFilterResonance: [0, 0, 1],
    masterVolume: [0.5, 0, 1],
    min_frequency_relative_to_starting_frequency: [0, 0, 0.99],
    overtoneFalloff: [0, 0, 1],
    overtones: [0, 0, 1],
    pitch_jump_2_amount: [0, -1, 1],
    pitch_jump_amount: [0, -1, 1],
    pitch_jump_onset2_percent: [0, 0, 1],
    pitch_jump_onset_percent: [0, 0, 1],
    pitch_jump_repeat_speed: [0, 0, 1],
    repeatSpeed: [0, 0, 1],
    squareDuty: [0, 0, 0.99],
    sustainPunch: [0, 0, 1],
    sustainTime: [0.3, 0, 1],
    vibratoDepth: [0, 0, 1],
    vibratoSpeed: [0, 0, 1],
    waveType: [0, 0, 11],
  };
  const presets = {
    coin: { waveType: 4, frequency_start: 0.57, sustainTime: 0.09, decayTime: 0.26, pitch_jump_amount: 0.39, pitch_jump_onset_percent: 0.25, sustainPunch: 0.5 },
    jump: { frequency_start: 0.28, frequency_slide: 0.29, squareDuty: 0.37, sustainTime: 0.16, decayTime: 0.2, lpFilterCutoff: 0.55 },
    powerup: { waveType: 1, frequency_start: 0.23, frequency_slide: 0.24, repeatSpeed: 0.69, sustainTime: 0.33, decayTime: 0.37, flangerOffset: 0.21 },
    laser: { waveType: 1, frequency_start: 0.54, frequency_slide: -0.36, sustainTime: 0.09, decayTime: 0.26, hpFilterCutoff: 0.12 },
    boom: { waveType: 3, frequency_start: 0.18, frequency_slide: -0.21, sustainPunch: 0.72, sustainTime: 0.24, decayTime: 0.53, lpFilterCutoff: 0.39, lpFilterCutoffSweep: -0.25 },
    hurt: { waveType: 9, frequency_start: 0.34, frequency_slide: -0.24, sustainTime: 0.12, decayTime: 0.31, bitCrush: 0.12 },
    select: { waveType: 2, frequency_start: 0.42, sustainTime: 0.07, decayTime: 0.12, pitch_jump_amount: 0.3, pitch_jump_onset_percent: 0.4 },
    drop: { waveType: 2, frequency_start: 0.25, frequency_slide: 0.36, sustainTime: 0.07, decayTime: 0.2, flangerSweep: 0.08 },
    spark: { waveType: 7, frequency_start: 0.64, frequency_slide: 0.15, sustainTime: 0.08, decayTime: 0.24, vibratoSpeed: 0.61, vibratoDepth: 0.21 },
    bounce: { waveType: 4, frequency_start: 0.19, frequency_slide: 0.4, sustainTime: 0.08, decayTime: 0.15, lpFilterCutoff: 0.57 },
    warp: { waveType: 5, frequency_start: 0.16, frequency_slide: 0.17, sustainTime: 0.39, decayTime: 0.43, flangerOffset: 0.36, flangerSweep: -0.32 },
    chime: { waveType: 2, frequency_start: 0.43, sustainTime: 0.11, decayTime: 0.5, overtones: 0.3, overtoneFalloff: 0.61, vibratoDepth: 0.03, vibratoSpeed: 0.25 },
  };
  function parse(bytes) {
    if (!bytes.byteLength || bytes.byteLength > 65536) throw new Error('Bfxr size');
    let text = new TextDecoder('utf-8', { fatal: true }).decode(bytes).trim();
    if (/^https?:\/\/(www\.)?bfxr\.net\//i.test(text)) text = new URL(text).searchParams.get('sfx') || '';
    if (text.startsWith('Bfxr~')) {
      const fields = text.split('~').slice(2);
      const keys = Object.keys(schema).sort();
      if (fields.length !== keys.length || fields.some(v => !v.trim())) throw new Error('Bfxr link');
      return Object.fromEntries(keys.map((k, i) => [k, Number(fields[i])]));
    }
    const data = JSON.parse(text);
    if (data.synth_type && data.synth_type !== 'Bfxr') throw new Error('Bfxr synth');
    const params = data.params ?? data;
    if (!params || !Object.keys(schema).some(k => Object.hasOwn(params, k))) throw new Error('Bfxr parameters');
    return params;
  }
  function samples(input) {
    const params = {};
    for (const [k, [fallback, min, max]] of Object.entries(schema)) {
      const v = Object.hasOwn(input, k) ? input[k] : fallback;
      if (!Number.isFinite(v) || v < min || v > max || (k === 'waveType' && !Number.isInteger(v))) throw new Error('Bfxr range');
      params[k] = v;
    }
    const dsp = new WasBasBfxr(params, { param_min: k => schema[k][1], param_max: k => schema[k][2] });
    dsp.generate_sound();
    if (!dsp.buffer.length || !dsp.buffer.every(Number.isFinite)) throw new Error('Invalid Bfxr signal');
    return dsp.buffer;
  }
  function render(ctx, input) {
    const pcm = samples(input);
    const out = ctx.createBuffer(1, pcm.length, 44100);
    out.copyToChannel(pcm, 0);
    return out;
  }
  R.bfxr = { parse, samples, presets };
  R.modules.bfxr = function (host, opts) {
    host.imports.wb_bfxr = {};
    const def = (name, sig, fn) => R.defineImport(host, 'wb_bfxr', name, sig, fn);
    const cache = new Map();
    def('load_bfxr', 'st', host.snd.loader('bfxr', (bytes, ctx) => render(ctx, parse(bytes))));
    def('bfxr', 'st', (name, stmt) => {
      const k = name.trim().toLowerCase();
      if (!Object.hasOwn(presets, k)) throw new R.WasBasRuntimeError(5, stmt);
      if (opts.audioDevice && !cache.has(k)) cache.set(k, render(opts.audioDevice.graph().ctx, presets[k]));
      return host.snd.addSound(cache.get(k));
    });
  };
})(globalThis.WasBasRuntime);
