// Island sound: positioned water (voice pool), surf / cicadas / crickets / wind / cabin / hover beds, one-shots and the
// robots' voices, all from ui/3d/system-world/island/audio/. Emitters and the shore distance are in world metres; the
// city's listener, residents and trams are in plan metres (sysworld-land.js maps between them). Nothing is fetched
// before the first update() of an audible city: manifest, then what the place needs, then the rest, one at a time.
import { mapPoint } from './sysworld-land.js';
import { bearingPan } from './sysworld-zones.js';

export const POOL = 4;
// Water laws: full inside the emitter's radius, then radius / distance; faded to nothing at `reach` metres.
export const WATER = Object.freeze({
  waterfall: Object.freeze({ gain: 6.4, reach: 700 }),
  stream: Object.freeze({ gain: 1.8, reach: 55 }),
  fountain: Object.freeze({ gain: 1.8, reach: 65 }),
});
export const BED_GAIN = Object.freeze({ surf: 1.6, cicadas: 1.4, crickets: 1.4, wind: 1.8, 'tram-ride': 1.8, hover: 1.3 });
export const SHOT_GAIN = Object.freeze({
  takeoff: .9, 'tram-bell': .62, door: .55, horn: .4, bell: .44, chime: .22, 'robot-hello': .55, 'robot-talk': .32,
});
export const PITCH = Object.freeze({ technician: 1, courier: 1.12, archivist: .9 });
const ROLES = Object.freeze(['courier', 'technician', 'archivist']); // sysworld-society.js: role = index % 3
const BEDS = Object.keys(BED_GAIN), LOW_BEDS = Object.freeze(['surf']), LOW_WATER = Object.freeze(['waterfall']);
const EVENT_SHOT = Object.freeze({ bell: 'bell', horn: 'horn', windchime: 'chime', tramding: 'tram-bell' });
const ELSEWHERE = /^(boat-|phone-|booth-|arcade-|coin$|chest$|fire$|windchimes$|message$|music-(regatta|corallo)$)/;
const MAX_SHOTS = 8, TAKEOVER = 1.19, RELEASE = .6, TALK_REACH = 14, STEP = 500;
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
function hash(text) { let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return (h >>> 0) / 4294967296; }

export function waterGain(sound, distance, radius) {
  const law = WATER[sound];
  if (!law || !(radius > 0)) return 0;
  const fall = distance <= radius ? 1 : radius / distance;
  return fall * (1 - smooth(law.reach * .7, law.reach, distance));
}
// Air absorption: 16 kHz close by, about 1.2 kHz at 400 m.
export function airCutoff(distance) { return 16000 * Math.pow(1200 / 16000, clamp01(distance / 400)); }
export function createEmitterMix() {
  const out = {};
  for (const sound in WATER) out[sound] = Array.from({ length: POOL }, () => ({ index: -1, gain: 0, distance: 0, rank: 0 }));
  return out;
}
// Pure. emitters: {id, sound, x, y, z, radius, gain}; listener {x, y, z} (world metres). Per loop the POOL loudest, loudest
// first. `held` (a Set of emitter indices now playing) gives incumbents 1.5 dB, so the pool does not flap. No allocation.
export function mixEmitters(emitters, listener, out, held = null) {
  for (const sound in out) for (let k = 0; k < POOL; k++) { const s = out[sound][k]; s.index = -1; s.gain = 0; s.rank = 0; }
  for (let i = 0; i < emitters.length; i++) {
    const e = emitters[i], slots = out[e.sound];
    if (!slots) continue;
    const distance = Math.hypot(e.x - listener.x, e.y - listener.y, e.z - listener.z);
    const gain = waterGain(e.sound, distance, e.radius) * (e.gain ?? 1) * WATER[e.sound].gain;
    if (gain < .004) continue;
    const rank = held && held.has(i) ? gain * TAKEOVER : gain;
    for (let k = 0; k < POOL; k++) {
      if (rank <= slots[k].rank) continue;
      for (let m = POOL - 1; m > k; m--) { const a = slots[m], b = slots[m - 1]; a.index = b.index; a.gain = b.gain; a.rank = b.rank; a.distance = b.distance; }
      const s = slots[k]; s.index = i; s.gain = gain; s.rank = rank; s.distance = distance; break;
    }
  }
  return out;
}
export function surfLevel(shoreDistance, height) {
  if (!Number.isFinite(shoreDistance)) return 0;
  return 1 - smooth(12, 160, Math.hypot(shoreDistance, Math.max(0, height - 4)));
}
export function cicadaLevel(mood, green, height) {
  if (mood.weather !== 'clear') return 0;
  return clamp01(((+mood.day || 0) - .35) / .4) * clamp01(green * 1.6) * (1 - smooth(8, 40, height));
}
export function cricketLevel(mood, green, height) {
  if (mood.weather === 'rain') return 0;
  const day = +mood.day || 0, evening = +mood.evening || 0, night = Math.max(0, 1 - day - evening);
  return clamp01(night + (evening - .35) / .5) * (.45 + .55 * clamp01(green * 1.6)) * (1 - smooth(8, 40, height));
}
export function windLevel(height, speed) { return clamp01(.85 * smooth(4, 70, height) + .7 * clamp01(speed / 26)); }
export function hoverRate(speed) { return .9 + .25 * clamp01(speed / 26); }

