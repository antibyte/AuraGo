// Corallo: the rules are deterministic and tight, every wall can be cleared, a beginner gets somewhere,
// and the cabinet game leaves nothing behind.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const dir = new URL('../ui/js/desktop/apps/', import.meta.url);
// The classic scripts take `window` as their root; a plain function scope is far faster than a vm context.
const load = (name, window) => new Function('window', fs.readFileSync(new URL(name, dir), 'utf8'))(window);

// ---------------------------------------------------------------- rules
const rules = {};
load('sysworld-coral-sim.js', rules);
const S = rules.SysWorldCoralSim;
const F = 1 / 60;

const snapshot = s => JSON.stringify([s.phase, s.score, s.lives, s.level, s.combo, s.paddle.x, s.left,
  s.balls.filter(b => b.on).map(b => [b.x, b.y, b.vx, b.vy]), s.bricks.map(b => b.alive ? b.hp : 0), s.drops.filter(d => d.on).map(d => [d.kind, d.x, d.y])]);
function record(seed) {
  const sim = S.create(seed, { level: 4 }), bot = S.bot(seed, 'demo'), out = [];
  for (let i = 0; i < 60 * 45; i++) { sim.step(F, bot.next(sim.state, F)); if (i % 90 === 0) out.push(snapshot(sim.state)); }
  return out.join('\n');
}
assert.equal(record(7), record(7), 'the same seed plays the same game');
assert.notEqual(record(7), record(8), 'another seed plays another game');

// The swept test against brute force: it never misses a brick and never reports an early or late impact.
let seed = 9;
const rand = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296);
const inside = (x, y, b, rc, r, slack) => {
  const cx = Math.max(b.x + rc, Math.min(b.x + b.w - rc, x)), cy = Math.max(b.y + rc, Math.min(b.y + b.h - rc, y));
  return Math.hypot(x - cx, y - cy) < rc + r - slack;
};
const box = { x: 100, y: 100, w: 39, h: 20 };
for (let n = 0; n < 6000; n++) {
  const px = 40 + rand() * 160, py = 40 + rand() * 140, dx = (rand() - 0.5) * 240, dy = (rand() - 0.5) * 240;
  if (inside(px, py, box, S.ROUND, S.R, -0.01)) continue;
  const t = S.sweep(px, py, dx, dy, box.x, box.y, box.w, box.h, S.ROUND, S.R);
  let first = 2;
  for (let i = 0; i <= 600; i++) if (inside(px + dx * i / 600, py + dy * i / 600, box, S.ROUND, S.R, 0.05)) { first = i / 600; break; }
  if (first <= 1) assert.ok(t <= first + 1e-9, 'no tunnelling: ' + [px, py, dx, dy, t, first]);
  if (t <= 1) assert.ok(inside(px + dx * t, py + dy * t, box, S.ROUND, S.R, -0.01), 'the impact is on the surface');
}

// 200 games of every kind of player: no pearl ever leaves the field or sits inside a brick.
let checks = 0;
for (let game = 1; game <= 200; game++) {
  const sim = S.create(game, { level: 1 + game % 17 });
  const skill = ['expert', 'demo', 'beginner', 'wild'][game % 4];
  const bot = S.bot(game, skill === 'wild' ? 'demo' : skill);
  const wild = { x: null, left: false, right: false, launch: false };
  for (let i = 0; i < 120 * 40 && sim.state.phase !== 'over'; i++) {
    let input = bot.next(sim.state, S.TICK);
    if (skill === 'wild') {
      // Jerks the ray from wall to wall and fires all the time, with every power switched on.
      if (i % 37 === 0) wild.x = rand() * 480;
      wild.launch = i % 53 === 0;
      input = wild;
      if (i % 600 === 0) for (const b of sim.state.balls) if (b.on) b.fire = game % 8 === 3 ? 2 : b.fire;
      if (i % 700 === 100) { const d = sim.state.drops[0]; d.on = true; d.kind = ['multi', 'wide', 'magnet'][i % 3]; d.x = d.x0 = sim.state.paddle.x; d.y = S.PADDLE_Y - 14; }
      if (sim.state.lives < 2) sim.state.lives = 3;
    }
    sim.step(S.TICK, input);
    const state = sim.state;
    for (const b of state.balls) {
      if (!b.on) continue;
      checks++;
      assert.ok(Number.isFinite(b.x + b.y + b.vx + b.vy), 'finite pearl, game ' + game);
      assert.ok(b.x >= S.LEFT + S.R - 1e-6 && b.x <= S.RIGHT - S.R + 1e-6 && b.y >= S.TOP + S.R - 1e-6 && b.y <= S.H + 30,
        'pearl inside the field, game ' + game + ' ' + b.x + ',' + b.y);
      if (b.stuck) continue;
      for (const k of state.bricks) if (k.alive) assert.ok(!inside(b.x, b.y, k, k.kind === 'urchin' ? 9 : S.ROUND, S.R, 1.2),
        'pearl inside a ' + k.kind + ', game ' + game + ' level ' + state.level + ' tick ' + i);
    }
  }
}

