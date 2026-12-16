#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Synth Studio Retro Speech content (plan 0 contract 4m, P9): pinned build-time downloads and conversions into
// ui/js/vendor/speech/. Plan 1 owns the "roms" group; plan 2 adds the text groups to GROUPS.
//   node scripts/build-speech-content.mjs           download (cached), verify, write the outputs
//   node scripts/build-speech-content.mjs --check   verify the committed outputs, no network
//   node scripts/build-speech-content.mjs --pin     write the hashes of the cached downloads and outputs into sources.json
// Cache: AURAGO_SPEECH_CACHE (default ~/.cache/aurago-speech), downloads in dl/. A host that refuses Node's fetch can
// place the files there by hand (for example with curl -L -o); the pinned size and SHA-256 are checked either way.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SOURCES_FILE = path.join(ROOT, 'tools', 'speech-content', 'sources.json');
export const VENDOR = path.join(ROOT, 'ui', 'js', 'vendor', 'speech');
export const CACHE = process.env.AURAGO_SPEECH_CACHE || path.join(os.homedir(), '.cache', 'aurago-speech');
export const USER_AGENT = 'AuraGo-build-speech-content';
const PIN_CAP = 64 * 1024 * 1024;
const DOWNLOAD_GAP_MS = 250;

export const sha256 = (b) => createHash('sha256').update(b).digest('hex');
export const sha1 = (b) => createHash('sha1').update(b).digest('hex');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export function fail(message) { throw new Error(message); }

export function readSources() { return JSON.parse(fs.readFileSync(SOURCES_FILE, 'utf8')); }
export function writeSources(src) { fs.writeFileSync(SOURCES_FILE, JSON.stringify(src, null, 2) + '\n'); }

// ---- downloads: redirects are refused (a pin must not trust another host), bodies are capped while read ----
let lastDownload = 0;
export async function download(url, cap) {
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

export function writeAtomic(file, bytes) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.part', bytes);
  fs.renameSync(file + '.part', file);
}

export const cachePath = (url) => path.join(CACHE, 'dl', path.posix.basename(new URL(url).pathname));

// A cached file with the pinned hash is used as is; otherwise it is fetched and must match the pin.
export async function fetchVerified(url, sha, bytes, dest) {
  if (fs.existsSync(dest)) {
    const have = fs.readFileSync(dest);
    if (sha256(have) === sha) return have;
  }
  const got = await download(url, bytes);
  if (got.length !== bytes) fail(url + ': ' + got.length + ' bytes, pinned ' + bytes);
  if (sha256(got) !== sha) fail(url + ': sha256 ' + sha256(got) + ', pinned ' + sha);
  writeAtomic(dest, got);
  return got;
}

// ---- ROMs (plan 1) ----------------------------------------------------------------------------

const ROM_NOTICE = `ROM images for Synth Studio Retro Speech

sp0256a-al2.bin (2048 bytes, SHA-1 e60fcb5fa16ff3f3b69d36c7a6e955744d3feafc)
  ROM contents of the General Instrument SP0256-AL2 speech chip. Microchip Technology Inc. holds the
  copyright and owns the algorithms and data in it.
  In an email of 9 August 2007 Microchip's legal department told Joe Zbiciak: "Yes, you may distribute
  the ROM data specified below so long as you acknowledge Microchip's ownership of the algorithms."
  The email is addressed to him. It does not say that the permission covers other distributors. Included by decision of the AuraGo project owner.
  The email is quoted at https://k1.spdns.de/Vintage/Sinclair/82/Peripherals/Currah%20uSpeech/Technical%20Information/SP0256-AL2%20ROM%20Image%20COPY.html
  The bytes were taken from the data array in https://github.com/GmEsoft/SP0256_CTS256A-AL2 at
  7d10f77af79be549429b3371b9945b91bc1d5b49 (SP0256/sp0256_al2.cpp, offset 0, not bit-reversed).
  Only the ROM bytes are used. No code from that repository is shipped or compiled.

sc01a.bin (512 bytes, SHA-1 1d6da90b1807a01b5e186ef08476119a862b5e6d)
  ROM contents of the Votrax SC-01-A speech chip. Votrax was a division of Federal Screw Works.
  Neither the source repository nor the file states a copyright holder or a licence for the ROM
  contents; the licence status is unknown. Included by decision of the AuraGo project owner.
  Source: https://github.com/badvision/jace at 935697d0ee9d6972be5356be38fbc904bc4a0c6a
  (src/main/resources/jace/data/sc01a.bin).
`;

// The bytes of a C array: the text between "<array>[", "{" and "};", every 0xNN in order (the probe's rule).
export function bytesFromCArray(buf, convert) {
  const text = buf.toString('latin1');
  const at = text.indexOf(convert.array + '[');
  if (at < 0) fail('C array ' + convert.array + ' not found');
  const open = text.indexOf('{', at);
  const close = open < 0 ? -1 : text.indexOf('};', open);
  if (close < 0) fail('C array ' + convert.array + ' has no { ... };');
  const all = [...text.slice(open + 1, close).matchAll(/0x([0-9A-Fa-f]{2})/g)].map((m) => parseInt(m[1], 16));
  if (all.length < convert.offset + convert.length) fail('C array ' + convert.array + ' has ' + all.length + ' bytes, need ' + (convert.offset + convert.length));
  const out = Buffer.from(all.slice(convert.offset, convert.offset + convert.length));
  if (convert.bitReverse) {
    for (let i = 0; i < out.length; i++) {
      let b = out[i], r = 0;
      for (let k = 0; k < 8; k++) { r = (r << 1) | (b & 1); b >>= 1; }
      out[i] = r;
    }
  }
  return out;
}

