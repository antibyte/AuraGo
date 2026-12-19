// Unit tests of the parent model source and model line (ui/js/desktop/apps/wasbas/wasbas-models.js, S2-T11).
// A fake api, fetch and crypto.subtle stand in for the server: nothing is downloaded.
// Run: node scripts/wasbas/test-models-unit.mjs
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
const { MODELS, requiredModels, verify, sha256Hex } = IDE.modelsUtil;
const NEEDLE = MODELS.models.needle3;
const WASM = MODELS.engine.files['cactus.wasm'];

const hexBytes = hex => Uint8Array.from(hex.match(/../g), h => parseInt(h, 16));
// The fake digest answers the pinned checksum of the buffer's size when the first byte is 1, else zeros.
const subtle = {
  async digest(alg, buf) {
    assert.equal(alg, 'SHA-256');
    const view = new Uint8Array(buf);
    if (view[0] !== 1) return new Uint8Array(32).buffer;
    return hexBytes(buf.byteLength === WASM.size ? WASM.sha256 : NEEDLE.sha256).buffer;
  },
};
function bytesOf(size, first) {
  const buf = new ArrayBuffer(size);
  new Uint8Array(buf)[0] = first;
  return buf;
}

function harness({ downloads = true, answer = true, good = true, listStates } = {}) {
  const calls = { fetch: [], api: [], posts: [], show: [], asks: [] };
  let listN = 0;
  const states = listStates || [
    { state: 'missing' },
    { state: 'downloading', loaded: 1000 },
    { state: 'downloading', loaded: 5000000 },
    { state: 'ready' },
  ];
  const api = async (url, opts) => {
    calls.api.push([url, opts && opts.method || 'GET']);
    if (url === '/api/wasbas/models/download') return { started: true };
    const entry = states[Math.min(listN++, states.length - 1)];
    return { downloads, models: [Object.assign({ name: 'needle3', size: NEEDLE.size, sha256: NEEDLE.sha256 }, entry)] };
  };
  const doFetch = async url => {
    calls.fetch.push(url);
    if (url === '/js/vendor/wasbas/cactus.wasm') return okBody(() => bytesOf(WASM.size, 1));
    if (url.startsWith('/api/wasbas/models/file?name=needle3')) return okBody(() => bytesOf(NEEDLE.size, good ? 1 : 2));
    return { status: 404 };
  };
  const status = {
    show: (state, info) => calls.show.push([state, info]),
    ask: async (name, size) => { calls.asks.push([name, size]); return answer; },
    clear() {},
  };
  const source = IDE.createModelSource({ api, t: k => k, status, fetch: doFetch, subtle, pollMs: 0 });
  const run = async () => {
    const posted = [];
    await source.start(['wb_ai.complete', 'wb.print'], 'run-1', (m, transfer) => posted.push({ m, transfer }));
    return posted;
  };
  return { calls, source, run, rewind: () => { listN = 0; } };
}

