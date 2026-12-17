// SPDX-License-Identifier: MIT
// measure.mjs - Retro Speech engine measurements (plan 0 contract 4m: D4 leads, sc01 lag, D6/P29 gain tables, P27 native
// durations) and the render and analysis helpers that scripts/test-synth-studio-speech.mjs shares.
//   node tools/speech-wasm/measure.mjs            measure and print, with the lead gate of plan 0 section 7.1
//   node tools/speech-wasm/measure.mjs --write    also write tools/speech-wasm/measurements.json and the MEASURED block of synth-studio-speech-chips.js
//   node tools/speech-wasm/measure.mjs --check    exit 1 unless the measurements equal measurements.json and the MEASURED block
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const VENDOR = path.join(ROOT, 'ui', 'js', 'vendor', 'speech');
export const MEASUREMENTS = path.join(ROOT, 'tools', 'speech-wasm', 'measurements.json');
export const RATE = 44100;
export const CHIPS = Object.freeze(['ti99', 'sc01', 'al2']);
export const AL2 = Object.freeze({ PA1: 0, PA4: 3, EH: 7, AA: 24, HH1: 27, LL: 45, OW: 53 });
export const SC01 = Object.freeze({ EH1: 2, PA0: 3, SH: 17, AH1: 21, L: 24, H: 27, F: 29, S: 31, O: 38, U1: 55, STOP: 63 });
export const TI99_VOWEL = Object.freeze([10, 0, 40, 16, 16, 8, 8, 8, 8, 8, 4, 4, 4]);
export const LEAD_F0 = Object.freeze([55, 110, 440]);
export const LEAD_TIMES = Object.freeze(Array.from({ length: 8 }, (_, k) => 4410 + k * 1379));
export const LEAD_CLOCKS = Object.freeze(Array.from({ length: 25 }, (_, k) => k - 12));   // every clock step -12..12
const FULL_CLOCKS = Object.freeze([-12, 12]);   // the end points use every event time; the steps in between use two (0 and 4410)
// sc01 lead grid (controller decision 2026-12-15): every semitone 440 * 2^(n/12), n = -36..10 (47 points, 55..784 Hz).
export const SC01_GRID = Object.freeze(Array.from({ length: 47 }, (_, k) => 440 * Math.pow(2, (k - 36) / 12)));
export const SC01_GRID_CLOCK = Object.freeze(SC01_GRID.filter((_, k) => k % 3 === 0));   // clocks other than 0: every third semitone
export const SC01_TIMES_CLOCK = Object.freeze([0, LEAD_TIMES[0], LEAD_TIMES[3]]);       // and three event times (0 = a start at sample 0)
export const SC01_TIMES_STEP = Object.freeze([0, LEAD_TIMES[0]]);                       // the steps between the end points
export const REST_MS = Object.freeze([60, 100, 200, 400]);                               // sc01 "after a rest" check
export const REST_F0 = Object.freeze([55, 110, 440]);
export const REST_FIRST = Object.freeze({ o: 38, eh1: 2 });                              // utterance 1 before the rest
// Gain grid (plan 3, Task 2, gain decision 2026-12-15): every semitone 440 * 2^(n/12), n = -42..15 (38.9..1046.5 Hz, 58 points),
// so the grid covers every chip range (40..1000 Hz) and holds 110 Hz exactly. All chips share it; a chip is measured at every
// point, also outside its own range (as plan 1 did), so the table has a value for every point.
export const GAIN_F0 = Object.freeze(Array.from({ length: 58 }, (_, k) => Math.round(440 * Math.pow(2, (k - 42) / 12) * 1e4) / 1e4));
// The vowels whose mean level makes the gain table: front, open, back, rounded, central, r-coloured (8 per chip).
export const GAIN_VOWELS = Object.freeze({
  al2: Object.freeze({ IY: 19, EH: 7, AE: 26, AA: 24, AO: 23, UW2: 31, AX: 15, ER1: 51 }),
  sc01: Object.freeze({ E: 44, EH1: 2, AE: 46, AH1: 21, AW: 61, OO: 23, UH: 51, ER: 58 }),
  ti99: Object.freeze(['IY', 'EH', 'AE', 'AA', 'AO', 'UW', 'AH', 'ER'])
});
export const SPREAD_LIMIT = 88;       // output samples (2 ms), plan 0 section 7.1
export const SC01_REST_ERROR_LIMIT = 176;
export const SC01_ERROR_LIMIT = 176;  // sc01: largest error from the midpoint at clock 0 (4 ms); scales with 2^(-clock/12)
const SUSTAIN = [0.2, 0.7];           // seconds after the event
const ONSET_WINDOW = 88;              // 2 ms
const ONSET_DB = -20;
const DUR_FRAMES = RATE;              // one second per allophone
const WINDOW = 8192;                  // f0 analysis window

