// Recorded ambience: one looping bed per world, loaded on demand and released with the world.
// A bed that cannot be loaded stays silent; the synthesized ambience then plays alone.
const FADE_IN = 1.5;
const MAX_BED_BYTES = 512 * 1024;

export function createBeds(engine) {
  let path = null;
  let loading = null;
  let playing = null;
  let request = 0;

  function fadeOut(seconds) {
    const entry = playing;
    const ctx = engine.context();
    playing = null;
    if (!entry || !ctx) return;
    try {
      const now = ctx.currentTime;
      const param = entry.level.gain;
      const value = param.value; // read before cancelling, so a half-finished fade-in does not jump
      param.cancelScheduledValues(now);
      param.setValueAtTime(value, now);
      param.linearRampToValueAtTime(0, now + seconds);
      entry.source.stop(now + seconds + 0.05);
    } catch (_) {}
  }

  function play(buffer, gain) {
    const ctx = engine.context();
    const out = engine.bus('bed');
    if (!ctx || !out) return false;
    try {
      const now = ctx.currentTime;
      const source = ctx.createBufferSource();
      const level = ctx.createGain();
      source.buffer = buffer;
      source.loop = true;
      level.gain.setValueAtTime(0, now);
      level.gain.linearRampToValueAtTime(gain, now + FADE_IN);
      source.connect(level);
      level.connect(out);
      source.onended = () => { source.disconnect(); level.disconnect(); };
      source.start(now);
      playing = { source, level };
      return true;
    } catch (_) {
      return false;
    }
  }

  // `onLive` runs once the recorded bed is audible.
  function start(file, gain, onLive) {
    if (!file) return;
    if (file !== path) {
      path = file;
      loading = null;
    }
    const token = ++request;
    if (!loading) {
      const attempt = engine.fetchBuffer(file, MAX_BED_BYTES);
      loading = attempt;
      // Forget a failure, so the next start of this world tries again.
      attempt.catch(() => { if (loading === attempt) loading = null; });
    }
    loading.then(buffer => {
      if (token !== request || playing || !play(buffer, gain)) return;
      onLive?.();
    }, () => {});
  }

  // Keeps the decoded buffer: pause and effects volume 0 come back to the same world.
  function stop(fade = 0.6) {
    request++;
    fadeOut(fade);
  }

  function release(fade = 0.6) {
    stop(fade);
    path = null;
    loading = null;
  }

  return { start, stop, release };
}
