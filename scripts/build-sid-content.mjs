#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// SID Studio content (plan 5): the C64 KERNAL/BASIC ROMs from the pinned VICE tree and the HVSC
// selection (50 tunes, index.json, NOTICE.txt). Every download is pinned by URL and SHA-256 in
// tools/sid-content/sources.json and happens at build time only.
//   node scripts/build-sid-content.mjs                      download (cached), verify, write the files
//   node scripts/build-sid-content.mjs --check              verify the committed files, no network
//   node scripts/build-sid-content.mjs --pin                HVSC: pin empty hashes (trust on first use), verify the rest
//   node scripts/build-sid-content.mjs --scan rsid|basic|2sid   append role tunes found through the documents
//   --part roms|hvsc limits the build or --check to one part.
// Cache: AURAGO_SID_CACHE (default ~/.cache/aurago-sid-wasm); ROMs in dl/, HVSC files in hvsc/.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { ROOT, Model, sha256 } from './sid-demos/lib.mjs';

const SOURCES = path.join(ROOT, 'tools/sid-content/sources.json');
const ROM_DIR = path.join(ROOT, 'ui/js/vendor/sid/roms');
const HVSC_DIR = path.join(ROOT, 'ui/js/vendor/sid/hvsc');
const CACHE = process.env.AURAGO_SID_CACHE || path.join(os.homedir(), '.cache', 'aurago-sid-wasm');
const TUNE_COUNT = 50;
const MAX_TUNE_BYTES = 65536;
const ROLES = { rsid: 2, basic: 1, '2sid': 1 };
const USER_AGENT = 'AuraGo-build-sid-content';
const SCAN_LIMIT = 400;
const DOWNLOAD_GAP_MS = 250;
const ROM_CAP = 8 * 1024;
const DOC_CAP = 16 * 1024 * 1024;
const DOCS = [['songlengths', 'Songlengths.md5'], ['stil', 'STIL.txt']];

const md5 = (b) => createHash('md5').update(b).digest('hex');
const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const readText = (file) => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
function fail(message) { throw new Error(message); }

// ---- sources.json ---------------------------------------------------------------------------
// An HVSC path is absolute, uses "/" only and has no empty, "." or ".." segment.
export function pathProblem(p) {
  if (typeof p !== 'string' || !p.startsWith('/')) return 'must start with /';
  if (p.includes('\\')) return 'must not contain a backslash';
  if (p.slice(1).split('/').some((seg) => seg === '' || seg === '.' || seg === '..')) return 'has an empty, . or .. segment';
  return null;
}
export function readSources() {
  const src = JSON.parse(fs.readFileSync(SOURCES, 'utf8'));
  for (const e of [...src.hvsc.documents, ...src.hvsc.tunes]) {
      const bad = pathProblem(e.path);
      if (bad) fail('sources.json: path ' + JSON.stringify(e.path) + ' ' + bad);
  }
  return src;
}
function sourcesText(src) {
  const list = (items) => items.map((o) => '      ' + JSON.stringify(o)).join(',\n');
  const r = src.roms;
  const h = src.hvsc;
  return '{\n'
      + '  "schema": ' + src.schema + ',\n'
      + '  "roms": {\n'
      + '    "repo": ' + JSON.stringify(r.repo) + ',\n'
      + '    "commit": ' + JSON.stringify(r.commit) + ',\n'
      + '    "raw": ' + JSON.stringify(r.raw) + ',\n'
      + '    "files": [\n' + list(r.files) + '\n    ]\n'
      + '  },\n'
      + '  "hvsc": {\n'
      + '    "release": ' + JSON.stringify(h.release) + ',\n'
      + '    "base": ' + JSON.stringify(h.base) + ',\n'
      + '    "documents": [\n' + list(h.documents) + '\n    ],\n'
      + '    "tunes": [\n' + list(h.tunes) + '\n    ]' + (h.indexSha256 ? ',\n    "indexSha256": ' + JSON.stringify(h.indexSha256) : '') + '\n'
      + '  }\n'
      + '}\n';
}
export function writeSources(src) { fs.writeFileSync(SOURCES, sourcesText(src)); }
const docOf = (hvsc, name) => hvsc.documents.find((d) => d.path.endsWith('/' + name)) || fail('sources.json has no ' + name);