// Every wall: well formed, every brick reachable, urchins with room, and cleared by the computer player.
assert.equal(S.LEVELS.length, 14);
for (let level = 1; level <= 14; level++) {
  const def = S.LEVELS[level - 1], bricks = S.parse(def.map);
  for (const row of def.map) assert.ok(row.length === S.COLS && /^[.poytvwPOYTVW#@$!*u]+$/.test(row), def.id + ' row ' + row);
  const rows = def.map.length;
  assert.ok(S.GRID_Y + rows * S.CELL_H < S.PADDLE_Y - 170, def.id + ' leaves room above the ray');
  // Every brick can be broken in the end (stones too), so the water below reaches each one through the grid.
  const seen = new Set(), queue = [[0, rows]];
  while (queue.length) {
    const [c, r] = queue.pop(), key = c + ',' + r;
    if (c < 0 || c >= S.COLS || r < 0 || r > rows || seen.has(key)) continue;
    seen.add(key);
    queue.push([c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]);
  }
  for (const k of bricks) assert.ok(seen.has(k.col + ',' + k.row), def.id + ' brick out of reach');
  for (const u of bricks.filter(k => k.kind === 'urchin')) {
    assert.ok(u.max_ - u.min > 60, def.id + ' urchin has a rail');
    assert.ok(!bricks.some(k => k !== u && Math.abs(k.row - u.row) === 1), def.id + ' nothing right above or below an urchin');
  }
  const sim = S.create(100 + level, { level }), bot = S.bot(level, 'expert');
  let t = 0;
  while (sim.state.level === level && t < 600) { sim.step(F, bot.next(sim.state, F)); sim.state.lives = 3; t += F; }
  assert.equal(sim.state.level, level + 1, def.id + ' is cleared, ' + sim.state.left + ' bricks left');
}

// A clumsy beginner sees level 3 in most first games, and does not stroll through the whole reef.
let reached = 0, far = 0;
for (let game = 1; game <= 60; game++) {
  const sim = S.create(game * 31), bot = S.bot(game, 'beginner');
  for (let i = 0; i < 60 * 600 && sim.state.phase !== 'over'; i++) sim.step(F, bot.next(sim.state, F));
  if (sim.state.level >= 3) reached++;
  if (sim.state.level >= 9) far++;
}
assert.ok(reached >= 42, 'beginner reaches level 3: ' + reached + ' of 60');
assert.ok(far <= 6, 'level 9 is not for beginners: ' + far + ' of 60');

// ---------------------------------------------------------------- the cabinet game in a tiny browser
const frames = new Map();
let frameId = 0, observers = 0;
const context2d = () => new Proxy({
  measureText: text => ({ width: String(text).length * 8 }),
  createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} })
}, { get: (target, key) => key in target ? target[key] : () => {}, set: (target, key, value) => { target[key] = value; return true; } });
function element(tag) {
  const listeners = [], node = {
    tag, style: {}, children: [], parent: null, width: 300, height: 150, clientWidth: 480, clientHeight: 640, listeners,
    getContext: (() => { let c; return () => c || (c = context2d()); })(),
    appendChild(child) { child.parent = node; node.children.push(child); return child; },
    remove() { if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1); node.parent = null; },
    addEventListener(type, fn) { listeners.push([type, fn]); },
    removeEventListener(type, fn) { const i = listeners.findIndex(l => l[0] === type && l[1] === fn); if (i >= 0) listeners.splice(i, 1); },
    fire(type, event) { for (const [t, fn] of [...listeners]) if (t === type) fn({ preventDefault() {}, stopPropagation() {}, ...event }); },
    setAttribute() {}, focus() {}, contains: () => false,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 480, height: 640 })
  };
  return node;
}
const browser = {
  console, devicePixelRatio: 2,
  document: { hidden: false, createElement: element },
  navigator: { getGamepads: () => [] },
  requestAnimationFrame(fn) { frames.set(++frameId, fn); return frameId; },
  cancelAnimationFrame(id) { frames.delete(id); },
  ResizeObserver: class { observe() { observers++; } disconnect() { observers--; } },
  Image: class { set src(value) { queueMicrotask(() => this.onload()); } },
  fetch: async () => ({ ok: true, json: async () => JSON.parse(fs.readFileSync(new URL('../ui/3d/system-world/arcade/atlas.json', import.meta.url), 'utf8')) })
};
browser.window = browser;
for (const name of ['sysworld-game-synth.js', 'sysworld-coral-sim.js', 'sysworld-coral-art.js', 'sysworld-coral-view.js', 'sysworld-coral.js']) load(name, browser);

