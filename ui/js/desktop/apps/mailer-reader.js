// Mailer reader: toolbar, headline and the conversation with its mail frames. Toolbar, head and every
// card are painted on their own, so a star or label change never reloads a mail.
// Words and cards: mailer-reader-parts.js, attachments: mailer-reader-files.js, AI: mailer-reader-assist.js.
(function () {
    'use strict';

    const INLINE_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
    const FOLD_OVER = 4;            // a longer run of read messages folds its middle away

    // Which messages of a conversation are hidden behind "3 more messages": the first and the last two of
    // a long run of closed messages stay as lines.
    function foldPlan(ids, open) {
        const hidden = [];
        for (let start = 0; start < ids.length; start++) {
            if (open.has(ids[start])) continue;
            let end = start;
            while (end < ids.length && !open.has(ids[end])) end++;
            if (end - start > FOLD_OVER) hidden.push(ids.slice(start + 1, end - 2));
            start = end;
        }
        return hidden;
    }

    function mount(inst) {
        const V = window.MailerViews, { esc } = V;
        const t = (ctx, key, vars) => V.t(ctx, key, vars);
        const icon = (name, size = 18) => window.MailerIcons.icon(name, size);
        const parts = window.MailerReaderParts.create(inst);
        const files = window.MailerReaderFiles.create(inst, parts);
        const assist = window.MailerReaderAssist.create(inst, parts);
        const root = inst.mailerRoot.querySelector('[data-reader]');
        root.innerHTML = `<div class="vd-mailer-reader-actions" data-reader-toolbar hidden></div>
            <div class="vd-mailer-reader-stage"><div class="vd-mailer-reader-body" data-reader-content></div>
            <div class="vd-mailer-link-line" data-link-line aria-hidden="true" hidden></div></div>
            <nav class="vd-mailer-reader-bar" data-reader-bar hidden></nav>`;
        const toolbar = root.querySelector('[data-reader-toolbar]'), content = root.querySelector('[data-reader-content]');
        const linkLine = root.querySelector('[data-link-line]'), bar = root.querySelector('[data-reader-bar]');
        const drawn = new WeakMap();
        const cards = new Map();                  // message id -> card
        const subjectsOpen = new Set();           // threads whose long subject was unfolded
        const runsOpen = new Map();               // message id -> rule line unfolded
        const unfolded = new Set();               // first hidden message of a middle part that was opened
        let shown = '', nodes = null, settle = null;
        // Under a finger the picture alone opens the contact card: two 44 px targets would not fit beside it.
        const touch = window.matchMedia('(pointer: coarse)');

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

        const thread = () => inst.activeThreadData?.id === inst.activeThread ? inst.activeThreadData : null;
        const row = () => inst.threads.find(item => item.id === inst.activeThread) || thread();
        const can = capability => !!row() && inst.app.can(row(), capability);
        const findMessage = id => thread()?.messages?.find(item => String(item.id) === String(id));
        const messageOf = node => findMessage(node.closest('[data-message-card]')?.dataset.messageCard);
        const place = () => (inst.state.folders || []).find(folder => folder.id === row()?.folder_id)?.kind || '';

        // ---- toolbar, head, phone bar ---------------------------------------------------------

        function toolButton(id) {
            const status = inst.actions.status(id, [row()]);
            const label = inst.actions.label(id), key = inst.actions.key(id);
            const title = status.enabled ? label + (key ? ` (${key})` : '') : status.reason;
            return `<button type="button" class="vd-mailer-icon-button vd-mailer-reader-action vd-mailer-reader-action--icon" data-reader-action="${id}" aria-label="${esc(label)}" title="${esc(title)}" ${status.enabled ? '' : 'disabled'}>${icon(inst.actions.icon(id), 19)}</button>`;
        }

        const offered = (id, capability) => can(capability) && !inst.actions.status(id, [row()]).hidden;

        // Deleting for good is in the bar only where the mail already is thrown away.
        function toolIds() {
            const thrown = ['trash', 'deleted', 'junk'].includes(place());
            const first = [
                offered('restore', 'restore') ? 'restore' : offered('archive', 'archive') ? 'archive' : '',
                thrown && offered('delete', 'delete') ? 'delete' : offered('trash', 'trash') ? 'trash' : '',
                !thrown && offered('junk', 'junk') ? 'junk' : ''
            ];
            const second = [
                can('read') ? (inst.view === 'snoozed' ? 'unsnooze' : 'snooze') : '',
                offered('move', 'move') ? 'move' : '',
                can('labels_write') ? 'label_add' : '',
                can('read_state') ? (row().unread || row().unread_count ? 'mark_read' : 'mark_unread') : ''
            ];
            return [first.filter(Boolean), second.filter(Boolean)];
        }

        function toolbarMarkup() {
            const [first, second] = toolIds();
            const group = (ids, extra) => `<span class="vd-mailer-reader-action-group${extra}">${ids.map(toolButton).join('')}</span>`;
            const at = inst.threads.findIndex(item => item.id === inst.activeThread);
            const step = (name, key, glyph, disabled) => {
                const label = t(inst.ctx, 'reader_' + name);
                return `<button type="button" class="vd-mailer-icon-button" data-do="${name}" title="${esc(`${label} (${V.keyName(key)})`)}" aria-label="${esc(label)}" ${disabled ? 'disabled' : ''}>${icon(glyph, 19)}</button>`;
            };
            const total = Math.max(Number(inst.total) || 0, inst.threads.length);
            const data = thread() || row() || {};
            const subject = V.threadSubject(data) || data.subject || t(inst.ctx, 'no_subject');
            const back = t(inst.ctx, 'back_to_list'), more = t(inst.ctx, 'reader_more');
            return `<button type="button" class="vd-mailer-icon-button vd-mailer-reader-back" data-reader-back title="${esc(back)} (Esc)" aria-label="${esc(back)}">${icon('back', 20)}</button>
                ${group(first, ' vd-mailer-reader-action-group--files')}${group(second, '')}
                <button type="button" class="vd-mailer-reader-subject" data-to-top title="${esc(subject)}">${esc(subject)}</button>
                <span class="vd-mailer-reader-position">${at >= 0 ? esc(t(inst.ctx, 'reader_position', { current: at + 1, total })) : ''}</span>
                ${step('prev', 'K', 'chevronUp', at <= 0)}${step('next', 'J', 'chevronDown', at < 0 || at >= inst.threads.length - 1)}
                <span class="vd-mailer-reader-rule" aria-hidden="true"></span>
                <button type="button" class="vd-mailer-icon-button" data-reader-more aria-haspopup="menu" aria-expanded="false" title="${esc(more)}" aria-label="${esc(more)}">${icon('more', 19)}</button>`;
        }

        function barMarkup(info) {
            const item = (action, glyph, label, primary) => `<button type="button" data-bar-action="${action}"${primary ? ' class="is-primary"' : ''}>${icon(glyph, 21)}<span>${esc(label)}</span></button>`;
            const [first, second] = toolIds();
            const archive = first.find(id => id === 'archive' || id === 'restore');
            const remove = first.find(id => id === 'trash' || id === 'delete');
            const later = second.find(id => id === 'snooze' || id === 'unsnooze');
            const reply = !can('send') || !info ? ''
                : info.silent ? item('forward', 'forward', t(inst.ctx, 'forward'), true)
                    : item(info.many ? 'reply_all' : 'reply', info.many ? 'replyAll' : 'reply', t(inst.ctx, 'reply'), true);
            return (archive ? item(archive, archive, t(inst.ctx, archive === 'archive' ? 'reader_bar_archive' : 'restore')) : '')
                + (later ? item(later, later === 'snooze' ? 'snooze' : 'unsnooze', t(inst.ctx, later === 'snooze' ? 'reader_bar_later' : 'unsnooze')) : '')
                + reply + (remove ? item(remove, remove === 'delete' ? 'deleteForever' : 'trash', t(inst.ctx, remove === 'delete' ? 'action_delete' : 'trash')) : '');
        }

        function labelsOfRow() {
            const data = thread();
            const current = data?.messages?.[data.messages.length - 1] || {};
            const known = new Map((inst.state.labels || []).map(label => [String(label.id), label]));
            return [...new Set((row()?.labels || data?.labels || current.labels || []).map(label => String(typeof label === 'string' ? label : label.id)))]
                .filter(id => known.has(id)).map(id => ({ id, name: known.get(id).name || id }));
        }

        // Painted from the list row first, so the headline stands before the mail has arrived.
        function headMarkup() {
            const data = thread() || row() || {};
            const full = data.subject || t(inst.ctx, 'no_subject');
            const short = V.threadSubject(data) || full;
            const chips = labelsOfRow().map(label => `<span class="vd-mailer-tag vd-mailer-label-chip" style="--c:${V.labelColour(label.id)}"><span>${esc(label.name)}</span>${can('labels_write') ? `<button type="button" data-remove-label="${esc(label.id)}" title="${esc(t(inst.ctx, 'remove_label'))}" aria-label="${esc(t(inst.ctx, 'remove_label') + ': ' + label.name)}">${icon('close', 11)}</button>` : ''}</span>`).join('');
            const summary = thread() && assist.offersSummary(thread())
                ? `<button type="button" class="vd-mailer-summarize" data-summarize>${icon('sparkle', 15)}<span>${esc(t(inst.ctx, 'reader_summarize'))}</span></button>` : '';
            const long = short.length > 80 && inst.mailerRoot.clientWidth < 720, whole = long && subjectsOpen.has(inst.activeThread);
            const fold = long ? ` data-subject-fold role="button" tabindex="0" aria-expanded="${whole}"` : '';
            return `<div class="vd-mailer-headline"><h2${long ? ` class="is-long${whole ? ' is-whole' : ''}"` : ''} title="${esc(full)}"${fold}>${esc(short)}</h2>${summary}</div>${chips ? `<p class="vd-mailer-head-chips">${chips}</p>` : ''}`;
        }

        // The subject shows in the toolbar while the headline is scrolled out of sight.
        function followHeadline() {
            const headline = nodes?.head.querySelector('h2');
            const room = toolbar.querySelector('[data-to-top]')?.clientWidth > 72;
            toolbar.classList.toggle('is-scrolled', room && !!headline && headline.getBoundingClientRect().bottom < content.getBoundingClientRect().top + 8);
        }

        // ---- message cards --------------------------------------------------------------------

        function createCard(message) {
            const node = document.createElement('article');
            node.className = 'vd-mailer-message';
            node.dataset.messageCard = String(message.id);
            node.innerHTML = `<div class="vd-mailer-message-line" data-unfold></div>
                <header class="vd-mailer-message-head" data-message-head></header>
                <div class="vd-mailer-message-details" data-details hidden></div>
                <div class="vd-mailer-message-content" data-message-content></div>`;
            return { node, frame: null, urls: new Set(), thumbs: new Map(), images: new Map(), abort: new AbortController(), built: false, details: false, version: '' };
        }

        // The body is only built once its card opens: folded mails load nothing.
        function buildContent(card, message) {
            if (card.built) return;
            card.built = true;
            const target = card.node.querySelector('[data-message-content]');
            const readError = message.read_error === 'message_unavailable' || message.read_error === 'message_unparsed' ? message.read_error : (message.read_error ? 'message_unavailable' : '');
            const notice = text => `<p class="vd-mailer-message-notice">${icon('warning', 16)}<span>${esc(text)}</span></p>`;
            const notices = readError ? notice(t(inst.ctx, readError)) : message.html_skipped ? notice(t(inst.ctx, 'html_skipped')) : '';
            const remote = !!window.DOMPurify && !!message.html && window.MailerContent.hasRemoteImages(message.html);
            target.innerHTML = `${parts.codeMarkup(parts.codeOf(message))}
                ${remote ? '<div class="vd-mailer-remote-warning" data-remote-line></div>' : ''}${notices}
                <div class="vd-mailer-message-body"></div>${files.markup(message)}`;
            const body = target.querySelector('.vd-mailer-message-body');
            if (message.html && window.DOMPurify) {
                card.wrap = document.createElement('div');
                card.wrap.className = 'vd-mailer-html-wrap';
                body.append(card.wrap);
            } else {
                const plain = document.createElement('div');
                plain.className = 'vd-mailer-plain-body';
                plain.innerHTML = window.MailerContent.plainBody(window.MailerContent.messageText(message).trim(), { quotedLabel: t(inst.ctx, 'quoted_message') });
                for (const quote of plain.querySelectorAll('details')) {
                    const before = quote.previousSibling;
                    if (before) before.textContent = before.textContent.replace(/\s+$/, '');
                }
                body.append(plain);
            }
            files.thumbs(card, message);
        }

        // The frame is measured, so it is mounted only once its card is part of the page.
        function mountFrame(card, message) {
            if (!card.wrap || card.frame) return;
            card.frame = window.MailerFrame.mount(card.wrap, {
                id: message.id, html: message.html, title: t(inst.ctx, 'email_content'), quotedLabel: t(inst.ctx, 'quoted_message'),
                allowRemote: inst.remoteImages.has(String(message.id)),
                onInline: cid => {
                    const item = card.inline?.get(cid);
                    if (item && !card.abort.signal.aborted) files.rendered(card, item.id);
                },
                onLink: showLink,
                onMail: href => inst.app.openCompose({ mailto: href }),
                onKey: event => { if (!printKey(event)) inst.workflow.shortcutKey(inst, event); },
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
            const signal = card.abort.signal;
            card.inline = new Map();
            for (const attachment of message.attachments || []) {
                const contentID = normalize(attachment.content_id);
                const declaredType = String(attachment.content_type || '').split(';')[0].trim().toLowerCase();
                if (!contentID || !referenced.has(contentID) || !INLINE_IMAGE_TYPES.has(declaredType)) continue;
                try {
                    if (card.inline.has(contentID)) continue;
                    const blob = await files.imageBlob(card, message, attachment);
                    if (signal.aborted) return;
                    if (!blob) continue;
                    const url = URL.createObjectURL(blob);
                    card.urls.add(url);
                    card.inline.set(contentID, attachment);
                    card.images.set(contentID, url);
                } catch (_) {
                    if (signal.aborted) return;
                }
            }
            const images = card.images;
            if (images.size && !signal.aborted) card.frame?.setImages(images);
        }

        function dropCard(card) {
            card.abort.abort();
            card.frame?.dispose();
            for (const url of card.urls) URL.revokeObjectURL(url);
            card.urls.clear();
            card.node.remove();
        }

        function cardHeadMarkup(card, message) {
            const who = parts.person(message.from || t(inst.ctx, 'unknown_sender'));
            const name = who.name;
            const picture = className => who.own ? parts.ownPicture(who.address, className) : V.avatar(name, { square: !V.isPerson(message.from), className });
            const starred = !!(row()?.starred ?? message.starred);
            const several = cards.size > 1;
            const words = parts.recipientsInWords(message);
            const tool = (hook, glyph, label, extra = '') => `<button type="button" class="vd-mailer-icon-button" ${hook} title="${esc(label)}" aria-label="${esc(label)}"${extra}>${icon(glyph, 18)}</button>`;
            const contact = `data-contact data-name="${esc(name)}" data-address="${esc(who.address)}"`;
            return `<button type="button" class="vd-mailer-sender-picture" ${contact} aria-label="${esc(t(inst.ctx, 'reader_contact', { name }))}">${picture('vd-mailer-avatar--message')}</button>
                <div class="vd-mailer-message-meta">
                    <p>${touch.matches ? `<b class="vd-mailer-sender-name">${esc(name)}</b>` : `<button type="button" class="vd-mailer-sender-name" ${contact} title="${esc(name)}">${esc(name)}</button>`}${who.address && who.address !== name ? `<span class="vd-mailer-sender-address" title="${esc(who.address)}">${esc(who.address)}</span>` : ''}</p>
                    ${words ? `<button type="button" class="vd-mailer-recipients" data-details-toggle aria-expanded="${card.details}" title="${esc(t(inst.ctx, 'reader_details'))}"><span>${esc(words)}</span>${icon(card.details ? 'chevronUp' : 'chevronDown', 13)}</button>` : ''}
                </div>
                <div class="vd-mailer-message-tools" data-response-id="${esc(message.id)}">
                    ${several ? `<button type="button" class="vd-mailer-sr vd-mailer-fold-button" data-fold>${esc(t(inst.ctx, 'reader_collapse'))}</button>` : ''}
                    <time datetime="${esc(message.date)}" title="${esc(parts.full(message.date))}"><span class="vd-mailer-time-long">${esc(parts.when(message.date))}</span><span class="vd-mailer-time-short">${esc(parts.when(message.date, true))}</span></time>
                    ${can('star') ? tool(`data-reader-action="${starred ? 'unstar' : 'star'}" data-star`, starred ? 'starFilled' : 'star', t(inst.ctx, starred ? 'unstar' : 'star'), ` aria-pressed="${starred}"`) : ''}
                    ${can('send') && (who.own || !V.takesNoAnswers(message)) ? tool('data-reader-action="reply"', 'reply', t(inst.ctx, 'reply')) : ''}
                    ${tool('data-message-more aria-haspopup="menu" aria-expanded="false"', 'more', t(inst.ctx, 'reader_message_more'))}
                </div>`;
        }

        function lineMarkup(message) {
            const who = parts.person(message.from || t(inst.ctx, 'unknown_sender'));
            const preview = window.MailerContent.messageText(message).split('\n').filter(line => line.trim() && !/^\s*>/.test(line)).join(' ').slice(0, 200);
            const name = who.own ? t(inst.ctx, 'reader_me') : who.name;
            return `<button type="button" data-unfold-button aria-expanded="false" title="${esc(t(inst.ctx, 'reader_expand'))}">
                ${who.own ? parts.ownPicture(who.address, 'vd-mailer-avatar--line') : V.avatar(who.name, { square: !V.isPerson(message.from), className: 'vd-mailer-avatar--line' })}<b>${esc(name)}</b><span>${esc(preview)}</span>
                <time datetime="${esc(message.date)}">${esc(parts.when(message.date, true))}</time></button>`;
        }

        function syncCard(card, message, open) {
            card.node.classList.toggle('is-folded', !open);
            card.node.classList.toggle('is-unread', !!message.unread);
            if (!open) { put(card.node.querySelector('[data-unfold]'), lineMarkup(message)); return; }
            put(card.node.querySelector('[data-message-head]'), cardHeadMarkup(card, message));
            const details = card.node.querySelector('[data-details]');
            details.hidden = !card.details;
            if (card.details) put(details, parts.detailsMarkup(message, thread()));
            buildContent(card, message);
            const line = card.node.querySelector('[data-remote-line]');
            if (line) {
                const enabled = inst.remoteImages.has(String(message.id));
                line.hidden = enabled;
                put(line, enabled ? '' : `${icon('imageOff', 16)}<span>${esc(t(inst.ctx, 'reader_images_hidden'))}</span><button type="button" data-load-images>${esc(t(inst.ctx, 'reader_images_load'))}</button>`);
                if (enabled) card.frame?.allowRemote();
            }
            mountFrame(card, message);
        }

        // ---- the conversation -----------------------------------------------------------------

        function clear() {
            inst.inline?.close();
            assist.detach();
            files.close();
            settle?.();
            cards.forEach(dropCard);
            cards.clear();
            runsOpen.clear();
            unfolded.clear();
            linkLine.hidden = true;
            shown = '';
            nodes = null;
            root.classList.remove('has-inline');
        }

        function paintState(html) {
            clear();
            toolbar.hidden = bar.hidden = true;
            put(content, html);
        }

        function frameOfMail(id) {
            clear();
            shown = id;
            content.innerHTML = `<div class="vd-mailer-reader-column" data-reader-column>
                <header class="vd-mailer-reader-head"></header><div data-ai-summary></div><div class="vd-mailer-rules" data-reader-rules></div>
                <div class="vd-mailer-message-stack"></div><div class="vd-mailer-reader-pending" data-pending hidden></div>
                <div data-ai-reply></div><div class="vd-mailer-reply-bar" data-reply-bar hidden></div></div>`;
            drawn.delete(content);
            const column = content.firstElementChild;
            nodes = {
                column, head: column.querySelector('.vd-mailer-reader-head'), rules: column.querySelector('[data-reader-rules]'),
                stack: column.querySelector('.vd-mailer-message-stack'), pending: column.querySelector('[data-pending]'),
                summary: column.querySelector('[data-ai-summary]'), suggestion: column.querySelector('[data-ai-reply]'),
                reply: column.querySelector('[data-reply-bar]'), ready: false
            };
            content.scrollTop = 0;
        }

        // What the list already knows about the mail, shown while the rest is on the way.
        function paintPending() {
            const item = row();
            if (!item) { put(nodes.head, ''); nodes.pending.hidden = false; put(nodes.pending, `<p role="status">${esc(t(inst.ctx, 'loading_message'))}</p>`); return; }
            const who = parts.person(item.from || '');
            put(nodes.head, headMarkup());
            nodes.pending.hidden = false;
            put(nodes.pending, `<article class="vd-mailer-message is-pending"><header class="vd-mailer-message-head">${V.avatar(who.name, { square: !V.isPerson(item.from), className: 'vd-mailer-avatar--message' })}
                <div class="vd-mailer-message-meta"><p><b class="vd-mailer-sender-name">${esc(who.name)}</b></p></div><div class="vd-mailer-message-tools"><time>${esc(parts.when(item.date))}</time></div></header>
                <div class="vd-mailer-message-content"><p class="vd-mailer-plain-body">${esc(item.preview || '')}</p><span class="vd-mailer-shimmer" role="status" aria-label="${esc(t(inst.ctx, 'loading_message'))}"><i></i><i></i></span></div></article>`);
        }

        function openSet(data) {
            let open = inst.expanded.get(data.id);
            const messages = data.messages || [];
            const last = String(messages[messages.length - 1]?.id || '');
            if (!open) {
                open = new Set(messages.filter(message => message.unread).map(message => String(message.id)));
                open.add(last);
                open.newest = last;
                inst.expanded.set(data.id, open);
            } else if (open.newest !== last) { open.add(last); open.newest = last; }    // a new mail arrived
            return open;
        }

        function paintStack(data) {
            const messages = data.messages || [];
            const open = openSet(data);
            const wanted = new Set(messages.map(message => String(message.id)));
            for (const [id, card] of cards) if (!wanted.has(id)) { dropCard(card); cards.delete(id); }
            const order = [];
            for (const message of messages) {
                const id = String(message.id);
                const version = JSON.stringify([message.html || '', message.text || '', message.read_error || '', !!message.html_skipped, (message.attachments || []).map(item => item.id)]);
                let card = cards.get(id);
                if (card && card.version !== version) { dropCard(card); cards.delete(id); card = null; }
                if (!card) { card = createCard(message); card.version = version; cards.set(id, card); }
                order.push(card);
            }
            const hidden = new Map();               // first hidden id -> ids
            for (const run of foldPlan(messages.map(message => String(message.id)), open)) {
                if (!unfolded.has(run[0])) hidden.set(run[0], run);
            }
            const covered = new Set([...hidden.values()].flat());
            const wantedNodes = [];
            order.forEach((card, index) => {
                const id = String(messages[index].id);
                const run = hidden.get(id);
                if (run) {
                    let fold = nodes.stack.querySelector(`[data-unfold-run="${V.cssEscape(id)}"]`);
                    if (!fold) {
                        fold = document.createElement('button');
                        fold.type = 'button';
                        fold.className = 'vd-mailer-fold';
                        fold.dataset.unfoldRun = id;
                    }
                    fold.textContent = V.tn(inst.ctx, 'reader_folded', run.length, { count: run.length });
                    wantedNodes.push(fold);
                }
                card.node.hidden = covered.has(id);
                wantedNodes.push(card.node);
            });
            const keep = new Set(wantedNodes);
            [...nodes.stack.children].forEach(node => { if (!keep.has(node)) node.remove(); });
            wantedNodes.forEach((node, index) => { if (nodes.stack.children[index] !== node) nodes.stack.insertBefore(node, nodes.stack.children[index] || null); });
            order.forEach((card, index) => { if (!card.node.hidden) syncCard(card, messages[index], open.has(String(messages[index].id))); });
        }

        // The reader starts at the first unread message, else the newest, not at the top of the oldest one.
        function startAt(data, unreadFirst) {
            const messages = data.messages || [];
            const card = cards.get(String((unreadFirst || messages[messages.length - 1])?.id));
            if (!card || messages.length < 2) return;
            let done = false;
            const stop = () => {
                if (done) return;
                done = true;
                observer.disconnect();
                clearTimeout(timer);
                ['wheel', 'pointerdown', 'keydown', 'touchstart'].forEach(type => content.removeEventListener(type, stop));
                settle = null;
            };
            const apply = () => {
                if (!card.node.isConnected) return;
                const box = content.getBoundingClientRect(), own = card.node.getBoundingClientRect();
                const top = own.top - box.top + content.scrollTop;
                // Nothing moves while the card fits or starts in the upper part, so the headline stays.
                if (top + own.height > box.height && top > box.height * .45) content.scrollTop = Math.max(0, top - 58);
            };
            // Mail frames above and below get their height a little later.
            const observer = new ResizeObserver(apply);
            observer.observe(nodes.column);
            const timer = setTimeout(stop, 1500);
            ['wheel', 'pointerdown', 'keydown', 'touchstart'].forEach(type => content.addEventListener(type, stop, { passive: true }));
            settle = stop;
            apply();
        }

        function paintReply(data) {
            const info = can('send') ? parts.replyInfo(data) : null;
            nodes.reply.hidden = !info;
            nodes.reply.classList.toggle('is-silent', !!info?.silent);
            const newest = data.messages?.[data.messages.length - 1];
            const readable = !!newest && !((newest.read_error || newest.html_skipped) && !window.MailerContent.messageText(newest));
            if (info) put(nodes.reply, parts.replyMarkup(data, info, inst.inline?.keptFor(data.id), readable && assist.usable()));
            return info;
        }

        function paint() {
            if (!inst.activeThread) { paintState(inst.home.overview()); return; }
            const data = thread();
            if (!data && inst.readerError) {
                paintState(`<div class="vd-mailer-empty" role="alert"><span class="vd-mailer-empty-badge" aria-hidden="true">${icon('warning', 28)}</span><b>${esc(t(inst.ctx, 'message_load_failed'))}</b><button type="button" class="vd-mailer-button" data-reader-action="reload">${esc(t(inst.ctx, 'retry'))}</button></div>`);
                toolbar.hidden = false;
                put(toolbar, `<button type="button" class="vd-mailer-icon-button vd-mailer-reader-back" data-reader-back aria-label="${esc(t(inst.ctx, 'back_to_list'))}" title="${esc(t(inst.ctx, 'back_to_list'))}">${icon('back', 20)}</button>`);
                return;
            }
            if (shown !== inst.activeThread) frameOfMail(inst.activeThread);
            toolbar.hidden = !row();
            if (row()) put(toolbar, toolbarMarkup());
            if (!data) { bar.hidden = true; paintPending(); followHeadline(); return; }
            const first = !nodes.ready;
            const unreadFirst = first ? (data.messages || []).find(message => message.unread) : null;
            nodes.pending.hidden = true;
            nodes.pending.innerHTML = '';
            drawn.delete(nodes.pending);
            put(nodes.head, headMarkup());
            paintStack(data);
            paintRules();
            const info = paintReply(data);
            bar.hidden = false;
            put(bar, barMarkup(info));
            assist.attach({ summary: nodes.summary, reply: nodes.suggestion, thread: data.id, root });
            if (first) {
                nodes.ready = true;
                startAt(data, unreadFirst);
                inst.inline?.restore();
            }
            followHeadline();
        }

        // ---- rule results ---------------------------------------------------------------------

        function paintRules() {
            for (const message of thread()?.messages || []) paintRuns(String(message.id));
        }

        function paintRuns(messageId) {
            if (!nodes || !findMessage(messageId)) return;
            const state = inst.ruleRunsByMessage[String(messageId)] || {};
            let node = nodes.rules.querySelector(`[data-rule-runs-for="${V.cssEscape(String(messageId))}"]`);
            if (!node) {
                if (!state.error && !(state.items || []).length) return;
                node = document.createElement('div');
                node.className = 'vd-mailer-rule-runs';
                node.dataset.ruleRunsFor = String(messageId);
                nodes.rules.append(node);
            }
            // A failure opens the line, and it stays open while the retry runs.
            if ((state.items || []).some(run => run.status === 'failed' || run.status === 'unknown') && !runsOpen.has(String(messageId))) runsOpen.set(String(messageId), true);
            put(node, parts.rulesMarkup(String(messageId), state, !!runsOpen.get(String(messageId))));
        }

        async function loadRuns(threadId, messages) {
            if (!threadId || !messages.length || typeof inst.api.ruleRuns !== 'function') return;
            const targets = messages.filter(message => message.id);
            await Promise.all(targets.map(async message => {
                const id = String(message.id);
                const state = inst.ruleRunsByMessage[id] || (inst.ruleRunsByMessage[id] = {});
                const turn = state.request = Symbol();
                const current = () => !inst.disposed && inst.activeThread === threadId &&
                    inst.ruleRunsByMessage[id] === state && state.request === turn;
                try {
                    const response = await inst.api.ruleRuns(id);
                    if (!current()) return;
                    state.items = Array.isArray(response) ? response : response?.items || [];
                    state.error = false;
                } catch (_) { if (!current()) return; state.error = true; }
                paintRuns(id);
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

        function showLink(url) {
            linkLine.hidden = !url;
            if (!url) return;
            if (/^mailto:/i.test(url)) { linkLine.innerHTML = `${esc(t(inst.ctx, 'reader_mail_to'))} <b>${esc(url.slice(7).split('?')[0])}</b>`; return; }
            // The host stands out: it is what tells where a click really goes.
            let host = '', rest = url;
            try { const parsed = new URL(url); host = parsed.host; rest = parsed.pathname + parsed.search + parsed.hash; if (rest === '/') rest = ''; } catch (_) {}
            linkLine.innerHTML = `${esc(t(inst.ctx, 'reader_opens'))} <b>${esc(host)}</b>${esc(rest)}`;
        }

        function printThread() {
            const data = thread();
            if (!data) return;
            const images = new Map([...cards].map(([id, card]) => [id, card.images]));
            parts.print(data, images, inst.remoteImages);
        }

        function printKey(event) {
            if (!(event.ctrlKey || event.metaKey) || event.altKey || String(event.key).toLowerCase() !== 'p' || !thread()) return false;
            event.preventDefault();
            printThread();
            return true;
        }

        function run(action, anchor, messageId) {
            if (action === 'reload') { inst.app.openThread(inst.activeThread); return; }
            if (!row()) return;
            if (action === 'reply' || action === 'reply_all' || action === 'forward') {
                if (can('send')) inst.inline.open(action, messageId);
                return;
            }
            if (action === 'print') { printThread(); return; }
            if (action === 'eml') { const last = thread()?.messages?.slice(-1)[0]; if (last) parts.saveEML(last); return; }
            if (['snooze', 'move', 'label_add', 'label_remove'].includes(action)) inst.actions.pick(action, [inst.activeThread], anchor);
            else {
                if (action === 'star') window.MailerFeedback.sparks(anchor);
                inst.actions.run(action, [inst.activeThread]);
            }
        }

        const entry = (id, label, name, action) => ({ id, label, icon: name, mailerIcon: name, hook: `data-reader-action="${id}"`, action });

        function moreMenu(anchor) {
            const items = [];
            if (can('send')) for (const [action, glyph, key] of [['reply_all', 'replyAll', 'reply_all'], ['forward', 'forward', 'forward']]) items.push(entry(action, t(inst.ctx, key), glyph, () => run(action, anchor)));
            items.push(entry('print', t(inst.ctx, 'print'), 'print', printThread), entry('eml', t(inst.ctx, 'download_eml'), 'download', () => run('eml', anchor)));
            const actions = inst.actions.menu([inst.activeThread], anchor)
                .filter(item => item.separator || !(inst.state.readonly && item.disabled))
                .map(item => item.separator ? item : Object.assign({ hook: `data-reader-action="${item.id}"` }, item));
            while (actions[0]?.separator) actions.shift();
            while (actions[actions.length - 1]?.separator) actions.pop();
            if (actions.length) items.push({ separator: true }, ...actions);
            inst.layer.menu(anchor, items, { label: t(inst.ctx, 'reader_more'), placement: 'bottom-end' });
        }

        function messageMenu(anchor) {
            const message = messageOf(anchor);
            if (!message) return;
            const items = [];
            if (can('send')) for (const [action, glyph, key] of [['reply', 'reply', 'reply'], ['reply_all', 'replyAll', 'reply_all'], ['forward', 'forward', 'forward']]) {
                items.push({ label: t(inst.ctx, key), icon: glyph, mailerIcon: glyph, hook: `data-message-action="${action}"`, action: () => run(action, anchor, message.id) });
            }
            if (items.length) items.push({ separator: true });
            items.push({ label: t(inst.ctx, 'download_message_eml'), icon: 'download', mailerIcon: 'download', hook: `data-eml="${esc(message.id)}"`, action: () => parts.saveEML(message) },
                { label: t(inst.ctx, 'print'), icon: 'print', mailerIcon: 'print', hook: 'data-message-action="print"', action: printThread });
            inst.layer.menu(anchor, items, { label: t(inst.ctx, 'reader_message_more'), placement: 'bottom-end' });
        }

        // Folding moves the height, so the messages below glide instead of jumping.
        function toggleMessage(id) {
            const card = cards.get(String(id)), data = thread();
            const message = findMessage(id);
            if (!card || !data || !message || cards.size < 2) return;
            const open = openSet(data);
            const opening = !open.has(String(id));
            const from = card.node.getBoundingClientRect().height;
            if (opening) open.add(String(id)); else open.delete(String(id));
            syncCard(card, message, opening);
            card.frame?.measure();
            card.node.querySelector(opening ? 'button.vd-mailer-sender-name, [data-details-toggle]' : '[data-unfold-button]')?.focus({ preventScroll: true });
            if (window.MailerFeedback.reduced() || !card.node.animate) return;
            card.node.style.overflow = 'hidden';
            const animation = card.node.animate([{ height: from + 'px' }, { height: card.node.getBoundingClientRect().height + 'px' }], { duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)' });
            animation.onfinish = animation.oncancel = () => { card.node.style.overflow = ''; };
        }

        const focus = () => root.focus({ preventScroll: true });

        // Items of an open popover act through their own menu entry.
        const here = node => root.contains(node);
        const on = (selector, handler) => inst.hooks.on('click', selector, (event, node) => here(node) ? handler(node, event) : false);
        on('[data-reader-action]', node => run(node.dataset.readerAction, node, node.closest('[data-response-id]')?.dataset.responseId));
        on('[data-bar-action]', node => run(node.dataset.barAction, node));
        on('[data-reader-more]', moreMenu);
        on('[data-message-more]', messageMenu);
        on('[data-reader-back]', () => inst.app.closeReader({ focus: true }));
        on('[data-do="prev"]', () => { inst.app.step(-1); });
        on('[data-do="next"]', () => { inst.app.step(1); });
        on('[data-remove-label]', node => { inst.actions.run('label_remove', [inst.activeThread], { label_id: node.dataset.removeLabel }); focus(); });
        on('[data-load-images]', node => {
            inst.remoteImages.add(String(messageOf(node).id));
            inst.paint.now('reader');
            focus();
        });
        on('[data-unfold-button]', node => toggleMessage(node.closest('[data-message-card]').dataset.messageCard));
        on('[data-fold]', node => toggleMessage(node.closest('[data-message-card]').dataset.messageCard));
        on('[data-unfold-run]', node => {
            const next = node.nextElementSibling;
            unfolded.add(node.dataset.unfoldRun);
            paintStack(thread());
            next?.querySelector('[data-unfold-button]')?.focus({ preventScroll: true });
        });
        on('.vd-mailer-message-head', (node, event) => {
            if (event.target.closest('button, a') || !window.getSelection().isCollapsed || !node.closest('[data-message-card]')) return false;
            toggleMessage(node.closest('[data-message-card]').dataset.messageCard);
        });
        on('[data-details-toggle]', node => {
            const card = cards.get(node.closest('[data-message-card]').dataset.messageCard);
            card.details = !card.details;
            syncCard(card, messageOf(node), true);
        });
        on('.vd-mailer-plain-body a[href^="mailto:"]', (node, event) => {
            event.preventDefault();
            inst.app.openCompose({ mailto: node.getAttribute('href') });
        });
        on('[data-view-attachment]', node => { files.open(messageOf(node), node.dataset.viewAttachment, node); });
        on('[data-file]', (node, event) => {
            event.preventDefault();
            files.saveOne(messageOf(node), node.dataset.file);
        });
        on('[data-load-all]', node => { files.saveAll(messageOf(node), node); });
        on('[data-copy-code]', node => { parts.copyCode(node); });
        on('[data-summarize]', () => { assist.start('summary'); });
        on('[data-suggest]', node => { assist.start('reply', node.dataset.suggest); });
        on('[data-ai]', node => { assist.press(node.dataset.ai); });
        on('[data-reply-field]', node => {
            if (inst.inline.keptFor(inst.activeThread)) inst.inline.resume(); else inst.inline.open(node.dataset.replyField);
        });
        on('[data-toggle-runs]', node => {
            const id = node.dataset.toggleRuns;
            runsOpen.set(id, !runsOpen.get(id));
            paintRuns(id);
        });
        on('[data-retry-rule-runs]', node => {
            const message = findMessage(node.dataset.retryRuleRuns);
            if (message) loadRuns(inst.activeThread, [message]);
        });
        on('[data-retry-rule-run]', node => { retryRule(node.dataset.messageId, node.dataset.retryRuleRun, node.dataset.runStatus); });
        // The contact card lives in the popover layer, outside the reader.
        inst.hooks.on('click', '[data-contact]', (event, node) => { parts.contactCard(node); });
        inst.hooks.on('click', '[data-contact-action]', (event, node) => { parts.contactAction(node.dataset.contactAction, node.dataset.address); });

        const hover = event => {
            const link = event.target.closest?.('.vd-mailer-plain-body a[href]');
            if (link) showLink(link.href);
            else if (!linkLine.hidden && event.target.tagName !== 'IFRAME') showLink('');
        };
        const unfoldSubject = () => {
            if (!subjectsOpen.delete(inst.activeThread)) subjectsOpen.add(inst.activeThread);
            put(nodes.head, headMarkup());
            followHeadline();
        };
        on('[data-subject-fold]', () => { unfoldSubject(); });
        content.addEventListener('keydown', event => {
            if ((event.key !== 'Enter' && event.key !== ' ') || !event.target.matches('[data-subject-fold]')) return;
            event.preventDefault();
            event.stopPropagation();
            unfoldSubject();
            nodes.head.querySelector('h2').focus({ preventScroll: true });
        });
        content.addEventListener('scroll', followHeadline, { passive: true });
        on('[data-to-top]', () => {
            settle?.();
            content.scrollTo({ top: 0, behavior: window.MailerFeedback.reduced() ? 'auto' : 'smooth' });
            focus();
        });
        content.addEventListener('pointerover', hover);
        content.addEventListener('focusin', hover);
        const keys = event => { printKey(event); };
        inst.mailerRoot.addEventListener('keydown', keys, true);

        // Phone: a swipe from the left edge goes back. Wide tables inside a mail keep their own swipes.
        let swipe = null;
        const swipeEnd = cancel => {
            if (!swipe) return;
            const far = !cancel && swipe.dx > Math.min(110, root.clientWidth * .3);
            swipe = null;
            root.style.transform = '';
            root.style.transition = '';
            if (far) inst.app.closeReader({ focus: false });
        };
        root.addEventListener('touchstart', event => {
            const touch = event.touches[0], left = root.getBoundingClientRect().left;
            swipe = event.touches.length === 1 && inst.mailerRoot.clientWidth < 720 && touch.clientX - left < 36 ? { x: touch.clientX, y: touch.clientY, dx: 0, locked: false } : null;
        }, { passive: true });
        root.addEventListener('touchmove', event => {
            if (!swipe) return;
            const dx = event.touches[0].clientX - swipe.x, dy = event.touches[0].clientY - swipe.y;
            if (!swipe.locked) {
                if (Math.abs(dy) > 12 && Math.abs(dy) > dx) { swipe = null; return; }
                if (dx < 14) return;
                swipe.locked = true;
            }
            swipe.dx = Math.max(0, dx);
            root.style.transition = 'none';
            root.style.transform = `translateX(${swipe.dx}px)`;
        }, { passive: true });
        root.addEventListener('touchend', () => swipeEnd(false));
        root.addEventListener('touchcancel', () => swipeEnd(true));

        inst.paint.set('reader', paint);
        const unwatch = window.MailerFrame.watchTheme(() => cards.forEach(card => card.frame?.restyle()));

        return {
            paintRuns, loadRuns, toggleMessage, focus,
            dispose() {
                unwatch();
                inst.mailerRoot.removeEventListener('keydown', keys, true);
                clear();
                assist.dispose();
            }
        };
    }

    window.MailerReader = { mount, foldPlan };
})();
