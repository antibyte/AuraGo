/* radar-scope-draw.js - pure Canvas2D drawing routines and pointer helpers shared by the scope and the topology */
(function () {
    'use strict';

    const TAU = Math.PI * 2;
    const WARN = [245, 158, 11];
    const CRIT = [239, 68, 68];
    const OK = [52, 211, 153];
    const SLATE = [148, 163, 184];

    // ---- colour helpers -------------------------------------------------------------------------------------------

    const hexCache = new Map();
    function hexRgb(hex) {
        const key = String(hex || '');
        let v = hexCache.get(key);
        if (v) return v;
        const m = key.match(/^#([0-9a-f]{6})$/i);
        v = m ? [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16)] : [148, 163, 184];
        hexCache.set(key, v);
        return v;
    }

    function rgba(rgb, a) {
        return 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + (a === undefined ? 1 : Math.round(a * 1000) / 1000) + ')';
    }

    function mixRgb(a, b, t) {
        return [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)];
    }

    // Resolves any CSS colour (hex, rgb, oklch, color-mix ...) to [r, g, b] through a 1x1 canvas.
    let probeCtx = null;
    function cssToRgb(css, fallback) {
        try {
            if (!probeCtx) {
                const c = document.createElement('canvas');
                c.width = 1;
                c.height = 1;
                probeCtx = c.getContext('2d', { willReadFrequently: true });
            }
            probeCtx.clearRect(0, 0, 1, 1);
            probeCtx.fillStyle = '#010203';
            probeCtx.fillStyle = String(css || '');
            if (probeCtx.fillStyle === '#010203' && String(css || '').trim().toLowerCase() !== '#010203') return fallback;
            probeCtx.fillRect(0, 0, 1, 1);
            const d = probeCtx.getImageData(0, 0, 1, 1).data;
            return [d[0], d[1], d[2]];
        } catch (_) {
            return fallback;
        }
    }

    // Reads --rdr-accent / --rdr-accent-2 / --rdr-accent-ink and the fonts from the app root once and after invalidate().
    function createPalette(hostEl) {
        let cached = null;
        let version = 0;
        let probe = null;
        function resolveVar(name, fallback) {
            probe.style.color = 'var(' + name + ')';
            const col = getComputedStyle(probe).color;
            probe.style.color = '';
            return cssToRgb(col, fallback);
        }
        function read() {
            const parent = hostEl.parentNode;
            if (!parent || !hostEl.isConnected) return null;
            if (!probe) {
                probe = document.createElement('span');
                probe.className = 'rdr-color-probe';
                probe.setAttribute('aria-hidden', 'true');
            }
            if (probe.parentNode !== parent) parent.appendChild(probe);
            const root = hostEl.closest('.rdr-app') || hostEl;
            const cs = getComputedStyle(root);
            const mono = (cs.getPropertyValue('--rdr-mono') || '').trim() || 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
            version++;
            cached = {
                accent: resolveVar('--rdr-accent', [16, 185, 129]),
                accent2: resolveVar('--rdr-accent-2', [52, 211, 153]),
                ink: resolveVar('--rdr-accent-ink', [3, 16, 11]),
                ui: cs.fontFamily || 'system-ui, sans-serif',
                mono,
                version
            };
            return cached;
        }
        return {
            get() {
                return cached || read() || { accent: [16, 185, 129], accent2: [52, 211, 153], ink: [3, 16, 11], ui: 'system-ui, sans-serif', mono: 'ui-monospace, Consolas, monospace', version: 0 };
            },
            invalidate() { cached = null; },
            dispose() { if (probe && probe.parentNode) probe.parentNode.removeChild(probe); probe = null; }
        };
    }

    // ---- geometry helpers -----------------------------------------------------------------------------------------

    // Aligns a stroke coordinate so that a line of the given width lands on whole device pixels.
    function crisp(v, lw, dpr) {
        const w = Math.max(1, Math.round((lw || 1) * dpr));
        return w % 2 ? (Math.floor(v * dpr) + 0.5) / dpr : Math.round(v * dpr) / dpr;
    }

    function roundRectPath(ctx, x, y, w, h, r) {
        const rr = Math.min(r, w / 2, h / 2);
        ctx.beginPath();
        ctx.moveTo(x + rr, y);
        ctx.arcTo(x + w, y, x + w, y + h, rr);
        ctx.arcTo(x + w, y + h, x, y + h, rr);
        ctx.arcTo(x, y + h, x, y, rr);
        ctx.arcTo(x, y, x + w, y, rr);
        ctx.closePath();
    }

    function angDiff(a, b) {
        let d = (a - b) % TAU;
        if (d < 0) d += TAU;
        return d;
    }

    // ---- glyphs (Path2D built from RadarCore.categorySvg, cached per category) ------------------------------------

    const glyphCache = new Map();
    function glyphParts(category) {
        let parts = glyphCache.get(category);
        if (parts) return parts;
        parts = [];
        const svg = window.RadarCore.categorySvg(category, 24);
        const tags = svg.match(/<(rect|circle|path)\b[^>]*>/g) || [];
        tags.forEach(tag => {
            const attrs = {};
            tag.replace(/([a-z-]+)="([^"]*)"/g, (_, k, v) => { attrs[k] = v; return ''; });
            const p = new Path2D();
            let fill = false;
            if (tag.indexOf('<rect') === 0) {
                const x = +attrs.x || 0;
                const y = +attrs.y || 0;
                const w = +attrs.width || 0;
                const h = +attrs.height || 0;
                if (typeof p.roundRect === 'function' && attrs.rx) p.roundRect(x, y, w, h, +attrs.rx);
                else p.rect(x, y, w, h);
            } else if (tag.indexOf('<circle') === 0) {
                const rad = +attrs.r || 0;
                p.moveTo((+attrs.cx || 0) + rad, +attrs.cy || 0);
                p.arc(+attrs.cx || 0, +attrs.cy || 0, rad, 0, TAU);
                fill = rad <= 1;
            } else if (attrs.d) {
                p.addPath(new Path2D(attrs.d));
            }
            parts.push({ path: p, fill });
        });
        glyphCache.set(category, parts);
        return parts;
    }

    function drawGlyph(ctx, category, cx, cy, size, color) {
        const parts = glyphParts(category || 'unknown');
        const s = size / 24;
        ctx.save();
        ctx.translate(cx - size / 2, cy - size / 2);
        ctx.scale(s, s);
        ctx.lineWidth = Math.max(1.6, 1.15 / s);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        parts.forEach(pt => { if (pt.fill) ctx.fill(pt.path); else ctx.stroke(pt.path); });
        ctx.restore();
    }

    // ---- glow sprites (no shadowBlur in the frame loop) -----------------------------------------------------------

    const spriteCache = new Map();
    function glowSprite(rgb, radius, dpr) {
        const key = rgb.join(',') + '|' + radius + '|' + dpr;
        let c = spriteCache.get(key);
        if (c) return c;
        const size = Math.ceil(radius * 2 * dpr);
        c = document.createElement('canvas');
        c.width = size;
        c.height = size;
        const g = c.getContext('2d');
        const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
        grad.addColorStop(0, rgba(rgb, 0.7));
        grad.addColorStop(0.3, rgba(rgb, 0.26));
        grad.addColorStop(0.65, rgba(rgb, 0.07));
        grad.addColorStop(1, rgba(rgb, 0));
        g.fillStyle = grad;
        g.fillRect(0, 0, size, size);
        // evict the oldest sprite instead of dropping the whole cache (no churn at the cap)
        while (spriteCache.size >= 160) spriteCache.delete(spriteCache.keys().next().value);
        spriteCache.set(key, c);
        return c;
    }

    function drawGlow(ctx, rgb, x, y, radius, alpha, dpr) {
        const r = Math.max(4, Math.round(radius / 2) * 2);
        const sprite = glowSprite(rgb, r, dpr);
        const prev = ctx.globalAlpha;
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha)) * prev;
        ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
        ctx.globalAlpha = prev;
    }

    // ---- labels ---------------------------------------------------------------------------------------------------

    const widthCache = new Map();
    function textWidth(ctx, font, text) {
        const key = font + '|' + text;
        let w = widthCache.get(key);
        if (w === undefined) {
            ctx.font = font;
            w = ctx.measureText(text).width;
            if (widthCache.size > 600) widthCache.clear();
            widthCache.set(key, w);
        }
        return w;
    }

    function fitText(ctx, font, text, maxW) {
        const s = String(text == null ? '' : text);
        if (textWidth(ctx, font, s) <= maxW) return s;
        let lo = 1;
        let hi = s.length;
        while (lo < hi) {
            const mid = (lo + hi + 1) >> 1;
            if (textWidth(ctx, font, s.slice(0, mid) + '\u2026') <= maxW) lo = mid; else hi = mid - 1;
        }
        return s.slice(0, lo) + '\u2026';
    }

    const PILL_H = 17;

    // items: [{key, text, x, y, r, priority, selected, force, outward, maxW}]; obstacles: circles [{key, x, y, r}] or rects [{x, y, w, h}].
    // Returns Map key -> {x, y, w, h, text, leader: {x1, y1, x2, y2} | null}. Labels that fit nowhere are left out.
    function placeLabels(ctx, font, items, bounds, obstacles) {
        const sorted = items.slice().sort((a, b) => b.priority - a.priority);
        const placed = [];
        const out = new Map();
        const pad = 3;
        function free(rect, ownKey) {
            if (rect.x < bounds.l || rect.y < bounds.t || rect.x + rect.w > bounds.r || rect.y + rect.h > bounds.b) return false;
            for (let i = 0; i < placed.length; i++) {
                const p = placed[i];
                if (rect.x < p.x + p.w + pad && rect.x + rect.w > p.x - pad && rect.y < p.y + p.h + 1 && rect.y + rect.h > p.y - 1) return false;
            }
            for (let i = 0; i < obstacles.length; i++) {
                const o = obstacles[i];
                if (o.key === ownKey) continue;
                if (o.w) {
                    if (rect.x < o.x + o.w + 2 && rect.x + rect.w > o.x - 2 && rect.y < o.y + o.h + 1 && rect.y + rect.h > o.y - 1) return false;
                    continue;
                }
                const nx = Math.max(rect.x, Math.min(o.x, rect.x + rect.w));
                const ny = Math.max(rect.y, Math.min(o.y, rect.y + rect.h));
                if ((nx - o.x) * (nx - o.x) + (ny - o.y) * (ny - o.y) < o.r * o.r) return false;
            }
            return true;
        }
        sorted.forEach(it => {
            const text = fitText(ctx, font, it.text, it.maxW || 132);
            const w = Math.ceil(textWidth(ctx, font, text)) + 12;
            const h = PILL_H;
            const gap = it.r + 5;
            const cands = [];
            if (it.selected) {
                const ang = it.outward || 0;
                [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9].forEach(da => {
                    const a = ang + da;
                    const dist = it.r + 24;
                    const ax = it.x + Math.cos(a) * dist;
                    const ay = it.y + Math.sin(a) * dist;
                    const cs = Math.cos(a);
                    const rx = cs > 0.35 ? ax : cs < -0.35 ? ax - w : ax - w / 2;
                    cands.push({ x: rx, y: ay - h / 2, leader: true });
                });
            }
            const firstPlain = cands.length;
            cands.push(
                { x: it.x - w / 2, y: it.y + gap },
                { x: it.x - w / 2, y: it.y - gap - h },
                { x: it.x + gap, y: it.y - h / 2 },
                { x: it.x - gap - w, y: it.y - h / 2 },
                { x: it.x + 2, y: it.y + gap },
                { x: it.x - w - 2, y: it.y + gap },
                { x: it.x + 2, y: it.y - gap - h },
                { x: it.x - w - 2, y: it.y - gap - h }
            );
            let chosen = null;
            for (let i = 0; i < cands.length; i++) {
                const c = { x: Math.round(cands[i].x), y: Math.round(cands[i].y), w, h };
                if (free(c, it.key)) { chosen = { rect: c, leader: !!cands[i].leader }; break; }
            }
            if (!chosen && it.force) {
                const c0 = cands[firstPlain];
                chosen = { rect: { x: Math.round(Math.max(bounds.l, Math.min(bounds.r - w, c0.x))), y: Math.round(Math.max(bounds.t, Math.min(bounds.b - h, c0.y))), w, h }, leader: false };
            }
            if (!chosen) return;
            const rc = chosen.rect;
            placed.push(rc);
            let leader = null;
            if (chosen.leader) {
                const tx = Math.max(rc.x, Math.min(it.x, rc.x + rc.w));
                const ty = rc.y + rc.h / 2;
                const ang = Math.atan2(ty - it.y, tx - it.x);
                leader = { x1: it.x + Math.cos(ang) * (it.r + 3), y1: it.y + Math.sin(ang) * (it.r + 3), x2: tx, y2: ty };
            }
            // ax/ay: where the contact was when the label was placed, so a cached layout can be translated during pan/zoom
            out.set(it.key, { x: rc.x, y: rc.y, w, h, text, leader, ax: it.x, ay: it.y });
        });
        return out;
    }

    // style: {font, sel, hov, offline, accent, dim}
    function drawLabel(ctx, lab, style) {
        const x = lab.x;
        const y = lab.y;
        if (lab.leader && style.accent) {
            ctx.strokeStyle = rgba(style.accent, 0.7);
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(lab.leader.x1, lab.leader.y1);
            ctx.lineTo(lab.leader.x2, lab.leader.y2);
            ctx.stroke();
        }
        roundRectPath(ctx, x, y, lab.w, lab.h, lab.h / 2);
        const strong = style.sel || style.hov;
        ctx.fillStyle = 'rgba(6,11,20,' + (strong ? '0.94' : '0.74') + ')';
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = style.sel && style.accent ? rgba(style.accent, 0.85) : strong ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.07)';
        ctx.stroke();
        ctx.font = style.font;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = style.offline ? 'rgba(148,163,184,0.78)' : strong ? '#f8fafc' : style.dim ? 'rgba(203,213,225,0.7)' : 'rgba(226,232,240,0.92)';
        ctx.fillText(lab.text, x + lab.w / 2, y + lab.h / 2 + 0.5);
    }

    // ---- shared symbols -------------------------------------------------------------------------------------------

    function drawAlertMark(ctx, x, y, sev) {
        const col = sev === 'critical' ? CRIT : WARN;
        ctx.save();
        ctx.translate(x, y);
        ctx.beginPath();
        ctx.moveTo(0, -5);
        ctx.lineTo(5, 3.6);
        ctx.lineTo(-5, 3.6);
        ctx.closePath();
        ctx.fillStyle = rgba(col, 1);
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(6,11,20,0.95)';
        ctx.stroke();
        ctx.fillStyle = 'rgba(6,11,20,0.95)';
        ctx.fillRect(-0.55, -2, 1.1, 3.1);
        ctx.fillRect(-0.55, 1.9, 1.1, 1.1);
        ctx.restore();
    }

    function drawBrackets(ctx, x, y, half, len, color, rot) {
        ctx.save();
        ctx.translate(x, y);
        if (rot) ctx.rotate(rot);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.lineCap = 'round';
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([dx, dy]) => {
            ctx.beginPath();
            ctx.moveTo(dx * half, dy * (half - len));
            ctx.lineTo(dx * half, dy * half);
            ctx.lineTo(dx * (half - len), dy * half);
            ctx.stroke();
        });
        ctx.restore();
    }

    // Expanding ring that fades; t in 0..1.
    function drawPulseRing(ctx, x, y, r0, r1, t, rgb, lw) {
        if (t < 0 || t >= 1) return;
        ctx.strokeStyle = rgba(rgb, (1 - t) * 0.85);
        ctx.lineWidth = lw || 1.4;
        ctx.beginPath();
        ctx.arc(x, y, r0 + (r1 - r0) * t, 0, TAU);
        ctx.stroke();
    }

    // Contact of the scope. n: {x, y, r, rgb, hex}; f: {offline, gateway, isNew, sev, ports, flare, selected, hover}.
    function drawContact(ctx, n, f, now, animated, dpr) {
        const x = n.x;
        const y = n.y;
        let r = n.r;
        if (f.hover || f.selected) r += 1.2;
        const col = n.rgb;
        ctx.save();
        if (f.offline) {
            ctx.fillStyle = 'rgba(8,14,24,0.9)';
            ctx.strokeStyle = 'rgba(148,163,184,0.8)';
            ctx.lineWidth = 1.2;
            ctx.setLineDash([2.2, 2.2]);
            ctx.beginPath();
            ctx.arc(x, y, r, 0, TAU);
            ctx.fill();
            ctx.stroke();
            ctx.setLineDash([]);
        } else {
            const flare = f.flare || 0;
            drawGlow(ctx, col, x, y, r * 3.4 + flare * r * 1.6, 0.55 + flare * 0.45 + (f.hover || f.selected ? 0.25 : 0), dpr);
            ctx.fillStyle = n.hex;
            ctx.beginPath();
            ctx.arc(x, y, r, 0, TAU);
            ctx.fill();
            if (flare > 0.02) {
                ctx.fillStyle = 'rgba(255,255,255,' + (flare * 0.7).toFixed(3) + ')';
                ctx.beginPath();
                ctx.arc(x, y, r * 0.62, 0, TAU);
                ctx.fill();
            }
            ctx.lineWidth = 1;
            ctx.strokeStyle = 'rgba(6,11,20,0.9)';
            ctx.beginPath();
            ctx.arc(x, y, r, 0, TAU);
            ctx.stroke();
        }
        if (f.gateway) {
            ctx.strokeStyle = rgba(f.offline ? SLATE : col, 0.9);
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.arc(x, y, r + 3, 0, TAU);
            ctx.stroke();
            ctx.strokeStyle = rgba(f.offline ? SLATE : col, 0.45);
            ctx.beginPath();
            ctx.arc(x, y, r + 6, 0, TAU);
            ctx.stroke();
        } else if (f.ports > 0 && !f.offline) {
            const cnt = Math.min(6, f.ports);
            const orbit = r + 3.6;
            const spin = animated ? now * 0.0004 : 0;
            ctx.fillStyle = 'rgba(226,232,240,0.8)';
            ctx.beginPath();
            for (let i = 0; i < cnt; i++) {
                const a = (i / cnt) * TAU + spin;
                const px = x + Math.cos(a) * orbit;
                const py = y + Math.sin(a) * orbit;
                ctx.moveTo(px + 1.1, py);
                ctx.arc(px, py, 1.1, 0, TAU);
            }
            ctx.fill();
        }
        if (f.isNew) {
            const t = animated ? (now % 1800) / 1800 : 0.35;
            drawPulseRing(ctx, x, y, r + 4, r + 13, t, OK, 1.5);
            ctx.strokeStyle = rgba(OK, 0.9);
            ctx.lineWidth = 1.2;
            ctx.setLineDash([1.5, 2.5]);
            ctx.beginPath();
            ctx.arc(x, y, r + 4, 0, TAU);
            ctx.stroke();
            ctx.setLineDash([]);
        }
        if (f.sev === 'critical' || f.sev === 'warning') {
            const col2 = f.sev === 'critical' ? CRIT : WARN;
            ctx.strokeStyle = rgba(col2, 0.8);
            ctx.lineWidth = 1.3;
            ctx.beginPath();
            ctx.arc(x, y, r + 8, 0, TAU);
            ctx.stroke();
            drawAlertMark(ctx, x + r + 7, y - r - 6, f.sev);
        }
        ctx.restore();
    }

    // ---- scope: static layer and sweep ----------------------------------------------------------------------------

    // g: {w, h, cx, cy, R, dpr, pal, mode, rings: [{f, label}], sectors: [{startDeg, endDeg, label, count}], deg, ringLabels}
    function drawScopeLayer(ctx, g) {
        const cx = g.cx;
        const cy = g.cy;
        const R = g.R;
        const pal = g.pal;
        const dpr = g.dpr;
        const A = a => rgba(pal.accent, a);
        ctx.clearRect(0, 0, g.w, g.h);

        const amb = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.08);
        amb.addColorStop(0, A(0.14));
        amb.addColorStop(0.5, A(0.055));
        amb.addColorStop(0.9, A(0.02));
        amb.addColorStop(1, A(0));
        ctx.fillStyle = amb;
        ctx.beginPath();
        ctx.arc(cx, cy, R * 1.08, 0, TAU);
        ctx.fill();

        if (g.mode === 'sectors') {
            g.sectors.forEach((s, i) => {
                if (i % 2) return;
                ctx.fillStyle = A(0.035);
                ctx.beginPath();
                ctx.moveTo(cx, cy);
                ctx.arc(cx, cy, R, (s.startDeg * Math.PI) / 180, (s.endDeg * Math.PI) / 180);
                ctx.closePath();
                ctx.fill();
            });
        }

        ctx.lineWidth = 1;
        g.rings.forEach((rg, i) => {
            const last = i === g.rings.length - 1;
            ctx.strokeStyle = A(last ? 0.24 : 0.32);
            ctx.setLineDash(last ? [3, 5] : []);
            ctx.beginPath();
            ctx.arc(cx, cy, R * rg.f, 0, TAU);
            ctx.stroke();
        });
        ctx.setLineDash([]);

        ctx.strokeStyle = A(0.14);
        ctx.lineWidth = 1;
        ctx.beginPath();
        if (g.mode === 'sectors') {
            g.sectors.forEach(s => {
                const a = (s.startDeg * Math.PI) / 180;
                ctx.moveTo(cx, cy);
                ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
            });
        } else {
            const hx = crisp(cx, 1, dpr);
            const hy = crisp(cy, 1, dpr);
            ctx.moveTo(cx - R, hy);
            ctx.lineTo(cx + R, hy);
            ctx.moveTo(hx, cy - R);
            ctx.lineTo(hx, cy + R);
        }
        ctx.stroke();

        ctx.strokeStyle = A(0.6);
        ctx.beginPath();
        ctx.arc(cx, cy, R, 0, TAU);
        ctx.stroke();
        ctx.strokeStyle = A(0.14);
        ctx.beginPath();
        ctx.arc(cx, cy, R + 5, 0, TAU);
        ctx.stroke();
        const minor = new Path2D();
        const mid = new Path2D();
        const major = new Path2D();
        for (let deg = 0; deg < 360; deg += 5) {
            const a = (deg - 90) * (Math.PI / 180);
            const isMajor = deg % 30 === 0;
            const isMid = deg % 15 === 0;
            const len = isMajor ? 9 : isMid ? 6 : 3.5;
            const target = isMajor ? major : isMid ? mid : minor;
            target.moveTo(cx + Math.cos(a) * (R - len), cy + Math.sin(a) * (R - len));
            target.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
        }
        ctx.strokeStyle = A(0.2);
        ctx.stroke(minor);
        ctx.strokeStyle = A(0.34);
        ctx.stroke(mid);
        ctx.strokeStyle = A(0.7);
        ctx.stroke(major);

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (g.deg) {
            ctx.font = '500 10px ' + pal.mono;
            ctx.fillStyle = 'rgba(148,163,184,0.5)';
            for (let deg = 0; deg < 360; deg += 30) {
                const a = (deg - 90) * (Math.PI / 180);
                ctx.fillText(deg + '\u00b0', cx + Math.cos(a) * (R + 16), cy + Math.sin(a) * (R + 16));
            }
        }

        const caps = scopeCaptions(ctx, g);
        caps.forEach(c => {
            roundRectPath(ctx, c.x, c.y, c.w, c.h, c.h / 2);
            ctx.fillStyle = 'rgba(6,11,20,0.86)';
            ctx.fill();
            ctx.lineWidth = 1;
            ctx.strokeStyle = A(c.strong ? 0.45 : 0.22);
            ctx.stroke();
            ctx.font = c.font;
            ctx.fillStyle = c.muted ? 'rgba(148,163,184,0.6)' : c.strong ? 'rgba(226,232,240,0.95)' : A(0.8);
            ctx.fillText(c.text, c.x + c.w / 2, c.y + c.h / 2 + 0.5);
        });
    }

    // Caption pills of the scope (ring scale in latency mode, sector names on the rim): drawn into the static layer and
    // used as obstacles by the label placement.
    function scopeCaptions(ctx, g) {
        const out = [];
        if (!g.ringLabels) return out;
        const pal = g.pal;
        if (g.mode === 'latency') {
            const font = '500 10px ' + pal.mono;
            const a = -Math.PI / 4;
            g.rings.forEach(rg => {
                const w = Math.ceil(textWidth(ctx, font, rg.label)) + 10;
                const x = g.cx + Math.cos(a) * g.R * rg.f;
                const y = g.cy + Math.sin(a) * g.R * rg.f;
                out.push({ x: x - w / 2, y: y - 7.5, w, h: 15, text: rg.label, font });
            });
        } else {
            const font = '600 11px ' + pal.ui;
            g.sectors.forEach(s => {
                const mid = (((s.startDeg + s.endDeg) / 2) * Math.PI) / 180;
                const text = s.label + (s.count ? ' \u00b7 ' + s.count : '');
                const w = Math.ceil(textWidth(ctx, font, text)) + 14;
                out.push({ x: g.cx + Math.cos(mid) * g.R - w / 2, y: g.cy + Math.sin(mid) * g.R - 9, w, h: 18, text, font, strong: !!s.count, muted: !s.count });
            });
        }
        return out;
    }

    // Largest scope radius around (cx, cy) that stays inside the stage and clear of the HUD rectangles.
    function fitRadius(cx, cy, w, h, rects, margin) {
        let r = Math.min(cx, w - cx, cy, h - cy) - margin;
        (rects || []).forEach(rc => {
            const dx = Math.max(rc.l - cx, 0, cx - rc.r);
            const dy = Math.max(rc.t - cy, 0, cy - rc.b);
            if (dx || dy) r = Math.min(r, Math.hypot(dx, dy) - margin - 4);
            else r = Math.min(r, 0);
        });
        return r;
    }

    // Phosphor sweep: trail (conic gradient, wedge loop as fallback) + bright leading edge.
    function drawSweep(ctx, cx, cy, R, angle, arc, pal, strength) {
        const A = a => rgba(pal.accent, a);
        if (typeof ctx.createConicGradient === 'function') {
            const grad = ctx.createConicGradient(angle - arc, cx, cy);
            const f = arc / TAU;
            grad.addColorStop(0, A(0));
            grad.addColorStop(f * 0.55, A(0.05 * strength));
            grad.addColorStop(f * 0.85, A(0.16 * strength));
            grad.addColorStop(f * 0.97, A(0.3 * strength));
            grad.addColorStop(f, A(0.42 * strength));
            grad.addColorStop(Math.min(1, f + 0.0008), A(0));
            grad.addColorStop(1, A(0));
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(cx, cy, R, 0, TAU);
            ctx.fill();
        } else {
            const steps = 22;
            for (let s = 0; s < steps; s++) {
                const a0 = angle - arc * (s / steps);
                const a1 = angle - arc * ((s + 1) / steps);
                ctx.fillStyle = A(Math.pow(1 - s / steps, 1.6) * 0.34 * strength);
                ctx.beginPath();
                ctx.moveTo(cx, cy);
                ctx.arc(cx, cy, R, a1, a0);
                ctx.closePath();
                ctx.fill();
            }
        }
        const ex = cx + Math.cos(angle) * R;
        const ey = cy + Math.sin(angle) * R;
        const lg = ctx.createLinearGradient(cx, cy, ex, ey);
        lg.addColorStop(0, rgba(pal.accent2, 0));
        lg.addColorStop(0.6, rgba(pal.accent2, 0.35 + 0.25 * strength));
        lg.addColorStop(1, rgba(pal.accent2, 0.95));
        ctx.strokeStyle = lg;
        ctx.lineWidth = 1.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        ctx.lineCap = 'butt';
    }

    // Centre marker of "this host".
    function drawCentreMarker(ctx, cx, cy, pal, now, animated, dpr) {
        const pulse = animated ? 0.5 + 0.5 * Math.sin(now * 0.003) : 0.5;
        drawGlow(ctx, pal.accent, cx, cy, 26 + pulse * 5, 0.75, dpr);
        ctx.strokeStyle = rgba(pal.accent2, 0.5);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, 11 + pulse * 2, 0, TAU);
        ctx.stroke();
        ctx.strokeStyle = rgba(pal.accent2, 0.9);
        ctx.beginPath();
        ctx.moveTo(cx - 14, cy);
        ctx.lineTo(cx - 8, cy);
        ctx.moveTo(cx + 8, cy);
        ctx.lineTo(cx + 14, cy);
        ctx.moveTo(cx, cy - 14);
        ctx.lineTo(cx, cy - 8);
        ctx.moveTo(cx, cy + 8);
        ctx.lineTo(cx, cy + 14);
        ctx.stroke();
        ctx.fillStyle = 'rgba(6,11,20,0.95)';
        ctx.beginPath();
        ctx.arc(cx, cy, 6, 0, TAU);
        ctx.fill();
        ctx.fillStyle = rgba(pal.accent2, 1);
        ctx.beginPath();
        ctx.arc(cx, cy, 3.6, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(226,232,240,0.95)';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.arc(cx, cy, 6, 0, TAU);
        ctx.stroke();
    }

    function reducedMotion() {
        if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
        return !!(document.body && document.body.getAttribute('data-animations') === 'false');
    }

    // Calls cb whenever devicePixelRatio changes (window moved to another display, browser zoom). The media query is re-armed after each
    // change because it is bound to one ratio; the returned function stops it.
    function watchDpr(cb) {
        let stopped = false;
        let mql = null;
        let handler = null;
        function disarm() {
            if (mql && handler) {
                if (mql.removeEventListener) mql.removeEventListener('change', handler);
                else if (mql.removeListener) mql.removeListener(handler);
            }
            mql = null;
            handler = null;
        }
        function arm() {
            if (stopped || !window.matchMedia) return;
            mql = window.matchMedia('(resolution: ' + (window.devicePixelRatio || 1) + 'dppx)');
            handler = () => {
                disarm();
                if (stopped) return;
                cb();
                arm();
            };
            if (mql.addEventListener) mql.addEventListener('change', handler);
            else if (mql.addListener) mql.addListener(handler);
        }
        arm();
        return () => { stopped = true; disarm(); };
    }

    // Sizes a HiDPI backing store; returns true when it changed.
    function sizeCanvas(canvas, w, h, dpr) {
        const bw = Math.round(w * dpr);
        const bh = Math.round(h * dpr);
        if (canvas.width === bw && canvas.height === bh) return false;
        canvas.width = bw;
        canvas.height = bh;
        return true;
    }

    window.RadarScopeDraw = {
        TAU, WARN, CRIT, OK, SLATE,
        hexRgb, rgba, mixRgb, cssToRgb, createPalette,
        crisp, roundRectPath, angDiff,
        glyphParts, drawGlyph, glowSprite, drawGlow,
        textWidth, fitText, placeLabels, drawLabel, PILL_H,
        drawAlertMark, drawBrackets, drawPulseRing, drawContact,
        drawScopeLayer, scopeCaptions, fitRadius, drawSweep, drawCentreMarker,
        reducedMotion, sizeCanvas, watchDpr
    };
})();