function loadUmd(rel) {
  const mod = { exports: {} };
  new Function('module', 'exports', fs.readFileSync(path.join(ROOT, rel), 'utf8'))(mod, mod.exports);
  return mod.exports;
}

export const Abi = loadUmd('ui/js/desktop/apps/synth-studio-speech-abi.js');
const Ti99 = loadUmd('ui/js/desktop/apps/synth-studio-speech-ti99.js');
const EV = Abi.EV;

export const loadEngine = () => Abi.instantiateSync(fs.readFileSync(path.join(VENDOR, 'speech.wasm')));
export const loadRoms = () => ({
  sc01: fs.readFileSync(path.join(VENDOR, 'roms', 'sc01a.bin')),
  al2: fs.readFileSync(path.join(VENDOR, 'roms', 'sp0256a-al2.bin'))
});

const at = (t, seconds) => t + Math.round(seconds * RATE);
const round2 = (v) => (Math.round(v * 100) / 100) || 0;
const int = (v) => Math.round(v) || 0;

// One voice in the Worker's order: create, ROM, clock, events, render, destroy.
export function renderVoice(eng, roms, chip, events, frames, clock = 0) {
  const h = eng.create(chip);
  try {
    if (chip !== 'ti99') eng.loadRom(h, roms[chip]);
    if (clock) eng.setClock(h, clock);
    eng.play(h, events);
    const x = eng.render(h, frames);
    return { x, busy: eng.get(h, Abi.GET.BUSY_SAMPLES), native: eng.get(h, Abi.GET.NATIVE_SAMPLES), idle: eng.get(h, Abi.GET.BUSY) === 0 };
  } finally {
    eng.destroy(h);
  }
}

// A sustained vowel-only utterance whose first phone or frame is at output sample t (plan 0 4m: AA, AH1, the ti99 frame).
export function vowelEvents(chip, f0, t) {
  const ev = [{ time: 0, kind: EV.F0, value: f0 }];
  if (chip === 'al2') {
    for (let i = 0; i < 32; i++) ev.push({ time: t, kind: EV.PHONE, code: AL2.AA });
  } else if (chip === 'sc01') {
    ev.push({ time: t, kind: EV.PHONE, code: SC01.AH1 });
    for (let i = 0; i < 7; i++) ev.push({ time: t, kind: EV.PHONE_WAIT, code: SC01.AH1 });
  } else {
    for (let i = 0; i < 96; i++) ev.push({ time: t, kind: EV.FRAME, p: TI99_VOWEL });
    ev.push({ time: t, kind: EV.STOP });
  }
  return ev;
}

// A sustained single vowel for the gain grid: AL2 and SC-01 by allophone code, ti99 by the allophone's own table frame
// (built for f0, the folded pitch that the score passes at clock 0; the F0 event sets the pitch itself).
export function gainEvents(chip, vowel, f0, t, model) {
  const ev = [{ time: 0, kind: EV.F0, value: f0 }];
  if (chip === 'al2') {
    for (let i = 0; i < 32; i++) ev.push({ time: t, kind: EV.PHONE, code: GAIN_VOWELS.al2[vowel] });
  } else if (chip === 'sc01') {
    ev.push({ time: t, kind: EV.PHONE, code: GAIN_VOWELS.sc01[vowel] });
    for (let i = 0; i < 7; i++) ev.push({ time: t, kind: EV.PHONE_WAIT, code: GAIN_VOWELS.sc01[vowel] });
  } else {
    const frame = Ti99.frames(model, [{ phone: vowel, ms: 25, voiced: true, hz: f0 }], { clock: 0 })[0];
    for (let i = 0; i < 96; i++) ev.push({ time: t, kind: EV.FRAME, p: frame });
    ev.push({ time: t, kind: EV.STOP });
  }
  return ev;
}

