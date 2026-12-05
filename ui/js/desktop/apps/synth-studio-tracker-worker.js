// SPDX-License-Identifier: MIT
// Synth Studio Tracker: classic render Worker (plan 0 contract d). Deterministic offline WAV
// renders, probes and info reads, each request in a fresh engine instance from the compiled module.
//   main -> worker: init{abiUrl} engine{engine, module|bytes, extra?}
//                   render{id, engine, bytes, flags, subsong, speed?, bpm?, maxSeconds, ctl, files, name}
//                   probe{id, bytes} info{id, engine, bytes, flags, files, name} close
//   worker -> main: ready{} engineReady{engine} rendered{id, wav, frames, rate, info} probed{id, result}
//                   info{id, info} discovered{id, missing} failed{id, code, engineCode, engine?, message?}
// Codes: 10 engine/ABI, 20 engine not sent, 21 trap, 30 load failed, 31 operation failed.
// Plan 5 adds handlers.discover. Only `self` is referenced, so Node tests load the file with a shim.
(function (self) {
  'use strict';

  const RATE = 44100;
  const BLOCK = 4096;
  const modules = new Map(); // engine name -> {module, extra: Uint8Array|null, shared: Engine|null}
  let Abi = null;

  class Failure {
      constructor(code, engineCode) { this.code = code; this.engineCode = engineCode || 0; }
  }

  const post = (msg, transfer) => self.postMessage(msg, transfer || []);
  const u8 = (data) => (data instanceof Uint8Array ? data : data instanceof ArrayBuffer ? new Uint8Array(data)
      : new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  const clampInt = (v, lo, hi, dflt) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt; };

  function record(name) {
      const rec = modules.get(String(name || ''));
      if (!rec || !Abi) throw new Failure(20, 0);
      return rec;
  }

  // A fresh instance per request keeps renders byte-identical: the WASI shim's PRNG seed and the
  // engine heap start from the same state every time.
  function open(name) {
      const rec = record(name);
      const eng = Abi.instantiateSync(rec.module);
      const h = eng.create(RATE);
      if (rec.extra) eng.addFile(h, 'uade-players.bin', rec.extra);
      return { eng, h };
  }

  function loadInto(eng, h, d) {
      try {
          if (eng.name === 'uade') {
              eng.clearFiles(h);
              for (const f of d.files || []) eng.addFile(h, String(f.name || ''), u8(f.bytes));
              eng.setFilename(h, String(d.name || 'module'));
          }
          eng.load(h, u8(d.bytes), d.flags | 0);
      } catch (err) {
          if (err instanceof Abi.TkError) throw new Failure(30, err.code);
          throw err;
      }
  }

  function writeHeader(dv, frames) {
      const data = frames * 4;
      const tag = (o, s) => { for (let i = 0; i < 4; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
      tag(0, 'RIFF'); dv.setUint32(4, 36 + data, true); tag(8, 'WAVE'); tag(12, 'fmt ');
      dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 2, true); dv.setUint32(24, RATE, true);
      dv.setUint32(28, RATE * 4, true); dv.setUint16(32, 4, true); dv.setUint16(34, 16, true);
      tag(36, 'data'); dv.setUint32(40, data, true);
  }

  // Plays until the engine reports the end (LOOP=0 and MAX_SECONDS guarantee it); 16-bit stereo.
  function renderPcm(eng, h) {
      const blocks = [];
      let frames = 0;
      for (;;) {
          const r = eng.render(h, BLOCK);
          if (r.frames > 0) {
              const n = r.frames * 2;
              const block = new Uint8Array(n * 2);
              const dv = new DataView(block.buffer);
              const src = r.data;
              for (let i = 0; i < n; i++) {
                  const v = Math.round(src[i] * 32767);
                  dv.setInt16(i * 2, v > 32767 ? 32767 : v < -32768 ? -32768 : v, true);
              }
              blocks.push(block);
              frames += r.frames;
          }
          if (r.frames < BLOCK) break;
      }
      const wav = new Uint8Array(44 + frames * 4);
      writeHeader(new DataView(wav.buffer), frames);
      let off = 44;
      for (const b of blocks) { wav.set(b, off); off += b.length; }
      return { wav, frames };
  }

  function renderRequest(d) {
      const { eng, h } = open(d.engine);
      try {
          eng.setCtl(h, Abi.CTL.LOOP, 0);
          eng.setCtl(h, Abi.CTL.MAX_SECONDS, clampInt(d.maxSeconds, 1, 86400, 900));
          for (const pair of Array.isArray(d.ctl) ? d.ctl : []) eng.setCtl(h, pair[0], pair[1]);
          loadInto(eng, h, d);
          eng.selectSubsong(h, d.subsong | 0);
          if (d.speed && d.bpm) eng.setInitialTempo(h, d.speed, d.bpm);
          const info = Abi.readInfo(eng, h);
          eng.setPlaying(h, true);
          const out = renderPcm(eng, h);
          return { wav: out.wav, frames: out.frames, info };
      } finally {
          try { eng.destroy(h); } catch (_err) { /* the instance is dropped anyway */ }
      }
  }

  const handlers = {
      init(d) {
          try {
              self.importScripts(String(d.abiUrl || ''));
              Abi = self.SynthStudioTrackerAbi || null;
              if (!Abi) throw new Error('SynthStudioTrackerAbi missing');
              post({ type: 'ready' });
          } catch (_err) {
              post({ type: 'failed', id: null, code: 10, engineCode: 0 });
          }
      },
      engine(d) {
          const name = String(d.engine || '');
          try {
              if (!Abi) throw new Failure(20, 0);
              const module = d.module || new WebAssembly.Module(u8(d.bytes));
              const probe = Abi.instantiateSync(module);
              if (probe.name !== name) throw new Abi.TkError(Abi.ERR.ABI, 'engine ' + name);
              modules.set(name, { module, extra: d.extra ? u8(d.extra).slice() : null, shared: probe });
              post({ type: 'engineReady', engine: name });
          } catch (err) {
              modules.delete(name);
              post({ type: 'failed', id: null, code: 10, engineCode: err && typeof err.code === 'number' ? err.code : 0, engine: name });
          }
      },
      render(d) {
          const r = renderRequest(d);
          post({ type: 'rendered', id: d.id, wav: r.wav.buffer, frames: r.frames, rate: RATE, info: r.info }, [r.wav.buffer]);
      },
      probe(d) {
          const rec = record('openmpt');
          if (!rec.shared) rec.shared = Abi.instantiateSync(rec.module);
          post({ type: 'probed', id: d.id, result: rec.shared.probe(u8(d.bytes)) });
      },
      info(d) {
          const { eng, h } = open(d.engine);
          try {
              loadInto(eng, h, d);
              post({ type: 'info', id: d.id, info: Abi.readInfo(eng, h) });
          } finally {
              try { eng.destroy(h); } catch (_err) { /* the instance is dropped anyway */ }
          }
      },
      // Plan 5: load into a fresh UADE instance and report the companion files the player asked
      // for. A failed load still reports them (a TFMX song without smpl.* usually fails).
      discover(d) {
          const { eng, h } = open('uade');
          try {
              try { loadInto(eng, h, d); } catch (err) { if (!(err instanceof Failure)) throw err; }
              let text = '';
              try { text = eng.string(h, Abi.STR.MISSING_FILES); } catch (_err) { text = ''; }
              post({ type: 'discovered', id: d.id, missing: text ? text.split('\n') : [] });
          } finally {
              try { eng.destroy(h); } catch (_err) { /* the instance is dropped anyway */ }
          }
      },
      close() { self.close(); }
  };

  function fail(d, err) {
      const id = d.id === undefined ? null : d.id;
      if (err instanceof Failure) post({ type: 'failed', id, code: err.code, engineCode: err.engineCode });
      else if (Abi && err instanceof Abi.TkError) post({ type: 'failed', id, code: 31, engineCode: err.code });
      else {
          for (const rec of modules.values()) rec.shared = null;
          post({ type: 'failed', id, code: 21, engineCode: 0, message: String((err && err.message) || err) });
      }
  }

  self.SynthStudioTrackerWorker = { RATE, handlers, renderRequest };
  self.onmessage = (e) => {
      const d = e && e.data;
      if (!d || typeof d.type !== 'string' || !Object.prototype.hasOwnProperty.call(handlers, d.type)) return;
      try { handlers[d.type](d); } catch (err) { fail(d, err); }
  };
})(self);
