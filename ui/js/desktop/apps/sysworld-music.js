// Island music: one streamed piece per time of day plus one for flight. Two media elements (decks) cross-fade through
// their own chain (deck gain -> low-pass -> duck -> destination); a decoded 160 s stereo buffer would cost ~56 MB.
// The choice is a pure state machine (createMusicState / stepMusic), so it is tested without any audio.
export const MUSIC = Object.freeze({
  pieces: Object.freeze({ day: 'music-day', evening: 'music-evening', night: 'music-night', flight: 'music-flight' }),
  fade: Object.freeze({ phase: 6, toFlight: 2.5, fromFlight: 5, clear: .4 }),
  flightAfter: 4, hysteresis: 8, rest: Object.freeze([25, 45]), tail: 3,
  duck: Object.freeze({ voice: -8, indoor: -4 }), open: 20000, indoorCutoff: 2600,
  gain: 1.3, // bus trim of the -21 LUFS files, tuned by the loudness renders
});
const IDS = Object.values(MUSIC.pieces);

export function phaseOf(day, evening) {
  const d = Math.max(0, Math.min(1, +day || 0)), e = Math.max(0, Math.min(1, +evening || 0)), n = Math.max(0, 1 - d - e);
  return e >= d && e >= n ? 'evening' : d >= n ? 'day' : 'night';
}
export function duckGain(speaking, indoors) {
  const db = speaking ? MUSIC.duck.voice : indoors ? MUSIC.duck.indoor : 0;
  return Math.pow(10, db / 20);
}
export function createMusicState(random = Math.random) {
  return {
    random, phase: null, candidate: null, held: 0, air: 0, flying: false, rest: 0, piece: null, fade: MUSIC.fade.phase,
    weight: Object.fromEntries(IDS.map(id => [id, 0])), failed: Object.fromEntries(IDS.map(id => [id, false])),
  };
}
// input: {day, evening, flying}. Sets s.piece (the wanted piece, or null while resting) and moves the weights.
export function stepMusic(s, input, dt) {
  const phase = phaseOf(input.day, input.evening);
  if (s.phase === null) s.phase = phase;
  if (phase === s.phase) { s.candidate = null; s.held = 0; }
  else {
    if (phase !== s.candidate) { s.candidate = phase; s.held = 0; }
    s.held += dt;
    if (s.held >= MUSIC.hysteresis) { s.phase = phase; s.candidate = null; s.held = 0; s.fade = MUSIC.fade.phase; }
  }
  s.air = input.flying ? s.air + dt : 0;
  const flying = s.air > MUSIC.flightAfter;
  if (flying !== s.flying) {
    s.flying = flying; s.fade = flying ? MUSIC.fade.toFlight : MUSIC.fade.fromFlight;
    s.rest = 0; // taking off or landing is a moment of its own: it ends a running rest
  }
  if (s.rest > 0) s.rest = Math.max(0, s.rest - dt);
  const wanted = MUSIC.pieces[s.flying ? 'flight' : s.phase];
  s.piece = s.rest > 0 || s.failed[wanted] ? null : wanted;
  // Two decks only: a third piece waits until the quieter of the two has gone.
  let audible = 0, quietest = null;
  for (let i = 0; i < IDS.length; i++) {
    const id = IDS[i];
    if (id === s.piece || !(s.weight[id] > 0)) continue;
    audible++; if (quietest === null || s.weight[id] < s.weight[quietest]) quietest = id;
  }
  const blocked = s.piece !== null && !(s.weight[s.piece] > 0) && audible >= 2;
  for (let i = 0; i < IDS.length; i++) {
    const id = IDS[i];
    if (id === s.piece) { if (!blocked) s.weight[id] = Math.min(1, s.weight[id] + dt / s.fade); }
    else if (s.weight[id] > 0) s.weight[id] = Math.max(0, s.weight[id] - dt / (blocked && id === quietest ? MUSIC.fade.clear : s.fade));
  }
  return s;
}
// A piece played to its end: pure nature sound for a while before it starts again.
export function endMusic(s, id) {
  s.weight[id] = 0;
  if (id !== s.piece) return;
  s.piece = null; s.fade = MUSIC.fade.phase;
  s.rest = MUSIC.rest[0] + (MUSIC.rest[1] - MUSIC.rest[0]) * s.random();
}