// Levels in dB per chip, vowel and gain grid point: { chip: { vowels: [names], db: [[per f0]] } }.
export function gainLevels(eng, roms) {
  const T = LEAD_TIMES[0];
  const model = Ti99.prepare(JSON.parse(fs.readFileSync(path.join(VENDOR, 'ti99-phones.json'), 'utf8')), eng.tables());
  const out = {};
  for (const chip of CHIPS) {
    const vowels = Array.isArray(GAIN_VOWELS[chip]) ? GAIN_VOWELS[chip] : Object.keys(GAIN_VOWELS[chip]);
    out[chip] = { vowels, db: vowels.map((v) => GAIN_F0.map((f0) => levelDb(dcBlocked(renderVoice(eng, roms, chip, gainEvents(chip, v, f0, T, model), at(T, SUSTAIN[1]) + 64).x), at(T, SUSTAIN[0]), at(T, SUSTAIN[1])))) };
  }
  return out;
}

// The gain table is the mean level in dB over the vowels, as the difference from the mean at 110 Hz.
export function gainTable(levels) {
  const refAt = GAIN_F0.indexOf(110);
  const table = {};
  for (const chip of CHIPS) {
    const mean = GAIN_F0.map((_, i) => levels[chip].db.reduce((a, row) => a + row[i], 0) / levels[chip].db.length);
    table[chip] = mean.map((v) => round2(mean[refAt] - v));
  }
  return table;
}

// The sc01 lag fixture: a running utterance holds PA0, then the vowel is written at t.
export function lagEvents(f0, t) {
  const ev = [{ time: 0, kind: EV.F0, value: f0 }, { time: 0, kind: EV.PHONE, code: SC01.PA0 }, { time: t, kind: EV.PHONE, code: SC01.AH1 }];
  for (let i = 0; i < 7; i++) ev.push({ time: t, kind: EV.PHONE_WAIT, code: SC01.AH1 });
  return ev;
}

export function rms(x, a = 0, b = x.length) {
  let s = 0;
  for (let i = a; i < b; i++) s += x[i] * x[i];
  return Math.sqrt(s / Math.max(1, b - a));
}

export const levelDb = (x, a, b) => 20 * Math.log10(rms(x, a, b) + 1e-12);

// (amended 2026-12-16) The Worker removes the DC offset of every render (one-pole 20 Hz high-pass, as dcBlock in the Worker).
// The gain levels are measured on that output, so a chip's DC offset does not count as level. Returns a new array.
export function dcBlocked(x) {
  const r = 1 - 2 * Math.PI * 20 / RATE;
  const y = new Float32Array(x.length);
  let x1 = 0, y1 = 0;
  for (let i = 0; i < x.length; i++) { const v = x[i]; y1 = v - x1 + r * y1; x1 = v; y[i] = y1; }
  return y;
}

