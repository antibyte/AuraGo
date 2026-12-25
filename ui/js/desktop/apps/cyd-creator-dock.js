// CYD Creator bottom dock: collapsible (folded on first use in the designer and in small windows),
// resizable tab strip with the Build log (live build_log lines,
// build history, status, usage, cancel, download) and Problems (layout issues + build diagnostics;
// a click reveals the widget in the designer or opens the file at the line). Other plans add tabs
// through inst.dock.registerTab(id, {labelKey, mount(el) → dispose}).
(function () {
    'use strict';

    const P = window.CYDCreatorParts = window.CYDCreatorParts || {};
    const PREFS_KEY = 'aurago.cydcreator.dock.v1';
    const LOG_MAX_LINES = 5000;
    const MIN_HEIGHT = 120;
    const DEFAULT_HEIGHT = 220;
    // Until the user resizes the dock, it takes at most this share of the window in Design mode with
    // the designer (plan 4b), so a small window keeps the canvas.
    const DESIGN_SHARE = 0.3;
    const TAB_ORDER = { log: 0, monitor: 1, problems: 2 };
    const TAB_ICONS = { log: 'terminal', monitor: 'activity', problems: 'alert' };
    const SEVERITY_ICONS = { error: 'error', warning: 'alert', note: 'info' };
    // Without saved preferences the dock starts folded when the window is narrower or lower than this.
    const FOLD_WIDTH = 820;
    const FOLD_HEIGHT = 560;
    const ACTIVE_BUILD = new Set(['queued', 'running']);
    // These codes say no more than the status itself; the reasons are in the problems tab.
    const STATUS_CODES = new Set(['CYD_BUILD_FAILED', 'CYD_BUILD_CANCELLED']);

    function readPrefs() {
        try { return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') || {}; } catch (_) { return {}; }
    }
    function writePrefs(prefs) {
        try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (_) { /* storage may be blocked */ }
    }

    // Builds sort newest first like GET /builds (created_at DESC, id DESC). created_at is RFC 3339
    // UTC with milliseconds; Date.parse also copes with other precisions or offsets.
    function stamp(build) {
        const ms = Date.parse(build && build.created_at);
        return Number.isFinite(ms) ? ms : 0;
    }
    function sortBuilds(list) {
        return list.slice().sort((a, b) => (stamp(b) - stamp(a)) || String(b.id).localeCompare(String(a.id)));
    }
    // progress orders a build's states: queued < running < finished. A copy with less progress than
    // the known one is stale (a late POST answer, an older snapshot).
    function progress(build) {
        const test = build.simulation;
        if (test) return 3 + test.attempt * 3 + (test.status === 'queued' ? 0 : test.status === 'running' ? 1 : 2);
        return build.status === 'queued' ? 0 : (build.status === 'running' ? 1 : 2);
    }
    // pruned: an unknown finished build older than the newest known one was deleted by the retention
    // (5 builds per project) while its events (5000 per project) still replay to a new window.
    function pruned(build, known) {
        if (ACTIVE_BUILD.has(build.status) || !known.length) return false;
        return stamp(build) < known.reduce((max, x) => Math.max(max, stamp(x)), 0);
    }

    function create(inst) {
        const { el, bag } = P.util;
        const t = inst.t;
        const b = bag();
        const saved = readPrefs();
        // auto: nothing saved and nothing chosen yet, so the window decides whether the dock is folded.
        let auto = !Object.keys(saved).length;
        let booted = false;
        const prefs = Object.assign({ h: DEFAULT_HEIGHT, collapsed: false, tab: 'log' }, saved);
        // custom: the user chose the height (drag or keys, here or in an earlier window); prefs saved
        // before the flag existed count when they hold another height than the default.
        let custom = prefs.custom === true || (Number.isFinite(saved.h) && saved.h !== DEFAULT_HEIGHT);
        let shownHeight = prefs.h;
        // Restoring the saved tab while the dock is built must not expand a collapsed dock.
        const startCollapsed = !!prefs.collapsed;
        const tabs = new Map();
        const state = {
            current: '',
            // fallback: the shown tab stands in for a saved tab that is not registered (yet).
            fallback: false,
            builds: [],
            // early: finished builds that events reported before GET /builds answered (mergeBuilds).
            early: new Map(),
            // seen: builds that events reported while the newest load (loadToken) runs; null otherwise.
            seen: null,
            loadToken: 0,
            selected: '',
            lines: [],
            truncated: false,
            follow: true,
            logToken: 0,
            issues: [],
            diagnostics: [],
            buildsLoaded: false
        };

        const tabBar = el('div', { class: 'cydc-dock-tabs', role: 'tablist', 'aria-label': t('cyd_creator.dock.label') });
        const toggleBtn = P.ui.iconButton({ label: t('cyd_creator.dock.collapse'), icon: 'chevron-down', cls: 'cydc-dock-toggle cydc-btn--small', dataset: { ccDockToggle: '' } });
        const handle = el('div', { class: 'cydc-dock-handle', role: 'separator', tabindex: '0', 'aria-orientation': 'horizontal', 'aria-label': t('cyd_creator.dock.resize') });
        const body = el('div', { class: 'cydc-dock-body' });
        // The folded bar keeps the last build in sight; a press opens its log.
        const barStateText = el('span', { class: 'cydc-dock-state-text' });
        const barState = el('button', { type: 'button', class: 'cydc-dock-state', dataset: { ccDockState: '' }, hidden: true }, barStateText);
        const bar = el('div', { class: 'cydc-dock-bar' }, tabBar, el('span', { class: 'cydc-dock-spacer' }), barState, toggleBtn);
        const root = el('section', { class: 'cydc-dock', 'aria-label': t('cyd_creator.dock.label') }, handle, bar, body);

        // ── tabs ──
        function registerTab(id, spec) {
            if (tabs.has(id)) return;
            const s = spec || {};
            const order = Object.prototype.hasOwnProperty.call(TAB_ORDER, id) ? TAB_ORDER[id] : (s.order == null ? 10 : s.order);
            const label = el('span', { class: 'cydc-dock-tab-label' }, P.ui.icon(TAB_ICONS[id] || 'dot-circle'),
                el('span', { class: 'cydc-dock-tab-text', text: t(s.labelKey || ('cyd_creator.dock.' + id)) }));
            const badge = el('span', { class: 'cydc-tag cydc-dock-badge', hidden: true });
            const button = el('button', {
                type: 'button', class: 'cydc-dock-tab', role: 'tab', id: inst.domId('dock-tab-' + id),
                'aria-selected': 'false', 'aria-controls': inst.domId('dock-panel-' + id), tabindex: '-1',
                dataset: { ccDockTab: id, order: String(order) }
            }, label, badge);
            const panel = el('div', { class: 'cydc-dock-panel', role: 'tabpanel', id: inst.domId('dock-panel-' + id), 'aria-labelledby': inst.domId('dock-tab-' + id), hidden: true, dataset: { ccDockPanel: id } });
            const entry = { id, order, button, panel, badge, mount: s.mount, dispose: null, mounted: false };
            tabs.set(id, entry);
            const after = Array.from(tabBar.children).find(node => Number(node.dataset.order) > order);
            tabBar.insertBefore(button, after || null);
            body.appendChild(panel);
            button.addEventListener('click', () => show(id));
            button.addEventListener('keydown', event => {
                if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
                const list = Array.from(tabBar.querySelectorAll('[role="tab"]'));
                const index = list.indexOf(button);
                const next = list[(index + (event.key === 'ArrowRight' ? 1 : -1) + list.length) % list.length];
                event.preventDefault();
                show(next.dataset.ccDockTab);
                next.focus();
            });
            if (id === prefs.tab && (state.current === '' || state.fallback)) show(id, true);
        }

        // show(id) is a user's choice: it expands the dock and remembers the tab. show(id, true)
        // restores a tab while the dock is built or when a saved tab registers later: it neither
        // expands the dock nor overwrites the saved tab (a fallback to the log keeps plan 5's monitor).
        function show(id, restore) {
            const entry = tabs.get(id);
            if (!entry) return;
            state.current = id;
            tabs.forEach(other => {
                const active = other.id === id;
                other.button.setAttribute('aria-selected', active ? 'true' : 'false');
                other.button.tabIndex = active ? 0 : -1;
                other.panel.hidden = !active;
            });
            if (!entry.mounted && typeof entry.mount === 'function') {
                entry.mounted = true;
                try {
                    const dispose = entry.mount(entry.panel);
                    if (typeof dispose === 'function') entry.dispose = dispose;
                } catch (err) {
                    console.error('cyd-creator dock tab failed to mount', id, err);
                }
            }
            if (restore) {
                state.fallback = id !== prefs.tab;
            } else {
                state.fallback = false;
                auto = false;
                if (prefs.collapsed) setCollapsed(false);
                prefs.tab = id;
                writePrefs(prefs);
            }
            followTail();
        }

        // A decorative badge is the running dot, hidden from screen readers; counts are read.
        function setBadge(id, text, tone, decorative) {
            const entry = tabs.get(id);
            if (!entry) return;
            entry.badge.hidden = !text;
            entry.badge.textContent = decorative ? '' : (text || '');
            entry.badge.classList.toggle('is-dot', !!decorative);
            entry.badge.dataset.tone = tone || '';
            if (decorative) entry.badge.setAttribute('aria-hidden', 'true');
            else entry.badge.removeAttribute('aria-hidden');
        }

        // followTail keeps the log at its end while "follow" is on. A hidden <pre> cannot scroll, so
        // showing the log tab or expanding the dock catches up.
        function followTail() {
            if (state.follow && state.current === 'log' && !prefs.collapsed) logPre.scrollTop = logPre.scrollHeight;
        }

        // ── collapse and resize ──
        // setCollapsed(collapsed) is the user's choice and is saved; keep = false (the first layout)
        // saves nothing, and so does everything before the dock is booted.
        // saves nothing. Opening by choice grows the dock briefly (CSS, not with reduced motion).
        function setCollapsed(collapsed, keep = booted) {
            const next = !!collapsed;
            const opening = prefs.collapsed && !next && keep;
            prefs.collapsed = next;
            root.classList.toggle('is-collapsed', next);
            root.classList.toggle('is-opening', opening);
            body.hidden = next;
            toggleBtn.setAttribute('aria-expanded', next ? 'false' : 'true');
            P.ui.setLabel(toggleBtn, t(next ? 'cyd_creator.dock.expand' : 'cyd_creator.dock.collapse'));
            P.ui.setIcon(toggleBtn, next ? 'chevron-up' : 'chevron-down');
            if (keep) {
                auto = false;
                writePrefs(prefs);
            }
            followTail();
            // Compact windows show one sheet at a time: the pane bar makes room for the opened dock.
            if (opening) inst.bus.emit('dock:open');
        }
        // fold applies the first-use state: folded in Design mode with the designer and in small windows.
        function fold() {
            if (!auto) return;
            const width = inst.root.clientWidth || 0;
            const height = inst.root.clientHeight || 0;
            const small = (width > 0 && width < FOLD_WIDTH) || (height > 0 && height < FOLD_HEIGHT);
            setCollapsed(small || (!!inst.designer && inst.mode !== 'code'), false);
        }
        // setHeight shows h within MIN_HEIGHT and 70 % of the window; byUser stores it as the user's
        // height. The separator states the shown height.
        function setHeight(h, byUser) {
            const max = Math.max(160, Math.round((inst.root.clientHeight || 800) * 0.7));
            shownHeight = Math.round(P.util.clamp(h, MIN_HEIGHT, max));
            if (byUser) {
                custom = true;
                prefs.custom = true;
                prefs.h = shownHeight;
            }
            root.style.setProperty('--cc-dock-h', shownHeight + 'px');
            handle.setAttribute('aria-valuemin', String(MIN_HEIGHT));
            handle.setAttribute('aria-valuemax', String(max));
            handle.setAttribute('aria-valuenow', String(shownHeight));
        }
        // startHeight: the user's height; else the default, in Design mode with the designer at most
        // DESIGN_SHARE of the window. Re-applied on mode changes until the user resizes the dock.
        function startHeight() {
            if (custom || inst.mode === 'code' || !inst.designer) return prefs.h;
            return Math.min(prefs.h, Math.max(MIN_HEIGHT, Math.round((inst.root.clientHeight || 800) * DESIGN_SHARE)));
        }
        b.on(toggleBtn, 'click', () => setCollapsed(!prefs.collapsed));
        b.on(handle, 'dblclick', () => setCollapsed(!prefs.collapsed));
        b.on(bar, 'dblclick', event => {
            if (event.target === bar || (event.target && event.target.className === 'cydc-dock-spacer')) setCollapsed(!prefs.collapsed);
        });
        b.on(barState, 'click', () => show('log'));
        b.on(root, 'animationend', event => { if (event.target === root) root.classList.remove('is-opening'); });
        b.on(handle, 'pointerdown', event => {
            if (event.button !== 0) return;
            event.preventDefault();
            const startY = event.clientY;
            const startH = shownHeight;
            handle.setPointerCapture(event.pointerId);
            const move = e => setHeight(startH + (startY - e.clientY), true);
            const up = () => {
                handle.removeEventListener('pointermove', move);
                handle.removeEventListener('pointerup', up);
                handle.removeEventListener('pointercancel', up);
                writePrefs(prefs);
            };
            handle.addEventListener('pointermove', move);
            handle.addEventListener('pointerup', up);
            handle.addEventListener('pointercancel', up);
        });
        b.on(handle, 'keydown', event => {
            if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
            event.preventDefault();
            setHeight(shownHeight + (event.key === 'ArrowUp' ? 24 : -24), true);
            writePrefs(prefs);
        });

        // ── build log ──
        const buildSelect = el('select', { class: 'cydc-select cydc-log-builds', 'aria-label': t('cyd_creator.dock.build_select'), dataset: { ccLogBuilds: '' } });
        const statusLine = el('span', { class: 'cydc-build-status', role: 'status', dataset: { ccBuildStatus: '' } });
        const usageLine = el('span', { class: 'cydc-build-usage', dataset: { ccBuildUsage: '' } });
        const cancelBtn = P.ui.button({ label: t('cyd_creator.build.cancel'), icon: 'close', small: true, dataset: { ccLogAction: 'cancel' } });
        cancelBtn.hidden = true;
        // Copy and download are icon buttons; the label stays in the DOM for screen readers and is
        // the confirmation text after copying.
        const copyText = el('span', { class: 'cydc-hidden-label', text: t('cyd_creator.dock.copy_log') });
        const copyIcon = el('span', { class: 'cydc-log-icon', 'aria-hidden': 'true' }, P.ui.icon('copy'));
        const copyBtn = el('button', { type: 'button', class: 'cydc-icon-btn', dataset: { ccLogAction: 'copy' }, hidden: true, title: t('cyd_creator.dock.copy_log') }, copyIcon, copyText);
        const downloadLink = el('a', { class: 'cydc-icon-btn', dataset: { ccLogAction: 'download' }, hidden: true, download: '', title: t('cyd_creator.dock.download_log'), 'aria-label': t('cyd_creator.dock.download_log') }, P.ui.icon('download'));
        const followBox = el('input', { type: 'checkbox', checked: true, dataset: { ccLogFollow: '' } });
        const follow = el('label', { class: 'cydc-log-follow', title: t('cyd_creator.dock.follow') }, followBox, P.ui.icon('down'), el('span', { text: t('cyd_creator.dock.follow') }));
        const logPre = el('pre', { class: 'cydc-log-lines', role: 'log', 'aria-live': 'off', tabindex: '0', dataset: { ccLog: '' } });
        const emptyBuild = P.ui.button({ label: t('cyd_creator.toolbar.build'), icon: 'hammer', small: true, dataset: { ccDockAction: 'build' } });
        const logEmpty = P.ui.empty({ icon: 'hammer', text: t('cyd_creator.dock.no_build'), cls: 'cydc-log-empty', actions: emptyBuild });
        const logHead = el('div', { class: 'cydc-log-head' }, buildSelect, statusLine, usageLine,
            el('div', { class: 'cydc-log-actions' }, cancelBtn, copyBtn, downloadLink, follow));
        const logPanel = el('div', { class: 'cydc-log' }, logHead, logEmpty, logPre);
        function gate(value) {
            emptyBuild.disabled = !!(value && value.disabled);
            emptyBuild.title = (value && value.title) || '';
        }
        b.on(emptyBuild, 'click', () => { if (typeof inst.startBuild === 'function') inst.startBuild(); });
        b.add(inst.bus.on('build:gate', gate));
        if (typeof inst.buildGate === 'function') gate(inst.buildGate());
        function copyState(done) {
            const label = t(done ? 'cyd_creator.dock.copied' : 'cyd_creator.dock.copy_log');
            copyText.textContent = label;
            copyBtn.title = label;
            copyIcon.replaceChildren(P.ui.icon(done ? 'check' : 'copy'));
        }
        let copyTimer = 0;
        b.add(() => clearTimeout(copyTimer));
        function syncCopyBtn() {
            copyBtn.hidden = !(selectedBuild() && state.lines.length > 0);
        }

        function selectedBuild() { return state.builds.find(x => x.id === state.selected) || null; }

        function renderBuildOptions() {
            buildSelect.replaceChildren(...state.builds.map((build, index) => el('option', {
                value: build.id,
                selected: build.id === state.selected,
                text: t('cyd_creator.dock.build_option', { n: state.builds.length - index, status: t('cyd_creator.build.status_' + build.status), time: P.format.time(build.created_at) })
            })));
            buildSelect.hidden = state.builds.length === 0;
        }

        function renderBuildStatus() {
            const build = selectedBuild();
            logEmpty.hidden = !!build;
            logPre.hidden = !build;
            logHead.hidden = !build;
            renderBarState();
            if (!build) {
                statusLine.textContent = '';
                usageLine.replaceChildren();
                cancelBtn.hidden = true;
                downloadLink.hidden = true;
                setBadge('log', '', '');
                return;
            }
            const detail = build.error_code ? P.errors.message(t, { code: build.error_code }) : '';
            statusLine.textContent = t('cyd_creator.build.status_' + build.status) + (detail && !STATUS_CODES.has(build.error_code) ? ' · ' + detail : '');
            if (build.status === 'succeeded') statusLine.textContent += ' · ' + P.simulator.label(t, build);
            statusLine.title = detail;
            statusLine.dataset.status = build.status;
            const u = build.usage || {};
            const flash = P.format.percent(u.flash_used, u.flash_total);
            const ram = P.format.percent(u.ram_used, u.ram_total);
            const usageText = flash || ram ? t('cyd_creator.build.usage', { flash: flash || '–', ram: ram || '–' }) : '';
            renderUsage(usageText, u);
            // Read-only viewers may cancel too: the server allows the cancel routes in read-only mode.
            cancelBtn.hidden = !ACTIVE_BUILD.has(build.status);
            syncCopyBtn();
            downloadLink.hidden = false;
            downloadLink.href = inst.api.buildLogUrl(build.id);
            downloadLink.download = build.id + '-build.log';
            setBadge('log', ACTIVE_BUILD.has(build.status) ? 'running' : '', build.status === 'failed' ? 'danger' : 'accent', true);
        }

        // meter is one share of the board: the text of the usage sentence over a decorative bar.
        function meter(text, used, total) {
            const share = Number(total) > 0 ? P.util.clamp(Number(used) / Number(total), 0, 1) : 0;
            const fill = el('span', { class: 'cydc-meter-fill' });
            fill.style.width = Math.round(share * 100) + '%';
            return el('span', { class: 'cydc-meter' + (share > 0.9 ? ' is-high' : '') },
                el('span', { class: 'cydc-meter-label', text }),
                el('span', { class: 'cydc-meter-track', 'aria-hidden': 'true' }, fill));
        }
        // renderUsage shows "Flash n % · RAM n %[ · time]" as two small meters; the text stays the same.
        function renderUsage(text, u) {
            if (!text) { usageLine.replaceChildren(); return; }
            const parts = text.split(' · ');
            const nodes = parts.length === 2
                ? [meter(parts[0], u.flash_used, u.flash_total), el('span', { class: 'cydc-meter-sep', text: ' · ' }), meter(parts[1], u.ram_used, u.ram_total)]
                : [el('span', { text })];
            if (u.duration_ms > 0) nodes.push(el('span', { class: 'cydc-meter-time', text: ' · ' + P.format.duration(u.duration_ms) }));
            usageLine.replaceChildren(...nodes);
        }

        // renderBarState mirrors the selected build's status into the folded bar.
        function renderBarState() {
            const build = selectedBuild();
            barState.hidden = !build;
            const text = build ? t('cyd_creator.build.status_' + build.status) : '';
            barStateText.textContent = text;
            barState.title = text;
            barState.dataset.status = build ? build.status : '';
        }

        function lineClass(line) {
            if (/\berror\b|: error:|FAILED/i.test(line)) return 'is-error';
            if (/\bwarning\b|: warning:/i.test(line)) return 'is-warning';
            return '';
        }

        function lineNode(line) {
            return el('span', { class: 'cydc-log-line ' + lineClass(line), text: line + '\n' });
        }
        function noteNode() {
            return el('span', { class: 'cydc-log-line is-note', text: t('cyd_creator.dock.log_truncated') + '\n' });
        }

        // While state.truncated is set, the truncation note is the log's first node.
        function renderLog() {
            const nodes = state.lines.map(lineNode);
            if (state.truncated) nodes.unshift(noteNode());
            logPre.replaceChildren(...nodes);
            syncCopyBtn();
            if (state.follow) logPre.scrollTop = logPre.scrollHeight;
        }

        // pushLines appends live lines. Past LOG_MAX_LINES the oldest line nodes are removed (the
        // note stays first) instead of rebuilding the whole ring.
        function pushLines(lines) {
            const list = (Array.isArray(lines) ? lines : []).map(String);
            if (!list.length) return;
            if (list.length >= LOG_MAX_LINES) {
                state.lines = list.slice(-LOG_MAX_LINES);
                state.truncated = true;
                renderLog();
                return;
            }
            state.lines.push(...list);
            const frag = document.createDocumentFragment();
            list.forEach(line => frag.appendChild(lineNode(line)));
            logPre.appendChild(frag);
            const overflow = state.lines.length - LOG_MAX_LINES;
            if (overflow > 0) {
                state.lines.splice(0, overflow);
                if (!state.truncated) {
                    state.truncated = true;
                    logPre.insertBefore(noteNode(), logPre.firstChild);
                }
                const note = logPre.firstChild;
                for (let i = 0; i < overflow && note.nextSibling; i++) note.nextSibling.remove();
            }
            syncCopyBtn();
            if (state.follow) logPre.scrollTop = logPre.scrollHeight;
        }

        // loadLog reads the stored log of buildId. keep leaves the visible lines in place until the
        // answer arrives, and when it is empty (an interrupted build stores no log).
        async function loadLog(buildId, keep) {
            const token = ++state.logToken;
            if (!keep) {
                state.lines = [];
                state.truncated = false;
                renderLog();
            }
            if (!buildId) return;
            try {
                const text = await inst.api.buildLog(buildId);
                if (token !== state.logToken || b.disposed) return;
                if (keep && !text) return;
                const lines = text.split(/\r?\n/);
                if (lines.length && lines[lines.length - 1] === '') lines.pop();
                state.truncated = lines.length > LOG_MAX_LINES;
                state.lines = lines.slice(-LOG_MAX_LINES);
                renderLog();
            } catch (err) {
                if (token !== state.logToken || b.disposed) return;
                if (err && err.status === 404) return;
                inst.notify('error', P.errors.message(t, err));
            }
        }

        function select(buildId) {
            state.selected = buildId || '';
            renderBuildOptions();
            renderBuildStatus();
            const build = selectedBuild();
            setDiagnostics(build ? (build.diagnostics || []) : []);
            loadLog(state.selected);
        }

        // renderSelected repaints the selected build after its record changed (prev: the record
        // before, null for a new one). A build that just finished gets its stored log: live lines
        // are throttled (skip markers) and carry no offset, while the stored log is complete before
        // the final build_status (the artefacts are stored before finishBuild emits it).
        function renderSelected(prev) {
            const build = selectedBuild();
            renderBuildStatus();
            if (!build || ACTIVE_BUILD.has(build.status)) return;
            setDiagnostics(build.diagnostics || []);
            if (!prev || ACTIVE_BUILD.has(prev.status)) loadLog(build.id, true);
        }

        // mergeBuilds combines GET /builds with the builds events reported meanwhile (the request and
        // the stream race): a listed build takes the event copy when that one has progressed further;
        // an unlisted build stays when it is active or not older than the newest listed one.
        function mergeBuilds(list, reported) {
            const byId = new Map();
            (Array.isArray(list) ? list : []).forEach(build => { if (build && build.id) byId.set(build.id, build); });
            const listed = Array.from(byId.values());
            reported.forEach(build => {
                const known = byId.get(build.id);
                if (known ? progress(build) > progress(known) : !pruned(build, listed)) byId.set(build.id, build);
            });
            return sortBuilds(Array.from(byId.values()));
        }

        // loadBuilds reads GET /builds; only the newest load applies. The first load merges what
        // events reported before it (the window's builds and the held-aside finished ones). A later
        // load (reloadProject after a restored database or pruned events) replaces the window's
        // builds and merges only those events reported while it ran, so stale builds disappear.
        async function loadBuilds() {
            const token = ++state.loadToken;
            const reload = state.buildsLoaded;
            state.seen = new Map();
            try {
                const list = await inst.api.listBuilds(inst.projectId);
                if (b.disposed || token !== state.loadToken) return;
                const before = selectedBuild();
                const reported = reload ? Array.from(state.seen.values()) : state.builds.concat(Array.from(state.early.values()));
                state.builds = mergeBuilds(list, reported);
                state.seen = null;
                state.early.clear();
                state.buildsLoaded = true;
                // A build the window already shows (started or followed meanwhile) stays selected.
                if (before && selectedBuild()) {
                    renderBuildOptions();
                    renderSelected(before);
                } else {
                    select(state.builds.length ? state.builds[0].id : '');
                }
            } catch (err) {
                if (b.disposed || token !== state.loadToken) return;
                state.seen = null;
                inst.notify('error', P.errors.message(t, err));
            }
        }

        // upsert takes a Build from POST /builds or a build_status event. A new build becomes the
        // selected one while "follow" is on. A copy with less progress than the known one is stale.
        // An unknown finished build waits for GET /builds (mergeBuilds) and, once the list is
        // loaded, is ignored when it is older than the newest known build (pruned).
        function upsert(build) {
            if (!build || !build.id) return;
            const index = state.builds.findIndex(x => x.id === build.id);
            const prev = index >= 0 ? state.builds[index] : null;
            if (prev && progress(build) < progress(prev)) return;
            if (!prev && !ACTIVE_BUILD.has(build.status)) {
                if (!state.buildsLoaded) { state.early.set(build.id, build); return; }
                if (pruned(build, state.builds)) return;
            }
            if (state.seen) state.seen.set(build.id, build);
            if (prev) state.builds[index] = build;
            else state.builds.unshift(build);
            state.builds = sortBuilds(state.builds);
            if (!prev && (state.follow || !state.selected)) {
                state.selected = build.id;
                state.lines = [];
                state.truncated = false;
                state.logToken++;
                renderLog();
            }
            renderBuildOptions();
            if (build.id === state.selected) renderSelected(prev);
        }

        b.on(buildSelect, 'change', () => select(buildSelect.value));
        b.on(followBox, 'change', () => { state.follow = followBox.checked; if (state.follow) logPre.scrollTop = logPre.scrollHeight; });
        b.on(logPre, 'scroll', () => {
            const atEnd = logPre.scrollHeight - logPre.scrollTop - logPre.clientHeight < 24;
            if (!atEnd && state.follow) { state.follow = false; followBox.checked = false; }
        });
        b.on(copyBtn, 'click', () => {
            if (!state.lines.length || typeof navigator === 'undefined' || !navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') return;
            navigator.clipboard.writeText(state.lines.join('\n')).then(() => {
                copyState(true);
                clearTimeout(copyTimer);
                copyTimer = setTimeout(() => copyState(false), 1500);
            }, () => {});
        });
        b.on(cancelBtn, 'click', async () => {
            const build = selectedBuild();
            if (!build) return;
            cancelBtn.disabled = true;
            try { await inst.api.cancelBuild(build.id); } catch (err) { inst.notify('error', P.errors.message(t, err)); }
            cancelBtn.disabled = false;
        });

        // ── problems ──
        const problemsHead = el('p', { class: 'cydc-problems-summary', dataset: { ccProblemsSummary: '' } });
        const problemsList = el('ul', { class: 'cydc-problems-list', dataset: { ccProblems: '' } });
        const problemsEmpty = P.ui.empty({ icon: 'check', text: t('cyd_creator.dock.no_problems'), cls: 'cydc-problems-empty' });
        const problemsPanel = el('div', { class: 'cydc-problems' }, problemsHead, problemsEmpty, problemsList);

        function issueText(issue) {
            const key = 'cyd_creator.issue.' + issue.code;
            return t.has(key) ? t(key, { screen: issue.screen || '', widget: issue.widget || '' }) : String(issue.message || issue.code || '');
        }

        function renderProblems() {
            const rows = [];
            state.issues.forEach(issue => rows.push({
                severity: issue.severity === 'error' ? 'error' : 'warning',
                source: 'layout',
                text: issueText(issue),
                where: [issue.screen, issue.widget].filter(Boolean).join(' › '),
                open: () => inst.reveal({ screen: issue.screen || '', widget: issue.widget || '' }),
                generated: false
            }));
            state.diagnostics.forEach(d => rows.push({
                severity: d.severity === 'error' ? 'error' : (d.severity === 'warning' ? 'warning' : 'note'),
                source: 'build',
                text: String(d.message || ''),
                where: d.file ? d.file + ':' + (d.line || 0) + (d.column ? ':' + d.column : '') : '',
                open: d.file ? () => inst.openFile(d.file, d.line || 1) : null,
                generated: !!d.generated
            }));
            const rank = { error: 0, warning: 1, note: 2 };
            rows.sort((x, y) => rank[x.severity] - rank[y.severity]);
            const errors = rows.filter(r => r.severity === 'error').length;
            const warnings = rows.filter(r => r.severity === 'warning').length;
            problemsHead.textContent = rows.length ? t('cyd_creator.dock.problems_summary', { errors, warnings }) : '';
            problemsEmpty.hidden = rows.length > 0;
            problemsList.replaceChildren(...rows.map(row => {
                const button = el('button', {
                    type: 'button', class: 'cydc-problem', disabled: !row.open,
                    dataset: { severity: row.severity, source: row.source, ccProblem: '' }
                },
                el('span', { class: 'cydc-problem-icon', 'aria-hidden': 'true' }, P.ui.icon(SEVERITY_ICONS[row.severity])),
                el('span', { class: 'cydc-problem-text', text: row.text }),
                row.generated ? el('span', { class: 'cydc-tag', title: t('cyd_creator.dock.generated_hint'), text: t('cyd_creator.dock.generated') }) : null,
                el('span', { class: 'cydc-problem-source', text: t('cyd_creator.dock.source_' + row.source) }),
                row.where ? el('span', { class: 'cydc-problem-where', text: row.where, title: row.where }) : null,
                P.ui.icon('chevron-right', 'cydc-problem-go'));
                if (row.open) button.addEventListener('click', row.open);
                return el('li', {}, button);
            }));
            setBadge('problems', errors + warnings ? String(errors + warnings) : '', errors ? 'danger' : 'warning');
        }

        function setIssues(list) {
            state.issues = Array.isArray(list) ? list.slice() : [];
            renderProblems();
        }
        function setDiagnostics(list) {
            state.diagnostics = Array.isArray(list) ? list.slice() : [];
            renderProblems();
            if (inst.code && typeof inst.code.setProblems === 'function') inst.code.setProblems(state.diagnostics);
        }

        // ── wiring ──
        registerTab('log', { labelKey: 'cyd_creator.dock.log', mount: panel => { panel.appendChild(logPanel); } });
        registerTab('problems', { labelKey: 'cyd_creator.dock.problems', mount: panel => { panel.appendChild(problemsPanel); } });
        if (!state.current) show(tabs.has(prefs.tab) ? prefs.tab : 'log', true);
        setCollapsed(startCollapsed);
        booted = true;
        fold();
        setHeight(startHeight());
        renderBuildStatus();
        renderProblems();

        b.add(inst.bus.on('build:status', build => upsert(build)));
        b.add(inst.bus.on('sse:build_log', data => {
            if (!data || data.build_id !== state.selected) return;
            pushLines(data.lines);
        }));
        b.add(inst.bus.on('layout:issues', issues => setIssues(issues)));
        // The app sets the mode once the designer is mounted (and on every switch).
        b.add(inst.bus.on('mode:changed', () => {
            fold();
            if (!custom) setHeight(startHeight());
        }));
        // Live lines of a running build are ephemeral: after every (re)connect, the first one too
        // (lines between the HTTP snapshot and the subscription), read its log again.
        b.add(inst.bus.on('sse:stream_ready', () => {
            const build = selectedBuild();
            if (build && ACTIVE_BUILD.has(build.status)) loadLog(build.id, true);
        }));

        const dock = {
            el: root,
            registerTab,
            show: id => show(id),
            current: () => state.current,
            setCollapsed,
            toggle: () => setCollapsed(!prefs.collapsed),
            problems: { set: setIssues, setDiagnostics, list: () => ({ issues: state.issues.slice(), diagnostics: state.diagnostics.slice() }) },
            builds: { load: loadBuilds, upsert, select, list: () => state.builds.slice(), selected: () => selectedBuild() },
            // trackBuild follows a build the user just started. Its build_status events may have
            // arrived before the POST answer: then the answer ("queued") must not overwrite them,
            // and select() selects the build when upsert did not.
            trackBuild(build) {
                if (!build || !build.id) return;
                state.follow = true;
                followBox.checked = true;
                if (!state.builds.some(x => x.id === build.id)) upsert(build);
                if (state.selected !== build.id) select(build.id);
                show('log');
            },
            dispose() {
                tabs.forEach(entry => {
                    if (entry.dispose) {
                        try { entry.dispose(); } catch (err) { console.error('cyd-creator dock tab dispose failed', entry.id, err); }
                    }
                });
                tabs.clear();
                b.dispose();
                root.remove();
            }
        };
        return dock;
    }

    P.dock = { create };
})();
