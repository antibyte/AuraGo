// Unit tests for the WasBas AI runtime (plan S2-T08): ai.js with a fake Worker, the scripted engine, the engine
// worker's createEngine with a fake Cactus, and the runner hook. No engine and no model file is needed.
// The shared canonical vectors are internal/wasbas/testdata/ai/vectors.json.
// Run: node scripts/wasbas/test-ai-unit.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { loadRuntime, REPO_ROOT, RUNTIME_DIR } from './node-host.mjs';

const R = loadRuntime();
for (const name of ['ai.js', 'screen-view.js', 'runner.js']) {
  const file = path.join(RUNTIME_DIR, name);
  vm.runInThisContext(readFileSync(file, 'utf8'), { filename: file });
}
R.loadedScripts.add('runtime/ai.js');
// ai-worker.js is a classic script that exports through module.exports; the repository is type module, so it is
// evaluated with its own module object.
const workerFile = path.join(RUNTIME_DIR, 'ai-worker.js');
const workerModule = { exports: {} };
vm.runInThisContext('(function (module) {' + readFileSync(workerFile, 'utf8') + '\n})', { filename: workerFile })(workerModule);
const worker = workerModule.exports;

const checks = [];
function check(name, fn) {
  checks.push({ name, fn });
}

// A fake Worker records what the runner posts and lets the test answer as the engine worker would.
class FakeWorker {
  constructor(url) {
    this.url = url;
    this.posted = [];
    this.terminated = false;
    FakeWorker.all.push(this);
  }
  postMessage(msg) {
    this.posted.push(msg);
  }
  terminate() {
    this.terminated = true;
  }
  emit(data) {
    this.onmessage({ data });
  }
}
FakeWorker.all = [];
globalThis.Worker = FakeWorker;
const blobs = [];
const revoked = [];
URL.createObjectURL = (blob) => {
  blobs.push(blob);
  return 'blob:fake/' + blobs.length;
};
URL.revokeObjectURL = (url) => revoked.push(url);

// moduleWith builds a wasm module that only imports wb_ai functions, enough for WebAssembly.Module.imports.
function moduleBytes(names) {
  const enc = new TextEncoder();
  const str = (s) => [s.length, ...enc.encode(s)];
  const entries = names.flatMap((n) => [...str('wb_ai'), ...str(n), 0, 0]);
  const imports = [names.length, ...entries];
  return Uint8Array.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, 1, 4, 1, 0x60, 0, 0, 2, imports.length, ...imports]);
}
const moduleWith = (names) => new WebAssembly.Module(moduleBytes(names));

const SCRIPT_BASE = 'https://host.example/js/wasbas/runtime/';

// newAi creates a host with ai.js installed. Strings cross the import boundary as table indexes: readStr and
// writeStr are replaced, which is all the wrapper of defineImport needs.
function newAi(options) {
  const o = Object.assign({ imports: ['complete', 'embed', 'ready_wait'], script: null, device: true }, options || {});
  const sent = [];
  const table = [''];
  const host = R.createHost({
    wasmModule: o.imports.length ? moduleWith(o.imports) : undefined,
    aiScript: o.script,
    device: o.device ? (msg) => sent.push(msg) : undefined,
    scriptBase: SCRIPT_BASE,
  });
  host.readStr = (p) => table[p];
  let last = '';
  host.writeStr = (v) => {
    last = String(v);
    return last.length;
  };
  const imp = host.imports.wb_ai;
  const S = (text) => {
    table.push(text);
    return table.length - 1;
  };
  const t = {
    host,
    imp,
    sent,
    complete: (text, tools = '[]') => imp.complete(S(text), 1, S(tools), 1, 7),
    embed: (text) => imp.embed(S(text), 1, 7),
    context: (text) => imp.context(S(text), 1),
    result: (id) => (imp.result(id), last),
    error: (id) => (imp.error(id), last),
    wait: (req) => {
      const got = [];
      host.awaiters.ai(req, (v) => got.push(v));
      return got;
    },
    worker: () => FakeWorker.all.at(-1),
    llm: (op, value, tokens, temp) => (imp.llm(S(op), 1, S(value), 1, S(''), 1, tokens, temp), last),
    S,
  };
  return t;
}

check('GGUF requests stay local to the active run and stream text until cancel or unload', () => {
  const t = newAi({ imports: ['llm'] });
  const call = (op, value = '', tokens = 32, temperature = 0.3) => t.llm(op, value, tokens, temperature);
  const respond = fields => t.host.aiDev.message({ type: 'wb:ai-llm', ...fields });
  assert.equal(call('start', 'hello'), '');
  assert.equal(call('error'), 'not loaded');
  assert.equal(call('load', 'https://example.org/model.gguf'), '');
  assert.equal(call('error'), 'invalid source');
  assert.equal(t.sent.length, 0);
  assert.equal(call('load', 'LiquidAI/LFM3-1.7B-GGUF'), '1');
  assert.equal(t.sent.at(-1).value, 'hf');
  const id = t.sent.at(-1).id;
  assert.equal(call('busy'), '1');
  assert.equal(call('load', 'auto'), '');
  respond({ id, progress: 0.48 });
  assert.equal(call('progress'), '0.48');
  respond({ id, done: true, backend: 'WebGPU' });
  assert.equal(call('backend'), 'WebGPU');
  assert.equal(call('progress'), '1');
  for (const bad of [[''], ['x'.repeat(8001)], ['ask', 0], ['ask', 1025], ['ask', 32, NaN]]) {
    assert.equal(call('start', ...bad), '');
    assert.equal(call('error'), 'invalid input');
  }
  assert.equal(call('json', 'botany'), '1');
  assert.equal(t.sent.at(-1).json, true);
  respond({ id: id + 1, text: '{"name":' });
  assert.equal(call('text'), '{"name":');
  call('cancel');
  assert.equal(call('busy'), '');
  assert.equal(call('error'), 'cancelled');
  assert.equal(call('ready'), '1');
  assert.equal(call('start', 'again'), '1');
  respond({ id: id + 1, text: 'stale', done: true });
  assert.equal(call('text'), '');
  assert.equal(call('busy'), '1');
  respond({ id: t.sent.at(-1).id, text: 'Berlin', done: true });
  assert.equal(call('text'), 'Berlin');
  assert.equal(call('error'), '');
  call('unload');
  assert.equal(call('ready') + call('backend') + call('text'), '');
  assert.equal(call('load', 'local'), '1');
  respond({ id: t.sent.at(-1).id, error: 'declined', done: true });
  assert.equal(call('error'), 'declined');
  assert.equal(call('ready'), '');
});

