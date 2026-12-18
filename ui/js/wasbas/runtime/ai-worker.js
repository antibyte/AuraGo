// The Cactus engine worker (plan S2-T08, K10). The runner starts it as a Blob worker that imports cactus.js and this
// file. All bytes arrive by postMessage; the worker never fetches. createEngine drives the engine and is exported for
// Node (scripts/wasbas/test-ai-unit.mjs, the real-model checks); the message loop at the end is a thin wrapper.
//
// An engine abort (a RuntimeError out of a wasm call, for example from an invalid trigger pattern in cactus_init) kills
// that instance. createEngine then boots a new one from the wasm bytes, reloads every model from the bytes it keeps and
// throws {restarted: true, text} so the caller fails the running job (spec 4.6, steps 1-6). After MAX_ABORTS aborts in
// a row with no job finished in between it stops restarting: every call then fails with STOPPED_TEXT (error 93).
(function (root) {
  'use strict';
  const TEXT_MAX = 200;
  const OUT_CAP = 65536;
  const MEDIA_CAP = 262144; // output buffer of transcribe and describe (spec 11)
  const PCM_MAX = 1920000; // 120 s at 16 kHz
  const IMAGE_SIDE = 512;
  const TEXT_IN = 4000; // longest keyword, language or options text, in UTF-16 units
  const LANGS = ['', 'en', 'de', 'fr', 'es', 'it', 'nl', 'pl']; // the same list as ai.js and the Go host
  const MAX_TOKENS = 256;
  const MAX_ABORTS = 3;
  const STOPPED_TEXT = 'engine stopped after repeated failures';
  // Timing and memory fields that differ from run to run; the probe's list plus every key ending in one of the suffixes.
  const TIMING_KEYS = new Set(['prefill_tps', 'decode_tps', 'ttft_ms', 'pass_ms', 'peak_ram_mb', 'total_time_ms', 'time_to_first_token_ms', 'prefill_tokens_per_second', 'decode_tokens_per_second', 'ram_usage_mb', 'ms', 'elapsed_ms', 'latency_ms']);
  const TIMING_SUFFIX = /_(ms|tps|mb|sec|seconds)$/;

  function dropTiming(v) {
    if (Array.isArray(v)) return v.map(dropTiming);
    if (v && typeof v === 'object') {
      const out = {};
      for (const key of Object.keys(v)) {
        if (TIMING_KEYS.has(key) || TIMING_SUFFIX.test(key)) continue;
        out[key] = dropTiming(v[key]);
      }
      return out;
    }
    return v;
  }

  // canonical removes the timing keys at any depth and writes the JSON again, so equal answers compare equal.
  function canonical(text) {
    return JSON.stringify(dropTiming(JSON.parse(text)));
  }

  // optText: an optional string input (null, undefined or a string of at most TEXT_IN units without a NUL character:
  // a C string would end there).
  function optText(v) {
    return v === null || v === undefined || (typeof v === 'string' && v.length <= TEXT_IN && v.indexOf('\x00') < 0);
  }
  // optLang: no language (null, undefined) or one of the fixed codes.
  function optLang(v) {
    return v === null || v === undefined || (typeof v === 'string' && LANGS.indexOf(v) >= 0);
  }

  function message(err) {
    const text = err && typeof err.text === 'string' ? err.text : err && err.message ? err.message : String(err);
    return text.slice(0, TEXT_MAX);
  }

  // createEngine(createCactus, wasmBytes) resolves to {load(name, bytes), complete(system, tools, text), embed(text),
  // close()}. complete returns the canonical text and embed a Float32Array. A call that fails throws
  // {restarted, text}; after a restart that could not reload a model, failed lists the model names.
  async function createEngine(createCactus, wasmBytes) {
    const enc = new TextEncoder();
    const dec = new TextDecoder();
    const models = new Map(); // name -> Uint8Array, kept for a restart
    let M = null;
    let initKey = null;
    let aborts = 0; // aborts since the last finished job
    let stopped = false;

    async function boot() {
      // The glue prints to the console; the worker has no use for it.
      return createCactus({ wasmBinary: wasmBytes instanceof Uint8Array ? wasmBytes : new Uint8Array(wasmBytes), print() {}, printErr() {} });
    }
    // HEAPU8 is read fresh in every helper: it is replaced when the heap grows.
    function str(s) {
      if (s === null || s === undefined || s === '') return 0;
      const b = enc.encode(s);
      const p = M._malloc(b.length + 1);
      if (!p) throw new Error('out of memory');
      M.HEAPU8.set(b, p);
      M.HEAPU8[p + b.length] = 0;
      return p;
    }
    function lastError() {
      const p = M._cactus_last_error();
      return p ? M.UTF8ToString(p) : '';
    }
    // A thrown value out of a wasm call (not one of our own fail() objects) means the instance is aborted: its
    // memory is not touched again, so the cleanup in the finally blocks skips the free.
    function isAbort(err) {
      return !(err && err.engineFailure);
    }
    function loadInto(bytes) {
      const p = M._malloc(Math.max(1, bytes.length));
      if (!p) throw new Error('out of memory');
      let dead = false;
      try {
        M.HEAPU8.set(bytes, p);
        return M._cactus_load(p, BigInt(bytes.length));
      } catch (err) {
        dead = isAbort(err);
        throw err;
      } finally {
        if (!dead) M._free(p);
      }
    }
    // Every engine call runs inside guarded. A thrown value is an abort (an ordinary failure is a negative return
    // code, which the callers turn into {restarted: false}); the instance is replaced and the call throws restarted.
    async function guarded(fn) {
      try {
        return fn();
      } catch (err) {
        if (err && err.engineFailure) throw err;
        throw await restart(err);
      }
    }
    async function restart(cause) {
      initKey = null;
      if (++aborts >= MAX_ABORTS) {
        // The models stay listed as loaded for the parent: jobs fail with 93 and this text, not with 92.
        stopped = true;
        M = null;
        models.clear();
        return { restarted: false, text: STOPPED_TEXT, failed: [], cause: message(cause) };
      }
      const failed = [];
      const names = [...models.keys()];
      M = null;
      try {
        M = await boot();
      } catch (err) {
        return { restarted: true, text: 'engine restarted', failed: names, cause: message(err) };
      }
      for (let i = 0; i < names.length; i++) {
        let rc = -1;
        try {
          rc = loadInto(models.get(names[i]));
        } catch (err) {
          // A second abort while reloading: this model and the rest are gone.
          M = null;
          for (let j = i; j < names.length; j++) failed.push(names[j]);
          break;
        }
        if (rc < 0) failed.push(names[i]);
      }
      for (const name of failed) models.delete(name);
      return { restarted: true, text: 'engine restarted', failed, cause: message(cause) };
    }
    function fail(text) {
      const err = { restarted: false, text: String(text).slice(0, TEXT_MAX), engineFailure: true };
      return err;
    }
    function ready() {
      if (stopped) throw fail(STOPPED_TEXT);
      if (!M) throw fail('no engine');
    }

    // media runs one transcribe or describe call. call(alloc, out, cap) allocates its inputs through alloc and returns
    // the engine's code; every block is freed afterwards unless the instance aborted (nothing is freed on a dead one).
    function media(what, call) {
      return guarded(() => {
        const ptrs = [];
        const alloc = (p) => {
          if (p) ptrs.push(p);
          return p;
        };
        let dead = false;
        try {
          const out = alloc(M._malloc(MEDIA_CAP));
          if (!out) throw fail('out of memory');
          M.HEAPU8[out] = 0;
          if (call(alloc, out, MEDIA_CAP) < 0) throw fail(lastError() || what + ' failed');
          const h = M.HEAPU8;
          let end = out;
          while (end < out + MEDIA_CAP && h[end]) end++;
          let answer;
          try {
            answer = canonical(dec.decode(h.subarray(out, end)));
          } catch (err) {
            throw fail('unreadable answer');
          }
          aborts = 0; // a finished job ends the streak
          return answer;
        } catch (err) {
          dead = isAbort(err);
          throw err;
        } finally {
          if (!dead) for (const p of ptrs) M._free(p);
        }
      });
    }

    M = await boot();

    return {
      async load(name, bytes) {
        const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
        ready();
        const rc = await guarded(() => loadInto(u8));
        if (rc < 0) throw fail(lastError() || 'load failed');
        models.set(name, u8);
        return true;
      },
      async complete(system, tools, text) {
        ready();
        return guarded(() => {
          const key = system + '\x00' + tools;
          if (key !== initKey) {
            const a = str(system);
            const b = str(tools);
            const rc = M._cactus_init(a, b, 0);
            if (a) M._free(a);
            if (b) M._free(b);
            if (rc < 0) throw fail(lastError() || 'init failed');
            initKey = key;
          }
          M._cactus_reset();
          const input = str(text);
          const out = M._malloc(OUT_CAP);
          if (!out) throw fail('out of memory');
          let dead = false;
          try {
            M.HEAPU8[out] = 0;
            const rc = M._cactus_complete(input, 0, 0, MAX_TOKENS, out, OUT_CAP);
            if (rc < 0) throw fail(lastError() || 'complete failed');
            const h = M.HEAPU8;
            let end = out;
            while (end < out + OUT_CAP && h[end]) end++;
            const raw = dec.decode(h.subarray(out, end));
            let answer;
            try {
              answer = canonical(raw);
            } catch (err) {
              throw fail('unreadable answer');
            }
            aborts = 0; // a finished job ends the streak
            return answer;
          } catch (err) {
            dead = isAbort(err);
            throw err;
          } finally {
            if (!dead) {
              if (input) M._free(input);
              M._free(out);
            }
          }
        });
      },
      async embed(text) {
        ready();
        return guarded(() => {
          const a = str(text);
          let dead = false;
          try {
            const dim = M._cactus_embed(a, 0, 0, 0, 0);
            if (!(dim > 0)) throw fail(lastError() || 'embed failed');
            const o = M._malloc(dim * 4);
            if (!o) throw fail('out of memory');
            try {
              const rc = M._cactus_embed(a, 0, 0, o, dim);
              if (rc < 0) throw fail(lastError() || 'embed failed');
              const vec = Float32Array.from(new Float32Array(M.HEAPU8.buffer, o, dim));
              aborts = 0; // a finished job ends the streak
              return vec;
            } catch (err) {
              dead = isAbort(err);
              throw err;
            } finally {
              if (!dead) M._free(o);
            }
          } catch (err) {
            dead = dead || isAbort(err);
            throw err;
          } finally {
            if (a && !dead) M._free(a);
          }
        });
      },
      // transcribe and describe check their input here, the last line of defence: the runner sits beside program code.
      // Neither call touches the init cache or cactus_reset (probe: the complete state is unchanged after both).
      async transcribe(pcm, language, keywords) {
        if (!(pcm instanceof Float32Array) || pcm.length < 1 || pcm.length > PCM_MAX || !optLang(language) || !optText(keywords)) throw fail('bad input');
        ready();
        return media('transcribe', (alloc, out, cap) => {
          const p = alloc(M._malloc(pcm.length * 4));
          if (!p) throw fail('out of memory');
          new Float32Array(M.HEAPU8.buffer, p, pcm.length).set(pcm);
          const lang = alloc(str(language));
          const kw = alloc(str(keywords));
          return M._cactus_transcribe(p, pcm.length, lang, kw, 1, out, cap);
        });
      },
      async describe(rgb, width, height, options, language) {
        const side = (n) => Number.isInteger(n) && n >= 1 && n <= IMAGE_SIDE;
        if (!(rgb instanceof Uint8Array) || !side(width) || !side(height) || rgb.length !== width * height * 3 || typeof options !== 'string' || options.length > TEXT_IN || options.indexOf('\x00') >= 0 || !optLang(language)) throw fail('bad input');
        ready();
        return media('describe', (alloc, out, cap) => {
          const p = alloc(M._malloc(rgb.length));
          if (!p) throw fail('out of memory');
          M.HEAPU8.set(rgb, p);
          const opt = alloc(str(options || '{}')); // always a real string, never null
          const lang = alloc(str(language));
          return M._cactus_describe(p, width, height, opt, lang, 0, out, cap);
        });
      },
      close() {
        M = null;
        models.clear();
        initKey = null;
      },
    };
  }

  // The worker loop. One message at a time: every handler runs on a promise chain, so a job never starts while a
  // restart is still reloading.
  function boot(self) {
    let engine = null;
    let wasm = null;
    let chain = Promise.resolve();
    const cancelled = new Set();
    const post = (msg, transfer) => self.postMessage(msg, transfer || []);
    const failures = (err) => (err && Array.isArray(err.failed) ? err.failed : []);

    async function handle(m) {
      if (m.type === 'init') {
        wasm = m.wasm;
        try {
          engine = await createEngine(self.createCactus, wasm);
          post({ type: 'ready' });
        } catch (err) {
          post({ type: 'failed', name: '', text: message(err) });
        }
        return;
      }
      if (m.type === 'cancel') return; // taken in onmessage, ahead of the chain
      if (!engine) {
        if (m.type === 'job') post({ type: 'error', id: m.id, text: 'no engine', restarted: false });
        else if (m.type === 'load') post({ type: 'failed', name: m.name, text: 'no engine' });
        return;
      }
      if (m.type === 'load') {
        try {
          await engine.load(m.name, m.bytes);
          post({ type: 'loaded', name: m.name });
        } catch (err) {
          post({ type: 'failed', name: m.name, text: message(err) });
          for (const name of failures(err)) if (name !== m.name) post({ type: 'failed', name, text: 'engine restarted' });
        }
        return;
      }
      if (m.type === 'job') {
        if (cancelled.delete(m.id)) return;
        try {
          if (m.kind === 'embed') {
            const vec = await engine.embed(m.text);
            post({ type: 'done', id: m.id, result: vec }, [vec.buffer]);
          } else if (m.kind === 'transcribe') {
            post({ type: 'done', id: m.id, result: await engine.transcribe(m.pcm, m.language, m.keywords) });
          } else if (m.kind === 'describe') {
            post({ type: 'done', id: m.id, result: await engine.describe(m.rgb, m.width, m.height, m.options, m.language) });
          } else if (m.kind === 'complete') {
            post({ type: 'done', id: m.id, result: await engine.complete(m.system || '', m.tools || '', m.text) });
          } else {
            post({ type: 'error', id: m.id, text: 'unknown job kind', restarted: false });
          }
        } catch (err) {
          post({ type: 'error', id: m.id, text: message(err), restarted: !!(err && err.restarted) });
          for (const name of failures(err)) post({ type: 'failed', name, text: 'engine restarted' });
        } finally {
          cancelled.delete(m.id); // a cancel that arrived while the job ran is spent
        }
      }
    }

    self.onmessage = function (ev) {
      const m = ev.data;
      if (!m || typeof m.type !== 'string') return;
      if (m.type === 'cancel') cancelled.add(m.id); // at once: it also reaches a job that is queued behind the running one
      chain = chain.then(() => handle(m)).catch((err) => post({ type: 'error', id: m.id | 0, text: message(err), restarted: false }));
    };
  }

  if (typeof module === 'object' && module && module.exports) {
    module.exports = { createEngine, canonical };
  } else if (typeof importScripts === 'function' && typeof root.postMessage === 'function') {
    boot(root);
  }
})(typeof self !== 'undefined' ? self : globalThis);