// A same-origin answer with an announced length, as the model store requires it.
function okBody(make) {
  return { status: 200, headers: { get: k => (k === 'content-length' ? String(make().byteLength) : null) }, arrayBuffer: async () => make() };
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('requiredModels reads the host imports', () => {
  assert.deepEqual(requiredModels(['wb_ai.complete']), ['needle3']);
  assert.deepEqual(requiredModels(['wb.x', 'wb_ai.embed']), ['needle3']);
  assert.deepEqual(requiredModels(['wb_ai.ready']), []);
  assert.deepEqual(requiredModels(null), []);
  assert.deepEqual(requiredModels(['wb_ai.describe', 'wb_ai.transcribe', 'wb_ai.complete']), ['needle3', 'whistle', 'mirage']);
  assert.deepEqual(requiredModels(['wb_ai.describe', 'wb_ai.ready', 'wb_ai.embed', 'wb_ai.complete']), ['needle3', 'mirage']);
  assert.deepEqual(requiredModels(['wb_ai.transcribe', 'wb.print']), ['whistle']);
});

test('two models ask twice, in order and one at a time; a declined whistle fails whistle only', async () => {
  const WHISTLE = MODELS.models.whistle;
  const sub = { async digest(alg, buf) { const v = new Uint8Array(buf); return hexBytes(v[0] === 1 ? (buf.byteLength === WASM.size ? WASM.sha256 : NEEDLE.sha256) : '00'.repeat(32)).buffer; } };
  const downloaded = new Set();
  const releases = [];
  const asks = [];
  const status = { show() {}, clear() {}, ask: name => { asks.push(name); return new Promise(resolve => releases.push(resolve)); } };
  const api = async (url, opts) => {
    if (url === '/api/wasbas/models/download') { downloaded.add(JSON.parse(opts.body).name); return { started: true }; }
    return { downloads: true, models: ['needle3', 'whistle'].map(name => ({ name, state: downloaded.has(name) ? 'ready' : 'missing' })) };
  };
  const doFetch = async url => (okBody(() => bytesOf(url.includes('cactus.wasm') ? WASM.size : NEEDLE.size, 1)));
  const source = IDE.createModelSource({ api, t: k => k, status, fetch: doFetch, subtle: sub, pollMs: 0 });
  const posted = [];
  const done = source.start(['wb_ai.transcribe', 'wb_ai.complete'], 'run-2m', m => posted.push(m));
  await new Promise(r => setTimeout(r, 5));
  assert.deepEqual(asks, ['needle3'], 'the second question waits for the first answer');
  releases[0](true);
  await new Promise(r => setTimeout(r, 10));
  assert.deepEqual(asks, ['needle3', 'whistle']);
  releases[1](false);
  await done;
  const models = posted.filter(m => m.type === 'wb:ai-model');
  assert.deepEqual(models.map(m => [m.name, m.error || 'bytes']), [['needle3', 'bytes'], ['whistle', 'declined']]);
  assert.equal(posted.find(m => m.type === 'wb:ai-progress').total, NEEDLE.size + WHISTLE.size);
});

test('a declined first model does not stop the second question', async () => {
  const asks = [];
  const status = { show() {}, clear() {}, ask: async name => { asks.push(name); return false; } };
  const api = async () => ({ downloads: true, models: [] });
  const doFetch = async () => (okBody(() => bytesOf(WASM.size, 1)));
  const source = IDE.createModelSource({ api, t: k => k, status, fetch: doFetch, subtle, pollMs: 0 });
  const posted = [];
  await source.start(['wb_ai.describe', 'wb_ai.complete'], 'run-3', m => posted.push(m));
  assert.deepEqual(asks, ['needle3', 'mirage']);
  assert.deepEqual(posted.filter(m => m.type === 'wb:ai-model').map(m => [m.name, m.error]), [['needle3', 'declined'], ['mirage', 'declined']]);
});

test('verify compares the SHA-256 with the real crypto.subtle', async () => {
  const buf = new TextEncoder().encode('abc').buffer;
  const sha = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
  assert.equal(await verify(buf, sha), true);
  assert.equal(await verify(buf, sha.replace('ba', 'bb')), false);
});

test('the pure-JS SHA-256 matches known digests, crypto and padding edges', async () => {
  const sha = data => createHash('sha256').update(data).digest('hex');
  assert.equal(await sha256Hex(new Uint8Array(0)), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(await sha256Hex(new TextEncoder().encode('abc')), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  const pattern = Uint8Array.from({ length: 1 << 20 }, (_, i) => (i * 31 + (i >> 8)) & 255);
  assert.equal(await sha256Hex(pattern.buffer), sha(pattern));
  for (const n of [1, 55, 56, 63, 64, 65, 119, 120, 128, 1000]) {
    const d = Uint8Array.from({ length: n }, (_, i) => (i * 7 + 3) & 255);
    assert.equal(await sha256Hex(d), sha(d), 'length ' + n);
  }
  let yields = 0;
  await sha256Hex(pattern, async () => { yields++; });
  assert.ok(yields >= 1, 'it yields between chunks');
});

test('verify and the model source work through the fallback when crypto.subtle is missing', async () => {
  const data = new TextEncoder().encode('abc').buffer;
  const sha = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
  assert.equal(await verify(data, sha, 'js'), true);
  assert.equal(await verify(data, sha.replace('ba', 'bb'), 'js'), false);
  const wasm = Uint8Array.from({ length: WASM.size }, (_, i) => i & 255);
  const calls = [];
  const api = async url => ({ downloads: true, models: [] });
  const doFetch = async url => { calls.push(url); return okBody(() => wasm.buffer.slice(0)); };
  const source = IDE.createModelSource({ api, t: k => k, status: { show() {}, ask: async () => false, clear() {} }, fetch: doFetch, subtle: 'js', pollMs: 0 });
  const posted = [];
  await source.start(['wb_ai.complete'], 'run-js', m => posted.push(m));
  // The test bytes are not the pinned engine: the fallback must reject them like crypto.subtle would.
  assert.equal(posted.some(m => m.type === 'wb:ai-engine'), false);
  assert.equal(posted.filter(m => m.type === 'wb:ai-model')[0].error, 'failed');
});

test('ask, download, progress and ready post the engine and a model copy', async () => {
  const h = harness();
  const posted = await h.run();
  assert.deepEqual(h.calls.asks, [['needle3', NEEDLE.size]]);
  assert.deepEqual(h.calls.api.filter(c => c[1] === 'POST'), [['/api/wasbas/models/download', 'POST']]);
  assert.equal(posted[0].m.type, 'wb:ai-engine');
  assert.equal(posted[0].m.wasm.byteLength, WASM.size);
  assert.deepEqual(posted[0].transfer, [posted[0].m.wasm]);
  const model = posted.find(p => p.m.type === 'wb:ai-model');
  assert.equal(model.m.name, 'needle3');
  assert.equal(model.m.bytes.byteLength, NEEDLE.size);
  assert.deepEqual(model.transfer, [model.m.bytes]);
  const progress = posted.filter(p => p.m.type === 'wb:ai-progress').map(p => p.m);
  assert.ok(progress.length >= 2);
  let prev = 0;
  for (const p of progress) {
    assert.ok(Number.isInteger(p.loaded) && p.loaded >= prev && p.loaded <= p.total, JSON.stringify(p));
    assert.equal(p.total, NEEDLE.size);
    prev = p.loaded;
  }
  assert.equal(progress.at(-1).loaded, NEEDLE.size);
  assert.ok(h.calls.show.some(([s]) => s === 'progress'));
  assert.equal(posted.indexOf(model) > posted.findIndex(p => p.m.type === 'wb:ai-progress'), true);
});

test('Not now posts declined and downloads nothing', async () => {
  const h = harness({ answer: false, listStates: [{ state: 'missing' }] });
  const posted = await h.run();
  assert.deepEqual(posted.filter(p => p.m.type === 'wb:ai-model').map(p => p.m), [{ type: 'wb:ai-model', name: 'needle3', error: 'declined' }]);
  assert.ok(h.calls.show.some(([s]) => s === 'declined'));
  assert.equal(h.calls.api.filter(c => c[1] === 'POST').length, 0);
  // A decline holds for the run only: the next run asks again.
  await h.run();
  assert.equal(h.calls.asks.length, 2);
});

test('a question cleared by stop or re-run is not in this run and the next run asks again', async () => {
  const calls = { asks: 0, api: 0 };
  const releases = [];
  const status = {
    show() {},
    clear() {},
    ask: () => { calls.asks++; return new Promise(resolve => { releases.push(resolve); }); },
  };
  const api = async url => {
    if (url === '/api/wasbas/models/download') return { started: true };
    return { downloads: true, models: [{ name: 'needle3', state: calls.asks >= 3 ? 'ready' : 'missing' }] };
  };
  const doFetch = async url => url.includes('cactus.wasm') ? okBody(() => bytesOf(WASM.size, 1)) : okBody(() => bytesOf(NEEDLE.size, 1));
  const source = IDE.createModelSource({ api, t: k => k, status, fetch: doFetch, subtle, pollMs: 0 });
  const posted = [];
  const first = source.start(['wb_ai.complete'], 'run-1', m => posted.push(m));
  await new Promise(r => setTimeout(r, 5));
  assert.equal(calls.asks, 1);
  source.stop(); // stop while the question is open
  releases[0](false); // the cleared bar resolves "not in this run"
  await first;
  assert.equal(posted.some(m => m.type === 'wb:ai-model'), false);
  const second = source.start(['wb_ai.complete'], 'run-2', m => posted.push(m));
  await new Promise(r => setTimeout(r, 5));
  assert.equal(calls.asks, 2, 'the next run asks again');
  // A re-run without stop() in between drops the open question too.
  const third = source.start(['wb_ai.complete'], 'run-3', m => posted.push(m));
  await new Promise(r => setTimeout(r, 5));
  assert.equal(calls.asks, 3);
  releases[1](false); // the bar of run 2 was cleared by run 3
  await second;
  releases[2](true);
  await third;
  assert.equal(posted.filter(m => m.type === 'wb:ai-model').length, 1);
});

test('consent covers one attempt: a failed download asks again, a good one is remembered', async () => {
  const h = harness({ good: false });
  await h.run();
  assert.equal(h.calls.asks.length, 1);
  h.rewind();
  await h.run();
  assert.equal(h.calls.asks.length, 2, 'a checksum failure asks again');
  const ok = harness();
  await ok.run();
  await ok.run();
  assert.equal(ok.calls.asks.length, 1, 'a finished download is not asked again');
});

test('the model line resolves a cleared question as not in this run', async () => {
  class El {
    constructor() { this.children = []; this.dataset = {}; this.attrs = {}; this.parentNode = null; this.hidden = false; }
    setAttribute(k, v) { this.attrs[k] = v; }
    append(...els) { for (const e of els) this.appendChild(e); }
    appendChild(e) { e.parentNode = this; this.children.push(e); return e; }
    insertBefore(e) { return this.appendChild(e); }
    addEventListener() {}
    remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(c => c !== this); this.parentNode = null; }
    focus() {}
    querySelector() { return null; }
  }
  globalThis.document = { createElement: () => new El() };
  const host = new El();
  const node = new El();
  host.appendChild(node);
  const line = IDE.createModelStatus(host, node, k => k);
  const a = line.ask('needle3', NEEDLE.size);
  line.clear();
  assert.equal(await a, false);
  const b = line.ask('needle3', NEEDLE.size);
  const c = line.ask('needle3', NEEDLE.size); // a newer question replaces the open one
  assert.equal(await b, false);
  line.clear();
  assert.equal(await c, false);
  delete globalThis.document;
});

test('C1: needle3 declined and mirage failing its checksum name both models', async () => {
  const MIRAGE = MODELS.models.mirage;
  const shown = [];
  const status = { show: (state, info) => shown.push([state, info.name]), clear() {}, ask: async name => name !== 'needle3' };
  const sub = { async digest(alg, buf) { const v = new Uint8Array(buf); return hexBytes(v[0] === 1 && buf.byteLength === WASM.size ? WASM.sha256 : '00'.repeat(32)).buffer; } };
  const api = async url => (url === '/api/wasbas/models/download' ? { started: true } : { downloads: true, models: [{ name: 'mirage', state: 'ready' }, { name: 'needle3', state: 'missing' }] });
  const doFetch = async url => (okBody(() => bytesOf(url.includes('cactus.wasm') ? WASM.size : MIRAGE.size, 1)));
  const source = IDE.createModelSource({ api, t: k => k, status, fetch: doFetch, subtle: sub, pollMs: 0 });
  const posted = [];
  await source.start(['wb_ai.describe', 'wb_ai.complete'], 'run-c1', m => posted.push(m));
  assert.deepEqual(posted.filter(m => m.type === 'wb:ai-model').map(m => [m.name, m.error]), [['needle3', 'declined'], ['mirage', 'checksum']]);
  assert.deepEqual(shown, [['declined', 'needle3'], ['failed', 'mirage']]);
  class El {
    constructor() { this.children = []; this.dataset = {}; this.hidden = false; this.textContent = ''; this.parentNode = null; }
    setAttribute() {}
    appendChild(e) { e.parentNode = this; this.children.push(e); return e; }
    insertBefore(e) { return this.appendChild(e); }
  }
  globalThis.document = { createElement: () => new El() };
  const host = new El();
  const node = host.appendChild(new El());
  const line = IDE.createModelStatus(host, node, (k, v) => k.replace('wasbas.models.', '') + ' ' + v.name);
  const chip = host.children.find(c => c !== node);
  for (const [state, name] of shown) line.show(state, { name });
  assert.equal(chip.textContent, 'declined needle3 failed mirage');
  delete globalThis.document;
});

test('S3: a yes covers one attempt: stop during the download, the next run asks again', async () => {
  let downloading = false;
  let asks = 0;
  const status = { show() {}, clear() {}, ask: async () => { asks++; return true; } };
  const api = async url => {
    if (url === '/api/wasbas/models/download') { downloading = true; return { started: true }; }
    return { downloads: true, models: [{ name: 'needle3', state: downloading ? 'downloading' : 'missing', loaded: 10 }] };
  };
  const doFetch = async () => (okBody(() => bytesOf(WASM.size, 1)));
  const source = IDE.createModelSource({ api, t: k => k, status, fetch: doFetch, subtle, pollMs: 5 });
  const first = source.start(['wb_ai.complete'], 'run-s3a', () => {});
  await new Promise(r => setTimeout(r, 40));
  assert.equal(asks, 1);
  assert.equal(downloading, true, 'the download runs');
  source.stop(); // stop during the download
  await first;
  downloading = false; // the server dropped it
  const second = source.start(['wb_ai.complete'], 'run-s3b', () => {});
  await new Promise(r => setTimeout(r, 40));
  assert.equal(asks, 2, 'the accepted question did not carry over');
  source.stop();
  await second;
  // Stopped again: still no carry-over.
  downloading = false;
  const third = source.start(['wb_ai.complete'], 'run-s3c', () => {});
  await new Promise(r => setTimeout(r, 40));
  assert.equal(asks, 3);
  source.stop();
  await third;
});

test('downloads off posts offline', async () => {
  const h = harness({ downloads: false });
  const posted = await h.run();
  assert.deepEqual(posted.filter(p => p.m.type === 'wb:ai-model').map(p => p.m.error), ['offline']);
  assert.ok(h.calls.show.some(([s, i]) => s === 'offline' && i.name === 'needle3'));
  assert.equal(h.calls.asks.length, 0);
});

test('a checksum mismatch posts checksum and keeps no copy', async () => {
  const h = harness({ good: false, listStates: [{ state: 'ready' }] });
  const posted = await h.run();
  assert.deepEqual(posted.filter(p => p.m.type === 'wb:ai-model').map(p => p.m.error), ['checksum']);
  assert.equal(posted.some(p => p.m.bytes), false);
});

test('a second run reuses the session copy without fetching', async () => {
  const h = harness({ listStates: [{ state: 'ready' }] });
  await h.run();
  const fetches = h.calls.fetch.length, apis = h.calls.api.length;
  const posted = await h.run();
  assert.equal(h.calls.fetch.length, fetches);
  assert.equal(h.calls.api.length, apis);
  const [engine, model] = posted.filter(p => p.m.type === 'wb:ai-engine' || p.m.type === 'wb:ai-model');
  assert.equal(engine.m.wasm.byteLength, WASM.size);
  assert.equal(model.m.bytes.byteLength, NEEDLE.size);
});

test('a program without text jobs sources nothing, and stop drops a run', async () => {
  const h = harness();
  const none = [];
  await h.source.start(['wb_ai.ready'], 'run-2', m => none.push(m));
  assert.deepEqual(none, []);
  assert.equal(h.calls.fetch.length, 0);
  const posted = [];
  const running = h.source.start(['wb_ai.complete'], 'run-3', m => posted.push(m));
  h.source.stop();
  await running;
  assert.equal(posted.some(m => m.type === 'wb:ai-model' || m.type === 'wb:ai-progress'), false);
});

test('the model line asks with two buttons and only a trusted click agrees', async () => {
  class FakeElement {
    constructor(tag) { this.tag = tag; this.children = []; this.dataset = {}; this.attrs = {}; this.listeners = {}; this.hidden = false; this.textContent = ''; this.parentNode = null; }
    setAttribute(k, v) { this.attrs[k] = v; }
    append(...els) { for (const e of els) this.appendChild(e); }
    appendChild(e) { e.parentNode = this; this.children.push(e); return e; }
    insertBefore(e) { e.parentNode = this; this.children.push(e); return e; }
    addEventListener(type, fn) { this.listeners[type] = fn; }
    remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(c => c !== this); this.parentNode = null; }
    contains(e) { return e === this || this.children.some(c => c.contains(e)); }
    closest() { return this; }
    focus() { this.focused = true; }
    querySelector() { return null; }
  }
  globalThis.Element = FakeElement;
  globalThis.document = { createElement: tag => new FakeElement(tag) };
  const host = new FakeElement('div');
  const node = new FakeElement('span');
  host.appendChild(node);
  const line = IDE.createModelStatus(host, node, (k, v) => k + (v ? JSON.stringify(v) : ''));
  const chip = host.children.find(c => c !== node);
  assert.equal(chip.attrs.role, 'status');
  assert.equal(chip.hidden, true);
  line.show('progress', { percent: 40 });
  assert.equal(chip.hidden, false);
  assert.match(chip.textContent, /wasbas\.models\.progress/);
  line.show('declined', { name: 'needle3' });
  line.show('failed', { name: 'needle3' });
  assert.match(chip.textContent, /declined/, 'a failed status keeps the more specific reason');
  assert.equal(chip.dataset.state, 'declined');
  line.show('progress', { percent: 50 });
  line.show('ready');
  assert.match(chip.textContent, /declined/, 'a later state of another model does not hide the failure');
  line.show('failed', { name: 'mirage' });
  assert.equal(chip.dataset.state, 'failed');
  assert.match(chip.textContent, /declined.*needle3.*failed.*mirage|needle3.*declined.*mirage/s);
  assert.ok(chip.textContent.indexOf('needle3') < chip.textContent.indexOf('mirage'), 'catalogue order');
  line.clear();
  line.show('failed', { name: 'mirage' });
  line.show('offline', { name: 'whistle' });
  line.show('declined', { name: 'needle3' });
  assert.deepEqual(['needle3', 'whistle', 'mirage'].map(n => chip.textContent.indexOf(n)).every((at, i, a) => at >= 0 && (i === 0 || at > a[i - 1])), true, 'three models, catalogue order, arrival order does not matter');
  assert.equal(chip.title.split('\n').length, 3, 'the title lists one model per line');
  assert.equal(chip.dataset.state, 'failed');
  line.clear();
  const answer = line.ask('needle3', NEEDLE.size);
  const bar = host.children.find(c => c.attrs.role === 'alertdialog');
  assert.ok(bar);
  const buttons = bar.children.filter(c => c.tag === 'button');
  assert.equal(buttons.length, 2);
  assert.equal(buttons[1].focused, true, "Not now gets the focus");
  assert.notEqual(buttons[0].focused, true);
  bar.listeners.click({ isTrusted: false, target: buttons[0] });
  assert.equal(host.children.includes(bar), true, 'an untrusted click does nothing');
  bar.listeners.click({ isTrusted: true, target: buttons[0] });
  assert.equal(await answer, true);
  assert.equal(host.children.includes(bar), false);
  line.clear();
  assert.equal(chip.hidden, true);
  delete globalThis.document;
  delete globalThis.Element;
});

test('C-F1: a later question keeps the earlier declined model on the line', async () => {
  class El {
    constructor() { this.children = []; this.dataset = {}; this.attrs = {}; this.parentNode = null; this.hidden = false; this.textContent = ''; }
    setAttribute(k, v) { this.attrs[k] = v; }
    append(...els) { for (const e of els) this.appendChild(e); }
    appendChild(e) { e.parentNode = this; this.children.push(e); return e; }
    insertBefore(e) { return this.appendChild(e); }
    addEventListener() {}
    remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(c => c !== this); this.parentNode = null; }
    focus() {}
    querySelector() { return null; }
  }
  globalThis.document = { createElement: () => new El() };
  const host = new El();
  const node = host.appendChild(new El());
  const line = IDE.createModelStatus(host, node, (k, v) => k.replace('wasbas.models.', '') + ' ' + (v && v.name || ''));
  const chip = host.children.find(c => c !== node);
  line.show('declined', { name: 'needle3' });
  const q = line.ask('whistle', MODELS.models.whistle.size);
  assert.equal(chip.textContent, 'declined needle3', 'the question does not drop the earlier entry');
  line.clear();
  assert.equal(await q, false);
  assert.equal(chip.hidden, true, 'a plain clear still empties the line for the next run');
  delete globalThis.document;
});

