/* radar-strip.js - builders for the pipeline/status strip and the persistent filter bar (used by radar-deck.js) */
(function () {
    'use strict';

    const UI = window.RadarUI;
    const el = UI.el;

    // Pipeline strip: phases, progress, KPI tiles. Returns {el, render}.
    function createPipeline(app) {
        const tr = app.tr;
        const state = app.state;
        const pipelineEl = el('div', 'rdr-pipeline');
        const phasesWrap = el('div', 'rdr-phases');
        const phaseOrder = [
            { id: 'arp', label: tr('phase_arp') },
            { id: 'ping', label: tr('phase_ping') },
            { id: 'discovery', label: tr('phase_discovery') },
            { id: 'ports', label: tr('phase_ports') },
            { id: 'deep', label: tr('phase_deep') },
            { id: 'correlate', label: tr('phase_correlate') }
        ];
        const phaseEls = new Map();
        phaseOrder.forEach(p => {
            const pill = el('span', 'rdr-phase-pill');
            pill.appendChild(el('span', 'rdr-phase-dot'));
            pill.appendChild(el('span', '', p.label));
            phasesWrap.appendChild(pill);
            phaseEls.set(p.id, pill);
        });
        pipelineEl.appendChild(phasesWrap);

        const progWrap = el('div', 'rdr-progress-wrap');
        const progTrack = el('div', 'rdr-progress-track');
        const progFill = el('div', 'rdr-progress-fill');
        progTrack.appendChild(progFill);
        const progPct = el('span', 'rdr-progress-pct', '0%');
        progWrap.appendChild(progTrack);
        progWrap.appendChild(progPct);
        pipelineEl.appendChild(progWrap);

        const kpisEl = el('div', 'rdr-kpis');
        function makeKpi(label, cls) {
            const wrap = el('span', 'rdr-kpi' + (cls ? ' ' + cls : ''));
            wrap.appendChild(el('span', '', label));
            const val = el('strong', '', '0');
            wrap.appendChild(val);
            kpisEl.appendChild(wrap);
            return val;
        }
        const kpiTargets = makeKpi(tr('stat_targets'));
        const kpiDevices = makeKpi(tr('stat_devices'));
        const kpiPorts = makeKpi(tr('stat_ports'));
        const kpiNew = makeKpi(tr('stat_new'), 'is-new');
        const kpiWarn = makeKpi(tr('stat_warnings'), 'is-warn');
        const kpiElapsed = makeKpi(tr('stat_elapsed'));
        pipelineEl.appendChild(kpisEl);

        function render() {
            const run = state.currentRun;
            const hosts = app.hosts();
            const prog = (run && run.progress) || {};
            const completed = new Set(prog.completed_phases || []);
            const current = prog.phase || '';
            phaseEls.forEach((pill, id) => {
                pill.classList.toggle('is-done', completed.has(id) || (run && run.status === 'completed'));
                pill.classList.toggle('is-active', state.scanning && current === id);
            });
            const pct = run && run.status === 'completed' ? 100 : Math.max(0, Math.min(100, prog.percent || 0));
            progFill.style.width = pct + '%';
            progPct.textContent = pct + '%';

            const sum = (run && run.summary) || {};
            kpiTargets.textContent = String(prog.total_targets || 0);
            kpiDevices.textContent = String(sum.total_hosts || hosts.length || 0);
            kpiPorts.textContent = String(sum.total_open_ports || hosts.reduce((a, h) => a + ((h.ports || []).length), 0));
            kpiNew.textContent = String(sum.new_hosts || hosts.filter(h => h.diff_status === 'new').length);
            kpiWarn.textContent = String(sum.security_warnings || hosts.reduce((a, h) => a + ((h.security_notes || []).filter(n => n.severity !== 'info').length), 0));
            kpiElapsed.textContent = app.fmt.duration((run && run.duration_ms) || prog.elapsed_ms || 0);
        }

        return { el: pipelineEl, render };
    }

    // Filter bar: view switch, search, facets. The search input stays mounted so focus never drops.
    // Returns {el, syncView, renderFacetCounts, setSearchValue, focusSearch, searchInput}.
    function createFilterBar(app) {
        const tr = app.tr;
        const state = app.state;
        const filterbar = el('div', 'rdr-filterbar');

        const viewSeg = el('div', 'rdr-seg');
        const viewBtns = new Map();
        [
            ['scope', tr('view_scope')],
            ['topology', tr('view_topology')],
            ['cards', tr('view_cards')],
            ['table', tr('view_table')]
        ].forEach(([vid, vlabel]) => {
            const b = el('button', 'rdr-seg-btn' + (vid === state.view ? ' is-active' : ''), vlabel);
            b.type = 'button';
            b.setAttribute('data-act', 'view-' + vid);
            b.addEventListener('click', () => app.actions.setView(vid));
            viewSeg.appendChild(b);
            viewBtns.set(vid, b);
        });
        filterbar.appendChild(viewSeg);

        const searchWrap = el('div', 'rdr-search-wrap');
        const searchIcon = el('span', 'rdr-search-icon');
        searchIcon.innerHTML = UI.icon('search', 13);
        const searchInput = el('input', 'rdr-input rdr-search-input');
        searchInput.type = 'search';
        searchInput.placeholder = tr('search_placeholder');
        searchInput.setAttribute('aria-label', tr('search_placeholder'));
        searchInput.setAttribute('data-act', 'search');
        searchInput.addEventListener('input', () => app.actions.setSearch(searchInput.value));
        searchWrap.appendChild(searchIcon);
        searchWrap.appendChild(searchInput);
        filterbar.appendChild(searchWrap);

        const facetsEl = el('div', 'rdr-facets');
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
            const b = el('button', 'rdr-facet' + (fid === state.facet ? ' is-active' : ''));
            b.type = 'button';
            b.setAttribute('data-act', 'facet-' + fid);
            b.appendChild(el('span', '', flabel));
            const cnt = el('span', 'rdr-facet-count', '0');
            b.appendChild(cnt);
            b.addEventListener('click', () => app.actions.setFacet(fid));
            facetsEl.appendChild(b);
            facetBtns.set(fid, b);
            facetCounts.set(fid, cnt);
        });
        filterbar.appendChild(facetsEl);

        function syncView() {
            viewBtns.forEach((b, k) => b.classList.toggle('is-active', k === state.view));
        }

        function renderFacetCounts() {
            const counts = window.RadarCore.computeFacetCounts(app.hosts());
            facetBtns.forEach((btn, k) => btn.classList.toggle('is-active', k === state.facet));
            facetCounts.forEach((cnt, k) => { cnt.textContent = String(counts[k] || 0); });
        }

        function setSearchValue(q) {
            if (searchInput.value !== q) searchInput.value = q;
        }

        function focusSearch() {
            searchInput.focus();
            searchInput.select();
        }

        return { el: filterbar, syncView, renderFacetCounts, setSearchValue, focusSearch, searchInput };
    }

    window.RadarStrip = { createPipeline, createFilterBar };
})();