check('GGUF parent retries CPU, uses the chosen file, stops generation and releases the worker', async () => {
  const calls = [], replies = [], pending = new Map(), attempts = [];
  let exits = 0, selection;
  const ide = { modelsUtil: { decodeBase64: () => new Uint8Array(4) } };
  class Engine {
    setCompat(value) { assert.equal(value, null); }
    getLoadedContextInfo() { return { metadata: { 'general.architecture': 'lfm3' } }; }
    async tokenize(tag) { return tag === '<think>' ? [42] : [1, 2]; }
    async loadModel([file], config) {
      assert.equal(file, selection);
      attempts.push(config.n_gpu_layers);
      if (config.n_gpu_layers) throw Error('no GPU adapter');
    }
    async *createChatCompletion(opts) {
      calls.push(opts);
      yield { choices: [{ delta: { content: 'one' } }] };
      if (calls.length === 1) await new Promise(resolve => opts.abortSignal.addEventListener('abort', resolve));
      yield { choices: [{ delta: { content: 'two' } }] };
    }
    async exit() { exits++; }
  }
  const browser = {
    window: { WasBasIDE: ide }, WasBasWllama: Engine, document: { getElementById: () => ({ textContent: '' }) },
    URL, Blob, navigator: { gpu: {} }, WebAssembly: { Suspending: true }, AbortController
  };
  vm.runInNewContext(readFileSync(path.join(REPO_ROOT, 'ui/js/desktop/apps/wasbas/wasbas-llm.js'), 'utf8'), browser);
  const session = ide.createLLM({ show() {}, clear() {}, ask: async () => selection }, (id, fields) => {
    replies.push({ id, ...fields });
    if (fields.done || fields.text === 'one' && id === 4) pending.get(id)?.(fields);
  });
  const request = (id, op, args) => new Promise(resolve => {
    pending.set(id, resolve);
    session.request({ id, op, value: 'local', ...args });
  });
  selection = false;
  assert.equal((await request(1, 'load')).error, 'declined');
  selection = new File([new Uint8Array(32)], 'invalid.gguf');
  assert.equal((await request(2, 'load')).error, 'invalid GGUF');
  assert.equal(attempts.length, 0);
  selection = new File(['GGUF', new Uint8Array([3, 0, 0, 0]), new Uint8Array(32)], 'test.gguf');
  assert.equal((await request(3, 'load')).backend, 'WASM');
  assert.deepEqual(attempts, [9999, 0]);
  assert.equal((await request(4, 'start', { value: 'hi' })).text, 'one');
  session.request({ id: 5, op: 'cancel' });
  assert.equal(calls[0].abortSignal.aborted, true);
  await request(6, 'start', { value: 'next', instruction: 'brief', tokens: 80, temperature: 0.1, json: true });
  assert.equal(calls[1].messages[0].content, 'brief');
  assert.equal(calls[1].messages[1].content, 'next');
  assert.equal(calls[1].response_format.type, 'json_object');
  assert.equal(JSON.stringify(calls[1].logit_bias), '[[42,false]]');
  assert.equal(calls[1].max_tokens, 80);
  assert.equal(replies.filter(r => r.id === 4).length, 1);
  assert.equal(replies.at(-2).text, 'onetwo');
  session.dispose();
  assert.equal(exits, 2);
});

check('GGUF model is kept in IndexedDB: asked once, reused in the page, re-checked in a fresh page, dropped on checksum', async () => {
  const bytes = 1099627808;
  class FakeBlob { constructor(parts, o = {}) { this.size = o.size ?? 0; this.type = o.type || ''; } }
  const model = new FakeBlob([], { size: bytes });
  const data = new Map(); // survives across pages, like the browser profile
  // Tiny IndexedDB: requests answer on a timer, the transaction completes after its last request.
  const indexedDB = {
    open() {
      const open = {};
      setTimeout(() => {
        open.result = {
          createObjectStore() {},
          close() {},
          transaction() {
            const tx = {};
            const run = fn => {
              const request = {};
              setTimeout(() => {
                request.result = fn();
                request.onsuccess?.();
                setTimeout(() => tx.oncomplete?.());
              });
              return request;
            };
            tx.objectStore = () => ({
              get: key => run(() => data.get(key)),
              put: (value, key) => run(() => (data.set(key, value), key)),
              delete: key => run(() => data.delete(key))
            });
            return tx;
          }
        };
        open.onupgradeneeded?.();
        open.onsuccess?.();
      });
      return open;
    }
  };
  const tick = () => new Promise(resolve => setTimeout(resolve, 5));
  // A fresh vm context is a fresh page: no shared module state, and no `caches` (plain HTTP).
  function page(answer) {
    const workers = [], asks = [], shows = [], ide = { modelsUtil: { decodeBase64: () => new Uint8Array(4) }, llmDownloadSource: '' };
    class Worker {
      constructor() { workers.push(this); }
      postMessage(message) { this.posted = message; }
      terminate() {}
    }
    class Engine {
      setCompat() {}
      getLoadedContextInfo() { return { metadata: {} }; }
      async loadModel() {}
      async exit() {}
    }
    const browser = {
      window: { WasBasIDE: ide }, WasBasWllama: Engine, document: { getElementById: () => ({ textContent: '' }) },
      URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} }, Blob: FakeBlob, Worker, indexedDB, setTimeout,
      navigator: {}, WebAssembly: {}, AbortController
    };
    vm.runInNewContext(readFileSync(path.join(REPO_ROOT, 'ui/js/desktop/apps/wasbas/wasbas-llm.js'), 'utf8'), browser);
    const done = new Map();
    const line = {
      show: (state, info) => shows.push({ state, ...info }), clear() {}, note() {},
      ask: async (...args) => (asks.push(args[3]), answer)
    };
    const session = ide.createLLM(line, (id, fields) => { if (fields.done) done.get(id)?.(fields); });
    let next = 0;
    const load = value => new Promise(resolve => { done.set(++next, resolve); session.request({ id: next, op: 'load', value }); });
    return { workers, asks, shows, load, session, ide };
  }
  const answerWorker = async (p, message) => {
    for (let i = 0; i < 50 && !p.workers.length; i++) await tick();
    assert.ok(p.workers.length, 'worker started');
    p.workers.at(-1).onmessage({ data: message });
  };

  // (a) first auto load asks once and downloads, then saves.
  const a = page(true);
  const first = a.load('auto');
  await answerWorker(a, { blob: model });
  assert.equal((await first).error, '');
  assert.deepEqual(a.asks, ['auto']);
  assert.equal(a.workers[0].posted, 'download');
  assert.equal(data.get('LFM3-1.7B-Q4_K_M.gguf'), model);
  // (b) a second session in the same page needs neither a question nor a worker.
  let finish;
  const again = a.ide.createLLM({ show() {}, clear() {}, ask: async () => assert.fail('asked again') },
    (id, fields) => fields.done && finish(fields));
  const result = await new Promise(resolve => { finish = resolve; again.request({ id: 1, op: 'load', value: 'auto' }); });
  assert.equal(result.error, '');
  assert.equal(a.workers.length, 1);
  // (c) a fresh page does not ask or download, hands the saved copy to the worker and shows the checking line.
  const c = page(assert.fail);
  const third = c.load('auto');
  await answerWorker(c, { percent: 40 });
  await answerWorker(c, { blob: model });
  assert.equal((await third).error, '');
  assert.equal(c.asks.length, 0);
  assert.equal(c.workers[0].posted, model);
  assert.ok(c.shows.some(s => s.state === 'progress' && s.saved === true));
  // (d) a failed check removes the copy and the question appears.
  const d = page(false);
  const fourth = d.load('auto');
  await answerWorker(d, { error: 'checksum' });
  assert.equal((await fourth).error, 'declined');
  assert.deepEqual(d.asks, ['auto']);
  assert.equal(data.size, 0);
  // (e) 'local' asks although a copy is saved and never starts a worker.
  data.set('LFM3-1.7B-Q4_K_M.gguf', model);
  const e = page(false);
  assert.equal((await e.load('local')).error, 'declined');
  assert.deepEqual(e.asks, ['local']);
  assert.equal(e.workers.length, 0);
  assert.equal(data.get('LFM3-1.7B-Q4_K_M.gguf'), model);
});

const toolAnswer = '{"function_calls":[{"name":"Open","arguments":{"target":"door"}}],"suppressed_calls":[],"confidence":0.7}';

check('without an engine every job is unavailable with "missing" and readiness is 0', () => {
  const t = newAi({ device: false });
  assert.equal(t.imp.ready(), 0);
  assert.equal(t.imp.progress(), 0);
  const id = t.complete('open the door');
  assert.equal(t.imp.state(id), 4);
  assert.equal(t.error(id), 'missing');
  assert.equal(t.result(id), '');
  t.imp.ready_wait();
  assert.equal(t.host.pending.kind, 'ai');
  t.host.performers.ai(t.host.pending);
  assert.equal(t.host.result.i32, 0);
  assert.equal(t.sent.length, 0);
});

check('a program that needs no model has progress 1, and no provider means not ready', () => {
  const t = newAi({ imports: ['ready_wait'], device: false });
  assert.equal(t.imp.ready(), 0);
  assert.equal(t.imp.progress(), 1);
  t.imp.ready_wait();
  t.host.performers.ai(t.host.pending);
  assert.equal(t.host.result.i32, 0);
  const s = newAi({ imports: ['ready_wait'], device: false, script: { answers: [] } });
  assert.equal(s.imp.ready(), -1);
});

