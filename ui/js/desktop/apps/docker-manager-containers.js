/* Docker Manager containers: the helpers of the container table, the Stacks toolbar and the container drawer. A classic script
   (window.DockerManagerContainers) with no DOM work at load.
   - Sorting (header buttons, aria-sort): the value of a CPU or memory sort is read from the live rings when the sort is chosen, when the
     refresh button is pressed and for the first 2.5 s after a click (while the first samples arrive); after that the order stays put, so rows
     never move under the pointer. While such a sort is on, the first 50 running containers per host are subscribed (loads()).
   - Grouping switch ("group by stack", saved) and the Cards / List switch of the Stacks section (saved): the toolbar extra (toolbar()).
   - Selection: checkbox, Space, Shift for ranges, select all. The selection bar replaces the filters and runs Start, Stop or Restart
     on the selected containers, 3 requests at a time, with a "3 of 8" progress and one summary toast. Protected containers are named in a
     confirmation and left out unless it is confirmed.
   - The drawer's overview charts (CPU, memory with its limit, network, disk) are filled in place from the live ring (live()), with a hover
     crosshair that shows the value and the time.
   create(deps) gets the deps of docker-manager.js ("sections" there) and returns what the root consults: arrange, sig, sorted, extras,
   prune, toolbar, head, syncHead, loads, live, toggleSelect, refreshFrozen, action(name, el, event) -> bool, key(event) -> bool, dispose(). */
