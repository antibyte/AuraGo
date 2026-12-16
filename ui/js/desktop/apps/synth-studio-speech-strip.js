// SPDX-License-Identifier: MIT
// Synth Studio Retro Speech tab, strip part (plan 5): the syllable strip, the phonemes of a unit, phoneme
// validation and the inline [ ... ] write-back into the text (spec 10, item 4).
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.SynthStudioSpeechStrip = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  'use strict';
  const TEXT_MAX = 2000;
  const FALLBACK_PHONE = /^[A-Z]{1,2}[0-2]?$/;

  // One syllable as phones: onset, nucleus with its stress digit, coda.
  function syllableText(s) {
    const onset = Array.isArray(s.onset) ? s.onset : [];
    const coda = Array.isArray(s.coda) ? s.coda : [];
    const nucleus = String(s.nucleus || '') + (Number.isInteger(s.stress) ? String(s.stress) : '');
    return [...onset, nucleus, ...coda].filter(Boolean).join(' ');
  }

  // The editable phonemes of a unit: syllables joined by ' - ' (a forced break), or the raw phones of an error unit.
  function phonesText(unit) {
    const syllables = unit && Array.isArray(unit.syllables) ? unit.syllables : [];
    if (syllables.length && !(unit && unit.error)) return syllables.map(syllableText).join(' - ');
    return (unit && Array.isArray(unit.phones) ? unit.phones : []).join(' ');
  }

  // The strip: one button per sung unit, labelled with its word, holding its syllables. Errors are red.
  function markup(parsed, esc, label) {
    const units = parsed && Array.isArray(parsed.units) ? parsed.units : [];
    return units.map((u, i) => {
      const error = !!(u && u.error);
      const syllables = !error && Array.isArray(u.syllables) && u.syllables.length
        ? u.syllables.map(syllableText)
        : [(Array.isArray(u.phones) ? u.phones : []).join(' ')];
      const title = error ? label('rs_phone_error', { phone: (u.error.bad || []).join(' ') }) : label('rs_strip_edit', { word: u.text });
      return '<button type="button" class="ss-rs-unit' + (error ? ' is-error' : '') + '" data-rs-unit="' + i + '" title="' + esc(title) + '" aria-label="' + esc(u.text + ': ' + syllables.join(', ')) + '">'
        + '<span class="ss-rs-word">' + esc(u.text) + '</span><span class="ss-rs-syls">'
        + syllables.map(s => '<span class="ss-rs-syl">' + esc(s) + '</span>').join('') + '</span></button>';
    }).join('');
  }

  // The unit under a text offset (end inclusive), or -1.
  function unitAt(units, offset) {
    const list = Array.isArray(units) ? units : [];
    const at = Number(offset);
    for (let i = 0; i < list.length; i++) if (list[i] && at >= list[i].start && at <= list[i].end) return i;
    return -1;
  }

  // isPhone is SynthStudioSpeechText.isPhone when loaded. '-' is a forced syllable break.
  function validatePhones(input, isPhone) {
    const check = typeof isPhone === 'function' ? isPhone : (s => FALLBACK_PHONE.test(s));
    const tokens = String(input || '').replace(/[[\]]/g, ' ').trim().toUpperCase().split(/\s+/).filter(Boolean);
    const phones = tokens.filter(t => t !== '-');
    if (!phones.length) return { ok: false, phones: '', bad: ['-'] };
    const bad = phones.filter(t => !check(t));
    return { ok: bad.length === 0, phones: tokens.join(' '), bad };
  }

  // Replaces a unit with an inline group. Offsets inside an existing [ ... ] replace the whole group.
  // Returns null when the result would exceed 2000 characters.
  function replaceUnit(text, unit, phones) {
    const src = String(text ?? '');
    let start = Math.max(0, Math.min(src.length, Math.floor(Number(unit && unit.start) || 0)));
    let end = Math.max(start, Math.min(src.length, Math.floor(Number(unit && unit.end) || 0)));
    if (src[start] === '[') {
      if (src[end - 1] !== ']') { const close = src.indexOf(']', end); if (close >= 0) end = close + 1; }
    } else {
      let a = start - 1;
      while (a >= 0 && src[a] === ' ') a--;
      let b = end;
      while (b < src.length && src[b] === ' ') b++;
      if (a >= 0 && src[a] === '[' && src[b] === ']') { start = a; end = b + 1; }
    }
    const out = src.slice(0, start) + '[' + String(phones) + ']' + src.slice(end);
    return out.length > TEXT_MAX ? null : out;
  }

  return { TEXT_MAX, syllableText, phonesText, markup, unitAt, validatePhones, replaceUnit };
});
