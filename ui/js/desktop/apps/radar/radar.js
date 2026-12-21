/* radar.js - AuraGo Desktop Radar app controller */
(function () {
    'use strict';

    const instances = new Map();

    function el(tag, cls, text) {
        const node = document.createElement(tag);
        if (cls) node.className = cls;
        if (text !== undefined && text !== null) node.textContent = String(text);
        return node;
    }

    function downloadBlob(filename, content, mime) {
        const blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function dispose(winId) {
        const inst = instances.get(winId);
        if (!inst) return;
        instances.delete(winId);
        inst.cleanup();
    }

    function render(container, winId, ctx) {
        dispose(winId);
        const Core = window.RadarCore;
        const t = ctx && typeof ctx.t === 'function' ? ctx.t : (k => k);
        const tr = (key, vars) => {
            const raw = t('radar.' + key);
            if (!vars) return raw;
            return String(raw).replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : ''));
        };
        const catLabel = (cat) => {
            switch (cat) {
                case 'router': return tr('cat_router');
                case 'server': return tr('cat_server');
                case 'nas': return tr('cat_nas');
                case 'workstation': return tr('cat_workstation');
                case 'laptop': return tr('cat_laptop');
                case 'phone': return tr('cat_phone');
                case 'tablet': return tr('cat_tablet');
                case 'smart_tv': return tr('cat_smart_tv');
                case 'speaker': return tr('cat_speaker');
                case 'printer': return tr('cat_printer');
                case 'camera': return tr('cat_camera');
                case 'iot': return tr('cat_iot');
                case 'smarthome': return tr('cat_smarthome');
                case 'console': return tr('cat_console');
                case 'network_switch': return tr('cat_network_switch');
                case 'vm_container': return tr('cat_vm_container');
                default: return tr('cat_unknown');
            }
        };

        const client = window.RadarAPI.createClient({ api: ctx && ctx.api });
        const audio = window.RadarAudio.createAudio();
        let disposed = false;

        const state = {
            readonly: !!(ctx && ctx.readonly),
            interfaces: [],
            dockerNotice: null,
            history: [],
            currentRun: null,
            hostsByKey: new Map(),
            hosts: [],
            mode: 'quick',
            subnet: '',
            customCidr: '',
            portProfile: 'homelab_250',
            customPorts: '',
            speed: 'balanced',
            enableSnmp: false,
            view: 'scope',
            scopeMode: 'latency',
            palette: 'emerald',
            topoFilter: 'all',
            searchQuery: '',
            facet: 'all',
            sortKey: 'ip',
            sortDir: 'asc',
            selectedKey: '',
            inspectorTab: 'overview',
            probingIp: '',
            pingingIp: '',
            pingReport: null,
            errorMsg: '',
            scanning: false,
            cancelling: false
        };

        container.textContent = '';
        const root = el('div', 'rdr-app');
        container.appendChild(root);

        // --- Command Deck ---
        const deck = el('div', 'rdr-deck');
        const brand = el('div', 'rdr-brand');
        const brandIcon = el('div', 'rdr-brand-icon');
        brandIcon.innerHTML = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 12l6.2-6.2"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/></svg>';
        brand.appendChild(brandIcon);
        const brandText = el('div', '');
        brandText.appendChild(el('div', 'rdr-brand-title', tr('title')));
        brandText.appendChild(el('div', 'rdr-brand-sub', tr('subtitle')));
        brand.appendChild(brandText);
        deck.appendChild(brand);

        const subnetSelect = el('select', 'rdr-select');
        subnetSelect.setAttribute('aria-label', tr('subnet_label'));
        const cidrInput = el('input', 'rdr-input rdr-cidr-input');
        cidrInput.type = 'text';
        cidrInput.placeholder = tr('subnet_placeholder');
        cidrInput.setAttribute('aria-label', tr('subnet_custom'));
        cidrInput.hidden = true;

        const modeSeg = el('div', 'rdr-seg');
        modeSeg.setAttribute('role', 'group');
        const quickBtn = el('button', 'rdr-seg-btn is-active', tr('mode_quick'));
        quickBtn.type = 'button';
        quickBtn.title = tr('mode_quick_hint');
        const deepBtn = el('button', 'rdr-seg-btn', tr('mode_deep'));
        deepBtn.type = 'button';
        deepBtn.title = tr('mode_deep_hint');
        modeSeg.appendChild(quickBtn);
        modeSeg.appendChild(deepBtn);

        // Deep Options Popover
        const optsAnchor = el('div', 'rdr-popover-anchor');
        const optsBtn = el('button', 'rdr-btn', tr('options'));
        optsBtn.type = 'button';
        const optsPop = el('div', 'rdr-popover');
        optsPop.hidden = true;

        const profLbl = el('label', 'rdr-field-label', tr('port_profile'));
        const profSel = el('select', 'rdr-select');
        [
            ['homelab_250', tr('profile_homelab')],
            ['top_1000', tr('profile_top1000')],
            ['custom', tr('profile_custom')]
        ].forEach(([v, l]) => { const o = el('option', '', l); o.value = v; profSel.appendChild(o); });
        profLbl.appendChild(profSel);
        optsPop.appendChild(profLbl);

        const customPortsLbl = el('label', 'rdr-field-label', tr('custom_ports'));
        const customPortsIn = el('input', 'rdr-input');
        customPortsIn.type = 'text';
        customPortsIn.placeholder = tr('custom_ports_hint');
        customPortsLbl.appendChild(customPortsIn);
        customPortsLbl.hidden = true;
        optsPop.appendChild(customPortsLbl);

        const spdLbl = el('label', 'rdr-field-label', tr('speed_profile'));
        const spdSel = el('select', 'rdr-select');
        [
            ['polite', tr('speed_polite')],
            ['balanced', tr('speed_balanced')],
            ['fast', tr('speed_fast')]
        ].forEach(([v, l]) => { const o = el('option', '', l); o.value = v; spdSel.appendChild(o); });
        spdSel.value = 'balanced';
        spdLbl.appendChild(spdSel);
        optsPop.appendChild(spdLbl);

        const snmpRow = el('label', 'rdr-checkbox-row');
        const snmpCb = el('input');
        snmpCb.type = 'checkbox';
        snmpRow.appendChild(snmpCb);
        snmpRow.appendChild(el('span', '', tr('enable_snmp')));
        optsPop.appendChild(snmpRow);

        optsAnchor.appendChild(optsBtn);
        optsAnchor.appendChild(optsPop);

        const startBtn = el('button', 'rdr-btn rdr-btn-primary', tr('start_scan'));
        startBtn.type = 'button';
        const stopBtn = el('button', 'rdr-btn rdr-btn-danger', tr('stop_scan'));
        stopBtn.type = 'button';
        stopBtn.hidden = true;

        const ctrlGroup = el('div', 'rdr-control-group');
        ctrlGroup.appendChild(subnetSelect);
        ctrlGroup.appendChild(cidrInput);
        ctrlGroup.appendChild(modeSeg);
        ctrlGroup.appendChild(optsAnchor);
        ctrlGroup.appendChild(startBtn);
        ctrlGroup.appendChild(stopBtn);
        deck.appendChild(ctrlGroup);

        deck.appendChild(el('div', 'rdr-deck-spacer'));

        const historySel = el('select', 'rdr-select');
        historySel.setAttribute('aria-label', tr('history'));
        historySel.style.maxWidth = '190px';
        const delScanBtn = el('button', 'rdr-btn rdr-btn-icon', '🗑');
        delScanBtn.type = 'button';
        delScanBtn.title = tr('delete_scan');
        delScanBtn.setAttribute('aria-label', tr('delete_scan'));

        const expAnchor = el('div', 'rdr-popover-anchor');
        const expBtn = el('button', 'rdr-btn', tr('export'));
        expBtn.type = 'button';
        const expPop = el('div', 'rdr-popover');
        expPop.hidden = true;
        expPop.style.minWidth = '195px';
        [
            ['json', tr('export_json')],
            ['csv', tr('export_csv')],
            ['md', tr('export_md')]
        ].forEach(([fmt, label]) => {
            const mi = el('button', 'rdr-menu-item', label);
            mi.type = 'button';
            mi.addEventListener('click', () => { expPop.hidden = true; handleExport(fmt); });
            expPop.appendChild(mi);
        });
        expAnchor.appendChild(expBtn);
        expAnchor.appendChild(expPop);

        const rightGroup = el('div', 'rdr-control-group');
        rightGroup.appendChild(historySel);
        rightGroup.appendChild(delScanBtn);
        rightGroup.appendChild(expAnchor);
        deck.appendChild(rightGroup);
        root.appendChild(deck);

        // --- Banners ---
        const bannersEl = el('div', 'rdr-banners');
        root.appendChild(bannersEl);

        // --- Pipeline Strip ---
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
        root.appendChild(pipelineEl);

        // --- Persistent Filter & View Bar (keeps search input mounted so focus never drops) ---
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
            b.addEventListener('click', () => switchView(vid));
            viewSeg.appendChild(b);
            viewBtns.set(vid, b);
        });
        filterbar.appendChild(viewSeg);

        const searchWrap = el('div', 'rdr-search-wrap');
        const searchIcon = el('span', 'rdr-search-icon');
        searchIcon.innerHTML = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>';
        const searchInput = el('input', 'rdr-input rdr-search-input');
        searchInput.type = 'search';
        searchInput.placeholder = tr('search_placeholder');
        searchInput.setAttribute('aria-label', tr('search_placeholder'));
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
            b.appendChild(el('span', '', flabel));
            const cnt = el('span', 'rdr-facet-count', '0');
            b.appendChild(cnt);
            b.addEventListener('click', () => {
                state.facet = fid;
                updateFacetButtons();
                renderActiveResults();
            });
            facetsEl.appendChild(b);
            facetBtns.set(fid, b);
            facetCounts.set(fid, cnt);
        });
        filterbar.appendChild(facetsEl);
        root.appendChild(filterbar);

        // --- Split Workspace ---
        const workspace = el('div', 'rdr-workspace');
        const mainCol = el('div', 'rdr-main-col');

        // Tactical Stage (Scope + Topology canvases)
        const stage = el('div', 'rdr-stage');
        stage.setAttribute('data-palette', state.palette);
        const scopeCanvas = el('canvas', 'rdr-canvas');
        scopeCanvas.setAttribute('aria-label', tr('view_scope'));
        const topoCanvas = el('canvas', 'rdr-canvas');
        topoCanvas.setAttribute('aria-label', tr('view_topology'));
        topoCanvas.hidden = true;
        const tooltipEl = el('div', 'rdr-tooltip');
        tooltipEl.hidden = true;

        // Floating HUD pills
        const hudTL = el('div', 'rdr-hud-tl');
        const scopeModePill = el('div', 'rdr-hud-pill');
        const latModeBtn = el('button', 'is-active', tr('scope_mode_latency'));
        latModeBtn.type = 'button';
        const secModeBtn = el('button', '', tr('scope_mode_sectors'));
        secModeBtn.type = 'button';
        scopeModePill.appendChild(latModeBtn);
        scopeModePill.appendChild(secModeBtn);
        hudTL.appendChild(scopeModePill);

        const topoFilterPill = el('div', 'rdr-hud-pill');
        topoFilterPill.hidden = true;
        const topoBtns = new Map();
        [
            ['all', tr('topo_filter_all')],
            ['web', tr('topo_filter_web')],
            ['ssh', tr('topo_filter_ssh')],
            ['smart', tr('topo_filter_smart')],
            ['alerts', tr('topo_filter_alerts')]
        ].forEach(([tf, tl]) => {
            const tb = el('button', tf === 'all' ? 'is-active' : '', tl);
            tb.type = 'button';
            tb.addEventListener('click', () => {
                state.topoFilter = tf;
                topoBtns.forEach((btn, k) => btn.classList.toggle('is-active', k === tf));
                topo.setLinkFilter(tf);
            });
            topoFilterPill.appendChild(tb);
            topoBtns.set(tf, tb);
        });
        hudTL.appendChild(topoFilterPill);

        const hudTR = el('div', 'rdr-hud-tr');
        const palPill = el('div', 'rdr-hud-pill');
        const palBtns = new Map();
        [
            ['emerald', '#10b981', tr('palette_emerald')],
            ['cyan', '#06b6d4', tr('palette_cyan')],
            ['amber', '#f59e0b', tr('palette_amber')],
            ['theme', 'var(--vd-accent, #10b981)', tr('palette_theme')]
        ].forEach(([pid, pcol, plabel]) => {
            const pb = el('button', pid === state.palette ? 'is-active' : '');
            pb.type = 'button';
            pb.title = plabel;
            const dot = el('span', 'rdr-palette-dot');
            dot.style.background = pcol;
            pb.appendChild(dot);
            pb.addEventListener('click', () => {
                state.palette = pid;
                stage.setAttribute('data-palette', pid);
                palBtns.forEach((btn, k) => btn.classList.toggle('is-active', k === pid));
                scope.setPalette(pid);
            });
            palPill.appendChild(pb);
            palBtns.set(pid, pb);
        });
        hudTR.appendChild(palPill);

        const audioPill = el('div', 'rdr-hud-pill');
        const audioBtn = el('button', '', tr('audio_off'));
        audioBtn.type = 'button';
        audioBtn.addEventListener('click', () => {
            const next = !audio.isEnabled();
            audio.setEnabled(next);
            audioBtn.textContent = next ? tr('audio_on') : tr('audio_off');
            audioBtn.classList.toggle('is-active', next);
            if (next) audio.pingSweep();
        });
        audioPill.appendChild(audioBtn);
        hudTR.appendChild(audioPill);

        const hudBR = el('div', 'rdr-hud-br');
        const zoomPill = el('div', 'rdr-hud-pill');
        const zoomOutBtn = el('button', '', '−');
        zoomOutBtn.type = 'button';
        zoomOutBtn.setAttribute('aria-label', tr('zoom_out'));
        const zoomValBtn = el('button', 'rdr-mono', '100%');
        zoomValBtn.type = 'button';
        zoomValBtn.setAttribute('aria-label', tr('zoom_reset'));
        const zoomInBtn = el('button', '', '+');
        zoomInBtn.type = 'button';
        zoomInBtn.setAttribute('aria-label', tr('zoom_in'));
        zoomPill.appendChild(zoomOutBtn);
        zoomPill.appendChild(zoomValBtn);
        zoomPill.appendChild(zoomInBtn);
        hudBR.appendChild(zoomPill);

        const emptyOverlay = el('div', 'rdr-empty-overlay');
        const emptyCard = el('div', 'rdr-empty-card');
        emptyCard.appendChild(el('h3', '', tr('empty_title')));
        emptyCard.appendChild(el('p', '', tr('empty_body')));
        const emptyStartBtn = el('button', 'rdr-btn rdr-btn-primary', tr('start_scan'));
        emptyStartBtn.type = 'button';
        emptyCard.appendChild(emptyStartBtn);
        emptyOverlay.appendChild(emptyCard);

        stage.appendChild(scopeCanvas);
        stage.appendChild(topoCanvas);
        stage.appendChild(hudTL);
        stage.appendChild(hudTR);
        stage.appendChild(hudBR);
        stage.appendChild(tooltipEl);
        stage.appendChild(emptyOverlay);

        const cardsPane = el('div', 'rdr-pane');
        cardsPane.hidden = true;
        const tablePane = el('div', 'rdr-pane');
        tablePane.hidden = true;

        mainCol.appendChild(stage);
        mainCol.appendChild(cardsPane);
        mainCol.appendChild(tablePane);

        const inspectorEl = el('aside', 'rdr-inspector');
        workspace.appendChild(mainCol);
        workspace.appendChild(inspectorEl);
        root.appendChild(workspace);

        const scope = window.RadarScope.createScope(scopeCanvas, tooltipEl, {
            tr,
            catLabel,
            onSelect: (h) => selectHost(h),
            onZoomChange: (z) => { zoomValBtn.textContent = Math.round(z * 100) + '%'; }
        });

        const topo = window.RadarTopology.createTopology(topoCanvas, tooltipEl, {
            tr,
            onSelect: (h) => selectHost(h)
        });

        function notify(msg, tone) {
            if (ctx && typeof ctx.notify === 'function') {
                ctx.notify({ title: tr('title'), message: msg, type: tone || 'info' });
            }
        }

        function filteredHosts() {
            return Core.sortHosts(Core.filterHosts(state.hosts, state.searchQuery, state.facet), state.sortKey, state.sortDir);
        }

        function updateFacetButtons() {
            const counts = Core.computeFacetCounts(state.hosts);
            facetBtns.forEach((btn, k) => btn.classList.toggle('is-active', k === state.facet));
            facetCounts.forEach((cnt, k) => { cnt.textContent = String(counts[k] || 0); });
        }

        function renderBanners() {
            bannersEl.textContent = '';
            if (state.errorMsg) {
                const b = el('div', 'rdr-banner rdr-banner-err');
                b.appendChild(el('span', 'rdr-banner-dot'));
                b.appendChild(el('span', '', state.errorMsg));
                bannersEl.appendChild(b);
            }
            if (state.dockerNotice && state.dockerNotice.limited_l2) {
                const b = el('div', 'rdr-banner rdr-banner-warn');
                b.appendChild(el('span', 'rdr-banner-dot'));
                const wrap = el('div', '');
                wrap.appendChild(el('strong', '', tr('docker_bridge_title') + ': '));
                wrap.appendChild(el('span', '', tr('docker_bridge_body')));
                b.appendChild(wrap);
                bannersEl.appendChild(b);
            }
            if (state.readonly) {
                const b = el('div', 'rdr-banner rdr-banner-info');
                b.appendChild(el('span', 'rdr-banner-dot'));
                b.appendChild(el('span', '', tr('readonly_banner')));
                bannersEl.appendChild(b);
            }
        }

        function syncControlStates() {
            startBtn.hidden = state.scanning;
            startBtn.disabled = state.readonly;
            emptyStartBtn.disabled = state.readonly || state.scanning;
            stopBtn.hidden = !state.scanning;
            stopBtn.disabled = state.cancelling;
            stopBtn.textContent = state.cancelling ? tr('cancelling') : tr('stop_scan');
            delScanBtn.disabled = state.readonly || !state.currentRun || state.scanning;
            expBtn.disabled = !state.currentRun;
            quickBtn.classList.toggle('is-active', state.mode === 'quick');
            deepBtn.classList.toggle('is-active', state.mode === 'deep');
        }

        function renderPipeline() {
            const run = state.currentRun;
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
            kpiDevices.textContent = String(sum.total_hosts || state.hosts.length || 0);
            kpiPorts.textContent = String(sum.total_open_ports || state.hosts.reduce((a, h) => a + ((h.ports || []).length), 0));
            kpiNew.textContent = String(sum.new_hosts || state.hosts.filter(h => h.diff_status === 'new').length);
            kpiWarn.textContent = String(sum.security_warnings || state.hosts.reduce((a, h) => a + ((h.security_notes || []).filter(n => n.severity !== 'info').length), 0));
            kpiElapsed.textContent = Core.formatDuration((run && run.duration_ms) || prog.elapsed_ms || 0);
        }

        function renderHistory() {
            historySel.textContent = '';
            if (!state.history.length) {
                const o = el('option', '', tr('history_empty'));
                o.value = '';
                historySel.appendChild(o);
                return;
            }
            state.history.forEach(item => {
                const when = item.started_at ? new Date(item.started_at).toLocaleString() : item.id;
                const modeLbl = item.mode === 'deep' ? tr('mode_deep') : tr('mode_quick');
                const o = el('option', '', modeLbl + ' · ' + item.subnet + ' · ' + when);
                o.value = item.id;
                if (state.currentRun && state.currentRun.id === item.id) o.selected = true;
                historySel.appendChild(o);
            });
        }

        function renderActiveResults() {
            const list = filteredHosts();
            emptyOverlay.hidden = state.hosts.length > 0 || state.scanning;
            if (state.view === 'scope') {
                scope.setData(list, state.selectedKey);
            } else if (state.view === 'topology') {
                topo.setData(list, state.selectedKey);
            } else if (state.view === 'cards') {
                window.RadarViews.renderCards(cardsPane, list, { selectedKey: state.selectedKey, totalHosts: state.hosts.length }, {
                    tr,
                    catLabel,
                    onSelect: selectHost
                });
            } else if (state.view === 'table') {
                window.RadarViews.renderTable(tablePane, list, {
                    selectedKey: state.selectedKey,
                    totalHosts: state.hosts.length,
                    sortKey: state.sortKey,
                    sortDir: state.sortDir
                }, {
                    tr,
                    catLabel,
                    onSelect: selectHost,
                    onSort: (col) => {
                        if (state.sortKey === col) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
                        else { state.sortKey = col; state.sortDir = 'asc'; }
                        renderActiveResults();
                    }
                });
            }
        }

        function renderInspectorPane() {
            const host = state.selectedKey ? state.hostsByKey.get(state.selectedKey) : null;
            workspace.classList.toggle('is-inspector-hidden', !host && window.innerWidth <= 920);
            window.RadarInspector.renderInspector(inspectorEl, {
                selectedHost: host,
                inspectorTab: state.inspectorTab,
                readonly: state.readonly,
                probingIp: state.probingIp,
                pingingIp: state.pingingIp,
                pingReport: state.pingReport
            }, {
                tr,
                catLabel,
                closeLabel: t('desktop.close'),
                onTabChange: (tab) => { state.inspectorTab = tab; renderInspectorPane(); },
                onCloseInspector: () => { state.selectedKey = ''; workspace.classList.add('is-inspector-hidden'); renderActiveResults(); renderInspectorPane(); },
                onDeepProbe: handleDeepProbe,
                onLivePing: handleLivePing,
                onWoL: handleWoL,
                onQuickConnect: handleQuickConnect,
                onImportInventory: handleImportInventory,
                onSaveMeta: handleSaveMeta,
                onCopyText: handleCopyText
            });
        }

        function selectHost(h) {
            if (!h) return;
            state.selectedKey = h.host_key || h.ip;
            workspace.classList.remove('is-inspector-hidden');
            renderActiveResults();
            renderInspectorPane();
        }

        function switchView(nextView) {
            state.view = nextView;
            viewBtns.forEach((b, k) => b.classList.toggle('is-active', k === nextView));
            const isStage = nextView === 'scope' || nextView === 'topology';
            stage.hidden = !isStage;
            scopeCanvas.hidden = nextView !== 'scope';
            topoCanvas.hidden = nextView !== 'topology';
            scopeModePill.hidden = nextView !== 'scope';
            topoFilterPill.hidden = nextView !== 'topology';
            zoomPill.hidden = nextView !== 'scope';
            cardsPane.hidden = nextView !== 'cards';
            tablePane.hidden = nextView !== 'table';
            tooltipEl.hidden = true;
            if (nextView === 'scope') { scope.resize(); scope.resume(); }
            if (nextView === 'topology') topo.resize();
            renderActiveResults();
        }

        function applyRunSnapshot(run) {
            if (!run) return;
            state.currentRun = run;
            state.hostsByKey.clear();
            (run.hosts || []).forEach(h => state.hostsByKey.set(h.host_key || h.ip, h));
            state.hosts = Array.from(state.hostsByKey.values());
            state.scanning = run.status === 'running' || run.status === 'cancelling';
            state.cancelling = run.status === 'cancelling';
            const prog = run.progress || {};
            scope.setScanState(state.scanning, prog.active_host, prog.active_probe);
            updateFacetButtons();
            renderPipeline();
            renderActiveResults();
            renderInspectorPane();
            syncControlStates();
        }

        function upsertHost(host, isNew) {
            if (!host) return;
            const key = host.host_key || host.ip;
            state.hostsByKey.set(key, host);
            state.hosts = Array.from(state.hostsByKey.values());
            if (state.currentRun) {
                state.currentRun.hosts = state.hosts.slice();
            }
            scope.triggerRipple(key, isNew);
            if (isNew) audio.pingDiscovery(host.diff_status === 'new');
        }

        async function refreshState() {
            try {
                const data = await client.getState();
                if (disposed) return;
                state.readonly = !!data.readonly;
                state.interfaces = data.interfaces || [];
                state.dockerNotice = data.docker_notice || null;
                state.history = data.history || [];
                state.errorMsg = '';

                subnetSelect.textContent = '';
                state.interfaces.forEach(iface => {
                    const o = el('option', '', iface.name + ' · ' + iface.cidr + ' (' + iface.host_count + ')');
                    o.value = iface.cidr;
                    if (iface.is_default) o.selected = true;
                    subnetSelect.appendChild(o);
                });
                const cust = el('option', '', tr('subnet_custom'));
                cust.value = '__custom__';
                subnetSelect.appendChild(cust);
                if (state.interfaces.length && !state.subnet) {
                    const def = state.interfaces.find(i => i.is_default) || state.interfaces[0];
                    state.subnet = def.cidr;
                    subnetSelect.value = def.cidr;
                }

                renderBanners();
                renderHistory();
                if (data.active) {
                    applyRunSnapshot(data.active);
                    subscribeToScan(data.active.id);
                } else if (data.last) {
                    applyRunSnapshot(data.last);
                } else {
                    renderPipeline();
                    renderActiveResults();
                    renderInspectorPane();
                    syncControlStates();
                }
            } catch (err) {
                if (disposed) return;
                state.errorMsg = tr('load_error') + (err && err.message ? ': ' + err.message : '');
                renderBanners();
            }
        }

        function subscribeToScan(scanId) {
            client.subscribeScan(scanId, {
                onSnapshot: (run) => applyRunSnapshot(run),
                onEvent: (type, ev) => {
                    if (state.currentRun && ev.progress) state.currentRun.progress = ev.progress;
                    const hostChanged = !!ev.host && (type === 'host_discovered' || type === 'host_updated');
                    if (hostChanged) upsertHost(ev.host, type === 'host_discovered');
                    const prog = ev.progress || {};
                    scope.setScanState(true, prog.active_host, prog.active_probe);
                    renderPipeline();
                    if (hostChanged) {
                        updateFacetButtons();
                        renderActiveResults();
                        if ((ev.host.host_key || ev.host.ip) === state.selectedKey) {
                            renderInspectorPane();
                        }
                    }
                },
                onTerminal: async (termType, ev) => {
                    state.scanning = false;
                    state.cancelling = false;
                    scope.setScanState(false, '', '');
                    audio.pingComplete();
                    try {
                        const finalRun = await client.getScan(scanId);
                        if (finalRun) applyRunSnapshot(finalRun);
                        const refreshed = await client.getState();
                        state.history = refreshed.history || state.history;
                        renderHistory();
                    } catch (_) {}
                    syncControlStates();
                    if (termType === 'completed') {
                        const count = (ev.summary && ev.summary.total_hosts) || state.hosts.length;
                        notify(tr('scan_complete', { count }), 'success');
                    } else if (termType === 'cancelled') {
                        notify(tr('scan_cancelled'), 'info');
                    } else if (termType === 'error') {
                        state.errorMsg = tr('scan_error') + (ev.error ? ': ' + ev.error : '');
                        renderBanners();
                    }
                }
            });
        }

        async function handleStartScan() {
            if (state.readonly || state.scanning) return;
            state.errorMsg = '';
            renderBanners();
            const chosenSubnet = subnetSelect.value === '__custom__' ? cidrInput.value.trim() : subnetSelect.value;
            const payload = {
                mode: state.mode,
                subnet: chosenSubnet,
                port_profile: state.portProfile,
                custom_ports: state.portProfile === 'custom' ? customPortsIn.value.trim() : '',
                speed: state.speed,
                enable_snmp: state.enableSnmp
            };
            try {
                const res = await client.startScan(payload);
                if (disposed || !res || !res.id) return;
                state.scanning = true;
                state.cancelling = false;
                state.currentRun = { id: res.id, mode: state.mode, subnet: chosenSubnet, status: 'running', progress: { phase: 'init', percent: 2 }, hosts: [] };
                state.hostsByKey.clear();
                state.hosts = [];
                scope.setScanState(true, '', '');
                audio.pingSweep();
                renderPipeline();
                renderActiveResults();
                syncControlStates();
                subscribeToScan(res.id);
            } catch (err) {
                state.errorMsg = tr('scan_error') + (err && err.message ? ': ' + err.message : '');
                renderBanners();
            }
        }

        async function handleStopScan() {
            if (!state.scanning || state.cancelling) return;
            state.cancelling = true;
            syncControlStates();
            try {
                await client.cancelScan(state.currentRun ? state.currentRun.id : 'active');
            } catch (_) {
                state.cancelling = false;
                syncControlStates();
            }
        }

        async function handleDeleteScan() {
            if (state.readonly || !state.currentRun || state.scanning) return;
            const ok = ctx && typeof ctx.confirmDialog === 'function'
                ? await ctx.confirmDialog(tr('delete_scan'), tr('delete_scan_confirm'))
                : true;
            if (!ok) return;
            try {
                await client.deleteScan(state.currentRun.id);
                state.currentRun = null;
                state.hostsByKey.clear();
                state.hosts = [];
                state.selectedKey = '';
                await refreshState();
            } catch (err) {
                state.errorMsg = err && err.message ? err.message : tr('load_error');
                renderBanners();
            }
        }

        async function handleExport(fmt) {
            if (!state.currentRun) return;
            const stamp = (state.currentRun.id || 'scan').slice(0, 12);
            let name = 'radar-' + stamp + '.json';
            let content = '';
            let mime = 'application/json;charset=utf-8';
            if (fmt === 'csv') {
                name = 'radar-' + stamp + '.csv';
                content = Core.buildCSVReport(state.currentRun);
                mime = 'text/csv;charset=utf-8';
            } else if (fmt === 'md') {
                name = 'radar-' + stamp + '.md';
                content = Core.buildMarkdownReport(state.currentRun);
                mime = 'text/markdown;charset=utf-8';
            } else {
                content = Core.buildJSONReport(state.currentRun);
            }
            if (ctx && typeof ctx.saveFileDialog === 'function' && !state.readonly) {
                const picked = await ctx.saveFileDialog({ defaultName: name, title: tr('export'), confirmOverwrite: false });
                if (!picked || picked.canceled) return;
                const targetPath = typeof picked === 'string' ? picked : picked.path;
                if (!targetPath) return;
                try {
                    const fileUrl = '/api/desktop/file?path=' + encodeURIComponent(targetPath);
                    const probe = await fetch(fileUrl, { method: 'HEAD', credentials: 'same-origin', cache: 'no-store' });
                    const headers = { 'Content-Type': 'application/json' };
                    if (probe.ok) {
                        const etag = probe.headers.get('ETag');
                        if (!etag) throw new Error('missing ETag');
                        headers['If-Match'] = etag;
                    } else if (probe.status === 404) {
                        headers['If-None-Match'] = '*';
                    } else {
                        throw new Error('HTTP ' + probe.status);
                    }
                    const writeFn = typeof ctx.api === 'function' ? ctx.api : null;
                    if (writeFn) {
                        await writeFn('/api/desktop/file', {
                            method: 'PUT',
                            headers,
                            body: JSON.stringify({ path: targetPath, content })
                        });
                    } else {
                        const resp = await fetch('/api/desktop/file', {
                            method: 'PUT',
                            credentials: 'same-origin',
                            headers,
                            body: JSON.stringify({ path: targetPath, content })
                        });
                        if (!resp.ok) throw new Error('HTTP ' + resp.status);
                    }
                    notify(tr('export_saved', { path: targetPath }), 'success');
                } catch (err) {
                    notify(tr('scan_error') + (err && err.message ? ': ' + err.message : ''), 'error');
                }
                return;
            }
            downloadBlob(name, content, mime);
        }

        async function handleDeepProbe(host) {
            if (state.readonly) return;
            state.probingIp = host.ip;
            renderInspectorPane();
            try {
                const updated = await client.probeHost({
                    host: host.ip,
                    port_profile: state.portProfile,
                    custom_ports: state.portProfile === 'custom' ? customPortsIn.value.trim() : '',
                    speed: state.speed,
                    enable_snmp: state.enableSnmp
                });
                if (disposed) return;
                upsertHost(updated, false);
                state.selectedKey = updated.host_key || updated.ip;
                renderActiveResults();
                notify(tr('probe_done', { ip: host.ip }), 'success');
            } catch (err) {
                notify(tr('scan_error') + ': ' + (err && err.message ? err.message : ''), 'error');
            } finally {
                state.probingIp = '';
                renderInspectorPane();
            }
        }

        async function handleLivePing(host) {
            if (state.readonly) return;
            state.pingingIp = host.ip;
            state.pingReport = null;
            renderInspectorPane();
            try {
                const rep = await client.livePing(host.ip, 10);
                if (disposed) return;
                state.pingReport = rep;
            } catch (err) {
                notify(tr('scan_error') + ': ' + (err && err.message ? err.message : ''), 'error');
            } finally {
                state.pingingIp = '';
                renderInspectorPane();
            }
        }

        async function handleWoL(host) {
            if (state.readonly || !host.mac) return;
            const ok = ctx && typeof ctx.confirmDialog === 'function'
                ? await ctx.confirmDialog(tr('action_wol'), tr('action_wol_confirm', { mac: host.mac }))
                : true;
            if (!ok) return;
            try {
                await client.sendWoL(host.mac, '');
                notify(tr('action_wol_sent', { mac: host.mac }), 'success');
            } catch (err) {
                notify(err && err.message ? err.message : tr('scan_error'), 'error');
            }
        }

        function handleQuickConnect(host) {
            if (ctx && typeof ctx.openApp === 'function') {
                ctx.openApp('quick-connect', {
                    device_id: host.inventory_id || '',
                    host: host.ip,
                    name: host.display_name || host.ip
                });
            }
        }

        async function handleImportInventory(host) {
            if (state.readonly) return;
            try {
                await client.importInventory({
                    name: host.custom_label || host.display_name || host.ip,
                    ip: host.ip,
                    mac: host.mac || '',
                    category: host.category || 'device',
                    description: host.vendor || host.os_guess || ''
                });
                notify(tr('action_import_done'), 'success');
            } catch (err) {
                notify(err && err.message ? err.message : tr('scan_error'), 'error');
            }
        }

        async function handleSaveMeta(host, meta) {
            if (state.readonly) return;
            try {
                const saved = await client.updateHostMeta(host.host_key || host.ip, meta);
                const updated = Object.assign({}, host, {
                    custom_label: saved.custom_label || '',
                    notes: saved.notes || '',
                    trusted: !!saved.trusted,
                    display_name: saved.custom_label || host.display_name
                });
                upsertHost(updated, false);
                renderActiveResults();
                renderInspectorPane();
                notify(tr('meta_saved'), 'success');
            } catch (err) {
                notify(err && err.message ? err.message : tr('scan_error'), 'error');
            }
        }

        function handleCopyText(text) {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(String(text || '')).then(() => notify(tr('copied'), 'success')).catch(() => {});
            }
        }

        // Wire UI Events
        subnetSelect.addEventListener('change', () => {
            cidrInput.hidden = subnetSelect.value !== '__custom__';
            if (subnetSelect.value !== '__custom__') state.subnet = subnetSelect.value;
        });
        quickBtn.addEventListener('click', () => { state.mode = 'quick'; syncControlStates(); });
        deepBtn.addEventListener('click', () => { state.mode = 'deep'; syncControlStates(); });
        optsBtn.addEventListener('click', (ev) => { ev.stopPropagation(); expPop.hidden = true; optsPop.hidden = !optsPop.hidden; });
        expBtn.addEventListener('click', (ev) => { ev.stopPropagation(); optsPop.hidden = true; expPop.hidden = !expPop.hidden; });
        profSel.addEventListener('change', () => {
            state.portProfile = profSel.value;
            customPortsLbl.hidden = profSel.value !== 'custom';
        });
        spdSel.addEventListener('change', () => { state.speed = spdSel.value; });
        snmpCb.addEventListener('change', () => { state.enableSnmp = snmpCb.checked; });
        startBtn.addEventListener('click', handleStartScan);
        emptyStartBtn.addEventListener('click', handleStartScan);
        stopBtn.addEventListener('click', handleStopScan);
        delScanBtn.addEventListener('click', handleDeleteScan);
        historySel.addEventListener('change', async () => {
            const id = historySel.value;
            if (!id) return;
            try {
                const run = await client.getScan(id);
                if (run) applyRunSnapshot(run);
            } catch (_) {}
        });
        searchInput.addEventListener('input', () => {
            state.searchQuery = searchInput.value;
            renderActiveResults();
        });
        latModeBtn.addEventListener('click', () => {
            state.scopeMode = 'latency';
            latModeBtn.classList.add('is-active');
            secModeBtn.classList.remove('is-active');
            scope.setMode('latency');
        });
        secModeBtn.addEventListener('click', () => {
            state.scopeMode = 'sectors';
            secModeBtn.classList.add('is-active');
            latModeBtn.classList.remove('is-active');
            scope.setMode('sectors');
        });
        zoomInBtn.addEventListener('click', () => scope.setZoom(scope.getZoom() * 1.2));
        zoomOutBtn.addEventListener('click', () => scope.setZoom(scope.getZoom() * 0.83));
        zoomValBtn.addEventListener('click', () => scope.resetView());

        const onDocClick = (ev) => {
            if (!optsAnchor.contains(ev.target)) optsPop.hidden = true;
            if (!expAnchor.contains(ev.target)) expPop.hidden = true;
        };
        document.addEventListener('click', onDocClick);

        const onPolicy = (ev) => {
            if (ev && ev.detail && typeof ev.detail.readonly === 'boolean') {
                state.readonly = ev.detail.readonly;
                renderBanners();
                syncControlStates();
                renderInspectorPane();
            }
        };
        window.addEventListener('aurago:desktop-policy', onPolicy);

        const themeObs = new MutationObserver(() => scope.markThemeDirty());
        if (document.body) {
            themeObs.observe(document.body, { attributes: true, attributeFilter: ['data-theme', 'data-scheme', 'style', 'data-animations'] });
        }

        const cleanup = () => {
            disposed = true;
            client.dispose();
            audio.dispose();
            scope.dispose();
            topo.dispose();
            themeObs.disconnect();
            document.removeEventListener('click', onDocClick);
            window.removeEventListener('aurago:desktop-policy', onPolicy);
        };
        instances.set(winId, { cleanup });
        if (ctx && typeof ctx.registerWindowCleanup === 'function') {
            ctx.registerWindowCleanup(winId, cleanup);
        }

        syncControlStates();
        renderInspectorPane();
        refreshState();
    }

    window.RadarApp = { render, dispose };
})();