check('a host without the compiled module stays inert', () => {
  const t = newAi({ imports: [] });
  assert.equal(t.sent.length, 0);
  assert.equal(t.imp.state(1), -1);
});

check('scripted engine: text, vector, error, restarted error, mismatch and exhaustion', () => {
  const vector = [0.5, -0.25, 0, 1];
  const t = newAi({ device: false, script: { answers: [{ text: toolAnswer }, { vector }, { error: 'boom' }, { error: 'x', restarted: true }, { text: 'late' }, { vector: [1] }] } });
  assert.equal(t.imp.ready(), -1);
  assert.equal(t.imp.progress(), 1);
  t.host.performers.ai({ kind: 'ai', op: 'ready' });
  assert.equal(t.host.result.i32, -1);
  const a = t.complete('open it');
  assert.equal(t.imp.state(a), 2);
  assert.equal(t.result(a), toolAnswer);
  const b = t.embed('hello');
  assert.equal(t.imp.state(b), 2);
  assert.equal(t.result(b), R.blob.samples(Float32Array.from(vector)));
  const c = t.complete('x');
  assert.equal(t.imp.state(c), 3);
  assert.equal(t.error(c), 'boom');
  assert.equal(t.result(c), '');
  const d = t.complete('y');
  assert.equal(t.imp.state(d), 3);
  assert.equal(t.error(d), 'engine restarted');
  const e = t.embed('z');
  assert.equal(t.imp.state(e), 3);
  assert.equal(t.error(e), 'script', 'a text answer for an embed job');
  assert.equal(t.imp.state(t.embed('w')), 2, 'a vector of one value is fine');
  const g = t.complete('more');
  assert.equal(t.imp.state(g), 3);
  assert.equal(t.error(g), 'script', 'the list is spent');
});

check('scripted vectors are converted to float32', () => {
  const t = newAi({ device: false, script: { answers: [{ vector: [0.1, 0.2] }] } });
  const id = t.embed('v');
  assert.equal(t.result(id), R.blob.samples(new Float32Array([Math.fround(0.1), Math.fround(0.2)])));
});

check('jobs: ids are never reused, free gives -1, 64 live jobs then error 7, cancel keeps finished jobs', () => {
  const answers = Array.from({ length: 70 }, () => ({ text: '{}' }));
  const t = newAi({ device: false, script: { answers } });
  const ids = [];
  for (let i = 0; i < 64; i++) ids.push(t.complete('t' + i));
  assert.deepEqual(ids.slice(0, 3), [1, 2, 3]);
  assert.throws(() => t.complete('one more'), (e) => e instanceof R.WasBasRuntimeError && e.number === 7);
  t.imp.cancel(ids[0]);
  assert.equal(t.imp.state(ids[0]), 2, 'a finished job is unchanged');
  t.imp.free(ids[0]);
  assert.equal(t.imp.state(ids[0]), -1);
  assert.equal(t.result(ids[0]), '');
  assert.equal(t.complete('again'), 65);
  t.imp.free(ids[1]);
  assert.throws(() => t.complete(''), (e) => e.number === 5);
  assert.throws(() => t.complete('x'.repeat(4001)), (e) => e.number === 5);
});

check('context: 5 above 4000 units, else stored for later jobs', () => {
  const t = newAi();
  assert.equal(t.context('x'.repeat(4001)), 5);
  assert.equal(t.context('date: today'), 0);
  assert.equal(t.context(''), 0);
});

check('worker: the status line, queue order, context capture and cancel of a queued job', async () => {
  const t = newAi();
  assert.deepEqual(t.sent, [{ type: 'wb:ai-status', state: 'loading', busy: false }]);
  assert.equal(t.imp.ready(), 0);
  const a = t.complete('one');
  assert.equal(t.imp.state(a), 0);
  t.context('facts');
  t.host.aiDev.message({ type: 'wb:ai-engine', wasm: new ArrayBuffer(8) });
  const w = t.worker();
  assert.equal(w.posted[0].type, 'init');
  assert.equal(w.posted[0].wasm.byteLength, 8);
  const body = await blobs.at(-1).text();
  assert.equal(body, 'importScripts("https://host.example/js/vendor/wasbas/cactus.js", "' + SCRIPT_BASE + 'ai-worker.js");\n');
  t.host.aiDev.message({ type: 'wb:ai-model', name: 'needle3', bytes: new ArrayBuffer(16) });
  assert.equal(w.posted[1].type, 'load');
  assert.equal(w.posted[1].name, 'needle3');
  w.emit({ type: 'ready' });
  assert.equal(w.posted.length, 2, 'no job before the model is loaded');
  w.emit({ type: 'loaded', name: 'needle3' });
  assert.equal(t.imp.ready(), -1);
  assert.equal(w.posted[2].type, 'job');
  assert.deepEqual([w.posted[2].id, w.posted[2].kind, w.posted[2].text, w.posted[2].tools, w.posted[2].system], [1, 'complete', 'one', '[]', '']);
  assert.equal(t.imp.state(a), 1);
  const b = t.complete('two', '[{"name":"x"}]');
  const c = t.embed('three');
  assert.equal(w.posted.length, 3, 'one job at a time');
  assert.deepEqual([t.imp.state(b), t.imp.state(c)], [0, 0]);
  t.imp.cancel(c);
  assert.equal(t.imp.state(c), 5);
  assert.equal(t.error(c), '');
  w.emit({ type: 'done', id: 1, result: toolAnswer });
  assert.equal(t.imp.state(a), 2);
  assert.equal(t.result(a), toolAnswer);
  assert.equal(w.posted[3].id, 2);
  assert.equal(w.posted[3].system, 'facts', 'the job captured the context at start');
  assert.equal(w.posted[3].tools, '[{"name":"x"}]');
  w.emit({ type: 'done', id: 2, result: '{}' });
  assert.equal(w.posted.length, 4, 'the cancelled job never reaches the worker');
  assert.deepEqual(t.sent.map((m) => m.state + (m.busy ? '!' : '')), ['loading', 'ready!', 'ready']);
});

check('worker: cancel of the running job drops its answer; restarted error is 93 and the next job runs; embed blob', () => {
  const t = newAi();
  t.host.aiDev.message({ type: 'wb:ai-engine', wasm: new ArrayBuffer(8) });
  t.host.aiDev.message({ type: 'wb:ai-model', name: 'needle3', bytes: new ArrayBuffer(16) });
  const w = t.worker();
  w.emit({ type: 'loaded', name: 'needle3' });
  const a = t.complete('a');
  const b = t.complete('b');
  t.imp.cancel(a);
  assert.equal(t.imp.state(a), 5);
  assert.equal(w.posted.at(-1).type, 'cancel');
  assert.equal(w.posted.filter((m) => m.type === 'job').length, 1, 'b waits until the worker answers');
  w.emit({ type: 'done', id: 1, result: '{"late":true}' });
  assert.equal(t.imp.state(a), 5);
  assert.equal(t.result(a), '');
  assert.equal(t.imp.state(b), 1);
  w.emit({ type: 'error', id: 2, text: 'anything', restarted: true });
  assert.equal(t.imp.state(b), 3);
  assert.equal(t.error(b), 'engine restarted');
  const c = t.embed('v');
  assert.equal(t.imp.state(c), 1);
  const vec = Float32Array.from([0.25, -1, 3]);
  w.emit({ type: 'done', id: 3, result: vec });
  assert.equal(t.imp.state(c), 2);
  assert.equal(t.result(c), R.blob.samples(Float32Array.from([0.25, -1, 3])));
  const d = t.complete('d');
  w.emit({ type: 'error', id: 4, text: 'x'.repeat(300), restarted: false });
  assert.equal(t.error(d).length, 200);
  const e = t.embed('e');
  w.emit({ type: 'done', id: 5, result: 'not a vector' });
  assert.equal(t.imp.state(e), 3, 'a wrong result kind fails the job');
});

