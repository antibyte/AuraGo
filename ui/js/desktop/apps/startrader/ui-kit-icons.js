/* StarTrader ui-kit-icons: art-backed icon canvases (goods, equipment, emblems) with drawn fallbacks. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const CATEGORY_COLORS = {
        basics: '#c9b27a', raw: '#9b7b5b', refined: '#7d93a8', manufactured: '#d0763a',
        luxury: '#c45aa0', hightech: '#46b4c8', restricted: '#c8a83a', illegal: '#b8402f'
    };
    const SLOT_COLORS = { primary: '#d0763a', secondary: '#b8402f', turret: '#46b4c8', utility: '#7d93a8' };
    const SERVICE_ICONS = { gate_pass: ['equip-7', 3], paint_job: ['equip-7', 4], repair_kit: ['equip-7', 5] };
    const SERVICE_COLOR = '#f2a93b';
    const INK_DARK = '#1b1626';

    // A faction colour that is too dark to read on the navy panels is mixed towards cream until it has some light in it.
    function lift(color, minLight) {
        const m = /^#([0-9a-f]{6})$/i.exec(String(color || ''));
        if (!m) return color || null;
        const want = typeof minLight === 'number' ? minLight : 0.5;
        const c = [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16)];
        const cream = [239, 226, 194];
        const lum = function (v) { return (0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]) / 255; };
        if (lum(c) >= want) return color;
        for (let k = 1; k <= 20; k++) {
            const f = k / 20;
            const mix = [0, 1, 2].map(function (i) { return Math.round(c[i] + (cream[i] - c[i]) * f); });
            if (lum(mix) >= want || k === 20) return '#' + mix.map(function (v) { return (v < 16 ? '0' : '') + v.toString(16); }).join('');
        }
        return color;
    }

    function attach(kit, opts) {
        const o = opts || {};
        const signal = o.signal || null;
        const t = o.t || kit.t || function (k) { return k; };

        function dprOf() {
            const d = Number(root.devicePixelRatio) || 1;
            return Math.max(1, Math.min(2, d));
        }

        // One canvas that redraws itself when art sheets arrive. `paint(ctx, px)` draws everything.
        function canvasFor(px, cls, paint, sheetId) {
            const size = Math.max(8, Math.round(px || 64));
            const dpr = dprOf();
            const canvas = kit.el('canvas', {
                className: ['stt-icon', cls],
                attrs: { width: Math.round(size * dpr), height: Math.round(size * dpr), 'aria-hidden': 'true' },
                style: { width: size + 'px', height: size + 'px' }
            });
            let unsub = null;
            let seen = false;
            function draw() {
                const ctx = canvas.getContext && canvas.getContext('2d');
                if (!ctx) return;
                ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
                ctx.clearRect(0, 0, size, size);
                try { paint(ctx, size); } catch (e) { /* art is optional; the canvas stays empty */ }
            }
            draw();
            if (ST.art && typeof ST.art.onChange === 'function' && !(signal && signal.aborted)) {
                unsub = ST.art.onChange(function (id) {
                    if (canvas.isConnected) seen = true; else if (seen) { if (unsub) { unsub(); unsub = null; } return; }
                    if (id === sheetId || id === '*atlas' || !sheetId) draw();
                });
                if (signal) signal.addEventListener('abort', function () { if (unsub) { unsub(); unsub = null; } }, { once: true });
            }
            return canvas;
        }

        function drawArt(ctx, sheet, frame, px, tint) {
            if (!ST.art || typeof ST.art.draw !== 'function') return false;
            const art = { fit: 'contain', fallback: 'none' };
            if (tint) art.tint = tint;
            return ST.art.draw(ctx, sheet, frame, 0, 0, px, px, art) === true;
        }

        // A picture that is still on its way (atlas or sheet not decoded yet) leaves the canvas empty instead of flashing a
        // grey stand-in disc; the canvas redraws itself when the sheet arrives. The drawn disc is only for a missing art.
        function artPending(sheet) {
            const A = ST.art;
            if (!A || typeof A.sheet !== 'function') return false;
            if (typeof A.ready === 'function' && !A.ready()) return true;
            const s = A.sheet(sheet);
            return !!s && (s.state === 'idle' || s.state === 'queued' || s.state === 'loading');
        }

        function paintArt(ctx, sheet, frame, px, tint, fallback) {
            if (sheet && drawArt(ctx, sheet, frame, px, tint)) return true;
            if (sheet && artPending(sheet)) return false;
            fallback();
            return false;
        }

        function disc(ctx, px, color, label) {
            const r = px / 2 - 2;
            ctx.beginPath();
            ctx.arc(px / 2, px / 2, Math.max(2, r), 0, Math.PI * 2);
            ctx.fillStyle = color;
            ctx.fill();
            ctx.lineWidth = Math.max(1, px / 24);
            ctx.strokeStyle = 'rgba(27,22,38,.55)';
            ctx.stroke();
            if (label) {
                ctx.fillStyle = INK_DARK;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.font = '600 ' + Math.round(px * 0.36) + 'px "StarTrader Display", sans-serif';
                ctx.fillText(label, px / 2, px / 2 + px * 0.02);
            }
        }

        function shield(ctx, px, fillColor, lineColor, label) {
            const w = px * 0.78;
            const h = px * 0.9;
            const x = (px - w) / 2;
            const y = (px - h) / 2;
            ctx.beginPath();
            ctx.moveTo(x, y + h * 0.08);
            ctx.lineTo(x + w / 2, y);
            ctx.lineTo(x + w, y + h * 0.08);
            ctx.lineTo(x + w, y + h * 0.55);
            ctx.quadraticCurveTo(x + w, y + h * 0.88, x + w / 2, y + h);
            ctx.quadraticCurveTo(x, y + h * 0.88, x, y + h * 0.55);
            ctx.closePath();
            ctx.fillStyle = fillColor;
            ctx.fill();
            ctx.lineWidth = Math.max(1.5, px / 18);
            ctx.strokeStyle = lineColor;
            ctx.stroke();
            if (label) {
                ctx.fillStyle = lineColor;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.font = '600 ' + Math.round(px * (label.length > 2 ? 0.26 : 0.32)) + 'px "StarTrader Display", sans-serif';
                ctx.fillText(label, px / 2, px / 2 + px * 0.03);
            }
        }

        function two(name) { return String(name || '?').replace(/\s+/g, '').slice(0, 2); }

        function goodsIcon(id, px) {
            const c = ST.goods && ST.goods.get ? ST.goods.get(id) : null;
            const name = ST.goods && ST.goods.nameKey ? t(ST.goods.nameKey(id)) : String(id);
            const sheet = c && c.icon ? c.icon[0] : null;
            const frame = c && c.icon ? c.icon[1] : 0;
            const color = CATEGORY_COLORS[c && c.cat] || '#c9b27a';
            const canvas = canvasFor(px, 'stt-icon--goods', function (ctx, size) {
                paintArt(ctx, sheet, frame, size, null, function () { disc(ctx, size, color, two(name)); });
            }, sheet);
            canvas.dataset.icon = String(id);
            return canvas;
        }

        function equipIcon(id, px) {
            const service = SERVICE_ICONS[id] || null;
            const item = !service && ST.equipment && ST.equipment.get ? ST.equipment.get(id) : null;
            const ic = service || (item && item.icon) || null;
            let name = String(id);
            try { if (ST.equipment && ST.equipment.nameKey) name = t(ST.equipment.nameKey(id)); } catch (e) { /* raw id */ }
            const color = service ? SERVICE_COLOR : (SLOT_COLORS[item && item.slot] || '#7d93a8');
            const canvas = canvasFor(px, 'stt-icon--equip', function (ctx, size) {
                paintArt(ctx, ic ? ic[0] : null, ic ? ic[1] : 0, size, null, function () { disc(ctx, size, color, two(name)); });
            }, ic ? ic[0] : null);
            canvas.dataset.icon = String(id);
            return canvas;
        }

        function emblem(faction, px) {
            const f = faction || null;
            const idx = f && typeof f.emblem === 'number' ? f.emblem : -1;
            const sheet = idx >= 0 ? 'emblem-' + (1 + Math.floor(idx / 6)) : null;
            const canvas = canvasFor(px || 48, 'stt-emblem', function (ctx, size) {
                const tint = f && f.colors ? lift(f.colors.a) : null;
                if (sheet && drawArt(ctx, sheet, idx % 6, size, tint)) return;
                if (sheet && artPending(sheet)) return;
                if (!f) { shield(ctx, size, '#6b6a72', '#b9b7c0', ''); return; }
                const colors = f.colors || {};
                shield(ctx, size, colors.a || '#6b6a72', colors.b || '#efe2c2', String(f.short || '').slice(0, 3));
            }, sheet);
            return canvas;
        }

        function icon(spec, px) {
            const s = spec || {};
            const size = px || 24;
            if (s.sheet) {
                return canvasFor(size, 'stt-icon--art', function (ctx, sz) {
                    paintArt(ctx, s.sheet, s.frame | 0, sz, null, function () { disc(ctx, sz, '#7d93a8', ''); });
                }, s.sheet);
            }
            const glyph = kit.el('span', { className: 'stt-icon stt-icon--glyph', text: s.glyph || '◆', attrs: { 'aria-hidden': 'true' } });
            glyph.style.setProperty('font-size', Math.round(size) + 'px');
            return glyph;
        }

        kit.goodsIcon = goodsIcon;
        kit.equipIcon = equipIcon;
        kit.emblem = emblem;
        kit.icon = icon;
    }

    ST.kitIcons = { attach: attach, lift: lift };
})(typeof window !== 'undefined' ? window : globalThis);