test('S-F7: a throwing digest fails that model only', async () => {
  const MIRAGE = MODELS.models.mirage;
  const sub = {
    async digest(alg, buf) {
      const v = new Uint8Array(buf);
      if (v[0] === 9) throw new Error('digest rejected');
      return hexBytes(buf.byteLength === WASM.size ? WASM.sha256 : NEEDLE.sha256).buffer;
    },
  };
  const status = { show() {}, clear() {}, ask: async () => true };
  const api = async () => ({ downloads: true, models: [{ name: 'mirage', state: 'ready' }, { name: 'needle3', state: 'ready' }] });
  const doFetch = async url => (okBody(() => bytesOf(url.includes('cactus.wasm') ? WASM.size : url.includes('mirage') ? MIRAGE.size : NEEDLE.size, url.includes('mirage') ? 9 : 1)));
  const source = IDE.createModelSource({ api, t: k => k, status, fetch: doFetch, subtle: sub, pollMs: 0 });
  const posted = [];
  await source.start(['wb_ai.describe', 'wb_ai.complete'], 'run-f7', m => posted.push(m));
  assert.deepEqual(posted.filter(m => m.type === 'wb:ai-model').map(m => [m.name, m.error || 'bytes']), [['needle3', 'bytes'], ['mirage', 'checksum']]);
});