check('worker: a declined model makes jobs unavailable, readiness 0 and wakes ready_wait', () => {
  const t = newAi();
  const got = t.wait({ kind: 'ai', op: 'ready' });
  const a = t.complete('queued');
  assert.deepEqual(got, []);
  t.host.aiDev.message({ type: 'wb:ai-model', name: 'needle3', error: 'declined' });
  assert.deepEqual(got, [0]);
  assert.equal(t.imp.state(a), 4);
  assert.equal(t.error(a), 'declined');
  assert.equal(t.imp.ready(), 0);
  const b = t.complete('later');
  assert.equal(t.imp.state(b), 4);
  assert.equal(t.error(b), 'declined');
  assert.deepEqual(t.wait({ kind: 'ai', op: 'ready' }), [0]);
  assert.deepEqual(t.sent.map((m) => m.state), ['loading', 'failed']);
});

check('worker: ready_wait waits for the model and a block 1 wait for the job', () => {
  const t = newAi();
  t.host.aiDev.message({ type: 'wb:ai-engine', wasm: new ArrayBuffer(8) });
  t.host.aiDev.message({ type: 'wb:ai-model', name: 'needle3', bytes: new ArrayBuffer(16) });
  const w = t.worker();
  const ready = t.wait({ kind: 'ai', op: 'ready' });
  assert.deepEqual(ready, []);
  w.emit({ type: 'loaded', name: 'needle3' });
  assert.deepEqual(ready, [-1]);
  assert.equal(t.host.result.i32, -1);
  const a = t.complete('a');
  assert.deepEqual(t.wait({ kind: 'ai', op: 'wait', job: a, block: 0 }), [0]);
  const pending = t.wait({ kind: 'ai', op: 'wait', job: a, block: 1 });
  assert.deepEqual(pending, []);
  w.emit({ type: 'done', id: 1, result: '{}' });
  assert.deepEqual(pending, [0]);
  assert.deepEqual(t.wait({ kind: 'ai', op: 'wait', job: a, block: 1 }), [0]);
  assert.deepEqual(t.wait({ kind: 'ai', op: 'wait', job: 99, block: 1 }), [0], 'an unknown job never blocks');
});

check('worker: progress follows the parent and stays below 1 until the models are loaded', () => {
  const t = newAi();
  assert.equal(t.imp.progress(), 0);
  t.host.aiDev.message({ type: 'wb:ai-progress', loaded: 5, total: 10 });
  assert.equal(t.imp.progress(), 0.5);
  t.host.aiDev.message({ type: 'wb:ai-progress', loaded: 10, total: 10 });
  assert.equal(t.imp.progress(), 0.99);
  t.host.aiDev.message({ type: 'wb:ai-engine', wasm: new ArrayBuffer(8) });
  t.worker().emit({ type: 'loaded', name: 'needle3' });
  assert.equal(t.imp.progress(), 1);
});

check('worker: failures of the worker itself fail the models', () => {
  const t = newAi();
  t.host.aiDev.message({ type: 'wb:ai-engine', wasm: new ArrayBuffer(8) });
  const w = t.worker();
  const a = t.complete('a');
  w.emit({ type: 'failed', name: '', text: 'boot failed' });
  assert.equal(t.imp.state(a), 4);
  assert.equal(t.error(a), 'failed');
  assert.equal(t.imp.ready(), 0);
  assert.equal(t.sent.at(-1).state, 'failed');
});

check('invalid parent messages are dropped', () => {
  const t = newAi();
  const before = FakeWorker.all.length;
  const M = (m) => t.host.aiDev.message(m);
  for (const wasm of ['text', new Uint8Array(8), new ArrayBuffer(0), new ArrayBuffer(64 * 1024 * 1024 + 1), null]) M({ type: 'wb:ai-engine', wasm });
  assert.equal(FakeWorker.all.length, before, 'no worker for a bad engine');
  M(null);
  M('wb:ai-engine');
  M({ type: 'wb:ai-unknown' });
  M({ type: 'wb:ai-engine', wasm: new ArrayBuffer(8) });
  const w = t.worker();
  assert.equal(FakeWorker.all.length, before + 1);
  M({ type: 'wb:ai-engine', wasm: new ArrayBuffer(8) });
  assert.equal(FakeWorker.all.length, before + 1, 'a second engine is ignored');
  const bad = [
    { name: 'evil', bytes: new ArrayBuffer(4) },
    { name: 'whistle', bytes: new ArrayBuffer(4) },
    { name: 'needle3', bytes: new Uint8Array(4) },
    { name: 'needle3', bytes: new ArrayBuffer(0) },
    { name: 'needle3', bytes: new ArrayBuffer(4), error: 'declined' },
    { name: 'needle3', error: 'because' },
    { name: 'needle3', error: 5 },
    { name: 'needle3' },
    { name: 7, bytes: new ArrayBuffer(4) },
  ];
  for (const m of bad) M({ type: 'wb:ai-model', ...m });
  assert.equal(w.posted.filter((m) => m.type === 'load').length, 0);
  assert.equal(t.imp.ready(), 0, 'still loading, not failed');
  assert.equal(t.sent.length, 1);
  for (const p of [{ loaded: -1, total: 5 }, { loaded: 6, total: 5 }, { loaded: 1.5, total: 5 }, { loaded: '1', total: 5 }, { loaded: NaN, total: 5 }, { loaded: 1, total: Infinity }, {}]) M({ type: 'wb:ai-progress', ...p });
  assert.equal(t.imp.progress(), 0);
  M({ type: 'wb:ai-model', name: 'needle3', bytes: new ArrayBuffer(4) });
  assert.equal(w.posted.filter((m) => m.type === 'load').length, 1);
  M({ type: 'wb:ai-model', name: 'needle3', bytes: new ArrayBuffer(4) });
  w.emit({ type: 'loaded', name: 'needle3' });
  M({ type: 'wb:ai-model', name: 'needle3', error: 'declined' });
  assert.equal(t.imp.ready(), -1, 'a loaded model cannot be taken back');
  w.emit(null);
  w.emit({ type: 'loaded', name: 'whistle' });
  w.emit({ type: 'done', id: 'x', result: 1 });
});

check('a model that arrives before the engine waits for it', () => {
  const t = newAi();
  t.host.aiDev.message({ type: 'wb:ai-model', name: 'needle3', bytes: new ArrayBuffer(4) });
  t.host.aiDev.message({ type: 'wb:ai-engine', wasm: new ArrayBuffer(8) });
  assert.deepEqual(t.worker().posted.map((m) => m.type), ['init', 'load']);
});

check('the run end terminates the worker, drops the jobs and chains the other dispose hook', () => {
  const t = newAi();
  let other = 0;
  t.host.parDispose = () => other++;
  t.host.aiDev.message({ type: 'wb:ai-engine', wasm: new ArrayBuffer(8) });
  const w = t.worker();
  const a = t.complete('a');
  const url = w.url;
  t.host.parDispose();
  assert.equal(w.terminated, true);
  assert.ok(revoked.includes(url));
  assert.equal(other, 1);
  assert.equal(t.imp.state(a), -1);
  t.host.parDispose();
  assert.equal(other, 2);
  t.host.aiDev.message({ type: 'wb:ai-engine', wasm: new ArrayBuffer(8) });
  assert.equal(FakeWorker.all.at(-1), w, 'no worker after the end');
});

check('a parent without Worker support gives "no engine"', () => {
  const real = globalThis.Worker;
  delete globalThis.Worker;
  try {
    const t = newAi();
    assert.equal(t.imp.state(t.complete('a')), 4);
    assert.equal(t.error(1), 'no engine');
    assert.equal(t.sent.at(-1).state, 'failed');
  } finally {
    globalThis.Worker = real;
  }
});

