/* Docker Manager shell: the chrome around the sections. A classic script (window.DockerManagerShell) with no DOM work at load.
   - skeleton(section): the markup of the whole app (rail, narrow bar, toolbar, banners, the section mounts, the table, the stack list, the
     two panes, the new-stack view, the operations bar, the dialog host, toasts). Every section of the cockpit gets a mount
     [data-section-body="<id>"] inside .dm-content; the root fills it with the markup of the section object.
   - narrowBar(snap): at 820 px and below the rail is replaced by one row (host select, Manage hosts) and a scrollable section bar.
   - windowMenus(o), rowMenu(row, o), stackMenu(ref, o): the window menus and the two context menus, as items for the desktop.
   - tooltip(root, o): ONE tooltip element per app (role=tooltip, inside the app). Elements with data-tip="text" or data-tip-cb="name" (a
     callback registered with tip.on(name, el => text)) show it on hover and keyboard focus; it hides on Escape, scroll, pointer down and
     when the pointer or the focus leaves. tip.refresh(el) rewrites the text while it is shown (live numbers).
   - toaster(o): the toasts and the screen-reader announcements. prefs: the saved window state (scope, filter, section, groups, view).
   - wireKeys(o): the arrow-key handling of the container table, the stack list, the host rail and the tab lists.
   The root (docker-manager.js) decides what the controls do; this file only builds and wires the chrome. */
