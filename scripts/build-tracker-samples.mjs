#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Synth Studio Tracker sample pack (plan 3): the ST-01..ST-10 sample disks from Aminet mods/inst
// become ui/js/vendor/tracker/st/st-NN.bin (concatenated signed 8-bit PCM) and st/index.json
// (plan 0 contract i). The network is used at build time only, for the archives pinned in
// tools/tracker-samples/sources.json. LHA (-lh0-, -lh4- .. -lh7-, header levels 0-2, CRC-16) is
// decoded here; IFF 8SVX and RAW are read by ui/js/desktop/apps/synth-studio-tracker-sample-codecs.js.
//
// Modes:
//   (none)    download the pinned archives (cached), convert, write st-NN.bin and index.json
//   --check   verify the committed pack against index.json, then re-derive it from the pinned archives
//             (cache, or a fresh download) and require byte-identical files. Every LHA member's CRC-16
//             is checked on decode, so this is also the end-to-end proof of the LHA decoder.
//   --pin     download every archive, prove it decodes with good CRCs, record bytes and SHA-256 in
//             tools/tracker-samples/sources.json
// Env: AURAGO_TRACKER_CACHE (default ~/.cache/aurago-tracker-wasm); archives are kept in <cache>/st/.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCES_FILE = path.join(ROOT, 'tools', 'tracker-samples', 'sources.json');
const OUT = path.join(ROOT, 'ui', 'js', 'vendor', 'tracker', 'st');
const CODECS_FILE = path.join(ROOT, 'ui', 'js', 'desktop', 'apps', 'synth-studio-tracker-sample-codecs.js');
const CACHE = path.join(process.env.AURAGO_TRACKER_CACHE || path.join(os.homedir(), '.cache', 'aurago-tracker-wasm'), 'st');
const MAX_PACK_BYTES = 16 * 1024 * 1024;
const MIN_SAMPLES_PER_DISK = 5;
const SKIP_NAME = /\.(info|readme|txt|doc|diz|guide|nfo)$/i;

function loadUmd(file) {
  const mod = { exports: {} };
  new Function('module', 'exports', fs.readFileSync(file, 'utf8'))(mod, mod.exports);
  return mod.exports;
}
const Codecs = loadUmd(CODECS_FILE);
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + b[o + 3] * 16777216;
const latin1 = (b, from, to) => { let s = ''; for (let i = from; i < to; i++) s += String.fromCharCode(b[i]); return s; };

// ---- CRC-16 (ARC: polynomial 0xA001 reflected, initial value 0), as LHA stores it ----------------

const CRC_TABLE = (() => {
  const t = new Uint16Array(256);
  for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xa001 : c >>> 1; t[i] = c; }
  return t;
})();
export function crc16(bytes) {
  let c = 0;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return c;
}

// ---- LZH (-lh4- .. -lh7-): static Huffman blocks with an LZ77 window ---------------------------

const METHODS = { '-lh4-': [12, 14, 4], '-lh5-': [13, 14, 4], '-lh6-': [15, 16, 5], '-lh7-': [16, 17, 5] };   // dicbit, np, pbit
const NC = 510, NT = 19, TBIT = 5, CBIT = 9;

class BitReader {
  constructor(buf) { this.buf = buf; this.pos = 0; this.bit = 0; }
  one() {
      const byte = this.pos < this.buf.length ? this.buf[this.pos] : 0;   // LHA reads zeros past the end
      const b = (byte >> (7 - this.bit)) & 1;
      if (++this.bit === 8) { this.bit = 0; this.pos++; }
      return b;
  }
  bits(n) { let v = 0; for (let i = 0; i < n; i++) v = (v << 1) | this.one(); return v; }
}

