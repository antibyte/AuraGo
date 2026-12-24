// The race boat in the ear: three engine loops crossfaded by the revs, the water at the hull, the wind of the ride and
// the boat's one-shot sounds, inside the city's audio graph.
//
// createBoatSound(context, {out, send, load, random}) -> {setActive(on), update(state|null, dt), shot(kind), dispose()}
//   out: the effects bus; send: the outdoor reverb send; load(file) fetches from island/audio/. state: the voyage state
//   with the visit's {engine, helm, tick, camX, camY, camZ, camFX, camFZ}. shot(kind) gets the kinds that start with
//   'boat-' ('boat-near' only announces that the files will be wanted). Nothing is fetched before it is needed.
import { bearingPan } from './sysworld-zones.js';
import { airCutoff } from './sysworld-island-sound.js';

const LOOPS = ['boat-idle', 'boat-cruise', 'boat-full', 'boat-water'];
const SHOTS = ['boat-start', 'boat-slam-1', 'boat-slam-2', 'boat-slam-3', 'boat-ground', 'boat-moor'];
// the engine's own level at rest, at half and at full revs: the recordings are all equally loud
const GAINS = [1.15, 2, 2.5];
// the firing of the cylinders, which the recordings at speed have lost: the idling engine again, faster and only its lows
const GROWL = Object.freeze({ gain: 2.3, rate: 1.75, tone: 620 });
const PATIENCE = .6, SHUTDOWN = .8, SLAM_GAP = .35, GROUND_GAP = 1.2, START_SPAN = 3.4, START_LEVEL = .8, MAX_SHOTS = 6;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Weights of idle, cruise and full at these revs; their squares always add up to one.
export function engineMix(revs, out = [0, 0, 0]) {
  const low = smooth(.04, .46, revs) * Math.PI / 2, high = smooth(.52, .94, revs) * Math.PI / 2;
  out[0] = Math.cos(low); out[1] = Math.sin(low) * Math.cos(high); out[2] = Math.sin(low) * Math.sin(high);
  return out;
}

