// Mailer reader: toolbar, conversation cards with their mail frames, attachments and rule results.
// Head, toolbar and every card are painted on their own, so a star or read change never reloads a mail.
(function () {
    'use strict';

    const INLINE_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
    const RESPONSES = [['reply', 'reply', 'reply'], ['reply_all', 'replyAll', 'reply_all'], ['forward', 'forward', 'forward']];

    function mount(inst) {
        const V = window.MailerViews, { esc } = V;
        const t = (ctx, key, vars) => V.t(ctx, key, vars);
        const icon = (name, size = 18) => window.MailerIcons.icon(name, size);
        const root = inst.mailerRoot.querySelector('[data-reader]');
        root.innerHTML = `<div class="vd-mailer-reader-actions" data-reader-toolbar hidden></div>
            <div class="vd-mailer-reader-body" data-reader-content></div>
            <div class="vd-mailer-link-line" data-link-line aria-hidden="true" hidden></div>`;
        const toolbar = root.querySelector('[data-reader-toolbar]'), content = root.querySelector('[data-reader-content]');
        const linkLine = root.querySelector('[data-link-line]');
        const drawn = new WeakMap();
        const cards = new Map();                  // message id -> card
        let shown = '', head = null, stack = null, reply = null;

        function put(node, markup) {
            if (drawn.get(node) === markup) return;
            const active = node.contains(document.activeElement) ? document.activeElement : null;
            const signature = active ? [...active.attributes].filter(attr => attr.name.startsWith('data-'))
                .map(attr => `[${attr.name}="${V.cssEscape(attr.value)}"]`).join('') : '';
            node.innerHTML = markup;
            drawn.set(node, markup);
            if (signature) node.querySelector(signature)?.focus({ preventScroll: true });
        }

        const thread = () => inst.activeThreadData;
        const row = () => inst.threads.find(item => item.id === inst.activeThread) || thread();
        const can = capability => !!thread() && inst.app.can(thread(), capability);
        const findMessage = id => thread()?.messages?.find(item => String(item.id) === String(id));
        const whole = value => V.formatDate(value, inst.state.timezone);

        // ---- toolbar and head -----------------------------------------------------------------

        function toolButton(id, extra = '') {
            const status = inst.actions.status(id, [row()]);
            const label = inst.actions.label(id), key = inst.actions.key(id);
            const title = status.enabled ? label + (key ? ` (${key})` : '') : status.reason;
            return `<button type="button" class="vd-mailer-icon-button vd-mailer-reader-action vd-mailer-reader-action--icon${extra}" data-reader-action="${id}" aria-label="${esc(label)}" title="${esc(title)}" ${status.enabled ? '' : 'disabled'}>${icon(inst.actions.icon(id))}</button>`;
        }

        const offered = (id, capability) => can(capability) && !inst.actions.status(id, [row()]).hidden;

        function toolbarMarkup() {
            const snoozedView = inst.view === 'snoozed';
            const files = [
                offered('restore', 'restore') ? toolButton('restore') : offered('archive', 'archive') ? toolButton('archive') : '',
                offered('trash', 'trash') ? toolButton('trash') : '',
                offered('delete', 'delete') ? toolButton('delete', ' vd-mailer-danger') : '',
                offered('junk', 'junk') ? toolButton('junk') : ''
            ].join('');
            const sorting = [
                can('read') ? (snoozedView ? toolButton('unsnooze') : toolButton('snooze')) : '',
                offered('move', 'move') ? toolButton('move') : '',
                can('labels_write') ? toolButton('label_add') : ''
            ].join('');
            const at = inst.threads.findIndex(item => item.id === inst.activeThread);
            const step = (name, delta, glyph, disabled) => `<button type="button" class="vd-mailer-icon-button" data-do="${name}" title="${esc(t(inst.ctx, 'reader_' + (delta < 0 ? 'prev' : 'next')))}" aria-label="${esc(t(inst.ctx, 'reader_' + (delta < 0 ? 'prev' : 'next')))}" ${disabled ? 'disabled' : ''}>${icon(glyph)}</button>`;
            const total = Math.max(Number(inst.total) || 0, inst.threads.length);
            return `<button type="button" class="vd-mailer-icon-button vd-mailer-reader-back" data-reader-back title="${esc(t(inst.ctx, 'back_to_list'))}" aria-label="${esc(t(inst.ctx, 'back_to_list'))}">${icon('back')}</button>
                <span class="vd-mailer-reader-action-group vd-mailer-reader-action-group--files">${files}</span>
                <span class="vd-mailer-reader-action-group">${sorting}</span>
                <span class="vd-mailer-reader-position">${at >= 0 ? esc(t(inst.ctx, 'reader_position', { current: at + 1, total })) : ''}</span>
                ${step('prev', -1, 'chevronUp', at <= 0)}${step('next', 1, 'chevronDown', at < 0 || at >= inst.threads.length - 1)}
                <button type="button" class="vd-mailer-icon-button" data-reader-more aria-haspopup="menu" aria-expanded="false" title="${esc(t(inst.ctx, 'reader_more'))}" aria-label="${esc(t(inst.ctx, 'reader_more'))}">${icon('more')}</button>`;
        }

        function headMarkup() {
            const data = thread(), messages = data.messages || [];
            const current = messages[messages.length - 1] || {};
            const known = new Map((inst.state.labels || []).map(label => [String(label.id), label]));
            const labels = (row()?.labels || data.labels || current.labels || []).map(label => String(typeof label === 'string' ? label : label.id)).filter(id => known.has(id));
            // The reader has room for the thread roster, the list row does not.
            const participants = (data.participants || []).filter(Boolean).length;
            const chips = (participants > 2 ? `<span class="vd-mailer-participant-chip">${esc(t(inst.ctx, 'participants_count', { count: participants }))}</span>` : '')
                + labels.map(id => `<span class="vd-mailer-tag vd-mailer-label-chip">${esc(known.get(id).name || id)}${can('labels_write') ? `<button type="button" data-remove-label="${esc(id)}" aria-label="${esc(t(inst.ctx, 'remove_label'))}">${icon('close', 11)}</button>` : ''}</span>`).join('');
            return `<h2>${esc(data.subject || t(inst.ctx, 'no_subject'))}</h2>${chips ? `<p>${chips}</p>` : ''}`;
        }

        function responseButton([action, glyph, key], primary, open) {
            const label = t(inst.ctx, key);
            return open
                ? `<button type="button" class="vd-mailer-button vd-mailer-reader-action${primary ? ' vd-mailer-primary' : ''}" data-reader-action="${action}" data-reply-open="${action}">${icon(glyph, 16)}<span>${esc(label)}</span></button>`
                : `<button type="button" class="vd-mailer-icon-button vd-mailer-reader-action vd-mailer-reader-action--icon" data-reader-action="${action}" title="${esc(label)}" aria-label="${esc(label)}">${icon(glyph, 16)}</button>`;
        }

        // ---- message cards --------------------------------------------------------------------

        function cardHeadMarkup(message) {
            const sender = V.parseSender(message.from || t(inst.ctx, 'unknown_sender'));
            const recipients = [message.to, message.cc?.length ? 'Cc: ' + message.cc.join(', ') : ''].flat().filter(Boolean).join(' · ');
            const starred = row()?.starred ?? message.starred;
            return `${V.avatar(sender.name, { square: !V.isPerson(message.from), className: 'vd-mailer-avatar--message' })}
                <div class="vd-mailer-message-meta"><b>${esc(sender.name)}</b>${sender.address ? `<details class="vd-mailer-sender-address"><summary>${esc(t(inst.ctx, 'email_address'))}</summary><span>${esc(sender.address)}</span></details>` : ''}<span>${esc(recipients)}</span></div>
                <time>${esc(whole(message.date))}</time>
                ${can('star') ? `<button type="button" class="vd-mailer-icon-button vd-mailer-reader-star" data-reader-action="${starred ? 'unstar' : 'star'}" data-message-id="${esc(message.id)}" aria-label="${esc(t(inst.ctx, starred ? 'unstar' : 'star'))}" title="${esc(t(inst.ctx, starred ? 'unstar' : 'star'))}" aria-pressed="${!!starred}">${icon(starred ? 'starFilled' : 'star')}</button>` : ''}`;
        }

        function createCard(message) {
            const node = document.createElement('article');
            node.className = 'vd-mailer-message';
            node.dataset.messageCard = String(message.id);
            const attachments = message.attachments || [];
            const readError = message.read_error === 'message_unavailable' || message.read_error === 'message_unparsed' ? message.read_error : (message.read_error ? 'message_unavailable' : '');
            const notices = `${readError ? `<p class="vd-mailer-message-notice">${esc(t(inst.ctx, readError))}</p>` : ''}${message.html_skipped ? `<p class="vd-mailer-message-notice">${esc(t(inst.ctx, 'html_skipped'))}</p>` : ''}`;
            const remote = !!message.html && window.MailerContent.hasRemoteImages(message.html);
            const files = attachments.map(item => {
                const kind = V.fileKind(item.filename, item.content_type);
                return `<li><a href="${esc(inst.api.attachmentURL(message.id, item.id))}" download="${esc(item.filename)}"><span class="vd-mailer-file-kind" style="--c:${kind.colour}">${esc(kind.label)}</span><span><b>${esc(item.filename)}</b><small>${V.formatBytes(item.size)}</small></span></a></li>`;
            }).join('');
            node.innerHTML = `<header class="vd-mailer-message-head" data-message-head></header>
                <div class="vd-mailer-message-content">
                ${remote ? '<div class="vd-mailer-remote-warning" data-remote-line></div>' : ''}${notices}
                <div class="vd-mailer-message-body"></div>
                ${files ? `<ul class="vd-mailer-message-attachments" aria-label="${esc(t(inst.ctx, 'attachments'))}">${files}</ul>` : ''}
                <div class="vd-mailer-rule-runs" data-rule-runs-for="${esc(message.id)}"></div>
                <footer><button type="button" data-eml="${esc(message.id)}">${icon('download', 15)}<span>${esc(t(inst.ctx, 'download_message_eml'))}</span></button><span class="vd-mailer-message-replies" data-response-id="${esc(message.id)}"></span></footer></div>`;
            const card = { node, frame: null, urls: new Set(), abort: new AbortController(), remote };
            const body = node.querySelector('.vd-mailer-message-body');
            if (message.html) {
                card.wrap = document.createElement('div');
                card.wrap.className = 'vd-mailer-html-wrap';
                body.append(card.wrap);
            } else {
                const plain = document.createElement('div');
                plain.className = 'vd-mailer-plain-body';
                plain.innerHTML = window.MailerContent.plainBody(message.text || '', { quotedLabel: t(inst.ctx, 'quoted_message') });
                body.append(plain);
            }
            return card;
        }

        // The frame is measured, so it is mounted only once its card is part of the page.
        function mountFrame(card, message) {
            if (!card.wrap || card.frame) return;
            card.frame = window.MailerFrame.mount(card.wrap, {
                id: message.id, html: message.html, title: t(inst.ctx, 'email_content'), quotedLabel: t(inst.ctx, 'quoted_message'),
                allowRemote: inst.remoteImages.has(inst.activeThread),
                onLink: url => { linkLine.textContent = url; linkLine.hidden = !url; },
                onMail: href => inst.app.openCompose({ mailto: decodeURIComponent(href.replace(/^mailto:/i, '').split('?')[0]) }),
                onKey: event => inst.workflow.shortcutKey(inst, event),
                onPress: () => inst.layer.close()
            });
            card.wrap.dataset.surface = card.frame.frame.dataset.surface;
            loadInlineImages(card, message);
        }

        async function loadInlineImages(card, message) {
            const source = document.createElement('template');
            source.innerHTML = String(message.html);
            const normalize = window.MailerContent.normalizeContentID;
            const referenced = new Set(Array.from(source.content.querySelectorAll('img[src]'))
                .map(image => image.getAttribute('src') || '').filter(src => /^cid:/i.test(src)).map(normalize));
            if (!referenced.size) return;
            const images = new Map(), signal = card.abort.signal;
            for (const attachment of message.attachments || []) {
                const contentID = normalize(attachment.content_id);
                const declaredType = String(attachment.content_type || '').split(';')[0].trim().toLowerCase();
                if (!contentID || !referenced.has(contentID) || !INLINE_IMAGE_TYPES.has(declaredType)) continue;
                try {
                    const response = await fetch(inst.api.attachmentURL(message.id, attachment.id), { credentials: 'same-origin', cache: 'no-store', signal });
                    if (!response.ok) continue;
                    const responseType = String(response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
                    if (responseType && responseType !== 'application/octet-stream' && !INLINE_IMAGE_TYPES.has(responseType)) continue;
                    const blob = await response.blob();
                    if (blob.size > 8 * 1024 * 1024) continue;
                    if (signal.aborted) return;
                    const url = URL.createObjectURL(new Blob([blob], { type: declaredType }));
                    card.urls.add(url);
                    images.set(contentID, url);
                } catch (_) {
                    if (signal.aborted) return;
                }
            }
            if (images.size && !signal.aborted) card.frame?.setImages(images);
        }

        function dropCard(card) {
            card.abort.abort();
            card.frame?.dispose();
            for (const url of card.urls) URL.revokeObjectURL(url);
            card.urls.clear();
            card.node.remove();
        }

        function clear() {
            inst.inline?.close();
            cards.forEach(dropCard);
            cards.clear();
            linkLine.hidden = true;
            shown = '';
            head = stack = reply = null;
        }

        function syncCard(card, message, total) {
            put(card.node.querySelector('[data-message-head]'), cardHeadMarkup(message));
            const line = card.node.querySelector('[data-remote-line]');
            if (line) {
                const enabled = inst.remoteImages.has(inst.activeThread);
                put(line, `<span>${esc(t(inst.ctx, enabled ? 'remote_images_loaded' : 'remote_images_blocked'))}</span>${enabled ? '' : `<button type="button" class="vd-mailer-button" data-load-images>${esc(t(inst.ctx, 'load_remote_images'))}</button>`}`);
                if (enabled) card.frame?.allowRemote();
            }
            put(card.node.querySelector('[data-response-id]'), total > 1 && can('send') ? RESPONSES.map(response => responseButton(response, false, false)).join('') : '');
        }

        function paintState(html) {
            clear();
            toolbar.hidden = true;
            put(content, html);
        }

        function paint() {
            if (!inst.activeThread) { paintState(inst.home.overview()); return; }
            const data = thread();
            if (!data || data.id !== inst.activeThread) {
                paintState(inst.readerError
                    ? `<div class="vd-mailer-empty" role="alert"><span class="vd-mailer-empty-badge" aria-hidden="true">${icon('warning', 28)}</span><b>${esc(t(inst.ctx, 'message_load_failed'))}</b><button type="button" class="vd-mailer-button" data-reader-action="reload">${esc(t(inst.ctx, 'retry'))}</button></div>`
                    : `<div class="vd-mailer-reader-loading" role="status">${esc(t(inst.ctx, 'loading_message'))}</div>`);
                return;
            }
            const messages = data.messages || [];
            if (shown !== data.id) {
                clear();
                shown = data.id;
                content.innerHTML = '<header class="vd-mailer-reader-head"></header><div class="vd-mailer-message-stack"></div><div class="vd-mailer-reply-bar"></div>';
                drawn.delete(content);
                [head, stack, reply] = content.children;
                root.scrollTop = 0;
            }
            toolbar.hidden = false;
            put(toolbar, toolbarMarkup());
            put(head, headMarkup());
            const wanted = new Set(messages.map(message => String(message.id)));
            for (const [id, card] of cards) if (!wanted.has(id)) { dropCard(card); cards.delete(id); }
            messages.forEach((message, index) => {
                const id = String(message.id);
                const version = JSON.stringify([message.html || '', message.text || '', message.read_error || '', !!message.html_skipped, (message.attachments || []).map(item => item.id)]);
                let card = cards.get(id);
                if (card && card.version !== version) { dropCard(card); cards.delete(id); card = null; }
                if (!card) {
                    card = createCard(message);
                    card.version = version;
                    cards.set(id, card);
                }
                if (stack.children[index] !== card.node) stack.insertBefore(card.node, stack.children[index] || null);
                syncCard(card, message, messages.length);
                mountFrame(card, message);
                const open = !inst.expanded.get(data.id)?.has(id);      // the set holds folded messages
                card.node.classList.toggle('is-folded', !open);
                paintRuns(id);
            });
            put(reply, can('send') ? RESPONSES.map((response, index) => responseButton(response, index === 0, true)).join('') : '');
        }

        // ---- rule results ---------------------------------------------------------------------

        function paintRuns(messageId) {
            const node = cards.get(String(messageId))?.node.querySelector('[data-rule-runs-for]');
            if (!node) return;
            const state = inst.ruleRunsByMessage[String(messageId)] || {};
            let markup = '';
            if (state.loading) markup = `<p role="status">${esc(t(inst.ctx, 'rule_runs_loading'))}</p>`;
            else if (state.error) markup = `<p>${esc(t(inst.ctx, 'rule_runs_unavailable'))}</p><button type="button" class="vd-mailer-button" data-retry-rule-runs="${esc(messageId)}">${esc(t(inst.ctx, 'retry'))}</button>`;
            else if ((state.items || []).length) markup = `<section aria-label="${esc(t(inst.ctx, 'rule_runs_title'))}"><h3>${esc(t(inst.ctx, 'rule_runs_title'))}</h3><ul>${state.items.map(run => {
                const status = String(run.status);
                const statusKey = ({ pending: 'rule_run_pending', executing: 'rule_run_executing', unknown: 'rule_run_unknown', failed: 'rule_run_failed', completed: 'rule_run_completed', skipped: 'rule_run_skipped' })[status] || 'rule_run_unknown';
                const count = Number(run.action_count) || 0;
                const number = status === 'completed' ? count : Math.min(count || Number.MAX_SAFE_INTEGER, (Number(run.action_index) || 0) + 1);
                const progress = count && status !== 'skipped' ? `<small>${esc(t(inst.ctx, 'rule_run_action_progress', { current: number, total: count }))}</small>` : '';
                const help = ({ unknown: 'rule_run_unknown_help', failed: 'rule_run_failed_help' })[status];
                const explanation = help ? `<p class="vd-mailer-rule-run-error">${esc(t(inst.ctx, help))}</p>` : '';
                const diagnostic = run.error ? `<details class="vd-mailer-rule-run-diagnostic"><summary>${esc(t(inst.ctx, 'rule_run_error_details'))}</summary><p>${esc(run.error)}</p></details>` : '';
                const retry = ['failed', 'unknown'].includes(status) && !inst.state.readonly
                    ? `<button type="button" class="vd-mailer-button" data-retry-rule-run="${esc(run.rule_id)}" data-message-id="${esc(messageId)}" data-run-status="${esc(run.status)}">${esc(t(inst.ctx, 'retry'))}</button>` : '';
                return `<li data-rule-id="${esc(run.rule_id)}"><b>${esc(t(inst.ctx, statusKey))}</b>${progress}${explanation}${diagnostic}${retry}</li>`;
            }).join('')}</ul></section>`;
            put(node, markup);
        }

        async function loadRuns(threadId, messages) {
            if (!threadId || !messages.length || typeof inst.api.ruleRuns !== 'function') return;
            const targets = messages.filter(message => message.id);
            for (const message of targets) {
                const id = String(message.id);
                const state = inst.ruleRunsByMessage[id] || (inst.ruleRunsByMessage[id] = {});
                // Known runs stay visible while they refresh (no loading flash).
                if (state.items || state.error) continue;
                state.loading = true;
                state.error = false;
                paintRuns(id);
            }
            await Promise.all(targets.map(async message => {
                const id = String(message.id);
                const state = inst.ruleRunsByMessage[id];
                try {
                    const response = await inst.api.ruleRuns(id);
                    state.items = Array.isArray(response) ? response : response?.items || [];
                    state.error = false;
                } catch (_) { state.error = true; }
                finally {
                    state.loading = false;
                    if (!inst.disposed && inst.activeThread === threadId) paintRuns(id);
                }
            }));
        }

        async function retryRule(messageId, ruleId, status) {
            if (inst.state.readonly || !messageId || !ruleId) return;
            if (status === 'unknown') {
                const accepted = await inst.ctx.confirmDialog(t(inst.ctx, 'rule_run_retry_unknown_title'), t(inst.ctx, 'rule_run_retry_unknown_confirm'));
                if (!accepted || inst.disposed) return;
            }
            try {
                await inst.api.retryRuleRun(messageId, ruleId);
                inst.app.notice(t(inst.ctx, 'rule_run_retry_queued'));
                await loadRuns(inst.activeThread, thread()?.messages || []);
            } catch (error) { inst.app.showError(error); }
        }

        // ---- actions --------------------------------------------------------------------------

        function printThread() {
            const data = thread();
            if (!data) return;
            const quoted = t(inst.ctx, 'quoted_message');
            const body = data.messages.map(message => `<article><h2>${esc(message.subject || data.subject || '')}</h2><p><b>${esc(message.from || '')}</b> · ${esc(whole(message.date))}</p>${message.html ? window.MailerContent.cleanMailBody(message.html, { quotedLabel: quoted, foldQuotes: false }) : `<pre>${esc(message.text || '')}</pre>`}</article>`).join('<hr>');
            const popup = window.open('', '_blank');
            if (!popup) { inst.app.notice(t(inst.ctx, 'print_blocked'), { error: true }); return; }
            popup.opener = null;
            popup.onload = () => { try { popup.print(); } catch (_) {} };
            popup.document.write(`<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'none'; style-src 'unsafe-inline'; script-src 'none'; form-action 'none'; base-uri 'none'"><title>${esc(data.subject || t(inst.ctx, 'title'))}</title><style>body{font:15px/1.6 system-ui,sans-serif;max-width:850px;margin:40px auto;color:#1d2632}img{max-width:100%;height:auto}pre{white-space:pre-wrap}</style></head><body>${body}</body></html>`);
            popup.document.close();
        }

        const openEML = message => { if (message) window.open(inst.api.emlURL(message.id), '_blank', 'noopener'); };

        function run(action, anchor, messageId) {
            if (action === 'reload') { inst.app.openThread(inst.activeThread); return; }
            if (!thread()) return;
            if (action === 'reply' || action === 'reply_all' || action === 'forward') {
                if (can('send')) inst.inline.open(action, messageId);
                return;
            }
            if (action === 'print') { printThread(); return; }
            if (action === 'eml') { openEML(thread().messages?.slice(-1)[0]); return; }
            if (['snooze', 'move', 'label_add', 'label_remove'].includes(action)) inst.actions.pick(action, [inst.activeThread], anchor);
            else inst.actions.run(action, [inst.activeThread]);
        }

        function moreMenu(anchor) {
            const items = [];
            const entry = (id, label, name, action) => items.push({ id, label, icon: name, mailerIcon: name, hook: `data-reader-action="${id}"`, action });
            if (can('send')) for (const [action, glyph, key] of RESPONSES.slice(1)) entry(action, t(inst.ctx, key), glyph, () => run(action, anchor));
            entry('print', t(inst.ctx, 'print'), 'print', printThread);
            entry('eml', t(inst.ctx, 'download_eml'), 'download', () => run('eml', anchor));
            const actions = inst.actions.menu([inst.activeThread], anchor).map(item => item.separator ? item : Object.assign({ hook: `data-reader-action="${item.id}"` }, item));
            if (actions.length) items.push({ separator: true }, ...actions);
            inst.layer.menu(anchor, items, { label: t(inst.ctx, 'reader_more'), placement: 'bottom-end' });
        }

        function toggleMessage(id) {
            const card = cards.get(String(id));
            if (!card || cards.size < 2) return;
            const folded = inst.expanded.get(inst.activeThread) || new Set();
            const open = folded.has(String(id));
            if (open) folded.delete(String(id)); else folded.add(String(id));
            inst.expanded.set(inst.activeThread, folded);
            const body = card.node.querySelector('.vd-mailer-message-content');
            card.node.classList.toggle('is-folded', !open);
            window.MailerFeedback.fold(body, open, () => card.frame?.measure());
        }

        const focus = () => root.focus({ preventScroll: true });

        // Items of an open popover act through their own menu entry.
        const here = node => root.contains(node);
        inst.hooks.on('click', '[data-reader-action]', (event, node) => {
            if (!here(node)) return false;
            run(node.dataset.readerAction, node, node.closest('[data-response-id]')?.dataset.responseId);
        });
        inst.hooks.on('click', '[data-reader-more]', (event, node) => moreMenu(node));
        inst.hooks.on('click', '[data-reader-back]', () => inst.app.closeReader({ focus: true }));
        inst.hooks.on('click', '[data-do="prev"]', () => { inst.app.step(-1); });
        inst.hooks.on('click', '[data-do="next"]', () => { inst.app.step(1); });
        inst.hooks.on('click', '[data-remove-label]', (event, node) => { inst.actions.run('label_remove', [inst.activeThread], { label_id: node.dataset.removeLabel }); });
        inst.hooks.on('click', '[data-load-images]', () => {
            inst.remoteImages.add(inst.activeThread);
            inst.paint.now('reader');
            focus();
        });
        inst.hooks.on('click', '[data-eml]', (event, node) => {
            if (!here(node)) return false;
            openEML(findMessage(node.dataset.eml));
        });
        inst.hooks.on('click', '.vd-mailer-message-head', (event, node) => {
            if (event.target.closest('button, a, details')) return false;
            toggleMessage(node.closest('[data-message-card]').dataset.messageCard);
        });
        inst.hooks.on('click', '[data-retry-rule-runs]', (event, node) => {
            const message = findMessage(node.dataset.retryRuleRuns);
            if (message) loadRuns(inst.activeThread, [message]);
        });
        inst.hooks.on('click', '[data-retry-rule-run]', (event, node) => retryRule(node.dataset.messageId, node.dataset.retryRuleRun, node.dataset.runStatus));

        inst.paint.set('reader', paint);
        const unwatch = window.MailerFrame.watchTheme(() => cards.forEach(card => card.frame?.restyle()));

        return {
            paintRuns, loadRuns, toggleMessage, focus,
            dispose() { unwatch(); clear(); }
        };
    }

    window.MailerReader = { mount };
})();