// Canonical codes: by length, then by symbol, MSB first (the order of LHA's make_table).
function huffman(lengths) {
  const count = new Uint16Array(17), offs = new Uint16Array(18);
  for (let s = 0; s < lengths.length; s++) count[lengths[s]]++;
  count[0] = 0;
  for (let i = 1; i <= 16; i++) offs[i + 1] = offs[i] + count[i];
  const symbols = new Uint16Array(offs[17]), next = offs.slice();
  for (let s = 0; s < lengths.length; s++) if (lengths[s]) symbols[next[lengths[s]]++] = s;
  return { count, symbols };
}
function decodeSym(br, tree) {
  if (tree.single !== undefined) return tree.single;
  let code = 0, first = 0, index = 0;
  for (let len = 1; len <= 16; len++) {
      code |= br.one();
      const n = tree.count[len];
      if (code - first < n) return tree.symbols[index + code - first];
      index += n; first += n; first <<= 1; code <<= 1;
  }
  throw new Error('bad Huffman code');
}
function readPtLen(br, nn, nbit, special) {
  const n = br.bits(nbit);
  if (n === 0) return { single: br.bits(nbit) };
  if (n > nn) throw new Error('bad LZH table size');
  const len = new Uint8Array(nn);
  let i = 0;
  while (i < n) {
      let c = br.bits(3);
      if (c === 7) while (br.one()) c++;
      if (c > 16) throw new Error('bad LZH code length');
      len[i++] = c;
      if (i === special) { let z = br.bits(2); while (z-- > 0 && i < nn) len[i++] = 0; }
  }
  return huffman(len);
}
function readCLen(br, t) {
  const n = br.bits(CBIT);
  if (n === 0) return { single: br.bits(CBIT) };
  if (n > NC) throw new Error('bad LZH table size');
  const len = new Uint8Array(NC);
  let i = 0;
  while (i < n) {
      const c = decodeSym(br, t);
      if (c <= 2) {
          let z = c === 0 ? 1 : c === 1 ? br.bits(4) + 3 : br.bits(CBIT) + 20;
          while (z-- > 0 && i < NC) len[i++] = 0;
      } else len[i++] = c - 2;
  }
  return huffman(len);
}

export function decodeLzh(packed, method, size) {
  const m = METHODS[method];
  if (!m) throw new Error('unsupported LHA method ' + method);
  const np = m[1], pbit = m[2], br = new BitReader(packed), out = new Uint8Array(size);
  let pos = 0, block = 0, t = null, c = null, p = null;
  while (pos < size) {
      if (block === 0) {
          block = br.bits(16) || 65536;
          t = readPtLen(br, NT, TBIT, 3);
          c = readCLen(br, t);
          p = readPtLen(br, np, pbit, -1);
      }
      block--;
      const sym = decodeSym(br, c);
      if (sym < 256) { out[pos++] = sym; continue; }
      const len = sym - 253;   // THRESHOLD 3
      let d = decodeSym(br, p);
      if (d !== 0) d = (1 << (d - 1)) + br.bits(d - 1);
      const from = pos - d - 1;
      for (let k = 0; k < len && pos < size; k++, pos++) out[pos] = from + k >= 0 ? out[from + k] : 0x20;   // LHA pre-fills its window with spaces
  }
  return out;
}

// ---- LHA archive (header levels 0, 1, 2) --------------------------------------------------------

