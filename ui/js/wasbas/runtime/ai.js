// The AI runtime (plan S2-T08, rows wb_ai.*, K1 K2 K10). The parent sources the engine bytes and the models and
// posts them; this file keeps the model states, the job table (at most 64 live ids) and the engine worker, or a
// scripted engine (opts.aiScript, Node and tests). Everything a message or an engine answer carries is data: it is
// checked here and never evaluated, used as a URL or inserted as HTML.
(function (R) {
  'use strict';
  const MODEL_NAMES = ['needle3', 'whistle', 'mirage'];
  const BYTES_MAX = 64 * 1024 * 1024;
  const MAX_LIVE = 64;
  const TEXT_MAX = 4000;
  const REASON_MAX = 200;
  const PCM_MAX = 1920000; // 120 s at 16 kHz
  const IMAGE_SIDE = 512;
  // The model of each job kind (plan V3).
  const MODEL_OF = { complete: 'needle3', embed: 'needle3', transcribe: 'whistle', describe: 'mirage' };
  const LANGS = ['', 'en', 'de', 'fr', 'es', 'it', 'nl', 'pl'];
  const PARTS = ['objects', 'text', 'scene'];
  // The texts of error 92 that the parent may send as the error of a model (K2).
  const REASONS = ['missing', 'declined', 'offline', 'checksum', 'network', 'failed', 'no engine'];
  const QUEUED = 0;
  const RUNNING = 1;
  const DONE = 2;
  const FAILED = 3;
  const UNAVAILABLE = 4;
  const CANCELLED = 5;

  function isBuffer(v, min) {
    return Object.prototype.toString.call(v) === '[object ArrayBuffer]' && v.byteLength >= min && v.byteLength <= BYTES_MAX;
  }
  // cutReason shortens a reason to REASON_MAX code points (the Go host cuts the same way).
  function cutReason(text) {
    const s = String(text);
    if (s.length <= REASON_MAX) return s;
    const points = Array.from(s);
    return points.length <= REASON_MAX ? s : points.slice(0, REASON_MAX).join('');
  }
  // checkScript applies the rules of the Go reader (conformance/aiscript.go): only the known keys, an answers list, and
  // exactly one of text, vector, error per answer. A bad sidecar throws, like NewScriptAI fails.
  function checkScript(sc) {
    const bad = (why) => { throw new Error('ai script: ' + why); };
    if (!sc || typeof sc !== 'object' || Array.isArray(sc)) bad('not an object');
    for (const key of Object.keys(sc)) if (key !== 'answers') bad('unknown field ' + key);
    if (!Array.isArray(sc.answers)) bad('missing answers');
    sc.answers.forEach((a, i) => {
      if (!a || typeof a !== 'object' || Array.isArray(a)) bad('answer ' + i + ' is not an object');
      let n = 0;
      for (const key of Object.keys(a)) {
        const v = a[key];
        if (key === 'restarted') {
          if (v !== null && typeof v !== 'boolean') bad('answer ' + i + ': restarted must be a boolean');
        } else if (key === 'text' || key === 'error') {
          if (v !== null && typeof v !== 'string') bad('answer ' + i + ': ' + key + ' must be a string');
          if (v !== null) n++;
        } else if (key === 'vector') {
          if (v !== null && !(Array.isArray(v) && v.every((x) => typeof x === 'number' && Number.isFinite(x)))) bad('answer ' + i + ': vector must be numbers');
          if (v !== null) n++;
        } else {
          bad('unknown field ' + key);
        }
      }
      if (n !== 1) bad('answer ' + i + ' must have exactly one of text, vector, error');
    });
  }
  function isCount(v) {
    return typeof v === 'number' && Number.isInteger(v) && v >= 0;
  }
  // rowOptions parses the options JSON of a media row (plan V2): a plain object with exactly the allowed keys, all
  // of the required ones present. Anything else is null (error 5).
  function rowOptions(text, required, optional) {
    let o = null;
    try {
      o = JSON.parse(text);
    } catch (err) {
      return null;
    }
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
    const keys = Object.keys(o);
    if (!required.every((k) => keys.indexOf(k) >= 0) || !keys.every((k) => required.indexOf(k) >= 0 || optional.indexOf(k) >= 0)) return null;
    return typeof o.language === 'string' && LANGS.indexOf(o.language) >= 0 ? o : null;
  }
  // The engine options of a describe job, built here from the checked fields and never copied from the program.
  function sectionsOf(o) {
    if (!Object.prototype.hasOwnProperty.call(o, 'sections')) return '{}';
    const s = o.sections;
    if (!Array.isArray(s) || s.length < 1 || s.length > 2) return null;
    let last = -1;
    for (const name of s) {
      const at = typeof name === 'string' ? PARTS.indexOf(name) : -1;
      if (at <= last) return null;
      last = at;
    }
    return '{"sections":' + JSON.stringify(s) + '}';
  }

  R.modules.ai = function (host, opts) {
    host.imports.wb_ai = {};
    const def = (name, sig, fn) => R.defineImport(host, 'wb_ai', name, sig, fn);
    host.awaiters = host.awaiters || {};

    // The models this program needs (MODEL_OF of its imported job rows), in catalogue order. Without the compiled
    // module (a program that does not use wb_ai after ai.js was loaded) the module is inert.
    const required = [];
    const mod = opts && opts.wasmModule;
    if (mod && typeof WebAssembly === 'object' && typeof WebAssembly.Module.imports === 'function') {
      const wanted = new Set();
      for (const imp of WebAssembly.Module.imports(mod)) {
        if (imp.module === 'wb_ai' && Object.prototype.hasOwnProperty.call(MODEL_OF, imp.name)) wanted.add(MODEL_OF[imp.name]);
      }
      for (const name of MODEL_NAMES) if (wanted.has(name)) required.push(name);
    }
    if (opts && opts.aiScript) checkScript(opts.aiScript);
    const script = opts && opts.aiScript ? opts.aiScript : null;
    const send = opts && typeof opts.device === 'function' ? opts.device : typeof host.device === 'function' ? host.device : null;
    const models = new Map(); // name -> {state: 'wait' | 'loaded' | 'failed', reason}
    for (const name of required) models.set(name, { state: 'wait', reason: '' });
    const jobs = new Map(); // id -> job
    const queue = []; // ids of queued jobs, in start order
    let nextId = 1;
    let context = '';
    let ratio = 0; // download progress from the parent, 0..1
    let waiters = []; // {job, done}: job -1 waits for readiness
    let worker = null;
    let workerUrl = '';
    let running = 0; // the id the worker is busy with
    let mode = 'none'; // script | worker | none
    let lastStatus = '';
    let disposed = false;
    let scriptAt = 0;
    let held = []; // models that arrived before the engine

    // GGUF weights never cross the sandbox boundary. A serial also invalidates late replies after cancel.
    let serial = 0;
    let operation = '';
    let backend = '';
    let output = '';
    let failure = '';
    let progress = 0;
    function llm(op, value, instruction, tokens, temperature) {
      const json = op === 'json';
      if (json) op = 'start';
      switch (op) {
        case 'ready': return backend ? '1' : '';
        case 'busy': return operation ? '1' : '';
        case 'backend': return backend;
        case 'progress': return String(progress);
        case 'error': return failure;
        case 'text': return output;
        case 'unload':
        case 'cancel':
          if (op === 'cancel' && !operation) return '';
          if (op === 'unload') { backend = output = ''; progress = 0; }
          if (!backend) progress = 0;
          failure = op === 'cancel' ? 'cancelled' : '';
          operation = '';
          post({ type: 'wb:ai-llm', op, id: ++serial });
          return '';
        case 'load':
        case 'start':
          if (operation) return '';
          failure = output = '';
          if (!send) failure = 'no engine';
          else if (op === 'load') {
            value = value.trim().toLowerCase();
            if (value === 'liquidai/lfm3-1.7b-gguf') value = 'hf';
            if (!['auto', 'hf', 'local'].includes(value)) failure = 'invalid source';
            else { backend = ''; progress = 0; }
          } else if (!backend) failure = 'not loaded';
          else if (!value.trim() || value.length > 8000 || instruction.length > 2000 ||
              tokens < 1 || tokens > 1024 || !(temperature >= 0 && temperature <= 2)) failure = 'invalid input';
          if (failure) return '';
          operation = op;
          post({ type: 'wb:ai-llm', op, id: ++serial, value, instruction, tokens, temperature, json });
          return '1';
        default: return '';
      }
    }

    function llmReply(msg) {
      if (!operation || msg.id !== serial) return;
      if (operation === 'load' && msg.progress >= 0 && msg.progress <= 1) progress = Number(msg.progress);
      if (operation === 'start' && typeof msg.delta === 'string') output += msg.delta.slice(0, 65536 - output.length);
      if (msg.backend === 'WebGPU' || msg.backend === 'WASM') backend = msg.backend;
      if (!msg.done) return;
      if (msg.backend === '') { backend = ''; progress = 0; }
      failure = typeof msg.error === 'string' ? cutReason(msg.error) : '';
      if (operation === 'load') progress = backend ? 1 : 0;
      operation = '';
    }

    function post(msg) {
      if (send) send(msg);
    }
    function answer(done, value) {
      host.result.i32 = value;
      done(value);
    }

    // Engine choice (K10): a script, else the worker when there is a parent, else none.
    if (script) {
      mode = 'script';
      for (const m of models.values()) m.state = 'loaded';
    } else if (required.length > 0 && send && typeof Worker === 'function' && typeof Blob === 'function' && (opts.scriptBase || Array.isArray(R.aiWorkerSources))) {
      mode = 'worker';
    } else {
      // Headless runs have no engine to name (K13: missing); with a parent but no worker it is "no engine".
      for (const m of models.values()) {
        m.state = 'failed';
        m.reason = send ? 'no engine' : 'missing';
      }
    }

    // readiness: 1 ready, 0 failed, -1 still loading.
    function readiness() {
      // Like the Go host: without an engine (K1: only with a provider) nothing is ready, even if no model is needed.
      if (mode === 'none') return 0;
      let wait = false;
      for (const m of models.values()) {
        if (m.state === 'failed') return 0;
        if (m.state === 'wait') wait = true;
      }
      return wait ? -1 : 1;
    }
    function update() {
      if (!send || script || required.length === 0) return;
      const r = readiness();
      const state = r === 1 ? 'ready' : r === 0 ? 'failed' : 'loading';
      const busy = running !== 0;
      // The first failed model in catalogue order (the keys are the catalogue names), only with the state failed.
      // Every failed model in catalogue order (the keys are the catalogue names), only with the state failed: the
      // parent's model line names each of them, so one message per model.
      const names = [];
      if (state === 'failed') for (const [n, m] of models) if (m.state === 'failed') names.push(n);
      const sig = state + (busy ? '!' : '') + names.join(',');
      if (sig === lastStatus) return;
      lastStatus = sig;
      if (names.length === 0) post({ type: 'wb:ai-status', state, busy });
      else for (const name of names) post({ type: 'wb:ai-status', state, busy, name });
    }
    function terminal(job) {
      return !job || job.state >= DONE;
    }
    function wake() {
      if (waiters.length === 0) return;
      const list = waiters;
      waiters = [];
      for (const w of list) {
        if (w.job < 0) {
          const r = readiness();
          if (r === -1) waiters.push(w);
          else answer(w.done, r === 1 ? -1 : 0);
        } else if (terminal(jobs.get(w.job))) {
          answer(w.done, 0);
        } else {
          waiters.push(w);
        }
      }
    }
    function finish(job, state, reason) {
      job.state = state;
      job.reason = reason || '';
      job.text = '';
      job.media = null;
    }
    function failQueued(name, reason) {
      // A failed model fails every queued job of that model with 92; the jobs of the other models keep their place.
      for (const id of queue.splice(0)) {
        const job = jobs.get(id);
        if (!job || job.state !== QUEUED) continue;
        if (job.model === name) finish(job, UNAVAILABLE, reason);
        else queue.push(id);
      }
    }

    // The scripted engine (K13): answers are consumed in job start order, and a job finishes at once.
    function runScripted(job) {
      const a = script.answers[scriptAt++];
      if (!a || typeof a !== 'object') return finish(job, FAILED, 'script');
      if (typeof a.error === 'string') return finish(job, FAILED, a.restarted === true ? 'engine restarted' : cutReason(a.error));
      if (job.kind !== 'embed' && typeof a.text === 'string') {
        job.state = DONE;
        job.text = a.text;
        return undefined;
      }
      if (job.kind === 'embed' && Array.isArray(a.vector) && a.vector.every((x) => typeof x === 'number' && Number.isFinite(x))) {
        job.state = DONE;
        job.text = R.blob.samples(Float32Array.from(a.vector));
        return undefined;
      }
      return finish(job, FAILED, 'script');
    }

    // pump hands the head of the queue to the worker when it is idle and the head job's own model is loaded. The queue
    // stays first in, first out: a head job that waits for its model holds the jobs behind it.
    function pump() {
      if (mode !== 'worker' || !worker || running !== 0 || queue.length === 0) return;
      const job = jobs.get(queue[0]);
      if (!job || job.state !== QUEUED) {
        queue.shift();
        return pump();
      }
      const m = models.get(job.model);
      if (!m || m.state !== 'loaded') return;
      queue.shift();
      job.state = RUNNING;
      running = job.id;
      const msg = { type: 'job', id: job.id, kind: job.kind };
      const transfer = [];
      if (job.kind === 'transcribe' || job.kind === 'describe') {
        Object.assign(msg, job.media);
        // The copy of the sound is made here, when the job is sent (S1): a queued job holds only a reference to the
        // sound's PCM array, which nothing mutates after the sound exists (audio.js addSound, mic.js copy, wav16k).
        if (job.kind === 'transcribe') msg.pcm = job.media.pcm.slice();
        transfer.push((msg.pcm || msg.rgb).buffer);
        job.media = null;
      } else {
        Object.assign(msg, { system: job.system, tools: job.tools, text: job.input });
      }
      worker.postMessage(msg, transfer);
      return undefined;
    }

    // newJob registers a job that passed its checks. A job whose own model failed is finished at once as unavailable.
    function newJob(kind, input, tools, media) {
      const id = nextId++;
      const model = MODEL_OF[kind];
      const job = { id, kind, model, state: QUEUED, reason: '', text: '', input, tools, system: context, media };
      jobs.set(id, job);
      const m = models.get(model);
      if (mode === 'script') {
        runScripted(job);
        job.media = null; // a finished job keeps no media (S9)
      } else if (mode === 'none' || !m || m.state === 'failed') {
        finish(job, UNAVAILABLE, m ? m.reason : 'missing');
      } else {
        queue.push(id);
        pump();
        update();
      }
      return id;
    }
    function startJob(kind, input, tools, stmt) {
      if (jobs.size >= MAX_LIVE) throw new R.WasBasRuntimeError(7, stmt);
      if (typeof input !== 'string' || input.length < 1 || input.length > TEXT_MAX) throw new R.WasBasRuntimeError(5, stmt);
      return newJob(kind, input, tools, null);
    }
    // The media rows check in the order of J24: 64 live jobs (7), the sound or image (5), the options (5), the job.
    function startTranscribe(handle, optionsText, stmt) {
      if (jobs.size >= MAX_LIVE) throw new R.WasBasRuntimeError(7, stmt);
      const pcm = host.snd && typeof host.snd.pcmOf === 'function' ? host.snd.pcmOf(handle) : null;
      if (!(pcm instanceof Float32Array) || pcm.length < 1 || pcm.length > PCM_MAX) throw new R.WasBasRuntimeError(5, stmt);
      const o = rowOptions(optionsText, ['language', 'keywords'], []);
      if (!o || typeof o.keywords !== 'string' || o.keywords.length > TEXT_MAX || o.keywords.indexOf('\x00') >= 0) throw new R.WasBasRuntimeError(5, stmt);
      return newJob('transcribe', '', '', { pcm, language: o.language, keywords: o.keywords });
    }
    function startDescribe(handle, optionsText, stmt) {
      if (jobs.size >= MAX_LIVE) throw new R.WasBasRuntimeError(7, stmt);
      const g = host.gfx;
      const im = g && g.images ? g.images.get(handle) : null;
      if (!im || !Number.isInteger(im.w) || !Number.isInteger(im.h) || im.w < 1 || im.h < 1) throw new R.WasBasRuntimeError(5, stmt);
      if (typeof g.materialize === 'function') g.materialize(im);
      // Every image of the browser runtime (CreateImage, a loaded picture, the camera image and its snapshot) has a
      // pixel mirror; an image without one has no content and counts as black, like ImageRGB in the Go host.
      const pixels = im.pixels && im.pixels.length >= im.w * im.h ? im.pixels : new Int32Array(im.w * im.h);
      const o = rowOptions(optionsText, ['language'], ['sections']);
      const engine = o ? sectionsOf(o) : null;
      if (engine === null) throw new R.WasBasRuntimeError(5, stmt);
      const small = R.downscaleRGB(im.w, im.h, pixels, IMAGE_SIDE);
      return newJob('describe', '', '', { rgb: small.rgb, width: small.w, height: small.h, options: engine, language: o.language });
    }

    // Worker side -----------------------------------------------------------------------------------------------
    function failModel(name, reason) {
      const m = models.get(name);
      if (!m || m.state === 'failed') return;
      m.state = 'failed';
      m.reason = reason;
      failQueued(name, reason);
      wake();
      pump(); // the jobs of the other models behind it may run now
      update();
    }
    function onWorker(d) {
      if (!d || typeof d !== 'object' || typeof d.type !== 'string') return;
      if (d.type === 'loaded' && typeof d.name === 'string') {
        const m = models.get(d.name);
        if (m && m.state === 'wait') {
          m.state = 'loaded';
          wake();
          pump();
          update();
        }
      } else if (d.type === 'failed') {
        // An empty or unknown name is an engine failure: every model that is not loaded yet is gone.
        if (typeof d.name === 'string' && models.has(d.name)) failModel(d.name, 'failed');
        else for (const name of models.keys()) failModel(name, 'failed');
      } else if (d.type === 'done' || d.type === 'error') {
        const job = jobs.get(d.id);
        if (d.id === running) running = 0;
        if (job && job.state === RUNNING) {
          if (d.type === 'error') {
            finish(job, FAILED, d.restarted === true ? 'engine restarted' : cutReason(d.text === undefined ? '' : d.text));
          } else if (job.kind !== 'embed' && typeof d.result === 'string') {
            job.state = DONE;
            job.text = d.result;
          } else if (job.kind === 'embed' && d.result instanceof Float32Array && d.result.length > 0) {
            job.state = DONE;
            job.text = R.blob.samples(d.result);
          } else {
            finish(job, FAILED, 'engine');
          }
        }
        wake();
        pump();
        update();
      }
    }
    function startWorker(wasm) {
      const ws = R.aiWorkerSources; // pages without a script base carry the engine glue and the worker as text
      let body;
      if (Array.isArray(ws) && ws.length === 2 && ws.every((s) => typeof s === 'string')) {
        body = ws.join('\n;\n') + '\n';
      } else {
        const base = String(opts.scriptBase);
        const vendor = base.replace(/\/js\/wasbas\/runtime\/$/, '/js/vendor/wasbas/');
        body = 'importScripts(' + JSON.stringify(vendor + 'cactus.js') + ', ' + JSON.stringify(base + 'ai-worker.js') + ');\n';
      }
      try {
        workerUrl = URL.createObjectURL(new Blob([body], { type: 'text/javascript' }));
        worker = new Worker(workerUrl);
      } catch (err) {
        worker = null;
        for (const name of models.keys()) failModel(name, 'no engine');
        return;
      }
      worker.onmessage = (ev) => onWorker(ev.data);
      worker.onerror = () => {
        if (running !== 0) {
          const job = jobs.get(running);
          if (job && job.state === RUNNING) finish(job, FAILED, 'engine restarted');
          running = 0;
        }
        for (const name of models.keys()) failModel(name, 'failed');
        wake();
      };
      worker.postMessage({ type: 'init', wasm }, [wasm]);
      const early = held;
      held = [];
      for (const m of early) loadModel(m.name, m.bytes);
    }
    function loadModel(name, bytes) {
      if (!worker) {
        held.push({ name, bytes });
        return;
      }
      worker.postMessage({ type: 'load', name, bytes }, [bytes]);
    }
    function dispose() {
      if (disposed) return;
      disposed = true;
      if (worker) {
        try {
          worker.terminate();
        } catch (err) {
          // Gone already.
        }
        worker = null;
      }
      if (workerUrl) {
        try {
          URL.revokeObjectURL(workerUrl);
        } catch (err) {
          // Nothing to free.
        }
        workerUrl = '';
      }
      jobs.clear();
      queue.length = 0;
      waiters = [];
      held = [];
      running = 0;
    }
    // The runner ends a run through host.parDispose (runner.js finish and drop). par.js may install its own later
    // or earlier, so both are chained.
    let otherDispose = typeof host.parDispose === 'function' ? host.parDispose : null;
    Object.defineProperty(host, 'parDispose', {
      configurable: true,
      get() {
        return function () {
          dispose();
          if (typeof otherDispose === 'function') return otherDispose.apply(null, arguments);
          return undefined;
        };
      },
      set(fn) {
        otherDispose = fn;
      },
    });
    host.aiDispose = dispose;

    // The messages of the parent (H2: runner.js routes every wb:ai-* message here). Anything invalid is dropped.
    host.aiDev = {
      message(msg) {
        if (disposed || !msg || typeof msg !== 'object') return;
        if (msg.type === 'wb:ai-llm') {
          llmReply(msg);
        } else if (msg.type === 'wb:ai-engine') {
          if (mode === 'worker' && !worker && isBuffer(msg.wasm, 1)) startWorker(msg.wasm);
        } else if (msg.type === 'wb:ai-model') {
          const m = typeof msg.name === 'string' && MODEL_NAMES.indexOf(msg.name) >= 0 ? models.get(msg.name) : null;
          if (!m || mode !== 'worker' || m.state !== 'wait') return;
          const hasBytes = Object.prototype.hasOwnProperty.call(msg, 'bytes');
          const hasError = Object.prototype.hasOwnProperty.call(msg, 'error');
          if (hasBytes === hasError) return;
          if (hasBytes) {
            if (isBuffer(msg.bytes, 1)) loadModel(msg.name, msg.bytes);
          } else if (typeof msg.error === 'string' && REASONS.indexOf(msg.error) >= 0) {
            failModel(msg.name, msg.error);
          }
        } else if (msg.type === 'wb:ai-progress') {
          if (isCount(msg.loaded) && isCount(msg.total) && Number.isFinite(msg.loaded) && msg.loaded <= msg.total) ratio = msg.total > 0 ? msg.loaded / msg.total : 0;
        }
      },
    };

    // Suspends ----------------------------------------------------------------------------------------------------
    host.awaiters.ai = function (request, done) {
      if (request.op === 'ready') {
        const r = readiness();
        if (r !== -1) return answer(done, r === 1 ? -1 : 0);
        waiters.push({ job: -1, done });
        return undefined;
      }
      if (request.op === 'wait') {
        if (request.block !== 1 || terminal(jobs.get(request.job))) return answer(done, 0);
        waiters.push({ job: request.job, done });
        return undefined;
      }
      return answer(done, 0);
    };
    // The headless host never waits: scripted and unavailable jobs are finished at start, and a model that is still
    // loading cannot arrive without a parent.
    host.performers.ai = function (request) {
      host.result.i32 = request && request.op === 'ready' && readiness() === 1 ? -1 : 0;
    };

    def('ready_wait', '', function () {
      host.pending = { kind: 'ai', op: 'ready' };
      return 1;
    });
    def('ready', '', () => (readiness() === 1 ? -1 : 0));
    def('progress', '', function () {
      const r = readiness();
      if (required.length === 0 || r === 1) return 1;
      return Math.min(ratio, 0.99);
    });
    def('context', 's', function (text) {
      if (text.length > TEXT_MAX) return 5;
      context = text;
      return 0;
    });
    def('complete', 'sst', (text, tools, stmt) => startJob('complete', text, tools, stmt));
    def('embed', 'st', (text, stmt) => startJob('embed', text, '', stmt));
    def('transcribe', 'ist', startTranscribe);
    def('describe', 'ist', startDescribe);
    def('llm', 'sssid', (...args) => host.writeStr(llm(...args)));
    def('wait', 'ii', function (job, block) {
      host.pending = { kind: 'ai', op: 'wait', job, block: block === 1 ? 1 : 0 };
      return 1;
    });
    def('state', 'i', function (id) {
      const job = jobs.get(id);
      return job ? job.state : -1;
    });
    def('result', 'i', function (id) {
      const job = jobs.get(id);
      return host.writeStr(job && job.state === DONE ? job.text : '');
    });
    def('error', 'i', function (id) {
      const job = jobs.get(id);
      return host.writeStr(job && job.state >= FAILED ? job.reason : '');
    });
    def('cancel', 'i', function (id) {
      const job = jobs.get(id);
      if (!job || job.state > RUNNING) return;
      const at = queue.indexOf(id);
      if (at >= 0) queue.splice(at, 1);
      if (job.state === RUNNING && worker) worker.postMessage({ type: 'cancel', id });
      finish(job, CANCELLED, '');
      wake();
    });
    def('free', 'i', function (id) {
      const job = jobs.get(id);
      if (!job) return;
      const at = queue.indexOf(id);
      if (at >= 0) queue.splice(at, 1);
      jobs.delete(id);
      wake();
    });

    update();
  };
})(globalThis.WasBasRuntime);
