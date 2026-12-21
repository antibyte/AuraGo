// The WasBas speech worker (spec 4.5). It runs wasbas-speech.wasm: part 0 is the whole model (one worker, or pipeline
// stage A), part 1 only the Mimi decoder (pipeline stage B). The runner starts it as a Blob worker that imports this
// file; every byte arrives by postMessage and the worker never fetches. The weights reach the module only through
// env.host_read, which copies from the transferred buffer while tts_load runs; the buffer is dropped afterwards.
//
// Runtime -> worker: init {wasm, part}, model {weights, tokenizer, config}, voice {index, bytes},
//   speak {id, voice, lang, text, kind}, stop {}, port {port}, stats {}.
// Worker -> runtime: ready {rate, frame}, loaded, failed {reason}, chunk {id, budget}, pcm {id, pcm, levels, speed},
//   sound {id, pcm, pcm16}, done {id}, error {id, kind, text, restarted}, stats {mem}.
// Limits: a text is 1 to 2000 UTF-16 units (MAX_TEXT), a sound line at most 120 s of audio (MAX_SOUND); both fail with kind 'text'.
// stats reports the size of the linear memory (the stage-1 gate reads it). In pipeline mode stage A sends
// line/chunk/latents/end/abort through the port, and stage B posts everything the runtime sees for the line. A trap
// (WebAssembly.RuntimeError) posts an engine error and closes the worker; the runtime starts a new one.
(function (root) {
  'use strict';
  const RATE = 24000;
  const FRAME = 1920;
  const LDIM = 32;
  const TEMPERATURE = 0.3; // spec 4.1: fixed temperature and seed
  const SEED = 4242424242424242n;
  const MAX_VOICES = 6;
  const MAX_TEXT = 2000; // UTF-16 units (String.length)
  const MAX_SOUND = 120 * RATE; // samples

  const message = (err) => String((err && err.message) || err);

  function concat(parts) {
    const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) {
      out.set(p, at);
      at += p.length;
    }
    return out;
  }

  // createSpeech instantiates the module and wraps its ABI. Methods throw on failure; an Error with kind 'text'
  // means the text could not be planned.
  async function createSpeech(wasm, part) {
    let weights = null;
    let x = null;
    const env = {
      host_read(off, dst, len) {
        off >>>= 0;
        dst >>>= 0;
        len >>>= 0;
        if (!weights || off >= weights.length) return 0;
        const n = Math.min(len, weights.length - off);
        new Uint8Array(x.memory.buffer, dst, n).set(weights.subarray(off, off + n));
        return n;
      },
    };
    const { instance } = await WebAssembly.instantiate(wasm, { env });
    x = instance.exports;
    if (x.wb_abi_version() !== 1) throw new Error('speech engine ABI ' + x.wb_abi_version() + ', want 1');
    const enc = new TextEncoder();
    const put = (bytes) => {
      const p = x.wb_alloc(bytes.length) >>> 0;
      new Uint8Array(x.memory.buffer).set(bytes, p);
      return [p, bytes.length];
    };
    const free = (b) => x.wb_free(b[0], b[1]);
    const floats = (p, n) => new Float32Array(x.memory.buffer.slice(p, p + n * 4));
    function lastError() {
      const n = x.wb_last_error(0, 0) >>> 0;
      if (!n) return '';
      const b = put(new Uint8Array(n));
      x.wb_last_error(b[0], n);
      const text = new TextDecoder().decode(new Uint8Array(x.memory.buffer, b[0], n));
      free(b);
      return text;
    }
    const fail = (what, kind) => Object.assign(new Error(lastError() || what + ' failed'), { kind: kind || 'engine' });
    const out = (p) => ({ pcm: floats(p, x.tts_pcm_len() >>> 0), levels: floats(x.tts_levels() >>> 0, x.tts_levels_len() >>> 0) });
    return {
      load(buffer, tokenizer, config) {
        weights = new Uint8Array(buffer);
        const t = put(new Uint8Array(tokenizer || 0));
        const c = put(new Uint8Array(config || 0));
        try {
          if (x.tts_load(part, weights.length, t[0], t[1], c[0], c[1]) !== 0) throw fail('load');
        } finally {
          weights = null;
          free(t);
          free(c);
        }
        if ((x.tts_sample_rate() >>> 0) !== RATE || (x.tts_frame_len() >>> 0) !== FRAME) throw new Error('unexpected sample rate or frame length');
      },
      addVoice(bytes) {
        const b = put(new Uint8Array(bytes));
        try {
          const i = x.tts_add_voice(b[0], b[1]);
          if (i < 0) throw fail('voice');
          return i;
        } finally {
          free(b);
        }
      },
      freeVoice(i) {
        x.tts_free_voice(i);
      },
      start(voice, lang, text) {
        const t = put(enc.encode(text));
        const l = put(enc.encode(lang));
        try {
          const n = x.tts_start(voice, t[0], t[1], l[0], l[1], TEMPERATURE, SEED);
          if (n < 0) throw fail('text', 'text');
          return n;
        } finally {
          free(t);
          free(l);
        }
      },
      // nextChunk prompts the next chunk and returns its frame budget, or -1 at the end.
      nextChunk() {
        const b = x.tts_next_chunk();
        if (b < -1) throw fail('chunk');
        return b;
      },
      // steps runs up to n frames in this instance; null at the end of the chunk.
      steps(n) {
        const p = x.tts_steps(n) >>> 0;
        if (!p) {
          if (x.wb_last_error(0, 0)) throw fail('steps');
          return null;
        }
        return out(p);
      },
      latents(n) {
        const p = x.tts_step_latents(n) >>> 0;
        if (!p) {
          if (x.wb_last_error(0, 0)) throw fail('latents');
          return null;
        }
        return floats(p, x.tts_latent_len() >>> 0);
      },
      decodeBegin() {
        if (x.tts_decode_begin() !== 0) throw fail('decode');
      },
      decode(latents) {
        const b = put(new Uint8Array(latents.buffer, latents.byteOffset, latents.byteLength));
        try {
          const p = x.tts_decode(b[0], latents.length / LDIM) >>> 0;
          if (!p) throw fail('decode');
          return out(p);
        } finally {
          free(b);
        }
      },
      resample16(pcm) {
        const want = Math.floor((pcm.length * 2) / 3);
        if (!want) return new Float32Array(0);
        const b = put(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength));
        try {
          const p = x.tts_resample16(b[0], pcm.length) >>> 0;
          if (!p) throw fail('resample');
          return floats(p, want);
        } finally {
          free(b);
        }
      },
      stop() {
        x.tts_stop();
      },
      memory: () => x.memory.buffer.byteLength,
    };
  }

  function boot(self) {
    let engine = null;
    let part = 0;
    let port = null;
    let chain = Promise.resolve();
    let queue = [];
    let running = false;
    let generation = 0; // bumped by stop: a running line ends before its next batch
    let lineB = null; // stage B: {id, sound} of the line being decoded
    const voiceBytes = new Map(); // runtime voice index -> bytes
    const prompted = new Map(); // runtime voice index -> module voice index, least recently used first
    const post = (m, transfer) => self.postMessage(m, transfer || []);
    const yielder = new MessageChannel();
    const wakers = [];
    yielder.port1.onmessage = () => {
      const w = wakers.shift();
      if (w) w();
    };
    const tick = () => new Promise((resolve) => {
      wakers.push(resolve);
      yielder.port2.postMessage(0);
    });

    // failLine reports a failed line; after a trap the instance is unusable and the worker ends.
    function failLine(id, err) {
      post({ type: 'error', id, kind: err && err.kind === 'text' ? 'text' : 'engine', text: message(err), restarted: false });
      if (err instanceof WebAssembly.RuntimeError) self.close();
    }

    function voiceFor(index) {
      if (typeof index !== 'number' || index < 0 || !voiceBytes.has(index)) return -1;
      if (prompted.has(index)) {
        const v = prompted.get(index);
        prompted.delete(index);
        prompted.set(index, v);
        return v;
      }
      if (prompted.size >= MAX_VOICES) {
        const [oldest, v] = prompted.entries().next().value;
        engine.freeVoice(v);
        prompted.delete(oldest);
      }
      const v = engine.addVoice(voiceBytes.get(index));
      prompted.set(index, v);
      return v;
    }

    function finish(id, sound) {
      if (sound) {
        const pcm = concat(sound);
        const pcm16 = engine.resample16(pcm);
        post({ type: 'sound', id, pcm, pcm16 }, [pcm.buffer, pcm16.buffer]);
      }
      post({ type: 'done', id });
    }

    function postPcm(id, out, t0) {
      const speed = out.pcm.length / RATE / Math.max(1e-6, (performance.now() - t0) / 1000);
      post({ type: 'pcm', id, pcm: out.pcm, levels: out.levels, speed }, [out.pcm.buffer, out.levels.buffer]);
    }

    // speakLine runs one line in part 0: alone (tts_steps) or as pipeline stage A (latents to the port).
    async function speakLine(m) {
      const gen = generation;
      const sound = m.kind === 'sound' ? [] : null;
      let samples = 0;
      const text = String(m.text || '');
      if (!text.length) throw Object.assign(new Error('empty text'), { kind: 'text' });
      if (text.length > MAX_TEXT) throw Object.assign(new Error('text longer than ' + MAX_TEXT + ' units'), { kind: 'text' });
      const tooLong = () => {
        engine.stop();
        return Object.assign(new Error('sound longer than 120 s'), { kind: 'text' });
      };
      engine.start(voiceFor(m.voice), String(m.lang || ''), text);
      if (port) port.postMessage({ type: 'line', id: m.id, kind: m.kind });
      for (;;) {
        if (gen !== generation) break;
        const budget = engine.nextChunk();
        if (budget === -1) break;
        if (port) port.postMessage({ type: 'chunk', id: m.id, budget });
        else if (!sound) post({ type: 'chunk', id: m.id, budget });
        for (let frames = 1; ; frames = 2) {
          await tick();
          if (gen !== generation) break;
          const t0 = performance.now();
          if (port) {
            const latents = engine.latents(frames);
            if (!latents) break;
            if (sound && (samples += (latents.length / LDIM) * FRAME) > MAX_SOUND) throw tooLong();
            port.postMessage({ type: 'latents', id: m.id, latents }, [latents.buffer]);
          } else {
            const out = engine.steps(frames);
            if (!out) break;
            if (sound && (samples += out.pcm.length) > MAX_SOUND) throw tooLong();
            if (sound) sound.push(out.pcm);
            else postPcm(m.id, out, t0);
          }
        }
      }
      if (gen !== generation) {
        engine.stop();
        if (port) port.postMessage({ type: 'abort', id: m.id });
        return;
      }
      if (port) port.postMessage({ type: 'end', id: m.id });
      else finish(m.id, sound);
    }

    async function pump() {
      if (running) return;
      running = true;
      try {
        while (queue.length) {
          const m = queue.shift();
          try {
            await speakLine(m);
          } catch (err) {
            if (port) port.postMessage({ type: 'abort', id: m.id });
            failLine(m.id, err);
            if (err instanceof WebAssembly.RuntimeError) return;
          }
        }
      } finally {
        running = false;
      }
    }

    // decodeMessage is pipeline stage B: it decodes what stage A sends and posts the line to the runtime.
    function decodeMessage(m) {
      if (m.type === 'line') {
        lineB = { id: m.id, sound: m.kind === 'sound' ? [] : null, samples: 0 };
        return;
      }
      if (!lineB || m.id !== lineB.id) return;
      const line = lineB;
      try {
        if (m.type === 'chunk') {
          engine.decodeBegin();
          if (!line.sound) post({ type: 'chunk', id: m.id, budget: m.budget });
        } else if (m.type === 'latents') {
          const t0 = performance.now();
          const out = engine.decode(m.latents);
          if (line.sound) {
            line.samples += out.pcm.length;
            if (line.samples > MAX_SOUND) lineB = null; // stage A has already failed the line; drop what was collected
            else line.sound.push(out.pcm);
          } else postPcm(m.id, out, t0);
        } else if (m.type === 'end') {
          lineB = null;
          finish(m.id, line.sound);
        } else if (m.type === 'abort') {
          lineB = null;
        }
      } catch (err) {
        lineB = null;
        failLine(m.id, err);
      }
    }

    async function handle(m) {
      if (m.type === 'init') {
        part = m.part === 1 ? 1 : 0;
        try {
          engine = await createSpeech(m.wasm, part);
          post({ type: 'ready', rate: RATE, frame: FRAME });
        } catch (err) {
          post({ type: 'failed', reason: message(err) });
        }
        return;
      }
      if (m.type === 'voice') {
        voiceBytes.set(m.index, m.bytes);
        if (engine && prompted.has(m.index)) {
          engine.freeVoice(prompted.get(m.index));
          prompted.delete(m.index);
        }
        return;
      }
      if (m.type === 'port') {
        port = m.port;
        if (part === 1) port.onmessage = (ev) => decodeMessage(ev.data || {});
        return;
      }
      if (m.type === 'stats') {
        post({ type: 'stats', mem: engine ? engine.memory() : 0 });
        return;
      }
      if (!engine) {
        if (m.type === 'model') post({ type: 'failed', reason: 'no engine' });
        if (m.type === 'speak') post({ type: 'error', id: m.id, kind: 'engine', text: 'no engine', restarted: false });
        return;
      }
      if (m.type === 'model') {
        try {
          prompted.clear(); // module voice indexes of an earlier model are void
          engine.load(m.weights, m.tokenizer, m.config);
          if (part === 0 && voiceBytes.has(0)) voiceFor(0); // the default voice is prompted after the load
          post({ type: 'loaded' });
        } catch (err) {
          post({ type: 'failed', reason: message(err) });
          if (err instanceof WebAssembly.RuntimeError) self.close();
        }
        return;
      }
      if (m.type === 'speak') {
        queue.push(m);
        pump();
      }
    }

    self.onmessage = (ev) => {
      const m = ev.data;
      if (!m || typeof m.type !== 'string') return;
      if (m.type === 'stop') {
        generation++;
        queue = [];
        lineB = null;
        return;
      }
      chain = chain.then(() => handle(m)).catch((err) => post({ type: 'error', id: m.id | 0, kind: 'engine', text: message(err), restarted: false }));
    };
  }

  if (typeof module === 'object' && module && module.exports) {
    module.exports = { createSpeech };
  } else if (typeof importScripts === 'function' && typeof root.postMessage === 'function') {
    boot(root);
  }
})(typeof self !== 'undefined' ? self : globalThis);
