// Mailer list: list head, filter pills, keyed rows, selection bar and footer.
(function () {
    'use strict';

    const BAR = [['archive', 'restore'], ['trash', 'delete'], ['junk'], ['snooze', 'unsnooze'], ['move'], ['label_add'], ['mark_read', 'mark_unread'], ['star', 'unstar']];
    // Pairs that stay reachable only through the "more" button, and the order in which others follow them.
    const MENU_ONLY = new Set(['junk', 'star']);
    const GIVE_WAY = ['label_add', 'move', 'mark_read', 'snooze', 'trash'];
    const ROW = [['archive', 'restore'], ['trash', 'delete'], ['snooze', 'unsnooze'], ['mark_read', 'mark_unread']];
    const QUICK = [['unread', 'unread', 'unread'], ['starred', 'starred', 'star'], ['has_attachments', 'list_filter_attachments', 'attach']];
    const PICKED = new Set(['snooze', 'move', 'label_add', 'label_remove']);
    const PLACES = { archive: 'archive', trash: 'trash', deleted: 'trash', junk: 'junk' };
    const IMAGE = /\.(?:png|jpe?g|gif|webp|bmp|heic|heif|avif)$/i;
    const EASE = 'cubic-bezier(.2,.8,.2,1)';

    // A row that comes back or arrives opens the way it closed.
    function expand(node) {
        if (window.MailerFeedback.reduced() || !node.animate || !node.isConnected) return;
        const style = getComputedStyle(node), height = node.offsetHeight;
        node.style.overflow = 'hidden';
        const animation = node.animate([
            { height: '0px', paddingTop: '0px', paddingBottom: '0px', marginBottom: '0px', opacity: 0 },
            { height: height + 'px', paddingTop: style.paddingTop, paddingBottom: style.paddingBottom, marginBottom: style.marginBottom, opacity: 1 }
        ], { duration: 180, easing: EASE });
        animation.onfinish = animation.oncancel = () => { node.style.overflow = ''; };
    }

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
        const fine = () => !window.matchMedia('(pointer: coarse)').matches;
        const stars = new Map();       // thread id -> starred as last painted, for the sparks
        const painted = new WeakSet(); // rows that were on screen before, their pictures turn with motion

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
        const fileTag = text => `<span class="vd-mailer-file-tag" title="${esc(text)}">${icon('attach', 13)}<span>${esc(text)}</span></span>`;
        const other = window.MailerListSpecial.create(inst, { stamp, whole, fileTag });

        // ---- head -----------------------------------------------------------------------------

        const openFolder = () => (inst.state.folders || []).find(folder => folder.id === inst.folderId);

        function viewName() {
            if (inst.view === 'folder') return V.folderName(inst.ctx, openFolder(), inst.state.folders) || t(inst.ctx, 'folders');
            return t(inst.ctx, { all: 'all_mail' }[inst.view] || inst.view);
        }

        function unreadHere() {
            if (inst.view === 'folder') return inst.app.folderUnread(inst.accountId, inst.folderId);
            if (inst.view !== 'inbox') return null;
            if (!inst.accountId) return inst.app.inboxUnread();
            const inbox = inst.state.folders.find(folder => folder.account_id === inst.accountId && folder.kind === 'inbox');
            return inbox ? inst.app.folderUnread(inst.accountId, inbox.id) : null;
        }

        // Long words: the pills give up their icons before they are cut off.
        function fitPills() {
            pills.classList.remove('is-tight');
            if (pills.scrollWidth > pills.clientWidth + 1) pills.classList.add('is-tight');
        }

        function paintHead() {
            const unread = unreadHere();
            const account = inst.accountId && !inst.scopeAccountId ? inst.state.accounts.find(item => item.id === inst.accountId) : null;
            const line = [account ? account.name || account.address : '', unread ? t(inst.ctx, 'list_unread_count', { count: unread }) : ''].filter(Boolean).join(' · ');
            put(title, `<h2 title="${esc((inst.view === 'folder' && openFolder()?.name) || viewName())}">${esc(viewName())}</h2><span title="${esc(line)}">${esc(line)}</span>
                <button type="button" class="vd-mailer-icon-button" data-list-more aria-haspopup="menu" aria-expanded="false" title="${esc(t(inst.ctx, 'list_more'))}" aria-label="${esc(t(inst.ctx, 'list_more'))}">${icon('more')}</button>`);
            const usable = !special() && !inst.remoteSearch;
            pills.hidden = !usable;
            const none = !QUICK.some(([field]) => inst.filters[field]);
            put(pills, `<button type="button" class="vd-mailer-pill" data-quick-all aria-pressed="${none}">${esc(t(inst.ctx, 'list_filter_all'))}</button>${QUICK.map(([field, key, name]) => {
                const fixed = inst.view === field;
                return `<button type="button" class="vd-mailer-pill" data-quick-filter="${field}" aria-pressed="${fixed || !!inst.filters[field]}" ${fixed ? 'disabled' : ''}>${icon(name, 14)}<span>${esc(t(inst.ctx, key))}</span></button>`;
            }).join('')}`);
            fitPills();
        }

        // ---- rows -----------------------------------------------------------------------------

        function fileChips(item) {
            const files = item.attachments || [];
            const count = Math.max(Number(item.attachment_count) || 0, files.length);
            if (!count) return [];
            if (!files.length) return [fileTag(tn(inst.ctx, 'list_attachments', count))];
            if (count > 2 && files.every(file => IMAGE.test(file.filename))) return [fileTag(t(inst.ctx, 'list_images_many', { count }))];
            const out = files.slice(0, 2).map(file => fileTag(file.filename));
            if (count > 2) out.push(`<span class="vd-mailer-file-tag is-more" title="${esc(tn(inst.ctx, 'list_attachments', count))}">+${count - 2}</span>`);
            return out;
        }

        function chips(item, names) {
            const out = fileChips(item);
            // Narrow lists have no room for two file names and a label: they count the files instead.
            const count = Math.max(Number(item.attachment_count) || 0, (item.attachments || []).length);
            const summed = names.length && out.length > 1;
            if (summed) out.push(fileTag(tn(inst.ctx, 'list_attachments', count)).replace('vd-mailer-file-tag', 'vd-mailer-file-tag is-sum'));
            out.push(...names.map(name => `<span class="vd-mailer-tag" style="--c:${V.labelColour(name)}" title="${esc(name)}"><span>${esc(name)}</span></span>`));
            const place = PLACES[inst.queue.pendingKind(item.id)] || (['all', 'starred', 'snoozed'].includes(inst.view) ? PLACES[folderOf(item)?.kind] : '');
            if (place) out.push(`<span class="vd-mailer-tag vd-mailer-place-tag"><span>${esc(t(inst.ctx, place))}</span></span>`);
            if (new Date(item.snoozed_until) > new Date()) {
                const words = t(inst.ctx, 'list_back_at', { time: window.MailerListSpecial.moment(inst, item.snoozed_until) });
                out.unshift(`<span class="vd-mailer-state-tag" title="${esc(words + ' · ' + whole(item.snoozed_until))}">${icon('snooze', 13)}<span>${esc(words)}</span></span>`);
            }
            return out.length ? `<div class="vd-mailer-thread-chips${summed ? ' has-sum' : ''}">${out.join('')}</div>` : '';
        }

        // Compact rows keep the chips as small icons with a number beside the subject.
        function folded(item, names) {
            const count = Math.max(Number(item.attachment_count) || 0, (item.attachments || []).length);
            const files = count ? `<span title="${esc((item.attachments || []).map(file => file.filename).join(', ') || tn(inst.ctx, 'list_attachments', count))}">${icon('attach', 13)}${count}</span>` : '';
            const labels = names.length ? `<span title="${esc(names.join(', '))}">${names.map(name => `<i style="--c:${V.labelColour(name)}"></i>`).join('')}</span>` : '';
            return files || labels ? `<span class="vd-mailer-thread-fold">${labels}${files}</span>` : '';
        }

        // Which of a pair is offered: the first that changes something; a sleeping mail is woken, not put to sleep again.
        function choose(pair, items, states) {
            const sleeping = items.length && items.every(item => new Date(item.snoozed_until) > new Date());
            if (pair[0] === 'snooze' && sleeping && !states[1].hidden) return 1;
            return Math.max(0, states.findIndex(status => !status.hidden));
        }

        // Only one row shows quick actions, so there is one set of buttons and it moves.
        function actionsHTML(item) {
            const unread = !!(item.unread_count || item.unread);
            return ROW.map(pair => {
                const states = pair.map(id => inst.actions.status(id, [item]));
                const read = pair[0] === 'mark_read';
                if (!read && states.every(status => status.hidden)) return '';
                const at = read ? (unread ? 0 : 1) : choose(pair, [item], states);
                const id = pair[at], status = states[at], label = inst.actions.label(id), key = inst.actions.key(id);
                const off = !status.enabled && status.reason;
                return `<button type="button" class="vd-mailer-icon-button" data-row-action="${id}" title="${esc(off ? `${label}: ${status.reason}` : label + (key ? ` (${V.keyName(key)})` : ''))}" aria-label="${esc(label)}" ${off ? 'aria-disabled="true"' : ''}>${icon(inst.actions.icon(id), 17)}</button>`;
            }).join('');
        }

        const actions = document.createElement('div');
        actions.className = 'vd-mailer-row-actions';
        actions.setAttribute('role', 'gridcell');
        let actionsMarkup = '';
        let hoverRow = '', keyRow = '', hoverPicture = '', focusPicture = '';

        function placeActions() {
            const held = actions.contains(document.activeElement) ? actions.closest('[data-thread-id]') : null;
            const row = held || rowNode(hoverRow) || rowNode(keyRow);
            const item = row && !inst.state.readonly && inst.threads.find(entry => entry.id === row.dataset.threadId);
            const old = actions.parentNode;
            if (old && old !== row) old.classList.remove('has-actions');
            if (!item) { actions.remove(); return; }
            const markup = actionsHTML(item);
            if (markup !== actionsMarkup) {
                const focused = actions.contains(document.activeElement) ? document.activeElement.dataset.rowAction : '';
                actions.innerHTML = actionsMarkup = markup;
                if (focused) (actions.querySelector(`[data-row-action="${focused}"]`) || actions.firstElementChild)?.focus({ preventScroll: true });
            }
            if (actions.parentNode !== row) row.append(actions);
            row.classList.add('has-actions');
            // Tab reaches the buttons from the row that has the keyboard, not from a hovered one.
            const reachable = row.dataset.threadId === keyRow;
            for (const button of actions.children) button.tabIndex = reachable ? 0 : -1;
        }

        // The picture is flat at rest; it is three-dimensional only while it turns.
        function turn(picture, on, animate) {
            if (!picture || picture.classList.contains('is-turned') === on) return;
            picture.classList.toggle('is-turned', on);
            if (!animate || window.MailerFeedback.reduced()) { picture.classList.remove('is-turning'); return; }
            picture.classList.add('is-turning');
            clearTimeout(picture._turned);
            picture._turned = setTimeout(() => picture.classList.remove('is-turning'), 240);
        }

        function turnPicture(id) {
            const picture = rowNode(id)?.querySelector('.vd-mailer-thread-picture');
            turn(picture, inst.selected.has(id) || id === hoverPicture || id === focusPicture, true);
        }

        function rowHTML(item) {
            const account = !inst.accountId && inst.state.accounts.length > 1 ? inst.app.accountOf(item) : null;
            const accountName = account ? account.name || account.address : '';
            const sender = inst.app.identity(item) || t(inst.ctx, 'unknown_sender');
            const subject = V.threadSubject(item) || t(inst.ctx, 'list_untitled');
            const full = item.subject || subject;
            const when = item.last_message_at || item.date;
            const size = Number(item.conversation_count ?? item.count ?? item.message_count) || 0;
            const preview = item.preview || item.snippet || '';
            const names = V.labelNames(item, inst.state).slice(0, 2);
            // On touch the star is a mark only; the row has no room for a second target.
            const star = !inst.state.readonly && fine() && inst.app.can(item, 'star')
                ? `<button type="button" tabindex="-1" class="vd-mailer-star" data-star-thread="${esc(item.id)}" aria-pressed="false" hidden>${icon('starFilled', 14)}</button>`
                : `<span class="vd-mailer-star is-fixed" data-star-fixed hidden>${icon('starFilled', 14)}</span>`;
            const box = inst.state.readonly ? '' : `<label class="vd-mailer-thread-check"><input type="checkbox" data-select-thread="${esc(item.id)}" value="${esc(item.id)}" aria-label="${esc(t(inst.ctx, 'list_select_named', { name: sender }))}" tabindex="-1"></label>`;
            return `<div class="vd-mailer-thread" role="row" data-thread-id="${esc(item.id)}" tabindex="-1" draggable="${!inst.state.readonly && fine()}" aria-label="${esc(t(inst.ctx, 'open_message_label', { subject: full, from: sender }))}">
                <div class="vd-mailer-thread-picture" role="gridcell"${accountName ? ` title="${esc(t(inst.ctx, 'list_account', { name: accountName }))}"` : ''}>
                    <span class="vd-mailer-flip">${V.avatar(sender, { square: !V.isPerson(item.from) })}<span class="vd-mailer-flip-check" aria-hidden="true">${icon('check', 20)}</span></span>${box}
                    ${accountName ? `<i class="vd-mailer-thread-account" style="--account:${V.accountColour(account.id)}" aria-hidden="true"></i><span class="vd-mailer-sr">${esc(t(inst.ctx, 'list_account', { name: accountName }))}</span>` : ''}</div>
                <div class="vd-mailer-thread-copy" role="gridcell">
                    <div class="vd-mailer-thread-line"><b title="${esc(sender)}">${esc(sender)}</b>${size > 1 ? `<small class="vd-mailer-thread-size">${size}</small>` : ''}${star}<time title="${esc(whole(when))}">${esc(stamp(when))}</time></div>
                    <div class="vd-mailer-thread-subject"><strong title="${esc(full)}">${esc(subject)}</strong>${folded(item, names)}</div>
                    <p title="${esc(preview)}">${esc(preview)}</p>${chips(item, names)}
                </div>
            </div>`;
        }

        // 2026-12-24 in the user's zone, built from parts: the order of a formatted date differs between engines.
        function dayOf(date) {
            const shape = { timeZone: inst.state.timezone || undefined, year: 'numeric', month: '2-digit', day: '2-digit' };
            const part = Object.fromEntries(V.formatter('en-US', shape).formatToParts(date).map(entry => [entry.type, entry.value]));
            return `${part.year}-${part.month}-${part.day}`;
        }

        // When a sleeping mail comes back: today, tomorrow, the weekday, later the date.
        function returnDay(value) {
            const date = new Date(value);
            if (!value || Number.isNaN(date.getTime())) return { key: '', label: '' };
            const key = dayOf(date), now = Date.now();
            const away = Math.round((Date.parse(key) - Date.parse(dayOf(new Date(now)))) / 86400000);
            const zone = inst.state.timezone || undefined;
            let label;
            if (away <= 0) label = V.dayGroup(new Date(now), { locale: locale(), timezone: zone }).label;
            else if (away === 1) label = t(inst.ctx, 'list_tomorrow');
            else {
                const shape = away < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'long' };
                if (key.slice(0, 4) !== dayOf(new Date(now)).slice(0, 4)) shape.year = 'numeric';
                label = V.formatter(locale(), Object.assign({ timeZone: zone }, shape)).format(date);
            }
            return { key: 'back-' + (away <= 0 ? 'today' : key), label };
        }

        function threadEntries() {
            const words = { week: t(inst.ctx, 'list_week'), lastweek: t(inst.ctx, 'list_lastweek') };
            const out = [];
            let last = '';
            const sleeping = inst.view === 'snoozed';
            const back = item => new Date(item.snoozed_until).getTime() || 0;
            // Sorted in place, so the keys, Shift ranges and the reader walk the same order.
            if (sleeping) inst.threads.sort((a, b) => back(a) - back(b));
            for (const item of inst.threads) {
                const group = sleeping ? returnDay(item.snoozed_until)
                    : V.dayGroup(item.last_message_at || item.date, { locale: locale(), timezone: inst.state.timezone, words });
                if (group.key && group.key !== last) out.push({ key: 'group:' + group.key, html: `<div class="vd-mailer-group" role="presentation"><span>${esc(group.label)}</span></div>` });
                last = group.key;
                out.push({ key: item.id, html: rowHTML(item) });
            }
            return out;
        }

        const state = (key, html) => [{ key: 'state:' + key, html }];

        function entries() {
            if (inst.loading) return inst.showSkeleton ? state('loading', V.skeleton(8)) : [];
            if (inst.loadError) return state('error', other.errorCard(inst.loadError));
            if (inst.view === 'drafts') {
                const list = other.draftEntries();
                return list.length ? list : state('empty', other.emptyDrafts());
            }
            if (inst.view === 'outbox') {
                const list = other.outboxEntries();
                return list.length ? list : state('empty', other.emptyOutbox());
            }
            if (inst.threads.length) return threadEntries();
            if (searching()) return state('none', other.noHit());
            return state('empty', inst.home.zero());
        }

        // Selection, cursor, star and open mail change often, so they are set on the kept rows.
        function decorate() {
            const threads = new Map(inst.threads.map(item => [item.id, item]));
            const cursor = threads.has(inst.cursorId) ? inst.cursorId : inst.threads[0]?.id;
            for (const node of rows.querySelectorAll('[data-thread-id]')) {
                const id = node.dataset.threadId, item = threads.get(id);
                if (!item) continue;
                const checked = inst.selected.has(id), unread = !!(item.unread_count || item.unread), starred = !!item.starred;
                node.classList.toggle('is-checked', checked);
                node.classList.toggle('is-unread', unread);
                node.classList.toggle('is-starred', starred);
                node.classList.toggle('is-selected', id === inst.activeThread);
                node.setAttribute('aria-selected', String(checked));
                node.setAttribute('aria-current', String(id === inst.activeThread));
                if (unread) node.setAttribute('aria-description', t(inst.ctx, 'unread'));
                else node.removeAttribute('aria-description');
                node.tabIndex = id === cursor ? 0 : -1;
                const box = node.querySelector('[data-select-thread]');
                if (box) {
                    box.checked = checked;
                    box.disabled = !!inst.bulkBusy;
                }
                const star = node.querySelector('.vd-mailer-star');
                star.hidden = !starred;
                if (star.tagName === 'BUTTON') {
                    star.setAttribute('aria-pressed', String(starred));
                    const label = inst.actions.label(starred ? 'unstar' : 'star');
                    star.setAttribute('aria-label', label);
                    star.title = label;
                }
                if (starred && stars.get(id) === false) window.MailerFeedback.sparks(star);
                stars.set(id, starred);
                const picture = node.querySelector('.vd-mailer-thread-picture');
                turn(picture, checked || id === hoverPicture || id === focusPicture, painted.has(node));
                painted.add(node);
            }
            placeActions();
            root.classList.toggle('has-selection', !!inst.selected.size);
        }

        function paintFooter() {
            const list = inst.view === 'drafts' ? [...rows.querySelectorAll('[data-draft-id]')] : inst.view === 'outbox' ? inst.outbox : inst.threads;
            const total = Number(inst.total) || 0;
            footer.querySelector('[data-list-count]').textContent = inst.loading || inst.loadError || !list.length ? ''
                : !special() && !inst.remoteSearch && total > list.length ? t(inst.ctx, 'loaded_count', { count: list.length, total })
                    : tn(inst.ctx, inst.view === 'drafts' ? 'list_drafts' : 'list_mails', list.length);
            const notice = footer.querySelector('[data-search-notice]');
            const result = inst.searchResult;
            notice.textContent = special() || !searching() || inst.loading || !result ? ''
                : result.scope === 'provider' ? t(inst.ctx, result.partial ? 'provider_search_partial' : 'provider_search_notice') : t(inst.ctx, 'local_search_notice');
            const provider = footer.querySelector('[data-provider-search]');
            provider.hidden = special() || !inst.app.providerEligible();
            provider.setAttribute('aria-pressed', String(!!inst.remoteSearch));
            provider.disabled = !!inst.loadingRemote;
            const more = footer.querySelector('[data-load-more]');
            const next = inst.view === 'outbox' ? inst.outboxHasMore : inst.view !== 'drafts' && !!inst.nextCursor;
            more.hidden = !next || inst.loading;
            more.disabled = !!inst.loadingMore;
            more.textContent = t(inst.ctx, inst.loadingMore ? 'loading' : 'load_more');
        }

        // The first row that is on screen, so a reload above it can be made up for.
        function anchorRow() {
            if (scroller.scrollTop <= 4) return null;
            const top = scroller.getBoundingClientRect().top;
            const found = [];
            for (const node of rows.children) {
                if (!node.matches('[data-thread-id], [data-draft-id], [data-outbox-id]')) continue;
                const box = node.getBoundingClientRect();
                if (box.bottom <= top) continue;
                found.push({ node, offset: box.top - top });
                if (found.length > 5) break;
            }
            return found;
        }

        function keepPlace(anchors) {
            const kept = anchors?.find(entry => entry.node.isConnected && !entry.node.classList.contains('is-leaving'));
            if (!kept) return;
            const moved = kept.node.getBoundingClientRect().top - scroller.getBoundingClientRect().top - kept.offset;
            if (Math.abs(moved) >= 1) scroller.scrollTop += moved;
        }

        function paintList() {
            const items = entries();
            const anchors = anchorRow();
            const returned = inst.returned, arrived = inst.newRows;
            const atTop = scroller.scrollTop <= 40;
            reconcile(rows, items, keyed, inst.leaving);
            decorate();
            keepPlace(anchors);
            inst.leaving = null;
            inst.returned = null;
            inst.newRows = null;
            for (const id of new Set([...(returned || []), ...(atTop && arrived ? arrived : [])])) {
                const node = rowNode(id);
                if (node) expand(node);
            }
            if (arrived?.size && !atTop) {
                inst.arrived = (inst.arrived || 0) + arrived.size;
                newPill.innerHTML = `${icon('chevronUp', 14)}<span>${esc(tn(inst.ctx, 'list_new', inst.arrived))}</span>`;
                newPill.style.top = listHead.offsetHeight + 6 + 'px';
                newPill.hidden = false;
            }
            paintFooter();
            listHead.classList.toggle('is-scrolled', scroller.scrollTop > 0);
        }

        // ---- selection ------------------------------------------------------------------------

        function buildBar() {
            const button = id => `<span class="vd-mailer-bar-slot"><button type="button" class="vd-mailer-icon-button" data-action="${id}" disabled>${icon(inst.actions.icon(id))}</button></span>`;
            bar.setAttribute('role', 'toolbar');
            bar.innerHTML = `<label class="vd-mailer-select-all"><input type="checkbox" class="vd-mailer-sr" data-select-all><span data-selection-count aria-live="polite"></span></label>
                <div class="vd-mailer-selection-actions">${BAR.map(pair => pair.map(button).join('')).join('')}
                <button type="button" class="vd-mailer-icon-button" data-do="selection-more" aria-haspopup="menu" title="${esc(t(inst.ctx, 'list_more'))}" aria-label="${esc(t(inst.ctx, 'list_more'))}">${icon('more')}</button>
                <span class="vd-mailer-bar-line" aria-hidden="true"></span>
                <button type="button" class="vd-mailer-icon-button" data-do="selection-close" title="${esc(t(inst.ctx, 'list_clear_selection') + ' (Esc)')}" aria-label="${esc(t(inst.ctx, 'list_clear_selection'))}">${icon('close')}</button></div>`;
            bar.querySelector('[data-select-all]').setAttribute('aria-label', t(inst.ctx, 'select_all'));
        }

        // Everything stays in one line: the least used actions move behind "more" first.
        function fitBar() {
            if (bar.hidden) return;
            bar.classList.remove('is-tight');
            const given = [...bar.querySelectorAll('.vd-mailer-bar-slot.is-squeezed')];
            given.forEach(slot => slot.classList.remove('is-squeezed'));
            const over = () => bar.scrollWidth > bar.clientWidth + 1;
            for (const first of GIVE_WAY) {
                if (!over()) return;
                const pair = BAR.find(entry => entry[0] === first);
                for (const id of pair) bar.querySelector(`[data-action="${id}"]`).parentElement.classList.add('is-squeezed');
            }
            if (over()) bar.classList.add('is-tight');
        }

        function paintSelection() {
            if (!bar.firstChild) buildBar();
            const list = inst.threads.filter(item => inst.selected.has(item.id));
            const count = inst.selected.size;
            const inBar = !special() && count > 0;
            const active = bar.contains(document.activeElement);
            bar.hidden = !inBar;
            const all = bar.querySelector('[data-select-all]');
            all.disabled = inst.state.readonly || special() || !inst.threads.length || !!inst.bulkBusy;
            all.checked = inst.threads.length > 0 && count === inst.threads.length;
            all.indeterminate = count > 0 && !all.checked;
            // "All" only means the mails that are loaded, so say so while there are more.
            const partly = all.checked && !!inst.nextCursor && Number(inst.total) > count;
            const words = !count ? t(inst.ctx, 'no_selection')
                : partly ? t(inst.ctx, 'list_selected_of', { count, total: inst.total }) : t(inst.ctx, 'selected_count', { count });
            const text = bar.querySelector('[data-selection-count]');
            text.textContent = words;
            text.dataset.short = partly ? `${count}/${inst.total}` : String(count);
            all.parentElement.title = partly ? t(inst.ctx, 'list_selected_loaded') : all.checked ? t(inst.ctx, 'list_clear_selection') : t(inst.ctx, 'select_all');
            bar.setAttribute('aria-label', words);
            for (const pair of BAR) {
                const states = pair.map(id => inst.actions.status(id, list));
                const shown = choose(pair, list, states);
                pair.forEach((id, index) => {
                    const button = bar.querySelector(`[data-action="${id}"]`), status = states[index];
                    const enabled = status.enabled && !inst.bulkBusy;
                    button.disabled = !enabled;
                    button.parentElement.hidden = index !== shown || MENU_ONLY.has(pair[0]);
                    const label = inst.actions.label(id), key = inst.actions.key(id);
                    button.setAttribute('aria-label', label);
                    button.parentElement.title = enabled || !status.reason ? label + (key ? ` (${V.keyName(key)})` : '') : `${label}: ${status.reason}`;
                });
            }
            fitBar();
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

        // The list stays where it is unless the reader of this asked for the row to be shown.
        function focusCursor(reveal) {
            const node = rowNode(inst.cursorId) || rows.querySelector('[data-thread-id], [data-edit-draft], [data-outbox-id] button, button');
            (node || scroller).focus({ preventScroll: true });
            if (reveal) node?.scrollIntoView?.({ block: 'nearest' });
        }

        function moveSpecial(delta) {
            const stops = [...rows.querySelectorAll('[data-edit-draft], [data-outbox-id]')];
            if (!stops.length) return false;
            const at = stops.findIndex(node => node === document.activeElement || node.contains(document.activeElement));
            const node = stops[at < 0 ? 0 : V.clamp(at + delta, 0, stops.length - 1) || 0];
            if (node.matches('[data-outbox-id]')) node.tabIndex = -1;
            node.focus({ preventScroll: true });
            node.scrollIntoView({ block: 'nearest' });
            return true;
        }

        function moveCursor(delta) {
            if (!scroller.offsetParent) return false;
            if (special()) return moveSpecial(delta);
            if (!inst.threads.length) return false;
            const active = document.activeElement?.closest?.('[data-thread-id]')?.dataset.threadId;
            const from = inst.threads.findIndex(item => item.id === (active || inst.cursorId));
            const next = from < 0 ? (delta > 0 ? 0 : inst.threads.length - 1)
                : Math.max(0, Math.min(inst.threads.length - 1, active ? from + delta : from));
            inst.cursorId = inst.threads[next].id;
            decorate();
            focusCursor(true);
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
            if (!special() && !inst.state.readonly && inst.threads.length) {
                const unread = inst.threads.filter(item => (item.unread || item.unread_count) && inst.app.can(item, 'read_state'));
                const loaded = inst.nextCursor ? t(inst.ctx, 'list_select_loaded', { count: inst.threads.length }) : t(inst.ctx, 'select_all');
                items.push({ separator: true },
                    { id: 'select', label: loaded, mailerIcon: 'check', action: () => { selectAll(true); focusCursor(); } });
                if (unread.length) items.push({ id: 'read-all', label: t(inst.ctx, 'list_mark_all_read'), mailerIcon: 'read', action: () => inst.actions.run('mark_read', unread.map(item => item.id)) });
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

        let touched = false;
        const noteTouch = event => { touched = event.pointerType === 'touch'; };
        scroller.addEventListener('pointerdown', noteTouch, true);

        inst.hooks.on('click', '[data-thread-id]', (event, node) => {
            const id = node.dataset.threadId;
            if (event.ctrlKey || event.metaKey) { toggle(id, false); return; }
            if (event.shiftKey) {
                if (!inst.selected.size) inst.selectionAnchor = inst.activeThread || inst.cursorId;
                toggle(id, true);
                return;
            }
            // While selecting by touch a tap picks, it does not open.
            if (touched && inst.selected.size) { toggle(id, false); return; }
            inst.cursorId = id;
            inst.app.openThread(id);
        });
        inst.hooks.on('click', '.vd-mailer-thread-check', () => {});
        inst.hooks.on('click', '[data-select-thread]', (event, node) => toggle(node.value, event.shiftKey));
        inst.hooks.on('click', '[data-star-thread]', (event, node) => {
            inst.actions.run(node.getAttribute('aria-pressed') === 'true' ? 'unstar' : 'star', [node.dataset.starThread]);
        });
        inst.hooks.on('click', '[data-row-action]', (event, node) => rowAction(node.dataset.rowAction, [node.closest('[data-thread-id]').dataset.threadId], node));
        inst.hooks.on('keydown', '[data-thread-id]', (event, node) => {
            if (!['Enter', ' '].includes(event.key) || event.target !== node) return false;
            event.preventDefault();
            inst.app.openThread(node.dataset.threadId, { focus: true });
        });
        inst.hooks.on('focusin', '[data-thread-id]', (event, node) => {
            const id = node.dataset.threadId, target = event.target;
            const keyboard = target.matches(':focus-visible');
            if (target.matches('[data-select-thread]')) {
                focusPicture = keyboard ? id : '';
                target.closest('.vd-mailer-thread-picture').classList.toggle('is-focused', keyboard);
                turnPicture(id);
            } else if (keyboard) {
                keyRow = id;
                placeActions();
            }
            if (inst.cursorId === node.dataset.threadId) return;
            inst.cursorId = node.dataset.threadId;
            for (const other of rows.querySelectorAll('[data-thread-id]')) other.tabIndex = other === node ? 0 : -1;
        });
        const leftRow = event => {
            const row = event.target.closest?.('[data-thread-id]');
            if (!row) {
                event.target.closest?.('.vd-mailer-thread')?.classList.remove('is-keyed');
                return;
            }
            if (row.contains(event.relatedTarget)) return;
            const id = row.dataset.threadId;
            if (focusPicture === id) {
                focusPicture = '';
                row.querySelector('.vd-mailer-thread-picture').classList.remove('is-focused');
                turnPicture(id);
            }
            if (keyRow === id) keyRow = '';
            // A row that is being redrawn loses the focus for a moment only.
            queueMicrotask(placeActions);
        };
        const keyed_ = event => {
            if (event.target.matches('.vd-mailer-row-open:focus-visible')) event.target.closest('.vd-mailer-thread').classList.add('is-keyed');
        };

        // While the list moves under a resting pointer nothing follows it; that keeps scrolling light.
        let moving = 0, under = null;
        function follow(target) {
            const row = target?.closest?.('[data-thread-id]');
            const id = row?.dataset.threadId || '';
            const picture = id && !inst.state.readonly && target.closest('.vd-mailer-thread-picture') ? id : '';
            if (picture !== hoverPicture) {
                const before = hoverPicture;
                hoverPicture = picture;
                if (before) turnPicture(before);
                if (picture) turnPicture(picture);
            }
            if (id === hoverRow) return;
            hoverRow = id;
            placeActions();
        }
        const pointerOver = event => {
            if (event.pointerType === 'touch') return;
            under = event.target;
            if (!moving) follow(under);
        };
        const pointerGone = () => { under = null; follow(null); };
        const listMoves = () => {
            if (moving) clearTimeout(moving);
            else if (hoverRow || hoverPicture) follow(null);
            moving = setTimeout(() => { moving = 0; if (under?.isConnected) follow(under); }, 120);
        };
        scroller.addEventListener('focusout', leftRow);
        scroller.addEventListener('focusin', keyed_);
        scroller.addEventListener('pointerover', pointerOver);
        scroller.addEventListener('pointerleave', pointerGone);
        scroller.addEventListener('scroll', listMoves, { passive: true });

        inst.hooks.on('contextmenu', '[data-thread-id]', (event, node) => {
            // A long press on touch selects; it must not open a menu as well.
            if (touched && event.button !== 2) { event.preventDefault(); return; }
            const items = inst.actions.menu(targets(node.dataset.threadId), node);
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
        const resized = window.ResizeObserver && new ResizeObserver(() => { fitBar(); fitPills(); });
        resized?.observe(scroller);

        // "Today" becomes "yesterday" at midnight, and scheduled mails move on while somebody looks.
        const dayNow = () => V.formatter('en-CA', { timeZone: inst.state?.timezone || undefined }).format(new Date());
        let day = '';
        const clock = setInterval(() => {
            if (document.hidden || !inst.state) return;
            const now = dayNow();
            if ((day && now !== day) || inst.view === 'outbox') inst.paint.invalidate('list');
            day = now;
        }, 30000);
        inst.cleanups.push(() => {
            clearTimeout(moving);
            scroller.removeEventListener('focusout', leftRow);
            scroller.removeEventListener('focusin', keyed_);
            scroller.removeEventListener('pointerover', pointerOver);
            scroller.removeEventListener('pointerleave', pointerGone);
            scroller.removeEventListener('scroll', listMoves);
            end?.disconnect();
            resized?.disconnect();
            clearInterval(clock);
            scroller.removeEventListener('scroll', onScroll);
            scroller.removeEventListener('pointerdown', noteTouch, true);
        });

        inst.paint.set('head', paintHead);
        inst.paint.set('list', paintList);
        inst.paint.set('selection', paintSelection);

        return { focusCursor, moveCursor, rowNode, toggle, selectAll, scrollTop };
    }

    window.MailerList = { mount, reconcile };
})();