export function median(list) {
  const s = list.slice().sort((p, q) => p - q);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// f0 by normalised autocorrelation on x[a..b) (the probe's rs.mjs): the smallest-lag local maximum within 85% of
// the best peak, with parabolic interpolation. Returns { f0, r }.
export function f0acf(x, a, b, fmin = 25, fmax = 1500, rate = RATE) {
  const seg = x.subarray(a, b);
  const n = seg.length;
  let mean = 0;
  for (const v of seg) mean += v;
  mean /= n;
  const s = Float64Array.from(seg, (v) => v - mean);
  const minLag = Math.floor(rate / fmax), maxLag = Math.min(Math.ceil(rate / fmin), Math.floor(n / 2));
  const r = new Float64Array(maxLag + 2);
  const m = n - maxLag - 1;
  let e0 = 0;
  for (let i = 0; i < m; i++) e0 += s[i] * s[i];
  for (let lag = minLag - 1; lag <= maxLag + 1; lag++) {
    let acc = 0, e1 = 0;
    for (let i = 0; i < m; i++) { acc += s[i] * s[i + lag]; e1 += s[i + lag] * s[i + lag]; }
    r[lag] = acc / Math.sqrt(e0 * e1 + 1e-30);
  }
  let best = -1;
  for (let l = minLag; l <= maxLag; l++) if (r[l] > best) best = r[l];
  let lag = -1;
  for (let l = minLag; l <= maxLag; l++) {
    if (r[l] >= 0.85 * best && r[l] >= r[l - 1] && r[l] >= r[l + 1]) { lag = l; break; }
  }
  if (lag < 0) return { f0: 0, r: 0 };
  const y0 = r[lag - 1], y1 = r[lag], y2 = r[lag + 1];
  const den = y0 - 2 * y1 + y2;
  const d = den !== 0 ? 0.5 * (y0 - y2) / den : 0;
  return { f0: rate / (lag + d), r: y1 };
}

// The first output sample i >= from whose centred 2 ms RMS reaches thr. Sample i is the centre of the 88-sample
// window x[i-44 .. i+43], the same window as plan 3's onsetOf (the earlier trailing window read about 1 ms late).
// Samples before from are real samples, not zero. Returns -1 if none.
export function onset(x, from, thr) {
  const half = ONSET_WINDOW / 2;
  const need = thr * thr * ONSET_WINDOW;
  const cum = new Float64Array(x.length + 1);
  for (let i = 0; i < x.length; i++) cum[i + 1] = cum[i] + x[i] * x[i];
  for (let i = Math.max(half, from); i < x.length - half; i++) {
    if (cum[i + half] - cum[i - half] >= need) return i;
  }
  return -1;
}

// Onset minus event time, in output samples: the onset is where the centred 2 ms RMS reaches -20 dB of the RMS
// 200-700 ms after the event.
export function leadAt(eng, roms, chip, events, t, clock = 0) {
  const r = renderVoice(eng, roms, chip, events, at(t, SUSTAIN[1]) + 64, clock);
  const thr = rms(r.x, at(t, SUSTAIN[0]), at(t, SUSTAIN[1])) * Math.pow(10, ONSET_DB / 20);
  const o = thr > 0 ? onset(r.x, t - 441, thr) : -1;
  if (o < 0) throw new Error('no onset: ' + chip + ' at ' + t + ', clock ' + clock);
  return o - t;
}

// The measured f0 of the sustained vowel at a target f0 (0 = native), at clock 0.
export function pitchOf(eng, roms, chip, f0) {
  const t = LEAD_TIMES[0], a = at(t, SUSTAIN[0]);
  return f0acf(renderVoice(eng, roms, chip, vowelEvents(chip, f0, t), a + WINDOW + 64).x, a, a + WINDOW).f0;
}

// sc01 native pitch and the chip formula: f0 = cclock / period, with the period read from the chip.
export function sc01Native(eng, roms) {
  const t = LEAD_TIMES[0], a = at(t, SUSTAIN[0]), b = a + WINDOW;
  const h = eng.create('sc01');
  try {
    eng.loadRom(h, roms.sc01);
    eng.play(h, vowelEvents('sc01', 0, t));
    const x = new Float32Array(b + 64);
    x.set(eng.render(h, a), 0);
    const period = eng.get(h, Abi.GET.NATIVE_PERIOD);
    x.set(eng.render(h, b + 64 - a), a);
    return { f0: f0acf(x, a, b).f0, formulaHz: period > 0 ? 20000 / period : 0 };
  } finally {
    eng.destroy(h);
  }
}

// sc01 after a rest: utterance 1 (first phone code, f0 110) and its STOP, then AH1 as a new utterance after the STOP has
// finished. The end of the STOP is found in steps of 441 samples (10 ms), so the rest is restMs to restMs + 10 ms.
// Returns the lead of the second vowel at f0, in output samples.
export function restLead(eng, roms, firstCode, f0, restMs) {
  const first = [{ time: 0, kind: EV.F0, value: 110 }, { time: 0, kind: EV.PHONE, code: firstCode }, { time: 0, kind: EV.STOP }];
  const h = eng.create('sc01');
  let end = 0;
  try {
    eng.loadRom(h, roms.sc01);
    eng.play(h, first);
    while (end < 3 * RATE) {
      eng.render(h, 441);
      end += 441;
      if (eng.get(h, Abi.GET.BUSY) === 0) break;
    }
  } finally {
    eng.destroy(h);
  }
  if (end >= 3 * RATE) throw new Error('sc01 utterance 1 never went idle');
  const t = end + Math.round(restMs / 1000 * RATE);
  const ev = first.concat([{ time: t - 1, kind: EV.F0, value: f0 }], vowelEvents('sc01', f0, t).slice(1));
  return leadAt(eng, roms, 'sc01', ev, t);
}

export function measureAll(eng, roms, extra) {
  const m = {
    schema: 1, engineVersion: Abi.ENGINE_VERSION, leadSamples: {}, leadSpreadSamples: {}, leadByClock: {}, leadErrorSamples: {},
    leadErrorByClockSamples: { sc01: {} }, leadRestSamples: {}, lagSamples: {}, lagSpreadSamples: {},
    gain: { f0: GAIN_F0.slice() }, durMs: {}, native: {}, vowel: { al2: AL2.AA, sc01: SC01.AH1, ti99: TI99_VOWEL.slice() }
  };
  for (const chip of CHIPS) {
    const leads = [];
    if (chip === 'sc01') {
      for (const f0 of SC01_GRID) for (const t of [0, ...LEAD_TIMES]) leads.push(leadAt(eng, roms, chip, vowelEvents(chip, f0, t), t));
      m.leadSamples[chip] = int((Math.min(...leads) + Math.max(...leads)) / 2);
      for (const [name, code] of Object.entries(REST_FIRST)) {
        m.leadRestSamples[name] = [];
        for (const f0 of REST_F0) for (const ms of REST_MS) m.leadRestSamples[name].push(restLead(eng, roms, code, f0, ms));
      }
    } else {
      for (const f0 of LEAD_F0) for (const t of (chip === 'ti99' ? [0, ...LEAD_TIMES] : LEAD_TIMES)) leads.push(leadAt(eng, roms, chip, vowelEvents(chip, f0, t), t));
      m.leadSamples[chip] = int(median(leads));
    }
    m.leadSpreadSamples[chip] = Math.max(...leads) - Math.min(...leads);
    const restAll = chip === 'sc01' ? Object.values(m.leadRestSamples).flat() : [];
    m.leadErrorSamples[chip] = Math.max(...leads.concat(restAll).map((v) => Math.abs(v - m.leadSamples[chip])));
    m.leadByClock[chip] = {};
    for (const clock of LEAD_CLOCKS) {
      const key = String(clock);
      const full = FULL_CLOCKS.includes(clock);
      if (clock === 0) {
        m.leadByClock[chip][key] = m.leadSamples[chip];
        if (chip === 'sc01') m.leadErrorByClockSamples.sc01[key] = m.leadErrorSamples.sc01;
      } else if (chip === 'sc01') {
        const vals = [];
        for (const f0 of SC01_GRID_CLOCK) for (const t of (full ? SC01_TIMES_CLOCK : SC01_TIMES_STEP)) vals.push(leadAt(eng, roms, chip, vowelEvents(chip, f0, t), t, clock));
        const mid = int((Math.min(...vals) + Math.max(...vals)) / 2);
        m.leadByClock[chip][key] = mid;
        m.leadErrorByClockSamples.sc01[key] = Math.max(...vals.map((v) => Math.abs(v - mid)));
      } else {
        const times = full ? (chip === 'ti99' ? [0, ...LEAD_TIMES] : LEAD_TIMES) : (chip === 'ti99' ? [0, LEAD_TIMES[0]] : [LEAD_TIMES[0], LEAD_TIMES[1]]);
        m.leadByClock[chip][key] = int(median(times.map((t) => leadAt(eng, roms, chip, vowelEvents(chip, 110, t), t, clock))));
      }
    }
  }
  const lags = [];
  for (const f0 of LEAD_F0) for (const t of LEAD_TIMES) lags.push(leadAt(eng, roms, 'sc01', lagEvents(f0, t), t));
  m.lagSamples.sc01 = int(median(lags));
  const lagWide = lags.slice();
  for (const f0 of SC01_GRID_CLOCK) if (!LEAD_F0.includes(f0)) for (const t of LEAD_TIMES) lagWide.push(leadAt(eng, roms, 'sc01', lagEvents(f0, t), t));
  m.lagSpreadSamples.sc01 = Math.max(...lagWide) - Math.min(...lagWide);
  const levels = gainLevels(eng, roms);
  if (extra) extra.gainLevels = levels;
  Object.assign(m.gain, gainTable(levels));
  for (const chip of ['al2', 'sc01']) {
    const rate = Abi.nativeRate(chip, 0);
    m.durMs[chip] = [];
    for (let code = 0; code < 64; code++) {
      const r = renderVoice(eng, roms, chip, [{ time: 0, kind: EV.PHONE, code }], DUR_FRAMES);
      if (!r.idle) throw new Error(chip + ' allophone ' + code + ' still busy after ' + DUR_FRAMES + ' samples');
      m.durMs[chip].push(round2(r.busy / rate * 1000));
    }
  }
  const sc = sc01Native(eng, roms);
  m.native.al2Hz = round2(pitchOf(eng, roms, 'al2', 0));
  m.native.ti99Idx40Hz = round2(pitchOf(eng, roms, 'ti99', 0));
  m.native.sc01Formula = sc.formulaHz > 0 && Math.abs(sc.f0 / sc.formulaHz - 1) <= 0.01;
  return m;
}

// D6 report: with the table applied, the mean over the vowels is flat by construction at every grid point; what is left is
// each single vowel against its own 110 Hz level, and the mean at semitones between grid points (linear in log f0).
const CHIP_RANGE = { ti99: [40, 800], sc01: [50, 800], al2: [40, 1000] };
// Regression guard (controller decision 2026-12-16): a single vowel stays within this many dB of its own 110 Hz level over the chip's range.
export const GAIN_VOWEL_LIMIT = Object.freeze({ al2: 3, ti99: 8, sc01: 19 });   // measured on the DC-blocked output: ti99 7.2 (with the pitch-dependent energy of the TI-99 model, 2026-12-17), sc01 18.3 dB
export function gainReport(levels, gain) {
  const refAt = GAIN_F0.indexOf(110);
  const lines = [];
  let ok = true;
  for (const chip of CHIPS) {
    const [lo, hi] = CHIP_RANGE[chip];
    let worstV = { dev: 0 }, worstMean = { dev: 0 };
    levels[chip].db.forEach((row, vi) => GAIN_F0.forEach((f0, i) => {
      if (f0 < lo * 0.99 || f0 > hi * 1.01) return;
      const dev = row[i] + gain[chip][i] - row[refAt];
      if (Math.abs(dev) > Math.abs(worstV.dev)) worstV = { dev, vowel: levels[chip].vowels[vi], f0 };
      const mean = levels[chip].db.reduce((a, r) => a + r[i], 0) / levels[chip].db.length;
      const md = mean + gain[chip][i] - levels[chip].db.reduce((a, r) => a + r[refAt], 0) / levels[chip].db.length;
      if (Math.abs(md) > Math.abs(worstMean.dev)) worstMean = { dev: md, f0 };
    }));
    if (Math.abs(worstV.dev) > GAIN_VOWEL_LIMIT[chip]) { ok = false; lines.push('GAIN GUARD FAILS ' + chip + ': a single vowel is ' + worstV.dev.toFixed(2) + ' dB off (limit ' + GAIN_VOWEL_LIMIT[chip] + ' dB)'); }
    lines.push('D6 ' + chip + ' (' + lo + '..' + hi + ' Hz, vowels ' + levels[chip].vowels.join(' ') + '): worst mean ' + worstMean.dev.toFixed(2) + ' dB at ' + (worstMean.f0 || 0) + ' Hz; worst single vowel ' + worstV.dev.toFixed(2) + ' dB (' + worstV.vowel + ' at ' + worstV.f0 + ' Hz)');
  }
  return Object.assign(lines, { ok });
}

// Plan 0 section 7.1 lead gate. ti99 and al2: spread <= 88 samples, and the lead at clock +-12 within 88 samples (2 ms)
// of round(lead * 2^(-clock/12)). sc01 (controller decision 2026-12-15): the lead is the midpoint of its range over f0,
// the largest error from it at clock 0 is <= 176 samples (4 ms), and at another clock the error from that clock's
// midpoint is <= 176 * 2^(-clock/12), with the midpoint itself within 88 samples of round(lead * 2^(-clock/12)).
const ratio = (r) => Math.max(r.ratio, r.err !== undefined ? r.err / r.tol : 0);
export function leadGate(m) {
  const lines = [];
  let ok = true;
  for (const chip of CHIPS) {
    const lead = m.leadSamples[chip], spread = m.leadSpreadSamples[chip];
    const parts = [];
    let good = true;
    if (chip === 'sc01') {
      const err = m.leadErrorSamples.sc01;
      parts.push(chip + ': lead ' + lead + ' (' + (lead / RATE * 1000).toFixed(2) + ' ms), min ' + Math.floor(lead - spread / 2) + ', max ' + Math.ceil(lead + spread / 2) + ', midpoint ' + lead + ', range ' + spread + ', error ' + err + ' (limit ' + SC01_ERROR_LIMIT + ')');
      if (err > SC01_ERROR_LIMIT) good = false;
    } else {
      parts.push(chip + ': lead ' + lead + ' (' + (lead / RATE * 1000).toFixed(2) + ' ms), spread ' + spread);
      good = spread <= SPREAD_LIMIT;
    }
    let worst = null;
    for (const clock of LEAD_CLOCKS) {
      const want = Math.round(lead * Math.pow(2, -clock / 12));
      const got = m.leadByClock[chip][String(clock)];
      const midTol = chip === 'sc01' ? Math.round(SPREAD_LIMIT * Math.pow(2, -clock / 12)) : SPREAD_LIMIT;
      const dev = Math.abs(got - want);
      const row = { clock, got, want, midTol, dev, ratio: dev / midTol };
      if (chip === 'sc01') {
        const err = m.leadErrorByClockSamples.sc01[String(clock)], tol = Math.round(SC01_ERROR_LIMIT * Math.pow(2, -clock / 12));
        row.err = err; row.tol = tol;
        if (err > tol) { good = false; row.bad = true; }
      }
      if (dev > midTol) { good = false; row.bad = true; }
      if (row.bad) parts.push('FAILS at clock ' + clock + ': ' + got + ' (want ' + want + ' +-' + midTol + ')' + (chip === 'sc01' ? ', error ' + row.err + ' (limit ' + row.tol + ')' : ''));
      if (!worst || ratio(row) > ratio(worst)) worst = row;
      if (clock === -12 || clock === 12) parts.push('clock ' + clock + ': ' + got + ' (want ' + want + ' +-' + midTol + ')' + (chip === 'sc01' ? ', error ' + row.err + ' (limit ' + row.tol + ')' : ''));
    }
    parts.push('worst of ' + LEAD_CLOCKS.length + ' steps: clock ' + worst.clock + ' off by ' + worst.dev + ' (+-' + worst.midTol + ')');
    lines.push((good ? 'GO    ' : 'NO-GO ') + parts.join(', '));
    ok = ok && good;
  }
  return { ok, lines };
}

// JSON with the arrays of numbers on one line.
export function formatJson(obj) {
  return JSON.stringify(obj, null, 2).replace(/\[\n\s+([^\[\]{}]*?)\n\s+\]/g, (all, inner) => '[' + inner.split(/,\n\s+/).join(', ') + ']') + '\n';
}

// The MEASURED block of synth-studio-speech-chips.js (between BEGIN MEASURED and END MEASURED) as a copy of the measurements.
// Long arrays (the semitone gain grid) are wrapped so that no line is longer than about 200 characters.
const CHIPS_FILE = path.join(ROOT, 'ui', 'js', 'desktop', 'apps', 'synth-studio-speech-chips.js');
export function renderChips(src, m) {
  const eol = src.includes('\r\n') ? '\r\n' : '\n';
  const lines = src.split(eol);
  const a = lines.findIndex((l) => l.includes('// BEGIN MEASURED'));
  const b = lines.findIndex((l) => l.includes('// END MEASURED'));
  if (a < 0 || b <= a) throw new Error('chips.js: BEGIN MEASURED / END MEASURED markers not found');
  const wrap = (indent, head, list) => {
    const out = [];
    let cur = indent + head + '[';
    list.forEach((v, i) => {
      const piece = String(v) + (i < list.length - 1 ? ', ' : '');
      if (cur.length + piece.length > 190) { out.push(cur.trimEnd()); cur = indent + '    '; }
      cur += piece;
    });
    out.push(cur + '],');
    return out;
  };
  const block = [
    '    const MEASURED = {',
    '        engineVersion: ' + JSON.stringify(m.engineVersion) + ',',
    '        leadSamples: ' + JSON.stringify(m.leadSamples) + ',',
    '        lagSamples: ' + JSON.stringify(m.lagSamples) + ',',
    '        gain: {',
    ...Object.keys(m.gain).flatMap((k) => wrap('            ', k + ': ', m.gain[k])),
    '        },',
    '        durMs: {',
    ...Object.keys(m.durMs).flatMap((k) => wrap('            ', k + ': ', m.durMs[k])),
    '        },',
    '    };',
  ];
  return lines.slice(0, a + 1).concat(block, lines.slice(b)).join(eol);
}

async function main() {
  const args = process.argv.slice(2);
  for (const a of args) if (a !== '--write' && a !== '--check') throw new Error('unknown argument: ' + a);
  const extra = {};
  const m = measureAll(loadEngine(), loadRoms(), extra);
  console.log('lead (samples): ' + CHIPS.map((c) => c + ' ' + m.leadSamples[c]).join(', '));
  console.log('spread (samples): ' + CHIPS.map((c) => c + ' ' + m.leadSpreadSamples[c]).join(', '));
  console.log('sc01 lag (samples): ' + m.lagSamples.sc01);
  for (const [k, v] of Object.entries(m.leadRestSamples)) console.log('sc01 after a rest, first ' + k + ' (f0 ' + REST_F0.join('/') + ' x rest ' + REST_MS.join('/') + ' ms): ' + v.join(' '));
  for (const c of CHIPS) console.log('gain ' + c + ' (dB, ' + GAIN_F0.length + ' semitones from ' + GAIN_F0[0] + ' Hz): ' + m.gain[c].join(' '));
  const guard = gainReport(extra.gainLevels, m.gain);
  for (const line of guard) console.log(line);
  console.log('native: al2 ' + m.native.al2Hz + ' Hz, ti99 index 40 ' + m.native.ti99Idx40Hz + ' Hz, sc01 formula ' + (m.native.sc01Formula ? 'ok' : 'FAILS'));
  const gate = leadGate(m);
  for (const line of gate.lines) console.log(line);
  console.log('lead gate: ' + (gate.ok ? 'GO' : 'NO-GO'));
  if (args.includes('--write')) {
    fs.writeFileSync(MEASUREMENTS, formatJson(m));
    console.log('wrote tools/speech-wasm/measurements.json');
    fs.writeFileSync(CHIPS_FILE, renderChips(fs.readFileSync(CHIPS_FILE, 'utf8'), m));
    console.log('wrote the MEASURED block of synth-studio-speech-chips.js');
  }
  if (args.includes('--check')) {
    if (!guard.ok) { console.error('single-vowel gain guard failed'); process.exit(1); }
    const have = fs.existsSync(MEASUREMENTS) ? JSON.parse(fs.readFileSync(MEASUREMENTS, 'utf8')) : null;
    if (JSON.stringify(have) !== JSON.stringify(m)) {
      console.error('measurements.json is stale: run node tools/speech-wasm/measure.mjs --write');
      process.exit(1);
    }
    const chips = fs.readFileSync(CHIPS_FILE, 'utf8');
    if (renderChips(chips, m) !== chips) {
      console.error('the MEASURED block of synth-studio-speech-chips.js is stale: run node tools/speech-wasm/measure.mjs --write');
      process.exit(1);
    }
    console.log('measurements.json and the MEASURED block are up to date');
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main().catch((err) => { console.error(err && err.stack ? err.stack : err); process.exit(1); });
}
