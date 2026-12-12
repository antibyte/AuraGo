// The same bank plays BASIC notes, MIDI channel messages and sequenced SMF events.
(function (R) {
  'use strict';
  const patches = 'sine triangle saw square noise piano epiano organ pluck bell mallet bass lead brass strings pad choir flute glass kick snare hat clap tom cymbal'.split(' ');
  const effects = 'reverb delay chorus flanger phaser tremolo autopan drive crush ring lowpass highpass'.split(' ');
  const filters = ['off', 'lowpass', 'highpass', 'bandpass', 'notch', 'allpass'];
  const families = 'piano mallet organ pluck bass strings pad brass lead flute lead pad glass pluck tom noise'.split(' ');
  const within = (value, min, max) => value >= min && value <= max;
  const key = name => name.trim().toLowerCase();

  function percussion(n) {
    if (n <= 36) return ['kick', 34];
    if (n === 38 || n === 40) return ['snare', 52];
    if (n === 39) return ['clap', 64];
    if (n === 42 || n === 44) return ['hat', 82];
    if ([46, 49, 51, 52, 53, 55, 57, 59].includes(n)) return ['cymbal', 87];
    return ['tom', 39 + (n - 37) % 18];
  }

  function bank(ctx, output, pitch = 1) {
    const dsp = R.synthDSP, voices = new Set(), channels = new Map();
    function channel(id) {
      if (!channels.has(id)) {
        const input = ctx.createGain(), pan = ctx.createStereoPanner();
        input.connect(pan).connect(output);
        channels.set(id, { input, pan, rack: dsp.rack(ctx, input, pan), patch: dsp.patch('piano'),
          volume: 1, expression: 1, sustain: false, bend: 0 });
      }
      return channels.get(id);
    }
    function note(id, n, ms, velocity, pan, time, midi = false) {
      if (!velocity) return;
      if (voices.size >= 48) voices.values().next().value.node.stop();
      const c = channel(id);
      const drum = midi && id === 10 ? percussion(n) : null;
      const patch = drum ? dsp.patch(drum[0]) : c.patch;
      const v = { id, n, released: Infinity, pedal: false, midi };
      v.node = dsp.instrument(ctx, c.input, patch, (drum ? drum[1] : n) + 12 * Math.log2(pitch),
        velocity, pan, time, () => voices.delete(v));
      voices.add(v);
      if (c.bend) v.node.bend(c.bend, time);
      if (ms || v.node.drum) release(v, time + (ms || Math.max(50, patch.envelope[1])) / 1000);
    }
    function release(v, time) {
      if (v.released <= time) return;
      v.released = time;
      v.node.release(time);
    }
    function stop(id, n, time) {
      for (const v of voices) {
        if ((id && v.id !== id) || (n !== -1 && v.n !== n)) continue;
        if (time < v.node.when) v.node.stop();
        else release(v, time);
      }
    }
    function message(status, a, b, time) {
      const id = (status & 15) + 1, action = status >> 4;
      const c = channel(id);
      if (action === 9 && b) note(id, a, 0, b / 127, 0, time, true);
      else if (action === 8 || action === 9) {
        for (const v of voices) {
          if (v.id !== id || !v.midi || v.n !== a || v.pedal || v.node.drum || v.released !== Infinity) continue;
          if (c.sustain) v.pedal = true;
          else release(v, time);
          break;
        }
      } else if (action === 12) {
        c.patch = dsp.patch(a >= 4 && a <= 6 ? 'epiano' : families[a >> 3]);
      } else if (action === 14) {
        c.bend = ((a + 128 * b) - 8192) * 200 / 8192;
        for (const v of voices) if (v.id === id) v.node.bend(c.bend, time);
      } else if (action === 11) {
        if (a === 7 || a === 11) {
          if (a === 7) c.volume = b / 127;
          else c.expression = b / 127;
          c.input.gain.setTargetAtTime(c.volume * c.expression, time, 0.004);
        } else if (a === 10) c.pan.pan.setValueAtTime((b - 64) / 64, time);
        else if (a === 64) {
          c.sustain = b >= 64;
          if (!c.sustain) for (const v of voices) if (v.id === id && v.pedal) release(v, time);
        } else if (a === 120 || a === 123) stop(id, -1, time);
        else if (a === 121) {
          message(status, 64, 0, time);
          message(status, 11, 127, time);
          message(status + 48, 0, 64, time);
        }
      }
    }
    return {
      channel, note, stop, message,
      finish() {
        for (const v of voices) if (v.released === Infinity) release(v, ctx.currentTime);
      },
      dispose() {
        for (const v of voices) v.node.stop();
        for (const c of channels.values()) {
          c.rack.reset();
          c.input.disconnect();
          c.pan.disconnect();
        }
        channels.clear();
      },
    };
  }
  R.synthBank = bank;

  R.modules.synth = function (host, opts) {
    host.imports.wb_synth = {};
    const def = (name, sig, fn) => R.defineImport(host, 'wb_synth', name, sig, fn);
    const valid = id => within(id, 1, 16);
    const ms = v => within(v, 0, 10000);
    const unit = v => within(v, 0, 1);
    let live, main, ctx;
    function run(ok, action) {
      if (!ok) return 5;
      const dev = opts.audioDevice;
      if (!dev) return 0;
      if (!live) {
        const graph = dev.graph();
        ctx = graph.ctx;
        live = bank(ctx, graph.bus);
        main = R.synthDSP.rack(ctx, graph.bus, graph.master);
        dev.session({
          finish: live.finish,
          dispose() { live.dispose(); main.reset(); },
        });
      }
      action();
      return 0;
    }
    def('synth_patch', 'is', (id, name) => run(valid(id) && patches.includes(key(name)), () => {
      live.channel(id).patch = R.synthDSP.patch(key(name));
    }));
    def('synth_envelope', 'iiidi', (id, a, d, s, r) => run(valid(id) && ms(a) && ms(d) && unit(s) && ms(r), () => {
      live.channel(id).patch.envelope = [a, d, s, r];
    }));
    def('synth_filter', 'isdd', (id, name, hz, q) => run(valid(id) && filters.includes(key(name)) &&
      within(hz, 20, 20000) && within(q, 0.01, 30), () => {
      live.channel(id).patch.filter = [key(name), hz, q];
    }));
    def('synth_effect', 'isdd', (id, name, amount, rate) => run(within(id, 0, 16) &&
      effects.includes(key(name)) && unit(amount) && within(rate, 0, 20000), () => {
      (id ? live.channel(id).rack : main).set(key(name), amount, rate);
    }));
    def('synth_note', 'ididdi', (id, n, length, velocity, pan, delay) => run(valid(id) && within(n, 0, 127) &&
      within(length, 0, 60000) && unit(velocity) && within(pan, -1, 1) && ms(delay), () => {
      host.snd.wake();
      live.note(id, n, length, velocity, pan, ctx.currentTime + delay / 1000);
    }));
    def('synth_stop', 'id', (id, n) => run(within(id, 0, 16) && (n === -1 || within(n, 0, 127)), () => {
      live.stop(id, n, ctx.currentTime);
    }));
    def('midi_message', 'iii', (status, a, b) => run(within(status, 128, 239) && within(a, 0, 127) && within(b, 0, 127), () => {
      host.snd.wake();
      live.message(status, a, b, ctx.currentTime);
    }));
  };
})(globalThis.WasBasRuntime);
