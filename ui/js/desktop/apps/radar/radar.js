/* radar.js - AuraGo Desktop Radar app controller: state, the shared app object, wiring, layout, render loop */
(function () {
    'use strict';

    const instances = new Map();
    const UI = window.RadarUI;
    const el = UI.el;

    // Controller of one Radar window. Everything that used to be module-level state lives on the instance (state.ui), so several
    // open windows never share focus targets, flashes or expanded lists. The desktop disposes a window through RadarApp.dispose(winId)
    // (desktop-foundation.js callAppDispose when the window closes) and, in addition, through ctx.registerWindowCleanup; cleanup is idempotent.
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
        // Banner title for a failed action (literal keys only).
        const errorTitle = (kind) => {
            switch (kind) {
                case 'load': return tr('err_load_title');
                case 'scan': return tr('scan_error');
                case 'probe': return tr('err_probe_title');
                case 'ping': return tr('err_ping_title');
                case 'wol': return tr('err_wol_title');
                case 'export': return tr('err_export_title');
                case 'delete': return tr('err_delete_title');
                case 'meta': return tr('err_meta_title');
                case 'inventory': return tr('err_inventory_title');
                default: return tr('err_unknown');
            }
        };

        // Readable sentence for a server error code (backend: internal/server/radar.go). '' for codes that are not known.
        const errorText = (code) => {
            switch (code) {
                case 'desktop_disabled': return tr('errmsg_desktop_disabled');
                case 'radar_disabled': return tr('errmsg_radar_disabled');
                case 'radar_admin_login_required': return tr('errmsg_radar_admin_login_required');
                case 'radar_unavailable': return tr('errmsg_radar_unavailable');
                case 'csrf_check_failed': return tr('errmsg_csrf_check_failed');
                case 'desktop_readonly': return tr('errmsg_desktop_readonly');
                case 'not_found': return tr('errmsg_not_found');
                case 'invalid_request': return tr('errmsg_invalid_request');
                case 'radar_scan_running': return tr('errmsg_radar_scan_running');
                case 'radar_error': return tr('errmsg_radar_error');
                case 'streaming_unsupported': return tr('errmsg_streaming_unsupported');
                case 'radar_probe_busy': return tr('errmsg_radar_probe_busy');
                case 'invalid_broadcast_ip': return tr('errmsg_invalid_broadcast_ip');
                case 'wol_failed': return tr('errmsg_wol_failed');
                case 'inventory_unavailable': return tr('errmsg_inventory_unavailable');
                case 'invalid_host': return tr('errmsg_invalid_host');
                case 'inventory_import_failed': return tr('errmsg_inventory_import_failed');
                default: return '';
            }
        };
        // {text, code}: a readable sentence plus, for unknown server codes only, the raw code (shown small in mono for support).
        const errorInfo = (err) => {
            const raw = (err && err.message ? String(err.message) : (typeof err === 'string' ? err : '')).trim();
            const code = String((err && (err.code || (err.body && err.body.error))) || raw).trim();
            if (!raw && !code) return { text: tr('errmsg_generic'), code: '' };
            const known = errorText(code);
            if (known) return { text: known, code: '' };
            if (/failed to fetch|networkerror|network request failed|load failed|timed? ?out/i.test(raw)) {
                return { text: tr('errmsg_network'), code: '' };
            }
            return { text: tr('errmsg_generic'), code: code.slice(0, 120) };
        };
        // Security notes: titles (and fixed-sentence details) are translated by the stable engine code; unknown codes keep the server text.
        const noteTitle = (n) => {
            switch (n && n.code) {
                case 'cleartext_ftp': return tr('note_cleartext_ftp_title');
                case 'cleartext_telnet': return tr('note_cleartext_telnet_title');
                case 'redis_no_auth': return tr('note_redis_no_auth_title');
                case 'mqtt_anonymous': return tr('note_mqtt_anonymous_title');
                case 'tls_expired': return tr('note_tls_expired_title');
                case 'tls_expiring_soon': return tr('note_tls_expiring_soon_title');
                case 'randomized_mac': return tr('note_randomized_mac_title');
                default: return (n && n.title) || '';
            }
        };
        const noteDetail = (n) => {
            switch (n && n.code) {
                case 'cleartext_ftp': return tr('note_cleartext_ftp_detail');
                case 'cleartext_telnet': return tr('note_cleartext_telnet_detail');
                case 'redis_no_auth': return tr('note_redis_no_auth_detail');
                case 'mqtt_anonymous': return tr('note_mqtt_anonymous_detail');
                case 'randomized_mac': return tr('note_randomized_mac_detail');
                default: return (n && n.detail) || '';
            }
        };

        const lang = UI.uiLang();
        const prefs = UI.prefs();
        const client = window.RadarAPI.createClient({ api: ctx && ctx.api });
        const audio = window.RadarAudio.createAudio();
        let disposed = false;

        const pick = (name, allowed, fallback) => {
            const v = prefs.get(name, fallback);
            return allowed.indexOf(v) >= 0 ? v : fallback;
        };

        const state = {
            readonly: !!(ctx && ctx.readonly),
            enabled: true,
            loading: true,
            interfaces: [],
            dockerNotice: null,
            history: [],
            currentRun: null,
            hostsByKey: new Map(),
            monitoredHosts: new Set(),
            hosts: [],
            mode: pick('mode', ['quick', 'deep'], 'quick'),
            subnet: '',
            portProfile: pick('portProfile', ['homelab_250', 'top_1000', 'custom'], 'homelab_250'),
            speed: pick('speed', ['polite', 'balanced', 'fast'], 'balanced'),
            enableSnmp: false,
            view: pick('view', ['scope', 'topology', 'cards', 'table'], 'scope'),
            scopeMode: pick('scopeMode', ['latency', 'sectors'], 'latency'),
            palette: pick('palette', ['emerald', 'cyan', 'amber', 'theme'], 'emerald'),
            topoFilter: 'all',
            searchQuery: '',
            facet: 'all',
            sortKey: pick('sortKey', ['ip', 'name', 'mac', 'category', 'rtt', 'ports', 'status'], 'ip'),
            sortDir: pick('sortDir', ['asc', 'desc'], 'asc'),
            selectedKey: '',
            inspectorTab: 'overview',
            probingIp: '',
            pingingIp: '',
            pingReport: null,
            error: null,
            errorMsg: '',
            loadFailed: false,
            dismissedReadonly: false,
            scanning: false,
            starting: false,
            cancelling: false,
            // per-window UI memory of the dossier and the overview
            ui: { pendingFocus: '', pointerTab: false, copied: { kind: '', until: 0 }, wolSent: { ip: '', until: 0 }, savedFlash: null, catsExpanded: false },
            narrow: false,
            panelShown: prefs.get('panelShown', true) !== false,
            overviewSheet: false,
            overviewForce: false
        };
        const drafts = new Map();
        // Run generation: bumped whenever the shown run is replaced on purpose (start, open from history). A late response of an older
        // request must not overwrite what the user sees now. stateReq does the same for overlapping /state loads.
        let runGen = 0;
        let stateReq = 0;
        let inspTimer = 0;
        let inspSig = '';
        let sheetOpen = false;
        let sheetOpener = null;
        let lastPhase = '';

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
            noteTitle,
            noteDetail,
            errorInfo,
            prefs,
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
            nextRun: () => ++runGen,
            runToken: () => runGen,
            actions: {},
            refresh: {}
        };

        // --- Build the UI from the modules ---
        app.monitors = window.RadarMonitors.create(app);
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
        const scrim = el('button', 'rdr-scrim');
        scrim.type = 'button';
        scrim.tabIndex = -1;
        scrim.setAttribute('aria-label', tr('panel_close'));
        const inspectorEl = el('aside', 'rdr-inspector');
        const inspectorMount = el('div', 'rdr-inspector-mount');
        inspectorEl.appendChild(inspectorMount);
        const disabledView = el('div', 'rdr-disabled-view rdr-empty');
        disabledView.hidden = true;
        const disabledIcon = UI.iconEl('power', 28);
        disabledIcon.classList.add('rdr-empty-icon');
        disabledView.appendChild(disabledIcon);
        disabledView.appendChild(el('div', 'rdr-empty-title', tr('disabled_title')));
        disabledView.appendChild(el('div', 'rdr-empty-text', tr('disabled_text')));
        workspace.appendChild(mainCol);
        workspace.appendChild(scrim);
        workspace.appendChild(inspectorEl);
        workspace.appendChild(disabledView);
        root.appendChild(workspace);
        root.appendChild(live);

        // --- Workspace layout: side column, overlay sheet (<= 920px), or nothing ---
        const NARROW_MAX = 920;
        const COLUMN_MIN = 1100;

        // ready: normal app; first-run: no run and no device yet (also while loading); load-error: the state request failed; off: Radar is disabled.
        function viewMode() {
            if (!state.enabled) return 'off';
            if (state.loadFailed) return 'load-error';
            if (state.loading || (!state.currentRun && !state.hosts.length && !state.scanning)) return 'first-run';
            return 'ready';
        }
        app.viewMode = viewMode;
        // Nothing to look at in the side column: no device and no scan underway.
        const isBare = () => viewMode() !== 'ready' || (!state.hosts.length && !state.scanning);

        function sideVisible() {
            if (isBare()) return false;
            const host = app.selectedHost();
            if (state.narrow) return !!host || state.overviewSheet;
            return state.panelShown && (!!host || state.overviewForce || root.clientWidth >= COLUMN_MIN);
        }

        function applyLayout() {
            const visible = sideVisible();
            workspace.classList.toggle('is-sheet', state.narrow);
            workspace.classList.toggle('is-sheet-open', state.narrow && visible);
            workspace.classList.toggle('is-side-off', !state.narrow && !visible);
            workspace.classList.toggle('is-disabled', !state.enabled);
            disabledView.hidden = state.enabled;
            const mode = viewMode();
            root.classList.toggle('is-first-run', mode === 'first-run');
            root.classList.toggle('is-load-error', mode === 'load-error');
            root.classList.toggle('is-off', mode === 'off');
            root.classList.toggle('is-bare', isBare());
            deck.syncMode();
            inspectorEl.inert = !visible;
            // While the overlay sheet is open (narrow layout) only the sheet can be reached
            mainCol.inert = state.narrow && visible;
            deck.syncPanel(visible);
            return visible;
        }

        function focusSheet() {
            const t = inspectorMount.querySelector('[data-act="insp-close"], [data-act="ov-close"]') || inspectorMount.querySelector('h2');
            if (!t) return;
            if (t.tagName !== 'BUTTON') t.tabIndex = -1;
            t.focus({ preventScroll: true });
        }

        // --- Render pieces ---
        function overlayKind(list) {
            if (state.loadFailed) return 'load-error';
            if (state.loading) return 'loading';
            if (!state.hosts.length && !state.scanning) return state.currentRun ? 'no-devices' : 'first-run';
            if (!list.length) return 'no-match';
            return 'none';
        }

        function renderActiveResults() {
            const list = app.visibleHosts();
            stage.setOverlay(state.enabled ? overlayKind(list) : 'none');
            deck.renderCount(list.length, state.hosts.length);
            if (state.view === 'scope' || state.view === 'topology') {
                stage.setData(list, state.selectedKey);
            } else if (state.view === 'cards') {
                window.RadarViews.renderCards(cardsPane, list, app);
            } else if (state.view === 'table') {
                window.RadarViews.renderTable(tablePane, list, app);
            }
        }

        function hostSig(h) {
            try { return JSON.stringify(h); } catch (_) { return String(Math.random()); }
        }

        function renderInspectorPane() {
            const prevActive = document.activeElement;
            const wasSheet = sheetOpen;
            const visible = applyLayout();
            if (visible) window.RadarInspector.renderInspector(inspectorMount, app);
            const host = app.selectedHost();
            inspSig = host ? hostSig(host) : '';
            const sheet = state.narrow && visible;
            if (sheet && !wasSheet) {
                // sheet opened: remember the opener, move focus into the sheet
                sheetOpen = true;
                sheetOpener = prevActive && root.contains(prevActive) && !inspectorEl.contains(prevActive) ? prevActive : null;
                focusSheet();
            } else if (!sheet && wasSheet) {
                sheetOpen = false;
                const opener = sheetOpener;
                sheetOpener = null;
                const cur = document.activeElement;
                if (opener && opener.isConnected && (!cur || cur === document.body || inspectorEl.contains(cur))) {
                    try { opener.focus({ preventScroll: true }); } catch (_) { /* element not focusable any more */ }
                }
            }
        }

        // Live updates of the selected device: at most one dossier rebuild per 400 ms, none when nothing it shows changed, and
        // never while its "More" menu is open (the rebuild would close it); the rebuild then waits until the menu is closed.
        function refreshDossierSoon(host) {
            if (disposed || inspTimer || hostSig(host) === inspSig) return;
            const run = () => {
                inspTimer = 0;
                if (disposed) return;
                const d = inspectorMount.__rdrDoss;
                if (d && d.pop && d.pop.isOpen && d.pop.isOpen()) { inspTimer = setTimeout(run, 400); return; }
                const cur = app.selectedHost();
                if (cur && hostSig(cur) !== inspSig) renderInspectorPane();
            };
            inspTimer = setTimeout(run, 400);
        }

        // The network overview (nothing selected) follows live data and filters; throttled to one repaint per 400 ms.
        let overviewTimer = 0;
        function refreshOverviewSoon() {
            if (state.selectedKey || overviewTimer || disposed) return;
            overviewTimer = setTimeout(() => {
                overviewTimer = 0;
                if (!disposed && !state.selectedKey) renderInspectorPane();
            }, 400);
        }

        function applyRunSnapshot(run) {
            if (!run) return;
            state.currentRun = run;
            state.hostsByKey.clear();
            (run.hosts || []).forEach(h => state.hostsByKey.set(Core.hostKey(h), h));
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
            const key = Core.hostKey(host);
            state.hostsByKey.set(key, host);
            state.hosts = Array.from(state.hostsByKey.values());
            if (state.currentRun) {
                state.currentRun.hosts = state.hosts.slice();
            }
            stage.triggerRipple(key, isNew);
            if (isNew) audio.pingDiscovery(host.diff_status === 'new');
        }

        async function refreshState() {
            const req = ++stateReq;
            const gen = runGen;
            try {
                const data = await client.getState();
                if (disposed || req !== stateReq) return;
                state.loading = false;
                state.loadFailed = false;
                state.enabled = data.enabled !== false;
                state.readonly = !!data.readonly;
                state.monitoredHosts = new Set(data.monitored_hosts || []);
                state.interfaces = data.interfaces || [];
                state.dockerNotice = data.docker_notice || null;
                state.history = data.history || [];
                if (state.error && state.error.kind === 'load') app.actions.clearError();

                deck.renderInterfaces();
                deck.renderBanners();
                deck.renderHistory();
                if (gen !== runGen) {
                    // a scan was started or another run opened while this request was pending: keep what the user sees
                    renderActiveResults();
                    renderInspectorPane();
                    deck.syncControls();
                } else if (data.active) {
                    applyRunSnapshot(data.active);
                    subscribeToScan(data.active.id);
                } else if (data.last) {
                    if (state.scanning) deck.syncControls();
                    else applyRunSnapshot(data.last);
                } else {
                    deck.renderPipeline();
                    deck.renderFacetCounts();
                    renderActiveResults();
                    renderInspectorPane();
                    deck.syncControls();
                }
            } catch (err) {
                if (disposed || req !== stateReq) return;
                state.loading = false;
                state.loadFailed = !state.currentRun && !state.hosts.length;
                app.actions.reportError('load', err, retryLoad);
                deck.renderInterfaces();
                deck.renderHistory();
                deck.renderPipeline();
                deck.syncControls();
                renderActiveResults();
                renderInspectorPane();
            }
        }

        function retryLoad() {
            app.actions.clearError();
            state.loading = true;
            state.loadFailed = false;
            renderActiveResults();
            renderInspectorPane();
            deck.syncControls();
            refreshState();
        }

        function subscribeToScan(scanId) {
            client.subscribeScan(scanId, {
                onSnapshot: (run) => { if (!disposed) applyRunSnapshot(run); },
                onPollFail: (err) => {
                    // the polling fallback gave up: the scan state ends here, with a banner that retries
                    if (disposed) return;
                    state.scanning = false;
                    state.cancelling = false;
                    stage.setScanState(false, null);
                    deck.renderPipeline();
                    app.actions.reportError('scan', err, () => refreshState());
                    app.actions.announce(tr('scan_error'));
                    deck.syncControls();
                },
                onEvent: (type, ev) => {
                    if (disposed) return;
                    if (type === 'phase') {
                        const ph = (ev.progress && ev.progress.phase) || ev.phase || '';
                        if (ph && ph !== lastPhase) { lastPhase = ph; app.actions.announce(deck.phaseLabel(ph)); }
                    }
                    if (state.currentRun && ev.progress) state.currentRun.progress = ev.progress;
                    const hostChanged = !!ev.host && (type === 'host_discovered' || type === 'host_updated');
                    if (hostChanged) upsertHost(ev.host, type === 'host_discovered');
                    stage.setScanState(true, ev.progress);
                    deck.renderPipeline();
                    if (hostChanged) {
                        deck.renderFacetCounts();
                        renderActiveResults();
                        if (Core.hostKey(ev.host) === state.selectedKey) {
                            refreshDossierSoon(ev.host);
                        } else {
                            refreshOverviewSoon();
                        }
                    }
                },
                onTerminal: async (termType, ev) => {
                    if (disposed) return;
                    const gen = runGen;
                    lastPhase = '';
                    state.scanning = false;
                    state.cancelling = false;
                    stage.setScanState(false, null);
                    audio.pingComplete();
                    const count = (ev && ev.summary && ev.summary.total_hosts) || state.hosts.length;
                    if (termType === 'completed') app.actions.announce(tr('scan_complete', { count }));
                    else if (termType === 'cancelled') app.actions.announce(tr('scan_cancelled'));
                    else app.actions.announce(tr('scan_error'));
                    try {
                        const finalRun = await client.getScan(scanId);
                        if (disposed) return;
                        // a newer run (started or opened meanwhile) must not be overwritten by this scan's final snapshot
                        if (finalRun && gen === runGen) applyRunSnapshot(finalRun);
                        const refreshed = await client.getState();
                        if (disposed) return;
                        state.history = refreshed.history || state.history;
                        deck.renderHistory();
                    } catch (_) { /* the final snapshot is optional */ }
                    if (disposed) return;
                    deck.syncControls();
                    if (termType === 'completed') {
                        app.actions.notify(tr('scan_complete', { count }), 'success');
                    } else if (termType === 'cancelled') {
                        app.actions.notify(tr('scan_cancelled'), 'info');
                    } else if (termType === 'error' || termType === 'failed') {
                        app.actions.reportError('scan', { message: ev && ev.error ? ev.error : '' });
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
                state.selectedKey = Core.hostKey(h);
                state.panelShown = true;
                renderActiveResults();
                renderInspectorPane();
            },
            clearSelection() {
                if (!state.selectedKey && !state.overviewSheet) return;
                state.selectedKey = '';
                state.overviewSheet = false;
                renderActiveResults();
                renderInspectorPane();
            },
            togglePanel() {
                if (state.narrow) {
                    if (app.selectedHost()) {
                        state.selectedKey = '';
                        state.overviewSheet = false;
                        renderActiveResults();
                    } else {
                        state.overviewSheet = !state.overviewSheet;
                    }
                } else {
                    if (app.selectedHost()) {
                        // Closing the dossier on a wide layout clears the selection; the overview takes its place.
                        state.selectedKey = '';
                        renderActiveResults();
                        renderInspectorPane();
                        return;
                    }
                    const show = !sideVisible();
                    state.panelShown = show;
                    state.overviewForce = show;
                    prefs.set('panelShown', show);
                }
                renderInspectorPane();
            },
            setView(nextView) {
                state.view = nextView;
                prefs.set('view', nextView);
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
                refreshOverviewSoon();
            },
            setSearch(query) {
                state.searchQuery = String(query || '');
                deck.setSearchValue(state.searchQuery);
                renderActiveResults();
                refreshOverviewSoon();
            },
            clearFilters() {
                state.facet = 'all';
                state.searchQuery = '';
                deck.setSearchValue('');
                deck.renderFacetCounts();
                renderActiveResults();
                refreshOverviewSoon();
            },
            setSort(key, dir) {
                state.sortKey = key;
                state.sortDir = dir === 'desc' ? 'desc' : 'asc';
                prefs.set('sortKey', state.sortKey);
                prefs.set('sortDir', state.sortDir);
                deck.syncSort();
                renderActiveResults();
            },
            setInspectorTab(id) {
                state.inspectorTab = id;
                renderInspectorPane();
            },
            setPalette(id) {
                state.palette = id;
                prefs.set('palette', id);
                root.setAttribute('data-palette', id);
                stage.setPalette(id);
            },
            setScopeMode(id) {
                state.scopeMode = id;
                prefs.set('scopeMode', id);
                stage.setScopeMode(id);
            },
            setTopoFilter(id) {
                state.topoFilter = id;
                stage.setTopoFilter(id);
            },
            toggleAudio() {
                const next = !audio.isEnabled();
                audio.setEnabled(next);
                prefs.set('audio', next);
                stage.setAudioOn(next);
                if (next) audio.pingSweep();
            },
            retryLoad,
            async openScan(id) {
                if (!id || state.scanning) return;
                const gen = ++runGen;
                try {
                    const run = await client.getScan(id);
                    // dropped when a newer request, a live scan or the window close superseded this one
                    if (disposed || gen !== runGen || state.scanning) return;
                    if (run) applyRunSnapshot(run);
                } catch (err) {
                    if (disposed || gen !== runGen) return;
                    app.actions.reportError('load', err);
                }
            },
            getDraft: (hostKey) => drafts.get(hostKey) || null,
            setDraft(hostKey, patch) {
                drafts.set(hostKey, Object.assign({}, drafts.get(hostKey) || {}, patch));
            },
            clearDraft: (hostKey) => { drafts.delete(hostKey); },
            // Failed actions get a banner with their own title; retry is optional.
            reportError(kind, err, retry) {
                const info = errorInfo(err);
                state.error = { kind, title: errorTitle(kind), message: info.text, code: info.code, retry: retry || null };
                state.errorMsg = state.error.message;
                deck.renderBanners();
            },
            clearError() {
                if (!state.error) return;
                state.error = null;
                state.errorMsg = '';
                deck.renderBanners();
            },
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

        // --- Keyboard: only while focus is inside this app instance ---
        // Controls that use letter, digit or arrow keys themselves: text fields, selects and every checkbox, radio or switch.
        function isTyping(target) {
            if (!target || !target.tagName) return false;
            const tag = target.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return true;
            const role = target.getAttribute ? target.getAttribute('role') : '';
            return role === 'switch' || role === 'checkbox' || role === 'radio' || role === 'textbox' || role === 'slider';
        }
        const onKey = (ev) => {
            if (disposed || !root.contains(ev.target) || ev.defaultPrevented) return;
            const typing = isTyping(ev.target);
            if (ev.key === 'Escape') {
                if (UI.closePopover(root)) { ev.preventDefault(); return; }
                if (ev.target === deck.searchInput && deck.searchInput.value) {
                    app.actions.setSearch('');
                    ev.preventDefault();
                    return;
                }
                if (deck.closeDrawer()) { ev.preventDefault(); return; }
                if (state.selectedKey || state.overviewSheet) {
                    app.actions.clearSelection();
                    ev.preventDefault();
                }
                return;
            }
            if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && (ev.key === 'f' || ev.key === 'F')) {
                deck.focusSearch();
                ev.preventDefault();
                return;
            }
            if (typing || ev.ctrlKey || ev.metaKey || ev.altKey) return;
            if (ev.key === '/') {
                deck.focusSearch();
                ev.preventDefault();
            } else if (ev.key >= '1' && ev.key <= '4') {
                app.actions.setView(['scope', 'topology', 'cards', 'table'][Number(ev.key) - 1]);
                ev.preventDefault();
            }
        };
        root.addEventListener('keydown', onKey);
        scrim.addEventListener('click', () => app.actions.clearSelection());

        // Audio can only start after a gesture: restore the remembered "on" state on the first one.
        let audioGesture = null;
        if (prefs.get('audio', false) === true) {
            stage.setAudioOn(true);
            audioGesture = () => {
                root.removeEventListener('pointerdown', audioGesture, true);
                root.removeEventListener('keydown', audioGesture, true);
                audioGesture = null;
                if (!disposed) audio.setEnabled(true);
            };
            root.addEventListener('pointerdown', audioGesture, true);
            root.addEventListener('keydown', audioGesture, true);
        }

        // --- Observers ---
        const onPolicy = (ev) => {
            if (ev && ev.detail && typeof ev.detail.readonly === 'boolean') {
                state.readonly = ev.detail.readonly;
                app.monitors.policyChanged();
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
        state.narrow = root.clientWidth > 0 && root.clientWidth <= NARROW_MAX;
        let lastWidth = root.clientWidth;
        const sizeObs = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => {
            const w = root.clientWidth;
            const next = w > 0 && w <= NARROW_MAX;
            const crossedColumn = (w >= COLUMN_MIN) !== (lastWidth >= COLUMN_MIN);
            lastWidth = w;
            if (next === state.narrow && !crossedColumn) return;
            state.narrow = next;
            renderInspectorPane();
        }) : null;
        if (sizeObs) sizeObs.observe(root);

        const cleanup = () => {
            if (disposed) return;
            disposed = true;
            clearTimeout(overviewTimer);
            clearTimeout(inspTimer);
            window.RadarViews.dispose(cardsPane);
            window.RadarViews.dispose(tablePane);
            app.monitors.dispose();
            client.dispose();
            audio.dispose();
            deck.dispose();
            stage.dispose();
            themeObs.disconnect();
            if (sizeObs) sizeObs.disconnect();
            root.removeEventListener('keydown', onKey);
            if (audioGesture) {
                root.removeEventListener('pointerdown', audioGesture, true);
                root.removeEventListener('keydown', audioGesture, true);
            }
            window.removeEventListener('aurago:desktop-policy', onPolicy);
        };
        instances.set(winId, { cleanup });
        if (ctx && typeof ctx.registerWindowCleanup === 'function') {
            ctx.registerWindowCleanup(winId, cleanup);
        }

        // Apply the remembered view state to the stage and the deck.
        stage.setPalette(state.palette);
        stage.setScopeMode(state.scopeMode);
        deck.renderFacetCounts();
        deck.syncSort();
        app.refresh.controls();
        app.actions.setView(state.view);
        stage.setOverlay('loading');
        renderInspectorPane();
        refreshState();
    }

    window.RadarApp = { render, dispose };
})();
