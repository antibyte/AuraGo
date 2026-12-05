// SPDX-License-Identifier: MIT
// Plan 5 go/no-go spike for UADE: renders a self-built AHX song through uade.wasm using only the
// tk_* ABI module (spec 9.2) and checks the go criteria. Prints JSON; --record appends the result
// to tools/tracker-wasm/README.md; --log prints the engine's stdout/stderr.
//   node tools/tracker-wasm/uade-spike.mjs <dir with uade.wasm and uade-players.bin> [--log] [--record]
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const dir = path.resolve(args.find((a) => !a.startsWith('--')) || path.join(ROOT, 'ui', 'js', 'vendor', 'tracker'));
const LOG = args.includes('--log');
const RECORD = args.includes('--record');
const RATE = 44100;
const SECONDS = 10;
const LIMITS = { rms: 0.001, realtime: 5, wasmBytes: 2 * 1024 * 1024, playersBytes: 4 * 1024 * 1024 };

function loadUmd(file) {
  const mod = { exports: {} };
  new Function('module', 'exports', fs.readFileSync(file, 'utf8'))(mod, mod.exports);
  return mod.exports;
}
const Abi = loadUmd(path.join(ROOT, 'ui', 'js', 'desktop', 'apps', 'synth-studio-tracker-abi.js'));

// THX v0 (AHX): plan 1's 72-byte test tune with `positions` copies of its one position (about 0.5 s each).
function ahx(positions) {
  const off = 52 + 8 * positions;
  const head = [84, 72, 88, 0, off >> 8, off & 255, 0x80 | (positions >> 8), positions & 255, 0, 0, 4, 1, 1, 0];
  const pos = [];
  for (let i = 0; i < positions; i++) pos.push(1, 0, 0, 0, 0, 0, 0, 0);
  const track = [100, 0x10, 0, 100, 0x10, 0, 100, 0x10, 0, 100, 0x10, 0];
  const instrument = [64, 0x03, 1, 64, 1, 64, 200, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0x20, 0x20, 0, 0, 1, 1, 0x01, 0x00, 0, 0];
  const text = (s) => [...s].map((c) => c.charCodeAt(0)).concat([0]);
  return Uint8Array.from([...head, ...pos, ...track, ...instrument, ...text('TK test'), ...text('saw')]);
}

const rms = (f) => { let s = 0; for (let i = 0; i < f.length; i++) s += f[i] * f[i]; return Math.sqrt(s / Math.max(1, f.length)); };
const hash = (f) => createHash('sha256').update(Buffer.from(f.buffer, f.byteOffset, f.byteLength)).digest('hex');

function run(module, players, song) {
  const eng = Abi.instantiateSync(module, LOG ? { log: (s) => process.stderr.write(s) } : undefined);
  const h = eng.create(RATE);
  try {
      eng.addFile(h, 'uade-players.bin', players);
      eng.setFilename(h, 'AHX.tktest');
      const t0 = performance.now();
      eng.load(h, song, 0);
      const loadMs = performance.now() - t0;
      const info = Abi.readInfo(eng, h);
      eng.setPlaying(h, true);
      const total = SECONDS * RATE;
      const pcm = new Float32Array(total * 2);
      const t1 = performance.now();
      for (let done = 0; done < total;) {
          const n = Math.min(4096, total - done);
          pcm.set(eng.render(h, n).data, done * 2);
          done += n;
      }
      return { info, pcm, loadMs, renderMs: performance.now() - t1 };
  } finally {
      eng.destroy(h);
  }
}

function record(r) {
  const met = (ok) => (ok ? 'yes' : 'NO');
  const lines = [
      '', '## UADE spike (plan 5)', '',
      'Run ' + new Date().toISOString().slice(0, 10) + ' with Node ' + process.version + ', emsdk ' + fs.readFileSync(path.join(ROOT, 'tools', 'tracker-wasm', 'emsdk-version.txt'), 'utf8').trim() + '.',
      '', '| Criterion | Limit | Measured | Met |', '|---|---|---|---|',
      '| Non-silent (RMS of 10 s) | > ' + LIMITS.rms + ' | ' + r.rms + ' | ' + met(r.checks.rms) + ' |',
      '| Deterministic (2 fresh instances) | equal SHA-256 | ' + (r.deterministic ? 'equal' : 'different') + ' | ' + met(r.checks.deterministic) + ' |',
      '| Render speed in Node | >= ' + LIMITS.realtime + 'x realtime | ' + r.realtime + 'x | ' + met(r.checks.realtime) + ' |',
      '| uade.wasm | <= ' + LIMITS.wasmBytes + ' bytes (spec: about 1.5 MB) | ' + r.wasmBytes + ' | ' + met(r.checks.wasm) + ' |',
      '| uade-players.bin | <= ' + LIMITS.playersBytes + ' bytes (spec: about 3 MB) | ' + r.playersBytes + ' | ' + met(r.checks.players) + ' |',
      '| Imports outside KNOWN_IMPORTS | none | ' + (r.unknownImports.join(', ') || 'none') + ' | ' + met(r.checks.imports) + ' |',
      '', 'Player: ' + (r.player || '-') + '; format: ' + (r.format || '-') + '; first load ' + r.loadMs + ' ms.' + (r.error ? ' Error: ' + r.error : ''),
      '', '**Verdict: ' + (r.go ? 'GO' : 'NO-GO') + '.**', ''
  ];
  fs.appendFileSync(path.join(ROOT, 'tools', 'tracker-wasm', 'README.md'), lines.join('\n'));
}

function main() {
  const wasm = fs.readFileSync(path.join(dir, 'uade.wasm'));
  const players = fs.readFileSync(path.join(dir, 'uade-players.bin'));
  const module = new WebAssembly.Module(wasm);
  const r = {
      wasmBytes: wasm.length,
      playersBytes: players.length,
      unknownImports: WebAssembly.Module.imports(module).filter((i) => !(Abi.KNOWN_IMPORTS[i.module] || []).includes(i.name)).map((i) => i.module + '.' + i.name),
      rms: 0, deterministic: false, realtime: 0, loadMs: 0, player: '', format: '', error: ''
  };
  try {
      const song = ahx(128);
      const a = run(module, players, song);
      const b = run(module, players, song);
      r.rms = Number(rms(a.pcm).toFixed(4));
      r.deterministic = hash(a.pcm) === hash(b.pcm);
      r.realtime = Number(((SECONDS * 1000) / a.renderMs).toFixed(1));
      r.loadMs = Math.round(a.loadMs);
      r.player = a.info.tracker;
      r.format = a.info.typeLong;
  } catch (err) {
      r.error = String((err && err.message) || err);
  }
  r.checks = {
      rms: r.rms > LIMITS.rms, deterministic: r.deterministic, realtime: r.realtime >= LIMITS.realtime,
      wasm: r.wasmBytes <= LIMITS.wasmBytes, players: r.playersBytes <= LIMITS.playersBytes, imports: r.unknownImports.length === 0
  };
  r.go = !r.error && Object.values(r.checks).every(Boolean);
  console.log(JSON.stringify(r, null, 2));
  if (RECORD) record(r);
  process.exitCode = r.go ? 0 : 1;
}

main();
