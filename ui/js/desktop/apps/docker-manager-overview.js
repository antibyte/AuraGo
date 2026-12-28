/* Docker Manager overview: the cockpit section. A classic script (window.DockerManagerOverview) with no DOM work at load. Four parts under the KPI
   row: "needs attention" (insight.attention), the container grid ("fleet", insight.fleet, one cell per container, heat from the live CPU), compact
   stack cards and the activity feed (insight.foldEvents). create(deps) gets the deps of docker-manager.js and returns the section object
   {id, html, patch, live, loads, action, key, dispose}.
   Rules it keeps: html(snap) holds the structure only and is byte-identical while nothing structural changed (the root then does not touch the
   DOM, so the focus stays); every live number (heat, CPU and memory, curves, ages, relative times) is a slot that patch() and live() write in
   place, only when the text differs. Heat is set per cell from the live rings: no layout read per cell, no repaint per stats message.
   The pure helper tidyEvents is exported for the Node test. */
(function () {
    'use strict';

    const ATT_MAX = 8, EVENTS_SHOWN = 8, STACKS_MAX = 12, HOSTS_SHOWN = 3, SERVICES_MAX = 12, TIME_MS = 20000;
    const HEAT_RANGES = ['< 1 %', '1–5 %', '5–15 %', '15–40 %', '40–80 %', '≥ 80 %'];
    const EVENT_GLYPH = { start: 'play', stop: 'stop', die: 'stop', oom: 'alert', restart: 'restart', create: 'plus', destroy: 'remove', healthy: 'checkcircle', unhealthy: 'warning', starting: 'clock' };
    const REASON_KEY = { crashed: 'ovw_why_crashed', restarting: 'ovw_why_restarting', unhealthy: 'ovw_why_unhealthy', dead: 'ovw_why_dead' };

    // The stop event that Docker sends right after a die says nothing new when the exit was clean (the stop stays), and a die with an error
    // code says it better than the stop that follows (the die stays). Events are newest first, as the store keeps them.
    function tidyEvents(list) {
        const events = Array.isArray(list) ? list.filter(Boolean) : [];
        const idOf = e => String(e.host || '') + '/' + String(e.short_id || e.id || e.name || '');
        const near = (a, b) => b !== a && idOf(a) === idOf(b) && Math.abs((Number(a.t) || 0) - (Number(b.t) || 0)) <= 4000;
        return events.filter(e => {
            if (e.action === 'die') return !(Number(e.exit_code) === 0 && events.some(o => o.action === 'stop' && near(e, o)));
            if (e.action === 'stop') return !events.some(o => o.action === 'die' && Number(o.exit_code) !== 0 && near(e, o));
            return true;
        });
    }

    function create(deps) {
        const { t, esc, model, stackModel: sm, views, charts, insight, store, state, tip, lang } = deps;
        const nf = (() => { try { return new Intl.NumberFormat(lang); } catch (error) { return new Intl.NumberFormat(); } })();
        const plural = (() => { try { return new Intl.PluralRules(lang); } catch (error) { return new Intl.PluralRules(); } })();
        const num = value => nf.format(value);
        const glyph = views.glyph;
        const memos = { facts: model.memo(), att: model.memo(), fleet: model.memo(), stacks: model.memo(), storage: model.memo(), events: model.memo(), keys: model.memo(), ptones: model.memo() };
        const ac = new AbortController();
        const bound = new WeakSet();
        // What patch() and live() work on: the last snapshot, the indexes of the live slots (rebuilt only when the markup was replaced).
        let cur = null, seq = 0, lastHtml = '', htmlMode = 'single', lastAtt = [], lastEvents = [];
        let indexed = -1, cells = [], bySid = new Map(), cards = [], cardsBySid = new Map(), cellOrder = new Map(), loadsCache = null, prevSig = new Map();
        let activeKey = '', hoverCell = null, cross = null, timer = 0, mount = null, observer = null, seen = new Set(), seenTimer = 0;
        const ui = { allAtt: false, allEvents: false };

        // ---- small helpers -------------------------------------------------------------------------------------------------

        function ageWords(info) {
            if (info.less) return t('age_less');
            const form = plural.select(info.n), words = t('age_u_' + info.unit + '_' + (form === 'one' || form === 'few' ? form : 'other'), { count: num(info.n) });
            return info.about ? t('age_about', { age: words }) : words;
        }
        const agoText = info => (info ? t('ovw_ago', { age: ageWords(info) }) : '');
        function relative(ms) {
            const seconds = Math.max(0, Math.round((Date.now() - ms) / 1000));
            if (seconds < 10) return t('ovw_just_now');
            const [n, unit] = seconds < 60 ? [seconds, 'seconds'] : seconds < 3600 ? [Math.round(seconds / 60), 'minutes'] : seconds < 86400 ? [Math.round(seconds / 3600), 'hours'] : [Math.round(seconds / 86400), 'days'];
            return agoText({ n, unit, less: false, about: false });
        }
        const setText = (node, text) => { if (node && node.textContent !== text) node.textContent = text; };
        const isOk = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
        const last = list => (list.length ? list[list.length - 1] : null);
        const hostRows = snap => snap.hosts.map(host => host.id).join('|');

        // ---- derived data (memoised on the identity of what they come from) ---------------------------------------------------

        const facts = snap => memos.facts([snap.rows], () => {
            const out = { total: snap.rows.length, running: 0, stopped: 0, problem: 0 };
            for (const row of snap.rows) {
                if (model.matchesFilter(row.c, 'running')) out.running += 1;
                if (model.matchesFilter(row.c, 'stopped')) out.stopped += 1;
                if (model.matchesFilter(row.c, 'problem')) out.problem += 1;
            }
            return out;
        });
        function attentionOf(snap) {
            const sig = snap.scopeHosts.map(host => {
                const health = model.hostHealth(host, state.byHost[host.id]), listing = state.stacks[host.id];
                return [host.id, health.state, health.reason, listing && listing.error && listing.error.code].join(':');
            }).join('|') + '#' + state.ops.filter(entry => entry.op && entry.op.state === 'failed').map(entry => entry.op.id).join(',');
            return memos.att([snap.rows, sig], () => insight.attention(snap));
        }
        const storageOf = snap => memos.storage(snap.scopeHosts.map(host => state.df[host.id]), () => {
            const list = snap.scopeHosts.map(host => state.df[host.id]).filter(entry => entry && entry.df).map(entry => entry.df);
            return list.length ? insight.storage(list) : null;
        });
        function fleetOf(snap) {
            return memos.fleet([snap.rows, snap.multi, hostRows(snap)], () => {
                const labels = new Map();
                for (const row of snap.rows) labels.set(row.key, { name: model.containerName(row.c), status: views.statusLabel(model.statusOf(row.c)) });
                return { fleet: insight.fleet(snap.rows, { multi: snap.multi, hostOrder: snap.hosts.map(host => host.id) }), labels };
            });
        }
        function stacksOf(snap, att) {
            return memos.stacks([att, state.scope].concat(snap.scopeHosts.map(host => state.stacks[host.id] && state.stacks[host.id].listing)), () => {
                const problem = new Set(att.filter(item => item.key && item.stack).map(item => item.hostId + '/' + item.stack));
                // Managed stacks and external compose projects count and show alike (the rail counts both).
                const entryOf = row => row.stack || row.project;
                const rows = sm.stackRows(snap.hosts, state.stacks, state.scope).concat(sm.externalRows(snap.hosts, state.stacks, state.scope)).map(row => ({ row, rank: problem.has(row.key) || entryOf(row).status === 'error' || entryOf(row).status === 'partial' ? 0 : 1 }));
                rows.sort((a, b) => a.rank - b.rank || model.compareText(entryOf(a.row).name, entryOf(b.row).name) || model.compareText(a.row.hostName, b.row.hostName));
                return { total: rows.length, list: rows.slice(0, STACKS_MAX).map(item => item.row) };
            });
        }
        function eventsOf() {
            return memos.events([state.events[0], state.events.length], () => insight.foldEvents(tidyEvents(state.events), { max: insight.ACTIVITY_MAX }));
        }
        // "host/12-char id" -> the key of the row (the drawer needs the full id), for the events.
        const shortIndex = snap => memos.keys([snap.rows], () => new Map(snap.rows.map(row => [row.hostId + '/' + String(row.c.id || '').slice(0, 12), row.key])));

        // ---- markup ----------------------------------------------------------------------------------------------------------

        function skeleton() {
            const block = cls => '<div class="dm-ov-skel ' + cls + '"></div>';
            return '<div class="dm-ov is-loading" role="status" aria-busy="true"><span class="dm-sr-only">' + esc(t('loading')) + '</span>'
                + '<div class="dm-ov-kpis">' + [1, 2, 3, 4, 5].map(() => block('dm-ov-skel-tile')).join('') + '</div>'
                + '<div class="dm-ov-main">' + block('dm-ov-skel-card') + block('dm-ov-skel-card') + '</div>'
                + '<div class="dm-ov-cards">' + [1, 2, 3].map(() => block('dm-ov-skel-stack')).join('') + '</div></div>';
        }

        const tileLabel = (name, glyphName) => '<span class="dm-tile-label dm-ov-label">' + (glyphName ? glyph(glyphName) : '') + '<span>' + esc(name) + '</span></span>';
        const dash = '–';

        function kpiHtml(snap, f, att, storage) {
            // The tile counts what the attention list shows (containers, unreachable hosts, failed operations), so the number and the list agree.
            const bad = att.some(item => item.tone === 'bad'), tone = att.length > 0 ? (bad ? 'bad' : 'warn') : '';
            const running = '<button type="button" class="dm-tile dm-ov-tile" data-ov-tile="running" data-action="ov-go" data-go="running" data-focus-id="ovt:running">' + tileLabel(t('filter_running'), 'play')
                + '<span class="dm-ov-big"><span class="dm-tile-value">' + esc(num(f.running)) + '</span><span class="dm-ov-of">/ ' + esc(num(f.total)) + '</span></span>'
                + '<span class="dm-tile-sub">' + esc(!f.total ? t('empty_title') : f.stopped > 0 ? t('ovw_running_sub', { count: num(f.stopped) }) : t('ovw_running_all')) + '</span>'
                + '<span class="dm-ov-bar">' + charts.segments([{ id: 'running', value: f.running }, { id: 'other', value: Math.max(0, f.total - f.running - f.stopped) }, { id: 'stopped', value: f.stopped }], { total: f.total, height: 6, label: t('count_running_total', { running: f.running, total: f.total }) }) + '</span></button>';
            const problems = '<button type="button" class="dm-tile dm-ov-tile" data-ov-tile="problems"' + (tone ? ' data-tone="' + tone + '"' : '') + ' data-action="ov-go" data-go="problem" data-focus-id="ovt:problem">'
                + tileLabel(t('filter_problem'), att.length > 0 ? (bad ? 'xcircle' : 'warning') : 'checkcircle')
                + '<span class="dm-ov-big"><span class="dm-tile-value">' + esc(num(att.length)) + '</span></span>'
                + '<span class="dm-tile-sub">' + esc(att.length > 0 ? t('ovw_problems_look') : !f.total ? t('ov_none') : t('ovw_problems_ok')) + '</span>' + breakdown(att) + '</button>';
            return '<div class="dm-ov-kpis">' + running + problems + loadTile('cpu', snap) + loadTile('mem', snap) + storageTile(storage) + '</div>';
        }

        // How the problems split: "2 Crashed", "1 Restarting" ... (only the kinds that occur).
        function breakdown(att) {
            const count = {};
            for (const item of att) if (item.key || item.kind === 'host_unreachable') count[item.kind] = (count[item.kind] || 0) + 1;
            const label = { crashed: t('ovw_kind_crashed'), restarting: t('status_restarting'), unhealthy: t('status_unhealthy'), dead: t('status_dead'), host_unreachable: t(plural.select(count.host_unreachable || 0) === 'one' ? 'ovw_kind_hosts_down_one' : 'ovw_kind_hosts_down') };
            const parts = Object.keys(label).filter(kind => count[kind]).map(kind => '<span class="dm-ov-bd"><b>' + esc(num(count[kind])) + '</b> ' + esc(label[kind]) + '</span>');
            return parts.length ? '<span class="dm-ov-breakdown">' + parts.join('') + '</span>' : '';
        }

        // CPU or memory. One host in scope: big number and a curve that fills the tile; several: one meter row per host (three at most).
        function loadTile(kind, snap) {
            const label = kind === 'cpu' ? t('gauge_cpu') : t('gauge_ram');
            if (htmlMode === 'multi') {
                const hosts = snap.scopeHosts, rows = hosts.slice(0, HOSTS_SHOWN).map(host => '<div class="dm-ov-hrow" data-ov-hrow="' + esc(host.id) + '"><span class="dm-ov-hname"><span class="dm-chip-dot" data-host-color="' + esc(model.colorOf(host.color)) + '" aria-hidden="true"></span><span>' + esc(host.name) + '</span></span>'
                    + '<span class="dm-ov-hmeter" data-ov-hmeter></span><span class="dm-ov-hval" data-ov-hval>' + dash + '</span></div>').join('');
                const more = hosts.length > HOSTS_SHOWN ? '<span class="dm-tile-sub">' + esc(t('ovw_hosts_more', { count: num(hosts.length - HOSTS_SHOWN) })) + '</span>' : '';
                return '<div class="dm-tile dm-ov-tile is-hosts" data-ov-tile="' + kind + '" data-series="' + kind + '">' + tileLabel(label, kind === 'cpu' ? 'cpu' : 'memory') + '<div class="dm-ov-hrows">' + rows + '</div>' + more + '</div>';
            }
            return '<div class="dm-tile dm-ov-tile has-curve" data-ov-tile="' + kind + '">' + tileLabel(label, kind === 'cpu' ? 'cpu' : 'memory')
                + '<span class="dm-ov-big"><span class="dm-tile-value" data-ov-val>' + dash + '</span></span><span class="dm-tile-sub" data-ov-sub>' + esc(t('gauge_waiting')) + '</span>'
                + '<div class="dm-ov-curve" data-ov-curve="' + kind + '" data-series="' + (kind === 'cpu' ? 'cpu' : 'mem') + '"><span class="dm-ov-chart" data-ov-chart></span><span class="dm-ov-cross" data-ov-cross data-tip-cb="ov-cross" hidden></span></div></div>';
        }

        function storageTile(storage) {
            const parts = storage ? storage.parts.map(part => ({ id: part.id, value: part.size, label: t('ovw_seg_' + part.id), text: charts.bytes(part.size, lang) })) : [];
            const bar = charts.segments(parts, { legend: !!storage, label: t('gauge_disk'), height: 8 });
            const sub = storage ? (storage.reclaimable > 0 ? t('ovw_storage_free', { size: charts.bytes(storage.reclaimable, lang) }) : t('ovw_storage_nothing')) : t('ovw_storage_unknown');
            return '<button type="button" class="dm-tile dm-ov-tile dm-ov-storage" data-ov-tile="storage" data-action="ov-go" data-go="images" data-focus-id="ovt:storage">' + tileLabel(t('gauge_disk'), 'volumes')
                + '<span class="dm-ov-big"><span class="dm-tile-value">' + esc(storage ? charts.bytes(storage.total, lang) : dash) + '</span></span>' + bar + '<span class="dm-tile-sub">' + esc(sub) + '</span></button>';
        }

        // The lead action (start, restart, retry, prepare) shows glyph and label; the others are icon-only with a tooltip (all of them below 400 px, in CSS).
        function actionButton(action, label, glyphName, attrs, focusId, aria, lead) {
            return '<button type="button" class="dm-btn dm-ov-act' + (lead ? ' is-lead' : '') + '" data-action="' + action + '" ' + attrs + ' data-tip="' + esc(label) + '" data-focus-id="' + esc(focusId) + '" aria-label="' + esc(aria) + '">' + glyph(glyphName) + '<span>' + esc(label) + '</span></button>';
        }
        function attentionRow(item, snap) {
            const key = esc(item.key), hostAttr = 'data-host-id="' + esc(item.hostId) + '"', host = snap.hosts.find(h => h.id === item.hostId);
            const stackKey = item.stack ? item.hostId + '/' + item.stack : '';
            let name;
            if (item.key) name = '<button type="button" class="dm-ov-aname" data-action="open-container" data-row-key="' + key + '" data-focus-id="att:' + key + '">' + esc(item.name) + '</button>';
            else if (item.kind === 'op_failed' && stackKey) name = '<button type="button" class="dm-ov-aname" data-action="open-stack" data-stack-key="' + esc(stackKey) + '" data-focus-id="att:' + esc(item.id) + '">' + esc(item.name) + '</button>';
            else name = '<span class="dm-ov-aname is-plain">' + esc(item.name) + '</span>';
            const chip = snap.multi && item.key ? views.chip(item.hostName, item.hostColor) : '';
            const code = item.code === null || item.code === undefined ? 0 : item.code;
            const reasonKey = item.requestedStop ? 'status_requested_stop_code' : REASON_KEY[item.kind];
            const reason = reasonKey ? t(reasonKey, { code }) : item.kind === 'host_unreachable' ? views.reasonText(item.reason)
                : item.kind === 'host_not_prepared' ? t('error_host_not_prepared') : t('ovw_why_op', { op: t('op_kind_' + item.reason) });
            const acts = [];
            for (const action of item.actions) {
                const label = action === 'open' ? t('action_open_details') : '';
                if (action === 'logs' && item.key) acts.push(actionButton('logs', t('action_logs'), 'logs', 'data-row-key="' + key + '"', 'attact:' + item.key + ':logs', t('row_action_label', { action: t('action_logs'), name: item.name })));
                else if ((action === 'start' || action === 'restart') && item.key && snap.canMutate) {
                    const busy = state.busy.has(item.key), glyphName = action === 'start' ? 'play' : 'restart';
                    acts.push(actionButton('act', t('action_' + action), glyphName, 'data-act="' + action + '" data-row-key="' + key + '"' + (busy ? ' disabled aria-busy="true"' : ''), 'attact:' + item.key + ':' + action, t('row_action_label', { action: t('action_' + action), name: item.name }), true));
                } else if (action === 'retry' && !item.key && item.kind === 'host_unreachable') acts.push(actionButton('retry-host', t('banner_retry'), 'refresh', hostAttr, 'attact:' + item.id + ':retry', t('banner_retry') + ' ' + item.name, true));
                else if (action === 'edit' && snap.canEditHosts && host && !host.builtin) acts.push(actionButton('edit-host', t('host_edit'), 'edit', hostAttr, 'attact:' + item.id + ':edit', t('host_edit_title') + ' ' + item.name));
                else if (action === 'prepare' && snap.canMutate) acts.push(actionButton('prepare-host', t('prepare_button'), 'deploy', hostAttr, 'attact:' + item.id + ':prep', t('prepare_button') + ' ' + item.name, true));
                else if (action === 'open' && stackKey) acts.push(actionButton('open-stack', label, 'stacks', 'data-stack-key="' + esc(stackKey) + '"', 'attact:' + item.id + ':open', label + ' ' + item.name));
            }
            return '<li class="dm-ov-arow" data-tone="' + esc(item.tone) + '" data-kind="' + esc(item.kind) + '">' + views.mark(item.tone) + '<div class="dm-ov-abody"><div class="dm-ov-aline">' + name + chip + (item.age ? '<span class="dm-ov-age" data-aid="' + esc(item.id) + '"></span>' : '') + '</div>'
                + '<div class="dm-ov-areason"' + (item.message ? ' data-tip="' + esc(item.message) + '"' : '') + '>' + esc(reason) + '</div></div>'
                + '<div class="dm-ov-aacts">' + acts.join('') + '</div></li>';
        }
        function attentionCard(att, snap) {
            const shown = ui.allAtt ? att : att.slice(0, ATT_MAX);
            const toggle = att.length > ATT_MAX ? '<button type="button" class="dm-link-btn dm-ov-more" data-action="ov-att-toggle" data-focus-id="ov-att-toggle">' + esc(ui.allAtt ? t('ovw_show_less') : t('ovw_show_all', { count: num(att.length) })) + '</button>' : '';
            return '<section class="dm-card dm-ov-att" aria-labelledby="' + deps.uid + '-ov-att"><header class="dm-ov-head"><h3 id="' + deps.uid + '-ov-att">' + esc(t('ovw_att_title')) + '</h3><span class="dm-ov-count">' + esc(num(att.length)) + '</span></header>'
                + '<ul class="dm-ov-alist">' + shown.map(item => attentionRow(item, snap)).join('') + '</ul>' + toggle + '</section>';
        }

        // A small host-coloured dot with the host name as tooltip and for screen readers: calmer than a chip on every group.
        const hostDot = (name, color) => '<span class="dm-fgroup-host" data-tip="' + esc(name) + '"><span class="dm-chip-dot" data-host-color="' + esc(model.colorOf(color)) + '" aria-hidden="true"></span><span class="dm-sr-only">' + esc(name) + '</span></span>';
        // More than 50 running containers on one host: the stats stream covers 50 per host, the others have no value ("Ohne Messwert", not "Noch keine Daten").
        const overCap = snap => { const n = new Map(); for (const row of snap.rows) if (model.matchesFilter(row.c, 'running')) n.set(row.hostId, (n.get(row.hostId) || 0) + 1); return [...n.values()].some(count => count > 50); };

        function fleetCard(snap, data, f) {
            const { fleet, labels } = data;
            const groups = fleet.groups.map(group => {
                const head = '<div class="dm-fgroup-head"><span class="dm-fgroup-name">' + esc(group.kind === 'project' ? group.project : t('group_single')) + '</span>' + (snap.multi && group.kind === 'project' && group.hostName ? hostDot(group.hostName, group.hostColor) : '') + '</div>';
                const list = group.cells.map(cell => {
                    const info = labels.get(cell.key) || { name: cell.name, status: '' }, label = info.name + (info.status ? ', ' + info.status : '');
                    return '<button type="button" class="dm-fcell" data-ov-cell data-action="ov-cell" data-row-key="' + esc(cell.key) + '" data-host="' + esc(cell.hostId) + '" data-cid="' + esc(cell.id) + '" data-state="' + cell.state + '" data-tone="' + esc(cell.tone) + '" tabindex="-1" data-focus-id="cell:' + esc(cell.key) + '" data-tip-cb="ov-cell" aria-label="' + esc(label) + '">'
                        + (cell.glyph ? glyph(cell.glyph) : '') + '</button>';
                }).join('');
                return '<div class="dm-fgroup" role="group" aria-label="' + esc(group.kind === 'project' ? group.project : t('group_single')) + '">' + head + '<div class="dm-fcells">' + list + '</div></div>';
            }).join('');
            const more = fleet.hidden > 0 ? '<div class="dm-fgroup"><div class="dm-fgroup-head"><span class="dm-fgroup-name">&nbsp;</span></div><div class="dm-fcells"><button type="button" class="dm-fcell is-more" data-action="ov-containers" data-focus-id="ov-fleet-more" aria-label="' + esc(t('ovw_fleet_more', { count: num(fleet.hidden) })) + '">+' + esc(num(fleet.hidden)) + '</button></div></div>' : '';
            const legend = '<div class="dm-fleg" aria-label="' + esc(t('ovw_heat_label')) + '"><span class="dm-fleg-heat"><span class="dm-fleg-text">' + esc(t('ovw_heat_idle')) + '</span>'
                + HEAT_RANGES.map((range, step) => '<span class="dm-fcell is-legend" data-state="run" data-heat="' + step + '" data-tip="' + esc(t('ovw_heat_tip', { range })) + '"></span>').join('') + '<span class="dm-fleg-text">' + esc(t('ovw_heat_busy')) + '</span></span>'
                + '<span class="dm-fleg-item"><span class="dm-fcell is-legend" data-state="run"></span>' + esc(overCap(snap) ? t('ovw_leg_nomeasure') : t('ovw_leg_nodata')) + '</span>'
                + '<span class="dm-fleg-item"><span class="dm-fcell is-legend" data-state="stopped"></span>' + esc(t('filter_stopped')) + '</span>'
                + '<span class="dm-fleg-item"><span class="dm-fcell is-legend" data-state="paused">' + glyph('pause') + '</span>' + esc(t('status_paused')) + '</span>'
                + '<span class="dm-fleg-item"><span class="dm-fcell is-legend" data-state="problem" data-tone="warn">' + glyph('warning') + '</span>' + esc(t('ovw_leg_problem')) + '</span></div>';
            const body = groups ? '<div class="dm-fleet" data-fleet>' + groups + more + '</div>' : '<p class="dm-ov-quiet">' + esc(allDown(snap) ? t('ovw_down_nodata') : t('empty_title')) + '</p>';
            return '<section class="dm-card dm-ov-fleet" aria-labelledby="' + deps.uid + '-ov-fleet"><header class="dm-ov-head"><h3 id="' + deps.uid + '-ov-fleet">' + esc(t('nav_containers')) + '</h3><span class="dm-ov-sub">'
                + esc(t('count_running_total', { running: f.running, total: f.total })) + '</span></header>' + body + (groups ? legend : '') + '</section>';
        }

        // "host|compose project" -> the tone of each of its containers (the Stacks section reads the same containers the same way).
        const projectTones = snap => memos.ptones([snap.rows], () => {
            const index = new Map();
            for (const r of snap.rows) {
                const project = r.c && r.c.compose_project;
                if (!project) continue;
                const key = r.hostId + '|' + project;
                if (!index.has(key)) index.set(key, []);
                index.get(key).push(model.statusOf(r.c).tone);
            }
            return index;
        });
        // Every host in scope failed: there is nothing to list, and "no stacks" or "no containers" would be a statement about hosts we could not ask.
        const allDown = snap => snap.scopeHosts.length > 0 && snap.scopeHosts.every(host => model.hostHealth(host, state.byHost[host.id]).state === 'error');
        function stackCard(row, snap) {
            const external = !row.stack, s = Object.assign({ services: { total: 0, running: 0 }, ports: [], container_ids: [] }, row.stack || row.project), status = sm.stackStatusId(s);
            const found = (projectTones(snap).get(row.hostId + '|' + s.name) || []), tones = sm.serviceTones(found, s), tone = sm.shownTone(s, tones);
            const segs = tones.slice(0, SERVICES_MAX).map(item => '<i data-tone="' + item + '"></i>').join('');
            const op = !external && s.operation && s.operation.kind ? t('op_kind_' + s.operation.kind) : '';
            const word = op || (status === 'running' ? '' : t('stack_status_' + status));
            const mark = !op && (status === 'error' || tone === 'bad') ? glyph('xcircle') : !op && status === 'partial' ? glyph('warning') : '';
            const sub = s.services.total ? t('count_running_total', { running: s.services.running, total: s.services.total }) : t('stack_no_services');
            const ids = (Array.isArray(s.container_ids) ? s.container_ids : []).map(id => String(id).slice(0, 12)).join(',');
            return '<article class="dm-card dm-ov-stack" data-ov-stack="' + esc(row.key) + '" data-host="' + esc(row.hostId) + '" data-ids="' + esc(ids) + '" data-tone="' + tone + '"' + (op ? ' data-busy="true"' : '') + '>'
                + '<button type="button" class="dm-ov-stack-main" data-action="' + (external ? 'open-project' : 'open-stack') + '" data-stack-key="' + esc(row.key) + '" data-host-id="' + esc(row.hostId) + '" data-project="' + esc(s.name) + '" data-focus-id="ovs:' + esc(row.key) + '" aria-label="' + esc(s.name + ', ' + sub) + '">'
                + '<span class="dm-ov-stack-head"><span class="dm-ov-stack-name">' + esc(s.name) + '</span>' + (snap.multi ? views.chip(row.hostName, model.colorOf(row.hostColor)) : '') + (word ? '<span class="dm-ov-stack-status' + (op ? ' is-op' : '') + '">' + mark + esc(word) + '</span>' : '') + '</span>'
                + '<span class="dm-ov-svcs dm-sbar" aria-hidden="true">' + segs + '</span>'
                + '<span class="dm-ov-stack-figs"><span class="dm-ov-fig"><span class="dm-ov-fig-l">' + esc(t('gauge_cpu')) + '</span><span class="dm-ov-fig-v" data-ov-scpu>' + dash + '</span></span>'
                + '<span class="dm-ov-fig"><span class="dm-ov-fig-l">' + esc(t('col_ram')) + '</span><span class="dm-ov-fig-v" data-ov-smem>' + dash + '</span></span><span class="dm-ov-spark" data-series="cpu" data-ov-schart></span></span></button></article>';
        }
        function stacksBlock(snap, data) {
            if (!data.total) {
                if (allDown(snap)) return '<section class="dm-card dm-ov-stacks-empty"><span class="dm-ov-quiet">' + esc(t('ovw_down_nodata')) + '</span></section>';
                if (!snap.canMutate) return '';
                return '<section class="dm-card dm-ov-stacks-empty"><span class="dm-ov-quiet">' + esc(t('empty_stacks_title')) + '</span><button type="button" class="dm-btn" data-action="new-stack" data-focus-id="ov-new-stack">' + glyph('plus') + '<span>' + esc(t('new_stack')) + '</span></button></section>';
            }
            return '<section class="dm-ov-sec" aria-labelledby="' + deps.uid + '-ov-stacks"><header class="dm-ov-head is-flat"><h3 id="' + deps.uid + '-ov-stacks">' + esc(t('group_stacks')) + '</h3><span class="dm-ov-count">' + esc(num(data.total)) + '</span>'
                + '<button type="button" class="dm-ov-link" data-action="pick-section" data-section="stacks" data-focus-id="ov-all-stacks">' + esc(t('ovw_stacks_all')) + glyph('chevron') + '</button></header>'
                + '<div class="dm-ov-cards">' + data.list.map(row => stackCard(row, snap)).join('') + '</div></section>';
        }

        function eventLine(event, snap) {
            const name = event.name, code = event.code;
            let text, tone = '', glyphKey = EVENT_GLYPH[event.action] || 'activity';
            switch (event.action) {
                case 'start': text = t('ovw_ev_start', { name }); break;
                case 'stop': text = t('ovw_ev_stop', { name }); break;
                case 'die': if (code !== null && code !== 0) { text = t('ovw_ev_die_code', { name, code }); tone = 'bad'; glyphKey = 'xcircle'; } else text = t('ovw_ev_die', { name }); break;
                case 'oom': text = t('ovw_ev_oom', { name }); tone = 'bad'; break;
                case 'restart': text = t('ovw_ev_restart', { name }); break;
                case 'create': text = t('ovw_ev_create', { name }); break;
                case 'destroy': text = t('ovw_ev_destroy', { name }); break;
                case 'health_status': text = event.health === 'healthy' ? t('ovw_ev_healthy', { name }) : event.health === 'unhealthy' ? t('ovw_ev_unhealthy', { name }) : t('ovw_ev_starting', { name }); glyphKey = EVENT_GLYPH[event.health] || 'activity'; if (event.health === 'unhealthy') tone = 'warn'; break;
                default: text = name;
            }
            return { text, tone, glyphKey };
        }
        function activityCard(snap, events) {
            const keys = shortIndex(snap), shown = ui.allEvents ? events : events.slice(0, EVENTS_SHOWN);
            const lines = shown.map(event => {
                const line = eventLine(event, snap), rowKey = keys.get(event.host + '/' + event.id) || '', host = snap.hosts.find(h => h.id === event.host);
                const inner = '<span class="dm-ov-evglyph"' + (line.tone ? ' data-tone="' + line.tone + '"' : '') + '>' + glyph(line.glyphKey) + '</span><span class="dm-ov-evtext">' + esc(line.text) + (event.count > 1 ? ' <span class="dm-ov-evn">' + esc(t('ovw_ev_times', { count: num(event.count) })) + '</span>' : '') + '</span>'
                    + (snap.multi && host ? views.chip(host.name, model.colorOf(host.color)) : '') + '<time class="dm-ov-evtime" data-ts="' + event.t + '"></time>';
                return '<li>' + (rowKey ? '<button type="button" class="dm-ov-ev" data-action="open-container" data-row-key="' + esc(rowKey) + '" data-focus-id="ev:' + esc(event.key) + '">' + inner + '</button>' : '<div class="dm-ov-ev">' + inner + '</div>') + '</li>';
            }).join('');
            const toggle = events.length > EVENTS_SHOWN ? '<button type="button" class="dm-link-btn dm-ov-more" data-action="ov-act-toggle" data-focus-id="ov-act-toggle">' + esc(ui.allEvents ? t('ovw_show_less') : t('ovw_show_all', { count: num(events.length) })) + '</button>' : '';
            return '<section class="dm-card dm-ov-activity" aria-labelledby="' + deps.uid + '-ov-act"><header class="dm-ov-head"><h3 id="' + deps.uid + '-ov-act">' + esc(t('ovw_act_title')) + '</h3></header>'
                + (events.length ? '<ul class="dm-ov-evlist">' + lines + '</ul>' + toggle : '<p class="dm-ov-quiet">' + esc(t('ovw_act_empty')) + '</p>') + '</section>';
        }

        // html() is called on every paint of the app: while none of the inputs it reads changed (by identity), the previous string comes back.
        let htmlDeps = null, htmlOut = '';
        function inputsOf(snap) {
            const s = snap.state, list = [snap.rows, snap.hosts, snap.scopeHosts, snap.multi, snap.canMutate, snap.canEditHosts, s.disabled, s.hostsLoaded, s.hostsFailed, state.scope, state.events[0], state.events.length, ui.allAtt, ui.allEvents, lang,
                state.ops.filter(entry => entry.op && entry.op.state === 'failed').map(entry => entry.op.id).join(','), [...state.busy].join(',')];
            for (const host of snap.scopeHosts) {
                const entry = state.byHost[host.id], listing = state.stacks[host.id], df = state.df[host.id];
                list.push(entry, listing, listing && listing.listing, listing && listing.error, df, df && df.df, host.status, entry && entry.error);
            }
            return list;
        }
        function html(snap) {
            cur = snap;
            const inputs = inputsOf(snap);
            if (htmlDeps && htmlDeps.length === inputs.length && htmlDeps.every((value, index) => value === inputs[index])) return htmlOut;
            htmlOut = build(snap);
            htmlDeps = inputs;
            return htmlOut;
        }
        function build(snap) {
            const s = snap.state;
            if (s.disabled || (!s.hostsLoaded && s.hostsFailed)) return commit('<div class="dm-ov dm-ov-gate">' + views.gate(snap) + '</div>');
            if (!s.hostsLoaded || (!snap.rows.length && snap.scopeHosts.some(host => !s.byHost[host.id]))) return commit(skeleton());
            htmlMode = snap.scopeHosts.length > 1 ? 'multi' : 'single';
            const f = facts(snap), att = attentionOf(snap), stackData = stacksOf(snap, att), storage = storageOf(snap);
            if (!snap.rows.length && !stackData.total && !att.length) {
                const button = snap.canMutate ? '<button type="button" class="dm-btn is-primary" data-action="new-stack" data-focus-id="ov-new-stack">' + glyph('plus') + '<span>' + esc(t('new_stack')) + '</span></button>' : '';
                return commit('<div class="dm-ov dm-ov-gate"><div class="dm-empty-inner">' + glyph('containers', 'dm-empty-glyph') + '<h3>' + esc(t('empty_title')) + '</h3><p>' + esc(snap.multi ? t('empty_all_body') : t('empty_body')) + '</p>' + button + '</div></div>');
            }
            lastAtt = att;
            lastEvents = eventsOf();
            const calm = !att.length, data = fleetOf(snap);
            const main = '<div class="dm-ov-main' + (calm ? ' is-calm' : '') + '">' + (calm ? '<p class="dm-ov-calm">' + glyph('checkcircle') + '<span>' + esc(t('ovw_att_ok')) + '</span></p>' : attentionCard(att, snap)) + fleetCard(snap, data, f) + '</div>';
            return commit('<div class="dm-ov" data-ov-mode="' + htmlMode + '">' + kpiHtml(snap, f, att, storage) + main + stacksBlock(snap, stackData) + activityCard(snap, lastEvents) + '</div>');
        }
        function commit(markup) {
            if (markup !== lastHtml) { lastHtml = markup; seq += 1; }
            return markup;
        }

        // ---- live slots ------------------------------------------------------------------------------------------------------

        function reindex(el) {
            indexed = seq;
            delete el.dataset.hostSig;
            cells = []; bySid = new Map(); cellOrder = new Map(); cards = []; cardsBySid = new Map(); loadsCache = null;
            watchGroups(el);
            for (const node of el.querySelectorAll('[data-ov-cell]')) {
                const o = { el: node, group: node.closest('.dm-fgroup'), host: node.dataset.host, id: node.dataset.cid, key: node.dataset.rowKey, run: node.dataset.state === 'run', sig: node.dataset.state + '/' + node.dataset.tone, heat: '' };
                cellOrder.set(node, cells.length);
                cells.push(o);
                bySid.set(o.host + '/' + o.id, o);
            }
            for (const node of el.querySelectorAll('[data-ov-stack]')) {
                const card = { el: node, host: node.dataset.host, ids: node.dataset.ids ? node.dataset.ids.split(',') : [], cpu: node.querySelector('[data-ov-scpu]'), mem: node.querySelector('[data-ov-smem]'), chart: node.querySelector('[data-ov-schart]'), sig: '' };
                cards.push(card);
                for (const id of card.ids) { const key = card.host + '/' + id, list = cardsBySid.get(key); if (list) list.push(card); else cardsBySid.set(key, [card]); }
            }
            // A cell that changed state since the last markup pulses once (the CSS plays it only when animations are on).
            const next = new Map();
            for (const o of cells) {
                const before = prevSig.get(o.key);
                if (before !== undefined && before !== o.sig) { o.el.classList.remove('is-pulse'); o.el.classList.add('is-pulse'); }
                next.set(o.key, o.sig);
            }
            prevSig = next;
            const active = cells.find(o => o.key === activeKey) || cells[0];
            if (active) { active.el.tabIndex = 0; activeKey = active.key; }
        }

        // Which groups of the grid are on screen (the grid scrolls inside its card, the page scrolls around it): one observer entry per group, not a rect per cell.
        // loads() asks for the cells of those groups first; a change is reported (debounced) after the scrolling has stopped.
        function watchGroups(el) {
            if (observer) observer.disconnect();
            observer = null;
            seen = new Set();
            if (typeof IntersectionObserver !== 'function') return;
            observer = new IntersectionObserver(entries => {
                let changed = false;
                for (const entry of entries) {
                    if (entry.isIntersecting === seen.has(entry.target)) continue;
                    changed = true;
                    if (entry.isIntersecting) seen.add(entry.target); else seen.delete(entry.target);
                }
                if (!changed) return;
                clearTimeout(seenTimer);
                seenTimer = setTimeout(() => { loadsCache = null; deps.repaint(); }, 150);
            });
            for (const group of el.querySelectorAll('.dm-fgroup')) observer.observe(group);
        }

        function paintCell(o) {
            if (!o.run) return;
            const ring = store.liveRing(o.host, o.id), point = last(ring), step = point && isOk(point.cpu) ? insight.heat(point.cpu) : null, value = step === null ? '' : String(step);
            if (o.heat === value) return;
            o.heat = value;
            if (value === '') o.el.removeAttribute('data-heat'); else o.el.dataset.heat = value;
        }
        function paintCard(card) {
            const run = card.ids.filter(id => bySid.has(card.host + '/' + id));
            if (!run.length) return;
            const sum = insight.sumRings(card.ids.map(id => store.liveRing(card.host, id))), point = last(sum), sig = sum.length + ':' + (point ? point.t : 0);
            if (sig === card.sig) return;
            card.sig = sig;
            setText(card.cpu, point && isOk(point.cpu) ? charts.percent(point.cpu, lang) : dash);
            setText(card.mem, point && isOk(point.mem) ? charts.bytes(point.mem, lang) : dash);
            if (card.chart) card.chart.innerHTML = point ? charts.areaChart(charts.series(sum, 'cpu'), { width: 120, height: 32, window: 60, floor: 10, grid: 0, series: 'cpu' }) : '';
        }

        const hostLast = hostId => { const ring = store.hostRing(hostId); return { ring, point: last(ring) || store.liveHostStats(hostId) }; };
        // The curve always spans the whole tile: the samples stretch over the width (one sample is drawn as a flat line); the faint baseline of the CSS stays under it.
        function curveHtml(ring, kind) {
            const list = ring.length === 1 ? [ring[0], ring[0]] : ring, window = Math.max(2, list.length);
            const values = list.map(p => (kind === 'cpu' ? (isOk(p.cpu) ? p.cpu : null) : (isOk(p.mem_used) ? p.mem_used : null))), times = list.map(p => p.t);
            return charts.areaChart(values, kind === 'cpu'
                ? { width: 240, height: 64, window, floor: 10, grid: 0, series: 'cpu', unit: 'percent', times }
                : { width: 240, height: 64, window, max: (last(ring) && last(ring).mem_total) || undefined, grid: 0, series: 'mem', unit: 'bytes', times });
        }
        function paintHosts(el, only) {
            if (!cur) return;
            if (htmlMode === 'single') {
                const host = cur.scopeHosts[0];
                if (!host || (only && !only.has(host.id))) return;
                const { ring, point } = hostLast(host.id), sig = host.id + ':' + ring.length + ':' + (point ? point.t : 0);
                if (el.dataset.hostSig === sig) return;
                el.dataset.hostSig = sig;
                const cpuOk = point && isOk(point.cpu), memOk = point && point.mem_total > 0 && isOk(point.mem_used);
                const cpu = el.querySelector('[data-ov-tile="cpu"]'), mem = el.querySelector('[data-ov-tile="mem"]');
                if (cpu) {
                    setText(cpu.querySelector('[data-ov-val]'), cpuOk ? charts.percent(point.cpu, lang) : dash);
                    setText(cpu.querySelector('[data-ov-sub]'), point && point.partial ? t('gauge_partial', { sampled: point.sampled, running: point.running }) : point && point.ncpu > 0 ? t('ovw_cores', { count: num(point.ncpu) }) : t('gauge_waiting'));
                    const chart = cpu.querySelector('[data-ov-chart]');
                    if (chart) chart.innerHTML = curveHtml(ring, 'cpu');
                }
                if (mem) {
                    setText(mem.querySelector('[data-ov-val]'), memOk ? charts.bytes(point.mem_used, lang) : dash);
                    setText(mem.querySelector('[data-ov-sub]'), memOk ? t('ovw_mem_sub', { total: charts.bytes(point.mem_total, lang), percent: charts.percent(point.mem_used / point.mem_total * 100, lang) }) : t('gauge_waiting'));
                    const chart = mem.querySelector('[data-ov-chart]');
                    if (chart) chart.innerHTML = curveHtml(ring, 'mem');
                }
                return;
            }
            for (const row of el.querySelectorAll('[data-ov-hrow]')) {
                const hostId = row.dataset.ovHrow;
                if (only && !only.has(hostId)) continue;
                const { point } = hostLast(hostId), kind = row.closest('[data-ov-tile]').dataset.ovTile, name = row.querySelector('.dm-ov-hname').textContent;
                // A host that does not answer has no current values (what the ring still holds is stale): "No data" instead of meters.
                const host = cur.scopeHosts.find(item => item.id === hostId), failed = !!host && model.hostHealth(host, state.byHost[hostId]).state === 'error';
                if (failed) {
                    if (row.dataset.sig === 'f') continue;
                    row.dataset.sig = 'f';
                    row.querySelector('[data-ov-hmeter]').innerHTML = '<span class="dm-ov-nodata">' + esc(t('ovw_no_data')) + '</span>';
                    row.querySelector('[data-ov-hval]').hidden = true;
                    row.removeAttribute('data-tip');
                    continue;
                }
                const ok = kind === 'cpu' ? point && isOk(point.cpu) : point && point.mem_total > 0 && isOk(point.mem_used);
                const percent = ok ? (kind === 'cpu' ? point.cpu : point.mem_used / point.mem_total * 100) : -1;
                const text = ok ? charts.percent(percent, lang) : dash, sig = ok ? point.t + ':' + text : 'x';
                if (row.dataset.sig === sig) continue;
                row.dataset.sig = sig;
                row.querySelector('[data-ov-hval]').hidden = false;
                row.querySelector('[data-ov-hmeter]').innerHTML = charts.meter(percent, 100, { unit: 'percent', label: name + ' ' + (kind === 'cpu' ? t('gauge_cpu') : t('gauge_ram')), text });
                setText(row.querySelector('[data-ov-hval]'), text);
                if (kind === 'mem' && ok) row.dataset.tip = charts.bytes(point.mem_used, lang) + ' / ' + charts.bytes(point.mem_total, lang); else row.removeAttribute('data-tip');
            }
        }

        function paintAges(el) {
            for (const item of lastAtt) {
                if (!item.age) continue;
                const slot = el.querySelector('[data-aid="' + CSS.escape(item.id) + '"]');
                if (slot) setText(slot, agoText(item.age));
            }
        }
        function paintTimes(el) {
            for (const node of el.querySelectorAll('[data-ts]')) setText(node, relative(Number(node.dataset.ts)));
        }

        function patch(el, snap) {
            cur = snap;
            mount = el;
            bind(el);
            if (indexed !== seq) reindex(el);
            for (const o of cells) paintCell(o);
            for (const card of cards) paintCard(card);
            paintHosts(el, null);
            paintAges(el);
            paintTimes(el);
            if (!timer) timer = setInterval(() => { if (mount && mount.isConnected && !mount.hidden) paintTimes(mount); }, TIME_MS);
        }

        function live(el, keys) {
            if (!cur || indexed !== seq) return;
            const hosts = new Set(), touched = new Set();
            for (const key of keys) {
                if (key.startsWith('host:')) { hosts.add(key.slice(5)); continue; }
                const o = bySid.get(key);
                if (o) paintCell(o);
                for (const card of cardsBySid.get(key) || []) touched.add(card);
            }
            for (const card of touched) paintCard(card);
            if (hosts.size) paintHosts(el, hosts);
            if (hoverCell && hoverCell.isConnected && keys.has(hoverCell.dataset.host + '/' + hoverCell.dataset.cid)) tip.refresh(hoverCell);
        }

        // The containers whose stats the overview wants: the ones of the stack cards first (their curves), then the running cells that are on screen, then the rest in grid order.
        function loads() {
            if (loadsCache && loadsCache.seq === seq) return loadsCache.value;
            const out = {}, add = (host, id) => { const list = out[host] || (out[host] = []); if (list.length < 50 && !list.includes(id)) list.push(id); };
            for (const card of cards) for (const id of card.ids) if (bySid.has(card.host + '/' + id)) add(card.host, id);
            for (const o of cells) if (o.run && seen.has(o.group)) add(o.host, o.id);
            for (const o of cells) if (o.run) add(o.host, o.id);
            loadsCache = { seq, value: out };
            return out;
        }

        // ---- events, keys, actions ---------------------------------------------------------------------------------------------

        function bind(el) {
            if (bound.has(el)) return;
            bound.add(el);
            const opts = { signal: ac.signal };
            const cellOf = target => (target && target.closest ? target.closest('[data-ov-cell]') : null);
            tip.on('ov-cell', node => {
                const info = (cur && fleetOf(cur).labels.get(node.dataset.rowKey)) || { name: '', status: '' }, point = last(store.liveRing(node.dataset.host, node.dataset.cid));
                const load = point && isOk(point.cpu) ? t('ovw_tip_load', { cpu: charts.percent(point.cpu, lang), mem: charts.bytes(point.mem, lang) }) : t('ovw_tip_nodata');
                return info.name + '\n' + info.status + '\n' + load;
            });
            tip.on('ov-cross', () => {
                if (!cross) return '';
                const { kind, hit } = cross, value = kind === 'cpu' ? charts.percent(hit.value, lang) : charts.bytes(hit.value, lang);
                const time = hit.t ? new Date(hit.t).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';
                return (kind === 'cpu' ? t('gauge_cpu') : t('gauge_ram')) + ' ' + value + (time ? '\n' + time : '');
            });
            el.addEventListener('pointerover', event => { const node = cellOf(event.target); if (node) hoverCell = node; }, opts);
            el.addEventListener('pointerout', event => { if (hoverCell && !hoverCell.contains(event.relatedTarget)) hoverCell = null; }, opts);
            el.addEventListener('focusin', event => {
                const node = cellOf(event.target);
                if (!node) return;
                hoverCell = node;
                if (node.dataset.rowKey === activeKey) return;
                const previous = cells.find(o => o.key === activeKey);
                if (previous) previous.el.tabIndex = -1;
                node.tabIndex = 0;
                activeKey = node.dataset.rowKey;
            }, opts);
            el.addEventListener('focusout', event => { if (cellOf(event.target) === hoverCell) hoverCell = null; }, opts);
            el.addEventListener('animationend', event => { if (event.target.classList) event.target.classList.remove('is-pulse'); }, opts);
            el.addEventListener('pointermove', event => {
                const curve = event.target.closest ? event.target.closest('[data-ov-curve]') : null;
                if (!curve) return;
                const svg = curve.querySelector('svg.dm-area');
                if (!svg || svg.classList.contains('is-empty')) { hideCross(); return; }
                const rect = curve.getBoundingClientRect(), hit = charts.areaHover(svg.dataset, rect.width > 0 ? (event.clientX - rect.left) / rect.width : 0);
                if (hit.value === null) { hideCross(); return; }
                const node = curve.querySelector('[data-ov-cross]');
                if (cross && cross.node === node && cross.hit.slot === hit.slot) return;
                cross = { kind: curve.dataset.ovCurve, hit, node };
                node.style.left = (hit.x * 100).toFixed(2) + '%';
                node.hidden = false;
                tip.show(node);
            }, opts);
            el.addEventListener('pointerout', event => {
                const curve = event.target.closest ? event.target.closest('[data-ov-curve]') : null;
                if (curve && !curve.contains(event.relatedTarget)) hideCross();
            }, opts);
        }
        function hideCross() {
            if (!cross) return;
            cross.node.hidden = true;
            cross = null;
            tip.hide();
        }

        function vertical(from, direction) {
            const base = from.getBoundingClientRect();
            let best = null, bestScore = Infinity;
            for (const o of cells) {
                if (o.el === from) continue;
                const r = o.el.getBoundingClientRect();
                if (direction > 0 ? r.top <= base.bottom - 2 : r.bottom >= base.top + 2) continue;
                const score = Math.abs(r.top - base.top) * 10000 + Math.abs(r.left - base.left);
                if (score < bestScore) { bestScore = score; best = o.el; }
            }
            return best;
        }
        function key(event) {
            const node = event.target && event.target.closest ? event.target.closest('[data-ov-cell]') : null;
            if (!node || event.ctrlKey || event.metaKey || event.altKey || !cellOrder.has(node)) return false;
            const at = cellOrder.get(node);
            let target = null;
            switch (event.key) {
                case 'ArrowRight': target = cells[Math.min(cells.length - 1, at + 1)]; break;
                case 'ArrowLeft': target = cells[Math.max(0, at - 1)]; break;
                case 'Home': target = cells[0]; break;
                case 'End': target = cells[cells.length - 1]; break;
                case 'ArrowDown': case 'ArrowUp': { const found = vertical(node, event.key === 'ArrowDown' ? 1 : -1); target = found ? { el: found } : null; break; }
                default: return false;
            }
            event.preventDefault();
            if (target && target.el !== node) target.el.focus();
            return true;
        }

        function action(name, el, event) {
            switch (name) {
                case 'ov-cell': deps.openDetail(el.dataset.rowKey, 'overview', !!event && event.detail === 0); return true;
                case 'ov-go':
                    deps.setQuery('');
                    if (el.dataset.go === 'images') deps.setSection('images');
                    else { deps.setFilter(el.dataset.go); deps.setSection('containers'); }
                    return true;
                case 'ov-containers': deps.setQuery(''); deps.setFilter('all'); deps.setSection('containers'); return true;
                case 'ov-att-toggle': ui.allAtt = !ui.allAtt; deps.repaint(); return true;
                case 'ov-act-toggle': ui.allEvents = !ui.allEvents; deps.repaint(); return true;
                default: return false;
            }
        }

        function dispose() {
            ac.abort();
            clearInterval(timer);
            clearTimeout(seenTimer);
            if (observer) observer.disconnect();
            observer = null;
            timer = 0;
            mount = null;
            cross = null;
            hoverCell = null;
        }

        return { id: 'overview', html, patch, live, loads, action, key, dispose };
    }

    window.DockerManagerOverview = { create, tidyEvents };
})();