export function readLha(buf) {
  const b = buf, members = [];
  let off = 0;
  while (off < b.length && b[off] !== 0) {
      if (off + 24 > b.length) throw new Error('truncated LHA header at ' + off);
      const method = latin1(b, off + 2, off + 7);
      if (!/^-l[hz][0-9a-z]-$/.test(method)) throw new Error('not an LHA header at ' + off);
      const level = b[off + 20], size = u32(b, off + 11);
      let packed = u32(b, off + 7), name = '', dir = '', crc = 0, dataStart = 0;
      const ext = (p, next) => {
          if (p + next > b.length || next < 3) throw new Error('truncated LHA extended header at ' + p);
          const type = b[p], text = latin1(b, p + 1, p + next - 2);
          if (type === 1) name = text;
          else if (type === 2) { dir = text.replace(/\xff/g, '/'); if (dir && !dir.endsWith('/')) dir += '/'; }
      };
      if (level === 0 || level === 1) {
          const hsize = b[off] + 2;
          let sum = 0;
          for (let i = off + 2; i < off + hsize; i++) sum = (sum + b[i]) & 255;
          if (sum !== b[off + 1]) throw new Error('LHA header checksum mismatch at ' + off);
          const nlen = b[off + 21];
          name = latin1(b, off + 22, off + 22 + nlen);
          crc = u16(b, off + 22 + nlen);
          let p = off + hsize;
          if (level === 1) {
              for (let next = u16(b, p - 2); next > 0; next = u16(b, p - 2)) { ext(p, next); packed -= next; p += next; }
          }
          dataStart = p;
      } else if (level === 2) {
          if (off + 26 > b.length) throw new Error('truncated LHA header at ' + off);
          const hsize = u16(b, off);
          if (hsize < 26 || off + hsize > b.length) throw new Error('bad LHA level-2 header size ' + hsize + ' at ' + off);
          crc = u16(b, off + 21);
          let p = off + 26;
          for (let next = u16(b, off + 24); next > 0; next = u16(b, p - 2)) { ext(p, next); p += next; }
          dataStart = off + hsize;
      } else throw new Error('unsupported LHA header level ' + level + ' at ' + off);
      const full = (dir + name).replace(/\\/g, '/');
      if (packed < 0 || dataStart + packed > b.length) throw new Error('truncated LHA member ' + full);
      const raw = b.subarray(dataStart, dataStart + packed);
      if (method === '-lhd-') members.push({ path: full, method, dir: true, data: new Uint8Array(0) });
      else {
          let data;
          try { data = method === '-lh0-' ? Uint8Array.from(raw) : decodeLzh(raw, method, size); }
          catch (err) { throw new Error(full + ': ' + err.message); }
          if (data.length !== size) throw new Error(full + ': size mismatch');
          if (crc16(data) !== crc) throw new Error('CRC mismatch in ' + full + ' (' + method + ')');
          members.push({ path: full, method, dir: false, data });
      }
      off = dataStart + packed;
  }
  return members;
}

// ---- members -> samples ---------------------------------------------------------------------------

const isIcon = (d) => d.length >= 2 && d[0] === 0xe3 && d[1] === 0x10;
function isText(d) {
  if (d.length > 65536) return false;
  let printable = 0, newline = false;
  for (let i = 0; i < d.length; i++) { const c = d[i]; if (c === 10 || c === 13) newline = true; if (c === 9 || c === 10 || c === 13 || (c >= 32 && c < 127)) printable++; }
  return newline && printable >= d.length * 0.95;
}
const byName = (a, b) => { const x = a.name.toLowerCase(), y = b.name.toLowerCase(); return x < y ? -1 : x > y ? 1 : a.name < b.name ? -1 : a.name > b.name ? 1 : 0; };

// IFF 8SVX is parsed (VHDR loop and rate, the header never becomes sound); files without an IFF
// header are RAW signed 8-bit. Icons, texts, folders and other IFF types are skipped.
export function convertMembers(members, skipped = []) {
  const files = members.filter((m) => !m.dir && m.data.length > 0 && !SKIP_NAME.test(m.path) && !isIcon(m.data) && !isText(m.data));
  const first = files.length ? files[0].path.split('/')[0] : '';
  const strip = files.length && files.every((f) => f.path.includes('/') && f.path.split('/')[0] === first) ? first.length + 1 : 0;
  const out = [];
  for (const f of files) {
      const kind = Codecs.sniff(f.data);
      if (kind === 'iff' || kind === 'wav') { skipped.push(f.path + ': ' + kind); continue; }
      let s;
      try {
          s = kind === '8svx' ? Codecs.parse8svx(f.data)
              : { pcm: new Int8Array(f.data.buffer, f.data.byteOffset, f.data.byteLength).slice(), loopStart: 0, loopLength: 0, rate: Codecs.RAW_RATE };
      } catch (err) { skipped.push(f.path + ': ' + err.message); continue; }
      if (!s.pcm.length) { skipped.push(f.path + ': empty'); continue; }
      const loop = Codecs.fitLoop(s.loopStart, s.loopLength, s.pcm.length);
      out.push({ name: f.path.slice(strip), pcm: s.pcm, loopStart: loop.loopStart, loopLength: loop.loopLength, rate: s.rate, kind });
  }
  return out.sort(byName);
}