// The runner session suspends on kind 'ai', routes wb:ai-* messages and compiles the module for ai.js.
check('runner: ready_wait suspends on the ai awaiter and resumes when the model is loaded', async () => {
  const env = { posted: [], ticks: [], waits: [], frames: [], clock: 0 };
  const later = (list) => (fn) => {
    const entry = { fn, cancelled: false };
    list.push(entry);
    return () => {
      entry.cancelled = true;
    };
  };
  env.post = (msg) => env.posted.push(msg);
  env.now = () => env.clock;
  env.localSeconds = () => 0;
  env.view = { render() {} };
  env.wait = (ms, fn) => later(env.waits)(fn);
  env.tick = later(env.ticks);
  env.frame = later(env.frames);
  env.focus = () => {};
  env.scriptBase = SCRIPT_BASE;
  env.loadScripts = async () => {};
  let results = null;
  env.instantiate = async (module, imports) => ({
    exports: {
      memory: new WebAssembly.Memory({ initial: 1 }),
      wb_set_fuel() {},
      wb_main() {
        imports.wb_ai.ready_wait();
        return 1;
      },
      wb_resume() {
        results = imports.wb.res_i32();
        return 0;
      },
    },
  });
  const session = R.createRunnerSession(env);
  const wasm = moduleBytes(['ready_wait', 'complete']).buffer;
  await session.handle({ type: 'wb:run', runId: 'r1', wasm, debugMap: {}, profile: 'ide', fuel: 1000 });
  const statuses = () => env.posted.filter((m) => m.type === 'wb:ai-status');
  assert.deepEqual(statuses(), [{ type: 'wb:ai-status', runId: 'r1', state: 'loading', busy: false }]);
  assert.equal(results, null, 'the program waits for the model');
  const before = FakeWorker.all.length;
  await session.handle({ type: 'wb:ai-engine', runId: 'other', wasm: new ArrayBuffer(8) });
  assert.equal(FakeWorker.all.length, before, 'a message of another run is dropped');
  await session.handle({ type: 'wb:ai-engine', runId: 'r1', wasm: new ArrayBuffer(8) });
  await session.handle({ type: 'wb:ai-model', runId: 'r1', name: 'needle3', bytes: new ArrayBuffer(8) });
  FakeWorker.all.at(-1).emit({ type: 'loaded', name: 'needle3' });
  assert.equal(results, -1);
  assert.equal(statuses().at(-1).state, 'ready');
  const exit = env.posted.find((m) => m.type === 'wb:exit');
  assert.equal(exit.status, 'done');
  assert.equal(FakeWorker.all.at(-1).terminated, true, 'the run end terminates the worker');
});

// canonical() against the shared vectors.
check('canonical drops timing keys at any depth and keeps order and text', () => {
  const vectors = JSON.parse(readFileSync(path.join(REPO_ROOT, 'internal', 'wasbas', 'testdata', 'ai', 'vectors.json'), 'utf8'));
  assert.equal(vectors.canonical.length, 4);
  for (const v of vectors.canonical) assert.equal(worker.canonical(v.in), v.out);
});

// createEngine with a fake Cactus: call sequence, init cache, restart.
function fakeCactus(log, options) {
  const o = Object.assign({ abortInit: 0, abortLoad: 0, abortComplete: 0, abortInitAlways: false, abortMedia: false }, options || {});
  let instances = 0;
  return async () => {
    const id = ++instances;
    log.push('boot ' + id);
    const heap = new Uint8Array(1 << 22);
    let aborted = false; // a free on an aborted instance throws, like a trapped wasm instance
    let top = 16;
    const cstr = (p) => {
      let e = p;
      while (heap[e]) e++;
      return new TextDecoder().decode(heap.subarray(p, e));
    };
    const put = (p, text) => {
      const b = new TextEncoder().encode(text);
      heap.set(b, p);
      heap[p + b.length] = 0;
    };
    return {
      HEAPU8: heap,
      _malloc(n) {
        const p = (top + 7) & ~7;
        top = p + n + 8;
        return p;
      },
      _free() {
        if (aborted) throw new Error('free on an aborted instance');
      },
      UTF8ToString: cstr,
      _cactus_last_error: () => 0,
      _cactus_load(p, len) {
        assert.equal(typeof len, 'bigint', 'the length is a BigInt');
        log.push('load ' + id + ' ' + len);
        if (o.abortLoad === id) throw new WebAssembly.RuntimeError('unreachable');
        return 0;
      },
      _cactus_init(a, b) {
        log.push('init ' + id + ' ' + (a ? cstr(a) : 'null') + ' | ' + (b ? cstr(b) : 'null'));
        if (o.abortInitAlways || o.abortInit === id) {
          aborted = true;
          throw new WebAssembly.RuntimeError('unreachable');
        }
        return 0;
      },
      _cactus_reset() {
        log.push('reset ' + id);
      },
      _cactus_complete(input, a, b, max, out) {
        log.push('complete ' + id + ' ' + cstr(input) + ' ' + max);
        if (o.abortComplete === id) {
          aborted = true;
          throw new WebAssembly.RuntimeError('unreachable');
        }
        put(out, '{"function_calls":[],"total_time_ms":5.5,"decode_tps":9}');
        return 0;
      },
      _cactus_embed(a, b, c, out, dim) {
        if (!out) return 3;
        new Float32Array(heap.buffer, out, dim).set([1, 2, 3]);
        return 0;
      },
      _cactus_transcribe(p, n, lang, kw, wt, out, cap) {
        log.push('transcribe ' + id + ' ' + n + ' ' + (lang ? cstr(lang) : 'null') + ' ' + (kw ? cstr(kw) : 'null') + ' ' + wt + ' ' + cap + ' ' + new Float32Array(heap.buffer, p, 1)[0]);
        if (o.abortMedia) {
          aborted = true;
          throw new WebAssembly.RuntimeError('unreachable');
        }
        put(out, '{"text":"hi","words":[],"total_time_ms":5.5}');
        return 0;
      },
      _cactus_describe(p, w, h, opt, lang, kw, out, cap) {
        log.push('describe ' + id + ' ' + w + 'x' + h + ' ' + heap[p] + ' ' + cstr(opt) + ' ' + (lang ? cstr(lang) : 'null') + ' ' + (kw ? cstr(kw) : 'null') + ' ' + cap);
        if (o.abortMedia) {
          aborted = true;
          throw new WebAssembly.RuntimeError('unreachable');
        }
        put(out, '{"objects":[],"decode_tps":3}');
        return 0;
      },
    };
  };
}
const wasmBytes = new Uint8Array([0, 0x61, 0x73, 0x6d]);

check('createEngine: call sequence, empty system as null, init cache and canonical text', async () => {
  const log = [];
  const e = await worker.createEngine(fakeCactus(log), wasmBytes);
  await e.load('needle3', new Uint8Array(10));
  assert.equal(await e.complete('', '[t]', 'hi'), '{"function_calls":[]}');
  await e.complete('', '[t]', 'again');
  await e.complete('sys', '[t]', 'third');
  assert.deepEqual(log, ['boot 1', 'load 1 10', 'init 1 null | [t]', 'reset 1', 'complete 1 hi 256', 'reset 1', 'complete 1 again 256', 'init 1 sys | [t]', 'reset 1', 'complete 1 third 256']);
  const v = await e.embed('x');
  assert.deepEqual(Array.from(v), [1, 2, 3]);
  assert.equal(log.at(-1), 'complete 1 third 256', 'embed needs no init or reset');
});

check('createEngine: an abort restarts from the kept bytes, fails the job and continues', async () => {
  const log = [];
  const e = await worker.createEngine(fakeCactus(log, { abortInit: 1 }), wasmBytes);
  await e.load('needle3', new Uint8Array(10));
  await assert.rejects(e.complete('s', '[bad', 'hi'), (err) => err.restarted === true && err.text === 'engine restarted' && err.failed.length === 0);
  assert.deepEqual(log, ['boot 1', 'load 1 10', 'init 1 s | [bad', 'boot 2', 'load 2 10']);
  assert.equal(await e.complete('s', '[ok]', 'again'), '{"function_calls":[]}');
  assert.deepEqual(log.slice(5), ['init 2 s | [ok]', 'reset 2', 'complete 2 again 256']);
});