// ---- downloads ------------------------------------------------------------------------------
let lastDownload = 0;
// Redirects are never followed (a pin must not trust another host); the body is capped while it is read.
async function download(url, cap) {
  const wait = lastDownload + DOWNLOAD_GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastDownload = Date.now();
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, redirect: 'manual' });
  if (res.type === 'opaqueredirect' || (res.status >= 300 && res.status < 400)) fail('download refused: redirect (HTTP ' + res.status + ') ' + url);
  if (!res.ok) fail('download failed: HTTP ' + res.status + ' ' + url);
  const declared = Number(res.headers.get('content-length'));
  if (declared > cap) { await res.body?.cancel(); fail(url + ': content-length ' + declared + ' is over the ' + cap + ' byte cap'); }
  const chunks = [];
  let total = 0;
  if (res.body) {
      for await (const chunk of res.body) {
          total += chunk.length;
          if (total > cap) { await res.body.cancel().catch(() => {}); fail(url + ': body is over the ' + cap + ' byte cap'); }
          chunks.push(chunk);
      }
  }
  return Buffer.concat(chunks);
}

function writeAtomic(file, bytes) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.part', bytes);
  fs.renameSync(file + '.part', file);
}

// A cached file with the right hash is used as is; otherwise it is fetched and must match the pin.
async function fetchVerified(url, sha, bytes, dest, fallbackCap) {
  if (fs.existsSync(dest)) {
      const have = fs.readFileSync(dest);
      if (sha256(have) === sha) return have;
  }
  const got = await download(url, bytes || fallbackCap);
  if (bytes && got.length !== bytes) fail(url + ': ' + got.length + ' bytes, pinned ' + bytes);
  if (sha256(got) !== sha) fail(url + ': sha256 ' + sha256(got) + ', pinned ' + sha);
  writeAtomic(dest, got);
  return got;
}

const hvscCap = (entry) => (entry.path.startsWith('/DOCUMENTS/') ? DOC_CAP : MAX_TUNE_BYTES);

// mode 'pin' fills an empty pin from the network; 'build' needs the pin; 'offline' reads the cache.
async function obtain(url, entry, dest, mode) {
  if (!entry.sha256) {
      if (mode !== 'pin') fail(entry.path + ': no sha256 pinned; run node scripts/build-sid-content.mjs --pin');
      const got = await download(url, hvscCap(entry));
      writeAtomic(dest, got);
      entry.bytes = got.length;
      entry.sha256 = sha256(got);
      return got;
  }
  if (mode === 'offline') {
      if (!fs.existsSync(dest)) return null;
      const have = fs.readFileSync(dest);
      return sha256(have) === entry.sha256 ? have : null;
  }
  return fetchVerified(url, entry.sha256, entry.bytes, dest, hvscCap(entry));
}

const romUrl = (roms, f) => roms.raw + roms.commit + '/' + f.path;
const romCache = (f) => path.join(CACHE, 'dl', path.posix.basename(f.path));
const hvscUrl = (hvsc, p) => hvsc.base + p.split('/').map(encodeURIComponent).join('/');
const hvscCache = (p) => path.join(CACHE, 'hvsc', Model.hvscFileName(p));

// ---- ROMs -----------------------------------------------------------------------------------
function romProblem(name, buf) {
  if (buf.length !== 8192) return 'not 8192 bytes';
  if (name === 'basic-901226-01.bin') {
      const ok = buf[0] === 0x94 && buf[1] === 0xe3 && buf[2] === 0x7b && buf[3] === 0xe3 && buf.toString('latin1', 4, 12) === 'CBMBASIC';
      return ok ? null : 'not a C64 BASIC ROM';
  }
  return buf[0x1ffc] === 0xe2 && buf[0x1ffd] === 0xfc ? null : 'not a C64 KERNAL ROM (reset vector)';
}

