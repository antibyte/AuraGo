// SPDX-License-Identifier: MIT
// Synth Studio Tracker host (plan 0 contract f): versioned asset URLs, lazily compiled engines,
// the AudioContext factory, the live AudioWorklet engine (LiveEngine) and the shared offline
// render Worker. Plan 4 adds detectEngines and plan 6 adds clips, both directly above the final
// return and in its export object.
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.SynthStudioTrackerHost = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
  'use strict';

  const ASSETS = Object.freeze({
      abi: '/js/desktop/apps/synth-studio-tracker-abi.js',
      worklet: '/js/desktop/apps/synth-studio-tracker-worklet.js',
      worker: '/js/desktop/apps/synth-studio-tracker-worker.js',
      manifest: '/js/vendor/tracker/manifest.json',
      engines: Object.freeze({ openmpt: '/js/vendor/tracker/openmpt.wasm', hvl: '/js/vendor/tracker/hvl.wasm', uade: '/js/vendor/tracker/uade.wasm' }),
      uadePlayers: '/js/vendor/tracker/uade-players.bin',
      st: '/js/vendor/tracker/st/',
      demos: '/js/desktop/apps/tracker-demos/'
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

  function tkError(code, engineCode, op) {
      const err = new Error('tracker ' + op + ' failed: ' + code + (engineCode ? ' (' + engineCode + ')' : ''));
      err.code = code;
      err.engineCode = engineCode || 0;
      err.op = op;
      return err;
  }

  // ---- assets -------------------------------------------------------------------------------

  const assetCache = new Map();

  async function fetchBytes(url) {
      const res = await root.fetch(versioned(url));
      if (!res.ok) throw new Error('tracker asset ' + url + ' failed: ' + res.status);
      return res.arrayBuffer();
  }

  function assets(engine) {
      const name = String(engine || '');
      if (!ASSETS.engines[name]) return Promise.reject(new Error('unknown tracker engine ' + name));
      if (assetCache.has(name)) return assetCache.get(name);
      const p = (async () => {
          const [bytes, extra] = await Promise.all([
              fetchBytes(ASSETS.engines[name]),
              name === 'uade' ? fetchBytes(ASSETS.uadePlayers) : Promise.resolve(null)
          ]);
          const module = await WebAssembly.compile(bytes);
          return { module, bytes, extra };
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
  // close() leaves the AudioContext open; the caller owns it.
  function live(context, opts) {
      const o = opts || {};
      const engine = String(o.engine || 'openmpt');
      const output = context.createGain();
      const analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      output.connect(analyser);
      analyser.connect(context.destination);

      let node = null, closed = false, failed = null, nextId = 1;
      let last = null, playing = false, loopPattern = -1;
      const pendingOut = [];
      const waiting = new Map();
      let readySettled = false, readyResolve, readyReject;
      const ready = new Promise((res, rej) => { readyResolve = res; readyReject = rej; });
      ready.catch(() => { /* surfaced through onError/onCrash as well */ });

      const settleReady = (ok, value) => {
          if (readySettled) return;
          readySettled = true;
          if (ok) readyResolve(); else readyReject(value);
      };
      const rejectAll = (err) => {
          const list = Array.from(waiting.values());
          waiting.clear();
          for (const w of list) w.reject(err);
      };
      const markFailed = (err) => {
          if (!failed) failed = err;
          pendingOut.length = 0;
          settleReady(false, err);
          rejectAll(err);
      };
      const post = (msg, transfer) => {
          if (closed || failed) return;
          if (!node) pendingOut.push([msg, transfer]);
          else node.port.postMessage(msg, transfer || []);
      };
      const request = (type, extra, transfer) => new Promise((resolve, reject) => {
          if (closed) { reject(new Error('tracker engine closed')); return; }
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
                  else settle(d.id, false, tkError(d.code, d.engineCode, 'load'));
                  break;
              case 'patternText': settle(d.id, true, d.rows); break;
              case 'info': settle(d.id, true, d.info); break;
              case 'error': {
                  const err = tkError(d.code, d.engineCode, d.op || 'engine');
                  if (d.id != null && settle(d.id, false, err)) break;
                  if (d.code === 10) markFailed(err);
                  if (o.onError) o.onError(d.code, { engineCode: d.engineCode || 0, op: d.op || '' });
                  break;
              }
              case 'crash': {
                  const err = new Error(d.message || 'tracker engine crashed');
                  err.code = 21;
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
          node = new root.AudioWorkletNode(context, 'aurago-tracker', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
          node.port.onmessage = onMessage;
          node.onprocessorerror = () => {
              if (closed) return;
              const err = new Error('tracker worklet processor error');
              err.code = 21;
              markFailed(err);
              if (o.onCrash) o.onCrash(err.message);
          };
          node.connect(output);
          postWithModule(node.port, { type: 'init', engine, extra: a.extra }, a);
          for (const [msg, transfer] of pendingOut.splice(0)) node.port.postMessage(msg, transfer || []);
      })();
      boot.catch((err) => {
          if (closed) return;
          const e = err instanceof Error ? err : new Error(String(err));
          e.code = 10;
          markFailed(e);
          if (o.onError) o.onError(10, { engineCode: 0, op: 'boot' });
      });

      // Structural edits: reload the serialized song at the last position, keep playing state and
      // an active pattern loop.
      function reload(editor) {
          const Model = root.SynthStudioTrackerModel;
          if (!editor || !Model) return Promise.reject(new Error('tracker model unavailable'));
          let bytes;
          try { bytes = Model.serialize(editor.song); } catch (err) { return Promise.reject(err); }
          const wasPlaying = playing, loopP = loopPattern;
          const position = last ? { order: last.order, row: last.row } : null;
          const done = api.load(bytes, { flags: 1, position, play: wasPlaying });
          if (wasPlaying && loopP >= 0 && loopP < editor.song.patterns.length) api.playPattern(loopP, last ? last.row : 0);
          return done;
      }

      const api = {
          engine, ready, output, analyser,
          load(bytes, options) {
              const p = options || {};
              const transfer = [];
              const buf = copyBuf(bytes);
              transfer.push(buf);
              const files = (p.files || []).map((f) => { const b = copyBuf(f.bytes); transfer.push(b); return { name: String(f.name || ''), bytes: b }; });
              loopPattern = -1;
              playing = !!p.play;
              const msg = { bytes: buf, flags: p.flags | 0, name: p.name ? String(p.name) : '', files, play: !!p.play };
              if (p.position) msg.position = { order: p.position.order | 0, row: p.position.row | 0 };
              return request('load', msg, transfer);
          },
          play() { playing = true; post({ type: 'play' }); },
          pause() { playing = false; post({ type: 'pause' }); },
          stop() { playing = false; loopPattern = -1; post({ type: 'stop' }); },
          seek(seconds) { post({ type: 'seek', seconds: Number(seconds) || 0 }); },
          setPosition(order, row) { post({ type: 'position', order: order | 0, row: row | 0 }); },
          selectSubsong(n) { loopPattern = -1; post({ type: 'subsong', n: n | 0 }); },
          setCtl(ctl, value) { post({ type: 'ctl', ctl: ctl | 0, value: value | 0 }); },
          mute(channel, on) { post({ type: 'mute', channel: channel | 0, mute: !!on }); },
          applySync(sync, editor) {
              if (!sync) return undefined;
              switch (sync.type) {
                  case 'cells': { const list = Uint32Array.from(sync.list); post({ type: 'cells', list }, [list.buffer]); return undefined; }
                  case 'orders': {
                      const table = new Uint8Array(128);
                      table.set(toU8(sync.table).subarray(0, 128));
                      post({ type: 'orders', table, length: sync.length | 0, restart: sync.restart | 0 }, [table.buffer]);
                      return undefined;
                  }
                  case 'sample': {
                      const pcm = Int8Array.from(sync.pcm);
                      post({ type: 'sample', slot: sync.slot | 0, pcm, loopStart: sync.loopStart | 0, loopLength: sync.loopLength | 0, volume: sync.volume | 0, finetune: sync.finetune | 0, name: sync.name || '' }, [pcm.buffer]);
                      return undefined;
                  }
                  case 'sampleProps':
                      post({ type: 'sampleProps', slot: sync.slot | 0, loopStart: sync.loopStart | 0, loopLength: sync.loopLength | 0, volume: sync.volume | 0, finetune: sync.finetune | 0 });
                      return undefined;
                  case 'tempo': post({ type: 'tempo', speed: sync.speed | 0, bpm: sync.bpm | 0 }); return undefined;
                  case 'reload': return reload(editor);
                  default: return undefined;
              }
          },
          playPattern(pattern, row) {
              loopPattern = pattern | 0;
              if (loopPattern >= 0) playing = true;
              post({ type: 'playPattern', pattern: pattern | 0, row: row | 0 });
          },
          noteOn(key, sample, note, volume) { post({ type: 'noteOn', key: String(key), sample: sample | 0, note: note | 0, volume: volume == null ? 1 : Number(volume) }); },
          noteOff(key) { post({ type: 'noteOff', key: String(key) }); },
          setTempo(speed, bpm) { post({ type: 'tempo', speed: speed | 0, bpm: bpm | 0 }); },
          patternText(p) { return request('patternText', { pattern: p | 0 }); },
          info() { return request('info'); },
          setVolume(v) { output.gain.value = Math.max(0, Math.min(1, Number(v) || 0)); },
          close() {
              if (closed) return;
              try { if (node) node.port.postMessage({ type: 'close' }); } catch (_err) { /* port already gone */ }
              closed = true;
              const err = new Error('tracker engine closed');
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
              const err = tkError(d.code, d.engineCode, 'engine');
              if (d.engine && engineWait.has(d.engine)) {
                  const q = engineWait.get(d.engine);
                  engineWait.delete(d.engine);
                  q.reject(err);
              } else {
                  teardown(err);
              }
              return;
          }
          const q = waiting.get(d.id);
          if (!q) return;
          waiting.delete(d.id);
          if (d.type === 'failed') q.reject(tkError(d.code, d.engineCode, 'render'));
          else if (d.type === 'rendered') q.resolve({ wav: d.wav, frames: d.frames, rate: d.rate, info: d.info });
          else if (d.type === 'probed') q.resolve(d.result);
          else if (d.type === 'info') q.resolve(d.info);
          else q.resolve(d);
      };

      const start = () => {
          if (up) return up;
          const w = new root.Worker(versioned(ASSETS.worker));
          worker = w;
          up = new Promise((resolve, reject) => { upWait = { resolve, reject }; });
          up.catch(() => { /* surfaced through the awaiting caller */ });
          w.onmessage = onMessage(w);
          w.onerror = (ev) => { if (worker === w) teardown(new Error((ev && ev.message) || 'tracker worker error')); };
          w.postMessage({ type: 'init', abiUrl: versioned(ASSETS.abi) });
          return up;
      };

      const ensureEngine = (name) => {
          if (engines.has(name)) return engines.get(name);
          const p = (async () => {
              const a = await assets(name);
              await start();
              const w = worker;
              if (!w) throw new Error('tracker renderer closed');
              const done = new Promise((resolve, reject) => engineWait.set(name, { resolve, reject }));
              postWithModule(w, { type: 'engine', engine: name, extra: a.extra }, a);
              await done;
          })();
          engines.set(name, p);
          p.catch(() => { if (engines.get(name) === p) engines.delete(name); });
          return p;
      };

      const call = async (engine, msg, transfer) => {
          busy++;
          if (idle) { root.clearTimeout(idle); idle = null; }
          try {
              await ensureEngine(engine);
              const w = worker;
              if (!w) throw new Error('tracker renderer closed');
              return await new Promise((resolve, reject) => {
                  const id = nextId++;
                  waiting.set(id, { resolve, reject });
                  try { w.postMessage(Object.assign({ id }, msg), transfer); } catch (err) { waiting.delete(id); reject(err); }
              });
          } finally {
              busy--;
              if (busy === 0 && worker) {
                  idle = root.setTimeout(() => { idle = null; if (busy === 0) teardown(new Error('tracker renderer idle')); }, RENDER_IDLE_MS);
                  if (idle && typeof idle.unref === 'function') idle.unref();
              }
          }
      };

      const loadFields = (r, transfer) => {
          const bytes = copyBuf(r.bytes);
          transfer.push(bytes);
          const files = (r.files || []).map((f) => { const b = copyBuf(f.bytes); transfer.push(b); return { name: String(f.name || ''), bytes: b }; });
          return { engine: String(r.engine || 'openmpt'), bytes, flags: r.flags | 0, files, name: r.name ? String(r.name) : '' };
      };

      return {
          render(req) {
              const r = req || {};
              const transfer = [];
              const msg = Object.assign({ type: 'render', subsong: r.subsong | 0, maxSeconds: r.maxSeconds || 900, ctl: Array.isArray(r.ctl) ? r.ctl : [] }, loadFields(r, transfer));
              if (r.speed && r.bpm) { msg.speed = r.speed | 0; msg.bpm = r.bpm | 0; }
              return call(msg.engine, msg, transfer);
          },
          probe(bytes) {
              const b = copyBuf(bytes);
              return call('openmpt', { type: 'probe', bytes: b }, [b]);
          },
          info(req) {
              const transfer = [];
              const msg = Object.assign({ type: 'info' }, loadFields(req || {}, transfer));
              return call(msg.engine, msg, transfer);
          },
          // Plan 5: the companion file names a UADE song asks for (base names, possibly empty).
          discover(req) {
              const transfer = [];
              const msg = Object.assign(loadFields(Object.assign({}, req || {}, { engine: 'uade' }), transfer), { type: 'discover' });
              return call('uade', msg, transfer).then((d) => (Array.isArray(d && d.missing) ? d.missing.map(String) : []));
          },
          close() { teardown(new Error('tracker renderer closed')); }
      };
  }

  // ---- helpers for audio clips ----------------------------------------------------------------

  function wavToBuffer(context, wav) {
      const dv = new DataView(wav instanceof ArrayBuffer ? wav : copyBuf(wav));
      const rate = dv.byteLength >= 44 ? dv.getUint32(24, true) : RATE;
      const frames = Math.max(0, (dv.byteLength - 44) >> 2);
      const buf = context.createBuffer(2, Math.max(1, frames), rate || RATE);
      const l = buf.getChannelData(0);
      const r = buf.getChannelData(1);
      for (let i = 0; i < frames; i++) {
          l[i] = dv.getInt16(44 + i * 4, true) / 32768;
          r[i] = dv.getInt16(46 + i * 4, true) / 32768;
      }
      return buf;
  }

  function clipKey(clip) {
      const a = clip && clip.audio;
      if (!a || a.kind !== 'tracker') return '';
      return 'tracker|' + a.mode + '|' + a.start + '|' + a.end + '|' + a.song;
  }

  // ---- engine detection (plan 4) --------------------------------------------------------------
  // Try order for a file: the libopenmpt probe first, then the HVL/AHX magic (spec 6). probeResult is
  // 1/0/-1 from tk_probe, or null when the probe itself failed (worker down): then libopenmpt is still
  // tried live. Plan 5: 'uade' follows 'openmpt' as a fallback and takes everything else (spec 6).
  function chooseEngines(probeResult, bytes, name) {
      const TkAbi = globalThis.SynthStudioTrackerAbi;
      if (probeResult === 1) return ['openmpt', 'uade'];
      if (TkAbi && TkAbi.isHvlBytes(bytes)) return ['hvl'];
      if (probeResult === null) return ['openmpt', 'uade'];
      return ['uade'];
  }

  // detectEngines(bytes, name, {probe}?) -> Promise<string[]>. opts.probe replaces the Worker probe
  // (Node tests pass the openmpt engine's probe). The probe always gets a copy of the bytes.
  async function detectEngines(bytes, name, opts) {
      const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
      const probe = opts && typeof opts.probe === 'function'
          ? opts.probe
          : (b) => globalThis.SynthStudioTrackerHost.renderer().probe(b);
      let result = null;
      try { result = await probe(data.slice()); } catch (_err) { result = null; }
      return chooseEngines(typeof result === 'number' ? result : null, data, String(name || ''));
  }

  // ---- plan 6: Arrange audio clips -----------------------------------------------------------
  // A clip renders exactly like Send to Arrange: editor load, worker defaults, LOOP=0, 900 s;
  // pattern clips render patternSong(song, start) with its speed and BPM. Same input, same PCM.
  const CLIP_RATE = 44100;

  function arrangeRequest(bytes, mode, start) {
      const M = root.SynthStudioTrackerModel;
      const A = root.SynthStudioTrackerAbi;
      const req = { engine: 'openmpt', bytes, flags: A.LOAD.EDITOR, maxSeconds: 900 };
      if (mode === 'pattern') {
          const ps = M.patternSong(M.parse(bytes), start | 0);
          req.bytes = M.serialize(ps.song);
          req.speed = ps.speed;
          req.bpm = ps.bpm;
      }
      return req;
  }

  // The Worker's PCM16 stereo WAV as an AudioBuffer, without an AudioContext.
  function audioBufferOfWav(wav) {
      const dv = wav instanceof ArrayBuffer ? new DataView(wav) : new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
      const frames = Math.max(0, (dv.byteLength - 44) >> 2);
      const buf = new root.AudioBuffer({ numberOfChannels: 2, length: Math.max(1, frames), sampleRate: CLIP_RATE });
      const l = buf.getChannelData(0);
      const r = buf.getChannelData(1);
      for (let i = 0; i < frames; i++) {
          l[i] = dv.getInt16(44 + i * 4, true) / 32768;
          r[i] = dv.getInt16(46 + i * 4, true) / 32768;
      }
      return buf;
  }

  function clipSongBytes(b64) {
      const s = root.atob(String(b64 || ''));
      const out = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
      return out;
  }

  // Same shape as the RB-338 createClips(); ignores clips whose kind is not 'tracker'.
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
          const out = await renderer().render(arrangeRequest(clipSongBytes(a.song), a.mode, a.start));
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
          // Renders the project's clips that are not cached yet. The project's clips become everything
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
          // Counts users of the clip cache; the last release() clears it. The shared renderer
          // stops on its own after 30 s idle, so it is not closed here. Releasing an owner
          // forgets the clips it referenced.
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

  return { clips: createClips(), arrangeRequest, audioBufferOfWav, ASSETS, RATE, versioned, assets, createContext, live, renderer, chooseEngines, detectEngines, wavToBuffer, clipKey };
});
