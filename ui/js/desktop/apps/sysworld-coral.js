// Corallo, the cabinet game: picture, input and sound on top of sysworld-coral-sim.js.
// window.SysWorldGames.corallo = {width, height, render, dispose, attract}
(function (root) {
  'use strict';
  const doc = () => root.document;
  const W = 480, H = 640, TAU = Math.PI * 2;
  const Sim = () => root.SysWorldCoralSim;

  // ---------------------------------------------------------------- words
  const TEXT = {
    score: 'Score', best: 'Best', level: 'Level', combo: 'Combo', start: 'Press space or tap',
    launch: 'Space or click to launch', pause: 'Pause', resume: 'Press P or tap to go on', over: 'Game over',
    again: 'Press space or tap to play again', record: 'New high score!', cleared: 'Level clear', bonus: 'Bonus',
    round: 'Round', loading: 'Loading', failed: 'Tap to load again', demo: 'Demo', bricks: 'The reef', bubbles: 'Catch the bubbles',
    keys: 'Mouse, touch or arrows · P pause',
    multi: '3 pearls', wide: 'Wide ray', magnet: 'Magnet', heart: 'Extra life',
    stone: '3 hits', pearl: '2nd pearl', treasure: 'Gold rain', electric: 'Row strike', crystal: 'Fire pearl', urchin: 'Prickly',
    extra: 'Extra life!', aim: 'Aim with the wings',
    'name.arch': 'Arch', 'name.fish': 'Fish', 'name.turtle': 'Turtle', 'name.waves': 'Waves', 'name.anchor': 'Anchor',
    'name.starfish': 'Starfish', 'name.jellyfish': 'Jellyfish', 'name.whale': 'Whale', 'name.lighthouse': 'Lighthouse',
    'name.crab': 'Crab', 'name.wreck': 'Shipwreck', 'name.octopus': 'Octopus', 'name.maze': 'Coral maze', 'name.treasure': 'Treasure chamber'
  };

  // ---------------------------------------------------------------- 5x7 cabinet font
  // Seven rows per glyph, five bits each, written as base-32 digits.
  const BASE = {
    A: 'ehhvhhh', B: 'uhhuhhu', C: 'ehggghe', D: 'uhhhhhu', E: 'vgguggv', F: 'vgguggg', G: 'ehgnhhf', H: 'hhhvhhh',
    I: 'e44444e', J: '72222ic', K: 'hikokih', L: 'ggggggv', M: 'hrllhhh', N: 'hhpljhh', O: 'ehhhhhe', P: 'uhhuggg',
    Q: 'ehhhlid', R: 'uhhukih', S: 'fgge11u', T: 'v444444', U: 'hhhhhhe', V: 'hhhhha4', W: 'hhhllla', X: 'hha4ahh',
    Y: 'hha4444', Z: 'v1248gv',
    0: 'ehjlphe', 1: '4c4444e', 2: 'eh1248v', 3: 'v2421he', 4: '26aiv22', 5: 'vgu11he', 6: '68guhhe', 7: 'v124888',
    8: 'ehhehhe', 9: 'ehhf12c',
    ' ': '0000000', '.': '00000cc', ',': '0000448', ':': '0cc0cc0', ';': '0cc0448', '!': '4444404', '?': 'eh12404',
    '-': '000v000', '+': '044v440', '*': '04lela4', '/': '01248g0', '=': '00v0v00', '%': 'op248j3', "'": '4480000',
    '"': 'aaa0000', '(': '2488842', ')': '8422248', '×': '00ha4ah', '·': '000cc00', '<': '248g842', '>': '8421248',
    '&': 'cik8lid', '#': 'aavavaa', '_': '000000v', '¿': '4048ghe', '¡': '4044444', '°': 'eae0000', '«': '05akia5',
    '»': '0ka525a', '…': '000000l', '’': '4480000', '‘': '2440000', '“': 'aaa0000', '”': 'aaa0000', '„': '0000aak',
    '–': '000v000', '\u2014': '000v000', 'Æ': 'fkkvkkn', 'Ø': 'ehjlphe', 'Ð': 'uhhthhu', 'Þ': 'gguhugg', 'Œ': 'flkmkkf'
  };
  // Accents sit in two rows above the letter, hooks in two rows below it.
  const ABOVE = {
    acute: ['00010', '00100'], grave: ['01000', '00100'], circ: ['00100', '01010'], caron: ['01010', '00100'],
    trema: ['00000', '01010'], tilde: ['01101', '10110'], ring: ['00100', '01010'], dot: ['00000', '00100']
  };
  const BELOW = { cedilla: ['00100', '01000'], ogonek: ['00010', '00011'] };
  const ACCENTED = {
    acute: 'ÁAÉEÍIÓOÚUÝYĆCŃNŚSŹZ', grave: 'ÀAÈEÌIÒOÙU', circ: 'ÂAÊEÎIÔOÛU', caron: 'ČCĎDĚEŇNŘRŠSŤTŽZ',
    trema: 'ÄAËEÏIÖOÜUŸY', tilde: 'ÃAÑNÕO', ring: 'ÅAŮU', dot: 'ŻZİI', cedilla: 'ÇCŞS', ogonek: 'ĄAĘE'
  };
  const GLYPHS = new Map();
  (function build() {
    const bits = code => [...code].map(c => parseInt(c, 32).toString(2).padStart(5, '0'));
    const blank = '00000';
    for (const [ch, code] of Object.entries(BASE)) GLYPHS.set(ch, [blank, blank, ...bits(code), blank, blank]);
    for (const [mark, pairs] of Object.entries(ACCENTED)) {
      for (let i = 0; i < pairs.length; i += 2) {
        const rows = GLYPHS.get(pairs[i + 1]).slice();
        if (BELOW[mark]) { rows[9] = BELOW[mark][0]; rows[10] = BELOW[mark][1]; }
        else {
          // The letter gives up one row, so the accent does not stick to it.
          const body = rows.slice(2, 9);
          let drop = 2;
          for (let r = 1; r < 6; r++) if (body[r] === body[r - 1]) { drop = r; break; }
          body.splice(drop, 1);
          rows.splice(0, 9, ABOVE[mark][0], ABOVE[mark][1], blank, ...body);
        }
        GLYPHS.set(pairs[i], rows);
      }
    }
    const stroke = GLYPHS.get('L').slice();
    stroke[4] = '10100'; stroke[5] = '11000';
    GLYPHS.set('Ł', stroke);
  })();

  const INKS = {
    white: ['#ffffff', '#bfe9f2'], gold: ['#fff6c8', '#ffab2e'], cyan: ['#e4ffff', '#3fd3e8'],
    pink: ['#ffe0ea', '#ff5d86'], coral: ['#ffd9a8', '#ff5a3c'], dim: ['#a9d8de', '#6aa6b4']
  };

  // One cache per picture: glyphs are stamped at whole device pixels, so they stay crisp at any size.
  function createType(k) {
    const glyphs = new Map(), lines = new Map(), upper = new Map();
    const cellOf = size => Math.max(1, Math.round(size * k));
    function canvas(w, h) { const c = doc().createElement('canvas'); c.width = w; c.height = h; return c; }
    function glyph(ch, ink, cell) {
      const key = ch + ink + cell;
      let c = glyphs.get(key);
      if (c) return c;
      const rows = GLYPHS.get(ch), edge = Math.max(1, Math.round(cell * 0.7));
      c = canvas(5 * cell + edge * 3, 11 * cell + edge * 3);
      const g = c.getContext('2d'), [top, bottom] = INKS[ink];
      const paint = (dx, dy, grow) => {
        for (let y = 0; y < 11; y++) for (let x = 0; x < 5; x++) if (rows[y][x] === '1') g.fillRect(x * cell + dx - grow, y * cell + dy - grow, cell + grow * 2, cell + grow * 2);
      };
      g.fillStyle = 'rgba(0,8,20,.62)'; paint(edge * 2, edge * 2, edge);
      g.fillStyle = '#06182b'; paint(edge, edge, edge);
      const shade = g.createLinearGradient(0, 2 * cell, 0, 9 * cell);
      shade.addColorStop(0, top); shade.addColorStop(0.45, top); shade.addColorStop(0.55, bottom); shade.addColorStop(1, bottom);
      g.fillStyle = shade; paint(edge, edge, 0);
      glyphs.set(key, c);
      return c;
    }
    function caps(text) {
      let u = upper.get(text);
      if (u === undefined) {
        const up = text.replace(/ß/g, 'SS').toUpperCase();
        let pixel = true;
        for (const ch of up) if (!GLYPHS.has(ch)) { pixel = false; break; }
        u = { text: pixel ? up : text, pixel };
        if (upper.size > 300) upper.clear();
        upper.set(text, u);
      }
      return u;
    }
    // Scripts the pixel font does not carry (Greek, Hindi, Japanese, Chinese) use the system font.
    function fallback(text, ink, cell) {
      const key = text + ink + cell;
      let c = lines.get(key);
      if (c) return c;
      const size = cell * 9, font = '800 ' + size + 'px system-ui, sans-serif';
      const probe = canvas(1, 1).getContext('2d');
      probe.font = font;
      c = canvas(Math.ceil(probe.measureText(text).width) + cell * 4, Math.ceil(size * 1.5) + cell * 2);
      const g = c.getContext('2d');
      g.font = font; g.textBaseline = 'middle'; g.lineJoin = 'round';
      g.lineWidth = Math.max(2, cell * 1.8); g.strokeStyle = '#06182b';
      g.strokeText(text, cell * 2, c.height / 2);
      g.fillStyle = INKS[ink][1] === '#bfe9f2' ? '#fff' : INKS[ink][1];
      g.fillText(text, cell * 2, c.height / 2);
      if (lines.size > 120) lines.clear();
      lines.set(key, c);
      return c;
    }
    function width(text, size) {
      const u = caps(text), cell = cellOf(size);
      if (!u.pixel) return (fallback(u.text, 'white', cell).width - cell * 4) / k;
      return (u.text.length * 6 - 1) * cell / k;
    }
    // y is the top of the capital letters, align 0 left, .5 centre, 1 right; max shrinks long words.
    function draw(g, text, x, y, size, ink, align, max) {
      const u = caps(text);
      let s = size;
      if (max) { const w = width(text, s); if (w > max) s = s * max / w; }
      const cell = cellOf(s), edge = Math.max(1, Math.round(cell * 0.7)), total = width(text, s);
      const left = Math.round((x - total * (align || 0)) * k) / k;
      g.imageSmoothingEnabled = false;
      if (!u.pixel) {
        const c = fallback(u.text, ink, cell);
        g.imageSmoothingEnabled = true;
        g.drawImage(c, left - cell * 2 / k, y + cell * 3.5 / k - c.height / k / 2, c.width / k, c.height / k);
        return;
      }
      const top = Math.round(y * k - 2 * cell - edge) / k;
      for (let i = 0; i < u.text.length; i++) {
        if (u.text[i] === ' ') continue;
        const c = glyph(u.text[i], ink, cell);
        g.drawImage(c, left + (i * 6 * cell - edge) / k, top, c.width / k, c.height / k);
      }
      g.imageSmoothingEnabled = true;
    }
    // A caption of two words breaks into two lines before it shrinks.
    const breaks = new Map();
    function caption(g, text, x, y, size, ink, max) {
      if (width(text, size) <= max || text.indexOf(' ') < 0) { draw(g, text, x, y, size, ink, 0.5, max); return; }
      let parts = breaks.get(text);
      if (!parts) {
        const mid = text.length / 2, after = text.indexOf(' ', Math.floor(mid)), before = text.lastIndexOf(' ', Math.floor(mid));
        const at = after < 0 || (before >= 0 && mid - before < after - mid) ? before : after;
        parts = [text.slice(0, at), text.slice(at + 1)];
        breaks.set(text, parts);
      }
      draw(g, parts[0], x, y, size, ink, 0.5, max);
      draw(g, parts[1], x, y + cellOf(size) * 10 / k, size, ink, 0.5, max);
    }
    // Numbers are drawn digit by digit, so a running score allocates no strings per frame.
    const digits = '0123456789', buffer = new Array(12);
    function number(g, value, x, y, size, ink, align) {
      let n = Math.max(0, Math.floor(value)), len = 0;
      do { buffer[len++] = n % 10; n = Math.floor(n / 10); } while (n && len < 12);
      const cell = cellOf(size), edge = Math.max(1, Math.round(cell * 0.7));
      const left = Math.round((x - (len * 6 - 1) * cell / k * (align || 0)) * k) / k;
      const top = Math.round(y * k - 2 * cell - edge) / k;
      g.imageSmoothingEnabled = false;
      for (let i = 0; i < len; i++) {
        const c = glyph(digits[buffer[len - 1 - i]], ink, cell);
        g.drawImage(c, left + (i * 6 * cell - edge) / k, top, c.width / k, c.height / k);
      }
      g.imageSmoothingEnabled = true;
    }
    return { draw, caption, width, number };
  }

  // ---------------------------------------------------------------- pictures
  let pictures = null, holders = 0, demos = new WeakMap();

  function loadImage(url) {
    return new Promise((resolve, reject) => {
      const img = new root.Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('corallo picture failed: ' + url));
      img.src = url;
    });
  }

  function loadPictures(ctx) {
    if (pictures) return pictures;
    const entry = { ready: null, failed: false };
    pictures = entry;
    entry.promise = Promise.all([
      loadImage(ctx.asset('corallo.webp')), loadImage(ctx.asset('corallo-reef.webp')), loadImage(ctx.asset('corallo-marquee.webp')),
      root.fetch(ctx.asset('atlas.json')).then(r => { if (!r.ok) throw new Error('atlas ' + r.status); return r.json(); })
    ]).then(([sheet, reef, marquee, atlas]) => {
      entry.ready = { sheet, reef, marquee, frames: atlas.corallo.frames };
    }).catch(error => {
      entry.failed = true;
      console.warn(error);
    });
    return entry;
  }

  function mulberry(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Everything that never changes is painted once, at the size it is shown.
  function createStage(art, k) {
    const sheetOf = (w, h) => { const c = doc().createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
    const sprites = new Map();

    function sprite(name, w, h) {
      let c = sprites.get(name);
      if (c) return c;
      const [sx, sy, sw, sh] = art.frames[name];
      const tw = Math.max(1, Math.round(w * k)), th = Math.max(1, Math.round(h * k));
      let from = art.sheet, fx = sx, fy = sy, fw = sw, fh = sh;
      // Halve until close to the target, so small sprites keep clean edges.
      while (fw > tw * 2 && fh > th * 2) {
        const half = sheetOf(fw / 2, fh / 2), g = half.getContext('2d');
        g.imageSmoothingQuality = 'high';
        g.drawImage(from, fx, fy, fw, fh, 0, 0, half.width, half.height);
        from = half; fx = fy = 0; fw = half.width; fh = half.height;
      }
      c = sheetOf(tw, th);
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(from, fx, fy, fw, fh, 0, 0, tw, th);
      sprites.set(name, c);
      return c;
    }

    function glow(radius, inner, outer) {
      const c = sheetOf(radius * 2 * k, radius * 2 * k), g = c.getContext('2d'), r = c.width / 2;
      const grad = g.createRadialGradient(r, r, 0, r, r, r);
      grad.addColorStop(0, inner); grad.addColorStop(0.35, outer); grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad; g.fillRect(0, 0, c.width, c.height);
      return c;
    }

    // The reef picture, cropped so that its own rock walls stand where the playfield ends.
    const back = sheetOf((W + 20) * k, (H + 12) * k);
    {
      const g = back.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(art.reef, 58, 96, 784, 1071, 0, 0, back.width, back.height);
      const shade = g.createLinearGradient(0, 0, 0, back.height);
      shade.addColorStop(0, 'rgba(0,20,40,.10)'); shade.addColorStop(0.35, 'rgba(0,14,34,.30)');
      shade.addColorStop(0.8, 'rgba(0,14,34,.12)'); shade.addColorStop(1, 'rgba(0,14,34,0)');
      g.fillStyle = shade; g.fillRect(0, 0, back.width, back.height);
    }

    // Coral columns: rock cut from the reef painting, a lit edge and living corals that lean into the water.
    function column(side) {
      const wide = 46, c = sheetOf(wide * k, H * k), g = c.getContext('2d'), rand = mulberry(side < 0 ? 11 : 29);
      g.scale(k, k);
      if (side > 0) { g.translate(wide, 0); g.scale(-1, 1); }
      const edge = [];
      for (let y = 34; y <= H + 24; y += 24) edge.push([12 + rand() * 7 + Math.sin(y * 0.031 + side * 2) * 2.5, y + rand() * 10]);
      const outline = () => {
        g.beginPath(); g.moveTo(-3, 34); g.lineTo(edge[0][0], edge[0][1]);
        for (let i = 1; i < edge.length; i++) {
          const [px, py] = edge[i - 1], [x, y] = edge[i];
          g.bezierCurveTo(px + 5, py + 4, x + 3, y - 9, x, y);
        }
        g.lineTo(-3, H + 30); g.closePath();
      };
      // The painting's own rock wall, lifted out of the deep.
      outline();
      g.save(); g.clip();
      g.fillStyle = '#0a2229'; g.fillRect(-4, 0, wide, H);
      g.imageSmoothingQuality = 'high';
      const strip = side < 0 ? 0 : 832;
      if (side > 0) { g.save(); g.translate(30, 0); g.scale(-1, 1); g.drawImage(art.reef, strip, 0, 68, 1200, 0, 0, 30, H); g.restore(); }
      else g.drawImage(art.reef, strip, 0, 68, 1200, 0, 0, 30, H);
      g.globalCompositeOperation = 'lighter';
      const lift = g.createLinearGradient(0, 0, 22, 0);
      lift.addColorStop(0, 'rgba(0,0,0,0)'); lift.addColorStop(1, 'rgba(30,96,92,.42)');
      g.fillStyle = lift; g.fillRect(-4, 0, wide, H);
      g.globalCompositeOperation = 'source-over';
      g.restore();
      outline();
      g.lineWidth = 3.4; g.strokeStyle = 'rgba(2,14,24,.8)'; g.stroke();
      g.lineWidth = 0.9; g.strokeStyle = 'rgba(148,240,222,.34)'; g.stroke();
      // Everything that grows here throws a soft shadow onto the rock behind it.
      g.shadowColor = 'rgba(0,8,18,.75)'; g.shadowBlur = 5 * k; g.shadowOffsetY = 3 * k;
      g.lineCap = 'round';
      // A sea fan: every branch is drawn dark, then lit along its upper side.
      const fan = (x, y, size, dark, light, lean) => {
        const twigs = [];
        const grow = (x0, y0, angle, len, width, depth) => {
          const x1 = x0 + Math.cos(angle) * len, y1 = y0 + Math.sin(angle) * len;
          twigs.push([x0, y0, x0 + Math.cos(angle - 0.25) * len * 0.55, y0 + Math.sin(angle - 0.25) * len * 0.55, x1, y1, width]);
          if (depth <= 0) return;
          grow(x1, y1, angle - 0.42 - rand() * 0.3, len * (0.68 + rand() * 0.14), width * 0.72, depth - 1);
          grow(x1, y1, angle + 0.38 + rand() * 0.3, len * (0.66 + rand() * 0.14), width * 0.72, depth - 1);
          if (depth > 1) grow(x1, y1, angle + (rand() - 0.5) * 0.2, len * 0.62, width * 0.6, depth - 2);
        };
        grow(x, y, lean - 0.25, size, 3.6, 3);
        grow(x, y + 3, lean + 0.5, size * 0.75, 3, 2);
        for (const pass of [0, 1]) {
          g.strokeStyle = pass ? light : dark;
          for (const [x0, y0, cx, cy, x1, y1, width] of twigs) {
            g.lineWidth = pass ? width * 0.45 : width + 0.5;
            g.beginPath(); g.moveTo(x0 - pass * 0.3, y0 - pass * 0.5); g.quadraticCurveTo(cx - pass * 0.3, cy - pass * 0.5, x1 - pass * 0.3, y1 - pass * 0.5); g.stroke();
          }
        }
        g.fillStyle = light;
        for (const t of twigs) if (t[6] < 2) { g.beginPath(); g.arc(t[4], t[5], t[6] * 0.7, 0, TAU); g.fill(); }
      };
      const tubes = (x, y, scale, colour, rim) => {
        for (const [dx, h, w, lean] of [[0, 34, 6.4, -0.05], [10, 25, 5.4, 0.22], [-7, 19, 4.8, -0.22], [5, 14, 4.2, 0.45]]) {
          g.save(); g.translate(x + dx * scale, y); g.rotate(lean); g.scale(scale, scale);
          const grad = g.createLinearGradient(-w, 0, w, 0);
          grad.addColorStop(0, '#2b1020'); grad.addColorStop(0.4, colour); grad.addColorStop(0.62, rim); grad.addColorStop(1, '#3a1424');
          g.fillStyle = grad;
          g.beginPath(); g.moveTo(-w * 0.55, 3); g.bezierCurveTo(-w * 1.15, -h * 0.4, -w * 0.6, -h * 0.75, -w * 0.85, -h);
          g.lineTo(w * 0.85, -h); g.bezierCurveTo(w * 0.6, -h * 0.75, w * 1.15, -h * 0.4, w * 0.55, 3); g.fill();
          g.fillStyle = rim; g.beginPath(); g.ellipse(0, -h, w * 0.9, w * 0.42, 0, 0, TAU); g.fill();
          g.fillStyle = '#24080f'; g.beginPath(); g.ellipse(0, -h + 0.4, w * 0.55, w * 0.24, 0, 0, TAU); g.fill();
          g.restore();
        }
      };
      const anemone = (x, y, size, dark, colour) => {
        for (const pass of [0, 1]) for (let i = 0; i < 12; i++) {
          const a = -1.45 + i * 0.25 + pass * 0.12 + rand() * 0.1, len = size * (0.7 + rand() * 0.45) * (pass ? 0.8 : 1);
          const tx = x + Math.cos(a) * len, ty = y + Math.sin(a) * len * 0.9 - 4;
          g.strokeStyle = pass ? colour : dark; g.lineWidth = 3;
          g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * len * 0.9, y + Math.sin(a) * len * 0.35, tx, ty); g.stroke();
          g.fillStyle = '#fff1d8'; g.beginPath(); g.arc(tx, ty, 1.5, 0, TAU); g.fill();
        }
      };
      // A shelf of plate coral.
      const shelf = (x, y, w, dark, light) => {
        for (const [dx, dy, s] of [[0, 0, 1], [-3, -6, 0.8], [-5, -11, 0.55]]) {
          const grad = g.createLinearGradient(0, y + dy - 4, 0, y + dy + 5);
          grad.addColorStop(0, light); grad.addColorStop(1, dark);
          g.fillStyle = grad; g.beginPath(); g.ellipse(x + dx, y + dy, w * s, 4.6 * s, -0.06, 0, TAU); g.fill();
          g.strokeStyle = 'rgba(255,255,230,.55)'; g.lineWidth = 0.8;
          g.beginPath(); g.ellipse(x + dx, y + dy - 0.6, w * s - 1, 3.6 * s, -0.06, Math.PI * 1.05, Math.PI * 1.9); g.stroke();
        }
      };
      if (side < 0) {
        fan(9, 150, 11, '#6d1c3c', '#ff7296', -0.75); shelf(9, 262, 13, '#3f2a0c', '#d9a63c'); anemone(9, 356, 13, '#7a2458', '#ff86bc');
        tubes(9, 470, 0.85, '#d99a22', '#ffe27a'); fan(8, 566, 15, '#7c2a14', '#ff8d55', -0.95); shelf(10, 634, 17, '#3a1236', '#c2549a');
        anemone(12, 622, 15, '#8a4a0c', '#ffb04a');
      } else {
        tubes(9, 128, 0.7, '#b63a78', '#ff9fc8'); fan(9, 262, 13, '#7c2a14', '#ff8d55', -0.8); anemone(9, 420, 12, '#8a4a0c', '#ffb04a');
        shelf(9, 502, 13, '#123c3a', '#47b8a0'); fan(8, 598, 15, '#6d1c3c', '#ff7296', -0.9); tubes(14, 640, 0.95, '#d99a22', '#ffe27a');
      }
      return c;
    }

    function caustics() {
      const size = 128, c = sheetOf(size, size), g = c.getContext('2d'), image = g.createImageData(size, size);
      const rand = mulberry(5), points = [];
      for (let i = 0; i < 26; i++) points.push([rand() * size, rand() * size]);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        let a = 1e9, b = 1e9;
        for (const [px, py] of points) {
          let dx = Math.abs(x - px), dy = Math.abs(y - py);
          if (dx > size / 2) dx = size - dx;
          if (dy > size / 2) dy = size - dy;
          const d = dx * dx + dy * dy;
          if (d < a) { b = a; a = d; } else if (d < b) b = d;
        }
        const line = Math.max(0, 1 - (Math.sqrt(b) - Math.sqrt(a)) / 6), i = (y * size + x) * 4;
        image.data[i] = 150; image.data[i + 1] = 255; image.data[i + 2] = 230; image.data[i + 3] = line * line * line * 150;
      }
      g.putImageData(image, 0, 0);
      return c;
    }
    // A strip that fades out upwards, so the moving net of light has no hard border.
    function causticBand(tile, height, up) {
      const c = sheetOf((W + 256) * k, height * k), g = c.getContext('2d');
      g.scale(k, k);
      for (let x = 0; x < W + 256; x += 256) for (let y = 0; y < height; y += 256) g.drawImage(tile, x, y, 256, 256);
      g.globalCompositeOperation = 'destination-in';
      const fade = g.createLinearGradient(0, 0, 0, height);
      fade.addColorStop(0, up ? 'rgba(0,0,0,0)' : '#000'); fade.addColorStop(1, up ? '#000' : 'rgba(0,0,0,0)');
      g.fillStyle = fade; g.fillRect(0, 0, W + 256, height);
      return c;
    }

    function ray() {
      const c = sheetOf(90 * k, 460 * k), g = c.getContext('2d');
      g.scale(k, k);
      const down = g.createLinearGradient(0, 0, 0, 460);
      down.addColorStop(0, 'rgba(170,255,224,.55)'); down.addColorStop(0.5, 'rgba(120,230,220,.18)'); down.addColorStop(1, 'rgba(80,200,220,0)');
      g.fillStyle = down;
      for (let i = 0; i < 9; i++) {
        const spread = 1 - i / 10;
        g.globalAlpha = 0.14;
        g.beginPath(); g.moveTo(45 - 9 * spread, 0); g.lineTo(45 + 9 * spread, 0); g.lineTo(45 + 42 * spread, 460); g.lineTo(45 - 42 * spread, 460); g.fill();
      }
      return c;
    }

    function bubble() {
      const c = sheetOf(16 * k, 16 * k), g = c.getContext('2d');
      g.scale(k, k);
      const grad = g.createRadialGradient(8, 8, 2, 8, 8, 7.5);
      grad.addColorStop(0, 'rgba(170,240,255,0)'); grad.addColorStop(0.75, 'rgba(170,240,255,.16)'); grad.addColorStop(1, 'rgba(210,252,255,.75)');
      g.fillStyle = grad; g.beginPath(); g.arc(8, 8, 7.5, 0, TAU); g.fill();
      g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.arc(5.4, 5.4, 1.6, 0, TAU); g.fill();
      return c;
    }

    function coin() {
      const c = sheetOf(16 * k, 16 * k), g = c.getContext('2d');
      g.scale(k, k);
      g.fillStyle = '#6b3b06'; g.beginPath(); g.arc(8, 8, 7.8, 0, TAU); g.fill();
      const grad = g.createRadialGradient(6, 5, 1, 8, 8, 7);
      grad.addColorStop(0, '#fff7b8'); grad.addColorStop(0.55, '#ffc62e'); grad.addColorStop(1, '#c97a0c');
      g.fillStyle = grad; g.beginPath(); g.arc(8, 8, 6.6, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(122,70,4,.8)'; g.lineWidth = 1;
      // A shell pressed into the gold.
      for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(8, 11.4); g.lineTo(8 + i * 2.1, 5 + Math.abs(i) * 0.9); g.stroke(); }
      return c;
    }

    // Two-hit bricks wear a silver clasp, so they can be told apart before the first hit.
    function clasp() {
      const c = sheetOf(39 * k, 20 * k), g = c.getContext('2d');
      g.scale(k, k);
      const metal = g.createLinearGradient(0, 0, 0, 20);
      metal.addColorStop(0, '#ffffff'); metal.addColorStop(0.5, '#9fc4d4'); metal.addColorStop(1, '#3d6478');
      // Two silver bands with rivets, like a strapped crate: clearly reinforced, the colour stays whole.
      for (const x of [6.5, 28.5]) {
        g.fillStyle = 'rgba(6,24,43,.55)'; g.fillRect(x - 0.8, 0.6, 5.6, 18.8);
        g.fillStyle = metal; g.fillRect(x, 0.8, 4, 18.4);
        g.fillStyle = 'rgba(255,255,255,.8)'; g.fillRect(x + 0.6, 1.4, 0.8, 17);
        g.fillStyle = '#1d3f52';
        for (const y of [4.2, 15.8]) { g.beginPath(); g.arc(x + 2, y, 1.25, 0, TAU); g.fill(); }
      }
      return c;
    }

    function cracks(depth) {
      const c = sheetOf(39 * k, 20 * k), g = c.getContext('2d'), rand = mulberry(depth * 3 + 1);
      g.scale(k, k); g.lineCap = 'round';
      for (let n = 0; n < depth * 2; n++) {
        let x = 9 + rand() * 21, y = n % 2 ? 2 : 18;
        g.beginPath(); g.moveTo(x, y);
        for (let i = 0; i < 4; i++) { x += (rand() - 0.5) * 11; y += (n % 2 ? 1 : -1) * (2 + rand() * 2.4); g.lineTo(x, y); }
        g.strokeStyle = 'rgba(5,14,20,.85)'; g.lineWidth = 1.5; g.stroke();
        g.strokeStyle = 'rgba(210,240,245,.45)'; g.lineWidth = 0.5; g.stroke();
      }
      return c;
    }

    function silhouette(name, w, h) {
      const source = sprite(name, w, h), c = sheetOf(source.width, source.height), g = c.getContext('2d');
      g.drawImage(source, 0, 0);
      g.globalCompositeOperation = 'source-in'; g.fillStyle = '#eaffff'; g.fillRect(0, 0, c.width, c.height);
      return c;
    }

    const tile = caustics();
    return {
      k, art, sprite, back, left: column(-1), right: column(1), ray: ray(), bubble: bubble(), coin: coin(), clasp: clasp(),
      cracks: [cracks(1), cracks(2)], flash: silhouette('b5-whole', 39, 20),
      sand: causticBand(tile, 74, true), surface: causticBand(tile, 150, false),
      halo: glow(20, 'rgba(255,255,255,.95)', 'rgba(150,240,255,.34)'),
      fireHalo: glow(30, 'rgba(255,240,170,.95)', 'rgba(255,128,30,.45)'),
      violet: glow(30, 'rgba(120,230,255,.7)', 'rgba(60,140,255,.28)'),
      warm: glow(30, 'rgba(255,230,150,.6)', 'rgba(255,170,60,.22)'),
      rose: glow(30, 'rgba(255,200,230,.6)', 'rgba(255,110,190,.2)'),
      shade: glow(14, 'rgba(0,8,20,.75)', 'rgba(0,8,20,.45)'),
      type: createType(k)
    };
  }

  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y);
    g.closePath();
  }

  // ---------------------------------------------------------------- moving things
  const SHARD_COLOURS = { stone: '#9fb4ba', pearl: '#ffc4e4', treasure: '#ffc94a', electric: '#8fdcff', crystal: '#d8fbff', urchin: '#b06be0' };
  const BRICK_COLOURS = ['#ff4f8b', '#ff7a2f', '#ffc22e', '#27d3c3', '#a755e8', '#fff1d6'];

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

  // ---------------------------------------------------------------- sound
  // A major pentatonic, so every effect agrees with the music.
  const SCALE = [0, 2, 4, 7, 9];
  const note = step => 440 * Math.pow(2, (SCALE[((step % 5) + 5) % 5] + 12 * Math.floor(step / 5)) / 12);

  function createSounds(synth) {
    let lastBrick = -1, lastWall = -1, clock = 0, ringing = 0;
    function arpeggio(steps, gap, type, gain, length) {
      steps.forEach((s, i) => synth.tone({ type, from: note(s), time: length, release: length, gain, delay: i * gap }));
    }
    return {
      tick(dt) { clock += dt; ringing = Math.max(0, ringing - dt); },
      events(state) {
        const ev = state.events;
        for (let i = 0; i < ev.n; i++) {
          const e = ev.list[i];
          if (e.type === 'break') {
            // Many at once become one sparkle, not a wall of noise.
            if (ringing > 0 || clock - lastBrick < 0.045) continue;
            lastBrick = clock;
            const c = state.combo - 1, step = c < 10 ? c : 5 + (c - 10) % 5;
            synth.tone({ type: 'bell', from: note(step), time: 0.07, release: 0.18, gain: 0.17 });
            synth.noise({ from: 2600, to: 900, q: 1.4, time: 0.04, release: 0.05, gain: 0.09 });
          } else if (e.type === 'crack') {
            synth.tone({ type: 'fm', from: note(1), time: 0.04, release: 0.07, gain: 0.14 });
            synth.noise({ from: 1800, to: 700, q: 2, time: 0.05, release: 0.04, gain: 0.14 });
          } else if (e.type === 'stone') {
            synth.tone({ type: 'triangle', from: 165, to: 110, time: 0.07, release: 0.08, gain: 0.26 });
            synth.noise({ from: 700, to: 250, q: 1, time: 0.07, release: 0.08, gain: 0.2 });
          } else if (e.type === 'urchin') {
            synth.tone({ type: 'thin', from: note(6), to: note(2), time: 0.09, release: 0.06, gain: 0.1, vibrato: { rate: 30, depth: 0.05 } });
          } else if (e.type === 'wall') {
            if (clock - lastWall < 0.05) continue;
            lastWall = clock;
            synth.tone({ type: 'triangle', from: note(-3), to: note(-5), time: 0.035, release: 0.04, gain: 0.11 });
          } else if (e.type === 'paddle') {
            const step = Math.round(Math.abs(e.a) * 3) - 5;
            synth.tone({ type: 'fm', from: note(step), time: 0.06, release: 0.09, gain: 0.24, ratio: 1, index: 1.1 });
            synth.noise({ from: 500, to: 250, q: 0.8, time: 0.04, release: 0.04, gain: 0.12 });
          } else if (e.type === 'stick') {
            synth.tone({ type: 'brass', from: note(-5), to: note(-3), time: 0.1, release: 0.08, gain: 0.17 });
          } else if (e.type === 'launch') {
            synth.tone({ type: 'pulse', from: note(0), to: note(5), time: 0.09, release: 0.05, gain: 0.14 });
            synth.noise({ from: 400, to: 2200, q: 1, time: 0.12, release: 0.05, gain: 0.1 });
          } else if (e.type === 'electric') {
            ringing = 0.35;
            synth.noise({ from: 5200, to: 500, q: 1.6, time: 0.3, release: 0.16, gain: 0.28 });
            synth.tone({ type: 'brass', from: note(-10), to: note(0), time: 0.24, release: 0.1, gain: 0.2 });
            arpeggio([5, 7, 9, 10, 12], 0.035, 'pulse', 0.09, 0.05);
            synth.duck(0.4, 0.4);
          } else if (e.type === 'fire') {
            synth.noise({ from: 300, to: 3200, q: 0.8, time: 0.34, release: 0.2, gain: 0.24 });
            arpeggio([0, 2, 4, 5, 7, 10], 0.045, 'bell', 0.12, 0.1);
          } else if (e.type === 'drop') {
            synth.tone({ type: 'sine', from: note(7), to: note(10), time: 0.08, release: 0.06, gain: 0.08 });
          } else if (e.type === 'pearl') {
            arpeggio([4, 9], 0.08, 'bell', 0.16, 0.12);
          } else if (e.type === 'treasure') {
            arpeggio([5, 7, 9, 12, 10, 14], 0.06, 'bell', 0.11, 0.08);
          } else if (e.type === 'coin') {
            synth.tone({ type: 'pulse', from: note(9), time: 0.035, release: 0.02, gain: 0.075 });
            synth.tone({ type: 'pulse', from: note(12), time: 0.06, release: 0.08, gain: 0.075, delay: 0.04 });
          } else if (e.type === 'catch') {
            arpeggio(e.a === 'heart' ? [0, 4, 5, 9, 10] : [2, 4, 7, 9], 0.055, 'pulse', 0.12, 0.07);
          } else if (e.type === 'life') {
            arpeggio([5, 7, 9, 10, 12, 15], 0.085, 'brass', 0.15, 0.1);
          } else if (e.type === 'lose') {
            [4, 2, 0, -3].forEach((s, n) => synth.tone({ type: 'brass', from: note(s), to: note(s) * 0.94, time: 0.13, release: 0.08, gain: 0.18, delay: n * 0.12 }));
            synth.noise({ from: 900, to: 120, q: 0.7, time: 0.6, release: 0.3, gain: 0.2 });
            synth.duck(0.6, 0.8);
          } else if (e.type === 'clear') {
            ringing = 0.6;
            arpeggio([0, 2, 4, 5, 4, 5, 7], 0.11, 'brass', 0.17, 0.1);
            arpeggio([-5, -3, -1, 0], 0.22, 'triangle', 0.2, 0.18);
            synth.tone({ type: 'bell', from: note(10), time: 0.5, release: 0.5, gain: 0.14, delay: 0.78 });
            synth.noise({ from: 200, to: 1800, q: 0.6, time: 1.1, attack: 0.6, release: 0.7, gain: 0.22, delay: 1.7 });
            synth.duck(0.55, 1.6);
          } else if (e.type === 'level') {
            arpeggio([0, 4, 5], 0.09, 'pulse', 0.1, 0.08);
          } else if (e.type === 'over') {
            [2, 1, 0, -2, -5].forEach((s, n) => synth.tone({ type: 'brass', from: note(s - 5), time: n === 4 ? 0.7 : 0.2, release: 0.2, gain: 0.19, delay: 0.55 + n * 0.22, vibrato: n === 4 ? 0.012 : 0 }));
            synth.duck(0.85, 2.6);
          }
        }
      },
      select() { arpeggio([0, 4, 5, 9], 0.06, 'pulse', 0.13, 0.07); },
      pause() { arpeggio([5, 2], 0.07, 'triangle', 0.16, 0.08); },
      count(n) { synth.tone({ type: 'pulse', from: note(n ? 5 : 10), time: 0.07, release: 0.08, gain: 0.13 }); }
    };
  }

  // ---------------------------------------------------------------- the running game
  const instances = new Map();
  function words(ctx) {
    const known = new Map();
    return key => {
      let text = known.get(key);
      if (text === undefined) { text = ctx.t('sysworld.corallo.' + key, TEXT[key]); known.set(key, text); }
      return text;
    };
  }
  const KEYS = { ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right' };

  function render(host, windowId, ctx) {
    dispose(windowId);
    const wrap = doc().createElement('div');
    wrap.style.cssText = 'width:100%;height:100%;display:flex;align-items:center;justify-content:center;overflow:hidden;';
    const canvas = doc().createElement('canvas');
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', 'Corallo');
    canvas.style.cssText = 'display:block;outline:none;touch-action:none;user-select:none;';
    wrap.appendChild(canvas);
    host.appendChild(wrap);

    holders++;
    if (pictures && pictures.failed) pictures = null;
    const art = loadPictures(ctx), label = words(ctx);
    const inst = {
      host, wrap, canvas, ctx, g: canvas.getContext('2d'), art, stage: null, fx: createEffects(), sounds: ctx.synth ? createSounds(ctx.synth) : null,
      mode: 'title', sim: null, bot: null, demo: null, paused: false, count: 0, record: false, overAt: 0, time: 0,
      keys: { left: false, right: false }, pointer: null, launch: false, raf: 0, last: 0, cssW: 0, cssH: 0, k: 0,
      music: null, musicLevel: -1, pad: { a: false, start: false }, dead: false, label, seed: ctx.seed || ((Math.random() * 1e9) | 0) + 1,
      games: 0, listeners: [], observer: null, input: { x: null, left: false, right: false, launch: false }
    };
    instances.set(windowId, inst);
    startDemo(inst);

    const on = (target, type, fn, options) => { target.addEventListener(type, fn, options); inst.listeners.push([target, type, fn, options]); };
    on(host, 'keydown', e => keyDown(inst, e));
    on(host, 'keyup', e => { const k = KEYS[e.key]; if (k) { inst.keys[k] = false; e.preventDefault(); e.stopPropagation(); } });
    on(host, 'focusout', e => { if (!e.relatedTarget || !host.contains(e.relatedTarget)) inst.keys.left = inst.keys.right = false; });
    const aim = e => {
      const box = canvas.getBoundingClientRect();
      if (box.width) inst.pointer = (e.clientX - box.left) / box.width * W;
    };
    on(host, 'pointermove', aim);
    on(host, 'pointerdown', e => {
      if (e.button > 0) return;
      aim(e);
      canvas.focus({ preventScroll: true });
      if (e.pointerId !== undefined && canvas.setPointerCapture) { try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* synthetic pointers have no capture */ } }
      press(inst);
      e.preventDefault();
    });
    if (root.ResizeObserver) { inst.observer = new root.ResizeObserver(() => fit(inst)); inst.observer.observe(host); }

    if (ctx.audio && ctx.synth) {
      ctx.audio.load('music-corallo').then(buffer => {
        if (inst.dead || !buffer) return;
        inst.music = ctx.synth.loop(buffer, { gain: 0.42 });
        inst.musicLevel = 0.42;
      }).catch(error => console.warn('corallo music', error));
    }
    canvas.focus({ preventScroll: true });
    fit(inst);
    const frame = now => {
      if (inst.dead) return;
      const dt = inst.last ? Math.min(0.05, (now - inst.last) / 1000) : 1 / 60;
      inst.last = now;
      advance(windowId, dt);
      inst.raf = root.requestAnimationFrame(frame);
    };
    inst.raf = root.requestAnimationFrame(frame);
  }

  function startDemo(inst) {
    const S = Sim();
    inst.games++;
    inst.demo = { sim: S.create(inst.seed + inst.games * 31, { level: 1 + (inst.seed + inst.games) % 5 }), bot: S.bot(inst.seed + inst.games, 'demo') };
  }

  function start(inst) {
    const S = Sim();
    inst.games++;
    inst.sim = S.create(inst.seed + inst.games * 977);
    inst.mode = 'game'; inst.paused = false; inst.count = 0; inst.record = false; inst.overAt = 0;
    inst.fx.clear(); inst.launch = false;
    if (inst.sounds) inst.sounds.select();
  }

  function press(inst) {
    if (inst.art.failed) {
      if (pictures === inst.art) pictures = null;
      inst.art = loadPictures(inst.ctx);
    }
    if (!inst.art.ready) return;
    if (inst.mode === 'title') start(inst);
    else if (inst.paused) resume(inst);
    else if (inst.sim.state.phase === 'over') { if (inst.sim.state.t > 1.2) start(inst); }
    else inst.launch = true;
  }

  function pause(inst) {
    if (inst.mode !== 'game' || inst.paused && !inst.count || inst.sim.state.phase === 'over') return;
    inst.paused = true; inst.count = 0;
    inst.keys.left = inst.keys.right = false;
    if (inst.sounds) inst.sounds.pause();
  }

  function resume(inst) {
    if (!inst.paused || inst.count > 0) return;
    inst.count = 1.5;
    if (inst.sounds) inst.sounds.count(1);
  }

  function keyDown(inst, e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = KEYS[e.key];
    if (k) { inst.keys[k] = true; inst.pointer = null; }
    else if (e.key === ' ' || e.key === 'Enter') { if (!e.repeat) press(inst); }
    else if (e.key === 'p' || e.key === 'P') { if (!e.repeat) { if (inst.paused) resume(inst); else pause(inst); } }
    else if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    e.stopPropagation();
  }

  function gamepad(inst) {
    const list = root.navigator && root.navigator.getGamepads ? root.navigator.getGamepads() : null;
    let dir = 0, a = false, start = false;
    if (list) for (const pad of list) {
      if (!pad) continue;
      const axis = pad.axes[0] || 0;
      if (axis < -0.25 || (pad.buttons[14] && pad.buttons[14].pressed)) dir = -1;
      if (axis > 0.25 || (pad.buttons[15] && pad.buttons[15].pressed)) dir = 1;
      a = a || !!(pad.buttons[0] && pad.buttons[0].pressed);
      start = start || !!(pad.buttons[9] && pad.buttons[9].pressed);
    }
    if (dir) inst.pointer = null;
    if (a && !inst.pad.a) press(inst);
    if (start && !inst.pad.start) { if (inst.mode !== 'game') press(inst); else if (inst.paused) resume(inst); else pause(inst); }
    inst.pad.a = a; inst.pad.start = start;
    return dir;
  }

  // Fill the host in 3:4 and paint at the screen's own pixels (never more than twice).
  function fit(inst) {
    const bw = inst.host.clientWidth, bh = inst.host.clientHeight;
    if (!bw || !bh) return;
    const width = Math.floor(Math.min(bw, bh * W / H)), height = Math.floor(width * H / W);
    const dpr = Math.min(2, root.devicePixelRatio || 1);
    const pw = Math.max(1, Math.round(width * dpr));
    if (width === inst.cssW && height === inst.cssH && pw === inst.canvas.width) return;
    inst.cssW = width; inst.cssH = height;
    inst.canvas.style.width = width + 'px'; inst.canvas.style.height = height + 'px';
    inst.canvas.width = pw; inst.canvas.height = Math.max(1, Math.round(height * dpr));
    inst.k = pw / W;
    inst.stage = null;
    inst.rested = false;
  }

  function advance(windowId, dt) {
    const inst = instances.get(windowId);
    if (!inst) return;
    if (!inst.observer) fit(inst);
    const ctx = inst.ctx, active = ctx.isActive() && !(doc().hidden);
    if (!active) {
      pause(inst);
      if (inst.rested) return;
    } else inst.rested = false;
    const dir = gamepad(inst);
    inst.time += dt;
    if (inst.sounds) inst.sounds.tick(dt);

    if (inst.music) {
      const level = !active ? 0 : inst.paused ? 0.14 : inst.mode === 'title' ? 0.42 : 0.6;
      if (level !== inst.musicLevel) { inst.musicLevel = level; inst.music.fade(level, 0.35); }
    }
    if (!inst.art.ready) { drawLoading(inst); return; }
    if (!inst.stage) { if (!inst.k) return; inst.stage = createStage(inst.art.ready, inst.k); }

    const fx = inst.fx, reduced = !!ctx.reduced;
    if (inst.mode === 'title') {
      if (active) {
        const demo = inst.demo;
        demo.sim.step(dt, demo.bot.next(demo.sim.state, dt));
        react(fx, inst.stage, demo.sim.state, reduced, inst.label);
        fx.update(dt);
        if (demo.sim.state.phase === 'over') startDemo(inst);
      }
    } else if (inst.paused) {
      if (inst.count > 0) {
        const before = Math.ceil(inst.count / 0.5);
        inst.count -= dt;
        if (inst.count <= 0) { inst.count = 0; inst.paused = false; if (inst.sounds) inst.sounds.count(0); }
        else if (Math.ceil(inst.count / 0.5) !== before && inst.sounds) inst.sounds.count(1);
      }
    } else {
      const state = inst.sim.state;
      if (fx.stop > 0) fx.stop -= dt;
      else {
        const input = inst.input;
        input.left = inst.keys.left || dir < 0;
        input.right = inst.keys.right || dir > 0;
        input.x = input.left || input.right ? null : inst.pointer;
        input.launch = inst.launch;
        inst.launch = false;
        inst.sim.step(dt, input);
        react(fx, inst.stage, state, reduced, inst.label);
        if (inst.sounds) inst.sounds.events(state);
        for (let i = 0; i < state.events.n; i++) if (state.events.list[i].type === 'over') {
          inst.record = state.score > ctx.best.get();
          if (inst.record) ctx.best.set(state.score);
        }
        fx.update(dt);
      }
    }
    draw(inst, reduced);
    if (!active) inst.rested = true;
  }

  function drawLoading(inst) {
    const g = inst.g;
    if (!inst.k) return;
    g.setTransform(inst.k, 0, 0, inst.k, 0, 0);
    g.fillStyle = '#062338'; g.fillRect(0, 0, W, H);
    if (!inst.loadingType || inst.loadingType.k !== inst.k) inst.loadingType = Object.assign(createType(inst.k), { k: inst.k });
    inst.loadingType.draw(g, inst.label(inst.art.failed ? 'failed' : 'loading'), W / 2, 310, 3, 'white', 0.5, 400);
  }

  function draw(inst, reduced) {
    const g = inst.g, stage = inst.stage, ctx = inst.ctx;
    g.setTransform(inst.k, 0, 0, inst.k, 0, 0);
    const best = ctx.best.get();
    if (inst.mode === 'title') {
      drawScene(g, stage, inst.demo.sim.state, inst.fx, { reduced, calm: false, label: inst.label, words: null, best, title: true });
      drawTitle(g, stage, inst.label, best, inst.time, reduced);
      inst.canvas.style.cursor = 'pointer';
      return;
    }
    const state = inst.sim.state, view = { reduced, calm: false, label: inst.label, words: inst.label, best };
    drawScene(g, stage, state, inst.fx, view);
    drawMoments(g, stage, state, view);
    if (state.phase === 'over') drawOver(g, stage, state, inst.label, best, inst.record, state.t);
    else if (inst.paused) drawPause(g, stage, inst.label, inst.count);
    inst.canvas.style.cursor = state.phase === 'over' || inst.paused ? 'pointer' : 'none';
  }

  function dispose(windowId) {
    const inst = instances.get(windowId);
    if (!inst) return;
    instances.delete(windowId);
    inst.dead = true;
    if (inst.raf) root.cancelAnimationFrame(inst.raf);
    for (const [target, type, fn, options] of inst.listeners) target.removeEventListener(type, fn, options);
    inst.listeners.length = 0;
    if (inst.observer) inst.observer.disconnect();
    if (inst.music) inst.music.stop(0.08);
    if (inst.ctx.synth) inst.ctx.synth.stop();
    inst.wrap.remove();
    inst.stage = null; inst.music = null;
    // The last player leaving takes the pictures along; the idle cabinet asks for them again.
    if (--holders <= 0) { holders = 0; pictures = null; demos = new WeakMap(); }
  }

  // The idle cabinet: a computer player really plays. No sound, and no light effects that cost much.
  function attract(canvas, dt, ctx) {
    const S = Sim();
    let demo = demos.get(canvas);
    if (!demo) {
      demo = { sim: null, bot: null, fx: createEffects(), stage: null, games: 0, time: 0, label: words(ctx), g: canvas.getContext('2d') };
      demos.set(canvas, demo);
    }
    if (canvas.width !== 384 || canvas.height !== 512) { canvas.width = 384; canvas.height = 512; demo.stage = null; }
    const art = loadPictures(ctx), g = demo.g, k = 384 / W;
    g.setTransform(k, 0, 0, k, 0, 0);
    if (!art.ready) { g.fillStyle = '#062338'; g.fillRect(0, 0, W, H); return; }
    if (!demo.stage) demo.stage = createStage(art.ready, k);
    const step = Math.min(0.05, dt || 0);
    demo.time += step;
    if (!demo.sim || demo.sim.state.phase === 'over' || demo.time > 75) {
      demo.games++;
      demo.time = 0;
      demo.sim = S.create(1987 + demo.games * 53, { level: 1 + (demo.games * 3) % 9 });
      demo.bot = S.bot(demo.games * 17 + 3, 'demo');
      demo.fx.clear();
    }
    const state = demo.sim.state;
    demo.sim.step(step, demo.bot.next(state, step));
    react(demo.fx, demo.stage, state, false, demo.label);
    demo.fx.update(step);
    const view = { reduced: !!ctx.reduced, calm: true, label: demo.label, words: null, best: ctx.best.get() };
    drawScene(g, demo.stage, state, demo.fx, view);
    drawMoments(g, demo.stage, state, view);
    if ((demo.fx.time % 1.4) < 0.9) {
      demo.stage.type.draw(g, 'CORALLO', W / 2, 462, 5, 'coral', 0.5);
      demo.stage.type.draw(g, demo.label('demo'), W / 2, 506, 2, 'white', 0.5, 300);
    }
  }

  function inspect(windowId) { return instances.get(windowId) || null; }

  root.SysWorldGames = root.SysWorldGames || {};
  root.SysWorldGames.corallo = Object.freeze({ width: W, height: H, render, dispose, attract, advance, inspect, TEXT: Object.freeze(TEXT) });
})(typeof window !== 'undefined' ? window : globalThis);
