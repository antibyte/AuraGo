/* StarTrader screens-signal: the card of a found signal (picture, story, choices, the swinging needle and the result), and the
   window, icon, portrait and counting helpers it shares with the crew, dice and legends screens (ST.screensLife). */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    ST.screens = ST.screens || {};

    // ==== shared helpers of the four windows (ST.screensLife) =========================================================

    // Line icons on a 24 x 24 grid, drawn with round strokes like the icons of the flight bar.
    const PATHS = {
        cr: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M15 9.3c-.8-1.5-5.8-1.7-5.8.7 0 2.7 5.8 1.4 5.8 4.2 0 2.5-5.3 2.3-6.1.5 M12 6.3v11.4',
        fuel: 'M12 3.2c3.7 4.8 6.2 7.9 6.2 11.1a6.2 6.2 0 0 1-12.4 0C5.8 11.1 8.3 8 12 3.2z M9.2 14.6a2.9 2.9 0 0 0 2.7 2.8',
        hull: 'M12 3l7.5 2.6v5.6c0 4.9-3.2 8.1-7.5 9.8-4.3-1.7-7.5-4.9-7.5-9.8V5.6z M12 7.5v9 M8.5 11.5h7',
        rep: 'M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.6 9.7l5.8-.8z',
        clan: 'M12 3.5a7.5 7.5 0 0 0-4.5 13.4V20h9v-3.1A7.5 7.5 0 0 0 12 3.5z M9 11.4v.4 M15 11.4v.4 M10.5 20v-2.2 M13.5 20v-2.2',
        heat: 'M6 18v-5a6 6 0 0 1 12 0v5 M3.8 20.5h16.4 M12 2.8v1.7 M4.3 6.2l1.3 1.2 M19.7 6.2l-1.3 1.2',
        days: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z M12 7.3V12l3.3 2.1',
        goods: 'M4 8l8-4 8 4v8.5l-8 4-8-4z M4 8l8 4 8-4 M12 12v8.5',
        tip: 'M4 17l5-6 4 3.5L20 6.5 M15 6.5h5v5',
        lead: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z M15.3 15.3L20.5 20.5',
        crew: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M4.5 20.5c.6-4.2 3.6-6.2 7.5-6.2s6.9 2 7.5 6.2',
        rocks: 'M7 5l6-1.5 6 4 1 6.5-5 5.5-7 .5-4.5-5.5z M9 10l4 2 1.5 4.5 M13 12l4-2',
        fight: 'M12 5.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z M12 2.5v5 M12 16.5v5 M2.5 12h5 M16.5 12h5',
        check: 'M4.5 12.8l5 5L19.5 7',
        cross: 'M6.5 6.5l11 11 M17.5 6.5l-11 11',
        lock: 'M6 11h12v9H6z M8.5 11V8a3.5 3.5 0 0 1 7 0v3 M12 14.5v2',
        dice: 'M5 5h14v14H5z M9 9v.1 M15 15v.1 M15 9v.1 M9 15v.1',
        poster: 'M6 3.5h12v17H6z M9 7h6 M9.5 17.5h5 M12 9.8a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
        map: 'M4 6.5l5-2 6 2 5-2v13l-5 2-6-2-5 2z M9 4.5v13 M15 6.5v13',
        gift: 'M4.5 9h15v4h-15z M6 13h12v7.5H6z M12 9v11.5 M12 9C9 9 7 7.5 8 5.5S12 6 12 9z M12 9c3 0 5-1.5 4-3.5S12 6 12 9z',
        ship: 'M12 3c2.5 3 3.5 6 3.5 9.5L20 17v2.5l-5.5-1.5h-5L4 19.5V17l4.5-4.5C8.5 9 9.5 6 12 3z'
    };
    const KIND_ICON = { pods: 'goods', none: 'check', wake: 'heat' };
    const INKS = { good: '#9fe08c', bad: '#ff9d88', warn: '#ffd166', ink: '#f3e7c9', dim: '#b6a888', dark: '#1b1626', amber: '#ffc861' };

    function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

    function nowMs() { return root.performance && typeof root.performance.now === 'function' ? root.performance.now() : Date.now(); }

    function safe(fn, fallback) {
        try {
            const v = fn();
            return v === undefined ? fallback : v;
        } catch (e) {
            return fallback;
        }
    }

    // A number keeps its unit: "25 %" and "300 cr" never break over two lines.
    function tight(text) { return String(text).replace(/(\d) (?=(%|cr|t|T)(\W|$))/g, '$1' + String.fromCharCode(160)); }

    function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

    function glyph(ctx, name, px, ink, cls) {
        const c = ctx.el('canvas', { className: ['stt-glyph', cls || null], attrs: { 'aria-hidden': 'true' }, style: { width: px + 'px', height: px + 'px' } });
        const size = Math.round(px * 2);
        c.width = size;
        c.height = size;
        const g = c.getContext ? c.getContext('2d') : null;
        if (!g || typeof root.Path2D !== 'function') return c;
        g.scale(size / 24, size / 24);
        g.strokeStyle = INKS[ink] || INKS.ink;
        g.lineWidth = px < 18 ? 2.3 : 1.9;
        g.lineCap = 'round';
        g.lineJoin = 'round';
        g.stroke(new root.Path2D(PATHS[name] || PATHS.check));
        return c;
    }

    // One effect of the core as a chip: icon and text. The chip keeps its text node for the counting.
    function chip(ctx, c, big) {
        const px = big ? 26 : 16;
        const tone = c.kind === 'fight' || c.kind === 'wake' ? 'alert' : (c.kind === 'none' ? 'calm' : (c.good ? 'good' : 'bad'));
        const ink = tone === 'good' ? 'good' : (tone === 'calm' ? 'dim' : 'bad');
        const icon = c.commodity && ctx.kit.goodsIcon ? ctx.kit.goodsIcon(c.commodity, big ? 34 : 20) : glyph(ctx, KIND_ICON[c.kind] || c.kind, px, ink);
        const label = ctx.el('span', { className: 'stt-fx__text', text: ctx.text(c.text) });
        const node = ctx.el('span', { className: ['stt-fx', big ? 'stt-fx--big' : null], data: { kind: c.kind, tone: tone } }, [icon, label]);
        return { root: node, label: label, ref: c.text };
    }

    // The same sentence with its amounts scaled: { cr }, { num } and plain numbers count, everything else stays.
    function scaled(ref, f) {
        if (!ref || typeof ref !== 'object' || !ref.params || f >= 1) return ref;
        const params = {};
        Object.keys(ref.params).forEach(function (k) {
            const v = ref.params[k];
            if (typeof v === 'number') params[k] = Number.isInteger(v) ? Math.round(v * f) : v * f;
            else if (v && typeof v === 'object' && typeof v.cr === 'number') params[k] = { cr: Math.round(v.cr * f) };
            else if (v && typeof v === 'object' && typeof v.num === 'number') params[k] = { num: v.num * f, digits: v.digits };
            else params[k] = v;
        });
        return { key: ref.key, params: params };
    }

    // Timers of one screen: every one of them ends with stop() (called by hide) or with the signal of the screen.
    function timers(signal) {
        const ids = new Set();
        const frames = new Set();
        function stop() {
            ids.forEach(function (id) { root.clearTimeout(id); });
            ids.clear();
            frames.forEach(function (f) { if (f.id && root.cancelAnimationFrame) root.cancelAnimationFrame(f.id); });
            frames.clear();
        }
        function later(ms, fn) {
            const id = root.setTimeout(function () { ids.delete(id); fn(); }, ms);
            ids.add(id);
            return id;
        }
        // fn(share 0..1) every frame for ms milliseconds, then done()
        function run(ms, fn, done) {
            const f = { id: 0 };
            const t0 = nowMs();
            function step() {
                const k = clamp((nowMs() - t0) / ms, 0, 1);
                fn(k);
                if (k < 1) {
                    f.id = root.requestAnimationFrame(step);
                    return;
                }
                frames.delete(f);
                if (done) done();
            }
            frames.add(f);
            f.id = root.requestAnimationFrame(step);
            return function () {
                if (f.id) root.cancelAnimationFrame(f.id);
                frames.delete(f);
            };
        }
        if (signal) signal.addEventListener('abort', stop, { once: true });
        return { later: later, run: run, stop: stop };
    }

    // Counts the amounts of a sentence from zero to their value.
    function countIn(ctx, clock, node, ref, ms) {
        if (!(ms > 0)) {
            node.textContent = ctx.text(ref);
            return;
        }
        node.textContent = ctx.text(scaled(ref, 0));
        clock.run(ms, function (k) { node.textContent = ctx.text(scaled(ref, 1 - Math.pow(1 - k, 3))); }, function () { node.textContent = ctx.text(ref); });
    }

    // Coins that jump out of the table (y0: the height of their start as a share of the canvas). canvas: ST.screensG.canvas.
    function coins(clock, canvas, y0) {
        const g = canvas.c2d;
        if (!g) return;
        const w = canvas.w, h = canvas.h;
        const list = [];
        for (let i = 0; i < 34; i++) {
            list.push({ x: w / 2 + (Math.random() - 0.5) * w * 0.3, y: h * y0, vx: (Math.random() - 0.5) * w * 0.9, vy: -h * (0.9 + Math.random() * 0.75), r: 8 + Math.random() * 8, a: Math.random() * 6, s: 6 + Math.random() * 9 });
        }
        clock.run(1700, function (k) {
            const s = k * 1.7;
            g.clearRect(0, 0, w, h);
            g.globalAlpha = k > 0.8 ? (1 - k) * 5 : 1;
            list.forEach(function (c) {
                const f = Math.cos(c.a + c.s * s);
                const disc = function (r) {
                    g.beginPath();
                    g.ellipse(c.x + c.vx * s, c.y + c.vy * s + h * 1.35 * s * s, r, Math.max(1.4, r * Math.abs(f)), 0.4, 0, Math.PI * 2);
                };
                g.fillStyle = f > 0 ? '#ffc861' : '#c9782a';
                disc(c.r);
                g.fill();
                if (Math.abs(f) < 0.35) return;
                g.strokeStyle = f > 0 ? '#fff0c4' : '#8a4a18';
                g.lineWidth = 1.4;
                disc(c.r * 0.66);
                g.stroke();
            });
            g.globalAlpha = 1;
        }, function () { g.clearRect(0, 0, w, h); });
    }

    function inside(node, box) { return !!(node && box && box.contains(node)); }

    function focus(node) {
        try {
            if (node) node.focus({ preventScroll: true });
        } catch (e) {
            // focus is a convenience only
        }
    }

    // A modal window over the game: scrim, frame with the three-colour band, focus kept inside and given back at the end.
    // o: { name, labelKey, children, onKey(ev) -> bool, onEscape(), locked() -> bool }
    function shell(ctx, o) {
        const ac = ST.screensG.scope(ctx);
        const el = ctx.el;
        const clock = timers(ac.signal);
        let before = null;
        const win = el('div', { className: 'stt-life__win' }, o.children);
        const rootEl = el('section', {
            className: ['stt-screen', 'stt-g', 'stt-life', 'stt-life--' + o.name],
            attrs: { role: 'dialog', 'aria-modal': 'true', tabindex: '-1', 'aria-label': o.labelKey ? ctx.t(o.labelKey) : null }
        }, [el('div', { className: 'stt-life__scrim', attrs: { 'aria-hidden': 'true' } }), win]);

        function stops() {
            return Array.prototype.slice.call(rootEl.querySelectorAll('button')).filter(function (n) {
                return !n.disabled && !n.hidden && n.tabIndex !== -1 && (n.offsetParent !== null || n.offsetParent === undefined);
            });
        }

        function active() {
            const a = root.document ? root.document.activeElement : null;
            return inside(a, rootEl) ? a : null;
        }

        // The game keys must not reach the dock or the ship behind the window: all but the function keys end here.
        function key(ev) {
            const k = ev.key;
            if (/^F\d+$/.test(k)) return false;
            if (k === 'Tab') {
                const f = stops();
                const at = active();
                if (!f.length) return true;
                const i = f.indexOf(at);
                f[(i < 0 ? (ev.shiftKey ? f.length - 1 : 0) : i + (ev.shiftKey ? -1 : 1) + f.length) % f.length].focus();
                return true;
            }
            if (o.onKey && o.onKey(ev)) return true;
            if (k === 'Enter' || k === ' ') {
                const at = active();
                if (!ev.repeat && at && at !== rootEl && typeof at.click === 'function') at.click();
                return true;
            }
            if (k === 'Escape') {
                if (o.onEscape) o.onEscape();
                else ctx.actions.closeOverlay();
                return true;
            }
            return true;
        }

        // Arrow keys walk through a list of buttons; cols is the number in one row.
        function walk(ev, list, cols) {
            const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols || 1, ArrowUp: -(cols || 1) }[ev.key];
            if (!step || !list.length) return false;
            const at = list.indexOf(active());
            const n = list.length;
            let to = at < 0 ? 0 : at + step;
            if (to < 0 || to >= n) to = Math.abs(step) === 1 ? (to + n) % n : at;
            focus(list[to]);
            return true;
        }

        function remember() {
            const a = root.document ? root.document.activeElement : null;
            before = a && !inside(a, rootEl) ? a : null;
        }

        function restore() {
            const a = before;
            before = null;
            if (a && a.isConnected) focus(a);
            else {
                // the button that opened the window was drawn again meanwhile: its successor carries the same mark
                const host = rootEl.closest ? rootEl.closest('.stt-app') : null;
                const next = host ? host.querySelector('[data-entry="' + o.name + '"]') : null;
                if (next) focus(next);
            }
        }

        return {
            root: rootEl, win: win, signal: ac.signal, clock: clock, key: key, walk: walk, active: active, remember: remember, restore: restore,
            dispose: function () { clock.stop(); ac.abort(); }
        };
    }

    // Portraits of one screen: made on every redraw, released together.
    function faces(ctx) {
        const list = [];
        return {
            add: function (char, px, framing, mood, label) {
                const p = ctx.portraits.create({ charId: char, size: px, framing: framing || 'head', mood: mood || 0, label: label || '', reducedMotion: function () { return !ST.screensG.motion(ctx); } });
                list.push(p);
                return p;
            },
            clear: function () {
                list.splice(0).forEach(function (p) { safe(function () { p.dispose(); }); });
            }
        };
    }

    // A picture of the art folder as an img that appears once its url is known.
    function picture(ctx, cls, signal) {
        const img = ctx.el('img', { className: cls, attrs: { alt: '', decoding: 'async', draggable: 'false' } });
        let want = '';
        img.hidden = true;
        function apply() {
            const url = want ? safe(function () { return ctx.art.url(want); }, null) : null;
            if (!url || img.dataset.art === want) return;
            img.dataset.art = want;
            img.hidden = false;
            img.src = url;
        }
        const off = ctx.art && ctx.art.onChange ? ctx.art.onChange(apply) : null;
        if (typeof off === 'function') signal.addEventListener('abort', off, { once: true });
        return {
            el: img,
            set: function (id) {
                if (id !== want) img.hidden = true;
                want = id;
                img.dataset.art = img.hidden ? '' : img.dataset.art;
                apply();
            }
        };
    }

    // The part of a sentence that carries the promised number, for its bold print: [before, number, after] or null.
    function splitNumber(s) {
        const m = /([+\u2212-]?\d[\d.,\u00a0\u202f]*(?:\s?%|\s?t\b)?)/.exec(s);
        return m ? [s.slice(0, m.index), m[1], s.slice(m.index + m[1].length)] : null;
    }

    function strongNumber(ctx, cls, s) {
        const p = splitNumber(s);
        return ctx.el('span', { className: cls }, p ? [p[0], ctx.el('strong', { className: 'stt-figure', text: p[1] }), p[2]] : s);
    }

    ST.screensLife = {
        INKS: INKS, glyph: glyph, chip: chip, scaled: scaled, timers: timers, countIn: countIn, shell: shell, faces: faces, picture: picture,
        focus: focus, clear: clear, safe: safe, clamp: clamp, strongNumber: strongNumber, tight: tight, nowMs: nowMs, coins: coins
    };

    // ==== the card of a signal ========================================================================================

    // The height of each picture that has to stay in sight when the wide card cuts it (percent from the top).
    const FOCUS = {
        whale: 12, lifepod: 34, oldprobe: 16, greenhouse: 26, cache: 52, race: 50, flare: 40, ghostship: 24, comet: 46, artvault: 48,
        monolith: 46, stowaway: 66, engine: 48, crystalsong: 46, distress: 46, convoy: 46, derelict: 46, plague: 16, police: 44, festival: 26, lair: 44
    };
    const LOCK_MS = 450;
    const SWING_MS = 1500;
    const HOLD_MS = 520;
    const BEAT_MS = 360;
    const CHIP_GAP_MS = 240;
    const CHIP_COUNT_MS = 620;
    const METER_W = 300;
    const METER_H = 168;
    const A0 = Math.PI * 1.16;
    const A1 = Math.PI * 1.84;

    // Where the needle stands at the share k of its swing: wide at first, calmer and calmer, and at rest exactly on its place.
    function needleAt(k, end) {
        if (k >= 1) return end;
        const calm = Math.pow(1 - k, 1.6);
        return clamp(end + Math.sin(k * 15 + 1.2) * 0.62 * calm, 0.02, 0.98);
    }

    // The place of rest: inside the green share after a success, inside the red one after a failure, never on the border.
    function needleEnd(p, ok, r) {
        const lo = ok ? 0 : p;
        const hi = ok ? p : 1;
        const edge = Math.min(0.04, (hi - lo) * 0.25);
        return clamp(lo + edge + (hi - lo - 2 * edge) * r, 0.02, 0.98);
    }

    // Small half dial of a choice: the green share is the chance.
    function paintDial(g, w, h, p) {
        const cx = w / 2;
        const cy = h - 5;
        const r = Math.min(w / 2 - 4, h - 9);
        g.clearRect(0, 0, w, h);
        g.lineCap = 'butt';
        g.lineWidth = 7;
        g.strokeStyle = '#c23c2c';
        g.beginPath();
        g.arc(cx, cy, r, Math.PI, Math.PI * 2);
        g.stroke();
        g.strokeStyle = '#7cc46a';
        g.beginPath();
        g.arc(cx, cy, r, Math.PI, Math.PI * (1 + p));
        g.stroke();
        const a = Math.PI * (1 + p);
        if (p < 1) {
            g.strokeStyle = '#0c1430';
            g.lineWidth = 2;
            g.beginPath();
            g.moveTo(cx + Math.cos(a) * (r - 4), cy + Math.sin(a) * (r - 4));
            g.lineTo(cx + Math.cos(a) * (r + 4), cy + Math.sin(a) * (r + 4));
            g.stroke();
        }
        g.strokeStyle = '#efe2c2';
        g.lineCap = 'round';
        g.lineWidth = 2.4;
        const n = Math.PI * (1 + p / 2);
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(cx + Math.cos(n) * (r - 7), cy + Math.sin(n) * (r - 7));
        g.stroke();
        g.fillStyle = '#efe2c2';
        g.beginPath();
        g.arc(cx, cy, 3.4, 0, Math.PI * 2);
        g.fill();
    }

    // The big instrument over the picture: a cream dial face, the green and the red share, and the needle.
    function paintMeter(g, w, h, p, at) {
        const cx = w / 2;
        const cy = h * 1.18;
        const r = h * 0.9;
        g.clearRect(0, 0, w, h);
        const face = g.createLinearGradient(0, 0, 0, h);
        face.addColorStop(0, '#f6ecd2');
        face.addColorStop(1, '#d9c79c');
        g.fillStyle = face;
        g.fillRect(0, 0, w, h);
        const mid = A0 + (A1 - A0) * p;
        g.lineCap = 'butt';
        g.lineWidth = 17;
        g.strokeStyle = '#b93526';
        g.beginPath();
        g.arc(cx, cy, r, mid, A1);
        g.stroke();
        g.strokeStyle = '#4f9a52';
        g.beginPath();
        g.arc(cx, cy, r, A0, mid);
        g.stroke();
        g.strokeStyle = '#1b1626';
        for (let i = 0; i <= 20; i++) {
            const a = A0 + (A1 - A0) * i / 20;
            const long = i % 5 === 0;
            g.lineWidth = long ? 2.6 : 1.3;
            g.beginPath();
            g.moveTo(cx + Math.cos(a) * (r - 13), cy + Math.sin(a) * (r - 13));
            g.lineTo(cx + Math.cos(a) * (r - (long ? 27 : 21)), cy + Math.sin(a) * (r - (long ? 27 : 21)));
            g.stroke();
        }
        const n = A0 + (A1 - A0) * at;
        const line = function (dx, dy, ink, wide) {
            g.strokeStyle = ink;
            g.lineCap = 'round';
            g.lineWidth = wide;
            g.beginPath();
            g.moveTo(cx + Math.cos(n) * r * 0.2 + dx, cy + Math.sin(n) * r * 0.2 + dy);
            g.lineTo(cx + Math.cos(n) * (r + 5) + dx, cy + Math.sin(n) * (r + 5) + dy);
            g.stroke();
        };
        line(3, 4, 'rgba(27,22,38,.28)', 4.5);
        line(0, 0, '#1b1626', 3.4);
        g.fillStyle = '#1b1626';
        g.beginPath();
        g.arc(cx, h + 6, 30, 0, Math.PI * 2);
        g.fill();
        const shine = g.createLinearGradient(0, 0, w * 0.7, h);
        shine.addColorStop(0, 'rgba(255,255,255,.5)');
        shine.addColorStop(0.42, 'rgba(255,255,255,.08)');
        shine.addColorStop(0.43, 'rgba(255,255,255,0)');
        g.fillStyle = shine;
        g.fillRect(0, 0, w, h);
    }

    function create(ctx) {
        const G = ST.screensG;
        const el = ctx.el;
        const t = ctx.t;
        const st = { shown: false, world: null, sim: null, view: null, phase: 'ask', lockUntil: 0, dirty: false, skip: null, sig: '' };

        const eyebrow = el('p', { className: 'stt-sig__eyebrow' });
        const title = el('h2', { className: 'stt-sig__title' });
        const story = el('p', { className: 'stt-sig__story' });
        const choices = el('div', { className: 'stt-sig__choices', attrs: { role: 'group', 'aria-label': t('startrader.signal.ui.choose') } });
        const outcome = el('p', { className: 'stt-sig__outcome' });
        const picked = el('p', { className: 'stt-sig__picked' });
        const after = el('p', { className: 'stt-sig__story' });
        const effects = el('div', { className: 'stt-sig__effects' });
        const nextBtn = ctx.kit.button({ labelKey: 'startrader.signal.ui.next', kind: 'primary', size: 'lg', onClick: function () { leave(); } });
        const askBox = el('div', { className: 'stt-sig__ask' }, [
            el('div', { className: 'stt-sig__tale' }, [el('div', { className: 'stt-sig__name' }, [eyebrow, title]), story]), choices
        ]);
        const doneBox = el('div', { className: 'stt-sig__done', attrs: { 'aria-live': 'polite' } }, [
            el('div', { className: 'stt-sig__tale' }, [el('div', { className: 'stt-sig__name' }, [picked, outcome]), after]),
            el('div', { className: 'stt-sig__foot' }, [effects, nextBtn])
        ]);
        const meter = G.canvas(ctx, METER_W, METER_H, 'stt-sig__meter-face');
        const meterBox = el('div', { className: 'stt-sig__meter', attrs: { 'aria-hidden': 'true' } }, [meter.el]);
        const foe = el('div', { className: 'stt-sig__foe' });
        const flash = el('div', { className: 'stt-sig__flash', attrs: { 'aria-hidden': 'true' } });

        const sh = ST.screensLife.shell(ctx, {
            name: 'signal',
            children: null,
            onKey: onKey,
            onEscape: function () {
                if (st.phase === 'done') leave();
                else if (st.phase === 'roll') skip();
                else nudge();
            }
        });
        const pic = picture(ctx, 'stt-sig__img', sh.signal);
        const stage = el('div', { className: 'stt-sig__stage', attrs: { 'aria-hidden': 'true' }, on: { click: function () { skip(); } }, signal: sh.signal }, [pic.el, el('div', { className: 'stt-sig__shade' }), flash, foe, meterBox]);
        sh.win.appendChild(stage);
        sh.win.appendChild(el('div', { className: 'stt-sig__body stt-scroll' }, [askBox, doneBox]));
        const people = faces(ctx);
        const rootEl = sh.root;
        doneBox.hidden = true;
        meterBox.hidden = true;

        function moves() { return G.motion(ctx); }

        function systemName() {
            const s = safe(function () { return ST.world.system(st.world); }, null);
            return s ? s.name : '';
        }

        // ---- the question ----

        function memberOf(role) {
            return safe(function () { return ST.crew.list(st.world).find(function (m) { return m.role === role; }); }, null) || null;
        }

        function choiceCard(c, i) {
            const member = c.role ? memberOf(c.role) : null;
            const dial = G.canvas(ctx, 58, 34, 'stt-sig__dial');
            if (dial.c2d) paintDial(dial.c2d, 58, 34, c.odds.p);
            const odds = tight(ctx.text({ key: c.odds.key, params: c.odds.params }));
            const costs = c.costs.map(function (x) { return chip(ctx, x, false); });
            const helper = c.role ? (member ? ctx.fill('startrader.signal.ui.helper', { name: member.name }) : ctx.text(c.roleText)) : '';
            // the hideout has no odds: what follows is a fight, and the ship decides it
            const lair = st.view.id === 'lair' ? { icon: { attack: 'fight', retreat: 'check', sneak: 'crew' }[c.id], text: t('startrader.signal.ui.lair_' + c.id) } : null;
            const spoken = [ctx.text(c.label), helper, member ? ctx.text(c.roleText) : '', costs.length ? costs.map(function (x) { return x.label.textContent; }).join(', ') : t('startrader.signal.ui.free'), lair ? lair.text : odds, c.reason ? ctx.text(c.reason) : '']
                .filter(Boolean).join('. ');
            const b = el('button', {
                className: ['stt-option', c.role ? 'stt-option--crew' : null, c.enabled ? null : 'stt-is-disabled'],
                attrs: { type: 'button', 'aria-label': spoken, 'aria-disabled': c.enabled ? null : 'true', 'aria-keyshortcuts': String(i + 1) },
                data: { choice: c.id }, style: { '--stt-i': i },
                on: { click: function () { choose(c); } }, signal: sh.signal
            }, [
                el('span', { className: 'stt-option__head' }, [
                    el('span', { className: 'stt-choice__key', text: String(i + 1) }),
                    el('span', { className: 'stt-option__label', text: ctx.text(c.label) })
                ]),
                el('span', { className: 'stt-option__mid' }, [
                    member ? el('span', { className: 'stt-option__face' }, [people.add(member.char, 44, 'head').root]) : null,
                    el('span', { className: 'stt-option__costs' }, [
                        helper ? el('span', { className: 'stt-option__helper', text: helper }) : null,
                        costs.length ? costs.map(function (x) { return x.root; }) : el('span', { className: 'stt-option__free', text: t('startrader.signal.ui.free') })
                    ])
                ]),
                c.reason
                    ? el('span', { className: 'stt-option__odds stt-option__why' }, [glyph(ctx, 'lock', 22, 'bad'), el('span', { text: ctx.text(c.reason) })])
                    : el('span', { className: 'stt-option__odds', data: { word: c.odds.word } }, lair ? [glyph(ctx, lair.icon, 24, c.id === 'attack' ? 'bad' : 'good'), el('span', { text: lair.text })] : [dial.el, el('span', { text: odds })])
            ]);
            return b;
        }

        function signature(v) { return v.choices.map(function (c) { return c.id + (c.enabled ? 1 : 0); }).join(); }

        function renderChoices() {
            people.clear();
            clear(choices);
            st.sig = signature(st.view);
            choices.dataset.n = String(st.view.choices.length);
            st.view.choices.forEach(function (c, i) { choices.appendChild(choiceCard(c, i)); });
        }

        function renderFoe() {
            clear(foe);
            const v = st.view;
            const p = v.legend ? safe(function () { return ST.legends.posters(st.world).find(function (x) { return x.id === v.legend; }); }, null) : null;
            foe.hidden = !p;
            if (!p) return;
            const face = people.add(p.portrait, 330, 'bust', 'annoyed', ctx.text(p.name));
            foe.appendChild(face.root);
            foe.appendChild(el('div', { className: 'stt-sig__plate' }, [
                el('strong', { text: ctx.text(p.name) }), el('span', { text: ctx.text(p.title) }),
                el('span', { className: 'stt-sig__price', text: ctx.fill('startrader.signal.ui.bounty', { cr: { cr: p.bounty } }) }),
                p.threat ? el('span', { className: 'stt-sig__threat', data: { threat: p.threat.id }, text: ctx.text(p.threat.text) }) : null
            ]));
        }

        function renderAsk() {
            const v = st.view;
            const lair = v.id === 'lair';
            rootEl.dataset.tone = lair ? 'lair' : v.tone;
            rootEl.dataset.signal = v.id;
            eyebrow.textContent = ctx.fill(lair ? 'startrader.signal.ui.lair' : 'startrader.signal.ui.at', { system: systemName() });
            title.textContent = ctx.text(v.title);
            story.textContent = ctx.text(v.text);
            rootEl.setAttribute('aria-label', title.textContent);
            pic.set('event-' + v.art);
            pic.el.style.objectPosition = '50% ' + (FOCUS[v.art] || 45) + '%';
            renderChoices();
            renderFoe();
        }

        // ---- the choice ----

        function phase(name) {
            st.phase = name;
            rootEl.dataset.phase = name;
        }

        function nudge() {
            if (!moves()) return;
            choices.classList.remove('stt-is-nudged');
            void choices.offsetWidth;
            choices.classList.add('stt-is-nudged');
        }

        function choose(c) {
            if (!st.shown || st.phase !== 'ask' || nowMs() < st.lockUntil) return;
            if (!c.enabled) {
                G.play(ctx, 'error');
                nudge();
                return;
            }
            G.play(ctx, 'click');
            const r = safe(function () { return ST.signals.choose(st.sim, st.world, c.id); }, null);
            if (!r || !r.ok) {
                G.toast(ctx, G.reasonText(ctx, r ? r.reason : null), 'warn');
                st.view = ST.signals.view(st.sim, st.world) || st.view;
                renderChoices();
                return;
            }
            st.dirty = true;
            phase('roll');
            Array.prototype.forEach.call(choices.children, function (b) {
                b.classList.toggle('stt-is-picked', b.dataset.choice === c.id);
                b.setAttribute('aria-disabled', 'true');
            });
            const ok = r.result.ok;
            if (!moves()) {
                finish(false);
                return;
            }
            st.skip = function () { sh.clock.stop(); finish(true); };
            if (c.odds.p >= 1) {
                sh.clock.later(BEAT_MS, function () { finish(true); });
                return;
            }
            const end = needleEnd(c.odds.p, ok, Math.random());
            let tick = -1;
            meterBox.hidden = false;
            meterBox.dataset.end = '';
            sh.clock.run(SWING_MS, function (k) {
                const at = needleAt(k, end);
                const step = Math.floor(at * 12);
                if (step !== tick && tick >= 0) G.play(ctx, 'hover');
                tick = step;
                if (meter.c2d) paintMeter(meter.c2d, METER_W, METER_H, c.odds.p, at);
            }, function () {
                meterBox.dataset.end = ok ? 'good' : 'bad';
                sh.clock.later(HOLD_MS, function () { finish(true); });
            });
        }

        function skip() {
            const fn = st.phase === 'roll' ? st.skip : null;
            if (fn) fn();
        }

        function told() {
            if (!st.dirty) return;
            st.dirty = false;
            ctx.actions.changed('signal');
        }

        // ---- the result ----

        function finish(animated) {
            st.skip = null;
            if (!st.shown) return;
            const v = ST.signals.view(st.sim, st.world);
            if (!v || !v.result) {
                ctx.actions.closeOverlay();
                return;
            }
            st.view = v;
            renderDone(animated);
            G.play(ctx, v.result.ok ? 'signal_good' : 'signal_bad');
            told();
        }

        function renderDone(animated) {
            const v = st.view;
            const r = v.result;
            const c = v.choices.find(function (x) { return x.id === r.choice; });
            const sure = !c || c.odds.p >= 1;
            phase('done');
            rootEl.dataset.result = r.ok ? 'good' : 'bad';
            meterBox.hidden = true;
            askBox.hidden = true;
            doneBox.hidden = false;
            picked.textContent = c ? ctx.text(c.label) : '';
            outcome.textContent = t(sure ? 'startrader.signal.ui.done' : (r.ok ? 'startrader.signal.ui.good' : 'startrader.signal.ui.bad'));
            after.textContent = ctx.text(r.text);
            clear(effects);
            r.chips.forEach(function (x, i) {
                const n = chip(ctx, x, true);
                effects.appendChild(n.root);
                if (!animated) return;
                n.root.classList.add('stt-is-waiting');
                sh.clock.later(320 + i * CHIP_GAP_MS, function () {
                    n.root.classList.remove('stt-is-waiting');
                    n.root.classList.add('stt-is-in');
                    countIn(ctx, sh.clock, n.label, n.ref, CHIP_COUNT_MS);
                });
            });
            st.lockUntil = nowMs() + LOCK_MS;
            focus(nextBtn);
        }

        function leave() {
            if (st.phase !== 'done' || nowMs() < st.lockUntil) return;
            ctx.actions.closeOverlay();
        }

        // ---- keys ----

        function onKey(ev) {
            const k = ev.key;
            if (ev.repeat && k !== 'Tab') return true;
            if (st.phase === 'roll') {
                if (k === 'Enter' || k === ' ') skip();
                return k !== 'Escape';
            }
            if (st.phase !== 'ask') return false;
            const list = Array.prototype.slice.call(choices.children);
            if (/^[1-4]$/.test(k)) {
                const b = list[Number(k) - 1];
                if (b) {
                    focus(b);
                    b.click();
                }
                return true;
            }
            const cols = list.length > 1 && list[0].offsetTop !== list[1].offsetTop ? 1 : (list.length > 2 && list[0].offsetTop !== list[2].offsetTop ? 2 : list.length);
            return sh.walk(ev, list, cols);
        }

        // ---- screen interface ----

        function show(params) {
            const p = params || {};
            sh.remember();
            st.world = ctx.world();
            st.sim = p.sim || (ctx.sim ? ctx.sim() : null);
            st.shown = true;
            st.dirty = false;
            st.skip = null;
            if (st.sim && st.sim.signal && st.sim.signal.state === 'ready') ST.signals.open(st.sim, st.world);
            st.view = st.sim && st.world ? ST.signals.view(st.sim, st.world) : null;
            if (!st.view) throw new Error('no signal');
            doneBox.hidden = true;
            askBox.hidden = false;
            meterBox.hidden = true;
            delete rootEl.dataset.result;
            choices.classList.remove('stt-is-nudged');
            phase('ask');
            renderAsk();
            focus(rootEl);
            if (st.view.result) {
                renderDone(false);
                return;
            }
            st.lockUntil = nowMs() + LOCK_MS;
            G.play(ctx, 'signal_open');
            sh.clock.later(LOCK_MS, function () {
                if (st.phase === 'ask' && (!sh.active() || sh.active() === rootEl)) focus(choices.querySelector('button'));
            });
        }

        function hide() {
            if (!st.shown) return;
            st.shown = false;
            sh.clock.stop();
            st.skip = null;
            people.clear();
            const sim = st.sim;
            const world = st.world;
            if (sim && world && sim.signal && (sim.signal.state === 'open' || sim.signal.state === 'result')) {
                safe(function () { ST.signals.close(sim, world); });
            }
            told();
            st.sim = null;
            st.world = null;
            st.view = null;
            sh.restore();
        }

        // The numbers behind the card changed: only the open question is drawn again, and only when an answer opened or closed.
        function refresh() {
            if (!st.shown || st.phase !== 'ask') return;
            const v = ST.signals.view(st.sim, st.world);
            if (!v || signature(v) === st.sig) return;
            st.view = v;
            renderAsk();
        }

        return {
            root: rootEl, show: show, hide: hide, refresh: refresh, key: sh.key,
            dispose: function () { hide(); sh.dispose(); }
        };
    }

    ST.screens.signal = { create: create, needleAt: needleAt, needleEnd: needleEnd };
})(typeof window !== 'undefined' ? window : globalThis);
