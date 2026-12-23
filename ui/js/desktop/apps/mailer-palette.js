// Mailer search and command palette: the field in the list head and the one popover under it,
// with suggestions, filter tokens and the advanced form.
(function () {
    'use strict';

    const FIELDS = { sender: 'from', recipient: 'filter_recipient', subject: 'subject', since: 'filter_since', through: 'filter_through' };
    const FLAGS = { unread: 'unread', starred: 'starred', has_attachments: 'pal_has_attachment' };
    const MAX = { people: 3, places: 5, commands: 6, recent: 5 };
    const FOLDER_ICONS = { inbox: 'inbox', sent: 'sent', drafts: 'drafts', archive: 'archive', trash: 'trash', deleted: 'trash', junk: 'junk', spam: 'junk', label: 'label' };

    // ---- matching ------------------------------------------------------------------------------

    // Lower case without accents, one character for each character, so a hit can be marked in the original.
    const fold = value => Array.from(String(value || ''), char => {
        const plain = char.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
        return plain.length === 1 ? plain : char.toLowerCase().slice(0, 1) || char;
    }).join('');

    // True when the two differ by at most one typed, missed or swapped letter.
    function near(a, b) {
        if (a === b) return true;
        if (Math.abs(a.length - b.length) > 1) return false;
        let at = 0;
        while (at < a.length && a[at] === b[at]) at++;
        if (a.length === b.length) return a.slice(at + 1) === b.slice(at + 1) || (a[at] === b[at + 1] && a[at + 1] === b[at] && a.slice(at + 2) === b.slice(at + 2));
        return a.length > b.length ? a.slice(at + 1) === b.slice(at) : a.slice(at) === b.slice(at + 1);
    }

    // Score and marked ranges of the typed words in a text, or null. Every word has to be found.
    function match(text, words) {
        const hay = fold(text);
        let score = 0;
        const marks = [];
        for (const word of words) {
            let at = hay.indexOf(word);
            if (at >= 0) {
                // A hit at the start of a word beats one in the middle.
                let start = at;
                while (start > 0 && /[\p{L}\p{N}]/u.test(hay[start - 1])) {
                    const next = hay.indexOf(word, start + 1);
                    if (next < 0) break;
                    start = next;
                }
                if (start === 0 || !/[\p{L}\p{N}]/u.test(hay[start - 1])) at = start;
                score += at === 0 ? 100 : !/[\p{L}\p{N}]/u.test(hay[at - 1]) ? 80 : word.length > 1 ? 50 : 0;
                if (word.length === 1 && at > 0 && /[\p{L}\p{N}]/u.test(hay[at - 1])) return null;
                marks.push([at, at + word.length]);
                continue;
            }
            if (word.length < 4) return null;
            let found = false;
            for (const part of hay.matchAll(/[\p{L}\p{N}]+/gu)) {
                const length = [word.length, word.length + 1, word.length - 1].find(size => size <= part[0].length && near(word, part[0].slice(0, size)));
                if (length === undefined) continue;
                score += 30;
                marks.push([part.index, part.index + length]);
                found = true;
                break;
            }
            if (!found) return null;
        }
        return { score: score - hay.length / 100, marks };
    }

    const wordsOf = text => fold(text).split(/\s+/).filter(Boolean);

    function mount(inst) {
        const V = window.MailerViews, { esc } = V;
        const t = (ctx, key, vars) => V.t(ctx, key, vars);
        const icon = (name, size = 16) => window.MailerIcons.icon(name, size);
        const root = inst.mailerRoot;
        const box = root.querySelector('[data-search-box]');
        const label = key => esc(t(inst.ctx, key));
        const id = 'vd-mailer-pal-' + Math.random().toString(36).slice(2, 8);
        let popup = null, mode = '', entries = [], active = 0, returnTo = null, drawnTags = '', width = 0;

        box.innerHTML = `<button type="button" class="vd-mailer-icon-button vd-mailer-open-rail" data-do="open-rail" data-open-rail title="${label('rail_open')}" aria-label="${label('rail_open')}">${icon('menu', 19)}</button>
            <span class="vd-mailer-search-glass" aria-hidden="true">${icon('search', 17)}</span><span class="vd-mailer-search-mid"><span class="vd-mailer-filter-tags" data-filter-tags hidden></span>
            <input type="text" data-search role="combobox" aria-expanded="false" aria-autocomplete="list" aria-controls="${id}" aria-label="${label('search')}" autocomplete="off" spellcheck="false" enterkeyhint="search"></span>
            <button type="button" class="vd-mailer-icon-button" data-clear-search title="${label('clear_search')}" aria-label="${label('clear_search')}" hidden>${icon('close')}</button>
            <kbd class="vd-mailer-key" aria-hidden="true">${esc(V.keyName('Mod+K'))}</kbd>
            <button type="button" class="vd-mailer-icon-button" data-toggle-filters aria-haspopup="dialog" aria-expanded="false" title="${label('filter_title')}" aria-label="${label('filter_title')}">${icon('tune', 17)}</button>
            <button type="button" class="vd-mailer-search-account" data-account-picker-phone aria-haspopup="menu" aria-expanded="false" title="${label('account')}" aria-label="${label('account')}"></button>`;
        const input = box.querySelector('[data-search]'), clear = box.querySelector('[data-clear-search]');
        const toggle = box.querySelector('[data-toggle-filters]'), tags = box.querySelector('[data-filter-tags]');
        const account = box.querySelector('[data-account-picker-phone]');
        const special = () => inst.view === 'drafts' || inst.view === 'outbox';
        const filtering = () => !!(inst.query || Object.keys(inst.filters).length || inst.oldestFirst);

        // ---- the field ----------------------------------------------------------------------------

        function filterText(key) {
            if (FLAGS[key]) return t(inst.ctx, FLAGS[key]);
            // A range reads as "28 March ->" and "-> 30 March"; the full words are in the form.
            if (key === 'since' || key === 'through') {
                const day = new Date(inst.filters[key] + 'T12:00:00').toLocaleDateString(document.documentElement.lang || undefined, { day: 'numeric', month: 'short' });
                return key === 'since' ? day + ' \u2192' : '\u2192 ' + day;
            }
            return t(inst.ctx, FIELDS[key] || key) + ' \u00b7 ' + inst.filters[key];
        }

        function paintField() {
            if (document.activeElement !== input && input.value !== inst.query) input.value = inst.query;
            const phone = root.clientWidth < 720;
            const hint = t(inst.ctx, phone ? 'search_placeholder_phone' : 'search_placeholder');
            const filters = Object.keys(inst.filters);
            input.placeholder = filters.length ? '' : hint;
            box.classList.toggle('is-filtered', filtering());
            clear.hidden = !(input.value || filtering());
            toggle.classList.toggle('is-filtered', !!filters.length);
            const markup = filters.map(key => {
                const text = filterText(key);
                return `<button type="button" class="vd-mailer-token" data-drop-filter="${esc(key)}" title="${esc(text)}" aria-label="${esc(t(inst.ctx, 'filter_remove', { filter: text }))}"><span>${esc(text)}</span>${icon('close', 12)}</button>`;
            }).join('');
            tags.hidden = !markup;
            if (markup !== drawnTags) tags.innerHTML = drawnTags = markup;
            const list = inst.state?.accounts || [];
            const shown = list.find(item => item.id === inst.scopeAccountId) || list[0];
            account.hidden = !list.length;
            if (shown) account.innerHTML = V.avatar(shown.name || shown.address, { className: 'vd-mailer-search-face' }).replace(/--c:#[0-9a-f]+/i, '--c:' + V.accountColour(shown.id));
        }

        // ---- what can be chosen -------------------------------------------------------------------

        const accounts = () => inst.state?.accounts || [];
        const folderName = folder => V.folderName(inst.ctx, folder, inst.state.folders);
        const sendable = () => !inst.state.readonly && accounts().some(item => inst.app.can({ account_id: item.id }, 'send'));
        const go = options => inst.app.changeMailbox(Object.assign({ folderId: '', accountId: inst.scopeAccountId, labelId: '' }, options));

        function remember(text) {
            if (text) inst.recentSearches = [text, ...(inst.recentSearches || []).filter(item => item !== text)].slice(0, MAX.recent);
        }

        function search(text, remote) {
            remember(text);
            input.value = text;
            const patch = { query: text, remote: !!remote };
            return special() ? go({ view: 'inbox' }).then(() => inst.app.search(patch)) : inst.app.search(patch);
        }

        function addFilter(patch) {
            const apply = () => inst.app.search({ filters: Object.assign({}, inst.filters, patch) });
            if (special()) go({ view: 'inbox' }).then(apply); else apply();
        }

        function places() {
            const many = accounts().length > 1;
            const views = [['inbox', 'inbox', 'inbox'], ['starred', 'starred', 'star'], ['snoozed', 'snoozed', 'snooze'], ['drafts', 'drafts', 'drafts'], ['outbox', 'outbox', 'outbox'], ['all', 'all_mail', 'all']]
                .map(([view, key, name]) => ({ id: 'view:' + view, label: t(inst.ctx, key), icon: name, run: () => go({ view }) }));
            const folders = (inst.state.folders || []).filter(folder => folder.kind !== 'label' || !/^(?:INBOX|UNREAD|SENT|DRAFT|TRASH|SPAM|IMPORTANT|STARRED|CATEGORY_.*)$/i.test(folder.provider_id || folder.name || ''))
                .map(folder => {
                    const owner = accounts().find(item => item.id === folder.account_id);
                    return {
                        id: 'folder:' + folder.id, label: folderName(folder), alias: folder.name || '', hint: many && owner ? owner.name || owner.address : '', icon: FOLDER_ICONS[folder.kind] || 'folder',
                        run: () => go({ view: 'folder', folderId: folder.id, accountId: folder.account_id })
                    };
                });
            return views.concat(folders);
        }

        // People of the loaded mail and the recipient suggestions of the server.
        function people(words) {
            const own = new Set(accounts().map(item => String(item.address || '').toLowerCase()));
            const found = new Map();
            const add = (value, weight) => {
                const raw = String(value?.email ? `${value.name || ''} <${value.email}>` : value || '');
                const parsed = V.parseSender(raw);
                const address = (parsed.address || (raw.includes('@') ? raw.trim().replace(/^<|>$/g, '') : '')).toLowerCase();
                if (!address || own.has(address)) return;
                const name = parsed.address ? V.displayName(raw) : address;
                const known = found.get(address);
                if (!known) found.set(address, { address, name, weight });
                else {
                    known.weight += weight;
                    if (known.name === address || known.name === known.address) known.name = name;
                }
            };
            for (const row of inst.threads) { add(row.from, 2); for (const value of row.to || []) add(value, 1); }
            const contacts = inst.state.contacts;
            for (const value of Array.isArray(contacts) ? contacts : contacts?.items || contacts?.contacts || []) add(value, 1);
            return [...found.values()].map(person => {
                const byName = match(person.name, words), byAddress = match(person.address, words);
                const hit = byName || byAddress;
                return hit && { person, byName, byAddress, score: hit.score + Math.min(person.weight, 20) };
            }).filter(Boolean).sort((a, b) => b.score - a.score).slice(0, MAX.people);
        }

        // The mails a command acts on: the selection, else the open one.
        const targets = () => inst.selected.size ? [...inst.selected] : inst.activeThread ? [inst.activeThread] : [];
        const rowOf = value => inst.threads.find(row => row.id === value) || (inst.activeThreadData?.id === value ? inst.activeThreadData : null);

        // The reader keeps print and download in its menu; the palette uses the same entries.
        function fromReader(action) {
            const more = root.querySelector('[data-reader-more]');
            if (!more) return;
            more.click();
            root.querySelector(`.vd-mailer-popover [data-reader-action="${action}"]`)?.click();
        }

        function mailCommands() {
            const out = [];
            const ids = targets(), items = ids.map(rowOf).filter(Boolean);
            if (!items.length || items.length !== ids.length) return out;
            const actions = window.MailerActions.TABLE;
            for (const name of Object.keys(actions)) {
                if (name === 'label_remove') continue;
                const status = inst.actions.status(name, items);
                if (!status.enabled || status.hidden) continue;
                const picks = ['snooze', 'move', 'label_add'].includes(name);
                out.push({
                    id: 'action:' + name, label: inst.actions.label(name), icon: inst.actions.icon(name), keys: inst.actions.key(name), frequent: name === 'archive',
                    run: () => picks ? inst.actions.pick(name, ids, inst.list.rowNode(ids[0]) || box) : inst.actions.run(name, ids)
                });
            }
            const open = inst.activeThreadData;
            if (open && !inst.selected.size) {
                if (inst.app.can(open, 'send')) for (const [type, key, name, shortcut] of [['reply', 'reply', 'reply', 'R'], ['reply_all', 'reply_all', 'replyAll', 'A'], ['forward', 'forward', 'forward', 'F']]) {
                    out.push({ id: type, label: t(inst.ctx, key), icon: name, keys: shortcut, run: () => inst.inline.open(type) });
                }
                const summarize = root.querySelector('[data-reader] [data-summarize]:not([disabled])');
                if (summarize) out.push({ id: 'summarize', label: summarize.textContent.trim(), icon: 'sparkle', run: () => summarize.click() });
                out.push({ id: 'print', label: t(inst.ctx, 'print'), icon: 'print', run: () => fromReader('print') },
                    { id: 'eml', label: t(inst.ctx, 'download_eml'), icon: 'download', run: () => fromReader('eml') });
            }
            if (items.length === 1 && !inst.state.readonly) {
                const message = inst.activeThreadData?.id === ids[0] ? inst.activeThreadData.messages?.slice(-1)[0] : null;
                const sender = message?.from || items[0].from;
                if (sender) out.push({ id: 'block', label: t(inst.ctx, 'pal_block_sender'), icon: 'junk', run: () => inst.settings.show('rules', { prefill: { sender, account_id: items[0].account_id, action: 'trash' } }) });
            }
            return out;
        }

        function appCommands() {
            const out = [];
            const add = (command, when = true) => { if (when) out.push(command); };
            const listed = !special();
            add({ id: 'compose', label: t(inst.ctx, 'compose'), icon: 'compose', keys: 'C', frequent: true, run: () => inst.app.openCompose() }, sendable());
            add({ id: 'refresh', label: t(inst.ctx, 'refresh'), icon: 'refresh', frequent: true, run: () => inst.app.refresh(false) });
            add({ id: 'undo', label: t(inst.ctx, 'undo'), icon: 'undo', keys: 'Z', run: () => inst.queue.undo() }, !!root.querySelector('[data-toast-undo]'));
            add({ id: 'density', label: t(inst.ctx, 'density_compact'), icon: 'density', keys: 'Shift+D', frequent: true, checked: inst.density === 'compact', run: () => inst.workflow.toggleDensity(inst) });
            const wide = root.clientWidth >= 1100;
            add({ id: 'rail', label: t(inst.ctx, !wide ? 'rail_open' : inst.prefs.rail === 'icons' ? 'rail_expand' : 'rail_collapse'), icon: inst.prefs.rail === 'icons' || !wide ? 'expand' : 'collapse', keys: '[', run: () => inst.rail.toggle() });
            for (const order of ['newest', 'oldest']) add({ id: 'sort:' + order, label: t(inst.ctx, 'sort_' + order), icon: 'clock', run: () => inst.app.search({ oldestFirst: order === 'oldest' }) }, listed && inst.oldestFirst !== (order === 'oldest'));
            add({ id: 'select-all', label: t(inst.ctx, 'select_all'), icon: 'check', run: () => inst.list.selectAll(true) }, listed && !inst.state.readonly && inst.threads.length > 0);
            const unread = listed ? inst.threads.filter(row => (row.unread || row.unread_count) && inst.app.can(row, 'read_state')) : [];
            add({ id: 'read-all', label: t(inst.ctx, 'list_mark_all_read'), icon: 'read', run: () => inst.actions.run('mark_read', unread.map(row => row.id)) }, unread.length > 0);
            add({ id: 'load-more', label: t(inst.ctx, 'load_more'), icon: 'chevronDown', run: () => inst.app.loadCurrent(true) }, listed && !!inst.nextCursor);
            add({ id: 'clear', label: t(inst.ctx, 'clear_search'), icon: 'close', run: () => reset(true) }, filtering());
            add({ id: 'advanced', label: t(inst.ctx, 'filter_title'), icon: 'tune', stay: true, run: () => openAdvanced() });
            add({ id: 'settings', label: t(inst.ctx, 'settings'), icon: 'settings', frequent: true, run: () => inst.settings.show() });
            for (const [tab, key, name] of [['accounts', 'accounts', 'users'], ['templates', 'templates', 'template'], ['signatures', 'signatures', 'signature'], ['rules', 'rules', 'filter'], ['appearance', 'set_appearance', 'sun']]) {
                add({ id: 'settings:' + tab, label: `${t(inst.ctx, 'settings')}: ${t(inst.ctx, key)}`, icon: name, run: () => inst.settings.show(tab) });
            }
            for (const [type, key] of [['email', 'add_email_account'], ['google', 'add_google_account'], ['microsoft', 'add_microsoft_account']]) {
                add({ id: 'add:' + type, label: t(inst.ctx, key), icon: 'plus', run: () => inst.settings.show('accounts', { add: type }) }, !inst.state.readonly);
            }
            const many = accounts().length > 1;
            for (const item of accounts()) {
                add({ id: 'folder-new:' + item.id, label: many ? t(inst.ctx, 'rail_new_folder_in', { name: item.name || item.address }) : t(inst.ctx, 'new_folder'), icon: 'folder', run: () => inst.settings.createFolder(item.id) },
                    !inst.state.readonly && !item.read_only && !!item.capabilities?.includes('folders_create'));
                add({ id: 'account:' + item.id, label: t(inst.ctx, 'pal_show_account', { name: item.name || item.address }), icon: 'user', run: () => go({ view: 'inbox', accountId: item.id, scope: true }) }, many && inst.scopeAccountId !== item.id);
            }
            add({ id: 'account:all', label: t(inst.ctx, 'pal_show_account', { name: t(inst.ctx, 'all_accounts') }), icon: 'users', run: () => go({ view: 'inbox', accountId: '', scope: true }) }, many && !!inst.scopeAccountId);
            add({ id: 'keys', label: t(inst.ctx, 'shortcuts_title'), icon: 'help', keys: '?', frequent: true, run: () => inst.workflow.openShortcuts(inst) });
            return out;
        }

        function quickFilters() {
            const out = [];
            const add = (key, name, iconName, patch) => { if (!Object.keys(patch).every(field => inst.filters[field])) out.push({ id: 'quick:' + key, label: t(inst.ctx, name), icon: iconName, run: () => addFilter(patch) }); };
            add('unread', 'unread', 'unread', { unread: true });
            add('attachments', 'pal_has_attachment', 'attach', { has_attachments: true });
            const from = new Date();
            from.setDate(from.getDate() - 6);
            add('week', 'pal_last_week', 'week', { since: from.toLocaleDateString('sv') });
            const one = accounts().length === 1 ? accounts()[0] : accounts().find(item => item.id === (inst.accountId || inst.scopeAccountId));
            if (one?.address) add('me', 'pal_to_me', 'user', { recipient: one.address });
            return out;
        }

        // Groups of entries for the current text.
        function collect() {
            const text = input.value.trim(), words = wordsOf(text);
            const groups = [];
            const group = (title, list, shape) => { if (list.length) groups.push({ title, list, shape }); };
            if (!words.length) {
                group(t(inst.ctx, 'pal_recent'), (inst.recentSearches || []).map(value => ({ id: 'recent:' + value, label: value, icon: 'clock', forget: value, run: () => search(value) })));
                group(t(inst.ctx, 'pal_quick'), quickFilters().concat({ id: 'advanced', label: t(inst.ctx, 'pal_advanced'), icon: 'tune', stay: true, run: () => openAdvanced() }), 'chips');
                const frequent = [...mailCommands(), ...appCommands()].filter(command => command.frequent);
                group(t(inst.ctx, 'pal_frequent'), frequent.slice(0, MAX.commands));
                return groups;
            }
            group('', [{ id: 'search', label: t(inst.ctx, 'pal_search_for', { query: '\u0001' }), query: text, icon: 'search', enter: true, run: () => search(text) }]);
            const found = people(words);
            const rows = found.map(hit => ({
                id: 'mails:' + hit.person.address, label: hit.person.name, person: hit.person, marks: hit.byName?.marks, hint: hit.person.address === hit.person.name ? '' : hit.person.address,
                hintMarks: hit.byAddress?.marks, tail: t(inst.ctx, 'pal_view_mails'),
                run: () => { input.value = ''; inst.app.search({ query: '', remote: false }); addFilter({ sender: hit.person.address }); }
            }));
            if (found.length && sendable()) {
                const person = found[0].person;
                rows.splice(1, 0, { id: 'write:' + person.address, label: t(inst.ctx, 'pal_write_to', { name: person.name }), icon: 'compose', marks: match(t(inst.ctx, 'pal_write_to', { name: person.name }), words)?.marks, run: () => inst.app.openCompose({ mailto: person.address }) });
            }
            group(t(inst.ctx, 'pal_people'), rows);
            const ranked = (list, limit) => list.map(item => {
                const shown = match(item.label, words);
                const hit = shown || (item.alias && item.alias !== item.label && match(item.alias, words));
                return Object.assign({}, item, { hit, shown });
            })
                .filter(item => item.hit).sort((a, b) => b.hit.score - a.hit.score).slice(0, limit)
                .map(item => Object.assign(item, { marks: item.shown ? item.shown.marks : null }));
            group(t(inst.ctx, 'folders'), ranked(places(), MAX.places));
            group(t(inst.ctx, 'pal_commands'), ranked(mailCommands().concat(appCommands(), quickFilters()), MAX.commands));
            if (inst.app.providerEligible(text)) group('', [{ id: 'provider', label: t(inst.ctx, 'pal_provider', { query: text }), icon: 'external', run: () => search(text, true) }]);
            return groups;
        }

        // ---- the popover --------------------------------------------------------------------------

        function marked(text, marks) {
            const chars = Array.from(String(text));
            let out = '', from = 0;
            for (const [start, end] of (marks || []).slice().sort((a, b) => a[0] - b[0])) {
                if (start < from) continue;
                out += esc(chars.slice(from, start).join('')) + '<mark>' + esc(chars.slice(start, end).join('')) + '</mark>';
                from = end;
            }
            return out + esc(chars.slice(from).join(''));
        }

        function optionHTML(entry, index, chip) {
            const face = entry.person ? V.avatar(entry.person.name, { className: 'vd-mailer-pal-face', square: !V.isPerson(entry.person.address) }) : `<span class="vd-mailer-pal-icon">${icon(entry.icon, chip ? 15 : 18)}</span>`;
            const name = entry.query === undefined ? marked(entry.label, entry.marks)
                : esc(entry.label).replace('\u0001', `<mark>${esc(entry.query)}</mark>`);
            const keys = entry.keys ? V.keyName(entry.keys).split(' ') : entry.enter ? [V.keyName('Enter')] : [];
            const tail = (entry.checked ? icon('check', 15) : '') + (entry.tail ? `<span>${esc(entry.tail)}</span>` : '') + keys.map(key => `<kbd class="vd-mailer-key">${esc(key)}</kbd>`).join('');
            const title = entry.query === undefined ? [entry.label, entry.alias !== entry.label && entry.alias, entry.hint].filter(Boolean).join(' · ') : entry.label.replace('\u0001', entry.query);
            const option = `<div class="${chip ? 'vd-mailer-pal-chip' : 'vd-mailer-pal-option'}" role="option" id="${id}-${index}" data-pal="${index}" data-item="${esc(entry.id)}" aria-selected="false" title="${esc(title)}">${face}<span class="vd-mailer-pal-name">${name}</span>${entry.hint ? `<small>${marked(entry.hint, entry.hintMarks)}</small>` : ''}${tail && !chip ? `<em>${tail}</em>` : ''}</div>`;
            return entry.forget === undefined ? option
                : `<div class="vd-mailer-pal-row" role="presentation">${option}<button type="button" class="vd-mailer-icon-button" data-pal-forget="${esc(entry.forget)}" aria-label="${label('pal_forget')}" title="${label('pal_forget')}">${icon('close', 14)}</button></div>`;
        }

        function paintResults() {
            const list = popup.node.querySelector('[data-pal-list]');
            entries = [];
            list.innerHTML = collect().map((group, number) => {
                const chip = group.shape === 'chips';
                const rows = group.list.map(entry => { entries.push(entry); return optionHTML(entry, entries.length - 1, chip); }).join('');
                const heading = group.title ? `<h5 id="${id}-g${number}" role="presentation">${esc(group.title)}</h5>` : '';
                return `<div role="group"${group.title ? ` aria-labelledby="${id}-g${number}"` : ''}>${heading}<div role="presentation" class="${chip ? 'vd-mailer-pal-chips' : ''}">${rows}</div></div>`;
            }).join('');
            mark(0);
            list.scrollTop = 0;
            popup.reposition();
        }

        function mark(index) {
            if (!popup || mode !== 'results') return;
            active = entries.length ? (index + entries.length) % entries.length : 0;
            popup.node.querySelectorAll('[data-pal]').forEach(node => {
                const on = Number(node.dataset.pal) === active;
                node.setAttribute('aria-selected', String(on));
                if (on) node.scrollIntoView({ block: 'nearest' });
            });
            if (entries.length) input.setAttribute('aria-activedescendant', `${id}-${active}`);
            else input.removeAttribute('aria-activedescendant');
        }

        function formMarkup() {
            const fields = Object.entries(FIELDS).map(([field, key]) => {
                const date = field === 'since' || field === 'through';
                const type = date ? 'type="date" min="1678-01-01" max="2261-12-31"' : 'type="text" maxlength="240"';
                return `<label>${label(key)}<input ${type} name="${field}" autocomplete="off"></label>`;
            });
            return `<form class="vd-mailer-filters" data-filter-form aria-label="${label('filter_title')}">
                <h5>${label('filter_title')}</h5><div class="vd-mailer-filter-fields">${fields.join('')}</div>
                <p>${label('local_search_notice')}</p>
                <div class="vd-mailer-filter-controls">
                <button type="button" class="vd-mailer-button" data-reset-filters>${label('filter_reset')}</button>
                <button type="button" class="vd-mailer-button" data-close-filters>${label('cancel')}</button>
                <button type="submit" class="vd-mailer-button vd-mailer-primary">${label('search')}</button></div>
            </form>`;
        }

        function show(next) {
            if (popup && mode === next) { if (next === 'results') paintResults(); return; }
            close();
            const keys = (name, text) => `<span><kbd class="vd-mailer-key">${esc(name)}</kbd>${label(text)}</span>`;
            const html = next === 'form' ? formMarkup()
                : `<div class="vd-mailer-pal-list" data-pal-list role="listbox" id="${id}" aria-label="${label('pal_results')}"></div>
                   <div class="vd-mailer-pal-hint" aria-hidden="true">${keys(t(inst.ctx, 'pal_arrows'), 'pal_choose')}${keys(V.keyName('Enter'), 'pal_open')}${keys('Esc', 'close')}</div>`;
            const handle = popup = inst.layer.open(box, {
                className: 'vd-mailer-palette' + (next === 'form' ? ' is-form' : ''), label: t(inst.ctx, next === 'form' ? 'filter_title' : 'search'),
                html, focus: false, onClose: () => { if (popup === handle) closed(); }
            });
            mode = next;
            width = root.clientWidth;
            input.setAttribute('aria-expanded', String(next === 'results'));
            toggle.setAttribute('aria-expanded', String(next === 'form'));
            box.classList.add('is-open');
            if (next === 'results') { paintResults(); return; }
            const form = handle.node.querySelector('form');
            for (const field of Object.keys(FIELDS)) form.elements[field].value = inst.filters[field] || '';
            form.elements.sender.focus({ preventScroll: true });
            handle.reposition();
        }

        function closed() {
            popup = null;
            mode = '';
            input.setAttribute('aria-expanded', 'false');
            input.removeAttribute('aria-activedescendant');
            toggle.setAttribute('aria-expanded', 'false');
            box.classList.remove('is-open');
        }

        function close() {
            if (!popup) return false;
            const handle = popup;
            closed();
            handle.close();
            return true;
        }

        // Back to where the search was opened from.
        function leave() {
            const target = returnTo;
            returnTo = null;
            close();
            if (target?.isConnected && target !== input && root.contains(target) && target.getClientRects().length) target.focus({ preventScroll: true });
            else inst.list.focusCursor();
        }

        // Escape in the field takes back what was typed; with a search on screen it ends it.
        function escapeField() {
            if (input.value !== inst.query) { input.value = inst.query; paintField(); if (popup) leave(); return; }
            if (!inst.query && !Object.keys(inst.filters).length) { leave(); return; }
            returnTo = null;
            reset(true);
            inst.list.focusCursor();
        }

        function pick(index) {
            const entry = entries[index];
            if (!entry) return;
            if (entry.stay) { entry.run(); return; }
            const typed = entry.id === 'search' || entry.id === 'provider' || entry.id.startsWith('recent:');
            const target = returnTo;
            returnTo = null;
            close();
            if (!typed) input.value = inst.query;
            // The action finds the focus where it was, as if it had been chosen there.
            if (target?.isConnected && target !== input && root.contains(target)) target.focus({ preventScroll: true });
            else input.blur();
            const done = entry.run();
            if (typed) {
                inst.list.focusCursor();
                Promise.resolve(done).then(() => {
                    // Only if nothing else took the focus while the answer was on its way.
                    const at = document.activeElement;
                    if (!inst.disposed && !popup && (at === document.body || at === root || at?.closest('.vd-mailer-list-panel') && at !== input)) inst.list.focusCursor();
                });
            }
            paintField();
        }

        function open(text) {
            const from = document.activeElement;
            if (from !== input && !popup) returnTo = from;
            if (text !== undefined) input.value = text;
            input.focus();
            input.select();
            show('results');
        }

        function openAdvanced() {
            if (mode !== 'form' && document.activeElement !== input && !popup) returnTo = document.activeElement;
            show('form');
        }

        function reset(alsoQuery) {
            close();
            if (alsoQuery) input.value = '';
            inst.app.search(Object.assign({ filters: {}, oldestFirst: false }, alsoQuery ? { query: '', remote: false } : {}));
        }

        // Tab walks the field and the popover and never falls out of them.
        function trap(event) {
            const items = [input, ...box.querySelectorAll('button'), ...popup.node.querySelectorAll('button:not([disabled]), input')]
                .filter(node => node.getClientRects().length);
            const at = items.indexOf(document.activeElement);
            event.preventDefault();
            items[(at + (event.shiftKey ? -1 : 1) + items.length) % items.length].focus();
        }

        // ---- events -------------------------------------------------------------------------------

        inst.hooks.on('input', '[data-search]', () => {
            clear.hidden = !(input.value || filtering());
            if (mode === 'results') paintResults(); else show('results');
            // An emptied field ends the search at once.
            if (!input.value.trim() && inst.query) inst.app.search({ query: '', remote: false });
        });
        inst.hooks.on('pointerdown', '[data-search]', () => { if (!popup) { returnTo = null; setTimeout(() => show('results')); } return false; });
        inst.hooks.on('keydown', '[data-search]', event => {
            if (event.isComposing) return false;
            if (event.key === 'Enter') {
                event.preventDefault();
                if (mode === 'results' && entries.length) pick(active);
                else if (input.value.trim()) { close(); search(input.value.trim()); }
            } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                if (mode !== 'results') show('results'); else mark(active + (event.key === 'ArrowDown' ? 1 : -1));
            } else if (event.key === 'Escape') {
                event.preventDefault();
                escapeField();
            } else if (event.key === 'Tab' && popup) trap(event);
            else return false;
        });
        inst.hooks.on('keydown', '.vd-mailer-palette', event => {
            if (event.key !== 'Tab') return false;
            event.stopPropagation();
            trap(event);
        });
        inst.hooks.on('keydown', '[data-search-box] button', event => {
            if (event.key !== 'Tab' || !popup) return false;
            trap(event);
        });
        inst.hooks.on('pointerdown', '.vd-mailer-pal-list', event => { event.preventDefault(); });
        inst.hooks.on('click', '[data-pal]', (event, node) => pick(Number(node.dataset.pal)));
        inst.hooks.on('click', '[data-pal-forget]', (event, node) => {
            inst.recentSearches = inst.recentSearches.filter(value => value !== node.dataset.palForget);
            input.focus();
            paintResults();
        });
        const hover = event => {
            const node = event.target.closest?.('[data-pal]');
            if (node && Number(node.dataset.pal) !== active) mark(Number(node.dataset.pal));
        };
        root.addEventListener('pointermove', hover);

        inst.hooks.on('input', '[data-filter-form] input[type="date"]', (event, node) => node.form.elements.through.setCustomValidity(''));
        inst.hooks.on('submit', '[data-filter-form]', (event, node) => {
            event.preventDefault();
            const { since, through } = node.elements;
            if (since.value && through.value && through.value < since.value) {
                through.setCustomValidity(t(inst.ctx, 'filter_range_error'));
                through.reportValidity();
                return;
            }
            const filters = Object.assign({}, inst.filters);
            for (const field of Object.keys(FIELDS)) {
                const value = node.elements[field].value.trim();
                if (value) filters[field] = value;
                else delete filters[field];
            }
            const text = input.value.trim();
            close();
            remember(text);
            const apply = () => inst.app.search({ filters, query: text });
            if (special()) go({ view: 'inbox' }).then(apply); else apply();
            toggle.focus({ preventScroll: true });
        });
        inst.hooks.on('click', '[data-toggle-filters]', () => { if (mode === 'form') close(); else openAdvanced(); });
        inst.hooks.on('click', '[data-close-filters]', () => { close(); toggle.focus({ preventScroll: true }); });
        inst.hooks.on('click', '[data-reset-filters]', () => { reset(false); toggle.focus({ preventScroll: true }); });
        inst.hooks.on('click', '[data-clear-search]', () => { reset(true); input.focus(); });
        inst.hooks.on('click', '[data-drop-filter]', (event, node) => {
            const filters = Object.assign({}, inst.filters);
            delete filters[node.dataset.dropFilter];
            input.focus();
            inst.app.search({ filters });
        });
        inst.hooks.on('click', '[data-account-picker-phone]', (event, node) => inst.rail.accountMenu(node));
        // Leaving the field and the popover with Tab or a click closes the list.
        inst.hooks.on('focusout', '[data-search-box], .vd-mailer-palette', event => {
            const next = event.relatedTarget;
            if (popup && next && !box.contains(next) && !popup.node.contains(next)) close();
            return false;
        });

        // Registered before the popover's own listener, so one Escape closes and gives the focus back.
        const escape = event => {
            if (event.key !== 'Escape' || !popup || !(box.contains(event.target) || popup.node.contains(event.target))) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            if (mode === 'form') { close(); toggle.focus({ preventScroll: true }); }
            else escapeField();
        };
        window.addEventListener('keydown', escape, true);

        const observer = window.ResizeObserver && new ResizeObserver(() => {
            if (root.clientWidth === width) return;
            width = root.clientWidth;
            if (inst.state) paintField();
        });
        observer?.observe(root);
        inst.paint.set('palette', paintField);
        inst.cleanups.push(() => { observer?.disconnect(); root.removeEventListener('pointermove', hover); window.removeEventListener('keydown', escape, true); });

        return { open, openAdvanced, close, isOpen: () => !!popup };
    }

    window.MailerPalette = { mount, match };
})();