function romNotice(roms) {
  return [
      'C64 ROMs for AuraGo Synth Studio SID Studio',
      '',
      'kernal-901227-03.bin  C64 KERNAL, revision 3 (part 901227-03)',
      'basic-901226-01.bin   C64 BASIC V2 (part 901226-01)',
      '',
      'Copyright (c) Commodore Business Machines. All rights reserved.',
      'According to Cloanto, the current rights holder, these ROMs are distributed only under licence',
      '(https://www.c64forever.com/kb/13-122). AuraGo ships them at the request of the project owner',
      '(decision of 2026-12-05), the same way as the RB-338 Standard.rbm sample set. The character ROM',
      'is not shipped. The SID Player uses these ROMs only to play RSID and BASIC tunes.',
      '',
      'Source: ' + roms.repo + ' at commit ' + roms.commit + ', unchanged:',
      ...roms.files.map((f) => '  ' + f.path + ' -> ' + f.out + '  sha256 ' + f.sha256),
      ''
  ].join('\n');
}

async function buildRoms(roms) {
  fs.mkdirSync(ROM_DIR, { recursive: true });
  for (const f of roms.files) {
      const buf = await fetchVerified(romUrl(roms, f), f.sha256, f.bytes, romCache(f), ROM_CAP);
      const bad = romProblem(f.out, buf);
      if (bad) fail(f.path + ': ' + bad);
      fs.writeFileSync(path.join(ROM_DIR, f.out), buf);
  }
  fs.writeFileSync(path.join(ROM_DIR, 'NOTICE.txt'), romNotice(roms));
  removeUnlisted(ROM_DIR, new Set(['NOTICE.txt', ...roms.files.map((f) => f.out)]));
  console.log('roms: wrote ' + roms.files.length + ' files');
}

function checkRoms(roms, problems) {
  const start = problems.length;
  const want = new Set(['NOTICE.txt']);
  for (const f of roms.files) {
      want.add(f.out);
      const file = path.join(ROM_DIR, f.out);
      if (!fs.existsSync(file)) { problems.push(rel(file) + ' is missing'); continue; }
      const buf = fs.readFileSync(file);
      if (buf.length !== f.bytes || sha256(buf) !== f.sha256) problems.push(rel(file) + ' does not match its pin');
      const bad = romProblem(f.out, buf);
      if (bad) problems.push(rel(file) + ': ' + bad);
  }
  const notice = path.join(ROM_DIR, 'NOTICE.txt');
  if (!fs.existsSync(notice) || readText(notice) !== romNotice(roms)) problems.push(rel(notice) + ' is stale');
  unlisted(ROM_DIR, want, problems);
  if (problems.length === start) console.log('roms: ' + roms.files.length + ' files ok');
}

// ---- HVSC documents -------------------------------------------------------------------------
// Songlengths.md5 has "; /MUSICIANS/.../x.sid" comment lines followed by "<md5>=<lengths>".
function songlengthPaths(text) {
  const map = new Map();
  let pending = null;
  for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (line.startsWith('; /')) { pending = line.slice(2).trim(); continue; }
      const m = /^([0-9a-f]{32})=/i.exec(line);
      if (m && pending) { map.set(pending, m[1].toLowerCase()); pending = null; }
  }
  return map;
}

function parseDocuments(bufs) {
  const songText = bufs.songlengths.toString('latin1');
  const stilText = bufs.stil.toString('latin1');
  return {
      songText, stilText,
      lengths: Model.parseSonglengths(songText),
      md5ByPath: songlengthPaths(songText),
      stil: Model.parseStil(stilText)
  };
}

async function networkDocuments(hvsc, mode) {
  const bufs = {};
  for (const [key, name] of DOCS) {
      const d = docOf(hvsc, name);
      bufs[key] = await obtain(hvscUrl(hvsc, d.path), d, hvscCache(d.path), mode);
  }
  return parseDocuments(bufs);
}

function offlineDocuments(hvsc) {
  const bufs = {};
  for (const [key, name] of DOCS) {
      const d = docOf(hvsc, name);
      const file = hvscCache(d.path);
      if (!d.sha256 || !fs.existsSync(file)) return null;
      const buf = fs.readFileSync(file);
      if (sha256(buf) !== d.sha256) return null;
      bufs[key] = buf;
  }
  return parseDocuments(bufs);
}

