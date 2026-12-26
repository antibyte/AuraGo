(function () {
    'use strict';

    const instances = new Map();
    const DEFAULT_BUFFER = 10000;
    const MIN_BUFFER = 500;
    const MAX_BUFFER = 50000;
    const DEFAULT_TAIL = 500;
    const TAIL_CHOICES = [200, 500, 1000, 2000];
    const MIN_FONT = 10;
    const MAX_FONT = 20;
    const DEFAULT_FONT = 12;
    const OVERSCAN = 14;
    const WRAP_RENDER_ALL_LIMIT = 600;
    const SEARCH_DEBOUNCE_MS = 220;
    const RECONNECT_DELAYS = [1500, 3000, 6000, 12000];
    const BUFFER_KEY = 'aurago.desktop.log_viewer.buffer_lines';
    const PREFS_KEY = 'aurago.desktop.log_viewer.prefs.v1';

    function t(ctx, key, vars) {
        return ctx && typeof ctx.t === 'function' ? ctx.t(key, vars) : key;
    }

    function esc(ctx, value) {
        if (ctx && typeof ctx.esc === 'function') return ctx.esc(value);
        return String(value == null ? '' : value).replace(/[&<>'"]/g, (ch) => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
        }[ch]));
    }

    function api(ctx) {
        return ctx && typeof ctx.api === 'function' ? ctx.api : async function (url, options) {
            const resp = await fetch(url, Object.assign({ credentials: 'same-origin', cache: 'no-store' }, options || {}));
            const body = (resp.headers.get('content-type') || '').includes('application/json') ? await resp.json() : {};
            if (!resp.ok) throw new Error(body.error || body.message || ('HTTP ' + resp.status));
            return body;
        };
    }

    function readBufferSize() {
        try {
            const n = parseInt(localStorage.getItem(BUFFER_KEY) || '', 10);
            if (Number.isFinite(n)) return Math.max(MIN_BUFFER, Math.min(MAX_BUFFER, n));
        } catch (_) {}
        return DEFAULT_BUFFER;
    }

    function readPrefs() {
        const defaults = { fontSize: DEFAULT_FONT, wrap: false, tailLines: DEFAULT_TAIL, sidebarOpen: true };
        try {
            const raw = localStorage.getItem(PREFS_KEY);
            if (!raw) return defaults;
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object') return defaults;
            const fontSize = Number(parsed.fontSize);
            const tailLines = Number(parsed.tailLines);
            return {
                fontSize: Number.isFinite(fontSize) ? Math.max(MIN_FONT, Math.min(MAX_FONT, Math.round(fontSize))) : DEFAULT_FONT,
                wrap: !!parsed.wrap,
                tailLines: TAIL_CHOICES.includes(tailLines) ? tailLines : DEFAULT_TAIL,
                sidebarOpen: parsed.sidebarOpen !== false
            };
        } catch (_) {
            return defaults;
        }
    }

    function writePrefs(state) {
        try {
            localStorage.setItem(PREFS_KEY, JSON.stringify({
                fontSize: state.fontSize,
                wrap: state.wrap,
                tailLines: state.tailLines,
                sidebarOpen: state.sidebarOpen
            }));
        } catch (_) {}
    }

    function formatSize(bytes, ctx) {
        const n = Number(bytes || 0);
        const label = (key, count) => t(ctx, key, { count });
        if (!Number.isFinite(n) || n <= 0) return label('desktop.bytes', 0);
        const units = ['desktop.bytes', 'desktop.kib', 'desktop.mib', 'desktop.gib', 'desktop.tib'];
        let size = n;
        let unit = 0;
        while (size >= 1024 && unit < units.length - 1) {
            size /= 1024;
            unit += 1;
        }
        return label(units[unit], unit === 0 ? size.toFixed(0) : size.toFixed(1));
    }

    function rowHeight(state) {
        return Math.max(26, Math.round(state.fontSize * 1.9 + 5));
    }

    function createState(host, windowId, ctx) {
        const Filters = window.LogViewerFilters;
        const filters = Filters && typeof Filters.create === 'function' ? Filters.create() : null;
        if (filters) filters.restore(windowId);
        const prefs = readPrefs();
        return {
            host, windowId, ctx, readonly: !!(ctx && ctx.readonly), disposed: false,
            filters, files: [], fileFilter: '', logDir: '', file: '',
            records: [], selectedIndex: -1, selectedRecord: null, eofOffset: 0,
            source: null, pollTimer: null, reconnecting: false, reconnectAttempts: 0,
            searchTimer: null, searchAbort: null, searchSeq: 0, searchOverflow: false, searchLimit: 400,
            paused: false, pausedQueue: [], follow: true, wrap: prefs.wrap, tailLines: prefs.tailLines,
            sidebarOpen: prefs.sidebarOpen, isNarrow: false, isMedium: false, wholeFile: false,
            pending: 0, bufferLimit: readBufferSize(), fontSize: prefs.fontSize,
            detailOpen: false, shortcutsOpen: false, bannerKind: '',
            keyHandler: null, policyHandler: null, resizeObserver: null,
            copyTimers: new Set(), renderQueued: false
        };
    }

    function root(state) {
        return state.host.querySelector('.vd-logviewer');
    }

    function q(state, role) {
        return state.host.querySelector('[data-role="' + role + '"]');
    }

    function visibleRecords(state) {
        return state.filters ? state.filters.apply(state.records) : state.records.slice();
    }

    function resolveSelectedIndex(state, list) {
        if (state.selectedRecord) {
            const idx = list.indexOf(state.selectedRecord);
            if (idx !== -1) {
                state.selectedIndex = idx;
                return idx;
            }
            if (state.selectedRecord.line_no) {
                const byLine = list.findIndex((item) => item.line_no === state.selectedRecord.line_no && item.raw === state.selectedRecord.raw);
                if (byLine !== -1) {
                    state.selectedRecord = list[byLine];
                    state.selectedIndex = byLine;
                    return byLine;
                }
            }
            return -1;
        }
        return state.selectedIndex >= 0 && state.selectedIndex < list.length ? state.selectedIndex : -1;
    }

    function isIssueRecord(record) {
        const level = String(record && record.level || '').toUpperCase();
        return level === 'WARN' || level === 'ERROR';
    }

    function helpers(state) {
        const applyLevelAction = (fn) => {
            if (!state.filters) return;
            fn();
            state.filters.persist(state.windowId);
            syncFilterControls(state);
            if (state.wholeFile) scheduleWholeFileSearch(state, 0);
            else { renderLevels(state); queueRender(state); }
        };
        return {
            q: (role) => q(state, role),
            t: (key, vars) => t(state.ctx, key, vars),
            formatFileSize: (file) => formatSize(file.size, state.ctx),
            onSelectFile: (name) => {
                selectFile(state, name).catch((err) => showBanner(state, err && err.message ? err.message : t(state.ctx, 'desktop.log_viewer_stream_error'), 'error', false));
                if (state.isNarrow) setSidebarOpen(state, false, false);
            },
            onToggleLevel: (level) => applyLevelAction(() => state.filters.toggleLevel(level)),
            onSoloLevel: (level) => applyLevelAction(() => { if (state.filters.soloLevel) state.filters.soloLevel(level); }),
            onSelectRow: (index, record) => selectRow(state, index, true, record),
            onResetFilters: () => resetFilters(state),
            onFilterAttr: (key, value) => {
                if (!state.filters) return;
                const search = q(state, 'search');
                const query = String(value == null ? '' : value);
                if (search) search.value = query;
                state.filters.setRegex(false);
                const regex = q(state, 'regex');
                if (regex) regex.checked = false;
                state.filters.setQuery(query);
                state.filters.persist(state.windowId);
                syncFilterControls(state);
                if (state.wholeFile) scheduleWholeFileSearch(state, 0);
                else queueRender(state);
            },
            onCopyText: (value, btn) => copyText(state, value, btn)
        };
    }

    function setLiveLabel(state) {
        const live = q(state, 'live');
        const pauseLabel = q(state, 'pause-label');
        const pauseBtn = q(state, 'pause');
        const node = root(state);
        if (live) {
            if (state.wholeFile) {
                live.textContent = t(state.ctx, 'desktop.log_viewer_search_mode');
            } else if (state.reconnecting) {
                live.textContent = t(state.ctx, 'desktop.log_viewer_reconnecting');
            } else if (state.paused) {
                live.textContent = state.pausedQueue.length
                    ? t(state.ctx, 'desktop.log_viewer_paused_queued', { count: state.pausedQueue.length })
                    : t(state.ctx, 'desktop.log_viewer_paused');
            } else {
                live.textContent = t(state.ctx, 'desktop.log_viewer_live');
            }
        }
        if (pauseLabel) pauseLabel.textContent = t(state.ctx, state.paused ? 'desktop.log_viewer_resume' : 'desktop.log_viewer_pause');
        if (pauseBtn) {
            pauseBtn.setAttribute('aria-pressed', state.paused ? 'true' : 'false');
            pauseBtn.title = t(state.ctx, state.paused ? 'desktop.log_viewer_resume' : 'desktop.log_viewer_pause');
            const ico = pauseBtn.querySelector('.vd-logviewer-ico');
            if (ico && window.LogViewerViews) ico.innerHTML = window.LogViewerViews.ICONS[state.paused ? 'play' : 'pause'] || '';
        }
        if (node) {
            node.classList.toggle('is-paused', state.paused);
            node.classList.toggle('is-reconnecting', state.reconnecting && !state.paused && !state.wholeFile);
            node.classList.toggle('is-search-mode', state.wholeFile);
        }
        renderFiles(state);
    }

    function syncFilterControls(state) {
        const search = q(state, 'search');
        const searchClear = q(state, 'search-clear');
        const searchBox = q(state, 'searchbox');
        const regex = q(state, 'regex');
        const regexOpt = q(state, 'regex-opt');
        const whole = q(state, 'whole');
        const wholeOpt = q(state, 'whole-opt');
        const resetBtn = q(state, 'reset-filters');
        const query = state.filters ? state.filters.query : '';
        const isRegex = !!(state.filters && state.filters.regex);
        const invalid = !!(state.filters && state.filters.regexInvalid && state.filters.regexInvalid());
        const active = !!(state.filters && state.filters.hasActiveFilters && state.filters.hasActiveFilters());

        if (search && search.value !== query) search.value = query;
        if (searchClear) searchClear.hidden = !query;
        if (searchBox) searchBox.classList.toggle('is-invalid', invalid);
        if (search) search.setAttribute('aria-invalid', invalid ? 'true' : 'false');
        if (regex) regex.checked = isRegex;
        if (regexOpt) regexOpt.classList.toggle('is-on', isRegex);
        if (whole) whole.checked = state.wholeFile;
        if (wholeOpt) wholeOpt.classList.toggle('is-on', state.wholeFile);
        if (resetBtn) resetBtn.hidden = !active;
    }

    function resetFilters(state) {
        if (!state.filters) return;
        state.filters.reset();
        state.filters.persist(state.windowId);
        syncFilterControls(state);
        renderLevels(state);
        if (state.wholeFile) scheduleWholeFileSearch(state, 0);
        else queueRender(state);
    }

    function updateStatusBar(state, list) {
        const fileEl = q(state, 'status-file');
        const countEl = q(state, 'status-count');
        const modeEl = q(state, 'status-mode');
        const bufferEl = q(state, 'status-buffer');
        const issueCount = q(state, 'issue-count');
        const prevIssue = q(state, 'prev-issue');
        const nextIssue = q(state, 'next-issue');
        if (fileEl) fileEl.textContent = state.file || '—';
        if (countEl) {
            if (list.length !== state.records.length) {
                countEl.textContent = t(state.ctx, 'desktop.log_viewer_status_showing', { shown: list.length, total: state.records.length });
            } else {
                countEl.textContent = t(state.ctx, 'desktop.log_viewer_status_lines', { count: list.length });
            }
        }
        if (modeEl) {
            if (state.wholeFile && state.searchOverflow) {
                modeEl.hidden = false;
                modeEl.textContent = t(state.ctx, 'desktop.log_viewer_search_overflow', { count: state.searchLimit });
            } else if (state.records.length >= state.bufferLimit) {
                modeEl.hidden = false;
                modeEl.textContent = t(state.ctx, 'desktop.log_viewer_buffer_full', { count: state.bufferLimit });
            } else {
                modeEl.hidden = true;
                modeEl.textContent = '';
            }
        }
        if (bufferEl) bufferEl.textContent = state.records.length + ' / ' + state.bufferLimit;
        let issues = 0;
        for (let i = 0; i < list.length; i += 1) {
            if (isIssueRecord(list[i])) issues += 1;
        }
        if (issueCount) issueCount.textContent = String(issues);
        if (prevIssue) prevIssue.disabled = issues === 0;
        if (nextIssue) nextIssue.disabled = issues === 0;
    }

    function renderLevels(state) {
        if (window.LogViewerViews) window.LogViewerViews.renderLevels(state, helpers(state));
    }

    function renderFiles(state) {
        if (window.LogViewerViews) window.LogViewerViews.renderFiles(state, helpers(state));
    }

    function queueRender(state) {
        if (state.renderQueued || state.disposed) return;
        state.renderQueued = true;
        requestAnimationFrame(() => {
            state.renderQueued = false;
            if (!state.disposed) renderRows(state);
        });
    }

    function renderRows(state) {
        const scroller = q(state, 'scroller');
        const rows = q(state, 'rows');
        const top = q(state, 'spacer-top');
        const bottom = q(state, 'spacer-bottom');
        if (!scroller || !rows || !window.LogViewerViews) return;
        const list = visibleRecords(state);
        updateStatusBar(state, list);
        if (!list.length) {
            rows.textContent = '';
            if (top) top.style.height = '0px';
            if (bottom) bottom.style.height = '0px';
            rows.appendChild(window.LogViewerViews.renderEmpty(state, helpers(state)));
            updateJump(state);
            if (state.detailOpen) renderDetail(state, list);
            return;
        }
        const activeIdx = resolveSelectedIndex(state, list);
        const baseH = rowHeight(state);
        const scrollTop = scroller.scrollTop;
        const viewH = scroller.clientHeight || 320;
        let estH = baseH;
        let start = Math.max(0, Math.floor(scrollTop / estH) - OVERSCAN);
        let end = Math.min(list.length, Math.ceil((scrollTop + viewH) / estH) + OVERSCAN);
        if (state.wrap) {
            if (list.length <= WRAP_RENDER_ALL_LIMIT) {
                start = 0;
                end = list.length;
            } else {
                estH = Math.round(baseH * 2);
                start = Math.max(0, Math.floor(scrollTop / estH) - 24);
                end = Math.min(list.length, Math.ceil((scrollTop + viewH) / estH) + 24);
            }
        }
        if (top) top.style.height = (start * estH) + 'px';
        if (bottom) bottom.style.height = Math.max(0, (list.length - end) * estH) + 'px';
        const frag = document.createDocumentFragment();
        const h = helpers(state);
        for (let i = start; i < end; i += 1) {
            frag.appendChild(window.LogViewerViews.renderRow(state, list[i], i, i === activeIdx, h));
        }
        rows.textContent = '';
        rows.appendChild(frag);
        updateJump(state);
    }

    function updateJump(state) {
        const jump = q(state, 'jump');
        if (!jump) return;
        const hidden = state.follow || state.pending <= 0 || state.wholeFile;
        jump.hidden = hidden;
        if (!hidden) {
            jump.textContent = t(state.ctx, 'desktop.log_viewer_jump_latest') + ' · ' + t(state.ctx, 'desktop.log_viewer_new_lines', { count: state.pending });
        }
    }

    function ensureRowVisible(state, index) {
        const scroller = q(state, 'scroller');
        if (!scroller || index < 0) return;
        const rowH = rowHeight(state);
        const top = index * rowH;
        const bottom = top + rowH;
        if (top < scroller.scrollTop) scroller.scrollTop = top;
        else if (bottom > scroller.scrollTop + scroller.clientHeight) scroller.scrollTop = Math.max(0, bottom - scroller.clientHeight);
    }

    function updateScrim(state) {
        const scrim = q(state, 'scrim');
        if (!scrim) return;
        const overlayOpen = (state.isNarrow && state.sidebarOpen) || (state.isMedium && state.detailOpen);
        scrim.hidden = !overlayOpen;
    }

    function setSidebarOpen(state, open, persist) {
        state.sidebarOpen = !!open;
        const node = root(state);
        if (node) node.classList.toggle('is-sidebar-closed', !state.sidebarOpen);
        const toggle = q(state, 'sidebar-toggle');
        if (toggle) toggle.setAttribute('aria-pressed', state.sidebarOpen ? 'true' : 'false');
        if (persist !== false && !state.isNarrow) writePrefs(state);
        updateScrim(state);
    }

    function selectRow(state, index, openDetail, explicitRecord) {
        const list = visibleRecords(state);
        if (!list.length) return;
        const clamped = Math.max(0, Math.min(list.length - 1, index));
        state.selectedIndex = clamped;
        state.selectedRecord = explicitRecord || list[clamped];
        if (openDetail) {
            state.detailOpen = true;
            const node = root(state);
            if (node) node.classList.remove('is-detail-closed');
            updateScrim(state);
        }
        renderDetail(state, list);
        queueRender(state);
    }

    function closeDetail(state) {
        state.detailOpen = false;
        const node = root(state);
        if (node) node.classList.add('is-detail-closed');
        updateScrim(state);
    }

    function jumpIssue(state, direction) {
        const list = visibleRecords(state);
        if (!list.length) return;
        const current = resolveSelectedIndex(state, list);
        const len = list.length;
        const start = current < 0 ? (direction > 0 ? 0 : len - 1) : (current + direction + len) % len;
        for (let step = 0; step < len; step += 1) {
            const idx = (start + step * direction + len) % len;
            if (isIssueRecord(list[idx])) {
                selectRow(state, idx, state.detailOpen, list[idx]);
                ensureRowVisible(state, idx);
                return;
            }
        }
    }

    function renderDetail(state, existingList) {
        if (!window.LogViewerViews) return;
        const list = existingList || visibleRecords(state);
        const activeIdx = resolveSelectedIndex(state, list);
        const record = activeIdx >= 0 ? list[activeIdx] : null;
        window.LogViewerViews.renderDetail(state, record, activeIdx, list.length, helpers(state));
    }

    function pushRecords(state, incoming, fromLive) {
        const items = Array.isArray(incoming) ? incoming : [incoming];
        if (!items.length) return;
        if (state.paused && fromLive) {
            state.pausedQueue = state.pausedQueue.concat(items);
            if (state.pausedQueue.length > state.bufferLimit) {
                state.pausedQueue = state.pausedQueue.slice(-state.bufferLimit);
            }
            setLiveLabel(state);
            return;
        }
        state.records = state.records.concat(items);
        if (state.records.length > state.bufferLimit) {
            const overflow = state.records.length - state.bufferLimit;
            state.records = state.records.slice(overflow);
            if (state.selectedRecord && state.records.indexOf(state.selectedRecord) === -1) {
                state.selectedRecord = null;
                state.selectedIndex = -1;
            }
        }
        if (fromLive && !state.follow) state.pending += items.length;
        renderLevels(state);
        queueRender(state);
        if (state.follow && !state.wholeFile) scrollToLatest(state);
    }

    function scrollToLatest(state) {
        const scroller = q(state, 'scroller');
        if (!scroller) return;
        state.follow = true;
        state.pending = 0;
        const autoscroll = q(state, 'autoscroll');
        if (autoscroll) autoscroll.setAttribute('aria-pressed', 'true');
        requestAnimationFrame(() => {
            if (state.disposed) return;
            renderRows(state);
            scroller.scrollTop = scroller.scrollHeight;
            updateJump(state);
        });
    }

    function closeStream(state) {
        if (state.source) {
            try { state.source.close(); } catch (_) {}
            state.source = null;
        }
        if (state.pollTimer) {
            clearInterval(state.pollTimer);
            clearTimeout(state.pollTimer);
            state.pollTimer = null;
        }
        state.reconnecting = false;
    }

    function startStream(state) {
        closeStream(state);
        if (!state.file || state.wholeFile || state.disposed) return;
        const url = '/api/desktop/logs/stream?file=' + encodeURIComponent(state.file) + '&since=' + encodeURIComponent(String(state.eofOffset || 0));
        if (typeof EventSource !== 'function') {
            state.pollTimer = setInterval(() => pollTail(state), 2000);
            return;
        }
        const source = new EventSource(url);
        state.source = source;
        source.onopen = () => {
            if (state.disposed || source !== state.source) return;
            state.reconnectAttempts = 0;
            state.reconnecting = false;
            if (state.bannerKind === 'stream') hideBanner(state);
            setLiveLabel(state);
        };
        source.onmessage = (event) => {
            if (state.disposed || source !== state.source) return;
            if (state.reconnecting || state.bannerKind === 'stream') {
                state.reconnectAttempts = 0;
                state.reconnecting = false;
                hideBanner(state);
                setLiveLabel(state);
            }
            handleStreamPayload(state, event.data);
        };
        source.onerror = () => {
            if (state.disposed || source !== state.source) return;
            closeStream(state);
            state.reconnecting = true;
            setLiveLabel(state);
            showBanner(state, t(state.ctx, 'desktop.log_viewer_stream_error'), 'stream', true);
            const delay = RECONNECT_DELAYS[Math.min(state.reconnectAttempts, RECONNECT_DELAYS.length - 1)];
            state.reconnectAttempts += 1;
            if (!state.disposed) {
                state.pollTimer = setTimeout(() => {
                    if (!state.disposed && !state.wholeFile) startStream(state);
                }, delay);
            }
        };
    }

    function handleStreamPayload(state, raw) {
        let data;
        try { data = JSON.parse(raw); } catch (_) { return; }
        const type = data && data.type;
        const payload = data && data.payload;
        if (type === 'log_line') {
            if (payload && payload.raw != null) {
                if (payload.offset != null) state.eofOffset = Number(payload.offset) || state.eofOffset;
                pushRecords(state, payload, true);
            }
            return;
        }
        if (type === 'log_heartbeat' && payload && payload.offset != null) {
            state.eofOffset = Number(payload.offset) || state.eofOffset;
            return;
        }
        if (type === 'log_truncated') {
            showBanner(state, t(state.ctx, 'desktop.log_viewer_truncated'), 'truncated', false);
            state.records = [];
            state.eofOffset = 0;
            selectFile(state, state.file).catch(() => {});
            return;
        }
        if (type === 'log_error' && payload && payload.error) {
            showBanner(state, String(payload.error), 'error', false);
        }
    }

    async function pollTail(state) {
        if (state.disposed || !state.file || state.wholeFile) return;
        try {
            const data = await api(state.ctx)('/api/desktop/logs/tail?file=' + encodeURIComponent(state.file) + '&lines=200&offset=' + encodeURIComponent(String(state.eofOffset || 0)));
            if (state.disposed) return;
            if (data && data.truncated) {
                showBanner(state, t(state.ctx, 'desktop.log_viewer_truncated'), 'truncated', false);
                state.records = [];
            }
            if (data && Array.isArray(data.lines) && data.lines.length) pushRecords(state, data.lines, true);
            if (data && data.eof_offset != null) state.eofOffset = data.eof_offset;
        } catch (_) {}
    }

    function showBanner(state, text, kind, withReconnect) {
        const banner = q(state, 'banner');
        const textEl = q(state, 'banner-text');
        const reconnectBtn = q(state, 'reconnect');
        if (!banner || !textEl || !text) return;
        state.bannerKind = kind || 'info';
        textEl.textContent = text;
        if (reconnectBtn) reconnectBtn.hidden = !withReconnect;
        banner.hidden = false;
    }

    function hideBanner(state) {
        const banner = q(state, 'banner');
        const reconnectBtn = q(state, 'reconnect');
        state.bannerKind = '';
        if (reconnectBtn) reconnectBtn.hidden = true;
        if (banner) banner.hidden = true;
    }

    async function loadFiles(state, preserveSelection) {
        const data = await api(state.ctx)('/api/desktop/logs/files');
        if (state.disposed) return;
        state.files = (data && data.files) || [];
        state.logDir = (data && data.log_dir) || '';
        renderFiles(state);
        if (preserveSelection && state.file && state.files.some((f) => f.name === state.file)) return;
        const preferred = state.files.find((file) => file.name === 'aurago.log') || state.files[0];
        if (preferred) await selectFile(state, preferred.name);
    }

    function cancelWholeFileSearch(state) {
        if (state.searchTimer) {
            clearTimeout(state.searchTimer);
            state.searchTimer = null;
        }
        if (state.searchAbort) {
            try { state.searchAbort.abort(); } catch (_) {}
            state.searchAbort = null;
        }
    }

    async function selectFile(state, name) {
        cancelWholeFileSearch(state);
        closeStream(state);
        state.file = name;
        state.records = [];
        state.pausedQueue = [];
        state.selectedIndex = -1;
        state.selectedRecord = null;
        state.searchOverflow = false;
        state.pending = 0;
        state.follow = true;
        state.reconnectAttempts = 0;
        if (state.bannerKind === 'stream') hideBanner(state);
        renderFiles(state);
        renderLevels(state);
        if (state.detailOpen) closeDetail(state);
        const rows = q(state, 'rows');
        if (rows) {
            rows.textContent = '';
            const loading = document.createElement('div');
            loading.className = 'vd-logviewer-empty';
            loading.textContent = t(state.ctx, 'desktop.log_viewer_loading');
            rows.appendChild(loading);
        }
        if (state.wholeFile) {
            await searchWholeFile(state);
            return;
        }
        const data = await api(state.ctx)('/api/desktop/logs/tail?file=' + encodeURIComponent(name) + '&lines=' + state.tailLines);
        if (state.disposed || state.file !== name || state.wholeFile) return;
        state.records = (data && data.lines) || [];
        state.eofOffset = data && data.eof_offset != null ? data.eof_offset : 0;
        renderLevels(state);
        renderRows(state);
        scrollToLatest(state);
        startStream(state);
    }

    function scheduleWholeFileSearch(state, delayMs) {
        if (state.searchTimer) clearTimeout(state.searchTimer);
        state.searchTimer = setTimeout(() => {
            state.searchTimer = null;
            searchWholeFile(state).catch((err) => {
                if (err && err.name === 'AbortError') return;
                showBanner(state, err && err.message ? err.message : t(state.ctx, 'desktop.log_viewer_stream_error'), 'error', false);
            });
        }, delayMs);
    }

    async function searchWholeFile(state) {
        if (!state.file || !state.filters || state.disposed) return;
        if (state.searchAbort) {
            try { state.searchAbort.abort(); } catch (_) {}
        }
        const seq = ++state.searchSeq;
        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        state.searchAbort = controller;
        const query = state.filters.query;
        const levels = Object.keys(state.filters.levels).filter((level) => state.filters.levels[level] !== false).join(',');
        const params = new URLSearchParams({ file: state.file, q: query, levels: levels, limit: '400' });
        const options = controller ? { signal: controller.signal } : undefined;
        const data = await api(state.ctx)('/api/desktop/logs/search?' + params.toString(), options);
        if (state.disposed || seq !== state.searchSeq || !state.wholeFile) return;
        state.searchAbort = null;
        state.searchOverflow = !!(data && data.overflow);
        state.searchLimit = (data && data.limit) || 400;
        state.records = ((data && data.matches) || []).map((item) => {
            if (item && item.record) {
                return Object.assign({}, item.record, {
                    _context: {
                        before: Array.isArray(item.before) ? item.before : [],
                        after: Array.isArray(item.after) ? item.after : []
                    }
                });
            }
            return item;
        });
        state.selectedIndex = -1;
        state.selectedRecord = null;
        renderLevels(state);
        renderRows(state);
        const scroller = q(state, 'scroller');
        if (scroller) scroller.scrollTop = 0;
    }

    function copyText(state, text, btn) {
        if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') return;
        navigator.clipboard.writeText(String(text == null ? '' : text)).then(() => {
            if (state.disposed || !btn) return;
            const prevLabel = btn.querySelector('span:not(.vd-logviewer-ico)');
            if (!btn.dataset.lvCopyActive) {
                btn.dataset.lvCopyActive = '1';
                if (prevLabel) btn.dataset.lvOrigText = prevLabel.textContent;
                else if (btn.querySelector('.vd-logviewer-ico')) btn.dataset.lvOrigHtml = btn.innerHTML;
            }
            btn.classList.add('is-copied');
            if (prevLabel) prevLabel.textContent = t(state.ctx, 'desktop.log_viewer_copied');
            else if (btn.dataset.lvOrigHtml != null && window.LogViewerViews) btn.innerHTML = window.LogViewerViews.icon('check');
            if (btn._lvCopyTimer) {
                clearTimeout(btn._lvCopyTimer);
                state.copyTimers.delete(btn._lvCopyTimer);
            }
            const timer = setTimeout(() => {
                state.copyTimers.delete(timer);
                btn._lvCopyTimer = null;
                if (state.disposed) return;
                btn.classList.remove('is-copied');
                if (prevLabel && btn.dataset.lvOrigText != null) prevLabel.textContent = btn.dataset.lvOrigText;
                else if (btn.dataset.lvOrigHtml != null) btn.innerHTML = btn.dataset.lvOrigHtml;
                delete btn.dataset.lvCopyActive;
                delete btn.dataset.lvOrigText;
                delete btn.dataset.lvOrigHtml;
            }, 1500);
            btn._lvCopyTimer = timer;
            state.copyTimers.add(timer);
        }).catch(() => {});
    }

    function applyFontSize(state, next) {
        const clamped = Math.max(MIN_FONT, Math.min(MAX_FONT, Math.round(next)));
        state.fontSize = clamped;
        const node = root(state);
        if (node) {
            node.style.setProperty('--lv-font', clamped + 'px');
            node.style.setProperty('--lv-row-h', rowHeight(state) + 'px');
        }
        const val = q(state, 'font-reset');
        if (val) val.textContent = clamped + 'px';
        writePrefs(state);
        queueRender(state);
    }

    function setShortcutsOpen(state, open) {
        state.shortcutsOpen = !!open;
        const pop = q(state, 'shortcuts-popover');
        const btn = q(state, 'shortcuts-btn');
        if (pop) pop.hidden = !state.shortcutsOpen;
        if (btn) btn.setAttribute('aria-expanded', state.shortcutsOpen ? 'true' : 'false');
    }

    function updateReadonly(state, readonly) {
        state.readonly = !!readonly;
        const download = q(state, 'download');
        if (download) {
            download.hidden = state.readonly;
            const label = t(state.ctx, 'desktop.log_viewer_download');
            download.title = label;
            download.setAttribute('aria-label', label);
        }
    }

    function observeSize(state) {
        const node = root(state);
        if (!node || typeof ResizeObserver !== 'function') return;
        const apply = (width) => {
            if (!width) return;
            const wasNarrow = state.isNarrow;
            state.isMedium = width <= 980;
            state.isNarrow = width <= 760;
            if (state.isNarrow && !wasNarrow) setSidebarOpen(state, false, false);
            else updateScrim(state);
        };
        apply(node.getBoundingClientRect().width);
        state.resizeObserver = new ResizeObserver((entries) => {
            if (state.disposed) return;
            const rect = entries[0] && entries[0].contentRect;
            if (rect) apply(rect.width);
        });
        state.resizeObserver.observe(node);
    }

    function wire(state) {
        const on = (role, evt, fn) => {
            const node = q(state, role);
            if (node) node.addEventListener(evt, fn);
            return node;
        };
        const search = q(state, 'search');
        const autoscroll = q(state, 'autoscroll');
        const wrap = q(state, 'wrap');
        const stepDetail = (delta) => {
            const list = visibleRecords(state);
            const idx = resolveSelectedIndex(state, list) + delta;
            if (idx >= 0 && idx < list.length) {
                selectRow(state, idx, true, list[idx]);
                ensureRowVisible(state, idx);
            }
        };
        const selectedRecord = () => {
            const list = visibleRecords(state);
            const idx = resolveSelectedIndex(state, list);
            return idx >= 0 ? list[idx] : null;
        };

        syncFilterControls(state);
        updateReadonly(state, state.readonly);

        on('sidebar-toggle', 'click', () => setSidebarOpen(state, !state.sidebarOpen, true));
        on('scrim', 'click', () => {
            if (state.isNarrow && state.sidebarOpen) setSidebarOpen(state, false, false);
            if (state.isMedium && state.detailOpen) closeDetail(state);
        });
        on('refresh-files', 'click', () => loadFiles(state, true).catch(() => {}));
        on('file-filter', 'input', (e) => { state.fileFilter = e.target.value; renderFiles(state); });
        on('search', 'input', (e) => {
            if (!state.filters) return;
            state.filters.setQuery(e.target.value);
            state.filters.persist(state.windowId);
            syncFilterControls(state);
            if (state.wholeFile) scheduleWholeFileSearch(state, SEARCH_DEBOUNCE_MS);
            else queueRender(state);
        });
        on('search-clear', 'click', () => {
            if (!state.filters) return;
            state.filters.setQuery('');
            state.filters.persist(state.windowId);
            syncFilterControls(state);
            if (search) search.focus();
            if (state.wholeFile) scheduleWholeFileSearch(state, 0);
            else queueRender(state);
        });
        on('regex', 'change', (e) => {
            if (!state.filters) return;
            state.filters.setRegex(e.target.checked);
            state.filters.persist(state.windowId);
            syncFilterControls(state);
            queueRender(state);
        });
        on('whole', 'change', (e) => {
            state.wholeFile = !!e.target.checked;
            syncFilterControls(state);
            setLiveLabel(state);
            if (state.wholeFile) {
                closeStream(state);
                scheduleWholeFileSearch(state, 0);
            } else {
                cancelWholeFileSearch(state);
                selectFile(state, state.file).catch(() => {});
            }
        });
        on('pause', 'click', () => {
            state.paused = !state.paused;
            if (!state.paused && state.pausedQueue.length) {
                const queued = state.pausedQueue;
                state.pausedQueue = [];
                pushRecords(state, queued, false);
            }
            setLiveLabel(state);
        });
        on('tail', 'change', (e) => {
            const next = Number(e.target.value);
            if (!TAIL_CHOICES.includes(next)) return;
            state.tailLines = next;
            writePrefs(state);
            if (state.file && !state.wholeFile) selectFile(state, state.file).catch(() => {});
        });
        const copyVisible = on('copy-visible', 'click', () => {
            const text = visibleRecords(state).map((r) => r.raw || r.msg || '').join('\n');
            if (text) copyText(state, text, copyVisible);
        });
        on('clear', 'click', () => {
            state.records = [];
            state.pausedQueue = [];
            state.pending = 0;
            state.selectedIndex = -1;
            state.selectedRecord = null;
            state.searchOverflow = false;
            renderLevels(state);
            if (state.detailOpen) closeDetail(state);
            queueRender(state);
        });
        on('download', 'click', () => {
            if (!state.file || state.readonly) return;
            window.open('/api/desktop/logs/download?file=' + encodeURIComponent(state.file), '_blank', 'noopener');
        });
        on('autoscroll', 'click', () => {
            state.follow = !state.follow;
            if (autoscroll) autoscroll.setAttribute('aria-pressed', state.follow ? 'true' : 'false');
            if (state.follow) scrollToLatest(state);
        });
        on('wrap', 'click', () => {
            state.wrap = !state.wrap;
            if (wrap) wrap.setAttribute('aria-pressed', state.wrap ? 'true' : 'false');
            const node = root(state);
            if (node) node.classList.toggle('is-wrap', state.wrap);
            writePrefs(state);
            queueRender(state);
        });
        on('font-dec', 'click', () => applyFontSize(state, state.fontSize - 1));
        on('font-inc', 'click', () => applyFontSize(state, state.fontSize + 1));
        on('font-reset', 'click', () => applyFontSize(state, DEFAULT_FONT));
        on('reset-filters', 'click', () => resetFilters(state));
        on('prev-issue', 'click', () => jumpIssue(state, -1));
        on('next-issue', 'click', () => jumpIssue(state, 1));
        on('reconnect', 'click', () => { state.reconnectAttempts = 0; hideBanner(state); startStream(state); });
        on('banner-close', 'click', () => hideBanner(state));
        on('detail-prev', 'click', () => stepDetail(-1));
        on('detail-next', 'click', () => stepDetail(1));
        on('detail-close', 'click', () => closeDetail(state));
        on('shortcuts-btn', 'click', () => setShortcutsOpen(state, !state.shortcutsOpen));
        on('shortcuts-close', 'click', () => setShortcutsOpen(state, false));
        on('jump', 'click', () => scrollToLatest(state));
        const copyBtn = on('copy', 'click', () => {
            const record = selectedRecord();
            if (record) copyText(state, record.raw || '', copyBtn);
        });
        const copyJsonBtn = on('copy-json', 'click', () => {
            const record = selectedRecord();
            if (!record) return;
            const clean = Object.assign({}, record);
            delete clean._context;
            copyText(state, JSON.stringify(clean, null, 2), copyJsonBtn);
        });
        const scroller = on('scroller', 'scroll', () => {
            const nearBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 48;
            state.follow = nearBottom;
            if (nearBottom) state.pending = 0;
            if (autoscroll) autoscroll.setAttribute('aria-pressed', state.follow ? 'true' : 'false');
            queueRender(state);
        });

        state.keyHandler = (event) => onKey(state, event);
        document.addEventListener('keydown', state.keyHandler);
        state.policyHandler = (event) => {
            if (!state.disposed && event && event.detail && typeof event.detail.readonly === 'boolean') {
                updateReadonly(state, event.detail.readonly);
            }
        };
        window.addEventListener('aurago:desktop-policy', state.policyHandler);
        observeSize(state);
        setLiveLabel(state);
        renderLevels(state);
    }

    function isWindowActive(state) {
        const node = root(state);
        if (!node || !node.isConnected) return false;
        if (node.contains(document.activeElement)) return true;
        const win = node.closest('.vd-window');
        if (!win) return true;
        if (!win.classList.contains('active')) return false;
        const active = document.activeElement;
        return !(active && !win.contains(active) && /INPUT|TEXTAREA|SELECT/.test(active.tagName || ''));
    }

    function onKey(state, event) {
        if (state.disposed || !isWindowActive(state)) return;
        const target = event.target;
        const typing = target && (/INPUT|TEXTAREA|SELECT/.test(target.tagName || '') || target.isContentEditable);
        if ((event.ctrlKey || event.metaKey) && !event.altKey && (event.key === 'f' || event.key === 'F')) {
            const search = q(state, 'search');
            if (search) { event.preventDefault(); search.focus(); search.select(); }
            return;
        }
        if (event.key === 'Escape') {
            if (typing) target.blur();
            else if (state.shortcutsOpen) setShortcutsOpen(state, false);
            else if (state.isNarrow && state.sidebarOpen) setSidebarOpen(state, false, false);
            else closeDetail(state);
            return;
        }
        if (typing || event.ctrlKey || event.metaKey || event.altKey) return;
        const clickRole = { p: 'pause', w: 'wrap', c: 'clear' }[event.key];
        if (clickRole) { const btn = q(state, clickRole); if (btn) btn.click(); return; }
        if (event.key === '/') { event.preventDefault(); const search = q(state, 'search'); if (search) search.focus(); return; }
        if (event.key === '?') { setShortcutsOpen(state, !state.shortcutsOpen); return; }
        if (event.key === '[' || event.key === ']') { jumpIssue(state, event.key === '[' ? -1 : 1); return; }
        if (event.key === 'g') { const scroller = q(state, 'scroller'); if (scroller) scroller.scrollTop = 0; return; }
        if (event.key === 'G') { scrollToLatest(state); return; }
        const list = visibleRecords(state);
        if (!list.length) return;
        if (event.key === 'j' || event.key === 'ArrowDown' || event.key === 'k' || event.key === 'ArrowUp') {
            event.preventDefault();
            const current = resolveSelectedIndex(state, list);
            const down = event.key === 'j' || event.key === 'ArrowDown';
            const next = down ? Math.min(list.length - 1, current + 1) : Math.max(0, current < 0 ? 0 : current - 1);
            selectRow(state, next, state.detailOpen, list[next]);
            ensureRowVisible(state, next);
            return;
        }
        if (event.key === 'Enter') {
            const next = Math.max(0, resolveSelectedIndex(state, list));
            selectRow(state, next, true, list[next]);
        }
    }

    function render(host, windowId, context) {
        if (!host) return;
        dispose(windowId);
        const ctx = context || {};
        const state = createState(host, windowId, ctx);
        instances.set(windowId, state);
        if (window.LogViewerViews) {
            host.innerHTML = window.LogViewerViews.shellMarkup(state, ctx, t, esc);
        }
        wire(state);
        loadFiles(state, false).catch((err) => {
            showBanner(state, err && err.message ? err.message : t(ctx, 'desktop.log_viewer_stream_error'), 'error', false);
        });
    }

    function dispose(windowId) {
        const state = instances.get(windowId);
        if (!state) return;
        state.disposed = true;
        cancelWholeFileSearch(state);
        closeStream(state);
        if (state.keyHandler) document.removeEventListener('keydown', state.keyHandler);
        if (state.policyHandler) window.removeEventListener('aurago:desktop-policy', state.policyHandler);
        if (state.resizeObserver) {
            try { state.resizeObserver.disconnect(); } catch (_) {}
            state.resizeObserver = null;
        }
        state.copyTimers.forEach((timer) => clearTimeout(timer));
        state.copyTimers.clear();
        state.records = [];
        state.pausedQueue = [];
        state.selectedRecord = null;
        instances.delete(windowId);
    }

    window.LogViewerApp = { render, dispose };
}());
