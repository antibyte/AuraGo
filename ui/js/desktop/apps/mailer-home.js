// Mailer home: what the reader and the list show when there is nothing to read.
(function () {
    'use strict';

    const HANDLED_KEY = 'aurago.desktop.mailer.handled';
    const MAX_FACTS = 4;
    const RELOGIN = ['oauth_reauthorization_required', 'auth_required', 'missing_scope'];
    const OPEN_OUTBOX = ['scheduled', 'sending', 'unknown', 'failed'];
    // Icon and text key of the empty views that are no inbox.
    const EMPTY = {
        starred: ['star', 'starred'], snoozed: ['snooze', 'snoozed'], all: ['all', 'all'],
        folder: ['folderOpen', 'folder'], drafts: ['drafts', 'drafts'], outbox: ['outbox', 'outbox']
    };

    const today = () => new Date().toLocaleDateString('sv');

    function handled() {
        try {
            const value = JSON.parse(localStorage.getItem(HANDLED_KEY) || '{}');
            return value.day === today() ? Math.max(0, Number(value.count) || 0) : 0;
        } catch (_) { return 0; }
    }

    function mount(inst) {
        const V = window.MailerViews, { esc } = V;
        const t = (ctx, key, vars) => V.t(ctx, key, vars);
        const tn = (ctx, key, count, vars) => V.tn(ctx, key, count, vars);
        const icon = (name, size = 20) => window.MailerIcons.icon(name, size);
        const locale = () => document.documentElement.lang || undefined;
        // The server may send "Local", which Intl does not know.
        const zone = () => inst.state?.timezone && inst.state.timezone !== 'Local' ? inst.state.timezone : undefined;
        const format = (value, shape) => V.formatter(locale(), Object.assign({ timeZone: zone() }, shape)).format(value);
        const hourNow = () => Number(V.formatter('en-US', { hour: '2-digit', hourCycle: 'h23', timeZone: zone() }).format(new Date()));
        const sky = { key: '', markup: '' };
        let snoozed = { count: -1, rows: [], loading: false };

        const accounts = () => inst.state?.accounts || [];
        const inScope = item => !inst.scopeAccountId || item.account_id === inst.scopeAccountId;
        const subjectOf = item => V.threadSubject(item) || item?.subject || t(inst.ctx, 'list_untitled');
        const clock = value => format(new Date(value), { hour: '2-digit', minute: '2-digit' });
        // "14:02" today, else the day in words with the time.
        const when = value => {
            const day = V.smartDate(value, { locale: locale(), timezone: zone() });
            return /^\d{1,2}[:.]\d\d/.test(day) ? day : `${day} ${clock(value)}`;
        };

        function inboxEmpty() {
            if (inst.view !== 'inbox') return false;
            const plain = !inst.loading && !inst.loadError && !inst.query && !Object.keys(inst.filters).length;
            return plain ? !inst.threads.length : inst.app.inboxUnread() === 0 && !inst.total && !inst.query && !Object.keys(inst.filters).length;
        }

        // ---- the overview ----------------------------------------------------------------------

        // Which snoozed mails come back today only the list of snoozed mails knows.
        function loadSnoozed() {
            const count = Number(inst.counts?.snoozed) || 0;
            if (count === snoozed.count || snoozed.loading) return;
            if (!count) { snoozed = { count: 0, rows: [], loading: false }; return; }
            snoozed.loading = true;
            inst.api.threads({ view: 'snoozed', limit: 100 }).then(result => {
                if (inst.disposed) return;
                snoozed = { count, rows: result?.items || result?.threads || [], loading: false };
                inst.paint.invalidate('home');
            }).catch(() => { snoozed = { count, rows: [], loading: false }; });
        }

        function accountFacts() {
            return accounts().filter(account => inScope({ account_id: account.id }) && (account.sync_error || account.sync_status === 'error')).map(account => {
                const code = account.sync_error || 'sync_failed';
                const relogin = RELOGIN.includes(code);
                return {
                    id: 'account', icon: 'warning', urgent: true,
                    title: t(inst.ctx, relogin ? 'home_account_login' : 'home_account_error', { name: account.name || account.address }),
                    detail: relogin ? t(inst.ctx, 'sync_help_login') : inst.settings.reasonText(code), action: t(inst.ctx, relogin ? 'sync_login_again' : 'home_fix')
                };
            });
        }

        function outboxFact() {
            // Not sent first: that one can be sent again. For an unclear one nobody knows.
            const failed = inst.outbox.filter(item => ['failed', 'unknown'].includes(item.status) && inScope(item))
                .sort((a, b) => (a.status === 'unknown') - (b.status === 'unknown'));
            if (!failed.length) return null;
            const item = failed[0];
            const draft = inst.drafts.find(entry => entry.id === item.draft_id) || inst.outboxDrafts.get(item.draft_id);
            const to = (draft?.to || []).map(V.displayName).join(', ');
            const subject = draft?.subject || t(inst.ctx, 'list_untitled');
            const retry = failed.length === 1 && item.status === 'failed' && !inst.state.readonly;
            const unsure = failed.filter(entry => entry.status === 'unknown').length, lost = failed.length - unsure;
            return {
                id: retry ? 'retry' : 'outbox', key: item.id, icon: 'outbox', urgent: true,
                title: lost && unsure ? t(inst.ctx, 'home_outbox_mixed', { failed: lost, unsure }) : tn(inst.ctx, lost ? 'home_failed' : 'home_unsure', failed.length),
                detail: to ? t(inst.ctx, 'home_failed_to', { subject, to }) : subject,
                action: t(inst.ctx, retry ? 'home_send_again' : 'home_view')
            };
        }

        function snoozedFact() {
            loadSnoozed();
            const end = new Date();
            end.setHours(24, 0, 0, 0);
            const due = snoozed.rows.filter(row => inScope(row) && new Date(row.snoozed_until) > new Date() && new Date(row.snoozed_until) < end)
                .sort((a, b) => new Date(a.snoozed_until) - new Date(b.snoozed_until));
            if (!due.length) return null;
            return {
                id: 'snoozed', icon: 'snooze', title: tn(inst.ctx, 'home_snoozed', due.length),
                detail: t(inst.ctx, 'home_snoozed_next', { time: clock(due[0].snoozed_until), subject: subjectOf(due[0]) }),
                action: t(inst.ctx, 'home_view')
            };
        }

        function openDrafts() {
            const busy = new Set(inst.outbox.filter(item => OPEN_OUTBOX.includes(item.status)).map(item => item.draft_id));
            const time = draft => new Date(draft.updated_at || draft.created_at || 0).getTime() || 0;
            return inst.drafts.filter(draft => !busy.has(draft.id) && inScope(draft)).sort((a, b) => time(b) - time(a));
        }

        function draftFact() {
            const drafts = openDrafts();
            if (!drafts.length) return null;
            const last = drafts[0];
            return {
                id: inst.state.readonly ? 'drafts' : 'draft', key: last.id, icon: 'drafts', title: tn(inst.ctx, 'home_drafts', drafts.length),
                detail: t(inst.ctx, 'home_drafts_last', { subject: last.subject || t(inst.ctx, 'list_untitled'), time: when(last.updated_at || last.created_at) }),
                action: t(inst.ctx, inst.state.readonly ? 'home_view' : 'home_continue')
            };
        }

        function unreadFact() {
            if (inboxEmpty()) return null;
            const count = inst.scopeAccountId
                ? (inst.state.folders || []).filter(folder => folder.account_id === inst.scopeAccountId && folder.kind === 'inbox')
                    .reduce((total, folder) => total + (inst.app.folderUnread(folder.account_id, folder.id) || 0), 0)
                : inst.app.inboxUnread();
            if (!count) return null;
            const newest = inst.view === 'inbox' ? inst.threads.find(row => row.unread || row.unread_count) : null;
            return {
                id: 'unread', icon: 'unread', title: tn(inst.ctx, 'home_unread', count),
                detail: newest ? t(inst.ctx, 'home_unread_from', { name: inst.app.identity(newest), subject: subjectOf(newest) }) : t(inst.ctx, 'home_unread_hint'),
                action: t(inst.ctx, 'home_view')
            };
        }

        const facts = () => [...accountFacts(), outboxFact(), snoozedFact(), draftFact(), unreadFact()].filter(Boolean).slice(0, MAX_FACTS);

        const factHTML = fact => `<button type="button" class="vd-mailer-fact${fact.urgent ? ' is-urgent' : ''}" data-home="${fact.id}" data-home-key="${esc(fact.key || '')}">
            <span class="vd-mailer-fact-icon" aria-hidden="true">${icon(fact.icon, 21)}</span>
            <span class="vd-mailer-fact-text"><b title="${esc(fact.title)}">${esc(fact.title)}</b><small title="${esc(fact.detail)}">${esc(fact.detail)}</small></span><em>${esc(fact.action)}</em></button>`;

        function keyHints() {
            const hint = (keys, label) => `<span>${keys.map(key => `<kbd class="vd-mailer-key">${esc(key)}</kbd>`).join('')}${esc(label)}</span>`;
            const act = !inst.state.readonly && accounts().length;
            return `<div class="vd-mailer-home-keys">${act ? hint(['C'], t(inst.ctx, 'compose')) : ''}${hint(['J', 'K'], t(inst.ctx, 'home_browse'))}${act ? hint(['E'], t(inst.ctx, 'archive')) : ''}
                <button type="button" data-open-shortcuts><kbd class="vd-mailer-key">?</kbd>${esc(t(inst.ctx, 'home_all_keys'))}</button></div>`;
        }

        function welcome() {
            return `<div class="vd-mailer-zero is-welcome"><span class="vd-mailer-zero-badge" aria-hidden="true">${icon('inbox', 30)}</span>
                <h3>${esc(t(inst.ctx, 'home_no_account'))}</h3><p>${esc(t(inst.ctx, 'home_no_account_hint'))}</p>
                ${inst.state.readonly ? '' : `<button type="button" class="vd-mailer-button vd-mailer-primary" data-do="home-add-account">${icon('plus', 16)}<span>${esc(t(inst.ctx, 'add_account'))}</span></button>`}</div>`;
        }

        function overview() {
            if (!inst.state) return '';
            if (!accounts().length) return `<div class="vd-mailer-home">${welcome()}</div>`;
            const hour = hourNow();
            const greeting = t(inst.ctx, hour >= 5 && hour < 11 ? 'home_morning' : hour >= 11 && hour < 18 ? 'home_day' : 'home_evening');
            const date = format(new Date(), { weekday: 'long', day: 'numeric', month: 'long' });
            const list = facts();
            const empty = inboxEmpty();
            const line = list.length ? t(inst.ctx, empty ? 'home_inbox_empty' : 'home_waiting') : t(inst.ctx, empty ? 'home_inbox_empty_calm' : 'home_calm');
            const stop = /[.。]$/.test(date) ? '' : /^(?:ja|zh)/.test(locale() || '') ? '。' : '.';
            return `<div class="vd-mailer-home"><div class="vd-mailer-home-card"><h1>${esc(greeting)}</h1><p class="vd-mailer-home-lead">${esc(date + stop)} ${esc(line)}</p>
                ${list.map(factHTML).join('')}${keyHints()}</div></div>`;
        }

        // ---- the empty list --------------------------------------------------------------------

        // The scene is kept as markup: a repaint of the list must not restart the flight.
        function skyArt(hour) {
            const phase = hour >= 5 && hour < 10 ? 'morning' : hour >= 10 && hour < 17 ? 'day' : hour >= 17 && hour < 21 ? 'evening' : 'night';
            if (sky.key !== phase) Object.assign(sky, { key: phase, markup: window.MailerFeedback.skyArt({ hour, loop: true }) });
            return sky.markup;
        }

        function daySentence(hour) {
            if (hour >= 5 && hour < 10) return 'zero_morning';
            if (hour >= 10 && hour < 12) return 'zero_forenoon';
            if (hour >= 12 && hour < 17) return 'zero_afternoon';
            return hour >= 17 && hour < 22 ? 'zero_evening' : 'zero_night';
        }

        function zero() {
            if (!accounts().length) return welcome();
            const place = EMPTY[inst.view];
            if (!place) {
                const hour = hourNow(), count = handled();
                return `<div class="vd-mailer-zero is-inbox">${skyArt(hour)}<h3>${esc(t(inst.ctx, 'zero_title'))}</h3>
                    <p>${count ? esc(tn(inst.ctx, 'zero_count', count)) + ' ' : ''}${esc(t(inst.ctx, daySentence(hour)))}</p></div>`;
            }
            const [name, key] = place;
            const write = key === 'drafts' && !inst.state.readonly;
            return `<div class="vd-mailer-zero"><span class="vd-mailer-zero-badge" aria-hidden="true">${icon(name, 30)}</span>
                <h3>${esc(t(inst.ctx, 'zero_' + key + '_title'))}</h3><p>${esc(t(inst.ctx, 'zero_' + key + '_hint'))}</p>
                <button type="button" class="vd-mailer-button" data-do="${write ? 'compose' : 'home-inbox'}">${icon(write ? 'compose' : 'inbox', 16)}<span>${esc(t(inst.ctx, write ? 'compose' : 'home_to_inbox'))}</span></button></div>`;
        }

        // Mails dealt with today, for the empty inbox.
        function countHandled(delta) {
            const count = Math.max(0, handled() + (Number(delta) || 0));
            try { localStorage.setItem(HANDLED_KEY, JSON.stringify({ day: today(), count })); } catch (_) {}
            return count;
        }

        // ---- events ----------------------------------------------------------------------------

        const show = view => inst.app.changeMailbox({ view, folderId: '', accountId: inst.scopeAccountId, labelId: '' });
        const actions = {
            account: () => inst.settings.show('accounts'),
            outbox: () => show('outbox'),
            snoozed: () => show('snoozed'),
            drafts: () => show('drafts'),
            draft: key => {
                const draft = inst.drafts.find(entry => entry.id === key);
                if (draft) inst.app.openCompose({ draft, accountId: draft.account_id });
            },
            retry: async (key, node) => {
                node.disabled = true;
                await inst.app.retryOutbox(key);
                if (!inst.disposed) await inst.app.reloadSide();
            },
            unread: async () => {
                await show('inbox');
                inst.app.search({ filters: { unread: true } });
            }
        };
        inst.hooks.on('click', '[data-home]', (event, node) => { actions[node.dataset.home]?.(node.dataset.homeKey, node); });
        inst.hooks.on('click', '[data-do="home-inbox"]', () => { show('inbox'); });
        inst.hooks.on('click', '[data-do="home-add-account"]', () => inst.settings.show('accounts'));

        // Counters, drafts and the outbox change the facts while nothing is open.
        inst.paint.set('home', () => { if (!inst.activeThread) inst.paint.now('reader'); });

        return { overview, zero, countHandled };
    }

    window.MailerHome = { mount };
})();
