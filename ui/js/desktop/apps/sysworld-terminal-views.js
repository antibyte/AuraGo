// Events, Services and the island map of the information terminals (pure drawing, see sysworld-terminal-pages.js).
// ui.offset: first row shown; ui.selected: the opened service, or the chosen place of the compact map.
(function () {
    'use strict';
    const NS = window.SysWorld = window.SysWorld || {};
    const PER = Object.freeze({ events: [6, 3], services: [8, 2] });
    const perPage = (page, compact) => PER[page]?.[compact ? 1 : 0] || 0;
    const clampOffset = (offset, per, total) => Math.max(0, Math.min(offset || 0, Math.floor(Math.max(0, total - 1) / per) * per));

    // ---- Events ---------------------------------------------------------------------------------------------------
    const FILTERS = [['all', 'filter_all', 'All'], ['mission', 'filter_mission', 'Missions'], ['tool', 'filter_tool', 'Tools'], ['service', 'filter_service', 'Services'], ['issue', 'filter_issue', 'Warnings']];
    const STATES = {
        running: ['state_running', 'running'], idle: ['state_idle', 'idle'], queued: ['queued', 'queued'], waiting: ['state_waiting', 'waiting'],
        started: ['state_started', 'started'], succeeded: ['succeeded', 'succeeded'], success: ['succeeded', 'succeeded'], failed: ['failed', 'failed'],
        error: ['state_error', 'error'], blocked: ['state_blocked', 'blocked'], cancelled: ['state_cancelled', 'cancelled'], configured: ['state_configured', 'set up'],
        removed: ['state_removed', 'removed'], exited: ['state_exited', 'stopped'], stopped: ['state_exited', 'stopped'], crashed: ['state_crashed', 'crashed'],
        disabled: ['state_disabled', 'switched off'], paused: ['state_paused', 'paused'], restarting: ['state_restarting', 'restarting'],
        starting: ['state_starting', 'starting'], healthy: ['state_healthy', 'healthy'], unhealthy: ['state_unhealthy', 'unhealthy'],
        created: ['state_created', 'created'], dead: ['state_crashed', 'crashed'], removing: ['state_removing', 'being removed'], enabled: ['state_configured', 'set up'],
        completed: ['succeeded', 'succeeded'],
    };
    const stateWord = (K, env, state) => (STATES[state] ? K.T(env, STATES[state][0], STATES[state][1]) : K.T(env, 'state_unknown', 'unknown'));
    const eventTone = e => (e.state === 'error' || e.state === 'failed' || e.state === 'crashed' || e.state === 'dead' || e.state === 'unhealthy' ? 'bad'
        : e.type === 'issue' || e.state === 'blocked' || e.state === 'waiting' ? 'warn'
        : e.state === 'running' || e.state === 'succeeded' || e.state === 'success' || e.state === 'completed' || e.state === 'healthy' ? 'ok'
        : e.state === 'exited' || e.state === 'stopped' || e.state === 'removed' || e.state === 'cancelled' ? 'off' : 'set');
    function eventTitle(K, env, e) {
        if (e.type === 'agent') return e.state === 'running' ? K.T(env, 'event_agent_working', 'The agent set to work') : K.T(env, 'event_agent_resting', 'The agent came to rest');
        if (e.type === 'memory') return e.label === 'graph' ? K.T(env, 'event_graph', 'The knowledge graph grew') : K.T(env, 'event_memory', 'The memory changed');
        return e.label || K.T(env, 'state_unknown', 'unknown');
    }
    const KINDS = { mission: ['kind_mission', 'Mission'], tool: ['kind_tool', 'Tool'], container: ['kind_container', 'Container'], daemon: ['kind_daemon', 'Background service'], integration: ['kind_integration', 'Connection'], issue: ['kind_issue', 'Warning'] };
    const kindWord = (K, env, kind) => (KINDS[kind] ? K.T(env, KINDS[kind][0], KINDS[kind][1]) : '');

    function events(env, top) {
        const K = NS.terminalKit, C = K.C, d = env.model.data, W = env.W;
        const chips = env.compact ? { y: top + 2, h: 78, x: 16, w: 118, gap: 4.5, size: 19 } : { y: top + 8, h: 52, x: 44, w: 164, gap: 10, size: 22 };
        FILTERS.forEach(([id, key, name], i) => K.button(env, 'filter:' + id, chips.x + i * (chips.w + chips.gap), chips.y, chips.w, chips.h, K.T(env, key, name), { on: d.filter === id, size: chips.size, lines: 2 }));
        const listTop = chips.y + chips.h + (env.compact ? 4 : 16);
        if (d.state !== 'ready') { K.message(env, d.state, 34, listTop, W - 68, env.H - listTop - 14); return; }
        const per = perPage('events', env.compact), offset = clampOffset(env.ui.offset, per, d.items.length), shown = d.items.slice(offset, offset + per);
        const now = env.model.now;
        if (env.compact) {
            shown.forEach((e, i) => {
                const y = listTop + 18 + i * 37;
                K.text(env, K.relative(env, e.at, now), 24, y, { size: 16, color: C.muted, width: 122 });
                K.lamp(env, 164, y, eventTone(e), 4);
                K.text(env, eventTitle(K, env, e) + (e.count > 1 ? ' × ' + e.count : ''), 184, y, { size: 19, width: 276, data: true });
                if (e.type !== 'agent' && e.type !== 'memory') K.text(env, stateWord(K, env, e.state), 616, y, { size: 16, color: C.soft, align: 'right', width: 150 });
            });
            K.pager(env, 190, env.H - 92, 260, 78, offset, per, d.items.length);
            K.staleNote(env, 24, env.H - 52, 156);
            return;
        }
        const step = 62, first = listTop + 30;
        // the thread of time the entries hang on
        K.line(env, 192, first - 24, 192, first + (shown.length - 1) * step + 24, C.line, 1);
        shown.forEach((e, i) => {
            const y = first + i * step, tone = eventTone(e);
            K.text(env, K.relative(env, e.at, now), 170, y, { size: 21, color: C.muted, align: 'right', width: 134 });
            K.dot(env, 192, y, 9, C.bottom);
            K.lamp(env, 192, y, tone, 4);
            const sub = kindWord(K, env, e.kind);
            const title = eventTitle(K, env, e) + (e.count > 1 ? '  × ' + e.count : '');
            K.text(env, title, 222, sub && e.type !== 'agent' && e.type !== 'memory' ? y - 11 : y, { size: 24, width: 556, data: true });
            if (sub && e.type !== 'agent' && e.type !== 'memory') {
                K.text(env, sub, 222, y + 17, { size: 20, color: C.muted, width: 400 });
                K.text(env, stateWord(K, env, e.state), W - 44, y, { size: 21, color: tone === 'bad' ? C.coral : tone === 'warn' ? C.warm : C.soft, align: 'right', width: 180, lines: 2, mid: true });
            }
            if (i < shown.length - 1) K.line(env, 222, y + step / 2, W - 44, y + step / 2, C.faint);
        });
        K.pager(env, 362, 568, 300, 52, offset, per, d.items.length);
        K.staleNote(env, W - 44, 594, 280, 'right');
    }

    // ---- Services -------------------------------------------------------------------------------------------------
    const itemKind = (K, env, item) => kindWord(K, env, item.kind);
    function summary(K, env, counts) {
        const parts = [K.T(env, 'sum_running', 'Running: {{n}}', { n: counts.ok }), K.T(env, 'sum_set', 'Set up: {{n}}', { n: counts.set })];
        if (counts.off) parts.push(K.T(env, 'sum_off', 'Resting: {{n}}', { n: counts.off }));
        return parts.join('  ·  ');
    }
    function detail(env, top, item) {
        const K = NS.terminalKit, C = K.C, W = env.W, now = env.model.now;
        const rows = [[K.T(env, 'detail_kind', 'Kind'), itemKind(K, env, item)], [K.T(env, 'detail_state', 'State'), stateWord(K, env, item.state)]];
        if (item.image) rows.push([K.T(env, 'detail_image', 'Image'), item.image, true]);
        if (item.since) rows.push([K.T(env, 'detail_since', 'Docker says'), item.since, true]);
        if (item.startedAt) rows.push([K.T(env, 'detail_up', 'Running for'), K.duration(env, Math.max(0, (now - item.startedAt) / 1000))]);
        if (item.restarts !== undefined) rows.push([K.T(env, 'detail_restarts', 'Restarts'), K.count(env, item.restarts)]);
        if (item.lastActivity) rows.push([K.T(env, 'detail_activity', 'Last active'), K.relative(env, item.lastActivity, now)]);
        const note = item.kind === 'integration' ? K.T(env, 'detail_integration', 'This connection is set up. Its settings live in the configuration.') : '';
        if (env.compact) {
            K.lamp(env, 36, top + 24, item.tone, 6);
            K.text(env, item.name, 58, top + 24, { size: 28, weight: 600, width: 440, data: true });
            K.button(env, 'detail:close', W - 124, top + 2, 108, 80, K.T(env, 'back', 'Back'), { size: 20 });
            rows.slice(0, 4).forEach(([name, value, data], i) => {
                const y = top + 110 + i * 34;
                K.text(env, name, 30, y, { size: 18, color: C.muted, width: 180 });
                K.text(env, value, 224, y, { size: 20, width: 392, data });
            });
            if (note) K.text(env, note, 30, top + 190, { size: 18, color: C.soft, width: 580, lines: 3 });
            return;
        }
        K.lamp(env, 60, top + 40, item.tone, 8);
        K.text(env, item.name, 92, top + 40, { size: 40, weight: 600, width: 680, data: true });
        K.button(env, 'detail:close', W - 224, top + 14, 180, 54, K.T(env, 'back', 'Back'));
        K.line(env, 44, top + 88, W - 44, top + 88, C.line);
        rows.forEach(([name, value, data], i) => {
            const y = top + 128 + i * 54;
            K.text(env, name, 44, y, { size: 22, color: C.muted, width: 270 });
            K.text(env, value, 334, y, { size: 26, width: 646, data });
            if (i < rows.length - 1) K.line(env, 44, y + 27, W - 44, y + 27, C.faint);
        });
        if (note) K.text(env, note, 44, top + 128 + rows.length * 54 + 20, { size: 22, color: C.soft, width: 900, lines: 3 });
    }
    function services(env, top) {
        const K = NS.terminalKit, C = K.C, d = env.model.data, W = env.W;
        if (d.state !== 'ready') { K.message(env, d.state, 34, top, W - 68, env.H - top - 20); return; }
        const open = env.ui.selected && d.items.find(i => i.id === env.ui.selected);
        if (open) { detail(env, top, open); return; }
        const per = perPage('services', env.compact), offset = clampOffset(env.ui.offset, per, d.items.length), shown = d.items.slice(offset, offset + per);
        const spoken = item => item.name + ', ' + itemKind(K, env, item) + ', ' + stateWord(K, env, item.state);
        const attention = d.counts.attention;
        const warning = attention ? K.T(env, 'sum_attention', 'Needs a look: {{n}}', { n: attention }) : K.T(env, 'sum_fine', 'All is well');
        if (env.compact) {
            shown.forEach((item, i) => {
                const y = top + 2 + i * 94;
                K.box(env, 16, y, W - 32, 88, 16, C.well, C.faint);
                K.lamp(env, 44, y + 44, item.tone, 6);
                K.text(env, item.name, 70, y + 30, { size: 25, width: 480, data: true });
                K.text(env, itemKind(K, env, item) + ' · ' + stateWord(K, env, item.state), 70, y + 62, { size: 17, color: C.muted, width: 480 });
                K.chevron(env, W - 46, y + 44, 1, C.bronze, 9);
                K.region(env, 'item:' + item.id, 16, y, W - 32, 88, spoken(item));
            });
            K.pager(env, 190, env.H - 92, 260, 78, offset, per, d.items.length);
            K.text(env, warning, 24, env.H - 52, { size: 17, color: attention ? C.warm : C.aqua, width: 156, lines: 2, mid: true });
            K.staleNote(env, W - 20, env.H - 52, 150, 'right');
            return;
        }
        K.text(env, warning, 44, top + 30, { size: 28, weight: 600, color: attention ? C.warm : C.aqua, width: 420 });
        K.text(env, summary(K, env, d.counts), W - 44, top + 30, { size: 21, color: C.muted, align: 'right', width: 500, lines: 2, mid: true });
        K.line(env, 44, top + 62, W - 44, top + 62, C.line);
        shown.forEach((item, i) => {
            const col = i % 2, x = 44 + col * 478, y = top + 72 + Math.floor(i / 2) * 96;
            K.lamp(env, x + 20, y + 44, item.tone, 6);
            K.text(env, item.name, x + 52, y + 27, { size: 26, width: 380, data: true });
            const word = stateWord(K, env, item.state);
            K.text(env, itemKind(K, env, item) + ' · ' + word, x + 52, y + 59, { size: 20, color: item.tone === 'bad' ? C.coral : item.tone === 'warn' ? C.warm : C.muted, width: 384, lines: 2 });
            K.chevron(env, x + 448, y + 44, 1, C.bronze, 8);
            K.region(env, 'item:' + item.id, x, y + 4, 462, 84, spoken(item));
            if (i + 2 < shown.length) K.line(env, x, y + 93, x + 462, y + 93, C.faint);
        });
        K.pager(env, 362, 568, 300, 52, offset, per, d.items.length);
        K.staleNote(env, W - 44, 594, 280, 'right');
    }

    // ---- the island map -------------------------------------------------------------------------------------------
    // here: the viewer stands under this pin, so the pin wears the "you are here" ring
    function pin(env, x, y, n, on, here) {
        const K = NS.terminalKit, C = K.C, r = env.compact ? 11 : 16;
        if (here) { env.ctx.strokeStyle = C.coral; env.ctx.lineWidth = 3; env.ctx.beginPath(); env.ctx.arc(x, y, r + 8, 0, Math.PI * 2); env.ctx.stroke(); }
        K.dot(env, x, y, r + 3, 'rgba(3,18,23,.72)');
        K.dot(env, x, y, r, on ? C.warm : C.ivory);
        K.text(env, n, x, y + 1, { size: env.compact ? 14 : 20, weight: 700, color: '#06191f', align: 'center', width: 2 * r, min: env.compact ? 14 : 20 });
    }
    const covers = (env, px, py, place, here) => Math.hypot(px(place.x) - px(here.x), py(place.z) - py(here.z)) < (env.compact ? 18 : 26);
    function drawChart(env, d, x, y, w, h) {
        const K = NS.terminalKit, C = K.C, ctx = env.ctx, v = d.viewRect;
        const px = wx => x + (wx - v.x) / v.w * w, py = wz => y + (wz - v.z) / v.h * h;
        ctx.save();
        ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.clip();
        ctx.drawImage(d.chart, x, y, w, h);
        const path = points => { ctx.beginPath(); points.forEach(([wx, wz], i) => (i ? ctx.lineTo(px(wx), py(wz)) : ctx.moveTo(px(wx), py(wz)))); };
        ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        const reveal = env.ui.reveal ?? 1;
        ctx.strokeStyle = 'rgba(244,236,218,.5)'; ctx.lineWidth = d.view === 'city' ? 7 : 2;
        for (const street of d.streets || []) { path(street); ctx.stroke(); }
        if (d.tram?.length) {
            ctx.strokeStyle = '#f2bb6a'; ctx.lineWidth = d.view === 'city' ? 3 : 1.5;
            path(d.tram); ctx.closePath(); ctx.stroke();
        }
        ctx.globalAlpha = reveal;
        const person = d.view === 'city' ? 4.5 : 2.5;
        for (const p of d.people || []) { K.dot(env, px(p.x), py(p.z), person + 1.5, 'rgba(3,18,23,.7)'); K.dot(env, px(p.x), py(p.z), person, C.aqua); }
        for (const t of d.trams || []) {
            const s = d.view === 'city' ? 14 : 8;
            K.box(env, px(t.x) - s / 2, py(t.z) - s / 2, s, s, 3, C.warm, '#06191f', 2);
        }
        if (d.boat) {
            const bx = px(d.boat.x), by = py(d.boat.z);
            K.dot(env, bx, by, 13, 'rgba(3,18,23,.72)');
            ctx.fillStyle = C.ivory;
            ctx.beginPath(); ctx.moveTo(bx - 9, by + 2); ctx.lineTo(bx + 9, by + 2); ctx.lineTo(bx + 5, by + 8); ctx.lineTo(bx - 5, by + 8); ctx.fill();
            ctx.beginPath(); ctx.moveTo(bx + 1, by - 10); ctx.lineTo(bx + 8, by - 1); ctx.lineTo(bx + 1, by - 1); ctx.fill();
        }
        if (d.here && !d.places.some(p => covers(env, px, py, p, d.here))) {
            const hx = px(d.here.x), hy = py(d.here.z), r = 10 + 2 * (env.ui.pulse || 0);
            ctx.strokeStyle = C.coral; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(hx, hy, r + 3, 0, Math.PI * 2); ctx.stroke();
            K.dot(env, hx, hy, 6, C.coral);
        }
        ctx.globalAlpha = 1;
        ctx.restore();
        K.box(env, x, y, w, h, 12, null, C.line, 1.5);
        return { px, py };
    }
    function islandMap(env, top) {
        const K = NS.terminalKit, C = K.C, d = env.model.data, W = env.W;
        if (d.state !== 'ready') { K.message(env, d.state, 34, top, W - 68, env.H - top - 20); return; }
        const places = d.places, chosen = Math.max(0, places.findIndex(p => p.id === env.ui.selected));
        const views = [['sea', K.T(env, 'view_sea', 'Bay')], ['city', K.T(env, 'view_city', 'City')]];
        if (env.compact) {
            const area = { x: 18, y: top + 2, w: 354, h: 266 };
            const at = drawChart(env, d, area.x, area.y, area.w, area.h);
            places.forEach((p, i) => pin(env, at.px(p.x), at.py(p.z), i + 1, i === chosen, d.here && covers(env, at.px, at.py, p, d.here)));
            views.forEach(([id, name], i) => K.button(env, 'view:' + id, 392 + i * 118, top + 2, 114, 80, name, { on: d.view === id, size: 20 }));
            const place = places[chosen];
            K.text(env, (chosen + 1) + '. ' + place.name, 508, top + 98, { size: 22, weight: 600, align: 'center', width: 232, lines: 2, mid: true });
            const arrow = (id, x, dir, label) => { K.box(env, x, top + 116, 80, 80, 40, C.well, C.line); K.chevron(env, x + 40, top + 156, dir, C.ivory, 12); K.region(env, id, x, top + 116, 80, 80, label); };
            arrow('sel:prev', 392, -1, K.T(env, 'previous', 'Previous'));
            arrow('sel:next', 544, 1, K.T(env, 'next', 'Next'));
            K.button(env, 'go:' + place.id, 392, top + 200, 232, 74, K.T(env, 'go', 'Go there'), { label: K.T(env, 'go_to', 'Go to {{place}}', { place: place.name }), size: 22, lines: 1 });
            return;
        }
        const area = { x: 32, y: top + 2, w: 678, h: 510 };
        const at = drawChart(env, d, area.x, area.y, area.w, area.h);
        views.forEach(([id, name], i) => K.button(env, 'view:' + id, 726 + i * 136, top + 2, 130, 52, name, { on: d.view === id, size: 22 }));
        const step = Math.min(64, Math.floor(452 / places.length));
        places.forEach((p, i) => {
            const y = top + 62 + i * step, id = 'go:' + p.id, label = K.T(env, 'go_to', 'Go to {{place}}', { place: p.name });
            pin(env, 746, y + step / 2, i + 1, env.ui.hover === id || env.ui.focus === id);
            K.text(env, p.name, 772, y + step / 2, { size: 22, width: 216, lines: 2, mid: true });
            if (i < places.length - 1) K.line(env, 772, y + step, W - 34, y + step, C.faint);
            K.region(env, id, 726, y + 1, 266, step - 2, label);
        });
        // the same places on the chart, for the finger (no second hidden button)
        places.forEach((p, i) => {
            const x = at.px(p.x), y = at.py(p.z), id = 'go:' + p.id;
            pin(env, x, y, i + 1, env.ui.hover === id || env.ui.focus === id, d.here && covers(env, at.px, at.py, p, d.here));
            K.region(env, id, x - 26, y - 26, 52, 52, p.name, { pin: true });
        });
        // legend along the head of the chart: the north is land with nothing to press
        const keys = [[K.T(env, 'legend_here', 'you'), C.coral], [K.T(env, 'legend_people', 'residents'), C.aqua], [K.T(env, 'legend_tram', 'tram'), C.warm], ...(d.boat ? [[K.T(env, 'legend_boat', 'boat'), C.ivory]] : [])];
        const widths = keys.map(([name]) => Math.ceil(K.measure(env, name, 20)) + 48), ly = area.y + 26;
        K.box(env, area.x + 8, ly - 18, widths.reduce((a, b) => a + b, 0) + 4, 36, 18, 'rgba(3,18,23,.8)');
        let x = area.x + 28;
        keys.forEach(([name, color], i) => {
            K.dot(env, x, ly, 6, color);
            K.text(env, name, x + 14, ly, { size: 20, color: C.soft, width: widths[i] - 46 });
            x += widths[i];
        });
    }

    NS.terminalViews = { events, services, map: islandMap, perPage, clampOffset, FILTERS: FILTERS.map(f => f[0]) };
})();
