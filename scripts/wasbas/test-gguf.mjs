// Reproduce stalled browser workers without a GPU, network, large allocation or wall-clock timeout.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { registerGPUChecks } from './test-gguf-webgpu.mjs';

const source = name => readFileSync(new URL('../../ui/js/' + name, import.meta.url), 'utf8');
const adapter = source('desktop/apps/wasbas/wasbas-llm.js');
const tick = () => new Promise(resolve => setImmediate(resolve));
const stuck = () => new Promise(() => {});
const token = content => ({ choices: [{ delta: { content } }] });

function player({ fallback = false, isolated = false, hangLoad = false, blockedDB = false, background = false } = {}) {
  const file = new File(['GGUF', new Uint8Array([3, 0, 0, 0]), new Uint8Array(32)], 'local.gguf');
  const ide = { modelsUtil: { decodeBase64: () => new Uint8Array(4) } };
  const timers = new Map(), attempts = [], calls = [], replies = [], exits = [], asks = [], workers = [];
  class Engine {
    constructor(paths, { logger, cacheManager }) {
      assert.ok(cacheManager, 'the default cache requires OPFS on HTTP');
      this.logger = logger;
    }
    setCompat(value) { assert.equal(value, null); }
    getLoadedContextInfo() { return { metadata: {} }; }
    async loadModel([blob], config) {
      assert.equal(blob.size, file.size);
      this.gpu = !!config.n_gpu_layers;
      assert.equal(config.n_ctx_checkpoints, this.gpu ? 0 : 8);
      attempts.push(config);
      if (this.gpu && hangLoad) return stuck();
      if (this.gpu) this.logger.log('offloaded 25/25 layers to GPU');
    }
    async createChatCompletion(opts) {
      calls.push(opts);
      assert.equal(opts.return_progress, !this.gpu || opts.messages[0].content.length > 512);
      assert.equal(opts.cache_prompt, true);
      const input = opts.messages.at(-1).content;
      if (input === 'burst') {
        opts.onData({ choices: [{ delta: { reasoning_content: 'private' } }] });
        for (const piece of ['one', ' two', ' three']) opts.onData(token(piece));
        return;
      }
      if (input === 'partial') opts.onData(token('first'));
      if (input === 'error') throw Object.assign(Error('private'), { type: 'inference_error' });
      if (input === 'lost' && this.gpu) throw Object.assign(Error('private'), { name: 'RuntimeError' });
      if (input === 'partial' || input.startsWith('hang') || input === 'retry' && this.gpu) return stuck();
      opts.onData(token('ok'));
    }
    async exit() { exits.push(this); }
  }
  const browser = {
    window: { WasBasIDE: ide }, document: { getElementById: () => background ? null : { textContent: '' } },
    navigator: { gpu: { requestAdapter: async () => ({ info: { isFallbackAdapter: fallback } }) }, hardwareConcurrency: 16 },
    WasBasWllama: Engine, URL, Blob, WebAssembly: { Suspending: true }, AbortController, crossOriginIsolated: isolated,
    setTimeout(fn, ms) { timers.set(fn, ms); return fn; }, clearTimeout(fn) { timers.delete(fn); }
  };
  // Run the real controller in a separate realm. No controller call may depend on the
  // page acknowledging a token. Structured cloning catches accidental signals or closures.
  if (background) browser.Worker = class {
    constructor(url, options) {
      assert.equal(url, '/js/desktop/apps/wasbas/wasbas-llm.js');
      assert.equal(options.type, 'module');
      workers.push(this);
      this.out = [];
      this.scope = { postMessage: value => {
        this.out.push(structuredClone(value));
        if (!this.paused) this.onmessage({ data: value });
      } };
      vm.runInNewContext(adapter, { self: this.scope, WasBasWllama: Engine, AbortController });
    }
    postMessage(data) { this.scope.onmessage({ data: structuredClone(data) }); }
    terminate() { this.stopped = true; }
  };
  if (blockedDB) browser.indexedDB = { open: () => ({}) };
  vm.runInNewContext(adapter, browser);
  const session = ide.createLLM({
    show() {}, clear() {}, ask: async (...args) => { asks.push(args); return file; }
  }, (id, fields) => replies.push({ id, ...fields }));
  let serial = 0;
  return {
    attempts, calls, replies, exits, asks, timers, workers,
    async send(op, value = 'local') {
      session.request({ id: ++serial, op, value, tokens: 10, temperature: 0 });
      await tick();
    },
    async expire(ms) {
      const entry = [...timers].find(([, wait]) => wait === ms);
      assert.ok(entry, 'no timer for ' + ms + ' in ' + [...timers.values()]);
      timers.delete(entry[0]);
      entry[0]();
      await tick();
    },
    close() {
      session.dispose();
      assert.equal(timers.size, 0);
    }
  };
}

