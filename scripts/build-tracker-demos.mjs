// SPDX-License-Identifier: MIT
// Builds the five Synth Studio Tracker demo modules (scripts/tracker-demos/<id>.mjs) into
// ui/js/desktop/apps/tracker-demos/ and fits each inside the song to -16 LUFS / -1 dBTP.
//   node scripts/build-tracker-demos.mjs              build, verify, write <id>.mod and demos.json
//   node scripts/build-tracker-demos.mjs --check      rebuild in memory and compare with the files on disk
//   node scripts/build-tracker-demos.mjs --pick       choose the ST-01..ST-10 drum samples, write picks.json
//   node scripts/build-tracker-demos.mjs --wav <dir>  also write the render of every demo as WAV
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, Model, openEngine, renderWav, measureWav, sha256, loadPack, pickRole, buildKit, buildSong, applyLevels } from './tracker-demos/lib.mjs';

// The order of the songs in demos.json and in the Demos menu.
export const SONGS = ['copper-bars', 'warehouse-92', 'crystal-keep', 'quiet-pixels', 'eight-lanes', 'midnight-funk', 'neon-overdrive'];
export const OUT_DIR = path.join(ROOT, 'ui/js/desktop/apps/tracker-demos');
const SPEC_DIR = path.join(ROOT, 'scripts/tracker-demos');
const PICKS = path.join(SPEC_DIR, 'picks.json');
const TARGET_LUFS = -16;
const LUFS_TOLERANCE = 1;
const MAX_TRUE_PEAK = -1;
// The fit aims inside the gate so that volume rounding cannot push a song out of it.
const FIT_LUFS = 0.4;
const FIT_TRUE_PEAK = -1.3;
const FIT_ROUNDS = 12;
const ARRANGE_LIMIT = 1024 * 1024;

async function loadSpecs() {
  const specs = [];
  for (const id of SONGS) {
      const spec = (await import(pathToFileURL(path.join(SPEC_DIR, id + '.mjs')).href)).default;
      if (spec.id !== id) throw new Error(id + ': spec.id is ' + spec.id);
      specs.push(spec);
  }
  return specs;
}

function roleKeys(specs) {
  const keys = new Set();
  for (const spec of specs) for (const s of spec.samples) if (s.st) keys.add(s.st);
  return [...keys].sort();
}

function writePicks(specs, pack) {
  const roles = {};
  for (const key of roleKeys(specs)) roles[key] = pickRole(pack, key);
  fs.writeFileSync(PICKS, JSON.stringify({ schema: 1, pack: pack.hash, roles }, null, 2) + '\n');
  for (const [key, v] of Object.entries(roles)) {
      console.log(key.padEnd(9) + (v.synth ? 'synth fallback ' + v.synth : v.disk + ' ' + v.name + ' (note ' + v.note + ')'));
  }
  console.log('tracker demos: wrote ' + path.relative(ROOT, PICKS));
}

function readPicks(pack) {
  if (!fs.existsSync(PICKS)) throw new Error('scripts/tracker-demos/picks.json is missing: run node scripts/build-tracker-demos.mjs --pick');
  const picks = JSON.parse(fs.readFileSync(PICKS, 'utf8'));
  if (picks.pack !== pack.hash) throw new Error('the ST pack changed since picks.json was written: run node scripts/build-tracker-demos.mjs --pick');
  return picks;
}

// Global gain moves every sample; samples listed in spec.tame drop further while the true peak
// at the target loudness is too high.
function fit(spec, kit, base, eng) {
  const tame = {};
  for (const id of spec.tame || []) tame[id] = 0;
  let global = 0;
  let last = null;
  for (let round = 0; round < FIT_ROUNDS; round++) {
      const song = applyLevels(base, spec, kit, global, tame);
      const bytes = Model.serialize(song);
      const out = renderWav(eng, bytes);
      const m = measureWav(out.wav);
      last = { bytes, out, m };
      const err = TARGET_LUFS - m.lufs;
      if (!Number.isFinite(err)) throw new Error(spec.id + ': the render is silent');
      if (Math.abs(err) <= FIT_LUFS && m.truePeak <= FIT_TRUE_PEAK) return last;
      const over = m.truePeak + err - FIT_TRUE_PEAK;
      if (over > 0) {
          const ids = Object.keys(tame);
          if (!ids.length) throw new Error(spec.id + ': ' + (m.truePeak + err).toFixed(2) + ' dBTP at the target loudness and nothing to tame');
          for (const id of ids) tame[id] -= Math.min(3, over + 0.5);
      }
      global += err;
  }
  throw new Error(spec.id + ': no fit after ' + FIT_ROUNDS + ' rounds (' + last.m.lufs.toFixed(2) + ' LUFS, ' + last.m.truePeak.toFixed(2) + ' dBTP)');
}

