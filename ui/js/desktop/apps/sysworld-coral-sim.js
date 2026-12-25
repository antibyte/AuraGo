// Corallo, the rules: a seeded, deterministic brick breaker. No DOM, no clock, no sound.
// window.SysWorldCoralSim.create(seed, {level}) -> {step(dt, input), state, ...}
// input: {x: pointer position or null, left, right, launch}
(function (root) {
  'use strict';
  const W = 480, H = 640, LEFT = 20, RIGHT = 460, TOP = 46;
  const COLS = 11, CELL_W = 40, CELL_H = 21, GRID_Y = 96, BRICK_W = 39, BRICK_H = 20, ROUND = 5;
  const R = 7.5, PADDLE_Y = 584, PADDLE_H = 13, TICK = 1 / 120, MAX_BALLS = 9, MAX_DROPS = 16, MAX_EVENTS = 96;
  const EDGE = 62 * Math.PI / 180, STEEP = 71 * Math.PI / 180, FLAT = 0.25;

  // p pink, o orange, y yellow, t teal, v violet, w white; upper case takes two hits.
  // # stone, @ pearl brick, $ treasure, ! electric, * crystal, u urchin (rows above and below stay free).
  const COLOURS = 'poytvw';
  const LEVELS = [
    { id: 'arch', map: [
      '...........',
      '...yyyyy...',
      '..ooooooo..',
      '.pp$ppp@pp.',
      '.tt.....tt.',
      '.vv.....vv.',
      '.ww.....ww.'] },
    { id: 'fish', map: [
      '...........',
      '....ooo....',
      '..yooooo.p.',
      '.ywyy@yoopp',
      'yyyyyyyoop.',
      '.ttt!tttopp',
      '..ttttt..p.',
      '....ttt....'] },
    { id: 'turtle', map: [
      '....yyy....',
      '....wyw....',
      'yy..yyy..yy',
      '.yyTTTTTyy.',
      '..TtototT..',
      '..Tot$toT..',
      '..Tto@otT..',
      '..TotttoT..',
      '..TtototT..',
      '.yyTTTTTyy.',
      'yy...y...yy'] },
    { id: 'waves', map: [
      'w...w...w..',
      'tw.twt.twt.',
      'ttwtttwtttw',
      '...........',
      '.o...o...o.',
      'oyo.oyo.oyo',
      'yyyoyyy@yyy',
      '...........',
      '.....u.....',
      '...........',
      'vvvvv*vvvvv'] },
    { id: 'anchor', map: [
      '....www....',
      '....w@w....',
      '....www....',
      '..ttTTTtt..',
      '.....T.....',
      'v....T....v',
      'vv...T...vv',
      'vvv..T..vvv',
      '.vv..!..vv.',
      '..vvoTovv..',
      '...ooooo...',
      '.....o.....'] },
    { id: 'starfish', map: [
      '.....p.....',
      '....pPp....',
      '....pop....',
      'ppppoOopppp',
      '.poooyooop.',
      '..ooy*yoo..',
      '..poyyyop..',
      '.pPoo.ooPp.',
      '.pp.....pp.',
      '...........',
      '##..$.@..##'] },
    { id: 'jellyfish', map: [
      '...vvvvv...',
      '..vVvvvVv..',
      '.vvwwvwwvv.',
      '.vvvvvvvvv.',
      '.!ppppppp!.',
      '...........',
      '.....u.....',
      '...........',
      '.t.w.t.w.t.',
      '.w.t.@.t.w.',
      '.t.w.t.w.t.',
      '.w...w...w.'] },
    { id: 'whale', map: [
      '...w.w.....',
      '....w......',
      '...........',
      '..tTTTTt..t',
      '.tTTTTTTt.t',
      'tTwTTTTTTtt',
      'tTTTTTTTTt.',
      'wwwwwTTT@..',
      '.wWwWwww...',
      '...........',
      '.....u.....',
      '...........',
      '###.....###'] },
    { id: 'lighthouse', map: [
      '.....#.....',
      'yy..#*#..yy',
      '....yyy....',
      'y...#w#...y',
      '....PPP....',
      '....www....',
      '....PPP....',
      '...www$w...',
      '...PPPPP...',
      '..@wwwww!..',
      '..#######..',
      'ttTttTttTtt',
      'TttTttTttTt'] },
    { id: 'crab', map: [
      'OO.......OO',
      'O.O.....O.O',
      '.OO.....OO.',
      '..o.w.w.o..',
      '...oo@oo...',
      '.oOOOOOOOo.',
      'oOOyOOOyOOo',
      'o.OOO!OOO.o',
      '..oOOOOOo..',
      '.o.o...o.o.',
      'o..o...o..o',
      '...........',
      '.....u.....'] },
    { id: 'wreck', map: [
      '.....w.....',
      '....ww.....',
      '...www.ww..',
      '..wwww.www.',
      '.....#.....',
      'OOOOO#OOOOO',
      '.O$oOoOo@O.',
      '.#OOOOOOO#.',
      '..#######..',
      '...........',
      '.....u.....',
      '...........',
      'tt*ttttt*tt',
      'TTTTTTTTTTT'] },
    { id: 'octopus', map: [
      '...PPPPP...',
      '..PPPPPPP..',
      '..PwPPPwP..',
      '..P#PPP#P..',
      '..PPP@PPP..',
      '...PPPPP...',
      '.PPP.P.PPP.',
      'P...PvP...P',
      'v.vv.v.vv.v',
      'v.v..!..v.v',
      '..v.vvv.v..',
      '...........',
      '.u.........'] },
    { id: 'maze', map: [
      'VVVVV@VVVVV',
      '#########..',
      'tTtTtTtTtTt',
      '..#########',
      'yYyYy*yYyYy',
      '#########..',
      'oOoOo!oOoOo',
      '..#########',
      'pPpPpPpPpPp',
      '...........',
      '...u.......',
      '...........',
      '##.##.##.##'] },
    { id: 'treasure', map: [
      '###########',
      '#YYYYYYYYY#',
      '#Y$y$y$y$Y#',
      '#Yy@y*y@yY#',
      '#Y$y$y$y$Y#',
      '#YYYYYYYYY#',
      '####!.!####',
      '...........',
      '.....u.....',
      '...........',
      'vVvVvVvVvVv',
      'WwWwWwWwWwW',
      'vv##vvv##vv'] }
  ];
  function random(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Swept circle against a rounded rectangle: exact time of impact as a part of (dx, dy), 2 = none.
  const hit = { t: 2, nx: 0, ny: 0 };
  function sweep(px, py, dx, dy, bx, by, bw, bh, rc, r) {
    const x0 = bx + rc, x1 = bx + bw - rc, y0 = by + rc, y1 = by + bh - rc, rad = rc + r;
    const cx = px < x0 ? x0 : px > x1 ? x1 : px, cy = py < y0 ? y0 : py > y1 ? y1 : py;
    let ox = px - cx, oy = py - cy;
    const d2 = ox * ox + oy * oy;
    if (d2 < rad * rad - 1e-7) {
      if (d2 > 1e-9) { const d = Math.sqrt(d2); ox /= d; oy /= d; } else { ox = 0; oy = py < by + bh / 2 ? -1 : 1; }
      if (dx * ox + dy * oy >= 0) return 2;
      hit.nx = ox; hit.ny = oy; return 0;
    }
    let tx0 = -Infinity, tx1 = Infinity, ty0 = -Infinity, ty1 = Infinity;
    if (dx !== 0) {
      tx0 = (x0 - rad - px) / dx; tx1 = (x1 + rad - px) / dx;
      if (tx0 > tx1) { const s = tx0; tx0 = tx1; tx1 = s; }
    } else if (px <= x0 - rad || px >= x1 + rad) return 2;
    if (dy !== 0) {
      ty0 = (y0 - rad - py) / dy; ty1 = (y1 + rad - py) / dy;
      if (ty0 > ty1) { const s = ty0; ty0 = ty1; ty1 = s; }
    } else if (py <= y0 - rad || py >= y1 + rad) return 2;
    let t = Math.max(tx0, ty0, 0);
    if (t > 1 || t > Math.min(tx1, ty1)) return 2;
    const qx = px + dx * t, qy = py + dy * t;
    const outX = qx < x0 ? x0 : qx > x1 ? x1 : null, outY = qy < y0 ? y0 : qy > y1 ? y1 : null;
    if (outX !== null && outY !== null) {
      const fx = px - outX, fy = py - outY, a = dx * dx + dy * dy, b = fx * dx + fy * dy, c = fx * fx + fy * fy - rad * rad;
      const disc = b * b - a * c;
      if (a === 0 || disc < 0 || b >= 0) return 2;
      t = Math.max(0, (-b - Math.sqrt(disc)) / a);
      if (t > 1) return 2;
      hit.nx = (fx + dx * t) / rad; hit.ny = (fy + dy * t) / rad;
      return t;
    }
    if (tx0 > ty0) { hit.nx = dx > 0 ? -1 : 1; hit.ny = 0; } else { hit.nx = 0; hit.ny = dy > 0 ? -1 : 1; }
    // Sliding out of a face it already touches is not a hit.
    return dx * hit.nx + dy * hit.ny < 0 ? t : 2;
  }

  function parse(map) {
    const bricks = [];
    for (let row = 0; row < map.length; row++) {
      for (let col = 0; col < COLS; col++) {
        let ch = map[row][col] || '.';
        if (ch === '.') continue;
        const colour = COLOURS.indexOf(ch.toLowerCase());
        let kind = 'colour', hp = 1;
        if (colour >= 0) hp = ch === ch.toLowerCase() ? 1 : 2;
        else if (ch === '#') { kind = 'stone'; hp = 3; }
        else if (ch === '@') kind = 'pearl';
        else if (ch === '$') kind = 'treasure';
        else if (ch === '!') kind = 'electric';
        else if (ch === '*') kind = 'crystal';
        else if (ch === 'u') { kind = 'urchin'; hp = 3; }
        else continue;
        bricks.push({ kind, colour, hp, max: hp, col, row, alive: true,
          x: LEFT + col * CELL_W + (CELL_W - BRICK_W) / 2, y: GRID_Y + row * CELL_H,
          w: BRICK_W, h: BRICK_H, vx: 0, min: 0, max_: 0 });
      }
    }
    // An urchin patrols the free cells of its row, never closer to a neighbour than the pearl is wide.
    const gap = 2 * R + 3;
    for (const u of bricks) {
      if (u.kind !== 'urchin') continue;
      let lo = u.col, hi = u.col;
      while (lo > 0 && (map[u.row][lo - 1] || '.') === '.') lo--;
      while (hi < COLS - 1 && (map[u.row][hi + 1] || '.') === '.') hi++;
      u.min = LEFT + lo * CELL_W + gap;
      u.max_ = LEFT + (hi + 1) * CELL_W - gap - u.w;
      u.vx = u.col * 2 < COLS ? 46 : -46;
    }
    return bricks;
  }

  const required = b => b.kind !== 'stone' && b.kind !== 'urchin';

  function create(seed, options) {
    const rng = random(seed || 1);
    const balls = [], drops = [], list = [];
    for (let i = 0; i < MAX_BALLS; i++) balls.push({ on: false, x: 0, y: 0, vx: 0, vy: 0, stuck: false, offset: 0, held: 0, fire: 0, dull: 0 });
    for (let i = 0; i < MAX_DROPS; i++) drops.push({ on: false, kind: '', x: 0, y: 0, x0: 0, t: 0 });
    for (let i = 0; i < MAX_EVENTS; i++) list.push({ type: '', x: 0, y: 0, a: 0, b: 0 });
    const state = {
      phase: 'intro', t: 0, time: 0, level: 1, levelId: '', round: 0, lives: 3, score: 0, combo: 0, bestCombo: 0,
      speed: 300, hits: 0, left: 0, idle: 0, nextLife: 20000, bricks: [], balls, drops,
      paddle: { x: W / 2, y: PADDLE_Y, w: 84, v: 0, wide: 0, magnet: 0 },
      events: { n: 0, list }
    };
    let order = [], acc = 0, wantLaunch = false;

    function emit(type, x, y, a, b) {
      const ev = state.events;
      if (ev.n >= MAX_EVENTS) return;
      const e = ev.list[ev.n++];
      e.type = type; e.x = x || 0; e.y = y || 0; e.a = a === undefined ? 0 : a; e.b = b === undefined ? 0 : b;
    }

    const baseSpeed = () => 288 + Math.min(state.level - 1, 13) * 11 + state.round * 14;
    const baseWidth = () => state.level <= 2 ? 92 : state.level <= 7 ? 82 : 72;

    function levelIndex(level) {
      if (level <= LEVELS.length) return level - 1;
      const i = (level - 1) % LEVELS.length;
      if (i === 0 || order.length !== LEVELS.length) {
        order = LEVELS.map((_, k) => k);
        for (let k = order.length - 1; k > 0; k--) { const j = Math.floor(rng() * (k + 1)); const s = order[k]; order[k] = order[j]; order[j] = s; }
      }
      return order[i];
    }

    function load(level) {
      state.level = level;
      state.round = Math.floor((level - 1) / LEVELS.length);
      const def = LEVELS[levelIndex(level)];
      state.levelId = def.id;
      state.bricks = parse(def.map);
      // Later rounds come back tougher.
      if (state.round > 0) for (const b of state.bricks) if (b.kind === 'colour' && b.hp === 1 && rng() < 0.18 * Math.min(state.round, 3)) b.hp = b.max = 2;
      state.left = state.bricks.filter(required).length;
      state.phase = 'intro'; state.t = 0; state.combo = 0; state.idle = 0;
      for (const d of drops) d.on = false;
      state.paddle.wide = 0; state.paddle.magnet = 0; state.paddle.w = baseWidth();
      serve();
      emit('level', 0, 0, level);
    }

    function serve() {
      for (const b of balls) { b.on = false; b.stuck = false; b.fire = 0; }
      const b = balls[0];
      b.on = true; b.stuck = true; b.offset = 6; b.held = 0; b.dull = 0;
      b.x = state.paddle.x + b.offset; b.y = PADDLE_Y - R; b.vx = 0; b.vy = 0;
      state.hits = 0; state.speed = baseSpeed();
    }

    function aimAngle(offset) {
      const p = state.paddle;
      const u = Math.max(-1, Math.min(1, offset / (p.w / 2)));
      const lean = Math.max(-1, Math.min(1, p.v / 900)) * 0.3;
      return Math.max(-STEEP, Math.min(STEEP, u * EDGE + lean));
    }

    function launch(b) {
      let a = aimAngle(b.offset);
      // When nothing has broken for a long while the pearl leans towards what is left.
      if (state.idle > 14) a = assist(b, a);
      b.stuck = false;
      b.vx = Math.sin(a) * state.speed; b.vy = -Math.cos(a) * state.speed;
      emit('launch', b.x, b.y);
    }

    function assist(b, a) {
      let pick = null, skip = Math.floor(rng() * Math.max(1, state.left));
      for (const k of state.bricks) if (k.alive && required(k)) { pick = k; if (skip-- <= 0) break; }
      if (!pick) return a;
      const to = Math.atan2(pick.x + pick.w / 2 - b.x, Math.max(20, b.y - pick.y));
      return Math.max(-STEEP, Math.min(STEEP, a * 0.35 + to * 0.65));
    }

    function steer(b) {
      let s = Math.hypot(b.vx, b.vy) || 1;
      let x = b.vx / s, y = b.vy / s;
      // Ten dull bounces in a row (walls and stones only) get a nudge, so no path repeats for ever.
      if (b.dull > 10) {
        const a = (rng() < 0.5 ? -1 : 1) * (0.1 + rng() * 0.16), c = Math.cos(a), n = Math.sin(a);
        const nx = x * c - y * n; y = x * n + y * c; x = nx; b.dull = 0;
      }
      if (Math.abs(y) < FLAT) {
        y = (y < 0 ? -1 : y > 0 ? 1 : (b.y > H / 2 ? -1 : 1)) * FLAT;
        x = (x < 0 ? -1 : 1) * Math.sqrt(1 - FLAT * FLAT);
      }
      s = state.speed;
      b.vx = x * s; b.vy = y * s;
    }

    function addScore(points) {
      state.score += points;
      if (state.score >= state.nextLife) {
        state.nextLife = state.nextLife < 60000 ? 60000 : state.nextLife + 60000;
        if (state.lives < 6) state.lives++;
        emit('life', state.paddle.x, PADDLE_Y);
      }
    }

    function spawnDrop(kind, x, y) {
      for (const d of drops) {
        if (d.on) continue;
        d.on = true; d.kind = kind; d.x = d.x0 = x; d.y = y; d.t = rng() * 6;
        emit('drop', x, y);
        return;
      }
    }

    function freeBall() { for (const b of balls) if (!b.on) return b; return null; }

    function spawnBall(x, y, angle) {
      const b = freeBall();
      if (!b) return;
      b.on = true; b.stuck = false; b.fire = 0; b.dull = 0; b.x = x; b.y = y;
      b.vx = Math.sin(angle) * state.speed; b.vy = -Math.cos(angle) * state.speed;
    }

    function destroy(k, by) {
      k.alive = false; k.hp = 0;
      state.combo++; state.idle = 0;
      if (state.combo > state.bestCombo) state.bestCombo = state.combo;
      const worth = k.kind === 'colour' ? 50 + (5 - k.colour) * 10 + (k.max > 1 ? 50 : 0)
        : k.kind === 'stone' ? 20 : k.kind === 'urchin' ? 300 : 150;
      const points = worth * (1 + Math.min(4, Math.floor((state.combo - 1) / 4)));
      addScore(points);
      const cx = k.x + k.w / 2, cy = k.y + k.h / 2;
      emit('break', cx, cy, state.bricks.indexOf(k), points);
      if (required(k)) state.left--;
      if (k.kind === 'pearl') {
        // The second pearl leaves the shell downwards and a little to one side.
        const b = freeBall();
        if (b) { spawnBall(cx, cy, (rng() < 0.5 ? -1 : 1) * (Math.PI - 0.5 - rng() * 0.4)); emit('pearl', cx, cy); }
      } else if (k.kind === 'treasure') {
        for (let i = 0; i < 6; i++) spawnDrop('coin', Math.max(LEFT + 14, Math.min(RIGHT - 14, cx + (i - 2.5) * 17)), cy - 4 - (i % 3) * 16);
        emit('treasure', cx, cy);
      } else if (k.kind === 'electric' && by !== 'electric') {
        // The loop takes every other jellyfish of the row with it, so one strike is enough.
        emit('electric', cx, cy, k.row);
        for (const o of state.bricks) if (o.alive && o.row === k.row) destroy(o, 'electric');
      } else if (k.kind === 'crystal') {
        for (const b of balls) if (b.on) b.fire = 4.5;
        emit('fire', cx, cy);
      }
      if (by !== 'electric' && rng() < (k.kind === 'colour' ? 0.12 : 0)) {
        const roll = rng();
        spawnDrop(roll < 0.34 ? 'multi' : roll < 0.64 ? 'wide' : roll < 0.93 ? 'magnet' : 'heart', cx, cy);
      }
    }

    function damage(k, b) {
      const i = state.bricks.indexOf(k);
      if (b.fire > 0) { destroy(k, 'fire'); return; }
      k.hp--;
      if (k.hp > 0) emit(k.kind === 'urchin' ? 'urchin' : k.kind === 'stone' ? 'stone' : 'crack', b.x, b.y, i);
      else destroy(k, 'ball');
      state.hits++;
      state.speed = Math.min(baseSpeed() * 1.42, baseSpeed() * (1 + state.hits * 0.009));
    }

    function reflect(b, nx, ny) {
      const d = b.vx * nx + b.vy * ny;
      if (d < 0) { b.vx -= 2 * d * nx; b.vy -= 2 * d * ny; }
    }

    function moveBall(b, dt) {
      const p = state.paddle;
      let remaining = dt;
      for (let pass = 0; pass < 8 && remaining > 1e-7; pass++) {
        const dx = b.vx * remaining, dy = b.vy * remaining;
        let best = 2, nx = 0, ny = 0, target = null, what = '';
        if (dx < 0 && b.x + dx < LEFT + R) { const t = Math.max(0, (LEFT + R - b.x) / dx); if (t < best) { best = t; nx = 1; ny = 0; what = 'wall'; } }
        if (dx > 0 && b.x + dx > RIGHT - R) { const t = Math.max(0, (RIGHT - R - b.x) / dx); if (t < best) { best = t; nx = -1; ny = 0; what = 'wall'; } }
        if (dy < 0 && b.y + dy < TOP + R) { const t = Math.max(0, (TOP + R - b.y) / dy); if (t < best) { best = t; nx = 0; ny = 1; what = 'wall'; } }
        const minX = Math.min(b.x, b.x + dx) - R - 2, maxX = Math.max(b.x, b.x + dx) + R + 2;
        const minY = Math.min(b.y, b.y + dy) - R - 2, maxY = Math.max(b.y, b.y + dy) + R + 2;
        for (const k of state.bricks) {
          if (!k.alive || k.y > maxY || k.y + k.h < minY || k.x > maxX + 2 || k.x + k.w < minX - 2) continue;
          // Against a moving urchin the pearl is swept in the urchin's own frame.
          const t = sweep(b.x, b.y, dx - k.vx * remaining, dy, k.x, k.y, k.w, k.h, k.kind === 'urchin' ? 9 : ROUND, R);
          if (t < best) { best = t; nx = hit.nx; ny = hit.ny; target = k; what = 'brick'; }
        }
        if (b.vy > 0 && maxY >= PADDLE_Y) {
          const t = sweep(b.x, b.y, dx, dy, p.x - p.w / 2, PADDLE_Y, p.w, PADDLE_H, 6, R);
          if (t < best) { best = t; nx = hit.nx; ny = hit.ny; what = 'paddle'; target = null; }
        }
        if (best > 1) { b.x += dx; b.y += dy; break; }
        b.x += dx * best; b.y += dy * best;
        remaining *= 1 - best;
        if (what === 'brick' && b.fire > 0) { damage(target, b); continue; }
        if (what === 'paddle') {
          if (ny < -0.25) { paddleHit(b); break; }
          reflect(b, nx, ny); b.vy = Math.abs(b.vy); emit('wall', b.x, b.y);
          continue;
        }
        if (what === 'wall') { reflect(b, nx, ny); b.dull++; emit('wall', b.x, b.y); steer(b); continue; }
        reflect(b, nx, ny);
        if (target.kind === 'urchin') {
          // Spines: the pearl leaves at a slightly wrong angle and takes some of the urchin's way.
          const a = (rng() - 0.5) * 0.7, c = Math.cos(a), s = Math.sin(a), vx = b.vx * c - b.vy * s;
          b.vy = b.vx * s + b.vy * c; b.vx = vx + target.vx * 0.6;
          if (b.vx * nx + b.vy * ny < 0) reflect(b, nx, ny);
        }
        if (target.kind === 'stone' || target.kind === 'urchin') b.dull++; else b.dull = 0;
        damage(target, b);
        steer(b);
      }
      // Rounding and moving urchins may never push a pearl out of the water.
      if (b.x < LEFT + R) b.x = LEFT + R;
      if (b.x > RIGHT - R) b.x = RIGHT - R;
      if (b.y < TOP + R) b.y = TOP + R;
      // Anything an urchin has run into is set free again.
      for (const k of state.bricks) {
        if (!k.alive || k.kind !== 'urchin') continue;
        if (sweep(b.x, b.y, b.x < k.x + k.w / 2 ? 1 : -1, b.y < k.y + k.h / 2 ? 1 : -1, k.x, k.y, k.w, k.h, 9, R) === 0) {
          const cx = Math.max(k.x + 9, Math.min(k.x + k.w - 9, b.x)), cy = Math.max(k.y + 9, Math.min(k.y + k.h - 9, b.y));
          const d = Math.hypot(b.x - cx, b.y - cy) || 1, nx = (b.x - cx) / d, ny = (b.y - cy) / d;
          b.x = cx + nx * (9 + R); b.y = cy + ny * (9 + R);
          reflect(b, nx, ny); steer(b);
        }
      }
    }

    function paddleHit(b) {
      const p = state.paddle;
      b.offset = Math.max(-p.w / 2, Math.min(p.w / 2, b.x - p.x));
      b.y = PADDLE_Y - R; b.dull = 0;
      state.combo = 0;
      if (p.magnet > 0) { b.stuck = true; b.held = 0; b.vx = b.vy = 0; emit('stick', b.x, b.y); return; }
      let a = aimAngle(b.offset);
      if (state.idle > 14) a = assist(b, a);
      b.vx = Math.sin(a) * state.speed; b.vy = -Math.cos(a) * state.speed;
      emit('paddle', b.x, b.y, b.offset / (p.w / 2));
    }

    function movePaddle(input, dt) {
      const p = state.paddle, before = p.x;
      const want = p.wide > 0 ? baseWidth() * 1.5 : baseWidth();
      p.w += Math.max(-220 * dt, Math.min(220 * dt, want - p.w));
      if (input && typeof input.x === 'number') {
        const d = input.x - p.x, max = 2600 * dt;
        p.x += d > max ? max : d < -max ? -max : d;
        p.v += ((p.x - before) / dt - p.v) * Math.min(1, dt * 30);
      } else {
        const dir = input ? (input.right ? 1 : 0) - (input.left ? 1 : 0) : 0;
        if (dir) {
          // A turn-around starts at once, then builds up to full speed.
          if (p.v * dir < 0) p.v = 0;
          p.v = dir * Math.min(640, Math.max(170, Math.abs(p.v)) + 3200 * dt);
        } else {
          p.v *= Math.max(0, 1 - dt * 22);
        }
        p.x += p.v * dt;
      }
      const lo = LEFT + p.w / 2, hi = RIGHT - p.w / 2;
      if (p.x < lo) { p.x = lo; if (p.v < 0) p.v = 0; }
      if (p.x > hi) { p.x = hi; if (p.v > 0) p.v = 0; }
    }

    function tick(input, launchNow) {
      const dt = TICK, p = state.paddle;
      state.t += dt; state.time += dt;
      if (state.phase === 'over') return;
      movePaddle(input, dt);
      for (const k of state.bricks) {
        if (!k.alive || k.kind !== 'urchin') continue;
        k.x += k.vx * dt;
        if (k.x < k.min) { k.x = k.min; k.vx = Math.abs(k.vx); }
        if (k.x > k.max_) { k.x = Math.max(k.min, k.max_); k.vx = -Math.abs(k.vx); }
      }
      if (state.phase === 'clear') {
        for (const d of drops) if (d.on && d.kind === 'coin') { d.x += (p.x - d.x) * dt * 5; d.y += 380 * dt; if (d.y >= PADDLE_Y) { d.on = false; addScore(100); emit('coin', d.x, PADDLE_Y); } }
        if (state.t >= 2.8) load(state.level + 1);
        return;
      }
      if (state.phase === 'intro') {
        if (state.t >= 2.1 || (launchNow && state.t > 0.35)) { state.phase = 'serve'; state.t = 0; launchNow = false; }
      }
      state.idle += state.phase === 'play' ? dt : 0;
      if (p.wide > 0) p.wide -= dt;
      if (p.magnet > 0) p.magnet -= dt;
      let alive = 0;
      for (const b of balls) {
        if (!b.on) continue;
        if (b.fire > 0) b.fire -= dt;
        if (b.stuck) {
          b.offset = Math.max(-p.w / 2 + 4, Math.min(p.w / 2 - 4, b.offset));
          b.x = Math.max(LEFT + R, Math.min(RIGHT - R, p.x + b.offset)); b.y = PADDLE_Y - R; b.held += dt;
          if (state.phase !== 'intro' && (launchNow || b.held > (state.phase === 'serve' ? 9 : 2.6))) {
            launch(b);
            if (state.phase === 'serve') { state.phase = 'play'; state.t = 0; }
          }
          alive++;
          continue;
        }
        // The pearl keeps the current pace even between bounces.
        const s = Math.hypot(b.vx, b.vy) || 1, f = state.speed / s;
        b.vx *= f; b.vy *= f;
        moveBall(b, dt);
        // A paddle moving sideways into a low pearl lifts it instead of swallowing it.
        if (!b.stuck && b.y > PADDLE_Y - R + 0.5 && b.y < PADDLE_Y + 5 && Math.abs(b.x - p.x) < p.w / 2 + R * 0.7 && b.vy > 0) paddleHit(b);
        if (b.y > H + 14) { b.on = false; emit('drain', b.x, H); continue; }
        alive++;
      }
      for (const d of drops) {
        if (!d.on) continue;
        d.t += dt;
        const coin = d.kind === 'coin';
        d.y += (coin ? 150 : 92) * dt;
        d.x = Math.max(LEFT + 14, Math.min(RIGHT - 14, d.x0 + Math.sin(d.t * 3.1) * (coin ? 3 : 9)));
        if (d.y > PADDLE_Y - 12 && d.y < PADDLE_Y + 18 && Math.abs(d.x - p.x) < p.w / 2 + 11) {
          d.on = false; take(d);
        } else if (d.y > H + 20) d.on = false;
      }
      if (state.left <= 0 && state.phase !== 'intro') {
        state.phase = 'clear'; state.t = 0;
        for (const b of balls) b.on = false;
        for (const d of drops) if (d.kind !== 'coin') d.on = false;
        p.wide = 0; p.magnet = 0;
        const bonus = 500 + state.lives * 250;
        addScore(bonus);
        emit('clear', W / 2, H / 2, bonus);
      } else if (!alive) {
        state.lives--;
        state.combo = 0;
        for (const d of drops) d.on = false;
        p.wide = 0; p.magnet = 0;
        emit('lose', p.x, PADDLE_Y);
        if (state.lives <= 0) { state.lives = 0; state.phase = 'over'; state.t = 0; emit('over'); }
        else { state.phase = 'serve'; state.t = 0; serve(); }
      }
    }

    function take(d) {
      const p = state.paddle;
      if (d.kind === 'coin') { addScore(100); emit('coin', d.x, d.y); return; }
      addScore(200);
      emit('catch', d.x, d.y, d.kind);
      if (d.kind === 'wide') p.wide = 16;
      else if (d.kind === 'magnet') p.magnet = 14;
      else if (d.kind === 'heart') { if (state.lives < 6) state.lives++; }
      else if (d.kind === 'multi') {
        const now = balls.filter(b => b.on);
        for (const b of now) {
          if (b.stuck) { launch(b); if (state.phase === 'serve') { state.phase = 'play'; state.t = 0; } }
          const a = Math.atan2(b.vx, -b.vy);
          spawnBall(b.x, b.y, a - 0.42); spawnBall(b.x, b.y, a + 0.42);
          const fire = b.fire;
          for (const o of balls) if (o.on && o.x === b.x && o.y === b.y) o.fire = fire;
        }
      }
    }

    function step(dt, input) {
      state.events.n = 0;
      if (input && input.launch) wantLaunch = true;
      acc += Math.max(0, Math.min(0.1, dt || 0));
      while (acc >= TICK - 1e-9) {
        acc -= TICK;
        tick(input, wantLaunch);
        wantLaunch = false;
      }
      return state;
    }

    load(Math.max(1, (options && options.level) | 0 || 1));
    return { step, state, load };
  }

  // The computer player, for the attract screen and the tests. skill: 'expert' | 'demo' | 'beginner'.
  function bot(seed, skill) {
    const rng = random((seed || 1) * 7919 + 13);
    const beginner = skill === 'beginner';
    const lag = beginner ? 0.24 : skill === 'demo' ? 0.05 : 0;
    const slop = beginner ? 41 : skill === 'demo' ? 7 : 2;
    const pace = beginner ? 400 : skill === 'demo' ? 820 : 2400;
    const input = { x: W / 2, left: false, right: false, launch: false };
    let wait = 0, goal = W / 2, shown = W / 2, error = 0, aim = 0, aimed = null, falling = false;

    function landing(b) {
      const lo = LEFT + R, span = RIGHT - LEFT - 2 * R;
      let t = b.vy > 0 ? (PADDLE_Y - R - b.y) / b.vy : (b.y - TOP - R + PADDLE_Y - TOP - 2 * R) / Math.max(40, -b.vy);
      let x = (b.x + b.vx * t - lo) % (2 * span);
      if (x < 0) x += 2 * span;
      return lo + (x > span ? 2 * span - x : x);
    }

    function next(state, dt) {
      let ball = null, soon = Infinity;
      for (const b of state.balls) {
        if (!b.on || b.stuck) continue;
        const t = b.vy > 0 ? (PADDLE_Y - b.y) / b.vy : 3 + b.y / 600;
        if (t >= -0.02 && t < soon) { soon = t; ball = b; }
      }
      input.launch = false;
      wait -= dt;
      if (ball) {
        const down = ball.vy > 0;
        if (down && !falling) {
          // A new approach: pick something to shoot at and a fresh human error.
          // A clumsy hand gets worse as the pearl gets faster.
          error = (rng() - 0.5) * 2 * slop * (beginner ? (state.speed / 300) ** 2 : 1);
          const open = state.bricks.filter(k => k.alive && required(k));
          aimed = open.length ? open[Math.floor(rng() * open.length)] : null;
        }
        falling = down;
        if (wait <= 0) {
          wait = lag;
          const lx = landing(ball);
          aim = 0;
          if (aimed && !beginner) {
            const a = Math.atan2(aimed.x + aimed.w / 2 - lx, PADDLE_Y - aimed.y);
            aim = Math.max(-0.82, Math.min(0.82, a / EDGE)) * state.paddle.w / 2;
          } else if (beginner) aim = (rng() - 0.5) * state.paddle.w * 0.5;
          goal = lx - aim + error;
          // Catch a bubble when the pearl leaves time for it.
          if (soon > 0.7) for (const d of state.drops) if (d.on && d.y > 320 && (PADDLE_Y - d.y) / 92 < soon * 0.8) goal = d.x;
        }
      } else {
        input.launch = state.phase !== 'clear' && rng() < dt * (beginner ? 0.8 : 2.5);
        goal = W / 2 + Math.sin(state.time * 1.3) * 90;
        falling = false;
      }
      if (!ball) for (const d of state.drops) if (d.on && d.y > 260) goal = d.x;
      let held = false;
      for (const b of state.balls) if (b.on && b.stuck) held = true;
      if (held) input.launch = rng() < dt * (beginner ? 1.2 : 3);
      const d = goal - shown, max = pace * dt;
      shown += d > max ? max : d < -max ? -max : d;
      input.x = shown;
      return input;
    }
    return { next };
  }

  const api = Object.freeze({
    create, bot, LEVELS: Object.freeze(LEVELS), parse, sweep, required,
    W, H, LEFT, RIGHT, TOP, COLS, CELL_W, CELL_H, GRID_Y, R, ROUND, PADDLE_Y, PADDLE_H, TICK
  });
  root.SysWorldCoralSim = api;
})(typeof window !== 'undefined' ? window : globalThis);
