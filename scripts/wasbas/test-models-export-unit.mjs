// Unit tests of the model modes of the parent model source (ui/js/desktop/apps/wasbas/wasbas-models.js, S4-T12):
// embed, remote, host with a backend, the browser cache, the bound and the abort signal. A dummy catalogue with
// tiny models (needle3 = 64 bytes, whistle = 32 bytes, engine = 48 bytes) stands in for the real one; the fetch,
// the cache and the status line are fakes. Nothing touches a network.
// Run: node scripts/wasbas/test-models-export-unit.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
globalThis.window = globalThis;
const filename = path.join(ROOT, 'ui', 'js', 'desktop', 'apps', 'wasbas', 'wasbas-models.js');
vm.runInThisContext(readFileSync(filename, 'utf8'), { filename });
const IDE = globalThis.WasBasIDE;
const U = IDE.modelsUtil;

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const fill = (size, seed) => Uint8Array.from({ length: size }, (_, i) => (i * 7 + seed) & 255);
const ENGINE = fill(48, 1);
const A = fill(64, 2); // needle3 in the dummy catalogue
const B = fill(32, 3); // whistle
const catalog = {
  engine: { version: 't', revision: 'r', files: { 'cactus.wasm': { size: ENGINE.length, sha256: sha(ENGINE) } } },
  models: {
    needle3: { repo: 'Org/needle', revision: 'rev1', file: 'needle3.cact', size: A.length, sha256: sha(A) },
    whistle: { repo: 'Org/whistle', revision: 'rev2', file: 'whistle.cact', size: B.length, sha256: sha(B) },
  },
};
const KEY_A = 'https://wasbas-models.invalid/' + sha(A);
const b64 = bytes => Buffer.from(bytes).toString('base64');
const wait = ms => new Promise(r => setTimeout(r, ms));
const COMPLETE = ['wb_ai.complete'];
const BOTH = ['wb_ai.complete', 'wb_ai.transcribe'];

function fakeCaches({ failOpen = false } = {}) {
  const store = new Map();
  const log = { puts: [], deletes: [], matches: [] };
  const cache = {
    async match(key) { log.matches.push(key); const r = store.get(key); return r ? r.clone() : undefined; },
    async put(key, res) { log.puts.push(key); store.set(key, res); },
    async delete(key) { log.deletes.push(key); return store.delete(key); },
  };
  return { store, log, cache, open: async () => { if (failOpen) throw new Error('no cache'); return cache; } };
}
function fakeStatus({ answer = true } = {}) {
  const log = { asks: [], shows: [], notes: [] };
  return {
    log,
    show: (state, info) => log.shows.push([state, info]),
    clear() {},
    ask: async (...args) => { log.asks.push(args); return answer; },
    note: key => log.notes.push(key),
  };
}
function pageOf(map) {
  return { getElementById: id => (id in map ? { textContent: map[id] } : null) };
}
async function runSource(extra, imports = COMPLETE) {
  const status = extra.status || fakeStatus();
  const posted = [];
  const source = IDE.createModelSource({ api: async () => ({}), t: k => k, status, subtle: globalThis.crypto.subtle, catalog, pollMs: 0, ...extra });
  await source.start(imports, 'run-1', (m, transfer) => posted.push({ m, transfer }));
  return { source, status, posted, models: posted.map(p => p.m).filter(m => m.type === 'wb:ai-model') };
}
const remoteFetch = (calls, body = A) => async (url, opts) => {
  calls.push([url, opts]);
  return new Response(body, { status: 200 });
};
const same = (bytes, view) => Buffer.compare(Buffer.from(bytes), Buffer.from(view)) === 0;

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('decodeBase64 with and without Uint8Array.fromBase64; wrong size or bad text is null', () => {
  const text = b64(A);
  const native = U.decodeBase64(text, A.length);
  const saved = Uint8Array.fromBase64;
  delete Uint8Array.fromBase64;
  try {
    const fallback = U.decodeBase64(text, A.length);
    assert.ok(same(A, fallback));
    assert.equal(U.decodeBase64(text, A.length - 1), null);
    assert.equal(U.decodeBase64(text.slice(0, -4), A.length), null);
    assert.equal(U.decodeBase64('!' + text.slice(1), A.length), null);
    assert.equal(U.decodeBase64(text.replace(/^(.{8})/, '$1\n'), A.length), null);
    assert.ok(same(B, U.decodeBase64(b64(B), B.length)));
  } finally {
    if (saved) Uint8Array.fromBase64 = saved;
  }
  if (native) assert.ok(same(A, native));
  assert.equal(U.decodeBase64('QUJD', 3).length, 3);
  assert.equal(U.decodeBase64(null, 3), null);
});