function audioContext() {
  const nodes = new Set(), sources = new Set();
  const param = () => ({ value: 0, setValueAtTime(v) { this.value = v; }, linearRampToValueAtTime(v) { this.value = v; },
    exponentialRampToValueAtTime(v) { assert.ok(v > 0, 'exponential ramps stay above zero'); this.value = v; }, setTargetAtTime() {}, cancelScheduledValues() {} });
  const node = () => {
    const n = { gain: param(), frequency: param(), Q: param(), type: '', connect() { nodes.add(n); }, disconnect() { nodes.delete(n); },
      setPeriodicWave() {}, start(when) { n.started = true; sources.add(n); }, stop(when) { n.end = when; }, onended: null };
    return n;
  };
  const context = {
    currentTime: 0, sampleRate: 8000, nodes, sources,
    createGain: node, createOscillator: node, createBiquadFilter: node, createWaveShaper: node, createBufferSource: node,
    createPeriodicWave: () => ({}),
    createBuffer(channels, length) { const data = new Float32Array(length); return { length, duration: length / 8000, getChannelData: () => data }; },
    run(seconds) {
      context.currentTime += seconds;
      for (const s of [...sources]) {
        const natural = !s.loop && s.buffer ? s.buffer.duration : Infinity;
        if ((s.end !== undefined ? s.end : natural) <= context.currentTime) { sources.delete(s); s.onended?.(); }
      }
    }
  };
  return context;
}