test('S-F8: a body that cannot stream is checked by its announced length before it is read', async () => {
  let read = 0;
  const run = async headers => {
    const doFetch = async url => url.includes('cactus.wasm')
      ? okBody(() => bytesOf(WASM.size, 1))
      : { status: 200, headers, arrayBuffer: async () => { read++; return bytesOf(NEEDLE.size, 1); } };
    const source = IDE.createModelSource({ api: async () => ({}), t: k => k, status: { show() {}, clear() {} }, fetch: doFetch, subtle, backend: true });
    const posted = [];
    await source.start(['wb_ai.complete'], 'run-f8', m => posted.push(m));
    return posted.filter(m => m.type === 'wb:ai-model').map(m => m.error || 'bytes');
  };
  assert.deepEqual(await run({ get: k => (k === 'content-length' ? String(NEEDLE.size + 1) : null) }), ['checksum']);
  assert.deepEqual(await run(undefined), ['network']);
  assert.equal(read, 0, 'nothing was read for either refusal');
  assert.deepEqual(await run({ get: k => (k === 'content-length' ? String(NEEDLE.size) : null) }), ['bytes']);
  assert.equal(read, 1);
});

test('DS-F3: a compressed or missing answer without a stream is refused before it is decoded', async () => {
  let read = 0;
  const run = async make => {
    const doFetch = async url => url.includes('cactus.wasm')
      ? okBody(() => bytesOf(WASM.size, 1))
      : make(() => { read++; return bytesOf(NEEDLE.size, 1); });
    const source = IDE.createModelSource({ api: async () => ({}), t: k => k, status: { show() {}, clear() {} }, fetch: doFetch, subtle, backend: true });
    const posted = [];
    await source.start(['wb_ai.complete'], 'run-f3', m => posted.push(m));
    return posted.filter(m => m.type === 'wb:ai-model').map(m => m.error || 'bytes');
  };
  const headers = h => ({ get: k => h[k] === undefined ? null : h[k] });
  const answer = h => get => ({ status: 200, headers: headers(h), arrayBuffer: async () => get() });
  assert.deepEqual(await run(answer({ 'content-length': String(NEEDLE.size), 'content-encoding': 'gzip' })), ['network']);
  assert.equal(read, 0, 'a compressed body is never decoded');
  assert.deepEqual(await run(answer({ 'content-length': String(NEEDLE.size), 'content-encoding': 'identity' })), ['bytes']);
});

