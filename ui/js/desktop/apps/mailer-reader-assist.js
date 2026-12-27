// Mailer reader and the writing help: summary of a conversation and a suggested reply. Nothing is
// sent without a click, and the first use per session names the provider and shows the text.
(function () {
    'use strict';

    const MAX_BYTES = 32768;
    const SUMMARY_FROM = { messages: 3, characters: 1200 };
    // Providers the person already agreed to in this browser session, keyed by the server's routing policy.
    const agreed = new Set();

    const bytes = value => new TextEncoder().encode(value).length;

    function cutBytes(text, limit) {
        const data = new TextEncoder().encode(text);
        return data.length <= limit ? text : new TextDecoder().decode(data.slice(0, limit)).replace(/\uFFFD+$/, '');
    }

    function create(inst, parts) {
        const V = window.MailerViews, { esc } = V;
        const t = (key, vars) => V.t(inst.ctx, key, vars);
        const icon = (name, size = 18) => window.MailerIcons.icon(name, size);
        const cards = new Map();                    // thread id -> card state
        let slots = null;                           // { summary, reply, shown }

        const providers = () => inst.state?.providers || [];
        const usable = () => !inst.state?.readonly && !!(providers().length || inst.state?.default_provider_id);
        const provider = () => providers().find(item => item.id === inst.state.default_provider_id) || providers()[0] || null;
        const nameOf = item => item ? (item.name || item.id) : t('provider_default');
        const modelName = item => item ? nameOf(item) + (item.model ? ` (${item.model})` : '') : t('provider_default');
        const consentKey = () => `${inst.state.assist_policy || ''}|${inst.state.default_provider_id || ''}`;

        const plainText = message => window.MailerContent.messageText(message).split('\n').filter(line => !/^\s*>/.test(line)).join('\n').replace(/\n{3,}/g, '\n\n').trim();

        function offersSummary(thread) {
            const messages = thread?.messages || [];
            if (!usable()) return false;
            if (messages.length >= SUMMARY_FROM.messages) return true;
            return messages.reduce((sum, message) => sum + plainText(message).length, 0) >= SUMMARY_FROM.characters;
        }

        // Cut between messages and reserve the newline between text and context.
        function conversation(thread) {
            const limit = inst.state.assist_guardian && inst.state.assist_scan_bytes ? Math.min(MAX_BYTES, inst.state.assist_scan_bytes - 1) : MAX_BYTES;
            const messages = [...(thread.messages || [])].reverse();
            const blocks = [];
            let size = 0;
            for (const message of messages) {
                const block = `From: ${message.from || ''}\nTo: ${[...(message.to || []), ...(message.cc || [])].join(', ')}\nDate: ${message.date || ''}\nSubject: ${message.subject || thread.subject || ''}\n\n${plainText(message)}`;
                const added = bytes(block) + (blocks.length ? 7 : 0);
                if (size + added > limit) {
                    if (!blocks.length) blocks.push(cutBytes(block, limit));
                    break;
                }
                blocks.push(block);
                size += added;
            }
            const cut = blocks.length < messages.length || messages.length === 1 && bytes(blocks[0] || '') >= limit;
            return { text: blocks.join('\n\n---\n\n'), cut, count: blocks.length };
        }

        function languageName() {
            const code = document.documentElement.lang || 'en';
            try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(code.split('-')[0]); } catch (_) { return 'English'; }
        }

        // ---- the card -------------------------------------------------------------------------

        const close = (label = t('close')) => `<button type="button" class="vd-mailer-icon-button" data-ai="close" title="${esc(label)}" aria-label="${esc(label)}">${icon('close', 16)}</button>`;

        function markup(card) {
            const reply = card.kind === 'reply';
            const cut = card.source.cut ? `<p class="vd-mailer-ai-note">${esc(t(card.phase === 'consent' ? 'reader_ai_cut' : 'reader_ai_cut_done', { count: card.source.count }))}</p>` : '';
            let body = '';
            if (card.phase === 'consent') {
                const guardian = inst.state.assist_guardian;
                const sentence = t(reply ? 'reader_ai_consent_reply' : 'reader_ai_consent_summary', { provider: modelName(provider()) });
                body = `<p class="vd-mailer-ai-lead">${esc(sentence)}</p>
                    ${guardian ? `<p class="vd-mailer-ai-note">${esc(t('reader_ai_guard', { provider: modelName(guardian) }))}</p>` : ''}
                    <p class="vd-mailer-ai-note">${esc(t('reader_ai_not_sent'))}</p>${cut}
                    <details class="vd-mailer-ai-text"><summary>${esc(t('reader_ai_show_text'))}</summary><pre tabindex="0">${esc(card.source.text)}</pre></details>
                    <div class="vd-mailer-ai-buttons"><button type="button" class="vd-mailer-button vd-mailer-primary" data-ai="go">${esc(t(reply ? 'reader_ai_go_reply' : 'reader_summarize'))}</button><button type="button" class="vd-mailer-button" data-ai="close">${esc(t('cancel'))}</button></div>`;
            } else if (card.phase === 'running') {
                body = `<div class="vd-mailer-ai-running"><span role="status">${esc(t(reply ? 'reader_ai_running_reply' : 'reader_ai_running_summary'))}</span><i aria-hidden="true"></i><button type="button" class="vd-mailer-button" data-ai="cancel">${esc(t('cancel'))}</button></div>`;
            } else if (card.phase === 'error') {
                body = `<p class="vd-mailer-ai-lead" role="alert">${esc(t(card.error))}</p>
                    <div class="vd-mailer-ai-buttons">${card.error === 'reader_ai_refused' ? '' : `<button type="button" class="vd-mailer-button" data-ai="again">${esc(t('retry'))}</button>`}<button type="button" class="vd-mailer-button" data-ai="close">${esc(t('close'))}</button></div>`;
            } else if (reply) {
                body = `<footer><span>${esc(t('reader_ai_by_reply', { provider: card.by }))}</span>${close()}</footer>`;
            } else {
                const lines = card.text.split('\n').map(line => line.replace(/^\s*(?:[-*•–]|\d+[.)])\s+/, '').trim()).filter(Boolean);
                body = `<ul>${lines.map(line => `<li>${esc(line).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')}</li>`).join('')}</ul>${cut}
                    <footer><span>${esc(t('reader_ai_by_summary', { provider: card.by }))}</span>
                    <button type="button" class="vd-mailer-icon-button" data-ai="copy" title="${esc(t('reader_copy'))}" aria-label="${esc(t('reader_copy'))}">${icon('copy', 16)}</button>${close()}</footer>`;
            }
            return `<section class="vd-mailer-ai is-${card.phase}" data-ai-card="${card.kind}" aria-label="${esc(t(reply ? 'reader_suggest' : 'reader_summarize'))}">${icon('sparkle')}${body}</section>`;
        }

        function paint() {
            if (!slots || inst.disposed) return;
            const card = cards.get(slots.thread);
            for (const [node, kind] of [[slots.summary, 'summary'], [slots.reply, 'reply']]) {
                const next = card && card.kind === kind && usable() ? markup(card) : '';
                if (node.aiMarkup === next) continue;
                const held = node.contains(document.activeElement);
                node.innerHTML = next;
                node.aiMarkup = next;
                if (held) node.querySelector('button')?.focus({ preventScroll: true });
            }
        }

        // ---- flow -----------------------------------------------------------------------------

        function start(kind, replyType) {
            const thread = inst.activeThreadData;
            if (!thread || !usable()) return;
            cards.get(thread.id)?.controller?.abort();
            const card = { kind, replyType, phase: 'consent', source: conversation(thread), text: '', by: nameOf(provider()), error: '', controller: null };
            cards.set(thread.id, card);
            if (agreed.has(consentKey())) run(thread.id, card);
            else {
                paint();
                (kind === 'reply' ? slots.reply : slots.summary).querySelector('[data-ai="go"]')?.focus({ preventScroll: true });
                (kind === 'reply' ? slots.reply : slots.summary).scrollIntoView?.({ block: 'nearest' });
            }
        }

        async function run(threadId, card) {
            agreed.add(consentKey());
            const reply = card.kind === 'reply';
            const controller = card.controller = new AbortController();
            card.phase = 'running';
            paint();
            (reply ? slots?.reply : slots?.summary)?.querySelector('[data-ai="cancel"]')?.focus({ preventScroll: true });
            const language = languageName();
            const request = {
                action: reply ? 'reply' : 'summarize', draft_id: '', revision: 0, provider_id: inst.state.default_provider_id || '',
                context: reply ? card.source.text : '', assist_policy: inst.state.assist_policy || '',
                instruction: reply ? `Write in ${language}. Keep it short and natural, without a subject line.` : `Write in ${language}. Three to five short lines, one point per line, no headings and no bullet characters.`,
                language: '', text: reply ? '' : card.source.text, signal: controller.signal
            };
            const current = () => !inst.disposed && cards.get(threadId) === card && card.controller === controller;
            try {
                const result = await inst.api.assist(request);
                if (!current()) return;
                const text = String((result.preview || result).text || '').trim();
                if (!text) throw new Error('ai_incomplete');
                const used = providers().find(item => item.id === result.provider_id);
                if (used) card.by = nameOf(used);
                card.text = text;
                card.controller = null;
                card.phase = 'result';
                if (reply) await inst.inline.suggest(card.replyType, text);
                paint();
            } catch (error) {
                if (!current() || error.name === 'AbortError') return;
                const code = String(error.body?.error || error.message || '');
                if (error.status === 422) card.error = 'reader_ai_refused';
                else if (error.status === 409 && /assist_configuration_changed/.test(code)) {
                    card.error = 'reader_ai_changed';
                    agreed.clear();
                    await reloadRouting();
                    if (!current()) return;
                } else card.error = 'reader_ai_failed';
                card.controller = null;
                card.phase = 'error';
                paint();
            }
        }

        // The next try must name the provider that would really get the text now.
        async function reloadRouting() {
            try {
                const fresh = await inst.api.state();
                for (const key of ['providers', 'default_provider_id', 'assist_guardian', 'assist_policy', 'assist_scan_bytes']) inst.state[key] = fresh[key];
            } catch (_) { /* the next request answers 409 again and says so */ }
        }

        function press(action) {
            const thread = inst.activeThreadData;
            const card = thread && cards.get(thread.id);
            if (!card) return;
            if (action === 'go') run(thread.id, card);
            else if (action === 'again') start(card.kind, card.replyType);
            else if (action === 'copy') {
                parts.copy(card.text).then(done => inst.app.notice(t(done ? 'reader_copied' : 'action_failed'), { error: !done }));
            } else {                                                        // close and cancel
                card.controller?.abort();
                cards.delete(thread.id);
                paint();
                slots.root.focus({ preventScroll: true });
            }
        }

        return {
            offersSummary, usable, start, press, paint,
            attach(next) { slots = next; paint(); },
            // Leaving a mail stops what is still running; finished results stay for the way back.
            detach() {
                if (slots) {
                    const card = cards.get(slots.thread);
                    if (card && card.phase !== 'result') { card.controller?.abort(); cards.delete(slots.thread); }
                }
                slots = null;
            },
            dispose() { cards.forEach(card => card.controller?.abort()); cards.clear(); slots = null; }
        };
    }

    window.MailerReaderAssist = { create };
})();
