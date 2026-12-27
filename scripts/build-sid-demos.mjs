#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// SID Studio demo songs (plan 5). Builds the five specs in scripts/sid-demos/ into GTS5 .sng files
// through the song model, exports .sid on goatexport.wasm, measures the song length on goat.wasm,
// renders on sidplay.wasm with the shipped ROMs (renderRequest, ctl []) and fits the master volume
// (command D) and the sustain lift so every demo meets the gate: -16 LUFS +-1, true peak <= -1 dBTP.
// Writes ui/js/desktop/apps/sid-demos/<id>.sng, <id>.sid and demos.json.
//   node scripts/build-sid-demos.mjs              build
//   node scripts/build-sid-demos.mjs --check      rebuild in memory and compare with the files
//   node scripts/build-sid-demos.mjs --wav <dir>  also write <dir>/<id>.wav for listening
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, Model, buildSong, nominalSeconds, exportSid, songLength, renderSid, loadRoms, measureWav, sha256 } from './sid-demos/lib.mjs';
import titleTheme from './sid-demos/title-theme.mjs';
import demoIntro from './sid-demos/demo-intro.mjs';
import chipBallad from './sid-demos/chip-ballad.mjs';
import filterGroove from './sid-demos/filter-groove.mjs';
import jingle from './sid-demos/jingle.mjs';
import orbitalBoss from './sid-demos/orbital-boss.mjs';
import cyberLoader from './sid-demos/cyber-loader.mjs';

const OUT = path.join(ROOT, 'ui/js/desktop/apps/sid-demos');
const SPECS = [titleTheme, demoIntro, chipBallad, filterGroove, jingle, orbitalBoss, cyberLoader];
const IDS = ['title-theme', 'demo-intro', 'chip-ballad', 'filter-groove', 'jingle', 'orbital-boss', 'cyber-loader'];
const TARGET_LUFS = -16;
const LUFS_TOLERANCE = 1;
const MAX_TRUE_PEAK = -1;
const FIT_LUFS = 0.5;
const MAX_LIFT = 4;
const MAX_ROUNDS = 8;
const MIN_MS = 20000;
const MAX_MS = 60000;
const ARRANGE_LIMIT = 128 * 1024;
const TOTAL_LIMIT = 100 * 1024;

const round2 = (v) => Math.round(v * 100) / 100;
const inGate = (c) => Math.abs(c.lufs - TARGET_LUFS) <= LUFS_TOLERANCE && c.truePeak <= MAX_TRUE_PEAK;

function candidate(spec, settings, volume, lift, lengthMs, roms) {
  const { song } = buildSong(spec, { volume, lift });
  const sng = Model.serialize(song);
  const sid = exportSid(sng, settings);
  const { wav } = renderSid(sid, lengthMs, { name: spec.id + '.sid', roms });
  const m = measureWav(wav);
  return { volume, lift, sng, sid, wav, lufs: m.lufs, truePeak: m.truePeak };
}

// The volume only scales the mix; the sustain lift adds loudness without raising the envelope
// peaks, so it fixes both "too quiet at volume 15" and "true peak too high at the target".
function fit(spec, settings, lengthMs, roms) {
  const log = [];
  for (let lift = 0; lift <= MAX_LIFT; lift++) {
      const tried = new Map();
      let volume = 15;
      for (let round = 0; round < MAX_ROUNDS && !tried.has(volume); round++) {
          const c = candidate(spec, settings, volume, lift, lengthMs, roms);
          tried.set(volume, c);
          log.push('lift ' + lift + ', volume ' + volume + ': ' + c.lufs.toFixed(2) + ' LUFS, ' + c.truePeak.toFixed(2) + ' dBTP');
          const err = TARGET_LUFS - c.lufs;
          if (Math.abs(err) <= FIT_LUFS && c.truePeak <= MAX_TRUE_PEAK) break;
          if (err > 0 && volume === 15) break;
          volume = Math.max(1, Math.min(15, Math.round(volume * Math.pow(10, err / 20))));
      }
      const ok = [...tried.values()].filter(inGate)
          .sort((a, b) => Math.abs(a.lufs - TARGET_LUFS) - Math.abs(b.lufs - TARGET_LUFS) || b.volume - a.volume);
      if (ok.length) return ok[0];
  }
  throw new Error(spec.id + ': no volume and lift meet the gate (-16 LUFS +-1, true peak <= -1 dBTP)\n  ' + log.join('\n  '));
}

