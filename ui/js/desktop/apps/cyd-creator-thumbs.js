// CYD Creator thumbnails (P.thumbs): canvas miniatures of a CYD screen and the small drawing of the
// board around them (.cydc-mini). Only pixels are drawn — no widget DOM, so ids and test hooks are
// never duplicated. Colours come from the theme tokens (P.render.colors); layout values are
// untrusted: finite integers only, clamped, at most MAX_WIDGETS widgets, never a throw.
(function () {
    'use strict';

    const P = window.CYDCreatorParts = window.CYDCreatorParts || {};
    const MAX_WIDGETS = 200;
    const MAX_DEPTH = 4;
    const MAX_SIDE = 2048;
    const COLOR = /^(#[0-9A-Fa-f]{6}|rgba?\([\d\s.,]+\))$/;
    const YELLOW = /^esp32-(2432s|3248s)/i;
    const TAU = Math.PI * 2;

    function pcbOf(boardId) { return typeof boardId === 'string' && YELLOW.test(boardId) ? 'yellow' : 'dark'; }

    function int(v, min, max, fallback) {
        return typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.round(v))) : fallback;
    }
    function obj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
    function str(v) { return typeof v === 'string' ? v.slice(0, 64) : ''; }
    function list(v) { return Array.isArray(v) ? v : []; }
    function sizeOf(size) {
        const s = obj(size);
        return { w: int(s.w, 1, MAX_SIDE, 320), h: int(s.h, 1, MAX_SIDE, 240) };
    }

    // device returns {el, canvas}: the board drawing with the screen canvas. The longer side of the
    // screen is --cc-mini-size, so portrait and landscape fit the same square.
    function device(spec) {
        const s = obj(spec);
        const size = sizeOf(s.size);
        const long = Math.max(size.w, size.h);
        const canvas = P.util.el('canvas', { class: 'cydc-mini-screen', 'aria-hidden': 'true' });
        const el = P.util.el('span', {
            class: 'cydc-mini' + (s.cls ? ' ' + s.cls : ''),
            dataset: { pcb: s.pcb === 'dark' ? 'dark' : 'yellow', orientation: size.h > size.w ? 'portrait' : 'landscape' },
            style: { '--cc-mini-fx': (size.w / long).toFixed(4), '--cc-mini-fy': (size.h / long).toFixed(4) }
        }, canvas);
        return { el, canvas };
    }

    // ── painting primitives (device coordinates) ────────────────────────────

    function painter(ctx, theme, scale) {
        const tk = obj(obj(theme).tokens);
        const radius = int(tk.radius, 0, 64, 0);
        const hair = 1 / scale;
        const ok = c => typeof c === 'string' && COLOR.test(c);
        function path(x, y, w, h, r) {
            const k = Math.max(0, Math.min(r, w / 2, h / 2));
            ctx.beginPath();
            ctx.moveTo(x + k, y);
            ctx.arcTo(x + w, y, x + w, y + h, k);
            ctx.arcTo(x + w, y + h, x, y + h, k);
            ctx.arcTo(x, y + h, x, y, k);
            ctx.arcTo(x, y, x + w, y, k);
            ctx.closePath();
        }
        return {
            tk, radius, hair, ok,
            box(x, y, w, h, r, color, alpha) {
                if (!ok(color) || w <= 0 || h <= 0) return;
                ctx.globalAlpha = alpha === undefined ? 1 : alpha;
                ctx.fillStyle = color;
                path(x, y, w, h, r || 0);
                ctx.fill();
                ctx.globalAlpha = 1;
            },
            frame(x, y, w, h, r, color, width, alpha) {
                if (!ok(color) || w <= 0 || h <= 0 || width <= 0) return;
                const lw = Math.max(hair, width);
                ctx.globalAlpha = alpha === undefined ? 1 : alpha;
                ctx.strokeStyle = color;
                ctx.lineWidth = lw;
                path(x + lw / 2, y + lw / 2, w - lw, h - lw, (r || 0) - lw / 2);
                ctx.stroke();
                ctx.globalAlpha = 1;
            },
            // bar is a line of text seen from afar.
            bar(x, y, w, h, color, alpha) { this.box(x, y, w, h, h / 2, color, alpha === undefined ? 0.85 : alpha); },
            dot(x, y, r, color) {
                if (!ok(color) || r <= 0) return;
                ctx.fillStyle = color;
                ctx.beginPath();
                ctx.arc(x, y, r, 0, TAU);
                ctx.fill();
            },
            ring(x, y, r, from, to, color, width, cap) {
                if (!ok(color) || r <= 0) return;
                ctx.strokeStyle = color;
                ctx.lineWidth = Math.max(hair, width);
                ctx.lineCap = cap || 'round';
                ctx.beginPath();
                ctx.arc(x, y, r, from, to);
                ctx.stroke();
                ctx.lineCap = 'butt';
            },
            poly(points, color, width) {
                if (!ok(color) || points.length < 2) return;
                ctx.strokeStyle = color;
                ctx.lineWidth = Math.max(hair, width);
                ctx.lineJoin = 'round';
                ctx.lineCap = 'round';
                ctx.beginPath();
                points.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
                ctx.stroke();
                ctx.lineCap = 'butt';
            },
            clip(x, y, w, h, fn) {
                ctx.save();
                ctx.beginPath();
                ctx.rect(x, y, w, h);
                ctx.clip();
                fn();
                ctx.restore();
            },
            shift(x, y, fn) {
                ctx.save();
                ctx.translate(x, y);
                fn();
                ctx.restore();
            }
        };
    }

    // ── widgets ─────────────────────────────────────────────────────────────

    function colorsOf(theme, style) {
        if (P.render && typeof P.render.colors === 'function') return P.render.colors(theme, style);
        const tk = obj(obj(theme).tokens);
        return { bg: null, text: tk.text, accent: tk.accent, border: tk.border, bw: null, radius: int(tk.radius, 0, 64, 0), ownRadius: null, textSet: false, accentSet: false, borderSet: false };
    }

    function ratio(props, dflt) {
        const min = int(props.min, -1e9, 1e9, 0);
        const max = int(props.max, -1e9, 1e9, 100);
        const value = int(props.value, -1e9, 1e9, dflt);
        return max > min ? Math.max(0, Math.min(1, (value - min) / (max - min))) : 0;
    }

    // Font height of a widget's text in device pixels.
    function fontPx(theme, props) { return int(props.size, 8, 64, 0) || int(obj(theme).font_size, 8, 64, 16); }

    // textBar draws one line of text as a bar: its length follows the string, never past the box.
    function textBar(g, text, x, y, w, h, px, color, align, alpha) {
        const bh = Math.max(3, Math.min(h, px * 0.5));
        const len = Math.min(w, Math.max(bh * 2, str(text).length * px * 0.52));
        if (!str(text)) return 0;
        const left = align === 'center' ? x + (w - len) / 2 : align === 'right' ? x + w - len : x;
        g.bar(left, y + (h - bh) / 2, len, bh, color, alpha);
        return len;
    }

    // surface paints the card of a container or input: fill and the theme border.
    function surface(g, c, w, h, fallback, borderDefault) {
        g.box(0, 0, w, h, c.radius, c.bg || fallback);
        const bw = c.bw === null ? (borderDefault === undefined ? int(g.tk.border_width, 0, 8, 1) : borderDefault) : c.bw;
        if (bw > 0) g.frame(0, 0, w, h, c.radius, c.border, bw);
    }

    function button(g, theme, c, x, y, w, h, label, px) {
        const kind = obj(theme).button_style || 'filled';
        const bh = Math.max(3, Math.min(h * 0.3, px * 0.5));
        const len = Math.min(w * 0.72, Math.max(w * 0.34, str(label).length * px * 0.52));
        const cx = x + (w - len) / 2;
        if (kind === 'filled') {
            g.box(x, y, w, h, c.radius, c.bg || c.accent);
            g.bar(cx, y + (h - bh) / 2, len, bh, c.textSet ? c.text : g.tk.on_accent, 0.95);
            return;
        }
        if (c.bg) g.box(x, y, w, h, c.radius, c.bg);
        if (kind === 'outline') g.frame(x, y, w, h, c.radius, c.borderSet ? c.border : g.tk.accent, c.bw === null ? Math.max(1, int(g.tk.border_width, 0, 8, 1)) : c.bw);
        const color = c.textSet ? c.text : g.tk.accent;
        g.bar(cx, y + (h - bh) / 2, len, bh, color, 0.95);
        if (kind === 'bracket') {
            const t = Math.max(1.5, bh * 0.35);
            [[cx - bh * 1.4, 1], [cx + len + bh * 1.4, -1]].forEach(([bx, dir]) => {
                g.poly([[bx + dir * bh * 0.6, y + h / 2 - bh], [bx, y + h / 2 - bh], [bx, y + h / 2 + bh], [bx + dir * bh * 0.6, y + h / 2 + bh]], color, t);
            });
        }
    }

    const DRAW = {
        label(g, x) {
            if (x.c.bg) g.box(0, 0, x.w, x.h, x.c.ownRadius || 0, x.c.bg);
            const text = str(x.props.text === undefined ? 'Label' : x.props.text);
            const line = x.px * 1.2;
            const need = Math.max(1, Math.ceil(text.length * x.px * 0.52 / Math.max(1, x.w)));
            const lines = Math.max(1, Math.min(need, Math.floor(x.h / line), 6));
            for (let i = 0; i < lines; i++) {
                // A wrapped paragraph ends on a shorter line.
                const part = lines > 1 && i === lines - 1 ? text.slice(0, Math.ceil(text.length / lines * 0.7)) : text;
                textBar(g, part, 0, i * line, x.w, Math.min(line, x.h), x.px, x.c.text, x.props.align);
            }
        },
        button(g, x) {
            button(g, x.theme, x.c, 0, 0, x.w, x.h, x.props.text === undefined ? 'Button' : x.props.text, x.px);
        },
        image(g, x) {
            const s = Math.min(x.w, x.h);
            g.box(0, 0, x.w, x.h, Math.min(x.c.radius, s / 4), x.c.bg || g.tk.surface_alt);
            const ox = (x.w - s) / 2, oy = (x.h - s) / 2;
            g.dot(ox + s * 0.68, oy + s * 0.32, s * 0.09, g.tk.text_muted);
            g.poly([[ox + s * 0.16, oy + s * 0.78], [ox + s * 0.4, oy + s * 0.46], [ox + s * 0.56, oy + s * 0.66], [ox + s * 0.68, oy + s * 0.54], [ox + s * 0.84, oy + s * 0.78]], g.tk.text_muted, Math.max(1.5, s * 0.06));
        },
        panel(g, x) { surface(g, x.c, x.w, x.h, g.tk.surface); },
        line(g, x) {
            const t = int(x.props.thickness, 1, 16, 2);
            const color = x.c.accentSet ? x.c.accent : g.tk.border;
            if (x.props.orientation === 'vertical') g.box((x.w - t) / 2, 0, t, x.h, t / 2, color);
            else g.box(0, (x.h - t) / 2, x.w, t, t / 2, color);
        },
        switch(g, x) {
            const on = x.props.checked === true;
            const d = Math.max(4, x.h - 6);
            g.box(0, 0, x.w, x.h, x.h / 2, on ? x.c.accent : x.c.bg || g.tk.surface_alt);
            const cx = on ? x.w - 3 - d / 2 : 3 + d / 2;
            g.dot(cx, x.h / 2, d / 2, g.tk.text);
            g.ring(cx, x.h / 2, d / 2 - 1, 0, TAU, g.tk.accent, 2);
        },
        checkbox(g, x) {
            const s = Math.min(x.h, Math.round(x.px * 1.2) + 4);
            const on = x.props.checked === true;
            const r = Math.min(s / 3, g.radius);
            g.box(0, 0, s, s, r, on ? x.c.accent : g.tk.surface);
            g.frame(0, 0, s, s, r, g.tk.border, Math.max(1, int(g.tk.border_width, 0, 8, 1)));
            if (on) g.poly([[s * 0.24, s * 0.52], [s * 0.43, s * 0.7], [s * 0.76, s * 0.32]], g.tk.on_accent, Math.max(1.5, s * 0.12));
            textBar(g, x.props.text === undefined ? 'Option' : x.props.text, s + 8, 0, x.w - s - 8, s, x.px, x.c.text);
        },
        slider(g, x) {
            const r = ratio(x.props, 50);
            const vertical = x.h > x.w;
            const cross = vertical ? x.w : x.h;
            const k = cross / 2 + 3;
            g.box(0, 0, x.w, x.h, cross / 2, x.c.bg || g.tk.surface_alt);
            if (vertical) g.box(0, x.h * (1 - r), x.w, x.h * r, cross / 2, x.c.accent);
            else g.box(0, 0, x.w * r, x.h, cross / 2, x.c.accent);
            const cx = vertical ? x.w / 2 : x.w * r;
            const cy = vertical ? x.h * (1 - r) : x.h / 2;
            g.dot(cx, cy, k, g.tk.text);
            g.ring(cx, cy, k - 1, 0, TAU, g.tk.accent, 2);
        },
        arc(g, x) {
            const size = Math.min(x.w, x.h);
            const sw = Math.max(2, Math.min(13, size / 2));
            const rad = Math.max(1, size / 2 - sw / 2);
            const start = Math.PI * 0.75;
            const end = start + Math.PI * 1.5 * ratio(x.props, 50);
            g.ring(size / 2, size / 2, rad, start, start + Math.PI * 1.5, g.tk.surface_alt, sw);
            g.ring(size / 2, size / 2, rad, start, end, x.c.accent, sw);
            g.dot(size / 2 + rad * Math.cos(end), size / 2 + rad * Math.sin(end), sw / 2 + 3, g.tk.text);
        },
        spinner(g, x) {
            const size = Math.min(x.w, x.h);
            const sw = Math.max(2, Math.min(13, size * 0.16));
            const rad = Math.max(1, size / 2 - sw / 2);
            g.ring(size / 2, size / 2, rad, 0, TAU, g.tk.surface_alt, sw);
            g.ring(size / 2, size / 2, rad, -Math.PI / 2, Math.PI * 0.6, x.c.accent, sw);
        },
        gauge(g, x) {
            const size = Math.min(x.w, x.h);
            const cx = x.w / 2, cy = x.h / 2;
            const rad = size / 2;
            const bw = x.c.bw === null ? int(g.tk.border_width, 0, 8, 1) : x.c.bw;
            g.dot(cx, cy, rad, x.c.bg || g.tk.surface);
            if (bw > 0) g.ring(cx, cy, rad - bw / 2, 0, TAU, x.c.border, bw);
            const start = Math.PI * 0.75;
            g.ring(cx, cy, rad - bw - 2, start, start + Math.PI * 1.5, x.c.text, 2);
            for (let i = 0; i <= 6; i++) {
                const a = start + Math.PI * 1.5 * i / 6;
                const r1 = rad - bw - 3, r2 = r1 - Math.max(4, size * 0.07);
                g.poly([[cx + r1 * Math.cos(a), cy + r1 * Math.sin(a)], [cx + r2 * Math.cos(a), cy + r2 * Math.sin(a)]], x.c.text, 2);
            }
            const a = start + Math.PI * 1.5 * ratio(x.props, 40);
            g.poly([[cx, cy], [cx + rad * 0.68 * Math.cos(a), cy + rad * 0.68 * Math.sin(a)]], x.c.accent, Math.max(3, size * 0.035));
            g.dot(cx, cy, Math.max(2.5, size * 0.04), x.c.accent);
        },
        bar(g, x) {
            const r = ratio(x.props, 30);
            const vertical = x.h > x.w;
            const k = Math.min(x.w, x.h) / 2;
            g.box(0, 0, x.w, x.h, k, x.c.bg || g.tk.surface_alt);
            if (vertical) g.box(0, x.h * (1 - r), x.w, x.h * r, k, x.c.accent);
            else g.box(0, 0, x.w * r, x.h, k, x.c.accent);
        },
        led(g, x) {
            const color = g.ok(x.props.color) ? x.props.color : x.c.accent;
            const on = x.props.on !== false;
            const r = Math.min(x.w, x.h) / 2;
            if (on) { g.box(x.w / 2 - r * 1.45, x.h / 2 - r * 1.45, r * 2.9, r * 2.9, r * 1.45, color, 0.28); }
            g.box(x.w / 2 - r, x.h / 2 - r, r * 2, r * 2, r, color, on ? 1 : 0.35);
            if (on) g.dot(x.w / 2 - r * 0.3, x.h / 2 - r * 0.3, r * 0.22, g.tk.on_accent);
        },
        dropdown(g, x) {
            surface(g, x.c, x.w, x.h, g.tk.surface);
            const opts = list(x.props.options);
            textBar(g, opts[int(x.props.selected, 0, 63, 0)] || 'Eins', 10, 0, x.w - 34, x.h, x.px, x.c.text);
            const s = Math.min(5, x.h / 6);
            g.poly([[x.w - 14 - s, x.h / 2 - s / 2], [x.w - 14, x.h / 2 + s / 2], [x.w - 14 + s, x.h / 2 - s / 2]], x.c.text, 2);
        },
        roller(g, x) {
            surface(g, x.c, x.w, x.h, g.tk.surface);
            const rows = int(x.props.visible_rows, 1, 7, 3);
            const rh = x.h / rows;
            const mid = Math.floor(rows / 2);
            g.box(0, mid * rh, x.w, rh, 0, x.c.accent);
            for (let i = 0; i < rows; i++) {
                const len = x.w * (i === mid ? 0.5 : 0.4);
                g.bar((x.w - len) / 2, i * rh + rh / 2 - 3, len, 6, i === mid ? g.tk.on_accent : x.c.text, i === mid ? 0.95 : 0.5);
            }
        },
        textarea(g, x) {
            surface(g, x.c, x.w, x.h, g.tk.surface);
            const text = str(x.props.text);
            textBar(g, text || str(x.props.placeholder) || 'Placeholder', 8, 0, x.w - 16, Math.min(x.h, x.px * 2.2), x.px, text ? x.c.text : g.tk.text_muted);
            const caret = 8 + Math.min(x.w - 18, Math.max(8, (text || '').length * x.px * 0.52) + 3);
            if (text) g.box(caret, Math.min(x.h, x.px * 2.2) / 2 - x.px / 2, 2, x.px, 0, x.c.accent);
        },
        spinbox(g, x) {
            const side = Math.min(x.h, x.w / 3);
            const flat = colorsOf(x.theme, null);
            [0, x.w - side].forEach((left, i) => {
                g.shift(left, 0, () => {
                    const kind = obj(x.theme).button_style || 'filled';
                    const ink = kind === 'filled' ? g.tk.on_accent : g.tk.accent;
                    if (kind === 'filled') g.box(0, 0, side, x.h, flat.radius, g.tk.accent);
                    else if (kind === 'outline') g.frame(0, 0, side, x.h, flat.radius, g.tk.accent, 1.5);
                    const s = Math.min(side, x.h) * 0.22;
                    g.poly([[side / 2 - s, x.h / 2], [side / 2 + s, x.h / 2]], ink, 2.5);
                    if (i) g.poly([[side / 2, x.h / 2 - s], [side / 2, x.h / 2 + s]], ink, 2.5);
                });
            });
            g.shift(side + 4, 0, () => {
                const w = Math.max(0, x.w - 2 * side - 8);
                surface(g, x.c, w, x.h, g.tk.surface);
                textBar(g, '000', 0, 0, w, x.h, x.px * 1.1, x.c.text, 'center');
            });
        },
        keypad(g, x) {
            surface(g, x.c, x.w, x.h, g.tk.surface);
            const pad = Math.min(10, x.w / 16), gap = Math.min(7, x.w / 24);
            const kw = (x.w - 2 * pad - 2 * gap) / 3, kh = (x.h - 2 * pad - 3 * gap) / 4;
            for (let r = 0; r < 4; r++) for (let col = 0; col < 3; col++) {
                const left = pad + col * (kw + gap), top = pad + r * (kh + gap);
                g.box(left, top, kw, kh, g.radius, g.tk.surface_alt);
                g.dot(left + kw / 2, top + kh / 2, Math.max(1.5, Math.min(kw, kh) * 0.11), g.tk.text);
            }
        },
        chart(g, x) {
            surface(g, x.c, x.w, x.h, g.tk.surface);
            const pad = Math.min(10, x.w / 12);
            const w = x.w - 2 * pad, h = x.h - 2 * pad;
            for (let i = 0; i < 3; i++) g.box(pad, pad + h * i / 2 - g.hair / 2, w, g.hair, 0, g.tk.border);
            const hues = [x.c.accent, g.tk.success, g.tk.warning, g.tk.danger];
            const points = int(x.props.points, 2, 16, 10);
            const series = Math.max(1, Math.min(4, list(x.props.series).length));
            for (let s = 0; s < series; s++) {
                const at = i => 0.5 + 0.35 * Math.sin(i * 0.9 + s * 1.7);
                if (x.props.kind === 'bar') {
                    const block = w / points, col = Math.max(1, block * 0.7 / series);
                    for (let i = 0; i < points; i++) g.box(pad + i * block + block * 0.15 + s * col, pad + h * (1 - at(i)), col, h * at(i), Math.min(2, col / 2), hues[s]);
                } else {
                    const pts = [];
                    for (let i = 0; i < points; i++) pts.push([pad + w * i / (points - 1), pad + h * (1 - at(i))]);
                    g.poly(pts, hues[s], 2.5);
                    pts.forEach(p => g.dot(p[0], p[1], 2.5, hues[s]));
                }
            }
        },
        table(g, x) {
            surface(g, x.c, x.w, x.h, g.tk.surface);
            const cols = int(x.props.columns, 1, 8, 2), rows = int(x.props.rows, 1, 32, 3);
            const rh = Math.max(14, Math.min(34, x.h / rows));
            const cw = x.w / cols;
            g.clip(0, 0, x.w, x.h, () => {
                for (let r = 0; r < rows && r * rh < x.h; r++) for (let col = 0; col < cols; col++) {
                    g.box(col * cw + 2, r * rh + 2, cw - 4, rh - 4, Math.min(g.radius, 6), g.tk.surface_alt);
                    g.bar(col * cw + 8, r * rh + rh / 2 - 2.5, Math.max(4, (cw - 16) * (r === 0 ? 0.75 : 0.55)), 5, g.tk.text, r === 0 ? 0.9 : 0.6);
                }
            });
        },
        list(g, x) {
            surface(g, x.c, x.w, x.h, g.tk.surface);
            const items = list(x.props.items === undefined ? ['Eintrag 1', 'Eintrag 2'] : x.props.items);
            const rh = Math.round(x.px * 2.2);
            g.clip(0, 0, x.w, x.h, () => {
                for (let i = 0; i < items.length && i < 16 && i * rh < x.h; i++) {
                    textBar(g, items[i] || ' ', 14, i * rh, x.w - 28, rh, x.px, g.tk.text);
                    g.box(10, (i + 1) * rh - g.hair, x.w - 20, Math.max(1, g.hair), 0, g.tk.border);
                }
            });
        },
        msgbox(g, x) {
            const c = x.c;
            g.box(0, 0, x.w, x.h, c.radius, c.bg || g.tk.surface);
            const head = Math.min(36, x.h * 0.28);
            const title = x.props.title === undefined ? 'Hinweis' : x.props.title;
            if (str(title)) {
                g.clip(0, 0, x.w, head, () => g.box(0, 0, x.w, head + c.radius, c.radius, g.tk.surface_alt));
                textBar(g, title, 10, 0, x.w - 20, head, x.px, c.text);
            }
            const body = x.h - head * 2.2;
            if (body > 8) {
                textBar(g, str(x.props.text) || 'Message text here', 10, head + 6, x.w - 20, 12, x.px, c.text, 'left', 0.55);
                if (body > 30) textBar(g, 'More text', 10, head + 22, x.w - 20, 12, x.px, c.text, 'left', 0.55);
            }
            const buttons = list(x.props.buttons === undefined ? ['OK'] : x.props.buttons).slice(0, 4);
            if (buttons.length) {
                const bh = Math.min(28, x.h * 0.22);
                const bw = Math.min(90, (x.w - 8 * (buttons.length + 1)) / buttons.length);
                const gap = (x.w - bw * buttons.length) / (buttons.length + 1);
                const flat = colorsOf(x.theme, null);
                buttons.forEach((label, i) => button(g, x.theme, flat, gap + i * (bw + gap), x.h - bh - 8, bw, bh, label, x.px * 0.9));
            }
            g.frame(0, 0, x.w, x.h, c.radius, c.border, c.bw === null ? Math.max(1, int(g.tk.border_width, 0, 8, 1)) : c.bw);
        },
        tabview(g, x, children) {
            const c = x.c;
            const tabs = list(x.props.tabs === undefined ? ['Tab 1', 'Tab 2'] : x.props.tabs).slice(0, 8);
            const pos = ['bottom', 'left', 'right'].includes(x.props.bar_position) ? x.props.bar_position : 'top';
            const vertical = pos === 'left' || pos === 'right';
            const size = Math.min(int(x.props.bar_size, 20, 80, 40), vertical ? x.w : x.h);
            g.box(0, 0, x.w, x.h, c.ownRadius || 0, c.bg || g.tk.bg);
            const bar = { x: pos === 'right' ? x.w - size : 0, y: pos === 'bottom' ? x.h - size : 0, w: vertical ? size : x.w, h: vertical ? x.h : size };
            g.box(bar.x, bar.y, bar.w, bar.h, 0, g.tk.surface_alt);
            const n = tabs.length || 1;
            tabs.forEach((label, i) => {
                const t = vertical ? { x: bar.x, y: bar.y + i * bar.h / n, w: bar.w, h: bar.h / n } : { x: bar.x + i * bar.w / n, y: bar.y, w: bar.w / n, h: bar.h };
                if (i === 0) {
                    g.box(t.x, t.y, t.w, t.h, 0, g.tk.accent, 0.2);
                    g.box(t.x, t.y + t.h - 4, t.w, 4, 0, g.tk.accent);
                }
                const len = Math.min(t.w * 0.6, Math.max(10, str(label).length * x.px * 0.45));
                g.bar(t.x + (t.w - len) / 2, t.y + t.h / 2 - 3, len, 6, i === 0 ? g.tk.accent : g.tk.text, i === 0 ? 1 : 0.65);
            });
            children({ x: pos === 'left' ? size : 0, y: pos === 'top' ? size : 0, w: vertical ? x.w - size : x.w, h: vertical ? x.h : x.h - size });
        },
        qrcode(g, x) {
            // Black on white, as the device draws it whatever the theme.
            const n = 21, s = Math.min(x.w, x.h), m = s / n;
            const left = (x.w - s) / 2, top = (x.h - s) / 2;
            g.box(left, top, s, s, 0, 'rgb(255,255,255)');
            const finder = (r, c) => [[0, 0], [0, 14], [14, 0]].some(([fr, fc]) => r >= fr && r < fr + 7 && c >= fc && c < fc + 7);
            let seed = 7;
            for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
                seed = (seed * 75 + 74) % 65537;
                const fr = r < 7 ? r : r - 14, fc = c < 7 ? c : c - 14;
                const on = finder(r, c) ? Math.max(Math.abs(fr - 3), Math.abs(fc - 3)) !== 2 : seed % 2 === 0;
                if (on) g.box(left + c * m, top + r * m, m * 1.04, m * 1.04, 0, 'rgb(0,0,0)');
            }
        },
        canvas(g, x) {
            g.box(0, 0, x.w, x.h, Math.min(x.c.radius, 6), x.c.bg || g.tk.surface_alt);
            g.frame(0, 0, x.w, x.h, Math.min(x.c.radius, 6), g.tk.text_muted, 1.5, 0.7);
            const s = Math.min(x.w, x.h);
            g.poly([[x.w / 2 - s * 0.24, x.h / 2 + s * 0.16], [x.w / 2 - s * 0.06, x.h / 2 - s * 0.14], [x.w / 2 + s * 0.08, x.h / 2 + s * 0.08], [x.w / 2 + s * 0.24, x.h / 2 - s * 0.18]], g.tk.text_muted, Math.max(1.5, s * 0.04));
        },
        statusbar(g, x) {
            const c = x.c;
            g.box(0, 0, x.w, x.h, c.ownRadius || 0, c.bg || g.tk.surface);
            const bw = c.bw === null ? int(g.tk.border_width, 0, 8, 1) : c.bw;
            if (bw > 0) g.box(0, x.h - bw, x.w, bw, 0, c.border);
            const px = Math.max(10, x.px - 2);
            textBar(g, x.props.title || x.screenTitle || 'Screen', 8, 0, x.w * 0.55, x.h, px, c.text);
            let right = x.w - 8;
            const settings = obj(x.settings);
            if (x.props.show_clock !== false && settings.statusbar_clock !== false) {
                g.bar(right - 26, x.h / 2 - 3, 26, 6, c.text);
                right -= 34;
            }
            if (x.props.show_wifi !== false && settings.wifi !== 'off') {
                const r = Math.min(6, x.h / 3);
                const cy = x.h / 2 + r / 2;
                g.dot(right - r, cy, 1.6, c.text);
                [0.55, 1].forEach(k => g.ring(right - r, cy, r * k + 1, Math.PI * 1.27, Math.PI * 1.73, c.text, 1.6));
            }
        }
    };

    function unknown(g, x) {
        const danger = g.tk.danger;
        g.box(0, 0, x.w, x.h, Math.min(g.radius, 6), danger, 0.12);
        g.frame(0, 0, x.w, x.h, Math.min(g.radius, 6), danger, 1.5);
        const s = Math.min(x.w, x.h) * 0.22;
        g.poly([[x.w / 2 - s, x.h / 2 - s], [x.w / 2 + s, x.h / 2 + s]], danger, 2);
        g.poly([[x.w / 2 + s, x.h / 2 - s], [x.w / 2 - s, x.h / 2 + s]], danger, 2);
    }

    const CONTAINERS = { panel: true, tabview: true };

    function widgets(g, state, items, depth, box) {
        for (const item of list(items)) {
            if (state.left <= 0) return;
            const w = obj(item);
            if (w.hidden === true) continue;
            state.left--;
            const type = str(w.type);
            const x = {
                theme: state.theme,
                props: obj(w.props),
                c: colorsOf(state.theme, w.style),
                w: type === 'statusbar' && !(w.w > 0) ? box.w : int(w.w, 1, MAX_SIDE, 1),
                h: int(w.h, 1, MAX_SIDE, 1),
                settings: state.settings,
                screenTitle: state.screenTitle
            };
            x.px = fontPx(state.theme, x.props);
            g.shift(int(w.x, -4096, 4096, 0), int(w.y, -4096, 4096, 0), () => {
                const inside = area => {
                    if (depth >= MAX_DEPTH) return;
                    const shown = type === 'tabview' ? list(w.children).filter(k => !int(obj(k).tab, 0, 63, 0)) : w.children;
                    g.clip(area.x, area.y, area.w, area.h, () => g.shift(area.x, area.y, () => widgets(g, state, shown, depth + 1, area)));
                };
                const draw = Object.prototype.hasOwnProperty.call(DRAW, type) ? DRAW[type] : unknown;
                draw(g, x, inside);
                if (CONTAINERS[type] && type !== 'tabview') inside({ x: 0, y: 0, w: x.w, h: x.h });
            });
        }
    }

    // sample is the neutral screen of a theme: status strip, headline, two cards, accent button.
    function sample(g, theme, size) {
        const W = size.w, H = size.h, tk = g.tk;
        const unit = Math.min(W, H) / 240;
        const pad = 16 * unit;
        const strip = 26 * unit;
        const bw = int(tk.border_width, 0, 8, 1);
        g.box(0, 0, W, strip, 0, tk.surface);
        if (bw) g.box(0, strip - bw, W, bw, 0, tk.border);
        g.bar(pad * 0.6, strip / 2 - 3.5 * unit, W * 0.2, 7 * unit, tk.text);
        [0, 1, 2].forEach(i => g.dot(W - pad * 0.7 - i * 13 * unit, strip / 2, 3.5 * unit, tk.text_muted));
        g.bar(pad, strip + 18 * unit, W * 0.46, 13 * unit, tk.text, 1);
        g.bar(pad, strip + 39 * unit, W * 0.3, 7 * unit, tk.text_muted, 1);
        const portrait = H > W;
        const buttonH = 36 * unit;
        const top = strip + 58 * unit;
        const bottom = H - pad - buttonH - 12 * unit;
        const gap = 10 * unit;
        const cw = portrait ? W - 2 * pad : (W - 2 * pad - gap) / 2;
        const ch = portrait ? (bottom - top - gap) / 2 : bottom - top;
        [0, 1].forEach(i => {
            const x = pad + (portrait ? 0 : i * (cw + gap));
            const y = top + (portrait ? i * (ch + gap) : 0);
            g.box(x, y, cw, ch, g.radius, tk.surface);
            if (bw) g.frame(x, y, cw, ch, g.radius, tk.border, bw);
            g.bar(x + 10 * unit, y + ch * 0.2, cw * 0.4, 7 * unit, tk.text_muted, 1);
            g.bar(x + 10 * unit, y + ch * 0.48, cw * (i ? 0.44 : 0.58), 13 * unit, i ? tk.accent : tk.text, 1);
            if (ch > 50 * unit) {
                g.box(x + 10 * unit, y + ch * 0.8, cw - 20 * unit, 5 * unit, 2.5 * unit, tk.surface_alt);
                g.box(x + 10 * unit, y + ch * 0.8, (cw - 20 * unit) * (i ? 0.4 : 0.7), 5 * unit, 2.5 * unit, tk.accent);
            }
        });
        button(g, theme, colorsOf(theme, null), pad, H - pad - buttonH, portrait ? W - 2 * pad : W * 0.46, buttonH, 'Continue', 16 * unit);
    }

    // paint draws {theme, size, screen, project} into the canvas at its CSS size and the device
    // pixel ratio; screen null draws the neutral sample. Returns false when there is nothing to draw on.
    function paint(canvas, spec) {
        if (!canvas || typeof canvas.getContext !== 'function') return false;
        try {
            const s = obj(spec);
            const size = sizeOf(s.size);
            const theme = obj(s.theme);
            const ctx = canvas.getContext('2d');
            if (!ctx) return false;
            const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
            const cssW = canvas.clientWidth || size.w;
            const cssH = canvas.clientHeight || cssW * size.h / size.w;
            const width = Math.max(1, Math.min(4096, Math.round(cssW * dpr)));
            const height = Math.max(1, Math.min(4096, Math.round(cssH * dpr)));
            if (canvas.width !== width) canvas.width = width;
            if (canvas.height !== height) canvas.height = height;
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.clearRect(0, 0, width, height);
            ctx.setTransform(width / size.w, 0, 0, height / size.h, 0, 0);
            const g = painter(ctx, theme, width / size.w);
            const screen = s.screen ? obj(s.screen) : null;
            g.box(0, 0, size.w, size.h, 0, g.tk.bg);
            if (!screen) {
                sample(g, theme, size);
                return true;
            }
            const own = colorsOf(theme, screen.style).bg;
            if (own) g.box(0, 0, size.w, size.h, 0, own);
            const state = { theme, left: MAX_WIDGETS, settings: obj(obj(s.project).settings), screenTitle: str(screen.title) };
            g.clip(0, 0, size.w, size.h, () => widgets(g, state, screen.widgets, 1, { x: 0, y: 0, w: size.w, h: size.h }));
            return true;
        } catch (err) {
            console.warn('cyd-creator thumbnail failed', err);
            return false;
        }
    }

    P.thumbs = { paint, device, pcbOf };
})();
