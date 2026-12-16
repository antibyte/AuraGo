#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Synth Studio Retro Speech, plan 2: the text groups of the content script (plan 0 section 4m).
// Importing this file registers the groups "cmudict", "epitran" and "nrl" in plan 1's GROUPS
// (scripts/build-speech-content.mjs), each with build(group), check(group, problems) and pin(group).
// Plan 1's main() imports this file dynamically before it reads GROUPS, so there is no import cycle:
// this file imports plan 1's helpers, plan 1 does not import this file at load time.
//   build  cmudict: download (cached), verify, write cmudict.bin
//          epitran: download (cached), verify, write de-rules.json, splice NOTICE.txt sections 3-5
//          nrl:     download (cached) and verify the provenance page
//   check  offline: the committed files against the pins
//   pin    epitran only: re-pin epitran.outSha256 from the committed de-rules.json
// The Epitran compiler follows epitran/rules.py at the pinned commit: one regex per rule,
// (?<X>X)(?<a>a)(?<Y>Y), '#' becomes ^ in X and $ in Y, '0' is empty, symbols are pasted as text.
// Cache: plan 1's CACHE (AURAGO_SPEECH_CACHE, default ~/.cache/aurago-speech), files under text/<group>/
// (plan 1's dl/ folder keys files by base name, and the Epitran files share base names).
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import {
  GROUPS, ROOT, VENDOR, CACHE, sha256, fail, readSources, fetchVerified, writeAtomic,
} from './build-speech-content.mjs';

const NOTICE = path.join(VENDOR, 'NOTICE.txt');
const TEXT_CACHE = path.join(CACHE, 'text');
const EPI_MAP = 'epitran/data/map/deu-Latn.csv';
const EPI_PRE = 'epitran/data/pre/deu-Latn.txt';
const EPI_POST = 'epitran/data/post/deu-Latn.txt';
const EPI_LICENCE = 'LICENSE.txt';
const WASSER = [
  'Here are the programs you need to translate English text to',
  'phonemes.  The translation rules are from a government study',
  'and are probably in the public domain.  The rest of the code',
  'was written by me and is now in the public domain.  Have fun!',
];
export const TEXT_GROUPS = Object.freeze(['cmudict', 'epitran', 'nrl']);

const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');
const readIf = (file) => (fs.existsSync(file) ? fs.readFileSync(file) : null);

// ---- CMUD v1 (adapted from the probe's cmudict-pack.mjs) --------------------------------------
const BASE_PHONES = ['AA', 'AE', 'AH', 'AO', 'AW', 'AY', 'B', 'CH', 'D', 'DH', 'EH', 'ER', 'EY', 'F', 'G', 'HH', 'IH',
  'IY', 'JH', 'K', 'L', 'M', 'N', 'NG', 'OW', 'OY', 'P', 'R', 'S', 'SH', 'T', 'TH', 'UH', 'UW', 'V', 'W', 'Y', 'Z', 'ZH'];
const CMU_VOWELS = new Set(['AA', 'AE', 'AH', 'AO', 'AW', 'AY', 'EH', 'ER', 'EY', 'IH', 'IY', 'OW', 'OY', 'UH', 'UW']);
export const CMUD_SYMBOLS = Object.freeze(BASE_PHONES.flatMap((p) => (CMU_VOWELS.has(p) ? [p + '0', p + '1', p + '2'] : [p])));

// cmudict.dict text -> { entries: [[word, 'PH PH1 ...']], lines, variants, comments }; first pronunciation only.
export function parseCmudict(text) {
  const seen = new Map();
  let lines = 0, variants = 0, comments = 0;
  for (const raw of text.replace(/\r\n/g, '\n').split('\n')) {
    if (!raw.trim()) continue;
    lines++;
    let line = raw;
    const hash = line.indexOf('#');
    if (hash >= 0) { comments++; line = line.slice(0, hash); }
    const parts = line.trim().split(/\s+/);
    const head = parts.shift();
    if (/\(\d+\)$/.test(head)) { variants++; continue; }
    if (seen.has(head)) fail('cmudict: duplicate headword ' + head);
    if (!parts.length) fail('cmudict: no phones for ' + head);
    seen.set(head, parts.join(' '));
  }
  return { entries: [...seen.entries()], lines, variants, comments };
}