function releaseOf(text) {
  const head = text.slice(0, 4096);
  const m = /HVSC[^\n#]{0,24}#\s*(\d{2,3})\b/.exec(head) || /\bSTIL v(\d{2,3})\b/.exec(head);
  return m ? '#' + m[1] : null;
}

function releaseCheck(hvsc, docs) {
  const found = [docs.songText, docs.stilText].map(releaseOf).filter(Boolean);
  if (!found.length) { console.warn('WARNING: no HVSC release number found in the documents; sources.json pins ' + hvsc.release); return; }
  for (const r of found) {
      if (r !== hvsc.release) fail('the HVSC documents say ' + r + ', sources.json pins ' + hvsc.release + '. Report this to the controller; do not change hvsc.release on your own.');
  }
}

// ---- tune records ---------------------------------------------------------------------------
function slugOf(p) {
  const parts = p.split('/').filter(Boolean);
  const stem = parts[parts.length - 1].replace(/\.sid$/i, '');
  return (parts[parts.length - 2] + '-' + stem).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

// docs null (offline without cached documents): lengths and STIL come from the committed record.
function tuneRecord(entry, buf, docs, committed = null) {
  const p = entry.path;
  if (buf.length > MAX_TUNE_BYTES) fail(p + ': ' + buf.length + ' bytes, over 64 KiB');
  const h = Model.parseSidHeader(buf);
  if (!h) fail(p + ': not a PSID/RSID file');
  const sum = md5(buf);
  let lengths;
  let stil;
  if (docs) {
      const listed = docs.md5ByPath.get(p);
      if (!listed) fail(p + ': not listed in Songlengths.md5');
      if (listed !== sum) fail(p + ': file md5 ' + sum + ' differs from Songlengths.md5 (' + listed + ')');
      lengths = docs.lengths.get(sum) || [];
      stil = docs.stil.has(p) ? docs.stil.get(p) : null;
  } else {
      lengths = committed.lengths;
      stil = committed.stil;
  }
  if (lengths.length !== h.songs || lengths.some((ms) => !(ms > 0))) fail(p + ': ' + lengths.length + ' song lengths for ' + h.songs + ' subtunes');
  return {
      id: slugOf(p), file: Model.hvscFileName(p), path: p, title: h.title, author: h.author, released: h.released,
      format: h.magic, version: h.version, subtunes: h.songs, startSubtune: Math.max(0, h.startSong - 1),
      sids: 1 + (h.sid2Address ? 1 : 0) + (h.sid3Address ? 1 : 0), basic: !!h.basic, lengths: lengths.slice(),
      md5: sum, stil, bytes: buf.length, sha256: sha256(buf)
  };
}

function roleCounts(records) {
  return {
      rsid: records.filter((r) => r.format === 'RSID' && !r.basic).length,
      basic: records.filter((r) => r.basic).length,
      '2sid': records.filter((r) => r.sids === 2).length
  };
}

function fitsRole(rec, role) {
  if (role === 'rsid') return rec.format === 'RSID' && !rec.basic && rec.sids === 1;
  if (role === 'basic') return rec.basic;
  return rec.sids === 2;
}

function selectionProblems(records) {
  const problems = [];
  if (records.length !== TUNE_COUNT) problems.push(records.length + ' tunes, need ' + TUNE_COUNT);
  for (const key of ['id', 'file', 'path']) {
      const seen = new Set();
      for (const r of records) {
          if (seen.has(r[key])) problems.push('duplicate ' + key + ' ' + r[key]);
          seen.add(r[key]);
      }
  }
  const roles = roleCounts(records);
  for (const [role, need] of Object.entries(ROLES)) if (roles[role] < need) problems.push(roles[role] + ' ' + role + ' tunes, need ' + need);
  for (const r of records) if (r.bytes > MAX_TUNE_BYTES) problems.push(r.path + ' is over 64 KiB');
  return problems;
}

function makeIndex(hvsc, records) {
  return {
      schema: 1, hvsc: hvsc.release, source: hvsc.base,
      documents: { songlengths: docOf(hvsc, 'Songlengths.md5').sha256, stil: docOf(hvsc, 'STIL.txt').sha256 },
      tunes: records
  };
}

function indexText(index) {
  const head = JSON.stringify({ schema: index.schema, hvsc: index.hvsc, source: index.source, documents: index.documents });
  return head.slice(0, -1) + ',"tunes":[\n' + index.tunes.map((t) => '  ' + JSON.stringify(t)).join(',\n') + '\n]}\n';
}

function hvscNotice(index) {
  const composers = [...new Set(index.tunes.map((t) => t.author))].sort(cmp);
  return [
      'HVSC selection for AuraGo Synth Studio SID Studio',
      '',
      'These ' + index.tunes.length + ' files are unchanged copies from the High Voltage SID Collection (HVSC) ' + index.hvsc + ',',
      'downloaded from ' + index.source + '. index.json also carries their entries from the HVSC',
      'documents Songlengths.md5 and STIL.txt.',
      'All tunes are copyrighted by their authors. HVSC grants no licence for them. AuraGo ships this',
      'selection at the request of the project owner (decision of 2026-12-05).',
      '',
      'Composers:',
      ...composers.map((c) => '  ' + c),
      '',
      'Files:',
      ...index.tunes.map((t) => '  ' + t.file + '  ' + t.path + '  "' + t.title + '" by ' + t.author + ' (' + t.released + '), '
          + t.format + ' v' + t.version + ', ' + t.subtunes + (t.subtunes === 1 ? ' subtune' : ' subtunes')),
      ''
  ].join('\n');
}

// ---- directories ----------------------------------------------------------------------------
function unlisted(dir, want, problems) {
  if (!fs.existsSync(dir)) return;
  for (const name of fs.readdirSync(dir)) if (!want.has(name)) problems.push(rel(path.join(dir, name)) + ' is not listed');
}
function removeUnlisted(dir, want) {
  for (const name of fs.readdirSync(dir)) if (!want.has(name)) fs.rmSync(path.join(dir, name), { recursive: true, force: true });
}

// ---- modes ----------------------------------------------------------------------------------
async function buildHvsc(src) {
  const hvsc = src.hvsc;
  const docs = await networkDocuments(hvsc, 'build');
  releaseCheck(hvsc, docs);
  const items = [];
  for (const entry of hvsc.tunes) {
      if (!docs.md5ByPath.has(entry.path)) fail(entry.path + ': not listed in Songlengths.md5');
      const buf = await obtain(hvscUrl(hvsc, entry.path), entry, hvscCache(entry.path), 'build');
      items.push({ rec: tuneRecord(entry, buf, docs), buf });
  }
  const problems = selectionProblems(items.map((i) => i.rec));
  if (problems.length) fail('selection: ' + problems.join('; '));
  fs.mkdirSync(HVSC_DIR, { recursive: true });
  for (const { rec, buf } of items) fs.writeFileSync(path.join(HVSC_DIR, rec.file), buf);
  const index = makeIndex(hvsc, items.map((i) => i.rec));
  const text = indexText(index);
  fs.writeFileSync(path.join(HVSC_DIR, 'index.json'), text);
  hvsc.indexSha256 = sha256(Buffer.from(text));
  writeSources(src);
  fs.writeFileSync(path.join(HVSC_DIR, 'NOTICE.txt'), hvscNotice(index));
  removeUnlisted(HVSC_DIR, new Set(['index.json', 'NOTICE.txt', ...items.map((i) => i.rec.file)]));
  console.log('hvsc: wrote ' + items.length + ' tunes');
}

// The committed index.json must be the file the build wrote; this is the only offline anchor for the
// lengths and STIL it carries when the HVSC documents are not cached.
export function indexHashProblem(hvsc, bytes) {
  if (!hvsc.indexSha256) return 'sources.json has no hvsc.indexSha256; run node scripts/build-sid-content.mjs once';
  if (sha256(bytes) !== hvsc.indexSha256) return 'index.json does not match hvsc.indexSha256 in sources.json';
  return null;
}

function checkHvsc(hvsc, problems) {
  const start = problems.length;
  const indexFile = path.join(HVSC_DIR, 'index.json');
  if (!fs.existsSync(indexFile)) { problems.push(rel(indexFile) + ' is missing'); return; }
  const hashBad = indexHashProblem(hvsc, fs.readFileSync(indexFile));
  if (hashBad) problems.push(hashBad);
  const text = readText(indexFile);
  const index = JSON.parse(text);
  const docs = offlineDocuments(hvsc);
  if (index.schema !== 1 || index.hvsc !== hvsc.release || index.source !== hvsc.base) problems.push('index.json header differs from sources.json');
  if (!index.documents || index.documents.songlengths !== docOf(hvsc, 'Songlengths.md5').sha256
      || index.documents.stil !== docOf(hvsc, 'STIL.txt').sha256) problems.push('index.json document hashes differ from sources.json');
  if (index.tunes.length !== hvsc.tunes.length) problems.push('index.json lists ' + index.tunes.length + ' tunes, sources.json ' + hvsc.tunes.length);
  const want = new Set(['index.json', 'NOTICE.txt']);
  hvsc.tunes.forEach((entry, i) => {
      const t = index.tunes[i];
      if (!t || t.path !== entry.path) { problems.push('index.json tune ' + i + ' is not ' + entry.path); return; }
      want.add(t.file);
      const file = path.join(HVSC_DIR, t.file);
      if (!fs.existsSync(file)) { problems.push(rel(file) + ' is missing'); return; }
      const buf = fs.readFileSync(file);
      if (buf.length !== entry.bytes || sha256(buf) !== entry.sha256) { problems.push(rel(file) + ' does not match its pin'); return; }
      let fresh;
      try { fresh = tuneRecord(entry, buf, docs, t); } catch (err) { problems.push(err.message); return; }
      if (JSON.stringify(fresh) !== JSON.stringify(t)) problems.push('index.json entry for ' + entry.path + ' is stale');
  });
  for (const p of selectionProblems(index.tunes)) problems.push(p);
  if (text !== indexText(index)) problems.push('index.json is not in the canonical format');
  const notice = path.join(HVSC_DIR, 'NOTICE.txt');
  if (!fs.existsSync(notice) || readText(notice) !== hvscNotice(index)) problems.push(rel(notice) + ' is stale');
  unlisted(HVSC_DIR, want, problems);
  if (problems.length === start) {
      console.log('hvsc: ' + index.tunes.length + ' tunes ok (' + (docs ? 'lengths and STIL re-derived' : 'documents not cached; lengths and STIL as committed') + ')');
  }
}

function check(src, part) {
  const problems = [];
  if (part !== 'hvsc') checkRoms(src.roms, problems);
  if (part !== 'roms') checkHvsc(src.hvsc, problems);
  if (problems.length) {
      for (const p of problems) console.error('FAIL ' + p);
      process.exit(1);
  }
  console.log('build-sid-content: check passed');
}

function candidates(docs, wanted) {
  const folder = wanted.slice(0, wanted.lastIndexOf('/') + 1);
  const tokens = wanted.slice(folder.length).replace(/\.sid$/i, '').toLowerCase().split(/[_-]+/).filter((t) => t.length > 2);
  const inFolder = [...docs.md5ByPath.keys()].filter((p) => p.startsWith(folder) && p.indexOf('/', folder.length) < 0);
  if (inFolder.length) {
      const score = (p) => tokens.filter((t) => p.toLowerCase().includes(t)).length;
      return inFolder.map((p) => ({ p, s: score(p) })).sort((a, b) => b.s - a.s || cmp(a.p, b.p)).slice(0, 15).map((x) => x.p);
  }
  const name = folder.split('/').filter(Boolean).pop().toLowerCase().split('_')[0];
  const folders = new Set();
  for (const p of docs.md5ByPath.keys()) {
      const f = p.slice(0, p.lastIndexOf('/') + 1);
      if (f.startsWith('/MUSICIANS/') && f.toLowerCase().includes(name)) folders.add(f);
  }
  return [...folders].sort(cmp).slice(0, 15).map((f) => f + ' (folder)');
}

async function pin(src) {
  const hvsc = src.hvsc;
  const docs = await networkDocuments(hvsc, 'pin');
  releaseCheck(hvsc, docs);
  writeSources(src);
  const missing = hvsc.tunes.filter((t) => !docs.md5ByPath.has(t.path));
  if (missing.length) {
      for (const t of missing) {
          console.error('MISSING ' + t.path);
          const list = candidates(docs, t.path);
          if (!list.length) console.error('  (no candidates)');
          for (const c of list) console.error('  candidate ' + c);
      }
      fail(missing.length + ' tune paths are not in Songlengths.md5; replace them by the plan rules and run --pin again');
  }
  const problems = [];
  const records = [];
  let pinned = 0;
  for (const entry of hvsc.tunes) {
      const wasEmpty = !entry.sha256;
      try {
          const buf = await obtain(hvscUrl(hvsc, entry.path), entry, hvscCache(entry.path), 'pin');
          records.push(tuneRecord(entry, buf, docs));
          if (wasEmpty) pinned++;
      } catch (err) {
          if (wasEmpty) { entry.bytes = 0; entry.sha256 = ''; }
          problems.push('INVALID ' + err.message);
      }
  }
  writeSources(src);
  const roles = roleCounts(records);
  console.log('pinned ' + pinned + ' new, ' + records.length + ' valid of ' + hvsc.tunes.length
      + '; roles rsid ' + roles.rsid + ', basic ' + roles.basic + ', 2sid ' + roles['2sid']);
  if (problems.length) fail(problems.join('\n'));
}

function scanPool(docs, role) {
  const all = [...docs.md5ByPath.keys()].filter((p) => p.startsWith('/MUSICIANS/')).sort(cmp);
  if (role === '2sid') return all.filter((p) => /_2SID\.sid$/i.test(p));
  if (role === 'basic') return all.filter((p) => /basic/i.test(p.slice(p.lastIndexOf('/') + 1)) || /\bBASIC\b/.test(docs.stil.get(p) || ''));
  return all.filter((p) => /\b(digi|digis|sample|samples|sampled|speech)\b/i.test(docs.stil.get(p) || ''));
}

async function scan(src, role) {
  if (!ROLES[role]) fail('--scan needs rsid, basic or 2sid');
  const hvsc = src.hvsc;
  const docs = await networkDocuments(hvsc, 'build');
  const records = [];
  for (const entry of hvsc.tunes) {
      if (entry.sha256) records.push(tuneRecord(entry, await obtain(hvscUrl(hvsc, entry.path), entry, hvscCache(entry.path), 'build'), docs));
  }
  let need = ROLES[role] - roleCounts(records)[role];
  if (need <= 0) { console.log(role + ': already ' + roleCounts(records)[role] + ', nothing to add'); return; }
  if (TUNE_COUNT - hvsc.tunes.length < need) fail('no room: ' + hvsc.tunes.length + ' tunes listed, ' + need + ' ' + role + ' tunes still needed');
  const listed = new Set(hvsc.tunes.map((t) => t.path));
  const added = [];
  let tried = 0;
  for (const p of scanPool(docs, role)) {
      if (need <= 0 || tried >= SCAN_LIMIT) break;
      if (listed.has(p)) continue;
      tried++;
      const entry = { path: p, bytes: 0, sha256: '' };
      let rec;
      try { rec = tuneRecord(entry, await obtain(hvscUrl(hvsc, p), entry, hvscCache(p), 'pin'), docs); } catch (_err) { continue; }
      if (!fitsRole(rec, role)) continue;
      hvsc.tunes.push(entry);
      added.push(p);
      need--;
  }
  writeSources(src);
  for (const p of added) console.log('added ' + p);
  if (need > 0) fail('found only ' + added.length + ' ' + role + ' tunes in ' + tried + ' tries; add one by hand (see the plan)');
  console.log(role + ': added ' + added.length + ', now ' + hvsc.tunes.length + ' tunes');
}

async function build(src, part) {
  if (part !== 'hvsc') await buildRoms(src.roms);
  if (part !== 'roms') await buildHvsc(src);
  console.log('build-sid-content: build done');
}

export async function main() {
  const args = process.argv.slice(2);
  const value = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
  const part = value('--part');
  if (args.includes('--part') && part !== 'roms' && part !== 'hvsc') fail('--part needs roms or hvsc');
  const src = readSources();
  if (args.includes('--check')) return check(src, part);
  if (args.includes('--pin')) return pin(src);
  if (args.includes('--scan')) return scan(src, value('--scan'));
  return build(src, part);
}

// Importing the file (tests) must not run it.
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main().catch((err) => {
      console.error('build-sid-content: ' + ((err && err.message) || err));
      process.exit(1);
  });
}
