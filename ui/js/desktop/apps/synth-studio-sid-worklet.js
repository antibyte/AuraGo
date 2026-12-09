// SPDX-License-Identifier: MIT
// Adapted from synth-studio-tracker-worklet.js
// Synth Studio SID: AudioWorkletProcessor 'aurago-sid' (plan 0 contract c). Hosts one sidplay or goat engine at
// the context's sampleRate, renders ahead CALL_FRAMES at a time and applies port messages between process() calls.
// synth-studio-sid-abi.js must be added to the same AudioWorkletGlobalScope first (globalThis.SynthStudioSidAbi).
//   in:  init load play pause stop subtune ctl mute loop playSong playPatterns cells order instrument tables
//        noteOn noteOff save info close
//   out: ready loaded snap ended saved info error crash
// Error codes: 10 instantiate/ABI, 20 command before ready, 21 trap, 30 load failed, 31 operation failed.
(function () {
  'use strict';

  const CALL_FRAMES = 512;
  const SNAP_EVERY = 2;
  const TAIL_SECONDS = 3;
  const STATEFUL = new Set(['load', 'play', 'pause', 'stop', 'subtune', 'ctl', 'playSong', 'playPatterns', 'noteOn', 'noteOff']);
  const BEFORE_LOAD_IGNORED = new Set(['play', 'pause', 'stop', 'subtune', 'playSong', 'playPatterns', 'cells', 'order', 'instrument', 'tables', 'noteOn', 'noteOff']);
  const Abi = globalThis.SynthStudioSidAbi;

  class SidProcessor extends AudioWorkletProcessor {
      constructor() {
          super();
          this.eng = null;
          this.h = 0;
          this.closed = false;
          this.mutes = new Set(); // 'sid:voice'
          this.loop = false;
          this.left = new Float32Array(CALL_FRAMES);
          this.right = new Float32Array(CALL_FRAMES);
          this.reset();
          this.port.onmessage = (e) => this.onMessage(e.data);
      }

      reset() {
          this.loaded = false;
          this.loadFailed = false; // set by a failed load; edits then answer error 20 instead of being dropped silently
          this.playing = false;
          this.endedSent = false;
          this.tail = 0;
          this.owners = [null, null, null]; // voice -> jam key
          this.chunks = 0;
          this.at = CALL_FRAMES;
      }

      get goat() { return !!this.eng && this.eng.name === 'goat'; }
      post(msg, transfer) { this.port.postMessage(msg, transfer || []); }
      current() { const n = this.eng.info(this.h, Abi.INFO.SUBTUNE); return n == null ? 0 : n; }
      held() { return this.owners.some((k) => k !== null); }
      startTail() { this.tail = TAIL_SECONDS * sampleRate; }

      dropEngine() {
          if (this.eng && this.h) {
              try { this.eng.destroy(this.h); } catch (_err) { /* a trapped instance */ }
          }
          this.eng = null;
          this.h = 0;
      }

      init(d) {
          this.dropEngine();
          this.reset();
          try {
              if (!Abi) throw new Error('SynthStudioSidAbi missing');
              const eng = Abi.instantiateSync(d.module || d.bytes);
              if (eng.name !== d.engine || (eng.name !== 'sidplay' && eng.name !== 'goat')) throw new Abi.SdError(Abi.ERR.ABI, 'engine ' + d.engine);
              const h = eng.create(sampleRate);
              if (eng.name === 'sidplay') {
                  const r = d.roms || null;
                  eng.setRoms(h, r && r.kernal ? new Uint8Array(r.kernal) : null, r && r.basic ? new Uint8Array(r.basic) : null);
              }
              this.eng = eng;
              this.h = h;
              this.post({ type: 'ready', engine: eng.name, abi: Abi.ABI_VERSION });
          } catch (err) {
              this.dropEngine();
              this.post({ type: 'error', code: 10, engineCode: err && typeof err.code === 'number' ? err.code : 0, op: 'init' });
          }
      }

      applyMutes() {
          for (const key of this.mutes) {
              const [sid, voice] = key.split(':').map(Number);
              try { this.eng.setVoiceMute(this.h, sid, voice, true); } catch (_err) { /* goat has only SID 1 */ }
          }
      }

      load(d) {
          const eng = this.eng, h = this.h;
          this.reset();
          try {
              if (Array.isArray(d.ctl) && d.ctl.length) eng.setCtls(h, d.ctl);
              if (eng.name === 'sidplay') {
                  eng.load(h, new Uint8Array(d.bytes), { companion: d.companion ? new Uint8Array(d.companion) : null, name: d.name ? String(d.name) : '' });
                  const start = eng.info(h, Abi.INFO.START_SUBTUNE);
                  eng.selectSubtune(h, d.subtune == null ? (start == null ? 0 : start) : d.subtune | 0);
              } else {
                  eng.loadSong(h, new Uint8Array(d.bytes));
                  eng.selectSubtune(h, d.subtune == null ? 0 : d.subtune | 0);
              }
          } catch (err) {
              if (!(err instanceof Abi.SdError)) throw err;
              let message = '';
              try { message = eng.string(h, Abi.STR.ERROR) || ''; } catch (_err) { message = ''; }
              this.loadFailed = true;
              this.post({ type: 'loaded', id: d.id, ok: false, code: 30, engineCode: err.code, message });
              return false;
          }
          this.loaded = true;
          this.applyMutes();
          if (d.play) {
              if (eng.name === 'sidplay') eng.setPlaying(h, true);
              else { const sub = d.subtune == null ? 0 : d.subtune | 0; eng.playSong(h, sub, d.position ? d.position.order | 0 : -1, d.position ? d.position.row | 0 : 0); }
              this.playing = true;
          }
          this.post({ type: 'loaded', id: d.id, ok: true, info: Abi.readInfo(eng, h) });
          return true;
      }

      stopEngine(rewind) {
          const eng = this.eng, h = this.h;
          eng.setPlaying(h, false);
          this.playing = false;
          this.endedSent = false;
          if (this.goat) this.startTail();
          else if (rewind) eng.selectSubtune(h, this.current());
      }

      handle(d) {
          const eng = this.eng, h = this.h;
          switch (d.type) {
              case 'load': return this.load(d);
              case 'play':
                  if (this.goat) { eng.playSong(h, this.current(), -1, 0); this.tail = 0; }
                  else { if (eng.isEnded(h)) eng.selectSubtune(h, this.current()); eng.setPlaying(h, true); }
                  this.playing = true;
                  this.endedSent = false;
                  break;
              case 'pause': if (this.goat) this.stopEngine(false); else { eng.setPlaying(h, false); this.playing = false; } break;
              case 'stop': this.stopEngine(true); break;
              case 'subtune':
                  eng.selectSubtune(h, d.n | 0);
                  this.endedSent = false;
                  if (this.playing) { if (this.goat) eng.playSong(h, d.n | 0, -1, 0); else eng.setPlaying(h, true); }
                  break;
              case 'ctl': eng.setCtls(h, Array.isArray(d.list) ? d.list : []); break;
              case 'mute': {
                  const key = (d.sid | 0) + ':' + (d.voice | 0);
                  if (d.mute) this.mutes.add(key); else this.mutes.delete(key);
                  if (this.loaded) eng.setVoiceMute(h, d.sid | 0, d.voice | 0, !!d.mute);
                  break;
              }
              case 'loop': this.loop = !!d.on; break;
              case 'playSong': eng.playSong(h, d.subtune | 0, d.order | 0, d.row | 0); this.playing = true; this.tail = 0; this.endedSent = false; break;
              case 'playPatterns': eng.playPatterns(h, d.subtune | 0, (d.patterns || [0, 0, 0]).map((p) => p | 0), d.row | 0); this.playing = true; this.tail = 0; break;
              case 'cells': { const l = d.list; for (let i = 0; i + 5 < l.length; i += 6) eng.setCell(h, l[i], l[i + 1], l[i + 2], l[i + 3], l[i + 4], l[i + 5]); break; }
              case 'order': eng.setOrder(h, d.subtune | 0, d.voice | 0, new Uint8Array(d.list), d.restart | 0); break;
              case 'instrument': eng.setInstrument(h, d.slot | 0, new Uint8Array(d.record)); break;
              case 'tables': { const l = d.list; for (let i = 0; i + 3 < l.length; i += 4) eng.setTable(h, l[i], l[i + 1], l[i + 2], l[i + 3]); break; }
              case 'noteOn': {
                  const key = String(d.key), voice = d.voice | 0;
                  for (let v = 0; v < 3; v++) if (v !== voice && this.owners[v] === key) { this.owners[v] = null; eng.release(h, v); }
                  this.owners[voice] = key;
                  eng.jam(h, voice, d.note | 0, d.instr | 0);
                  this.tail = 0;
                  break;
              }
              case 'noteOff': {
                  const key = String(d.key);
                  for (let v = 0; v < 3; v++) if (this.owners[v] === key) { this.owners[v] = null; eng.release(h, v); this.startTail(); }
                  break;
              }
              case 'save': { const b = eng.saveSong(h).slice(); this.post({ type: 'saved', id: d.id, bytes: b.buffer }, [b.buffer]); break; }
              case 'info': this.post({ type: 'info', id: d.id, info: Abi.readInfo(eng, h) }); break;
              default: break;
          }
          return true;
      }

      onMessage(d) {
          if (!d || this.closed) return;
          if (d.type === 'init') { this.init(d); return; }
          if (d.type === 'close') { this.close(); return; }
          if (!this.eng) { this.post({ type: 'error', code: 20, engineCode: 0, op: String(d.type), id: d.id }); return; }
          if (!this.loaded && BEFORE_LOAD_IGNORED.has(d.type)) {
              // Before the first load: silent drop. After a failed load: tell the host (error 20, command before a usable load).
              if (this.loadFailed) this.post({ type: 'error', code: 20, engineCode: 0, op: String(d.type), id: d.id });
              return;
          }
          try {
              const ok = this.handle(d);
              if (ok !== false && this.loaded && STATEFUL.has(d.type)) this.snap();
          } catch (err) {
              if (Abi && err instanceof Abi.SdError) this.post({ type: 'error', code: 31, engineCode: err.code, op: String(d.type), id: d.id });
              else this.crash(err);
          }
      }

      snap(goatState) {
          const eng = this.eng, h = this.h;
          const num = (k, dflt) => { const v = eng.info(h, k); return v == null ? dflt : v; };
          const clock = num(Abi.INFO.EFF_CLOCK, num(Abi.INFO.CLOCK, 1)) === 2 ? 2 : 1;
          const regs = eng.regs(h);
          this.post({ type: 'snap', playing: this.playing, ended: !!eng.isEnded(h), subtune: num(Abi.INFO.SUBTUNE, 0), ms: num(Abi.INFO.POSITION_MS, 0),
              clock, sids: num(Abi.INFO.SIDS, 1), regs, goat: this.goat ? (goatState || eng.state(h)) : null }, [regs.buffer]);
      }

      active() {
          if (!this.loaded) return false;
          if (this.playing) return true;
          return this.goat && (this.held() || this.tail > 0);
      }

      copy(out, from, n) {
          for (let i = 0, j = 0; i < n; i++, j += 2) { this.left[from + i] = out[j]; this.right[from + i] = out[j + 1]; }
      }

      renderChunk() {
          const L = this.left, R = this.right, eng = this.eng, h = this.h;
          this.at = 0;
          if (!this.active()) { L.fill(0); R.fill(0); return; }
          const r = eng.render(h, CALL_FRAMES);
          this.copy(r.out, 0, CALL_FRAMES);
          if (!this.playing && this.tail > 0 && !this.held()) this.tail = Math.max(0, this.tail - CALL_FRAMES);
          // goat state() allocates; stop detection every SNAP_EVERY chunks (~23 ms) is plenty.
          const due = (this.chunks + 1) % SNAP_EVERY === 0;
          const gs = due && this.goat ? eng.state(h) : null; // one read serves the stop check and the snapshot
          if (gs && this.playing && !gs.playing) { this.playing = false; this.startTail(); }
          if (this.playing && eng.isEnded(h)) {
              if (this.loop) {
                  const sub = this.current();
                  eng.selectSubtune(h, sub);
                  if (this.goat) eng.playSong(h, sub, -1, 0); else eng.setPlaying(h, true);
                  const rest = CALL_FRAMES - r.frames;
                  if (rest > 0) this.copy(eng.render(h, rest).out, r.frames, rest);
              } else {
                  eng.setPlaying(h, false);
                  this.playing = false;
                  if (this.goat) this.startTail();
                  if (!this.endedSent) { this.endedSent = true; this.snap(); this.post({ type: 'ended' }); }
                  return;
              }
          }
          this.chunks++;
          if (due) this.snap(gs);
      }

      crash(err) {
          this.dropEngine();
          this.reset();
          this.post({ type: 'crash', message: String((err && err.message) || err) });
      }

      close() {
          this.dropEngine();
          this.reset();
          this.closed = true;
          this.port.onmessage = null;
      }

      process(_inputs, outputs) {
          if (this.closed) return false;
          const out = outputs[0];
          if (!out || !out[0] || !this.eng) return true;
          const L = out[0];
          const R = out[1] || out[0];
          const n = L.length;
          try {
              for (let i = 0; i < n;) {
                  if (this.at >= CALL_FRAMES) this.renderChunk();
                  const k = Math.min(n - i, CALL_FRAMES - this.at);
                  // index loops: no subarray views per quantum
                  const a = this.at, left = this.left, right = this.right;
                  for (let j = 0; j < k; j++) L[i + j] = left[a + j];
                  if (R !== L) for (let j = 0; j < k; j++) R[i + j] = right[a + j];
                  this.at += k;
                  i += k;
              }
          } catch (err) {
              L.fill(0);
              if (R !== L) R.fill(0);
              this.crash(err);
          }
          return true;
      }
  }

  registerProcessor('aurago-sid', SidProcessor);
})();
