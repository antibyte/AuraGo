// Mailer list: list head, filter pills, keyed rows, drafts and outbox, selection bar and footer.
(function () {
    'use strict';

    const BAR = [['archive', 'restore'], ['trash', 'delete'], ['junk'], ['snooze', 'unsnooze'], ['move'], ['label_add'], ['mark_read', 'mark_unread'], ['star', 'unstar']];
    const QUICK = [['unread', 'unread', 'unread'], ['starred', 'starred', 'star'], ['has_attachments', 'list_filter_attachments', 'attach']];
    const PICKED = new Set(['snooze', 'move', 'label_add', 'label_remove']);
    const PLACES = { archive: 'archive', trash: 'trash', deleted: 'trash', junk: 'junk' };

    // wanted: [{ key, html }] in order. An unchanged row keeps its node, its focus and its scroll position.
    function reconcile(root, wanted, state, leaving) {
        if (!state.nodes) root.textContent = '';
        const old = state.nodes || new Map(), nodes = new Map();
        const focused = root.contains(document.activeElement) ? document.activeElement : null;
        let place = root.firstChild, refocus = null;
        const skip = () => { while (place && place.classList?.contains('is-leaving')) place = place.nextSibling; };
        for (const { key, html } of wanted) {
            let item = old.get(key);
            if (!item || item.html !== html) {
                const holder = document.createElement('template');
                holder.innerHTML = html;
                const node = holder.content.firstElementChild;
                if (item) {
                    if (focused && item.node.contains(focused)) {
                        const hook = focused !== item.node ? [...focused.attributes].find(attr => attr.name.startsWith('data-'))?.name : '';
                        refocus = (hook && node.querySelector(`[${hook}]`)) || node;
                    }
                    if (place === item.node) place = node;
                    item.node.replaceWith(node);
                }
                item = { node, html };
            }
            nodes.set(key, item);
            skip();
            if (item.node === place) place = place.nextSibling;
            else root.insertBefore(item.node, place);
        }
        for (const [key, item] of old) {
            if (nodes.has(key)) continue;
            if (!leaving?.has(key) || window.MailerFeedback.reduced()) { item.node.remove(); continue; }
            item.node.removeAttribute('data-thread-id');      // a leaving row is no longer a row for keys and tests
            item.node.inert = true;
            item.node.classList.add('is-leaving');
            window.MailerFeedback.collapse(item.node, () => item.node.remove());
        }
        state.nodes = nodes;
        // Moving a node takes the focus away from it.
        const target = refocus || (focused?.isConnected ? focused : null);
        if (target && document.activeElement !== target) target.focus({ preventScroll: true });
    }

    function mount(inst) {
        const V = window.MailerViews, { esc } = V;
        const t = (ctx, key, vars) => V.t(ctx, key, vars);
        const tn = (ctx, key, count) => V.tn(ctx, key, count);
        const icon = (name, size = 18) => window.MailerIcons.icon(name, size);
        const root = inst.mailerRoot;
        const scroller = root.querySelector('[data-thread-list]');
        const rows = scroller.querySelector('[data-list-rows]'), footer = scroller.querySelector('[data-list-footer]');
        const title = root.querySelector('[data-list-title]'), pills = root.querySelector('[data-list-pills]');
        const bar = root.querySelector('[data-bulk-tools]'), newPill = root.querySelector('[data-new-mail]');
        const listHead = root.querySelector('[data-list-head]');
        const keyed = {}, drawn = new Map();
        const locale = () => document.documentElement.lang || undefined;
        const special = () => inst.view === 'drafts' || inst.view === 'outbox';
        const searching = () => !!(inst.query || Object.keys(inst.filters).length);

        function put(node, markup) {
            if (drawn.get(node) === markup) return false;
            const active = node.contains(document.activeElement) ? document.activeElement : null;
            const signature = active ? [...active.attributes].filter(attr => attr.name.startsWith('data-'))
                .map(attr => `[${attr.name}="${V.cssEscape(attr.value)}"]`).join('') : '';
            node.innerHTML = markup;
            drawn.set(node, markup);
            if (signature) node.querySelector(signature)?.focus({ preventScroll: true });
            return true;
        }

        const stamp = value => V.smartDate(value, { locale: locale(), timezone: inst.state.timezone });
        const whole = value => V.formatDate(value, inst.state.timezone);
        const folderOf = item => (inst.state.folders || []).find(folder => folder.id === item.folder_id);
        const recipients = list => (list || []).filter(Boolean).map(V.displayName).join(', ');

        // ---- head -----------------------------------------------------------------------------

        function viewName() {
            if (inst.view === 'folder') return (inst.state.folders || []).find(folder => folder.id === inst.folderId)?.name || t(inst.ctx, 'folders');
            return t(inst.ctx, { all: 'all_mail' }[inst.view] || inst.view);
        }

        function unreadHere() {
            if (inst.view === 'folder') return inst.app.folderUnread(inst.accountId, inst.folderId);
            if (inst.view !== 'inbox') return null;
            if (!inst.accountId) return inst.app.inboxUnread();
            const inbox = inst.state.folders.find(folder => folder.account_id === inst.accountId && folder.kind === 'inbox');
            return inbox ? inst.app.folderUnread(inst.accountId, inbox.id) : null;
        }

        function paintHead() {
            const unread = unreadHere();
            const account = inst.accountId && !inst.scopeAccountId ? inst.state.accounts.find(item => item.id === inst.accountId) : null;
            put(title, `<h2>${esc(viewName())}</h2><span>${esc([account ? account.name || account.address : '', unread ? t(inst.ctx, 'list_unread_count', { count: unread }) : ''].filter(Boolean).join(' · '))}</span>
                <button type="button" class="vd-mailer-icon-button" data-list-more aria-haspopup="menu" aria-expanded="false" title="${esc(t(inst.ctx, 'list_more'))}" aria-label="${esc(t(inst.ctx, 'list_more'))}">${icon('more')}</button>`);
            const usable = !special() && !inst.remoteSearch;
            pills.hidden = !usable;
            const none = !QUICK.some(([field]) => inst.filters[field]);
            put(pills, `<button type="button" class="vd-mailer-pill" data-quick-all aria-pressed="${none}">${esc(t(inst.ctx, 'list_filter_all'))}</button>${QUICK.map(([field, key, name]) => {
                const fixed = inst.view === field;
                return `<button type="button" class="vd-mailer-pill" data-quick-filter="${field}" aria-pressed="${fixed || !!inst.filters[field]}" ${fixed ? 'disabled' : ''}>${icon(name, 14)}<span>${esc(t(inst.ctx, key))}</span></button>`;
            }).join('')}`);
        }

        // ---- rows -----------------------------------------------------------------------------

        function chips(item) {
            const names = V.labelNames(item, inst.state).slice(0, 2);
            const files = (item.attachments || []).slice(0, 2);
            const count = Number(item.attachment_count) || 0;
            const file = text => `<span class="vd-mailer-file-tag">${icon('attach', 13)}<span>${esc(text)}</span></span>`;
            const out = files.map(entry => file(entry.filename));
            if (!files.length && count) out.push(file(tn(inst.ctx, 'list_attachments', count)));
            out.push(...names.map(name => `<span class="vd-mailer-tag">${esc(name)}</span>`));
            const place = PLACES[inst.queue.pendingKind(item.id)] || (['all', 'starred', 'snoozed'].includes(inst.view) ? PLACES[folderOf(item)?.kind] : '');
            if (place) out.push(`<span class="vd-mailer-tag vd-mailer-place-tag">${esc(t(inst.ctx, place))}</span>`);
            if (inst.view === 'snoozed' && new Date(item.snoozed_until) > new Date()) out.push(`<span class="vd-mailer-file-tag">${icon('snooze', 13)}<span>${esc(whole(item.snoozed_until))}</span></span>`);
            return out.length ? `<div class="vd-mailer-thread-chips">${out.join('')}</div>` : '';
        }

        function rowHTML(item) {
            const account = inst.app.accountOf(item);
            const accountName = !inst.accountId && account ? (account.name || account.address) : '';
            const sender = inst.app.identity(item) || t(inst.ctx, 'unknown_sender');
            const can = capability => inst.app.can(item, capability);
            const when = item.last_message_at || item.date;
            const size = Number(item.conversation_count ?? item.count ?? item.message_count) || 0;
            const action = (id, name, capability) => can(capability)
                ? `<button type="button" tabindex="-1" class="vd-mailer-icon-button" data-row-action="${id}" title="${esc(inst.actions.label(id))}" aria-label="${esc(inst.actions.label(id))}">${icon(name, 17)}</button>` : '';
            return `<div class="vd-mailer-thread" role="row" data-thread-id="${esc(item.id)}" tabindex="-1" draggable="${!inst.state.readonly}" aria-label="${esc(t(inst.ctx, 'open_message_label', { subject: item.subject || t(inst.ctx, 'no_subject'), from: sender }))}">
                <div class="vd-mailer-thread-picture" role="gridcell">${V.avatar(sender, { square: !V.isPerson(item.from), account: accountName ? account : null })}
                    <label class="vd-mailer-thread-check"><input type="checkbox" data-select-thread="${esc(item.id)}" value="${esc(item.id)}" aria-label="${esc(t(inst.ctx, 'select_message'))}" tabindex="-1"></label></div>
                <div class="vd-mailer-thread-copy" role="gridcell">
                    <div class="vd-mailer-thread-line"><b title="${esc(sender)}">${esc(sender)}</b>${accountName ? `<small class="vd-mailer-thread-account">${esc(accountName)}</small>` : ''}${size > 1 ? `<small class="vd-mailer-thread-size">${size}</small>` : ''}
                        <button type="button" tabindex="-1" class="vd-mailer-star" data-star-thread="${esc(item.id)}" aria-pressed="false" ${can('star') ? '' : 'disabled'}>${icon('star', 15)}</button>
                        <time title="${esc(whole(when))}">${esc(stamp(when))}</time></div>
                    <strong>${esc(item.subject || t(inst.ctx, 'no_subject'))}</strong>
                    <p>${esc(item.preview || item.snippet || '')}</p>${chips(item)}
                </div>
                <div class="vd-mailer-row-actions" role="gridcell">${action('archive', 'archive', 'archive')}${action('trash', 'trash', 'trash')}${action('snooze', 'snooze', 'read')}${action('mark_read', 'read', 'read_state')}${action('mark_unread', 'unread', 'read_state')}</div>
            </div>`;
        }

        function groupHTML(group) {
            return `<div class="vd-mailer-group" role="presentation"><span>${esc(group.label)}</span></div>`;
        }

        function threadEntries() {
            const words = { week: t(inst.ctx, 'list_week'), lastweek: t(inst.ctx, 'list_lastweek') };
            const out = [];
            let last = '';
            for (const item of inst.threads) {
                const group = V.dayGroup(item.last_message_at || item.date, { locale: locale(), timezone: inst.state.timezone, words });
                if (group.key && group.key !== last) out.push({ key: 'group:' + group.key, html: groupHTML(group) });
                last = group.key;
                out.push({ key: item.id, html: rowHTML(item) });
            }
            return out;
        }

        function draftHTML(draft) {
            return `<div class="vd-mailer-thread vd-mailer-draft-item" role="row" data-draft-id="${esc(draft.id)}"><div role="gridcell"><button type="button" data-edit-draft="${esc(draft.id)}">
                <span class="vd-mailer-thread-line"><b>${esc(recipients(draft.to) || t(inst.ctx, 'list_no_recipient'))}</b><time>${esc(stamp(draft.updated_at || draft.created_at))}</time></span>
                <strong>${esc(draft.subject || t(inst.ctx, 'list_untitled'))}</strong><p>${esc(draft.text || '')}</p></button></div></div>`;
        }

        const OUTBOX_REASONS = {
            account_unavailable: 'outbox_why_account', message_too_large: 'outbox_why_size', attachment_unavailable: 'outbox_why_attachment',
            provider_rejected: 'outbox_why_rejected', transport_unknown: 'outbox_why_unconfirmed', unconfirmed_send: 'outbox_why_unconfirmed'
        };

        function outboxDiagnostics(item) {
            const words = [];
            if (item.error || ['failed', 'unknown'].includes(item.status)) words.push(OUTBOX_REASONS[item.error] || (item.status === 'unknown' ? 'outbox_why_unconfirmed' : 'outbox_why_other'));
            if (item.append_error) words.push('outbox_why_copy');
            return words.map(key => `<p>${esc(t(inst.ctx, key))}</p>`).join('');
        }

        function outboxHTML(item) {
            const draft = inst.outboxDrafts.get(item.draft_id);
            const button = (attribute, key) => `<button type="button" class="vd-mailer-button" ${attribute}="${esc(item.id)}" ${inst.state.readonly ? 'disabled' : ''}>${esc(t(inst.ctx, key))}</button>`;
            return `<div class="vd-mailer-thread" role="row" data-outbox-id="${esc(item.id)}"><div class="vd-mailer-outbox-item" role="gridcell">
                <div class="vd-mailer-thread-line"><b>${esc(item.status === 'unknown' ? t(inst.ctx, 'outbox_unknown') : t(inst.ctx, 'outbox_' + item.status))}</b><time>${esc(stamp(item.status === 'scheduled' ? item.send_at : item.updated_at || item.created_at))}</time></div>
                ${draft ? `<strong>${esc(draft.subject || t(inst.ctx, 'list_untitled'))}</strong><p>${esc(recipients(draft.to) || t(inst.ctx, 'list_no_recipient'))}</p>` : ''}${outboxDiagnostics(item)}
                ${item.status === 'failed' ? button('data-retry', 'retry_send') : ''}${['scheduled', 'sending'].includes(item.status) ? button('data-cancel-send', 'cancel_send') : ''}
            </div></div>`;
        }

        const state = (key, html) => [{ key: 'state:' + key, html }];
        const empty = options => V.emptyState(esc, options);

        function entries() {
            if (inst.loading) return inst.showSkeleton ? state('loading', V.skeleton(8)) : [];
            if (inst.loadError) return state('error', `<div class="vd-mailer-empty" role="alert"><span class="vd-mailer-empty-badge" aria-hidden="true">${icon('warning', 28)}</span>
                <b>${esc(t(inst.ctx, 'load_failed'))}</b><button type="button" class="vd-mailer-button" data-do="reload">${esc(t(inst.ctx, 'retry'))}</button></div>`);
            if (inst.view === 'drafts') {
                const list = inst.drafts.filter(draft => !inst.accountId || draft.account_id === inst.accountId);
                return list.length ? list.map(draft => ({ key: draft.id, html: draftHTML(draft) }))
                    : state('empty', empty({ title: t(inst.ctx, 'empty_title'), hint: t(inst.ctx, 'empty_view_drafts') }));
            }
            if (inst.view === 'outbox') {
                return inst.outbox.length ? inst.outbox.map(item => ({ key: item.id, html: outboxHTML(item) }))
                    : state('empty', empty({ title: t(inst.ctx, 'empty_title'), hint: t(inst.ctx, 'empty_view_outbox') }));
            }
            if (inst.threads.length) return threadEntries();
            if (searching()) return state('none', empty({ icon: '⌕', title: t(inst.ctx, 'filter_no_results'), action: 'clear-search', actionLabel: t(inst.ctx, 'clear_search') }));
            return state('empty', inst.home.zero());
        }

        // Selection, cursor and open mail change often, so they are set on the kept rows.
        function decorate() {
            const threads = new Map(inst.threads.map(item => [item.id, item]));
            const nodes = rows.querySelectorAll('[data-thread-id]');
            const cursor = threads.has(inst.cursorId) ? inst.cursorId : inst.threads[0]?.id;
            for (const node of nodes) {
                const id = node.dataset.threadId, item = threads.get(id);
                if (!item) continue;
                const checked = inst.selected.has(id), unread = !!(item.unread_count || item.unread);
                node.classList.toggle('is-checked', checked);
                node.classList.toggle('is-unread', unread);
                node.classList.toggle('is-starred', !!item.starred);
                node.classList.toggle('is-selected', id === inst.activeThread);
                node.setAttribute('aria-selected', String(checked));
                node.setAttribute('aria-current', String(id === inst.activeThread));
                node.tabIndex = id === cursor ? 0 : -1;
                const box = node.querySelector('[data-select-thread]');
                box.checked = checked;
                box.disabled = !!(inst.state.readonly || inst.bulkBusy);
                const star = node.querySelector('[data-star-thread]');
                star.setAttribute('aria-pressed', String(!!item.starred));
                star.setAttribute('aria-label', inst.actions.label(item.starred ? 'unstar' : 'star'));
                const read = node.querySelector('[data-row-action="mark_read"]'), mark = node.querySelector('[data-row-action="mark_unread"]');
                if (read) read.hidden = !unread;
                if (mark) mark.hidden = unread;
                node.classList.toggle('is-new', !!inst.newRows?.has(id));
                if (inst.returned?.has(id)) node.classList.add('is-returned');
            }
            root.classList.toggle('has-selection', !!inst.selected.size);
        }

        function paintFooter() {
            const list = special() ? (inst.view === 'drafts' ? inst.drafts : inst.outbox) : inst.threads;
            const total = Number(inst.total) || 0;
            footer.querySelector('[data-list-count]').textContent = inst.loading || inst.loadError || !list.length ? ''
                : !special() && !inst.remoteSearch && total > list.length ? t(inst.ctx, 'loaded_count', { count: list.length, total })
                    : t(inst.ctx, 'messages_count', { count: list.length });
            const notice = footer.querySelector('[data-search-notice]');
            const result = inst.searchResult;
            notice.textContent = special() || !searching() || inst.loading || !result ? ''
                : result.scope === 'provider' ? t(inst.ctx, result.partial ? 'provider_search_partial' : 'provider_search_notice') : t(inst.ctx, 'local_search_notice');
            const provider = footer.querySelector('[data-provider-search]');
            provider.hidden = special() || !inst.app.providerEligible() || !!Object.keys(inst.filters).length || inst.oldestFirst;
            provider.setAttribute('aria-pressed', String(!!inst.remoteSearch));
            provider.disabled = !!inst.loadingRemote;
            const more = footer.querySelector('[data-load-more]');
            const next = inst.view === 'outbox' ? inst.outboxHasMore : inst.view !== 'drafts' && !!inst.nextCursor;
            more.hidden = !next || inst.loading;
            more.disabled = !!inst.loadingMore;
        }

        function paintList() {
            const items = entries();
            reconcile(rows, items, keyed, inst.leaving);
            decorate();
            inst.leaving = null;
            inst.returned = null;
            const fresh = inst.newRows?.size || 0;
            if (fresh && scroller.scrollTop > 40) {
                inst.arrived = (inst.arrived || 0) + fresh;
                newPill.textContent = tn(inst.ctx, 'list_new', inst.arrived);
                newPill.hidden = false;
            }
            inst.newRows = null;
            paintFooter();
        }

        // ---- selection ------------------------------------------------------------------------

        function buildBar() {
            const button = id => `<span><button type="button" class="vd-mailer-icon-button" data-action="${id}" disabled>${icon(inst.actions.icon(id))}</button></span>`;
            bar.innerHTML = `<label class="vd-mailer-select-all"><input type="checkbox" data-select-all><span data-selection-count aria-live="polite"></span></label>
                <div class="vd-mailer-selection-actions">${BAR.flat().map(button).join('')}
                <button type="button" class="vd-mailer-icon-button" data-do="selection-more" aria-haspopup="menu" title="${esc(t(inst.ctx, 'list_more'))}" aria-label="${esc(t(inst.ctx, 'list_more'))}">${icon('more')}</button>
                <button type="button" class="vd-mailer-icon-button" data-do="selection-close" title="${esc(t(inst.ctx, 'list_clear_selection'))}" aria-label="${esc(t(inst.ctx, 'list_clear_selection'))}">${icon('close')}</button></div>`;
            bar.querySelector('[data-select-all]').setAttribute('aria-label', t(inst.ctx, 'select_all'));
        }

        function paintSelection() {
            if (!bar.firstChild) buildBar();
            const ids = [...inst.selected];
            const list = inst.threads.filter(item => inst.selected.has(item.id));
            const inBar = !special() && ids.length > 0;
            const active = bar.contains(document.activeElement);
            bar.hidden = !inBar;
            const all = bar.querySelector('[data-select-all]');
            all.disabled = inst.state.readonly || special() || !inst.threads.length || !!inst.bulkBusy;
            all.checked = inst.threads.length > 0 && ids.length === inst.threads.length;
            all.indeterminate = ids.length > 0 && !all.checked;
            bar.querySelector('[data-selection-count]').textContent = ids.length ? t(inst.ctx, 'selected_count', { count: ids.length }) : t(inst.ctx, 'no_selection');
            for (const pair of BAR) {
                const states = pair.map(id => inst.actions.status(id, list));
                // One button of a pair is shown: the first that would change something.
                const shown = states.findIndex(status => !status.hidden);
                pair.forEach((id, index) => {
                    const button = bar.querySelector(`[data-action="${id}"]`), status = states[index];
                    const enabled = status.enabled && !inst.bulkBusy;
                    button.disabled = !enabled;
                    button.parentElement.hidden = index !== Math.max(0, shown);
                    const label = inst.actions.label(id), key = inst.actions.key(id);
                    button.setAttribute('aria-label', label);
                    button.parentElement.title = enabled || !status.reason ? label + (key ? ` (${key})` : '') : `${label}: ${status.reason}`;
                });
            }
            if (active && !inBar) focusCursor();
        }

        function toggle(id, range) {
            if (inst.state.readonly || inst.bulkBusy || special()) return;
            const end = inst.threads.findIndex(item => item.id === id);
            if (end < 0) return;
            const start = range ? inst.threads.findIndex(item => item.id === inst.selectionAnchor) : -1;
            const select = !inst.selected.has(id);
            const items = start < 0 ? [inst.threads[end]] : inst.threads.slice(Math.min(start, end), Math.max(start, end) + 1);
            for (const item of items) {
                if (select) inst.selected.add(item.id);
                else inst.selected.delete(item.id);
            }
            inst.selectionAnchor = id;
            inst.cursorId = id;
            decorate();
            paintSelection();
        }

        function selectAll(on) {
            if (inst.state.readonly || inst.bulkBusy || special()) return;
            inst.selectionAnchor = '';
            inst.selected = new Set(on ? inst.threads.map(item => item.id) : []);
            decorate();
            paintSelection();
        }

        // ---- cursor ---------------------------------------------------------------------------

        const rowNode = id => id ? rows.querySelector(`[data-thread-id="${V.cssEscape(id)}"]`) : null;

        function focusCursor() {
            const node = rowNode(inst.cursorId) || rows.querySelector('[data-thread-id], [data-edit-draft], button');
            (node || scroller).focus({ preventScroll: true });
            node?.scrollIntoView?.({ block: 'nearest' });
        }

        function moveCursor(delta) {
            if (!scroller.offsetParent || !inst.threads.length || special()) return false;
            const active = document.activeElement?.closest?.('[data-thread-id]')?.dataset.threadId;
            const from = inst.threads.findIndex(item => item.id === (active || inst.cursorId));
            const next = from < 0 ? (delta > 0 ? 0 : inst.threads.length - 1)
                : V.clamp(active ? from + delta : from, 0, inst.threads.length - 1);
            inst.cursorId = inst.threads[next].id;
            decorate();
            focusCursor();
            return true;
        }

        function scrollTop() {
            scroller.scrollTop = 0;
            newPill.hidden = true;
            inst.arrived = 0;
        }

        // ---- menus ----------------------------------------------------------------------------

        function listMenu(anchor) {
            const items = [];
            if (!special()) {
                for (const order of ['newest', 'oldest']) items.push({ id: order, label: t(inst.ctx, 'sort_' + order), checked: inst.oldestFirst === (order === 'oldest'), hook: `data-sort-order="${order}"`, action: () => inst.app.search({ oldestFirst: order === 'oldest' }) });
                items.push({ separator: true });
            }
            items.push({ id: 'density', label: t(inst.ctx, 'density_compact'), checked: inst.density === 'compact', hook: 'data-density-toggle', action: () => inst.workflow.toggleDensity(inst) });
            if (!special()) {
                const unread = inst.threads.filter(item => (item.unread || item.unread_count) && inst.app.can(item, 'read_state'));
                items.push({ separator: true },
                    { id: 'select', label: t(inst.ctx, 'select_all'), mailerIcon: 'check', disabled: inst.state.readonly || !inst.threads.length, action: () => selectAll(true) },
                    { id: 'read-all', label: t(inst.ctx, 'list_mark_all_read'), mailerIcon: 'read', disabled: !unread.length, action: () => inst.actions.run('mark_read', unread.map(item => item.id)) });
            }
            if (root.clientWidth < 720) items.push({ separator: true },
                { id: 'refresh', label: t(inst.ctx, 'refresh'), mailerIcon: 'refresh', hook: 'data-do="refresh"', action: () => inst.app.refresh(false) },
                { id: 'settings', label: t(inst.ctx, 'settings'), mailerIcon: 'settings', action: () => inst.settings.show() });
            inst.layer.menu(anchor, items, { label: t(inst.ctx, 'list_more'), placement: 'bottom-end' });
        }

        // Actions on a row apply to the whole selection when the row belongs to it.
        const targets = id => inst.selected.has(id) ? [...inst.selected] : [id];

        function rowAction(kind, ids, anchor) {
            if (PICKED.has(kind)) inst.actions.pick(kind, ids, anchor);
            else inst.actions.run(kind, ids);
        }

        // ---- events ---------------------------------------------------------------------------

        const draft = id => inst.drafts.find(item => item.id === id);
        inst.hooks.on('click', '[data-thread-id]', (event, node) => {
            const id = node.dataset.threadId;
            if (event.ctrlKey || event.metaKey) { toggle(id, false); return; }
            if (event.shiftKey && inst.selected.size) { toggle(id, true); return; }
            inst.cursorId = id;
            inst.app.openThread(id);
        });
        inst.hooks.on('click', '.vd-mailer-thread-check', () => {});
        inst.hooks.on('click', '[data-select-thread]', (event, node) => toggle(node.value, event.shiftKey));
        inst.hooks.on('click', '[data-star-thread]', (event, node) => {
            const on = node.getAttribute('aria-pressed') !== 'true';
            inst.actions.run(on ? 'star' : 'unstar', [node.dataset.starThread]);
            if (on) window.MailerFeedback.sparks(node);
        });
        inst.hooks.on('click', '[data-row-action]', (event, node) => rowAction(node.dataset.rowAction, [node.closest('[data-thread-id]').dataset.threadId], node));
        inst.hooks.on('keydown', '[data-thread-id]', (event, node) => {
            if (!['Enter', ' '].includes(event.key) || event.target !== node) return false;
            event.preventDefault();
            inst.app.openThread(node.dataset.threadId, { focus: true });
        });
        inst.hooks.on('focusin', '[data-thread-id]', (event, node) => {
            if (inst.cursorId === node.dataset.threadId) return;
            inst.cursorId = node.dataset.threadId;
            for (const other of rows.querySelectorAll('[data-thread-id]')) other.tabIndex = other === node ? 0 : -1;
        });
        inst.hooks.on('contextmenu', '[data-thread-id]', (event, node) => {
            const id = node.dataset.threadId;
            const items = inst.actions.menu(targets(id), node);
            if (!items.length) return;
            window.MailerPopover.contextMenu(inst, event, items, node);
        });
        inst.hooks.on('change', '[data-select-all]', (event, node) => selectAll(node.checked));
        inst.hooks.on('click', '[data-action]', (event, node) => rowAction(node.dataset.action, [...inst.selected], node));
        inst.hooks.on('click', '[data-do="selection-more"]', (event, node) => inst.layer.menu(node, inst.actions.menu([...inst.selected], node), { label: t(inst.ctx, 'list_more'), placement: 'top-end' }));
        inst.hooks.on('click', '[data-do="selection-close"]', () => { selectAll(false); focusCursor(); });
        inst.hooks.on('click', '[data-list-more]', (event, node) => listMenu(node));
        inst.hooks.on('click', '[data-quick-filter]', (event, node) => {
            const filters = Object.assign({}, inst.filters), field = node.dataset.quickFilter;
            if (filters[field]) delete filters[field]; else filters[field] = true;
            inst.app.search({ filters });
        });
        inst.hooks.on('click', '[data-quick-all]', () => {
            const filters = Object.assign({}, inst.filters);
            for (const [field] of QUICK) delete filters[field];
            inst.app.search({ filters });
        });
        inst.hooks.on('click', '[data-load-more]', () => { if (!inst.loadingMore) inst.app.loadCurrent(true); });
        inst.hooks.on('click', '[data-provider-search]', () => { inst.app.search({ remote: !inst.remoteSearch }); });
        inst.hooks.on('click', '[data-do="reload"]', () => { inst.app.refresh(false); });
        inst.hooks.on('click', '[data-new-mail]', () => { scrollTop(); inst.cursorId = inst.threads[0]?.id || ''; decorate(); focusCursor(); });
        inst.hooks.on('click', '[data-edit-draft]', (event, node) => {
            const found = draft(node.dataset.editDraft);
            if (found) inst.app.openCompose({ draft: found, accountId: found.account_id });
        });
        inst.hooks.on('click', '[data-retry]', (event, node) => inst.app.retryOutbox(node.dataset.retry));
        inst.hooks.on('click', '[data-cancel-send]', (event, node) => inst.app.cancelOutbox(node.dataset.cancelSend));

        const onScroll = () => {
            listHead.classList.toggle('is-scrolled', scroller.scrollTop > 0);
            if (scroller.scrollTop <= 4) { newPill.hidden = true; inst.arrived = 0; }
        };
        scroller.addEventListener('scroll', onScroll, { passive: true });
        // Loads the next page well before the end; the button stays for keyboard and screen reader.
        const end = window.IntersectionObserver && new IntersectionObserver(found => {
            if (!found.some(entry => entry.isIntersecting) || inst.loading || inst.loadingMore || inst.loadError || !inst.state) return;
            if (inst.view === 'outbox' ? inst.outboxHasMore : inst.view !== 'drafts' && inst.nextCursor) inst.app.loadCurrent(true);
        }, { root: scroller, rootMargin: '0px 0px 600px 0px' });
        end?.observe(footer);
        inst.cleanups.push(() => { end?.disconnect(); scroller.removeEventListener('scroll', onScroll); });

        inst.paint.set('head', paintHead);
        inst.paint.set('list', paintList);
        inst.paint.set('selection', paintSelection);

        return { focusCursor, moveCursor, rowNode, toggle, selectAll, scrollTop };
    }

    window.MailerList = { mount, reconcile };
})();