(function () {
    'use strict';

    const PREFS_KEY = 'docker-manager.ui.v1';
    const MOUNT_SECTIONS = ['overview', 'map', 'images', 'volumes', 'networks'];
    const TIP_DELAY_MS = 350;

    function create(deps) {
        const { t, dt, esc, views, model, stackModel: sm, uid } = deps;

        // ---- prefs ---------------------------------------------------------------------------------------------------------------

        // The saved state. `extra` = the keys the sections keep in the same record (a string-to-string map); a saved section that is still
        // known stays valid; without a saved section the app opens on the overview.
        function loadPrefs() {
            const fallback = { scope: 'all', filter: 'all', collapsed: [], section: 'overview', extra: {} };
            try {
                const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
                return {
                    scope: typeof saved.scope === 'string' && saved.scope ? saved.scope : 'all',
                    filter: model.STATE_FILTERS.includes(saved.filter) ? saved.filter : 'all',
                    collapsed: Array.isArray(saved.collapsed) ? saved.collapsed.filter(key => typeof key === 'string').slice(0, 200) : [],
                    section: sm.SECTIONS.includes(saved.section) ? saved.section : 'overview',
                    extra: saved.extra && typeof saved.extra === 'object' && !Array.isArray(saved.extra) ? saved.extra : {}
                };
            } catch (error) { return fallback; }
        }
        function savePrefs(prefs) { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (error) { /* storage may be blocked */ } }

        // ---- skeleton ------------------------------------------------------------------------------------------------------------

        function skeleton(section) {
            const filterButtons = model.STATE_FILTERS.map(name => '<button type="button" class="dm-filter" data-filter="' + name + '" aria-pressed="false"><span>' + esc(t('filter_' + name)) + '</span><span class="dm-filter-count" data-count="' + name + '">0</span></button>').join('');
            const sortLabels = { status: t('col_status'), name: t('col_name'), image: t('col_image'), cpu: t('col_cpu'), mem: t('col_ram') };
            const sortOrder = '<select class="dm-select dm-sort-order" data-sort-order aria-label="' + esc(t('sort_order')) + '">'
                + '<option value="">' + esc(t('sort_order')) + '</option>'
                + model.SORT_KEYS.map(key => ['asc', 'desc'].map(dir => {
                    const label = sortLabels[key], direction = dir === 'asc' ? t('sort_ascending') : t('sort_descending');
                    return '<option value="' + key + ':' + dir + '" aria-label="' + esc(label + ' · ' + direction) + '">' + (dir === 'asc' ? '↑ ' : '↓ ') + esc(label) + '</option>';
                }).join('')).join('') + '</select>';
            const columns = views.headRow({ canSelect: false, sort: null });
            // One <col> per column: the narrow table collapses whole columns through these (visibility: collapse), not through rules on every cell.
            const colgroup = '<colgroup>' + ['select', 'status', 'name', 'image', 'ports', 'cpu', 'mem', 'actions'].map(name => '<col class="dm-col-' + name + '">').join('') + '</colgroup>';
            const mounts = MOUNT_SECTIONS.filter(name => sm.SECTIONS.includes(name)).map(name => '<div class="dm-section" data-section-body="' + name + '" hidden></div>').join('');
            return '<div class="dm-app" data-dm-app data-drawer-state="closed" data-section="' + esc(section) + '"><div class="dm-shell">'
                + '<aside class="dm-rail" aria-label="' + esc(t('rail_label')) + '"><div class="dm-rail-body" data-rail></div><div class="dm-rail-gauges" data-rail-gauges></div></aside>'
                + '<section class="dm-main" aria-label="' + esc(t('nav_stacks')) + '" data-main>'
                + '<div class="dm-controls"><div class="dm-narrow" data-narrow></div>'
                + '<div class="dm-toolbar"><div class="dm-search">' + views.glyph('search') + '<input type="search" class="dm-search-input" data-search autocomplete="off" spellcheck="false" placeholder="' + esc(t('search_placeholder')) + '" aria-label="' + esc(t('search_label')) + '"></div>'
                + '<button type="button" class="dm-btn is-primary" data-action="new-stack" data-new-stack data-focus-id="new-stack" aria-label="' + esc(t('new_stack')) + '" title="' + esc(t('new_stack')) + '">' + views.glyph('plus') + '<span>' + esc(t('new_stack')) + '</span></button>'
                + '<button type="button" class="dm-btn" data-action="cleanup" data-focus-id="cleanup" aria-label="' + esc(t('cleanup_title')) + '" title="' + esc(t('cleanup_title')) + '">' + views.glyph('trash') + '<span>' + esc(t('cleanup_title')) + '</span></button>'
                + '<div class="dm-filters" role="group" aria-label="' + esc(t('filter_group')) + '" data-filters>' + sortOrder + filterButtons + '</div><div class="dm-toolbar-extra" data-toolbar-extra></div>'
                + '<span class="dm-result-count" data-result-count></span><span class="dm-readonly-chip" data-readonly-chip hidden>' + esc(t('readonly_chip')) + '</span>'
                + '<button type="button" class="dm-icon-btn" data-action="palette" data-focus-id="palette" aria-label="' + esc(t('palette_button')) + '" title="' + esc(t('palette_button')) + ' (Ctrl+K)">' + views.glyph('command') + '</button>'
                + '<button type="button" class="dm-icon-btn" data-action="refresh" data-refresh aria-label="' + esc(t('refresh')) + '" title="' + esc(t('refresh')) + '">' + views.glyph('refresh') + '</button></div>'
                + '<div class="dm-banners" data-banners></div></div>'
                + '<div class="dm-content"><div class="dm-table-scroll" data-table-scroll>'
                + '<table class="dm-table" role="treegrid" aria-label="' + esc(t('nav_containers')) + '" data-table hidden>' + colgroup + '<thead><tr role="row">' + columns + '</tr></thead><tbody data-tbody></tbody></table>'
                + '<div class="dm-empty" data-empty hidden></div></div>'
                + '<div class="dm-stack-scroll" data-stack-scroll hidden><div class="dm-stack-list" data-stack-list aria-label="' + esc(t('nav_stacks')) + '"></div></div>'
                + mounts
                + '<section class="dm-drawer" data-drawer aria-labelledby="' + uid + '-drawer-title" hidden><div data-drawer-top></div><div data-drawer-body></div>'
                + '<div class="dm-drawer-live" data-drawer-live hidden>' + ['logs', 'terminal'].map(tab => '<div role="tabpanel" id="' + uid + '-tabpanel-' + tab + '" aria-labelledby="' + uid + '-tab-' + tab + '" data-live-panel="' + tab + '" hidden></div>').join('') + '</div></section>'
                + '<section class="dm-stackpane" data-stack-pane aria-labelledby="' + uid + '-stack-title" hidden><div data-stack-top></div><div class="dm-sd-body" data-stack-shell></div></section>'
                + '<section class="dm-ns-wrap" data-newstack hidden></section></div>'
                + '<section class="dm-ops" data-ops aria-label="' + esc(t('ops_label')) + '" hidden></section></section></div>'
                + '<dialog class="dm-dialog" data-dialog aria-labelledby="' + uid + '-dialog-title"><button type="button" class="dm-icon-btn dm-dialog-close" data-dialog-dismiss aria-label="' + esc(dt('desktop.close')) + '">' + views.glyph('close') + '</button><div data-dialog-content></div></dialog>'
                + '<div class="dm-toasts" data-toasts></div><div class="dm-sr-only" role="status" aria-live="polite" data-live></div></div>';
        }

        // The row that replaces the rail on a narrow window: the host select (All hosts included) with "Manage hosts", then the section bar.
        function narrowBar(snap) {
            const s = snap.state, scope = s.scope;
            const options = [{ id: 'all', name: t('all_hosts') }].concat(snap.hosts.map(host => ({ id: host.id, name: host.name })));
            const select = '<label class="dm-narrow-host"><span class="dm-sr-only">' + esc(t('hosts_heading')) + '</span><select class="dm-select" data-host-select data-focus-id="host-select">'
                + options.map(option => '<option value="' + esc(option.id) + '"' + (option.id === scope ? ' selected' : '') + '>' + esc(option.name) + '</option>').join('') + '</select></label>';
            const manage = '<button type="button" class="dm-icon-btn" data-action="manage-hosts" data-focus-id="manage-narrow" aria-label="' + esc(t('manage_hosts')) + '" title="' + esc(t('manage_hosts')) + '">' + views.glyph('server') + '</button>';
            const bar = sm.SECTIONS.map(name => '<button type="button" class="dm-sectionbtn" data-action="pick-section" data-section="' + name + '" data-focus-id="snav:' + name + '"' + (snap.section === name ? ' aria-current="page"' : '') + '>'
                + views.glyph(views.NAV_GLYPH[name]) + '<span>' + esc(t('nav_' + name)) + '</span></button>').join('');
            return '<div class="dm-narrow-row">' + select + manage + '</div><nav class="dm-sectionbar" aria-label="' + esc(t('nav_label')) + '">' + bar + '</nav>';
        }

        // ---- menus -----------------------------------------------------------------------------------------------------------------

        // o = {section, filter, canMutate, canEditHosts, go: {refresh, newStack, palette, hosts, cleanup, addHost, section(name), filter(name)}}
        function windowMenus(o) {
            const g = o.go;
            return [{ id: 'docker-manager', label: dt('desktop.app_docker_manager'), items: [
                { label: t('refresh'), icon: 'refresh', action: g.refresh },
                { label: t('new_stack'), icon: 'plus', disabled: !o.canMutate, action: g.newStack },
                { label: t('palette_button'), action: g.palette },
                { type: 'separator' },
                { label: t('manage_hosts'), icon: 'server', action: g.hosts },
                { label: t('cleanup_title'), icon: 'trash', action: g.cleanup },
                { label: t('host_add'), disabled: !o.canEditHosts, action: g.addHost },
                { type: 'separator' },
                ...sm.SECTIONS.map(name => ({ label: t('nav_' + name), checked: o.section === name, action: () => g.section(name) })),
                { type: 'separator' },
                ...model.STATE_FILTERS.map(name => ({ label: t('filter_' + name), checked: o.filter === name, action: () => g.filter(name) }))
            ] }];
        }

        // The context menu of a container row. o = {canMutate, open(tab), act(action), remove()}.
        function rowMenu(row, o) {
            const actions = model.actionsFor(row.c, !o.canMutate);
            const glyphKey = { start: 'run', unpause: 'run', stop: 'stop', restart: 'refresh', kill: 'x' };
            const entry = (action, danger) => ({ label: views.actionLabel(action), icon: glyphKey[action], action: () => o.act(action), danger: !!danger });
            const items = [
                { label: t('action_open_details'), icon: 'info', action: () => o.open('overview') },
                { label: t('action_logs'), icon: 'terminal', action: () => o.open('logs') },
                { label: t('action_inspect'), icon: 'info', action: () => o.open('inspect') }
            ];
            if (o.canMutate && model.terminalState(row.c) === 'ok') items.splice(2, 0, { label: t('tab_terminal'), icon: 'terminal', action: () => o.open('terminal') });
            const mutating = [];
            if (actions.toggle) mutating.push(entry(actions.toggle));
            if (actions.restart) mutating.push(entry('restart'));
            for (const action of actions.menu) mutating.push(entry(action, action === 'kill'));
            if (actions.remove) mutating.push({ label: views.actionLabel('remove'), icon: 'trash', action: o.remove });
            if (mutating.length) items.push({ separator: true }, ...mutating);
            if (o.copyId) items.push({ separator: true }, { label: t('copy_id'), icon: 'info', action: o.copyId });
            return items;
        }

        // The context menu and the "more" menu of a stack. ref = {name, ...} (stackRef of the root); o = {canMutate, open(tab), op(action)}.
        function stackMenu(ref, o) {
            const items = [{ label: t('action_open_details'), icon: 'info', action: () => o.open('overview') }, { label: t('stab_logs'), icon: 'terminal', action: () => o.open('logs') }];
            if (!o.canMutate) return items;
            const a = sm.stackActions(ref);
            items.push({ separator: true }, { label: t('action_' + a.primary), icon: 'run', action: () => o.op(a.primary) });
            if (a.restart) items.push({ label: t('action_restart'), icon: 'refresh', action: () => o.op('restart') });
            if (a.stop) items.push({ label: t('action_stop'), icon: 'stop', action: () => o.op('stop') });
            if (a.pull) items.push({ label: t('action_pull'), icon: 'refresh', action: () => o.op('pull') });
            if (a.down) items.push({ label: t('action_down'), icon: 'stop', action: () => o.op('down') }, { label: t('action_down_volumes'), icon: 'trash', danger: true, action: () => o.op('down_volumes') });
            items.push({ separator: true }, { label: t('action_delete'), icon: 'trash', danger: true, action: () => o.op('delete') });
            return items;
        }

        // ---- toasts and announcements ----------------------------------------------------------------------------------------------

        // o = {root, toastsEl, dialogEl, liveEl, isDialogOpen(), signal}. toast(message, tone) shows up to three toasts (inside the open dialog while one is
        // open, so a modal never hides them); announce(text) writes the screen-reader line after 150 ms.
        function toaster(o) {
            const timers = new Map();
            let announceTimer = 0, disposed = false;
            const remove = el => { clearTimeout(timers.get(el)); timers.delete(el); el.remove(); };
            function toast(message, tone) {
                if (disposed || !message) return;
                const el = document.createElement('div');
                el.className = 'dm-toast';
                el.dataset.tone = tone || 'info';
                el.setAttribute('role', tone === 'error' ? 'alert' : 'status');
                el.textContent = message;
                const place = o.isDialogOpen() ? o.dialogEl : o.root;
                if (o.toastsEl.parentNode !== place) place.append(o.toastsEl);
                o.toastsEl.append(el);
                while (o.toastsEl.children.length > 3) remove(o.toastsEl.firstElementChild);
                timers.set(el, setTimeout(() => remove(el), tone === 'error' ? 8000 : 4000));
            }
            function announce(text) {
                if (disposed) return;
                clearTimeout(announceTimer);
                if (!text) { o.liveEl.textContent = ''; return; }
                announceTimer = setTimeout(() => { if (!disposed) o.liveEl.textContent = text; }, 150);
            }
            // The toasts go back into the app when the dialog closes, so the ones raised meanwhile do not stay in a closed dialog.
            o.dialogEl.addEventListener('close', () => { if (!o.dialogEl.open && o.toastsEl.parentNode !== o.root) o.root.append(o.toastsEl); }, { signal: o.signal });
            function dispose() { disposed = true; clearTimeout(announceTimer); for (const el of [...timers.keys()]) remove(el); }
            return { toast, announce, dispose };
        }

        // ---- tooltip ---------------------------------------------------------------------------------------------------------------

        function tooltip(root, o) {
            const signal = o && o.signal, callbacks = new Map(), el = document.createElement('div');
            let target = null, timer = 0;
            el.className = 'dm-tooltip';
            el.id = uid + '-tip';
            el.setAttribute('role', 'tooltip');
            el.hidden = true;
            root.append(el);
            const textOf = node => { const cb = node.dataset.tipCb; return cb && callbacks.has(cb) ? String(callbacks.get(cb)(node) || '') : String(node.dataset.tip || ''); };
            function place() {
                if (!target || !target.isConnected) return hide();
                const rect = target.getBoundingClientRect(), box = root.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
                const left = Math.max(4, Math.min(box.width - w - 4, rect.left - box.left + rect.width / 2 - w / 2));
                let top = rect.top - box.top - h - 6;
                if (top < 4) top = Math.min(box.height - h - 4, rect.bottom - box.top + 6);
                el.style.left = Math.round(left) + 'px';
                el.style.top = Math.round(top) + 'px';
            }
            function show(node) {
                clearTimeout(timer);
                const text = textOf(node);
                if (!text) { hide(); return; }
                if (target && target !== node) target.removeAttribute('aria-describedby');
                target = node;
                el.textContent = text;
                el.hidden = false;
                node.setAttribute('aria-describedby', el.id);
                place();
            }
            function hide() {
                clearTimeout(timer);
                timer = 0;
                if (target) target.removeAttribute('aria-describedby');
                target = null;
                el.hidden = true;
            }
            const find = node => (node && node.closest ? node.closest('[data-tip], [data-tip-cb]') : null);
            root.addEventListener('pointerover', event => {
                if (event.pointerType === 'touch') return;
                const node = find(event.target);
                if (!node || !root.contains(node) || node === target) return;
                clearTimeout(timer);
                timer = setTimeout(() => show(node), target ? 0 : TIP_DELAY_MS);
            }, { signal });
            root.addEventListener('pointerout', event => {
                const node = find(event.target);
                if (!node || (event.relatedTarget && node.contains(event.relatedTarget))) return;
                if (node === target || timer) hide();
            }, { signal });
            root.addEventListener('focusin', event => {
                const node = find(event.target);
                if (node && event.target.matches && event.target.matches(':focus-visible')) show(node); else if (!node) hide();
            }, { signal });
            root.addEventListener('focusout', event => { if (find(event.target)) hide(); }, { signal });
            root.addEventListener('pointerdown', hide, { signal });
            root.addEventListener('scroll', hide, { capture: true, passive: true, signal });
            // Escape dismisses the tooltip first (the key does nothing else while one is shown).
            root.addEventListener('keydown', event => { if (event.key === 'Escape' && !el.hidden) { event.preventDefault(); event.stopPropagation(); hide(); } }, { capture: true, signal });
            return {
                on(name, fn) { callbacks.set(name, fn); },
                off(name) { callbacks.delete(name); },
                show, hide,
                refresh(node) { if (target === node && !el.hidden) { const text = textOf(node); if (text) { el.textContent = text; place(); } else hide(); } },
                isShown: () => !el.hidden, dispose() { hide(); el.remove(); }
            };
        }

        // ---- keyboard ----------------------------------------------------------------------------------------------------------------

        // o = {signal, scrollEl, tbodyEl, stackListEl, railEl, drawerEl, topEl, go: {toggleGroup, openDetail(key, tab, focus), showMore(key), removeRow(key), rowMenu(key, x, y), stackMenu(key, x, y),
        // pickHost(id), detailTab(tab), stackTab(tab)}}. The table and the stack list are treegrid-like (arrows, Home/End, Enter/Space, the menu key);
        // the rail is a listbox; the tab lists of the drawer and of the stack pane roam with the arrows.
        function wireKeys(o) {
            const { signal, scrollEl, tbodyEl, stackListEl, railEl, drawerEl, topEl, go } = o;
            function moveFocus(to) {
                const items = [...tbodyEl.querySelectorAll('[data-nav-key]')];
                const target = items[Math.max(0, Math.min(items.length - 1, to))];
                if (target) target.focus();
            }
            scrollEl.addEventListener('keydown', event => {
                const nav = event.target.closest('[data-nav-key]');
                if (!nav || event.ctrlKey || event.metaKey || event.altKey) return;
                const items = [...tbodyEl.querySelectorAll('[data-nav-key]')], index = items.indexOf(nav);
                const onControl = event.target !== nav;
                const isGroup = nav.classList.contains('dm-group-row'), isRow = nav.classList.contains('dm-row'), expanded = nav.getAttribute('aria-expanded') === 'true';
                switch (event.key) {
                    case 'ArrowDown': event.preventDefault(); moveFocus(index + 1); break;
                    case 'ArrowUp': event.preventDefault(); moveFocus(index - 1); break;
                    case 'Home': event.preventDefault(); moveFocus(0); break;
                    case 'End': event.preventDefault(); moveFocus(items.length - 1); break;
                    case 'ArrowRight': if (isGroup && !onControl) { event.preventDefault(); if (!expanded) go.toggleGroup(nav.dataset.groupKey); } break;
                    case 'ArrowLeft':
                        if (isGroup && !onControl) { event.preventDefault(); if (expanded) go.toggleGroup(nav.dataset.groupKey); }
                        else if (isRow && !onControl) {
                            const group = items.slice(0, index).reverse().find(el => el.classList.contains('dm-group-row'));
                            if (group) { event.preventDefault(); group.focus(); }
                        }
                        break;
                    case 'Enter': case ' ':
                        if (onControl) break;
                        event.preventDefault();
                        // Space on a container row selects it (Shift: a range); Enter opens it. Where selecting is off (read-only) Space opens it as before.
                        if (event.key === ' ' && isRow && go.toggleSelect && go.toggleSelect(nav.dataset.rowKey, event.shiftKey)) break;
                        if (isGroup) go.toggleGroup(nav.dataset.groupKey); else if (isRow) go.openDetail(nav.dataset.rowKey, undefined, true); else go.showMore(nav.dataset.navKey.slice('more:'.length));
                        break;
                    case 'Delete': if (isRow) { event.preventDefault(); go.removeRow(nav.dataset.rowKey); } break;
                    case 'ContextMenu': case 'F10':
                        if (event.key === 'F10' && !event.shiftKey) break;
                        if (isRow) { event.preventDefault(); const rect = nav.getBoundingClientRect(); go.rowMenu(nav.dataset.rowKey, rect.left + 24, rect.bottom - 4); }
                        break;
                    default: break;
                }
            }, { signal });
            // The stack list: arrows move between the rows (Enter and Space click the focused button), the menu key opens the row menu.
            stackListEl.addEventListener('keydown', event => {
                const nav = event.target.closest('[data-snav]');
                if (!nav || event.ctrlKey || event.metaKey || event.altKey) return;
                const items = [...stackListEl.querySelectorAll('[data-snav]')], index = items.indexOf(nav);
                const to = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: items.length - 1 }[event.key];
                if (to !== undefined) { event.preventDefault(); items[Math.max(0, Math.min(items.length - 1, to))]?.focus(); return; }
                // An image group opens with Right and closes with Left; Left on one of its members goes back to the group.
                if ((event.key === 'ArrowRight' || event.key === 'ArrowLeft') && nav.dataset.groupKey) {
                    event.preventDefault();
                    if ((nav.getAttribute('aria-expanded') === 'true') === (event.key === 'ArrowLeft')) go.toggleGroup(nav.dataset.groupKey);
                    return;
                }
                if (event.key === 'ArrowLeft' && nav.closest('ul.is-nested')) {
                    event.preventDefault();
                    nav.closest('ul.is-nested').parentElement.querySelector(':scope > [data-snav]')?.focus();
                    return;
                }
                if ((event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) && nav.dataset.stackKey) {
                    event.preventDefault();
                    const rect = nav.getBoundingClientRect();
                    go.stackMenu(nav.dataset.stackKey, rect.left + 24, rect.bottom - 4);
                }
            }, { signal });
            railEl.addEventListener('keydown', event => {
                const option = event.target.closest('[role="option"]');
                if (!option) return;
                const options = [...railEl.querySelectorAll('[role="option"]')], index = options.indexOf(option);
                const to = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: options.length - 1 }[event.key];
                if (to === undefined) return;
                event.preventDefault();
                const target = options[Math.max(0, Math.min(options.length - 1, to))];
                if (target && target !== option) { go.pickHost(target.dataset.hostId); requestAnimationFrame(() => railEl.querySelector('[data-focus-id="host:' + CSS.escape(target.dataset.hostId) + '"]')?.focus()); }
            }, { signal });
            function tabKeys(container, setTab) {
                container.addEventListener('keydown', event => {
                    const tab = event.target.closest('[role="tab"]');
                    if (!tab || !container.contains(tab)) return;
                    const tabs = [...tab.parentElement.querySelectorAll('[role="tab"]')], index = tabs.indexOf(tab);
                    const to = { ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index - 1 + tabs.length) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
                    if (to === undefined) return;
                    event.preventDefault();
                    setTab(tabs[to].dataset.tab);
                    requestAnimationFrame(() => container.querySelector('[role="tab"][aria-selected="true"]')?.focus());
                }, { signal });
            }
            tabKeys(drawerEl, go.detailTab);
            tabKeys(topEl, go.stackTab);
        }

        // The roving tab stop of a list: exactly one item (the one with `key`, else the first) is in the tab order, with its buttons (`buttons`
        // selector). `attr` is the data attribute that names an item (data-nav-key, data-snav). Returns the key of the active item; only what differs is written.
        function roving(listEl, attr, key, buttons) {
            const items = listEl.querySelectorAll('[' + attr + ']'), name = attr.slice(5).replace(/-(\w)/g, (m, c) => c.toUpperCase());
            if (!items.length) return key;
            let active = items[0];
            for (const el of items) if (el.dataset[name] === key) { active = el; break; }
            for (const el of items) {
                const index = el === active ? 0 : -1;
                if (el.tabIndex === index) continue;
                el.tabIndex = index;
                if (buttons) for (const button of el.querySelectorAll(buttons)) button.tabIndex = index;
            }
            return active.dataset[name];
        }

        // Files dragged from the computer onto the window (never in a read-only window; other drags are left to the desktop). o = {root, signal, canDrop(), onFiles(files)}.
        function wireDrop(o) {
            const hasFiles = event => !!event.dataTransfer && Array.from(event.dataTransfer.types || []).includes('Files');
            o.root.addEventListener('dragover', event => {
                if (!hasFiles(event) || !o.canDrop()) return;
                event.preventDefault();
                event.stopPropagation();
                event.dataTransfer.dropEffect = 'copy';
                o.root.dataset.dropping = 'true';
            }, { signal: o.signal });
            o.root.addEventListener('dragleave', event => { if (!o.root.contains(event.relatedTarget)) delete o.root.dataset.dropping; }, { signal: o.signal });
            o.root.addEventListener('drop', event => {
                if (!hasFiles(event) || !o.canDrop()) return;
                event.preventDefault();
                event.stopPropagation();
                delete o.root.dataset.dropping;
                void o.onFiles(Array.from(event.dataTransfer.files || []));
            }, { signal: o.signal });
        }

        // The desktop's context menu on a container row or a stack row. ctx = the desktop context; go = {rowMenu(key, x, y), stackMenu(key, x, y)}.
        function wireContext(ctx, root, go) {
            if (typeof ctx.wireContextMenuBoundary !== 'function') return;
            ctx.wireContextMenuBoundary(root, { onContextMenu: event => {
                const stackNode = event.target.closest('[data-stack-key].dm-srow-main');
                if (stackNode) { go.stackMenu(stackNode.dataset.stackKey, event.clientX, event.clientY); return true; }
                const node = event.target.closest('.dm-row');
                if (!node) return false;
                go.rowMenu(node.dataset.rowKey, event.clientX, event.clientY);
                return true;
            } });
        }

        return { loadPrefs, savePrefs, skeleton, narrowBar, windowMenus, rowMenu, stackMenu, toaster, tooltip, wireKeys, roving, wireDrop, wireContext };
    }

    window.DockerManagerShell = { create, PREFS_KEY, MOUNT_SECTIONS };
})();
