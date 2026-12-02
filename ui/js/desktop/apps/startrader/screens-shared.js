/* StarTrader screens-shared: helpers shared by the dock screens (results, reason texts, canvases, spec bars, blueprint paint, loops). Pure at load time. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const SPEC = ['hp', 'shield', 'speed', 'accel', 'turn', 'cargo', 'range', 'fuel'];
    const ROUGH_ECONOMIES = ['frontier', 'pirate_haven'];

    // Sound ids of the screens mapped onto ST.sfx.NAMES (registry X3).
    const SFX_MAP = {
        'ui.click': 'click', 'ui.tab': 'tab', 'ui.error': 'error', 'yard.buy': 'buy', 'yard.paint': 'buy',
        'outfit.install': 'buy', 'outfit.remove': 'sell', 'outfit.repair': 'click', 'outfit.refuel': 'click',
        'mission.accept': 'mission_accept', 'admin.pay': 'buy', 'comm.open': 'hail_chime', 'comm.type': 'hover',
        'comm.choice': 'click'
    };

    let maxFor = null;
    let maxCache = null;

    function clamp(v, lo, hi) {
        const n = Number(v);
        if (!(n === n)) return lo;
        return n < lo ? lo : (n > hi ? hi : n);
    }

    function round(v, d) {
        if (ST.util && typeof ST.util.round === 'function') return ST.util.round(v, d);
        const k = Math.pow(10, d || 0);
        return Math.round(v * k) / k;
    }

    // ---- sound, toast, results ---------------------------------------------------------------------

    function sfxName(id) {
        return Object.prototype.hasOwnProperty.call(SFX_MAP, id) ? SFX_MAP[id] : id;
    }

    function play(ctx, id) {
        try {
            if (ctx && ctx.sfx && typeof ctx.sfx.play === 'function' && id) ctx.sfx.play(sfxName(id));
        } catch (e) {
            // a missing or broken sound never blocks a screen
        }
    }

    function toast(ctx, text, tone) {
        try {
            if (ctx.kit && typeof ctx.kit.toast === 'function') ctx.kit.toast(text, tone);
            else if (ctx.actions && typeof ctx.actions.toast === 'function') ctx.actions.toast(text, tone);
        } catch (e) {
            // toasts are best effort
        }
    }

    function generic(ctx) {
        return ctx.t('startrader.reason.generic');
    }

    function reasonText(ctx, reason, params) {
        if (reason === null || reason === undefined) return generic(ctx);
        if (typeof reason === 'string') {
            const key = 'startrader.reason.' + reason;
            if (ctx.t(key) === key) return generic(ctx);
            return ctx.fill(key, params || {});
        }
        if (reason && typeof reason === 'object' && typeof reason.key === 'string') {
            const s = ctx.text(reason);
            return s === reason.key ? generic(ctx) : s;
        }
        return generic(ctx);
    }

    function result(ctx, res, okKey, okParams, okSfx, tag) {
        if (res && res.ok) {
            play(ctx, okSfx);
            toast(ctx, ctx.fill(okKey, okParams || {}), 'good');
            if (ctx.actions && typeof ctx.actions.changed === 'function') ctx.actions.changed(tag);
            return true;
        }
        const r = res || {};
        let why = null;
        if (r.reason !== undefined && r.reason !== null) why = r.reason;
        else if (r.text !== undefined && r.text !== null) why = r.text;
        toast(ctx, reasonText(ctx, why, r.params), 'warn');
        play(ctx, 'ui.error');
        return false;
    }

    function confirm(ctx, titleKey, message, opts) {
        const o = opts || {};
        try {
            if (!ctx.kit || typeof ctx.kit.confirm !== 'function') return Promise.resolve(false);
            const arg = { titleKey: titleKey, message: message };
            if (o.okKey) arg.okKey = o.okKey;
            if (o.danger) arg.danger = true;
            return Promise.resolve(ctx.kit.confirm(arg)).then(function (v) { return !!v; }, function () { return false; });
        } catch (e) {
            return Promise.resolve(false);
        }
    }

    // ---- canvases ----------------------------------------------------------------------------------

    // readBack: true for a canvas whose pixels are read with getImageData; it is kept in main memory (willReadFrequently).
    function canvas(ctx, cssW, cssH, cls, readBack) {
        const el = ctx.el('canvas', { className: cls || '' });
        const out = { el: el, c2d: el.getContext ? (readBack ? el.getContext('2d', { willReadFrequently: true }) : el.getContext('2d')) : null, w: 0, h: 0, pw: 0, ph: 0, dpr: 1, resize: null };
        out.resize = function (cw, ch) {
            const dpr = Math.min(2, root.devicePixelRatio || 1);
            out.dpr = dpr;
            out.w = Math.max(1, Math.round(cw));
            out.h = Math.max(1, Math.round(ch));
            out.pw = Math.max(1, Math.round(out.w * dpr));
            out.ph = Math.max(1, Math.round(out.h * dpr));
            el.width = out.pw;
            el.height = out.ph;
            if (out.c2d) out.c2d.setTransform(dpr, 0, 0, dpr, 0, 0);
        };
        out.resize(cssW, cssH);
        return out;
    }

    function token(rootEl, name) {
        try {
            if (!rootEl || typeof root.getComputedStyle !== 'function') return '';
            return String(root.getComputedStyle(rootEl).getPropertyValue(name) || '').trim();
        } catch (e) {
            return '';
        }
    }

    function tokens(rootEl) {
        return {
            accent: token(rootEl, '--stt-g-accent'), ok: token(rootEl, '--stt-g-ok'), danger: token(rootEl, '--stt-g-danger'),
            ink: token(rootEl, '--stt-g-ink'), dim: token(rootEl, '--stt-g-ink-dim'), line: token(rootEl, '--stt-g-line'),
            bg: token(rootEl, '--stt-g-blueprint-bg'), grid: token(rootEl, '--stt-g-blueprint-grid'),
            bpInk: token(rootEl, '--stt-g-blueprint-ink'), font: token(rootEl, '--stt-g-font-head') || 'sans-serif'
        };
    }

    function drawBlueprint(c2d, w, h, tok) {
        c2d.clearRect(0, 0, w, h);
        c2d.fillStyle = tok.bg || '#000000';
        c2d.fillRect(0, 0, w, h);
        c2d.strokeStyle = tok.grid || '#ffffff';
        c2d.lineWidth = 1;
        for (let x = 0, i = 0; x <= w; x += 16, i++) {
            c2d.globalAlpha = i % 4 === 0 ? 0.55 : 0.2;
            c2d.beginPath();
            c2d.moveTo(x + 0.5, 0);
            c2d.lineTo(x + 0.5, h);
            c2d.stroke();
        }
        for (let y = 0, j = 0; y <= h; y += 16, j++) {
            c2d.globalAlpha = j % 4 === 0 ? 0.55 : 0.2;
            c2d.beginPath();
            c2d.moveTo(0, y + 0.5);
            c2d.lineTo(w, y + 0.5);
            c2d.stroke();
        }
        c2d.globalAlpha = 1;
    }

    // Draws a ship picture contained in bw x bh around (cx, cy); returns its drawn size and px-per-sprite-px.
    function shipDraw(ctx, c2d, hull, view, livery, cx, cy, bw, bh, extra) {
        const art = ctx.shipArt || ST.shipArt;
        if (!art || typeof art.draw !== 'function' || !c2d) return null;
        let inf = null;
        try {
            inf = typeof art.info === 'function' ? art.info(hull, view) : null;
        } catch (e) {
            inf = null;
        }
        const safe = function (o) {
            try {
                art.draw(c2d, hull, view, livery, cx, cy, o);
            } catch (e) {
                // the silhouette fallback belongs to ST.shipArt; a throwing painter leaves the frame empty
            }
        };
        const opts = { fit: [bw, bh] };
        if (extra) Object.keys(extra).forEach(function (k) { opts[k] = extra[k]; });
        if (!inf || !(inf.w > 0) || !(inf.h > 0)) {
            safe(opts);
            return null;
        }
        const k = Math.min(bw / inf.w, bh / inf.h);
        if (inf.mpp) opts.scale = k / inf.mpp;
        else opts.length = inf.w * k;
        safe(opts);
        return { dw: inf.w * k, dh: inf.h * k, k: k, info: inf };
    }

    // ---- catalogue helpers --------------------------------------------------------------------------

    function specMax() {
        const list = ST.hulls && ST.hulls.LIST ? ST.hulls.LIST : [];
        if (maxCache && maxFor === list) return maxCache;
        const out = {};
        SPEC.forEach(function (stat) {
            let m = 0;
            list.forEach(function (hull) {
                const v = Number(hull[stat]);
                if (v > m) m = v;
            });
            out[stat] = m;
        });
        maxFor = list;
        maxCache = out;
        return out;
    }

    function specs(stats, refStats) {
        const max = specMax();
        return SPEC.map(function (stat) {
            const value = Number(stats && stats[stat]) || 0;
            const top = max[stat];
            const frac = top > 0 ? clamp(value / top, 0, 1) : 0;
            let delta = 0;
            if (refStats) delta = value - (Number(refStats[stat]) || 0);
            let better = 0;
            if (refStats && Math.abs(delta) >= 1e-6) better = delta > 0 ? 1 : -1;
            else delta = refStats ? delta : 0;
            return { stat: stat, value: value, frac: frac, delta: delta, better: better };
        });
    }

    function repBand(v) {
        if (v <= -60) return 'hated';
        if (v <= -20) return 'hostile';
        if (v < 20) return 'neutral';
        if (v < 60) return 'friendly';
        return 'allied';
    }

    // (x, y) is the top-left corner of the square, like ST.art.draw.
    function drawEmblem(c2d, faction, x, y, size) {
        try {
            if (!faction || !ST.factions || !ST.art) return;
            const e = ST.factions.emblem(faction);
            if (!e) return;
            const tint = faction.colors ? faction.colors.a : null;
            ST.art.draw(c2d, e.sheet, e.frame, x, y, size, size, { tint: tint && ST.kitIcons && ST.kitIcons.lift ? ST.kitIcons.lift(tint) : tint });
        } catch (err) {
            // an empty frame is the fallback
        }
    }

    function drawIcon(c2d, iconRef, x, y, size) {
        try {
            if (!iconRef || !ST.art) return;
            ST.art.draw(c2d, iconRef[0], iconRef[1], x, y, size, size);
        } catch (err) {
            // an empty frame is the fallback
        }
    }

    function ageDays(world, day) {
        return Math.max(0, Math.floor((Number(world && world.day) || 0) - (Number(day) || 0)));
    }

    function fmtStat(ctx, stat, v) {
        const d = stat === 'turn' ? 2 : 0;
        return ctx.fmt.num(round(Number(v) || 0, d), d);
    }

    function deltaText(ctx, stat, delta, better) {
        if (!better) return '=';
        const n = fmtStat(ctx, stat, Math.abs(delta));
        return better > 0 ? '+' + n + ' ▲' : '−' + n + ' ▼';
    }

    // ---- lifecycle helpers ---------------------------------------------------------------------------

    // One AbortController per screen; it follows the signal of the flow.
    function scope(ctx) {
        const ac = new AbortController();
        const outer = ctx.signal;
        if (outer) {
            if (outer.aborted) ac.abort();
            else outer.addEventListener('abort', function () { ac.abort(); }, { once: true, signal: ac.signal });
        }
        return ac;
    }

    function motion(ctx) {
        try {
            if (typeof ctx.reduced === 'function' && ctx.reduced()) return false;
            if (ctx.settings && ctx.settings.reducedMotion) return false;
            if (typeof root.matchMedia === 'function' && root.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
        } catch (e) {
            return true;
        }
        return true;
    }

    function observe(target, fn, signal) {
        const RO = root.ResizeObserver;
        if (!RO || !target) return null;
        const ro = new RO(function () { fn(); });
        ro.observe(target);
        if (signal) signal.addEventListener('abort', function () { ro.disconnect(); }, { once: true });
        return ro;
    }

    // Coalesces repaint requests into one animation frame; released through the signal.
    function scheduler(fn, signal) {
        let id = 0;
        let timer = 0;
        function run() {
            id = 0;
            timer = 0;
            fn();
        }
        function request() {
            if (id || timer) return;
            if (typeof root.requestAnimationFrame === 'function') id = root.requestAnimationFrame(run);
            else timer = root.setTimeout(run, 16);
        }
        if (signal) {
            signal.addEventListener('abort', function () {
                if (id && typeof root.cancelAnimationFrame === 'function') root.cancelAnimationFrame(id);
                if (timer) root.clearTimeout(timer);
                id = 0;
                timer = 0;
            }, { once: true });
        }
        return request;
    }

    // Animation loop that runs only while the flow reports the screen active; rechecked every frame.
    function loop(ctx, fn, signal) {
        let id = 0;
        let poll = 0;
        let on = false;
        let t0 = 0;
        // a hidden or minimised window runs no loop of the screens (decision G5)
        function active() {
            if (typeof ctx.isActive === 'function' && ctx.isActive() === false) return false;
            return !ctx.actions || typeof ctx.actions.isActive !== 'function' || ctx.actions.isActive();
        }
        function frame(now) {
            id = 0;
            if (!on) return;
            if (!active()) {
                poll = root.setTimeout(function () {
                    poll = 0;
                    if (on) id = root.requestAnimationFrame(frame);
                }, 400);
                return;
            }
            if (!t0) t0 = now;
            fn((now - t0) / 1000);
            if (on) id = root.requestAnimationFrame(frame);
        }
        function stop() {
            on = false;
            if (id && typeof root.cancelAnimationFrame === 'function') root.cancelAnimationFrame(id);
            if (poll) root.clearTimeout(poll);
            id = 0;
            poll = 0;
        }
        function start() {
            if (on || typeof root.requestAnimationFrame !== 'function') return;
            on = true;
            t0 = 0;
            id = root.requestAnimationFrame(frame);
        }
        if (signal) signal.addEventListener('abort', stop, { once: true });
        return { start: start, stop: stop, running: function () { return on; } };
    }

    // ---- DOM builders -------------------------------------------------------------------------------

    function builder(ctx, signal) {
        function h(tag, props, children) {
            const p = props ? Object.assign({}, props) : {};
            if (signal && !p.signal) p.signal = signal;
            return ctx.el(tag, p, children);
        }

        // o: { label | labelKey, kind, size, title, disabled, silent, className, children, onClick }
        function btn(o) {
            const kids = o.children || null;
            const kind = o.kind || 'secondary';
            const node = h('button', {
                className: ['stt-btn', 'stt-btn--' + kind, o.size ? 'stt-btn--' + o.size : null, 'stt-g-btn', o.className || null],
                attrs: { type: 'button' },
                text: kids ? undefined : (o.labelKey ? ctx.t(o.labelKey) : (o.label || '')),
                on: {
                    click: function (ev) {
                        if (node.disabled) return;
                        if (!o.silent) play(ctx, 'ui.click');
                        if (o.onClick) o.onClick(ev);
                    }
                }
            }, kids);
            if (o.title) node.title = o.title;
            if (o.disabled) node.disabled = true;
            return node;
        }

        // o: { titleKey | title, className, children }
        function panel(o) {
            const title = h('h2', { className: 'stt-g-panel__title', text: o.titleKey ? ctx.t(o.titleKey) : (o.title || '') });
            const head = h('header', { className: 'stt-g-panel__head' }, [title]);
            const body = h('div', { className: 'stt-g-panel__body' }, o.children || null);
            const node = h('section', { className: ['stt-g-panel', o.className || null] }, [head, body]);
            return { root: node, head: head, body: body, title: title };
        }

        function icon(px, cls) {
            const c = canvas(ctx, px, px, cls || 'stt-g-icon');
            c.el.style.width = px + 'px';
            c.el.style.height = px + 'px';
            return c;
        }

        return { h: h, btn: btn, panel: panel, icon: icon };
    }

    // Full-bleed room picture behind a screen; the url follows lazy art loading.
    function backdrop(ctx, b, signal) {
        const node = b.h('div', { className: 'stt-g-backdrop' });
        let cur = null;
        function apply() {
            let u = null;
            try {
                u = cur && ctx.art && ctx.art.url ? ctx.art.url(cur) : null;
            } catch (e) {
                u = null;
            }
            node.style.backgroundImage = u ? 'url("' + u + '")' : '';
        }
        let unsub = null;
        try {
            if (ctx.art && typeof ctx.art.onChange === 'function') unsub = ctx.art.onChange(function () { apply(); });
        } catch (e) {
            unsub = null;
        }
        if (signal) signal.addEventListener('abort', function () { if (typeof unsub === 'function') unsub(); }, { once: true });
        return {
            el: node,
            set: function (id) {
                if (id === cur) return;
                cur = id;
                try {
                    if (ctx.art && ctx.art.image) ctx.art.image(id);
                } catch (e) {
                    // lazy load is best effort
                }
                apply();
            }
        };
    }

    // Eight spec bars. update(specs, { ref: Spec[]|null, texts: { stat: string }, delta: boolean })
    function specBars(ctx, b) {
        const byStat = {};
        const rows = SPEC.map(function (stat) {
            const fill = b.h('div', { className: 'stt-g-bar__fill' });
            const tick = b.h('div', { className: 'stt-g-bar__tick' });
            tick.hidden = true;
            const track = b.h('div', { className: 'stt-g-bar' }, [fill, tick]);
            const label = b.h('span', { className: 'stt-g-spec__label', text: ctx.t('startrader.stat.' + stat) });
            const val = b.h('span', { className: 'stt-g-spec__val' });
            const delta = b.h('span', { className: 'stt-g-spec__delta' });
            const row = b.h('div', { className: 'stt-g-spec', data: { stat: stat }, attrs: { title: ctx.t('startrader.statinfo.' + stat) } }, [label, track, val, delta]);
            byStat[stat] = { row: row, fill: fill, tick: tick, val: val, delta: delta };
            return row;
        });
        const node = b.h('div', { className: 'stt-g-specs' }, rows);
        function update(list, u) {
            const o = u || {};
            const ref = {};
            (o.ref || []).forEach(function (r) { ref[r.stat] = r; });
            const texts = o.texts || {};
            list.forEach(function (sp) {
                const r = byStat[sp.stat];
                if (!r) return;
                r.fill.style.width = (Math.round(clamp(sp.frac, 0, 1) * 1000) / 10) + '%';
                r.val.textContent = texts[sp.stat] !== undefined ? texts[sp.stat] : fmtStat(ctx, sp.stat, sp.value);
                if (ref[sp.stat]) {
                    r.tick.hidden = false;
                    r.tick.style.left = (Math.round(clamp(ref[sp.stat].frac, 0, 1) * 1000) / 10) + '%';
                } else {
                    r.tick.hidden = true;
                }
                const showDelta = o.delta !== false && !!o.ref;
                r.delta.textContent = showDelta ? deltaText(ctx, sp.stat, sp.delta, sp.better) : '';
                r.delta.classList.toggle('stt-up', showDelta && sp.better > 0);
                r.delta.classList.toggle('stt-down', showDelta && sp.better < 0);
            });
        }
        return { root: node, update: update };
    }

    // Staff member of the dock (portrait, name, speech bubble). say(situation) shows ST.npc.line for the situation
    // ('greet', 'buy_ship', 'cant_afford', ...); load() picks the person of the current dock again.
    function staffStrip(ctx, b, signal, role, roleKey) {
        const W = 64;
        const H = 72;
        const face = canvas(ctx, W, H, 'stt-staff__face');
        const nameEl = b.h('strong', { className: 'stt-staff__name' });
        const roleEl = b.h('span', { className: 'stt-staff__role', text: roleKey ? ctx.t(roleKey) : '' });
        const bubble = b.h('p', { className: 'stt-bubble stt-staff__speech', attrs: { 'aria-live': 'polite' } });
        const rootEl = b.h('div', { className: 'stt-staff', data: { role: role } }, [
            b.h('div', { className: 'stt-staff__portrait', attrs: { 'aria-hidden': 'true' } }, [face.el]),
            b.h('div', { className: 'stt-staff__talk' }, [b.h('div', { className: 'stt-staff__who' }, [nameEl, roleEl]), bubble])
        ]);
        let npc = null;
        let variant = 0;

        function paint() {
            if (!face.c2d) return;
            face.c2d.clearRect(0, 0, face.w, face.h);
            try {
                if (npc && ctx.portraits && typeof ctx.portraits.draw === 'function') ctx.portraits.draw(face.c2d, npc.char, 0, face.w / 2, face.h, face.h * 0.98);
            } catch (e) {
                // no portrait yet: the frame stays empty
            }
        }

        function load() {
            const world = ctx.world();
            const dock = ctx.dock();
            npc = null;
            try {
                npc = world && dock && ST.npc && typeof ST.npc.staff === 'function' ? ST.npc.staff(world.seed, dock, role) : null;
            } catch (e) {
                npc = null;
            }
            rootEl.hidden = !npc;
            nameEl.textContent = npc ? npc.name : '';
            paint();
        }

        function say(situation) {
            if (!npc) return;
            let ref = null;
            variant += 1;
            try {
                ref = ST.npc.line(npc, situation, { v: variant });
            } catch (e) {
                ref = null;
            }
            bubble.textContent = ref ? ctx.text(ref) : '';
            bubble.hidden = !bubble.textContent;
        }

        observe(face.el, function () {
            face.resize(W, H);
            paint();
        }, signal);
        try {
            if (ctx.art && typeof ctx.art.onChange === 'function') {
                const off = ctx.art.onChange(paint);
                if (signal && typeof off === 'function') signal.addEventListener('abort', off, { once: true });
            }
        } catch (e) {
            // optional
        }
        return { root: rootEl, load: load, say: say, paint: paint, npc: function () { return npc; } };
    }

    ST.screensG = {
        staffStrip: staffStrip,
        result: result,
        reasonText: reasonText,
        canvas: canvas,
        SPEC: SPEC,
        specMax: specMax,
        specs: specs,
        repBand: repBand,
        drawEmblem: drawEmblem,
        drawIcon: drawIcon,
        ageDays: ageDays,
        token: token,
        ROUGH_ECONOMIES: ROUGH_ECONOMIES,
        // additions used by the G screens
        sfxName: sfxName,
        play: play,
        toast: toast,
        confirm: confirm,
        tokens: tokens,
        drawBlueprint: drawBlueprint,
        shipDraw: shipDraw,
        fmtStat: fmtStat,
        deltaText: deltaText,
        scope: scope,
        motion: motion,
        observe: observe,
        scheduler: scheduler,
        loop: loop,
        builder: builder,
        backdrop: backdrop,
        specBars: specBars
    };
})(typeof window !== 'undefined' ? window : globalThis);
