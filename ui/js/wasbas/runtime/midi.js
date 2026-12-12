// Bounded SMF parser. Resolve tempo after merging tracks, preserving file order
// at identical ticks. No SysEx, device access or execution of embedded text.
(function (R) {
  'use strict';
  function parse(bytes) {
    const data = new Uint8Array(bytes);
    let at = 0, end = data.length, last = 0, count = 0;
    const events = [];
    function check(ok) { if (!ok) throw new Error('Invalid or oversized MIDI file'); }
    function byte() { check(at < end); return data[at++]; }
    function uint(n) {
      let x = 0;
      while (n--) x = x * 256 + byte();
      return x;
    }
    function vlq() {
      let n = 0;
      for (let i = 0; i < 4; i++) {
        const b = byte();
        n = n * 128 + (b & 127);
        if (!(b & 128)) return n;
      }
      check(false);
    }
    check(data.length <= 8 * 1024 * 1024 && uint(4) === 0x4d546864);
    const header = uint(4), format = uint(2), tracks = uint(2), division = uint(2);
    check(header >= 6 && header + 8 <= end && format <= 1 && tracks >= 1 && tracks <= 256 &&
      (format === 1 || tracks === 1) && division > 0);
    const fps = 256 - (division >> 8);
    const frameRate = (fps === 29 ? 30000 / 1001 : fps) * (division & 255);
    const smpte = (division & 32768) !== 0;
    if (smpte) check([24, 25, 29, 30].includes(fps) && frameRate > 0);
    at = header + 8;
    for (let track = 0; track < tracks; track++) {
      end = data.length;
      check(uint(4) === 0x4d54726b);
      const size = uint(4);
      end = at + size;
      check(end <= data.length);
      let tick = 0, running = 0;
      while (at < end) {
        check(++count <= 200000);
        tick += vlq();
        let status = byte();
        if (status < 128) {
          check(running !== 0);
          status = running;
          at--;
        }
        if (status >= 240) {
          running = 0;
          check(status === 255 || status === 240 || status === 247);
          const type = status === 255 ? byte() : -1;
          const len = vlq();
          check(at + len <= end);
          if (type === 81) {
            check(len === 3);
            const tempo = uint(3);
            check(tempo > 0);
            events.push({ tick, tempo });
          } else at += len;
          if (type === 47) { check(len === 0); at = end; }
        } else {
          running = status;
          const a = byte(), b = (status & 224) === 192 ? 0 : byte();
          check(a < 128 && b < 128);
          events.push({ tick, status, a, b });
        }
      }
      last = Math.max(last, tick);
    }
    let previous = 0, seconds = 0, tempo = 500000;
    function advance(tick) {
      seconds += (tick - previous) * (smpte ? 1 / frameRate : tempo / (1000000 * division));
      previous = tick;
    }
    const notes = [];
    for (const e of events.sort((a, b) => a.tick - b.tick)) {
      advance(e.tick);
      if (e.tempo) tempo = e.tempo;
      else {
        e.time = seconds;
        // Bound both per-pump work and node allocation on pathological input.
        if (notes.length >= 512) check(seconds - notes[notes.length - 512].time >= 0.1);
        notes.push(e);
      }
    }
    advance(last);
    check(notes.length && seconds > 0 && seconds <= 7200);
    return { events: notes, duration: seconds };
  }

  // Clock look-ahead keeps event timestamps independent of Flip and Sleep.
  function player(ctx, song) {
    const output = ctx.createGain();
    let bank, timer, start, cursor = 0, stopped = false;
    const source = {
      playbackRate: { value: 1 }, loop: false,
      connect: dest => output.connect(dest),
      disconnect() { output.disconnect(); },
      start() {
        start = ctx.currentTime;
        bank = R.synthBank(ctx, output, source.playbackRate.value);
        pump();
      },
      stop() {
        if (stopped) return;
        stopped = true;
        clearTimeout(timer);
        bank?.dispose();
      },
    };
    function pump() {
      if (stopped) return;
      const now = ctx.currentTime, rate = source.playbackRate.value;
      const end = start + song.duration / rate;
      if (now >= end) {
        if (!source.loop) {
          if (now >= end + 0.5) {
            source.stop();
            source.onended();
            return;
          }
          bank.finish();
        } else {
          bank.dispose();
          bank = R.synthBank(ctx, output, rate);
          start = end + Math.floor((now - end) * rate / song.duration) * song.duration / rate;
          cursor = 0;
        }
      }
      let budget = 1024;
      while (cursor < song.events.length && --budget) {
        const e = song.events[cursor];
        const when = start + e.time / rate;
        if (when > now + 0.14) break;
        // Do not burst a backlog of stale note-ons after tab throttling.
        if (when >= now - 0.25 || (e.status >> 4) !== 9 || !e.b)
          bank.message(e.status, e.a, e.b, Math.max(now, when));
        cursor++;
      }
      timer = setTimeout(pump, 25);
    }
    return source;
  }
  R.parseMidi = parse;
  R.modules.midi = function (host) {
    host.imports.wb_midi = {};
    const def = (name, sig, fn) => R.defineImport(host, 'wb_midi', name, sig, fn);
    def('load_midi', 'st', host.snd.loader('midi', bytes => {
      const song = parse(bytes);
      return { duration: song.duration, source: ctx => player(ctx, song) };
    }));
  };
})(globalThis.WasBasRuntime);