check('createEngine: a second abort while reloading marks the models failed', async () => {
  const log = [];
  const e = await worker.createEngine(fakeCactus(log, { abortInit: 1, abortLoad: 2 }), wasmBytes);
  await e.load('needle3', new Uint8Array(10));
  await assert.rejects(e.complete('s', 't', 'hi'), (err) => err.restarted === true && err.failed.join() === 'needle3');
  await assert.rejects(e.complete('s', 't', 'hi'), (err) => err.restarted === false && err.text === 'no engine');
});

check('createEngine: an abort inside complete keeps the original error and frees nothing on the dead instance', async () => {
  const log = [];
  const e = await worker.createEngine(fakeCactus(log, { abortComplete: 1 }), wasmBytes);
  await e.load('needle3', new Uint8Array(10));
  await assert.rejects(e.complete('s', 't', 'hi'), (err) => err.restarted === true && err.text === 'engine restarted');
  assert.equal(await e.complete('s', 't', 'again'), '{"function_calls":[]}');
});

check('createEngine: three aborts in a row stop the restarts, a finished job resets the count', async () => {
  const log = [];
  const e = await worker.createEngine(fakeCactus(log, { abortInitAlways: true }), wasmBytes);
  await e.load('needle3', new Uint8Array(10));
  const stopped = (err) => err.restarted === false && err.text === 'engine stopped after repeated failures' && (err.failed || []).length === 0;
  await assert.rejects(e.complete('s', 'a', 'hi'), (err) => err.restarted === true);
  await assert.rejects(e.complete('s', 'b', 'hi'), (err) => err.restarted === true);
  await assert.rejects(e.complete('s', 'c', 'hi'), stopped);
  const boots = log.filter((l) => l.startsWith('boot')).length;
  assert.equal(boots, 3, 'no fourth engine is booted');
  await assert.rejects(e.complete('s', 'd', 'hi'), stopped);
  await assert.rejects(e.embed('x'), stopped);
  assert.equal(log.filter((l) => l.startsWith('boot')).length, 3);

  // With a finished job between the aborts the count starts again.
  const log2 = [];
  const f = await worker.createEngine(fakeCactus(log2, { abortInit: 1 }), wasmBytes);
  await f.load('needle3', new Uint8Array(10));
  await assert.rejects(f.complete('s', 'a', 'hi'), (err) => err.restarted === true);
  assert.equal(await f.complete('s', 'ok', 'hi'), '{"function_calls":[]}');
});

check('reasons are cut at 200 code points on both hosts, and a bad scripted sidecar is refused like the Go reader does', () => {
  const t = newAi({ device: false, script: { answers: [{ error: '\u00e4'.repeat(300) }, { error: '\u{1F600}'.repeat(250) }] } });
  const a = t.complete('x');
  assert.equal(t.error(a), '\u00e4'.repeat(200));
  const b = t.complete('y');
  assert.equal(Array.from(t.error(b)).length, 200);
  for (const bad of [
    { answers: [{ text: 'a', extra: 1 }] },
    { answers: [{ text: 'a', vector: [1] }] },
    { answers: [{}] },
    { answers: [{ restarted: true }] },
    { answers: [{ text: 5 }] },
    { answers: [{ vector: ['x'] }] },
    { answers: [], other: 1 },
    { nothing: [] },
  ]) assert.throws(() => newAi({ device: false, script: bad }), /ai script/, JSON.stringify(bad));
  newAi({ device: false, script: { answers: [{ text: 'a', error: null }, { error: 'x', restarted: true }] } });
});

// mediaAi: a host with the three job kinds, a stub sound (handle 1, 16000 samples) and stub images (2: 1024x600, 3: 2x2),
// and a worker whose models are the ones named in load.
function mediaAi(load, options) {
  const t = newAi(Object.assign({ imports: ['complete', 'transcribe', 'describe'] }, options));
  t.pcm = Float32Array.from({ length: 16000 }, (_, i) => i / 16000);
  const big = { w: 1024, h: 600, pixels: new Int32Array(1024 * 600).fill(0x102030) };
  const small = { w: 2, h: 2, pixels: Int32Array.of(-1, 0xff0000, 0x00ff00, 0x0000ff) };
  t.host.snd = { pcmOf: (h) => (h === 1 ? t.pcm : null) };
  t.host.gfx = { images: new Map([[2, big], [3, small]]), materialize() {} };
  t.tr = (h, o = '{"language":"","keywords":""}') => t.imp.transcribe(h, t.S(o), 1, 7);
  t.ds = (h, o = '{"language":""}') => t.imp.describe(h, t.S(o), 1, 7);
  if (load) {
    t.host.aiDev.message({ type: 'wb:ai-engine', wasm: new ArrayBuffer(8) });
    for (const name of load) t.worker().emit({ type: 'loaded', name });
  }
  return t;
}
const code = (fn) => (e) => e instanceof R.WasBasRuntimeError && e.number === fn;

check('transcribe posts a copy of the PCM and the sound keeps its own', () => {
  const t = mediaAi(['needle3', 'whistle', 'mirage']);
  const id = t.tr(1, '{"language":"de","keywords":"Aurora Polaris"}');
  const m = t.worker().posted.at(-1);
  assert.deepEqual([m.type, m.id, m.kind, m.language, m.keywords], ['job', id, 'transcribe', 'de', 'Aurora Polaris']);
  assert.ok(m.pcm instanceof Float32Array && m.pcm !== t.pcm && m.pcm.buffer !== t.pcm.buffer);
  assert.deepEqual(Array.from(m.pcm), Array.from(t.pcm));
  assert.equal(t.imp.state(id), 1);
  t.worker().emit({ type: 'done', id, result: '{"text":"hi"}' });
  assert.equal(t.imp.state(id), 2);
  assert.equal(t.result(id), '{"text":"hi"}');
  assert.equal(t.pcm.length, 16000, 'the sound keeps its PCM');
});

check('describe posts a 512-sided RGB for a 1024x600 image and builds the engine options itself', () => {
  const t = mediaAi(['needle3', 'whistle', 'mirage']);
  const a = t.ds(2);
  const m = t.worker().posted.at(-1);
  assert.deepEqual([m.kind, m.width, m.height, m.options, m.language], ['describe', 512, 300, '{}', '']);
  assert.equal(m.rgb.length, 512 * 300 * 3);
  assert.deepEqual(Array.from(m.rgb.subarray(0, 3)), [0x10, 0x20, 0x30]);
  t.worker().emit({ type: 'done', id: a, result: '{"objects":[]}' });
  assert.equal(t.result(a), '{"objects":[]}');
  t.ds(3, '{"language":"fr","sections":["objects","scene"]}');
  const s = t.worker().posted.at(-1);
  assert.deepEqual([s.width, s.height, s.options, s.language], [2, 2, '{"sections":["objects","scene"]}', 'fr']);
  assert.deepEqual(Array.from(s.rgb), [0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255], 'transparent counts as black');
});

