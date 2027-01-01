// Mailer mailbox window: shell, state, list loading, the open conversation and the page lifecycle.
// The parts of the window live in their own modules and talk to this file through inst.app.
(function () {
    'use strict';
    const instances = new Map();
    const PAGE_SIZE = 40;
    const VIEWS = ['inbox', 'all', 'starred', 'snoozed', 'drafts', 'outbox'];
    const EVENT_PAUSE = 300;

    const V = () => window.MailerViews;
    const esc = value => V().esc(value);
    const t = (ctx, key, vars) => V().t(ctx, key, vars);
    const special = inst => inst.view === 'drafts' || inst.view === 'outbox';

    function responseItems(value, key) {
        if (Array.isArray(value)) return value;
        if (value && Array.isArray(value.items)) return value.items;
        return value && Array.isArray(value[key]) ? value[key] : [];
    }

    // ---- window --------------------------------------------------------------------------------

    function createInstance(host, windowId, ctx, prefs) {
        return {
            windowId, host, ctx, prefs, api: window.MailerAPI.create(ctx.api), state: null, folders: [],
            threads: [], drafts: [], outbox: [], outboxDrafts: new Map(), outboxCursor: '', outboxHasMore: false, total: 0, nextCursor: '',
            view: prefs.view, accountId: prefs.accountId, scopeAccountId: prefs.accountId, folderId: '',
            query: '', filters: prefs.unreadOnly ? { unread: true } : {}, oldestFirst: false, remoteSearch: false, searchResult: null,
            selected: new Set(), selectionAnchor: '', cursorId: '', bulkBusy: false,
            activeThread: null, activeThreadData: null, readerError: false, expanded: new Map(), ruleRunsByMessage: Object.create(null), remoteImages: new Set(),
            loadGeneration: 0, listScopeKey: '', loading: true, showSkeleton: false, loadingMore: false, loadingRemote: false, loadError: null,
            leaving: null, returned: null, newRows: null, arrived: 0, abort: null,
            counts: null, countsMark: 0, sync: { state: 'idle', at: 0, reason: '' },
            density: prefs.density, settingsTab: 'accounts', records: {}, shortcutReturnFocus: null,
            readTimer: 0, readPending: null, refreshSoon: 0, sideSoon: 0, skeletonTimer: 0, refreshTimer: 0,
            disposed: false, listeners: [], cleanups: [], eventHandler: null
        };
    }

    function shell(inst) {
        const { ctx } = inst;
        const label = key => esc(t(ctx, key));
        const resizer = (which, key) => `<div class="vd-mailer-resizer" data-resizer="${which}" role="separator" aria-orientation="vertical" tabindex="0" aria-label="${label(key)}"></div>`;
        return `<section class="vd-mailer ${ctx.readonly ? 'is-readonly' : ''}" data-mailer-app data-density="${esc(inst.density)}" data-rail="${esc(inst.prefs.rail)}" tabindex="-1" aria-label="${label('title')}">
            <div class="vd-mailer-readonly-banner" data-readonly-banner hidden role="status">${label('readonly')}</div>
            <div class="vd-mailer-workspace" data-mailer-workspace aria-busy="true">
                <nav class="vd-mailer-folders" data-folder-nav aria-label="${label('folders')}">
                    <div class="vd-mailer-rail-head" data-rail-head></div>
                    <div class="vd-mailer-rail-scroll" data-rail-body></div>
                    <div class="vd-mailer-rail-foot" data-rail-foot></div>
                </nav>
                ${resizer('side', 'resize_folder_panel')}
                <section class="vd-mailer-list-panel" aria-label="${label('message_list')}">
                    <header class="vd-mailer-list-head" data-list-head>
                        <div class="vd-mailer-search" role="search" data-search-box></div>
                        <div class="vd-mailer-list-title" data-list-title></div>
                        <div class="vd-mailer-pills" data-list-pills></div>
                    </header>
                    <button type="button" class="vd-mailer-new-pill" data-new-mail hidden></button>
                    <div class="vd-mailer-items" data-thread-list role="grid" tabindex="-1" aria-label="${label('message_list')}">
                        <div data-list-rows role="rowgroup"></div>
                        <div class="vd-mailer-list-footer" data-list-footer>
                            <span data-list-count></span><span data-search-notice></span>
                            <button type="button" class="vd-mailer-button" data-provider-search hidden>${label('search_provider')}</button>
                            <button type="button" class="vd-mailer-button" data-load-more hidden>${label('load_more')}</button>
                        </div>
                    </div>
                    <div class="vd-mailer-selection" data-bulk-tools hidden></div>
                </section>
                ${resizer('list', 'resize_message_panel')}
                <section class="vd-mailer-reader" data-reader tabindex="-1" aria-label="${label('message_reader')}"></section>
                <div class="vd-mailer-scrim" data-do="close-rail" hidden></div>
            </div>
            <button type="button" class="vd-mailer-fab" data-do="compose" data-compose title="${label('compose')}">${window.MailerIcons.icon('compose', 20)}<span>${label('compose')}</span></button>
            <div class="vd-mailer-toasts"><div data-mail-toast></div><div class="vd-mailer-status" data-status role="status" aria-live="polite" hidden></div></div>
            <div data-mail-layer></div>
            <section class="vd-mailer-settings" data-settings hidden aria-label="${label('settings')}"></section>
            <div class="vd-mailer-shortcuts" data-shortcuts hidden></div>
        </section>`;
    }

    function render(host, windowId, ctx, launchContext) {
        dispose(windowId);
        if (launchContext && launchContext.compose) return window.MailerCompose.render(host, windowId, ctx, launchContext);
        const inst = createInstance(host, windowId, ctx, window.MailerWorkflow.readPrefs());
        const showSettings = !!launchContext?.showSettings;
        if (launchContext) {
            if (VIEWS.includes(launchContext.view)) inst.view = launchContext.view;
            delete launchContext.showSettings;
            delete launchContext.view;
        }
        instances.set(windowId, inst);
        inst.app = controller(inst);
        inst.workflow = window.MailerWorkflow.create(inst);
        inst.settings = window.MailerSettings.create(inst, {
            esc, t, responseItems, accountSettingsRecord, showError, setStatus, reloadState, refreshCurrent: refresh, localDateTime
        });
        host.innerHTML = shell(inst);
        inst.mailerRoot = host.querySelector('[data-mailer-app]');
        mountParts(inst);
        bindShell(inst);
        inst.settings.bind();
        inst.workflow.syncDensity(inst);
        // A newly opened window owns the keyboard, so shortcuts work without
        // an extra click. tabindex="-1" keeps the root out of the tab order.
        inst.mailerRoot.focus({ preventScroll: true });
        inst.workflow.restoreSizes(inst);
        subscribe(inst);
        loadState(inst).then(() => showSettings && !inst.disposed ? inst.settings.show() : undefined).catch(error => errorState(inst, error));
        inst.refreshTimer = setInterval(() => {
            if (!document.hidden && !inst.disposed && !host.closest('.vd-window')?.classList.contains('minimized')) refresh(inst, true);
        }, 90000);
        window.MailerSessionActions.registerMailbox(ctx, windowId, inst);
        ctx.registerWindowCleanup?.(windowId, () => dispose(windowId));
        return inst;
    }

    function mountParts(inst) {
        const { host } = inst;
        inst.hooks = window.MailerWorkflow.createHooks(host);
        inst.paint = window.MailerWorkflow.createPainters(inst);
        inst.layer = window.MailerPopover.createLayer(inst);
        inst.queue = window.MailerQueue.create({
            send: (id, action) => inst.api.action(id, action),
            unload: (id, action) => { const { url, init } = inst.api.actionRequest(id, action); fetch(url, init).catch(() => {}); },
            leave: (batch, entries) => inst.actions.leave(batch, entries),
            back: (batch, entries) => inst.actions.back(batch, entries),
            settled: (batch, failed) => inst.actions.settled(batch, failed),
            show: batch => { if (!inst.disposed) inst.toast.show(toastView(inst, batch)); },
            hide: () => { if (!inst.disposed) hideToast(inst); }
        });
        inst.toast = window.MailerFeedback.createToast(host.querySelector('[data-mail-toast]'), {
            undoLabel: t(inst.ctx, 'undo'),
            onUndo: () => inst.queue.undo(),
            onPause: reason => inst.queue.pause(reason), onResume: reason => inst.queue.resume(reason)
        });
        inst.actions = window.MailerActions.create(inst);
        inst.home = window.MailerHome.mount(inst);
        inst.rail = window.MailerRail.mount(inst);
        inst.palette = window.MailerPalette.mount(inst);
        inst.list = window.MailerList.mount(inst);
        inst.reader = window.MailerReader.mount(inst);
        inst.inline = window.MailerInlineReply.mount(inst);
        inst.gestures = window.MailerGestures.mount(inst);
    }

    function listen(inst, target, type, handler) {
        target.addEventListener(type, handler);
        inst.listeners.push([target, type, handler]);
    }

    function bindShell(inst) {
        const { hooks } = inst;
        hooks.on('click', '[data-compose]', () => openCompose(inst));
        hooks.on('click', '[data-do="compose"]', () => openCompose(inst));
        hooks.on('click', '[data-open-shortcuts]', () => inst.workflow.openShortcuts(inst));
        hooks.on('click', '[data-close-shortcuts]', () => inst.workflow.closeShortcuts(inst));
        hooks.on('click', '[data-shortcuts]', (event, node) => event.target === node ? inst.workflow.closeShortcuts(inst) : false);
        hooks.on('pointerdown', '[data-resizer]', (event, node) => inst.workflow.startResize(inst, event, node.dataset.resizer));
        hooks.on('keydown', '[data-resizer]', (event, node) => {
            if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return false;
            event.preventDefault();
            inst.workflow.resizeKeyboard(inst, node.dataset.resizer, event.key === 'ArrowRight' ? 24 : -24);
        });
        hooks.on('keydown', '[data-mailer-app]', event => {
            if (event.key === 'Escape' && inst.workflow.shortcutEscape(inst)) { event.preventDefault(); return; }
            inst.workflow.shortcutKey(inst, event);
        });
        const unload = () => inst.queue.flushUnload();
        window.addEventListener('pagehide', unload);
        inst.stopUnload = () => window.removeEventListener('pagehide', unload);
        listen(inst, window, 'pageshow', event => { if (event.persisted) { inst.queue.reset(); refresh(inst, true); } });
        // Phones may kill a hidden page without pagehide, so everything leaves at once there.
        listen(inst, document, 'visibilitychange', () => {
            if (document.hidden && window.matchMedia('(pointer: coarse)').matches) inst.queue.commit({ all: true });
        });
    }

    function toastView(inst, batch) {
        const count = batch.entries.length;
        const folder = (inst.state.folders || []).find(item => item.id === batch.payload.destination_folder_id);
        return {
            text: V().tn(inst.ctx, 'toast_' + batch.kind, count, {
                count, folder: V().folderName(inst.ctx, folder, inst.state.folders),
                time: batch.payload.until ? V().formatDate(batch.payload.until, inst.state.timezone) : ''
            }),
            left: batch.left, total: window.MailerQueue.WINDOW_MS, paused: batch.paused
        };
    }

    function hideToast(inst) {
        const focused = inst.toast.contains(document.activeElement);
        inst.toast.hide();
        if (focused) inst.list.focusCursor();
    }

    function controller(inst) {
        return {
            can: (item, capability) => canThreadCapability(inst, item, capability),
            accountOf: item => accountForThread(inst, item),
            identity: item => threadIdentity(inst, item),
            notice: (text, options) => notice(inst, text, options),
            showError: error => showError(inst, error),
            folderUnread: (accountId, folderId) => folderUnread(inst, accountId, folderId),
            inboxUnread: () => inboxUnread(inst),
            providerEligible: query => providerSearchEligible(inst, query),
            reloadSide: () => loadSide(inst),
            openThread: (threadId, options) => openThread(inst, threadId, options),
            closeReader: options => closeReader(inst, options),
            step: delta => step(inst, delta),
            changeMailbox: options => changeMailbox(inst, options),
            search: patch => search(inst, patch),
            loadCurrent: append => loadCurrent(inst, append),
            refresh: quiet => refresh(inst, quiet),
            scheduleRefresh: ms => scheduleRefresh(inst, ms),
            openCompose: options => openCompose(inst, options),
            composeOptions: options => composeOptions(inst, options),
            retryOutbox: id => retryOutbox(inst, id),
            cancelOutbox: id => cancelOutbox(inst, id)
        };
    }

    // ---- state and counters --------------------------------------------------------------------

    function normalizeLabels(labels) {
        return (labels || []).map(label => Object.assign({}, label, {
            folder_id: label.folder_id || label.id,
            id: label.provider_id || label.id
        }));
    }

    function accountSettingsRecord(state, accountId) {
        const value = state.account_settings || {};
        const record = Array.isArray(value) ? value.find(item => item.account_id === accountId) : value[accountId];
        return { disabled: !!record?.disabled, read_only: !!record?.read_only, agent_access: !!record?.agent_access, signature_id: record?.signature_id || '', folder_map: Object.assign({}, record?.folder_map || {}) };
    }

    // mark: queue.mark() taken before the request, so counters know which moves the server had seen.
    function applyState(inst, response, mark) {
        const state = inst.state = response;
        state.accounts = response.accounts || [];
        state.sources = response.sources || [];
        state.account_settings = response.account_settings || {};
        for (const account of state.accounts) Object.assign(account, accountSettingsRecord(state, account.id));
        state.folders = response.folders || [];
        state.labels = normalizeLabels(response.labels || state.folders.filter(folder => folder.kind === 'label'));
        state.readonly = !!(inst.ctx.readonly || response.readonly);
        inst.counts = response.counts || null;
        inst.countsMark = mark;
        window.MailerViews.rememberAccounts?.(state.accounts);
        window.MailerViews.rememberLabels?.(state.folders.concat(state.labels));
        const known = id => !id || state.accounts.some(account => account.id === id);
        if (inst.activeThreadData && !state.accounts.some(account => account.id === inst.activeThreadData.account_id &&
            !account.disabled && account.capabilities?.includes('read'))) closeReader(inst, { focus: false });
        if (!known(inst.scopeAccountId)) inst.scopeAccountId = '';
        if (!known(inst.accountId)) inst.accountId = inst.scopeAccountId;
        inst.mailerRoot.classList.toggle('is-readonly', state.readonly);
        inst.host.querySelector('[data-readonly-banner]').hidden = !state.readonly;
        inst.host.querySelector('[data-do="compose"]').disabled = state.readonly;
    }

    async function loadFolders(inst) {
        if (!inst.state) return;
        const { accountId, state } = inst;
        if (accountId && !inst.state.folders.some(folder => folder.account_id === accountId)) {
            try {
                const fetched = responseItems(await inst.api.request('/accounts/' + encodeURIComponent(accountId) + '/folders'), 'folders');
                if (inst.disposed || inst.accountId !== accountId || inst.state !== state) return;
                inst.state.folders = inst.state.folders.filter(folder => folder.account_id !== accountId).concat(fetched);
            } catch (_) { /* keep the folders already known */ }
        }
        inst.folders = inst.state.folders.filter(folder => !inst.accountId || folder.account_id === inst.accountId);
    }

    async function fetchState(inst) {
        const mark = inst.queue.mark(), turn = inst.stateRequest = Symbol();
        let response;
        try { response = await inst.api.state(); }
        catch (error) {
            if (inst.disposed || turn !== inst.stateRequest) return false;
            if ([401, 403, 404].includes(error.status)) {
                inst.abort?.abort();
                inst.loadGeneration++;
                inst.threads = []; inst.drafts = []; inst.outbox = [];
                closeReader(inst, { focus: false });
            }
            throw error;
        }
        if (inst.disposed || turn !== inst.stateRequest) return false;
        applyState(inst, response, mark);
        await loadFolders(inst);
        return !inst.disposed && turn === inst.stateRequest;
    }

    function paintState(inst) {
        inst.paint.now('rail');
        inst.paint.now('foot');
        inst.paint.invalidate('head', 'palette', 'selection', 'reader');
    }

    async function loadState(inst) {
        setSync(inst, 'busy');
        if (!await fetchState(inst)) return;
        paintState(inst);
        await loadCurrent(inst);
        loadSide(inst);
    }

    async function loadCounts(inst) {
        try {
            if (await fetchState(inst)) { paintState(inst); inst.paint.invalidate('list'); }
        } catch (_) { if (!inst.disposed) setSync(inst, 'error', 'load_failed'); }
    }

    // Used by the settings: read everything again and show it.
    async function reloadState(inst) {
        if (!await fetchState(inst)) return;
        paintState(inst);
        if (!inst.host.querySelector('[data-settings]').hidden) await inst.settings.paint();
        await loadCurrent(inst);
    }

    // Drafts and outbox are read quietly for their counters.
    async function loadSide(inst) {
        const turn = inst.sideRequest = Symbol();
        try {
            const [drafts, outbox] = await Promise.all([inst.api.drafts(), inst.api.outbox({ limit: 50 })]);
            if (inst.disposed || turn !== inst.sideRequest) return;
            if (inst.view !== 'drafts') inst.drafts = responseItems(drafts, 'drafts');
            if (inst.view !== 'outbox') inst.outbox = responseItems(outbox, 'items');
            inst.paint.invalidate('rail', 'home');
        } catch (_) { /* the counters stay as they are */ }
    }

    function unreadGone(inst, matches) {
        return inst.queue.outstanding(inst.countsMark)
            .filter(({ entry, batch }) => entry.item.unread && batch.kind !== 'unsnooze' && matches(entry.item)).length;
    }

    function folderUnread(inst, accountId, folderId) {
        const value = inst.counts?.folders?.[accountId]?.[folderId];
        if (value == null) return null;
        return Math.max(0, Number(value) - unreadGone(inst, item => item.folder_id === folderId));
    }

    function inboxUnread(inst) {
        const value = inst.counts?.inbox_unread;
        if (value == null) return null;
        const inboxes = new Set((inst.state.folders || []).filter(folder => folder.kind === 'inbox').map(folder => folder.id));
        return Math.max(0, Number(value) - unreadGone(inst, item => inboxes.has(item.folder_id)));
    }

    function setSync(inst, state, reason) {
        inst.sync = { state, at: state === 'ok' ? Date.now() : inst.sync.at, reason: reason ? t(inst.ctx, reason) : '' };
        inst.paint.invalidate('foot');
    }

    // ---- the list ------------------------------------------------------------------------------

    async function changeMailbox(inst, options) {
        const turn = inst.mailboxRequest = Symbol();
        inst.abort?.abort();
        inst.loadGeneration++;
        inst.sideRequest = null;
        if (inst.activeThread) closeReader(inst, { focus: false });
        if (options.scope) inst.scopeAccountId = options.accountId || '';
        inst.view = options.view || 'inbox';
        inst.folderId = options.folderId || '';
        inst.accountId = options.accountId || '';
        inst.remoteSearch = false;
        if (inst.view !== 'folder') window.MailerWorkflow.writePrefs(inst, { accountId: inst.scopeAccountId, view: inst.view });
        await loadFolders(inst);
        if (inst.disposed || !inst.state || turn !== inst.mailboxRequest) return;
        inst.paint.now('rail');
        inst.paint.now('palette');
        loadCurrent(inst);
    }

    function search(inst, patch) {
        if (patch.query !== undefined) inst.query = patch.query;
        if (patch.filters) inst.filters = patch.filters;
        if (patch.oldestFirst !== undefined) inst.oldestFirst = patch.oldestFirst;
        if (patch.remote !== undefined) inst.remoteSearch = patch.remote;
        if (!inst.query) inst.remoteSearch = false;
        inst.paint.now('palette');
        inst.paint.invalidate('head');
        return loadCurrent(inst);
    }

    function queryFor(inst, append) {
        // Sleeping mails are sorted by their return, which needs all of them.
        const params = { limit: inst.view === 'snoozed' ? 200 : PAGE_SIZE, query: inst.query };
        if (append && inst.nextCursor) params.cursor = inst.nextCursor;
        if (inst.remoteSearch && inst.query) { delete params.query; params.q = inst.query; params.remote = 'true'; }
        if (inst.accountId) params.account_id = inst.accountId;
        if (inst.view === 'folder') params.folder_id = inst.folderId;
        else params.view = inst.view;
        if (inst.remoteSearch && inst.query) {
            const folderId = providerSearchFolder(inst);
            if (folderId) { params.folder_id = folderId; delete params.view; }
        }
        if (!inst.remoteSearch) Object.assign(params, inst.workflow.localParams(inst));
        return params;
    }

    function providerSearchFolder(inst) {
        if (!inst.accountId) return '';
        if (inst.view === 'folder' && inst.folderId) return inst.folderId;
        if (inst.view !== 'inbox') return '';
        const inbox = (inst.folders || []).find(folder => folder.kind === 'inbox' && (!folder.account_id || folder.account_id === inst.accountId));
        return inbox ? inbox.id : '';
    }

    // query: the text of the current search, or one that is still being typed.
    function providerSearchEligible(inst, query = inst.query) {
        const account = inst.state?.accounts?.find(item => item.id === inst.accountId);
        // The provider takes words only: with a filter or the other order the search stays local.
        if (Object.keys(inst.filters).length || inst.oldestFirst) return false;
        if (!query || !inst.accountId || !providerSearchFolder(inst) || !account || (inst.view !== 'folder' && inst.view !== 'inbox')) return false;
        const source = String(account.source || '').toLowerCase();
        return account.protocol === 'imap' || ['gog', 'google', 'google_workspace', 'gmail'].includes(source) || (account.capabilities || []).includes('search_remote');
    }

    // Another view, folder, account or search starts with an empty list.
    function startScope(inst, scope) {
        inst.listScopeKey = scope;
        inst.threads = [];
        inst.total = 0;
        inst.selected.clear();
        inst.selectionAnchor = '';
        inst.cursorId = '';
        inst.nextCursor = '';
        inst.searchResult = null;
        inst.loadError = null;
        inst.newRows = inst.leaving = inst.returned = null;
        inst.loading = inst.view === 'drafts' ? !inst.drafts.length : inst.view === 'outbox' ? !inst.outbox.length : true;
        inst.showSkeleton = false;
        clearTimeout(inst.skeletonTimer);
        // A fast answer never shows the skeleton.
        inst.skeletonTimer = setTimeout(() => { inst.showSkeleton = true; if (inst.loading) inst.paint.now('list'); }, 150);
        if (inst.activeThread) closeReader(inst, { focus: false });
        inst.list.scrollTop();
        inst.paint.now('list');
    }

    // Rows that were loaded by scrolling and lie behind the freshly loaded first page.
    function tailAfter(page, old, oldestFirst) {
        const time = row => new Date(row.date || row.last_message_at || 0).getTime() || 0;
        const known = new Set(page.map(row => row.id)), edge = time(page[page.length - 1]);
        return old.filter(row => !known.has(row.id) && (oldestFirst ? time(row) > edge : time(row) < edge));
    }

    // There is no event for new mail: a row is new when it is unread and newer than everything shown before.
    function arrivals(old, rows) {
        if (!old.length) return new Set();
        const time = row => new Date(row.date || 0).getTime() || 0;
        const before = new Map(old.map(row => [row.id, time(row)])), newest = Math.max(...before.values());
        return new Set(rows.filter(row => row.unread && time(row) > newest && time(row) > (before.get(row.id) || 0)).map(row => row.id));
    }

    async function loadSpecial(inst, append, current) {
        if (inst.view === 'drafts') {
            const result = await inst.api.drafts();
            if (!current()) return;
            inst.drafts = responseItems(result, 'drafts');
        } else {
            const cursor = append && inst.outboxCursor ? { cursor: inst.outboxCursor } : {};
            // The outbox names no subject, its draft does.
            const [result, drafts] = await Promise.all([inst.api.outbox(Object.assign({ limit: 50 }, cursor)), inst.api.drafts().catch(() => null)]);
            if (!current()) return;
            if (drafts) inst.outboxDrafts = new Map(responseItems(drafts, 'drafts').map(draft => [draft.id, draft]));
            const rows = responseItems(result, 'items');
            inst.outbox = append ? inst.outbox.concat(rows) : rows;
            inst.outboxCursor = String(result?.next_cursor || '');
            inst.outboxHasMore = !!result?.has_more && !!inst.outboxCursor;
        }
        inst.loading = false;
        inst.loadError = null;
        inst.paint.now('list');
        inst.paint.invalidate('selection', 'head', 'rail');
        setSync(inst, 'ok');
    }

    async function loadCurrent(inst, append) {
        if (!inst.state || inst.disposed) return;
        if (append && (inst.loadingMore || !(inst.view === 'outbox' ? inst.outboxHasMore : inst.nextCursor))) return;
        if (!providerSearchEligible(inst)) inst.remoteSearch = false;
        inst.abort?.abort();
        const abort = inst.abort = new AbortController();
        const generation = ++inst.loadGeneration;
        const current = () => generation === inst.loadGeneration && !inst.disposed;
        const scope = JSON.stringify([inst.view, inst.folderId, inst.accountId, inst.remoteSearch, inst.query, inst.filters, inst.oldestFirst]);
        const fresh = !append && scope !== inst.listScopeKey;
        inst.loadingMore = !!append;
        inst.loadingRemote = inst.remoteSearch && !!inst.query;
        if (fresh) startScope(inst, scope);
        inst.workflow.setBusy(inst, true);
        setSync(inst, 'busy');
        inst.paint.invalidate('head', 'selection', 'list');
        const since = inst.queue.mark();
        try {
            if (special(inst)) { inst.sideRequest = null; await loadSpecial(inst, append, current); return; }
            const result = await inst.api.threads(Object.assign(queryFor(inst, append), { signal: abort.signal }));
            if (!current()) return;
            const answer = inst.queue.filter(responseItems(result, 'items'), since, inst.actions.leaves);
            const old = inst.threads;
            const next = String(result?.next_cursor || '');
            if (append) inst.threads = [...new Map(old.concat(answer.rows).map(row => [row.id, row])).values()];
            else if (fresh || !next || !answer.rows.length) inst.threads = answer.rows;
            else inst.threads = answer.rows.concat(tailAfter(answer.rows, old, inst.oldestFirst));
            const keepsTail = !append && !fresh && inst.threads.length > answer.rows.length;
            if (!keepsTail) inst.nextCursor = next;
            inst.total = Math.max(0, (Number(result.total) || 0) - answer.hidden);
            inst.searchResult = { scope: result.search_scope, partial: !!result.partial };
            inst.loadError = null;
            inst.loading = false;
            inst.newRows = append || fresh ? null : arrivals(old, answer.rows);
            const visible = new Set(inst.threads.map(row => row.id));
            for (const id of inst.selected) if (!visible.has(id)) inst.selected.delete(id);
            if (!visible.has(inst.cursorId)) inst.cursorId = inst.threads[0]?.id || '';
            inst.paint.now('list');
            inst.paint.invalidate('selection', 'head', 'rail', 'reader');
            setSync(inst, 'ok');
            if (inst.threads.length < 12 && inst.nextCursor) setTimeout(() => { if (current()) loadCurrent(inst, true); });
            if (inst.activeThread && !append) await loadOpenThread(inst, inst.activeThread, { quiet: true });
        } catch (error) {
            if (error.name === 'AbortError' || !current()) return;
            inst.loading = false;
            // Rows that are already there stay; the foot tells that the reload failed.
            if (append) showError(inst, error);
            else if (!(special(inst) ? inst[inst.view] : inst.threads).length) inst.loadError = error;
            setSync(inst, 'error', 'load_failed');
            inst.paint.now('list');
        } finally {
            if (current()) {
                inst.loadingMore = inst.loadingRemote = false;
                inst.workflow.setBusy(inst, false);
                inst.paint.invalidate('head', 'selection', 'list');
            }
        }
    }

    // quiet: a refresh of the app's own; one the user asked for is answered in the rail.
    async function refresh(inst, quiet) {
        if (inst.disposed) return;
        if (!quiet) inst.refreshAsked = true;
        if (!inst.state) return loadState(inst).catch(error => errorState(inst, error));
        await Promise.all([loadCounts(inst), loadCurrent(inst)]);
        if (!quiet && !inst.disposed && inst.sync.state === 'ok') notice(inst, t(inst.ctx, 'refreshed'));
    }

    function scheduleRefresh(inst, ms) {
        if (inst.disposed) return;
        clearTimeout(inst.refreshSoon);
        inst.refreshSoon = setTimeout(() => { if (!inst.disposed && inst.state) refresh(inst, true); }, ms || 0);
    }

    function errorState(inst) {
        if (inst.disposed) return;
        const rows = inst.host.querySelector('[data-list-rows]');
        rows.innerHTML = `<div class="vd-mailer-empty" role="alert"><span class="vd-mailer-empty-badge" aria-hidden="true">${window.MailerIcons.icon('warning', 28)}</span><b>${esc(t(inst.ctx, 'load_failed'))}</b><button type="button" class="vd-mailer-button" data-do="reload">${esc(t(inst.ctx, 'retry'))}</button></div>`;
        inst.workflow.setBusy(inst, false);
    }

    // ---- the open conversation -----------------------------------------------------------------

    // auto: the app opened it by itself, so it is marked as read only after a moment.
    async function openThread(inst, threadId, options) {
        if (!threadId) return;
        const auto = !!options?.auto;
        clearTimeout(inst.readTimer);
        if (inst.activeThread !== threadId) {
            inst.activeThreadData = null;
            inst.remoteImages.clear();
            inst.ruleRunsByMessage = Object.create(null);
            inst.host.querySelector('[data-reader]').scrollTop = 0;
        }
        inst.activeThread = threadId;
        inst.readPending = { id: threadId, auto };
        inst.readerError = false;
        inst.mailerRoot.classList.add('has-active-reader');
        inst.paint.now('reader');
        inst.paint.now('list');
        if (options?.focus) inst.reader.focus();
        await loadOpenThread(inst, threadId);
    }

    async function loadOpenThread(inst, threadId, options) {
        inst.readerAbort?.abort();
        const { signal } = inst.readerAbort = new AbortController();
        try {
            const thread = await inst.api.thread(threadId, signal);
            if (signal.aborted || inst.disposed || inst.activeThread !== threadId) return;
            const item = inst.threads.find(row => row.id === threadId);
            const messages = thread.messages || [];
            const last = messages[messages.length - 1] || {};
            const known = item || inst.activeThreadData || {};
            inst.activeThreadData = Object.assign({ id: threadId }, thread, {
                account_id: thread.account_id || known.account_id || last.account_id || '',
                folder_id: thread.folder_id || known.folder_id || last.folder_id || '',
                starred: item ? !!item.starred : messages.some(message => message.starred),
                unread: item ? !!(item.unread || item.unread_count) : messages.some(message => message.unread),
                labels: item?.labels || thread.labels || last.labels || []
            });
            inst.readerError = false;
            inst.paint.now('reader');
            inst.reader.loadRuns(threadId, messages);
            // A list refresh may replace the load that opened the thread; whichever load arrives marks it read.
            const pending = inst.readPending;
            if (pending?.id === threadId) { inst.readPending = null; scheduleRead(inst, threadId, pending.auto); }
        } catch (error) {
            if (signal.aborted || inst.disposed || inst.activeThread !== threadId) return;
            if (options?.quiet && inst.activeThreadData?.id === threadId && ![401, 403, 404].includes(error.status)) return;
            inst.activeThreadData = null;
            inst.remoteImages.clear();
            inst.readerError = true;
            inst.paint.now('reader');
        }
    }

    function scheduleRead(inst, threadId, auto) {
        const mode = inst.prefs.markRead;
        clearTimeout(inst.readTimer);
        if (mode === 'manual') return;
        inst.readTimer = setTimeout(() => markRead(inst, threadId), mode === '3s' ? 3000 : auto ? 2000 : 0);
    }

    async function markRead(inst, threadId) {
        if (inst.disposed || inst.activeThread !== threadId) return;
        const item = inst.threads.find(row => row.id === threadId) || inst.activeThreadData;
        if (!item || !canThreadCapability(inst, item, 'read_state')) return;
        const wasUnread = !!(item.unread || item.unread_count);
        try {
            await inst.api.read(threadId, true);
        } catch (_) {
            if (!inst.disposed) notice(inst, t(inst.ctx, 'action_failed'), { error: true });
            return;
        }
        if (inst.disposed) return;
        for (const target of [inst.threads.find(row => row.id === threadId), inst.activeThreadData?.id === threadId ? inst.activeThreadData : null]) {
            if (target) { target.unread = false; target.unread_count = 0; }
        }
        inst.paint.now('list');
        inst.paint.invalidate('selection', 'reader', 'head', 'rail');
        if (wasUnread) loadCounts(inst);
    }

    function closeReader(inst, options) {
        inst.readerAbort?.abort();
        inst.remoteImages.clear();
        inst.ruleRunsByMessage = Object.create(null);
        clearTimeout(inst.readTimer);
        if (inst.activeThread && inst.threads.some(row => row.id === inst.activeThread)) inst.cursorId = inst.activeThread;
        inst.activeThread = null;
        inst.activeThreadData = null;
        inst.readerError = false;
        inst.mailerRoot.classList.remove('has-active-reader');
        inst.paint.now('reader');
        inst.paint.now('list');
        if (options?.focus) inst.list.focusCursor();
    }

    function step(inst, delta) {
        const at = inst.threads.findIndex(row => row.id === inst.activeThread);
        const next = at < 0 ? null : inst.threads[at + delta];
        if (!next) return false;
        inst.cursorId = next.id;
        openThread(inst, next.id, { focus: true });
        inst.list.rowNode(next.id)?.scrollIntoView({ block: 'nearest' });
        if (at + delta >= inst.threads.length - 3 && inst.nextCursor) loadCurrent(inst, true);
        return true;
    }

    // ---- accounts and capabilities -------------------------------------------------------------

    function accountForThread(inst, thread) { return (inst.state?.accounts || []).find(account => account.id === thread.account_id); }

    // threadIdentity resolves the person a list row belongs to. Received
    // mail shows the sender, sent mail the recipient, so the avatar letters
    // and the row label always name the other party. The participant list
    // of a thread mixes recipients and the sender and therefore never
    // describes one person.
    function threadIdentity(inst, item) {
        const folder = (inst.state.folders || []).find(entry => entry.id === item.folder_id);
        const recipients = (item.to || []).filter(Boolean);
        if (folder && folder.kind === 'sent' && recipients.length) return V().displayName(recipients[0]);
        const participants = (item.participants || []).filter(Boolean);
        return V().displayName(item.from || participants[participants.length - 1] || '');
    }

    function canThreadCapability(inst, thread, capability) {
        const account = accountForThread(inst, thread);
        return !!account && !inst.state.readonly && !account.disabled && !account.read_only && (account.capabilities || []).includes(capability);
    }

    // ---- writing -------------------------------------------------------------------------------

    function mailboxAddress(value) {
        const text = String(value || '').trim();
        const bracketed = text.match(/<([^<>\s]+@[^<>\s]+)>/);
        return bracketed ? bracketed[1] : text;
    }

    // The draft of an answer or a forward, from the newest message of the conversation.
    function prepareReply(inst, thread, replyType) {
        const messages = thread.messages || [];
        const last = messages[messages.length - 1] || {};
        const account = inst.state.accounts.find(item => item.id === thread.account_id);
        const own = String(account?.address || '').toLowerCase();
        const validRecipient = value => {
            const address = mailboxAddress(value);
            return /^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/.test(address) ? address : '';
        };
        const forward = replyType === 'forward';
        const replyToValues = Array.isArray(last.reply_to) ? last.reply_to : String(last.reply_to || '').split(/[;,]+/);
        const replyToAddresses = replyToValues.map(validRecipient).filter(Boolean);
        // Answering below one's own message goes to the people it went to.
        const mine = !!own && validRecipient(last.from || '').toLowerCase() === own;
        const replyAddresses = [...new Set((mine ? (last.to || []).map(validRecipient) : replyToAddresses.length ? replyToAddresses : [validRecipient(last.from || '')]).filter(Boolean))];
        const toAddresses = replyType === 'reply_all' ? [...new Set([...replyAddresses, ...(last.to || []).map(validRecipient).filter(Boolean)])] : replyAddresses;
        const allTo = toAddresses.filter(address => address.toLowerCase() !== own);
        const allToLower = new Set(allTo.map(address => address.toLowerCase()));
        const allCc = replyType === 'reply_all' ? [...new Set((last.cc || []).map(validRecipient).filter(address => address && address.toLowerCase() !== own && !allToLower.has(address.toLowerCase())))] : [];
        const original = window.MailerContent.messageText(last);
        const quoted = original.split('\n').map(line => '> ' + line).join('\n');
        const references = Array.isArray(last.references) ? last.references.slice() : String(last.references || '').split(/\s+/).filter(Boolean);
        if (last.message_id && !references.includes(last.message_id)) references.push(last.message_id);
        const subject = (forward ? /^fwd:/i : /^re:/i).test(thread.subject || '') ? thread.subject : (forward ? 'Fwd: ' : 'Re: ') + (thread.subject || '');
        return {
            draft: {
                account_id: thread.account_id, to: forward ? [] : allTo, cc: forward ? [] : allCc, bcc: [], subject,
                text: forward ? `\n\n---------- ${t(inst.ctx, 'forwarded_message')} ----------\n${quoted}` : `\n\n${quoted}`,
                html: '', in_reply_to: forward ? '' : last.message_id || '', references: forward ? [] : references,
                reply_remote_id: account?.source === 'agentmail' && ['reply', 'reply_all'].includes(replyType) ? last.remote_id || '' : ''
            },
            forwardMessage: forward ? last : undefined,
            assistContext: replyType === 'reply' || replyType === 'reply_all' ? original.slice(0, 6000) : ''
        };
    }

    function composeOptions(inst, options) {
        if (!inst.state || inst.state.readonly) return null;
        options = options || {};
        let draft = options.draft || null;
        const thread = options.thread || (options.replyType ? inst.activeThreadData : null);
        let prepared = {};
        if (!draft && thread) {
            prepared = prepareReply(inst, thread, options.replyType);
            draft = prepared.draft;
        }
        let accountId = draft?.account_id || thread?.account_id || options.accountId || inst.accountId || '';
        if (!draft && !thread) {
            const preferred = inst.state.accounts.find(account => account.id === accountId && canThreadCapability(inst, { account_id: account.id }, 'send'));
            const account = preferred || (!accountId && inst.state.accounts.find(item => canThreadCapability(inst, { account_id: item.id }, 'send')));
            if (!account) { notice(inst, t(inst.ctx, 'no_accounts'), { error: true }); return null; }
            accountId = account.id;
            if (options.mailto) {
                try {
                    const url = new URL('mailto:' + options.mailto.replace(/^mailto:/i, ''));
                    const to = decodeURIComponent(url.pathname).split(',').map(addr => addr.trim()).filter(Boolean);
                    if (to.some(addr => /[\r\n\0]/.test(addr))) return null;
                    draft = { account_id: accountId, to, subject: (url.searchParams.get('subject') || '').replace(/[\r\n]/g, ' '),
                        text: url.searchParams.get('body') || '' };
                } catch (_) { return null; }
            }
        }
        if (!canThreadCapability(inst, { account_id: accountId }, 'send')) {
            notice(inst, t(inst.ctx, 'reason_missing_scope'), { error: true });
            return null;
        }
        return { draft: draft || undefined, accountId, replyType: options.replyType, forwardMessage: prepared.forwardMessage, assistContext: prepared.assistContext || '' };
    }

    function openCompose(inst, options) {
        const prepared = composeOptions(inst, options);
        if (prepared) inst.ctx.openApp?.('mailer', Object.assign({ forceNew: true, compose: true, state: inst.state }, prepared));
    }

    // ---- messages, events, outbox --------------------------------------------------------------

    function localDateTime(date) { const d = new Date(date.getTime() - date.getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); }

    function notice(inst, text, options) {
        const node = inst.host.querySelector('[data-status]');
        if (node && !inst.disposed) window.MailerFeedback.notice(node, text, options);
    }

    function setStatus(inst, message, isError) { notice(inst, message, { error: !!isError }); }

    function showError(inst, error) {
        setStatus(inst, t(inst.ctx, error?.status === 403 ? 'readonly' : 'action_failed'), true);
    }

    function handleEvent(inst, change) {
        const type = change.type, accountId = change.account_id || '';
        const here = !accountId || !inst.accountId || accountId === inst.accountId;
        if (type === 'rule_run') {
            const message = inst.activeThreadData?.messages?.find(item => String(item.id) === String(change.id));
            if (message) inst.reader.loadRuns(inst.activeThread, [message]);
        }
        if (type === 'account_sync') {
            if (here) refreshAccountSyncStatus(inst, change);
            return;
        }
        if (['settings', 'account', 'account_settings', 'folder'].includes(type)) { scheduleRefresh(inst, EVENT_PAUSE); return; }
        if (['draft', 'draft_attachment', 'outbox'].includes(type)) {
            clearTimeout(inst.sideSoon);
            inst.sideSoon = setTimeout(() => { if (!inst.disposed) loadSide(inst); }, EVENT_PAUSE);
            if (special(inst)) scheduleRefresh(inst, EVENT_PAUSE);
            return;
        }
        if (here) scheduleRefresh(inst, EVENT_PAUSE);
    }

    function subscribe(inst) {
        const handler = event => {
            const envelope = event && (event.detail || event) || {};
            if (envelope.type === 'mailer_changed' && !inst.disposed) handleEvent(inst, envelope.payload || {});
        };
        if (window.AuraSSE?.on) {
            inst.eventHandler = handler;
            window.AuraSSE.on('virtual_desktop_event', handler);
        } else listen(inst, document, 'aurago:mailer-change', event => handler(event.detail));
    }

    async function refreshAccountSyncStatus(inst, change) {
        await loadCounts(inst);
        if (inst.disposed || !inst.state) return;
        // A background sync event must not open the settings overlay.
        if (!inst.host.querySelector('[data-settings]').hidden) await inst.settings.paint();
        const account = inst.state.accounts.find(item => item.id === change.account_id);
        const code = account?.sync_error || (change.status === 'error' ? 'sync_failed' : '');
        if (code) notice(inst, inst.settings.reasonText(code), { error: true });
        scheduleRefresh(inst, EVENT_PAUSE);
    }

    async function retryOutbox(inst, id) {
        const item = inst.outbox.find(entry => String(entry.id) === String(id));
        if (!item || item.status !== 'failed' || item.error === 'invalid_snapshot' || !canThreadCapability(inst, item, 'send')) return;
        try { await inst.api.retrySend(id); await loadCurrent(inst); } catch (error) { showError(inst, error); }
    }

    async function cancelOutbox(inst, id) {
        const item = inst.outbox.find(entry => String(entry.id) === String(id));
        if (!item || item.status !== 'scheduled' || !canThreadCapability(inst, item, 'send')) return;
        try { await inst.api.cancelSend(id); await loadCurrent(inst); return true; } catch (error) { showError(inst, error); }
    }

    function dispose(windowId) {
        const inst = instances.get(windowId);
        if (!inst) { window.MailerCompose.dispose(windowId); return; }
        inst.disposed = true;
        // The page lives on, so what still waits for its undo window is sent the normal way.
        inst.queue.dispose().finally(inst.stopUnload);
        for (const timer of ['readTimer', 'refreshSoon', 'sideSoon', 'skeletonTimer']) clearTimeout(inst[timer]);
        clearInterval(inst.refreshTimer);
        inst.abort?.abort();
        inst.readerAbort?.abort();
        inst.stopMailerOAuth?.();
        inst.inline.dispose();
        inst.reader.dispose();
        inst.cleanups.splice(0).forEach(cleanup => cleanup());
        inst.layer.dispose();
        inst.hooks.dispose();
        inst.listeners.splice(0).forEach(([target, type, handler]) => target.removeEventListener(type, handler));
        if (inst.eventHandler) window.AuraSSE?.off?.('virtual_desktop_event', inst.eventHandler);
        inst.shortcutReturnFocus = null;
        instances.delete(windowId);
        window.MailerCompose.dispose(windowId);
    }

    async function open(windowId, context) {
        const inst = instances.get(windowId);
        if (!inst || inst.disposed) return;
        try {
            if (!inst.state) await loadState(inst);
            if (!inst.state || inst.disposed) return;
            if (context.showSettings) return await inst.settings.show();
            if (!VIEWS.includes(context.view) || !await inst.settings.close() || inst.disposed) return;
            const accountId = context.accountId || '';
            await changeMailbox(inst, { view: context.view, accountId, scope: true });
        } catch (error) { showError(inst, error); }
    }

    window.MailerApp = { render, open, dispose };
})();