// [[word, phones]] -> CMUD v1 bytes. Header (LE): "CMUD", version 1, flags 0, u16 P, u32 N, u32 B;
// phone table (symbols joined by one space, symbol i = byte 0x80 + i); body of N records sorted by
// headword in JS code-unit order: prefix byte 0x00-0x1F, suffix bytes 0x20-0x7F, phone bytes 0x80-0xFF.
export function packCmud(entries) {
  const index = new Map(CMUD_SYMBOLS.map((p, i) => [p, i]));
  const sorted = entries.slice().sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const body = [];
  let prev = '';
  for (const [word, phones] of sorted) {
    if (word.length > 64) fail('cmudict: headword longer than 64 characters: ' + word);
    let p = 0;
    while (p < word.length && p < prev.length && word[p] === prev[p] && p < 0x1f) p++;
    if (p === word.length) fail('cmudict: empty suffix for ' + word);
    body.push(p);
    for (let i = p; i < word.length; i++) {
      const c = word.charCodeAt(i);
      if (c < 0x20 || c > 0x7f) fail('cmudict: non-ASCII headword ' + word);
      body.push(c);
    }
    for (const ph of phones.split(' ')) {
      if (!index.has(ph)) fail('cmudict: bad phone ' + ph + ' in ' + word);
      body.push(0x80 + index.get(ph));
    }
    prev = word;
  }
  const table = Buffer.from(CMUD_SYMBOLS.join(' '), 'latin1');
  const head = Buffer.alloc(16);
  head.write('CMUD', 0, 'latin1');
  head[4] = 1;
  head[5] = 0;
  head.writeUInt16LE(table.length, 6);
  head.writeUInt32LE(sorted.length, 8);
  head.writeUInt32LE(body.length, 12);
  return Buffer.concat([head, table, Buffer.from(body)]);
}

export function cmudHeader(raw) {
  if (raw.length < 16 || raw.toString('latin1', 0, 4) !== 'CMUD') fail('bad magic');
  const h = { version: raw[4], flags: raw[5], P: raw.readUInt16LE(6), N: raw.readUInt32LE(8), B: raw.readUInt32LE(12) };
  if (h.version !== 1 || h.flags !== 0) fail('unsupported version ' + h.version + ' or flags ' + h.flags);
  if (16 + h.P + h.B !== raw.length) fail('length mismatch');
  h.symbols = raw.toString('latin1', 16, 16 + h.P).split(' ');
  return h;
}

export function cmudictProblems(gz, c) {
  const name = 'cmudict: ' + c.out;
  if (!gz) return [name + ' is missing'];
  if (gz.length < 2 || gz[0] !== 0x1f || gz[1] !== 0x8b) return [name + ' is not gzip data'];
  if (gz.length > c.maxBytes) return [name + ' is ' + gz.length + ' bytes, over ' + c.maxBytes];
  let raw;
  try { raw = gunzipSync(gz); } catch (err) { return [name + ': gunzip failed: ' + err.message]; }
  if (raw.length !== c.payloadBytes || sha256(raw) !== c.payloadSha256) {
    return [name + ': payload ' + raw.length + ' bytes, sha256 ' + sha256(raw) + '; pinned ' + c.payloadBytes + ', ' + c.payloadSha256];
  }
  try {
    const h = cmudHeader(raw);
    if (h.symbols.join(' ') !== CMUD_SYMBOLS.join(' ')) return [name + ': unexpected phone table'];
  } catch (err) { return [name + ': ' + err.message]; }
  return [];
}

// ---- Epitran deu-Latn (adapted from the probe's de-g2p.mjs; semantics of rules.py/simple.py) -----
export function parseEpitranMap(csv) {
  const lines = csv.replace(/\r\n/g, '\n').normalize('NFD').split('\n').filter((l) => l.trim() !== '');
  if (lines[0] !== 'Orth,Phon') fail('deu-Latn.csv: the header is not Orth,Phon');
  const seen = new Set();
  const map = [];
  for (const line of lines.slice(1)) {
    const i = line.indexOf(',');
    if (i <= 0 || line.indexOf(',', i + 1) >= 0) fail('deu-Latn.csv: cannot parse ' + JSON.stringify(line));
    const k = line.slice(0, i);
    if (seen.has(k)) fail('deu-Latn.csv: one-to-many mapping for ' + JSON.stringify(k));
    seen.add(k);
    map.push([k, line.slice(i + 1)]);
  }
  return map;
}

