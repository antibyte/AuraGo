// Sounds of single things at a place in the world: the booth door, a chest, a camp fire, the games hall.
//
// createPlaceSound(context, {out, send, load, random}) ->
//   {setActive(on), play(kind, x, y, z, level) -> handled, update(ear), stats(), dispose()}
//   Positions are world metres. A one-shot kind plays once; '<loop>-loop' sets the level (0..1) of a loop at that place
//   and keeps it until the level is 0. Files load on first use (a loop once the ear comes near it).
import { bearingPan } from './sysworld-zones.js';
import { airCutoff } from './sysworld-island-sound.js';

// gain at arm's length, and the distance in metres at which the sound is gone
export const SHOTS = Object.freeze({
  'booth-door': [.5, 45], 'phone-lift': [.5, 14], 'phone-hang': [.55, 14], coin: [.42, 26], chest: [.62, 60],
  windchimes: [.3, 70], message: [.42, 30],
});
export const LOOPS = Object.freeze({ fire: [1.5, 45], 'arcade-room': [1.15, 34] });
const PATIENCE = .6, MAX_SHOTS = 6;
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
// Full up to 1.5 m, then towards zero at the reach.
export function reachGain(distance, reach) {
  const near = 1.5, fade = clamp01((reach - distance) / (reach - near));
  return distance <= near ? 1 : fade * fade * (near / (near + (distance - near) * .35));
}

export function createPlaceSound(context, { out, send, load, random = Math.random }) {
  const buffers = new Map(), loops = new Map(), live = new Set(), ear = { x: 0, y: 2.4, z: 0, fx: 0, fz: -1 };
  let active = false, disposed = false, shots = 0, failed = 0;

  function fetchBuffer(id) {
    if (!buffers.has(id)) buffers.set(id, Promise.resolve(load(id + '.ogg')).then(data => context.decodeAudioData(data))
      .then(buffer => buffer?.duration > 0 ? buffer : null).catch(() => { failed++; return null; }));
    return buffers.get(id);
  }
  const distanceTo = p => Math.hypot(p.x - ear.x, p.y - ear.y, p.z - ear.z);
  // No hard side for a thing one stands beside.
  const sideOf = (p, distance) => .85 * clamp01(distance / 3) * bearingPan(p.x - ear.x, p.z - ear.z, ear.fx, ear.fz);

  function voice(buffer, loop) {
    const source = context.createBufferSource(), tone = context.createBiquadFilter(), amp = context.createGain(),
      pan = context.createStereoPanner(), wet = context.createGain();
    source.buffer = buffer; source.loop = loop; tone.type = 'lowpass'; amp.gain.value = 0; wet.gain.value = loop ? .1 : .22;
    source.connect(tone).connect(amp).connect(pan).connect(out); pan.connect(wet).connect(send);
    const v = { source, tone, amp, pan, nodes: [source, tone, amp, pan, wet] };
    live.add(v);
    source.onended = () => { if (live.delete(v)) { if (!loop) shots--; for (const n of v.nodes) n.disconnect(); } };
    return v;
  }
  async function shot(kind, place) {
    const asked = context.currentTime, [gain, reach] = SHOTS[kind];
    if (distanceTo(place) >= reach) return;
    const buffer = await fetchBuffer(kind);
    if (!buffer || disposed || !active || shots >= MAX_SHOTS || context.currentTime - asked > PATIENCE) return;
    const distance = distanceTo(place), v = voice(buffer, false);
    shots++;
    v.source.playbackRate.value = .97 + .06 * random();
    v.tone.frequency.value = airCutoff(distance * 3);
    v.amp.gain.value = gain * reachGain(distance, reach);
    v.pan.pan.value = sideOf(place, distance);
    v.source.start();
  }
  function end(entry) {
    const v = entry.voice;
    if (!v) return;
    entry.voice = null;
    v.amp.gain.setTargetAtTime(0, context.currentTime, .15);
    try { v.source.stop(context.currentTime + .9); } catch (_) { /* never started */ }
  }
  function loopAt(id, place, level) {
    let entry = loops.get(id);
    if (!entry) loops.set(id, entry = { id, place: null, level: 0, voice: null, waiting: false });
    entry.place = place; entry.level = Number.isFinite(level) ? clamp01(level) : 1;
  }
  function follow(entry) {
    const [gain, reach] = LOOPS[entry.id], distance = distanceTo(entry.place), loudness = entry.level * reachGain(distance, reach);
    if (!active || loudness < .004) { end(entry); return; }
    if (!entry.voice) {
      if (entry.waiting) return;
      entry.waiting = true;
      void fetchBuffer(entry.id).then(buffer => {
        entry.waiting = false;
        if (!buffer || disposed || !active || entry.voice) return;
        entry.voice = voice(buffer, true); entry.voice.source.start(0, random() * buffer.duration);
      });
      return;
    }
    const now = context.currentTime, v = entry.voice;
    v.amp.gain.setTargetAtTime(gain * loudness, now, .12);
    v.tone.frequency.setTargetAtTime(airCutoff(distance * 3), now, .2);
    v.pan.pan.setTargetAtTime(sideOf(entry.place, distance), now, .08);
  }
  return {
    setActive(value) { active = !!value && !disposed; if (!active) for (const entry of loops.values()) end(entry); },
    play(kind, x, y, z, level) {
      const id = String(kind), base = id.endsWith('-loop') ? id.slice(0, -5) : '';
      if (Object.hasOwn(LOOPS, base)) { if ([x, y, z].every(Number.isFinite)) loopAt(base, { x, y, z }, level); return true; }
      if (!Object.hasOwn(SHOTS, id)) return false;
      if (active && [x, y, z].every(Number.isFinite)) void shot(id, { x, y, z });
      return true;
    },
    // The ear in world metres: {x, y, z, fx, fz}; call it as often as the listener moves.
    update(at) {
      if (at && [at.x, at.y, at.z, at.fx, at.fz].every(Number.isFinite)) { ear.x = at.x; ear.y = at.y; ear.z = at.z; ear.fx = at.fx; ear.fz = at.fz; }
      for (const entry of loops.values()) follow(entry);
    },
    stats: () => ({ nodes: live.size * 5, shots, failed, loops: [...loops.values()].filter(e => e.voice).map(e => e.id) }),
    dispose() {
      disposed = true; active = false;
      for (const v of live) { v.source.onended = null; try { v.source.stop(); } catch (_) { /* never started */ } for (const n of v.nodes) n.disconnect(); }
      live.clear(); loops.clear(); buffers.clear();
    },
  };
}
