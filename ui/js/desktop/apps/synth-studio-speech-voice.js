// SPDX-License-Identifier: MIT
// Synth Studio Retro Speech tab, voice part (plan 5): the voice normaliser (model rules of plan 0 4i),
// the chip cards and the five voice knobs.
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.SynthStudioSpeechVoice = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  'use strict';
  const CHIPS = ['ti99', 'sc01', 'al2'];
  const DEFAULTS = { chip: 'al2', speed: 1, glide: 0.03, vibratoDepth: 0.15, vibratoRate: 5.5, clock: 0 };
  const KNOBS = [
    { key: 'speed', label: 'rs_speed', min: 0.5, max: 2, step: 0.01 },
    { key: 'glide', label: 'rs_glide', min: 0, max: 0.5, step: 0.01 },
    { key: 'vibratoDepth', label: 'rs_vibrato_depth', min: 0, max: 1, step: 0.01 },
    { key: 'vibratoRate', label: 'rs_vibrato_rate', min: 1, max: 10, step: 0.1 },
    { key: 'clock', label: 'rs_clock', min: -12, max: 12, step: 1 }
  ];
  const TIMES = String.fromCodePoint(0xd7);
  // The printed part numbers of the three chips: proper names, never translated.
  const PARTS = { ti99: 'CD2501E', sc01: 'SC-01A', al2: 'SP0256A-AL2' };

  // The text presets of the Speech tab (the panel re-exports them). The label key is 'rs_preset_' + id with '-' replaced by '_'.
  const PRESETS = [
    { id: 'greeting', lang: 'en', text: 'Hello! I am a retro speech chip. Nice to meet you.' },
    { id: 'countdown', lang: 'en', text: 'Ten, nine, eight, seven, six, five, four, three, two, one. Lift off!' },
    { id: 'alphabet', lang: 'en', text: 'A B C D E F G H I J K L M N O P Q R S T U V W X Y Z' },
    { id: 'weather', lang: 'en', text: 'Good evening. Here is the weather report. Tomorrow will be sunny and warm, with a high of 24 degrees. At night, light rain from the west.' },
    { id: 'computer-de', lang: 'de', text: 'Ich bin ein Computer. Ich rechne schnell und spreche langsam. Mein Speicher hat 64 Kilobyte.' },
    { id: 'robot-de', lang: 'de', text: 'Hallo Mensch! Ich bin ein Roboter. Meine Stimme ist aus Strom gemacht. Ich singe für dich.' },
    { id: 'numbers', lang: 'en', text: '1, 2, 3, 4, 5. 12 and 42. 100. 1984 and 2026.' },
    { id: 'goodbye', lang: 'en', text: 'That is all for today. Thank you for listening. Goodbye, and see you soon!' }
  ];

  function num(value, min, max, fallback) {
    return typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
  }

  // Exactly the six model keys, clamped; clock is an integer.
  function normalizeVoice(voice) {
    const v = voice && typeof voice === 'object' ? voice : {};
    return {
      chip: CHIPS.includes(v.chip) ? v.chip : DEFAULTS.chip,
      speed: num(v.speed, 0.5, 2, DEFAULTS.speed),
      glide: num(v.glide, 0, 0.5, DEFAULTS.glide),
      vibratoDepth: num(v.vibratoDepth, 0, 1, DEFAULTS.vibratoDepth),
      vibratoRate: num(v.vibratoRate, 1, 10, DEFAULTS.vibratoRate),
      clock: Math.round(num(v.clock, -12, 12, DEFAULTS.clock)) || 0
    };
  }

  function format(key, value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return '';
    // Written like in the other views: the decimal sign of the interface language.
    const curves = globalThis.SynthStudioCurves;
    const text = (digits) => curves ? curves.format(digits === 1 ? 'q' : 'index', n) : n.toFixed(digits);
    if (key === 'speed') return text(2) + TIMES;
    if (key === 'glide') return text(2) + ' s';
    if (key === 'vibratoDepth') return text(2);
    if (key === 'vibratoRate') return text(1) + ' Hz';
    if (key === 'clock') { const r = Math.round(n) || 0; return r > 0 ? '+' + r : String(r); }
    return String(n);
  }

  // available: status().chips or null (null = all shown as available while the engine loads).
  function chipCards(esc, label, current, available) {
    return CHIPS.map(id => {
      const on = id === current, ok = !available || available[id] !== false, name = label('rs_chip_' + id);
      return '<button type="button" class="ss-key ss-rs-chip' + (on ? ' is-on' : '') + '" data-rs-chip-card="' + id + '" aria-pressed="' + on + '"'
        + (ok ? '' : ' disabled title="' + esc(label('rs_chip_unavailable', { chip: name })) + '"') + '>'
        + '<i class="ss-led ss-rs-led" aria-hidden="true"></i><span class="ss-rs-chip-art" aria-hidden="true"><span class="ss-rs-chip-part">' + PARTS[id] + '</span></span>'
        + '<span class="ss-rs-chip-text"><span class="ss-rs-chip-name">' + esc(name) + '</span><span class="ss-rs-chip-line">' + esc(label('rs_chip_' + id + '_line')) + '</span></span></button>';
    }).join('');
  }

  // Range inputs with data-ss-kind="knob" become dials through SynthStudioControls.observe on the app root.
  // Two groups: how the chip speaks and how its pitch wavers.
  function knobsMarkup(esc, label, voice) {
    const v = normalizeVoice(voice);
    const knob = k => '<label class="ss-rs-knob"><span class="ss-eng ss-rs-knob-label">' + esc(label(k.label)) + '</span>'
      + '<input type="range" data-ss-kind="knob" data-rs-knob="' + k.key + '" min="' + k.min + '" max="' + k.max + '" step="' + k.step + '" value="' + v[k.key] + '" data-ss-default="' + DEFAULTS[k.key] + '" aria-label="' + esc(label(k.label)) + '">'
      + '<output class="ss-val ss-rs-knob-value" data-rs-knob-value="' + k.key + '">' + esc(format(k.key, v[k.key])) + '</output></label>';
    const group = (title, keys) => '<div class="ss-rs-group" role="group" aria-label="' + esc(label(title)) + '"><h4 class="ss-rs-label">' + esc(label(title)) + '</h4>'
      + '<div class="ss-rs-group-knobs">' + KNOBS.filter(k => keys.indexOf(k.key) >= 0).map(knob).join('') + '</div></div>';
    return group('rs_group_voice', ['speed', 'glide', 'clock']) + group('rs_group_vibrato', ['vibratoDepth', 'vibratoRate']);
  }

  return { CHIPS, DEFAULTS, KNOBS, PARTS, PRESETS, normalizeVoice, format, chipCards, knobsMarkup };
});
