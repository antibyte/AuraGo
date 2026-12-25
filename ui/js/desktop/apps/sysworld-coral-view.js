// Corallo, the picture: effects, the playfield, its moving things and the screens between rounds.
(function (root) {
  'use strict';
  const P = root.SysWorldCoralParts;

  const W = P.W, H = P.H, TAU = P.TAU, Sim = P.Sim, roundRect = P.roundRect, SHARD_COLOURS = P.SHARD_COLOURS;
  const BRICK_COLOURS = P.BRICK_COLOURS;


  function createEffects() {
    const parts = [];
    for (let i = 0; i < 320; i++) parts.push({ on: false, kind: 0, x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, rot: 0, vr: 0, size: 1, image: null, sx: 0, sy: 0, sw: 0, sh: 0, colour: '#fff', text: '', ink: 'white' });
    const trails = [];
    for (let i = 0; i < 9; i++) trails.push({ n: 0, head: 0, x: new Float32Array(14), y: new Float32Array(14) });
    let cursor = 0;
    const fx = {
      parts, trails, shake: 0, stop: 0, flash: 0, bolt: 0, boltY: 0, bump: new Map(), paddleDip: 0, paddleGlow: 0,
      time: 0, comboPop: 0,
      add(kind, x, y, vx, vy, life, size) {
        // The pool is a ring: the oldest piece gives way.
        const p = parts[cursor];
        cursor = (cursor + 1) % parts.length;
        p.on = true; p.kind = kind; p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.life = p.max = life; p.size = size;
        p.rot = 0; p.vr = 0; p.image = null; p.text = '';
        return p;
      },
      clear() {
        for (const p of parts) p.on = false;
        for (const t of trails) t.n = 0;
        fx.bump.clear(); fx.shake = fx.stop = fx.flash = fx.bolt = fx.paddleDip = fx.paddleGlow = 0;
      },
      update(dt) {
        fx.time += dt;
        fx.shake = Math.max(0, fx.shake - dt * 16); fx.flash = Math.max(0, fx.flash - dt * 3.2);
        fx.bolt = Math.max(0, fx.bolt - dt); fx.paddleDip = Math.max(0, fx.paddleDip - dt * 26);
        fx.paddleGlow = Math.max(0, fx.paddleGlow - dt * 4); fx.comboPop = Math.max(0, fx.comboPop - dt * 5);
        for (const p of parts) {
          if (!p.on) continue;
          p.life -= dt;
          if (p.life <= 0) { p.on = false; continue; }
          if (p.kind === 0) { p.vy += 420 * dt; p.vx *= 1 - dt * 1.6; p.vy *= 1 - dt * 1.3; }
          else if (p.kind === 1) { p.vy -= 70 * dt; p.vx *= 1 - dt * 3; p.vy *= 1 - dt * 1.5; p.x += Math.sin(fx.time * 9 + p.size * 7) * dt * 9; }
          else if (p.kind === 2) { p.vx *= 1 - dt * 5; p.vy *= 1 - dt * 5; }
          else if (p.kind === 3) p.vy *= 1 - dt * 2.6;
          p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
        }
        for (const [key, b] of fx.bump) { b.t -= dt; if (b.t <= 0) fx.bump.delete(key); }
      }
    };
    return fx;
  }

  // Turns what the rules report into things to see.
  function react(fx, stage, state, reduced, words) {
    const ev = state.events, rand = Math.random;
    let struck = 0, total = 0, struckY = 0;
    for (let i = 0; i < ev.n; i++) {
      const e = ev.list[i];
      if (e.type === 'break') {
        const k = state.bricks[e.a];
        if (!k) continue;
        const image = stage.sprite(spriteName(k, true), 39, k.kind === 'urchin' ? 23 : 20);
        const pw = image.width / 3, ph = image.height / 2;
        for (let n = 0; n < 6; n++) {
          const cx = n % 3, cy = n >> 3 ? 1 : n > 2 ? 1 : 0;
          const p = fx.add(0, k.x + 6.5 + cx * 13, k.y + 5 + cy * 10, (cx - 1) * (60 + rand() * 80) + (rand() - 0.5) * 50,
            (cy ? 20 : -130) - rand() * 90, 0.55 + rand() * 0.35, 1);
          p.image = image; p.sx = cx * pw; p.sy = cy * ph; p.sw = pw; p.sh = ph; p.vr = (rand() - 0.5) * 13;
        }
        const colour = k.kind === 'colour' ? BRICK_COLOURS[k.colour] : SHARD_COLOURS[k.kind];
        for (let n = 0; n < 7; n++) {
          const a = rand() * TAU, v = 60 + rand() * 170;
          fx.add(2, e.x, e.y, Math.cos(a) * v, Math.sin(a) * v, 0.24 + rand() * 0.22, 1.4 + rand() * 2.2).colour = n < 3 ? '#ffffff' : colour;
        }
        for (let n = 0; n < 4; n++) fx.add(1, e.x + (rand() - 0.5) * 30, e.y + (rand() - 0.5) * 12, (rand() - 0.5) * 50, -20 - rand() * 40, 0.7 + rand() * 0.8, 3 + rand() * 7);
        fx.add(4, e.x, e.y, 0, 0, 0.18, 1);
        if (struck) total += e.b;
        else {
          const t = fx.add(3, e.x, e.y - 4, 0, -52, 0.75, state.combo > 8 ? 1.6 : 1.25);
          t.text = String(e.b); t.ink = state.combo > 8 ? 'pink' : state.combo > 4 ? 'gold' : 'white';
        }
        fx.comboPop = 1;
        if (!reduced) fx.shake = Math.min(3.2, fx.shake + 0.8);
        if (state.left === 0 && !reduced) fx.stop = 0.14;
      } else if (e.type === 'crack' || e.type === 'stone' || e.type === 'urchin') {
        fx.bump.set(e.a, { t: 0.16, x: state.bricks[e.a] && e.x < state.bricks[e.a].x + 20 ? 1 : -1, y: state.bricks[e.a] && e.y < state.bricks[e.a].y + 10 ? 1 : -1 });
        for (let n = 0; n < 5; n++) {
          const p = fx.add(2, e.x, e.y, (rand() - 0.5) * 190, (rand() - 0.5) * 190, 0.2 + rand() * 0.15, 1.2 + rand() * 1.5);
          p.colour = e.type === 'stone' ? '#c9d6d8' : e.type === 'urchin' ? '#d79cff' : '#fff6d8';
        }
      } else if (e.type === 'wall') {
        for (let n = 0; n < 3; n++) fx.add(1, e.x + (rand() - 0.5) * 8, e.y, (rand() - 0.5) * 40, -10 - rand() * 30, 0.4 + rand() * 0.4, 2 + rand() * 3);
      } else if (e.type === 'paddle' || e.type === 'stick') {
        fx.paddleDip = 5; fx.paddleGlow = 1;
        for (let n = 0; n < 6; n++) fx.add(1, e.x + (rand() - 0.5) * 24, e.y + 8, (rand() - 0.5) * 90, -20 - rand() * 60, 0.5 + rand() * 0.5, 2 + rand() * 4);
      } else if (e.type === 'electric') {
        fx.bolt = 0.5; fx.boltY = e.y; struck = 1; struckY = e.y;
        if (!reduced) { fx.flash = 0.55; fx.shake = 4; fx.stop = 0.09; }
      } else if (e.type === 'fire') {
        if (!reduced) { fx.flash = 0.3; fx.stop = 0.07; }
      } else if (e.type === 'catch') {
        fx.paddleGlow = 1;
        const t = fx.add(3, Math.max(100, Math.min(W - 100, e.x)), e.y - 30, 0, -40, 1.1, 1.9);
        t.text = words(e.a); t.ink = e.a === 'heart' ? 'pink' : 'cyan';
      } else if (e.type === 'coin') {
        for (let n = 0; n < 4; n++) fx.add(2, e.x, e.y, (rand() - 0.5) * 120, -rand() * 120, 0.3, 1.6).colour = '#ffe27a';
        const t = fx.add(3, e.x, e.y - 16, 0, -46, 0.6, 1.2);
        t.text = '100'; t.ink = 'gold';
      } else if (e.type === 'life') {
        const t = fx.add(3, W / 2, 440, 0, -24, 1.8, 2.6);
        t.text = words('extra'); t.ink = 'pink';
      } else if (e.type === 'lose') {
        if (!reduced) { fx.shake = 6; fx.stop = 0.12; }
        for (let n = 0; n < 34; n++) fx.add(1, e.x + (rand() - 0.5) * 70, H - rand() * 30, (rand() - 0.5) * 90, -60 - rand() * 220, 0.8 + rand() * 1.1, 3 + rand() * 9);
      } else if (e.type === 'level') {
        fx.clear();
      }
    }
    if (total) {
      const t = fx.add(3, W / 2, struckY + 18, 0, -30, 1.2, 3);
      t.text = String(total); t.ink = 'cyan';
    }
  }

  function spriteName(k, broken) {
    if (k.kind === 'colour') return 'b' + k.colour + (broken || (k.max > 1 && k.hp < k.max) ? '-cracked' : '-whole');
    if (k.kind === 'pearl') return 'pearl-brick';
    return k.kind;
  }

  // ---------------------------------------------------------------- the picture
  // view: {calm (no rays and caustics), reduced, lean}
  function drawWorld(g, stage, state, fx, view) {
    const S = Sim(), t = fx.time, p = state.paddle;
    const lean = view.reduced ? 0 : (p.x - W / 2) / W;
    g.drawImage(stage.back, -10 - lean * 12, -6 + (view.reduced ? 0 : Math.sin(t * 0.4) * 2), W + 20, H + 12);

    if (!view.calm) {
      g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 4; i++) {
        g.save();
        g.translate(110 + i * 92 - lean * (10 + i * 3), 34);
        g.rotate(-0.16 + i * 0.09 + (view.reduced ? 0 : Math.sin(t * 0.21 + i * 1.9) * 0.05));
        g.globalAlpha = view.reduced ? 0.4 : 0.3 + 0.24 * Math.sin(t * 0.55 + i * 2.3);
        g.drawImage(stage.ray, -45, 0, 90, 460);
        g.restore();
      }
      const drift = view.reduced ? 0 : t * 9;
      g.globalAlpha = 0.26; g.drawImage(stage.surface, -((drift) % 256), 44, W + 256, 150);
      g.globalAlpha = 0.16; g.drawImage(stage.surface, -((256 - drift * 0.7 % 256) % 256), 52, W + 256, 150);
      g.globalAlpha = 0.34; g.drawImage(stage.sand, -((drift * 0.8) % 256), H - 74, W + 256, 74);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    }

    g.drawImage(stage.left, 0, 0, 46, H);
    g.drawImage(stage.right, W - 46, 0, 46, H);

    // Plankton and bubbles, placed by formula so nothing has to be stored.
    if (!view.reduced) {
      g.fillStyle = '#bdf6ea';
      for (let i = 0; i < (view.calm ? 18 : 46); i++) {
        const x = (i * 97.3 + t * (3 + i % 5) + Math.sin(t * 0.7 + i) * 8) % 440 + 20;
        const y = 640 - (i * 53.7 + t * (5 + i % 7)) % 594;
        g.globalAlpha = 0.14 + (i % 4) * 0.07;
        const s = i % 9 === 0 ? 2.2 : 1.2;
        g.fillRect(x - lean * (6 + i % 3 * 8), y, s, s);
      }
      for (let i = 0; i < (view.calm ? 6 : 13); i++) {
        const speed = 22 + i % 4 * 11, y = 660 - (i * 131 + t * speed) % 620;
        const x = (i % 2 ? 40 + i * 9 % 90 : 440 - i * 13 % 100) + Math.sin(t * 1.7 + i * 2) * 5;
        const s = 4 + i % 5 * 2;
        g.globalAlpha = 0.5;
        g.drawImage(stage.bubble, x, y, s, s);
      }
      g.globalAlpha = 1;
    }

    // Shadows first, all in one go, so the wall reads as one solid thing floating in front of the water.
    g.fillStyle = 'rgba(0,9,22,.46)';
    g.beginPath();
    for (const k of state.bricks) if (k.alive && k.kind !== 'urchin') g.rect(k.x + 3, k.y + 5, k.w - 1, k.h - 1);
    g.fill();

    const appear = state.phase === 'intro' && !view.reduced ? state.t : 9;
    for (let i = 0; i < state.bricks.length; i++) {
      const k = state.bricks[i];
      if (!k.alive) continue;
      let x = k.x, y = k.y;
      if (appear < 1) {
        // The wall drifts in row by row.
        const a = Math.max(0, Math.min(1, (appear - k.row * 0.035 - Math.abs(k.col - 5) * 0.012) / 0.45));
        if (a <= 0) continue;
        g.globalAlpha = a;
        y -= (1 - a) * (1 - a) * 46;
      }
      const bump = fx.bump.get(i);
      if (bump) { const s = Math.sin(bump.t / 0.16 * Math.PI) * 2.4; x += bump.x * s * 0.6; y += bump.y * s; }
      if (k.kind === 'urchin') {
        const wob = Math.sin(t * 7 + i) * 0.8;
        g.globalAlpha = 0.5; g.drawImage(stage.shade, x + 4, y + 10, 36, 18); g.globalAlpha = 1;
        g.drawImage(stage.sprite('urchin', 39, 23), x - wob / 2, y - 1.5 + wob / 2, 39 + wob, 23 - wob);
        g.strokeStyle = 'rgba(190,150,255,.22)'; g.lineWidth = 1;
        g.beginPath(); g.moveTo(k.min + 4, y + 23); g.lineTo(k.max_ + 35, y + 23); g.stroke();
        continue;
      }
      if (k.kind !== 'colour' && k.kind !== 'stone') {
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha *= 0.3 + 0.25 * Math.sin(t * 3.4 + i);
        g.drawImage(k.kind === 'treasure' ? stage.warm : k.kind === 'pearl' ? stage.rose : stage.violet, x - 9, y - 12, 57, 44);
        g.globalAlpha = 1;
        g.globalCompositeOperation = 'source-over';
      }
      g.drawImage(stage.sprite(spriteName(k), 39, 20), x, y, 39, 20);
      if (k.kind === 'colour' && k.max > 1 && k.hp > 1) g.drawImage(stage.clasp, x, y, 39, 20);
      if (k.kind === 'stone' && k.hp < k.max) g.drawImage(stage.cracks[k.max - k.hp - 1], x, y, 39, 20);
      if (k.kind === 'electric' && !view.reduced && (t * 7 + i | 0) % 5 === 0) {
        g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.35; g.drawImage(stage.flash, x, y, 39, 20);
        g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      }
      if (bump) { g.globalAlpha = Math.min(1, bump.t * 5); g.drawImage(stage.flash, x, y, 39, 20); }
      g.globalAlpha = 1;
      // A glint walks across the wall now and then.
      if (!view.reduced && k.kind === 'colour') {
        const glint = (t * 190 - k.col * 40 - k.row * 26) % 2100;
        if (glint > 0 && glint < 40) {
          g.globalCompositeOperation = 'lighter'; g.globalAlpha = Math.sin(glint / 40 * Math.PI) * 0.34;
          g.drawImage(stage.flash, x, y, 39, 20);
          g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
        }
      }
    }

    // Lightning across the struck row.
    if (fx.bolt > 0) {
      const a = Math.min(1, fx.bolt * 3);
      g.globalCompositeOperation = 'lighter';
      g.lineJoin = 'round';
      for (let n = 0; n < 3; n++) {
        const seed = Math.floor(t * 24) * 13 + n * 101;
        g.beginPath(); g.moveTo(S.LEFT, fx.boltY);
        for (let x = S.LEFT + 11, j = 0; x < S.RIGHT; x += 11, j++) {
          const noise = Math.sin((seed + j) * 12.9898) * 43758.5453;
          g.lineTo(x, fx.boltY + (noise - Math.floor(noise) - 0.5) * (n ? 30 : 14));
        }
        g.lineTo(S.RIGHT, fx.boltY);
        g.strokeStyle = n ? 'rgba(90,170,255,' + 0.55 * a + ')' : 'rgba(80,150,255,' + 0.35 * a + ')';
        g.lineWidth = n ? 2 : 11; g.stroke();
        g.strokeStyle = 'rgba(240,252,255,' + 0.9 * a + ')'; g.lineWidth = n ? 0.7 : 1.8; g.stroke();
      }
      g.globalAlpha = a;
      for (let x = S.LEFT; x < S.RIGHT; x += 62) g.drawImage(stage.violet, x - 6, fx.boltY - 30, 74, 60);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    }

    if (view.title) return;
    drawPaddle(g, stage, state, fx, view);
    drawDrops(g, stage, state, fx, view);
    drawBalls(g, stage, state, fx, view);
    drawParts(g, stage, fx);

  }

  function drawPaddle(g, stage, state, fx, view) {
    const p = state.paddle, long = p.w > 104, t = fx.time;
    if (state.phase === 'over') return;
    const w = p.w * 1.1, h = long ? p.w * 0.36 : p.w * 0.5;
    const tilt = Math.max(-0.09, Math.min(0.09, p.v / 5200));
    const flap = view.reduced ? 0 : Math.sin(t * 4.2) * 0.045;
    g.globalAlpha = 0.45; g.drawImage(stage.shade, p.x - p.w * 0.55, H - 24, p.w * 1.1, 16); g.globalAlpha = 1;
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.2 + fx.paddleGlow * 0.5;
    g.drawImage(stage.violet, p.x - p.w * 0.72, p.y - 16, p.w * 1.44, 46);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    g.save();
    g.translate(p.x, p.y + fx.paddleDip + h * 0.4);
    g.rotate(tilt);
    g.scale(1, 1 + flap);
    g.drawImage(stage.sprite(long ? 'paddle-long' : 'paddle', long ? 132 : 94, long ? 45 : 44), -w / 2, -h * 0.5, w, h);
    g.restore();
    if (p.magnet > 0 && (p.magnet > 3 || (t * 8 | 0) % 2)) {
      g.globalCompositeOperation = 'lighter';
      g.lineWidth = 1.6;
      for (let i = 0; i < 3; i++) {
        const lift = (t * 26 + i * 7) % 21;
        g.strokeStyle = i % 2 ? 'rgba(255,90,110,' + (1 - lift / 21) + ')' : 'rgba(120,200,255,' + (1 - lift / 21) + ')';
        g.beginPath(); g.ellipse(p.x, p.y - 2 - lift, p.w * 0.46 - lift * 0.7, 5, 0, Math.PI * 1.08, Math.PI * 1.92); g.stroke();
      }
      g.globalCompositeOperation = 'source-over';
    }
  }

  function drawDrops(g, stage, state, fx, view) {
    for (const d of state.drops) {
      if (!d.on) continue;
      if (d.kind === 'coin') {
        const turn = Math.abs(Math.cos(d.t * 7));
        g.drawImage(stage.coin, d.x - 8 * turn - 1, d.y - 9, 16 * turn + 2, 18);
        continue;
      }
      const wob = view.reduced ? 0 : Math.sin(d.t * 7) * 1.6;
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.5;
      g.drawImage(stage.halo, d.x - 26, d.y - 26, 52, 52);
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      g.drawImage(stage.sprite('bubble-' + d.kind, 32, 32), d.x - 16 - wob / 2, d.y - 16 + wob / 2, 32 + wob, 32 - wob);
      if (view.words) stage.type.caption(g, view.words(d.kind), Math.max(58, Math.min(W - 58, d.x)), d.y + 19, 1.1, 'white', 80);
    }
  }

  function drawBalls(g, stage, state, fx, view) {
    for (let i = 0; i < state.balls.length; i++) {
      const b = state.balls[i], trail = fx.trails[i];
      if (!b.on) { trail.n = 0; continue; }
      const burning = b.fire > 0;
      trail.x[trail.head] = b.x; trail.y[trail.head] = b.y;
      trail.head = (trail.head + 1) % 14;
      if (trail.n < 14) trail.n++;
      if (!b.stuck) {
        g.globalCompositeOperation = 'lighter';
        for (let n = trail.n - 1; n > 0; n--) {
          const j = (trail.head - 1 - n + 28) % 14, f = 1 - n / trail.n, r = 3 + f * (burning ? 12 : 8);
          g.globalAlpha = f * f * (burning ? 0.8 : 0.5);
          g.drawImage(burning ? stage.fireHalo : stage.halo, trail.x[j] - r, trail.y[j] - r, r * 2, r * 2);
        }
        g.globalAlpha = 1;
        g.globalCompositeOperation = 'source-over';
      }
      // A dark seat under the pearl keeps it readable against white bricks and lightning.
      g.globalAlpha = 0.85; g.drawImage(stage.shade, b.x - 14, b.y - 13, 28, 28);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.6;
      g.drawImage(burning ? stage.fireHalo : stage.halo, b.x - 17, b.y - 17, 34, 34);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
      if (burning) {
        g.save();
        g.translate(b.x, b.y);
        g.rotate(Math.atan2(-b.vy, -b.vx) + Math.PI / 2 - 0.42);
        g.drawImage(stage.sprite('pearl-hot', 33, 36), -16, -22.5, 33, 36);
        g.restore();
      } else {
        g.drawImage(stage.sprite('pearl', 17.4, 17.2), b.x - 8.7, b.y - 8.6, 17.4, 17.2);
      }
    }
  }

  function drawParts(g, stage, fx) {
    for (const p of fx.parts) {
      if (!p.on) continue;
      const f = p.life / p.max;
      if (p.kind === 0) {
        g.save();
        g.translate(p.x, p.y); g.rotate(p.rot);
        g.globalAlpha = Math.min(1, f * 2.2);
        g.drawImage(p.image, p.sx, p.sy, p.sw, p.sh, -6.5, -5, 13, 10);
        g.restore();
      } else if (p.kind === 1) {
        g.globalAlpha = Math.min(1, f * 1.8) * 0.85;
        g.drawImage(stage.bubble, p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      } else if (p.kind === 2) {
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = f;
        g.strokeStyle = p.colour; g.lineWidth = p.size; g.lineCap = 'round';
        g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * 0.04, p.y - p.vy * 0.04); g.stroke();
        g.globalCompositeOperation = 'source-over';
      } else if (p.kind === 4) {
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = f;
        const s = 1 + (1 - f) * 0.9;
        g.drawImage(stage.halo, p.x - 26 * s, p.y - 17 * s, 52 * s, 34 * s);
        g.globalCompositeOperation = 'source-over';
      }
    }
    // Numbers last, above all the debris.
    for (const p of fx.parts) {
      if (!p.on || p.kind !== 3) continue;
      g.globalAlpha = Math.min(1, p.life / p.max * 2.4);
      stage.type.draw(g, p.text, p.x, p.y - 4, p.size, p.ink, 0.5);
    }
    g.globalAlpha = 1;
  }

  function drawHud(g, stage, state, fx, words, best) {
    const type = stage.type;
    const band = drawHud.band || (drawHud.band = new WeakMap());
    let shade = band.get(g);
    if (!shade) {
      shade = g.createLinearGradient(0, 0, 0, 46);
      shade.addColorStop(0, '#020d1a'); shade.addColorStop(0.75, '#06223a'); shade.addColorStop(1, '#0b3450');
      band.set(g, shade);
    }
    g.fillStyle = shade; g.fillRect(0, 0, W, 45);
    g.fillStyle = '#ff6a4d'; g.fillRect(0, 43, W, 2);
    g.fillStyle = '#ffd27a'; g.fillRect(0, 45, W, 1);
    g.fillStyle = 'rgba(0,10,22,.45)'; g.fillRect(0, 46, W, 4);
    type.draw(g, words('score'), 16, 8, 1.3, 'cyan', 0, 110);
    type.number(g, state.score, 16, 22, 2.2, 'white', 0);
    type.draw(g, words('best'), W / 2, 8, 1.3, 'coral', 0.5, 110);
    type.number(g, Math.max(best, state.score), W / 2, 22, 2.2, 'gold', 0.5);
    type.draw(g, words('level'), W - 16, 8, 1.3, 'cyan', 1, 110);
    type.number(g, state.level, W - 16, 22, 2.2, 'white', 1);
    // Lives: the spare pearls wait at the bottom left.
    for (let i = 0; i < state.lives - 1; i++) g.drawImage(stage.sprite('pearl', 16.4, 16.2), 30 + i * 15, H - 19, 12.5, 12.4);
    if (state.combo >= 3 && state.phase === 'play') {
      const size = 1.8 + Math.min(0.7, state.combo * 0.04) + fx.comboPop * 0.45;
      const ink = state.combo > 12 ? 'pink' : state.combo > 6 ? 'gold' : 'cyan';
      type.draw(g, words('combo'), 346, 8, 1.3, ink, 0.5, 70);
      type.number(g, state.combo, 346, 22 - (size - 2.2) * 3, size, ink, 0.5);
    }
    const p = state.paddle;
    let slot = 0;
    for (let n = 0; n < 2; n++) {
      const left = n ? p.magnet / 14 : p.wide / 16;
      if (left <= 0) continue;
      const x = W / 2 - 34 + slot++ * 46;
      g.drawImage(stage.sprite(n ? 'bubble-magnet' : 'bubble-wide', 32, 32), x, H - 22, 14, 14);
      g.fillStyle = 'rgba(0,12,24,.7)'; g.fillRect(x + 17, H - 17, 24, 4);
      g.fillStyle = n ? '#ff6d7f' : '#ffd23c'; g.fillRect(x + 18, H - 16, 22 * Math.min(1, left), 2);
    }
  }

  function panel(g, x, y, w, h, alpha) {
    g.fillStyle = 'rgba(3,18,34,' + alpha + ')';
    roundRect(g, x, y, w, h, 12); g.fill();
    g.strokeStyle = '#ff6a4d'; g.lineWidth = 2; g.stroke();
    g.strokeStyle = 'rgba(255,214,130,.6)'; g.lineWidth = 1;
    roundRect(g, x + 4, y + 4, w - 8, h - 8, 9); g.stroke();
  }

  const SPECIALS = ['stone', 'pearl', 'treasure', 'electric', 'crystal', 'urchin'];
  const special = name => name === 'pearl' ? 'pearl-brick' : name;

  // Level name and what is new in this wall, while the bricks drift in.
  function drawIntro(g, stage, state, words) {
    const type = stage.type, t = state.t;
    const a = Math.min(1, t * 5, Math.max(0, (2.1 - t) * 4));
    if (a <= 0) return;
    g.globalAlpha = a;
    const found = SPECIALS.filter(name => state.bricks.some(k => k.kind === name));
    const h = found.length ? 92 + Math.ceil(found.length / 2) * 30 : 86;
    const y = 420 - h / 2 + (1 - Math.min(1, t * 4)) * 14;
    panel(g, 60, y, 360, h, 0.86);
    const rounds = state.round > 0;
    type.draw(g, words('level'), rounds ? 150 : 226, y + 14, 1.7, 'cyan', 1, 80);
    type.number(g, state.level, rounds ? 158 : 236, y + 14, 1.7, 'white', 0);
    if (rounds) { type.draw(g, words('round'), 320, y + 14, 1.7, 'coral', 1, 80); type.number(g, state.round + 1, 328, y + 14, 1.7, 'white', 0); }
    type.draw(g, words('name.' + state.levelId), W / 2, y + 40, 3.6, 'gold', 0.5, 330);
    for (let i = 0; i < found.length; i++) {
      const col = found.length === 1 ? 0.5 : i % 2, x = 84 + col * 168, row = y + 82 + Math.floor(i / 2) * 30;
      g.drawImage(stage.sprite(special(found[i]), 39, found[i] === 'urchin' ? 23 : 20), x, row, 39, 20);
      type.draw(g, words(found[i]), x + 48, row + 5, 1.4, 'white', 0, 112);
    }
    g.globalAlpha = 1;
  }

  // The tide that washes the finished field and carries in the next one.
  function drawTide(g, stage, level, t) {
    const y = H + 40 - level * (H + 80);
    const grad = drawTide.cache || (drawTide.cache = new WeakMap());
    let fill = grad.get(g);
    if (!fill) {
      fill = g.createLinearGradient(0, 0, 0, H);
      fill.addColorStop(0, 'rgba(170,255,236,.85)'); fill.addColorStop(0.06, 'rgba(54,206,206,.72)');
      fill.addColorStop(0.5, 'rgba(8,108,142,.72)'); fill.addColorStop(1, 'rgba(3,50,90,.82)');
      grad.set(g, fill);
    }
    g.save();
    g.translate(0, y);
    for (let layer = 0; layer < 2; layer++) {
      g.beginPath();
      g.moveTo(-10, H + 120);
      for (let x = -10; x <= W + 10; x += 12) g.lineTo(x, Math.sin(x * 0.028 + t * (6 + layer * 2) + layer * 2) * (11 - layer * 4) + layer * 16);
      g.lineTo(W + 10, H + 120);
      g.fillStyle = fill; g.globalAlpha = layer ? 0.7 : 0.9; g.fill();
    }
    g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.2;
    g.drawImage(stage.surface, -((t * 70) % 256), 14, W + 256, 220);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.strokeStyle = 'rgba(235,255,250,.9)'; g.lineWidth = 3;
    g.beginPath();
    for (let x = -10; x <= W + 10; x += 12) g.lineTo(x, Math.sin(x * 0.028 + t * 6) * 11);
    g.stroke();
    for (let i = 0; i < 40; i++) {
      const s = 4 + i % 6 * 2.5, x = (i * 83 + Math.sin(t * 3 + i) * 9) % W, depth = (i * 47) % 260 - (t * 60 % 40);
      g.globalAlpha = 0.8;
      g.drawImage(stage.bubble, x, depth + 4, s, s);
    }
    g.restore();
    g.globalAlpha = 1;
  }

  const smooth = v => { const x = Math.max(0, Math.min(1, v)); return x * x * (3 - 2 * x); };

  // Camera, field, HUD and the level's own moments: what game, demo and title all share.
  function drawScene(g, stage, state, fx, view) {
    g.save();
    if (fx.shake > 0 && !view.reduced) g.translate(Math.sin(fx.time * 91) * fx.shake * 0.7, Math.cos(fx.time * 113) * fx.shake);
    drawWorld(g, stage, state, fx, view);
    g.restore();
    if (fx.flash > 0 && !view.reduced) { g.fillStyle = 'rgba(190,240,255,' + fx.flash * 0.45 + ')'; g.fillRect(0, 46, W, H - 46); }
    if (!view.title) drawHud(g, stage, state, fx, view.words || view.label, view.best);
  }

  function drawMoments(g, stage, state, view) {
    const words = view.label, type = stage.type;
    if (state.phase === 'intro') {
      if (state.level > 1 && state.t < 0.6 && !view.reduced) drawTide(g, stage, 1 - smooth(state.t / 0.6), state.t);
      drawIntro(g, stage, state, words);
    } else if (state.phase === 'serve' && state.t > 0.6) {
      g.globalAlpha = 0.65 + 0.35 * Math.sin(state.time * 5);
      type.draw(g, words('launch'), W / 2, 530, 1.5, 'white', 0.5, 380);
      if (state.level === 1) { g.globalAlpha = 0.8; type.draw(g, words('aim'), W / 2, 548, 1.2, 'cyan', 0.5, 380); }
      g.globalAlpha = 1;
    } else if (state.phase === 'clear') {
      if (state.t > 1.9) {
        if (view.reduced) { g.fillStyle = 'rgba(3,30,50,' + smooth((state.t - 1.9) / 0.8) + ')'; g.fillRect(0, 46, W, H - 46); }
        else drawTide(g, stage, smooth((state.t - 1.9) / 0.9), state.t);
      }
      g.globalAlpha = Math.min(1, state.t * 4);
      const pop = view.reduced ? 1 : 1 + Math.max(0, 0.3 - state.t) * 1.4;
      type.draw(g, words('cleared'), W / 2, 236, 4.6 * pop, 'gold', 0.5, 420);
      type.draw(g, words('bonus'), W / 2, 292, 1.8, 'cyan', 0.5, 300);
      type.number(g, (500 + state.lives * 250) * Math.min(1, Math.max(0, state.t - 0.3) / 0.9), W / 2, 314, 3, 'white', 0.5);
      g.globalAlpha = 1;
    }
  }

  function drawTitle(g, stage, words, best, t, reduced) {
    const type = stage.type;
    g.fillStyle = 'rgba(2,14,30,.52)'; g.fillRect(0, 0, W, H);
    // The cabinet's own marquee is the logo.
    const bob = reduced ? 0 : Math.sin(t * 1.6) * 3;
    const logoW = 440, logoH = 440 * 300 / 984;
    g.save();
    g.shadowColor = 'rgba(0,10,24,.8)'; g.shadowBlur = 18 * stage.k; g.shadowOffsetY = 8 * stage.k;
    g.fillStyle = '#062338'; roundRect(g, 20, 42 + bob, logoW, logoH, 14); g.fill();
    g.restore();
    g.save();
    roundRect(g, 20, 42 + bob, logoW, logoH, 14); g.clip();
    g.imageSmoothingQuality = 'high';
    g.drawImage(stage.art.marquee, 20, 20, 984, 300, 20, 42 + bob, logoW, logoH);
    g.restore();
    g.strokeStyle = '#ffd27a'; g.lineWidth = 2; roundRect(g, 20, 42 + bob, logoW, logoH, 14); g.stroke();

    panel(g, 34, 200, 412, 128, 0.82);
    type.draw(g, words('bricks'), W / 2, 212, 1.6, 'gold', 0.5, 370);
    for (let i = 0; i < SPECIALS.length; i++) {
      const name = SPECIALS[i], x = 56 + (i % 2) * 196, y = 236 + Math.floor(i / 2) * 29;
      g.drawImage(stage.sprite(special(name), 39, name === 'urchin' ? 23 : 20), x, y, 39, 20);
      type.draw(g, words(name), x + 50, y + 5, 1.5, 'white', 0, 134);
    }
    panel(g, 34, 338, 412, 108, 0.82);
    type.draw(g, words('bubbles'), W / 2, 350, 1.6, 'gold', 0.5, 370);
    const bubbles = ['multi', 'wide', 'magnet', 'heart'];
    for (let i = 0; i < 4; i++) {
      const x = 90 + i * 100, y = 372 + (reduced ? 0 : Math.sin(t * 2.6 + i) * 2.5);
      g.drawImage(stage.sprite('bubble-' + bubbles[i], 32, 32), x - 18, y, 36, 36);
      type.caption(g, words(bubbles[i]), x, 414, 1.2, 'cyan', 92);
    }
    const w = 94, x = W / 2 + (reduced ? 0 : Math.sin(t * 0.9) * 96);
    g.drawImage(stage.sprite('paddle', 94, 44), x - w / 2, 488 + (reduced ? 0 : Math.sin(t * 2.2) * 3), w, 44);
    g.drawImage(stage.sprite('pearl', 16.4, 16.2), x - 9, 475 - (reduced ? 0 : Math.abs(Math.sin(t * 3)) * 15), 18, 17.8);
    if (reduced || (t % 1.1) < 0.76) type.draw(g, words('start'), W / 2, 548, 2.4, 'white', 0.5, 420);
    type.draw(g, words('keys'), W / 2, 580, 1.2, 'dim', 0.5, 420);
    type.draw(g, words('best'), W / 2 - 8, 604, 1.6, 'coral', 1, 130);
    type.number(g, best, W / 2 + 8, 604, 1.6, 'gold', 0);
  }

  function drawPause(g, stage, words, count) {
    const type = stage.type;
    g.fillStyle = 'rgba(2,14,30,' + (count > 0 ? 0.25 : 0.62) + ')'; g.fillRect(0, 46, W, H - 46);
    if (count > 0) {
      const n = Math.ceil(count / 0.5), f = count / 0.5 - (n - 1);
      type.draw(g, String(n), W / 2, 356 - f * 6, 8 + f * 3, 'gold', 0.5);
      return;
    }
    panel(g, 70, 262, 340, 116, 0.92);
    type.draw(g, words('pause'), W / 2, 286, 5, 'gold', 0.5, 300);
    type.draw(g, words('resume'), W / 2, 348, 1.4, 'white', 0.5, 310);
  }

  function drawOver(g, stage, state, words, best, record, t) {
    const type = stage.type;
    g.fillStyle = 'rgba(2,10,26,' + Math.min(0.7, t) + ')'; g.fillRect(0, 46, W, H - 46);
    if (t < 0.25) return;
    panel(g, 52, 196, 376, record ? 290 : 262, 0.93);
    type.draw(g, words('over'), W / 2, 222, 5, 'coral', 0.5, 340);
    type.draw(g, words('score'), W / 2, 284, 1.6, 'cyan', 0.5, 200);
    type.number(g, state.score * Math.min(1, (t - 0.25) / 1.1), W / 2, 306, 4.4, 'white', 0.5);
    type.draw(g, words('level'), W / 2 - 6, 362, 1.6, 'cyan', 1, 130);
    type.number(g, state.level, W / 2 + 8, 362, 1.6, 'white', 0);
    type.draw(g, words('best'), W / 2 - 6, 386, 1.6, 'coral', 1, 130);
    type.number(g, best, W / 2 + 8, 386, 1.6, 'gold', 0);
    if (record) {
      type.draw(g, words('record'), W / 2, 418, 2.4, (t * 5 | 0) % 2 ? 'gold' : 'pink', 0.5, 340);
      g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 14; i++) {
        const a = i * 2.399, r = 60 + (i * 37 + t * 46) % 150, f = 1 - ((i * 37 + t * 46) % 150) / 150;
        g.globalAlpha = f;
        g.drawImage(stage.warm, W / 2 + Math.cos(a) * r * 1.3 - 9, 424 + Math.sin(a) * r * 0.45 - 9, 18, 18);
      }
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    }
    if (t > 1.2 && (t % 1.1) < 0.76) type.draw(g, words('again'), W / 2, record ? 458 : 430, 1.4, 'white', 0.5, 340);
  }

  Object.assign(P, {
    createEffects: createEffects, react: react, drawScene: drawScene, drawMoments: drawMoments, drawTitle: drawTitle,
    drawPause: drawPause, drawOver: drawOver
  });
})(typeof window !== 'undefined' ? window : globalThis);