const round = (v, n) => Math.round(v * n) / n;

export async function buildAll({ wavDir } = {}) {
  const specs = await loadSpecs();
  const pack = loadPack();
  const picks = readPicks(pack);
  const eng = await openEngine();
  const files = new Map();
  const manifest = [];
  const report = [];
  for (const spec of specs) {
      const kit = buildKit(spec, picks, pack);
      const base = buildSong(spec, kit);
      const r = fit(spec, kit, base, eng);
      const bytes = Buffer.from(r.bytes);
      if (Buffer.compare(Buffer.from(Model.serialize(Model.parse(bytes))), bytes) !== 0) throw new Error(spec.id + ': serialize(parse(bytes)) differs');
      if (bytes.length > ARRANGE_LIMIT) throw new Error(spec.id + ': ' + bytes.length + ' bytes is above the 1 MiB Arrange limit');
      const seconds = r.out.frames / 44100;
      if (seconds < 20 || seconds > 180) throw new Error(spec.id + ': renders ' + seconds.toFixed(1) + ' s');
      if (Math.abs(r.m.lufs - TARGET_LUFS) > LUFS_TOLERANCE) throw new Error(spec.id + ': ' + r.m.lufs.toFixed(2) + ' LUFS');
      if (r.m.truePeak > MAX_TRUE_PEAK) throw new Error(spec.id + ': ' + r.m.truePeak.toFixed(2) + ' dBTP');
      if (wavDir) {
          fs.mkdirSync(wavDir, { recursive: true });
          fs.writeFileSync(path.join(wavDir, spec.id + '.wav'), r.out.wav);
      }
      files.set(spec.id + '.mod', bytes);
      manifest.push({
          file: spec.id + '.mod', title: spec.title, style: spec.style, channels: spec.channels,
          seconds: round(seconds, 10), lufs: round(r.m.lufs, 100), truePeak: round(r.m.truePeak, 100), sha256Render: sha256(r.out.wav)
      });
      report.push({ id: spec.id, bytes: bytes.length, seconds, lufs: r.m.lufs, tp: r.m.truePeak });
  }
  files.set('demos.json', Buffer.from(JSON.stringify(manifest, null, 2) + '\n'));
  return { files, report };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--pick')) {
      writePicks(await loadSpecs(), loadPack());
      return;
  }
  const check = args.includes('--check');
  const wavAt = args.indexOf('--wav');
  const wavDir = wavAt >= 0 ? path.resolve(args[wavAt + 1]) : null;
  const { files, report } = await buildAll({ wavDir });
  if (check) {
      const bad = [];
      for (const [name, bytes] of files) {
          const file = path.join(OUT_DIR, name);
          if (!fs.existsSync(file)) { bad.push(name + ' (missing)'); continue; }
          let disk = fs.readFileSync(file);
          if (name.endsWith('.json')) disk = Buffer.from(disk.toString('utf8').replace(/\r\n/g, '\n'));
          if (Buffer.compare(disk, bytes) !== 0) bad.push(name);
      }
      const known = new Set(files.keys());
      if (fs.existsSync(OUT_DIR)) for (const name of fs.readdirSync(OUT_DIR)) if (!known.has(name)) bad.push(name + ' (unexpected)');
      if (bad.length) {
          console.error('tracker demos out of date: ' + bad.join(', ') + '\nrun: node scripts/build-tracker-demos.mjs');
          process.exit(1);
      }
      console.log('tracker demos: up to date (' + files.size + ' files)');
      return;
  }
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const [name, bytes] of files) fs.writeFileSync(path.join(OUT_DIR, name), bytes);
  for (const r of report) {
      console.log(r.id.padEnd(14) + String(r.bytes).padStart(7) + ' bytes ' + r.seconds.toFixed(1).padStart(6) + ' s ' + r.lufs.toFixed(2) + ' LUFS ' + r.tp.toFixed(2) + ' dBTP');
  }
  console.log('tracker demos: wrote ' + files.size + ' files to ' + path.relative(ROOT, OUT_DIR));
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