test('embed: engine and model come from the page, nothing is asked, held() is [engine]', async () => {
  const page = pageOf({ 'wb-engine': b64(ENGINE), 'wb-model-needle3': b64(A) });
  const fetches = [];
  const r = await runSource({ mode: 'embed', page, fetch: async (...a) => { fetches.push(a); return { status: 404 }; } });
  assert.equal(r.status.log.asks.length, 0);
  assert.equal(fetches.length, 0);
  assert.ok(same(ENGINE, new Uint8Array(r.posted.find(p => p.m.type === 'wb:ai-engine').m.wasm)));
  const model = r.models[0];
  assert.equal(model.name, 'needle3');
  assert.ok(same(A, new Uint8Array(model.bytes)));
  assert.deepEqual(r.source.held(), ['engine']);
});

test('embed: a missing element, a bad text and a wrong checksum fail that model only', async () => {
  const swapped = Uint8Array.from(B); swapped[0] ^= 1;
  const page = pageOf({ 'wb-engine': b64(ENGINE), 'wb-model-needle3': b64(A).slice(0, -4) + 'AAAA', 'wb-model-whistle': b64(swapped) });
  let r = await runSource({ mode: 'embed', page }, BOTH);
  assert.deepEqual(r.models.map(m => [m.name, m.error]), [['needle3', 'missing'], ['whistle', 'checksum']]);
  r = await runSource({ mode: 'embed', page: pageOf({ 'wb-engine': b64(ENGINE) }) }, COMPLETE);
  assert.deepEqual(r.models.map(m => [m.name, m.error]), [['needle3', 'missing']]);
  r = await runSource({ mode: 'embed', page: pageOf({ 'wb-engine': 'AAAA', 'wb-model-needle3': b64(A) }) }, COMPLETE);
  assert.deepEqual(r.models.map(m => [m.name, m.error]), [['needle3', 'failed']]);
});

test('remote: miss asks with the remote key, fetches the pinned URL, caches; a new source hits the cache', async () => {
  const caches = fakeCaches();
  const calls = [];
  const r = await runSource({ mode: 'remote', caches, fetch: remoteFetch(calls), page: pageOf({ 'wb-engine': b64(ENGINE) }) });
  assert.deepEqual(r.status.log.asks, [['needle3', A.length, 'wasbas.models.remote_notice']]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'https://huggingface.co/Org/needle/resolve/rev1/needle3.cact');
  const opts = calls[0][1];
  assert.equal(opts.mode, 'cors');
  assert.equal(opts.credentials, 'omit');
  assert.equal(opts.redirect, 'follow');
  assert.equal(opts.referrerPolicy, 'no-referrer');
  assert.equal(opts.headers, undefined);
  assert.ok(opts.signal && typeof opts.signal.aborted === 'boolean');
  assert.deepEqual(caches.log.puts, [KEY_A]);
  assert.ok(same(A, new Uint8Array(r.models[0].bytes)));
  assert.deepEqual(r.status.log.notes, []);
  const again = [];
  const r2 = await runSource({ mode: 'remote', caches, fetch: remoteFetch(again), page: pageOf({ 'wb-engine': b64(ENGINE) }) });
  assert.equal(r2.status.log.asks.length, 0);
  assert.equal(again.length, 0);
  assert.ok(same(A, new Uint8Array(r2.models[0].bytes)));
});

test('remote: a failing caches.open shows the no_cache note, and only then', async () => {
  const page = pageOf({ 'wb-engine': b64(ENGINE) });
  const r = await runSource({ mode: 'remote', caches: fakeCaches({ failOpen: true }), fetch: remoteFetch([]), page });
  assert.deepEqual(r.status.log.notes, ['wasbas.models.no_cache']);
  assert.ok(same(A, new Uint8Array(r.models[0].bytes)));
  const none = await runSource({ mode: 'remote', caches: null, fetch: remoteFetch([]), page });
  assert.deepEqual(none.status.log.notes, ['wasbas.models.no_cache']);
  const ok = await runSource({ mode: 'remote', caches: fakeCaches(), fetch: remoteFetch([]), page });
  assert.deepEqual(ok.status.log.notes, []);
});

