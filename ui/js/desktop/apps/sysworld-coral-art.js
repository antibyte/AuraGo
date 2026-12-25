// Corallo, shared pieces: the words, the cabinet font, the pictures and the pre-drawn stage sprites.
(function (root) {
  'use strict';
  const P = root.SysWorldCoralParts = root.SysWorldCoralParts || {};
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

  // A new cabinet counts itself in and gives a failed download another chance.
  function hold() {
    holders++;
    if (pictures && pictures.failed) pictures = null;
  }

  function forget(art) { if (pictures === art) pictures = null; }

  // The last player leaving takes the pictures along; the idle cabinet asks for them again.
  function release() {
    if (--holders <= 0) { holders = 0; pictures = null; demos = new WeakMap(); }
  }

  function demoFor(canvas, make) {
    let demo = demos.get(canvas);
    if (!demo) demos.set(canvas, demo = make());
    return demo;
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

  Object.assign(P, {
    W: W, H: H, TAU: TAU, Sim: Sim, roundRect: roundRect, SHARD_COLOURS: SHARD_COLOURS, BRICK_COLOURS: BRICK_COLOURS, doc: doc,
    TEXT: TEXT, createType: createType, hold: hold, forget: forget, release: release, demoFor: demoFor, loadPictures: loadPictures,
    createStage: createStage
  });
})(typeof window !== 'undefined' ? window : globalThis);