export function compileEpitranRules(text) {
  const symbols = new Map();
  const rules = [];
  for (const raw of text.replace(/\r\n/g, '\n').split('\n')) {
    let line = raw.trim().normalize('NFD');
    if (!line || /^\s*%/.test(line)) continue;
    const def = /^(::\w+::)\s*=\s*(.+)/.exec(line);
    if (def) { symbols.set(def[1], def[2]); continue; }
    for (let m = /::\w+::/.exec(line); m; m = /::\w+::/.exec(line)) {
      if (!symbols.has(m[0])) fail('rule file: undefined symbol ' + m[0]);
      line = line.split(m[0]).join(symbols.get(m[0]));
    }
    const r = /^(\S+)\s*->\s*(\S+)\s*\/\s*(\S*)\s*[_]\s*(\S*)/.exec(line);
    if (!r) fail('rule file: cannot parse ' + JSON.stringify(line));
    const a = r[1].replace(/0/g, '');
    const b = r[2].replace(/0/g, '');
    const X = r[3].replace(/#/g, '^');
    const Y = r[4].replace(/#/g, '$');
    if (/[?]P[<]sw1[>].+[?]P[<]sw2[>]/.test(a)) fail('rule file: metathesis rules are not supported: ' + JSON.stringify(line));
    const re = '(?<X>' + X + ')(?<a>' + a + ')(?<Y>' + Y + ')';
    new RegExp(re, 'g'); // throws on a pattern JavaScript cannot compile
    rules.push([re, b]);
  }
  return rules;
}

export const expandCodePoints = (s) => String(s).replace(/\{U\+([0-9A-Fa-f]{4,6})\}/g, (_, h) => String.fromCodePoint(parseInt(h, 16)));

function countOf(hay, needle) {
  let n = 0;
  for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + 1)) n++;
  return n;
}

// texts: { map, post } as downloaded. Returns the patched { map, post }, LF and NFD.
export function applyDePatches(texts, patchDoc) {
  if (!patchDoc || patchDoc.schema !== 1 || !Array.isArray(patchDoc.patches)) fail('de-patches.json: unsupported schema');
  const out = {
    map: '\n' + texts.map.replace(/\r\n/g, '\n').normalize('NFD') + '\n',
    post: '\n' + texts.post.replace(/\r\n/g, '\n').normalize('NFD') + '\n',
  };
  for (const p of patchDoc.patches) {
    if (p.file !== 'map' && p.file !== 'post') fail('de-patches.json: patch ' + p.id + ' has an unknown file');
    const find = ('\n' + p.find.map(expandCodePoints).join('\n') + '\n').normalize('NFD');
    const repl = (p.replace.length ? '\n' + p.replace.map(expandCodePoints).join('\n') + '\n' : '\n').normalize('NFD');
    const n = countOf(out[p.file], find);
    if (n !== 1) fail('de-patches.json: patch ' + p.id + ' matched ' + n + ' times');
    out[p.file] = out[p.file].replace(find, () => repl);
  }
  return { map: out.map.slice(1, -1), post: out.post.slice(1, -1) };
}

