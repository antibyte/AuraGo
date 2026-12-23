// Mailer rail: account switcher, compose, views, folders per account, labels and the foot line.
(function () {
    'use strict';

    const VIEWS = [['inbox', 'inbox', 'inbox'], ['starred', 'starred', 'star'], ['snoozed', 'snoozed', 'snooze'],
        ['drafts', 'drafts', 'drafts'], ['outbox', 'outbox', 'outbox'], ['all', 'all_mail', 'all']];
    const FOLDER_ICONS = { inbox: 'inbox', sent: 'sent', drafts: 'drafts', archive: 'archive', trash: 'trash', deleted: 'trash', junk: 'junk', spam: 'junk' };
    // Not part of the unread sum of a closed group: nobody waits for an answer there.
    const QUIET_FOLDERS = ['junk', 'spam', 'trash', 'deleted', 'sent', 'drafts'];
    const OPEN_OUTBOX = ['scheduled', 'sending', 'unknown', 'failed'];
    const RELOGIN = ['oauth_reauthorization_required', 'auth_required', 'missing_scope'];
    const SYSTEM_LABEL = /^(?:INBOX|UNREAD|SENT|DRAFT|TRASH|SPAM|IMPORTANT|STARRED|CATEGORY_.*)$/i;
    const CHECK_MS = 1400;

    function mount(inst) {
        const V = window.MailerViews, { esc } = V;
        const t = (ctx, key, vars) => V.t(ctx, key, vars);
        const tn = (ctx, key, count) => V.tn(ctx, key, count);
        const icon = (name, size = 18) => window.MailerIcons.icon(name, size);
        const root = inst.mailerRoot;
        const nav = root.querySelector('[data-folder-nav]');
        const scrim = root.querySelector('.vd-mailer-scrim');
        const head = nav.querySelector('[data-rail-head]'), body = nav.querySelector('[data-rail-body]'), foot = nav.querySelector('[data-rail-foot]');
        const drawn = new Map();
        const narrow = () => root.clientWidth < 1100;      // the rail has no room to stay open
        const phone = () => root.clientWidth < 720;
        let drawerOpener = null, lastSync = '', checkedUntil = 0, checkTimer = 0, swipe = null;

        // Only changed markup is written, and the focused entry gets the focus back.
        function put(node, markup) {
            if (drawn.get(node) === markup) return;
            const active = node.contains(document.activeElement) ? document.activeElement : null;
            const signature = active ? [...active.attributes].filter(attr => attr.name.startsWith('data-'))
                .map(attr => `[${attr.name}="${V.cssEscape(attr.value)}"]`).join('') : '';
            const top = node.scrollTop;
            node.innerHTML = markup;
            drawn.set(node, markup);
            node.scrollTop = top;
            if (signature) node.querySelector(signature)?.focus({ preventScroll: true });
        }

        const accounts = () => inst.state.accounts || [];
        const accountName = account => account.name || account.address || '';
        const scoped = () => accounts().filter(account => !inst.scopeAccountId || account.id === inst.scopeAccountId);
        const broken = () => scoped().filter(account => account.sync_error || account.sync_status === 'error');
        const sum = values => values.every(value => value == null) ? null : values.reduce((total, value) => total + (Number(value) || 0), 0);
        const badge = value => value ? `<small class="vd-mailer-count-badge">${esc(value)}</small>` : '';
        const picture = account => `<span class="vd-mailer-account-picture" style="--c:${V.accountColour(account.id)}" aria-hidden="true">${esc(V.initials(accountName(account)).slice(0, 1))}</span>`;
        const foldersOf = account => (inst.state.folders || []).filter(folder => folder.account_id === account.id && folder.kind !== 'label');
        const accountUnread = account => sum(foldersOf(account).filter(folder => folder.kind === 'inbox')
            .map(folder => inst.app.folderUnread(account.id, folder.id)));
        const groupUnread = account => sum(foldersOf(account).filter(folder => !QUIET_FOLDERS.includes(folder.kind))
            .map(folder => inst.app.folderUnread(account.id, folder.id)));

        function viewCount(id) {
            if (id === 'drafts') {
                const busy = new Set(inst.outbox.filter(item => OPEN_OUTBOX.includes(item.status)).map(item => item.draft_id));
                return inst.drafts.filter(draft => !busy.has(draft.id) && (!inst.scopeAccountId || draft.account_id === inst.scopeAccountId)).length;
            }
            if (id === 'outbox') return inst.outbox.filter(item => OPEN_OUTBOX.includes(item.status)).length;
            if (id === 'inbox') return inst.scopeAccountId ? accountUnread({ id: inst.scopeAccountId }) : inst.app.inboxUnread();
            if (id === 'snoozed') return inst.counts?.snoozed ?? null;
            return null;
        }

        // The number is part of the tooltip, so the icon rail says it too.
        function entry(attributes, iconMarkup, label, count, active, extra = '', tip = label) {
            const title = count ? `${tip} (${count})` : tip;
            return `<button type="button" class="vd-mailer-folder${extra}${active ? ' is-active' : ''}" ${attributes} aria-current="${active ? 'page' : 'false'}" title="${esc(title)}"><span class="vd-mailer-folder-icon" aria-hidden="true">${iconMarkup}</span><span class="vd-mailer-folder-name">${esc(label)}</span>${badge(count)}</button>`;
        }

        function headMarkup() {
            const list = accounts();
            const chosen = list.find(account => account.id === inst.scopeAccountId);
            const stack = (chosen ? [chosen] : list.slice(0, 3)).map(picture).join('');
            const name = chosen ? accountName(chosen) : t(inst.ctx, 'all_accounts');
            const hint = chosen ? chosen.address : list.length ? tn(inst.ctx, 'rail_connected', list.length) : t(inst.ctx, 'no_accounts');
            // A button that cannot act is not shown: read-only, or no account to write from.
            root.classList.toggle('is-unlinked', !list.length);
            const compose = inst.state.readonly || !list.length ? '' : `<button type="button" class="vd-mailer-button vd-mailer-primary vd-mailer-compose-button" data-compose title="${esc(t(inst.ctx, 'compose'))} (C)">
                <span class="vd-mailer-pen" aria-hidden="true">${icon('compose', 18)}<svg viewBox="0 0 24 24"><path pathLength="1" d="M11.500 20.500c2-1.600 3.200 1 5 .2s2-1.200 3.500-.7"/></svg></span><span>${esc(t(inst.ctx, 'compose'))}</span><kbd class="vd-mailer-key" aria-hidden="true">C</kbd></button>`;
            return `<button type="button" class="vd-mailer-account-switch" data-account-picker aria-haspopup="menu" aria-expanded="false" title="${esc(name)}">
                <span class="vd-mailer-account-stack">${stack || `<span class="vd-mailer-account-picture">${icon('user', 14)}</span>`}</span>
                <span class="vd-mailer-account-switch-text"><b>${esc(name)}</b><small>${esc(hint)}</small></span>${icon('chevronDown', 15)}</button>${compose}`;
        }

        function viewsMarkup() {
            return `<div class="vd-mailer-folder-group vd-mailer-view-group" role="group" aria-label="${esc(t(inst.ctx, 'mailboxes'))}">${VIEWS.map(([id, key, name]) => {
                const active = inst.view === id && inst.accountId === inst.scopeAccountId;
                return entry(`data-view="${id}"`, icon(name), t(inst.ctx, key), viewCount(id), active);
            }).join('')}</div>`;
        }

        // Without a stored choice only the group in use (else the first one) is open.
        function groupOpen(account) {
            const stored = inst.prefs.groups[account.id];
            if (stored !== undefined) return !stored;
            const used = scoped().find(item => item.id === inst.accountId) || scoped()[0];
            return used?.id === account.id;
        }

        function accountMarkup(account) {
            const folders = foldersOf(account);
            const inbox = folders.find(folder => folder.kind === 'inbox');
            const open = groupOpen(account), name = accountName(account);
            const own = account.id === inst.accountId && account.id !== inst.scopeAccountId;
            const rows = [];
            // With one account in view the smart inbox above is this very folder.
            if (scoped().length > 1) rows.push(entry(`data-view="inbox" data-account-id="${esc(account.id)}"${inbox ? ` data-drop-folder="${esc(inbox.id)}"` : ''}`,
                icon('inbox'), t(inst.ctx, 'inbox'), inbox ? inst.app.folderUnread(account.id, inbox.id) : null, own && inst.view === 'inbox', ' vd-mailer-subfolder'));
            for (const folder of folders) {
                if (folder === inbox) continue;
                const shown = V.folderName(inst.ctx, folder, inst.state.folders);
                rows.push(entry(`data-folder-id="${esc(folder.id)}" data-account-id="${esc(account.id)}" data-folder-kind="${esc(folder.kind)}"${folder.read_only ? '' : ` data-drop-folder="${esc(folder.id)}"`}`,
                    icon(FOLDER_ICONS[folder.kind] || 'folder'), shown, inst.app.folderUnread(account.id, folder.id), inst.view === 'folder' && folder.id === inst.folderId, ' vd-mailer-subfolder',
                    shown === folder.name ? shown : `${shown} · ${folder.name}`));
            }
            const create = account.capabilities?.includes('folders_create') && !inst.state.readonly && !account.read_only
                ? `<button type="button" class="vd-mailer-icon-button vd-mailer-new-folder" data-create-folder="${esc(account.id)}" title="${esc(t(inst.ctx, 'new_folder'))}" aria-label="${esc(t(inst.ctx, 'new_folder'))}">${icon('plus', 15)}</button>` : '';
            const unread = open ? null : groupUnread(account);
            return `<div class="vd-mailer-account-folder-set${open ? '' : ' is-collapsed'}">
                <div class="vd-mailer-group-head"><button type="button" class="vd-mailer-group-toggle" data-rail-group="${esc(account.id)}" aria-expanded="${open}" title="${esc(unread ? `${name} (${unread})` : name)}"><span class="vd-mailer-account-dot" style="--c:${V.accountColour(account.id)}" aria-hidden="true"></span><span class="vd-mailer-group-name">${esc(name)}</span>${badge(unread)}</button>${create}<span class="vd-mailer-group-chevron" data-rail-chevron="${esc(account.id)}" aria-hidden="true">${icon(open ? 'chevronUp' : 'chevronDown', 14)}</span></div>
                ${open ? `<div role="group" aria-label="${esc(name)}">${rows.join('')}</div>` : ''}</div>`;
        }

        function labelsMarkup() {
            const folders = inst.state.folders || [];
            const labels = (inst.state.labels || []).filter(label => {
                if (inst.scopeAccountId && label.account_id !== inst.scopeAccountId) return false;
                const folder = folders.find(item => item.id === label.folder_id);
                return (folder || label).kind === 'label' && !SYSTEM_LABEL.test(label.id || '') && !SYSTEM_LABEL.test(label.name || '');
            });
            if (!labels.length) return '';
            const twice = new Set(labels.map(label => label.name).filter((name, at, all) => all.indexOf(name) !== at));
            return `<div class="vd-mailer-folder-group vd-mailer-label-group" role="group" aria-label="${esc(t(inst.ctx, 'labels'))}"><p>${esc(t(inst.ctx, 'labels'))}</p>${labels.map(label => {
                const name = label.name || label.id;
                const account = twice.has(label.name) ? accounts().find(item => item.id === label.account_id) : null;
                return entry(`data-folder-id="${esc(label.folder_id)}" data-account-id="${esc(label.account_id)}" data-drop-label="${esc(label.id)}"`,
                    `<span class="vd-mailer-label-dot" style="--c:${V.labelColour(label.folder_id)}"></span>`, name, null,
                    inst.view === 'folder' && label.folder_id === inst.folderId, '', account ? `${name} · ${accountName(account)}` : name);
            }).join('')}</div>`;
        }

        // ---- foot -----------------------------------------------------------------------------

        function syncWords() {
            const { state, at } = inst.sync;
            if (state === 'busy') return t(inst.ctx, 'rail_updating');
            if (state === 'error' || broken().length) return t(inst.ctx, 'rail_sync_failed');
            if (!at) return '';
            const minutes = Math.floor((Date.now() - at) / 60000);
            return minutes < 1 ? t(inst.ctx, 'rail_updated_now') : t(inst.ctx, 'rail_updated_minutes', { count: minutes });
        }

        function buildFoot() {
            const button = attributes => `<button type="button" class="vd-mailer-icon-button" ${attributes}></button>`;
            foot.innerHTML = `<button type="button" class="vd-mailer-sync" data-sync-state><i aria-hidden="true"></i><span role="status"></span></button>
                ${button('data-refresh')}${button('data-open-settings')}${button('data-do="toggle-rail"')}`;
        }

        function face(button, name, label) {
            if (button.dataset.shown !== name) { button.dataset.shown = name; button.innerHTML = icon(name, 17); }
            button.title = label;
            button.setAttribute('aria-label', label);
        }

        function paintFoot() {
            if (!foot.firstElementChild) buildFoot();
            const [sync, refresh, settings, toggleButton] = foot.children;
            const busy = inst.sync.state === 'busy';
            const failed = !busy && (inst.sync.state === 'error' || broken().length > 0);
            // The check answers a press on refresh; background syncs stay quiet.
            const asked = inst.refreshAsked && lastSync === 'busy' && inst.sync.state === 'ok';
            if (inst.sync.state !== 'busy' && lastSync === 'busy') inst.refreshAsked = false;
            if (asked && !window.MailerFeedback.reduced()) {
                checkedUntil = Date.now() + CHECK_MS;
                clearTimeout(checkTimer);
                checkTimer = setTimeout(() => { checkedUntil = 0; paintFoot(); }, CHECK_MS);
            }
            lastSync = inst.sync.state;
            const words = syncWords();
            sync.className = 'vd-mailer-sync is-' + (failed ? 'error' : inst.sync.state);
            sync.title = words;
            sync.querySelector('span').textContent = words;
            sync.tabIndex = failed ? 0 : -1;
            if (failed) { sync.removeAttribute('aria-disabled'); sync.setAttribute('aria-haspopup', 'dialog'); }
            else { sync.setAttribute('aria-disabled', 'true'); sync.removeAttribute('aria-haspopup'); }
            const done = !busy && checkedUntil > Date.now();
            face(refresh, done ? 'check' : 'refresh', t(inst.ctx, 'refresh'));
            refresh.setAttribute('aria-busy', String(busy));
            refresh.classList.toggle('is-done', done);
            face(settings, 'settings', t(inst.ctx, 'settings'));
            const icons = narrow() ? !root.classList.contains('has-open-rail') : inst.prefs.rail === 'icons';
            face(toggleButton, icons ? 'expand' : 'collapse', `${t(inst.ctx, icons ? 'rail_expand' : 'rail_collapse')} ([)`);
        }

        // ---- shape: full, icons or drawer -----------------------------------------------------

        function shape() {
            const open = root.classList.contains('has-open-rail');
            const next = phone() ? 'drawer' : open ? 'overlay' : narrow() || inst.prefs.rail === 'icons' ? 'icons' : 'full';
            if (root.dataset.railShape !== next) root.dataset.railShape = next;
        }

        inst.paint.set('rail', () => {
            shape();
            put(head, headMarkup());
            put(body, viewsMarkup() + scoped().map(accountMarkup).join('') + labelsMarkup());
        });
        inst.paint.set('foot', paintFoot);

        // ---- account switcher -----------------------------------------------------------------

        function accountState(account) {
            const code = account.sync_error || (account.sync_status === 'error' ? 'sync_failed' : '');
            if (!code) return '';
            return t(inst.ctx, RELOGIN.includes(code) ? 'rail_needs_login' : 'rail_sync_failed');
        }

        function accountMenu(anchor) {
            const list = accounts();
            const item = (value, pictureMarkup, name, hint, unread, problem) => `<button type="button" class="vd-mailer-account-item${problem ? ' is-broken' : ''}" role="menuitemradio" aria-checked="${inst.scopeAccountId === value}" tabindex="-1" data-account-option="${esc(value)}">
                <span class="vd-mailer-account-item-picture">${pictureMarkup}</span><span class="vd-mailer-account-item-text"><b title="${esc(name)}">${esc(name)}</b><small title="${esc(problem || hint)}">${esc(problem || hint)}</small></span>
                <em>${unread ? esc(unread) : ''}</em><span class="vd-mailer-account-item-check">${inst.scopeAccountId === value ? icon('check', 16) : ''}</span></button>`;
            const command = (hook, name, label, key) => `<button type="button" class="vd-mailer-option" role="menuitem" tabindex="-1" ${hook}><i>${icon(name)}</i><span>${esc(label)}</span>${key ? `<em><kbd class="vd-mailer-key">${esc(key)}</kbd></em>` : ''}</button>`;
            const all = list.length > 1 ? item('', `<span class="vd-mailer-account-picture is-all" aria-hidden="true">${icon('users', 16)}</span>`, t(inst.ctx, 'all_accounts'), tn(inst.ctx, 'rail_connected', list.length), inst.app.inboxUnread(), '') : '';
            const html = all + list.map(account => item(account.id, picture(account), accountName(account), account.address || '', accountUnread(account), accountState(account))).join('')
                + (list.length ? '<div class="vd-mailer-separator" role="separator"></div>' : '')
                + command('data-do="rail-add-account"', 'plus', t(inst.ctx, 'add_account'))
                + command('data-open-shortcuts', 'help', t(inst.ctx, 'shortcuts_title'), '?');
            const handle = inst.layer.open(anchor, { html, role: 'menu', className: 'vd-mailer-account-menu', label: t(inst.ctx, 'account'), focus: '[aria-checked="true"], button' });
            const node = handle.node;
            if (!node.isConnected) return;
            node.addEventListener('keydown', event => {
                const items = [...node.querySelectorAll('button')], at = items.indexOf(document.activeElement);
                const next = { ArrowDown: items[(at + 1) % items.length], ArrowUp: items[at <= 0 ? items.length - 1 : at - 1], Home: items[0], End: items[items.length - 1] }[event.key];
                if (!next) return;
                event.preventDefault();
                event.stopPropagation();           // the list cursor must not move as well
                next.focus();
            });
        }

        inst.hooks.on('click', '[data-account-option]', (event, node) => {
            const accountId = node.dataset.accountOption;
            inst.layer.close();
            closeDrawer();
            inst.app.changeMailbox({ view: 'inbox', accountId, scope: true });
        });
        inst.hooks.on('click', '[data-do="rail-add-account"]', () => { inst.layer.close(); closeDrawer(); inst.settings.show('accounts'); });

        // ---- the reason of a disturbed connection ---------------------------------------------

        function syncPopover(anchor) {
            const button = (attributes, label, primary) => `<button type="button" class="vd-mailer-button${primary ? ' vd-mailer-primary' : ''}" ${attributes}>${esc(label)}</button>`;
            const rows = broken().map(account => {
                const code = account.sync_error || 'sync_failed';
                const relogin = RELOGIN.includes(code);
                return `<li><span class="vd-mailer-account-dot" style="--c:${V.accountColour(account.id)}" aria-hidden="true"></span><div><b>${esc(accountName(account))}</b>
                    ${relogin ? `<p>${esc(t(inst.ctx, 'sync_help_login'))}</p>` : `<p>${esc(inst.settings.reasonText(code))}</p><p class="vd-mailer-sync-help">${esc(t(inst.ctx, 'sync_help_check'))}</p>`}
                    ${button('data-do="rail-fix"', t(inst.ctx, relogin ? 'sync_login_again' : 'settings'), relogin)}</div></li>`;
            }).join('');
            const plain = rows ? '' : `<li><span class="vd-mailer-sync-mark" aria-hidden="true">${icon('warning', 16)}</span><div><p>${esc(inst.sync.reason || t(inst.ctx, 'load_failed'))}</p><p class="vd-mailer-sync-help">${esc(t(inst.ctx, 'sync_offline'))}</p></div></li>`;
            inst.layer.open(anchor, {
                className: 'vd-mailer-sync-popover', label: t(inst.ctx, 'rail_sync_failed'), placement: 'top-start',
                html: `<h5>${esc(t(inst.ctx, 'rail_sync_failed'))}</h5><ul>${rows}${plain}</ul><div class="vd-mailer-sync-actions">${button('data-do="rail-retry"', t(inst.ctx, 'retry'))}</div>`
            });
        }

        inst.hooks.on('click', '[data-sync-state]', (event, node) => syncPopover(node));
        inst.hooks.on('click', '[data-do="rail-fix"]', () => { inst.layer.close(); closeDrawer(); inst.settings.show('accounts'); });
        inst.hooks.on('click', '[data-do="rail-retry"]', () => { inst.layer.close(); inst.app.refresh(false); });

        // ---- overlay and drawer ---------------------------------------------------------------

        const behind = value => { for (const node of root.querySelectorAll('.vd-mailer-list-panel, .vd-mailer-reader, .vd-mailer-fab')) node.inert = value; };

        // Below 720 px the rail is a drawer; wider windows with the icon rail open it over the list.
        function openDrawer() {
            if (root.classList.contains('has-open-rail')) return;
            drawerOpener = document.activeElement;
            root.classList.add('has-open-rail');
            scrim.hidden = false;
            behind(true);
            shape();
            paintFoot();
            (nav.querySelector('.vd-mailer-folder.is-active') || nav.querySelector('button'))?.focus({ preventScroll: true });
        }

        function closeDrawer() {
            if (!root.classList.contains('has-open-rail')) return false;
            const owned = nav.contains(document.activeElement) || document.activeElement === document.body;
            root.classList.remove('has-open-rail');
            scrim.hidden = true;
            nav.style.translate = '';
            behind(false);
            shape();
            paintFoot();
            if (owned) {
                if (drawerOpener?.isConnected && drawerOpener !== document.body) drawerOpener.focus({ preventScroll: true });
                if (!root.contains(document.activeElement) || nav.contains(document.activeElement)) root.focus({ preventScroll: true });
            }
            return true;
        }

        function toggle() {
            if (narrow()) { if (!closeDrawer()) openDrawer(); return; }
            const next = inst.prefs.rail === 'icons' ? 'full' : 'icons';
            closeDrawer();
            inst.workflow.writePrefs(inst, { rail: next });
            root.dataset.rail = next;
            shape();
            paintFoot();
        }

        // Tab stays inside the open drawer.
        inst.hooks.on('keydown', '[data-folder-nav]', event => {
            if (event.key !== 'Tab' || !root.classList.contains('has-open-rail')) return false;
            const items = [...nav.querySelectorAll('button:not([disabled]):not([tabindex="-1"])')].filter(node => node.getClientRects().length);
            const edge = event.shiftKey ? items[0] : items[items.length - 1];
            if (document.activeElement !== edge) return false;
            event.preventDefault();
            (event.shiftKey ? items[items.length - 1] : items[0]).focus();
        });

        // The drawer follows a finger to the left and closes when pulled far enough.
        function swipeStart(event) {
            if (event.pointerType !== 'touch' || !root.classList.contains('has-open-rail')) return;
            swipe = { id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, on: false };
        }
        function swipeMove(event) {
            if (!swipe || event.pointerId !== swipe.id) return;
            const dx = event.clientX - swipe.x;
            if (!swipe.on && (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(event.clientY - swipe.y))) return;
            swipe.on = true;
            swipe.dx = Math.min(0, dx);
            nav.style.translate = swipe.dx + 'px';
        }
        function swipeEnd(event) {
            if (!swipe || event.pointerId !== swipe.id) return;
            const { dx, on } = swipe;
            swipe = null;
            nav.style.translate = '';
            if (on && dx < -70) closeDrawer();
        }
        const touches = [[nav, 'pointerdown', swipeStart], [scrim, 'pointerdown', swipeStart], [root, 'pointermove', swipeMove], [root, 'pointerup', swipeEnd], [root, 'pointercancel', swipeEnd]];
        for (const [node, type, handler] of touches) node.addEventListener(type, handler);

        function dropTarget(node) {
            const target = node?.closest?.('[data-drop-folder], [data-drop-label], [data-view="starred"], [data-view="snoozed"]');
            if (!target || !nav.contains(target)) return null;
            const data = target.dataset;
            if (data.dropFolder) return { node: target, kind: 'move', accountId: data.accountId, folderId: data.dropFolder, folderKind: data.folderKind || 'inbox' };
            if (data.dropLabel) return { node: target, kind: 'label_add', accountId: data.accountId, labelId: data.dropLabel };
            return { node: target, kind: data.view === 'starred' ? 'star' : 'snooze' };
        }

        // ---- events ---------------------------------------------------------------------------

        const choose = options => { closeDrawer(); inst.app.changeMailbox(options); };
        inst.hooks.on('click', '[data-view]', (event, node) => {
            if (!nav.contains(node)) return false;
            choose({ view: node.dataset.view, folderId: '', accountId: node.dataset.accountId || inst.scopeAccountId, labelId: '' });
        });
        inst.hooks.on('click', '[data-folder-id]', (event, node) => {
            if (!nav.contains(node)) return false;
            choose({ view: 'folder', folderId: node.dataset.folderId, accountId: node.dataset.accountId || '', labelId: '' });
        });
        function toggleGroup(id) {
            const account = accounts().find(item => item.id === id);
            if (!account) return;
            inst.workflow.writePrefs(inst, { groups: Object.assign({}, inst.prefs.groups, { [id]: groupOpen(account) }) });
            inst.paint.now('rail');
        }
        inst.hooks.on('click', '[data-rail-group]', (event, node) => {
            if (root.dataset.railShape === 'icons') { openDrawer(); return; }
            toggleGroup(node.dataset.railGroup);
        });
        inst.hooks.on('click', '[data-rail-chevron]', (event, node) => toggleGroup(node.dataset.railChevron));
        inst.hooks.on('click', '[data-create-folder]', (event, node) => inst.settings.createFolder(node.dataset.createFolder));
        inst.hooks.on('click', '[data-account-picker]', (event, node) => accountMenu(node));
        inst.hooks.on('click', '[data-do="toggle-rail"]', toggle);
        inst.hooks.on('click', '[data-do="open-rail"]', openDrawer);
        inst.hooks.on('click', '[data-do="close-rail"]', () => { closeDrawer(); });
        inst.hooks.on('click', '[data-refresh]', (event, node) => { if (node.getAttribute('aria-busy') !== 'true') inst.app.refresh(false); });
        inst.hooks.on('click', '[data-open-settings]', () => { closeDrawer(); inst.settings.show(); });

        const clock = setInterval(() => { if (inst.state && !inst.disposed) paintFoot(); }, 30000);
        let width = 0;
        const observer = window.ResizeObserver && new ResizeObserver(() => {
            if (root.clientWidth === width) return;
            width = root.clientWidth;
            if (!narrow()) closeDrawer();
            shape();
            if (inst.state) paintFoot();
        });
        observer?.observe(root);
        // The list of folders fades out at its lower edge while more follows.
        const scroller = nav.querySelector('[data-rail-body]').closest('.vd-mailer-rail-scroll') || body;
        const fade = () => scroller.classList.toggle('has-more', scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight > 1);
        scroller.addEventListener('scroll', fade, { passive: true });
        const grown = window.ResizeObserver && new ResizeObserver(fade);
        grown?.observe(scroller);
        const changed = new MutationObserver(fade);
        changed.observe(scroller, { childList: true, subtree: true });

        const toasts = window.MailerToastPlace.mount(inst);

        inst.cleanups.push(() => {
            toasts.dispose();
            grown?.disconnect();
            changed.disconnect();
            clearInterval(clock);
            clearTimeout(checkTimer);
            observer?.disconnect();
            for (const [node, type, handler] of touches) node.removeEventListener(type, handler);
        });

        return { toggle, openDrawer, closeDrawer, dropTarget, accountMenu };
    }

    // Where the toasts of the window stand: at the foot of the list while list and reader are side
    // by side, else above whatever lies at the bottom. The list keeps that much room to scroll.
    function placeToasts(inst) {
        const root = inst.mailerRoot;
        const toasts = root.querySelector('.vd-mailer-toasts'), panel = root.querySelector('.vd-mailer-list-panel');
        const items = panel.querySelector('.vd-mailer-items'), bulk = panel.querySelector('[data-bulk-tools]');
        const reader = root.querySelector('[data-reader]'), sheet = root.querySelector('[data-settings]');
        const box = node => node && !node.hidden && node.getClientRects().length ? node.getBoundingClientRect() : null;
        let room = 0;
        // How far the top of a bar lies above the foot of the window. Layout positions, so that a
        // bar still sliding in counts where it will stand.
        const above = (node, frame, scale) => {
            const parent = node.offsetParent;
            if (!parent) return 0;
            return (frame.bottom - parent.getBoundingClientRect().bottom) / scale + parent.clientHeight - node.offsetTop;
        };

        function place() {
            const frame = root.getBoundingClientRect();
            if (!frame.width) return;
            const scale = frame.width / root.offsetWidth, single = root.clientWidth < 720;
            // Without an account the list column has no width; the toasts then take the whole window.
            const found = sheet.hidden ? box(panel) : null, list = found && found.width > 1 ? found : null, bar = list && box(bulk);
            let left = 0, width = root.clientWidth, bottom = 22;
            if (!single && list) {
                left = (list.left - frame.left) / scale;
                width = list.width / scale;
                bottom = (bar ? above(bulk, frame, scale) : (frame.bottom - list.bottom) / scale) + 12;
            } else if (sheet.hidden) {
                for (const node of [reader.querySelector('[data-reader-bar]'), bulk, root.querySelector('.vd-mailer-fab')]) {
                    if (box(node)) bottom = Math.max(bottom, above(node, frame, scale) + 12);
                }
            }
            toasts.style.left = Math.round(left) + 'px';
            toasts.style.width = Math.round(width) + 'px';
            toasts.style.bottom = Math.round(bottom) + 'px';
            const shown = [...toasts.querySelectorAll('.vd-mailer-toast, .vd-mailer-status:not(:empty), .vd-mailer-ringcard')].some(box);
            let want = shown && list ? toasts.offsetHeight + 12 : 0;
            // Room that is being looked at is not taken away: the rows would jump.
            if (want < room) want = Math.max(want, Math.min(room, Math.ceil(items.scrollTop + items.clientHeight - (items.scrollHeight - room))));
            if (want === room && !want) return;
            room = want;
            items.style.setProperty('--toast-room', room + 'px');
            items.style.scrollPaddingBottom = room ? room + (bar ? 72 : 0) + 'px' : '';
        }

        const mutations = new MutationObserver(place);
        mutations.observe(toasts, { childList: true, subtree: true, attributes: true, characterData: true });
        mutations.observe(root, { attributes: true, attributeFilter: ['class'] });
        mutations.observe(reader, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
        for (const node of [bulk, sheet]) mutations.observe(node, { attributes: true, attributeFilter: ['hidden'] });
        const sizes = window.ResizeObserver && new ResizeObserver(place);
        for (const node of [root, panel, toasts, bulk]) sizes?.observe(node);
        const scrolled = () => { if (room) place(); };
        items.addEventListener('scroll', scrolled, { passive: true });
        place();
        return { dispose: () => { mutations.disconnect(); sizes?.disconnect(); items.removeEventListener('scroll', scrolled); } };
    }

    window.MailerToastPlace = { mount: placeToasts };
    window.MailerRail = { mount };
})();