export function registerGGUFChecks(check) {
  registerGPUChecks(check);
  check('GGUF WebGPU drains the whole stream while the IDE is busy and ignores old worker messages', async () => {
    const p = player({ background: true });
    await p.send('load');
    const worker = p.workers[0];
    assert.equal(p.replies.at(-1).backend, 'WebGPU');
    worker.paused = true;
    await p.send('start', 'burst');
    const queued = worker.out.filter(m => m.id === 2);
    assert.deepEqual(queued.filter(m => m.part).map(m => m.part), ['one', ' two', ' three']);
    assert.equal(queued.at(-1).done, true);
    assert.ok(!JSON.stringify(queued).includes('private'));
    assert.ok(!p.replies.some(m => m.delta));
    for (const data of queued) worker.onmessage({ data });
    await tick();
    assert.equal(p.replies.map(m => m.delta).join(''), 'one two three');
    worker.paused = false;
    await p.send('start', 'hang');
    worker.onmessage({ data: { id: 2, part: 'stale' } });
    await p.send('cancel');
    assert.equal(p.calls.at(-1).abortSignal.aborted, true);
    await p.expire(1500);
    assert.equal(worker.stopped, true);
    await p.send('start', 'next');
    assert.equal(p.workers.length, 2);
    assert.equal(p.asks.length, 1);
    assert.equal(p.replies.map(m => m.delta).join(''), 'one two threeok');
    p.close();
    assert.ok(p.workers.every(w => w.stopped));
  });

  check('GGUF worker loss only replays before visible text and never repeats a stalled load', async () => {
    for (const value of ['hang', 'partial']) {
      const p = player({ background: true });
      await p.send('load');
      await p.send('start', value);
      p.workers[0].onerror();
      await tick();
      assert.deepEqual(p.attempts.map(c => c.n_gpu_layers), value === 'hang' ? [9999, 0] : [9999]);
      if (value === 'hang') await p.expire(90000);
      else assert.equal(p.replies.at(-2).delta, 'first');
      assert.equal(p.replies.at(-1).backend, '');
      p.close();
    }
    const p = player({ background: true, hangLoad: true });
    await p.send('load');
    await p.expire(45000);
    assert.equal(p.workers[0].stopped, true);
    assert.deepEqual(p.attempts.map(c => c.n_gpu_layers), [9999, 0]);
    assert.equal(p.replies.at(-1).backend, 'WASM');
    p.close();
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
        assert.equal(config.n_parallel, 1);
        assert.equal(config.n_threads, 1);
        assert.equal(config.n_ctx, 2048);
        attempts.push(config.n_gpu_layers);
        if (config.n_gpu_layers) throw Error('no GPU adapter');
      }
      async createChatCompletion(opts) {
        calls.push(opts);
        opts.onData({ prompt_progress: { processed: 1 } });
        opts.onData({ choices: [{ delta: { content: 'one' } }] });
        if (calls.length === 1) await new Promise(resolve => opts.abortSignal.addEventListener('abort', resolve));
        opts.onData({ choices: [{ delta: { content: 'two' } }] });
      }
      async exit() { exits++; }
    }
    const browser = {
      window: { WasBasIDE: ide }, WasBasWllama: Engine, document: { getElementById: () => ({ textContent: '' }) },
      URL, Blob, navigator: { gpu: { requestAdapter: async () => ({}) } }, WebAssembly: { Suspending: true },
      AbortController, setTimeout, clearTimeout
    };
    vm.runInNewContext(adapter, browser);
    const session = ide.createLLM({ show() {}, clear() {}, ask: async () => selection }, (id, fields) => {
      replies.push({ id, ...fields });
      if (fields.done || fields.delta === 'one' && id === 4) pending.get(id)?.(fields);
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
    assert.equal((await request(4, 'start', { value: 'hi' })).delta, 'one');
    session.request({ id: 5, op: 'cancel' });
    assert.equal(calls[0].abortSignal.aborted, true);
    await request(6, 'start', { value: 'next', instruction: 'brief', tokens: 80, temperature: 0.1, json: true });
    assert.equal(calls[1].messages[0].content, 'brief');
    assert.equal(calls[1].messages[1].content, 'next');
    assert.equal(calls[1].response_format.type, 'json_object');
    assert.equal(JSON.stringify(calls[1].logit_bias), '[[42,false]]');
    assert.equal(calls[1].max_tokens, 80);
    assert.equal(replies.filter(r => r.id === 4).length, 1);
    assert.equal(replies.at(-2).delta, 'two');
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
    function page(answer, hardwareConcurrency) {
      const workers = [], asks = [], shows = [], ide = { modelsUtil: { decodeBase64: () => new Uint8Array(4) }, llmDownloadSource: '' };
      class Worker {
        constructor() { workers.push(this); }
        postMessage(message) { this.posted = message; }
        terminate() { this.stopped = true; }
      }
      class Engine {
        setCompat() {}
        getLoadedContextInfo() { return { metadata: {} }; }
        async loadModel() {}
        async exit() {}
      }
      const browser = {
        window: { WasBasIDE: ide }, WasBasWllama: Engine, document: { getElementById: () => ({ textContent: '' }) },
        URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} }, Blob: FakeBlob, Worker, indexedDB, setTimeout, clearTimeout,
        navigator: { hardwareConcurrency }, WebAssembly: {}, AbortController
      };
      vm.runInNewContext(adapter, browser);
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
    for (let i = 0; i < 50 && !data.size; i++) await tick();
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
    // On multicore plain HTTP, no individual worker may approve the whole model.
    const parallel = page(assert.fail, 16);
    const load = parallel.load('auto');
    await answerWorker(parallel, { verified: 3 });
    assert.equal(parallel.workers.length, 4);
    for (const lane of [2, 0, 1]) {
      assert.equal(parallel.workers[lane].posted.blob, model);
      assert.equal(parallel.workers[lane].posted.lanes, 4);
      assert.equal(parallel.workers[lane].posted.lane, lane);
      assert.equal(parallel.shows.some(s => s.state === 'ready'), false);
      parallel.workers[lane].onmessage({ data: { verified: lane } });
      await tick();
    }
    assert.equal((await load).backend, 'WASM');
    assert.ok(parallel.workers.every(w => w.stopped));
    const interrupted = page(assert.fail, 16);
    const attempt = interrupted.load('auto');
    await answerWorker(interrupted, { error: 'network' });
    assert.equal((await attempt).error, 'network');
    assert.ok(interrupted.workers.every(w => w.stopped));
    assert.equal(data.size, 1, 'a transient worker failure preserves the saved copy');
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

  check('GGUF a stalled cancellation cannot block the next prompt or publish late tokens', async () => {
    const p = player();
    await p.send('load');
    assert.equal(p.replies.at(-1).backend, 'WebGPU');
    await p.send('start', 'hang'.repeat(160));
    const [timer] = p.timers.keys();
    p.calls[0].onData({ prompt_progress: { processed: 12 } });
    assert.equal(p.timers.has(timer), false);
    await p.send('cancel');
    await p.send('start', 'next');
    assert.equal(p.calls.length, 1, 'the previous slot is still draining');
    await p.expire(1500);
    assert.equal(p.exits.length, 1);
    assert.equal(p.asks.length, 1);
    assert.equal(p.attempts.length, 2);
    assert.equal(p.replies.at(-1).error, '');
    p.calls[0].onData(token('stale'));
    assert.deepEqual(p.replies.filter(r => r.delta).map(r => [r.id, r.delta]), [[4, 'ok']]);
    p.close();
  });

  check('GGUF retries a lost GPU once before output, never after partial output or input errors', async () => {
    for (const input of ['retry', 'lost', 'partial', 'error']) {
      const p = player();
      await p.send('load');
      await p.send('start', input);
      if (input === 'retry' || input === 'partial') await p.expire(input === 'partial' ? 12000 : 30000);
      const done = p.replies.at(-1);
      assert.equal(done.done, true);
      assert.equal(p.asks.length, 1);
      if (input === 'error' || input === 'partial') {
        assert.equal(p.attempts.length, 1);
        assert.equal(done.error, input === 'error' ? 'generation failed' : 'timeout');
        assert.equal(done.backend, input === 'error' ? 'WebGPU' : '');
        if (input === 'partial') assert.equal(p.replies.at(-2).delta, 'first');
      } else {
        assert.deepEqual(p.attempts.map(c => c.n_gpu_layers), [9999, 0]);
        assert.equal(done.backend, 'WASM');
        assert.equal(done.error, '');
        p.calls[0].onData(token('stale'));
        assert.equal(p.replies.at(-1), done);
      }
      p.close();
    }
  });

  check('GGUF bounds storage, load and CPU stalls, skips fallback GPUs and respects isolation', async () => {
    const p = player({ hangLoad: true, blockedDB: true });
    await p.send('load', 'auto');
    await p.expire(10000);
    await p.expire(45000);
    assert.deepEqual(p.attempts.map(c => c.n_gpu_layers), [9999, 0]);
    assert.equal(p.replies.at(-1).backend, 'WASM');
    await p.send('start', 'hang');
    await p.expire(90000);
    assert.equal(p.replies.at(-1).error, 'timeout');
    assert.equal(p.replies.at(-1).backend, '');
    p.close();
    for (const isolated of [true, false]) {
      const q = player({ isolated, fallback: true });
      await q.send('load');
      assert.deepEqual(q.attempts.map(c => c.n_gpu_layers), [0]);
      assert.equal(q.attempts[0].n_threads, isolated ? 6 : 1);
      q.close();
    }
  });

  check('GGUF bundled worker checks each saved block at its exact offset, including the short tail', async () => {
    const { blocks, size, blockSize } = JSON.parse(source('wasbas/gguf-blocks.json'));
    const worker = source('vendor/wasbas/gguf-download.iife.js');
    for (const [lanes, corrupt] of [[1, -1], [1, 0], [1, blocks.length - 1], [4, -1], [4, 17]]) {
      let active = 0, peak = 0;
      const seen = [];
      class Saved {
        size = size;
        slice(start, end) {
          const index = start / blockSize;
          assert.equal(end, start + blockSize);
          seen.push(index);
          return { size: Math.min(blockSize, size - start), arrayBuffer: async () => index };
        }
      }
      const blob = new Saved();
      const crypto = { subtle: { async digest(algorithm, index) {
        assert.equal(algorithm, 'SHA-256');
        peak = Math.max(peak, ++active);
        await tick();
        active--;
        return index === corrupt ? new Uint8Array(32) : Buffer.from(blocks[index], 'hex');
      } } };
      const verify = lane => new Promise(resolve => {
        const self = { crypto, postMessage: data => { if (!('percent' in data)) resolve(data); } };
        vm.runInNewContext(worker, { self, crypto, Blob: Saved, navigator: { hardwareConcurrency: 16 }, TextEncoder });
        self.onmessage({ data: lanes === 1 ? blob : { blob, lanes, lane } });
      });
      const replies = await Promise.all(Array.from({ length: lanes }, (_, i) => verify(i)));
      assert.ok(peak <= 4 && peak > 1);
      if (corrupt === -1) {
        if (lanes === 1) assert.equal(replies[0].blob, blob);
        else assert.deepEqual(replies.map(r => r.verified), [0, 1, 2, 3]);
        assert.deepEqual(seen.sort((a, b) => a - b), blocks.map((_, i) => i));
      } else assert.equal(replies[corrupt % lanes].error, 'checksum');
    }
  });
}