// patchDoc.words: { word: 'PH PH1 ...' } -> the same object, keys lowercase NFC, sorted, phones checked.
// The phone set of synth-studio-speech-text.js (UMD, no browser APIs at load), so the list cannot drift from it.
let phoneCheck = null;
function speechPhoneCheck() {
  if (!phoneCheck) {
    const mod = { exports: {} };
    new Function('module', 'exports', fs.readFileSync(path.join(ROOT, 'ui', 'js', 'desktop', 'apps', 'synth-studio-speech-text.js'), 'utf8'))(mod, mod.exports);
    phoneCheck = mod.exports.isPhone;
  }
  return phoneCheck;
}
const WORD_PHONE = /^(?:[A-Z]+[0-2]?)(?: [A-Z]+[0-2]?)*$/;
export function normaliseWords(words) {
  const out = Object.create(null); // keys such as constructor must not hit Object.prototype
  const isPhone = speechPhoneCheck();
  for (const k of Object.keys(words || {}).map((w) => w.normalize('NFC').toLowerCase()).sort()) {
    const src = Object.keys(words).find((w) => w.normalize('NFC').toLowerCase() === k);
    if (!WORD_PHONE.test(words[src]) || !words[src].split(' ').every(isPhone)) fail('de-patches.json: word ' + k + ' has bad phones');
    if (k in out) fail('de-patches.json: word ' + k + ' is listed twice');
    out[k] = words[src];
  }
  return out;
}

// files: { mapCsv, preTxt, postTxt } -> the de-rules.json object (strings stored NFC).
export function buildDeRules(files, patchDoc, commit) {
  const patched = applyDePatches({ map: files.mapCsv, post: files.postTxt }, patchDoc);
  const nfc = (pair) => [pair[0].normalize('NFC'), pair[1].normalize('NFC')];
  return {
    schema: 1,
    source: 'Epitran deu-Latn (https://github.com/dmort27/epitran at ' + commit + '), MIT, Copyright (c) 2016 David Mortensen;'
      + ' AuraGo patches P1-P22, the unstressed-prefix split, the suffix split with stressed endings and a word list (tools/speech-content/de-patches.json)',
    normalize: 'lowercase + NFD in; NFC out',
    map: parseEpitranMap(patched.map).map(nfc),
    pre: compileEpitranRules(files.preTxt).map(nfc),
    post: compileEpitranRules(patched.post).map(nfc),
    words: normaliseWords(patchDoc.words),
  };
}

export function deRulesText(rules) {
  const arr = (items) => (items.length ? '[\n' + items.map((x) => '    ' + JSON.stringify(x)).join(',\n') + '\n  ]' : '[]');
  return '{\n'
    + '  "schema": ' + rules.schema + ',\n'
    + '  "source": ' + JSON.stringify(rules.source) + ',\n'
    + '  "normalize": ' + JSON.stringify(rules.normalize) + ',\n'
    + '  "map": ' + arr(rules.map) + ',\n'
    + '  "pre": ' + arr(rules.pre) + ',\n'
    + '  "post": ' + arr(rules.post) + ',\n'
    + '  "words": ' + (Object.keys(rules.words).length ? '{\n' + Object.entries(rules.words).map(([k, v]) => '    ' + JSON.stringify(k) + ': ' + JSON.stringify(v)).join(',\n') + '\n  }' : '{}') + '\n'
    + '}\n';
}

