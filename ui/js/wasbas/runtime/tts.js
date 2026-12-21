// The on-device narrator (WasBas speech P2a, rows wb_tts.*). This file checks the arguments, bounds the queue at
// 16 lines and maps the engine's state to the errors 5, 7, 95 and 96; an engine object does the rest. P2a ships
// only the engine "none" (no speech model), which is also the answer of every headless run. The rows are never
// traced, because they carry the program's text (core.js defineImport).
//
// Engine seam (P2b adds the worker engine over tts-worker.js; every member is required):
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

  // chooseEngine(host, opts) picks the engine of a run. P2a: always none. P2b: the worker engine when the page has a
  // parent (opts.device or host.device), Worker and Blob; none headless; a missing engine without WebAssembly SIMD.
  function chooseEngine() {
    return noneEngine();
  }

  // badArgs is the check of error 5: a text of 1 to 2000 units and a language of LANGUAGES, matched exactly as in Go.
  function badArgs(text, language) {
    return text.length < 1 || text.length > TEXT_MAX || LANGUAGES.indexOf(language) < 0;
  }

  // pickVoice resolves a voice argument against the run's list (spec 3): "" is the first voice, a name matches in
  // any case, a language code picks the first voice of that language. -1 when nothing matches.
  function pickVoice(voices, voice) {
    if (voices.length === 0) return -1;
    if (voice === '') return 0;
    const want = voice.toLowerCase();
    for (let i = 0; i < voices.length; i++) if (String(voices[i].name).toLowerCase() === want) return i;
    for (let i = 0; i < voices.length; i++) if (voices[i].language === want) return i;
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
    // Suspends: P2b routes kind 'tts' to the awaiter (runner.js:475). Until then, and in every headless host, the
    // performer answers at once, which needs an engine that calls back synchronously (none does).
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
