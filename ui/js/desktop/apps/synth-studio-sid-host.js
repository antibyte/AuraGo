// SPDX-License-Identifier: MIT
// Adapted from synth-studio-tracker-host.js
// Synth Studio SID host (plan 0 contract f): versioned asset URLs, lazily compiled engines, the AudioContext
// factory, the live AudioWorklet engine (LiveEngine), the shared offline render Worker, WAV helpers and the
// content indexes. Plan 6 adds clipKey, arrangeRequest and clips directly above the final return.
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.SynthStudioSidHost = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
  'use strict';

  const ASSETS = Object.freeze({
      abi: '/js/desktop/apps/synth-studio-sid-abi.js',
      worklet: '/js/desktop/apps/synth-studio-sid-worklet.js',
      worker: '/js/desktop/apps/synth-studio-sid-worker.js',
      manifest: '/js/vendor/sid/manifest.json',
      engines: Object.freeze({ sidplay: '/js/vendor/sid/sidplay.wasm', goat: '/js/vendor/sid/goat.wasm', goatexport: '/js/vendor/sid/goatexport.wasm' }),
      roms: Object.freeze({ kernal: '/js/vendor/sid/roms/kernal-901227-03.bin', basic: '/js/vendor/sid/roms/basic-901226-01.bin' }),
      hvsc: '/js/vendor/sid/hvsc/',
      demos: '/js/desktop/apps/sid-demos/'
  });
  const RATE = 44100;
  const RENDER_IDLE_MS = 30000;

  function versioned(url) {
      const lazy = root.AuraLazyAssets;
      if (lazy && typeof lazy.versionedURL === 'function') return lazy.versionedURL(url);
      return url + '?v=' + encodeURIComponent(root.BUILD_VERSION || 'dev');
  }

  function toU8(data) {
      if (data instanceof Uint8Array) return data;
      if (data instanceof ArrayBuffer) return new Uint8Array(data);
      if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      return Uint8Array.from(data || []);
  }
  const copyBuf = (data) => toU8(data).slice().buffer;

  // goat.wasm accepts only songs that pass the model's validate. The host is the boundary: GoatTracker songs
  // (legacy GTS2-4, GTS!, play-once restarts) are re-serialised as GTS5. A SidModelError propagates to the caller.
  // `source` carries the GoatTracker multiplier that blank instruments of a legacy file need (gate timer):
  // { multiplier } or a goat ctl list ([[CTL.GT_MULTIPLIER, v], ...]) or a settings object. It is passed to Model.parse(u8, {multiplier}).
  function multiplierOf(source) {
      if (!source) return undefined;
      if (Number.isFinite(source.multiplier)) return source.multiplier;
      const Abi = root.SynthStudioSidAbi, code = Abi && Abi.CTL ? Abi.CTL.GT_MULTIPLIER : 9;
      if (Array.isArray(source.ctl)) for (const pair of source.ctl) if (pair && pair[0] === code && Number.isFinite(pair[1])) return pair[1];
      if (source.settings && Number.isFinite(source.settings.multiplier)) return source.settings.multiplier;
      return undefined;
  }
  function normalizeSong(bytes, source) {
      const Model = root.SynthStudioSidModel;
      const u8 = toU8(bytes);
      if (!Model || typeof Model.detectSong !== 'function' || !Model.detectSong(u8)) return u8;
      const multiplier = multiplierOf(source);
      return Model.serialize(multiplier === undefined ? Model.parse(u8) : Model.parse(u8, { multiplier }));
  }

  function sdError(code, engineCode, op, message) {
      const err = new Error(message || ('sid ' + op + ' failed: ' + code + (engineCode ? ' (' + engineCode + ')' : '')));
      err.code = code;
      err.engineCode = engineCode || 0;
      err.op = op;
      return err;
  }

  // ---- assets -------------------------------------------------------------------------------

  async function fetchBytes(url) {
      const res = await root.fetch(versioned(url));
      if (!res.ok) throw new Error('sid asset ' + url + ' failed: ' + res.status);
      return new Uint8Array(await res.arrayBuffer());
  }
  async function fetchJson(url) {
      try {
          const res = await root.fetch(versioned(url));
          if (!res || !res.ok) return null;
          return await res.json();
      } catch (_err) {
          return null;
      }
  }
  async function loadRoms() {
      try {
          const [kernal, basic] = await Promise.all([fetchBytes(ASSETS.roms.kernal), fetchBytes(ASSETS.roms.basic)]);
          if (kernal.length !== 8192 || basic.length !== 8192) return null;
          return { kernal: kernal.buffer, basic: basic.buffer };
      } catch (_err) {
          return null;
      }
  }

  const assetCache = new Map();
  function assets(engine) {
      const name = String(engine || '');
      if (!ASSETS.engines[name]) return Promise.reject(new Error('unknown sid engine ' + name));
      if (assetCache.has(name)) return assetCache.get(name);
      const p = (async () => {
          const [bytes, roms] = await Promise.all([fetchBytes(ASSETS.engines[name]), name === 'sidplay' ? loadRoms() : Promise.resolve(null)]);
          const module = await WebAssembly.compile(bytes);
          return { module, bytes, roms };
      })();
      assetCache.set(name, p);
      p.catch(() => { if (assetCache.get(name) === p) assetCache.delete(name); });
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

  // ---- AudioContext and the live engine -----------------------------------------------------

  // Synchronous: call it inside the user gesture.
  function createContext() {
      const Ctor = root.AudioContext || root.webkitAudioContext;
      if (!Ctor) throw new Error('Web Audio is not available');
      try {
          return new Ctor({ sampleRate: RATE, latencyHint: 'interactive' });
      } catch (_err) {
          return new Ctor({ latencyHint: 'interactive' });
      }
  }

  const moduleLoads = new WeakMap();
  function addModules(context) {
      let p = moduleLoads.get(context);
      if (!p) {
          p = context.audioWorklet.addModule(versioned(ASSETS.abi)).then(() => context.audioWorklet.addModule(versioned(ASSETS.worklet)));
          moduleLoads.set(context, p);
          p.catch(() => { if (moduleLoads.get(context) === p) moduleLoads.delete(context); });
      }
      return p;
  }

  // Callbacks: onSnapshot(snap), onEnded(), onCrash(message), onError(code, {engineCode, op}).
  // close() leaves the AudioContext open; the panel owns it. After crash or code 10 the engine is dead.
  function live(context, opts) {
      const o = opts || {};
      const engine = String(o.engine || 'sidplay');
      if (engine !== 'sidplay' && engine !== 'goat') throw new Error('unknown live sid engine ' + engine);
      const output = context.createGain();
      const analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      output.connect(analyser);
      analyser.connect(context.destination);

      let node = null, closed = false, failed = null, nextId = 1, last = null, playing = false, gtMultiplier;
      const rememberCtl = (list) => { const m = multiplierOf({ ctl: list }); if (m !== undefined) gtMultiplier = m; };
      const pendingOut = [];
      const waiting = new Map();
      let readySettled = false, readyResolve, readyReject;
      const ready = new Promise((res, rej) => { readyResolve = res; readyReject = rej; });
      ready.catch(() => { /* surfaced through onError/onCrash as well */ });

      const settleReady = (ok, value) => { if (readySettled) return; readySettled = true; if (ok) readyResolve(); else readyReject(value); };
      const rejectAll = (err) => { const list = Array.from(waiting.values()); waiting.clear(); for (const w of list) w.reject(err); };
      const markFailed = (err) => { if (!failed) failed = err; pendingOut.length = 0; settleReady(false, err); rejectAll(err); };
      const post = (msg, transfer) => {
          if (closed || failed) return;
          if (!node) pendingOut.push([msg, transfer]);
          else node.port.postMessage(msg, transfer || []);
      };
      const request = (type, extra, transfer) => new Promise((resolve, reject) => {
          if (closed) { reject(sdError(20, 0, type, 'sid engine closed')); return; }
          if (failed) { reject(failed); return; }
          const id = nextId++;
          waiting.set(id, { resolve, reject });
          post(Object.assign({ type, id }, extra || {}), transfer);
      });
      const settle = (id, ok, value) => {
          const w = waiting.get(id);
          if (!w) return false;
          waiting.delete(id);
          if (ok) w.resolve(value); else w.reject(value);
          return true;
      };

      const onMessage = (e) => {
          const d = e.data;
          if (!d) return;
          switch (d.type) {
              case 'ready': settleReady(true); break;
              case 'snap': last = d; playing = !!d.playing; if (o.onSnapshot) o.onSnapshot(d); break;
              case 'ended': playing = false; if (o.onEnded) o.onEnded(); break;
              case 'loaded':
                  if (d.ok) settle(d.id, true, d.info);
                  else settle(d.id, false, sdError(d.code, d.engineCode, 'load', d.message || ''));
                  break;
              case 'saved': settle(d.id, true, new Uint8Array(d.bytes)); break;
              case 'info': settle(d.id, true, d.info); break;
              case 'error': {
                  const err = sdError(d.code, d.engineCode, d.op || 'engine');
                  if (d.id != null && settle(d.id, false, err)) break;
                  if (d.code === 10) markFailed(err);
                  if (o.onError) o.onError(d.code, { engineCode: d.engineCode || 0, op: d.op || '' });
                  break;
              }
              case 'crash': {
                  const err = sdError(21, 0, 'crash', d.message || 'sid engine crashed');
                  markFailed(err);
                  if (o.onCrash) o.onCrash(d.message || 'crash');
                  break;
              }
              default: break;
          }
      };

      const boot = (async () => {
          const [a] = await Promise.all([assets(engine), addModules(context)]);
          if (closed) return;
          node = new root.AudioWorkletNode(context, 'aurago-sid', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
          node.port.onmessage = onMessage;
          node.onprocessorerror = () => {
              if (closed) return;
              const err = sdError(21, 0, 'processor', 'sid worklet processor error');
              markFailed(err);
              if (o.onCrash) o.onCrash(err.message);
          };
          node.connect(output);
          postWithModule(node.port, { type: 'init', engine, roms: a.roms }, a);
          for (const [msg, transfer] of pendingOut.splice(0)) node.port.postMessage(msg, transfer || []);
      })();
      boot.catch((err) => {
          if (closed) return;
          const e = err instanceof Error ? err : new Error(String(err));
          e.code = 10;
          if (e.engineCode === undefined) e.engineCode = 0;
          if (!e.op) e.op = 'boot';
          markFailed(e);
          if (o.onError) o.onError(10, { engineCode: 0, op: 'boot' });
      });

      // Structural edits: reload the serialized song at the last position, keeping the playing state.
      function reload(editor) {
          const Model = root.SynthStudioSidModel;
          if (!editor || !Model) return Promise.reject(new Error('sid model unavailable'));
          let bytes;
          try { bytes = Model.serialize(editor.song); } catch (err) { return Promise.reject(err); }
          const count = Model.subtuneCount(editor.song);
          const subtune = Math.min(last ? last.subtune | 0 : 0, count - 1);
          const v0 = last && last.goat && last.goat.voices && last.goat.voices[0];
          const position = v0 ? { order: v0.order | 0, row: v0.row | 0 } : null;
          return loadNormalized(bytes, { subtune, position, play: playing });
      }

      const u8copy = (data) => toU8(data).slice();

      function loadNormalized(bytes, options) {
          const p = options || {};
          const buf = copyBuf(bytes), transfer = [buf];
          const msg = { bytes: buf, play: !!p.play };
          if (p.name) msg.name = String(p.name);
          if (p.companion) { msg.companion = copyBuf(p.companion); transfer.push(msg.companion); }
          if (p.subtune != null) msg.subtune = p.subtune | 0;
          if (p.position) msg.position = { order: p.position.order | 0, row: p.position.row | 0 };
          if (Array.isArray(p.ctl)) { msg.ctl = p.ctl; rememberCtl(p.ctl); }
          const before = playing;
          playing = !!p.play;
          // a rejected load must not leave `playing` set, or a later reload would auto-play
          return request('load', msg, transfer).catch((err) => { playing = before; throw err; });
      }

      const api = {
          engine, ready, output, analyser,
          load(bytes, options) {
              let song;
              // multiplier path: options.multiplier / options.ctl / options.settings, else the last ctl list this engine was given
              try { const m = multiplierOf(options); song = engine === 'goat' ? normalizeSong(bytes, { multiplier: m !== undefined ? m : gtMultiplier }) : bytes; } catch (err) { return Promise.reject(err); }
              return loadNormalized(song, options);
          },
          play() { playing = true; post({ type: 'play' }); },
          pause() { playing = false; post({ type: 'pause' }); },
          stop() { playing = false; post({ type: 'stop' }); },
          selectSubtune(n) { post({ type: 'subtune', n: n | 0 }); },
          setCtls(list) { rememberCtl(list); post({ type: 'ctl', list: Array.isArray(list) ? list : [] }); },
          mute(sid, voice, on) { post({ type: 'mute', sid: sid | 0, voice: voice | 0, mute: !!on }); },
          setLoop(on) { post({ type: 'loop', on: !!on }); },
          playSong(subtune, order, row) { playing = true; post({ type: 'playSong', subtune: subtune | 0, order: order | 0, row: row | 0 }); },
          playPatterns(subtune, patterns, row) { playing = true; post({ type: 'playPatterns', subtune: subtune | 0, patterns: Array.from(patterns || [0, 0, 0], (p) => p | 0), row: row | 0 }); },
          applySync(sync, editor) {
              if (!sync) return undefined;
              switch (sync.type) {
                  case 'cells': { const list = u8copy(sync.list); post({ type: 'cells', list }, [list.buffer]); return undefined; }
                  case 'tables': { const list = u8copy(sync.list); post({ type: 'tables', list }, [list.buffer]); return undefined; }
                  case 'order': { const list = u8copy(sync.list); post({ type: 'order', subtune: sync.subtune | 0, voice: sync.voice | 0, list, restart: sync.restart | 0 }, [list.buffer]); return undefined; }
                  case 'instrument': { const record = u8copy(sync.record); post({ type: 'instrument', slot: sync.slot | 0, record }, [record.buffer]); return undefined; }
                  case 'reload': return reload(editor);
                  default: return undefined;
              }
          },
          noteOn(key, voice, note, instr) { post({ type: 'noteOn', key: String(key), voice: voice | 0, note: note | 0, instr: instr | 0 }); },
          noteOff(key) { post({ type: 'noteOff', key: String(key) }); },
          saveSong() { return request('save'); },
          info() { return request('info'); },
          setVolume(v) { output.gain.value = Math.max(0, Math.min(1, Number(v) || 0)); },
          close() {
              if (closed) return;
              try { if (node) node.port.postMessage({ type: 'close' }); } catch (_err) { /* port already gone */ }
              closed = true;
              const err = sdError(20, 0, 'close', 'sid engine closed');
              rejectAll(err);
              settleReady(false, err);
              if (node) {
                  node.port.onmessage = null;
                  node.onprocessorerror = null;
                  try { node.disconnect(); } catch (_err) { /* already disconnected */ }
              }
              try { output.disconnect(); } catch (_err) { /* already disconnected */ }
              try { analyser.disconnect(); } catch (_err) { /* already disconnected */ }
          }
      };
      return api;
  }

  // ---- shared offline renderer ----------------------------------------------------------------

  let shared = null;
  function renderer() {
      if (!shared) shared = createRenderer();
      return shared;
  }

  function goatControls(settings) {
      const Model = root.SynthStudioSidModel, Abi = root.SynthStudioSidAbi;
      const s = Model ? Model.normalizeSettings(settings) : Object.assign({}, settings || {});
      return { s, ctl: Abi ? Abi.goatCtl(s) : [] };
  }

  // One lazy classic Worker; terminated after 30 s without requests and restarted on demand.
  // close() terminates it now; the renderer stays usable.
  function createRenderer() {
      let worker = null, up = null, upWait = null, idle = null, busy = 0, nextId = 1;
      const waiting = new Map();
      const engines = new Map();
      const engineWait = new Map();

      const teardown = (err) => {
          const w = worker;
          worker = null;
          up = null;
          if (idle) { root.clearTimeout(idle); idle = null; }
          if (w) {
              w.onmessage = null;
              w.onerror = null;
              w.onmessageerror = null;
              try { w.terminate(); } catch (_err) { /* already gone */ }
          }
          if (upWait) { upWait.reject(err); upWait = null; }
          for (const q of engineWait.values()) q.reject(err);
          engineWait.clear();
          engines.clear();
          const list = Array.from(waiting.values());
          waiting.clear();
          for (const q of list) q.reject(err);
      };

      const onMessage = (w) => (e) => {
          if (worker !== w) return;
          const d = e.data;
          if (!d) return;
          if (d.type === 'ready') { if (upWait) { upWait.resolve(); upWait = null; } return; }
          if (d.type === 'engineReady') {
              const q = engineWait.get(d.engine);
              if (q) { engineWait.delete(d.engine); q.resolve(); }
              return;
          }
          if (d.type === 'failed' && d.id == null) {
              const err = sdError(d.code, d.engineCode, 'engine');
              if (d.engine && engineWait.has(d.engine)) { const q = engineWait.get(d.engine); engineWait.delete(d.engine); q.reject(err); }
              else teardown(err);
              return;
          }
          const q = waiting.get(d.id);
          if (!q) return;
          waiting.delete(d.id);
          if (d.type === 'failed') q.reject(sdError(d.code, d.engineCode, q.op, d.message));
          else if (d.type === 'rendered') q.resolve({ wav: d.wav, frames: d.frames, rate: d.rate, info: d.info });
          else if (d.type === 'info') q.resolve(d.info);
          else if (d.type === 'exported') q.resolve(new Uint8Array(d.bytes));
          else if (d.type === 'songLength') q.resolve(d.ms);
          else q.resolve(d);
      };

      const start = () => {
          if (up) return up;
          const w = new root.Worker(versioned(ASSETS.worker));
          worker = w;
          up = new Promise((resolve, reject) => { upWait = { resolve, reject }; });
          up.catch(() => { /* surfaced through the awaiting caller */ });
          w.onmessage = onMessage(w);
          const dead = (ev) => { if (worker === w) teardown(sdError(21, 0, 'worker', (ev && ev.message) || 'sid worker error')); };
          w.onerror = dead;
          w.onmessageerror = dead;
          w.postMessage({ type: 'init', abiUrl: versioned(ASSETS.abi) });
          return up;
      };

      const ensureEngine = (name) => {
          if (engines.has(name)) return engines.get(name);
          const p = (async () => {
              const a = await assets(name);
              await start();
              const w = worker;
              if (!w) throw sdError(20, 0, 'engine', 'sid renderer closed');
              const done = new Promise((resolve, reject) => engineWait.set(name, { resolve, reject }));
              postWithModule(w, { type: 'engine', engine: name, roms: a.roms }, a);
              await done;
          })();
          engines.set(name, p);
          p.catch(() => { if (engines.get(name) === p) engines.delete(name); });
          return p;
      };

      const call = async (engine, op, msg, transfer) => {
          busy++;
          if (idle) { root.clearTimeout(idle); idle = null; }
          try {
              await ensureEngine(engine);
              const w = worker;
              if (!w) throw sdError(20, 0, op, 'sid renderer closed');
              return await new Promise((resolve, reject) => {
                  const id = nextId++;
                  waiting.set(id, { resolve, reject, op });
                  try { w.postMessage(Object.assign({ id }, msg), transfer); } catch (err) { waiting.delete(id); reject(err); }
              });
          } finally {
              busy--;
              if (busy === 0 && worker) {
                  idle = root.setTimeout(() => { idle = null; if (busy === 0) teardown(sdError(20, 0, 'idle', 'sid renderer idle')); }, RENDER_IDLE_MS);
                  if (idle && typeof idle.unref === 'function') idle.unref();
              }
          }
      };

      // Throws a SidModelError for a GoatTracker song the model rejects; nothing is posted then.
      const songBytes = (r) => (String(r.engine || 'sidplay') === 'goat' ? normalizeSong(r.bytes, r) : r.bytes);
      const loadFields = (r, transfer) => {
          const bytes = copyBuf(songBytes(r));
          transfer.push(bytes);
          const out = { engine: String(r.engine || 'sidplay'), bytes };
          if (r.name) out.name = String(r.name);
          if (r.companion) { out.companion = copyBuf(r.companion); transfer.push(out.companion); }
          return out;
      };

      return {
          render(req) {
              const r = req || {}, transfer = [];
              let msg;
              try { msg = Object.assign({ type: 'render', subtune: r.subtune | 0, lengthMs: r.lengthMs | 0, skipMs: r.skipMs | 0, ctl: Array.isArray(r.ctl) ? r.ctl : [] }, loadFields(r, transfer)); } catch (err) { return Promise.reject(err); }
              return call(msg.engine, 'render', msg, transfer);
          },
          info(req) {
              const transfer = [];
              let msg;
              try { msg = Object.assign({ type: 'info' }, loadFields(req || {}, transfer)); } catch (err) { return Promise.reject(err); }
              return call(msg.engine, 'info', msg, transfer);
          },
          exportSong(req) {
              const r = req || {}, { s, ctl } = goatControls(r.settings);
              let bytes;
              try { bytes = copyBuf(normalizeSong(r.bytes, { multiplier: s.multiplier })); } catch (err) { return Promise.reject(err); }
              return call('goatexport', 'export', { type: 'export', bytes, format: r.format === 'prg' ? 'prg' : 'sid', ctl,
                  playerAddr: s.playerAddr, zeroPage: s.zeroPage, playerOptions: s.playerOptions }, [bytes]);
          },
          songLength(req) {
              const r = req || {}, { s, ctl } = goatControls(r.settings);
              let bytes;
              try { bytes = copyBuf(normalizeSong(r.bytes, { multiplier: s.multiplier })); } catch (err) { return Promise.reject(err); }
              return call('goat', 'songLength', { type: 'songLength', bytes, subtune: r.subtune | 0, ctl }, [bytes]);
          },
          close() { teardown(sdError(20, 0, 'close', 'sid renderer closed')); }
      };
  }

  // ---- WAV helpers ----------------------------------------------------------------------------

  function wavToBuffer(context, wav) {
      const dv = new DataView(wav instanceof ArrayBuffer ? wav : copyBuf(wav));
      const rate = dv.byteLength >= 44 ? dv.getUint32(24, true) : RATE;
      const frames = Math.max(0, (dv.byteLength - 44) >> 2);
      const buf = context.createBuffer(2, Math.max(1, frames), rate || RATE);
      const l = buf.getChannelData(0), r = buf.getChannelData(1);
      for (let i = 0; i < frames; i++) { l[i] = dv.getInt16(44 + i * 4, true) / 32768; r[i] = dv.getInt16(46 + i * 4, true) / 32768; }
      return buf;
  }

  function audioBufferOfWav(wav) {
      const dv = wav instanceof ArrayBuffer ? new DataView(wav) : new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
      const frames = Math.max(0, (dv.byteLength - 44) >> 2);
      const rate = dv.byteLength >= 44 ? dv.getUint32(24, true) || RATE : RATE;
      const buf = new root.AudioBuffer({ numberOfChannels: 2, length: Math.max(1, frames), sampleRate: rate });
      const l = buf.getChannelData(0), r = buf.getChannelData(1);
      for (let i = 0; i < frames; i++) { l[i] = dv.getInt16(44 + i * 4, true) / 32768; r[i] = dv.getInt16(46 + i * 4, true) / 32768; }
      return buf;
  }

  // ---- content indexes (files arrive with plan 5) -----------------------------------------------

  async function hvscIndex() {
      const j = await fetchJson(ASSETS.hvsc + 'index.json');
      return j && Array.isArray(j.tunes) ? j : null;
  }
  async function demos() {
      const j = await fetchJson(ASSETS.demos + 'demos.json');
      return Array.isArray(j) ? j : [];
  }

  // ---- plan 6: Arrange audio clips -----------------------------------------------------------
  // Adapted from synth-studio-tracker-host.js (clipKey, clipSongBytes, createClips). A clip renders
  // exactly like Send to Arrange: sidplay with engine defaults (ctl []), skipMs = start, lengthMs = end,
  // through the shared render Worker. Same input, same PCM.
  function clipKey(clip) {
      const a = clip && clip.audio;
      if (!a || a.kind !== 'sid') return '';
      return 'sid|' + a.subtune + '|' + a.start + '|' + a.end + '|' + a.song;
  }

  function arrangeRequest(bytes, subtune, start, end) {
      return { engine: 'sidplay', bytes, name: 'clip.sid', subtune, lengthMs: end, skipMs: start, ctl: [] };
  }

  function clipSongBytes(b64) {
      const s = globalThis.atob(String(b64 || ''));
      const out = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
      return out;
  }

  // Same shape as the Tracker and RB-338 createClips(); ignores clips whose kind is not 'sid'.
  function createClips() {
      const KEEP_UNUSED = 4; // settled buffers no owner references, kept for undo; older ones are dropped
      const cache = new Map(); // key -> AudioBuffer | 'pending' | 'failed'; Map order = least recently used first
      const owners = new Map(); // owner (window id) -> Set of keys its last prepare() or put() referenced
      let queue = Promise.resolve();
      let epoch = 0;
      let holders = 0;

      const touch = (k) => { const v = cache.get(k); cache.delete(k); cache.set(k, v); };
      // Drops settled entries no owner references, except the KEEP_UNUSED most recently used.
      const prune = () => {
          const used = new Set();
          for (const keys of owners.values()) for (const k of keys) used.add(k);
          const unused = [];
          for (const [k, v] of cache) if (v !== 'pending' && !used.has(k)) unused.push(k);
          for (let i = 0; i < unused.length - KEEP_UNUSED; i++) cache.delete(unused[i]);
      };

      const renderClip = async (clip) => {
          const a = clip.audio;
          const out = await renderer().render(arrangeRequest(clipSongBytes(a.song), a.subtune, a.start, a.end));
          return audioBufferOfWav(out.wav);
      };

      const api = {
          buffer(clip) {
              const v = cache.get(clipKey(clip));
              return v && typeof v === 'object' ? v : null;
          },
          // Seeds the cache with a buffer already rendered by Send to Arrange; `owner` now references it.
          put(clip, audioBuffer, owner) {
              const k = clipKey(clip);
              if (!k || !audioBuffer) return;
              cache.delete(k);
              cache.set(k, audioBuffer);
              const id = owner || '';
              if (!owners.has(id)) owners.set(id, new Set());
              owners.get(id).add(k);
          },
          // Renders the project's sid clips that are not cached yet. The project's clips become everything
          // `owner` references; entries nobody references any more are pruned.
          prepare(project, onReady, owner) {
              const todo = [];
              const seen = new Set();
              let inFlight = false;
              for (const track of (project && project.tracks) || []) {
                  for (const clip of track.clips || []) {
                      const k = clipKey(clip);
                      if (!k || seen.has(k)) continue;
                      seen.add(k);
                      if (cache.has(k) && cache.get(k) !== 'failed') { // a failed render is retried
                          touch(k);
                          if (cache.get(k) === 'pending') inFlight = true;
                          continue;
                      }
                      todo.push([k, clip]);
                  }
              }
              owners.set(owner || '', seen);
              for (const [k] of todo) cache.set(k, 'pending');
              prune();
              // Nothing new: wait for renders an earlier call still has in flight (queue chains all runs).
              if (!todo.length) return inFlight ? queue : Promise.resolve();
              const mine = epoch;
              const run = queue.then(async () => {
                  for (const [k, clip] of todo) {
                      if (epoch !== mine) return;
                      try {
                          const buf = await renderClip(clip);
                          if (epoch !== mine) return;
                          cache.set(k, buf);
                          if (onReady) onReady(clip);
                      } catch (_err) {
                          if (epoch !== mine) return;
                          cache.set(k, 'failed');
                      }
                  }
              });
              queue = run.catch(() => {});
              return run;
          },
          failed(clip) {
              return cache.get(clipKey(clip)) === 'failed';
          },
          // Counts users of the clip cache; the last release() clears it. The shared renderer stops on
          // its own after 30 s idle, so it is not closed here. Releasing an owner forgets its clips.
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

  return { clips: createClips(), arrangeRequest, clipKey, ASSETS, RATE, versioned, assets, createContext, live, renderer, wavToBuffer, audioBufferOfWav, fetchBytes, hvscIndex, demos };
});
