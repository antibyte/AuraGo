/* AuraSaga stage-paint: the designed look without pictures: backdrop plate, covers, ornaments and word glyphs. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const HEX = /^#[0-9a-fA-F]{6}$/;
    const TAU = Math.PI * 2;
    const MAX_TITLE = 60;
    const CACHE_MAX = 6;
    const FONTS = Object.freeze({
        serif: 'Georgia, "Times New Roman", serif',
        humanist: '"Segoe UI", "Gill Sans", Candara, sans-serif',
        grotesk: 'Arial, "Helvetica Neue", sans-serif',
        mono: 'Consolas, "Courier New", monospace',
        slab: 'Rockwell, "Courier New", serif'
    });
    const FALLBACK_PALETTE = { ink: '#1d2730', paper: '#d9d2c2', accent: '#b4643c', shade: '#3a4a58', glow: '#f2c879' };

    // ---- colour helpers ---------------------------------------------------------------------

    function rgb(hex) {
        if (typeof hex !== 'string' || !HEX.test(hex)) return [128, 128, 128];
        return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
    }

    function mixc(a, b, t) {
        return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    }

    function rgba(c, a) {
        return 'rgba(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ',' + (Math.round(a * 1000) / 1000) + ')';
    }

    function palOf(look) {
        const p = look && look.palette ? look.palette : FALLBACK_PALETTE;
        return { ink: rgb(p.ink), paper: rgb(p.paper), accent: rgb(p.accent), shade: rgb(p.shade), glow: rgb(p.glow) };
    }

    function fontOf(look) {
        const t = look && typeof look.type === 'string' ? look.type : 'serif';
        return Object.prototype.hasOwnProperty.call(FONTS, t) ? FONTS[t] : FONTS.serif;
    }

    // Text drawn on a canvas is at most 60 code points.
    function clip(text) {
        return Array.from(typeof text === 'string' ? text : '').slice(0, MAX_TITLE).join('');
    }

    function vgrad(ctx, y0, y1, stops) {
        const g = ctx.createLinearGradient(0, y0, 0, y1);
        for (let i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
        return g;
    }

    function dot(ctx, x, y, r) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TAU);
        ctx.fill();
    }

    function hair(ctx, x0, x1, y) {
        ctx.beginPath();
        ctx.moveTo(x0, y);
        ctx.lineTo(x1, y);
        ctx.stroke();
    }

    // ---- ornaments --------------------------------------------------------------------------

    // A centred motif with a hairline on each side, inside the box (x, y, w, h).
    function drawOrnament(ctx, kind, x, y, w, h, color) {
        const cx = x + w / 2;
        const cy = y + h / 2;
        const s = Math.min(h * 0.4, w * 0.2);
        ctx.save();
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = Math.max(1, h / 14);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (kind === 'wave') {
            ctx.beginPath();
            const n = 48;
            for (let i = 0; i <= n; i++) {
                const u = i / n;
                const px = x + w * 0.04 + w * 0.92 * u;
                const py = cy + Math.sin(u * TAU * 3) * s * 0.55 * Math.sin(u * Math.PI);
                if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
            }
            ctx.stroke();
        } else if (kind === 'circuit') {
            const run = w * 0.3;
            for (let d = -1; d <= 1; d += 2) {
                ctx.beginPath();
                ctx.moveTo(cx + d * s * 0.6, cy);
                ctx.lineTo(cx + d * s * 1.6, cy);
                ctx.lineTo(cx + d * s * 2.1, cy - s * 0.6);
                ctx.lineTo(cx + d * run, cy - s * 0.6);
                ctx.stroke();
                dot(ctx, cx + d * run, cy - s * 0.6, s * 0.14);
                hair(ctx, cx + d * s * 2.4, x + w * (d < 0 ? 0.04 : 0.96), cy + s * 0.5);
            }
            dot(ctx, cx, cy, s * 0.32);
        } else {
            hair(ctx, x + w * 0.04, cx - s * 1.5, cy);
            hair(ctx, cx + s * 1.5, x + w * 0.96, cy);
            ctx.beginPath();
            if (kind === 'knot') {
                ctx.arc(cx - s * 0.4, cy, s * 0.62, 0, TAU);
                ctx.moveTo(cx + s * 1.02, cy);
                ctx.arc(cx + s * 0.4, cy, s * 0.62, 0, TAU);
            } else if (kind === 'star') {
                for (let i = 0; i < 4; i++) {
                    const a = i * Math.PI / 4;
                    ctx.moveTo(cx - Math.cos(a) * s, cy - Math.sin(a) * s);
                    ctx.lineTo(cx + Math.cos(a) * s, cy + Math.sin(a) * s);
                }
            } else if (kind === 'leaf') {
                ctx.moveTo(cx - s, cy);
                ctx.quadraticCurveTo(cx, cy - s * 0.95, cx + s, cy);
                ctx.quadraticCurveTo(cx, cy + s * 0.95, cx - s, cy);
                ctx.moveTo(cx - s, cy);
                ctx.lineTo(cx + s * 0.7, cy);
            } else if (kind === 'frost') {
                for (let i = 0; i < 3; i++) {
                    const a = i * Math.PI / 3;
                    const ax = Math.cos(a) * s;
                    const ay = Math.sin(a) * s;
                    ctx.moveTo(cx - ax, cy - ay);
                    ctx.lineTo(cx + ax, cy + ay);
                    for (let d = -1; d <= 1; d += 2) {
                        const bx = cx + ax * 0.55 * d;
                        const by = cy + ay * 0.55 * d;
                        ctx.moveTo(bx, by);
                        ctx.lineTo(bx + Math.cos(a + 1.05 * d) * s * 0.3, by + Math.sin(a + 1.05 * d) * s * 0.3);
                        ctx.moveTo(bx, by);
                        ctx.lineTo(bx + Math.cos(a - 1.05 * d) * s * 0.3, by + Math.sin(a - 1.05 * d) * s * 0.3);
                    }
                }
            } else {
                ctx.moveTo(cx - s * 0.7, cy);
                ctx.lineTo(cx, cy - s * 0.7);
                ctx.lineTo(cx + s * 0.7, cy);
                ctx.lineTo(cx, cy + s * 0.7);
                ctx.closePath();
            }
            ctx.stroke();
            if (kind === 'rule' || kind === 'star') dot(ctx, cx, cy, s * 0.14);
        }
        ctx.restore();
    }

    function ornament(canvas, kind, look) {
        const ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
        if (!ctx) return;
        const w = canvas.width;
        const h = canvas.height;
        const k = SG.scene && SG.scene.ORNAMENTS.indexOf(kind) >= 0 ? kind : 'rule';
        ctx.clearRect(0, 0, w, h);
        drawOrnament(ctx, k, 0, 0, w, h, rgba(palOf(look).accent, 0.85));
    }

    // ---- backdrop pieces --------------------------------------------------------------------

    function cloud(ctx, rg, w, y, col, alpha) {
        const cx = w * (0.1 + 0.8 * rg.next());
        const rx = w * (0.12 + 0.2 * rg.next());
        const ry = rx * (0.045 + 0.04 * rg.next());
        ctx.fillStyle = rgba(col, alpha);
        for (let i = 0; i < 4; i++) {
            ctx.beginPath();
            ctx.ellipse(cx, y, rx * (1 - i * 0.18), ry * (1 - i * 0.15), 0, 0, TAU);
            ctx.fill();
        }
    }

    function ridge(ctx, w, h, rg, baseY, amp, col, haze, alpha) {
        const steps = 72;
        const f1 = 1.1 + rg.next() * 1.5;
        const f2 = 2.6 + rg.next() * 2.4;
        const f3 = 6 + rg.next() * 5;
        const p1 = rg.next() * TAU;
        const p2 = rg.next() * TAU;
        const p3 = rg.next() * TAU;
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let i = 0; i <= steps; i++) {
            const u = i / steps;
            const n = 0.55 * Math.sin(u * f1 * TAU + p1) + 0.3 * Math.sin(u * f2 * TAU + p2) + 0.15 * Math.sin(u * f3 * TAU + p3);
            ctx.lineTo(u * w, baseY - amp * (0.5 + 0.5 * n));
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fillStyle = vgrad(ctx, baseY - amp, baseY + amp * 0.5, [[0, rgba(col, alpha)], [1, rgba(mixc(col, haze, 0.6), alpha)]]);
        ctx.fill();
        // soft foot: the ridge dissolves into mist
        ctx.fillStyle = vgrad(ctx, baseY - amp * 0.2, baseY + amp * 0.55, [[0, rgba(haze, 0)], [1, rgba(haze, 0.32)]]);
        ctx.fillRect(0, baseY - amp * 0.2, w, amp * 0.75);
    }

    function tree(ctx, rg, x, baseY, th, col) {
        const pine = rg.next() < 0.5;
        const trunk = pine ? 0.3 : 0.68;
        ctx.fillStyle = col;
        ctx.fillRect(x - th * 0.018, baseY - th * trunk, th * 0.036, th * trunk);
        ctx.beginPath();
        if (pine) {
            for (let i = 0; i < 4; i++) {
                const top = baseY - th * (1 - i * 0.2);
                const half = th * (0.1 + i * 0.07);
                const bot = top + th * 0.34;
                ctx.moveTo(x, top);
                ctx.lineTo(x + half, bot);
                ctx.lineTo(x - half, bot);
                ctx.closePath();
            }
        } else {
            for (let i = 0; i < 5; i++) {
                const r = th * (0.16 + 0.07 * rg.next());
                const px = x + (rg.next() - 0.5) * th * 0.34;
                const py = baseY - th * (0.62 + 0.18 * rg.next());
                ctx.moveTo(px + r, py);
                ctx.arc(px, py, r, 0, TAU);
            }
        }
        ctx.fill();
    }

    function blades(ctx, w, h, rg, topY, col) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(0, h);
        let x = 0;
        while (x < w) {
            const bw = 4 + rg.next() * 9;
            const bh = h * (0.008 + 0.04 * rg.next() * rg.next());
            ctx.lineTo(x, topY);
            ctx.lineTo(x + bw * 0.5 + (rg.next() - 0.5) * bw, topY - bh);
            x += bw;
        }
        ctx.lineTo(w, topY);
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fill();
    }

    function glowAt(ctx, w, h, lx, ly, r, col, a) {
        const g = ctx.createRadialGradient(lx, ly, 0, lx, ly, r);
        g.addColorStop(0, rgba(col, a));
        g.addColorStop(0.35, rgba(col, a * 0.32));
        g.addColorStop(1, rgba(col, 0));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
    }

    function sky(ctx, w, h, rg, c, horizon) {
        const top = mixc(c.shade, c.ink, 0.5);
        const mid = mixc(c.shade, c.haze, 0.45);
        ctx.fillStyle = rgba(mixc(c.ink, c.shade, 0.4), 1);
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = vgrad(ctx, 0, horizon, [[0, rgba(top, 1)], [0.55, rgba(mid, 1)], [1, rgba(mixc(c.haze, c.paper, 0.18), 1)]]);
        ctx.fillRect(0, 0, w, horizon + 1);
        for (let i = 0; i < 4; i++) cloud(ctx, rg, w, horizon * (0.18 + 0.55 * rg.next()), mixc(c.paper, c.glow, 0.5), 0.035 + 0.03 * rg.next());
    }

    // A distant cabin with a lit window: a second, small light that gives the eye somewhere to rest.
    function cabin(ctx, w, h, rg, c) {
        const cw = w * (0.022 + 0.01 * rg.next());
        const x = w * (0.18 + 0.64 * rg.next());
        const y = h * 0.66;
        ctx.fillStyle = rgba(c.ink, 0.82);
        ctx.fillRect(x, y - cw * 0.8, cw, cw * 0.8);
        ctx.beginPath();
        ctx.moveTo(x - cw * 0.12, y - cw * 0.8);
        ctx.lineTo(x + cw * 0.5, y - cw * 1.35);
        ctx.lineTo(x + cw * 1.12, y - cw * 0.8);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = rgba(mixc(c.glow, c.paper, 0.2), 0.95);
        ctx.fillRect(x + cw * 0.3, y - cw * 0.58, cw * 0.28, cw * 0.28);
        glowAt(ctx, w, h, x + cw * 0.44, y - cw * 0.44, cw * 2.6, c.glow, 0.28);
    }

    function paintLand(ctx, w, h, rg, c, light) {
        sky(ctx, w, h, rg, c, h * 0.62);
        glowAt(ctx, w, h, light.x, light.y, w * 0.55, c.glow, 0.5);
        ctx.fillStyle = rgba(mixc(c.glow, c.paper, 0.6), 0.85);
        dot(ctx, light.x, light.y, h * 0.03);
        for (let i = 0; i < 4; i++) {
            const col = mixc(c.haze, c.ink, 0.28 + i * 0.19);
            ridge(ctx, w, h, rg, h * (0.5 + 0.075 * i), h * (0.1 + 0.03 * i), col, c.haze, 0.96);
            if (i === 2 && rg.next() < 0.6) cabin(ctx, w, h, rg, c);
        }
        const count = 2 + rg.int(3);
        for (let i = 0; i < count; i++) {
            const left = rg.next() < 0.5;
            const x = w * (left ? 0.04 + 0.26 * rg.next() : 0.7 + 0.26 * rg.next());
            tree(ctx, rg, x, h * (0.86 + 0.04 * rg.next()), h * (0.28 + 0.2 * rg.next()), rgba(mixc(c.ink, c.shade, 0.15), 0.94));
        }
        blades(ctx, w, h, rg, h * 0.92, rgba(c.ink, 1));
    }

    function paintWater(ctx, w, h, rg, c, light) {
        const horizon = h * (0.54 + 0.06 * rg.next());
        const ly = Math.min(light.y, horizon - h * 0.04);
        sky(ctx, w, h, rg, c, horizon);
        glowAt(ctx, w, h, light.x, ly, w * 0.5, c.glow, 0.5);
        ctx.fillStyle = rgba(mixc(c.glow, c.paper, 0.6), 0.85);
        dot(ctx, light.x, ly, h * 0.026);
        ridge(ctx, w, h, rg, horizon + h * 0.004, h * 0.07, mixc(c.haze, c.shade, 0.45), c.haze, 0.9);
        ridge(ctx, w, h, rg, horizon + h * 0.012, h * 0.04, mixc(c.haze, c.ink, 0.4), c.haze, 0.85);
        ctx.fillStyle = vgrad(ctx, horizon, h, [[0, rgba(mixc(c.haze, c.shade, 0.35), 1)], [0.5, rgba(mixc(c.shade, c.ink, 0.35), 1)], [1, rgba(c.ink, 1)]]);
        ctx.fillRect(0, horizon + h * 0.012, w, h - horizon);
        // the light's reflection and ripple lines, denser and wider towards the viewer
        for (let i = 0; i < 70; i++) {
            const u = rg.next();
            const y = horizon + h * 0.02 + (h - horizon) * u * u;
            const len = w * (0.01 + 0.05 * u) * (0.4 + rg.next());
            const x = light.x + (rg.next() - 0.5) * w * 0.1 * (0.3 + u) - len / 2;
            ctx.fillStyle = rgba(c.glow, 0.05 + 0.2 * (1 - u) * rg.next());
            ctx.fillRect(x, y, len, 1 + u * 2);
            ctx.fillStyle = rgba(c.paper, 0.025 + 0.04 * rg.next());
            ctx.fillRect(w * rg.next(), y, w * (0.03 + 0.12 * rg.next()), 1 + u * 1.5);
        }
        ctx.fillStyle = rgba(c.ink, 0.96);
        ctx.beginPath();
        ctx.moveTo(0, h);
        ctx.lineTo(0, h * 0.8);
        ctx.quadraticCurveTo(w * 0.12, h * (0.84 + 0.04 * rg.next()), w * 0.3, h * 0.97);
        ctx.lineTo(w * 0.34, h);
        ctx.closePath();
        ctx.fill();
        if (rg.next() < 0.6) {
            const fromX = w * 0.9;
            const toX = w * (0.5 + 0.12 * rg.next());
            const toY = horizon + (h - horizon) * 0.35;
            ctx.fillStyle = rgba(c.ink, 0.88);
            for (let i = 0; i < 9; i++) {
                const u = i / 8;
                const py = h * 0.97 + (toY - h * 0.97) * u;
                const ph = h * 0.1 * (1 - u * 0.75);
                ctx.fillRect(fromX + (toX - fromX) * u - 2 + u, py - ph, 4 - u * 2.4, ph + h * 0.02);
            }
            ctx.beginPath();
            ctx.moveTo(fromX + w * 0.03, h * 0.9);
            ctx.lineTo(toX, toY - h * 0.1);
            ctx.lineTo(toX + 4, toY - h * 0.09);
            ctx.lineTo(fromX + w * 0.03, h * 0.92);
            ctx.closePath();
            ctx.fill();
        }
        blades(ctx, w, h, rg, h * 0.975, rgba(c.ink, 1));
    }

    function paintRoom(ctx, w, h, rg, c, light) {
        const floor = h * 0.72;
        ctx.fillStyle = vgrad(ctx, 0, floor, [[0, rgba(mixc(c.ink, c.shade, 0.35), 1)], [1, rgba(mixc(c.shade, c.haze, 0.35), 1)]]);
        ctx.fillRect(0, 0, w, floor + 1);
        const stripe = w / (14 + rg.int(8));
        for (let x = 0; x < w; x += stripe) {
            ctx.fillStyle = rgba(c.ink, 0.05 + 0.05 * rg.next());
            ctx.fillRect(x, 0, w * 0.012, floor);
        }
        // window with an arched head, a shaft of light and a pool on the floor
        const ww = w * (0.1 + 0.05 * rg.next());
        const wh = h * 0.36;
        const wx = light.x - ww / 2;
        const wy = h * 0.14;
        ctx.beginPath();
        ctx.moveTo(wx, wy + wh);
        ctx.lineTo(wx, wy + ww / 2);
        ctx.arc(wx + ww / 2, wy + ww / 2, ww / 2, Math.PI, 0);
        ctx.lineTo(wx + ww, wy + wh);
        ctx.closePath();
        ctx.fillStyle = vgrad(ctx, wy, wy + wh, [[0, rgba(mixc(c.glow, c.paper, 0.5), 0.95)], [1, rgba(c.glow, 0.85)]]);
        ctx.fill();
        ctx.strokeStyle = rgba(c.ink, 0.55);
        ctx.lineWidth = Math.max(2, w * 0.004);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(wx + ww / 2, wy);
        ctx.lineTo(wx + ww / 2, wy + wh);
        ctx.moveTo(wx, wy + wh * 0.5);
        ctx.lineTo(wx + ww, wy + wh * 0.5);
        ctx.stroke();
        glowAt(ctx, w, h, light.x, wy + wh * 0.4, w * 0.5, c.glow, 0.42);
        const dir = light.x < w / 2 ? 1 : -1;
        ctx.beginPath();
        ctx.moveTo(wx, wy + wh);
        ctx.lineTo(wx + ww, wy + wh);
        ctx.lineTo(wx + ww + dir * w * 0.2 + ww * 0.6, h);
        ctx.lineTo(wx + dir * w * 0.2 - ww * 0.2, h);
        ctx.closePath();
        ctx.fillStyle = vgrad(ctx, wy + wh, h, [[0, rgba(c.glow, 0.2)], [1, rgba(c.glow, 0.03)]]);
        ctx.fill();
        ctx.fillStyle = vgrad(ctx, floor, h, [[0, rgba(mixc(c.shade, c.ink, 0.5), 1)], [1, rgba(c.ink, 1)]]);
        ctx.fillRect(0, floor, w, h - floor);
        ctx.strokeStyle = rgba(c.paper, 0.06);
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let i = -6; i <= 6; i++) {
            ctx.moveTo(light.x + i * w * 0.02, floor);
            ctx.lineTo(light.x + i * w * 0.2, h);
        }
        for (let i = 1; i < 6; i++) {
            const y = floor + (h - floor) * (i / 6) * (i / 6);
            ctx.moveTo(0, y);
            ctx.lineTo(w, y);
        }
        ctx.stroke();
        ctx.fillStyle = rgba(c.glow, 0.17);
        ctx.beginPath();
        ctx.ellipse(light.x + dir * w * 0.12, h * 0.9, w * 0.14, h * 0.045, 0, 0, TAU);
        ctx.fill();
        // dark furniture at the edges
        const side = rg.next() < 0.5 ? 0 : 1;
        const cx0 = side ? w * 0.82 : -w * 0.02;
        ctx.fillStyle = rgba(c.ink, 0.95);
        ctx.fillRect(cx0, h * 0.34, w * 0.2, h * 0.7);
        ctx.fillRect(cx0 - w * 0.008, h * 0.325, w * 0.216, h * 0.02);
        ctx.fillStyle = rgba(c.paper, 0.07);
        for (let i = 1; i < 5; i++) ctx.fillRect(cx0 + w * 0.012, h * (0.34 + 0.13 * i), w * 0.176, Math.max(1, h * 0.004));
        ctx.beginPath();
        ctx.ellipse(side ? w * 0.18 : w * 0.82, h * 0.96, w * 0.18, h * 0.07, 0, 0, TAU);
        ctx.fill();
    }

    function finish(ctx, w, h, rg, c) {
        const v = ctx.createRadialGradient(w / 2, h * 0.45, Math.min(w, h) * 0.3, w / 2, h * 0.45, Math.hypot(w, h) * 0.62);
        v.addColorStop(0, rgba(c.ink, 0));
        v.addColorStop(1, rgba(c.ink, 0.55));
        ctx.fillStyle = v;
        ctx.fillRect(0, 0, w, h);
        const n = Math.min(3600, Math.round(w * h / 600));
        const tones = ['rgba(255,255,255,0.045)', 'rgba(0,0,0,0.06)'];
        for (let g = 0; g < tones.length; g++) {
            ctx.fillStyle = tones[g];
            ctx.beginPath();
            for (let i = 0; i < n / 2; i++) ctx.rect(rg.next() * w, rg.next() * h, 1.4, 1.4);
            ctx.fill();
        }
    }

    function plateTitle(ctx, w, h, look, c, text) {
        let px = Math.max(10, Math.round(h * 0.05));
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = px + 'px ' + fontOf(look);
        while (px > 10 && ctx.measureText(text).width > w * 0.72) {
            px -= 1;
            ctx.font = px + 'px ' + fontOf(look);
        }
        const tw = ctx.measureText(text).width;
        const y = h * 0.8;
        ctx.fillStyle = rgba(c.ink, 0.6);
        ctx.fillText(text, w / 2 + 1, y + 1);
        ctx.fillStyle = rgba(c.paper, 0.86);
        ctx.fillText(text, w / 2, y);
        ctx.restore();
        const ow = Math.max(tw * 0.9, w * 0.22);
        drawOrnament(ctx, look && look.ornament ? look.ornament : 'rule', w / 2 - ow / 2, y + px * 0.8, ow, px * 0.9, rgba(c.accent, 0.8));
    }

    // Paints the whole plate into `ctx2d`: sky or wall, far shapes, near shapes, ground or water, light, vignette and
    // grain. The same seed gives the same image; a different seed gives another composition.
    function backdrop(ctx, w, h, opts) {
        const o = opts || {};
        const c = palOf(o.look);
        const rg = SG.rng.fromSeed(typeof o.seed === 'string' ? o.seed : 'plate', 'backdrop');
        c.haze = mixc(c.paper, c.glow, 0.3 + 0.3 * rg.next());
        const kind = rg.int(3);
        const light = { x: w * (0.2 + 0.6 * rg.next()), y: h * (kind === 2 ? 0.3 : 0.2 + 0.18 * rg.next()) };
        ctx.save();
        if (kind === 0) paintLand(ctx, w, h, rg, c, light);
        else if (kind === 1) paintWater(ctx, w, h, rg, c, light);
        else paintRoom(ctx, w, h, rg, c, light);
        finish(ctx, w, h, rg, c);
        const text = clip(o.title);
        if (text) plateTitle(ctx, w, h, o.look, c, text);
        ctx.restore();
    }

    // The plate on an offscreen canvas, cached per place and size: a frame then costs one drawImage.
    const cache = [];
    function plate(w, h, opts) {
        const o = opts || {};
        const look = o.look || {};
        const p = look.palette || FALLBACK_PALETTE;
        const key = [o.seed, Math.round(w), Math.round(h), clip(o.title), p.ink, p.paper, p.accent, p.shade, p.glow, look.type, look.ornament].join('|');
        for (let i = 0; i < cache.length; i++) if (cache[i].key === key) return cache[i].canvas;
        const canvas = SG.kit.canvas(w, h);
        const ctx = canvas.getContext('2d');
        if (ctx) backdrop(ctx, canvas.width, canvas.height, o);
        cache.push({ key: key, canvas: canvas });
        if (cache.length > CACHE_MAX) cache.shift();
        return canvas;
    }

    // ---- covers and glyphs ------------------------------------------------------------------

    function cover(canvas, opts) {
        const ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
        if (!ctx) return;
        const o = opts || {};
        const w = canvas.width;
        const h = canvas.height;
        const c = palOf(o.look);
        backdrop(ctx, w, h, { look: o.look, seed: typeof o.seed === 'string' ? o.seed : 'cover', title: '' });
        ctx.save();
        ctx.strokeStyle = rgba(c.accent, 0.45);
        ctx.lineWidth = Math.max(1, w / 160);
        ctx.strokeRect(w * 0.04, h * 0.04, w * 0.92, h * 0.92);
        const lines = [];
        clip(o.title).split(/\s+/).filter(Boolean).forEach(function (word) {
            const last = lines.length - 1;
            if (last >= 0 && (lines[last] + ' ' + word).length <= 14) lines[last] += ' ' + word;
            else if (lines.length < 3) lines.push(word);
            else lines[last] += ' ' + word;
        });
        let px = Math.max(10, Math.round(h * 0.085));
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = px + 'px ' + fontOf(o.look);
        while (px > 10 && lines.some(function (l) { return ctx.measureText(l).width > w * 0.82; })) {
            px -= 1;
            ctx.font = px + 'px ' + fontOf(o.look);
        }
        const top = h * 0.36 - (lines.length - 1) * px * 0.6;
        lines.forEach(function (l, i) {
            ctx.fillStyle = rgba(c.ink, 0.6);
            ctx.fillText(l, w / 2 + 1, top + i * px * 1.2 + 1);
            ctx.fillStyle = rgba(c.paper, 0.92);
            ctx.fillText(l, w / 2, top + i * px * 1.2);
        });
        ctx.restore();
        drawOrnament(ctx, o.look && o.look.ornament ? o.look.ornament : 'rule', w * 0.2, top + lines.length * px * 1.2, w * 0.6, px * 0.9, rgba(c.accent, 0.85));
    }

    // The cover picture, cover-fit over the whole canvas, with the thin inner frame the painted cover has.
    function coverPicture(canvas, img, look) {
        const ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
        if (!ctx || !img) return;
        const w = canvas.width;
        const h = canvas.height;
        const iw = img.naturalWidth || img.width || w;
        const ih = img.naturalHeight || img.height || h;
        const k = Math.max(w / iw, h / ih);
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, (w - iw * k) / 2, (h - ih * k) / 2, iw * k, ih * k);
        ctx.strokeStyle = rgba(palOf(look).accent, 0.45);
        ctx.lineWidth = Math.max(1, w / 160);
        ctx.strokeRect(w * 0.04, h * 0.04, w * 0.92, h * 0.92);
        ctx.restore();
    }

    // The story's own glyph art: { art, pack } of the play session, or null. A set whose atlas has a sheet
    // glyphs_<set> with a frame per member is drawn from that sheet; every other set keeps the procedural rune.
    let glyphSource = null;

    function setGlyphSource(src) {
        glyphSource = src && src.art && src.pack ? { art: src.art, pack: src.pack } : null;
    }

    // Paints member `memberId` of `setId` from the atlas sheet. Returns false when there is no usable sheet.
    function glyphFromArt(ctx, canvas, setId, memberId, c) {
        const src = glyphSource;
        const sets = src && src.pack && src.pack.story ? src.pack.story.sets : null;
        const members = sets && Array.isArray(sets[setId]) ? sets[setId] : null;
        if (!members || typeof src.art.info !== 'function') return false;
        const sheetId = 'glyphs_' + setId;
        const info = src.art.info(sheetId);
        const at = members.indexOf(memberId);
        if (!info || at < 0 || !Array.isArray(info.frames) || info.frames.length < members.length) return false;
        const w = canvas.width;
        const h = canvas.height;
        ctx.clearRect(0, 0, w, h);
        ctx.save();
        const drawn = src.art.drawFrame(ctx, sheetId, at, w / 2, info.pivot === 'feet' ? h : h / 2, h, null);
        if (drawn) {
            ctx.globalCompositeOperation = 'source-in';
            ctx.fillStyle = rgba(c.ink, 0.92);
            ctx.fillRect(0, 0, w, h);
        }
        ctx.restore();
        return drawn === true;
    }

    // Paints the glyph canvases below `rootNode` again (the sheets arrived after the words were drawn).
    function repaintGlyphs(rootNode, look) {
        if (!rootNode || typeof rootNode.querySelectorAll !== 'function') return;
        const all = rootNode.querySelectorAll('canvas.sg-glyph');
        for (let i = 0; i < all.length; i += 1) {
            const set = all[i].getAttribute('data-sg-set');
            const id = all[i].getAttribute('data-sg-id');
            if (set && id) glyph(all[i], set, id, look || null);
        }
    }

    // A rune-like mark: strokes on a 3 by 3 grid chosen by the hash of the member id; the set decides the frame.
    // Only ids are used, never story text.
    function glyph(canvas, setId, memberId, look) {
        const ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
        if (!ctx) return;
        const c = palOf(look);
        if (glyphFromArt(ctx, canvas, setId, memberId, c)) return;
        const w = canvas.width;
        const h = canvas.height;
        const u = Math.min(w, h);
        const ox = (w - u) / 2;
        const oy = (h - u) / 2;
        const rg = SG.rng.fromSeed('glyph:' + String(memberId));
        const frame = SG.rng.hash32('set:' + String(setId)) % 4;
        ctx.clearRect(0, 0, w, h);
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = rgba(c.accent, 0.7);
        ctx.lineWidth = Math.max(1, u * 0.06);
        ctx.beginPath();
        if (frame === 1) {
            ctx.moveTo(ox + u * 0.16, oy + u * 0.92);
            ctx.lineTo(ox + u * 0.84, oy + u * 0.92);
        } else if (frame === 2) {
            ctx.arc(w / 2, h / 2, u * 0.45, 0, TAU);
        } else if (frame === 3) {
            ctx.moveTo(ox + u * 0.3, oy + u * 0.06);
            ctx.lineTo(ox + u * 0.7, oy + u * 0.06);
        }
        ctx.stroke();
        ctx.strokeStyle = rgba(c.ink, 0.92);
        ctx.fillStyle = rgba(c.ink, 0.92);
        ctx.lineWidth = Math.max(1.2, u * 0.095);
        let ci = rg.int(3);
        let cj = rg.int(3);
        ctx.beginPath();
        ctx.moveTo(ox + u * (0.24 + 0.26 * ci), oy + u * (0.24 + 0.26 * cj));
        const segs = 3 + rg.int(3);
        for (let i = 0; i < segs; i++) {
            let ni = rg.int(3);
            const nj = rg.int(3);
            if (ni === ci && nj === cj) ni = (ni + 1) % 3;
            ci = ni;
            cj = nj;
            ctx.lineTo(ox + u * (0.24 + 0.26 * ci), oy + u * (0.24 + 0.26 * cj));
        }
        ctx.stroke();
        dot(ctx, ox + u * (0.24 + 0.26 * rg.int(3)), oy + u * (0.24 + 0.26 * rg.int(3)), Math.max(1, u * 0.07));
        ctx.restore();
    }

    SG.stagePaint = { backdrop: backdrop, plate: plate, cover: cover, coverPicture: coverPicture, ornament: ornament, glyph: glyph, setGlyphSource: setGlyphSource, repaintGlyphs: repaintGlyphs };
})(typeof window !== 'undefined' ? window : globalThis);
