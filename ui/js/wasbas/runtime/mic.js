// The microphone (plan S1-T10, rows wb_mic.*). The parent owns the device and sends 16 kHz mono blocks through
// host.micDev.push; this file keeps a 30 s ring, serves records, marks and samples, and finds utterances.
(function (R) {
  'use strict';
  const RING = 480000;
  const FRAME = 320;
  const MAX_PENDING = 4;
  R.modules.mic = function (host, opts) {
    host.imports.wb_mic = {};
    const def = (name, sig, fn) => R.defineImport(host, 'wb_mic', name, sig, fn);
    const ring = new Float32Array(RING);
    let total = 0;
    let state = 'off';
    let mark = -1;
    let waiters = [];
    let records = [];
    const utterances = [];
    // VAD state.
    let vadPos = 0;
    let floor = 0;
    let haveFloor = false;
    let talking = false;
    let voicedRun = 0;
    let unvoicedRun = 0;
    let utStart = 0;
    let lastVoiced = 0;

    host.awaiters = host.awaiters || {};

    // copy returns the samples [from, to) of the ring; positions older than the ring are clamped.
    function copy(from, to) {
      from = Math.max(from, total - RING, 0);
      to = Math.min(to, total);
      const n = Math.max(0, to - from);
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) out[i] = ring[(from + i) % RING];
      return out;
    }
    function post(msg) {
      const send = opts && typeof opts.device === 'function' ? opts.device : host.device;
      if (typeof send === 'function') send(msg);
    }
    function answer(done, value) {
      host.result.i32 = value;
      done(value);
    }
    function emit(from, to) {
      const pcm = copy(from, to);
      if (!pcm.length) return;
      utterances.push(pcm);
      if (utterances.length > MAX_PENDING) utterances.shift();
    }
    function frame(fs) {
      let sum = 0;
      for (let i = 0; i < FRAME; i++) {
        const v = ring[(fs + i) % RING];
        sum += v * v;
      }
      const r = Math.sqrt(sum / FRAME);
      if (!haveFloor) {
        haveFloor = true;
        floor = Math.max(r, 0.002);
      }
      if (r < floor) floor = r;
      else floor += (r - floor) * 0.002;
      floor = Math.max(floor, 0.002);
      const voiced = r > Math.max(3 * floor, 0.01);
      const end = fs + FRAME;
      if (!talking) {
        voicedRun = voiced ? voicedRun + 1 : 0;
        if (voicedRun >= 5) {
          talking = true;
          voicedRun = 0;
          unvoicedRun = 0;
          utStart = Math.max(fs - 4 * FRAME - 3200, total - RING, 0);
          lastVoiced = end;
        }
        return;
      }
      if (voiced) {
        lastVoiced = end;
        unvoicedRun = 0;
      } else {
        unvoicedRun++;
      }
      if (unvoicedRun >= 30) {
        emit(utStart, Math.min(lastVoiced + 1600, total));
        talking = false;
        voicedRun = 0;
      } else if (end - utStart >= 240000) {
        emit(utStart, end);
        utStart = end;
      }
    }
    function resetVad() {
      vadPos = total;
      talking = false;
      voicedRun = 0;
      unvoicedRun = 0;
    }
    function checkRecords() {
      if (!records.length) return;
      const left = [];
      for (const rec of records) {
        if (total >= rec.start + rec.count) answer(rec.done, clipOf(copy(rec.start, rec.start + rec.count)));
        else left.push(rec);
      }
      records = left;
    }
    function clipOf(pcm) {
      return pcm.length && host.snd ? host.snd.clip(pcm) : 0;
    }

    host.micDev = {
      push(samples) {
        if (state !== 'on' || !samples || !samples.length) return;
        const n = samples.length;
        for (let i = 0; i < n; i++) ring[(total + i) % RING] = samples[i];
        total += n;
        checkRecords();
        while (vadPos + FRAME <= total) {
          frame(vadPos);
          vadPos += FRAME;
        }
      },
      state(s) {
        const wasOn = state === 'on';
        state = s === 'on' || s === 'denied' || s === 'unavailable' ? s : 'off';
        if (state === 'on') {
          if (!wasOn) resetVad();
        } else {
          const list = waiters;
          waiters = [];
          for (const done of list) answer(done, 0);
          const recs = records;
          records = [];
          for (const rec of recs) answer(rec.done, clipOf(copy(rec.start, total)));
          if (wasOn) resetVad();
        }
        if (state === 'on') {
          const list = waiters;
          waiters = [];
          for (const done of list) answer(done, -1);
        }
      },
    };

    host.awaiters.mic = function (request, done) {
      if (request.op === 'request') {
        if (state === 'on') return answer(done, -1);
        if (state === 'denied' || state === 'unavailable') return answer(done, 0);
        waiters.push(done);
        if (state !== 'pending') {
          state = 'pending';
          post({ type: 'wb:device-request', kind: 'mic' });
        }
        return;
      }
      if (request.op === 'record') {
        if (state !== 'on') return answer(done, 0);
        records.push({ start: total, count: request.count, done });
        return;
      }
      answer(done, 0);
    };
    host.performers.mic = function () {
      host.result.i32 = 0;
    };

    def('request', '', function () {
      host.pending = { kind: 'mic', op: 'request' };
      return 1;
    });
    def('state', '', () => (state === 'on' ? -1 : 0));
    def('off', '', function () {
      post({ type: 'wb:device-release', kind: 'mic' });
      host.micDev.state('off');
    });
    def('record', 'dt', function (seconds, stmt) {
      if (!Number.isFinite(seconds) || seconds < 0.1 || seconds > 30) throw new R.WasBasRuntimeError(5, stmt);
      host.pending = { kind: 'mic', op: 'record', count: Math.round(seconds * 16000), stmt };
      return 1;
    });
    def('start', '', function () {
      mark = total;
    });
    def('stop', '', function () {
      if (mark < 0) return 0;
      const from = mark;
      mark = -1;
      return clipOf(copy(Math.max(from, total - RING), total));
    });
    def('utterance', '', function () {
      const pcm = utterances.shift();
      return pcm ? clipOf(pcm) : 0;
    });
    def('samples', 'it', function (count, stmt) {
      if (!(count >= 1 && count <= 16000)) throw new R.WasBasRuntimeError(5, stmt);
      const out = new Float32Array(count);
      const tail = copy(total - count, total);
      out.set(tail, count - tail.length);
      return host.writeStr(R.blob.samples(out));
    });
  };
})(globalThis.WasBasRuntime);
