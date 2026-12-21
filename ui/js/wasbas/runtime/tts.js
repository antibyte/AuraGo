// The on-device narrator (WasBas speech, rows wb_tts.*). This file checks the arguments, bounds the queue at 16 lines
// and maps the engine's state to the errors 5, 7, 95 and 96; an engine object does the rest. The worker engine (P2b,
// spec 4.5 and 4.6) runs tts-worker.js in two Blob workers and plays the narration on the shared sound bus; the
// engine "none" (no speech model) answers every headless run. The rows are never traced, because they carry the
// program's text (core.js defineImport).
//
// Engine seam (every member is required):
//   state()                'loading' | 'ready' | 'missing'
//   progress()             load progress 0..1
//   voices()               [{name, language}] in catalogue order; [] unless ready
//   busy()                 true while a line waits or is heard (Narrating)
//   queued()               lines waiting, for the 16-line bound (error 7)
//   level()                level 0..1 of what is heard now
//   enqueue(line)          line {text, voice, language}: voice is a list index when ready, else the raw argument,
//                          which the engine resolves once loaded; a line whose voice fits nothing is dropped
//   synthesize(req, done)  req {text, voice (index), language}; calls done(0, handle) or done(errorNumber) once
//   whenSettled(done)      calls done() once state() is no longer 'loading'
//   stop()                 stops the line that is heard and clears the queue
//   dispose()              ends the engine at the end of the run
(function (R) {
  'use strict';
  const TEXT_MAX = 2000; // UTF-16 units, as Len counts
  const QUEUE_MAX = 16;
  const LANGUAGES = ['', 'en', 'fr', 'de', 'es', 'pt'];
  const NO_VOICE = { name: '', language: '' };
  const RATE = 24000; // samples per second of the module (tts-worker.js RATE)
  const FRAME = 1920; // samples per 80 ms frame (tts-worker.js FRAME)
  const LEVEL_STEP = 0.02; // seconds per level value (tts_levels)
  const RAMP = 0.005; // the fades of an underrun, a resume and StopNarrating
  const LEAD_MIN = 0.24; // lead rule (spec 4.6): max(0.24 s, D x (1/r - 1) + 0.16 s), at most the chunk
  const LEAD_PAD = 0.16;
  const START_DELAY = 0.02; // seconds from scheduling a (re)start to its first sample
  const MAX_ABORTS = 3; // as ai-worker.js: the third abort ends speech for the run
  const VOICES_MAX = 200;
  const VOICE_BYTES_MAX = 8 << 20;
  const ENGINE_BYTES_MAX = 16 << 20;
  const MODEL_BYTES_MAX = 128 << 20;
  const TEXT_BYTES_MAX = 4 << 20; // tokenizer.json and config.json
  const REASONS = ['missing', 'checksum', 'failed', 'unsupported'];

  // noneEngine is a device without the speech model: never ready, no voices, nothing heard.
  function noneEngine() {
    return {
      state: () => 'missing',
      progress: () => 0,
      voices: () => [],
      busy: () => false,
      queued: () => 0,
      level: () => 0,
      enqueue() {},
      synthesize(req, done) {
        done(95);
      },
      whenSettled(done) {
        done();
      },
      stop() {},
      dispose() {},
    };
  }

  function isBuffer(v, max) {
    return Object.prototype.toString.call(v) === '[object ArrayBuffer]' && v.byteLength >= 1 && v.byteLength <= max;
  }

  // usesSpeech is true when the run's compiled module imports wb_tts (runner.js compiles such modules).
  function usesSpeech(mod) {
    try {
      return !!mod && WebAssembly.Module.imports(mod).some((imp) => imp.module === 'wb_tts');
    } catch (err) {
      return false;
    }
  }

  // checkVoices returns [{name, language}] of a wb:tts-voices message, or null: 1 to 200 voices, each a name, a
  // language the engine speaks and its bytes.
  function checkVoices(msg) {
    const v = msg.voices;
    const f = msg.files;
    if (!Array.isArray(v) || !Array.isArray(f) || v.length < 1 || v.length > VOICES_MAX || v.length !== f.length) return null;
    const list = [];
    for (let i = 0; i < v.length; i++) {
      const e = v[i];
      if (!e || typeof e.name !== 'string' || !e.name || e.name.length > 64 || LANGUAGES.indexOf(e.language) < 1) return null;
      if (!isBuffer(f[i], VOICE_BYTES_MAX)) return null;
      list.push({ name: e.name, language: e.language });
    }
    return list;
  }

  // createPlayback plays the narration (spec 4.6). Each PCM batch becomes a 24 kHz AudioBufferSourceNode that starts
  // where the previous one ends, through one narration GainNode into the shared bus, so the master compressor and
  // SoundLevel apply. A chunk starts once its lead is buffered. When the scheduled audio runs dry, the gain has faded
  // out over 5 ms at the end of the last frame, and playback pauses until the lead is buffered again. The speed r is
  // measured here from the arrival of the batches: in pipeline mode the worker's speed field times only stage B's
  // decoding (tts-worker.js decodeMessage). Without an audio device nothing is heard and the level stays 0.
  function createPlayback(host, dev, changed) {
    let ctx = null;
    let gain = null;
    let sources = [];
    let pending = []; // [{pcm, levels}] waiting for the lead
    let pendingSec = 0;
    let envelope = []; // [{t0, t1, levels}] of the scheduled batches, in time order
    let endAt = 0; // context time where the scheduled audio ends
    let playing = false; // false before a start and after an underrun or a stop
    let chunkLeft = 0; // seconds of the current chunk's frame budget not yet scheduled
    let audio = 0; // seconds of audio received in this run
    let work = 0; // seconds of generation they took
    let mark = -1; // context time of the last speak or batch of the line in flight; -1 between lines

    function graph() {
      if (!ctx && dev) {
        const g = dev.graph();
        ctx = g.ctx;
        gain = ctx.createGain();
        gain.gain.value = 0;
        gain.connect(g.bus);
        dev.session({ dispose: stopNow, finish() {} });
      }
      return ctx;
    }
    function lead(left) {
      const r = work > 0 ? audio / work : 1;
      return Math.min(left, Math.max(LEAD_MIN, left * (1 / r - 1) + LEAD_PAD));
    }
    // dry notes an underrun: the fade-out at the end of the scheduled audio has begun, so playback pauses.
    function dry(now) {
      if (playing && now >= endAt - RAMP) playing = false;
    }
    function forget(src) {
      const i = sources.indexOf(src);
      if (i >= 0) sources.splice(i, 1);
      try {
        src.disconnect();
      } catch (err) {
        // Already disconnected.
      }
      changed();
    }
    // flush schedules every pending batch, after the scheduled audio or, when playback starts or resumes, after a
    // 5 ms fade-in. The gain fades out over the last 5 ms; the next batch cancels that fade if it comes in time.
    function flush() {
      if (!pending.length || !graph()) return;
      const now = ctx.currentTime;
      const g = gain.gain;
      dry(now);
      if (playing) {
        g.cancelScheduledValues(endAt - RAMP);
      } else {
        endAt = Math.max(endAt, now + START_DELAY);
        g.cancelScheduledValues(endAt);
        g.setValueAtTime(0, endAt);
        g.linearRampToValueAtTime(1, endAt + RAMP);
        playing = true;
        host.snd.wake();
      }
      for (const b of pending) {
        const sec = b.pcm.length / RATE;
        const buffer = ctx.createBuffer(1, b.pcm.length, RATE);
        buffer.copyToChannel(b.pcm, 0);
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.connect(gain);
        src.onended = () => forget(src);
        src.start(endAt);
        sources.push(src);
        envelope.push({ t0: endAt, t1: endAt + sec, levels: b.levels });
        endAt += sec;
        chunkLeft = Math.max(0, chunkLeft - sec);
      }
      pending = [];
      pendingSec = 0;
      g.setValueAtTime(1, endAt - RAMP);
      g.linearRampToValueAtTime(0, endAt);
    }
    // stop is StopNarrating: a 5 ms fade from now, then every source ends.
    function stop() {
      pending = [];
      pendingSec = 0;
      envelope = [];
      chunkLeft = 0;
      mark = -1;
      if (ctx && sources.length) {
        const now = ctx.currentTime;
        const g = gain.gain;
        g.cancelScheduledValues(now);
        g.setValueAtTime(g.value, now);
        g.linearRampToValueAtTime(0, now + RAMP);
        for (const src of sources) {
          try {
            src.stop(now + RAMP);
          } catch (err) {
            // Not started or already stopped.
          }
        }
      }
      sources = [];
      playing = false;
      endAt = 0;
      changed();
    }
    // stopNow ends everything at once: the end of the run and the audio device's reset().
    function stopNow() {
      for (const src of sources) {
        try {
          src.stop();
          src.disconnect();
        } catch (err) {
          // Already stopped.
        }
      }
      sources = [];
      pending = [];
      pendingSec = 0;
      envelope = [];
      playing = false;
      endAt = 0;
      chunkLeft = 0;
      mark = -1;
      if (gain) {
        try {
          gain.disconnect();
        } catch (err) {
          // Already disconnected.
        }
      }
      gain = null;
      ctx = null;
    }
    return {
      // begin marks the start of a line's generation (its speak message).
      begin() {
        mark = graph() ? ctx.currentTime : -1;
      },
      // chunk starts a chunk with its frame budget; what is left of the previous chunk plays now.
      chunk(budget) {
        flush();
        chunkLeft = (budget * FRAME) / RATE;
      },
      push(pcm, levels) {
        if (!pcm.length || !graph()) return;
        const now = ctx.currentTime;
        const sec = pcm.length / RATE;
        if (mark >= 0) {
          work += Math.max(0, now - mark);
          audio += sec;
          mark = now;
        }
        pending.push({ pcm, levels });
        pendingSec += sec;
        dry(now);
        if (playing || pendingSec >= lead(Math.max(chunkLeft, pendingSec)) - 1e-9) flush();
      },
      // end plays what is buffered at the end of a line.
      end() {
        flush();
        chunkLeft = 0;
        mark = -1;
      },
      // sound registers a finished SpeechSound: a 24 kHz buffer (none without a device) and the 16 kHz samples.
      sound(pcm, pcm16) {
        let buffer = null;
        if (pcm.length && graph()) {
          buffer = ctx.createBuffer(1, pcm.length, RATE);
          buffer.copyToChannel(pcm, 0);
        }
        return host.snd.addSound(buffer, pcm16);
      },
      // level is the envelope at the time that is heard now, linearly interpolated; 0 while paused or idle.
      level() {
        if (!ctx) return 0;
        const t = ctx.currentTime - (Number(ctx.outputLatency) || 0);
        while (envelope.length && envelope[0].t1 <= t) envelope.shift();
        const e = envelope[0];
        if (!e || t < e.t0 || !e.levels.length) return 0;
        const x = (t - e.t0) / LEVEL_STEP;
        const i = Math.min(Math.floor(x), e.levels.length - 1);
        const a = e.levels[i];
        const b = i + 1 < e.levels.length ? e.levels[i + 1] : a;
        return Math.max(0, Math.min(1, a + (b - a) * (x - i)));
      },
      busy() {
        return pendingSec > 0 || (!!ctx && sources.length > 0 && endAt > ctx.currentTime);
      },
      stop,
      stopNow,
    };
  }

  // workerEngine runs tts-worker.js in two Blob workers (pipeline mode, spec 4.2 and 4.5). Worker A (part 0) plans
  // and makes latents and sends them through a MessageChannel port to worker B (part 1). B decodes and posts
  // everything a line returns. The parent sends the voices, the engine and the model (wb:tts-*). This engine keeps
  // them for restarts, keeps the queue and sends one request at a time, SpeechSound requests before waiting lines.
  // A trap restarts both workers and retries the request once; the third abort ends speech for the run (95).
  function workerEngine(host, opts, send, script) {
    let state = 'loading';
    let reason = '';
    let loaded = 0;
    let total = 0;
    let voiceList = null; // [{name, language}] in catalogue order
    let voiceFiles = null; // [ArrayBuffer] in the same order
    const kept = { wasm: null, weights: null, tokenizer: null, config: null };
    let team = null; // {a, b, url, ready: loaded workers, model: model sent}
    let everLoaded = false;
    let aborts = 0;
    let lines = []; // Narrate lines waiting
    let sounds = []; // SpeechSound requests waiting
    let current = null; // the request the workers run
    let nextId = 1;
    let waiters = [];
    let lastStatus = '';
    let disposed = false;
    const playback = createPlayback(host, opts.audioDevice || null, () => update());

    function isBusy() {
      return lines.length > 0 || (current !== null && current.kind === 'stream') || playback.busy();
    }
    function update() {
      if (disposed) return;
      const s = state === 'missing' ? 'failed' : state;
      const busy = isBusy();
      const sig = s + (busy ? '!' : '') + reason;
      if (sig === lastStatus) return;
      lastStatus = sig;
      send(s === 'failed' ? { type: 'wb:tts-status', state: s, busy, reason } : { type: 'wb:tts-status', state: s, busy });
    }
    function setState(next, why) {
      state = next;
      reason = why || '';
      const list = waiters;
      waiters = [];
      for (const done of list) done();
      update();
    }
    function killWorkers() {
      if (!team) return;
      for (const w of [team.a, team.b]) {
        try {
          w.terminate();
        } catch (err) {
          // Gone already.
        }
      }
      try {
        URL.revokeObjectURL(team.url);
      } catch (err) {
        // Nothing to free.
      }
      team = null;
    }
    function sendModel() {
      if (!team || team.model || !kept.weights) return;
      team.model = true;
      for (const w of [team.a, team.b]) {
        const m = { type: 'model', weights: kept.weights.slice(0), tokenizer: kept.tokenizer.slice(0), config: kept.config.slice(0) };
        w.postMessage(m, [m.weights, m.tokenizer, m.config]);
      }
    }
    // startWorkers starts A and B from the kept bytes: init, the latent port, the voices (A only, before the model)
    // and the model once it is there.
    function startWorkers() {
      let url = '';
      const made = [];
      let channel = null;
      try {
        url = URL.createObjectURL(new Blob([script], { type: 'text/javascript' }));
        made.push(new Worker(url));
        made.push(new Worker(url));
        channel = new MessageChannel();
      } catch (err) {
        for (const w of made) w.terminate();
        if (url) URL.revokeObjectURL(url);
        giveUp('failed');
        return;
      }
      const a = made[0];
      const b = made[1];
      const mine = { a, b, url, ready: 0, model: false };
      team = mine;
      for (const w of made) {
        w.onmessage = (ev) => {
          if (team === mine) onWorker(ev.data || {});
        };
        w.onerror = () => {
          if (team === mine) fault();
        };
      }
      const wasmA = kept.wasm.slice(0);
      const wasmB = kept.wasm.slice(0);
      a.postMessage({ type: 'init', wasm: wasmA, part: 0 }, [wasmA]);
      b.postMessage({ type: 'init', wasm: wasmB, part: 1 }, [wasmB]);
      a.postMessage({ type: 'port', port: channel.port1 }, [channel.port1]);
      b.postMessage({ type: 'port', port: channel.port2 }, [channel.port2]);
      voiceFiles.forEach((bytes, index) => {
        const copy = bytes.slice(0);
        a.postMessage({ type: 'voice', index, bytes: copy }, [copy]);
      });
      sendModel();
    }
    // giveUp ends speech for the run: state missing, queued lines dropped, waiting sounds answered with 95.
    function giveUp(why) {
      if (state === 'missing') return;
      killWorkers();
      for (const key of Object.keys(kept)) kept[key] = null;
      const waiting = sounds.slice();
      if (current && current.kind === 'sound' && !current.answered) waiting.push(current);
      lines = [];
      sounds = [];
      current = null;
      playback.stop();
      setState('missing', why);
      for (const req of waiting) req.done(95);
    }
    // fault is an abort: a trap, an engine error or a worker error. Both workers restart with the kept bytes and
    // the running request is retried once; after MAX_ABORTS speech is unavailable for the run.
    function fault() {
      if (disposed || state === 'missing') return;
      aborts++;
      killWorkers();
      const req = current && !current.answered ? current : null;
      current = null;
      if (req && req.kind === 'stream') playback.stop();
      if (aborts >= MAX_ABORTS) {
        if (req && req.kind === 'sound') sounds.unshift(req);
        giveUp('failed');
        return;
      }
      if (req && !req.retried) {
        req.retried = true;
        (req.kind === 'sound' ? sounds : lines).unshift(req);
      } else if (req && req.kind === 'sound') {
        req.done(95);
      }
      startWorkers();
      update();
    }
    // pump sends the next request once both workers are loaded: a SpeechSound first, else the oldest line. A line
    // queued before the voices were known is resolved now and dropped when its voice fits nothing. "" as language
    // is the voice's own language.
    function pump() {
      if (disposed || current || !team || team.ready < 2) return;
      for (;;) {
        const req = sounds.length ? sounds.shift() : lines.shift();
        if (!req) break;
        if (typeof req.voice !== 'number') {
          req.voice = pickVoice(voiceList, req.voice);
          if (req.voice < 0) continue;
        }
        current = req;
        if (req.kind === 'stream') playback.begin();
        const lang = req.language || voiceList[req.voice].language;
        team.a.postMessage({ type: 'speak', id: req.id, voice: req.voice, lang, text: req.text, kind: req.kind });
        break;
      }
      update();
    }
    function onWorker(m) {
      if (disposed || state === 'missing') return;
      if (m.type === 'loaded') {
        team.ready++;
        if (team.ready < 2) return;
        everLoaded = true;
        if (state === 'loading') setState('ready');
        pump();
        return;
      }
      if (m.type === 'failed') {
        if (everLoaded) fault();
        else giveUp('failed');
        return;
      }
      if (m.type === 'error' && m.kind !== 'text') {
        fault();
        return;
      }
      const req = current;
      if (!req || m.id !== req.id) return;
      if (m.type === 'error') {
        // kind 'text': the plan failed, the text was too long or the sound passed 120 s (tts-worker.js MAX_*).
        current = null;
        if (req.kind === 'sound') req.done(5);
        else playback.end();
        pump();
      } else if (m.type === 'chunk') {
        if (req.kind === 'stream' && Number.isInteger(m.budget) && m.budget > 0) playback.chunk(m.budget);
      } else if (m.type === 'pcm') {
        if (req.kind === 'stream' && m.pcm instanceof Float32Array && m.levels instanceof Float32Array) playback.push(m.pcm, m.levels);
      } else if (m.type === 'sound') {
        if (req.kind === 'sound' && !req.answered && m.pcm instanceof Float32Array && m.pcm16 instanceof Float32Array) {
          req.answered = true;
          req.done(0, playback.sound(m.pcm, m.pcm16));
        }
      } else if (m.type === 'done') {
        current = null;
        if (req.kind === 'stream') playback.end();
        else if (!req.answered) req.done(95);
        pump();
      }
      update();
    }

    // The parent's messages (runner.js routes every wb:tts-* message here). Anything invalid is dropped.
    host.ttsDev = {
      message(msg) {
        if (disposed || state !== 'loading' || !msg || typeof msg !== 'object') return;
        if (msg.type === 'wb:tts-progress') {
          if (Number.isFinite(msg.loaded) && Number.isFinite(msg.total) && msg.loaded >= 0 && msg.total >= 0) {
            loaded = msg.loaded;
            total = msg.total;
          }
          return;
        }
        if (msg.type === 'wb:tts-voices') {
          const list = voiceFiles ? null : checkVoices(msg);
          if (!list) return;
          voiceList = list;
          voiceFiles = msg.files;
        } else if (msg.type === 'wb:tts-engine') {
          if (kept.wasm || !isBuffer(msg.wasm, ENGINE_BYTES_MAX)) return;
          kept.wasm = msg.wasm;
        } else if (msg.type === 'wb:tts-model') {
          if (typeof msg.error === 'string') {
            giveUp(REASONS.indexOf(msg.error) >= 0 ? msg.error : 'failed');
            return;
          }
          if (kept.weights || !isBuffer(msg.weights, MODEL_BYTES_MAX) || !isBuffer(msg.tokenizer, TEXT_BYTES_MAX) || !isBuffer(msg.config, TEXT_BYTES_MAX)) return;
          if (!voiceFiles) {
            giveUp('failed');
            return;
          }
          kept.weights = msg.weights;
          kept.tokenizer = msg.tokenizer;
          kept.config = msg.config;
        } else {
          return;
        }
        if (!team && kept.wasm && voiceFiles) startWorkers();
        else sendModel();
      },
    };

    update();
    return {
      state: () => state,
      progress: () => (state === 'ready' ? 1 : total > 0 ? Math.min(1, loaded / total) : 0),
      voices: () => (state === 'ready' ? voiceList : []),
      busy: isBusy,
      queued: () => lines.length,
      level: () => playback.level(),
      enqueue(line) {
        lines.push({ id: nextId++, kind: 'stream', text: line.text, voice: line.voice, language: line.language, retried: false });
        pump();
        update();
      },
      synthesize(req, done) {
        sounds.push({ id: nextId++, kind: 'sound', text: req.text, voice: req.voice, language: req.language, done, answered: false, retried: false });
        pump();
      },
      whenSettled(done) {
        if (state === 'loading') waiters.push(done);
        else done();
      },
      stop() {
        lines = [];
        if (current && current.kind === 'stream') {
          current = null;
          if (team) {
            team.a.postMessage({ type: 'stop' });
            team.b.postMessage({ type: 'stop' });
          }
        }
        playback.stop();
        pump();
        update();
      },
      dispose() {
        if (disposed) return;
        disposed = true;
        killWorkers();
        playback.stopNow();
        lines = [];
        sounds = [];
        current = null;
        waiters = [];
        for (const key of Object.keys(kept)) kept[key] = null;
      },
    };
  }

  // chooseEngine(host, opts) picks the engine of a run. It is the worker engine when the module imports wb_tts and the
  // page has a parent (opts.device or host.device), Worker, Blob and the worker script (R.ttsWorkerSource in exports,
  // opts.scriptBase in the IDE). Otherwise it is none, which covers headless runs and runs without wb_tts after
  // tts.js was loaded. Without WebAssembly SIMD the parent answers "unsupported" (wasbas-speech.js).
  function chooseEngine(host, opts) {
    const o = opts || {};
    const send = typeof o.device === 'function' ? o.device : typeof host.device === 'function' ? host.device : null;
    let script = '';
    if (typeof R.ttsWorkerSource === 'string') script = R.ttsWorkerSource;
    else if (o.scriptBase) script = 'importScripts(' + JSON.stringify(String(o.scriptBase) + 'tts-worker.js') + ');\n';
    if (!send || !script || typeof Worker !== 'function' || typeof Blob !== 'function' || !usesSpeech(o.wasmModule)) return noneEngine();
    return workerEngine(host, o, send, script);
  }

  // badArgs is the check of error 5: a text of 1 to 2000 units and a language of LANGUAGES, matched exactly as in Go.
  function badArgs(text, language) {
    return text.length < 1 || text.length > TEXT_MAX || LANGUAGES.indexOf(language) < 0;
  }

  // pickVoice resolves a voice argument against the run's list as the Go interpreter does (interp ttsResolve): a
  // name in any letter case, else a language code matched exactly (its first voice), else "" for the first voice.
  // -1 when nothing matches (error 96).
  function pickVoice(voices, voice) {
    const want = voice.toLowerCase();
    for (let i = 0; i < voices.length; i++) if (String(voices[i].name).toLowerCase() === want) return i;
    for (let i = 0; i < voices.length; i++) if (voice === '' || voices[i].language === voice) return i;
    return -1;
  }

  R.modules.tts = function (host, opts) {
    host.imports.wb_tts = {};
    const def = (name, sig, fn) => R.defineImport(host, 'wb_tts', name, sig, fn);
    host.awaiters = host.awaiters || {};
    const engine = chooseEngine(host, opts);
    let disposed = false;

    function dispose() {
      if (disposed) return;
      disposed = true;
      engine.dispose();
    }
    // The runner ends a run through host.parDispose (runner.js finish and drop). ai.js and par.js install theirs
    // before or after this file, so this property calls the earlier one and forwards later assignments to it.
    const before = Object.getOwnPropertyDescriptor(host, 'parDispose');
    let plain = before && !before.get ? before.value : null;
    Object.defineProperty(host, 'parDispose', {
      configurable: true,
      get() {
        return function () {
          dispose();
          const next = before && before.get ? before.get.call(host) : plain;
          return typeof next === 'function' ? next.apply(null, arguments) : undefined;
        };
      },
      set(fn) {
        if (before && before.set) before.set.call(host, fn);
        else plain = fn;
      },
    });

    function voiceAt(index) {
      const list = engine.voices();
      return index >= 0 && index < list.length ? list[index] : NO_VOICE;
    }
    // fail answers a suspend with an error that the res_i32 fetch raises at the statement, or records for
    // wb.err_take in a catchable module (core.js wb.res_i32).
    function fail(request, number, done) {
      host.result.i32 = 0;
      host.result.error = { number, stmt: request.stmt };
      done(0);
    }
    function answer(value, done) {
      host.result.i32 = value;
      done(value);
    }
    // settle carries out a suspend once the engine knows whether it has the model: readiness for ready_wait, a new
    // sound for sound (95 without the model, 96 for an unknown voice, the engine's error number otherwise).
    function settle(request, done) {
      engine.whenSettled(function () {
        const ready = !disposed && engine.state() === 'ready';
        if (request.op === 'ready') return answer(ready ? -1 : 0, done);
        if (!ready) return fail(request, 95, done);
        const voice = pickVoice(engine.voices(), request.voice);
        if (voice < 0) return fail(request, 96, done);
        engine.synthesize({ text: request.text, voice, language: request.language }, function (code, handle) {
          if (code) fail(request, code, done);
          else answer(handle | 0, done);
        });
        return undefined;
      });
    }
    // Suspends: the runner routes kind 'tts' to the awaiter (runner.js suspend). Every headless host uses the
    // performer, which answers at once, because the engine there is none and calls back synchronously.
    host.awaiters.tts = settle;
    host.performers.tts = function (request) {
      settle(request, function () {});
    };

    def('narrate', 'sss', function (text, voice, language) {
      if (badArgs(text, language)) return 5;
      const state = engine.state();
      if (state === 'missing') return 95;
      let pick = voice;
      if (state === 'ready') {
        pick = pickVoice(engine.voices(), voice);
        if (pick < 0) return 96;
      }
      if (engine.queued() >= QUEUE_MAX) return 7;
      engine.enqueue({ text, voice: pick, language });
      return 0;
    });
    def('narrating', '', () => (engine.busy() ? -1 : 0));
    def('level', '', () => engine.level());
    def('stop', '', function () {
      engine.stop();
    });
    def('sound', 'ssst', function (text, voice, language, stmt) {
      if (badArgs(text, language)) throw new R.WasBasRuntimeError(5, stmt);
      host.pending = { kind: 'tts', op: 'sound', text, voice, language, stmt };
      return 1;
    });
    def('ready_wait', '', function () {
      host.pending = { kind: 'tts', op: 'ready' };
      return 1;
    });
    def('ready', '', () => (engine.state() === 'ready' ? -1 : 0));
    def('progress', '', () => engine.progress());
    def('voices', '', () => engine.voices().length);
    def('voice_name', 'i', (index) => host.writeStr(voiceAt(index).name));
    def('voice_language', 'i', (index) => host.writeStr(voiceAt(index).language));
  };
})(globalThis.WasBasRuntime);
