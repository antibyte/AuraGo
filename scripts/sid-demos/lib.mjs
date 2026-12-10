// SPDX-License-Identifier: MIT
// Shared tools of the SID Studio content scripts (plan 5). Part 1: UMD loaders, the real Worker
// file run in-process, fresh engine instances, and the export / song length / render calls.
// Part 2 (appended in Task 4): BS.1770-4 meter, pattern notation, table layout, song builder.
// Everything is deterministic: every request runs on a fresh engine instance, as in the Worker.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const APPS = 'ui/js/desktop/apps/';
export const VENDOR = 'ui/js/vendor/sid/';
export const RATE = 44100;

// The package is "type": "module", so the UMD files load as CommonJS function bodies.
export function loadUmd(file) {
  const mod = { exports: {} };
  new Function('module', 'exports', fs.readFileSync(path.join(ROOT, file), 'utf8'))(mod, mod.exports);
  return mod.exports;
}
export const Abi = loadUmd(APPS + 'synth-studio-sid-abi.js');
export const Model = loadUmd(APPS + 'synth-studio-sid-model.js');

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
export const asBuffer = (data) => (Buffer.isBuffer(data) ? data
  : data instanceof ArrayBuffer ? Buffer.from(data)
  : Buffer.from(data.buffer, data.byteOffset, data.byteLength));

// The real Worker file runs with a tiny `self` shim (as the Tracker tests do). Its init handler
// pulls the ABI in through importScripts, so renderRequest and friends see this Abi object.
let worker = null;
export function loadWorker() {
  if (worker) return worker;
  const posted = [];
  const shim = {
      SynthStudioSidAbi: Abi,
      importScripts: () => { shim.SynthStudioSidAbi = Abi; },
      postMessage: (msg) => { posted.push(msg); },
      close: () => {},
      addEventListener: () => {}
  };
  const src = fs.readFileSync(path.join(ROOT, APPS + 'synth-studio-sid-worker.js'), 'utf8');
  new Function('self', 'importScripts', 'SynthStudioSidAbi', src)(shim, shim.importScripts, Abi);
  const api = shim.SynthStudioSidWorker;
  if (!api || typeof api.renderRequest !== 'function' || typeof api.exportRequest !== 'function'
      || typeof api.songLengthRequest !== 'function') throw new Error('SynthStudioSidWorker is missing or incomplete');
  if (api.handlers && typeof api.handlers.init === 'function') {
      api.handlers.init({ type: 'init', abiUrl: 'synth-studio-sid-abi.js' });
      if (posted.some((m) => m && m.type === 'failed')) throw new Error('SID worker init failed');
  }
  worker = api;
  return worker;
}

const modules = new Map();
export function engineModule(name) {
  if (!modules.has(name)) {
      const file = path.join(ROOT, VENDOR + name + '.wasm');
      if (!fs.existsSync(file)) throw new Error('missing ' + VENDOR + name + '.wasm (run node scripts/build-sid-vendor.mjs)');
      modules.set(name, new WebAssembly.Module(fs.readFileSync(file)));
  }
  return modules.get(name);
}

// A fresh instance per request, compiled once per engine name (plan 0 contract d).
export function freshEngine(name) {
  const eng = Abi.instantiateSync(engineModule(name));
  if (eng.name !== name) throw new Error('engine ' + eng.name + ' is not ' + name);
  return eng;
}

export function loadRoms() {
  const read = (f) => new Uint8Array(fs.readFileSync(path.join(ROOT, VENDOR + 'roms/' + f)));
  return { kernal: read('kernal-901227-03.bin'), basic: read('basic-901226-01.bin') };
}

// .sng -> .sid through goatexport.wasm (licence decision L1: export runs only there).
export function exportSid(sng, settings) {
  const s = Model.normalizeSettings(settings || {});
  const out = loadWorker().exportRequest(freshEngine('goatexport'), {
      bytes: new Uint8Array(sng), format: 'sid', ctl: Abi.goatCtl(s),
      playerAddr: s.playerAddr, zeroPage: s.zeroPage, playerOptions: s.playerOptions
  });
  return new Uint8Array(out);
}

// Song length in ms on goat.wasm (900000 = capped).
export function songLength(sng, settings, subtune = 0) {
  const s = Model.normalizeSettings(settings || {});
  return loadWorker().songLengthRequest(freshEngine('goat'), { bytes: new Uint8Array(sng), subtune, ctl: Abi.goatCtl(s) });
}

// sidplay.wasm render with ctl:[] (header model and clock), PCM16 stereo 44100 WAV.
export function renderSid(sid, lengthMs, { subtune = 0, skipMs = 0, name = 'song.sid', roms = null } = {}) {
  const r = loadWorker().renderRequest(freshEngine('sidplay'), {
      engine: 'sidplay', bytes: new Uint8Array(sid), name, subtune, lengthMs, skipMs, ctl: []
  }, roms);
  return { wav: asBuffer(r.wav), frames: r.frames, info: r.info };
}

export function peakOfWav(wav) {
  let peak = 0;
  for (let o = 44; o + 1 < wav.length; o += 2) {
      const a = Math.abs(wav.readInt16LE(o));
      if (a > peak) peak = a;
  }
  return peak;
}