const audio = audioContext(), out = audio.createGain();
const synth = browser.SysWorldGameSynth.create(audio, out);
for (let i = 0; i < 80; i++) { synth.tone({ from: 440 + i, time: 0.4 }); synth.noise({ time: 0.4 }); assert.ok(synth.voices() <= 14, 'at most 14 voices'); }
const engine = synth.engine();
engine.set({ revs: 0.7, load: 0.5, gain: 0.2 });
for (const type of ['fm', 'bell', 'brass', 'pulse', 'thin', 'triangle', 'square', 'sine']) synth.tone({ type, from: 300, to: 600, time: 0.1, vibrato: 0.02, delay: 0.1 });
assert.ok(synth.voices() <= 14, 'the engine counts as voices');
const loop = synth.loop(audio.createBuffer(2, 800), { gain: 0.5 });
loop.fade(0.2, 0.3);
synth.duck(0.5, 0.3);
synth.stop();
audio.run(1); audio.run(1);
assert.equal(audio.sources.size, 0, 'no source survives stop');
assert.equal(audio.nodes.size, 0, 'no node stays connected after stop');
synth.tone({ from: 440 });
audio.run(1);
assert.ok(audio.nodes.size > 0, 'the synth can be used again');
synth.stop();
audio.run(1);
assert.equal(audio.nodes.size, 0);

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const G = browser.SysWorldGames.corallo;
assert.deepEqual([G.width, G.height], [480, 640]);
for (const sound of [true, false]) {
  const host = element('div');
  let best = 0, active = true;
  const ctx = {
    t: (key, fallback) => { assert.ok(key.startsWith('sysworld.corallo.') && fallback, 'text key with English fallback: ' + key); return fallback; },
    asset: name => '/3d/system-world/arcade/' + name, reduced: !sound, isActive: () => active, seed: 5,
    best: { get: () => best, set: v => { best = v; } },
    audio: sound ? { context: audio, out, load: async () => audio.createBuffer(2, 8000) } : null,
    synth: sound ? synth : null
  };
  G.render(host, 'w', ctx);
  await tick();
  const inst = G.inspect('w');
  for (let i = 0; i < 90; i++) G.advance('w', F);
  assert.equal(inst.mode, 'title');
  host.fire('keydown', { key: ' ' });
  assert.equal(inst.mode, 'game');
  const bot = S.bot(3, 'expert');
  const play = seconds => {
    for (let i = 0; i < seconds * 60; i++) {
      const input = bot.next(inst.sim.state, F);
      host.fire('pointermove', { clientX: input.x, clientY: 600 });
      if (input.launch) host.fire('pointerdown', { clientX: input.x, clientY: 600, button: 0 });
      G.advance('w', F);
      audio.run(F);
    }
  };
  play(30);
  assert.ok(inst.sim.state.score > 500, 'the game is played');
  host.fire('keydown', { key: 'p' });
  const held = snapshot(inst.sim.state);
  for (let i = 0; i < 60; i++) G.advance('w', F);
  assert.equal(snapshot(inst.sim.state), held, 'pause holds everything');
  host.fire('keydown', { key: 'p' });
  for (let i = 0; i < 100; i++) G.advance('w', F);
  assert.ok(!inst.paused, 'play goes on after the countdown');
  active = false;
  for (let i = 0; i < 5; i++) G.advance('w', F);
  assert.ok(inst.paused, 'pauses when the cabinet is not active');
  active = true;
  host.fire('keydown', { key: 'p' });
  for (let i = 0; i < 100; i++) G.advance('w', F);
  inst.sim.state.lives = 1;
  inst.pointer = 0;
  for (let i = 0; i < 60 * 60 && inst.sim.state.phase !== 'over'; i++) {
    inst.pointer = inst.sim.state.balls[0].x < 240 ? 440 : 40;
    inst.launch = true;
    G.advance('w', F);
  }
  assert.equal(inst.sim.state.phase, 'over');
  assert.equal(best, inst.sim.state.score, 'the high score is kept');
  for (let i = 0; i < 90; i++) G.advance('w', F);
  host.fire('keydown', { key: 'Enter' });
  assert.equal(inst.sim.state.phase, 'intro', 'Enter starts again');
  let escaped = false;
  host.fire('keydown', { key: 'Escape', stopPropagation() { escaped = true; } });
  assert.ok(!escaped, 'Escape belongs to the cabinet');
  G.dispose('w');
  audio.run(1); audio.run(1);
  assert.equal(host.listeners.length, 0, 'no listeners left');
  assert.equal(host.children.length, 0, 'no elements left');
  assert.equal(frames.size, 0, 'no frame loop left');
  assert.equal(observers, 0, 'no observer left');
  assert.equal(audio.sources.size, 0, 'no sound left');
  assert.equal(audio.nodes.size, 0, 'no audio node left');
  assert.equal(G.inspect('w'), null);
}
const idle = element('canvas'), idleCtx = { t: (k, f) => f, asset: n => n, reduced: false, best: { get: () => 100, set() {} }, audio: null, synth: null };
G.attract(idle, F, idleCtx);
await tick();
for (let i = 0; i < 60 * 20; i++) G.attract(idle, F, idleCtx);
assert.deepEqual([idle.width, idle.height], [384, 512]);
assert.equal(frames.size, 0, 'the idle cabinet is driven from outside');

console.log('coral: ok (' + checks + ' pearl positions checked, beginner level 3 in ' + reached + '/60)');
