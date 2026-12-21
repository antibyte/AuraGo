/* radar.js - AuraGo Desktop Radar app controller: state, the shared app object, wiring, render loop */
(function () {
    'use strict';

    const instances = new Map();
    const UI = window.RadarUI;
    const el = UI.el;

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
        // Readable label for a discovery source id (backend: internal/radar) or an evidence id ("prefix:detail").
        const srcLabel = (id) => {
            const s = String(id === undefined || id === null ? '' : id);
            switch (s) {
                case 'arp': return 'ARP';
                case 'ping': return 'Ping';
                case 'icmp': return 'ICMP';
                case 'tcp': return 'TCP';
                case 'mdns': return 'mDNS';
                case 'upnp': return 'UPnP';
                case 'netbios': return 'NetBIOS';
                case 'wsd': return 'WSD';
                case 'fritzbox': return 'FRITZ!Box';
                case 'self': return tr('src_self');
                case 'default_gateway': return tr('ev_gateway');
                default: break;
            }
            const i = s.indexOf(':');
            if (i > 0 && i < s.length - 1) {
                const rest = s.slice(i + 1).replace(/_/g, ' ');
                switch (s.slice(0, i)) {
                    case 'oui': return tr('ev_vendor') + ': ' + rest;
                    case 'app': return tr('ev_app') + ': ' + rest;
                    case 'port': return tr('ev_port') + ': ' + rest;
                    case 'mdns': return 'mDNS: ' + rest;
                    case 'upnp': return 'UPnP: ' + rest;
                    case 'wsd': return 'WSD: ' + rest;
                    case 'smb': return 'SMB: ' + rest;
                    default: break;
                }
            }
            return s;
        };

        const lang = UI.uiLang();
        const client = window.RadarAPI.createClient({ api: ctx && ctx.api });
        const audio = window.RadarAudio.createAudio();
        let disposed = false;

        const state = {
            readonly: !!(ctx && ctx.readonly),
            loading: true,
            interfaces: [],
            dockerNotice: null,
            history: [],
            currentRun: null,
            hostsByKey: new Map(),
            hosts: [],
            mode: 'quick',
            subnet: '',
            portProfile: 'homelab_250',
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
            cancelling: false,
            narrow: false
        };
        const drafts = new Map();

        container.textContent = '';
        const root = el('div', 'rdr-app');
        root.setAttribute('data-palette', state.palette);
        container.appendChild(root);
        const live = el('div', 'rdr-sr-only');
        live.setAttribute('aria-live', 'polite');
        live.setAttribute('role', 'status');

        const app = {
            root,
            ctx,
            state,
            client,
            audio,
            tr,
            t,
            catLabel,
            srcLabel,
            prefs: UI.prefs(),
            fmt: {
                ms: UI.fmtMs,
                duration: UI.fmtDuration,
                relTime: (d) => UI.fmtRelTime(d, lang),
                dateTime: (d) => UI.fmtDateTime(d, lang)
            },
            hosts: () => Core.sortHosts(state.hosts, state.sortKey, state.sortDir),
            visibleHosts: () => Core.sortHosts(Core.filterHosts(state.hosts, state.searchQuery, state.facet), state.sortKey, state.sortDir),
            selectedHost: () => (state.selectedKey ? state.hostsByKey.get(state.selectedKey) || null : null),
            isNarrow: () => state.narrow,
            isDisposed: () => disposed,
            actions: {},
            refresh: {}
        };

        // --- Build the UI from the modules ---
        const deck = window.RadarDeck.create(app);
        app.deck = deck;
        const stage = window.RadarStage.create(app);
        app.stage = stage;
        Object.assign(app.actions, window.RadarActions.create(app));

        root.appendChild(deck.el);
        root.appendChild(deck.bannersEl);
        root.appendChild(deck.pipelineEl);
        root.appendChild(deck.filterEl);

        const workspace = el('div', 'rdr-workspace');
        const mainCol = el('div', 'rdr-main-col');
        const cardsPane = el('div', 'rdr-pane');
        cardsPane.hidden = true;
        const tablePane = el('div', 'rdr-pane');
        tablePane.hidden = true;
        mainCol.appendChild(stage.el);
        mainCol.appendChild(cardsPane);
        mainCol.appendChild(tablePane);
        const inspectorEl = el('aside', 'rdr-inspector');
        workspace.appendChild(mainCol);
        workspace.appendChild(inspectorEl);
        root.appendChild(workspace);
        root.appendChild(live);

        // --- Render pieces ---
        function overlayKind(list) {
            if (state.loading) return 'loading';
            if (!state.hosts.length && !state.scanning) return state.currentRun ? 'no-devices' : 'first-run';
            if (!list.length) return 'no-match';
            return 'none';
        }

        function renderActiveResults() {
            const list = app.visibleHosts();
            stage.setOverlay(overlayKind(list));
            if (state.view === 'scope' || state.view === 'topology') {
                stage.setData(list, state.selectedKey);
            } else if (state.view === 'cards') {
                window.RadarViews.renderCards(cardsPane, list, app);
            } else if (state.view === 'table') {
                window.RadarViews.renderTable(tablePane, list, app);
            }
        }

        function renderInspectorPane() {
            const host = app.selectedHost();
            workspace.classList.toggle('is-inspector-hidden', !host && app.isNarrow());
            window.RadarInspector.renderInspector(inspectorEl, app);
        }

        function applyRunSnapshot(run) {
            if (!run) return;
            state.currentRun = run;
            state.hostsByKey.clear();
            (run.hosts || []).forEach(h => state.hostsByKey.set(h.host_key || h.ip, h));
            state.hosts = Array.from(state.hostsByKey.values());
            state.scanning = run.status === 'running' || run.status === 'cancelling';
            state.cancelling = run.status === 'cancelling';
            stage.setScanState(state.scanning, run.progress);
            deck.renderFacetCounts();
            deck.renderPipeline();
            renderActiveResults();
            renderInspectorPane();
            deck.syncControls();
        }

        function upsertHost(host, isNew) {
            if (!host) return;
            const key = host.host_key || host.ip;
            state.hostsByKey.set(key, host);
            state.hosts = Array.from(state.hostsByKey.values());
            if (state.currentRun) {
                state.currentRun.hosts = state.hosts.slice();
            }
            stage.triggerRipple(key, isNew);
            if (isNew) audio.pingDiscovery(host.diff_status === 'new');
        }

        async function refreshState() {
            try {
                const data = await client.getState();
                if (disposed) return;
                state.loading = false;
                state.readonly = !!data.readonly;
                state.interfaces = data.interfaces || [];
                state.dockerNotice = data.docker_notice || null;
                state.history = data.history || [];
                state.errorMsg = '';

                deck.renderInterfaces();
                deck.renderBanners();
                deck.renderHistory();
                if (data.active) {
                    applyRunSnapshot(data.active);
                    subscribeToScan(data.active.id);
                } else if (data.last) {
                    applyRunSnapshot(data.last);
                } else {
                    deck.renderPipeline();
                    renderActiveResults();
                    renderInspectorPane();
                    deck.syncControls();
                }
            } catch (err) {
                if (disposed) return;
                state.loading = false;
                state.errorMsg = tr('load_error') + (err && err.message ? ': ' + err.message : '');
                deck.renderBanners();
                renderActiveResults();
            }
        }

        function subscribeToScan(scanId) {
            client.subscribeScan(scanId, {
                onSnapshot: (run) => applyRunSnapshot(run),
                onEvent: (type, ev) => {
                    if (state.currentRun && ev.progress) state.currentRun.progress = ev.progress;
                    const hostChanged = !!ev.host && (type === 'host_discovered' || type === 'host_updated');
                    if (hostChanged) upsertHost(ev.host, type === 'host_discovered');
                    stage.setScanState(true, ev.progress);
                    deck.renderPipeline();
                    if (hostChanged) {
                        deck.renderFacetCounts();
                        renderActiveResults();
                        if ((ev.host.host_key || ev.host.ip) === state.selectedKey) {
                            renderInspectorPane();
                        }
                    }
                },
                onTerminal: async (termType, ev) => {
                    state.scanning = false;
                    state.cancelling = false;
                    stage.setScanState(false, null);
                    audio.pingComplete();
                    try {
                        const finalRun = await client.getScan(scanId);
                        if (finalRun) applyRunSnapshot(finalRun);
                        const refreshed = await client.getState();
                        state.history = refreshed.history || state.history;
                        deck.renderHistory();
                    } catch (_) {}
                    deck.syncControls();
                    if (termType === 'completed') {
                        const count = (ev.summary && ev.summary.total_hosts) || state.hosts.length;
                        app.actions.notify(tr('scan_complete', { count }), 'success');
                    } else if (termType === 'cancelled') {
                        app.actions.notify(tr('scan_cancelled'), 'info');
                    } else if (termType === 'error') {
                        state.errorMsg = tr('scan_error') + (ev.error ? ': ' + ev.error : '');
                        deck.renderBanners();
                    }
                }
            });
        }

        // Controller internals used by RadarActions.
        app.upsertHost = upsertHost;
        app.applyRunSnapshot = applyRunSnapshot;
        app.subscribeToScan = subscribeToScan;
        app.refreshState = refreshState;
        app.refresh.results = renderActiveResults;
        app.refresh.inspector = renderInspectorPane;
        app.refresh.banners = () => deck.renderBanners();
        app.refresh.pipeline = () => deck.renderPipeline();
        app.refresh.controls = () => { deck.syncControls(); stage.syncControls(); };

        // --- Actions owned by the controller ---
        Object.assign(app.actions, {
            selectHost(hostOrKey) {
                const h = typeof hostOrKey === 'string' ? state.hostsByKey.get(hostOrKey) : hostOrKey;
                if (!h) return;
                state.selectedKey = h.host_key || h.ip;
                workspace.classList.remove('is-inspector-hidden');
                renderActiveResults();
                renderInspectorPane();
            },
            clearSelection() {
                state.selectedKey = '';
                renderActiveResults();
                renderInspectorPane();
            },
            setView(nextView) {
                state.view = nextView;
                deck.syncView();
                stage.setView(nextView);
                cardsPane.hidden = nextView !== 'cards';
                tablePane.hidden = nextView !== 'table';
                renderActiveResults();
            },
            setFacet(id) {
                state.facet = id;
                deck.renderFacetCounts();
                renderActiveResults();
            },
            setSearch(query) {
                state.searchQuery = String(query || '');
                deck.setSearchValue(state.searchQuery);
                renderActiveResults();
            },
            clearFilters() {
                state.facet = 'all';
                state.searchQuery = '';
                deck.setSearchValue('');
                deck.renderFacetCounts();
                renderActiveResults();
            },
            setSort(key, dir) {
                state.sortKey = key;
                state.sortDir = dir === 'desc' ? 'desc' : 'asc';
                renderActiveResults();
            },
            setInspectorTab(id) {
                state.inspectorTab = id;
                renderInspectorPane();
            },
            setPalette(id) {
                state.palette = id;
                root.setAttribute('data-palette', id);
                stage.setPalette(id);
            },
            setScopeMode(id) {
                state.scopeMode = id;
                stage.setScopeMode(id);
            },
            setTopoFilter(id) {
                state.topoFilter = id;
                stage.setTopoFilter(id);
            },
            toggleAudio() {
                const next = !audio.isEnabled();
                audio.setEnabled(next);
                stage.setAudioOn(next);
                if (next) audio.pingSweep();
            },
            async openScan(id) {
                if (!id) return;
                try {
                    const run = await client.getScan(id);
                    if (run) applyRunSnapshot(run);
                } catch (_) {}
            },
            getDraft: (hostKey) => drafts.get(hostKey) || null,
            setDraft(hostKey, patch) {
                drafts.set(hostKey, Object.assign({}, drafts.get(hostKey) || {}, patch));
            },
            clearDraft: (hostKey) => { drafts.delete(hostKey); },
            notify(message, kind) {
                if (ctx && typeof ctx.notify === 'function') {
                    ctx.notify({ title: tr('title'), message, type: kind || 'info' });
                }
            },
            announce(text) {
                live.textContent = '';
                live.textContent = String(text || '');
            }
        });

        // --- Observers ---
        const onPolicy = (ev) => {
            if (ev && ev.detail && typeof ev.detail.readonly === 'boolean') {
                state.readonly = ev.detail.readonly;
                deck.renderBanners();
                app.refresh.controls();
                renderInspectorPane();
            }
        };
        window.addEventListener('aurago:desktop-policy', onPolicy);

        const themeObs = new MutationObserver(() => stage.markThemeDirty());
        if (document.body) {
            themeObs.observe(document.body, { attributes: true, attributeFilter: ['data-theme', 'data-scheme', 'style', 'data-animations'] });
        }

        // "Narrow" follows the app root width, not the window.
        const NARROW_MAX = 920;
        state.narrow = root.clientWidth > 0 && root.clientWidth <= NARROW_MAX;
        const sizeObs = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => {
            const next = root.clientWidth > 0 && root.clientWidth <= NARROW_MAX;
            if (next === state.narrow) return;
            state.narrow = next;
            renderInspectorPane();
        }) : null;
        if (sizeObs) sizeObs.observe(root);

        const cleanup = () => {
            disposed = true;
            client.dispose();
            audio.dispose();
            deck.dispose();
            stage.dispose();
            themeObs.disconnect();
            if (sizeObs) sizeObs.disconnect();
            window.removeEventListener('aurago:desktop-policy', onPolicy);
        };
        instances.set(winId, { cleanup });
        if (ctx && typeof ctx.registerWindowCleanup === 'function') {
            ctx.registerWindowCleanup(winId, cleanup);
        }

        app.refresh.controls();
        stage.setOverlay('loading');
        renderInspectorPane();
        refreshState();
    }

    window.RadarApp = { render, dispose };
})();