test('remote: a poisoned cache entry never reaches the engine; it is deleted and fetched again', async () => {
  const page = pageOf({ 'wb-engine': b64(ENGINE) });
  for (const bad of [Uint8Array.from(A).fill(9), new Uint8Array(A.length + 5), new Uint8Array(3)]) {
    const caches = fakeCaches();
    caches.store.set(KEY_A, new Response(bad));
    const calls = [];
    const r = await runSource({ mode: 'remote', caches, fetch: remoteFetch(calls), page });
    assert.deepEqual(caches.log.deletes, [KEY_A], 'the bad hit is deleted');
    assert.equal(calls.length, 1, 'and fetched again in the same attempt');
    assert.equal(r.models.length, 1);
    assert.ok(same(A, new Uint8Array(r.models[0].bytes)), 'only verified bytes are posted');
    assert.ok(same(A, new Uint8Array(await caches.store.get(KEY_A).arrayBuffer())), 'the entry is replaced by the verified bytes');
  }
});

test('remote: a decline posts declined for the run and the next start asks again', async () => {
  const status = fakeStatus({ answer: false });
  const calls = [];
  const common = { mode: 'remote', status, caches: fakeCaches(), fetch: remoteFetch(calls), page: pageOf({ 'wb-engine': b64(ENGINE) }) };
  const source = IDE.createModelSource({ api: async () => ({}), t: k => k, subtle: globalThis.crypto.subtle, catalog, ...common });
  const posted = [];
  await source.start(COMPLETE, 'r1', m => posted.push(m));
  await source.start(COMPLETE, 'r2', m => posted.push(m));
  assert.deepEqual(posted.filter(m => m.type === 'wb:ai-model').map(m => m.error), ['declined', 'declined']);
  assert.equal(status.log.asks.length, 2);
  assert.equal(calls.length, 0);
  assert.ok(status.log.shows.some(([s]) => s === 'declined'));
});

test('remote: one byte too many ends with checksum and stops reading; a short body is a network failure', async () => {
  const page = pageOf({ 'wb-engine': b64(ENGINE) });
  let pulled = 0;
  const long = async () => {
    const stream = new ReadableStream({
      pull(ctl) { pulled++; if (pulled > 50) return ctl.close(); ctl.enqueue(new Uint8Array(A.length / 2 + 1)); },
    });
    return new Response(stream, { status: 200 });
  };
  let r = await runSource({ mode: 'remote', caches: fakeCaches(), fetch: long, page });
  assert.deepEqual(r.models.map(m => m.error), ['checksum']);
  assert.ok(pulled < 10, 'the read stopped at the first excess chunk');
  r = await runSource({ mode: 'remote', caches: fakeCaches(), fetch: remoteFetch([], A.subarray(0, 10)), page });
  assert.deepEqual(r.models.map(m => m.error), ['network']);
  assert.ok(r.status.log.shows.some(([s]) => s === 'remote_offline'));
  r = await runSource({ mode: 'remote', caches: fakeCaches(), fetch: async () => { throw new TypeError('x'); }, page });
  assert.deepEqual(r.models.map(m => m.error), ['network']);
  const flipped = Uint8Array.from(A); flipped[0] ^= 1;
  r = await runSource({ mode: 'remote', caches: fakeCaches(), fetch: remoteFetch([], flipped), page });
  assert.deepEqual(r.models.map(m => m.error), ['checksum']);
});

test('bound: start with both models, then with one, keeps the engine and that model only', async () => {
  const caches = fakeCaches();
  const calls = [];
  const status = fakeStatus();
  const fetch = async (url, opts) => { calls.push(url); return new Response(url.includes('whistle') ? B : A, { status: 200 }); };
  const source = IDE.createModelSource({ api: async () => ({}), t: k => k, status, subtle: globalThis.crypto.subtle, catalog, mode: 'remote', caches, fetch, page: pageOf({ 'wb-engine': b64(ENGINE) }) });
  await source.start(BOTH, 'r1', () => {});
  assert.deepEqual(source.held(), ['engine', 'needle3', 'whistle']);
  await source.start(COMPLETE, 'r2', () => {});
  assert.deepEqual(source.held(), ['engine', 'needle3']);
  await source.start(['wb.print'], 'r3', () => {});
  assert.deepEqual(source.held(), ['engine']);
});

test('host with a backend: 404 is missing, a good answer is verified and cached, nothing is asked', async () => {
  const page = pageOf({ 'wb-engine': b64(ENGINE) });
  const seen = [];
  const fetch = async (url, opts) => { seen.push([url, opts]); return url === '/wb/models/needle3' ? new Response(A, { status: 200 }) : new Response('', { status: 404 }); };
  const r = await runSource({ mode: 'host', backend: true, caches: fakeCaches(), fetch, page }, BOTH);
  assert.deepEqual(r.models.map(m => [m.name, m.error || 'bytes']), [['needle3', 'bytes'], ['whistle', 'missing']]);
  assert.equal(r.status.log.asks.length, 0);
  assert.equal(seen[0][1].credentials, 'same-origin');
  assert.ok(seen.every(([, o]) => o && o.signal));
});

