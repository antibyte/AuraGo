// SPDX-License-Identifier: MIT
// Synth Studio Tracker: AudioWorkletProcessor 'aurago-tracker' (plan 0 contract c). Hosts one tk_*
// engine at the context's sampleRate, renders ahead CALL_FRAMES at a time and applies port messages
// between process() calls. synth-studio-tracker-abi.js must be added to the same
// AudioWorkletGlobalScope first (globalThis.SynthStudioTrackerAbi).
//   in:  init load play pause stop seek position subsong ctl mute cells orders sample sampleProps tempo
//        playPattern noteOn noteOff patternText info close
//   out: ready loaded snap ended patternText info error crash
// Error codes: 10 instantiate/ABI, 20 command before ready, 21 trap, 30 load failed, 31 operation failed.
(function () {
  'use strict';

  const CALL_FRAMES = 512;
  const SNAP_EVERY = 2;
  const JAM_SECONDS = 10;
  const STATEFUL = new Set(['load', 'play', 'pause', 'stop', 'seek', 'position', 'subsong', 'playPattern', 'tempo', 'orders']);
  const QUIET = new Set(['stop', 'pause', 'noteOff', 'mute']); // harmless before a song is loaded
  const Abi = globalThis.SynthStudioTrackerAbi;

  class TrackerProcessor extends AudioWorkletProcessor {
      constructor() {
          super();
          this.eng = null;
          this.h = 0;
          this.closed = false;
          this.mutes = new Set();
          this.left = new Float32Array(CALL_FRAMES);
          this.right = new Float32Array(CALL_FRAMES);
          this.reset();
          this.port.onmessage = (e) => this.onMessage(e.data);
      }

      reset() {
          this.loaded = false;
          this.editor = false;
          this.channels = 0;
          this.playing = false;
          this.endedSent = false;
          this.jamLeft = 0;
          this.chunks = 0;
          this.voices = new Map();
          this.at = CALL_FRAMES;
      }

      post(msg, transfer) { this.port.postMessage(msg, transfer || []); }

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
              if (!Abi) throw new Error('SynthStudioTrackerAbi missing');
              const eng = Abi.instantiateSync(d.module || d.bytes);
              if (d.engine && eng.name !== d.engine) throw new Abi.TkError(Abi.ERR.ABI, 'engine ' + d.engine);
              const h = eng.create(sampleRate);
              if (d.extra) eng.addFile(h, 'uade-players.bin', new Uint8Array(d.extra));
              this.eng = eng;
              this.h = h;
              this.post({ type: 'ready', engine: eng.name, abi: Abi.ABI_VERSION });
          } catch (err) {
              this.post({ type: 'error', code: 10, engineCode: err && typeof err.code === 'number' ? err.code : 0, op: 'init' });
          }
      }

      load(d) {
          const eng = this.eng, h = this.h;
          this.reset();
          try {
              if (eng.name === 'uade') {
                  eng.clearFiles(h);
                  for (const f of d.files || []) eng.addFile(h, String(f.name || ''), new Uint8Array(f.bytes));
                  eng.setFilename(h, String(d.name || 'module'));
              }
              eng.load(h, new Uint8Array(d.bytes), d.flags | 0);
          } catch (err) {
              if (err instanceof Abi.TkError) { this.post({ type: 'loaded', id: d.id, ok: false, code: 30, engineCode: err.code }); return; }
              throw err;
          }
          this.loaded = true;
          this.editor = (d.flags | 0) === Abi.LOAD.EDITOR;
          this.channels = eng.channels(h);
          for (const ch of this.mutes) {
              try { eng.setChannelMute(h, ch, true); } catch (_err) { /* channel beyond this song */ }
          }
          if (d.position) {
              try { eng.setPosition(h, d.position.order | 0, d.position.row | 0); } catch (_err) { /* position beyond the new song */ }
          }
          const info = Abi.readInfo(eng, h);
          if (d.play) { eng.setPlaying(h, true); this.playing = true; }
          this.post({ type: 'loaded', id: d.id, ok: true, info });
      }

      handle(d) {
          const eng = this.eng, h = this.h;
          switch (d.type) {
              case 'load': this.load(d); break;
              case 'play':
                  if (eng.isEnded(h)) eng.selectSubsong(h, eng.subsong(h));
                  eng.setPlaying(h, true);
                  this.playing = true;
                  this.endedSent = false;
                  break;
              case 'pause': eng.setPlaying(h, false); this.playing = false; break;
              case 'stop':
                  eng.setPlaying(h, false);
                  this.playing = false;
                  this.endedSent = false;
                  if (this.editor) { eng.playPattern(h, -1, 0); eng.setPosition(h, 0, 0); }
                  else eng.selectSubsong(h, eng.subsong(h));
                  break;
              case 'seek': eng.seekSeconds(h, Number(d.seconds) || 0); this.endedSent = false; break;
              case 'position': eng.setPosition(h, d.order | 0, d.row | 0); this.endedSent = false; break;
              case 'subsong': eng.selectSubsong(h, d.n | 0); this.endedSent = false; break;
              case 'ctl': eng.setCtl(h, d.ctl | 0, d.value | 0); break;
              case 'mute':
                  if (d.mute) this.mutes.add(d.channel | 0); else this.mutes.delete(d.channel | 0);
                  if (this.loaded) eng.setChannelMute(h, d.channel | 0, !!d.mute);
                  break;
              case 'cells': {
                  const l = d.list;
                  for (let i = 0; i + 3 < l.length; i += 4) eng.setCell(h, l[i], l[i + 1], l[i + 2], l[i + 3]);
                  break;
              }
              case 'orders': eng.setOrders(h, d.table, d.length | 0, d.restart | 0); break;
              case 'sample': eng.setSample(h, d.slot | 0, d.pcm, d.loopStart | 0, d.loopLength | 0, d.volume | 0, d.finetune | 0, d.name || ''); break;
              case 'sampleProps': eng.setSampleProps(h, d.slot | 0, d.loopStart | 0, d.loopLength | 0, d.volume | 0, d.finetune | 0); break;
              case 'tempo': eng.setInitialTempo(h, d.speed | 0, d.bpm | 0); break;
              case 'playPattern':
                  eng.playPattern(h, d.pattern | 0, d.row | 0);
                  if (!eng.isEnded(h)) { eng.setPlaying(h, true); this.playing = true; }
                  this.endedSent = false;
                  break;
              case 'noteOn': {
                  const key = String(d.key);
                  const old = this.voices.get(key);
                  if (old !== undefined) { this.voices.delete(key); eng.stopNote(h, old); }
                  this.voices.set(key, eng.playNote(h, d.sample | 0, d.note | 0, d.volume == null ? 1 : Number(d.volume)));
                  this.jamLeft = JAM_SECONDS * sampleRate;
                  break;
              }
              case 'noteOff': {
                  const key = String(d.key);
                  const voice = this.voices.get(key);
                  if (voice !== undefined) { this.voices.delete(key); eng.stopNote(h, voice); }
                  break;
              }
              case 'patternText': this.post({ type: 'patternText', id: d.id, rows: eng.patternText(h, d.pattern | 0) }); break;
              case 'info': this.post({ type: 'info', id: d.id, info: Abi.readInfo(eng, h) }); break;
              default: break;
          }
      }

      onMessage(d) {
          if (!d || this.closed) return;
          if (d.type === 'init') { this.init(d); return; }
          if (d.type === 'close') { this.close(); return; }
          if (!this.eng) { this.post({ type: 'error', code: 20, engineCode: 0, op: String(d.type), id: d.id }); return; }
          if (!this.loaded && QUIET.has(d.type)) { if (d.type === 'mute') this.handle(d); return; }
          try {
              this.handle(d);
              if (this.loaded && STATEFUL.has(d.type)) this.snap();
          } catch (err) {
              if (Abi && err instanceof Abi.TkError) this.post({ type: 'error', code: 31, engineCode: err.code, op: String(d.type), id: d.id });
              else this.crash(err);
          }
      }

      snap() {
          const s = this.eng.state(this.h);
          const vu = this.eng.vu(this.h, Math.min(this.channels, Abi.MAX_VU_CHANNELS));
          this.post({
              type: 'snap', playing: this.playing, ended: s.ended, order: s.order, row: s.row, pattern: s.pattern,
              speed: s.speed, tempo: s.tempo, seconds: s.seconds, subsong: s.subsong, vu
          }, [vu.buffer]);
      }

      renderChunk() {
          const L = this.left, R = this.right;
          this.at = 0;
          if (!this.loaded || (!this.playing && this.jamLeft <= 0)) { L.fill(0); R.fill(0); return; }
          const r = this.eng.render(this.h, CALL_FRAMES);
          const d = r.data;
          for (let i = 0, j = 0; i < CALL_FRAMES; i++, j += 2) { L[i] = d[j]; R[i] = d[j + 1]; }
          if (this.jamLeft > 0) this.jamLeft -= CALL_FRAMES;
          if (this.playing && r.frames < CALL_FRAMES && this.eng.isEnded(this.h)) {
              this.playing = false;
              if (!this.endedSent) {
                  this.endedSent = true;
                  this.snap();
                  this.post({ type: 'ended' });
              }
              return;
          }
          if (++this.chunks % SNAP_EVERY === 0) this.snap();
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
                  L.set(this.left.subarray(this.at, this.at + k), i);
                  if (R !== L) R.set(this.right.subarray(this.at, this.at + k), i);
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

  registerProcessor('aurago-tracker', TrackerProcessor);
})();