// ---- pack -------------------------------------------------------------------------------------------

async function fetchVerified(url, expected, dest) {
  if (fs.existsSync(dest)) {
      const have = fs.readFileSync(dest);
      if (sha256(have) === expected) return have;
  }
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error('download failed ' + res.status + ': ' + url);
  const buf = Buffer.from(await res.arrayBuffer());
  const got = sha256(buf);
  if (got !== expected) throw new Error('SHA-256 mismatch for ' + url + ': got ' + got + ', want ' + expected);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest + '.part', buf);
  fs.renameSync(dest + '.part', dest);
  return buf;
}

function indexText(index) {
  const disk = (d) => '    {"id": ' + JSON.stringify(d.id) + ', "file": ' + JSON.stringify(d.file) + ', "bytes": ' + d.bytes
      + ', "sha256": ' + JSON.stringify(d.sha256) + ', "samples": [\n' + d.samples.map((s) => '      ' + JSON.stringify(s)).join(',\n') + '\n    ]}';
  return '{\n  "schema": 1,\n  "source": ' + JSON.stringify(index.source) + ',\n  "disks": [\n' + index.disks.map(disk).join(',\n') + '\n  ]\n}\n';
}

async function derive(sources) {
  const disks = [], files = new Map();
  let total = 0;
  for (const d of sources.disks) {
      if (!d.sha256) throw new Error('tools/tracker-samples/sources.json: ' + d.id + ' has no sha256; run node scripts/build-tracker-samples.mjs --pin first');
      const arc = await fetchVerified(d.url, d.sha256, path.join(CACHE, d.id + '.lha'));
      const skipped = [];
      const samples = convertMembers(readLha(arc), skipped);
      for (const s of skipped) console.warn('  skipped ' + d.id + '/' + s);
      if (samples.length < MIN_SAMPLES_PER_DISK) throw new Error(d.id + ': only ' + samples.length + ' samples; unexpected archive layout');
      const list = [], parts = [];
      let offset = 0;
      for (const s of samples) {
          list.push({ name: s.name, offset, length: s.pcm.length, loopStart: s.loopStart, loopLength: s.loopLength, rate: s.rate });
          parts.push(Buffer.from(s.pcm.buffer, s.pcm.byteOffset, s.pcm.length));
          offset += s.pcm.length;
      }
      const bin = Buffer.concat(parts), file = d.id + '.bin';
      total += bin.length;
      files.set(file, bin);
      disks.push({ id: d.id, file, bytes: bin.length, sha256: sha256(bin), samples: list });
  }
  if (total > MAX_PACK_BYTES) throw new Error('sample pack is ' + total + ' bytes, above the ' + MAX_PACK_BYTES + '-byte guard');
  const index = { schema: 1, source: 'Aminet mods/inst st-NN.lha', disks };
  files.set('index.json', Buffer.from(indexText(index), 'utf8'));
  return { index, files };
}

async function build(sources) {
  const { index, files } = await derive(sources);
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of fs.readdirSync(OUT)) if (/^st-\d\d\.bin$/.test(f) && !files.has(f)) fs.rmSync(path.join(OUT, f));
  for (const [name, buf] of files) fs.writeFileSync(path.join(OUT, name), buf);
  let total = 0, count = 0;
  for (const d of index.disks) { total += d.bytes; count += d.samples.length; console.log(d.id + ': ' + d.samples.length + ' samples, ' + d.bytes + ' bytes'); }
  console.log('tracker samples: wrote ' + count + ' samples, ' + total + ' bytes of PCM to ui/js/vendor/tracker/st/');
}