test('stop aborts every network read of the source', async () => {
  // remote fetch
  const signals = [];
  const pending = (url, opts) => new Promise((resolve, reject) => {
    signals.push(opts.signal);
    opts.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
  });
  const page = pageOf({ 'wb-engine': b64(ENGINE) });
  let source = IDE.createModelSource({ api: async () => ({}), t: k => k, status: fakeStatus(), subtle: globalThis.crypto.subtle, catalog, mode: 'remote', caches: fakeCaches(), fetch: pending, page });
  let posted = [];
  let done = source.start(COMPLETE, 'r1', m => posted.push(m));
  await wait(20);
  assert.equal(signals.length, 1);
  assert.equal(signals[0].aborted, false);
  source.stop();
  assert.equal(signals[0].aborted, true);
  await done;
  assert.equal(posted.some(m => m.type === 'wb:ai-model'), false);
  // the engine fetch, the server list, the download POST, the poll and the file GET of the AuraGo flow
  const seen = [];
  const api = async (url, opts) => {
    seen.push([url, opts && opts.signal]);
    if (url === '/api/wasbas/models/download') return { started: true };
    return { downloads: true, models: [{ name: 'needle3', state: seen.length < 4 ? 'missing' : 'ready', loaded: 1 }] };
  };
  const get = async (url, opts) => { seen.push([url, opts && opts.signal]); return new Response(url.includes('cactus') ? ENGINE : A, { status: 200 }); };
  source = IDE.createModelSource({ api, t: k => k, status: fakeStatus(), subtle: globalThis.crypto.subtle, catalog, fetch: get, pollMs: 0 });
  posted = [];
  await source.start(COMPLETE, 'r2', m => posted.push(m));
  assert.ok(posted.some(m => m.type === 'wb:ai-model' && m.bytes));
  assert.ok(seen.length >= 5);
  assert.ok(seen.every(([, sig]) => sig && typeof sig.aborted === 'boolean'), 'every read carries a signal');
  assert.equal(new Set(seen.map(([, sig]) => sig)).size, 1, 'one signal for the run');
  const all = seen.map(([, sig]) => sig);
  source.stop();
  assert.ok(all.every(sig => sig.aborted));
});

test('modes, sizes and the remote URL', () => {
  assert.deepEqual(U.modelModes('native'), ['embed']);
  assert.deepEqual(U.modelModes('html'), ['embed', 'remote']);
  assert.deepEqual(U.modelModes('install'), ['host']);
  assert.equal(U.modelSize(['needle3'], catalog), A.length);
  const real = U.MODELS.models.needle3.size;
  assert.equal(U.embedEstimate(['needle3'], 0), Math.ceil((real + 1409412) * 4 / 3) + 4 * 1048576);
  assert.equal(U.embedEstimate(['needle3'], 300), Math.ceil((real + 1409412) * 4 / 3) + 400 + 4 * 1048576);
  assert.equal(U.NATIVE_MAX, 128 * 1048576);
  assert.equal(U.REMOTE_HOSTS, 'https://huggingface.co https://*.huggingface.co https://*.hf.co');
  assert.match(U.remoteURL('needle3'), /^https:\/\/huggingface\.co\/Cactus-Compute\/needle3\/resolve\/[0-9a-f]{40}\/needle3\.cact$/);
  assert.equal(U.remoteURL('../x'), '');
});

test('toBase64 round-trips through decodeBase64, with the FileReader path too', async () => {
  const saved = globalThis.FileReader;
  globalThis.FileReader = class { // a minimal stand-in: Node has no FileReader
    readAsDataURL(blob) {
      blob.arrayBuffer().then(buf => { this.result = 'data:application/octet-stream;base64,' + Buffer.from(buf).toString('base64'); this.onload(); });
    }
  };
  const proto = Uint8Array.prototype;
  const had = Object.getOwnPropertyDescriptor(proto, 'toBase64');
  if (had) delete proto.toBase64;
  try {
    assert.equal(await U.toBase64(A), b64(A));
    assert.ok(same(A, U.decodeBase64(await U.toBase64(A), A.length)));
  } finally {
    if (had) Object.defineProperty(proto, 'toBase64', had);
    if (saved) globalThis.FileReader = saved; else delete globalThis.FileReader;
  }
});

let failed = 0;
for (const [name, fn] of tests) {
  try {
    await fn();
    console.log('ok   ' + name);
  } catch (err) {
    failed++;
    console.log('FAIL ' + name + '\n  ' + (err && err.stack || err));
  }
}
if (failed) process.exit(1);
console.log('models export unit: ' + tests.length + ' tests passed');
