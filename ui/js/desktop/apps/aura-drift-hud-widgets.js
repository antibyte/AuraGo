/* Aura Drift - HUD instruments. The race HUD speaks the language of the menu: carbon plates, the
   red / amber / ice triple bar, a condensed italic display face. Everything here is drawn from cached
   sprites (plates, text, digit atlases, gauge segments), so a frame is a handful of drawImage calls.
   aura-drift-hud.js owns the state and the layout and calls these parts. Pure 2D canvas, no DOM reads. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const clamp = AD.clamp;
    const TAU = Math.PI * 2;
    const RED = '#ff5a4e', AMBER = '#ffb020', ICE = '#d2eafb', SKY = '#7fd7ff';
    const TURBO = ['#38bdf8', '#fb923c', '#f472b6'];
    const TURBO_AT = [0, 1.0, 2.2], TURBO_LEN = [1.0, 1.2, 1.4];
    const D2R = Math.PI / 180;
    /* Sprites are painted on the CPU: on an accelerated canvas Chrome sometimes draws letters of a label that is
       new in this frame before the glyph atlas holds them, and the broken letters then stay in the cache. */
    const CPU = { willReadFrequently: true };

    AD.hudColours = { RED: RED, AMBER: AMBER, ICE: ICE, SKY: SKY, TURBO: TURBO };

    /* ---- sprites: everything static is painted once per scale ------------------------------------ */
    AD.createHudGfx = function (X) {
        const kit = AD.hudKit;
        const cache = new Map();
        const scratch = document.createElement('canvas').getContext('2d');
        const sc = () => X.dpr * X.k;
        const api = {
            reset() { cache.clear(); },
            /* A w x h box (virtual units) painted by draw(g, w, h); one device pixel per sprite pixel. */
            sprite(key, w, h, draw) {
                let e = cache.get(key);
                if (e) return e;
                const s = sc(), cv = document.createElement('canvas');
                cv.width = Math.max(1, Math.ceil(w * s)); cv.height = Math.max(1, Math.ceil(h * s));
                const g = cv.getContext('2d', CPU);
                g.scale(s, s);
                draw(g, w, h);
                e = { cv: cv, w: cv.width / s, h: cv.height / s, pad: 0, bl: 0 };
                if (cache.size > 700) cache.clear();
                cache.set(key, e);
                return e;
            },
            /* Text as a sprite. o: font 'd' display (default) or 't' text, weight, italic, spacing, sw, stroke, caps. */
            label(text, size, color, o) {
                o = o || {};
                text = String(text);
                if (o.caps) text = text.toUpperCase();
                const disp = o.font !== 't';
                const weight = o.weight || (disp ? 600 : 700);
                const italic = o.italic === undefined ? disp : o.italic;
                const spacing = o.spacing || 0;
                const sw = o.sw === undefined ? clamp(size * 0.1, 1.5, 4) : o.sw;
                const font = (italic ? 'italic ' : '') + weight + ' ' + size.toFixed(1) + 'px ' + (disp ? kit.DISPLAY : kit.TEXT);
                const key = 'L|' + text + '|' + font + '|' + color + '|' + spacing + '|' + sw + '|' + (o.stroke || '');
                let e = cache.get(key);
                if (e) return e;
                scratch.font = font; scratch.letterSpacing = spacing + 'px';
                const pad = Math.ceil(sw / 2) + 2;
                const w = Math.ceil(scratch.measureText(text).width + pad * 2 + (italic ? size * 0.18 : 0));
                const bl = Math.round(size * 1.05) + pad, h = bl + Math.ceil(size * 0.3) + pad;
                e = api.sprite(key, w, h, g => {
                    g.font = font; g.letterSpacing = spacing + 'px'; g.textBaseline = 'alphabetic'; g.lineJoin = 'round';
                    if (sw > 0) { g.lineWidth = sw; g.strokeStyle = o.stroke || 'rgba(3,6,14,0.85)'; g.strokeText(text, pad, bl); }
                    g.fillStyle = color; g.fillText(text, pad, bl);
                });
                e.pad = pad; e.bl = bl; e.tw = w - pad * 2;
                return e;
            },
            /* Draws a label sprite with its baseline at y; align 'left' | 'center' | 'right' refers to the text itself. */
            put(c, sp, x, y, align, alpha) {
                const ox = align === 'center' ? -sp.w / 2 : align === 'right' ? -sp.w + sp.pad : -sp.pad;
                if (alpha !== undefined && alpha < 1) { const a = c.globalAlpha; c.globalAlpha = a * alpha; c.drawImage(sp.cv, x + ox, y - sp.bl, sp.w, sp.h); c.globalAlpha = a; }
                else c.drawImage(sp.cv, x + ox, y - sp.bl, sp.w, sp.h);
            },
            /* Tabular digits for numbers that change every frame. */
            digits(size, color, o) {
                o = o || {};
                const disp = o.font !== 't';
                const font = (disp ? 'italic ' : '') + (o.weight || (disp ? 600 : 700)) + ' ' + size.toFixed(1) + 'px ' + (disp ? kit.DISPLAY : kit.TEXT);
                const sw = o.sw === undefined ? clamp(size * 0.08, 1.5, 4) : o.sw;
                const key = 'D|' + font + '|' + color + '|' + sw;
                let e = cache.get(key);
                if (e) return e;
                const chars = '0123456789:.,-+%x/ msM▲▼', s = sc(), pad = Math.ceil(sw / 2) + 2;
                scratch.font = font; scratch.letterSpacing = '0px';
                let dw = 0;
                for (let i = 0; i < 10; i++) dw = Math.max(dw, scratch.measureText(String(i)).width);
                const adv = {}, cells = {};
                let total = 0;
                for (const ch of chars) {
                    adv[ch] = '0123456789'.indexOf(ch) >= 0 ? dw : (ch === ' ' ? dw * 0.5 : scratch.measureText(ch).width);
                    cells[ch] = total; total += Math.ceil((adv[ch] + pad * 2 + (disp ? size * 0.15 : 0)) * s);
                }
                const bl = Math.round(size * 1.05) + pad, h = bl + Math.ceil(size * 0.3) + pad;
                const cv = document.createElement('canvas');
                cv.width = total; cv.height = Math.ceil(h * s);
                const g = cv.getContext('2d', CPU);
                g.scale(s, s); g.font = font; g.textBaseline = 'alphabetic'; g.lineJoin = 'round';
                for (const ch of chars) {
                    const gw = scratch.measureText(ch).width;
                    const x = cells[ch] / s + pad + ('0123456789'.indexOf(ch) >= 0 ? (adv[ch] - gw) / 2 : 0);
                    if (sw > 0) { g.lineWidth = sw; g.strokeStyle = o.stroke || 'rgba(3,6,14,0.85)'; g.strokeText(ch, x, bl); }
                    g.fillStyle = color; g.fillText(ch, x, bl);
                }
                e = { cv: cv, adv: adv, cells: cells, pad: pad, bl: bl, h: h, hpx: cv.height, extra: disp ? size * 0.15 : 0, s: s };
                if (cache.size > 700) cache.clear();
                cache.set(key, e);
                return e;
            },
            digitsWidth(a, str) { let w = 0; for (let i = 0; i < str.length; i++) w += a.adv[str[i]] || 0; return w; },
            putDigits(c, a, str, x, y, align) {
                const w = api.digitsWidth(a, str);
                let cx = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
                const s = a.s;
                for (let i = 0; i < str.length; i++) {
                    const ch = str[i], adv = a.adv[ch];
                    if (adv === undefined) continue;
                    const sx = a.cells[ch], sw = Math.ceil((adv + a.pad * 2 + a.extra) * s);
                    c.drawImage(a.cv, sx, 0, sw, a.hpx, cx - a.pad, y - a.bl, sw / s, a.h);
                    cx += adv;
                }
            },
            /* Slanted carbon plate. o: skew, accent colour (left bar), edge colour, fill, glow. */
            plate(c, x, y, w, h, o) {
                o = o || {};
                const skew = o.skew === undefined ? 10 : o.skew, pad = 14;
                const key = 'P|' + w.toFixed(1) + '|' + h.toFixed(1) + '|' + skew + '|' + (o.accent || '') + '|' + (o.edge || '') + '|' + (o.fill || '') + '|' + (o.glow || '');
                const sp = api.sprite(key, w + skew + pad * 2, h + pad * 2, g => {
                    g.shadowColor = o.glow || 'rgba(0,0,0,0.45)'; g.shadowBlur = o.glow ? 14 : 10; g.shadowOffsetY = o.glow ? 0 : 2;
                    kit.para(g, pad, pad, w, h, skew);
                    g.fillStyle = o.fill || 'rgba(8,12,20,0.8)'; g.fill();
                    g.shadowColor = 'transparent'; g.shadowBlur = 0; g.shadowOffsetY = 0;
                    const gr = g.createLinearGradient(0, pad, 0, pad + h);
                    gr.addColorStop(0, 'rgba(255,255,255,0.10)'); gr.addColorStop(0.5, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.18)');
                    g.fillStyle = gr; g.fill();
                    g.lineWidth = 1.2; g.strokeStyle = o.edge || 'rgba(255,255,255,0.16)'; g.stroke();
                    if (o.accent) {
                        g.beginPath();
                        g.moveTo(pad + skew, pad); g.lineTo(pad + skew + 6, pad); g.lineTo(pad + 6 - 0, pad + h); g.lineTo(pad, pad + h); g.closePath();
                        g.fillStyle = o.accent; g.fill();
                    }
                });
                c.drawImage(sp.cv, x - pad, y - pad, sp.w, sp.h);
            },
            /* The triple bar of the menu: red, amber, ice, slanted. */
            tripleBar(c, x, y, h, w, gap) {
                const key = 'T|' + h + '|' + w + '|' + gap;
                const sk = h * 0.16;
                const sp = api.sprite(key, w * 3 + gap * 2 + sk + 2, h + 2, g => {
                    const cols = [RED, AMBER, ICE];
                    for (let i = 0; i < 3; i++) { kit.para(g, 1 + i * (w + gap), 1, w, h, sk); g.fillStyle = cols[i]; g.fill(); }
                });
                c.drawImage(sp.cv, x - 1, y - 1, sp.w, sp.h);
            }
        };
        return api;
    };

    /* ---- the instrument: speed, rpm arc, gear, nitro, health --------------------------------------- */
    AD.createHudInstrument = function (X, gfx) {
        const kit = AD.hudKit;
        const R = 124, N = 34, SWEEP = 240 * D2R, A0 = 150 * D2R, STEP = SWEEP / N, TH = 14, PADG = 10;
        const BW = 330, BH = 18, SK = 14;
        let nitroShown = 1, hpShown = 1, focus = 0, lastDamage = 0, flashGear = 0, lastGear = 1;
        const segColour = i => { const f = i / (N - 1); return f < 0.62 ? SKY : f < 0.8 ? '#e9f7ff' : f < 0.9 ? AMBER : RED; };
        function rpmSprite(kind) {
            return gfx.sprite('rpm|' + kind, 2 * (R + PADG), 2 * (R + PADG), g => {
                g.translate(R + PADG, R + PADG);
                g.lineCap = 'butt'; g.lineWidth = TH;
                for (let i = 0; i < N; i++) {
                    const a0 = A0 + i * STEP + 0.012, a1 = A0 + (i + 1) * STEP - 0.012;
                    g.beginPath(); g.arc(0, 0, R - TH / 2, a0, a1);
                    g.strokeStyle = kind === 'base' ? 'rgba(6,10,18,0.62)' : kind === 'lit' ? segColour(i) : kind === 'red' ? RED : '#ffffff';
                    g.stroke();
                }
                if (kind === 'base') {
                    g.beginPath(); g.arc(0, 0, R + 4, A0, A0 + SWEEP); g.lineWidth = 1.6; g.strokeStyle = 'rgba(255,255,255,0.4)'; g.stroke();
                    g.beginPath(); g.arc(0, 0, R - TH - 4, A0, A0 + SWEEP); g.lineWidth = 1.2; g.strokeStyle = 'rgba(255,255,255,0.2)'; g.stroke();
                }
            });
        }
        function wedge(c, cx, cy, frac) {
            c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, R + PADG, A0 - 0.01, A0 + SWEEP * frac + 0.003); c.closePath();
        }
        function nitroSprite(kind) {
            return gfx.sprite('nitro|' + kind, BW + SK + 4, BH + 4, g => {
                g.translate(2, 2);
                if (kind === 'fill') {
                    const gr = g.createLinearGradient(0, 0, BW, 0);
                    gr.addColorStop(0, '#2aa6e0'); gr.addColorStop(0.6, SKY); gr.addColorStop(1, '#ffffff');
                    kit.para(g, 0, 0, BW, BH, SK); g.fillStyle = gr; g.fill();
                    const hi = g.createLinearGradient(0, 0, 0, BH);
                    hi.addColorStop(0, 'rgba(255,255,255,0.45)'); hi.addColorStop(0.5, 'rgba(255,255,255,0)'); hi.addColorStop(1, 'rgba(0,30,60,0.25)');
                    g.fillStyle = hi; g.fill();
                } else if (kind === 'ticks') {
                    g.strokeStyle = 'rgba(5,9,16,0.75)'; g.lineWidth = 2;
                    for (let i = 1; i < 10; i++) { const x = BW * i / 10; g.beginPath(); g.moveTo(x + SK, 0); g.lineTo(x, BH); g.stroke(); }
                } else {
                    kit.para(g, 0, 0, BW, BH, SK); g.lineWidth = 3; g.strokeStyle = '#ffffff'; g.stroke();
                }
            });
        }

        return {
            reset() { nitroShown = 1; hpShown = 1; focus = 0; lastDamage = 0; },
            geometry() {
                const xr = X.W - X.M, yb = X.Hb - X.M;
                const Cx = xr - BW / 2 + 0, Cy = yb - 92;
                return { Cx: Cx, Cy: Cy, R: R, top: Cy - R - PADG, left: Cx - BW / 2 - SK, bx: Cx - BW / 2, by: Cy + R * 0.5 + 8, xr: xr, yb: yb };
            },
            draw(race, car, dt) {
                const c = X.c, v = car.v, g = this.geometry(), cx = g.Cx, cy = g.Cy;
                const rpm = v.out ? 0 : clamp(v.rpm / 7200, 0, 1);
                const lit = Math.round(rpm * N);
                const limiter = rpm > 0.93, flick = limiter && !X.reduced && Math.floor(X.time * 16) % 2 === 0;
                const boosting = v.burst > 0 || v.boost || v.overdrive > 0;
                /* everything that does not move is one sprite: scrim for contrast over bright roads, the dim arc,
                   the gear and nitro plates and their labels */
                const stat = gfx.sprite('instr-static|' + (X.labels.nitro || ''), 460, 360, q => {
                    const gr = q.createRadialGradient(230, 180, 20, 230, 180, 215);
                    gr.addColorStop(0, 'rgba(4,7,14,0.72)'); gr.addColorStop(0.6, 'rgba(4,7,14,0.5)'); gr.addColorStop(1, 'rgba(4,7,14,0)');
                    q.fillStyle = gr; q.fillRect(0, 0, 460, 360);
                    const lx = 230, ly = 146, base = rpmSprite('base');
                    q.drawImage(base.cv, lx - R - PADG, ly - R - PADG, base.w, base.h);
                    gfx.plate(q, lx - 19, ly - R * 0.6 + 6, 38, 28, { skew: 8, edge: 'rgba(255,255,255,0.18)', fill: 'rgba(12,16,26,0.82)' });
                    gfx.put(q, gfx.label('km/h', X.fs(16), '#b4c6df', { spacing: 1.5, caps: false, sw: 2 }), lx + 6, ly + 58, 'center');
                    const nbx = lx - BW / 2, nby = ly + R * 0.5 + 8;
                    gfx.plate(q, nbx - 4, nby - 4, BW + 8, BH + 8, { skew: SK, fill: 'rgba(6,10,18,0.84)' });
                    
                });
                c.drawImage(stat.cv, cx - 230, cy - 146, stat.w, stat.h);
                if (lit > 0) {
                    c.save(); wedge(c, cx, cy, lit / N); c.clip();
                    const sp = rpmSprite(flick ? 'white' : 'lit');
                    c.drawImage(sp.cv, cx - R - PADG, cy - R - PADG, sp.w, sp.h);
                    c.restore();
                }
                if (limiter) {
                    c.save(); wedge(c, cx, cy, 1); c.clip();
                    c.globalAlpha = flick ? 0.55 : 0.25;
                    const sp = rpmSprite('red'); c.drawImage(sp.cv, cx - R - PADG, cy - R - PADG, sp.w, sp.h);
                    c.restore(); c.globalAlpha = 1;
                }
                /* shift light: three LEDs under the top of the arc */
                const f3 = rpm > 0.93 ? 3 : rpm > 0.88 ? 2 : rpm > 0.82 ? 1 : 0;
                const ledKey = f3 + (limiter ? (flick ? 'w' : 'r') : 'n');
                const leds = gfx.sprite('leds|' + ledKey, 60, 14, q => {
                    for (let i = 0; i < 3; i++) {
                        q.beginPath(); q.arc(14 + i * 16, 7, 4.5, 0, TAU);
                        q.fillStyle = i < f3 ? (limiter ? (flick ? '#ffffff' : RED) : i === 2 ? RED : AMBER) : 'rgba(255,255,255,0.16)'; q.fill();
                    }
                });
                c.drawImage(leds.cv, cx - 30, cy - R + TH + 7, leds.w, leds.h);
                /* speed */
                const speed = v.out ? 0 : Math.max(0, Math.round(AD.vehicleSpeedKmh(v)));
                const digitsA = gfx.digits(X.fs(92), boosting ? '#ffd27a' : '#ffffff', { sw: 4 });
                gfx.putDigits(c, digitsA, String(speed), cx + 6, cy + 36, 'center');
                /* gear */
                const gearCh = v.gear === 0 ? 'R' : String(v.gear);
                if (v.gear !== lastGear) { lastGear = v.gear; flashGear = 1; }
                flashGear = Math.max(0, flashGear - dt * 4);
                if (flashGear > 0.05) { kit.para(c, cx - 19, cy - R * 0.6 + 6, 38, 28, 8); c.lineWidth = 2; c.strokeStyle = AMBER; c.stroke(); }
                gfx.put(c, gfx.label(gearCh, X.fs(24), flick ? '#ffffff' : AMBER, { sw: 2 }), cx + 4, cy - R * 0.6 + 29, 'center');
                /* nitro */
                const bx = g.bx, by = g.by;
                const nf = clamp(v.nitro, 0, 1);
                nitroShown = nf > nitroShown ? nf : nitroShown + (nf - nitroShown) * Math.min(1, dt * 2.2);
                if (nitroShown > nf + 0.004) {
                    c.save(); kit.para(c, bx, by, BW * nitroShown, BH, SK); c.clip();
                    c.globalAlpha = 0.5; c.fillStyle = '#ffffff'; c.fillRect(bx, by, BW * nitroShown + SK, BH); c.restore(); c.globalAlpha = 1;
                }
                if (nf > 0.004) {
                    c.save(); kit.para(c, bx, by, BW * nf, BH, SK); c.clip();
                    const fs = nitroSprite('fill'); c.drawImage(fs.cv, bx - 2, by - 2, fs.w, fs.h); c.restore();
                    if (boosting) { c.globalAlpha = 0.28 + (X.reduced ? 0 : 0.18 * Math.sin(X.time * 22)); c.fillStyle = '#ffffff'; kit.para(c, bx, by, BW * nf, BH, SK); c.fill(); c.globalAlpha = 1; }
                }
                const tk = nitroSprite('ticks'); c.drawImage(tk.cv, bx - 2, by - 2, tk.w, tk.h);
                gfx.put(c, gfx.label(X.labels.nitro || 'Nitro', X.fs(12.5), '#ffffff', { spacing: 2, caps: true, sw: 3.5, stroke: 'rgba(4,20,40,0.9)' }), bx + SK + 10, by + BH - 4, 'left');
                if (nf > 0.985) {
                    c.globalAlpha = X.reduced ? 0.9 : 0.55 + 0.45 * Math.sin(X.time * 7);
                    const ol = nitroSprite('edge'); c.drawImage(ol.cv, bx - 2, by - 2, ol.w, ol.h); c.globalAlpha = 1;
                } else if (nf < 0.18 && !X.reduced && Math.floor(X.time * 5) % 2) {
                    kit.para(c, bx, by, BW, BH, SK); c.lineWidth = 2; c.strokeStyle = RED; c.stroke();
                }
                /* health: slim, and forward only when damaged */
                const hp = clamp(1 - v.damage / 100, 0, 1);
                if (v.damage > lastDamage + 0.4) focus = 1;
                lastDamage = v.damage;
                const want = hp < 0.85 ? 1 : 0;
                focus = Math.max(want, focus - dt * 0.35);
                hpShown += (hp - hpShown) * Math.min(1, dt * 5);
                const hy = by + BH + 7, hh = 4 + 7 * focus;
                const hcol = hp > 0.6 ? '#8cff6b' : hp > 0.3 ? AMBER : RED;
                c.globalAlpha = 0.55 + 0.45 * focus;
                kit.para(c, bx, hy, BW, hh, SK * hh / BH); c.fillStyle = 'rgba(6,10,18,0.78)'; c.fill();
                if (hpShown > 0.004 && !(hp < 0.3 && !X.reduced && Math.floor(X.time * 6) % 2)) {
                    kit.para(c, bx + 1, hy + 1, (BW - 2) * hpShown, hh - 2, SK * hh / BH); c.fillStyle = hcol; c.fill();
                }
                if (focus > 0.05) {
                    const ix = bx - 14, iy = hy + hh / 2, a = 3 + 3 * focus;
                    c.fillStyle = hcol; c.fillRect(ix - a, iy - 1.5, a * 2, 3); c.fillRect(ix - 1.5, iy - a, 3, a * 2);
                }
                c.globalAlpha = 1;
                /* earned drift zone multiplier */
                const factor = AD.earnedDriftZone ? AD.earnedDriftZone(car) : 0;
                if (factor > 1) {
                    gfx.plate(c, cx - R - 74, cy - 14, 66, 30, { skew: 8, accent: '#ac78e6', fill: 'rgba(40,26,58,0.88)' });
                    gfx.put(c, gfx.label('×' + X.factorFormat.format(factor), X.fs(20), '#eee2ff', { sw: 2 }), cx - R - 74 + 16, cy + 8, 'left');
                }
                return g;
            }
        };
    };

    /* ---- drift / slingshot charge under the car ---------------------------------------------------- */
    AD.createHudDriftArc = function (X, gfx) {
        const kit = AD.hudKit;
        const RD = 172, HALF = 36 * D2R, TH = 9;
        let alpha = 0, flash = null;
        /* The arc is a smile: its centre lies above the stage, the ends rise towards the car. */
        function geom() { return { cx: X.W / 2, cy: X.H * 0.775 }; }
        /* Stage i, from fraction f0 to f1 of it, along the smile from left to right. */
        function seg(c, cx, cy, i, f0, f1, colour, w) {
            const third = (2 * HALF) / 3, aL = Math.PI / 2 + HALF;
            const a0 = aL - (i + f1) * third + 0.02, a1 = aL - (i + f0) * third - 0.02;
            if (a1 <= a0) return;
            c.beginPath(); c.arc(cx, cy, RD, a0, a1); c.lineWidth = w; c.strokeStyle = colour; c.stroke();
        }
        return {
            reset() { alpha = 0; flash = null; },
            flash(level) { flash = { level: level, t: 0.55 }; },
            /* state: { charge, level, draft, ready } */
            draw(v, dt, drafting, ready, drafted) {
                const active = drafting ? drafted > 0.05 : v.driftCharge > 0.05;
                alpha = clamp(alpha + (active ? dt * 8 : -dt * 4), 0, 1);
                if (flash && (flash.t -= dt) <= 0) flash = null;
                if (alpha <= 0.01) return false;
                const c = X.c, gm = geom(), cx = gm.cx, cy = gm.cy - RD + 0;
                const level = v.driftLevel | 0, sling = AD.TRICKS.slingshot;
                c.save();
                c.globalAlpha = alpha; c.lineCap = 'butt';
                /* backing and stage tracks */
                for (let i = 0; i < 3; i++) seg(c, cx, cy, i, 0, 1, 'rgba(6,10,18,0.72)', TH + 8);
                for (let i = 0; i < 3; i++) seg(c, cx, cy, i, 0, 1, 'rgba(255,255,255,0.16)', TH);
                for (let i = 0; i < 3; i++) {
                    const f = clamp(drafting ? 3 * v.draftTime / sling.charge - i : (v.driftCharge - TURBO_AT[i]) / TURBO_LEN[i], 0, 1);
                    const col = drafting ? (ready ? '#ffcd60' : '#73d8e7') : TURBO[i];
                    if (f > 0) seg(c, cx, cy, i, 0, f, col, TH);
                    if (!drafting && level > i) { c.globalAlpha = alpha * (X.reduced ? 0.5 : 0.35 + 0.25 * Math.sin(X.time * 14)); seg(c, cx, cy, i, 0, 1, '#ffffff', TH + 5); c.globalAlpha = alpha; }
                    /* chevron marking the end of a stage */
                    const third = (2 * HALF) / 3, a = Math.PI / 2 + HALF - (i + 1) * third, px = cx + Math.cos(a) * (RD - TH - 9), py = cy + Math.sin(a) * (RD - TH - 9);
                    c.save(); c.translate(px, py); c.rotate(Math.atan2(-Math.cos(a), Math.sin(a)));
                    c.beginPath(); c.moveTo(-4, -5); c.lineTo(3, 0); c.lineTo(-4, 5); c.lineWidth = 2.6; c.lineJoin = 'miter';
                    c.strokeStyle = (drafting ? ready : level > i) ? '#ffffff' : 'rgba(255,255,255,0.45)'; c.stroke(); c.restore();
                }
                if (flash) {
                    const i = clamp(flash.level - 1, 0, 2), k = flash.t / 0.55;
                    c.globalAlpha = alpha * k; seg(c, cx, cy, i, 0, 1, '#ffffff', TH + 14 * (1 - k) + 4); c.globalAlpha = alpha;
                }
                const tlab = drafting ? X.tr('trick.slingshot', null, 'Slingshot') : level > 0 ? X.tr('hud.drift' + level) : '';
                if (tlab) {
                    const tcol = drafting ? (ready ? '#ffdc86' : '#bfeaff') : TURBO[level - 1];
                    const lab = gfx.label(tlab + (ready ? '  »' : ''), X.fs(19), tcol, { spacing: 1.5, caps: true, sw: 3 });
                    const s = flash && !X.reduced ? 1 + 0.25 * flash.t / 0.55 : 1;
                    c.translate(cx, gm.cy + 28); c.scale(s, s);
                    gfx.put(c, lab, 0, 0, 'center');
                }
                c.restore();
                return true;
            },
            labelY() { return geom().cy + 28; }
        };
    };

    /* ---- trick pop-ups: one at a time, from a queue ------------------------------------------------ */
    AD.createHudPopups = function (X, gfx) {
        const kit = AD.hudKit;
        const queue = [];
        let cur = null, last = { key: '', count: 0, pts: 0, end: -9 };
        const MAXQ = 5;
        return {
            clear() { queue.length = 0; cur = null; last = { key: '', count: 0, pts: 0, end: -9 }; },
            /* spec: key, text, colour, pts, life, prio */
            push(spec) {
                const now = X.time;
                if (cur && cur.key === spec.key) { cur.count++; cur.pts += spec.pts || 0; cur.age = Math.min(cur.age, 0.22); cur.tick = 0.2; return; }
                for (const q of queue) if (q.key === spec.key) { q.count++; q.pts += spec.pts || 0; return; }
                const it = { key: spec.key, text: spec.text, colour: spec.colour || '#ffffff', pts: spec.pts || 0, count: 1, age: 0, life: spec.life || 1.5, tick: 0, prio: spec.prio || 0 };
                if (last.key === spec.key && now - last.end < 3) { it.count = last.count + 1; it.pts += last.pts; }
                /* Higher priority first, the order of arrival within one priority; the least important falls off. */
                let at = queue.length;
                while (at > 0 && queue[at - 1].prio < it.prio) at--;
                queue.splice(at, 0, it);
                while (queue.length > MAXQ) queue.pop();
            },
            /* y: the lowest point the top-centre cluster has reached; `hold` keeps every call-out waiting
               (countdown and GO own the middle of the screen). Returns the plate's bottom or 0. */
            draw(dt, cursor, hold) {
                if (hold) return 0;
                if (!cur && queue.length) cur = queue.shift();
                if (!cur) return 0;
                cur.age += dt; cur.tick = Math.max(0, cur.tick - dt);
                const life = queue.length > 1 ? Math.min(cur.life, 0.95) : cur.life;
                if (cur.age >= life) { last = { key: cur.key, count: cur.count, pts: cur.pts, end: X.time }; cur = null; return 0; }
                const c = X.c, a = cur.age, inP = clamp(a / 0.16, 0, 1), outP = clamp((life - a) / 0.22, 0, 1);
                const e = 1 - Math.pow(1 - inP, 3);
                const size = X.fs(30);
                let lab = gfx.label(cur.text, size, '#ffffff', { caps: true, spacing: 0.8, sw: 3.2 });
                if (lab.tw > 210) lab = gfx.label(cur.text, size * 210 / lab.tw, '#ffffff', { caps: true, spacing: 0.8, sw: 3 });
                const showPts = cur.pts > 0;
                const shown = showPts ? Math.round(cur.pts * (1 - Math.pow(1 - clamp(a / 0.55, 0, 1), 3))) : 0;
                const ptsStr = '+' + kit.number(shown);
                const da = gfx.digits(X.fs(34), cur.colour, { sw: 3.5 });
                const chip = cur.count > 1 ? gfx.label('×' + cur.count, X.fs(24), AMBER, { sw: 3 }) : null;
                const pw = (showPts ? gfx.digitsWidth(da, '+' + kit.number(cur.pts)) + 16 : 0);
                const w = 22 + lab.tw + (chip ? chip.tw + 12 : 0) + pw + 24, h = Math.round(size * 1.55);
                const x = X.W / 2 + 56 + (X.reduced ? 0 : (1 - e) * 46), y = Math.max(X.H * 0.255, cursor + 14);
                c.save();
                c.globalAlpha = Math.min(outP, X.reduced ? inP : e);
                const pop = X.reduced || a > 0.3 ? 1 : 1 + 0.1 * Math.sin(Math.PI * a / 0.3);
                c.translate(x, y + h / 2); c.scale(pop, pop); c.translate(-x, -(y + h / 2));
                gfx.plate(c, x, y, w, h, { skew: 12, accent: cur.colour, glow: cur.colour + '55' });
                const base = y + h * 0.5 + size * 0.34;
                let tx = x + 22;
                gfx.put(c, lab, tx, base, 'left');
                tx += lab.tw + 8;
                if (chip) { gfx.put(c, chip, tx, base, 'left'); tx += chip.tw + 4; }
                if (showPts) gfx.putDigits(c, da, ptsStr, x + w - 14, base + 1, 'right');
                c.restore();
                return y + h;
            }
        };
    };

    /* ---- standings panel (cached; redrawn only when its content changes) --------------------------- */
    AD.createHudStandings = function (X, gfx) {
        const kit = AD.hudKit;
        const RW = 274, RH = 29, NAME_X = 66, NAME_W = 136;
        let panel = null, panelKey = '', vis = new Map(), fullT = 0;
        return {
            reset() { panel = null; panelKey = ''; vis.clear(); fullT = 0; },
            showAll(t) { fullT = Math.max(fullT, t); },
            /* rows: [{ car, driverId, pos, name, gap, me, out, finished, bomb, next }] */
            draw(race, car, rows, dt, x, y, forceAll) {
                if (rows.length < 2) return y;
                fullT = Math.max(0, fullT - dt);
                const all = forceAll || fullT > 0, mi = rows.findIndex(r => r.me);
                let lo = clamp(mi - 1, 0, Math.max(0, rows.length - 3)), hi = lo + 2;
                let key = '', anim = false, total = 0;
                const hs = [];
                for (let i = 0; i < rows.length; i++) {
                    const r = rows[i], want = all || (i >= lo && i <= hi) ? 1 : 0;
                    let v = vis.get(r.car);
                    if (v === undefined) v = want;
                    if (v !== want) { v = want > v ? Math.min(want, v + dt * 4) : Math.max(want, v - dt * 4); anim = true; }
                    if (X.reduced) v = want;
                    vis.set(r.car, v);
                    hs.push(v); total += v;
                    key += r.pos + r.name + r.gap + (r.me ? 'm' : '') + (r.out ? 'o' : '') + (r.finished ? 'f' : '') + (r.bomb ? 'b' : '') + (r.next ? 'n' : '') + Math.round(v * 12) + '|';
                }
                const blink = Math.floor(X.time * 5) % 2;
                key += blink + '|' + X.fontEpoch + '|' + AD.pictureEpoch;
                const H = Math.ceil(total * RH) + 4;
                if (key !== panelKey || !panel) {
                    panelKey = key;
                    if (!panel) panel = { cv: document.createElement('canvas'), w: 0, h: 0 };
                    const s = X.dpr * X.k, ph = Math.ceil((rows.length * RH + 8)) , pw = RW + 30;
                    panel.cv.width = Math.ceil(pw * s); panel.cv.height = Math.ceil(ph * s); panel.w = panel.cv.width / s; panel.h = panel.cv.height / s;
                    const g = panel.cv.getContext('2d');
                    g.setTransform(s, 0, 0, s, 0, 0);
                    const sub = { c: g };
                    let yy = 4;
                    const size = X.fs(15), gsize = X.fs(13.5);
                    for (let i = 0; i < rows.length; i++) {
                        const r = rows[i], v = hs[i];
                        if (v <= 0.01) continue;
                        const h = RH - 5;
                        g.globalAlpha = v * (r.out ? 0.5 : 1);
                        const oy = yy - (1 - v) * 6;
                        kit.para(g, 6, oy, RW, h, 8);
                        g.fillStyle = r.me ? 'rgba(255,90,78,0.34)' : 'rgba(8,12,20,0.72)'; g.fill();
                        g.lineWidth = r.me ? 1.6 : 1; g.strokeStyle = r.me ? RED : 'rgba(255,255,255,0.12)'; g.stroke();
                        if (r.next) { kit.para(g, 6, oy, RW, h, 8); g.lineWidth = 2; g.strokeStyle = blink || X.reduced ? RED : '#ffffff'; g.stroke(); }
                        /* Rivals show their face, the player's row the colour of the own car. */
                        if (r.driverId) AD.drawPortrait(g, r.driverId, 39, oy + (h - 23) / 2, 23, s, '', true);
                        else { kit.para(g, 48, oy + 3, 5, h - 6, 2); g.fillStyle = r.colour; g.fill(); }
                        const bl = oy + h * 0.5 + size * 0.33;
                        gfx.put(g, gfx.label(String(r.pos), size, r.me ? '#ffffff' : ICE, { sw: 2 }), 26, bl, 'center');
                        let nm = gfx.label(r.name, size, r.me ? '#ffffff' : '#e8f0fb', { caps: true, spacing: 0.4, sw: 2 });
                        if (nm.tw > NAME_W) nm = gfx.label(r.name, size * NAME_W / nm.tw, r.me ? '#ffffff' : '#e8f0fb', { caps: true, spacing: 0.4, sw: 2 });
                        gfx.put(g, nm, NAME_X, bl, 'left');
                        if (r.out) { g.fillStyle = '#ff6b6b'; g.fillRect(NAME_X, oy + h * 0.55, Math.min(NAME_W, nm.tw), 2); }
                        if (r.finished) kit.flag(g, RW - 6, oy + h / 2, 7);
                        else if (r.bomb) kit.bomb(g, RW - 8, oy + h / 2 + 1, 8, X.time);
                        else if (r.gap) gfx.putDigits(g, gfx.digits(gsize, r.gapColour, { sw: 2, font: 't', weight: 700 }), r.gap, RW - 2, bl, 'right');
                        yy += RH * v;
                    }
                    g.globalAlpha = 1;
                    panel.h = Math.max(panel.h, yy + 4);
                    panel.used = yy;
                }
                const ph = Math.ceil(panel.used) + 4;
                X.c.drawImage(panel.cv, 0, 0, panel.cv.width, Math.ceil(ph * X.dpr * X.k), x - 6, y, panel.cv.width / (X.dpr * X.k), Math.ceil(ph * X.dpr * X.k) / (X.dpr * X.k));
                return y + ph;
            }
        };
    };

    /* ---- weapon slot (only while something is held or rolling) ------------------------------------ */
    /* o: { tr, weaponName, hints, hintUntil }. Returns draw(race, car, g, pulse, hintLeft, hintWeapon), which
       answers with the highest point it used. */
    AD.createHudWeaponSlot = function (X, gfx, o) {
        const kit = AD.hudKit, c = X.c;
        const W = 252, H = 82, GS = 62;
        const touch = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

        /* A soft light in the weapon's colour behind the icon. */
        function glow(col, cx, cy, strength) {
            const sp = gfx.sprite('wglow|' + col, 128, 128, g => {
                const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
                gr.addColorStop(0, col + 'e0'); gr.addColorStop(0.5, col + '80'); gr.addColorStop(1, col + '00');
                g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
            });
            c.globalAlpha = strength; c.globalCompositeOperation = 'lighter';
            c.drawImage(sp.cv, cx - 64, cy - 64, sp.w, sp.h);
            c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
        }

        /* The slot machine: the strip runs down and slows; while it is fast the icons are smeared. */
        function spin(car, x, y, cx, cy) {
            const ids = AD.WEAPON_IDS, n = ids.length, fi = Math.max(0, ids.indexOf(car.weapon));
            const p = clamp(1 - car.weaponLock / 1.1, 0, 1);
            const q = fi - Math.pow(1 - p, 2.2) * 16, sp = GS * 0.95, base = Math.floor(q);
            const smear = X.reduced ? 0 : clamp((1 - p) * 1.9 - 0.3, 0, 1);
            c.save(); c.beginPath(); c.rect(x + 12, y + 3, 78, H - 6); c.clip();
            for (let j = base - 1; j <= base + 2; j++) {
                const off = (j - q) * sp, seen = clamp(1.3 - Math.abs(off) / sp, 0, 1);
                if (seen <= 0) continue;
                const id = ids[((j % n) + n) % n];
                const blur = smear > 0 ? AD.weaponPicture(id, GS * X.dpr * X.k, true) : null;
                /* A faint sharp icon under two layers of smear: dense enough to read as motion. */
                c.globalAlpha = seen * (blur ? 1 - smear * 0.7 : 1);
                AD.drawWeaponGlyph(c, id, cx, cy + off, GS, X.dpr * X.k);
                if (blur) {
                    c.globalAlpha = seen * smear;
                    for (let i = 0; i < 2; i++) c.drawImage(blur, cx - GS / 2, cy + off - GS * 0.75, GS, GS * 1.5);
                }
            }
            c.restore(); c.globalAlpha = 1;
        }

        /* What the weapon does: a plate above the slot, at the right edge, so the middle of the screen
           (the car) stays free. */
        function card(def, right, bottom, alpha) {
            const text = o.tr('weapon.' + def.id + '.hint', null, '');
            if (!text) return bottom + 8;
            const fz = Math.max(X.fs(15), 13.5 / X.k), maxW = Math.max(150, Math.min(300, X.W / 3 - X.M - 30));
            const mk = (t, size) => gfx.label(t, size, '#f1f6ff', { font: 't', italic: false, weight: 600, sw: 3 });
            const lines = [];
            let cur = '';
            for (const word of String(text).split(/\s+/)) {
                const next = cur ? cur + ' ' + word : word;
                if (cur && mk(next, fz).tw > maxW && lines.length < 2) { lines.push(cur); cur = word; } else cur = next;
            }
            lines.push(cur);
            let labs = lines.map(t => mk(t, fz));
            const shrink = Math.min(1, maxW / Math.max(...labs.map(l => l.tw)));
            if (shrink < 1) labs = lines.map(t => mk(t, fz * shrink));
            const lh = fz * 1.25, h = lines.length * lh + 14, w = Math.max(...labs.map(l => l.tw)) + 30;
            const x = right - w, y = bottom - h;
            c.save(); c.globalAlpha = alpha;
            gfx.plate(c, x, y, w, h, { skew: 6, edge: def.colour, fill: 'rgba(7,11,19,0.82)' });
            labs.forEach((l, i) => gfx.put(c, l, x + 16, y + 7 + lh * (i + 0.78), 'left'));
            c.restore();
            return y;
        }

        return function draw(race, car, g, pulse, hintLeft, hintWeapon) {
            if (!race.weapons) return g.top;
            const def = car.weapon ? AD.WEAPONS[car.weapon] : null;
            if (!def) return g.top;
            const x = g.xr - W, y = g.top - 16 - H;
            const rolling = car.weaponLock > 0;
            const ready = !rolling && car.cooldown <= 0.001 && (car.ammo > 0 || car.fuel > 0);
            const col = def.colour;
            const pop = X.reduced ? 0 : pulse;
            const grow = 1 + pop * 0.06;
            c.save();
            c.translate(x + W / 2, y + H / 2); c.scale(grow, grow); c.translate(-(x + W / 2), -(y + H / 2));
            gfx.plate(c, x, y, W, H, { skew: 12, accent: col, edge: ready ? col : undefined, glow: ready ? col + '55' : undefined });
            const cx = x + 51, cy = y + H / 2;
            if (rolling) {
                glow(col, cx, cy, 0.45);
                spin(car, x, y, cx, cy);
            } else {
                const frac = def.cooldown > 0 ? clamp(1 - car.cooldown / def.cooldown, 0, 1) : 1, rr = 37;
                glow(col, cx, cy, frac >= 1 ? Math.min(1, 0.8 + pop) : 0.35);
                c.beginPath(); c.arc(cx, cy, rr, 0, kit.TAU); c.lineWidth = 3.5; c.strokeStyle = 'rgba(255,255,255,0.16)'; c.stroke();
                c.beginPath(); c.arc(cx, cy, rr, -Math.PI / 2, -Math.PI / 2 + kit.TAU * frac);
                c.strokeStyle = frac >= 1 ? col : 'rgba(255,255,255,0.85)'; c.stroke();
                /* A new weapon jumps out of the slot. */
                const size = GS * (1 + Math.sin(pop * Math.PI) * 0.3);
                c.globalAlpha = frac >= 1 ? 1 : 0.55;
                /* The picture keeps its resting size while the slot pops: a new size would be a new picture every frame. */
                AD.drawWeaponGlyph(c, def.id, cx, cy, size, X.dpr * X.k * GS / size);
                c.globalAlpha = 1;
                const tx = x + 100;
                let name = gfx.label(o.weaponName(def.id), X.fs(22), '#ffffff', { caps: true, spacing: 0.8, sw: 3.5 });
                if (name.tw > W - 110) name = gfx.label(o.weaponName(def.id), X.fs(22) * (W - 110) / name.tw, '#ffffff', { caps: true, spacing: 0.8, sw: 3 });
                gfx.put(c, name, tx, y + 36, 'left');
                const n = Math.min(8, def.ammo);
                if (def.ammo > 1) {
                    for (let i = 0; i < n; i++) {
                        kit.para(c, tx + i * 14, y + 49, 9, 11, 3);
                        c.fillStyle = i < car.ammo ? col : 'rgba(255,255,255,0.2)'; c.fill();
                    }
                } else if (car.fuel > 0) {
                    c.fillStyle = 'rgba(255,255,255,0.18)'; c.fillRect(tx, y + 51, 120, 7);
                    c.fillStyle = col; c.fillRect(tx, y + 51, 120 * clamp(car.fuel / 2.5, 0, 1), 7);
                } else if (ready && !touch && o.hints.weapons <= o.hintUntil) {
                    gfx.plate(c, tx, y + 45, 74, 22, { skew: 6, edge: col, fill: 'rgba(255,255,255,0.1)' });
                    gfx.put(c, gfx.label('SPACE', X.fs(14), '#ffffff', { caps: true, spacing: 1.5, sw: 2, font: 't', italic: false, weight: 800 }), tx + 40, y + 61, 'center');
                }
            }
            c.restore();
            if (!rolling && hintLeft > 0 && car.weapon === hintWeapon && o.hints.weapons <= o.hintUntil + 1) {
                return card(def, g.xr, y - 10, clamp(hintLeft / 0.4, 0, 1));
            }
            return y;
        };
    };

    /* ---- one warning strip ------------------------------------------------------------------------- */
    AD.drawHudWarning = function (X, gfx, w, y) {
        const kit = AD.hudKit, c = X.c;
        const size = X.fs(21), h = Math.round(size * 1.9), col = w.col;
        const lab = gfx.label(w.text, size, '#ffffff', { caps: true, spacing: 0.8, sw: 3 });
        const da = gfx.digits(X.fs(19), col, { font: 't', weight: 800, sw: 3 });
        const subW = w.sub ? gfx.digitsWidth(da, w.sub) : 0;
        const bw = 44 + lab.tw + (subW ? subW + 30 : 12) + 26, x = X.W / 2 - bw / 2;
        c.save();
        gfx.plate(c, x, y, bw, h, { skew: 12, edge: col, glow: col + '66', fill: 'rgba(14,8,10,0.86)' });
        const r = h * 0.3, ix = x + 30, iy = y + h / 2;
        if (w.icon === 'bomb') kit.bomb(c, ix, iy, r, X.time);
        else if (w.icon === 'arrow') kit.arrow(c, ix, iy, r, w.angle || 0, col);
        else kit.warn(c, ix, iy, r, col);
        const bl = y + h / 2 + size * 0.34;
        gfx.put(c, lab, x + 54, bl, 'left');
        if (subW) gfx.putDigits(c, da, w.sub, x + bw - 26, bl, 'right');
        c.restore();
        return y + h;
    };

    /* ---- banter portrait, lower left --------------------------------------------------------------- */
    /* Returns false once the message has run out. While a warning is up it neither shows nor ages. */
    AD.drawHudComms = function (X, gfx, comms, dt, hidden) {
        if (!comms) return false;
        if (hidden) return true;
        comms.age += dt;
        if (comms.age >= comms.life) return false;
        const c = X.c, kit = AD.hudKit;
        const inP = clamp(comms.age / 0.28, 0, 1), out = clamp((comms.life - comms.age) / 0.3, 0, 1);
        const e = 1 - Math.pow(1 - inP, 3);
        const ps = 76, w = 390, lines = comms.lines, size = comms.size;
        const lh = Math.round(size * 1.3), h = Math.max(ps, 28 + lines.length * lh + 8);
        const x = X.M + (X.reduced ? 0 : -(1 - e) * 60), y = X.Hb - X.M - h;
        c.save();
        c.globalAlpha = Math.min(X.reduced ? inP : 1, out);
        gfx.plate(c, x + ps * 0.5, y + 6, w - ps * 0.5, h - 6, { skew: 10, accent: comms.accent });
        /* The badge jumps in with a small overshoot and bobs while its driver talks. */
        let grow = 1, bob = 0;
        if (!X.reduced) {
            const t = clamp(comms.age / 0.36, 0, 1) - 1;
            grow = 1 + 2.4 * t * t * t + 1.4 * t * t;
            grow = 0.4 + 0.6 * grow;
            if (comms.age < comms.life - 0.5) bob = Math.sin(comms.age * 9) * 1.4;
        }
        const d = ps * grow;
        AD.drawPortrait(c, comms.driverId, x + (ps - d) / 2, y + (h - ps) / 2 + (ps - d) + bob, d, X.dpr * X.k * ps / d, comms.mood);
        const tx = x + ps + 14;
        let ty = y + 26;
        if (comms.name) gfx.put(c, gfx.label(comms.name, X.fs2(13), comms.accent, { caps: true, spacing: 1.2, sw: 2.5 }), tx, ty, 'left');
        for (let i = 0; i < lines.length; i++) {
            gfx.put(c, gfx.label(lines[i], size, '#ffffff', { font: 't', italic: false, weight: 600, sw: 2.5 }), tx, ty + (i + 1) * lh - 2, 'left');
        }
        c.restore();
        return true;
    };
})();