test('DS-F3: the file route and the engine route stop at the pinned size', async () => {
  const stream = (size, extra) => {
    let sent = 0;
    return {
      status: 200,
      headers: { get: () => null },
      body: { getReader: () => ({ read: async () => {
        if (sent >= size + extra) return { done: true };
        const n = Math.min(65536, size + extra - sent);
        sent += n;
        return { done: false, value: new Uint8Array(n) };
      }, cancel: async () => { sent = Infinity; } }) },
    };
  };
  const run = async extra => {
    const doFetch = async url => url.includes('cactus.wasm') ? okBody(() => bytesOf(WASM.size, 1)) : stream(NEEDLE.size, extra);
    const source = IDE.createModelSource({ api: async () => ({}), t: k => k, status: { show() {}, clear() {} }, fetch: doFetch, subtle, backend: true });
    const posted = [];
    await source.start(['wb_ai.complete'], 'run-f3b', m => posted.push(m));
    return posted.filter(m => m.type === 'wb:ai-model').map(m => m.error || 'bytes');
  };
  assert.deepEqual(await run(1), ['checksum'], 'one byte over the pinned size is refused');
  assert.deepEqual(await run(-1), ['network'], 'a short body is a network failure');
  const engineFetch = async () => stream(WASM.size, 1);
  const source = IDE.createModelSource({ api: async () => ({}), t: k => k, status: { show() {}, clear() {} }, fetch: engineFetch, subtle, backend: true });
  const posted = [];
  await source.start(['wb_ai.complete'], 'run-f3c', m => posted.push(m));
  assert.ok(posted.some(m => m.type === 'wb:ai-model' && m.error === 'failed'), 'an oversized engine fails the run');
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
console.log('models unit: ' + tests.length + ' tests passed');