check('media rows: 7 before 5, bad sound or image before bad options, bad options are 5', () => {
  const t = mediaAi(null, { device: false, script: { answers: Array.from({ length: 70 }, () => ({ text: '{}' })) } });
  assert.throws(() => t.tr(9), code(5));
  assert.throws(() => t.ds(9), code(5));
  t.host.snd.pcmOf = () => new Float32Array(0);
  assert.throws(() => t.tr(1), code(5));
  t.host.snd.pcmOf = () => new Float32Array(1920001);
  assert.throws(() => t.tr(1), code(5));
  t.host.snd.pcmOf = (h) => (h === 1 ? t.pcm : null);
  for (const o of ['', 'x', '[]', 'null', '{}', '{"language":""}', '{"keywords":""}', '{"language":"xx","keywords":""}', '{"language":"","keywords":5}', '{"language":"","keywords":""' + ',"extra":1}', '{"language":"","keywords":"' + 'k'.repeat(4001) + '"}', '{"__proto__":{},"language":"","keywords":""}']) assert.throws(() => t.tr(1, o), code(5), o);
  for (const o of ['', '{}', '{"language":"xx"}', '{"language":"","sections":[]}', '{"language":"","sections":"objects"}', '{"language":"","sections":["scene","objects"]}', '{"language":"","sections":["text","text"]}', '{"language":"","sections":["objects","text","scene"]}', '{"language":"","sections":["bogus"]}', '{"language":"","other":1}']) assert.throws(() => t.ds(2, o), code(5), o);
  t.host.snd.pcmOf = () => new Float32Array(1920000);
  assert.equal(t.imp.state(t.tr(1)), 2, 'exactly 1,920,000 samples (120 s) are accepted');
  t.host.snd.pcmOf = (h) => (h === 1 ? t.pcm : null);
  // The keyword limit counts UTF-16 units: a code point outside the BMP is two.
  const smile = String.fromCodePoint(0x1f600);
  const kw = (text) => JSON.stringify({ language: '', keywords: text });
  assert.equal(t.imp.state(t.tr(1, kw('k'.repeat(3998) + smile))), 2, '3998 + 2 units = 4000 are accepted');
  assert.throws(() => t.tr(1, kw('k'.repeat(3999) + smile)), code(5), '3999 + 2 units = 4001 (4000 code points) are refused');
  assert.throws(() => t.tr(1, kw(smile.repeat(2001))), code(5), '2001 pairs');
  assert.equal(t.imp.state(t.tr(1, kw(smile.repeat(2000)))), 2, '2000 pairs = 4000 units');
  assert.throws(() => t.tr(1, kw('a' + String.fromCharCode(0) + 'b')), code(5), 'a NUL character in the keywords');
  assert.throws(() => t.tr(1, kw(String.fromCharCode(0))), code(5));
  assert.equal(t.imp.state(t.tr(1, '{"language":"pl","keywords":"' + 'k'.repeat(4000) + '"}')), 2, 'scripted text answer for transcribe');
  assert.equal(t.imp.state(t.ds(2)), 2, 'scripted text answer for describe');
  for (let i = 0; i < 59; i++) t.tr(1); // 5 jobs above + 59 = 64 live
  assert.throws(() => t.tr(9), code(7), 'the live limit comes first');
  assert.throws(() => t.ds(9), code(7));
});

check('scripted engine: vector for transcribe or describe and an error answer fail like complete', () => {
  const t = mediaAi(null, { device: false, script: { answers: [{ vector: [1] }, { error: 'boom' }, { text: 'a' }] } });
  const a = t.tr(1);
  assert.deepEqual([t.imp.state(a), t.error(a)], [3, 'script']);
  const b = t.ds(2);
  assert.deepEqual([t.imp.state(b), t.error(b)], [3, 'boom']);
  assert.equal(t.result(t.tr(1)), 'a');
});

check('a failed whistle leaves a queued complete job running, names the model and keeps order', () => {
  const t = mediaAi(['needle3']);
  const w = t.worker();
  const a = t.complete('first');
  const b = t.tr(1);
  const c = t.complete('third');
  assert.deepEqual([t.imp.state(a), t.imp.state(b), t.imp.state(c)], [1, 0, 0]);
  w.emit({ type: 'done', id: a, result: '{}' });
  assert.equal(w.posted.filter((m) => m.type === 'job').length, 1, 'the head job waits for its own model and holds the rest');
  t.host.aiDev.message({ type: 'wb:ai-model', name: 'whistle', error: 'declined' });
  assert.deepEqual([t.imp.state(b), t.error(b)], [4, 'declined']);
  assert.equal(t.imp.state(c), 1, 'the complete job is handed out');
  assert.equal(w.posted.at(-1).id, c);
  assert.equal(t.imp.ready(), 0);
  assert.deepEqual(t.sent.at(-1), { type: 'wb:ai-status', state: 'failed', busy: true, name: 'whistle' });
  assert.ok(t.sent.filter((m) => m.state !== 'failed').every((m) => !('name' in m)), 'name only with failed');
  const d = t.tr(1);
  assert.deepEqual([t.imp.state(d), t.error(d)], [4, 'declined'], 'a new job of the failed model is unavailable at start');
  assert.equal(t.imp.state(t.complete('fourth')), 0, 'other models stay available');
  t.host.aiDev.message({ type: 'wb:ai-model', name: 'mirage', error: 'offline' });
  w.emit({ type: 'done', id: c, result: '{}' });
  assert.equal(t.imp.state(t.ds(2)), 4);
  assert.deepEqual(t.sent.slice(-2), [{ type: 'wb:ai-status', state: 'failed', busy: true, name: 'whistle' }, { type: 'wb:ai-status', state: 'failed', busy: true, name: 'mirage' }], 'one status per failed model in catalogue order; the fourth job runs now');
});

check('the status names every failed model: the second and third one with the first one declined', () => {
  const t = mediaAi(null);
  t.host.aiDev.message({ type: 'wb:ai-model', name: 'needle3', error: 'declined' });
  assert.deepEqual(t.sent.at(-1), { type: 'wb:ai-status', state: 'failed', busy: false, name: 'needle3' });
  t.host.aiDev.message({ type: 'wb:ai-model', name: 'mirage', error: 'checksum' });
  assert.deepEqual(t.sent.slice(-2).map((m) => m.name), ['needle3', 'mirage']);
  t.host.aiDev.message({ type: 'wb:ai-model', name: 'whistle', error: 'network' });
  assert.deepEqual(t.sent.slice(-3).map((m) => [m.state, m.name]), [['failed', 'needle3'], ['failed', 'whistle'], ['failed', 'mirage']]);
  const names = t.sent.filter((m) => m.name !== undefined).map((m) => m.name);
  assert.ok(names.includes('whistle') && names.includes('mirage'), 'the models behind the declined one are named too');
  const n = t.sent.length;
  t.host.aiDev.message({ type: 'wb:ai-model', name: 'whistle', error: 'failed' });
  assert.equal(t.sent.length, n, 'a model that failed already posts nothing new');
});

check('S1: queued transcribe jobs hold the sound, not a copy; a sound freed after the start is still transcribed', () => {
  const t = mediaAi(['needle3']); // whistle is not loaded: the jobs stay queued
  const orig = Float32Array.from(t.pcm);
  let copies = 0;
  const slice = t.pcm.slice;
  t.pcm.slice = function () {
    copies++;
    return slice.apply(this, arguments);
  };
  const ids = [];
  for (let i = 0; i < 40; i++) ids.push(t.tr(1, '{"language":"","keywords":"k' + i + '"}'));
  assert.equal(copies, 0, '40 queued jobs on one sound make no copy');
  assert.ok(ids.every((id) => t.imp.state(id) === 0));
  t.host.snd.pcmOf = () => null; // the sound is freed
  const w = t.worker();
  w.emit({ type: 'loaded', name: 'whistle' });
  let m = w.posted.at(-1);
  assert.deepEqual([m.kind, m.id, m.keywords], ['transcribe', ids[0], 'k0']);
  assert.equal(copies, 1, 'the copy is made when the job is sent');
  assert.notEqual(m.pcm.buffer, t.pcm.buffer);
  assert.deepEqual(Array.from(m.pcm), Array.from(orig), 'the freed sound is transcribed as it was at the call');
  assert.equal(t.pcm.length, orig.length, 'the sound keeps its own array');
  w.emit({ type: 'done', id: ids[0], result: '{}' });
  m = w.posted.at(-1);
  assert.equal(m.id, ids[1]);
  assert.equal(copies, 2);
  assert.deepEqual(Array.from(m.pcm), Array.from(orig));
  t.imp.cancel(ids[2]);
  t.imp.free(ids[3]);
  w.emit({ type: 'done', id: ids[1], result: '{}' });
  assert.equal(w.posted.at(-1).id, ids[4], 'a cancelled and a freed queued job are skipped');
  assert.equal(copies, 3);
});

