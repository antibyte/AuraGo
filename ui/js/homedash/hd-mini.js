// HomeDash miniature: a dashboard page as a small schematic in the dashboard's own theme, for the dashboard list. create({look, tiles, scheme, parent}) draws a
// nested .hd-root (its own theme, palette and scheme, E.view.paintRoot) with one real card frame per tile and a plain drawing of the widget type in it. The
// drawings show the kind of widget, never a value: the list has no entity states. tiles are the summary's preview entries {x, y, w, h, type, variant} on the
// 12-column grid; the page keeps its real size (1164 px) and is scaled to the parent (--hd-mini-s, ResizeObserver). Decorative: aria-hidden, no motion.
(function () {
    'use strict';
    const E = window.HomeDashEngine;
    if (!E || !E.view || typeof E.view.paintRoot !== 'function' || !E.icons) throw new Error('hd-mini.js: load hd-view.js first');
    const { el, svg, setVars, clamp } = E.core, COLS = 12, COL = 84, ROW = 92, GAP = 12, PAGE = COLS * COL + (COLS + 1) * GAP, MAX = 24, PAD = 16;
    const span = (n, unit) => n * unit + (n - 1) * GAP, int = (v, lo, hi) => clamp(Math.round(Number(v)) || 0, lo, hi);
    const rect = (cls, x, y, w, h, r) => svg('rect', { class: cls, x, y, width: Math.max(0, w), height: Math.max(0, h), rx: r === undefined ? h / 2 : r });
    const circle = (cls, cx, cy, r) => svg('circle', { class: cls, cx, cy, r });
    function arc(cls, cx, cy, r, from, to, width) {   // degrees, 0 at the top, clockwise
        const at = a => { const x = (a - 90) * Math.PI / 180; return (cx + r * Math.cos(x)).toFixed(1) + ' ' + (cy + r * Math.sin(x)).toFixed(1); };
        return svg('path', { class: cls, d: 'M' + at(from) + 'A' + r + ' ' + r + ' 0 ' + (to - from > 180 ? 1 : 0) + ' 1 ' + at(to), 'stroke-width': width });
    }
    const wave = (x, y, w, h) => { let d = ''; for (let i = 0; i <= 24; i++) { const f = i / 24; d += (i ? 'L' : 'M') + (x + f * w).toFixed(1) + ' ' + (y + h * (0.5 - 0.34 * Math.sin(f * 5.2 - 0.6) - 0.12 * Math.sin(f * 13))).toFixed(1); } return d; };
    // The drawing of one widget in a card of w x h px.
    function glyph(type, variant, w, h) {
        const out = [], top = PAD + 20, cx = w / 2, cy = top + (h - top - PAD) / 2, inner = w - 2 * PAD, lit = type === 'light' ? 'hd-mini-lit' : 'hd-mini-acc', tile = variant === 'tile' && h >= 140;
        if (!tile || type !== 'switch') out.push(rect('hd-mini-mute', PAD, PAD, Math.min(inner, type === 'climate' ? 78 : 58), 8));
        if (['dial', 'arc', 'needle'].includes(variant) && Math.min(w, h) >= 140) {
            const r = Math.min(inner, h - top - 8) / 2 - 8, y = top + r + 8;
            out.push(circle('hd-mini-disc', cx, y, r * 0.7), arc('hd-mini-line hd-mini-trk', cx, y, r, -135, 135, 14), arc('hd-mini-line ' + lit, cx, y, r, -135, variant === 'needle' ? 70 : 40, 14), rect('hd-mini-ink', cx - r * 0.32, y - r * 0.13, r * 0.64, r * 0.26, 8));
        } else if (variant === 'sparkline' && h >= 140) out.push(rect('hd-mini-ink', PAD, top, Math.min(96, inner * 0.5), 26, 8), svg('path', { class: 'hd-mini-line ' + lit, d: wave(PAD, h * 0.55, inner, h * 0.36), 'stroke-width': 5 }));
        else if (tile) out.push(rect('hd-mini-wash ' + lit, 0, 0, w, h, 0), circle(lit, cx, cy - (type === 'light' ? 12 : 4), Math.min(26, w * 0.2)), type === 'light' ? rect('hd-mini-trk', PAD, h - PAD - 10, inner, 10) : null, type === 'light' ? rect(lit, PAD, h - PAD - 10, inner * 0.62, 10) : null);
        else if (h > w * 1.4) out.push(rect('hd-mini-trk', cx - 7, top + 4, 14, h - top - PAD - 4), rect(lit, cx - 7, top + 4 + (h - top - PAD - 4) * 0.42, 14, (h - top - PAD - 4) * 0.58));
        else if (['slider', 'bar', 'fader'].includes(variant)) out.push(rect('hd-mini-trk', PAD, cy - 5, inner, 10), rect(lit, PAD, cy - 5, inner * 0.58, 10), variant === 'bar' ? null : circle('hd-mini-ink', PAD + inner * 0.58, cy, 11));
        else if (type === 'switch') out.push(rect('hd-mini-acc', cx - 25, cy - 15, 50, 30), circle('hd-mini-knob', cx + 10, cy, 11));
        else if (variant === 'segmented') out.push(rect('hd-mini-trk', PAD, cy - 15, inner, 30, 10), rect('hd-mini-acc', PAD + inner / 3, cy - 15, inner / 3, 30, 10));
        else if (variant === 'comfort') out.push(rect('hd-mini-ink', PAD, top, Math.min(76, inner * 0.5), 24, 8), rect('hd-mini-trk', PAD, top + 36, inner, h - top - 36 - PAD, 12), rect('hd-mini-acc', cx - 18, top + 36 + (h - top - 36 - PAD) / 2 - 12, 36, 24, 8));
        else if (variant === 'stepper') out.push(circle('hd-mini-trk', PAD + 15, cy, 15), circle('hd-mini-trk', w - PAD - 15, cy, 15), rect('hd-mini-ink', cx - 18, cy - 9, 36, 18, 6));
        else if (type === 'action' || type === 'select') out.push(rect('hd-mini-trk', PAD, cy - 15, inner, 30, 12), rect('hd-mini-mute', cx - Math.min(34, inner * 0.3), cy - 4, Math.min(68, inner * 0.6), 8));
        else out.push(rect('hd-mini-ink', PAD, cy - 14, Math.min(92, inner * 0.62), 28, 8), inner > 96 ? rect('hd-mini-mute', PAD + Math.min(92, inner * 0.62) + 8, cy - 14, 22, 9) : null);
        return out.filter(Boolean);
    }
    function create(o) {
        const opts = o || {}, page = el('div', { class: 'hd-mini-page' }), root = el('div', { class: 'hd-root hd-mini', 'aria-hidden': 'true' }, page), look = opts.look && typeof opts.look === 'object' ? opts.look : {}, theme = E.themes.has(look.family) ? look.family : 'glass';
        E.view.paintRoot(root, { family: theme, palette: look.palette && look.palette.mode ? look.palette : { mode: 'signature' }, backdrop: look.backdrop, density: 'comfortable', radius_scale: Number(look.radius_scale) || 1 }, opts.scheme, 'none');
        const tiles = (Array.isArray(opts.tiles) ? opts.tiles : []).slice(0, MAX);
        for (const raw of tiles) {
            const x = int(raw.x, 0, COLS - 1), y = int(raw.y, 0, 60), w = int(raw.w, 1, COLS - x), h = int(raw.h, 1, 12), pw = span(w, COL), ph = span(h, ROW);
            const tile = el('div', { class: 'hd-widget hd-mini-tile', 'data-hd-type': String(raw.type || ''), 'data-hd-size': w + 'x' + h, ...E.themes.attrs(theme) },
                el('div', { class: 'hd-frame' }, svg('svg', { class: 'hd-mini-g', viewBox: '0 0 ' + pw + ' ' + ph, 'aria-hidden': 'true' }, glyph(String(raw.type || ''), String(raw.variant || ''), pw, ph))));
            setVars(tile, { '--hd-mx': GAP + x * (COL + GAP) + 'px', '--hd-my': GAP + y * (ROW + GAP) + 'px', '--hd-mw': pw + 'px', '--hd-mh': ph + 'px' }); page.appendChild(tile);
        }
        if (!tiles.length) root.appendChild(el('span', { class: 'hd-mini-none' }, E.icons.icon('dashboard')));
        if (opts.parent) opts.parent.appendChild(root);
        let looked = false;
        const fit = width => { if (!(width > 0)) return; setVars(root, { '--hd-mini-s': Math.round(width / PAGE * 10000) / 10000 }); if (!looked && look.palette && look.palette.mode === 'theme') { looked = true; E.widgets.applyLook(root); } };
        const RO = typeof ResizeObserver === 'function' ? ResizeObserver : null, ro = RO ? new RO(() => fit(root.clientWidth)) : null; if (ro) ro.observe(root);
        return Object.freeze({ el: root, fit, destroy() { if (ro) ro.disconnect(); root.remove(); } });
    }
    E.mini = Object.freeze({ PAGE, create, glyph });
})();
