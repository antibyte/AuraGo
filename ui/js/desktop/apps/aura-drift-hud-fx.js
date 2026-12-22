/* Aura Drift - HUD toolkit: the rotating
   minimap, kinetic call-outs and small icons. Pure 2D canvas, no DOM, no THREE.
   aura-drift-hud.js lays everything out and aura-drift-hud-widgets.js draws the instruments;
   this file only knows how to draw things (the minimap, call-outs, icons); portraits and weapon
   icons come from aura-drift-pictures.js. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const TAU = Math.PI * 2;
    const FAM = '"Segoe UI","Helvetica Neue",Arial,system-ui,sans-serif';
    const MONO = 'Consolas,"SF Mono","Courier New",monospace';
    /* The menu faces (declared in the app stylesheet): condensed display caps and a condensed text face. */
    const DISPLAY = '"AD Display","Barlow Condensed","Arial Narrow",Impact,"Helvetica Neue",Arial,sans-serif';
    const TEXT = '"AD Text","Roboto Condensed","Segoe UI",system-ui,sans-serif';
    const INK = '#0b1020';
    const clamp = AD.clamp;

    /* English fallbacks for keys the locale bundles do not carry yet (T5.4 adds them). */
    const FALLBACK = {
        'hud.final_lap': 'Final lap!', 'hud.lap_of': 'Lap {lap}/{total}', 'hud.eliminated': '{name} is out!',
        'hud.next_out': 'Next out', 'hud.bomb': '{name} has the bomb', 'hud.have_bomb': 'You have the bomb!',
        'hud.pass_it': 'Ram someone to pass it on!', 'hud.clock': 'Time', 'hud.score': 'Score',
        'hud.perfect_start': 'Perfect start!', 'hud.wheelspin': 'Wheelspin!', 'hud.slingshot': 'Slingshot!',
        'hud.drift1': 'Blue turbo', 'hud.drift2': 'Orange turbo', 'hud.drift3': 'Pink turbo',
        'hud.near_miss': 'Close call!', 'hud.boost': 'Boost!', 'hud.strike': 'Strike!',
        'hud.cow_bowling': 'Cow bowling!', 'hud.respawn': 'Back on track', 'hud.shield': 'Shield',
        'hud.frozen': 'Frozen', 'hud.toast': 'Toast!', 'hud.disco': 'Disco fever', 'hud.cloak': 'Cloaked',
        'hud.overdrive': 'Overdrive', 'hud.wrong_way': 'Wrong way!', 'hud.sweeper': 'Sweeper wagon! {seconds} s left',
        'hud.mini': 'Mini', 'hud.squashed': 'Flat', 'hud.rear_view': 'Rear view',
        'hud.lock': 'Lock', 'hud.hit_confirm': 'Hit!', 'hud.clean_lap': 'Clean lap!',
        'hud.hit_streak': 'Road rage x{n}!', 'hud.warn_anvil': 'Anvil incoming', 'hud.warn_shrink': 'Shrink ray',
        'landing.perfect': 'Perfect landing!', 'landing.good': 'Nice landing', 'landing.wobble': 'Wobbly',
        'landing.pancake': 'Pancake!', 'medal.bronze': 'Bronze', 'medal.silver': 'Silver', 'medal.gold': 'Gold',
        'medal.none': 'No medal'
    };
    function humanise(key) {
        const last = String(key).split('.').pop().replace(/_/g, ' ');
        return last.replace(/\b[a-z]/g, m => m.toUpperCase());
    }
    /* Translate `aura_drift.<sub>`; a missing key comes back as the key itself. */
    function makeTr(t) {
        return function (sub, values, fb) {
            const key = 'aura_drift.' + sub;
            let out = typeof t === 'function' ? t(key) : key;
            if (!out || out === key) out = FALLBACK[sub] || (fb !== undefined ? fb : humanise(sub));
            return values ? AD.fmt(out, values) : out;
        };
    }

    /* ---- drawing helpers --------------------------------------------------------------- */
    const kit = AD.hudKit = { FAM, MONO, DISPLAY, TEXT, TAU, makeTr, humanise };

    /* Parallelogram path: the whole HUD leans forward, like the car does. */
    kit.para = function (c, x, y, w, h, skew) {
        c.beginPath();
        c.moveTo(x + skew, y); c.lineTo(x + w + skew, y); c.lineTo(x + w, y + h); c.lineTo(x, y + h);
        c.closePath();
    };

    /* Outlined text. opts: align, weight, italic (default true), mono, stroke, sw, spacing, alpha. */
    kit.text = function (c, s, x, y, size, fill, opts) {
        const o = opts || {};
        c.font = (o.italic === false ? '' : 'italic ') + (o.weight || 800) + ' ' + size + 'px ' + (o.mono ? MONO : FAM);
        c.textAlign = o.align || 'left';
        c.textBaseline = 'alphabetic';
        if (o.spacing) c.letterSpacing = o.spacing + 'px';
        if (o.alpha !== undefined) c.globalAlpha = o.alpha;
        const sw = o.sw === undefined ? clamp(size * 0.16, 2, 7) : o.sw;
        if (sw > 0) {
            c.lineJoin = 'round';
            c.lineWidth = sw;
            c.strokeStyle = o.stroke || 'rgba(4,8,18,0.82)';
            c.strokeText(s, x, y);
        }
        c.fillStyle = fill;
        c.fillText(s, x, y);
        if (o.spacing) c.letterSpacing = '0px';
        if (o.alpha !== undefined) c.globalAlpha = 1;
    };

    /* Wrap to a width, honouring the font already set on the context. */
    kit.wrap = function (c, s, maxW, maxLines) {
        const words = String(s).split(/\s+/), lines = [];
        let line = '';
        for (const w of words) {
            const test = line ? line + ' ' + w : w;
            if (line && c.measureText(test).width > maxW) { lines.push(line); line = w; } else line = test;
        }
        if (line) lines.push(line);
        if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] += '...'; }
        return lines;
    };

    kit.number = (function () {
        let last = NaN, text = '0', lang = null, group = ',';
        return function (n) {
            n = Math.round(n);
            const now = document.documentElement?.lang || '';
            if (now !== lang) {
                /* The digit atlas holds comma, point and space: the thin spaces and quotes of other languages become a space. */
                lang = now; last = NaN;
                const part = new Intl.NumberFormat(now || undefined, { useGrouping: true }).formatToParts(1234567).find(p => p.type === 'group');
                group = !part ? '' : part.value === '.' || part.value === ',' ? part.value : ' ';
            }
            if (n !== last) {
                last = n;
                text = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, group);
                if (n < 0) text = '-' + text;
            }
            return text;
        };
    })();

    function poly(c, p) {
        c.beginPath(); c.moveTo(p[0], p[1]);
        for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
        c.closePath();
    }
    function star(c, x, y, r, col) {
        poly(c, [x, y - r, x + r * 0.22, y - r * 0.22, x + r, y, x + r * 0.22, y + r * 0.22, x, y + r, x - r * 0.22, y + r * 0.22, x - r, y, x - r * 0.22, y - r * 0.22]);
        c.fillStyle = col; c.fill();
    }

    /* ---- minimap ----------------------------------------------------------------------------- */
    /* The track is painted once into a bitmap (world metres to pixels); a frame is one clipped, rotated
       drawImage, whatever the track length. */
    const mapCache = new WeakMap();
    function trackBitmap(track) {
        let e = mapCache.get(track);
        if (e) return e;
        const s = track.samples;
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (let i = 0; i < s.length; i++) {
            if (s[i].x < x0) x0 = s[i].x; if (s[i].x > x1) x1 = s[i].x;
            if (s[i].y < y0) y0 = s[i].y; if (s[i].y > y1) y1 = s[i].y;
        }
        const pad = 30, ext = Math.max(x1 - x0, y1 - y0) + pad * 2;
        const ppm = Math.min(1.2, 1500 / ext);
        const cv = document.createElement('canvas');
        cv.width = Math.ceil((x1 - x0 + pad * 2) * ppm); cv.height = Math.ceil((y1 - y0 + pad * 2) * ppm);
        const g = cv.getContext('2d');
        g.setTransform(ppm, 0, 0, ppm, -(x0 - pad) * ppm, -(y0 - pad) * ppm);
        const p = new Path2D();
        for (let i = 0; i < s.length; i += 3) { if (i) p.lineTo(s[i].x, s[i].y); else p.moveTo(s[i].x, s[i].y); }
        p.closePath();
        g.lineJoin = 'round'; g.lineCap = 'round';
        g.lineWidth = 30; g.strokeStyle = 'rgba(3,6,14,0.9)'; g.stroke(p);
        g.lineWidth = 19; g.strokeStyle = 'rgba(206,226,255,0.92)'; g.stroke(p);
        const p0 = AD.pointAt(track, 0);
        g.lineWidth = 5; g.strokeStyle = '#ff5a4e'; g.lineCap = 'butt';
        g.beginPath(); g.moveTo(p0.x - p0.nx * 17, p0.y - p0.ny * 17); g.lineTo(p0.x + p0.nx * 17, p0.y + p0.ny * 17); g.stroke();
        e = { cv, x: x0 - pad, y: y0 - pad, w: cv.width / ppm, h: cv.height / ppm };
        mapCache.set(track, e);
        return e;
    }
    const HAZARD = { oil: '#1e1b4b', gnome_mine: '#f97316', bubblegum: '#ff82bd', ice: '#7dd3fc', black_hole: '#a855f7', disco: '#f472b6', cow_shadow: '#fde68a', stink: '#84cc16', banana: '#fde047', trampoline: '#fb7185', anvil_shadow: '#f43f5e' };
    const VIEW = 200;           /* metres from the centre to the rim */

    /* Dots, the arrow, the ring and the backing are small cached sprites: a frame draws them with drawImage. */
    const mapSprites = new Map();
    function mapSprite(key, w, h, scale, draw) {
        const k = key + '@' + scale;
        let e = mapSprites.get(k);
        if (!e) {
            const cv = document.createElement('canvas');
            cv.width = Math.max(1, Math.ceil(w * scale)); cv.height = Math.max(1, Math.ceil(h * scale));
            const g = cv.getContext('2d');
            g.scale(scale, scale); g.translate(w / 2, h / 2);
            draw(g);
            e = { cv: cv, w: cv.width / scale, h: cv.height / scale };
            if (mapSprites.size > 80) mapSprites.clear();
            mapSprites.set(k, e);
        }
        return e;
    }
    const dotSprite = (col, r, sc) => mapSprite('dot|' + col + '|' + r, r * 2 + 6, r * 2 + 6, sc, g => {
        g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fillStyle = col; g.fill(); g.lineWidth = 2; g.strokeStyle = INK; g.stroke();
    });
    const putSprite = (c, e, x, y) => c.drawImage(e.cv, x - e.w / 2, y - e.h / 2, e.w, e.h);

    /* Circular, track-up minimap without a plate: the world rotates so the camera heading points up.
       `sc` is the device pixels per drawing unit of the current transform. */
    AD.drawMinimap = function (c, race, x, y, size, heading, time, sc) {
        sc = sc || 1;
        const track = race.track, me = race.cars[0].v;
        const r = size / 2, cx = x + r, cy = y + r;
        const theta = AD.screenRotation(heading || 0);
        const S = (r - 4) / VIEW;
        const cosT = Math.cos(theta), sinT = Math.sin(theta);
        const disc = mapSprite('disc|' + size, size + 8, size + 8, sc, g => { g.beginPath(); g.arc(0, 0, size / 2, 0, TAU); g.fillStyle = 'rgba(6,11,22,0.6)'; g.fill(); });
        putSprite(c, disc, cx, cy);
        c.save();
        c.beginPath(); c.arc(cx, cy, r, 0, TAU);
        c.clip();
        c.save();
        c.translate(cx, cy); c.rotate(theta); c.scale(S, S); c.translate(-me.x, -me.y);
        const bm = trackBitmap(track);
        c.drawImage(bm.cv, bm.x, bm.y, bm.w, bm.h);
        for (const h of race.hazards) {
            c.globalAlpha = 0.7; c.fillStyle = HAZARD[h.type] || '#fff';
            c.beginPath(); c.arc(h.x, h.y, Math.max(h.r, 6 / S), 0, TAU); c.fill();
        }
        c.globalAlpha = 1;
        c.restore();
        const toMap = (wx, wy) => {
            const dx = wx - me.x, dy = wy - me.y;
            return [(dx * cosT - dy * sinT) * S, (dx * sinT + dy * cosT) * S];
        };
        const rim = r - 7;
        c.translate(cx, cy);
        const fs = race.features;
        if (fs && fs.crossings) {
            for (const cr of fs.crossings) {
                const m = toMap(cr.x, cr.y);
                if (Math.hypot(m[0], m[1]) > rim) continue;
                poly(c, [m[0], m[1] - 7, m[0] + 6.5, m[1] + 5, m[0] - 6.5, m[1] + 5]);
                c.fillStyle = '#fbbf24'; c.fill(); c.lineWidth = 1.4; c.strokeStyle = INK; c.stroke();
            }
        }
        const holder = race.bomb ? race.bomb.holder : -1;
        for (let i = 1; i < race.cars.length; i++) {
            const car = race.cars[i];
            if (car.v.out) continue;
            let m = toMap(car.v.x, car.v.y);
            const d = Math.hypot(m[0], m[1]);
            const edge = d > rim;
            if (edge) m = [m[0] / d * rim, m[1] / d * rim];
            c.globalAlpha = edge ? 0.7 : 1;
            putSprite(c, dotSprite(car.v.car.colour, edge ? 4 : 5.5, sc), m[0], m[1]);
            if (holder === i) {
                c.beginPath(); c.arc(m[0], m[1], 9 + Math.sin((time || 0) * 10) * 1.5, 0, TAU);
                c.lineWidth = 2.2; c.strokeStyle = '#ff3b3b'; c.stroke();
            }
            c.globalAlpha = 1;
        }
        if (race.ghost && race.ghost.active) {
            const m = toMap(race.ghost.v.x, race.ghost.v.y);
            if (Math.hypot(m[0], m[1]) < rim) {
                c.beginPath(); c.arc(m[0], m[1], 5, 0, TAU); c.lineWidth = 2; c.strokeStyle = '#9fd6ff'; c.stroke();
            }
        }
        /* The player: a larger arrow, upright when the camera follows the nose. */
        c.save();
        c.rotate(me.psi + theta + Math.PI / 2);
        const arrow = mapSprite('arrow', 28, 32, sc, g => { poly(g, [0, -11, 8, 9, 0, 4.5, -8, 9]); g.fillStyle = '#ffffff'; g.fill(); g.lineWidth = 2; g.strokeStyle = INK; g.lineJoin = 'round'; g.stroke(); });
        putSprite(c, arrow, 0, 0);
        c.restore();
        c.restore();
        const ring = mapSprite('ring|' + size, size + 12, size + 12, sc, g => {
            g.beginPath(); g.arc(0, 0, size / 2 - 1, 0, TAU); g.lineWidth = 2; g.strokeStyle = 'rgba(210,234,251,0.55)'; g.stroke();
            g.beginPath(); g.arc(0, 0, size / 2 + 1.5, 0, TAU); g.lineWidth = 1.5; g.strokeStyle = 'rgba(4,8,18,0.6)'; g.stroke();
        });
        putSprite(c, ring, cx - r + r, cy);
    };

    /* ---- small icons (centred at x, y, radius r) ------------------------------------------ */
    kit.bomb = function (c, x, y, r, time) {
        c.beginPath(); c.arc(x, y + r * 0.1, r * 0.78, 0, TAU); c.fillStyle = '#1f2937'; c.fill();
        c.lineWidth = Math.max(1.4, r * 0.16); c.strokeStyle = '#f8fafc'; c.stroke();
        c.beginPath(); c.moveTo(x + r * 0.35, y - r * 0.6); c.quadraticCurveTo(x + r * 0.7, y - r * 1.0, x + r * 0.95, y - r * 0.8);
        c.lineWidth = Math.max(1.2, r * 0.14); c.strokeStyle = '#d4a373'; c.stroke();
        star(c, x + r * 0.95, y - r * 0.85, r * (0.4 + 0.15 * Math.sin((time || 0) * 22)), '#fde047');
        c.beginPath(); c.arc(x - r * 0.28, y - r * 0.12, r * 0.18, 0, TAU); c.fillStyle = 'rgba(255,255,255,0.4)'; c.fill();
    };
    kit.flag = function (c, x, y, r) {
        const n = 4, s = r * 2 / n;
        c.save(); c.translate(x - r, y - r);
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { c.fillStyle = (i + j) % 2 ? '#0b1020' : '#f8fafc'; c.fillRect(i * s, j * s, s, s); }
        c.lineWidth = 1.2; c.strokeStyle = INK; c.strokeRect(0, 0, r * 2, r * 2);
        c.restore();
    };
    kit.warn = function (c, x, y, r, col) {
        poly(c, [x, y - r, x + r * 1.05, y + r * 0.85, x - r * 1.05, y + r * 0.85]);
        c.fillStyle = col; c.fill(); c.lineWidth = Math.max(1.5, r * 0.18); c.strokeStyle = INK; c.lineJoin = 'round'; c.stroke();
        c.fillStyle = INK; c.fillRect(x - r * 0.1, y - r * 0.4, r * 0.2, r * 0.7);
        c.beginPath(); c.arc(x, y + r * 0.55, r * 0.12, 0, TAU); c.fill();
    };
    /* Arrow pointing along `angle` (0 = up on screen). */
    kit.arrow = function (c, x, y, r, angle, col) {
        c.save(); c.translate(x, y); c.rotate(angle);
        poly(c, [0, -r, r * 0.8, r * 0.7, 0, r * 0.25, -r * 0.8, r * 0.7]);
        c.fillStyle = col; c.fill(); c.lineWidth = Math.max(1.5, r * 0.16); c.strokeStyle = INK; c.lineJoin = 'round'; c.stroke();
        c.restore();
    };
})();
