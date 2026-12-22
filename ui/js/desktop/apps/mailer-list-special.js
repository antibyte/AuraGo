// Mailer list, the two special views: drafts and outbox look like the inbox and say in words what
// happened to each mail. Also the empty, error and "no hit" states of the list.
(function () {
    'use strict';

    const REASONS = {
        account_unavailable: 'outbox_why_account', message_too_large: 'outbox_why_size', attachment_unavailable: 'outbox_why_attachment',
        provider_rejected: 'outbox_why_rejected', transport_unknown: 'outbox_why_unconfirmed', unconfirmed_send: 'outbox_why_unconfirmed'
    };
    const PENDING = ['scheduled', 'sending', 'unknown', 'failed'];
    const GROUPS = { failed: 'action', unknown: 'action', scheduled: 'pending', sending: 'pending', sent: 'done', cancelled: 'done' };
    const ORDER = ['action', 'pending', 'done'];
    const FETCHES = 4;

    // "heute, 14:02", "morgen, 08:00", "Di, 08:00", "12. Dez., 09:05"
    function moment(inst, value) {
        const V = window.MailerViews;
        const date = new Date(value);
        if (!value || Number.isNaN(date.getTime())) return '';
        const zone = inst.state.timezone, locale = document.documentElement.lang || undefined;
        const format = shape => V.formatter(locale, Object.assign({ timeZone: zone || undefined }, shape)).format(date);
        const time = format({ hour: '2-digit', minute: '2-digit' });
        const day = offset => V.formatter('en-CA', { timeZone: zone || undefined }).format(new Date(Date.now() + offset * 86400000));
        const own = V.formatter('en-CA', { timeZone: zone || undefined }).format(date);
        for (const [offset, key] of [[0, 'list_today_at'], [1, 'list_tomorrow_at'], [-1, 'list_yesterday_at']]) {
            if (own === day(offset)) return V.t(inst.ctx, key, { time });
        }
        const near = Math.abs(date.getTime() - Date.now()) < 6 * 86400000;
        return format(near ? { weekday: 'short' } : { day: 'numeric', month: 'short' }) + ', ' + time;
    }

    function create(inst, kit) {
        const V = window.MailerViews, { esc } = V;
        const t = (ctx, key, vars) => V.t(ctx, key, vars);
        const icon = (name, size = 18) => window.MailerIcons.icon(name, size);
        const fetched = new Map();      // draft id -> draft, or null when it cannot be read
        const waiting = [];
        let flying = 0;

        const names = list => (list || []).filter(Boolean).map(V.displayName).join(', ');

        function load() {
            while (flying < FETCHES && waiting.length) {
                const id = waiting.shift();
                flying++;
                inst.api.draft(id).then(draft => fetched.set(id, draft && draft.id ? draft : null), () => fetched.set(id, null))
                    .then(() => {
                        flying--;
                        if (inst.disposed) return;
                        load();
                        inst.paint.invalidate('list');
                    });
            }
        }

        // The outbox names no subject and no recipient, its draft does. Sent drafts are not in the
        // draft list, so they are read one by one.
        function draftOf(item) {
            const id = item.draft_id;
            if (!id) return null;
            const known = inst.outboxDrafts.get(id) || inst.drafts.find(draft => draft.id === id) || fetched.get(id);
            if (known !== undefined) return known;
            fetched.set(id, undefined);
            waiting.push(id);
            load();
            return undefined;
        }

        function picture(draft) {
            const first = (draft?.to || []).find(Boolean);
            if (!first) return `<div class="vd-mailer-thread-picture" role="gridcell"><span class="vd-mailer-blank-picture" aria-hidden="true">${icon('drafts', 18)}</span></div>`;
            return `<div class="vd-mailer-thread-picture" role="gridcell">${V.avatar(V.displayName(first), { square: !V.isPerson(first) })}</div>`;
        }

        const recipientLine = draft => {
            const to = names([].concat(draft.to || [], draft.cc || [], draft.bcc || []));
            return to ? `<strong title="${esc(to)}">${esc(t(inst.ctx, 'list_to', { names: to }))}</strong>`
                : `<strong class="is-missing">${esc(t(inst.ctx, 'list_no_recipient'))}</strong>`;
        };

        const titleLine = (draft, time, full) => {
            const subject = String(draft?.subject || '').trim();
            const title = subject || t(inst.ctx, draft ? 'list_untitled' : 'list_mail');
            return `<span class="vd-mailer-thread-line"><b class="${subject ? '' : 'is-missing'}" title="${esc(title)}">${esc(title)}</b><time title="${esc(full)}">${esc(time)}</time></span>`;
        };

        // The first line a person wrote, without quoted mail.
        const preview = draft => window.MailerComposeLines.plain(draft?.text || '').split('\n').map(line => line.trim())
            .filter(line => line && !line.startsWith('>') && !/^-{2,}/.test(line))
            .map(line => line.replace(/^#{1,6}\s+/, '')
                .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
                .replace(/(^|[^\\])(\*\*|__|~~|\*|`)(?=\S)(.*?[^\s\\])\2/g, '$1$3')
                .replace(/^\\([-*_#>])/, '$1')
                .replace(/\\([*_`[\]])/g, '$1'))
            .join(' ').slice(0, 180);

        function files(draft) {
            return (draft?.attachments || []).filter(file => !file.inline && file.filename).slice(0, 2).map(file => kit.fileTag(file.filename)).join('');
        }

        function draftState(draft) {
            const item = inst.outbox.find(entry => entry.draft_id === draft.id && PENDING.includes(entry.status));
            if (!item) return '';
            const words = item.status === 'scheduled' ? t(inst.ctx, 'draft_scheduled', { time: moment(inst, item.send_at) })
                : t(inst.ctx, item.status === 'sending' ? 'out_sending' : item.status === 'unknown' ? 'outbox_unknown' : 'out_failed');
            const tone = item.status === 'failed' || item.status === 'unknown' ? ' is-warn' : '';
            return `<span class="vd-mailer-state-tag${tone}" title="${esc(words)}">${icon(tone ? 'warning' : 'clock', 13)}<span>${esc(words)}</span></span>`;
        }

        function draftHTML(draft) {
            const text = preview(draft);
            const time = draft.updated_at || draft.created_at;
            const chips = draftState(draft) + files(draft);
            return `<div class="vd-mailer-thread vd-mailer-draft-item" role="row" data-draft-id="${esc(draft.id)}">${picture(draft)}
                <div class="vd-mailer-thread-copy" role="gridcell"><button type="button" class="vd-mailer-row-open" data-edit-draft="${esc(draft.id)}">
                    ${titleLine(draft, kit.stamp(time), kit.whole(time))}${recipientLine(draft)}<span class="vd-mailer-preview">${esc(text)}</span></button>
                    ${chips ? `<div class="vd-mailer-thread-chips">${chips}</div>` : ''}</div></div>`;
        }

        // A round stamp with the day, as on a letter.
        function postmark(value) {
            const date = new Date(value);
            if (Number.isNaN(date.getTime())) return '';
            const zone = inst.state.timezone || undefined, locale = document.documentElement.lang || undefined;
            const part = shape => V.formatter(locale, Object.assign({ timeZone: zone }, shape)).format(date).replace(/\.$/, '');
            const month = part({ month: 'short' });
            return `<svg class="vd-mailer-postmark" viewBox="0 0 52 52" aria-hidden="true" focusable="false">
                <circle cx="26" cy="26" r="23"/><circle cx="26" cy="26" r="18.500" stroke-dasharray="2.200 2.600"/>
                <text x="26" y="27" class="is-day">${esc(part({ day: 'numeric' }).replace(/\D+$/, ''))}</text><text x="26" y="37">${esc(month.toLocaleUpperCase(locale))}</text></svg>`;
        }

        const sentFolder = accountId => (inst.state.folders || []).find(folder => folder.account_id === accountId && folder.kind === 'sent');

        function outboxParts(item, draft) {
            const button = (attribute, label, primary) => `<button type="button" class="vd-mailer-button vd-mailer-row-button${primary ? ' vd-mailer-primary' : ''}" ${attribute}="${esc(item.id)}">${esc(label)}</button>`;
            const readonly = inst.state.readonly;
            const out = { state: '', tone: '', reason: '', buttons: '', time: item.updated_at || item.created_at, mark: '' };
            const edit = draft && !readonly ? button('data-outbox-edit', t(inst.ctx, item.status === 'cancelled' ? 'out_open_draft' : 'out_edit')) : '';
            if (item.status === 'scheduled') {
                const soon = new Date(item.send_at).getTime() - Date.now() < 30000;
                out.time = item.send_at;
                out.tone = 'is-pending';
                out.state = soon ? t(inst.ctx, 'out_soon') : t(inst.ctx, 'out_scheduled', { time: moment(inst, item.send_at) });
                out.buttons = readonly ? '' : button('data-cancel-send', t(inst.ctx, 'cancel_send'));
                out.mark = item.send_at;
            } else if (item.status === 'sending') {
                out.tone = 'is-pending';
                out.state = t(inst.ctx, 'out_sending');
            } else if (item.status === 'sent') {
                out.tone = 'is-ok';
                out.state = t(inst.ctx, 'out_sent', { time: moment(inst, out.time) });
                if (item.append_error) out.reason = t(inst.ctx, 'outbox_why_copy');
                out.mark = out.time;
            } else if (item.status === 'failed') {
                out.tone = 'is-bad';
                out.state = t(inst.ctx, 'out_failed');
                out.reason = t(inst.ctx, REASONS[item.error] || 'outbox_why_other');
                out.buttons = readonly ? '' : button('data-retry', t(inst.ctx, 'retry_send'), true) + edit;
            } else if (item.status === 'unknown') {
                out.tone = 'is-warn';
                out.state = t(inst.ctx, 'outbox_unknown');
                out.reason = t(inst.ctx, 'out_unknown_help');
                const attached = (draft?.attachments || []).length;
                out.buttons = (sentFolder(item.account_id) ? button('data-outbox-sent', t(inst.ctx, 'out_check_sent'), true) : '')
                    + (draft && !attached && !readonly ? button('data-outbox-again', t(inst.ctx, 'out_write_again')) : '');
            } else {
                out.state = item.status === 'cancelled' ? t(inst.ctx, 'out_cancelled', { time: moment(inst, out.time) }) : t(inst.ctx, 'outbox_');
                out.buttons = edit;
            }
            return out;
        }

        function outboxHTML(item) {
            const draft = draftOf(item);
            const parts = outboxParts(item, draft);
            const loading = draft === undefined;
            const head = loading ? '<span class="vd-mailer-line-wait"></span><span class="vd-mailer-line-wait is-short"></span>'
                : titleLine(draft, kit.stamp(parts.time), kit.whole(parts.time)) + (draft ? recipientLine(draft) : '');
            const stateIcon = { 'is-ok': 'check', 'is-bad': 'warning', 'is-warn': 'warning' }[parts.tone] || 'clock';
            return `<div class="vd-mailer-thread vd-mailer-outbox-item${parts.mark ? ' has-postmark' : ''}" role="row" data-outbox-id="${esc(item.id)}" data-status-kind="${esc(item.status)}">${picture(draft)}
                <div class="vd-mailer-thread-copy" role="gridcell">${head}
                    <p class="vd-mailer-out-state ${parts.tone}">${icon(stateIcon, 14)}<span>${esc(parts.state)}</span></p>
                    ${parts.reason ? `<p class="vd-mailer-out-reason">${esc(parts.reason)}</p>` : ''}
                    ${parts.buttons ? `<div class="vd-mailer-out-actions">${parts.buttons}</div>` : ''}
                </div>${parts.mark ? postmark(parts.mark) : ''}</div>`;
        }

        const group = (key, label) => ({ key: 'group:' + key, html: `<div class="vd-mailer-group" role="presentation"><span>${esc(label)}</span></div>` });

        function draftEntries() {
            const changed = draft => new Date(draft.updated_at || draft.created_at).getTime() || 0;
            const list = inst.drafts.filter(draft => !inst.accountId || draft.account_id === inst.accountId).sort((a, b) => changed(b) - changed(a));
            const words = { week: t(inst.ctx, 'list_week'), lastweek: t(inst.ctx, 'list_lastweek') };
            const out = [];
            let last = '';
            for (const draft of list) {
                const day = V.dayGroup(draft.updated_at || draft.created_at, { locale: document.documentElement.lang || undefined, timezone: inst.state.timezone, words });
                if (day.key && day.key !== last) out.push(group(day.key, day.label));
                last = day.key;
                out.push({ key: draft.id, html: draftHTML(draft) });
            }
            return out;
        }

        function outboxEntries() {
            const list = inst.outbox.filter(item => !inst.accountId || !item.account_id || item.account_id === inst.accountId);
            const out = [];
            for (const name of ORDER) {
                const members = list.filter(item => (GROUPS[item.status] || 'done') === name);
                if (!members.length) continue;
                out.push(group(name, t(inst.ctx, 'out_group_' + name)));
                out.push(...members.map(item => ({ key: item.id, html: outboxHTML(item) })));
            }
            return out;
        }

        // ---- states ---------------------------------------------------------------------------

        function card(kind, name, title, hint, buttons) {
            return `<div class="vd-mailer-empty is-${kind}"${kind === 'error' ? ' role="alert"' : ''}>
                <span class="vd-mailer-empty-badge" aria-hidden="true">${icon(name, 28)}</span><b>${esc(title)}</b>
                ${hint ? `<p>${esc(hint)}</p>` : ''}${buttons || ''}</div>`;
        }

        const action = (attribute, label, primary) => `<button type="button" class="vd-mailer-button${primary ? ' vd-mailer-primary' : ''}" ${attribute}>${esc(label)}</button>`;

        function errorCard(error) {
            const key = !error?.status ? 'error_offline' : error.status === 403 ? 'readonly' : 'error_server';
            return card('error', 'warning', t(inst.ctx, 'load_failed'), t(inst.ctx, key), action('data-do="reload"', t(inst.ctx, 'retry'), true));
        }

        const emptyDrafts = () => card('empty', 'drafts', t(inst.ctx, 'empty_view_drafts'), t(inst.ctx, 'empty_drafts_hint'),
            inst.state.readonly ? '' : action('data-do="compose"', t(inst.ctx, 'compose')));
        const emptyOutbox = () => card('empty', 'plane', t(inst.ctx, 'empty_outbox_title'), t(inst.ctx, 'empty_outbox_hint'));
        const noHit = () => card('none', 'search', t(inst.ctx, 'filter_no_results'), t(inst.ctx, 'empty_search_hint'),
            action('data-clear-search', t(inst.ctx, 'clear_search')));

        // ---- events ---------------------------------------------------------------------------

        const outboxItem = id => inst.outbox.find(item => String(item.id) === String(id));
        const draftFor = id => inst.drafts.find(item => item.id === id);
        const openDraft = draft => { if (draft) inst.app.openCompose({ draft, accountId: draft.account_id }); };

        inst.hooks.on('click', '[data-draft-id]', (event, node) => openDraft(draftFor(node.dataset.draftId)));
        inst.hooks.on('click', '[data-outbox-edit]', (event, node) => {
            const item = outboxItem(node.dataset.outboxEdit);
            if (item) openDraft(draftOf(item));
        });
        // A copy without id and revision: the old send stays as it is, this becomes a new draft.
        inst.hooks.on('click', '[data-outbox-again]', (event, node) => {
            const item = outboxItem(node.dataset.outboxAgain), old = item && draftOf(item);
            if (!old) return;
            const { account_id, to, cc, bcc, subject, text, html } = old;
            inst.app.openCompose({ draft: { account_id, to: to || [], cc: cc || [], bcc: bcc || [], subject, text, html }, accountId: account_id });
        });
        inst.hooks.on('click', '[data-outbox-sent]', (event, node) => {
            const item = outboxItem(node.dataset.outboxSent), folder = item && sentFolder(item.account_id);
            if (folder) inst.app.changeMailbox({ view: 'folder', folderId: folder.id, accountId: item.account_id });
        });

        async function send(node, kind, id) {
            if (node.getAttribute('aria-busy') === 'true') return;
            node.setAttribute('aria-busy', 'true');
            const item = outboxItem(id);
            await (kind === 'retry' ? inst.app.retryOutbox(id) : inst.app.cancelOutbox(id));
            node.removeAttribute('aria-busy');
            if (kind !== 'cancel' || inst.disposed || !item) return;
            if (outboxItem(id)?.status === 'scheduled') return;          // the server refused
            const draft = draftOf(item);
            inst.app.notice(t(inst.ctx, 'out_cancel_done'), draft ? { label: t(inst.ctx, 'out_open_draft'), action: () => openDraft(draft) } : undefined);
        }
        inst.hooks.on('click', '[data-retry]', (event, node) => { send(node, 'retry', node.dataset.retry); });
        inst.hooks.on('click', '[data-cancel-send]', (event, node) => { send(node, 'cancel', node.dataset.cancelSend); });

        inst.hooks.on('click', '[data-edit-draft]', (event, node) => openDraft(draftFor(node.dataset.editDraft)));

        return { draftEntries, outboxEntries, emptyDrafts, emptyOutbox, noHit, errorCard };
    }

    window.MailerListSpecial = { create, moment };
})();
