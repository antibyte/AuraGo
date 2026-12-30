(function () {
    'use strict';

    // Everything that is drawn with the pen and stays where it is: wires, circuit symbols, measures and handwriting. The
    // same strokes are painted a second time as a map of moments: its grey value is the point of the opening at which the
    // pencil gets there. Both pictures are textures of the scene.

    const GOLD = '#e9b44c', GOLD_LIGHT = '#fbe0a0', CREAM = '#f4e7c8', DEEP = '#04194a', BLUE = '#7ea6d6', FILL = '#0a2a66';
    // The lettering is a Latin hand; other scripts use the handwriting that the system offers.
    const HAND = '"Shadows Into Light Two", "Schoolbell", "Segoe Print", "Bradley Hand", "Klee One", "UD Digi Kyokasho N-R", "Kaiti SC", KaiTi, STKaiti, "Kohinoor Devanagari", "Nirmala UI", cursive';

    const seeded = n => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
    // A steady hand is never quite straight: slow displacement, the same at every repaint.
    const hand = (x, y, k) => [x + (Math.sin(x * .061 + y * .043) + Math.sin(x * .017 - y * .029 + 2)) * .42 * k, y + (Math.sin(x * .047 - y * .058 + 1) + Math.sin(x * .021 + y * .019)) * .46 * k];

    function trace(ctx, points, wobble = 1) {
        ctx.beginPath();
        points.forEach((p, i) => { const q = hand(p[0], p[1], wobble); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); });
    }
    function dense(points, step = 7) {                                  // enough points for the hand to show on long lines
        const out = [points[0]];
        for (let i = 1; i < points.length; i++) {
            const a = points[i - 1], b = points[i], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
            for (let k = 1; k <= n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
        }
        return out;
    }
    function gild(ctx, points, width) {                                 // gold line: dark rim, body, light upper edge
        const line = dense(points);
        for (const [colour, w, dy] of [[DEEP, width + 2.6, .5], [GOLD, width, 0], [GOLD_LIGHT, width * .30, -width * .20]]) {
            ctx.strokeStyle = colour; ctx.lineWidth = w; ctx.save(); ctx.translate(dy * .4, dy); trace(ctx, line); ctx.stroke(); ctx.restore();
        }
    }

    function visible(line) {                                            // stretches of a wire that are not hidden
        const parts = [];
        let from = 0;
        for (const [a, b] of line.hidden.slice().sort((x, y) => x[0] - y[0])) { if (a > from + .5) parts.push([from, a]); from = Math.max(from, b); }
        if (line.length > from + .5) parts.push([from, line.length]);
        return parts;
    }
    function stretch(line, from, to) {
        const out = [window.AuraNightSketchbookPlan.at(line, from)];
        line.s.forEach((s, i) => { if (s > from + .01 && s < to - .01) out.push(line.points[i]); });
        out.push(window.AuraNightSketchbookPlan.at(line, to));
        return out;
    }

    // Circuit symbols around their own centre, drawn from left to right.
    function resistor(w) {
        const out = [[-w / 2, 0], [-w / 2 + 9, 0]], n = 6, span = w - 18;
        for (let i = 0; i < n; i++) out.push([-w / 2 + 9 + span * (i + .5) / n, i % 2 ? 12 : -12]);
        return out.concat([[w / 2 - 9, 0], [w / 2, 0]]);
    }
    function coil(w) {
        const out = [[-w / 2, 0]], loops = 5, lead = 10, span = w - 2 * lead;
        for (let i = 0; i <= loops * 18; i++) { const a = i / 18 * Math.PI * 2; out.push([-w / 2 + lead + span * i / (loops * 18) + Math.sin(a) * 9.5 * Math.min(1, i / 9, (loops * 18 - i) / 9), -11 + Math.cos(a) * 11]); }
        return out.concat([[w / 2, 0]]);
    }
    function transistor(ctx) {
        const r = 23;
        ctx.fillStyle = FILL; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
        const ring = [];
        for (let i = 0; i <= 40; i++) ring.push([Math.cos(i / 40 * 6.283) * r, Math.sin(i / 40 * 6.283) * r]);
        gild(ctx, ring, 2.4);
        gild(ctx, [[-25, 0], [-7, 0]], 2.6); gild(ctx, [[-7, -13], [-7, 13]], 3.2); gild(ctx, [[-7, -6], [9, -15], [9, 0], [25, 0]], 2.4); gild(ctx, [[-7, 6], [9, 16], [9, 40]], 2.4);
        ctx.fillStyle = GOLD; ctx.beginPath(); ctx.moveTo(9, 16); ctx.lineTo(-.5, 15); ctx.lineTo(4, 8.500); ctx.fill();
    }
    function node(ctx, x, y) {
        ctx.beginPath(); ctx.arc(x, y, 6.2, 0, 7); ctx.fillStyle = DEEP; ctx.fill();
        ctx.beginPath(); ctx.arc(x, y, 4.6, 0, 7); ctx.fillStyle = '#5f8cc4'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = CREAM; ctx.stroke();
        ctx.beginPath(); ctx.arc(x - 1.2, y - 1.2, 1.1, 0, 7); ctx.fillStyle = CREAM; ctx.fill();
    }

    function pen(ctx, points, width = 1.5, colour = CREAM, alpha = 1) {
        ctx.globalAlpha = alpha; ctx.strokeStyle = colour; ctx.lineWidth = width; trace(ctx, dense(points)); ctx.stroke(); ctx.globalAlpha = 1;
    }
    function curve(a) {
        const out = [];
        for (let i = 0; i <= 14; i++) { const t = i / 14, k = 1 - t; out.push([k * k * a[0] + 2 * k * t * a[2] + t * t * a[4], k * k * a[1] + 2 * k * t * a[3] + t * t * a[5]]); }
        return out;
    }
    function arrow(ctx, a) {
        const line = curve(a), end = line[14], before = line[11], angle = Math.atan2(end[1] - before[1], end[0] - before[0]);
        pen(ctx, line, 1.5);
        for (const d of [2.55, -2.55]) pen(ctx, [end, [end[0] + Math.cos(angle + d) * 9, end[1] + Math.sin(angle + d) * 9]], 1.5);
    }
    function lettering(ctx, value, x, y, size, align, colour = CREAM) {
        ctx.font = `${size}px ${HAND}`; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillStyle = colour; ctx.strokeStyle = colour; ctx.lineWidth = size * .022;
        ctx.fillText(value, x, y); ctx.strokeText(value, x, y);
    }
    // "whale (in clouds)" becomes two lines with the bracket below, "count the sheep" breaks at the space nearest the middle.
    function lines(value, broken) {
        let cut = broken ? value.indexOf('(') : -1;
        if (broken && cut < 2 && value.length > 11) for (let i = 1, best = 99; i < value.length - 1; i++) if (value[i] === ' ' && Math.abs(i - value.length / 2) < best) { best = Math.abs(i - value.length / 2); cut = i; }
        return cut > 1 ? [value.slice(0, cut).trim(), value.slice(cut).trim()] : [value];
    }

    // Long words of some languages shrink until they fit into the free space beside the machine.
    function room(ctx, rows, item) {
        if (!item.room) return item.size;
        ctx.font = `${item.size}px ${HAND}`;
        return item.size * Math.min(1, item.room / Math.max(1, ...rows.map((row, i) => ctx.measureText(row).width + i * 7)));
    }

    function star(ctx, x, y, r) {
        ctx.beginPath();
        for (let i = 0; i < 8; i++) { const a = i / 8 * 6.2832 - Math.PI / 2, q = i % 2 ? r * .22 : r * (i % 4 ? .8 : 1.25); ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * q, y + Math.sin(a) * q); }
        ctx.closePath(); ctx.fillStyle = CREAM; ctx.fill();
    }
    function plank(ctx, d) {
        ctx.fillStyle = FILL; ctx.fillRect(d.x, d.y, d.w, 12);
        pen(ctx, [[d.x, d.y], [d.x + d.w, d.y], [d.x + d.w, d.y + 12], [d.x, d.y + 12], [d.x, d.y]], 1.8);
        for (let x = d.x + 6; x < d.x + d.w - 6; x += 5.2 + seeded(x) * 2) pen(ctx, [[x, d.y + 10], [x + 4.500, d.y + 5 - seeded(x + 3) * 2]], .8, BLUE, .8);
        for (const x of [d.x + 26, d.x + d.w - 26]) { pen(ctx, [[x - 10, d.y + 12], [x, d.y + 24], [x + 10, d.y + 12]], 1.8); node(ctx, x, d.y + 6); }
    }
    function fence(ctx, x, y) {
        for (const h of [-24, -12]) gild(ctx, [[x - 17, y + h], [x + 17, y + h]], 2.6);
        for (const dx of [-9, 9]) gild(ctx, [[x + dx, y], [x + dx, y - 31]], 3.2);
    }
    function grass(ctx, x, y) { for (const [dx, h, lean] of [[-7, 9, -5], [-3, 13, -2], [1, 14, 2], [5, 10, 6]]) pen(ctx, [[x + dx, y], [x + dx + lean * .4, y - h * .6], [x + dx + lean, y - h]], 1.3); }
    function measure(ctx, d) {
        const upright = d.x0 === d.x1, len = upright ? d.y1 - d.y0 : d.x1 - d.x0;
        if (len < 60) return;
        ctx.save(); ctx.translate(d.x0, d.y0); if (upright) ctx.rotate(Math.PI / 2);
        const half = d.label.length * 4.300 + 8, mid = len / 2;
        for (const x of [0, len]) pen(ctx, [[x, -10], [x, 10]], 1.4, CREAM, .85);
        pen(ctx, [[3, 0], [mid - half, 0]], 1.2, CREAM, .75); pen(ctx, [[mid + half, 0], [len - 3, 0]], 1.2, CREAM, .75);
        for (const [x, s] of [[2, 1], [len - 2, -1]]) for (const dy of [-4, 4]) pen(ctx, [[x, 0], [x + 9 * s, dy]], 1.2, CREAM, .85);
        lettering(ctx, d.label, mid, 1, 14.500, 'center');
        ctx.restore();
    }

    function prepare(canvas, plan, scale) {
        const w = Math.max(1, Math.round(plan.W * plan.u * scale)), h = Math.max(1, Math.round(plan.H * plan.u * scale));
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.setTransform(plan.u * scale, 0, 0, plan.u * scale, 0, 0); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        return ctx;
    }

    // The drawing itself. `words` maps the note keys to the language of the desktop.
    function paint(canvas, plan, scale, words) {
        const ctx = prepare(canvas, plan, scale);
        for (const d of plan.doodles) if (d.kind === 'plank') plank(ctx, d);
        for (const line of plan.wires) for (const [a, b] of visible(line)) gild(ctx, stretch(line, a, b), line.style === 'pipe' ? 5.4 : 3.6);
        for (const s of plan.symbols) {
            ctx.save(); ctx.translate(s.x, s.y); if (s.vertical) ctx.rotate(Math.PI / 2);
            if (s.name === 'transistor') transistor(ctx); else gild(ctx, s.name === 'coil' ? coil(s.w) : resistor(s.w), 3);
            ctx.restore();
            if (s.name !== 'transistor' && !s.vertical) for (const dx of [-s.w / 2, s.w / 2]) node(ctx, s.x + dx, s.y);
        }
        for (const part of plan.parts.row || []) {
            if (part.name === 'bells') gild(ctx, [[part.x - 63, part.y], [part.x - 63, part.y - 46], [part.x + 63, part.y - 46], [part.x + 63, part.y]], 3.6);
            if (part.name === 'horn') gild(ctx, [[part.x - 17, part.y], [part.x + 17, part.y]], 3.6);
        }
        for (const [x, y] of plan.nodes) node(ctx, x, y);
        for (const d of plan.dims) measure(ctx, d);
        for (const d of plan.doodles) if (d.kind === 'star') star(ctx, d.x, d.y, d.size);
        const c = plan.parts.counter;
        if (c && !plan.slim) { fence(ctx, c.x + 146, plan.ground - 2); fence(ctx, c.x - 146, plan.ground - 2); grass(ctx, c.x + 172, plan.ground - 3); grass(ctx, c.x - 176, plan.ground - 3); }
        for (const item of plan.texts) {
            const value = item.literal || words[item.key];
            if (!value) continue;
            const rows = lines(value, item.break), size = room(ctx, rows, item);
            rows.forEach((row, i) => lettering(ctx, row, item.x + i * 7, item.y + (i - (rows.length - 1)) * item.size * 1.12 + (rows.length > 1 ? 2 : 0), size, item.align));
            if (item.underline) { const w = ctx.measureText(value).width; for (const dy of [13, 17]) pen(ctx, [[item.x - 2 + dy - 13, item.y + dy], [item.x + w + 4 - (dy - 13) * 2, item.y + dy - 1]], 1.2, CREAM, .8); }
            if (item.arrow) arrow(ctx, item.arrow);
        }
        return canvas;
    }

    // Moments: 0 = there from the start, 255 = last stroke.
    function moments(canvas, plan, scale) {
        const ctx = prepare(canvas, plan, scale), grey = v => { const g = Math.round(Math.max(1, Math.min(254, v * 255))); return `rgb(${g},${g},${g})`; };
        const main = plan.main;
        ctx.globalCompositeOperation = 'lighten'; ctx.lineCap = 'butt';
        const run = (line, from, to, width) => {
            const n = Math.max(2, Math.ceil(line.length / 16));
            for (let i = 0; i < n; i++) {
                const a = window.AuraNightSketchbookPlan.at(line, line.length * i / n), b = window.AuraNightSketchbookPlan.at(line, line.length * (i + 1.15) / n);
                ctx.strokeStyle = grey(from + (to - from) * i / n); ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
            }
        };
        run(main, plan.reveal(0), plan.reveal(1), 30);
        plan.wires.slice(1).forEach((line, i) => run(line, .46 + i * .04, .60 + i * .05, 14));
        const box = (x, y, w, h, at) => { ctx.fillStyle = grey(at); ctx.fillRect(x, y, w, h); };
        const near = plan.moment;
        for (const s of plan.symbols) box(s.x - (s.vertical ? 26 : s.w / 2 + 6), s.y - (s.vertical ? s.w / 2 : 26), s.vertical ? 52 : s.w + 12, s.vertical ? s.w : 70, near(s.x, s.y) + .02);
        for (const item of plan.texts) {
            const at = Math.min(.95, near(item.x, item.y) + .10), a = item.arrow;
            box(item.x - (item.align === 'center' ? 80 : 6), item.y - 28, 170, 44, at);
            if (a) box(Math.min(a[0], a[2], a[4]) - 12, Math.min(a[1], a[3], a[5]) - 4, Math.abs(a[4] - a[0]) + 34, Math.abs(a[5] - a[1]) + 16, at + .03);
        }
        for (const d of plan.dims) { const upright = d.x0 === d.x1; if (upright) box(d.x0 - 14, d.y0 - 12, 28, d.y1 - d.y0 + 24, .93); else box(d.x0 - 4, d.y0 - 14, d.x1 - d.x0 + 8, 28, .93); }
        for (const d of plan.doodles) if (d.kind === 'star') box(d.x - 14, d.y - 14, 28, 28, .3 + seeded(d.x) * .6); else box(d.x - 4, d.y - 4, d.w + 8, 40, .10);
        ctx.globalCompositeOperation = 'destination-over'; box(0, 0, plan.W, plan.H, .95);
        return canvas;
    }

    // Small labels that lie on top of a sprite: the date on the calendar sheet and the name plate of the counter.
    const TAGS = { width: 512, height: 256, day: [0, 0, 160, 176], plate: [168, 0, 344, 72], zed: [168, 80, 64, 64], note: [240, 80, 64, 64], bang: [312, 80, 64, 64], mA: [384, 80, 96, 64] };
    function tags(canvas, words, date, language) {
        canvas.width = TAGS.width; canvas.height = TAGS.height;
        const ctx = canvas.getContext('2d');
        ctx.lineCap = ctx.lineJoin = 'round';
        const fit = (value, size, room) => { ctx.font = `${size}px ${HAND}`; const w = ctx.measureText(value).width; return w > room ? size * room / w : size; };
        let month = '', weekday = '';
        try { month = date.toLocaleDateString(language || undefined, { month: 'short' }); weekday = date.toLocaleDateString(language || undefined, { weekday: 'long' }); } catch (_) { month = String(date.getMonth() + 1); }
        if (words.blank) {                                              // poster of the wallpaper: a moon in place of a date
            ctx.fillStyle = '#16275c'; ctx.beginPath(); ctx.arc(80, 104, 42, 0, 7); ctx.arc(98, 92, 36, 0, 7, true); ctx.fill();
            lettering(ctx, 'z z z', 340, 36, 44, 'center', '#16275c');
        } else {
            lettering(ctx, month.replace('.', ''), 80, 21, fit(month, 34, 96), 'center', '#fff6e0');
            lettering(ctx, String(date.getDate()), 80, 92, 84, 'center', '#16275c');
            lettering(ctx, weekday, 80, 152, fit(weekday, 28, 140), 'center', '#a63a30');
            lettering(ctx, words.counter || '', 340, 38, fit(words.counter || '', 46, 300), 'center', '#16275c');
        }
        lettering(ctx, 'z', 200, 112, 60, 'center'); lettering(ctx, '♪', 272, 112, 50, 'center', GOLD_LIGHT);
        lettering(ctx, 'mA', 432, 112, 46, 'center', '#16275c');
        for (const [a, b] of [[-.5, 20], [0, 24], [.5, 20]]) { ctx.strokeStyle = CREAM; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(344 + Math.sin(a) * 16, 138 - Math.cos(a) * 16); ctx.lineTo(344 + Math.sin(a) * (24 + b), 138 - Math.cos(a) * (24 + b)); ctx.stroke(); }
        return canvas;
    }

    window.AuraNightSketchbookInk = { paint, moments, tags, TAGS, HAND };
})();