// ---- NOTICE.txt sections 3-5 ------------------------------------------------------------------
const licenceMarker = (name, pin) => 'Licence (' + name + ', ' + pin.bytes + ' bytes, sha256 ' + pin.sha256 + '), verbatim:\n\n';
const epitranLicencePin = (e) => e.files.find((f) => f.path === EPI_LICENCE) || fail('sources.json: epitran has no ' + EPI_LICENCE);
const commitOf = (url) => (/\/([0-9a-f]{40})\//.exec(url) || fail('no commit in ' + url))[1];

export function textNotice(src, licences) {
  const c = src.cmudict, e = src.epitran, n = src.nrl;
  const lic = (s) => (s.endsWith('\n') ? s : s + '\n');
  return '3. cmudict.bin - CMU Pronouncing Dictionary\n\n'
    + 'Source: https://github.com/cmusphinx/cmudict at ' + commitOf(c.url) + ' (cmudict.dict).\n'
    + 'Repacked into the CMUD v1 format; first pronunciation of each headword only.\n'
    + licenceMarker('LICENSE', c.license) + lic(licences.cmudict)
    + '\n'
    + '4. de-rules.json - German rules adapted from Epitran\n\n'
    + 'Source: https://github.com/dmort27/epitran at ' + e.commit + '\n'
    + '(' + [EPI_MAP, EPI_PRE, EPI_POST].join(', ') + ').\n'
    + 'AuraGo modifications: patches P1-P22, the unstressed-prefix split, the suffix split with stressed endings, and a list of\n'
    + 'common words with fixed pronunciations, listed in tools/speech-content/de-patches.json.\n'
    + licenceMarker('LICENSE.txt', epitranLicencePin(e)) + lic(licences.epitran)
    + '\n'
    + '5. English letter-to-sound fallback\n\n'
    + 'NRL Report 7948 (Elovitz, Johnson, McHugh, Shore, 1976), from John A. Wasser\'s 1985 C port\n'
    + '(comp.sources.unix, March 1985: ' + n.url + ').\n'
    + 'Wasser\'s public-domain statement:\n\n'
    + WASSER.map((l) => '    ' + l).join('\n') + '\n\n'
    + 'Ported to JavaScript in synth-studio-speech-lexicon.js; left-context first-character check fixed.\n';
}

// Replaces sections 3-5 (from "3. cmudict.bin - " up to "6. " or the end) or inserts them.
export function spliceNotice(notice, section) {
  const text = notice.replace(/\r\n/g, '\n');
  const sixFrom = (from) => { const m = /^6\. /m.exec(text.slice(from)); return m ? from + m.index : -1; };
  const start = text.search(/^3\. cmudict\.bin - /m);
  if (start >= 0) {
    const end = sixFrom(start);
    return text.slice(0, start) + section + (end >= 0 ? '\n' + text.slice(end) : '');
  }
  const six = sixFrom(0);
  if (six >= 0) return text.slice(0, six) + section + '\n' + text.slice(six);
  return text.replace(/\n*$/, '\n\n') + section;
}

function noticeRegion(notice) {
  const text = notice.replace(/\r\n/g, '\n');
  const start = text.search(/^3\. cmudict\.bin - /m);
  if (start < 0) return null;
  const m = /^6\. /m.exec(text.slice(start));
  return m ? text.slice(start, start + m.index - 1) : text.slice(start);
}

export function noticeProblems(notice, src) {
  const region = noticeRegion(notice);
  if (region === null) return ['NOTICE.txt: section "3. cmudict.bin - CMU Pronouncing Dictionary" is missing'];
  const buf = Buffer.from(region, 'utf8');
  const texts = {};
  const problems = [];
  for (const [key, name, pin] of [['cmudict', 'LICENSE', src.cmudict.license], ['epitran', 'LICENSE.txt', epitranLicencePin(src.epitran)]]) {
    const marker = Buffer.from(licenceMarker(name, pin), 'utf8');
    const at = buf.indexOf(marker);
    if (at < 0) { problems.push('NOTICE.txt: no verbatim ' + key + ' licence block'); continue; }
    const body = buf.subarray(at + marker.length, at + marker.length + pin.bytes);
    if (sha256(body) !== pin.sha256) { problems.push('NOTICE.txt: the ' + key + ' licence text is not the pinned file'); continue; }
    texts[key] = body.toString('utf8');
  }
  if (problems.length) return problems;
  if (region !== textNotice(src, texts)) return ['NOTICE.txt: sections 3-5 differ from the generated text; run node scripts/build-speech-content.mjs'];
  return [];
}

// ---- sources.json: plan 1's readSources/writeSources own the file; this code only validates ----------
function textGroups(src) {
  for (const g of TEXT_GROUPS) if (!src || !src[g]) fail('sources.json: group ' + g + ' is missing');
  const { cmudict: c, epitran: e, nrl: n } = src;
  for (const url of [c.url, c.license.url, e.raw, n.url]) if (!/^https:\/\//.test(url)) fail('sources.json: not an https URL: ' + url);
  if (!e.raw.includes(e.commit)) fail('sources.json: epitran.raw does not hold epitran.commit');
  for (const p of [EPI_MAP, EPI_PRE, EPI_POST, EPI_LICENCE]) if (!e.files.some((f) => f.path === p)) fail('sources.json: epitran.files has no ' + p);
  if (!Array.isArray(e.verify)) fail('sources.json: epitran.verify must be a list');
  return src;
}

function readPatches(e) {
  const segs = String(e.patches).split('/');
  if (segs.some((s) => s === '' || s === '.' || s === '..')) fail('sources.json: bad patches path');
  return JSON.parse(fs.readFileSync(path.join(ROOT, ...segs), 'utf8'));
}

// ---- cache (downloads, redirect refusal, size caps and verified fetch come from plan 1) -----------------
function cachePath(group, p) {
  const segs = String(p).split('/');
  if (segs.some((s) => s === '' || s === '.' || s === '..')) fail('bad cache path ' + p);
  return path.join(TEXT_CACHE, group, ...segs);
}

const readCached = (file, sha) => { const b = readIf(file); return b && sha256(b) === sha ? b : null; };

const epitranTexts = (got) => ({
  mapCsv: got.get(EPI_MAP).toString('utf8'),
  preTxt: got.get(EPI_PRE).toString('utf8'),
  postTxt: got.get(EPI_POST).toString('utf8'),
});

// ---- group entry points -------------------------------------------------------------------------------
// The sources.json of plan 1 holds every group; a group handed in by GROUPS is checked together with the others.
function withGroup(name, group) {
  const src = { ...readSources(), [name]: group };
  return textGroups(src);
}

async function buildCmudict(c) {
  withGroup('cmudict', c);
  const dict = await fetchVerified(c.url, c.sha256, c.bytes, cachePath('cmudict', 'cmudict.dict'));
  await fetchVerified(c.license.url, c.license.sha256, c.license.bytes, cachePath('cmudict', 'LICENSE'));
  const parsed = parseCmudict(dict.toString('utf8'));
  const raw = packCmud(parsed.entries);
  if (raw.length !== c.payloadBytes || sha256(raw) !== c.payloadSha256) {
    fail('cmudict: packed payload ' + raw.length + ' bytes, sha256 ' + sha256(raw) + '; pinned ' + c.payloadBytes + ', ' + c.payloadSha256);
  }
  const binFile = path.join(VENDOR, c.out);
  if (cmudictProblems(readIf(binFile), c).length === 0) {
    console.log('cmudict: ' + rel(binFile) + ' is up to date (' + parsed.entries.length + ' headwords)');
  } else {
    const gz = gzipSync(raw, { level: 9 });
    if (gz.length > c.maxBytes) fail('cmudict: gzip is ' + gz.length + ' bytes, over ' + c.maxBytes);
    writeAtomic(binFile, gz);
    console.log('cmudict: wrote ' + rel(binFile) + ', ' + gz.length + ' bytes (' + parsed.entries.length + ' headwords, payload ' + raw.length + ' bytes)');
  }
}

// The epitran build also writes NOTICE.txt sections 3-5, which cover all three text groups.
async function buildEpitran(e) {
  const src = withGroup('epitran', e);
  const { cmudict: c } = src;
  const patchDoc = readPatches(e);
  const cmuLicence = await fetchVerified(c.license.url, c.license.sha256, c.license.bytes, cachePath('cmudict', 'LICENSE'));
  const got = new Map();
  for (const f of e.files) got.set(f.path, await fetchVerified(e.raw + f.path, f.sha256, f.bytes, cachePath('epitran', f.path)));
  for (const f of e.verify) await fetchVerified(e.raw + f.path, f.sha256, f.bytes, cachePath('epitran', f.path));
  console.log('epitran: verify-only pins ok (' + e.verify.map((f) => f.path).join(', ') + ')');
  const rules = buildDeRules(epitranTexts(got), patchDoc, e.commit);
  const text = deRulesText(rules);
  const deFile = path.join(VENDOR, e.out);
  const old = readIf(deFile);
  if (!old || old.toString('utf8') !== text) writeAtomic(deFile, Buffer.from(text, 'utf8'));
  const deSha = sha256(Buffer.from(text, 'utf8'));
  console.log('epitran: ' + rel(deFile) + ' sha256 ' + deSha + ' (' + rules.map.length + ' map keys, ' + rules.pre.length + ' pre rules, ' + rules.post.length + ' post rules)');
  if (deSha !== e.outSha256) console.log('epitran: ' + e.out + ' is not the pinned ' + e.outSha256 + '; run node scripts/build-speech-content.mjs --pin');
  if (!fs.existsSync(NOTICE)) fail(rel(NOTICE) + ' is missing; plan 1 writes its heading and sections 1-2');
  const cur = fs.readFileSync(NOTICE, 'utf8').replace(/\r\n/g, '\n');
  const next = spliceNotice(cur, textNotice(src, { cmudict: cmuLicence.toString('utf8'), epitran: got.get(EPI_LICENCE).toString('utf8') }));
  if (next === cur) console.log('NOTICE.txt: sections 3-5 up to date');
  else { writeAtomic(NOTICE, Buffer.from(next, 'utf8')); console.log('NOTICE.txt: sections 3-5 written'); }
}

async function buildNrl(n) {
  withGroup('nrl', n);
  await fetchVerified(n.url, n.sha256, n.bytes, cachePath('nrl', '004962.html'));
  console.log('nrl: provenance page ok (' + n.bytes + ' bytes)');
}

function checkCmudict(c, problems) {
  try { withGroup('cmudict', c); } catch (err) { problems.push(err.message); return; }
  problems.push(...cmudictProblems(readIf(path.join(VENDOR, c.out)), c));
}

function checkEpitran(e, problems) {
  let src;
  try { src = withGroup('epitran', e); } catch (err) { problems.push(err.message); return; }
  const start = problems.length;
  let patchDoc = null;
  try { patchDoc = readPatches(e); } catch (err) { problems.push('epitran: de-patches.json: ' + err.message); }
  const de = readIf(path.join(VENDOR, e.out));
  if (!de) problems.push('epitran: ' + e.out + ' is missing');
  else if (sha256(de) !== e.outSha256) problems.push('epitran: ' + e.out + ' sha256 ' + sha256(de) + ', pinned ' + e.outSha256);
  const got = new Map(e.files.map((f) => [f.path, readCached(cachePath('epitran', f.path), f.sha256)]));
  let rederived = false;
  if (de && patchDoc && [...got.values()].every(Boolean)) {
    try {
      if (deRulesText(buildDeRules(epitranTexts(got), patchDoc, e.commit)) !== de.toString('utf8')) {
        problems.push('epitran: ' + e.out + ' is not what the cached Epitran files and de-patches.json give');
      }
      rederived = true;
    } catch (err) { problems.push('epitran: ' + err.message); }
  }
  for (const f of e.verify) {
    const file = cachePath('epitran', f.path);
    if (fs.existsSync(file) && sha256(fs.readFileSync(file)) !== f.sha256) problems.push('epitran: cached ' + f.path + ' does not match its pin');
  }
  if (!fs.existsSync(NOTICE)) problems.push(rel(NOTICE) + ' is missing');
  else problems.push(...noticeProblems(fs.readFileSync(NOTICE, 'utf8'), src));
  if (problems.length === start) {
    console.log('text: de-rules.json and NOTICE.txt sections 3-5 ok ('
      + (rederived ? 'de-rules.json re-derived from the cache' : 'Epitran files not cached; de-rules.json hash only') + ')');
  }
}

function checkNrl(n, problems) {
  try { withGroup('nrl', n); } catch (err) { problems.push(err.message); return; }
  const file = cachePath('nrl', '004962.html');
  if (fs.existsSync(file) && sha256(fs.readFileSync(file)) !== n.sha256) problems.push('nrl: cached provenance page does not match its pin');
}

// Plan 1 writes sources.json (writeSources) after every pin call; only epitran.outSha256 is re-pinned here.
// The cmudict payload pins and all download pins stay fixed: a drift there is a failure, not a re-pin.
function pinEpitran(e) {
  const de = readIf(path.join(VENDOR, e.out));
  if (!de) fail('pin: ' + e.out + ' is missing; run node scripts/build-speech-content.mjs first');
  e.outSha256 = sha256(de);
  console.log('text: pinned epitran.outSha256 ' + e.outSha256);
}

// ---- registration in plan 1's GROUPS (plan 1's main() reads GROUPS after importing this file) -------------
GROUPS.cmudict = { build: buildCmudict, check: checkCmudict, pin: () => {} };
GROUPS.epitran = { build: buildEpitran, check: checkEpitran, pin: pinEpitran };
GROUPS.nrl = { build: buildNrl, check: checkNrl, pin: () => {} };
