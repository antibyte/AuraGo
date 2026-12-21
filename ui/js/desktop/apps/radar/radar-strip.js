/* radar-strip.js - builders for the status strip (phases, progress, KPI tiles) and the persistent filter bar (used by radar-deck.js) */
(function () {
    'use strict';

    const UI = window.RadarUI;
    const el = UI.el;

    function button(cls, act, label) {
        const b = el('button', cls);
        b.type = 'button';
        if (act) b.setAttribute('data-act', act);
        if (label) {
            b.title = label;
            b.setAttribute('aria-label', label);
        }
        return b;
    }

    // Short run duration: one decimal below ten seconds, otherwise the shared formatter.
    function runDuration(ms) {
        const v = Number(ms) || 0;
        if (v > 0 && v < 10000) return (v / 1000).toFixed(1) + ' s';
        return UI.fmtDuration(v);
    }

    // Status strip: phase stepper + progress + ticker while scanning, run summary when idle, KPI tiles always.
    // Returns {el, render, syncFacet, phaseLabel}.
    function createPipeline(app) {
        const tr = app.tr;
        const state = app.state;
        const pipelineEl = el('div', 'rdr-pipeline is-idle');

        function phaseLabel(id) {
            switch (id) {
                case 'arp': return tr('phase_arp');
                case 'ping': return tr('phase_ping');
                case 'discovery': return tr('phase_discovery');
                case 'ports': return tr('phase_ports');
                case 'deep': return tr('phase_deep');
                case 'correlate': return tr('phase_correlate');
                default: return tr('phase_init');
            }
        }

        const runEl = el('div', 'rdr-run');
        const phasesWrap = el('ol', 'rdr-phases');
        const phaseEls = new Map();
        ['arp', 'ping', 'discovery', 'ports', 'deep', 'correlate'].forEach(id => {
            const label = phaseLabel(id);
            const pill = el('li', 'rdr-phase-pill');
            pill.title = label;
            const mark = el('span', 'rdr-phase-mark');
            mark.appendChild(el('span', 'rdr-phase-dot'));
            const tick = UI.iconEl('check', 11);
            tick.classList.add('rdr-phase-tick');
            mark.appendChild(tick);
            pill.appendChild(mark);
            pill.appendChild(el('span', 'rdr-phase-label', label));
            phasesWrap.appendChild(pill);
            phaseEls.set(id, pill);
        });
        runEl.appendChild(phasesWrap);

        const progWrap = el('div', 'rdr-progress-wrap');
        const progTrack = el('div', 'rdr-progress-track');
        progTrack.setAttribute('role', 'progressbar');
        progTrack.setAttribute('aria-valuemin', '0');
        progTrack.setAttribute('aria-valuemax', '100');
        const progFill = el('div', 'rdr-progress-fill');
        progTrack.appendChild(progFill);
        const progPct = el('span', 'rdr-progress-pct', '0%');
        progWrap.appendChild(progTrack);
        progWrap.appendChild(progPct);
        runEl.appendChild(progWrap);

        const ticker = el('span', 'rdr-ticker');
        runEl.appendChild(ticker);

        const summary = el('div', 'rdr-run-summary');
        const summaryIcon = el('span', 'rdr-run-icon');
        const summaryText = el('span', 'rdr-run-text');
        summary.appendChild(summaryIcon);
        summary.appendChild(summaryText);
        runEl.appendChild(summary);
        pipelineEl.appendChild(runEl);

        // KPI tiles: Devices, New and Warnings filter the list, the rest only inform.
        const kpisEl = el('div', 'rdr-kpis');
        const kpis = [];
        function makeKpi(id, label, facet, cls) {
            const wrap = facet ? button('rdr-kpi rdr-kpi-btn' + (cls ? ' ' + cls : ''), 'kpi-' + id) : el('span', 'rdr-kpi' + (cls ? ' ' + cls : ''));
            if (facet) wrap.setAttribute('aria-pressed', 'false');
            wrap.title = label;
            wrap.appendChild(el('span', 'rdr-label rdr-kpi-label', label));
            const val = el('strong', 'rdr-kpi-num', '0');
            wrap.appendChild(val);
            if (facet) {
                wrap.addEventListener('click', () => app.actions.setFacet(state.facet === facet && facet !== 'all' ? 'all' : facet));
            }
            kpisEl.appendChild(wrap);
            const k = { id, wrap, val, facet };
            kpis.push(k);
            return k;
        }
        const kDevices = makeKpi('devices', tr('stat_devices'), 'all');
        const kNew = makeKpi('new', tr('stat_new'), 'new', 'is-new');
        const kWarn = makeKpi('warnings', tr('stat_warnings'), 'alerts', 'is-warn');
        kpisEl.appendChild(el('span', 'rdr-kpi-sep'));
        const kTargets = makeKpi('targets', tr('stat_targets'));
        const kPorts = makeKpi('ports', tr('stat_ports'));
        const kElapsed = makeKpi('elapsed', tr('stat_elapsed'));
        pipelineEl.appendChild(kpisEl);

        function setKpi(k, value, hot) {
            const text = typeof value === 'number' ? String(value) : value;
            if (k.val.textContent !== text) k.val.textContent = text;
            const zero = value === 0 || value === '0s';
            k.wrap.classList.toggle('is-zero', zero);
            k.wrap.classList.toggle('is-hot', !!hot && !zero);
        }

        function syncFacet() {
            kpis.forEach(k => {
                if (k.facet) k.wrap.setAttribute('aria-pressed', state.facet === k.facet ? 'true' : 'false');
            });
        }

        function renderSummary(run) {
            let icon = 'radar';
            let tone = 'is-muted';
            let text = state.loading ? '' : tr('run_none');
            if (run) {
                const modeLbl = run.mode === 'deep' ? tr('mode_deep') : tr('mode_quick');
                const prog = run.progress || {};
                const parts = [modeLbl];
                if (run.status === 'cancelled') { icon = 'alert-triangle'; tone = 'is-warn'; parts.push(tr('run_cancelled')); }
                else if (run.status === 'failed') { icon = 'alert-octagon'; tone = 'is-err'; parts.push(tr('run_failed')); }
                else { icon = 'check'; tone = 'is-ok'; parts.push(tr('run_completed')); }
                // The KPI tiles already carry duration and target count: the line says what ran, how it ended and when.
                const when = app.fmt.dateTime(run.finished_at || run.started_at);
                if (when) parts.push(when);
                text = parts.join(' \u00b7 ');
            }
            summaryIcon.innerHTML = UI.icon(icon, 15);
            summary.className = 'rdr-run-summary ' + tone;
            summaryText.textContent = text;
            summary.title = text;
        }

        function render() {
            const run = state.currentRun;
            const hosts = app.hosts();
            const prog = (run && run.progress) || {};
            const completed = new Set(prog.completed_phases || []);
            const current = prog.phase || '';
            const scanning = !!state.scanning;
            pipelineEl.classList.toggle('is-scanning', scanning);
            pipelineEl.classList.toggle('is-idle', !scanning);

            phaseEls.forEach((pill, id) => {
                const done = completed.has(id) || (run && run.status === 'completed');
                const active = scanning && current === id;
                pill.classList.toggle('is-done', !!done);
                pill.classList.toggle('is-active', active);
                if (active) pill.setAttribute('aria-current', 'step'); else pill.removeAttribute('aria-current');
            });
            const pct = run && run.status === 'completed' ? 100 : Math.max(0, Math.min(100, prog.percent || 0));
            progFill.style.width = pct + '%';
            progPct.textContent = pct + '%';
            progTrack.setAttribute('aria-valuenow', String(pct));

            if (scanning) {
                const host = prog.active_host || '';
                const probe = prog.active_probe || '';
                const text = host ? (probe ? host + ' · ' + probe : host) : phaseLabel(current);
                ticker.textContent = text;
                ticker.title = text;
            } else {
                ticker.textContent = '';
                renderSummary(run);
            }

            const sum = (run && run.summary) || {};
            setKpi(kDevices, sum.total_hosts || hosts.length || 0, false);
            setKpi(kNew, sum.new_hosts || hosts.filter(h => h.diff_status === 'new').length, true);
            setKpi(kWarn, sum.security_warnings || hosts.reduce((a, h) => a + ((h.security_notes || []).filter(n => n.severity !== 'info').length), 0), true);
            setKpi(kTargets, prog.total_targets || 0, false);
            setKpi(kPorts, sum.total_open_ports || hosts.reduce((a, h) => a + ((h.ports || []).length), 0), false);
            setKpi(kElapsed, runDuration((run && run.duration_ms) || prog.elapsed_ms || 0), false);
            syncFacet();
        }

        return { el: pipelineEl, render, syncFacet, phaseLabel };
    }

    // Filter bar: view switch, search, facets, sort (cards), result count, side panel toggle.
    // The search input stays mounted so focus never drops.
    function createFilterBar(app) {
        const tr = app.tr;
        const state = app.state;
        const filterbar = el('div', 'rdr-filterbar');

        // --- View switch (the only .rdr-seg-btn elements of the bar) ---
        const viewSeg = el('div', 'rdr-seg rdr-viewseg');
        viewSeg.setAttribute('role', 'group');
        viewSeg.setAttribute('aria-label', tr('views_label'));
        const viewBtns = new Map();
        [
            ['scope', tr('view_scope'), 'radar'],
            ['topology', tr('view_topology'), 'topology'],
            ['cards', tr('view_cards'), 'cards'],
            ['table', tr('view_table'), 'table']
        ].forEach(([vid, vlabel, vicon]) => {
            const b = button('rdr-seg-btn' + (vid === state.view ? ' is-active' : ''), 'view-' + vid, vlabel);
            b.setAttribute('aria-pressed', vid === state.view ? 'true' : 'false');
            b.appendChild(UI.iconEl(vicon, 14));
            b.appendChild(el('span', 'rdr-seg-label', vlabel));
            b.addEventListener('click', () => app.actions.setView(vid));
            viewSeg.appendChild(b);
            viewBtns.set(vid, b);
        });
        filterbar.appendChild(viewSeg);

        // --- Search ---
        const searchWrap = el('div', 'rdr-search-wrap');
        const searchIcon = UI.iconEl('search', 14);
        searchIcon.classList.add('rdr-search-icon');
        const searchInput = el('input', 'rdr-input rdr-search-input');
        searchInput.type = 'search';
        searchInput.placeholder = tr('search_placeholder');
        searchInput.setAttribute('aria-label', tr('search_placeholder'));
        searchInput.setAttribute('data-act', 'search');
        searchInput.autocomplete = 'off';
        searchInput.spellcheck = false;
        searchInput.addEventListener('input', () => app.actions.setSearch(searchInput.value));
        const clearBtn = button('rdr-search-clear', 'search-clear', tr('search_clear'));
        clearBtn.appendChild(UI.iconEl('close', 12));
        clearBtn.addEventListener('click', () => {
            app.actions.setSearch('');
            searchInput.focus();
        });
        const kbd = el('kbd', 'rdr-kbd rdr-search-kbd', '/');
        kbd.setAttribute('aria-hidden', 'true');
        searchWrap.appendChild(searchIcon);
        searchWrap.appendChild(searchInput);
        searchWrap.appendChild(clearBtn);
        searchWrap.appendChild(kbd);
        filterbar.appendChild(searchWrap);

        // --- Facets: one scrolling line with soft fades at the clipped edges ---
        const facetsWrap = el('div', 'rdr-facets-wrap');
        const facetsEl = el('div', 'rdr-facets');
        facetsEl.setAttribute('role', 'group');
        facetsEl.setAttribute('aria-label', tr('facets_label'));
        const facetDefs = [
            ['all', tr('facet_all')],
            ['new', tr('facet_new')],
            ['changed', tr('facet_changed')],
            ['web', tr('facet_web')],
            ['remote', tr('facet_remote')],
            ['iot', tr('facet_iot')],
            ['infra', tr('facet_infra')],
            ['alerts', tr('facet_alerts')],
            ['unknown', tr('facet_unknown')],
            ['offline', tr('facet_offline')]
        ];
        const facetBtns = new Map();
        const facetCounts = new Map();
        facetDefs.forEach(([fid, flabel]) => {
            const b = button('rdr-facet' + (fid === state.facet ? ' is-active' : ''), 'facet-' + fid);
            b.setAttribute('aria-pressed', fid === state.facet ? 'true' : 'false');
            b.appendChild(el('span', 'rdr-facet-label', flabel));
            const cnt = el('span', 'rdr-facet-count', '0');
            b.appendChild(cnt);
            b.addEventListener('click', () => app.actions.setFacet(fid));
            facetsEl.appendChild(b);
            facetBtns.set(fid, b);
            facetCounts.set(fid, cnt);
        });
        facetsWrap.appendChild(facetsEl);
        filterbar.appendChild(facetsWrap);

        function updateFades() {
            const max = facetsEl.scrollWidth - facetsEl.clientWidth;
            facetsWrap.classList.toggle('has-left', facetsEl.scrollLeft > 2);
            facetsWrap.classList.toggle('has-right', max > 2 && facetsEl.scrollLeft < max - 2);
        }
        function revealActive() {
            const b = facetBtns.get(state.facet);
            if (!b) return;
            const left = b.offsetLeft - facetsEl.offsetLeft;
            const right = left + b.offsetWidth;
            if (left < facetsEl.scrollLeft + 28) facetsEl.scrollLeft = Math.max(0, left - 28);
            else if (right > facetsEl.scrollLeft + facetsEl.clientWidth - 28) facetsEl.scrollLeft = right - facetsEl.clientWidth + 28;
        }
        facetsEl.addEventListener('scroll', updateFades, { passive: true });
        facetsEl.addEventListener('wheel', (ev) => {
            if (facetsEl.scrollWidth <= facetsEl.clientWidth || Math.abs(ev.deltaX) >= Math.abs(ev.deltaY)) return;
            facetsEl.scrollLeft += ev.deltaY;
            ev.preventDefault();
        }, { passive: false });
        facetsEl.addEventListener('keydown', (ev) => {
            if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
            const list = Array.from(facetBtns.values());
            const i = list.indexOf(document.activeElement);
            if (i < 0) return;
            const next = list[Math.max(0, Math.min(list.length - 1, i + (ev.key === 'ArrowRight' ? 1 : -1)))];
            next.focus();
            ev.preventDefault();
        });
        const facetObs = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateFades) : null;
        if (facetObs) facetObs.observe(facetsEl);

        // --- Sort (cards view only; same state as the table header) ---
        const sortWrap = el('div', 'rdr-sort-wrap');
        sortWrap.hidden = state.view !== 'cards';
        const sortField = el('div', 'rdr-field rdr-sort-field');
        const sortSel = el('select', 'rdr-select');
        sortSel.setAttribute('aria-label', tr('sort_label'));
        sortSel.title = tr('sort_label');
        sortSel.setAttribute('data-act', 'sort');
        [
            ['ip', tr('col_ip')],
            ['name', tr('col_device')],
            ['mac', tr('col_mac')],
            ['category', tr('col_category')],
            ['rtt', tr('col_rtt')],
            ['ports', tr('col_ports')],
            ['status', tr('col_status')]
        ].forEach(([v, l]) => { const o = el('option', '', l); o.value = v; sortSel.appendChild(o); });
        const sortIcon = UI.iconEl('sort', 14);
        sortIcon.classList.add('rdr-field-icon');
        const sortCaret = UI.iconEl('caret-down', 12);
        sortCaret.classList.add('rdr-field-caret');
        sortField.appendChild(sortIcon);
        sortField.appendChild(sortSel);
        sortField.appendChild(sortCaret);
        const sortDir = button('rdr-btn rdr-btn-icon rdr-btn-ghost', 'sort-dir', tr('sort_dir'));
        sortWrap.appendChild(sortField);
        sortWrap.appendChild(sortDir);
        filterbar.appendChild(sortWrap);
        sortSel.addEventListener('change', () => app.actions.setSort(sortSel.value, state.sortDir));
        sortDir.addEventListener('click', () => app.actions.setSort(state.sortKey, state.sortDir === 'asc' ? 'desc' : 'asc'));

        // --- Count and side panel toggle ---
        const countEl = el('span', 'rdr-count rdr-mono', '0 / 0');
        filterbar.appendChild(countEl);

        const panelBtn = button('rdr-btn rdr-btn-icon rdr-btn-ghost rdr-panel-toggle', 'panel-toggle', tr('panel_toggle'));
        panelBtn.appendChild(UI.iconEl('panel', 16));
        panelBtn.setAttribute('aria-pressed', 'true');
        panelBtn.addEventListener('click', () => app.actions.togglePanel());
        filterbar.appendChild(panelBtn);

        function syncView() {
            viewBtns.forEach((b, k) => {
                b.classList.toggle('is-active', k === state.view);
                b.setAttribute('aria-pressed', k === state.view ? 'true' : 'false');
            });
            sortWrap.hidden = state.view !== 'cards';
        }

        function syncSort() {
            if (sortSel.value !== state.sortKey) sortSel.value = state.sortKey;
            const desc = state.sortDir === 'desc';
            sortDir.innerHTML = UI.icon(desc ? 'sort-desc' : 'sort-asc', 15);
            sortDir.setAttribute('aria-label', tr('sort_dir') + ': ' + (desc ? '↓' : '↑'));
        }

        function renderFacetCounts() {
            const counts = window.RadarCore.computeFacetCounts(app.hosts());
            facetBtns.forEach((btn, k) => {
                const on = k === state.facet;
                btn.classList.toggle('is-active', on);
                btn.setAttribute('aria-pressed', on ? 'true' : 'false');
                btn.classList.toggle('is-empty', !on && !(counts[k] || 0));
            });
            facetCounts.forEach((cnt, k) => { cnt.textContent = String(counts[k] || 0); });
            updateFades();
            revealActive();
        }

        function renderCount(shown, total) {
            countEl.textContent = shown + ' / ' + total;
            countEl.classList.toggle('is-unfiltered', shown === total);
            countEl.setAttribute('aria-label', tr('result_count', { shown, total }));
            countEl.title = tr('result_count', { shown, total });
        }

        function syncPanel(visible) {
            panelBtn.setAttribute('aria-pressed', visible ? 'true' : 'false');
            panelBtn.classList.toggle('is-on', !!visible);
        }

        // Nothing to filter (no device yet): the search field is disabled, the CSS hides facets, count, sort and panel toggle.
        function setBare(bare) {
            searchInput.disabled = !!bare;
        }

        function setSearchValue(q) {
            if (searchInput.value !== q) searchInput.value = q;
        }

        function focusSearch() {
            searchInput.focus();
            searchInput.select();
        }

        syncSort();
        return {
            el: filterbar,
            syncView,
            syncSort,
            syncPanel,
            renderFacetCounts,
            renderCount,
            setBare,
            setSearchValue,
            focusSearch,
            searchInput,
            dispose: () => { if (facetObs) facetObs.disconnect(); }
        };
    }

    window.RadarStrip = { createPipeline, createFilterBar };
})();
