// The pages of the information terminals: pure drawing.
// NS.terminalPages.draw(ctx2d, model, ui) draws one page on the glass and returns its hit regions
// [{id, x, y, w, h, label, pin?, on?}] in the pixels of the 1024 x 640 glass, in the order of the hidden buttons.
// The canvas may have any size with that ratio (idle pages use 512 x 320).
//   model  {page, now, data (NS.terminalData.* or the map), idle?: {time, weather}}
//   ui     {t(key, fallback, vars), locale, font, compact?, idle?, focus?, hover?, reveal? 0..1, pulse? 0..1,
//           turn? (radians of the waiting rose), probe?(box)}
// compact: for a small glass on screen (phone): the same page laid out on 640 x 400 and drawn larger.
// This file holds the drawing kit, the header, the states, the quiet page and Overview and Missions;
// sysworld-terminal-views.js holds Events, Services and the map.
(function () {
    'use strict';
    const NS = window.SysWorld = window.SysWorld || {};
    const WIDTH = 1024, HEIGHT = 640, COMPACT = 1.6;
    const PAGES = ['overview', 'missions', 'events', 'services', 'map'];
    const PAGE_NAMES = { overview: 'Overview', missions: 'Missions', events: 'Events', services: 'Services', map: 'Island' };
    // deep petrol glass, ivory type, bronze hairlines, aqua and warm accents
    const C = Object.freeze({
        top: '#10383f', bottom: '#06191f', ivory: '#f4ecda', soft: '#cfdad2', muted: '#a3c0bb', bronze: '#d3a869',
        line: 'rgba(211,168,105,.38)', faint: 'rgba(211,168,105,.17)', aqua: '#72dccf', warm: '#f2bb6a', coral: '#ff957c',
        off: '#8aa29f', well: 'rgba(3,18,23,.46)', lift: 'rgba(114,220,207,.11)',
    });
    const TONES = { ok: C.aqua, set: C.bronze, warn: C.warm, bad: C.coral, off: C.off };
    const FALLBACK_FONT = 'Inter, "Segoe UI", system-ui, sans-serif';

    function setFont(env, size, weight) { env.ctx.font = (weight || 400) + ' ' + size + 'px ' + (env.ui.font || FALLBACK_FONT); }

    // Cuts a data string (a name from the user's system) to the width; static sentences wrap instead.
    function clip(env, str, width) {
        if (env.ctx.measureText(str).width <= width) return str;
        const chars = Array.from(str);
        let lo = 0, hi = chars.length;
        while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (env.ctx.measureText(chars.slice(0, mid).join('') + '…').width <= width) lo = mid; else hi = mid - 1; }
        return chars.slice(0, lo).join('').trimEnd() + '…';
    }
    // Greedy wrap; a single word wider than the line is broken with a hyphen.
    function wrap(env, str, width) {
        const lines = [];
        let line = '';
        for (let word of String(str).split(/\s+/).filter(Boolean)) {
            const next = line ? line + ' ' + word : word;
            if (env.ctx.measureText(next).width <= width) { line = next; continue; }
            if (line) lines.push(line);
            while (env.ctx.measureText(word).width > width && word.length > 4) {
                let n = word.length - 2;
                while (n > 2 && env.ctx.measureText(word.slice(0, n) + '-').width > width) n--;
                lines.push(word.slice(0, n) + '-'); word = word.slice(n);
            }
            line = word;
        }
        if (line) lines.push(line);
        return lines;
    }
    // Text whose first line is centred on y. o: size, weight, color, align, width, lines, data (user data: may be cut),
    // min (smallest size), mid (the block is centred on y). Returns its height.
    function text(env, str, x, y, o) {
        const ctx = env.ctx, width = o.width || env.W - x, max = o.lines || 1, floor = o.min || (env.compact ? 14 : 20);
        const value = String(str ?? '');
        if (!value) return 0;
        let size = o.size, lines;
        for (;;) {
            setFont(env, size, o.weight);
            lines = max > 1 ? wrap(env, value, width) : [value];
            const fits = lines.length <= max && lines.every(l => ctx.measureText(l).width <= width) && !lines.some(l => l.endsWith('-') && !value.includes(l));
            if (fits || size <= floor) break;
            size = Math.max(floor, size - 1);
        }
        let cut = false;
        if (lines.length > max) { lines = lines.slice(0, max); lines[max - 1] += ' …'; }
        lines = lines.map(l => { const c = clip(env, l, width); if (c !== l) cut = true; return c; });
        const step = Math.round(size * 1.22), height = step * lines.length;
        let top = y - (o.mid ? (lines.length - 1) * step / 2 : 0);
        ctx.fillStyle = o.color || C.ivory;
        ctx.textAlign = o.align || 'left';
        ctx.textBaseline = 'middle';
        for (const line of lines) {
            ctx.fillText(line, x, top);
            if (env.ui.probe) {
                const w = ctx.measureText(line).width, left = o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x;
                env.ui.probe({ text: line, x: left * env.zoom, y: (top - size * .52) * env.zoom, w: w * env.zoom, h: size * 1.04 * env.zoom, size: size * env.zoom, cut, data: !!o.data });
            }
            top += step;
        }
        return height;
    }
    const measure = (env, str, size, weight) => { setFont(env, size, weight); return env.ctx.measureText(String(str)).width; };

    function line(env, x1, y1, x2, y2, color, width) {
        const ctx = env.ctx;
        ctx.strokeStyle = color || C.line; ctx.lineWidth = width || 1;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    }
    function box(env, x, y, w, h, r, fill, stroke, width) {
        const ctx = env.ctx;
        ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
        if (fill) { ctx.fillStyle = fill; ctx.fill(); }
        if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width || 1; ctx.stroke(); }
    }
    function dot(env, x, y, r, color) { const ctx = env.ctx; ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
    // A signal lamp: a lit core in a thin ring, so that state does not hang on colour alone when it is off.
    function lamp(env, x, y, tone, r = 6) {
        const ctx = env.ctx, color = TONES[tone] || C.off;
        ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, r + 4, 0, Math.PI * 2); ctx.stroke();
        if (tone !== 'off') {
            if (tone === 'ok') { ctx.globalAlpha = .12 + .14 * (env.ui.pulse || 0); dot(env, x, y, r + 8, color); ctx.globalAlpha = 1; }
            dot(env, x, y, r, color);
        }
    }

    // A tappable place. The caller draws it; hover and focus are drawn over everything at the end.
    function region(env, id, x, y, w, h, label, extra) { env.regions.push({ id, x, y, w, h, label: String(label), ...extra }); }
    function button(env, id, x, y, w, h, label, o = {}) {
        const on = !!o.on;
        box(env, x, y, w, h, Math.min(h / 2, 30), on ? C.lift : C.well, on ? C.aqua : C.line, on ? 2 : 1);
        text(env, label, x + w / 2, y + h / 2, { size: o.size || 22, weight: on ? 600 : 400, color: on ? C.ivory : C.soft, align: 'center', width: w - 16, lines: o.lines || (h >= 56 ? 2 : 1), mid: true });
        region(env, id, x, y, w, h, o.label || label, o.on === undefined ? undefined : { on });
    }

    // ---- numbers, times -------------------------------------------------------------------------------------------
    const formats = new Map();
    function fmt(env, key, make) {
        const id = (env.ui.locale || 'en') + key;
        if (!formats.has(id)) formats.set(id, make(env.ui.locale || 'en'));
        return formats.get(id);
    }
    const count = (env, v, digits = 0) => fmt(env, 'n' + digits, l => new Intl.NumberFormat(l, { maximumFractionDigits: digits })).format(v);
    const clock = (env, at) => fmt(env, 't', l => new Intl.DateTimeFormat(l, { hour: '2-digit', minute: '2-digit' })).format(at);
    const day = (env, at) => fmt(env, 'd', l => new Intl.DateTimeFormat(l, { weekday: 'long', day: 'numeric', month: 'long' })).format(at);
    const weekday = (env, at) => fmt(env, 'w', l => new Intl.DateTimeFormat(l, { weekday: 'short' })).format(at);
    const T = (env, key, fallback, vars) => env.ui.t('sysworld.terminal.' + key, fallback, vars);
    function size(env, bytes) {
        const gb = bytes / 1073741824;
        return gb >= 1024 ? count(env, gb / 1024, 1) + ' TB' : count(env, gb, gb < 10 ? 1 : 0) + ' GB';
    }
    function duration(env, seconds) {
        const d = Math.floor(seconds / 86400), h = Math.floor(seconds % 86400 / 3600), m = Math.floor(seconds % 3600 / 60);
        if (d) return T(env, 'duration_days', '{{d}} d {{h}} h', { d, h });
        if (h) return T(env, 'duration_hours', '{{h}} h {{m}} min', { h, m });
        return T(env, 'duration_minutes', '{{m}} min', { m });
    }
    // "in 12 min", "5 min ago"; further than a day away: weekday and time.
    function relative(env, at, now) {
        const diff = at - now, away = Math.abs(diff);
        if (away < 60000) return diff > 0 ? T(env, 'soon', 'any moment') : T(env, 'just_now', 'just now');
        if (away < 3600000) { const m = Math.round(away / 60000); return diff > 0 ? T(env, 'in_minutes', 'in {{n}} min', { n: m }) : T(env, 'ago_minutes', '{{n}} min ago', { n: m }); }
        if (away < 86400000 && new Date(at).getDate() === new Date(now).getDate()) return clock(env, at);
        return weekday(env, at) + ' ' + clock(env, at);
    }

    // ---- the glass, header and states -----------------------------------------------------------------------------
    function glass(env) {
        const ctx = env.ctx, W = env.W, H = env.H;
        const back = ctx.createLinearGradient(0, 0, 0, H);
        back.addColorStop(0, C.top); back.addColorStop(1, C.bottom);
        ctx.fillStyle = back; ctx.fillRect(0, 0, W, H);
        const glow = ctx.createRadialGradient(W * .5, -H * .25, 0, W * .5, -H * .25, W * .75);
        glow.addColorStop(0, 'rgba(114,220,207,' + (.13 + .03 * (env.ui.pulse || 0)) + ')'); glow.addColorStop(1, 'rgba(114,220,207,0)');
        ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
        box(env, 10, 10, W - 20, H - 20, 14, null, C.faint);
        // bronze corners, like the fittings of an instrument
        ctx.strokeStyle = C.bronze; ctx.lineWidth = 2;
        for (const [x, y, dx, dy] of [[10, 10, 1, 1], [W - 10, 10, -1, 1], [W - 10, H - 10, -1, -1], [10, H - 10, 1, -1]]) {
            ctx.beginPath(); ctx.moveTo(x, y + dy * 34); ctx.lineTo(x, y + dy * 14); ctx.quadraticCurveTo(x, y, x + dx * 14, y); ctx.lineTo(x + dx * 34, y); ctx.stroke();
        }
    }
    function cross(env, x, y, r, color) { line(env, x - r, y - r, x + r, y + r, color, 2.5); line(env, x + r, y - r, x - r, y + r, color, 2.5); }
    function chevron(env, x, y, dir, color, r = 9) {
        const ctx = env.ctx;
        ctx.strokeStyle = color; ctx.lineWidth = 2.5; ctx.beginPath();
        ctx.moveTo(x - dir * r / 2, y - r); ctx.lineTo(x + dir * r / 2, y); ctx.lineTo(x - dir * r / 2, y + r); ctx.stroke();
    }
    const pageName = (env, page) => T(env, 'page_' + page, PAGE_NAMES[page]);
    function header(env) {
        const current = env.model.page, W = env.W;
        const close = T(env, 'close', 'Step back');
        if (env.compact) {
            const at = PAGES.indexOf(current), prev = PAGES[(at + PAGES.length - 1) % PAGES.length], next = PAGES[(at + 1) % PAGES.length];
            const side = (id, x, dir, label) => { box(env, x, 18, 80, 80, 40, C.well, C.faint); chevron(env, x + 40, 58, dir, C.soft, 12); region(env, id, x, 18, 80, 80, label); };
            side('page:' + prev, 20, -1, pageName(env, prev));
            text(env, pageName(env, current), 260, 50, { size: 34, weight: 600, align: 'center', width: 290 });
            side('page:' + next, 420, 1, pageName(env, next));
            PAGES.forEach((p, i) => dot(env, 260 + (i - 2) * 20, 86, p === current ? 5 : 3, p === current ? C.aqua : C.off));
            box(env, W - 100, 18, 80, 80, 40, C.well, C.faint); cross(env, W - 60, 58, 12, C.soft);
            region(env, 'close', W - 100, 18, 80, 80, close);
            line(env, 24, 108, W - 24, 108);
            return 116;
        }
        PAGES.forEach((p, i) => {
            const x = 34 + i * 172, on = p === current, name = pageName(env, p);
            text(env, name, x + 86, 53, { size: 23, weight: on ? 600 : 400, color: on ? C.ivory : C.muted, align: 'center', width: 156, lines: 2, mid: true });
            if (on) box(env, x + 46, 88, 80, 4, 2, C.aqua);
            region(env, 'page:' + p, x, 22, 172, 66, name, { on });
        });
        box(env, W - 100, 24, 66, 62, 31, C.well, C.faint); cross(env, W - 67, 55, 10, C.soft);
        region(env, 'close', W - 100, 24, 66, 62, close);
        line(env, 34, 92, W - 34, 92);
        return 104;
    }

    // A slowly turning compass rose for waiting; a still one with reduced motion.
    function rose(env, x, y, r, turn) {
        const ctx = env.ctx;
        ctx.save(); ctx.translate(x, y); ctx.rotate(turn);
        for (let i = 0; i < 8; i++) {
            const long = i % 2 === 0, len = long ? r : r * .55;
            ctx.fillStyle = long ? C.bronze : 'rgba(211,168,105,.5)';
            ctx.beginPath(); ctx.moveTo(0, -len); ctx.lineTo(r * .1, -r * .1); ctx.lineTo(-r * .1, -r * .1); ctx.fill();
            ctx.rotate(Math.PI / 4);
        }
        ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, r * .72, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
    }
    const SENTENCES = {
        loading: 'Fetching the island’s figures.',
        offline: 'No connection to AuraGo. I will try again shortly.',
        error: 'These figures are not available right now.',
        empty_overview: 'No measurements have arrived yet.',
        empty_missions: 'No missions have been set up yet.',
        empty_events: 'Nothing has happened here lately.',
        empty_services: 'No services are set up yet.',
        empty_map: 'The chart is not ready yet.',
    };
    const sentenceKey = (state, page) => (state === 'empty' ? 'empty_' + page : state);
    const sentence = (t, state, page) => t('sysworld.terminal.' + sentenceKey(state, page), SENTENCES[sentenceKey(state, page)]);
    // One clear sentence in the middle of an area, with a retry where it can help.
    function message(env, state, x, y, w, h, page = env.model.page) {
        const cx = x + w / 2, cy = y + h / 2, small = h < 320 || env.compact, iy = cy - (small ? 40 : 62);
        // a low strip (a phone's list under its filters) has room for the sentence and the button only
        const tight = h < 230;
        if (tight) { /* no sign */ } else if (state === 'loading') rose(env, cx, iy, small ? 30 : 46, env.ui.turn || 0);
        else {
            const tone = state === 'error' ? C.coral : state === 'offline' ? C.warm : C.bronze, r = small ? 24 : 34, k = r * .45;
            env.ctx.strokeStyle = tone; env.ctx.lineWidth = 2;
            env.ctx.beginPath(); env.ctx.arc(cx, iy, r, 0, Math.PI * 2); env.ctx.stroke();
            if (state === 'empty') line(env, cx - k, iy, cx + k, iy, tone, 2);
            else if (state === 'offline') line(env, cx - k, iy + k, cx + k, iy - k, tone, 2);
            else { line(env, cx, iy - k, cx, iy + k * .25, tone, 3); dot(env, cx, iy + k * .85, 2.5, tone); }
        }
        const ty = tight ? y + 24 : cy + (small ? 12 : 14);
        const words = sentence(env.ui.t, state, page), size = tight ? 20 : small ? 22 : 28;
        // the narrowest width with the same number of lines, so no word is left alone on the last one
        let width = Math.min(w - 40, 640);
        setFont(env, size);
        const rows = wrap(env, words, width).length;
        while (rows > 1 && width > 240 && wrap(env, words, width - 20).length === rows) width -= 20;
        const height = text(env, words, cx, ty, { size, color: C.soft, align: 'center', width, lines: 3 });
        if (state === 'error' || state === 'offline') {
            const bw = env.compact ? 260 : 240, bh = env.compact ? 74 : 60;
            button(env, 'retry', cx - bw / 2, Math.min(y + h - bh - 4, ty + height), bw, bh, T(env, 'retry', 'Try again'));
        }
    }
    // The figures on show are older than they should be.
    function staleNote(env, x, y, width, align) {
        const at = env.model.data?.staleAt;
        if (at) text(env, T(env, 'stale', 'As of {{time}}', { time: clock(env, at) }), x, y, { size: env.compact ? 16 : 20, color: C.warm, width, align });
    }

    // ---- Overview -------------------------------------------------------------------------------------------------
    const METERS = [['cpu', 'cpu', 'Processor'], ['ram', 'memory', 'Memory'], ['disk', 'disk', 'Disk']];
    const SPANS = [[1, '1 h'], [6, '6 h'], [24, '24 h']];
    const meterSub = (env, key, d) => {
        if (key === 'cpu') return d.cores ? T(env, 'cores', '{{n}} cores', { n: count(env, d.cores) }) : '';
        if (key === 'ram') return d.memUsed !== undefined && d.memTotal ? T(env, 'used_of', '{{used}} of {{total}}', { used: size(env, d.memUsed), total: size(env, d.memTotal) }) : '';
        return d.diskFree !== undefined ? T(env, 'free', '{{size}} free', { size: size(env, d.diskFree) }) : '';
    };
    function bigPercent(env, value, x, y, fontSize, color) {
        const known = value !== undefined, shown = known ? count(env, value) : '–';
        const w = measure(env, shown, fontSize, 300);
        text(env, shown, x, y, { size: fontSize, weight: 300, color: color || C.ivory, width: w + 4 });
        if (known) text(env, '%', x + w + 8, y + fontSize * .2, { size: Math.round(fontSize * .4), color: C.muted, width: fontSize });
    }
    // A curve of 0..100 percent, drawn in from the left while the page appears.
    function chart(env, points, x, y, w, h, color) {
        const ctx = env.ctx;
        for (const v of [0, 50, 100]) line(env, x, y + h - v / 100 * h, x + w, y + h - v / 100 * h, C.faint);
        if (!points?.length) return;
        ctx.save();
        ctx.beginPath(); ctx.rect(x - 12, y - 14, (w + 24) * (env.ui.reveal ?? 1), h + 28); ctx.clip();
        const px = p => x + p[0] * w, py = p => y + h - Math.max(0, Math.min(100, p[1])) / 100 * h;
        const parts = [[]];
        for (const p of points) if (p) parts[parts.length - 1].push(p); else parts.push([]);
        let last = null;
        for (const part of parts) {
            if (!part.length) continue;
            const fill = ctx.createLinearGradient(0, y, 0, y + h);
            fill.addColorStop(0, color + '59'); fill.addColorStop(1, color + '05');
            ctx.beginPath(); ctx.moveTo(px(part[0]), y + h);
            for (const p of part) ctx.lineTo(px(p), py(p));
            ctx.lineTo(px(part[part.length - 1]), y + h); ctx.fillStyle = fill; ctx.fill();
            ctx.beginPath(); ctx.moveTo(px(part[0]), py(part[0]));
            for (const p of part) ctx.lineTo(px(p), py(p));
            if (part.length === 1) ctx.lineTo(px(part[0]) + 2, py(part[0]));
            ctx.strokeStyle = color; ctx.lineWidth = 2.5; ctx.lineJoin = 'round'; ctx.stroke();
            last = part[part.length - 1];
        }
        if (last) { ctx.globalAlpha = .25; dot(env, px(last), py(last), 9 + 2 * (env.ui.pulse || 0), color); ctx.globalAlpha = 1; dot(env, px(last), py(last), 4, color); }
        ctx.restore();
    }
    const meterColor = v => (v >= 90 ? C.coral : v >= 75 ? C.warm : C.aqua);
    function overview(env, top) {
        const d = env.model.data;
        if (d.state !== 'ready') { message(env, d.state, 34, top, env.W - 68, env.H - top - 20); return; }
        const hours = Math.round(d.span / 3600000);
        const spanChips = (x, y, w, h, gap) => SPANS.forEach(([n, label], i) => button(env, 'span:' + n, x + i * (w + gap), y, w, h, T(env, 'span_' + n, label), { on: hours === n, size: env.compact ? 20 : 22, lines: 1 }));
        const agent = d.busy === undefined ? T(env, 'agent_unknown', 'Agent state unknown') : d.busy ? T(env, 'agent_busy', 'Agent is working') : T(env, 'agent_idle', 'Agent is resting');
        if (env.compact) {
            METERS.forEach(([key, id, name], i) => {
                const y = top + 8 + i * 60;
                text(env, T(env, id, name), 30, y + 25, { size: 22, color: C.muted, width: 190, lines: 2, mid: true });
                bigPercent(env, d[key], 232, y + 25, 40, d[key] >= 75 ? meterColor(d[key]) : C.ivory);
                chart(env, d.history?.[key], 360, y + 4, 244, 42, meterColor(d[key] || 0));
            });
            spanChips(24, 306, 94, 76, 10);
            lamp(env, 356, 320, d.busy ? 'ok' : 'off', 5);
            text(env, agent, 376, 320, { size: 18, width: 238, lines: 2 });
            if (d.uptime !== undefined) text(env, T(env, 'uptime', 'Running for {{time}}', { time: duration(env, d.uptime) }), 346, 364, { size: 16, color: C.muted, width: 270, lines: 2, mid: true });
            return;
        }
        METERS.forEach(([key, id, name], i) => {
            const x = 44 + i * 324, w = 288;
            if (i) line(env, x - 18, top + 18, x - 18, 476, C.faint);
            text(env, T(env, id, name), x, top + 28, { size: 22, color: C.muted, width: w });
            bigPercent(env, d[key], x, top + 92, 94, d[key] >= 90 ? C.coral : d[key] >= 75 ? C.warm : C.ivory);
            text(env, meterSub(env, key, d), x, top + 160, { size: 21, color: C.soft, width: w });
            chart(env, d.history?.[key], x, top + 190, w, 154, meterColor(d[key] || 0));
            const none = d.historyState === 'loading' ? T(env, 'history_loading', 'Reading the record…')
                : d.historyState === 'ready' ? (d.history?.[key]?.length ? '' : T(env, 'history_empty', 'No record yet'))
                : d.historyState === 'empty' ? T(env, 'history_empty', 'No record yet') : T(env, 'history_missing', 'No record available');
            if (none) text(env, none, x + w / 2, top + 244, { size: 20, color: C.muted, align: 'center', width: w - 20, lines: 2, mid: true });
        });
        const axisY = top + 370;
        text(env, T(env, 'axis_ago', '{{n}} h ago', { n: hours }), 44, axisY, { size: 20, color: C.muted, width: 200 });
        text(env, T(env, 'axis_now', 'now'), 332, axisY, { size: 20, color: C.muted, align: 'right', width: 80 });
        staleNote(env, env.W - 44, axisY, 420, 'right');
        spanChips(44, 500, 104, 58, 8);
        lamp(env, 402, 529, d.busy ? 'ok' : 'off');
        const h = text(env, agent, 426, d.model ? 516 : 529, { size: 24, weight: 600, width: 554 });
        if (h && d.model) text(env, d.model, 426, 545, { size: 20, color: C.muted, width: 554, data: true });
        line(env, 44, 572, env.W - 44, 572, C.faint);
        if (d.uptime !== undefined) text(env, T(env, 'uptime', 'Running for {{time}}', { time: duration(env, d.uptime) }), 44, 601, { size: 21, color: C.soft, width: 340, lines: 2, mid: true });
        if (d.netIn !== undefined && d.netOut !== undefined) {
            const rate = v => v >= 1048576 ? count(env, v / 1048576, 1) + ' MB/s' : count(env, v / 1024, v < 10240 ? 1 : 0) + ' kB/s';
            text(env, '↓ ' + rate(d.netIn) + '   ↑ ' + rate(d.netOut), 426, 601, { size: 21, color: C.soft, width: 330, data: true });
        }
        if (d.temperature !== undefined) text(env, T(env, 'temperature', '{{n}} °C warmest', { n: count(env, d.temperature) }), env.W - 44, 601, { size: 21, color: d.temperature >= 80 ? C.warm : C.soft, align: 'right', width: 220, lines: 2, mid: true });
    }

    // ---- Missions -------------------------------------------------------------------------------------------------
    function mark(env, x, y, result) {
        const ctx = env.ctx, color = result === 'success' ? C.aqua : result === 'error' ? C.coral : C.off;
        ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, 14, 0, Math.PI * 2); ctx.stroke();
        ctx.lineWidth = 3; ctx.beginPath();
        if (result === 'success') { ctx.moveTo(x - 7, y); ctx.lineTo(x - 2, y + 5); ctx.lineTo(x + 7, y - 6); }
        else if (result === 'error') { ctx.moveTo(x - 5, y - 5); ctx.lineTo(x + 5, y + 5); ctx.moveTo(x + 5, y - 5); ctx.lineTo(x - 5, y + 5); }
        else { ctx.moveTo(x - 6, y); ctx.lineTo(x + 6, y); }
        ctx.stroke();
    }
    function pager(env, x, y, w, h, offset, per, total) {
        if (total <= per) return;
        const side = (id, bx, dir, label, can) => {
            box(env, bx, y, h, h, h / 2, C.well, can ? C.line : C.faint);
            chevron(env, bx + h / 2, y + h / 2, dir, can ? C.ivory : C.off);
            if (can) region(env, id, bx, y, h, h, label);
        };
        side('prev', x, -1, T(env, 'previous', 'Previous'), offset > 0);
        side('next', x + w - h, 1, T(env, 'next', 'Next'), offset + per < total);
        text(env, T(env, 'range', '{{from}}–{{to}} of {{total}}', { from: offset + 1, to: Math.min(total, offset + per), total }), x + w / 2, y + h / 2, { size: env.compact ? 18 : 20, color: C.muted, align: 'center', width: w - 2 * h - 16 });
    }
    function missions(env, top) {
        const d = env.model.data, now = env.model.now;
        if (d.state !== 'ready') { message(env, d.state, 34, top, env.W - 68, env.H - top - 20); return; }
        const figures = [[d.running.length, 'count_running', 'running', d.running.length ? C.aqua : C.ivory], [d.queued.length + d.waiting, 'count_waiting', 'waiting', C.ivory], [d.total, 'count_total', 'in total', C.ivory]];
        const next = d.upcoming[0];
        if (env.compact) {
            figures.forEach(([n, key, name, color], i) => {
                const x = 30 + i * 200;
                text(env, count(env, n), x, top + 32, { size: 46, weight: 300, color, width: 120 });
                text(env, T(env, key, name), x, top + 72, { size: 18, color: C.muted, width: 180 });
            });
            line(env, 30, top + 92, 610, top + 92, C.faint);
            const first = d.running[0];
            if (first) { lamp(env, 40, top + 119, 'ok'); text(env, first.name, 62, top + 119, { size: 24, weight: 600, width: 548, data: true }); }
            else if (next) text(env, T(env, 'next_named', 'Next: {{name}}, {{time}}', { name: next.name, time: relative(env, next.at, now) }), 30, top + 119, { size: 21, width: 580, data: true });
            else text(env, T(env, 'nothing_running', 'Nothing is running right now.'), 30, top + 119, { size: 21, color: C.soft, width: 580 });
            d.recent.slice(0, 3).forEach((m, i) => {
                const y = top + 162 + i * 40;
                mark(env, 44, y, m.result);
                text(env, m.name, 70, y, { size: 20, width: 360, data: true });
                text(env, relative(env, m.at, now), 610, y, { size: 17, color: C.muted, align: 'right', width: 164 });
            });
            staleNote(env, 610, top + 16, 180, 'right');
            return;
        }
        figures.forEach(([n, key, name, color], i) => {
            const x = 44 + i * 200;
            text(env, count(env, n), x, top + 46, { size: 58, weight: 300, color, width: 180 });
            text(env, T(env, key, name), x, top + 92, { size: 21, color: C.muted, width: 180 });
        });
        staleNote(env, env.W - 44, top + 46, 320, 'right');
        line(env, 44, top + 118, env.W - 44, top + 118, C.faint);
        line(env, 512, top + 136, 512, 612, C.faint);
        const head = (label, x, y) => text(env, label, x, y, { size: 22, weight: 600, color: C.bronze, width: 440 });
        head(T(env, 'now_running', 'Right now'), 44, top + 150);
        let y = top + 196;
        if (!d.running.length) { const h = text(env, T(env, 'nothing_running', 'Nothing is running right now.'), 44, y, { size: 22, color: C.soft, width: 440, lines: 2 }); y += h + 22; }
        d.running.slice(0, 2).forEach(m => { lamp(env, 56, y, 'ok'); const h = text(env, m.name, 82, y, { size: 25, weight: 600, width: 402, lines: 2, data: true }); y += h + 18; });
        if (d.running.length > 2) { text(env, T(env, 'more', 'and {{n}} more', { n: d.running.length - 2 }), 82, y - 8, { size: 20, color: C.muted, width: 400 }); y += 26; }
        y += 18;
        head(T(env, 'coming_up', 'Coming up'), 44, y);
        y += 46;
        const queued = d.queued.slice(0, 2).map(m => ({ name: m.name, when: T(env, 'queued', 'queued') }));
        // a queued mission is not listed a second time with its next turn
        const coming = [...queued, ...d.upcoming.filter(m => !d.queued.some(q => q.name === m.name)).map(m => ({ name: m.name, when: relative(env, m.at, now) }))];
        if (!coming.length) text(env, T(env, 'nothing_planned', 'Nothing is scheduled.'), 44, y, { size: 22, color: C.soft, width: 440, lines: 2 });
        for (const m of coming.slice(0, Math.max(0, Math.min(4, Math.floor((612 - y) / 46) + 1)))) {
            text(env, m.when, 44, y, { size: 21, color: C.aqua, width: 136 });
            text(env, m.name, 192, y, { size: 22, width: 300, data: true });
            y += 46;
        }
        head(T(env, 'last_results', 'Latest results'), 544, top + 150);
        if (!d.recent.length) text(env, T(env, 'no_results', 'No mission has run yet.'), 544, top + 196, { size: 22, color: C.soft, width: 436, lines: 2 });
        d.recent.slice(0, 6).forEach((m, i) => {
            const ry = top + 198 + i * 56;
            mark(env, 558, ry + 6, m.result);
            text(env, m.name, 590, ry - 6, { size: 22, width: 390, data: true });
            const result = m.result === 'success' ? T(env, 'succeeded', 'succeeded') : m.result === 'error' ? T(env, 'failed', 'failed') : T(env, 'finished', 'finished');
            text(env, result + ' · ' + relative(env, m.at, now), 590, ry + 21, { size: 20, color: m.result === 'error' ? C.coral : C.muted, width: 390 });
        });
    }

    // ---- the quiet page -------------------------------------------------------------------------------------------
    const PHASE_NAMES = { day: 'Day', evening: 'Evening', night: 'Night' };
    const WEATHER_NAMES = { clear: 'clear sky', rain: 'rain', fog: 'fog' };
    function idleFigure(env) {
        const m = env.model, d = m.data || {};
        if (d.state && d.state !== 'ready' && !(m.page === 'events' && d.state === 'empty')) return null;
        if (m.page === 'overview') return d.cpu === undefined ? null : { value: count(env, d.cpu) + ' %', caption: T(env, 'idle_cpu', 'processor load'), color: meterColor(d.cpu) };
        if (m.page === 'missions') {
            if (!d.running) return null;
            if (d.running.length) return { value: count(env, d.running.length), caption: d.running.length === 1 ? T(env, 'idle_running_one', 'mission running') : T(env, 'idle_running', 'missions running'), color: C.aqua };
            const next = d.upcoming[0];
            return next ? { value: clock(env, next.at), caption: T(env, 'idle_next', 'next mission'), color: C.ivory } : { value: count(env, d.total), caption: T(env, 'idle_missions', 'missions set up'), color: C.ivory };
        }
        if (m.page === 'services') return d.counts ? (d.counts.attention ? { value: count(env, d.counts.attention), caption: d.counts.attention === 1 ? T(env, 'idle_attention_one', 'service needs a look') : T(env, 'idle_attention', 'services need a look'), color: C.warm } : { value: count(env, d.counts.ok + d.counts.set), caption: T(env, 'idle_services', 'services ready'), color: C.aqua }) : null;
        if (m.page === 'events') {
            if (!d.items) return null;
            const recent = d.items.filter(e => m.now - e.at < 3600000).reduce((n, e) => n + e.count, 0);
            return { value: count(env, recent), caption: recent === 1 ? T(env, 'idle_events_one', 'event in the last hour') : T(env, 'idle_events', 'events in the last hour'), color: C.aqua };
        }
        return d.people ? { value: count(env, d.people.length), caption: d.people.length === 1 ? T(env, 'idle_people_one', 'resident out and about') : T(env, 'idle_people', 'residents out and about'), color: C.aqua } : null;
    }
    function quiet(env) {
        const ctx = env.ctx, m = env.model, W = env.W;
        text(env, pageName(env, m.page), W / 2, 66, { size: 46, weight: 600, color: C.bronze, align: 'center', width: W - 120 });
        line(env, W / 2 - 60, 108, W / 2 + 60, 108, C.line, 2);
        text(env, clock(env, m.now), W / 2, 226, { size: 188, weight: 200, align: 'center', width: W - 80 });
        const phase = m.idle ? [PHASE_NAMES[m.idle.time] && T(env, 'time_' + m.idle.time, PHASE_NAMES[m.idle.time]), WEATHER_NAMES[m.idle.weather] && T(env, 'weather_' + m.idle.weather, WEATHER_NAMES[m.idle.weather])].filter(Boolean).join(' · ') : '';
        text(env, phase ? day(env, m.now) + ' · ' + phase : day(env, m.now), W / 2, 344, { size: 36, color: C.muted, align: 'center', width: W - 100 });
        // the day as an arc over the sea: the sun or the moon stands where the hour is
        const date = new Date(m.now), hour = date.getHours() + date.getMinutes() / 60, night = hour < 6 || hour >= 20;
        const part = night ? ((hour + 4) % 24) / 10 : (hour - 6) / 14, angle = Math.PI * (1 - part);
        const cx = W / 2, cy = 446, rx = 420, ry = 50;
        ctx.strokeStyle = C.faint; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, Math.PI, Math.PI * 2); ctx.stroke();
        const sx = cx + rx * Math.cos(angle), sy = cy - ry * Math.sin(angle);
        ctx.globalAlpha = .22; dot(env, sx, sy, 24, night ? C.soft : C.warm); ctx.globalAlpha = 1;
        dot(env, sx, sy, 11, night ? C.soft : C.warm);
        if (night) dot(env, sx + 5, sy - 4, 9, '#0b272e');
        line(env, 70, cy + 2, W - 70, cy + 2, C.line, 2);
        const figure = idleFigure(env);
        if (figure) {
            const vw = measure(env, figure.value, 110, 300), caption = figure.caption;
            const cw = Math.min(420, measure(env, caption, 38, 400)), total = vw + 36 + cw, x = Math.max(60, cx - total / 2);
            text(env, figure.value, x, 540, { size: 110, weight: 300, color: figure.color, width: vw + 4 });
            text(env, caption, x + vw + 36, 540, { size: 38, color: C.soft, width: Math.min(430, W - 50 - x - vw - 36), lines: 2, mid: true });
        } else {
            for (let i = 0; i < 3; i++) {
                ctx.strokeStyle = 'rgba(114,220,207,' + (.3 - i * .08) + ')'; ctx.lineWidth = 2; ctx.beginPath();
                for (let x = 0; x <= 240; x += 8) { const px = cx - 120 + x, py = 508 + i * 26 + Math.sin(x / 19 + i * 2 + (env.ui.turn || 0)) * 5; if (x) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
                ctx.stroke();
            }
        }
    }

    function focusRing(env) {
        for (const r of env.regions) {
            const focused = env.ui.focus === r.id && !r.pin, hovered = env.ui.hover === r.id;
            if (hovered && !r.pin) box(env, r.x, r.y, r.w, r.h, Math.min(20, r.h / 2), 'rgba(244,236,218,.08)');
            if (focused) {
                box(env, r.x - 3, r.y - 3, r.w + 6, r.h + 6, Math.min(22, r.h / 2 + 3), null, 'rgba(3,18,23,.9)', 6);
                box(env, r.x - 3, r.y - 3, r.w + 6, r.h + 6, Math.min(22, r.h / 2 + 3), null, C.warm, 3);
            }
        }
    }

    function draw(ctx, model, ui) {
        const compact = !!ui.compact && !ui.idle, zoom = compact ? COMPACT : 1;
        const env = { ctx, model, ui, compact, zoom, W: WIDTH / zoom, H: HEIGHT / zoom, regions: [] };
        const scale = (ctx.canvas?.width || WIDTH) / WIDTH;
        ctx.setTransform(scale * zoom, 0, 0, scale * zoom, 0, 0);
        glass(env);
        if (ui.idle) quiet(env);
        else {
            const top = header(env);
            const page = model.page === 'overview' ? overview : model.page === 'missions' ? missions : NS.terminalViews?.[model.page];
            page?.(env, top);
            focusRing(env);
        }
        return env.regions.map(r => ({ ...r, x: r.x * zoom, y: r.y * zoom, w: r.w * zoom, h: r.h * zoom }));
    }

    NS.terminalKit = { C, TONES, text, wrap, measure, line, box, dot, lamp, region, button, message, sentence, staleNote, pager, chevron, count, clock, relative, duration, size, T };
    NS.terminalPages = { draw, PAGES, WIDTH, HEIGHT, COMPACT };
})();