check('S7: an image without a pixel mirror counts as black, a camera-style stale image is materialized first', () => {
  const t = mediaAi(['needle3', 'whistle', 'mirage']);
  t.host.gfx.images.set(4, { w: 4, h: 4 });
  t.host.gfx.images.set(5, { w: 4, h: 4, pixels: new Int32Array(3) });
  const w = t.worker();
  for (const h of [4, 5]) {
    const id = t.ds(h);
    const m = w.posted.at(-1);
    assert.deepEqual([m.id, m.width, m.height, m.rgb.length], [id, 4, 4, 48]);
    assert.ok(m.rgb.every((v) => v === 0), 'black');
    w.emit({ type: 'done', id, result: '{}' });
  }
  const live = { w: 2, h: 2, pixels: new Int32Array(4), stale: true };
  t.host.gfx.materialize = (im) => {
    if (im.stale) {
      im.pixels = Int32Array.of(0xff0000, 0xff0000, 0xff0000, 0xff0000);
      im.stale = false;
    }
  };
  t.host.gfx.images.set(6, live);
  t.ds(6);
  assert.deepEqual(Array.from(w.posted.at(-1).rgb.subarray(0, 3)), [255, 0, 0], 'the real pixels of the newest frame reach the model');
});

check('worker loop: an unknown job kind is an error and never a text job; language and NUL are refused', async () => {
  const log = [];
  const posts = [];
  const saved = { importScripts: globalThis.importScripts, postMessage: globalThis.postMessage, createCactus: globalThis.createCactus, onmessage: globalThis.onmessage };
  globalThis.importScripts = () => {};
  globalThis.postMessage = (msg) => posts.push(msg);
  globalThis.createCactus = fakeCactus(log);
  try {
    vm.runInThisContext('(function (module) {' + readFileSync(workerFile, 'utf8') + '\n})', { filename: workerFile })(undefined);
    const send = async (data) => {
      globalThis.onmessage({ data });
      await new Promise((r) => setTimeout(r, 5));
    };
    await send({ type: 'init', wasm: wasmBytes });
    await send({ type: 'load', name: 'needle3', bytes: new Uint8Array(10) });
    await send({ type: 'job', id: 1, kind: 'bogus', text: 'hello', system: '', tools: '' });
    await send({ type: 'job', id: 2, kind: undefined, text: 'hello' });
    await send({ type: 'job', id: 3, kind: 'transcribe', pcm: Float32Array.of(1), language: 'xx', keywords: '' });
    await send({ type: 'job', id: 4, kind: 'transcribe', pcm: Float32Array.of(1), language: 'de', keywords: 'a' + String.fromCharCode(0) });
    await send({ type: 'job', id: 5, kind: 'describe', rgb: new Uint8Array(3), width: 1, height: 1, options: '{}' + String.fromCharCode(0), language: '' });
    await send({ type: 'job', id: 6, kind: 'complete', text: 'hello', system: '', tools: '' });
    const byId = (id) => posts.find((m) => m.id === id);
    assert.deepEqual([byId(1).type, byId(1).text], ['error', 'unknown job kind']);
    assert.equal(byId(2).type, 'error');
    for (const id of [3, 4, 5]) assert.deepEqual([byId(id).type, byId(id).text], ['error', 'bad input']);
    assert.equal(byId(6).type, 'done');
    assert.equal(log.filter((l) => l.startsWith('complete')).length, 1, 'only the complete job ran as a text job');
    assert.equal(log.filter((l) => l.startsWith('transcribe') || l.startsWith('describe')).length, 0);
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  }
});

check('cancel and a worker error apply to the media kinds like complete', () => {
  const t = mediaAi(['needle3', 'whistle', 'mirage']);
  const w = t.worker();
  const a = t.tr(1);
  const b = t.ds(2);
  t.imp.cancel(a);
  assert.equal(t.imp.state(a), 5);
  assert.equal(w.posted.at(-1).type, 'cancel');
  assert.equal(t.result(a), '');
  w.emit({ type: 'done', id: a, result: '{"late":1}' });
  assert.equal(t.imp.state(a), 5, 'a late answer of a cancelled job is dropped');
  assert.equal(t.imp.state(b), 1);
  w.emit({ type: 'error', id: b, text: 'bad input', restarted: false });
  assert.deepEqual([t.imp.state(b), t.error(b)], [3, 'bad input']);
  const c = t.tr(1);
  w.emit({ type: 'error', id: c, text: 'x'.repeat(300), restarted: false });
  assert.equal(t.error(c).length, 200);
  const d = t.ds(2);
  w.emit({ type: 'done', id: d, result: new Float32Array(2) });
  assert.equal(t.imp.state(d), 3, 'a wrong result kind fails the job');
});

check('createEngine: transcribe and describe call sequence, bad input, aborts and the three-abort stop', async () => {
  const log = [];
  const e = await worker.createEngine(fakeCactus(log), wasmBytes);
  await e.load('whistle', new Uint8Array(10));
  assert.equal(await e.transcribe(Float32Array.of(0.5, 1), 'de', ''), '{"text":"hi","words":[]}');
  assert.equal(await e.describe(new Uint8Array(12).fill(7), 2, 2, '', null), '{"objects":[]}');
  assert.deepEqual(log.slice(2), ['transcribe 1 2 de null 1 262144 0.5', 'describe 1 2x2 7 {} null null 262144']);
  const bad = (err) => err.restarted === false && err.text === 'bad input';
  await assert.rejects(e.transcribe(new Float32Array(0), '', ''), bad);
  await assert.rejects(e.transcribe(new Float32Array(1920001), '', ''), bad);
  await assert.rejects(e.transcribe(Array.of(1), '', ''), bad);
  await assert.rejects(e.transcribe(Float32Array.of(1), 'x'.repeat(4001), ''), bad);
  await assert.rejects(e.transcribe(Float32Array.of(1), '', 5), bad);
  await assert.rejects(e.describe(new Uint8Array(11), 2, 2, '{}', ''), bad);
  await assert.rejects(e.describe(new Uint8Array(3 * 513), 513, 1, '{}', ''), bad);
  await assert.rejects(e.describe(new Uint8Array(0), 0, 4, '{}', ''), bad);
  await assert.rejects(e.describe(new Uint8Array(12), 2.5, 2, '{}', ''), bad);
  await assert.rejects(e.describe(new Uint8Array(12), 2, 2, null, ''), bad);
  await assert.rejects(e.describe(new Uint8Array(12), 2, 2, '{}', 'x'.repeat(4001)), bad);
  assert.equal(log.length, 4, 'no refused input reaches the engine');

  const log2 = [];
  const f = await worker.createEngine(fakeCactus(log2, { abortMedia: true }), wasmBytes);
  await f.load('whistle', new Uint8Array(10));
  await assert.rejects(f.transcribe(Float32Array.of(1), '', ''), (err) => err.restarted === true && err.text === 'engine restarted');
  await assert.rejects(f.describe(new Uint8Array(3), 1, 1, '{}', ''), (err) => err.restarted === true);
  const stopped = (err) => err.restarted === false && err.text === 'engine stopped after repeated failures';
  await assert.rejects(f.transcribe(Float32Array.of(1), '', ''), stopped);
  await assert.rejects(f.describe(new Uint8Array(3), 1, 1, '{}', ''), stopped);
  assert.equal(log2.filter((l) => l.startsWith('boot')).length, 3, 'no fourth engine');
});

let failed = 0;
for (const c of checks) {
  try {
    await c.fn();
    console.log('ok   ' + c.name);
  } catch (err) {
    failed++;
    console.error('FAIL ' + c.name + ': ' + (err && err.stack ? err.stack : err));
  }
}
if (failed) process.exit(1);
console.log('wasbas ai unit: ' + checks.length + ' checks passed');
