(function () {
    'use strict';

    // Pencil work around the windows on a 2D canvas above the shell: construction lines when a window opens, an eraser when
    // it closes, measures while it moves, small doodles on the bare sheet. Nothing is ever painted over a window: the area
    // of every visible window and of the taskbar is cut out again at the end of each frame.

    const INK = '244,231,200', MAX_MARKS = 14, MAX_RATIO = 2, HAND = '"Shadows Into Light Two", "Schoolbell", "Segoe Print", cursive';
    const TAU = Math.PI * 2;
    const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v)), mix = (a, b, k) => a + (b - a) * k;
    const smooth = (a, b, v) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };
    const seeded = n => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

    // Doodles as lists of strokes, about 44 px wide around the middle.
    const arc = (x, y, rx, ry, a, b, n = 18) => Array.from({ length: n + 1 }, (_, i) => { const t = a + (b - a) * i / n; return [x + Math.cos(t) * rx, y + Math.sin(t) * ry]; });
    const DOODLES = [
        [Array.from({ length: 6 }, (_, i) => { const a = -Math.PI / 2 + i * TAU * 2 / 5; return [Math.cos(a) * 21, Math.sin(a) * 21]; })],
        [arc(0, 0, 11, 11, .6, 5.7), arc(4, -1, 8.500, 9.500, 1.1, 5.2).reverse()],
        [Array.from({ length: 46 }, (_, i) => { const a = i / 45 * TAU * 2.6; return [Math.cos(a) * i * .44, Math.sin(a) * i * .44]; })],
        [arc(-10, 0, 9, 8, 1.6, 4.9, 9).concat(arc(0, -8, 11, 9, 3.4, 6.1, 9), arc(12, 0, 9, 8, 4.4, 7.9, 9), [[-10, 8]]), [[-8, 13], [-10, 20]], [[1, 13], [-1, 20]], [[10, 13], [8, 20]]],
        [[[-20, 4], [20, -14], [2, 18], [-3, 6], [-20, 4]], [[-3, 6], [20, -14]]],
        [[[0, 16], [-15, 0], [-15, -9], [-8, -14], [0, -6], [8, -14], [15, -9], [15, 0], [0, 16]]]
    ];

    function create({ layer, noteError, size, floorAt, windows, onScribble }) {
        const canvas = document.createElement('canvas');
        canvas.className = 'vd-fx-dreams-canvas';
        canvas.setAttribute('aria-hidden', 'true');
        canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;';
        layer.appendChild(canvas);
        const ctx = canvas.getContext('2d');
        const marks = [], picture = { image: null, map: null };
        let raf = 0, disposed = false, paused = false, ratio = 1, drawn = 0, held = null, doodle = 0, clean = true;

        function tools() {                                              // pencil and eraser come from the sheet of the scene
            if (picture.map || picture.asked) return;
            picture.asked = true;
            const v = '?v=' + encodeURIComponent(window.BUILD_VERSION || 'dev'), base = '/img/themes/night-sketchbook/';
            fetch(base + 'atlas.json' + v, { credentials: 'same-origin' }).then(r => (r.ok ? r.json() : null)).then(map => {
                if (!map || disposed) return;
                const image = new Image(); image.onload = () => { picture.image = image; }; image.src = base + 'atlas.webp' + v; picture.map = map;
            }).catch(() => null);
        }
        function tool(name, x, y, turn, scale, alpha) {
            if (!picture.image) return;
            const s = picture.map.sprites[name], k = scale / picture.map.density;
            ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x, y); ctx.rotate(turn); ctx.drawImage(picture.image, s[0], s[1], s[2], s[3], -s[4] * s[2] * k, -s[5] * s[3] * k, s[2] * k, s[3] * k); ctx.restore();
        }
        function measure() {
            const { width, height } = size();
            ratio = Math.min(window.devicePixelRatio || 1, MAX_RATIO);
            const w = Math.max(1, Math.round(width * ratio)), h = Math.max(1, Math.round(height * ratio));
            if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; clean = true; }
        }
        // A line of a steady hand: drawn up to the share k, a hair uneven, twice for the look of a pencil.
        function pen(points, k, alpha, width = 1.4) {
            if (alpha <= .01 || k <= 0) return;
            let total = 0; for (let i = 1; i < points.length; i++) total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
            for (const [off, a, w] of [[0, alpha, width], [.8, alpha * .35, width * .8]]) {
                let left = total * clamp(k);
                ctx.beginPath(); ctx.moveTo(points[0][0] + off, points[0][1] + off * .6);
                for (let i = 1; i < points.length && left > 0; i++) {
                    const p = points[i - 1], q = points[i], d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, f = Math.min(1, left / d), n = Math.max(1, Math.round(d * f / 22));
                    for (let j = 1; j <= n; j++) { const t = f * j / n, x = mix(p[0], q[0], t), y = mix(p[1], q[1], t); ctx.lineTo(x + Math.sin(x * .05 + y * .07) * .45 + off, y + Math.cos(x * .06 - y * .04) * .45 + off * .6); }
                    left -= d;
                }
                ctx.strokeStyle = `rgba(${INK},${a})`; ctx.lineWidth = w; ctx.stroke();
            }
        }
        function word(value, x, y, turn, alpha) {
            ctx.save(); ctx.translate(x, y); ctx.rotate(turn); ctx.font = '15px ' + HAND; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            const w = ctx.measureText(value).width / 2 + 7;
            ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = '#000'; ctx.fillRect(-w, -9, w * 2, 18);
            ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = `rgba(${INK},${alpha})`; ctx.fillText(value, 0, 1); ctx.restore();
        }

        // Construction lines run past the corners of the new window; small arcs mark where the compass stood.
        function construct(m, age) {
            const { x, y, width: w, height: h } = m.rect, k = age / m.life, over = 62, alpha = .85 * (1 - smooth(.62, 1, k)), run = i => smooth(i * .05, .34 + i * .05, k);
            pen([[x - over, y - .5], [x + w + over, y - .5]], run(0), alpha); pen([[x + w + .5, y - over], [x + w + .5, y + h + over]], run(1), alpha);
            pen([[x + w + over, y + h + .5], [x - over, y + h + .5]], run(2), alpha); pen([[x - .5, y + h + over], [x - .5, y - over]], run(3), alpha);
            [[x, y, Math.PI], [x + w, y, -Math.PI / 2], [x + w, y + h, 0], [x, y + h, Math.PI / 2]].forEach(([cx, cy, a], i) => pen(arc(cx, cy, 26, 26, a, a + Math.PI / 2, 9), smooth(.25 + i * .04, .5 + i * .04, k), alpha * .7, 1.1));
            const at = smooth(0, .34, k);
            if (k < .42) tool('pencil', x - over + (w + over * 2) * at, y, Math.sin(age * .06) * .06, .8, 1 - smooth(.34, .42, k));
        }
        // The eraser goes over a faint ghost of the closed window; crumbs roll away.
        function erase(m, age) {
            const { x, y, width: w, height: h } = m.rect, k = age / m.life, rows = 5, done = clamp(k / .74) * rows, row = Math.min(rows - 1, Math.floor(done)), f = done - row;
            const px = mix(x + 10, x + w - 10, row % 2 ? 1 - smooth(0, 1, f) : smooth(0, 1, f)), py = y + (row + .5) / rows * h + (f - .5) * h / rows * .7, alpha = .55 * (1 - smooth(.7, 1, k));
            ctx.save(); ctx.beginPath();
            if (row < rows - 1) ctx.rect(x - 4, y + (row + 1) / rows * h, w + 8, h * (1 - (row + 1) / rows) + 4);
            const cut = row % 2 ? [x - 4, px - x + 4] : [px, x + w + 4 - px]; ctx.rect(cut[0], y + row / rows * h - (row ? 0 : 4), Math.max(0, cut[1]), h / rows + 1);
            ctx.clip();
            ctx.fillStyle = `rgba(178,208,236,${.16 * (1 - smooth(.6, 1, k))})`; ctx.fillRect(x, y, w, h);
            pen([[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]], 1, alpha + .2); pen([[x + 8, y + 40], [x + w - 8, y + 40]], 1, alpha);
            for (let i = 0; i < 6; i++) pen([[x + 24, y + 70 + i * 26], [x + mix(.5, .92, seeded(i + m.seed)) * w, y + 70 + i * 26]], y + 90 + i * 26 < y + h ? 1 : 0, alpha * .6);
            ctx.restore();
            for (let i = 0; i < 34; i++) {
                const born = i / 34 * .74, a = (k - born) * m.life / 1000;
                if (a <= 0) continue;
                const r = Math.floor(born / .74 * rows), g = born / .74 * rows - r, sx = mix(x + 10, x + w - 10, r % 2 ? 1 - g : g), sy = y + (r + .5) / rows * h;
                ctx.fillStyle = i % 3 ? `rgba(${INK},${.9 * (1 - smooth(.5, .95, a))})` : `rgba(226,118,98,${.95 * (1 - smooth(.5, .95, a))})`;
                ctx.save(); ctx.translate(sx + (seeded(i + m.seed) - .5) * 130 * a, sy + 16 + a * a * 420 - seeded(i + 9) * 60 * a); ctx.rotate(a * 9 + i); ctx.fillRect(-2.6, -1.3, 5.2, 2.6); ctx.restore();
            }
            if (k < .82) tool('eraser', px, py, -.35 + Math.sin(age * .05) * .10, .95, 1 - smooth(.74, .82, k));
        }
        // A dashed flight line to the button in the taskbar.
        function send(m, age) {
            const k = age / m.life, a = [m.rect.x + m.rect.width / 2, m.rect.y + m.rect.height], b = m.to, head = smooth(0, .6, k), tail = smooth(.3, 1, k), bow = m.back ? -1 : 1;
            const path = t => { const u = m.back ? 1 - t : t; return [mix(a[0], b[0], u) + Math.sin(u * Math.PI) * 46 * bow, mix(a[1], b[1], u)]; };
            for (let i = 0; i < 22; i++) { const t = i / 22; if (t < tail || t > head) continue; pen([path(t), path(t + .024)], 1, .9, 1.7); }
        }
        function scribble(m, age) {
            const k = age / m.life, alpha = .95 * (1 - smooth(.66, 1, k)), strokes = DOODLES[m.kind], share = clamp(k / .34) * strokes.length;
            ctx.save(); ctx.translate(m.x, m.y); ctx.rotate(m.turn);
            strokes.forEach((points, i) => pen(points, clamp(share - i), alpha, 1.8));
            ctx.restore();
        }
        // Real size and distance of the window that is being moved, with plumb lines down to the ruler of the taskbar.
        function gauge(m, now) {
            const alpha = m.until ? 1 - smooth(0, 380, now - m.until) : smooth(0, 160, now - m.at), { x, y, width: w, height: h } = m.rect, { width: W } = size(), floor = floorAt(), up = y > 44 ? y - 24 : y + h + 24, side = x > 52 ? x - 26 : x + w + 26;
            const line = (p, q, label, turn) => {
                pen([p, q], 1, alpha * .9, 1.2);
                const a = Math.atan2(q[1] - p[1], q[0] - p[0]);
                for (const [e, d] of [[p, 0], [q, Math.PI]]) { for (const s of [-.42, .42]) pen([e, [e[0] + Math.cos(a + d + s) * 9, e[1] + Math.sin(a + d + s) * 9]], 1, alpha, 1.2); pen([[e[0] - Math.sin(a) * 9, e[1] + Math.cos(a) * 9], [e[0] + Math.sin(a) * 9, e[1] - Math.cos(a) * 9]], 1, alpha, 1.2); }
                word(label, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, turn, alpha);
            };
            line([x, up], [x + w, up], Math.round(w) + ' px', 0); line([side, y], [side, y + h], Math.round(h) + ' px', -Math.PI / 2);
            ctx.setLineDash([5, 6]); for (const px of [x, x + w]) if (px > 2 && px < W - 2 && y + h < floor - 8) pen([[px, y + h + 6], [px, floor - 1]], 1, alpha * .55, 1.1); ctx.setLineDash([]);
            return alpha > 0;
        }

        const PAINT = { construct, erase, send, scribble };
        function frame(now) {
            raf = 0;
            if (disposed || paused) return;
            try {
                measure();
                ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.setTransform(ratio, 0, 0, ratio, 0, 0); ctx.lineCap = ctx.lineJoin = 'round';
                for (let i = marks.length - 1; i >= 0; i--) if (now - marks[i].at > marks[i].life) marks.splice(i, 1);
                for (const m of marks) if (now >= m.at) PAINT[m.type](m, now - m.at);
                if (held && !gauge(held, now)) { if (held.until) held = null; }
                ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
                const { width, height } = size(), floor = floorAt();
                for (const r of windows()) ctx.clearRect(r.x - 2, r.y - 2, r.width + 4, r.height + 4);
                ctx.clearRect(0, floor, width, height - floor);
                drawn++; clean = !marks.length && !held;
            } catch (error) { noteError('pencil marks', error); marks.length = 0; held = null; }
            if (marks.length || held) wake();
        }
        function wake() { if (!raf && !disposed && !paused) raf = requestAnimationFrame(frame); }
        function add(type, life, more) { if (disposed || paused) return; tools(); if (marks.length >= MAX_MARKS) marks.shift(); marks.push({ type, life, at: performance.now(), seed: Math.random() * 90, ...more }); wake(); }

        measure();
        return {
            open(rect) { add('construct', 1150, { rect }); },
            close(rect) { add('erase', 900, { rect }); },
            send(rect, to, back) { add('send', 620, { rect, to, back }); },
            scribble(x, y) { const kind = doodle++ % DOODLES.length; add('scribble', 2600, { x, y, kind, turn: (Math.random() - .5) * .5 }); if (onScribble) onScribble(x); },
            hold(rect) { if (paused || disposed) return; tools(); if (held) { held.rect = rect; held.until = 0; } else held = { rect, at: performance.now(), until: 0 }; wake(); },
            release(rect) { if (!held) return; if (rect) held.rect = rect; if (!held.until) held.until = performance.now(); wake(); },
            pause() { paused = true; if (raf) cancelAnimationFrame(raf); raf = 0; marks.length = 0; held = null; if (!clean) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); clean = true; } },
            resume() { paused = false; },
            inspect: () => ({ marks: marks.map(m => m.type), measuring: !!held && !held.until, drawn, running: !!raf }),
            dispose() { disposed = true; if (raf) cancelAnimationFrame(raf); raf = 0; canvas.remove(); }
        };
    }

    window.AuraNightSketchbookMarks = { create };
})();