// `media()` returns a new HTMLAudioElement; without it (offline or injected context) the player stays silent and
// reports fallback() so the synthesised drone and pad keep sounding.
export function createMusicPlayer(context, { destination, media = null, url, timers = globalThis, random = Math.random }) {
  const state = createMusicState(random);
  const supported = !!media && typeof context.createMediaElementSource === 'function';
  let files = null, broken = false, active = false, disposed = false, filter = null, duck = null, pauseTimer = 0;
  let lastDuck = NaN, lastCutoff = NaN, clock = 0, created = 0;
  const saved = Object.fromEntries(IDS.map(id => [id, 0])), decks = [];
  function chain() {
    if (filter) return;
    filter = context.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = MUSIC.open; filter.Q.value = .5;
    duck = context.createGain(); filter.connect(duck).connect(destination);
  }
  function makeDeck() {
    chain();
    const el = media(), gain = context.createGain();
    el.preload = 'auto'; gain.gain.value = 0;
    const source = context.createMediaElementSource(el);
    source.connect(gain).connect(filter);
    const deck = { el, source, gain, piece: null, q: 0, pending: false, retry: 0, seek: 0 };
    deck.onEnded = () => { const id = deck.piece; if (!id) return; saved[id] = 0; endMusic(state, id); silence(deck); release(deck); };
    deck.onError = () => { const id = deck.piece; if (!id) return; state.failed[id] = true; state.weight[id] = 0; silence(deck); release(deck); };
    deck.onMeta = () => { if (deck.seek > 0) { try { el.currentTime = deck.seek; } catch (_) { /* not seekable yet: starts over */ } deck.seek = 0; } };
    el.addEventListener('ended', deck.onEnded); el.addEventListener('error', deck.onError); el.addEventListener('loadedmetadata', deck.onMeta);
    decks.push(deck); created++;
    return deck;
  }
  function silence(deck) { deck.q = 0; deck.gain.gain.setTargetAtTime(0, context.currentTime, .05); }
  function release(deck) { deck.piece = null; deck.pending = false; try { deck.el.pause(); } catch (_) {} }
  function assign(deck, id) {
    deck.piece = id; deck.seek = saved[id]; deck.retry = 0; deck.pending = false;
    deck.el.src = url(files[id]);
  }
  function deckFor(id) {
    for (let i = 0; i < decks.length; i++) if (decks[i].piece === id) return decks[i];
    let free = null;
    for (let i = 0; i < decks.length; i++) if (decks[i].piece === null) free = decks[i];
    if (!free && decks.length < 2) free = makeDeck();
    if (free) assign(free, id);
    return free;
  }
  function start(deck) {
    if (deck.pending || !deck.el.paused || clock < deck.retry) return;
    deck.pending = true;
    const done = () => { deck.pending = false; };
    const refused = () => { deck.pending = false; deck.retry = clock + 2; }; // autoplay not yet allowed
    try { const p = deck.el.play(); if (p && p.then) p.then(done, refused); else done(); } catch (_) { refused(); }
  }
  function pauseAll() {
    for (const deck of decks) { if (deck.piece) saved[deck.piece] = deck.el.currentTime || 0; try { deck.el.pause(); } catch (_) {} deck.pending = false; }
  }
  return {
    supported,
    // map: piece id -> manifest file name. null = the manifest or the files failed.
    setFiles(map) {
      if (!map || !IDS.some(id => map[id])) { broken = true; return; }
      files = map; broken = false;
      for (const id of IDS) if (!map[id]) state.failed[id] = true;
    },
    // True while the synthesised drone and pad should carry the city instead.
    fallback() {
      if (!supported || broken) return true;
      return state.failed[MUSIC.pieces[state.flying ? 'flight' : state.phase || 'day']] === true;
    },
    setActive(value) {
      if (disposed || value === active) return;
      active = value; timers.clearTimeout(pauseTimer); pauseTimer = 0;
      // Paused a moment later, after the master has faded.
      if (!value && decks.length) pauseTimer = timers.setTimeout(() => { pauseTimer = 0; if (!active) pauseAll(); }, 150);
    },
    // input: {day, evening, flying, speaking, indoors}; dt in seconds.
    update(dt, input) {
      if (disposed || !supported || broken || !active || !files) return;
      clock += dt;
      stepMusic(state, input, dt);
      for (let i = 0; i < decks.length; i++) {
        const deck = decks[i], id = deck.piece;
        if (id && !(state.weight[id] > 0) && id !== state.piece) { saved[id] = deck.el.currentTime || 0; silence(deck); release(deck); }
      }
      for (let i = 0; i < IDS.length; i++) {
        const id = IDS[i], w = state.weight[id];
        if (!(w > 0)) continue;
        const deck = deckFor(id);
        if (!deck) continue;
        start(deck);
        const left = deck.el.duration - deck.el.currentTime, tail = left < MUSIC.tail ? Math.max(0, left / MUSIC.tail) : 1;
        const q = Math.round(Math.sin(w * Math.PI / 2) * tail * MUSIC.gain * 400);
        if (q !== deck.q) { deck.q = q; deck.gain.gain.setTargetAtTime(q / 400, context.currentTime, .08); }
      }
      if (!duck) return;
      const level = duckGain(input.speaking, input.indoors), cutoff = input.indoors ? MUSIC.indoorCutoff : MUSIC.open;
      if (level !== lastDuck) { duck.gain.setTargetAtTime(level, context.currentTime, level < (lastDuck || 1) ? .15 : .7); lastDuck = level; }
      if (cutoff !== lastCutoff) { filter.frequency.setTargetAtTime(cutoff, context.currentTime, .25); lastCutoff = cutoff; }
    },
    stats() {
      return {
        supported, fallback: this.fallback(), active, piece: state.piece, phase: state.phase, flying: state.flying, rest: +state.rest.toFixed(1),
        elements: created, nodes: decks.length * 2 + (filter ? 2 : 0),
        decks: decks.map(d => ({ piece: d.piece, gain: d.q / 400, paused: d.el.paused, time: +(d.el.currentTime || 0).toFixed(2) })),
      };
    },
    dispose() {
      if (disposed) return;
      disposed = true; active = false; timers.clearTimeout(pauseTimer);
      for (const deck of decks) {
        deck.el.removeEventListener('ended', deck.onEnded); deck.el.removeEventListener('error', deck.onError); deck.el.removeEventListener('loadedmetadata', deck.onMeta);
        try { deck.el.pause(); deck.el.removeAttribute('src'); deck.el.load(); } catch (_) {}
        deck.source.disconnect(); deck.gain.disconnect(); deck.piece = null;
      }
      decks.length = 0; filter?.disconnect(); duck?.disconnect(); filter = duck = null;
    },
  };
}
