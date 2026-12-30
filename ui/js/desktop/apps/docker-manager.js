/* Docker Manager app: the composition root. It wires the store to the views and the section objects, keeps the focus across repaints and owns
   the painting of the container table, the Stacks list, the drawer, the stack pane and the operations bar, the actions that touch containers and
   stacks, the command palette and the file drop. The chrome (skeleton markup, narrow bar, window and context menus, toasts, tooltip, keyboard
   handling of the lists, saved prefs) lives in -shell.js. Pure logic lives in -model.js, -stack-model.js and -insight.js, requests and polling
   in -store.js, markup in -views.js and -stacks.js, the editors in -editor.js, the progress drawer in -ops.js, the command palette in -palette.js,
   the new-stack flow in -newstack.js and the dialogs in -dialogs.js. The live parts: -live.js (the stream client, held by the store), -charts.js
   (sparklines, gauges, area charts), -logs.js and -terminal.js (the follow panels) and -panes.js, which mounts those panels (and the stack map) in
   the container drawer, the stack pane and the external project pane and fills the load cells in place.
   Sections: overview, map, images, volumes and networks are section objects (-overview.js, -map.js, -resources.js):
   {id, html(snap), patch(el, snap), live(el, keys), loads(el), action(name, el, event), key(event), dispose()}. The root gives each one a mount
   [data-section-body="<id>"], inserts html() only when it changed (the focus stays), calls patch() on every paint and live() when stats arrive, merges
   loads() into the stats subscription and offers every data-action it does not know to the active section. Stacks and Containers are painted here. */
