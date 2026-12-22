// Mailer rail: account switcher, compose, views, folders per account, labels and the foot line.
(function () {
    'use strict';

    const VIEWS = [['inbox', 'inbox', 'inbox'], ['starred', 'starred', 'star'], ['snoozed', 'snoozed', 'snooze'],
        ['drafts', 'drafts', 'drafts'], ['outbox', 'outbox', 'outbox'], ['all', 'all_mail', 'all']];
    const FOLDER_ICONS = { inbox: 'inbox', sent: 'sent', drafts: 'drafts', archive: 'archive', trash: 'trash', deleted: 'trash', junk: 'junk', spam: 'junk', label: 'label' };
    const OPEN_OUTBOX = ['scheduled', 'sending', 'unknown', 'failed'];

    function mount(inst) {
        const V = window.MailerViews, { esc } = V;
        const t = (ctx, key, vars) => V.t(ctx, key, vars);
        const tn = (ctx, key, count) => V.tn(ctx, key, count);
        const icon = (name, size = 18) => window.MailerIcons.icon(name, size);
        const root = inst.mailerRoot;
        const nav = root.querySelector('[data-folder-nav]');
        const head = nav.querySelector('[data-rail-head]'), body = nav.querySelector('[data-rail-body]'), foot = nav.querySelector('[data-rail-foot]');
        const drawn = new Map();
        const narrow = () => root.clientWidth < 1100;      // the rail has no room to stay open
        let drawerOpener = null;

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
        const sum = values => values.every(value => value == null) ? null : values.reduce((total, value) => total + (Number(value) || 0), 0);
        const badge = value => value ? `<small class="vd-mailer-count-badge">${esc(value)}</small>` : '';
        const picture = (account, extra = '') => `<span class="vd-mailer-account-picture${extra}" style="--c:${V.accountColour(account.id)}" aria-hidden="true">${esc(V.initials(accountName(account)).slice(0, 1))}</span>`;
        const accountUnread = account => sum(inst.folders.length || !inst.accountId ? (inst.state.folders || [])
            .filter(folder => folder.account_id === account.id && folder.kind === 'inbox').map(folder => inst.app.folderUnread(account.id, folder.id)) : []);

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

        function entry(attributes, iconName, label, count, active, extra = '') {
            return `<button type="button" class="vd-mailer-folder${extra}${active ? ' is-active' : ''}" ${attributes} aria-current="${active ? 'page' : 'false'}" title="${esc(label)}"><span class="vd-mailer-folder-icon" aria-hidden="true">${iconName}</span><span class="vd-mailer-folder-name">${esc(label)}</span>${badge(count)}</button>`;
        }

        function headMarkup() {
            const list = accounts();
            const chosen = list.find(account => account.id === inst.scopeAccountId);
            const stack = (chosen ? [chosen] : list.slice(0, 3)).map(account => picture(account)).join('');
            const name = chosen ? accountName(chosen) : t(inst.ctx, 'all_accounts');
            const hint = chosen ? chosen.address : tn(inst.ctx, 'rail_connected', list.length);
            return `<button type="button" class="vd-mailer-account-switch" data-account-picker aria-haspopup="menu" aria-expanded="false" title="${esc(name)}">
                <span class="vd-mailer-account-stack">${stack || `<span class="vd-mailer-account-picture">${icon('user', 14)}</span>`}</span>
                <span class="vd-mailer-account-switch-text"><b>${esc(name)}</b><small>${esc(hint)}</small></span>${icon('chevronDown', 16)}</button>
                <button type="button" class="vd-mailer-button vd-mailer-primary vd-mailer-compose-button" data-compose title="${esc(t(inst.ctx, 'compose'))}" ${inst.state.readonly ? 'disabled' : ''}>${icon('compose', 17)}<span>${esc(t(inst.ctx, 'compose'))}</span><kbd class="vd-mailer-key">C</kbd></button>`;
        }

        function viewsMarkup() {
            return `<div class="vd-mailer-folder-group" role="group" aria-label="${esc(t(inst.ctx, 'mailboxes'))}">${VIEWS.map(([id, key, name]) => {
                const active = inst.view === id && inst.accountId === inst.scopeAccountId;
                return entry(`data-view="${id}"`, icon(name), t(inst.ctx, key), viewCount(id), active);
            }).join('')}</div>`;
        }

        function accountMarkup(account) {
            const folders = (inst.state.folders || []).filter(folder => folder.account_id === account.id && folder.kind !== 'label');
            const inbox = folders.find(folder => folder.kind === 'inbox');
            const open = !inst.prefs.groups[account.id];
            const own = account.id === inst.accountId && account.id !== inst.scopeAccountId;
            const rows = [entry(`data-view="inbox" data-account-id="${esc(account.id)}"${inbox ? ` data-drop-folder="${esc(inbox.id)}"` : ''}`,
                icon('inbox'), t(inst.ctx, 'inbox'), inbox ? inst.app.folderUnread(account.id, inbox.id) : null, own && inst.view === 'inbox')];
            for (const folder of folders) {
                if (folder === inbox) continue;
                rows.push(entry(`data-folder-id="${esc(folder.id)}" data-account-id="${esc(account.id)}" data-folder-kind="${esc(folder.kind)}"${folder.read_only ? '' : ` data-drop-folder="${esc(folder.id)}"`}`,
                    icon(FOLDER_ICONS[folder.kind] || 'folder'), folder.name, inst.app.folderUnread(account.id, folder.id), inst.view === 'folder' && folder.id === inst.folderId, ' vd-mailer-subfolder'));
            }
            const create = account.capabilities?.includes('folders_create') && !inst.state.readonly && !account.read_only
                ? `<button type="button" class="vd-mailer-icon-button vd-mailer-new-folder" data-create-folder="${esc(account.id)}" title="${esc(t(inst.ctx, 'new_folder'))}" aria-label="${esc(t(inst.ctx, 'new_folder'))}">${icon('plus', 16)}</button>` : '';
            return `<div class="vd-mailer-account-folder-set${open ? '' : ' is-collapsed'}">
                <div class="vd-mailer-group-head"><button type="button" class="vd-mailer-group-toggle" data-rail-group="${esc(account.id)}" aria-expanded="${open}" title="${esc(accountName(account))}"><span class="vd-mailer-account-dot" style="--c:${V.accountColour(account.id)}" aria-hidden="true"></span><span>${esc(accountName(account))}</span>${icon(open ? 'chevronUp' : 'chevronDown', 16)}</button>${create}</div>
                ${open ? `<div role="group" aria-label="${esc(accountName(account))}">${rows.join('')}</div>` : ''}</div>`;
        }

        function labelsMarkup() {
            const labels = (inst.state.labels || []).filter(label => !inst.scopeAccountId || label.account_id === inst.scopeAccountId)
                .filter(label => !/^(?:INBOX|UNREAD|SENT|DRAFT|TRASH|SPAM|IMPORTANT|STARRED|CATEGORY_.*)$/i.test(label.id || ''));
            if (!labels.length) return '';
            return `<div class="vd-mailer-folder-group vd-mailer-label-group" role="group" aria-label="${esc(t(inst.ctx, 'labels'))}"><p>${esc(t(inst.ctx, 'labels'))}</p>${labels.map(label => {
                const colour = /^#[0-9a-f]{3,8}$/i.test(String(label.color || '')) ? label.color : V.accountColour(label.id);
                return entry(`data-folder-id="${esc(label.folder_id)}" data-account-id="${esc(label.account_id)}" data-drop-label="${esc(label.id)}"`,
                    `<span class="vd-mailer-label-dot" style="--c:${colour}"></span>`, label.name || label.id, null, inst.view === 'folder' && label.folder_id === inst.folderId);
            }).join('')}</div>`;
        }

        function syncWords() {
            const { state, at } = inst.sync;
            if (state === 'busy') return t(inst.ctx, 'rail_updating');
            if (state === 'error') return t(inst.ctx, 'rail_sync_failed');
            if (!at) return '';
            const minutes = Math.floor((Date.now() - at) / 60000);
            return minutes < 1 ? t(inst.ctx, 'rail_updated_now') : t(inst.ctx, 'rail_updated_minutes', { count: minutes });
        }

        function footMarkup() {
            const button = (attributes, name, label) => `<button type="button" class="vd-mailer-icon-button" ${attributes} title="${esc(label)}" aria-label="${esc(label)}">${icon(name)}</button>`;
            const words = syncWords();
            const collapsed = inst.prefs.rail === 'icons';
            return `<button type="button" class="vd-mailer-sync is-${inst.sync.state}" data-sync-state title="${esc(words)}"${inst.sync.state === 'error' ? '' : ' tabindex="-1" aria-disabled="true"'}><i aria-hidden="true"></i><span role="status">${esc(words)}</span></button>
                ${button(`data-refresh aria-busy="${inst.sync.state === 'busy'}"`, 'refresh', t(inst.ctx, 'refresh'))}
                ${button('data-open-settings', 'settings', t(inst.ctx, 'settings'))}
                ${button('data-open-shortcuts', 'help', t(inst.ctx, 'shortcuts_title'))}
                ${button('data-do="toggle-rail"', collapsed ? 'expand' : 'collapse', t(inst.ctx, collapsed ? 'rail_expand' : 'rail_collapse'))}`;
        }

        inst.paint.set('rail', () => {
            put(head, headMarkup());
            put(body, viewsMarkup() + accounts().map(accountMarkup).join('') + labelsMarkup());
        });
        inst.paint.set('foot', () => put(foot, footMarkup()));

        function accountMenu(anchor) {
            const choose = accountId => {
                inst.app.changeMailbox({ view: 'inbox', accountId, scope: true });
                closeDrawer();
            };
            const items = [{ id: 'all', label: t(inst.ctx, 'all_accounts'), mailerIcon: 'users', icon: 'users', checked: !inst.scopeAccountId, hook: 'data-account-option=""', action: () => choose('') }]
                .concat(scoped().length || accounts().length ? accounts().map(account => ({
                    id: account.id, label: accountName(account), checked: inst.scopeAccountId === account.id,
                    disabledHint: '', shortcut: String(accountUnread(account) || ''), hook: `data-account-option="${esc(account.id)}"`, action: () => choose(account.id)
                })) : [], [{ separator: true }, { id: 'add', label: t(inst.ctx, 'add_email_account'), icon: 'plus', mailerIcon: 'plus', action: () => { inst.settingsTab = 'accounts'; inst.settings.show(); } }]);
            inst.layer.menu(anchor, items, { label: t(inst.ctx, 'account') });
        }

        // Below 720 px the rail is a drawer; between 720 and 1099 px it opens over the list.
        function openDrawer() {
            drawerOpener = document.activeElement;
            root.classList.add('has-open-rail');
            root.querySelector('.vd-mailer-scrim').hidden = false;
            for (const node of root.querySelectorAll('.vd-mailer-list-panel, .vd-mailer-reader')) node.inert = true;
            (nav.querySelector('.vd-mailer-folder.is-active') || nav.querySelector('button'))?.focus({ preventScroll: true });
        }

        function closeDrawer() {
            if (!root.classList.contains('has-open-rail')) return false;
            const owned = nav.contains(document.activeElement);
            root.classList.remove('has-open-rail');
            root.querySelector('.vd-mailer-scrim').hidden = true;
            for (const node of root.querySelectorAll('.vd-mailer-list-panel, .vd-mailer-reader')) node.inert = false;
            if (owned && drawerOpener?.isConnected) drawerOpener.focus({ preventScroll: true });
            return true;
        }

        function toggle() {
            if (narrow()) { if (!closeDrawer()) openDrawer(); return; }
            inst.workflow.writePrefs(inst, { rail: inst.prefs.rail === 'icons' ? 'full' : 'icons' });
            root.dataset.rail = inst.prefs.rail;
            closeDrawer();
            inst.paint.now('foot');
        }

        function dropTarget(node) {
            const target = node?.closest?.('[data-drop-folder], [data-drop-label], [data-view="starred"], [data-view="snoozed"]');
            if (!target || !nav.contains(target)) return null;
            const data = target.dataset;
            if (data.dropFolder) return { node: target, kind: 'move', accountId: data.accountId, folderId: data.dropFolder, folderKind: data.folderKind || 'inbox' };
            if (data.dropLabel) return { node: target, kind: 'label_add', accountId: data.accountId, labelId: data.dropLabel };
            return { node: target, kind: data.view === 'starred' ? 'star' : 'snooze' };
        }

        const choose = options => { closeDrawer(); inst.app.changeMailbox(options); };
        inst.hooks.on('click', '[data-view]', (event, node) => {
            if (!nav.contains(node)) return false;
            choose({ view: node.dataset.view, folderId: '', accountId: node.dataset.accountId || inst.scopeAccountId, labelId: '' });
        });
        inst.hooks.on('click', '[data-folder-id]', (event, node) => {
            if (!nav.contains(node)) return false;
            choose({ view: 'folder', folderId: node.dataset.folderId, accountId: node.dataset.accountId || '', labelId: '' });
        });
        inst.hooks.on('click', '[data-rail-group]', (event, node) => {
            const id = node.dataset.railGroup;
            if (inst.prefs.rail === 'icons' && !narrow() && !root.classList.contains('has-open-rail')) { openDrawer(); return; }
            inst.workflow.writePrefs(inst, { groups: Object.assign({}, inst.prefs.groups, { [id]: !inst.prefs.groups[id] }) });
            inst.paint.now('rail');
        });
        inst.hooks.on('click', '[data-create-folder]', (event, node) => inst.settings.createFolder(node.dataset.createFolder));
        inst.hooks.on('click', '[data-account-picker]', (event, node) => accountMenu(node));
        inst.hooks.on('click', '[data-do="toggle-rail"]', toggle);
        inst.hooks.on('click', '[data-do="open-rail"]', openDrawer);
        inst.hooks.on('click', '[data-do="close-rail"]', () => { closeDrawer(); });
        inst.hooks.on('click', '[data-refresh]', () => { inst.app.refresh(false); });
        inst.hooks.on('click', '[data-sync-state]', (event, node) => {
            if (inst.sync.state !== 'error') return;
            inst.layer.open(node, { html: `<p>${esc(inst.sync.reason || t(inst.ctx, 'load_failed'))}</p>`, label: t(inst.ctx, 'rail_sync_failed'), placement: 'top-start' });
        });
        inst.hooks.on('click', '[data-open-settings]', () => { closeDrawer(); inst.settings.show(); });

        return { toggle, openDrawer, closeDrawer, dropTarget };
    }

    window.MailerRail = { mount };
})();