export function createBoatSound(context, { out, send, load, random = Math.random }) {
  const buffers = new Map(), ready = new Map(), shots = new Set(), mix = [0, 0, 0], rates = [1, 1, 1];
  let active = false, disposed = false, engine = null, water = null, wind = null, noise = null, starting = null;
  let revs = 0, race = 0, power = 0, cranked = -10, slammed = -10, grounded = -10, lastSlam = 0, tick = -1, clock = 0;

  function fetchBuffer(id) {
    if (!buffers.has(id)) buffers.set(id, Promise.resolve(load(id + '.ogg')).then(data => context.decodeAudioData(data))
      .then(buffer => { if (!(buffer?.duration > 0) || disposed) return null; ready.set(id, buffer); return buffer; }).catch(() => null));
    return buffers.get(id);
  }
  function fetchAll() {
    if (buffers.size === LOOPS.length + SHOTS.length) return;
    for (const id of LOOPS) void fetchBuffer(id);
    for (const id of SHOTS) void fetchBuffer(id);
  }
  const node = (kind, list) => { const n = context[kind](); list.push(n); return n; };
  const set = (parameter, value, time = .05) => parameter.setTargetAtTime(value, context.currentTime, time);
  // Fades a voice out quickly and takes it out of the graph once it has stopped.
  function silence(voice, fade = .1) {
    voice.level.gain.cancelScheduledValues(context.currentTime);
    voice.level.gain.setTargetAtTime(0, context.currentTime, fade / 4);
    const release = () => { for (const n of voice.nodes) n.disconnect(); };
    for (const source of voice.sources) {
      source.onended = release;
      try { source.stop(context.currentTime + fade); } catch (_) { release(); }
    }
    if (!fade) release();
  }
  function looping(buffer, to, nodes, sources) {
    const source = node('createBufferSource', nodes), level = node('createGain', nodes);
    source.buffer = buffer; source.loop = true; level.gain.value = 0;
    source.connect(level).connect(to);
    source.start(0, random() * buffer.duration);
    sources.push(source);
    return { source, level };
  }
  // the three loops behind one low-pass (the load opens it), one level and one place
  function ignite() {
    if (engine || !LOOPS.slice(0, 3).every(id => ready.has(id))) return;
    const nodes = [], sources = [];
    const tone = node('createBiquadFilter', nodes), body = node('createBiquadFilter', nodes), low = node('createBiquadFilter', nodes);
    const level = node('createGain', nodes), pan = node('createStereoPanner', nodes), wet = node('createGain', nodes);
    tone.type = 'lowpass'; tone.Q.value = .6; tone.frequency.value = 1200; level.gain.value = 0; wet.gain.value = .09;
    body.type = 'peaking'; body.frequency.value = 125; body.Q.value = .8; body.gain.value = 4;
    low.type = 'lowpass'; low.Q.value = .7; low.frequency.value = GROWL.tone;
    tone.connect(body).connect(level).connect(pan).connect(out); pan.connect(wet).connect(send); low.connect(tone);
    engine = { nodes, sources, tone, level, pan, loops: LOOPS.slice(0, 3).map(id => looping(ready.get(id), tone, nodes, sources)),
      growl: looping(ready.get('boat-idle'), low, nodes, sources) };
  }
  function flood() {
    if (water || !ready.has('boat-water')) return;
    const nodes = [], sources = [];
    const pan = node('createStereoPanner', nodes);
    pan.connect(out);
    water = { nodes, sources, pan, ...looping(ready.get('boat-water'), pan, nodes, sources) };
  }
  // there is no recording of the wind of a ride: filtered noise is exactly what it is
  function blow() {
    if (wind) return;
    if (!noise) {
      noise = context.createBuffer(1, Math.round(context.sampleRate * 2), context.sampleRate);
      const data = noise.getChannelData(0);
      let low = 0;
      for (let i = 0; i < data.length; i++) { low = low * .86 + (random() * 2 - 1) * .14; data[i] = low * 2.4; }
      // the seam of the loop fades across itself
      const seam = Math.min(1024, data.length >> 2);
      for (let i = 0; i < seam; i++) { const k = i / seam, at = data.length - seam + i; data[at] = data[at] * (1 - k) + data[i] * k; }
    }
    const nodes = [], sources = [];
    const tone = node('createBiquadFilter', nodes);
    tone.type = 'bandpass'; tone.Q.value = .55; tone.frequency.value = 600;
    tone.connect(out);
    wind = { nodes, sources, tone, ...looping(noise, tone, nodes, sources) };
  }
  function stopLoops(fade) {
    for (const voice of [engine, water, wind]) if (voice) silence(voice, fade);
    engine = water = wind = null;
    if (starting) { shots.delete(starting); silence(starting, fade); starting = null; }
    power = 0; revs = 0; race = 0;
  }

  function play(id, level, rate) {
    const nodes = [], sources = [];
    const source = node('createBufferSource', nodes), amp = node('createGain', nodes), wet = node('createGain', nodes);
    source.buffer = ready.get(id); source.playbackRate.value = rate; amp.gain.value = level; wet.gain.value = .16;
    source.connect(amp).connect(out); amp.connect(wet).connect(send);
    sources.push(source);
    const voice = { nodes, sources, level: amp };
    shots.add(voice);
    source.onended = () => { if (shots.delete(voice)) for (const n of nodes) n.disconnect(); if (starting === voice) starting = null; };
    source.start();
    return voice;
  }
  async function once(id, level, rate = 1) {
    const asked = context.currentTime;
    const buffer = await fetchBuffer(id);
    if (!buffer || disposed || !active || shots.size >= MAX_SHOTS || context.currentTime - asked > PATIENCE) return null;
    return play(id, level, rate);
  }

  function slam(strength) {
    const now = context.currentTime;
    if (now - slammed < SLAM_GAP) return;
    slammed = now;
    // never the same hit twice in a row
    let next = 1 + Math.min(2, Math.floor(random() * 3));
    if (next === lastSlam) next = 1 + next % 3;
    lastSlam = next;
    void once('boat-slam-' + next, .22 + .55 * clamp(strength, 0, 1), .93 + .14 * random());
  }
  function shot(kind) {
    if (disposed || !active) return;
    fetchAll();
    if (kind === 'boat-start') {
      cranked = context.currentTime;
      void once('boat-start', START_LEVEL).then(voice => { if (voice) starting = voice; });
    } else if (kind === 'boat-moor') void once('boat-moor', .75, .96 + .08 * random());
    else if (kind === 'boat-ground') void once('boat-ground', .65, .95 + .1 * random());
    else if (kind === 'boat-slam') slam(.6);
  }

  function update(state, dt) {
    if (disposed || !active) return;
    dt = dt > 0 ? Math.min(dt, .25) : 0;
    clock += dt;
    const running = !!state?.engine, now = context.currentTime;
    if (running) { fetchAll(); ignite(); flood(); blow(); }
    if (!engine && !water && !wind) return;

    // the engine comes up within half a second and dies within SHUTDOWN
    power = running ? Math.min(1, power + dt / .5) : Math.max(0, power - dt / SHUTDOWN);
    if (!running && power <= 0) { stopLoops(.05); return; }
    if (running) {
      revs += (clamp(state.revs, 0, 1) - revs) * (1 - Math.exp(-dt * 8));
      // out of the water the screws race
      race += ((state.airborne ? 1 : 0) - race) * (1 - Math.exp(-dt * (state.airborne ? 14 : 4)));
    }

    let speed = 0, thrust = 0, helm = false, distance = 0, side = 0;
    if (state) {
      speed = Math.abs(state.speed); thrust = Math.abs(state.thrust); helm = !!state.helm;
      // the engine is at the stern, the listener where the camera is
      const x = state.x - Math.cos(state.heading) * 3.6 - state.camX, z = state.z + Math.sin(state.heading) * 3.6 - state.camZ;
      const far = Math.hypot(x, state.y + .4 - state.camY, z);
      if (Number.isFinite(far) && !helm) { distance = far; side = .75 * clamp(far / 9, 0, 1) * bearingPan(x, z, state.camFX, state.camFZ); }
    }
    const reach = 10 / (10 + Math.max(0, distance - 10) * .9);

    if (engine) {
      // while the starter is still heard the loops come in underneath its last second
      let from = 1;
      if (starting && running) {
        from = Math.max(smooth(START_SPAN - 1.3, START_SPAN, now - cranked), smooth(.12, .3, revs));
        set(starting.level.gain, START_LEVEL * Math.cos(from * Math.PI / 2) * reach);
      }
      engineMix(revs, mix);
      const sag = running ? 1 : .55 + .45 * power, up = 1 + .22 * race;
      rates[0] = 1 + .5 * revs; rates[1] = 1 + .46 * (revs - .5); rates[2] = 1 + .34 * (revs - 1);
      for (let i = 0; i < 3; i++) {
        set(engine.loops[i].level.gain, mix[i] * GAINS[i]);
        set(engine.loops[i].source.playbackRate, clamp(rates[i], .8, 1.3) * up * sag);
      }
      set(engine.growl.level.gain, GROWL.gain * smooth(.12, .7, revs));
      set(engine.growl.source.playbackRate, (1 + (GROWL.rate - 1) * revs) * up * sag);
      set(engine.level.gain, power * from * reach * (.72 + .28 * revs) , .04);
      const cutoff = Math.min(airCutoff(distance), 1100 + 3200 * revs + 6500 * thrust);
      set(engine.tone.frequency, helm ? cutoff * .85 : cutoff, .08);
      set(engine.pan.pan, side, .08);
    }
    if (water) {
      const rush = smooth(.4, 17, speed), lapping = running ? .1 : .1 * power;
      set(water.level.gain, (lapping + .7 * rush) * (state?.airborne ? .12 : 1) * reach * (helm ? .85 : 1), state?.airborne ? .04 : .12);
      set(water.source.playbackRate, .84 + .4 * clamp(speed / 26, 0, 1), .15);
      set(water.pan.pan, side, .08);
    }
    if (wind) {
      const air = clamp(speed / 28, 0, 1);
      set(wind.level.gain, .13 * Math.pow(air, 1.6) * (helm ? .7 : reach) * power, .2);
      set(wind.tone.frequency, 420 + 1100 * air + 90 * Math.sin(clock * 2.3) * air, .2);
    }

    // hits of the hull, once per step of the voyage
    if (running && state.tick !== tick) {
      tick = state.tick;
      if (state.slam > .08) slam(state.slam);
      if (state.aground > .05 && now - grounded > GROUND_GAP) { grounded = now; void once('boat-ground', .3 + .5 * clamp(state.aground, 0, 1), .95 + .1 * random()); }
    }
  }

  return {
    setActive(on) {
      const next = !!on && !disposed;
      if (next === active) return;
      active = next;
      if (active) return;
      stopLoops(.08);
      for (const voice of shots) silence(voice, .08);
      shots.clear();
    },
    update,
    shot,
    dispose() {
      if (disposed) return;
      stopLoops(0);
      for (const voice of shots) silence(voice, 0);
      shots.clear();
      disposed = true; active = false; noise = null;
      buffers.clear(); ready.clear();
    },
  };
}