async function check(sources) {
  const problems = [], indexPath = path.join(OUT, 'index.json');
  if (!fs.existsSync(indexPath)) throw new Error('missing ' + indexPath + '; run node scripts/build-tracker-samples.mjs');
  const committed = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
  let count = 0, total = 0;
  for (const d of committed.disks) {
      const p = path.join(OUT, d.file);
      if (!fs.existsSync(p)) { problems.push('missing ' + d.file); continue; }
      const bin = fs.readFileSync(p);
      if (bin.length !== d.bytes || sha256(bin) !== d.sha256) problems.push(d.file + ' does not match index.json');
      for (const s of d.samples) {
          if (s.offset + s.length > bin.length) problems.push(d.id + '/' + s.name + ' lies outside ' + d.file);
          if (s.loopLength > 2 && s.loopStart + s.loopLength > s.length) problems.push(d.id + '/' + s.name + ' has a loop past its end');
      }
      count += d.samples.length;
      total += d.bytes;
  }
  const listed = new Set(['index.json', ...committed.disks.map((d) => d.file)]);
  for (const f of fs.readdirSync(OUT)) if (!listed.has(f)) problems.push('unlisted file ' + f);
  const { files } = await derive(sources);
  for (const [name, buf] of files) {
      const p = path.join(OUT, name);
      let have = fs.existsSync(p) ? fs.readFileSync(p) : null;
      if (have && name.endsWith('.json')) have = Buffer.from(have.toString('utf8').replace(/\r\n/g, '\n'), 'utf8');
      if (!have || !have.equals(buf)) problems.push(name + ' differs from the output re-derived from the pinned archives');
  }
  if (problems.length) throw new Error('tracker samples check failed:\n  ' + problems.join('\n  '));
  console.log('tracker samples: check ok (' + committed.disks.length + ' disks, ' + count + ' samples, ' + total + ' bytes)');
}

async function pin(sources) {
  for (const d of sources.disks) {
      const res = await fetch(d.url, { redirect: 'follow' });
      if (!res.ok) throw new Error('download failed ' + res.status + ': ' + d.url);
      const buf = Buffer.from(await res.arrayBuffer());
      const members = readLha(buf);   // proves the download is a complete LHA archive with good CRCs
      const samples = convertMembers(members);
      d.bytes = buf.length;
      d.sha256 = sha256(buf);
      fs.mkdirSync(CACHE, { recursive: true });
      fs.writeFileSync(path.join(CACHE, d.id + '.lha'), buf);
      console.log(d.id + ': ' + buf.length + ' bytes, ' + members.length + ' members, ' + samples.length + ' samples, sha256 ' + d.sha256);
  }
  fs.writeFileSync(SOURCES_FILE, JSON.stringify(sources, null, 2) + '\n');
  console.log('pinned ' + sources.disks.length + ' archives in tools/tracker-samples/sources.json');
}

async function main(argv) {
  const mode = argv[0] || 'build';
  if (argv.length > 1 || !['build', '--check', '--pin'].includes(mode)) throw new Error('usage: node scripts/build-tracker-samples.mjs [--check | --pin]');
  const sources = JSON.parse(fs.readFileSync(SOURCES_FILE, 'utf8'));
  if (mode === '--pin') return pin(sources);
  if (mode === '--check') return check(sources);
  return build(sources);
}

const self = fileURLToPath(import.meta.url);
const invoked = process.argv[1] ? path.resolve(process.argv[1]) : '';
const same = process.platform === 'win32' ? invoked.toLowerCase() === self.toLowerCase() : invoked === self;
if (same) main(process.argv.slice(2)).catch((err) => { console.error(err && err.message ? err.message : err); process.exit(1); });