function buildDemo(spec, roms) {
  const settings = Model.normalizeSettings(spec.settings || {});
  const probe = buildSong(spec, {});
  const nominal = nominalSeconds(spec, probe.rows);
  if (nominal < 20 || nominal > 60) throw new Error(spec.id + ': nominal length ' + nominal + ' s is outside 20-60 s');
  const lengthMs = songLength(Model.serialize(probe.song), settings, 0);
  if (!(lengthMs >= MIN_MS && lengthMs <= MAX_MS)) throw new Error(spec.id + ': song length ' + lengthMs + ' ms is outside 20-60 s');
  if (Math.abs(lengthMs - nominal * 1000) > 1500) {
      console.warn('WARNING ' + spec.id + ': nominal ' + nominal.toFixed(2) + ' s, measured ' + (lengthMs / 1000).toFixed(2) + ' s');
  }
  const best = fit(spec, settings, lengthMs, roms);
  const again = Model.serialize(Model.parse(best.sng));
  if (Buffer.compare(Buffer.from(again), Buffer.from(best.sng)) !== 0) throw new Error(spec.id + ': .sng does not round-trip through the model');
  const header = Model.parseSidHeader(best.sid);
  if (!header || header.magic !== 'PSID' || header.songs !== 1 || header.title !== spec.title
      || header.models[0] !== settings.model || header.clock !== settings.clock) throw new Error(spec.id + ': unexpected .sid header');
  if (best.sid.length > ARRANGE_LIMIT) throw new Error(spec.id + ': .sid is over 128 KiB');
  if (songLength(best.sng, settings, 0) !== lengthMs) throw new Error(spec.id + ': the song length changed with the volume');
  const entry = {
      id: spec.id, title: spec.title, style: spec.style, sng: spec.id + '.sng', sid: spec.id + '.sid', subtune: 0,
      lengthMs, settings, lufs: round2(best.lufs), truePeak: round2(best.truePeak),
      sha256Render: sha256(best.wav), sha256Sid: sha256(best.sid)
  };
  console.log(spec.id + ': ' + (lengthMs / 1000).toFixed(2) + ' s, volume ' + best.volume + ', lift ' + best.lift
      + ', ' + entry.lufs.toFixed(2) + ' LUFS, ' + entry.truePeak.toFixed(2) + ' dBTP');
  return { entry, sng: Buffer.from(best.sng), sid: Buffer.from(best.sid), wav: best.wav };
}

const demosText = (entries) => '[\n' + entries.map((e) => '  ' + JSON.stringify(e)).join(',\n') + '\n]\n';

function main() {
  const args = process.argv.slice(2);
  const check = args.includes('--check');
  const wavAt = args.indexOf('--wav');
  const wavDir = wavAt >= 0 ? args[wavAt + 1] : null;
  if (wavAt >= 0 && !wavDir) throw new Error('--wav needs a directory');
  if (SPECS.map((s) => s.id).join(',') !== IDS.join(',')) throw new Error('spec ids differ from ' + IDS.join(', '));
  const roms = loadRoms();
  const results = SPECS.map((spec) => buildDemo(spec, roms));
  const files = new Map();
  for (const r of results) { files.set(r.entry.sng, r.sng); files.set(r.entry.sid, r.sid); }
  const json = demosText(results.map((r) => r.entry));
  const total = [...files.values()].reduce((n, b) => n + b.length, 0) + Buffer.byteLength(json);
  if (total > TOTAL_LIMIT) throw new Error('demo files total ' + total + ' bytes, over 100 KiB');
  if (wavDir) {
      fs.mkdirSync(wavDir, { recursive: true });
      for (const r of results) fs.writeFileSync(path.join(wavDir, r.entry.id + '.wav'), r.wav);
  }
  if (check) {
      const problems = [];
      for (const [name, bytes] of files) {
          const file = path.join(OUT, name);
          if (!fs.existsSync(file) || Buffer.compare(fs.readFileSync(file), bytes) !== 0) problems.push(name + ' differs');
      }
      const jsonFile = path.join(OUT, 'demos.json');
      if (!fs.existsSync(jsonFile) || fs.readFileSync(jsonFile, 'utf8').replace(/\r\n/g, '\n') !== json) problems.push('demos.json differs');
      if (fs.existsSync(OUT)) for (const name of fs.readdirSync(OUT)) if (name !== 'demos.json' && !files.has(name)) problems.push(name + ' is not a demo file');
      if (problems.length) {
          for (const p of problems) console.error('FAIL ' + p);
          process.exit(1);
      }
      console.log('build-sid-demos: check passed (' + results.length + ' demos, ' + total + ' bytes)');
      return;
  }
  fs.mkdirSync(OUT, { recursive: true });
  for (const name of fs.readdirSync(OUT)) if (name !== 'demos.json' && !files.has(name)) fs.rmSync(path.join(OUT, name), { force: true });
  for (const [name, bytes] of files) fs.writeFileSync(path.join(OUT, name), bytes);
  fs.writeFileSync(path.join(OUT, 'demos.json'), json);
  console.log('build-sid-demos: wrote ' + results.length + ' demos (' + total + ' bytes)');
}

try {
  main();
} catch (err) {
  console.error('build-sid-demos: ' + ((err && err.message) || err));
  process.exit(1);
}
