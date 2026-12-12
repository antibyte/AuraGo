// Run the repository's existing libopenmpt engine inside the opaque player.
// Render a short window of stereo PCM, keeping the state at each block for
// BASIC visuals. Even long pieces never need a song-sized decoded buffer.
(function (R) {
  'use strict';
  let engine;
  function open(tk, bytes, rate) {
    const handle = tk.create(rate);
    try {
      tk.load(handle, bytes, SynthStudioTrackerAbi.LOAD.PLAYER);
      return handle;
    } catch (e) {
      tk.destroy(handle);
      throw e;
    }
  }
  async function decode(bytes) {
    if (bytes.byteLength < 600 || bytes.byteLength > 16 * 1024 * 1024) throw new Error('MOD size');
    if (!engine) engine = await SynthStudioTrackerAbi.instantiate(Uint8Array.from(atob(WasBasOpenMPT), c => c.charCodeAt(0)));
    const tk = engine, handle = open(tk, bytes, 44100);
    try {
      const duration = tk.duration(handle);
      if (tk.string(handle, SynthStudioTrackerAbi.STR.TYPE) !== 'mod' || !(duration > 0 && duration <= 7200))
        throw new Error('Expected a playable MOD');
      return { duration, source: ctx => player(ctx, tk, bytes) };
    } finally { tk.destroy(handle); }
  }
  function player(ctx, tk, bytes) {
    const rate = 44100, chunks = new Set(), output = ctx.createGain();
    let handle = open(tk, bytes, rate);
    let next, timer, ended = false;
    const source = {
      playbackRate: { value: 1 }, loop: false,
      connect: dest => output.connect(dest),
      disconnect() { output.disconnect(); },
      start() {
        next = ctx.currentTime;
        tk.setCtl(handle, SynthStudioTrackerAbi.CTL.LOOP, source.loop ? 1 : 0);
        tk.setPlaying(handle, true);
        pump();
      },
      state() {
        let state;
        for (const block of chunks) {
          if (block.start > ctx.currentTime) break;
          state = block.state;
        }
        return state;
      },
      stop() {
        clearTimeout(timer);
        if (handle) tk.destroy(handle);
        handle = 0;
        for (const block of chunks) {
          block.source.onended = null;
          block.source.stop();
          block.source.disconnect();
        }
        chunks.clear();
      },
    };
    function pump() {
      if (!handle) return;
      const speed = source.playbackRate.value;
      next = Math.max(next, ctx.currentTime);
      while (!ended && next < ctx.currentTime + 0.25 && chunks.size < 64) {
        const state = tk.state(handle);
        const { frames, data } = tk.render(handle, 1024);
        ended = frames < 1024;
        if (!frames) break;
        const buffer = ctx.createBuffer(2, frames, rate);
        const left = buffer.getChannelData(0), right = buffer.getChannelData(1);
        for (let i = 0; i < frames; i++) {
          left[i] = data[2 * i];
          right[i] = data[2 * i + 1];
        }
        const node = ctx.createBufferSource();
        const block = { source: node, state, start: next };
        chunks.add(block);
        node.buffer = buffer;
        node.playbackRate.value = speed;
        node.connect(output);
        node.onended = function () {
          chunks.delete(block);
          node.disconnect();
          if (ended && !chunks.size) finish();
        };
        node.start(next);
        next += frames / (speed * rate);
      }
      if (!ended) timer = setTimeout(pump, 45);
      else if (!chunks.size) finish();
    }
    function finish() {
      source.stop();
      source.onended();
    }
    return source;
  }
  R.decodeMod = decode;
  R.modules.mod = function (host, opts) {
    host.imports.wb_mod = {};
    const def = (name, sig, fn) => R.defineImport(host, 'wb_mod', name, sig, fn);
    const state = id => opts.audioDevice?.voice(id)?.src.state?.();
    def('load_mod', 'st', host.snd.loader('mod', decode));
    def('mod_row', 'i', id => state(id)?.row ?? -1);
    def('mod_order', 'i', id => state(id)?.order ?? -1);
  };
})(globalThis.WasBasRuntime);
