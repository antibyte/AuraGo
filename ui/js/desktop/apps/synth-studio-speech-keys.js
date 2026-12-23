// SPDX-License-Identifier: MIT
// Synth Studio Retro Speech tab, keys part (plan 5): the two-octave test keyboard and the computer-key map.
// The map is the SID and Tracker layout: Z-M from 48, Q-P from 60 (plan 0 4k).
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.SynthStudioSpeechKeys = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  'use strict';
  const BASE = 48;
  const FIRST = 48;
  const LAST = 72;
  const ORDER = [
    'KeyZ', 'KeyS', 'KeyX', 'KeyD', 'KeyC', 'KeyV', 'KeyG', 'KeyB', 'KeyH', 'KeyN', 'KeyJ', 'KeyM',
    'KeyQ', 'Digit2', 'KeyW', 'Digit3', 'KeyE', 'KeyR', 'Digit5', 'KeyT', 'Digit6', 'KeyY', 'Digit7', 'KeyU',
    'KeyI', 'Digit9', 'KeyO', 'Digit0', 'KeyP'
  ];
  const CODES = {};
  ORDER.forEach((code, i) => { CODES[code] = i; });
  const KEY_CODES = {};
  ORDER.forEach((code, i) => { KEY_CODES[BASE + i] = code; });
  const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const BLACK = [false, true, false, true, false, false, true, false, true, false, true, false];

  function noteForCode(code) {
    return Object.prototype.hasOwnProperty.call(CODES, code) ? BASE + CODES[code] : null;
  }

  function isBlack(midi) {
    return BLACK[((midi % 12) + 12) % 12];
  }

  // MIDI 60 is C4.
  function noteName(midi) {
    return NAMES[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1);
  }

  function labelFor(midi) {
    const code = KEY_CODES[midi];
    return code ? code.replace(/^Key|^Digit/, '') : '';
  }

  // A7: the codes are physical keys, so the printed letters follow the real layout (navigator.keyboard.getLayoutMap()).
  // A key without an entry in the map keeps its label.
  function layoutLabel(map, code) {
    let v;
    try { v = map && typeof map.get === 'function' ? map.get(code) : undefined; } catch (_) { v = undefined; }
    return typeof v === 'string' && v.length > 0 && v.length <= 2 ? v.toUpperCase() : '';
  }

  function applyLayout(container, map) {
    if (!container || typeof container.querySelectorAll !== 'function') return;
    container.querySelectorAll('[data-rs-key]').forEach(b => {
      const midi = Number(b.dataset.rsKey), ch = layoutLabel(map, KEY_CODES[midi]);
      if (!ch) return;
      const span = b.querySelector('span');
      if (span) span.textContent = ch;
      b.title = noteName(midi) + ' (' + ch + ')';
    });
  }

  // True when a key press belongs to a text field (as in SID).
  function typing(t) {
    if (!t || !t.tagName) return false;
    if (t.isContentEditable) return true;
    const n = t.tagName;
    if (n === 'TEXTAREA' || n === 'SELECT') return true;
    if (n === 'INPUT') return ['range', 'checkbox', 'radio', 'button', 'submit'].indexOf((t.type || 'text').toLowerCase()) < 0;
    return false;
  }

  // The kit's piano: white keys share the width, a black key sits over the gap before the next white one.
  function keyboardMarkup(esc, label) {
    let whites = 0;
    for (let m = FIRST; m <= LAST; m++) if (!isBlack(m)) whites++;
    const unit = 100 / whites, pct = n => Math.round(n * 1000) / 1000 + '%';
    let out = '<div class="ss-piano-keys ss-rs-keys" data-rs-keys role="group" aria-label="' + esc(label('rs_keys')) + '">';
    for (let m = FIRST, w = 0; m <= LAST; m++) {
      const hint = labelFor(m), black = isBlack(m);
      const left = black ? (w - 0.3) * unit : w++ * unit;
      out += '<button type="button" class="ss-piano-key ss-rs-key' + (black ? ' is-black ss-bkey' : ' ss-wkey') + '" data-rs-key="' + m + '" data-pc="' + (m % 12) + '"'
        + ' style="left:' + pct(left) + ';width:' + pct(black ? 0.6 * unit : unit) + '"'
        + ' aria-label="' + esc(noteName(m)) + '" title="' + esc(noteName(m) + (hint ? ' (' + hint + ')' : '')) + '">'
        + '<span>' + esc(hint) + '</span></button>';
    }
    return out + '</div>';
  }

  return { BASE, FIRST, LAST, CODES, KEY_CODES, noteForCode, isBlack, noteName, labelFor, layoutLabel, applyLayout, typing, keyboardMarkup };
});
