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

  R.modules.ai = function (host, opts) {
    host.imports.wb_ai = {};
    const def = (name, sig, fn) => R.defineImport(host, 'wb_ai', name, sig, fn);
    host.awaiters = host.awaiters || {};

    // The models this program needs: complete or embed need needle3. Without the compiled module (a program that
    // does not use wb_ai after ai.js was loaded) the module is inert.
    const required = [];
    const mod = opts && opts.wasmModule;
    if (mod && typeof WebAssembly === 'object' && typeof WebAssembly.Module.imports === 'function') {
      for (const imp of WebAssembly.Module.imports(mod)) {
        if (imp.module === 'wb_ai' && (imp.name === 'complete' || imp.name === 'embed') && required.indexOf('needle3') < 0) required.push('needle3');
      }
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
    } else if (required.length > 0 && send && typeof Worker === 'function' && typeof Blob === 'function' && opts.scriptBase) {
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
    function failedReason() {
      for (const m of models.values()) if (m.state === 'failed') return m.reason;
      return 'missing';
    }
    function update() {
      if (!send || script || required.length === 0) return;
      const r = readiness();
      const state = r === 1 ? 'ready' : r === 0 ? 'failed' : 'loading';
      const busy = running !== 0;
      const sig = state + (busy ? '!' : '');
      if (sig === lastStatus) return;
      lastStatus = sig;
      post({ type: 'wb:ai-status', state, busy });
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
    }
    function failQueued() {
      // A failed model fails every job that waits for it with 92.
      if (readiness() !== 0) return;
      const reason = failedReason();
      for (const id of queue.splice(0)) {
        const job = jobs.get(id);
        if (job && job.state === QUEUED) finish(job, UNAVAILABLE, reason);
      }
    }

    // The scripted engine (K13): answers are consumed in job start order, and a job finishes at once.
    function runScripted(job) {
      const a = script.answers[scriptAt++];
      if (!a || typeof a !== 'object') return finish(job, FAILED, 'script');
      if (typeof a.error === 'string') return finish(job, FAILED, a.restarted === true ? 'engine restarted' : cutReason(a.error));
      if (job.kind === 'complete' && typeof a.text === 'string') {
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

    // pump hands the next queued job to the worker when it is idle and the model is loaded.
    function pump() {
      if (mode !== 'worker' || !worker || running !== 0 || queue.length === 0) return;
      const m = models.get('needle3');
      if (!m || m.state !== 'loaded') return;
      const id = queue.shift();
      const job = jobs.get(id);
      if (!job || job.state !== QUEUED) return pump();
      job.state = RUNNING;
      running = id;
      worker.postMessage({ type: 'job', id, kind: job.kind, system: job.system, tools: job.tools, text: job.input });
      return undefined;
    }

    function startJob(kind, input, tools, stmt) {
      if (jobs.size >= MAX_LIVE) throw new R.WasBasRuntimeError(7, stmt);
      if (typeof input !== 'string' || input.length < 1 || input.length > TEXT_MAX) throw new R.WasBasRuntimeError(5, stmt);
      const id = nextId++;
      const job = { id, kind, state: QUEUED, reason: '', text: '', input, tools, system: context };
      jobs.set(id, job);
      if (mode === 'script') {
        runScripted(job);
      } else if (readiness() === 0 || mode === 'none') {
        finish(job, UNAVAILABLE, failedReason());
      } else {
        queue.push(id);
        pump();
        update();
      }
      return id;
    }

    // Worker side -----------------------------------------------------------------------------------------------
    function failModel(name, reason) {
      const m = models.get(name);
      if (!m || m.state === 'failed') return;
      m.state = 'failed';
      m.reason = reason;
      failQueued();
      wake();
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
          } else if (job.kind === 'complete' && typeof d.result === 'string') {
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
      const base = String(opts.scriptBase);
      const vendor = base.replace(/\/js\/wasbas\/runtime\/$/, '/js/vendor/wasbas/');
      const body = 'importScripts(' + JSON.stringify(vendor + 'cactus.js') + ', ' + JSON.stringify(base + 'ai-worker.js') + ');\n';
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
        if (msg.type === 'wb:ai-engine') {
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