(function () {
    'use strict';

    const instances = new Map(), warned = new Set();
    // The sections in which the stack pane can show (it is covered in the others, as before for Containers).
    const PANE_SECTIONS = ['overview', 'map', 'stacks'];
    function dispose(id) { instances.get(id)?.dispose(); instances.delete(id); }
    function containerTarget(ctx) {
        if (ctx?.section !== 'containers' || ctx.host_id !== 'local') return null;
        const id = ctx.container_id ?? '';
        return typeof id === 'string' && (!id || /^[a-f0-9]{64}$/.test(id)) ? { id } : null;
    }
    // The containers whose stats the window asks for: the load cells on screen and the ones a section wants, at most 50 per host.
    function mergeLoads(...lists) {
        const out = {};
        for (const list of lists) for (const host of Object.keys(list || {})) {
            const ids = out[host] || (out[host] = []);
            for (const containerId of list[host]) if (ids.length < 50 && !ids.includes(containerId)) ids.push(containerId);
        }
        return out;
    }

    function render(host, id, ctx) {
        dispose(id);
        const w = window;
        const model = w.DockerManagerModel, sm = w.DockerManagerStackModel, Views = w.DockerManagerViews, Stacks = w.DockerManagerStacks, Editor = w.DockerManagerEditor, Ops = w.DockerManagerOps;
        const Palette = w.DockerManagerPalette, NewStack = w.DockerManagerNewStack, Dialogs = w.DockerManagerDialogs, Store = w.DockerManagerStore, Groups = w.DockerManagerGroups;
        const Logs = w.DockerManagerLogs, Terminal = w.DockerManagerTerminal, Panes = w.DockerManagerPanes, charts = w.DockerManagerCharts, insight = w.DockerManagerInsight, topology = w.DockerManagerTopology;
        const Shell = w.DockerManagerShell, Overview = w.DockerManagerOverview, Containers = w.DockerManagerContainers, MapSection = w.DockerManagerMap, Resources = w.DockerManagerResources;
        const esc = ctx.esc;
        // A missing key shows its own name and is reported once, never a misleading label.
        const t = (key, vars) => {
            const full = 'docker_manager.' + key, value = ctx.t(full, vars);
            if (value === full && !warned.has(full)) { warned.add(full); console.warn('Docker Manager: missing translation ' + full); }
            return value;
        };
        const dt = (key, vars) => ctx.t(key, vars);
        const lang = document.documentElement.lang || 'en';
        const uid = 'dm-' + String(id).replace(/[^\w-]/g, '-');
        const views = Views.create({ t, esc, model, stackModel: sm, charts, groups: Groups, lang, uid, insight });
        const shell = Shell.create({ t, dt, esc, views, model, stackModel: sm, uid });
        const prefs = shell.loadPrefs();
        let pendingTarget = containerTarget(ctx);
        if (pendingTarget) Object.assign(prefs, { section: 'containers', scope: 'local', filter: 'all' });
        const lifetime = new AbortController(), signal = lifetime.signal;
        const store = Store.create({ api: ctx.api, readonly: !!ctx.readonly, scope: prefs.scope, section: prefs.section });
        const state = store.state;
        const stacks = Stacks.create({ t, esc, model, stackModel: sm, views, groups: Groups, uid, insight, charts, lang, ring: (host, id) => store.liveRing(host, id), pref: (key, fallback) => (Object.prototype.hasOwnProperty.call(ui.extra, key) ? ui.extra[key] : fallback) });
        const ui = { query: '', filter: prefs.filter, section: prefs.section, collapsed: new Set(prefs.collapsed), activeKey: '', stackNav: '', rail: '', railCounts: [], gauges: '', banners: '', rows: new Map(), grp: Groups.state(), layout: [], moreFocus: null, empty: '', drawerTop: '', drawerBody: '', list: '', top: '', overview: '', shellKey: '', ops: '', menus: '',
            focusDrawer: false, focusStack: '', pendingFocus: '', opener: '', stackOpener: '', mark: null, count: '', extra: prefs.extra, sectionHtml: {}, narrow: '', tbx: '', head: '', barAt: '' };
        let disposed = false, frame = 0, prefsTimer = 0, lastCount = '', liveFrame = 0, loadFrame = 0, gaugeFrame = 0;
        const dirtyLoads = new Set(), dirtyHosts = new Set();
        // The section objects of the cockpit (overview, map, images, volumes, networks), filled in below; -containers.js adds helpers for the table and the drawer.
        const sections = {};
        let containers = null;

        // ---- skeleton --------------------------------------------------------------------------------------------

        host.replaceChildren();
        host.innerHTML = shell.skeleton(ui.section);
        const root = host.querySelector('[data-dm-app]');
        const q = selector => root.querySelector(selector);
        const railEl = q('[data-rail]'), gaugesEl = q('[data-rail-gauges]'), drawerTopEl = q('[data-drawer-top]'), drawerBodyEl = q('[data-drawer-body]'), drawerLiveEl = q('[data-drawer-live]'), searchEl = q('[data-search]'), bannersEl = q('[data-banners]'), scrollEl = q('[data-table-scroll]'), tableEl = q('[data-table]'), tbodyEl = q('[data-tbody]');
        const emptyEl = q('[data-empty]'), drawerEl = q('[data-drawer]'), toastsEl = q('[data-toasts]'), liveEl = q('[data-live]'), refreshEl = q('[data-refresh]'), narrowEl = q('[data-narrow]');
        const countEl = q('[data-result-count]'), readonlyEl = q('[data-readonly-chip]'), mainEl = q('[data-main]'), filtersEl = q('[data-filters]'), newStackBtn = q('[data-new-stack]'), cleanupBtn = q('[data-action="cleanup"]'), searchBoxEl = searchEl.closest('.dm-search');
        const stackScrollEl = q('[data-stack-scroll]'), stackListEl = q('[data-stack-list]'), paneEl = q('[data-stack-pane]'), topEl = q('[data-stack-top]'), shellEl = q('[data-stack-shell]');
        const newstackEl = q('[data-newstack]'), opsEl = q('[data-ops]'), dialogEl = q('[data-dialog]'), toolbarExtraEl = q('[data-toolbar-extra]'), theadRowEl = q('[data-table] thead tr');
        const sectionEls = new Map([...root.querySelectorAll('[data-section-body]')].map(el => [el.dataset.sectionBody, el]));
        const tip = shell.tooltip(root, { signal });

        // ---- helpers ---------------------------------------------------------------------------------------------

        const toaster = shell.toaster({ root, toastsEl, dialogEl, liveEl, signal, isDialogOpen: () => dialogs.isOpen() });
        const toast = toaster.toast, announce = toaster.announce;
        const currentPrefs = () => ({ scope: state.scope, filter: ui.filter, collapsed: [...ui.collapsed].slice(0, 200), section: ui.section, extra: ui.extra });
        function savePrefsSoon() {
            clearTimeout(prefsTimer);
            prefsTimer = setTimeout(() => shell.savePrefs(currentPrefs()), 300);
        }
        // Keeps the focus on the same control when a part of the app is repainted (controls carry data-focus-id). Focus that survived the
        // repaint (the element is still in the page and still focused) is left alone: focus() forces a synchronous style and layout pass,
        // which took 1.5 s on a page with thousands of rows.
        function keepFocus(container, mutate) {
            const active = document.activeElement;
            const focusId = active && container.contains(active) ? active.dataset.focusId || '' : '';
            mutate();
            if (!focusId || (active.isConnected && document.activeElement === active)) return;
            const find = value => container.querySelector('[data-focus-id="' + CSS.escape(value) + '"]');
            let next = find(focusId);
            if (!next && focusId.startsWith('act:')) next = find('row:' + focusId.slice(4, focusId.lastIndexOf(':')));
            // The selection bar is gone (Clear, a finished run): the focus goes to the group-by switch.
            if (!next && focusId.startsWith('bulk:')) next = find('groupby');
            next?.focus({ preventScroll: true });
        }
        function restoreFocus(target) {
            if (disposed) return;
            if (target && target.isConnected && typeof target.focus === 'function') { target.focus({ preventScroll: true }); return; }
            (tbodyEl.querySelector('[data-nav-key][tabindex="0"]') || searchEl).focus({ preventScroll: true });
        }
        // The row of a container key, from a map that is rebuilt only when a listing or the host list changed (it was all rows per call).
        const rowIndex = model.memo();
        const findRow = key => rowIndex([state.hosts].concat(state.hosts.map(item => state.byHost[item.id])), () => new Map(model.buildRows(state.hosts, state.byHost, 'all').map(row => [row.key, row]))).get(key) || null;
        const rowEl = key => tbodyEl.querySelector('[data-nav-key="' + CSS.escape(key) + '"]');
        const isTextField = el => !!el && (el.matches?.('input, textarea, select') || el.isContentEditable);
        const splitKey = key => ({ hostId: key.slice(0, key.indexOf('/')), name: key.slice(key.indexOf('/') + 1) });
        const hostOf = hostId => state.hosts.find(item => item.id === hostId) || { id: hostId, name: hostId };

        const dialogs = Dialogs.create({ t, dt, esc, model, stackModel: sm, store, root, views, toast, announce, uid, restoreFocus });
        // The follow panels. A refused handshake or stream is explained by the store with a plain GET (browsers hide the answer).
        const logs = Logs.create({ t, esc, views, lang, copy: text => void copyText(text), diagnose: path => store.diagnose(path), eventSource: typeof w.EventSource === 'function' ? url => new w.EventSource(url) : null });
        const terminal = Terminal.create({
            t, esc, views, diagnose: path => store.diagnose(path),
            confirmProtected: (target, info) => dialogs.confirm({ title: t('protected_confirm_title'), message: t('term_protected_body', { name: target.label }), note: views.protectedLabelText(info && info.owner) || views.protectedText(target.c), confirmLabel: t('term_open'), danger: true })
        });
        const panes = Panes.create({ t, model, charts, logs, terminal, store, findRow, lang, mapMount: (el, opts) => (sections.map && sections.map.mount ? sections.map.mount(el, opts) : null) });
        const editorFactory = Editor.create({ t, esc, stackModel: sm, views, uid });
        const ops = Ops.create({ t, esc, model, stackModel: sm, views, store, toast, announce, uid });
        const palette = Palette.create({ t, esc, stackModel: sm, views, root, uid });
        const workbench = editorFactory.createWorkbench({ store, dialogs, toast, announce, canMutate: () => store.canMutate(), onChange: () => schedulePaint(), onDeploy: stackKey => void stackOp(stackKey, 'deploy'),
            // Escape in a CodeMirror editor (where Tab indents) hands the focus to the open tab of the pane.
            onEscape: () => topEl.querySelector('[role="tab"][tabindex="0"]')?.focus() });
        const newStack = NewStack.create({
            t, dt, esc, model, stackModel: sm, views, editor: editorFactory, createLinter: Editor.createLinter, store, dialogs, toast, announce, uid, el: newstackEl,
            canMutate: () => store.canMutate(), requestClose: () => closeNewStack(), onClosed: () => schedulePaint(), onPrepare: hostId => ops.prepare(hostId),
            // Opening the new stack replaces the open one: a stack with unsaved drafts is left only when the admin agrees.
            onCreated: async (hostId, name, body) => {
                if (body && body.operation) ops.setOpen(true);
                setSection('stacks');
                schedulePaint();
                if (state.stack && state.stack.key !== hostId + '/' + name && !await leaveStack()) return;
                if (disposed) return;
                store.openStack(hostId, name, 'overview');
                schedulePaint();
            }
        });

        // ---- snapshot and painting -------------------------------------------------------------------------------

        // The live status of every host (live | paused | connecting | off) and the last host stats: what the gauges and banners need.
        function liveInfo() {
            const liveStatus = {}, hostStats = {};
            for (const item of state.hosts) { liveStatus[item.id] = store.liveStatus(item.id); hostStats[item.id] = store.liveHostStats(item.id); }
            return { liveStatus, hostStats };
        }

        // The rows, the sorted groups and the stack groups are rebuilt only when what they come from changed: a new listing of a host in
        // scope (use the container array, not loading/error metadata), the host list, the scope, the search or the filter. A paint for anything
        // else (the drawer, a toast, an operation) reuses them and sorts nothing.
        const memos = { rows: model.memo(), view: model.memo(), counts: model.memo(), sgroups: model.memo() };

        // A search, or a state filter in the Containers section, opens every image group that has matches.
        const isNarrowed = () => !!ui.query.trim() || (ui.section === 'containers' && ui.filter !== 'all');

        function snapshot() {
            Groups.sync(ui.grp, ui.section + '|' + ui.query + '|' + ui.filter);
            const groupView = Groups.view(ui.grp, isNarrowed(), state.detail ? state.detail.key : '');
            const hosts = state.hosts;
            const scopeHosts = state.scope === 'all' ? hosts : hosts.filter(item => item.id === state.scope);
            const hostKey = JSON.stringify(hosts.map(item => [item.id, item.name, item.color]));
            const rows = memos.rows([hostKey, state.scope].concat(scopeHosts.map(item => state.byHost[item.id]?.containers)), () => model.buildRows(hosts, state.byHost, state.scope));
            const multi = state.scope === 'all' && hosts.length > 1;
            const view = memos.view([rows, ui.query, ui.filter, multi, hostKey, ui.section === 'containers', containers ? containers.sig() : ''], () => {
                const visible = model.filterRows(rows, { query: ui.query, filter: ui.filter }), order = { multi, multiHost: multi, hostOrder: hosts.map(item => item.id) };
                // Grouping by stack and the sort of the table belong to -containers.js; without it the plain groups.
                const groups = ui.section === 'containers' ? (containers ? containers.arrange(visible, order) : model.groupRows(visible, order)) : [];
                // The stopped single containers of one image fold into a group entry (docker-manager-groups.js).
                for (const group of groups) group.entries = Groups.entries(group.rows, { image: group.kind === 'single', keepOrder: !!(containers && containers.sorted()) });
                return { visible, groups };
            });
            const sgroups = ui.section === 'stacks'
                ? memos.sgroups([hostKey, state.scope, rows, ui.query].concat(scopeHosts.map(item => state.stacks[item.id])), () => {
                    const found = sm.stackGroups(hosts, state.stacks, rows, { scope: state.scope, query: ui.query });
                    found.singleEntries = Groups.entries(found.singles, { image: true });
                    return found;
                })
                : { stacks: [], external: [], singles: [] };
            const visible = view.visible, groups = view.groups;
            // The selection only holds rows of the current view (rows in collapsed groups or behind "show more" are in view.visible and stay).
            if (containers && ui.section === 'containers') containers.prune(visible);
            const hostStates = {}, stackOps = {}, prepareActive = {};
            for (const item of scopeHosts) hostStates[item.id] = sm.hostStacksState(state.stacks[item.id]);
            for (const entry of state.ops) {
                if (!sm.isActiveOp(entry.op)) continue;
                if (entry.op.kind === 'prepare') prepareActive[entry.op.host_id] = true;
                else if (entry.op.stack) stackOps[entry.op.host_id + '/' + entry.op.stack] = entry;
            }
            return Object.assign(liveInfo(), {
                state, hosts, scopeHosts, rows, visible, groups, headers: model.showGroupHeaders(groups), collapsed: ui.collapsed, multi, counts: memos.counts([rows, ui.query], () => model.counts(rows, ui.query)),
                canMutate: store.canMutate(), canEditHosts: store.canEditHosts(), section: ui.section, query: ui.query, hostStates, stackOps, prepareActive,
                sgroups, stackCounts: sm.stackCounts(hosts, state.stacks, state.scope), groupView,
                dirty: workbench.dirtyState(), saving: state.stack?.key === workbench.key() && workbench.isSaving(), pageHost: window.location.hostname, now: Date.now()
            }, containers ? containers.extras(store.canMutate()) : {});
        }

        // The roving tab stop: one row (and its buttons) is in the tab order. Only what differs is written.
        const applyRoving = () => { ui.activeKey = shell.roving(tbodyEl, 'data-nav-key', ui.activeKey, '[data-row-btn]'); };
        const applyStackRoving = () => { ui.stackNav = shell.roving(stackListEl, 'data-snav', ui.stackNav); };

        function paintToolbar(snap) {
            const view = ui.section, stacksView = view === 'stacks', containersView = view === 'containers', searchable = view !== 'overview';
            for (const button of root.querySelectorAll('[data-filter]')) button.setAttribute('aria-pressed', String(button.dataset.filter === ui.filter));
            for (const el of root.querySelectorAll('[data-count]')) el.textContent = String(snap.counts[el.dataset.count]);
            filtersEl.hidden = !containersView || !!(containers && containers.hasSelection() && snap.canMutate);
            const order = filtersEl.querySelector('[data-sort-order]');
            order.value = snap.sort ? snap.sort.key + ':' + snap.sort.dir : '';
            const extraHtml = containers ? containers.toolbar(snap) : '';
            if (extraHtml !== ui.tbx) { ui.tbx = extraHtml; keepFocus(toolbarExtraEl, () => { toolbarExtraEl.innerHTML = extraHtml; }); }
            // The overview offers New stack too (it opens the Stacks section); the cleanup button is hidden there by the overview stylesheet.
            newStackBtn.hidden = !(stacksView || view === 'overview');
            newStackBtn.disabled = !snap.canMutate;
            // Overview, map, images, volumes and networks bring their own cleanup entry; the global button stays on stacks and containers.
            cleanupBtn.hidden = !(stacksView || containersView);
            root.dataset.selecting = String(containersView && !!containers && containers.hasSelection() && snap.canMutate);
            searchBoxEl.hidden = !searchable;
            const g = snap.sgroups;
            const text = stacksView ? (snap.state.hostsLoaded ? t('count_stacks', { shown: g.stacks.length + g.external.length, total: snap.stackCounts.total }) : '')
                : containersView ? (snap.rows.length || snap.state.hostsLoaded ? t('count_containers', { shown: snap.visible.length, total: snap.rows.length }) : '') : '';
            countEl.textContent = text;
            readonlyEl.hidden = snap.canMutate;
            readonlyEl.title = snap.state.dockerReadonly ? t('readonly_note') : t('readonly_desktop');
            const busy = store.pending();
            refreshEl.classList.toggle('is-spinning', busy);
            refreshEl.setAttribute('aria-busy', String(busy));
            mainEl.setAttribute('aria-label', t('nav_' + view));
            searchEl.placeholder = stacksView ? t('search_placeholder_stacks') : containersView ? t('search_placeholder') : t('search_placeholder_section');
            searchEl.setAttribute('aria-label', stacksView ? t('search_label_stacks') : containersView ? t('search_label') : t('search_label_section'));
            if (text !== lastCount) announce(text);
            lastCount = text;
        }

        // The drawer repaints its header, tabs and the Overview or Inspect panel; the Logs and Terminal panels are persistent (panes.js).
        // The log panel follows only while its tab is shown, the drawer is not covered and the window is visible; a connected shell stays
        // open meanwhile and ends with the pane.
        function paintDrawer(snap) {
            const detail = state.detail;
            if (!detail) {
                if (!drawerEl.hidden) { drawerEl.hidden = true; drawerTopEl.innerHTML = drawerBodyEl.innerHTML = ''; ui.drawerTop = ui.drawerBody = ''; }
                panes.drawer(drawerLiveEl, null);
                return;
            }
            const found = findRow(detail.key), row = found && (state.scope === 'all' || found.hostId === state.scope) ? found : null;
            if (!row) { store.closeDetail(); return; }
            const parts = views.drawer(snap, row);
            const opening = drawerEl.hidden;
            if (parts.top !== ui.drawerTop) { ui.drawerTop = parts.top; keepFocus(drawerTopEl, () => { drawerTopEl.innerHTML = parts.top; }); }
            if (parts.body !== ui.drawerBody) { ui.drawerBody = parts.body; keepFocus(drawerBodyEl, () => { drawerBodyEl.innerHTML = parts.body; }); panes.patchLoads(drawerBodyEl); }
            if (containers) containers.live(drawerBodyEl, null);
            drawerBodyEl.hidden = !!parts.live;
            drawerLiveEl.hidden = !parts.live;
            drawerEl.hidden = !!newStack.isOpen();
            panes.drawer(drawerLiveEl, Object.assign({}, detail, { tab: parts.live && !drawerEl.hidden && state.visible ? detail.tab : '' }), ui.focusDrawer && parts.live === 'terminal');
            if (opening || ui.focusDrawer) {
                if (ui.focusDrawer && parts.live !== 'terminal') drawerTopEl.querySelector('[role="tab"][tabindex="0"]')?.focus();
                ui.focusDrawer = false;
            }
        }

        // The table holds only the bounded rows (views.tbodyItems); a repaint replaces just the rows whose markup changed.
        function paintContainers(snap) {
            const emptyHtml = views.empty(snap);
            const items = emptyHtml || !snap.visible.length ? [] : views.tbodyItems(snap);
            let changed = false;
            const headHtml = containers ? containers.head(snap) : '';
            if (headHtml && headHtml !== ui.head) { ui.head = headHtml; keepFocus(theadRowEl, () => { theadRowEl.innerHTML = headHtml; }); }
            keepFocus(tbodyEl, () => { changed = panes.patchRows(tbodyEl, items, ui.rows); });
            if (containers) containers.syncHead(theadRowEl);
            if (changed) { applyRoving(); panes.patchLoads(tbodyEl); }
            tableEl.hidden = !items.length;
            if (emptyHtml !== ui.empty) { ui.empty = emptyHtml; keepFocus(emptyEl, () => { emptyEl.innerHTML = emptyHtml; }); }
            emptyEl.hidden = !emptyHtml;
            settleMoreFocus(false);
            if (ui.pendingFocus) { rowEl(ui.pendingFocus)?.focus({ preventScroll: false }); ui.pendingFocus = ''; }
        }

        function paintStacks(snap) {
            const html = views.gate(snap) || stacks.list(snap);
            if (html !== ui.list) { ui.list = html; keepFocus(stackListEl, () => { stackListEl.innerHTML = html; }); applyStackRoving(); }
            stacks.patch(stackListEl);
            settleMoreFocus(true);
        }

        // The pane of the open stack: header and tabs repaint when their markup changes; the panels (and the editors in them)
        // are built once per opened stack and only shown or hidden afterwards.
        function paintStackPane(snap) {
            const stack = state.stack, project = state.project, covered = !!state.detail || !PANE_SECTIONS.includes(ui.section) || newStack.isOpen(), show = !!stack && !covered;
            paneEl.hidden = !(stack || project) || covered;
            if (!project) panes.project(shellEl, null, false);
            if (project) { paintProjectPane(snap, !covered && state.visible); return; }
            if (!stack) {
                if (ui.shellKey) { workbench.close(); ui.shellKey = ''; shellEl.replaceChildren(); topEl.replaceChildren(); ui.top = ui.overview = ''; }
                panes.stack(shellEl, null, false, false);
                return;
            }
            if (ui.shellKey && ui.shellKey !== stack.key) { workbench.close(); ui.shellKey = ''; shellEl.replaceChildren(); ui.top = ui.overview = ''; }
            // A delayed reply may move focus from the loading header only while the user is still there.
            if (ui.focusStack === 'loading' && !topEl.contains(document.activeElement)) ui.focusStack = '';
            if (stack.status !== 'ok') {
                panes.stack(shellEl, stack, false, false);
                if (ui.shellKey) { workbench.close(); ui.shellKey = ''; shellEl.replaceChildren(); ui.overview = ''; }
                const problem = stacks.problem(snap);
                if (problem !== ui.top) {
                    ui.top = problem;
                    keepFocus(topEl, () => { topEl.innerHTML = problem; });
                    if (show && ui.focusStack) topEl.querySelector('[data-action="close-stack"]')?.focus();
                }
                ui.focusStack = show && ui.focusStack && stack.status === 'loading' ? 'loading' : '';
                return;
            }
            if (ui.shellKey !== stack.key) {
                shellEl.innerHTML = stacks.shell(stack);
                workbench.open(shellEl, stack);
                ui.shellKey = stack.key;
                ui.overview = '';
            }
            workbench.sync();
            const headHtml = stacks.head(snap);
            if (headHtml !== ui.top) { ui.top = headHtml; keepFocus(topEl, () => { topEl.innerHTML = headHtml; }); }
            const overviewEl = shellEl.querySelector('[data-stack-overview]'), overviewHtml = stacks.overview(snap);
            if (overviewEl && overviewHtml !== ui.overview) { ui.overview = overviewHtml; keepFocus(overviewEl, () => { overviewEl.innerHTML = overviewHtml; }); panes.patchLoads(overviewEl); }
            if (overviewEl) stacks.patch(overviewEl);
            for (const panel of shellEl.querySelectorAll('[data-panel]')) panel.hidden = panel.dataset.panel !== stack.tab;
            if (show) workbench.showTab(stack.tab);
            panes.stack(shellEl, stack, show && state.visible, ui.focusStack && stack.tab === 'terminal');
            if (show && ui.mark && ui.mark.key === stack.key) {
                workbench.showTab('compose');
                workbench.markLine(ui.mark.line, ui.mark.message);
                ui.mark = null;
            }
            if (show && ui.focusStack) { topEl.querySelector('[role="tab"][tabindex="0"]')?.focus(); ui.focusStack = ''; }
        }

        // The pane of an external compose project: header and tabs, the overview (its containers) and the logs.
        function paintProjectPane(snap, shown) {
            const project = state.project;
            if (ui.shellKey !== project.key) {
                if (ui.shellKey && !ui.shellKey.startsWith('x:')) workbench.close();
                panes.stack(shellEl, null, false, false);
                shellEl.innerHTML = stacks.projectShell(project);
                ui.shellKey = project.key;
                ui.top = ui.overview = '';
            }
            const headHtml = stacks.projectHead(snap);
            if (headHtml !== ui.top) { ui.top = headHtml; keepFocus(topEl, () => { topEl.innerHTML = headHtml; }); }
            const overviewEl = shellEl.querySelector('[data-project-overview]'), overviewHtml = stacks.projectOverview(snap);
            if (overviewEl && overviewHtml !== ui.overview) { ui.overview = overviewHtml; keepFocus(overviewEl, () => { overviewEl.innerHTML = overviewHtml; }); panes.patchLoads(overviewEl); }
            for (const panel of shellEl.querySelectorAll('[data-panel]')) panel.hidden = panel.dataset.panel !== project.tab;
            panes.project(shellEl, project, shown);
            if (shown && ui.focusStack) { topEl.querySelector('[role="tab"][tabindex="0"]')?.focus(); ui.focusStack = ''; }
        }

        // The rail is rebuilt when its structure changes (hosts, scope, section, health); when only the numbers changed they are written
        // into their slots, so the buttons (and the focus on one) stay.
        function paintRail(snap) {
            const parts = views.railParts(snap);
            if (parts.html !== ui.rail) { ui.rail = parts.html; ui.railCounts = []; keepFocus(railEl, () => { railEl.innerHTML = parts.html; }); }
            if (parts.counts.length === ui.railCounts.length && parts.counts.every((text, index) => text === ui.railCounts[index])) return;
            const slots = railEl.querySelectorAll('[data-rail-count]');
            parts.counts.forEach((text, index) => { if (slots[index] && ui.railCounts[index] !== text) slots[index].textContent = text; });
            ui.railCounts = parts.counts;
        }

        function paintGauges(snap) {
            // The overview shows the same figures larger.
            const html = ui.section === 'overview' ? '' : views.railGauges(snap);
            if (html !== ui.gauges) { ui.gauges = html; keepFocus(gaugesEl, () => { gaugesEl.innerHTML = html; }); }
        }

        // Tells the stream which containers are on screen (the load cells of the table and of the open pane), once per frame.
        function scheduleLive() {
            if (disposed || liveFrame) return;
            liveFrame = requestAnimationFrame(() => {
                liveFrame = 0;
                if (disposed) return;
                const current = sections[ui.section], mount = sectionEls.get(ui.section);
                store.setLiveStats(mergeLoads(containers ? containers.loads() : null, panes.visibleLoads([{ root: tbodyEl, viewport: scrollEl }, { root: shellEl, viewport: paneEl }]), current && current.loads && mount && !mount.hidden ? current.loads(mount) : null));
            });
        }

        function paintOps(snap) {
            const html = ops.html(snap);
            if (html !== ui.ops) {
                const keep = new Map([...opsEl.querySelectorAll('[data-op-output]')].map(el => [el.dataset.opOutput, { top: el.scrollTop, bottom: el.scrollHeight - el.scrollTop - el.clientHeight < 24 }]));
                ui.ops = html;
                keepFocus(opsEl, () => { opsEl.innerHTML = html; });
                for (const el of opsEl.querySelectorAll('[data-op-output]')) {
                    const kept = keep.get(el.dataset.opOutput);
                    el.scrollTop = !kept || kept.bottom ? el.scrollHeight : kept.top;
                }
            }
            // No operation at all: no bar. As soon as one exists the bar is there in full height.
            opsEl.hidden = !ops.hasEntries();
            root.dataset.opsOpen = String(ops.isOpen());
            if (store.activeOps().length) ops.startTicker(opsEl);
        }

        function paint() {
            frame = 0;
            if (disposed) return;
            const snap = snapshot(), creating = newStack.isOpen(), view = ui.section;
            ui.layout = Groups.layout(snap);
            root.dataset.readonly = String(!snap.canMutate);
            root.dataset.multi = String(snap.multi);
            root.dataset.disabled = String(state.disabled);
            root.dataset.section = ui.section;
            root.dataset.creating = String(creating);
            paintRail(snap);
            paintGauges(snap);
            paintToolbar(snap);
            const narrowHtml = shell.narrowBar(snap);
            if (narrowHtml !== ui.narrow) { ui.narrow = narrowHtml; ui.barAt = ''; keepFocus(narrowEl, () => { narrowEl.innerHTML = narrowHtml; }); }
            // The section bar scrolls the active section into view (once per section, when the bar is on screen).
            if (ui.barAt !== view) {
                const bar = narrowEl.querySelector('.dm-sectionbar'), current = bar && bar.querySelector('[aria-current="page"]');
                if (bar && current && ui.narrowShown) { ui.barAt = view; bar.scrollLeft = Math.max(0, current.offsetLeft - (bar.clientWidth - current.offsetWidth) / 2); }
            }
            const bannerHtml = state.disabled ? '' : views.banners(snap);
            if (bannerHtml !== ui.banners) { ui.banners = bannerHtml; keepFocus(bannersEl, () => { bannersEl.innerHTML = bannerHtml; }); }
            scrollEl.hidden = view !== 'containers' || creating;
            stackScrollEl.hidden = view !== 'stacks' || creating;
            for (const [name, el] of sectionEls) el.hidden = name !== view || creating;
            if (view === 'stacks') paintStacks(snap); else if (view === 'containers') paintContainers(snap); else paintSection(snap);
            paintDrawer(snap);
            root.dataset.drawerState = state.detail && !creating ? 'open' : 'closed';
            root.dataset.stackpane = String(!!(state.stack || state.project) && !state.detail && PANE_SECTIONS.includes(ui.section) && !creating);
            paintStackPane(snap);
            paintOps(snap);
            scheduleLive();
            const menuSig = ui.section + '|' + ui.filter + '|' + snap.canEditHosts + '|' + snap.canMutate;
            if (menuSig !== ui.menus) { ui.menus = menuSig; syncMenus(); }
        }
        // A section object paints into its mount: the markup only when it changed (the focus stays), the numbers in place.
        function paintSection(snap) {
            const section = sections[ui.section], el = sectionEls.get(ui.section);
            if (!section || !el) return;
            const html = section.html(snap);
            if (html !== ui.sectionHtml[ui.section]) { ui.sectionHtml[ui.section] = html; keepFocus(el, () => { el.innerHTML = html; }); }
            if (section.patch) section.patch(el, snap);
        }
        function schedulePaint() {
            if (disposed || frame) return;
            frame = requestAnimationFrame(paint);
        }

        function syncMenus() {
            ctx.setWindowMenus?.(id, shell.windowMenus({
                section: ui.section, filter: ui.filter, canMutate: store.canMutate(), canEditHosts: store.canEditHosts(),
                go: { refresh: () => void store.refresh({ force: true }), newStack: () => void openNewStack(), palette: openPalette, hosts: () => dialogs.openHosts(), cleanup: () => dialogs.openCleanup(), addHost: () => dialogs.openHostForm(null), section: name => void setSection(name), filter: setFilter }
            }));
        }

        // ---- sections, hosts, filters ----------------------------------------------------------------------------

        function setFilter(name) {
            if (!model.STATE_FILTERS.includes(name)) return;
            ui.filter = name;
            savePrefsSoon();
            schedulePaint();
        }
        function setSection(name) {
            if (!sm.SECTIONS.includes(name) || name === ui.section) return;
            if (state.detail) store.closeDetail();
            ui.section = name;
            store.setSection(name);
            savePrefsSoon();
            schedulePaint();
        }
        function setQuery(query) { ui.query = String(query || ''); searchEl.value = ui.query; schedulePaint(); }
        async function pickHost(hostId) {
            if (state.detail && hostId !== 'all' && state.detail.hostId !== hostId) store.closeDetail();
            if (state.stack && hostId !== 'all' && state.stack.hostId !== hostId) { if (!await leaveStack()) return; store.closeStack(); }
            if (state.project && hostId !== 'all' && state.project.hostId !== hostId) store.closeProject();
            store.setScope(hostId);
            savePrefsSoon();
            schedulePaint();
        }
        function toggleGroup(key) {
            if (key.startsWith('i:')) {
                // Whether the group is open now is what the page shows (while a search is active the row budget decides).
                const shown = root.querySelector('[data-group-key="' + CSS.escape(key) + '"]'), openNow = !!shown && shown.getAttribute('aria-expanded') === 'true';
                Groups.toggle(ui.grp, isNarrowed(), key, openNow);
                schedulePaint();
                // The drawer of one of its containers would stay open on a row that is no longer on the page: closing the group closes it.
                if (openNow && state.detail && Groups.holds(ui.layout, key, state.detail.key)) closeDetail();
                return;
            }
            if (ui.collapsed.has(key)) ui.collapsed.delete(key); else ui.collapsed.add(key);
            savePrefsSoon();
            schedulePaint();
        }
        // "Show 200 more": the section or group shows 200 entries more. When nothing is left hidden the button goes away; the focus then
        // moves to the entry before it (settleMoreFocus), never to the page.
        function showMore(key) {
            const inStacks = ui.section === 'stacks', button = (inStacks ? stackListEl : tbodyEl).querySelector('[data-action="show-more"][data-more-key="' + CSS.escape(key) + '"]');
            const before = inStacks ? button?.closest('li')?.previousElementSibling?.querySelector('[data-snav]') : button?.closest('tr')?.previousElementSibling;
            ui.moreFocus = before ? (inStacks ? { stacks: true, nav: before.dataset.snav } : { stacks: false, nav: before.dataset.navKey }) : null;
            Groups.showMore(ui.grp, key);
            schedulePaint();
        }
        function settleMoreFocus(inStacks) {
            const pending = ui.moreFocus;
            if (!pending || pending.stacks !== inStacks) return;
            ui.moreFocus = null;
            if (document.activeElement && document.activeElement !== document.body && root.contains(document.activeElement)) return;
            (inStacks ? stackListEl.querySelector('[data-snav="' + CSS.escape(pending.nav) + '"]') : rowEl(pending.nav))?.focus({ preventScroll: true });
        }
        function openDetail(key, tab, focus) {
            const row = findRow(key);
            if (!row) return;
            ui.opener = key;
            ui.focusDrawer = !!focus;
            // The drawer opens next to a row that is on the page: open the image group that holds it (the open drawer pins the row itself).
            Groups.reveal(ui.grp, isNarrowed(), ui.layout, key);
            store.openDetail(row, tab);
        }
        // A launch can precede both visibility and the first host list. Join the store's
        // in-flight list read and never resolve a container from cached or partial IDs.
        async function followTarget() {
            const target = pendingTarget;
            if (!target || target.started || disposed || !state.visible) return;
            if (state.disabled || state.hostsFailed) { pendingTarget = null; return; }
            if (!state.hostsLoaded) return;
            target.started = true;
            if (!state.hosts.some(host => host.id === 'local')) {
                pendingTarget = null;
                toast(t('error_host_not_found'), 'error');
                return;
            }
            palette.close();
            ops.setOpen(false);
            store.closeDetail();
            setQuery('');
            setFilter('all');
            await pickHost('local');
            if (disposed || pendingTarget !== target || state.scope !== 'local') return;
            setSection('containers');
            const loaded = await store.loadContainers('local');
            if (disposed || pendingTarget !== target) return;
            pendingTarget = null;
            if (!loaded || !target.id || state.scope !== 'local' || ui.section !== 'containers') return;
            const key = 'local/' + target.id;
            if (!findRow(key)) { toast(t('error_container_not_found'), 'error'); return; }
            // The previous paint may still describe a different section, host or filter.
            ui.layout = Groups.layout(snapshot());
            const at = Groups.locate(ui.layout, key);
            if (at) ui.collapsed.delete(at.section);
            ui.activeKey = ui.pendingFocus = key;
            openDetail(key, 'overview', true);
        }
        // Where the focus goes when the drawer closes: the row it was opened from; when that row is not on the page (its group is closed,
        // or it sits behind "show more") its group row or the show-more control; else the search box.
        function closeTarget(key) {
            const inStacks = ui.section === 'stacks', quote = value => CSS.escape(value);
            // A section with its own cells (the overview grid) keeps the focus on the cell the drawer was opened from.
            const cell = !inStacks && ui.section !== 'containers' ? sectionEls.get(ui.section)?.querySelector('[data-focus-id="cell:' + quote(key) + '"]') : null;
            if (cell) return cell;
            const row = inStacks ? stackListEl.querySelector('[data-action="open-container"][data-row-key="' + quote(key) + '"]') : rowEl(key);
            if (row) return row;
            const at = Groups.locate(ui.layout, key);
            if (!at) return searchEl;
            const group = at.group ? (inStacks ? stackListEl.querySelector('[data-group-key="' + quote(at.group) + '"]') : rowEl('g:' + at.group)) : null;
            return group || (inStacks ? stackListEl.querySelector('[data-more-key="' + quote(at.section) + '"]') : rowEl('more:' + at.section)) || searchEl;
        }
        function closeDetail() {
            if (!state.detail) return;
            const key = ui.opener || state.detail.key;
            store.closeDetail();
            requestAnimationFrame(() => { if (!disposed) closeTarget(key).focus(); });
        }

        // ---- containers ------------------------------------------------------------------------------------------

        function reportFailure(label, name, error) {
            toast(t('action_failed', { action: label, name, message: views.errorText(error) }), 'error');
            announce(t('action_failed', { action: label, name, message: views.errorText(error) }));
        }

        // Stop, restart, pause and kill are never confirmed by the server; the client asks first for a protected container.
        async function performAction(key, action) {
            const row = findRow(key);
            if (!row || !store.canMutate()) return;
            const name = model.containerName(row.c), cid = model.containerId(row.c), label = views.actionLabel(action);
            if (model.needsProtectedConfirm(row.c, action) && (!await dialogs.confirmProtectedAction(row, action) || disposed)) return;
            const result = await store.act(row.hostId, cid, action);
            if (disposed) return;
            if (result.ok) { toast(t('action_done', { action: label, name }), 'success'); announce(t('action_done', { action: label, name })); } else if (result.error.code !== 'aborted' && result.error.code !== 'busy') reportFailure(label, name, result.error);
        }

        // A protected container is removed with two requests: the first answers 409 container_protected_confirmation_required
        // with the owner and a message, the repeat carries ?confirm=protected. When the client already knows the container is
        // protected, the remove dialog says so and the first request carries the confirmation.
        async function removeRow(key) {
            const row = findRow(key);
            if (!row || !store.canMutate()) return;
            const name = model.containerName(row.c), cid = model.containerId(row.c);
            if (!await dialogs.confirmRemove(row) || disposed) return;
            const rows = [...tbodyEl.querySelectorAll('.dm-row')], at = rows.findIndex(el => el.dataset.rowKey === key);
            const sibling = rows[at + 1] || rows[at - 1], neighbour = sibling ? sibling.dataset.rowKey : '';
            const running = ['running', 'paused', 'restarting'].includes(String(row.c.state).toLowerCase());
            let result = await store.remove(row.hostId, cid, { force: running, confirmProtected: model.isProtected(row.c) });
            if (disposed) return;
            if (!result.ok && result.error.code === 'container_protected_confirmation_required') {
                if (!await dialogs.confirmProtectedAction(row, 'remove', result.error) || disposed) return;
                result = await store.remove(row.hostId, cid, { force: running, confirmProtected: true });
                if (disposed) return;
            }
            const label = views.actionLabel('remove');
            if (result.ok) {
                if (state.detail && state.detail.key === key) store.closeDetail();
                const done = t('action_done', { action: label, name });
                ui.pendingFocus = neighbour;
                toast(done, 'success');
                announce(done);
                schedulePaint();
            } else if (result.error.code !== 'aborted' && result.error.code !== 'busy') reportFailure(label, name, result.error);
        }

        async function retryHost(hostId) {
            const hostRecord = state.hosts.find(item => item.id === hostId);
            if (!hostRecord) return;
            try { await store.testHost(hostId); } catch (error) { /* the banner shows the reason after the reload */ }
            await store.reloadContainers(hostId);
            if (ui.section === 'stacks') await store.loadStacks(hostId, true);
        }

        async function copyText(text) {
            try {
                if (!navigator.clipboard || !navigator.clipboard.writeText) throw new Error('no clipboard');
                await navigator.clipboard.writeText(text);
                toast(t('copied'), 'success');
            } catch (error) { toast(t('copy_failed'), 'error'); }
        }

        function showRowMenu(key, x, y) {
            const row = findRow(key);
            if (!row || typeof ctx.showContextMenu !== 'function') return;
            ctx.showContextMenu(x, y, shell.rowMenu(row, { canMutate: store.canMutate(), open: tab => openDetail(key, tab, true), act: action => void performAction(key, action), remove: () => void removeRow(key), copyId: () => void copyText(model.containerId(row.c)) }));
        }

        // ---- stacks ----------------------------------------------------------------------------------------------

        // {hostId, name, hostName, dir, status} of a stack from the open pane or the list, or null.
        function stackRef(key) {
            if (!key) return null;
            const open = state.stack && state.stack.key === key ? state.stack.detail : null;
            const listed = sm.stackRows(state.hosts, state.stacks, 'all').find(row => row.key === key);
            const found = open || (listed && listed.stack);
            if (!found) return null;
            const ids = splitKey(key);
            return { hostId: ids.hostId, name: ids.name, hostName: hostOf(ids.hostId).name, dir: found.dir || '', status: found.status };
        }

        function savingStack() {
            if (!workbench.isSaving() && !newStack.isBusy()) return false;
            toast(t('editor_saving'), 'info');
            return true;
        }
        async function leaveStack() {
            if (savingStack()) return false;
            if (!state.stack || !workbench.anyDirty()) return true;
            return dialogs.confirm({ title: t('discard_title'), message: t('discard_body', { name: state.stack.name }), confirmLabel: t('discard_confirm'), danger: true });
        }
        async function openStack(key, tab, focus) {
            const ref = splitKey(key);
            if (state.stack && state.stack.key !== key && !await leaveStack()) return;
            if (disposed) return;
            if (newStack.isOpen() && !await closeNewStack()) return;
            if (state.detail) store.closeDetail();
            ui.stackOpener = key;
            ui.focusStack = focus ? 'open' : '';
            store.openStack(ref.hostId, ref.name, tab);
            schedulePaint();
        }
        // An external compose project opens a pane of its own. It replaces the open stack, so unsaved drafts are left only when the admin agrees.
        async function openProject(hostId, name, focus) {
            if (state.stack && !await leaveStack()) return;
            if (disposed) return;
            if (newStack.isOpen() && !await closeNewStack()) return;
            if (state.detail) store.closeDetail();
            ui.stackOpener = 'x:' + hostId + '/' + name;
            ui.focusStack = focus ? 'open' : '';
            store.openProject(hostId, name);
            schedulePaint();
        }
        function closeProjectPane() {
            if (!state.project) return;
            const key = ui.stackOpener || state.project.key;
            store.closeProject();
            requestAnimationFrame(() => { if (!disposed) (stackListEl.querySelector('[data-snav="' + CSS.escape(key) + '"]') || searchEl).focus(); });
        }
        async function closeStackPane() {
            if (!state.stack || !await leaveStack() || disposed) return;
            const key = ui.stackOpener || state.stack.key;
            store.closeStack();
            requestAnimationFrame(() => { if (!disposed) (stackListEl.querySelector('[data-snav="' + CSS.escape(key) + '"]') || searchEl).focus(); });
        }

        // action: deploy | update | restart | stop | pull | down | down_volumes | delete. Destructive ones ask first; deploy and
        // update save the open stack's unsaved edits before they run.
        async function stackOp(key, action) {
            const ref = stackRef(key);
            if (!ref || !store.canMutate()) return;
            if (action === 'delete') {
                const choice = await dialogs.confirmDelete(ref);
                if (choice && !disposed) await ops.remove(ref.hostId, ref.name, choice.volumes);
            } else if (action === 'down_volumes') {
                if (await dialogs.confirmDownVolumes(ref) && !disposed) await ops.run(ref.hostId, ref.name, 'down', { volumes: true });
            } else if (action === 'down') {
                if (await dialogs.confirm({ title: t('down_title', { name: ref.name }), message: t('down_body', { name: ref.name, host: ref.hostName }), confirmLabel: t('action_down'), danger: true }) && !disposed) await ops.run(ref.hostId, ref.name, 'down');
            } else {
                if ((action === 'deploy' || action === 'update') && state.stack && state.stack.key === key && (workbench.isSaving() || workbench.anyDirty()) && !await workbench.save(['compose', 'env'], false)) return;
                await ops.run(ref.hostId, ref.name, sm.OP_FOR_ACTION[action] || action);
            }
            schedulePaint();
        }

        function showStackMenu(key, x, y) {
            const ref = stackRef(key);
            if (!ref || typeof ctx.showContextMenu !== 'function') return;
            ctx.showContextMenu(x, y, shell.stackMenu(ref, { canMutate: store.canMutate(), open: tab => void openStack(key, tab, true), op: action => void stackOp(key, action) }));
        }

        async function projectAction(hostId, project, action) {
            try {
                await store.projectAction(hostId, project, action);
                toast(t('action_done', { action: t('action_' + action), name: project }), 'success');
            } catch (error) {
                reportFailure(t('action_' + action), project, error.dm);
            }
        }

        // ---- new stack, palette, drop ----------------------------------------------------------------------------

        async function openNewStack(options) {
            if (!store.canMutate()) { toast(t('readonly_chip'), 'error'); return; }
            if (newStack.isOpen()) { newStack.open(options); return; }
            if (state.detail) store.closeDetail();
            if (ui.section !== 'stacks') setSection('stacks');
            const scoped = state.scope !== 'all';
            newStack.open(Object.assign({ lockHost: scoped, hostId: scoped ? state.scope : undefined }, options));
            schedulePaint();
        }
        async function closeNewStack() {
            if (!newStack.isOpen()) return true;
            if (savingStack()) return false;
            if (newStack.isDirty() && !await dialogs.confirm({ title: t('discard_title'), message: t('discard_new_body'), confirmLabel: t('discard_confirm'), danger: true })) return false;
            newStack.close();
            schedulePaint();
            requestAnimationFrame(() => { if (!disposed) newStackBtn.focus(); });
            return true;
        }

        function openPalette() {
            if (disposed || dialogs.isOpen() || palette.isOpen()) return;
            palette.open(() => {
                const hostStates = {};
                for (const item of state.hosts) hostStates[item.id] = sm.hostStacksState(state.stacks[item.id]);
                return sm.paletteItems({
                    hosts: state.hosts, stackRows: sm.stackRows(state.hosts, state.stacks, state.scope), multi: state.scope === 'all' && state.hosts.length > 1, hostStates, scope: state.scope,
                    canMutate: store.canMutate(), label: (action, params) => t('palette_' + action, params),
                    logs: true, canTerminal: store.canMutate(), containers: model.buildRows(state.hosts, state.byHost, state.scope),
                    sections: sm.SECTIONS, sectionLabel: name => t('nav_' + name)
                });
            }, runCommand);
        }
        function runCommand(item) {
            switch (item.action) {
                case 'open': setSection('stacks'); void openStack(item.stackKey, 'overview', true); break;
                case 'logs': setSection('stacks'); void openStack(item.stackKey, 'logs', true); break;
                case 'logs_container': openDetail(item.rowKey, 'logs', true); break;
                case 'terminal': openDetail(item.rowKey, 'terminal', true); break;
                case 'deploy': case 'update': case 'restart': case 'stop': void stackOp(item.stackKey, item.action); break;
                case 'new_stack': void openNewStack({ hostId: item.hostId, lockHost: false }); break;
                case 'prepare': void ops.prepare(item.hostId); break;
                case 'switch_host': case 'switch_all': void pickHost(item.hostId); break;
                case 'refresh': void store.refresh({ force: true }); break;
                case 'goto': setSection(item.section); break;
                default: break;
            }
        }

        // Files dragged from the computer onto the window become the compose file and the .env of a new stack.
        shell.wireDrop({ root, signal, canDrop: () => store.canMutate(), onFiles: async files => {
            if (!newStack.isOpen()) await openNewStack();
            if (newStack.isOpen() && !disposed) await newStack.acceptFiles(files);
        } });

        // ---- events ----------------------------------------------------------------------------------------------

        function onAction(el, event) {
            const key = el.dataset.rowKey || '';
            switch (el.dataset.action) {
                case 'pick-host': void pickHost(el.dataset.hostId); break;
                case 'pick-section': setSection(el.dataset.section); break;
                case 'manage-hosts': dialogs.openHosts(); break;
                case 'cleanup': dialogs.openCleanup(); break;
                case 'refresh': void store.refresh({ force: true }); if (containers) containers.refreshFrozen(); break;
                case 'toggle-group': toggleGroup(el.dataset.groupKey); break;
                case 'show-more': showMore(el.dataset.moreKey); break;
                case 'act': void performAction(key, el.dataset.act); break;
                case 'remove': void removeRow(key); break;
                case 'logs': openDetail(key, 'logs', true); break;
                // The desktop closes its context menu on every click it sees, so the click that opens one must not reach it.
                case 'more': { event.stopPropagation(); const rect = el.getBoundingClientRect(); showRowMenu(key, rect.left, rect.bottom + 4); break; }
                case 'close-detail': closeDetail(); break;
                case 'tab': store.setDetailTab(el.dataset.tab); break;
                case 'copy-inspect': if (state.detail && state.detail.inspect.status === 'ok') void copyText(JSON.stringify(state.detail.inspect.data, null, 2)); break;
                case 'retry-host': void retryHost(el.dataset.hostId); break;
                case 'toggle-banners': views.bannerUi.open = !views.bannerUi.open; schedulePaint(); break;
                case 'toggle-banner-details': { const set = views.bannerUi.details; if (set.has(el.dataset.hostId)) set.delete(el.dataset.hostId); else set.add(el.dataset.hostId); schedulePaint(); break; }
                case 'edit-host': editHost(el.dataset.hostId); break;
                case 'clear-filters': ui.query = ''; searchEl.value = ''; ui.filter = 'all'; savePrefsSoon(); schedulePaint(); break;
                case 'open-settings': window.open('/config#docker', '_blank', 'noopener'); break;
                case 'new-stack': void openNewStack(); break;
                case 'palette': openPalette(); break;
                case 'open-stack': void openStack(el.dataset.stackKey, 'overview', event.detail === 0); break;
                case 'open-container': openDetail(key, 'overview', event.detail === 0); break;
                case 'show-project': store.closeProject(); ui.query = el.dataset.project; searchEl.value = ui.query; setSection('containers'); break;
                case 'open-project': void openProject(el.dataset.hostId, el.dataset.project, event.detail === 0); break;
                case 'close-project': closeProjectPane(); break;
                case 'project-tab': store.setProjectTab(el.dataset.tab); break;
                case 'refresh-df': void store.loadDf(el.dataset.hostId, { refresh: true }); break;
                case 'project-action': void projectAction(el.dataset.hostId, el.dataset.project, el.dataset.act); break;
                case 'prepare-host': void ops.prepare(el.dataset.hostId); break;
                case 'stack-op': void stackOp(el.dataset.stackKey, el.dataset.op); break;
                case 'stack-more': { event.stopPropagation(); const rect = el.getBoundingClientRect(); showStackMenu(el.dataset.stackKey, rect.left, rect.bottom + 4); break; }
                case 'close-stack': void closeStackPane(); break;
                case 'stack-tab': store.setStackTab(el.dataset.tab); break;
                case 'retry-stack': void store.loadStack(); break;
                case 'save-file': void workbench.save([el.dataset.file], false); break;
                case 'save-deploy': void workbench.save(['compose', 'env'], true); break;
                case 'open-service-container': {
                    const row = model.buildRows(state.hosts, state.byHost, 'all').find(r => r.hostId === (state.stack && state.stack.hostId) && r.c.id === el.dataset.containerId);
                    if (row) openDetail(row.key, 'overview', true);
                    break;
                }
                case 'ops-toggle': ops.setOpen(!ops.isOpen()); schedulePaint(); break;
                case 'op-output': ops.toggleOutput(el.dataset.opId); schedulePaint(); break;
                case 'op-dismiss': ops.dismiss(el.dataset.opId); schedulePaint(); break;
                case 'ops-dismiss-done': ops.dismissFinished(); schedulePaint(); break;
                case 'op-goto-line': {
                    const entry = state.ops.find(item => item.id === el.dataset.opId);
                    if (entry) void showErrorLine(entry);
                    break;
                }
                // Everything else belongs to the active section, then to the helpers of the container table and drawer.
                default: {
                    const current = sections[ui.section];
                    if (!(current && current.action && current.action(el.dataset.action, el, event)) && containers && containers.action) containers.action(el.dataset.action, el, event);
                    break;
                }
            }
        }
        function editHost(hostId) { const target = state.hosts.find(item => item.id === hostId); if (target) dialogs.openHostForm(target); }

        // A failed operation names a line of the compose file: reopen the stack on the Compose tab with that line marked. That
        // replaces the open stack, so another stack with unsaved drafts is left only when the admin agrees.
        async function showErrorLine(entry) {
            const op = entry.op;
            if (!op.stack || !(op.error_line > 0)) return;
            const key = op.host_id + '/' + op.stack;
            if (state.stack && state.stack.key !== key && !await leaveStack()) return;
            if (disposed) return;
            setSection('stacks');
            ui.mark = { key, line: op.error_line, message: op.error };
            ui.focusStack = '';
            store.openStack(op.host_id, op.stack, 'compose');
            schedulePaint();
        }
        const unsubscribeDone = store.onOperationDone(entry => {
            ops.done(entry);
            // Never jump on its own while a stack holds unsaved drafts: the error toast and the "Show line" button of the drawer stay.
            if (entry.op.state === 'failed' && entry.op.error_line > 0 && entry.op.kind !== 'delete' && !workbench.anyDirty()) void showErrorLine(entry);
            schedulePaint();
        });

        root.addEventListener('click', event => {
            const el = event.target.closest('[data-action]');
            if (el && root.contains(el)) { onAction(el, event); return; }
            const filter = event.target.closest('[data-filter]');
            if (filter) { setFilter(filter.dataset.filter); return; }
            const rowNode = event.target.closest('.dm-row');
            if (rowNode && !event.target.closest('button, a, input, select, summary')) openDetail(rowNode.dataset.rowKey, undefined, false);
            // A stack card opens as a whole (its buttons and port links keep their own clicks).
            const card = event.target.closest('.dm-scard');
            if (card && !event.target.closest('button, a, input, select, summary')) void openStack(card.dataset.stackKey, 'overview', false);
        }, { signal });
        searchEl.addEventListener('input', () => { ui.query = searchEl.value; schedulePaint(); }, { signal });
        tbodyEl.addEventListener('focusin', event => {
            const nav = event.target.closest('[data-nav-key]');
            if (nav && nav.dataset.navKey !== ui.activeKey) { ui.activeKey = nav.dataset.navKey; applyRoving(); }
        }, { signal });
        stackListEl.addEventListener('focusin', event => {
            const nav = event.target.closest('[data-snav]');
            if (nav && nav.dataset.snav !== ui.stackNav) { ui.stackNav = nav.dataset.snav; applyStackRoving(); }
            // Keep the name visible when a stack card is taller than the list.
            if (nav?.matches(':focus-visible') && nav.offsetHeight > stackScrollEl.clientHeight) nav.scrollIntoView({ block: 'start', inline: 'nearest' });
        }, { signal });

        shell.wireKeys({
            signal, scrollEl, tbodyEl, stackListEl, railEl, drawerEl, topEl,
            go: { toggleGroup, toggleSelect: (key, shift) => !!containers && containers.toggleSelect(key, shift), openDetail, showMore, removeRow: key => void removeRow(key), rowMenu: showRowMenu, stackMenu: showStackMenu, pickHost: hostId => void pickHost(hostId), detailTab: tab => store.setDetailTab(tab), stackTab: tab => (state.project ? store.setProjectTab(tab) : store.setStackTab(tab)) }
        });
        root.addEventListener('change', event => { const select = event.target.closest('[data-host-select]'); if (select) void pickHost(select.value); }, { signal });

        // Ctrl/Cmd+K belongs to the app while the focus is inside it: the desktop's Spotlight listens on the document, so the
        // event is stopped here. Escape closes the innermost thing: the drawer of operations, the new-stack view, a pane.
        root.addEventListener('keydown', event => {
            if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k') {
                event.preventDefault();
                event.stopPropagation();
                openPalette();
                return;
            }
            // A section (or the container helpers) may take its own keys while the focus is inside it.
            const current = sections[ui.section], mount = sectionEls.get(ui.section);
            if (current && current.key && mount && !mount.hidden && mount.contains(event.target) && current.key(event)) return;
            if (containers && containers.key && containers.key(event)) return;
            const inEditor = !!event.target.closest?.('.dm-ed-surface');
            if (event.key === 'Escape' && !dialogs.isOpen()) {
                if (ops.isOpen() && opsEl.contains(event.target)) { event.preventDefault(); event.stopPropagation(); ops.setOpen(false); schedulePaint(); requestAnimationFrame(() => opsEl.querySelector('[data-action="ops-toggle"]')?.focus()); return; }
                if (newStack.isOpen() && newstackEl.contains(event.target) && !inEditor) { event.preventDefault(); event.stopPropagation(); void closeNewStack(); return; }
                if (event.target === searchEl && searchEl.value) { event.preventDefault(); searchEl.value = ''; ui.query = ''; schedulePaint(); return; }
                if (state.detail && (drawerEl.contains(event.target) || scrollEl.contains(event.target) || stackListEl.contains(event.target))) { event.preventDefault(); event.stopPropagation(); closeDetail(); return; }
                if ((state.stack || state.project) && !paneEl.hidden && paneEl.contains(event.target) && !inEditor && !isTextField(event.target)) { event.preventDefault(); event.stopPropagation(); if (state.project) closeProjectPane(); else void closeStackPane(); }
                return;
            }
            if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey && !isTextField(event.target) && !dialogs.isOpen()) { event.preventDefault(); searchEl.focus(); }
        }, { signal });

        shell.wireContext(ctx, root, { rowMenu: showRowMenu, stackMenu: showStackMenu });

        // ---- sections --------------------------------------------------------------------------------------------

        // What a section object gets in create(deps): the translators, the helpers, the store and its state, the shared tooltip and the actions
        // of the app (open a drawer or a stack, switch section, host or filter, containers and stacks actions, cleanup, hosts). pref/setPref keep
        // small values (a view mode, a sort) in the saved window state.
        const sectionDeps = {
            t, dt, esc, lang, uid, model, stackModel: sm, views, charts, insight, topology, groups: Groups, store, state, tip, toast, announce, root, findRow, hostOf,
            canMutate: () => store.canMutate(), canEditHosts: () => store.canEditHosts(), repaint: schedulePaint,
            setSection, setFilter, setQuery, pickHost, openDetail, openStack, openProject, confirm: o => dialogs.confirm(o), performAction, removeRow, stackOp, copyText, openNewStack, retryHost, editHost,
            openHosts: () => dialogs.openHosts(), prepareHost: hostId => ops.prepare(hostId), openCleanup: options => dialogs.openCleanup(options),
            pref: (key, fallback) => (Object.prototype.hasOwnProperty.call(ui.extra, key) ? ui.extra[key] : fallback),
            setPref: (key, value) => { ui.extra[key] = value; savePrefsSoon(); }
        };
        if (Containers) containers = Containers.create(sectionDeps);
        if (Overview) sections.overview = Overview.create(sectionDeps);
        if (MapSection) sections.map = MapSection.create(sectionDeps);
        if (Resources) Object.assign(sections, Resources.create(sectionDeps));

        // ---- start -----------------------------------------------------------------------------------------------

        const unsubscribe = store.subscribe(() => {
            schedulePaint();
            if (pendingTarget) void followTarget();
        });
        // A new launch or a manual choice supersedes a slow lookup.
        for (const type of ['pointerdown', 'keydown', 'input']) {
            root.addEventListener(type, () => { pendingTarget = null; }, { capture: true, signal });
        }
        // Stats go straight to the cells of their container, host stats to the gauges: no snapshot, no table repaint.
        const unsubscribeStats = store.onStats((host, id) => {
            dirtyLoads.add(host + '/' + id);
            if (loadFrame) return;
            loadFrame = requestAnimationFrame(() => {
                loadFrame = 0;
                const keys = new Set(dirtyLoads);
                dirtyLoads.clear();
                if (disposed) return;
                // Only these three hold load cells: the table, the open stack or project and the container drawer; a section patches its own.
                for (const scope of [tbodyEl, shellEl, drawerBodyEl]) panes.patchLoads(scope, keys);
                if (containers) containers.live(drawerBodyEl, keys);
                if (ui.section === 'stacks') { stacks.patch(stackListEl); stacks.patch(shellEl); }
                const current = sections[ui.section], mount = sectionEls.get(ui.section);
                if (current && current.live && mount && !mount.hidden) current.live(mount, keys);
            });
        });
        // Host stats: the keys a section's live() gets for them are "host:<hostId>".
        const unsubscribeHostStats = store.onHostStats(hostId => {
            dirtyHosts.add('host:' + hostId);
            if (gaugeFrame) return;
            gaugeFrame = requestAnimationFrame(() => {
                gaugeFrame = 0;
                if (disposed) return;
                paintGauges(Object.assign(liveInfo(), { state, hosts: state.hosts }));
                const keys = new Set(dirtyHosts), current = sections[ui.section], mount = sectionEls.get(ui.section);
                dirtyHosts.clear();
                if (current && current.live && mount && !mount.hidden) current.live(mount, keys);
            });
        });
        scrollEl.addEventListener('scroll', scheduleLive, { passive: true, signal });
        shellEl.addEventListener('scroll', scheduleLive, { passive: true, capture: true, signal });
        searchEl.value = ui.query;
        // The section bar scrolls its active button into view as soon as the window is narrow enough to show it.
        if (typeof ResizeObserver === 'function') {
            const barWatch = new ResizeObserver(() => { ui.narrowShown = narrowEl.clientWidth > 0; if (ui.narrowShown && ui.barAt !== ui.section) schedulePaint(); });
            barWatch.observe(narrowEl);
            signal.addEventListener('abort', () => barWatch.disconnect());
        }
        paint();
        ctx.setWindowBeforeClose?.(id, async () => !dialogs.isOpen() && await leaveStack() && closeNewStack());
        store.attach({ root, win: host.closest('.vd-window') });

        function disposeWindow() {
            if (disposed) return;
            disposed = true;
            lifetime.abort();
            cancelAnimationFrame(frame);
            cancelAnimationFrame(liveFrame);
            cancelAnimationFrame(loadFrame);
            cancelAnimationFrame(gaugeFrame);
            clearTimeout(prefsTimer);
            shell.savePrefs(currentPrefs());
            toaster.dispose();
            tip.dispose();
            for (const section of Object.values(sections)) if (section && section.dispose) section.dispose();
            if (containers && containers.dispose) containers.dispose();
            unsubscribe();
            unsubscribeStats();
            unsubscribeHostStats();
            unsubscribeDone();
            panes.dispose();
            ops.stopTicker();
            palette.dispose();
            newStack.dispose();
            workbench.close();
            dialogs.dispose();
            store.dispose();
            ctx.setWindowBeforeClose?.(id, null);
            ctx.setWindowMenus?.(id, []);
            root.replaceChildren();
        }
        instances.set(id, {
            dispose: disposeWindow,
            canNavigate: () => !newStack.isOpen() && !workbench.isSaving() && !workbench.anyDirty() && !dialogs.isOpen()
                && !root.querySelector('[data-tp-status][data-phase="connected"], [data-tp-status][data-phase="connecting"]'),
            open(context) {
                pendingTarget = containerTarget(context);
                void followTarget();
            }
        });
    }

    window.DockerManagerApp = {
        render, dispose,
        canNavigate: id => instances.get(id)?.canNavigate() !== false,
        open: (id, context) => instances.get(id)?.open(context)
    };
})();