const romOut = (e) => path.join(VENDOR, ...e.out.split('/'));
const romBytes = (e) => (e.convert ? e.convert.length : e.bytes);
const romSha256 = (e) => (e.convert ? e.outSha256 : e.sha256);
const romFromDownload = (e, dl) => (e.convert ? bytesFromCArray(dl, e.convert) : dl);

function romProblem(name, e, buf) {
  if (buf.length !== romBytes(e)) return name + ': ' + buf.length + ' bytes, want ' + romBytes(e);
  if (sha1(buf) !== e.outSha1) return name + ': SHA-1 ' + sha1(buf) + ', want ' + e.outSha1;
  if (sha256(buf) !== romSha256(e)) return name + ': SHA-256 ' + sha256(buf) + ', want ' + romSha256(e);
  return null;
}

async function buildRoms(group) {
  for (const [name, e] of Object.entries(group)) {
    const dl = await fetchVerified(e.url, e.sha256, e.bytes, cachePath(e.url));
    const out = romFromDownload(e, dl);
    const bad = romProblem(name, e, out);
    if (bad) fail(bad);
    writeAtomic(romOut(e), out);
    console.log('  ' + e.out + ': ' + out.length + ' bytes, SHA-1 ' + sha1(out));
  }
  writeAtomic(path.join(VENDOR, 'roms', 'NOTICE.txt'), Buffer.from(ROM_NOTICE, 'utf8'));
  console.log('  roms/NOTICE.txt');
}

function checkRoms(group, problems) {
  for (const [name, e] of Object.entries(group)) {
    const f = romOut(e);
    if (!fs.existsSync(f)) { problems.push('missing ' + e.out); continue; }
    const bad = romProblem(name, e, fs.readFileSync(f));
    if (bad) problems.push(bad);
  }
  const notice = path.join(VENDOR, 'roms', 'NOTICE.txt');
  if (!fs.existsSync(notice)) problems.push('missing roms/NOTICE.txt');
  else if (fs.readFileSync(notice, 'utf8').replace(/\r\n/g, '\n') !== ROM_NOTICE) problems.push('roms/NOTICE.txt differs from the text in build-speech-content.mjs');
}

async function pinRoms(group) {
  for (const [name, e] of Object.entries(group)) {
    const dest = cachePath(e.url);
    const dl = fs.existsSync(dest) ? fs.readFileSync(dest) : await download(e.url, PIN_CAP);
    writeAtomic(dest, dl);
    e.bytes = dl.length;
    e.sha256 = sha256(dl);
    const out = romFromDownload(e, dl);
    e.outSha1 = sha1(out);
    if (e.convert) e.outSha256 = sha256(out);
    console.log('  pinned ' + name + ': ' + e.bytes + ' bytes, output SHA-1 ' + e.outSha1);
  }
}

// Plan 2 adds its groups here. Each group has build(group), check(group, problems) and pin(group).
export const GROUPS = { roms: { build: buildRoms, check: checkRoms, pin: pinRoms } };

function checkNotices(problems) {
  const notice = path.join(VENDOR, 'NOTICE.txt');
  if (!fs.existsSync(notice)) problems.push('missing NOTICE.txt');
  else if (!fs.readFileSync(notice, 'utf8').startsWith('Synth Studio Retro Speech - third-party notices')) problems.push('NOTICE.txt lacks its heading');
}

async function main() {
  const args = process.argv.slice(2);
  for (const a of args) if (a !== '--check' && a !== '--pin') fail('unknown argument: ' + a);
  await import('./build-speech-content-text.mjs'); // plan 2: registers cmudict, epitran and nrl in GROUPS
  const src = readSources();
  if (src.schema !== 1) fail('sources.json schema ' + src.schema + ' != 1');
  const groups = Object.entries(GROUPS).map(([name, g]) => {
    if (!src[name]) fail('sources.json has no "' + name + '" group');
    return [name, g, src[name]];
  });
  if (args.includes('--check')) {
    const problems = [];
    for (const [, g, group] of groups) g.check(group, problems);
    checkNotices(problems);
    if (problems.length) fail('speech content check failed:\n  ' + problems.join('\n  '));
    console.log('speech content check ok: ' + groups.map(([name]) => name).join(', '));
    return;
  }
  if (args.includes('--pin')) {
    for (const [name, g, group] of groups) { console.log('pin ' + name); await g.pin(group); }
    writeSources(src);
    console.log('speech content pins written to tools/speech-content/sources.json');
    return;
  }
  for (const [name, g, group] of groups) { console.log('build ' + name); await g.build(group); }
  console.log('speech content written to ui/js/vendor/speech');
}

// Importing the file (tests, plan 2) must not run it.
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main().catch((err) => {
    console.error('build-speech-content: ' + ((err && err.message) || err));
    process.exit(1);
  });
}
