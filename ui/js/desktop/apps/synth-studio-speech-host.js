// SPDX-License-Identifier: MIT
// Synth Studio Retro Speech host (plan 4): assets, the two render Workers, text parsing and the Arrange clip
// cache. Plan 5 adds live(), speak() and encodeWavMono(). Contract: plan 0 section 4h.
(function (root, factory) { const api = factory(root); if (typeof module === 'object' && module && module.exports) module.exports = api; else root.SynthStudioSpeechHost = api; })(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
  'use strict';

  const RATE = 44100;
  const LIMITS = Object.freeze({ clipSeconds: 180, liveHeadSeconds: 4, voices: 4, debounceMs: 150, idleMs: 30000, cursorResetMs: 2000, crossfadeMs: 10, chordMs: 30, startMs: 30000, renderMs: 120000 });
  const ASSETS = Object.freeze({
      abi: '/js/desktop/apps/synth-studio-speech-abi.js',
      worker: '/js/desktop/apps/synth-studio-speech-worker.js',
      wasm: '/js/vendor/speech/speech.wasm',
      roms: Object.freeze({ sc01: '/js/vendor/speech/roms/sc01a.bin', al2: '/js/vendor/speech/roms/sp0256a-al2.bin' }),
      cmudict: '/js/vendor/speech/cmudict.bin',
      deRules: '/js/vendor/speech/de-rules.json',
      ti99Phones: '/js/vendor/speech/ti99-phones.json'
  });
  // Equal to SynthStudioModel.SPEECH_DEFAULTS. A missing or partial voice falls back to these.
  const VOICE_DEFAULTS = Object.freeze({ chip: 'al2', speed: 1, glide: 0.03, vibratoDepth: 0.15, vibratoRate: 5.5, clock: 0 });
  const VOICE_KEYS = Object.freeze(['chip', 'speed', 'glide', 'vibratoDepth', 'vibratoRate', 'clock']);

  // Plans 1-3 modules are read at call time, so the load order of the page scripts does not matter.
  const mod = (name) => root['SynthStudioSpeech' + name] || null;

  function rsError(code, engineCode, op, message) {
      const err = new Error(message || ('speech ' + op + ' failed: ' + code + (engineCode ? ' (' + engineCode + ')' : '')));
      err.code = code;
      err.engineCode = engineCode || 0;
      err.op = op;
      return err;
  }

  function versioned(url) {
      const lazy = root.AuraLazyAssets;
      if (lazy && typeof lazy.versionedURL === 'function') return lazy.versionedURL(url);
      return url + '?v=' + encodeURIComponent(root.BUILD_VERSION || 'dev');
  }

  // ---- assets -------------------------------------------------------------------------------

  async function fetchBytes(url) {
      const res = await root.fetch(versioned(url));
      if (!res || !res.ok) throw rsError(10, 0, 'asset', 'speech asset ' + url + ' failed: ' + (res ? res.status : 0));
      return new Uint8Array(await res.arrayBuffer());
  }
  async function fetchJson(url) {
      const res = await root.fetch(versioned(url));
      if (!res || !res.ok) throw rsError(10, 0, 'asset', 'speech asset ' + url + ' failed: ' + (res ? res.status : 0));
      return res.json();
  }
  // A failed fetch or a ROM of the wrong size is null; the Worker then reports that chip as unavailable.
  async function loadRom(name) {
      try {
          const Abi = mod('Abi'), want = Abi && Abi.ROM_BYTES ? Abi.ROM_BYTES[name] : 0;
          const bytes = await fetchBytes(ASSETS.roms[name]);
          return want && bytes.length === want ? bytes.slice().buffer : null;
      } catch (_err) {
          return null;
      }
  }

  let assetPromise = null;
  // A ROM that did not load is null in the result, which is still used; the next call fetches again (L3).
  function assets() {
      if (assetPromise) return assetPromise;
      const p = (async () => {
          const [bytes, sc01, al2] = await Promise.all([fetchBytes(ASSETS.wasm), loadRom('sc01'), loadRom('al2')]);
          const module = await root.WebAssembly.compile(bytes);
          if ((!sc01 || !al2) && assetPromise === p) assetPromise = null;
          return { module, bytes, roms: { sc01, al2 } };
      })();
      assetPromise = p;
      p.catch(() => { if (assetPromise === p) assetPromise = null; });
      return p;
  }

  // Posts the compiled module; browsers that cannot clone it get the bytes (DataCloneError).
  function postWithModule(target, msg, a) {
      try {
          target.postMessage(Object.assign({}, msg, { module: a.module }));
      } catch (err) {
          if (!err || err.name !== 'DataCloneError') throw err;
          target.postMessage(Object.assign({}, msg, { bytes: a.bytes }));
      }
  }

  // ---- state shared by both renderers ---------------------------------------------------------

  let engineState = 'idle';
  const chips = { ti99: false, sc01: false, al2: false };
  let dictState = 'idle', deState = 'idle';

  function status() {
      return { state: engineState, chips: { ti99: chips.ti99, sc01: chips.sc01, al2: chips.al2 }, dict: dictState, german: deState };
  }

  // Part of every clip key (P25). `dict` and `de` are 'pending' until the dictionary or the German rules have loaded or failed.
  function VERSION() {
      const v = (name) => { const m = mod(name); return m && m.VERSION !== undefined ? m.VERSION : 0; };
      const Abi = mod('Abi'), Lexicon = mod('Lexicon');
      return {
          engine: Abi && Abi.ENGINE_VERSION !== undefined ? Abi.ENGINE_VERSION : 0,
          lexicon: v('Lexicon'), text: v('Text'), chips: v('Chips'), ti99: v('Ti99'), score: v('Score'),
          dict: dictState === 'ready' ? ((Lexicon && Lexicon.DICT_ID) || 'none') : dictState === 'failed' ? 'none' : 'pending',
          de: deState === 'ready' ? 'ready' : deState === 'failed' ? 'none' : 'pending'
      };
  }

  // ---- renderers ------------------------------------------------------------------------------

  // One lazy classic Worker with the speech engine; terminated after LIMITS.idleMs without requests and
  // restarted on demand. close() terminates it now; the renderer stays usable.
  // opts.startMs and opts.renderMs replace LIMITS.startMs and LIMITS.renderMs (tests).
  function createRenderer(opts) {
      let worker = null, up = null, upWait = null, engine = null, engineWait = null, idle = null, busy = 0, nextId = 1;
      let upTimer = null, engineTimer = null;
      const startMs = (opts && opts.startMs) || LIMITS.startMs, renderMs = (opts && opts.renderMs) || LIMITS.renderMs;
      const waiting = new Map();
      // Timers of the Worker are cleared on every exit and do not keep Node alive.
      const later = (fn, ms) => { const t = root.setTimeout(fn, ms); if (t && typeof t.unref === 'function') t.unref(); return t; };
      const stop = (t) => { if (t) root.clearTimeout(t); return null; };

      const teardown = (err) => {
          const w = worker;
          worker = null;
          up = null;
          engine = null;
          if (idle) { root.clearTimeout(idle); idle = null; }
          upTimer = stop(upTimer);
          engineTimer = stop(engineTimer);
          if (w) {
              w.onmessage = null;
              w.onerror = null;
              w.onmessageerror = null;
              try { w.terminate(); } catch (_err) { /* already gone */ }
          }
          if (upWait) { upWait.reject(err); upWait = null; }
          if (engineWait) { engineWait.reject(err); engineWait = null; }
          const list = Array.from(waiting.values());
          waiting.clear();
          for (const q of list) q.reject(err);
      };

      const onMessage = (w) => (e) => {
          if (worker !== w) return;
          const d = e && e.data;
          if (!d) return;
          if (d.type === 'ready') { upTimer = stop(upTimer); if (upWait) { upWait.resolve(); upWait = null; } return; }
          if (d.type === 'engineReady') {
              const c = d.chips || {};
              chips.ti99 = c.ti99 !== false;
              chips.sc01 = !!c.sc01;
              chips.al2 = !!c.al2;
              engineState = 'ready';
              engineTimer = stop(engineTimer);
              if (engineWait) { const q = engineWait; engineWait = null; q.resolve(); }
              return;
          }
          if (d.type === 'failed' && d.id == null) {
              const err = rsError(d.code, d.engineCode, 'engine', d.message);
              engineTimer = stop(engineTimer);
              if (engineWait) { const q = engineWait; engineWait = null; q.reject(err); } else teardown(err);
              return;
          }
          const q = waiting.get(d.id);
          if (!q) return;
          waiting.delete(d.id);
          if (d.type === 'failed') q.reject(rsError(d.code, d.engineCode, q.op, d.message));
          else if (d.type === 'rendered') q.resolve({ pcm: new Float32Array(d.pcm), frames: d.frames, peak: d.peak });
          else if (d.type === 'tables') q.resolve(d.tables);
          else q.resolve(d);
      };

      const start = () => {
          if (up) return up;
          const w = new root.Worker(versioned(ASSETS.worker));
          worker = w;
          up = new Promise((resolve, reject) => { upWait = { resolve, reject }; });
          up.catch(() => { /* surfaced through the awaiting caller */ });
          w.onmessage = onMessage(w);
          const dead = (ev) => { if (worker === w) teardown(rsError(21, 0, 'worker', (ev && ev.message) || 'speech worker error')); };
          w.onerror = dead;
          w.onmessageerror = dead;
          w.postMessage({ type: 'init', abiUrl: versioned(ASSETS.abi) });
          upTimer = later(() => { if (worker === w) teardown(rsError(21, 0, 'worker', 'speech worker does not answer')); }, startMs);
          return up;
      };

      const ensureEngine = () => {
          if (engine) return engine;
          if (engineState !== 'ready') engineState = 'loading';
          const p = (async () => {
              const a = await assets();
              await start();
              const w = worker;
              if (!w) throw rsError(20, 0, 'engine', 'speech renderer closed');
              const done = new Promise((resolve, reject) => { engineWait = { resolve, reject }; });
              postWithModule(w, { type: 'engine', roms: { sc01: a.roms.sc01, al2: a.roms.al2 } }, a);
              engineTimer = stop(engineTimer);
              engineTimer = later(() => { if (worker === w && engineWait) teardown(rsError(21, 0, 'engine', 'speech worker does not answer')); }, startMs);
              await done;
          })();
          engine = p;
          p.catch((err) => {
              if (engine === p) engine = null;
              if (!err || err.code !== 20) engineState = 'failed';
          });
          return p;
      };

      // A chip whose ROM did not load: fetch the assets again and post the engine a second time (L3). Not while the engine
      // starts or other requests wait. render() asks for the chip it renders, warm() (ready()) for any ROM chip.
      const reloadIfMissing = (missing) => { if (missing && engine && engineState === 'ready' && !engineWait && busy === 0) engine = null; };

      const armIdle = () => {
          if (busy !== 0 || !worker) return;
          idle = root.setTimeout(() => { idle = null; if (busy === 0) teardown(rsError(20, 0, 'idle', 'speech renderer idle')); }, LIMITS.idleMs);
          if (idle && typeof idle.unref === 'function') idle.unref();
      };
      const enter = () => { busy++; if (idle) { root.clearTimeout(idle); idle = null; } };
      const leave = () => { busy--; armIdle(); };

      const call = async (op, msg, transfer) => {
          enter();
          try {
              await ensureEngine();
              const w = worker;
              if (!w) throw rsError(20, 0, op, 'speech renderer closed');
              return await new Promise((resolve, reject) => {
                  const id = nextId++;
                  let timer = null;
                  const done = (fn) => (v) => { timer = stop(timer); fn(v); };
                  waiting.set(id, { resolve: done(resolve), reject: done(reject), op });
                  timer = later(() => { if (worker === w) teardown(rsError(21, 0, op, 'speech worker does not answer')); }, renderMs);
                  try { w.postMessage(Object.assign({ id }, msg), transfer || []); } catch (err) { waiting.delete(id); timer = stop(timer); reject(err); }
              });
          } finally {
              leave();
          }
      };

      return {
          // req = Score.sing() output: { chip, clock, voices: [events[]], frames, trim }.
          render(req) {
              const r = req || {}, Abi = mod('Abi');
              const voices = Array.isArray(r.voices) ? r.voices : [];
              if (!Abi || typeof Abi.packEvents !== 'function') return Promise.reject(rsError(10, 0, 'render', 'speech ABI not loaded'));
              if (voices.length < 1 || voices.length > LIMITS.voices) return Promise.reject(rsError(31, 0, 'render', 'a speech render needs 1 to 4 voices'));
              const frames = Math.round(Number(r.frames) || 0);
              if (frames < 1 || frames > LIMITS.clipSeconds * RATE) return Promise.reject(rsError(31, 0, 'render', 'speech render length out of range'));
              let packed;
              try { packed = voices.map((v) => Abi.packEvents(v).slice().buffer); } catch (err) { return Promise.reject(err); }
              const trim = Math.max(0, Math.round(Number(r.trim) || 0));
              reloadIfMissing(chips[String(r.chip)] === false);
              return call('render', { type: 'render', chip: String(r.chip), clock: r.clock | 0, voices: packed, frames, trim, limit: true }, packed);
          },
          tables() { return call('tables', { type: 'tables' }); },
          // Loads the engine without rendering (ready()).
          warm() {
              reloadIfMissing(chips.sc01 === false || chips.al2 === false);
              enter();
              return ensureEngine().finally(leave);
          },
          close() { teardown(rsError(20, 0, 'close', 'speech renderer closed')); }
      };
  }

  let clipRenderer = null, liveOne = null;
  // The clip and Speak Worker.
  function renderer() {
      if (!clipRenderer) clipRenderer = createRenderer();
      return clipRenderer;
  }
  // The live Worker (P2); plan 5 uses it.
  function liveRenderer() {
      if (!liveOne) liveOne = createRenderer();
      return liveOne;
  }
  function ready() {
      return renderer().warm().then(status, status);
  }

  // ---- text ------------------------------------------------------------------------------------

  let dictPromise = null;
  // A failed load is not kept: the next call fetches again. The state stays 'failed' during the retry (L3).
  function dictionary() {
      if (dictPromise) return dictPromise;
      if (dictState !== 'failed') dictState = 'loading';
      const p = (async () => {
          try {
              const Lexicon = mod('Lexicon');
              if (!Lexicon) throw rsError(10, 0, 'dictionary', 'speech lexicon not loaded');
              const dict = await Lexicon.openDictionary(await fetchBytes(ASSETS.cmudict), {});
              dictState = 'ready';
              return dict;
          } catch (_err) {
              dictState = 'failed';
              return null;
          }
      })();
      dictPromise = p;
      p.then((d) => { if (d === null && dictPromise === p) dictPromise = null; });
      return p;
  }

  let dePromise = null;
  function german() {
      if (dePromise) return dePromise;
      if (deState !== 'failed') deState = 'loading';
      const p = (async () => {
          try {
              const Lexicon = mod('Lexicon');
              if (!Lexicon) throw rsError(10, 0, 'german', 'speech lexicon not loaded');
              const g2p = await Lexicon.createGerman(await fetchJson(ASSETS.deRules));
              deState = 'ready';
              return g2p;
          } catch (_err) {
              deState = 'failed';
              return null;
          }
      })();
      dePromise = p;
      p.then((g) => { if (g === null && dePromise === p) dePromise = null; });
      return p;
  }

  let ti99Promise = null;
  function ti99() {
      if (ti99Promise) return ti99Promise;
      const p = (async () => {
          const Ti99 = mod('Ti99');
          if (!Ti99) throw rsError(10, 0, 'ti99', 'speech TI-99 module not loaded');
          const table = Ti99.validate(await fetchJson(ASSETS.ti99Phones));
          return Ti99.prepare(table, await renderer().tables());
      })();
      ti99Promise = p;
      p.catch(() => { if (ti99Promise === p) ti99Promise = null; });
      return p;
  }

  // German uses the German rules; without them (or for English) the dictionary path runs.
  async function parse(text, lang) {
      const Text = mod('Text');
      if (!Text) throw rsError(10, 0, 'parse', 'speech text module not loaded');
      const l = lang === 'de' ? 'de' : 'en';
      const g2p = l === 'de' ? await german() : null;
      const dict = l === 'en' || !g2p ? await dictionary() : null;
      return Text.parse(String(text || ''), l, { dict, german: g2p });
  }

  // ---- Arrange clips ----------------------------------------------------------------------------

  // Everything a clip render depends on, in canonical order (P25): the voice in VOICE_KEYS order, notes sorted
  // by start, pitch, duration and velocity, controllers in clip order, the clip length and the timing.
  function renderInputs(track, clip, timing) {
      const s = (track && track.speech) || {}, c = clip || {}, sp = c.speech || {}, t = timing || {};
      const voice = {};
      for (const k of VOICE_KEYS) voice[k] = s[k] !== undefined ? s[k] : VOICE_DEFAULTS[k];
      const notes = (Array.isArray(c.notes) ? c.notes : []).map((n) => ({ start: n.start, pitch: n.pitch, duration: n.duration, velocity: n.velocity }))
          .sort((a, b) => a.start - b.start || a.pitch - b.pitch || a.duration - b.duration || a.velocity - b.velocity);
      const controllers = (Array.isArray(c.controllers) ? c.controllers : []).map((x) => ({ tick: x.tick, type: x.type, value: x.value }));
      return { voice, text: typeof sp.text === 'string' ? sp.text : '', lang: sp.lang === 'de' ? 'de' : 'en', notes, controllers,
          length: c.length, tempo: Number(t.tempo) || 120, ppq: Number(t.ppq) || 480 };
  }

  // P25: start, name and ids are not part of the key.
  function clipKey(track, clip, timing) {
      if (!track || track.instrument !== 'speech' || !clip) return '';
      const r = renderInputs(track, clip, timing);
      return JSON.stringify(['speech', VERSION(), r.voice, r.text, r.lang, r.notes.map((n) => [n.start, n.pitch, n.duration, n.velocity]),
          r.controllers.map((x) => [x.tick, x.type, x.value]), r.length, r.tempo, r.ppq]);
  }

  async function defaultPrepareInputs(r) {
      const Score = mod('Score');
      if (!Score) throw rsError(10, 0, 'score', 'speech score module not loaded');
      const parsed = await parse(r.text, r.lang);
      const t99 = r.voice.chip === 'ti99' ? await ti99() : null;
      return Score.sing({ chip: r.voice.chip, syllables: parsed.syllables, units: parsed.units, notes: r.notes, controllers: r.controllers, voice: r.voice,
          timing: { tempo: r.tempo, ppq: r.ppq }, length: r.length, ti99: t99 });
  }

  // Same shape as the SID createClips(), keyed by clipKey(track, clip, timing). deps (all optional, for Node
  // tests): prepareInputs(renderInputs) -> render request, render(request) -> { pcm, frames, peak },
  // makeBuffer(out) -> AudioBuffer, settle() -> Promise awaited before keys are computed (the dictionary and the German rules).
  function createClips(deps) {
      const d = deps || {};
      const prepareInputs = typeof d.prepareInputs === 'function' ? d.prepareInputs : defaultPrepareInputs;
      const render = typeof d.render === 'function' ? d.render : (req) => renderer().render(req);
      const makeBuffer = typeof d.makeBuffer === 'function' ? d.makeBuffer : (out) => audioBufferOf(out.pcm);
      const settle = typeof d.settle === 'function' ? d.settle : () => Promise.all([dictionary(), german()]);
      const KEEP_UNUSED = 4; // settled renders no owner references, kept for undo; older ones are dropped
      const cache = new Map(); // key -> AudioBuffer | 'pending' | 'failed' | 'too_long' | 'empty'; Map order = least recently used first
      const owners = new Map(); // owner (window id) -> Set of keys its last prepare() referenced
      let queue = Promise.resolve();
      let epoch = 0;
      let holders = 0;

      const isSpeech = (t) => !!t && t.instrument === 'speech';
      const hasNotes = (c) => !!c && Array.isArray(c.notes) && c.notes.length > 0;
      const framesOf = (r) => Math.round(Number(r.length) * 60 / (r.tempo * r.ppq) * RATE);
      const touch = (k) => { const v = cache.get(k); cache.delete(k); cache.set(k, v); };
      const prune = () => {
          const used = new Set();
          for (const keys of owners.values()) for (const k of keys) used.add(k);
          const unused = [];
          for (const [k, v] of cache) if (v !== 'pending' && !used.has(k)) unused.push(k);
          for (let i = 0; i < unused.length - KEEP_UNUSED; i++) cache.delete(unused[i]);
      };

      const api = {
          buffer(track, clip, timing) {
              const v = cache.get(clipKey(track, clip, timing));
              return v && typeof v === 'object' ? v : null;
          },
          state(track, clip, timing) {
              if (!isSpeech(track) || !clip) return 'none';
              if (!hasNotes(clip)) return 'empty';
              const v = cache.get(clipKey(track, clip, timing));
              return v === undefined ? 'none' : typeof v === 'string' ? v : 'ready';
          },
          failed(track, clip, timing) {
              return cache.get(clipKey(track, clip, timing)) === 'failed';
          },
          // Renders the project's speech clips that are not cached. Empty clips are skipped (P11), clips over
          // 180 s become 'too_long', clips whose notes all start after the clip end (no voices) become 'empty',
          // failed ones are retried. The clips become everything `owner` references.
          async prepare(project, onReady, owner) {
              try { await settle(); } catch (_err) { /* a failed dictionary is part of the key */ }
              const timing = { tempo: project && project.tempo, ppq: project && project.ppq };
              const todo = [], seen = new Set();
              let inFlight = false;
              for (const track of (project && project.tracks) || []) {
                  if (!isSpeech(track)) continue;
                  for (const clip of track.clips || []) {
                      if (!hasNotes(clip)) continue;
                      const k = clipKey(track, clip, timing);
                      if (!k || seen.has(k)) continue;
                      seen.add(k);
                      if (cache.has(k) && cache.get(k) !== 'failed') {
                          touch(k);
                          if (cache.get(k) === 'pending') inFlight = true;
                          continue;
                      }
                      const r = renderInputs(track, clip, timing);
                      if (framesOf(r) > LIMITS.clipSeconds * RATE) { cache.set(k, 'too_long'); continue; }
                      todo.push([k, r, clip]);
                  }
              }
              owners.set(owner || '', seen);
              for (const [k] of todo) cache.set(k, 'pending');
              prune();
              if (!todo.length) return inFlight ? queue : undefined;
              const mine = epoch;
              const run = queue.then(async () => { try {
                  for (const [k, r, clip] of todo) {
                      if (epoch !== mine) return;
                      try {
                          const req = await prepareInputs(r);
                          if (!req || !Array.isArray(req.voices) || req.voices.length === 0) {
                              // Nothing to sing inside the clip: not a failure, and not worth a render call (the render would answer code 31).
                              if (epoch !== mine) return;
                              cache.set(k, 'empty');
                              if (onReady) onReady(clip);
                              continue;
                          }
                          const out = await render(req);
                          const buf = makeBuffer(out);
                          if (epoch !== mine) return;
                          cache.set(k, buf);
                          if (onReady) onReady(clip);
                      } catch (_err) {
                          if (epoch !== mine) return;
                          cache.set(k, 'failed');
                      }
                  }
              } finally { prune(); } }); // a window that closed meanwhile must not keep its renders (L6)
              queue = run.catch(() => {});
              return run;
          },
          // Counts users of the cache; the last release clears it. Releasing an owner forgets its clips.
          retain(owner) {
              holders++;
              let released = false;
              return () => {
                  if (released) return;
                  released = true;
                  holders--;
                  if (owner) owners.delete(owner);
                  if (holders <= 0) { holders = 0; api.close(); } else prune();
              };
          },
          close() {
              epoch++;
              queue = Promise.resolve();
              cache.clear();
              owners.clear();
          },
          KEEP_UNUSED
      };
      return api;
  }

  function audioBufferOf(samples) {
      const pcm = samples instanceof Float32Array ? samples : Float32Array.from(samples || []);
      const buf = new root.AudioBuffer({ length: Math.max(1, pcm.length), numberOfChannels: 1, sampleRate: RATE });
      if (pcm.length) buf.copyToChannel(pcm, 0);
      return buf;
  }

  // ---- plan 5: live notes, Speak and mono WAV ----
  // liveRenderer() (plan 4) is the live Worker, separate from the clip and Speak Worker (P2), so clip renders never delay a live note.

  // A head sounds at least this long before the release crossfade starts, so a quick tap keeps its consonant.
  const LIVE_MIN_HEAD_MS = 120;
  const LIVE_VOICE = VOICE_DEFAULTS; // one set of defaults (brief D1)
  const LIVE_FALLBACK_SYLLABLE = { onset: [], nucleus: 'AA', coda: [], stress: 1, melisma: false, wordStart: true, wordEnd: true, mark: null };
  const liveVoiceOf = voice => Object.assign({}, LIVE_VOICE, voice && typeof voice === 'object' ? voice : {});
  const liveLangOf = lang => (lang === 'de' ? 'de' : 'en');

  // createLive(deps) is the live-note engine behind live(). deps = { parse, ti99, score: { liveHead, liveTail },
  // render, makeBuffer, now, setTimer, warn }, so Node tests can drive it without a Worker or Web Audio.
  function createLive(deps) {
    const d = deps || {};
    const now = typeof d.now === 'function' ? d.now : () => Date.now();
    const setTimer = typeof d.setTimer === 'function' ? d.setTimer : (fn, ms) => setTimeout(fn, ms);
    const warn = typeof d.warn === 'function' ? d.warn : () => {};
    const fade = LIMITS.crossfadeMs / 1000;
    const voices = [];
    const lists = new Map();
    const fresh = (src, count) => ({ src, index: 0, count, lastAt: -Infinity, chordAt: -Infinity, chordSlot: 0 });
    let cur = fresh('', 0);

    // Live syllables of a text: parsed once (the 4 latest texts are kept), melisma entries left out.
    function syllables(text, lang) {
      const key = JSON.stringify([text, lang]);
      let job = lists.get(key);
      if (!job) {
        job = Promise.resolve().then(() => d.parse(text, lang)).then(parsed => {
          const list = (parsed && Array.isArray(parsed.syllables) ? parsed.syllables : []).filter(s => s && !s.melisma);
          return list.length ? list : [LIVE_FALLBACK_SYLLABLE];
        });
        job.catch(() => lists.delete(key));
        lists.set(key, job);
        while (lists.size > 4) lists.delete(lists.keys().next().value);
      }
      return job;
    }

    // One syllable per note-on; notes within chordMs share it. A new text or a pause over cursorResetMs restarts.
    function advance(src, t) {
      if (src !== cur.src || t - cur.lastAt > LIMITS.cursorResetMs) cur = fresh(src, src === cur.src ? cur.count : 0);
      let slot;
      if (t - cur.chordAt <= LIMITS.chordMs) slot = cur.chordSlot;
      else { slot = cur.index; cur.index += 1; cur.chordAt = t; cur.chordSlot = slot; }
      cur.lastAt = t;
      return slot;
    }

    function drop(v) {
      v.dead = true;
      const i = voices.indexOf(v);
      if (i >= 0) voices.splice(i, 1);
    }

    function stopVoice(v, seconds) {
      drop(v);
      for (const handle of [v.head, v.tail]) {
        if (handle && typeof handle.stop === 'function') { try { handle.stop(seconds); } catch (_) { /* ended */ } }
      }
      v.head = null;
      v.tail = null;
    }

    function startTail(v) {
      if (v.dead || v.tailStarted) return;
      v.tailStarted = true;
      const go = () => {
        if (v.dead) return;
        v.tailJob.then(tail => {
          if (v.dead) return;
          v.tail = v.play(d.makeBuffer(tail.pcm), { fadeIn: fade });
          if (v.head && typeof v.head.stop === 'function') { try { v.head.stop(fade); } catch (_) { /* ended */ } }
          v.head = null;
          setTimer(() => drop(v), (tail.pcm.length / RATE) * 1000 + 20);
        }, err => {
          warn(err);
          stopVoice(v, fade);
        });
      };
      const wait = v.headAt + LIVE_MIN_HEAD_MS - now();
      if (wait > 0) setTimer(go, wait);
      else go();
    }

    function noteOn(options) {
      const n = options || {};
      const key = String(n.key || '');
      const voice = liveVoiceOf(n.voice);
      const text = String(n.text ?? ''), lang = liveLangOf(n.lang);
      const src = JSON.stringify([text, lang]);
      const t = now();
      for (const old of voices.filter(x => x.key === key)) stopVoice(old, fade);
      while (voices.length >= LIMITS.voices) stopVoice(voices[0], fade);
      const slot = advance(src, t);
      const v = { key, play: typeof n.play === 'function' ? n.play : () => null, head: null, tail: null, tailJob: null, headAt: 0, started: false, released: false, tailStarted: false, dead: false };
      voices.push(v);
      const job = syllables(text, lang);
      job.then(list => { if (cur.src === src) cur.count = list.length; }, () => {});
      job.then(async list => {
        const syllable = list[slot % list.length];
        const model = voice.chip === 'ti99' ? await d.ti99() : null;
        if (v.dead) return;
        const input = { chip: voice.chip, syllable, pitch: Number(n.pitch), velocity: Number.isFinite(n.velocity) ? n.velocity : 0.8, voice, ti99: model };
        const headJob = Promise.resolve().then(() => d.render(d.score.liveHead(input)));
        v.tailJob = Promise.resolve().then(() => d.render(d.score.liveTail(input)));
        v.tailJob.catch(() => {});
        const head = await headJob;
        if (v.dead) return;
        v.head = v.play(d.makeBuffer(head.pcm), { fadeIn: 0 });
        v.headAt = now();
        v.started = true;
        if (v.released) startTail(v);
      }).catch(err => {
        warn(err);
        stopVoice(v, fade);
      });
      return function release() {
        if (v.released) return;
        v.released = true;
        if (v.started) startTail(v);
      };
    }

    // allOff(): hard stop of every sounding note, no tails. allOff(prefix) only stops keys that start with prefix.
    function allOff(prefix) {
      const p = typeof prefix === 'string' ? prefix : '';
      for (const v of voices.slice()) if (!p || v.key.startsWith(p)) stopVoice(v, 0);
    }
    function reset() { cur = fresh('', 0); }
    function cursor() { return { index: cur.count ? cur.index % cur.count : cur.index, count: cur.count }; }
    function sounding() { return voices.length; }
    return { noteOn, allOff, reset, cursor, sounding };
  }

  let liveEngine = null;
  // live(): one page-wide live-note engine on the live Worker.
  function live() {
    if (!liveEngine) {
      const score = () => {
        const S = globalThis.SynthStudioSpeechScore;
        if (!S) throw Object.assign(new Error('SynthStudioSpeechScore is not loaded.'), { code: 'engine' });
        return S;
      };
      liveEngine = createLive({
        parse: (text, lang) => parse(text, lang),
        ti99: () => ti99(),
        score: { liveHead: input => score().liveHead(input), liveTail: input => score().liveTail(input) },
        render: req => liveRenderer().render(req),
        makeBuffer: samples => audioBufferOf(samples),
        now: () => (globalThis.performance && typeof globalThis.performance.now === 'function' ? globalThis.performance.now() : Date.now()),
        setTimer: (fn, ms) => setTimeout(fn, ms),
        warn: err => { if (globalThis.console) globalThis.console.warn('Retro Speech live note failed', err); }
      });
    }
    return liveEngine;
  }

  // warmLive(): starts the live Worker and its engine in the background, so the first live note does not wait. Never rejects.
  function warmLive() { return liveRenderer().warm().then(status, status); }

  function speechAbortError() {
    const error = new Error('The speech request was aborted.');
    error.name = 'AbortError';
    return error;
  }

  // speak(text, lang, voice, { signal }) -> { samples, rate, peak, syllables }. Speak mode on the clip Worker.
  async function speak(text, lang, voice, options) {
    const signal = options && options.signal;
    const check = () => { if (signal && signal.aborted) throw speechAbortError(); };
    check();
    const v = liveVoiceOf(voice), l = liveLangOf(lang);
    const Score = globalThis.SynthStudioSpeechScore;
    if (!Score || typeof Score.speak !== 'function') throw Object.assign(new Error('SynthStudioSpeechScore is not loaded.'), { code: 'engine' });
    const parsed = await parse(String(text ?? ''), l);
    check();
    const model = v.chip === 'ti99' ? await ti99() : null;
    check();
    const req = Score.speak({ chip: v.chip, syllables: parsed.syllables, voice: v, ti99: model });
    if (req && req.frames > LIMITS.clipSeconds * RATE) throw Object.assign(new Error('The spoken text is longer than 180 seconds.'), { code: 'too_long' });
    await ready();
    check();
    const out = await renderer().render(req);
    check();
    return { samples: out.pcm, rate: RATE, peak: out.peak, syllables: parsed.syllables };
  }

  // encodeWavMono(samples, rate) -> Uint8Array: RIFF/WAVE, 16-bit PCM, one channel.
  function encodeWavMono(samples, rate = RATE) {
    const src = samples || new Float32Array(0);
    const count = src.length;
    const sampleRate = Math.round(Number(rate) > 0 ? Number(rate) : RATE);
    const bytes = new Uint8Array(44 + count * 2);
    const view = new DataView(bytes.buffer);
    const tag = (at, s) => { for (let i = 0; i < 4; i++) bytes[at + i] = s.charCodeAt(i); };
    tag(0, 'RIFF');
    view.setUint32(4, 36 + count * 2, true);
    tag(8, 'WAVE');
    tag(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    tag(36, 'data');
    view.setUint32(40, count * 2, true);
    for (let i = 0; i < count; i++) {
      const value = Number(src[i]);
      const s = Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;
      view.setInt16(44 + i * 2, s < 0 ? Math.round(s * 32768) : Math.round(s * 32767), true);
    }
    return bytes;
  }

  return { createLive, live, speak, encodeWavMono, warmLive, LIVE_MIN_HEAD_MS, RATE, LIMITS, ASSETS, VOICE_DEFAULTS, versioned, VERSION, status, ready, dictionary, german, ti99, parse, renderer, liveRenderer, createRenderer,
      clipKey, renderInputs, createClips, clips: createClips(), audioBufferOf };
});
