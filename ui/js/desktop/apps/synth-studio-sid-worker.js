// SPDX-License-Identifier: MIT
// Adapted from synth-studio-tracker-worker.js
// Synth Studio SID: classic render Worker (plan 0 contract d). Every request runs on a fresh engine
// instance and handle, then destroys them, so renders are byte-identical.
//   main -> worker: init{abiUrl} engine{engine, module|bytes, roms?}
//                   render{id, engine, bytes, name?, companion?, subtune, lengthMs, skipMs, ctl}
//                   info{id, engine, bytes, name?, companion?} export{id, bytes, format, ctl, playerAddr, zeroPage, playerOptions}
//                   songLength{id, bytes, subtune, ctl} close
//   worker -> main: ready{} engineReady{engine} rendered{id, wav, frames, rate, info} info{id, info}
//                   exported{id, bytes} songLength{id, ms} failed{id, code, engineCode, engine?, message?}
// Codes: 10 engine/ABI (export: goatexport never sent), 20 engine not sent, 21 trap, 30 load failed, 31 operation failed.
(function (self) {
  'use strict';

  const RATE = 44100;
  const modules = new Map(); // engine name -> {module, roms: {kernal, basic}|null}
  let Abi = null;

  class Failure {
      constructor(code, engineCode, message) { this.code = code; this.engineCode = engineCode || 0; this.message = message; }
  }

  const post = (msg, transfer) => self.postMessage(msg, transfer || []);
  const u8 = (data) => (data instanceof Uint8Array ? data : data instanceof ArrayBuffer ? new Uint8Array(data)
      : ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(0));
  const isSd = (err) => !!(Abi && err instanceof Abi.SdError);
  const errorText = (eng, h) => { try { return eng.string(h, Abi.STR.ERROR) || ''; } catch (_err) { return ''; } };
  const framesOf = (ms) => Math.floor((ms * 44100) / 1000);

  function open(name, missingCode) {
      const rec = modules.get(String(name || ''));
      if (!rec || !Abi) throw new Failure(missingCode || 20, 0);
      return { eng: Abi.instantiateSync(rec.module), rec };
  }

  function loadInto(eng, h, d) {
      try {
          if (eng.name === 'sidplay') eng.load(h, u8(d.bytes), { companion: d.companion ? u8(d.companion) : null, name: d.name ? String(d.name) : '' });
          else eng.loadSong(h, u8(d.bytes));
      } catch (err) {
          if (isSd(err)) throw new Failure(30, err.code, errorText(eng, h));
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

  // Render order from contract d, steps 1-8. `eng` is a fresh sidplay or goat Engine.
  function renderRequest(eng, req, roms) {
      const lengthMs = Number(req.lengthMs), skipMs = Number(req.skipMs) || 0;
      if (!Number.isInteger(lengthMs) || lengthMs < 1 || lengthMs > 900000 || !Number.isInteger(skipMs) || skipMs < 0 || skipMs >= lengthMs) {
          throw new Abi.SdError(Abi.ERR.RANGE, 'render length');
      }
      const h = eng.create(RATE);
      try {
          if (eng.name === 'sidplay') eng.setRoms(h, roms && roms.kernal ? roms.kernal : null, roms && roms.basic ? roms.basic : null);
          eng.setCtls(h, Array.isArray(req.ctl) ? req.ctl : []);
          loadInto(eng, h, req);
          const subtune = req.subtune | 0;
          eng.selectSubtune(h, subtune);
          eng.setCtl(h, Abi.CTL.LENGTH_MS, lengthMs);
          if (eng.name === 'sidplay') eng.setPlaying(h, true); else eng.playSong(h, subtune, -1, 0);
          const info = Abi.readInfo(eng, h);
          let skip = framesOf(skipMs);
          while (skip > 0) { const n = Math.min(skip, Abi.MAX_FRAMES); eng.render(h, n); skip -= n; }
          const frames = framesOf(lengthMs) - framesOf(skipMs);
          const wav = new Uint8Array(44 + frames * 4);
          const dv = new DataView(wav.buffer);
          writeHeader(dv, frames);
          let off = 44;
          for (let left = frames; left > 0;) {
              const n = Math.min(left, Abi.MAX_FRAMES);
              const out = eng.render(h, n).out;
              for (let i = 0; i < n * 2; i++) {
                  const v = Math.round(out[i] * 32767);
                  dv.setInt16(off, v > 32767 ? 32767 : v < -32768 ? -32768 : v, true);
                  off += 2;
              }
              left -= n;
          }
          return { wav, frames, info };
      } finally {
          try { eng.destroy(h); } catch (_err) { /* the instance is dropped anyway */ }
      }
  }

  const exportCtl = (list) => (Array.isArray(list) ? list : []).filter((p) => p && (p[0] === Abi.CTL.MODEL || p[0] === Abi.CTL.CLOCK || p[0] >= Abi.CTL.GT_MULTIPLIER));

  // `eng` is a fresh goatexport Engine (licence decision L1).
  function exportRequest(eng, req) {
      const h = eng.create(RATE);
      try {
          eng.setCtls(h, exportCtl(req.ctl));
          eng.loadSong(h, u8(req.bytes));
          const format = req.format === 'prg' ? Abi.GT_FORMAT.prg : Abi.GT_FORMAT.sid;
          return eng.exportSong(h, format, { playerAddr: req.playerAddr == null ? 0x1000 : req.playerAddr | 0, zeroPage: req.zeroPage == null ? 0xFC : req.zeroPage | 0, options: req.playerOptions | 0 });
      } finally {
          try { eng.destroy(h); } catch (_err) { /* the instance is dropped anyway */ }
      }
  }

  // `eng` is a fresh goat Engine; pass_ms changes engine state, so it never shares an instance.
  function songLengthRequest(eng, req) {
      const h = eng.create(RATE);
      try {
          eng.setCtls(h, Array.isArray(req.ctl) ? req.ctl : []);
          loadInto(eng, h, req);
          return eng.passMs(h, req.subtune | 0);
      } finally {
          try { eng.destroy(h); } catch (_err) { /* the instance is dropped anyway */ }
      }
  }

  const handlers = {
      init(d) {
          try {
              self.importScripts(String(d.abiUrl || ''));
              Abi = self.SynthStudioSidAbi || null;
              if (!Abi) throw new Error('SynthStudioSidAbi missing');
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
              if (Abi.instantiateSync(module).name !== name) throw new Abi.SdError(Abi.ERR.ABI, 'engine ' + name);
              const roms = d.roms ? { kernal: d.roms.kernal ? u8(d.roms.kernal).slice() : null, basic: d.roms.basic ? u8(d.roms.basic).slice() : null } : null;
              modules.set(name, { module, roms });
              post({ type: 'engineReady', engine: name });
          } catch (err) {
              modules.delete(name);
              post({ type: 'failed', id: null, code: 10, engineCode: err && typeof err.code === 'number' ? err.code : 0, engine: name });
          }
      },
      render(d) {
          const { eng, rec } = open(d.engine);
          if (eng.name === 'goatexport') throw new Abi.SdError(Abi.ERR.NO_EXPORT, 'render');
          const r = renderRequest(eng, d, rec.roms);
          post({ type: 'rendered', id: d.id, wav: r.wav.buffer, frames: r.frames, rate: RATE, info: r.info }, [r.wav.buffer]);
      },
      info(d) {
          const { eng, rec } = open(d.engine);
          const h = eng.create(RATE);
          try {
              if (eng.name === 'sidplay') eng.setRoms(h, rec.roms && rec.roms.kernal ? rec.roms.kernal : null, rec.roms && rec.roms.basic ? rec.roms.basic : null);
              loadInto(eng, h, d);
              post({ type: 'info', id: d.id, info: Abi.readInfo(eng, h) });
          } finally {
              try { eng.destroy(h); } catch (_err) { /* the instance is dropped anyway */ }
          }
      },
      export(d) {
          const { eng } = open('goatexport', 10);
          let bytes;
          try { bytes = exportRequest(eng, d); } catch (err) {
              throw new Failure(31, Abi.ERR.EXPORT, String((err && err.message) || err));
          }
          const buf = u8(bytes).slice().buffer;
          post({ type: 'exported', id: d.id, bytes: buf }, [buf]);
      },
      songLength(d) {
          const { eng } = open('goat');
          post({ type: 'songLength', id: d.id, ms: songLengthRequest(eng, d) });
      },
      close() { self.close(); }
  };

  function fail(d, err) {
      const id = d.id === undefined ? null : d.id;
      if (err instanceof Failure) {
          const msg = { type: 'failed', id, code: err.code, engineCode: err.engineCode };
          if (err.message) msg.message = err.message;
          post(msg);
      } else if (isSd(err)) post({ type: 'failed', id, code: 31, engineCode: err.code });
      else post({ type: 'failed', id, code: 21, engineCode: 0, message: String((err && err.message) || err) });
  }

  self.SynthStudioSidWorker = { RATE, handlers, renderRequest, exportRequest, songLengthRequest };
  self.onmessage = (e) => {
      const d = e && e.data;
      if (!d || typeof d.type !== 'string' || !Object.prototype.hasOwnProperty.call(handlers, d.type)) return;
      if (d.type !== 'init' && !Abi) { fail(d, new Failure(d.type === 'export' ? 10 : 20, 0)); return; }
      try { handlers[d.type](d); } catch (err) { fail(d, err); }
  };
})(self);