(function () {
    'use strict';

    const PARALLEL = 3, FREEZE_MS = 2500, MAX_PER_HOST = 50, PREF_GROUP = 'containers.group', PREF_VIEW = 'stacks.view';
    const LOAD_SORTS = ['cpu', 'mem'];
    const known = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;

    // Bytes per second of a cumulative counter between neighbouring samples, one value per sample (null for the first, after a gap and for unknown
    // counters; 0 after a counter reset).
    function rateSeries(points, key) {
        const list = Array.isArray(points) ? points : [];
        return list.map((b, index) => {
            const a = list[index - 1];
            if (!a || !b || !known(a[key]) || !known(b[key])) return null;
            const seconds = (Number(b.t) - Number(a.t)) / 1000;
            if (!(seconds > 0)) return null;
            return b[key] >= a[key] ? (b[key] - a[key]) / seconds : 0;
        });
    }
    // What the four charts of a container show, from its ring: {cpu, mem, net, disk} = {main, second, limit, unit, series, last}.
    function chartData(points) {
        const list = Array.isArray(points) ? points : [], last = list[list.length - 1] || {}, C = window.DockerManagerCharts;
        const limit = known(last.mem_limit) && last.mem_limit > 0 ? last.mem_limit : null;
        return {
            times: list.map(point => point.t),
            cpu: { main: C.series(list, 'cpu'), unit: 'percent', series: 'cpu', last: known(last.cpu) ? last.cpu : null },
            mem: { main: C.series(list, 'mem'), unit: 'bytes', series: 'mem', limit, last: known(last.mem) ? last.mem : null },
            net: { main: rateSeries(list, 'net_rx'), second: rateSeries(list, 'net_tx'), unit: 'rate', series: 'rx' },
            disk: { main: rateSeries(list, 'blk_r'), second: rateSeries(list, 'blk_w'), unit: 'rate', series: 'disk' }
        };
    }

    function create(deps) {
        const { t, esc, model, views, store, state, root, toast, announce, charts, lang, repaint, pref, setPref, findRow } = deps;
        const lifetime = new AbortController(), signal = lifetime.signal;
        const ui = { sel: new Set(), anchor: '', frozen: null, visibleKeys: null, sort: null, group: pref(PREF_GROUP, '1') !== '0', ver: 0, freezeUntil: 0, bump: 0, run: null, hover: null, rows: [], disposed: false };
        const loadSort = () => !!ui.sort && LOAD_SORTS.includes(ui.sort.key);
        const id12 = row => String(row.c.id).slice(0, 12);
        const label = action => views.actionLabel(action);

        // ---- sorting and grouping ----------------------------------------------------------------------------------------

        const sig = () => (ui.sort ? ui.sort.key + ui.sort.dir : '') + '|' + ui.group + '|' + ui.ver;
        const sorted = () => !!ui.sort;

        function readValues(rows) {
            const key = ui.sort.key, values = new Map();
            for (const row of rows) {
                const ring = store.liveRing(row.hostId, id12(row)), last = ring[ring.length - 1], value = last ? last[key] : null;
                if (known(value)) values.set(row.key, value);
            }
            return values;
        }
        // The groups of the table for the filtered rows: grouped by compose project or one flat list, sorted inside the groups. Called inside the
        // memo of the root, so it runs when the data, the sort, the grouping or the frozen version change, never for a paint alone.
        // The CPU / memory values of a sort stay frozen (ui.frozen) until the sort is chosen again, the refresh button is pressed or a fresh sample
        // arrives inside the first 2.5 s; a listing reload keeps them, and a container without a value goes last.
        function arrange(rows, o) {
            ui.rows = rows;
            if (!loadSort()) ui.frozen = null;
            else if (!ui.frozen) ui.frozen = readValues(rows);
            return model.arrangeRows(rows, { group: ui.group, sort: ui.sort, values: loadSort() ? ui.frozen : null, multiHost: o.multi, hostOrder: o.hostOrder });
        }
        function openFreeze() { ui.freezeUntil = Date.now() + FREEZE_MS; }
        function refreshFrozen() { if (!loadSort()) return; ui.frozen = null; ui.ver += 1; openFreeze(); repaint(); }
        // While the window is open each batch of fresh samples re-reads the values once (at most every 350 ms).
        const unsubscribe = store.onStats(() => {
            if (!loadSort() || ui.bump || Date.now() > ui.freezeUntil) return;
            ui.bump = setTimeout(() => { ui.bump = 0; if (ui.disposed) return; ui.frozen = null; ui.ver += 1; repaint(); }, 350);
        });

        // The containers whose stats this module wants: the open drawer's container first, then (sorting by CPU or memory) the first 50 running
        // containers per host of the table, then the containers of the listed stacks (their figures sum up the rings).
        function loads() {
            const out = {};
            const add = (host, id) => { const list = out[host] || (out[host] = []); if (id && list.length < MAX_PER_HOST && !list.includes(id)) list.push(id); };
            if (state.detail) { const row = findRow(state.detail.key); if (row) add(row.hostId, id12(row)); }
            if (loadSort()) for (const row of ui.rows) if (String(row.c.state).toLowerCase() === 'running') add(row.hostId, id12(row));
            if (state.section === 'stacks') {
                for (const host of state.hosts) {
                    if (state.scope !== 'all' && host.id !== state.scope) continue;
                    const listing = state.stacks[host.id] && state.stacks[host.id].listing;
                    if (listing) for (const item of [].concat(listing.stacks || [], listing.external || [])) for (const id of (item.container_ids || [])) add(host.id, String(id).slice(0, 12));
                    // The single containers of the list show their figures too.
                    const entry = state.byHost[host.id];
                    if (entry && Array.isArray(entry.containers)) for (const c of entry.containers) if (c && !c.compose_project && String(c.state).toLowerCase() === 'running') add(host.id, String(c.id).slice(0, 12));
                }
            }
            return out;
        }

        // ---- selection ---------------------------------------------------------------------------------------------------

        const domKeys = () => [...root.querySelectorAll('[data-tbody] tr.dm-row')].map(tr => tr.dataset.rowKey);
        function toggleSelect(key, shift) {
            if (!store.canMutate() || ui.run) return false;
            const on = !ui.sel.has(key), keys = shift && ui.anchor ? model.rangeKeys(domKeys(), ui.anchor, key) : [key];
            for (const item of keys) { if (on) ui.sel.add(item); else ui.sel.delete(item); }
            ui.anchor = key;
            announce(t('selected_count', { count: ui.sel.size }));
            repaint();
            return true;
        }
        function selectAll() {
            if (!store.canMutate() || ui.run) return;
            const keys = domKeys(), all = keys.length > 0 && keys.every(key => ui.sel.has(key));
            for (const key of keys) { if (all) ui.sel.delete(key); else ui.sel.add(key); }
            announce(t('selected_count', { count: ui.sel.size }));
            repaint();
        }
        function clearSelection() { if (ui.run) return; ui.sel.clear(); ui.anchor = ''; announce(t('selected_count', { count: 0 })); repaint(); settleFocus(); }
        // Keeps only the selected rows that are part of the current view; the new count is announced when it changed.
        function prune(rows) {
            ui.visibleKeys = null;
            if (!ui.sel.size) return;
            const keys = ui.visibleKeys = new Set(rows.map(row => row.key)), before = ui.sel.size;
            for (const key of [...ui.sel]) if (!keys.has(key)) ui.sel.delete(key);
            if (ui.sel.size !== before) { if (!ui.sel.size) ui.anchor = ''; announce(t('selected_count', { count: ui.sel.size })); settleFocus(); }
        }
        // The selection bar replaces the filters; when it goes away the focus must not fall to the page: it moves to the first selected row
        // that is still there, or to the group-by switch.
        function settleFocus() {
            if (typeof requestAnimationFrame !== 'function') return;
            requestAnimationFrame(() => requestAnimationFrame(() => {
                if (ui.disposed) return;
                const active = document.activeElement;
                if (active && active !== document.body && root.contains(active) && active.isConnected) return;
                let target = null;
                for (const key of ui.sel) { const tr = root.querySelector('tr.dm-row[data-row-key="' + CSS.escape(key) + '"]'); if (tr) { target = tr.querySelector('input[data-action="select-row"], [data-row-btn]') || tr; break; } }
                if (!target) target = root.querySelector('[data-focus-id="groupby"]');
                if (target && target.focus) target.focus({ preventScroll: true });
            }));
        }
        // The selected rows that are in the current view right now (the same set the bulk buttons and the bar count).
        const selectedRows = () => [...ui.sel].filter(key => !ui.visibleKeys || ui.visibleKeys.has(key)).map(findRow).filter(Boolean);
        function extras(canMutate) {
            if (!canMutate && ui.sel.size) ui.sel.clear();
            return { sel: ui.sel, canSelect: canMutate, sort: ui.sort };
        }
        // The select-all box of the head shows none / some / all of the rendered rows (a box has no attribute for "some").
        function syncHead(headEl) {
            const box = headEl && headEl.querySelector('input[data-action="select-all"]');
            if (!box) return;
            const keys = domKeys(), chosen = keys.filter(key => ui.sel.has(key)).length;
            box.checked = keys.length > 0 && chosen === keys.length;
            box.indeterminate = chosen > 0 && chosen < keys.length;
            box.disabled = !keys.length;
        }

        // ---- bulk run ----------------------------------------------------------------------------------------------------

        async function bulk(action) {
            if (ui.run || !store.canMutate()) return;
            const rows = selectedRows(), plan = model.bulkPlan(rows, action);
            let targets = plan.run.slice();
            const names = list => list.map(row => model.containerName(row.c));
            // One dialog. Stop and Restart of several containers ask first (title: action and count, up to 8 names, then "+N"); the protected ones are
            // named in the same dialog and left out. Only protected containers: the dialog asks for them explicitly.
            if (targets.length && (action !== 'start') && targets.length + plan.protectedRows.length > 1) {
                const list = names(targets), shown = list.slice(0, 8).join(', ') + (list.length > 8 ? ' ' + t('bulk_confirm_more', { count: list.length - 8 }) : '');
                const note = plan.protectedRows.length ? t('bulk_confirm_left_out', { names: names(plan.protectedRows).join(', ') }) : '';
                const ok = await deps.confirm({ title: t('bulk_confirm_title', { action: label(action), count: targets.length }), message: shown, note, confirmLabel: t('bulk_confirm_label', { action: label(action), count: targets.length }), danger: true });
                if (ui.disposed) return;
                if (!ok) return;
            } else if (!targets.length && plan.protectedRows.length) {
                const include = await deps.confirm({ title: t('protected_confirm_title'), message: t('bulk_protected_body', { names: names(plan.protectedRows).join(', '), action: label(action) }), confirmLabel: t('bulk_protected_include', { action: label(action) }), danger: true });
                if (ui.disposed) return;
                if (include) targets = plan.protectedRows.slice();
            } else if (plan.protectedRows.length) {
                const include = await deps.confirm({ title: t('protected_confirm_title'), message: t('bulk_protected_body', { names: names(plan.protectedRows).join(', '), action: label(action) }), confirmLabel: t('bulk_protected_include', { action: label(action) }), danger: true });
                if (ui.disposed) return;
                if (include) targets = targets.concat(plan.protectedRows);
            }
            if (!targets.length) { toast(t('bulk_nothing'), 'info'); return; }
            const run = ui.run = { action, total: targets.length, done: 0, ok: 0, failed: [] };
            repaint();
            let next = 0;
            const worker = async () => {
                while (next < targets.length && !ui.disposed) {
                    const row = targets[next++], result = await store.act(row.hostId, model.containerId(row.c), action);
                    run.done += 1;
                    if (result.ok) run.ok += 1; else run.failed.push(row.key);
                    repaint();
                }
            };
            await Promise.all(Array.from({ length: Math.min(PARALLEL, targets.length) }, worker));
            ui.run = null;
            if (ui.disposed) return;
            ui.sel = new Set(run.failed.concat(plan.protectedRows.filter(row => !targets.includes(row)).map(row => row.key)));
            const message = run.failed.length ? t('bulk_done_failed', { action: label(action), ok: run.ok, failed: run.failed.length }) : t('bulk_done', { action: label(action), count: run.ok });
            toast(message, run.failed.length ? 'error' : 'success');
            announce(message);
            repaint();
            settleFocus();
        }

        // ---- toolbar -----------------------------------------------------------------------------------------------------

        function selbar() {
            const rows = selectedRows(), run = ui.run;
            const count = action => { const plan = model.bulkPlan(rows, action); return plan.run.length + plan.protectedRows.length; };
            const button = (action, glyphName) => '<button type="button" class="dm-btn" data-action="bulk" data-bulk="' + action + '" data-focus-id="bulk:' + action + '" aria-label="' + esc(label(action)) + '" title="' + esc(label(action)) + '"' + (run || !count(action) ? ' disabled' : '') + '>' + views.glyph(glyphName) + '<span>' + esc(label(action)) + '</span></button>';
            const progress = run ? '<span class="dm-selbar-progress" role="status"><span>' + esc(t('bulk_progress', { action: label(run.action), done: run.done, total: run.total })) + '</span><progress class="dm-progress" max="' + run.total + '" value="' + run.done + '"></progress></span>' : '';
            return '<div class="dm-selbar" role="group" aria-label="' + esc(t('selection_label')) + '"><strong class="dm-selbar-count">' + esc(t('selected_count', { count: ui.sel.size })) + '</strong>'
                + button('start', 'play') + button('stop', 'stop') + button('restart', 'restart')
                + '<button type="button" class="dm-btn" data-action="bulk-clear" data-focus-id="bulk:clear" aria-label="' + esc(t('selection_clear')) + '" title="' + esc(t('selection_clear')) + '"' + (run ? ' disabled' : '') + '>' + views.glyph('close') + '<span>' + esc(t('selection_clear')) + '</span></button>' + progress + '</div>';
        }
        // What sits in the toolbar next to the filters: the selection bar (Containers, with a selection), the grouping switch (Containers) or the Cards / List switch (Stacks).
        function toolbar(snap) {
            if (snap.section === 'containers') {
                if (ui.sel.size && snap.canMutate) return selbar();
                return '<button type="button" class="dm-btn dm-toggle" data-action="toggle-groupby" data-focus-id="groupby" aria-pressed="' + ui.group + '" aria-label="' + esc(t('group_by_stack')) + '" title="' + esc(t('group_by_stack')) + '">' + views.glyph('stacks') + '<span>' + esc(t('group_by_stack')) + '</span></button>';
            }
            if (snap.section === 'stacks') {
                // An open stack pane forces the list: the toggle then shows what is really displayed, and is disabled with the reason as tooltip.
                const forced = !!(state.stack || state.project) && !state.detail;
                const view = forced || pref(PREF_VIEW, 'cards') === 'list' ? 'list' : 'cards';
                const item = (name, glyphName, text) => '<button type="button" data-action="stack-view" data-view="' + name + '" data-focus-id="sview:' + name + '" aria-pressed="' + (view === name) + '" aria-label="' + esc(text) + '" title="' + esc(forced ? t('view_forced') : text) + '"' + (forced ? ' disabled' : '') + '>' + views.glyph(glyphName) + '<span>' + esc(text) + '</span></button>';
                return '<div class="dm-segmented" role="group" aria-label="' + esc(t('view_label')) + '">' + item('cards', 'grid', t('view_cards')) + item('list', 'list', t('view_list')) + '</div>';
            }
            return '';
        }
        const hasSelection = () => ui.sel.size > 0;

        // ---- the drawer's charts -----------------------------------------------------------------------------------------

        const rateText = value => (known(value) ? charts.bytes(value, lang) + '/s' : '–');
        function valueText(id, data, last) {
            if (id === 'cpu') return charts.percent(data.cpu.last, lang);
            if (id === 'mem') return charts.bytes(data.mem.last, lang) + (data.mem.limit ? ' / ' + charts.bytes(data.mem.limit, lang) : '');
            const a = last(data[id].main), b = last(data[id].second);
            return id === 'net' ? t('chart_in_out', { a: rateText(a), b: rateText(b) }) : t('chart_read_write', { a: rateText(a), b: rateText(b) });
        }
        const lastKnown = list => { for (let i = list.length - 1; i >= 0; i -= 1) if (list[i] !== null && list[i] !== undefined) return list[i]; return null; };

        // The ring reports the cgroup limit, which is the host's memory when the container has none of its own: only a lower limit counts.
        function ownLimit(limit, hostId) {
            const stats = hostId && typeof store.liveHostStats === 'function' ? store.liveHostStats(hostId) : null, total = stats && stats.mem_total > 0 ? stats.mem_total : 0;
            return limit && total && limit < total * 0.97 ? limit : null;
        }
        function patchCharts(box, points) {
            const last = points[points.length - 1], sig2 = last ? last.t + ':' + points.length : '';
            if (box.dataset.sig === sig2) return;
            box.dataset.sig = sig2;
            if (!last) return;
            const data = chartData(points), hostId = box.dataset.dkey.slice(0, box.dataset.dkey.indexOf('/'));
            data.mem.limit = ownLimit(data.mem.limit, hostId);
            for (const tile of box.querySelectorAll('[data-dchart]')) {
                const id = tile.dataset.dchart, item = data[id], title = tile.querySelector('.dm-dchart-label').textContent, known2 = item.main.filter(v => v !== null);
                const withLimit = !!item.limit && item.limit <= 6 * Math.max(1, ...known2);
                const scale = id === 'mem' && !withLimit ? charts.memoryScale(known2) : {};
                const svg = charts.areaChart(item.main, Object.assign({ series: item.series, unit: item.unit, window: 60, times: data.times, height: 64, grid: 2, second: item.second, limit: withLimit ? item.limit : null, floor: id === 'cpu' ? 10 : 0, label: title }, scale));
                tile.querySelector('[data-dchart-svg]').innerHTML = svg;
                tile.querySelector('[data-dchart-value]').textContent = valueText(id, data, lastKnown);
                const legend = tile.querySelector('[data-dchart-legend]');
                if (legend) {
                    const names = id === 'net' ? [t('chart_in'), t('chart_out')] : [t('chart_read'), t('chart_write')];
                    legend.innerHTML = charts.legend([{ line: 'solid', text: names[0] + ' ' + rateText(lastKnown(item.main)) }, { line: 'dashed', text: names[1] + ' ' + rateText(lastKnown(item.second)) }]);
                }
            }
        }
        // Fills the charts of the open container; keys = the "host/id" keys with new stats (null: whatever is there).
        function live(el, keys) {
            const box = el && el.querySelector('[data-dcharts]');
            if (!box || (keys && !keys.has(box.dataset.dkey))) return;
            const at = box.dataset.dkey.indexOf('/');
            patchCharts(box, store.liveRing(box.dataset.dkey.slice(0, at), box.dataset.dkey.slice(at + 1)));
        }

        function hideHover() {
            if (!ui.hover) return;
            ui.hover.querySelector('[data-dchart-cross]').hidden = true;
            ui.hover.querySelector('[data-dchart-tip]').hidden = true;
            ui.hover = null;
        }
        root.addEventListener('pointermove', event => {
            const plot = event.target.closest && event.target.closest('[data-dchart-plot]');
            if (ui.hover && ui.hover !== plot) hideHover();
            const svg = plot && plot.querySelector('svg.dm-area');
            if (!svg) return;
            const rect = plot.getBoundingClientRect(), hit = charts.areaHover(svg.dataset, rect.width > 0 ? (event.clientX - rect.left) / rect.width : 0);
            const cross = plot.querySelector('[data-dchart-cross]'), tip = plot.querySelector('[data-dchart-tip]'), id = plot.closest('[data-dchart]').dataset.dchart;
            if (hit.value === null && hit.second === null) { hideHover(); return; }
            const fmt = value => (value === null ? '–' : hit.unit === 'percent' ? charts.percent(value, lang) : hit.unit === 'bytes' ? charts.bytes(value, lang) : rateText(value));
            const parts = id === 'net' || id === 'disk' ? (id === 'net' ? t('chart_in_out', { a: fmt(hit.value), b: fmt(hit.second) }) : t('chart_read_write', { a: fmt(hit.value), b: fmt(hit.second) })) : fmt(hit.value);
            const when = hit.t ? new Date(hit.t).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';
            const range = id === 'mem' && hit.min > 0 ? ' · ' + t('chart_minmax', { min: fmt(hit.min), max: fmt(hit.max) }) : '';
            tip.textContent = (when ? when + ' · ' : '') + parts + range;
            plot.style.setProperty('--x', String(Math.round(hit.x * 1000) / 10));
            plot.dataset.side = hit.x > 0.55 ? 'left' : 'right';
            cross.hidden = false;
            tip.hidden = false;
            ui.hover = plot;
        }, { passive: true, signal });
        root.addEventListener('pointerleave', hideHover, { signal });

        // ---- actions -----------------------------------------------------------------------------------------------------

        function setSort(sort) {
            ui.sort = sort;
            ui.frozen = null;
            ui.ver += 1;
            if (loadSort()) openFreeze();
            repaint();
        }
        root.addEventListener('change', event => {
            if (!event.target.matches('[data-sort-order]')) return;
            const [key, dir] = event.target.value.split(':');
            if (!key) setSort(null);
            else if (model.SORT_KEYS.includes(key) && (dir === 'asc' || dir === 'desc')) setSort({ key, dir });
        }, { signal });

        function action(name, el, event) {
            switch (name) {
                case 'sort':
                    setSort(model.nextSort(ui.sort, el.dataset.sort));
                    return true;
                case 'select-row': toggleSelect(el.dataset.rowKey, !!(event && event.shiftKey)); return true;
                case 'select-all': selectAll(); return true;
                case 'bulk': void bulk(el.dataset.bulk); return true;
                case 'bulk-clear': clearSelection(); return true;
                case 'toggle-groupby': ui.group = !ui.group; setPref(PREF_GROUP, ui.group ? '1' : '0'); ui.ver += 1; repaint(); return true;
                case 'stack-view': setPref(PREF_VIEW, el.dataset.view === 'list' ? 'list' : 'cards'); repaint(); return true;
                case 'copy-text': void deps.copyText(el.dataset.copy || ''); return true;
                case 'drawer-open-stack': deps.setSection('stacks'); void deps.openStack(el.dataset.stackKey, 'overview', false); return true;
                case 'drawer-open-project': deps.setSection('stacks'); void deps.openProject(el.dataset.hostId, el.dataset.project); return true;
                default: return false;
            }
        }
        // Escape in the table clears a selection first.
        function key(event) {
            if (event.key !== 'Escape' || !ui.sel.size || ui.run || !event.target.closest || !event.target.closest('[data-table-scroll]')) return false;
            event.preventDefault();
            event.stopPropagation();
            clearSelection();
            return true;
        }

        function dispose() {
            ui.disposed = true;
            clearTimeout(ui.bump);
            unsubscribe();
            lifetime.abort();
        }

        return { arrange, sig, sorted, extras, prune, toolbar, hasSelection, head: snap => views.headRow(snap), syncHead, loads, live, toggleSelect, refreshFrozen, action, key, dispose };
    }

    window.DockerManagerContainers = { create, rateSeries, chartData };
})();