export function createIslandSound(context, { outdoor, send, local, effects, load, onManifest = () => {}, random = Math.random,
  timers = globalThis, tier = 'high' }) {
  let level = tier, disposed = false, active = false, started = false, failed = 0, manifest = null, loading = false, idle = 0;
  let emitters = [], shore = null, green = null, swell = 0, swellPeriod = 30, shots = 0, talkUntil = 0, travelWired = false, lastTakeoff = -9;
  const buffers = new Map(), attempted = new Set(), queue = [], live = new Set(), beds = new Map(), held = new Set();
  const mix = createEmitterMix(), residents = new Map(), lastVariant = {}, mood = { day: 1, evening: 0, weather: 'clear' };
  const travel = { hover: false, scenic: false, cabin: false, speed: 0, ear: null };
  const pool = {};
  for (const sound in WATER) pool[sound] = Array.from({ length: POOL }, () => ({ voice: null, index: -1, until: 0 }));
  const listener = { x: 0, y: 2.4, z: 0, fx: 0, fz: -1, ox: 0, oz: 0 };
  const world = { x: 0, y: 0, z: 0 }, eye = { x: 0, y: 0, z: 0 }, ahead = { x: 0, y: 0, z: 0 }, place = { x: 0, y: 0, z: 0 };
  const trams = [0, 1].map(() => ({ x: 0, z: 0, seen: false, speed: 0, still: 0, stopped: false, warned: false }));
  const low = () => level === 'low';

  // ---- loading ----
  // The manifest also lists sounds other layers fetch when they need them (boat, telephone, games, islands).
  const allowed = id => !low() || LOW_BEDS.includes(id) || LOW_WATER.includes(id) || manifest.get(id)?.kind === 'shot';
  async function fetchOne(id) {
    attempted.add(id);
    try {
      const buffer = await context.decodeAudioData(await load(manifest.get(id).file));
      if (!buffer || !(buffer.duration > 0)) throw Error('empty');
      if (!disposed) buffers.set(id, buffer);
    } catch (_) { if (!disposed) failed++; }
  }
  // Needed ids are queued first; when the queue is empty the rest of the tier follows, one file every 1.5 s.
  function need(id) { if (manifest && manifest.has(id) && !attempted.has(id) && !queue.includes(id) && allowed(id)) { queue.push(id); void pump(); } }
  async function pump() {
    if (loading || disposed || !active) return;
    loading = true;
    while (queue.length && !disposed && active) await fetchOne(queue.shift());
    loading = false;
    rest();
  }
  function rest() {
    if (disposed || !active || idle || !manifest) return;
    let next = null;
    for (const [id, entry] of manifest) if (entry.kind !== 'music' && !ELSEWHERE.test(id) && !attempted.has(id) && allowed(id)) { next = id; break; }
    if (next) idle = timers.setTimeout(() => { idle = 0; need(next); }, 1500);
  }
  async function begin() {
    started = true;
    try {
      const list = JSON.parse(new TextDecoder().decode(await load('manifest.json'))).sounds, map = new Map(), music = {};
      for (const s of Array.isArray(list) ? list : []) {
        if (!s || !/^[a-z0-9-]+\.ogg$/.test(String(s.file))) continue;
        map.set(s.id, { file: s.file, kind: s.kind });
        if (s.kind === 'music') music[s.id] = s.file;
      }
      if (disposed) return;
      manifest = map; onManifest(music); rest();
    } catch (_) { if (!disposed) { failed++; manifest = new Map(); onManifest(null); } }
  }

  // ---- loop voices ----
  function loop(buffer, out, { filter = false, pan = false, rate = 1, offset = 0 } = {}) {
    const source = context.createBufferSource(), gain = context.createGain(), nodes = [source, gain];
    const voice = { source, gain, filter: null, pan: null, nodes, q: 0, qf: 0, qp: 0, qr: 0 };
    source.buffer = buffer; source.loop = true; source.playbackRate.value = rate; gain.gain.value = 0;
    let head = source;
    if (filter) { voice.filter = context.createBiquadFilter(); voice.filter.type = 'lowpass'; voice.filter.Q.value = .5; voice.filter.frequency.value = 16000; head.connect(voice.filter); head = voice.filter; nodes.push(voice.filter); }
    head.connect(gain); head = gain;
    if (pan) { voice.pan = context.createStereoPanner(); head.connect(voice.pan); head = voice.pan; nodes.push(voice.pan); }
    head.connect(out);
    source.start(0, offset * buffer.duration);
    live.add(voice);
    return voice;
  }
  function free(voice) { if (!live.delete(voice)) return; for (const n of voice.nodes) { try { n.stop?.(); } catch (_) {} try { n.disconnect(); } catch (_) {} } }
  // Fades out, then stops; the nodes go when the source has ended.
  function fadeOut(voice, seconds = RELEASE) {
    voice.gain.gain.setTargetAtTime(0, context.currentTime, seconds / 6);
    voice.source.onended = () => free(voice);
    try { voice.source.stop(context.currentTime + seconds); } catch (_) {}
  }
  function set(voice, key, param, value, scale, tau) {
    const q = Math.round(value * scale);
    if (q === voice[key]) return;
    voice[key] = q; param.setTargetAtTime(q / scale, context.currentTime, tau);
  }
  function water(sound, now, fx, fz) {
    const slots = mix[sound], voices = pool[sound], buffer = buffers.get(sound);
    if (low() && !LOW_WATER.includes(sound)) { for (const v of voices) if (v.voice) { fadeOut(v.voice); v.voice = null; v.index = -1; v.until = now + RELEASE; } return; }
    if (slots[0].index >= 0) need(sound);
    // Retire what is no longer among the loudest.
    for (let k = 0; k < POOL; k++) {
      const v = voices[k];
      if (!v.voice) continue;
      let keep = false;
      for (let j = 0; j < POOL; j++) if (slots[j].index === v.index) keep = true;
      if (!keep) { fadeOut(v.voice); v.voice = null; v.index = -1; v.until = now + RELEASE; }
    }
    if (!buffer) return;
    for (let j = 0; j < POOL; j++) {
      const want = slots[j];
      if (want.index < 0) break;
      let v = null;
      for (let k = 0; k < POOL; k++) if (voices[k].voice && voices[k].index === want.index) v = voices[k];
      const e = emitters[want.index];
      if (!v) {
        // A slot is free only after its previous voice has finished fading: never more than POOL play.
        for (let k = 0; k < POOL; k++) if (!voices[k].voice && now >= voices[k].until) { v = voices[k]; break; }
        if (!v) continue;
        const key = String(e.id);
        v.index = want.index; v.voice = loop(buffer, outdoor, { filter: true, pan: true, rate: .92 + .16 * hash(key), offset: random() });
      }
      set(v.voice, 'q', v.voice.gain.gain, want.gain, STEP, .2);
      set(v.voice, 'qf', v.voice.filter.frequency, airCutoff(want.distance), .02, .3);
      const inside = e.radius > 0 ? clamp01((want.distance / e.radius - .5) * 2) : 1; // no hard side while standing in it
      set(v.voice, 'qp', v.voice.pan.pan, .85 * inside * bearingPan(e.x - eye.x, e.z - eye.z, fx, fz), 50, .12);
    }
  }
  function bed(id, value, rate = 1, out = outdoor) {
    const amount = low() && !LOW_BEDS.includes(id) ? 0 : clamp01(value);
    let voice = beds.get(id);
    if (amount > .004) need(id);
    if (!voice) {
      const buffer = buffers.get(id);
      if (amount <= .004 || !buffer) return;
      voice = loop(buffer, out, { offset: random() }); beds.set(id, voice);
    }
    set(voice, 'q', voice.gain.gain, amount * BED_GAIN[id], STEP, .5);
    set(voice, 'qr', voice.source.playbackRate, rate, 100, .15);
    if (amount <= .004) { fadeOut(voice, 3); beds.delete(id); }
  }

  // ---- one-shots ----
  function pick(name, count) {
    let k = Math.floor(random() * count) % count;
    if (count > 1 && k === lastVariant[name]) k = (k + 1 + Math.floor(random() * (count - 1))) % count;
    lastVariant[name] = k;
    return k;
  }
  // position in plan metres (null = at the visitor); returns the duration in seconds, 0 when nothing played.
  function shot(name, position, { out = effects, pitch = 1, reach = 60, scale = 1 } = {}) {
    if (!active || disposed || shots >= MAX_SHOTS) return 0;
    const variants = name === 'chime' || name === 'robot-hello' ? 3 : name === 'robot-talk' ? 2 : 1;
    let id = variants > 1 ? name + '-' + (pick(name, variants) + 1) : name;
    for (let k = 1; k <= variants && !buffers.has(id); k++) { need(variants > 1 ? name + '-' + k : name); if (variants > 1 && buffers.has(name + '-' + k)) id = name + '-' + k; }
    const buffer = buffers.get(id);
    if (!buffer) return 0;
    let distance = 0, side = 0;
    if (position) {
      distance = Math.hypot(position.x - listener.ox, position.z - listener.oz);
      side = bearingPan(position.x - listener.x, position.z - listener.z, listener.fx, listener.fz);
    }
    const gain = SHOT_GAIN[name] * scale * Math.pow(10, (random() * 3 - 1.5) / 20) / (1 + Math.max(0, distance - 4) / (reach * .25));
    if (distance > reach * 2) return 0;
    const source = context.createBufferSource(), tone = context.createBiquadFilter(), amp = context.createGain(), pan = context.createStereoPanner(), wet = context.createGain();
    const rate = pitch * (.96 + .08 * random());
    source.buffer = buffer; source.playbackRate.value = rate; tone.type = 'lowpass'; tone.frequency.value = airCutoff(distance * 3);
    amp.gain.value = gain; pan.pan.value = side * .85; wet.gain.value = .25;
    source.connect(tone).connect(amp).connect(pan).connect(out); pan.connect(wet).connect(send);
    const voice = { shot: true, source, gain: amp, nodes: [source, tone, amp, pan, wet] };
    live.add(voice); shots++;
    source.onended = () => { shots--; free(voice); };
    source.start();
    return buffer.duration / rate;
  }
  function takeoff() { const now = context.currentTime; if (now - lastTakeoff > 2) { lastTakeoff = now; shot('takeoff', null); } }

  // ---- trams (plan metres): doors, bell, cabin ----
  function rideTrams(f, dt) {
    let cabin = false;
    for (let i = 0; i < trams.length; i++) {
      const t = trams[i], s = f && f.trams ? f.trams[i] : null;
      if (!s || !s.on) { t.seen = false; continue; }
      const step = Math.hypot(s.x - t.x, s.z - t.z);
      if (!t.seen || step > 20) { t.x = s.x; t.z = s.z; t.seen = true; t.speed = 0; t.still = 0; t.stopped = false; continue; }
      if (dt > 0) t.speed += (step / dt - t.speed) * (1 - Math.exp(-dt / .25));
      t.x = s.x; t.z = s.z;
      const dx = listener.x - s.x, dz = listener.z - s.z, sn = Math.sin(s.heading || 0), cs = Math.cos(s.heading || 0);
      const along = dx * sn + dz * cs, lateral = Math.abs(dx * cs - dz * sn);
      const inside = Math.abs(along) < 4 && lateral < 1.3 && listener.y > 1.5 && listener.y < 5;
      cabin = cabin || inside;
      if (t.speed < .25) { t.still += dt; if (!t.stopped && t.still > .5) { t.stopped = true; shot('door', t, { reach: 40 }); } }
      else if (t.speed > .7) {
        t.still = 0;
        if (t.stopped) { t.stopped = false; shot('door', t, { reach: 40 }); shot('tram-bell', t, { reach: 70 }); }
      }
      const onTrack = !inside && t.speed > 1 && lateral < 1.5 && along > 2 && along < 18 && listener.y < 4;
      if (onTrack && !t.warned) { t.warned = true; shot('tram-bell', t, { reach: 70, scale: 1.3 }); }
      else if (lateral > 3 || along < 0 || along > 30) t.warned = false;
    }
    return cabin;
  }

  return {
    setEmitters(list) {
      for (const sound in pool) for (const v of pool[sound]) if (v.voice) { fadeOut(v.voice); v.voice = null; v.index = -1; v.until = context.currentTime + RELEASE; }
      emitters = Array.isArray(list) ? list.filter(e => e && WATER[e.sound] && [e.x, e.y, e.z].every(Number.isFinite) && e.radius > 0) : [];
    },
    setShore(fn) { shore = typeof fn === 'function' ? fn : null; },
    setGreen(fn) { green = typeof fn === 'function' ? fn : null; },
    setTravel(value = {}) {
      travelWired = true;
      const flying = !!value.hover;
      if (flying && !travel.hover) takeoff();
      travel.hover = flying; travel.scenic = !!value.scenic; travel.cabin = !!value.cabin;
      travel.speed = Number.isFinite(value.speed) ? Math.max(0, value.speed) : 0;
      // A world visit (boat, islands) reaches past the plan: then its own world ear is used.
      travel.ear = value.ear || null;
    },
    flying: () => travel.hover || travel.scenic,
    setActive(value) {
      if (active === value || disposed) return;
      active = value;
      if (!value) { timers.clearTimeout(idle); idle = 0; this.clear(); }
      else if (manifest) { void pump(); rest(); }
    },
    // f: sound frame; w: zone weights; l: the engine's listener (plan); m: {day, evening, weather}.
    update(f, w, l, m, now, dt) {
      if (disposed || !active) return;
      if (!started) void begin();
      listener.x = l.x; listener.y = l.y; listener.z = l.z; listener.fx = l.fx; listener.fz = l.fz; listener.ox = l.origin.x; listener.oz = l.origin.z;
      mood.day = m.day; mood.evening = m.evening; mood.weather = m.weather;
      if (!manifest) return;
      // World ear: where the view rests (mix) and the camera's own bearing (pan).
      place.x = listener.ox; place.y = listener.y; place.z = listener.oz; mapPoint(place, world);
      place.x = listener.x; place.z = listener.z; mapPoint(place, eye);
      place.x = listener.x + listener.fx; place.z = listener.z + listener.fz; mapPoint(place, ahead);
      let fl = Math.hypot(ahead.x - eye.x, ahead.z - eye.z) || 1, fx = (ahead.x - eye.x) / fl, fz = (ahead.z - eye.z) / fl;
      const ear = travel.ear;
      if (ear) {
        world.x = eye.x = ear.x; world.z = eye.z = ear.z; world.y = eye.y = ear.y;
        fl = Math.hypot(ear.fx, ear.fz) || 1; fx = ear.fx / fl; fz = ear.fz / fl;
      }
      held.clear();
      for (const sound in pool) for (let k = 0; k < POOL; k++) if (pool[sound][k].voice) held.add(pool[sound][k].index);
      mixEmitters(emitters, world, mix, held);
      for (const sound in pool) water(sound, now, fx, fz);
      const height = Math.max(0, listener.y - 2.4), zoneGreen = green ? clamp01(+green(world.x, world.z) || 0) : (w?.green || 0);
      swell += dt / swellPeriod;
      if (swell >= 1) { swell -= 1; swellPeriod = 20 + 20 * random(); }
      const breathe = .62 + .38 * Math.sin(swell * Math.PI * 2);
      const cabin = rideTrams(f, dt) || travel.cabin;
      bed('surf', shore ? surfLevel(shore(world.x, world.z), world.y) : 0);
      bed('cicadas', cicadaLevel(mood, zoneGreen, height) * breathe);
      bed('crickets', cricketLevel(mood, zoneGreen, height));
      bed('wind', cabin ? 0 : windLevel(height, travel.speed));
      bed('tram-ride', cabin ? 1 : 0, 1, local);
      bed('hover', travel.hover ? .65 + .35 * clamp01(travel.speed / 26) : 0, hoverRate(travel.speed), local);
    },
    // A resident's footfall report: rarely, a mutter from one that is close. One voice at a time in the city.
    resident(id, x, z) {
      if (!active || disposed) return;
      const now = context.currentTime, dx = x - listener.ox, dz = z - listener.oz;
      if (dx * dx + dz * dz > TALK_REACH * TALK_REACH) return;
      let r = residents.get(id);
      if (!r) {
        if (residents.size >= 96) return;
        const n = Number(/(\d+)\D*$/.exec(String(id))?.[1]);
        r = { next: now + 3 + 30 * random(), role: ROLES[Number.isFinite(n) ? n % 3 : 1], x, z };
        residents.set(id, r);
      }
      r.x = x; r.z = z;
      if (now < r.next || now < talkUntil) return;
      r.next = now + 20 + 40 * random();
      const length = shot('robot-talk', r, { pitch: PITCH[r.role], reach: TALK_REACH });
      if (length) talkUntil = now + length + 4;
    },
    greet(id, x, z) {
      const n = Number(/(\d+)\D*$/.exec(String(id))?.[1]);
      const now = context.currentTime, length = shot('robot-hello', { x, z }, { pitch: PITCH[ROLES[Number.isFinite(n) ? n % 3 : 1]], reach: 30 });
      if (length) talkUntil = Math.max(talkUntil, now + length + 2);
      return length > 0;
    },
    // Door effects and takeoff from the engine's effect(); true = handled, the synthesis stays quiet.
    effect(kind, x, z) {
      if (kind === 'door') return shot('door', { x, z }, { reach: 45 }) > 0;
      // With setTravel wired the flight is heard from its own takeoff and loop, not from the synthesised whirr.
      if (kind === 'hover') return travelWired && buffers.has('takeoff');
      return false;
    },
    // A city event (bell, horn, windchime, tramding) from its recording; false = use the synthesis.
    event(kind, position) {
      const name = EVENT_SHOT[kind];
      return !!name && shot(name, position, { out: outdoor, reach: 220 }) > 0;
    },
    carries(id) {
      if (id === 'crickets') return !!beds.get('crickets');
      return !!pool[id] && pool[id].some(v => v.voice && v.voice.q > STEP * .02);
    },
    setTier(value) {
      if (value === level) return;
      level = value;
      if (active) rest();
    },
    clear() {
      for (const sound in pool) for (const v of pool[sound]) if (v.voice) { fadeOut(v.voice, .2); v.voice = null; v.index = -1; v.until = context.currentTime + .2; }
      for (const voice of beds.values()) fadeOut(voice, .2);
      beds.clear();
      for (const voice of [...live]) if (voice.shot) { voice.source.onended = null; free(voice); }
      shots = 0;
      for (const t of trams) t.seen = false;
    },
    stats() {
      const water = {};
      for (const sound in pool) water[sound] = pool[sound].filter(v => v.voice).map(v => ({ id: emitters[v.index]?.id, gain: v.voice.q / STEP }));
      return { tier: level, emitters: emitters.length, loaded: [...buffers.keys()], failed, water, shots,
        beds: Object.fromEntries(BEDS.filter(id => beds.has(id)).map(id => [id, beds.get(id).q / STEP])),
        nodes: [...live].reduce((n, v) => n + v.nodes.length, 0) };
    },
    dispose() {
      if (disposed) return;
      disposed = true; active = false; timers.clearTimeout(idle); idle = 0; queue.length = 0;
      for (const voice of [...live]) { voice.source.onended = null; free(voice); }
      beds.clear(); buffers.clear(); residents.clear(); shots = 0;
      for (const sound in pool) for (const v of pool[sound]) v.voice = null;
    },
  };
}
